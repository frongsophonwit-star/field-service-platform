import React, { useEffect, useMemo, useState } from 'react';
import {
  Copy,
  ExternalLink,
  Settings2,
  Wrench,
  AlertCircle,
  Check,
  ArrowUpRight,
  Cpu,
} from 'lucide-react';
import {
  buildSpecialToolLaunchUrl,
  extractObd2CodesFromText,
} from '../utils/visionHubDefaults';
import type {
  DisciplineBlockConfig,
  TriageDisciplineCode,
} from '../types/engineering';

export type InternalToolTarget =
  | 'calculator'
  | 'shop'
  | 'maintenance-reports'
  | 'diagram-generator';

interface SpecialToolSlotCardProps {
  disciplineCode: TriageDisciplineCode;
  branchConfig: DisciplineBlockConfig;
  ocrTokens?: string[];
  symptomText?: string;
  aiSummaryText?: string;
  isAdmin?: boolean;
  onOpenInternalTool?: (target: InternalToolTarget, query?: string) => void;
  onOpenAdminBlocks?: () => void;
  onNotify?: (msg: string, type?: 'success' | 'error') => void;
}

export function SpecialToolSlotCard({
  disciplineCode,
  branchConfig,
  ocrTokens = [],
  symptomText = '',
  aiSummaryText = '',
  isAdmin = false,
  onOpenInternalTool,
  onOpenAdminBlocks,
  onNotify,
}: SpecialToolSlotCardProps) {
  const tool = branchConfig.specialTool;

  const detectedObdCodes = useMemo(
    () => extractObd2CodesFromText([...ocrTokens, symptomText, aiSummaryText]),
    [ocrTokens, symptomText, aiSummaryText]
  );

  const suggestedInitialCode = useMemo(() => {
    if (disciplineCode === 'EV_AUTO' && detectedObdCodes.length > 0) {
      return detectedObdCodes.join(',');
    }
    if (ocrTokens.length > 0) {
      return ocrTokens[0];
    }
    return '';
  }, [disciplineCode, detectedObdCodes, ocrTokens]);

  const [codeInput, setCodeInput] = useState(suggestedInitialCode);
  const [symptomInput, setSymptomInput] = useState(symptomText);
  const [copiedUrl, setCopiedUrl] = useState(false);

  useEffect(() => {
    setCodeInput(suggestedInitialCode);
  }, [suggestedInitialCode, disciplineCode]);

  useEffect(() => {
    setSymptomInput(symptomText);
  }, [symptomText]);

  if (!tool.enabled) {
    return null;
  }

  const launch = buildSpecialToolLaunchUrl(tool, {
    code: codeInput,
    symptom: symptomInput,
    context: aiSummaryText,
    discipline: disciplineCode,
  });

  const handleCopyLink = async () => {
    if (!launch.url) return;
    try {
      await navigator.clipboard.writeText(launch.url);
      setCopiedUrl(true);
      onNotify?.('คัดลอกลิงก์พร้อมพารามิเตอร์เรียบร้อยแล้ว', 'success');
      setTimeout(() => setCopiedUrl(false), 2000);
    } catch {
      onNotify?.('ไม่สามารถคัดลอกลิงก์อัตโนมัติได้ กรุณาแตะปุ่มเปิดเว็บแอปโดยตรง', 'error');
    }
  };

  const isEvObd = disciplineCode === 'EV_AUTO';

  return (
    <div className="rounded-xl border border-slate-200 bg-slate-50/90 p-4 space-y-3">
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="inline-flex items-center gap-1 text-[11px] font-mono uppercase tracking-wide text-sky-800 font-semibold">
              {isEvObd ? <Cpu className="w-3.5 h-3.5" /> : <Wrench className="w-3.5 h-3.5" />}
              Special Tool Slot · {disciplineCode}
            </span>
            <span className="text-[11px] text-slate-500">· ตั้งค่าโดยแอดมิน</span>
          </div>
          <h3 className="text-sm font-semibold text-slate-900">{tool.slotTitle}</h3>
          <p className="text-xs text-slate-600 leading-relaxed">{tool.slotDescription}</p>
        </div>

        {isAdmin && onOpenAdminBlocks && (
          <button
            type="button"
            onClick={onOpenAdminBlocks}
            className="min-h-[38px] inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-[11px] font-medium border border-slate-300 bg-white hover:bg-slate-100 text-slate-800 rounded-lg shrink-0"
          >
            <Settings2 className="w-3.5 h-3.5" />
            ตั้งค่า URL / บล็อคนี้
          </button>
        )}
      </div>

      {/* Quick Parameter Inputs for External Tool (e.g. Motorcycle OBD2 Scanner) or Internal Shop/Calculator */}
      {(launch.kind === 'external' || isEvObd || launch.internalTarget === 'shop') && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
          <div>
            <label className="block text-[11px] font-medium text-slate-700 mb-1">
              {isEvObd
                ? `รหัสโค้ด OBD2 / DTC (${tool.queryParamCode || 'dtc'})`
                : `รหัสอุปกรณ์ / คำค้นจาก OCR (${tool.queryParamCode || 'code'})`}
            </label>
            <input
              type="text"
              value={codeInput}
              onChange={(e) => setCodeInput(e.target.value)}
              placeholder={isEvObd ? 'เช่น P0105, P0351 หรือรหัสจากหน้าจอ' : 'เช่น รหัสเบรกเกอร์ / IC / รุ่นอะไหล่'}
              className="w-full min-h-[40px] px-3 py-1.5 text-xs font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-600"
            />
            {isEvObd && detectedObdCodes.length > 0 && (
              <p className="mt-1 text-[11px] text-emerald-700">
                พบโค้ด OBD2 จากภาพ/ข้อความ: {detectedObdCodes.join(', ')}
              </p>
            )}
          </div>
          <div>
            <label className="block text-[11px] font-medium text-slate-700 mb-1">
              อาการ / บริบทที่ส่งต่อ ({tool.queryParamSymptom || 'symptom'})
            </label>
            <input
              type="text"
              value={symptomInput}
              onChange={(e) => setSymptomInput(e.target.value)}
              placeholder="เช่น ไฟเครื่องโชว์ สตาร์ทติดยาก รอบเดินเบาไม่นิ่ง"
              className="w-full min-h-[40px] px-3 py-1.5 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-600"
            />
          </div>
        </div>
      )}

      {/* Action Row */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 pt-1">
        <p className="text-[11px] text-slate-500 leading-relaxed">{tool.statusNote}</p>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {launch.kind === 'external' && launch.url && (
            <>
              <button
                type="button"
                onClick={() => void handleCopyLink()}
                className="min-h-[44px] inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium border border-slate-300 bg-white hover:bg-slate-100 text-slate-800 rounded-lg"
              >
                {copiedUrl ? <Check className="w-3.5 h-3.5 text-emerald-700" /> : <Copy className="w-3.5 h-3.5" />}
                {copiedUrl ? 'คัดลอกแล้ว' : 'คัดลอกลิงก์'}
              </button>
              <a
                href={launch.url}
                target="_blank"
                rel="noopener noreferrer"
                className="min-h-[44px] inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-semibold bg-slate-900 hover:bg-slate-800 text-white rounded-lg"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                {tool.buttonLabel}
              </a>
            </>
          )}

          {launch.kind === 'internal' && launch.internalTarget && onOpenInternalTool && (
            <button
              type="button"
              onClick={() => onOpenInternalTool(launch.internalTarget!, codeInput || symptomInput)}
              className="min-h-[44px] inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-semibold bg-slate-900 hover:bg-slate-800 text-white rounded-lg"
            >
              <ArrowUpRight className="w-3.5 h-3.5" />
              {tool.buttonLabel}
            </button>
          )}

          {(launch.kind === 'unconfigured' || launch.kind === 'invalid') && (
            <div className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-900">
              <AlertCircle className="w-3.5 h-3.5 text-amber-700 shrink-0" />
              <span>{launch.reason}</span>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
