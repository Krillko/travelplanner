export default defineAppConfig({
  ui: {
    colors: {
      // Not Nuxt UI's default green: the canvas uses orange for the selection, and red/orange next
      // to green is what red–green colour weakness can't tell apart (see AGENTS.md).
      primary: 'blue',
      neutral: 'slate',
    },
  },
})
