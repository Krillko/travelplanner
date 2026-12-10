/**
 * Builds app/data/world-map.json: a super-simplified world map (country outlines and national
 * borders) for the background of the Map view and for border-crossing detection.
 *
 * Source: Natural Earth 1:50m admin-0 countries (public domain) via the world-atlas package.
 * Run: npm run build:map
 *
 * Simplification is done on the TopoJSON arcs, so a border shared by two countries is simplified
 * once and both countries keep the exact same line (no gaps or overlaps along borders).
 */
import { readFileSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'

const MAX_POINTS_PER_COUNTRY = 100
/** Islands/rings smaller than this are dropped (except a country's largest ring). */
const MIN_RING_AREA_KM2 = 2000
const DECIMALS = 2 // ~1 km

type Pt = [number, number] // [lon, lat]

interface Topology {
  arcs: [number, number][][]
  transform: { scale: [number, number]; translate: [number, number] }
  objects: { countries: { geometries: TopoGeometry[] } }
}
interface TopoGeometry {
  type: 'Polygon' | 'MultiPolygon' | null
  arcs?: number[][] | number[][][]
  id?: string
  properties: { name: string }
}

const require = createRequire(import.meta.url)
const topo: Topology = JSON.parse(readFileSync(require.resolve('world-atlas/countries-50m.json'), 'utf8'))
const isoCountries: { numericToAlpha2(code: string): string | undefined } = require('i18n-iso-countries')

/** ISO 3166-1 alpha-2 code for a border-crossing label, e.g. "SE". A few areas have none. */
function countryCode(id: string | undefined, name: string): string {
  const code = id ? isoCountries.numericToAlpha2(id) : undefined
  if (code) return code
  if (name === 'Kosovo') return 'XK' // user-assigned code, widely used
  return name.replace(/[^A-Za-z]/g, '').slice(0, 3).toUpperCase()
}

// --- Decode quantized, delta-encoded arcs to lon/lat -------------------------------------------
const [sx, sy] = topo.transform.scale
const [tx, ty] = topo.transform.translate
const arcs: Pt[][] = topo.arcs.map((arc) => {
  let x = 0
  let y = 0
  return arc.map(([dx, dy]) => {
    x += dx
    y += dy
    return [x * sx + tx, y * sy + ty]
  })
})

/** Local equirectangular km, good enough for triangle areas and ring areas. */
const km = ([lon, lat]: Pt): [number, number] => [lon * 111.32 * Math.cos((lat * Math.PI) / 180), lat * 110.57]

const arcIndex = (i: number) => (i < 0 ? ~i : i)

function ringPoints(ring: number[], pointsOf: (arc: number) => Pt[]): Pt[] {
  const out: Pt[] = []
  ring.forEach((i, k) => {
    const pts = pointsOf(arcIndex(i))
    const ordered = i < 0 ? [...pts].reverse() : pts
    out.push(...(k === 0 ? ordered : ordered.slice(1)))
  })
  return out
}

function ringAreaKm2(points: Pt[]): number {
  let a = 0
  for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
    const [x1, y1] = km(points[j]!)
    const [x2, y2] = km(points[i]!)
    a += x1 * y2 - x2 * y1
  }
  return Math.abs(a / 2)
}

// --- Visvalingam–Whyatt weights per arc (effective area of each point, endpoints = Infinity) --
function visvalingam(points: Pt[]): number[] {
  const n = points.length
  const weight = new Array<number>(n).fill(Infinity)
  if (n < 3) return weight
  const p = points.map(km)
  const prev = Array.from({ length: n }, (_, i) => i - 1)
  const next = Array.from({ length: n }, (_, i) => i + 1)
  const area = (i: number) => {
    const [ax, ay] = p[prev[i]!]!
    const [bx, by] = p[i]!
    const [cx, cy] = p[next[i]!]!
    return Math.abs((bx - ax) * (cy - ay) - (cx - ax) * (by - ay)) / 2
  }
  const current = new Array<number>(n).fill(Infinity)
  const heap: [number, number][] = [] // [area, index], min-heap
  const push = (item: [number, number]) => {
    heap.push(item)
    let i = heap.length - 1
    while (i > 0) {
      const parent = (i - 1) >> 1
      if (heap[parent]![0] <= heap[i]![0]) break
      ;[heap[parent], heap[i]] = [heap[i]!, heap[parent]!]
      i = parent
    }
  }
  const pop = (): [number, number] => {
    const top = heap[0]!
    const last = heap.pop()!
    if (heap.length) {
      heap[0] = last
      let i = 0
      for (;;) {
        const l = 2 * i + 1
        const r = l + 1
        let m = i
        if (l < heap.length && heap[l]![0] < heap[m]![0]) m = l
        if (r < heap.length && heap[r]![0] < heap[m]![0]) m = r
        if (m === i) break
        ;[heap[m], heap[i]] = [heap[i]!, heap[m]!]
        i = m
      }
    }
    return top
  }
  for (let i = 1; i < n - 1; i++) {
    current[i] = area(i)
    push([current[i]!, i])
  }
  let max = 0
  while (heap.length) {
    const [a, i] = pop()
    if (a !== current[i] || weight[i] !== Infinity) continue // stale entry
    max = Math.max(max, a) // keep weights monotonic
    weight[i] = max
    const pr = prev[i]!
    const nx = next[i]!
    next[pr] = nx
    prev[nx] = pr
    for (const j of [pr, nx]) {
      if (j > 0 && j < n - 1 && weight[j] === Infinity) {
        current[j] = area(j)
        push([current[j]!, j])
      }
    }
  }
  return weight
}

