import { isIos } from './ios';

export type DeviceKind = 'ios' | 'android' | 'desktop';

export interface DeviceSignals {
  ua: string;
  maxTouchPoints: number;
  /** Основний вказівник — палець, а не миша (`pointer: coarse`). */
  coarsePointer: boolean;
}

const current = (): DeviceSignals => ({
  ua: navigator.userAgent,
  maxTouchPoints: navigator.maxTouchPoints,
  coarsePointer: window.matchMedia?.('(pointer: coarse)').matches ?? false,
});

/**
 * Телефон чи компʼютер: від цього залежить головна кнопка й підказка на екрані копії.
 * Два винятки, де user agent каже «компʼютер», а в руках планшет:
 * - iPadOS представляється як Mac (див. isIos);
 * - Android-планшет у режимі «Версія для компʼютера» представляється як Linux. Ноутбук із Linux
 *   і сенсорним екраном сюди не потрапляє: там основний вказівник — миша або тачпад.
 */
export function deviceKind(s: DeviceSignals = current()): DeviceKind {
  if (isIos(s.ua, s.maxTouchPoints)) return 'ios';
  if (/Android/i.test(s.ua)) return 'android';
  if (/Linux/.test(s.ua) && s.maxTouchPoints > 1 && s.coarsePointer) return 'android';
  return 'desktop';
}
