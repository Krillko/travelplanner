# Travel planner – agent notes

Prototype for a road-trip planning tool: check approximate driving times between cities and
build a day-by-day plan. This repo is a throwaway test bed for ideas; if it goes ahead it will be
rebuilt in **Nuxt**.

## Stack

- Vue 3 + Vite, **TypeScript only** (strict). No `.js` source files.
- Canvas: **Konva** via `vue-konva` (works in Nuxt as a client-only component).
- `npm run dev` · `npm run typecheck` · `npm run build`

## Product decisions

- **Not a map.** No map tiles and no geographic scale. Real lat/lon is only used to orient the
  layout loosely (north up, cities roughly where you'd expect). Don't add a distance or scale bar;
  this will never be a realistic map.
- **Line length = driving time**, not kilometres. The layout (`src/lib/layout.ts`) places cities so
  drawn lines are to scale with travel time.
- **Not every leg is drawn.** A leg is hidden when driving via another city takes at most 5%
  longer (e.g. Stockholm–Gothenburg passes Jönköping). Otherwise an exact time-scaled layout is
  impossible and the graph gets cluttered. The time is still used for routes
  (`src/lib/network.ts`).
- **Selected city** = last clicked city, in either mode. It shows lines to *all* other cities
  (including hidden legs, which are not to scale); every other line is dimmed. Clicking empty
  canvas clears the selection.
- **Travel times** are rounded (to 15 min) and hard-coded in `src/data/trip.ts` until an API is
  added. Most of them are estimates, not looked up.

## Modes

Called **"add"** and **"plan"** (UI: Add / Plan).

- **add** – clicking a city appends it to the route list (with leg time and total). Stockholm is the
  fixed start city.
- **plan** – clicking only selects. Cities can be dragged; this deliberately breaks the time scale.
  "Reset layout" restores the computed positions.

## Visual vocabulary (reserved)

- **Dashed lines** are reserved for something else in the future – don't use them for now.
- Design is skipped for now: plain, functional styling only. (The IVEO Design System is the
  org default once design matters.)

## Working agreements

- Never commit or push unless explicitly asked.
- Record product/UI decisions like the ones above in this file.
