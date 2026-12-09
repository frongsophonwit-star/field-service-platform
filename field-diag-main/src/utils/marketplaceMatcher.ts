import type { CompatibilityStatus, ProductCatalogItem } from '../types/engineering';

export interface PartMatchEvaluation {
  status: CompatibilityStatus;
  score: number;
  reasons: string[];
}

function normalizeToken(value: string): string {
  return value.trim().toUpperCase().replace(/[\s\-_/.]+/g, '');
}

/**
 * Evaluates technical compatibility strictly based on verifiable fields.
 * Never claims EXACT MATCH or COMPATIBLE without matching evidence.
 */
export function evaluatePartCompatibility(
  item: Pick<
    ProductCatalogItem,
    'partNumber' | 'oemNumber' | 'modelNumber' | 'compatibleModels' | 'specifications' | 'brand' | 'productName'
  >,
  query: {
    partNumber?: string;
    oemNumber?: string;
    modelNumber?: string;
    brand?: string;
    requiredSpecs?: string;
  }
): PartMatchEvaluation {
  const reasons: string[] = [];
  const qPart = query.partNumber ? normalizeToken(query.partNumber) : '';
  const qOem = query.oemNumber ? normalizeToken(query.oemNumber) : '';
  const qModel = query.modelNumber ? normalizeToken(query.modelNumber) : '';
  const qBrand = query.brand ? normalizeToken(query.brand) : '';

  const itemPart = normalizeToken(item.partNumber || '');
  const itemOem = normalizeToken(item.oemNumber || '');
  const itemModel = normalizeToken(item.modelNumber || '');
  const itemBrand = normalizeToken(item.brand || '');
  const compatList = (item.compatibleModels || []).map(normalizeToken);

  if (!qPart && !qOem && !qModel && !query.requiredSpecs?.trim()) {
    return {
      status: 'NOT VERIFIED',
      score: 0,
      reasons: ['ยังไม่ได้ระบุ Part Number, OEM หรือรุ่นอุปกรณ์เป้าหมายเพื่อตรวจสอบความเข้ากันได้'],
    };
  }

  // 1. EXACT MATCH: Part Number or OEM Number exact match (and brand matches if provided)
  const exactPartHit = Boolean(qPart && itemPart && (itemPart === qPart || itemOem === qPart));
  const exactOemHit = Boolean(qOem && (itemOem === qOem || itemPart === qOem));

  if (exactPartHit || exactOemHit) {
    if (exactPartHit) reasons.push(`หมายเลขอะไหล่ตรงกันตรงรุ่น (${item.partNumber})`);
    if (exactOemHit) reasons.push(`หมายเลข OEM ตรงกันตรงรุ่น (${item.oemNumber || item.partNumber})`);
    if (qBrand && itemBrand && qBrand !== itemBrand) {
      reasons.push(`ผู้ผลิตต่างกัน (ต้องการ ${query.brand} แต่สินค้าเป็น ${item.brand}) — จัดระดับเป็น COMPATIBLE เพื่อตรวจสอบก่อนใช้งาน`);
      return { status: 'COMPATIBLE', score: 85, reasons };
    }
    return { status: 'EXACT MATCH', score: 100, reasons };
  }

  // 2. COMPATIBLE: Model explicitly listed in compatibleModels or exact modelNumber + spec evidence
  const modelExact = Boolean(qModel && (itemModel === qModel || compatList.includes(qModel)));
  const specTokens = (query.requiredSpecs || '')
    .toLowerCase()
    .split(/[\s,;]+/)
    .filter((t) => t.length >= 2);
  const itemSpecHaystack = `${item.specifications} ${item.productName}`.toLowerCase();
  const matchedSpecCount = specTokens.filter((tok) => itemSpecHaystack.includes(tok)).length;

  if (modelExact) {
    reasons.push(`รุ่นอุปกรณ์เป้าหมาย (${query.modelNumber}) อยู่ในรายการรุ่นที่รองรับ`);
    if (specTokens.length > 0) {
      if (matchedSpecCount === specTokens.length) {
        reasons.push('ข้อมูลสเปกทางเทคนิคตรงครบทุกเงื่อนไขที่ระบุ');
        return { status: 'COMPATIBLE', score: 88, reasons };
      }
      reasons.push(`สเปกตรง ${matchedSpecCount}/${specTokens.length} เงื่อนไข — กรุณาตรวจสเปกเพิ่มเติม`);
      return { status: 'POSSIBLE ALTERNATIVE', score: 65, reasons };
    }
    return { status: 'COMPATIBLE', score: 82, reasons };
  }

  // 3. POSSIBLE ALTERNATIVE: Partial part/model substring or majority spec match
  const partialPart = Boolean(
    qPart && qPart.length >= 4 && (itemPart.includes(qPart) || qPart.includes(itemPart))
  );
  const partialModel = Boolean(
    qModel && qModel.length >= 3 && compatList.some((c) => c.includes(qModel) || qModel.includes(c))
  );

  if (partialPart || partialModel || (specTokens.length > 0 && matchedSpecCount >= Math.ceil(specTokens.length * 0.6))) {
    if (partialPart) reasons.push('พบรหัสอะไหล่ใกล้เคียงแต่ไม่ตรงสมบูรณ์ ต้องตรวจ Datasheet ยืนยัน');
    if (partialModel) reasons.push('พบรุ่นที่ใกล้เคียงในรายการรองรับ ยังขาดข้อมูลยืนยันเฉพาะรุ่น');
    if (specTokens.length > 0 && matchedSpecCount > 0) {
      reasons.push(`สเปกตรงบางส่วน (${matchedSpecCount}/${specTokens.length} คำสำคัญ)`);
    }
    return { status: 'POSSIBLE ALTERNATIVE', score: 55, reasons };
  }

  return {
    status: 'NOT VERIFIED',
    score: 15,
    reasons: ['ไม่พบหลักฐานยืนยันความเข้ากันได้จาก Part Number, OEM หรือรุ่นที่รองรับ — ห้ามใช้แทนโดยไม่ตรวจสเปก'],
  };
}

