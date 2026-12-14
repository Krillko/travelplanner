# Travel planner – agent notes

Prototype for a road-trip planning tool: check approximate driving times between cities and
build a day-by-day plan. A test bed for ideas, built in **Nuxt** (moved from plain Vue + Vite in
December 2026).

## Stack

- **Nuxt 4** (`app/` directory), **TypeScript only** (strict, plus no unused locals/parameters).
  No `.js` source files.
- **Client-only SPA** (`ssr: false`): Konva, localStorage and the travel time API all live in the
  browser. `npm run generate` builds the static site for GitHub Pages; there are no server routes
  yet, since Pages can't run them.
- **Nuxt UI 4** (Tailwind CSS 4) for the UI around the canvas: buttons, the city search
  (`UInputMenu`), modals, the context menu (`UDropdownMenu`), the Map/Travel time/Free
  switch (`UTabs`). Styling is Tailwind classes; no scoped CSS left.
  - Light mode only (`ui.colorMode: false`): the canvas colours are made for a light background.
  - No web fonts (`ui.fonts: false`): system fonts, like the canvas.
  - Icons: Lucide, bundled into the client (`icon.clientBundle.scan`), since a static site has
    no icon server route and would otherwise fetch them from the Iconify API.
- Canvas: **Konva** via `vue-konva`, registered in `app/plugins/konva.client.ts`.
- `lib/` and `data/` are plain TS modules with explicit imports (not auto-imported `utils/`).
- `npm run dev` · `npm run typecheck` · `npm run generate` (static site) · `npm run build`
- The dev server runs on **HTTPS** only (`devServer.https`), at https://localhost:3000. The Nuxt
  CLI makes a locally trusted certificate with mkcert (installed, its CA in the system keychain)
  and caches it outside the repo. Firefox doesn't trust it without `brew install nss` and
  `mkcert -install`.
- `npm run build:map` regenerates `app/data/world-map.json` (committed; only needed when changing
  the map simplification in `scripts/build-map.ts`).

## Product decisions

- **Three views, because one picture can't do both**: a realistic map and lines to scale with
  travel time are impossible at the same time (bending the map to fit the time layout was tried
  and dropped: flips, shears and heavy distortion, e.g. Stockholm–Helsinki is 18h for ~400 km).
  See "Views" below.
- **No map tiles, no distance or scale bar.** The only map is the super-simplified background of
  the Map view.
- **Line length = driving time** only in the Travel time view (`layoutByTravelTime` in
  `app/lib/layout.ts`).
- **Not every leg is drawn.** A leg is hidden when driving via another city takes at most 5%
  longer (e.g. Stockholm–Gothenburg passes Jönköping). Otherwise an exact time-scaled layout is
  impossible and the graph gets cluttered. The time is still used for routes
  (`app/lib/network.ts`).
- **The user can hide connections too**: clicking a line's time label opens a menu at the
  pointer with "Hide this connection". A hidden connection acts like one that isn't drawn: it
  shows with a selected city (its menu then says "Show this connection"), its time is still
  used, and the Travel time layout no longer includes it. A line the route runs along can't be
  hidden (the menu says so), and a never-drawn one says "Not drawn: passes another city".
  **"Show all connections"** (next to Center) shows while any drawn line is hidden. Kept in
  localStorage (`hidden-legs:v1`, legKey()s) and in the share link; "Clear all cities" clears
  them.
- **Selected city** = last clicked city, whether Adding or not. It shows lines to *all* other cities
  (including hidden legs, which are not to scale even in the Travel time view); every other line is dimmed. Clicking empty
  canvas, focusing the city search or adding a city clears the selection.
- **Travel times** are typical driving times, not live traffic, rounded to 15 min (min 15 min).

## Travel time API

- **openrouteservice (ORS)**, free plan, OpenStreetMap data. Chosen over Google: no billing
  account, one provider for both city search (autocomplete) and the time matrix, and no
  storage/caching restrictions.
- Behind `TravelTimeProvider` (`app/lib/providers/`), so Google etc. can be added later.
- Base URL is **api.heigit.org** (`/openrouteservice/v2/...` for routing, `/pelias/v1/...` for
  geocoding). The old api.openrouteservice.org was shut down in Nov 2026 and returns 410; most
  docs and examples online still use it.
- Key: `NUXT_PUBLIC_ORS_API_KEY` in `.env` (see `.env.example`; Nuxt reads only `.env`), read as
  `runtimeConfig.public.orsApiKey`. Without a key the app runs on the
  hard-coded demo times in `app/data/trip.ts`. The key is visible in the browser; hiding it means
  a Nuxt server route, which needs hosting that runs a server (not GitHub Pages).
