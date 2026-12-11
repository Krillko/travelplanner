<script setup lang="ts">
import { nextTick, ref, watch } from 'vue'
import { formatDuration } from '../lib/format'
import type { Level, LockStatus } from '../lib/days'
import type { DropdownMenuItem } from '@nuxt/ui'

/** A day starting in the timeline. */
export interface DayMark {
  label: string
  /** Driving that day. */
  minutes: number
  level: Level
}

export interface RouteRow {
  /** Stable id of the stop (the same city can appear more than once). */
  uid: number
  name: string
  /** Time from the previous stop; null for the start. */
  minutes: number | null
  /**
   * The days that start before the leg into this stop (the start's first day for the start).
   * All but the last are whole days spent at the previous stop.
   */
  daysBefore: DayMark[]
  /** Last stop only: whole days spent there at the end of the trip. */
  daysAfter: DayMark[]
  /** Days the user added at this stop. */
  extraDays: number
  /** Locked to a date; 'inactive' without a start date. */
  lock: { date: string; label: string; status: LockStatus | 'inactive' } | null
  /** The date this stop is reached ("YYYY-MM-DD"), when there is a start date. */
  arrivalDate: string | null
}

const props = defineProps<{
  rows: RouteRow[]
  totalMinutes: number
  days: number
  preferredMax: number
  absoluteMax: number
  /** Trip start date ("YYYY-MM-DD"); locking a stop to a date needs it. */
  startDate: string | null
}>()

/** Marks for a day over a daily max, and for a lock that doesn't work out. Never colour alone. */
const warning = { class: 'rounded bg-yellow-100 px-1 text-yellow-800', icon: 'i-lucide-triangle-alert' }
const error = { class: 'rounded bg-red-100 px-1 text-red-700', icon: 'i-lucide-circle-x' }

const dayStyle: Record<Exclude<Level, 'ok'>, typeof warning & { title: () => string }> = {
  warning: { ...warning, title: () => `More than the preferred daily driving max (${formatDuration(props.preferredMax)})` },
  error: { ...error, title: () => `More than the absolute daily driving max (${formatDuration(props.absoluteMax)})` },
}

const lockStyle: Record<LockStatus | 'inactive', { class: string; icon?: string }> = {
  ok: { class: 'px-1 text-muted' },
  tight: warning,
  over: error,
  late: error,
  inactive: { class: 'px-1 text-dimmed line-through' },
}

function lockMessage(row: RouteRow): string {
  const lock = row.lock!
  const be = `be in ${row.name} on ${lock.label}`
  switch (lock.status) {
    case 'ok':
      return `Locked: ${be}`
    case 'tight':
      return `To ${be}, days before it need more than the preferred daily driving max (${formatDuration(props.preferredMax)})`
    case 'over':
      return `To ${be}, days before it need more than the absolute daily driving max (${formatDuration(props.absoluteMax)})`
    case 'late':
      return `Can't ${be}: not even driving it all in one day`
    case 'inactive':
      return `Locked to ${lock.date}: set a start date in Trip settings for it to apply`
  }
}

/** A whole day spent at a stop: wide enough for its day label. */
const stayClass = 'flex min-w-24 items-center pt-4 pr-3 pl-3'

function menuItems(index: number, row: RouteRow): DropdownMenuItem[][] {
  const lockItems: DropdownMenuItem[] = row.lock
    ? [
        { label: 'Change locked date…', icon: 'i-lucide-calendar', onSelect: () => openLock(index, row) },
        { label: 'Unlock', icon: 'i-lucide-lock-open', onSelect: () => emit('setLock', index, null) },
      ]
    : [
        {
          label: props.startDate ? 'Lock date…' : 'Lock date… (set a start date)',
          icon: 'i-lucide-lock',
          disabled: !props.startDate,
          onSelect: () => openLock(index, row),
        },
      ]
  return [
    lockItems,
    [
      { label: 'Add day', icon: 'i-lucide-plus', onSelect: () => emit('changeDays', index, 1) },
      ...(row.extraDays > 0
        ? [{ label: 'Remove day', icon: 'i-lucide-minus', onSelect: () => emit('changeDays', index, -1) }]
        : []),
    ],
    [{ label: 'Remove from route', icon: 'i-lucide-trash-2', onSelect: () => emit('remove', index) }],
  ]
}

