<script setup lang="ts">
import { onBeforeUnmount, ref, watch } from 'vue'
import type { City } from '../types'
import type { TravelTimeProvider } from '../lib/providers/types'

const props = defineProps<{ provider: TravelTimeProvider | null }>()
const emit = defineEmits<{ pick: [city: City] }>()

const DEBOUNCE_MS = 300

const text = ref('')
const results = ref<City[]>([])
const active = ref(0)
const error = ref<string | null>(null)

let timer: ReturnType<typeof setTimeout> | undefined
let controller: AbortController | undefined

watch(text, (q) => {
  clearTimeout(timer)
  controller?.abort()
  error.value = null
  if (!props.provider || q.trim().length < 2) {
    results.value = []
    return
  }
  timer = setTimeout(async () => {
    controller = new AbortController()
    try {
      results.value = await props.provider!.searchCities(q.trim(), controller.signal)
      active.value = 0
    } catch (e) {
      if ((e as Error).name !== 'AbortError') error.value = (e as Error).message
    }
  }, DEBOUNCE_MS)
})

onBeforeUnmount(() => {
  clearTimeout(timer)
  controller?.abort()
})

function pick(city: City | undefined) {
  if (!city) return
  emit('pick', city)
  text.value = ''
  results.value = []
}

function onKey(e: KeyboardEvent) {
  if (e.key === 'ArrowDown') active.value = Math.min(active.value + 1, results.value.length - 1)
  else if (e.key === 'ArrowUp') active.value = Math.max(active.value - 1, 0)
  else if (e.key === 'Enter') pick(results.value[active.value])
  else if (e.key === 'Escape') text.value = ''
  else return
  e.preventDefault()
}
</script>

<template>
  <div class="city-search">
    <input
      v-model="text"
      type="search"
      placeholder="Add a city…"
      autocomplete="off"
      :disabled="!provider"
      aria-label="Search for a city to add"
      @keydown="onKey"
    />
    <p v-if="!provider" class="hint">Set VITE_ORS_API_KEY in .env.local to search cities.</p>
    <p v-if="error" class="error">{{ error }}</p>
    <ul v-if="results.length" role="listbox">
      <li
        v-for="(c, i) in results"
        :key="c.id"
        role="option"
        :aria-selected="i === active"
        @mouseenter="active = i"
        @mousedown.prevent="pick(c)"
      >
        {{ c.label ?? c.name }}
      </li>
    </ul>
  </div>
</template>

<style scoped>
.city-search {
  position: relative;
}
input {
  width: 100%;
  padding: 6px 8px;
  font: inherit;
}
ul {
  position: absolute;
  z-index: 1;
  left: 0;
  right: 0;
  margin: 2px 0 0;
  padding: 0;
  list-style: none;
  background: #fff;
  border: 1px solid #cbd5e1;
}
li {
  padding: 6px 8px;
  cursor: pointer;
}
li[aria-selected='true'] {
  background: #e2e8f0;
}
.hint {
  color: #64748b;
  font-size: 13px;
}
.error {
  color: #b91c1c;
  font-size: 13px;
}
</style>
