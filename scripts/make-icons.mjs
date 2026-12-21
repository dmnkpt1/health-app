// Генерує PNG-іконки PWA з SVG через Playwright (Chromium), без мережі.
// Запуск: npm run icons
import { chromium } from '@playwright/test';
import { mkdirSync } from 'node:fs';

const OUT = 'public/icons';
mkdirSync(OUT, { recursive: true });

// Папка з медичним хрестом. `inset` — частка відступу (для maskable безпечна зона 80%).
function svg(size, { rounded, inset }) {
  const r = rounded ? size * 0.2 : 0;
  const s = size * (1 - inset * 2);
  const o = size * inset;
  const u = s / 100;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">
    <rect width="${size}" height="${size}" rx="${r}" fill="#0f5f8c"/>
    <g transform="translate(${o} ${o}) scale(${u})">
      <path d="M14 28 h24 l7 8 h41 a4 4 0 0 1 4 4 v40 a4 4 0 0 1 -4 4 h-72 a4 4 0 0 1 -4 -4 v-48 a4 4 0 0 1 4 -4 z" fill="#ffffff"/>
      <rect x="44" y="44" width="12" height="32" rx="2" fill="#c62828"/>
      <rect x="34" y="54" width="32" height="12" rx="2" fill="#c62828"/>
    </g>
  </svg>`;
}

const targets = [
  { file: 'icon-192.png', size: 192, rounded: true, inset: 0.08 },
  { file: 'icon-512.png', size: 512, rounded: true, inset: 0.08 },
  { file: 'icon-maskable-512.png', size: 512, rounded: false, inset: 0.16 },
  { file: 'apple-touch-icon.png', size: 180, rounded: false, inset: 0.1 },
];

const browser = await chromium.launch();
const page = await browser.newPage();
for (const t of targets) {
  await page.setViewportSize({ width: t.size, height: t.size });
  await page.setContent(`<html><body style="margin:0;background:transparent">${svg(t.size, t)}</body></html>`);
  await page.locator('svg').screenshot({ path: `${OUT}/${t.file}`, omitBackground: true });
  console.log('✓', t.file);
}
await browser.close();
