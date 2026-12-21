// Генерує ВИГАДАНІ бланки для тестів (жодних реальних даних).
// Запуск: npm run fixtures
import { chromium } from '@playwright/test';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';

const OUT = 'tests/fixtures/files';
mkdirSync(OUT, { recursive: true });

function labHtml({ title, lab, rows, page, width, height, color }) {
  const tr = rows.map(([n, v, u, r]) => `<tr><td>${n}</td><td><b>${v}</b></td><td>${u}</td><td>${r}</td></tr>`).join('');
  return `<html><body style="margin:0;width:${width}px;height:${height}px;font-family:Arial;background:#fff">
  <div style="padding:40px">
    <div style="border-bottom:6px solid ${color};padding-bottom:10px">
      <div style="font-size:28px;font-weight:bold">${lab}</div>
      <div style="font-size:18px;color:#555">ВИГАДАНИЙ БЛАНК ДЛЯ ТЕСТІВ · сторінка ${page}</div>
    </div>
    <p style="font-size:20px">Пацієнт: Тестова Пацієнтка · Дата: 03.05.2026</p>
    <h1 style="font-size:30px">${title}</h1>
    <table style="font-size:22px;border-collapse:collapse;width:100%" border="1" cellpadding="8">
      <tr><th>Показник</th><th>Результат</th><th>Од.</th><th>Норма</th></tr>${tr}
    </table>
  </div></body></html>`;
}

const LAB = 'Лабораторія «Тест-Лаб» (вигадана)';
const pages = [
  { file: 'page-1.jpg', width: 800, height: 1100, color: '#c62828', title: 'Загальний аналіз крові', rows: [['Гемоглобін', '128', 'г/л', '120–140'], ['Еритроцити', '4,3', '10¹²/л', '3,8–5,1']] },
  { file: 'page-2.jpg', width: 900, height: 1100, color: '#2e7d32', title: 'Гормони щитовидної залози', rows: [['ТТГ', '2,1', 'мМО/л', '0,4–4,0'], ['Т4 вільний', '14,2', 'пмоль/л', '10–22']] },
  { file: 'page-3.jpg', width: 1000, height: 1100, color: '#1565c0', title: 'Феритин', rows: [['Феритин', '12', 'нг/мл', '13–150']] },
  { file: 'large.jpg', width: 3000, height: 2000, color: '#6a1b9a', title: 'Велике фото', rows: [['Глюкоза', '5,1', 'ммоль/л', '3,9–5,8']] },
];

const browser = await chromium.launch();
const page = await browser.newPage();
for (const p of pages) {
  await page.setViewportSize({ width: p.width, height: p.height });
  await page.setContent(labHtml({ ...p, lab: LAB, page: p.file }));
  await page.screenshot({ path: `${OUT}/${p.file}`, type: 'jpeg', quality: 85 });
  console.log('✓', p.file);
}

// PDF на 2 сторінки
await page.setContent(
  labHtml({ ...pages[1], lab: LAB, page: 1, title: 'УЗД щитовидної залози', rows: [['Обʼєм правої частки', '6,1', 'см³', '—'], ['Обʼєм лівої частки', '5,4', 'см³', '—']] }) +
    '<div style="page-break-before:always"></div>' +
    labHtml({ ...pages[1], lab: LAB, page: 2, title: 'Висновок', rows: [['Вузлові утворення', 'не виявлено', '', '']] }),
);
await page.pdf({ path: `${OUT}/thyroid.pdf`, format: 'A4' });
console.log('✓ thyroid.pdf');
await browser.close();

// JPEG з EXIF: Orientation = 6 (повернути на 90°) і GPS-тегом — перевіряємо,
// що застосунок повертає фото і видаляє EXIF.
writeFileSync(`${OUT}/exif-rotated.jpg`, withExif(readFileSync(`${OUT}/page-1.jpg`)));
console.log('✓ exif-rotated.jpg');

function withExif(jpeg) {
  const tiff = Buffer.alloc(8 + 2 + 12 * 2 + 4 + 2 + 12 + 4);
  let o = 0;
  tiff.write('MM', o); o += 2;
  tiff.writeUInt16BE(42, o); o += 2;
  tiff.writeUInt32BE(8, o); o += 4;
  tiff.writeUInt16BE(2, o); o += 2; // IFD0: 2 записи
  tiff.writeUInt16BE(0x0112, o); tiff.writeUInt16BE(3, o + 2); tiff.writeUInt32BE(1, o + 4); tiff.writeUInt16BE(6, o + 8); o += 12;
  const gpsOffset = 8 + 2 + 24 + 4;
  tiff.writeUInt16BE(0x8825, o); tiff.writeUInt16BE(4, o + 2); tiff.writeUInt32BE(1, o + 4); tiff.writeUInt32BE(gpsOffset, o + 8); o += 12;
  tiff.writeUInt32BE(0, o); o += 4;
  tiff.writeUInt16BE(1, o); o += 2; // GPS IFD: GPSLatitudeRef = 'N'
  tiff.writeUInt16BE(0x0001, o); tiff.writeUInt16BE(2, o + 2); tiff.writeUInt32BE(2, o + 4); tiff.write('N\0', o + 8); o += 12;
  tiff.writeUInt32BE(0, o);
  const payload = Buffer.concat([Buffer.from('Exif\0\0', 'binary'), tiff]);
  const app1 = Buffer.alloc(4);
  app1.writeUInt16BE(0xffe1, 0);
  app1.writeUInt16BE(payload.length + 2, 2);
  return Buffer.concat([jpeg.subarray(0, 2), app1, payload, jpeg.subarray(2)]);
}
