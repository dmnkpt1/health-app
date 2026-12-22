import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './app/App';
import { registerServiceWorker } from './pwa/register';
import { initInstallPrompt } from './pwa/install';
import './index.css';

// Слухаємо beforeinstallprompt з першої секунди: браузер надсилає його один раз.
initInstallPrompt();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

void registerServiceWorker();
