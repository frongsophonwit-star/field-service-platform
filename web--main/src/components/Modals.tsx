import { FormEvent, useEffect, useState } from 'react';
import { Download, Eye, EyeOff, Lock, Printer, X } from 'lucide-react';
import {
  buildPmChecklistCsv,
  CaseStudyItem,
  CertificationItem,
  PM_CHECKLIST_SAMPLE,
  ProfileData,
  SKILL_SYSTEMS,
  WORK_EXPERIENCE,
} from '../data/portfolioData';
import type { HandoverStepKey, SaasAppItem } from '../utils/saasControlLogic';
import {
  CASE_STUDIES_EN_CONTENT,
  EXPERIENCE_EN_ITEMS,
  HERO_I18N,
  PortfolioLang,
  SKILLS_EN_CONTENT,
} from '../data/portfolioI18n';
import { QrCodeSvg } from './QrCodeSvg';

interface OwnerPinModalProps {
  mode: 'unlock' | 'change';
  onClose: () => void;
  onUnlock: (password: string) => Promise<boolean> | boolean;
  onChangePassword: (
    currentPassword: string,
    newPassword: string,
    confirmPassword: string
  ) => Promise<{ ok: boolean; error?: string }> | { ok: boolean; error?: string };
}

export function OwnerPinModal({
  mode,
  onClose,
  onUnlock,
  onChangePassword,
}: OwnerPinModalProps) {
  const [passwordInput, setPasswordInput] = useState('');
  const [currentPw, setCurrentPw] = useState('');
  const [newPw, setNewPw] = useState('');
  const [confirmPw, setConfirmPw] = useState('');
  const [showPw, setShowPw] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setSubmitting(true);
    setError(null);
    try {
      if (mode === 'unlock') {
        if (!/^\d{6}$/.test(passwordInput)) {
          setError('กรุณากรอกรหัส PIN ตัวเลข 6 หลัก');
          return;
        }
        const ok = await onUnlock(passwordInput);
        if (!ok) {
          setError('รหัส PIN ไม่ถูกต้อง กรุณาลองใหม่อีกครั้ง');
          return;
        }
        onClose();
      } else {
        const result = await onChangePassword(currentPw, newPw, confirmPw);
        if (!result.ok) {
          setError(result.error || 'ไม่สามารถเปลี่ยนรหัส PIN ได้');
          return;
        }
        onClose();
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="owner-modal-title"
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#09152B]/65 backdrop-blur-xs p-0 sm:p-4 no-print"
    >
      <div className="w-full max-w-md bg-white border border-slate-200 rounded-t-2xl sm:rounded-2xl overflow-hidden shadow-2xl">
        <div className="bg-gradient-to-r from-[#09152B] via-[#0F244A] to-[#173A7A] px-5 py-4 text-white flex items-start justify-between gap-4">
          <div>
            <h2
              id="owner-modal-title"
              className="font-display text-lg font-bold text-white"
            >
              {mode === 'unlock'
                ? 'ปลดล็อกโหมดเจ้าของเว็บ'
                : 'เปลี่ยนรหัสผ่านเจ้าของเว็บ'}
            </h2>
            <p className="text-xs text-blue-200 mt-0.5">
              {mode === 'unlock'
                ? 'สำหรับเจ้าของเว็บใช้จัดการโปรเจค แก้ไขข้อมูลหน้าเว็บ เปลี่ยนรหัส PIN และส่งออกไฟล์ HTML'
                : 'ตั้งรหัส PIN ใหม่เป็นตัวเลข 6 หลักเท่านั้น'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="ปิดหน้าต่าง"
            className="inline-flex items-center justify-center w-9 h-9 rounded-xl text-blue-100 hover:text-white hover:bg-white/15 transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          {mode === 'unlock' ? (
            <div>
              <label
                htmlFor="owner-pin-input"
                className="block text-xs font-semibold text-slate-700 mb-1.5"
              >
                รหัสผ่าน / PIN เจ้าของเว็บ
              </label>
              <div className="relative">
                <input
                  id="owner-pin-input"
                  type={showPw ? 'text' : 'password'}
                  inputMode="numeric"
                  pattern="[0-9]{6}"
                  maxLength={6}
                  autoFocus
                  value={passwordInput}
                  onChange={(e) => {
                    setPasswordInput(e.target.value.replace(/\D/g, '').slice(0, 6));
                    setError(null);
                  }}
                  placeholder="กรอกรหัส PIN 6 หลัก"
                  className="w-full h-11 pl-3.5 pr-11 text-sm font-mono tracking-widest text-slate-900 bg-slate-50/80 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20"
                />
                <button
                  type="button"
                  onClick={() => setShowPw((prev) => !prev)}
                  aria-label={showPw ? 'ซ่อนรหัสผ่าน' : 'แสดงรหัสผ่าน'}
                  className="absolute right-2 top-1/2 -translate-y-1/2 inline-flex items-center justify-center w-8 h-8 rounded-lg text-slate-500 hover:text-[#0F244A] cursor-pointer"
                >
                  {showPw ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
              <p className="mt-2 text-xs text-slate-500">
                กรอกรหัสผ่านเจ้าของเว็บ (สามารถเปลี่ยนรหัสผ่านใหม่ได้ตลอดเวลาในแท็บตั้งค่าระบบ)
              </p>
            </div>
          ) : (
            <div className="space-y-3.5">
              <div>
                <label
                  htmlFor="owner-current-pw"
                  className="block text-xs font-semibold text-slate-700 mb-1.5"
                >
                  รหัส PIN เดิม (6 หลัก) *
                </label>
                <input
                  id="owner-current-pw"
                  type={showPw ? 'text' : 'password'}
                  inputMode="numeric"
                  pattern="[0-9]{6}"
                  maxLength={6}
                  autoFocus
                  value={currentPw}
                  onChange={(e) => {
                    setCurrentPw(e.target.value.replace(/\D/g, '').slice(0, 6));
                    setError(null);
                  }}
                  placeholder="กรอกรหัส PIN 6 หลักปัจจุบัน"
                  className="w-full h-11 px-3.5 text-sm font-mono tracking-widest text-slate-900 bg-slate-50/80 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20"
                />
              </div>

              <div>
                <label
                  htmlFor="owner-new-pw"
                  className="block text-xs font-semibold text-slate-700 mb-1.5"
                >
                  รหัส PIN ใหม่ (ตัวเลข 6 หลัก) *
                </label>
                <input
                  id="owner-new-pw"
                  type={showPw ? 'text' : 'password'}
                  inputMode="numeric"
                  pattern="[0-9]{6}"
                  maxLength={6}
                  value={newPw}
                  onChange={(e) => {
                    setNewPw(e.target.value.replace(/\D/g, '').slice(0, 6));
                    setError(null);
                  }}
                  placeholder="กรอกตัวเลข 6 หลัก"
                  className="w-full h-11 px-3.5 text-sm font-mono tracking-widest text-slate-900 bg-slate-50/80 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20"
                />
              </div>

              <div>
                <label
                  htmlFor="owner-confirm-pw"
                  className="block text-xs font-semibold text-slate-700 mb-1.5"
                >
                  ยืนยันรหัส PIN ใหม่ (6 หลัก) *
                </label>
                <input
                  id="owner-confirm-pw"
                  type={showPw ? 'text' : 'password'}
                  inputMode="numeric"
                  pattern="[0-9]{6}"
                  maxLength={6}
                  value={confirmPw}
                  onChange={(e) => {
                    setConfirmPw(e.target.value.replace(/\D/g, '').slice(0, 6));
                    setError(null);
                  }}
                  placeholder="กรอกรหัส PIN 6 หลักใหม่อีกครั้ง"
                  className="w-full h-11 px-3.5 text-sm font-mono tracking-widest text-slate-900 bg-slate-50/80 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20"
                />
              </div>

              <label className="inline-flex items-center gap-2 text-xs text-slate-600 cursor-pointer">
                <input
                  type="checkbox"
                  checked={showPw}
                  onChange={(e) => setShowPw(e.target.checked)}
                  className="w-4 h-4 rounded border-slate-300 text-blue-600"
                />
                <span>แสดงรหัสผ่านที่พิมพ์</span>
              </label>
            </div>
          )}

          {error && (
            <p role="alert" className="text-xs font-medium text-red-700 bg-red-50 border border-red-200 rounded-xl px-3 py-2">
              {error}
            </p>
          )}

          <div className="flex items-center justify-end gap-2.5 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="h-11 px-4 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-xl hover:bg-slate-50 cursor-pointer"
            >
              ยกเลิก
            </button>
            <button
              type="submit"
              className="inline-flex h-11 items-center gap-1.5 px-5 text-xs font-medium text-white bg-blue-600 rounded-xl hover:bg-blue-700 shadow-sm transition-colors cursor-pointer"
            >
              <Lock className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{mode === 'unlock' ? 'ปลดล็อก' : 'บันทึกรหัสผ่านใหม่'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

interface ResumePreviewModalProps {
  profile: ProfileData;
  lang?: PortfolioLang;
  certifications: CertificationItem[];
  caseStudies: CaseStudyItem[];
  onClose: () => void;
}

export function ResumePreviewModal({
  profile,
  lang = 'th',
  certifications,
  caseStudies,
  onClose,
}: ResumePreviewModalProps) {
  const isEn = lang === 'en';
  const heroText = HERO_I18N[lang];
  const expItems = isEn ? EXPERIENCE_EN_ITEMS : WORK_EXPERIENCE;

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="resume-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-navy-950/75 backdrop-blur-xs p-4 overflow-y-auto"
    >
      <div className="w-full max-w-3xl bg-white rounded-xl border border-slate-200 shadow-2xl overflow-hidden my-auto max-h-[90vh] flex flex-col">
        {/* Modal Toolbar */}
        <div className="px-6 py-4 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3 no-print">
          <div>
            <h2
              id="resume-modal-title"
              className="font-display text-base font-semibold text-navy-900"
            >
              Resume สำหรับสมัครงาน (A4 พร้อมพิมพ์ / บันทึก PDF)
            </h2>
            <p className="text-xs text-slate-500">
              อัปเดตข้อมูลตรงตามใบอนุญาตและประสบการณ์ปัจจุบันโดยอัตโนมัติ
            </p>
          </div>

          <div className="flex items-center gap-2">
            {profile.customResumeDataUrl && (
              <a
                href={profile.customResumeDataUrl}
                download={profile.customResumeFileName || 'Resume-Sophonwit.pdf'}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800 transition-colors"
              >
                <Download className="w-3.5 h-3.5" aria-hidden="true" />
                <span>ดาวน์โหลด PDF แนบ</span>
              </a>
            )}
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-navy-900 rounded-lg hover:bg-navy-800 transition-colors"
            >
              <Printer className="w-3.5 h-3.5" aria-hidden="true" />
              <span>พิมพ์ / Save PDF</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="ปิดหน้าต่าง Resume"
              className="inline-flex items-center justify-center w-9 h-9 rounded-lg text-slate-500 hover:text-navy-900 hover:bg-slate-200 transition-colors"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Printable A4 Resume Document */}
        <div
          id="printable-resume"
          className="printable-document p-6 sm:p-8 overflow-y-auto space-y-6 text-slate-800"
        >
          <div className="border-b-2 border-navy-900 pb-4 flex items-start justify-between gap-4">
            <div>
              <h3 className="font-display text-2xl font-bold text-navy-900">
                {isEn ? heroText.fullName : profile.fullName}
              </h3>
              <p className="text-sm font-semibold text-blue-800 mt-1">
                {heroText.roles.join(' · ')}
              </p>
              <p className="text-xs text-slate-600 font-mono mt-2">
                {isEn ? 'Tel' : 'โทร'}: {profile.phoneDisplay} · Line ID: {profile.lineId} ·{' '}
                {isEn ? 'Email' : 'อีเมล'}: {profile.email}
              </p>
            </div>
            <div className="shrink-0 flex flex-col items-center border border-slate-200 rounded-md p-1.5 bg-white">
              <QrCodeSvg
                value={`https://line.me/ti/p/~${encodeURIComponent(profile.lineId)}`}
                size={64}
                label={`QR Code Line ${profile.lineId}`}
              />
              <span className="text-[10px] font-mono text-slate-500 mt-1">
                Line: {profile.lineId}
              </span>
            </div>
          </div>

          <div>
            <h4 className="font-display text-sm font-bold text-navy-900 uppercase tracking-wide mb-2">
              {isEn ? 'Professional Summary' : 'สรุปคุณสมบัติ (Summary)'}
            </h4>
            <p className="text-sm text-slate-700 leading-relaxed">
              {isEn ? heroText.pitch : profile.headlinePitch}
            </p>
          </div>

          <div>
            <h4 className="font-display text-sm font-bold text-navy-900 mb-2">
              {isEn ? '5 Core Building Systems (MEP & Civil)' : 'ทักษะทางช่าง 5 ระบบหลัก (MEP & Civil)'}
            </h4>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              {SKILL_SYSTEMS.map((skill) => {
                const en = SKILLS_EN_CONTENT[skill.id];
                return (
                  <div key={skill.id} className="border border-slate-200 rounded-lg p-3">
                    <p className="font-semibold text-navy-900">
                      {isEn && en ? en.title : `${skill.titleTh} (${skill.titleEn})`}
                    </p>
                    <p className="text-blue-800 font-medium mt-0.5">
                      {isEn && en ? en.levelLabel : skill.levelLabel}
                    </p>
                    <p className="text-slate-600 mt-1 leading-relaxed">
                      {isEn && en ? en.summary : skill.summary}
                    </p>
                  </div>
                );
              })}
            </div>
          </div>

          <div>
            <h4 className="font-display text-sm font-bold text-navy-900 mb-2">
              {isEn
                ? 'Licenses, Safety Training & Education'
                : 'ใบอนุญาต ประวัติการอบรม และวุฒิการศึกษา'}
            </h4>
            <ul className="space-y-1.5 text-xs text-slate-700">
              {certifications.map((cert) => (
                <li key={cert.id} className="flex justify-between gap-4">
                  <span>
                    <strong className="text-navy-900">{cert.title}</strong> — {cert.issuer}
                  </span>
                  <span className="font-mono text-slate-500 shrink-0">
                    {isEn ? cert.year : `พ.ศ. ${cert.year}`}
                  </span>
                </li>
              ))}
            </ul>
          </div>

          <div>
            <h4 className="font-display text-sm font-bold text-navy-900 mb-2">
              {isEn ? 'Work Experience' : 'ประสบการณ์ทำงาน'}
            </h4>
            {expItems.map((exp) => (
              <div key={exp.id} className="text-xs space-y-1.5">
                <div className="flex justify-between gap-4 font-semibold text-navy-900">
                  <span>
                    {exp.role} — {exp.organization}
                  </span>
                  <span className="font-mono text-blue-800">{exp.period}</span>
                </div>
                <p className="text-slate-500">{exp.buildingTypes}</p>
                <ul className="space-y-1 text-slate-700 pl-3">
                  {exp.responsibilities.map((r) => (
                    <li key={r}>— {r}</li>
                  ))}
                </ul>
              </div>
            ))}
          </div>

          <div>
            <h4 className="font-display text-sm font-bold text-navy-900 mb-2">
              {isEn
                ? `Selected Projects & Achievements (${caseStudies.length})`
                : `ผลงานหน้างานเด่น (${caseStudies.length} โครงการ)`}
            </h4>
            <ul className="space-y-1.5 text-xs text-slate-700">
              {caseStudies.map((c) => {
                const en = CASE_STUDIES_EN_CONTENT[c.id];
                return (
                  <li key={c.id}>
                    <strong className="text-navy-900">
                      [{isEn && en ? en.categoryLabel : c.categoryLabel}]{' '}
                      {isEn && en ? en.title : c.title}:
                    </strong>{' '}
                    {isEn && en ? en.result : c.result}
                  </li>
                );
              })}
            </ul>
          </div>
        </div>
      </div>
    </div>
  );
}

interface ImageLightboxProps {
  src: string;
  caption: string;
  onClose: () => void;
}

export function ImageLightbox({ src, caption, onClose }: ImageLightboxProps) {
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={caption}
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-center justify-center bg-navy-950/90 p-4 sm:p-8 no-print"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="relative max-w-5xl w-full flex flex-col items-center"
      >
        <button
          type="button"
          onClick={onClose}
          aria-label="ปิดภาพขยาย"
          className="self-end mb-3 inline-flex items-center justify-center w-10 h-10 rounded-full bg-white text-navy-900 hover:bg-slate-200 transition-colors"
        >
          <X className="w-5 h-5" />
        </button>
        <img
          src={src}
          alt={caption}
          referrerPolicy="no-referrer"
          className="max-h-[78vh] w-auto rounded-lg border border-white/15 object-contain bg-navy-900"
        />
        <p className="mt-4 text-sm font-medium text-white text-center">{caption}</p>
      </div>
    </div>
  );
}

interface HandoverDocumentModalProps {
  profile: ProfileData;
  project: SaasAppItem;
  warrantyEndDate: string;
  checklistSteps: readonly { key: HandoverStepKey; label: string }[];
  onClose: () => void;
}

export function HandoverDocumentModal({
  profile,
  project,
  warrantyEndDate,
  checklistSteps,
  onClose,
}: HandoverDocumentModalProps) {
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const docRef = `HD-${project.handoverDate.replaceAll('-', '')}-${project.id
    .slice(-4)
    .toUpperCase()}`;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="handover-doc-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-xs overflow-y-auto p-4 sm:p-8 flex flex-col items-center"
    >
      <div className="w-full max-w-[794px] mx-auto my-auto flex flex-col gap-3">
        {/* Minimal top-right action bar */}
        <div className="flex items-center justify-end gap-2 no-print">
          <button
            type="button"
            data-testid="pdf-modal-print-btn"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-navy-900 rounded-lg hover:bg-navy-800 shadow-sm transition-colors"
          >
            <Printer className="w-3.5 h-3.5" aria-hidden="true" />
            <span>พิมพ์ / บันทึก PDF</span>
          </button>
          <button
            type="button"
            data-testid="pdf-modal-close-btn"
            onClick={onClose}
            aria-label="ปิด"
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-800 bg-white rounded-lg hover:bg-slate-100 shadow-sm transition-colors"
          >
            <X className="w-3.5 h-3.5" aria-hidden="true" />
            <span>ปิด</span>
          </button>
        </div>

        {/* Clean centered A4 Handover Certificate & Receipt */}
        <div
          id="printable-handover-doc"
          data-testid="printable-handover-doc"
          className="printable-document bg-white rounded-lg shadow-2xl p-6 sm:p-10 space-y-6 text-slate-800"
        >
          {/* Document Header */}
          <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 border-b-2 border-navy-900 pb-5">
            <div>
              <p className="text-xs font-semibold text-blue-800 tracking-wide">
                SOURCE CODE HANDOVER CERTIFICATE &amp; RECEIPT
              </p>
              <h3
                id="handover-doc-title"
                className="font-display text-xl sm:text-2xl font-bold text-navy-900 mt-1"
              >
                หนังสือส่งมอบซอร์สโค้ดและใบรับเงิน
              </h3>
            </div>
            <div className="sm:text-right text-xs space-y-1 font-mono tabular-nums text-slate-600">
              <p>
                เลขที่เอกสาร: <strong className="text-navy-900">{docRef}</strong>
              </p>
              <p>
                วันที่ส่งมอบ: <strong className="text-navy-900">{project.handoverDate}</strong>
              </p>
            </div>
          </div>

          {/* Parties Info */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
            <div className="border border-slate-200 rounded-lg p-4 space-y-1">
              <p className="font-semibold text-slate-500">ผู้ส่งมอบซอร์สโค้ด / ผู้รับเงิน</p>
              <p className="font-display text-sm font-bold text-navy-900">
                {profile.fullName}
              </p>
              <p className="text-slate-600">
                ผู้พัฒนาและส่งมอบระบบ (Multi-Skilled Building &amp; IT Technician)
              </p>
              <p className="font-mono text-slate-600">
                โทร: {profile.phoneDisplay} · อีเมล: {profile.email}
              </p>
            </div>

            <div className="border border-slate-200 rounded-lg p-4 space-y-1">
              <p className="font-semibold text-slate-500">ผู้รับมอบ / ลูกค้า</p>
              <p className="font-display text-sm font-bold text-navy-900">
                {project.companyName}
              </p>
              {project.clientContact && (
                <p className="text-slate-600">ผู้ประสานงาน: {project.clientContact}</p>
              )}
              <p className="text-slate-600">ระบบที่รับมอบ: {project.appName}</p>
            </div>
          </div>

          {/* Payment Summary Table */}
          <div className="border border-slate-200 rounded-lg overflow-hidden">
            <table className="w-full text-xs text-left border-collapse">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                <tr>
                  <th className="py-3 px-4 font-semibold">รายการส่งมอบ</th>
                  <th className="py-3 px-4 font-semibold text-right whitespace-nowrap">
                    มูลค่าสุทธิ (บาท)
                  </th>
                </tr>
              </thead>
              <tbody>
                <tr className="border-b border-slate-100">
                  <td className="py-3.5 px-4 align-top">
                    <p className="font-semibold text-navy-900 text-sm">{project.appName}</p>
                    <p className="text-slate-600 mt-1 leading-relaxed">
                      สิทธิ์การเป็นเจ้าของซอร์สโค้ดแบบขายขาด (One-Time License) พร้อมติดตั้งบนบัญชีลูกค้า
                      {project.projectNotes ? ` — ${project.projectNotes}` : ''}
                    </p>
                  </td>
                  <td className="py-3.5 px-4 text-right font-mono text-sm font-bold text-navy-900 tabular-nums align-top whitespace-nowrap">
                    ฿{(Number(project.salePriceThb) || 0).toLocaleString('th-TH')}
                  </td>
                </tr>
                <tr className="bg-slate-50">
                  <td className="py-3 px-4 font-semibold text-navy-900">
                    ยอดชำระรวมสุทธิ (ได้รับชำระครบถ้วนแล้ว)
                  </td>
                  <td className="py-3 px-4 text-right font-mono text-base font-bold text-navy-900 tabular-nums whitespace-nowrap">
                    ฿{(Number(project.salePriceThb) || 0).toLocaleString('th-TH')}
                  </td>
                </tr>
              </tbody>
            </table>
          </div>

          {/* Handover Checklist Record */}
          <div>
            <h4 className="font-display text-sm font-bold text-navy-900 mb-2.5">
              รายการตรวจสอบการโอนย้ายสิทธิ์และส่งมอบระบบ (Handover Checklist)
            </h4>
            <ul className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
              {checklistSteps.map((step) => {
                const done = Boolean(project.handoverChecklist[step.key]);
                return (
                  <li
                    key={step.key}
                    className="flex items-start gap-2 border border-slate-200 rounded-md px-3 py-2"
                  >
                    <span
                      className={`font-mono font-bold shrink-0 ${
                        done ? 'text-emerald-700' : 'text-slate-400'
                      }`}
                    >
                      {done ? '[✓]' : '[ ]'}
                    </span>
                    <span className={done ? 'text-slate-800' : 'text-slate-500'}>
                      {step.label}
                    </span>
                  </li>
                );
              })}
            </ul>
          </div>

          {/* 30-Day Bug Warranty Terms */}
          <div className="bg-slate-50 border border-slate-200 rounded-lg p-4 text-xs space-y-1.5">
            <h4 className="font-display text-sm font-bold text-navy-900">
              เงื่อนไขการรับประกันแก้ไขข้อผิดพลาด (Bug Warranty {project.warrantyDays} วัน)
            </h4>
            <p className="text-slate-700 leading-relaxed">
              1. ระยะเวลารับประกันเริ่มต้นวันที่{' '}
              <strong className="font-mono text-navy-900">{project.handoverDate}</strong>{' '}
              ถึงวันที่{' '}
              <strong className="font-mono text-navy-900">{warrantyEndDate}</strong>{' '}
              (รวม {project.warrantyDays} วัน) โดยไม่มีค่าใช้จ่ายเพิ่มเติมสำหรับข้อผิดพลาด (Bug) ที่เกิดจากโค้ดต้นฉบับที่ส่งมอบ
            </p>
            <p className="text-slate-700 leading-relaxed">
              2. การรับประกันไม่ครอบคลุมการพัฒนาฟีเจอร์เพิ่มเติม การเปลี่ยนแปลงโครงสร้างคอลัมน์ใน Google Sheets โดยลูกค้าเอง หรือการแก้ไขซอร์สโค้ดโดยบุคคลภายหลังวันส่งมอบ
            </p>
            <p className="text-slate-700 leading-relaxed">
              3. หลังโอนสิทธิ์และเปลี่ยนรหัสผ่านหลักครบถ้วนแล้ว ผู้ส่งมอบจะลบสำเนาข้อมูลลูกค้าออกจากเครื่องพัฒนาเพื่อความปลอดภัยของข้อมูลองค์กร
            </p>
          </div>

          {/* Signature Lines */}
          <div className="grid grid-cols-2 gap-8 pt-6 text-xs text-center">
            <div className="space-y-8">
              <div className="border-b border-slate-400 mx-4" />
              <div>
                <p className="font-semibold text-navy-900">({profile.fullName})</p>
                <p className="text-slate-500 mt-0.5">ผู้ส่งมอบซอร์สโค้ด / ผู้รับเงิน</p>
                <p className="text-slate-400 font-mono mt-0.5">วันที่ {project.handoverDate}</p>
              </div>
            </div>

            <div className="space-y-8">
              <div className="border-b border-slate-400 mx-4" />
              <div>
                <p className="font-semibold text-navy-900">
                  ({project.clientContact || 'ผู้มีอำนาจลงนามฝั่งลูกค้า'})
                </p>
                <p className="text-slate-500 mt-0.5">ผู้รับมอบระบบ / {project.companyName}</p>
                <p className="text-slate-400 font-mono mt-0.5">วันที่ ____ / ____ / ______</p>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

interface PmChecklistSampleModalProps {
  profile: ProfileData;
  onClose: () => void;
}

export function PmChecklistSampleModal({
  profile,
  onClose,
}: PmChecklistSampleModalProps) {
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const handleDownloadCsv = () => {
    const csv = buildPmChecklistCsv();
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'sophonwit-monthly-pm-checklist-sample.csv';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="pm-sample-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-navy-950/75 backdrop-blur-xs p-4 overflow-y-auto"
    >
      <div className="w-full max-w-4xl bg-white rounded-xl border border-slate-200 shadow-2xl overflow-hidden my-auto max-h-[92vh] flex flex-col">
        <div className="px-6 py-4 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3 no-print">
          <div>
            <h2
              id="pm-sample-title"
              className="font-display text-base font-semibold text-navy-900"
            >
              ตัวอย่างแผนและใบตรวจเช็ก PM ประจำเดือน (Monthly PM Checklist Sample)
            </h2>
            <p className="text-xs text-slate-500">
              ตัวอย่างโครงสร้างมาตรฐานงานบำรุงรักษาเชิงป้องกันระบบอาคาร (MEP)
            </p>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleDownloadCsv}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-navy-900 bg-white border border-slate-300 rounded-lg hover:bg-slate-100 transition-colors"
            >
              <Download className="w-3.5 h-3.5 text-blue-800" aria-hidden="true" />
              <span>ดาวน์โหลด Excel (.csv)</span>
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-navy-900 rounded-lg hover:bg-navy-800 transition-colors"
            >
              <Printer className="w-3.5 h-3.5" aria-hidden="true" />
              <span>พิมพ์ / บันทึก PDF</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="ปิดหน้าต่างตัวอย่างใบตรวจเช็ก PM"
              className="inline-flex items-center justify-center w-9 h-9 rounded-lg text-slate-500 hover:text-navy-900 hover:bg-slate-200 transition-colors"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div
          id="printable-pm-sample"
          data-testid="printable-pm-sample"
          className="printable-document p-6 sm:p-8 overflow-y-auto space-y-5 text-slate-800"
        >
          <div className="border-b-2 border-navy-900 pb-4 flex flex-wrap items-start justify-between gap-4">
            <div>
              <p className="font-mono text-xs font-semibold text-blue-800 uppercase tracking-wider">
                PREVENTIVE MAINTENANCE CHECKLIST SAMPLE
              </p>
              <h3 className="font-display text-xl font-bold text-navy-900 mt-1">
                แผนตรวจเช็กบำรุงรักษาเชิงป้องกันระบบอาคาร (MEP Monthly PM)
              </h3>
              <p className="text-xs text-slate-600 mt-1">
                จัดทำโดย: {profile.fullName} · {profile.roles[0]}
              </p>
            </div>
            <div className="text-xs font-mono text-slate-600 sm:text-right space-y-0.5">
              <p>แบบฟอร์ม: PM-MEP-STD</p>
              <p>ติดต่อ: {profile.phoneDisplay}</p>
            </div>
          </div>

          <div className="border border-slate-200 rounded-lg overflow-x-auto">
            <table className="w-full text-xs text-left border-collapse">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                <tr>
                  <th className="py-3 px-3 font-semibold whitespace-nowrap">รหัส</th>
                  <th className="py-3 px-3 font-semibold">ระบบอาคาร</th>
                  <th className="py-3 px-3 font-semibold">รายการตรวจเช็ก (PM)</th>
                  <th className="py-3 px-3 font-semibold whitespace-nowrap">ความถี่</th>
                  <th className="py-3 px-3 font-semibold">เกณฑ์มาตรฐาน</th>
                  <th className="py-3 px-3 font-semibold">ตัวอย่างผลตรวจ</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {PM_CHECKLIST_SAMPLE.map((row) => (
                  <tr key={row.code}>
                    <td className="py-3 px-3 font-mono font-semibold text-blue-800 whitespace-nowrap align-top">
                      {row.code}
                    </td>
                    <td className="py-3 px-3 font-semibold text-navy-900 align-top">
                      {row.system}
                    </td>
                    <td className="py-3 px-3 text-slate-700 leading-relaxed align-top">
                      {row.task}
                    </td>
                    <td className="py-3 px-3 text-slate-600 whitespace-nowrap align-top">
                      {row.frequency}
                    </td>
                    <td className="py-3 px-3 text-slate-600 leading-relaxed align-top">
                      {row.standardValue}
                    </td>
                    <td className="py-3 px-3 font-medium text-emerald-700 align-top">
                      {row.sampleResult}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <p className="text-xs text-slate-500 leading-relaxed">
            หมายเหตุ: เอกสารนี้เป็นตัวอย่างโครงสร้างมาตรฐานที่จัดทำและใช้งานจริงในการดูแลอาคาร สามารถปรับแบบฟอร์มให้เชื่อมเข้ากับ Excel Automation หรือระบบแจ้งซ่อมออนไลน์ขององค์กรได้ทันที
          </p>
        </div>
      </div>
    </div>
  );
}

