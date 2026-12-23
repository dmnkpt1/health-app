import { describe, expect, it } from 'vitest';
import { BIOMARKERS } from '@/data/biomarkers';
import { normalizeUnit } from '@/domain/units';
import { matchMeasurements, matchName, overrideKey } from '@/extract/matching';

// Усі пари «відсоток / абсолютна кількість» зі словника — тест сам підхоплює нові.
const PAIRS = BIOMARKERS.filter((b) => b.code.endsWith('_PCT'))
  .map((pct) => [pct, BIOMARKERS.find((b) => b.code === pct.code.replace(/_PCT$/, '_ABS'))] as const)
  .filter((p): p is readonly [(typeof BIOMARKERS)[number], (typeof BIOMARKERS)[number]] => !!p[1]);

/** Латинські коди «XXX%» з aliases відсоткового показника. */
const latinStems = (aliases: string[]) =>
  aliases.map((a) => /^([A-Za-z]{1,6})%$/.exec(a)?.[1]).filter((s): s is string => !!s);

describe('unit-aware matching: *_PCT / *_ABS', () => {
  it('dictionary has the five leukocyte pairs', () => {
    expect(PAIRS.map(([p]) => p.code).sort()).toEqual(['BASO_PCT', 'EOS_PCT', 'LYMPH_PCT', 'MONO_PCT', 'NEUT_PCT']);
  });

  describe.each(PAIRS.map(([p, a]) => [p.code, p, a] as const))('%s', (_code, pct, abs) => {
    // Загальна назва без уточнення: «Нейтрофіли», «Лимфоциты»…
    const generic = pct.aliases.filter((a) => /^[А-ЯІЇЄҐа-яіїєґ]+$/.test(a));

    it('generic name + «%» → *_PCT', () => {
      expect(generic.length).toBeGreaterThan(0);
      for (const name of generic) expect(matchName(name, {}, '%'), name).toEqual({ code: pct.code, via: 'alias' });
    });

    it('generic name + count unit (×10⁹/л and its spellings) → *_ABS', () => {
      for (const unit of ['×10⁹/л', '10^9/L', 'x10*9/l', 'х10⁹/л', '×10³/мкл', 'тис/мкл', 'кл/мкл']) {
        for (const name of generic) expect(matchName(name, {}, unit), `${name} ${unit}`).toEqual({ code: abs.code, via: 'alias' });
      }
    });

    it('generic name without a unit → *_PCT, marked ambiguous', () => {
      for (const name of generic) expect(matchName(name)).toEqual({ code: pct.code, via: 'alias', ambiguous: true });
    });

    it('explicit «абс.» name stays *_ABS with a count unit', () => {
      expect(matchName(abs.names.uk, {}, '×10⁹/л')).toEqual({ code: abs.code, via: 'alias' });
      expect(matchName(abs.names.ru!, {}, '10^9/л')).toEqual({ code: abs.code, via: 'alias' });
    });

    it('short Latin codes: «XXX%» → *_PCT, «XXX#» → *_ABS, regardless of the unit column', () => {
      const stems = latinStems(pct.aliases);
      expect(stems.length).toBeGreaterThan(0);
      for (const s of stems) {
        expect(matchName(`${s}%`), `${s}%`).toEqual({ code: pct.code, via: 'code' });
        expect(matchName(`${s}#`), `${s}#`).toEqual({ code: abs.code, via: 'code' });
        expect(matchName(`${s.toLowerCase()} #`, {}, '×10⁹/л')).toEqual({ code: abs.code, via: 'code' });
        expect(matchName(` ${s} % `, {}, '%')).toEqual({ code: pct.code, via: 'code' });
      }
    });

    it('fuzzy typo + unit picks the right member of the pair', () => {
      const typo = generic.find((g) => g.length > 6)!;
      const misspelt = typo.slice(0, -2) + typo.slice(-1); // одна пропущена літера
      expect(matchName(misspelt, {}, '%')).toEqual({ code: pct.code, via: 'fuzzy' });
      expect(matchName(misspelt, {}, '×10⁹/л')).toEqual({ code: abs.code, via: 'fuzzy' });
    });
  });
});

