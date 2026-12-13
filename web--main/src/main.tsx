import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import { AppErrorBoundary } from './components/AppErrorBoundary.tsx';
import { PwaUpdateBanner } from './components/PwaUpdateBanner.tsx';
import { initAutoUpdate } from './utils/autoUpdate.ts';
import './index.css';

initAutoUpdate();

createRoot(document.getElementById('root')!).render(
  <AppErrorBoundary appName="Sophonwit Web Portal">
    <App />
    <PwaUpdateBanner />
  </AppErrorBoundary>
);
