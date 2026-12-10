import { describe, it, expect } from 'vitest';
import {
  calcOhmsLaw,
  calcPowerPhase,
  calcVoltageDrop,
  calcMotorRpm,
  calcSuperheatSubcooling,
  calcCoolingCapacity,
  calcTemperatureConversion,
} from '../src/utils/engineeringCalc';
import {
  evaluatePartCompatibility,
  rankMarketplaceProducts,
  validateSafeExternalUrl,
  isPlaceholderOrEmptyProductUrl,
  buildSmartFallbackMarketplaceUrl,
  parseProductsCsv,
  calculatePostOrderStock,
  aggregateProductClicks,
  evaluateCsvChannelAndLinks,
  buildCsvImportPreview,
} from '../src/utils/marketplaceMatcher';
import { CircuitBreaker, TTLCache } from '../server/reliability';
import { shopeeAdapter, lazadaAdapter } from '../server/marketplaceAdapters';
import {
  extractFirebaseAuthCode,
  isPopupFallbackAuthError,
  formatThaiAuthError,
} from '../src/lib/firebase';
import { sanitizeMermaidCode } from '../src/components/MermaidRenderer';
import { clampNormalizedCropRect } from '../src/utils/imageResize';
import {
  mapTriageCodeToAppDiscipline,
  normalizeImageTriageResponse,
  normalizeTriageDisciplineCode,
} from '../src/utils/imageTriage';
import {
  DEFAULT_DISCIPLINE_BLOCKS,
  DEFAULT_VISION_HUB_CONFIG,
  buildSpecialToolLaunchUrl,
  combineSelectedQuestions,
  extractObd2CodesFromText,
  mergeVisionHubConfig,
} from '../src/utils/visionHubDefaults';
import {
  buildSpecialToolsRegistry,
  resolveDisciplineSpecialToolLaunch,
  specialToolsByDiscipline,
} from '../src/utils/specialToolRegistry';
import { filterUserJobs } from '../src/utils/fieldDraftQueue';
import {
  buildIndustryAwarePayload,
  getIndustryPack,
  parseIndustryContext,
  sanitizeTemplateId,
} from '../src/types/engineering';
import type { ProductCatalogItem, UserJobRecord } from '../src/types/engineering';

describe('Multi-Industry Pack Input Sanitization & Checklist Selection', () => {
  it('parses only allowlisted industry types and sanitizes template IDs', () => {
    expect(parseIndustryContext('?industry_type=auto_fleet&template_id=auto_fleet_standard_v1')).toEqual({
      industryType: 'auto_fleet',
      templateId: 'auto_fleet_standard_v1',
    });

    expect(parseIndustryContext('?industry_type=building_mep&template_id=%3Cscript%3Ealert(1)%3C%2Fscript%3E')).toEqual({
      industryType: 'building_mep',
      templateId: 'scriptalert1script',
    });

    expect(parseIndustryContext('?industry_type=javascript%3Aalert(1)&template_id=bad%20id')).toEqual({
      industryType: 'general_service',
      templateId: 'badid',
    });
    expect(sanitizeTemplateId('safe_template-01')).toBe('safe_template-01');
    expect(sanitizeTemplateId('')).toBeNull();
  });

  it('selects a distinct checklist and knowledge filter for each industry pack', () => {
    const building = getIndustryPack('building_mep');
    const general = getIndustryPack('general_service');
    const auto = getIndustryPack('auto_fleet');

    expect(building.checklist).toContain('ยืนยันแผนผังไฟฟ้า/ระบบและจุดแยกวงจร');
    expect(general.checklist).toContain('ยืนยันอาการและเงื่อนไขที่เกิดขึ้นจริง');
    expect(auto.checklist).toContain('บันทึก DTC, Freeze Frame และอาการที่เกิดขึ้น');
    expect(building.knowledgeCategories).toContain('HVAC');
    expect(general.knowledgeCategories).not.toContain('HVAC');
    expect(auto.knowledgeCategories).toContain('Automotive');
    expect(building.checklist).not.toEqual(auto.checklist);
  });

  it('adds sanitized industry metadata to shared analysis payloads', () => {
    const payload = buildIndustryAwarePayload(
      { summary: 'ตรวจสอบระบบแล้ว' },
      { industryType: 'auto_fleet', templateId: 'auto_fleet_standard_v1' }
    );
    expect(payload).toEqual({
      summary: 'ตรวจสอบระบบแล้ว',
      industry_type: 'auto_fleet',
      template_id: 'auto_fleet_standard_v1',
    });
  });
});

