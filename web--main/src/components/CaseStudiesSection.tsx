import { ChangeEvent, useState } from 'react';
import { Expand, Image as ImageIcon, Play, Upload } from 'lucide-react';
import {
  CaseCategory,
  CaseStudyItem,
  FILTER_OPTIONS,
} from '../data/portfolioData';
import {
  CASE_STUDIES_EN_CONTENT,
  FILTER_LABELS_EN,
  PortfolioLang,
} from '../data/portfolioI18n';
import {
  countCaseStudiesByCategory,
  filterCaseStudies,
  isSafeImageDataUrl,
} from '../utils/portfolioLogic';

interface CaseStudiesSectionProps {
  caseStudies: CaseStudyItem[];
  lang: PortfolioLang;
  isOwnerMode: boolean;
  onUpdateImage: (
    caseId: string,
    slot: 'main' | 'before' | 'after',
    dataUrl: string
  ) => void;
  onOpenLightbox: (src: string, caption: string) => void;
  onOpenAppDemo: () => void;
}

function CaseImageFrame({
  src,
  alt,
  caption,
  badgeText,
  aspectClass,
  isOwnerMode,
  onUpload,
  onZoom,
}: {
  src?: string;
  alt: string;
  caption?: string;
  badgeText?: string;
  aspectClass: string;
  isOwnerMode: boolean;
  onUpload: (dataUrl: string) => void;
  onZoom: () => void;
}) {
  const [failed, setFailed] = useState(false);

  const handleFileChange = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    if (!/^image\/(png|jpe?g|webp|gif)$/i.test(file.type)) return;
    if (file.size > 4 * 1024 * 1024) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string' && isSafeImageDataUrl(reader.result)) {
        setFailed(false);
        onUpload(reader.result);
      }
    };
    reader.readAsDataURL(file);
  };

  return (
    <div className="space-y-1.5">
      <div
        className={`relative group ${aspectClass} rounded-lg overflow-hidden bg-slate-100 border border-slate-200`}
      >
        {src && !failed ? (
          <>
            <img
              src={src}
              alt={alt}
              referrerPolicy="no-referrer"
              onError={() => setFailed(true)}
              className="w-full h-full object-cover object-[center_12%] transition-transform duration-200 group-hover:scale-[1.02]"
            />
            <button
              type="button"
              onClick={onZoom}
              aria-label={`ขยายภาพ: ${alt}`}
              className="absolute inset-0 flex items-end justify-end p-2.5 bg-gradient-to-t from-navy-950/50 via-transparent to-transparent opacity-0 group-hover:opacity-100 focus-visible:opacity-100 transition-opacity duration-150"
            >
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-navy-900/90 text-white text-xs font-medium">
                <Expand className="w-3.5 h-3.5" aria-hidden="true" />
                <span>ขยายดูภาพ</span>
              </span>
            </button>
          </>
        ) : (
          <div className="w-full h-full flex flex-col items-center justify-center p-4 text-center bg-slate-100 text-slate-500">
            <ImageIcon className="w-6 h-6 text-slate-400 mb-2" aria-hidden="true" />
            <span className="text-xs font-medium">{caption || 'พื้นที่ภาพหน้างานจริง'}</span>
          </div>
        )}

        {isOwnerMode && (
          <label className="absolute top-2 left-2 z-10 inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md bg-navy-900/90 hover:bg-navy-900 text-white text-xs font-medium cursor-pointer transition-colors no-print">
            <Upload className="w-3 h-3" aria-hidden="true" />
            <span>{badgeText ? `เปลี่ยนรูป ${badgeText}` : 'เปลี่ยนรูปหน้างาน'}</span>
            <input
              type="file"
              accept="image/png,image/jpeg,image/webp,image/gif"
              onChange={handleFileChange}
              className="sr-only"
            />
          </label>
        )}
      </div>

      {caption && (
        <p className="text-xs font-medium text-slate-500">{caption}</p>
      )}
    </div>
  );
}

