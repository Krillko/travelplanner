# Travel planner (prototype)

A test bed for a road-trip planning tool: add cities, see typical driving times between them and
build a route. It's a prototype for trying ideas.

**Preview:** https://krillko.github.io/travelplanner/

## Views

- **Map** – cities at their real places on a super-simplified map.
- **Travel time** – no map; line length is driving time.
- **Free** – your own arrangement. Dragging a city switches to it.

## Run it

```sh
npm install
cp .env.example .env   # optional: add a free openrouteservice API key
npm run dev
```

Without a key, city search is off and the app uses hard-coded demo times for the prototype cities
(the "Test populate" button). Keys are free at [openrouteservice.org](https://openrouteservice.org/).

Other scripts: `npm run generate` (the static site, as deployed), `npm run typecheck`, and
`npm run build:map` (regenerates the simplified world map in `app/data/world-map.json`).

Stack: Nuxt 4 (client-only), Nuxt UI, TypeScript and Konva. Product and design decisions are recorded in
[AGENTS.md](AGENTS.md), parked ideas in [FUTURE.md](FUTURE.md).

## Credits

- Travel times and city search: [openrouteservice](https://openrouteservice.org/) by HeiGIT, using
  map data © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright).
- Country outlines and borders: [Natural Earth](https://www.naturalearthdata.com/) (public domain),
  via [world-atlas](https://github.com/topojson/world-atlas).
- Country codes: [i18n-iso-countries](https://github.com/michaelwittig/node-i18n-iso-countries).

## License

[MIT](LICENSE)
