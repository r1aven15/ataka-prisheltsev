import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { VitePWA } from 'vite-plugin-pwa';
import pkg from './package.json' with { type: 'json' };

export default defineConfig({
  base: './',
  define: { __APP_VERSION__: JSON.stringify(pkg.version) },
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['icon.svg', 'icon-192.png', 'icon-512.png'],
      manifest: {
        name: 'АТАКА ПРИШЕЛЬЦЕВ',
        short_name: 'Атака',
        description: 'Тактическая стратегия вторжения: глобус, база, перехват НЛО и пошаговые бои.',
        lang: 'ru',
        theme_color: '#05070a',
        background_color: '#05070a',
        display: 'fullscreen',
        orientation: 'landscape',
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' }
        ]
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,json,woff2}'],
        maximumFileSizeToCacheInBytes: 8 * 1024 * 1024
      }
    })
  ],
  server: { host: '0.0.0.0', port: 12000, allowedHosts: true },
  preview: { host: '0.0.0.0', port: 12001, allowedHosts: true },
  build: { target: 'es2020', chunkSizeWarningLimit: 1600 },
  test: {
    environment: 'node',
    include: ['tests/unit/**/*.test.ts'],
    reporters: 'default'
  }
});
