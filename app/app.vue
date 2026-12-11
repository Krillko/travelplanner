<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import TravelGraph from './components/TravelGraph.vue'
import RouteList, { type RouteRow } from './components/RouteList.vue'
import CitySearch from './components/CitySearch.vue'
import EasterEggDialog from './components/EasterEggDialog.vue'
import TripSettingsPanel from './components/TripSettings.vue'
import { dayDate, dayIndex, dayLabel, dayLevel, planDays } from './lib/days'
import { defaultTripSettings, loadTripSettings, sameTripSettings, saveTripSettings } from './lib/tripSettings'
import { easterEggFor, type EasterEgg } from './lib/easterEggs'
import { cities as demoCities, defaultCityId, legs as demoLegs } from './data/trip'
import { buildNetwork, legKey } from './lib/network'
import { createOrsProvider } from './lib/providers/ors'
import { TravelTimeCache } from './lib/travelTimes'
import {
  loadCities,
  loadFree,
  loadHiddenLegs,
  loadView,
  saveCities,
  saveFree,
  saveHiddenLegs,
  saveView,
} from './lib/cityStore'
import { hasSharedData, readSharedData, shareUrl, type SharedData } from './lib/shareLink'
import type { City, Point, View } from './types'

// --- Cities and travel times ------------------------------------------------
const orsKey = useRuntimeConfig().public.orsApiKey
const provider = orsKey ? createOrsProvider(orsKey) : null
const cache = new TravelTimeCache()
/** Bumped when the cache changes (it isn't reactive itself). */
const cacheVersion = ref(0)

/** The user's cities, persisted in localStorage. A first visit starts with Stockholm. */
const cities = ref<City[]>(loadCities())
watch(cities, saveCities, { deep: true })

/** API times where we have them; the hard-coded demo times fill the gaps. */
const legs = computed(() => {
  void cacheVersion.value
  const api = cache.legs(cities.value)
  const have = new Set(api.map((l) => legKey(l.from, l.to)))
  const ids = new Set(cities.value.map((c) => c.id))
  const demo = demoLegs.filter((l) => ids.has(l.from) && ids.has(l.to) && !have.has(legKey(l.from, l.to)))
  return [...api, ...demo]
})
const apiLegCount = computed(() => {
  void cacheVersion.value
  return cache.legs(cities.value).length
})

const network = computed(() => buildNetwork(cities.value, legs.value))
const cityName = (id: string) => cities.value.find((c) => c.id === id)?.name ?? id

const loadingTimes = ref(false)
const timesError = ref<string | null>(null)

async function fetchMissingTimes() {
  if (!provider || cache.missing(cities.value).length === 0) return
  loadingTimes.value = true
  timesError.value = null
  try {
    await cache.fill(cities.value, provider)
    cacheVersion.value++
  } catch (e) {
    timesError.value = (e as Error).message
  } finally {
    loadingTimes.value = false
  }
}

onMounted(fetchMissingTimes)

/** Within ~3–5 km: geocoders and our demo data put a city's point in slightly different places. */
const SAME_PLACE_DEG = 0.05
const isSamePlace = (a: City, b: City) =>
  Math.abs(a.lat - b.lat) < SAME_PLACE_DEG && Math.abs(a.lon - b.lon) < SAME_PLACE_DEG

/** An easter egg set off by picking a city in the search. */
const egg = ref<EasterEgg | null>(null)

function addCity(city: City) {
  selectedId.value = null // no selection while adding cities
  const found = easterEggFor(city)
  egg.value = found?.egg ?? null
  if (found && !found.add) return
  if (cities.value.some((c) => c.id === city.id || isSamePlace(c, city))) return // already there
  cities.value.push(city)
  void fetchMissingTimes()
}

/** Adds the demo cities (the ones used while prototyping) to the list. */
function testPopulate() {
  selectedId.value = null
  const toAdd = demoCities.filter((d) => !cities.value.some((c) => c.id === d.id || isSamePlace(c, d)))
  cities.value.push(...toAdd)
  void fetchMissingTimes()
}

/** Remove a city from the graph, and from the route wherever it's a stop. */
function removeCity(id: string) {
  cities.value = cities.value.filter((c) => c.id !== id)
  stops.value = stops.value.filter((s) => s.cityId !== id)
  mergeRepeats()
  free.value.delete(id)
  if (selectedId.value === id) selectedId.value = null
}

/** Empty the list (and the route). Fetched travel times stay cached. */
function clearCities() {
  cities.value = []
  selectedId.value = null
  free.value = new Map()
  hiddenLegs.value = new Set()
  if (view.value === 'free') view.value = 'map'
  reset()
}

