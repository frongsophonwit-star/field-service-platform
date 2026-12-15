import { ChangeEvent, FormEvent, useEffect, useState } from 'react';
import {
  Activity,
  BellRing,
  Bike,
  Check,
  ChevronDown,
  ChevronUp,
  Code2,
  Copy,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  FileCheck,
  FileSpreadsheet,
  FileText,
  KeyRound,
  Layers,
  Pencil,
  Plus,
  Printer,
  QrCode,
  RefreshCw,
  RotateCcw,
  ShoppingBag,
  Trash2,
  Upload,
  UserCog,
  Wallet,
  X,
  Zap,
} from 'lucide-react';
import {
  APP_REGISTRY_CATEGORIES,
  APP_REGISTRY_PRICING_MODELS,
  AppRegistryCategory,
  AppRegistryDraft,
  AppRegistryItem,
  AppRegistryPricingModel,
  AppRegistryVisibility,
} from '../utils/appsRegistryLogic';
import { generateMotorcycleBackendCodeGs } from '../utils/motorcycleLogic';
import {
  compressImageFileToDataUrl,
  generateStrongOwnerSecretKey,
} from '../utils/commerceHubLogic';
import { compressImageFile } from '../utils/imageCompressor';
import { resolveSafeGoogleSheetHref } from './BackendCodeGsModal';
import {
  OWNER_BILLING_PRESETS,
  OwnerBillingPreset,
  ProfileData,
} from '../data/portfolioData';
import { isSafePdfDataUrl, ProfileOverrides } from '../utils/portfolioLogic';
import {
  buildFinanceLedgerCsv,
  buildMaRenewalLineMessage,
  BillingRecord,
  BillingRecordStatus,
  computeDatePlusDays,
  computeFinanceSummary,
  ExpenseCategory,
  ExpenseItem,
  FuturePlanCategory,
  FuturePlanItem,
  FuturePlanStage,
  getWarrantyAlerts,
  MaFollowUpState,
  PaymentProfile,
  QuotationDraft,
  QuotationItem,
  QuotationOptionFocus,
  QuotationStatus,
} from '../utils/ownerWorkspaceLogic';
import {
  getCurrentYearMonth,
  getTodayIsoDate,
  SaasAppItem,
} from '../utils/saasControlLogic';
import {
  buildPromptPayPayload,
  formatPromptPayDisplay,
} from '../utils/promptPay';
import { QrCodeSvg } from './QrCodeSvg';
import { PWAInstallButton } from './PWAControls';
import { BackupReminderInfo, buildShareableViewUrl } from '../utils/hubLogic';
import {
  AffiliatePlatform,
  AffiliateShowcaseItem,
} from '../utils/siteContent';
import {
  AffiliatePartnerItem,
  downloadCsvTemplatesAll,
  fetchGoogleSheetsCsv,
  parseSpreadsheetCsv,
} from '../utils/spreadsheetImporter';
import { SpreadsheetImportModal } from './SpreadsheetImportModal';
import type { MotorcycleItem } from '../utils/motorcycleLogic';
import { sendLineAlertBestEffort } from '../utils/lineAlertClient';
import { ConfirmActionModal } from './ui/SystemStates';

function formatThb(amount: number): string {
  return `฿${(Number(amount) || 0).toLocaleString('th-TH')}`;
}

async function copyTextToClipboard(text: string): Promise<void> {
  try {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      await navigator.clipboard.writeText(text);
      return;
    }
  } catch {
    // Fallback below
  }
  const el = document.createElement('textarea');
  el.value = text;
  el.style.position = 'fixed';
  el.style.opacity = '0';
  document.body.appendChild(el);
  el.select();
  document.execCommand('copy');
  document.body.removeChild(el);
}

/* ============================================================================
   AFFILIATE SHOWCASE MANAGER (Shopee / Lazada)
   ============================================================================ */

interface AffiliateManagerTabProps {
  items: AffiliateShowcaseItem[];
  onUpdateItems: (items: AffiliateShowcaseItem[]) => void;
  onSyncGoogleSheets?: () => Promise<{ ok: boolean; message: string }>;
}

type AffiliateFilter = 'ALL' | 'PENDING_LINK' | 'ACTIVE';

function makeEmptyAffiliateDraft(): Omit<
  AffiliateShowcaseItem,
  'id' | 'status'
> {
  return {
    title: '',
    shopName: '',
    platform: 'SHOPEE',
    category: '',
    specNote: '',
    priceHint: '',
    imageUrl: '',
    affiliateUrl: '',
    isVisible: true,
  };
}

function detectAffiliatePlatform(rawUrl: string): AffiliatePlatform | null {
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null;
    const host = parsed.hostname.toLowerCase().replace(/^www\./, '');
    if (
      host === 'shopee.co.th' ||
      host.endsWith('.shopee.co.th') ||
      host === 'shope.ee' ||
      host.endsWith('.shope.ee') ||
      host === 'shp.ee' ||
      host.endsWith('.shp.ee') ||
      host === 'collshp.com' ||
      host.endsWith('.collshp.com')
    ) return 'SHOPEE';
    if (
      host === 'lazada.co.th' ||
      host.endsWith('.lazada.co.th') ||
      host === 'lazada.com' ||
      host.endsWith('.lazada.com')
    ) return 'LAZADA';
  } catch {
    return null;
  }

  return null;
}

function splitDelimitedAffiliateLine(line: string): string[] {
  if (line.includes('\t')) return line.split('\t').map((c) => c.trim().replace(/^"|"$/g, ''));
  if (line.includes('|')) return line.split('|').map((c) => c.trim().replace(/^"|"$/g, ''));
  if (line.includes(',')) {
    const out: string[] = [];
    let current = '';
    let inQuotes = false;
    for (let i = 0; i < line.length; i += 1) {
      const ch = line[i];
      if (ch === '"') {
        if (inQuotes && line[i + 1] === '"') {
          current += '"';
          i += 1;
        } else {
          inQuotes = !inQuotes;
        }
      } else if (ch === ',' && !inQuotes) {
        out.push(current.trim());
        current = '';
      } else {
        current += ch;
      }
    }
    out.push(current.trim());
    return out;
  }
  return [line.trim()];
}

