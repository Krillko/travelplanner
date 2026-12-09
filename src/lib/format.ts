/** Round to the nearest `step` minutes (travel times are shown rounded). */
export function roundMinutes(minutes: number, step = 15): number {
  return Math.round(minutes / step) * step
}

/** 315 -> "5h 15min", 180 -> "3h", 45 -> "45min" */
export function formatDuration(minutes: number): string {
  if (!Number.isFinite(minutes)) return '–' // not known (yet)
  const h = Math.floor(minutes / 60)
  const m = Math.round(minutes % 60)
  if (h === 0) return `${m}min`
  if (m === 0) return `${h}h`
  return `${h}h ${m}min`
}