describe('unit-aware matching: other cases', () => {
  it('«NEUT%» and «NEUT#» no longer merge', () => {
    expect(matchName('NEUT%').code).toBe('NEUT_PCT');
    expect(matchName('NEUT#').code).toBe('NEUT_ABS');
  });
  it('«#» without an *_ABS pair in the dictionary is not guessed (RET#)', () => {
    expect(matchName('RET%')).toEqual({ code: 'RETIC', via: 'code' });
    expect(matchName('RET#')).toEqual({});
  });
  it('a name with a single biomarker ignores the unit', () => {
    expect(matchName('ТТГ', {}, 'мМО/л')).toEqual({ code: 'TSH', via: 'alias' });
    expect(matchName('Феритин', {}, 'нг/мл')).toEqual({ code: 'FERRITIN', via: 'alias' });
    expect(matchName('HbA1c', {}, '%')).toEqual({ code: 'HBA1C', via: 'alias' });
  });
  it('any non-percent unit points to the absolute count; only «%» points to the percentage', () => {
    expect(matchName('Нейтрофіли', {}, 'клітин/мкл')).toEqual({ code: 'NEUT_ABS', via: 'alias' });
    expect(matchName('Нейтрофіли', {}, ' % ')).toEqual({ code: 'NEUT_PCT', via: 'alias' });
  });
  it('matchMeasurements passes the unit and marks an unresolved choice as low confidence', () => {
    const [a, b, c, d] = matchMeasurements([
      { rawName: 'Нейтрофіли', value: 58, unit: '%', confidence: 'high' },
      { rawName: 'Нейтрофіли', value: 3.1, unit: '×10⁹/л', confidence: 'high' },
      { rawName: 'Нейтрофіли', value: 3.1, confidence: 'high' },
      { rawName: 'LYM#', value: 1.9, unit: '10^9/l', confidence: 'high' },
    ]);
    expect(a).toMatchObject({ biomarkerCode: 'NEUT_PCT', confidence: 'high' });
    expect(b).toMatchObject({ biomarkerCode: 'NEUT_ABS', confidence: 'high' });
    expect(c).toMatchObject({ biomarkerCode: 'NEUT_PCT', confidence: 'low' });
    expect(d).toMatchObject({ biomarkerCode: 'LYMPH_ABS', confidence: 'high' });
  });
  it('override keys keep %/# so «XYZ%» and «XYZ#» can be mapped separately', () => {
    expect(overrideKey('Гран%')).toBe('гран %');
    expect(overrideKey('Гран#')).toBe('гран #');
    expect(overrideKey('Мій гормон')).toBe('мій гормон');
    const own = { [overrideKey('Гран%')]: 'NEUT_PCT', [overrideKey('Гран#')]: 'NEUT_ABS' };
    expect(matchName('Гран%', own)).toEqual({ code: 'NEUT_PCT', via: 'override' });
    expect(matchName('Гран#', own)).toEqual({ code: 'NEUT_ABS', via: 'override' });
  });
  it('old-format override keys (without symbols) still work', () => {
    expect(matchName('Гран%', { 'гран': 'NEUT_PCT' })).toEqual({ code: 'NEUT_PCT', via: 'override' });
  });
  it('normalizeUnit: multiplication sign and «тис/мкл» spellings', () => {
    const n = normalizeUnit('10^9/л');
    for (const u of ['×10⁹/л', 'x10^9/L', 'х10*9/л', '* 10^9 / l']) expect(normalizeUnit(u), u).toBe(n);
    expect(normalizeUnit('тис/мкл')).toBe(normalizeUnit('×10³/мкл'));
    expect(normalizeUnit('тис./мкл')).toBe(normalizeUnit('10^3/µl'));
  });
});
