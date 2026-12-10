import type { City, Leg } from '../types'
import type { TravelTimeProvider } from './providers/types'
import { roundMinutes } from './format'

/**
 * Travel times fetched from the API, cached in localStorage so each pair is only fetched once.
 * Keyed by coordinates (not ids), so the cache is independent of where a city came from.
 */
const STORAGE_KEY = 'travelplanner:times:v1'
const ROUND_TO = 15

const coordKey = (c: City) => `${c.lat.toFixed(4)},${c.lon.toFixed(4)}`
const pairKey = (a: City, b: City) => {
  const [x, y] = [coordKey(a), coordKey(b)].sort()
  return `${x}|${y}`
}

function load(): Map<string, number> {
  try {
    return new Map(Object.entries(JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '{}')))
  } catch {
    return new Map()
  }
}

export class TravelTimeCache {
  private times = load()

  get(a: City, b: City): number | undefined {
    return this.times.get(pairKey(a, b))
  }

  private save() {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(Object.fromEntries(this.times)))
  }

  /** Cities with at least one uncached pair among `cities`. */
  missing(cities: City[]): City[] {
    return cities.filter((a) => cities.some((b) => a !== b && this.get(a, b) === undefined))
  }

  /**
   * Fetch every uncached pair among `cities` in one request (uncached cities × all cities).
   * Rounded to 15 min, never below 15 min.
   */
  async fill(cities: City[], provider: TravelTimeProvider): Promise<void> {
    const origins = this.missing(cities)
    if (origins.length === 0) return
    const rows = await provider.durations(origins, cities)
    origins.forEach((a, i) => {
      cities.forEach((b, j) => {
        const minutes = rows[i]?.[j]
        if (a === b || minutes == null) return
        // A→B and B→A differ slightly; keep the first one we get (the graph is undirected).
        const key = pairKey(a, b)
        if (!this.times.has(key)) this.times.set(key, Math.max(ROUND_TO, roundMinutes(minutes, ROUND_TO)))
      })
    })
    this.save()
  }

  /** Raw cache entries for the pairs among `cities` (for a shared link). */
  entries(cities: City[]): Record<string, number> {
    const out: Record<string, number> = {}
    for (let i = 0; i < cities.length; i++) {
      for (let j = i + 1; j < cities.length; j++) {
        const key = pairKey(cities[i]!, cities[j]!)
        const minutes = this.times.get(key)
        if (minutes !== undefined) out[key] = minutes
      }
    }
    return out
  }

  /** Add entries from a shared link. Times we already have are kept. */
  merge(entries: Record<string, number>) {
    for (const [key, minutes] of Object.entries(entries)) {
      if (!this.times.has(key)) this.times.set(key, minutes)
    }
    this.save()
  }

  /** Legs for all cached pairs among `cities`. */
  legs(cities: City[]): Leg[] {
    const out: Leg[] = []
    for (let i = 0; i < cities.length; i++) {
      for (let j = i + 1; j < cities.length; j++) {
        const minutes = this.get(cities[i]!, cities[j]!)
        if (minutes !== undefined) out.push({ from: cities[i]!.id, to: cities[j]!.id, minutes })
      }
    }
    return out
  }
}