describe('Engineering Calculator Engine (Unit Tests)', () => {
  it('computes Ohm Law and guards division by zero', () => {
    const res = calcOhmsLaw({ solveFor: 'I', voltage: 220, resistance: 22 });
    expect(res.results[0].value).toBe(10);
    expect(() => calcOhmsLaw({ solveFor: 'R', voltage: 220, current: 0 })).toThrow(/หารด้วยศูนย์/);
  });

  it('computes 3-phase power accurately and flags low power factor', () => {
    const res = calcPowerPhase({ phase: 'three', voltage: 380, current: 20, powerFactor: 0.8 });
    expect(res.results[0].value).toBeCloseTo(10.531, 2);
    expect(res.warnings.length).toBeGreaterThan(0);
    expect(() => calcPowerPhase({ phase: 'single', voltage: 220, current: 10, powerFactor: 1.5 })).toThrow();
  });

  it('computes voltage drop and warns above 3%', () => {
    const res = calcVoltageDrop({
      phase: 'three',
      voltage: 380,
      current: 60,
      lengthMeters: 150,
      crossSectionMm2: 10,
      conductor: 'copper',
    });
    const pct = res.results.find((r) => r.unit === '%')?.value ?? 0;
    expect(pct).toBeGreaterThan(5);
    expect(res.warnings.length).toBeGreaterThan(0);
  });

  it('computes motor synchronous and rotor RPM and rejects odd poles', () => {
    const res = calcMotorRpm({ frequencyHz: 50, poles: 4, slipPercent: 3 });
    expect(res.results[0].value).toBe(1500);
    expect(res.results[1].value).toBe(1455);
    expect(() => calcMotorRpm({ frequencyHz: 50, poles: 3, slipPercent: 2 })).toThrow();
  });

  it('computes HVAC superheat, cooling capacity, and blocks below absolute zero', () => {
    const sh = calcSuperheatSubcooling({ mode: 'superheat', measuredTempC: 12, saturationTempC: 6 });
    expect(sh.results[0].value).toBe(6);

    const cap = calcCoolingCapacity({ waterFlowLpm: 120, tempInC: 12, tempOutC: 7 });
    expect(cap.results[0].value).toBeCloseTo(41.86, 2);

    expect(() => calcTemperatureConversion({ value: -300, fromUnit: 'C' })).toThrow();
  });
});

