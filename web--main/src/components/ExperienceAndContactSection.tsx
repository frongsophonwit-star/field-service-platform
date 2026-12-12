import { useRef, useState } from 'react';
import { Check, Copy, FileText, Lock, Mail, MessageSquare, Phone, Unlock } from 'lucide-react';
import { ProfileData, WORK_EXPERIENCE } from '../data/portfolioData';
import { CONTACT_I18N, EXPERIENCE_EN_ITEMS, PortfolioLang } from '../data/portfolioI18n';
import { QrCodeSvg } from './QrCodeSvg';
import { PWAInstallButton, ShareAppButton } from './PWAControls';

interface ExperienceAndContactSectionProps {
  profile: ProfileData;
  lang: PortfolioLang;
  isOwnerMode: boolean;
  onOpenResume?: () => void;
  onOpenOwnerModal: () => void;
  onLockOwnerMode: () => void;
}

export function ExperienceAndContactSection({
  profile,
  lang,
  isOwnerMode,
  onOpenResume,
  onOpenOwnerModal,
  onLockOwnerMode,
}: ExperienceAndContactSectionProps) {
  const [copiedField, setCopiedField] = useState<'email' | 'line' | 'phone' | null>(null);
  const footerTapTimestampsRef = useRef<number[]>([]);
  const isEn = lang === 'en';
  const contactCopy = CONTACT_I18N[lang];
  const experienceItems = isEn ? EXPERIENCE_EN_ITEMS : WORK_EXPERIENCE;

  const handleFooterSecretTap = () => {
    if (isOwnerMode) return;
    const now = Date.now();
    const recentTaps = footerTapTimestampsRef.current.filter((ts) => now - ts <= 3000);
    recentTaps.push(now);
    if (recentTaps.length >= 5) {
      footerTapTimestampsRef.current = [];
      onOpenOwnerModal();
    } else {
      footerTapTimestampsRef.current = recentTaps;
    }
  };

  const handleCopy = async (text: string, field: 'email' | 'line' | 'phone') => {
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(text);
      } else {
        const tempInput = document.createElement('textarea');
        tempInput.value = text;
        tempInput.style.position = 'fixed';
        tempInput.style.opacity = '0';
        document.body.appendChild(tempInput);
        tempInput.select();
        document.execCommand('copy');
        document.body.removeChild(tempInput);
      }
      setCopiedField(field);
      window.setTimeout(() => {
        setCopiedField((current) => (current === field ? null : current));
      }, 2500);
    } catch {
      setCopiedField(field);
      window.setTimeout(() => {
        setCopiedField((current) => (current === field ? null : current));
      }, 2500);
    }
  };

  return (
    <>
      {/* Section 5: Work Experience */}
      <section
        id="experience"
        className="bg-slate-50 border-t border-slate-200 py-16 sm:py-20"
      >
        <div className="max-w-6xl mx-auto px-4 sm:px-6">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-10">
            <div className="max-w-2xl">
              <p className="text-xs font-semibold text-blue-800 mb-2">Work Experience</p>
              <h2 className="font-display text-2xl sm:text-3xl font-bold text-navy-900 tracking-tight">
                {isEn ? 'Work Experience' : 'ประสบการณ์ทำงาน'}
              </h2>
            </div>

            {onOpenResume && (
              <button
                type="button"
                data-testid="experience-download-resume-btn"
                onClick={onOpenResume}
                className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs sm:text-sm font-semibold text-navy-900 bg-white border border-slate-300 rounded-lg hover:bg-slate-100 transition-colors duration-150 whitespace-nowrap shrink-0 self-start sm:self-end focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700"
              >
                <FileText className="w-4 h-4 text-blue-800" aria-hidden="true" />
                <span>{contactCopy.resumeLabel}</span>
              </button>
            )}
          </div>

          <div className="space-y-6">
            {experienceItems.map((exp) => (
              <article
                key={exp.id}
                className="bg-white border border-slate-200 rounded-xl p-6 sm:p-8"
              >
                <div className="flex flex-col md:flex-row md:items-baseline justify-between gap-3 pb-5 mb-5 border-b border-slate-100">
                  <div>
                    <p className="font-mono text-sm font-semibold text-blue-800 tabular-nums">
                      {exp.period}
                    </p>
                    <h3 className="font-display text-xl font-semibold text-navy-900 mt-1">
                      {exp.role}
                    </h3>
                  </div>

                  <div className="md:text-right">
                    <p className="font-display text-base font-semibold text-navy-900">
                      {exp.organization}
                    </p>
                    <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
                      {exp.buildingTypes}
                    </p>
                  </div>
                </div>

                <div>
                  <p className="text-xs font-semibold text-slate-500 mb-3">
                    {isEn ? 'Key Responsibilities' : 'หน้าที่รับผิดชอบหลัก'}
                  </p>
                  <ul className="space-y-2.5 text-sm sm:text-base text-slate-700">
                    {exp.responsibilities.map((item) => (
                      <li key={item} className="flex items-start gap-3 leading-relaxed">
                        <span
                          className="text-blue-800 font-semibold select-none"
                          aria-hidden="true"
                        >
                          —
                        </span>
                        <span>{item}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              </article>
            ))}
          </div>
        </div>
      </section>

      {/* Section 6: Contact */}
      <section id="contact" className="bg-navy-900 text-white py-16 sm:py-20">
        <div className="max-w-6xl mx-auto px-4 sm:px-6">
          <div className="max-w-2xl mb-10">
            <p className="text-xs font-semibold text-blue-300 mb-2">Contact</p>
            <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight">
              {contactCopy.sectionHeading}
            </h2>
            <p className="mt-3 text-sm sm:text-base text-slate-300 leading-relaxed">
              {contactCopy.sectionSubtitle}
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {/* Phone Card */}
            <div className="bg-navy-800 border border-white/10 rounded-xl p-6 flex flex-col justify-between">
              <div>
                <p className="text-xs font-medium text-slate-300">เบอร์โทรศัพท์</p>
                <a
                  href={profile.phoneHref}
                  className="mt-2.5 block font-mono text-xl sm:text-2xl font-semibold text-white tabular-nums hover:text-blue-200 transition-colors"
                >
                  {profile.phoneDisplay}
                </a>
                <p className="mt-1.5 text-xs text-slate-300">
                  {contactCopy.phoneHint}
                </p>
              </div>

              <div className="mt-6 flex flex-wrap items-center gap-2.5">
                <a
                  href={profile.phoneHref}
                  className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-semibold text-navy-900 bg-white rounded-lg hover:bg-slate-100 transition-colors whitespace-nowrap"
                >
                  <Phone className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>โทรออกทันที</span>
                </a>
                <button
                  type="button"
                  onClick={() => handleCopy(profile.phoneDisplay, 'phone')}
                  className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 text-xs font-medium text-slate-200 border border-white/20 rounded-lg hover:bg-white/10 transition-colors whitespace-nowrap"
                >
                  {copiedField === 'phone' ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-blue-300" aria-hidden="true" />
                      <span>คัดลอกแล้ว</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>คัดลอกเบอร์</span>
                    </>
                  )}
                </button>
              </div>
            </div>

            {/* Line Card */}
            <div className="bg-navy-800 border border-white/10 rounded-xl p-6 flex flex-col justify-between">
              <div>
                <p className="text-xs font-medium text-slate-300">Line ID</p>
                <p className="mt-2.5 font-mono text-xl sm:text-2xl font-semibold text-white">
                  {profile.lineId}
                </p>
                <p className="mt-1.5 text-xs text-slate-300">
                  {contactCopy.lineHint}
                </p>
              </div>

              <div className="mt-6 flex flex-wrap items-center gap-2.5">
                <a
                  href={`https://line.me/ti/p/~${encodeURIComponent(profile.lineId)}`}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-semibold text-navy-900 bg-white rounded-lg hover:bg-slate-100 transition-colors whitespace-nowrap"
                >
                  <MessageSquare className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>แอด Line</span>
                </a>
                <button
                  type="button"
                  onClick={() => handleCopy(profile.lineId, 'line')}
                  className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 text-xs font-medium text-slate-200 border border-white/20 rounded-lg hover:bg-white/10 transition-colors whitespace-nowrap"
                >
                  {copiedField === 'line' ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-blue-300" aria-hidden="true" />
                      <span>คัดลอกแล้ว</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>คัดลอก ID</span>
                    </>
                  )}
                </button>
              </div>
            </div>

            {/* Email Card */}
            <div className="bg-navy-800 border border-white/10 rounded-xl p-6 flex flex-col justify-between">
              <div>
                <p className="text-xs font-medium text-slate-300">อีเมล</p>
                <a
                  href={`mailto:${profile.email}`}
                  className="mt-2.5 block font-mono text-base sm:text-lg font-semibold text-white break-all hover:text-blue-200 transition-colors"
                >
                  {profile.email}
                </a>
                <p className="mt-1.5 text-xs text-slate-300">
                  {contactCopy.emailHint}
                </p>
              </div>

              <div className="mt-6 flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => handleCopy(profile.email, 'email')}
                  className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-semibold text-navy-900 bg-white rounded-lg hover:bg-slate-100 transition-colors whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-300"
                >
                  {copiedField === 'email' ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-blue-700" aria-hidden="true" />
                      <span>คัดลอกแล้ว</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>คัดลอกอีเมล</span>
                    </>
                  )}
                </button>
                <a
                  href={`mailto:${profile.email}`}
                  className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 text-xs font-medium text-slate-200 border border-white/20 rounded-lg hover:bg-white/10 transition-colors whitespace-nowrap"
                >
                  <Mail className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>ส่งอีเมล</span>
                </a>
              </div>
            </div>
          </div>

          {/* Scannable QR Codes Strip for HR & Building Managers */}
          <div
            data-testid="contact-qr-strip"
            className="mt-8 bg-navy-800/80 border border-white/10 rounded-xl p-5 sm:p-6 flex flex-col md:flex-row md:items-center justify-between gap-6"
          >
            <div className="max-w-lg">
              <p className="text-xs font-semibold text-blue-300">
                {isEn ? 'Quick Scan · Instant Mobile Contact' : 'Quick Scan · QR Code ติดต่อสะดวก'}
              </p>
              <h3 className="font-display text-base sm:text-lg font-semibold text-white mt-1">
                {contactCopy.qrHeading}
              </h3>
              <p className="text-xs sm:text-sm text-slate-300 mt-1.5 leading-relaxed">
                {contactCopy.qrDescription}
              </p>
              <div className="mt-4 flex flex-wrap items-center gap-2.5">
                <PWAInstallButton
                  variant="dark"
                  lang={lang}
                  label={isEn ? 'Install App on Mobile' : 'ติดตั้งแอปลงมือถือ'}
                />
                <ShareAppButton variant="dark" lang={lang} />
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-4 shrink-0">
              <div className="flex items-center gap-3.5 bg-navy-900/80 border border-white/10 rounded-lg p-3">
                <div className="bg-white p-1.5 rounded-md shrink-0">
                  <QrCodeSvg
                    value={`https://line.me/ti/p/~${encodeURIComponent(profile.lineId)}`}
                    size={76}
                    label={`QR Code แอด Line ${profile.lineId}`}
                  />
                </div>
                <div className="text-xs space-y-0.5 pr-1">
                  <p className="font-semibold text-white">แอด Line ทันที</p>
                  <p className="font-mono text-blue-200">{profile.lineId}</p>
                  <p className="text-slate-400">สแกนด้วยกล้องมือถือ</p>
                </div>
              </div>

              <div className="flex items-center gap-3.5 bg-navy-900/80 border border-white/10 rounded-lg p-3">
                <div className="bg-white p-1.5 rounded-md shrink-0">
                  <QrCodeSvg
                    value={
                      typeof window !== 'undefined' && window.location.origin.startsWith('http')
                        ? window.location.href.split('#')[0]
                        : `mailto:${profile.email}`
                    }
                    size={76}
                    label="QR Code เปิดหน้า Portfolio ออนไลน์"
                  />
                </div>
                <div className="text-xs space-y-0.5 pr-1">
                  <p className="font-semibold text-white">เปิดหน้า Portfolio</p>
                  <p className="font-mono text-blue-200">{profile.phoneDisplay}</p>
                  <p className="text-slate-400">ดูผลงานครบทุกระบบ</p>
                </div>
              </div>
            </div>
          </div>

          {/* Accessible Live Notification for Copy Action */}
          <div aria-live="polite" className="mt-5 min-h-[24px]">
            {copiedField && (
              <p className="text-sm font-medium text-blue-200">
                คัดลอกแล้ว —{' '}
                {copiedField === 'email'
                  ? profile.email
                  : copiedField === 'line'
                    ? `Line ID: ${profile.lineId}`
                    : profile.phoneDisplay}
              </p>
            )}
          </div>
        </div>
      </section>

      {/* Quiet Footer with Discreet Owner Workspace Entry */}
      <footer className="bg-navy-950 text-slate-400 border-t border-white/10 pt-5 pb-24 lg:pb-5 no-print">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs">
          <p className="text-slate-400" onClick={handleFooterSecretTap}>
            © 2569 {profile.fullName} · Multi-Skilled Building Maintenance Technician
          </p>

          {isOwnerMode && (
            <button
              type="button"
              data-testid="footer-owner-entry"
              onClick={onLockOwnerMode}
              className="inline-flex items-center gap-1 text-[11px] text-slate-400 hover:text-slate-200 transition-colors py-1 px-1.5 rounded focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-400"
            >
              <Unlock className="w-3 h-3 text-blue-300" aria-hidden="true" />
              <span>ออกจากระบบเจ้าของ</span>
            </button>
          )}
        </div>
      </footer>
    </>
  );
}
