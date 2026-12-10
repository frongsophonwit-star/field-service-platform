// PWA Background Sync, Native Rich Phone Push Notifications, Chime, Haptics & App Badge

export const BG_SYNC_TAG = 'galaxy-offline-sync';

export type NotificationModuleKey =
  | 'repairs'
  | 'stock'
  | 'attendance'
  | 'finance'
  | 'pmUtilities'
  | 'system';

export interface PushNotificationPrefs {
  enabled: boolean;
  sound?: boolean;
  vibrate?: boolean;
  categories: {
    newJobs: boolean;
    slaAlerts: boolean;
    stockPr: boolean;
    pmReminders: boolean;
    attendance?: boolean;
    finance?: boolean;
    system?: boolean;
    syncComplete?: boolean;
  };
}

export const DEFAULT_PUSH_PREFS: PushNotificationPrefs = {
  enabled: true,
  sound: true,
  vibrate: true,
  categories: {
    newJobs: true,
    slaAlerts: true,
    stockPr: true,
    pmReminders: true,
    attendance: true,
    finance: true,
    system: true,
    syncComplete: true,
  },
};

export function normalizePushPrefs(
  raw?: Partial<PushNotificationPrefs> | null
): PushNotificationPrefs {
  const cats = raw?.categories;
  return {
    enabled: raw?.enabled !== false,
    sound: raw?.sound !== false,
    vibrate: raw?.vibrate !== false,
    categories: {
      newJobs: cats?.newJobs !== false,
      slaAlerts: cats?.slaAlerts !== false,
      stockPr: cats?.stockPr !== false,
      pmReminders: cats?.pmReminders !== false,
      attendance: cats?.attendance !== false,
      finance: cats?.finance !== false,
      system: cats?.system !== false,
      syncComplete: cats?.syncComplete !== false,
    },
  };
}

export function getNotificationModuleKey(eventType: string): NotificationModuleKey {
  switch (eventType) {
    case 'new_repair':
    case 'status_change':
    case 'overdue_alert':
    case 'signature':
    case 'rating':
    case 'gps_checkin':
    case 'backup':
      return 'repairs';
    case 'low_stock':
    case 'stock_update':
    case 'stock_transfer':
    case 'procurement':
      return 'stock';
    case 'attendance':
    case 'shift':
      return 'attendance';
    case 'quotation':
    case 'payment':
    case 'billing':
    case 'expense':
    case 'contract':
      return 'finance';
    case 'pm_alert':
    case 'utility_meter':
    case 'asset':
      return 'pmUtilities';
    default:
      return 'system';
  }
}

export function isNotificationEnabledForPrefs(
  eventType: string,
  rawPrefs?: Partial<PushNotificationPrefs> | null
): boolean {
  const prefs = normalizePushPrefs(rawPrefs);
  if (!prefs.enabled) return false;
  if (eventType === 'test') return true;
  if (eventType === 'sync_complete') return prefs.categories.syncComplete !== false;
  const mod = getNotificationModuleKey(eventType);
  switch (mod) {
    case 'repairs':
      return eventType === 'overdue_alert' ? prefs.categories.slaAlerts : prefs.categories.newJobs;
    case 'stock':
      return prefs.categories.stockPr;
    case 'attendance':
      return prefs.categories.attendance !== false;
    case 'finance':
      return prefs.categories.finance !== false;
    case 'pmUtilities':
      return prefs.categories.pmReminders;
    case 'system':
      return prefs.categories.system !== false;
    default:
      return true;
  }
}

export type PwaNotificationEventType =
    | 'new_job'
    | 'sla_alert'
    | 'pm_reminder'
    | 'sync_complete';

export interface PushTokenRecord {
    platform: 'web-push' | 'fcm-native';
    token: string;
    endpoint?: string;
    updatedAt: string;
  }

export class PwaSyncPushNotificationManager {
    constructor(private readonly prefs: PushNotificationPrefs = DEFAULT_PUSH_PREFS) {}