describe('Spare Parts Compatibility & Marketplace Ranking (Unit Tests)', () => {
  const baseProduct = (overrides: Partial<ProductCatalogItem>): ProductCatalogItem => ({
    productId: 'p1',
    ownerId: 'u1',
    productName: 'Contactor 25A',
    brand: 'Schneider',
    partNumber: 'LC1D25M7',
    oemNumber: 'LC1D25M7',
    modelNumber: 'TeSys D',
    category: 'Electrical',
    specifications: '3P 25A 220VAC Coil',
    compatibleModels: ['TeSys D 25A'],
    compatibilityStatus: 'NOT VERIFIED',
    productImage: '',
    marketplace: 'Shopee Thailand',
    marketplaceProductId: '',
    sellerName: 'Shop A',
    price: 1500,
    currency: 'THB',
    stockStatus: 'Active',
    rating: 4.9,
    reviewCount: 50,
    productUrl: 'https://shopee.co.th/item',
    affiliateUrl: '',
    sourceType: 'MANUAL',
    sourceReference: 'Datasheet',
    verifiedAt: new Date().toISOString(),
    isActive: true,
    visibility: 'workspace',
    ...overrides,
  });

  it('classifies EXACT MATCH vs NOT VERIFIED strictly by evidence', () => {
    const exact = evaluatePartCompatibility(baseProduct({}), {
      partNumber: 'LC1D25M7',
      brand: 'Schneider',
    });
    expect(exact.status).toBe('EXACT MATCH');

    const unverified = evaluatePartCompatibility(baseProduct({ partNumber: 'XYZ-999', oemNumber: '' }), {
      partNumber: 'LC1D25M7',
    });
    expect(unverified.status).toBe('NOT VERIFIED');
  });

  it('never ranks a cheaper NOT VERIFIED item above an EXACT MATCH item', () => {
    const exactExpensive = baseProduct({
      productId: 'exact1',
      compatibilityStatus: 'EXACT MATCH',
      price: 2500,
    });
    const cheapUnverified = baseProduct({
      productId: 'cheap1',
      compatibilityStatus: 'NOT VERIFIED',
      price: 199,
    });
    const ranked = rankMarketplaceProducts([cheapUnverified, exactExpensive]);
    expect(ranked[0].productId).toBe('exact1');
  });

  it('blocks javascript:, data:, and SSRF private host URLs', () => {
    expect(validateSafeExternalUrl('javascript:alert(1)').valid).toBe(false);
    expect(validateSafeExternalUrl('http://127.0.0.1:3000/admin').valid).toBe(false);
    expect(validateSafeExternalUrl('http://169.254.169.254/latest/meta-data').valid).toBe(false);
    expect(validateSafeExternalUrl('https://shopee.co.th/product/123').valid).toBe(true);
  });

  it('parses CSV manual catalog, Personal Store, and inStock (TRUE/1/0) rows cleanly', () => {
    const csv = [
      'productName,brand,partNumber,price,marketplace,inStock,stockQty,shippingTerms,sellerContact',
      '"Relay 24V","Omron","MY2N-GS",240,"Lazada Thailand",TRUE,12,"ส่งด่วน",""',
      '"Test Box V2","EngHelper","EH-TB-02",990,"Personal Store",1,5,"นัดรับ กทม.","LINE: @enghelper"',
      '"Old Fuse","Bussmann","FUSE-10A",45,"Shopee Thailand",0,0,"",""',
    ].join('\n');
    const rows = parseProductsCsv(csv);
    expect(rows).toHaveLength(3);
    expect(rows[0].partNumber).toBe('MY2N-GS');
    expect(rows[0].marketplace).toBe('Lazada Thailand');
    expect(rows[0].isActive).toBe(true);
    expect(rows[1].marketplace).toBe('Personal Store');
    expect(rows[1].stockQty).toBe(5);
    expect(rows[1].shippingTerms).toBe('นัดรับ กทม.');
    expect(rows[1].sellerContact).toBe('LINE: @enghelper');
    expect(rows[2].isActive).toBe(false);
    expect(rows[2].stockStatus).toBe('Inactive');
  });

  it('detects empty/placeholder marketplace URLs and builds live Smart Fallback search URLs', () => {
    expect(isPlaceholderOrEmptyProductUrl('')).toBe(true);
    expect(isPlaceholderOrEmptyProductUrl('https://shopee.co.th/')).toBe(true);
    expect(isPlaceholderOrEmptyProductUrl('https://www.lazada.co.th')).toBe(true);
    expect(isPlaceholderOrEmptyProductUrl('https://shopee.co.th/product-i.123.456')).toBe(false);

    expect(buildSmartFallbackMarketplaceUrl('Shopee Thailand', 'LC1D25M7')).toBe(
      'https://shopee.co.th/search?keyword=LC1D25M7'
    );
    expect(buildSmartFallbackMarketplaceUrl('Lazada Thailand', 'FLUKE-117')).toBe(
      'https://www.lazada.co.th/catalog/?q=FLUKE-117'
    );
  });
});

