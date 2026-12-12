import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  Lock,
  Plus,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  Unlock,
  X,
  Zap,
} from 'lucide-react';
import {
  DEFAULT_MANDATORY_LOTO_EQUIPMENT_TYPES,
  evaluateSmartLotoStartGate,
  type LotoDecisionMode,
  type MandatoryLotoPolicy,
  type SmartLotoDeisolationCheck,
  type SmartLotoRecord,
  type SmartLotoStartCheck,
} from '@field-service/contracts/technician-os-phase52';
import { compressImageFile } from '../utils/imageCompressor';
import { NON_LOTO_STANDARD_REASONS } from '../utils/workOrderWorkflow';

export type SmartLotoModalMode = 'start' | 'deisolate' | 'policy';

interface SmartLotoGateModalProps {
  mode: SmartLotoModalMode;
  jobId: string;
  assetId?: string;
  assetName?: string;
  existingRecord?: SmartLotoRecord | null;
  mandatoryPolicy: MandatoryLotoPolicy;
  mandatoryPolicyMatched: string | null;
  currentUserName: string;
  currentUserId?: string;
  canManagePolicy: boolean;
  onClose: () => void;
  onConfirmStart?: (startCheck: SmartLotoStartCheck) => Promise<void>;
  onConfirmDeisolation?: (deisolationCheck: SmartLotoDeisolationCheck) => Promise<void>;
  onSavePolicy?: (equipmentTypes: string[]) => Promise<void>;
}

