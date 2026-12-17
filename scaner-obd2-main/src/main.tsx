import { ObdAppShell } from './components/ObdAppShell';
import { UnifiedSyncFloatingButton } from './components/UnifiedSyncFloatingButton';
import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import { ErrorBoundary } from './components/ErrorBoundary.tsx';
import { registerPwaAutoUpdate } from './services/pwaUpdate';
import './index.css';

// Register PWA service worker only in production builds so dev/preview
// Firestore WebChannel streams are never intercepted by a stale dev SW.
if (import.meta.env.PROD) {
  registerPwaAutoUpdate();
} else if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
  void navigator.serviceWorker.getRegistrations().then((registrations) => {
    registrations.forEach((registration) => {
      void registration.unregister();
    });
  });
}

createRoot(document.getElementById('root')!).render(
  <ErrorBoundary>
    <><ObdAppShell ClassicApp={App} /><UnifiedSyncFloatingButton sourceApp="OBD2_SCANNER" /></>
  </ErrorBoundary>
);

