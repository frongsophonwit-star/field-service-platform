import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import { ActionStatusToast } from './components/ActionStatusToast.tsx';
import { AppErrorBoundary } from './components/AppErrorBoundary.tsx';
import { PwaUpdateBanner } from './components/PwaUpdateBanner.tsx';
import './index.css';

createRoot(document.getElementById('root')!).render(
  <AppErrorBoundary appName="TechFlow Staff">
    <App />
    <ActionStatusToast />
    <PwaUpdateBanner />
  </AppErrorBoundary>
);
