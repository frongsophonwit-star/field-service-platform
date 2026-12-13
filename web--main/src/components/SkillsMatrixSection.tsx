import { ClipboardList, Download, Play } from 'lucide-react';
import { buildPmChecklistCsv } from '../data/portfolioData';
import { PortfolioLang } from '../data/portfolioI18n';
import { EditableText } from './EditableText';

interface SkillsMatrixSectionProps {
  lang: PortfolioLang;
  onOpenPmSample: () => void;
  onOpenAppDemo: () => void;
}

export function SkillsMatrixSection({
  lang,
  onOpenPmSample,
  onOpenAppDemo,
}: SkillsMatrixSectionProps) {
  const isEn = lang === 'en';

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
    <section id="skills" className="bg-white border-b border-slate-200 py-8 sm:py-10">
      <div className="max-w-6xl mx-auto px-4 sm:px-6">
        {/* Clean Document Proof & Interactive Demo Bar (Top of MEP Tab) */}
        <div
          data-testid="mep-pm-demo-card"
          className="bg-slate-50 border border-slate-200 rounded-xl p-5 sm:p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
        >
          <div>
            <EditableText
              as="p"
              id={`mep.pm.eyebrow.${lang}`}
              className="text-xs font-semibold text-blue-800"
              defaultValue={
                isEn
                  ? 'Live Work Proof · PM Documentation & Facility Web App'
                  : 'Preventive Maintenance & Facility IT · ตัวอย่างงานจริง'
              }
            />
            <EditableText
              as="h2"
              id={`mep.pm.title.${lang}`}
              className="font-display text-base sm:text-lg font-semibold text-navy-900 mt-0.5"
              defaultValue={
                isEn
                  ? 'Monthly PM Checklist Sample & Interactive Repair System Demo'
                  : 'ตัวอย่างใบตรวจเช็ก PM ประจำเดือน & ทดลองเล่นเดโมแอปแจ้งซ่อม'
              }
            />
            <EditableText
              as="p"
              id={`mep.pm.desc.${lang}`}
              multiline
              className="text-xs sm:text-sm text-slate-600 mt-1"
              defaultValue={
                isEn
                  ? 'Inspect standardized MDB/HVAC/Pump/Fire PM reports or test-drive the sandboxed building maintenance app.'
                  : 'ดูโครงสร้างรายงาน PM ที่จัดทำใช้งานจริง หรือคลิกทดลองเล่นหน้าตาแอปแจ้งซ่อม + คลังอะไหล่แบบปลอดภัย'
              }
            />
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={onOpenAppDemo}
              data-testid="open-facility-demo-btn"
              className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold text-white bg-blue-800 rounded-lg hover:bg-blue-900 transition-colors whitespace-nowrap cursor-pointer"
            >
              <Play className="w-3.5 h-3.5" aria-hidden="true" />
              <EditableText
                id={`mep.pm.btn.demo.${lang}`}
                defaultValue={
                  isEn ? 'Try Repair App Demo' : 'ทดลองเล่นเดโมแอปแจ้งซ่อม'
                }
              />
            </button>
            <button
              type="button"
              onClick={onOpenPmSample}
              className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold text-white bg-navy-900 rounded-lg hover:bg-navy-800 transition-colors whitespace-nowrap cursor-pointer"
            >
              <ClipboardList className="w-4 h-4" aria-hidden="true" />
              <EditableText
                id={`mep.pm.btn.checklist.${lang}`}
                defaultValue={
                  isEn ? 'View PM Checklist' : 'ดูตัวอย่างใบตรวจเช็ก PM'
                }
              />
            </button>
            <button
              type="button"
              onClick={handleDownloadCsv}
              className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold text-navy-900 bg-white border border-slate-300 rounded-lg hover:bg-slate-100 transition-colors whitespace-nowrap cursor-pointer"
            >
              <Download className="w-4 h-4 text-blue-800" aria-hidden="true" />
              <EditableText
                id={`mep.pm.btn.csv.${lang}`}
                defaultValue={
                  isEn ? 'Download Excel (.csv)' : 'ดาวน์โหลด Excel (.csv)'
                }
              />
            </button>
          </div>
        </div>
      </div>
    </section>
  );
}
