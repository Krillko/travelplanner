/** Splitting the route into days of driving. */

export type LegLevel = 'ok' | 'warning' | 'error'

export interface DayPlan {
  /** For each stop: the day it is reached on (0-based; the start is reached on day 0). */
  arrival: number[]
  /** For each stop: the day the next leg is driven on. For the last stop, the last day of the trip. */
  departure: number[]
  /** For each leg: over the preferred daily max (warning) or the absolute max (error). */
  legLevel: LegLevel[]
  /** Number of days (0 for an empty route, 1 for a single stop with no extra days). */
  days: number
}

/**
 * Legs are added to the current day until the next one would take the day past the preferred
 * max; then the night is spent at that stop and the leg starts a new day. A day therefore only
 * goes over the preferred max when a single leg does, and that leg is the one marked.
 * `extraDays[k]` (set by the user) pushes everything after stop k that many days later: one
 * means a night there, two a whole day there as well, and so on. Unknown times count as 0.
 */
export function planDays(
  legMinutes: number[],
  extraDays: number[],
  preferredMax: number,
  absoluteMax: number,
): DayPlan {
  const stopCount = extraDays.length
  const arrival: number[] = []
  const departure: number[] = []
  const legLevel: LegLevel[] = []
  let day = 0
  let driven = 0
  for (let k = 0; k < stopCount; k++) {
    arrival.push(day)
    const raw = legMinutes[k]
    const minutes = raw === undefined || !Number.isFinite(raw) ? 0 : raw
    if (k < stopCount - 1 && driven > 0 && driven + minutes > preferredMax) day++
    day += extraDays[k]!
    if (day > arrival[k]!) driven = 0
    departure.push(day)
    if (k < stopCount - 1) {
      driven += minutes
      legLevel.push(minutes > absoluteMax ? 'error' : minutes > preferredMax ? 'warning' : 'ok')
    }
  }
  return { arrival, departure, legLevel, days: stopCount === 0 ? 0 : day + 1 }
}

/** "Fri 11 Dec" for day `index` (0-based) from `startDate` ("YYYY-MM-DD"), or "Day 1", "Day 2"… */
export function dayLabel(index: number, startDate: string | null): string {
  if (!startDate) return `Day ${index + 1}`
  const [y, m, d] = startDate.split('-').map(Number)
  const date = new Date(y!, m! - 1, d! + index) // local date; overflowing days roll over
  const weekday = date.toLocaleDateString('en-GB', { weekday: 'short' })
  const month = date.toLocaleDateString('en-GB', { month: 'short' })
  return `${weekday} ${date.getDate()} ${month}`
}
