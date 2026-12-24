import { describe, expect, it } from 'vitest';
import { deviceKind } from '@/pwa/device';
import { backupFileForShare } from '@/lib/share';

const UA = {
  iphone: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1',
  iphoneChrome: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/140.0.0.0 Mobile/15E148 Safari/604.1',
  macSafari: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Safari/605.1.15',
  android: 'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36',
  windows: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36',
  linux: 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36',
};

describe('deviceKind', () => {
  it.each([
    ['iPhone', UA.iphone, 5, true, 'ios'],
    ['iPad (представляється як Mac)', UA.macSafari, 5, true, 'ios'],
    ['iPad з мишею чи трекпадом', UA.macSafari, 5, false, 'ios'],
    ['Android-телефон', UA.android, 5, true, 'android'],
    ['Android-планшет у режимі «Версія для компʼютера»', UA.linux, 5, true, 'android'],
    ['Mac', UA.macSafari, 0, false, 'desktop'],
    ['Windows', UA.windows, 0, false, 'desktop'],
    ['Windows із сенсорним екраном', UA.windows, 10, false, 'desktop'],
    ['Linux-ноутбук із сенсорним екраном', UA.linux, 10, false, 'desktop'],
  ] as const)('%s', (_, ua, maxTouchPoints, coarsePointer, kind) => {
    expect(deviceKind({ ua, maxTouchPoints, coarsePointer })).toBe(kind);
  });
});

describe('backupFileForShare', () => {
  const bytes = new Uint8Array([0x46, 0x48, 0x56, 0x31]);
  it('Safari і Chrome на iPhone — .fhv як є', () => {
    for (const ua of [UA.iphone, UA.iphoneChrome, UA.macSafari]) {
      expect(backupFileForShare(bytes, 'medkartka-2026-12-24.fhv', ua)).toMatchObject({ name: 'medkartka-2026-12-24.fhv', type: 'application/octet-stream' });
    }
  });
  it('Chromium пропускає лише відомі розширення — додаємо .txt, вміст той самий', async () => {
    for (const ua of [UA.android, UA.windows]) {
      const f = backupFileForShare(bytes, 'medkartka-2026-12-24.fhv', ua);
      expect(f).toMatchObject({ name: 'medkartka-2026-12-24.fhv.txt', type: 'text/plain' });
      expect(new Uint8Array(await f.arrayBuffer())).toEqual(bytes);
    }
  });
});
