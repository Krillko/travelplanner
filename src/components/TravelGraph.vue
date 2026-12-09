<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import type { KonvaEventObject } from 'konva/lib/Node'
import type { City, Leg, Point } from '../types'
import { layoutByTravelTime } from '../lib/layout'
import { formatDuration } from '../lib/format'
import { legKey } from '../lib/network'
import { borderCrossings } from '../lib/worldMap'
import MapBackground from './MapBackground.vue'

const props = defineProps<{
  cities: City[]
  /** Legs to draw; the layout makes these lines exactly to scale. */
  legs: Leg[]
  /** Every known leg; used to show all connections of the selected city. */
  allLegs: Leg[]
  /** Last clicked city: its connections are shown, everything else is dimmed. */
  selectedId: string | null
  startId: string
  /** Cities in the route, in order (starting with startId). */
  stops: string[]
  /** Drawn legs the route follows, in travel order and direction. */
  routeSegments: { from: string; to: string }[]
  /** Plan mode: clicks only select (shown with a grab cursor). Dragging works in both modes. */
  planMode: boolean
  /** Cities moved by hand, in layout (minute) space. Overrides the computed layout. */
  moved: Map<string, Point>
}>()

const emit = defineEmits<{
  select: [cityId: string]
  /** Click on empty canvas. */
  deselect: []
  move: [cityId: string, position: Point]
  /** "Remove" in a city's context menu. */
  remove: [cityId: string]
}>()

const DIMMED_OPACITY = 0.15

const PADDING = 90
const MIN_SPAN_MINUTES = 240
// Time labels: as small as stays readable, each pill fitted to its text.
const LABEL_FONT_SIZE = 11
const LABEL_FONT_FAMILY = 'system-ui, sans-serif'
const LABEL_PAD_X = 5
const LABEL_H = 16

const measureCtx = document.createElement('canvas').getContext('2d')!
function labelWidth(text: string) {
  measureCtx.font = `600 ${LABEL_FONT_SIZE}px ${LABEL_FONT_FAMILY}`
  return Math.ceil(measureCtx.measureText(text).width) + LABEL_PAD_X * 2
}

const colors = {
  line: '#94a3b8',
  lineHover: '#0f172a',
  route: '#2563eb',
  selected: '#ea580c',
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

/** Fit of the computed layout to the stage (zoom 1, no pan). Dragging doesn't change it. */
const baseView = computed(() => {
  const pts = [...layout.value.positions.values()]
  const minX = Math.min(...pts.map((p) => p.x))
  const maxX = Math.max(...pts.map((p) => p.x))
  const minY = Math.min(...pts.map((p) => p.y))
  const maxY = Math.max(...pts.map((p) => p.y))
  const { width, height } = size.value
  // A minimum span, so a lone city (or two close ones) still shows some map around it.
  const pxPerMinute = Math.min(
    (width - PADDING * 2) / Math.max(maxX - minX, MIN_SPAN_MINUTES),
    (height - PADDING * 2) / Math.max(maxY - minY, MIN_SPAN_MINUTES),
  )
  const offsetX = (width - (maxX - minX) * pxPerMinute) / 2 - minX * pxPerMinute
  const offsetY = (height - (maxY - minY) * pxPerMinute) / 2 - minY * pxPerMinute
  return { pxPerMinute, offsetX, offsetY }
})

// --- Zoom and pan ----------------------------------------------------------------
// Applied in our own transform (not by scaling the Konva stage), so dots, names, labels and
// arrows keep their size and only distances change.
const MIN_ZOOM = 0.2
const MAX_ZOOM = 20
const zoom = ref(1)
const pan = ref<Point>({ x: 0, y: 0 })

/** Layout (minute) space ↔ screen, including zoom and pan. */
const view = computed(() => {
  const { pxPerMinute, offsetX, offsetY } = baseView.value
  const k = pxPerMinute * zoom.value
  const tx = offsetX * zoom.value + pan.value.x
  const ty = offsetY * zoom.value + pan.value.y
  const toScreen = (p: Point): Point => ({ x: p.x * k + tx, y: p.y * k + ty })
  const fromScreen = (p: Point): Point => ({ x: (p.x - tx) / k, y: (p.y - ty) / k })
  return { pxPerMinute: k, toScreen, fromScreen }
})

/** Zoom to `target`, keeping the point under `at` (screen) where it is. */
function zoomAt(at: Point, target: number) {
  const z = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, target))
  const f = z / zoom.value
  pan.value = { x: at.x - (at.x - pan.value.x) * f, y: at.y - (at.y - pan.value.y) * f }
  zoom.value = z
}

