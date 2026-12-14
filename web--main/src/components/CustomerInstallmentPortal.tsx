import { ChangeEvent, FormEvent, useEffect, useState } from 'react';
import {
  ArrowLeft,
  Bike,
  CheckCircle2,
  Clock,
  ExternalLink,
  KeyRound,
  MessageCircle,
  QrCode,
  ReceiptText,
  ShieldCheck,
  Upload,
  Wrench,
  X,
} from 'lucide-react';
import { ProfileData } from '../data/portfolioData';
import { PaymentProfile } from '../utils/ownerWorkspaceLogic';
import { buildPromptPayPayload, formatPromptPayDisplay } from '../utils/promptPay';
import {
  buildContractSchedule,
  computeContractRemainingBalance,
  computeNextDueDate,
  fetchPublicPortalContract,
  findContractByPhoneAndIdLast4,
  findContractByPortalCredentials,
  getDefaultInspectionChecklist,
  getDefaultVehicleServiceHistory,
  InstallmentContractItem,
  InstallmentPaymentRecord,
  lookupCustomerContractRemote,
  maskPhoneForPortal,
  MotorcycleItem,
} from '../utils/motorcycleLogic';
import { isSafeImageDataUrl } from '../utils/portfolioLogic';
import { compressImageFile } from '../utils/imageCompressor';
import { QrCodeSvg } from './QrCodeSvg';

export interface CustomerSlipSubmitPayload {
  amountThb: number;
  slipDataUrl: string;
  slipFileName?: string;
  note?: string;
  phone?: string;
  idLast4?: string;
  portalToken?: string;
}

interface CustomerInstallmentPortalProps {
  initialContractNo?: string;
  initialPortalToken?: string;
  localContracts: InstallmentContractItem[];
  localMotorcycles: MotorcycleItem[];
  motoApiUrl?: string;
  profile: ProfileData;
  paymentProfile: PaymentProfile;
  onBackToSite: () => void;
  onOpenReceipt: (contract: InstallmentContractItem, record: InstallmentPaymentRecord) => void;
  onCustomerSubmitSlip: (
    contract: InstallmentContractItem,
    payload: CustomerSlipSubmitPayload
  ) => Promise<{
    ok: boolean;
    error?: string;
    slipDriveUrl?: string;
    updatedContract?: InstallmentContractItem;
  }>;
}

function formatThb(n: number): string {
  return `฿${(Number(n) || 0).toLocaleString('th-TH')}`;
}

