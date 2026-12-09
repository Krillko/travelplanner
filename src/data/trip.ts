import type { City, Leg } from '../types'

export const startCityId = 'sto'

export const cities: City[] = [
  { id: 'sto', name: 'Stockholm', lat: 59.3293, lon: 18.0686 },
  { id: 'upp', name: 'Uppsala', lat: 59.8586, lon: 17.6389 },
  { id: 'got', name: 'Gothenburg', lat: 57.7089, lon: 11.9746 },
  { id: 'jkg', name: 'Jönköping', lat: 57.7826, lon: 14.1618 },
  { id: 'mmx', name: 'Malmö', lat: 55.605, lon: 13.0038 },
]

const h = (hours: number, minutes = 0) => hours * 60 + minutes

// Hard-coded for the prototype; will come from a routing API later.
// Every pair has a time, as an API lookup would give.
export const legs: Leg[] = [
  { from: 'sto', to: 'got', minutes: h(5, 15) },
  { from: 'got', to: 'mmx', minutes: h(3) },
  { from: 'mmx', to: 'sto', minutes: h(6, 30) },

  { from: 'sto', to: 'upp', minutes: h(1) },
  { from: 'sto', to: 'jkg', minutes: h(3, 30) },
  { from: 'upp', to: 'got', minutes: h(5) }, // E18/E20, not via Stockholm
  { from: 'upp', to: 'jkg', minutes: h(4, 30) }, // via Stockholm
  { from: 'upp', to: 'mmx', minutes: h(7, 30) }, // via Stockholm
  { from: 'jkg', to: 'got', minutes: h(1, 45) },
  { from: 'jkg', to: 'mmx', minutes: h(3) },
]
