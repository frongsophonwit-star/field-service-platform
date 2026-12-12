import { useMemo, useState } from 'react';
import { RotateCcw, Search, Zap } from 'lucide-react';
import { DtcRepairGuideCard } from './DtcRepairGuideCard';
import { DTC_DATABASE } from '../data/dtcDatabase';
import { CodeStandard, DtcDefinition } from '../types/diagnostic';

const STANDARD_TABS: Array<{ id: 'ALL' | CodeStandard; label: string }> = [
  { id: 'ALL', label: 'ทั้งหมด' },
  { id: 'OBD2', label: 'OBD-II (Euro 4/5)' },
  { id: 'HONDA_BLINK', label: 'Honda ไฟกระพริบ' },
  { id: 'YAMAHA_YDT', label: 'Yamaha YDT' },
  { id: 'SUZUKI_SDS', label: 'Suzuki SDS' },
  { id: 'KAWASAKI_KDS', label: 'Kawasaki KDS' }
];

function standardLabel(std: CodeStandard): string {
  switch (std) {
    case 'OBD2':
      return 'OBD-II';
    case 'HONDA_BLINK':
      return 'Honda MIL Blink';
    case 'YAMAHA_YDT':
      return 'Yamaha YDT';
    case 'SUZUKI_SDS':
      return 'Suzuki SDS';
    case 'KAWASAKI_KDS':
      return 'Kawasaki KDS';
  }
}

interface DtcLookupViewProps {
  isPro?: boolean;
  initialQuery?: string;
  onRequestUpgrade?: (featureLabel: string) => void;
}