const weights = arcs.map(visvalingam)

// --- Countries and the rings we keep ------------------------------------------------------------
interface CountryIn {
  id: string
  code: string
  name: string
  rings: number[][] // arc indices
  areaKm2: number
}

const countries: CountryIn[] = []
for (const g of topo.objects.countries.geometries) {
  if (!g.type || !g.arcs) continue
  const polygons = (g.type === 'Polygon' ? [g.arcs] : g.arcs) as number[][][]
  const rings = polygons.flat().map((ring) => ({ ring, area: ringAreaKm2(ringPoints(ring, (a) => arcs[a]!)) }))
  const largest = Math.max(...rings.map((r) => r.area))
  const kept = rings.filter((r) => r.area >= MIN_RING_AREA_KM2 || r.area === largest)
  countries.push({
    id: g.id ?? g.properties.name,
    code: countryCode(g.id, g.properties.name),
    name: g.properties.name,
    rings: kept.map((r) => r.ring),
    areaKm2: kept.reduce((s, r) => s + r.area, 0),
  })
}

// --- Per-country point budget -> per-arc weight threshold --------------------------------------
// A shared arc uses the strictest threshold of the countries using it, so no country goes over.
const arcThreshold = new Array<number>(arcs.length).fill(0)
for (const c of countries) {
  const fixed = c.rings.reduce((s, ring) => s + ring.length, 0) // one start point per arc
  const interior = c.rings
    .flat()
    .flatMap((i) => weights[arcIndex(i)]!.slice(1, -1))
    .sort((a, b) => b - a)
  const slots = MAX_POINTS_PER_COUNTRY - fixed
  const threshold = slots <= 0 ? Infinity : slots >= interior.length ? 0 : interior[slots - 1]!
  for (const i of c.rings.flat()) arcThreshold[arcIndex(i)] = Math.max(arcThreshold[arcIndex(i)]!, threshold)
}

/** Minimum number of interior points to keep per arc (to avoid degenerate rings). */
const forceKeep = new Array<number>(arcs.length).fill(0)

function simplifiedArc(a: number): Pt[] {
  const w = weights[a]!
  const minKept =
    forceKeep[a]! > 0
      ? w
          .slice(1, -1)
          .sort((x, y) => y - x)
          .at(forceKeep[a]! - 1)!
      : Infinity
  return arcs[a]!.filter((_, i) => w[i] === Infinity || w[i]! >= Math.min(arcThreshold[a]!, minKept))
}

const round = (v: number) => Math.round(v * 10 ** DECIMALS) / 10 ** DECIMALS
function cleanRing(points: Pt[]): Pt[] {
  const out: Pt[] = []
  for (const [lon, lat] of points) {
    const p: Pt = [round(lon), round(lat)]
    const last = out.at(-1)
    if (!last || last[0] !== p[0] || last[1] !== p[1]) out.push(p)
  }
  const first = out[0]
  const last = out.at(-1)
  if (first && last && out.length > 1 && first[0] === last[0] && first[1] === last[1]) out.pop() // implicit close
  return out
}

// Make sure every kept ring still has at least 3 distinct points.
for (const c of countries) {
  for (const ring of c.rings) {
    for (let attempt = 0; attempt < 3 && cleanRing(ringPoints(ring, simplifiedArc)).length < 3; attempt++) {
      const longest = ring.map(arcIndex).sort((a, b) => arcs[b]!.length - arcs[a]!.length)[0]!
      forceKeep[longest] = forceKeep[longest]! + 1
    }
  }
}

// --- Antimeridian -------------------------------------------------------------------------------
/**
 * Longitudes run −180…180, so a ring crossing the antimeridian (Russia's Chukotka and Wrangel
 * Island, Fiji, Antarctica) jumps from +180 to −180. Drawn flat, that jump is a line right round
 * the world, and the fill a band between such lines. Cut such a ring into one ring per side,
 * closed along ±180. A ring that crosses once goes round a pole: close it via the pole.
 */
