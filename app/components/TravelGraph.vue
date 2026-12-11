<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import type { KonvaEventObject } from 'konva/lib/Node'
import type { City, Leg, Point, View } from '../types'
import { geoProjection, layoutByTravelTime } from '../lib/layout'
import { formatDuration } from '../lib/format'
import { legKey } from '../lib/network'
import { borderCrossings } from '../lib/worldMap'
import { declutter, isCluttered, type Edge, type Footprint } from '../lib/declutter'
import MapBackground from './MapBackground.vue'

const props = defineProps<{
  cities: City[]
  /** Legs to draw; the layout makes these lines exactly to scale. */
  legs: Leg[]
  /** Every known leg; used to show all connections of the selected city. */
  allLegs: Leg[]
  /** Last clicked city: its connections are shown, everything else is dimmed. */
  selectedId: string | null
  /** Cities in the route, in order. The first one gets the start marker; the route can be empty. */
  stops: string[]
  /** Drawn legs the route follows, in travel order and direction. */
  routeSegments: { from: string; to: string }[]
  /** Clicking a city adds it to the route (pointer cursor); otherwise clicks only select (grab
   *  cursor). Dragging works either way. */
  adding: boolean
  /** Map: real places on a map. Travel time: line length = driving time. Free: placed by hand. */
  view: View
  /** Positions in the Free view, in layout space, by city id. */
  free: Map<string, Point>
  /** Connections the user hid (legKey()s): not in `legs`, but shown with a selected city. */
  hiddenLegs: Set<string>
  /** Hidden connections that would otherwise be drawn; "Show all connections" shows while any. */
  hiddenCount: number
}>()

const emit = defineEmits<{
  select: [cityId: string]
  /** Click on empty canvas. */
  deselect: []
  move: [cityId: string, position: Point]
  /** "Remove" in a city's context menu. */
  remove: [cityId: string]
  'update:view': [view: View]
  /** Switch to the Free view, starting from these positions (the view the user was in). */
  freeze: [positions: Map<string, Point>]
  /** "Hide this connection" / "Show this connection" in a time label's menu (a legKey()). */
  hideLeg: [key: string]
  showLeg: [key: string]
  /** "Show all connections" next to Center. */
  showAllLegs: []
}>()

const DIMMED_OPACITY = 0.15

// Room around the fitted cities; wider at the sides, where names often sit beside their dot.
const PADDING_X = 130
const PADDING_Y = 90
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

// --- Positions per view (layout space, roughly minutes) ------------------------
/** The cities' mean position (central Europe with no cities). */
function meanPosition() {
  const n = props.cities.length
  if (n === 0) return { lon: 15, lat: 54 }
  return {
    lon: props.cities.reduce((s, c) => s + c.lon, 0) / n,
    lat: props.cities.reduce((s, c) => s + c.lat, 0) / n,
  }
}
/**
 * Where the Map view is centred. Set when the Map view is entered, not when cities change while
 * it's shown: then the map stays put and only the camera zooms to fit.
 */
const origin = ref(meanPosition())
watch(
  () => props.view,
  (view) => {
    if (view === 'map') origin.value = meanPosition()
  },
)

/** Map view: every city at its real place. */
const project = computed(() => geoProjection(origin.value))
const mapPositions = computed(() => new Map(props.cities.map((c) => [c.id, project.value(c.lon, c.lat)])))

/** Travel time view: line length = driving time. Centred on the origin, like the map positions. */
const timeLayout = computed(() => layoutByTravelTime(props.cities, props.legs))

/** Positions in the current view. In Free, a city not yet placed there starts at its real place. */
const positions = computed(() => {
  if (props.view === 'map') return mapPositions.value
  if (props.view === 'time') return timeLayout.value.positions
  return new Map(props.cities.map((c) => [c.id, props.free.get(c.id) ?? mapPositions.value.get(c.id)!]))
})

// --- Animation: cities glide to new positions, the camera to a new fit, the map fades ----------
const MOVE_MS = 350
const FADE_MS = 300
const easeInOut = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2)

const reducedMotionQuery = window.matchMedia('(prefers-reduced-motion: reduce)')
const reducedMotion = ref(reducedMotionQuery.matches)
const onReducedMotionChange = (e: MediaQueryListEvent) => (reducedMotion.value = e.matches)
reducedMotionQuery.addEventListener('change', onReducedMotionChange)