    isEnabled(eventType: PwaNotificationEventType): boolean {
      if (!this.prefs.enabled) return false;
      switch (eventType) {
        case 'new_job':
          return this.prefs.categories.newJobs;
        case 'sla_alert':
          return this.prefs.categories.slaAlerts;
        case 'pm_reminder':
          return this.prefs.categories.pmReminders;
        case 'sync_complete':
          return this.prefs.categories.syncComplete !== false;
        default:
          return false;
      }
    }

    async notify(
      eventType: PwaNotificationEventType,
      title: string,
      body: string,
      options?: { url?: string; urgent?: boolean }
    ): Promise<boolean> {
      if (!this.isEnabled(eventType)) return false;
      return showNativePwaNotification(title, body, {
        tag: eventType,
        url: options?.url,
        urgent: options?.urgent,
        vibrate: this.prefs.vibrate,
      });
    }

    async subscribeWebPush(vapidPublicKey: string): Promise<PushTokenRecord | null> {
      if (typeof window === 'undefined' || !('serviceWorker' in navigator)) return null;
      try {
        const registration = await navigator.serviceWorker.ready;
        const subscription = await registration.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: vapidPublicKey,
        });
        const json = subscription.toJSON();
        return {
          platform: 'web-push',
          token: json.keys?.p256dh || '',
          endpoint: subscription.endpoint,
          updatedAt: new Date().toISOString(),
        };
      } catch {
        return null;
      }
    }

    buildFcmNativeTokenRecord(token: string): PushTokenRecord {
      return {
        platform: 'fcm-native',
        token,
        updatedAt: new Date().toISOString(),
      };
    }
}

export function isBackgroundSyncSupported(): boolean {
  return (
    typeof window !== 'undefined' &&
    'serviceWorker' in navigator &&
    'SyncManager' in window
  );
}

export async function registerBackgroundSync(): Promise<boolean> {
  if (typeof window === 'undefined' || !('serviceWorker' in navigator)) return false;
  try {
    const reg = await navigator.serviceWorker.ready;
    const syncMgr = (reg as ServiceWorkerRegistration & {
      sync?: { register: (tag: string) => Promise<void> };
    }).sync;
    if (syncMgr && typeof syncMgr.register === 'function') {
      await syncMgr.register(BG_SYNC_TAG);
      return true;
    }
  } catch {
    // Graceful fallback to online/visibilitychange listeners
  }
  return false;
}

export function subscribeSwSyncTrigger(onTrigger: () => void): () => void {
  if (typeof window === 'undefined') return () => {};

  const handleSwMessage = (event: MessageEvent) => {
    if (event.data && event.data.type === 'TRIGGER_OFFLINE_SYNC') {
      onTrigger();
    }
  };
  const handleOnline = () => {
    onTrigger();
  };
  const handleVisibility = () => {
    if (document.visibilityState === 'visible' && navigator.onLine) {
      onTrigger();
    }
  };

  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.addEventListener('message', handleSwMessage);
  }
  window.addEventListener('online', handleOnline);
  document.addEventListener('visibilitychange', handleVisibility);

  return () => {
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.removeEventListener('message', handleSwMessage);
    }
    window.removeEventListener('online', handleOnline);
    document.removeEventListener('visibilitychange', handleVisibility);
  };
}

export function subscribeSwNotificationClick(
  onNavigateView: (targetView: string) => void
): () => void {
  if (typeof window === 'undefined' || !('serviceWorker' in navigator)) return () => {};
  const handler = (event: MessageEvent) => {
    if (event.data && event.data.type === 'OPEN_NOTIFICATION_VIEW') {
      const targetView = typeof event.data.targetView === 'string' ? event.data.targetView : '';
      if (targetView) onNavigateView(targetView);
    }
  };
  navigator.serviceWorker.addEventListener('message', handler);
  return () => {
    navigator.serviceWorker.removeEventListener('message', handler);
  };
}