describe('Reliability & Marketplace Adapter Isolation (Unit Tests)', () => {
  it('opens circuit breaker after repeated failures and isolates services', async () => {
    const breakerA = new CircuitBreaker('shopee_test', 2, 10_000);
    const breakerB = new CircuitBreaker('lazada_test', 2, 10_000);

    await expect(breakerA.execute(() => Promise.reject(new Error('timeout')))).rejects.toThrow();
    await expect(breakerA.execute(() => Promise.reject(new Error('timeout')))).rejects.toThrow();
    expect(breakerA.getState()).toBe('OPEN');
    expect(breakerB.getState()).toBe('CLOSED');
  });

  it('coalesces duplicate requests via TTLCache', async () => {
    const cache = new TTLCache<number>(5000, 10);
    let calls = 0;
    const fetcher = async () => {
      calls += 1;
      return 42;
    };
    const [a, b] = await Promise.all([cache.getOrFetch('k1', fetcher), cache.getOrFetch('k1', fetcher)]);
    expect(a.value).toBe(42);
    expect(b.value).toBe(42);
    expect(calls).toBe(1);
  });

  it('reports NOT_CONNECTED honestly when Shopee & Lazada credentials are not set', async () => {
    const [s, l] = await Promise.all([shopeeAdapter.healthCheck(), lazadaAdapter.healthCheck()]);
    expect(s.status).toBe('NOT_CONNECTED');
    expect(l.status).toBe('NOT_CONNECTED');
  });

  it('returns non-error direct search fallback URLs without fabricating products when Affiliate API is unconfigured', async () => {
    const [s, l] = await Promise.all([
      shopeeAdapter.searchProducts({ keyword: 'LC1D25M7' }),
      lazadaAdapter.searchProducts({ keyword: 'LC1D25M7' }),
    ]);
    expect(s.status).toBe('NOT_CONNECTED');
    expect(s.products).toEqual([]);
    expect(s.fallbackSearchUrl).toBe('https://shopee.co.th/search?keyword=LC1D25M7');

    expect(l.status).toBe('NOT_CONNECTED');
    expect(l.products).toEqual([]);
    expect(l.fallbackSearchUrl).toBe('https://www.lazada.co.th/catalog/?q=LC1D25M7');
  });
});

describe('Mobile/PWA Google Sign-In Fallback & Error Handling (Unit Tests)', () => {
  it('detects Firebase popup/mobile/PWA errors that must fall back to signInWithRedirect', () => {
    expect(isPopupFallbackAuthError({ code: 'auth/popup-blocked' })).toBe(true);
    expect(isPopupFallbackAuthError({ code: 'auth/cancelled-popup-request' })).toBe(true);
    expect(
      isPopupFallbackAuthError({ code: 'auth/operation-not-supported-in-this-environment' })
    ).toBe(true);
    expect(isPopupFallbackAuthError({ code: 'auth/web-storage-unsupported' })).toBe(true);
    expect(isPopupFallbackAuthError({ code: 'auth/popup-closed-by-user' })).toBe(false);
    expect(isPopupFallbackAuthError({ code: 'auth/unauthorized-domain' })).toBe(false);
  });

  it('extracts auth codes from Error messages and formats clear Thai errors with Authorized domains guidance', () => {
    expect(extractFirebaseAuthCode(new Error('Firebase: Error (auth/unauthorized-domain).'))).toBe(
      'auth/unauthorized-domain'
    );
    expect(formatThaiAuthError({ code: 'auth/unauthorized-domain' })).toContain(
      'Authorized domains'
    );
    expect(formatThaiAuthError({ code: 'auth/timeout' })).toContain('12 วินาที');
    expect(formatThaiAuthError({ code: 'auth/timeout' })).toContain('Authorized domains');
  });

  it('sanitizes fenced Mermaid diagrams cleanly before parse/render', () => {
    const raw = '\uFEFF```mermaid\nflowchart TD\n  A["เบรกเกอร์หลัก"] --> B["Contactor"]\n```';
    expect(sanitizeMermaidCode(raw)).toBe(
      'flowchart TD\n  A["เบรกเกอร์หลัก"] --> B["Contactor"]'
    );
  });

  it('clamps normalized crop coordinates safely inside [0..1] with minimum readable size', () => {
    const clamped = clampNormalizedCropRect({ x: -0.2, y: 0.95, width: 0.01, height: 0.4 });
    expect(clamped.x).toBe(0);
    expect(clamped.width).toBeGreaterThanOrEqual(0.06);
    expect(clamped.y + clamped.height).toBeLessThanOrEqual(1.0001);
  });
});

