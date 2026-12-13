import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Bell,
  CheckCheck,
  ChevronRight,
  ExternalLink,
  Image as ImageIcon,
  Lock,
  Maximize2,
  Minimize2,
  ShieldAlert,
  ShieldCheck,
  SlidersHorizontal,
  Smartphone,
  Trash2,
  Unlock,
  Vibrate,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import type { AppView, MobileNotificationItem, RepairTicket } from '../types';
import { extractDriveImagePreviewUrl } from '../utils/repairLogic';
import {
  getNativeNotificationPermission,
  getNotificationModuleKey,
  normalizePushPrefs,
  playMobileAlertChime,
  requestNativeNotificationPermission,
  showNativePwaNotification,
  triggerMobileVibration,
  type NotificationModuleKey,
  type PushNotificationPrefs,
} from '../services/pwaSyncPush';

interface MobileNotificationBannerProps {
  activeItem: MobileNotificationItem | null;
  relatedTicket?: RepairTicket | null;
  onDismiss: () => void;
  onOpen: (item: MobileNotificationItem) => void;
}

const EVENT_BADGE_MAP: Record<string, { label: string; cls: string }> = {
  new_repair: { label: 'แจ้งซ่อมใหม่', cls: 'bg-blue-100 text-[#0B3D91]' },
  status_change: { label: 'อัปเดตงานซ่อม', cls: 'bg-sky-100 text-sky-800' },
  gps_checkin: { label: 'GPS หน้างาน', cls: 'bg-cyan-100 text-cyan-800' },
  backup: { label: 'กำลังเสริมงานซ่อม', cls: 'bg-violet-100 text-violet-800' },
  overdue_alert: { label: 'งานค้างเกินกำหนด', cls: 'bg-rose-100 text-rose-700' },
  signature: { label: 'ลายเซ็นลูกค้า', cls: 'bg-emerald-100 text-emerald-800' },
  rating: { label: 'ประเมินบริการ', cls: 'bg-amber-100 text-amber-800' },
  low_stock: { label: 'สต็อกใกล้หมด / PR', cls: 'bg-amber-100 text-amber-800' },
  stock_update: { label: 'คลังอะไหล่', cls: 'bg-indigo-100 text-indigo-800' },
  stock_transfer: { label: 'โอนย้ายคลัง', cls: 'bg-indigo-100 text-indigo-800' },
  procurement: { label: 'จัดซื้อ PR / PO', cls: 'bg-amber-100 text-amber-800' },
  attendance: { label: 'ลงเวลา / OT', cls: 'bg-teal-100 text-teal-800' },
  shift: { label: 'กะการทำงาน', cls: 'bg-teal-100 text-teal-800' },
  payment: { label: 'การชำระเงิน / สลิป', cls: 'bg-emerald-100 text-emerald-800' },
  quotation: { label: 'ใบเสนอราคา', cls: 'bg-blue-100 text-[#0B3D91]' },
  billing: { label: 'ใบวางบิล / แจ้งหนี้', cls: 'bg-blue-100 text-[#0B3D91]' },
  expense: { label: 'ค่าใช้จ่าย / ต้นทุน', cls: 'bg-orange-100 text-orange-800' },
  contract: { label: 'สัญญาบำรุงรักษา MA', cls: 'bg-sky-100 text-sky-800' },
  pm_alert: { label: 'แผนบำรุงรักษา PM', cls: 'bg-rose-100 text-rose-700' },
  utility_meter: { label: 'มิเตอร์น้ำ-ไฟ', cls: 'bg-cyan-100 text-cyan-800' },
  asset: { label: 'เครื่องจักร / ทรัพย์สิน', cls: 'bg-slate-100 text-slate-700' },
  employee_update: { label: 'พนักงาน / HR', cls: 'bg-slate-100 text-slate-700' },
  department: { label: 'แผนกและสิทธิ์', cls: 'bg-slate-100 text-slate-700' },
  user_access: { label: 'บัญชีผู้ใช้งาน', cls: 'bg-slate-100 text-slate-700' },
  daily_summary: { label: 'สรุปผู้บริหาร', cls: 'bg-blue-100 text-[#0B3D91]' },
  system: { label: 'ระบบ / คลาวด์', cls: 'bg-slate-100 text-slate-700' },
  test: { label: 'ทดสอบแจ้งเตือน', cls: 'bg-blue-100 text-[#0B3D91]' },
};

