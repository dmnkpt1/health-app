import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './app/App';
import { registerServiceWorker } from './pwa/register';
import { refreshPersistState } from './pwa/persist';
import { ensureBackupSnapshot } from './backup/changes';
import { watchDbConnection } from './db/resilience';
import { initInstallPrompt } from './pwa/install';
import { captureDropboxReturn } from './dropbox/returnUrl';
import './index.css';

// Слухаємо beforeinstallprompt з першої секунди: браузер надсилає його один раз.
initInstallPrompt();
// До рендеру: код входу Dropbox не має лишатися в адресі, а HashRouter читає адресу під час створення.
captureDropboxReturn();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

void registerServiceWorker();
watchDbConnection();
void refreshPersistState();
void ensureBackupSnapshot();
