import React, { useEffect, useState } from 'react';
import { LiveDemoHubSection } from './LiveDemoHubSection';
import { NoCodeSiteEditorModal } from './NoCodeSiteEditorModal';
import { loadNoCodeConfig, type NoCodeSiteConfig } from '../utils/noCodeCmsStore';

export const NoCodeAppShell: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [config, setConfig] = useState<NoCodeSiteConfig>(() => loadNoCodeConfig());
  const [isEditorOpen, setIsEditorOpen] = useState(false);

  useEffect(() => {
    document.title = config.brandName || 'Galaxy TechFlow Service';
    const onUpdated = (e: Event) => {
      const next = (e as CustomEvent<NoCodeSiteConfig>).detail ?? loadNoCodeConfig();
      setConfig(next);
      document.title = next.brandName || 'Galaxy TechFlow Service';
    };
    window.addEventListener('nocode-config-updated', onUpdated);
    return () => window.removeEventListener('nocode-config-updated', onUpdated);
  }, [config.brandName]);

  return (
    <>
      {config.announcementBar && (
        <div className="bg-slate-900 px-3 py-1.5 text-center text-xs font-medium text-amber-300 border-b border-slate-800">
          {config.announcementBar} {config.phone ? `• โทร ${config.phone}` : ''}
        </div>
      )}

      {children}

      <div className="px-4 pb-20">
        <LiveDemoHubSection
          isOwnerMode={true}
          onOpenNoCodeEditor={() => setIsEditorOpen(true)}
        />
      </div>

      <button
        type="button"
        onClick={() => setIsEditorOpen(true)}
        className="fixed bottom-20 right-4 z-40 rounded-full border border-amber-400 bg-slate-950/95 px-4 py-2.5 text-xs font-bold text-amber-300 shadow-xl hover:bg-slate-900"
      >
        ⚙️ แก้ไขเว็บ (No-Code)
      </button>

      <NoCodeSiteEditorModal
        isOpen={isEditorOpen}
        onClose={() => setIsEditorOpen(false)}
      />
    </>
  );
};
