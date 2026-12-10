import { createApp } from 'vue'
import VueKonva, * as konvaComponents from 'vue-konva'
import App from './App.vue'
import './style.css'

// vue-konva's shape components (Group, Circle, …) read their event listeners from `attrs`
// themselves but don't set `inheritAttrs: false` (only Stage does). So Vue warns "Extraneous
// non-emits event listeners" on every render of a Group with @click etc. – with the animated
// route arrows that is ~60 warnings a second per city. Turn inheritance off for all of them.
for (const component of Object.values(konvaComponents)) {
  if (typeof component === 'object' && component !== null && 'setup' in component) {
    ;(component as { inheritAttrs?: boolean }).inheritAttrs = false
  }
}

createApp(App).use(VueKonva).mount('#app')
