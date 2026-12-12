import React from 'react';

interface AppErrorBoundaryProps {
  children: React.ReactNode;
  appName?: string;
}

interface AppErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
  clearingCache: boolean;
}

/**
 * Global ErrorBoundary (App Stability Shield — Layer 1)
 * Prevents blank white screens on runtime crashes and provides immediate recovery actions.
 */
export class AppErrorBoundary extends React.Component<
  AppErrorBoundaryProps,
  AppErrorBoundaryState
> {
  public state: AppErrorBoundaryState = {
    hasError: false,
    errorMessage: '',
    clearingCache: false,
  };

  public static getDerivedStateFromError(error: Error): Partial<AppErrorBoundaryState> {
    return {
      hasError: true,
      errorMessage: error?.message || 'เกิดข้อผิดพลาดที่ไม่คาดคิดในระบบหน้าจอ',
    };
  }

  public componentDidCatch(error: Error, info: React.ErrorInfo): void {
    // Log sanitized crash summary for developer troubleshooting
    console.error('[AppErrorBoundary] Runtime crash caught:', error, info?.componentStack);
  }

  private handleReload = (): void => {
    if (typeof window !== 'undefined') {
      window.location.reload();
    }
  };

  private handleEmergencyClearCache = async (): Promise<void> => {
    this.setState({ clearingCache: true });
    try {
      if (typeof window !== 'undefined') {
        try {
          window.sessionStorage?.clear();
        } catch {
          // ignore
        }
        try {
          const keysToRemove: string[] = [];
          for (let i = 0; i < window.localStorage.length; i++) {
            const key = window.localStorage.key(i);
            if (!key) continue;
            // Clear volatile app caches while keeping PIN/auth backup minimal if possible; emergency clears all corrupted caches
            if (
              key.startsWith('galaxy_') ||
              key.startsWith('techflow_') ||
              key.startsWith('core_adapter_') ||
              key.startsWith('staff_') ||
              key.includes('cache') ||
              key.includes('roster')
            ) {
              keysToRemove.push(key);
            }
          }
          for (const k of keysToRemove) {
            window.localStorage.removeItem(k);
          }
        } catch {
          // ignore
        }
        if ('caches' in window) {
          try {
            const cacheNames = await window.caches.keys();
            await Promise.all(cacheNames.map((name) => window.caches.delete(name)));
          } catch {
            // ignore
          }
        }
        if ('serviceWorker' in navigator) {
          try {
            const regs = await navigator.serviceWorker.getRegistrations();
            await Promise.all(regs.map((reg) => reg.unregister()));
          } catch {
            // ignore
          }
        }
      }
    } finally {
      if (typeof window !== 'undefined') {
        window.location.reload();
      }
    }
  };

  public render(): React.ReactNode {
    if (!this.state.hasError) {
      return this.props.children;
    }

    const appTitle = this.props.appName || 'TechFlow Staff';

    return (
      <div
        role="alert"
        className="min-h-screen w-full bg-slate-100 flex items-center justify-center p-4"
      >
        <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-xl space-y-4">
          <div className="flex items-start gap-3">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-rose-100 text-rose-700 font-extrabold text-xl">
              !
            </div>
            <div>
              <h1 className="text-base font-extrabold text-slate-900">
                ระบบพบข้อผิดพลาดชั่วคราว ({appTitle})
              </h1>
              <p className="mt-1 text-xs text-slate-600 leading-relaxed">
                หน้าจอหยุดทำงานเพื่อป้องกันข้อมูลเสียหาย คุณสามารถกดรีโหลดหน้าหรือล้างแคชฉุกเฉินเพื่อกู้คืนระบบได้ทันที
              </p>
            </div>
          </div>

          {this.state.errorMessage && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-mono text-rose-800 break-words">
              {this.state.errorMessage}
            </div>
          )}

          <div className="flex flex-col sm:flex-row gap-2 pt-2">
            <button
              type="button"
              onClick={this.handleReload}
              className="flex-1 rounded-xl bg-[#0B3D91] px-4 py-2.5 text-xs font-bold text-white hover:bg-[#1565C0] cursor-pointer"
            >
              รีโหลดหน้า
            </button>
            <button
              type="button"
              disabled={this.state.clearingCache}
              onClick={() => void this.handleEmergencyClearCache()}
              className="flex-1 rounded-xl border border-rose-300 bg-rose-50 px-4 py-2.5 text-xs font-bold text-rose-800 hover:bg-rose-100 disabled:opacity-60 cursor-pointer"
            >
              {this.state.clearingCache ? 'กำลังล้างแคช...' : 'ล้างแคชฉุกเฉิน'}
            </button>
          </div>
        </div>
      </div>
    );
  }
}
