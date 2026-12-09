import { useEffect } from 'react';
import { X } from 'lucide-react';
import { PortfolioLang } from '../data/portfolioI18n';
import { GalaxyStaffLiveDemo } from './GalaxyStaffLiveDemo';

interface FacilityAppDemoModalProps {
  lang: PortfolioLang;
  onClose: () => void;
}

export function FacilityAppDemoModal({ lang, onClose }: FacilityAppDemoModalProps) {
  const isEn = lang === 'en';

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="facility-demo-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-navy-950/75 backdrop-blur-xs p-3 sm:p-5 overflow-y-auto no-print"
    >
      <div
        data-testid="facility-app-demo-modal"
        className="w-full max-w-5xl bg-white rounded-2xl border border-slate-200 shadow-2xl overflow-hidden my-auto max-h-[94vh] flex flex-col"
      >
        {/* Clean Minimal Header */}
        <div className="px-5 sm:px-6 py-4 bg-white border-b border-slate-200 flex items-center justify-between gap-4 shrink-0">
          <div className="min-w-0">
            <h2
              id="facility-demo-modal-title"
              className="font-display text-base sm:text-lg font-bold text-navy-900 truncate"
            >
              {isEn ? 'Galaxy STAFF · Live Demo' : 'Galaxy STAFF · ระบบปฏิบัติงานช่างอาคาร'}
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              {isEn
                ? 'Evaluation Live Demo (PIN: 1234)'
                : 'โหมดทดลองใช้งานจริง (PIN: 1234)'}
            </p>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="ปิดหน้าต่าง"
            className="inline-flex items-center justify-center w-9 h-9 rounded-lg text-slate-500 hover:text-navy-900 hover:bg-slate-100 transition-colors shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Full Live Demo Body */}
        <div className="p-5 sm:p-6 overflow-y-auto flex-1 bg-slate-50/50">
          <GalaxyStaffLiveDemo />
        </div>
      </div>
    </div>
  );
}
