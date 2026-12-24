export type DropboxErrorCode =
  | 'network' // немає інтернету, тайм-аут або запит заблоковано
  | 'denied' // користувачка натиснула «Скасувати» в Dropbox
  | 'state' // відповідь не від того входу, який почали тут
  | 'no-pending' // вхід почато в іншому сховищі (Safari ↔ іконка) або надто давно
  | 'bad-code' // код неправильний, використаний або застарілий
  | 'revoked' // доступ відкликано: треба під'єднати знову
  | 'not-connected'
  | 'permission' // у застосунку Dropbox не ввімкнено потрібний дозвіл
  | 'not-found'
  | 'no-space'
  | 'rate-limit'
  | 'config' // Dropbox не прийняв App key або параметри входу
  | 'server';

/**
 * Помилка містить лише код: ні тексту відповіді, ні адреси, ні токена. ErrorBoundary пише помилки
 * в консоль, тож сюди не можна класти нічого, що не має потрапити в логи.
 */
export class DropboxError extends Error {
  constructor(public readonly code: DropboxErrorCode) {
    super(`dropbox: ${code}`);
    this.name = 'DropboxError';
  }
}
