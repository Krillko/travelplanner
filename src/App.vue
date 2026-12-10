<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue'
import TravelGraph from './components/TravelGraph.vue'
import RouteList, { type RouteRow } from './components/RouteList.vue'
import CitySearch from './components/CitySearch.vue'
import EasterEggDialog from './components/EasterEggDialog.vue'
import { easterEggFor, type EasterEgg } from './lib/easterEggs'
import { cities as demoCities, defaultCityId, legs as demoLegs } from './data/trip'
import { buildNetwork, legKey } from './lib/network'
import { createOrsProvider } from './lib/providers/ors'
import { TravelTimeCache } from './lib/travelTimes'
import { loadCities, loadFree, loadView, saveCities, saveFree, saveView } from './lib/cityStore'
import { clearSharedData, hasSharedData, readSharedData, shareUrl, type SharedData } from './lib/shareLink'
import type { City, Point, View } from './types'

// --- Cities and travel times ------------------------------------------------
const orsKey = import.meta.env.VITE_ORS_API_KEY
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
  if (view.value === 'free') view.value = 'map'
  reset()
}

// --- Mode -------------------------------------------------------------------
/** add: clicking a city adds it to the route. plan: clicks only select; cities can be dragged. */
type Mode = 'add' | 'plan'
const mode = ref<Mode>('add')

// --- Selection (both modes) -------------------------------------------------
/** Last clicked city. */
const selectedId = ref<string | null>(null)

