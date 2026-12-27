import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig(() => {
  let resolvedHmrDisabled = process.env.DISABLE_HMR === 'true';

  return {
    plugins: [
      react(),
      tailwindcss(),
      {
        name: 'aistudio-safe-vite-client-hmr',
        apply: 'serve',
        enforce: 'post',
        configResolved(config) {
          resolvedHmrDisabled =
            process.env.DISABLE_HMR === 'true' || config.server.hmr === false;
        },
        transform(code, id) {
          if (!id.replace(/\\/g, '/').endsWith('/vite/dist/client/client.mjs')) {
            return null;
          }
          let patched = code
            .replace(
              'throw new Error("send was called before connect");',
              'return;'
            )
            .replace(
              'throw new Error("invoke was called before connect");',
              'return;'
            );
          if (resolvedHmrDisabled) {
            return patched.replace(
              'transport.connect(createHMRHandler(handleMessage));',
              '/* HMR WebSocket disabled */'
            );
          }
          // Guard fallback HMR WebSocket connection failures so unreachable proxy ports
          // never trigger uncaught promise rejections in the browser.
          return patched
            .replace(
              'console.error(`[vite] failed to connect to websocket (${e}). `);\n          throw e;',
              'console.debug(`[vite] HMR websocket unavailable (${e?.message || e}).`);\n          return;'
            )
            .replace(
              'console.error(`[vite] failed to connect to websocket (${e}). `);throw e;',
              'console.debug(`[vite] HMR websocket unavailable (${e?.message || e}).`);return;'
            );
        },
      },
      VitePWA({
        registerType: 'prompt',
        manifest: false,
        includeAssets: [
          'favicon.ico',
          'favicon-32x32.png',
          'icon.svg',
          'apple-touch-icon.png',
          'pwa-192x192.png',
          'pwa-512x512.png',
          'pwa-maskable-512x512.png',
          'screenshot-wide.png',
          'screenshot-narrow.png',
          'offline.html',
          'manifest.webmanifest',
          'sw-offline-handler.js',
          'sw-phase7-handlers.js',
        ],
        workbox: {
          globPatterns: ['**/*.{js,css,html,ico,png,svg,woff,woff2,webmanifest}'],
          maximumFileSizeToCacheInBytes: 6 * 1024 * 1024,
          cleanupOutdatedCaches: true,
          navigateFallback: '/index.html',
          navigateFallbackDenylist: [
            /^\/api\//,
            /^\/offline\.html$/,
            /^\/@vite\//,
            /^\/@react-refresh/,
            /^\/src\//,
            /^\/node_modules\//,
          ],
          importScripts: ['/sw-offline-handler.js', '/sw-phase7-handlers.js'],
          runtimeCaching: [
            // Security-first: never cache requests with Authorization headers
            {
              urlPattern: ({ request }) => request.headers.has('Authorization'),
              handler: 'NetworkOnly',
            },
            // Security-first: auth and private backend API endpoints are strictly network-only
            {
              urlPattern: ({ url }) => url.pathname.startsWith('/api/'),
              handler: 'NetworkOnly',
            },
            // Firebase Auth, Firestore, and Storage endpoints must bypass HTTP cache
            {
              urlPattern: /^https:\/\/(identitytoolkit|securetoken|firestore|firebasestorage|firebaseinstallations)\.googleapis\.com\/.*/i,
              handler: 'NetworkOnly',
            },
            // Static webfonts: CacheFirst with 1-year expiry
            {
              urlPattern: /^https:\/\/fonts\.googleapis\.com\/.*/i,
              handler: 'CacheFirst',
              options: {
                cacheName: 'google-fonts-cache',
                expiration: {
                  maxEntries: 20,
                  maxAgeSeconds: 60 * 60 * 24 * 365,
                },
                cacheableResponse: {
                  statuses: [0, 200],
                },
              },
            },
            {
              urlPattern: /^https:\/\/fonts\.gstatic\.com\/.*/i,
              handler: 'CacheFirst',
              options: {
                cacheName: 'gstatic-fonts-cache',
                expiration: {
                  maxEntries: 20,
                  maxAgeSeconds: 60 * 60 * 24 * 365,
                },
                cacheableResponse: {
                  statuses: [0, 200],
                },
              },
            },
            // Public/rarely changing JSON/manifest metadata: StaleWhileRevalidate
            {
              urlPattern: ({ sameOrigin, url }) =>
                sameOrigin && /\.(?:json|webmanifest)$/i.test(url.pathname),
              handler: 'StaleWhileRevalidate',
              options: {
                cacheName: 'public-metadata-cache',
                expiration: {
                  maxEntries: 20,
                  maxAgeSeconds: 60 * 60 * 24 * 7,
                },
                cacheableResponse: {
                  statuses: [200],
                },
              },
            },
            // Static images and brand assets: CacheFirst with 30-day expiry
            {
              urlPattern: ({ request, url }) =>
                request.destination === 'image' &&
                (url.origin === self.location.origin ||
                  url.hostname === 'images.unsplash.com'),
              handler: 'CacheFirst',
              options: {
                cacheName: 'images-cache',
                expiration: {
                  maxEntries: 60,
                  maxAgeSeconds: 60 * 60 * 24 * 30,
                },
                cacheableResponse: {
                  statuses: [0, 200],
                },
              },
            },
          ],
        },
        devOptions: {
          enabled: false,
          navigateFallback: '/index.html',
        },
      }),
    ],
    resolve: {
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
      dedupe: ['react', 'react-dom', 'react/jsx-runtime', 'react/jsx-dev-runtime'],
    },
    optimizeDeps: {
      include: [
        'react',
        'react-dom',
        'react-dom/client',
        'react/jsx-runtime',
        'react/jsx-dev-runtime',
        'motion/react',
        'lucide-react',
        'recharts',
        'canvas-confetti',
        'exceljs',
        'firebase/app',
        'firebase/auth',
        'firebase/firestore',
        'firebase/storage',
        'html2canvas-pro',
        'jspdf',
        'jspdf-autotable',
        'jszip',
        'qrcode',
      ],
    },
    build: {
      rollupOptions: {
        output: {
          manualChunks: {
            'vendor-react': ['react', 'react-dom'],
            'vendor-firebase': ['firebase/app', 'firebase/auth', 'firebase/firestore', 'firebase/storage'],
            'vendor-charts': ['recharts'],
            'vendor-icons': ['lucide-react'],
            'vendor-export-pdf': ['jspdf', 'html2canvas'],
            'vendor-export-excel': ['exceljs'],
          },
        },
      },
    },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
