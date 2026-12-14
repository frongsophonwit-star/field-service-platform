import React, { useState } from 'react';
import {
  loadNoCodeConfig,
  resetNoCodeConfig,
  saveNoCodeConfig,
  type DemoDomainItem,
  type NoCodeSiteConfig,
} from '../utils/noCodeCmsStore';
import { safeJsonParse } from '../utils/safeStorage';

interface NoCodeSiteEditorModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const NoCodeSiteEditorModal: React.FC<NoCodeSiteEditorModalProps> = ({ isOpen, onClose }) => {
  const [tab, setTab] = useState<'BRAND' | 'DEMOS' | 'INTEGRATIONS' | 'BACKUP'>('BRAND');
  const [draft, setDraft] = useState<NoCodeSiteConfig>(() => loadNoCodeConfig());
  const [notice, setNotice] = useState('');

  if (!isOpen) return null;

  const handleSave = () => {
    const saved = saveNoCodeConfig(draft);
    setDraft(saved);
    setNotice('✅ บันทึกการเปลี่ยนแปลงลงหน้าเว็บเรียบร้อยแล้ว (มีผลทันทีโดยไม่ต้องแก้โค้ด)');
  };

  const handleAddDemo = () => {
    const newItem: DemoDomainItem = {
      id: `demo-${Date.now()}`,
      badge: 'New App',
      title: 'ชื่อโปรเจกต์/โดเมนใหม่',
      description: 'คำอธิบายสั้นๆ ของระบบนี้',
      domainUrl: 'https://example.pages.dev',
      visibility: 'PUBLIC',
      mode: 'IFRAME_PREVIEW',
      accentColor: 'sky',
      enabled: true,
    };
    setDraft((prev) => ({ ...prev, demoDomains: [...prev.demoDomains, newItem] }));
  };

  const updateDemo = (id: string, patch: Partial<DemoDomainItem>) => {
    setDraft((prev) => ({
      ...prev,
      demoDomains: prev.demoDomains.map((d) => (d.id === id ? { ...d, ...patch } : d)),
    }));
  };

  const removeDemo = (id: string) => {
    setDraft((prev) => ({
      ...prev,
      demoDomains: prev.demoDomains.filter((d) => d.id !== id),
    }));
  };

