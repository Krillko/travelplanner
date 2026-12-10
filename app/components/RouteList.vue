<script setup lang="ts">
import { ref } from 'vue'
import { formatDuration } from '../lib/format'

export interface RouteRow {
  /** Stable id of the stop (the same city can appear more than once). */
  uid: number
  name: string
  /** Time from the previous stop; null for the start. */
  minutes: number | null
}

defineProps<{ rows: RouteRow[]; totalMinutes: number }>()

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
  <div @pointerdown="emit('interact')">
    <h2 class="mb-2 font-semibold">Route</h2>
    <ol>
      <li
        v-for="(row, i) in rows"
        :key="row.uid"
        draggable="true"
        class="grid cursor-grab grid-cols-[12px_20px_1fr_auto_24px] items-center gap-1.5 py-1"
        :class="{ 'opacity-40': dragIndex === i }"
        @dragstart="onDragStart(i, $event)"
        @dragover="onDragOver(i, $event)"
        @drop.prevent
        @dragend="onDragEnd"
      >
        <UIcon name="i-lucide-grip-vertical" class="text-dimmed" aria-hidden="true" />
        <span class="text-muted">{{ i + 1 }}.</span>
        <strong class="truncate font-semibold">{{ row.name }}</strong>
        <span class="whitespace-nowrap text-muted">{{ row.minutes === null ? 'start' : formatDuration(row.minutes) }}</span>
        <UButton
          icon="i-lucide-x"
          color="neutral"
          variant="ghost"
          size="xs"
          :aria-label="`Remove ${row.name}`"
          title="Remove"
          @click="emit('remove', i)"
        />
      </li>
    </ol>
    <p v-if="rows.length === 0" class="text-sm text-muted">Click a city to start the route.</p>
    <p v-else-if="rows.length === 1" class="mt-1 text-sm text-muted">Click a city to add the next stop.</p>
    <p class="mt-3 border-t border-default pt-2">
      Total: <strong>{{ formatDuration(totalMinutes) }}</strong>
    </p>
    <UButton
      class="mt-3"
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
