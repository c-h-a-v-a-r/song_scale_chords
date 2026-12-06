import fs from 'node:fs';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import basicSsl from '@vitejs/plugin-basic-ssl';
import { VitePWA } from 'vite-plugin-pwa';

function normalizeBasePath(raw?: string): string {
  if (!raw || raw === '/') return '/';
  const withLeading = raw.startsWith('/') ? raw : `/${raw}`;
  return withLeading.endsWith('/') ? withLeading : `${withLeading}/`;
}

const basePath = normalizeBasePath(process.env.VITE_BASE_PATH);
const enableHttps = process.env.VITE_HTTPS === 'true';
const customCertPath = process.env.VITE_SSL_CERT;
const customKeyPath = process.env.VITE_SSL_KEY;
const hasCustomCert =
  Boolean(customCertPath && customKeyPath && fs.existsSync(customCertPath) && fs.existsSync(customKeyPath));

const customHttpsConfig = hasCustomCert
  ? {
      cert: fs.readFileSync(customCertPath!),
      key: fs.readFileSync(customKeyPath!),
    }
  : undefined;

export default defineConfig({
  base: basePath,
  plugins: [
    react(),
    tailwindcss(),
    ...(enableHttps && !hasCustomCert ? [basicSsl()] : []),
    VitePWA({
      registerType: 'autoUpdate',
      injectRegister: 'auto',
      includeAssets: [
        'icons/apple-touch-icon.png',
        'icons/icon-192.png',
        'icons/icon-512.png',
        'worklets/frame-collector-processor.js',
      ],
      manifest: {
        name: 'Live Chord & Scale Detector',
        short_name: 'Chord & Scale',
        description:
          'Real-time client-side musical chord and key detector running locally in your browser.',
        start_url: basePath,
        scope: basePath,
        display: 'standalone',
        orientation: 'any',
        background_color: '#09090b',
        theme_color: '#09090b',
        icons: [
          {
            src: `${basePath}icons/icon-192.png`,
            sizes: '192x192',
            type: 'image/png',
            purpose: 'any',
          },
          {
            src: `${basePath}icons/icon-512.png`,
            sizes: '512x512',
            type: 'image/png',
            purpose: 'any',
          },
          {
            src: `${basePath}icons/icon-512.png`,
            sizes: '512x512',
            type: 'image/png',
            purpose: 'maskable',
          },
        ],
      },
      workbox: {
        maximumFileSizeToCacheInBytes: 6 * 1024 * 1024,
        globPatterns: ['**/*.{js,css,html,png,svg,wasm,json}'],
        cleanupOutdatedCaches: true,
        clientsClaim: true,
        skipWaiting: true,
      },
    }),
  ],
  worker: {
    format: 'es',
  },
  optimizeDeps: {
    exclude: ['essentia.js'],
  },
  server: {
    host: true,
    port: 5173,
    ...(customHttpsConfig ? { https: customHttpsConfig } : {}),
  },
  preview: {
    host: true,
    port: 5173,
    ...(customHttpsConfig ? { https: customHttpsConfig } : {}),
  },
});
