/**
 * Нормалізація тексту для пошуку: нижній регістр, без апострофів і пунктуації,
 * одиничні пробіли. Апострофи (ʼ ' ’) видаляються, щоб «пам'ять» = «памʼять» = «память».
 */
export function normalizeText(s: string): string {
  return s
    .toLowerCase()
    .normalize('NFC')
    .replace(/['’ʼ`]/g, '')
    .replace(/ё/g, 'е')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
    .replace(/\s+/g, ' ');
}
