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
  /** Live reorder while dragging (row indices; 0 is the fixed start). */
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
  if (dragIndex.value === null || index === 0) return // the start stays first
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
  <div class="route-list" @pointerdown="emit('interact')">
    <h2>Route</h2>
    <ol>
      <li
        v-for="(row, i) in rows"
        :key="row.uid"
        :draggable="i > 0"
        :class="{ dragging: dragIndex === i, fixed: i === 0 }"
        @dragstart="onDragStart(i, $event)"
        @dragover="onDragOver(i, $event)"
        @drop.prevent
        @dragend="onDragEnd"
      >
        <span class="handle" aria-hidden="true">{{ i > 0 ? '⠿' : '' }}</span>
        <span class="num">{{ i + 1 }}.</span>
        <strong>{{ row.name }}</strong>
        <span class="time">{{ row.minutes === null ? 'start' : formatDuration(row.minutes) }}</span>
        <button
          v-if="i > 0"
          type="button"
          class="remove"
          :aria-label="`Remove ${row.name}`"
          title="Remove"
          @click="emit('remove', i)"
        >
          ×
        </button>
        <span v-else class="remove" />
      </li>
    </ol>
    <p v-if="rows.length <= 1" class="hint">Click a city to add the first stop.</p>
    <p class="total">
      Total: <strong>{{ formatDuration(totalMinutes) }}</strong>
    </p>
    <button type="button" :disabled="rows.length <= 1" @click="emit('reset')">Reset route</button>
  </div>
</template>

<style scoped>
h2 {
  margin: 0 0 8px;
  font-size: 16px;
}
ol {
  margin: 0;
  padding: 0;
  list-style: none;
}
li {
  display: grid;
  grid-template-columns: 12px 20px 1fr auto 24px;
  align-items: center;
  gap: 6px;
  padding: 4px 0;
}
li:not(.fixed) {
  cursor: grab;
}
li.dragging {
  opacity: 0.4;
}
.time {
  white-space: nowrap;
}
.handle {
  color: #94a3b8;
}
.num,
.time,
.hint {
  color: #64748b;
}
.remove {
  width: 24px;
  height: 24px;
  padding: 0;
  line-height: 1;
}
.total {
  padding-top: 8px;
  border-top: 1px solid #e2e8f0;
}
</style>
