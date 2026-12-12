export interface ParsedBulkAffiliateItem {
  id: string;
  title: string;
  name: string;
  productName: string;
  shopName: string;
  platform: 'Shopee' | 'Lazada' | 'Partner';
  category: string;
  price: number;
  priceRange: string;
  specNote: string;
  url: string;
  affiliateUrl: string;
  imageUrl: string;
  isActive: boolean;
}

export function parseBulkAffiliatePaste(rawText: string): any[] {
  if (!rawText || !rawText.trim()) return [];
  const lines = rawText
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);

  const items: ParsedBulkAffiliateItem[] = [];

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    // ข้ามลิงก์ Google Sheets หากเผลอวางผิดช่อง
    if (line.includes('docs.google.com/spreadsheets')) continue;

    const parts = line.includes('\t')
      ? line.split('\t').map((p) => p.trim())
      : line.includes('|')
        ? line.split('|').map((p) => p.trim())
        : [line];

    const urlMatch = line.match(/https?:\/\/\S+/i);
    if (!urlMatch) continue;
    const url = urlMatch[0];

    const lower = url.toLowerCase();
    const platform: 'Shopee' | 'Lazada' | 'Partner' =
      lower.includes('shopee') || lower.includes('collshp')
        ? 'Shopee'
        : lower.includes('lazada')
          ? 'Lazada'
          : 'Partner';

    let title = '';
    let priceStr = '';
    let category = 'อุปกรณ์ช่างแนะนำ';

    if (parts.length === 1) {
      title = `สินค้าแนะนำ ${platform} #${i + 1}`;
    } else {
      const nonUrlParts = parts.filter((p) => !p.startsWith('http'));
      title = nonUrlParts[0] || `สินค้าแนะนำ ${platform} #${i + 1}`;
      priceStr = nonUrlParts[1] || '';
      category = nonUrlParts[2] || category;
    }

    const numericPrice = Number(priceStr.replace(/[^0-9.]/g, '')) || 0;
    const id = `aff-bulk-${Date.now()}-${i + 1}`;

    items.push({
      id,
      title,
      name: title,
      productName: title,
      shopName: platform,
      platform,
      category,
      price: numericPrice,
      priceRange: priceStr || (numericPrice > 0 ? `฿${(Number(numericPrice) || 0).toLocaleString()}` : 'ดูราคาหน้าเว็บ'),
      specNote: `นำเข้าแบบกลุ่ม (${platform})`,
      url,
      affiliateUrl: url,
      imageUrl: '',
      isActive: true,
    });
  }

  return items;
}
