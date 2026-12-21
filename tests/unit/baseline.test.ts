import { describe, expect, it } from 'vitest';
import { baselineFor, checkUnusual, corridor, median } from '@/domain/baseline';
import { dateToT, type Point } from '@/domain/series';

let n = 0;
const pt = (date: string, y: number | undefined, flag: Point['flag'] = 'N', value: number | string = y ?? 'негативно'): Point => ({
  id: `p${n++}`,
  date,
  t: dateToT(date),
  value,
  y,
  flag,
});

describe('baseline — граничні випадки (SPEC ✅)', () => {
  it('0, 1 і 2 значення — коридору немає', () => {
    expect(baselineFor([])).toBeUndefined();
    expect(baselineFor([pt('2025-01-01', 10)])).toBeUndefined();
    expect(baselineFor([pt('2025-01-01', 10), pt('2025-06-01', 12)])).toBeUndefined();
    expect(checkUnusual([pt('2025-01-01', 10), pt('2025-06-01', 50)])).toEqual({ unusual: false });
  });

  it('однакові значення: MAD = 0 → коридор ± 5% медіани', () => {
    const b = corridor([20, 20, 20]);
    expect(b).toMatchObject({ median: 20, n: 3 });
    expect(b!.low).toBeCloseTo(19);
    expect(b!.high).toBeCloseTo(21);
  });

  it('однакові нулі не ламають розрахунок (коридор нульової ширини)', () => {
    expect(corridor([0, 0, 0])).toMatchObject({ median: 0, low: 0, high: 0 });
  });

  it('текстові значення пропускаються', () => {
    const pts = [pt('2025-01-01', undefined, 'N', 'негативно'), pt('2025-02-01', 10), pt('2025-03-01', undefined, 'N', 'сліди'), pt('2025-04-01', 11)];
    expect(baselineFor(pts)).toBeUndefined(); // лише 2 числові
    expect(baselineFor([...pts, pt('2025-05-01', 12)])).toMatchObject({ median: 11, n: 3 });
  });

  it('медіана ± 2 × 1,4826 × MAD, якщо це ширше за 5%', () => {
    // медіана 10, відхилення 2,1,0,1,2 → MAD 1 → напівширина 2,9652
    const b = corridor([8, 9, 10, 11, 12]);
    expect(b!.median).toBe(10);
    expect(b!.high - 10).toBeCloseTo(2 * 1.4826);
    expect(median([1, 2, 3, 4])).toBe(2.5);
  });

  it('до 6 останніх значень і лише за 3 роки', () => {
    const old = [pt('2015-01-01', 100), pt('2015-02-01', 100), pt('2015-03-01', 100)];
    expect(baselineFor([...old, pt('2025-01-01', 10)])).toBeUndefined(); // старі значення поза 3 роками
    const many = [1, 2, 3, 50, 50, 50, 50, 50, 50].map((v, i) => pt(`2024-0${i + 1}-01`, v));
    expect(baselineFor(many)).toMatchObject({ median: 50, n: 6 });
  });
});

describe('«Незвично для вас»', () => {
  const history = [pt('2024-01-10', 20), pt('2024-06-10', 21), pt('2025-01-10', 19)];

  it('поза коридором, але в нормі бланка → позначка', () => {
    const r = checkUnusual([...history, pt('2025-06-10', 30, 'N')]);
    expect(r.unusual).toBe(true);
    expect(r.baseline).toMatchObject({ median: 20 });
  });

  it('у коридорі → без позначки', () => {
    expect(checkUnusual([...history, pt('2025-06-10', 20.5, 'N')]).unusual).toBe(false);
  });

  it('поза нормою бланка → не «незвично», бо вже є сильніша позначка', () => {
    expect(checkUnusual([...history, pt('2025-06-10', 30, 'H')]).unusual).toBe(false);
  });

  it('останнє значення текстове → без позначки', () => {
    expect(checkUnusual([...history, pt('2025-06-10', undefined, 'N', 'негативно')]).unusual).toBe(false);
  });

  it('останнє значення не входить у власний коридор', () => {
    const r = checkUnusual([...history, pt('2025-06-10', 30, 'N')]);
    expect(r.baseline!.n).toBe(3);
  });
});

describe('corridor lower bound', () => {
  it('never goes below 0 for non-negative values', () => {
    const b = corridor([15, 9, 24, 41])!;
    expect(b.low).toBe(0);
    expect(b.high).toBeGreaterThan(41);
  });
  it('may be negative when the values themselves can be negative', () => {
    expect(corridor([-2, 1, 3, -4])!.low).toBeLessThan(0);
  });
});

