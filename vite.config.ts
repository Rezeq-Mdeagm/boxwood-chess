import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'

export default defineConfig({
  plugins: [
    react(),
    VitePWA({
      // The app registers it by itself, once the first screen is up. See src/offline.ts.
      injectRegister: null,
      registerType: 'prompt',
      filename: 'sw.js',
      manifest: {
        id: '/',
        name: 'Boxwood chess',
        short_name: 'Boxwood',
        description: 'Play the computer, play people, and solve puzzles.',
        lang: 'en',
        start_url: '/',
        scope: '/',
        display: 'standalone',
        background_color: '#1d4030',
        theme_color: '#1d4030',
        categories: ['games'],
        icons: [
          { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: '/icons/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
        shortcuts: [
          { name: 'Play the computer', url: '/computer', icons: [{ src: '/icons/icon-192.png', sizes: '192x192' }] },
          { name: "Today's puzzle", url: '/puzzles/daily', icons: [{ src: '/icons/icon-192.png', sizes: '192x192' }] },
          { name: 'Play people', url: '/people', icons: [{ src: '/icons/icon-192.png', sizes: '192x192' }] },
          { name: 'Friends', url: '/friends', icons: [{ src: '/icons/icon-192.png', sizes: '192x192' }] },
          { name: 'Face to face', url: '/face-to-face', icons: [{ src: '/icons/icon-192.png', sizes: '192x192' }] },
        ],
      },
      workbox: {
        // Saved on the first visit: the whole app, its pictures, the engine and every ready-made piece.
        globPatterns: [
          'index.html',
          'assets/**/*.{js,css,woff2}',
          'engine/*.{js,wasm}',
          'pieces/**/*-256.webp',
          'pieces/wood/*-512.webp',
          'textures/*.webp',
          'menu/*.webp',
          'faces/*.webp',
          'openings.json',
          'icons/{favicon-48,icon-192}.png',
        ],
        maximumFileSizeToCacheInBytes: 4_000_000,
        cleanupOutdatedCaches: true,
        navigateFallback: '/index.html',
        // Addresses with a dot are files, not screens.
        navigateFallbackDenylist: [/\/[^/]+\.[^/]+$/],
        runtimeCaching: [
          {
            urlPattern: ({ url, sameOrigin }) => sameOrigin && url.pathname.startsWith('/puzzle-files/'),
            handler: 'CacheFirst',
            options: { cacheName: 'boxwood-puzzles' },
          },
          {
            urlPattern: ({ url, sameOrigin }) => sameOrigin && /^\/(pieces|models)\//.test(url.pathname),
            handler: 'CacheFirst',
            options: { cacheName: 'boxwood-pieces', expiration: { maxEntries: 120 } },
          },
        ],
      },
    }),
  ],
  build: { target: 'es2022', cssMinify: true, chunkSizeWarningLimit: 900 },
})
