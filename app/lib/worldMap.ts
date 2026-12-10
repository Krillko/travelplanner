import data from '../data/world-map.json'

/**
 * The super-simplified world map built by scripts/build-map.ts: country outlines (≤ ~100 points
 * each) and national borders. Coordinates are flat [lon, lat, lon, lat, …] arrays.
 */
export interface Country {
  id: string
  /** ISO 3166-1 alpha-2, e.g. "SE" (a few areas without one get a short name instead). */
  code: string
  name: string
  areaKm2: number
  bbox: [number, number, number, number] // minLon, minLat, maxLon, maxLat
  rings: number[][]
}

export interface WorldMap {
  /** Smallest first, so enclaves are found before the country around them. */
  countries: Country[]
  borders: number[][]
}

export const worldMap = data as unknown as WorldMap

const inBox = (b: Country['bbox'], lon: number, lat: number, pad = 0) =>
  lon >= b[0] - pad && lon <= b[2] + pad && lat >= b[1] - pad && lat <= b[3] + pad

/** Even–odd ray casting over all rings (holes included). */
function contains(country: Country, lon: number, lat: number): boolean {
  let inside = false
  for (const r of country.rings) {
    for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2) {
      const xi = r[i]!
      const yi = r[i + 1]!
      const xj = r[j]!
      const yj = r[j + 1]!
      if (yi > lat !== yj > lat && lon < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) inside = !inside
    }
  }
  return inside
}

export function countryAt(lon: number, lat: number): Country | null {
  return worldMap.countries.find((c) => inBox(c.bbox, lon, lat) && contains(c, lon, lat)) ?? null
}

/** Nearest country outline within `maxKm`, for points that fall just outside the coarse coast. */
function nearestCountry(lon: number, lat: number, maxKm: number): Country | null {
  const kx = 111.32 * Math.cos((lat * Math.PI) / 180)
  const ky = 110.57
  const pad = maxKm / 60
  let best: Country | null = null
  let bestKm = maxKm
  for (const c of worldMap.countries) {
    if (!inBox(c.bbox, lon, lat, pad)) continue
    for (const r of c.rings) {
      for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2) {
        // Distance from the point to segment j→i, in local km.
        const ax = (r[j]! - lon) * kx
        const ay = (r[j + 1]! - lat) * ky
        const bx = (r[i]! - lon) * kx
        const by = (r[i + 1]! - lat) * ky
        const dx = bx - ax
        const dy = by - ay
        const t = Math.max(0, Math.min(1, -(ax * dx + ay * dy) / (dx * dx + dy * dy || 1)))
        const d = Math.hypot(ax + t * dx, ay + t * dy)
        if (d < bestKm) {
          bestKm = d
          best = c
        }
      }
    }
  }
  return best
}

/** The country a city is in; cities on the (coarse) coast may fall just outside every outline. */
export function countryOf(lon: number, lat: number): Country | null {
  return countryAt(lon, lat) ?? nearestCountry(lon, lat, 60)
}

const SAMPLES = 200

export interface Crossing {
  /** Position along the line from a to b, 0–1. */
  t: number
  /** Country codes on the a side and the b side. */
  before: string
  after: string
}

const crossingCache = new Map<string, Crossing[]>()

/**
 * Where the straight line from a to b changes country. An approximation: the road may cross
 * elsewhere. A change across water (e.g. Malmö → Copenhagen) is placed in the middle of the water.
 */
export function borderCrossings(a: { lon: number; lat: number }, b: { lon: number; lat: number }): Crossing[] {
  const key = `${a.lon},${a.lat}|${b.lon},${b.lat}`
  const cached = crossingCache.get(key)
  if (cached) return cached

  const found: (Country | null)[] = []
  for (let i = 0; i <= SAMPLES; i++) {
    const t = i / SAMPLES
    found.push(countryAt(a.lon + (b.lon - a.lon) * t, a.lat + (b.lat - a.lat) * t))
  }
  found[0] = countryOf(a.lon, a.lat)
  found[SAMPLES] = countryOf(b.lon, b.lat)

  const out: Crossing[] = []
  let current: Country | null = null
  let lastLand = -1
  found.forEach((country, i) => {
    if (country === null) return // water
    if (current !== null && country.id !== current.id) {
      out.push({ t: (lastLand + i) / 2 / SAMPLES, before: current.code, after: country.code })
    }
    current = country
    lastLand = i
  })
  crossingCache.set(key, out)
  return out
}
