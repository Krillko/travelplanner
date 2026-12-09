# Travel planner – agent notes

Prototype for a road-trip planning tool: check approximate driving times between cities and
build a day-by-day plan. This repo is a throwaway test bed for ideas; if it goes ahead it will be
rebuilt in **Nuxt**.

## Stack

- Vue 3 + Vite, **TypeScript only** (strict). No `.js` source files.
- Canvas: **Konva** via `vue-konva` (works in Nuxt as a client-only component).
- `npm run dev` · `npm run typecheck` · `npm run build`
- `npm run build:map` regenerates `src/data/world-map.json` (committed; only needed when changing
  the map simplification in `scripts/build-map.ts`).

## Product decisions

- **Not a map.** No map tiles and no geographic scale. Real lat/lon is only used to orient the
  layout loosely (north up, cities roughly where you'd expect). Don't add a distance or scale bar;
  this will never be a realistic map. (The only map is the super-simplified background below.)
- **Line length = driving time**, not kilometres. The layout (`src/lib/layout.ts`) places cities so
  drawn lines are to scale with travel time.
- **Not every leg is drawn.** A leg is hidden when driving via another city takes at most 5%
  longer (e.g. Stockholm–Gothenburg passes Jönköping). Otherwise an exact time-scaled layout is
  impossible and the graph gets cluttered. The time is still used for routes
  (`src/lib/network.ts`).
- **Selected city** = last clicked city, in either mode. It shows lines to *all* other cities
  (including hidden legs, which are not to scale); every other line is dimmed. Clicking empty
  canvas, focusing the city search or adding a city clears the selection.
- **Travel times** are typical driving times, not live traffic, rounded to 15 min (min 15 min).

## Travel time API

- **openrouteservice (ORS)**, free plan, OpenStreetMap data. Chosen over Google: no billing
  account, one provider for both city search (autocomplete) and the time matrix, and no
  storage/caching restrictions.
- Behind `TravelTimeProvider` (`src/lib/providers/`), so Google etc. can be added later.
- Base URL is **api.heigit.org** (`/openrouteservice/v2/...` for routing, `/pelias/v1/...` for
  geocoding). The old api.openrouteservice.org was shut down in Nov 2026 and returns 410; most
  docs and examples online still use it.
- Key: `VITE_ORS_API_KEY` in `.env.local` (see `.env.example`). Without a key the app runs on the
  hard-coded demo times in `src/data/trip.ts`. In this Vue test the key is visible in the
  browser; in Nuxt it must move behind a server route.
- Fetched times are cached in localStorage per coordinate pair, so each pair is fetched once.
  Adding a city costs one matrix request (new city × all cities).
- A side project: Google accounts, if ever needed, are the owner's personal Gmail, not work.

## Cities

- The app starts with only the start city (Stockholm). Added cities are kept in localStorage with
  no expiry (`src/lib/cityStore.ts`); the start city is not stored.
- "Clear all cities" goes back to just the start city (and resets route, layout and selection).
  Cached travel times are kept, so re-adding a city costs no API calls.
- "Test populate" adds the prototype cities from `src/data/trip.ts`.
- Right-click a city on the canvas for its context menu (for now only "Remove"; disabled for the
  start city). Removing a city also removes it from the route. Right-click never selects or adds.
- A city within ~0.05° of an existing one counts as the same place (no duplicates).

## Realistic view: background map and borders

- **Realistic view** = the computed layout, before any city has been dragged. It shows a
  super-simplified map behind the graph: land, water and national borders only, straight lines,
  ~100 points per country (Natural Earth 1:50m via `world-atlas`, simplified by
  `scripts/build-map.ts` so shared borders stay identical for both countries).
- The map is **bent so every city sits exactly on its dot** (`src/lib/geoWarp.ts`: similarity fit
  + thin-plate spline). It is a time map: areas that are slow to drive through get stretched.
- **Once any city is dragged**, the map disappears. Border crossings are then shown as a short line
  across each drawn line, and time labels move aside so they never cover one.
- Crossing positions come from the **straight line between the two cities** (not the road), and a
  country change across water (Malmö → Copenhagen) is marked mid-water
  (`borderCrossings` in `src/lib/worldMap.ts`).
- **A first test, to be revisited in Nuxt** (server API for the countries in view instead of the
  bundled world file); see FUTURE.md.

## Zoom and pan

- Scroll wheel / trackpad zooms around the pointer (pinch too); dragging empty canvas pans.
  Dragging a city still moves the city.
- Zoom only changes distances: dots, names, labels, arrows and line widths keep their size.
- **Center** (bottom left of the canvas) fits every city, dragged ones included, without zooming in
  past the default view. Greyed out when the view already fits.
- A new layout (city added or removed, travel times arrived) recenters the view. Zoom and pan are
  not saved.

## Modes

Called **"add"** and **"plan"** (UI: Add / Plan).

- **add** – clicking a city appends it to the route list (with leg time and total). Stockholm is the
  fixed start city.
- **plan** – clicking only selects.
- **Both modes**: clicking selects the city, and cities can be dragged (a drag is not a click, so
  it never adds a stop). Dragging deliberately breaks the time scale, and moved lines are drawn
  normally (not dashed). "Reset layout" restores the computed positions.
  Dragged positions are kept in localStorage (layout/minute space, by city id), so the layout
  itself must stay deterministic (seeded shuffle in `src/lib/layout.ts`).

## Route list

- The start city is fixed first; it can't be removed or moved.
- Stops can be removed (×) and drag-reordered (native HTML drag and drop). Times recalculate.
- The same city twice in a row is merged (no 0 min legs). Revisits further apart are allowed.
- Any interaction with the list clears the selected city.

## Visual vocabulary

- **Dashed lines** are reserved for something else in the future – don't use them for now.
- **Don't rely on colour alone.** Target: at least deuteranomaly-safe (red–green weakness), so
  never pair red/orange with green. Every colour meaning must also be carried by shape, size,
  width, opacity or arrows:
  - **Route (trip)**: blue, thick line, arrowheads in travel direction that move slowly
    forwards (still when the OS asks for reduced motion). Always drawn above
    everything else, and wins over the selection colour.
  - **Selected city**: orange large ring; its connections orange; everything else dimmed.
  - **Start city**: square marker and "(start)" in the name.
- Palette so far: slate (neutral), blue `#2563eb` (route), orange `#ea580c` (selection).
- Design is skipped for now: plain, functional styling only. (The IVEO Design System is the
  org default once design matters.)

## Working agreements

- Never commit or push unless explicitly asked.
- Record product/UI decisions like the ones above in this file.
- Parked ideas (not planned, not decided) go in `FUTURE.md`.