export function CustomerInstallmentPortal({
  initialContractNo = '',
  initialPortalToken = '',
  localContracts,
  localMotorcycles,
  motoApiUrl,
  profile,
  paymentProfile,
  onBackToSite,
  onOpenReceipt,
  onCustomerSubmitSlip,
}: CustomerInstallmentPortalProps) {
  const hasTokenParam = Boolean(initialContractNo.trim() && initialPortalToken.trim());

  const localTokenMatch = hasTokenParam
    ? findContractByPortalCredentials(localContracts, initialContractNo, initialPortalToken)
    : null;

  const [verifiedContractId, setVerifiedContractId] = useState<string | null>(
    localTokenMatch?.id ?? null
  );
  const [remoteContract, setRemoteContract] = useState<InstallmentContractItem | null>(null);
  const [loadingToken, setLoadingToken] = useState<boolean>(
    hasTokenParam && !localTokenMatch && Boolean(motoApiUrl)
  );
  const [tokenInvalid, setTokenInvalid] = useState<boolean>(
    hasTokenParam && !localTokenMatch && !motoApiUrl
  );

  // Customer self-service login form (Phone + Last 4 digits of National ID)
  const [phoneInput, setPhoneInput] = useState('');
  const [idLast4Input, setIdLast4Input] = useState('');
  const [contractFilterInput, setContractFilterInput] = useState(initialContractNo.trim());
  const [loginLoading, setLoginLoading] = useState(false);
  const [loginError, setLoginError] = useState<string | null>(null);
  const [authCreds, setAuthCreds] = useState<{ phone?: string; idLast4?: string }>({});

  // PromptPay QR + Upload Payment Slip Modal
  const [payModalOpen, setPayModalOpen] = useState(false);
  const [slipDataUrl, setSlipDataUrl] = useState('');
  const [slipFileName, setSlipFileName] = useState('');
  const [slipCompressionInfo, setSlipCompressionInfo] = useState<string | null>(null);
  const [slipNote, setSlipNote] = useState('');
  const [slipError, setSlipError] = useState<string | null>(null);
  const [submittingSlip, setSubmittingSlip] = useState(false);
  const [portalNotice, setPortalNotice] = useState<string | null>(null);

  // Resolve token-based URL against remote GAS backend if not found locally
  useEffect(() => {
    if (!hasTokenParam) {
      setLoadingToken(false);
      setTokenInvalid(false);
      return;
    }
    if (localTokenMatch) {
      setVerifiedContractId(localTokenMatch.id);
      setTokenInvalid(false);
      setLoadingToken(false);
      return;
    }
    if (!motoApiUrl) {
      setTokenInvalid(true);
      setLoadingToken(false);
      return;
    }
    let cancelled = false;
    setLoadingToken(true);
    setTokenInvalid(false);
    fetchPublicPortalContract(motoApiUrl, initialContractNo, initialPortalToken).then((res) => {
      if (cancelled) return;
      if (res.ok && res.contract) {
        setRemoteContract(res.contract);
        setTokenInvalid(false);
      } else {
        setTokenInvalid(true);
      }
      setLoadingToken(false);
    });
    return () => {
      cancelled = true;
    };
  }, [hasTokenParam, localTokenMatch, motoApiUrl, initialContractNo, initialPortalToken]);

  // Always pick live local contract state if available so newly submitted slips appear immediately
  const liveLocalContract = verifiedContractId
    ? localContracts.find((c) => c.id === verifiedContractId) || null
    : null;
  const contract = liveLocalContract || remoteContract;

  const handleCustomerLogin = async (e: FormEvent) => {
    e.preventDefault();
    setLoginError(null);
    const cleanPhone = phoneInput.replace(/[^\d]/g, '');
    const cleanLast4 = idLast4Input.replace(/[^\d]/g, '');
    if (cleanPhone.length < 9) {
      setLoginError('กรุณากรอกเบอร์โทรศัพท์ที่ลงทะเบียนไว้กับสัญญาให้ครบถ้วน');
      return;
    }
    if (cleanLast4.length !== 4) {
      setLoginError('กรุณากรอกเลขท้ายบัตรประชาชน 4 หลักให้ถูกต้อง');
      return;
    }

    // 1) Check local workspace contracts first
    const matchedLocal = findContractByPhoneAndIdLast4(
      localContracts,
      cleanPhone,
      cleanLast4,
      contractFilterInput || undefined
    );
    if (matchedLocal) {
      setVerifiedContractId(matchedLocal.id);
      setRemoteContract(null);
      setAuthCreds({ phone: cleanPhone, idLast4: cleanLast4 });
      setTokenInvalid(false);
      return;
    }

    // 2) Fallback to remote Google Apps Script backend if connected
    if (motoApiUrl) {
      setLoginLoading(true);
      try {
        const res = await lookupCustomerContractRemote(motoApiUrl, {
          phone: cleanPhone,
          idLast4: cleanLast4,
          contractNo: contractFilterInput || undefined,
        });
        if (res.ok && res.contract) {
          setRemoteContract(res.contract);
          setVerifiedContractId(null);
          setAuthCreds({ phone: cleanPhone, idLast4: cleanLast4 });
          setTokenInvalid(false);
          return;
        }
        setLoginError(
          res.error ||
            'ไม่พบข้อมูลสัญญาที่ตรงกับเบอร์โทรศัพท์และเลขท้ายบัตรประชาชน 4 หลัก กรุณาตรวจสอบอีกครั้ง'
        );
      } finally {
        setLoginLoading(false);
      }
      return;
    }

    setLoginError(
      'ไม่พบข้อมูลสัญญาที่ตรงกับเบอร์โทรศัพท์และเลขท้ายบัตรประชาชน 4 หลัก กรุณาตรวจสอบอีกครั้ง'
    );
  };

  const handleSlipFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setSlipError(null);
    setSlipCompressionInfo('กำลังบีบอัดรูปสลิปอัตโนมัติ...');
    const res = await compressImageFile(file);
    if (!res.ok || !res.dataUrl || !isSafeImageDataUrl(res.dataUrl)) {
      setSlipCompressionInfo(null);
      setSlipError(res.error || 'ไฟล์รูปสลิปไม่ถูกต้อง กรุณาลองใหม่อีกครั้ง');
      return;
    }
    setSlipDataUrl(res.dataUrl);
    setSlipFileName(file.name);
    setSlipCompressionInfo(res.summaryText || 'บีบอัดรูปสลิปเรียบร้อยแล้ว');
    setSlipError(null);
  };

  const handleSubmitCustomerSlip = async (e: FormEvent) => {
    e.preventDefault();
    if (!contract) return;
    if (!slipDataUrl) {
      setSlipError('กรุณาแนบรูปสลิปโอนเงินก่อนกดส่งยืนยัน');
      return;
    }
    setSubmittingSlip(true);
    setSlipError(null);
    try {
      const res = await onCustomerSubmitSlip(contract, {
        amountThb: contract.monthlyInstallmentThb,
        slipDataUrl,
        slipFileName,
        note: slipNote.trim() || undefined,
        phone: authCreds.phone,
        idLast4: authCreds.idLast4,
        portalToken: contract.portalToken || initialPortalToken || undefined,
      });
      if (!res.ok) {
        setSlipError(res.error || 'ไม่สามารถส่งสลิปได้ กรุณาลองใหม่อีกครั้ง');
        return;
      }
      if (res.updatedContract) {
        setRemoteContract(res.updatedContract);
      }
      setPayModalOpen(false);
      setSlipDataUrl('');
      setSlipFileName('');
      setSlipNote('');
      setPortalNotice(
        'ส่งสลิปโอนเงินเรียบร้อยแล้ว สถานะอัปเดตเป็น "รอตรวจสอบสลิป" และแจ้งเตือนเจ้าของร้านแล้ว เมื่อยืนยันยอดเรียบร้อยระบบจะออกใบเสร็จรับเงิน PDF ให้ทันที'
      );
    } finally {
      setSubmittingSlip(false);
    }
  };

  // === STATE 1: LOADING TOKEN ===
  if (loadingToken) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center px-4">
        <div className="bg-white border border-slate-200 rounded-xl p-8 max-w-md w-full text-center space-y-3">
          <div className="w-8 h-8 border-2 border-navy-900 border-t-transparent rounded-full animate-spin mx-auto" />
          <p className="text-sm font-semibold text-navy-900">
            กำลังตรวจสอบข้อมูลสัญญาเช่าซื้อ...
          </p>
        </div>
      </div>
    );
  }

  // === STATE 2: INVALID TOKEN URL (IDOR Guard) ===
  if (tokenInvalid && !contract) {
    return (
      <div
        data-testid="customer-portal-invalid"
        className="min-h-screen bg-slate-50 flex items-center justify-center px-4 py-12"
      >
        <div className="bg-white border border-slate-200 rounded-xl p-8 max-w-md w-full text-center space-y-4">
          <ShieldCheck className="w-10 h-10 text-slate-400 mx-auto" aria-hidden="true" />
          <h1 className="font-display text-lg font-bold text-navy-900">
            ลิงก์เช็กยอดไม่ถูกต้องหรือหมดอายุ
          </h1>
          <p className="text-sm text-slate-600 leading-relaxed">
            เพื่อความปลอดภัยของข้อมูลลูกค้า กรุณาเข้าสู่ระบบด้วยเบอร์โทรศัพท์และเลขท้ายบัตรประชาชน 4 หลัก หรือขอลิงก์เช็กยอดล่าสุดจากเจ้าของร้านทาง LINE
          </p>
          <div className="pt-2 flex flex-col sm:flex-row justify-center gap-2.5">
            <button
              type="button"
              onClick={() => setTokenInvalid(false)}
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 text-xs font-semibold text-white bg-navy-900 rounded-lg hover:bg-navy-800 transition-colors"
            >
              <KeyRound className="w-3.5 h-3.5" aria-hidden="true" />
              <span>ยืนยันตัวตนด้วยเบอร์โทร</span>
            </button>
            <button
              type="button"
              onClick={onBackToSite}
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 text-xs font-semibold text-navy-900 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors"
            >
              <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
              <span>กลับหน้าหลัก</span>
            </button>
          </div>
        </div>
      </div>
    );
  }

  // === STATE 3: CUSTOMER SELF-SERVICE LOGIN FORM (Phone + Last 4 Digits ID) ===
  if (!contract) {
    return (
      <div
        data-testid="customer-portal-login-screen"
        className="min-h-screen bg-slate-50 flex flex-col"
      >
        <header className="bg-white border-b border-slate-200">
          <div className="max-w-4xl mx-auto px-4 sm:px-6 h-14 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2 min-w-0">
              <Bike className="w-4 h-4 text-blue-800 shrink-0" aria-hidden="true" />
              <span className="font-display text-sm font-bold text-navy-900 truncate">
                สำหรับลูกค้า · เช็กยอดผ่อน &amp; ประวัติรถ
              </span>
            </div>
            <button
              type="button"
              onClick={onBackToSite}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap"
            >
              <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
              <span>กลับหน้าโชว์รูม</span>
            </button>
          </div>
        </header>

        <main className="flex-1 flex items-center justify-center px-4 py-10">
          <div className="bg-white border border-slate-200 rounded-2xl p-6 sm:p-8 max-w-md w-full space-y-6 shadow-xs">
            <div className="space-y-2">
              <p className="text-xs font-mono font-semibold text-blue-800 uppercase">
                Customer Self-Service Portal
              </p>
              <h1 className="font-display text-xl sm:text-2xl font-bold text-navy-900">
                เช็กยอดผ่อน &amp; ประวัติรถของคุณ
              </h1>
              <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
                กรอกเบอร์โทรศัพท์และเลขท้ายบัตรประชาชน 4 หลักที่ใช้ทำสัญญา เพื่อดูยอดคงเหลือ จ่ายค่างวดผ่าน QR PromptPay พิมพ์ใบเสร็จ PDF และดูประวัติการตรวจเช็กรถ
              </p>
            </div>

            <form
              onSubmit={handleCustomerLogin}
              data-testid="customer-portal-login-form"
              className="space-y-4"
              noValidate
            >
              {initialContractNo && (
                <div>
                  <label
                    htmlFor="portal-contract-no"
                    className="block text-xs font-semibold text-slate-700 mb-1.5"
                  >
                    เลขที่สัญญา (จากลิงก์ของคุณ)
                  </label>
                  <input
                    id="portal-contract-no"
                    type="text"
                    value={contractFilterInput}
                    onChange={(e) => setContractFilterInput(e.target.value)}
                    placeholder="เช่น HP-2026-001"
                    className="w-full px-3.5 py-2.5 text-sm font-mono bg-slate-50 border border-slate-300 rounded-lg focus:outline-none focus:border-blue-700"
                  />
                </div>
              )}

              <div>
                <label
                  htmlFor="portal-login-phone"
                  className="block text-xs font-semibold text-slate-700 mb-1.5"
                >
                  เบอร์โทรศัพท์ที่ใช้ทำสัญญา *
                </label>
                <input
                  id="portal-login-phone"
                  data-testid="portal-login-phone"
                  type="tel"
                  autoComplete="tel"
                  value={phoneInput}
                  onChange={(e) => setPhoneInput(e.target.value)}
                  placeholder="เช่น 08x-xxx-xxxx"
                  className="w-full px-3.5 py-2.5 text-sm font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-700"
                />
              </div>

              <div>
                <label
                  htmlFor="portal-login-id4"
                  className="block text-xs font-semibold text-slate-700 mb-1.5"
                >
                  เลขท้ายบัตรประชาชน 4 หลัก *
                </label>
                <input
                  id="portal-login-id4"
                  data-testid="portal-login-id4"
                  type="text"
                  inputMode="numeric"
                  maxLength={4}
                  value={idLast4Input}
                  onChange={(e) =>
                    setIdLast4Input(e.target.value.replace(/[^\d]/g, '').slice(0, 4))
                  }
                  placeholder="เช่น 1234"
                  className="w-full px-3.5 py-2.5 text-sm font-mono tracking-widest bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-700"
                />
              </div>

              {loginError && (
                <p
                  role="alert"
                  data-testid="portal-login-error"
                  className="text-xs font-medium text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2"
                >
                  {loginError}
                </p>
              )}

              <button
                type="submit"
                data-testid="portal-login-submit"
                disabled={loginLoading}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-3 text-sm font-semibold text-white bg-navy-900 rounded-lg hover:bg-navy-800 disabled:opacity-60 transition-colors"
              >
                <ShieldCheck className="w-4 h-4" aria-hidden="true" />
                <span>
                  {loginLoading ? 'กำลังตรวจสอบข้อมูล...' : 'ตรวจสอบยอดผ่อน & ประวัติรถ'}
                </span>
              </button>
            </form>

            <div className="pt-4 border-t border-slate-100 space-y-2 text-[11px] text-slate-500">
              <p className="flex items-center gap-1.5 text-slate-600 font-medium">
                <ShieldCheck className="w-3.5 h-3.5 text-emerald-700 shrink-0" aria-hidden="true" />
                <span>ระบบแสดงเฉพาะข้อมูลสัญญาของคุณเท่านั้น ไม่เปิดเผยข้อมูลลูกค้าท่านอื่น</span>
              </p>
              <p>
                หากไม่พบข้อมูลหรือต้องการลิงก์ส่วนตัว กรุณาทัก LINE:{' '}
                <span className="font-mono text-navy-900">{profile.lineId}</span>
              </p>
            </div>
          </div>
        </main>
      </div>
    );
  }

  // === STATE 4: AUTHENTICATED CUSTOMER PORTAL ===
  const matchedBike = localMotorcycles.find((b) => b.id === contract.motorcycleId);
  const inspectionList =
    (contract.inspectionChecklist && contract.inspectionChecklist.length > 0
      ? contract.inspectionChecklist
      : matchedBike?.inspectionChecklist) || getDefaultInspectionChecklist();
  const serviceHistory =
    (contract.serviceHistory && contract.serviceHistory.length > 0
      ? contract.serviceHistory
      : matchedBike?.serviceHistory) || getDefaultVehicleServiceHistory(contract.startDate);

  const remainingBalance = computeContractRemainingBalance(contract);
  const progressPct = Math.min(
    100,
    Math.round((contract.paidInstallments / Math.max(1, contract.termMonths)) * 100)
  );
  const nextInstallmentNo = Math.min(contract.termMonths, contract.paidInstallments + 1);
  const nextDueDate = computeNextDueDate(contract);
  const isCompleted =
    contract.status === 'COMPLETED' || contract.paidInstallments >= contract.termMonths;
  const schedule = buildContractSchedule(contract);
  const pendingSlips = (contract.pendingSlips || []).filter(
    (s) => s.status === 'PENDING_REVIEW'
  );
  const hasPendingSlip = pendingSlips.length > 0;

  const promptPayPayload =
    !isCompleted && paymentProfile.promptPayId
      ? buildPromptPayPayload(paymentProfile.promptPayId, contract.monthlyInstallmentThb)
      : null;

  return (
    <div
      data-testid="customer-installment-portal"
      className="min-h-screen bg-slate-50 text-slate-900 pb-14"
    >
      {/* Top Bar */}
      <header className="bg-white border-b border-slate-200 sticky top-0 z-30 no-print">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 h-14 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 min-w-0">
            <Bike className="w-4 h-4 text-blue-800 shrink-0" aria-hidden="true" />
            <span className="font-display text-sm font-bold text-navy-900 truncate">
              เช็กยอดผ่อน &amp; ประวัติรถ · {contract.contractNo}
            </span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {!hasTokenParam && (
              <button
                type="button"
                onClick={() => {
                  setVerifiedContractId(null);
                  setRemoteContract(null);
                  setPortalNotice(null);
                }}
                className="px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:text-navy-900 transition-colors whitespace-nowrap"
              >
                เปลี่ยนสัญญา
              </button>
            )}
            <button
              type="button"
              onClick={onBackToSite}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap"
            >
              <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
              <span>กลับหน้าโชว์รูม</span>
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-4xl mx-auto px-4 sm:px-6 pt-6 space-y-6">
        {portalNotice && (
          <div
            role="status"
            data-testid="customer-slip-success-banner"
            className="bg-emerald-50 border border-emerald-200 text-emerald-900 rounded-xl px-4 py-3 text-xs sm:text-sm font-medium flex items-start gap-2.5"
          >
            <CheckCircle2 className="w-4 h-4 text-emerald-700 mt-0.5 shrink-0" aria-hidden="true" />
            <span>{portalNotice}</span>
          </div>
        )}

        {/* 1. Contract Status Summary Card */}
        <section className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
            <div className="space-y-1">
              <p className="font-mono text-xs font-semibold text-blue-800">
                เลขที่สัญญา {contract.contractNo}
              </p>
              <h1 className="font-display text-xl sm:text-2xl font-bold text-navy-900">
                {contract.motorcycleLabel}
              </h1>
              <p className="text-xs text-slate-600">
                ผู้เช่าซื้อ: <strong className="text-navy-900">{contract.buyerName}</strong>
                {' · '}โทร {maskPhoneForPortal(contract.buyerPhone)}
                {contract.plateNumber ? ` · ทะเบียน ${contract.plateNumber}` : ''}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <span
                className={`inline-flex items-center gap-1.5 text-xs font-semibold ${
                  isCompleted
                    ? 'text-emerald-700'
                    : hasPendingSlip
                      ? 'text-amber-700'
                      : 'text-blue-800'
                }`}
              >
                {isCompleted ? (
                  <>
                    <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
                    <span>ผ่อนชำระครบถ้วนแล้ว</span>
                  </>
                ) : hasPendingSlip ? (
                  <>
                    <Clock className="w-4 h-4" aria-hidden="true" />
                    <span>รอตรวจสอบสลิป</span>
                  </>
                ) : (
                  <>
                    <ShieldCheck className="w-4 h-4" aria-hidden="true" />
                    <span>อยู่ระหว่างผ่อนชำระ</span>
                  </>
                )}
              </span>
            </div>
          </div>

          {/* 3-Column Metrics Strip */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-4 border-t border-slate-100 sm:divide-x sm:divide-slate-200">
            <div className="sm:pr-4">
              <p className="text-xs text-slate-500">ค่างวดต่อเดือน</p>
              <p className="font-mono text-xl font-bold text-navy-900 tabular-nums mt-0.5">
                {formatThb(contract.monthlyInstallmentThb)}
              </p>
              <p className="text-[11px] text-slate-500 mt-0.5">
                ครบกำหนดทุกวันที่ {contract.dueDay} ของเดือน
              </p>
            </div>

            <div className="sm:px-4">
              <p className="text-xs text-slate-500">ความคืบหน้าการชำระ</p>
              <p className="font-mono text-xl font-bold text-emerald-700 tabular-nums mt-0.5">
                {contract.paidInstallments} / {contract.termMonths}{' '}
                <span className="text-xs font-normal text-slate-500">งวด</span>
              </p>
              <div className="mt-1.5 h-2 bg-slate-100 rounded-full overflow-hidden">
                <div
                  className="h-full bg-emerald-600 rounded-full transition-all"
                  style={{ width: `${progressPct}%` }}
                />
              </div>
            </div>

            <div className="sm:pl-4">
              <p className="text-xs text-slate-500">ยอดคงเหลือทั้งหมด</p>
              <p className="font-mono text-xl font-bold text-blue-800 tabular-nums mt-0.5">
                {formatThb(remainingBalance)}
              </p>
              <p className="text-[11px] text-slate-500 mt-0.5">
                {isCompleted
                  ? 'ชำระครบทุกงวดเรียบร้อย'
                  : `งวดถัดไปครบกำหนด ${nextDueDate}`}
              </p>
            </div>
          </div>

          {/* Primary Customer Action Bar */}
          {!isCompleted && (
            <div className="pt-4 border-t border-slate-100 flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                data-testid="portal-pay-qr-btn"
                onClick={() => {
                  setSlipError(null);
                  setPayModalOpen(true);
                }}
                className="inline-flex items-center gap-2 px-4 py-2.5 text-xs sm:text-sm font-semibold text-white bg-navy-900 rounded-lg hover:bg-navy-800 transition-colors"
              >
                <QrCode className="w-4 h-4" aria-hidden="true" />
                <span>
                  ชำระค่างวดเดือนนี้ (QR PromptPay · {formatThb(contract.monthlyInstallmentThb)})
                </span>
              </button>

              <a
                href={`https://line.me/ti/p/~${encodeURIComponent(profile.lineId)}`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-3.5 py-2.5 text-xs font-semibold text-navy-900 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors"
              >
                <MessageCircle className="w-3.5 h-3.5 text-emerald-700" aria-hidden="true" />
                <span>ทักแชต LINE ({profile.lineId})</span>
              </a>
            </div>
          )}
        </section>

        {/* Pending Slip Verification Notice (when customer has uploaded slip) */}
        {hasPendingSlip && (
          <section
            data-testid="customer-pending-slip-banner"
            className="bg-amber-50/80 border border-amber-200 rounded-xl p-4 sm:p-5 space-y-2.5"
          >
            <div className="flex items-center gap-2 text-amber-900">
              <Clock className="w-4 h-4 shrink-0" aria-hidden="true" />
              <h2 className="text-sm font-bold">
                สถานะล่าสุด: รอตรวจสอบสลิป ({pendingSlips.length} รายการ)
              </h2>
            </div>
            <div className="space-y-2">
              {pendingSlips.map((sub) => (
                <div
                  key={sub.id}
                  className="bg-white border border-amber-200/80 rounded-lg px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-3 text-xs"
                >
                  <div>
                    <p className="font-semibold text-navy-900">
                      งวดที่ {sub.installmentNo} / {contract.termMonths} · ยอด{' '}
                      <span className="font-mono">{formatThb(sub.amountThb)}</span>
                    </p>
                    <p className="text-slate-500 mt-0.5">
                      ส่งเมื่อ {sub.submittedAt}
                      {sub.note ? ` · ${sub.note}` : ''}
                    </p>
                  </div>
                  <div className="flex items-center gap-2.5">
                    <span className="font-semibold text-amber-700">รอตรวจสอบสลิป</span>
                    {sub.slipDriveUrl && (
                      <a
                        href={sub.slipDriveUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-blue-800 font-medium hover:underline"
                      >
                        <span>ดูสลิปที่ส่ง</span>
                        <ExternalLink className="w-3 h-3" aria-hidden="true" />
                      </a>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}

        {/* 2. Payment History & Official E-Receipt Schedule */}
        <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-2">
            <div>
              <h2 className="font-display text-base font-bold text-navy-900">
                ประวัติการชำระเงินรายงวด &amp; ใบเสร็จรับเงินอิเล็กทรอนิกส์ (PDF)
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                ตรวจสอบงวดที่จ่ายแล้ว วันครบกำหนด และกดเปิดพิมพ์ใบเสร็จ PDF ได้ด้วยตัวเองทุกงวด
              </p>
            </div>
          </div>

          {/* Mobile Compact List (< 640px) */}
          <div className="sm:hidden divide-y divide-slate-100">
            {schedule.map((row) => {
              const rowPending = pendingSlips.find((s) => s.installmentNo === row.installmentNo);
              return (
                <div
                  key={`mobile-${row.installmentNo}`}
                  className={`px-4 py-3.5 flex items-center justify-between gap-3 ${
                    row.status === 'NEXT_DUE' ? 'bg-blue-50/50' : ''
                  }`}
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-xs font-bold text-navy-900">
                        งวด {row.installmentNo}/{contract.termMonths}
                      </span>
                      <span className="font-mono text-[11px] text-slate-500">
                        {row.dueDate}
                      </span>
                    </div>
                    <div className="text-xs">
                      {row.status === 'PAID' ? (
                        <span className="inline-flex items-center gap-1 font-semibold text-emerald-700">
                          <CheckCircle2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                          <span>
                            ชำระแล้ว
                            {row.paymentRecord?.paidDate
                              ? ` (${row.paymentRecord.paidDate})`
                              : ''}
                          </span>
                        </span>
                      ) : rowPending ? (
                        <span className="inline-flex items-center gap-1 font-semibold text-amber-700">
                          <Clock className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                          <span>รอตรวจสอบสลิป</span>
                        </span>
                      ) : row.status === 'NEXT_DUE' ? (
                        <span className="inline-flex items-center gap-1 font-semibold text-blue-800">
                          <Clock className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                          <span>งวดถัดไปที่ต้องชำระ</span>
                        </span>
                      ) : (
                        <span className="text-slate-400">รอถึงกำหนด</span>
                      )}
                    </div>
                  </div>

                  <div className="shrink-0 text-right space-y-1.5">
                    <p className="font-mono text-xs font-bold text-navy-900 tabular-nums">
                      {formatThb(row.paymentRecord?.amountThb ?? row.amountThb)}
                    </p>
                    {row.paymentRecord && (
                      <div className="flex items-center justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => onOpenReceipt(contract, row.paymentRecord!)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-navy-900 bg-slate-100 hover:bg-slate-200 rounded-md transition-colors whitespace-nowrap"
                        >
                          <ReceiptText className="w-3 h-3" aria-hidden="true" />
                          <span>ใบเสร็จ PDF</span>
                        </button>
                        {row.paymentRecord.slipDriveUrl && (
                          <a
                            href={row.paymentRecord.slipDriveUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-0.5 text-[11px] font-medium text-blue-800 hover:underline whitespace-nowrap"
                          >
                            <span>สลิป</span>
                            <ExternalLink className="w-3 h-3" aria-hidden="true" />
                          </a>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          {/* Desktop Table (>= 640px) */}
          <div className="hidden sm:block overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                <tr>
                  <th className="py-3 px-4 font-semibold whitespace-nowrap">งวดที่</th>
                  <th className="py-3 px-4 font-semibold whitespace-nowrap">วันครบกำหนด</th>
                  <th className="py-3 px-4 font-semibold text-right whitespace-nowrap">ค่างวด</th>
                  <th className="py-3 px-4 font-semibold whitespace-nowrap">สถานะ</th>
                  <th className="py-3 px-4 font-semibold text-right whitespace-nowrap">
                    ใบเสร็จ / สลิป
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {schedule.map((row) => {
                  const rowPending = pendingSlips.find(
                    (s) => s.installmentNo === row.installmentNo
                  );
                  return (
                    <tr
                      key={row.installmentNo}
                      className={row.status === 'NEXT_DUE' ? 'bg-blue-50/40' : ''}
                    >
                      <td className="py-3 px-4 font-mono font-semibold text-navy-900 whitespace-nowrap">
                        {row.installmentNo} / {contract.termMonths}
                      </td>
                      <td className="py-3 px-4 font-mono text-slate-700 whitespace-nowrap">
                        {row.dueDate}
                      </td>
                      <td className="py-3 px-4 font-mono font-semibold text-navy-900 text-right tabular-nums whitespace-nowrap">
                        {formatThb(row.paymentRecord?.amountThb ?? row.amountThb)}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        {row.status === 'PAID' ? (
                          <span className="inline-flex items-center gap-1 font-semibold text-emerald-700">
                            <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>
                              ชำระแล้ว
                              {row.paymentRecord?.paidDate
                                ? ` (${row.paymentRecord.paidDate})`
                                : ''}
                            </span>
                          </span>
                        ) : rowPending ? (
                          <span className="inline-flex items-center gap-1 font-semibold text-amber-700">
                            <Clock className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>รอตรวจสอบสลิป ({rowPending.submittedAt})</span>
                          </span>
                        ) : row.status === 'NEXT_DUE' ? (
                          <span className="inline-flex items-center gap-1 font-semibold text-blue-800">
                            <Clock className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>งวดถัดไปที่ต้องชำระ</span>
                          </span>
                        ) : (
                          <span className="text-slate-400">รอถึงกำหนด</span>
                        )}
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        {row.paymentRecord ? (
                          <div className="inline-flex items-center gap-2 justify-end">
                            <button
                              type="button"
                              data-testid={`portal-receipt-btn-${row.installmentNo}`}
                              onClick={() => onOpenReceipt(contract, row.paymentRecord!)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-navy-900 bg-slate-100 hover:bg-slate-200 rounded-md transition-colors whitespace-nowrap"
                            >
                              <ReceiptText className="w-3 h-3" aria-hidden="true" />
                              <span>ใบเสร็จ PDF</span>
                            </button>
                            {row.paymentRecord.slipDriveUrl && (
                              <a
                                href={row.paymentRecord.slipDriveUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 text-[11px] font-medium text-blue-800 hover:underline whitespace-nowrap"
                              >
                                <span>สลิป</span>
                                <ExternalLink className="w-3 h-3" aria-hidden="true" />
                              </a>
                            )}
                          </div>
                        ) : (
                          <span className="text-slate-300">—</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>

        {/* 3. Vehicle Inspection & Service Maintenance History */}
        <section
          data-testid="customer-vehicle-history"
          className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6 space-y-6"
        >
          <div className="flex items-start gap-2.5 border-b border-slate-100 pb-4">
            <Wrench className="w-4 h-4 text-blue-800 mt-1 shrink-0" aria-hidden="true" />
            <div>
              <h2 className="font-display text-base font-bold text-navy-900">
                ประวัติการตรวจเช็กสภาพรถและซ่อมบำรุง (Inspection &amp; Service History)
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                รายการตรวจเช็กสภาพรถก่อนส่งมอบและประวัติการบำรุงรักษาที่ผ่านมาโดยช่างผู้ดูแล
              </p>
            </div>
          </div>

          {/* Pre-delivery Inspection Checklist */}
          <div className="space-y-3">
            <h3 className="text-xs font-semibold text-slate-700">
              1. รายการตรวจเช็กสภาพรถก่อนส่งมอบ (Pre-Delivery Inspection)
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {inspectionList.map((chk, idx) => (
                <div
                  key={`${chk.label}-${idx}`}
                  className="bg-slate-50 border border-slate-200/80 rounded-lg px-3.5 py-2.5 flex items-start gap-2 text-xs"
                >
                  <CheckCircle2
                    className={`w-4 h-4 mt-0.5 shrink-0 ${
                      chk.passed ? 'text-emerald-700' : 'text-slate-400'
                    }`}
                    aria-hidden="true"
                  />
                  <div>
                    <p className="font-semibold text-navy-900">{chk.label}</p>
                    {chk.note && <p className="text-slate-500 mt-0.5">{chk.note}</p>}
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Service & Maintenance Timeline */}
          <div className="space-y-3 pt-4 border-t border-slate-100">
            <h3 className="text-xs font-semibold text-slate-700">
              2. บันทึกประวัติการเซอร์วิสและบำรุงรักษาที่ผ่านมา
            </h3>
            <div className="space-y-3">
              {serviceHistory.map((svc) => (
                <article
                  key={svc.id}
                  className="border-l-2 border-blue-800 pl-4 py-1 space-y-1 text-xs"
                >
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5">
                    <span className="font-mono font-semibold text-blue-800">{svc.date}</span>
                    {typeof svc.mileageKm === 'number' && (
                      <span className="font-mono text-slate-500">
                        เลขไมล์ {(Number(svc.mileageKm) || 0).toLocaleString('th-TH')} กม.
                      </span>
                    )}
                  </div>
                  <p className="font-semibold text-navy-900 text-sm">{svc.title}</p>
                  <p className="text-slate-600 leading-relaxed">{svc.detail}</p>
                  {svc.technician && (
                    <p className="text-[11px] text-slate-500">ผู้ดำเนินการ: {svc.technician}</p>
                  )}
                </article>
              ))}
            </div>
          </div>
        </section>
      </main>

      {/* PromptPay QR + Upload Payment Slip Modal */}
      {payModalOpen && !isCompleted && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="ชำระค่างวดผ่าน QR PromptPay และแนบสลิป"
          data-testid="customer-pay-slip-modal"
          className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto"
          onClick={() => !submittingSlip && setPayModalOpen(false)}
        >
          <div
            className="bg-white border border-slate-200 rounded-2xl max-w-lg w-full my-auto overflow-hidden shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-3">
              <div>
                <p className="font-mono text-[11px] font-semibold text-blue-800">
                  งวดที่ {nextInstallmentNo} / {contract.termMonths} · ครบกำหนด {nextDueDate}
                </p>
                <h2 className="font-display text-base font-bold text-navy-900">
                  ชำระค่างวดผ่าน QR PromptPay &amp; แนบสลิป
                </h2>
              </div>
              <button
                type="button"
                onClick={() => !submittingSlip && setPayModalOpen(false)}
                aria-label="ปิดหน้าต่าง"
                className="w-8 h-8 inline-flex items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-navy-900"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSubmitCustomerSlip} className="p-5 space-y-5">
              {/* QR PromptPay Card */}
              <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 flex flex-col sm:flex-row items-center gap-4">
                {promptPayPayload ? (
                  <div className="bg-white p-2.5 rounded-lg border border-slate-200 shrink-0">
                    <QrCodeSvg
                      value={promptPayPayload}
                      size={132}
                      label={`PromptPay QR ${contract.monthlyInstallmentThb} บาท`}
                    />
                  </div>
                ) : null}
                <div className="text-center sm:text-left space-y-1 text-xs">
                  <p className="text-slate-500">ยอดชำระค่างวดเดือนนี้</p>
                  <p className="font-mono text-2xl font-bold text-blue-800 tabular-nums">
                    {formatThb(contract.monthlyInstallmentThb)}
                  </p>
                  <p className="font-semibold text-navy-900">{paymentProfile.accountName}</p>
                  <p className="font-mono text-slate-600">
                    พร้อมเพย์ {formatPromptPayDisplay(paymentProfile.promptPayId)}
                  </p>
                  <p className="text-[11px] text-slate-500">
                    สแกนด้วยแอปธนาคาร ระบบระบุยอดให้อัตโนมัติ
                  </p>
                </div>
              </div>

              {/* Upload Payment Slip */}
              <div className="space-y-2">
                <label className="block text-xs font-semibold text-slate-700">
                  แนบรูปสลิปโอนเงินเพื่อยืนยันการชำระ * (PNG / JPG / WebP ไม่เกิน 3 MB)
                </label>
                <label className="flex flex-col items-center justify-center gap-1.5 border border-dashed border-slate-300 rounded-xl p-4 cursor-pointer hover:bg-slate-50 transition-colors text-center">
                  <Upload className="w-5 h-5 text-blue-800" aria-hidden="true" />
                  <span className="text-xs font-semibold text-navy-900">
                    {slipFileName ? `เลือกไฟล์แล้ว: ${slipFileName}` : 'กดเพื่อเลือกรูปสลิปจากเครื่อง'}
                  </span>
                  <span className="text-[11px] text-slate-500">
                    เมื่อส่งแล้ว ระบบจะเปลี่ยนสถานะเป็น &quot;รอตรวจสอบสลิป&quot; และแจ้งเตือนเจ้าของร้านทันที
                  </span>
                  <input
                    type="file"
                    data-testid="customer-slip-file-input"
                    accept="image/png,image/jpeg,image/webp"
                    onChange={handleSlipFileChange}
                    className="sr-only"
                  />
                </label>

                {slipDataUrl && (
                  <div className="flex items-center gap-3 bg-slate-50 border border-slate-200 rounded-lg p-2.5">
                    <img
                      src={slipDataUrl}
                      alt="ตัวอย่างสลิปที่แนบ"
                      className="w-12 h-16 object-cover rounded border border-slate-200 shrink-0"
                    />
                    <div className="text-xs min-w-0 flex-1">
                      <p className="font-semibold text-navy-900 truncate">{slipFileName}</p>
                      {slipCompressionInfo && (
                        <p className="text-[11px] text-emerald-700 font-medium">
                          {slipCompressionInfo}
                        </p>
                      )}
                      <p className="text-emerald-700 text-[11px]">พร้อมส่งยืนยันเข้าระบบ</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setSlipDataUrl('');
                        setSlipFileName('');
                      }}
                      className="text-xs font-medium text-slate-500 hover:text-red-700"
                    >
                      ลบ
                    </button>
                  </div>
                )}
              </div>

              <div>
                <label
                  htmlFor="customer-slip-note"
                  className="block text-xs font-semibold text-slate-700 mb-1.5"
                >
                  หมายเหตุเพิ่มเติม (ไม่บังคับ)
                </label>
                <input
                  id="customer-slip-note"
                  type="text"
                  value={slipNote}
                  onChange={(e) => setSlipNote(e.target.value)}
                  placeholder="เช่น โอนจากบัญชี SCB เวลา 10:30 น."
                  className="w-full px-3.5 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-700"
                />
              </div>

              {slipError && (
                <p role="alert" className="text-xs font-medium text-red-700">
                  {slipError}
                </p>
              )}

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  disabled={submittingSlip}
                  onClick={() => setPayModalOpen(false)}
                  className="px-4 py-2 text-xs font-semibold text-slate-600 hover:text-navy-900"
                >
                  ยกเลิก
                </button>
                <button
                  type="submit"
                  data-testid="customer-submit-slip-btn"
                  disabled={submittingSlip}
                  className="px-5 py-2.5 text-xs font-semibold text-white bg-navy-900 rounded-lg hover:bg-navy-800 disabled:opacity-60 transition-colors"
                >
                  {submittingSlip ? 'กำลังส่งสลิป...' : 'ส่งสลิปยืนยันการชำระเงิน'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
