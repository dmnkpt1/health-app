// Забирає файли, які service worker отримав через Android share_target (див. src/sw.ts).
export const SHARED_CACHE = 'shared-files';

export async function takeSharedFiles(): Promise<File[]> {
  if (!('caches' in globalThis)) return [];
  const cache = await caches.open(SHARED_CACHE);
  const keys = [...(await cache.keys())];
  keys.sort((a, b) => a.url.localeCompare(b.url, undefined, { numeric: true }));
  const files: File[] = [];
  for (const req of keys) {
    const res = await cache.match(req);
    if (!res) continue;
    const blob = await res.blob();
    const name = decodeURIComponent(res.headers.get('X-File-Name') ?? 'file');
    files.push(new File([blob], name, { type: blob.type }));
    await cache.delete(req);
  }
  return files;
}