  const handleExportJson = () => {
    const blob = new Blob([JSON.stringify(draft, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `site_nocode_config_${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleImportJson = async (file: File) => {
    try {
      const text = await file.text();
      const parsed = safeJsonParse<NoCodeSiteConfig | null>(text, null);
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        setNotice('⚠️ ไฟล์ JSON ไม่ถูกต้อง');
        return;
      }
      const saved = saveNoCodeConfig(parsed);
      setDraft(saved);
      setNotice('✅ นำเข้าไฟล์ตั้งค่า JSON และอัปเดตหน้าเว็บเรียบร้อยแล้ว');
    } catch {
      setNotice('⚠️ ไฟล์ JSON ไม่ถูกต้อง');
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
      <div className="flex max-h-[90vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-slate-700 bg-slate-900 text-slate-100 shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-800 px-5 py-4">
          <div>
            <h2 className="text-lg font-bold text-white">⚙️ แก้ไขเว็บไซต์ทุกจุดแบบ No-Code</h2>
            <p className="text-xs text-slate-400">แก้ข้อความ โดเมนเดโม และจุดเชื่อมต่อทั้งหมดจากหน้าเว็บ ไม่ต้องแก้โค้ดหรือเพิ่มไฟล์</p>
          </div>
          <button type="button" onClick={onClose} className="rounded-lg bg-slate-800 px-3 py-1.5 text-xs text-slate-300 hover:bg-slate-700">
            ปิด ✕
          </button>
        </div>

        <div className="flex flex-wrap gap-2 border-b border-slate-800 bg-slate-950/60 px-5 py-2.5">
          {(
            [
              ['BRAND', '🏷️ แบรนด์ & ข้อความหลัก'],
              ['DEMOS', `🌐 ตัวเล่นโดเมน (${draft.demoDomains.length})`],
              ['INTEGRATIONS', '🔌 ลิงก์ Sheets / OCR API'],
              ['BACKUP', '💾 สำรอง / กู้คืน JSON'],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setTab(key)}
              className={`rounded-lg px-3 py-1.5 text-xs font-bold ${
                tab === key ? 'bg-amber-500 text-slate-950' : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto p-5">
          {tab === 'BRAND' && (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <label className="space-y-1 text-xs">
                <span className="text-slate-400">ชื่อแบรนด์ / ชื่อร้าน</span>
                <input value={draft.brandName} onChange={(e) => setDraft({ ...draft, brandName: e.target.value })} className="w-full rounded-lg border border-slate-700 bg-slate-800 px-3 py-2 text-sm text-white" />
              </label>
              <label className="space-y-1 text-xs">
                <span className="text-slate-400">สโลแกน</span>
                <input value={draft.tagline} onChange={(e) => setDraft({ ...draft, tagline: e.target.value })} className="w-full rounded-lg border border-slate-700 bg-slate-800 px-3 py-2 text-sm text-white" />
              </label>
              <label className="space-y-1 text-xs sm:col-span-2">
                <span className="text-slate-400">แถบประกาศด้านบน</span>
                <input value={draft.announcementBar} onChange={(e) => setDraft({ ...draft, announcementBar: e.target.value })} className="w-full rounded-lg border border-slate-700 bg-slate-800 px-3 py-2 text-sm text-white" />
              </label>
              <label className="space-y-1 text-xs sm:col-span-2">
                <span className="text-slate-400">หัวข้อหลักหน้าแรก (Hero Title)</span>
                <input value={draft.heroTitle} onChange={(e) => setDraft({ ...draft, heroTitle: e.target.value })} className="w-full rounded-lg border border-slate-700 bg-slate-800 px-3 py-2 text-sm text-white" />
              </label>
              <label className="space-y-1 text-xs sm:col-span-2">
                <span className="text-slate-400">คำอธิบายหน้าแรก (Hero Subtitle)</span>
                <textarea rows={2} value={draft.heroSubtitle} onChange={(e) => setDraft({ ...draft, heroSubtitle: e.target.value })} className="w-full rounded-lg border border-slate-700 bg-slate-800 px-3 py-2 text-sm text-white" />
              </label>
              <label className="space-y-1 text-xs">
                <span className="text-slate-400">เบอร์โทรติดต่อ</span>
                <input value={draft.phone} onChange={(e) => setDraft({ ...draft, phone: e.target.value })} className="w-full rounded-lg border border-slate-700 bg-slate-800 px-3 py-2 text-sm text-white" />
              </label>
              <label className="space-y-1 text-xs">
                <span className="text-slate-400">ลิงก์ LINE</span>
                <input value={draft.lineUrl} onChange={(e) => setDraft({ ...draft, lineUrl: e.target.value })} className="w-full rounded-lg border border-slate-700 bg-slate-800 px-3 py-2 text-sm text-white" />
              </label>
            </div>
          )}

          {tab === 'DEMOS' && (
            <div className="space-y-3">
              <div className="flex justify-end">
                <button type="button" onClick={handleAddDemo} className="rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-emerald-500">
                  + เพิ่มโดเมน/ตัวเล่นใหม่
                </button>
              </div>
              {draft.demoDomains.map((demo) => (
                <div key={demo.id} className="space-y-2 rounded-xl border border-slate-700 bg-slate-800/60 p-3">
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                    <input value={demo.title} onChange={(e) => updateDemo(demo.id, { title: e.target.value })} placeholder="ชื่อระบบ" className="rounded border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-white" />
                    <input value={demo.badge} onChange={(e) => updateDemo(demo.id, { badge: e.target.value })} placeholder="ป้ายหมวดหมู่" className="rounded border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-white" />
                    <input value={demo.domainUrl} onChange={(e) => updateDemo(demo.id, { domainUrl: e.target.value })} placeholder="https://..." className="rounded border border-slate-700 bg-slate-900 px-2.5 py-1.5 font-mono text-xs text-sky-300" />
                  </div>
                  <input value={demo.description} onChange={(e) => updateDemo(demo.id, { description: e.target.value })} placeholder="คำอธิบาย" className="w-full rounded border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-slate-200" />
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-xs">
                    <div className="flex flex-wrap items-center gap-2">
                      <select value={demo.mode} onChange={(e) => updateDemo(demo.id, { mode: e.target.value as DemoDomainItem['mode'] })} className="rounded border border-slate-700 bg-slate-900 px-2 py-1 text-xs text-white">
                        <option value="IFRAME_PREVIEW">ฝังหน้าจอโดเมน (Iframe)</option>
                        <option value="BUILT_IN_METER_OCR">ตัวเล่นสแกนมิเตอร์ในตัว</option>
                        <option value="EXTERNAL_LINK">ปุ่มเปิดแท็บใหม่เท่านั้น</option>
                      </select>
                      <select value={demo.visibility} onChange={(e) => updateDemo(demo.id, { visibility: e.target.value as DemoDomainItem['visibility'] })} className="rounded border border-slate-700 bg-slate-900 px-2 py-1 text-xs text-white">
                        <option value="PUBLIC">เปิดให้ทุกคนเห็น (Public)</option>
                        <option value="OWNER_ONLY">เฉพาะเจ้าของร้าน (Owner Only)</option>
                      </select>
                      <label className="inline-flex items-center gap-1.5 text-slate-300">
                        <input type="checkbox" checked={demo.enabled} onChange={(e) => updateDemo(demo.id, { enabled: e.target.checked })} />
                        เปิดแสดงผล
                      </label>
                    </div>
                    <button type="button" onClick={() => removeDemo(demo.id)} className="text-rose-400 hover:text-rose-300">
                      🗑️ ลบรายการ
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}

          {tab === 'INTEGRATIONS' && (
            <div className="space-y-3">
              <label className="block space-y-1 text-xs">
                <span className="text-slate-400">Google Sheets URL (สำหรับดึง/ซิงก์ข้อมูล)</span>
                <input value={draft.googleSheetUrl} onChange={(e) => setDraft({ ...draft, googleSheetUrl: e.target.value })} placeholder="https://docs.google.com/spreadsheets/d/..." className="w-full rounded-lg border border-slate-700 bg-slate-800 px-3 py-2 font-mono text-xs text-white" />
              </label>
              <label className="block space-y-1 text-xs">
                <span className="text-slate-400">Google Apps Script Webhook URL (Code.gs)</span>
                <input value={draft.appsScriptWebhookUrl} onChange={(e) => setDraft({ ...draft, appsScriptWebhookUrl: e.target.value })} placeholder="https://script.google.com/macros/s/.../exec" className="w-full rounded-lg border border-slate-700 bg-slate-800 px-3 py-2 font-mono text-xs text-white" />
              </label>
              <label className="block space-y-1 text-xs">
                <span className="text-slate-400">OCR Vision API Endpoint (สำหรับแกะตัวเลขมิเตอร์อัตโนมัติ)</span>
                <input value={draft.ocrApiEndpoint} onChange={(e) => setDraft({ ...draft, ocrApiEndpoint: e.target.value })} placeholder="https://your-worker.workers.dev/ocr" className="w-full rounded-lg border border-slate-700 bg-slate-800 px-3 py-2 font-mono text-xs text-white" />
              </label>
            </div>
          )}

          {tab === 'BACKUP' && (
            <div className="space-y-3 text-xs">
              <p className="text-slate-300">ส่งออกการตั้งค่าทั้งหมดเป็นไฟล์ JSON เพื่อย้ายไปเปิดบนเครื่องอื่น หรือกู้คืนค่าเริ่มต้นได้ทันที</p>
              <div className="flex flex-wrap gap-2">
                <button type="button" onClick={handleExportJson} className="rounded-lg bg-sky-600 px-4 py-2 font-bold text-white hover:bg-sky-500">
                  📥 ดาวน์โหลดไฟล์ตั้งค่า (.json)
                </button>
                <label className="cursor-pointer rounded-lg bg-slate-700 px-4 py-2 font-bold text-white hover:bg-slate-600">
                  📤 นำเข้าไฟล์ตั้งค่า (.json)
                  <input
                    type="file"
                    accept="application/json"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) void handleImportJson(f);
                    }}
                  />
                </label>
                <button
                  type="button"
                  onClick={() => {
                    setDraft(resetNoCodeConfig());
                    setNotice('🔄 รีเซ็ตกลับเป็นค่าตั้งต้นแล้ว');
                  }}
                  className="rounded-lg bg-rose-600/20 px-4 py-2 font-bold text-rose-300 hover:bg-rose-600/30"
                >
                  รีเซ็ตค่าตั้งต้น
                </button>
              </div>
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-800 bg-slate-950 px-5 py-3">
          <span className="text-xs text-emerald-400">{notice}</span>
          <div className="flex gap-2">
            <button type="button" onClick={onClose} className="rounded-lg bg-slate-800 px-4 py-2 text-xs font-semibold text-slate-300">
              ยกเลิก
            </button>
            <button type="button" onClick={handleSave} className="rounded-lg bg-amber-500 px-5 py-2 text-xs font-bold text-slate-950 hover:bg-amber-400">
              💾 บันทึกขึ้นหน้าเว็บทันที
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