- Fetched times are cached in localStorage per coordinate pair, so each pair is fetched once.
  Adding a city costs one matrix request (new city × all cities).
- A side project: Google accounts, if ever needed, are the owner's personal Gmail, not work.

## Cities

- **No fixed start city.** All cities are ordinary and can be removed. A first visit starts with
  Stockholm in the list (`defaultCityId` in `app/data/trip.ts`). The list is kept in localStorage
  with no expiry (`app/lib/cityStore.ts`, `cities:v2`; v1 didn't store Stockholm, so it's added
  when moving a v1 list over).
- "Clear all cities" empties the list (and the route, Free arrangement, hidden connections and
  selection); the canvas then shows a hint. Cached travel times are kept, so re-adding a city costs no API calls.
- "Test populate" adds the prototype cities from `app/data/trip.ts`.
- Right-click a city on the canvas for its context menu (for now only "Remove"). Removing a city
  also removes it from the route. Right-click never selects or adds.
- A city within ~0.05° of an existing one counts as the same place (no duplicates).

## Easter eggs

- Only for cities picked in the search. `app/lib/easterEggs.ts` decides what happens and whether
  the city is still added; `EasterEggDialog.vue` shows it in a modal (Close, Esc or backdrop
  closes it).
- The geocoder's names follow the browser language ("Moskva, Ryssland", "Nordkorea"): match on
  country code or position, never the name.
- **A city in Russia** (geocoder `country_a === 'RUS'`, so Kaliningrad too) isn't added: it plays
  Karl Gerhard's "Hurra, hurra vad det är roligt i Moskva" from 0:36 (youtube-nocookie,
  autoplay). Closing removes the player, so the sound stops. Focus starts on Close: in the player,
  Esc would go to YouTube.
- **Pyongyang** (within 0.1° of the geocoder's point) is added, and a modal asks "What was the
  last word of Kim Jong-il?" with only a `?` button; clicking it shows the answer and a Close
  button. Also when Pyongyang is already in the list.

## Sharing

- **A stopgap for the prototype.** Don't spend effort on the link's format or length; a real
  version would store trips on a server.
- **"Copy link with data"** puts the cities, the Free arrangement, the view, the route (with the
  days added and the dates locked at each stop), the trip settings, the hidden connections and
  the cached travel times between those cities in the URL fragment (`#data=…`, deflated JSON,
  base64url; `app/lib/shareLink.ts`). The fragment never reaches a server.
- The route arrives with the link but, like any route, isn't saved locally: a reload loses it.
- Opening a link only asks ("Replace mine" / "Keep mine") when the visitor would lose something:
  other cities (not just the default Stockholm), a different Free arrangement, a different
  non-empty route (added days and locks count), different trip settings that aren't just the
  defaults, or other hidden connections when some are hidden. Otherwise it loads directly. The
  shared travel times are kept either way, so opening a link costs no API calls.
- A link pasted into an open tab works too (`hashchange`). The `#data=…` is removed from the
  address bar once handled, so a reload doesn't load it again. That goes **through Nuxt's
  router**: it handles every URL change asynchronously and writes the URL back, hash included,
  so a plain `history.replaceState` could be undone.
- Link data is untrusted: it is validated, and a broken link shows an error without touching
  the visitor's data. Bump `VERSION` in `shareLink.ts` if the format changes incompatibly;
  new optional fields don't need it (older links without the route's added days or the trip
  settings still open: no added days, and the visitor's own settings are kept).

## Views: Map / Travel time / Free

Selector at the top left of the canvas; the chosen view is kept in localStorage.

- **Map** (default): every city at its real place (`geoProjection`: equirectangular, north up,
  centred on the cities' mean position, taken when the Map view is entered and kept while it's
  shown, so adding or removing a city only zooms) on a super-simplified map: land, water and national borders only,
  straight lines, ~100 points per country (Natural Earth 1:50m via `world-atlas`, simplified by
  `scripts/build-map.ts` so shared borders stay identical for both countries). The map is never
  bent. Lines show driving time in their labels but are not to scale.
- **Travel time**: no map; the time layout, lines to scale with driving time.
- **Free**: no map; the user's own arrangement, kept in localStorage. **Dragging a city in Map or
  Travel time switches to Free**, starting from what was on screen (replacing an earlier Free
  arrangement). Picking Free the first time also starts from the current view. A city added later
  starts at its Map position. Picking Map or Travel time leaves Free saved meanwhile. **Reset**
  (next to Center, Free view only) rearranges the cities as in the Travel time view and recenters;
  greyed out when they already are. **Tidy up** (next to it, Free only, 2+ cities) moves cities
  apart so dots and names don't overlap (`app/lib/declutter.ts`). Names keep their pixel size,
  so it works in screen px at the fitted zoom: each city gets a box with room for its name on
  any side, overlapping boxes are pushed apart (each pair along the axis needing the least
  movement) within the area Center fits, then it recenters. It also keeps lines clear: a dot
  closer than 36 px to a drawn line it isn't on is pushed off it sideways, and two lines from
  the same city at under 10° get their far ends turned apart. Greyed out when none of that is
  needed. Crossings between unrelated lines, and lines or time labels over names, aren't
  avoided. Best effort for the current window size.
- **Border crossings** (Travel time and Free only; the Map shows the borders): a short line across
  each drawn line, with tiny ISO country codes on each side (`SE │ NO`). Time labels move aside so
  they never cover one. Positions come from the **straight line between the two cities** (not the
  road), and a country change across water (Malmö → Copenhagen) is marked mid-water
  (`borderCrossings` in `app/lib/worldMap.ts`).
- **The map is a first test, to be revisited in Nuxt** (server API for the countries in view
  instead of the bundled world file); see FUTURE.md.

## Zoom and pan

- Scroll wheel / trackpad zooms around the pointer (pinch too); dragging empty canvas pans.
  Dragging a city still moves the city.
- Zoom only changes distances: dots, names, labels, arrows and line widths keep their size.
- **Center** (bottom left of the canvas) fits every city in view. Greyed out when it already fits.
- Switching view, adding or removing a city, new travel times (Travel time view) or resizing the
  window recenters. Dragging a city never does. Zoom and pan are not saved.

## Animation

- Changes on the canvas animate (~0.35 s, ease in-out): cities glide to new positions (view
  switch, Free Reset, new travel times), the camera glides to a new fit (view switch, adding or
  removing a city, Center), the background map fades in and out (0.3 s).
- Instant: dragging a city (it follows the pointer), the user's own zoom and pan (they also stop a
  camera animation), resizing the window, the first fit on load.