function onWheel(e: KonvaEventObject<WheelEvent>) {
  e.evt.preventDefault() // no page scroll
  closeMenu()
  const at = e.target.getStage()?.getPointerPosition()
  if (!at) return
  // Trackpad pinch arrives as ctrl+wheel with small deltas; mouse wheels in lines or big pixel steps.
  const delta = e.evt.deltaMode === 1 ? e.evt.deltaY * 16 : e.evt.deltaY
  zoomAt(at, zoom.value * Math.exp(-delta * (e.evt.ctrlKey ? 0.01 : 0.0015)))
}

/** Zoom and pan that fit every city in view, dragged ones included. Never zooms in past 1. */
const fitAll = computed(() => {
  const { pxPerMinute, offsetX, offsetY } = baseView.value
  const pts = [...layout.value.positions].map(([id, p]) => {
    const q = props.moved.get(id) ?? p
    return { x: q.x * pxPerMinute + offsetX, y: q.y * pxPerMinute + offsetY }
  })
  const minX = Math.min(...pts.map((p) => p.x))
  const maxX = Math.max(...pts.map((p) => p.x))
  const minY = Math.min(...pts.map((p) => p.y))
  const maxY = Math.max(...pts.map((p) => p.y))
  const { width, height } = size.value
  const z = Math.min(1, (width - PADDING * 2) / (maxX - minX || 1), (height - PADDING * 2) / (maxY - minY || 1))
  return { zoom: z, pan: { x: width / 2 - z * ((minX + maxX) / 2), y: height / 2 - z * ((minY + maxY) / 2) } }
})

const isCentered = computed(
  () =>
    Math.abs(zoom.value - fitAll.value.zoom) < 1e-3 &&
    Math.abs(pan.value.x - fitAll.value.pan.x) < 0.5 &&
    Math.abs(pan.value.y - fitAll.value.pan.y) < 0.5,
)

function centerView() {
  zoom.value = fitAll.value.zoom
  pan.value = { ...fitAll.value.pan }
}

// A new layout (city added or removed, travel times arrived) moves every city, so the old
// zoom/pan means nothing. Dragging doesn't change the layout.
watch(layout, () => centerView())

// Pan by dragging empty canvas (or a line). Dragging a city still moves the city.
let panStart: { x: number; y: number; pan: Point } | null = null
/** Set once a pan has moved, so the click that ends it doesn't also clear the selection. */
let panned = false

function onStageMouseDown(e: KonvaEventObject<MouseEvent>) {
  panned = false
  if (!(e.evt instanceof MouseEvent) || e.evt.button !== 0) return
  if (e.target.findAncestor('.city', true)) return
  panStart = { x: e.evt.clientX, y: e.evt.clientY, pan: { ...pan.value } }
  window.addEventListener('pointermove', onPanMove)
  window.addEventListener('pointerup', onPanEnd)
}

function onPanMove(e: PointerEvent) {
  if (!panStart) return
  const dx = e.clientX - panStart.x
  const dy = e.clientY - panStart.y
  if (!panned && Math.hypot(dx, dy) < 3) return // a click, not a pan
  if (!panned) {
    panned = true
    closeMenu()
    if (container.value) container.value.style.cursor = 'grabbing'
  }
  pan.value = { x: panStart.pan.x + dx, y: panStart.pan.y + dy }
}

