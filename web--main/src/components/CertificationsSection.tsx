import { ChangeEvent, FormEvent, useState } from 'react';
import {
  Download,
  Image as ImageIcon,
  Lock,
  Pencil,
  Plus,
  Trash2,
  Upload,
} from 'lucide-react';
import { CertificationItem } from '../data/portfolioData';
import { PortfolioLang } from '../data/portfolioI18n';
import {
  CertificationDraft,
  isSafeImageDataUrl,
  isSafePdfDataUrl,
} from '../utils/portfolioLogic';
import { EditableText } from './EditableText';

interface CertificationsSectionProps {
  certifications: CertificationItem[];
  lang: PortfolioLang;
  isOwnerMode: boolean;
  customResumeFileName?: string;
  onAddCertification: (draft: CertificationDraft) => { ok: boolean; error?: string };
  onUpdateCertification: (
    id: string,
    draft: CertificationDraft
  ) => { ok: boolean; error?: string };
  onDeleteCertification: (id: string) => void;
  onUploadResumePdf: (dataUrl: string, fileName: string) => void;
  onClearResumePdf: () => void;
  onExportStandaloneHtml: () => Promise<void> | void;
  onOpenPinSettings: () => void;
  onLockOwnerMode: () => void;
  onOpenLightbox: (src: string, caption: string) => void;
}

const CATEGORIES: CertificationItem['category'][] = [
  'ใบอนุญาตวิชาชีพ',
  'อบรมความปลอดภัย',
  'วุฒิการศึกษา',
  'ใบรับรองอื่นๆ',
];

const EMPTY_DRAFT: CertificationDraft = {
  title: '',
  category: 'ใบอนุญาตวิชาชีพ',
  issuer: '',
  year: '2568',
  credentialCode: '',
  imageUrl: undefined,
};