const COMPAT_RANK: Record<CompatibilityStatus, number> = {
  'EXACT MATCH': 4,
  COMPATIBLE: 3,
  'POSSIBLE ALTERNATIVE': 2,
  'NOT VERIFIED': 1,
};

/**
 * Ranks products strictly according to Part 11 rules:
 * 1. Compatibility tier (EXACT MATCH strictly above alternatives)
 * 2. Spec completeness
 * 3. Active stock & seller verification
 * 4. Rating & review count
 * 5. Price (ascending, strictly secondary to compatibility)
 */
export function rankMarketplaceProducts(items: ProductCatalogItem[]): ProductCatalogItem[] {
  return [...items].sort((a, b) => {
    const compatDiff = COMPAT_RANK[b.compatibilityStatus] - COMPAT_RANK[a.compatibilityStatus];
    if (compatDiff !== 0) return compatDiff;

    const specScoreA = (a.specifications?.trim().length > 15 ? 2 : 0) + (a.oemNumber ? 1 : 0);
    const specScoreB = (b.specifications?.trim().length > 15 ? 2 : 0) + (b.oemNumber ? 1 : 0);
    if (specScoreB !== specScoreA) return specScoreB - specScoreA;

    const stockScore = (s: ProductCatalogItem['stockStatus']) => (s === 'Active' ? 2 : s === 'Unknown' ? 1 : 0);
    const stockDiff = stockScore(b.stockStatus) - stockScore(a.stockStatus);
    if (stockDiff !== 0) return stockDiff;

    const ratingDiff = (b.rating || 0) - (a.rating || 0);
    if (Math.abs(ratingDiff) > 0.05) return ratingDiff;

    const revDiff = (b.reviewCount || 0) - (a.reviewCount || 0);
    if (revDiff !== 0) return revDiff;

    // Lower price preferred ONLY after compatibility, specs, stock, and rating tie
    const priceA = a.price > 0 ? a.price : Number.MAX_SAFE_INTEGER;
    const priceB = b.price > 0 ? b.price : Number.MAX_SAFE_INTEGER;
    return priceA - priceB;
  });
}