export function DtcLookupView({ isPro = true, initialQuery = '', onRequestUpgrade }: DtcLookupViewProps) {
  const [query, setQuery] = useState(() => initialQuery.trim());
  const [standard, setStandard] = useState<'ALL' | CodeStandard>('ALL');
  const [expandedCode, setExpandedCode] = useState<string | null>(() => {
    const q = initialQuery.trim().toUpperCase();
    if (q) {
      const exact = DTC_DATABASE.find((d) => d.code.toUpperCase() === q);
      if (exact) return exact.code;
    }
    return DTC_DATABASE[0].code;
  });

  // Interactive Honda MIL Blink Counter state
  const [longBlinks, setLongBlinks] = useState(0);
  const [shortBlinks, setShortBlinks] = useState(0);

  const blinkTotal = longBlinks * 10 + shortBlinks;
  const matchedBlinkDtc = useMemo<DtcDefinition | null>(() => {
    if (blinkTotal === 0) return null;
    return (
      DTC_DATABASE.find(
        (d) => d.standard === 'HONDA_BLINK' && d.code === `BLINK-${blinkTotal}`
      ) ?? null
    );
  }, [blinkTotal]);

  const filteredCodes = useMemo(() => {
    const q = query.trim().toLowerCase();
    return DTC_DATABASE.filter((item) => {
      if (standard !== 'ALL' && item.standard !== standard) return false;
      if (!q) return true;
      return (
        item.code.toLowerCase().includes(q) ||
        (item.altCode?.toLowerCase().includes(q) ?? false) ||
        item.titleTh.toLowerCase().includes(q) ||
        item.titleEn.toLowerCase().includes(q) ||
        item.system.toLowerCase().includes(q)
      );
    });
  }, [query, standard]);

  return (
    <div className="space-y-5">
      {/* Interactive Honda Blink Decoder Tool */}
      <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121821] p-5">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-slate-50">
              ตัวช่วยถอดรหัสไฟกระพริบหน้าปัด (Honda PGM-FI MIL Blink Counter)
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              สำหรับรถฮอนด้าที่ไม่มีสายสแกน — นับจังหวะไฟรูปเครื่องยนต์กระพริบยาว (1.3 วินาที = 10) และกระพริบสั้น (0.3 วินาที = 1)
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setLongBlinks((v) => Math.min(9, v + 1))}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md bg-amber-500 hover:bg-amber-400 text-slate-950 font-semibold text-xs whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Zap className="w-3.5 h-3.5" />
              กระพริบยาว (+10)
            </button>
            <button
              type="button"
              onClick={() => setShortBlinks((v) => Math.min(9, v + 1))}
              className="px-3.5 py-2 rounded-md border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-800 dark:text-slate-100 font-semibold text-xs whitespace-nowrap shrink-0 cursor-pointer"
            >
              กระพริบสั้น (+1)
            </button>
            <button
              type="button"
              onClick={() => {
                setLongBlinks(0);
                setShortBlinks(0);
              }}
              aria-label="รีเซ็ตตัวนับไฟกระพริบ"
              className="inline-flex items-center gap-1 px-3 py-2 rounded-md border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 text-xs whitespace-nowrap shrink-0 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              ล้างค่า
            </button>
          </div>
        </div>

        <div className="mt-4 pt-4 border-t border-slate-200 dark:border-slate-800 flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="flex items-center gap-4 text-xs text-slate-600 dark:text-slate-400">
            <span>
              ยาว: <strong className="font-mono tabular-nums text-slate-900 dark:text-slate-100">{longBlinks}</strong>
            </span>
            <span aria-hidden="true">·</span>
            <span>
              สั้น: <strong className="font-mono tabular-nums text-slate-900 dark:text-slate-100">{shortBlinks}</strong>
            </span>
            <span aria-hidden="true">·</span>
            <span>
              รหัสรวม:{' '}
              <strong className="font-mono tabular-nums text-base text-amber-600 dark:text-amber-400">
                {blinkTotal > 0 ? `รหัส ${blinkTotal}` : '—'}
              </strong>
            </span>
          </div>

          <div className="text-sm text-slate-800 dark:text-slate-200">
            {blinkTotal === 0 ? (
              <span className="text-xs text-slate-500 dark:text-slate-400">
                ตัวอย่าง: กระพริบยาว 5 ครั้ง + สั้น 2 ครั้ง = รหัส 52 (เซ็นเซอร์ CKP)
              </span>
            ) : matchedBlinkDtc ? (
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                <span className="font-semibold text-amber-600 dark:text-amber-400">
                  {matchedBlinkDtc.titleTh}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setStandard('HONDA_BLINK');
                    setQuery(matchedBlinkDtc.code);
                    setExpandedCode(matchedBlinkDtc.code);
                  }}
                  className="text-xs underline text-slate-600 dark:text-slate-300 cursor-pointer"
                >
                  ดูวิธีซ่อม
                </button>
              </div>
            ) : (
              <span className="text-xs text-slate-500 dark:text-slate-400">
                ไม่พบรหัสไฟกระพริบ {blinkTotal} ในฐานข้อมูล Honda หลัก (รหัสที่พบบ่อย: 1, 7, 8, 9, 12, 21, 29, 33, 52, 54)
              </span>
            )}
          </div>
        </div>
      </div>

      {/* Search & Brand Standard Filter */}
      <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121821] p-5 space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="relative flex-1 max-w-md">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="ค้นหารหัสโค้ด เช่น P0122, BLINK-52, YDT-12, C14 หรือชื่อเซ็นเซอร์..."
              className="w-full pl-9 pr-3 py-2 rounded-md border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0D131A] text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-amber-500"
            />
          </div>

          <div className="flex flex-wrap items-center gap-1 p-1 rounded-md bg-slate-100 dark:bg-[#0D131A]">
            {STANDARD_TABS.map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setStandard(tab.id)}
                className={`px-2.5 py-1.5 rounded-sm text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  standard === tab.id
                    ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        <div className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
          แสดงผล {filteredCodes.length} จากทั้งหมด {DTC_DATABASE.length} รหัสข้อผิดพลาด
        </div>

        {/* High-density expandable DTC table */}
        <div className="border border-slate-200 dark:border-slate-800 rounded-md divide-y divide-slate-200 dark:divide-slate-800 overflow-hidden">
          {filteredCodes.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-500 dark:text-slate-400">
              ไม่พบรหัสข้อผิดพลาดที่ตรงกับคำค้นหา "{query}"
            </div>
          ) : (
            filteredCodes.map((item) => {
              const isOpen = expandedCode === item.code;
              return (
                <div key={item.code} className="bg-white dark:bg-[#121821]">
                  <button
                    type="button"
                    onClick={() => setExpandedCode(isOpen ? null : item.code)}
                    className="w-full text-left px-4 py-3.5 hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors flex flex-col sm:flex-row sm:items-center justify-between gap-2 cursor-pointer"
                  >
                    <div className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5 min-w-0">
                      <span className="font-mono text-sm font-semibold text-amber-600 dark:text-amber-400 tabular-nums w-24 shrink-0">
                        {item.code}
                      </span>
                      <span className="text-sm font-medium text-slate-900 dark:text-slate-100">
                        {item.titleTh}
                      </span>
                    </div>
                    <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400 shrink-0">
                      <span>{standardLabel(item.standard)}</span>
                      <span aria-hidden="true">·</span>
                      <span>{item.system}</span>
                    </div>
                  </button>

                  {isOpen && (
                    <div className="px-4 pb-5 pt-4 border-t border-slate-100 dark:border-slate-800/80 bg-slate-50/70 dark:bg-[#0D131A] space-y-4">
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500 dark:text-slate-400 font-mono">
                        <span>{item.titleEn}</span>
                        {item.altCode && (
                          <>
                            <span aria-hidden="true">/</span>
                            <span>รหัสเทียบเท่า: {item.altCode}</span>
                          </>
                        )}
                      </div>

                      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-sm">
                        <div>
                          <div className="text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                            อาการที่พบบ่อย
                          </div>
                          <ul className="space-y-1 text-xs text-slate-600 dark:text-slate-400">
                            {item.symptoms.map((sym, i) => (
                              <li key={i}>
                                {i + 1}. {sym}
                              </li>
                            ))}
                          </ul>
                        </div>
                        <div>
                          <div className="text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                            สาเหตุหลัก
                          </div>
                          <ul className="space-y-1 text-xs text-slate-600 dark:text-slate-400">
                            {item.causes.map((c, i) => (
                              <li key={i}>
                                {i + 1}. {c}
                              </li>
                            ))}
                          </ul>
                        </div>
                      </div>

                      <div className="pt-3 border-t border-slate-200 dark:border-slate-800">
                        <DtcRepairGuideCard
                          dtc={item}
                          compact
                          isPro={isPro}
                          onRequestUpgrade={onRequestUpgrade}
                        />
                      </div>
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
