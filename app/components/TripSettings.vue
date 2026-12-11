<script setup lang="ts">
import { computed } from 'vue'
import type { TripSettings } from '../lib/tripSettings'

const settings = defineModel<TripSettings>({ required: true })

const startDate = computed({
  get: () => settings.value.startDate ?? '',
  set: (v: string) => (settings.value.startDate = v || null),
})

/** The limits are stored in minutes and edited in hours. */
function hours(key: 'preferredMaxMinutes' | 'absoluteMaxMinutes') {
  return computed({
    get: () => settings.value[key] / 60,
    set: (h: number | null) => {
      if (h !== null && h > 0) settings.value[key] = Math.round(h * 60)
    },
  })
}
const preferredHours = hours('preferredMaxMinutes')
const absoluteHours = hours('absoluteMaxMinutes')
</script>

<template>
  <section class="flex flex-col gap-3">
    <h2 class="font-semibold">Trip settings</h2>
    <UFormField label="Start date" hint="Optional" size="sm">
      <UInput v-model="startDate" type="date" class="w-full" />
    </UFormField>
    <UFormField label="Preferred daily driving max" help="Hours. Days are filled up to this." size="sm">
      <UInputNumber v-model="preferredHours" :min="0.5" :max="absoluteHours" :step="0.5" class="w-full" />
    </UFormField>
    <UFormField label="Absolute daily driving max" help="Hours." size="sm">
      <UInputNumber v-model="absoluteHours" :min="preferredHours" :max="24" :step="0.5" class="w-full" />
    </UFormField>
  </section>
</template>
