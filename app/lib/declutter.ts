import type { Point } from '../types'

/** What a city needs on screen: a box around its dot, in px. */
export interface Footprint extends Point {
  halfW: number
  halfH: number
}

export interface Box {
  x0: number
  y0: number
  x1: number
  y1: number
}

/** How far two footprints overlap on each axis (both > 0: they overlap). */
function overlap(a: Footprint, b: Footprint) {
  return {
    x: a.halfW + b.halfW - Math.abs(b.x - a.x),
    y: a.halfH + b.halfH - Math.abs(b.y - a.y),
  }
}

/** Do any two footprints overlap (more than half a pixel)? */
export function hasOverlap(items: Footprint[]): boolean {
  return items.some((a, i) =>
    items.slice(i + 1).some((b) => {
      const o = overlap(a, b)
      return o.x > 0.5 && o.y > 0.5
    }),
  )
}

const ROUNDS = 500
const STEP = 0.5 // share of an overlap resolved per round: smooths out chains of pushes

/**
 * Push overlapping footprints apart, each pair along the axis that needs the least movement, and
 * keep the centres in `box`. Deterministic. Returns the new centres, in the same order; footprints
 * that don't overlap anything stay put. Best effort when there isn't room for everything.
 */
export function declutter(items: Footprint[], box: Box): Point[] {
  const pts = items.map((it) => ({ ...it }))
  for (let round = 0; round < ROUNDS; round++) {
    let moved = false
    for (let i = 0; i < pts.length; i++) {
      for (let j = i + 1; j < pts.length; j++) {
        const a = pts[i]!
        const b = pts[j]!
        const o = overlap(a, b)
        if (o.x <= 0.5 || o.y <= 0.5) continue
        moved = true
        // Exactly on top of each other: part them by order, so the result is always the same.
        const sx = Math.sign(b.x - a.x) || 1
        const sy = Math.sign(b.y - a.y) || 1
        if (o.x / (a.halfW + b.halfW) < o.y / (a.halfH + b.halfH)) {
          const d = (o.x * STEP) / 2
          a.x -= sx * d
          b.x += sx * d
        } else {
          const d = (o.y * STEP) / 2
          a.y -= sy * d
          b.y += sy * d
        }
      }
    }
    for (const p of pts) {
      p.x = Math.min(box.x1, Math.max(box.x0, p.x))
      p.y = Math.min(box.y1, Math.max(box.y0, p.y))
    }
    if (!moved) break
  }
  return pts.map(({ x, y }) => ({ x, y }))
}
