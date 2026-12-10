import type { TravelTimeProvider } from './types'

// api.openrouteservice.org was shut down in Nov 2026; HeiGIT now serves all its APIs from
// api.heigit.org/<service>/<version>. Same API keys.
// https://ask.openrouteservice.org/t/deprecating-api-openrouteservice-org-in-favour-of-api-heigit-org/7912
const ROUTING = 'https://api.heigit.org/openrouteservice/v2'
const GEOCODING = 'https://api.heigit.org/pelias/v1'

interface GeocodeFeature {
  geometry: { coordinates: [number, number] }
  properties: { gid: string; name: string; label: string; country_a?: string }
}

/**
 * openrouteservice (OpenStreetMap data). Times are computed from road network and typical speeds,
 * never live traffic. Free plan: https://openrouteservice.org/plans/
 */
export function createOrsProvider(apiKey: string): TravelTimeProvider {
  async function check(res: Response) {
    if (res.ok) return res.json()
    let detail = ''
    try {
      const body = await res.json()
      detail = body?.error?.message ?? body?.error ?? ''
    } catch {
      /* not JSON */
    }
    throw new Error(`openrouteservice ${res.status}${detail ? `: ${detail}` : ''}`)
  }

  return {
    async searchCities(text, signal) {
      const params = new URLSearchParams({ api_key: apiKey, text, layers: 'locality', size: '6' })
      const res = await fetch(`${GEOCODING}/autocomplete?${params}`, { signal })
      const data: { features: GeocodeFeature[] } = await check(res)
      return data.features.map((f) => ({
        id: f.properties.gid,
        name: f.properties.name,
        label: f.properties.label,
        ...(f.properties.country_a ? { country: f.properties.country_a } : {}),
        lon: f.geometry.coordinates[0],
        lat: f.geometry.coordinates[1],
      }))
    },

    async durations(origins, destinations) {
      // One matrix request: locations = origins + destinations, addressed by index.
      const locations = [...origins, ...destinations].map((c) => [c.lon, c.lat])
      const res = await fetch(`${ROUTING}/matrix/driving-car`, {
        method: 'POST',
        headers: { Authorization: apiKey, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          locations,
          sources: origins.map((_, i) => i),
          destinations: destinations.map((_, i) => origins.length + i),
          metrics: ['duration'],
        }),
      })
      const data: { durations: (number | null)[][] } = await check(res)
      return data.durations.map((row) => row.map((s) => (s === null ? null : s / 60)))
    },
  }
}