function splitAtAntimeridian(ring: Pt[]): Pt[][] {
  const n = ring.length
  const at = (i: number) => ring[i % n]!
  const crossings = ring.map((_, i) => i).filter((i) => Math.abs(at(i + 1)[0] - at(i)[0]) > 180)
  if (crossings.length === 0) return [ring]

  const side = (p: Pt) => (p[0] > 0 ? 180 : -180)
  /** Latitude where the edge i → i+1 meets the antimeridian. */
  const crossLat = (i: number) => {
    const [aLon, aLat] = at(i)
    const [bLon, bLat] = at(i + 1)
    const unwrapped = bLon + (aLon > 0 ? 360 : -360)
    const t = unwrapped === aLon ? 0 : (side(at(i)) - aLon) / (unwrapped - aLon)
    return aLat + t * (bLat - aLat)
  }
  /** From crossing `from` to crossing `to`, both ends on the antimeridian. */
  const piece = (from: number, to: number): Pt[] => {
    const end = to > from ? to : to + n
    const pts: Pt[] = [[side(at(from + 1)), crossLat(from)]]
    for (let i = from + 1; i <= end; i++) pts.push(at(i))
    pts.push([side(at(to)), crossLat(to)])
    return pts
  }

  if (crossings.length === 1) {
    const c = crossings[0]!
    const pole = crossLat(c) < 0 ? -90 : 90
    return [[...piece(c, c), [side(at(c)), pole], [side(at(c + 1)), pole]]]
  }
  if (crossings.length === 2) {
    const [c0, c1] = crossings as [number, number]
    return [piece(c0, c1), piece(c1, c0)]
  }
  throw new Error(`A ring crosses the antimeridian ${crossings.length} times; only 1 or 2 are handled.`)
}

// --- Output -------------------------------------------------------------------------------------
const outCountries = countries
  .map((c) => {
    const rings = c.rings
      .flatMap((ring) => splitAtAntimeridian(cleanRing(ringPoints(ring, simplifiedArc))))
      .map(cleanRing) // rounds the new points on ±180
      .filter((r) => r.length >= 3)
    const all = rings.flat()

    const bbox = [
      Math.min(...all.map((p) => p[0])),
      Math.min(...all.map((p) => p[1])),
      Math.max(...all.map((p) => p[0])),
      Math.max(...all.map((p) => p[1])),
    ]
    // Flat [lon, lat, lon, lat, …] per ring: compact, and what Konva draws from directly.
    return { id: c.id, code: c.code, name: c.name, areaKm2: Math.round(c.areaKm2), bbox, rings: rings.map((r) => r.flat()) }
  })
  .filter((c) => c.rings.length > 0)
  // Smallest first, so a point-in-country lookup finds enclaves before the country around them.
  .sort((a, b) => a.areaKm2 - b.areaKm2)

// National borders: arcs used by two different countries.
const arcUsers = new Map<number, Set<string>>()
for (const c of countries) {
  for (const i of c.rings.flat()) {
    const a = arcIndex(i)
    if (!arcUsers.has(a)) arcUsers.set(a, new Set())
    arcUsers.get(a)!.add(c.id)
  }
}
const borders = [...arcUsers]
  .filter(([, users]) => users.size >= 2)
  .map(([a]) => cleanRing(simplifiedArc(a)))
  .filter((line) => line.length >= 2)
  .map((line) => line.flat())

const json = JSON.stringify({
  source: 'Natural Earth 1:50m admin-0 countries (public domain), via world-atlas',
  maxPointsPerCountry: MAX_POINTS_PER_COUNTRY,
  countries: outCountries,
  borders,
})
writeFileSync(new URL('../app/data/world-map.json', import.meta.url), json)

const counts = outCountries.map((c) => ({ name: c.name, n: c.rings.reduce((s, r) => s + r.length / 2, 0) }))
counts.sort((a, b) => b.n - a.n)
console.log(
  `${outCountries.length} countries, ${borders.length} border lines, ` +
    `${counts.reduce((s, c) => s + c.n, 0)} points, ${(json.length / 1024).toFixed(0)} KB`,
)
console.log('most points:', counts.slice(0, 5).map((c) => `${c.name} ${c.n}`).join(', '))
for (const name of ['Sweden', 'Norway', 'Denmark', 'Germany', 'Netherlands', 'United Kingdom', 'Luxembourg']) {
  console.log(`  ${name}: ${counts.find((c) => c.name === name)?.n ?? 'missing'}`)
}
