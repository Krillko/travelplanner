<script setup lang="ts">
import { computed, ref } from 'vue'
import TravelGraph from './components/TravelGraph.vue'
import RouteList, { type RouteRow } from './components/RouteList.vue'
import { cities, legs, startCityId } from './data/trip'
import { buildNetwork } from './lib/network'
import type { Point } from './types'

const network = buildNetwork(cities, legs)
const cityName = (id: string) => cities.find((c) => c.id === id)?.name ?? id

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

// --- Hand-moved cities (plan mode) ------------------------------------------
const moved = ref(new Map<string, Point>())

function moveCity(id: string, position: Point) {
  moved.value.set(id, position)
}

function resetLayout() {
  moved.value = new Map()
}

// --- Route ------------------------------------------------------------------
/** A stop has its own id, since the same city can be visited more than once. */
interface Stop {
  uid: number
  cityId: string
}
let nextUid = 0
const makeStop = (cityId: string): Stop => ({ uid: nextUid++, cityId })

/** stops[0] is always the start city. */
const stops = ref<Stop[]>([makeStop(startCityId)])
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
  if (index === 0) return
  stops.value.splice(index, 1)
  mergeRepeats()
}

function moveStop(from: number, to: number) {
  if (from === 0 || to === 0) return
  const [stop] = stops.value.splice(from, 1)
  stops.value.splice(to, 0, stop!)
}

function reset() {
  stops.value = [makeStop(startCityId)]
}

const routeLegs = computed(() =>
  stopIds.value.slice(1).map((to, i) => {
    const from = stopIds.value[i]!
    return { from, to, minutes: network.time(from, to) }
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
    const path = network.drawnPath(l.from, l.to)
    return path.slice(1).map((to, i) => ({ from: path[i]!, to }))
  }),
)
</script>

<template>
  <main class="app">
    <header class="header">
      <h1>Road trip planner</h1>
      <p>Line length is driving time, not distance. Click a city to see all its connections.</p>
    </header>

    <section class="canvas">
      <TravelGraph
        :cities="cities"
        :legs="network.drawnLegs"
        :all-legs="legs"
        :selected-id="selectedId"
        :start-id="startCityId"
        :stops="stopIds"
        :route-segments="routeSegments"
        :plan-mode="mode === 'plan'"
        :moved="moved"
        @select="selectCity"
        @deselect="selectedId = null"
        @move="moveCity"
      />
    </section>

    <aside class="route">
      <div class="mode">
        <div class="segmented" role="group" aria-label="Mode">
          <button type="button" :aria-pressed="mode === 'add'" @click="mode = 'add'">Add</button>
          <button type="button" :aria-pressed="mode === 'plan'" @click="mode = 'plan'">Plan</button>
        </div>
        <p class="hint">
          {{ mode === 'add' ? 'Click cities to add them to the route.' : 'Click cities to look around.' }}
          Drag cities to rearrange.
        </p>
        <button type="button" :disabled="moved.size === 0" @click="resetLayout">Reset layout</button>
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
    </aside>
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
  padding: 16px 24px;
  border-left: 1px solid #e2e8f0;
  overflow-y: auto;
}
.hint {
  color: #64748b;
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
