import { Component, useState, type ComponentType, type ErrorInfo, type ReactNode } from 'react';
import { ObdCopilotView } from './ObdCopilotView';

interface BoundaryProps {
  onFallbackClassic: () => void;
  children: ReactNode;
}

interface BoundaryState {
  hasError: boolean;
  errorMsg: string;
}

class ObdErrorBoundary extends Component<BoundaryProps, BoundaryState> {
  public state: BoundaryState = { hasError: false, errorMsg: '' };

  public static getDerivedStateFromError(error: Error): BoundaryState {
    return { hasError: true, errorMsg: error.message };
  }

  public componentDidCatch(error: Error, info: ErrorInfo): void {
    void info;
    void error;
  }

  public render(): ReactNode {
    if (this.state.hasError) {
      return (
        <div style={{ padding: 24, maxWidth: 480, margin: '48px auto', fontFamily: 'system-ui, sans-serif', textAlign: 'center', background: '#fff', borderRadius: 16, border: '1px solid #fecaca' }}>
          <h3 style={{ color: '#991b1b', marginTop: 0 }}>หน้า AI Copilot เกิดข้อผิดพลาดชั่วคราว</h3>
          <p style={{ color: '#475569', fontSize: 13 }}>{this.state.errorMsg}</p>
          <div style={{ display: 'flex', gap: 8, justifyContent: 'center', flexWrap: 'wrap' }}>
            <button
              type="button"
              onClick={() => this.setState({ hasError: false, errorMsg: '' })}
              style={{ background: '#0284c7', color: '#fff', border: 0, borderRadius: 10, padding: '10px 16px', fontWeight: 700, cursor: 'pointer' }}
            >
              ลองเปิดใหม่อีกครั้ง
            </button>
            <button
              type="button"
              onClick={this.props.onFallbackClassic}
              style={{ background: '#e2e8f0', color: '#0f172a', border: 0, borderRadius: 10, padding: '10px 16px', fontWeight: 700, cursor: 'pointer' }}
            >
              สลับไปหน้าสแกนเดิม
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

const STORAGE_KEY = 'tf_obd_ui_mode';

function readInitialMode(): 'copilot' | 'classic' {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    return saved === 'classic' ? 'classic' : 'copilot';
  } catch {
    return 'copilot';
  }
}

export function ObdAppShell({ ClassicApp }: { ClassicApp: ComponentType }) {
  const [mode, setMode] = useState<'copilot' | 'classic'>(readInitialMode);

  const switchMode = (next: 'copilot' | 'classic') => {
    try {
      localStorage.setItem(STORAGE_KEY, next);
    } catch {
      // ignore storage quota errors
    }
    setMode(next);
  };

  if (mode === 'classic') {
    return (
      <>
        <div className="tf-classic-bar">
          <span>หน้าสแกนเวอร์ชันเดิม (Classic Mode)</span>
          <button
            type="button"
            onClick={() => switchMode('copilot')}
            style={{ background: '#0284c7', color: '#fff', border: 0, borderRadius: 8, padding: '6px 12px', fontSize: 12.5, fontWeight: 700, cursor: 'pointer' }}
          >
            ⚡ กลับหน้า AI Copilot
          </button>
        </div>
        <ClassicApp />
      </>
    );
  }

  return (
    <ObdErrorBoundary onFallbackClassic={() => switchMode('classic')}>
      <ObdCopilotView onOpenClassic={() => switchMode('classic')} />
    </ObdErrorBoundary>
  );
}