interface Tween<T> {
  from: T
  to: T
  start: number
  ms: number
}
let positionTween: Tween<Map<string, Point>> | null = null
let cameraTween: Tween<Camera> | null = null
let mapTween: Tween<number> | null = null
let animationFrame = 0

/** Progress 0..1 of a tween, eased. */
const progress = (t: Tween<unknown>, now: number) => easeInOut(Math.min(1, Math.max(0, (now - t.start) / t.ms)))

/** Positions part-way (0..1) from `from` to `to`. Has exactly the cities of `to`: a new one appears at its place. */
function between(from: Map<string, Point>, to: Map<string, Point>, t: number): Map<string, Point> {
  return new Map(
    [...to].map(([id, b]) => {
      const a = from.get(id) ?? b
      return [id, { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t }]
    }),
  )
}

function animate(now: number) {
  if (positionTween) {
    const t = progress(positionTween, now)
    shown.value = between(positionTween.from, positionTween.to, t)
    if (t >= 1) positionTween = null
  }
  if (cameraTween) {
    const t = progress(cameraTween, now)
    camera.value = lerpCamera(cameraTween.from, cameraTween.to, t)
    if (t >= 1) cameraTween = null
  }
  if (mapTween) {
    const t = progress(mapTween, now)
    mapOpacity.value = mapTween.from + (mapTween.to - mapTween.from) * t
    if (t >= 1) mapTween = null
  }
  animationFrame = positionTween || cameraTween || mapTween ? requestAnimationFrame(animate) : 0
}
function startAnimation() {
  if (!animationFrame) animationFrame = requestAnimationFrame(animate)
}

/** Set while a city is dragged: it follows the pointer, nothing glides. */
let dragging = false

/** Positions on screen: `positions`, animated. */
const shown = ref(positions.value)
const samePositions = (a: Map<string, Point>, b: Map<string, Point>) =>
  a.size === b.size && [...b].every(([id, p]) => {
    const q = a.get(id)
    return q !== undefined && Math.abs(q.x - p.x) < 1e-6 && Math.abs(q.y - p.y) < 1e-6
  })
watch(positions, (to) => {
  if (dragging || reducedMotion.value || samePositions(shown.value, to)) {
    positionTween = null
    shown.value = to
    return
  }
  positionTween = { from: shown.value, to, start: performance.now(), ms: MOVE_MS }
  // The first frame now, not at the next animation frame: the render that follows must already
  // know where added cities are.
  shown.value = between(shown.value, to, 0)
  startAnimation()
})

/** The background map's opacity: fades in and out with the Map view. */
const mapOpacity = ref(props.view === 'map' ? 1 : 0)
watch(
  () => props.view === 'map',
  (on) => {
    const to = on ? 1 : 0
    if (reducedMotion.value) {
      mapTween = null
      mapOpacity.value = to
      return
    }
    mapTween = { from: mapOpacity.value, to, start: performance.now(), ms: FADE_MS }
    startAnimation()
  },
)

onBeforeUnmount(() => {
  cancelAnimationFrame(animationFrame)
  reducedMotionQuery.removeEventListener('change', onReducedMotionChange)
})

/** What's on screen now, e.g. to start the Free view from. */
const copyPositions = () => new Map([...shown.value].map(([id, p]) => [id, { ...p }]))

function selectView(value: string | number) {
  const view = viewItems.find((v) => v.value === value)?.value
  if (!view) return
  // The first visit to Free starts from what's on screen now.
  if (view === 'free' && props.free.size === 0) emit('freeze', copyPositions())
  else emit('update:view', view)
}

const viewItems = [
  { label: 'Map', value: 'map', title: 'Cities at their real places on a map' },
  { label: 'Travel time', value: 'time', title: 'Line length is driving time' },
  { label: 'Free', value: 'free', title: 'Your own arrangement: drag cities anywhere' },
] satisfies { label: string; value: View; title: string }[]

// --- Camera: layout space -> screen, with zoom and pan ---------------------------
// Applied in our own transform (not by scaling the Konva stage), so dots, names, labels and
// arrows keep their size and only distances change.
interface Camera {
  k: number // px per layout unit
  tx: number
  ty: number
}
const MIN_ZOOM = 0.2 // relative to the fitted view
const MAX_ZOOM = 20
const camera = ref<Camera>({ k: 1, tx: 0, ty: 0 })

