import type { City, Leg, Point } from '../types'

export interface LegFit {
  leg: Leg
  /** Length of the drawn line, in minutes. */
  drawnMinutes: number
  /** drawn / actual – 1. 0 means the line is exactly to scale. */
  error: number
}

export interface TimeLayout {
  /** City positions in "minute space": distance between two cities = travel time. */
  positions: Map<string, Point>
  fits: LegFit[]
}

/** Equirectangular projection, y pointing down (screen space). Units: degrees of latitude. */
function project(cities: City[]): Map<string, Point> {
  const meanLat = cities.reduce((s, c) => s + c.lat, 0) / cities.length
  const k = Math.cos((meanLat * Math.PI) / 180)
  return new Map(cities.map((c) => [c.id, { x: c.lon * k, y: -c.lat }]))
}

/** Map view scale: roughly how far a car gets per minute, so map and time layouts are about the same size. */
const KM_PER_MINUTE = 1.25
const KM_PER_DEGREE_LAT = 110.57

/**
 * The Map view's projection: equirectangular, centred on `origin` (the cities' mean position), north up,
 * y down. Units are roughly driving minutes. Cities and the background map use the same
 * projection, so every city sits at its real place.
 */
export function geoProjection(origin: { lon: number; lat: number }): (lon: number, lat: number) => Point {
  const ky = KM_PER_DEGREE_LAT / KM_PER_MINUTE
  const kx = ky * Math.cos((origin.lat * Math.PI) / 180)
  return (lon, lat) => ({ x: (lon - origin.lon) * kx, y: -(lat - origin.lat) * ky })
}

const dist = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y)

function centroid(points: Point[]): Point {
  const n = points.length
  return {
    x: points.reduce((s, p) => s + p.x, 0) / n,
    y: points.reduce((s, p) => s + p.y, 0) / n,
  }
}

/**
 * Rotate (and if it fits better, mirror) `pos` so that it lines up with the
 * geographic positions, without scaling. Keeps the time layout "north up".
 */
function alignToGeo(ids: string[], pos: Map<string, Point>, geo: Map<string, Point>): Map<string, Point> {
  const P = ids.map((id) => pos.get(id)!)
  const G = ids.map((id) => geo.get(id)!)
  const pc = centroid(P)
  const gc = centroid(G)
  const p = P.map((v) => ({ x: v.x - pc.x, y: v.y - pc.y }))
  const g = G.map((v) => ({ x: v.x - gc.x, y: v.y - gc.y }))

  const best = { residual: Infinity, pts: p }
  for (const mirror of [1, -1]) {
    const q = p.map((v) => ({ x: v.x * mirror, y: v.y }))
    let num = 0
    let den = 0
    q.forEach((v, i) => {
      num += v.x * g[i]!.y - v.y * g[i]!.x
      den += v.x * g[i]!.x + v.y * g[i]!.y
    })
    const a = Math.atan2(num, den)
    const cos = Math.cos(a)
    const sin = Math.sin(a)
    const rotated = q.map((v) => ({ x: v.x * cos - v.y * sin, y: v.x * sin + v.y * cos }))
    // Compare directions only (layouts are in different units).
    const residual = rotated.reduce((s, v, i) => s - (v.x * g[i]!.x + v.y * g[i]!.y), 0)
    if (residual < best.residual) Object.assign(best, { residual, pts: rotated })
  }
  return new Map(ids.map((id, i) => [id, best.pts[i]!]))
}

/**
 * Place cities so that straight-line distance equals travel time.
 *
 * Uses stress minimisation by SGD (Zheng, Pawar & Goodman 2018), seeded with the
 * real geography. Three cities that satisfy the triangle inequality are solved
 * exactly; with more cities an exact solution usually doesn't exist, and the
 * per-leg `error` tells you how much each line had to be stretched or squeezed.
 */
/** Small seeded PRNG (mulberry32), so the same input always gives the same layout. */
function seededRandom(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export function layoutByTravelTime(cities: City[], allLegs: Leg[], iterations = 300): TimeLayout {
  if (cities.length === 0) return { positions: new Map(), fits: [] }
  const ids = cities.map((c) => c.id)
  const geo = project(cities)
  const legs = allLegs.filter((l) => geo.has(l.from) && geo.has(l.to))

  // Seed: geography scaled to best match the travel times.
  let num = 0
  let den = 0
  for (const l of legs) {
    const d = dist(geo.get(l.from)!, geo.get(l.to)!)
    num += d * l.minutes
    den += d * d
  }
  const scale = den > 0 ? num / den : 1
  const pos = new Map(ids.map((id) => [id, { x: geo.get(id)!.x * scale, y: geo.get(id)!.y * scale }]))

  const wMin = Math.min(...legs.map((l) => 1 / l.minutes ** 2))
  const wMax = Math.max(...legs.map((l) => 1 / l.minutes ** 2))
  const etaMax = 1 / wMin
  const etaMin = 0.01 / wMax
  const lambda = Math.log(etaMax / etaMin) / Math.max(iterations - 1, 1)
  // Deterministic, so the Travel time view looks the same on every load.
  const random = seededRandom(1)

  const order = [...legs]
  for (let t = 0; t < iterations; t++) {
    const eta = etaMax * Math.exp(-lambda * t)
    // Shuffle so no leg systematically wins.
    for (let i = order.length - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1))
      ;[order[i], order[j]] = [order[j]!, order[i]!]
    }
    for (const l of order) {
      const a = pos.get(l.from)!
      const b = pos.get(l.to)!
      const w = 1 / l.minutes ** 2
      const mu = Math.min(w * eta, 1)
      const dx = a.x - b.x
      const dy = a.y - b.y
      const d = Math.hypot(dx, dy) || 1e-6
      const r = (mu * (d - l.minutes)) / 2
      const rx = (r * dx) / d
      const ry = (r * dy) / d
      a.x -= rx
      a.y -= ry
      b.x += rx
      b.y += ry
    }
  }

  const positions = alignToGeo(ids, pos, geo)
  const fits = legs.map((leg) => {
    const drawnMinutes = dist(positions.get(leg.from)!, positions.get(leg.to)!)
    return { leg, drawnMinutes, error: drawnMinutes / leg.minutes - 1 }
  })
  return { positions, fits }
}
