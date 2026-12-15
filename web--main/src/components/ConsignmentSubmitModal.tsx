import { ChangeEvent, FormEvent, useMemo, useState } from 'react';
import {
  Bike,
  Calculator,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Handshake,
  MessageCircle,
  Scale,
  ShieldCheck,
  Upload,
  Wrench,
  X,
} from 'lucide-react';
import { ProfileData } from '../data/portfolioData';
import { PortfolioLang } from '../data/portfolioI18n';
import {
  calculateConsignmentBreakdown,
  ConsignmentDraft,
  ConsignmentRatesConfig,
  ConsignmentSubmission,
  ConsignmentType,
  estimateMotorcycleMarketValue,
  estimateSurplusMarketValue,
  EstimatorConditionGrade,
  MOTORCYCLE_ESTIMATOR_PRESETS,
} from '../utils/consignmentLogic';
import {
  compressImageFileToDataUrl,
  SURPLUS_CATEGORY_LABELS,
  SURPLUS_CONDITION_LABELS,
  SurplusCategory,
  SurplusCondition,
} from '../utils/commerceHubLogic';
import { MotorcycleCategory } from '../utils/motorcycleLogic';

interface ConsignmentSubmitModalProps {
  initialType: ConsignmentType;
  rates: ConsignmentRatesConfig;
  profile: ProfileData;
  lang: PortfolioLang;
  onSubmitConsignment: (
    draft: ConsignmentDraft
  ) => Promise<{ ok: boolean; error?: string; created?: ConsignmentSubmission }>;
  onClose: () => void;
}

function formatThb(amount: number): string {
  return `฿${(Number(Math.round(Number(amount) || 0)) || 0).toLocaleString('th-TH')}`;
}