/** The camera that fits every city in view (with a minimum span, so a lone city shows its surroundings). */
const EMPTY_SPAN = 1600 // with no cities: roughly Europe around the origin
const fit = computed<Camera>(() => {
  const pts = positions.value.size > 0 ? [...positions.value.values()] : [{ x: 0, y: 0 }]
  const minSpan = positions.value.size > 0 ? MIN_SPAN_MINUTES : EMPTY_SPAN
  const minX = Math.min(...pts.map((p) => p.x))
  const maxX = Math.max(...pts.map((p) => p.x))
  const minY = Math.min(...pts.map((p) => p.y))
  const maxY = Math.max(...pts.map((p) => p.y))
  const { width, height } = size.value
  const k = Math.min(
    (width - PADDING_X * 2) / Math.max(maxX - minX, minSpan),
    (height - PADDING_Y * 2) / Math.max(maxY - minY, minSpan),
  )
  return { k, tx: width / 2 - (k * (minX + maxX)) / 2, ty: height / 2 - (k * (minY + maxY)) / 2 }
})

const view = computed(() => {
  const { k, tx, ty } = camera.value
  const toScreen = (p: Point): Point => ({ x: p.x * k + tx, y: p.y * k + ty })
  const fromScreen = (p: Point): Point => ({ x: (p.x - tx) / k, y: (p.y - ty) / k })
  return { toScreen, fromScreen }
})

const isCentered = computed(() => {
  const c = camera.value
  const f = fit.value
  return Math.abs(c.k / f.k - 1) < 1e-3 && Math.abs(c.tx - f.tx) < 0.5 && Math.abs(c.ty - f.ty) < 0.5
})

/** Fit every city in view; animated unless `snap`. */
function centerView(snap = false) {
  const to = { ...fit.value }
  if (snap || reducedMotion.value) {
    cameraTween = null
    camera.value = to
    return
  }
  cameraTween = { from: { ...camera.value }, to, start: performance.now(), ms: MOVE_MS }
  startAnimation()
}

/**
 * Between two cameras: zoom geometrically and move the point at the screen centre in a straight
 * line, so a zoom out and back in looks even.
 */
function lerpCamera(a: Camera, b: Camera, t: number): Camera {
  const cx = size.value.width / 2
  const cy = size.value.height / 2
  const k = a.k * (b.k / a.k) ** t
  const ax = (cx - a.tx) / a.k
  const ay = (cy - a.ty) / a.k
  const x = ax + ((cx - b.tx) / b.k - ax) * t
  const y = ay + ((cy - b.ty) / b.k - ay) * t
  return { k, tx: cx - x * k, ty: cy - y * k }
}

/** Free view: is the arrangement still exactly the Travel time layout? */
const isTimeLayout = computed(() => {
  const time = timeLayout.value.positions
  return props.cities.every((c) => {
    const a = props.free.get(c.id)
    const b = time.get(c.id)
    return a && b && Math.abs(a.x - b.x) < 1e-6 && Math.abs(a.y - b.y) < 1e-6
  })
})

/** Free view's Reset: start the arrangement over from the Travel time layout, and fit it in view. */
async function resetFree() {
  emit('freeze', new Map([...timeLayout.value.positions].map(([id, p]) => [id, { ...p }])))
  await nextTick() // let the new positions arrive before fitting them
  centerView()
}

// --- Free view's "Tidy up": move cities apart so dots and names don't overlap, dots keep off ------
// lines, and lines from one city don't lie on top of each other.
// Names keep their pixel size at any zoom, so this works in screen px at the fitted zoom, and keeps
// the cities inside the area Center fits: after re-centring it looks as computed.
const NAME_FONT = `600 16px ${LABEL_FONT_FAMILY}`
/**
 * Room around a dot for its name, which can end up on any side (away from its lines): beside it
 * (CITY_GAP plus the name's width), or above or below it (CITY_HALF_H: gap, a line of text, air).
 */
const CITY_GAP = 18
const CITY_HALF_H = 40

