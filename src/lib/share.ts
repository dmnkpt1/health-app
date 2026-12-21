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

/** Ділиться файлами або завантажує їх. Повертає false, якщо користувач скасував. */
export async function shareOrDownload(files: File[], title: string): Promise<boolean> {
  if (canShareFiles(files)) {
    try {
      await navigator.share({ files, title });
      return true;
    } catch (e) {
      if (isAbort(e)) return false;
      // NotAllowedError тощо — падаємо на звичайне завантаження
    }
  }
  for (const f of files) downloadBlob(f, f.name);
  return true;
}
