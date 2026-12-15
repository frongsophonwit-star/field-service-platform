import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import {defineConfig} from 'vite';
import {VitePWA} from 'vite-plugin-pwa';

export default defineConfig(() => {
  const BUILD_VERSION = String(Date.now());
  const vendorContractsPath = path.resolve(__dirname, '.vendor-packages/contracts/src');
  const vendorOfflineSyncPath = path.resolve(__dirname, '.vendor-packages/offline-sync/src');
  const aliases: Record<string, string> = {
    '@': path.resolve(__dirname, '.'),
    '@field-service/contracts/technician-os-phase52': path.join(
      vendorContractsPath,
      'technician-os-phase52.ts'
    ),
    '@field-service/contracts/offline-sync-engine': path.join(
      vendorContractsPath,
      'offline-sync-engine.ts'
    ),
    '@field-service/contracts/meter-ocr': path.join(
      vendorContractsPath,
      'meter-ocr.ts'
    ),
    '@field-service/contracts': path.join(vendorContractsPath, 'index.ts'),
    '@field-service/offline-sync': path.join(vendorOfflineSyncPath, 'index.ts'),
  };
  return {
    define: {
      __APP_BUILD_VERSION__: JSON.stringify(BUILD_VERSION),
    },
    plugins: [
      react(),
      tailwindcss(),
      // Workaround for Vite 8 + vite-plugin-pwa when HMR is disabled or WS is not yet open:
      // register the dev SW directly without calling import.meta.hot.send().
      {
        name: 'fix-vite8-pwa-dev-sw',
        apply: 'serve' as const,
        enforce: 'pre' as const,
        resolveId(id: string) {
          if (id === '/@vite-plugin-pwa/pwa-entry-point-loaded') {
            return '\0/@vite-plugin-pwa/pwa-entry-point-loaded';
          }
          return undefined;
        },
        load(id: string) {
          if (id === '\0/@vite-plugin-pwa/pwa-entry-point-loaded') {
            return `export default function registerDevSW() {
  if (typeof window === 'undefined' || !('serviceWorker' in navigator)) return;
  const register = () => {
    navigator.serviceWorker
      .register('/dev-sw.js?dev-sw', { scope: '/', type: 'module' })
      .catch(() => {});
  };
  if (document.readyState === 'complete') {
    register();
  } else {
    window.addEventListener('load', register, { once: true });
  }
}
`;
          }
          return undefined;
        },
      },
      VitePWA({
        registerType: 'autoUpdate',
        includeAssets: [
          'favicon.svg',
          'favicon.ico',
          'icon.svg',
          'apple-touch-icon.png',
          'pwa-192x192.png',
          'pwa-512x512.png',
          'pwa-maskable-192x192.png',
          'pwa-maskable-512x512.png',
        ],
        manifest: {
          id: '/',
          name: 'TechFlow Staff OS',
          short_name: 'TechFlow Staff',
          description: 'ระบบแจ้งซ่อม ติดตามงานช่าง คลังอะไหล่ สำรองข้อมูลอัตโนมัติบน Google Sheets และแจ้งเตือนบนมือถือแบบเรียลไทม์',
          theme_color: '#09152B',
          background_color: '#09152B',
          display: 'standalone',
          orientation: 'any',
          start_url: '/',
          scope: '/',
          categories: ['productivity', 'utilities', 'business'],
          icons: [
            {
              src: '/pwa-192x192.png',
              sizes: '192x192',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: '/pwa-512x512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: '/pwa-maskable-192x192.png',
              sizes: '192x192',
              type: 'image/png',
              purpose: 'maskable',
            },
            {
              src: '/pwa-maskable-512x512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'maskable',
            },
          ],
        },
        workbox: {
          skipWaiting: true,
          clientsClaim: true,
          cleanupOutdatedCaches: true,
          importScripts: ['/sw-extra.js'],
          globPatterns: ['**/*.{js,css,html,ico,png,svg,woff,woff2}'],
          runtimeCaching: [
            {
              urlPattern: /^https:\/\/fonts\.googleapis\.com\/.*/i,
              handler: 'CacheFirst',
              options: {
                cacheName: 'google-fonts-cache',
                expiration: {
                  maxEntries: 10,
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
                  maxEntries: 10,
                  maxAgeSeconds: 60 * 60 * 24 * 365,
                },
                cacheableResponse: {
                  statuses: [0, 200],
                },
              },
            },
          ],
        },
        devOptions: {
          enabled: true,
          type: 'module',
        },
      }),
      {
        name: 'emit-build-version-json',
        apply: 'build',
        writeBundle(options): void {
          const outDir = options.dir ? path.resolve(options.dir) : path.resolve(__dirname, 'dist');
          fs.mkdirSync(outDir, {recursive: true});
          fs.writeFileSync(
            path.join(outDir, 'version.json'),
            JSON.stringify({version: BUILD_VERSION, builtAt: new Date().toISOString()}),
            'utf8',
          );
        },
      },
      // Copies src/assets into dist/ so root-relative URLs like
      // "/src/assets/images/..." (e.g. generate_image output) still resolve
      // in production builds. Do not remove.
      {
        name: 'copy-unbundled-src-assets',
        apply: 'build',
        closeBundle(error?: Error): void {
          if (error) {
            return;
          }
          const distDir = path.resolve(__dirname, 'dist');
          const srcAssets = path.resolve(__dirname, 'src/assets');
          const distAssets = path.resolve(distDir, 'src/assets');
          if (fs.existsSync(distDir) && fs.existsSync(srcAssets)) {
            fs.cpSync(srcAssets, distAssets, {recursive: true, force: true});
          }
        },
      },
      {
        name: 'exclude-test-modules',
        apply: 'build',
        enforce: 'pre',
        resolveId(id: string) {
          if (/\.test\.(?:ts|tsx)(?:$|\?)/i.test(id)) {
            return '\0excluded-test-module';
          }
          return undefined;
        },
        load(id: string) {
          if (id === '\0excluded-test-module') {
            return 'throw new Error("Test modules are excluded from production builds.");';
          }
          return undefined;
        },
      },
    ],
    resolve: {
      alias: aliases,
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
