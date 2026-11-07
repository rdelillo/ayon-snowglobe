import { defineConfig } from 'vite'

// AYON serves the addon from /addons/village/<version>/frontend/, so asset paths must be relative.
export default defineConfig({ base: './' })