- A new city appears at its place; it doesn't fly in. All of it is off when the OS asks for
  reduced motion.
- `shown` in `TravelGraph.vue` holds the animated positions and must always have exactly the
  current cities: the render that follows a change reads it before the next animation frame.

## Adding

A single switch (`USwitch`, iOS-style), **"Adding"**, at the left of the route timeline, **off by default** (not
saved; replaced the Add / Plan modes). No instruction text in the side panel.

- **On** – clicking a city also appends it to the route (with leg time and total). The route
  starts empty: the first city clicked is the start. Pointer cursor over cities.
- **Off** – clicking only selects. Grab cursor over cities. The empty route's hint says to turn on
  Adding.
- **Either way**: clicking selects the city, and cities can be dragged (a drag is not a click, so
  it never adds a stop). Dragging switches to the Free view (see Views); moved lines are drawn
  normally (not dashed). The time layout is deterministic (seeded shuffle in `app/lib/layout.ts`),
  so the Travel time view looks the same on every load.

## Route list

- A **horizontal timeline along the bottom**, full window width (under both the canvas and the
  side panel), **two rows**: the stops left to right with the leg time on the arrow between them
  (scrolls sideways, jumps to the end when a stop is added; with a mouse too: drag empty
  timeline, or the wheel; holding a dragged city near an edge scrolls that way); below,
  "Route", the Adding toggle, the total (with the number of days) and "Reset route". Fixed height, so it never resizes (and
  recenters) the canvas. There is no page header: the vertical space goes to the canvas.
- **Days**: a vertical line with a label where each day starts ("Fri 11 Dec" from the start
  date, otherwise "Day 1", "Day 2"…). Days are filled automatically (`planDays` in
  `app/lib/days.ts`): legs are added to a day until the next would take it past the preferred
  daily max; then the night is spent at that stop. A day over a max gets its driving total next
  to its label: **yellow with a warning triangle** (over the preferred max) or **red with an error
  icon** (over the absolute max), with a tooltip. Without locks, only a single long leg can do
  that; packing days tighter for a lock can too.
- **Each stop has an options menu (⋮)**: "Add day", "Remove day" (only when days were added
  there) and "Remove from route". Each "Add day" pushes everything after the stop one day later,
  so the trip always gets one day longer: one added day is a night there (the next leg moves to
  the next day), two add a whole day there as well, shown as a "Stay" block in the timeline. At
  the last stop, added days are stays at the end. The card shows "+N days". Added days move
  with the stop when it's dragged, and add up when two stops merge. They're in the share link.