function nameWidth(text: string) {
  measureCtx.font = NAME_FONT
  return Math.ceil(measureCtx.measureText(text).width)
}

/**
 * Each city's footprint at the fitted zoom: its dot, and room for its name on either side (the
 * side is chosen later, away from its lines), plus the area the centres may use.
 */
function footprints() {
  const f = fit.value
  const ids = [...positions.value.keys()]
  const items: Footprint[] = ids.map((id) => {
    const p = positions.value.get(id)!
    const city = cityById.value.get(id)
    const name = city?.name ?? id
    const text = id === props.stops[0] ? `${name} (start)` : name
    return { x: p.x * f.k + f.tx, y: p.y * f.k + f.ty, halfW: CITY_GAP + nameWidth(text), halfH: CITY_HALF_H }
  })
  // The drawn lines, so dots keep off lines and lines from one city don't lie on top of each other.
  const index = new Map(ids.map((id, i) => [id, i]))
  const edges: Edge[] = props.legs.flatMap((l) => {
    const a = index.get(l.from)
    const b = index.get(l.to)
    return a === undefined || b === undefined ? [] : [[a, b] as const]
  })
  const { width, height } = size.value
  return { ids, items, edges, f, box: { x0: PADDING_X, y0: PADDING_Y, x1: width - PADDING_X, y1: height - PADDING_Y } }
}

/** Greyed out when nothing is cluttered. */
const isTidy = computed(() => {
  const { items, edges } = footprints()
  return !isCluttered(items, edges)
})

async function tidyUp() {
  const { ids, items, edges, f, box } = footprints()
  const moved = declutter(items, edges, box)
  emit(
    'freeze',
    new Map(ids.map((id, i) => [id, { x: (moved[i]!.x - f.tx) / f.k, y: (moved[i]!.y - f.ty) / f.k }])),
  )
  await nextTick() // let the new positions arrive before fitting them
  centerView()
}

/** Set when a drag switches to the Free view, so the view doesn't jump under the pointer. */
let keepCamera = false
// Recenter when what's shown changes: another view, a city added or removed, new travel times
// (Travel time view) or a resized window. Dragging a city never recenters. Animated, except on
// the first fit and when the window is resized.
let firstFit = true
watch(size, () => centerView(true))
watch(
  [
    () => props.view,
    () => props.cities.map((c) => c.id).join(','),
    () => (props.view === 'time' ? timeLayout.value : null),
  ],
  () => {
    if (keepCamera) keepCamera = false
    else centerView(firstFit)
    firstFit = false
  },
  { immediate: true },
)

/** Zoom by `factor`, keeping the point under `at` (screen) where it is. */
function zoomAt(at: Point, factor: number) {
  cameraTween = null
  const c = camera.value
  const base = fit.value.k
  const k = Math.min(base * MAX_ZOOM, Math.max(base * MIN_ZOOM, c.k * factor))
  const f = k / c.k
  camera.value = { k, tx: at.x - (at.x - c.tx) * f, ty: at.y - (at.y - c.ty) * f }
}

function onWheel(e: KonvaEventObject<WheelEvent>) {
  e.evt.preventDefault() // no page scroll
  closeMenu()
  const at = e.target.getStage()?.getPointerPosition()
  if (!at) return
  // Trackpad pinch arrives as ctrl+wheel with small deltas; mouse wheels in lines or big pixel steps.
  const delta = e.evt.deltaMode === 1 ? e.evt.deltaY * 16 : e.evt.deltaY
  zoomAt(at, Math.exp(-delta * (e.evt.ctrlKey ? 0.01 : 0.0015)))
}

// Pan by dragging empty canvas (or a line). Dragging a city still moves the city.
let panStart: { x: number; y: number; camera: Camera } | null = null
/** Set once a pan has moved, so the click that ends it doesn't also clear the selection. */
let panned = false

function onStageMouseDown(e: KonvaEventObject<MouseEvent>) {
  panned = false
  if (!(e.evt instanceof MouseEvent) || e.evt.button !== 0) return
  if (e.target.findAncestor('.city', true)) return
  cameraTween = null
  panStart = { x: e.evt.clientX, y: e.evt.clientY, camera: { ...camera.value } }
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
  cameraTween = null
  camera.value = { ...panStart.camera, tx: panStart.camera.tx + dx, ty: panStart.camera.ty + dy }
}