// --- Adding -----------------------------------------------------------------
/** On: clicking a city also adds it to the route. Off: clicks only select. Dragging works either way. */
const adding = ref(false)

// --- Selection ----------------------------------------------------------------
/** Last clicked city. */
const selectedId = ref<string | null>(null)

function selectCity(id: string) {
  selectedId.value = id
  if (adding.value) addStop(id)
}

// --- View: Map / Travel time / Free --------------------------------------------
const view = ref<View>(loadView())
watch(view, (v) => saveView(v))

/** Positions in the Free view, persisted in localStorage. */
const free = ref(loadFree())
watch(free, (m) => saveFree(m), { deep: true })

/** Start a Free arrangement from what was on screen (dragging a city in Map or Travel time). */
function freeze(positions: Map<string, Point>) {
  free.value = positions
  view.value = 'free'
}

function moveCity(id: string, position: Point) {
  free.value.set(id, position)
}

// --- Route ------------------------------------------------------------------
/** A stop has its own id, since the same city can be visited more than once. */
interface Stop {
  uid: number
  cityId: string
  /** Days added by the user here ("Add day"): everything after this stop is that much later. */
  extraDays: number
  /** "Be here on this date" ("YYYY-MM-DD"): the dates around it adjust. Needs a start date. */
  lockedDate: string | null
}
let nextUid = 0
const makeStop = (cityId: string): Stop => ({ uid: nextUid++, cityId, extraDays: 0, lockedDate: null })

/** The route: empty until the first city is clicked while Adding, which becomes the start. */
const stops = ref<Stop[]>([])
const stopIds = computed(() => stops.value.map((s) => s.cityId))

function addStop(id: string) {
  if (stops.value.at(-1)?.cityId === id) return // already here
  stops.value.push(makeStop(id))
}

/** The same city twice in a row is a 0 min leg: merge it (keeping the days added at both). */
function mergeRepeats() {
  const merged: Stop[] = []
  for (const s of stops.value) {
    const last = merged.at(-1)
    if (last?.cityId === s.cityId) {
      last.extraDays += s.extraDays
      last.lockedDate ??= s.lockedDate
    } else merged.push(s)
  }
  stops.value = merged
}

/** "Add day" / "Remove day" in a stop's menu in the timeline. */
function changeDays(index: number, delta: number) {
  const stop = stops.value[index]
  if (stop) stop.extraDays = Math.max(0, stop.extraDays + delta)
}

/** "Lock date…" / "Unlock" in a stop's menu. */
function setLock(index: number, date: string | null) {
  const stop = stops.value[index]
  if (stop) stop.lockedDate = date
}

function removeStop(index: number) {
  stops.value.splice(index, 1)
  mergeRepeats()
}

function moveStop(from: number, to: number) {
  const [stop] = stops.value.splice(from, 1)
  stops.value.splice(to, 0, stop!)
}

function reset() {
  stops.value = []
}

const routeLegs = computed(() =>
  stopIds.value.slice(1).map((to, i) => {
    const from = stopIds.value[i]!
    return { from, to, minutes: network.value.time(from, to) }
  }),
)

// --- Trip settings and days -------------------------------------------------------
const tripSettings = ref(loadTripSettings())
watch(tripSettings, saveTripSettings, { deep: true })

const dayPlan = computed(() =>
  planDays(
    routeLegs.value.map((l) => l.minutes),
    stops.value.map((s) => s.extraDays),
    // Locks are dates, so they only apply with a start date.
    stops.value.map((s) => {
      const start = tripSettings.value.startDate
      return s.lockedDate && start ? dayIndex(s.lockedDate, start) : null
    }),
    tripSettings.value.preferredMaxMinutes,
    tripSettings.value.absoluteMaxMinutes,
  ),
)

