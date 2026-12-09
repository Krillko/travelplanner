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
  /** Layout (minute) space → screen: a uniform scale plus a shift (no rotation). */
  toScreen: (p: Point) => Point
}>()

const colors = {
  water: '#dfe9f1',
  land: '#fbfaf7',
  border: '#9ca3af',
}

const MARGIN = 50 // px outside the stage still drawn

const warp = computed(() => createGeoWarp(props.cities, props.positions))

interface Shape {
  points: number[] // flat, layout (minute) space
  minX: number
  minY: number
  maxX: number
  maxY: number
}

/** Flat lon/lat array → flat layout-space array with its bbox. */
function toLayout(coords: number[]): Shape {
  const points = new Array<number>(coords.length)
  let minX = Infinity
  let minY = Infinity
  let maxX = -Infinity
  let maxY = -Infinity
  for (let i = 0; i < coords.length; i += 2) {
    const p = warp.value(coords[i]!, coords[i + 1]!)
    points[i] = p.x
    points[i + 1] = p.y
    minX = Math.min(minX, p.x)
    minY = Math.min(minY, p.y)
    maxX = Math.max(maxX, p.x)
    maxY = Math.max(maxY, p.y)
  }
  return { points, minX, minY, maxX, maxY }
}

/** The bent map in layout space: only recomputed when the layout changes, not on zoom/pan. */
const warped = computed(() => ({
  land: worldMap.countries.flatMap((c) => c.rings.map(toLayout)),
  borders: worldMap.borders.map(toLayout),
}))

/** Layout space → screen for the shapes in view. toScreen only scales and shifts. */
const shapes = computed(() => {
  const { toScreen, width, height } = props
  const visible = (s: Shape) => {
    const a = toScreen({ x: s.minX, y: s.minY })
    const b = toScreen({ x: s.maxX, y: s.maxY })
    return b.x >= -MARGIN && a.x <= width + MARGIN && b.y >= -MARGIN && a.y <= height + MARGIN
  }
  const project = (s: Shape) => {
    const out = new Array<number>(s.points.length)
    for (let i = 0; i < s.points.length; i += 2) {
      const p = toScreen({ x: s.points[i]!, y: s.points[i + 1]! })
      out[i] = p.x
      out[i + 1] = p.y
    }
    return out
  }
  return {
    land: warped.value.land.filter(visible).map(project),
    borders: warped.value.borders.filter(visible).map(project),
  }
})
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
