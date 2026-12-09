import { ConnectorType } from '../types/diagnostic';

interface PinSpec {
  pin: string;
  label: string;
  wireColor: string;
  accentHex: string;
}

interface ConnectorInfo {
  title: string;
  subtitle: string;
  pins: PinSpec[];
  cols: number;
}

const CONNECTOR_SPECS: Record<ConnectorType, ConnectorInfo> = {
  'honda-4pin': {
    title: 'Honda DLC 4-Pin (ปลั๊กสีแดง)',
    subtitle: 'PGM-FI K-Line · รุ่นก่อน Euro 5',
    cols: 2,
    pins: [
      { pin: '1', label: 'K-Line (ข้อมูล ECU)', wireColor: 'ส้ม/ขาว', accentHex: '#F59E0B' },
      { pin: '2', label: 'GND (กราวด์)', wireColor: 'เขียว', accentHex: '#22C55E' },
      { pin: '3', label: 'SCS (จั๊มลบโค้ด)', wireColor: 'น้ำตาล', accentHex: '#A855F7' },
      { pin: '4', label: '+12V (ไฟสวิตช์)', wireColor: 'ดำ/ขาว', accentHex: '#EF4444' }
    ]
  },
  'euro5-6pin': {
    title: 'Euro 5 ISO 19689 6-Pin (ปลั๊กแดง)',
    subtitle: 'มาตรฐานรถปี 2020+ (CAN-Bus / K-Line)',
    cols: 3,
    pins: [
      { pin: '1', label: 'CAN-High', wireColor: 'เหลือง/แดง', accentHex: '#38BDF8' },
      { pin: '2', label: 'CAN-Low', wireColor: 'ขาว/ดำ', accentHex: '#0284C7' },
      { pin: '3', label: 'K-Line', wireColor: 'ส้ม/ขาว', accentHex: '#F59E0B' },
      { pin: '4', label: '+12V Batt', wireColor: 'แดง/ดำ', accentHex: '#EF4444' },
      { pin: '5', label: 'GND (กราวด์)', wireColor: 'เขียว/ดำ', accentHex: '#22C55E' },
      { pin: '6', label: 'Reserved', wireColor: 'ว่าง / เสริม', accentHex: '#64748B' }
    ]
  },
  'yamaha-3pin': {
    title: 'Yamaha 3-Pin (ปลั๊กขาว)',
    subtitle: 'K-Line Diagnostic Port',
    cols: 3,
    pins: [
      { pin: '1', label: '+12V (ไฟหลังสวิตช์)', wireColor: 'แดง/ขาว', accentHex: '#EF4444' },
      { pin: '2', label: 'K-Line (Data)', wireColor: 'ฟ้า/ขาว', accentHex: '#F59E0B' },
      { pin: '3', label: 'GND (กราวด์)', wireColor: 'ดำ', accentHex: '#22C55E' }
    ]
  },
  'yamaha-4pin': {
    title: 'Yamaha 4-Pin (ปลั๊กขาว/เทา)',
    subtitle: 'K-Line + CAN Bus (NMAX / XMAX / Aerox)',
    cols: 2,
    pins: [
      { pin: '1', label: '+12V Batt', wireColor: 'แดง/ขาว', accentHex: '#EF4444' },
      { pin: '2', label: 'CAN-High', wireColor: 'เขียว/ขาว', accentHex: '#38BDF8' },
      { pin: '3', label: 'CAN-Low / K', wireColor: 'เหลือง/น้ำเงิน', accentHex: '#F59E0B' },
      { pin: '4', label: 'GND (กราวด์)', wireColor: 'ดำ', accentHex: '#22C55E' }
    ]
  },
  'kawasaki-6pin': {
    title: 'Kawasaki KDS 6-Pin (ปลั๊กดำ)',
    subtitle: 'KWP2000 / CAN-Bus',
    cols: 3,
    pins: [
      { pin: '1', label: '+12V Ign', wireColor: 'ขาว/แดง', accentHex: '#EF4444' },
      { pin: '2', label: 'K-Line', wireColor: 'เหลือง/ดำ', accentHex: '#F59E0B' },
      { pin: '3', label: 'CAN-High', wireColor: 'ฟ้า', accentHex: '#38BDF8' },
      { pin: '4', label: 'CAN-Low', wireColor: 'แดง', accentHex: '#0284C7' },
      { pin: '5', label: 'GND', wireColor: 'ดำ/เหลือง', accentHex: '#22C55E' },
      { pin: '6', label: 'Diag Sw', wireColor: 'เทา', accentHex: '#64748B' }
    ]
  },
  'suzuki-6pin': {
    title: 'Suzuki SDS 6-Pin (ปลั๊กขาว)',
    subtitle: 'Suzuki Diagnostic System',
    cols: 3,
    pins: [
      { pin: '1', label: 'GND', wireColor: 'ดำ/ขาว', accentHex: '#22C55E' },
      { pin: '2', label: 'Dealer Mode', wireColor: 'ขาว/แดง', accentHex: '#A855F7' },
      { pin: '3', label: 'K-Line (SDS)', wireColor: 'ขาว/น้ำเงิน', accentHex: '#F59E0B' },
      { pin: '4', label: '+12V Batt', wireColor: 'ส้ม/เขียว', accentHex: '#EF4444' },
      { pin: '5', label: 'NC', wireColor: 'ว่าง', accentHex: '#64748B' },
      { pin: '6', label: 'NC', wireColor: 'ว่าง', accentHex: '#64748B' }
    ]
  },
  'obd2-16pin': {
    title: 'OBD-II 16-Pin มาตรฐาน (SAE J1962)',
    subtitle: 'BMW / Triumph / BigBike Euro 4–5',
    cols: 3,
    pins: [
      { pin: '4/5', label: 'Chassis / Sig GND', wireColor: 'ดำ/น้ำตาล', accentHex: '#22C55E' },
      { pin: '6', label: 'CAN-High (ISO 15765)', wireColor: 'เหลือง', accentHex: '#38BDF8' },
      { pin: '7', label: 'K-Line (ISO 14230)', wireColor: 'ส้ม', accentHex: '#F59E0B' },
      { pin: '14', label: 'CAN-Low (ISO 15765)', wireColor: 'น้ำเงิน', accentHex: '#0284C7' },
      { pin: '16', label: '+12V Battery', wireColor: 'แดง', accentHex: '#EF4444' }
    ]
  }
};