describe('Monetization Helpers — Stock Deduction, Click Analytics, and CSV Preview (Unit Tests)', () => {
  it('calculates Personal Store stock deduction accurately and prevents over-deduction or duplicate deduction', () => {
    const okPartial = calculatePostOrderStock(5, 2, false);
    expect(okPartial.ok).toBe(true);
    expect(okPartial.nextStockQty).toBe(3);
    expect(okPartial.nextStockStatus).toBe('Active');

    const okZero = calculatePostOrderStock(2, 2, false);
    expect(okZero.ok).toBe(true);
    expect(okZero.nextStockQty).toBe(0);
    expect(okZero.nextStockStatus).toBe('Inactive');

    const insufficient = calculatePostOrderStock(1, 3, false);
    expect(insufficient.ok).toBe(false);
    expect(insufficient.reason).toContain('สต็อกคงเหลือไม่เพียงพอ');

    const alreadyDone = calculatePostOrderStock(10, 1, true);
    expect(alreadyDone.ok).toBe(false);
    expect(alreadyDone.reason).toContain('ตัดสต็อกไปแล้ว');
  });

  it('aggregates outbound click analytics by channel and ranks top clicked products descending', () => {
    const summary = aggregateProductClicks([
      {
        productId: 'p_shopee',
        productName: 'Contactor 25A',
        partNumber: 'LC1D25M7',
        channel: 'Shopee Thailand',
        createdAt: 1000,
      },
      {
        productId: 'p_personal',
        productName: 'EngHelper Test Box',
        partNumber: 'EH-TB-01',
        channel: 'Personal Store',
        createdAt: 2000,
      },
      {
        productId: 'p_personal',
        productName: 'EngHelper Test Box',
        partNumber: 'EH-TB-01',
        channel: 'Personal Store',
        createdAt: 3000,
      },
      {
        productId: 'p_lazada',
        productName: 'Fluke 117',
        partNumber: 'FLUKE-117',
        channel: 'Lazada Thailand',
        createdAt: 4000,
      },
    ]);

    expect(summary.totalClicks).toBe(4);
    expect(summary.byChannel).toEqual({ shopee: 1, lazada: 1, personal: 2 });
    expect(summary.rankedProducts[0].productId).toBe('p_personal');
    expect(summary.rankedProducts[0].clicks).toBe(2);
    expect(summary.rankedProducts[0].sharePercent).toBe(50);
    expect(summary.rankedProducts[1].productId).toBe('p_lazada');
  });

  it('detects channel-to-URL mismatches, unsafe URLs, and duplicates in CSV Import Preview', () => {
    const mismatchShopee = evaluateCsvChannelAndLinks(
      'Shopee Thailand',
      'https://www.lazada.co.th/products/i12345.html',
      ''
    );
    expect(mismatchShopee.hasMismatchWarning).toBe(true);
    expect(mismatchShopee.warnings[0]).toContain('Lazada');

    const mismatchPersonal = evaluateCsvChannelAndLinks(
      'Personal Store',
      'https://shopee.co.th/product-i.11.22',
      ''
    );
    expect(mismatchPersonal.hasMismatchWarning).toBe(true);

    const unsafeUrl = evaluateCsvChannelAndLinks('Shopee Thailand', 'javascript:alert(1)', '');
    expect(unsafeUrl.hasMismatchWarning).toBe(true);

    const existing: ProductCatalogItem[] = [
      {
        productId: 'existing_1',
        ownerId: 'u1',
        productName: 'Existing Relay',
        brand: 'Omron',
        partNumber: 'MY2N-GS',
        oemNumber: '',
        modelNumber: '',
        category: 'Electrical',
        specifications: '',
        compatibleModels: [],
        compatibilityStatus: 'NOT VERIFIED',
        productImage: '',
        marketplace: 'Shopee Thailand',
        marketplaceProductId: '',
        sellerName: '',
        price: 200,
        currency: 'THB',
        stockStatus: 'Active',
        rating: 0,
        reviewCount: 0,
        productUrl: '',
        affiliateUrl: '',
        sourceType: 'MANUAL',
        sourceReference: '',
        verifiedAt: '',
        isActive: true,
        visibility: 'workspace',
      },
    ];

    const preview = buildCsvImportPreview(
      [
        {
          productName: 'Duplicate Relay',
          partNumber: 'MY2N-GS',
          marketplace: 'Shopee Thailand',
          productUrl: 'https://shopee.co.th/item-i.1.2',
        },
        {
          productName: 'New Personal Kit',
          partNumber: 'EH-KIT-09',
          marketplace: 'Personal Store',
          productUrl: '',
        },
      ],
      existing
    );

    expect(preview).toHaveLength(2);
    expect(preview[0].isDuplicate).toBe(true);
    expect(preview[0].selected).toBe(false);
    expect(preview[1].isDuplicate).toBe(false);
    expect(preview[1].selected).toBe(true);
    expect(preview[1].hasMismatchWarning).toBe(false);
  });
});

