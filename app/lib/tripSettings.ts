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

export function loadTripSettings(): TripSettings {
  try {
    const data = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<Record<keyof TripSettings, unknown>>
    return {
      startDate: isDate(data.startDate) ? data.startDate : defaultTripSettings.startDate,
      preferredMaxMinutes: isMinutes(data.preferredMaxMinutes)
        ? data.preferredMaxMinutes
        : defaultTripSettings.preferredMaxMinutes,
      absoluteMaxMinutes: isMinutes(data.absoluteMaxMinutes)
        ? data.absoluteMaxMinutes
        : defaultTripSettings.absoluteMaxMinutes,
    }
  } catch {
    return { ...defaultTripSettings }
  }
}

export function saveTripSettings(settings: TripSettings) {
  localStorage.setItem(KEY, JSON.stringify(settings))
}
