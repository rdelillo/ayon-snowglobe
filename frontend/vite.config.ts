import { defineConfig } from 'vite'

// AYON serves the addon from /addons/snowglobe/<version>/frontend/, so asset paths must be relative.
// The 3D models are an asset too: the tests read them whole, to check the file.
export default defineConfig({ base: './', assetsInclude: ['**/*.glb'] })
