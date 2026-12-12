import React, { useMemo, useRef, useState } from 'react';
import {
  AlertOctagon,
  AlertTriangle,
  ArrowDownToLine,
  ArrowUpFromLine,
  Ban,
  Bell,
  CheckCircle2,
  ClipboardCheck,
  Edit3,
  Minus,
  Package,
  Plus,
  RotateCcw,
  Search,
  ShieldCheck,
  SlidersHorizontal,
  Trash2,
  Wrench,
  X,
} from 'lucide-react';
import { useScrollCollapse } from '../hooks/useScrollCollapse';
import type {
  AssetRecord,
  Employee,
  PurchaseRequest,
  PurchaseRequestStatus,
  RepairTicket,
  StockMovementType,
  StockProduct,
  StockRefType,
  StockStatus,
  StockTransaction,
  WarehouseLocation,
  WarehouseType,
} from '../types';
import {
  auditStockLedger,
  computeStockStatus,
  generateNextPONumber,
  validateStockProductInput,
  validateStockTransaction,
} from '../utils/repairLogic';
import { ConfirmDialog } from './ConfirmDialog';
import { ToolRequisitionModal } from './ToolRequisitionModal';
import { WarehouseProcurementPanel } from './WarehouseProcurementPanel';

export interface StockTransactionSubmitPayload {
  type: StockMovementType;
  adjustDirection?: 'ADD' | 'SUB';
  sku: string;
  qty: number;
  user: string;
  refType: StockRefType;
  ref: string;
  note?: string;
  clientRequestId: string;
}

interface StockCenterViewProps {
  products: StockProduct[];
  transactions: StockTransaction[];
  repairs?: RepairTicket[];
  employees?: Employee[];
  assets?: AssetRecord[];
  authToken?: string;
  activeUserId?: string;
  activeUserName?: string;
  activeUserRole?: string;
  isAdmin?: boolean;
  canViewFinancials?: boolean;
  onSaveProduct: (
    product: StockProduct,
    originalSku?: string,
    adjustReason?: string,
    idempotencyKey?: string
  ) => Promise<{ mode?: 'BACKEND' | 'LOCAL_FALLBACK'; deduplicated?: boolean } | void>;
  onDeleteProduct: (sku: string) => Promise<void>;
  onSubmitTransaction: (tx: StockTransactionSubmitPayload) => Promise<{
    duplicatePrevented?: boolean;
    alertSuppressed?: boolean;
  } | void>;
  onNotify?: (message: string, type?: 'success' | 'error') => void;
  onVoidTransaction?: (txId: string, reason: string) => Promise<void>;
  onEditTransaction?: (
    txId: string,
    patch: { ref?: string; refType?: StockRefType; note?: string; editReason: string }
  ) => Promise<void>;
  onSendStockDigest?: () => Promise<{ outCount: number; lowCount: number }>;
  warehouses?: WarehouseLocation[];
  purchaseRequests?: PurchaseRequest[];
  canApprovePR?: boolean;
  onCreateWarehouse?: (payload: {
    code: string;
    name: string;
    type: WarehouseType;
    assignedTechnician?: string;
    address?: string;
  }) => Promise<void>;
  onDeleteWarehouse?: (id: string) => Promise<void>;
  onTransferStock?: (payload: {
    sku: string;
    fromWarehouseId: string;
    toWarehouseId: string;
    qty: number;
    note?: string;
  }) => Promise<void>;
  onAutoCreatePr?: (warehouseId: string) => Promise<void>;
  onUpdatePrStatus?: (
    id: string,
    payload: { status: PurchaseRequestStatus; supplierName?: string; note?: string }
  ) => Promise<void>;
}

const STOCK_CATEGORIES = [
  'ระบบไฟฟ้า',
  'เครื่องปรับอากาศ',
  'อาคารทั่วไป',
  'เครื่องมือกล / ปั๊มน้ำ',
  'กล้องวงจรปิด / ไอที',
  'ทั่วไป',
];

const STOCK_UNITS = ['ชิ้น', 'อัน', 'ชุด', 'เส้น', 'ม้วน', 'กล่อง', 'หลอด', 'ตัว', 'ถัง', 'เมตร'];

function makeClientRequestId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `REQ-${crypto.randomUUID().slice(0, 12).toUpperCase()}`;
  }
  return `REQ-${Date.now().toString(36).toUpperCase()}-${Math.random().toString(36).slice(2, 7).toUpperCase()}`;
}

