import { ChangeEvent, FormEvent, useEffect, useState } from 'react';
import {
  Activity,
  BellRing,
  Bike,
  Check,
  ChevronDown,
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
  Trash2,
  Upload,
  UserCog,
  Wallet,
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
  downloadCsvTemplatesAll,
  fetchGoogleSheetsCsv,
  parseSpreadsheetCsv,
} from '../utils/spreadsheetImporter';
import type { MotorcycleItem } from '../utils/motorcycleLogic';

function formatThb(amount: number): string {
  return `เธฟ${amount.toLocaleString('th-TH')}`;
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
    const host = new URL(rawUrl).hostname.toLowerCase();
    if (
      host === 'shopee.co.th' ||
      host === 'shope.ee' ||
      host === 'shp.ee' ||
      host === 'collshp.com' ||
      host === 's.shopee.co.th'
    ) return 'SHOPEE';
    if (
      host === 'lazada.co.th' ||
      host === 's.lazada.co.th' ||
      host === 'c.lazada.co.th'
    ) return 'LAZADA';
  } catch {
    return null;
  }

  return null;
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

  raw.split(/\r?\n/).forEach((line) => {
    const cells = line.split(/\t|\|/).map((cell) => cell.trim());
    const url = (cells.length > 1 ? cells[1] : cells[0]).trim();
    if (!url) return;
    const platform = detectAffiliatePlatform(url);
    if (!platform) {
      skipped += 1;
      return;
    }
    const normalizedUrl = url.toLowerCase();
    if (seen.has(normalizedUrl)) {
      skipped += 1;
      return;
    }
    seen.add(normalizedUrl);
    const host = new URL(url).hostname.replace(/^www[.]/, '');
    const title = cells.length > 1 && cells[0]
      ? cells[0]
      : `เธชเธดเธเธเนเธฒเนเธเธฐเธเธณ ${platform === 'SHOPEE' ? 'Shopee' : 'Lazada'}`;
    imported.push({
      id: `affiliate-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      title,
      shopName: host,
      platform,
      category: cells[3] || 'เธชเธดเธเธเนเธฒเนเธเธฐเธเธณ',
      specNote: '',
      priceHint: cells[2] || '',
      imageUrl: '',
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
  const [linkEditingId, setLinkEditingId] = useState<string | null>(null);
  const [linkDraft, setLinkDraft] = useState('');
  const [linkError, setLinkError] = useState<string | null>(null);
  const [bulkPaste, setBulkPaste] = useState('');
  const [bulkError, setBulkError] = useState<string | null>(null);
  const [bulkNotice, setBulkNotice] = useState<string | null>(null);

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
    setFormOpen(true);
  };

  const handleImageUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const res = await compressImageFileToDataUrl(file, 1024, 0.72);
    if (!res.ok || !res.dataUrl) {
      setImageError(res.error || 'เนเธกเนเธชเธฒเธกเธฒเธฃเธ–เธขเนเธญเธฃเธนเธเธชเธดเธเธเนเธฒเนเธ”เน');
      return;
    }
    setDraft((prev) => ({ ...prev, imageUrl: res.dataUrl || '' }));
    setImageError(null);
  };

  const handleSaveItem = (e: FormEvent) => {
    e.preventDefault();
    if (!draft.title.trim() || !draft.shopName.trim() || !draft.category.trim()) {
      setFormError('เธเธฃเธธเธ“เธฒเธเธฃเธญเธเธเธทเนเธญเธชเธดเธเธเนเธฒ เธเธทเนเธญเธฃเนเธฒเธ เนเธฅเธฐเธซเธกเธงเธ”เธซเธกเธนเน');
      return;
    }
    const affiliateUrl = draft.affiliateUrl.trim();
    if (affiliateUrl && !detectAffiliatePlatform(affiliateUrl)) {
      setFormError('เธฅเธดเธเธเนเธฃเธฑเธเธเนเธฒเธเธญเธกเธ•เนเธญเธเน€เธเนเธ Shopee เธซเธฃเธทเธญ Lazada เธ•เธฒเธกเนเธ”เน€เธกเธเธ—เธตเนเธฃเธญเธเธฃเธฑเธ');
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
        'เธฃเธญเธเธฃเธฑเธเน€เธเธเธฒเธฐ shopee.co.th, shope.ee, shp.ee, collshp.com, lazada.co.th, s.lazada.co.th เธซเธฃเธทเธญ c.lazada.co.th'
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
      setBulkError('เนเธกเนเธเธเธฅเธดเธเธเนเนเธซเธกเนเธ—เธตเนเธเธฅเธญเธ”เธ เธฑเธข เธเธฃเธธเธ“เธฒเธ•เธฃเธงเธเธชเธญเธเนเธ”เน€เธกเธเนเธฅเธฐเธฃเธฒเธขเธเธฒเธฃเธเนเธณ');
      return;
    }
    onUpdateItems(parsed.items);
    const importedCount = parsed.items.length - items.length;
    const syncResult = onSyncGoogleSheets ? await onSyncGoogleSheets() : null;
    setBulkNotice(
      `เน€เธเธดเธ”เธเธฒเธข ${importedCount} เธฃเธฒเธขเธเธฒเธฃเนเธฅเนเธง${parsed.skipped ? ` ยท เธเนเธฒเธก ${parsed.skipped} เธฃเธฒเธขเธเธฒเธฃเธเนเธณ/เนเธกเนเธเธฅเธญเธ”เธ เธฑเธข` : ''}${syncResult ? ` ยท ${syncResult.ok ? 'เธเธดเธเธเน Google Sheets เธชเธณเน€เธฃเนเธ' : syncResult.message}` : ''}`
    );
    setBulkPaste('');
  };

  return (
    <div data-testid="owner-affiliate-manager" className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="font-display text-base font-semibold text-navy-900">
            เธฃเนเธฒเธเนเธเธฐเธเธณ Shopee / Lazada (Affiliate)
          </h3>
          <p className="text-xs text-slate-600 mt-0.5">
            เธงเธฒเธเธฅเธดเธเธเนเธฃเธฑเธเธเนเธฒเธเธญเธกเนเธ”เนเน€เธเธเธฒเธฐเนเธ”เน€เธกเธเธ—เธตเนเธฃเธญเธเธฃเธฑเธ เธฃเธฐเธเธเธ•เธฃเธงเธเธเธฑเธเนเธเธฅเธ•เธเธญเธฃเนเธกเธญเธฑเธ•เนเธเธกเธฑเธ•เธด
          </p>
        </div>

        <section className="rounded-xl border border-slate-700 bg-slate-900 p-4 space-y-3 text-white">
          <div>
            <h4 className="text-sm font-bold">โก เธงเธฒเธเธฅเธดเธเธเนเนเธเธเธเธฅเธธเนเธก (Bulk Paste)</h4>
            <p className="mt-1 text-xs text-slate-300">
              เธฃเธญเธเธฃเธฑเธ URL เธฅเนเธงเธเธซเธฃเธทเธญ <code>เธเธทเนเธญ | URL | เธฃเธฒเธเธฒ | เธซเธกเธงเธ”เธซเธกเธนเน</code> เนเธฅเธฐ Tab เธเธฒเธ Excel
            </p>
          </div>
          <textarea
            value={bulkPaste}
            onChange={(event) => setBulkPaste(event.target.value)}
            rows={6}
            placeholder={'https://shopee.co.th/...\\nเธเธทเนเธญเธชเธดเธเธเนเธฒ | https://lazada.co.th/... | เธฟ290 | เน€เธเธฃเธทเนเธญเธเธกเธทเธญเธเนเธฒเธ'}
            className="w-full rounded-lg border border-slate-600 bg-slate-950 px-3 py-2 text-sm text-white placeholder:text-slate-500"
          />
          {bulkError && <p className="text-xs text-red-300">{bulkError}</p>}
          {bulkNotice && <p className="text-xs text-emerald-300">{bulkNotice}</p>}
          <button
            type="button"
            onClick={() => void handleBulkImport()}
            disabled={!bulkPaste.trim()}
            className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-bold text-slate-950 bg-amber-400 hover:bg-amber-300 rounded-lg disabled:opacity-50"
          >
            โก เนเธเธฅเธเนเธฅเธฐเน€เธเธดเธ”เธเธฒเธขเธ—เธฑเนเธเธซเธกเธ”เนเธเธเธฅเธดเธเน€เธ”เธตเธขเธง
          </button>
        </section>
        <button
          type="button"
          data-testid="affiliate-add-btn"
          onClick={openAdd}
          className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-navy-900 hover:bg-navy-800 rounded-lg"
        >
          <Plus className="w-3.5 h-3.5" aria-hidden="true" />
          <span>+ เน€เธเธดเนเธกเธชเธดเธเธเนเธฒ/เธฃเนเธฒเธเนเธเธฐเธเธณ</span>
        </button>
      </div>

      <div className="flex flex-wrap gap-2">
        {(
          [
            ['ALL', 'เธ—เธฑเนเธเธซเธกเธ”'],
            ['PENDING_LINK', 'เธฃเธญเธญเธเธธเธกเธฑเธ•เธดเธฅเธดเธเธเน'],
            ['ACTIVE', 'เน€เธเธดเธ”เธฅเธดเธเธเนเนเธฅเนเธง'],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            data-testid={`affiliate-filter-${id}`}
            onClick={() => setFilter(id)}
            className={`px-3 py-1.5 text-xs font-semibold rounded-lg border ${
              filter === id
                ? 'bg-navy-900 text-white border-navy-900'
                : 'bg-white text-slate-600 border-slate-300'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {formOpen && (
        <form
          onSubmit={handleSaveItem}
          className="bg-white border border-slate-200 rounded-xl p-4 space-y-3"
        >
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <input
              value={draft.title}
              onChange={(e) => setDraft({ ...draft, title: e.target.value })}
              placeholder="เธเธทเนเธญเธชเธดเธเธเนเธฒ / เธญเธธเธเธเธฃเธ“เน"
              className="px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
            <input
              value={draft.shopName}
              onChange={(e) => setDraft({ ...draft, shopName: e.target.value })}
              placeholder="เธเธทเนเธญเธฃเนเธฒเธเธเนเธฒเธเธ Shopee / Lazada"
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
              placeholder="เธซเธกเธงเธ”เธซเธกเธนเน"
              className="px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
            <input
              value={draft.priceHint}
              onChange={(e) => setDraft({ ...draft, priceHint: e.target.value })}
              placeholder="เธฃเธฒเธเธฒเธญเนเธฒเธเธญเธดเธ เน€เธเนเธ เธฟ290 โ€“ เธฟ450"
              className="px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
            <input
              value={draft.imageUrl}
              onChange={(e) => setDraft({ ...draft, imageUrl: e.target.value })}
              placeholder="URL เธฃเธนเธเธชเธดเธเธเนเธฒ"
              className="px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>
          <textarea
            value={draft.specNote}
            onChange={(e) => setDraft({ ...draft, specNote: e.target.value })}
            placeholder="เน€เธซเธ•เธธเธเธฅเธ—เธตเนเธเนเธฒเธเนเธเธฐเธเธณ / เธชเน€เธเธเธชเธณเธเธฑเธ"
            rows={3}
            className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
          />
          <input
            value={draft.affiliateUrl}
            onChange={(e) => setDraft({ ...draft, affiliateUrl: e.target.value })}
            placeholder="เธฅเธดเธเธเนเธฃเธฑเธเธเนเธฒเธเธญเธก (เธงเนเธฒเธเนเธงเนเธฃเธฐเธซเธงเนเธฒเธเธฃเธญเธญเธเธธเธกเธฑเธ•เธด)"
            className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
          />
          <div className="flex flex-wrap items-center gap-3">
            <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700">
              <input
                type="checkbox"
                checked={draft.isVisible}
                onChange={(e) =>
                  setDraft({ ...draft, isVisible: e.target.checked })
                }
              />
              เนเธชเธ”เธเธฃเธฒเธขเธเธฒเธฃเธเธตเนเธเธเธซเธเนเธฒเน€เธงเนเธ
            </label>
            <label className="inline-flex items-center gap-2 text-xs font-semibold text-blue-800 cursor-pointer">
              <Upload className="w-3.5 h-3.5" aria-hidden="true" />
              เธญเธฑเธเนเธซเธฅเธ”เธฃเธนเธเธขเนเธญเธญเธฑเธ•เนเธเธกเธฑเธ•เธด
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp"
                onChange={handleImageUpload}
                className="hidden"
              />
            </label>
          </div>
          {imageError && <p className="text-xs text-red-700">{imageError}</p>}
          {formError && <p className="text-xs text-red-700">{formError}</p>}
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setFormOpen(false)}
              className="px-3 py-2 text-xs font-semibold text-slate-600 border border-slate-300 rounded-lg"
            >
              เธขเธเน€เธฅเธดเธ
            </button>
            <button
              type="submit"
              className="px-3 py-2 text-xs font-semibold text-white bg-navy-900 rounded-lg"
            >
              เธเธฑเธเธ—เธถเธ
            </button>
          </div>
        </form>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
        {visibleItems.map((item) => (
          <article
            key={item.id}
            data-testid={`owner-affiliate-card-${item.id}`}
            className="bg-white border border-slate-200 rounded-xl p-4 space-y-3"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-xs font-semibold text-blue-800">{item.category}</p>
                <h4 className="text-sm font-bold text-navy-900">{item.title}</h4>
                <p className="text-xs text-slate-600">{item.shopName} ยท {item.platform}</p>
              </div>
              <span
                className={`px-2 py-1 text-[11px] font-bold rounded ${
                  item.status === 'ACTIVE'
                    ? 'bg-emerald-50 text-emerald-800'
                    : 'bg-amber-50 text-amber-900'
                }`}
              >
                {item.status === 'ACTIVE' ? 'เน€เธเธดเธ”เธฅเธดเธเธเนเนเธฅเนเธง' : 'เธฃเธญเธญเธเธธเธกเธฑเธ•เธดเธฅเธดเธเธเน'}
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
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-white bg-orange-500 rounded-lg"
              >
                <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                <span>๐”— เธงเธฒเธเธฅเธดเธเธเนเธฃเธฑเธเธเนเธฒเธเธญเธก</span>
              </button>
            )}
            {linkEditingId === item.id && (
              <form onSubmit={handleSaveLink} className="space-y-2">
                <input
                  value={linkDraft}
                  onChange={(e) => setLinkDraft(e.target.value)}
                  placeholder="เธงเธฒเธเธฅเธดเธเธเน Shopee / Lazada"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
                {linkError && <p className="text-xs text-red-700">{linkError}</p>}
                <button
                  type="submit"
                  className="px-3 py-2 text-xs font-semibold text-white bg-navy-900 rounded-lg"
                >
                  เธเธฑเธเธ—เธถเธ
                </button>
              </form>
            )}
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => openEdit(item)}
                className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-slate-700 bg-slate-100 rounded-lg"
              >
                <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                เนเธเนเนเธ
              </button>
              <button
                type="button"
                onClick={() => toggleVisibility(item.id)}
                className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-slate-700 bg-slate-100 rounded-lg"
              >
                {item.isVisible ? (
                  <EyeOff className="w-3.5 h-3.5" aria-hidden="true" />
                ) : (
                  <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                )}
                {item.isVisible ? 'เธเธดเธ”เนเธชเธ”เธเธเธฅ' : 'เน€เธเธดเธ”เนเธชเธ”เธเธเธฅ'}
              </button>
              <button
                type="button"
                onClick={() => onUpdateItems(items.filter((entry) => entry.id !== item.id))}
                className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-red-700 bg-red-50 rounded-lg"
              >
                <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                เธฅเธ
              </button>
            </div>
          </article>
        ))}
      </div>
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
    projectTitle: 'เธฃเธฐเธเธเนเธเนเธเธเนเธญเธกเธญเธฒเธเธฒเธฃ, เธเธฅเธฑเธเธญเธฐเนเธซเธฅเน เนเธฅเธฐเนเธเนเธเน€เธ•เธทเธญเธ LINE OA',
    scopeSummary:
      'เธฃเธฐเธเธ Web App เนเธเนเธเธฒเธเธเธเธกเธทเธญเธ–เธทเธญเนเธฅเธฐเธเธญเธกเธเธดเธงเน€เธ•เธญเธฃเน, เธเธฑเธเธ—เธถเธเธเธฒเธเธเนเธญเธก/PM, เธ•เธฑเธ”เธชเธ•เนเธญเธเธญเธฐเนเธซเธฅเน เนเธฅเธฐเนเธเนเธเน€เธ•เธทเธญเธเธเนเธฒเธ LINE OA',
    oneTimePriceThb: 18500,
    monthlyFeeThb: 3500,
    monthlySetupFeeThb: 2500,
    validDays: 15,
    optionFocus: 'BOTH',
    status: 'DRAFT',
    notes:
      'เนเธเธเธเธฒเธขเธเธฒเธ”เธฃเธงเธกเธ•เธดเธ”เธ•เธฑเนเธเธเธเธเธฑเธเธเธตเธฅเธนเธเธเนเธฒ + เธเธฃเธฐเธเธฑเธเนเธเนเธเธฑเนเธ 30 เธงเธฑเธ / เนเธเธเธฃเธฒเธขเน€เธ”เธทเธญเธเธฃเธงเธกเธ”เธนเนเธฅเธเธงเธฒเธกเน€เธชเธ–เธตเธขเธฃเธ•เธฅเธญเธ”เธชเธฑเธเธเธฒ',
  };
}

const QUOTATION_STATUS_LABELS: Record<QuotationStatus, string> = {
  DRAFT: 'เธเธเธฑเธเธฃเนเธฒเธ',
  SENT: 'เธชเนเธเธฅเธนเธเธเนเธฒเนเธฅเนเธง',
  ACCEPTED: 'เธ•เธเธฅเธเธชเธฑเนเธเธเธทเนเธญ',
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
      notes: `เธญเนเธฒเธเธญเธดเธเนเธเธเธฃเธฐเน€เธกเธดเธเน€เธเธทเนเธญเธเธ•เนเธ ${lead.docNumber}${lead.priceRangeDisplay ? ` (${lead.priceRangeDisplay})` : ''} ยท เธขเธทเธเธขเธฑเธเธฃเธฒเธเธฒเธชเธธเธ—เธเธดเนเธฅเนเธง`,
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
      setError(res.error || 'เธเธฃเธธเธ“เธฒเธ•เธฃเธงเธเธชเธญเธเธเนเธญเธกเธนเธฅเนเธเน€เธชเธเธญเธฃเธฒเธเธฒ');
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
              เธเธฅเธฑเธเนเธเน€เธชเธเธญเธฃเธฒเธเธฒ (Quotation Builder ยท เธเธฒเธขเธเธฒเธ” vs เธฃเธฒเธขเน€เธ”เธทเธญเธ)
            </h3>
            {leadCount > 0 && (
              <span
                data-testid="quotations-lead-badge"
                className="inline-flex items-center px-2 py-0.5 text-[11px] font-bold text-white bg-red-600 rounded-full tabular-nums"
              >
                LEAD เนเธซเธกเน {leadCount}
              </span>
            )}
          </div>
          <p className="text-xs text-slate-600 mt-0.5">
            เธชเธฃเนเธฒเธเนเธเน€เธชเธเธญเธฃเธฒเธเธฒเน€เธเธฃเธตเธขเธเน€เธ—เธตเธขเธเนเธเนเธเน€เธเธเธเธฒเธขเธเธฒเธ”เนเธเนเธ”เธเธฑเธเนเธเธเธ”เธนเนเธฅเธฃเธฒเธขเน€เธ”เธทเธญเธ เธซเธฃเธทเธญเธ”เธถเธเธเธณเธเธญเธเธฃเธฐเน€เธกเธดเธเธฃเธฒเธเธฒ (LEAD) เธเธฒเธเธซเธเนเธฒเน€เธงเนเธเธกเธฒเธญเธญเธเนเธเน€เธชเธเธญเธฃเธฒเธเธฒเธ•เธฑเธงเธเธฃเธดเธเธเธฃเนเธญเธก QR เธกเธฑเธ”เธเธณเนเธ”เนเธ—เธฑเธเธ—เธต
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
          <span>{formOpen ? 'เธเนเธญเธเธเธญเธฃเนเธกเนเธเน€เธชเธเธญเธฃเธฒเธเธฒ' : 'เธชเธฃเนเธฒเธเนเธเน€เธชเธเธญเธฃเธฒเธเธฒเนเธซเธกเน'}</span>
        </button>
      </div>

      {/* Quick 1-Click Standard Service Package Presets */}
      <div
        data-testid="quotation-service-presets"
        className="bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-2.5"
      >
        <p className="text-xs font-semibold text-navy-900">
          เน€เธฅเธทเธญเธเธเธฒเธเนเธเนเธเน€เธเธเธเธฃเธดเธเธฒเธฃเธกเธฒเธ•เธฃเธเธฒเธ (เธเธ”เน€เธเธทเนเธญเธ”เธถเธเธเธทเนเธญเธเธฃเธดเธเธฒเธฃเนเธฅเธฐเธฃเธฒเธเธฒเธฅเธเนเธเน€เธชเธเธญเธฃเธฒเธเธฒเธ—เธฑเธเธ—เธต)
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
                เธเธณเธฅเธฑเธเธ”เธถเธเธเนเธญเธกเธนเธฅเธเธฒเธเธเธณเธเธญเธเธฃเธฐเน€เธกเธดเธเธฃเธฒเธเธฒ <strong>{convertingLeadRef}</strong> โ€” เธฃเธฐเธเธธเธฃเธฒเธเธฒเธชเธธเธ—เธเธดเธ—เธตเนเธ•เธเธฅเธเนเธฅเนเธงเธเธ”เธเธฑเธเธ—เธถเธเน€เธเธทเนเธญเธญเธญเธเนเธเน€เธชเธเธญเธฃเธฒเธเธฒเธ•เธฑเธงเธเธฃเธดเธ + QR เธกเธฑเธ”เธเธณเนเธ”เนเน€เธฅเธขเธเธฃเธฑเธ
              </span>
              <button
                type="button"
                onClick={() => setConvertingLeadRef(null)}
                className="text-blue-700 font-semibold hover:underline shrink-0"
              >
                เธเธดเธ”เนเธ–เธ
              </button>
            </div>
          )}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label
                htmlFor="qt-client-name"
                className="block text-xs font-semibold text-slate-700 mb-1.5"
              >
                เธเธทเนเธญเธฅเธนเธเธเนเธฒ / เธญเธฒเธเธฒเธฃ / เธเธดเธ•เธดเธเธธเธเธเธฅ *
              </label>
              <input
                id="qt-client-name"
                type="text"
                required
                value={draft.clientName}
                onChange={(e) =>
                  setDraft((prev) => ({ ...prev, clientName: e.target.value }))
                }
                placeholder="เน€เธเนเธ เธเธดเธ•เธดเธเธธเธเธเธฅเธญเธฒเธเธฒเธฃเธเธธเธ” เน€เธ”เธญเธฐเธชเธเธฒเธข"
                className="w-full px-3.5 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-700"
              />
            </div>

            <div>
              <label
                htmlFor="qt-client-contact"
                className="block text-xs font-semibold text-slate-700 mb-1.5"
              >
                เธเธทเนเธญเธเธนเนเธ•เธดเธ”เธ•เนเธญ / เธ•เธณเนเธซเธเนเธ
              </label>
              <input
                id="qt-client-contact"
                type="text"
                value={draft.clientContact}
                onChange={(e) =>
                  setDraft((prev) => ({ ...prev, clientContact: e.target.value }))
                }
                placeholder="เน€เธเนเธ เธเธนเนเธเธฑเธ”เธเธฒเธฃเธญเธฒเธเธฒเธฃ / เธเนเธฒเธขเธเธฑเธ”เธเธทเนเธญ"
                className="w-full px-3.5 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-700"
              />
            </div>

            <div className="md:col-span-2">
              <label
                htmlFor="qt-project-title"
                className="block text-xs font-semibold text-slate-700 mb-1.5"
              >
                เธเธทเนเธญเธฃเธฐเธเธ / เธซเธฑเธงเธเนเธญเนเธเธฃเธเธเธฒเธฃ *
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
                เธเธญเธเน€เธเธ•เธเธฒเธเธ—เธตเนเธชเนเธเธกเธญเธ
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
                เธฃเธฒเธเธฒเธเธฒเธขเธเธฒเธ”เธเธญเธฃเนเธชเนเธเนเธ” (เธเธฒเธ—)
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
                เธเนเธฒเธเธฃเธดเธเธฒเธฃเธ”เธนเนเธฅเธฃเธฒเธขเน€เธ”เธทเธญเธ (เธเธฒเธ—/เน€เธ”เธทเธญเธ)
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
                เธเนเธฒเธ•เธดเธ”เธ•เธฑเนเธเน€เธฃเธดเนเธกเธ•เนเธเนเธเธเธฃเธฒเธขเน€เธ”เธทเธญเธ (เธเธฒเธ—)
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
                  เธฃเธนเธเนเธเธเนเธเนเธเน€เธเธเนเธเนเธเน€เธชเธเธญเธฃเธฒเธเธฒ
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
                  <option value="BOTH">เน€เธ—เธตเธขเธเธ—เธฑเนเธเธเธฒเธขเธเธฒเธ” &amp; เธฃเธฒเธขเน€เธ”เธทเธญเธ</option>
                  <option value="ONE_TIME">เน€เธเธเธฒเธฐเธเธฒเธขเธเธฒเธ”เนเธเนเธ”</option>
                  <option value="MONTHLY_SAAS">เน€เธเธเธฒเธฐเธ”เธนเนเธฅเธฃเธฒเธขเน€เธ”เธทเธญเธ</option>
                </select>
              </div>

              <div>
                <label
                  htmlFor="qt-valid-days"
                  className="block text-xs font-semibold text-slate-700 mb-1.5"
                >
                  เธขเธทเธเธฃเธฒเธเธฒ (เธงเธฑเธ)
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
              เธขเธเน€เธฅเธดเธ
            </button>
            <button
              type="submit"
              className="px-5 py-2 text-xs font-semibold text-white bg-navy-900 rounded-lg hover:bg-navy-800 transition-colors"
            >
              เธเธฑเธเธ—เธถเธเนเธเน€เธชเธเธญเธฃเธฒเธเธฒ
            </button>
          </div>
        </form>
      )}

      {quotations.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-8 text-center text-sm text-slate-600">
          เธขเธฑเธเนเธกเนเธกเธตเนเธเน€เธชเธเธญเธฃเธฒเธเธฒ เธเธ” &quot;เธชเธฃเนเธฒเธเนเธเน€เธชเธเธญเธฃเธฒเธเธฒเนเธซเธกเน&quot; เน€เธเธทเนเธญเธญเธญเธเน€เธญเธเธชเธฒเธฃเน€เธเธฃเธตเธขเธเน€เธ—เธตเธขเธเธฃเธฒเธเธฒเธเธฒเธขเธเธฒเธ”เนเธฅเธฐเธฃเธฒเธขเน€เธ”เธทเธญเธ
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
                        <span aria-hidden="true">ยท</span>
                        <span className="font-mono">เธขเธทเธเธฃเธฒเธเธฒเธ–เธถเธ {validUntil}</span>
                      </div>
                      <h4 className="font-display text-base font-semibold text-navy-900 mt-1">
                        {q.clientName}
                      </h4>
                      {q.clientContact && (
                        <p className="text-xs font-mono text-blue-800 mt-0.5">
                          เธ•เธดเธ”เธ•เนเธญ: {q.clientContact}
                        </p>
                      )}
                      <p className="text-xs text-slate-600 mt-0.5">{q.projectTitle}</p>
                    </div>

                    <button
                      type="button"
                      onClick={() => onDeleteQuotation(q.id)}
                      aria-label={`เธฅเธเนเธเน€เธชเธเธญเธฃเธฒเธเธฒ ${q.docNumber}`}
                      className="inline-flex items-center justify-center w-8 h-8 rounded-lg border border-slate-200 text-slate-500 hover:text-red-700 hover:border-red-200 hover:bg-red-50 transition-colors shrink-0"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  {isLead && q.priceRangeDisplay ? (
                    <div className="p-3 text-xs bg-red-50/70 border border-red-200 rounded-lg space-y-1">
                      <p className="text-red-800 font-semibold">
                        เธเนเธงเธเธฃเธฒเธเธฒเธเธฃเธฐเน€เธกเธดเธเน€เธเธทเนเธญเธเธ•เนเธ: <span className="font-mono">{q.priceRangeDisplay}</span>
                      </p>
                      {q.selectedAddons && q.selectedAddons.length > 0 && (
                        <p className="text-slate-700">
                          Add-ons: {q.selectedAddons.join(' ยท ')}
                        </p>
                      )}
                      {q.leadRequestConfirmed && (
                        <p className="text-emerald-800 font-semibold">
                          โ“ เธฅเธนเธเธเนเธฒเธเธ”เธชเนเธเธเธณเธเธญเนเธซเนเธเนเธฒเธเธขเธทเธเธขเธฑเธเธฃเธฒเธเธฒเธเธฃเธดเธเนเธฅเนเธง
                        </p>
                      )}
                    </div>
                  ) : (
                    <div className="grid grid-cols-2 gap-3 text-xs bg-slate-50 border border-slate-200 rounded-lg p-3">
                      <div>
                        <p className="text-slate-500">เธเธฒเธขเธเธฒเธ” (One-Time)</p>
                        <p className="font-mono text-base font-bold text-navy-900 tabular-nums mt-0.5">
                          {formatThb(q.oneTimePriceThb)}
                        </p>
                      </div>
                      <div>
                        <p className="text-slate-500">เธ”เธนเนเธฅเธฃเธฒเธขเน€เธ”เธทเธญเธ (SaaS)</p>
                        <p className="font-mono text-base font-bold text-emerald-700 tabular-nums mt-0.5">
                          {formatThb(q.monthlyFeeThb)}/เธ”.
                        </p>
                      </div>
                    </div>
                  )}
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-slate-100">
                  <select
                    aria-label={`เธชเธ–เธฒเธเธฐเนเธเน€เธชเธเธญเธฃเธฒเธเธฒ ${q.docNumber}`}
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
                        <span>เธญเธญเธเนเธเน€เธชเธเธญเธฃเธฒเธเธฒเธ•เธฑเธงเธเธฃเธดเธ</span>
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => onOpenAgreementFromQuotation(q)}
                      className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-navy-900 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap"
                    >
                      <FileCheck className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>เธชเธฑเธเธเธฒเธเนเธฒเธ (PDF)</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => onOpenQuotationDoc(q.id)}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-navy-900 rounded-lg hover:bg-navy-800 transition-colors whitespace-nowrap"
                    >
                      <Printer className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>เธเธดเธกเธเนเนเธเน€เธชเธเธญเธฃเธฒเธเธฒ (PDF)</span>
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
          เธเธฃเธฐเธงเธฑเธ•เธดเธเธฒเธฃเธฃเธฑเธเธเธณเธฃเธฐเธฃเธฒเธขเน€เธ”เธทเธญเธ &amp; เธญเธญเธเนเธเนเธเนเธเธซเธเธตเน (Monthly Billing Ledger)
        </h3>
        <p className="text-xs text-slate-600 mt-0.5">
          เธเธฑเธเธ—เธถเธเธเธดเธฅเธฃเธฒเธขเน€เธ”เธทเธญเธเธญเธฑเธ•เนเธเธกเธฑเธ•เธดเน€เธกเธทเนเธญเธเธ”เธขเธทเธเธขเธฑเธเธฃเธฑเธเน€เธเธดเธ เธซเธฃเธทเธญเน€เธฅเธทเธญเธเธญเธญเธเนเธเนเธเนเธเธซเธเธตเน / เนเธเน€เธชเธฃเนเธเธฃเธฑเธเน€เธเธดเธ A4 เธเธฃเนเธญเธก QR เธชเนเธเธชเธฅเธดเธเธ—เธฒเธ Line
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
            เน€เธฅเธทเธญเธเธฅเธนเธเธเนเธฒเธฃเธฒเธขเน€เธ”เธทเธญเธ (Monthly SaaS)
          </label>
          <select
            id="bill-app-select"
            value={activeAppId}
            onChange={(e) => setSelectedAppId(e.target.value)}
            disabled={monthlyApps.length === 0}
            className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-700 disabled:bg-slate-100"
          >
            {monthlyApps.length === 0 ? (
              <option value="">เธขเธฑเธเนเธกเนเธกเธตเนเธเธฃเน€เธเธเธ”เธนเนเธฅเธฃเธฒเธขเน€เธ”เธทเธญเธ</option>
            ) : (
              monthlyApps.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.companyName} โ€” {a.appName} ({formatThb(a.monthlyFeeThb)}/เธ”.)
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
            เธฃเธญเธเธเธดเธฅ (เน€เธ”เธทเธญเธ)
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
          <span>เธญเธญเธเนเธเนเธเนเธเธซเธเธตเน &amp; เน€เธเธดเธ” PDF</span>
        </button>
      </form>

      {/* Billing History Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        {billingHistory.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-600">
            เธขเธฑเธเนเธกเนเธกเธตเธเธฃเธฐเธงเธฑเธ•เธดเธเธดเธฅเธฃเธฒเธขเน€เธ”เธทเธญเธ เธเธ”เธญเธญเธเนเธเนเธเนเธเธซเธเธตเนเธ”เนเธฒเธเธเธเธซเธฃเธทเธญเธเธ”เธขเธทเธเธขเธฑเธเธฃเธฑเธเน€เธเธดเธเธ—เธตเนเธเธฒเธฃเนเธ”เนเธเธฃเน€เธเธเธฃเธฒเธขเน€เธ”เธทเธญเธ
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                <tr>
                  <th className="py-3 px-4 font-semibold">เน€เธฅเธเธ—เธตเนเธเธดเธฅ / เธฃเธญเธเน€เธ”เธทเธญเธ</th>
                  <th className="py-3 px-4 font-semibold">เธฅเธนเธเธเนเธฒ / เธฃเธฐเธเธ</th>
                  <th className="py-3 px-4 font-semibold text-right">เธขเธญเธ”เน€เธเธดเธ</th>
                  <th className="py-3 px-4 font-semibold">เธชเธ–เธฒเธเธฐ</th>
                  <th className="py-3 px-4 font-semibold text-right">เธเธฑเธ”เธเธฒเธฃ</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {billingHistory.map((rec) => {
                  const isPaid = rec.status === 'PAID';
                  return (
                    <tr key={rec.id} className="hover:bg-slate-50/70">
                      <td className="py-3.5 px-4 font-mono whitespace-nowrap">
                        <p className="font-semibold text-navy-900">{rec.invoiceRef}</p>
                        <p className="text-slate-500 mt-0.5">เธฃเธญเธ {rec.billingMonth}</p>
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
                          {isPaid ? 'เธเธณเธฃเธฐเนเธฅเนเธง (PAID)' : 'เธฃเธญเธเธณเธฃเธฐ (INVOICED)'}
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
                            <span>เธเธดเธกเธเน PDF</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => onDeleteBillingRecord(rec.id)}
                            aria-label={`เธฅเธเธเธดเธฅ ${rec.invoiceRef}`}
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
  NONE: 'เธขเธฑเธเนเธกเนเธ—เธฑเธเธฅเธนเธเธเนเธฒ',
  CONTACTED: 'เธ—เธฑเธเน€เธชเธเธญ MA เนเธฅเนเธง',
  RENEWED: 'เธ•เนเธญเธชเธฑเธเธเธฒ MA เนเธฅเนเธง',
};

const STAGE_LABELS: Record<FuturePlanStage, string> = {
  PLANNED: 'เธงเธฒเธเนเธเธ',
  BUILDING: 'เธเธณเธฅเธฑเธเธเธฑเธ’เธเธฒ',
  READY: 'เธเธฃเนเธญเธกเธเธฒเธข',
};

const STAGE_CLASSES: Record<FuturePlanStage, string> = {
  PLANNED: 'bg-slate-100 text-slate-700 border-slate-300',
  BUILDING: 'bg-blue-50 text-blue-800 border-blue-200',
  READY: 'bg-emerald-50 text-emerald-800 border-emerald-200',
};

const PLAN_CATEGORIES: FuturePlanCategory[] = [
  'เธฃเธฐเธเธเนเธซเธกเน',
  'เธเธฃเธดเธเธฒเธฃเน€เธชเธฃเธดเธก MA',
  'เนเธเธเธเธฒเธฃเธ•เธฅเธฒเธ”',
  'เธเธฃเธฑเธเธเธฃเธธเธเน€เธเธฃเธทเนเธญเธเธกเธทเธญ',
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
  const [planCategory, setPlanCategory] = useState<FuturePlanCategory>('เธฃเธฐเธเธเนเธซเธกเน');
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
      setPlanError(res.error || 'เธเธฃเธธเธ“เธฒเธฃเธฐเธเธธเธเธทเนเธญเนเธเธเธเธฒเธ');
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
              เธเธดเธงเนเธเนเธเน€เธ•เธทเธญเธเธซเธกเธ”เธเธฃเธฐเธเธฑเธเนเธเนเธเธฑเนเธ 30 เธงเธฑเธ &amp; เน€เธชเธเธญเธ•เนเธญเธชเธฑเธเธเธฒ MA
            </h3>
            <p className="text-xs text-slate-600 mt-0.5">
              เธฃเธฐเธเธเธเธฐเนเธเนเธเน€เธ•เธทเธญเธเธญเธฑเธ•เนเธเธกเธฑเธ•เธดเน€เธกเธทเนเธญเธฅเธนเธเธเนเธฒเธเธทเนเธญเธเธฒเธ”เน€เธซเธฅเธทเธญเธเธฃเธฐเธเธฑเธเนเธกเนเน€เธเธดเธ 7 เธงเธฑเธ เธซเธฃเธทเธญเธเธฃเธเธเธณเธซเธเธ”เนเธฅเนเธง เน€เธเธทเนเธญเธเธฑเธ”เธฅเธญเธเธเนเธญเธเธงเธฒเธกเธ—เธฑเธเน€เธชเธเธญ MA เธฃเธฒเธขเธเธตเธ—เธฒเธ Line เนเธ”เนเธ—เธฑเธเธ—เธต
            </p>
          </div>
        </div>

        {alerts.length === 0 ? (
          <div className="bg-white border border-slate-200 rounded-xl p-6 text-sm text-slate-600">
            เธขเธฑเธเนเธกเนเธกเธตเนเธเธฃเน€เธเธเธเธฒเธขเธเธฒเธ”เนเธเนเธ”เนเธเธฃเธฐเธเธ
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
                        ยท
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
                        ยท
                      </span>
                      <span className="font-mono text-slate-500">
                        เธชเธดเนเธเธชเธธเธ” {warranty.warrantyEndDate}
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
                          <span>เธเธฑเธ”เธฅเธญเธเธเนเธญเธเธงเธฒเธก Line เนเธฅเนเธง</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>เธเธฑเธ”เธฅเธญเธเธเนเธญเธเธงเธฒเธกเธ—เธฑเธเน€เธชเธเธญ MA</span>
                        </>
                      )}
                    </button>

                    <select
                      aria-label={`เธชเธ–เธฒเธเธฐเธเธฒเธฃเธ•เธดเธ”เธ•เธฒเธก MA เธเธญเธ ${app.appName}`}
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
                เนเธเธเธเธฒเธเนเธฅเธฐเนเธกเธ”เธนเธฅเธ•เนเธญเธขเธญเธ”เนเธเธญเธเธฒเธเธ• (Future Plans Board)
              </h3>
              <p className="text-xs text-slate-600 mt-0.5">
                เธเธทเนเธเธ—เธตเนเธเธ”เนเธญเน€เธ”เธตเธขเธฃเธฐเธเธเนเธซเธกเน เนเธเนเธเน€เธเธเธเธฃเธดเธเธฒเธฃเน€เธชเธฃเธดเธก เธซเธฃเธทเธญเนเธเธเธเธขเธฒเธขเธเธฒเธเธเธญเธเน€เธเนเธฒเธเธญเธเน€เธงเนเธ เธเธฅเธดเธเธเธธเนเธกเธชเธ–เธฒเธเธฐเน€เธเธทเนเธญเธชเธฅเธฑเธเธเธฑเนเธเธเธงเธฒเธกเธเธทเธเธซเธเนเธฒเนเธ”เนเธ—เธฑเธเธ—เธต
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
            <span>{planFormOpen ? 'เธเนเธญเธเธเธญเธฃเนเธกเน€เธเธดเนเธกเนเธเธ' : 'เน€เธเธดเนเธกเนเธเธเธเธฒเธเนเธเธญเธเธฒเธเธ•'}</span>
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
                  เธเธทเนเธญเนเธเธเธเธฒเธ / เนเธกเธ”เธนเธฅเนเธซเธกเนเนเธเธญเธเธฒเธเธ• *
                </label>
                <input
                  id="plan-title"
                  type="text"
                  required
                  value={planTitle}
                  onChange={(e) => setPlanTitle(e.target.value)}
                  placeholder="เน€เธเนเธ เธฃเธฐเธเธเธญเธญเธเนเธเน€เธชเธฃเนเธเธเนเธฒเธชเนเธงเธเธเธฅเธฒเธเธเธฃเนเธญเธก QR PromptPay"
                  className="w-full px-3.5 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-700"
                />
              </div>

              <div>
                <label
                  htmlFor="plan-category"
                  className="block text-xs font-semibold text-slate-700 mb-1.5"
                >
                  เธซเธกเธงเธ”เธซเธกเธนเนเนเธเธเธเธฒเธ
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
                  เธฃเธฒเธขเธฅเธฐเน€เธญเธตเธขเธ” / เน€เธเนเธฒเธซเธกเธฒเธขเธฃเธฒเธเธฒเธซเธฃเธทเธญเธเธฅเธธเนเธกเธฅเธนเธเธเนเธฒ
                </label>
                <input
                  id="plan-note"
                  type="text"
                  value={planNote}
                  onChange={(e) => setPlanNote(e.target.value)}
                  placeholder="เน€เธเนเธ เธเธฒเธขเธเธนเนเธเธฑเธเธฃเธฐเธเธเนเธเนเธเธเนเธญเธกเธชเธณเธซเธฃเธฑเธเธเธญเธเนเธ” 100โ€“300 เธขเธนเธเธดเธ•"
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
                เธขเธเน€เธฅเธดเธ
              </button>
              <button
                type="submit"
                className="px-4 py-2 text-xs font-semibold text-white bg-navy-900 rounded-lg hover:bg-navy-800 transition-colors"
              >
                เธเธฑเธเธ—เธถเธเนเธเธเธเธฒเธ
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
                    aria-label={`เธฅเธเนเธเธเธเธฒเธ ${plan.title}`}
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
                  title="เธเธฅเธดเธเน€เธเธทเนเธญเน€เธเธฅเธตเนเธขเธเธเธฑเนเธเธเธงเธฒเธกเธเธทเธเธซเธเนเธฒ"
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
  ) => { ok: boolean; error?: string };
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

  const handlePasswordSubmit = (e: FormEvent) => {
    e.preventDefault();
    const res = onChangePassword(currentPw, newPw, confirmPw);
    if (!res.ok) {
      setPwError(res.error || 'เนเธกเนเธชเธฒเธกเธฒเธฃเธ–เน€เธเธฅเธตเนเธขเธเธฃเธซเธฑเธชเธเนเธฒเธเนเธ”เน');
      setPwSuccess(null);
      return;
    }
    setCurrentPw('');
    setNewPw('');
    setConfirmPw('');
    setPwError(null);
    setPwSuccess('เน€เธเธฅเธตเนเธขเธเธฃเธซเธฑเธชเธเนเธฒเธเน€เธเนเธฒเธเธญเธเน€เธงเนเธเน€เธฃเธตเธขเธเธฃเนเธญเธขเนเธฅเนเธง (เนเธเนเธฃเธซเธฑเธชเนเธซเธกเนเธเธตเนเนเธเธเธฃเธฑเนเธเธ–เธฑเธ”เนเธ)');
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
      setProfileError(res.error || 'เธเธฃเธธเธ“เธฒเธ•เธฃเธงเธเธชเธญเธเธเนเธญเธกเธนเธฅเธซเธเนเธฒเน€เธงเนเธ');
      setProfileSuccess(null);
      return;
    }
    setProfileError(null);
    setProfileSuccess(
      'เธเธฑเธเธ—เธถเธเธเนเธญเธกเธนเธฅเธซเธเนเธฒเน€เธงเนเธเนเธฅเนเธง เธญเธฑเธเน€เธ”เธ•เธเธเธซเธเนเธฒเนเธฃเธ เธเนเธญเธเธ—เธฒเธเธ•เธดเธ”เธ•เนเธญ QR Code เนเธฅเธฐเน€เธญเธเธชเธฒเธฃ PDF เธ—เธฑเธเธ—เธต'
    );
  };

  const handleResumeUpload = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    if (file.type !== 'application/pdf') {
      setToolsNotice('เธฃเธญเธเธฃเธฑเธเน€เธเธเธฒเธฐเนเธเธฅเนเน€เธญเธเธชเธฒเธฃ .pdf เน€เธ—เนเธฒเธเธฑเนเธ');
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setToolsNotice('เนเธเธฅเน Resume PDF เธเธงเธฃเธกเธตเธเธเธฒเธ”เนเธกเนเน€เธเธดเธ 5 MB');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string' && isSafePdfDataUrl(reader.result)) {
        onUploadResumePdf(reader.result, file.name);
        setToolsNotice(`เนเธเธเนเธเธฅเน Resume "${file.name}" เน€เธฃเธตเธขเธเธฃเนเธญเธขเนเธฅเนเธง`);
      } else {
        setToolsNotice('เนเธเธฅเน PDF เนเธกเนเธ–เธนเธเธ•เนเธญเธ เธเธฃเธธเธ“เธฒเธฅเธญเธเนเธซเธกเนเธญเธตเธเธเธฃเธฑเนเธ');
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
        'เธชเนเธเธญเธญเธเนเธเธฅเน HTML เธซเธเนเธฒเน€เธ”เธตเธขเธงเนเธเธ Read-Only (portfolio-sophonwit-mep.html) เน€เธฃเธตเธขเธเธฃเนเธญเธขเนเธฅเนเธง เนเธกเนเธกเธตเธเนเธญเธกเธนเธฅเนเธซเธกเธ”เน€เธเนเธฒเธเธญเธเน€เธงเนเธเธ•เธดเธ”เธญเธญเธเนเธ'
      );
    } catch {
      setToolsNotice('เนเธกเนเธชเธฒเธกเธฒเธฃเธ–เธชเนเธเธญเธญเธเนเธเธฅเน HTML เนเธ”เน เธเธฃเธธเธ“เธฒเธฅเธญเธเนเธซเธกเนเธญเธตเธเธเธฃเธฑเนเธ');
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
          setMotoApiError('เธขเธฑเธเนเธกเนเธเธฃเนเธญเธกเธเธณเน€เธเนเธฒเธเนเธญเธกเธนเธฅเธเธฒเธเธฅเธดเธเธเน Google Sheets');
          return;
        }
        const csv = await fetchGoogleSheetsCsv(motoSheetUrlInput);
        const analysis = parseSpreadsheetCsv(csv, 'motorcycle');
        if (analysis.target !== 'motorcycle') {
          setMotoApiError(
            'เนเธเธฅเนเธเธตเนเนเธกเนเนเธเนเธเนเธญเธกเธนเธฅเนเธเธงเนเธฃเธนเธกเธฃเธ– เธเธฃเธธเธ“เธฒเนเธเนเธฅเธดเธเธเนเธเธตเธ•เธฃเธ–'
          );
          return;
        }
        const res = onImportMotorcycles(analysis.motorcycleItems);
        if (!res.ok) {
          setMotoApiError(res.error || 'เธเธณเธเนเธญเธกเธนเธฅเธเธฒเธ Google Sheets เนเธกเนเธชเธณเน€เธฃเนเธ');
          return;
        }
        setMotoApiNotice(
          `เธ”เธถเธเธเนเธญเธกเธนเธฅเธฅเนเธฒเธชเธธเธ” ${analysis.motorcycleItems.length} เธฃเธฒเธขเธเธฒเธฃเธเธฒเธ Google Sheets เน€เธฃเธตเธขเธเธฃเนเธญเธขเนเธฅเนเธง`
        );
        return;
      }
      if (!onPullMotoSync) {
        setMotoApiError('เธเธฃเธธเธ“เธฒเธ•เธฑเนเธเธเนเธฒ Web App URL เธเนเธญเธเธ”เธถเธเธเนเธญเธกเธนเธฅ');
        return;
      }
      const res = await onPullMotoSync();
      if (res.ok) setMotoApiNotice(res.message);
      else setMotoApiError(res.message);
    } catch (err) {
      setMotoApiError(
        err instanceof Error
          ? err.message
          : 'เธ”เธถเธเธเนเธญเธกเธนเธฅเธฅเนเธฒเธชเธธเธ”เธเธฒเธ Google Sheets เนเธกเนเธชเธณเน€เธฃเนเธ'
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
            เธชเธณเธฃเธญเธเธเนเธญเธกเธนเธฅ เธชเนเธเธญเธญเธเน€เธงเนเธ เนเธฅเธฐเนเธเธฅเน Resume
          </h3>
          <p className="text-xs text-slate-500 mt-0.5">
            {backupReminder
              ? backupReminder.reason
              : 'เธเนเธญเธกเธนเธฅเธ—เธฑเนเธเธซเธกเธ”เธเธฑเธ”เน€เธเนเธเน€เธเธเธฒเธฐเธเธเน€เธเธฃเธทเนเธญเธเธเธตเน (100% Local) เนเธเธฐเธเธณเนเธซเนเธชเธณเธฃเธญเธเนเธเธฅเน .json เน€เธเนเธเธฃเธฐเธขเธฐ'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={onExportBackupJson}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-navy-900 rounded-lg hover:bg-navy-800 transition-colors whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" aria-hidden="true" />
            <span>๐’พ เธชเธณเธฃเธญเธเธเนเธญเธกเธนเธฅเน€เธงเนเธเธ—เธฑเนเธเธซเธกเธ” (.json)</span>
          </button>

          <button
            type="button"
            onClick={downloadCsvTemplatesAll}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-slate-950 bg-amber-500 border border-amber-600 rounded-lg hover:bg-amber-400 transition-colors whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" aria-hidden="true" />
            <span>๐“ เนเธซเธฅเธ”เนเธเธฅเนเนเธกเนเนเธเธ CSV เธ—เธธเธเธซเธกเธงเธ”</span>
          </button>

          <label className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer transition-colors whitespace-nowrap">
            <Upload className="w-3.5 h-3.5" aria-hidden="true" />
            <span>๐“ เธเธนเนเธเธทเธเธเนเธญเธกเธนเธฅเธเธฒเธเนเธเธฅเน (.json)</span>
            <input
              type="file"
              accept="application/json,.json"
              onChange={onImportBackupJson}
              className="sr-only"
            />
          </label>

          <button
            type="button"
            disabled={exportingHtml}
            onClick={handleExportHtml}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-blue-800 bg-blue-50 border border-blue-200 rounded-lg hover:bg-blue-100 disabled:opacity-60 transition-colors whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" aria-hidden="true" />
            <span>
              {exportingHtml ? 'เธเธณเธฅเธฑเธเธชเธฃเนเธฒเธเนเธเธฅเน .html...' : 'เธชเนเธเธญเธญเธเน€เธงเนเธเธซเธเนเธฒเน€เธ”เธตเธขเธง (.html)'}
            </span>
          </button>

          <label className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer transition-colors whitespace-nowrap">
            <Upload className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{customResumeFileName ? 'เน€เธเธฅเธตเนเธขเธเนเธเธฅเน Resume PDF' : 'เนเธเธเนเธเธฅเน Resume PDF'}</span>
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
                setToolsNotice('เธฅเธเนเธเธฅเน Resume PDF เธ—เธตเนเนเธเธเนเธงเนเนเธฅเนเธง');
              }}
              className="px-2.5 py-2 text-xs font-medium text-slate-500 hover:text-red-700 transition-colors whitespace-nowrap"
            >
              เธฅเนเธฒเธ PDF ({customResumeFileName})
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
            setStatsErr(res.error || 'เธฅเธดเธเธเน API เนเธกเนเธ–เธนเธเธ•เนเธญเธ');
            setStatsMsg(null);
            return;
          }
          setStatsErr(null);
          setStatsMsg(
            statsUrl.trim()
              ? 'เธเธฑเธเธ—เธถเธเธฅเธดเธเธเน API เธชเธ–เธดเธ•เธดเธเธฅเธเธฒเธเนเธฅเนเธง เธซเธเนเธฒเนเธฃเธเธเธฐเธ”เธถเธเธขเธญเธ”เธเธฒเธเธเนเธญเธกเนเธฅเธฐเธเธฒเธ PM เธญเธฑเธ•เนเธเธกเธฑเธ•เธด (เธซเธฒเธเธญเธญเธเนเธฅเธเนเธเธฐเนเธเนเธเนเธฒเธชเธณเธฃเธญเธ)'
              : 'เธฅเนเธฒเธเธฅเธดเธเธเน API เนเธฅเนเธง เธซเธเนเธฒเนเธฃเธเธเธฐเนเธเนเธ•เธฑเธงเน€เธฅเธเธเธฅเธเธฒเธเธชเธณเธฃเธญเธเธเธฒเธเธฃเธฐเธเธเธ•เธฒเธกเธเธเธ•เธด'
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
              เน€เธเธทเนเธญเธกเธ•เนเธญเธชเธ–เธดเธ•เธดเธเธฅเธเธฒเธเธเธฃเธดเธเธเธเธซเธเนเธฒ Portfolio (Live Stats Widget)
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              เธงเธฒเธเธฅเธดเธเธเน Read-only Endpoint (HTTPS) เธเธฒเธเนเธญเธเธเธฒเธเธเนเธฒเธ Galaxy STAFF Service เน€เธเธทเนเธญเธ”เธถเธเธขเธญเธ”เธเธฒเธเธเนเธญเธกเธเธดเธ”เธชเธณเน€เธฃเนเธเนเธฅเธฐเธเธณเธเธงเธเธเธฒเธ PM เธเธฃเธดเธเธกเธฒเนเธชเธ”เธเธญเธฑเธ•เนเธเธกเธฑเธ•เธด (เธฃเธญเธเธฃเธฑเธ JSON เธฃเธนเธเนเธเธ{' '}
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
              เธฅเธดเธเธเน API เธชเธ–เธดเธ•เธดเธเธฅเธเธฒเธ (Read-only Endpoint)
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
              <span>เธเธฑเธเธ—เธถเธเธฅเธดเธเธเน API</span>
            </button>

            {statsUrl.trim().length > 0 && (
              <button
                type="button"
                onClick={() => {
                  setStatsUrl('');
                  onSaveLiveStatsEndpoint('');
                  setStatsErr(null);
                  setStatsMsg('เธฅเนเธฒเธเธฅเธดเธเธเน API เนเธฅเนเธง เธเธฅเธฑเธเนเธเนเธเนเธ•เธฑเธงเน€เธฅเธเธชเธณเธฃเธญเธเธ•เธฒเธกเธเธเธ•เธด');
                }}
                className="px-3 py-2 text-xs font-medium text-slate-600 hover:text-navy-900"
              >
                เธฅเนเธฒเธเธฅเธดเธเธเน (เนเธเนเธเนเธฒเธชเธณเธฃเธญเธ)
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
                เธฃเธฐเธเธเธซเธฅเธฑเธเธเนเธฒเธเธญเธฑเธ•เนเธเธกเธฑเธ•เธด: เธเธฒเธเธเนเธญเธกเธนเธฅเธฃเธ–, เธชเธฅเธดเธ Google Drive &amp; เนเธเนเธเน€เธ•เธทเธญเธ LINE (Code.gs)
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                เธเธฑเธ”เธฅเธญเธเนเธเนเธ” Code.gs เนเธเธงเธฒเธเนเธ Google Sheets เน€เธเธทเนเธญเธชเธฃเนเธฒเธเธเธฃเธ 4 เธเธตเธ• (<code className="font-mono text-slate-700">Motorcycles</code>,{' '}
                <code className="font-mono text-slate-700">Installment_Contracts</code>,{' '}
                <code className="font-mono text-slate-700">Payment_Receipts</code>,{' '}
                <code className="font-mono text-slate-700">MA_Contracts</code>) เธญเธฑเธเนเธซเธฅเธ”เธชเธฅเธดเธเธฅเธ Google Drive เนเธฅเธฐเธ•เธฑเนเธเน€เธ•เธทเธญเธเน€เธเนเธฒ LINE เธญเธฑเธ•เนเธเธกเธฑเธ•เธดเธ—เธธเธเน€เธเนเธฒ 08:00 เธ.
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
                'เธเธฑเธ”เธฅเธญเธเนเธเนเธ” Code.gs (เธเธฒเธเธเนเธญเธกเธนเธฅเธฃเธ– & เธชเธฑเธเธเธฒเธเนเธญเธ) เนเธฅเนเธง เธเธณเนเธเธงเธฒเธเนเธ Apps Script เนเธ”เนเธ—เธฑเธเธ—เธต'
              );
              setMotoApiError(null);
              window.setTimeout(() => setCopiedMotoCodeGs(false), 2600);
            }}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-navy-900 rounded-lg hover:bg-navy-800 transition-colors whitespace-nowrap"
          >
            {copiedMotoCodeGs ? (
              <>
                <Check className="w-3.5 h-3.5 text-emerald-300" aria-hidden="true" />
                <span>เธเธฑเธ”เธฅเธญเธเนเธเนเธ” Code.gs เนเธฅเนเธง</span>
              </>
            ) : (
              <>
                <Code2 className="w-3.5 h-3.5" aria-hidden="true" />
                <span>เธเธฑเธ”เธฅเธญเธเนเธเนเธ” Code.gs (เธเธฒเธเธเนเธญเธกเธนเธฅเธฃเธ– &amp; เธชเธฑเธเธเธฒเธเนเธญเธ)</span>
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
            <span>เธชเธฃเนเธฒเธ Google Sheet เนเธซเธกเน</span>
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
                เน€เธเธดเธ”เธเธตเธ•: {motoSheetNameInput.trim() || 'เนเธเธงเนเธฃเธนเธกเธฃเธ–เธกเธทเธญ 2'}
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
            <span>เธ”เธฒเธงเธเนเนเธซเธฅเธ”เนเธเธฅเน Code.gs</span>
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
                OWNER_SECRET_KEY (เน€เธเนเธเน€เธเธเธฒเธฐเนเธเน€เธเธชเธเธฑเธเธเธตเน เนเธกเนเธเธฑเธเธ—เธถเธเธฅเธเน€เธเธฃเธทเนเธญเธ)
              </label>
              <button
                type="button"
                onClick={() => setShowMotoSecret((prev) => !prev)}
                className="text-[11px] font-medium text-slate-500 hover:text-navy-900"
              >
                {showMotoSecret ? 'เธเนเธญเธ' : 'เนเธชเธ”เธ'}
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
              placeholder="เธฃเธซเธฑเธชเธฅเธฑเธเธ—เธตเนเธ•เธฑเนเธเนเธงเนเนเธ Script Properties"
              className="w-full px-3.5 py-2 text-xs font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-700"
            />
          </div>

          <div>
            <label
              htmlFor="settings-moto-sheet-name"
              className="block text-xs font-semibold text-slate-700 mb-1.5"
            >
              เธเธทเนเธญเน€เธฃเธตเธขเธ Google Sheet เธ—เธตเนเธเธนเธเนเธงเน (เนเธชเธ”เธเธเธเธเธธเนเธกเน€เธเธดเธ”เธเธตเธ• โ€” เธญเธฑเธเน€เธ”เธ•เธเธทเนเธญเธเธฃเธดเธเธญเธฑเธ•เนเธเธกเธฑเธ•เธดเน€เธกเธทเนเธญเน€เธเธทเนเธญเธกเธ•เนเธญ)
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
              placeholder="เน€เธเนเธ เธเธตเธ•เนเธเธงเนเธฃเธนเธกเธฃเธ–เธกเธทเธญ 2 & เธชเธฑเธเธเธฒเธเนเธญเธ"
              className="w-full px-3.5 py-2 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-700"
            />
          </div>

          <div>
            <label
              htmlFor="settings-moto-sheet-url"
              className="block text-xs font-semibold text-slate-700 mb-1.5"
            >
              เธฅเธดเธเธเน Google Sheet เน€เธ”เธดเธก (เนเธเธงเนเธฃเธนเธกเธฃเธ–เธกเธทเธญ 2 &amp; เธเนเธญเธ)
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
            <span>{savingMotoApi ? 'เธเธณเธฅเธฑเธเธ•เธฃเธงเธเธชเธญเธเธเธฒเธฃเน€เธเธทเนเธญเธกเธ•เนเธญ...' : 'เธเธฑเธเธ—เธถเธ & เน€เธเธทเนเธญเธกเธ•เนเธญ Web App'}</span>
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
            <span>เธ•เธฑเนเธเธเนเธฒ / เน€เธเธฅเธตเนเธขเธ OWNER_SECRET_KEY</span>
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
            <span>๐” เธ”เธถเธเธเนเธญเธกเธนเธฅเธฅเนเธฒเธชเธธเธ”เธเธฒเธ Google Sheets</span>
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
                  เธ•เธฑเนเธเธเนเธฒเธซเธฃเธทเธญเน€เธเธฅเธตเนเธขเธ OWNER_SECRET_KEY (เนเธเธงเนเธฃเธนเธกเธฃเธ–เธกเธทเธญ 2 &amp; เธชเธฑเธเธเธฒเธเนเธญเธ)
                </p>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  เธซเธฒเธเน€เธเธทเนเธญเธก Web App URL เนเธฅเนเธง เธฃเธฐเธเธเธเธฐเธญเธฑเธเน€เธ”เธ•เธเธตเธขเนเนเธซเธกเนเธเธถเนเธ Script Properties เนเธซเนเธญเธฑเธ•เนเธเธกเธฑเธ•เธดเธ—เธฑเธเธ—เธต ยท เธซเธฒเธเธ•เธฑเนเธเธเธฃเธฑเนเธเนเธฃเธเธชเธฒเธกเธฒเธฃเธ–เธเธ”เธชเธธเนเธกเนเธฅเนเธงเธเธฑเธ”เธฅเธญเธเนเธเธงเธฒเธเนเธ Apps Script เนเธ”เนเน€เธฅเธข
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
                    setMotoRotateMsg('เธชเธธเนเธกเธฃเธซเธฑเธชเธเธฅเธญเธ”เธ เธฑเธข 18 เธ•เธฑเธงเนเธฅเนเธง เธเธ”เธเธฑเธ”เธฅเธญเธเธซเธฃเธทเธญเธเธฑเธเธ—เธถเธเนเธ”เนเธ—เธฑเธเธ—เธต');
                  }}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 font-semibold text-navy-900 bg-white border border-slate-300 rounded-lg hover:bg-slate-100"
                >
                  <RefreshCw className="w-3 h-3" aria-hidden="true" />
                  <span>เธชเธธเนเธกเธฃเธซเธฑเธชเธเธฅเธญเธ”เธ เธฑเธข</span>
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
                  <span>{motoRotateCopied ? 'เธเธฑเธ”เธฅเธญเธเนเธฅเนเธง' : 'เธเธฑเธ”เธฅเธญเธเธฃเธซเธฑเธชเนเธซเธกเน'}</span>
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  เธฃเธซเธฑเธชเธฅเธฑเธเน€เธ”เธดเธก (เน€เธงเนเธเธงเนเธฒเธเนเธ”เนเธซเธฒเธเธ•เธฑเนเธเธเธฃเธฑเนเธเนเธฃเธ)
                </label>
                <input
                  type={showMotoSecret ? 'text' : 'password'}
                  autoComplete="off"
                  data-testid="moto-rotate-current-input"
                  value={motoRotateCurrent}
                  onChange={(e) => setMotoRotateCurrent(e.target.value)}
                  placeholder="OWNER_SECRET_KEY เน€เธ”เธดเธก"
                  className="w-full px-3 py-2 font-mono bg-white border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  OWNER_SECRET_KEY เนเธซเธกเน (12+ เธ•เธฑเธงเธญเธฑเธเธฉเธฃ)
                </label>
                <input
                  type="text"
                  autoComplete="off"
                  data-testid="moto-rotate-new-input"
                  value={motoRotateNew}
                  onChange={(e) => setMotoRotateNew(e.target.value)}
                  placeholder="เธฃเธซเธฑเธชเธฅเธฑเธเนเธซเธกเน (เธซเนเธฒเธกเน€เธงเนเธเธงเธฃเธฃเธ)"
                  className="w-full px-3 py-2 font-mono bg-white border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  เธขเธทเธเธขเธฑเธ OWNER_SECRET_KEY เนเธซเธกเน
                </label>
                <input
                  type="text"
                  autoComplete="off"
                  data-testid="moto-rotate-confirm-input"
                  value={motoRotateConfirm}
                  onChange={(e) => setMotoRotateConfirm(e.target.value)}
                  placeholder="เธเธดเธกเธเนเธฃเธซเธฑเธชเธฅเธฑเธเนเธซเธกเนเธญเธตเธเธเธฃเธฑเนเธ"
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
                <span>{motoRotateBusy ? 'เธเธณเธฅเธฑเธเธญเธฑเธเน€เธ”เธ•เธฃเธซเธฑเธชเธฅเธฑเธ...' : 'เธเธฑเธเธ—เธถเธเธฃเธซเธฑเธชเธฅเธฑเธเนเธซเธกเน'}</span>
              </button>
              <button
                type="button"
                onClick={() => setMotoRotateOpen(false)}
                className="px-3 py-2 font-medium text-slate-600 hover:text-navy-900"
              >
                เธเธดเธ”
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
            <span>เธ”เธนเธ•เธฑเธงเธญเธขเนเธฒเธเนเธเนเธ” Code.gs เธเธเธฑเธเน€เธ•เนเธก (Motorcycles &amp; Installment_Contracts)</span>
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
                เน€เธเธฅเธตเนเธขเธเธฃเธซเธฑเธชเธเนเธฒเธเน€เธเนเธฒเธเธญเธเธฃเธฐเธเธ
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                เธเธงเธฒเธกเธขเธฒเธง 4โ€“20 เธ•เธฑเธงเธญเธฑเธเธฉเธฃ เธฃเธญเธเธฃเธฑเธเธ•เธฑเธงเน€เธฅเธเนเธฅเธฐเธ•เธฑเธงเธญเธฑเธเธฉเธฃ (เธซเนเธฒเธกเน€เธงเนเธเธงเธฃเธฃเธ)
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
                <span>เธเนเธญเธเธฃเธซเธฑเธช</span>
              </>
            ) : (
              <>
                <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                <span>เนเธชเธ”เธเธฃเธซเธฑเธช</span>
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
              เธฃเธซเธฑเธชเธเนเธฒเธเน€เธ”เธดเธก *
            </label>
            <input
              id="settings-current-pw"
              type={showPw ? 'text' : 'password'}
              value={currentPw}
              onChange={(e) => {
                setCurrentPw(e.target.value);
                setPwError(null);
                setPwSuccess(null);
              }}
              placeholder="เธเธฃเธญเธเธฃเธซเธฑเธชเธเนเธฒเธเธเธฑเธเธเธธเธเธฑเธ"
              className="w-full px-3.5 py-2 text-sm font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-700"
            />
          </div>

          <div>
            <label
              htmlFor="settings-new-pw"
              className="block text-xs font-semibold text-slate-700 mb-1.5"
            >
              เธฃเธซเธฑเธชเธเนเธฒเธเนเธซเธกเน *
            </label>
            <input
              id="settings-new-pw"
              type={showPw ? 'text' : 'password'}
              value={newPw}
              onChange={(e) => {
                setNewPw(e.target.value);
                setPwError(null);
                setPwSuccess(null);
              }}
              placeholder="4โ€“20 เธ•เธฑเธงเธญเธฑเธเธฉเธฃ"
              className="w-full px-3.5 py-2 text-sm font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-700"
            />
          </div>

          <div>
            <label
              htmlFor="settings-confirm-pw"
              className="block text-xs font-semibold text-slate-700 mb-1.5"
            >
              เธขเธทเธเธขเธฑเธเธฃเธซเธฑเธชเธเนเธฒเธเนเธซเธกเน *
            </label>
            <input
              id="settings-confirm-pw"
              type={showPw ? 'text' : 'password'}
              value={confirmPw}
              onChange={(e) => {
                setConfirmPw(e.target.value);
                setPwError(null);
                setPwSuccess(null);
              }}
              placeholder="เธเธฃเธญเธเธฃเธซเธฑเธชเธเนเธฒเธเนเธซเธกเนเธญเธตเธเธเธฃเธฑเนเธ"
              className="w-full px-3.5 py-2 text-sm font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-700"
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
            <span>เธเธฑเธเธ—เธถเธเธฃเธซเธฑเธชเธเนเธฒเธเนเธซเธกเน</span>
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
              เธเนเธญเธกเธนเธฅเนเธเธฃเนเธเธฅเนเนเธฅเธฐเธเนเธญเธเธ—เธฒเธเธ•เธดเธ”เธ•เนเธญเธซเธเนเธฒ Portfolio
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              เธญเธฑเธเน€เธ”เธ•เธ—เธฑเนเธเธซเธเนเธฒเนเธฃเธ QR Code เน€เธญเธเธชเธฒเธฃ PDF เนเธฅเธฐเนเธเธฅเน HTML เธ—เธตเนเธชเนเธเธญเธญเธเนเธ”เธขเธญเธฑเธ•เนเธเธกเธฑเธ•เธด
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label
              htmlFor="settings-fullname"
              className="block text-xs font-semibold text-slate-700 mb-1.5"
            >
              เธเธทเนเธญ-เธเธฒเธกเธชเธเธธเธฅ (เธ เธฒเธฉเธฒเนเธ—เธข) *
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
              เธเธฃเธฐเธชเธเธเธฒเธฃเธ“เนเธ—เธณเธเธฒเธ (เธเธต) *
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
              เน€เธเธญเธฃเนเนเธ—เธฃเธจเธฑเธเธ—เนเธ•เธดเธ”เธ•เนเธญ *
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
              เธญเธตเน€เธกเธฅเธ•เธดเธ”เธ•เนเธญ *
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
              เธเนเธญเธเธงเธฒเธกเนเธเธฐเธเธณเธ•เธฑเธงเธซเธเนเธฒเนเธฃเธ *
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
            <span>เธเธฑเธเธ—เธถเธเธเนเธญเธกเธนเธฅเธซเธเนเธฒเน€เธงเนเธ</span>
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
          <span>เธ•เธฑเธงเน€เธฅเธทเธญเธเน€เธเธดเนเธกเน€เธ•เธดเธก: เธฅเธดเธเธเนเนเธเธฃเนเน€เธเธเธฒเธฐเธ—เธฒเธ, เธ•เธดเธ”เธ•เธฑเนเธเนเธญเธ (PWA) &amp; เธฃเธตเน€เธเนเธ•เธฃเธฐเธเธ</span>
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
                เธฅเธดเธเธเนเน€เธเธเธฒเธฐเธ—เธฒเธเธชเธณเธซเธฃเธฑเธเธชเนเธ HR เนเธฅเธฐเธฅเธนเธเธเนเธฒ
              </p>
              <p className="text-xs text-slate-500 mt-0.5">
                เธเธฑเธ”เธฅเธญเธ URL เน€เธเธเธฒเธฐเธซเธกเธงเธ”เน€เธเธทเนเธญเนเธซเนเธเธนเนเธฃเธฑเธเน€เธซเนเธเธซเธเนเธฒเธ—เธตเนเธ•เนเธญเธเธเธฒเธฃเธ—เธฑเธเธ—เธต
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
                  setToolsNotice(`เธเธฑเธ”เธฅเธญเธเธฅเธดเธเธเนเนเธซเธกเธ”เธชเธกเธฑเธเธฃเธเธฒเธ HR เนเธฅเนเธง (${url})`);
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-navy-900 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap"
              >
                <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                <span>เธฅเธดเธเธเนเธชเธกเธฑเธเธฃเธเธฒเธ (HR)</span>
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
                  setToolsNotice(`เธเธฑเธ”เธฅเธญเธเธฅเธดเธเธเนเนเธซเธกเธ”เธฅเธนเธเธเนเธฒ/เน€เธงเนเธเนเธญเธเนเธฅเนเธง (${url})`);
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-blue-800 bg-blue-50 border border-blue-200 hover:bg-blue-100 rounded-lg transition-colors whitespace-nowrap"
              >
                <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                <span>เธฅเธดเธเธเนเธเธฒเธขเนเธญเธ &amp; เธเธฃเธดเธเธฒเธฃ</span>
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
                เธฃเธตเน€เธเนเธ•เธเนเธญเธกเธนเธฅเธฃเธฐเธเธเธเธฅเธฑเธเธเนเธฒเน€เธฃเธดเนเธกเธ•เนเธ
              </p>
              <p className="text-xs text-slate-500 mt-0.5">
                เธฅเนเธฒเธเธเนเธญเธกเธนเธฅเธ—เธตเนเนเธเนเนเธเธเธเน€เธเธฃเธทเนเธญเธเธเธตเนเนเธฅเธฐเธฃเธตเน€เธเนเธ•เธฃเธซเธฑเธชเธเนเธฒเธเธเธฅเธฑเธเธเนเธฒเน€เธฃเธดเนเธกเธ•เนเธ (เนเธเธฐเธเธณเนเธซเนเธชเธณเธฃเธญเธ .json เธเนเธญเธ)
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
                <span>เธฃเธตเน€เธเนเธ•เธเนเธญเธกเธนเธฅเธฃเธฐเธเธ</span>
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
                      ? 'เธขเธทเธเธขเธฑเธ OWNER_SECRET_KEY'
                      : 'เธเธฃเธญเธ OWNER_SECRET_KEY (เธญเธขเนเธฒเธเธเนเธญเธข 6 เธ•เธฑเธง)'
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
                    เธขเธเน€เธฅเธดเธ
                  </button>
                  <button
                    type="button"
                    data-testid="settings-confirm-reset-btn"
                    onClick={() => {
                      const typed = resetSecretInput.trim();
                      if (activeOwnerSecretKey) {
                        if (typed !== activeOwnerSecretKey) {
                          setResetSecretError('OWNER_SECRET_KEY เนเธกเนเธ•เธฃเธเธเธฑเธเธฃเธซเธฑเธชเธฅเธฑเธเธเธญเธเน€เธเธชเธเธฑเธเธเธตเน');
                          return;
                        }
                      } else if (typed.length < 6) {
                        setResetSecretError('เธเธฃเธธเธ“เธฒเธเธฃเธญเธ OWNER_SECRET_KEY เธญเธขเนเธฒเธเธเนเธญเธข 6 เธ•เธฑเธงเธญเธฑเธเธฉเธฃเน€เธเธทเนเธญเธขเธทเธเธขเธฑเธ');
                        return;
                      }
                      onResetSystemData();
                      setConfirmResetStep(false);
                      setResetSecretInput('');
                      setResetSecretError(null);
                      setToolsNotice('เธฃเธตเน€เธเนเธ•เธเนเธญเธกเธนเธฅเธฃเธฐเธเธเนเธฅเธฐเธฃเธซเธฑเธชเธเนเธฒเธเธเธฅเธฑเธเธเนเธฒเน€เธฃเธดเนเธกเธ•เนเธเน€เธฃเธตเธขเธเธฃเนเธญเธขเนเธฅเนเธง');
                    }}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-red-700 rounded-lg hover:bg-red-800 transition-colors whitespace-nowrap"
                  >
                    <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>เธขเธทเธเธขเธฑเธเธเธฒเธฃเธฃเธตเน€เธเนเธ•เธ—เธฑเนเธเธซเธกเธ”</span>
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
  'เธเนเธฒเนเธ”เน€เธกเธ/เนเธฎเธชเธ•เธดเนเธ',
  'เธเนเธฒ LINE OA / API',
  'เธเนเธฒเน€เธ”เธดเธเธ—เธฒเธ/เธซเธเนเธฒเธเธฒเธ',
  'เธญเธธเธเธเธฃเธ“เน/เธเธญเธเธ•เนเนเธงเธฃเน',
  'เธญเธทเนเธเน',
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

  const [quickQrTitle, setQuickQrTitle] = useState('เนเธเนเธเน€เธเธเธ•เธดเธ”เธ•เธฑเนเธเธญเธญเธเนเธฅเธเน (Standard Remote)');
  const [quickQrAmount, setQuickQrAmount] = useState(4500);

  const [expDate, setExpDate] = useState(getTodayIsoDate());
  const [expCategory, setExpCategory] = useState<ExpenseCategory>('เธเนเธฒเนเธ”เน€เธกเธ/เนเธฎเธชเธ•เธดเนเธ');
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
      setPayErr(res.error || 'เธเธฃเธธเธ“เธฒเธ•เธฃเธงเธเธชเธญเธเน€เธฅเธเธเธฃเนเธญเธกเน€เธเธขเน');
      setPayMsg(null);
      return;
    }
    setPayErr(null);
    setPayMsg('เธเธฑเธเธ—เธถเธเธเธฑเธเธเธตเธเธฃเนเธญเธกเน€เธเธขเนเนเธฅเนเธง QR เนเธเนเธเนเธเนเธเธซเธเธตเนเนเธฅเธฐเนเธเน€เธชเธเธญเธฃเธฒเธเธฒเธเธฐเธญเธฑเธเน€เธ”เธ•เธ•เธฒเธกเธขเธญเธ”เธเธดเธฅเธ—เธฑเธเธ—เธต');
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
      setExpErr(res.error || 'เธเธฃเธธเธ“เธฒเธเธฃเธญเธเธเนเธญเธกเธนเธฅเธฃเธฒเธขเธเนเธฒเธขเนเธซเนเธเธฃเธ');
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
              เธ•เธฑเนเธเธเนเธฒเธเธฑเธเธเธตเธเธฃเนเธญเธกเน€เธเธขเน (PromptPay QR เธ•เธฒเธกเธขเธญเธ”เธเธดเธฅเธญเธฑเธ•เนเธเธกเธฑเธ•เธด)
            </h3>
            <p className="text-xs text-slate-600 mt-0.5">
              เธฃเธฐเธเธเธชเธฃเนเธฒเธ QR Code เธกเธฒเธ•เธฃเธเธฒเธเธเธฃเนเธญเธกเน€เธเธขเนเนเธ—เธข (EMVCo + CRC-16) เธฃเธฐเธเธธเธขเธญเธ”เน€เธเธดเธเธญเธฑเธ•เนเธเธกเธฑเธ•เธดเธเธเนเธเนเธเนเธเธซเธเธตเนเนเธฅเธฐเนเธเน€เธชเธเธญเธฃเธฒเธเธฒ เน€เธเนเธเน€เธเธเธฒเธฐเน€เธเธฃเธทเนเธญเธเธเธตเนเน€เธ—เนเธฒเธเธฑเนเธ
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
                เน€เธเธญเธฃเนเธเธฃเนเธญเธกเน€เธเธขเน (10 เธซเธฅเธฑเธ) เธซเธฃเธทเธญเน€เธฅเธเธเธฃเธฐเธเธณเธ•เธฑเธง (13 เธซเธฅเธฑเธ)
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
                เธเธทเนเธญเธเธฑเธเธเธตเธเธนเนเธฃเธฑเธเน€เธเธดเธ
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
                เธซเธกเธฒเธขเน€เธซเธ•เธธเธเธฑเธเธเธตเธเธเธฒเธเธฒเธฃ (เนเธชเธ”เธเนเธเนเธเนเธเนเธเธซเธเธตเน)
              </label>
              <input
                id="pp-bank-note"
                type="text"
                value={payDraft.bankDetails}
                onChange={(e) =>
                  setPayDraft((prev) => ({ ...prev, bankDetails: e.target.value }))
                }
                placeholder="เน€เธเนเธ เธเธชเธดเธเธฃเนเธ—เธข / เธเธฃเนเธญเธกเน€เธเธขเน 02-000-TECH (ฝ่ายปฏิบัติการกลาง)"
                className="w-full px-3.5 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-700"
              />
            </div>

            <div>
              <label
                htmlFor="pp-deposit-pct"
                className="block text-xs font-semibold text-slate-700 mb-1.5"
              >
                เธเนเธฒเธกเธฑเธ”เธเธณเธกเธฒเธ•เธฃเธเธฒเธเนเธเธชเธฑเธเธเธฒ/เนเธเน€เธชเธเธญเธฃเธฒเธเธฒ (%)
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
                เธขเธญเธ”เธกเธฑเธ”เธเธณเธเธญเธเธฃเธ–เธกเธทเธญ 2 (เธเธฒเธ— ยท เธชเธฃเนเธฒเธ PromptPay QR เธซเธเนเธฒเธเธญเธเธฃเธ–)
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
                เธเธฑเธเธ—เธถเธเธเนเธญเธกเธนเธฅเธเธฃเนเธญเธกเน€เธเธขเน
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
                    label={`QR เธเธฃเนเธญเธกเน€เธเธขเน ${quickQrAmount} เธเธฒเธ—`}
                  />
                ) : (
                  <div className="w-[92px] h-[92px] flex items-center justify-center text-[11px] text-slate-400 text-center">
                    เธเธฃเธญเธเน€เธฅเธเธเธฃเนเธญเธกเน€เธเธขเน
                  </div>
                )}
              </div>
              <div className="text-xs space-y-1 min-w-0">
                <p className="font-semibold text-navy-900 line-clamp-2">{quickQrTitle}</p>
                <p
                  data-testid="quick-qr-amount-label"
                  className="font-mono text-base text-blue-800 font-bold tabular-nums"
                >
                  เธฟ{quickQrAmount.toLocaleString('th-TH', { minimumFractionDigits: 2 })}
                </p>
                <p className="font-mono text-slate-600 truncate">
                  {payDraft.promptPayId
                    ? formatPromptPayDisplay(payDraft.promptPayId)
                    : 'เธขเธฑเธเนเธกเนเธฃเธฐเธเธธ'}
                </p>
              </div>
            </div>

            <div className="pt-2.5 border-t border-slate-200 space-y-2">
              <p className="text-[11px] font-semibold text-slate-600">
                เน€เธฅเธทเธญเธเธเธฒเธเนเธเนเธเน€เธเธเธเธฃเธดเธเธฒเธฃเธกเธฒเธ•เธฃเธเธฒเธ (เธชเธฃเนเธฒเธ QR เธ—เธฑเธเธ—เธต)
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
                  เธขเธญเธ”เธเธณเธซเธเธ”เน€เธญเธ (เธฟ):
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
                เธชเธฃเธธเธเธฃเธฒเธขเธฃเธฑเธ-เธฃเธฒเธขเธเนเธฒเธข &amp; เธเธณเนเธฃเธชเธธเธ—เธเธด (Income &amp; Expense Ledger)
              </h3>
              <p className="text-xs text-slate-600 mt-0.5">
                เธฃเธงเธกเธขเธญเธ”เธเธฒเธขเธเธฒเธ” + เธเธดเธฅเธฃเธฒเธขเน€เธ”เธทเธญเธเธ—เธตเนเธเธณเธฃเธฐเนเธฅเนเธง เธซเธฑเธเธ•เนเธเธ—เธธเธ/เธเนเธฒเนเธเนเธเนเธฒเธข เธเธฃเนเธญเธกเธชเนเธเธญเธญเธเนเธเธฅเน Excel (.csv) เน€เธเนเธเธ—เธณเธเธฑเธเธเธต
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={handleDownloadFinanceCsv}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-navy-900 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5 text-blue-800" aria-hidden="true" />
            <span>เธชเนเธเธญเธญเธเธเธฑเธเธเธต Excel (.csv)</span>
          </button>
        </div>

        {/* 3-Column Financial Summary Strip */}
        <div className="bg-white border border-slate-200 rounded-xl p-5 grid grid-cols-1 sm:grid-cols-3 gap-5 sm:gap-0 sm:divide-x sm:divide-slate-200">
          <div className="sm:pr-5">
            <p className="text-xs text-slate-500">เธฃเธฒเธขเธฃเธฑเธเธฃเธงเธกเธ—เธฑเนเธเธซเธกเธ”</p>
            <p className="mt-1 font-mono text-xl font-bold text-navy-900 tabular-nums">
              {formatThb(finance.totalIncomeThb)}
            </p>
            <p className="mt-1 text-xs text-slate-500 font-mono tabular-nums">
              เธเธฒเธขเธเธฒเธ” {formatThb(finance.oneTimeIncomeThb)} ยท เธฃเธฒเธขเน€เธ”เธทเธญเธ{' '}
              {formatThb(finance.recurringIncomeThb)}
            </p>
          </div>
          <div className="sm:px-5">
            <p className="text-xs text-slate-500">เธฃเธฒเธขเธเนเธฒเธข / เธ•เนเธเธ—เธธเธเธฃเธงเธก</p>
            <p className="mt-1 font-mono text-xl font-bold text-amber-700 tabular-nums">
              {formatThb(finance.totalExpensesThb)}
            </p>
            <p className="mt-1 text-xs text-slate-500">{expenses.length} เธฃเธฒเธขเธเธฒเธฃเธเธฑเธเธ—เธถเธเนเธงเน</p>
          </div>
          <div className="sm:pl-5">
            <p className="text-xs text-slate-500">เธเธณเนเธฃเธชเธธเธ—เธเธด (Net Profit)</p>
            <p
              data-testid="finance-net-profit"
              className={`mt-1 font-mono text-xl font-bold tabular-nums ${
                finance.netProfitThb >= 0 ? 'text-emerald-700' : 'text-red-700'
              }`}
            >
              {formatThb(finance.netProfitThb)}
            </p>
            <p className="mt-1 text-xs text-slate-500">เธเธณเธเธงเธ“เธญเธฑเธ•เนเธเธกเธฑเธ•เธดเธเธฒเธเนเธเธฃเน€เธเธเนเธฅเธฐเธเธดเธฅเธเธฃเธดเธ</p>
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
              เธงเธฑเธเธ—เธตเน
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
              เธซเธกเธงเธ”เธฃเธฒเธขเธเนเธฒเธข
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
              เธฃเธฒเธขเธฅเธฐเน€เธญเธตเธขเธ”เธเนเธฒเนเธเนเธเนเธฒเธข *
            </label>
            <input
              id="exp-desc"
              type="text"
              required
              value={expDesc}
              onChange={(e) => setExpDesc(e.target.value)}
              placeholder="เน€เธเนเธ เธเนเธฒเนเธเนเธเน€เธเธ LINE OA / เธเนเธฒเน€เธ”เธดเธเธ—เธฒเธเธ•เธดเธ”เธ•เธฑเนเธ"
              className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-700"
            />
          </div>
          <div className="sm:col-span-2">
            <label htmlFor="exp-amt" className="block text-xs font-semibold text-slate-700 mb-1">
              เธเธณเธเธงเธเน€เธเธดเธ (เธเธฒเธ—)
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
              เน€เธเธดเนเธก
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
                  <th className="py-2.5 px-4 font-semibold">เธงเธฑเธเธ—เธตเน</th>
                  <th className="py-2.5 px-4 font-semibold">เธซเธกเธงเธ”เธซเธกเธนเน</th>
                  <th className="py-2.5 px-4 font-semibold">เธฃเธฒเธขเธฅเธฐเน€เธญเธตเธขเธ”เธฃเธฒเธขเธเนเธฒเธข</th>
                  <th className="py-2.5 px-4 font-semibold text-right">เธเธณเธเธงเธเน€เธเธดเธ</th>
                  <th className="py-2.5 px-4 font-semibold text-right">เธฅเธ</th>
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
                        aria-label={`เธฅเธเธฃเธฒเธขเธเนเธฒเธข ${exp.description}`}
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
   APPS REGISTRY MANAGER TAB (เธจเธนเธเธขเนเธฃเธงเธกเนเธญเธ ยท Apps_Registry)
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
  Category: 'เธฃเธฐเธเธเธญเธเธเนเธเธฃ',
  Description: '',
  Live_URL: '',
  Pricing_Model: 'เน€เธเนเธฒเธฃเธฒเธขเน€เธ”เธทเธญเธ-เธฃเธฒเธขเธเธต',
  Monthly_Price: 1200,
  Yearly_Price: 11900,
  Buyout_Price: 15900,
  Visibility: 'เธชเธฒเธเธฒเธฃเธ“เธฐ',
  Badge_Text: 'เธเธฃเนเธญเธกเนเธเนเธเธฒเธ',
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
      setFormErr(res.error || 'เธเธฃเธธเธ“เธฒเธ•เธฃเธงเธเธชเธญเธเธเนเธญเธกเธนเธฅเนเธญเธ');
      return;
    }
    setFormErr(null);
    setFormOpen(false);
    setEditingId(null);
    setDraft(EMPTY_APP_REGISTRY_DRAFT);
    setNotice('เธเธฑเธเธ—เธถเธเธฃเธฒเธขเธเธฒเธฃเนเธเธจเธนเธเธขเนเธฃเธงเธกเนเธญเธ (Apps_Registry) เน€เธฃเธตเธขเธเธฃเนเธญเธขเนเธฅเนเธง');
    window.setTimeout(() => setNotice(null), 3000);
  };

  return (
    <div data-testid="owner-apps-registry-tab" className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="font-display text-base font-semibold text-navy-900">
            เธจเธนเธเธขเนเธฃเธงเธกเนเธญเธ (Apps Registry ยท เน€เธเธดเนเธก/เนเธเนเนเธ/เธเนเธญเธเนเธญเธเธ—เธธเธเธเธฃเธฐเน€เธ เธ—เนเธ”เธขเนเธกเนเธ•เนเธญเธเนเธเนเนเธเนเธ”)
          </h3>
          <p className="text-xs text-slate-600 mt-0.5">
            เนเธญเธเธ—เธตเนเธ•เธฑเนเธเธชเธ–เธฒเธเธฐเน€เธเนเธ &ldquo;เน€เธเธเธฒเธฐ Owner Mode&rdquo; เธซเธฃเธทเธญเธเนเธฒเธข &ldquo;In Progress&rdquo; เธเธฐเธ–เธนเธเธเนเธญเธเธเธฒเธเธเธนเนเน€เธขเธตเนเธขเธกเธเธกเธ—เธฑเนเธงเนเธเนเธ”เธขเธญเธฑเธ•เนเธเธกเธฑเธ•เธด
          </p>
        </div>
        <button
          type="button"
          data-testid="apps-registry-add-btn"
          onClick={openAdd}
          className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-navy-900 hover:bg-navy-800 rounded-lg transition-colors whitespace-nowrap"
        >
          <Plus className="w-3.5 h-3.5" aria-hidden="true" />
          <span>เน€เธเธดเนเธกเน€เธงเนเธเนเธญเธเนเธซเธกเน</span>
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
              {editingId ? `เนเธเนเนเธเนเธญเธ (${editingId})` : 'เธฅเธเธ—เธฐเน€เธเธตเธขเธเน€เธงเนเธเนเธญเธเนเธซเธกเนเน€เธเนเธฒ Apps_Registry'}
            </h4>
            <button
              type="button"
              onClick={() => setFormOpen(false)}
              className="text-slate-500 hover:text-navy-900"
            >
              เธเธดเธ”
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">เธเธทเนเธญเนเธญเธ (Title) *</label>
              <input
                type="text"
                required
                value={draft.Title}
                onChange={(e) => setDraft((p) => ({ ...p, Title: e.target.value }))}
                placeholder="เน€เธเนเธ เธฃเธฐเธเธเน€เธเนเธเธชเธ•เนเธญเธเธเธฅเธฑเธเธญเธฐเนเธซเธฅเน AI"
                className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg"
              />
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">เธซเธกเธงเธ”เธซเธกเธนเน (Category)</label>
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
                เธฅเธดเธเธเนเน€เธเธดเธ”เนเธเนเธเธฒเธเธเธฃเธดเธ (Live_URL ยท เน€เธเนเธ https://my-app.pages.dev) *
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
                เธเธณเธญเธเธดเธเธฒเธข (Description) *
              </label>
              <textarea
                rows={2}
                value={draft.Description}
                onChange={(e) => setDraft((p) => ({ ...p, Description: e.target.value }))}
                placeholder="เธญเธเธดเธเธฒเธขเธเธงเธฒเธกเธชเธฒเธกเธฒเธฃเธ–เธซเธฅเธฑเธเธเธญเธเน€เธงเนเธเนเธญเธเธเธตเน..."
                className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg"
              />
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">เธฃเธนเธเนเธเธเธฃเธฒเธเธฒ (Pricing_Model)</label>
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
                <label className="block font-semibold text-slate-700 mb-1">เธเธฒเธฃเนเธชเธ”เธเธเธฅ (Visibility)</label>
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
                  <option value="เธชเธฒเธเธฒเธฃเธ“เธฐ">เธชเธฒเธเธฒเธฃเธ“เธฐ</option>
                  <option value="เน€เธเธเธฒเธฐ Owner Mode">เน€เธเธเธฒเธฐ Owner Mode</option>
                </select>
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">เธเนเธฒเธขเธชเธ–เธฒเธเธฐ (Badge_Text)</label>
                <input
                  type="text"
                  value={draft.Badge_Text}
                  onChange={(e) => setDraft((p) => ({ ...p, Badge_Text: e.target.value }))}
                  placeholder="เธเธฃเนเธญเธกเนเธเนเธเธฒเธ / In Progress"
                  className="w-full px-2.5 py-2 bg-white border border-slate-300 rounded-lg"
                />
              </div>
            </div>

            <div className="md:col-span-2 grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  เธฃเธฒเธเธฒเธฃเธฒเธขเน€เธ”เธทเธญเธ (Monthly_Price)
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
                  เธฃเธฒเธเธฒเธฃเธฒเธขเธเธต (Yearly_Price)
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
                  เธฃเธฒเธเธฒเธเธทเนเธญเธเธฒเธ” (Buyout_Price)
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
              เธขเธเน€เธฅเธดเธ
            </button>
            <button
              type="submit"
              className="px-5 py-2 font-semibold text-white bg-navy-900 hover:bg-navy-800 rounded-lg"
            >
              {editingId ? 'เธเธฑเธเธ—เธถเธเธเธฒเธฃเนเธเนเนเธ' : 'เน€เธเธดเนเธกเธฅเธ Apps_Registry'}
            </button>
          </div>
        </form>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {apps.map((app) => {
          const isHidden =
            app.Visibility === 'เน€เธเธเธฒเธฐ Owner Mode' ||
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
                    {app.Category} ยท{' '}
                    <strong className={isHidden ? 'text-amber-700' : 'text-emerald-700'}>
                      {app.Visibility} ({app.Badge_Text})
                    </strong>
                  </span>
                </div>
                <h4 className="font-display text-sm font-bold text-navy-900">{app.Title}</h4>
                <p className="text-xs text-slate-600 leading-relaxed">{app.Description}</p>
                <p className="font-mono text-[11px] text-slate-500 truncate">{app.Live_URL}</p>
                <p className="font-mono text-[11px] text-navy-900 tabular-nums pt-1">
                  {app.Pricing_Model} ยท เธฃเธฒเธขเน€เธ”เธทเธญเธ เธฟ{app.Monthly_Price.toLocaleString('th-TH')} ยท เธฃเธฒเธขเธเธต เธฟ
                  {app.Yearly_Price.toLocaleString('th-TH')} ยท เธเธทเนเธญเธเธฒเธ” เธฟ
                  {app.Buyout_Price.toLocaleString('th-TH')}
                </p>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-2.5 border-t border-slate-100">
                <a
                  href={app.Live_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-xs font-semibold text-blue-800 hover:underline"
                >
                  <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>เน€เธเธดเธ”เธฅเธดเธเธเนเนเธญเธ</span>
                </a>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => onToggleVisibility(app.App_ID)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg"
                  >
                    {app.Visibility === 'เธชเธฒเธเธฒเธฃเธ“เธฐ' ? (
                      <>
                        <EyeOff className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>เธเนเธญเธ</span>
                      </>
                    ) : (
                      <>
                        <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>เน€เธเธดเธ”เธชเธฒเธเธฒเธฃเธ“เธฐ</span>
                      </>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => openEdit(app)}
                    aria-label={`เนเธเนเนเธ ${app.Title}`}
                    className="inline-flex items-center justify-center w-8 h-8 rounded-lg border border-slate-200 text-slate-600 hover:text-navy-900 hover:bg-slate-50"
                  >
                    <Pencil className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onDeleteApp(app.App_ID)}
                    aria-label={`เธฅเธ ${app.Title}`}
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



