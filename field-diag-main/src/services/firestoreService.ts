import {
  collection,
  collectionGroup,
  doc,
  getDoc,
  getDocs,
  setDoc,
  updateDoc,
  deleteDoc,
  onSnapshot,
  query,
  where,
  limit,
  serverTimestamp,
  runTransaction,
} from 'firebase/firestore';
import { db, auth, handleFirestoreError, OperationType } from '../lib/firebase';
import { calculatePostOrderStock } from '../utils/marketplaceMatcher';
import {
  ALL_TRIAGE_DISCIPLINES,
  DEFAULT_VISION_HUB_CONFIG,
  mergeVisionHubConfig,
} from '../utils/visionHubDefaults';
import type {
  AdBannerSettings,
  DisciplineBlockConfig,
  PersonalOrder,
  PersonalOrderStatus,
  ProductClickEvent,
  TriageDisciplineCode,
  UserProfile,
  UserMemoryProfile,
  UserJobRecord,
  VerifiedKnowledgeEntry,
  KnowledgeDoc,
  ProductCatalogItem,
  MaintenanceReport,
  EngineeringDiagram,
  AnalysisRecord,
  AuditLog,
  UserRole,
  VisionHubConfig,
} from '../types/engineering';

export function makeSafeId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 10);
  const ts = Date.now().toString(36);
  return `${prefix}_${ts}_${rand}`.replace(/[^a-zA-Z0-9_-]/g, '');
}

function clampStr(val: string | undefined, max: number): string {
  return (val ?? '').trim().slice(0, max);
}

function clampList(arr: string[] | undefined, maxItems: number, maxItemLen = 180): string[] {
  return (arr ?? [])
    .map((s) => s.trim().slice(0, maxItemLen))
    .filter(Boolean)
    .slice(0, maxItems);
}