function parseBulkAffiliatePaste(
  raw: string,
  existingItems: AffiliateShowcaseItem[]
): { items: AffiliateShowcaseItem[]; skipped: number } {
  const seen = new Set(
    existingItems.map((item) => item.affiliateUrl.trim().toLowerCase())
  );
  const imported: AffiliateShowcaseItem[] = [];
  let skipped = 0;

  raw.split(/\r?\n/).forEach((rawLine) => {
    const line = rawLine.trim();
    if (!line) return;
    const cells = splitDelimitedAffiliateLine(line);
    // Find the first cell that contains a valid Shopee/Lazada affiliate URL
    let url = '';
    let urlIdx = -1;
    let platform: AffiliatePlatform | null = null;
    for (let i = 0; i < cells.length; i += 1) {
      const candidate = cells[i].trim();
      const match = candidate.match(/https?:\/\/[^\s"'<>]+/i);
      if (!match) continue;
      const detected = detectAffiliatePlatform(match[0]);
      if (detected) {
        url = match[0];
        urlIdx = i;
        platform = detected;
        break;
      }
    }
    if (!url || !platform) {
      // Skip header lines silently unless the line contains http
      if (/https?:\/\//i.test(line) || cells.length === 1) {
        skipped += 1;
      }
      return;
    }
    const normalizedUrl = url.toLowerCase();
    if (seen.has(normalizedUrl)) {
      skipped += 1;
      return;
    }
    seen.add(normalizedUrl);
    const host = new URL(url).hostname.replace(/^www[.]/, '');

    // Detect optional image URL in any other cell (e.g. ชื่อสินค้า | ลิงก์ | ราคา | ลิงก์รูป)
    let imageUrl = '';
    let imageIdx = -1;
    for (let i = 0; i < cells.length; i += 1) {
      if (i === urlIdx) continue;
      const cellVal = cells[i].trim();
      if (!cellVal) continue;
      if (/^data:image\/(?:png|jpeg|jpg|webp|gif);base64,/i.test(cellVal)) {
        imageUrl = cellVal;
        imageIdx = i;
        break;
      }
      const imgMatch = cellVal.match(/https?:\/\/[^\s"'<>]+/i);
      if (imgMatch) {
        imageUrl = imgMatch[0];
        imageIdx = i;
        break;
      }
    }

    const nonUrlCells = cells.filter(
      (cellVal, idx) =>
        idx !== urlIdx &&
        idx !== imageIdx &&
        Boolean(cellVal) &&
        !/^https?:\/\//i.test(cellVal) &&
        !/^data:image\//i.test(cellVal)
    );
    const firstTitle =
      urlIdx > 0 && cells[0] && !/^\d+$/.test(cells[0]) && !/^https?:\/\//i.test(cells[0])
        ? cells[0]
        : nonUrlCells.find((c) => !/^[฿\d.,\s%-]+$/.test(c)) || '';
    const priceCell =
      nonUrlCells.find((c) => /^฿?\s*[\d,]+(\.\d+)?$/.test(c)) ||
      (urlIdx === 1 && cells[2] && !/^https?:\/\//i.test(cells[2]) ? cells[2] : '');
    const categoryCandidate =
      urlIdx === 1 && cells[3] && imageIdx !== 3 && !/^https?:\/\//i.test(cells[3])
        ? cells[3]
        : nonUrlCells.find((c) => c !== firstTitle && c !== priceCell);
    const categoryCell = categoryCandidate || 'สินค้าแนะนำ';
    const title = firstTitle || `สินค้าแนะนำ ${platform === 'SHOPEE' ? 'Shopee' : 'Lazada'}`;
    imported.push({
      id: `affiliate-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      title,
      shopName: host,
      platform,
      category: categoryCell,
      specNote: '',
      priceHint: priceCell,
      imageUrl,
      affiliateUrl: url,
      status: 'ACTIVE',
      isVisible: true,
    });
  });

  return { items: [...existingItems, ...imported], skipped };
}

export function AffiliateManagerTab({
  items,
  onUpdateItems,
  onSyncGoogleSheets,
}: AffiliateManagerTabProps) {
  const [filter, setFilter] = useState<AffiliateFilter>('ALL');
  const [formOpen, setFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draft, setDraft] = useState(makeEmptyAffiliateDraft);
  const [formError, setFormError] = useState<string | null>(null);
  const [imageError, setImageError] = useState<string | null>(null);
  const [imageSummary, setImageSummary] = useState<string | null>(null);
  const [brokenImages, setBrokenImages] = useState<Record<string, boolean>>({});
  const [draftPreviewBroken, setDraftPreviewBroken] = useState(false);
  const [linkEditingId, setLinkEditingId] = useState<string | null>(null);
  const [linkDraft, setLinkDraft] = useState('');
  const [linkError, setLinkError] = useState<string | null>(null);
  const [bulkPaste, setBulkPaste] = useState('');
  const [bulkPasteOpen, setBulkPasteOpen] = useState(false);
  const [bulkError, setBulkError] = useState<string | null>(null);
  const [csvImportOpen, setCsvImportOpen] = useState(false);
  const [bulkNotice, setBulkNotice] = useState<string | null>(null);
  const [pendingDeleteAffiliate, setPendingDeleteAffiliate] =
    useState<AffiliateShowcaseItem | null>(null);

  const visibleItems = items.filter((item) =>
    filter === 'ALL'
      ? true
      : filter === 'PENDING_LINK'
        ? item.status === 'PENDING_LINK'
        : item.status === 'ACTIVE'
  );

  const openAdd = () => {
    setEditingId(null);
    setDraft(makeEmptyAffiliateDraft());
    setFormError(null);
    setImageError(null);
    setImageSummary(null);
    setDraftPreviewBroken(false);
    setFormOpen(true);
  };

  const openEdit = (item: AffiliateShowcaseItem) => {
    setEditingId(item.id);
    setDraft({
      title: item.title,
      shopName: item.shopName,
      platform: item.platform,
      category: item.category,
      specNote: item.specNote,
      priceHint: item.priceHint,
      imageUrl: item.imageUrl,
      affiliateUrl: item.affiliateUrl,
      isVisible: item.isVisible,
    });
    setFormError(null);
    setImageError(null);
    setImageSummary(null);
    setDraftPreviewBroken(false);
    setFormOpen(true);
  };

  const handleImageUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const res = await compressImageFile(file, {
      maxWidth: 640,
      maxHeight: 640,
      quality: 0.72,
      maxTargetBytes: 120 * 1024,
    });
    if (!res.ok || !res.dataUrl) {
      setImageError(res.error || 'ไม่สามารถย่อรูปสินค้าได้');
      setImageSummary(null);
      return;
    }
    setDraft((prev) => ({ ...prev, imageUrl: res.dataUrl || '' }));
    setDraftPreviewBroken(false);
    setImageError(null);
    setImageSummary(res.summaryText || 'บีบอัดรูปพร้อมใช้งานแล้ว');
  };

  const handleSaveItem = (e: FormEvent) => {
    e.preventDefault();
    if (!draft.title.trim() || !draft.shopName.trim() || !draft.category.trim()) {
      setFormError('กรุณากรอกชื่อสินค้า ชื่อร้าน และหมวดหมู่');
      return;
    }
    const affiliateUrl = draft.affiliateUrl.trim();
    if (affiliateUrl && !detectAffiliatePlatform(affiliateUrl)) {
      setFormError('ลิงก์รับค่าคอมต้องเป็น Shopee หรือ Lazada ตามโดเมนที่รองรับ');
      return;
    }
    const normalized: AffiliateShowcaseItem = {
      ...draft,
      id: editingId || `affiliate-${Date.now()}`,
      title: draft.title.trim(),
      shopName: draft.shopName.trim(),
      category: draft.category.trim(),
      specNote: draft.specNote.trim(),
      priceHint: draft.priceHint.trim(),
      imageUrl: draft.imageUrl.trim(),
      affiliateUrl,
      status: affiliateUrl ? 'ACTIVE' : 'PENDING_LINK',
    };
    const next = editingId
      ? items.map((item) => (item.id === editingId ? normalized : item))
      : [...items, normalized];
    onUpdateItems(next);
    setFormOpen(false);
    setEditingId(null);
  };

  const handleSaveLink = (e: FormEvent) => {
    e.preventDefault();
    const platform = detectAffiliatePlatform(linkDraft.trim());
    if (!platform) {
      setLinkError(
        'รองรับเฉพาะ shopee.co.th, shope.ee, shp.ee, collshp.com, lazada.co.th, s.lazada.co.th หรือ c.lazada.co.th'
      );
      return;
    }
    onUpdateItems(
      items.map((item) =>
        item.id === linkEditingId
          ? {
              ...item,
              platform,
              affiliateUrl: linkDraft.trim(),
              status: 'ACTIVE',
            }
          : item
      )
    );
    setLinkEditingId(null);
    setLinkDraft('');
    setLinkError(null);
  };

  const toggleVisibility = (id: string) => {
    onUpdateItems(
      items.map((item) =>
        item.id === id ? { ...item, isVisible: !item.isVisible } : item
      )
    );
  };

  const handleBulkImport = async () => {
    setBulkError(null);
    setBulkNotice(null);
    const parsed = parseBulkAffiliatePaste(bulkPaste, items);
    if (!parsed.items.length || parsed.items.length === items.length) {
      setBulkError('ไม่พบลิงก์ใหม่ที่ปลอดภัย กรุณาตรวจสอบโดเมนและรายการซ้ำ');
      return;
    }
    onUpdateItems(parsed.items);
    const importedCount = parsed.items.length - items.length;
    const syncResult = onSyncGoogleSheets ? await onSyncGoogleSheets() : null;
    setBulkNotice(
      `เปิดขาย ${importedCount} รายการแล้ว${parsed.skipped ? ` · ข้าม ${parsed.skipped} รายการซ้ำ/ไม่ปลอดภัย` : ''}${syncResult ? ` · ${syncResult.ok ? 'ซิงก์ Google Sheets สำเร็จ' : syncResult.message}` : ''}`
    );
    setBulkPaste('');
  };

  const handleImportAffiliateCsv = async (
    importedRows: AffiliatePartnerItem[]
  ): Promise<{ ok: boolean; error?: string }> => {
    const seen = new Set(items.map((item) => item.affiliateUrl.trim().toLowerCase()).filter(Boolean));
    const converted: AffiliateShowcaseItem[] = [];
    let skipped = 0;
    for (const row of importedRows) {
      const url = (row.affiliateUrl || '').trim();
      const platform = url ? detectAffiliatePlatform(url) : null;
      if (url && !platform) {
        skipped += 1;
        continue;
      }
      if (url && seen.has(url.toLowerCase())) {
        skipped += 1;
        continue;
      }
      if (url) seen.add(url.toLowerCase());
      const resolvedPlatform: AffiliatePlatform =
        platform || (String(row.platform || '').toUpperCase().includes('LAZADA') ? 'LAZADA' : 'SHOPEE');
      const priceHintText = String(row.priceRange || '').trim();
      converted.push({
        id: row.id || `affiliate-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        title: row.productName || `สินค้าแนะนำ ${resolvedPlatform === 'SHOPEE' ? 'Shopee' : 'Lazada'}`,
        shopName: row.shopName || (resolvedPlatform === 'SHOPEE' ? 'Shopee Partner' : 'Lazada Partner'),
        platform: resolvedPlatform,
        category: row.category || 'สินค้าแนะนำ',
        specNote: row.specNote || '',
        priceHint: priceHintText,
        imageUrl: String(row.imageUrl || '').trim(),
        affiliateUrl: url,
        status: url ? 'ACTIVE' : 'PENDING_LINK',
        isVisible: row.isActive !== false,
      });
    }
    if (!converted.length) {
      return { ok: false, error: 'ไม่พบรายการสินค้าพาร์ทเนอร์ใหม่ที่นำเข้าได้ (อาจซ้ำหรือลิงก์ไม่รองรับ)' };
    }
    const nextItems = [...items, ...converted];
    onUpdateItems(nextItems);
    const syncResult = onSyncGoogleSheets ? await onSyncGoogleSheets() : null;
    setBulkNotice(
      `นำเข้าสินค้า Shopee/Lazada Affiliate ${converted.length} รายการแล้ว${skipped ? ` · ข้าม ${skipped} รายการซ้ำ/ไม่รองรับ` : ''}${syncResult ? ` · ${syncResult.ok ? 'ซิงก์ Google Sheets สำเร็จ' : syncResult.message}` : ''}`
    );
    setCsvImportOpen(false);
    return { ok: true };
  };

  return (
    <div data-testid="owner-affiliate-manager" className="space-y-4">
      <div className="bg-white rounded-2xl border border-slate-200/80 shadow-sm p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <h3 className="font-display text-base font-bold text-[#0F244A]">
            ร้านแนะนำ Shopee / Lazada (Affiliate)
          </h3>
          <p className="text-xs text-slate-500 mt-0.5">
            วางลิงก์รับค่าคอมหรืออัปโหลดไฟล์ CSV/Excel จาก Shopee Affiliate ได้โดยตรง ระบบตรวจจับแพลตฟอร์มอัตโนมัติ
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            data-testid="affiliate-add-btn"
            onClick={openAdd}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-xl shadow-xs transition-colors cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" aria-hidden="true" />
            <span>เพิ่มสินค้า/ร้านแนะนำ</span>
          </button>
        </div>
      </div>

      {/* Collapsible Bulk Paste & CSV Import Accordion (Collapsed by default so it doesn't fill mobile screen) */}
      <section className="bg-white rounded-2xl border border-slate-200/80 shadow-sm overflow-hidden">
        <button
          type="button"
          data-testid="affiliate-bulk-paste-toggle"
          aria-expanded={bulkPasteOpen}
          onClick={() => setBulkPasteOpen((prev) => !prev)}
          className="w-full px-4 py-3.5 flex items-center justify-between gap-3 text-left hover:bg-slate-50/80 transition-colors cursor-pointer"
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-blue-600">
              <Zap className="w-4 h-4" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <h4 className="text-xs sm:text-sm font-bold text-[#0F244A] truncate">
                นำเข้าจำนวนมาก (Bulk Paste &amp; CSV / Excel Import)
              </h4>
              <p className="text-[11px] text-slate-500 truncate">
                กดเพื่อคลี่กล่องวางลิงก์ Shopee / Lazada หรืออัปโหลดไฟล์ CSV / Excel
              </p>
            </div>
          </div>
          <span className="inline-flex items-center gap-1 text-xs font-semibold text-blue-600 shrink-0">
            <span>{bulkPasteOpen ? 'ซ่อน' : 'เปิดใช้งาน'}</span>
            {bulkPasteOpen ? (
              <ChevronUp className="w-4 h-4" aria-hidden="true" />
            ) : (
              <ChevronDown className="w-4 h-4" aria-hidden="true" />
            )}
          </span>
        </button>

        {bulkPasteOpen && (
          <div className="border-t border-slate-100 p-4 space-y-3 bg-slate-50/40">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-1">
              <p className="text-xs text-slate-600 leading-relaxed">
                รองรับ URL ล้วน, <code>ชื่อสินค้า | ลิงก์ | ราคา | ลิงก์รูป</code>, <code>ชื่อ | URL | ราคา | หมวดหมู่</code>, ตาราง CSV/Tab จาก Shopee Affiliate และโดเมน <code>shopee.co.th</code>, <code>s.shopee.co.th</code>, <code>th.shp.ee</code>, <code>collshp.com</code>, <code>lazada.co.th</code>
              </p>
              <button
                type="button"
                data-testid="affiliate-csv-import-btn"
                onClick={() => setCsvImportOpen(true)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-[#0F244A] bg-white hover:bg-blue-50 border border-blue-200 rounded-xl transition-colors cursor-pointer shrink-0"
              >
                <FileSpreadsheet className="w-3.5 h-3.5 text-blue-600" aria-hidden="true" />
                <span>อัปโหลดไฟล์ CSV / Excel</span>
              </button>
            </div>
            <textarea
              value={bulkPaste}
              onChange={(event) => setBulkPaste(event.target.value)}
              rows={5}
              placeholder={'https://s.shopee.co.th/...\nชื่อสินค้า | https://shopee.co.th/... | ฿290 | https://cf.shopee.co.th/file/...jpg'}
              className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-blue-500"
            />
            {bulkError && <p className="text-xs font-medium text-red-700">{bulkError}</p>}
            {bulkNotice && <p className="text-xs font-medium text-emerald-700">{bulkNotice}</p>}
            <button
              type="button"
              onClick={() => void handleBulkImport()}
              disabled={!bulkPaste.trim()}
              className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-bold text-white bg-blue-600 hover:bg-blue-700 rounded-xl shadow-xs disabled:opacity-50 transition-colors cursor-pointer"
            >
              <Zap className="w-3.5 h-3.5" aria-hidden="true" />
              <span>แปลงและเปิดขายทั้งหมดในคลิกเดียว</span>
            </button>
          </div>
        )}
      </section>

      {!bulkPasteOpen && bulkNotice && (
        <div className="bg-emerald-50 border border-emerald-200 rounded-2xl px-4 py-2.5 text-xs font-medium text-emerald-700 flex items-center justify-between gap-2">
          <span>{bulkNotice}</span>
          <button
            type="button"
            onClick={() => setBulkNotice(null)}
            className="font-semibold text-emerald-800 hover:underline cursor-pointer"
          >
            ปิด
          </button>
        </div>
      )}

      {csvImportOpen && (
        <SpreadsheetImportModal
          target="affiliate"
          onClose={() => setCsvImportOpen(false)}
          onConfirm={(imported) =>
            handleImportAffiliateCsv(imported as AffiliatePartnerItem[])
          }
          onMoveTarget={() => setCsvImportOpen(false)}
        />
      )}

      <div className="flex flex-wrap gap-2">
        {(
          [
            ['ALL', 'ทั้งหมด'],
            ['PENDING_LINK', 'รออนุมัติลิงก์'],
            ['ACTIVE', 'เปิดลิงก์แล้ว'],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            data-testid={`affiliate-filter-${id}`}
            onClick={() => setFilter(id)}
            className={`px-3.5 py-1.5 text-xs font-semibold rounded-xl border transition-colors cursor-pointer ${
              filter === id
                ? 'bg-blue-600 text-white border-blue-600 shadow-xs'
                : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50 hover:text-[#0F244A]'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {formOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={editingId ? 'แก้ไขสินค้าแนะนำ Affiliate' : 'เพิ่มสินค้าแนะนำ Affiliate'}
          className="fixed inset-0 z-[100] bg-slate-950/60 flex items-center justify-center p-4"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setFormOpen(false);
          }}
        >
          <form
            onSubmit={handleSaveItem}
            className="w-full max-w-2xl max-h-[90vh] overflow-y-auto bg-white border border-slate-200 rounded-2xl shadow-2xl overflow-hidden"
          >
            <div className="sticky top-0 z-10 flex items-center justify-between gap-2 bg-slate-900 text-white px-5 py-3.5">
              <h4 className="font-display text-sm sm:text-base font-bold">
                {editingId ? 'แก้ไขรายการสินค้าแนะนำ' : 'เพิ่มสินค้า/ร้านแนะนำ'}
              </h4>
              <button
                type="button"
                onClick={() => setFormOpen(false)}
                aria-label="ปิดหน้าต่าง"
                className="p-1.5 rounded-lg text-slate-300 hover:bg-slate-800 hover:text-white"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>

            <div className="p-5 space-y-4">
              {/* Image Preview + URL + Upload (max 640px, quality 0.72) */}
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 space-y-3">
                <div className="flex items-start gap-3.5">
                  <div className="w-20 h-20 rounded-xl bg-white border border-slate-200 overflow-hidden flex items-center justify-center shrink-0">
                    {draft.imageUrl.trim() && !draftPreviewBroken ? (
                      <img
                        src={draft.imageUrl.trim()}
                        alt={draft.title || 'พรีวิวรูปสินค้า'}
                        loading="lazy"
                        referrerPolicy="no-referrer"
                        onError={() => setDraftPreviewBroken(true)}
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <ShoppingBag className="w-7 h-7 text-slate-400" aria-hidden="true" />
                    )}
                  </div>
                  <div className="flex-1 min-w-0 space-y-2">
                    <label className="block text-xs font-semibold text-slate-700">
                      รูปสินค้า (วางลิงก์ https://... หรืออัปโหลดจากมือถือ/คอม)
                    </label>
                    <input
                      value={draft.imageUrl}
                      onChange={(e) => {
                        setDraft({ ...draft, imageUrl: e.target.value });
                        setDraftPreviewBroken(false);
                        setImageSummary(null);
                      }}
                      placeholder="https://cf.shopee.co.th/file/..."
                      className="w-full px-3 py-2 text-xs sm:text-sm bg-white border border-slate-300 rounded-lg"
                    />
                    <div className="flex flex-wrap items-center gap-2">
                      <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold cursor-pointer transition-colors">
                        <Upload className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>อัปโหลดรูป (ย่อสูงสุด 640px)</span>
                        <input
                          type="file"
                          accept="image/*"
                          onChange={handleImageUpload}
                          className="hidden"
                        />
                      </label>
                      {draft.imageUrl.trim() && (
                        <button
                          type="button"
                          onClick={() => {
                            setDraft({ ...draft, imageUrl: '' });
                            setDraftPreviewBroken(false);
                            setImageSummary(null);
                          }}
                          className="px-2.5 py-1.5 rounded-lg text-xs font-semibold text-red-700 bg-red-50 hover:bg-red-100 border border-red-200"
                        >
                          ลบรูป
                        </button>
                      )}
                    </div>
                  </div>
                </div>
                {imageSummary && (
                  <p className="text-[11px] font-medium text-emerald-700">{imageSummary}</p>
                )}
                {imageError && <p className="text-xs text-red-700">{imageError}</p>}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <input
                  value={draft.title}
                  onChange={(e) => setDraft({ ...draft, title: e.target.value })}
                  placeholder="ชื่อสินค้า / อุปกรณ์"
                  className="px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
                <input
                  value={draft.shopName}
                  onChange={(e) => setDraft({ ...draft, shopName: e.target.value })}
                  placeholder="ชื่อร้านค้าบน Shopee / Lazada"
                  className="px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
                <select
                  value={draft.platform}
                  onChange={(e) =>
                    setDraft({ ...draft, platform: e.target.value as AffiliatePlatform })
                  }
                  className="px-3 py-2 text-sm border border-slate-300 rounded-lg"
                >
                  <option value="SHOPEE">Shopee</option>
                  <option value="LAZADA">Lazada</option>
                </select>
                <input
                  value={draft.category}
                  onChange={(e) => setDraft({ ...draft, category: e.target.value })}
                  placeholder="หมวดหมู่"
                  className="px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
                <input
                  value={draft.priceHint}
                  onChange={(e) => setDraft({ ...draft, priceHint: e.target.value })}
                  placeholder="ราคาอ้างอิง เช่น ฿290 – ฿450"
                  className="px-3 py-2 text-sm border border-slate-300 rounded-lg sm:col-span-2"
                />
              </div>
              <textarea
                value={draft.specNote}
                onChange={(e) => setDraft({ ...draft, specNote: e.target.value })}
                placeholder="เหตุผลที่ช่างแนะนำ / สเปกสำคัญ"
                rows={3}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
              <input
                value={draft.affiliateUrl}
                onChange={(e) => setDraft({ ...draft, affiliateUrl: e.target.value })}
                placeholder="ลิงก์รับค่าคอม (ว่างไว้ระหว่างรออนุมัติ)"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
              <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700">
                <input
                  type="checkbox"
                  checked={draft.isVisible}
                  onChange={(e) =>
                    setDraft({ ...draft, isVisible: e.target.checked })
                  }
                />
                แสดงรายการนี้บนหน้าเว็บ
              </label>
              {formError && <p className="text-xs text-red-700">{formError}</p>}
              <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setFormOpen(false)}
                  className="px-4 py-2 text-xs font-semibold text-slate-600 border border-slate-300 rounded-lg hover:bg-slate-50"
                >
                  ยกเลิก
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 text-xs font-semibold text-white bg-navy-900 hover:bg-navy-800 rounded-lg"
                >
                  บันทึก
                </button>
              </div>
            </div>
          </form>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
        {visibleItems.map((item) => {
          const imgKey = `${item.id}:${item.imageUrl || ''}`;
          return (
          <article
            key={item.id}
            data-testid={`owner-affiliate-card-${item.id}`}
            className="bg-white border border-slate-200 rounded-xl p-4 space-y-3"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-start gap-3 min-w-0">
                <button
                  type="button"
                  onClick={() => openEdit(item)}
                  title="แตะเพื่อเปลี่ยนรูปหรือแก้ไขรายการ"
                  className="w-14 h-14 rounded-lg bg-slate-100 border border-slate-200 overflow-hidden flex items-center justify-center shrink-0 hover:border-amber-400 transition-colors cursor-pointer"
                >
                  {item.imageUrl && !brokenImages[imgKey] ? (
                    <img
                      src={item.imageUrl}
                      alt={item.title}
                      loading="lazy"
                      referrerPolicy="no-referrer"
                      onError={() =>
                        setBrokenImages((prev) => ({ ...prev, [imgKey]: true }))
                      }
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <ShoppingBag className="w-5 h-5 text-slate-400" aria-hidden="true" />
                  )}
                </button>
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-blue-800 truncate">{item.category}</p>
                  <h4 className="text-sm font-bold text-navy-900 line-clamp-2">{item.title}</h4>
                  <p className="text-xs text-slate-600 truncate">
                    {item.shopName} · {item.platform}
                    {item.priceHint ? ` · ${item.priceHint}` : ''}
                  </p>
                </div>
              </div>
              <span
                className={`px-2.5 py-1 text-[11px] font-bold rounded-full shrink-0 ${
                  item.status === 'ACTIVE'
                    ? 'bg-emerald-50 text-emerald-700'
                    : 'bg-amber-50 text-amber-700'
                }`}
              >
                {item.status === 'ACTIVE' ? 'เปิดลิงก์แล้ว' : 'รออนุมัติลิงก์'}
              </span>
            </div>
            {item.status === 'PENDING_LINK' && (
              <button
                type="button"
                data-testid={`affiliate-link-btn-${item.id}`}
                onClick={() => {
                  setLinkEditingId(item.id);
                  setLinkDraft('');
                  setLinkError(null);
                }}
                className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-xl shadow-xs transition-colors cursor-pointer"
              >
                <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                <span>วางลิงก์รับค่าคอม</span>
              </button>
            )}
            {linkEditingId === item.id && (
              <form onSubmit={handleSaveLink} className="space-y-2">
                <input
                  value={linkDraft}
                  onChange={(e) => setLinkDraft(e.target.value)}
                  placeholder="วางลิงก์ Shopee / Lazada"
                  className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 bg-slate-50/70 focus:bg-white focus:border-blue-500 focus:outline-none"
                />
                {linkError && <p className="text-xs text-red-700">{linkError}</p>}
                <button
                  type="submit"
                  className="w-full sm:w-auto px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-xl cursor-pointer"
                >
                  บันทึก
                </button>
              </form>
            )}
            <div className="flex flex-wrap gap-2 pt-1">
              <button
                type="button"
                onClick={() => openEdit(item)}
                className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-xl cursor-pointer"
              >
                <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                แก้ไข
              </button>
              <button
                type="button"
                onClick={() => toggleVisibility(item.id)}
                className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-xl cursor-pointer"
              >
                {item.isVisible ? (
                  <EyeOff className="w-3.5 h-3.5" aria-hidden="true" />
                ) : (
                  <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                )}
                {item.isVisible ? 'ปิดแสดงผล' : 'เปิดแสดงผล'}
              </button>
              <button
                type="button"
                onClick={() => setPendingDeleteAffiliate(item)}
                className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-red-700 bg-red-50 hover:bg-red-100 rounded-xl cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                ลบ
              </button>
            </div>
          </article>
          );
        })}
      </div>

      <ConfirmActionModal
        open={Boolean(pendingDeleteAffiliate)}
        title="ยืนยันการลบร้านแนะนำ Affiliate"
        description={
          pendingDeleteAffiliate
            ? `ต้องการลบ "${pendingDeleteAffiliate.title}" ออกจากรายการร้านแนะนำใช่หรือไม่?`
            : ''
        }
        confirmLabel="ยืนยันลบรายการ"
        tone="danger"
        onConfirm={() => {
          if (!pendingDeleteAffiliate) return;
          onUpdateItems(
            items.filter((entry) => entry.id !== pendingDeleteAffiliate.id)
          );
          setBulkNotice(`ลบ "${pendingDeleteAffiliate.title}" เรียบร้อยแล้ว`);
          setPendingDeleteAffiliate(null);
        }}
        onCancel={() => setPendingDeleteAffiliate(null)}
      />
    </div>
  );
}

/* ============================================================================
   TAB 2: QUOTATIONS BUILDER (One-Time License vs Monthly SaaS)
   ============================================================================ */

interface QuotationsTabProps {
  quotations: QuotationItem[];
  onAddQuotation: (draft: QuotationDraft) => { ok: boolean; error?: string };
  onUpdateStatus: (id: string, status: QuotationStatus) => void;
  onDeleteQuotation: (id: string) => void;
  onOpenQuotationDoc: (id: string) => void;
  onOpenAgreementFromQuotation: (q: QuotationItem) => void;
}

function makeEmptyQuotationDraft(): QuotationDraft {
  return {
    clientName: '',
    clientContact: '',
    projectTitle: 'ระบบแจ้งซ่อมอาคาร, คลังอะไหล่ และแจ้งเตือน LINE OA',
    scopeSummary:
      'ระบบ Web App ใช้งานบนมือถือและคอมพิวเตอร์, บันทึกงานซ่อม/PM, ตัดสต็อกอะไหล่ และแจ้งเตือนผ่าน LINE OA',
    oneTimePriceThb: 18500,
    monthlyFeeThb: 3500,
    monthlySetupFeeThb: 2500,
    validDays: 15,
    optionFocus: 'BOTH',
    status: 'DRAFT',
    notes:
      'แบบขายขาดรวมติดตั้งบนบัญชีลูกค้า + ประกันแก้บั๊ก 30 วัน / แบบรายเดือนรวมดูแลความเสถียรตลอดสัญญา',
  };
}

const QUOTATION_STATUS_LABELS: Record<QuotationStatus, string> = {
  DRAFT: 'ฉบับร่าง',
  SENT: 'ส่งลูกค้าแล้ว',
  ACCEPTED: 'ตกลงสั่งซื้อ',
};

export function QuotationsTab({
  quotations,
  onAddQuotation,
  onUpdateStatus,
  onDeleteQuotation,
  onOpenQuotationDoc,
  onOpenAgreementFromQuotation,
}: QuotationsTabProps) {
  const [formOpen, setFormOpen] = useState(false);
  const [draft, setDraft] = useState<QuotationDraft>(() => makeEmptyQuotationDraft());
  const [error, setError] = useState<string | null>(null);
  const [appliedPresetId, setAppliedPresetId] = useState<string | null>(null);
  const [convertingLeadRef, setConvertingLeadRef] = useState<string | null>(null);

  const leadCount = quotations.filter((q) => q.stage === 'LEAD').length;

  const handleConvertLeadToOfficial = (lead: QuotationItem) => {
    setDraft({
      clientName: lead.clientName,
      clientContact: lead.clientContact,
      projectTitle: lead.projectTitle,
      scopeSummary: lead.scopeSummary,
      oneTimePriceThb: lead.oneTimePriceThb,
      monthlyFeeThb: lead.monthlyFeeThb,
      monthlySetupFeeThb: lead.monthlySetupFeeThb || 0,
      validDays: lead.validDays || 15,
      optionFocus: lead.optionFocus,
      status: 'DRAFT',
      notes: `อ้างอิงใบประเมินเบื้องต้น ${lead.docNumber}${lead.priceRangeDisplay ? ` (${lead.priceRangeDisplay})` : ''} · ยืนยันราคาสุทธิแล้ว`,
      stage: 'OFFICIAL',
    });
    setConvertingLeadRef(lead.docNumber);
    setAppliedPresetId(null);
    setError(null);
    setFormOpen(true);
    window.setTimeout(() => {
      document.getElementById('qt-client-name')?.scrollIntoView({
        behavior: 'smooth',
        block: 'center',
      });
    }, 60);
  };

  const applyBillingPreset = (preset: OwnerBillingPreset) => {
    setDraft((prev) => ({
      ...prev,
      projectTitle: preset.projectTitle,
      scopeSummary: preset.scopeSummary,
      oneTimePriceThb: preset.oneTimePriceThb,
      monthlyFeeThb: preset.monthlyFeeThb,
      monthlySetupFeeThb: preset.monthlySetupFeeThb,
      optionFocus: preset.optionFocus,
      notes: preset.notes,
      stage: 'OFFICIAL',
    }));
    setAppliedPresetId(preset.id);
    setError(null);
    setFormOpen(true);
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const res = onAddQuotation({ ...draft, stage: 'OFFICIAL' });
    if (!res.ok) {
      setError(res.error || 'กรุณาตรวจสอบข้อมูลใบเสนอราคา');
      return;
    }
    setError(null);
    setAppliedPresetId(null);
    setConvertingLeadRef(null);
    setDraft(makeEmptyQuotationDraft());
    setFormOpen(false);
  };

  return (
    <div data-testid="owner-tab-quotations" className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="font-display text-base font-semibold text-navy-900">
              คลังใบเสนอราคา (Quotation Builder · ขายขาด vs รายเดือน)
            </h3>
            {leadCount > 0 && (
              <span
                data-testid="quotations-lead-badge"
                className="inline-flex items-center px-2 py-0.5 text-[11px] font-bold text-white bg-red-600 rounded-full tabular-nums"
              >
                LEAD ใหม่ {leadCount}
              </span>
            )}
          </div>
          <p className="text-xs text-slate-600 mt-0.5">
            สร้างใบเสนอราคาเปรียบเทียบแพ็กเกจขายขาดโค้ดกับแบบดูแลรายเดือน หรือดึงคำขอประเมินราคา (LEAD) จากหน้าเว็บมาออกใบเสนอราคาตัวจริงพร้อม QR มัดจำได้ทันที
          </p>
        </div>

        <button
          type="button"
          data-testid="toggle-quotation-form-btn"
          onClick={() => {
            setFormOpen((prev) => !prev);
            setError(null);
          }}
          className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-navy-900 rounded-lg hover:bg-navy-800 transition-colors whitespace-nowrap"
        >
          <Plus className="w-3.5 h-3.5" aria-hidden="true" />
          <span>{formOpen ? 'ซ่อนฟอร์มใบเสนอราคา' : 'สร้างใบเสนอราคาใหม่'}</span>
        </button>
      </div>

      {/* Quick 1-Click Standard Service Package Presets */}
      <div
        data-testid="quotation-service-presets"
        className="bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-2.5"
      >
        <p className="text-xs font-semibold text-navy-900">
          เลือกจากแพ็กเกจบริการมาตรฐาน (กดเพื่อดึงชื่อบริการและราคาลงใบเสนอราคาทันที)
        </p>
        <div className="flex flex-wrap gap-2">
          {OWNER_BILLING_PRESETS.map((preset) => {
            const active = appliedPresetId === preset.id && formOpen;
            return (
              <button
                key={preset.id}
                type="button"
                data-testid={`qt-preset-btn-${preset.id}`}
                onClick={() => applyBillingPreset(preset)}
                className={`px-3 py-1.5 text-xs font-semibold rounded-lg border transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-navy-900 text-white border-navy-900'
                    : 'bg-white text-navy-900 border-slate-300 hover:bg-slate-100'
                }`}
              >
                {preset.shortLabel}
              </button>
            );
          })}
        </div>
      </div>

      {formOpen && (
        <form
          onSubmit={handleSubmit}
          data-testid="quotation-builder-form"
          className="bg-white border border-slate-300 rounded-xl p-6 space-y-4"
          noValidate
        >
          {convertingLeadRef && (
            <div className="p-3 rounded-lg bg-blue-50 border border-blue-200 text-xs text-blue-900 flex items-center justify-between gap-2">
              <span>
                กำลังดึงข้อมูลจากคำขอประเมินราคา <strong>{convertingLeadRef}</strong> — ระบุราคาสุทธิที่ตกลงแล้วกดบันทึกเพื่อออกใบเสนอราคาตัวจริง + QR มัดจำได้เลยครับ
              </span>
              <button
                type="button"
                onClick={() => setConvertingLeadRef(null)}
                className="text-blue-700 font-semibold hover:underline shrink-0"
              >
                ปิดแถบ
              </button>
            </div>
          )}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label
                htmlFor="qt-client-name"
                className="block text-xs font-semibold text-slate-700 mb-1.5"
              >
                ชื่อลูกค้า / อาคาร / นิติบุคคล *
              </label>
              <input
                id="qt-client-name"
                type="text"
                required
                value={draft.clientName}
                onChange={(e) =>
                  setDraft((prev) => ({ ...prev, clientName: e.target.value }))
                }
                placeholder="เช่น นิติบุคคลอาคารชุด เดอะสกาย"
                className="w-full px-3.5 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-700"
              />
            </div>

            <div>
              <label
                htmlFor="qt-client-contact"
                className="block text-xs font-semibold text-slate-700 mb-1.5"
              >
                ชื่อผู้ติดต่อ / ตำแหน่ง
              </label>
              <input
                id="qt-client-contact"
                type="text"
                value={draft.clientContact}
                onChange={(e) =>
                  setDraft((prev) => ({ ...prev, clientContact: e.target.value }))
                }
                placeholder="เช่น ผู้จัดการอาคาร / ฝ่ายจัดซื้อ"
                className="w-full px-3.5 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-700"
              />
            </div>

            <div className="md:col-span-2">
              <label
                htmlFor="qt-project-title"
                className="block text-xs font-semibold text-slate-700 mb-1.5"
              >
                ชื่อระบบ / หัวข้อโครงการ *
              </label>
              <input
                id="qt-project-title"
                type="text"
                required
                value={draft.projectTitle}
                onChange={(e) =>
                  setDraft((prev) => ({ ...prev, projectTitle: e.target.value }))
                }
                className="w-full px-3.5 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-700"
              />
            </div>

            <div className="md:col-span-2">
              <label
                htmlFor="qt-scope"
                className="block text-xs font-semibold text-slate-700 mb-1.5"
              >
                ขอบเขตงานที่ส่งมอบ
              </label>
              <textarea
                id="qt-scope"
                rows={2}
                value={draft.scopeSummary}
                onChange={(e) =>
                  setDraft((prev) => ({ ...prev, scopeSummary: e.target.value }))
                }
                className="w-full px-3.5 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-700"
              />
            </div>

            <div>
              <label
                htmlFor="qt-onetime-price"
                className="block text-xs font-semibold text-slate-700 mb-1.5"
              >
                ราคาขายขาดซอร์สโค้ด (บาท)
              </label>
              <input
                id="qt-onetime-price"
                type="number"
                min={0}
                step={500}
                value={draft.oneTimePriceThb}
                onChange={(e) =>
                  setDraft((prev) => ({
                    ...prev,
                    oneTimePriceThb: Number(e.target.value),
                  }))
                }
                className="w-full px-3.5 py-2 text-sm font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-700"
              />
            </div>

            <div>
              <label
                htmlFor="qt-monthly-fee"
                className="block text-xs font-semibold text-slate-700 mb-1.5"
              >
                ค่าบริการดูแลรายเดือน (บาท/เดือน)
              </label>
              <input
                id="qt-monthly-fee"
                type="number"
                min={0}
                step={100}
                value={draft.monthlyFeeThb}
                onChange={(e) =>
                  setDraft((prev) => ({
                    ...prev,
                    monthlyFeeThb: Number(e.target.value),
                  }))
                }
                className="w-full px-3.5 py-2 text-sm font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-700"
              />
            </div>

            <div>
              <label
                htmlFor="qt-setup-fee"
                className="block text-xs font-semibold text-slate-700 mb-1.5"
              >
                ค่าติดตั้งเริ่มต้นแบบรายเดือน (บาท)
              </label>
              <input
                id="qt-setup-fee"
                type="number"
                min={0}
                step={500}
                value={draft.monthlySetupFeeThb}
                onChange={(e) =>
                  setDraft((prev) => ({
                    ...prev,
                    monthlySetupFeeThb: Number(e.target.value),
                  }))
                }
                className="w-full px-3.5 py-2 text-sm font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-700"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label
                  htmlFor="qt-focus"
                  className="block text-xs font-semibold text-slate-700 mb-1.5"
                >
                  รูปแบบแพ็กเกจในใบเสนอราคา
                </label>
                <select
                  id="qt-focus"
                  value={draft.optionFocus}
                  onChange={(e) =>
                    setDraft((prev) => ({
                      ...prev,
                      optionFocus: e.target.value as QuotationOptionFocus,
                    }))
                  }
                  className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-700"
                >
                  <option value="BOTH">เทียบทั้งขายขาด &amp; รายเดือน</option>
                  <option value="ONE_TIME">เฉพาะขายขาดโค้ด</option>
                  <option value="MONTHLY_SAAS">เฉพาะดูแลรายเดือน</option>
                </select>
              </div>

              <div>
                <label
                  htmlFor="qt-valid-days"
                  className="block text-xs font-semibold text-slate-700 mb-1.5"
                >
                  ยืนราคา (วัน)
                </label>
                <input
                  id="qt-valid-days"
                  type="number"
                  min={1}
                  max={180}
                  value={draft.validDays}
                  onChange={(e) =>
                    setDraft((prev) => ({
                      ...prev,
                      validDays: Number(e.target.value),
                    }))
                  }
                  className="w-full px-3 py-2 text-sm font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-700"
                />
              </div>
            </div>
          </div>

          {error && (
            <p role="alert" className="text-xs font-medium text-red-700">
              {error}
            </p>
          )}

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
            <button
              type="button"
              onClick={() => setFormOpen(false)}
              className="px-4 py-2 text-xs font-semibold text-slate-600 hover:text-navy-900"
            >
              ยกเลิก
            </button>
            <button
              type="submit"
              className="px-5 py-2 text-xs font-semibold text-white bg-navy-900 rounded-lg hover:bg-navy-800 transition-colors"
            >
              บันทึกใบเสนอราคา
            </button>
          </div>
        </form>
      )}

      {quotations.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-8 text-center text-sm text-slate-600">
          ยังไม่มีใบเสนอราคา กด &quot;สร้างใบเสนอราคาใหม่&quot; เพื่อออกเอกสารเปรียบเทียบราคาขายขาดและรายเดือน
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {quotations.map((q) => {
            const validUntil = computeDatePlusDays(q.createdDate, q.validDays);
            const isLead = q.stage === 'LEAD';
            return (
              <article
                key={q.id}
                data-testid={`quotation-card-${q.id}`}
                className={`bg-white rounded-xl p-5 flex flex-col justify-between gap-4 ${
                  isLead ? 'border-2 border-red-300' : 'border border-slate-200'
                }`}
              >
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-3 border-b border-slate-100 pb-3">
                    <div>
                      <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                        {isLead && (
                          <span className="px-1.5 py-0.5 text-[10px] font-bold text-white bg-red-600 rounded">
                            LEAD
                          </span>
                        )}
                        <span className="font-mono font-semibold text-blue-800">
                          {q.docNumber}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono">ยืนราคาถึง {validUntil}</span>
                      </div>
                      <h4 className="font-display text-base font-semibold text-navy-900 mt-1">
                        {q.clientName}
                      </h4>
                      {q.clientContact && (
                        <p className="text-xs font-mono text-blue-800 mt-0.5">
                          ติดต่อ: {q.clientContact}
                        </p>
                      )}
                      <p className="text-xs text-slate-600 mt-0.5">{q.projectTitle}</p>
                    </div>

                    <button
                      type="button"
                      onClick={() => onDeleteQuotation(q.id)}
                      aria-label={`ลบใบเสนอราคา ${q.docNumber}`}
                      className="inline-flex items-center justify-center w-8 h-8 rounded-lg border border-slate-200 text-slate-500 hover:text-red-700 hover:border-red-200 hover:bg-red-50 transition-colors shrink-0"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  {isLead && q.priceRangeDisplay ? (
                    <div className="p-3 text-xs bg-red-50/70 border border-red-200 rounded-lg space-y-1">
                      <p className="text-red-800 font-semibold">
                        ช่วงราคาประเมินเบื้องต้น: <span className="font-mono">{q.priceRangeDisplay}</span>
                      </p>
                      {q.selectedAddons && q.selectedAddons.length > 0 && (
                        <p className="text-slate-700">
                          Add-ons: {q.selectedAddons.join(' · ')}
                        </p>
                      )}
                      {q.leadRequestConfirmed && (
                        <p className="text-emerald-800 font-semibold">
                          ✓ ลูกค้ากดส่งคำขอให้ช่างยืนยันราคาจริงแล้ว
                        </p>
                      )}
                    </div>
                  ) : (
                    <div className="grid grid-cols-2 gap-3 text-xs bg-slate-50 border border-slate-200 rounded-lg p-3">
                      <div>
                        <p className="text-slate-500">ขายขาด (One-Time)</p>
                        <p className="font-mono text-base font-bold text-navy-900 tabular-nums mt-0.5">
                          {formatThb(q.oneTimePriceThb)}
                        </p>
                      </div>
                      <div>
                        <p className="text-slate-500">ดูแลรายเดือน (SaaS)</p>
                        <p className="font-mono text-base font-bold text-emerald-700 tabular-nums mt-0.5">
                          {formatThb(q.monthlyFeeThb)}/ด.
                        </p>
                      </div>
                    </div>
                  )}
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-slate-100">
                  <select
                    aria-label={`สถานะใบเสนอราคา ${q.docNumber}`}
                    value={q.status}
                    onChange={(e) =>
                      onUpdateStatus(q.id, e.target.value as QuotationStatus)
                    }
                    className="px-2.5 py-1.5 text-xs font-semibold text-slate-700 bg-slate-50 border border-slate-300 rounded-lg focus:outline-none focus:border-blue-700"
                  >
                    {(Object.keys(QUOTATION_STATUS_LABELS) as QuotationStatus[]).map(
                      (st) => (
                        <option key={st} value={st}>
                          {QUOTATION_STATUS_LABELS[st]}
                        </option>
                      )
                    )}
                  </select>

                  <div className="flex flex-wrap items-center gap-2">
                    {isLead && (
                      <button
                        type="button"
                        data-testid={`convert-lead-to-official-btn-${q.id}`}
                        onClick={() => handleConvertLeadToOfficial(q)}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-blue-800 hover:bg-blue-900 rounded-lg transition-colors whitespace-nowrap"
                      >
                        <FileText className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>ออกใบเสนอราคาตัวจริง</span>
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => onOpenAgreementFromQuotation(q)}
                      className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-navy-900 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap"
                    >
                      <FileCheck className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>สัญญาจ้าง (PDF)</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => onOpenQuotationDoc(q.id)}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-navy-900 rounded-lg hover:bg-navy-800 transition-colors whitespace-nowrap"
                    >
                      <Printer className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>พิมพ์ใบเสนอราคา (PDF)</span>
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}

/* ============================================================================
   TAB 3: MONTHLY BILLING HISTORY & INVOICE PDF
   ============================================================================ */

interface BillingHistoryTabProps {
  apps: SaasAppItem[];
  billingHistory: BillingRecord[];
  onCreateOrUpdateInvoice: (
    app: SaasAppItem,
    billingMonth: string,
    status: BillingRecordStatus,
    openPdfAfter?: boolean
  ) => void;
  onToggleBillingStatus: (record: BillingRecord) => void;
  onDeleteBillingRecord: (id: string) => void;
  onOpenInvoiceDoc: (id: string) => void;
}

export function BillingHistoryTab({
  apps,
  billingHistory,
  onCreateOrUpdateInvoice,
  onToggleBillingStatus,
  onDeleteBillingRecord,
  onOpenInvoiceDoc,
}: BillingHistoryTabProps) {
  const monthlyApps = apps.filter((a) => a.dealType === 'MONTHLY_SAAS');
  const [selectedAppId, setSelectedAppId] = useState<string>(
    monthlyApps[0]?.id || ''
  );
  const [billingMonth, setBillingMonth] = useState<string>(getCurrentYearMonth());

  const activeAppId = monthlyApps.some((a) => a.id === selectedAppId)
    ? selectedAppId
    : monthlyApps[0]?.id || '';

  const handleQuickCreateInvoice = (e: FormEvent) => {
    e.preventDefault();
    const targetApp = monthlyApps.find((a) => a.id === activeAppId);
    if (!targetApp) return;
    onCreateOrUpdateInvoice(targetApp, billingMonth, 'INVOICED', true);
  };

  return (
    <div data-testid="owner-tab-billing" className="space-y-5">
      <div>
        <h3 className="font-display text-base font-semibold text-navy-900">
          ประวัติการรับชำระรายเดือน &amp; ออกใบแจ้งหนี้ (Monthly Billing Ledger)
        </h3>
        <p className="text-xs text-slate-600 mt-0.5">
          บันทึกบิลรายเดือนอัตโนมัติเมื่อกดยืนยันรับเงิน หรือเลือกออกใบแจ้งหนี้ / ใบเสร็จรับเงิน A4 พร้อม QR ส่งสลิปทาง Line
        </p>
      </div>

      {/* Quick Issue Monthly Invoice Strip */}
      <form
        onSubmit={handleQuickCreateInvoice}
        className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col md:flex-row md:items-end gap-3"
      >
        <div className="flex-1 min-w-0">
          <label
            htmlFor="bill-app-select"
            className="block text-xs font-semibold text-slate-700 mb-1.5"
          >
            เลือกลูกค้ารายเดือน (Monthly SaaS)
          </label>
          <select
            id="bill-app-select"
            value={activeAppId}
            onChange={(e) => setSelectedAppId(e.target.value)}
            disabled={monthlyApps.length === 0}
            className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-700 disabled:bg-slate-100"
          >
            {monthlyApps.length === 0 ? (
              <option value="">ยังไม่มีโปรเจคดูแลรายเดือน</option>
            ) : (
              monthlyApps.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.companyName} — {a.appName} ({formatThb(a.monthlyFeeThb)}/ด.)
                </option>
              ))
            )}
          </select>
        </div>

        <div className="w-full md:w-44">
          <label
            htmlFor="bill-month-input"
            className="block text-xs font-semibold text-slate-700 mb-1.5"
          >
            รอบบิล (เดือน)
          </label>
          <input
            id="bill-month-input"
            type="month"
            value={billingMonth}
            onChange={(e) => setBillingMonth(e.target.value)}
            className="w-full px-3 py-2 text-sm font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-700"
          />
        </div>

        <button
          type="submit"
          disabled={monthlyApps.length === 0}
          className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 text-xs font-semibold text-white bg-navy-900 rounded-lg hover:bg-navy-800 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
        >
          <FileSpreadsheet className="w-3.5 h-3.5" aria-hidden="true" />
          <span>ออกใบแจ้งหนี้ &amp; เปิด PDF</span>
        </button>
      </form>

      {/* Billing History Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        {billingHistory.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-600">
            ยังไม่มีประวัติบิลรายเดือน กดออกใบแจ้งหนี้ด้านบนหรือกดยืนยันรับเงินที่การ์ดโปรเจครายเดือน
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                <tr>
                  <th className="py-3 px-4 font-semibold">เลขที่บิล / รอบเดือน</th>
                  <th className="py-3 px-4 font-semibold">ลูกค้า / ระบบ</th>
                  <th className="py-3 px-4 font-semibold text-right">ยอดเงิน</th>
                  <th className="py-3 px-4 font-semibold">สถานะ</th>
                  <th className="py-3 px-4 font-semibold text-right">จัดการ</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {billingHistory.map((rec) => {
                  const isPaid = rec.status === 'PAID';
                  return (
                    <tr key={rec.id} className="hover:bg-slate-50/70">
                      <td className="py-3.5 px-4 font-mono whitespace-nowrap">
                        <p className="font-semibold text-navy-900">{rec.invoiceRef}</p>
                        <p className="text-slate-500 mt-0.5">รอบ {rec.billingMonth}</p>
                      </td>
                      <td className="py-3.5 px-4">
                        <p className="font-semibold text-navy-900">{rec.companyName}</p>
                        <p className="text-slate-600 mt-0.5">{rec.appName}</p>
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono font-bold text-navy-900 tabular-nums whitespace-nowrap">
                        {formatThb(rec.amountThb)}
                      </td>
                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => onToggleBillingStatus(rec)}
                          className={`px-2.5 py-1 rounded-md font-semibold border transition-colors ${
                            isPaid
                              ? 'bg-emerald-50 text-emerald-800 border-emerald-200 hover:bg-emerald-100'
                              : 'bg-amber-50 text-amber-800 border-amber-200 hover:bg-amber-100'
                          }`}
                        >
                          {isPaid ? 'ชำระแล้ว (PAID)' : 'รอชำระ (INVOICED)'}
                        </button>
                      </td>
                      <td className="py-3.5 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => onOpenInvoiceDoc(rec.id)}
                            className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-navy-900 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors"
                          >
                            <FileText className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>พิมพ์ PDF</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => onDeleteBillingRecord(rec.id)}
                            aria-label={`ลบบิล ${rec.invoiceRef}`}
                            className="inline-flex items-center justify-center w-8 h-8 rounded-lg border border-slate-200 text-slate-500 hover:text-red-700 hover:border-red-200 hover:bg-red-50 transition-colors"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}

/* ============================================================================
   TAB 4: 7-DAY WARRANTY / MA ALERTS + EXTENSIBLE FUTURE PLANS BOARD
   ============================================================================ */

interface MaAndRoadmapTabProps {
  apps: SaasAppItem[];
  maStatusByAppId: Record<string, MaFollowUpState>;
  futurePlans: FuturePlanItem[];
  onSetMaStatus: (appId: string, state: MaFollowUpState) => void;
  onAddFuturePlan: (draft: {
    title: string;
    category: FuturePlanCategory;
    targetNote: string;
  }) => { ok: boolean; error?: string };
  onCycleFuturePlanStage: (id: string) => void;
  onDeleteFuturePlan: (id: string) => void;
}

const MA_STATE_LABELS: Record<MaFollowUpState, string> = {
  NONE: 'ยังไม่ทักลูกค้า',
  CONTACTED: 'ทักเสนอ MA แล้ว',
  RENEWED: 'ต่อสัญญา MA แล้ว',
};

const STAGE_LABELS: Record<FuturePlanStage, string> = {
  PLANNED: 'วางแผน',
  BUILDING: 'กำลังพัฒนา',
  READY: 'พร้อมขาย',
};

const STAGE_CLASSES: Record<FuturePlanStage, string> = {
  PLANNED: 'bg-slate-100 text-slate-700 border-slate-300',
  BUILDING: 'bg-blue-50 text-blue-800 border-blue-200',
  READY: 'bg-emerald-50 text-emerald-800 border-emerald-200',
};

const PLAN_CATEGORIES: FuturePlanCategory[] = [
  'ระบบใหม่',
  'บริการเสริม MA',
  'แผนการตลาด',
  'ปรับปรุงเครื่องมือ',
];

export function MaAndRoadmapTab({
  apps,
  maStatusByAppId,
  futurePlans,
  onSetMaStatus,
  onAddFuturePlan,
  onCycleFuturePlanStage,
  onDeleteFuturePlan,
}: MaAndRoadmapTabProps) {
  const alerts = getWarrantyAlerts(apps, maStatusByAppId);
  const [copiedAppId, setCopiedAppId] = useState<string | null>(null);

  const [planFormOpen, setPlanFormOpen] = useState(false);
  const [planTitle, setPlanTitle] = useState('');
  const [planCategory, setPlanCategory] = useState<FuturePlanCategory>('ระบบใหม่');
  const [planNote, setPlanNote] = useState('');
  const [planError, setPlanError] = useState<string | null>(null);

  const handleCopyMaLine = async (
    appId: string,
    app: SaasAppItem,
    warranty: ReturnType<typeof getWarrantyAlerts>[number]['warranty']
  ) => {
    const msg = buildMaRenewalLineMessage(app, warranty);
    await copyTextToClipboard(msg);
    setCopiedAppId(appId);
    window.setTimeout(() => setCopiedAppId((cur) => (cur === appId ? null : cur)), 2400);
  };

  const handlePlanSubmit = (e: FormEvent) => {
    e.preventDefault();
    const res = onAddFuturePlan({
      title: planTitle,
      category: planCategory,
      targetNote: planNote,
    });
    if (!res.ok) {
      setPlanError(res.error || 'กรุณาระบุชื่อแผนงาน');
      return;
    }
    setPlanTitle('');
    setPlanNote('');
    setPlanError(null);
    setPlanFormOpen(false);
  };

  return (
    <div data-testid="owner-tab-ma-roadmap" className="space-y-8">
      {/* Section A: 7-Day Warranty Expiry & MA Renewal Queue */}
      <div className="space-y-4">
        <div className="flex items-start gap-2.5">
          <BellRing
            className="w-4 h-4 text-amber-700 mt-1 shrink-0"
            aria-hidden="true"
          />
          <div>
            <h3 className="font-display text-base font-semibold text-navy-900">
              คิวแจ้งเตือนหมดประกันแก้บั๊ก 30 วัน &amp; เสนอต่อสัญญา MA
            </h3>
            <p className="text-xs text-slate-600 mt-0.5">
              ระบบจะแจ้งเตือนอัตโนมัติเมื่อลูกค้าซื้อขาดเหลือประกันไม่เกิน 7 วัน หรือครบกำหนดแล้ว เพื่อคัดลอกข้อความทักเสนอ MA รายปีทาง Line ได้ทันที
            </p>
          </div>
        </div>

        {alerts.length === 0 ? (
          <div className="bg-white border border-slate-200 rounded-xl p-6 text-sm text-slate-600">
            ยังไม่มีโปรเจคขายขาดโค้ดในระบบ
          </div>
        ) : (
          <div className="space-y-3">
            {alerts.map(({ app, warranty, maState, isUrgent }) => {
              const isCopied = copiedAppId === app.id;
              return (
                <article
                  key={app.id}
                  data-testid={`ma-alert-${app.id}`}
                  className={`bg-white rounded-xl p-5 border flex flex-col lg:flex-row lg:items-center justify-between gap-4 ${
                    isUrgent ? 'border-amber-300' : 'border-slate-200'
                  }`}
                >
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span className="font-semibold text-navy-900">
                        {app.companyName}
                      </span>
                      <span className="text-slate-300" aria-hidden="true">
                        ·
                      </span>
                      <span
                        className={`font-semibold ${
                          isUrgent
                            ? 'text-amber-700'
                            : warranty.state === 'EXPIRED'
                              ? 'text-slate-500'
                              : 'text-emerald-700'
                        }`}
                      >
                        {warranty.label}
                      </span>
                      <span className="text-slate-300" aria-hidden="true">
                        ·
                      </span>
                      <span className="font-mono text-slate-500">
                        สิ้นสุด {warranty.warrantyEndDate}
                      </span>
                    </div>
                    <h4 className="font-display text-sm font-semibold text-navy-900">
                      {app.appName}
                    </h4>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => handleCopyMaLine(app.id, app, warranty)}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-navy-900 rounded-lg hover:bg-navy-800 transition-colors whitespace-nowrap"
                    >
                      {isCopied ? (
                        <>
                          <Check className="w-3.5 h-3.5 text-blue-300" aria-hidden="true" />
                          <span>คัดลอกข้อความ Line แล้ว</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>คัดลอกข้อความทักเสนอ MA</span>
                        </>
                      )}
                    </button>

                    <select
                      aria-label={`สถานะการติดตาม MA ของ ${app.appName}`}
                      value={maState}
                      onChange={(e) =>
                        onSetMaStatus(app.id, e.target.value as MaFollowUpState)
                      }
                      className="px-2.5 py-2 text-xs font-semibold text-slate-700 bg-slate-50 border border-slate-300 rounded-lg focus:outline-none focus:border-blue-700"
                    >
                      {(Object.keys(MA_STATE_LABELS) as MaFollowUpState[]).map((st) => (
                        <option key={st} value={st}>
                          {MA_STATE_LABELS[st]}
                        </option>
                      ))}
                    </select>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </div>

      {/* Section B: Extensible Future Plans & Modules Board */}
      <div className="space-y-4 pt-6 border-t border-slate-200">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <Layers
              className="w-4 h-4 text-blue-800 mt-1 shrink-0"
              aria-hidden="true"
            />
            <div>
              <h3 className="font-display text-base font-semibold text-navy-900">
                แผนงานและโมดูลต่อยอดในอนาคต (Future Plans Board)
              </h3>
              <p className="text-xs text-slate-600 mt-0.5">
                พื้นที่จดไอเดียระบบใหม่ แพ็กเกจบริการเสริม หรือแผนขยายงานของเจ้าของเว็บ คลิกปุ่มสถานะเพื่อสลับขั้นความคืบหน้าได้ทันที
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => {
              setPlanFormOpen((prev) => !prev);
              setPlanError(null);
            }}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-navy-900 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{planFormOpen ? 'ซ่อนฟอร์มเพิ่มแผน' : 'เพิ่มแผนงานในอนาคต'}</span>
          </button>
        </div>

        {planFormOpen && (
          <form
            onSubmit={handlePlanSubmit}
            className="bg-white border border-slate-300 rounded-xl p-5 space-y-4"
            noValidate
          >
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div className="md:col-span-2">
                <label
                  htmlFor="plan-title"
                  className="block text-xs font-semibold text-slate-700 mb-1.5"
                >
                  ชื่อแผนงาน / โมดูลใหม่ในอนาคต *
                </label>
                <input
                  id="plan-title"
                  type="text"
                  required
                  value={planTitle}
                  onChange={(e) => setPlanTitle(e.target.value)}
                  placeholder="เช่น ระบบออกใบเสร็จค่าส่วนกลางพร้อม QR PromptPay"
                  className="w-full px-3.5 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-700"
                />
              </div>

              <div>
                <label
                  htmlFor="plan-category"
                  className="block text-xs font-semibold text-slate-700 mb-1.5"
                >
                  หมวดหมู่แผนงาน
                </label>
                <select
                  id="plan-category"
                  value={planCategory}
                  onChange={(e) =>
                    setPlanCategory(e.target.value as FuturePlanCategory)
                  }
                  className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-700"
                >
                  {PLAN_CATEGORIES.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
              </div>

              <div className="md:col-span-3">
                <label
                  htmlFor="plan-note"
                  className="block text-xs font-semibold text-slate-700 mb-1.5"
                >
                  รายละเอียด / เป้าหมายราคาหรือกลุ่มลูกค้า
                </label>
                <input
                  id="plan-note"
                  type="text"
                  value={planNote}
                  onChange={(e) => setPlanNote(e.target.value)}
                  placeholder="เช่น ขายคู่กับระบบแจ้งซ่อมสำหรับคอนโด 100–300 ยูนิต"
                  className="w-full px-3.5 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-700"
                />
              </div>
            </div>

            {planError && (
              <p role="alert" className="text-xs font-medium text-red-700">
                {planError}
              </p>
            )}

            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setPlanFormOpen(false)}
                className="px-4 py-2 text-xs font-semibold text-slate-600 hover:text-navy-900"
              >
                ยกเลิก
              </button>
              <button
                type="submit"
                className="px-4 py-2 text-xs font-semibold text-white bg-navy-900 rounded-lg hover:bg-navy-800 transition-colors"
              >
                บันทึกแผนงาน
              </button>
            </div>
          </form>
        )}

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {futurePlans.map((plan) => (
            <article
              key={plan.id}
              data-testid={`future-plan-${plan.id}`}
              className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between gap-4"
            >
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="font-semibold text-blue-800">{plan.category}</span>
                  <button
                    type="button"
                    onClick={() => onDeleteFuturePlan(plan.id)}
                    aria-label={`ลบแผนงาน ${plan.title}`}
                    className="inline-flex items-center justify-center w-7 h-7 rounded-md text-slate-400 hover:text-red-700 hover:bg-red-50 transition-colors"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
                <h4 className="font-display text-sm font-semibold text-navy-900 leading-snug">
                  {plan.title}
                </h4>
                {plan.targetNote && (
                  <p className="text-xs text-slate-600 leading-relaxed">
                    {plan.targetNote}
                  </p>
                )}
              </div>

              <div className="pt-3 border-t border-slate-100 flex items-center justify-between gap-2">
                <span className="font-mono text-[11px] text-slate-400">
                  {plan.createdAt}
                </span>
                <button
                  type="button"
                  onClick={() => onCycleFuturePlanStage(plan.id)}
                  title="คลิกเพื่อเปลี่ยนขั้นความคืบหน้า"
                  className={`px-2.5 py-1 text-xs font-semibold rounded-md border transition-colors ${STAGE_CLASSES[plan.stage]}`}
                >
                  {STAGE_LABELS[plan.stage]}
                </button>
              </div>
            </article>
          ))}
        </div>
      </div>
    </div>
  );
}

/* ============================================================================
   TAB 6: IN-APP SYSTEM MANAGEMENT, PASSWORD & PROFILE SETTINGS (100% LOCAL)
   ============================================================================ */

interface SystemSettingsTabProps {
  profile: ProfileData;
  customResumeFileName?: string;
  backupReminder?: BackupReminderInfo;
  liveStatsEndpoint?: string;
  onSaveLiveStatsEndpoint: (url: string) => { ok: boolean; error?: string };
  motoApiUrl?: string;
  motoSheetName?: string;
  motoSheetUrl?: string;
  motoSecretKey: string;
  onSaveMotoApiConfig: (
    url: string,
    secretKey: string,
    sheetName?: string,
    sheetUrl?: string
  ) => Promise<{ ok: boolean; message: string }>;
  onUpdateMotoSheetMeta: (sheetName: string, sheetUrl: string) => void;
  onRotateMotoSecretKey: (
    currentKey: string,
    newKey: string,
    confirmKey: string
  ) => Promise<{ ok: boolean; message: string; appliedSecretKey?: string }>;
  onPullMotoSync?: () => Promise<{ ok: boolean; message: string }>;
  onImportMotorcycles?: (
    items: MotorcycleItem[]
  ) => { ok: boolean; error?: string };
  onChangePassword: (
    currentPw: string,
    newPw: string,
    confirmPw: string
  ) => Promise<{ ok: boolean; error?: string }> | { ok: boolean; error?: string };
  onUpdateProfile: (draft: ProfileOverrides) => { ok: boolean; error?: string };
  onUploadResumePdf: (dataUrl: string, fileName: string) => void;
  onClearResumePdf: () => void;
  onExportStandaloneHtml: () => Promise<void> | void;
  onExportBackupJson: () => void;
  onImportBackupJson: (event: ChangeEvent<HTMLInputElement>) => void;
  onLockOwnerMode: () => void;
  onResetSystemData: () => void;
  sectionFilter?: 'all' | 'integrations' | 'stats_only' | 'backup_security' | 'profile';
  activeOwnerSecretKey?: string;
}

export function SystemSettingsTab({
  profile,
  customResumeFileName,
  backupReminder,
  liveStatsEndpoint,
  onSaveLiveStatsEndpoint,
  motoApiUrl,
  motoSheetName,
  motoSheetUrl,
  motoSecretKey,
  onSaveMotoApiConfig,
  onUpdateMotoSheetMeta,
  onRotateMotoSecretKey,
  onPullMotoSync,
  onImportMotorcycles,
  onChangePassword,
  onUpdateProfile,
  onUploadResumePdf,
  onClearResumePdf,
  onExportStandaloneHtml,
  onExportBackupJson,
  onImportBackupJson,
  onResetSystemData,
  sectionFilter = 'all',
  activeOwnerSecretKey = '',
}: SystemSettingsTabProps) {
  const showBackupSecurity = sectionFilter === 'all' || sectionFilter === 'backup_security';
  const showStats = sectionFilter === 'all' || sectionFilter === 'integrations' || sectionFilter === 'stats_only';
  const showIntegrations = sectionFilter === 'all' || sectionFilter === 'integrations';
  const showProfile = sectionFilter === 'all' || sectionFilter === 'profile';
  // Live Stats Read-Only Endpoint state
  const [statsUrl, setStatsUrl] = useState(liveStatsEndpoint || '');
  const [statsMsg, setStatsMsg] = useState<string | null>(null);
  const [statsErr, setStatsErr] = useState<string | null>(null);

  // Motorcycle GAS Backend state
  const [motoUrlInput, setMotoUrlInput] = useState(motoApiUrl || '');
  const [motoSheetNameInput, setMotoSheetNameInput] = useState(motoSheetName || '');
  const [motoSheetUrlInput, setMotoSheetUrlInput] = useState(motoSheetUrl || '');
  const [motoSecretInput, setMotoSecretInput] = useState(motoSecretKey || '');
  const [showMotoSecret, setShowMotoSecret] = useState(false);
  const [savingMotoApi, setSavingMotoApi] = useState(false);
  const [motoApiNotice, setMotoApiNotice] = useState<string | null>(null);
  const [motoApiError, setMotoApiError] = useState<string | null>(null);
  const [copiedMotoCodeGs, setCopiedMotoCodeGs] = useState(false);
  const [motoRotateOpen, setMotoRotateOpen] = useState(false);
  const [motoRotateCurrent, setMotoRotateCurrent] = useState('');
  const [motoRotateNew, setMotoRotateNew] = useState('');
  const [motoRotateConfirm, setMotoRotateConfirm] = useState('');
  const [motoRotateBusy, setMotoRotateBusy] = useState(false);
  const [pullingMotoSheets, setPullingMotoSheets] = useState(false);
  const [motoRotateCopied, setMotoRotateCopied] = useState(false);
  const [motoRotateMsg, setMotoRotateMsg] = useState<string | null>(null);
  const [motoRotateErr, setMotoRotateErr] = useState<string | null>(null);

  const motoCodeGsSource = generateMotorcycleBackendCodeGs();

  // Password Change state
  const [currentPw, setCurrentPw] = useState('');
  const [newPw, setNewPw] = useState('');
  const [confirmPw, setConfirmPw] = useState('');
  const [showPw, setShowPw] = useState(false);
  const [pwSuccess, setPwSuccess] = useState<string | null>(null);
  const [pwError, setPwError] = useState<string | null>(null);

  // Public Profile Editor state
  const [fullName, setFullName] = useState(profile.fullName);
  const [yearsExperience, setYearsExperience] = useState(profile.yearsExperience);
  const [phoneDisplay, setPhoneDisplay] = useState(profile.phoneDisplay);
  const [lineId, setLineId] = useState(profile.lineId);
  const [email, setEmail] = useState(profile.email);
  const [headlinePitch, setHeadlinePitch] = useState(profile.headlinePitch);
  const [profileSuccess, setProfileSuccess] = useState<string | null>(null);
  const [profileError, setProfileError] = useState<string | null>(null);

  // System Tools state
  const [exportingHtml, setExportingHtml] = useState(false);
  const [testingLineNotify, setTestingLineNotify] = useState(false);
  const [toolsNotice, setToolsNotice] = useState<string | null>(null);
  const [confirmResetStep, setConfirmResetStep] = useState(false);
  const [resetSecretInput, setResetSecretInput] = useState('');
  const [resetSecretError, setResetSecretError] = useState<string | null>(null);

  useEffect(() => {
    setStatsUrl(liveStatsEndpoint || '');
  }, [liveStatsEndpoint]);

  useEffect(() => {
    setMotoUrlInput(motoApiUrl || '');
  }, [motoApiUrl]);

  useEffect(() => {
    setMotoSheetNameInput(motoSheetName || '');
  }, [motoSheetName]);

  useEffect(() => {
    if (motoSheetUrl) {
      setMotoSheetUrlInput(motoSheetUrl);
    }
  }, [motoSheetUrl]);

  useEffect(() => {
    setMotoSecretInput(motoSecretKey || '');
  }, [motoSecretKey]);

  useEffect(() => {
    setFullName(profile.fullName);
    setYearsExperience(profile.yearsExperience);
    setPhoneDisplay(profile.phoneDisplay);
    setLineId(profile.lineId);
    setEmail(profile.email);
    setHeadlinePitch(profile.headlinePitch);
  }, [
    profile.fullName,
    profile.yearsExperience,
    profile.phoneDisplay,
    profile.lineId,
    profile.email,
    profile.headlinePitch,
  ]);

  const handlePasswordSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const res = await onChangePassword(currentPw, newPw, confirmPw);
    if (!res.ok) {
      setPwError(res.error || 'ไม่สามารถเปลี่ยนรหัส PIN ได้');
      setPwSuccess(null);
      return;
    }
    setCurrentPw('');
    setNewPw('');
    setConfirmPw('');
    setPwError(null);
    setPwSuccess('เปลี่ยนรหัส PIN 6 หลักเจ้าของเว็บเรียบร้อยแล้ว (ใช้รหัสใหม่นี้ในครั้งถัดไป)');
  };

  const handleProfileSubmit = (e: FormEvent) => {
    e.preventDefault();
    const res = onUpdateProfile({
      fullName,
      yearsExperience,
      phoneDisplay,
      lineId,
      email,
      headlinePitch,
    });
    if (!res.ok) {
      setProfileError(res.error || 'กรุณาตรวจสอบข้อมูลหน้าเว็บ');
      setProfileSuccess(null);
      return;
    }
    setProfileError(null);
    setProfileSuccess(
      'บันทึกข้อมูลหน้าเว็บแล้ว อัปเดตบนหน้าแรก ช่องทางติดต่อ QR Code และเอกสาร PDF ทันที'
    );
  };

  const handleResumeUpload = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    if (file.type !== 'application/pdf') {
      setToolsNotice('รองรับเฉพาะไฟล์เอกสาร .pdf เท่านั้น');
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setToolsNotice('ไฟล์ Resume PDF ควรมีขนาดไม่เกิน 5 MB');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string' && isSafePdfDataUrl(reader.result)) {
        onUploadResumePdf(reader.result, file.name);
        setToolsNotice(`แนบไฟล์ Resume "${file.name}" เรียบร้อยแล้ว`);
      } else {
        setToolsNotice('ไฟล์ PDF ไม่ถูกต้อง กรุณาลองใหม่อีกครั้ง');
      }
    };
    reader.readAsDataURL(file);
  };

  const handleExportHtml = async () => {
    setExportingHtml(true);
    setToolsNotice(null);
    try {
      await onExportStandaloneHtml();
      setToolsNotice(
        'ส่งออกไฟล์ HTML หน้าเดียวแบบ Read-Only (portfolio-sophonwit-mep.html) เรียบร้อยแล้ว ไม่มีข้อมูลโหมดเจ้าของเว็บติดออกไป'
      );
    } catch {
      setToolsNotice('ไม่สามารถส่งออกไฟล์ HTML ได้ กรุณาลองใหม่อีกครั้ง');
    } finally {
      setExportingHtml(false);
    }
  };

  const handlePullLatestMotoSheets = async () => {
    setPullingMotoSheets(true);
    setMotoApiNotice(null);
    setMotoApiError(null);
    try {
      if (motoSheetUrlInput.includes('docs.google.com/spreadsheets')) {
        if (!onImportMotorcycles) {
          setMotoApiError('ยังไม่พร้อมนำเข้าข้อมูลจากลิงก์ Google Sheets');
          return;
        }
        const csv = await fetchGoogleSheetsCsv(motoSheetUrlInput);
        const analysis = parseSpreadsheetCsv(csv, 'motorcycle');
        if (analysis.target !== 'motorcycle') {
          setMotoApiError(
            'ไฟล์นี้ไม่ใช่ข้อมูลโชว์รูมรถ กรุณาใช้ลิงก์ชีตรถ'
          );
          return;
        }
        const res = onImportMotorcycles(analysis.motorcycleItems);
        if (!res.ok) {
          setMotoApiError(res.error || 'นำข้อมูลจาก Google Sheets ไม่สำเร็จ');
          return;
        }
        setMotoApiNotice(
          `ดึงข้อมูลล่าสุด ${analysis.motorcycleItems.length} รายการจาก Google Sheets เรียบร้อยแล้ว`
        );
        return;
      }
      if (!onPullMotoSync) {
        setMotoApiError('กรุณาตั้งค่า Web App URL ก่อนดึงข้อมูล');
        return;
      }
      const res = await onPullMotoSync();
      if (res.ok) setMotoApiNotice(res.message);
      else setMotoApiError(res.message);
    } catch (err) {
      setMotoApiError(
        err instanceof Error
          ? err.message
          : 'ดึงข้อมูลล่าสุดจาก Google Sheets ไม่สำเร็จ'
      );
    } finally {
      setPullingMotoSheets(false);
    }
  };

  return (
    <div
      data-testid="owner-tab-settings"
      className="space-y-6 bg-slate-300/70 p-4 sm:p-6 rounded-xl"
    >
      {/* Section 1: Backup, Export HTML & Resume PDF */}
      {showBackupSecurity && (
      <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <div>
          <h3 className="font-display text-base font-semibold text-navy-900">
            สำรองข้อมูล ส่งออกเว็บ และไฟล์ Resume
          </h3>
          <p className="text-xs text-slate-500 mt-0.5">
            {backupReminder
              ? backupReminder.reason
              : 'ข้อมูลทั้งหมดจัดเก็บเฉพาะบนเครื่องนี้ (100% Local) แนะนำให้สำรองไฟล์ .json เป็นระยะ'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={onExportBackupJson}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-navy-900 rounded-lg hover:bg-navy-800 transition-colors whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" aria-hidden="true" />
            <span>💾 สำรองข้อมูลเว็บทั้งหมด (.json)</span>
          </button>

          <button
            type="button"
            onClick={downloadCsvTemplatesAll}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-slate-950 bg-amber-500 border border-amber-600 rounded-lg hover:bg-amber-400 transition-colors whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" aria-hidden="true" />
            <span>📄 โหลดไฟล์แม่แบบ CSV ทุกหมวด</span>
          </button>

          <label className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer transition-colors whitespace-nowrap">
            <Upload className="w-3.5 h-3.5" aria-hidden="true" />
            <span>📂 กู้คืนข้อมูลจากไฟล์ (.json)</span>
            <input
              type="file"
              accept="application/json,.json"
              onChange={onImportBackupJson}
              className="sr-only"
            />
          </label>

          <button
            type="button"
            disabled={testingLineNotify}
            data-testid="owner-test-line-notify-btn"
            onClick={async () => {
              if (testingLineNotify) return;
              setTestingLineNotify(true);
              setToolsNotice('กำลังทดสอบส่งแจ้งเตือนเข้า LINE...');
              try {
                const res = await sendLineAlertBestEffort({
                  eventId: `owner-test-${Date.now()}`,
                  eventType: 'TEST',
                  code: 'OWNER-TEST',
                  title: 'ทดสอบการเชื่อมต่อ LINE Messaging API',
                  detail: 'ส่งข้อความทดสอบจากโหมด Owner (web--main)',
                });
                if (res.ok) {
                  setToolsNotice('✅ ส่งข้อความทดสอบเข้า LINE สำเร็จแล้ว');
                } else if (res.mode === 'NOT_CONFIGURED') {
                  setToolsNotice(
                    '⚠️ Worker ยังไม่ได้ตั้งค่า LINE_CHANNEL_ACCESS_TOKEN หรือ LINE_TARGET_USER_ID (NOT_CONFIGURED)'
                  );
                } else {
                  setToolsNotice(
                    `⚠️ ส่งทดสอบเข้า LINE ไม่สำเร็จ: ${res.error || res.mode || 'กรุณาตรวจสอบการตั้งค่า Worker'}`
                  );
                }
              } finally {
                setTestingLineNotify(false);
              }
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg hover:bg-emerald-100 disabled:opacity-60 transition-colors whitespace-nowrap"
          >
            <BellRing className="w-3.5 h-3.5" aria-hidden="true" />
            <span>
              {testingLineNotify ? 'กำลังทดสอบส่ง LINE...' : 'ทดสอบส่งแจ้งเตือน LINE'}
            </span>
          </button>

          <button
            type="button"
            disabled={exportingHtml}
            onClick={handleExportHtml}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-blue-800 bg-blue-50 border border-blue-200 rounded-lg hover:bg-blue-100 disabled:opacity-60 transition-colors whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" aria-hidden="true" />
            <span>
              {exportingHtml ? 'กำลังสร้างไฟล์ .html...' : 'ส่งออกเว็บหน้าเดียว (.html)'}
            </span>
          </button>

          <label className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer transition-colors whitespace-nowrap">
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
                setToolsNotice('ลบไฟล์ Resume PDF ที่แนบไว้แล้ว');
              }}
              className="px-2.5 py-2 text-xs font-medium text-slate-500 hover:text-red-700 transition-colors whitespace-nowrap"
            >
              ล้าง PDF ({customResumeFileName})
            </button>
          )}
        </div>

        {toolsNotice && (
          <p role="status" className="text-xs font-medium text-blue-800">
            {toolsNotice}
          </p>
        )}
      </div>
      )}

      {/* Section 1.5: Live Stats Read-Only Endpoint for Portfolio */}
      {showStats && (
      <form
        onSubmit={(e) => {
          e.preventDefault();
          const res = onSaveLiveStatsEndpoint(statsUrl);
          if (!res.ok) {
            setStatsErr(res.error || 'ลิงก์ API ไม่ถูกต้อง');
            setStatsMsg(null);
            return;
          }
          setStatsErr(null);
          setStatsMsg(
            statsUrl.trim()
              ? 'บันทึกลิงก์ API สถิติผลงานแล้ว หน้าแรกจะดึงยอดงานซ่อมและงาน PM อัตโนมัติ (หากออฟไลน์จะใช้ค่าสำรอง)'
              : 'ล้างลิงก์ API แล้ว หน้าแรกจะใช้ตัวเลขผลงานสำรองจากระบบตามปกติ'
          );
        }}
        data-testid="settings-live-stats-form"
        className="bg-white border border-slate-200 rounded-xl p-6 space-y-4"
        noValidate
      >
        <div className="flex items-start gap-2.5 border-b border-slate-100 pb-4">
          <Activity className="w-4 h-4 text-blue-800 mt-1 shrink-0" aria-hidden="true" />
          <div>
            <h3 className="font-display text-base font-semibold text-navy-900">
              เชื่อมต่อสถิติผลงานจริงบนหน้า Portfolio (Live Stats Widget)
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              วางลิงก์ Read-only Endpoint (HTTPS) จากแอปงานช่าง Galaxy STAFF Service เพื่อดึงยอดงานซ่อมปิดสำเร็จและจำนวนงาน PM จริงมาแสดงอัตโนมัติ (รองรับ JSON รูปแบบ{' '}
              <code className="font-mono text-slate-700">{`{"completedRepairs":240,"pmCompleted":60}`}</code>)
            </p>
          </div>
        </div>

        <div className="space-y-3">
          <div>
            <label
              htmlFor="settings-live-stats-endpoint"
              className="block text-xs font-semibold text-slate-700 mb-1.5"
            >
              ลิงก์ API สถิติผลงาน (Read-only Endpoint)
            </label>
            <input
              id="settings-live-stats-endpoint"
              data-testid="settings-live-stats-input"
              type="url"
              value={statsUrl}
              onChange={(e) => {
                setStatsUrl(e.target.value);
                setStatsErr(null);
                setStatsMsg(null);
              }}
              placeholder="https://script.google.com/macros/s/.../exec"
              className="w-full px-3.5 py-2 text-xs font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-700"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="submit"
              data-testid="settings-save-live-stats-btn"
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-navy-900 rounded-lg hover:bg-navy-800 transition-colors"
            >
              <Check className="w-3.5 h-3.5" aria-hidden="true" />
              <span>บันทึกลิงก์ API</span>
            </button>

            {statsUrl.trim().length > 0 && (
              <button
                type="button"
                onClick={() => {
                  setStatsUrl('');
                  onSaveLiveStatsEndpoint('');
                  setStatsErr(null);
                  setStatsMsg('ล้างลิงก์ API แล้ว กลับไปใช้ตัวเลขสำรองตามปกติ');
                }}
                className="px-3 py-2 text-xs font-medium text-slate-600 hover:text-navy-900"
              >
                ล้างลิงก์ (ใช้ค่าสำรอง)
              </button>
            )}

            {statsMsg && (
              <p role="status" className="text-xs font-medium text-emerald-700">
                {statsMsg}
              </p>
            )}
            {statsErr && (
              <p role="alert" className="text-xs font-medium text-red-700">
                {statsErr}
              </p>
            )}
          </div>
        </div>
      </form>
      )}

      {/* Section 1.6: Motorcycle & Installment Google Apps Script Backend + Code.gs Generator */}
      {showIntegrations && (
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          setSavingMotoApi(true);
          setMotoApiNotice(null);
          setMotoApiError(null);
          try {
            const res = await onSaveMotoApiConfig(
              motoUrlInput,
              motoSecretInput,
              motoSheetNameInput,
              motoSheetUrlInput
            );
            if (!res.ok) {
              setMotoApiError(res.message);
            } else {
              setMotoApiNotice(res.message);
            }
          } finally {
            setSavingMotoApi(false);
          }
        }}
        data-testid="settings-moto-gas-form"
        className="bg-white border border-slate-200 rounded-xl p-6 space-y-5"
        noValidate
      >
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3 border-b border-slate-100 pb-4">
          <div className="flex items-start gap-2.5">
            <Bike className="w-4 h-4 text-blue-800 mt-1 shrink-0" aria-hidden="true" />
            <div>
              <h3 className="font-display text-base font-semibold text-navy-900">
                ระบบหลังบ้านอัตโนมัติ: ฐานข้อมูลรถ, สลิป Google Drive &amp; แจ้งเตือน LINE (Code.gs)
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                คัดลอกโค้ด Code.gs ไปวางใน Google Sheets เพื่อสร้างครบ 4 ชีต (<code className="font-mono text-slate-700">Motorcycles</code>,{' '}
                <code className="font-mono text-slate-700">Installment_Contracts</code>,{' '}
                <code className="font-mono text-slate-700">Payment_Receipts</code>,{' '}
                <code className="font-mono text-slate-700">MA_Contracts</code>) อัปโหลดสลิปลง Google Drive และตั้งเตือนเข้า LINE อัตโนมัติทุกเช้า 08:00 น.
              </p>
            </div>
          </div>
        </div>

        {/* 1-Click Copy / Download Code.gs + Named Google Sheet Shortcuts */}
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            data-testid="copy-moto-codegs-btn"
            onClick={async () => {
              await copyTextToClipboard(motoCodeGsSource);
              setCopiedMotoCodeGs(true);
              setMotoApiNotice(
                'คัดลอกโค้ด Code.gs (ฐานข้อมูลรถ & สัญญาผ่อน) แล้ว นำไปวางใน Apps Script ได้ทันที'
              );
              setMotoApiError(null);
              window.setTimeout(() => setCopiedMotoCodeGs(false), 2600);
            }}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-navy-900 rounded-lg hover:bg-navy-800 transition-colors whitespace-nowrap"
          >
            {copiedMotoCodeGs ? (
              <>
                <Check className="w-3.5 h-3.5 text-emerald-300" aria-hidden="true" />
                <span>คัดลอกโค้ด Code.gs แล้ว</span>
              </>
            ) : (
              <>
                <Code2 className="w-3.5 h-3.5" aria-hidden="true" />
                <span>คัดลอกโค้ด Code.gs (ฐานข้อมูลรถ &amp; สัญญาผ่อน)</span>
              </>
            )}
          </button>

          <a
            href="https://sheets.new"
            target="_blank"
            rel="noopener noreferrer"
            data-testid="settings-moto-create-sheet-btn"
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-emerald-700 rounded-lg hover:bg-emerald-800 transition-colors whitespace-nowrap"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" aria-hidden="true" />
            <span>สร้าง Google Sheet ใหม่</span>
            <ExternalLink className="w-3 h-3 opacity-85" aria-hidden="true" />
          </a>

          {(motoApiUrl || motoSheetUrlInput.trim() || motoSheetNameInput.trim()) && (
            <a
              href={resolveSafeGoogleSheetHref(motoSheetUrlInput)}
              target="_blank"
              rel="noopener noreferrer"
              title={
                motoSheetNameInput.trim()
                  ? `${motoSheetNameInput.trim()} (${resolveSafeGoogleSheetHref(motoSheetUrlInput)})`
                  : resolveSafeGoogleSheetHref(motoSheetUrlInput)
              }
              data-testid="settings-moto-open-existing-sheet-btn"
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-emerald-900 bg-emerald-50 border border-emerald-300 rounded-lg hover:bg-emerald-100 transition-colors whitespace-nowrap"
            >
              <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-700 shrink-0" aria-hidden="true" />
              <span className="truncate max-w-[200px]">
                เปิดชีต: {motoSheetNameInput.trim() || 'โชว์รูมรถมือ 2'}
              </span>
              <ExternalLink className="w-3 h-3 text-emerald-700 shrink-0" aria-hidden="true" />
            </a>
          )}

          <button
            type="button"
            data-testid="download-moto-codegs-btn"
            onClick={() => {
              const blob = new Blob([motoCodeGsSource], {
                type: 'text/plain;charset=utf-8',
              });
              const url = URL.createObjectURL(blob);
              const link = document.createElement('a');
              link.href = url;
              link.download = 'Code-Motorcycles-Backend.gs';
              document.body.appendChild(link);
              link.click();
              document.body.removeChild(link);
              URL.revokeObjectURL(url);
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-navy-900 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" aria-hidden="true" />
            <span>ดาวน์โหลดไฟล์ Code.gs</span>
          </button>
        </div>

        {/* Web App URL, OWNER_SECRET_KEY & Named Linked Sheet Inputs */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label
              htmlFor="settings-moto-webapp-url"
              className="block text-xs font-semibold text-slate-700 mb-1.5"
            >
              Google Apps Script Web App URL (HTTPS)
            </label>
            <input
              id="settings-moto-webapp-url"
              data-testid="settings-moto-url-input"
              type="url"
              value={motoUrlInput}
              onChange={(e) => {
                setMotoUrlInput(e.target.value);
                setMotoApiError(null);
                setMotoApiNotice(null);
              }}
              placeholder="https://script.google.com/macros/s/.../exec"
              className="w-full px-3.5 py-2 text-xs font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-700"
            />
          </div>

          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label
                htmlFor="settings-moto-secret-key"
                className="block text-xs font-semibold text-slate-700"
              >
                OWNER_SECRET_KEY (เก็บเฉพาะในเซสชันนี้ ไม่บันทึกลงเครื่อง)
              </label>
              <button
                type="button"
                onClick={() => setShowMotoSecret((prev) => !prev)}
                className="text-[11px] font-medium text-slate-500 hover:text-navy-900"
              >
                {showMotoSecret ? 'ซ่อน' : 'แสดง'}
              </button>
            </div>
            <input
              id="settings-moto-secret-key"
              data-testid="settings-moto-secret-input"
              type={showMotoSecret ? 'text' : 'password'}
              autoComplete="off"
              value={motoSecretInput}
              onChange={(e) => {
                setMotoSecretInput(e.target.value);
                setMotoApiError(null);
                setMotoApiNotice(null);
              }}
              placeholder="รหัสลับที่ตั้งไว้ใน Script Properties"
              className="w-full px-3.5 py-2 text-xs font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-700"
            />
          </div>

          <div>
            <label
              htmlFor="settings-moto-sheet-name"
              className="block text-xs font-semibold text-slate-700 mb-1.5"
            >
              ชื่อเรียก Google Sheet ที่ผูกไว้ (แสดงบนปุ่มเปิดชีต — อัปเดตชื่อจริงอัตโนมัติเมื่อเชื่อมต่อ)
            </label>
            <input
              id="settings-moto-sheet-name"
              data-testid="moto-sheet-name-input"
              type="text"
              maxLength={80}
              value={motoSheetNameInput}
              onChange={(e) => {
                const nextName = e.target.value;
                setMotoSheetNameInput(nextName);
                onUpdateMotoSheetMeta(nextName, motoSheetUrlInput);
              }}
              placeholder="เช่น ชีตโชว์รูมรถมือ 2 & สัญญาผ่อน"
              className="w-full px-3.5 py-2 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-700"
            />
          </div>

          <div>
            <label
              htmlFor="settings-moto-sheet-url"
              className="block text-xs font-semibold text-slate-700 mb-1.5"
            >
              ลิงก์ Google Sheet เดิม (โชว์รูมรถมือ 2 &amp; ผ่อน)
            </label>
            <input
              id="settings-moto-sheet-url"
              data-testid="moto-sheet-url-input"
              type="url"
              value={motoSheetUrlInput}
              onChange={(e) => {
                const nextUrl = e.target.value;
                setMotoSheetUrlInput(nextUrl);
                onUpdateMotoSheetMeta(motoSheetNameInput, nextUrl);
              }}
              placeholder="https://docs.google.com/spreadsheets/d/..."
              className="w-full px-3.5 py-2 text-xs font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-700"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="submit"
            disabled={savingMotoApi}
            data-testid="settings-save-moto-api-btn"
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-800 rounded-lg hover:bg-blue-900 disabled:opacity-60 transition-colors"
          >
            <Check className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{savingMotoApi ? 'กำลังตรวจสอบการเชื่อมต่อ...' : 'บันทึก & เชื่อมต่อ Web App'}</span>
          </button>

          <button
            type="button"
            data-testid="moto-rotate-secret-toggle"
            onClick={() => {
              setMotoRotateOpen((prev) => !prev);
              setMotoRotateErr(null);
              setMotoRotateMsg(null);
              if (!motoRotateCurrent && motoSecretInput.trim()) {
                setMotoRotateCurrent(motoSecretInput.trim());
              }
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-blue-800 bg-blue-50 border border-blue-200 rounded-lg hover:bg-blue-100 transition-colors"
          >
            <KeyRound className="w-3.5 h-3.5" aria-hidden="true" />
            <span>ตั้งค่า / เปลี่ยน OWNER_SECRET_KEY</span>
          </button>

          <button
            type="button"
            disabled={pullingMotoSheets}
            onClick={handlePullLatestMotoSheets}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-emerald-900 bg-emerald-50 border border-emerald-300 rounded-lg hover:bg-emerald-100 disabled:opacity-60 transition-colors"
          >
            <RefreshCw
              className={`w-3.5 h-3.5 ${pullingMotoSheets ? 'animate-spin' : ''}`}
              aria-hidden="true"
            />
            <span>🔄 ดึงข้อมูลล่าสุดจาก Google Sheets</span>
          </button>

          {motoApiNotice && (
            <p role="status" className="text-xs font-medium text-emerald-700">
              {motoApiNotice}
            </p>
          )}
          {motoApiError && (
            <p role="alert" className="text-xs font-medium text-red-700">
              {motoApiError}
            </p>
          )}
        </div>

        {motoRotateOpen && (
          <div
            data-testid="moto-rotate-secret-panel"
            className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-3 text-xs"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="font-semibold text-navy-900">
                  ตั้งค่าหรือเปลี่ยน OWNER_SECRET_KEY (โชว์รูมรถมือ 2 &amp; สัญญาผ่อน)
                </p>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  หากเชื่อม Web App URL แล้ว ระบบจะอัปเดตคีย์ใหม่ขึ้น Script Properties ให้อัตโนมัติทันที · หากตั้งครั้งแรกสามารถกดสุ่มแล้วคัดลอกไปวางใน Apps Script ได้เลย
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  data-testid="moto-generate-secret-btn"
                  onClick={() => {
                    const generated = generateStrongOwnerSecretKey(18);
                    setMotoRotateNew(generated);
                    setMotoRotateConfirm(generated);
                    setMotoRotateErr(null);
                    setMotoRotateMsg('สุ่มรหัสปลอดภัย 18 ตัวแล้ว กดคัดลอกหรือบันทึกได้ทันที');
                  }}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 font-semibold text-navy-900 bg-white border border-slate-300 rounded-lg hover:bg-slate-100"
                >
                  <RefreshCw className="w-3 h-3" aria-hidden="true" />
                  <span>สุ่มรหัสปลอดภัย</span>
                </button>
                <button
                  type="button"
                  data-testid="moto-copy-new-secret-btn"
                  disabled={!motoRotateNew.trim()}
                  onClick={async () => {
                    await copyTextToClipboard(motoRotateNew.trim());
                    setMotoRotateCopied(true);
                    window.setTimeout(() => setMotoRotateCopied(false), 2000);
                  }}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-100 disabled:opacity-40"
                >
                  {motoRotateCopied ? (
                    <Check className="w-3 h-3 text-emerald-700" aria-hidden="true" />
                  ) : (
                    <Copy className="w-3 h-3" aria-hidden="true" />
                  )}
                  <span>{motoRotateCopied ? 'คัดลอกแล้ว' : 'คัดลอกรหัสใหม่'}</span>
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  รหัสลับเดิม (เว้นว่างได้หากตั้งครั้งแรก)
                </label>
                <input
                  type={showMotoSecret ? 'text' : 'password'}
                  autoComplete="off"
                  data-testid="moto-rotate-current-input"
                  value={motoRotateCurrent}
                  onChange={(e) => setMotoRotateCurrent(e.target.value)}
                  placeholder="OWNER_SECRET_KEY เดิม"
                  className="w-full px-3 py-2 font-mono bg-white border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  OWNER_SECRET_KEY ใหม่ (12+ ตัวอักษร)
                </label>
                <input
                  type="text"
                  autoComplete="off"
                  data-testid="moto-rotate-new-input"
                  value={motoRotateNew}
                  onChange={(e) => setMotoRotateNew(e.target.value)}
                  placeholder="รหัสลับใหม่ (ห้ามเว้นวรรค)"
                  className="w-full px-3 py-2 font-mono bg-white border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  ยืนยัน OWNER_SECRET_KEY ใหม่
                </label>
                <input
                  type="text"
                  autoComplete="off"
                  data-testid="moto-rotate-confirm-input"
                  value={motoRotateConfirm}
                  onChange={(e) => setMotoRotateConfirm(e.target.value)}
                  placeholder="พิมพ์รหัสลับใหม่อีกครั้ง"
                  className="w-full px-3 py-2 font-mono bg-white border border-slate-300 rounded-lg"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                disabled={motoRotateBusy}
                data-testid="moto-rotate-save-btn"
                onClick={async () => {
                  setMotoRotateBusy(true);
                  setMotoRotateErr(null);
                  setMotoRotateMsg(null);
                  try {
                    const res = await onRotateMotoSecretKey(
                      motoRotateCurrent,
                      motoRotateNew,
                      motoRotateConfirm
                    );
                    if (!res.ok) {
                      setMotoRotateErr(res.message);
                    } else {
                      if (res.appliedSecretKey) {
                        setMotoSecretInput(res.appliedSecretKey);
                      }
                      setMotoRotateCurrent('');
                      setMotoRotateNew('');
                      setMotoRotateConfirm('');
                      setMotoRotateMsg(res.message);
                    }
                  } finally {
                    setMotoRotateBusy(false);
                  }
                }}
                className="inline-flex items-center gap-1.5 px-4 py-2 font-semibold text-white bg-blue-800 rounded-lg hover:bg-blue-900 disabled:opacity-50"
              >
                <Check className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{motoRotateBusy ? 'กำลังอัปเดตรหัสลับ...' : 'บันทึกรหัสลับใหม่'}</span>
              </button>
              <button
                type="button"
                onClick={() => setMotoRotateOpen(false)}
                className="px-3 py-2 font-medium text-slate-600 hover:text-navy-900"
              >
                ปิด
              </button>
            </div>

            {motoRotateMsg && (
              <p
                role="status"
                data-testid="moto-rotate-status"
                className="text-xs font-medium text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg px-3 py-2"
              >
                {motoRotateMsg}
              </p>
            )}
            {motoRotateErr && (
              <p
                role="alert"
                data-testid="moto-rotate-error"
                className="text-xs font-medium text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2"
              >
                {motoRotateErr}
              </p>
            )}
          </div>
        )}

        {/* Clean Accordion for viewing full Code.gs source */}
        <details
          data-testid="moto-codegs-preview-accordion"
          className="group border-t border-slate-100 pt-3"
        >
          <summary className="list-none cursor-pointer flex items-center justify-between text-xs font-semibold text-slate-600 hover:text-navy-900 select-none">
            <span>ดูตัวอย่างโค้ด Code.gs ฉบับเต็ม (Motorcycles &amp; Installment_Contracts)</span>
            <ChevronDown
              className="w-4 h-4 text-slate-400 transition-transform group-open:rotate-180"
              aria-hidden="true"
            />
          </summary>
          <pre
            data-testid="moto-codegs-preview"
            className="mt-3 bg-slate-950 text-slate-100 text-[11px] font-mono leading-relaxed p-4 rounded-lg overflow-x-auto max-h-72 border border-slate-800"
          >
            {motoCodeGsSource}
          </pre>
        </details>
      </form>
      )}

      {/* Section 2: Change Owner Password */}
      {showBackupSecurity && (
      <form
        onSubmit={handlePasswordSubmit}
        data-testid="settings-password-form"
        className="bg-white border border-slate-200 rounded-xl p-6 space-y-5"
        noValidate
      >
        <div className="flex items-start justify-between gap-4 border-b border-slate-100 pb-4">
          <div className="flex items-start gap-2.5">
            <KeyRound className="w-4 h-4 text-blue-800 mt-1 shrink-0" aria-hidden="true" />
            <div>
              <h3 className="font-display text-base font-semibold text-navy-900">
                เปลี่ยนรหัสผ่านเจ้าของระบบ
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                ความยาว 4–20 ตัวอักษร รองรับตัวเลขและตัวอักษร (ห้ามเว้นวรรค)
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setShowPw((prev) => !prev)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-600 bg-slate-50 border border-slate-200 rounded-lg hover:text-navy-900 shrink-0"
          >
            {showPw ? (
              <>
                <EyeOff className="w-3.5 h-3.5" aria-hidden="true" />
                <span>ซ่อนรหัส</span>
              </>
            ) : (
              <>
                <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                <span>แสดงรหัส</span>
              </>
            )}
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div>
            <label
              htmlFor="settings-current-pw"
              className="block text-xs font-semibold text-slate-700 mb-1.5"
            >
              รหัส PIN เดิม (6 หลัก) *
            </label>
            <input
              id="settings-current-pw"
              type={showPw ? 'text' : 'password'}
              inputMode="numeric"
              pattern="[0-9]{6}"
              maxLength={6}
              value={currentPw}
              onChange={(e) => {
                setCurrentPw(e.target.value.replace(/\D/g, '').slice(0, 6));
                setPwError(null);
                setPwSuccess(null);
              }}
              placeholder="กรอกรหัส PIN 6 หลักปัจจุบัน"
              className="w-full px-3.5 py-2 text-sm font-mono tracking-widest bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-700"
            />
          </div>

          <div>
            <label
              htmlFor="settings-new-pw"
              className="block text-xs font-semibold text-slate-700 mb-1.5"
            >
              รหัส PIN ใหม่ (6 หลัก) *
            </label>
            <input
              id="settings-new-pw"
              type={showPw ? 'text' : 'password'}
              inputMode="numeric"
              pattern="[0-9]{6}"
              maxLength={6}
              value={newPw}
              onChange={(e) => {
                setNewPw(e.target.value.replace(/\D/g, '').slice(0, 6));
                setPwError(null);
                setPwSuccess(null);
              }}
              placeholder="ตัวเลข 6 หลัก"
              className="w-full px-3.5 py-2 text-sm font-mono tracking-widest bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-700"
            />
          </div>

          <div>
            <label
              htmlFor="settings-confirm-pw"
              className="block text-xs font-semibold text-slate-700 mb-1.5"
            >
              ยืนยันรหัส PIN ใหม่ (6 หลัก) *
            </label>
            <input
              id="settings-confirm-pw"
              type={showPw ? 'text' : 'password'}
              inputMode="numeric"
              pattern="[0-9]{6}"
              maxLength={6}
              value={confirmPw}
              onChange={(e) => {
                setConfirmPw(e.target.value.replace(/\D/g, '').slice(0, 6));
                setPwError(null);
                setPwSuccess(null);
              }}
              placeholder="กรอกรหัส PIN 6 หลักใหม่อีกครั้ง"
              className="w-full px-3.5 py-2 text-sm font-mono tracking-widest bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-700"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3 pt-1">
          <button
            type="submit"
            data-testid="settings-save-pw-btn"
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-navy-900 rounded-lg hover:bg-navy-800 transition-colors"
          >
            <KeyRound className="w-3.5 h-3.5" aria-hidden="true" />
            <span>บันทึกรหัสผ่านใหม่</span>
          </button>
          {pwSuccess && (
            <p role="status" className="text-xs font-medium text-emerald-700">
              {pwSuccess}
            </p>
          )}
          {pwError && (
            <p role="alert" className="text-xs font-medium text-red-700">
              {pwError}
            </p>
          )}
        </div>
      </form>
      )}

      {/* Section 3: Public Profile & Contact Info Editor */}
      {showProfile && (
      <form
        onSubmit={handleProfileSubmit}
        data-testid="settings-profile-form"
        className="bg-white border border-slate-200 rounded-xl p-6 space-y-5"
        noValidate
      >
        <div className="flex items-start gap-2.5 border-b border-slate-100 pb-4">
          <UserCog className="w-4 h-4 text-blue-800 mt-1 shrink-0" aria-hidden="true" />
          <div>
            <h3 className="font-display text-base font-semibold text-navy-900">
              ข้อมูลโปรไฟล์และช่องทางติดต่อหน้า Portfolio
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              อัปเดตทั้งหน้าแรก QR Code เอกสาร PDF และไฟล์ HTML ที่ส่งออกโดยอัตโนมัติ
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label
              htmlFor="settings-fullname"
              className="block text-xs font-semibold text-slate-700 mb-1.5"
            >
              ชื่อ-นามสกุล (ภาษาไทย) *
            </label>
            <input
              id="settings-fullname"
              type="text"
              value={fullName}
              onChange={(e) => {
                setFullName(e.target.value);
                setProfileSuccess(null);
              }}
              className="w-full px-3.5 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-700"
            />
          </div>

          <div>
            <label
              htmlFor="settings-years"
              className="block text-xs font-semibold text-slate-700 mb-1.5"
            >
              ประสบการณ์ทำงาน (ปี) *
            </label>
            <input
              id="settings-years"
              type="number"
              min={0}
              max={60}
              value={yearsExperience}
              onChange={(e) => {
                setYearsExperience(Number(e.target.value));
                setProfileSuccess(null);
              }}
              className="w-full px-3.5 py-2 text-sm font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-700"
            />
          </div>

          <div>
            <label
              htmlFor="settings-phone"
              className="block text-xs font-semibold text-slate-700 mb-1.5"
            >
              เบอร์โทรศัพท์ติดต่อ *
            </label>
            <input
              id="settings-phone"
              type="text"
              value={phoneDisplay}
              onChange={(e) => {
                setPhoneDisplay(e.target.value);
                setProfileSuccess(null);
              }}
              placeholder="02-000-TECH (ฝ่ายปฏิบัติการกลาง)"
              className="w-full px-3.5 py-2 text-sm font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-700"
            />
          </div>

          <div>
            <label
              htmlFor="settings-line"
              className="block text-xs font-semibold text-slate-700 mb-1.5"
            >
              Line ID *
            </label>
            <input
              id="settings-line"
              type="text"
              value={lineId}
              onChange={(e) => {
                setLineId(e.target.value);
                setProfileSuccess(null);
              }}
              className="w-full px-3.5 py-2 text-sm font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-700"
            />
          </div>

          <div className="md:col-span-2">
            <label
              htmlFor="settings-email"
              className="block text-xs font-semibold text-slate-700 mb-1.5"
            >
              อีเมลติดต่อ *
            </label>
            <input
              id="settings-email"
              type="email"
              value={email}
              onChange={(e) => {
                setEmail(e.target.value);
                setProfileSuccess(null);
              }}
              className="w-full px-3.5 py-2 text-sm font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-700"
            />
          </div>

          <div className="md:col-span-2">
            <label
              htmlFor="settings-pitch"
              className="block text-xs font-semibold text-slate-700 mb-1.5"
            >
              ข้อความแนะนำตัวหน้าแรก *
            </label>
            <textarea
              id="settings-pitch"
              rows={2}
              value={headlinePitch}
              onChange={(e) => {
                setHeadlinePitch(e.target.value);
                setProfileSuccess(null);
              }}
              className="w-full px-3.5 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-700"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3 pt-1">
          <button
            type="submit"
            data-testid="settings-save-profile-btn"
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-navy-900 rounded-lg hover:bg-navy-800 transition-colors"
          >
            <Check className="w-3.5 h-3.5" aria-hidden="true" />
            <span>บันทึกข้อมูลหน้าเว็บ</span>
          </button>
          {profileSuccess && (
            <p role="status" className="text-xs font-medium text-emerald-700">
              {profileSuccess}
            </p>
          )}
          {profileError && (
            <p role="alert" className="text-xs font-medium text-red-700">
              {profileError}
            </p>
          )}
        </div>
      </form>
      )}

      {/* Accordion: Secondary Utilities (Shareable Links, PWA Install & Safe System Reset) */}
      {showBackupSecurity && (
      <details
        data-testid="settings-advanced-accordion"
        className="group bg-white border border-slate-200 rounded-xl overflow-hidden"
      >
        <summary className="list-none cursor-pointer px-6 py-4 flex items-center justify-between gap-3 text-sm font-semibold text-navy-900 hover:bg-slate-50 transition-colors">
          <span>ตัวเลือกเพิ่มเติม: ลิงก์แชร์เฉพาะทาง, ติดตั้งแอป (PWA) &amp; รีเซ็ตระบบ</span>
          <ChevronDown
            className="w-4 h-4 text-slate-500 transition-transform group-open:rotate-180 shrink-0"
            aria-hidden="true"
          />
        </summary>

        <div className="px-6 pb-6 pt-4 border-t border-slate-100 space-y-5">
          {/* Shareable Mode Links */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <p className="text-xs font-semibold text-navy-900">
                ลิงก์เฉพาะทางสำหรับส่ง HR และลูกค้า
              </p>
              <p className="text-xs text-slate-500 mt-0.5">
                คัดลอก URL เฉพาะหมวดเพื่อให้ผู้รับเห็นหน้าที่ต้องการทันที
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => {
                  const url = buildShareableViewUrl(
                    window.location.origin,
                    window.location.pathname,
                    'resume'
                  );
                  void copyTextToClipboard(url);
                  setToolsNotice(`คัดลอกลิงก์โหมดสมัครงาน HR แล้ว (${url})`);
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-navy-900 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap"
              >
                <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                <span>ลิงก์สมัครงาน (HR)</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  const url = buildShareableViewUrl(
                    window.location.origin,
                    window.location.pathname,
                    'services'
                  );
                  void copyTextToClipboard(url);
                  setToolsNotice(`คัดลอกลิงก์โหมดลูกค้า/เว็บแอปแล้ว (${url})`);
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-blue-800 bg-blue-50 border border-blue-200 hover:bg-blue-100 rounded-lg transition-colors whitespace-nowrap"
              >
                <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                <span>ลิงก์ขายแอป &amp; บริการ</span>
              </button>
            </div>
          </div>

          {/* PWA Install Card */}
          <div className="pt-4 border-t border-slate-100">
            <PWAInstallButton variant="card" />
          </div>

          {/* Safe Inline 2-Step System Reset */}
          <div className="pt-4 border-t border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <p className="text-xs font-semibold text-slate-800">
                รีเซ็ตข้อมูลระบบกลับค่าเริ่มต้น
              </p>
              <p className="text-xs text-slate-500 mt-0.5">
                ล้างข้อมูลที่แก้ไขบนเครื่องนี้และรีเซ็ตรหัสผ่านกลับค่าเริ่มต้น (แนะนำให้สำรอง .json ก่อน)
              </p>
            </div>

            {!confirmResetStep ? (
              <button
                type="button"
                data-testid="settings-reset-btn"
                onClick={() => {
                  setConfirmResetStep(true);
                  setResetSecretInput('');
                  setResetSecretError(null);
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-red-700 bg-white border border-red-200 rounded-lg hover:bg-red-50 transition-colors whitespace-nowrap shrink-0"
              >
                <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                <span>รีเซ็ตข้อมูลระบบ</span>
              </button>
            ) : (
              <div className="flex flex-col sm:flex-row sm:items-center gap-2 shrink-0">
                <input
                  type="password"
                  autoComplete="off"
                  data-testid="settings-reset-secret-input"
                  value={resetSecretInput}
                  onChange={(e) => {
                    setResetSecretInput(e.target.value);
                    setResetSecretError(null);
                  }}
                  placeholder={
                    activeOwnerSecretKey
                      ? 'ยืนยัน OWNER_SECRET_KEY'
                      : 'กรอก OWNER_SECRET_KEY (อย่างน้อย 6 ตัว)'
                  }
                  className="px-3 py-2 text-xs font-mono bg-white border border-red-300 rounded-lg w-56"
                />
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setConfirmResetStep(false);
                      setResetSecretInput('');
                      setResetSecretError(null);
                    }}
                    className="px-3 py-2 text-xs font-semibold text-slate-600 hover:text-navy-900"
                  >
                    ยกเลิก
                  </button>
                  <button
                    type="button"
                    data-testid="settings-confirm-reset-btn"
                    onClick={() => {
                      const typed = resetSecretInput.trim();
                      if (activeOwnerSecretKey) {
                        if (typed !== activeOwnerSecretKey) {
                          setResetSecretError('OWNER_SECRET_KEY ไม่ตรงกับรหัสลับของเซสชันนี้');
                          return;
                        }
                      } else if (typed.length < 6) {
                        setResetSecretError('กรุณากรอก OWNER_SECRET_KEY อย่างน้อย 6 ตัวอักษรเพื่อยืนยัน');
                        return;
                      }
                      onResetSystemData();
                      setConfirmResetStep(false);
                      setResetSecretInput('');
                      setResetSecretError(null);
                      setToolsNotice('รีเซ็ตข้อมูลระบบและรหัสผ่านกลับค่าเริ่มต้นเรียบร้อยแล้ว');
                    }}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-red-700 rounded-lg hover:bg-red-800 transition-colors whitespace-nowrap"
                  >
                    <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>ยืนยันการรีเซ็ตทั้งหมด</span>
                  </button>
                </div>
              </div>
            )}
          </div>
          {resetSecretError && (
            <p role="alert" className="text-xs font-semibold text-red-700 px-1">
              {resetSecretError}
            </p>
          )}
        </div>
      </details>
      )}
    </div>
  );
}

/* ============================================================================
   TAB 6: INCOME & EXPENSE LEDGER + AUTOMATIC PROMPTPAY QR SETTINGS
   ============================================================================ */

interface FinanceAndPromptPayTabProps {
  apps: SaasAppItem[];
  billingHistory: BillingRecord[];
  paymentProfile: PaymentProfile;
  expenses: ExpenseItem[];
  onSavePaymentProfile: (draft: PaymentProfile) => { ok: boolean; error?: string };
  onAddExpense: (draft: {
    date: string;
    category: ExpenseCategory;
    description: string;
    amountThb: number;
  }) => { ok: boolean; error?: string };
  onDeleteExpense: (id: string) => void;
}

const EXPENSE_CATEGORIES: ExpenseCategory[] = [
  'ค่าโดเมน/โฮสติ้ง',
  'ค่า LINE OA / API',
  'ค่าเดินทาง/หน้างาน',
  'อุปกรณ์/ซอฟต์แวร์',
  'อื่นๆ',
];

export function FinanceAndPromptPayTab({
  apps,
  billingHistory,
  paymentProfile,
  expenses,
  onSavePaymentProfile,
  onAddExpense,
  onDeleteExpense,
}: FinanceAndPromptPayTabProps) {
  const [payDraft, setPayDraft] = useState<PaymentProfile>(paymentProfile);
  const [payMsg, setPayMsg] = useState<string | null>(null);
  const [payErr, setPayErr] = useState<string | null>(null);

  const [quickQrTitle, setQuickQrTitle] = useState('แพ็กเกจติดตั้งออนไลน์ (Standard Remote)');
  const [quickQrAmount, setQuickQrAmount] = useState(4500);

  const [expDate, setExpDate] = useState(getTodayIsoDate());
  const [expCategory, setExpCategory] = useState<ExpenseCategory>('ค่าโดเมน/โฮสติ้ง');
  const [expDesc, setExpDesc] = useState('');
  const [expAmount, setExpAmount] = useState(300);
  const [expErr, setExpErr] = useState<string | null>(null);

  const finance = computeFinanceSummary(apps, billingHistory, expenses);
  const previewQrPayload = payDraft.promptPayId
    ? buildPromptPayPayload(payDraft.promptPayId, Math.max(0, quickQrAmount))
    : null;

  const handleSavePay = (e: FormEvent) => {
    e.preventDefault();
    const res = onSavePaymentProfile(payDraft);
    if (!res.ok) {
      setPayErr(res.error || 'กรุณาตรวจสอบเลขพร้อมเพย์');
      setPayMsg(null);
      return;
    }
    setPayErr(null);
    setPayMsg('บันทึกบัญชีพร้อมเพย์แล้ว QR ในใบแจ้งหนี้และใบเสนอราคาจะอัปเดตตามยอดบิลทันที');
  };

  const handleSubmitExpense = (e: FormEvent) => {
    e.preventDefault();
    const res = onAddExpense({
      date: expDate,
      category: expCategory,
      description: expDesc,
      amountThb: expAmount,
    });
    if (!res.ok) {
      setExpErr(res.error || 'กรุณากรอกข้อมูลรายจ่ายให้ครบ');
      return;
    }
    setExpErr(null);
    setExpDesc('');
    setExpAmount(300);
  };

  const handleDownloadFinanceCsv = () => {
    const csv = buildFinanceLedgerCsv(apps, billingHistory, expenses);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `owner-finance-summary-${getCurrentYearMonth()}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  return (
    <div data-testid="owner-tab-finance" className="space-y-8">
      {/* Section A: PromptPay Auto-QR Configuration */}
      <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
        <div className="flex items-start gap-2.5 border-b border-slate-100 pb-4">
          <QrCode className="w-4 h-4 text-blue-800 mt-1 shrink-0" aria-hidden="true" />
          <div>
            <h3 className="font-display text-base font-semibold text-navy-900">
              ตั้งค่าบัญชีพร้อมเพย์ (PromptPay QR ตามยอดบิลอัตโนมัติ)
            </h3>
            <p className="text-xs text-slate-600 mt-0.5">
              ระบบสร้าง QR Code มาตรฐานพร้อมเพย์ไทย (EMVCo + CRC-16) ระบุยอดเงินอัตโนมัติบนใบแจ้งหนี้และใบเสนอราคา เก็บเฉพาะเครื่องนี้เท่านั้น
            </p>
          </div>
        </div>

        <form
          onSubmit={handleSavePay}
          className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start"
          noValidate
        >
          <div className="lg:col-span-8 grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label
                htmlFor="pp-id-input"
                className="block text-xs font-semibold text-slate-700 mb-1.5"
              >
                เบอร์พร้อมเพย์ (10 หลัก) หรือเลขประจำตัว (13 หลัก)
              </label>
              <input
                id="pp-id-input"
                type="text"
                value={payDraft.promptPayId}
                onChange={(e) =>
                  setPayDraft((prev) => ({ ...prev, promptPayId: e.target.value }))
                }
                placeholder="0803848064"
                className="w-full px-3.5 py-2 text-sm font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-700"
              />
            </div>

            <div>
              <label
                htmlFor="pp-name-input"
                className="block text-xs font-semibold text-slate-700 mb-1.5"
              >
                ชื่อบัญชีผู้รับเงิน
              </label>
              <input
                id="pp-name-input"
                type="text"
                value={payDraft.accountName}
                onChange={(e) =>
                  setPayDraft((prev) => ({ ...prev, accountName: e.target.value }))
                }
                className="w-full px-3.5 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-700"
              />
            </div>

            <div>
              <label
                htmlFor="pp-bank-note"
                className="block text-xs font-semibold text-slate-700 mb-1.5"
              >
                หมายเหตุบัญชีธนาคาร (แสดงในใบแจ้งหนี้)
              </label>
              <input
                id="pp-bank-note"
                type="text"
                value={payDraft.bankDetails}
                onChange={(e) =>
                  setPayDraft((prev) => ({ ...prev, bankDetails: e.target.value }))
                }
                placeholder="เช่น กสิกรไทย / พร้อมเพย์ 02-000-TECH (ฝ่ายปฏิบัติการกลาง)"
                className="w-full px-3.5 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-700"
              />
            </div>

            <div>
              <label
                htmlFor="pp-deposit-pct"
                className="block text-xs font-semibold text-slate-700 mb-1.5"
              >
                ค่ามัดจำมาตรฐานในสัญญา/ใบเสนอราคา (%)
              </label>
              <input
                id="pp-deposit-pct"
                type="number"
                min={0}
                max={100}
                value={payDraft.defaultDepositPercent}
                onChange={(e) =>
                  setPayDraft((prev) => ({
                    ...prev,
                    defaultDepositPercent: Number(e.target.value),
                  }))
                }
                className="w-full px-3.5 py-2 text-sm font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-700"
              />
            </div>

            <div>
              <label
                htmlFor="pp-moto-booking-deposit"
                className="block text-xs font-semibold text-slate-700 mb-1.5"
              >
                ยอดมัดจำจองรถมือ 2 (บาท · สร้าง PromptPay QR หน้าจองรถ)
              </label>
              <input
                id="pp-moto-booking-deposit"
                data-testid="finance-moto-booking-deposit-input"
                type="number"
                min={0}
                max={100000}
                step={100}
                value={payDraft.motoBookingDepositThb}
                onChange={(e) =>
                  setPayDraft((prev) => ({
                    ...prev,
                    motoBookingDepositThb: Number(e.target.value),
                  }))
                }
                className="w-full px-3.5 py-2 text-sm font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-700"
              />
            </div>

            <div className="sm:col-span-2 flex flex-wrap items-center gap-3 pt-1">
              <button
                type="submit"
                className="px-4 py-2 text-xs font-semibold text-white bg-navy-900 rounded-lg hover:bg-navy-800 transition-colors"
              >
                บันทึกข้อมูลพร้อมเพย์
              </button>
              {payMsg && <p className="text-xs font-medium text-emerald-700">{payMsg}</p>}
              {payErr && (
                <p role="alert" className="text-xs font-medium text-red-700">
                  {payErr}
                </p>
              )}
            </div>
          </div>

          {/* Live PromptPay QR Generator with Standard Service Presets */}
          <div
            data-testid="quick-promptpay-preset-card"
            className="lg:col-span-4 bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-3"
          >
            <div className="flex items-center gap-3.5">
              <div className="bg-white border border-slate-200 p-2 rounded-lg shrink-0">
                {previewQrPayload ? (
                  <QrCodeSvg
                    value={previewQrPayload}
                    size={92}
                    label={`QR พร้อมเพย์ ${quickQrAmount} บาท`}
                  />
                ) : (
                  <div className="w-[92px] h-[92px] flex items-center justify-center text-[11px] text-slate-400 text-center">
                    กรอกเลขพร้อมเพย์
                  </div>
                )}
              </div>
              <div className="text-xs space-y-1 min-w-0">
                <p className="font-semibold text-navy-900 line-clamp-2">{quickQrTitle}</p>
                <p
                  data-testid="quick-qr-amount-label"
                  className="font-mono text-base text-blue-800 font-bold tabular-nums"
                >
                  ฿{(Number(quickQrAmount) || 0).toLocaleString('th-TH', { minimumFractionDigits: 2 })}
                </p>
                <p className="font-mono text-slate-600 truncate">
                  {payDraft.promptPayId
                    ? formatPromptPayDisplay(payDraft.promptPayId)
                    : 'ยังไม่ระบุ'}
                </p>
              </div>
            </div>

            <div className="pt-2.5 border-t border-slate-200 space-y-2">
              <p className="text-[11px] font-semibold text-slate-600">
                เลือกจากแพ็กเกจบริการมาตรฐาน (สร้าง QR ทันที)
              </p>
              <div className="flex flex-wrap gap-1.5">
                {OWNER_BILLING_PRESETS.map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    data-testid={`qr-preset-btn-${preset.id}`}
                    onClick={() => {
                      setQuickQrTitle(preset.projectTitle);
                      setQuickQrAmount(preset.quickQrAmountThb);
                    }}
                    className={`px-2 py-1 text-[11px] font-semibold rounded border transition-colors ${
                      quickQrAmount === preset.quickQrAmountThb &&
                      quickQrTitle === preset.projectTitle
                        ? 'bg-navy-900 text-white border-navy-900'
                        : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100'
                    }`}
                  >
                    {preset.shortLabel}
                  </button>
                ))}
              </div>
              <div className="flex items-center gap-2">
                <label htmlFor="quick-qr-custom-amt" className="text-[11px] text-slate-500 shrink-0">
                  ยอดกำหนดเอง (฿):
                </label>
                <input
                  id="quick-qr-custom-amt"
                  type="number"
                  min={0}
                  step={100}
                  value={quickQrAmount}
                  onChange={(e) => setQuickQrAmount(Math.max(0, Number(e.target.value)))}
                  className="w-full px-2.5 py-1 text-xs font-mono bg-white border border-slate-300 rounded-md focus:outline-none focus:border-blue-700"
                />
              </div>
            </div>
          </div>
        </form>
      </div>

      {/* Section B: Income, Expense & Net Profit Ledger */}
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <Wallet className="w-4 h-4 text-emerald-700 mt-1 shrink-0" aria-hidden="true" />
            <div>
              <h3 className="font-display text-base font-semibold text-navy-900">
                สรุปรายรับ-รายจ่าย &amp; กำไรสุทธิ (Income &amp; Expense Ledger)
              </h3>
              <p className="text-xs text-slate-600 mt-0.5">
                รวมยอดขายขาด + บิลรายเดือนที่ชำระแล้ว หักต้นทุน/ค่าใช้จ่าย พร้อมส่งออกไฟล์ Excel (.csv) เก็บทำบัญชี
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={handleDownloadFinanceCsv}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-navy-900 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5 text-blue-800" aria-hidden="true" />
            <span>ส่งออกบัญชี Excel (.csv)</span>
          </button>
        </div>

        {/* 3-Column Financial Summary Strip */}
        <div className="bg-white border border-slate-200 rounded-xl p-5 grid grid-cols-1 sm:grid-cols-3 gap-5 sm:gap-0 sm:divide-x sm:divide-slate-200">
          <div className="sm:pr-5">
            <p className="text-xs text-slate-500">รายรับรวมทั้งหมด</p>
            <p className="mt-1 font-mono text-xl font-bold text-navy-900 tabular-nums">
              {formatThb(finance.totalIncomeThb)}
            </p>
            <p className="mt-1 text-xs text-slate-500 font-mono tabular-nums">
              ขายขาด {formatThb(finance.oneTimeIncomeThb)} · รายเดือน{' '}
              {formatThb(finance.recurringIncomeThb)}
            </p>
          </div>
          <div className="sm:px-5">
            <p className="text-xs text-slate-500">รายจ่าย / ต้นทุนรวม</p>
            <p className="mt-1 font-mono text-xl font-bold text-amber-700 tabular-nums">
              {formatThb(finance.totalExpensesThb)}
            </p>
            <p className="mt-1 text-xs text-slate-500">{expenses.length} รายการบันทึกไว้</p>
          </div>
          <div className="sm:pl-5">
            <p className="text-xs text-slate-500">กำไรสุทธิ (Net Profit)</p>
            <p
              data-testid="finance-net-profit"
              className={`mt-1 font-mono text-xl font-bold tabular-nums ${
                finance.netProfitThb >= 0 ? 'text-emerald-700' : 'text-red-700'
              }`}
            >
              {formatThb(finance.netProfitThb)}
            </p>
            <p className="mt-1 text-xs text-slate-500">คำนวณอัตโนมัติจากโปรเจคและบิลจริง</p>
          </div>
        </div>

        {/* Add Expense Quick Strip */}
        <form
          onSubmit={handleSubmitExpense}
          className="bg-white border border-slate-200 rounded-xl p-5 grid grid-cols-1 sm:grid-cols-12 gap-3 items-end"
          noValidate
        >
          <div className="sm:col-span-2">
            <label htmlFor="exp-date" className="block text-xs font-semibold text-slate-700 mb-1">
              วันที่
            </label>
            <input
              id="exp-date"
              type="date"
              value={expDate}
              onChange={(e) => setExpDate(e.target.value)}
              className="w-full px-2.5 py-2 text-xs font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-700"
            />
          </div>
          <div className="sm:col-span-3">
            <label htmlFor="exp-cat" className="block text-xs font-semibold text-slate-700 mb-1">
              หมวดรายจ่าย
            </label>
            <select
              id="exp-cat"
              value={expCategory}
              onChange={(e) => setExpCategory(e.target.value as ExpenseCategory)}
              className="w-full px-2.5 py-2 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-700"
            >
              {EXPENSE_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>
          <div className="sm:col-span-4">
            <label htmlFor="exp-desc" className="block text-xs font-semibold text-slate-700 mb-1">
              รายละเอียดค่าใช้จ่าย *
            </label>
            <input
              id="exp-desc"
              type="text"
              required
              value={expDesc}
              onChange={(e) => setExpDesc(e.target.value)}
              placeholder="เช่น ค่าแพ็กเกจ LINE OA / ค่าเดินทางติดตั้ง"
              className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-700"
            />
          </div>
          <div className="sm:col-span-2">
            <label htmlFor="exp-amt" className="block text-xs font-semibold text-slate-700 mb-1">
              จำนวนเงิน (บาท)
            </label>
            <input
              id="exp-amt"
              type="number"
              min={1}
              value={expAmount}
              onChange={(e) => setExpAmount(Number(e.target.value))}
              className="w-full px-3 py-2 text-xs font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-700"
            />
          </div>
          <div className="sm:col-span-1">
            <button
              type="submit"
              className="w-full inline-flex items-center justify-center px-3 py-2 text-xs font-semibold text-white bg-navy-900 rounded-lg hover:bg-navy-800 transition-colors"
            >
              เพิ่ม
            </button>
          </div>
          {expErr && (
            <p role="alert" className="sm:col-span-12 text-xs font-medium text-red-700">
              {expErr}
            </p>
          )}
        </form>

        {/* Expenses List */}
        {expenses.length > 0 && (
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <table className="w-full text-left text-xs border-collapse">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                <tr>
                  <th className="py-2.5 px-4 font-semibold">วันที่</th>
                  <th className="py-2.5 px-4 font-semibold">หมวดหมู่</th>
                  <th className="py-2.5 px-4 font-semibold">รายละเอียดรายจ่าย</th>
                  <th className="py-2.5 px-4 font-semibold text-right">จำนวนเงิน</th>
                  <th className="py-2.5 px-4 font-semibold text-right">ลบ</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {expenses.map((exp) => (
                  <tr key={exp.id}>
                    <td className="py-2.5 px-4 font-mono text-slate-600 whitespace-nowrap">
                      {exp.date}
                    </td>
                    <td className="py-2.5 px-4 font-medium text-blue-800 whitespace-nowrap">
                      {exp.category}
                    </td>
                    <td className="py-2.5 px-4 text-slate-800">{exp.description}</td>
                    <td className="py-2.5 px-4 text-right font-mono font-semibold text-amber-700 tabular-nums whitespace-nowrap">
                      -{formatThb(exp.amountThb)}
                    </td>
                    <td className="py-2.5 px-4 text-right">
                      <button
                        type="button"
                        onClick={() => onDeleteExpense(exp.id)}
                        aria-label={`ลบรายจ่าย ${exp.description}`}
                        className="inline-flex items-center justify-center w-7 h-7 rounded-md text-slate-400 hover:text-red-700 hover:bg-red-50 transition-colors"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}

/* ============================================================================
   APPS REGISTRY MANAGER TAB (ศูนย์รวมแอป · Apps_Registry)
   ============================================================================ */

interface AppsRegistryManagerTabProps {
  apps: AppRegistryItem[];
  onUpsertApp: (
    draft: AppRegistryDraft,
    editingAppId?: string | null
  ) => { ok: boolean; error?: string };
  onDeleteApp: (appId: string) => void;
  onToggleVisibility: (appId: string) => void;
}

const EMPTY_APP_REGISTRY_DRAFT: AppRegistryDraft = {
  Title: '',
  Category: 'ระบบองค์กร',
  Description: '',
  Live_URL: '',
  Pricing_Model: 'เช่ารายเดือน-รายปี',
  Monthly_Price: 1200,
  Yearly_Price: 11900,
  Buyout_Price: 15900,
  Visibility: 'สาธารณะ',
  Badge_Text: 'พร้อมใช้งาน',
};

export function AppsRegistryManagerTab({
  apps,
  onUpsertApp,
  onDeleteApp,
  onToggleVisibility,
}: AppsRegistryManagerTabProps) {
  const [formOpen, setFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draft, setDraft] = useState<AppRegistryDraft>(EMPTY_APP_REGISTRY_DRAFT);
  const [formErr, setFormErr] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const openAdd = () => {
    setEditingId(null);
    setDraft(EMPTY_APP_REGISTRY_DRAFT);
    setFormErr(null);
    setFormOpen(true);
  };

  const openEdit = (item: AppRegistryItem) => {
    setEditingId(item.App_ID);
    setDraft({
      App_ID: item.App_ID,
      Title: item.Title,
      Category: item.Category,
      Description: item.Description,
      Live_URL: item.Live_URL,
      Pricing_Model: item.Pricing_Model,
      Monthly_Price: item.Monthly_Price,
      Yearly_Price: item.Yearly_Price,
      Buyout_Price: item.Buyout_Price,
      Visibility: item.Visibility,
      Badge_Text: item.Badge_Text,
    });
    setFormErr(null);
    setFormOpen(true);
  };

  const handleSave = (e: FormEvent) => {
    e.preventDefault();
    const res = onUpsertApp(draft, editingId);
    if (!res.ok) {
      setFormErr(res.error || 'กรุณาตรวจสอบข้อมูลแอป');
      return;
    }
    setFormErr(null);
    setFormOpen(false);
    setEditingId(null);
    setDraft(EMPTY_APP_REGISTRY_DRAFT);
    setNotice('บันทึกรายการในศูนย์รวมแอป (Apps_Registry) เรียบร้อยแล้ว');
    window.setTimeout(() => setNotice(null), 3000);
  };

  return (
    <div data-testid="owner-apps-registry-tab" className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="font-display text-base font-semibold text-navy-900">
            ศูนย์รวมแอป (Apps Registry · เพิ่ม/แก้ไข/ซ่อนแอปทุกประเภทโดยไม่ต้องแก้โค้ด)
          </h3>
          <p className="text-xs text-slate-600 mt-0.5">
            แอปที่ตั้งสถานะเป็น &ldquo;เฉพาะ Owner Mode&rdquo; หรือป้าย &ldquo;In Progress&rdquo; จะถูกซ่อนจากผู้เยี่ยมชมทั่วไปโดยอัตโนมัติ
          </p>
        </div>
        <button
          type="button"
          data-testid="apps-registry-add-btn"
          onClick={openAdd}
          className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-navy-900 hover:bg-navy-800 rounded-lg transition-colors whitespace-nowrap"
        >
          <Plus className="w-3.5 h-3.5" aria-hidden="true" />
          <span>เพิ่มเว็บแอปใหม่</span>
        </button>
      </div>

      {notice && (
        <p className="text-xs font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg px-3.5 py-2">
          {notice}
        </p>
      )}

      {formOpen && (
        <form
          onSubmit={handleSave}
          data-testid="apps-registry-form"
          className="bg-white border border-slate-300 rounded-xl p-5 space-y-4 text-xs"
          noValidate
        >
          <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
            <h4 className="font-display text-sm font-bold text-navy-900">
              {editingId ? `แก้ไขแอป (${editingId})` : 'ลงทะเบียนเว็บแอปใหม่เข้า Apps_Registry'}
            </h4>
            <button
              type="button"
              onClick={() => setFormOpen(false)}
              className="text-slate-500 hover:text-navy-900"
            >
              ปิด
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">ชื่อแอป (Title) *</label>
              <input
                type="text"
                required
                value={draft.Title}
                onChange={(e) => setDraft((p) => ({ ...p, Title: e.target.value }))}
                placeholder="เช่น ระบบเช็กสต็อกคลังอะไหล่ AI"
                className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg"
              />
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">หมวดหมู่ (Category)</label>
              <select
                value={draft.Category}
                onChange={(e) =>
                  setDraft((p) => ({ ...p, Category: e.target.value as AppRegistryCategory }))
                }
                className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg"
              >
                {APP_REGISTRY_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>

            <div className="md:col-span-2">
              <label className="block font-semibold text-slate-700 mb-1">
                ลิงก์เปิดใช้งานจริง (Live_URL · เช่น https://my-app.pages.dev) *
              </label>
              <input
                type="url"
                required
                value={draft.Live_URL}
                onChange={(e) => setDraft((p) => ({ ...p, Live_URL: e.target.value }))}
                placeholder="https://your-app.pages.dev"
                className="w-full px-3 py-2 font-mono bg-white border border-slate-300 rounded-lg"
              />
            </div>

            <div className="md:col-span-2">
              <label className="block font-semibold text-slate-700 mb-1">
                คำอธิบาย (Description) *
              </label>
              <textarea
                rows={2}
                value={draft.Description}
                onChange={(e) => setDraft((p) => ({ ...p, Description: e.target.value }))}
                placeholder="อธิบายความสามารถหลักของเว็บแอปนี้..."
                className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg"
              />
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">รูปแบบราคา (Pricing_Model)</label>
              <select
                value={draft.Pricing_Model}
                onChange={(e) =>
                  setDraft((p) => ({
                    ...p,
                    Pricing_Model: e.target.value as AppRegistryPricingModel,
                  }))
                }
                className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg"
              >
                {APP_REGISTRY_PRICING_MODELS.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">การแสดงผล (Visibility)</label>
                <select
                  value={draft.Visibility}
                  onChange={(e) =>
                    setDraft((p) => ({
                      ...p,
                      Visibility: e.target.value as AppRegistryVisibility,
                    }))
                  }
                  className="w-full px-2.5 py-2 bg-white border border-slate-300 rounded-lg"
                >
                  <option value="สาธารณะ">สาธารณะ</option>
                  <option value="เฉพาะ Owner Mode">เฉพาะ Owner Mode</option>
                </select>
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">ป้ายสถานะ (Badge_Text)</label>
                <input
                  type="text"
                  value={draft.Badge_Text}
                  onChange={(e) => setDraft((p) => ({ ...p, Badge_Text: e.target.value }))}
                  placeholder="พร้อมใช้งาน / In Progress"
                  className="w-full px-2.5 py-2 bg-white border border-slate-300 rounded-lg"
                />
              </div>
            </div>

            <div className="md:col-span-2 grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  ราคารายเดือน (Monthly_Price)
                </label>
                <input
                  type="number"
                  min={0}
                  value={draft.Monthly_Price}
                  onChange={(e) => setDraft((p) => ({ ...p, Monthly_Price: Number(e.target.value) }))}
                  className="w-full px-3 py-2 font-mono bg-white border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  ราคารายปี (Yearly_Price)
                </label>
                <input
                  type="number"
                  min={0}
                  value={draft.Yearly_Price}
                  onChange={(e) => setDraft((p) => ({ ...p, Yearly_Price: Number(e.target.value) }))}
                  className="w-full px-3 py-2 font-mono bg-white border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  ราคาซื้อขาด (Buyout_Price)
                </label>
                <input
                  type="number"
                  min={0}
                  value={draft.Buyout_Price}
                  onChange={(e) => setDraft((p) => ({ ...p, Buyout_Price: Number(e.target.value) }))}
                  className="w-full px-3 py-2 font-mono bg-white border border-slate-300 rounded-lg"
                />
              </div>
            </div>
          </div>

          {formErr && (
            <p role="alert" className="text-xs font-semibold text-red-700">
              {formErr}
            </p>
          )}

          <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
            <button
              type="button"
              onClick={() => setFormOpen(false)}
              className="px-4 py-2 font-semibold text-slate-600 hover:text-navy-900"
            >
              ยกเลิก
            </button>
            <button
              type="submit"
              className="px-5 py-2 font-semibold text-white bg-navy-900 hover:bg-navy-800 rounded-lg"
            >
              {editingId ? 'บันทึกการแก้ไข' : 'เพิ่มลง Apps_Registry'}
            </button>
          </div>
        </form>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {apps.map((app) => {
          const isHidden =
            app.Visibility === 'เฉพาะ Owner Mode' ||
            app.Badge_Text.trim().toLowerCase() === 'in progress';
          return (
            <article
              key={app.App_ID}
              className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col justify-between gap-3"
            >
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2 text-xs text-slate-500">
                  <span className="font-mono font-semibold text-blue-800">{app.App_ID}</span>
                  <span>
                    {app.Category} ·{' '}
                    <strong className={isHidden ? 'text-amber-700' : 'text-emerald-700'}>
                      {app.Visibility} ({app.Badge_Text})
                    </strong>
                  </span>
                </div>
                <h4 className="font-display text-sm font-bold text-navy-900">{app.Title}</h4>
                <p className="text-xs text-slate-600 leading-relaxed">{app.Description}</p>
                <p className="font-mono text-[11px] text-slate-500 truncate">{app.Live_URL}</p>
                <p className="font-mono text-[11px] text-navy-900 tabular-nums pt-1">
                  {app.Pricing_Model} · รายเดือน ฿{(Number(app.Monthly_Price) || 0).toLocaleString('th-TH')} · รายปี ฿
                  {(Number(app.Yearly_Price) || 0).toLocaleString('th-TH')} · ซื้อขาด ฿
                  {(Number(app.Buyout_Price) || 0).toLocaleString('th-TH')}
                </p>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-2.5 border-t border-slate-100">
                {/^https?:\/\//i.test((app.Live_URL || '').trim()) ? (
                  <a
                    href={app.Live_URL}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-xs font-semibold text-blue-800 hover:underline"
                  >
                    <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>เปิดลิงก์แอป</span>
                  </a>
                ) : (
                  <span className="inline-flex items-center gap-1 text-xs text-slate-400">
                    <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>ยังไม่ได้ตั้งค่า URL</span>
                  </span>
                )}
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => onToggleVisibility(app.App_ID)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg"
                  >
                    {app.Visibility === 'สาธารณะ' ? (
                      <>
                        <EyeOff className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>ซ่อน</span>
                      </>
                    ) : (
                      <>
                        <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>เปิดสาธารณะ</span>
                      </>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => openEdit(app)}
                    aria-label={`แก้ไข ${app.Title}`}
                    className="inline-flex items-center justify-center w-8 h-8 rounded-lg border border-slate-200 text-slate-600 hover:text-navy-900 hover:bg-slate-50"
                  >
                    <Pencil className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onDeleteApp(app.App_ID)}
                    aria-label={`ลบ ${app.Title}`}
                    className="inline-flex items-center justify-center w-8 h-8 rounded-lg border border-slate-200 text-slate-500 hover:text-red-700 hover:bg-red-50"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            </article>
          );
        })}
      </div>
    </div>
  );
}

export { OwnerSubscriptionsTab } from './OwnerSubscriptionsTab';