function selectCity(id: string) {
  selectedId.value = id
  if (mode.value === 'add') addStop(id)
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

const viewHint: Record<View, string> = {
  map: 'Cities at their real places. Lines show driving time but are not to scale.',
  time: 'Line length is driving time, not distance.',
  free: 'Your own arrangement: drag cities anywhere.',
}

// --- Route ------------------------------------------------------------------
/** A stop has its own id, since the same city can be visited more than once. */
interface Stop {
  uid: number
  cityId: string
}
let nextUid = 0
const makeStop = (cityId: string): Stop => ({ uid: nextUid++, cityId })

/** The route: empty until the first city is clicked in Add mode, which becomes the start. */
const stops = ref<Stop[]>([])
const stopIds = computed(() => stops.value.map((s) => s.cityId))

function addStop(id: string) {
  if (stops.value.at(-1)?.cityId === id) return // already here
  stops.value.push(makeStop(id))
}

/** The same city twice in a row is a 0 min leg: merge it. */
function mergeRepeats() {
  stops.value = stops.value.filter((s, i, all) => i === 0 || all[i - 1]!.cityId !== s.cityId)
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

const routeRows = computed<RouteRow[]>(() =>
  stops.value.map((s, i) => ({
    uid: s.uid,
    name: cityName(s.cityId),
    minutes: i === 0 ? null : routeLegs.value[i - 1]!.minutes,
  })),
)

const totalMinutes = computed(() => routeLegs.value.reduce((s, l) => s + l.minutes, 0))

/** Drawn lines the route runs along, in travel order, for highlighting in the graph. */
const routeSegments = computed(() =>
  routeLegs.value.flatMap((l) => {
    const path = network.value.drawnPath(l.from, l.to)
    return path.slice(1).map((to, i) => ({ from: path[i]!, to }))
  }),
)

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
const shareDialog = ref<HTMLDialogElement>()
const shareError = ref<string | null>(null)

function applyShared(data: SharedData) {
  cities.value = data.cities
  free.value = new Map(Object.entries(data.free))
  view.value = data.view
  selectedId.value = null
  stops.value = data.route.map(makeStop)
  mergeRepeats() // in case the check of the link's data dropped a stop in between
  void fetchMissingTimes()
}

/**
 * Would opening `data` lose something of the user's? Only asks then: not for the same data, not
 * when they only have the default city, and not when the link just adds a route or arrangement.
 */
function wouldReplace(data: SharedData): boolean {
  const ids = (list: City[]) => list.map((c) => c.id).join('|')
  const route = stops.value.map((s) => s.cityId)
  const citiesLost =
    ids(cities.value) !== ids(data.cities) && !cities.value.every((c) => c.id === defaultCityId)
  const freeLost = free.value.size > 0 && JSON.stringify(Object.fromEntries(free.value)) !== JSON.stringify(data.free)
  const routeLost = route.length > 0 && route.join('|') !== data.route.join('|')
  return citiesLost || freeLost || routeLost
}

/** What of the user's a shared link replaces, for the dialog: "your own 2 cities (…), your route and …". */
const replacedText = computed(() => {
  const n = cities.value.length
  const parts = [
    `your own ${n} ${n === 1 ? 'city' : 'cities'} (${listNames(cities.value)})`,
    ...(stops.value.length > 0 ? ['your route'] : []),
    ...(free.value.size > 0 ? ['your Free arrangement'] : []),
  ]
  return parts.length === 1 ? parts[0] : `${parts.slice(0, -1).join(', ')} and ${parts.at(-1)}`
})

function answerShared(replace: boolean) {
  if (replace && incoming.value) applyShared(incoming.value)
  incoming.value = null
  shareDialog.value?.close()
  clearSharedData()
}

/** Names for the dialog: the first few, then "and N more". */
const listNames = (list: City[], max = 5) =>
  list.length <= max
    ? list.map((c) => c.name).join(', ')
    : `${list.slice(0, max).map((c) => c.name).join(', ')} and ${list.length - max} more`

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
      await nextTick()
      shareDialog.value?.showModal()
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
  <main class="app">
    <header class="header">
      <h1>Road trip planner</h1>
      <p>{{ viewHint[view] }} Click a city to see all its connections.</p>
    </header>

    <section class="canvas">
      <TravelGraph
        :cities="cities"
        :legs="network.drawnLegs"
        :all-legs="legs"
        :selected-id="selectedId"
        :stops="stopIds"
        :route-segments="routeSegments"
        :plan-mode="mode === 'plan'"
        v-model:view="view"
        :free="free"
        @select="selectCity"
        @deselect="selectedId = null"
        @move="moveCity"
        @freeze="freeze"
        @remove="removeCity"
      />
    </section>

    <aside class="route">
      <div class="cities">
        <CitySearch :provider="provider" @pick="addCity" @focusin="selectedId = null" />
        <p class="hint">
          <template v-if="loadingTimes">Fetching travel times…</template>
          <template v-else-if="provider">
            Times: openrouteservice ({{ apiLegCount }} of {{ (cities.length * (cities.length - 1)) / 2 }} pairs)
          </template>
          <template v-else>Times: hard-coded demo estimates</template>
        </p>
        <p v-if="timesError" class="error">
          {{ timesError }} <button type="button" @click="fetchMissingTimes">Retry</button>
        </p>
        <p class="buttons">
          <button type="button" @click="testPopulate">Test populate</button>
          <button type="button" :disabled="cities.length === 0" @click="clearCities">Clear all cities</button>
        </p>
        <p class="buttons">
          <button
            type="button"
            title="A link with your cities, route, layout and view"
            :disabled="cities.length === 0"
            @click="copyLink"
          >
            {{ copyState === 'copied' ? 'Link copied' : 'Copy link with data' }}
          </button>
        </p>
        <p v-if="manualLink" class="hint">
          Couldn’t use the clipboard. Copy this link:
          <input class="manual-link" readonly :value="manualLink" @focus="($event.target as HTMLInputElement).select()" />
        </p>
        <p v-if="shareError" class="error">{{ shareError }}</p>
      </div>

      <div class="mode">
        <div class="segmented" role="group" aria-label="Mode">
          <button type="button" :aria-pressed="mode === 'add'" @click="mode = 'add'">Add</button>
          <button type="button" :aria-pressed="mode === 'plan'" @click="mode = 'plan'">Plan</button>
        </div>
        <p class="hint">
          {{ mode === 'add' ? 'Click cities to add them to the route.' : 'Click cities to look around.' }}
          Dragging a city switches to the Free view.
        </p>
      </div>

      <RouteList
        :rows="routeRows"
        :total-minutes="totalMinutes"
        @interact="selectedId = null"
        @remove="removeStop"
        @move="moveStop"
        @dropped="mergeRepeats"
        @reset="reset"
      />

      <p class="credits">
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

    <EasterEggDialog :egg="egg" @close="egg = null" />

    <dialog ref="shareDialog" class="share-dialog" @cancel.prevent="answerShared(false)">
      <template v-if="incoming">
        <h2>Open the shared trip?</h2>
        <p>
          The link has {{ incoming.cities.length }} {{ incoming.cities.length === 1 ? 'city' : 'cities' }}:
          {{ listNames(incoming.cities) }}{{
            incoming.route.length > 0 ? `, and a route with ${incoming.route.length} stops` : ''
          }}.
        </p>
        <p>It replaces {{ replacedText }}.</p>
        <p class="buttons">
          <button type="button" @click="answerShared(true)">Replace mine</button>
          <button type="button" @click="answerShared(false)">Keep mine</button>
        </p>
      </template>
    </dialog>
  </main>
</template>

<style scoped>
.app {
  display: grid;
  grid-template-columns: 1fr 280px;
  grid-template-rows: auto 1fr;
  height: 100vh;
}
.header {
  grid-column: 1 / -1;
  padding: 20px 24px 0;
}
.header h1 {
  margin: 0;
  font-size: 20px;
}
.header p {
  margin: 4px 0 0;
  color: #64748b;
  font-size: 14px;
}
.canvas {
  position: relative;
  min-height: 0;
}
.route {
  display: flex;
  flex-direction: column;
  padding: 16px 24px;
  border-left: 1px solid #e2e8f0;
  overflow-y: auto;
}
.credits {
  margin: auto 0 0; /* pushed to the bottom of the panel */
  padding-top: 16px;
  font-size: 11px;
  color: #64748b;
}
.credits a {
  color: inherit;
}
.hint {
  color: #64748b;
}
.cities {
  padding-bottom: 8px;
  margin-bottom: 16px;
  border-bottom: 1px solid #e2e8f0;
}
.buttons {
  display: flex;
  gap: 8px;
}
.cities .hint,
.error {
  font-size: 13px;
}
.error {
  color: #b91c1c;
}
.manual-link {
  display: block;
  width: 100%;
  margin-top: 4px;
  font: inherit;
}
.share-dialog {
  max-width: 420px;
  padding: 20px 24px;
  border: 1px solid #cbd5e1;
}
.share-dialog h2 {
  margin: 0 0 8px;
  font-size: 18px;
}
.share-dialog::backdrop {
  background: rgb(15 23 42 / 0.3);
}
.mode {
  padding-bottom: 16px;
  margin-bottom: 16px;
  border-bottom: 1px solid #e2e8f0;
}
.segmented button[aria-pressed='true'] {
  font-weight: 700;
}
.mode .hint {
  font-size: 13px;
}
</style>
