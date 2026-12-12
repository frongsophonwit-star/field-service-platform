import { UnifiedSyncFloatingButton } from './components/UnifiedSyncFloatingButton';
import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import App from './App.tsx';
import './index.css';

// Register lightweight PWA Service Worker (never caches API or Firestore responses)
if (typeof window !== 'undefined' && 'serviceWorker' in navigator) {
  try {
    registerSW({
      immediate: true,
      onRegisterError() {
        // Non-blocking fallback when running inside restricted preview environments
      },
    });
  } catch {
    // Ignore registration errors in unsupported contexts
  }
}

createRoot(document.getElementById('root')!).render(<><App /><UnifiedSyncFloatingButton sourceApp="FIELD_DIAG" /></>);

