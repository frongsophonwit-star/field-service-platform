import { FormEvent, useState } from 'react';
import {
  Check,
  CheckSquare,
  Copy,
  ExternalLink,
  Kanban,
  Link2,
  Plus,
  QrCode,
  RotateCcw,
  Square,
  Trash2,
  Wrench,
  X,
} from 'lucide-react';
import {
  AppLauncherCategory,
  AppLauncherItem,
  computeMilestoneTotals,
  MilestonePaymentItem,
  PIPELINE_STAGES,
  PipelineJobItem,
  PipelineStage,
  SetupTemplateItem,
  SupportBillingType,
  SupportTicketItem,
  SupportTicketStatus,
} from '../utils/hubLogic';
import { getTodayIsoDate } from '../utils/saasControlLogic';
import { PaymentProfile } from '../utils/ownerWorkspaceLogic';
import { buildPromptPayPayload, formatPromptPayDisplay } from '../utils/promptPay';
import { QrCodeSvg } from './QrCodeSvg';

function formatThb(amount: number): string {
  return `฿${(Number(amount) || 0).toLocaleString('th-TH')}`;
}

async function copyText(text: string): Promise<void> {
  try {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      await navigator.clipboard.writeText(text);
      return;
    }
  } catch {
    // Fallback
  }
  const ta = document.createElement('textarea');
  ta.value = text;
  ta.style.position = 'fixed';
  ta.style.opacity = '0';
  document.body.appendChild(ta);
  ta.select();
  document.execCommand('copy');
  document.body.removeChild(ta);
}

/* ============================================================================
   1. JOB & SETUP PIPELINE BOARD (5 STAGES)
   ============================================================================ */

interface PipelineBoardPanelProps {
  jobs: PipelineJobItem[];
  onAddJob: (draft: Omit<PipelineJobItem, 'id'>) => { ok: boolean; error?: string };
  onMoveStage: (id: string, stage: PipelineStage) => void;
  onDeleteJob: (id: string) => void;
}

const STAGE_ACCENTS: Record<PipelineStage, string> = {
  LEAD: 'text-slate-700 border-slate-200 bg-slate-50',
  DEPOSIT_PAID: 'text-blue-800 border-blue-200 bg-blue-50/60',
  SETTING_UP: 'text-amber-800 border-amber-200 bg-amber-50/60',
  DELIVERED: 'text-emerald-800 border-emerald-200 bg-emerald-50/60',
  MA_SUPPORT: 'text-navy-900 border-slate-300 bg-slate-100',
};