describe('Building Technician Stage-1 Image Triage (Unit Tests)', () => {
  it('maps all 5 Building Technician triage codes accurately to app disciplines', () => {
    expect(mapTriageCodeToAppDiscipline('MEP')).toBe('MEP');
    expect(mapTriageCodeToAppDiscipline('MECH_PIPING')).toBe('Mechanical/Piping');
    expect(mapTriageCodeToAppDiscipline('CIVIL_NET')).toBe('Civil/Network');
    expect(mapTriageCodeToAppDiscipline('PCB')).toBe('PCB');
    expect(mapTriageCodeToAppDiscipline('EV_AUTO')).toBe('EV/Auto');
    expect(normalizeTriageDisciplineCode('ปั๊มน้ำและวาล์ว')).toBe('MECH_PIPING');
    expect(normalizeTriageDisciplineCode('รอยร้าวผนัง')).toBe('CIVIL_NET');
  });

  it('normalizes Stage-1 triage payloads, enforces quality status, deduplicates OCR/secondary disciplines, and guarantees 4-6 questions', () => {
    const normalized = normalizeImageTriageResponse({
      image_quality: {
        status: 'blurry',
        advice_th: 'ถ่ายใกล้ป้ายเนมเพลตเบรกเกอร์อีกครั้ง',
      },
      primary_discipline: 'MEP',
      secondary_disciplines: ['MEP', 'MECH_PIPING', 'MECH_PIPING', 'PCB'],
      brief_summary_th: 'พบตู้คอนโทรลปั๊มน้ำอาคารและเบรกเกอร์หลัก',
      detected_items: ['MCCB 3P', 'Contactor', 'MCCB 3P'],
      ocr_text: ['LC1D25M7', '220VAC 50Hz', 'lc1d25m7'],
      safety_precheck_th: 'ตัดไฟเมนและวัด 0V ก่อนแตะสาย',
      suggested_questions_th: ['เช็กสาเหตุที่เบรกเกอร์ทริป', 'หาอะไหล่เทียบ LC1D25M7'],
    });

    expect(normalized.image_quality.status).toBe('blurry');
    expect(normalized.image_quality.advice_th).toContain('เนมเพลต');
    expect(normalized.primary_discipline).toBe('MEP');
    expect(normalized.secondary_disciplines).toEqual(['MECH_PIPING', 'PCB']);
    expect(normalized.ocr_text).toEqual(['LC1D25M7', '220VAC 50Hz']);
    expect(normalized.detected_items).toEqual(['MCCB 3P', 'Contactor']);
    expect(normalized.suggested_questions_th.length).toBeGreaterThanOrEqual(4);
    expect(normalized.suggested_questions_th.length).toBeLessThanOrEqual(6);
  });
});

