import React, { useState } from 'react';
import { Plus, Upload, Download, Trash2, Edit3, ExternalLink, X, Search } from 'lucide-react';
import {
  createProduct,
  updateProduct,
  deleteProduct,
} from '../services/firestoreService';
import { apiClient } from '../services/apiClient';
import {
  evaluatePartCompatibility,
  parseProductsCsv,
  rankMarketplaceProducts,
} from '../utils/marketplaceMatcher';
import { ConfirmDialog } from './ConfirmDialog';
import type {
  CompatibilityStatus,
  MarketplaceName,
  ProductCatalogItem,
  SparePartCategory,
  StockStatus,
} from '../types/engineering';

interface SparePartsViewProps {
  uid: string;
  isAdmin?: boolean;
  products: ProductCatalogItem[];
  loading: boolean;
  onRefresh: () => void;
  onNotify: (msg: string, type?: 'success' | 'error') => void;
}

const CATEGORIES: SparePartCategory[] = [
  'Electrical',
  'Electronics',
  'Automotive',
  'Motorcycle',
  'HVAC',
  'Mechanical',
  'Plumbing',
  'Industrial Equipment',
];

const COMPAT_STATUSES: CompatibilityStatus[] = [
  'EXACT MATCH',
  'COMPATIBLE',
  'POSSIBLE ALTERNATIVE',
  'NOT VERIFIED',
];