export function PipelineBoardPanel({
  jobs,
  onAddJob,
  onMoveStage,
  onDeleteJob,
}: PipelineBoardPanelProps) {
  const [stageFilter, setStageFilter] = useState<'ALL' | PipelineStage>('ALL');
  const [formOpen, setFormOpen] = useState(false);
  const [clientName, setClientName] = useState('');
  const [jobTitle, setJobTitle] = useState('');
  const [dealType, setDealType] = useState<PipelineJobItem['dealType']>('ขายขาด');
  const [budgetThb, setBudgetThb] = useState(18500);
  const [stage, setStage] = useState<PipelineStage>('LEAD');
  const [dueDate, setDueDate] = useState(getTodayIsoDate());
  const [notes, setNotes] = useState('');
  const [error, setError] = useState<string | null>(null);

  const visibleJobs =
    stageFilter === 'ALL' ? jobs : jobs.filter((j) => j.stage === stageFilter);

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const res = onAddJob({
      clientName,
      jobTitle,
      dealType,
      budgetThb,
      stage,
      dueDate,
      notes,
    });
    if (!res.ok) {
      setError(res.error || 'กรุณาตรวจสอบข้อมูลงาน');
      return;
    }
    setClientName('');
    setJobTitle('');
    setBudgetThb(18500);
    setNotes('');
    setError(null);
    setFormOpen(false);
  };

  return (
    <div data-testid="owner-pipeline-panel" className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-start gap-2.5">
          <Kanban className="w-4 h-4 text-blue-800 mt-1 shrink-0" aria-hidden="true" />
          <div>
            <h3 className="font-display text-base font-semibold text-navy-900">
              กระดานคิวงานรับทำเว็บแอป, เซ็ทอัพ และส่งมอบ (Job Pipeline)
            </h3>
            <p className="text-xs text-slate-600 mt-0.5">
              ติดตามลูกค้าตั้งแต่คุยขอบเขต → มัดจำแล้ว → กำลังเซ็ทอัพ → ส่งมอบ → ดูแลซ่อมบำรุง
            </p>
          </div>
        </div>

        <button
          type="button"
          data-testid="pipeline-toggle-add-btn"
          onClick={() => {
            setFormOpen((p) => !p);
            setError(null);
          }}
          className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-navy-900 rounded-lg hover:bg-navy-800 transition-colors whitespace-nowrap"
        >
          <Plus className="w-3.5 h-3.5" aria-hidden="true" />
          <span>{formOpen ? 'ซ่อนฟอร์มเพิ่มคิวงาน' : 'เพิ่มคิวงานใหม่'}</span>
        </button>
      </div>

      {/* 5-Stage KPI Filter Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
        <button
          type="button"
          aria-pressed={stageFilter === 'ALL'}
          onClick={() => setStageFilter('ALL')}
          className={`text-left rounded-lg border px-3.5 py-2.5 transition-colors ${
            stageFilter === 'ALL'
              ? 'border-navy-900 bg-navy-900 text-white'
              : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
          }`}
        >
          <p className="text-[11px] opacity-80">คิวงานทั้งหมด</p>
          <p className="font-mono text-lg font-bold tabular-nums mt-0.5">{jobs.length}</p>
        </button>
        {PIPELINE_STAGES.map((st) => {
          const count = jobs.filter((j) => j.stage === st.key).length;
          const active = stageFilter === st.key;
          return (
            <button
              key={st.key}
              type="button"
              aria-pressed={active}
              onClick={() => setStageFilter(st.key)}
              className={`text-left rounded-lg border px-3.5 py-2.5 transition-colors ${
                active
                  ? 'border-navy-900 bg-navy-900 text-white'
                  : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
              }`}
            >
              <p className="text-[11px] opacity-80 truncate">{st.label}</p>
              <p className="font-mono text-lg font-bold tabular-nums mt-0.5">{count}</p>
            </button>
          );
        })}
      </div>

      {/* Add Pipeline Job Form */}
      {formOpen && (
        <form
          onSubmit={handleSubmit}
          data-testid="pipeline-add-form"
          className="bg-white border border-slate-300 rounded-xl p-5 space-y-4"
          noValidate
        >
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label
                htmlFor="pipe-client"
                className="block text-xs font-semibold text-slate-700 mb-1.5"
              >
                ชื่อลูกค้า / อาคาร / ร้านค้า *
              </label>
              <input
                id="pipe-client"
                type="text"
                required
                value={clientName}
                onChange={(e) => setClientName(e.target.value)}
                placeholder="เช่น ร้านช่างแอร์เจริญกิจ"
                className="w-full px-3.5 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-700"
              />
            </div>

            <div>
              <label
                htmlFor="pipe-title"
                className="block text-xs font-semibold text-slate-700 mb-1.5"
              >
                ชื่องาน / ระบบที่รับทำ *
              </label>
              <input
                id="pipe-title"
                type="text"
                required
                value={jobTitle}
                onChange={(e) => setJobTitle(e.target.value)}
                placeholder="เช่น เว็บแอปรับงานซ่อม + ออกบิล QR พร้อมเพย์"
                className="w-full px-3.5 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-700"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label
                  htmlFor="pipe-deal"
                  className="block text-xs font-semibold text-slate-700 mb-1.5"
                >
                  ประเภทงาน
                </label>
                <select
                  id="pipe-deal"
                  value={dealType}
                  onChange={(e) =>
                    setDealType(e.target.value as PipelineJobItem['dealType'])
                  }
                  className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-700"
                >
                  <option value="ขายขาด">ขายขาด</option>
                  <option value="รายเดือน">รายเดือน</option>
                  <option value="เซ็ทอัพ/ซ่อมบำรุง">เซ็ทอัพ/ซ่อมบำรุง</option>
                </select>
              </div>
              <div>
                <label
                  htmlFor="pipe-budget"
                  className="block text-xs font-semibold text-slate-700 mb-1.5"
                >
                  มูลค่างาน (บาท)
                </label>
                <input
                  id="pipe-budget"
                  type="number"
                  min={0}
                  step={500}
                  value={budgetThb}
                  onChange={(e) => setBudgetThb(Number(e.target.value))}
                  className="w-full px-3 py-2 text-sm font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-700"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label
                  htmlFor="pipe-stage"
                  className="block text-xs font-semibold text-slate-700 mb-1.5"
                >
                  สถานะเริ่มต้น
                </label>
                <select
                  id="pipe-stage"
                  value={stage}
                  onChange={(e) => setStage(e.target.value as PipelineStage)}
                  className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-700"
                >
                  {PIPELINE_STAGES.map((st) => (
                    <option key={st.key} value={st.key}>
                      {st.label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label
                  htmlFor="pipe-due"
                  className="block text-xs font-semibold text-slate-700 mb-1.5"
                >
                  กำหนดนัดหมาย/ส่งมอบ
                </label>
                <input
                  id="pipe-due"
                  type="date"
                  value={dueDate}
                  onChange={(e) => setDueDate(e.target.value)}
                  className="w-full px-3 py-2 text-sm font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-700"
                />
              </div>
            </div>

            <div className="md:col-span-2">
              <label
                htmlFor="pipe-notes"
                className="block text-xs font-semibold text-slate-700 mb-1.5"
              >
                หมายเหตุขั้นตอนถัดไป
              </label>
              <input
                id="pipe-notes"
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="เช่น รอลูกค้าส่งโลโก้และเบอร์พร้อมเพย์เพื่อเซ็ทอัพระบบ"
                className="w-full px-3.5 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-700"
              />
            </div>
          </div>

          {error && (
            <p role="alert" className="text-xs font-medium text-red-700">
              {error}
            </p>
          )}

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
            <button
              type="button"
              onClick={() => setFormOpen(false)}
              className="px-4 py-2 text-xs font-semibold text-slate-600 hover:text-navy-900"
            >
              ยกเลิก
            </button>
            <button
              type="submit"
              data-testid="pipeline-submit-btn"
              className="px-4 py-2 text-xs font-semibold text-white bg-navy-900 rounded-lg hover:bg-navy-800 transition-colors"
            >
              บันทึกเข้ากระดานคิวงาน
            </button>
          </div>
        </form>
      )}

      {/* Pipeline Jobs List */}
      {visibleJobs.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-8 text-center text-sm text-slate-600">
          ยังไม่มีคิวงานในขั้นตอนนี้
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {visibleJobs.map((job) => {
            const stageIdx = PIPELINE_STAGES.findIndex((s) => s.key === job.stage);
            const nextStage =
              stageIdx >= 0 && stageIdx < PIPELINE_STAGES.length - 1
                ? PIPELINE_STAGES[stageIdx + 1]
                : null;
            return (
              <article
                key={job.id}
                data-testid={`pipeline-card-${job.id}`}
                className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between gap-4"
              >
                <div className="space-y-2.5">
                  <div className="flex items-start justify-between gap-3 border-b border-slate-100 pb-3">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                        <span className="font-semibold text-blue-800">{job.dealType}</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-semibold text-navy-900">{job.clientName}</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono">นัด {job.dueDate}</span>
                      </div>
                      <h4 className="font-display text-base font-semibold text-navy-900 mt-1">
                        {job.jobTitle}
                      </h4>
                    </div>
                    <button
                      type="button"
                      onClick={() => onDeleteJob(job.id)}
                      aria-label={`ลบคิวงาน ${job.jobTitle}`}
                      className="inline-flex items-center justify-center w-8 h-8 rounded-lg border border-slate-200 text-slate-500 hover:text-red-700 hover:border-red-200 hover:bg-red-50 transition-colors shrink-0"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  <div className="flex items-baseline justify-between gap-2 text-xs">
                    <span className="text-slate-500">มูลค่างาน</span>
                    <span className="font-mono text-base font-bold text-navy-900 tabular-nums">
                      {formatThb(job.budgetThb)}
                    </span>
                  </div>

                  {job.notes && (
                    <p className="text-xs text-slate-600 leading-relaxed">{job.notes}</p>
                  )}
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-slate-100">
                  <select
                    aria-label={`สถานะคิวงาน ${job.jobTitle}`}
                    value={job.stage}
                    onChange={(e) =>
                      onMoveStage(job.id, e.target.value as PipelineStage)
                    }
                    className={`px-2.5 py-1.5 text-xs font-semibold rounded-lg border focus:outline-none ${STAGE_ACCENTS[job.stage]}`}
                  >
                    {PIPELINE_STAGES.map((st) => (
                      <option key={st.key} value={st.key}>
                        {st.label}
                      </option>
                    ))}
                  </select>

                  {nextStage && (
                    <button
                      type="button"
                      onClick={() => onMoveStage(job.id, nextStage.key)}
                      className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-navy-900 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap"
                    >
                      <span>ขยับไป: {nextStage.label} →</span>
                    </button>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}

/* ============================================================================
   2. MAINTENANCE & SUPPORT TICKET LOG
   ============================================================================ */

interface SupportTicketPanelProps {
  tickets: SupportTicketItem[];
  onAddTicket: (
    draft: Omit<SupportTicketItem, 'id' | 'status' | 'reportedDate'>
  ) => { ok: boolean; error?: string };
  onCycleStatus: (id: string) => void;
  onDeleteTicket: (id: string) => void;
}

const TICKET_STATUS_LABELS: Record<SupportTicketStatus, string> = {
  OPEN: 'เปิดเคส (รอตรวจ)',
  IN_PROGRESS: 'กำลังแก้ไข',
  RESOLVED: 'ปิดงานแล้ว',
};

const TICKET_STATUS_STYLES: Record<SupportTicketStatus, string> = {
  OPEN: 'bg-amber-50 text-amber-800 border-amber-200',
  IN_PROGRESS: 'bg-blue-50 text-blue-800 border-blue-200',
  RESOLVED: 'bg-emerald-50 text-emerald-800 border-emerald-200',
};

const BILLING_TYPE_LABELS: Record<SupportBillingType, string> = {
  WARRANTY_FREE: 'ฟรีในประกัน 30 วัน',
  MA_INCLUDED: 'รวมในสัญญา MA',
  PAID_SERVICE: 'คิดค่าบริการเพิ่ม',
};

export function SupportTicketPanel({
  tickets,
  onAddTicket,
  onCycleStatus,
  onDeleteTicket,
}: SupportTicketPanelProps) {
  const [formOpen, setFormOpen] = useState(false);
  const [clientName, setClientName] = useState('');
  const [appName, setAppName] = useState('');
  const [issueTitle, setIssueTitle] = useState('');
  const [billingType, setBillingType] = useState<SupportBillingType>('WARRANTY_FREE');
  const [feeThb, setFeeThb] = useState(1500);
  const [resolutionNote, setResolutionNote] = useState('');
  const [error, setError] = useState<string | null>(null);

  const openCount = tickets.filter((t) => t.status !== 'RESOLVED').length;

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const res = onAddTicket({
      clientName,
      appName,
      issueTitle,
      billingType,
      feeThb: billingType === 'PAID_SERVICE' ? feeThb : 0,
      resolutionNote,
    });
    if (!res.ok) {
      setError(res.error || 'กรุณาตรวจสอบรายละเอียดเคสซ่อมบำรุง');
      return;
    }
    setClientName('');
    setAppName('');
    setIssueTitle('');
    setResolutionNote('');
    setFeeThb(1500);
    setError(null);
    setFormOpen(false);
  };

  return (
    <div data-testid="owner-support-panel" className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-start gap-2.5">
          <Wrench className="w-4 h-4 text-blue-800 mt-1 shrink-0" aria-hidden="true" />
          <div>
            <h3 className="font-display text-base font-semibold text-navy-900">
              สมุดแจ้งซ่อม แก้บั๊ก และบริการหลังการขาย (Support &amp; Maintenance Log)
            </h3>
            <p className="text-xs text-slate-600 mt-0.5">
              เคสค้างดำเนินการ {openCount} รายการ · แยกชัดเจนระหว่างงานแก้ฟรีในประกัน, สัญญา MA และงานคิดค่าบริการเพิ่ม
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => {
            setFormOpen((p) => !p);
            setError(null);
          }}
          className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-navy-900 rounded-lg hover:bg-navy-800 transition-colors whitespace-nowrap"
        >
          <Plus className="w-3.5 h-3.5" aria-hidden="true" />
          <span>{formOpen ? 'ซ่อนฟอร์มบันทึกเคส' : 'เปิดเคสแจ้งซ่อม / แก้บั๊ก'}</span>
        </button>
      </div>

      {formOpen && (
        <form
          onSubmit={handleSubmit}
          className="bg-white border border-slate-300 rounded-xl p-5 space-y-4"
          noValidate
        >
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label
                htmlFor="tk-client"
                className="block text-xs font-semibold text-slate-700 mb-1.5"
              >
                ชื่อลูกค้า *
              </label>
              <input
                id="tk-client"
                type="text"
                required
                value={clientName}
                onChange={(e) => setClientName(e.target.value)}
                placeholder="เช่น Galaxy Place"
                className="w-full px-3.5 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-700"
              />
            </div>

            <div>
              <label
                htmlFor="tk-app"
                className="block text-xs font-semibold text-slate-700 mb-1.5"
              >
                ชื่อระบบ / แอป
              </label>
              <input
                id="tk-app"
                type="text"
                value={appName}
                onChange={(e) => setAppName(e.target.value)}
                placeholder="เช่น ระบบงานช่าง - Galaxy STAFF Service"
                className="w-full px-3.5 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-700"
              />
            </div>

            <div className="md:col-span-2">
              <label
                htmlFor="tk-issue"
                className="block text-xs font-semibold text-slate-700 mb-1.5"
              >
                รายละเอียดปัญหา / งานที่ลูกค้าขอให้ปรับปรุง *
              </label>
              <input
                id="tk-issue"
                type="text"
                required
                value={issueTitle}
                onChange={(e) => setIssueTitle(e.target.value)}
                placeholder="เช่น เพิ่มช่องเบอร์ติดต่อห้องพักในใบแจ้งซ่อม PDF"
                className="w-full px-3.5 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-700"
              />
            </div>

            <div>
              <label
                htmlFor="tk-billing"
                className="block text-xs font-semibold text-slate-700 mb-1.5"
              >
                ประเภทการคิดค่าบริการ
              </label>
              <select
                id="tk-billing"
                value={billingType}
                onChange={(e) =>
                  setBillingType(e.target.value as SupportBillingType)
                }
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-700"
              >
                <option value="WARRANTY_FREE">ฟรีในประกัน 30 วัน</option>
                <option value="MA_INCLUDED">รวมในสัญญา MA</option>
                <option value="PAID_SERVICE">คิดค่าบริการเพิ่ม</option>
              </select>
            </div>

            {billingType === 'PAID_SERVICE' ? (
              <div>
                <label
                  htmlFor="tk-fee"
                  className="block text-xs font-semibold text-slate-700 mb-1.5"
                >
                  ค่าบริการ (บาท)
                </label>
                <input
                  id="tk-fee"
                  type="number"
                  min={0}
                  step={100}
                  value={feeThb}
                  onChange={(e) => setFeeThb(Number(e.target.value))}
                  className="w-full px-3 py-2 text-sm font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-700"
                />
              </div>
            ) : (
              <div>
                <label
                  htmlFor="tk-note"
                  className="block text-xs font-semibold text-slate-700 mb-1.5"
                >
                  บันทึกแนวทางแก้ไข
                </label>
                <input
                  id="tk-note"
                  type="text"
                  value={resolutionNote}
                  onChange={(e) => setResolutionNote(e.target.value)}
                  placeholder="ระบุวิธีแก้หรือผลการทดสอบ"
                  className="w-full px-3.5 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-700"
                />
              </div>
            )}
          </div>

          {error && (
            <p role="alert" className="text-xs font-medium text-red-700">
              {error}
            </p>
          )}

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
            <button
              type="button"
              onClick={() => setFormOpen(false)}
              className="px-4 py-2 text-xs font-semibold text-slate-600 hover:text-navy-900"
            >
              ยกเลิก
            </button>
            <button
              type="submit"
              className="px-4 py-2 text-xs font-semibold text-white bg-navy-900 rounded-lg hover:bg-navy-800 transition-colors"
            >
              บันทึกเคสซ่อมบำรุง
            </button>
          </div>
        </form>
      )}

      {tickets.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-8 text-center text-sm text-slate-600">
          ยังไม่มีเคสแจ้งซ่อมหรือปรับปรุงระบบ
        </div>
      ) : (
        <div className="space-y-3">
          {tickets.map((tk) => (
            <article
              key={tk.id}
              data-testid={`support-ticket-${tk.id}`}
              className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
            >
              <div className="space-y-1 min-w-0">
                <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                  <span className="font-semibold text-navy-900">{tk.clientName}</span>
                  <span aria-hidden="true">·</span>
                  <span>{tk.appName}</span>
                  <span aria-hidden="true">·</span>
                  <span className="font-semibold text-blue-800">
                    {BILLING_TYPE_LABELS[tk.billingType]}
                    {tk.billingType === 'PAID_SERVICE' && tk.feeThb > 0
                      ? ` (${formatThb(tk.feeThb)})`
                      : ''}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono">{tk.reportedDate}</span>
                </div>
                <h4 className="font-display text-sm font-semibold text-navy-900">
                  {tk.issueTitle}
                </h4>
                {tk.resolutionNote && (
                  <p className="text-xs text-slate-600">บันทึก: {tk.resolutionNote}</p>
                )}
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => onCycleStatus(tk.id)}
                  title="คลิกเพื่อเปลี่ยนสถานะเคส"
                  className={`px-3 py-1.5 text-xs font-semibold rounded-lg border transition-colors whitespace-nowrap ${TICKET_STATUS_STYLES[tk.status]}`}
                >
                  {TICKET_STATUS_LABELS[tk.status]}
                </button>
                <button
                  type="button"
                  onClick={() => onDeleteTicket(tk.id)}
                  aria-label={`ลบเคส ${tk.issueTitle}`}
                  className="inline-flex items-center justify-center w-8 h-8 rounded-lg border border-slate-200 text-slate-500 hover:text-red-700 hover:border-red-200 hover:bg-red-50 transition-colors"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}

/* ============================================================================
   3. MILESTONE PAYMENTS TRACKER + INLINE PROMPTPAY QR PREVIEW
   ============================================================================ */

interface MilestonePaymentsPanelProps {
  milestones: MilestonePaymentItem[];
  paymentProfile: PaymentProfile;
  onAddMilestone: (
    draft: Omit<MilestonePaymentItem, 'id' | 'status' | 'paidAt'>
  ) => { ok: boolean; error?: string };
  onTogglePaid: (id: string) => void;
  onDeleteMilestone: (id: string) => void;
}

export function MilestonePaymentsPanel({
  milestones,
  paymentProfile,
  onAddMilestone,
  onTogglePaid,
  onDeleteMilestone,
}: MilestonePaymentsPanelProps) {
  const [formOpen, setFormOpen] = useState(false);
  const [clientName, setClientName] = useState('');
  const [projectTitle, setProjectTitle] = useState('');
  const [label, setLabel] = useState('งวดที่ 1: มัดจำเริ่มงาน (50%)');
  const [amountThb, setAmountThb] = useState(9250);
  const [dueDate, setDueDate] = useState(getTodayIsoDate());
  const [error, setError] = useState<string | null>(null);
  const [qrTarget, setQrTarget] = useState<MilestonePaymentItem | null>(null);

  const totals = computeMilestoneTotals(milestones);

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const res = onAddMilestone({
      clientName,
      projectTitle,
      label,
      amountThb,
      dueDate,
    });
    if (!res.ok) {
      setError(res.error || 'กรุณาตรวจสอบข้อมูลงวดชำระ');
      return;
    }
    setClientName('');
    setProjectTitle('');
    setLabel('งวดถัดไป: วันส่งมอบงาน (50%)');
    setAmountThb(9250);
    setError(null);
    setFormOpen(false);
  };

  const activeQrPayload =
    qrTarget && paymentProfile.promptPayId
      ? buildPromptPayPayload(paymentProfile.promptPayId, qrTarget.amountThb)
      : null;

  return (
    <div data-testid="owner-milestones-panel" className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="font-display text-base font-semibold text-navy-900">
            ตารางแบ่งงวดชำระเงิน (Milestone Payments · มัดจำ / ส่งมอบ + QR พร้อมเพย์)
          </h3>
          <p className="text-xs text-slate-600 mt-0.5">
            รับแล้ว{' '}
            <strong className="font-mono text-emerald-700 tabular-nums">
              {formatThb(totals.paidThb)}
            </strong>{' '}
            ({totals.paidCount} งวด) · ค้างรับ{' '}
            <strong className="font-mono text-amber-700 tabular-nums">
              {formatThb(totals.pendingThb)}
            </strong>{' '}
            ({totals.pendingCount} งวด)
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            setFormOpen((p) => !p);
            setError(null);
          }}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-navy-900 rounded-lg hover:bg-navy-800 transition-colors whitespace-nowrap"
        >
          <Plus className="w-3.5 h-3.5" aria-hidden="true" />
          <span>{formOpen ? 'ซ่อนฟอร์มงวดชำระ' : 'เพิ่มงวดชำระใหม่'}</span>
        </button>
      </div>

      {formOpen && (
        <form
          onSubmit={handleSubmit}
          className="bg-white border border-slate-300 rounded-xl p-5 space-y-4"
          noValidate
        >
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
            <div>
              <label
                htmlFor="ms-client"
                className="block text-xs font-semibold text-slate-700 mb-1"
              >
                ชื่อลูกค้า *
              </label>
              <input
                id="ms-client"
                type="text"
                required
                value={clientName}
                onChange={(e) => setClientName(e.target.value)}
                placeholder="เช่น อาคารเดอะเรสซิเดนซ์"
                className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-700"
              />
            </div>
            <div>
              <label
                htmlFor="ms-proj"
                className="block text-xs font-semibold text-slate-700 mb-1"
              >
                ชื่อโครงการ *
              </label>
              <input
                id="ms-proj"
                type="text"
                required
                value={projectTitle}
                onChange={(e) => setProjectTitle(e.target.value)}
                placeholder="เช่น ระบบแจ้งซ่อม + POS"
                className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-700"
              />
            </div>
            <div>
              <label
                htmlFor="ms-label"
                className="block text-xs font-semibold text-slate-700 mb-1"
              >
                ชื่องวดชำระ *
              </label>
              <input
                id="ms-label"
                type="text"
                required
                value={label}
                onChange={(e) => setLabel(e.target.value)}
                className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-700"
              />
            </div>
            <div>
              <label
                htmlFor="ms-amt"
                className="block text-xs font-semibold text-slate-700 mb-1"
              >
                ยอดเงินงวดนี้ (บาท) *
              </label>
              <input
                id="ms-amt"
                type="number"
                min={1}
                step={100}
                value={amountThb}
                onChange={(e) => setAmountThb(Number(e.target.value))}
                className="w-full px-3 py-2 text-xs font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-700"
              />
            </div>
            <div>
              <label
                htmlFor="ms-due"
                className="block text-xs font-semibold text-slate-700 mb-1"
              >
                กำหนดชำระ
              </label>
              <input
                id="ms-due"
                type="date"
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
                className="w-full px-3 py-2 text-xs font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-700"
              />
            </div>
          </div>

          {error && (
            <p role="alert" className="text-xs font-medium text-red-700">
              {error}
            </p>
          )}

          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => setFormOpen(false)}
              className="px-3 py-1.5 text-xs font-semibold text-slate-600 hover:text-navy-900"
            >
              ยกเลิก
            </button>
            <button
              type="submit"
              className="px-4 py-1.5 text-xs font-semibold text-white bg-navy-900 rounded-lg hover:bg-navy-800 transition-colors"
            >
              บันทึกงวดชำระ
            </button>
          </div>
        </form>
      )}

      {/* Inline PromptPay QR Card when user clicks QR on a milestone */}
      {qrTarget && (
        <div
          data-testid="milestone-qr-box"
          className="bg-slate-50 border border-blue-200 rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
        >
          <div className="flex items-center gap-4">
            <div className="bg-white border border-slate-200 p-2 rounded-lg shrink-0">
              {activeQrPayload ? (
                <QrCodeSvg
                  value={activeQrPayload}
                  size={104}
                  label={`QR พร้อมเพย์ ${qrTarget.label}`}
                />
              ) : (
                <div className="w-[104px] h-[104px] flex items-center justify-center text-[11px] text-slate-500 text-center">
                  ตั้งค่าพร้อมเพย์ในแท็บการเงิน
                </div>
              )}
            </div>
            <div className="space-y-1 text-xs">
              <p className="font-semibold text-blue-800">
                QR พร้อมเพย์ระบุยอดอัตโนมัติ (แคปส่งลูกค้าทาง LINE ได้ทันที)
              </p>
              <p className="font-display text-sm font-semibold text-navy-900">
                {qrTarget.clientName} · {qrTarget.label}
              </p>
              <p className="font-mono text-lg font-bold text-navy-900 tabular-nums">
                {formatThb(qrTarget.amountThb)}
              </p>
              <p className="font-mono text-slate-600">
                บัญชี: {paymentProfile.accountName} (
                {paymentProfile.promptPayId
                  ? formatPromptPayDisplay(paymentProfile.promptPayId)
                  : 'ยังไม่ระบุพร้อมเพย์'}
                )
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setQrTarget(null)}
            aria-label="ปิดหน้าต่าง QR งวดชำระ"
            className="inline-flex items-center gap-1 self-start sm:self-center px-3 py-1.5 text-xs font-semibold text-slate-600 bg-white border border-slate-300 rounded-lg hover:text-navy-900"
          >
            <X className="w-3.5 h-3.5" aria-hidden="true" />
            <span>ปิด QR</span>
          </button>
        </div>
      )}

      {/* Milestones Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        {milestones.length === 0 ? (
          <div className="p-6 text-center text-sm text-slate-600">
            ยังไม่มีรายการงวดชำระเงิน
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                <tr>
                  <th className="py-3 px-4 font-semibold">ลูกค้า / โครงการ</th>
                  <th className="py-3 px-4 font-semibold">งวดชำระ / กำหนดวัน</th>
                  <th className="py-3 px-4 font-semibold text-right">ยอดเงิน</th>
                  <th className="py-3 px-4 font-semibold">สถานะ</th>
                  <th className="py-3 px-4 font-semibold text-right">QR &amp; จัดการ</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {milestones.map((m) => {
                  const isPaid = m.status === 'PAID';
                  return (
                    <tr key={m.id} className="hover:bg-slate-50/70">
                      <td className="py-3 px-4">
                        <p className="font-semibold text-navy-900">{m.clientName}</p>
                        <p className="text-slate-600 mt-0.5">{m.projectTitle}</p>
                      </td>
                      <td className="py-3 px-4">
                        <p className="font-medium text-slate-800">{m.label}</p>
                        <p className="font-mono text-slate-500 mt-0.5">
                          กำหนด {m.dueDate}
                          {m.paidAt ? ` · รับเมื่อ ${m.paidAt}` : ''}
                        </p>
                      </td>
                      <td className="py-3 px-4 text-right font-mono font-bold text-navy-900 tabular-nums whitespace-nowrap">
                        {formatThb(m.amountThb)}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => onTogglePaid(m.id)}
                          className={`px-2.5 py-1 rounded-md font-semibold border transition-colors ${
                            isPaid
                              ? 'bg-emerald-50 text-emerald-800 border-emerald-200 hover:bg-emerald-100'
                              : 'bg-amber-50 text-amber-800 border-amber-200 hover:bg-amber-100'
                          }`}
                        >
                          {isPaid ? 'รับเงินแล้ว (PAID)' : 'รอชำระ (PENDING)'}
                        </button>
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            data-testid={`milestone-qr-btn-${m.id}`}
                            onClick={() => setQrTarget(m)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-blue-800 bg-blue-50 border border-blue-200 hover:bg-blue-100 rounded-lg transition-colors"
                          >
                            <QrCode className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>QR รับเงิน</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => onDeleteMilestone(m.id)}
                            aria-label={`ลบงวดชำระ ${m.label}`}
                            className="inline-flex items-center justify-center w-8 h-8 rounded-lg border border-slate-200 text-slate-500 hover:text-red-700 hover:border-red-200 hover:bg-red-50 transition-colors"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}

/* ============================================================================
   4. PERSONAL APP LAUNCHER & REUSABLE SETUP CHECKLIST TEMPLATES
   ============================================================================ */

interface AppLauncherAndTemplatesPanelProps {
  appLinks: AppLauncherItem[];
  setupTemplates: SetupTemplateItem[];
  onAddAppLink: (draft: Omit<AppLauncherItem, 'id'>) => { ok: boolean; error?: string };
  onDeleteAppLink: (id: string) => void;
  onToggleTemplateStep: (templateId: string, stepId: string) => void;
  onResetTemplateSteps: (templateId: string) => void;
  onAddSetupTemplate: (draft: {
    title: string;
    category: string;
    stepsText: string;
  }) => { ok: boolean; error?: string };
  onDeleteSetupTemplate: (id: string) => void;
}

const LAUNCHER_CATEGORIES: AppLauncherCategory[] = [
  'เว็บแอปของฉัน',
  'ระบบลูกค้า',
  'คู่มือ & เอกสาร',
  'เครื่องมือเซ็ทอัพ',
];

export function AppLauncherAndTemplatesPanel({
  appLinks,
  setupTemplates,
  onAddAppLink,
  onDeleteAppLink,
  onToggleTemplateStep,
  onResetTemplateSteps,
  onAddSetupTemplate,
  onDeleteSetupTemplate,
}: AppLauncherAndTemplatesPanelProps) {
  // App Launcher state
  const [catFilter, setCatFilter] = useState<'ALL' | AppLauncherCategory>('ALL');
  const [linkFormOpen, setLinkFormOpen] = useState(false);
  const [linkName, setLinkName] = useState('');
  const [linkCat, setLinkCat] = useState<AppLauncherCategory>('เว็บแอปของฉัน');
  const [linkUrl, setLinkUrl] = useState('');
  const [linkNote, setLinkNote] = useState('');
  const [linkError, setLinkError] = useState<string | null>(null);

  // Setup Template state
  const [tplFormOpen, setTplFormOpen] = useState(false);
  const [tplTitle, setTplTitle] = useState('');
  const [tplCategory, setTplCategory] = useState('เซ็ทอัพเว็บแอป');
  const [tplStepsText, setTplStepsText] = useState('');
  const [tplError, setTplError] = useState<string | null>(null);
  const [copiedTplId, setCopiedTplId] = useState<string | null>(null);

  const visibleLinks =
    catFilter === 'ALL'
      ? appLinks
      : appLinks.filter((l) => l.category === catFilter);

  const handleLinkSubmit = (e: FormEvent) => {
    e.preventDefault();
    const res = onAddAppLink({
      name: linkName,
      category: linkCat,
      url: linkUrl,
      note: linkNote,
    });
    if (!res.ok) {
      setLinkError(res.error || 'กรุณาตรวจสอบชื่อและลิงก์');
      return;
    }
    setLinkName('');
    setLinkUrl('');
    setLinkNote('');
    setLinkError(null);
    setLinkFormOpen(false);
  };

  const handleTplSubmit = (e: FormEvent) => {
    e.preventDefault();
    const res = onAddSetupTemplate({
      title: tplTitle,
      category: tplCategory,
      stepsText: tplStepsText,
    });
    if (!res.ok) {
      setTplError(res.error || 'กรุณาตรวจสอบชื่อและขั้นตอนเช็กลิสต์');
      return;
    }
    setTplTitle('');
    setTplStepsText('');
    setTplError(null);
    setTplFormOpen(false);
  };

  const handleCopyChecklist = async (tpl: SetupTemplateItem) => {
    const text = [
      `[${tpl.category}] ${tpl.title}`,
      ...tpl.steps.map((s, idx) => `${idx + 1}. [${s.done ? 'x' : ' '}] ${s.text}`),
    ].join('\n');
    await copyText(text);
    setCopiedTplId(tpl.id);
    window.setTimeout(
      () => setCopiedTplId((cur) => (cur === tpl.id ? null : cur)),
      2200
    );
  };

  return (
    <div data-testid="owner-launcher-templates-panel" className="space-y-8">
      {/* Section A: Personal App Launcher */}
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <Link2 className="w-4 h-4 text-blue-800 mt-1 shrink-0" aria-hidden="true" />
            <div>
              <h3 className="font-display text-base font-semibold text-navy-900">
                ศูนย์รวมทางลัดเว็บแอป &amp; เครื่องมือทำงานส่วนตัว (Personal App Launcher)
              </h3>
              <p className="text-xs text-slate-600 mt-0.5">
                รวมลิงก์เว็บแอปของคุณ ระบบลูกค้า LINE OA Manager และคู่มือไว้กดเปิดใช้งานจากหน้าเดียว
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => {
              setLinkFormOpen((p) => !p);
              setLinkError(null);
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-navy-900 rounded-lg hover:bg-navy-800 transition-colors whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{linkFormOpen ? 'ซ่อนฟอร์มเพิ่มลิงก์' : 'เพิ่มทางลัดแอป'}</span>
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {(['ALL', ...LAUNCHER_CATEGORIES] as const).map((cat) => {
            const active = catFilter === cat;
            return (
              <button
                key={cat}
                type="button"
                aria-pressed={active}
                onClick={() => setCatFilter(cat)}
                className={`px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors ${
                  active
                    ? 'bg-navy-900 text-white border-navy-900'
                    : 'bg-white text-slate-600 border-slate-200 hover:border-slate-300'
                }`}
              >
                {cat === 'ALL' ? `ทั้งหมด (${appLinks.length})` : cat}
              </button>
            );
          })}
        </div>

        {linkFormOpen && (
          <form
            onSubmit={handleLinkSubmit}
            className="bg-white border border-slate-300 rounded-xl p-5 space-y-4"
            noValidate
          >
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div>
                <label
                  htmlFor="lnk-name"
                  className="block text-xs font-semibold text-slate-700 mb-1"
                >
                  ชื่อแอป / ทางลัด *
                </label>
                <input
                  id="lnk-name"
                  type="text"
                  required
                  value={linkName}
                  onChange={(e) => setLinkName(e.target.value)}
                  placeholder="เช่น ระบบ POS ร้านอะไหล่ (Admin)"
                  className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-700"
                />
              </div>
              <div>
                <label
                  htmlFor="lnk-cat"
                  className="block text-xs font-semibold text-slate-700 mb-1"
                >
                  หมวดหมู่
                </label>
                <select
                  id="lnk-cat"
                  value={linkCat}
                  onChange={(e) =>
                    setLinkCat(e.target.value as AppLauncherCategory)
                  }
                  className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-700"
                >
                  {LAUNCHER_CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label
                  htmlFor="lnk-url"
                  className="block text-xs font-semibold text-slate-700 mb-1"
                >
                  ลิงก์ URL (https://...) *
                </label>
                <input
                  id="lnk-url"
                  type="url"
                  required
                  value={linkUrl}
                  onChange={(e) => setLinkUrl(e.target.value)}
                  placeholder="https://..."
                  className="w-full px-3 py-2 text-xs font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-700"
                />
              </div>
              <div>
                <label
                  htmlFor="lnk-note"
                  className="block text-xs font-semibold text-slate-700 mb-1"
                >
                  หมายเหตุสั้นๆ
                </label>
                <input
                  id="lnk-note"
                  type="text"
                  value={linkNote}
                  onChange={(e) => setLinkNote(e.target.value)}
                  placeholder="เช่น หน้าจัดการสต็อกและออกบิล"
                  className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-700"
                />
              </div>
            </div>
            {linkError && (
              <p role="alert" className="text-xs font-medium text-red-700">
                {linkError}
              </p>
            )}
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setLinkFormOpen(false)}
                className="px-3 py-1.5 text-xs font-semibold text-slate-600"
              >
                ยกเลิก
              </button>
              <button
                type="submit"
                className="px-4 py-1.5 text-xs font-semibold text-white bg-navy-900 rounded-lg hover:bg-navy-800"
              >
                บันทึกทางลัด
              </button>
            </div>
          </form>
        )}

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {visibleLinks.map((lnk) => (
            <article
              key={lnk.id}
              className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col justify-between gap-3"
            >
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="font-semibold text-blue-800">{lnk.category}</span>
                  <button
                    type="button"
                    onClick={() => onDeleteAppLink(lnk.id)}
                    aria-label={`ลบทางลัด ${lnk.name}`}
                    className="inline-flex items-center justify-center w-7 h-7 rounded-md text-slate-400 hover:text-red-700 hover:bg-red-50 transition-colors"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
                <h4 className="font-display text-sm font-semibold text-navy-900">
                  {lnk.name}
                </h4>
                {lnk.note && (
                  <p className="text-xs text-slate-600 leading-relaxed">{lnk.note}</p>
                )}
              </div>

              <div className="pt-2.5 border-t border-slate-100 flex items-center justify-between gap-2">
                <span className="font-mono text-[11px] text-slate-400 truncate">
                  {lnk.url}
                </span>
                <a
                  href={lnk.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-navy-900 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap shrink-0"
                >
                  <span>เปิดแอป</span>
                  <ExternalLink className="w-3 h-3" aria-hidden="true" />
                </a>
              </div>
            </article>
          ))}
        </div>
      </div>

      {/* Section B: Reusable Setup & MA Checklist Templates */}
      <div className="space-y-4 pt-6 border-t border-slate-200">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="font-display text-base font-semibold text-navy-900">
              ชุดเช็กลิสต์มาตรฐานสำหรับงานเซ็ทอัพ &amp; ตรวจเช็ก MA (Reusable Setup Templates)
            </h3>
            <p className="text-xs text-slate-600 mt-0.5">
              กดติ๊กขั้นตอนการทำงานทีละข้อสำหรับลูกค้าใหม่ คัดลอกรายงานส่งงาน หรือรีเซ็ตเพื่อใช้ซ้ำในเคสถัดไปได้ทันที
            </p>
          </div>

          <button
            type="button"
            onClick={() => {
              setTplFormOpen((p) => !p);
              setTplError(null);
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-navy-900 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{tplFormOpen ? 'ซ่อนฟอร์มเช็กลิสต์' : 'สร้างชุดเช็กลิสต์ใหม่'}</span>
          </button>
        </div>

        {tplFormOpen && (
          <form
            onSubmit={handleTplSubmit}
            className="bg-white border border-slate-300 rounded-xl p-5 space-y-4"
            noValidate
          >
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <div className="md:col-span-2">
                <label
                  htmlFor="tpl-title"
                  className="block text-xs font-semibold text-slate-700 mb-1"
                >
                  ชื่อชุดเช็กลิสต์ *
                </label>
                <input
                  id="tpl-title"
                  type="text"
                  required
                  value={tplTitle}
                  onChange={(e) => setTplTitle(e.target.value)}
                  placeholder="เช่น เช็กลิสต์ติดตั้งระบบ POS หน้าร้าน + เครื่องพิมพ์ใบเสร็จ"
                  className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-700"
                />
              </div>
              <div>
                <label
                  htmlFor="tpl-cat"
                  className="block text-xs font-semibold text-slate-700 mb-1"
                >
                  หมวดหมู่
                </label>
                <input
                  id="tpl-cat"
                  type="text"
                  value={tplCategory}
                  onChange={(e) => setTplCategory(e.target.value)}
                  className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-700"
                />
              </div>
              <div className="md:col-span-3">
                <label
                  htmlFor="tpl-steps"
                  className="block text-xs font-semibold text-slate-700 mb-1"
                >
                  รายการขั้นตอน (ขึ้นบรรทัดใหม่เพื่อแยกข้อ) *
                </label>
                <textarea
                  id="tpl-steps"
                  rows={3}
                  value={tplStepsText}
                  onChange={(e) => setTplStepsText(e.target.value)}
                  placeholder={'ตั้งค่าบัญชีผู้ดูแลระบบ\nทดสอบสร้าง QR พร้อมเพย์\nอบรมพนักงานหน้างาน'}
                  className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-700"
                />
              </div>
            </div>
            {tplError && (
              <p role="alert" className="text-xs font-medium text-red-700">
                {tplError}
              </p>
            )}
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setTplFormOpen(false)}
                className="px-3 py-1.5 text-xs font-semibold text-slate-600"
              >
                ยกเลิก
              </button>
              <button
                type="submit"
                className="px-4 py-1.5 text-xs font-semibold text-white bg-navy-900 rounded-lg hover:bg-navy-800"
              >
                บันทึกชุดเช็กลิสต์
              </button>
            </div>
          </form>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
          {setupTemplates.map((tpl) => {
            const doneCount = tpl.steps.filter((s) => s.done).length;
            const total = tpl.steps.length;
            const isCopied = copiedTplId === tpl.id;
            return (
              <article
                key={tpl.id}
                data-testid={`setup-template-${tpl.id}`}
                className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between gap-4"
              >
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-2 border-b border-slate-100 pb-3">
                    <div>
                      <p className="text-xs font-semibold text-blue-800">
                        {tpl.category} ·{' '}
                        <span className="font-mono tabular-nums">
                          {doneCount}/{total}
                        </span>
                      </p>
                      <h4 className="font-display text-sm font-semibold text-navy-900 mt-0.5 leading-snug">
                        {tpl.title}
                      </h4>
                    </div>
                    <button
                      type="button"
                      onClick={() => onDeleteSetupTemplate(tpl.id)}
                      aria-label={`ลบชุดเช็กลิสต์ ${tpl.title}`}
                      className="inline-flex items-center justify-center w-7 h-7 rounded-md text-slate-400 hover:text-red-700 hover:bg-red-50 transition-colors shrink-0"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  <ul className="space-y-2">
                    {tpl.steps.map((step) => (
                      <li key={step.id}>
                        <button
                          type="button"
                          onClick={() => onToggleTemplateStep(tpl.id, step.id)}
                          className="w-full text-left flex items-start gap-2 text-xs text-slate-700 hover:text-navy-900"
                        >
                          {step.done ? (
                            <CheckSquare
                              className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5"
                              aria-hidden="true"
                            />
                          ) : (
                            <Square
                              className="w-4 h-4 text-slate-400 shrink-0 mt-0.5"
                              aria-hidden="true"
                            />
                          )}
                          <span className={step.done ? 'line-through text-slate-400' : ''}>
                            {step.text}
                          </span>
                        </button>
                      </li>
                    ))}
                  </ul>
                </div>

                <div className="pt-3 border-t border-slate-100 flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => onResetTemplateSteps(tpl.id)}
                    className="inline-flex items-center gap-1 text-xs font-medium text-slate-500 hover:text-navy-900"
                  >
                    <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>รีเซ็ตเพื่อใช้ซ้ำ</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => handleCopyChecklist(tpl)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-navy-900 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors"
                  >
                    {isCopied ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-emerald-700" aria-hidden="true" />
                        <span>คัดลอกแล้ว</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>คัดลอกสรุป</span>
                      </>
                    )}
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      </div>
    </div>
  );
}