export const StockCenterView: React.FC<StockCenterViewProps> = ({
  products,
  transactions,
  repairs = [],
  employees = [],
  assets = [],
  authToken = '',
  activeUserId,
  activeUserName,
  activeUserRole,
  isAdmin = false,
  canViewFinancials = false,
  onSaveProduct,
  onDeleteProduct,
  onSubmitTransaction,
  onNotify,
  onVoidTransaction,
  onEditTransaction,
  onSendStockDigest,
  warehouses = [],
  purchaseRequests = [],
  canApprovePR = false,
  onCreateWarehouse,
  onDeleteWarehouse,
  onTransferStock,
  onAutoCreatePr,
  onUpdatePrStatus,
}) => {
  const [stockTab, setStockTab] = useState<'inventory' | 'warehouse_pr'>('inventory');
  // Movement form state
  const [type, setType] = useState<StockMovementType>('OUT');
  const [adjustDirection, setAdjustDirection] = useState<'ADD' | 'SUB'>('ADD');
  const [sku, setSku] = useState('');
  const [qty, setQty] = useState(1);
  const [user, setUser] = useState(activeUserName || '');
  const [refType, setRefType] = useState<StockRefType>('JOB');
  const [ref, setRef] = useState('');
  const [note, setNote] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const submittingRef = useRef(false);
  const pendingReqIdRef = useRef<string | null>(null);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const showFinancials = isAdmin || canViewFinancials;
  // Inventory filters & Admin CRUD state
  const [searchKeyword, setSearchKeyword] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('ALL');
  const [branchFilter, setBranchFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState<'ALL' | StockStatus>('ALL');
  const [productFormOpen, setProductFormOpen] = useState(false);
  const [editingOriginalSku, setEditingOriginalSku] = useState<string | null>(null);
  const [editingOriginalQty, setEditingOriginalQty] = useState<number | null>(null);
  const [prodSku, setProdSku] = useState('');
  const [prodName, setProdName] = useState('');
  const [prodCategory, setProdCategory] = useState('ระบบไฟฟ้า');
  const [prodUnit, setProdUnit] = useState('ชิ้น');
  const [prodBranch, setProdBranch] = useState('สาขาหลัก');
  const [prodCost, setProdCost] = useState('0');
  const [prodPrice, setProdPrice] = useState('0');
  const [prodQty, setProdQty] = useState('0');
  const [prodMin, setProdMin] = useState('5');
  const [prodReorderQty, setProdReorderQty] = useState('10');
  const [prodLocationNote, setProdLocationNote] = useState('');
  const [prodAdjustReason, setProdAdjustReason] = useState('');
  const [prodError, setProdError] = useState('');
  const [prodSaving, setProdSaving] = useState(false);
  const prodSavingRef = useRef(false);
  const pendingProdReqIdRef = useRef<string | null>(null);
  const [toolRequisitionOpen, setToolRequisitionOpen] = useState(false);

  // Ledger filters & Admin VOID / Edit Metadata modals
  const [txKeyword, setTxKeyword] = useState('');
  const [txTypeFilter, setTxTypeFilter] = useState<'ALL' | StockMovementType>('ALL');
  const [txStatusFilter, setTxStatusFilter] = useState<'ALL' | 'ACTIVE' | 'VOID'>('ALL');
  const [voidTarget, setVoidTarget] = useState<StockTransaction | null>(null);
  const [voidReason, setVoidReason] = useState('');
  const [voidBusy, setVoidBusy] = useState(false);
  const [voidError, setVoidError] = useState('');

  const [editTxTarget, setEditTxTarget] = useState<StockTransaction | null>(null);
  const [editTxRefType, setEditTxRefType] = useState<StockRefType>('JOB');
  const [editTxRef, setEditTxRef] = useState('');
  const [editTxNote, setEditTxNote] = useState('');
  const [editTxReason, setEditTxReason] = useState('');
  const [editTxBusy, setEditTxBusy] = useState(false);
  const [editTxError, setEditTxError] = useState('');

  const [deleteTarget, setDeleteTarget] = useState<StockProduct | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [digestBusy, setDigestBusy] = useState(false);
  const [quickDeductingSku, setQuickDeductingSku] = useState<string | null>(null);
  const [movementFormOpen, setMovementFormOpen] = useState(false);
  const isSummaryCollapsed = useScrollCollapse(72, 20);

  const suggestedPO = useMemo(() => generateNextPONumber(transactions), [transactions]);

  const activeRepairs = useMemo(
    () => repairs.filter((r) => r.status !== 'ดำเนินการเสร็จสิ้น').slice(0, 40),
    [repairs]
  );

  const stats = useMemo(() => {
    let totalUnits = 0;
    let totalValue = 0;
    let outCount = 0;
    let lowCount = 0;
    let normalCount = 0;
    const categories = new Set<string>();
    for (const p of products) {
      const safeQty = Number(p.qty) || 0;
      const safeCost = Number(p.cost) || 0;
      const safeMin = Number(p.min) || 0;
      totalUnits += safeQty;
      totalValue += safeQty * safeCost;
      const st = p.stockStatus || computeStockStatus(safeQty, safeMin);
      if (st === 'OUT_OF_STOCK') outCount++;
      else if (st === 'LOW_STOCK') lowCount++;
      else normalCount++;
      if (p.category) categories.add(p.category);
    }
    let totalIn = 0;
    let totalOut = 0;
    for (const tx of transactions) {
      if (tx.status === 'VOID') continue;
      if (tx.type === 'IN' || tx.type === 'RETURN') totalIn += Number(tx.qty) || 0;
      else if (tx.type === 'OUT') totalOut += Number(tx.qty) || 0;
    }
    return {
      skuCount: products.length,
      totalUnits,
      totalValue,
      outCount,
      lowCount,
      normalCount,
      totalIn,
      totalOut,
      categories: Array.from(categories),
    };
  }, [products, transactions]);

  const auditIssues = useMemo(
    () => auditStockLedger(products, transactions),
    [products, transactions]
  );

  const branchOptions = useMemo(() => {
    const set = new Set<string>();
    for (const p of products) if (p.branch && p.branch.trim()) set.add(p.branch.trim());
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'th'));
  }, [products]);

  const filteredProducts = useMemo(() => {
    const kw = searchKeyword.trim().toLowerCase();
    return products.filter((p) => {
      if (categoryFilter !== 'ALL' && p.category !== categoryFilter) return false;
      if (branchFilter !== 'ALL' && (p.branch || '').trim() !== branchFilter) return false;
      const st = p.stockStatus || computeStockStatus(p.qty, p.min);
      if (statusFilter !== 'ALL' && st !== statusFilter) return false;
      if (!kw) return true;
      return `${p.sku} ${p.name} ${p.category} ${p.branch} ${p.unit || ''} ${p.locationNote || ''}`
        .toLowerCase()
        .includes(kw);
    });
  }, [products, searchKeyword, categoryFilter, branchFilter, statusFilter]);

  const filteredTransactions = useMemo(() => {
    const kw = txKeyword.trim().toLowerCase();
    return transactions.filter((tx) => {
      if (txTypeFilter !== 'ALL' && tx.type !== txTypeFilter) return false;
      const st = tx.status || 'ACTIVE';
      if (txStatusFilter !== 'ALL' && st !== txStatusFilter) return false;
      if (!kw) return true;
      return [
        tx.id,
        tx.timestamp,
        tx.sku,
        tx.productName,
        tx.user,
        tx.ref,
        tx.refType || '',
        tx.note || '',
        tx.voidReason || '',
      ]
        .join(' ')
        .toLowerCase()
        .includes(kw);
    });
  }, [transactions, txKeyword, txTypeFilter, txStatusFilter]);

  const selectedProduct = useMemo(
    () => products.find((p) => p.sku === sku),
    [products, sku]
  );

  const txPreview = useMemo(() => {
    if (!selectedProduct || !qty || qty < 1) return null;
    const isDeduct = type === 'OUT' || (type === 'ADJUST' && adjustDirection === 'SUB');
    const signed = isDeduct ? -qty : qty;
    const after = selectedProduct.qty + signed;
    const afterStatus = after >= 0 ? computeStockStatus(after, selectedProduct.min) : 'OUT_OF_STOCK';
    return {
      before: selectedProduct.qty,
      signed,
      after,
      unit: selectedProduct.unit || 'ชิ้น',
      overdraft: after < 0,
      afterStatus,
    };
  }, [selectedProduct, type, adjustDirection, qty]);

  const quickFillMovement = (p: StockProduct, nextType: 'OUT' | 'IN' | 'RETURN') => {
    setType(nextType);
    setSku(p.sku);
    setQty(1);
    setRefType(nextType === 'IN' ? 'PO' : 'JOB');
    setError('');
    setSuccess('');
    setMovementFormOpen(true);
    if (typeof window !== 'undefined') {
      window.setTimeout(() => {
        const formEl = document.getElementById('stock-movement-form');
        formEl?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }, 60);
    }
  };

  const handleQuickDeductOne = async (p: StockProduct) => {
    if (quickDeductingSku || submittingRef.current) return;
    if (p.qty <= 0) {
      setError(`อะไหล่ ${p.sku} (${p.name}) หมดสต็อกแล้ว ไม่สามารถเบิกเพิ่มได้`);
      return;
    }
    setError('');
    setSuccess('');
    setQuickDeductingSku(p.sku);
    submittingRef.current = true;
    try {
      const unitLabel = p.unit || 'ชิ้น';
      const res = await onSubmitTransaction({
        type: 'OUT',
        sku: p.sku,
        qty: 1,
        user: user.trim() || activeUserName || 'ช่างคลัง',
        refType: 'MANUAL',
        ref: 'QUICK-OUT',
        note: 'เบิกใช้งานด่วน (-1)',
        clientRequestId: makeClientRequestId(),
      });
      if (res && res.duplicatePrevented) {
        setSuccess('ระบบป้องกันการกดเบิกซ้ำเรียบร้อยแล้ว');
      } else {
        setSuccess(
          `เบิกด่วน (-1 ${unitLabel}) ${p.sku} · ${p.name} บันทึกลง Stock_Transactions แล้ว (เหลือ ${Math.max(0, p.qty - 1)} ${unitLabel})`
        );
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'เบิกอะไหล่ไม่สำเร็จ กรุณาลองใหม่อีกครั้ง');
    } finally {
      setQuickDeductingSku(null);
      submittingRef.current = false;
    }
  };

  const openCreateProduct = () => {
    if (!isAdmin) {
      setError('เฉพาะผู้ดูแลระบบ (Admin) เท่านั้นที่สามารถเพิ่มรายการอะไหล่ใหม่เข้าคลังได้');
      return;
    }
    setEditingOriginalSku(null);
    setEditingOriginalQty(null);
    setProdSku('');
    setProdName('');
    setProdCategory('ระบบไฟฟ้า');
    setProdUnit('ชิ้น');
    setProdBranch('สาขาหลัก');
    setProdCost('0');
    setProdPrice('0');
    setProdQty('10');
    setProdMin('3');
    setProdReorderQty('10');
    setProdLocationNote('');
    setProdAdjustReason('');
    setProdError('');
    setError('');
    setSuccess('');
    pendingProdReqIdRef.current = null;
    setProductFormOpen(true);
    if (typeof window !== 'undefined') {
      window.setTimeout(() => {
        const formEl = document.getElementById('stock-product-form');
        formEl?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }, 60);
    }
  };

  const openEditProduct = (p: StockProduct) => {
    if (!isAdmin) {
      setError('เฉพาะผู้ดูแลระบบ (Admin) เท่านั้นที่สามารถแก้ไขข้อมูลอะไหล่ได้');
      return;
    }
    setEditingOriginalSku(p.sku);
    setEditingOriginalQty(Number(p.qty) || 0);
    setProdSku(p.sku);
    setProdName(p.name);
    setProdCategory(p.category || 'ทั่วไป');
    setProdUnit(p.unit || 'ชิ้น');
    setProdBranch(p.branch || 'สาขาหลัก');
    setProdCost(String(Number(p.cost) || 0));
    setProdPrice(String(Number(p.price) || 0));
    setProdQty(String(Number(p.qty) || 0));
    setProdMin(String(Number(p.min) || 0));
    setProdReorderQty(String(p.reorderQty ?? Math.max((Number(p.min) || 0) * 2, 5)));
    setProdLocationNote(p.locationNote || '');
    setProdAdjustReason('');
    setProdError('');
    pendingProdReqIdRef.current = null;
    setProductFormOpen(true);
    if (typeof window !== 'undefined') {
      window.setTimeout(() => {
        const formEl = document.getElementById('stock-product-form');
        formEl?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }, 60);
    }
  };

  const qtyChangedInProductForm =
    editingOriginalSku !== null &&
    editingOriginalQty !== null &&
    Number(prodQty) !== editingOriginalQty;

  const handleSaveProductForm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (prodSavingRef.current || prodSaving) return;
    if (!isAdmin) {
      setProdError('เฉพาะผู้ดูแลระบบ (Admin) เท่านั้นที่สามารถเพิ่มหรือแก้ไขข้อมูลอะไหล่ได้');
      return;
    }
    setProdError('');
    setError('');
    setSuccess('');

    const trimmedSku = prodSku.trim();
    const trimmedName = prodName.trim();
    const trimmedCategory = prodCategory.trim();
    const parsedCost = prodCost.trim() === '' ? 0 : Number(prodCost);
    const parsedPrice = prodPrice.trim() === '' ? 0 : Number(prodPrice);
    const parsedQty = prodQty.trim() === '' ? NaN : Number(prodQty);
    const parsedMin = prodMin.trim() === '' ? NaN : Number(prodMin);
    const parsedReorder =
      prodReorderQty.trim() === ''
        ? Math.max((Number.isInteger(parsedMin) ? parsedMin : 0) * 2, 5)
        : Number(prodReorderQty);

    const candidate: StockProduct = {
      sku: trimmedSku,
      name: trimmedName,
      category: trimmedCategory,
      unit: prodUnit.trim() || 'ชิ้น',
      branch: prodBranch.trim() || 'สาขาหลัก',
      cost: parsedCost,
      price: parsedPrice,
      qty: parsedQty,
      min: parsedMin,
      reorderQty: parsedReorder,
      locationNote: prodLocationNote.trim() || undefined,
    };

    const check = validateStockProductInput(candidate);
    if (!check.valid) {
      setProdError(check.error || 'กรุณากรอกข้อมูลสินค้าให้ครบถ้วน');
      return;
    }
    if (!Number.isInteger(parsedReorder) || parsedReorder < 0) {
      setProdError('จำนวนสั่งซื้อแนะนำต้องเป็นจำนวนเต็มตั้งแต่ 0 ขึ้นไป');
      return;
    }

    const origSkuLower = (editingOriginalSku || '').trim().toLowerCase();
    const dupSku = products.find((item) => {
      const existingSku = String(item.sku || '').trim().toLowerCase();
      if (!existingSku) return false;
      if (origSkuLower && existingSku === origSkuLower) return false;
      return existingSku === trimmedSku.toLowerCase();
    });
    if (dupSku) {
      setProdError(
        `รหัสอะไหล่ (SKU) "${trimmedSku}" มีอยู่ในคลังแล้ว (${dupSku.name}) กรุณาใช้รหัสอื่นหรือกดแก้ไขรายการเดิม`
      );
      return;
    }

    const dupName = products.find((item) => {
      const existingSku = String(item.sku || '').trim().toLowerCase();
      const existingName = String(item.name || '').trim().toLowerCase();
      if (!existingName) return false;
      if (origSkuLower && existingSku === origSkuLower) return false;
      return existingName === trimmedName.toLowerCase();
    });
    if (dupName) {
      setProdError(
        `ชื่ออะไหล่ "${trimmedName}" มีอยู่ในคลังแล้ว (SKU: ${dupName.sku}) กรุณาตรวจสอบเพื่อป้องกันรายการซ้ำ`
      );
      return;
    }

    if (qtyChangedInProductForm && !prodAdjustReason.trim()) {
      setProdError('การแก้ยอดคงเหลือโดยตรงต้องระบุเหตุผลการปรับยอดเสมอ เพื่อสร้างประวัติ ADJUST');
      return;
    }

    prodSavingRef.current = true;
    setProdSaving(true);
    const idempotencyKey = pendingProdReqIdRef.current || makeClientRequestId();
    pendingProdReqIdRef.current = idempotencyKey;

    try {
      const res = await onSaveProduct(
        candidate,
        editingOriginalSku || undefined,
        prodAdjustReason.trim() || undefined,
        idempotencyKey
      );
      const localSuffix =
        res && res.mode === 'LOCAL_FALLBACK' ? ' (บันทึกแบบ Local Fallback + idempotency_key แล้ว)' : '';
      const msg =
        res && res.deduplicated
          ? `ป้องกันการบันทึกสินค้าซ้ำ (${candidate.sku}) เรียบร้อยแล้ว`
          : editingOriginalSku
            ? qtyChangedInProductForm
              ? `แก้ไขอะไหล่ "${candidate.name}" (${candidate.sku}) และบันทึกประวัติปรับยอด (ADJUST) แล้ว${localSuffix}`
              : `แก้ไขข้อมูลอะไหล่ "${candidate.name}" (${candidate.sku}) เรียบร้อยแล้ว${localSuffix}`
            : `เพิ่มอะไหล่ใหม่ "${candidate.name}" (${candidate.sku}) เข้าคลังเรียบร้อยแล้ว${localSuffix}`;
      setSuccess(msg);
      onNotify?.(msg, 'success');
      pendingProdReqIdRef.current = null;
      setProductFormOpen(false);
      setEditingOriginalSku(null);
      setEditingOriginalQty(null);
    } catch (err) {
      pendingProdReqIdRef.current = null;
      const msg =
        err instanceof Error && err.message.trim()
          ? err.message
          : 'บันทึกข้อมูลอะไหล่ไม่สำเร็จ กรุณาตรวจสอบข้อมูลและลองใหม่อีกครั้ง';
      setProdError(msg);
      onNotify?.(msg, 'error');
    } finally {
      prodSavingRef.current = false;
      setProdSaving(false);
    }
  };

  const handleConfirmDeleteProduct = async () => {
    if (!deleteTarget || !isAdmin) return;
    setDeleting(true);
    try {
      await onDeleteProduct(deleteTarget.sku);
      setSuccess(`ลบอะไหล่ "${deleteTarget.name}" (${deleteTarget.sku}) ออกจากคลังแล้ว`);
      setDeleteTarget(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'ลบอะไหล่ไม่สำเร็จ');
      setDeleteTarget(null);
    } finally {
      setDeleting(false);
    }
  };

  const handleSubmitMovement = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submittingRef.current) return;
    setError('');
    setSuccess('');

    if (type === 'ADJUST' && !isAdmin) {
      setError('เฉพาะผู้ดูแลระบบ (Admin) เท่านั้นที่สามารถปรับยอด (ADJUST) ได้');
      return;
    }
    if (type === 'ADJUST' && !note.trim()) {
      setError('การปรับยอด (ADJUST) จำเป็นต้องระบุเหตุผล/หมายเหตุทุกครั้ง');
      return;
    }

    const check = validateStockTransaction(selectedProduct, type, qty, {
      adjustDirection,
      note: note.trim(),
    });
    if (!check.valid) {
      setError(check.error || 'ข้อมูลรายการสต็อกไม่ถูกต้อง');
      return;
    }

    submittingRef.current = true;
    setSubmitting(true);
    const reqId = pendingReqIdRef.current || makeClientRequestId();
    pendingReqIdRef.current = reqId;

    try {
      const resolvedRef =
        ref.trim() || (refType === 'PO' ? suggestedPO : refType === 'MANUAL' ? 'MANUAL' : suggestedPO);
      const res = await onSubmitTransaction({
        type,
        adjustDirection: type === 'ADJUST' ? adjustDirection : undefined,
        sku,
        qty,
        user: user.trim() || activeUserName || 'ช่างคลัง',
        refType,
        ref: resolvedRef,
        note: note.trim() || undefined,
        clientRequestId: reqId,
      });

      const unitLabel = selectedProduct?.unit || 'ชิ้น';
      const typeThai =
        type === 'IN'
          ? 'รับเข้า (IN)'
          : type === 'OUT'
            ? 'เบิกออก (OUT)'
            : type === 'RETURN'
              ? 'คืนสต็อก (RETURN)'
              : `ปรับยอด (${adjustDirection === 'ADD' ? '+' : '-'} ADJUST)`;

      if (res && res.duplicatePrevented) {
        setSuccess('ระบบตรวจพบการกดส่งซ้ำและป้องกันไม่ให้ตัดสต็อกซ้ำเรียบร้อยแล้ว');
      } else {
        setSuccess(
          `บันทึก ${typeThai} ${selectedProduct?.name} (${qty} ${unitLabel}) · ยอดคงเหลือ ${selectedProduct?.qty} → ${check.newQty} ${unitLabel}${
            res && res.alertSuppressed ? ' (งดแจ้งเตือนซ้ำภายในวันเดียวกัน)' : ''
          }`
        );
      }
      setQty(1);
      setRef('');
      setNote('');
      pendingReqIdRef.current = null;
    } catch (err) {
      // Keep pendingReqIdRef cleared if server rejected validation (400), so user can fix and retry cleanly
      pendingReqIdRef.current = null;
      setError(err instanceof Error ? err.message : 'ทำรายการไม่สำเร็จ กรุณาลองใหม่อีกครั้ง');
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  };

  const handleConfirmVoid = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!voidTarget || !onVoidTransaction || !isAdmin) return;
    setVoidError('');
    if (!voidReason.trim()) {
      setVoidError('กรุณาระบุเหตุผลการยกเลิก (VOID) เพื่อเก็บประวัติตรวจสอบย้อนหลัง');
      return;
    }
    setVoidBusy(true);
    try {
      await onVoidTransaction(voidTarget.id, voidReason.trim());
      setSuccess(
        `ยกเลิกรายการ ${voidTarget.id} (VOID) และสร้างแถวคืนยอดอัตโนมัติเรียบร้อยแล้ว`
      );
      setVoidTarget(null);
      setVoidReason('');
    } catch (err) {
      setVoidError(err instanceof Error ? err.message : 'ยกเลิกรายการไม่สำเร็จ');
    } finally {
      setVoidBusy(false);
    }
  };

  const handleConfirmEditTx = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editTxTarget || !onEditTransaction || !isAdmin) return;
    setEditTxError('');
    if (!editTxReason.trim()) {
      setEditTxError('กรุณาระบุเหตุผลการแก้ไขประวัติทุกครั้ง');
      return;
    }
    setEditTxBusy(true);
    try {
      await onEditTransaction(editTxTarget.id, {
        refType: editTxRefType,
        ref: editTxRef.trim() || editTxTarget.ref,
        note: editTxNote.trim(),
        editReason: editTxReason.trim(),
      });
      setSuccess(`แก้ไขข้อมูลอ้างอิง/หมายเหตุของรายการ ${editTxTarget.id} เรียบร้อยแล้ว`);
      setEditTxTarget(null);
      setEditTxReason('');
    } catch (err) {
      setEditTxError(err instanceof Error ? err.message : 'แก้ไขรายการไม่สำเร็จ');
    } finally {
      setEditTxBusy(false);
    }
  };

  const handleTriggerDigest = async () => {
    if (!onSendStockDigest || !isAdmin) return;
    setDigestBusy(true);
    setError('');
    try {
      const res = await onSendStockDigest();
      setSuccess(
        `ส่งสรุปแจ้งเตือนสต็อกต่ำในแอปแล้ว (หมดสต็อก ${res.outCount} · ต่ำกว่าเกณฑ์ ${res.lowCount} รายการ)`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'ส่งสรุปแจ้งเตือนสต็อกต่ำไม่สำเร็จ');
    } finally {
      setDigestBusy(false);
    }
  };

  const renderStockStatusBadge = (p: StockProduct) => {
    const st = p.stockStatus || computeStockStatus(p.qty, p.min);
    if (st === 'OUT_OF_STOCK') {
      return (
        <span className="inline-flex items-center gap-1 text-xs font-bold text-red-700 whitespace-nowrap">
          <AlertOctagon className="h-3.5 w-3.5" />
          หมดสต็อก (0)
        </span>
      );
    }
    if (st === 'LOW_STOCK') {
      return (
        <span className="inline-flex items-center gap-1 text-xs font-bold text-amber-700 whitespace-nowrap">
          <AlertTriangle className="h-3.5 w-3.5" />
          ต่ำกว่าจุดสั่งซื้อ
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 whitespace-nowrap">
        <CheckCircle2 className="h-3.5 w-3.5" />
        ปกติ
      </span>
    );
  };

  const renderMovementTypeLabel = (tx: StockTransaction) => {
    if (tx.type === 'IN') {
      return <span className="font-bold text-emerald-700">รับเข้า (IN)</span>;
    }
    if (tx.type === 'OUT') {
      return <span className="font-bold text-amber-700">เบิกออก (OUT)</span>;
    }
    if (tx.type === 'RETURN') {
      return <span className="font-bold text-[#1565C0]">คืนสต็อก (RETURN)</span>;
    }
    return <span className="font-bold text-purple-700">ปรับยอด (ADJUST)</span>;
  };

  return (
    <div className="space-y-4">
      {/* Scroll-Collapsible Stock Summary Strip (Pricing/Valuation visible ONLY to Admin) */}
      <div
        className={`grid transition-all duration-300 ease-out ${
          isSummaryCollapsed
            ? 'grid-rows-[0fr] opacity-0 pointer-events-none'
            : 'grid-rows-[1fr] opacity-100'
        }`}
      >
        <div className="overflow-hidden">
          <section
            aria-label="สรุปคลังอะไหล่"
            className={`grid gap-2.5 pb-1 sm:gap-3 ${
              showFinancials ? 'grid-cols-2 lg:grid-cols-4' : 'grid-cols-3'
            }`}
          >
            <button
              type="button"
              onClick={() => setStatusFilter('ALL')}
              className={`rounded-2xl border bg-white p-3.5 text-left transition hover:bg-slate-50 cursor-pointer ${
                statusFilter === 'ALL' ? 'border-[#0B3D91] ring-1 ring-[#0B3D91]/20' : 'border-slate-200'
              }`}
            >
              <div className="flex items-center justify-between text-[11px] font-semibold text-slate-500">
                <span>รายการอะไหล่</span>
                <Package className="h-3.5 w-3.5 text-[#0B3D91]" />
              </div>
              <p
                className="mt-1 font-mono text-xl font-bold text-slate-900 tabular-nums sm:text-2xl"
                data-testid="stock-sku-count"
              >
                {(Number(stats.skuCount) || 0).toLocaleString('th-TH')}
              </p>
            </button>

            <button
              type="button"
              onClick={() => setStatusFilter('NORMAL')}
              className={`rounded-2xl border bg-white p-3.5 text-left transition hover:bg-slate-50 cursor-pointer ${
                statusFilter === 'NORMAL' ? 'border-[#1565C0] ring-1 ring-[#1565C0]/20' : 'border-slate-200'
              }`}
            >
              <div className="flex items-center justify-between text-[11px] font-semibold text-slate-500">
                <span>ยอดคงเหลือรวม</span>
                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
              </div>
              <p className="mt-1 font-mono text-xl font-bold text-slate-900 tabular-nums sm:text-2xl">
                {(Number(stats.totalUnits) || 0).toLocaleString('th-TH')}
              </p>
            </button>

            <button
              type="button"
              onClick={() =>
                setStatusFilter((prev) =>
                  prev === 'OUT_OF_STOCK'
                    ? 'LOW_STOCK'
                    : prev === 'LOW_STOCK'
                      ? 'ALL'
                      : stats.outCount > 0
                        ? 'OUT_OF_STOCK'
                        : 'LOW_STOCK'
                )
              }
              className={`rounded-2xl border p-3.5 text-left transition cursor-pointer ${
                statusFilter === 'OUT_OF_STOCK' || statusFilter === 'LOW_STOCK'
                  ? 'border-red-400 bg-red-50'
                  : stats.outCount + stats.lowCount > 0
                    ? 'border-red-200 bg-red-50/40 hover:bg-red-50/70'
                    : 'border-slate-200 bg-white hover:bg-slate-50'
              }`}
            >
              <div className="flex items-center justify-between text-[11px] font-semibold text-red-700">
                <span>ต่ำกว่าเกณฑ์ / หมด</span>
                <AlertTriangle className="h-3.5 w-3.5 text-red-600" />
              </div>
              <p
                className={`mt-1 font-mono text-xl font-bold tabular-nums sm:text-2xl ${
                  stats.outCount + stats.lowCount > 0 ? 'text-red-700' : 'text-slate-900'
                }`}
              >
                {(Number(stats.outCount + stats.lowCount) || 0).toLocaleString('th-TH')}
              </p>
            </button>

            {showFinancials && (
              <div className="rounded-2xl border border-slate-200 bg-white p-3.5">
                <div className="flex items-center justify-between text-[11px] font-semibold text-slate-500">
                  <span>มูลค่าคงคลัง (ทุน)</span>
                  <ShieldCheck className="h-3.5 w-3.5 text-[#0B3D91]" />
                </div>
                <p className="mt-1 font-mono text-xl font-bold text-[#0B3D91] tabular-nums sm:text-2xl">
                  ฿{(Number(stats.totalValue) || 0).toLocaleString('th-TH')}
                </p>
              </div>
            )}
          </section>
        </div>
      </div>

      {/* Mode Switcher: Master Inventory vs Multi-Warehouse & PR/PO */}
      {onCreateWarehouse && onDeleteWarehouse && onTransferStock && onAutoCreatePr && onUpdatePrStatus && (
        <div className="flex flex-wrap gap-1.5 rounded-2xl border border-slate-200 bg-white p-1.5 shadow-xs">
          <button
            type="button"
            onClick={() => setStockTab('inventory')}
            className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-bold transition cursor-pointer ${
              stockTab === 'inventory'
                ? 'bg-[#0B3D91] text-white'
                : 'text-slate-600 hover:bg-slate-50'
            }`}
          >
            <Package className="h-4 w-4" />
            สต็อกอะไหล่ & บัญชีรับ-จ่าย ({products.length})
          </button>
          <button
            type="button"
            onClick={() => setStockTab('warehouse_pr')}
            className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-bold transition cursor-pointer ${
              stockTab === 'warehouse_pr'
                ? 'bg-[#0B3D91] text-white'
                : 'text-slate-600 hover:bg-slate-50'
            }`}
          >
            <ClipboardCheck className="h-4 w-4" />
            คลังย่อย / รถช่าง & ขอซื้ออัตโนมัติ PR/PO ({purchaseRequests.length})
          </button>
        </div>
      )}

      {stockTab === 'warehouse_pr' &&
        onCreateWarehouse &&
        onDeleteWarehouse &&
        onTransferStock &&
        onAutoCreatePr &&
        onUpdatePrStatus && (
          <WarehouseProcurementPanel
            products={products}
            warehouses={warehouses}
            purchaseRequests={purchaseRequests}
            isAdmin={isAdmin}
            canApprovePR={canApprovePR}
            onCreateWarehouse={onCreateWarehouse}
            onDeleteWarehouse={onDeleteWarehouse}
            onTransferStock={onTransferStock}
            onAutoCreatePr={onAutoCreatePr}
            onUpdatePrStatus={onUpdatePrStatus}
          />
        )}

      {/* Inline Feedback Alerts */}
      {error && (
        <div
          role="alert"
          className="flex items-center justify-between gap-2 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-semibold text-red-700"
        >
          <span>{error}</span>
          <button type="button" onClick={() => setError('')} aria-label="ปิดข้อความผิดพลาด">
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}
      {success && (
        <div
          role="status"
          className="flex items-center justify-between gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs font-semibold text-emerald-800"
        >
          <span>{success}</span>
          <button type="button" onClick={() => setSuccess('')} aria-label="ปิดข้อความสำเร็จ">
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Clean Minimalist 1-Row-Per-Item Master Inventory List */}
      {stockTab === 'inventory' && (
      <>
      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
        <div className="flex flex-col gap-2.5 border-b border-slate-100 px-4 py-3 sm:px-5 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-sm font-bold text-slate-900 sm:text-base">คลังอะไหล่ (Stock)</h2>
            <span className="font-mono text-xs text-slate-400 tabular-nums">
              {filteredProducts.length}/{stats.skuCount}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative flex-1 sm:flex-none">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <input
                type="search"
                value={searchKeyword}
                onChange={(e) => setSearchKeyword(e.target.value)}
                placeholder="ค้นหา SKU, ชื่ออะไหล่..."
                className="min-h-[36px] w-full rounded-full border border-slate-200 bg-slate-50/80 pl-8 pr-3 text-xs text-slate-900 focus:border-[#1565C0] focus:bg-white focus:outline-none sm:w-48"
              />
            </div>

            <select
              aria-label="กรองตามหมวดหมู่อะไหล่"
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              className="min-h-[36px] rounded-full border border-slate-200 bg-white px-3 text-xs text-slate-700"
            >
              <option value="ALL">ทุกหมวดหมู่</option>
              {stats.categories.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>

            {branchOptions.length > 1 && (
              <select
                aria-label="กรองตามสาขา"
                value={branchFilter}
                onChange={(e) => setBranchFilter(e.target.value)}
                className="min-h-[36px] rounded-full border border-slate-200 bg-white px-3 text-xs text-slate-700"
              >
                <option value="ALL">ทุกสาขา</option>
                {branchOptions.map((b) => (
                  <option key={b} value={b}>
                    {b}
                  </option>
                ))}
              </select>
            )}

            <button
              type="button"
              onClick={() => setToolRequisitionOpen(true)}
              data-testid="stock-tool-requisition-btn"
              className="inline-flex min-h-[36px] items-center gap-1.5 rounded-full border border-emerald-300 bg-emerald-50 px-3 text-xs font-bold text-emerald-900 hover:bg-emerald-100 whitespace-nowrap cursor-pointer"
            >
              <Wrench className="h-3.5 w-3.5" />
              ใบเบิกเครื่องมือ
            </button>

            <button
              type="button"
              onClick={() => setMovementFormOpen((prev) => !prev)}
              className={`inline-flex min-h-[36px] items-center gap-1.5 rounded-full border px-3 text-xs font-bold transition whitespace-nowrap cursor-pointer ${
                movementFormOpen
                  ? 'border-[#0B3D91] bg-blue-50 text-[#0B3D91]'
                  : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
              }`}
            >
              <ArrowDownToLine className="h-3.5 w-3.5" />
              {movementFormOpen ? 'ซ่อนฟอร์มรับ/เบิก' : 'รับเข้า / เบิกหลายชิ้น'}
            </button>

            {isAdmin && (
              <>
                {onSendStockDigest && (
                  <button
                    type="button"
                    onClick={handleTriggerDigest}
                    disabled={digestBusy}
                    title="แจ้งเตือนสรุปสต็อกต่ำในแอป"
                    className="inline-flex min-h-[36px] items-center gap-1 rounded-full border border-amber-300 bg-amber-50 px-3 text-xs font-bold text-amber-900 hover:bg-amber-100 disabled:opacity-60 whitespace-nowrap cursor-pointer"
                  >
                    <Bell className="h-3.5 w-3.5" />
                    <span className="hidden sm:inline">{digestBusy ? '...' : 'แจ้งสต็อกต่ำ'}</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={openCreateProduct}
                  data-testid="stock-add-product-btn"
                  className="inline-flex min-h-[36px] items-center gap-1 rounded-full bg-[#0B3D91] px-3.5 text-xs font-bold text-white hover:bg-[#1565C0] whitespace-nowrap cursor-pointer"
                >
                  <Plus className="h-3.5 w-3.5" />
                  เพิ่มอะไหล่
                </button>
              </>
            )}
          </div>
        </div>

        {/* Clean 1-Row-Per-Item List (SKU · Name · Remaining Qty [red if low] · Instant -1 Button) */}
        <div className="divide-y divide-slate-100">
          {filteredProducts.length === 0 ? (
            <div className="px-4 py-10 text-center text-xs text-slate-500">
              ไม่พบรายการอะไหล่ที่ตรงกับเงื่อนไขการค้นหา
            </div>
          ) : (
            filteredProducts.map((p) => {
              const unit = p.unit || 'ชิ้น';
              const st = p.stockStatus || computeStockStatus(p.qty, p.min);
              const isAlert = st === 'OUT_OF_STOCK' || st === 'LOW_STOCK';
              const isBusy = quickDeductingSku === p.sku;

              return (
                <div
                  key={p.sku}
                  className={`flex items-center justify-between gap-2.5 px-4 py-2.5 transition sm:px-5 ${
                    isAlert ? 'bg-red-50/25 hover:bg-red-50/50' : 'hover:bg-slate-50/80'
                  }`}
                >
                  {/* Left: SKU + Name (+ Admin-only cost/price inline) */}
                  <div className="flex min-w-0 flex-1 items-center gap-2.5 sm:gap-3">
                    <span className="shrink-0 font-mono text-xs font-bold text-[#0B3D91] tabular-nums">
                      {p.sku}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-semibold text-slate-900">{p.name}</p>
                      <div className="flex items-center gap-1.5 text-[11px] text-slate-400">
                        <span className="truncate">{p.category}</span>
                        {p.locationNote && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="truncate">{p.locationNote}</span>
                          </>
                        )}
                        {p.branch && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="truncate">{p.branch}</span>
                          </>
                        )}
                        {showFinancials && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="shrink-0 font-mono text-slate-500 tabular-nums">
                              ทุน ฿{(Number(p.cost) || 0).toLocaleString('th-TH')} / ขาย ฿{(Number(p.price) || 0).toLocaleString('th-TH')}
                            </span>
                          </>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Right: Remaining Quantity (Red alert if <= min) + Instant (-1) Deduct Button */}
                  <div className="flex shrink-0 items-center gap-2">
                    <div
                      title={`จุดเตือนขั้นต่ำ ${p.min} ${unit}`}
                      className={`inline-flex min-w-[74px] items-center justify-end gap-1 rounded-xl border px-2.5 py-1 font-mono text-xs font-bold tabular-nums ${
                        isAlert
                          ? 'border-red-300 bg-red-50 text-red-700'
                          : 'border-slate-200 bg-slate-50 text-slate-800'
                      }`}
                    >
                      {isAlert && <AlertTriangle className="h-3 w-3 shrink-0 text-red-600" />}
                      <span>{(Number(p.qty) || 0).toLocaleString('th-TH')}</span>
                      <span className="font-sans text-[10px] font-medium opacity-80">{unit}</span>
                    </div>

                    <button
                      type="button"
                      disabled={p.qty <= 0 || isBusy || Boolean(quickDeductingSku)}
                      onClick={() => void handleQuickDeductOne(p)}
                      aria-label={`เบิกด่วน 1 ${unit} ${p.sku}`}
                      title="เบิกใช้งานด่วน 1 ชิ้น (บันทึกลง Stock_Transactions ทันที)"
                      className="inline-flex min-h-[34px] min-w-[46px] items-center justify-center gap-0.5 rounded-xl bg-[#0B3D91] px-2.5 text-xs font-bold text-white transition hover:bg-[#1565C0] disabled:cursor-not-allowed disabled:bg-slate-200 disabled:text-slate-400 cursor-pointer"
                    >
                      <Minus className="h-3 w-3" />
                      <span className="font-mono tabular-nums">{isBusy ? '...' : '1'}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => quickFillMovement(p, 'IN')}
                      aria-label={`รับเข้าหรือเบิกหลายชิ้น ${p.sku}`}
                      title="รับเข้า / เบิกหลายชิ้น"
                      className="hidden h-[34px] items-center justify-center rounded-xl border border-slate-200 bg-white px-2 text-[11px] font-semibold text-slate-600 hover:bg-slate-50 sm:inline-flex cursor-pointer"
                    >
                      +รับ
                    </button>

                    {isAdmin && (
                      <>
                        <button
                          type="button"
                          onClick={() => openEditProduct(p)}
                          aria-label={`แก้ไข ${p.sku}`}
                          className="inline-flex h-[34px] w-[34px] items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 cursor-pointer"
                        >
                          <Edit3 className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(p)}
                          aria-label={`ลบ ${p.sku}`}
                          className="inline-flex h-[34px] w-[34px] items-center justify-center rounded-xl border border-red-200 bg-white text-red-600 hover:bg-red-50 cursor-pointer"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>
      </section>

      {/* Collapsible Admin Create/Edit Product Form & Multi-Qty Movement Entry Form */}
      {(productFormOpen || movementFormOpen) && (
      <section className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5">
        {/* Admin-Only Create / Edit Master Product Form */}
        {isAdmin && productFormOpen && (
          <form
            id="stock-product-form"
            onSubmit={handleSaveProductForm}
            className="mt-4 space-y-4 rounded-2xl border border-[#1565C0]/30 bg-blue-50/40 p-4 sm:p-5"
          >
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <h3 className="text-sm font-bold text-slate-900">
                {editingOriginalSku
                  ? `แก้ไขข้อมูลอะไหล่ (Admin): ${editingOriginalSku}`
                  : 'เพิ่มรายการอะไหล่ใหม่เข้าคลัง (Admin)'}
              </h3>
              <button
                type="button"
                onClick={() => setProductFormOpen(false)}
                aria-label="ปิดฟอร์มอะไหล่"
                className="flex h-9 w-9 items-center justify-center rounded-lg text-slate-500 hover:bg-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <div>
                <label htmlFor="prod-sku" className="block text-xs font-semibold text-slate-700">
                  รหัสอะไหล่ (SKU / Part_ID) *
                </label>
                <input
                  id="prod-sku"
                  type="text"
                  value={prodSku}
                  onChange={(e) => setProdSku(e.target.value)}
                  placeholder="เช่น EL-CB20"
                  className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-3 font-mono text-sm text-slate-900"
                />
              </div>

              <div className="lg:col-span-2">
                <label htmlFor="prod-name" className="block text-xs font-semibold text-slate-700">
                  ชื่ออะไหล่ / อุปกรณ์ *
                </label>
                <input
                  id="prod-name"
                  type="text"
                  value={prodName}
                  onChange={(e) => setProdName(e.target.value)}
                  placeholder="เช่น เทปพันสายไฟ 3M หรือ คาปาซิเตอร์ 35uF"
                  className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-900"
                />
              </div>

              <div>
                <label htmlFor="prod-unit" className="block text-xs font-semibold text-slate-700">
                  หน่วยนับ (Unit) *
                </label>
                <input
                  id="prod-unit"
                  list="stock-unit-options"
                  type="text"
                  value={prodUnit}
                  onChange={(e) => setProdUnit(e.target.value)}
                  placeholder="ชิ้น / อัน / ชุด"
                  className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-900"
                />
                <datalist id="stock-unit-options">
                  {STOCK_UNITS.map((u) => (
                    <option key={u} value={u} />
                  ))}
                </datalist>
              </div>

              <div>
                <label htmlFor="prod-cat" className="block text-xs font-semibold text-slate-700">
                  หมวดหมู่ *
                </label>
                <select
                  id="prod-cat"
                  value={prodCategory}
                  onChange={(e) => setProdCategory(e.target.value)}
                  className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-900"
                >
                  {prodCategory && !STOCK_CATEGORIES.includes(prodCategory) && (
                    <option value={prodCategory}>{prodCategory}</option>
                  )}
                  {STOCK_CATEGORIES.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="prod-branch" className="block text-xs font-semibold text-slate-700">
                  คลัง / สาขา
                </label>
                <input
                  id="prod-branch"
                  type="text"
                  value={prodBranch}
                  onChange={(e) => setProdBranch(e.target.value)}
                  placeholder="สาขาหลัก"
                  className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-900"
                />
              </div>

              <div>
                <label htmlFor="prod-cost" className="block text-xs font-semibold text-slate-700">
                  ราคาทุน (บาท)
                </label>
                <input
                  id="prod-cost"
                  type="number"
                  min={0}
                  step="0.01"
                  value={prodCost}
                  onChange={(e) => setProdCost(e.target.value)}
                  className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-3 font-mono text-sm tabular-nums"
                />
              </div>

              <div>
                <label htmlFor="prod-price" className="block text-xs font-semibold text-slate-700">
                  ราคาเบิก / ขาย (บาท)
                </label>
                <input
                  id="prod-price"
                  type="number"
                  min={0}
                  step="0.01"
                  value={prodPrice}
                  onChange={(e) => setProdPrice(e.target.value)}
                  className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-3 font-mono text-sm tabular-nums"
                />
              </div>

              <div>
                <label htmlFor="prod-qty" className="block text-xs font-semibold text-slate-700">
                  คงเหลือปัจจุบัน
                </label>
                <input
                  id="prod-qty"
                  type="number"
                  min={0}
                  value={prodQty}
                  onChange={(e) => setProdQty(e.target.value)}
                  className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-3 font-mono text-sm tabular-nums"
                />
              </div>

              <div>
                <label htmlFor="prod-min" className="block text-xs font-semibold text-slate-700">
                  จุดสั่งซื้อขั้นต่ำ (Min_Stock)
                </label>
                <input
                  id="prod-min"
                  type="number"
                  min={0}
                  value={prodMin}
                  onChange={(e) => setProdMin(e.target.value)}
                  className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-3 font-mono text-sm tabular-nums"
                />
              </div>

              <div>
                <label htmlFor="prod-reorder" className="block text-xs font-semibold text-slate-700">
                  จำนวนสั่งซื้อแนะนำ (Reorder)
                </label>
                <input
                  id="prod-reorder"
                  type="number"
                  min={0}
                  value={prodReorderQty}
                  onChange={(e) => setProdReorderQty(e.target.value)}
                  className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-3 font-mono text-sm tabular-nums"
                />
              </div>

              <div>
                <label htmlFor="prod-loc" className="block text-xs font-semibold text-slate-700">
                  จุดเก็บ / ชั้นวาง / หมายเหตุ
                </label>
                <input
                  id="prod-loc"
                  type="text"
                  value={prodLocationNote}
                  onChange={(e) => setProdLocationNote(e.target.value)}
                  placeholder="เช่น ตู้ A2 ชั้น 3"
                  className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-900"
                />
              </div>

              {qtyChangedInProductForm && (
                <div className="sm:col-span-2 lg:col-span-4">
                  <label
                    htmlFor="prod-adjust-reason"
                    className="block text-xs font-bold text-amber-800"
                  >
                    เหตุผลการแก้ไขยอดคงเหลือ ({editingOriginalQty} → {prodQty}) * — ระบบจะลงประวัติ ADJUST ให้อัตโนมัติ
                  </label>
                  <input
                    id="prod-adjust-reason"
                    type="text"
                    value={prodAdjustReason}
                    onChange={(e) => setProdAdjustReason(e.target.value)}
                    placeholder="เช่น ตรวจนับสต็อกประจำเดือนพบของจริงไม่ตรงกับยอดในระบบ"
                    className="mt-1 min-h-[44px] w-full rounded-xl border border-amber-400 bg-white px-3 text-sm text-slate-900"
                  />
                </div>
              )}
            </div>

            {prodError && (
              <p role="alert" className="rounded-xl bg-red-50 px-3 py-2 text-xs font-medium text-red-700">
                {prodError}
              </p>
            )}

            <div className="flex flex-wrap justify-end gap-2">
              <button
                type="button"
                onClick={() => setProductFormOpen(false)}
                className="min-h-[44px] rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                ยกเลิก
              </button>
              <button
                type="submit"
                disabled={prodSaving}
                data-testid="stock-save-product-btn"
                className="min-h-[44px] rounded-xl bg-[#0B3D91] px-5 py-2 text-xs font-bold text-white hover:bg-[#1565C0] disabled:opacity-60"
              >
                {prodSaving
                  ? 'กำลังบันทึก...'
                  : editingOriginalSku
                    ? 'บันทึกการแก้ไข'
                    : 'เพิ่มสินค้าเข้าคลัง'}
              </button>
            </div>
          </form>
        )}

        {/* Mobile-First Movement Entry Form (IN / OUT / RETURN / Admin ADJUST) */}
        {movementFormOpen && (
        <form id="stock-movement-form" onSubmit={handleSubmitMovement} className="mt-2 space-y-4">
          {/* Touch-friendly Type Selector */}
          <div className="grid grid-cols-3 gap-2 sm:flex sm:flex-wrap">
            {(
              [
                { id: 'OUT' as const, label: 'เบิกออก (OUT)', Icon: ArrowUpFromLine },
                { id: 'IN' as const, label: 'รับเข้า (IN)', Icon: ArrowDownToLine },
                { id: 'RETURN' as const, label: 'คืนสต็อก', Icon: RotateCcw },
                ...(isAdmin
                  ? [{ id: 'ADJUST' as const, label: 'ปรับยอด (Admin)', Icon: SlidersHorizontal }]
                  : []),
              ] as const
            ).map(({ id, label, Icon }) => {
              const active = type === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => {
                    setType(id);
                    if (id === 'IN') setRefType('PO');
                    else if (id === 'OUT' || id === 'RETURN') setRefType('JOB');
                    else setRefType('MANUAL');
                  }}
                  className={`flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-bold transition ${
                    active
                      ? id === 'OUT'
                        ? 'border-amber-600 bg-amber-600 text-white'
                        : id === 'IN'
                          ? 'border-emerald-600 bg-emerald-600 text-white'
                          : id === 'RETURN'
                            ? 'border-[#1565C0] bg-[#1565C0] text-white'
                            : 'border-purple-700 bg-purple-700 text-white'
                      : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  <Icon className="h-4 w-4 shrink-0" />
                  <span className="truncate">{label}</span>
                </button>
              );
            })}
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-6">
            <div className="sm:col-span-2 lg:col-span-3">
              <label htmlFor="stock-sku" className="block text-xs font-semibold text-slate-600">
                รหัสและชื่ออะไหล่ *
              </label>
              <select
                id="stock-sku"
                value={sku}
                onChange={(e) => setSku(e.target.value)}
                className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-[#1565C0] focus:outline-none"
              >
                <option value="">-- เลือกรหัสอะไหล่ --</option>
                {products.map((p) => (
                  <option key={p.sku} value={p.sku}>
                    {p.sku} · {p.name} (เหลือ {p.qty} {p.unit || 'ชิ้น'})
                  </option>
                ))}
              </select>
            </div>

            {type === 'ADJUST' && isAdmin && (
              <div>
                <label htmlFor="stock-adj-dir" className="block text-xs font-semibold text-slate-600">
                  ทิศทางปรับยอด *
                </label>
                <select
                  id="stock-adj-dir"
                  value={adjustDirection}
                  onChange={(e) => setAdjustDirection(e.target.value as 'ADD' | 'SUB')}
                  className="mt-1 min-h-[44px] w-full rounded-xl border border-purple-300 bg-white px-3 text-sm font-semibold text-slate-900 focus:border-purple-600 focus:outline-none"
                >
                  <option value="ADD">เพิ่มยอด (+)</option>
                  <option value="SUB">ลดยอด (-)</option>
                </select>
              </div>
            )}

            <div>
              <label htmlFor="stock-qty" className="block text-xs font-semibold text-slate-600">
                จำนวน ({selectedProduct?.unit || 'ชิ้น'}) *
              </label>
              <input
                id="stock-qty"
                type="number"
                inputMode="numeric"
                min={1}
                value={qty === 0 ? '' : qty}
                onChange={(e) => {
                  const raw = e.target.value;
                  if (raw === '') {
                    setQty(0);
                    return;
                  }
                  const parsed = parseInt(raw, 10);
                  setQty(Number.isFinite(parsed) && parsed >= 0 ? parsed : 0);
                }}
                className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-300 px-3 font-mono text-sm text-slate-900 tabular-nums focus:border-[#1565C0] focus:outline-none"
              />
            </div>

            <div className={type === 'ADJUST' ? '' : 'lg:col-span-2'}>
              <label htmlFor="stock-user" className="block text-xs font-semibold text-slate-600">
                ผู้ทำรายการ
              </label>
              <input
                id="stock-user"
                list="stock-employee-names"
                type="text"
                value={user}
                onChange={(e) => setUser(e.target.value)}
                placeholder={activeUserName || 'ชื่อช่าง / เจ้าหน้าที่คลัง'}
                className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-300 px-3 text-sm text-slate-900 focus:border-[#1565C0] focus:outline-none"
              />
              <datalist id="stock-employee-names">
                {employees.map((e) => (
                  <option key={e.id} value={e.name} />
                ))}
              </datalist>
            </div>

            <div>
              <label htmlFor="stock-ref-type" className="block text-xs font-semibold text-slate-600">
                ประเภทอ้างอิง
              </label>
              <select
                id="stock-ref-type"
                value={refType}
                onChange={(e) => setRefType(e.target.value as StockRefType)}
                className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-[#1565C0] focus:outline-none"
              >
                <option value="JOB">ใบแจ้งซ่อม (JOB)</option>
                <option value="PO">ใบสั่งซื้อ (PO)</option>
                <option value="MANUAL">บันทึกเอง (MANUAL)</option>
              </select>
            </div>

            <div className="lg:col-span-2">
              <label htmlFor="stock-ref" className="block text-xs font-semibold text-slate-600">
                เลขอ้างอิง ({refType === 'JOB' ? 'เลือก/พิมพ์รหัสงานซ่อม' : `ค่าเริ่มต้น ${suggestedPO}`})
              </label>
              <input
                id="stock-ref"
                list={refType === 'JOB' ? 'stock-active-jobs' : undefined}
                type="text"
                value={ref}
                onChange={(e) => setRef(e.target.value)}
                placeholder={refType === 'JOB' ? 'เช่น REP-1005' : suggestedPO}
                className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-300 px-3 font-mono text-sm text-slate-900 placeholder:font-sans focus:border-[#1565C0] focus:outline-none"
              />
              <datalist id="stock-active-jobs">
                {activeRepairs.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.id} — {r.department} ({r.issueGroup})
                  </option>
                ))}
              </datalist>
            </div>

            <div className="sm:col-span-2 lg:col-span-3">
              <label htmlFor="stock-note" className="block text-xs font-semibold text-slate-600">
                หมายเหตุ / สาเหตุ{type === 'ADJUST' ? ' * (บังคับระบุเมื่อปรับยอด)' : ''}
              </label>
              <input
                id="stock-note"
                type="text"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="เช่น ซ่อมแอร์ชั้น 3, เปลี่ยนอะไหล่แทนของเสีย หรือ ตรวจนับสต็อก"
                className={`mt-1 min-h-[44px] w-full rounded-xl border px-3 text-sm text-slate-900 focus:outline-none ${
                  type === 'ADJUST'
                    ? 'border-purple-300 focus:border-purple-600'
                    : 'border-slate-300 focus:border-[#1565C0]'
                }`}
              />
            </div>
          </div>

          {/* Live Before -> After Balance Preview + Submit Button */}
          <div className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 sm:flex-row sm:items-center sm:justify-between">
            <div className="text-xs text-slate-700">
              {txPreview ? (
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-semibold text-slate-600">ยอดคงเหลือหลังบันทึก:</span>
                  <span className="font-mono font-bold text-slate-900 tabular-nums">
                    {txPreview.before} →{' '}
                    <span className={txPreview.overdraft ? 'text-red-700' : 'text-[#0B3D91]'}>
                      {txPreview.after} {txPreview.unit}
                    </span>{' '}
                    ({txPreview.signed >= 0 ? `+${txPreview.signed}` : txPreview.signed})
                  </span>
                  {txPreview.overdraft ? (
                    <span className="font-bold text-red-700">· สต็อกไม่พอ!</span>
                  ) : txPreview.afterStatus === 'OUT_OF_STOCK' ? (
                    <span className="font-bold text-red-700">· จะหมดสต็อก (แจ้งเตือน LINE ทันที)</span>
                  ) : txPreview.afterStatus === 'LOW_STOCK' ? (
                    <span className="font-bold text-amber-700">· ต่ำกว่าจุดสั่งซื้อขั้นต่ำ</span>
                  ) : null}
                </div>
              ) : (
                <span className="text-slate-500">
                  เลือกอะไหล่และระบุจำนวนเพื่อดูตัวอย่างยอดก่อน–หลังทำรายการ
                </span>
              )}
            </div>

            <button
              type="submit"
              disabled={submitting || !sku || Boolean(txPreview?.overdraft)}
              className="flex min-h-[46px] shrink-0 items-center justify-center gap-2 rounded-xl bg-[#0B3D91] px-6 py-2.5 text-sm font-bold text-white hover:bg-[#1565C0] disabled:opacity-50"
            >
              {type === 'IN' ? (
                <ArrowDownToLine className="h-4 w-4" />
              ) : type === 'RETURN' ? (
                <RotateCcw className="h-4 w-4" />
              ) : type === 'ADJUST' ? (
                <SlidersHorizontal className="h-4 w-4" />
              ) : (
                <ArrowUpFromLine className="h-4 w-4" />
              )}
              {submitting ? 'กำลังบันทึก...' : 'บันทึกรายการสต็อก'}
            </button>
          </div>
        </form>
        )}
      </section>
      )}

      {/* Audit Integrity Check Banner */}
      <section
        aria-label="ผลตรวจสอบความต่อเนื่องของประวัติสต็อก"
        className={`rounded-2xl border p-4 ${
          auditIssues.length === 0
            ? 'border-emerald-200 bg-emerald-50/50'
            : 'border-amber-300 bg-amber-50/70'
        }`}
      >
        <div className="flex items-start gap-2.5">
          {auditIssues.length === 0 ? (
            <ClipboardCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700" />
          ) : (
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
          )}
          <div className="min-w-0 flex-1 space-y-1 text-xs">
            <p
              className={`font-bold ${
                auditIssues.length === 0 ? 'text-emerald-900' : 'text-amber-900'
              }`}
            >
              {auditIssues.length === 0
                ? 'ตรวจความต่อเนื่องสต็อกผ่านครบถ้วน: ยอดก่อน–หลังทำรายการตรงกันทุกแถว และไม่พบเลขเบิกอ้างอิงซ้ำ'
                : `ตรวจพบจุดที่ควรตรวจสอบย้อนหลัง (${auditIssues.length} รายการ)`}
            </p>
            {auditIssues.length > 0 && (
              <ul className="list-disc space-y-0.5 pl-4 text-amber-900/90">
                {auditIssues.slice(0, 5).map((issue, idx) => (
                  <li key={idx}>
                    <span className="font-mono font-semibold">{issue.sku}</span>: {issue.message}
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </section>

      {/* Event Ledger History (Stock_Transactions) — Mobile Cards (< md) + Desktop Table (md+) */}
      <section className="rounded-2xl border border-slate-200 bg-white">
        <div className="flex flex-col gap-3 border-b border-slate-100 px-4 py-4 sm:px-5 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <h3 className="text-base font-bold text-slate-900">
              บันทึกเหตุการณ์รับเข้า–เบิกออก (Stock_Transactions)
            </h3>
            <p className="text-xs text-slate-500">
              เก็บ Movement_ID, วัน–เวลา, ยอดก่อน→หลัง, เลขอ้างอิง และผู้ทำรายการครบทุกแถว (ห้ามลบแถว — Admin ใช้ VOID พร้อมสร้างแถวคืนยอดแทน)
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative flex-1 sm:flex-none">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <input
                type="search"
                value={txKeyword}
                onChange={(e) => setTxKeyword(e.target.value)}
                placeholder="ค้นหา MOV, SKU, อ้างอิง, หมายเหตุ..."
                className="min-h-[40px] w-full rounded-xl border border-slate-300 pl-8 pr-3 text-xs text-slate-900 sm:w-52"
              />
            </div>

            <select
              aria-label="กรองตามประเภทรายการ"
              value={txTypeFilter}
              onChange={(e) => setTxTypeFilter(e.target.value as 'ALL' | StockMovementType)}
              className="min-h-[40px] rounded-xl border border-slate-300 bg-white px-3 text-xs text-slate-800"
            >
              <option value="ALL">ทุกประเภท</option>
              <option value="OUT">เบิกออก (OUT)</option>
              <option value="IN">รับเข้า (IN)</option>
              <option value="RETURN">คืนสต็อก (RETURN)</option>
              <option value="ADJUST">ปรับยอด (ADJUST)</option>
            </select>

            <select
              aria-label="กรองตามสถานะรายการ"
              value={txStatusFilter}
              onChange={(e) => setTxStatusFilter(e.target.value as 'ALL' | 'ACTIVE' | 'VOID')}
              className="min-h-[40px] rounded-xl border border-slate-300 bg-white px-3 text-xs text-slate-800"
            >
              <option value="ALL">ทุกสถานะ</option>
              <option value="ACTIVE">ใช้งาน (ACTIVE)</option>
              <option value="VOID">ยกเลิก (VOID)</option>
            </select>
          </div>
        </div>

        {/* Mobile Ledger Cards (< md) */}
        <div className="divide-y divide-slate-100 md:hidden">
          {filteredTransactions.length === 0 ? (
            <div className="px-4 py-8 text-center text-xs text-slate-500">
              ไม่พบประวัติรายการรับเข้า–เบิกออกที่ตรงกับเงื่อนไข
            </div>
          ) : (
            filteredTransactions.slice(0, 40).map((tx) => {
              const isVoid = tx.status === 'VOID';
              const signed =
                typeof tx.signedQty === 'number'
                  ? tx.signedQty
                  : tx.type === 'OUT'
                    ? -tx.qty
                    : tx.qty;
              const unit = tx.unit || 'ชิ้น';
              return (
                <div
                  key={tx.id}
                  className={`space-y-1.5 p-4 text-xs ${isVoid ? 'bg-slate-50/80 opacity-75' : ''}`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono font-bold text-slate-800 tabular-nums">{tx.id}</span>
                    <span className="font-mono text-[11px] text-slate-500 tabular-nums">
                      {tx.timestamp}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      {renderMovementTypeLabel(tx)}
                      {isVoid && (
                        <span className="rounded bg-red-100 px-1.5 py-0.5 text-[10px] font-bold text-red-700">
                          VOID
                        </span>
                      )}
                    </div>
                    <span className="font-mono font-bold text-slate-900 tabular-nums">
                      {signed >= 0 ? `+${signed}` : signed} {unit} (
                      {typeof tx.qtyBefore === 'number' ? `${tx.qtyBefore} → ` : ''}
                      {tx.newQty})
                    </span>
                  </div>
                  <p className={`font-semibold text-slate-900 ${isVoid ? 'line-through' : ''}`}>
                    {tx.sku} · {tx.productName}
                  </p>
                  <p className="text-slate-600">
                    อ้างอิง: <span className="font-mono">{tx.refType ? `${tx.refType}:` : ''}{tx.ref}</span> · โดย {tx.user}
                    {tx.actorRole ? ` (${tx.actorRole})` : ''}
                  </p>
                  {tx.note && <p className="text-slate-500">หมายเหตุ: {tx.note}</p>}
                  {isVoid && tx.voidReason && (
                    <p className="text-red-700">
                      เหตุผล VOID: {tx.voidReason} {tx.voidedBy ? `(โดย ${tx.voidedBy})` : ''}
                    </p>
                  )}
                  {isAdmin && (
                    <div className="flex flex-wrap gap-2 pt-1.5">
                      {!isVoid && tx.refType !== 'VOID_REVERSAL' && onVoidTransaction && (
                        <button
                          type="button"
                          onClick={() => {
                            setVoidTarget(tx);
                            setVoidReason('');
                            setVoidError('');
                          }}
                          className="inline-flex min-h-[36px] items-center gap-1 rounded-lg border border-red-200 bg-white px-2.5 text-xs font-semibold text-red-700 hover:bg-red-50"
                        >
                          <Ban className="h-3.5 w-3.5" />
                          VOID / คืนยอด
                        </button>
                      )}
                      {onEditTransaction && (
                        <button
                          type="button"
                          onClick={() => {
                            setEditTxTarget(tx);
                            setEditTxRefType(tx.refType || 'MANUAL');
                            setEditTxRef(tx.ref || '');
                            setEditTxNote(tx.note || '');
                            setEditTxReason('');
                            setEditTxError('');
                          }}
                          className="inline-flex min-h-[36px] items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                        >
                          <Edit3 className="h-3.5 w-3.5" />
                          แก้อ้างอิง/หมายเหตุ
                        </button>
                      )}
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>

        {/* Desktop Ledger Table (md+) */}
        <div className="hidden overflow-x-auto md:block">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
              <tr>
                <th className="px-4 py-3">รหัส / เวลา</th>
                <th className="px-4 py-3">ประเภท</th>
                <th className="px-4 py-3">อะไหล่</th>
                <th className="px-4 py-3 text-right">จำนวน</th>
                <th className="px-4 py-3 text-right">ก่อน → หลัง</th>
                <th className="px-4 py-3">อ้างอิง / หมายเหตุ</th>
                <th className="px-4 py-3">ผู้ทำรายการ</th>
                {isAdmin && <th className="px-4 py-3 text-right">Admin</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredTransactions.length === 0 ? (
                <tr>
                  <td colSpan={isAdmin ? 8 : 7} className="px-5 py-8 text-center text-xs text-slate-500">
                    ไม่พบประวัติรายการรับเข้า–เบิกออกที่ตรงกับเงื่อนไข
                  </td>
                </tr>
              ) : (
                filteredTransactions.slice(0, 50).map((tx) => {
                  const isVoid = tx.status === 'VOID';
                  const signed =
                    typeof tx.signedQty === 'number'
                      ? tx.signedQty
                      : tx.type === 'OUT'
                        ? -tx.qty
                        : tx.qty;
                  const unit = tx.unit || 'ชิ้น';
                  return (
                    <tr key={tx.id} className={isVoid ? 'bg-slate-50/80 opacity-70' : 'hover:bg-slate-50/50'}>
                      <td className="px-4 py-3 whitespace-nowrap">
                        <div className="font-mono text-xs font-bold text-slate-800 tabular-nums">
                          {tx.id}
                        </div>
                        <div className="font-mono text-[11px] text-slate-500 tabular-nums">
                          {tx.timestamp}
                        </div>
                      </td>
                      <td className="px-4 py-3 text-xs whitespace-nowrap">
                        <div>{renderMovementTypeLabel(tx)}</div>
                        {isVoid && (
                          <span className="mt-0.5 inline-block rounded bg-red-100 px-1.5 py-0.5 text-[10px] font-bold text-red-700">
                            VOID
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-xs">
                        <div className={`font-semibold text-slate-900 ${isVoid ? 'line-through' : ''}`}>
                          {tx.sku} · {tx.productName}
                        </div>
                        {tx.reversalOfId && (
                          <div className="text-[11px] text-[#1565C0]">
                            คืนยอดจาก {tx.reversalOfId}
                          </div>
                        )}
                      </td>
                      <td
                        className={`px-4 py-3 text-right font-mono text-xs font-bold tabular-nums whitespace-nowrap ${
                          signed < 0 ? 'text-amber-700' : 'text-emerald-700'
                        }`}
                      >
                        {signed >= 0 ? `+${signed}` : signed} {unit}
                      </td>
                      <td className="px-4 py-3 text-right font-mono text-xs text-slate-800 tabular-nums whitespace-nowrap">
                        {typeof tx.qtyBefore === 'number' ? `${tx.qtyBefore} → ` : ''}
                        <strong>{tx.newQty}</strong>
                      </td>
                      <td className="max-w-xs px-4 py-3 text-xs">
                        <div className="font-mono text-slate-700">
                          {tx.refType ? `${tx.refType}: ` : ''}
                          {tx.ref}
                        </div>
                        {tx.note && <div className="truncate text-[11px] text-slate-500" title={tx.note}>{tx.note}</div>}
                        {isVoid && tx.voidReason && (
                          <div className="text-[11px] text-red-700">
                            VOID: {tx.voidReason} {tx.voidedBy ? `(${tx.voidedBy})` : ''}
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-700 whitespace-nowrap">
                        <div>{tx.user}</div>
                        {tx.actorRole && (
                          <div className="text-[10px] font-semibold text-slate-400">
                            {tx.actorRole}
                          </div>
                        )}
                      </td>
                      {isAdmin && (
                        <td className="px-4 py-3 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1.5">
                            {!isVoid && tx.refType !== 'VOID_REVERSAL' && onVoidTransaction && (
                              <button
                                type="button"
                                onClick={() => {
                                  setVoidTarget(tx);
                                  setVoidReason('');
                                  setVoidError('');
                                }}
                                aria-label={`VOID รายการ ${tx.id}`}
                                className="inline-flex h-8 items-center gap-1 rounded-lg border border-red-200 bg-white px-2 text-xs font-semibold text-red-700 hover:bg-red-50"
                              >
                                <Ban className="h-3 w-3" />
                                VOID
                              </button>
                            )}
                            {onEditTransaction && (
                              <button
                                type="button"
                                onClick={() => {
                                  setEditTxTarget(tx);
                                  setEditTxRefType(tx.refType || 'MANUAL');
                                  setEditTxRef(tx.ref || '');
                                  setEditTxNote(tx.note || '');
                                  setEditTxReason('');
                                  setEditTxError('');
                                }}
                                aria-label={`แก้ไขอ้างอิงรายการ ${tx.id}`}
                                className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                              >
                                <Edit3 className="h-3 w-3" />
                              </button>
                            )}
                          </div>
                        </td>
                      )}
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>
      </>
      )}

      {/* Admin VOID Modal */}
      {isAdmin && voidTarget && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="ยืนยันการยกเลิกรายการสต็อก (VOID)"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
        >
          <form
            onSubmit={handleConfirmVoid}
            className="w-full max-w-md space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-xl"
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <h3 className="text-base font-bold text-red-800">
                  ยกเลิกรายการสต็อก (VOID): {voidTarget.id}
                </h3>
                <p className="mt-0.5 text-xs text-slate-600">
                  {voidTarget.sku} · {voidTarget.productName} ({voidTarget.type} {voidTarget.qty}{' '}
                  {voidTarget.unit || 'ชิ้น'})
                </p>
              </div>
              <button
                type="button"
                onClick={() => setVoidTarget(null)}
                className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="rounded-xl bg-amber-50 p-3 text-xs text-amber-900">
              ระบบจะไม่ลบแถวประวัติเดิม แต่จะเปลี่ยนสถานะเป็น <strong>VOID</strong> และสร้างแถวคืนยอด (VOID_REVERSAL) อัตโนมัติเพื่อรักษา Audit Trail ให้ยอดก่อน–หลังต่อเนื่อง 100%
            </div>

            <div>
              <label htmlFor="void-reason" className="block text-xs font-semibold text-slate-700">
                เหตุผลการยกเลิก (บังคับระบุ) *
              </label>
              <input
                id="void-reason"
                type="text"
                value={voidReason}
                onChange={(e) => setVoidReason(e.target.value)}
                placeholder="เช่น คีย์จำนวนผิด / เบิกซ้ำใบงานเดิม / ยกเลิกใบแจ้งซ่อม"
                className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-300 px-3 text-sm text-slate-900"
                autoFocus
              />
            </div>

            {voidError && (
              <p role="alert" className="rounded-xl bg-red-50 px-3 py-2 text-xs font-medium text-red-700">
                {voidError}
              </p>
            )}

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setVoidTarget(null)}
                className="min-h-[42px] rounded-xl border border-slate-300 bg-white px-4 text-xs font-semibold text-slate-700"
              >
                ยกเลิก
              </button>
              <button
                type="submit"
                disabled={voidBusy}
                className="min-h-[42px] rounded-xl bg-red-700 px-4 text-xs font-bold text-white hover:bg-red-800 disabled:opacity-60"
              >
                {voidBusy ? 'กำลัง VOID...' : 'ยืนยัน VOID และคืนยอด'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Admin Edit Ledger Metadata Modal */}
      {isAdmin && editTxTarget && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="แก้ไขข้อมูลอ้างอิง/หมายเหตุประวัติสต็อก"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
        >
          <form
            onSubmit={handleConfirmEditTx}
            className="w-full max-w-md space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-xl"
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  แก้อ้างอิง / หมายเหตุ: {editTxTarget.id}
                </h3>
                <p className="mt-0.5 text-xs text-slate-500">
                  แก้ไขได้เฉพาะอ้างอิงและหมายเหตุ (ไม่กระทบยอดคงเหลือ หากต้องการแก้จำนวนให้ใช้ VOID)
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditTxTarget(null)}
                className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label htmlFor="edit-tx-reftype" className="block text-xs font-semibold text-slate-700">
                  ประเภทอ้างอิง
                </label>
                <select
                  id="edit-tx-reftype"
                  value={editTxRefType}
                  onChange={(e) => setEditTxRefType(e.target.value as StockRefType)}
                  className="mt-1 min-h-[42px] w-full rounded-xl border border-slate-300 bg-white px-3 text-sm"
                >
                  <option value="JOB">JOB</option>
                  <option value="PO">PO</option>
                  <option value="MANUAL">MANUAL</option>
                  <option value="VOID_REVERSAL">VOID_REVERSAL</option>
                </select>
              </div>
              <div>
                <label htmlFor="edit-tx-ref" className="block text-xs font-semibold text-slate-700">
                  เลขอ้างอิง
                </label>
                <input
                  id="edit-tx-ref"
                  type="text"
                  value={editTxRef}
                  onChange={(e) => setEditTxRef(e.target.value)}
                  className="mt-1 min-h-[42px] w-full rounded-xl border border-slate-300 px-3 font-mono text-sm"
                />
              </div>
            </div>

            <div>
              <label htmlFor="edit-tx-note" className="block text-xs font-semibold text-slate-700">
                หมายเหตุ
              </label>
              <input
                id="edit-tx-note"
                type="text"
                value={editTxNote}
                onChange={(e) => setEditTxNote(e.target.value)}
                className="mt-1 min-h-[42px] w-full rounded-xl border border-slate-300 px-3 text-sm"
              />
            </div>

            <div>
              <label htmlFor="edit-tx-reason" className="block text-xs font-semibold text-slate-700">
                เหตุผลการแก้ไข (Admin Audit Stamp) *
              </label>
              <input
                id="edit-tx-reason"
                type="text"
                value={editTxReason}
                onChange={(e) => setEditTxReason(e.target.value)}
                placeholder="เช่น แก้เลขใบแจ้งซ่อมให้ตรงกับงานจริง"
                className="mt-1 min-h-[42px] w-full rounded-xl border border-slate-300 px-3 text-sm"
              />
            </div>

            {editTxError && (
              <p role="alert" className="rounded-xl bg-red-50 px-3 py-2 text-xs font-medium text-red-700">
                {editTxError}
              </p>
            )}

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setEditTxTarget(null)}
                className="min-h-[42px] rounded-xl border border-slate-300 bg-white px-4 text-xs font-semibold text-slate-700"
              >
                ยกเลิก
              </button>
              <button
                type="submit"
                disabled={editTxBusy}
                className="min-h-[42px] rounded-xl bg-[#0B3D91] px-4 text-xs font-bold text-white hover:bg-[#1565C0] disabled:opacity-60"
              >
                {editTxBusy ? 'กำลังบันทึก...' : 'บันทึกการแก้ไข'}
              </button>
            </div>
          </form>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="ยืนยันการลบรายการอะไหล่ (Admin)"
        description={
          deleteTarget
            ? `คุณต้องการลบอะไหล่ "${deleteTarget.name}" (${deleteTarget.sku}) ออกจากตารางคลังหลักใช่หรือไม่`
            : ''
        }
        details={[
          'ประวัติการรับเข้า–เบิกออกเดิมใน Stock_Transactions จะยังคงเก็บไว้ครบถ้วนเพื่อตรวจสอบย้อนหลัง',
          'หากต้องการปรับยอดเป็น 0 แทนการลบ แนะนำให้กดแก้ไขและระบุเหตุผลการปรับยอด',
        ]}
        confirmLabel="ยืนยันลบอะไหล่"
        cancelLabel="ยกเลิก"
        busy={deleting}
        onConfirm={handleConfirmDeleteProduct}
        onCancel={() => setDeleteTarget(null)}
      />

      <ToolRequisitionModal
        open={toolRequisitionOpen}
        onClose={() => setToolRequisitionOpen(false)}
        authToken={authToken}
        activeUserId={activeUserId}
        activeUserName={activeUserName}
        activeUserRole={activeUserRole || (isAdmin ? 'ADMIN' : 'TECH')}
        repairs={repairs}
        employees={employees}
        assets={assets}
        products={products}
        onNotify={onNotify}
      />
    </div>
  );
};
