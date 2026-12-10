import type { AppView } from '../types';

export type HistoryOverlayKey = 'quickCreate' | 'backupConfirm';
export type HistorySubPanelKey = 'staff-detail' | 'settings-detail' | 'history-detail';

export interface GalaxyHistoryState {
  galaxyApp?: boolean;
  galaxyGuard?: boolean;
  galaxyPublicCustomer?: boolean;
  view?: AppView;
  overlay?: HistoryOverlayKey;
  subPanel?: HistorySubPanelKey;
  subId?: string;
}

export const SESSION_STORAGE_KEYS = {
  view: 'galaxy_active_view_v1',
} as const;

const VALID_VIEWS: ReadonlySet<AppView> = new Set<AppView>([
  'home',
  'technician_os',
  'form',
  'customer',
  'staff',
  'employees',
  'portal',
  'strack',
  'quotations',
  'summary',
  'settings',
  'users',
]);

export function isValidAppView(value: unknown): value is AppView {
  return typeof value === 'string' && VALID_VIEWS.has(value as AppView);
}

export function parseViewFromLocation(): AppView | null {
  if (typeof window === 'undefined') return null;
  const rawHash = window.location.hash || '';
  const match = rawHash.match(/^#view=([a-z_]+)/i);
  if (match && isValidAppView(match[1])) {
    return match[1];
  }
  try {
    const saved = window.sessionStorage.getItem(SESSION_STORAGE_KEYS.view);
    if (isValidAppView(saved)) {
      return saved;
    }
  } catch {
    // Ignore storage access restrictions
  }
  return null;
}

export function buildViewHashUrl(view: AppView, subId?: string): string {
  if (typeof window === 'undefined') {
    return subId ? `#view=${view}/${encodeURIComponent(subId)}` : `#view=${view}`;
  }
  const base = `${window.location.pathname}${window.location.search}`;
  return subId
    ? `${base}#view=${view}/${encodeURIComponent(subId)}`
    : `${base}#view=${view}`;
}

export function readGalaxyHistoryState(): GalaxyHistoryState | null {
  if (typeof window === 'undefined') return null;
  const raw = window.history.state;
  if (!raw || typeof raw !== 'object') return null;
  return raw as GalaxyHistoryState;
}

export function pushGalaxyHistory(state: GalaxyHistoryState, url?: string): void {
  if (typeof window === 'undefined') return;
  try {
    const targetUrl =
      url ??
      (state.view ? buildViewHashUrl(state.view, state.subId) : window.location.href);
    window.history.pushState(state, '', targetUrl);
  } catch {
    // Ignore restricted history environments
  }
}

export function replaceGalaxyHistory(state: GalaxyHistoryState, url?: string): void {
  if (typeof window === 'undefined') return;
  try {
    const targetUrl =
      url ??
      (state.view ? buildViewHashUrl(state.view, state.subId) : window.location.href);
    window.history.replaceState(state, '', targetUrl);
  } catch {
    // Ignore restricted history environments
  }
}
