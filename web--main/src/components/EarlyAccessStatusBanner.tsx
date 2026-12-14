import { Sparkles } from 'lucide-react';
import { PortfolioLang } from '../data/portfolioI18n';
import { EditableText } from './EditableText';

interface EarlyAccessStatusBannerProps {
  lang: PortfolioLang;
}

export function EarlyAccessStatusBanner({
  lang,
}: EarlyAccessStatusBannerProps) {
  const isEn = lang === 'en';

  return (
    <div
      role="status"
      data-testid="early-access-status-banner"
      className="bg-navy-950 text-slate-100 border-b border-slate-800 no-print"
    >
      <div className="max-w-6xl mx-auto px-4 sm:px-6 py-2.5 flex flex-col sm:flex-row sm:items-center sm:justify-center gap-2 text-xs sm:text-[13px] leading-relaxed">
        <span className="inline-flex items-center gap-1.5 self-start sm:self-center px-2.5 py-0.5 rounded-full bg-amber-400/15 border border-amber-400/40 text-amber-300 font-semibold tracking-wide whitespace-nowrap shrink-0">
          <span
            className="w-1.5 h-1.5 rounded-full bg-amber-400 animate-pulse"
            aria-hidden="true"
          />
          <Sparkles className="w-3 h-3" aria-hidden="true" />
          <EditableText
            id={`banner.badge.${lang}`}
            defaultValue="Early Access (Beta)"
          />
        </span>
        <EditableText
          as="p"
          id={`banner.text.${lang}`}
          className="text-slate-100 font-medium"
          defaultValue={
            isEn
              ? 'Early Access (Beta) — We are continuously shipping new platform features. You can browse products, book services, and request quotations as usual.'
              : 'เวอร์ชันพัฒนา (Early Access) — ระบบกำลังอัปเดตฟีเจอร์ใหม่อย่างต่อเนื่อง ท่านสามารถเลือกดูสินค้า บริการ และขอใบเสนอราคาได้ตามปกติ'
          }
        />
      </div>
    </div>
  );
}
