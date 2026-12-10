import { registerSW } from 'virtual:pwa-register';

type PwaUpdateListener = (available: boolean) => void;

let updateServiceWorker: ((reloadPage?: boolean) => Promise<void>) | null = null;
const listeners = new Set<PwaUpdateListener>();

export function registerPwaAutoUpdate(): void {
  if (import.meta.env.PROD) {
    updateServiceWorker = registerSW({
      immediate: true,
      onNeedRefresh: () => {
        listeners.forEach((listener) => listener(true));
      }
    });
  }
}

export function subscribePwaUpdate(listener: PwaUpdateListener): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export async function applyPwaUpdate(): Promise<void> {
  if (updateServiceWorker) {
    await updateServiceWorker(true);
  }
}
