import { describe, expect, it } from 'vitest';
import { BIOMARKERS, getBiomarker } from '@/data/biomarkers';
import { matchName, matchMeasurements } from '@/extract/matching';

describe('словник: biomarkers-extra (сесія 4)', () => {
  it('містить нові записи з усіх груп', () => {
    for (const code of ['CORTISOL', 'PROLACTIN', 'AMH', 'PTH', 'CALCITONIN', 'TROPONIN_I', 'NT_PROBNP', 'APOB', 'LPA', 'CYSTATIN_C', 'PSA_TOTAL', 'CA125', 'HBSAG', 'HPYLORI_AG_STOOL']) {
      expect(getBiomarker(code), code).toBeDefined();
    }
    expect(BIOMARKERS.length).toBeGreaterThanOrEqual(198);
  });

  it('нові показники знаходяться за назвою з бланка', () => {
    expect(matchName('Кортизол').code).toBe('CORTISOL');
    expect(matchName('Пролактин').code).toBe('PROLACTIN');
    expect(matchName('NT-proBNP').code).toBe('NT_PROBNP');
    expect(matchName('Аполіпопротеїн B').code).toBe('APOB');
  });

  it('старі показники не «перехоплені» новими синонімами', () => {
    expect(matchName('Феритин').code).toBe('FERRITIN');
    expect(matchName('ТТГ').code).toBe('TSH');
    expect(matchName('Холестерин загальний').code).toBe('CHOL_TOTAL');
  });
});

describe('параметри УЗД: без нечіткого збігу (ultrasound-params.md, знахідка 4)', () => {
  it('точний збіг для imaging працює', () => {
    expect(matchName("Права частка, об'єм").code).toBe('THYROID_VOL_R');
    expect(matchName("Ліва частка, об'єм").code).toBe('THYROID_VOL_L');
  });

  it('назва за 1–2 літери від параметра УЗД не зіставляється автоматично', () => {
    // «Правая доля обём» — одна літера від «Правая доля объём»; раніше це був би THYROID_VOL_R.
    expect(matchName('Правая доля обём')).toEqual({});
    // «Лава частка, об'єм» однаково далеко від правої і лівої частки — тим більше не вгадуємо.
    expect(matchName("Лава частка, об'єм")).toEqual({});
  });

  it('нечіткий збіг для аналізів крові лишився', () => {
    const r = matchName('Феритинн');
    expect(r).toMatchObject({ code: 'FERRITIN', via: 'fuzzy' });
  });

  it('незіставлений параметр УЗД лишається без коду — користувач обирає сам', () => {
    const [m] = matchMeasurements([{ rawName: 'Правая доля обём', value: 6.1, unit: 'см3', confidence: 'high' }]);
    expect(m!.biomarkerCode).toBeUndefined();
  });
});
