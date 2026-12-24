/// <reference lib="webworker" />
// Service worker: офлайн-режим (precache усієї збірки) і Android share_target.
import { cleanupOutdatedCaches, precacheAndRoute } from 'workbox-precaching';
import { clientsClaim } from 'workbox-core';

declare let self: ServiceWorkerGlobalScope & { __WB_MANIFEST: Array<{ url: string; revision: string | null }> };

const SHARED_CACHE = 'shared-files';

// Share target (POST multipart) має оброблятися раніше за workbox-маршрути.
self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);
  if (event.request.method === 'POST' && url.pathname.endsWith('/share-target')) {
    event.respondWith(handleShare(event.request));
  }
});

/**
 * Отримані через «Поділитися» файли кладемо в Cache Storage (тимчасове сховище, лише на пристрої),
 * а застосунок забирає їх на екрані «Додати документ» (#/add?shared=1) і одразу видаляє.
 */
async function handleShare(request: Request): Promise<Response> {
  const scope = self.registration.scope;
  try {
    const form = await request.formData();
    const files = form.getAll('files').filter((f): f is File => f instanceof File);
    const cache = await caches.open(SHARED_CACHE);
    for (const key of await cache.keys()) await cache.delete(key);
    await Promise.all(
      files.map((file, i) =>
        cache.put(
          new Request(`${scope}__shared/${i}`),
          new Response(file, {
            headers: {
              'Content-Type': file.type || 'application/octet-stream',
              'X-File-Name': encodeURIComponent(file.name || `file-${i + 1}`),
            },
          }),
        ),
      ),
    );
  } catch {
    // Якщо щось пішло не так — просто відкриваємо форму без файлів.
  }
  return Response.redirect(`${scope}#/add?shared=1`, 303);
}

// Без skipWaiting(): нова версія чекає, доки застосунок закриють. Інакше вона одразу стирає файли
// старої, а відкрита сторінка саме їх і просить, коли людина переходить на ще не відкритий екран.
clientsClaim();
cleanupOutdatedCaches();
precacheAndRoute(self.__WB_MANIFEST);
