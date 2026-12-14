declare const __APP_BUILD_VERSION__: string;

const RELOAD_STORAGE_KEY = 'staff_reloaded_for_version';
const CHECK_THROTTLE_MS = 30_000;

let initialized = false;
let isChecking = false;
let isReloading = false;
let lastCheckAt = 0;

async function checkForUpdate(force = false): Promise<void> {
  if (isChecking || isReloading) return;
  if (!force && Date.now() - lastCheckAt < CHECK_THROTTLE_MS) return;

  const localVersion =
    typeof __APP_BUILD_VERSION__ === 'string' ? __APP_BUILD_VERSION__.trim() : '';
  if (!localVersion) return;

  if (typeof navigator !== 'undefined' && navigator.onLine === false) return;

  isChecking = true;
  lastCheckAt = Date.now();

  try {
    const response = await fetch(`/version.json?t=${Date.now()}`, {
      cache: 'no-store',
    });
    if (!response.ok) return;

    const remote = (await response.json()) as { version?: unknown };
    const remoteVersion =
      typeof remote?.version === 'string' ? remote.version.trim() : '';
    if (!remoteVersion || remoteVersion === localVersion) return;

    // Prevent infinite reload loop if the same remote version already triggered a reload
    try {
      if (window.sessionStorage.getItem(RELOAD_STORAGE_KEY) === remoteVersion) {
        return;
      }
      window.sessionStorage.setItem(RELOAD_STORAGE_KEY, remoteVersion);
    } catch {
      // Ignore sessionStorage restrictions in private/sandboxed contexts
    }

    isReloading = true;

    // Clear ONLY Cache Storage (never touch localStorage or IndexedDB)
    try {
      if ('caches' in window) {
        const cacheKeys = await window.caches.keys();
        await Promise.all(cacheKeys.map((key) => window.caches.delete(key)));
      }
    } catch {
      // Ignore Cache Storage errors
    }

    // Trigger Service Worker update if available
    try {
      if ('serviceWorker' in navigator) {
        const registrations = await navigator.serviceWorker.getRegistrations();
        await Promise.all(
          registrations.map(async (registration) => {
            try {
              await registration.update();
              if (registration.waiting) {
                registration.waiting.postMessage({ type: 'SKIP_WAITING' });
              }
            } catch {
              // Ignore individual SW registration update errors
            }
          })
        );
      }
    } catch {
      // Ignore Service Worker errors
    }

    window.location.reload();
  } catch {
    // Stay silent when offline or when network request fails
  } finally {
    isChecking = false;
  }
}

export function initAutoUpdate(): void {
  if (initialized || typeof window === 'undefined' || typeof document === 'undefined') {
    return;
  }
  initialized = true;

  // Reload automatically when an updated Service Worker takes control
  if ('serviceWorker' in navigator) {
    const hadController = Boolean(navigator.serviceWorker.controller);
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (!hadController || isReloading) return;
      isReloading = true;
      window.location.reload();
    });
  }

  if (import.meta.env.DEV) {
    return;
  }

  // Check immediately on app startup
  void checkForUpdate(true);

  // Check whenever the user returns to the tab (throttled to at most once every 30s)
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') {
      void checkForUpdate(false);
    }
  });
}
