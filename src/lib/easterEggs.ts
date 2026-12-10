import type { City } from '../types'

/** A YouTube video started at `start` seconds, or a question whose answer shows on a click. */
export type EasterEgg =
  | { kind: 'video'; id: string; start: number; title: string }
  | { kind: 'joke'; question: string; answer: string }

/** The geocoder's Pyongyang. Matched by place, since its name depends on the language. */
const PYONGYANG = { lat: 39.026, lon: 125.756 }
const NEAR_DEG = 0.1

const near = (city: City, p: { lat: number; lon: number }) =>
  Math.abs(city.lat - p.lat) < NEAR_DEG && Math.abs(city.lon - p.lon) < NEAR_DEG

/**
 * What picking `city` in the search sets off, and whether the city is still added. `country`
 * comes from the geocoder, so this only applies to cities picked in the search.
 */
export function easterEggFor(city: City): { egg: EasterEgg; add: boolean } | null {
  if (city.country === 'RUS') {
    return {
      egg: { kind: 'video', id: '19J9ciOwKqg', start: 36, title: 'Karl Gerhard – Hurra, hurra vad det är roligt i Moskva' },
      add: false,
    }
  }
  if (near(city, PYONGYANG)) {
    return {
      egg: {
        kind: 'joke',
        question: 'What was the last word of Kim Jong-il?',
        answer: '“I wish I was Kim Jong-well”',
      },
      add: true,
    }
  }
  return null
}