// --- Lock to a date: a small dialog with a date input ----------------------------
const lockEdit = ref<{ index: number; name: string; date: string } | null>(null)
const lockOpen = ref(false)

function openLock(index: number, row: RouteRow) {
  lockEdit.value = { index, name: row.name, date: row.lock?.date ?? row.arrivalDate ?? props.startDate ?? '' }
  lockOpen.value = true
}

function saveLock() {
  if (lockEdit.value?.date) emit('setLock', lockEdit.value.index, lockEdit.value.date)
  lockOpen.value = false
}

/** On: clicking a city on the canvas also adds it to the route. */
const adding = defineModel<boolean>('adding', { required: true })

const emit = defineEmits<{
  /** Any pointer interaction with the list. */
  interact: []
  remove: [index: number]
  /** "Add day" (+1) or "Remove day" (-1) at a stop. */
  changeDays: [index: number, delta: number]
  /** Lock a stop to a date ("YYYY-MM-DD"), or unlock it (null). */
  setLock: [index: number, date: string | null]
  /** Live reorder while dragging (row indices). */
  move: [from: number, to: number]
  /** Drag finished. */
  dropped: []
  reset: []
}>()

// A new stop is added at the end: scroll it into view.
const listEl = ref<HTMLOListElement | null>(null)
watch(
  () => props.rows.length,
  async (n, old) => {
    if (n <= old) return
    await nextTick()
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    listEl.value?.scrollTo({ left: listEl.value.scrollWidth, behavior: reduce ? 'instant' : 'smooth' })
  },
)

// --- Drag reorder (native HTML drag and drop) --------------------------------
const dragIndex = ref<number | null>(null)

function onDragStart(index: number, e: DragEvent) {
  dragIndex.value = index
  if (e.dataTransfer) {
    e.dataTransfer.effectAllowed = 'move'
    e.dataTransfer.setData('text/plain', '') // Firefox needs data to start a drag
  }
}

function onDragOver(index: number, e: DragEvent) {
  if (dragIndex.value === null) return
  e.preventDefault()
  if (index !== dragIndex.value) {
    emit('move', dragIndex.value, index)
    dragIndex.value = index
  }
}

function onDragEnd() {
  dragIndex.value = null
  emit('dropped')
}

// --- Side-scrolling -------------------------------------------------------------
// Trackpads and touch scroll sideways by themselves. A mouse also can: by dragging empty parts
// of the timeline (city cards drag to reorder), and with the wheel.

/** Edge zone (px) where dragging a city scrolls the timeline, and the step per dragover. */
const EDGE = 56
const EDGE_STEP = 14

/** While reordering, holding a city near an edge scrolls that way (dragover repeats while held). */
function onListDragOver(e: DragEvent) {
  const el = listEl.value
  if (dragIndex.value === null || !el) return
  const { left, right } = el.getBoundingClientRect()
  if (e.clientX < left + EDGE) el.scrollLeft -= EDGE_STEP
  else if (e.clientX > right - EDGE) el.scrollLeft += EDGE_STEP
}

/** A vertical wheel scrolls sideways; sideways wheels and trackpads scroll as they are. */
function onWheel(e: WheelEvent) {
  const el = listEl.value
  if (!el || el.scrollWidth <= el.clientWidth || Math.abs(e.deltaY) <= Math.abs(e.deltaX)) return
  e.preventDefault()
  el.scrollLeft += e.deltaMode === 1 ? e.deltaY * 16 : e.deltaY
}

/** Dragging empty timeline with the mouse: where it started, and the scroll position then. */
const pan = ref<{ id: number; x: number; scrollLeft: number } | null>(null)