describe('Vision Hub Admin Editable Blocks & Special Tool Slot (Unit Tests)', () => {
  it('merges partial Admin VisionHubConfig safely with 5-branch defaults', () => {
    const merged = mergeVisionHubConfig({
      hubTitleTh: 'ศูนย์วิเคราะห์ภาพอาคาร (Custom)',
      branches: {
        ...DEFAULT_DISCIPLINE_BLOCKS,
        EV_AUTO: {
          ...DEFAULT_DISCIPLINE_BLOCKS.EV_AUTO,
          specialTool: {
            ...DEFAULT_DISCIPLINE_BLOCKS.EV_AUTO.specialTool,
            toolUrl: 'https://moto-obd2.example.com/scan',
            queryParamCode: 'dtc',
          },
        },
      },
    });

    expect(merged.hubTitleTh).toBe('ศูนย์วิเคราะห์ภาพอาคาร (Custom)');
    expect(merged.photoGuideTh).toBe(DEFAULT_VISION_HUB_CONFIG.photoGuideTh);
    expect(merged.branches.MEP.safetyWarningTh).toBe(DEFAULT_DISCIPLINE_BLOCKS.MEP.safetyWarningTh);
    expect(merged.branches.EV_AUTO.specialTool.toolUrl).toBe('https://moto-obd2.example.com/scan');
  });

  it('extracts unique OBD2 DTC codes (P/C/B/U) from OCR and symptom text', () => {
    const codes = extractObd2CodesFromText([
      'ECU ERROR p0105 MAP SENSOR',
      'Pending: P0351, U0100 and duplicate P0105',
      'Model CB150R 2024',
    ]);
    expect(codes).toEqual(['P0105', 'P0351', 'U0100']);
  });

  it('builds safe internal & external Special Tool URLs (including Motorcycle OBD2 Scanner) and rejects unsafe protocols', () => {
    const internalRes = buildSpecialToolLaunchUrl(DEFAULT_DISCIPLINE_BLOCKS.MEP.specialTool, {
      discipline: 'MEP',
    });
    expect(internalRes.kind).toBe('internal');
    expect(internalRes.internalTarget).toBe('calculator');

    const unconfiguredRes = buildSpecialToolLaunchUrl(DEFAULT_DISCIPLINE_BLOCKS.EV_AUTO.specialTool, {
      code: 'P0105',
      discipline: 'EV_AUTO',
    });
    expect(unconfiguredRes.kind).toBe('unconfigured');

    const obdRes = buildSpecialToolLaunchUrl(
      {
        ...DEFAULT_DISCIPLINE_BLOCKS.EV_AUTO.specialTool,
        toolUrl: 'https://moto-obd2.example.com/diagnose',
        queryParamCode: 'dtc',
        queryParamSymptom: 'symptom',
        queryParamContext: 'ctx',
      },
      {
        code: 'P0105',
        symptom: 'ไฟเครื่องโชว์',
        context: 'Honda Wave 125i',
        discipline: 'EV_AUTO',
      }
    );
    expect(obdRes.kind).toBe('external');
    expect(obdRes.url).toContain('https://moto-obd2.example.com/diagnose?');
    expect(obdRes.url).toContain('dtc=P0105');
    expect(obdRes.url).toContain('discipline=EV_AUTO');
    expect(obdRes.url).toContain('source=enghelper');

    const unsafeRes = buildSpecialToolLaunchUrl(
      {
        ...DEFAULT_DISCIPLINE_BLOCKS.EV_AUTO.specialTool,
        toolUrl: 'javascript:alert(1)',
      },
      { code: 'P0105' }
    );
    expect(unsafeRes.kind).toBe('invalid');
  });

  it('combines multi-select suggested questions and custom field question cleanly', () => {
    expect(combineSelectedQuestions([], 'เช็กไฟรั่ว')).toBe('เช็กไฟรั่ว');
    expect(combineSelectedQuestions(['ตรวจจุดร้อน'], '')).toBe('ตรวจจุดร้อน');

    const combined = combineSelectedQuestions(
      ['ตรวจจุดร้อน', 'ชี้จุดวัดมิเตอร์', 'ตรวจจุดร้อน'],
      'เบรกเกอร์ทริปทุกเช้า'
    );
    expect(combined).toContain('1. ตรวจจุดร้อน');
    expect(combined).toContain('2. ชี้จุดวัดมิเตอร์');
    expect(combined).toContain('เพิ่มเติมจากหน้างาน: เบรกเกอร์ทริปทุกเช้า');
  });

  it('provides fallback copy automatically when Admin clears editable fields to empty strings', () => {
    const merged = mergeVisionHubConfig({
      hubTitleTh: '   ',
      hubSubtitleTh: '',
      branches: {
        ...DEFAULT_DISCIPLINE_BLOCKS,
        MEP: {
          ...DEFAULT_DISCIPLINE_BLOCKS.MEP,
          titleTh: '',
          safetyWarningTh: '   ',
          suggestedQuestions: [],
        },
      },
    });

    expect(merged.hubTitleTh).toBe(DEFAULT_VISION_HUB_CONFIG.hubTitleTh);
    expect(merged.hubSubtitleTh).toBe(DEFAULT_VISION_HUB_CONFIG.hubSubtitleTh);
    expect(merged.branches.MEP.titleTh).toBe(DEFAULT_DISCIPLINE_BLOCKS.MEP.titleTh);
    expect(merged.branches.MEP.safetyWarningTh).toBe(DEFAULT_DISCIPLINE_BLOCKS.MEP.safetyWarningTh);
    expect(merged.branches.MEP.suggestedQuestions.length).toBeGreaterThan(0);
  });
});