- **"Lock date…"** in the same menu (needs a start date; disabled otherwise) opens a small dialog
  with a date: "be in Malmö on 13 Dec". It means **arriving that day at the latest and spending
  the night there** (the next leg is driven the day after at the earliest). The dates adjust:
  - arriving early: stay there until then ("Stay" days);
  - arriving late: the days since the previous lock (or the start) are packed tighter, with the
    smallest daily budget (15 min steps) that is in time. Days over a max get marked as above.
  - The card shows the lock ("🔒 Sun 13 Dec"): plain when it works with the preferred max,
    yellow with a warning icon when it needs days over the preferred max, red with an error icon
    when it needs days over the absolute max, or can't be done at all (not even driving it all
    in one day, e.g. because of added days, or a date before the start; the plan then stays as
    it would be without the lock). The tooltip says which.
  - Locks are stored as dates, so they stay put when the start date changes. Without a start
    date they don't apply (struck through). "Change locked date…" and "Unlock" replace "Lock
    date…" once locked. Locks move with the stop and are in the share link.
- The route starts empty; the first city clicked while Adding is its start. **Every stop can be
  removed (options menu) and drag-reordered** (native HTML drag and drop), the first one too.
  Times recalculate. "Reset route" empties it.
- The same city twice in a row is merged (no 0 min legs). Revisits further apart are allowed.
- Any interaction with the list clears the selected city.

## Trip settings

A box in the side panel: start date (optional, native date input), preferred daily driving max
(default 4 h) and absolute daily driving max (default 8 h), in half hours; preferred can't exceed
absolute. Kept in localStorage (`app/lib/tripSettings.ts`, `trip-settings:v1`) and in the share
link (opening one replaces the visitor's settings).

## Visual vocabulary

- **Dashed lines** are reserved for something else in the future – don't use them for now.
- **Don't rely on colour alone.** Target: at least deuteranomaly-safe (red–green weakness), so
  never pair red/orange with green. Every colour meaning must also be carried by shape, size,
  width, opacity or arrows:
  - **Route (trip)**: blue, thick line, arrowheads in travel direction that move slowly
    forwards (still when the OS asks for reduced motion). Always drawn above
    everything else, and wins over the selection colour.
  - **Selected city**: orange large ring; its connections orange; everything else dimmed.
  - **Route start** (the route's first stop): square marker and "(start)" in the name. No marker
    when the route is empty.
- Palette so far: slate (neutral), blue `#2563eb` (route), orange `#ea580c` (selection), yellow
  and red for the daily driving maxes and date locks in the timeline (always with an icon).
  Nuxt UI's primary colour is **blue**, not its default green (`app/app.config.ts`), so the UI
  never puts green next to the orange selection.
- Design is skipped for now: Nuxt UI's defaults, plain and functional. (The IVEO Design System
  is the org default once design matters.)

## Repository and preview

- Public repo: **github.com/Krillko/travelplanner**, open source under **MIT** (`LICENSE`).
  GitHub has no "unlisted" repos, so it's findable. `"private": true` in `package.json` only
  blocks publishing to npm; keep it (this is an app, not a package).
- Preview: **https://krillko.github.io/travelplanner/**, deployed by `.github/workflows/pages.yml`
  on every push to `main` (so a push is a deploy).
- **Credits are required** by the openrouteservice terms: the side panel shows a credit line
  (openrouteservice by HeiGIT, OpenStreetMap contributors, Natural Earth), as does `README.md`.
  Keep them when changing the UI.
- The preview has `noindex, nofollow`: it's a demo for a few people, not a public site.
- The ORS key comes from the repo secret `VITE_ORS_API_KEY` (the name is from the Vite days; the
  workflow passes it as `NUXT_PUBLIC_ORS_API_KEY`) and is **built into the public page**, so
  anyone can read it there. Accepted for now; to be solved (a Nuxt server route, on other hosting).
- Commits use the owner's personal Gmail (`git config user.email` in this repo), never the work
  address. Commits before 2026-12-10 use the GitHub noreply address.
- The workflow sets `NUXT_APP_BASE_URL=/travelplanner/` for the Pages subpath (dev runs at `/`)
  and `NITRO_PRESET=github_pages` (adds `.nojekyll` and a 404 page). It deploys `.output/public`.

## Working agreements

- Never commit or push unless explicitly asked.
- Record product/UI decisions like the ones above in this file.
- Parked ideas (not planned, not decided) go in `FUTURE.md`.
