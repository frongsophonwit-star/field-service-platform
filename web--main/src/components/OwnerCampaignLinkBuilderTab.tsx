import { useMemo, useState } from 'react';
import { Check, Copy, Link2, Megaphone, Sparkles } from 'lucide-react';
import { SolutionTierId } from '../data/solutionPackagesData';
import {
  buildCampaignLinkAndCta,
  CampaignBusinessVertical,
  CampaignDemoShortcut,
  CampaignSourceChannel,
} from '../utils/campaignFunnelLogic';

interface CampaignPreset {
  id: string;
  label: string;
  source: CampaignSourceChannel;
  vertical: CampaignBusinessVertical;
  plan: SolutionTierId;
  demo: CampaignDemoShortcut | '';
  campaignTag: string;
}

const FLAGSHIP_PRESETS: CampaignPreset[] = [
  {
    id: 'preset-bldg-tiktok',
    label: 'คลิปงานอาคาร · TikTok → Starter + เดโม staff-main',
    source: 'tiktok',
    vertical: 'building',
    plan: 'starter',
    demo: 'staff',
    campaignTag: 'clip-building-staff',
  },
  {
    id: 'preset-diag-yt',
    label: 'คลิปวิเคราะห์หน้างาน · YouTube → Pro + วิเคราะห์หน้างาน',
    source: 'youtube',
    vertical: 'general',
    plan: 'pro',
    demo: 'diag',
    campaignTag: 'clip-field-diag',
  },
  {
    id: 'preset-obd2-fb',
    label: 'คลิปสแกนรถ OBD2 · Facebook → Enterprise + เดโม OBD2',
    source: 'fb',
    vertical: 'auto',
    plan: 'enterprise',
    demo: 'obd2',
    campaignTag: 'clip-obd2-auto',
  },
];

function getDefaultBaseUrl(): string {
  if (typeof window !== 'undefined' && window.location.origin) {
    return `${window.location.origin}${window.location.pathname}`;
  }
  return 'https://example.com/';
}