export function SparePartsView({
  uid,
  isAdmin = false,
  products,
  loading,
  onRefresh,
  onNotify,
}: SparePartsViewProps) {
  // Compatibility matcher query
  const [queryPart, setQueryPart] = useState('');
  const [queryOem, setQueryOem] = useState('');
  const [queryModel, setQueryModel] = useState('');
  const [queryBrand, setQueryBrand] = useState('');
  const [querySpecs, setQuerySpecs] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<string>('ALL');

  // CRUD Form state
  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState<ProductCatalogItem | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<ProductCatalogItem | null>(null);
  const [saving, setSaving] = useState(false);

  const [productName, setProductName] = useState('');
  const [brand, setBrand] = useState('');
  const [partNumber, setPartNumber] = useState('');
  const [oemNumber, setOemNumber] = useState('');
  const [modelNumber, setModelNumber] = useState('');
  const [category, setCategory] = useState<SparePartCategory>('Electrical');
  const [specifications, setSpecifications] = useState('');
  const [compatibleModelsText, setCompatibleModelsText] = useState('');
  const [compatibilityStatus, setCompatibilityStatus] = useState<CompatibilityStatus>('NOT VERIFIED');
  const [marketplace, setMarketplace] = useState<MarketplaceName>('Manual Catalog');
  const [sellerName, setSellerName] = useState('');
  const [price, setPrice] = useState('');
  const [stockStatus, setStockStatus] = useState<StockStatus>('Unknown');
  const [rating, setRating] = useState('');
  const [reviewCount, setReviewCount] = useState('');
  const [productUrl, setProductUrl] = useState('');
  const [sourceReference, setSourceReference] = useState('');

  const [page, setPage] = useState(1);
  const pageSize = 10;

  const resetForm = () => {
    setEditing(null);
    setProductName('');
    setBrand('');
    setPartNumber('');
    setOemNumber('');
    setModelNumber('');
    setCategory('Electrical');
    setSpecifications('');
    setCompatibleModelsText('');
    setCompatibilityStatus('NOT VERIFIED');
    setMarketplace('Manual Catalog');
    setSellerName('');
    setPrice('');
    setStockStatus('Unknown');
    setRating('');
    setReviewCount('');
    setProductUrl('');
    setSourceReference('');
  };

  const openEdit = (item: ProductCatalogItem) => {
    setEditing(item);
    setProductName(item.productName);
    setBrand(item.brand);
    setPartNumber(item.partNumber);
    setOemNumber(item.oemNumber);
    setModelNumber(item.modelNumber);
    setCategory(item.category);
    setSpecifications(item.specifications);
    setCompatibleModelsText(item.compatibleModels.join(', '));
    setCompatibilityStatus(item.compatibilityStatus);
    setMarketplace(item.marketplace);
    setSellerName(item.sellerName);
    setPrice(item.price > 0 ? String(item.price) : '');
    setStockStatus(item.stockStatus);
    setRating(item.rating > 0 ? String(item.rating) : '');
    setReviewCount(item.reviewCount > 0 ? String(item.reviewCount) : '');
    setProductUrl(item.productUrl);
    setSourceReference(item.sourceReference);
    setShowForm(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!productName.trim() || !partNumber.trim()) {
      onNotify('กรุณาระบุชื่อสินค้าและ Part Number', 'error');
      return;
    }

    // Duplicate prevention check (Part 13)
    if (!editing) {
      const dup = products.find(
        (p) =>
          p.partNumber.trim().toUpperCase() === partNumber.trim().toUpperCase() &&
          p.marketplace === marketplace &&
          p.sellerName.trim().toLowerCase() === sellerName.trim().toLowerCase()
      );
      if (dup) {
        onNotify(`พบข้อมูลอะไหล่ซ้ำในฐานข้อมูล (${dup.partNumber} · ${dup.marketplace}) กรุณาแก้ไขรายการเดิมแทน`, 'error');
        return;
      }
    }

    // Validate product URL via backend security check (Part 12)
    if (productUrl.trim()) {
      try {
        const val = await apiClient.validateMarketplaceUrl(productUrl.trim(), marketplace);
        if (!val.validation.valid) {
          onNotify(val.validation.reason || 'ลิงก์สินค้าไม่ถูกต้อง', 'error');
          return;
        }
      } catch (err) {
        onNotify(err instanceof Error ? err.message : 'ตรวจสอบ URL ไม่สำเร็จ', 'error');
        return;
      }
    }

    setSaving(true);
    const payload = {
      productName: productName.trim(),
      brand: brand.trim(),
      partNumber: partNumber.trim(),
      oemNumber: oemNumber.trim(),
      modelNumber: modelNumber.trim(),
      category,
      specifications: specifications.trim(),
      compatibleModels: compatibleModelsText
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean)
        .slice(0, 30),
      compatibilityStatus,
      productImage: '',
      marketplace,
      marketplaceProductId: '',
      sellerName: sellerName.trim(),
      price: price ? Math.max(0, Number(price) || 0) : 0,
      currency: 'THB',
      stockStatus,
      rating: rating ? Math.min(5, Math.max(0, Number(rating) || 0)) : 0,
      reviewCount: reviewCount ? Math.max(0, Math.floor(Number(reviewCount) || 0)) : 0,
      productUrl: productUrl.trim(),
      affiliateUrl: '',
      sourceType: 'MANUAL' as const,
      sourceReference: sourceReference.trim() || 'Manual Verified Entry',
      verifiedAt: new Date().toISOString(),
      isActive: stockStatus !== 'Inactive',
      visibility: 'workspace' as const,
    };

    try {
      if (editing) {
        await updateProduct(editing.productId, payload);
        onNotify('อัปเดตข้อมูลอะไหล่เรียบร้อยแล้ว', 'success');
      } else {
        await createProduct(uid, payload);
        onNotify('เพิ่มอะไหล่เข้า Product Catalog แล้ว', 'success');
      }
      resetForm();
      setShowForm(false);
      onRefresh();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'บันทึกข้อมูลอะไหล่ไม่สำเร็จ', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleImportCsv = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 2 * 1024 * 1024) {
      onNotify('ไฟล์ CSV ต้องมีขนาดไม่เกิน 2 MB', 'error');
      return;
    }
    const text = await file.text();
    const parsed = parseProductsCsv(text);
    if (parsed.length === 0) {
      onNotify('ไม่พบแถวข้อมูลสินค้าในไฟล์ CSV (ต้องมีคอลัมน์ productName และ partNumber)', 'error');
      return;
    }

    let imported = 0;
    let skipped = 0;
    for (const row of parsed.slice(0, 40)) {
      const partNo = row.partNumber || '';
      const exists = products.some(
        (p) =>
          p.partNumber.toUpperCase() === partNo.toUpperCase() &&
          p.marketplace === (row.marketplace || 'Manual Catalog')
      );
      if (exists) {
        skipped += 1;
        continue;
      }
      await createProduct(uid, {
        productName: row.productName || 'Imported Part',
        brand: row.brand || '',
        partNumber: partNo,
        oemNumber: row.oemNumber || '',
        modelNumber: row.modelNumber || '',
        category: 'Electrical',
        specifications: row.specifications || '',
        compatibleModels: row.compatibleModels || [],
        compatibilityStatus: row.compatibilityStatus || 'NOT VERIFIED',
        productImage: '',
        marketplace: row.marketplace || 'Manual Catalog',
        marketplaceProductId: '',
        sellerName: row.sellerName || '',
        price: row.price || 0,
        currency: row.currency || 'THB',
        stockStatus: 'Unknown',
        rating: row.rating || 0,
        reviewCount: row.reviewCount || 0,
        productUrl: row.productUrl || '',
        affiliateUrl: '',
        sourceType: 'CSV_IMPORT',
        sourceReference: file.name,
        verifiedAt: new Date().toISOString(),
        isActive: true,
        visibility: 'workspace',
      });
      imported += 1;
    }
    onRefresh();
    onNotify(`นำเข้า CSV สำเร็จ ${imported} รายการ (ข้ามรายการซ้ำ ${skipped} รายการ)`, 'success');
    e.target.value = '';
  };

  const handleDownloadCsvTemplate = () => {
    const csv = [
      'productName,brand,partNumber,oemNumber,modelNumber,specifications,compatibleModels,compatibilityStatus,marketplace,sellerName,price,currency,rating,reviewCount,productUrl',
      '"Magnetic Contactor 25A 220V Coil","Schneider Electric","LC1D25M7","LC1D25M7","TeSys D","AC-3 25A 440V 3P Coil 220VAC 50/60Hz","LC1D25;TeSys D 25A","EXACT MATCH","Shopee Thailand","Official Store Name",1450,THB,4.9,120,"https://shopee.co.th/"',
    ].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'spare_parts_catalog_template.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    try {
      await deleteProduct(deleteTarget.productId, deleteTarget.partNumber);
      onNotify('ลบรายการอะไหล่ออกจาก Catalog แล้ว', 'success');
      setDeleteTarget(null);
      onRefresh();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'ลบไม่สำเร็จ', 'error');
    }
  };

  const hasActiveMatcherQuery = Boolean(
    queryPart.trim() || queryOem.trim() || queryModel.trim() || queryBrand.trim() || querySpecs.trim()
  );

  // Evaluate technical compatibility dynamically when user enters target part criteria
  const evaluatedItems = products
    .filter((p) => (categoryFilter === 'ALL' ? true : p.category === categoryFilter))
    .map((item) => {
      if (!hasActiveMatcherQuery) {
        return {
          item,
          evalResult: {
            status: item.compatibilityStatus,
            score: 0,
            reasons: ['แสดงสถานะความเข้ากันได้ที่บันทึกไว้ใน Catalog'],
          },
        };
      }
      const evalResult = evaluatePartCompatibility(item, {
        partNumber: queryPart,
        oemNumber: queryOem,
        modelNumber: queryModel,
        brand: queryBrand,
        requiredSpecs: querySpecs,
      });
      return {
        item: { ...item, compatibilityStatus: evalResult.status },
        evalResult,
      };
    });

  const rankedItems = rankMarketplaceProducts(evaluatedItems.map((e) => e.item)).map((ranked) => ({
    item: ranked,
    evalResult: evaluatedItems.find((e) => e.item.productId === ranked.productId)!.evalResult,
  }));

  const totalPages = Math.max(1, Math.ceil(rankedItems.length / pageSize));
  const pagedItems = rankedItems.slice((page - 1) * pageSize, page * pageSize);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-slate-900">Spare Parts Finder & Product Catalog</h1>
          <p className="text-sm text-slate-600 mt-0.5">
            ค้นหาและตรวจความเข้ากันได้จาก Part Number, OEM, Model และสเปกทางเทคนิค — แยก EXACT MATCH ออกจากรุ่นเทียบแทนอย่างชัดเจน
          </p>
        </div>
        {isAdmin && (
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleDownloadCsvTemplate}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium border border-slate-300 text-slate-700 bg-white rounded-lg hover:bg-slate-50 whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              ตัวอย่าง CSV
            </button>
            <label className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium border border-slate-300 text-slate-700 bg-white rounded-lg hover:bg-slate-50 cursor-pointer whitespace-nowrap">
              <Upload className="w-3.5 h-3.5" />
              นำเข้า CSV
              <input type="file" accept=".csv" onChange={handleImportCsv} className="hidden" />
            </label>
            <button
              type="button"
              onClick={() => {
                resetForm();
                setShowForm(true);
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-slate-900 hover:bg-slate-800 text-white rounded-lg whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              เพิ่มอะไหล่ใหม่
            </button>
          </div>
        )}
      </div>

      {/* Technical Compatibility Matcher Panel */}
      <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
            <Search className="w-4 h-4 text-slate-600" />
            ตรวจสอบความเข้ากันได้ของอะไหล่ (Technical Compatibility Matcher)
          </h2>
          {hasActiveMatcherQuery && (
            <button
              type="button"
              onClick={() => {
                setQueryPart('');
                setQueryOem('');
                setQueryModel('');
                setQueryBrand('');
                setQuerySpecs('');
              }}
              className="text-xs text-sky-700 hover:underline"
            >
              ล้างเงื่อนไขตรวจสอบ
            </button>
          )}
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3">
          <input
            type="text"
            value={queryPart}
            onChange={(e) => {
              setQueryPart(e.target.value);
              setPage(1);
            }}
            placeholder="Part Number เป้าหมาย"
            className="px-3 py-2 text-xs font-mono border border-slate-300 rounded-lg"
          />
          <input
            type="text"
            value={queryOem}
            onChange={(e) => {
              setQueryOem(e.target.value);
              setPage(1);
            }}
            placeholder="OEM Number"
            className="px-3 py-2 text-xs font-mono border border-slate-300 rounded-lg"
          />
          <input
            type="text"
            value={queryModel}
            onChange={(e) => {
              setQueryModel(e.target.value);
              setPage(1);
            }}
            placeholder="รุ่นอุปกรณ์ (Model)"
            className="px-3 py-2 text-xs border border-slate-300 rounded-lg"
          />
          <input
            type="text"
            value={queryBrand}
            onChange={(e) => {
              setQueryBrand(e.target.value);
              setPage(1);
            }}
            placeholder="ยี่ห้อ (Brand)"
            className="px-3 py-2 text-xs border border-slate-300 rounded-lg"
          />
          <input
            type="text"
            value={querySpecs}
            onChange={(e) => {
              setQuerySpecs(e.target.value);
              setPage(1);
            }}
            placeholder="สเปกที่ต้องการ เช่น 220V 25A"
            className="px-3 py-2 text-xs border border-slate-300 rounded-lg"
          />
          <select
            value={categoryFilter}
            onChange={(e) => {
              setCategoryFilter(e.target.value);
              setPage(1);
            }}
            className="px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
          >
            <option value="ALL">ทุกหมวดหมู่อะไหล่</option>
            {CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </div>

        {hasActiveMatcherQuery && (() => {
          const fallbackQuery = [queryBrand.trim(), queryPart.trim() || queryOem.trim(), queryModel.trim()]
            .filter(Boolean)
            .join(' ') || querySpecs.trim();
          const encoded = encodeURIComponent(fallbackQuery);
          return (
            <div className="pt-3 border-t border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 text-xs">
              <span className="text-slate-600">
                ค้นหาอะไหล่สำรองภายนอกทันทีสำหรับ <span className="font-mono font-semibold text-slate-900">&ldquo;{fallbackQuery}&rdquo;</span> (ใช้งานได้แม้ยังไม่มี Affiliate API):
              </span>
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <a
                  href={`https://shopee.co.th/search?keyword=${encoded}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 font-medium border border-slate-300 text-slate-800 bg-white hover:bg-slate-50 rounded-md whitespace-nowrap"
                >
                  Shopee Thailand
                  <ExternalLink className="w-3 h-3" />
                </a>
                <a
                  href={`https://www.lazada.co.th/catalog/?q=${encoded}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 font-medium border border-slate-300 text-slate-800 bg-white hover:bg-slate-50 rounded-md whitespace-nowrap"
                >
                  Lazada Thailand
                  <ExternalLink className="w-3 h-3" />
                </a>
              </div>
            </div>
          );
        })()}
      </section>

      {/* Manual Product Add / Edit Form (Admin only) */}
      {isAdmin && showForm && (
        <form onSubmit={handleSave} className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <div className="flex items-center justify-between pb-3 border-b border-slate-100">
            <h2 className="text-base font-semibold text-slate-900">
              {editing ? 'แก้ไขข้อมูลอะไหล่' : 'เพิ่มรายการอะไหล่เข้า Product Catalog (ข้อมูลจริงเท่านั้น)'}
            </h2>
            <button
              type="button"
              onClick={() => {
                setShowForm(false);
                resetForm();
              }}
              className="p-1.5 text-slate-500 hover:text-slate-900"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="md:col-span-2">
              <label className="block text-xs font-medium text-slate-700 mb-1">ชื่ออะไหล่ / สินค้า *</label>
              <input
                type="text"
                required
                value={productName}
                onChange={(e) => setProductName(e.target.value)}
                placeholder="เช่น Magnetic Contactor 3P 25A Coil 220VAC"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">หมวดหมู่</label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value as SparePartCategory)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                {CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Part Number *</label>
              <input
                type="text"
                required
                value={partNumber}
                onChange={(e) => setPartNumber(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">OEM Number</label>
              <input
                type="text"
                value={oemNumber}
                onChange={(e) => setOemNumber(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Model Number</label>
              <input
                type="text"
                value={modelNumber}
                onChange={(e) => setModelNumber(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Brand / ผู้ผลิต</label>
              <input
                type="text"
                value={brand}
                onChange={(e) => setBrand(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">สเปกทางเทคนิค (Specifications)</label>
              <textarea
                rows={2}
                value={specifications}
                onChange={(e) => setSpecifications(e.target.value)}
                placeholder="แรงดัน กระแส พิกัดอุณหภูมิ ขนาดเกลียว มาตรฐานอ้างอิง"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                รุ่นอุปกรณ์ที่รองรับ (คั่นด้วยลูกน้ำ)
              </label>
              <textarea
                rows={2}
                value={compatibleModelsText}
                onChange={(e) => setCompatibleModelsText(e.target.value)}
                placeholder="เช่น Grundfos CR32, TeSys D 25A"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">ระดับความเข้ากันได้</label>
              <select
                value={compatibilityStatus}
                onChange={(e) => setCompatibilityStatus(e.target.value as CompatibilityStatus)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                {COMPAT_STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">แหล่งจำหน่าย</label>
              <select
                value={marketplace}
                onChange={(e) => setMarketplace(e.target.value as MarketplaceName)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                <option value="Manual Catalog">Manual Catalog</option>
                <option value="Shopee Thailand">Shopee Thailand</option>
                <option value="Lazada Thailand">Lazada Thailand</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">ชื่อร้านค้า (Seller)</label>
              <input
                type="text"
                value={sellerName}
                onChange={(e) => setSellerName(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">ราคาจริงที่ตรวจสอบ (THB)</label>
              <input
                type="number"
                min={0}
                step="0.01"
                value={price}
                onChange={(e) => setPrice(e.target.value)}
                placeholder="0 = ยังไม่ระบุราคา"
                className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">สถานะสต็อก</label>
              <select
                value={stockStatus}
                onChange={(e) => setStockStatus(e.target.value as StockStatus)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                <option value="Active">Active (มีสินค้ายืนยัน)</option>
                <option value="Unknown">Unknown (ยังไม่ยืนยัน)</option>
                <option value="Inactive">Inactive (หมด/เลิกจำหน่าย)</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
            <div className="md:col-span-2">
              <label className="block text-xs font-medium text-slate-700 mb-1">ลิงก์สินค้าจริง (Product URL)</label>
              <input
                type="url"
                value={productUrl}
                onChange={(e) => setProductUrl(e.target.value)}
                placeholder="https://shopee.co.th/... หรือ https://www.lazada.co.th/..."
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">คะแนนร้าน (0-5)</label>
              <input
                type="number"
                min={0}
                max={5}
                step="0.1"
                value={rating}
                onChange={(e) => setRating(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">จำนวนรีวิว</label>
              <input
                type="number"
                min={0}
                value={reviewCount}
                onChange={(e) => setReviewCount(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">เอกสารหรือแหล่งอ้างอิงที่ยืนยันข้อมูล (Source Reference)</label>
            <input
              type="text"
              value={sourceReference}
              onChange={(e) => setSourceReference(e.target.value)}
              placeholder="เช่น Datasheet หน้า 4 หรือใบเสนอราคาผู้จำหน่าย"
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>

          <div className="flex justify-end gap-3">
            <button
              type="button"
              onClick={() => {
                setShowForm(false);
                resetForm();
              }}
              className="px-4 py-2 text-sm font-medium border border-slate-300 text-slate-700 rounded-lg"
            >
              ยกเลิก
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 text-sm font-medium bg-slate-900 hover:bg-slate-800 text-white rounded-lg disabled:opacity-50"
            >
              {saving ? 'กำลังบันทึก...' : editing ? 'บันทึกการแก้ไข' : 'บันทึกเข้า Catalog'}
            </button>
          </div>
        </form>
      )}

      {/* Catalog List */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        {loading ? (
          <div className="p-8 text-center text-sm text-slate-500">กำลังโหลดข้อมูลอะไหล่...</div>
        ) : pagedItems.length === 0 ? (
          <div className="p-12 text-center">
            <p className="text-sm font-medium text-slate-900">ยังไม่มีรายการอะไหล่ใน Product Catalog</p>
            <p className="mt-1 text-xs text-slate-500">
              เพิ่มรายการอะไหล่จริงด้วยตนเอง หรือนำเข้าไฟล์ CSV เพื่อตรวจสอบความเข้ากันได้และเปรียบเทียบราคาจากร้านค้า
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                <tr>
                  <th className="py-3 px-4 font-semibold">อะไหล่ / Part No.</th>
                  <th className="py-3 px-4 font-semibold">ความเข้ากันได้</th>
                  <th className="py-3 px-4 font-semibold">สเปก & รุ่นรองรับ</th>
                  <th className="py-3 px-4 font-semibold">แหล่งจำหน่าย</th>
                  <th className="py-3 px-4 font-semibold text-right">ราคา (THB)</th>
                  <th className="py-3 px-4 font-semibold text-right">จัดการ</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {pagedItems.map(({ item, evalResult }) => {
                  const statusTone =
                    item.compatibilityStatus === 'EXACT MATCH'
                      ? 'text-emerald-800 font-semibold'
                      : item.compatibilityStatus === 'COMPATIBLE'
                        ? 'text-sky-800 font-semibold'
                        : item.compatibilityStatus === 'POSSIBLE ALTERNATIVE'
                          ? 'text-amber-800 font-medium'
                          : 'text-slate-600';
                  return (
                    <tr key={item.productId} className="hover:bg-slate-50/70 align-top">
                      <td className="py-3.5 px-4">
                        <p className="text-sm font-medium text-slate-900">{item.productName}</p>
                        <p className="mt-0.5 text-xs font-mono text-slate-600">
                          PN: {item.partNumber}
                          {item.oemNumber ? ` · OEM: ${item.oemNumber}` : ''}
                          {item.brand ? ` · ${item.brand}` : ''}
                        </p>
                      </td>
                      <td className="py-3.5 px-4">
                        <p className={`font-mono text-xs ${statusTone}`}>{item.compatibilityStatus}</p>
                        <p className="mt-1 text-[11px] text-slate-500 max-w-[220px] leading-relaxed">
                          {evalResult.reasons[0]}
                        </p>
                      </td>
                      <td className="py-3.5 px-4 max-w-[260px]">
                        <p className="text-slate-700 leading-relaxed">{item.specifications || '-'}</p>
                        {item.compatibleModels.length > 0 && (
                          <p className="mt-1 text-[11px] text-slate-500">
                            รองรับ: {item.compatibleModels.join(', ')}
                          </p>
                        )}
                      </td>
                      <td className="py-3.5 px-4">
                        <p className="font-medium text-slate-800">{item.marketplace}</p>
                        <p className="text-[11px] text-slate-500">
                          {item.sellerName || 'ไม่ระบุร้าน'} · {item.stockStatus}
                        </p>
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono tabular-nums text-slate-900">
                        {item.price > 0 ? item.price.toLocaleString('th-TH') : 'ยังไม่ระบุ'}
                      </td>
                      <td className="py-3.5 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          {item.productUrl && (
                            <a
                              href={item.productUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="p-1.5 text-sky-700 hover:bg-sky-50 rounded-md"
                              title="เปิดลิงก์สินค้า"
                            >
                              <ExternalLink className="w-3.5 h-3.5" />
                            </a>
                          )}
                          {isAdmin && (
                            <>
                              <button
                                type="button"
                                onClick={() => openEdit(item)}
                                className="p-1.5 text-slate-600 hover:bg-slate-100 rounded-md"
                                title="แก้ไข"
                              >
                                <Edit3 className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => setDeleteTarget(item)}
                                className="p-1.5 text-red-700 hover:bg-red-50 rounded-md"
                                title="ลบ"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {totalPages > 1 && (
          <div className="px-4 py-3 border-t border-slate-200 flex items-center justify-between text-xs text-slate-600">
            <span className="font-mono tabular-nums">
              หน้า {page} / {totalPages} (ทั้งหมด {rankedItems.length} รายการ)
            </span>
            <div className="flex gap-2">
              <button
                type="button"
                disabled={page <= 1}
                onClick={() => setPage((p) => p - 1)}
                className="px-3 py-1 border border-slate-300 rounded-md disabled:opacity-40"
              >
                ก่อนหน้า
              </button>
              <button
                type="button"
                disabled={page >= totalPages}
                onClick={() => setPage((p) => p + 1)}
                className="px-3 py-1 border border-slate-300 rounded-md disabled:opacity-40"
              >
                ถัดไป
              </button>
            </div>
          </div>
        )}
      </div>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="ยืนยันการลบรายการอะไหล่"
        description={`ต้องการลบ "${deleteTarget?.productName}" (${deleteTarget?.partNumber}) ออกจาก Product Catalog หรือไม่?`}
        confirmLabel="ลบรายการ"
        destructive
        onConfirm={handleConfirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
