<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import type { KonvaEventObject } from 'konva/lib/Node'
import type { City, Leg, Point } from '../types'
import { layoutByTravelTime } from '../lib/layout'
import { formatDuration } from '../lib/format'
import { legKey } from '../lib/network'

const props = defineProps<{
  cities: City[]
  /** Legs to draw; the layout makes these lines exactly to scale. */
  legs: Leg[]
  startId: string
  /** Cities in the route, in order (starting with startId). */
  stops: string[]
  /** legKey()s of the drawn legs the route follows. */
  routeLegKeys: Set<string>
  /** Plan mode: cities can be dragged. */
  planMode: boolean
  /** Cities moved by hand, in layout (minute) space. Overrides the computed layout. */
  moved: Map<string, Point>
}>()

const emit = defineEmits<{
  select: [cityId: string]
  move: [cityId: string, position: Point]
}>()

/** A line drawn more than this far off its real time is shown dashed. */
const OFF_SCALE = 0.02

const PADDING = 90
const LABEL_W = 84
const LABEL_H = 24

const colors = {
  line: '#94a3b8',
  lineHover: '#0f172a',
  route: '#2563eb',
  start: '#16a34a',
  dot: '#0f172a',
  dotRing: '#ffffff',
  labelBg: '#ffffff',
  labelBorder: '#cbd5e1',
  text: '#0f172a',
  muted: '#64748b',
}

// --- Responsive stage size --------------------------------------------------
const container = ref<HTMLDivElement>()
const size = ref({ width: 800, height: 600 })
let observer: ResizeObserver | undefined
onMounted(() => {
  observer = new ResizeObserver(([entry]) => {
    if (!entry) return
    size.value = { width: entry.contentRect.width, height: entry.contentRect.height }
  })
  observer.observe(container.value!)
})
onBeforeUnmount(() => observer?.disconnect())

// --- Layout (minute space) -> screen space ----------------------------------
const layout = computed(() => layoutByTravelTime(props.cities, props.legs))

const view = computed(() => {
  const pts = [...layout.value.positions.values()]
  const minX = Math.min(...pts.map((p) => p.x))
  const maxX = Math.max(...pts.map((p) => p.x))
  const minY = Math.min(...pts.map((p) => p.y))
  const maxY = Math.max(...pts.map((p) => p.y))
  const { width, height } = size.value
  const pxPerMinute = Math.min(
    (width - PADDING * 2) / Math.max(maxX - minX, 1),
    (height - PADDING * 2) / Math.max(maxY - minY, 1),
  )
  const offsetX = (width - (maxX - minX) * pxPerMinute) / 2 - minX * pxPerMinute
  const offsetY = (height - (maxY - minY) * pxPerMinute) / 2 - minY * pxPerMinute
  const toScreen = (p: Point): Point => ({ x: p.x * pxPerMinute + offsetX, y: p.y * pxPerMinute + offsetY })
  const fromScreen = (p: Point): Point => ({ x: (p.x - offsetX) / pxPerMinute, y: (p.y - offsetY) / pxPerMinute })
  return { pxPerMinute, toScreen, fromScreen }
})

// The view is fitted to the computed layout only, so dragging doesn't rescale it.
const screen = computed(() => {
  const m = new Map<string, Point>()
  for (const [id, p] of layout.value.positions) m.set(id, view.value.toScreen(props.moved.get(id) ?? p))
  return m
})

const center = computed(() => {
  const pts = [...screen.value.values()]
  return {
    x: pts.reduce((s, p) => s + p.x, 0) / pts.length,
    y: pts.reduce((s, p) => s + p.y, 0) / pts.length,
  }
})

// --- Shapes -----------------------------------------------------------------
const hovered = ref<number | null>(null)

const edges = computed(() =>
  layout.value.fits.map((fit, i) => {
    const a = screen.value.get(fit.leg.from)!
    const b = screen.value.get(fit.leg.to)!
    let angle = (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI
    if (angle > 90) angle -= 180
    if (angle < -90) angle += 180 // keep labels upright
    const drawnMinutes = Math.hypot(b.x - a.x, b.y - a.y) / view.value.pxPerMinute
    return {
      key: `${fit.leg.from}-${fit.leg.to}`,
      index: i,
      points: [a.x, a.y, b.x, b.y],
      mid: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 },
      angle,
      label: formatDuration(fit.leg.minutes),
      offScale: Math.abs(drawnMinutes / fit.leg.minutes - 1) > OFF_SCALE,
      onRoute: props.routeLegKeys.has(legKey(fit.leg.from, fit.leg.to)),
    }
  }),
)

const nodes = computed(() =>
  props.cities.map((city) => {
    const p = screen.value.get(city.id)!
    const isStart = city.id === props.startId
    // Put the name on the side facing away from the city's lines
    // (or away from the graph's centre if that's ambiguous).
    let dx = 0
    let dy = 0
    for (const l of props.legs) {
      const other = l.from === city.id ? l.to : l.to === city.id ? l.from : null
      if (!other) continue
      const q = screen.value.get(other)!
      const d = Math.hypot(q.x - p.x, q.y - p.y) || 1
      dx -= (q.x - p.x) / d
      dy -= (q.y - p.y) / d
    }
    if (Math.hypot(dx, dy) < 0.3) {
      dx = p.x - center.value.x
      dy = p.y - center.value.y
    }
    const len = Math.hypot(dx, dy) || 1
    const nx = dx / len
    const ny = dy / len
    const textW = 160
    const textH = 18
    const gap = isStart ? 24 : 16
    const anchor = { x: p.x + nx * gap, y: p.y + ny * gap }
    const align = Math.abs(nx) < 0.4 ? 'center' : nx > 0 ? 'left' : 'right'
    const x = align === 'left' ? anchor.x : align === 'right' ? anchor.x - textW : anchor.x - textW / 2
    // Above/below the dot when the name is centred, vertically centred otherwise.
    const y = align === 'center' ? (ny < 0 ? anchor.y - textH : anchor.y) : anchor.y - textH / 2
    return {
      city,
      p,
      isStart,
      inRoute: props.stops.includes(city.id),
      // Relative to the city's group, which sits at p.
      label: { x: x - p.x, y: y - p.y, width: textW, align, text: isStart ? `${city.name} (start)` : city.name },
    }
  }),
)

