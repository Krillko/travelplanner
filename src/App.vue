<script setup lang="ts">
import TravelGraph from './components/TravelGraph.vue'
import { cities, legs } from './data/trip'
</script>

<template>
  <main class="app">
    <header class="header">
      <h1>Road trip planner</h1>
      <p>Line length is driving time, not distance.</p>
    </header>
    <section class="canvas">
      <TravelGraph :cities="cities" :legs="legs" />
    </section>
  </main>
</template>

<style scoped>
.app {
  display: grid;
  grid-template-rows: auto 1fr;
  height: 100vh;
}
.header {
  padding: 20px 24px 0;
}
.header h1 {
  margin: 0;
  font-size: 20px;
}
.header p {
  margin: 4px 0 0;
  color: #64748b;
  font-size: 14px;
}
.canvas {
  position: relative;
  min-height: 0;
}
</style>
