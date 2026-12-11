import type { City, Point, View } from '../types'
import { cities as demoCities, defaultCityId } from '../data/trip'

/** The user's cities, kept in localStorage with no expiry. */
const STORAGE_KEY = 'travelplanner:cities:v2'
/** v1 held only the added cities: the start city (Stockholm) was always there and not stored. */
const V1_KEY = 'travelplanner:cities:v1'

function read(key: string): City[] | null {
  try {
    const raw = localStorage.getItem(key)
    if (raw === null) return null
    const data: unknown = JSON.parse(raw)
    return Array.isArray(data) ? (data as City[]) : []
  } catch {
    return []
  }
}

export function loadCities(): City[] {
  const stored = read(STORAGE_KEY)
  if (stored) return stored
  // First visit: start with the default city. Coming from v1, it was implicitly there: keep it.
  const defaultCity = demoCities.find((c) => c.id === defaultCityId)!
  const cities = [defaultCity, ...(read(V1_KEY) ?? []).filter((c) => c.id !== defaultCityId)]
  saveCities(cities)
  return cities
}

export function saveCities(cities: City[]) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(cities))
}

/** City positions in the Free view, by city id. No expiry. */
const FREE_KEY = 'travelplanner:free:v1'
// Replaced by the Free view: hand-moved positions relative to the old time layout.
localStorage.removeItem('travelplanner:moved:v1')

export function loadFree(): Map<string, Point> {
  try {
    const data: unknown = JSON.parse(localStorage.getItem(FREE_KEY) ?? '{}')
    return new Map(Object.entries(data as Record<string, Point>))
  } catch {
    return new Map()
  }
}

export function saveFree(positions: Map<string, Point>) {
  localStorage.setItem(FREE_KEY, JSON.stringify(Object.fromEntries(positions)))
}

/** The selected view (Map / Travel time / Free). */
const VIEW_KEY = 'travelplanner:view:v1'
const views: readonly View[] = ['map', 'time', 'free']

export function loadView(): View {
  const v = localStorage.getItem(VIEW_KEY)
  return views.find((x) => x === v) ?? 'map'
}

export function saveView(view: View) {
  localStorage.setItem(VIEW_KEY, view)
}

/** Connections the user hid on the canvas ("Hide this connection"), as legKey()s. No expiry. */
const HIDDEN_KEY = 'travelplanner:hidden-legs:v1'

export function loadHiddenLegs(): Set<string> {
  try {
    const data: unknown = JSON.parse(localStorage.getItem(HIDDEN_KEY) ?? '[]')
    return new Set(Array.isArray(data) ? data.filter((k): k is string => typeof k === 'string') : [])
  } catch {
    return new Set()
  }
}

export function saveHiddenLegs(keys: Set<string>) {
  localStorage.setItem(HIDDEN_KEY, JSON.stringify([...keys]))
}
