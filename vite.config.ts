import { defineConfig } from 'vite';
import preact from '@preact/preset-vite';
import basicSsl from '@vitejs/plugin-basic-ssl';
import { VitePWA } from 'vite-plugin-pwa';

// HTTPS=1 (npm run phone): a self-signed certificate, so a phone on the LAN gets a secure context (Strudel's audio worklets
// need one; plain http://<lan-ip> plays nothing). The phone will warn about the certificate once.

const DAY = 24 * 60 * 60;

export default defineConfig({
  base: './',   // (served from any path: GitHub Pages, a phone on the LAN)
  plugins: [
    preact(),
    ...(process.env.HTTPS ? [basicSsl()] : []),
    // An installable app that works offline. The page itself (JS, the wasm core, CSS, icons) is precached. The sounds
    // Strudel fetches on first use are cached as they're played, so a kit or soundfont heard once plays offline after that.
    // A new version waits for the UPDATE toast (src/main.tsx), so a deploy never reloads the page mid-jam.
    VitePWA({
      registerType: 'prompt',
      injectRegister: false,
      manifest: {
        id: './',
        name: 'flowwave',
        short_name: 'flowwave',
        description: 'The FM-1 flowwave sequencer in a browser, played through Strudel',
        start_url: './',
        scope: './',
        display: 'standalone',
        orientation: 'any',
        background_color: '#14161a',
        theme_color: '#14161a',
        categories: ['music'],
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
          { src: 'icon.svg', sizes: 'any', type: 'image/svg+xml' },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png}'],
        globIgnores: ['phone.html'],
        maximumFileSizeToCacheInBytes: 5 * 1024 * 1024,
        cleanupOutdatedCaches: true,
        runtimeCaching: [
          {
            // sample maps and samples (dough-samples, tidal-drum-machines, Dirt-Samples): they never change at a path
            urlPattern: ({ url }) => url.origin === 'https://raw.githubusercontent.com',
            handler: 'CacheFirst',
            options: {
              cacheName: 'strudel-samples',
              expiration: { maxEntries: 3000, maxAgeSeconds: 365 * DAY },
              cacheableResponse: { statuses: [0, 200] },
            },
          },
          {
            // General MIDI soundfonts (E.Piano, Piano, Strings ...)
            urlPattern: ({ url }) => url.origin === 'https://felixroos.github.io',
            handler: 'CacheFirst',
            options: {
              cacheName: 'strudel-soundfonts',
              expiration: { maxEntries: 200, maxAgeSeconds: 365 * DAY },
              cacheableResponse: { statuses: [0, 200] },
            },
          },
        ],
      },
    }),
  ],
  build: { target: 'es2022', chunkSizeWarningLimit: 4000 },
});
