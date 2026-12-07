import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

// Served from GitHub Pages at /flashcards/
export default defineConfig({
  base: '/flashcards/',
  plugins: [
    react(),
    VitePWA({
      // A new version waits until the user taps "Päivitä", so it never
      // reloads the page in the middle of a study session.
      registerType: 'prompt',
      injectRegister: false,
      includeAssets: ['favicon.ico', 'favicon.svg', 'apple-touch-icon-180x180.png'],
      manifest: {
        name: 'Flashcards',
        short_name: 'Flashcards',
        description: 'Sanakortit välilyönnin toistolla',
        lang: 'fi',
        theme_color: '#111827',
        background_color: '#111827',
        display: 'standalone',
        // Android: the installed app appears in the share sheet, and shared
        // text opens the sentence miner (App reads ?text=)
        share_target: {
          action: '/flashcards/',
          method: 'GET',
          params: { title: 'title', text: 'text', url: 'url' },
        },
        icons: [
          { src: 'pwa-64x64.png',   sizes: '64x64',   type: 'image/png' },
          { src: 'pwa-192x192.png', sizes: '192x192', type: 'image/png' },
          { src: 'pwa-512x512.png', sizes: '512x512', type: 'image/png' },
          { src: 'maskable-icon-512x512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        // The app shell only. Supabase calls always go to the network; when it
        // is down, the outbox in localStorage keeps the changes.
        globPatterns: ['**/*.{js,css,html,svg,png,ico}'],
        cleanupOutdatedCaches: true,
      },
    }),
  ],
  test: {
    environment: 'jsdom',
  },
});
