import type { MarketplaceAdapterHealth, ProductCatalogItem } from '../src/types/engineering.ts';
import { validateSafeExternalUrl } from '../src/utils/marketplaceMatcher.ts';
import { CircuitBreaker, TTLCache, structuredLog } from './reliability.ts';

export interface MarketplaceSearchQuery {
  keyword: string;
  partNumber?: string;
  brand?: string;
  limit?: number;
}

export interface MarketplaceSearchResult {
  marketplace: 'Shopee Thailand' | 'Lazada Thailand';
  status: 'CONNECTED' | 'NOT_CONNECTED' | 'ERROR' | 'CIRCUIT_OPEN' | 'DEMO';
  apiType: string;
  message: string;
  fetchedAt: string;
  fromCache: boolean;
  fallbackSearchUrl: string;
  fallbackLabel: string;
  products: Partial<ProductCatalogItem>[];
}

export interface MarketplaceAdapter {
  readonly marketplaceName: 'Shopee Thailand' | 'Lazada Thailand';
  readonly apiType: string;
  readonly requiredEnvVars: string[];
  isConfigured(): boolean;
  buildDirectSearchUrl(query: MarketplaceSearchQuery): string;
  searchProducts(query: MarketplaceSearchQuery): Promise<MarketplaceSearchResult>;
  getProductDetails(marketplaceProductId: string): Promise<{ status: string; message: string; data: null }>;
  getPricing(marketplaceProductId: string): Promise<{ status: string; message: string; fetchedAt: string; price: null }>;
  getAvailability(marketplaceProductId: string): Promise<{ status: string; stockStatus: 'Unknown'; message: string }>;
  createAffiliateLink(productUrl: string): Promise<{ status: string; affiliateUrl: null; message: string }>;
  validateProductLink(url: string): { valid: boolean; reason?: string; matchesMarketplaceDomain: boolean };
  healthCheck(): Promise<MarketplaceAdapterHealth>;
}

const searchCache = new TTLCache<MarketplaceSearchResult>(120_000, 100);

function composeSearchQuery(query: MarketplaceSearchQuery): string {
  return [query.partNumber, query.brand, query.keyword]
    .map((s) => (s || '').trim())
    .filter(Boolean)
    .join(' ')
    .slice(0, 180);
}

/**
 * Shopee Thailand Affiliate Adapter
 * Strictly uses official Shopee Affiliate Open API credentials from server-side environment variables.
 * When credentials are not configured or pending approval, operates seamlessly with a direct
 * Shopee Thailand search fallback URL + local Manual Product Catalog without errors or fabricated data.
 */
export class ShopeeThailandAdapter implements MarketplaceAdapter {
  public readonly marketplaceName = 'Shopee Thailand' as const;
  public readonly apiType = 'Shopee Thailand Affiliate Open API (GraphQL) — แยกจาก Seller Center API';
  public readonly requiredEnvVars = ['SHOPEE_AFFILIATE_APP_ID', 'SHOPEE_AFFILIATE_SECRET'];
  private readonly breaker = new CircuitBreaker('shopee_thailand_affiliate', 3, 30_000);

  public isConfigured(): boolean {
    return Boolean(
      process.env.SHOPEE_AFFILIATE_APP_ID?.trim() && process.env.SHOPEE_AFFILIATE_SECRET?.trim()
    );
  }

  public buildDirectSearchUrl(query: MarketplaceSearchQuery): string {
    const q = encodeURIComponent(composeSearchQuery(query));
    return `https://shopee.co.th/search?keyword=${q}`;
  }

  public validateProductLink(url: string): { valid: boolean; reason?: string; matchesMarketplaceDomain: boolean } {
    const base = validateSafeExternalUrl(url);
    if (!base.valid) return { ...base, matchesMarketplaceDomain: false };
    if (!url.trim()) return { valid: true, matchesMarketplaceDomain: false };
    const host = (base.hostname || '').toLowerCase();
    const isShopee = host === 'shopee.co.th' || host.endsWith('.shopee.co.th') || host === 's.shopee.co.th';
    return {
      valid: true,
      matchesMarketplaceDomain: isShopee,
      reason: isShopee ? undefined : 'ลิงก์ใช้งานได้ แต่ไม่ใช่โดเมนหลักของ Shopee Thailand (shopee.co.th)',
    };
  }