const routeRows = computed<RouteRow[]>(() => {
  const { arrival, departure, dayMinutes, locks } = dayPlan.value
  const { startDate: start, preferredMaxMinutes: pref, absoluteMaxMinutes: abs } = tripSettings.value
  const mark = (day: number) => {
    const minutes = dayMinutes[day] ?? 0
    return { label: dayLabel(day, start), minutes, level: dayLevel(minutes, pref, abs) }
  }
  /** The days after `from` up to and including `to`. */
  const marks = (from: number, to: number) => Array.from({ length: to - from }, (_, k) => mark(from + 1 + k))
  const last = stops.value.length - 1
  return stops.value.map((s, i) => ({
    uid: s.uid,
    name: cityName(s.cityId),
    minutes: i === 0 ? null : routeLegs.value[i - 1]!.minutes,
    // The days that start between the previous stop and the leg into this one.
    daysBefore: i === 0 ? [mark(0)] : marks(arrival[i - 1]!, departure[i - 1]!),
    daysAfter: i === last ? marks(arrival[i]!, departure[i]!) : [],
    extraDays: s.extraDays,
    lock: s.lockedDate
      ? {
          date: s.lockedDate,
          label: start ? dayLabel(dayIndex(s.lockedDate, start), start) : s.lockedDate,
          status: locks[i] ?? 'inactive',
        }
      : null,
    arrivalDate: start ? dayDate(arrival[i]!, start) : null,
  }))
})

const totalMinutes = computed(() => routeLegs.value.reduce((s, l) => s + l.minutes, 0))

/** Drawn lines the route runs along, in travel order, for highlighting in the graph. */
const routeSegments = computed(() =>
  routeLegs.value.flatMap((l) => {
    const path = network.value.drawnPath(l.from, l.to)
    return path.slice(1).map((to, i) => ({ from: path[i]!, to }))
  }),
)

// --- Hidden connections ("Hide this connection" on a line's time label) ------------
/** Persisted in localStorage, as legKey()s. */
const hiddenLegs = ref(loadHiddenLegs())
watch(hiddenLegs, saveHiddenLegs, { deep: true })

/**
 * The lines to draw: the network's, minus the hidden ones. A line the route runs along stays,
 * so the trip is never cut; the time labels' menu says it can't be hidden.
 */
const shownLegs = computed(() => {
  const onRoute = new Set(routeSegments.value.map((s) => legKey(s.from, s.to)))
  return network.value.drawnLegs.filter((l) => {
    const key = legKey(l.from, l.to)
    return !hiddenLegs.value.has(key) || onRoute.has(key)
  })
})

/** Hidden connections that would otherwise be drawn: "Show all connections" shows while any. */
const hiddenShownCount = computed(() => network.value.drawnLegs.length - shownLegs.value.length)

function setLegHidden(key: string, hidden: boolean) {
  if (hidden) hiddenLegs.value.add(key)
  else hiddenLegs.value.delete(key)
}

// --- Sharing: "Copy link with data" and opening such a link ----------------------
const copyState = ref<'idle' | 'copied' | 'failed'>('idle')
/** Shown when the clipboard can't be used, so the link can be copied by hand. */
const manualLink = ref<string | null>(null)
let copiedTimer = 0

async function copyLink() {
  const url = await shareUrl({
    cities: cities.value,
    free: Object.fromEntries(free.value),
    view: view.value,
    route: stops.value.map((s) => s.cityId),
    routeDays: stops.value.map((s) => s.extraDays),
    routeLocks: stops.value.map((s) => s.lockedDate),
    settings: tripSettings.value,
    hidden: [...hiddenLegs.value].filter((k) => k.split('|').every((id) => cities.value.some((c) => c.id === id))),
    times: cache.entries(cities.value),
  })
  try {
    await navigator.clipboard.writeText(url)
    copyState.value = 'copied'
    manualLink.value = null
    clearTimeout(copiedTimer)
    copiedTimer = window.setTimeout(() => (copyState.value = 'idle'), 2500)
  } catch {
    copyState.value = 'failed'
    manualLink.value = url
  }
}

/** A shared trip waiting for the user to choose: replace their own cities or keep them. */
const incoming = ref<SharedData | null>(null)
/** The question about `incoming` is shown. `incoming` stays until the modal has faded out. */
const shareOpen = ref(false)
const shareError = ref<string | null>(null)

function applyShared(data: SharedData) {
  cities.value = data.cities
  free.value = new Map(Object.entries(data.free))
  view.value = data.view
  selectedId.value = null
  stops.value = data.route.map((id, i) => ({
    ...makeStop(id),
    extraDays: data.routeDays[i] ?? 0,
    lockedDate: data.routeLocks[i] ?? null,
  }))
  if (data.settings) tripSettings.value = { ...data.settings }
  if (data.hidden) hiddenLegs.value = new Set(data.hidden)
  mergeRepeats() // in case the check of the link's data dropped a stop in between
  void fetchMissingTimes()
}

/**
 * Would opening `data` lose something of the user's? Only asks then: not for the same data, not
 * when they only have the default city, and not when the link just adds a route or arrangement.
 */