const MODULE_FILTER_TABS: Array<{ key: 'all' | NotificationModuleKey; label: string }> = [
  { key: 'all', label: 'ทั้งหมด' },
  { key: 'repairs', label: 'งานซ่อม' },
  { key: 'stock', label: 'คลัง/จัดซื้อ' },
  { key: 'attendance', label: 'ลงเวลา/OT' },
  { key: 'finance', label: 'การเงิน/MA' },
  { key: 'pmUtilities', label: 'PM/มิเตอร์' },
  { key: 'system', label: 'ระบบ/คลาวด์' },
];

function formatNotiTime(iso: string): string {
  try {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return iso;
    return d.toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit' });
  } catch {
    return '';
  }
}

/**
 * Compact Floating Alert Card + Zoom Detail Modal
 * Shows a compact, non-blocking floating card at the top for all departments
 * (WO-N/WO-H code, short symptom, LOTO badge if high risk).
 * Tapping opens a Zoom Detail Modal with full job details, photos, LOTO status,
 * and a shortcut button to jump straight to the work order.
 */
export const MobileNotificationBanner: React.FC<MobileNotificationBannerProps> = ({
  activeItem,
  relatedTicket,
  onDismiss,
  onOpen,
}) => {
  const [paused, setPaused] = useState(false);
  const [zoomOpen, setZoomOpen] = useState(false);

  useEffect(() => {
    setZoomOpen(false);
    if (!activeItem || paused || zoomOpen) return;
    const timer = window.setTimeout(() => {
      onDismiss();
    }, 12000);
    return () => window.clearTimeout(timer);
  }, [activeItem, paused, zoomOpen, onDismiss]);

  useEffect(() => {
    if (!zoomOpen) return;
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setZoomOpen(false);
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [zoomOpen]);

  if (!activeItem) return null;

  const meta = EVENT_BADGE_MAP[activeItem.eventType] || {
    label: 'แจ้งเตือนระบบ',
    cls: 'bg-blue-100 text-[#0B3D91]',
  };
  const displayWoCode =
    activeItem.workOrderCode ||
    relatedTicket?.workOrderCode ||
    activeItem.ticketId ||
    relatedTicket?.id ||
    '';
  const isHighRiskLoto =
    activeItem.riskLevel === 'HIGH' ||
    relatedTicket?.riskLevel === 'HIGH' ||
    relatedTicket?.lotoRecord?.startCheck.decision === 'REQUIRED' ||
    displayWoCode.toUpperCase().startsWith('WO-H-');
  const lotoLockStatus =
    activeItem.lotoLockStatus ||
    relatedTicket?.lotoLockStatus ||
    (isHighRiskLoto
      ? relatedTicket?.lotoRecord?.status === 'DEISOLATED_CLOSED'
        ? 'UNLOCKED'
        : 'LOCKED'
      : 'NONE');
  const isUrgent = activeItem.priority === 'urgent' || isHighRiskLoto;

  const allPhotos = Array.from(
    new Set([
      ...(activeItem.imageUrl ? [activeItem.imageUrl] : []),
      ...(relatedTicket?.imageUrls || []),
      ...(relatedTicket?.beforePhotoUrls || []),
    ])
  )
    .map((u) => extractDriveImagePreviewUrl(u))
    .filter((m) => m.isSafeUrl);

  return (
    <>
      {/* Compact Floating Alert Card (non-blocking top pill/card for all departments) */}
      {!zoomOpen && (
        <div
          className="fixed top-3 left-1/2 -translate-x-1/2 z-[120] w-[calc(100vw-1.5rem)] max-w-sm pointer-events-auto"
          onMouseEnter={() => setPaused(true)}
          onMouseLeave={() => setPaused(false)}
          role="alert"
          aria-live="polite"
        >
          <div
            className={`rounded-2xl bg-white/95 backdrop-blur-md shadow-xl border overflow-hidden transition-all ${
              isHighRiskLoto
                ? 'border-rose-400 ring-2 ring-rose-200/80'
                : isUrgent
                  ? 'border-amber-300 ring-2 ring-amber-200/70'
                  : 'border-[#1565C0]/30 ring-2 ring-[#1565C0]/15'
            }`}
          >
            <div
              className={`h-1 w-full ${
                isHighRiskLoto ? 'bg-rose-600' : isUrgent ? 'bg-amber-500' : 'bg-[#0B3D91]'
              }`}
            />

            <div className="flex items-center gap-2.5 px-3 py-2.5">
              <button
                type="button"
                onClick={() => setZoomOpen(true)}
                aria-label="แตะเพื่อขยายดูรายละเอียดแจ้งเตือนใบงาน"
                className="flex min-w-0 flex-1 items-center gap-2.5 text-left cursor-pointer group"
              >
                <div
                  className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-xl ${
                    isHighRiskLoto
                      ? 'bg-rose-100 text-rose-600'
                      : isUrgent
                        ? 'bg-amber-100 text-amber-700'
                        : 'bg-[#F4F7FB] text-[#0B3D91]'
                  }`}
                >
                  {isHighRiskLoto ? (
                    <ShieldAlert className="h-4 w-4" />
                  ) : isUrgent ? (
                    <AlertTriangle className="h-4 w-4" />
                  ) : (
                    <Bell className="h-4 w-4" />
                  )}
                </div>

                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-1">
                    {displayWoCode && (
                      <span
                        className={`rounded px-1.5 py-0.5 font-mono text-[10px] font-extrabold tabular-nums ${
                          isHighRiskLoto
                            ? 'bg-rose-100 text-rose-800'
                            : 'bg-blue-100 text-[#0B3D91]'
                        }`}
                      >
                        {displayWoCode}
                      </span>
                    )}
                    {isHighRiskLoto && (
                      <span className="inline-flex items-center gap-0.5 rounded bg-rose-600 px-1.5 py-0.5 text-[9px] font-extrabold text-white">
                        <Lock className="h-2.5 w-2.5" />
                        LOTO
                      </span>
                    )}
                    {!displayWoCode && (
                      <span className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${meta.cls}`}>
                        {meta.label}
                      </span>
                    )}
                    <span className="text-[10px] text-slate-400 tabular-nums">
                      {formatNotiTime(activeItem.timestamp)}
                    </span>
                  </div>
                  <p className="mt-0.5 truncate text-xs font-bold text-slate-900 group-hover:text-[#0B3D91]">
                    {relatedTicket
                      ? `${relatedTicket.department} · ${relatedTicket.description}`
                      : activeItem.title || activeItem.message}
                  </p>
                </div>

                <span className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-slate-100 px-2 py-1 text-[10px] font-bold text-slate-600 group-hover:bg-blue-50 group-hover:text-[#0B3D91]">
                  <Maximize2 className="h-3 w-3" />
                  ซูม
                </span>
              </button>

              <button
                type="button"
                onClick={onDismiss}
                aria-label="ปิดแถบแจ้งเตือน"
                className="shrink-0 rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Zoom Detail Modal */}
      {zoomOpen && (
        <div
          className="fixed inset-0 z-[130] flex items-end justify-center bg-slate-900/65 p-0 backdrop-blur-xs sm:items-center sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-label="รายละเอียดใบงานแจ้งเตือน"
          onClick={(e) => {
            if (e.target === e.currentTarget) setZoomOpen(false);
          }}
        >
          <div className="flex max-h-[88vh] w-full flex-col overflow-hidden rounded-t-3xl border border-slate-200 bg-white shadow-2xl sm:max-w-lg sm:rounded-2xl">
            <div
              className={`h-1.5 w-full shrink-0 ${
                isHighRiskLoto ? 'bg-rose-600' : 'bg-[#0B3D91]'
              }`}
            />

            <div className="flex shrink-0 items-start justify-between gap-2 border-b border-slate-100 px-5 py-3.5">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className={`rounded px-2 py-0.5 text-[10px] font-bold ${meta.cls}`}>
                    {meta.label}
                  </span>
                  {displayWoCode && (
                    <span
                      className={`rounded px-2 py-0.5 font-mono text-[11px] font-extrabold tabular-nums ${
                        isHighRiskLoto
                          ? 'bg-rose-100 text-rose-800'
                          : 'bg-blue-50 text-[#0B3D91]'
                      }`}
                    >
                      {displayWoCode}
                    </span>
                  )}
                  {isHighRiskLoto && (
                    <span className="inline-flex items-center gap-1 rounded bg-rose-600 px-2 py-0.5 text-[10px] font-extrabold text-white">
                      <Lock className="h-3 w-3" />
                      LOTO · {lotoLockStatus === 'UNLOCKED' ? 'UNLOCKED' : 'LOCKED'}
                    </span>
                  )}
                </div>
                <h3 className="mt-1 text-sm font-extrabold text-slate-900">
                  {activeItem.title}
                </h3>
                <p className="text-[11px] text-slate-400 tabular-nums">
                  เวลาแจ้งเตือน: {formatNotiTime(activeItem.timestamp)}
                </p>
              </div>

              <div className="flex shrink-0 items-center gap-1">
                <button
                  type="button"
                  onClick={() => setZoomOpen(false)}
                  title="ย่อกลับเป็นกรอบเล็ก"
                  aria-label="ย่อกลับเป็นกรอบเล็ก"
                  className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100 cursor-pointer"
                >
                  <Minimize2 className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setZoomOpen(false);
                    onDismiss();
                  }}
                  title="ปิดแจ้งเตือน"
                  aria-label="ปิดแจ้งเตือน"
                  className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100 cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain space-y-3.5 px-5 py-4">
              {/* Ticket Summary Details */}
              <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 space-y-1.5 text-xs">
                {relatedTicket ? (
                  <>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-bold text-slate-900">
                        {relatedTicket.issueGroup}
                      </span>
                      <span className="rounded-full bg-white border border-slate-200 px-2 py-0.5 text-[10px] font-bold text-slate-700">
                        {relatedTicket.status}
                      </span>
                    </div>
                    <p className="text-slate-700 leading-relaxed">
                      {relatedTicket.description}
                    </p>
                    <p className="text-[11px] text-slate-500">
                      สถานที่/แผนก: <strong className="text-slate-700">{relatedTicket.department}</strong>
                      {' · '}ผู้แจ้ง: <strong className="text-slate-700">{relatedTicket.name}</strong>
                      {relatedTicket.technician ? ` · ช่าง: ${relatedTicket.technician}` : ''}
                    </p>
                  </>
                ) : (
                  <p className="text-slate-700 leading-relaxed">{activeItem.message}</p>
                )}
              </div>

              {/* LOTO Status Block */}
              <div
                className={`rounded-xl border p-3 text-xs ${
                  isHighRiskLoto
                    ? lotoLockStatus === 'UNLOCKED'
                      ? 'border-emerald-200 bg-emerald-50/70 text-emerald-900'
                      : 'border-rose-200 bg-rose-50/80 text-rose-900'
                    : 'border-slate-200 bg-slate-50 text-slate-700'
                }`}
              >
                <div className="flex items-center justify-between gap-2 font-extrabold">
                  <span className="inline-flex items-center gap-1.5">
                    {isHighRiskLoto ? (
                      lotoLockStatus === 'UNLOCKED' ? (
                        <Unlock className="h-4 w-4 text-emerald-700" />
                      ) : (
                        <Lock className="h-4 w-4 text-rose-600" />
                      )
                    ) : (
                      <ShieldCheck className="h-4 w-4 text-[#0B3D91]" />
                    )}
                    {isHighRiskLoto
                      ? `งานเสี่ยงสูง (บังคับ LOTO) · ${lotoLockStatus === 'UNLOCKED' ? 'UNLOCKED' : 'LOCKED'}`
                      : 'งานทั่วไป (ไม่ต้อง LOTO)'}
                  </span>
                </div>
                {isHighRiskLoto && (
                  <div className="mt-1.5 flex flex-wrap gap-x-3 gap-y-1 text-[11px]">
                    {(relatedTicket?.lotoWpRef || relatedTicket?.lotoRecord?.startCheck.permitNumber) && (
                      <span>
                        Work Permit:{' '}
                        <strong className="font-mono">
                          {relatedTicket.lotoWpRef || relatedTicket.lotoRecord?.startCheck.permitNumber}
                        </strong>
                      </span>
                    )}
                    {relatedTicket?.lotoPadlockCode && (
                      <span>
                        แม่กุญแจ:{' '}
                        <strong className="font-mono">{relatedTicket.lotoPadlockCode}</strong>
                      </span>
                    )}
                    {relatedTicket?.lotoRecord?.startCheck.assessorName && (
                      <span>
                        ผู้ประเมิน: <strong>{relatedTicket.lotoRecord.startCheck.assessorName}</strong>
                      </span>
                    )}
                  </div>
                )}
              </div>

              {/* Field Photos */}
              {allPhotos.length > 0 && (
                <div className="space-y-1.5">
                  <div className="flex items-center gap-1.5 text-xs font-bold text-slate-700">
                    <ImageIcon className="h-3.5 w-3.5 text-[#1565C0]" />
                    <span>รูปหน้างาน ({allPhotos.length} รูป)</span>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    {allPhotos.slice(0, 4).map((imgMeta, idx) => (
                      <div
                        key={idx}
                        className="relative overflow-hidden rounded-xl border border-slate-200 bg-slate-100"
                      >
                        <img
                          src={imgMeta.previewUrl}
                          alt={`รูปหน้างาน ${displayWoCode} #${idx + 1}`}
                          referrerPolicy="no-referrer"
                          className="h-32 w-full object-cover"
                          onError={(e) => {
                            (e.currentTarget as HTMLImageElement).src = '/pwa-512x512.png';
                          }}
                        />
                        {imgMeta.openUrl && (
                          <a
                            href={imgMeta.openUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            aria-label={`เปิดรูปหน้างาน ${idx + 1}`}
                            className="absolute bottom-1.5 right-1.5 flex h-6 w-6 items-center justify-center rounded-lg bg-slate-900/75 text-white hover:bg-[#0B3D91]"
                          >
                            <ExternalLink className="h-3 w-3" />
                          </a>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>

            <div className="flex shrink-0 items-center justify-between gap-2 border-t border-slate-100 bg-slate-50/70 px-5 py-3">
              <button
                type="button"
                onClick={() => setZoomOpen(false)}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-bold text-slate-700 hover:bg-slate-100 cursor-pointer"
              >
                <Minimize2 className="h-3.5 w-3.5" />
                ย่อ
              </button>
              <button
                type="button"
                onClick={() => {
                  setZoomOpen(false);
                  onOpen(activeItem);
                  onDismiss();
                }}
                className="inline-flex min-h-[40px] flex-1 items-center justify-center gap-1.5 rounded-xl bg-[#0B3D91] px-4 py-2 text-xs font-extrabold text-white hover:bg-[#1565C0] cursor-pointer transition"
              >
                <span>ไปยังใบงานนี้</span>
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};

interface MobileNotificationDrawerProps {
  open: boolean;
  onClose: () => void;
  notifications: MobileNotificationItem[];
  currentUserId: string;
  isAdmin: boolean;
  pushPref?: PushNotificationPrefs | null;
  onSavePushPref?: (pref: PushNotificationPrefs) => Promise<void>;
  onMarkAllRead: () => Promise<void>;
  onClearAll?: () => Promise<void>;
  onSelectNotification: (item: MobileNotificationItem) => void;
  onNavigate?: (view: AppView) => void;
}

export const MobileNotificationDrawer: React.FC<MobileNotificationDrawerProps> = ({
  open,
  onClose,
  notifications,
  currentUserId,
  isAdmin,
  pushPref,
  onSavePushPref,
  onMarkAllRead,
  onClearAll,
  onSelectNotification,
}) => {
  const [selectedModule, setSelectedModule] = useState<'all' | NotificationModuleKey>('all');
  const [showPrefs, setShowPrefs] = useState(false);
  const [notifPerm, setNotifPerm] = useState<NotificationPermission | 'unsupported'>(() =>
    getNativeNotificationPermission()
  );

  useEffect(() => {
    if (open) {
      setNotifPerm(getNativeNotificationPermission());
    }
  }, [open]);

  const effectivePref = useMemo(() => normalizePushPrefs(pushPref), [pushPref]);

  const filteredNotifications = useMemo(() => {
    if (selectedModule === 'all') return notifications;
    return notifications.filter((item) => getNotificationModuleKey(item.eventType) === selectedModule);
  }, [notifications, selectedModule]);

  const unreadByModule = useMemo(() => {
    const counts: Record<string, number> = { all: 0 };
    for (const item of notifications) {
      const isUnread = !(item.readBy || []).includes(currentUserId);
      if (!isUnread) continue;
      counts.all = (counts.all || 0) + 1;
      const mod = getNotificationModuleKey(item.eventType);
      counts[mod] = (counts[mod] || 0) + 1;
    }
    return counts;
  }, [notifications, currentUserId]);

  if (!open) return null;

  const updatePref = (next: PushNotificationPrefs) => {
    if (onSavePushPref) {
      void onSavePushPref(next);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[115] flex justify-end bg-slate-900/35 backdrop-blur-[1px]"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-md bg-white h-full shadow-2xl flex flex-col border-l border-slate-200">
        {/* Header */}
        <div className="px-4 py-3.5 border-b border-slate-200 bg-[#F4F7FB] flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-xl bg-[#0B3D91] text-white flex items-center justify-center">
              <Bell className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-slate-900">แจ้งเตือนทุกระบบบนมือถือ</h3>
              <p className="text-[11px] text-slate-500">
                ข้อความ + รูปภาพ + เสียง/สั่น เรียลไทม์ ({notifications.length})
              </p>
            </div>
          </div>
          <div className="flex items-center gap-1">
            {onSavePushPref && (
              <button
                type="button"
                onClick={() => setShowPrefs((v) => !v)}
                aria-label="ตั้งค่าการแจ้งเตือนแต่ละระบบ"
                className={`p-1.5 rounded-lg cursor-pointer transition ${
                  showPrefs
                    ? 'bg-[#0B3D91] text-white'
                    : 'text-slate-600 hover:bg-white hover:text-[#0B3D91]'
                }`}
              >
                <SlidersHorizontal className="w-4 h-4" />
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg text-slate-500 hover:bg-white hover:text-slate-900 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* 1-Tap Phone OS Notification Permission Banner */}
        {notifPerm !== 'granted' && notifPerm !== 'unsupported' && (
          <div className="px-4 py-2.5 bg-blue-50 border-b border-blue-200/70 flex items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="text-xs font-bold text-[#0B3D91] flex items-center gap-1.5">
                <Smartphone className="w-3.5 h-3.5 shrink-0" />
                เปิดรับแจ้งเตือนบนหน้าจอโทรศัพท์
              </div>
              <p className="text-[11px] text-slate-600 mt-0.5 leading-snug">
                รับแถบแจ้งเตือนทุกระบบพร้อมรูปภาพและเสียงเตือนแม้พับหน้าจอ (ติดตั้ง PWA บน iPhone/Android เพื่อเตือนเต็มรูปแบบ)
              </p>
            </div>
            <button
              type="button"
              onClick={async () => {
                const perm = await requestNativeNotificationPermission();
                setNotifPerm(perm);
                if (perm === 'granted') {
                  playMobileAlertChime(false);
                  triggerMobileVibration(false);
                  await showNativePwaNotification(
                    'เปิดแจ้งเตือนทุกระบบบนมือถือสำเร็จ',
                    'ระบบพร้อมส่งแถบข้อความพร้อมรูปภาพจากทุกโมดูลไปยังเครื่องนี้แล้ว',
                    { imageUrl: '/pwa-512x512.png', targetView: 'home' }
                  );
                }
              }}
              className="shrink-0 px-3 py-1.5 rounded-xl bg-[#0B3D91] hover:bg-[#1565C0] text-white text-[11px] font-bold cursor-pointer"
            >
              เปิดแจ้งเตือน
            </button>
          </div>
        )}

        {/* Quick Per-Module & Sound/Vibrate Settings Panel */}
        {showPrefs && onSavePushPref && (
          <div className="px-4 py-3 bg-[#F4F7FB] border-b border-slate-200 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold text-slate-800">ตั้งค่าการแจ้งเตือนผ่านโทรศัพท์</span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    const nextSound = !effectivePref.sound;
                    updatePref({ ...effectivePref, sound: nextSound });
                    if (nextSound) playMobileAlertChime(false);
                  }}
                  className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-bold border cursor-pointer ${
                    effectivePref.sound
                      ? 'bg-[#0B3D91] text-white border-[#0B3D91]'
                      : 'bg-white text-slate-600 border-slate-200'
                  }`}
                >
                  {effectivePref.sound ? <Volume2 className="w-3 h-3" /> : <VolumeX className="w-3 h-3" />}
                  เสียง
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const nextVib = !effectivePref.vibrate;
                    updatePref({ ...effectivePref, vibrate: nextVib });
                    if (nextVib) triggerMobileVibration(false);
                  }}
                  className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-bold border cursor-pointer ${
                    effectivePref.vibrate
                      ? 'bg-[#0B3D91] text-white border-[#0B3D91]'
                      : 'bg-white text-slate-600 border-slate-200'
                  }`}
                >
                  <Vibrate className="w-3 h-3" />
                  สั่น
                </button>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-1.5 text-[11px]">
              {[
                { key: 'newJobs', label: 'งานซ่อม / GPS / กำลังเสริม' },
                { key: 'slaAlerts', label: 'งานค้าง / เกิน SLA' },
                { key: 'stockPr', label: 'คลังอะไหล่ / โอนย้าย / PR-PO' },
                { key: 'attendance', label: 'ลงเวลาเข้า-ออก / สาย / OT' },
                { key: 'finance', label: 'การเงิน / ใบวางบิล / สลิป / MA' },
                { key: 'pmReminders', label: 'แผน PM / มิเตอร์น้ำ-ไฟ / Asset' },
                { key: 'system', label: 'พนักงาน / แผนก / ซิงก์คลาวด์' },
              ].map((row) => {
                const k = row.key as keyof PushNotificationPrefs['categories'];
                const checked = effectivePref.categories[k] !== false;
                return (
                  <label
                    key={row.key}
                    className="flex items-center gap-1.5 bg-white border border-slate-200 rounded-lg px-2 py-1.5 cursor-pointer"
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={(e) =>
                        updatePref({
                          ...effectivePref,
                          categories: {
                            ...effectivePref.categories,
                            [k]: e.target.checked,
                          },
                        })
                      }
                      className="rounded border-slate-300 text-[#0B3D91] focus:ring-[#1565C0]"
                    />
                    <span className="truncate font-medium text-slate-700">{row.label}</span>
                  </label>
                );
              })}
            </div>
          </div>
        )}

        {/* Module Filter Tabs */}
        <div className="px-3 py-2 border-b border-slate-100 flex items-center gap-1.5 overflow-x-auto bg-white">
          {MODULE_FILTER_TABS.map((tab) => {
            const active = selectedModule === tab.key;
            const badgeCount = unreadByModule[tab.key] || 0;
            return (
              <button
                key={tab.key}
                type="button"
                onClick={() => setSelectedModule(tab.key)}
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold whitespace-nowrap transition cursor-pointer ${
                  active
                    ? 'bg-[#0B3D91] text-white'
                    : 'bg-[#F4F7FB] text-slate-600 hover:bg-blue-50 hover:text-[#0B3D91]'
                }`}
              >
                {tab.label}
                {badgeCount > 0 && (
                  <span
                    className={`px-1.5 py-0.2 rounded-full text-[10px] ${
                      active ? 'bg-white/25 text-white' : 'bg-rose-600 text-white'
                    }`}
                  >
                    {badgeCount}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {/* Action Strip */}
        <div className="px-4 py-2 border-b border-slate-100 flex items-center justify-between gap-2 text-xs">
          <button
            type="button"
            onClick={() => void onMarkAllRead()}
            className="inline-flex items-center gap-1 font-semibold text-[#0B3D91] hover:underline cursor-pointer"
          >
            <CheckCheck className="w-3.5 h-3.5" />
            ทำเครื่องหมายว่าอ่านแล้วทั้งหมด
          </button>
          {isAdmin && onClearAll && notifications.length > 0 && (
            <button
              type="button"
              onClick={() => void onClearAll()}
              className="inline-flex items-center gap-1 font-semibold text-rose-600 hover:underline cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              ล้างทั้งหมด
            </button>
          )}
        </div>

        {/* Notification List */}
        <div className="flex-1 overflow-y-auto divide-y divide-slate-100">
          {filteredNotifications.length === 0 ? (
            <div className="p-10 text-center text-slate-400">
              <Bell className="w-10 h-10 mx-auto mb-2 opacity-30" />
              <div className="text-sm font-semibold text-slate-600">
                ยังไม่มีแจ้งเตือนในหมวดนี้
              </div>
              <div className="text-xs mt-1">
                เมื่อมีกิจกรรมจากงานซ่อม คลัง ลงเวลา การเงิน PM หรือมิเตอร์ จะเด้งแจ้งเตือนทันทีบนมือถือ
              </div>
            </div>
          ) : (
            filteredNotifications.map((item) => {
              const isUnread = !(item.readBy || []).includes(currentUserId);
              const meta = EVENT_BADGE_MAP[item.eventType] || {
                label: 'ระบบ',
                cls: 'bg-slate-100 text-slate-700',
              };
              const isUrgent = item.priority === 'urgent';
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    onSelectNotification(item);
                    onClose();
                  }}
                  className={`w-full text-left p-3.5 hover:bg-[#F4F7FB] transition-colors flex items-start gap-3 cursor-pointer ${
                    isUnread ? 'bg-blue-50/40' : 'bg-white'
                  }`}
                >
                  <div className="w-14 h-14 rounded-xl overflow-hidden border border-slate-200 bg-[#F4F7FB] shrink-0 relative">
                    <img
                      src={item.imageUrl || '/pwa-512x512.png'}
                      alt={item.title}
                      className="w-full h-full object-cover"
                      onError={(e) => {
                        (e.currentTarget as HTMLImageElement).src = '/pwa-512x512.png';
                      }}
                    />
                    {isUnread && (
                      <span
                        className={`absolute top-1 left-1 w-2.5 h-2.5 rounded-full ring-2 ring-white ${
                          isUrgent ? 'bg-rose-500' : 'bg-[#0B3D91]'
                        }`}
                      />
                    )}
                  </div>
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex items-center justify-between gap-1.5">
                      <span className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${meta.cls}`}>
                        {meta.label}
                      </span>
                      <span className="text-[10px] text-slate-400 tabular-nums shrink-0">
                        {formatNotiTime(item.timestamp)}
                      </span>
                    </div>
                    <div className="text-xs font-bold text-slate-900 line-clamp-1">
                      {item.title}
                    </div>
                    <p className="text-[11px] text-slate-600 line-clamp-2 leading-relaxed">
                      {item.message}
                    </p>
                  </div>
                </button>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
};
