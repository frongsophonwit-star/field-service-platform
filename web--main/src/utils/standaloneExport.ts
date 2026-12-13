import QRCode from 'qrcode';
import {
  CaseStudyItem,
  CertificationItem,
  ProfileData,
  SKILL_SYSTEMS,
  TOOLS_AND_INSTRUMENTS,
  WORK_EXPERIENCE,
} from '../data/portfolioData';
import { isSafeImageDataUrl, isSafePdfDataUrl } from './portfolioLogic';
import { DEFAULT_HTTP_TIMEOUT_MS, fetchWithTimeout } from './safeHttp';

function escapeHtml(text: string): string {
  return text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function sanitizeSafeImageDataUrl(url?: string): string | null {
  if (!isSafeImageDataUrl(url)) return null;
  return url!.trim().replace(/\s+/g, '');
}

function sanitizeSafePdfDataUrl(url?: string): string | null {
  if (!isSafePdfDataUrl(url)) return null;
  return url!.trim().replace(/\s+/g, '');
}

function sanitizeTelHref(href?: string): string {
  if (!href) return 'tel:';
  const cleaned = href.trim();
  return /^tel:[+\d-]+$/.test(cleaned) ? cleaned : 'tel:';
}

function buildStandaloneQrSvg(
  value: string,
  size = 92,
  label = 'QR Code'
): string {
  const qr = QRCode.create(value || 'https://line.me', {
    errorCorrectionLevel: 'M',
  });
  const count = qr.modules.size;
  const margin = 2;
  const viewSize = count + margin * 2;
  let rects = '';
  for (let row = 0; row < count; row++) {
    for (let col = 0; col < count; col++) {
      if (qr.modules.get(row, col)) {
        rects += `<rect x="${col + margin}" y="${row + margin}" width="1" height="1" fill="#0B1F3A"/>`;
      }
    }
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${viewSize} ${viewSize}" role="img" aria-label="${escapeHtml(label)}" shape-rendering="crispEdges"><rect width="${viewSize}" height="${viewSize}" fill="#FFFFFF"/>${rects}</svg>`;
}

/**
 * Generates a completely self-contained, read-only single HTML file
 * (HTML + Tailwind CSS CDN + safe vanilla JS for case-study filter, photo lightbox, and offline-safe copy)
 * with ONLY public portfolio data and strictly validated embedded images/PDFs.
 * Zero Owner Mode controls, PINs, PromptPay settings, or SaaS keys are ever included.
 */
export function generateStandaloneHtml(
  profile: ProfileData,
  certifications: CertificationItem[],
  caseStudies: CaseStudyItem[]
): string {
  const safePhoneHref = sanitizeTelHref(profile.phoneHref);
  const safeResumePdf = sanitizeSafePdfDataUrl(profile.customResumeDataUrl);
  const safeHeroImg = sanitizeSafeImageDataUrl(profile.heroImageUrl);

  const skillsHtml = SKILL_SYSTEMS.map(
    (skill, idx) => `
      <article class="bg-white border border-slate-200 rounded-xl p-6 flex flex-col justify-between ${
        idx < 3 ? 'lg:col-span-2' : 'lg:col-span-3'
      }">
        <div>
          <div class="flex items-baseline justify-between gap-4 border-b border-slate-100 pb-3 mb-4">
            <span class="font-mono text-xs font-semibold text-slate-400">${escapeHtml(skill.index)}</span>
            <span class="text-xs font-semibold ${
              skill.isPrimary ? 'text-blue-700' : 'text-slate-600'
            }">${escapeHtml(skill.levelLabel)}</span>
          </div>
          <h3 class="text-lg font-semibold text-slate-900">${escapeHtml(skill.titleTh)}</h3>
          <p class="text-xs font-mono text-slate-500 mt-0.5 mb-3">${escapeHtml(skill.titleEn)}</p>
          <p class="text-sm text-slate-600 leading-relaxed mb-4">${escapeHtml(skill.summary)}</p>
        </div>
        <ul class="space-y-2 border-t border-slate-100 pt-4 text-sm text-slate-700">
          ${skill.tasks
            .map(
              (task) =>
                `<li class="flex gap-2.5"><span class="text-blue-700 font-semibold">—</span><span>${escapeHtml(task)}</span></li>`
            )
            .join('')}
        </ul>
      </article>`
  ).join('\n');

  const toolsHtml = TOOLS_AND_INSTRUMENTS.map(
    (group) => `
      <div class="space-y-3 md:px-6 first:md:pl-0 last:md:pr-0">
        <p class="text-xs font-semibold text-slate-900">${escapeHtml(group.titleTh)}</p>
        <ul class="space-y-2.5">
          ${group.items
            .map(
              (item) => `
            <li class="text-xs">
              <p class="font-mono font-semibold text-blue-800">${escapeHtml(item.name)}</p>
              <p class="text-slate-600 mt-0.5 leading-relaxed">${escapeHtml(item.detailTh)}</p>
            </li>`
            )
            .join('')}
        </ul>
      </div>`
  ).join('\n');

  const certsHtml = certifications
    .map((cert, idx) => {
      const safeCertImg = sanitizeSafeImageDataUrl(cert.imageUrl);
      return `
      <div class="py-5 flex flex-col md:flex-row md:items-center justify-between gap-3 border-b border-slate-200 last:border-b-0">
        <div class="space-y-1">
          <div class="flex flex-wrap items-center gap-2 text-xs text-slate-500">
            <span class="font-mono text-slate-400">${String(idx + 1).padStart(2, '0')}</span>
            <span aria-hidden="true">·</span>
            <span class="font-medium text-blue-800">${escapeHtml(cert.category)}</span>
            <span aria-hidden="true">·</span>
            <span>พ.ศ. ${escapeHtml(cert.year)}</span>
          </div>
          <h3 class="text-base font-semibold text-slate-900">${escapeHtml(cert.title)}</h3>
          <p class="text-sm text-slate-600">${escapeHtml(cert.issuer)}${
            cert.credentialCode ? ` — ${escapeHtml(cert.credentialCode)}` : ''
          }</p>
        </div>
        ${
          safeCertImg
            ? `<button type="button" data-zoom-src="${escapeHtml(safeCertImg)}" data-zoom-caption="${escapeHtml(cert.title)}" class="zoom-trigger no-print inline-flex items-center px-3.5 py-2 text-xs font-semibold text-[#0B1F3A] bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap shrink-0">ดูเอกสารแนบ</button>`
            : ''
        }
      </div>`;
    })
    .join('\n');

  const casesHtml = caseStudies
    .map((item) => {
      const safeBeforeImg = sanitizeSafeImageDataUrl(item.beforeImageUrl);
      const safeAfterImg = sanitizeSafeImageDataUrl(item.afterImageUrl);
      const safeMainImg = sanitizeSafeImageDataUrl(item.imageUrl);

      const mediaHtml = item.hasBeforeAfter
        ? `<div class="grid grid-cols-2 gap-2 mb-5">
            <figure class="space-y-1.5">
              <div class="aspect-[4/3] rounded-lg overflow-hidden bg-slate-100 border border-slate-200">
                ${
                  safeBeforeImg
                    ? `<button type="button" data-zoom-src="${escapeHtml(safeBeforeImg)}" data-zoom-caption="ก่อนดำเนินงาน: ${escapeHtml(item.title)}" class="zoom-trigger block w-full h-full cursor-zoom-in"><img src="${escapeHtml(safeBeforeImg)}" alt="ก่อนดำเนินงาน: ${escapeHtml(item.title)}" class="w-full h-full object-cover object-top" /></button>`
                    : `<div class="w-full h-full flex items-center justify-center text-xs text-slate-500 p-3 text-center bg-slate-100">ภาพก่อนดำเนินงาน (Before)</div>`
                }
              </div>
              <figcaption class="text-xs text-slate-500 font-medium">ก่อนดำเนินงาน (Before)</figcaption>
            </figure>
            <figure class="space-y-1.5">
              <div class="aspect-[4/3] rounded-lg overflow-hidden bg-slate-100 border border-slate-200">
                ${
                  safeAfterImg
                    ? `<button type="button" data-zoom-src="${escapeHtml(safeAfterImg)}" data-zoom-caption="หลังดำเนินงาน: ${escapeHtml(item.title)}" class="zoom-trigger block w-full h-full cursor-zoom-in"><img src="${escapeHtml(safeAfterImg)}" alt="หลังดำเนินงาน: ${escapeHtml(item.title)}" class="w-full h-full object-cover object-top" /></button>`
                    : `<div class="w-full h-full flex items-center justify-center text-xs text-slate-500 p-3 text-center bg-slate-100">ภาพหลังดำเนินงาน (After)</div>`
                }
              </div>
              <figcaption class="text-xs text-blue-800 font-medium">หลังดำเนินงาน (After)</figcaption>
            </figure>
          </div>`
        : `<div class="aspect-[16/9] rounded-lg overflow-hidden bg-slate-100 border border-slate-200 mb-5">
            ${
              safeMainImg
                ? `<button type="button" data-zoom-src="${escapeHtml(safeMainImg)}" data-zoom-caption="${escapeHtml(item.title)}" class="zoom-trigger block w-full h-full cursor-zoom-in"><img src="${escapeHtml(safeMainImg)}" alt="${escapeHtml(item.imageAlt)}" class="w-full h-full object-cover object-top" /></button>`
                : `<div class="w-full h-full flex items-center justify-center text-xs text-slate-500 p-4 text-center bg-slate-100">ภาพหน้างานจริง — ${escapeHtml(item.title)}</div>`
            }
          </div>`;

      return `
      <article class="case-card bg-white border border-slate-200 rounded-xl p-6 flex flex-col" data-category="${escapeHtml(item.category)}">
        ${mediaHtml}
        <div class="flex items-center gap-2 text-xs text-slate-500 mb-2">
          <span class="font-semibold text-blue-800">${escapeHtml(item.categoryLabel)}</span>
          <span aria-hidden="true">·</span>
          <span>${escapeHtml(item.workType)}</span>
        </div>
        <h3 class="text-lg font-semibold text-slate-900 mb-4">${escapeHtml(item.title)}</h3>
        <dl class="space-y-3 text-sm mt-auto border-t border-slate-100 pt-4">
          <div>
            <dt class="text-xs font-semibold text-slate-500">ปัญหา / สิ่งที่พบ</dt>
            <dd class="text-slate-700 mt-0.5">${escapeHtml(item.problem)}</dd>
          </div>
          <div>
            <dt class="text-xs font-semibold text-slate-500">วิธีแก้ไข</dt>
            <dd class="text-slate-700 mt-0.5">${escapeHtml(item.solution)}</dd>
          </div>
          <div>
            <dt class="text-xs font-semibold text-blue-800">ผลลัพธ์</dt>
            <dd class="text-slate-900 font-medium mt-0.5">${escapeHtml(item.result)}</dd>
          </div>
        </dl>
      </article>`;
    })
    .join('\n');

  const experienceHtml = WORK_EXPERIENCE.map(
    (exp) => `
      <div class="bg-white border border-slate-200 rounded-xl p-6 md:p-8">
        <div class="flex flex-col md:flex-row md:items-baseline justify-between gap-2 border-b border-slate-100 pb-4 mb-5">
          <div>
            <p class="font-mono text-sm font-semibold text-blue-700">${escapeHtml(exp.period)}</p>
            <h3 class="text-xl font-semibold text-slate-900 mt-1">${escapeHtml(exp.role)}</h3>
          </div>
          <div class="md:text-right">
            <p class="text-base font-semibold text-slate-900">${escapeHtml(exp.organization)}</p>
            <p class="text-xs text-slate-500 mt-0.5">${escapeHtml(exp.buildingTypes)}</p>
          </div>
        </div>
        <ul class="space-y-2.5 text-sm text-slate-700">
          ${exp.responsibilities
            .map(
              (item) =>
                `<li class="flex gap-3"><span class="text-blue-700 font-semibold">—</span><span>${escapeHtml(item)}</span></li>`
            )
            .join('')}
        </ul>
      </div>`
  ).join('\n');

  const heroImageHtml = safeHeroImg
    ? `<div class="lg:col-span-5">
          <figure class="relative w-full aspect-[4/3] lg:h-full rounded-xl overflow-hidden bg-[#0B1F3A] border border-slate-200">
            <img src="${escapeHtml(safeHeroImg)}" alt="ช่างซ่อมบำรุงอาคารตรวจเช็คตู้ MDB ด้วย Clamp Meter" class="w-full h-full object-cover object-top" />
            <figcaption class="absolute inset-x-0 bottom-0 bg-gradient-to-t from-[#061224]/90 via-[#061224]/50 to-transparent px-4 pt-8 pb-3 text-xs text-slate-200">
              ตรวจเช็คตู้ MDB และระบบอาคารตามมาตรฐาน PM / CM
            </figcaption>
          </figure>
        </div>`
    : '';

  const resumeDownloadButtonHtml = safeResumePdf
    ? `<a href="${escapeHtml(safeResumePdf)}" download="${escapeHtml(profile.customResumeFileName || 'Resume-Sophonwit.pdf')}" class="px-6 py-3 rounded-lg bg-blue-700 text-white text-sm font-medium hover:bg-blue-800">ดาวน์โหลดไฟล์ Resume (PDF)</a>`
    : '';

  return `<!DOCTYPE html>
<html lang="th" class="scroll-smooth">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeHtml(profile.fullName)} — Multi-Skilled Building Maintenance Technician</title>
  <meta name="description" content="${escapeHtml(profile.headlinePitch)}" />
  <meta property="og:title" content="${escapeHtml(profile.fullName)} — Multi-Skilled Building Maintenance Technician" />
  <meta property="og:description" content="${escapeHtml(profile.headlinePitch)}" />
  <meta property="og:type" content="website" />
  <script src="https://cdn.tailwindcss.com"></script>
  <link rel="preconnect" href="https://fonts.googleapis.com" />
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
  <link href="https://fonts.googleapis.com/css2?family=IBM+Plex+Sans+Thai:wght@400;500;600&family=JetBrains+Mono:wght@400;600&family=Prompt:wght@500;600;700&display=swap" rel="stylesheet" />
  <style>
    body { font-family: 'IBM Plex Sans Thai', system-ui, sans-serif; }
    h1, h2, h3, h4 { font-family: 'Prompt', system-ui, sans-serif; }
    .font-mono { font-family: 'JetBrains Mono', monospace; }
    @media print {
      header, footer, .no-print { display: none !important; }
      body { background: #ffffff !important; color: #0f172a !important; }
      section { break-inside: avoid; }
    }
  </style>
</head>
<body class="bg-white text-slate-900 antialiased">
  <header class="sticky top-0 z-40 bg-white/95 backdrop-blur border-b border-slate-200 no-print">
    <div class="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-6">
      <a href="#top" class="font-semibold text-base text-[#0B1F3A] whitespace-nowrap shrink-0">${escapeHtml(profile.fullName)}</a>
      <nav class="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600">
        <a href="#skills" class="hover:text-[#0B1F3A] whitespace-nowrap">ทักษะ 5 ระบบ</a>
        <a href="#certifications" class="hover:text-[#0B1F3A] whitespace-nowrap">ใบอนุญาต</a>
        <a href="#case-studies" class="hover:text-[#0B1F3A] whitespace-nowrap">ผลงานหน้างาน</a>
        <a href="#experience" class="hover:text-[#0B1F3A] whitespace-nowrap">ประสบการณ์</a>
        <a href="#contact" class="hover:text-[#0B1F3A] whitespace-nowrap">ติดต่อ</a>
      </nav>
      <a href="#contact" class="px-4 py-2 rounded-lg bg-[#0B1F3A] text-white text-xs font-medium hover:bg-[#132C4F] whitespace-nowrap shrink-0">ติดต่อสัมภาษณ์</a>
    </div>
  </header>

  <main id="top">
    <section class="bg-slate-50 border-b border-slate-200">
      <div class="max-w-6xl mx-auto px-4 sm:px-6 py-14 md:py-20">
        <div class="grid grid-cols-1 lg:grid-cols-12 gap-10 items-stretch">
          <div class="${heroImageHtml ? 'lg:col-span-7' : 'lg:col-span-12'} flex flex-col justify-center">
            <p class="text-sm font-semibold text-blue-800 mb-3">${escapeHtml(profile.kicker)}</p>
            <h1 class="text-4xl md:text-5xl font-bold text-[#0B1F3A] tracking-tight">${escapeHtml(profile.fullName)}</h1>
            <p class="text-base md:text-lg font-medium text-slate-700 mt-3">${escapeHtml(profile.roles.join(' · '))}</p>
            <p class="text-base text-slate-600 leading-relaxed max-w-2xl mt-5">${escapeHtml(profile.headlinePitch)}</p>
            <div class="flex flex-wrap gap-3 mt-8 no-print">
              <a href="#case-studies" class="px-6 py-3 rounded-lg bg-[#0B1F3A] text-white text-sm font-medium hover:bg-[#132C4F]">ดูผลงานทุกระบบ</a>
              ${resumeDownloadButtonHtml}
              <button type="button" onclick="window.print()" class="px-6 py-3 rounded-lg bg-white border border-slate-300 text-slate-800 text-sm font-medium hover:bg-slate-100">พิมพ์ / บันทึก Resume (PDF)</button>
            </div>
          </div>
          ${heroImageHtml}
        </div>
        <div class="grid grid-cols-1 sm:grid-cols-3 gap-6 mt-12 pt-8 border-t border-slate-200">
          <div>
            <p class="font-mono text-2xl font-bold text-[#0B1F3A]">${profile.yearsExperience} ปี</p>
            <p class="text-sm text-slate-600 mt-1">ประสบการณ์ดูแลระบบอาคาร</p>
          </div>
          <div>
            <p class="font-mono text-2xl font-bold text-[#0B1F3A]">${profile.systemsCount} ระบบหลัก</p>
            <p class="text-sm text-slate-600 mt-1">MEP &amp; Civil พร้อมระบบ IT หลังบ้าน</p>
          </div>
          <div>
            <p class="font-mono text-2xl font-bold text-[#0B1F3A]">${certifications.length} รายการ</p>
            <p class="text-sm text-slate-600 mt-1">${escapeHtml(profile.licenseHighlight)}</p>
          </div>
        </div>
      </div>
    </section>

    <section id="skills" class="max-w-6xl mx-auto px-4 sm:px-6 py-16 md:py-20">
      <h2 class="text-2xl md:text-3xl font-bold text-[#0B1F3A]">ทักษะทางช่าง 5 ระบบหลัก</h2>
      <p class="text-sm text-slate-600 mt-2 mb-10">Multi-Skilled Building Maintenance Matrix (MEP &amp; Civil)</p>
      <div class="grid grid-cols-1 lg:grid-cols-6 gap-6">
        ${skillsHtml}
      </div>

      <div class="mt-8 bg-white border border-slate-200 rounded-xl p-6 sm:p-7">
        <div class="flex flex-col sm:flex-row sm:items-baseline justify-between gap-2 pb-4 mb-5 border-b border-slate-100">
          <div>
            <p class="text-xs font-semibold text-blue-800">Field Instruments &amp; Software Proficiency</p>
            <h3 class="text-base sm:text-lg font-bold text-[#0B1F3A] mt-0.5">คลังเครื่องมือวัดและซอฟต์แวร์ที่ใช้งานจริงหน้างาน</h3>
          </div>
          <p class="text-xs text-slate-500">พร้อมปฏิบัติงานจริงทันทีโดยไม่ต้องสอนพื้นฐานใหม่</p>
        </div>
        <div class="grid grid-cols-1 md:grid-cols-3 gap-6 md:gap-0 md:divide-x md:divide-slate-200">
          ${toolsHtml}
        </div>
      </div>
    </section>

    <section id="certifications" class="bg-slate-50 border-y border-slate-200">
      <div class="max-w-6xl mx-auto px-4 sm:px-6 py-16 md:py-20">
        <h2 class="text-2xl md:text-3xl font-bold text-[#0B1F3A]">ใบอนุญาตและประวัติการอบรม</h2>
        <p class="text-sm text-slate-600 mt-2 mb-8">Licenses &amp; Safety Certifications</p>
        <div class="bg-white border border-slate-200 rounded-xl px-6 md:px-8">
          ${certsHtml}
        </div>
      </div>
    </section>

    <section id="case-studies" class="max-w-6xl mx-auto px-4 sm:px-6 py-16 md:py-20">
      <div class="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-10">
        <div>
          <h2 class="text-2xl md:text-3xl font-bold text-[#0B1F3A]">ผลงานหน้างานแยกตามระบบ</h2>
          <p class="text-sm text-slate-600 mt-2">Maintenance Case Studies (PM / CM / Renovation) · แตะที่รูปเพื่อขยายดูรายละเอียด</p>
        </div>
        <div id="filter-bar" class="inline-flex flex-wrap gap-1 p-1 bg-slate-100 rounded-lg no-print">
          <button type="button" data-filter="all" class="filter-btn px-3.5 py-2 text-xs font-medium rounded-md bg-white text-[#0B1F3A] shadow-sm">ทั้งหมด</button>
          <button type="button" data-filter="electrical" class="filter-btn px-3.5 py-2 text-xs font-medium rounded-md text-slate-600 hover:text-[#0B1F3A]">ระบบไฟฟ้า</button>
          <button type="button" data-filter="hvac" class="filter-btn px-3.5 py-2 text-xs font-medium rounded-md text-slate-600 hover:text-[#0B1F3A]">ระบบแอร์</button>
          <button type="button" data-filter="plumbing_other" class="filter-btn px-3.5 py-2 text-xs font-medium rounded-md text-slate-600 hover:text-[#0B1F3A]">ระบบประปา/อื่นๆ</button>
          <button type="button" data-filter="it_system" class="filter-btn px-3.5 py-2 text-xs font-medium rounded-md text-slate-600 hover:text-[#0B1F3A]">ระบบ IT / หลังบ้าน</button>
        </div>
      </div>
      <div class="grid grid-cols-1 md:grid-cols-2 gap-6">
        ${casesHtml}
      </div>
    </section>

    <section id="experience" class="bg-slate-50 border-t border-slate-200">
      <div class="max-w-6xl mx-auto px-4 sm:px-6 py-16 md:py-20">
        <h2 class="text-2xl md:text-3xl font-bold text-[#0B1F3A]">ประสบการณ์ทำงาน</h2>
        <p class="text-sm text-slate-600 mt-2 mb-8">Work Experience</p>
        <div class="space-y-6">${experienceHtml}</div>
      </div>
    </section>

    <section id="contact" class="bg-[#0B1F3A] text-white">
      <div class="max-w-6xl mx-auto px-4 sm:px-6 py-16 md:py-20">
        <h2 class="text-2xl md:text-3xl font-bold">ช่องทางการติดต่อ</h2>
        <p class="text-slate-300 text-sm mt-2 mb-10">พร้อมนัดสัมภาษณ์และเริ่มงานได้ทันที ติดต่อได้ทุกช่องทางด้านล่าง</p>
        <div class="grid grid-cols-1 md:grid-cols-3 gap-6">
          <div class="bg-[#132C4F] border border-white/10 rounded-xl p-6">
            <p class="text-xs text-slate-300">เบอร์โทรศัพท์</p>
            <a href="${escapeHtml(safePhoneHref)}" class="block font-mono text-xl font-semibold text-white mt-2 hover:underline">${escapeHtml(profile.phoneDisplay)}</a>
            <div class="mt-4 flex items-center gap-3 no-print">
              <a href="${escapeHtml(safePhoneHref)}" class="text-xs font-medium text-blue-300 hover:text-white">กดโทรออกได้ทันที &rarr;</a>
              <button type="button" data-copy-value="${escapeHtml(profile.phoneDisplay)}" data-copy-label="คัดลอกเบอร์" class="copy-btn px-3 py-1.5 rounded-md bg-white/10 text-white text-xs font-medium hover:bg-white/20">คัดลอกเบอร์</button>
            </div>
          </div>
          <div class="bg-[#132C4F] border border-white/10 rounded-xl p-6">
            <p class="text-xs text-slate-300">Line ID</p>
            <p class="font-mono text-xl font-semibold text-white mt-2">${escapeHtml(profile.lineId)}</p>
            <div class="mt-4 flex items-center gap-3 no-print">
              <a href="https://line.me/ti/p/~${encodeURIComponent(profile.lineId)}" target="_blank" rel="noreferrer" class="text-xs font-medium text-blue-300 hover:text-white">เพิ่มเพื่อนทาง Line &rarr;</a>
              <button type="button" data-copy-value="${escapeHtml(profile.lineId)}" data-copy-label="คัดลอก ID" class="copy-btn px-3 py-1.5 rounded-md bg-white/10 text-white text-xs font-medium hover:bg-white/20">คัดลอก ID</button>
            </div>
          </div>
          <div class="bg-[#132C4F] border border-white/10 rounded-xl p-6">
            <p class="text-xs text-slate-300">อีเมล</p>
            <p class="font-mono text-base font-semibold text-white mt-2 break-all">${escapeHtml(profile.email)}</p>
            <div class="mt-4 flex items-center gap-3 no-print">
              <button type="button" id="copy-email-btn" data-email="${escapeHtml(profile.email)}" data-copy-value="${escapeHtml(profile.email)}" data-copy-label="คัดลอกอีเมล" class="copy-btn px-4 py-2 rounded-lg bg-white text-[#0B1F3A] text-xs font-semibold hover:bg-slate-100">คัดลอกอีเมล</button>
              <a href="mailto:${escapeHtml(profile.email)}" class="text-xs font-medium text-blue-300 hover:text-white">ส่งอีเมล &rarr;</a>
            </div>
          </div>
        </div>
        <div class="mt-6 bg-[#132C4F] border border-white/10 rounded-xl p-5 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <div>
            <p class="text-sm font-semibold text-white">สแกน QR Code เพื่อแอด Line นัดสัมภาษณ์ทันที</p>
            <p class="text-xs text-slate-300 mt-1">Line ID: <span class="font-mono text-white">${escapeHtml(profile.lineId)}</span> · โทร ${escapeHtml(profile.phoneDisplay)}</p>
          </div>
          <div class="bg-white p-1.5 rounded-lg shrink-0">
            ${buildStandaloneQrSvg(
              `https://line.me/ti/p/~${encodeURIComponent(profile.lineId)}`,
              88,
              `QR Code แอด Line ${profile.lineId}`
            )}
          </div>
        </div>
      </div>
    </section>
  </main>

  <footer class="bg-[#061224] text-slate-400 text-xs py-6 border-t border-white/10 no-print">
    <div class="max-w-6xl mx-auto px-4 sm:px-6 flex flex-col sm:flex-row items-center justify-between gap-2">
      <p>&copy; 2569 ${escapeHtml(profile.fullName)} — Multi-Skilled Building Maintenance Technician</p>
      <p>เวอร์ชันเผยแพร่ (Read-Only)</p>
    </div>
  </footer>

  <!-- Read-Only Image Lightbox Dialog -->
  <div id="photo-lightbox" role="dialog" aria-modal="true" aria-label="ดูภาพขนาดเต็ม" class="hidden fixed inset-0 z-50 bg-[#061224]/90 p-4 flex items-center justify-center no-print">
    <div class="relative max-w-4xl w-full bg-white rounded-xl overflow-hidden shadow-2xl">
      <div class="px-4 py-3 bg-slate-50 border-b border-slate-200 flex items-center justify-between gap-4">
        <p id="lightbox-caption" class="text-xs font-semibold text-[#0B1F3A] truncate"></p>
        <button type="button" id="lightbox-close" class="px-3 py-1.5 rounded-md bg-[#0B1F3A] text-white text-xs font-medium hover:bg-[#132C4F]">ปิดภาพ</button>
      </div>
      <div class="bg-slate-950 flex items-center justify-center max-h-[80vh]">
        <img id="lightbox-img" src="" alt="" class="max-h-[80vh] w-auto object-contain" />
      </div>
    </div>
  </div>

  <script>
    (function () {
      function safeCopyText(value) {
        if (navigator.clipboard && navigator.clipboard.writeText) {
          return navigator.clipboard.writeText(value).catch(function () {
            fallbackCopy(value);
          });
        }
        fallbackCopy(value);
      }

      function fallbackCopy(value) {
        var area = document.createElement('textarea');
        area.value = value;
        area.style.position = 'fixed';
        area.style.opacity = '0';
        document.body.appendChild(area);
        area.select();
        try { document.execCommand('copy'); } catch (e) {}
        document.body.removeChild(area);
      }

      var filterButtons = document.querySelectorAll('.filter-btn');
      var cards = document.querySelectorAll('.case-card');
      filterButtons.forEach(function (btn) {
        btn.addEventListener('click', function () {
          var selected = btn.getAttribute('data-filter');
          filterButtons.forEach(function (b) {
            var active = b === btn;
            b.className = active
              ? 'filter-btn px-3.5 py-2 text-xs font-medium rounded-md bg-white text-[#0B1F3A] shadow-sm'
              : 'filter-btn px-3.5 py-2 text-xs font-medium rounded-md text-slate-600 hover:text-[#0B1F3A]';
          });
          cards.forEach(function (card) {
            var cat = card.getAttribute('data-category');
            card.style.display = selected === 'all' || cat === selected ? '' : 'none';
          });
        });
      });

      document.querySelectorAll('.copy-btn').forEach(function (btn) {
        btn.addEventListener('click', function () {
          var val = btn.getAttribute('data-copy-value') || btn.getAttribute('data-email') || '';
          var orig = btn.getAttribute('data-copy-label') || 'คัดลอก';
          safeCopyText(val);
          btn.textContent = 'คัดลอกแล้ว';
          setTimeout(function () {
            btn.textContent = orig;
          }, 2200);
        });
      });

      var lightbox = document.getElementById('photo-lightbox');
      var lbImg = document.getElementById('lightbox-img');
      var lbCaption = document.getElementById('lightbox-caption');
      var lbClose = document.getElementById('lightbox-close');

      function closeLightbox() {
        if (!lightbox) return;
        lightbox.classList.add('hidden');
        if (lbImg) lbImg.setAttribute('src', '');
      }

      document.querySelectorAll('.zoom-trigger').forEach(function (el) {
        el.addEventListener('click', function () {
          var src = el.getAttribute('data-zoom-src') || '';
          var cap = el.getAttribute('data-zoom-caption') || '';
          if (!src || !/^data:image\\/(png|jpe?g|webp|gif);base64,/i.test(src)) return;
          if (lbImg) {
            lbImg.setAttribute('src', src);
            lbImg.setAttribute('alt', cap);
          }
          if (lbCaption) lbCaption.textContent = cap;
          if (lightbox) lightbox.classList.remove('hidden');
        });
      });

      if (lbClose) lbClose.addEventListener('click', closeLightbox);
      if (lightbox) {
        lightbox.addEventListener('click', function (e) {
          if (e.target === lightbox) closeLightbox();
        });
      }
      document.addEventListener('keydown', function (e) {
        if (e.key === 'Escape') closeLightbox();
      });
    })();
  </script>
</body>
</html>`;
}

async function imageUrlToDataUrl(url?: string): Promise<string | undefined> {
  if (!url) return undefined;
  const alreadySafe = sanitizeSafeImageDataUrl(url);
  if (alreadySafe) return alreadySafe;
  if (url.startsWith('data:')) return undefined;
  try {
    const res = await fetchWithTimeout(url, { timeoutMs: DEFAULT_HTTP_TIMEOUT_MS });
    if (!res.ok) return undefined;
    const contentType = (res.headers.get('content-type') || '').toLowerCase();
    if (contentType && !contentType.startsWith('image/')) return undefined;
    const blob = await res.blob();
    if (!/^image\/(png|jpe?g|webp|gif)$/i.test(blob.type)) return undefined;
    return await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onloadend = () => {
        if (typeof reader.result === 'string' && isSafeImageDataUrl(reader.result)) {
          resolve(reader.result);
        } else {
          reject(new Error('Failed to encode safe image'));
        }
      };
      reader.onerror = () => reject(new Error('Failed to read image blob'));
      reader.readAsDataURL(blob);
    });
  } catch {
    return undefined;
  }
}

export async function prepareStandaloneHtmlWithEmbeddedImages(
  profile: ProfileData,
  certifications: CertificationItem[],
  caseStudies: CaseStudyItem[]
): Promise<string> {
  const embeddedHero = await imageUrlToDataUrl(profile.heroImageUrl);
  const embeddedCerts = await Promise.all(
    certifications.map(async (cert) => ({
      ...cert,
      imageUrl: cert.imageUrl
        ? (await imageUrlToDataUrl(cert.imageUrl)) || undefined
        : undefined,
    }))
  );
  const embeddedCases = await Promise.all(
    caseStudies.map(async (item) => ({
      ...item,
      beforeImageUrl: item.beforeImageUrl
        ? (await imageUrlToDataUrl(item.beforeImageUrl)) || undefined
        : undefined,
      afterImageUrl: item.afterImageUrl
        ? (await imageUrlToDataUrl(item.afterImageUrl)) || undefined
        : undefined,
      imageUrl: item.imageUrl
        ? (await imageUrlToDataUrl(item.imageUrl)) || undefined
        : undefined,
    }))
  );

  return generateStandaloneHtml(
    {
      ...profile,
      heroImageUrl: embeddedHero || '',
    },
    embeddedCerts,
    embeddedCases
  );
}
