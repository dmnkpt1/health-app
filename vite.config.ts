import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';
import { fileURLToPath, URL } from 'node:url';

// CSP із SPEC §8. Додаємо лише в production-збірку: dev-сервер Vite використовує
// інлайн-скрипти для HMR, і жорстка CSP його ламає.
export const CSP =
  "default-src 'self'; connect-src 'self' https://api.anthropic.com; img-src 'self' blob: data:";

function cspPlugin(): Plugin {
  return {
    name: 'fhv-csp',
    apply: 'build',
    transformIndexHtml(html) {
      return html.replace(
        '<meta charset="UTF-8" />',
        `<meta charset="UTF-8" />\n    <meta http-equiv="Content-Security-Policy" content="${CSP}" />`,
      );
    },
  };
}

export default defineConfig({
  base: '/health-app/',
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
  // Цільові браузери зі SPEC §8: iOS Safari 16.4+, Chrome Android 110+.
  build: { target: ['safari16.4', 'chrome110'], chunkSizeWarningLimit: 1500 },
  plugins: [
    react(),
    cspPlugin(),
    VitePWA({
      strategies: 'injectManifest',
      srcDir: 'src',
      filename: 'sw.ts',
      injectRegister: false,
      manifestFilename: 'manifest.webmanifest',
      injectManifest: {
        globPatterns: ['**/*.{js,mjs,css,html,png,svg,ico}'],
        maximumFileSizeToCacheInBytes: 6 * 1024 * 1024,
      },
      manifest: {
        name: 'Медкартка',
        short_name: 'Медкартка',
        description: 'Медичні документи родини — лише на вашому телефоні',
        lang: 'uk',
        dir: 'ltr',
        start_url: './',
        scope: './',
        display: 'standalone',
        orientation: 'portrait',
        theme_color: '#0f5f8c',
        background_color: '#ffffff',
        icons: [
          { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
          { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
          { src: 'icons/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
        share_target: {
          action: './share-target',
          method: 'POST',
          enctype: 'multipart/form-data',
          params: {
            title: 'title',
            text: 'text',
            files: [{ name: 'files', accept: ['image/*', 'application/pdf'] }],
          },
        },
      },
    }),
  ],
});