export function getNativeNotificationPermission(): NotificationPermission | 'unsupported' {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'unsupported';
  }
  return Notification.permission;
}

export async function requestNativeNotificationPermission(): Promise<
  NotificationPermission | 'unsupported'
> {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'unsupported';
  }
  if (Notification.permission === 'granted') return 'granted';
  try {
    return await Notification.requestPermission();
  } catch {
    return Notification.permission;
  }
}

/**
 * Play a crisp two-tone chime on mobile/desktop without external audio files.
 * Gracefully no-ops if browser autoplay policy blocks Web Audio before user gesture.
 */
export function playMobileAlertChime(urgent = false): void {
  if (typeof window === 'undefined') return;
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    if (ctx.state === 'suspended') {
      void ctx.resume().catch(() => {});
    }
    const now = ctx.currentTime;
    const notes = urgent ? [880, 1174.66, 1318.51] : [659.25, 880];
    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = urgent ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(freq, now + idx * 0.11);
      gain.gain.setValueAtTime(0.0001, now + idx * 0.11);
      gain.gain.exponentialRampToValueAtTime(0.14, now + idx * 0.11 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + idx * 0.11 + 0.2);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + idx * 0.11);
      osc.stop(now + idx * 0.11 + 0.22);
    });
    window.setTimeout(() => {
      void ctx.close().catch(() => {});
    }, 800);
  } catch {
    // Silent fallback when audio is blocked
  }
}

export function triggerMobileVibration(urgent = false): void {
  if (typeof navigator === 'undefined' || typeof navigator.vibrate !== 'function') return;
  try {
    navigator.vibrate(urgent ? [220, 90, 220, 90, 260] : [140, 60, 140]);
  } catch {
    // Ignore unsupported devices
  }
}

export function syncMobileAppBadge(unreadCount: number): void {
  if (typeof navigator === 'undefined') return;
  const nav = navigator as Navigator & {
    setAppBadge?: (count?: number) => Promise<void>;
    clearAppBadge?: () => Promise<void>;
  };
  try {
    if (unreadCount > 0 && typeof nav.setAppBadge === 'function') {
      void nav.setAppBadge(unreadCount).catch(() => {});
    } else if (unreadCount <= 0 && typeof nav.clearAppBadge === 'function') {
      void nav.clearAppBadge().catch(() => {});
    }
  } catch {
    // Ignore unsupported browsers
  }
}

export async function showNativePwaNotification(
  title: string,
  body: string,
  options?: {
    tag?: string;
    url?: string;
    targetView?: string;
    imageUrl?: string;
    urgent?: boolean;
    vibrate?: boolean;
  }
): Promise<boolean> {
  if (typeof window === 'undefined' || !('Notification' in window)) return false;
  if (Notification.permission !== 'granted') return false;
  try {
    const resolvedImage =
      options?.imageUrl &&
      (options.imageUrl.startsWith('http://') ||
        options.imageUrl.startsWith('https://') ||
        options.imageUrl.startsWith('/'))
        ? options.imageUrl
        : '/pwa-512x512.png';
    if ('serviceWorker' in navigator) {
      const reg = await navigator.serviceWorker.ready;
      const notifOpts: NotificationOptions & {
        image?: string;
        vibrate?: number[];
        renotify?: boolean;
        requireInteraction?: boolean;
      } = {
        body,
        icon: '/pwa-192x192.png',
        badge: '/pwa-192x192.png',
        image: resolvedImage,
        vibrate:
          options?.vibrate === false
            ? undefined
            : options?.urgent
              ? [220, 100, 220, 100, 240]
              : [140, 70, 140],
        tag: options?.tag || 'galaxy-alert',
        renotify: true,
        requireInteraction: Boolean(options?.urgent),
        data: {
          url: options?.url || '/',
          targetView: options?.targetView || 'home',
        },
      };
      await reg.showNotification(title, notifOpts);
      return true;
    }
    new Notification(title, { body, icon: '/pwa-192x192.png' });
    return true;
  } catch {
    return false;
  }
}