function wouldReplace(data: SharedData): boolean {
  const ids = (list: City[]) => list.map((c) => c.id).join('|')
  const route = stops.value.map((s) => `${s.cityId}+${s.extraDays}@${s.lockedDate}`)
  const sharedRoute = data.route.map((id, i) => `${id}+${data.routeDays[i] ?? 0}@${data.routeLocks[i] ?? null}`)
  const citiesLost =
    ids(cities.value) !== ids(data.cities) && !cities.value.every((c) => c.id === defaultCityId)
  const freeLost = free.value.size > 0 && JSON.stringify(Object.fromEntries(free.value)) !== JSON.stringify(data.free)
  const routeLost = route.length > 0 && route.join('|') !== sharedRoute.join('|')
  return citiesLost || freeLost || routeLost || settingsLost(data) || hiddenLost(data)
}

/** The link hides other connections, and the user has hidden some. */
function hiddenLost(data: SharedData): boolean {
  const sorted = (keys: Iterable<string>) => [...keys].sort().join(',')
  return data.hidden !== null && hiddenLegs.value.size > 0 && sorted(hiddenLegs.value) !== sorted(data.hidden)
}

/** The link has other trip settings, and the user's aren't just the defaults. */
function settingsLost(data: SharedData): boolean {
  return (
    data.settings !== null &&
    !sameTripSettings(tripSettings.value, data.settings) &&
    !sameTripSettings(tripSettings.value, defaultTripSettings)
  )
}

/** What of the user's a shared link replaces, for the dialog: "your own 2 cities (…), your route and …". */
const replacedText = computed(() => {
  const n = cities.value.length
  const parts = [
    `your own ${n} ${n === 1 ? 'city' : 'cities'} (${listNames(cities.value)})`,
    ...(stops.value.length > 0 ? ['your route'] : []),
    ...(free.value.size > 0 ? ['your Free arrangement'] : []),
    ...(incoming.value && settingsLost(incoming.value) ? ['your trip settings'] : []),
    ...(incoming.value && hiddenLost(incoming.value) ? ['your hidden connections'] : []),
  ]
  return parts.length === 1 ? parts[0] : `${parts.slice(0, -1).join(', ')} and ${parts.at(-1)}`
})

function answerShared(replace: boolean) {
  if (replace && incoming.value) applyShared(incoming.value)
  shareOpen.value = false
  clearSharedData()
}

/** Names for the dialog: the first few, then "and N more". */
const listNames = (list: City[], max = 5) =>
  list.length <= max
    ? list.map((c) => c.name).join(', ')
    : `${list.slice(0, max).map((c) => c.name).join(', ')} and ${list.length - max} more`

/**
 * Remove the data from the address bar, so a reload doesn't load it again. Through Nuxt's router:
 * it handles every URL change (a pasted link too) asynchronously and then writes the URL back,
 * hash included, so a plain history.replaceState could be undone. A newer navigation supersedes
 * the pending one, so this one always lands last.
 */
const router = useRouter()
const clearSharedData = () => void router.replace(router.currentRoute.value.path + location.search)

/** Open shared data in the URL, if any. On load, and when a link is pasted into an open tab (only the #… changes, so no reload). */
async function openSharedLink() {
  if (!hasSharedData()) return
  shareError.value = null
  try {
    const data = await readSharedData()
    if (!data) return
    cache.merge(data.times) // facts about places: always worth keeping
    cacheVersion.value++
    if (wouldReplace(data)) {
      incoming.value = data
      shareOpen.value = true
      return // cleared once the user has answered
    }
    applyShared(data)
  } catch {
    shareError.value = 'The shared link’s data couldn’t be read.'
  }
  clearSharedData()
}
onMounted(() => {
  void openSharedLink()
  window.addEventListener('hashchange', openSharedLink)
})
onUnmounted(() => window.removeEventListener('hashchange', openSharedLink))
</script>


