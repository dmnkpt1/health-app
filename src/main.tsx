import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './app/App';
import { registerServiceWorker } from './pwa/register';
import { refreshPersistState } from './pwa/persist';
import { ensureBackupSnapshot } from './backup/changes';
import { watchDbConnection } from './db/resilience';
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
watchDbConnection();
void refreshPersistState();
void ensureBackupSnapshot();
