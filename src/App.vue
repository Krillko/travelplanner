<script setup lang="ts">
import { computed, ref } from 'vue'
import TravelGraph from './components/TravelGraph.vue'
import { cities, legs, startCityId } from './data/trip'
import { buildNetwork, legKey } from './lib/network'
import { formatDuration } from './lib/format'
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
const stops = ref<string[]>([startCityId])

function addStop(id: string) {
  if (stops.value.at(-1) === id) return // already here
  stops.value.push(id)
}

function reset() {
  stops.value = [startCityId]
}

const routeLegs = computed(() =>
  stops.value.slice(1).map((to, i) => {
    const from = stops.value[i]!
    return { from, to, minutes: network.time(from, to) }
  }),
)

const totalMinutes = computed(() => routeLegs.value.reduce((s, l) => s + l.minutes, 0))

/** Drawn lines the route runs along, for highlighting in the graph. */
const routeLegKeys = computed(() => {
  const keys = new Set<string>()
  for (const l of routeLegs.value) {
    const path = network.drawnPath(l.from, l.to)
    for (let i = 1; i < path.length; i++) keys.add(legKey(path[i - 1]!, path[i]!))
  }
  return keys
})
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
        :stops="stops"
        :route-leg-keys="routeLegKeys"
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
          {{ mode === 'add' ? 'Click cities to add them to the route.' : 'Click cities to look around; drag them to rearrange.' }}
        </p>
        <button type="button" :disabled="moved.size === 0" @click="resetLayout">Reset layout</button>
      </div>

      <h2>Route</h2>
      <ol>
        <li>
          <strong>{{ cityName(startCityId) }}</strong>
          <span class="time">start</span>
        </li>
        <li v-for="(l, i) in routeLegs" :key="i">
          <strong>{{ cityName(l.to) }}</strong>
          <span class="time">{{ formatDuration(l.minutes) }}</span>
        </li>
      </ol>
      <p v-if="routeLegs.length === 0" class="hint">Click a city to add the first stop.</p>
      <p class="total">
        Total: <strong>{{ formatDuration(totalMinutes) }}</strong>
      </p>
      <button type="button" :disabled="routeLegs.length === 0" @click="reset">Reset route</button>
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
.route h2 {
  margin: 0 0 8px;
  font-size: 16px;
}
.route ol {
  margin: 0;
  padding-left: 20px;
}
.route li {
  padding: 4px 0;
}
.route li .time {
  float: right;
}
.time,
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
.total {
  padding-top: 8px;
  border-top: 1px solid #e2e8f0;
}
</style>
