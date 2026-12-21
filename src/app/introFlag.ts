// Чи бачила користувачка вступ. Це прапорець інтерфейсу, а не дані: зберігається в localStorage
// (синхронно, без миготіння під час завантаження) і не потрапляє в резервну копію.
const KEY = 'medkartka.introSeen';

export function isIntroSeen(): boolean {
  try {
    return localStorage.getItem(KEY) === '1';
  } catch {
    return false;
  }
}

export function markIntroSeen(): void {
  try {
    localStorage.setItem(KEY, '1');
  } catch {
    // Приватний режим без сховища: вступ просто покажеться ще раз.
  }
}
