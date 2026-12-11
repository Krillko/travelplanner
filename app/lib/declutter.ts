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

/** A drawn line between two cities, as indices into the footprints. */
export type Edge = readonly [number, number]

/** A dot this close (px) to a line it isn't on reads as being on it. */
const LINE_CLEARANCE = 36
/** Two lines from the same city at a smaller angle (radians, ~10°) lie on top of each other. */
const MIN_ANGLE = (10 * Math.PI) / 180

const ROUNDS = 500
const STEP = 0.5 // share of a problem resolved per round: smooths out chains of pushes
/** What still counts as fine when checking (so a tidied arrangement doesn't look untidy). */
const SLACK = 0.9

/** How far two footprints overlap on each axis (both > 0: they overlap). */
function overlap(a: Footprint, b: Footprint) {
  return {
    x: a.halfW + b.halfW - Math.abs(b.x - a.x),
    y: a.halfH + b.halfH - Math.abs(b.y - a.y),
  }
}

/** The point on segment a–b nearest to p. */
function nearestOnSegment(p: Point, a: Point, b: Point): Point {
  const dx = b.x - a.x
  const dy = b.y - a.y
  const len2 = dx * dx + dy * dy || 1
  const t = Math.min(1, Math.max(0, ((p.x - a.x) * dx + (p.y - a.y) * dy) / len2))
  return { x: a.x + dx * t, y: a.y + dy * t }
}

/** Angle (radians, 0..π) between the lines o–a and o–b. */
function angleAt(o: Point, a: Point, b: Point): number {
  const a1 = Math.atan2(a.y - o.y, a.x - o.x)
  const a2 = Math.atan2(b.y - o.y, b.x - o.x)
  const d = Math.abs(a1 - a2) % (2 * Math.PI)
  return d > Math.PI ? 2 * Math.PI - d : d
}

/** Pairs of lines that share a city: [shared city, other end of one, other end of the other]. */
function fans(edges: readonly Edge[]): [number, number, number][] {
  const out: [number, number, number][] = []
  edges.forEach(([a, b], i) => {
    edges.slice(i + 1).forEach(([c, d]) => {
      if (a === c) out.push([a, b, d])
      else if (a === d) out.push([a, b, c])
      else if (b === c) out.push([b, a, d])
      else if (b === d) out.push([b, a, c])
    })
  })
  return out
}

/** Is anything cluttered: overlapping footprints, a dot on a line, or two lines on top of each other? */
export function isCluttered(items: Footprint[], edges: readonly Edge[]): boolean {
  const boxes = items.some((a, i) =>
    items.slice(i + 1).some((b) => {
      const o = overlap(a, b)
      return o.x > 0.5 && o.y > 0.5
    }),
  )
  const dotOnLine = edges.some(([a, b]) =>
    items.some((p, c) => {
      if (c === a || c === b) return false
      const q = nearestOnSegment(p, items[a]!, items[b]!)
      return Math.hypot(p.x - q.x, p.y - q.y) < LINE_CLEARANCE * SLACK
    }),
  )
  const stacked = fans(edges).some(([o, a, b]) => angleAt(items[o]!, items[a]!, items[b]!) < MIN_ANGLE * SLACK)
  return boxes || dotOnLine || stacked
}

/**
 * Tidy the cities up, keeping the arrangement as it is where it's fine:
 * - overlapping footprints are pushed apart, each pair along the axis needing the least movement;
 * - a dot too close to a line it isn't on (one of `edges`) is pushed off it, sideways;
 * - two lines from the same city at a very small angle get their far ends turned apart.
 * The centres stay in `box`. Deterministic. Returns the new centres, in the same order. Best
 * effort: crossings between unrelated lines aren't avoided, and when there isn't room for
 * everything, something stays cluttered.
 */
export function declutter(items: Footprint[], edges: readonly Edge[], box: Box): Point[] {
  const pts = items.map((it) => ({ ...it }))
  const fanList = fans(edges)
  for (let round = 0; round < ROUNDS; round++) {
    let moved = false

    // Footprints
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

    // Dots on lines: move the dot off, at right angles to the line
    for (const [a, b] of edges) {
      const pa = pts[a]!
      const pb = pts[b]!
      pts.forEach((p, c) => {
        if (c === a || c === b) return
        const q = nearestOnSegment(p, pa, pb)
        let dx = p.x - q.x
        let dy = p.y - q.y
        let d = Math.hypot(dx, dy)
        if (d >= LINE_CLEARANCE) return
        moved = true
        if (d < 1e-6) {
          // Exactly on the line: go to the side given by the order, so it's always the same.
          const len = Math.hypot(pb.x - pa.x, pb.y - pa.y) || 1
          dx = -(pb.y - pa.y) / len
          dy = (pb.x - pa.x) / len
          d = 1
        }
        const push = ((LINE_CLEARANCE - Math.max(d, 0)) * STEP) / d
        p.x += dx * push
        p.y += dy * push
      })
    }

    // Lines on top of each other: turn the far ends apart, around the shared city
    for (const [o, a, b] of fanList) {
      const po = pts[o]!
      const pa = pts[a]!
      const pb = pts[b]!
      const angle = angleAt(po, pa, pb)
      if (angle >= MIN_ANGLE) continue
      moved = true
      const turn = ((MIN_ANGLE - angle) * STEP) / 2
      // Turn a and b in opposite directions (by order when the lines coincide exactly).
      const cross = (pa.x - po.x) * (pb.y - po.y) - (pa.y - po.y) * (pb.x - po.x)
      const dir = cross === 0 ? 1 : Math.sign(cross)
      rotate(pa, po, -dir * turn)
      rotate(pb, po, dir * turn)
    }

    for (const p of pts) {
      p.x = Math.min(box.x1, Math.max(box.x0, p.x))
      p.y = Math.min(box.y1, Math.max(box.y0, p.y))
    }
    if (!moved) break
  }
  return pts.map(({ x, y }) => ({ x, y }))
}

/** Rotate p around o by `angle` radians, in place. */
function rotate(p: Point, o: Point, angle: number) {
  const cos = Math.cos(angle)
  const sin = Math.sin(angle)
  const x = p.x - o.x
  const y = p.y - o.y
  p.x = o.x + x * cos - y * sin
  p.y = o.y + x * sin + y * cos
}
