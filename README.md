# Travel planner (prototype)

A test bed for a road-trip planning tool: add cities, see typical driving times between them and
build a route. It's a throwaway prototype for trying ideas; a real version would be built in Nuxt.

**Preview:** https://krillko.github.io/travelplanner/

## Views

- **Map** – cities at their real places on a super-simplified map.
- **Travel time** – no map; line length is driving time.
- **Free** – your own arrangement. Dragging a city switches to it.

## Run it

```sh
npm install
cp .env.example .env.local   # optional: add a free openrouteservice API key
npm run dev
```

Without a key, city search is off and the app uses hard-coded demo times for the prototype cities
(the "Test populate" button). Keys are free at [openrouteservice.org](https://openrouteservice.org/).

Other scripts: `npm run build`, `npm run typecheck`, and `npm run build:map` (regenerates the
simplified world map in `src/data/world-map.json`).

Stack: Vue 3, TypeScript, Vite and Konva. Product and design decisions are recorded in
[AGENTS.md](AGENTS.md), parked ideas in [FUTURE.md](FUTURE.md).

## Credits

- Travel times and city search: [openrouteservice](https://openrouteservice.org/) by HeiGIT, using
  map data © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright).
- Country outlines and borders: [Natural Earth](https://www.naturalearthdata.com/) (public domain),
  via [world-atlas](https://github.com/topojson/world-atlas).
- Country codes: [i18n-iso-countries](https://github.com/michaelwittig/node-i18n-iso-countries).

## License

[MIT](LICENSE)
