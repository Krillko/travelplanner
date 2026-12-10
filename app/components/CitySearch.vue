<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue'
import type { City } from '../types'
import type { TravelTimeProvider } from '../lib/providers/types'

const props = defineProps<{ provider: TravelTimeProvider | null }>()
const emit = defineEmits<{ pick: [city: City] }>()

const DEBOUNCE_MS = 300
const MIN_LENGTH = 2

const text = ref('')
const results = ref<City[]>([])
/** Waiting for the debounce or the geocoder. */
const searching = ref(false)
const error = ref<string | null>(null)

let timer: ReturnType<typeof setTimeout> | undefined
let controller: AbortController | undefined

watch(text, (q) => {
  clearTimeout(timer)
  controller?.abort()
  error.value = null
  if (!props.provider || q.trim().length < MIN_LENGTH) {
    results.value = []
    searching.value = false
    return
  }
  searching.value = true
  timer = setTimeout(async () => {
    controller = new AbortController()
    const { signal } = controller
    try {
      results.value = await props.provider!.searchCities(q.trim(), signal)
    } catch (e) {
      if ((e as Error).name !== 'AbortError') error.value = (e as Error).message
    } finally {
      if (!signal.aborted) searching.value = false
    }
  }, DEBOUNCE_MS)
})

onBeforeUnmount(() => {
  clearTimeout(timer)
  controller?.abort()
})

/** Search results as menu items: the geocoder's long name, e.g. "Lund, Skåne, Sweden". */
const items = computed(() => results.value.map((city) => ({ label: city.label ?? city.name, city })))
type Item = (typeof items.value)[number]

/** Stays empty: a picked city is handed on, not kept in the field. */
const selected = ref<Item>()

async function pick(item: Item | undefined) {
  if (!item) return
  emit('pick', item.city)
  // A tick later: the menu keeps its own copy of the value, and only notices a change it can see.
  await nextTick()
  selected.value = undefined
  text.value = ''
}

/** What the open menu says when it has no cities to offer. */
const emptyText = computed(() => {
  if (text.value.trim().length < MIN_LENGTH) return 'Type at least 2 letters'
  if (searching.value) return 'Searching…'
  if (error.value) return 'The search failed'
  return 'No cities found'
})
</script>

<template>
  <div>
    <UInputMenu
      v-model="selected"
      v-model:search-term="text"
      class="w-full"
      :items="items"
      ignore-filter
      :loading="searching"
      :disabled="!provider"
      icon="i-lucide-search"
      trailing-icon=""
      placeholder="Add a city…"
      aria-label="Search for a city to add"
      @update:model-value="pick"
    >
      <template #empty>{{ emptyText }}</template>
    </UInputMenu>
    <p v-if="!provider" class="mt-1 text-sm text-muted">Set NUXT_PUBLIC_ORS_API_KEY in .env to search cities.</p>
    <p v-if="error" class="mt-1 text-sm text-error">{{ error }}</p>
  </div>
</template>
