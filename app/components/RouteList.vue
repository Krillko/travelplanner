<script setup lang="ts">
import { nextTick, ref, watch } from 'vue'
import { formatDuration } from '../lib/format'

export interface RouteRow {
  /** Stable id of the stop (the same city can appear more than once). */
  uid: number
  name: string
  /** Time from the previous stop; null for the start. */
  minutes: number | null
}

const props = defineProps<{ rows: RouteRow[]; totalMinutes: number }>()

const emit = defineEmits<{
  /** Any pointer interaction with the list. */
  interact: []
  remove: [index: number]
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
  <div class="flex h-16 items-center gap-4 bg-default px-4" @pointerdown="emit('interact')">
    <h2 class="shrink-0 font-semibold">Route</h2>

    <ol ref="listEl" class="flex min-w-0 flex-1 items-center overflow-x-auto py-1">
      <li
        v-for="(row, i) in rows"
        :key="row.uid"
        class="flex shrink-0 items-center"
        @dragover="onDragOver(i, $event)"
        @drop.prevent
      >
        <!-- The leg from the previous stop -->
        <span
          v-if="row.minutes !== null"
          class="flex flex-col items-center px-2 text-xs whitespace-nowrap text-muted"
        >
          {{ formatDuration(row.minutes) }}
          <UIcon name="i-lucide-move-right" class="size-5 text-dimmed" aria-hidden="true" />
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
          <UButton
            icon="i-lucide-x"
            color="neutral"
            variant="ghost"
            size="xs"
            :aria-label="`Remove ${row.name}`"
            title="Remove"
            @click="emit('remove', i)"
          />
        </div>
      </li>
      <li v-if="rows.length <= 1" class="shrink-0 px-3 text-sm text-muted">
        {{ rows.length === 0 ? 'Click a city to start the route.' : 'Click a city to add the next stop.' }}
      </li>
    </ol>

    <p class="shrink-0 whitespace-nowrap">
      Total: <strong>{{ formatDuration(totalMinutes) }}</strong>
    </p>
    <UButton
      class="shrink-0"
      label="Reset route"
      color="neutral"
      variant="outline"
      size="sm"
      title="Empty the route"
      :disabled="rows.length === 0"
      @click="emit('reset')"
    />
  </div>
</template>