describe('Central Special Tool Registry & Private History OCR Filter (Unit Tests)', () => {
  it('exposes all 5 engineering disciplines in specialToolsByDiscipline with high-risk safety gate flags', () => {
    expect(Object.keys(specialToolsByDiscipline)).toEqual([
      'MEP',
      'MECH_PIPING',
      'CIVIL_NET',
      'PCB',
      'EV_AUTO',
    ]);
    expect(specialToolsByDiscipline.MEP.requiresSafetyAck).toBe(true);
    expect(specialToolsByDiscipline.EV_AUTO.safetyRiskLevel).toBe('HIGH');

    const customConfig = mergeVisionHubConfig({
      branches: {
        ...DEFAULT_DISCIPLINE_BLOCKS,
        EV_AUTO: {
          ...DEFAULT_DISCIPLINE_BLOCKS.EV_AUTO,
          specialTool: {
            ...DEFAULT_DISCIPLINE_BLOCKS.EV_AUTO.specialTool,
            enabled: true,
            toolUrl: 'https://obd2.moto.example/scan',
            queryParamCode: 'dtc',
            queryParamSymptom: 'symptom',
            queryParamContext: 'ctx',
          },
        },
        PCB: {
          ...DEFAULT_DISCIPLINE_BLOCKS.PCB,
          specialTool: {
            ...DEFAULT_DISCIPLINE_BLOCKS.PCB.specialTool,
            enabled: false,
          },
        },
      },
    });

    const registry = buildSpecialToolsRegistry(customConfig);
    expect(registry.EV_AUTO.config.toolUrl).toBe('https://obd2.moto.example/scan');

    const disabledLaunch = resolveDisciplineSpecialToolLaunch(customConfig, 'PCB', {});
    expect(disabledLaunch.kind).toBe('unconfigured');

    const obdLaunch = resolveDisciplineSpecialToolLaunch(customConfig, 'EV_AUTO', {
      code: 'P0351',
      symptom: 'เครื่องสะดุด',
      context: 'PCX 160',
    });
    expect(obdLaunch.kind).toBe('external');
    expect(obdLaunch.url).toContain('dtc=P0351');
    expect(obdLaunch.url).toContain('discipline=EV_AUTO');
  });

  it('filters technician private job history by OCR code, equipment name, and discipline accurately', () => {
    const mockJobs: UserJobRecord[] = [
      {
        jobId: 'job-1',
        ownerId: 'u1',
        assignedTo: 'u1',
        discipline: 'MEP',
        title: 'ตู้คอนโทรลปั๊มน้ำอาคาร A',
        userQuestion: 'เบรกเกอร์ทริปตอนสตาร์ทปั๊ม',
        thumbnailDataUrl: '',
        operatingPrinciple: 'Magnetic Contactor + Overload',
        safetySummary: 'ตัดไฟเมนและวัด 0V ก่อนแตะสาย',
        resultPayload: {
          extracted_text_and_labels: ['LC1D25M7', 'LRD21', '380V'],
          detected_equipment: ['Schneider Contactor', 'Thermal Overload'],
        },
        createdAt: 1000,
      },
      {
        jobId: 'job-2',
        ownerId: 'u1',
        assignedTo: 'u1',
        discipline: 'EV/Auto',
        title: 'มอเตอร์ไซค์หัวฉีดไฟเครื่องโชว์',
        userQuestion: 'โค้ด P0105 เซ็นเซอร์เรือนลิ้นเร่ง',
        thumbnailDataUrl: '',
        operatingPrinciple: 'ECU 12V Sensor Loop',
        safetySummary: 'ปิดสวิตช์กุญแจก่อนถอดปลั๊กเซ็นเซอร์',
        resultPayload: {
          extracted_text_and_labels: ['P0105', 'ECU-K1Z'],
          detected_equipment: ['MAP Sensor'],
        },
        createdAt: 2000,
      },
    ];

    expect(filterUserJobs(mockJobs, 'lc1d25m7')).toHaveLength(1);
    expect(filterUserJobs(mockJobs, 'lc1d25m7')[0].jobId).toBe('job-1');
    expect(filterUserJobs(mockJobs, 'P0105')[0].jobId).toBe('job-2');
    expect(filterUserJobs(mockJobs, '', 'MEP').map((j) => j.jobId)).toEqual(['job-1']);
    expect(filterUserJobs(mockJobs, 'P0105', 'MEP')).toHaveLength(0);
  });
});





