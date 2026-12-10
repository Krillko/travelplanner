import type { City, Leg } from '../types'

/** The city a first visit starts with. An ordinary city: it can be removed like any other. */
export const defaultCityId = 'sto'

export const cities: City[] = [
  { id: 'sto', name: 'Stockholm', lat: 59.3293, lon: 18.0686 },
  { id: 'upp', name: 'Uppsala', lat: 59.8586, lon: 17.6389 },
  { id: 'got', name: 'Gothenburg', lat: 57.7089, lon: 11.9746 },
  { id: 'jkg', name: 'Jönköping', lat: 57.7826, lon: 14.1618 },
  { id: 'mmx', name: 'Malmö', lat: 55.605, lon: 13.0038 },
  { id: 'lnd', name: 'Lund', lat: 55.7047, lon: 13.191 },
  { id: 'vxo', name: 'Växjö', lat: 56.8777, lon: 14.8094 },
  { id: 'vas', name: 'Västerås', lat: 59.6099, lon: 16.5448 },
  { id: 'udd', name: 'Uddevalla', lat: 58.3498, lon: 11.9424 },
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
  { from: 'upp', to: 'got', minutes: h(5) }, // E18/E20 via Västerås, not via Stockholm
  { from: 'upp', to: 'jkg', minutes: h(4, 30) }, // via Stockholm
  { from: 'upp', to: 'mmx', minutes: h(7, 30) }, // via Stockholm
  { from: 'jkg', to: 'got', minutes: h(1, 45) },
  { from: 'jkg', to: 'mmx', minutes: h(3) },

  // Lund
  { from: 'lnd', to: 'mmx', minutes: h(0, 15) },
  { from: 'lnd', to: 'got', minutes: h(2, 45) },
  { from: 'lnd', to: 'jkg', minutes: h(2, 45) },
  { from: 'lnd', to: 'sto', minutes: h(6, 15) },
  { from: 'lnd', to: 'upp', minutes: h(7, 15) },

  // Växjö
  { from: 'vxo', to: 'jkg', minutes: h(1, 30) },
  { from: 'vxo', to: 'lnd', minutes: h(2, 15) },
  { from: 'vxo', to: 'mmx', minutes: h(2, 30) },
  { from: 'vxo', to: 'got', minutes: h(3, 15) },
  { from: 'vxo', to: 'sto', minutes: h(5) },
  { from: 'vxo', to: 'upp', minutes: h(6) },

  // Västerås
  { from: 'vas', to: 'upp', minutes: h(1) },
  { from: 'vas', to: 'sto', minutes: h(1, 15) },
  { from: 'vas', to: 'jkg', minutes: h(3, 30) }, // via Örebro
  { from: 'vas', to: 'got', minutes: h(4, 15) },
  { from: 'vas', to: 'vxo', minutes: h(5) },
  { from: 'vas', to: 'lnd', minutes: h(6, 15) },
  { from: 'vas', to: 'mmx', minutes: h(6, 30) },

  // Uddevalla
  { from: 'udd', to: 'got', minutes: h(0, 45) },
  { from: 'udd', to: 'jkg', minutes: h(2, 30) },
  { from: 'udd', to: 'lnd', minutes: h(3, 30) },
  { from: 'udd', to: 'mmx', minutes: h(3, 45) },
  { from: 'udd', to: 'vxo', minutes: h(4) },
  { from: 'udd', to: 'vas', minutes: h(4, 15) },
  { from: 'udd', to: 'upp', minutes: h(5, 15) },
  { from: 'udd', to: 'sto', minutes: h(5, 30) },
]