function onPanEnd() {
  panStart = null
  window.removeEventListener('pointermove', onPanMove)
  window.removeEventListener('pointerup', onPanEnd)
  if (container.value) container.value.style.cursor = ''
}
onBeforeUnmount(onPanEnd)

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

// --- Realistic view vs moved -------------------------------------------------
/** The realistic view: nothing dragged yet. Shows the map; once moved, borders become ticks. */
const showMap = computed(() => props.moved.size === 0)
const cityById = computed(() => new Map(props.cities.map((c) => [c.id, c])))

// Border crossings, shown as a short line across a leg once the map is gone.
const TICK_HALF = 8
const TICK_GAP = 6 // space between a tick and the time label

/** Distance along a line of length `len` for its label: the middle, unless a tick is there. */
function placeLabel(len: number, labelW: number, ticks: number[]): number {
  const half = labelW / 2 + TICK_GAP
  const clear = (d: number) => ticks.every((t) => Math.abs(t - d) >= half)
  const fits = (d: number) => d >= labelW / 2 + 4 && d <= len - labelW / 2 - 4
  const candidates = [len / 2, ...ticks.flatMap((t) => [t - half, t + half])].sort(
    (p, q) => Math.abs(p - len / 2) - Math.abs(q - len / 2),
  )
  return candidates.find((d) => fits(d) && clear(d)) ?? len / 2
}

// --- Shapes -----------------------------------------------------------------
const hovered = ref<string | null>(null)

const touches = (l: Leg, id: string | null) => id !== null && (l.from === id || l.to === id)

const routeKeys = computed(() => new Set(props.routeSegments.map((s) => legKey(s.from, s.to))))

