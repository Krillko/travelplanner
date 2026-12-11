/** Splitting the route into days of driving. */

export type LegLevel = 'ok' | 'warning' | 'error'

export interface DayPlan {
  /** For each leg: the day it is driven on (0-based). */
  legDay: number[]
  /** For each leg: over the preferred daily max (warning) or the absolute max (error). */
  legLevel: LegLevel[]
  /** Number of days (0 for an empty route, 1 for a single stop). */
  days: number
}

/**
 * Legs are added to the current day until the next one would take the day past the preferred
 * max; then the night is spent at that stop and the leg starts a new day. A day therefore only
 * goes over the preferred max when a single leg does, and that leg is the one marked.
 * Unknown times (not fetched yet) count as 0.
 */
export function planDays(
  legMinutes: number[],
  stopCount: number,
  preferredMax: number,
  absoluteMax: number,
): DayPlan {
  const legDay: number[] = []
  const legLevel: LegLevel[] = []
  let day = 0
  let driven = 0
  for (const raw of legMinutes) {
    const minutes = Number.isFinite(raw) ? raw : 0
    if (driven > 0 && driven + minutes > preferredMax) {
      day++
      driven = 0
    }
    driven += minutes
    legDay.push(day)
    legLevel.push(minutes > absoluteMax ? 'error' : minutes > preferredMax ? 'warning' : 'ok')
  }
  return { legDay, legLevel, days: stopCount === 0 ? 0 : day + 1 }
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
