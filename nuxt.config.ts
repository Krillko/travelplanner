// https://nuxt.com/docs/api/configuration/nuxt-config
export default defineNuxtConfig({
  compatibilityDate: '2026-12-10',
  modules: ['@nuxt/ui'],
  css: ['~/assets/css/main.css'],

  // Everything runs in the browser (Konva canvas, localStorage, the travel time API), so there is
  // no server rendering: `nuxt generate` gives a static site for GitHub Pages.
  ssr: false,

  // HTTPS in dev, with a locally trusted certificate that the Nuxt CLI makes with mkcert and keeps
  // in its cache (not in the repo). Without mkcert it falls back to a self-signed one.
  devServer: { https: true },

  ui: {
    // Light only: the canvas colours are made for a light background.
    colorMode: false,
    // System fonts, like the canvas; no web fonts to download.
    fonts: false,
  },

  // Bundle the icons the app uses (from @iconify-json/lucide): a static site has no icon server
  // route, so they would otherwise be fetched from the Iconify API at runtime.
  icon: { clientBundle: { scan: true } },

  app: {
    head: {
      htmlAttrs: { lang: 'en' },
      title: 'Travel planner – prototype',
      // A demo for a few people: keep it out of search engines.
      meta: [{ name: 'robots', content: 'noindex, nofollow' }],
    },
  },

  runtimeConfig: {
    public: {
      // openrouteservice key, from NUXT_PUBLIC_ORS_API_KEY. Public: it is built into the page, so
      // anyone can read it there (see AGENTS.md). Empty: the app runs on the demo times.
      orsApiKey: '',
    },
  },

  typescript: {
    tsConfig: { compilerOptions: { noUnusedLocals: true, noUnusedParameters: true } },
    nodeTsConfig: { include: ['../scripts/**/*'] },
  },

  vite: {
    server: {
      // Vite 8 forwards the browser console to the terminal. Errors only: per-frame warnings once
      // filled the dev server log with 5 GB.
      forwardConsole: { logLevels: ['error'] },
    },
  },
})
