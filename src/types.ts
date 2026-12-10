export interface City {
  id: string
  name: string
  /** Longer name for search results, e.g. "Lund, Skåne, Sweden". */
  label?: string
  /** ISO 3166-1 alpha-3 country code from the geocoder, e.g. "SWE". Only on search results. */
  country?: string
  /** Real-world position: where the Map view puts the city, and how the time layout is oriented. */
  lat: number
  lon: number
}

export interface Leg {
  from: string
  to: string
  /** Driving time in minutes (already rounded). */
  minutes: number
}

export interface Point {
  x: number
  y: number
}

/** How the cities are placed: real places on a map, to scale with travel time, or by hand. */
export type View = 'map' | 'time' | 'free'
