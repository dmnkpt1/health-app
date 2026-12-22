// Кнопка «Встановити» для Chrome/Android: браузер надсилає beforeinstallprompt, коли застосунок
// можна встановити. Подію запамʼятовуємо, щоб показати системне вікно встановлення пізніше,
// з екрана вступу. preventDefault не викликаємо: власна підказка браузера теж лишається.
import { useSyncExternalStore } from 'react';

interface InstallPromptEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

let deferred: InstallPromptEvent | undefined;
const listeners = new Set<() => void>();
const notify = () => listeners.forEach((l) => l());

export function initInstallPrompt(): void {
  window.addEventListener('beforeinstallprompt', (e) => {
    deferred = e as InstallPromptEvent;
    notify();
  });
  window.addEventListener('appinstalled', () => {
    deferred = undefined;
    notify();
  });
}

/** Функція, що відкриває системне вікно встановлення, або undefined, якщо браузер його не пропонує. */
export function useInstallPrompt(): (() => Promise<boolean>) | undefined {
  const ev = useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => deferred,
  );
  if (!ev) return undefined;
  return async () => {
    try {
      await ev.prompt();
      const { outcome } = await ev.userChoice;
      // Подію можна використати лише один раз.
      deferred = undefined;
      notify();
      return outcome === 'accepted';
    } catch {
      return false;
    }
  };
}
