import type { City, Leg } from '../types'

export const cities: City[] = [
  { id: 'sto', name: 'Stockholm', lat: 59.3293, lon: 18.0686 },
  { id: 'got', name: 'Gothenburg', lat: 57.7089, lon: 11.9746 },
  { id: 'mmx', name: 'Malmö', lat: 55.605, lon: 13.0038 },
]

// Hard-coded for the prototype; will come from a routing API later.
export const legs: Leg[] = [
  { from: 'sto', to: 'got', minutes: 5 * 60 + 15 },
  { from: 'got', to: 'mmx', minutes: 3 * 60 },
  { from: 'mmx', to: 'sto', minutes: 6 * 60 + 30 },
]
