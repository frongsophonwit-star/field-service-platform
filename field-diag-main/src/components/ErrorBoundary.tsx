import React from 'react';

interface State {
  hasError: boolean;
  errorMessage: string;
}

export class ErrorBoundary extends React.Component<{ children: React.ReactNode }, State> {
  public state: State = { hasError: false, errorMessage: '' };

  public static getDerivedStateFromError(error: Error): State {
    return { hasError: true, errorMessage: error.message };
  }

  public componentDidCatch(error: Error, info: React.ErrorInfo): void {
    console.error('Application ErrorBoundary caught:', error, info.componentStack);
  }

  public render(): React.ReactNode {
    if (this.state.hasError) {
      let parsedMsg = this.state.errorMessage;
      try {
        const obj = JSON.parse(this.state.errorMessage);
        if (obj?.error) {
          parsedMsg = `${obj.error} (Operation: ${obj.operationType}, Path: ${obj.path || 'N/A'})`;
        }
      } catch {
        // plain string message
      }

      return (
        <div className="min-h-screen bg-[#F8FAFC] flex items-center justify-center p-6">
          <div className="max-w-lg w-full bg-white border border-slate-200 rounded-xl p-8">
            <h1 className="text-lg font-semibold text-slate-900">ระบบตรวจพบข้อผิดพลาดที่ไม่คาดคิด</h1>
            <p className="mt-2 text-sm text-slate-600 leading-relaxed">
              เกิดข้อผิดพลาดระหว่างการทำงานหรือการเข้าถึงข้อมูลฐานข้อมูล ระบบได้หยุดการแสดงผลส่วนที่มีปัญหาเพื่อป้องกันข้อมูลเสียหาย
            </p>
            <div className="mt-4 p-3 rounded-lg bg-red-50 border border-red-200 text-xs font-mono text-red-800 break-words">
              {parsedMsg}
            </div>
            <div className="mt-6 flex items-center gap-3">
              <button
                type="button"
                onClick={() => this.setState({ hasError: false, errorMessage: '' })}
                className="px-4 py-2 text-sm font-medium bg-slate-900 text-white rounded-lg hover:bg-slate-800 transition-colors"
              >
                ลองแสดงผลอีกครั้ง
              </button>
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="px-4 py-2 text-sm font-medium border border-slate-300 text-slate-700 rounded-lg hover:bg-slate-50 transition-colors"
              >
                รีโหลดหน้าเว็บ
              </button>
            </div>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
