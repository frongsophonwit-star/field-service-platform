import React, { useEffect, useRef, useState } from 'react';
import { DEFAULT_HTTP_TIMEOUT_MS, fetchWithTimeout, safeFetchJson } from '../utils/safeHttp';
import { safeStorageGet, safeStorageSet } from '../utils/safeStorage';
import {
  loadNoCodeConfig,
  type DemoDomainItem,
  type NoCodeSiteConfig,
} from '../utils/noCodeCmsStore';

interface LiveDemoHubSectionProps {
  isOwnerMode?: boolean;
  onOpenNoCodeEditor?: () => void;
}

interface MeterEntry {
  id: string;
  roomNo: string;
  meterType: 'WATER' | 'ELECTRIC';
  prevVal: number;
  currVal: number;
  usage: number;
  status: 'OK' | 'WARNING';
  recordedAt: string;
}

export const LiveDemoHubSection: React.FC<LiveDemoHubSectionProps> = ({
  isOwnerMode = false,
  onOpenNoCodeEditor,
}) => {
  const [config, setConfig] = useState<NoCodeSiteConfig>(() => loadNoCodeConfig());
  const [selectedId, setSelectedId] = useState<string>('');
  const [showLiveIframe, setShowLiveIframe] = useState(false);

  // State สำหรับตัวเล่น Smart Utility Meter OCR บนหน้าหลัก
  const [roomNo, setRoomNo] = useState('401');
  const [meterType, setMeterType] = useState<'WATER' | 'ELECTRIC'>('WATER');
  const [prevVal, setPrevVal] = useState('120');
  const [currVal, setCurrVal] = useState('');
  const [photoPreview, setPhotoPreview] = useState<string | null>(null);
  const [ocrMsg, setOcrMsg] = useState('');
  const [entries, setEntries] = useState<MeterEntry[]>(() =>
    safeStorageGet<MeterEntry[]>('web_main_meter_ocr_demo_v1', [])
  );
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const handler = (e: Event) => {
      const custom = e as CustomEvent<NoCodeSiteConfig>;
      setConfig(custom.detail ?? loadNoCodeConfig());
    };
    window.addEventListener('nocode-config-updated', handler);
    return () => window.removeEventListener('nocode-config-updated', handler);
  }, []);

  const visibleDemos = config.demoDomains.filter(
    (item) => item.enabled && (isOwnerMode || item.visibility === 'PUBLIC')
  );

  const activeDemo: DemoDomainItem | undefined =
    visibleDemos.find((d) => d.id === selectedId) ?? visibleDemos[0];

  const handleCaptureMeter = async (file: File) => {
    const url = URL.createObjectURL(file);
    setPhotoPreview(url);
    setOcrMsg('กำลังปรับความคมชัดภาพหน้าปัด...');

    try {
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const el = new Image();
        el.onload = () => resolve(el);
        el.onerror = reject;
        el.src = url;
      });

      const canvas = canvasRef.current ?? document.createElement('canvas');
      const scale = Math.min(1, 800 / img.width);
      canvas.width = Math.round(img.width * scale);
      canvas.height = Math.round(img.height * scale);
      const ctx = canvas.getContext('2d');
      let base64 = '';
      if (ctx) {
        ctx.filter = 'grayscale(100%) contrast(150%)';
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        base64 = canvas.toDataURL('image/jpeg', 0.75);
      }

      if (config.ocrApiEndpoint && base64) {
        setOcrMsg('กำลังส่งภาพไปแกะตัวเลขจาก OCR Endpoint...');
        const res = await safeFetchJson<{ text?: string; reading?: string | number }>(
          config.ocrApiEndpoint,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ image_base64: base64, meter_type: meterType }),
            timeoutMs: DEFAULT_HTTP_TIMEOUT_MS,
            allowTextJson: true,
          }
        );
        const digits = String(res.data?.text ?? res.data?.reading ?? '').replace(/[^0-9.]/g, '');
        setCurrVal(digits);
        setOcrMsg(digits ? '✅ แกะตัวเลขสำเร็จ ตรวจสอบแล้วกดบันทึกได้ทันที' : '⚠️ อ่านไม่ชัด กรุณากรอกเลขยืนยัน');
      } else {
        setOcrMsg('📷 บีบอัดภาพพร้อมแล้ว — กรอกเลขจากภาพหรือใส่ OCR API Endpoint ในหน้าแก้ไขเว็บ');
      }
    } catch {
      setOcrMsg('⚠️ ไม่สามารถเรียก OCR อัตโนมัติได้ สามารถกรอกเลขยืนยันด้วยมือได้ทันที');
    }
  };

  const handleSaveMeter = async () => {
    const p = Number(prevVal) || 0;
    const c = Number(currVal);
    if (!roomNo.trim() || !Number.isFinite(c) || currVal.trim() === '') {
      setOcrMsg('⚠️ กรุณาระบุเลขห้องและตัวเลขมิเตอร์');
      return;
    }
    const usage = Number((c - p).toFixed(2));
    const status: 'OK' | 'WARNING' = c < p || usage > 250 ? 'WARNING' : 'OK';
    const nextEntry: MeterEntry = {
      id: `${Date.now()}-${roomNo}`,
      roomNo: roomNo.trim(),
      meterType,
      prevVal: p,
      currVal: c,
      usage: Math.max(0, usage),
      status,
      recordedAt: new Date().toLocaleString('th-TH'),
    };
    const updated = [nextEntry, ...entries];
    setEntries(updated);
    safeStorageSet('web_main_meter_ocr_demo_v1', updated);
    setOcrMsg(status === 'OK' ? `✅ บันทึกห้อง ${roomNo} แล้ว (${usage} หน่วย)` : '⚠️ บันทึกแล้ว แต่พบค่าผิดปกติ กรุณาตรวจซ้ำ');

    if (config.appsScriptWebhookUrl) {
      try {
        await fetchWithTimeout(config.appsScriptWebhookUrl, {
          method: 'POST',
          mode: 'no-cors',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'APPEND_METER_READING', record: nextEntry }),
          timeoutMs: DEFAULT_HTTP_TIMEOUT_MS,
        });
      } catch {
        // fallback stored locally
      }
    }
  };

  const handleExportMeterCsv = () => {
    if (entries.length === 0) return;
    const rows = [
      ['Room_No', 'Meter_Type', 'Prev_Reading', 'Curr_Reading', 'Usage_Units', 'Status', 'Recorded_At'],
      ...entries.map((e) => [e.roomNo, e.meterType, e.prevVal, e.currVal, e.usage, e.status, e.recordedAt]),
    ];
    const csv = '\uFEFF' + rows.map((r) => r.map((v) => `"${String(v)}"`).join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `meter_ocr_${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  if (visibleDemos.length === 0) return null;

  return (
    <section className="mx-auto my-8 max-w-6xl rounded-2xl border border-slate-200 bg-slate-950 p-5 text-slate-100 shadow-lg">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 pb-4">
        <div>
          <span className="inline-block rounded-full bg-amber-500/20 px-3 py-0.5 text-xs font-semibold text-amber-300">
            Interactive Live Demo Hub
          </span>
          <h2 className="mt-1 text-xl font-bold text-white">ทดลองเล่นระบบและโดเมนจริง</h2>
          <p className="text-xs text-slate-400">
            สลับทดสอบเครื่องมือแต่ละโดเมนได้ทันทีบนหน้าหลัก หรือเปิดเต็มจอในแท็บใหม่
          </p>
        </div>

        {onOpenNoCodeEditor && (
          <button
            type="button"
            onClick={onOpenNoCodeEditor}
            className="rounded-lg border border-amber-400/50 bg-amber-500/10 px-3.5 py-2 text-xs font-bold text-amber-300 hover:bg-amber-500/20"
          >
            ⚙️ แก้ไขเว็บ & โดเมนทุกจุด (No-Code)
          </button>
        )}
      </div>

      {/* ปุ่มเลือกโดเมนเดโม */}
      <div className="mb-5 grid grid-cols-1 gap-3 sm:grid-cols-3">
        {visibleDemos.map((demo) => {
          const isSelected = activeDemo?.id === demo.id;
          return (
            <button
              key={demo.id}
              type="button"
              onClick={() => {
                setSelectedId(demo.id);
                setShowLiveIframe(false);
              }}
              className={`rounded-xl border p-3.5 text-left transition ${
                isSelected
                  ? 'border-amber-400 bg-slate-900 ring-1 ring-amber-400/50'
                  : 'border-slate-800 bg-slate-900/50 hover:border-slate-600'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-semibold text-amber-300">{demo.badge}</span>
                {demo.visibility === 'OWNER_ONLY' && (
                  <span className="rounded bg-rose-500/20 px-1.5 py-0.5 text-[10px] font-bold text-rose-300">
                    Owner Only
                  </span>
                )}
              </div>
              <div className="mt-1 font-bold text-white">{demo.title}</div>
              <div className="mt-1 line-clamp-2 text-xs text-slate-400">{demo.description}</div>
              <div className="mt-2 truncate font-mono text-[11px] text-sky-400">{demo.domainUrl}</div>
            </button>
          );
        })}
      </div>

      {/* พื้นที่เล่นโดเมนที่เลือก */}
      {activeDemo && (
        <div className="rounded-xl border border-slate-800 bg-slate-900 p-4">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-base font-bold text-white">{activeDemo.title}</h3>
              <p className="text-xs text-slate-400">{activeDemo.description}</p>
            </div>
            <div className="flex flex-wrap gap-2">
              {activeDemo.mode !== 'EXTERNAL_LINK' && (
                <button
                  type="button"
                  onClick={() => setShowLiveIframe((v) => !v)}
                  className="rounded-lg bg-slate-800 px-3 py-1.5 text-xs font-semibold text-slate-200 hover:bg-slate-700"
                >
                  {showLiveIframe ? '🔙 กลับโหมดตัวเล่นในหน้า' : '🖥️ โหลดโดเมนจริงในกรอบ (Embed)'}
                </button>
              )}
              <a
                href={activeDemo.domainUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="rounded-lg bg-sky-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-sky-500"
              >
                🌐 เปิดโดเมนเต็มจอ
              </a>
            </div>
          </div>

          {showLiveIframe || activeDemo.mode === 'IFRAME_PREVIEW' ? (
            <div className="overflow-hidden rounded-lg border border-slate-700 bg-black">
              <iframe
                src={activeDemo.domainUrl}
                title={activeDemo.title}
                className="h-[520px] w-full bg-white"
                allow="camera; microphone; clipboard-read; clipboard-write"
              />
            </div>
          ) : activeDemo.mode === 'BUILT_IN_METER_OCR' ? (
            <div className="space-y-3">
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                <input
                  value={roomNo}
                  onChange={(e) => setRoomNo(e.target.value)}
                  placeholder="เลขห้อง"
                  className="rounded-lg border border-slate-700 bg-slate-800 px-3 py-2 text-sm text-white"
                />
                <select
                  value={meterType}
                  onChange={(e) => setMeterType(e.target.value as 'WATER' | 'ELECTRIC')}
                  className="rounded-lg border border-slate-700 bg-slate-800 px-3 py-2 text-sm text-white"
                >
                  <option value="WATER">💧 มิเตอร์น้ำ</option>
                  <option value="ELECTRIC">⚡ มิเตอร์ไฟ</option>
                </select>
                <input
                  type="number"
                  value={prevVal}
                  onChange={(e) => setPrevVal(e.target.value)}
                  placeholder="เลขเดิม"
                  className="rounded-lg border border-slate-700 bg-slate-800 px-3 py-2 text-sm text-white"
                />
                <input
                  type="text"
                  inputMode="decimal"
                  value={currVal}
                  onChange={(e) => setCurrVal(e.target.value)}
                  placeholder="เลขใหม่ที่อ่านได้"
                  className="rounded-lg border border-amber-500/50 bg-slate-800 px-3 py-2 font-mono text-sm font-bold text-amber-300"
                />
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <label className="cursor-pointer rounded-lg bg-amber-500 px-4 py-2 text-xs font-bold text-slate-950 hover:bg-amber-400">
                  📸 ถ่ายภาพหน้าปัดมิเตอร์
                  <input
                    type="file"
                    accept="image/*"
                    capture="environment"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) void handleCaptureMeter(f);
                    }}
                  />
                </label>
                <button
                  type="button"
                  onClick={handleSaveMeter}
                  className="rounded-lg bg-emerald-600 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-500"
                >
                  💾 บันทึกตัวเลข
                </button>
                <button
                  type="button"
                  onClick={handleExportMeterCsv}
                  disabled={entries.length === 0}
                  className="rounded-lg bg-slate-700 px-3 py-2 text-xs font-semibold text-white hover:bg-slate-600 disabled:opacity-40"
                >
                  📥 โหลด CSV ({entries.length})
                </button>
              </div>

              {ocrMsg && <p className="text-xs text-amber-300">{ocrMsg}</p>}
              <canvas ref={canvasRef} className="hidden" />
              {photoPreview && (
                <img src={photoPreview} alt="Meter" className="max-h-36 rounded-lg border border-slate-700" />
              )}

              {entries.length > 0 && (
                <div className="max-h-44 overflow-auto rounded-lg border border-slate-800">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-slate-800 text-slate-300">
                      <tr>
                        <th className="p-2">ห้อง</th>
                        <th className="p-2">มิเตอร์</th>
                        <th className="p-2">เดิม → ใหม่</th>
                        <th className="p-2">หน่วยใช้</th>
                        <th className="p-2">เวลา</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-800">
                      {entries.map((item) => (
                        <tr key={item.id}>
                          <td className="p-2 font-bold">{item.roomNo}</td>
                          <td className="p-2">{item.meterType === 'WATER' ? 'น้ำ' : 'ไฟ'}</td>
                          <td className="p-2 font-mono">{item.prevVal} → {item.currVal}</td>
                          <td className="p-2 font-mono font-bold text-emerald-400">{item.usage}</td>
                          <td className="p-2 text-slate-400">{item.recordedAt}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          ) : (
            <div className="rounded-lg border border-dashed border-slate-700 p-6 text-center text-xs text-slate-400">
              กดปุ่ม <strong>"🌐 เปิดโดเมนเต็มจอ"</strong> ด้านบนเพื่อทดลองใช้งานแอปนี้
            </div>
          )}
        </div>
      )}
    </section>
  );
};