export function ConsignmentSubmitModal({
  initialType,
  rates,
  profile,
  lang,
  onSubmitConsignment,
  onClose,
}: ConsignmentSubmitModalProps) {
  const isEn = lang === 'en';
  const [type, setType] = useState<ConsignmentType>(initialType);
  const [title, setTitle] = useState('');
  const [brand, setBrand] = useState('Honda');
  const [year, setYear] = useState(String(Math.max(2020, new Date().getFullYear() - 2)));
  const [mileageKm, setMileageKm] = useState('12000');
  const [engineCc, setEngineCc] = useState('125');
  const [color, setColor] = useState('');
  const [motoCategory, setMotoCategory] = useState<MotorcycleCategory>('AUTOMATIC');
  const [hasGreenBook, setHasGreenBook] = useState(true);

  const [surplusCategory, setSurplusCategory] = useState<SurplusCategory>('MOTO_PARTS');
  const [condition, setCondition] = useState<SurplusCondition>('USED_GOOD');

  // Real-world market estimator state
  const [estimatorOpen, setEstimatorOpen] = useState(true);
  const [presetId, setPresetId] = useState('pcx160');
  const [motoMsrpInput, setMotoMsrpInput] = useState('93900');
  const [motoCondGrade, setMotoCondGrade] = useState<EstimatorConditionGrade>('GOOD');
  const [surplusOrigPriceInput, setSurplusOrigPriceInput] = useState('2500');

  const [askingPriceInput, setAskingPriceInput] = useState(
    initialType === 'MOTORCYCLE' ? '45000' : '1500'
  );
  const [locationArea, setLocationArea] = useState('');
  const [description, setDescription] = useState('');
  const [imageUrl, setImageUrl] = useState('');
  const [imageFileName, setImageFileName] = useState('');

  const [sellerName, setSellerName] = useState('');
  const [sellerPhone, setSellerPhone] = useState('');
  const [sellerLineId, setSellerLineId] = useState('');
  const [agreedTerms, setAgreedTerms] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [submittedItem, setSubmittedItem] = useState<ConsignmentSubmission | null>(null);

  const askingPriceNum = Math.max(0, Math.round(Number(askingPriceInput) || 0));

  const breakdown = useMemo(
    () => calculateConsignmentBreakdown(askingPriceNum, type, rates),
    [askingPriceNum, type, rates]
  );

  const valuation = useMemo(() => {
    if (type === 'MOTORCYCLE') {
      return estimateMotorcycleMarketValue({
        msrpThb: Number(motoMsrpInput) || 65000,
        year: Number(year) || new Date().getFullYear(),
        mileageKm: Number(mileageKm) || 0,
        conditionGrade: motoCondGrade,
        hasGreenBook,
      });
    }
    return estimateSurplusMarketValue({
      originalPriceThb: Number(surplusOrigPriceInput) || 2000,
      condition,
      category: surplusCategory,
    });
  }, [
    type,
    motoMsrpInput,
    year,
    mileageKm,
    motoCondGrade,
    hasGreenBook,
    surplusOrigPriceInput,
    condition,
    surplusCategory,
  ]);

  const handleSelectPreset = (nextPresetId: string) => {
    setPresetId(nextPresetId);
    const preset = MOTORCYCLE_ESTIMATOR_PRESETS.find((p) => p.id === nextPresetId);
    if (preset && preset.id !== 'custom') {
      setMotoMsrpInput(String(preset.msrpThb));
      setBrand(preset.brand);
      setEngineCc(String(preset.engineCc));
      setMotoCategory(preset.motoCategory);
    }
  };

  const handleApplyEstimatedPrice = () => {
    setAskingPriceInput(String(valuation.recommendedThb));
    if (type === 'MOTORCYCLE' && !title.trim()) {
      const preset = MOTORCYCLE_ESTIMATOR_PRESETS.find((p) => p.id === presetId);
      if (preset && preset.id !== 'custom') {
        const cleanName = preset.label.split('(')[0].trim();
        setTitle(`${cleanName} ปี ${year}`);
      }
    }
  };

  const handleSwitchType = (next: ConsignmentType) => {
    setType(next);
    setErrorMsg(null);
    if (!title.trim()) {
      setAskingPriceInput(next === 'MOTORCYCLE' ? '45000' : '1500');
    }
  };

  const handleImageUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const res = await compressImageFileToDataUrl(file, 1024, 0.72);
    if (!res.ok || !res.dataUrl) {
      setErrorMsg(res.error || 'ไม่สามารถอ่านรูปภาพได้');
      return;
    }
    setImageUrl(res.dataUrl);
    setImageFileName(file.name);
    setErrorMsg(null);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    if (!agreedTerms) {
      setErrorMsg('กรุณาติ๊กยอมรับเงื่อนไขการฝากขายและอัตราค่าบริการตามจริงก่อนส่งข้อมูล');
      return;
    }
    setSubmitting(true);
    setErrorMsg(null);
    const res = await onSubmitConsignment({
      type,
      title,
      brand: type === 'MOTORCYCLE' ? brand : undefined,
      year: type === 'MOTORCYCLE' ? Number(year) || new Date().getFullYear() : undefined,
      mileageKm: type === 'MOTORCYCLE' ? Number(mileageKm) || 0 : undefined,
      engineCc: type === 'MOTORCYCLE' ? Number(engineCc) || 125 : undefined,
      color: type === 'MOTORCYCLE' ? color : undefined,
      motoCategory: type === 'MOTORCYCLE' ? motoCategory : undefined,
      hasGreenBook: type === 'MOTORCYCLE' ? hasGreenBook : undefined,
      surplusCategory: type === 'SURPLUS_ITEM' ? surplusCategory : undefined,
      condition: type === 'SURPLUS_ITEM' ? condition : undefined,
      askingPriceThb: askingPriceNum,
      locationArea,
      description,
      imageUrl: imageUrl || undefined,
      sellerName,
      sellerPhone,
      sellerLineId: sellerLineId || undefined,
    });
    setSubmitting(false);
    if (!res.ok || !res.created) {
      setErrorMsg(res.error || 'ไม่สามารถส่งคำขอฝากขายได้');
      return;
    }
    setSubmittedItem(res.created);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="consignment-modal-title"
      data-testid="consignment-submit-modal"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-50 bg-[#09152B]/65 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-5 overflow-y-auto"
    >
      <div className="bg-white border border-slate-200 rounded-t-2xl sm:rounded-2xl shadow-2xl w-full max-w-2xl max-h-[92vh] flex flex-col overflow-hidden sm:my-auto">
        {/* Header */}
        <div className="px-5 sm:px-6 py-4 bg-gradient-to-r from-[#09152B] via-[#0F244A] to-[#173A7A] text-white flex items-start justify-between gap-3 shrink-0">
          <div>
            <div className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-emerald-300">
              <Handshake className="w-3.5 h-3.5" aria-hidden="true" />
              <span>
                {isEn
                  ? 'Consignment Program · Exact % Commission, Zero Hidden Fees'
                  : 'บริการรับฝากขายผ่านช่าง · หัก % ตามจริง ไม่มีขั้นต่ำ ไม่มีค่าแอบแฝง'}
              </span>
            </div>
            <h2
              id="consignment-modal-title"
              className="font-display text-base sm:text-lg font-bold text-white mt-0.5"
            >
              {isEn
                ? 'Submit Motorcycle or Gear for Consignment'
                : 'ส่งข้อมูลฝากขายรถมอเตอร์ไซค์ / อะไหล่ & เครื่องมือช่าง'}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="ปิดหน้าต่างฝากขาย"
            className="p-2 text-blue-100 hover:text-white hover:bg-white/15 rounded-xl cursor-pointer"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <div className="p-5 sm:p-6 overflow-y-auto scrollbar-thin space-y-5">
          {submittedItem ? (
            <div
              data-testid="consignment-success-panel"
              className="space-y-4 text-center py-4"
            >
              <CheckCircle2 className="w-12 h-12 text-emerald-600 mx-auto" aria-hidden="true" />
              <div className="space-y-1">
                <h3 className="font-display text-lg font-bold text-navy-900">
                  รับเรื่องฝากขายเรียบร้อยแล้ว!
                </h3>
                <p className="text-xs text-slate-600">
                  รหัสคำขอฝากขาย{' '}
                  <span
                    data-testid="consignment-success-code"
                    className="font-mono font-bold text-navy-900"
                  >
                    {submittedItem.code}
                  </span>{' '}
                  · ช่างจะติดต่อกลับเพื่อนัดตรวจสภาพและขึ้นขายหน้าร้านให้ครับ
                </p>
              </div>

              <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 text-xs text-slate-700 space-y-1.5 text-left max-w-md mx-auto">
                <p>
                  <strong>รายการ:</strong> {submittedItem.title}
                </p>
                <p>
                  <strong>ราคาตั้งขายหน้าร้าน:</strong>{' '}
                  <span className="font-mono font-semibold text-navy-900">
                    {formatThb(submittedItem.askingPriceThb)}
                  </span>
                </p>
                <p>
                  <strong>
                    หักค่าบริการตามจริง ({submittedItem.commissionRatePct}%):
                  </strong>{' '}
                  <span className="font-mono font-semibold text-amber-800">
                    -{formatThb(submittedItem.commissionFeeThb)}
                  </span>
                </p>
                <p className="pt-1.5 border-t border-slate-200 flex items-center justify-between">
                  <strong className="text-navy-900">ยอดสุทธิที่เจ้าของได้รับเมื่อขายได้:</strong>
                  <span className="font-mono text-base font-bold text-emerald-700 tabular-nums">
                    {formatThb(submittedItem.netPayoutThb)}
                  </span>
                </p>
              </div>

              <div className="flex flex-wrap items-center justify-center gap-2.5 pt-2">
                <a
                  href={`https://line.me/ti/p/~${profile.lineId}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold text-white bg-emerald-700 rounded-lg hover:bg-emerald-800 transition-colors"
                >
                  <MessageCircle className="w-4 h-4" aria-hidden="true" />
                  <span>ทัก LINE ส่งรูปเพิ่มเติม ({profile.lineId})</span>
                </a>
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2.5 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50"
                >
                  ปิดหน้าต่าง
                </button>
              </div>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-5">
              {/* Type Switcher */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <button
                  type="button"
                  data-testid="consignment-type-moto"
                  onClick={() => handleSwitchType('MOTORCYCLE')}
                  className={`flex items-start gap-3 p-3.5 rounded-xl border text-left transition-colors ${
                    type === 'MOTORCYCLE'
                      ? 'bg-navy-900 text-white border-navy-900'
                      : 'bg-white text-navy-900 border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  <Bike
                    className={`w-5 h-5 mt-0.5 shrink-0 ${
                      type === 'MOTORCYCLE' ? 'text-emerald-300' : 'text-blue-800'
                    }`}
                    aria-hidden="true"
                  />
                  <div>
                    <p className="text-xs font-bold">ฝากขายรถมอเตอร์ไซค์มือ 2</p>
                    <p
                      className={`text-[11px] mt-0.5 ${
                        type === 'MOTORCYCLE' ? 'text-slate-300' : 'text-slate-500'
                      }`}
                    >
                      หักตามจริง {rates.motoCommissionPct}% ของราคาขาย (ขายไม่ออกไม่คิดเงิน)
                    </p>
                  </div>
                </button>

                <button
                  type="button"
                  data-testid="consignment-type-surplus"
                  onClick={() => handleSwitchType('SURPLUS_ITEM')}
                  className={`flex items-start gap-3 p-3.5 rounded-xl border text-left transition-colors ${
                    type === 'SURPLUS_ITEM'
                      ? 'bg-navy-900 text-white border-navy-900'
                      : 'bg-white text-navy-900 border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  <Wrench
                    className={`w-5 h-5 mt-0.5 shrink-0 ${
                      type === 'SURPLUS_ITEM' ? 'text-emerald-300' : 'text-blue-800'
                    }`}
                    aria-hidden="true"
                  />
                  <div>
                    <p className="text-xs font-bold">ฝากขายอะไหล่ / เครื่องมือช่าง</p>
                    <p
                      className={`text-[11px] mt-0.5 ${
                        type === 'SURPLUS_ITEM' ? 'text-slate-300' : 'text-slate-500'
                      }`}
                    >
                      หักตามจริง {rates.surplusCommissionPct}% ของราคาขาย (ขายไม่ออกไม่คิดเงิน)
                    </p>
                  </div>
                </button>
              </div>

              {/* Real-World Standard Market Price Estimator */}
              <div
                data-testid="market-estimator-box"
                className="bg-blue-50/60 border border-blue-200 rounded-xl overflow-hidden"
              >
                <button
                  type="button"
                  data-testid="market-estimator-toggle"
                  onClick={() => setEstimatorOpen((prev) => !prev)}
                  className="w-full px-4 py-3 flex items-center justify-between gap-2 text-left hover:bg-blue-50 transition-colors"
                >
                  <div className="flex items-center gap-2">
                    <Scale className="w-4 h-4 text-blue-800 shrink-0" aria-hidden="true" />
                    <div>
                      <p className="text-xs font-bold text-navy-900">
                        ตัวช่วยประเมินราคากลางตามมาตรฐานตลาดจริง
                      </p>
                      <p className="text-[11px] text-slate-600">
                        {type === 'MOTORCYCLE'
                          ? 'คำนวณจากราคามือ 1, ค่าเสื่อมตามปี, เกณฑ์ไมล์ 6,000 กม./ปี, สภาพ และเล่มทะเบียน'
                          : 'คำนวณจากราคาของใหม่, สภาพจริง และอัตราขายต่อมาตรฐานตลาดไทย'}
                      </p>
                    </div>
                  </div>
                  {estimatorOpen ? (
                    <ChevronUp className="w-4 h-4 text-slate-500 shrink-0" aria-hidden="true" />
                  ) : (
                    <ChevronDown className="w-4 h-4 text-slate-500 shrink-0" aria-hidden="true" />
                  )}
                </button>

                {estimatorOpen && (
                  <div className="px-4 pb-4 pt-1 border-t border-blue-200/70 space-y-3">
                    {type === 'MOTORCYCLE' ? (
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                        <div className="sm:col-span-2">
                          <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                            เลือกรุ่นรถอ้างอิง (หรือเลือกกรอกราคามือ 1 เอง)
                          </label>
                          <select
                            data-testid="estimator-moto-preset"
                            value={presetId}
                            onChange={(e) => handleSelectPreset(e.target.value)}
                            className="w-full px-2.5 py-2 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-700"
                          >
                            {MOTORCYCLE_ESTIMATOR_PRESETS.map((p) => (
                              <option key={p.id} value={p.id}>
                                {p.label}
                              </option>
                            ))}
                          </select>
                        </div>
                        <div>
                          <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                            ราคามือ 1 อ้างอิง (บาท)
                          </label>
                          <input
                            type="number"
                            min={20000}
                            max={2000000}
                            data-testid="estimator-moto-msrp"
                            value={motoMsrpInput}
                            onChange={(e) => {
                              setMotoMsrpInput(e.target.value);
                              setPresetId('custom');
                            }}
                            className="w-full px-2.5 py-2 text-xs font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-700"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                            ปีจดทะเบียน (ค.ศ.)
                          </label>
                          <input
                            type="number"
                            min={1995}
                            max={new Date().getFullYear()}
                            data-testid="estimator-moto-year"
                            value={year}
                            onChange={(e) => setYear(e.target.value)}
                            className="w-full px-2.5 py-2 text-xs font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-700"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                            เลขไมล์ปัจจุบัน (กม.)
                          </label>
                          <input
                            type="number"
                            min={0}
                            data-testid="estimator-moto-mileage"
                            value={mileageKm}
                            onChange={(e) => setMileageKm(e.target.value)}
                            className="w-full px-2.5 py-2 text-xs font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-700"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                            สภาพรถโดยรวม
                          </label>
                          <select
                            data-testid="estimator-moto-condition"
                            value={motoCondGrade}
                            onChange={(e) =>
                              setMotoCondGrade(e.target.value as EstimatorConditionGrade)
                            }
                            className="w-full px-2.5 py-2 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-700"
                          >
                            <option value="EXCELLENT">สภาพสวยมาก / เดิมศูนย์ (+5%)</option>
                            <option value="GOOD">สภาพดี พร้อมใช้งาน (มาตรฐาน)</option>
                            <option value="FAIR">มีรอย / ต้องเก็บงานเล็กน้อย (-10%)</option>
                          </select>
                        </div>
                      </div>
                    ) : (
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                        <div>
                          <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                            ราคาของใหม่หน้าร้าน (บาท)
                          </label>
                          <input
                            type="number"
                            min={200}
                            max={500000}
                            data-testid="estimator-surplus-orig"
                            value={surplusOrigPriceInput}
                            onChange={(e) => setSurplusOrigPriceInput(e.target.value)}
                            className="w-full px-2.5 py-2 text-xs font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-700"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                            หมวดหมู่สินค้า
                          </label>
                          <select
                            value={surplusCategory}
                            onChange={(e) =>
                              setSurplusCategory(e.target.value as SurplusCategory)
                            }
                            className="w-full px-2.5 py-2 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-700"
                          >
                            {(['MOTO_PARTS', 'TOOLS', 'ELECTRONICS'] as SurplusCategory[]).map(
                              (cat) => (
                                <option key={cat} value={cat}>
                                  {SURPLUS_CATEGORY_LABELS[cat]}
                                </option>
                              )
                            )}
                          </select>
                        </div>
                        <div>
                          <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                            สภาพสินค้า
                          </label>
                          <select
                            value={condition}
                            onChange={(e) =>
                              setCondition(e.target.value as SurplusCondition)
                            }
                            className="w-full px-2.5 py-2 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-700"
                          >
                            {(
                              ['USED_GOOD', 'NEW_OLD_STOCK', 'BENCH_TESTED'] as SurplusCondition[]
                            ).map((cond) => (
                              <option key={cond} value={cond}>
                                {SURPLUS_CONDITION_LABELS[cond]}
                              </option>
                            ))}
                          </select>
                        </div>
                      </div>
                    )}

                    {/* Estimated Range Result + 1-Click Apply */}
                    <div className="bg-white border border-blue-200 rounded-lg p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div className="space-y-1">
                        <p className="text-[11px] font-semibold text-slate-600">
                          ช่วงราคาตลาดมาตรฐานแนะนำ:{' '}
                          <span
                            data-testid="estimator-range-text"
                            className="font-mono font-bold text-navy-900"
                          >
                            {formatThb(valuation.minThb)} – {formatThb(valuation.maxThb)}
                          </span>{' '}
                          (ราคากลาง{' '}
                          <strong
                            data-testid="estimator-recommended-price"
                            className="font-mono text-blue-800"
                          >
                            {formatThb(valuation.recommendedThb)}
                          </strong>
                          )
                        </p>
                        <ul className="text-[11px] text-slate-500 space-y-0.5 list-disc list-inside">
                          {valuation.factors.map((f) => (
                            <li key={f}>{f}</li>
                          ))}
                        </ul>
                      </div>
                      <button
                        type="button"
                        data-testid="estimator-apply-btn"
                        onClick={handleApplyEstimatedPrice}
                        className="px-3.5 py-2 text-xs font-semibold text-white bg-blue-800 rounded-lg hover:bg-blue-900 transition-colors whitespace-nowrap shrink-0 self-start sm:self-center"
                      >
                        ใช้ราคากลาง {formatThb(valuation.recommendedThb)}
                      </button>
                    </div>
                  </div>
                )}
              </div>

              {/* Exact Proportional Commission Calculator Box */}
              <div
                data-testid="consignment-calculator-box"
                className="bg-emerald-50/70 border border-emerald-200 rounded-xl p-4 space-y-3"
              >
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="flex items-center gap-2">
                    <Calculator className="w-4 h-4 text-emerald-800 shrink-0" aria-hidden="true" />
                    <div>
                      <p className="text-xs font-bold text-navy-900">
                        คำนวณยอดรับสุทธิ (คิด % ตามจริง ตรงไปตรงมา)
                      </p>
                      <p
                        data-testid="consignment-formula-text"
                        className="text-[11px] text-emerald-900 font-mono mt-0.5"
                      >
                        สูตร: {breakdown.formulaText}
                      </p>
                    </div>
                  </div>
                  <div className="w-full sm:w-44 shrink-0">
                    <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                      ราคาตั้งขายหน้าร้าน (บาท) *
                    </label>
                    <input
                      type="number"
                      min={type === 'MOTORCYCLE' ? 5000 : 150}
                      max={5000000}
                      required
                      data-testid="consignment-asking-price"
                      value={askingPriceInput}
                      onChange={(e) => setAskingPriceInput(e.target.value)}
                      className="w-full px-3 py-2 text-sm font-mono font-bold text-navy-900 bg-white border border-emerald-300 rounded-lg focus:outline-none focus:border-emerald-700"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-2 pt-2 border-t border-emerald-200/80 text-xs">
                  <div>
                    <p className="text-[11px] text-slate-600">ราคาตั้งขาย</p>
                    <p
                      data-testid="consignment-calc-asking"
                      className="font-mono font-bold text-navy-900 tabular-nums mt-0.5"
                    >
                      {formatThb(breakdown.askingPriceThb)}
                    </p>
                  </div>
                  <div>
                    <p className="text-[11px] text-slate-600">
                      หักตามจริง ({breakdown.appliedRatePct}%)
                    </p>
                    <p
                      data-testid="consignment-calc-fee"
                      className="font-mono font-bold text-amber-800 tabular-nums mt-0.5"
                    >
                      -{formatThb(breakdown.commissionFeeThb)}
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="text-[11px] font-semibold text-emerald-900">
                      เจ้าของรับสุทธิเมื่อขายได้
                    </p>
                    <p
                      data-testid="consignment-calc-net"
                      className="font-mono text-base font-bold text-emerald-700 tabular-nums mt-0.5"
                    >
                      {formatThb(breakdown.netPayoutThb)}
                    </p>
                  </div>
                </div>
              </div>

              {/* Item Details */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    {type === 'MOTORCYCLE'
                      ? 'ยี่ห้อ / รุ่นรถมอเตอร์ไซค์ *'
                      : 'ชื่อสินค้า / อะไหล่ / เครื่องมือช่าง *'}
                  </label>
                  <input
                    type="text"
                    required
                    data-testid="consignment-title"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder={
                      type === 'MOTORCYCLE'
                        ? 'เช่น Honda PCX 160 ABS ปี 2023 สีขาว'
                        : 'เช่น มัลติมิเตอร์ Fluke 117 แท้ หรือ โช้คหลัง YSS แท้ตรงรุ่น'
                    }
                    className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-700"
                  />
                </div>

                {type === 'MOTORCYCLE' ? (
                  <>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        ประเภทรถ
                      </label>
                      <select
                        value={motoCategory}
                        onChange={(e) =>
                          setMotoCategory(e.target.value as MotorcycleCategory)
                        }
                        className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-700"
                      >
                        <option value="AUTOMATIC">รถออโตเมติก (Automatic)</option>
                        <option value="CLASSIC_GEAR">รถคลาสสิก / รถเกียร์</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        ยี่ห้อ
                      </label>
                      <input
                        type="text"
                        value={brand}
                        onChange={(e) => setBrand(e.target.value)}
                        placeholder="Honda / Yamaha / GPX"
                        className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-700"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        ขนาดเครื่องยนต์ (cc)
                      </label>
                      <input
                        type="number"
                        min={50}
                        max={2000}
                        value={engineCc}
                        onChange={(e) => setEngineCc(e.target.value)}
                        className="w-full px-3 py-2 text-sm font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-700"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        สีรถ
                      </label>
                      <input
                        type="text"
                        value={color}
                        onChange={(e) => setColor(e.target.value)}
                        placeholder="เช่น ขาวมุก / ดำด้าน"
                        className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-700"
                      />
                    </div>
                    <label className="sm:col-span-2 flex items-center gap-2 text-xs font-medium text-navy-900 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={hasGreenBook}
                        onChange={(e) => setHasGreenBook(e.target.checked)}
                        className="rounded border-slate-400"
                      />
                      <span>มีเล่มทะเบียนเขียวตัวจริง เอกสารชุดโอนครบ ถูกต้องตามกฎหมาย</span>
                    </label>
                  </>
                ) : null}

                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    พื้นที่ / จังหวัดสำหรับนัดตรวจสภาพหรือส่งของ *
                  </label>
                  <input
                    type="text"
                    required
                    data-testid="consignment-location"
                    value={locationArea}
                    onChange={(e) => setLocationArea(e.target.value)}
                    placeholder="เช่น ลาดพร้าว กรุงเทพฯ / นนทบุรี / ส่งพัสดุมาให้ช่างตรวจ"
                    className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-700"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    รายละเอียดสภาพ ของแต่ง หรือตำหนิตามจริง *
                  </label>
                  <textarea
                    rows={3}
                    required
                    data-testid="consignment-description"
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    placeholder="ระบุสภาพเครื่องยนต์/การใช้งาน ของแต่งที่แถม ตำหนิรอยขีดข่วน (แจ้งตามจริงช่วยให้ช่างปิดการขายได้ไวขึ้น)"
                    className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-700"
                  />
                </div>
              </div>

              {/* Photo Upload */}
              <div className="space-y-2">
                <label className="block text-xs font-semibold text-slate-700">
                  อัปโหลดรูปภาพสินค้าจริง (แนะนำให้แนบเพื่อพิจารณาไวขึ้น)
                </label>
                <label className="flex items-center justify-center gap-2 px-4 py-3 border-2 border-dashed border-slate-300 rounded-xl bg-slate-50 hover:bg-slate-100 cursor-pointer text-xs font-semibold text-navy-900 transition-colors">
                  <Upload className="w-4 h-4 text-blue-700" aria-hidden="true" />
                  <span>
                    {imageFileName
                      ? `แนบรูปแล้ว: ${imageFileName} (กดเพื่อเปลี่ยนรูป)`
                      : 'เลือกรูปภาพจากเครื่อง (PNG / JPG / WebP)'}
                  </span>
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    data-testid="consignment-image-input"
                    onChange={handleImageUpload}
                    className="hidden"
                  />
                </label>
                {imageUrl && (
                  <div className="flex items-center gap-3 p-2.5 bg-slate-50 border border-slate-200 rounded-lg">
                    <img
                      src={imageUrl}
                      alt="ตัวอย่างรูปฝากขาย"
                      className="w-14 h-14 object-cover rounded border border-slate-200"
                    />
                    <p className="text-xs text-slate-700">พร้อมส่งรูปให้ช่างตรวจสอบสภาพ</p>
                  </div>
                )}
              </div>

              {/* Seller Private Contact */}
              <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-3">
                <div>
                  <p className="text-xs font-bold text-navy-900">
                    ข้อมูลติดต่อผู้ฝากขาย (เก็บเป็นความลับเฉพาะช่างเจ้าของร้าน)
                  </p>
                  <p className="text-[11px] text-slate-600">
                    เบอร์โทรและ LINE ของคุณจะไม่ถูกเปิดเผยหน้าเว็บ ผู้ซื้อจะติดต่อผ่านช่างโดยตรงทั้งหมด
                  </p>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      ชื่อผู้ฝากขาย *
                    </label>
                    <input
                      type="text"
                      required
                      data-testid="consignment-seller-name"
                      value={sellerName}
                      onChange={(e) => setSellerName(e.target.value)}
                      placeholder="เช่น คุณสมศักดิ์"
                      className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-700"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      เบอร์โทรศัพท์ *
                    </label>
                    <input
                      type="tel"
                      required
                      data-testid="consignment-seller-phone"
                      value={sellerPhone}
                      onChange={(e) => setSellerPhone(e.target.value)}
                      placeholder="08x-xxx-xxxx"
                      className="w-full px-3 py-2 text-sm font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-700"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      LINE ID (ไม่บังคับ)
                    </label>
                    <input
                      type="text"
                      data-testid="consignment-seller-line"
                      value={sellerLineId}
                      onChange={(e) => setSellerLineId(e.target.value)}
                      placeholder="ไอดีไลน์สำหรับนัดตรวจ"
                      className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-700"
                    />
                  </div>
                </div>
              </div>

              {/* Terms Agreement */}
              <label className="flex items-start gap-2.5 text-xs text-slate-700 cursor-pointer bg-blue-50/60 border border-blue-200 rounded-xl p-3.5">
                <input
                  type="checkbox"
                  data-testid="consignment-agree-terms"
                  checked={agreedTerms}
                  onChange={(e) => setAgreedTerms(e.target.checked)}
                  className="mt-0.5 rounded border-slate-400"
                />
                <span className="leading-relaxed">
                  ยืนยันว่าทรัพย์สินเป็นของตนเองโดยชอบธรรม ไม่ติดอายัดหรือของผิดกฎหมาย และยินยอมให้หักค่าบริการฝากขายตามจริง{' '}
                  <strong>{breakdown.appliedRatePct}% ของราคาปิดการขาย</strong>{' '}
                  เฉพาะเมื่อขายสำเร็จเท่านั้น (ขายไม่ออกไม่มีค่าใช้จ่ายใดๆ)
                </span>
              </label>

              {errorMsg && (
                <p
                  role="alert"
                  data-testid="consignment-error"
                  className="text-xs font-medium text-red-700 bg-red-50 border border-red-200 rounded-lg px-3.5 py-2.5"
                >
                  {errorMsg}
                </p>
              )}

              <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2.5 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50"
                >
                  ยกเลิก
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  data-testid="consignment-submit-btn"
                  className="inline-flex items-center gap-2 px-5 py-2.5 text-xs font-semibold text-white bg-emerald-700 rounded-lg hover:bg-emerald-800 disabled:opacity-60 transition-colors"
                >
                  <ShieldCheck className="w-4 h-4" aria-hidden="true" />
                  <span>
                    {submitting
                      ? 'กำลังส่งคำขอฝากขาย...'
                      : 'ส่งคำขอฝากขายให้ช่างประเมิน'}
                  </span>
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
