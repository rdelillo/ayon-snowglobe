import { defineConfig } from 'vite'

// AYON serves the addon from /addons/village/<version>/frontend/, so asset paths must be relative.
// The pictures are small: inlined in the script, they cost the server no request of their own.
export default defineConfig({ base: './', build: { assetsInlineLimit: 100_000 } })