/**
 * Validates external marketplace URLs safely (blocks javascript:, data:, private/local hosts).
 */
export function validateSafeExternalUrl(rawUrl: string): { valid: boolean; reason?: string; hostname?: string } {
  if (!rawUrl || !rawUrl.trim()) {
    return { valid: true };
  }
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return { valid: false, reason: 'อนุญาตเฉพาะลิงก์ http:// หรือ https:// เท่านั้น' };
    }
    const host = parsed.hostname.toLowerCase();
    const blockedHosts = ['localhost', '127.0.0.1', '0.0.0.0', '::1', '169.254.169.254'];
    if (
      blockedHosts.includes(host) ||
      host.startsWith('10.') ||
      host.startsWith('192.168.') ||
      /^172\.(1[6-9]|2\d|3[0-1])\./.test(host)
    ) {
      return { valid: false, reason: 'ไม่อนุญาตให้ใช้ลิงก์เครือข่ายภายในหรือ Localhost' };
    }
    return { valid: true, hostname: host };
  } catch {
    return { valid: false, reason: 'รูปแบบ URL ไม่ถูกต้อง' };
  }
}

/**
 * Detects whether a product URL is empty, invalid, an example/placeholder link,
 * or a bare marketplace homepage without a real product path.
 */
export function isPlaceholderOrEmptyProductUrl(rawUrl: string): boolean {
  const trimmed = (rawUrl || '').trim();
  if (!trimmed) return true;
  const validation = validateSafeExternalUrl(trimmed);
  if (!validation.valid) return true;
  try {
    const parsed = new URL(trimmed);
    const host = parsed.hostname.toLowerCase();
    const fullLower = trimmed.toLowerCase();
    if (
      host.includes('example.com') ||
      host.includes('example.org') ||
      fullLower.includes('placeholder') ||
      fullLower.includes('your-link') ||
      fullLower.includes('sample-product') ||
      fullLower.includes('dummy')
    ) {
      return true;
    }
    const cleanPath = parsed.pathname.replace(/\/+$/, '');
    if (
      (host.includes('shopee.co.th') || host.includes('lazada.co.th')) &&
      (!cleanPath || cleanPath === '') &&
      !parsed.search
    ) {
      return true;
    }
    return false;
  } catch {
    return true;
  }
}

/**
 * Builds a reliable Shopee/Lazada live search URL when a product's affiliate/product link
 * is missing, broken, or still a placeholder.
 */
export function buildSmartFallbackMarketplaceUrl(
  marketplace: 'Shopee' | 'Lazada' | 'Shopee Thailand' | 'Lazada Thailand',
  keyword: string
): string {
  const cleanKeyword = (keyword || 'อะไหล่ช่าง เครื่องมือวิศวกรรม').trim().slice(0, 140);
  const encoded = encodeURIComponent(cleanKeyword);
  return marketplace.toLowerCase().includes('lazada')
    ? `https://www.lazada.co.th/catalog/?q=${encoded}`
    : `https://shopee.co.th/search?keyword=${encoded}`;
}

/**
 * Parses CSV text into ProductCatalogItem draft objects for Manual Catalog Import.
 */
