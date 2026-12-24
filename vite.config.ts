import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';
import { fileURLToPath, URL } from 'node:url';

// CSP із SPEC §8. Додаємо лише в production-збірку: dev-сервер Vite використовує
// інлайн-скрипти для HMR, і жорстка CSP його ламає.
// Dropbox: api — вхід і токени, content — файли. Сторінка входу www.dropbox.com відкривається переходом,
// а не запитом, тож у CSP їй не місце.
export const CSP =
  "default-src 'self'; connect-src 'self' https://api.anthropic.com https://api.dropboxapi.com https://content.dropboxapi.com; img-src 'self' blob: data:";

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

const local = (p: string) => fileURLToPath(new URL(p, import.meta.url));

export default defineConfig(({ mode }) => ({
  base: '/health-app/',
  resolve: {
    alias: {
      // Лише для e2e: збірка з вигаданим App key, поки в src/config/dropbox.ts він порожній.
      ...(mode === 'dropbox-e2e' ? { '@/config/dropbox': local('./tests/e2e/dropbox-config.ts') } : {}),
      '@': local('./src'),
    },
  },
  // Цільові браузери зі SPEC §8: iOS Safari 16.4+, Chrome Android 110+.
  build: { target: ['safari16.4', 'chrome110'], chunkSizeWarningLimit: 1500, minify: 'terser', terserOptions: { compress: { passes: 2 } } },
  plugins: [
    stripDictionarySources(),
    react(),
    cspPlugin(),
    VitePWA({
      strategies: 'injectManifest',
      srcDir: 'src',
      filename: 'sw.ts',
      injectRegister: false,
      manifestFilename: 'manifest.webmanifest',
      injectManifest: {
        // json — словник ліків, що вантажиться окремо від бандла (src/data/medications.ts).
        globPatterns: ['**/*.{js,mjs,css,html,png,svg,ico,json}'],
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
}));

/**
 * У словнику `units[].source` — посилання на джерела коефіцієнтів для людей, які перевіряють дані.
 * Застосунку вони не потрібні, тож у бандл (SPEC §8, ліміт 420 КБ) їх не беремо; у репозиторії лишаються.
 */
function stripDictionarySources(): Plugin {
  return {
    name: 'strip-dictionary-sources',
    enforce: 'pre',
    transform(code, id) {
      if (!id.endsWith('/src/data/biomarkers.json')) return null;
      const data = JSON.parse(code) as { units?: { source?: string }[] }[];
      for (const b of data) for (const u of b.units ?? []) delete u.source;
      return { code: JSON.stringify(data), map: null };
    },
  };
}