export function OwnerCampaignLinkBuilderTab() {
  const [baseUrl, setBaseUrl] = useState<string>(() => getDefaultBaseUrl());
  const [source, setSource] = useState<CampaignSourceChannel>('tiktok');
  const [vertical, setVertical] = useState<CampaignBusinessVertical>('building');
  const [plan, setPlan] = useState<SolutionTierId>('starter');
  const [demo, setDemo] = useState<CampaignDemoShortcut | ''>('staff');
  const [campaignTag, setCampaignTag] = useState('clip-building-01');
  const [copiedKey, setCopiedKey] = useState<'url' | 'cta' | null>(null);

  const generated = useMemo(
    () =>
      buildCampaignLinkAndCta({
        baseUrl,
        source,
        vertical,
        plan,
        demo,
        campaignTag,
      }),
    [baseUrl, source, vertical, plan, demo, campaignTag]
  );

  const applyPreset = (preset: CampaignPreset) => {
    setSource(preset.source);
    setVertical(preset.vertical);
    setPlan(preset.plan);
    setDemo(preset.demo);
    setCampaignTag(preset.campaignTag);
  };

  const handleCopy = async (kind: 'url' | 'cta', value: string) => {
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(value);
      }
    } catch {
      // Ignore clipboard restriction
    }
    setCopiedKey(kind);
    window.setTimeout(() => setCopiedKey(null), 2400);
  };

  return (
    <div data-testid="owner-campaign-link-builder" className="space-y-6">
      {/* Header */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1 max-w-2xl">
            <h3 className="text-base font-bold text-navy-900 flex items-center gap-2">
              <Megaphone className="w-4 h-4 text-blue-800" aria-hidden="true" />
              <span>ศูนย์สร้างลิงก์แคมเปญ &amp; ข้อความ CTA ใต้คลิปสาธิต (Owner Only)</span>
            </h3>
            <p className="text-xs text-slate-600 leading-relaxed">
              สร้างลิงก์ UTM แบบปลอดภัยสำหรับแปะใต้คลิป TikTok, YouTube, Facebook หรือ LINE OA
              เมื่อลูกค้ากดเข้ามา ระบบจะพาไปเคสที่ตรงสายงาน ไฮไลต์แพ็กเกจ เปิดเดโมอัตโนมัติ และแนบข้อมูลที่มาเข้าฟอร์มขอใบเสนอราคาทันที
            </p>
          </div>
          <span className="text-[11px] font-mono text-slate-500">
            Allowlist Validated · Zero Secrets
          </span>
        </div>

        {/* Quick Flagship Presets */}
        <div className="space-y-2 pt-2 border-t border-slate-100">
          <p className="text-xs font-semibold text-slate-700">ชุดตั้งค่าด่วนสำหรับ 3 สายคอนเทนต์หลัก</p>
          <div className="flex flex-wrap gap-2">
            {FLAGSHIP_PRESETS.map((preset) => (
              <button
                key={preset.id}
                type="button"
                data-testid={`campaign-preset-${preset.id}`}
                onClick={() => applyPreset(preset)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-navy-900 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-lg transition-colors whitespace-nowrap"
              >
                <Sparkles className="w-3.5 h-3.5 text-blue-800" aria-hidden="true" />
                <span>{preset.label}</span>
              </button>
            ))}
          </div>
        </div>

        {/* Parameter Controls */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 pt-2 border-t border-slate-100 text-xs">
          <div>
            <label htmlFor="camp-source" className="block font-semibold text-slate-700 mb-1.5">
              ช่องทางคอนเทนต์ (source)
            </label>
            <select
              id="camp-source"
              data-testid="campaign-source-select"
              value={source}
              onChange={(e) => setSource(e.target.value as CampaignSourceChannel)}
              className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg"
            >
              <option value="tiktok">TikTok (source=tiktok)</option>
              <option value="youtube">YouTube (source=youtube)</option>
              <option value="fb">Facebook (source=fb)</option>
              <option value="line">LINE OA (source=line)</option>
            </select>
          </div>

          <div>
            <label htmlFor="camp-vertical" className="block font-semibold text-slate-700 mb-1.5">
              สายงานกลุ่มเป้าหมาย (vertical)
            </label>
            <select
              id="camp-vertical"
              data-testid="campaign-vertical-select"
              value={vertical}
              onChange={(e) => setVertical(e.target.value as CampaignBusinessVertical)}
              className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg"
            >
              <option value="building">งานอาคาร / นิติบุคคล / MEP (building)</option>
              <option value="general">ช่างบริการ / วิเคราะห์หน้างาน (general)</option>
              <option value="auto">อู่ซ่อมรถ / มอเตอร์ไซค์ OBD2 (auto)</option>
            </select>
          </div>

          <div>
            <label htmlFor="camp-plan" className="block font-semibold text-slate-700 mb-1.5">
              แพ็กเกจเป้าหมายที่ต้องการไฮไลต์ (plan)
            </label>
            <select
              id="camp-plan"
              data-testid="campaign-plan-select"
              value={plan}
              onChange={(e) => setPlan(e.target.value as SolutionTierId)}
              className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg"
            >
              <option value="starter">Starter — Core staff-main (starter)</option>
              <option value="pro">Pro — Core + วิเคราะห์หน้างาน (pro)</option>
              <option value="enterprise">Field &amp; Auto / Enterprise (enterprise)</option>
            </select>
          </div>

          <div>
            <label htmlFor="camp-demo" className="block font-semibold text-slate-700 mb-1.5">
              เปิดเดโมอัตโนมัติเมื่อกดลิงก์ (demo)
            </label>
            <select
              id="camp-demo"
              data-testid="campaign-demo-select"
              value={demo}
              onChange={(e) => setDemo(e.target.value as CampaignDemoShortcut | '')}
              className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg"
            >
              <option value="">ไม่เปิดเดโมทันที (เลื่อนไปดูเคสและแพ็กเกจก่อน)</option>
              <option value="staff">เปิดเดโม staff-main (demo=staff)</option>
              <option value="diag">เปิดเดโมวิเคราะห์หน้างาน (demo=diag)</option>
              <option value="obd2">เปิดเดโม OBD2 / MotoDiag (demo=obd2)</option>
            </select>
          </div>

          <div>
            <label htmlFor="camp-tag" className="block font-semibold text-slate-700 mb-1.5">
              รหัสชื่อคลิป/แคมเปญ (campaign · ไม่บังคับ)
            </label>
            <input
              id="camp-tag"
              type="text"
              maxLength={48}
              value={campaignTag}
              onChange={(e) => setCampaignTag(e.target.value)}
              placeholder="เช่น clip-hvac-01"
              className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg font-mono"
            />
          </div>

          <div>
            <label htmlFor="camp-base-url" className="block font-semibold text-slate-700 mb-1.5">
              URL หน้าเว็บหลัก (Base URL)
            </label>
            <input
              id="camp-base-url"
              type="url"
              value={baseUrl}
              onChange={(e) => setBaseUrl(e.target.value)}
              placeholder="https://your-domain.com/"
              className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg font-mono"
            />
          </div>
        </div>
      </div>

      {/* Output: Validated Link + Ready-to-Paste CTA Copy */}
      {!generated.ok ? (
        <div
          role="alert"
          className="p-4 rounded-xl bg-red-50 border border-red-200 text-xs font-semibold text-red-700"
        >
          {generated.error}
        </div>
      ) : (
        <div className="bg-white border border-slate-200 rounded-xl divide-y divide-slate-200 overflow-hidden">
          <div className="p-5 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-xs font-bold text-navy-900">
                <Link2 className="w-4 h-4 text-blue-800" aria-hidden="true" />
                <span>ลิงก์แคมเปญพร้อมใช้งาน (Deep-Link URL)</span>
              </span>
              <button
                type="button"
                data-testid="campaign-copy-url-btn"
                onClick={() => void handleCopy('url', generated.url || '')}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-navy-900 hover:bg-navy-800 rounded-lg transition-colors whitespace-nowrap"
              >
                {copiedKey === 'url' ? (
                  <Check className="w-3.5 h-3.5 text-emerald-300" aria-hidden="true" />
                ) : (
                  <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                )}
                <span>{copiedKey === 'url' ? 'คัดลอกลิงก์แล้ว' : 'คัดลอกลิงก์แคมเปญ'}</span>
              </button>
            </div>
            <p
              data-testid="campaign-generated-url"
              className="p-3 rounded-lg bg-slate-50 border border-slate-200 font-mono text-xs text-blue-900 break-all"
            >
              {generated.url}
            </p>
          </div>

          <div className="p-5 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-bold text-navy-900">
                ข้อความ CTA พร้อมลิงก์ (คัดลอกแปะใต้คลิป/โพสต์ได้ทันที)
              </span>
              <button
                type="button"
                data-testid="campaign-copy-cta-btn"
                onClick={() => void handleCopy('cta', generated.ctaCopyTh || '')}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-navy-900 bg-slate-100 hover:bg-slate-200 border border-slate-300 rounded-lg transition-colors whitespace-nowrap"
              >
                {copiedKey === 'cta' ? (
                  <Check className="w-3.5 h-3.5 text-emerald-700" aria-hidden="true" />
                ) : (
                  <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                )}
                <span>{copiedKey === 'cta' ? 'คัดลอกข้อความ CTA แล้ว' : 'คัดลอกข้อความ CTA พร้อมลิงก์'}</span>
              </button>
            </div>
            <pre
              data-testid="campaign-generated-cta"
              className="p-3.5 rounded-lg bg-slate-50 border border-slate-200 text-xs text-slate-800 whitespace-pre-wrap font-sans leading-relaxed"
            >
              {generated.ctaCopyTh}
            </pre>
          </div>
        </div>
      )}
    </div>
  );
}
