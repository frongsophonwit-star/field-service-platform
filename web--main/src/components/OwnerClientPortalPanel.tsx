import { FormEvent, useState } from 'react';
import { Building2, CheckCircle2, ClipboardCheck, Plus } from 'lucide-react';
import type { ClientTicket } from '../utils/clientPortalStore';
import { AsyncStateView, ConfirmActionModal } from './ui/SystemStates';

export interface OwnerClientPortalPanelProps {
  tenantId: string;
  siteCode: string;
  tickets: ClientTicket[];
  ticketTitle: string;
  priority: ClientTicket['priority'];
  signedBy: string;
  error: string;
  success: string;
  onChangeTenantId: (value: string) => void;
  onChangeSiteCode: (value: string) => void;
  onChangeTicketTitle: (value: string) => void;
  onChangePriority: (value: ClientTicket['priority']) => void;
  onChangeSignedBy: (value: string) => void;
  onDismissSuccess: () => void;
  onCreateTicket: () => void | Promise<void>;
  onSignOffTicket: (ticketId: string) => void | Promise<void>;
}

export function OwnerClientPortalPanel({
  tenantId,
  siteCode,
  tickets,
  ticketTitle,
  priority,
  signedBy,
  error,
  success,
  onChangeTenantId,
  onChangeSiteCode,
  onChangeTicketTitle,
  onChangePriority,
  onChangeSignedBy,
  onDismissSuccess,
  onCreateTicket,
  onSignOffTicket,
}: OwnerClientPortalPanelProps) {
  const [pendingSignOffTicket, setPendingSignOffTicket] =
    useState<ClientTicket | null>(null);
  const [busySignOff, setBusySignOff] = useState(false);

  const hasContext = Boolean(tenantId.trim() && siteCode.trim());

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    void onCreateTicket();
  };

  const handleConfirmSignOff = async () => {
    if (!pendingSignOffTicket) return;
    setBusySignOff(true);
    try {
      await onSignOffTicket(pendingSignOffTicket.id);
    } finally {
      setBusySignOff(false);
      setPendingSignOffTicket(null);
    }
  };

  return (
    <section
      data-testid="owner-client-portal-panel"
      className="space-y-5"
      aria-label="พอร์ทัลลูกค้าองค์กร"
    >
      {/* Header Card */}
      <div className="rounded-2xl bg-gradient-to-br from-[#09152B] via-[#0F244A] to-[#173A7A] p-5 text-white shadow-md">
        <div className="flex items-center gap-3">
          <span className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-blue-600 text-white ring-1 ring-white/20">
            <Building2 className="h-5 w-5" aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <p className="text-[11px] font-bold tracking-[0.14em] text-blue-200 uppercase">
              ENTERPRISE CLIENT PORTAL
            </p>
            <h2 className="font-display text-lg sm:text-xl font-extrabold">
              พอร์ทัลลูกค้าองค์กร (Client Portal)
            </h2>
            <p className="text-xs text-blue-100/90 mt-0.5">
              เปิด Ticket งานซ่อมตาม Tenant / Site Code และเซ็นรับมอบงานพร้อมซิงก์ Unified Sheet
            </p>
          </div>
        </div>
      </div>

      {/* Site Context + Create Ticket Form */}
      <div className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 shadow-xs space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <label className="block space-y-1">
            <span className="text-xs font-bold text-[#0F244A]">
              Tenant ID (รหัสองค์กร)
            </span>
            <input
              type="text"
              value={tenantId}
              onChange={(e) => onChangeTenantId(e.target.value)}
              placeholder="เช่น tenant-galaxy-01"
              className="w-full h-11 rounded-xl border border-slate-200 bg-slate-50/80 px-3.5 text-sm text-slate-900 focus:bg-white focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
            />
          </label>
          <label className="block space-y-1">
            <span className="text-xs font-bold text-[#0F244A]">
              Site Code (รหัสอาคาร/สาขา)
            </span>
            <input
              type="text"
              value={siteCode}
              onChange={(e) => onChangeSiteCode(e.target.value)}
              placeholder="เช่น SITE-BKK-01"
              className="w-full h-11 rounded-xl border border-slate-200 bg-slate-50/80 px-3.5 text-sm text-slate-900 focus:bg-white focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
            />
          </label>
        </div>

        <form onSubmit={handleSubmit} className="grid grid-cols-1 sm:grid-cols-[1fr_160px_auto] gap-2.5">
          <input
            type="text"
            value={ticketTitle}
            onChange={(e) => onChangeTicketTitle(e.target.value)}
            placeholder="ระบุอาการเสีย / รายละเอียด Ticket ใหม่..."
            className="w-full h-11 rounded-xl border border-slate-200 bg-slate-50/80 px-3.5 text-sm text-slate-900 focus:bg-white focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
          />
          <select
            value={priority}
            onChange={(e) =>
              onChangePriority(e.target.value as ClientTicket['priority'])
            }
            aria-label="ระดับความเร่งด่วน"
            className="h-11 rounded-xl border border-slate-200 bg-slate-50/80 px-3 text-sm font-medium text-slate-800 focus:bg-white focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
          >
            <option value="NORMAL">ปกติ (NORMAL)</option>
            <option value="URGENT">ด่วน (URGENT)</option>
          </select>
          <button
            type="submit"
            className="inline-flex h-11 items-center justify-center gap-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 px-5 text-xs sm:text-sm font-medium text-white shadow-sm transition cursor-pointer whitespace-nowrap"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            <span>เปิด Ticket</span>
          </button>
        </form>

        <div className="pt-2 border-t border-slate-100">
          <label className="block space-y-1 max-w-md">
            <span className="text-xs font-semibold text-slate-600">
              ชื่อผู้เซ็นรับมอบงาน (จำเป็นก่อนกดเซ็นรับมอบ)
            </span>
            <input
              type="text"
              value={signedBy}
              onChange={(e) => onChangeSignedBy(e.target.value)}
              placeholder="เช่น คุณสมชาย (ผู้จัดการอาคาร)"
              className="w-full h-11 rounded-xl border border-slate-200 bg-slate-50/80 px-3.5 text-sm text-slate-900 focus:bg-white focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
            />
          </label>
        </div>
      </div>

      {/* Tickets List with 4-State AsyncStateView */}
      <AsyncStateView
        error={error || null}
        successMessage={success || null}
        onDismissSuccess={onDismissSuccess}
        empty={!hasContext || tickets.length === 0}
        emptyIcon={ClipboardCheck}
        emptyTitle={
          hasContext
            ? 'ยังไม่มี Ticket จริงสำหรับไซต์นี้'
            : 'กรุณาระบุ Tenant ID และ Site Code'
        }
        emptyDescription={
          hasContext
            ? 'กรอกรายละเอียดอาการเสียด้านบนแล้วกด "เปิด Ticket" เพื่อสร้างใบงานจริง'
            : 'ระบุรหัสองค์กรและรหัสไซต์เพื่อเรียกดูหรือเปิด Ticket ของลูกค้าองค์กร'
        }
      >
        <div className="space-y-3">
          {tickets.map((ticket) => {
            const isSignedOff = ticket.status === 'SIGNED_OFF';
            return (
              <div
                key={ticket.id}
                className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-xs font-bold text-[#0F244A]">
                      {ticket.id}
                    </span>
                    <span
                      className={`inline-flex rounded-full px-2 py-0.5 text-[10px] font-bold ${
                        ticket.priority === 'URGENT'
                          ? 'bg-amber-100 text-amber-800'
                          : 'bg-blue-50 text-blue-700'
                      }`}
                    >
                      {ticket.priority}
                    </span>
                    <span
                      className={`inline-flex rounded-full px-2 py-0.5 text-[10px] font-bold ${
                        isSignedOff
                          ? 'bg-emerald-100 text-emerald-800'
                          : 'bg-slate-100 text-slate-700'
                      }`}
                    >
                      {ticket.status}
                    </span>
                  </div>
                  <p className="text-sm font-semibold text-slate-900 break-words">
                    {ticket.title}
                  </p>
                  <p className="text-xs text-slate-500">
                    สร้างเมื่อ {ticket.createdAt}
                    {ticket.signedBy ? ` · เซ็นรับมอบโดย ${ticket.signedBy}` : ''}
                  </p>
                </div>

                {isSignedOff ? (
                  <span className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-50 px-3 py-2 text-xs font-bold text-emerald-700 shrink-0">
                    <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                    <span>รับมอบงานแล้ว</span>
                  </span>
                ) : (
                  <button
                    type="button"
                    onClick={() => setPendingSignOffTicket(ticket)}
                    className="inline-flex h-11 items-center justify-center gap-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 px-4 text-xs font-medium text-white shadow-sm transition cursor-pointer shrink-0"
                  >
                    <ClipboardCheck className="h-4 w-4" aria-hidden="true" />
                    <span>เซ็นรับมอบงาน</span>
                  </button>
                )}
              </div>
            );
          })}
        </div>
      </AsyncStateView>

      <ConfirmActionModal
        open={Boolean(pendingSignOffTicket)}
        title="ยืนยันการเซ็นรับมอบงาน (Sign-Off)"
        description={
          pendingSignOffTicket
            ? `ยืนยันการปิดและเซ็นรับมอบ Ticket ${pendingSignOffTicket.id} ("${pendingSignOffTicket.title}")`
            : ''
        }
        details={[
          `ผู้เซ็นรับมอบ: ${signedBy.trim() || '(ยังไม่ได้กรอกชื่อผู้เซ็นรับมอบ)'}`,
          `Tenant / Site: ${tenantId.trim()} / ${siteCode.trim()}`,
        ]}
        confirmLabel="ยืนยันเซ็นรับมอบงาน"
        tone="primary"
        busy={busySignOff}
        onConfirm={handleConfirmSignOff}
        onCancel={() => setPendingSignOffTicket(null)}
      />
    </section>
  );
}
