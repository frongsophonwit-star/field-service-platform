import { useEffect, useRef, useState } from 'react';
import {
  CheckCircle2,
  ExternalLink,
  RefreshCcw,
  RotateCcw,
  Send,
  Signature,
  Stethoscope,
  Wrench,
} from 'lucide-react';
import { PORTFOLIO_DEMO_URLS } from '../data/siteContent';

type DemoStep = {
  id: string;
  title: string;
  description: string;
};

const DEMO_STEPS: DemoStep[] = [
  {
    id: 'DEMO-MEP-01',
    title: 'รับใบงานและส่งข้อมูลหน้างาน',
    description: 'ส่งค่าใบงานไปหน้าวิเคราะห์หน้างาน',
  },
  {
    id: 'DEMO-ENG-02',
    title: 'ตรวจเช็กและวิเคราะห์สาเหตุ',
    description: 'ติ๊กจุดตรวจและประมวลผลหาสาเหตุ',
  },
  {
    id: 'DEMO-ENG-02',
    title: 'แนบผลวิเคราะห์กลับใบงาน',
    description: 'ส่งผลตรวจเข้าใบงานอัตโนมัติ',
  },
  {
    id: 'DEMO-OBD2-03',
    title: 'เซ็นรับงานและปิดใบงาน',
    description: 'ยืนยันผู้ตรวจรับและปิดงาน',
  },
];

const CHECK_ITEMS = [
  { id: 'pressure', label: 'แรงดัน Pressure Switch', detail: '3.5 Bar' },
  { id: 'seal', label: 'ซีลปั๊ม / Mechanical Seal', detail: 'รั่วซึม' },
  { id: 'dtc', label: 'โค้ด DTC / สัญญาณผิดปกติ', detail: 'P0171' },
] as const;

type CheckId = (typeof CHECK_ITEMS)[number]['id'];