export function CaseStudiesSection({
  caseStudies,
  lang,
  isOwnerMode,
  onUpdateImage,
  onOpenLightbox,
  onOpenAppDemo,
}: CaseStudiesSectionProps) {
  const [activeCategory, setActiveCategory] = useState<CaseCategory>('all');
  const filteredCases = filterCaseStudies(caseStudies, activeCategory);
  const counts = countCaseStudiesByCategory(caseStudies);
  const isEn = lang === 'en';

  return (
    <section id="case-studies" className="bg-white py-16 sm:py-20">
      <div className="max-w-6xl mx-auto px-4 sm:px-6">
        <div className="flex flex-col xl:flex-row xl:items-end justify-between gap-5 mb-10">
          <div className="max-w-lg">
            <p className="text-xs font-semibold text-blue-800 mb-2">
              Maintenance Case Studies · PM / CM / Renovation
            </p>
            <h2 className="font-display text-2xl sm:text-3xl font-bold text-navy-900 tracking-tight text-balance">
              {isEn ? 'On-Site Case Studies by System' : 'ผลงานหน้างานแยกตามระบบ'}
            </h2>
            <p className="mt-3 text-sm sm:text-base text-slate-600 leading-relaxed">
              {isEn
                ? 'Real troubleshooting workflows, hands-on execution, and measurable results across building MEP & IT systems.'
                : 'ตัวอย่างการวิเคราะห์ปัญหา การปฏิบัติงานจริง และผลลัพธ์ที่วัดได้ในแต่ละระบบประกอบอาคาร'}
            </p>
          </div>

          {/* Interactive Single-Row Segmented Filter Bar */}
          <div
            role="group"
            aria-label={isEn ? 'Filter case studies by system' : 'กรองผลงานตามระบบ'}
            className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg self-start xl:self-auto max-w-full overflow-x-auto"
          >
            {FILTER_OPTIONS.map((option) => {
              const isSelected = activeCategory === option.id;
              return (
                <button
                  key={option.id}
                  type="button"
                  aria-pressed={isSelected}
                  onClick={() => setActiveCategory(option.id)}
                  className={`px-3 py-2 text-xs font-medium rounded-md transition-colors duration-150 whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 ${
                    isSelected
                      ? 'bg-white text-navy-900 shadow-sm font-semibold'
                      : 'text-slate-600 hover:text-navy-900'
                  }`}
                >
                  <span>{isEn ? FILTER_LABELS_EN[option.id] : option.label}</span>
                  <span
                    className={`ml-1 font-mono text-[11px] tabular-nums ${
                      isSelected ? 'text-blue-800' : 'text-slate-400'
                    }`}
                  >
                    ({counts[option.id]})
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Filtered Case Study Cards */}
        <div
          data-testid="case-studies-grid"
          className="grid grid-cols-1 md:grid-cols-2 gap-6"
        >
          {filteredCases.map((item) => {
            const en = CASE_STUDIES_EN_CONTENT[item.id];
            const categoryLabel = isEn && en ? en.categoryLabel : item.categoryLabel;
            const workType = isEn && en ? en.workType : item.workType;
            const title = isEn && en ? en.title : item.title;
            const problem = isEn && en ? en.problem : item.problem;
            const solution = isEn && en ? en.solution : item.solution;
            const result = isEn && en ? en.result : item.result;

            return (
              <article
                key={item.id}
                data-testid={`case-card-${item.id}`}
                className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col justify-between"
              >
                <div>
                  {/* Media Showcase with unified visual height */}
                  <div className="mb-5">
                    {item.hasBeforeAfter ? (
                      <div className="grid grid-cols-2 gap-3">
                        <CaseImageFrame
                          src={item.beforeImageUrl}
                          alt={`Before: ${title}`}
                          caption={isEn ? 'Before' : 'ก่อนดำเนินงาน (Before)'}
                          badgeText="Before"
                          aspectClass="h-44 sm:h-52"
                          isOwnerMode={isOwnerMode}
                          onUpload={(url) => onUpdateImage(item.id, 'before', url)}
                          onZoom={() =>
                            item.beforeImageUrl &&
                            onOpenLightbox(
                              item.beforeImageUrl,
                              `${isEn ? 'Before' : 'ก่อนดำเนินงาน (Before)'} — ${title}`
                            )
                          }
                        />
                        <CaseImageFrame
                          src={item.afterImageUrl}
                          alt={`After: ${title}`}
                          caption={isEn ? 'After' : 'หลังดำเนินงาน (After)'}
                          badgeText="After"
                          aspectClass="h-44 sm:h-52"
                          isOwnerMode={isOwnerMode}
                          onUpload={(url) => onUpdateImage(item.id, 'after', url)}
                          onZoom={() =>
                            item.afterImageUrl &&
                            onOpenLightbox(
                              item.afterImageUrl,
                              `${isEn ? 'After' : 'หลังดำเนินงาน (After)'} — ${title}`
                            )
                          }
                        />
                      </div>
                    ) : (
                      <CaseImageFrame
                        src={item.imageUrl}
                        alt={item.imageAlt}
                        aspectClass="h-[198px] sm:h-[230px]"
                        isOwnerMode={isOwnerMode}
                        onUpload={(url) => onUpdateImage(item.id, 'main', url)}
                        onZoom={() =>
                          item.imageUrl && onOpenLightbox(item.imageUrl, title)
                        }
                      />
                    )}
                  </div>

                  {/* Quiet Unboxed Metadata */}
                  <div className="flex items-center gap-2 text-xs text-slate-500 mb-2">
                    <span className="font-semibold text-blue-800">{categoryLabel}</span>
                    <span aria-hidden="true">·</span>
                    <span>{workType}</span>
                  </div>

                  <h3 className="font-display text-lg font-semibold text-navy-900 leading-snug">
                    {title}
                  </h3>

                  {/* Structured Problem -> Solution -> Result */}
                  <dl className="mt-5 pt-4 border-t border-slate-100 space-y-3 text-sm">
                    <div>
                      <dt className="text-xs font-semibold text-slate-500">
                        {isEn ? 'Problem / Finding' : 'ปัญหา / สาเหตุ'}
                      </dt>
                      <dd className="mt-0.5 text-slate-700 leading-relaxed">{problem}</dd>
                    </div>
                    <div>
                      <dt className="text-xs font-semibold text-slate-500">
                        {isEn ? 'Action Taken' : 'วิธีแก้ไข'}
                      </dt>
                      <dd className="mt-0.5 text-slate-700 leading-relaxed">{solution}</dd>
                    </div>
                    <div>
                      <dt className="text-xs font-semibold text-blue-800">
                        {isEn ? 'Outcome' : 'ผลลัพธ์'}
                      </dt>
                      <dd className="mt-0.5 text-navy-900 font-medium leading-relaxed">
                        {result}
                      </dd>
                    </div>
                  </dl>
                </div>

                {item.id === 'case-it-staff-app' && (
                  <div className="mt-5 pt-4 border-t border-slate-100">
                    <button
                      type="button"
                      onClick={onOpenAppDemo}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-blue-800 rounded-lg hover:bg-blue-900 transition-colors"
                    >
                      <Play className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>
                        {isEn
                          ? 'Launch Interactive System Demo'
                          : 'ทดลองเล่นเดโมหน้าตาแอปแจ้งซ่อม'}
                      </span>
                    </button>
                  </div>
                )}
              </article>
            );
          })}
        </div>
      </div>
    </section>
  );
}