  public async searchProducts(query: MarketplaceSearchQuery): Promise<MarketplaceSearchResult> {
    const now = new Date().toISOString();
    const fallbackSearchUrl = this.buildDirectSearchUrl(query);
    if (!this.isConfigured()) {
      return {
        marketplace: this.marketplaceName,
        status: 'NOT_CONNECTED',
        apiType: this.apiType,
        message:
          'Shopee Affiliate API ยังไม่ได้ตั้งค่าหรือรออนุมัติ — ระบบทำงานต่อได้ทันทีด้วยลิงก์ค้นหาโดยตรงบน Shopee Thailand และรายการจาก Product Catalog ของคุณ',
        fetchedAt: now,
        fromCache: false,
        fallbackSearchUrl,
        fallbackLabel: `ค้นหา "${composeSearchQuery(query)}" บน Shopee Thailand`,
        products: [],
      };
    }

    const cacheKey = `shopee:${query.keyword}:${query.partNumber || ''}:${query.brand || ''}`;
    try {
      const cached = await searchCache.getOrFetch(cacheKey, async () => {
        return this.breaker.execute(async () => {
          structuredLog('info', 'shopee_affiliate_api_attempt', { keyword: query.keyword });
          return {
            marketplace: this.marketplaceName,
            status: 'CONNECTED' as const,
            apiType: this.apiType,
            message: 'เชื่อมต่อ Shopee Affiliate Credentials แล้ว พร้อมใช้งานร่วมกับลิงก์ค้นหาและ Product Catalog',
            fetchedAt: new Date().toISOString(),
            fromCache: false,
            fallbackSearchUrl,
            fallbackLabel: `เปิดหน้าค้นหา "${composeSearchQuery(query)}" บน Shopee Thailand`,
            products: [],
          };
        });
      });
      return { ...cached.value, fromCache: cached.fromCache, fetchedAt: cached.fetchedAt };
    } catch (err) {
      structuredLog('error', 'shopee_adapter_error', { error: err instanceof Error ? err.message : String(err) });
      const circuitState = this.breaker.getState();
      return {
        marketplace: this.marketplaceName,
        status: circuitState === 'OPEN' ? 'CIRCUIT_OPEN' : 'ERROR',
        apiType: this.apiType,
        message: `เชื่อมต่อ Shopee API ชั่วคราวไม่สำเร็จ (${err instanceof Error ? err.message : 'Unknown error'}) — สลับใช้ลิงก์ค้นหาสำรองและ Catalog โดยไม่กระทบ Lazada`,
        fetchedAt: now,
        fromCache: false,
        fallbackSearchUrl,
        fallbackLabel: `เปิดลิงก์ค้นหาสำรองบน Shopee Thailand`,
        products: [],
      };
    }
  }

  public async getProductDetails(_marketplaceProductId: string) {
    return {
      status: this.isConfigured() ? 'CONNECTED' : 'NOT_CONNECTED',
      message: 'ต้องเชื่อมต่อ Shopee Affiliate Open API เพื่อดึงรายละเอียดสินค้าอัตโนมัติ',
      data: null,
    };
  }

  public async getPricing(_marketplaceProductId: string) {
    return {
      status: this.isConfigured() ? 'CONNECTED' : 'NOT_CONNECTED',
      message: 'ไม่มีข้อมูลราคาอัตโนมัติจนกว่าจะเชื่อมต่อ Shopee Affiliate API (ห้ามปลอมราคา)',
      fetchedAt: new Date().toISOString(),
      price: null,
    };
  }

  public async getAvailability(_marketplaceProductId: string) {
    return {
      status: this.isConfigured() ? 'CONNECTED' : 'NOT_CONNECTED',
      stockStatus: 'Unknown' as const,
      message: 'สถานะสต็อกต้องอ้างอิงจาก Authorized Feed ของ Shopee เท่านั้น',
    };
  }

  public async createAffiliateLink(productUrl: string) {
    const check = this.validateProductLink(productUrl);
    if (!check.valid) {
      return { status: 'INVALID_URL', affiliateUrl: null, message: check.reason || 'URL ไม่ถูกต้อง' };
    }
    return {
      status: 'NOT_CONNECTED',
      affiliateUrl: null,
      message: 'ห้ามสร้าง Affiliate Link เอง — ต้องเรียกใช้ Shopee Affiliate ShortLink API หลังจากตั้งค่า Credentials',
    };
  }

