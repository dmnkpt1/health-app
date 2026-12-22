// SPEC §8: розмір JS-бандла (gzip) < 400 КБ без pdf.js worker. Запуск після `npm run build`.
import { readdirSync, readFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';

const LIMIT = 400 * 1024;
const dir = 'dist/assets';
let total = 0;
let data = 0;
for (const f of readdirSync(dir)) {
  // Дані (.json, напр. словник ліків) вантажаться окремо, коли потрібні; показуємо їх окремим рядком.
  if (f.endsWith('.json')) data += gzipSync(readFileSync(`${dir}/${f}`)).length;
  if (!/\.m?js$/.test(f) || f.startsWith('pdf.worker')) continue;
  total += gzipSync(readFileSync(`${dir}/${f}`)).length;
}
const kb = (total / 1024).toFixed(1);
if (total > LIMIT) {
  console.error(`✗ JS gzip ${kb} КБ > 400 КБ`);
  process.exit(1);
}
console.log(`✓ JS gzip ${kb} КБ (ліміт 400 КБ, без pdf.js worker)`);
if (data) console.log(`  дані окремими файлами (json, вантажаться за потреби): ${(data / 1024).toFixed(1)} КБ gzip`);