function onPanEnd() {
  panStart = null
  window.removeEventListener('pointermove', onPanMove)
  window.removeEventListener('pointerup', onPanEnd)
  if (container.value) container.value.style.cursor = ''
}
onBeforeUnmount(onPanEnd)

const screen = computed(() => new Map([...shown.value].map(([id, p]) => [id, view.value.toScreen(p)])))

const center = computed(() => {
  const pts = [...screen.value.values()]
  return {
    x: pts.reduce((s, p) => s + p.x, 0) / pts.length,
    y: pts.reduce((s, p) => s + p.y, 0) / pts.length,
  }
})

// --- Border crossings ----------------------------------------------------------
// Without the map (Travel time, Free), a border crossing is a short line across the leg, with
// tiny country codes on each side.
const cityById = computed(() => new Map(props.cities.map((c) => [c.id, c])))

const TICK_HALF = 8
const TICK_CLEAR = 22 // from a tick to the time label: room for the country codes
const CODE_FONT_SIZE = 9
const CODE_GAP = 3 // between the tick and a country code

function codeWidth(code: string) {
  measureCtx.font = `600 ${CODE_FONT_SIZE}px ${LABEL_FONT_FAMILY}`
  return Math.ceil(measureCtx.measureText(code).width)
}

/** Country code style: just above the line, in the time label's upright frame, with a white halo. */
const codeText = {
  y: -CODE_FONT_SIZE - 4,
  fontSize: CODE_FONT_SIZE,
  fontStyle: '600',
  fontFamily: LABEL_FONT_FAMILY,
  fill: '#475569',
  stroke: '#ffffff',
  strokeWidth: 3,
  fillAfterStrokeEnabled: true,
}