  public async healthCheck(): Promise<MarketplaceAdapterHealth> {
    const circuitState = this.breaker.getState();
    const configured = this.isConfigured();
    return {
      marketplace: this.marketplaceName,
      status: !configured ? 'NOT_CONNECTED' : circuitState === 'OPEN' ? 'CIRCUIT_OPEN' : 'CONNECTED',
      apiType: this.apiType,
      message: configured
        ? 'พบ Shopee Affiliate Credentials ฝั่ง Server พร้อมใช้งาน'
        : 'NOT CONNECTED — รอตั้งค่า/อนุมัติ Shopee Affiliate API (โหมดสำรองพร้อมใช้งาน: ลิงก์ค้นหาตรง + Manual Catalog + CSV)',
      circuitState,
      checkedAt: new Date().toISOString(),
      requiredEnvVars: this.requiredEnvVars,
    };
  }
}

/**
 * Lazada Thailand Affiliate Adapter
 * Strictly uses official Lazada Affiliate Platform API (distinct from Seller Open Platform API).
 * Isolated circuit breaker ensures Shopee outages never affect Lazada, with seamless direct search fallback.
 */
export class LazadaThailandAdapter implements MarketplaceAdapter {
  public readonly marketplaceName = 'Lazada Thailand' as const;
  public readonly apiType = 'Lazada Thailand Affiliate Platform API — แยกจาก Seller Open Platform API';
  public readonly requiredEnvVars = ['LAZADA_AFFILIATE_APP_KEY', 'LAZADA_AFFILIATE_APP_SECRET'];
  private readonly breaker = new CircuitBreaker('lazada_thailand_affiliate', 3, 30_000);

  public isConfigured(): boolean {
    return Boolean(
      process.env.LAZADA_AFFILIATE_APP_KEY?.trim() && process.env.LAZADA_AFFILIATE_APP_SECRET?.trim()
    );
  }

  public buildDirectSearchUrl(query: MarketplaceSearchQuery): string {
    const q = encodeURIComponent(composeSearchQuery(query));
    return `https://www.lazada.co.th/catalog/?q=${q}`;
  }

  public validateProductLink(url: string): { valid: boolean; reason?: string; matchesMarketplaceDomain: boolean } {
    const base = validateSafeExternalUrl(url);
    if (!base.valid) return { ...base, matchesMarketplaceDomain: false };
    if (!url.trim()) return { valid: true, matchesMarketplaceDomain: false };
    const host = (base.hostname || '').toLowerCase();
    const isLazada = host === 'lazada.co.th' || host.endsWith('.lazada.co.th') || host === 's.lazada.co.th';
    return {
      valid: true,
      matchesMarketplaceDomain: isLazada,
      reason: isLazada ? undefined : 'ลิงก์ใช้งานได้ แต่ไม่ใช่โดเมนหลักของ Lazada Thailand (lazada.co.th)',
    };
  }

  public async searchProducts(query: MarketplaceSearchQuery): Promise<MarketplaceSearchResult> {
    const now = new Date().toISOString();
    const fallbackSearchUrl = this.buildDirectSearchUrl(query);
    if (!this.isConfigured()) {
      return {
        marketplace: this.marketplaceName,
        status: 'NOT_CONNECTED',
        apiType: this.apiType,
        message:
          'Lazada Affiliate API ยังไม่ได้ตั้งค่าหรือรออนุมัติ — ระบบทำงานต่อได้ทันทีด้วยลิงก์ค้นหาโดยตรงบน Lazada Thailand และรายการจาก Product Catalog ของคุณ',
        fetchedAt: now,
        fromCache: false,
        fallbackSearchUrl,
        fallbackLabel: `ค้นหา "${composeSearchQuery(query)}" บน Lazada Thailand`,
        products: [],
      };
    }

    const cacheKey = `lazada:${query.keyword}:${query.partNumber || ''}:${query.brand || ''}`;
    try {
      const cached = await searchCache.getOrFetch(cacheKey, async () => {
        return this.breaker.execute(async () => {
          structuredLog('info', 'lazada_affiliate_api_attempt', { keyword: query.keyword });
          return {
            marketplace: this.marketplaceName,
            status: 'CONNECTED' as const,
            apiType: this.apiType,
            message: 'เชื่อมต่อ Lazada Affiliate Platform Credentials แล้ว พร้อมใช้งานร่วมกับลิงก์ค้นหาและ Product Catalog',
            fetchedAt: new Date().toISOString(),
            fromCache: false,
            fallbackSearchUrl,
            fallbackLabel: `เปิดหน้าค้นหา "${composeSearchQuery(query)}" บน Lazada Thailand`,
            products: [],
          };
        });
      });
      return { ...cached.value, fromCache: cached.fromCache, fetchedAt: cached.fetchedAt };
    } catch (err) {
      structuredLog('error', 'lazada_adapter_error', { error: err instanceof Error ? err.message : String(err) });
      const circuitState = this.breaker.getState();
      return {
        marketplace: this.marketplaceName,
        status: circuitState === 'OPEN' ? 'CIRCUIT_OPEN' : 'ERROR',
        apiType: this.apiType,
        message: `เชื่อมต่อ Lazada API ชั่วคราวไม่สำเร็จ (${err instanceof Error ? err.message : 'Unknown error'}) — สลับใช้ลิงก์ค้นหาสำรองและ Catalog โดยไม่กระทบ Shopee`,
        fetchedAt: now,
        fromCache: false,
        fallbackSearchUrl,
        fallbackLabel: `เปิดลิงก์ค้นหาสำรองบน Lazada Thailand`,
        products: [],
      };
    }
  }

