/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** openrouteservice API key. Without it the app runs on the hard-coded demo times. */
  readonly VITE_ORS_API_KEY?: string
}

interface ImportMeta {
  readonly env: ImportMetaEnv
}
