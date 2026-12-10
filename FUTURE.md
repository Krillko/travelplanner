# Future features

Ideas that are parked, not planned. Nothing here is decided; an entry only records the idea and
what we know so far.

## Ferries on a leg

Show when a leg involves a ferry, and visualise it somehow (no design yet).

What we know:

- The ORS **matrix** request we use for times only returns numbers – it can't tell whether a
  ferry is involved.
- The ORS **directions** request can: `extra_info: ["waytype"]` marks ferry stretches
  (waytype 9), with their length. Example: Rotterdam → Newcastle came back as 912 km,
  11h 18min, with 42 km ferry – i.e. driving via France and crossing at Dover, *not* the
  IJmuiden–Newcastle overnight ferry.
- Directions is one request per pair, so checking every pair is expensive on the free quota.
  Checking only legs on the planned route (and caching per pair, like the times) would be cheap.
- Ferry times come from OpenStreetMap's typical crossing duration: no waiting, boarding or
  timetables.
- Directions also supports avoiding ferries; the matrix doesn't.
- Visualisation must not rely on colour alone (see AGENTS.md).

## Server hosting: hide the API key, serve the map

The app is now Nuxt, but still a client-only static site on GitHub Pages, which can't run server
routes. Moving to hosting that runs Nuxt's server (Nitro) would allow:

- **The ORS key behind a server route** (`server/api/…` with a private `runtimeConfig` key),
  instead of built into the public page.
- **The background map from a server API** (next section).

## Revisit the background map (needs server hosting)

The Map view's background map is a first test and needs revisiting.

- Today the whole world (`app/data/world-map.json`, ~230 KB, ~100 points per country) is bundled
  into the app. A Nuxt **server API** should deliver only the countries in view, at a
  resolution that fits the zoom level.
- **Resolution**: blocky coastlines, small islands dropped (< 2,000 km²), simplified coasts
  across narrow straits can overlap, and coastal cities can sit just off the coarse coast
  (Helsinki). More points per country, or a resolution that follows the zoom, fixes these.
- (Bending the map to fit the time layout was tried and dropped; the Map view is now unbent.)
- Border-crossing ticks use the straight line between two cities, not the road. With route
  geometry from the server they could be exact.
