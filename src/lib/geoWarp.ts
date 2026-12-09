import type { City, Point } from '../types'

/**
 * Maps geographic coordinates into the time layout's minute space, so a map can be drawn under
 * the graph with every city exactly on its dot.
 *
 * 1. A similarity transform (scale, rotation, maybe mirror, shift) fitted to all cities.
 * 2. A thin-plate spline on what's left over, bending the map smoothly so each city lands exactly
 *    on its layout position. Far from the cities the map is only scaled and rotated.
 *
 * Places where driving is slow for the distance get stretched – it is a time map, not a map.
 */
export type GeoWarp = (lon: number, lat: number) => Point

/** Used when there's only one city, so there's nothing to fit a scale to. */
const DEFAULT_KM_PER_MINUTE = 1.3

const U = (r2: number) => (r2 === 0 ? 0 : r2 * Math.log(r2) * 0.5) // r² log r, from r²

export function createGeoWarp(cities: City[], positions: Map<string, Point>): GeoWarp {
  const placed = cities.filter((c) => positions.has(c.id))
  if (placed.length === 0) return (lon, lat) => ({ x: lon, y: -lat })

  // Geographic km, y down like the screen.
  const lat0 = placed.reduce((s, c) => s + c.lat, 0) / placed.length
  const kx = 111.32 * Math.cos((lat0 * Math.PI) / 180)
  const ky = 110.57
  const toKm = (lon: number, lat: number): Point => ({ x: lon * kx, y: -lat * ky })

  const src = placed.map((c) => toKm(c.lon, c.lat))
  const dst = placed.map((c) => positions.get(c.id)!)
  const similarity = fitSimilarity(src, dst)
  if (placed.length < 3) return (lon, lat) => similarity(toKm(lon, lat))

  const spline = fitSpline(
    src.map(similarity),
    dst.map((q, i) => {
      const p = similarity(src[i]!)
      return { x: q.x - p.x, y: q.y - p.y }
    }),
  )
  return (lon, lat) => {
    const p = similarity(toKm(lon, lat))
    if (!spline) return p
    const d = spline(p)
    return { x: p.x + d.x, y: p.y + d.y }
  }
}

/** Least-squares scale + rotation (+ mirror if it fits better) + translation, src → dst. */
function fitSimilarity(src: Point[], dst: Point[]): (p: Point) => Point {
  const mean = (ps: Point[]) => ({
    x: ps.reduce((s, p) => s + p.x, 0) / ps.length,
    y: ps.reduce((s, p) => s + p.y, 0) / ps.length,
  })
  const sc = mean(src)
  const dc = mean(dst)
  const s = src.map((p) => ({ x: p.x - sc.x, y: p.y - sc.y }))
  const d = dst.map((p) => ({ x: p.x - dc.x, y: p.y - dc.y }))
  const ss = s.reduce((acc, p) => acc + p.x * p.x + p.y * p.y, 0)

  if (ss < 1e-9) {
    // One city (or all in one place): fixed scale, no rotation.
    const k = 1 / DEFAULT_KM_PER_MINUTE
    return (p) => ({ x: dc.x + (p.x - sc.x) * k, y: dc.y + (p.y - sc.y) * k })
  }

  let best = { err: Infinity, a: 1, b: 0, mirror: 1 }
  for (const mirror of [1, -1]) {
    // dst ≈ [a -b; b a] · (mirror·x, y)
    let a = 0
    let b = 0
    s.forEach((p, i) => {
      const x = p.x * mirror
      a += x * d[i]!.x + p.y * d[i]!.y
      b += x * d[i]!.y - p.y * d[i]!.x
    })
    a /= ss
    b /= ss
    const err = s.reduce((acc, p, i) => {
      const x = p.x * mirror
      return acc + (a * x - b * p.y - d[i]!.x) ** 2 + (b * x + a * p.y - d[i]!.y) ** 2
    }, 0)
    if (err < best.err) best = { err, a, b, mirror }
  }
  const { a, b, mirror } = best
  return (p) => {
    const x = (p.x - sc.x) * mirror
    const y = p.y - sc.y
    return { x: dc.x + a * x - b * y, y: dc.y + b * x + a * y }
  }
}

/** Thin-plate spline interpolating displacements `disp` at `ctrl`. Null if the system is singular. */
function fitSpline(ctrl: Point[], disp: Point[]): ((p: Point) => Point) | null {
  const n = ctrl.length
  // Normalise coordinates for numerical stability.
  const cx = ctrl.reduce((s, p) => s + p.x, 0) / n
  const cy = ctrl.reduce((s, p) => s + p.y, 0) / n
  const L = Math.max(...ctrl.map((p) => Math.hypot(p.x - cx, p.y - cy))) || 1
  const c = ctrl.map((p) => ({ x: (p.x - cx) / L, y: (p.y - cy) / L }))

  // [K P; Pᵀ 0] [w; a] = [v; 0], solved for x and y displacements at once.
  const m = n + 3
  const A = Array.from({ length: m }, () => new Array<number>(m + 2).fill(0))
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < n; j++) A[i]![j] = U((c[i]!.x - c[j]!.x) ** 2 + (c[i]!.y - c[j]!.y) ** 2)
    const P = [1, c[i]!.x, c[i]!.y]
    P.forEach((v, k) => {
      A[i]![n + k] = v
      A[n + k]![i] = v
    })
    A[i]![m] = disp[i]!.x
    A[i]![m + 1] = disp[i]!.y
  }
  const sol = solve(A, m)
  if (!sol) return null

  return (p) => {
    const x = (p.x - cx) / L
    const y = (p.y - cy) / L
    let dx = sol[n]![0] + sol[n + 1]![0] * x + sol[n + 2]![0] * y
    let dy = sol[n]![1] + sol[n + 1]![1] * x + sol[n + 2]![1] * y
    for (let i = 0; i < n; i++) {
      const u = U((x - c[i]!.x) ** 2 + (y - c[i]!.y) ** 2)
      dx += sol[i]![0] * u
      dy += sol[i]![1] * u
    }
    return { x: dx, y: dy }
  }
}

/** Gaussian elimination with partial pivoting on an m × (m+2) augmented matrix. */
function solve(A: number[][], m: number): [number, number][] | null {
  for (let col = 0; col < m; col++) {
    let pivot = col
    for (let r = col + 1; r < m; r++) if (Math.abs(A[r]![col]!) > Math.abs(A[pivot]![col]!)) pivot = r
    if (Math.abs(A[pivot]![col]!) < 1e-10) return null // e.g. all cities on a line
    ;[A[col], A[pivot]] = [A[pivot]!, A[col]!]
    for (let r = 0; r < m; r++) {
      if (r === col) continue
      const f = A[r]![col]! / A[col]![col]!
      if (f === 0) continue
      for (let k = col; k < m + 2; k++) A[r]![k] = A[r]![k]! - f * A[col]![k]!
    }
  }
  return A.map((row, i) => [row[m]! / row[i]!, row[m + 1]! / row[i]!])
}