export function CertificationsSection({
  certifications,
  lang,
  isOwnerMode,
  customResumeFileName,
  onAddCertification,
  onUpdateCertification,
  onDeleteCertification,
  onUploadResumePdf,
  onClearResumePdf,
  onExportStandaloneHtml,
  onOpenPinSettings,
  onLockOwnerMode,
  onOpenLightbox,
}: CertificationsSectionProps) {
  const isEn = lang === 'en';
  const [formOpen, setFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draft, setDraft] = useState<CertificationDraft>(EMPTY_DRAFT);
  const [formError, setFormError] = useState<string | null>(null);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);
  const [exportingHtml, setExportingHtml] = useState(false);

  const openAddForm = () => {
    setEditingId(null);
    setDraft(EMPTY_DRAFT);
    setFormError(null);
    setFormOpen(true);
  };

  const openEditForm = (item: CertificationItem) => {
    setEditingId(item.id);
    setDraft({
      title: item.title,
      category: item.category,
      issuer: item.issuer,
      year: item.year,
      credentialCode: item.credentialCode || '',
      imageUrl: item.imageUrl,
    });
    setFormError(null);
    setFormOpen(true);
  };

  const handleCertImageUpload = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    if (!/^image\/(png|jpe?g|webp|gif)$/i.test(file.type)) {
      setFormError('รองรับเฉพาะไฟล์รูปภาพ PNG, JPG, WebP หรือ GIF เท่านั้น');
      return;
    }
    if (file.size > 3 * 1024 * 1024) {
      setFormError('ไฟล์รูปภาพควรมีขนาดไม่เกิน 3 MB');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string' && isSafeImageDataUrl(reader.result)) {
        setFormError(null);
        setDraft((prev) => ({ ...prev, imageUrl: reader.result as string }));
      } else {
        setFormError('ไม่สามารถอ่านไฟล์รูปภาพนี้ได้ กรุณาลองเลือกไฟล์ใหม่');
      }
    };
    reader.readAsDataURL(file);
  };

  const handleResumeUpload = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    if (file.type !== 'application/pdf') {
      setStatusNotice('รองรับเฉพาะไฟล์เอกสาร .pdf เท่านั้น');
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setStatusNotice('ไฟล์ Resume PDF ควรมีขนาดไม่เกิน 5 MB');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string' && isSafePdfDataUrl(reader.result)) {
        onUploadResumePdf(reader.result, file.name);
        setStatusNotice(`แนบไฟล์ Resume "${file.name}" เรียบร้อยแล้ว`);
      } else {
        setStatusNotice('ไฟล์ PDF ไม่ถูกต้อง กรุณาลองใหม่อีกครั้ง');
      }
    };
    reader.readAsDataURL(file);
  };

  const handleExportHtmlClick = async () => {
    setExportingHtml(true);
    setStatusNotice(null);
    try {
      await onExportStandaloneHtml();
      setStatusNotice(
        'ส่งออกไฟล์เว็บหน้าเดียว (portfolio-sophonwit-mep.html) พร้อมฝังรูปภาพและ QR Code เรียบร้อยแล้ว (ปลอดภัย 100% ไม่มีข้อมูลโหมดเจ้าของเว็บ)'
      );
    } catch {
      setStatusNotice('ไม่สามารถส่งออกไฟล์ HTML ได้ กรุณาลองใหม่อีกครั้ง');
    } finally {
      setExportingHtml(false);
    }
  };

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    const result = editingId
      ? onUpdateCertification(editingId, draft)
      : onAddCertification(draft);

    if (!result.ok) {
      setFormError(result.error || 'กรุณาตรวจสอบข้อมูลที่กรอก');
      return;
    }

    setFormError(null);
    setFormOpen(false);
    setEditingId(null);
    setDraft(EMPTY_DRAFT);
    setStatusNotice(
      editingId ? 'บันทึกการแก้ไขรายการเรียบร้อยแล้ว' : 'เพิ่มรายการใบอนุญาต / อบรมเรียบร้อยแล้ว'
    );
  };

  return (
    <section
      id="certifications"
      className="bg-slate-50 border-y border-slate-200 py-16 sm:py-20"
    >
      <div className="max-w-6xl mx-auto px-4 sm:px-6">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-10">
          <div className="max-w-2xl">
            <EditableText
              as="p"
              id={`certs.eyebrow.${lang}`}
              className="text-xs font-semibold text-blue-800 mb-2"
              defaultValue="Licenses & Safety Certifications"
            />
            <EditableText
              as="h2"
              id={`certs.title.${lang}`}
              className="font-display text-2xl sm:text-3xl font-bold text-navy-900 tracking-tight text-balance"
              defaultValue={
                isEn ? 'Licenses, Safety Training & Education' : 'ใบอนุญาตและประวัติการอบรม'
              }
            />
            <EditableText
              as="p"
              id={`certs.subtitle.${lang}`}
              multiline
              className="mt-3 text-sm sm:text-base text-slate-600 leading-relaxed"
              defaultValue={
                isEn
                  ? 'Verified trade licenses, workplace safety certifications, and technical diplomas ready for original verification at interview.'
                  : 'คุณสมบัติทางวิชาชีพ การอบรมด้านความปลอดภัย และวุฒิการศึกษาที่พร้อมแสดงเอกสารตัวจริงในวันสัมภาษณ์'
              }
            />
          </div>

          {isOwnerMode && (
            <div className="flex flex-wrap items-center gap-2.5 no-print">
              <button
                type="button"
                onClick={openAddForm}
                className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold text-white bg-navy-900 rounded-lg hover:bg-navy-800 transition-colors whitespace-nowrap shrink-0"
              >
                <Plus className="w-4 h-4" aria-hidden="true" />
                <span>เพิ่มใบอนุญาต / อบรม</span>
              </button>
              <button
                type="button"
                onClick={onLockOwnerMode}
                className="inline-flex items-center gap-1.5 px-3.5 py-2.5 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-100 transition-colors whitespace-nowrap shrink-0"
              >
                <Lock className="w-3.5 h-3.5" aria-hidden="true" />
                <span>ล็อกโหมดแก้ไข</span>
              </button>
            </div>
          )}
        </div>

        {/* Owner-Only Control Strip (Invisible to regular visitors!) */}
        {isOwnerMode && (
          <div className="mb-8 bg-white border border-blue-200 rounded-xl p-5 space-y-4 no-print">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
              <div>
                <p className="text-sm font-semibold text-navy-900">
                  โหมดเจ้าของเว็บเปิดใช้งานอยู่ (ผู้เยี่ยมชมทั่วไปจะไม่เห็นปุ่มแก้ไขเหล่านี้)
                </p>
                <p className="text-xs text-slate-600 mt-1">
                  ข้อมูลที่เพิ่มหรือแก้ไขจะบันทึกอัตโนมัติบนเครื่องนี้ และสามารถส่งออกเป็นไฟล์ HTML หน้าเดียวแบบ Read-Only เพื่อนำไปเผยแพร่ได้ทันที
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                <label className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-navy-900 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer transition-colors whitespace-nowrap">
                  <Upload className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{customResumeFileName ? 'เปลี่ยนไฟล์ Resume PDF' : 'แนบไฟล์ Resume PDF'}</span>
                  <input
                    type="file"
                    accept="application/pdf"
                    onChange={handleResumeUpload}
                    className="sr-only"
                  />
                </label>
                {customResumeFileName && (
                  <button
                    type="button"
                    onClick={() => {
                      onClearResumePdf();
                      setStatusNotice('ลบไฟล์ Resume PDF ที่แนบไว้แล้ว (ใช้แบบฟอร์มพิมพ์จากระบบ)');
                    }}
                    className="px-3 py-2 text-xs font-medium text-slate-600 hover:text-red-700 transition-colors whitespace-nowrap"
                  >
                    ล้าง PDF ({customResumeFileName})
                  </button>
                )}
                <button
                  type="button"
                  onClick={onOpenPinSettings}
                  className="px-3.5 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap"
                >
                  เปลี่ยนรหัสผ่าน
                </button>
                <button
                  type="button"
                  disabled={exportingHtml}
                  data-testid="export-standalone-html-btn"
                  onClick={handleExportHtmlClick}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800 disabled:opacity-60 transition-colors whitespace-nowrap"
                >
                  <Download className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>
                    {exportingHtml
                      ? 'กำลังสร้างไฟล์ .html...'
                      : 'ส่งออกไฟล์เว็บหน้าเดียว (.html)'}
                  </span>
                </button>
              </div>
            </div>

            {statusNotice && (
              <p role="status" className="text-xs font-medium text-blue-800 pt-2 border-t border-slate-100">
                {statusNotice}
              </p>
            )}
          </div>
        )}

        {/* Owner-Only Add/Edit Form */}
        {isOwnerMode && formOpen && (
          <form
            onSubmit={handleSubmit}
            className="mb-8 bg-white border border-slate-300 rounded-xl p-6 space-y-5 no-print"
            noValidate
          >
            <div className="flex items-center justify-between gap-4 border-b border-slate-100 pb-3">
              <h3 className="font-display text-base font-semibold text-navy-900">
                {editingId ? 'แก้ไขรายการใบอนุญาต / ประวัติอบรม' : 'เพิ่มรายการใบอนุญาต / ประวัติอบรมใหม่'}
              </h3>
              <button
                type="button"
                onClick={() => {
                  setFormOpen(false);
                  setFormError(null);
                }}
                className="text-xs font-medium text-slate-500 hover:text-slate-900"
              >
                ยกเลิก
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="md:col-span-2">
                <label
                  htmlFor="cert-title"
                  className="block text-xs font-semibold text-slate-700 mb-1.5"
                >
                  ชื่อใบอนุญาต / หลักสูตรอบรม / วุฒิการศึกษา *
                </label>
                <input
                  id="cert-title"
                  type="text"
                  required
                  value={draft.title}
                  onChange={(e) => setDraft((prev) => ({ ...prev, title: e.target.value }))}
                  placeholder="เช่น หนังสือรับรองความรู้ความสามารถ ช่างไฟฟ้าภายในอาคาร ระดับ 1"
                  className="w-full px-3.5 py-2.5 text-sm text-slate-900 bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-700 focus:ring-2 focus:ring-blue-700/15"
                />
              </div>

              <div>
                <label
                  htmlFor="cert-category"
                  className="block text-xs font-semibold text-slate-700 mb-1.5"
                >
                  หมวดหมู่เอกสาร
                </label>
                <select
                  id="cert-category"
                  value={draft.category}
                  onChange={(e) =>
                    setDraft((prev) => ({
                      ...prev,
                      category: e.target.value as CertificationItem['category'],
                    }))
                  }
                  className="w-full px-3.5 py-2.5 text-sm text-slate-900 bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-700 focus:ring-2 focus:ring-blue-700/15"
                >
                  {CATEGORIES.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label
                  htmlFor="cert-year"
                  className="block text-xs font-semibold text-slate-700 mb-1.5"
                >
                  ปี พ.ศ. ที่ได้รับ
                </label>
                <input
                  id="cert-year"
                  type="text"
                  inputMode="numeric"
                  maxLength={4}
                  value={draft.year}
                  onChange={(e) => setDraft((prev) => ({ ...prev, year: e.target.value }))}
                  placeholder="2568"
                  className="w-full px-3.5 py-2.5 text-sm font-mono text-slate-900 bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-700 focus:ring-2 focus:ring-blue-700/15"
                />
              </div>

              <div>
                <label
                  htmlFor="cert-issuer"
                  className="block text-xs font-semibold text-slate-700 mb-1.5"
                >
                  หน่วยงาน / สถาบันผู้ออกเอกสาร *
                </label>
                <input
                  id="cert-issuer"
                  type="text"
                  required
                  value={draft.issuer}
                  onChange={(e) => setDraft((prev) => ({ ...prev, issuer: e.target.value }))}
                  placeholder="เช่น กรมพัฒนาฝีมือแรงงาน"
                  className="w-full px-3.5 py-2.5 text-sm text-slate-900 bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-700 focus:ring-2 focus:ring-blue-700/15"
                />
              </div>

              <div>
                <label
                  htmlFor="cert-code"
                  className="block text-xs font-semibold text-slate-700 mb-1.5"
                >
                  เลขที่ใบรับรอง / รายละเอียดเพิ่มเติม (ไม่บังคับ)
                </label>
                <input
                  id="cert-code"
                  type="text"
                  value={draft.credentialCode || ''}
                  onChange={(e) =>
                    setDraft((prev) => ({ ...prev, credentialCode: e.target.value }))
                  }
                  placeholder="เช่น เลขที่ใบอนุญาต หรือหมายเหตุ"
                  className="w-full px-3.5 py-2.5 text-sm text-slate-900 bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-700 focus:ring-2 focus:ring-blue-700/15"
                />
              </div>

              <div className="md:col-span-2 flex flex-wrap items-center gap-4">
                <label className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer transition-colors">
                  <ImageIcon className="w-4 h-4" aria-hidden="true" />
                  <span>{draft.imageUrl ? 'เปลี่ยนรูปใบรับรอง' : 'แนบรูปภาพใบรับรอง (ไม่บังคับ)'}</span>
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp,image/gif"
                    onChange={handleCertImageUpload}
                    className="sr-only"
                  />
                </label>
                {draft.imageUrl && (
                  <button
                    type="button"
                    onClick={() => setDraft((prev) => ({ ...prev, imageUrl: undefined }))}
                    className="text-xs font-medium text-red-700 hover:underline"
                  >
                    ลบรูปแนบ
                  </button>
                )}
              </div>
            </div>

            {formError && (
              <p role="alert" className="text-xs font-medium text-red-700">
                {formError}
              </p>
            )}

            <div className="flex items-center justify-end gap-3 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => {
                  setFormOpen(false);
                  setFormError(null);
                }}
                className="px-4 py-2 text-xs font-semibold text-slate-600 hover:text-slate-900"
              >
                ยกเลิก
              </button>
              <button
                type="submit"
                className="px-5 py-2.5 text-xs font-semibold text-white bg-navy-900 rounded-lg hover:bg-navy-800 transition-colors"
              >
                {editingId ? 'บันทึกการแก้ไข' : 'บันทึกรายการ'}
              </button>
            </div>
          </form>
        )}

        {/* Read-Only Certifications List (Clean Editorial Rows) */}
        <div
          data-testid="certifications-list"
          className="bg-white border border-slate-200 rounded-xl divide-y divide-slate-200"
        >
          {certifications.length === 0 ? (
            <div className="px-6 py-12 text-center text-sm text-slate-500">
              ยังไม่มีรายการใบอนุญาตหรือประวัติการอบรม
            </div>
          ) : (
            certifications.map((cert, index) => (
              <div
                key={cert.id}
                className="px-6 sm:px-8 py-6 flex flex-col md:flex-row md:items-center justify-between gap-4"
              >
                <div className="space-y-1.5 max-w-3xl">
                  <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                    <span className="font-mono font-semibold text-slate-400 tabular-nums">
                      {String(index + 1).padStart(2, '0')}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="font-semibold text-blue-800">{cert.category}</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums">พ.ศ. {cert.year}</span>
                  </div>

                  <h3 className="font-display text-base sm:text-lg font-semibold text-navy-900 leading-snug">
                    {cert.title}
                  </h3>

                  <p className="text-sm text-slate-600">
                    <span>{cert.issuer}</span>
                    {cert.credentialCode && (
                      <>
                        <span className="mx-2 text-slate-300" aria-hidden="true">
                          /
                        </span>
                        <span className="text-slate-500">{cert.credentialCode}</span>
                      </>
                    )}
                  </p>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  {cert.imageUrl && (
                    <button
                      type="button"
                      onClick={() => onOpenLightbox(cert.imageUrl!, cert.title)}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-navy-900 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap"
                    >
                      <ImageIcon className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>ดูเอกสารแนบ</span>
                    </button>
                  )}

                  {isOwnerMode && (
                    <div className="flex items-center gap-1.5 no-print">
                      <button
                        type="button"
                        onClick={() => openEditForm(cert)}
                        aria-label={`แก้ไข ${cert.title}`}
                        className="inline-flex items-center justify-center w-9 h-9 rounded-lg border border-slate-200 text-slate-600 hover:text-navy-900 hover:bg-slate-50 transition-colors"
                      >
                        <Pencil className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeleteCertification(cert.id)}
                        aria-label={`ลบ ${cert.title}`}
                        className="inline-flex items-center justify-center w-9 h-9 rounded-lg border border-slate-200 text-slate-600 hover:text-red-700 hover:border-red-200 hover:bg-red-50 transition-colors"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  )}
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </section>
  );
}
