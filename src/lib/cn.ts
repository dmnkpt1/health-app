import { clsx, type ClassValue } from 'clsx';

/**
 * Склеює класи (clsx). tailwind-merge прибрано заради ліміту бандла (SPEC §8, −9 КБ gzip),
 * тож НЕ передавайте в className класи, що конфліктують з базовими (два кольори тексту, два
 * min-h тощо): для таких випадків додайте варіант у компонент.
 */
export function cn(...inputs: ClassValue[]) {
  return clsx(inputs);
}
