import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  Minus,
  Plus,
  ShieldCheck,
  ShoppingCart,
  Trash2,
  X
} from 'lucide-react';
import {
  HARDWARE_GEAR_CATALOG,
  SCANNER_TIER_MATRIX,
  SHOPEE_JF327_URL
} from '../data/hardwareGear';
import { isWebBluetoothSupported, isWebSerialSupported } from '../services/obdTransport';
import { AdapterHardwareInfo, MotorcycleModel } from '../types/diagnostic';

export interface GearCartEntry {
  itemId: string;
  qty: number;
}

interface HardwareGearDrawerProps {
  open: boolean;
  initialTab?: 'cart' | 'recheck';
  model: MotorcycleModel;
  hardwareInfo: AdapterHardwareInfo | null;
  cart: GearCartEntry[];
  onChangeCart: (next: GearCartEntry[]) => void;
  onClose: () => void;
}

export function HardwareGearDrawer({
  open,
  initialTab = 'cart',
  model,
  hardwareInfo,
  cart,
  onChangeCart,
  onClose
}: HardwareGearDrawerProps) {
  const [activeTab, setActiveTab] = useState<'cart' | 'recheck'>(initialTab);
  const [copiedSummary, setCopiedSummary] = useState(false);

  useEffect(() => {
    if (open) {
      setActiveTab(initialTab);
    }
  }, [open, initialTab]);

  const bleReady = isWebBluetoothSupported();
  const serialReady = isWebSerialSupported();
  const secureContext = typeof window !== 'undefined' ? window.isSecureContext : true;

  const recommendedCable = useMemo(
    () =>
      HARDWARE_GEAR_CATALOG.find(
        (item) => item.category === 'cable' && item.connectorMatch?.includes(model.connector)
      ) ?? null,
    [model.connector]
  );

  const totalItems = useMemo(() => cart.reduce((acc, c) => acc + c.qty, 0), [cart]);

  if (!open) return null;

  const getQty = (id: string) => cart.find((c) => c.itemId === id)?.qty ?? 0;

  const setItemQty = (id: string, qty: number) => {
    const clean = Math.max(0, Math.min(20, qty));
    if (clean === 0) {
      onChangeCart(cart.filter((c) => c.itemId !== id));
      return;
    }
    const exists = cart.some((c) => c.itemId === id);
    if (exists) {
      onChangeCart(cart.map((c) => (c.itemId === id ? { ...c, qty: clean } : c)));
    } else {
      onChangeCart([...cart, { itemId: id, qty: clean }]);
    }
  };

  const addRecommendedBundle = () => {
    const next = [...cart];
    const ensure = (id: string) => {
      if (!next.some((c) => c.itemId === id)) {
        next.push({ itemId: id, qty: 1 });
      }
    };
    ensure('jf327-scanner');
    if (recommendedCable) {
      ensure(recommendedCable.id);
    }
    onChangeCart(next);
  };

  const handleCopyChecklist = async () => {
    const lines = cart
      .map((entry) => {
        const item = HARDWARE_GEAR_CATALOG.find((g) => g.id === entry.itemId);
        return item ? `- ${item.name} (${item.variantLabel}) x${entry.qty}` : null;
      })
      .filter(Boolean);
    const text =
      lines.length > 0
        ? `รายการอุปกรณ์สแกนสำหรับ ${model.brand} ${model.name}:\n${lines.join('\n')}\nลิงก์สินค้า Shopee: ${SHOPEE_JF327_URL}`
        : `OBD2 JF327 + สายแปลงปลั๊กสำหรับ ${model.brand} ${model.name}: ${SHOPEE_JF327_URL}`;

    try {
      await navigator.clipboard.writeText(text);
      setCopiedSummary(true);
      window.setTimeout(() => setCopiedSummary(false), 2200);
    } catch {
      // Clipboard blocked in restricted context
    }
  };

  const isEuro5OrObd2 =
    model.connector === 'euro5-6pin' ||
    model.connector === 'obd2-16pin' ||
    model.protocol.toUpperCase().includes('15765');

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-black/60"
      role="dialog"
      aria-modal="true"
      aria-labelledby="hardware-drawer-title"
    >
      <div className="w-full max-w-2xl h-full bg-white dark:bg-[#0E141C] border-l border-slate-200 dark:border-slate-800 flex flex-col overflow-hidden">
        {/* Drawer Header */}
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-4 shrink-0">
          <div className="min-w-0">
            <h2
              id="hardware-drawer-title"
              className="font-display text-lg font-semibold text-slate-900 dark:text-slate-50 truncate"
            >
              รถเข็นชุดสายสแกน & รีเช็คความเข้ากันได้ก่อนใช้งานจริง
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 truncate">
              รุ่นรถที่เลือกตอนนี้: {model.brand} {model.name} ({model.protocol})
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="ปิดหน้าต่าง"
            className="p-2 rounded-md border border-slate-200 dark:border-slate-800 text-slate-500 hover:text-slate-900 dark:hover:text-slate-100 cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Sub-tab Switcher */}
        <div className="px-5 py-2.5 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0B0F14] flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setActiveTab('cart')}
            className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
              activeTab === 'cart'
                ? 'bg-amber-500 text-slate-950'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
            }`}
          >
            <ShoppingCart className="w-3.5 h-3.5" />
            รถเข็น JFIND JF327 ({totalItems})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('recheck')}
            className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
              activeTab === 'recheck'
                ? 'bg-amber-500 text-slate-950'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
            }`}
          >
            <ShieldCheck className="w-3.5 h-3.5" />
            รีเช็ค JFIND JF327 BLE & รุ่นสูงขึ้น
          </button>
        </div>

        {/* Drawer Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {activeTab === 'cart' ? (
            <>
              {/* Smart Match Recommendation for Current Bike */}
              <div className="rounded-lg border border-amber-500/40 bg-amber-500/10 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="space-y-1">
                  <div className="text-xs font-semibold text-amber-900 dark:text-amber-200">
                    ชุดอุปกรณ์แนะนำสำหรับ {model.brand} {model.name}
                  </div>
                  <p className="text-xs text-amber-900/80 dark:text-amber-200/80 leading-relaxed">
                    {recommendedCable
                      ? `ใช้หัวอ่าน JFIND JF327 Scanner BLE คู่กับ "${recommendedCable.name}"`
                      : model.connector === 'obd2-16pin'
                      ? 'รุ่นนี้เป็นปลั๊ก OBD-II 16-Pin มาตรฐาน เสียบหัวอ่าน JFIND JF327 Scanner BLE เข้าปลั๊กรถได้โดยตรง ไม่ต้องใช้สายแปลง'
                      : 'เลือกหัวอ่าน JFIND JF327 Scanner BLE และสายแปลงให้ตรงตามผังพินของรถรุ่นนี้'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={addRecommendedBundle}
                  className="px-3.5 py-2 rounded-md bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer"
                >
                  + จัดชุดตรงรุ่นลงรถเข็น
                </button>
              </div>

              {/* Selectable Product & Cable Variants from User's Shopee Link */}
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                    เลือกตัวเลือกสินค้าในร้าน Shopee (JFIND JF327 Scanner BLE + สายแปลง 3Pin / 4Pin / 6Pin)
                  </h3>
                  <a
                    href={SHOPEE_JF327_URL}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-xs font-medium text-amber-600 dark:text-amber-400 hover:underline whitespace-nowrap shrink-0"
                  >
                    ดูหน้าสินค้า Shopee
                    <ExternalLink className="w-3 h-3" />
                  </a>
                </div>

                {HARDWARE_GEAR_CATALOG.map((item) => {
                  const qty = getQty(item.id);
                  const isMatchForModel =
                    item.category === 'scanner' ||
                    (item.connectorMatch?.includes(model.connector) ?? false);

                  return (
                    <div
                      key={item.id}
                      className={`rounded-lg border p-4 space-y-2.5 transition-colors ${
                        qty > 0
                          ? 'border-amber-500 bg-amber-500/5'
                          : 'border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-[#121821]'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] font-mono">
                            <span className="text-amber-600 dark:text-amber-400 font-semibold">
                              {item.category === 'scanner' ? 'ตัวเครื่องสแกน' : 'สายแปลงปลั๊ก'}
                            </span>
                            {isMatchForModel && (
                              <>
                                <span className="text-slate-400">·</span>
                                <span className="text-emerald-600 dark:text-emerald-400 font-semibold">
                                  ตรงกับรุ่นที่เลือก
                                </span>
                              </>
                            )}
                          </div>
                          <div className="text-sm font-semibold text-slate-900 dark:text-slate-50 mt-0.5">
                            {item.name}
                          </div>
                          <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                            {item.variantLabel}
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          {qty === 0 ? (
                            <button
                              type="button"
                              onClick={() => setItemQty(item.id, 1)}
                              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-md bg-slate-900 dark:bg-slate-100 hover:opacity-90 text-white dark:text-slate-900 text-xs font-semibold whitespace-nowrap cursor-pointer"
                            >
                              <Plus className="w-3.5 h-3.5" />
                              เพิ่มลงรถเข็น
                            </button>
                          ) : (
                            <div className="inline-flex items-center rounded-md border border-amber-500/60 bg-white dark:bg-[#0D131A]">
                              <button
                                type="button"
                                onClick={() => setItemQty(item.id, qty - 1)}
                                aria-label="ลดจำนวน"
                                className="p-1.5 text-slate-600 dark:text-slate-300 hover:text-rose-500 cursor-pointer"
                              >
                                {qty === 1 ? <Trash2 className="w-3.5 h-3.5" /> : <Minus className="w-3.5 h-3.5" />}
                              </button>
                              <span className="px-2.5 font-mono text-xs font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                                {qty}
                              </span>
                              <button
                                type="button"
                                onClick={() => setItemQty(item.id, qty + 1)}
                                aria-label="เพิ่มจำนวน"
                                className="p-1.5 text-slate-600 dark:text-slate-300 hover:text-amber-500 cursor-pointer"
                              >
                                <Plus className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          )}
                        </div>
                      </div>

                      <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                        {item.compatibilityNote}
                      </p>

                      <ul className="space-y-1 text-[11px] text-slate-500 dark:text-slate-400">
                        {item.highlights.map((h, idx) => (
                          <li key={idx}>• {h}</li>
                        ))}
                      </ul>
                    </div>
                  );
                })}
              </div>
            </>
          ) : (
            /* TAB 2: PRE-USE COMPATIBILITY RECHECK & HIGHER-TIER SUPPORT */
            <div className="space-y-5">
              {/* Live Device & Browser Preflight Checklist */}
              <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#121821] p-4 space-y-3">
                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  ผลรีเช็คความพร้อมของเครื่องและรุ่นรถก่อนใช้งานจริง
                </h3>
                <div className="divide-y divide-slate-200 dark:divide-slate-800 text-xs">
                  <div className="py-2.5 flex items-start justify-between gap-3">
                    <div>
                      <div className="font-medium text-slate-900 dark:text-slate-100">
                        1. การรองรับ Web Bluetooth BLE (สำหรับ JFIND JF327 Scanner BLE / Vgate / vLinker)
                      </div>
                      <div className="text-slate-500 dark:text-slate-400 mt-0.5">
                        {bleReady
                          ? 'เบราว์เซอร์รองรับ Web Bluetooth พร้อมเชื่อมต่อหัวอ่าน JFIND JF327 Scanner BLE ได้ทันที'
                          : 'เบราว์เซอร์ปัจจุบันไม่รองรับ Web Bluetooth (แนะนำเปิดด้วย Chrome บน Android หรือคอมพิวเตอร์ Windows/Mac)'}
                      </div>
                    </div>
                    <span
                      className={`font-semibold whitespace-nowrap shrink-0 ${
                        bleReady ? 'text-emerald-600 dark:text-emerald-400' : 'text-amber-600 dark:text-amber-400'
                      }`}
                    >
                      {bleReady ? '● พร้อมใช้งาน' : '▲ แนะนำใช้ Chrome'}
                    </span>
                  </div>

                  <div className="py-2.5 flex items-start justify-between gap-3">
                    <div>
                      <div className="font-medium text-slate-900 dark:text-slate-100">
                        2. การรองรับ Web Serial USB (สำหรับสาย USB ELM327 / FTDI / CH340)
                      </div>
                      <div className="text-slate-500 dark:text-slate-400 mt-0.5">
                        {serialReady
                          ? 'รองรับการเสียบสาย USB OBD2 / K-Line ผ่านคอมพิวเตอร์โดยตรง'
                          : 'อุปกรณ์มือถือจะใช้ Bluetooth BLE แทน (Web Serial รองรับบน Chrome/Edge เดสก์ท็อป)'}
                      </div>
                    </div>
                    <span
                      className={`font-semibold whitespace-nowrap shrink-0 ${
                        serialReady ? 'text-emerald-600 dark:text-emerald-400' : 'text-slate-500'
                      }`}
                    >
                      {serialReady ? '● พร้อมใช้งาน' : '○ เดสก์ท็อปเท่านั้น'}
                    </span>
                  </div>

                  <div className="py-2.5 flex items-start justify-between gap-3">
                    <div>
                      <div className="font-medium text-slate-900 dark:text-slate-100">
                        3. ความเข้ากันได้ของ JFIND JF327 Scanner BLE กับรุ่น {model.brand} {model.name}
                      </div>
                      <div className="text-slate-500 dark:text-slate-400 mt-0.5 leading-relaxed">
                        {isEuro5OrObd2
                          ? `รุ่นนี้ใช้ระบบ ${model.protocol} รองรับการอ่านโค้ด (Mode 03/07), ลบโค้ด (Mode 04) และค่าสดร่วมกับ JFIND JF327 Scanner BLE + สายแปลงได้เต็มประสิทธิภาพ`
                          : `รุ่นนี้เป็นระบบ ${model.protocol} — หัวอ่าน JFIND JF327 Scanner BLE (ชิป PIC18F25K80 V1.5) รองรับมาตรฐาน K-Line ISO 9141-2 / KWP2000 ผ่านสายแปลงปลั๊ก แต่หากเป็นรถรุ่นปีเก่าที่ล็อกโปรโตคอลเฉพาะโรงงาน (ไม่ตอบ Mode 03) สามารถใช้คู่มือจั๊มปลั๊ก SCS และตัวนับไฟกระพริบในแอปแทนได้`}
                      </div>
                    </div>
                    <span
                      className={`font-semibold whitespace-nowrap shrink-0 ${
                        isEuro5OrObd2
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : 'text-amber-600 dark:text-amber-400'
                      }`}
                    >
                      {isEuro5OrObd2 ? '● รองรับ 100%' : '▲ รองรับ (เช็คสายแปลง)'}
                    </span>
                  </div>

                  <div className="py-2.5 flex items-start justify-between gap-3">
                    <div>
                      <div className="font-medium text-slate-900 dark:text-slate-100">
                        4. สถานะหัวอ่านที่เชื่อมต่ออยู่ในขณะนี้
                      </div>
                      <div className="text-slate-500 dark:text-slate-400 mt-0.5 font-mono">
                        {hardwareInfo
                          ? `${hardwareInfo.chipset} · โปรโตคอล: ${hardwareInfo.activeProtocol}${
                              hardwareInfo.batteryVoltage ? ` · แบต ${hardwareInfo.batteryVoltage}V` : ''
                            }`
                          : 'ยังไม่ได้เชื่อมต่อหัวอ่านจริง (เมื่อกดเชื่อมต่อ แอปจะตรวจสอบชิป PIC18F25K80 / STN อัตโนมัติ)'}
                      </div>
                    </div>
                    <span
                      className={`font-semibold whitespace-nowrap shrink-0 ${
                        hardwareInfo ? 'text-emerald-600 dark:text-emerald-400' : 'text-slate-500'
                      }`}
                    >
                      {hardwareInfo ? '● ตรวจพบชิปแล้ว' : '○ รอเชื่อมต่อ'}
                    </span>
                  </div>

                  {!secureContext && (
                    <div className="py-2.5 flex items-center gap-2 text-rose-600 dark:text-rose-400">
                      <AlertTriangle className="w-4 h-4 shrink-0" />
                      <span>ต้องเปิดผ่าน HTTPS เพื่อให้เบราว์เซอร์อนุญาตใช้งาน Bluetooth / USB</span>
                    </div>
                  )}
                </div>
              </div>

              {/* Dedicated JFIND JF327 Scanner BLE Technical Profile */}
              <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/5 p-4 space-y-2 text-xs">
                <div className="font-semibold text-emerald-700 dark:text-emerald-300">
                  โปรไฟล์การเชื่อมต่อเฉพาะรุ่น: JFIND · Model JF327 Scanner BLE
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-1.5 text-slate-600 dark:text-slate-300">
                  <div>
                    <span className="text-slate-500">ชื่อ Bluetooth ที่พบได้:</span>{' '}
                    <span className="font-mono text-slate-900 dark:text-slate-100">
                      JFIND / JF327 / OBDII / V-LINK
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-500">GATT Service UUID:</span>{' '}
                    <span className="font-mono text-slate-900 dark:text-slate-100">
                      FFF0 · FFE0 · ABF0 · AE00 · 18F0
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-500">จับคู่ช่องรับ-ส่ง TX/RX:</span>{' '}
                    <span className="font-mono text-slate-900 dark:text-slate-100">
                      FFF2/FFF1 · ABF1/ABF2 · 2AF1/2AF0
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-500">การปลุกชิปและส่งคำสั่ง:</span>{' '}
                    <span className="text-slate-900 dark:text-slate-100">
                      แบ่งแพ็กเก็ต 20-byte + ลอง ATZ ซ้ำอัตโนมัติ
                    </span>
                  </div>
                </div>
              </div>

              {/* Direct Answer: JF327 vs Higher-Tier Scanners */}
              <div className="space-y-3">
                <div>
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    เปรียบเทียบความเข้ากันได้: JFIND JF327 Scanner BLE และรุ่นที่สูงขึ้น
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 leading-relaxed">
                    แอป MotoDiag ECU อัปเกรดไดรเวอร์ BLE GATT (ครบทุก UUID: FFF0, FFE0, ABF0, AE00, 18F0, E781, 4953, 6E40) พร้อมจับคู่ช่อง TX/RX อัตโนมัติสำหรับ JFIND JF327 Scanner BLE ไปจนถึงรุ่นโปรระดับอู่ซ่อม
                  </p>
                </div>

                <div className="space-y-3">
                  {SCANNER_TIER_MATRIX.map((tier) => (
                    <div
                      key={tier.id}
                      className={`rounded-lg border p-4 space-y-2 ${
                        tier.isUserLinkModel
                          ? 'border-amber-500/50 bg-amber-500/5'
                          : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121821]'
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="text-xs font-semibold text-amber-600 dark:text-amber-400">
                          {tier.tierLabel}
                        </div>
                        <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-600 dark:text-emerald-400">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          {tier.supportedInApp === 'full' ? 'รองรับเต็มระบบ (Pro)' : 'รองรับในแอปนี้'}
                        </span>
                      </div>

                      <div className="text-sm font-semibold text-slate-900 dark:text-slate-50">
                        {tier.models}
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-1.5 pt-1 text-xs text-slate-600 dark:text-slate-400">
                        <div>
                          <span className="text-slate-500">ชิปเซ็ต:</span>{' '}
                          <span className="font-mono text-slate-800 dark:text-slate-200">{tier.chipset}</span>
                        </div>
                        <div>
                          <span className="text-slate-500">การเชื่อมต่อ:</span>{' '}
                          <span className="text-slate-800 dark:text-slate-200">{tier.connection}</span>
                        </div>
                        <div>
                          <span className="text-slate-500">อ่าน/ลบโค้ด:</span>{' '}
                          <span className="text-slate-800 dark:text-slate-200">{tier.readClearDtc}</span>
                        </div>
                        <div>
                          <span className="text-slate-500">ความเร็วค่าสด:</span>{' '}
                          <span className="text-slate-800 dark:text-slate-200">{tier.liveDataSpeed}</span>
                        </div>
                        <div className="sm:col-span-2">
                          <span className="text-slate-500">Active Test / UDS:</span>{' '}
                          <span className="text-slate-800 dark:text-slate-200">{tier.activeTestUds}</span>
                        </div>
                      </div>

                      <div className="pt-2 border-t border-slate-200/80 dark:border-slate-800 text-[11px] text-slate-500 dark:text-slate-400">
                        เหมาะสำหรับ: {tier.bestFor}
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Important Real-Use Caution Note */}
              <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0D131A] p-4 space-y-1.5 text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                <div className="font-semibold text-slate-900 dark:text-slate-100">
                  ข้อควรตรวจสอบก่อนสั่งซื้อและก่อนเสียบรถจริง:
                </div>
                <div>
                  1. ใช้รุ่น <strong>JFIND JF327 Scanner BLE (Bluetooth BLE 4.0/5.0 · ชิป V1.5)</strong> — หลีกเลี่ยงรุ่น Bluetooth 2.0/3.0 แบบเก่าที่เบราว์เซอร์มือถือไม่สามารถค้นหาผ่าน Web Bluetooth ได้
                </div>
                <div>
                  2. ตรวจสอบจำนวนพินปลั๊กที่ตัวรถจริง (3-Pin / 4-Pin / 6-Pin) ให้ตรงกับสายแปลงก่อนกดสั่งซื้อใน Shopee
                </div>
                <div>
                  3. ก่อนกดเชื่อมต่อในแอป ให้เปิด Bluetooth + Location (GPS) บนมือถือ Android บิดสวิตช์กุญแจไปที่ ON และ<strong>ไม่ต้องจับคู่ (Pair) ในตั้งค่ามือถือล่วงหน้า</strong> ให้กดปุ่มเชื่อมต่อจากในแอปแล้วเลือกชื่อ JFIND / JF327 ได้เลย
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Sticky Cart Checkout Footer */}
        <div className="px-5 py-4 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0B0F14] space-y-2.5 shrink-0">
          {cart.length > 0 && (
            <div className="text-xs text-slate-600 dark:text-slate-300 flex items-center justify-between gap-2">
              <span className="truncate">
                เลือกไว้ในรถเข็น <strong>{totalItems} ชิ้น</strong> (
                {cart
                  .map((c) => {
                    const g = HARDWARE_GEAR_CATALOG.find((x) => x.id === c.itemId);
                    return g ? `${g.category === 'scanner' ? 'JF327' : g.id.replace('cable-', '')} ×${c.qty}` : '';
                  })
                  .filter(Boolean)
                  .join(', ')}
                )
              </span>
              <button
                type="button"
                onClick={() => void handleCopyChecklist()}
                className="inline-flex items-center gap-1 text-amber-600 dark:text-amber-400 hover:underline whitespace-nowrap shrink-0 cursor-pointer"
              >
                {copiedSummary ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                {copiedSummary ? 'คัดลอกรายการแล้ว' : 'คัดลอกรายการ'}
              </button>
            </div>
          )}

          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
            <a
              href={SHOPEE_JF327_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-md bg-amber-500 hover:bg-amber-400 text-slate-950 font-semibold text-sm transition-colors whitespace-nowrap"
            >
              <ShoppingCart className="w-4 h-4 shrink-0" />
              <span>ไปที่หน้าสินค้า Shopee เพื่อสั่งซื้อ (JF327 + สายแปลง)</span>
              <ExternalLink className="w-3.5 h-3.5 shrink-0" />
            </a>
            {cart.length > 0 && (
              <button
                type="button"
                onClick={() => onChangeCart([])}
                className="px-3.5 py-2.5 rounded-md border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-medium text-slate-700 dark:text-slate-300 whitespace-nowrap shrink-0 cursor-pointer"
              >
                ล้างรถเข็น
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