<template>
  <UApp>
    <div class="grid h-dvh grid-cols-[1fr_300px] grid-rows-[minmax(0,1fr)_auto]">
      <main class="relative min-h-0 bg-muted">
        <TravelGraph
          :cities="cities"
          :legs="shownLegs"
          :all-legs="legs"
          :selected-id="selectedId"
          :stops="stopIds"
          :route-segments="routeSegments"
          :adding="adding"
          v-model:view="view"
          :free="free"
          @select="selectCity"
          @deselect="selectedId = null"
          @move="moveCity"
          @freeze="freeze"
          @remove="removeCity"
          :hidden-legs="hiddenLegs"
          :hidden-count="hiddenShownCount"
          @hide-leg="setLegHidden($event, true)"
          @show-leg="setLegHidden($event, false)"
          @show-all-legs="hiddenLegs = new Set()"
        />
      </main>

      <aside class="flex min-h-0 flex-col overflow-y-auto border-l border-default px-5 py-4">
        <section class="flex flex-col gap-3 border-b border-default pb-4">
          <CitySearch :provider="provider" @pick="addCity" @focusin="selectedId = null" />
          <p class="text-sm text-muted">
            <template v-if="loadingTimes">Fetching travel times…</template>
            <template v-else-if="provider">
              Times: openrouteservice ({{ apiLegCount }} of {{ (cities.length * (cities.length - 1)) / 2 }} pairs)
            </template>
            <template v-else>Times: hard-coded demo estimates</template>
          </p>
          <UAlert
            v-if="timesError"
            color="error"
            variant="subtle"
            :description="timesError"
            :actions="[{ label: 'Retry', color: 'error', variant: 'outline', onClick: fetchMissingTimes }]"
          />
          <div class="flex flex-wrap gap-2">
            <UButton label="Test populate" color="neutral" variant="outline" size="sm" @click="testPopulate" />
            <UButton
              label="Clear all cities"
              color="neutral"
              variant="outline"
              size="sm"
              :disabled="cities.length === 0"
              @click="clearCities"
            />
          </div>
          <div>
            <UButton
              :label="copyState === 'copied' ? 'Link copied' : 'Copy link with data'"
              :icon="copyState === 'copied' ? 'i-lucide-check' : 'i-lucide-link'"
              color="neutral"
              variant="outline"
              size="sm"
              title="A link with your cities, route, layout and view"
              :disabled="cities.length === 0"
              @click="copyLink"
            />
          </div>
          <div v-if="manualLink" class="text-sm text-muted">
            Couldn’t use the clipboard. Copy this link:
            <UInput
              class="mt-1 w-full"
              size="sm"
              readonly
              :model-value="manualLink"
              @focus="($event.target as HTMLInputElement).select()"
            />
          </div>
          <UAlert v-if="shareError" color="error" variant="subtle" :description="shareError" />
        </section>

        <TripSettingsPanel v-model="tripSettings" class="border-b border-default py-4" />

        <p class="mt-auto pt-4 text-xs text-muted [&_a]:underline">
          <template v-if="provider">
            Travel times and search ©
            <a href="https://openrouteservice.org/" target="_blank" rel="noopener">openrouteservice.org</a> by HeiGIT,
            map data ©
            <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>
            contributors.
          </template>
          Borders: <a href="https://www.naturalearthdata.com/" target="_blank" rel="noopener">Natural Earth</a>.
          <a href="https://github.com/Krillko/travelplanner" target="_blank" rel="noopener">Source</a> (MIT).
        </p>
      </aside>

      <RouteList
        class="col-span-full min-w-0 border-t border-default"
        :rows="routeRows"
        :total-minutes="totalMinutes"
        :days="dayPlan.days"
        :preferred-max="tripSettings.preferredMaxMinutes"
        :absolute-max="tripSettings.absoluteMaxMinutes"
        v-model:adding="adding"
        @interact="selectedId = null"
        @remove="removeStop"
        @change-days="changeDays"
        @set-lock="setLock"
        :start-date="tripSettings.startDate"
        @move="moveStop"
        @dropped="mergeRepeats"
        @reset="reset"
      />
    </div>

    <EasterEggDialog :egg="egg" @close="egg = null" />

    <UModal
      :open="shareOpen"
      title="Open the shared trip?"
      :close="false"
      @update:open="(open: boolean) => !open && answerShared(false)"
      @after:leave="incoming = null"
    >
      <template #body>
        <div v-if="incoming" class="space-y-2">
          <p>
            The link has {{ incoming.cities.length }} {{ incoming.cities.length === 1 ? 'city' : 'cities' }}:
            {{ listNames(incoming.cities) }}{{
              incoming.route.length > 0 ? `, and a route with ${incoming.route.length} stops` : ''
            }}.
          </p>
          <p>It replaces {{ replacedText }}.</p>
        </div>
      </template>
      <template #footer>
        <div class="flex w-full justify-end gap-2">
          <UButton label="Keep mine" color="neutral" variant="outline" @click="answerShared(false)" />
          <UButton label="Replace mine" @click="answerShared(true)" />
        </div>
      </template>
    </UModal>
  </UApp>
</template>
