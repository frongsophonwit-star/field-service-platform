import { ClipboardList, Download, Play, Wrench } from 'lucide-react';
import {
  buildPmChecklistCsv,
  SKILL_SYSTEMS,
  TOOLS_AND_INSTRUMENTS,
} from '../data/portfolioData';
import { PortfolioLang, SKILLS_EN_CONTENT } from '../data/portfolioI18n';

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
    <section id="skills" className="bg-white py-16 sm:py-20">
      <div className="max-w-6xl mx-auto px-4 sm:px-6">
        <div className="max-w-2xl mb-12">
          <p className="text-xs font-semibold text-blue-800 mb-2">
            Multi-Skilled Matrix · MEP &amp; Civil
          </p>
          <h2 className="font-display text-2xl sm:text-3xl font-bold text-navy-900 tracking-tight text-balance">
            {isEn ? '5 Core Building Maintenance Systems' : 'ทักษะทางช่าง 5 ระบบหลัก'}
          </h2>
          <p className="mt-3 text-sm sm:text-base text-slate-600 leading-relaxed">
            {isEn
              ? 'Consulting, on-site troubleshooting (CM), and Preventive Maintenance (PM) planning across all 5 core building engineering disciplines plus internal Facility IT.'
              : 'รับปรึกษา แก้ไขปัญหาหน้างาน และวางแผนบำรุงรักษา (PM) ครอบคลุม 5 ระบบหลักของอาคาร (ไฟฟ้า แอร์ ประปา สื่อสาร/ดับเพลิง และงานโครงสร้าง/PM) พร้อมเครื่องมือตรวจวัดมาตรฐาน'}
          </p>
        </div>

        {/* Balanced 5-card architectural grid: 3 cards on top row (2 cols each), 2 cards on bottom row (3 cols each) */}
        <div className="grid grid-cols-1 lg:grid-cols-6 gap-6">
          {SKILL_SYSTEMS.map((skill, idx) => {
            const en = SKILLS_EN_CONTENT[skill.id];
            const title = isEn && en ? en.title : skill.titleTh;
            const levelLabel = isEn && en ? en.levelLabel : skill.levelLabel;
            const summary = isEn && en ? en.summary : skill.summary;
            const tasks = isEn && en ? en.tasks : skill.tasks;

            return (
              <article
                key={skill.id}
                className={`bg-white border border-slate-200 rounded-xl p-6 flex flex-col justify-between transition-colors duration-150 hover:border-slate-300 ${
                  idx < 3 ? 'lg:col-span-2' : 'lg:col-span-3'
                }`}
              >
                <div>
                  <div className="flex items-baseline justify-between gap-4 pb-3 mb-4 border-b border-slate-100">
                    <span className="font-mono text-xs font-semibold text-slate-400 tabular-nums">
                      {skill.index}
                    </span>
                    <span
                      className={`text-xs font-semibold text-right ${
                        skill.isPrimary ? 'text-blue-800' : 'text-slate-600'
                      }`}
                    >
                      {levelLabel}
                    </span>
                  </div>

                  <h3 className="font-display text-lg font-semibold text-navy-900 leading-snug">
                    {title}
                  </h3>
                  <p className="font-mono text-xs text-slate-500 mt-1">{skill.titleEn}</p>

                  <p className="mt-3.5 text-sm text-slate-600 leading-relaxed">
                    {summary}
                  </p>
                </div>

                <ul className="mt-5 pt-4 border-t border-slate-100 space-y-2 text-sm text-slate-700">
                  {tasks.map((task) => (
                    <li key={task} className="flex items-start gap-2.5 leading-relaxed">
                      <span
                        className="text-blue-800 font-semibold select-none"
                        aria-hidden="true"
                      >
                        —
                      </span>
                      <span>{task}</span>
                    </li>
                  ))}
                </ul>
              </article>
            );
          })}
        </div>

        {/* Tools & Diagnostic Instruments Showcase */}
        <div
          data-testid="tools-instruments-showcase"
          className="mt-10 bg-white border border-slate-200 rounded-xl p-6 sm:p-8"
        >
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 pb-5 mb-6 border-b border-slate-100">
            <div className="flex items-start gap-3">
              <Wrench
                className="w-5 h-5 text-blue-800 mt-0.5 shrink-0"
                aria-hidden="true"
              />
              <div>
                <p className="text-xs font-semibold text-blue-800">
                  Field Instruments &amp; Software Proficiency
                </p>
                <h3 className="font-display text-lg font-semibold text-navy-900 mt-0.5">
                  {isEn
                    ? 'Diagnostic Instruments & Technical Tools'
                    : 'คลังเครื่องมือวัดและซอฟต์แวร์ที่ใช้งานจริงหน้างาน'}
                </h3>
              </div>
            </div>
            <p className="text-xs text-slate-500">
              {isEn
                ? 'Ready for immediate on-site operation'
                : 'พร้อมปฏิบัติงานจริงทันทีโดยไม่ต้องสอนพื้นฐานใหม่'}
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6 md:gap-0 md:divide-x md:divide-slate-200">
            {TOOLS_AND_INSTRUMENTS.map((group, gIdx) => (
              <div
                key={group.id}
                className={
                  gIdx === 0
                    ? 'md:pr-6'
                    : gIdx === 1
                      ? 'md:px-6'
                      : 'md:pl-6'
                }
              >
                <p className="text-xs font-semibold text-navy-900 mb-3">
                  {isEn ? group.titleEn : group.titleTh}
                </p>
                <ul className="space-y-3 text-xs">
                  {group.items.map((tool) => (
                    <li key={tool.name}>
                      <p className="font-mono font-semibold text-blue-800">
                        {tool.name}
                      </p>
                      <p className="text-slate-600 mt-0.5 leading-relaxed">
                        {isEn ? tool.detailEn : tool.detailTh}
                      </p>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </div>

        {/* Clean Document Proof & Interactive Demo Bar */}
        <div className="mt-6 bg-slate-50 border border-slate-200 rounded-xl p-5 sm:p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <p className="text-xs font-semibold text-blue-800">
              {isEn
                ? 'Live Work Proof · PM Documentation & Facility Web App'
                : 'Preventive Maintenance & Facility IT · ตัวอย่างงานจริง'}
            </p>
            <h3 className="font-display text-base sm:text-lg font-semibold text-navy-900 mt-0.5">
              {isEn
                ? 'Monthly PM Checklist Sample & Interactive Repair System Demo'
                : 'ตัวอย่างใบตรวจเช็ก PM ประจำเดือน & ทดลองเล่นเดโมแอปแจ้งซ่อม'}
            </h3>
            <p className="text-xs sm:text-sm text-slate-600 mt-1">
              {isEn
                ? 'Inspect standardized MDB/HVAC/Pump/Fire PM reports or test-drive the sandboxed building maintenance app.'
                : 'ดูโครงสร้างรายงาน PM ที่จัดทำใช้งานจริง หรือคลิกทดลองเล่นหน้าตาแอปแจ้งซ่อม + คลังอะไหล่แบบปลอดภัย'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={onOpenAppDemo}
              data-testid="open-facility-demo-btn"
              className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold text-white bg-blue-800 rounded-lg hover:bg-blue-900 transition-colors whitespace-nowrap"
            >
              <Play className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{isEn ? 'Try Repair App Demo' : 'ทดลองเล่นเดโมแอปแจ้งซ่อม'}</span>
            </button>
            <button
              type="button"
              onClick={onOpenPmSample}
              className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold text-white bg-navy-900 rounded-lg hover:bg-navy-800 transition-colors whitespace-nowrap"
            >
              <ClipboardList className="w-4 h-4" aria-hidden="true" />
              <span>{isEn ? 'View PM Checklist' : 'ดูตัวอย่างใบตรวจเช็ก PM'}</span>
            </button>
            <button
              type="button"
              onClick={handleDownloadCsv}
              className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold text-navy-900 bg-white border border-slate-300 rounded-lg hover:bg-slate-100 transition-colors whitespace-nowrap"
            >
              <Download className="w-4 h-4 text-blue-800" aria-hidden="true" />
              <span>{isEn ? 'Download Excel (.csv)' : 'ดาวน์โหลด Excel (.csv)'}</span>
            </button>
          </div>
        </div>
      </div>
    </section>
  );
}
