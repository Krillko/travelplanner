import type { City } from '../types'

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