export function PortfolioShowcaseSection() {
  const [currentStep, setCurrentStep] = useState(0);
  const [completedSteps, setCompletedSteps] = useState<Set<number>>(
    () => new Set()
  );
  const [selectedChecks, setSelectedChecks] = useState<Set<CheckId>>(
    () => new Set()
  );
  const [statusMessage, setStatusMessage] = useState(
    'เลือกขั้นตอนด้านซ้าย หรือกดจำลองจบทั้ง 4 ขั้นตอน'
  );
  const [isAutoPlaying, setIsAutoPlaying] = useState(false);
  const timersRef = useRef<number[]>([]);

  const clearTimers = () => {
    timersRef.current.forEach((timer) => window.clearTimeout(timer));
    timersRef.current = [];
  };

  useEffect(() => clearTimers, []);

  const markComplete = (step: number, message: string) => {
    setCompletedSteps((prev) => new Set(prev).add(step));
    setStatusMessage(message);
  };

  const resetDemo = () => {
    clearTimers();
    setCurrentStep(0);
    setCompletedSteps(new Set());
    setSelectedChecks(new Set());
    setStatusMessage('เริ่มจำลองใหม่แล้ว เลือกขั้นตอนที่ต้องการเล่น');
    setIsAutoPlaying(false);
  };

  const openStep = (step: number) => {
    clearTimers();
    setIsAutoPlaying(false);
    setCurrentStep(step);
    setStatusMessage(`กำลังแสดงขั้นที่ ${step + 1}: ${DEMO_STEPS[step].title}`);
  };

  const toggleCheck = (checkId: CheckId) => {
    setSelectedChecks((prev) => {
      const next = new Set(prev);
      if (next.has(checkId)) next.delete(checkId);
      else next.add(checkId);
      return next;
    });
  };

  const sendWorkOrder = () => {
    markComplete(
      0,
      'ส่งค่าใบงาน DEMO-MEP-01 ไปหน้าวิเคราะห์หน้างานเรียบร้อย'
    );
    setCurrentStep(1);
  };

  const analyzeChecks = () => {
    if (selectedChecks.size === 0) {
      setStatusMessage('กรุณาติ๊กอย่างน้อย 1 จุดตรวจก่อนประมวลผล');
      return;
    }
    markComplete(
      1,
      `ประมวลผล ${selectedChecks.size} จุดตรวจแล้ว: พบ Pressure Switch ค้าง + Mechanical Seal รั่วซึม`
    );
    setCurrentStep(2);
  };

  const syncDiagnosticResult = () => {
    markComplete(
      2,
      'บันทึกผลวิเคราะห์ลงใบงาน DEMO-ENG-02 ทันที และเห็นข้อความยืนยันในบันทึกงาน'
    );
    setCurrentStep(3);
  };

  const closeWorkOrder = () => {
    markComplete(3, 'เซ็นรับงานและปิดใบงาน DEMO-OBD2-03 เรียบร้อย');
  };

  const playAllSteps = () => {
    clearTimers();
    setIsAutoPlaying(true);
    setCompletedSteps(new Set());
    setSelectedChecks(
      new Set(CHECK_ITEMS.map((item) => item.id as CheckId))
    );
    setCurrentStep(0);
    setStatusMessage('กำลังจำลองขั้นที่ 1...');

    const schedule = (delay: number, callback: () => void) => {
      timersRef.current.push(window.setTimeout(callback, delay));
    };

    schedule(650, () => {
      setCompletedSteps((prev) => new Set(prev).add(0));
      setCurrentStep(1);
      setStatusMessage('ส่งค่าใบงานสำเร็จ กำลังเข้าสู่ขั้นตรวจเช็ก');
    });
    schedule(1300, () => {
      setCompletedSteps((prev) => new Set(prev).add(1));
      setCurrentStep(2);
      setStatusMessage('วิเคราะห์สาเหตุและอะไหล่เสร็จสิ้น');
    });
    schedule(1950, () => {
      setCompletedSteps((prev) => new Set(prev).add(2));
      setCurrentStep(3);
      setStatusMessage('แนบผลวิเคราะห์กลับเข้าใบงานเรียบร้อย');
    });
    schedule(2600, () => {
      setCompletedSteps((prev) => new Set(prev).add(3));
      setStatusMessage('จำลองจบทั้ง 4 ขั้นตอนแล้ว พร้อมเปิดทดลองใช้งานบนแอปจริง');
      setIsAutoPlaying(false);
    });
  };

  const renderScreen = () => {
    if (currentStep === 0) {
      return (
        <div className="space-y-5">
          <div className="rounded-xl border border-slate-200 bg-white p-4">
            <p className="text-xs font-semibold text-blue-700">ใบงานหน้างาน</p>
            <h4 className="mt-1 text-lg font-bold text-slate-900">
              DEMO-MEP-01 · AHU-02 ชั้น 4
            </h4>
            <p className="mt-2 text-sm text-slate-600">
              ลมออกอ่อนและมีเสียงสายพานดังผิดปกติ · ความเร่งด่วน: ด่วน
            </p>
          </div>
          <button
            type="button"
            onClick={sendWorkOrder}
            className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-blue-700 px-4 py-3 text-sm font-bold text-white hover:bg-blue-800"
          >
            <Send className="h-4 w-4" aria-hidden="true" />
            🚀 กดส่งค่าใบงานไปหน้าวิเคราะห์หน้างาน
          </button>
        </div>
      );
    }

    if (currentStep === 1) {
      return (
        <div className="space-y-4">
          <div>
            <p className="text-xs font-semibold text-blue-700">ตรวจเช็กหน้างาน</p>
            <h4 className="mt-1 text-lg font-bold text-slate-900">
              เลือกจุดที่พบความผิดปกติ
            </h4>
          </div>
          <div className="space-y-2">
            {CHECK_ITEMS.map((item) => (
              <label
                key={item.id}
                className="flex cursor-pointer items-center gap-3 rounded-xl border border-slate-200 bg-white p-3 hover:border-blue-300"
              >
                <input
                  type="checkbox"
                  checked={selectedChecks.has(item.id)}
                  onChange={() => toggleCheck(item.id)}
                  className="h-4 w-4 accent-blue-700"
                />
                <span className="flex-1 text-sm font-semibold text-slate-800">
                  {item.label}
                </span>
                <span className="text-xs text-slate-500">{item.detail}</span>
              </label>
            ))}
          </div>
          <button
            type="button"
            onClick={analyzeChecks}
            disabled={selectedChecks.size === 0}
            className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-blue-700 px-4 py-3 text-sm font-bold text-white hover:bg-blue-800 disabled:cursor-not-allowed disabled:bg-slate-300"
          >
            <Stethoscope className="h-4 w-4" aria-hidden="true" />
            🔍 ประมวลผลหาสาเหตุ & อะไหล่
          </button>
        </div>
      );
    }

    if (currentStep === 2) {
      return (
        <div className="space-y-4">
          <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4">
            <p className="text-xs font-semibold text-emerald-700">
              ผลวิเคราะห์พร้อมแนบใบงาน
            </p>
            <p className="mt-2 text-sm font-bold text-slate-900">
              Pressure Switch ค้าง + Mechanical Seal รั่วซึม
            </p>
            <p className="mt-2 text-xs text-slate-600">
              อะไหล่แนะนำ: Mechanical Seal 25mm และ Pressure Switch 1-5 Bar
            </p>
          </div>
          <button
            type="button"
            onClick={syncDiagnosticResult}
            className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-700 px-4 py-3 text-sm font-bold text-white hover:bg-emerald-800"
          >
            <Send className="h-4 w-4" aria-hidden="true" />
            📥 ส่งผลวิเคราะห์กลับเข้าใบงานอัตโนมัติ
          </button>
          <p className="text-xs text-slate-500">
            เมื่อกด ระบบจะเพิ่มข้อความลงบันทึกงานทันทีโดยไม่ต้องพิมพ์ซ้ำ
          </p>
        </div>
      );
    }

    return (
      <div className="space-y-4">
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <div className="flex items-center gap-2 text-emerald-700">
            <CheckCircle2 className="h-5 w-5" aria-hidden="true" />
            <span className="text-sm font-bold">ผลวิเคราะห์ถูกแนบแล้ว</span>
          </div>
          <p className="mt-2 text-sm text-slate-600">
            DEMO-OBD2-03 · พร้อมให้ผู้ตรวจรับเซ็นและปิดใบงาน
          </p>
        </div>
        <button
          type="button"
          onClick={closeWorkOrder}
          className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-slate-900 px-4 py-3 text-sm font-bold text-white hover:bg-slate-800"
        >
          <Signature className="h-4 w-4" aria-hidden="true" />
          ✍️ เซ็นรับงาน & ปิดใบงาน
        </button>
        <div className="grid gap-2 sm:grid-cols-2">
          <a
            href={PORTFOLIO_DEMO_URLS.fieldDiag}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center justify-center gap-2 rounded-xl border border-blue-200 bg-blue-50 px-3 py-3 text-xs font-bold text-blue-800 hover:bg-blue-100"
          >
            <ExternalLink className="h-4 w-4" aria-hidden="true" />
            🌐 เปิด Live App · Field Diagnostic
          </a>
          <a
            href={PORTFOLIO_DEMO_URLS.obd2}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center justify-center gap-2 rounded-xl border border-violet-200 bg-violet-50 px-3 py-3 text-xs font-bold text-violet-800 hover:bg-violet-100"
          >
            <ExternalLink className="h-4 w-4" aria-hidden="true" />
            🌐 เปิด Live App · OBD2
          </a>
        </div>
      </div>
    );
  };

  return (
    <section
      id="portfolio-showcase"
      className="border-b border-slate-200 bg-slate-50 py-14 sm:py-18"
      aria-labelledby="portfolio-showcase-title"
    >
      <div className="mx-auto max-w-6xl px-4 sm:px-6">
        <div className="mb-8 max-w-3xl">
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-blue-700">
            Interactive Mini-App Sandbox
          </p>
          <h2
            id="portfolio-showcase-title"
            className="mt-2 text-2xl font-bold text-slate-900 sm:text-3xl"
          >
            ลองเล่นขั้นตอนทำงานเหมือนแอปจริง
          </h2>
          <p className="mt-3 text-sm leading-relaxed text-slate-600">
            ลูกค้ากดปุ่มจริงในหน้าจำลอง ตั้งแต่รับใบงาน ตรวจเช็ก
            แนบผลวิเคราะห์ จนถึงเซ็นรับงานและเปิดแอปจริง
          </p>
        </div>

        <div className="grid gap-5 lg:grid-cols-[0.78fr_1.22fr]">
          <div className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5">
            <div className="space-y-2">
              {DEMO_STEPS.map((step, index) => (
                <div
                  key={`${step.id}-${index}`}
                  className={`rounded-xl border p-3 transition-colors ${
                    currentStep === index
                      ? 'border-blue-300 bg-blue-50'
                      : 'border-slate-200 bg-white'
                  }`}
                >
                  <div className="flex items-start gap-3">
                    <span
                      className={`mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-bold ${
                        completedSteps.has(index)
                          ? 'bg-emerald-600 text-white'
                          : 'bg-slate-100 text-slate-600'
                      }`}
                    >
                      {completedSteps.has(index) ? '✓' : index + 1}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-mono font-bold text-blue-700">
                        {step.id}
                      </p>
                      <p className="mt-1 text-sm font-bold text-slate-900">
                        {step.title}
                      </p>
                      <p className="mt-1 text-xs text-slate-500">
                        {step.description}
                      </p>
                      <button
                        type="button"
                        onClick={() => openStep(index)}
                        className="mt-3 inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-2 text-xs font-bold text-white hover:bg-slate-800"
                      >
                        <Wrench className="h-3.5 w-3.5" aria-hidden="true" />
                        ▶ จำลองขั้นนี้
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>

            <div className="mt-4 grid gap-2 sm:grid-cols-2 lg:grid-cols-1">
              <button
                type="button"
                onClick={playAllSteps}
                disabled={isAutoPlaying}
                className="inline-flex items-center justify-center gap-2 rounded-xl bg-blue-700 px-4 py-3 text-sm font-bold text-white hover:bg-blue-800 disabled:cursor-wait disabled:bg-blue-400"
              >
                <RefreshCcw className="h-4 w-4" aria-hidden="true" />
                ▶ จำลองจบทั้ง 4 ขั้นตอน
              </button>
              <button
                type="button"
                onClick={resetDemo}
                className="inline-flex items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-3 text-sm font-bold text-slate-700 hover:bg-slate-50"
              >
                <RotateCcw className="h-4 w-4" aria-hidden="true" />
                🔄 เริ่มใหม่
              </button>
            </div>
          </div>

          <div className="overflow-hidden rounded-2xl border border-slate-300 bg-slate-900 shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-700 px-4 py-3">
              <div className="flex items-center gap-2">
                <span className="h-2.5 w-2.5 rounded-full bg-rose-400" />
                <span className="h-2.5 w-2.5 rounded-full bg-amber-400" />
                <span className="h-2.5 w-2.5 rounded-full bg-emerald-400" />
              </div>
              <span className="text-xs font-semibold text-slate-300">
                Interactive Screen · ขั้นที่ {currentStep + 1}/4
              </span>
            </div>
            <div className="min-h-[390px] bg-slate-100 p-4 sm:p-6">
              <div className="mx-auto max-w-xl rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-6">
                {renderScreen()}
              </div>
              <div
                aria-live="polite"
                className="mx-auto mt-4 max-w-xl rounded-xl border border-slate-200 bg-white px-4 py-3 text-xs text-slate-600"
              >
                <span className="font-bold text-slate-800">สถานะ:</span>{' '}
                {statusMessage}
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
