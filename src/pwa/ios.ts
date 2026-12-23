export function isIos(ua = navigator.userAgent, maxTouchPoints = navigator.maxTouchPoints): boolean {
  // iPadOS 13+ представляється як Mac, але має сенсорний екран
  return /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && maxTouchPoints > 1);
}

export function isStandalone(): boolean {
  return (
    window.matchMedia?.('(display-mode: standalone)').matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true
  );
}

/**
 * iPhone/iPad у вкладці браузера: дані звідси не потраплять у застосунок на головному екрані,
 * тож додавати документи тут не можна (лише переглядати). На Android і комп'ютері сховище
 * вкладки і встановленого застосунку спільне — там обмеження немає.
 */
export function mustInstallFirst(): boolean {
  return isIos() && !isStandalone();
}