// Pointer cursor over clickable cities, grab cursor in plan mode.
function setCursor(e: KonvaEventObject<MouseEvent>, cursor: 'hover' | 'default' | 'grabbing') {
  const stage = e.target.getStage()
  if (!stage) return
  stage.container().style.cursor =
    cursor === 'hover' ? (props.planMode ? 'grab' : 'pointer') : cursor
}

function onDrag(cityId: string, e: KonvaEventObject<DragEvent>) {
  emit('move', cityId, view.value.fromScreen({ x: e.target.x(), y: e.target.y() }))
}

// Scale bar: 1h, or 2h/30min if that fits better.
const scaleBar = computed(() => {
  const candidates = [30, 60, 120, 180]
  const minutes = candidates.find((m) => m * view.value.pxPerMinute >= 70) ?? 180
  return { minutes, px: minutes * view.value.pxPerMinute, label: formatDuration(minutes) }
})
</script>

<template>
  <div ref="container" class="graph">
    <v-stage :config="{ width: size.width, height: size.height }">
      <v-layer>
        <!-- Legs -->
        <v-line
          v-for="e in edges"
          :key="e.key"
          :config="{
            points: e.points,
            stroke: e.onRoute ? colors.route : hovered === e.index ? colors.lineHover : colors.line,
            strokeWidth: e.onRoute ? 6 : hovered === e.index ? 4 : 3,
            dash: e.offScale ? [10, 8] : undefined,
            lineCap: 'round',
            hitStrokeWidth: 20,
          }"
          @mouseenter="hovered = e.index"
          @mouseleave="hovered = null"
        />

        <!-- Leg labels -->
        <v-group
          v-for="e in edges"
          :key="`${e.key}-label`"
          :config="{ x: e.mid.x, y: e.mid.y, rotation: e.angle, listening: false }"
        >
          <v-rect
            :config="{
              x: -LABEL_W / 2,
              y: -LABEL_H / 2,
              width: LABEL_W,
              height: LABEL_H,
              cornerRadius: LABEL_H / 2,
              fill: colors.labelBg,
              stroke: e.onRoute ? colors.route : hovered === e.index ? colors.lineHover : colors.labelBorder,
              strokeWidth: 1,
            }"
          />
          <v-text
            :config="{
              x: -LABEL_W / 2,
              y: -LABEL_H / 2,
              width: LABEL_W,
              height: LABEL_H,
              text: e.label,
              align: 'center',
              verticalAlign: 'middle',
              fontSize: 13,
              fontStyle: '600',
              fontFamily: 'system-ui, sans-serif',
              fill: colors.text,
            }"
          />
        </v-group>

        <!-- Cities -->
        <v-group
          v-for="n in nodes"
          :key="n.city.id"
          :config="{ x: n.p.x, y: n.p.y, draggable: planMode }"
          @click="emit('select', n.city.id)"
          @tap="emit('select', n.city.id)"
          @mouseenter="setCursor($event, 'hover')"
          @mouseleave="setCursor($event, 'default')"
          @dragstart="setCursor($event, 'grabbing')"
          @dragmove="onDrag(n.city.id, $event)"
          @dragend="setCursor($event, 'hover')"
        >
          <!-- Start marker -->
          <v-circle v-if="n.isStart" :config="{ radius: 16, stroke: colors.start, strokeWidth: 3 }" />
          <v-circle
            :config="{
              radius: 9,
              fill: n.isStart ? colors.start : n.inRoute ? colors.route : colors.dot,
              stroke: colors.dotRing,
              strokeWidth: 3,
              shadowColor: '#000',
              shadowOpacity: 0.15,
              shadowBlur: 6,
              hitStrokeWidth: 24,
            }"
          />
          <v-text
            :config="{
              ...n.label,
              fontSize: 16,
              fontStyle: '600',
              fontFamily: 'system-ui, sans-serif',
              fill: colors.text,
            }"
          />
        </v-group>

        <!-- Scale bar -->
        <v-group :config="{ x: 24, y: size.height - 32, listening: false }">
          <v-line :config="{ points: [0, 0, scaleBar.px, 0], stroke: colors.muted, strokeWidth: 2 }" />
          <v-line :config="{ points: [0, -5, 0, 5], stroke: colors.muted, strokeWidth: 2 }" />
          <v-line :config="{ points: [scaleBar.px, -5, scaleBar.px, 5], stroke: colors.muted, strokeWidth: 2 }" />
          <v-text
            :config="{
              x: scaleBar.px + 8,
              y: -7,
              text: `${scaleBar.label} by car`,
              fontSize: 12,
              fontFamily: 'system-ui, sans-serif',
              fill: colors.muted,
            }"
          />
        </v-group>
      </v-layer>
    </v-stage>
  </div>
</template>

<style scoped>
.graph {
  position: absolute;
  inset: 0;
}
</style>