function onPanStart(e: PointerEvent) {
  const el = listEl.value
  if (e.pointerType !== 'mouse' || e.button !== 0 || !el || el.scrollWidth <= el.clientWidth) return
  if ((e.target as Element).closest('[draggable="true"], button, a, input')) return // cards reorder
  e.preventDefault() // no text selection
  el.setPointerCapture(e.pointerId)
  pan.value = { id: e.pointerId, x: e.clientX, scrollLeft: el.scrollLeft }
}

function onPanMove(e: PointerEvent) {
  if (pan.value?.id === e.pointerId && listEl.value) {
    listEl.value.scrollLeft = pan.value.scrollLeft - (e.clientX - pan.value.x)
  }
}

function onPanEnd(e: PointerEvent) {
  if (pan.value?.id === e.pointerId) pan.value = null
}
</script>

<template>
  <!-- Fixed height: a growing bar would resize the canvas, which recenters it. -->
  <div class="flex flex-col bg-default" @pointerdown="emit('interact')">
    <ol
      ref="listEl"
      class="flex h-20 items-stretch overflow-x-auto px-4"
      :class="pan && 'cursor-grabbing select-none'"
      @dragover="onListDragOver"
      @wheel="onWheel"
      @pointerdown="onPanStart"
      @pointermove="onPanMove"
      @pointerup="onPanEnd"
      @pointercancel="onPanEnd"
    >
      <li
        v-for="(row, i) in rows"
        :key="row.uid"
        class="flex shrink-0 items-stretch"
        @dragover="onDragOver(i, $event)"
        @drop.prevent
      >
        <!-- Days starting here. A day line's label hangs beside it, taking no width in the row;
             a whole day spent at the previous stop is a block of its own. -->
        <div v-if="row.daysBefore.length" class="flex items-stretch" :class="i > 0 && 'ml-2'">
          <div
            v-for="(day, d) in row.daysBefore"
            :key="d"
            class="relative my-1.5 border-l border-(--ui-border-inverted)"
            :class="d < row.daysBefore.length - 1 ? stayClass : 'mr-2 w-0'"
          >
            <span class="absolute top-0 left-1.5 flex items-center gap-1 text-xs leading-none whitespace-nowrap">
              <span class="font-semibold">{{ day.label }}</span>
              <span
                v-if="day.level !== 'ok'"
                class="flex items-center gap-0.5 py-px"
                :class="dayStyle[day.level].class"
                :title="dayStyle[day.level].title()"
              >
                <UIcon :name="dayStyle[day.level].icon" class="size-3" />
                {{ formatDuration(day.minutes) }}
              </span>
            </span>
            <span v-if="d < row.daysBefore.length - 1" class="flex items-center gap-1 text-xs text-muted">
              <UIcon name="i-lucide-bed-double" class="size-4" aria-hidden="true" /> Stay
            </span>
          </div>
        </div>
        <div class="flex items-center pt-4">
          <!-- The leg from the previous stop -->
          <span
            v-if="row.minutes !== null"
            class="mx-1 flex flex-col items-center px-1.5 text-xs whitespace-nowrap text-muted"
          >
            {{ formatDuration(row.minutes) }}
            <UIcon name="i-lucide-move-right" class="size-5 opacity-60" aria-hidden="true" />
          </span>
          <div
            draggable="true"
            class="flex cursor-grab items-center gap-1 rounded-md border border-default bg-default py-0.5 pr-0.5 pl-1.5"
            :class="{ 'opacity-40': dragIndex === i }"
            @dragstart="onDragStart(i, $event)"
            @dragend="onDragEnd"
          >
            <UIcon name="i-lucide-grip-vertical" class="text-dimmed" aria-hidden="true" />
            <span class="text-muted">{{ i + 1 }}.</span>
            <strong class="max-w-40 truncate font-semibold" :title="row.name">{{ row.name }}</strong>
            <span v-if="row.minutes === null" class="text-sm text-muted">(start)</span>
            <span v-if="row.extraDays > 0" class="text-xs text-muted" :title="`${row.extraDays} added`">
              +{{ row.extraDays }} {{ row.extraDays === 1 ? 'day' : 'days' }}
            </span>
            <span
              v-if="row.lock"
              class="flex items-center gap-0.5 text-xs whitespace-nowrap"
              :class="lockStyle[row.lock.status].class"
              :title="lockMessage(row)"
            >
              <UIcon name="i-lucide-lock" class="size-3" aria-hidden="true" />
              {{ row.lock.label }}
              <UIcon v-if="lockStyle[row.lock.status].icon" :name="lockStyle[row.lock.status].icon!" class="size-3" />
            </span>
            <UDropdownMenu :items="menuItems(i, row)" :content="{ align: 'start' }" :ui="{ content: 'min-w-40' }">
              <UButton
                icon="i-lucide-ellipsis-vertical"
                color="neutral"
                variant="ghost"
                size="xs"
                :aria-label="`Options for ${row.name}`"
                title="Options"
              />
            </UDropdownMenu>
          </div>
        </div>
        <!-- Whole days spent at the end of the trip -->
        <div
          v-for="(day, d) in row.daysAfter"
          :key="`after-${d}`"
          class="relative my-1.5 border-l border-(--ui-border-inverted)"
          :class="[stayClass, d === 0 && 'ml-2']"
        >
          <span class="absolute top-0 left-1.5 text-xs leading-none font-semibold whitespace-nowrap">
            {{ day.label }}
          </span>
          <span class="flex items-center gap-1 text-xs text-muted">
            <UIcon name="i-lucide-bed-double" class="size-4" aria-hidden="true" /> Stay
          </span>
        </div>
      </li>
      <li v-if="rows.length <= 1" class="flex shrink-0 items-center px-3 pt-4 text-sm text-muted">
        <template v-if="!adding">Turn on Adding, then click cities to build the route.</template>
        <template v-else-if="rows.length === 0">Click a city to start the route.</template>
        <template v-else>Click a city to add the next stop.</template>
      </li>
    </ol>

    <div class="flex h-12 items-center gap-4 border-t border-default px-4">
      <h2 class="font-semibold">Route</h2>
      <UButton
        label="Adding"
        :icon="adding ? 'i-lucide-check' : 'i-lucide-plus'"
        :variant="adding ? 'solid' : 'outline'"
        :color="adding ? 'primary' : 'neutral'"
        size="sm"
        :aria-pressed="adding"
        title="When on, clicking a city adds it to the route"
        @click="adding = !adding"
      />
      <p class="ml-auto whitespace-nowrap">
        Total: <strong>{{ formatDuration(totalMinutes) }}</strong>
        <span v-if="days > 0" class="text-muted"> · {{ days }} {{ days === 1 ? 'day' : 'days' }}</span>
      </p>
      <UButton
        label="Reset route"
        color="neutral"
        variant="outline"
        size="sm"
        title="Empty the route"
        :disabled="rows.length === 0"
        @click="emit('reset')"
      />
    </div>

    <UModal
      v-model:open="lockOpen"
      :title="`Lock ${lockEdit?.name ?? ''} to a date`"
      description="You arrive that day at the latest and spend the night there. The days before adjust."
      @after:leave="lockEdit = null"
    >
      <template #body>
        <UFormField v-if="lockEdit" label="Date" size="sm">
          <UInput v-model="lockEdit.date" type="date" :min="startDate ?? undefined" class="w-full" @keydown.enter="saveLock" />
        </UFormField>
      </template>
      <template #footer>
        <div class="flex w-full justify-end gap-2">
          <UButton label="Cancel" color="neutral" variant="outline" @click="lockOpen = false" />
          <UButton label="Lock" icon="i-lucide-lock" :disabled="!lockEdit?.date" @click="saveLock" />
        </div>
      </template>
    </UModal>
  </div>
</template>
