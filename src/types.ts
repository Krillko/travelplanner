export interface City {
  id: string
  name: string
  /** Longer name for search results, e.g. "Lund, Skåne, Sweden". */
  label?: string
  /** Real-world position, only used to orient the layout loosely like a map. */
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