// ================= AUDIT LOG (APPEND-ONLY) =================
export async function recordAuditLog(params: {
  action: string;
  resourceType: string;
  resourceId: string;
  details: string;
}): Promise<void> {
  const user = auth.currentUser;
  if (!user || !user.emailVerified) return;
  const logId = makeSafeId('log');
  const path = `auditLogs/${logId}`;
  try {
    await setDoc(doc(db, 'auditLogs', logId), {
      logId,
      actorId: user.uid,
      actorEmail: clampStr(user.email || '', 200),
      action: clampStr(params.action, 120),
      resourceType: clampStr(params.resourceType, 80),
      resourceId: clampStr(params.resourceId, 128),
      details: clampStr(params.details, 1000),
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    // Non-blocking audit log error warning
    console.warn('Audit log write skipped:', err instanceof Error ? err.message : String(err));
  }
}

export async function listAuditLogs(uid: string, isAdmin: boolean): Promise<AuditLog[]> {
  const path = 'auditLogs';
  try {
    const q = isAdmin
      ? query(collection(db, path), limit(60))
      : query(collection(db, path), where('actorId', '==', uid), limit(60));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => d.data() as AuditLog)
      .sort((a, b) => getMillis(b.createdAt) - getMillis(a.createdAt));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

// ================= USER PROFILES =================
export async function getOrCreateUserProfile(
  uid: string,
  displayName: string,
  email: string,
  emailVerified: boolean
): Promise<UserProfile> {
  const path = `users/${uid}`;
  try {
    const ref = doc(db, 'users', uid);
    const snap = await getDoc(ref);
    if (snap.exists()) {
      return snap.data() as UserProfile;
    }
    const isBootstrapAdmin = emailVerified && email.toLowerCase() === 'frongsophonwit@gmail.com';
    const profile: UserProfile = {
      uid,
      displayName: clampStr(displayName || email.split('@')[0] || 'Engineer', 120),
      email: clampStr(email, 200),
      role: isBootstrapAdmin ? 'Administrator' : 'User',
      department: 'Engineering & Maintenance',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    await setDoc(ref, profile);
    return profile;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function updateOwnUserProfile(
  uid: string,
  updates: { displayName: string; department: string }
): Promise<void> {
  const path = `users/${uid}`;
  try {
    await updateDoc(doc(db, 'users', uid), {
      displayName: clampStr(updates.displayName, 120) || 'Engineer',
      department: clampStr(updates.department, 120),
      updatedAt: serverTimestamp(),
    });
    await recordAuditLog({
      action: 'UPDATE_PROFILE',
      resourceType: 'user',
      resourceId: uid,
      details: `Updated displayName/department`,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function listAllUsersAdmin(): Promise<UserProfile[]> {
  const path = 'users';
  try {
    const snap = await getDocs(query(collection(db, path), limit(100)));
    return snap.docs.map((d) => d.data() as UserProfile);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function updateUserRoleAdmin(targetUid: string, role: UserRole): Promise<void> {
  const path = `users/${targetUid}`;
  try {
    await updateDoc(doc(db, 'users', targetUid), {
      role,
      updatedAt: serverTimestamp(),
    });
    await recordAuditLog({
      action: 'UPDATE_USER_ROLE',
      resourceType: 'user',
      resourceId: targetUid,
      details: `Changed RBAC role to ${role}`,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

// ================= KNOWLEDGE BASE =================
export async function listKnowledgeDocs(uid: string): Promise<KnowledgeDoc[]> {
  const path = 'knowledgeDocs';
  try {
    const [ownSnap, wsSnap] = await Promise.all([
      getDocs(query(collection(db, path), where('ownerId', '==', uid), limit(80))),
      getDocs(query(collection(db, path), where('visibility', '==', 'workspace'), limit(80))),
    ]);
    const map = new Map<string, KnowledgeDoc>();
    ownSnap.docs.forEach((d) => map.set(d.id, d.data() as KnowledgeDoc));
    wsSnap.docs.forEach((d) => map.set(d.id, d.data() as KnowledgeDoc));
    return Array.from(map.values()).sort((a, b) => getMillis(b.updatedAt) - getMillis(a.updatedAt));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function createKnowledgeDoc(
  uid: string,
  input: Omit<KnowledgeDoc, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>
): Promise<KnowledgeDoc> {
  const id = makeSafeId('kb');
  const path = `knowledgeDocs/${id}`;
  const payload = {
    id,
    ownerId: uid,
    title: clampStr(input.title, 200) || 'Untitled Engineering Document',
    docType: input.docType,
    category: input.category,
    fileName: clampStr(input.fileName, 255) || 'document.txt',
    mimeType: clampStr(input.mimeType, 120) || 'text/plain',
    pageCount: Math.max(1, Math.min(5000, Math.floor(Number(input.pageCount) || 1))),
    extractedText: clampStr(input.extractedText, 120000),
    summary: clampStr(input.summary, 2000),
    sections: clampList(input.sections, 40),
    tags: clampList(input.tags, 15),
    visibility: input.visibility === 'workspace' ? 'workspace' : 'private',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  try {
    await setDoc(doc(db, 'knowledgeDocs', id), payload);
    await recordAuditLog({
      action: 'CREATE_KNOWLEDGE_DOC',
      resourceType: 'knowledgeDoc',
      resourceId: id,
      details: `Uploaded ${payload.title} (${payload.docType})`,
    });
    return payload as KnowledgeDoc;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function updateKnowledgeDoc(
  docId: string,
  updates: Pick<KnowledgeDoc, 'title' | 'docType' | 'category' | 'extractedText' | 'summary' | 'sections' | 'tags' | 'visibility'>
): Promise<void> {
  const path = `knowledgeDocs/${docId}`;
  try {
    await updateDoc(doc(db, 'knowledgeDocs', docId), {
      title: clampStr(updates.title, 200),
      docType: updates.docType,
      category: updates.category,
      extractedText: clampStr(updates.extractedText, 120000),
      summary: clampStr(updates.summary, 2000),
      sections: clampList(updates.sections, 40),
      tags: clampList(updates.tags, 15),
      visibility: updates.visibility,
      updatedAt: serverTimestamp(),
    });
    await recordAuditLog({
      action: 'UPDATE_KNOWLEDGE_DOC',
      resourceType: 'knowledgeDoc',
      resourceId: docId,
      details: `Updated document ${updates.title}`,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function deleteKnowledgeDoc(docId: string, title: string): Promise<void> {
  const path = `knowledgeDocs/${docId}`;
  try {
    await deleteDoc(doc(db, 'knowledgeDocs', docId));
    await recordAuditLog({
      action: 'DELETE_KNOWLEDGE_DOC',
      resourceType: 'knowledgeDoc',
      resourceId: docId,
      details: `Deleted document ${title}`,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

// ================= SPARE PARTS PRODUCT CATALOG =================
export async function listProducts(uid: string): Promise<ProductCatalogItem[]> {
  const path = 'products';
  try {
    const [ownSnap, wsSnap] = await Promise.all([
      getDocs(query(collection(db, path), where('ownerId', '==', uid), limit(100))),
      getDocs(query(collection(db, path), where('visibility', '==', 'workspace'), limit(100))),
    ]);
    const map = new Map<string, ProductCatalogItem>();
    ownSnap.docs.forEach((d) => map.set(d.id, d.data() as ProductCatalogItem));
    wsSnap.docs.forEach((d) => map.set(d.id, d.data() as ProductCatalogItem));
    return Array.from(map.values()).sort((a, b) => getMillis(b.updatedAt) - getMillis(a.updatedAt));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

/**
 * Real-time bounded listener for workspace products (updates /shop and /admin instantaneously).
 * Caller MUST invoke only after authReady && user is signed in, and return unsubscribe on cleanup.
 */
export function subscribeWorkspaceProducts(
  onUpdate: (items: ProductCatalogItem[]) => void,
  onError?: (err: unknown) => void
): () => void {
  const path = 'products';
  const q = query(collection(db, path), where('visibility', '==', 'workspace'), limit(100));
  return onSnapshot(
    q,
    (snap) => {
      const items = snap.docs
        .map((d) => d.data() as ProductCatalogItem)
        .sort((a, b) => getMillis(b.updatedAt) - getMillis(a.updatedAt));
      onUpdate(items);
    },
    (err) => {
      if (onError) {
        onError(err);
      } else {
        handleFirestoreError(err, OperationType.LIST, path);
      }
    }
  );
}

/**
 * Public bounded listener for active storefront products only (used on Landing & public /shop before sign-in).
 */
export function subscribePublicActiveProducts(
  onUpdate: (items: ProductCatalogItem[]) => void,
  onError?: (err: unknown) => void
): () => void {
  const path = 'products';
  const q = query(
    collection(db, path),
    where('visibility', '==', 'workspace'),
    where('isActive', '==', true),
    limit(60)
  );
  return onSnapshot(
    q,
    (snap) => {
      const items = snap.docs
        .map((d) => d.data() as ProductCatalogItem)
        .sort((a, b) => getMillis(b.updatedAt) - getMillis(a.updatedAt));
      onUpdate(items);
    },
    (err) => {
      if (onError) {
        onError(err);
      } else {
        onUpdate([]);
      }
    }
  );
}

export async function createProduct(
  uid: string,
  input: Omit<ProductCatalogItem, 'productId' | 'ownerId' | 'createdAt' | 'updatedAt'>
): Promise<ProductCatalogItem> {
  const productId = makeSafeId('part');
  const path = `products/${productId}`;
  const payload = {
    productId,
    ownerId: uid,
    productName: clampStr(input.productName, 240) || 'Unnamed Spare Part',
    brand: clampStr(input.brand, 100),
    partNumber: clampStr(input.partNumber, 120) || 'N/A',
    oemNumber: clampStr(input.oemNumber, 120),
    modelNumber: clampStr(input.modelNumber, 120),
    category: input.category,
    specifications: clampStr(input.specifications, 4000),
    compatibleModels: clampList(input.compatibleModels, 30),
    compatibilityStatus: input.compatibilityStatus,
    productImage: clampStr(input.productImage, 1000),
    marketplace: input.marketplace,
    marketplaceProductId: clampStr(input.marketplaceProductId, 128),
    sellerName: clampStr(input.sellerName, 160),
    price: Math.max(0, Number(input.price) || 0),
    currency: clampStr(input.currency || 'THB', 10),
    stockStatus: input.stockStatus,
    stockQty: Math.max(0, Math.min(1000000, Math.floor(Number(input.stockQty) || 0))),
    shippingTerms: clampStr(input.shippingTerms, 300),
    sellerContact: clampStr(input.sellerContact, 200),
    rating: Math.max(0, Math.min(5, Number(input.rating) || 0)),
    reviewCount: Math.max(0, Math.floor(Number(input.reviewCount) || 0)),
    productUrl: clampStr(input.productUrl, 1000),
    affiliateUrl: clampStr(input.affiliateUrl, 1000),
    sourceType: input.sourceType,
    sourceReference: clampStr(input.sourceReference, 300),
    verifiedAt: clampStr(input.verifiedAt || new Date().toISOString(), 64),
    isActive: Boolean(input.isActive),
    visibility: input.visibility === 'workspace' ? 'workspace' : 'private',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  try {
    await setDoc(doc(db, 'products', productId), payload);
    await recordAuditLog({
      action: 'CREATE_PRODUCT',
      resourceType: 'product',
      resourceId: productId,
      details: `Added part ${payload.partNumber} (${payload.marketplace})`,
    });
    return payload as ProductCatalogItem;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function updateProduct(
  productId: string,
  updates: Omit<ProductCatalogItem, 'productId' | 'ownerId' | 'createdAt' | 'updatedAt'>
): Promise<void> {
  const path = `products/${productId}`;
  try {
    await updateDoc(doc(db, 'products', productId), {
      productName: clampStr(updates.productName, 240),
      brand: clampStr(updates.brand, 100),
      partNumber: clampStr(updates.partNumber, 120),
      oemNumber: clampStr(updates.oemNumber, 120),
      modelNumber: clampStr(updates.modelNumber, 120),
      category: updates.category,
      specifications: clampStr(updates.specifications, 4000),
      compatibleModels: clampList(updates.compatibleModels, 30),
      compatibilityStatus: updates.compatibilityStatus,
      productImage: clampStr(updates.productImage, 1000),
      marketplace: updates.marketplace,
      marketplaceProductId: clampStr(updates.marketplaceProductId, 128),
      sellerName: clampStr(updates.sellerName, 160),
      price: Math.max(0, Number(updates.price) || 0),
      currency: clampStr(updates.currency || 'THB', 10),
      stockStatus: updates.stockStatus,
      stockQty: Math.max(0, Math.min(1000000, Math.floor(Number(updates.stockQty) || 0))),
      shippingTerms: clampStr(updates.shippingTerms, 300),
      sellerContact: clampStr(updates.sellerContact, 200),
      rating: Math.max(0, Math.min(5, Number(updates.rating) || 0)),
      reviewCount: Math.max(0, Math.floor(Number(updates.reviewCount) || 0)),
      productUrl: clampStr(updates.productUrl, 1000),
      affiliateUrl: clampStr(updates.affiliateUrl, 1000),
      sourceType: updates.sourceType,
      sourceReference: clampStr(updates.sourceReference, 300),
      verifiedAt: clampStr(updates.verifiedAt || new Date().toISOString(), 64),
      isActive: Boolean(updates.isActive),
      visibility: updates.visibility,
      updatedAt: serverTimestamp(),
    });
    await recordAuditLog({
      action: 'UPDATE_PRODUCT',
      resourceType: 'product',
      resourceId: productId,
      details: `Updated spare part ${updates.partNumber}`,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function toggleProductActive(
  productId: string,
  isActive: boolean,
  partNumber: string
): Promise<void> {
  const path = `products/${productId}`;
  try {
    await updateDoc(doc(db, 'products', productId), {
      isActive: Boolean(isActive),
      stockStatus: isActive ? 'Active' : 'Inactive',
      updatedAt: serverTimestamp(),
    });
    await recordAuditLog({
      action: 'TOGGLE_PRODUCT_ACTIVE',
      resourceType: 'product',
      resourceId: productId,
      details: `Set ${partNumber} active=${isActive}`,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function deleteProduct(productId: string, partNumber: string): Promise<void> {
  const path = `products/${productId}`;
  try {
    await deleteDoc(doc(db, 'products', productId));
    await recordAuditLog({
      action: 'DELETE_PRODUCT',
      resourceType: 'product',
      resourceId: productId,
      details: `Deleted spare part ${partNumber}`,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

// ================= MAINTENANCE REPORTS =================
export async function listMaintenanceReports(uid: string, isAdmin: boolean): Promise<MaintenanceReport[]> {
  const path = 'maintenanceReports';
  try {
    const q = isAdmin
      ? query(collection(db, path), limit(100))
      : query(collection(db, path), where('ownerId', '==', uid), limit(100));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => d.data() as MaintenanceReport)
      .sort((a, b) => getMillis(b.updatedAt) - getMillis(a.updatedAt));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function createMaintenanceReport(
  uid: string,
  input: Omit<MaintenanceReport, 'reportId' | 'ownerId' | 'createdAt' | 'updatedAt'>
): Promise<MaintenanceReport> {
  const reportId = makeSafeId('rpt');
  const path = `maintenanceReports/${reportId}`;
  const payload = {
    reportId,
    ownerId: uid,
    reportType: input.reportType,
    reportDate: clampStr(input.reportDate, 40) || new Date().toISOString().slice(0, 10),
    location: clampStr(input.location, 200) || '-',
    technicianName: clampStr(input.technicianName, 120) || '-',
    equipmentName: clampStr(input.equipmentName, 200) || '-',
    equipmentModel: clampStr(input.equipmentModel, 120),
    reportedSymptom: clampStr(input.reportedSymptom, 3000),
    inspectionFindings: clampStr(input.inspectionFindings, 5000),
    rootCause: clampStr(input.rootCause, 3000),
    correctiveAction: clampStr(input.correctiveAction, 5000),
    testResults: clampStr(input.testResults, 3000),
    workStatus: input.workStatus,
    recommendations: clampStr(input.recommendations, 3000),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  try {
    await setDoc(doc(db, 'maintenanceReports', reportId), payload);
    await recordAuditLog({
      action: 'CREATE_MAINTENANCE_REPORT',
      resourceType: 'maintenanceReport',
      resourceId: reportId,
      details: `Created ${payload.reportType} for ${payload.equipmentName}`,
    });
    return payload as MaintenanceReport;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function updateMaintenanceReport(
  reportId: string,
  updates: Omit<MaintenanceReport, 'reportId' | 'ownerId' | 'createdAt' | 'updatedAt'>
): Promise<void> {
  const path = `maintenanceReports/${reportId}`;
  try {
    await updateDoc(doc(db, 'maintenanceReports', reportId), {
      reportType: updates.reportType,
      reportDate: clampStr(updates.reportDate, 40),
      location: clampStr(updates.location, 200),
      technicianName: clampStr(updates.technicianName, 120),
      equipmentName: clampStr(updates.equipmentName, 200),
      equipmentModel: clampStr(updates.equipmentModel, 120),
      reportedSymptom: clampStr(updates.reportedSymptom, 3000),
      inspectionFindings: clampStr(updates.inspectionFindings, 5000),
      rootCause: clampStr(updates.rootCause, 3000),
      correctiveAction: clampStr(updates.correctiveAction, 5000),
      testResults: clampStr(updates.testResults, 3000),
      workStatus: updates.workStatus,
      recommendations: clampStr(updates.recommendations, 3000),
      updatedAt: serverTimestamp(),
    });
    await recordAuditLog({
      action: 'UPDATE_MAINTENANCE_REPORT',
      resourceType: 'maintenanceReport',
      resourceId: reportId,
      details: `Updated report status to ${updates.workStatus}`,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function deleteMaintenanceReport(reportId: string, equipmentName: string): Promise<void> {
  const path = `maintenanceReports/${reportId}`;
  try {
    await deleteDoc(doc(db, 'maintenanceReports', reportId));
    await recordAuditLog({
      action: 'DELETE_MAINTENANCE_REPORT',
      resourceType: 'maintenanceReport',
      resourceId: reportId,
      details: `Deleted report for ${equipmentName}`,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

// ================= SAVED DIAGRAMS =================
export async function listDiagrams(uid: string): Promise<EngineeringDiagram[]> {
  const path = 'diagrams';
  try {
    const snap = await getDocs(query(collection(db, path), where('ownerId', '==', uid), limit(60)));
    return snap.docs
      .map((d) => d.data() as EngineeringDiagram)
      .sort((a, b) => getMillis(b.updatedAt) - getMillis(a.updatedAt));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function saveDiagram(
  uid: string,
  input: Omit<EngineeringDiagram, 'diagramId' | 'ownerId' | 'createdAt' | 'updatedAt'>
): Promise<EngineeringDiagram> {
  const diagramId = makeSafeId('dgm');
  const path = `diagrams/${diagramId}`;
  const payload = {
    diagramId,
    ownerId: uid,
    title: clampStr(input.title, 200) || 'Engineering Diagram',
    diagramType: input.diagramType,
    mermaidCode: clampStr(input.mermaidCode, 25000),
    notes: clampStr(input.notes, 2000),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  try {
    await setDoc(doc(db, 'diagrams', diagramId), payload);
    await recordAuditLog({
      action: 'SAVE_DIAGRAM',
      resourceType: 'diagram',
      resourceId: diagramId,
      details: `Saved ${payload.diagramType}: ${payload.title}`,
    });
    return payload as EngineeringDiagram;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function deleteDiagram(diagramId: string): Promise<void> {
  const path = `diagrams/${diagramId}`;
  try {
    await deleteDoc(doc(db, 'diagrams', diagramId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

// ================= ANALYSIS HISTORY =================
export async function listAnalysisHistory(uid: string): Promise<AnalysisRecord[]> {
  const path = 'analysisHistory';
  try {
    const snap = await getDocs(query(collection(db, path), where('ownerId', '==', uid), limit(40)));
    return snap.docs
      .map((d) => d.data() as AnalysisRecord)
      .sort((a, b) => getMillis(b.createdAt) - getMillis(a.createdAt));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function saveAnalysisRecord(
  uid: string,
  input: Omit<AnalysisRecord, 'analysisId' | 'ownerId' | 'createdAt'>
): Promise<AnalysisRecord> {
  const analysisId = makeSafeId('anl');
  const path = `analysisHistory/${analysisId}`;
  const payload = {
    analysisId,
    ownerId: uid,
    mode: input.mode,
    category: clampStr(input.category, 120) || 'General',
    title: clampStr(input.title, 200) || 'Engineering Analysis',
    inputSummary: clampStr(input.inputSummary, 4000),
    resultPayload: input.resultPayload,
    createdAt: serverTimestamp(),
  };
  try {
    await setDoc(doc(db, 'analysisHistory', analysisId), payload);
    return payload as AnalysisRecord;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

// ================= USER AI MEMORY PROFILE (users/{uid}/profile/memory) =================
export async function getUserMemoryProfile(
  uid: string,
  fallbackDisplayName: string
): Promise<UserMemoryProfile> {
  const path = `users/${uid}/profile/memory`;
  try {
    const ref = doc(db, 'users', uid, 'profile', 'memory');
    const snap = await getDoc(ref);
    if (snap.exists()) {
      return snap.data() as UserMemoryProfile;
    }
    return {
      uid,
      displayName: clampStr(fallbackDisplayName, 120) || 'ช่าง/วิศวกร',
      jobTitle: 'วิศวกร / ช่างเทคนิคหน้างาน',
      specialty: 'All-Discipline',
      responseStyle: 'step_by_step',
      managedAssets: '',
      notes: '',
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, path);
  }
}

export async function saveUserMemoryProfile(
  uid: string,
  input: Omit<UserMemoryProfile, 'uid' | 'createdAt' | 'updatedAt'>
): Promise<UserMemoryProfile> {
  const path = `users/${uid}/profile/memory`;
  try {
    const ref = doc(db, 'users', uid, 'profile', 'memory');
    const existingSnap = await getDoc(ref);
    const cleanData = {
      displayName: clampStr(input.displayName, 120) || 'ช่าง/วิศวกร',
      jobTitle: clampStr(input.jobTitle, 120),
      specialty: input.specialty,
      responseStyle: input.responseStyle,
      managedAssets: clampStr(input.managedAssets, 1000),
      notes: clampStr(input.notes, 1000),
    };
    if (existingSnap.exists()) {
      await updateDoc(ref, {
        ...cleanData,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        uid,
        ...cleanData,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    await recordAuditLog({
      action: 'SAVE_USER_MEMORY_PROFILE',
      resourceType: 'userMemoryProfile',
      resourceId: uid,
      details: `Updated AI persona profile (${cleanData.jobTitle} / ${cleanData.specialty})`,
    });
    return { uid, ...cleanData };
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

// ================= PRIVATE USER FIELD JOBS (users/{uid}/jobs/{jobId}) =================
export async function listUserJobs(uid: string): Promise<UserJobRecord[]> {
  const path = `users/${uid}/jobs`;
  try {
    const snap = await getDocs(
      query(collectionGroup(db, 'jobs'), where('assignedTo', '==', uid), limit(40))
    );
    return snap.docs
      .map((d) => d.data() as UserJobRecord)
      .sort((a, b) => getMillis(b.createdAt) - getMillis(a.createdAt));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function saveUserJob(
  uid: string,
  input: Omit<UserJobRecord, 'jobId' | 'ownerId' | 'assignedTo' | 'createdAt'>
): Promise<UserJobRecord> {
  const jobId = makeSafeId('job');
  const path = `users/${uid}/jobs/${jobId}`;
  const thumb =
    input.thumbnailDataUrl &&
    input.thumbnailDataUrl.length <= 59000 &&
    /^data:image\/(jpeg|png|webp);base64,/.test(input.thumbnailDataUrl)
      ? input.thumbnailDataUrl
      : '';
  const payload = {
    jobId,
    ownerId: uid,
    assignedTo: uid,
    discipline: input.discipline,
    title: clampStr(input.title, 200) || 'งานวิเคราะห์ภาพหน้างาน',
    userQuestion: clampStr(input.userQuestion, 3000),
    thumbnailDataUrl: thumb,
    operatingPrinciple: clampStr(input.operatingPrinciple, 4000),
    safetySummary: clampStr(input.safetySummary, 2000),
    resultPayload: input.resultPayload,
    createdAt: serverTimestamp(),
  };
  try {
    await setDoc(doc(db, 'users', uid, 'jobs', jobId), payload);
    return payload as UserJobRecord;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function deleteUserJob(uid: string, jobId: string): Promise<void> {
  const path = `users/${uid}/jobs/${jobId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'jobs', jobId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

// ================= CURATED VERIFIED KNOWLEDGE BASE (verified_knowledge) =================
export async function listVerifiedKnowledge(uid: string): Promise<VerifiedKnowledgeEntry[]> {
  const path = 'verified_knowledge';
  try {
    const [wsSnap, ownSnap] = await Promise.all([
      getDocs(query(collection(db, path), where('visibility', '==', 'workspace'), limit(80))),
      getDocs(query(collection(db, path), where('ownerId', '==', uid), limit(80))),
    ]);
    const map = new Map<string, VerifiedKnowledgeEntry>();
    wsSnap.docs.forEach((d) => map.set(d.id, d.data() as VerifiedKnowledgeEntry));
    ownSnap.docs.forEach((d) => map.set(d.id, d.data() as VerifiedKnowledgeEntry));
    return Array.from(map.values()).sort((a, b) => getMillis(b.updatedAt) - getMillis(a.updatedAt));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function createVerifiedKnowledge(
  uid: string,
  input: Omit<VerifiedKnowledgeEntry, 'id' | 'ownerId' | 'visibility' | 'createdAt' | 'updatedAt'>
): Promise<VerifiedKnowledgeEntry> {
  const id = makeSafeId('vk');
  const path = `verified_knowledge/${id}`;
  const cleanUrl = clampStr(input.referenceUrl, 1000);
  const resolvedLinkStatus =
    input.linkStatus || (cleanUrl ? 'unverified' : 'no-link');
  const payload = {
    id,
    ownerId: uid,
    verifiedByName: clampStr(input.verifiedByName, 120) || 'Engineer',
    verifiedBy: clampStr(input.verifiedBy || input.verifiedByName, 200) || 'Engineer',
    title: clampStr(input.title, 200) || 'Verified Engineering Note',
    discipline: input.discipline,
    knowledgeType: input.knowledgeType,
    sourceType: input.sourceType || 'ตรวจวัดหน้างานจริง (Field Verified)',
    referenceTitle: clampStr(input.referenceTitle, 240),
    referenceUrl: cleanUrl,
    linkStatus: resolvedLinkStatus,
    lastCheckedAt: clampStr(input.lastCheckedAt, 64),
    systemOrBuilding: clampStr(input.systemOrBuilding, 160) || 'ทั่วไป',
    content: clampStr(input.content, 20000) || '-',
    keySpecs: clampStr(input.keySpecs, 4000),
    mermaidCode: clampStr(input.mermaidCode, 15000),
    safetyNotes: clampStr(input.safetyNotes, 3000),
    tags: clampList(input.tags, 15),
    verifiedDate: clampStr(input.verifiedDate, 40) || new Date().toISOString().slice(0, 10),
    visibility: 'workspace' as const,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  try {
    await setDoc(doc(db, 'verified_knowledge', id), payload);
    await recordAuditLog({
      action: 'CREATE_VERIFIED_KNOWLEDGE',
      resourceType: 'verifiedKnowledge',
      resourceId: id,
      details: `Verified [${payload.discipline}] ${payload.title} (${payload.systemOrBuilding})`,
    });
    return payload as VerifiedKnowledgeEntry;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function updateVerifiedKnowledge(
  id: string,
  updates: Omit<VerifiedKnowledgeEntry, 'id' | 'ownerId' | 'visibility' | 'createdAt' | 'updatedAt'>
): Promise<void> {
  const path = `verified_knowledge/${id}`;
  const cleanUrl = clampStr(updates.referenceUrl, 1000);
  const resolvedLinkStatus =
    updates.linkStatus || (cleanUrl ? 'unverified' : 'no-link');
  try {
    await updateDoc(doc(db, 'verified_knowledge', id), {
      verifiedByName: clampStr(updates.verifiedByName, 120) || 'Admin',
      verifiedBy: clampStr(updates.verifiedBy || updates.verifiedByName, 200) || 'Admin',
      title: clampStr(updates.title, 200) || 'Verified Engineering Note',
      discipline: updates.discipline,
      knowledgeType: updates.knowledgeType,
      sourceType: updates.sourceType || 'ตรวจวัดหน้างานจริง (Field Verified)',
      referenceTitle: clampStr(updates.referenceTitle, 240),
      referenceUrl: cleanUrl,
      linkStatus: resolvedLinkStatus,
      lastCheckedAt: clampStr(updates.lastCheckedAt, 64),
      systemOrBuilding: clampStr(updates.systemOrBuilding, 160) || 'ทั่วไป',
      content: clampStr(updates.content, 20000) || '-',
      keySpecs: clampStr(updates.keySpecs, 4000),
      mermaidCode: clampStr(updates.mermaidCode, 15000),
      safetyNotes: clampStr(updates.safetyNotes, 3000),
      tags: clampList(updates.tags, 15),
      verifiedDate: clampStr(updates.verifiedDate, 40) || new Date().toISOString().slice(0, 10),
      updatedAt: serverTimestamp(),
    });
    await recordAuditLog({
      action: 'UPDATE_VERIFIED_KNOWLEDGE',
      resourceType: 'verifiedKnowledge',
      resourceId: id,
      details: `Updated verified knowledge [${updates.discipline}] ${updates.title}`,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function deleteVerifiedKnowledge(id: string, title: string): Promise<void> {
  const path = `verified_knowledge/${id}`;
  try {
    await deleteDoc(doc(db, 'verified_knowledge', id));
    await recordAuditLog({
      action: 'DELETE_VERIFIED_KNOWLEDGE',
      resourceType: 'verifiedKnowledge',
      resourceId: id,
      details: `Deleted verified knowledge ${title}`,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

// ================= ADMIN AD BANNER SETTINGS (site_settings/ads) =================
export const DEFAULT_AD_BANNER_SETTINGS: AdBannerSettings = {
  settingId: 'ads',
  enabled: false,
  sponsorLabel: 'พื้นที่ผู้สนับสนุน / พันธมิตรงานช่าง',
  title: 'โปรโมชันเครื่องมือวัดและอุปกรณ์ความปลอดภัยหน้างาน',
  description: 'พื้นที่โฆษณาสำหรับแบรนด์เครื่องมือช่าง ตัวแทนจำหน่าย หรือพาร์ทเนอร์วิศวกรรม (เปิด/ปิดและแก้ไขได้จากหน้า /admin)',
  ctaLabel: 'ดูรายละเอียด',
  targetUrl: '',
  imageUrl: '',
  updatedBy: '',
};

export function subscribeAdSettings(
  onUpdate: (settings: AdBannerSettings) => void,
  onError?: (err: unknown) => void
): () => void {
  const path = 'site_settings/ads';
  const ref = doc(db, 'site_settings', 'ads');
  return onSnapshot(
    ref,
    (snap) => {
      if (snap.exists()) {
        onUpdate({
          ...DEFAULT_AD_BANNER_SETTINGS,
          ...(snap.data() as Partial<AdBannerSettings>),
        });
      } else {
        onUpdate(DEFAULT_AD_BANNER_SETTINGS);
      }
    },
    (err) => {
      if (onError) {
        onError(err);
      } else {
        onUpdate(DEFAULT_AD_BANNER_SETTINGS);
      }
    }
  );
}

export async function saveAdSettings(
  input: Omit<AdBannerSettings, 'settingId' | 'updatedAt'>,
): Promise<AdBannerSettings> {
  const path = 'site_settings/ads';
  const payload = {
    settingId: 'ads',
    enabled: Boolean(input.enabled),
    sponsorLabel: clampStr(input.sponsorLabel, 80),
    title: clampStr(input.title, 160),
    description: clampStr(input.description, 400),
    ctaLabel: clampStr(input.ctaLabel, 60),
    targetUrl: clampStr(input.targetUrl, 1000),
    imageUrl: clampStr(input.imageUrl, 1000),
    updatedBy: clampStr(input.updatedBy, 200),
    updatedAt: serverTimestamp(),
  };
  try {
    await setDoc(doc(db, 'site_settings', 'ads'), payload);
    await recordAuditLog({
      action: 'UPDATE_AD_SETTINGS',
      resourceType: 'siteSettings',
      resourceId: 'ads',
      details: `Updated Ad Banner Slot (enabled=${payload.enabled})`,
    });
    return payload as AdBannerSettings;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

// ================= ADMIN EDITABLE BLOCKS & 5-BRANCH SPECIAL TOOLS (site_settings/vision_hub) =================
export function subscribeVisionHubConfig(
  onUpdate: (config: VisionHubConfig) => void,
  onError?: (err: unknown) => void
): () => void {
  const ref = doc(db, 'site_settings', 'vision_hub');
  return onSnapshot(
    ref,
    (snap) => {
      if (snap.exists()) {
        onUpdate(mergeVisionHubConfig(snap.data() as Partial<VisionHubConfig>));
      } else {
        onUpdate(DEFAULT_VISION_HUB_CONFIG);
      }
    },
    (err) => {
      if (onError) {
        onError(err);
      } else {
        onUpdate(DEFAULT_VISION_HUB_CONFIG);
      }
    }
  );
}

export async function saveVisionHubConfig(
  input: Omit<VisionHubConfig, 'settingId' | 'updatedAt'>
): Promise<VisionHubConfig> {
  const path = 'site_settings/vision_hub';
  const merged = mergeVisionHubConfig({
    ...input,
    settingId: 'vision_hub',
  });

  const cleanBranches = {} as Record<TriageDisciplineCode, DisciplineBlockConfig>;
  for (const code of ALL_TRIAGE_DISCIPLINES) {
    const b = merged.branches[code];
    cleanBranches[code] = {
      code,
      titleTh: clampStr(b.titleTh, 160) || DEFAULT_VISION_HUB_CONFIG.branches[code].titleTh,
      subtitleTh: clampStr(b.subtitleTh, 400),
      safetyWarningTh:
        clampStr(b.safetyWarningTh, 1200) ||
        DEFAULT_VISION_HUB_CONFIG.branches[code].safetyWarningTh,
      diagramGuideTh: clampStr(b.diagramGuideTh, 1200),
      suggestedQuestions: clampList(b.suggestedQuestions, 15).map((q) => q.slice(0, 300)),
      specialTool: {
        enabled: Boolean(b.specialTool.enabled),
        slotTitle:
          clampStr(b.specialTool.slotTitle, 200) ||
          DEFAULT_VISION_HUB_CONFIG.branches[code].specialTool.slotTitle,
        slotDescription: clampStr(b.specialTool.slotDescription, 600),
        buttonLabel:
          clampStr(b.specialTool.buttonLabel, 100) ||
          DEFAULT_VISION_HUB_CONFIG.branches[code].specialTool.buttonLabel,
        toolUrl: clampStr(b.specialTool.toolUrl, 1000),
        queryParamCode: clampStr(b.specialTool.queryParamCode, 40) || 'code',
        queryParamSymptom: clampStr(b.specialTool.queryParamSymptom, 40) || 'symptom',
        queryParamContext: clampStr(b.specialTool.queryParamContext, 40) || 'context',
        statusNote: clampStr(b.specialTool.statusNote, 400),
      },
    };
  }

  const payload = {
    settingId: 'vision_hub' as const,
    hubTitleTh: clampStr(merged.hubTitleTh, 200) || DEFAULT_VISION_HUB_CONFIG.hubTitleTh,
    hubSubtitleTh: clampStr(merged.hubSubtitleTh, 600),
    photoGuideTh: clampStr(merged.photoGuideTh, 1200),
    diagramGuideGeneralTh: clampStr(merged.diagramGuideGeneralTh, 1200),
    qualityGateNoteTh: clampStr(merged.qualityGateNoteTh, 1200),
    branches: cleanBranches,
    updatedBy: clampStr(input.updatedBy, 200),
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, 'site_settings', 'vision_hub'), payload);
    void recordAuditLog({
      action: 'UPDATE_VISION_HUB_BLOCKS',
      resourceType: 'siteSettings',
      resourceId: 'vision_hub',
      details: 'Updated Admin Editable Blocks & 5-branch Special Tool settings',
    }).catch(() => undefined);
    return payload as VisionHubConfig;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

// ================= PERSONAL STORE ORDERS (personal_orders) =================
export async function createPersonalOrder(input: {
  productId: string;
  productName: string;
  partNumber: string;
  unitPrice: number;
  quantity: number;
  buyerName: string;
  buyerPhone: string;
  buyerNote: string;
}): Promise<PersonalOrder> {
  const orderId = makeSafeId('ord');
  const path = `personal_orders/${orderId}`;
  const safeQty = Math.max(1, Math.min(10000, Math.floor(Number(input.quantity) || 1)));
  const safeUnitPrice = Math.max(0, Math.min(100000000, Number(input.unitPrice) || 0));
  const safeTotal = Math.max(0, Math.min(1000000000, safeUnitPrice * safeQty));
  const buyerUid = auth.currentUser?.uid ? auth.currentUser.uid : 'guest';

  const payload = {
    orderId,
    productId: clampStr(input.productId, 128),
    productName: clampStr(input.productName, 240) || 'Personal Store Item',
    partNumber: clampStr(input.partNumber, 120) || 'N/A',
    unitPrice: safeUnitPrice,
    quantity: safeQty,
    totalAmount: safeTotal,
    buyerName: clampStr(input.buyerName, 120) || 'ลูกค้า',
    buyerPhone: clampStr(input.buyerPhone, 40) || '-',
    buyerNote: clampStr(input.buyerNote, 1000),
    buyerUid,
    status: 'รอติดต่อ' as const,
    stockDeducted: false,
    stockDeductedAt: '',
    adminNote: '',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, 'personal_orders', orderId), payload);
    return payload as PersonalOrder;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export function subscribePersonalOrdersAdmin(
  onUpdate: (orders: PersonalOrder[]) => void,
  onError?: (err: unknown) => void
): () => void {
  const path = 'personal_orders';
  const q = query(collection(db, path), limit(100));
  return onSnapshot(
    q,
    (snap) => {
      const items = snap.docs
        .map((d) => d.data() as PersonalOrder)
        .sort((a, b) => getMillis(b.createdAt) - getMillis(a.createdAt));
      onUpdate(items);
    },
    (err) => {
      if (onError) {
        onError(err);
      } else {
        handleFirestoreError(err, OperationType.LIST, path);
      }
    }
  );
}

export async function updatePersonalOrderStatusAdmin(
  orderId: string,
  status: PersonalOrderStatus,
  adminNote: string
): Promise<void> {
  const path = `personal_orders/${orderId}`;
  try {
    await updateDoc(doc(db, 'personal_orders', orderId), {
      status,
      adminNote: clampStr(adminNote, 1000),
      updatedAt: serverTimestamp(),
    });
    void recordAuditLog({
      action: 'UPDATE_PERSONAL_ORDER_STATUS',
      resourceType: 'personalOrder',
      resourceId: orderId,
      details: `Updated order ${orderId} status to ${status}`,
    }).catch(() => undefined);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function confirmOrderAndDeductStockAdmin(
  orderId: string
): Promise<{ nextStockQty: number; nextStatus: PersonalOrderStatus; productName: string }> {
  const path = `personal_orders/${orderId}`;
  try {
    const result = await runTransaction(db, async (tx) => {
      const orderRef = doc(db, 'personal_orders', orderId);
      const orderSnap = await tx.get(orderRef);
      if (!orderSnap.exists()) {
        throw new Error('ไม่พบคำสั่งซื้อนี้ในระบบ');
      }
      const order = orderSnap.data() as PersonalOrder;

      const productRef = doc(db, 'products', order.productId);
      const productSnap = await tx.get(productRef);
      if (!productSnap.exists()) {
        throw new Error('ไม่พบรายการสินค้าในคลัง (อาจถูกลบออกไปแล้ว)');
      }
      const product = productSnap.data() as ProductCatalogItem;
      const currentStock = typeof product.stockQty === 'number' ? product.stockQty : 0;

      const calc = calculatePostOrderStock(currentStock, order.quantity, Boolean(order.stockDeducted));
      if (!calc.ok) {
        throw new Error(calc.reason || 'ไม่สามารถตัดสต็อกได้');
      }

      const nextStatus: PersonalOrderStatus =
        order.status === 'รอติดต่อ' ? 'กำลังจัดส่ง' : order.status;

      tx.update(productRef, {
        stockQty: calc.nextStockQty,
        stockStatus: calc.nextStockStatus,
        updatedAt: serverTimestamp(),
      });

      tx.update(orderRef, {
        status: nextStatus,
        stockDeducted: true,
        stockDeductedAt: new Date().toISOString(),
        updatedAt: serverTimestamp(),
      });

      return {
        nextStockQty: calc.nextStockQty,
        nextStatus,
        productName: product.productName,
      };
    });

    void recordAuditLog({
      action: 'DEDUCT_STOCK_PERSONAL_ORDER',
      resourceType: 'personalOrder',
      resourceId: orderId,
      details: `Confirmed order ${orderId} & deducted stock for ${result.productName} (remaining=${result.nextStockQty})`,
    }).catch(() => undefined);

    return result;
  } catch (err) {
    if (err instanceof Error && !err.message.startsWith('{')) {
      throw err;
    }
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function deletePersonalOrderAdmin(orderId: string): Promise<void> {
  const path = `personal_orders/${orderId}`;
  try {
    await deleteDoc(doc(db, 'personal_orders', orderId));
    void recordAuditLog({
      action: 'DELETE_PERSONAL_ORDER',
      resourceType: 'personalOrder',
      resourceId: orderId,
      details: `Deleted personal order ${orderId}`,
    }).catch(() => undefined);
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

// ================= PRODUCT CLICK ANALYTICS (product_clicks) =================
const lastClickSentMap = new Map<string, number>();

export async function recordProductClick(
  item: Pick<ProductCatalogItem, 'productId' | 'productName' | 'partNumber' | 'marketplace'>
): Promise<void> {
  if (!item.productId) return;
  const now = Date.now();
  const lastMs = lastClickSentMap.get(item.productId) || 0;
  if (now - lastMs < 2_000) return;
  lastClickSentMap.set(item.productId, now);

  const clickId = makeSafeId('clk');
  const actorUid = auth.currentUser?.uid ? auth.currentUser.uid : 'guest';
  try {
    await setDoc(doc(db, 'product_clicks', clickId), {
      clickId,
      productId: clampStr(item.productId, 128),
      productName: clampStr(item.productName, 240) || 'Product',
      partNumber: clampStr(item.partNumber, 120) || 'N/A',
      channel: item.marketplace,
      actorUid,
      createdAt: serverTimestamp(),
    });
  } catch {
    // Non-blocking analytics capture: never block outbound marketplace navigation
  }
}

export async function listProductClicksAdmin(maxCount = 500): Promise<ProductClickEvent[]> {
  const path = 'product_clicks';
  try {
    const snap = await getDocs(query(collection(db, path), limit(maxCount)));
    return snap.docs
      .map((d) => d.data() as ProductClickEvent)
      .sort((a, b) => getMillis(b.createdAt) - getMillis(a.createdAt));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export function getMillis(ts: unknown): number {
  if (!ts) return 0;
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

export function formatThaiDateTime(ts: unknown): string {
  const ms = getMillis(ts);
  if (!ms) return '-';
  return new Date(ms).toLocaleString('th-TH', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}
