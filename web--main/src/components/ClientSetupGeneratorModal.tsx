import { useEffect, useMemo, useState } from 'react';
import { Check, Code2, Copy, Download, Eye, EyeOff, X } from 'lucide-react';
import { SaasAppItem } from '../utils/saasControlLogic';
import {
  buildSafeCodeGsFilename,
  generateClientCodeGs,
  validateClientSetupConfig,
} from '../utils/clientToolsLogic';

interface ClientSetupGeneratorModalProps {
  project: SaasAppItem;
  onClose: () => void;
}

export function ClientSetupGeneratorModal({
  project,
  onClose,
}: ClientSetupGeneratorModalProps) {
  const [companyName, setCompanyName] = useState(project.companyName);
  const [sheetId, setSheetId] = useState('');
  const [driveFolderId, setDriveFolderId] = useState('');
  const [lineToken, setLineToken] = useState('');
  const [showToken, setShowToken] = useState(false);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const generatedCode = useMemo(
    () =>
      generateClientCodeGs({
        companyName: companyName.trim() || project.companyName,
        sheetId: sheetId.trim() || 'YOUR_GOOGLE_SHEET_ID',
        driveFolderId: driveFolderId.trim() || 'YOUR_GOOGLE_DRIVE_FOLDER_ID',
        lineToken: lineToken.trim(),
        appName: project.appName,
      }),
    [companyName, sheetId, driveFolderId, lineToken, project.appName, project.companyName]
  );

  const validateBeforeExport = () => {
    const check = validateClientSetupConfig({
      companyName,
      sheetId,
      driveFolderId,
      lineToken,
      appName: project.appName,
    });
    if (!check.ok || !check.value) {
      setError(check.error || 'กรุณากรอกข้อมูลให้ครบถ้วน');
      setNotice(null);
      return null;
    }
    setError(null);
    return check.value;
  };

  const handleCopyAll = async () => {
    const valid = validateBeforeExport();
    if (!valid) return;
    const code = generateClientCodeGs(valid);
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(code);
      } else {
        const ta = document.createElement('textarea');
        ta.value = code;
        ta.setAttribute('readonly', '');
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        document.body.removeChild(ta);
      }
      setCopied(true);
      setNotice('คัดลอกโค้ด Code.gs ทั้งหมดแล้ว พร้อมวางใน Google Apps Script ของลูกค้า');
      window.setTimeout(() => setCopied(false), 2500);
    } catch {
      setError('ไม่สามารถคัดลอกอัตโนมัติได้ กรุณากดดาวน์โหลดไฟล์ Code.gs แทน');
    }
  };

  const handleDownloadFile = () => {
    const valid = validateBeforeExport();
    if (!valid) return;
    const code = generateClientCodeGs(valid);
    const blob = new Blob([code], { type: 'text/javascript;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = buildSafeCodeGsFilename(valid.companyName);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    setNotice(`ดาวน์โหลดไฟล์ ${buildSafeCodeGsFilename(valid.companyName)} เรียบร้อยแล้ว`);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="setup-generator-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-xs overflow-y-auto p-4 sm:p-6 flex items-center justify-center"
    >
      <div
        data-testid="client-setup-generator-modal"
        className="w-full max-w-3xl bg-white rounded-xl border border-slate-200 shadow-2xl overflow-hidden my-auto max-h-[92vh] flex flex-col"
      >
        {/* Clean Minimal Header */}
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5 min-w-0">
            <Code2 className="w-5 h-5 text-blue-800 shrink-0" aria-hidden="true" />
            <div className="min-w-0">
              <h2
                id="setup-generator-title"
                className="font-display text-base font-bold text-navy-900 truncate"
              >
                สร้างชุดติดตั้งสำเร็จรูป (Code.gs)
              </h2>
              <p className="text-xs text-slate-500 truncate">{project.appName}</p>
            </div>
          </div>

          <button
            type="button"
            data-testid="setup-gen-close-btn"
            onClick={onClose}
            aria-label="ปิดหน้าต่างสร้างชุดติดตั้ง"
            className="inline-flex items-center justify-center w-8 h-8 rounded-lg text-slate-500 hover:text-navy-900 hover:bg-slate-100 transition-colors shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-6 overflow-y-auto space-y-5">
          {/* Client Config Inputs */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label
                htmlFor="setup-gen-company"
                className="block text-xs font-semibold text-slate-700 mb-1.5"
              >
                ชื่อบริษัท / หน่วยงาน *
              </label>
              <input
                id="setup-gen-company"
                data-testid="setup-gen-company"
                type="text"
                value={companyName}
                onChange={(e) => {
                  setCompanyName(e.target.value);
                  setError(null);
                }}
                placeholder="เช่น Galaxy Place"
                className="w-full px-3.5 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-700"
              />
            </div>

            <div>
              <label
                htmlFor="setup-gen-sheet-id"
                className="block text-xs font-semibold text-slate-700 mb-1.5"
              >
                Google Sheet ID *
              </label>
              <input
                id="setup-gen-sheet-id"
                data-testid="setup-gen-sheet-id"
                type="text"
                value={sheetId}
                onChange={(e) => {
                  setSheetId(e.target.value);
                  setError(null);
                }}
                placeholder="เช่น 1BxiMVs0XRA5nFMdKvBdBZjgmUUqptlbs74OgvE2upms"
                className="w-full px-3.5 py-2 text-xs font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-700"
              />
            </div>

            <div>
              <label
                htmlFor="setup-gen-drive-id"
                className="block text-xs font-semibold text-slate-700 mb-1.5"
              >
                Google Drive Folder ID *
              </label>
              <input
                id="setup-gen-drive-id"
                data-testid="setup-gen-drive-id"
                type="text"
                value={driveFolderId}
                onChange={(e) => {
                  setDriveFolderId(e.target.value);
                  setError(null);
                }}
                placeholder="เช่น 1a2B3c4D5e6F7g8H9i0J"
                className="w-full px-3.5 py-2 text-xs font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-700"
              />
            </div>

            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label
                  htmlFor="setup-gen-line-token"
                  className="block text-xs font-semibold text-slate-700"
                >
                  LINE Token (ไม่เก็บลงเบราว์เซอร์)
                </label>
                <button
                  type="button"
                  onClick={() => setShowToken((prev) => !prev)}
                  className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-500 hover:text-navy-900"
                >
                  {showToken ? (
                    <>
                      <EyeOff className="w-3 h-3" aria-hidden="true" />
                      <span>ซ่อน</span>
                    </>
                  ) : (
                    <>
                      <Eye className="w-3 h-3" aria-hidden="true" />
                      <span>แสดง</span>
                    </>
                  )}
                </button>
              </div>
              <input
                id="setup-gen-line-token"
                data-testid="setup-gen-line-token"
                type={showToken ? 'text' : 'password'}
                value={lineToken}
                onChange={(e) => {
                  setLineToken(e.target.value);
                  setError(null);
                }}
                placeholder="Channel Access Token (กรอกหรือเว้นว่างเพื่อตั้งค่าทีหลัง)"
                className="w-full px-3.5 py-2 text-xs font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-700"
              />
            </div>
          </div>

          {error && (
            <p role="alert" className="text-xs font-medium text-red-700">
              {error}
            </p>
          )}
          {notice && (
            <p role="status" className="text-xs font-medium text-emerald-700">
              {notice}
            </p>
          )}

          {/* Generated Code.gs Preview */}
          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs font-semibold text-slate-700">
                ตัวอย่างไฟล์ Code.gs (แทนที่ค่าให้อัตโนมัติ พร้อม setupClientProperties, resetForNewClient และ doGet)
              </p>
              <span className="text-[11px] font-mono text-slate-400">
                {buildSafeCodeGsFilename(companyName || project.companyName)}
              </span>
            </div>
            <pre
              data-testid="setup-gen-code-preview"
              className="bg-slate-950 text-slate-100 rounded-lg p-4 text-[11px] leading-relaxed font-mono overflow-x-auto max-h-64 overflow-y-auto border border-slate-800"
            >
              <code>{generatedCode}</code>
            </pre>
          </div>
        </div>

        {/* Footer Actions */}
        <div className="px-6 py-4 bg-slate-50 border-t border-slate-200 flex flex-wrap items-center justify-end gap-2.5">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-xs font-semibold text-slate-600 hover:text-navy-900"
          >
            ปิด
          </button>
          <button
            type="button"
            data-testid="setup-gen-copy-btn"
            onClick={handleCopyAll}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-navy-900 bg-white border border-slate-300 rounded-lg hover:bg-slate-100 transition-colors"
          >
            {copied ? (
              <Check className="w-3.5 h-3.5 text-emerald-700" aria-hidden="true" />
            ) : (
              <Copy className="w-3.5 h-3.5" aria-hidden="true" />
            )}
            <span>{copied ? 'คัดลอกแล้ว' : 'คัดลอกโค้ดทั้งหมด'}</span>
          </button>
          <button
            type="button"
            data-testid="setup-gen-download-btn"
            onClick={handleDownloadFile}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-navy-900 rounded-lg hover:bg-navy-800 transition-colors"
          >
            <Download className="w-3.5 h-3.5" aria-hidden="true" />
            <span>ดาวน์โหลดไฟล์ Code.gs</span>
          </button>
        </div>
      </div>
    </div>
  );
}