export const SmartLotoGateModal: React.FC<SmartLotoGateModalProps> = ({
  mode,
  jobId,
  assetId,
  assetName,
  existingRecord,
  mandatoryPolicy,
  mandatoryPolicyMatched,
  currentUserName,
  currentUserId,
  canManagePolicy,
  onClose,
  onConfirmStart,
  onConfirmDeisolation,
  onSavePolicy,
}) => {
  // Start Gate state
  const [decision, setDecision] = useState<LotoDecisionMode>(() => {
    if (mandatoryPolicyMatched) return 'REQUIRED';
    return existingRecord?.startCheck.decision || 'REQUIRED';
  });
  const [ppeChecked, setPpeChecked] = useState(
    Boolean(existingRecord?.startCheck.ppeChecked)
  );
  const [isolatedAndLocked, setIsolatedAndLocked] = useState(
    Boolean(existingRecord?.startCheck.isolatedAndLocked)
  );
  const [liveDeadLiveVerified, setLiveDeadLiveVerified] = useState(
    Boolean(existingRecord?.startCheck.liveDeadLiveVerified)
  );
  const [permitNumber, setPermitNumber] = useState(
    existingRecord?.startCheck.permitNumber || ''
  );
  const [evidencePhotoDataUrl, setEvidencePhotoDataUrl] = useState(
    existingRecord?.startCheck.evidencePhotoDataUrl || ''
  );
  const [nonLotoReasonCode, setNonLotoReasonCode] = useState(
    existingRecord?.startCheck.nonLotoReasonCode || ''
  );
  const [nonLotoReasonNote, setNonLotoReasonNote] = useState(
    existingRecord?.startCheck.nonLotoReasonNote || ''
  );
  const [assessorName, setAssessorName] = useState(
    existingRecord?.startCheck.assessorName || currentUserName || ''
  );

  // De-isolation Gate state
  const [areaCleared, setAreaCleared] = useState(
    Boolean(existingRecord?.deisolationCheck?.areaCleared)
  );
  const [guardsRestored, setGuardsRestored] = useState(
    Boolean(existingRecord?.deisolationCheck?.guardsRestored)
  );
  const [locksAndTagsRemoved, setLocksAndTagsRemoved] = useState(
    Boolean(existingRecord?.deisolationCheck?.locksAndTagsRemoved)
  );
  const [reenergizedVerified, setReenergizedVerified] = useState(
    Boolean(existingRecord?.deisolationCheck?.reenergizedVerified)
  );
  const [deisoNote, setDeisoNote] = useState(existingRecord?.deisolationCheck?.note || '');
  const [confirmedBy, setConfirmedBy] = useState(
    existingRecord?.deisolationCheck?.confirmedBy || currentUserName || ''
  );

  // Chief Eng Policy editor state
  const [policyTypes, setPolicyTypes] = useState<string[]>(() => [
    ...mandatoryPolicy.equipmentTypes,
  ]);
  const [newEquipmentInput, setNewEquipmentInput] = useState('');

  const [busy, setBusy] = useState(false);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Force decision = REQUIRED whenever mandatory policy matches
  useEffect(() => {
    if (mandatoryPolicyMatched && decision === 'NOT_REQUIRED') {
      setDecision('REQUIRED');
    }
  }, [mandatoryPolicyMatched, decision]);

  const draftStartCheck: SmartLotoStartCheck = useMemo(
    () => ({
      decision: mandatoryPolicyMatched ? 'REQUIRED' : decision,
      ppeChecked,
      isolatedAndLocked,
      liveDeadLiveVerified,
      permitNumber: permitNumber.trim(),
      evidencePhotoDataUrl: evidencePhotoDataUrl || undefined,
      nonLotoReasonCode: nonLotoReasonCode || undefined,
      nonLotoReasonNote: nonLotoReasonNote.trim() || undefined,
      assessorName: assessorName.trim(),
      assessorId: currentUserId,
      assessedAt: new Date().toISOString(),
      mandatoryPolicyMatched,
    }),
    [
      mandatoryPolicyMatched,
      decision,
      ppeChecked,
      isolatedAndLocked,
      liveDeadLiveVerified,
      permitNumber,
      evidencePhotoDataUrl,
      nonLotoReasonCode,
      nonLotoReasonNote,
      assessorName,
      currentUserId,
    ]
  );

  const startGateResult = useMemo(
    () => evaluateSmartLotoStartGate(draftStartCheck, mandatoryPolicyMatched),
    [draftStartCheck, mandatoryPolicyMatched]
  );

  const deisolationReady = Boolean(
    areaCleared &&
      guardsRestored &&
      locksAndTagsRemoved &&
      reenergizedVerified &&
      confirmedBy.trim()
  );

  const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingPhoto(true);
    setErrorMsg(null);
    try {
      const compressed = await compressImageFile(file, {
        maxWidth: 960,
        maxHeight: 960,
        initialQuality: 0.75,
        maxSizeKB: 300,
      });
      setEvidencePhotoDataUrl(compressed.dataUrl);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'บีบอัดรูปหลักฐาน LOTO ไม่สำเร็จ');
    } finally {
      setUploadingPhoto(false);
      e.target.value = '';
    }
  };

  const handleSubmitStart = async () => {
    if (!startGateResult.allowed || !onConfirmStart) {
      setErrorMsg(startGateResult.reason || 'กรุณากรอกข้อมูลด่าน Smart LOTO ให้ครบถ้วน');
      return;
    }
    setBusy(true);
    setErrorMsg(null);
    try {
      await onConfirmStart({
        ...draftStartCheck,
        assessedAt: new Date().toISOString(),
      });
      onClose();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'บันทึกด่าน Smart LOTO ไม่สำเร็จ');
    } finally {
      setBusy(false);
    }
  };

  const handleSubmitDeisolation = async () => {
    if (!deisolationReady || !onConfirmDeisolation) {
      setErrorMsg('กรุณายืนยันรายการถอด LOTO และจ่ายไฟกลับให้ครบทุกข้อก่อนปิดงาน');
      return;
    }
    setBusy(true);
    setErrorMsg(null);
    try {
      await onConfirmDeisolation({
        areaCleared,
        guardsRestored,
        locksAndTagsRemoved,
        reenergizedVerified,
        confirmedBy: confirmedBy.trim(),
        confirmedAt: new Date().toISOString(),
        note: deisoNote.trim() || undefined,
      });
      onClose();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'บันทึกการถอด LOTO ไม่สำเร็จ');
    } finally {
      setBusy(false);
    }
  };

  const handleAddPolicyType = () => {
    const cleaned = newEquipmentInput.trim();
    if (!cleaned) return;
    if (policyTypes.some((item) => item.toLowerCase() === cleaned.toLowerCase())) {
      setNewEquipmentInput('');
      return;
    }
    setPolicyTypes((prev) => [...prev, cleaned]);
    setNewEquipmentInput('');
  };

  const handleSubmitPolicy = async () => {
    if (!canManagePolicy || !onSavePolicy) return;
    if (policyTypes.length === 0) {
      setErrorMsg('ต้องมีประเภทเครื่องจักรบังคับ LOTO อย่างน้อย 1 รายการ');
      return;
    }
    setBusy(true);
    setErrorMsg(null);
    try {
      await onSavePolicy(policyTypes);
      onClose();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'บันทึกนโยบาย LOTO ไม่สำเร็จ');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/60 p-0 backdrop-blur-[2px] sm:items-center sm:p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget && !busy) onClose();
      }}
    >
      <div className="flex max-h-[92vh] w-full max-w-xl flex-col overflow-hidden rounded-t-3xl border border-slate-200 bg-white shadow-2xl sm:rounded-2xl">
        {/* Header */}
        <div
          className={`flex items-start justify-between gap-3 border-b px-5 py-4 ${
            mode === 'deisolate'
              ? 'border-amber-200 bg-amber-50'
              : mode === 'policy'
                ? 'border-blue-200 bg-blue-50/70'
                : 'border-slate-200 bg-[#0B3D91] text-white'
          }`}
        >
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              {mode === 'deisolate' ? (
                <Zap className="h-5 w-5 shrink-0 text-amber-700" />
              ) : mode === 'policy' ? (
                <ShieldCheck className="h-5 w-5 shrink-0 text-[#0B3D91]" />
              ) : (
                <Lock className="h-5 w-5 shrink-0 text-blue-200" />
              )}
              <h3
                className={`text-base font-extrabold ${
                  mode === 'start' ? 'text-white' : 'text-slate-900'
                }`}
              >
                {mode === 'start'
                  ? 'Smart LOTO Gate — ประเมินความปลอดภัยก่อนเริ่มงาน'
                  : mode === 'deisolate'
                    ? 'ยืนยันถอด LOTO และจ่ายไฟกลับ (ก่อนปิดงาน)'
                    : 'นโยบายบังคับ LOTO ตามประเภทเครื่องจักร (Chief Engineer)'}
              </h3>
            </div>
            <p
              className={`mt-1 text-xs ${
                mode === 'start' ? 'text-blue-100' : 'text-slate-600'
              }`}
            >
              {mode === 'policy'
                ? 'เมื่อเครื่องจักรในใบงานตรงกับรายการด้านล่าง ระบบจะบังคับทำ LOTO และปิดปุ่ม "ไม่ต้องทำ LOTO" อัตโนมัติ'
                : `ใบงาน: ${jobId || '-'} ${assetName || assetId ? `· เครื่องจักร: ${assetName || assetId}` : ''}`}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={busy}
            aria-label="ปิดหน้าต่าง"
            className={`min-h-[40px] min-w-[40px] rounded-xl p-2 transition ${
              mode === 'start'
                ? 'text-blue-100 hover:bg-white/15 hover:text-white'
                : 'text-slate-500 hover:bg-slate-200/70 hover:text-slate-900'
            }`}
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 space-y-4 overflow-y-auto p-5">
          {errorMsg && (
            <div className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-semibold text-rose-800">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
              <span>{errorMsg}</span>
            </div>
          )}

          {/* MODE 1: START GATE */}
          {mode === 'start' && (
            <>
              {mandatoryPolicyMatched && (
                <div className="rounded-2xl border-2 border-rose-300 bg-rose-50 p-3.5 text-xs text-rose-900">
                  <div className="flex items-center gap-2 font-extrabold text-rose-800">
                    <ShieldAlert className="h-4 w-4 shrink-0" />
                    <span>
                      นโยบายบังคับ LOTO อัตโนมัติ: ตรวจพบเครื่องจักรกลุ่ม &ldquo;{mandatoryPolicyMatched}&rdquo;
                    </span>
                  </div>
                  <p className="mt-1 text-[11px] text-rose-700">
                    ตามนโยบายหัวหน้าช่าง (Chief Engineer Policy) งานนี้ถูกบังคับทำ LOTO เต็มรูปแบบและปิดการใช้งานตัวเลือก &ldquo;ไม่ต้องทำ LOTO&rdquo;
                  </p>
                </div>
              )}

              {/* 2-Choice Decision Buttons */}
              <div>
                <p className="mb-2 text-xs font-bold text-slate-700">
                  1. เลือกประเภทการควบคุมพลังงาน (บังคับเลือกก่อนเริ่มงาน)
                </p>
                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  <button
                    type="button"
                    data-testid="loto-choice-required"
                    onClick={() => setDecision('REQUIRED')}
                    className={`flex min-h-[56px] items-center gap-3 rounded-2xl border-2 px-4 py-3 text-left transition ${
                      decision === 'REQUIRED'
                        ? 'border-[#0B3D91] bg-[#0B3D91] text-white shadow-md'
                        : 'border-slate-200 bg-white text-slate-800 hover:border-blue-300'
                    }`}
                  >
                    <Lock className="h-5 w-5 shrink-0" />
                    <div>
                      <div className="text-sm font-extrabold">ต้องทำ LOTO</div>
                      <div
                        className={`text-[11px] ${
                          decision === 'REQUIRED' ? 'text-blue-100' : 'text-slate-500'
                        }`}
                      >
                        ตัดแยกพลังงาน + Live-Dead-Live
                      </div>
                    </div>
                  </button>

                  <button
                    type="button"
                    data-testid="loto-choice-not-required"
                    disabled={Boolean(mandatoryPolicyMatched)}
                    onClick={() => {
                      if (!mandatoryPolicyMatched) setDecision('NOT_REQUIRED');
                    }}
                    className={`flex min-h-[56px] items-center gap-3 rounded-2xl border-2 px-4 py-3 text-left transition ${
                      mandatoryPolicyMatched
                        ? 'cursor-not-allowed border-slate-200 bg-slate-100 text-slate-400 opacity-70'
                        : decision === 'NOT_REQUIRED'
                          ? 'border-emerald-700 bg-emerald-700 text-white shadow-md'
                          : 'border-slate-200 bg-white text-slate-800 hover:border-emerald-300'
                    }`}
                  >
                    <Unlock className="h-5 w-5 shrink-0" />
                    <div>
                      <div className="text-sm font-extrabold">
                        ไม่ต้องทำ LOTO {mandatoryPolicyMatched ? '(ล็อกโดยนโยบาย)' : ''}
                      </div>
                      <div
                        className={`text-[11px] ${
                          mandatoryPolicyMatched
                            ? 'text-rose-600'
                            : decision === 'NOT_REQUIRED'
                              ? 'text-emerald-100'
                              : 'text-slate-500'
                        }`}
                      >
                        {mandatoryPolicyMatched
                          ? `ห้ามข้ามสำหรับ ${mandatoryPolicyMatched}`
                          : 'ต้องระบุเหตุผลมาตรฐาน + ลง Audit Log'}
                      </div>
                    </div>
                  </button>
                </div>
              </div>

              {/* Branch A: REQUIRED LOTO */}
              {decision === 'REQUIRED' ? (
                <div className="space-y-3 rounded-2xl border border-blue-200 bg-blue-50/40 p-4">
                  <p className="text-xs font-extrabold text-[#0B3D91]">
                    2. เช็กลิสต์บังคับความปลอดภัย LOTO (ติ๊กให้ครบทั้ง 3 ข้อ)
                  </p>

                  <label className="flex min-h-[48px] cursor-pointer items-start gap-3 rounded-xl border border-slate-200 bg-white p-3 text-xs font-semibold text-slate-800">
                    <input
                      type="checkbox"
                      checked={ppeChecked}
                      onChange={(e) => setPpeChecked(e.target.checked)}
                      className="mt-0.5 h-5 w-5 rounded border-slate-300 accent-[#0B3D91]"
                    />
                    <span>
                      สวมอุปกรณ์ป้องกันอันตรายส่วนบุคคล (PPE) ครบถ้วนตามความเสี่ยงของงาน
                    </span>
                  </label>

                  <label className="flex min-h-[48px] cursor-pointer items-start gap-3 rounded-xl border border-slate-200 bg-white p-3 text-xs font-semibold text-slate-800">
                    <input
                      type="checkbox"
                      checked={isolatedAndLocked}
                      onChange={(e) => setIsolatedAndLocked(e.target.checked)}
                      className="mt-0.5 h-5 w-5 rounded border-slate-300 accent-[#0B3D91]"
                    />
                    <span>
                      ตัดแยกแหล่งพลังงาน (Isolate) คล้องแม่กุญแจ Lockout และติดป้าย Tagout ประจำตัวช่างเรียบร้อยแล้ว
                    </span>
                  </label>

                  <label className="flex min-h-[48px] cursor-pointer items-start gap-3 rounded-xl border-2 border-amber-300 bg-amber-50/60 p-3 text-xs font-bold text-amber-950">
                    <input
                      type="checkbox"
                      checked={liveDeadLiveVerified}
                      onChange={(e) => setLiveDeadLiveVerified(e.target.checked)}
                      className="mt-0.5 h-5 w-5 rounded border-amber-400 accent-[#0B3D91]"
                    />
                    <span>
                      ผ่านการทดสอบ Live-Dead-Live Test แล้ว (วัดแหล่งจ่ายที่มีไฟ → วัดจุดตัดแยกเป็น 0V/Zero Energy → ทวนมิเตอร์กับแหล่งไฟอีกครั้ง)
                    </span>
                  </label>

                  <div className="grid grid-cols-1 gap-3 pt-1 sm:grid-cols-2">
                    <div>
                      <label className="block text-xs font-bold text-slate-700">
                        เลขใบอนุญาต LOTO / PTW
                      </label>
                      <input
                        type="text"
                        value={permitNumber}
                        onChange={(e) => setPermitNumber(e.target.value)}
                        placeholder="เช่น LOTO-2026-001"
                        className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-900"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-slate-700">
                        รูปหลักฐานคล้องกุญแจ / ป้ายเตือน
                      </label>
                      <label className="mt-1 flex min-h-[44px] cursor-pointer items-center justify-center gap-2 rounded-xl border border-dashed border-[#1565C0] bg-white px-3 text-xs font-bold text-[#0B3D91] hover:bg-blue-50">
                        <Camera className="h-4 w-4" />
                        <span>
                          {uploadingPhoto
                            ? 'กำลังบีบอัดรูป...'
                            : evidencePhotoDataUrl
                              ? 'เปลี่ยนรูปหลักฐาน LOTO'
                              : 'ถ่าย / แนบรูป LOTO'}
                        </span>
                        <input
                          type="file"
                          accept="image/*"
                          capture="environment"
                          onChange={handlePhotoUpload}
                          className="hidden"
                        />
                      </label>
                    </div>
                  </div>
                  <p className="text-[11px] text-slate-500">
                    * บังคับกรอกเลขใบอนุญาต LOTO/PTW หรือแนบรูปหลักฐานอย่างน้อย 1 อย่าง (บีบอัดอัตโนมัติฝั่งมือถือ)
                  </p>

                  {evidencePhotoDataUrl && (
                    <div className="flex items-center gap-3 rounded-xl border border-emerald-200 bg-emerald-50 p-2.5">
                      <img
                        src={evidencePhotoDataUrl}
                        alt="หลักฐานการคล้องกุญแจ LOTO"
                        className="h-14 w-14 rounded-lg object-cover"
                      />
                      <div className="min-w-0 flex-1 text-xs font-semibold text-emerald-900">
                        แนบรูปหลักฐาน LOTO เรียบร้อยแล้ว
                      </div>
                      <button
                        type="button"
                        onClick={() => setEvidencePhotoDataUrl('')}
                        className="rounded-lg bg-white px-2.5 py-1 text-[11px] font-bold text-rose-700 border border-rose-200"
                      >
                        ลบรูป
                      </button>
                    </div>
                  )}
                </div>
              ) : (
                /* Branch B: NOT REQUIRED LOTO */
                <div className="space-y-3 rounded-2xl border border-emerald-200 bg-emerald-50/40 p-4">
                  <p className="text-xs font-extrabold text-emerald-900">
                    2. ระบุเหตุผลมาตรฐานที่ไม่ต้องทำ LOTO (บันทึกลง Audit Log อัตโนมัติ)
                  </p>
                  <div>
                    <label className="block text-xs font-bold text-slate-700">
                      เหตุผลมาตรฐาน *
                    </label>
                    <select
                      value={nonLotoReasonCode}
                      onChange={(e) => setNonLotoReasonCode(e.target.value)}
                      className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-900"
                    >
                      <option value="">-- เลือกเหตุผลมาตรฐาน --</option>
                      {NON_LOTO_STANDARD_REASONS.map((reason) => (
                        <option key={reason.code} value={reason.code}>
                          {reason.labelTh}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-700">
                      รายละเอียดเพิ่มเติม (ถ้ามี)
                    </label>
                    <input
                      type="text"
                      value={nonLotoReasonNote}
                      onChange={(e) => setNonLotoReasonNote(e.target.value)}
                      placeholder="เช่น ตรวจวัดภายนอกตู้ด้วย Clamp Meter ไม่มีการถอดสาย"
                      className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-3 text-xs text-slate-900"
                    />
                  </div>
                </div>
              )}

              {/* Assessor Info */}
              <div>
                <label className="block text-xs font-bold text-slate-700">
                  ชื่อผู้ประเมินความปลอดภัย (บันทึกเวลาอัตโนมัติใน Audit Log) *
                </label>
                <input
                  type="text"
                  value={assessorName}
                  onChange={(e) => setAssessorName(e.target.value)}
                  placeholder="ระบุชื่อช่างผู้ประเมิน"
                  className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-900"
                />
              </div>

              <div
                className={`rounded-xl px-3.5 py-2.5 text-xs font-bold ${
                  startGateResult.allowed
                    ? 'border border-emerald-200 bg-emerald-50 text-emerald-800'
                    : 'border border-amber-200 bg-amber-50 text-amber-900'
                }`}
              >
                {startGateResult.allowed
                  ? '✓ ครบเงื่อนไข Smart LOTO Gate พร้อมปลดล็อกเริ่มปฏิบัติงาน'
                  : startGateResult.reason}
              </div>
            </>
          )}

          {/* MODE 2: DE-ISOLATION & RE-ENERGIZE GATE */}
          {mode === 'deisolate' && (
            <div className="space-y-3">
              <div className="rounded-2xl border border-amber-200 bg-amber-50 p-3.5 text-xs text-amber-950">
                <p className="font-extrabold">
                  ใบงานนี้มีการทำ LOTO (เลขใบอนุญาต:{' '}
                  {existingRecord?.startCheck.permitNumber || 'แนบรูปหลักฐานแล้ว'})
                </p>
                <p className="mt-1 text-[11px]">
                  ระบบล็อกการเปลี่ยนสถานะเป็น DONE / CLOSED จนกว่าช่างจะยืนยันการถอด LOTO และจ่ายไฟกลับครบทั้ง 4 ขั้นตอน
                </p>
              </div>

              {[
                {
                  checked: areaCleared,
                  set: setAreaCleared,
                  label: '1. เก็บเครื่องมือ ชิ้นส่วนอะไหล่ และเคลียร์พื้นที่การทำงานเรียบร้อยแล้ว',
                },
                {
                  checked: guardsRestored,
                  set: setGuardsRestored,
                  label: '2. ติดตั้งฝาครอบตู้ไฟ การ์ดป้องกัน และอุปกรณ์นิรภัยกลับเข้าที่ครบถ้วน',
                },
                {
                  checked: locksAndTagsRemoved,
                  set: setLocksAndTagsRemoved,
                  label: '3. แจ้งเตือนผู้เกี่ยวข้อง และถอดแม่กุญแจ Lockout / ป้าย Tagout ออกทั้งหมดแล้ว',
                },
                {
                  checked: reenergizedVerified,
                  set: setReenergizedVerified,
                  label: '4. จ่ายพลังงาน / จ่ายไฟกลับคืน (Re-energize) และทดสอบการทำงานเบื้องต้นปกติแล้ว',
                },
              ].map((item, idx) => (
                <label
                  key={idx}
                  className="flex min-h-[48px] cursor-pointer items-start gap-3 rounded-xl border border-slate-200 bg-white p-3 text-xs font-semibold text-slate-800"
                >
                  <input
                    type="checkbox"
                    checked={item.checked}
                    onChange={(e) => item.set(e.target.checked)}
                    className="mt-0.5 h-5 w-5 rounded border-slate-300 accent-emerald-600"
                  />
                  <span>{item.label}</span>
                </label>
              ))}

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-bold text-slate-700">
                    ผู้ยืนยันถอด LOTO และจ่ายไฟกลับ *
                  </label>
                  <input
                    type="text"
                    value={confirmedBy}
                    onChange={(e) => setConfirmedBy(e.target.value)}
                    placeholder="ระบุชื่อช่างผู้ยืนยัน"
                    className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-900"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700">
                    หมายเหตุการจ่ายไฟกลับ (ถ้ามี)
                  </label>
                  <input
                    type="text"
                    value={deisoNote}
                    onChange={(e) => setDeisoNote(e.target.value)}
                    placeholder="เช่น ทดสอบเดินเครื่อง 15 นาทีปกติ"
                    className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-3 text-xs text-slate-900"
                  />
                </div>
              </div>
            </div>
          )}

          {/* MODE 3: CHIEF ENGINEER MANDATORY POLICY */}
          {mode === 'policy' && (
            <div className="space-y-4">
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs text-slate-600">
                อัปเดตล่าสุดโดย <strong className="text-slate-900">{mandatoryPolicy.updatedBy}</strong>{' '}
                ({mandatoryPolicy.updatedByRole}) · ใช้งานอยู่{' '}
                <strong className="text-[#0B3D91]">
                  {(Number(policyTypes.length) || 0).toLocaleString('th-TH')}
                </strong>{' '}
                ประเภทเครื่องจักร
              </div>

              <div className="flex flex-wrap gap-2">
                {policyTypes.map((eqType) => (
                  <span
                    key={eqType}
                    className="inline-flex items-center gap-1.5 rounded-full border border-blue-200 bg-blue-50 px-3 py-1.5 text-xs font-bold text-[#0B3D91]"
                  >
                    <Lock className="h-3.5 w-3.5" />
                    <span>{eqType}</span>
                    {canManagePolicy && (
                      <button
                        type="button"
                        onClick={() =>
                          setPolicyTypes((prev) => prev.filter((item) => item !== eqType))
                        }
                        aria-label={`ลบ ${eqType}`}
                        className="ml-0.5 rounded-full p-0.5 text-slate-500 hover:bg-rose-100 hover:text-rose-700"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </span>
                ))}
              </div>

              {canManagePolicy ? (
                <>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={newEquipmentInput}
                      onChange={(e) => setNewEquipmentInput(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          handleAddPolicyType();
                        }
                      }}
                      placeholder="เพิ่มประเภทเครื่องจักร เช่น Boiler, Switchgear, AHU..."
                      className="min-h-[44px] flex-1 rounded-xl border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-900"
                    />
                    <button
                      type="button"
                      onClick={handleAddPolicyType}
                      className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-[#0B3D91] px-4 text-xs font-bold text-white hover:bg-[#1565C0]"
                    >
                      <Plus className="h-4 w-4" />
                      <span>เพิ่ม</span>
                    </button>
                  </div>
                  <button
                    type="button"
                    onClick={() => setPolicyTypes([...DEFAULT_MANDATORY_LOTO_EQUIPMENT_TYPES])}
                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 hover:text-[#0B3D91]"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    <span>คืนค่าเริ่มต้น 5 กลุ่มหลัก (MDB, Transformer, Chiller, Generator, Fire Pump)</span>
                  </button>
                </>
              ) : (
                <div className="rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs font-semibold text-amber-900">
                  สิทธิ์ของคุณเป็นโหมดอ่านอย่างเดียว — เฉพาะหัวหน้าช่าง (CHIEF_ENG) หรือผู้จัดการ (MANAGER) เท่านั้นที่ปรับแก้นโยบายบังคับ LOTO ได้
                </div>
              )}
            </div>
          )}
        </div>

        {/* Footer Actions */}
        <div className="flex flex-col-reverse gap-2 border-t border-slate-200 bg-slate-50 px-5 py-3.5 sm:flex-row sm:justify-end">
          <button
            type="button"
            onClick={onClose}
            disabled={busy}
            className="min-h-[46px] rounded-xl border border-slate-300 bg-white px-4 text-xs font-bold text-slate-700 hover:bg-slate-100"
          >
            ยกเลิก
          </button>

          {mode === 'start' && (
            <button
              type="button"
              data-testid="loto-confirm-start-btn"
              disabled={!startGateResult.allowed || busy}
              onClick={handleSubmitStart}
              className="inline-flex min-h-[46px] items-center justify-center gap-2 rounded-xl bg-[#0B3D91] px-5 text-xs font-extrabold text-white shadow-sm hover:bg-[#1565C0] disabled:cursor-not-allowed disabled:bg-slate-300"
            >
              <CheckCircle2 className="h-4 w-4" />
              <span>
                {busy
                  ? 'กำลังบันทึก...'
                  : decision === 'REQUIRED'
                    ? 'ยืนยันผ่านด่าน LOTO และเริ่มงาน'
                    : 'บันทึกผลประเมิน (ไม่ต้องทำ LOTO) และเริ่มงาน'}
              </span>
            </button>
          )}

          {mode === 'deisolate' && (
            <button
              type="button"
              data-testid="loto-confirm-deisolate-btn"
              disabled={!deisolationReady || busy}
              onClick={handleSubmitDeisolation}
              className="inline-flex min-h-[46px] items-center justify-center gap-2 rounded-xl bg-emerald-600 px-5 text-xs font-extrabold text-white shadow-sm hover:bg-emerald-700 disabled:cursor-not-allowed disabled:bg-slate-300"
            >
              <Zap className="h-4 w-4" />
              <span>
                {busy ? 'กำลังบันทึก...' : 'ยืนยันถอด LOTO และจ่ายไฟกลับ (ปลดล็อกปิดงาน)'}
              </span>
            </button>
          )}

          {mode === 'policy' && canManagePolicy && (
            <button
              type="button"
              data-testid="loto-save-policy-btn"
              disabled={policyTypes.length === 0 || busy}
              onClick={handleSubmitPolicy}
              className="inline-flex min-h-[46px] items-center justify-center gap-2 rounded-xl bg-[#0B3D91] px-5 text-xs font-extrabold text-white shadow-sm hover:bg-[#1565C0] disabled:cursor-not-allowed disabled:bg-slate-300"
            >
              <ShieldCheck className="h-4 w-4" />
              <span>{busy ? 'กำลังบันทึก...' : 'บันทึกนโยบายบังคับ LOTO'}</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