const edges = computed(() => {
  const sel = props.selectedId
  const drawnKeys = new Set(props.legs.map((l) => legKey(l.from, l.to)))
  // The drawn network, plus every other connection of the selected city.
  const extra = props.allLegs.filter((l) => touches(l, sel) && !drawnKeys.has(legKey(l.from, l.to)))

  return [...props.legs, ...extra]
    .map((leg) => {
      const a = screen.value.get(leg.from)!
      const b = screen.value.get(leg.to)!
      let angle = (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI
      if (angle > 90) angle -= 180
      if (angle < -90) angle += 180 // keep labels upright
      const key = legKey(leg.from, leg.to)
      const label = formatDuration(leg.minutes)
      const labelW = labelWidth(label)
      const len = Math.hypot(b.x - a.x, b.y - a.y) || 1
      const ux = (b.x - a.x) / len
      const uy = (b.y - a.y) / len
      const onRoute = routeKeys.value.has(key)

      const tickDs = showMap.value
        ? []
        : borderCrossings(cityById.value.get(leg.from)!, cityById.value.get(leg.to)!).map((t) => t * len)
      const h = onRoute ? TICK_HALF + 2 : TICK_HALF
      const ticks = tickDs.map((d) => {
        const x = a.x + ux * d
        const y = a.y + uy * d
        return [x + uy * h, y - ux * h, x - uy * h, y + ux * h] // perpendicular to the line
      })
      const labelD = placeLabel(len, labelW, tickDs)

      return {
        key,
        from: leg.from,
        points: [a.x, a.y, b.x, b.y],
        mid: { x: a.x + ux * labelD, y: a.y + uy * labelD },
        labelD,
        angle,
        label,
        labelW,
        ticks,
        onRoute,
        selected: touches(leg, sel),
        dimmed: sel !== null && !touches(leg, sel),
      }
    })
    // Paint order: dimmed, normal, selected, route on top.
    .sort((a, b) => rank(a) - rank(b))
})

const rank = (e: { dimmed: boolean; selected: boolean; onRoute: boolean }) =>
  e.onRoute ? 3 : e.selected ? 2 : e.dimmed ? 0 : 1

// The route wins over the selection, so the trip is never hidden.
function edgeColor(e: { key: string; onRoute: boolean; selected: boolean }) {
  if (e.onRoute) return colors.route
  if (e.selected) return colors.selected
  if (hovered.value === e.key) return colors.lineHover
  return colors.line
}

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
    if (Math.hypot(dx, dy) < 0.5) dx = 1 // nothing to go on (e.g. a lone city): name to the right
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
      isSelected: city.id === props.selectedId,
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

// Arrowheads along the route, showing the travel direction (not just colour).
// They move slowly forwards, fading in/out at the ends and around the time label.
const ARROW_SPACING = 56
const ARROW_MARGIN = 22 // keep clear of the city dots
const ARROW_FADE = 14 // px over which an arrow fades in/out
const ARROW_SPEED = 14 // px per second

/** Current offset of the moving arrows, 0..ARROW_SPACING. */
const arrowPhase = ref(0)

const reducedMotionQuery = window.matchMedia('(prefers-reduced-motion: reduce)')
const reducedMotion = ref(reducedMotionQuery.matches)
const onReducedMotionChange = (e: MediaQueryListEvent) => (reducedMotion.value = e.matches)
reducedMotionQuery.addEventListener('change', onReducedMotionChange)

let frame = 0
let lastTime = 0
function tick(time: number) {
  if (lastTime) arrowPhase.value = (arrowPhase.value + ((time - lastTime) / 1000) * ARROW_SPEED) % ARROW_SPACING
  lastTime = time
  frame = requestAnimationFrame(tick)
}
function stopArrows() {
  cancelAnimationFrame(frame)
  frame = 0
  lastTime = 0
}
// Only run the animation loop while there is a route to animate.
watch(
  () => props.routeSegments.length > 0 && !reducedMotion.value,
  (run) => {
    if (run && !frame) frame = requestAnimationFrame(tick)
    if (!run) stopArrows()
  },
  { immediate: true },
)
onBeforeUnmount(() => {
  stopArrows()
  reducedMotionQuery.removeEventListener('change', onReducedMotionChange)
})

/** Where each line's time label sits, so the arrows can keep clear of it. */
const labelPlacement = computed(() => new Map(edges.value.map((e) => [e.key, e])))
const arrows = computed(() => {
  const out: { key: string; x: number; y: number; rotation: number; opacity: number }[] = []
  props.routeSegments.forEach((seg, si) => {
    const a = screen.value.get(seg.from)!
    const b = screen.value.get(seg.to)!
    const len = Math.hypot(b.x - a.x, b.y - a.y)
    const ux = (b.x - a.x) / len
    const uy = (b.y - a.y) / len
    const rotation = (Math.atan2(uy, ux) * 180) / Math.PI + 90 // triangle points up by default
    const dimmed = props.selectedId !== null && seg.from !== props.selectedId && seg.to !== props.selectedId
    const placed = labelPlacement.value.get(legKey(seg.from, seg.to))
    const clearOfLabel = (placed?.labelW ?? 40) / 2 + 10
    // The label's distance from seg.from (the line may be drawn in the other direction).
    const labelD = !placed ? len / 2 : placed.from === seg.from ? placed.labelD : len - placed.labelD
    let k = 0
    for (let d = ARROW_MARGIN + arrowPhase.value; d <= len - ARROW_MARGIN; d += ARROW_SPACING) {
      // Distance to the nearest place an arrow must not be: segment ends or the label.
      const room = Math.min(d - ARROW_MARGIN, len - ARROW_MARGIN - d, Math.abs(d - labelD) - clearOfLabel)
      if (room <= 0) continue
      const fade = Math.min(room / ARROW_FADE, 1)
      out.push({
        key: `${si}-${k++}`, // stable per slot, so Konva nodes are reused while moving
        x: a.x + ux * d,
        y: a.y + uy * d,
        rotation,
        opacity: fade * (dimmed ? DIMMED_OPACITY : 1),
      })
    }
  })
  return out
})

// Konva fires click for every mouse button; only the left one selects. (Taps have no button.)
const isLeftClick = (e: KonvaEventObject<MouseEvent>) => !(e.evt instanceof MouseEvent) || e.evt.button === 0

function onCityClick(cityId: string, e: KonvaEventObject<MouseEvent>) {
  if (isLeftClick(e)) emit('select', cityId)
}

function onStageClick(e: KonvaEventObject<MouseEvent>) {
  if (panned) {
    panned = false // the end of a pan, not a click
    return
  }
  closeMenu()
  if (isLeftClick(e) && e.target === e.target.getStage()) emit('deselect')
}

// --- Context menu (right click on a city) -----------------------------------
const MENU_W = 140
const MENU_H = 40
const menu = ref<{ cityId: string; x: number; y: number } | null>(null)
const menuEl = ref<HTMLDivElement>()

async function openMenu(cityId: string, e: KonvaEventObject<MouseEvent>) {
  e.evt.preventDefault() // no browser menu
  const pos = e.target.getStage()?.getPointerPosition()
  if (!pos) return
  menu.value = {
    cityId,
    x: Math.min(pos.x, size.value.width - MENU_W - 4),
    y: Math.min(pos.y, size.value.height - MENU_H - 4),
  }
  await nextTick()
  menuEl.value?.querySelector<HTMLButtonElement>('button:not(:disabled)')?.focus()
}

function closeMenu() {
  menu.value = null
}

function removeFromMenu() {
  if (menu.value) emit('remove', menu.value.cityId)
  closeMenu()
}

function onWindowPointerDown(e: PointerEvent) {
  if (menu.value && !menuEl.value?.contains(e.target as Node)) closeMenu()
}
function onWindowKey(e: KeyboardEvent) {
  if (e.key === 'Escape') closeMenu()
}
onMounted(() => {
  window.addEventListener('pointerdown', onWindowPointerDown)
  window.addEventListener('keydown', onWindowKey)
})
onBeforeUnmount(() => {
  window.removeEventListener('pointerdown', onWindowPointerDown)
  window.removeEventListener('keydown', onWindowKey)
})
</script>

<template>
  <div ref="container" class="graph">
    <v-stage
      :config="{ width: size.width, height: size.height }"
      @click="onStageClick"
      @tap="onStageClick"
      @mousedown="onStageMouseDown"
      @wheel="onWheel"
    >
      <MapBackground
        v-if="showMap"
        :width="size.width"
        :height="size.height"
        :cities="cities"
        :positions="layout.positions"
        :to-screen="view.toScreen"
      />
      <v-layer>
        <!-- Legs -->
        <v-line
          v-for="e in edges"
          :key="e.key"
          :config="{
            points: e.points,
            stroke: edgeColor(e),
            strokeWidth: e.onRoute ? 6 : e.selected || hovered === e.key ? 4 : 3,
            opacity: e.dimmed ? DIMMED_OPACITY : 1,
            lineCap: 'round',
            hitStrokeWidth: 20,
          }"
          @mouseenter="hovered = e.key"
          @mouseleave="hovered = null"
        />

        <!-- Border crossings (only once cities have been moved and the map is gone) -->
        <template v-for="e in edges" :key="`${e.key}-ticks`">
          <v-line
            v-for="(points, i) in e.ticks"
            :key="i"
            :config="{
              points,
              stroke: colors.text,
              strokeWidth: 2.5,
              opacity: e.dimmed ? DIMMED_OPACITY : 1,
              listening: false,
            }"
          />
        </template>

        <!-- Route direction -->
        <v-regular-polygon
          v-for="a in arrows"
          :key="a.key"
          :config="{
            x: a.x,
            y: a.y,
            sides: 3,
            radius: 12,
            rotation: a.rotation,
            fill: colors.route,
            stroke: colors.dotRing,
            strokeWidth: 2,
            opacity: a.opacity,
            listening: false,
          }"
        />

        <!-- Leg labels -->
        <v-group
          v-for="e in edges"
          :key="`${e.key}-label`"
          :config="{
            x: e.mid.x,
            y: e.mid.y,
            rotation: e.angle,
            opacity: e.dimmed ? DIMMED_OPACITY : 1,
            listening: false,
          }"
        >
          <v-rect
            :config="{
              x: -e.labelW / 2,
              y: -LABEL_H / 2,
              width: e.labelW,
              height: LABEL_H,
              cornerRadius: LABEL_H / 2,
              fill: colors.labelBg,
              stroke: e.selected || e.onRoute || hovered === e.key ? edgeColor(e) : colors.labelBorder,
              strokeWidth: 1,
            }"
          />
          <v-text
            :config="{
              x: -e.labelW / 2,
              y: -LABEL_H / 2,
              width: e.labelW,
              height: LABEL_H,
              text: e.label,
              align: 'center',
              verticalAlign: 'middle',
              fontSize: LABEL_FONT_SIZE,
              fontStyle: '600',
              fontFamily: LABEL_FONT_FAMILY,
              fill: colors.text,
            }"
          />
        </v-group>

        <!-- Cities -->
        <v-group
          v-for="n in nodes"
          :key="n.city.id"
          :config="{ name: 'city', x: n.p.x, y: n.p.y, draggable: true }"
          @click="onCityClick(n.city.id, $event)"
          @tap="onCityClick(n.city.id, $event)"
          @contextmenu="openMenu(n.city.id, $event)"
          @mouseenter="setCursor($event, 'hover')"
          @mouseleave="setCursor($event, 'default')"
          @dragstart="setCursor($event, 'grabbing')"
          @dragmove="onDrag(n.city.id, $event)"
          @dragend="setCursor($event, 'hover')"
        >
          <!-- Selection marker: a large ring (size, not just colour) -->
          <v-circle v-if="n.isSelected" :config="{ radius: 24, stroke: colors.selected, strokeWidth: 4 }" />
          <!-- Start marker: a square (shape, not colour) -->
          <v-rect
            v-if="n.isStart"
            :config="{ x: -16, y: -16, width: 32, height: 32, cornerRadius: 3, stroke: colors.dot, strokeWidth: 3 }"
          />
          <v-circle
            :config="{
              radius: 9,
              fill: n.inRoute && !n.isStart ? colors.route : colors.dot,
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

      </v-layer>
    </v-stage>

    <button type="button" class="center" :disabled="isCentered" title="Fit all cities in view" @click="centerView">
      Center
    </button>

    <div
      v-if="menu"
      ref="menuEl"
      class="menu"
      role="menu"
      :style="{ left: `${menu.x}px`, top: `${menu.y}px`, minWidth: `${MENU_W}px` }"
      @contextmenu.prevent
    >
      <button
        type="button"
        role="menuitem"
        :disabled="menu.cityId === startId"
        :title="menu.cityId === startId ? 'The start city can\'t be removed' : undefined"
        @click="removeFromMenu"
      >
        Remove
      </button>
    </div>
  </div>
</template>

<style scoped>
.graph {
  position: absolute;
  inset: 0;
}
.center {
  position: absolute;
  left: 16px;
  bottom: 16px;
}
.menu {
  position: absolute;
  z-index: 1;
  padding: 4px;
  background: #fff;
  border: 1px solid #cbd5e1;
  box-shadow: 0 4px 12px rgb(0 0 0 / 0.12);
}
.menu button {
  display: block;
  width: 100%;
  padding: 6px 8px;
  text-align: left;
  font: inherit;
  background: none;
  border: 0;
  cursor: pointer;
}
.menu button:hover:not(:disabled),
.menu button:focus-visible {
  background: #e2e8f0;
}
.menu button:disabled {
  color: #94a3b8;
  cursor: default;
}
</style>
