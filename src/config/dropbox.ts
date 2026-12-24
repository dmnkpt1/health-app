/**
 * App key застосунку Dropbox (App Console → Settings → App key). Це публічний ідентифікатор, не секрет.
 * App secret сюди й узагалі в код НЕ вставляти: вхід працює без нього (PKCE).
 * Поки рядок порожній, розділ Dropbox у Налаштуваннях приховано і жодного запиту до Dropbox немає.
 */
export const DROPBOX_APP_KEY: string = '';
