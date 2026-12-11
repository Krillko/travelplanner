/** Trip settings from the side panel, kept in localStorage with no expiry. */
export interface TripSettings {
  /** First day of the trip, "YYYY-MM-DD"; null when not set (days are then "Day 1", "Day 2"…). */
  startDate: string | null
  /** Preferred daily driving max: days are filled up to this. */
  preferredMaxMinutes: number
  /** Absolute daily driving max: a leg longer than this is marked as an error. */
  absoluteMaxMinutes: number
}

export const defaultTripSettings: TripSettings = {
  startDate: null,
  preferredMaxMinutes: 4 * 60,
  absoluteMaxMinutes: 8 * 60,
}

const KEY = 'travelplanner:trip-settings:v1'

const isDate = (v: unknown): v is string => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v)
const isMinutes = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v > 0

/** Settings from untrusted data (localStorage or a shared link): unknown fields get the defaults. */
export function toTripSettings(raw: unknown): TripSettings {
  const data = (typeof raw === 'object' && raw !== null ? raw : {}) as Partial<Record<keyof TripSettings, unknown>>
  const absolute = isMinutes(data.absoluteMaxMinutes) ? data.absoluteMaxMinutes : defaultTripSettings.absoluteMaxMinutes
  const preferred = isMinutes(data.preferredMaxMinutes)
    ? data.preferredMaxMinutes
    : defaultTripSettings.preferredMaxMinutes
  return {
    startDate: isDate(data.startDate) ? data.startDate : defaultTripSettings.startDate,
    preferredMaxMinutes: Math.min(preferred, absolute),
    absoluteMaxMinutes: absolute,
  }
}

export function loadTripSettings(): TripSettings {
  try {
    return toTripSettings(JSON.parse(localStorage.getItem(KEY) ?? '{}'))
  } catch {
    return { ...defaultTripSettings }
  }
}

export const sameTripSettings = (a: TripSettings, b: TripSettings) =>
  a.startDate === b.startDate &&
  a.preferredMaxMinutes === b.preferredMaxMinutes &&
  a.absoluteMaxMinutes === b.absoluteMaxMinutes

export function saveTripSettings(settings: TripSettings) {
  localStorage.setItem(KEY, JSON.stringify(settings))
}
