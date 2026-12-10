<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import type { EasterEgg } from '../lib/easterEggs'

const props = defineProps<{ egg: EasterEgg | null }>()
const emit = defineEmits<{ close: [] }>()

const dialog = ref<HTMLDialogElement>()
const closeButton = ref<HTMLButtonElement>()
/** A joke's answer is shown. */
const revealed = ref(false)

/** youtube-nocookie: no YouTube cookies until the video is played. */
const src = computed(() =>
  props.egg?.kind === 'video'
    ? `https://www.youtube-nocookie.com/embed/${props.egg.id}?start=${props.egg.start}&autoplay=1`
    : '',
)

const label = computed(() => (props.egg?.kind === 'video' ? props.egg.title : props.egg?.question))

// The content only exists while an egg is set, so closing a video stops the sound.
watch(
  () => props.egg,
  async (egg) => {
    revealed.value = false
    if (!egg) {
      dialog.value?.close()
      return
    }
    await nextTick()
    if (!dialog.value?.open) dialog.value?.showModal()
  },
)

async function reveal() {
  revealed.value = true
  await nextTick()
  closeButton.value?.focus() // the ? button is gone
}

/** Close on a click on the backdrop (it lands on the dialog element, outside its box). */
function onClick(e: MouseEvent) {
  const box = dialog.value?.getBoundingClientRect()
  if (!box || e.target !== dialog.value) return
  const inside = e.clientX >= box.left && e.clientX <= box.right && e.clientY >= box.top && e.clientY <= box.bottom
  if (!inside) emit('close')
}
</script>

<template>
  <dialog
    ref="dialog"
    class="egg-dialog"
    :class="egg?.kind"
    :aria-label="label"
    @cancel.prevent="emit('close')"
    @click="onClick"
  >
    <template v-if="egg?.kind === 'video'">
      <iframe
        :src="src"
        :title="egg.title"
        allow="autoplay; encrypted-media; picture-in-picture"
        allowfullscreen
      />
      <!-- autofocus: focus inside the player would send Esc to YouTube, not the dialog. -->
      <p class="buttons">
        <button type="button" autofocus @click="emit('close')">Close</button>
      </p>
    </template>

    <template v-else-if="egg?.kind === 'joke'">
      <p class="question">{{ egg.question }}</p>
      <p v-if="revealed" class="answer">{{ egg.answer }}</p>
      <p class="buttons">
        <button v-if="!revealed" type="button" class="ask" @click="reveal">?</button>
        <button v-else ref="closeButton" type="button" @click="emit('close')">Close</button>
      </p>
    </template>
  </dialog>
</template>

<style scoped>
.egg-dialog {
  padding: 16px;
  border: 1px solid #cbd5e1;
}
.egg-dialog::backdrop {
  background: rgb(15 23 42 / 0.5);
}
.video {
  width: min(640px, 90vw);
}
.joke {
  max-width: 420px;
  padding: 20px 24px;
}
iframe {
  display: block;
  width: 100%;
  aspect-ratio: 16 / 9;
  border: 0;
}
.question {
  margin: 0;
  font-size: 18px;
}
.answer {
  margin: 12px 0 0;
  font-size: 18px;
  font-weight: 700;
}
.buttons {
  display: flex;
  justify-content: flex-end;
  margin: 12px 0 0;
}
.ask {
  min-width: 40px;
  font-size: 18px;
  font-weight: 700;
}
</style>
