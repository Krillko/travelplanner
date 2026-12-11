/** Splitting the route into days of driving. */

/** A day's driving against the daily maxes: over the preferred (warning) or the absolute (error). */
export type Level = 'ok' | 'warning' | 'error'

/** How a stop locked to a date ("be in Malmö on 13 Dec") works out. */
export type LockStatus =
  /** Reached in time with the preferred daily max. */
  | 'ok'
  /** Reached in time only with longer days before it (over the preferred max, within the absolute). */
  | 'tight'
  /** Reached in time only with days over the absolute max. */
  | 'over'
  /** Can't be reached in time, not even driving it all in one day (or the date is before the start). */
  | 'late'

export interface DayPlan {
  /** For each stop: the day it is reached on (0-based; the start is reached on day 0). */
  arrival: number[]
  /** For each stop: the day the next leg is driven on. For the last stop, the last day of the trip. */
  departure: number[]
  /** Driving per day, in minutes. */
  dayMinutes: number[]
  /** For each stop: how its lock works out; null when not locked. */
  locks: (LockStatus | null)[]
  /** Number of days (0 for an empty route, 1 for a single stop with no extra days). */
  days: number
}

/**
 * Legs are added to the current day until the next one would take the day past the daily budget
 * (the preferred max); then the night is spent at that stop and the leg starts a new day.
 *
 * `extraDays[k]` (set by the user) pushes everything after stop k that many days later: one
 * means a night there, two a whole day there as well, and so on.
 *
 * `lockDays[k]` locks stop k to a day: it is reached that day at the latest and the night is
 * spent there (the next leg is driven the day after at the earliest). Arriving early means
 * staying there until then. Arriving late means the legs since the previous lock (or the start)
 * get a bigger daily budget: the smallest, in 15 min steps, that is in time.
 *
 * Unknown times (not fetched yet) count as 0.
 */
export function planDays(
  legMinutes: number[],
  extraDays: number[],
  lockDays: (number | null)[],
  preferredMax: number,
  absoluteMax: number,
): DayPlan {
  const n = extraDays.length
  const minutes = (k: number) => {
    const m = legMinutes[k]
    return m === undefined || !Number.isFinite(m) ? 0 : m
  }

  /** Arrival and departure days with a daily budget per leg. */
  function run(budget: number[]) {
    const arrival: number[] = []
    const departure: number[] = []
    let day = 0
    let driven = 0
    for (let k = 0; k < n; k++) {
      const last = k === n - 1
      arrival.push(day)
      if (!last && driven > 0 && driven + minutes(k) > budget[k]!) day++
      const lock = lockDays[k]
      if (lock != null) day = Math.max(day, last ? lock : lock + 1)
      day += extraDays[k]!
      if (day > arrival[k]!) driven = 0
      departure.push(day)
      if (!last) driven += minutes(k)
    }
    return { arrival, departure }
  }

  const budget = Array.from({ length: Math.max(0, n - 1) }, () => preferredMax)
  const locks: (LockStatus | null)[] = Array.from({ length: n }, () => null)
  let segmentStart = 0 // first leg after the previous lock
  for (let t = 0; t < n; t++) {
    const lock = lockDays[t]
    if (lock == null) continue
    const inTime = () => run(budget).arrival[t]! <= lock
    if (inTime()) {
      locks[t] = 'ok'
    } else {
      let total = 0
      for (let k = segmentStart; k < t; k++) total += minutes(k)
      let found: number | null = null
      for (let b = preferredMax + 15; b <= total; b += 15) {
        budget.fill(b, segmentStart, t)
        if (inTime()) {
          found = b
          break
        }
      }
      if (found === null) budget.fill(preferredMax, segmentStart, t) // no use driving longer
      locks[t] = found === null ? 'late' : found <= absoluteMax ? 'tight' : 'over'
    }
    segmentStart = t
  }

  const { arrival, departure } = run(budget)
  const days = n === 0 ? 0 : departure[n - 1]! + 1
  const dayMinutes = Array.from({ length: days }, () => 0)
  for (let k = 0; k < n - 1; k++) dayMinutes[departure[k]!]! += minutes(k)
  return { arrival, departure, dayMinutes, locks, days }
}

/** A day's driving against the maxes. */
export const dayLevel = (minutes: number, preferredMax: number, absoluteMax: number): Level =>
  minutes > absoluteMax ? 'error' : minutes > preferredMax ? 'warning' : 'ok'

/** "YYYY-MM-DD" as a local date. */
function parseDate(date: string): Date {
  const [y, m, d] = date.split('-').map(Number)
  return new Date(y!, m! - 1, d!)
}

/** The date of day `index` (0-based) from `startDate`, as "YYYY-MM-DD". */
export function dayDate(index: number, startDate: string): string {
  const date = parseDate(startDate)
  date.setDate(date.getDate() + index) // overflowing days roll over
  const pad = (x: number) => String(x).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
}

/** Which day of the trip `date` is (0-based; negative before the start). Both "YYYY-MM-DD". */
export function dayIndex(date: string, startDate: string): number {
  const utc = (s: string) => {
    const [y, m, d] = s.split('-').map(Number)
    return Date.UTC(y!, m! - 1, d!)
  }
  return Math.round((utc(date) - utc(startDate)) / 86_400_000)
}

/** "Fri 11 Dec" for day `index` (0-based) from `startDate` ("YYYY-MM-DD"), or "Day 1", "Day 2"… */
export function dayLabel(index: number, startDate: string | null): string {
  if (!startDate) return `Day ${index + 1}`
  const date = parseDate(dayDate(index, startDate))
  const weekday = date.toLocaleDateString('en-GB', { weekday: 'short' })
  const month = date.toLocaleDateString('en-GB', { month: 'short' })
  return `${weekday} ${date.getDate()} ${month}`
}