export function ConnectorPinout({ connector, location }: { connector: ConnectorType; location: string }) {
  const spec = CONNECTOR_SPECS[connector];
  const isRedPlug = connector === 'honda-4pin' || connector === 'euro5-6pin';

  return (
    <div className="space-y-3">
      <div>
        <div className="text-xs font-medium text-slate-900 dark:text-slate-100">{spec.title}</div>
        <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">{spec.subtitle}</div>
      </div>

      {/* Crisp inline SVG schematic of plug geometry */}
      <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-100/70 dark:bg-[#0D131A] p-3">
        <svg viewBox="0 0 240 84" className="w-full h-auto" role="img" aria-label={`ผังพิน ${spec.title}`}>
          {/* Plug housing outline */}
          <rect
            x="24"
            y="14"
            width="192"
            height="58"
            rx="8"
            className="fill-slate-200 dark:fill-slate-900"
            stroke={isRedPlug ? '#DC2626' : '#64748B'}
            strokeWidth="1.5"
          />
          {/* Top locking latch */}
          <rect
            x="92"
            y="6"
            width="56"
            height="10"
            rx="3"
            className="fill-slate-300 dark:fill-slate-800"
            stroke={isRedPlug ? '#DC2626' : '#64748B'}
            strokeWidth="1.2"
          />
          {spec.pins.map((p, idx) => {
            const col = idx % spec.cols;
            const row = Math.floor(idx / spec.cols);
            const totalRows = Math.ceil(spec.pins.length / spec.cols);
            const cellW = 168 / spec.cols;
            const cellH = totalRows === 1 ? 40 : 24;
            const cx = 36 + col * cellW + cellW / 2;
            const cy = totalRows === 1 ? 43 : 29 + row * cellH;
            return (
              <g key={p.pin}>
                <rect
                  x={cx - 18}
                  y={cy - 9}
                  width="36"
                  height="18"
                  rx="3"
                  className="fill-white dark:fill-[#151E28]"
                  stroke={p.accentHex}
                  strokeWidth="1.4"
                />
                <text
                  x={cx}
                  y={cy + 3.5}
                  textAnchor="middle"
                  className="fill-slate-900 dark:fill-slate-100 font-mono text-[9px] font-semibold"
                >
                  P{p.pin}
                </text>
              </g>
            );
          })}
        </svg>

        <div className="mt-2.5 space-y-1.5">
          {spec.pins.map((p) => (
            <div key={p.pin} className="flex items-center justify-between text-xs gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <span
                  className="inline-block w-2 h-2 rounded-xs shrink-0"
                  style={{ backgroundColor: p.accentHex }}
                  aria-hidden="true"
                />
                <span className="font-mono text-slate-600 dark:text-slate-400 tabular-nums shrink-0">
                  P{p.pin}
                </span>
                <span className="text-slate-800 dark:text-slate-200 truncate">{p.label}</span>
              </div>
              <span className="text-[11px] text-slate-500 dark:text-slate-400 whitespace-nowrap shrink-0">
                {p.wireColor}
              </span>
            </div>
          ))}
        </div>
      </div>

      <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
        ตำแหน่งปลั๊ก: <span className="text-slate-700 dark:text-slate-300">{location}</span>
      </p>
    </div>
  );
}
