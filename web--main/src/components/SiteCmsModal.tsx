import { useState } from 'react';
import { Download, RotateCcw, Upload, X } from 'lucide-react';
import {
  DEFAULT_SITE_CONTENT,
  parseSiteContent,
  saveSiteContent,
  SiteContent,
} from '../utils/siteContent';

interface SiteCmsModalProps {
  content: SiteContent;
  onChange: (content: SiteContent) => void;
  onClose: () => void;
}

export function SiteCmsModal({ content, onChange, onClose }: SiteCmsModalProps) {
  const [draft, setDraft] = useState(content);
  const [jsonText, setJsonText] = useState(() => JSON.stringify(content, null, 2));
  const [error, setError] = useState('');

  const commit = (next: SiteContent) => {
    setDraft(next);
    setJsonText(JSON.stringify(next, null, 2));
    onChange(next);
    saveSiteContent(next);
  };

  const importJson = () => {
    try {
      const rawParsed: unknown = JSON.parse(jsonText);
      if (!rawParsed || typeof rawParsed !== 'object' || Array.isArray(rawParsed)) {
        setError('JSON ไม่ถูกต้อง กรุณาตรวจสอบว่าเป็น JSON Object ก่อนนำเข้า');
        return;
      }
      const parsed = parseSiteContent(jsonText);
      commit(parsed);
      setError('');
    } catch {
      setError('JSON ไม่ถูกต้อง กรุณาตรวจสอบก่อนนำเข้า');
    }
  };

  const exportJson = () => {
    const blob = new Blob([jsonText], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'field-service-site-content.json';
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="แก้ไขเนื้อหาเว็บ"
      className="fixed inset-0 z-[90] bg-slate-950/70 p-3 sm:p-6 flex items-center justify-center"
      onMouseDown={(event) => event.target === event.currentTarget && onClose()}
    >
      <div className="w-full max-w-5xl max-h-[92vh] overflow-y-auto bg-white rounded-2xl shadow-2xl">
        <div className="sticky top-0 z-10 bg-white border-b px-5 py-4 flex items-center justify-between">
          <div>
            <h2 className="font-display text-lg font-bold text-navy-900">แก้ไขข้อมูลทุกจุดบนหน้าเว็บ</h2>
            <p className="text-xs text-slate-500">บันทึกอัตโนมัติลง localStorage · สำรอง/นำเข้า JSON ได้</p>
          </div>
          <button type="button" onClick={onClose} aria-label="ปิด" className="p-3 rounded-lg bg-slate-100">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 space-y-5">
          <div className="grid sm:grid-cols-2 gap-4">
            <label className="text-sm">ชื่อร้าน
              <input className="mt-1 w-full border rounded-lg p-2" value={draft.shopName}
                onChange={(e) => commit({ ...draft, shopName: e.target.value })} />
            </label>
            <label className="text-sm">พาดหัว Hero
              <textarea className="mt-1 w-full border rounded-lg p-2" value={draft.heroTitle}
                onChange={(e) => commit({ ...draft, heroTitle: e.target.value })} />
            </label>
            <label className="text-sm sm:col-span-2">คำโปรย
              <textarea className="mt-1 w-full border rounded-lg p-2" value={draft.heroSubtitle}
                onChange={(e) => commit({ ...draft, heroSubtitle: e.target.value })} />
            </label>
            <label className="text-sm">ปุ่มเลือกซื้อ
              <input className="mt-1 w-full border rounded-lg p-2" value={draft.storeCta}
                onChange={(e) => commit({ ...draft, storeCta: e.target.value })} />
            </label>
            <label className="text-sm">ปุ่มส่งซ่อม
              <input className="mt-1 w-full border rounded-lg p-2" value={draft.repairCta}
                onChange={(e) => commit({ ...draft, repairCta: e.target.value })} />
            </label>
          </div>

          <div className="grid sm:grid-cols-3 gap-3">
            {draft.trustItems.map((item, index) => (
              <label key={index} className="text-sm">ความมั่นใจ {index + 1}
                <input className="mt-1 w-full border rounded-lg p-2" value={item}
                  onChange={(e) => {
                    const trustItems = [...draft.trustItems] as SiteContent['trustItems'];
                    trustItems[index] = e.target.value;
                    commit({ ...draft, trustItems });
                  }} />
              </label>
            ))}
          </div>

          <div className="grid sm:grid-cols-2 gap-4">
            <label className="text-sm">ที่อยู่ร้านซ่อม
              <textarea className="mt-1 w-full border rounded-lg p-2" value={draft.repairShopAddress}
                onChange={(e) => commit({ ...draft, repairShopAddress: e.target.value })} />
            </label>
            <label className="text-sm">ประกาศด่วน
              <textarea className="mt-1 w-full border rounded-lg p-2" value={draft.announcementText}
                onChange={(e) => commit({ ...draft, announcementText: e.target.value })} />
            </label>
          </div>

          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={draft.announcementEnabled}
              onChange={(e) => commit({ ...draft, announcementEnabled: e.target.checked })} />
            เปิดแถบประกาศด่วน
          </label>

          <div>
            <p className="text-sm font-semibold mb-2">ข้อมูลขั้นสูง (สินค้า / รถ / ซอฟต์แวร์ / โปรไฟล์ / URL)</p>
            <textarea
              value={jsonText}
              onChange={(e) => setJsonText(e.target.value)}
              className="w-full min-h-[260px] border rounded-lg p-3 font-mono text-xs"
            />
            {error && <p className="text-xs text-red-600 mt-1">{error}</p>}
          </div>

          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={importJson} className="px-4 py-2 rounded-lg bg-navy-900 text-white text-sm flex gap-2">
              <Upload className="w-4 h-4" /> นำเข้า JSON
            </button>
            <button type="button" onClick={exportJson} className="px-4 py-2 rounded-lg border text-sm flex gap-2">
              <Download className="w-4 h-4" /> Export JSON
            </button>
            <button type="button" onClick={() => commit(structuredClone(DEFAULT_SITE_CONTENT))}
              className="px-4 py-2 rounded-lg border text-sm flex gap-2">
              <RotateCcw className="w-4 h-4" /> Reset to Default
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
