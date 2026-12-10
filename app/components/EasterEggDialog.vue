<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import type { EasterEgg } from '../lib/easterEggs'

const props = defineProps<{ egg: EasterEgg | null }>()
const emit = defineEmits<{ close: [] }>()

/** UButton instances; their element is `$el`. */
const closeButton = ref<{ $el: HTMLElement }>()
/** A joke's answer is shown. */
const revealed = ref(false)
watch(
  () => props.egg,
  () => (revealed.value = false),
)

/** youtube-nocookie: no YouTube cookies until the video is played. */
const src = computed(() =>
  props.egg?.kind === 'video'
    ? `https://www.youtube-nocookie.com/embed/${props.egg.id}?start=${props.egg.start}&autoplay=1`
    : '',
)

const label = computed(() => (props.egg?.kind === 'video' ? props.egg.title : props.egg?.question))

/**
 * Focus starts on the first button, not in the player: there, Esc would go to YouTube instead of
 * closing the modal.
 */
function onOpenAutoFocus(e: Event) {
  e.preventDefault()
  ;(document.querySelector('[data-egg-focus]') as HTMLElement | null)?.focus()
}

async function reveal() {
  revealed.value = true
  await nextTick()
  closeButton.value?.$el.focus() // the ? button is gone
}
</script>

<template>
  <!-- The content only exists while an egg is set, so closing a video stops the sound. -->
  <UModal
    :open="egg !== null"
    :title="label"
    :close="false"
    :ui="{ header: 'sr-only', content: egg?.kind === 'video' ? 'sm:max-w-2xl' : 'sm:max-w-md' }"
    :content="{ onOpenAutoFocus }"
    @update:open="(open: boolean) => !open && emit('close')"
  >
    <template #body>
      <template v-if="egg?.kind === 'video'">
        <iframe
          class="block aspect-video w-full border-0"
          :src="src"
          :title="egg.title"
          allow="autoplay; encrypted-media; picture-in-picture"
          allowfullscreen
        />
        <div class="mt-4 flex justify-end">
          <UButton data-egg-focus label="Close" color="neutral" variant="outline" @click="emit('close')" />
        </div>
      </template>

      <template v-else-if="egg?.kind === 'joke'">
        <p class="text-lg">{{ egg.question }}</p>
        <p v-if="revealed" class="mt-3 text-lg font-bold">{{ egg.answer }}</p>
        <div class="mt-4 flex justify-end">
          <UButton
            v-if="!revealed"
            data-egg-focus
            label="?"
            class="min-w-10 justify-center text-lg font-bold"
            @click="reveal"
          />
          <UButton v-else ref="closeButton" label="Close" color="neutral" variant="outline" @click="emit('close')" />
        </div>
      </template>
    </template>
  </UModal>
</template>