/** Distance along a line of length `len` for its label: the middle, unless a tick is there. */
function placeLabel(len: number, labelW: number, ticks: number[]): number {
  const half = labelW / 2 + TICK_CLEAR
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
      // Keep labels upright. Then they read from b to a, which matters for the country codes.
      const flipped = angle > 90 || angle < -90
      if (angle > 90) angle -= 180
      if (angle < -90) angle += 180
      const key = legKey(leg.from, leg.to)
      const label = formatDuration(leg.minutes)
      const labelW = labelWidth(label)
      const len = Math.hypot(b.x - a.x, b.y - a.y) || 1
      const ux = (b.x - a.x) / len
      const uy = (b.y - a.y) / len
      const onRoute = routeKeys.value.has(key)

      const crossings =
        props.view === 'map' ? [] : borderCrossings(cityById.value.get(leg.from)!, cityById.value.get(leg.to)!)
      const tickDs = crossings.map((c) => c.t * len)
      const h = onRoute ? TICK_HALF + 2 : TICK_HALF
      const ticks = crossings.map((c, i) => {
        const x = a.x + ux * tickDs[i]!
        const y = a.y + uy * tickDs[i]!
        const left = flipped ? c.after : c.before
        const right = flipped ? c.before : c.after
        return {
          points: [x + uy * h, y - ux * h, x - uy * h, y + ux * h], // perpendicular to the line
          x,
          y,
          left,
          leftW: codeWidth(left),
          right,
        }
      })
      const labelD = placeLabel(len, labelW, tickDs)

      return {
        key,
        from: leg.from,
        to: leg.to,
        drawn: drawnKeys.has(key),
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
    const isStart = city.id === props.stops[0] // the route's first stop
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

// Pointer cursor over cities while Adding, otherwise a grab cursor.
function setCursor(e: KonvaEventObject<MouseEvent>, cursor: 'hover' | 'default' | 'grabbing') {
  const stage = e.target.getStage()
  if (!stage) return
  stage.container().style.cursor =
    cursor === 'hover' ? (props.adding ? 'pointer' : 'grab') : cursor
}

function onDragStart(e: KonvaEventObject<DragEvent>) {
  dragging = true
  positionTween = null
  setCursor(e, 'grabbing')
  closeMenu()
  // Moving a city breaks the Map and Travel time layouts: continue in Free from what's on screen.
  if (props.view !== 'free') {
    keepCamera = true
    emit('freeze', copyPositions())
  }
}

function onDrag(cityId: string, e: KonvaEventObject<DragEvent>) {
  emit('move', cityId, view.value.fromScreen({ x: e.target.x(), y: e.target.y() }))
}
function onDragEnd(e: KonvaEventObject<DragEvent>) {
  dragging = false
  setCursor(e, 'hover')
}

// Arrowheads along the route, showing the travel direction (not just colour).
// They move slowly forwards, fading in/out at the ends and around the time label.
const ARROW_SPACING = 56
const ARROW_MARGIN = 22 // keep clear of the city dots
const ARROW_FADE = 14 // px over which an arrow fades in/out
const ARROW_SPEED = 14 // px per second

/** Current offset of the moving arrows, 0..ARROW_SPACING. */
const arrowPhase = ref(0)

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
onBeforeUnmount(stopArrows)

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
  // No closeMenu() here: the menu closes itself on a click elsewhere, and Konva also fires click
  // for the right-button release that opened it.
  if (isLeftClick(e) && e.target === e.target.getStage()) emit('deselect')
}

// --- Menus: right click on a city, click on a line's time label -------------------
// A dropdown menu opened at the pointer: its trigger is an invisible point placed there. It closes
// itself on Esc, a click elsewhere or a pick; panning, zooming and dragging close it too.
type MenuTarget =
  | { kind: 'city'; cityId: string }
  | { kind: 'leg'; key: string; drawn: boolean; onRoute: boolean; name: string }
/** x, y: the pointer, relative to the canvas. */
const menu = ref<(MenuTarget & { x: number; y: number }) | null>(null)

const menuOpen = computed({
  get: () => menu.value !== null,
  set: (open) => {
    if (!open) closeMenu()
  },
})

const menuItems = computed(() => {
  const m = menu.value
  if (!m) return []
  if (m.kind === 'city') return [{ label: 'Remove', icon: 'i-lucide-trash-2', onSelect: removeFromMenu }]
  const head = { type: 'label' as const, label: m.name }
  if (m.onRoute) return [head, { label: 'On the route: can’t be hidden', icon: 'i-lucide-eye-off', disabled: true }]
  if (props.hiddenLegs.has(m.key)) {
    return [head, { label: 'Show this connection', icon: 'i-lucide-eye', onSelect: () => emit('showLeg', m.key) }]
  }
  if (!m.drawn) {
    // Shown only because a city is selected: it passes another city, so it's never drawn.
    return [head, { label: 'Not drawn: passes another city', icon: 'i-lucide-eye-off', disabled: true }]
  }
  return [head, { label: 'Hide this connection', icon: 'i-lucide-eye-off', onSelect: () => emit('hideLeg', m.key) }]
})

function openMenu(cityId: string, e: KonvaEventObject<MouseEvent>) {
  e.evt.preventDefault() // no browser menu
  const pos = e.target.getStage()?.getPointerPosition()
  if (pos) menu.value = { kind: 'city', cityId, ...pos }
}

function openLegMenu(
  edge: { key: string; from: string; to: string; drawn: boolean; onRoute: boolean },
  e: KonvaEventObject<MouseEvent>,
) {
  if (!isLeftClick(e)) return
  e.cancelBubble = true // not a click on the stage
  const pos = e.target.getStage()?.getPointerPosition()
  const name = (id: string) => cityById.value.get(id)?.name ?? id
  if (pos) {
    menu.value = {
      kind: 'leg',
      key: edge.key,
      drawn: edge.drawn,
      onRoute: edge.onRoute,
      name: `${name(edge.from)} – ${name(edge.to)}`,
      ...pos,
    }
  }
}

/** Hovering a time label highlights its line, with a pointer: it opens a menu. */
function onLabelEnter(key: string, e: KonvaEventObject<MouseEvent>) {
  hovered.value = key
  const stage = e.target.getStage()
  if (stage) stage.container().style.cursor = 'pointer'
}

function onLabelLeave(e: KonvaEventObject<MouseEvent>) {
  hovered.value = null
  const stage = e.target.getStage()
  if (stage) stage.container().style.cursor = 'default'
}

function closeMenu() {
  menu.value = null
}

function removeFromMenu() {
  if (menu.value?.kind === 'city') emit('remove', menu.value.cityId)
  closeMenu()
}
</script>

<template>
  <div ref="container" class="absolute inset-0">
    <v-stage
      :config="{ width: size.width, height: size.height }"
      @click="onStageClick"
      @tap="onStageClick"
      @mousedown="onStageMouseDown"
      @wheel="onWheel"
    >
      <MapBackground
        v-if="mapOpacity > 0"
        :opacity="mapOpacity"
        :width="size.width"
        :height="size.height"
        :project="project"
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

        <!-- Border crossings (Travel time and Free views; the Map view shows the borders) -->
        <template v-for="e in edges" :key="`${e.key}-ticks`">
          <template v-for="(t, i) in e.ticks" :key="i">
            <v-line
              :config="{
                points: t.points,
                stroke: colors.text,
                strokeWidth: 2.5,
                opacity: e.dimmed ? DIMMED_OPACITY : 1,
                listening: false,
              }"
            />
            <!-- Country codes on each side of the tick, just above the line -->
            <v-group
              :config="{ x: t.x, y: t.y, rotation: e.angle, opacity: e.dimmed ? DIMMED_OPACITY : 1, listening: false }"
            >
              <v-text :config="{ ...codeText, x: -CODE_GAP - t.leftW, text: t.left }" />
              <v-text :config="{ ...codeText, x: CODE_GAP, text: t.right }" />
            </v-group>
          </template>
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
        <!-- Clicking a time label opens the connection's menu -->
        <v-group
          v-for="e in edges"
          :key="`${e.key}-label`"
          :config="{
            x: e.mid.x,
            y: e.mid.y,
            rotation: e.angle,
            opacity: e.dimmed ? DIMMED_OPACITY : 1,
          }"
          @click="openLegMenu(e, $event)"
          @tap="openLegMenu(e, $event)"
          @mouseenter="onLabelEnter(e.key, $event)"
          @mouseleave="onLabelLeave($event)"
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
          @dragstart="onDragStart"
          @dragmove="onDrag(n.city.id, $event)"
          @dragend="onDragEnd"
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

    <UTabs
      class="absolute top-3 left-4"
      :items="viewItems"
      :model-value="props.view"
      :content="false"
      size="sm"
      aria-label="View"
      @update:model-value="selectView"
    >
      <template #default="{ item }">
        <span :title="item.title">{{ item.label }}</span>
      </template>
    </UTabs>

    <p v-if="cities.length === 0" class="pointer-events-none absolute inset-x-0 top-[45%] text-center text-toned">
      Search for a city to add it, or use Test populate.
    </p>

    <div class="absolute bottom-4 left-4 flex gap-2">
      <UButton
        label="Center"
        icon="i-lucide-scan"
        color="neutral"
        variant="outline"
        size="sm"
        :disabled="isCentered"
        title="Fit all cities in view"
        @click="centerView()"
      />
      <UButton
        v-if="props.view === 'free' && cities.length > 0"
        label="Reset"
        icon="i-lucide-rotate-ccw"
        color="neutral"
        variant="outline"
        size="sm"
        :disabled="isTimeLayout"
        title="Rearrange the cities as in the Travel time view"
        @click="resetFree"
      />
      <UButton
        v-if="props.view === 'free' && cities.length > 1"
        label="Tidy up"
        icon="i-lucide-sparkles"
        color="neutral"
        variant="outline"
        size="sm"
        :disabled="isTidy"
        title="Move the cities apart so their names don't overlap"
        @click="tidyUp"
      />
      <UButton
        v-if="hiddenCount > 0"
        label="Show all connections"
        icon="i-lucide-eye"
        color="neutral"
        variant="outline"
        size="sm"
        :title="`${hiddenCount} hidden ${hiddenCount === 1 ? 'connection' : 'connections'}`"
        @click="emit('showAllLegs')"
      />
    </div>

    <UDropdownMenu
      v-model:open="menuOpen"
      :items="menuItems"
      :modal="false"
      :content="{ side: 'bottom', align: 'start', sideOffset: 2 }"
      :ui="{ content: 'min-w-36' }"
    >
      <span
        class="pointer-events-none absolute size-0"
        :style="{ left: `${menu?.x ?? 0}px`, top: `${menu?.y ?? 0}px` }"
        aria-hidden="true"
      />
    </UDropdownMenu>
  </div>
</template>

