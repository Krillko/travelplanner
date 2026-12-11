import type { City, Point, View } from '../types'
import { toTripSettings, type TripSettings } from './tripSettings'

/**
 * "Copy link with data": the user's data in the URL fragment (#data=…), as deflated,
 * base64url-encoded JSON. The fragment never reaches the server.
 *
 * Carries the cities, the Free arrangement, the view, the route (with the days added and the
 * dates locked at each stop), the trip settings, the hidden connections and the cached travel
 * times between those cities (so opening the link needs no API calls).
 *
 * A stopgap for the prototype: the format and length don't matter, a real version would store
 * trips on a server.
 */
export interface SharedData {
  cities: City[]
  free: Record<string, Point>
  view: View
  /** The route: city ids in travel order. */
  route: string[]
  /** Days added at each stop of `route` ("Add day"). */
  routeDays: number[]
  /** Locked date ("YYYY-MM-DD") at each stop of `route`, or null. */
  routeLocks: (string | null)[]
  /** Null for links copied before the settings were shared: the visitor's own are kept. */
  settings: TripSettings | null
  /** Hidden connections (legKey()s); null for links copied before they were shared. */
  hidden: string[] | null
  /** Travel time cache entries, keyed like TravelTimeCache. */
  times: Record<string, number>
}

const PREFIX = '#data='
const VERSION = 1

function toBase64Url(bytes: Uint8Array): string {
  let binary = ''
  for (const b of bytes) binary += String.fromCharCode(b)
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

function fromBase64Url(text: string): Uint8Array<ArrayBuffer> {
  const b64 = text.replace(/-/g, '+').replace(/_/g, '/')
  const binary = atob(b64 + '='.repeat((4 - (b64.length % 4)) % 4))
  return Uint8Array.from(binary, (c) => c.charCodeAt(0))
}

async function through(
  bytes: Uint8Array<ArrayBuffer>,
  stream: CompressionStream | DecompressionStream,
): Promise<Uint8Array<ArrayBuffer>> {
  const out = new Blob([bytes]).stream().pipeThrough(stream)
  return new Uint8Array(await new Response(out).arrayBuffer())
}

/** A link to this page carrying `data`. */
export async function shareUrl(data: SharedData): Promise<string> {
  const json = JSON.stringify({ v: VERSION, ...data })
  const packed = await through(new TextEncoder().encode(json), new CompressionStream('deflate-raw'))
  return `${location.origin}${location.pathname}${PREFIX}${toBase64Url(packed)}`
}

/** True if the page was opened with shared data in the URL. */
export const hasSharedData = () => location.hash.startsWith(PREFIX)

/** The shared data in the URL, or null if there is none. Throws if it can't be read. */
export async function readSharedData(): Promise<SharedData | null> {
  if (!hasSharedData()) return null
  const bytes = await through(fromBase64Url(location.hash.slice(PREFIX.length)), new DecompressionStream('deflate-raw'))
  return validate(JSON.parse(new TextDecoder().decode(bytes)))
}

const isNumber = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x)
const isRecord = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null

/** Check the shape of untrusted data from a URL; keep only what we understand. */
function validate(raw: unknown): SharedData {
  const fail = (): never => {
    throw new Error('The link’s data is damaged or from a newer version of the app.')
  }
  if (!isRecord(raw) || raw.v !== VERSION || !Array.isArray(raw.cities)) return fail()

  const cities: City[] = raw.cities.map((c: unknown) => {
    if (!isRecord(c) || typeof c.id !== 'string' || typeof c.name !== 'string') return fail()
    if (!isNumber(c.lat) || !isNumber(c.lon)) return fail()
    return { id: c.id, name: c.name, lat: c.lat, lon: c.lon, ...(typeof c.label === 'string' ? { label: c.label } : {}) }
  })
  const ids = new Set(cities.map((c) => c.id))

  const free: Record<string, Point> = {}
  if (isRecord(raw.free)) {
    for (const [id, p] of Object.entries(raw.free)) {
      if (ids.has(id) && isRecord(p) && isNumber(p.x) && isNumber(p.y)) free[id] = { x: p.x, y: p.y }
    }
  }

  // Optional: links copied before the route (or its added days or locks) was shared don't have it.
  const route: string[] = []
  const routeDays: number[] = []
  const routeLocks: (string | null)[] = []
  if (Array.isArray(raw.route)) {
    const days = Array.isArray(raw.routeDays) ? raw.routeDays : []
    const locks = Array.isArray(raw.routeLocks) ? raw.routeLocks : []
    raw.route.forEach((id: unknown, i) => {
      if (typeof id !== 'string' || !ids.has(id)) return
      const d: unknown = days[i]
      route.push(id)
      routeDays.push(isNumber(d) && d > 0 ? Math.min(Math.floor(d), 365) : 0)
      const lock: unknown = locks[i]
      routeLocks.push(typeof lock === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(lock) ? lock : null)
    })
  }

  // Optional: links copied before the trip settings were shared don't have them.
  const settings = isRecord(raw.settings) ? toTripSettings(raw.settings) : null

  // Optional too. Only connections between the link's cities.
  const hidden = Array.isArray(raw.hidden)
    ? raw.hidden.filter(
        (k): k is string => typeof k === 'string' && k.split('|').length === 2 && k.split('|').every((id) => ids.has(id)),
      )
    : null

  const views: readonly View[] = ['map', 'time', 'free']
  const view = views.find((v) => v === raw.view) ?? 'map'

  const times: Record<string, number> = {}
  if (isRecord(raw.times)) {
    for (const [key, minutes] of Object.entries(raw.times)) {
      if (isNumber(minutes) && minutes > 0) times[key] = minutes
    }
  }
  return { cities, free, view, route, routeDays, routeLocks, settings, hidden, times }
}
