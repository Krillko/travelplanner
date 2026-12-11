<script setup lang="ts">
import { nextTick, ref, watch } from 'vue'
import { formatDuration } from '../lib/format'
import type { LegLevel } from '../lib/days'
import type { DropdownMenuItem } from '@nuxt/ui'

export interface RouteRow {
  /** Stable id of the stop (the same city can appear more than once). */
  uid: number
  name: string
  /** Time from the previous stop; null for the start. */
  minutes: number | null
  /** The leg from the previous stop against the daily driving maxes ('ok' for the start). */
  level: LegLevel
  /**
   * Labels of the days that start before the leg into this stop (the start's first day for the
   * start). All but the last are whole days spent at the previous stop.
   */
  daysBefore: string[]
  /** Last stop only: whole days spent there at the end of the trip. */
  daysAfter: string[]
  /** Days the user added at this stop. */
  extraDays: number
}

const props = defineProps<{
  rows: RouteRow[]
  totalMinutes: number
  days: number
  preferredMax: number
  absoluteMax: number
}>()

const legStyle: Record<LegLevel, { class: string; icon?: string; title?: (p: typeof props) => string }> = {
  ok: { class: 'text-muted' },
  warning: {
    class: 'rounded bg-yellow-100 text-yellow-800',
    icon: 'i-lucide-triangle-alert',
    title: (p) => `Longer than the preferred daily driving max (${formatDuration(p.preferredMax)})`,
  },
  error: {
    class: 'rounded bg-red-100 text-red-700',
    icon: 'i-lucide-circle-x',
    title: (p) => `Longer than the absolute daily driving max (${formatDuration(p.absoluteMax)})`,
  },
}
/** A whole day spent at a stop: wide enough for its day label. */
const stayClass = 'flex min-w-24 items-center pt-4 pr-3 pl-3'

function menuItems(index: number, row: RouteRow): DropdownMenuItem[][] {
  return [
    [
      { label: 'Add day', icon: 'i-lucide-plus', onSelect: () => emit('changeDays', index, 1) },
      ...(row.extraDays > 0
        ? [{ label: 'Remove day', icon: 'i-lucide-minus', onSelect: () => emit('changeDays', index, -1) }]
        : []),
    ],
    [{ label: 'Remove from route', icon: 'i-lucide-trash-2', onSelect: () => emit('remove', index) }],
  ]
}

/** On: clicking a city on the canvas also adds it to the route. */
const adding = defineModel<boolean>('adding', { required: true })

const emit = defineEmits<{
  /** Any pointer interaction with the list. */
  interact: []
  remove: [index: number]
  /** "Add day" (+1) or "Remove day" (-1) at a stop. */
  changeDays: [index: number, delta: number]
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
</script>

<template>
  <!-- Fixed height: a growing bar would resize the canvas, which recenters it. -->
  <div class="flex flex-col bg-default" @pointerdown="emit('interact')">
    <ol ref="listEl" class="flex h-20 items-stretch overflow-x-auto px-4">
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
            v-for="(label, d) in row.daysBefore"
            :key="d"
            class="relative my-1.5 border-l border-(--ui-border-inverted)"
            :class="d < row.daysBefore.length - 1 ? stayClass : 'mr-2 w-0'"
          >
            <span class="absolute top-0 left-1.5 text-xs leading-none font-semibold whitespace-nowrap">
              {{ label }}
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
            class="mx-1 flex flex-col items-center px-1.5 text-xs whitespace-nowrap"
            :class="legStyle[row.level].class"
            :title="legStyle[row.level].title?.(props)"
          >
            <span class="flex items-center gap-0.5">
              <UIcon v-if="legStyle[row.level].icon" :name="legStyle[row.level].icon!" class="size-3.5" />
              {{ formatDuration(row.minutes) }}
            </span>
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
          v-for="(label, d) in row.daysAfter"
          :key="`after-${d}`"
          class="relative my-1.5 border-l border-(--ui-border-inverted)"
          :class="[stayClass, d === 0 && 'ml-2']"
        >
          <span class="absolute top-0 left-1.5 text-xs leading-none font-semibold whitespace-nowrap">
            {{ label }}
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
  </div>
</template>
