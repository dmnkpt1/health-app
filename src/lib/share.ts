/** Web Share API з файлами доступний? (iOS Safari 15+, Chrome Android) */
export function canShareFiles(files: File[]): boolean {
  try {
    return typeof navigator.share === 'function' && !!navigator.canShare?.({ files });
  } catch {
    return false;
  }
}

/** Звичайне завантаження, якщо Web Share недоступний. */
export function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.rel = 'noopener';
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

export const isAbort = (e: unknown) => e instanceof DOMException && e.name === 'AbortError';

export type ShareResult = 'shared' | 'cancelled' | 'unavailable';

/** Відкриває «Поділитися». 'unavailable' — браузер не вміє або відмовив (NotAllowedError тощо). */
export async function shareFiles(files: File[], title: string): Promise<ShareResult> {
  if (!canShareFiles(files)) return 'unavailable';
  try {
    await navigator.share({ files, title });
    return 'shared';
  } catch (e) {
    return isAbort(e) ? 'cancelled' : 'unavailable';
  }
}

/** Ділиться файлами або завантажує їх. Повертає false, якщо користувач скасував. */
export async function shareOrDownload(files: File[], title: string): Promise<boolean> {
  const result = await shareFiles(files, title);
  if (result === 'unavailable') for (const f of files) downloadBlob(f, f.name);
  return result !== 'cancelled';
}

/**
 * Файл копії для «Поділитися». Chromium (Chrome, Edge, Samsung Internet) пропускає в share() лише
 * розширення зі свого списку (Chromium, webshare/FILE_TYPES.md). `.fhv` там немає, до того ж
 * canShare() каже true, а share() потім падає з NotAllowedError. Тому там додаємо `.txt`: вміст
 * той самий, а відновлення дивиться на вміст, не на назву. Safari (і Chrome на iPhone, бо це
 * теж WebKit, `CriOS`) приймає `.fhv` як є.
 */
export function backupFileForShare(
  bytes: Uint8Array<ArrayBuffer>,
  filename: string,
  ua = navigator.userAgent,
): File {
  return /Chrome\//.test(ua)
    ? new File([bytes], `${filename}.txt`, { type: 'text/plain' })
    : new File([bytes], filename, { type: 'application/octet-stream' });
}
