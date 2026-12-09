import type { City, Leg } from '../types'

/** Order-independent key for the pair a–b. */
export const legKey = (a: string, b: string) => (a < b ? `${a}|${b}` : `${b}|${a}`)

export interface Network {
  /** Legs worth drawing: those that don't just pass through another city. */
  drawnLegs: Leg[]
  /** Travel time between two cities (direct leg, or shortest path if none is known). */
  time(a: string, b: string): number
  /** The cities passed on the way from a to b, following drawn legs only. */
  drawnPath(a: string, b: string): string[]
}

/**
 * A leg is hidden from the graph when driving via another city takes (almost)
 * no longer – e.g. Stockholm–Gothenburg goes through Jönköping. Drawing such a
 * leg would make an exact time-to-scale layout impossible, and adds clutter.
 */
const VIA_TOLERANCE = 1.05

function shortestPaths(ids: string[], legs: Leg[]) {
  const dist = new Map<string, number>()
  const next = new Map<string, string>()
  const k = (a: string, b: string) => `${a}>${b}`
  for (const a of ids) {
    for (const b of ids) dist.set(k(a, b), a === b ? 0 : Infinity)
  }
  for (const l of legs) {
    dist.set(k(l.from, l.to), l.minutes)
    dist.set(k(l.to, l.from), l.minutes)
    next.set(k(l.from, l.to), l.to)
    next.set(k(l.to, l.from), l.from)
  }
  // Floyd–Warshall; fine for the handful of cities in a trip.
  for (const m of ids) {
    for (const a of ids) {
      for (const b of ids) {
        const via = dist.get(k(a, m))! + dist.get(k(m, b))!
        if (via < dist.get(k(a, b))!) {
          dist.set(k(a, b), via)
          next.set(k(a, b), next.get(k(a, m))!)
        }
      }
    }
  }
  return {
    dist: (a: string, b: string) => dist.get(k(a, b)) ?? Infinity,
    path(a: string, b: string): string[] {
      if (a === b) return [a]
      if (!next.has(k(a, b))) return []
      const out = [a]
      let cur = a
      while (cur !== b) {
        cur = next.get(k(cur, b))!
        out.push(cur)
      }
      return out
    },
  }
}

export function buildNetwork(cities: City[], legs: Leg[]): Network {
  const ids = cities.map((c) => c.id)
  const direct = new Map(legs.map((l) => [legKey(l.from, l.to), l.minutes]))

  const drawnLegs = legs.filter((l) =>
    ids.every((via) => {
      if (via === l.from || via === l.to) return true
      const a = direct.get(legKey(l.from, via))
      const b = direct.get(legKey(via, l.to))
      return a === undefined || b === undefined || a + b > l.minutes * VIA_TOLERANCE
    }),
  )

  const all = shortestPaths(ids, legs)
  const drawn = shortestPaths(ids, drawnLegs)

  return {
    drawnLegs,
    time: (a, b) => direct.get(legKey(a, b)) ?? all.dist(a, b),
    drawnPath: (a, b) => drawn.path(a, b),
  }
}