export function parseProductsCsv(csvText: string): Array<Partial<ProductCatalogItem>> {
  const lines = csvText
    .replace(/\r\n/g, '\n')
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length < 2) return [];

  const splitCsvLine = (line: string): string[] => {
    const out: string[] = [];
    let current = '';
    let inQuotes = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (ch === '"') {
        if (inQuotes && line[i + 1] === '"') {
          current += '"';
          i++;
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
  };

  const headers = splitCsvLine(lines[0]).map((h) => h.toLowerCase().replace(/\s+/g, ''));
  const results: Array<Partial<ProductCatalogItem>> = [];

  for (let i = 1; i < lines.length; i++) {
    const cols = splitCsvLine(lines[i]);
    const get = (keys: string[]) => {
      for (const k of keys) {
        const idx = headers.indexOf(k);
        if (idx >= 0 && cols[idx] !== undefined) return cols[idx];
      }
      return '';
    };

    const productName = get(['productname', 'name', 'ชื่อสินค้า']);
    const partNumber = get(['partnumber', 'partno', 'รหัสอะไหล่']);
    if (!productName || !partNumber) continue;

    const priceNum = Number(get(['price', 'ราคา']));
    const ratingNum = Number(get(['rating', 'คะแนน']));
    const reviewNum = Number(get(['reviewcount', 'reviews', 'รีวิว']));
    const stockQtyNum = Number(get(['stockqty', 'qty', 'quantity', 'จำนวนคงเหลือ', 'สต็อกคงเหลือ']));

    const rawMarketplace = get(['marketplace', 'sourcetype', 'channel', 'แพลตฟอร์ม', 'ประเภทสินค้า']);
    const rawMarketplaceLower = rawMarketplace.toLowerCase();
    const marketplace: ProductCatalogItem['marketplace'] =
      rawMarketplaceLower.includes('shopee')
        ? 'Shopee Thailand'
        : rawMarketplaceLower.includes('lazada')
          ? 'Lazada Thailand'
          : rawMarketplaceLower.includes('personal') ||
              rawMarketplaceLower.includes('ส่วนตัว') ||
              rawMarketplaceLower.includes('ร้านของฉัน')
            ? 'Personal Store'
            : 'Manual Catalog';

    const rawCompat = get(['compatibilitystatus', 'compatibility']).toUpperCase();
    const compatibilityStatus: CompatibilityStatus =
      rawCompat === 'EXACT MATCH' ||
      rawCompat === 'COMPATIBLE' ||
      rawCompat === 'POSSIBLE ALTERNATIVE' ||
      rawCompat === 'NOT VERIFIED'
        ? rawCompat
        : 'NOT VERIFIED';

    const rawCategory = get(['category', 'หมวดหมู่']).toLowerCase();
    const category: ProductCatalogItem['category'] =
      rawCategory.includes('elec') && rawCategory.includes('tronic')
        ? 'Electronics'
        : rawCategory.includes('pcb')
          ? 'Electronics'
          : rawCategory.includes('auto') || rawCategory.includes('ev')
            ? 'Automotive'
            : rawCategory.includes('motor') && rawCategory.includes('cycle')
              ? 'Motorcycle'
              : rawCategory.includes('hvac') || rawCategory.includes('air')
                ? 'HVAC'
                : rawCategory.includes('mech')
                  ? 'Mechanical'
                  : rawCategory.includes('plumb') || rawCategory.includes('pipe')
                    ? 'Plumbing'
                    : rawCategory.includes('indus') || rawCategory.includes('civil') || rawCategory.includes('net')
                      ? 'Industrial Equipment'
                      : 'Electrical';

    const rawInStock = get(['instock', 'in_stock', 'stockstatus', 'stock', 'สต็อก', 'พร้อมขาย']).trim().toLowerCase();
    const isInStockTrue =
      rawInStock === 'true' ||
      rawInStock === '1' ||
      rawInStock === 'yes' ||
      rawInStock === 'y' ||
      rawInStock === 'active' ||
      rawInStock.includes('in stock') ||
      rawInStock.includes('มี');
    const isInStockFalse =
      rawInStock === 'false' ||
      rawInStock === '0' ||
      rawInStock === 'no' ||
      rawInStock === 'n' ||
      rawInStock === 'inactive' ||
      rawInStock.includes('out') ||
      rawInStock.includes('หมด');

    const stockStatus: ProductCatalogItem['stockStatus'] = isInStockTrue
      ? 'Active'
      : isInStockFalse
        ? 'Inactive'
        : 'Unknown';

    results.push({
      productName: productName.slice(0, 240),
      brand: get(['brand', 'ยี่ห้อ']).slice(0, 100),
      partNumber: partNumber.slice(0, 120),
      oemNumber: get(['oemnumber', 'oem']).slice(0, 120),
      modelNumber: get(['modelnumber', 'model', 'รุ่น']).slice(0, 120),
      category,
      specifications: get(['specifications', 'specs', 'สเปก']).slice(0, 4000),
      compatibleModels: get(['compatiblemodels', 'models'])
        .split(/[;|]/)
        .map((s) => s.trim())
        .filter(Boolean)
        .slice(0, 30),
      compatibilityStatus,
      productImage: get(['productimage', 'imageurl', 'image', 'รูปสินค้า']).slice(0, 1000),
      marketplace,
      sellerName: get(['sellername', 'seller', 'ร้านค้า']).slice(0, 160),
      price: Number.isFinite(priceNum) && priceNum >= 0 ? priceNum : 0,
      currency: get(['currency']) || 'THB',
      stockStatus,
      stockQty: Number.isFinite(stockQtyNum) && stockQtyNum >= 0 ? Math.floor(stockQtyNum) : 0,
      shippingTerms: get(['shippingterms', 'shipping', 'delivery', 'การจัดส่ง', 'เงื่อนไขจัดส่ง']).slice(0, 300),
      sellerContact: get(['sellercontact', 'contact', 'line', 'ติดต่อผู้ขาย']).slice(0, 200),
      rating: Number.isFinite(ratingNum) && ratingNum >= 0 && ratingNum <= 5 ? ratingNum : 0,
      reviewCount: Number.isFinite(reviewNum) && reviewNum >= 0 ? Math.floor(reviewNum) : 0,
      productUrl: get(['producturl', 'url', 'ลิงก์']).slice(0, 1000),
      affiliateUrl: get(['affiliateurl', 'affiliate', 'ลิงก์แนะนำ']).slice(0, 1000),
      isActive: !isInStockFalse,
      sourceType: 'CSV_IMPORT',
      sourceReference: 'CSV Import',
    });
  }

  return results;
}

export interface StockDeductionResult {
  ok: boolean;
  reason?: string;
  nextStockQty: number;
  nextStockStatus: ProductCatalogItem['stockStatus'];
}

/**
 * Pure validator & calculator for Personal Store automatic stock deduction.
 */
export function calculatePostOrderStock(
  currentStockQty: number,
  orderQty: number,
  alreadyDeducted: boolean
): StockDeductionResult {
  const safeCurrent = Math.max(0, Math.floor(Number(currentStockQty) || 0));
  const safeOrderQty = Math.floor(Number(orderQty) || 0);

  if (alreadyDeducted) {
    return {
      ok: false,
      reason: 'ออเดอร์นี้ถูกยืนยันและตัดสต็อกไปแล้ว ไม่สามารถตัดซ้ำได้',
      nextStockQty: safeCurrent,
      nextStockStatus: safeCurrent > 0 ? 'Active' : 'Inactive',
    };
  }
  if (safeOrderQty < 1) {
    return {
      ok: false,
      reason: 'จำนวนสินค้าในออเดอร์ไม่ถูกต้อง',
      nextStockQty: safeCurrent,
      nextStockStatus: safeCurrent > 0 ? 'Active' : 'Inactive',
    };
  }
  if (safeCurrent < safeOrderQty) {
    return {
      ok: false,
      reason: `สต็อกคงเหลือไม่เพียงพอ (เหลือ ${safeCurrent} ชิ้น แต่สั่งซื้อ ${safeOrderQty} ชิ้น)`,
      nextStockQty: safeCurrent,
      nextStockStatus: safeCurrent > 0 ? 'Active' : 'Inactive',
    };
  }

  const nextStockQty = safeCurrent - safeOrderQty;
  return {
    ok: true,
    nextStockQty,
    nextStockStatus: nextStockQty > 0 ? 'Active' : 'Inactive',
  };
}

export interface ProductClickRankItem {
  productId: string;
  productName: string;
  partNumber: string;
  channel: ProductCatalogItem['marketplace'];
  clicks: number;
  sharePercent: number;
  lastClickedAt: number;
  product?: ProductCatalogItem;
}

export interface ProductClickAnalyticsSummary {
  totalClicks: number;
  byChannel: {
    shopee: number;
    lazada: number;
    personal: number;
  };
  rankedProducts: ProductClickRankItem[];
}

function toTimestampMs(ts: unknown): number {
  if (!ts) return 0;
  if (typeof ts === 'number') return ts;
  if (typeof ts === 'object' && ts !== null && 'toMillis' in ts && typeof (ts as { toMillis: () => number }).toMillis === 'function') {
    return (ts as { toMillis: () => number }).toMillis();
  }
  if (typeof ts === 'object' && ts !== null && 'seconds' in ts && typeof (ts as { seconds: number }).seconds === 'number') {
    return (ts as { seconds: number }).seconds * 1000;
  }
  if (typeof ts === 'string') {
    const parsed = Date.parse(ts);
    return Number.isNaN(parsed) ? 0 : parsed;
  }
  return 0;
}

/**
 * Aggregates outbound product click logs by channel (Shopee / Lazada / Personal Store)
 * and ranks products from most clicked to least clicked for admin promotion planning.
 */
export function aggregateProductClicks(
  clicks: Array<{
    productId: string;
    productName: string;
    partNumber: string;
    channel: ProductCatalogItem['marketplace'];
    createdAt?: unknown;
  }>,
  products: ProductCatalogItem[] = []
): ProductClickAnalyticsSummary {
  const productMap = new Map<string, ProductCatalogItem>();
  for (const p of products) {
    productMap.set(p.productId, p);
  }

  const byChannel = { shopee: 0, lazada: 0, personal: 0 };
  const grouped = new Map<string, ProductClickRankItem>();

  for (const ev of clicks) {
    if (ev.channel === 'Shopee Thailand') {
      byChannel.shopee += 1;
    } else if (ev.channel === 'Lazada Thailand') {
      byChannel.lazada += 1;
    } else {
      byChannel.personal += 1;
    }

    const ms = toTimestampMs(ev.createdAt);
    const existing = grouped.get(ev.productId);
    const liveProduct = productMap.get(ev.productId);
    if (existing) {
      existing.clicks += 1;
      if (ms > existing.lastClickedAt) existing.lastClickedAt = ms;
    } else {
      grouped.set(ev.productId, {
        productId: ev.productId,
        productName: liveProduct?.productName || ev.productName,
        partNumber: liveProduct?.partNumber || ev.partNumber,
        channel: liveProduct?.marketplace || ev.channel,
        clicks: 1,
        sharePercent: 0,
        lastClickedAt: ms,
        product: liveProduct,
      });
    }
  }

  const totalClicks = clicks.length;
  const rankedProducts = Array.from(grouped.values())
    .map((item) => ({
      ...item,
      sharePercent: totalClicks > 0 ? Math.round((item.clicks / totalClicks) * 1000) / 10 : 0,
    }))
    .sort((a, b) => {
      if (b.clicks !== a.clicks) return b.clicks - a.clicks;
      return b.lastClickedAt - a.lastClickedAt;
    });

  return {
    totalClicks,
    byChannel,
    rankedProducts,
  };
}

export interface CsvImportPreviewRow {
  rowIndex: number;
  draft: Partial<ProductCatalogItem>;
  marketplace: ProductCatalogItem['marketplace'];
  effectiveUrl: string;
  isDuplicate: boolean;
  hasMismatchWarning: boolean;
  warnings: string[];
  selected: boolean;
}

/**
 * Evaluates a single CSV row's channel vs. URL alignment to prevent wrong-channel imports.
 */
export function evaluateCsvChannelAndLinks(
  marketplace: ProductCatalogItem['marketplace'],
  productUrl: string,
  affiliateUrl: string
): { effectiveUrl: string; hasMismatchWarning: boolean; warnings: string[] } {
  const warnings: string[] = [];
  let hasMismatchWarning = false;
  const effectiveUrl = (affiliateUrl || productUrl || '').trim();

  if (effectiveUrl) {
    const check = validateSafeExternalUrl(effectiveUrl);
    if (!check.valid) {
      warnings.push(check.reason || 'รูปแบบ URL ไม่ถูกต้อง (จะข้ามลิงก์นี้)');
      hasMismatchWarning = true;
    } else {
      const host = (check.hostname || '').toLowerCase();
      const isShopeeHost = host.includes('shopee.') || host.includes('shp.ee') || host.includes('s.shopee.');
      const isLazadaHost = host.includes('lazada.') || host.includes('s.lazada.') || host.includes('c.lazada.');

      if (marketplace === 'Shopee Thailand' && isLazadaHost) {
        warnings.push('ช่องทางเป็น Shopee แต่ลิงก์ปลายทางเป็น Lazada');
        hasMismatchWarning = true;
      } else if (marketplace === 'Lazada Thailand' && isShopeeHost) {
        warnings.push('ช่องทางเป็น Lazada แต่ลิงก์ปลายทางเป็น Shopee');
        hasMismatchWarning = true;
      } else if (
        (marketplace === 'Personal Store' || marketplace === 'Manual Catalog') &&
        (isShopeeHost || isLazadaHost)
      ) {
        warnings.push('ช่องทางเป็น "ร้านของฉัน" แต่มีลิงก์ Shopee/Lazada');
        hasMismatchWarning = true;
      } else if (
        (marketplace === 'Shopee Thailand' || marketplace === 'Lazada Thailand') &&
        isPlaceholderOrEmptyProductUrl(effectiveUrl)
      ) {
        warnings.push('ลิงก์เป็นหน้าแรก/ตัวอย่าง (หน้าร้านจะใช้ Smart Fallback Search)');
      }
    }
  } else if (marketplace === 'Shopee Thailand' || marketplace === 'Lazada Thailand') {
    warnings.push('ไม่มีลิงก์สินค้า (หน้าร้านจะใช้ Smart Fallback Search)');
  }

  return { effectiveUrl, hasMismatchWarning, warnings };
}

/**
 * Builds an interactive CSV import preview list with channel validation, URL checks,
 * and duplicate detection before committing rows to Firestore.
 */
export function buildCsvImportPreview(
  parsedRows: Array<Partial<ProductCatalogItem>>,
  existingProducts: ProductCatalogItem[]
): CsvImportPreviewRow[] {
  return parsedRows.slice(0, 50).map((row, idx) => {
    const marketplace: ProductCatalogItem['marketplace'] = row.marketplace || 'Shopee Thailand';
    const partNo = (row.partNumber || '').trim();
    const isDuplicate = existingProducts.some(
      (p) => p.partNumber.toUpperCase() === partNo.toUpperCase() && p.marketplace === marketplace
    );
    const linkEval = evaluateCsvChannelAndLinks(
      marketplace,
      row.productUrl || '',
      row.affiliateUrl || ''
    );
    return {
      rowIndex: idx + 1,
      draft: { ...row, marketplace },
      marketplace,
      effectiveUrl: linkEval.effectiveUrl,
      isDuplicate,
      hasMismatchWarning: linkEval.hasMismatchWarning,
      warnings: linkEval.warnings,
      selected: !isDuplicate,
    };
  });
}