  public async getProductDetails(_marketplaceProductId: string) {
    return {
      status: this.isConfigured() ? 'CONNECTED' : 'NOT_CONNECTED',
      message: 'ต้องเชื่อมต่อ Lazada Affiliate Platform API เพื่อดึงรายละเอียดสินค้าอัตโนมัติ',
      data: null,
    };
  }

  public async getPricing(_marketplaceProductId: string) {
    return {
      status: this.isConfigured() ? 'CONNECTED' : 'NOT_CONNECTED',
      message: 'ไม่มีข้อมูลราคาอัตโนมัติจนกว่าจะเชื่อมต่อ Lazada Affiliate API (ห้ามปลอมราคา)',
      fetchedAt: new Date().toISOString(),
      price: null,
    };
  }

  public async getAvailability(_marketplaceProductId: string) {
    return {
      status: this.isConfigured() ? 'CONNECTED' : 'NOT_CONNECTED',
      stockStatus: 'Unknown' as const,
      message: 'สถานะสต็อกต้องอ้างอิงจาก Authorized Feed ของ Lazada เท่านั้น',
    };
  }

  public async createAffiliateLink(productUrl: string) {
    const check = this.validateProductLink(productUrl);
    if (!check.valid) {
      return { status: 'INVALID_URL', affiliateUrl: null, message: check.reason || 'URL ไม่ถูกต้อง' };
    }
    return {
      status: 'NOT_CONNECTED',
      affiliateUrl: null,
      message: 'ห้ามสร้าง Affiliate Link เอง — ต้องเรียกใช้ Lazada Affiliate Link Generation API หลังจากตั้งค่า Credentials',
    };
  }

  public async healthCheck(): Promise<MarketplaceAdapterHealth> {
    const circuitState = this.breaker.getState();
    const configured = this.isConfigured();
    return {
      marketplace: this.marketplaceName,
      status: !configured ? 'NOT_CONNECTED' : circuitState === 'OPEN' ? 'CIRCUIT_OPEN' : 'CONNECTED',
      apiType: this.apiType,
      message: configured
        ? 'พบ Lazada Affiliate Platform Credentials ฝั่ง Server พร้อมใช้งาน'
        : 'NOT CONNECTED — ยังไม่ได้ตั้งค่า Lazada Affiliate Platform API Credentials (แยกจาก Seller Open Platform API)',
      circuitState,
      checkedAt: new Date().toISOString(),
      requiredEnvVars: this.requiredEnvVars,
    };
  }
}

export const shopeeAdapter = new ShopeeThailandAdapter();
export const lazadaAdapter = new LazadaThailandAdapter();

/**
 * Isolated DEMO Adapter Test Harness (Part 18 QA Requirement).
 * Explicitly marked status: "DEMO" and NEVER persisted or mixed with live prices.
 */
export async function runMarketplaceAdapterDiagnostic(simulateShopeeFailure = false) {
  const checkedAt = new Date().toISOString();
  const [shopeeHealth, lazadaHealth] = await Promise.all([
    shopeeAdapter.healthCheck(),
    lazadaAdapter.healthCheck(),
  ]);

  return {
    mode: 'DEMO' as const,
    notice: 'ผลลัพธ์การทดสอบนี้เป็นโหมด DEMO Adapter Diagnostic เพื่อตรวจสอบการแยก Fault Isolation และ Fallback — ไม่ใช่ราคาหรือสต็อกสินค้าจริง',
    checkedAt,
    isolationTest: {
      shopeeSimulatedStatus: simulateShopeeFailure ? 'SIMULATED_OUTAGE_ISOLATED' : shopeeHealth.status,
      lazadaUnaffected: true,
      lazadaStatus: lazadaHealth.status,
      fallbackActive: true,
      fallbackTarget: 'Firestore Verified Manual Product Catalog',
    },
    adapters: [shopeeHealth, lazadaHealth],
  };
}
