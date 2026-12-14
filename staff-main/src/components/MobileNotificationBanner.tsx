import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Bell,
  CheckCheck,
  ChevronRight,
  Image as ImageIcon,
  SlidersHorizontal,
  Smartphone,
  Trash2,
  Vibrate,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import type { AppView, MobileNotificationItem } from '../types';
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
  onDismiss: () => void;
  onOpen: (item: MobileNotificationItem) => void;
}

const EVENT_BADGE_MAP: Record<string, { label: string; cls: string }> = {
  new_repair: { label: 'แจ้งซ่อมใหม่', cls: 'bg-blue-100 text-[#0F244A]' },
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
  quotation: { label: 'ใบเสนอราคา', cls: 'bg-blue-100 text-[#0F244A]' },
  billing: { label: 'ใบวางบิล / แจ้งหนี้', cls: 'bg-blue-100 text-[#0F244A]' },
  expense: { label: 'ค่าใช้จ่าย / ต้นทุน', cls: 'bg-orange-100 text-orange-800' },
  contract: { label: 'สัญญาบำรุงรักษา MA', cls: 'bg-sky-100 text-sky-800' },
  pm_alert: { label: 'แผนบำรุงรักษา PM', cls: 'bg-rose-100 text-rose-700' },
  utility_meter: { label: 'มิเตอร์น้ำ-ไฟ', cls: 'bg-cyan-100 text-cyan-800' },
  asset: { label: 'เครื่องจักร / ทรัพย์สิน', cls: 'bg-slate-100 text-slate-700' },
  employee_update: { label: 'พนักงาน / HR', cls: 'bg-slate-100 text-slate-700' },
  department: { label: 'แผนกและสิทธิ์', cls: 'bg-slate-100 text-slate-700' },
  user_access: { label: 'บัญชีผู้ใช้งาน', cls: 'bg-slate-100 text-slate-700' },
  daily_summary: { label: 'สรุปผู้บริหาร', cls: 'bg-blue-100 text-[#0F244A]' },
  system: { label: 'ระบบ / คลาวด์', cls: 'bg-slate-100 text-slate-700' },
  test: { label: 'ทดสอบแจ้งเตือน', cls: 'bg-blue-100 text-[#0F244A]' },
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
 * Mobile Heads-Up Rich Notification Banner (Text + Image Preview)
 * Slides in cleanly at the top of mobile & desktop screens whenever an event arrives.
 */
export const MobileNotificationBanner: React.FC<MobileNotificationBannerProps> = ({
  activeItem,
  onDismiss,
  onOpen,
}) => {
  const [paused, setPaused] = useState(false);
  const [expandedImage, setExpandedImage] = useState(false);

  useEffect(() => {
    setExpandedImage(false);
    if (!activeItem || paused) return;
    const timer = window.setTimeout(() => {
      onDismiss();
    }, 9000);
    return () => window.clearTimeout(timer);
  }, [activeItem, paused, onDismiss]);

  if (!activeItem) return null;

  const meta = EVENT_BADGE_MAP[activeItem.eventType] || {
    label: 'แจ้งเตือนระบบ',
    cls: 'bg-blue-100 text-[#0F244A]',
  };
  const isUrgent = activeItem.priority === 'urgent';
  const hasImage = Boolean(activeItem.imageUrl && activeItem.imageUrl.trim());

  return (
    <div
      className="fixed top-3 left-1/2 -translate-x-1/2 z-[60] w-[calc(100vw-1.25rem)] max-w-md pointer-events-auto"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      role="alert"
      aria-live="polite"
    >
      <div
        className={`rounded-2xl bg-white/95 backdrop-blur-md shadow-2xl border overflow-hidden transition-all ${
          isUrgent
            ? 'border-rose-300 ring-2 ring-rose-200/70'
            : 'border-blue-500/30 ring-2 ring-[#1565C0]/15'
        }`}
      >
        <div className={`h-1 w-full ${isUrgent ? 'bg-rose-500' : 'bg-blue-600'}`} />

        <div className="p-3.5 space-y-2.5">
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <div
                className={`w-7 h-7 rounded-xl flex items-center justify-center shrink-0 ${
                  isUrgent ? 'bg-rose-100 text-rose-600' : 'bg-[#F4F7FB] text-[#0F244A]'
                }`}
              >
                {isUrgent ? <AlertTriangle className="w-4 h-4" /> : <Bell className="w-4 h-4" />}
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-1.5 flex-wrap">
                  <span className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${meta.cls}`}>
                    {meta.label}
                  </span>
                  {activeItem.ticketId && (
                    <span className="font-mono text-[10px] font-bold text-slate-500">
                      #{activeItem.ticketId}
                    </span>
                  )}
                  <span className="text-[10px] text-slate-400 tabular-nums">
                    {formatNotiTime(activeItem.timestamp)}
                  </span>
                </div>
                <div className="text-xs font-bold text-slate-900 leading-snug mt-0.5 line-clamp-1">
                  {activeItem.title}
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={onDismiss}
              aria-label="ปิดแถบแจ้งเตือน"
              className="p-1 rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700 cursor-pointer shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="flex items-start gap-3">
            <p className="text-xs text-slate-600 leading-relaxed flex-1 line-clamp-3">
              {activeItem.message}
            </p>
            {hasImage && !expandedImage && (
              <button
                type="button"
                onClick={() => setExpandedImage(true)}
                title="แตะเพื่อขยายรูปภาพ"
                className="relative w-16 h-16 rounded-xl overflow-hidden border border-slate-200 bg-[#F4F7FB] shrink-0 group cursor-pointer"
              >
                <img
                  src={activeItem.imageUrl}
                  alt={activeItem.title}
                  className="w-full h-full object-cover group-hover:scale-105 transition-transform"
                  onError={(e) => {
                    (e.currentTarget as HTMLImageElement).src = '/pwa-512x512.png';
                  }}
                />
                <span className="absolute bottom-0.5 right-0.5 bg-slate-900/65 text-white rounded p-0.5">
                  <ImageIcon className="w-2.5 h-2.5" />
                </span>
              </button>
            )}
          </div>

          {hasImage && expandedImage && (
            <div className="rounded-xl overflow-hidden border border-slate-200 bg-[#F4F7FB]">
              <img
                src={activeItem.imageUrl}
                alt={activeItem.title}
                className="w-full max-h-56 object-contain bg-slate-50"
                onError={(e) => {
                  (e.currentTarget as HTMLImageElement).src = '/pwa-512x512.png';
                }}
              />
            </div>
          )}

          <div className="flex items-center justify-between gap-2 pt-1 border-t border-slate-100">
            <button
              type="button"
              onClick={() => setExpandedImage((v) => !v)}
              className="text-[11px] font-semibold text-slate-500 hover:text-[#0F244A] cursor-pointer"
            >
              {expandedImage ? 'ย่อรูปภาพ' : 'ดูรูปภาพเต็ม'}
            </button>
            <button
              type="button"
              onClick={() => {
                onOpen(activeItem);
                onDismiss();
              }}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-[11px] font-bold shadow-sm cursor-pointer transition-colors"
            >
              เปิดดูรายละเอียด
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>
    </div>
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
      className="fixed inset-0 z-[65] flex justify-end bg-[#09152B]/45 backdrop-blur-xs"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-md bg-white h-full shadow-2xl flex flex-col border-l border-slate-200/80">
        {/* Header */}
        <div className="px-4 py-4 bg-gradient-to-br from-[#09152B] via-[#0F244A] to-[#173A7A] text-white flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-blue-600 text-white flex items-center justify-center shadow-sm ring-1 ring-white/20">
              <Bell className="w-4 h-4" />
            </div>
            <div>
              <h3 className="font-display text-sm font-bold text-white">แจ้งเตือนทุกระบบบนมือถือ</h3>
              <p className="text-[11px] text-blue-200">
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
                    ? 'bg-blue-600 text-white'
                    : 'text-blue-100 hover:bg-white/15 hover:text-white'
                }`}
              >
                <SlidersHorizontal className="w-4 h-4" />
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg text-blue-100 hover:bg-white/15 hover:text-white cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* 1-Tap Phone OS Notification Permission Banner */}
        {notifPerm !== 'granted' && notifPerm !== 'unsupported' && (
          <div className="px-4 py-2.5 bg-blue-50 border-b border-blue-200/70 flex items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="text-xs font-bold text-[#0F244A] flex items-center gap-1.5">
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
              className="shrink-0 px-3 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-[11px] font-bold cursor-pointer"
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
                      ? 'bg-blue-600 text-white border-blue-600'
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
                      ? 'bg-blue-600 text-white border-blue-600'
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
                      className="rounded border-slate-300 text-[#0F244A] focus:ring-[#1565C0]"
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
                    ? 'bg-blue-600 text-white'
                    : 'bg-[#F4F7FB] text-slate-600 hover:bg-blue-50 hover:text-[#0F244A]'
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
            className="inline-flex items-center gap-1 font-semibold text-[#0F244A] hover:underline cursor-pointer"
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
                          isUrgent ? 'bg-rose-500' : 'bg-blue-600'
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
