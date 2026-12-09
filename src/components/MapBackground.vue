<script setup lang="ts">
import { computed } from 'vue'
import type { City, Point } from '../types'
import { createGeoWarp } from '../lib/geoWarp'
import { worldMap } from '../lib/worldMap'

/**
 * Super-simplified map (land, water, national borders) under the realistic view, bent so every
 * city sits exactly on its dot. Drawn on its own Konva layer, so it isn't redrawn when the rest
 * of the graph animates.
 */
const props = defineProps<{
  width: number
  height: number
  cities: City[]
  /** City positions in layout (minute) space. */
  positions: Map<string, Point>
  /** Layout (minute) space → screen. */
  toScreen: (p: Point) => Point
}>()

const colors = {
  water: '#dfe9f1',
  land: '#fbfaf7',
  border: '#9ca3af',
}

const MARGIN = 50 // px outside the stage still drawn

const warp = computed(() => createGeoWarp(props.cities, props.positions))

/** Flat lon/lat array → flat screen array, plus its screen bbox for culling. */
function project(coords: number[]) {
  const out = new Array<number>(coords.length)
  let minX = Infinity
  let minY = Infinity
  let maxX = -Infinity
  let maxY = -Infinity
  for (let i = 0; i < coords.length; i += 2) {
    const p = props.toScreen(warp.value(coords[i]!, coords[i + 1]!))
    out[i] = p.x
    out[i + 1] = p.y
    minX = Math.min(minX, p.x)
    minY = Math.min(minY, p.y)
    maxX = Math.max(maxX, p.x)
    maxY = Math.max(maxY, p.y)
  }
  const visible = maxX >= -MARGIN && minX <= props.width + MARGIN && maxY >= -MARGIN && minY <= props.height + MARGIN
  return { points: out, visible }
}

const shapes = computed(() => ({
  land: worldMap.countries
    .flatMap((c) => c.rings.map(project))
    .filter((s) => s.visible)
    .map((s) => s.points),
  borders: worldMap.borders
    .map(project)
    .filter((s) => s.visible)
    .map((s) => s.points),
}))
</script>

<template>
  <v-layer :config="{ listening: false }">
    <v-rect :config="{ width, height, fill: colors.water }" />
    <v-line
      v-for="(points, i) in shapes.land"
      :key="`land-${i}`"
      :config="{ points, closed: true, fill: colors.land, perfectDrawEnabled: false }"
    />
    <v-line
      v-for="(points, i) in shapes.borders"
      :key="`border-${i}`"
      :config="{ points, stroke: colors.border, strokeWidth: 1, lineJoin: 'round', perfectDrawEnabled: false }"
    />
  </v-layer>
</template>
