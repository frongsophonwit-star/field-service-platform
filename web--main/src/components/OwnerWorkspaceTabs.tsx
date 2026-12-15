import { ChangeEvent, FormEvent, useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  ExternalLink,
  Eye,
  EyeOff,
  FileSpreadsheet,
  Pencil,
  Plus,
  ShoppingBag,
  Trash2,
  Upload,
  X,
  Zap,
} from 'lucide-react';
import { compressImageFile } from '../utils/imageCompressor';
import {
  AffiliatePlatform,
  AffiliateShowcaseItem,
} from '../utils/siteContent';
import { AffiliatePartnerItem } from '../utils/spreadsheetImporter';
import { SpreadsheetImportModal } from './SpreadsheetImportModal';
import { ConfirmActionModal } from './ui/SystemStates';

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
