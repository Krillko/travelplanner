import type { City, Point } from '../types'

/** Cities the user has added, kept in localStorage with no expiry. The start city isn't stored. */
const STORAGE_KEY = 'travelplanner:cities:v1'

export function loadCities(): City[] {
  try {
    const data: unknown = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '[]')
    return Array.isArray(data) ? (data as City[]) : []
  } catch {
    return []
  }
}

export function saveCities(cities: City[]) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(cities))
}

/** Hand-dragged city positions, in layout (minute) space, by city id. No expiry. */
const MOVED_KEY = 'travelplanner:moved:v1'

export function loadMoved(): Map<string, Point> {
  try {
    const data: unknown = JSON.parse(localStorage.getItem(MOVED_KEY) ?? '{}')
    return new Map(Object.entries(data as Record<string, Point>))
  } catch {
    return new Map()
  }
}

export function saveMoved(moved: Map<string, Point>) {
  localStorage.setItem(MOVED_KEY, JSON.stringify(Object.fromEntries(moved)))
}
