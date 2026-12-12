export interface AssetItem {
  assetId: string; name: string; location: string; lastServiceDate?: string;
}
export interface InventoryPart {
  partCode: string; name: string; stockQty: number; reorderPoint: number; unit: string;
}
export function buildAssetQrUrl(baseUrl: string, assetId: string) {
  const url = new URL(baseUrl);
  url.searchParams.set("asset_id", assetId);
  return url.toString();
}
export function consumePartStock(parts: InventoryPart[], partCode: string, usedQty: number) {
  return parts.map(p => {
    if (p.partCode !== partCode) return p;
    const nextQty = Math.max(0, p.stockQty - Math.max(0, usedQty));
    return { ...p, stockQty: nextQty };
  });
}
export function getLowStockParts(parts: InventoryPart[]) {
  return parts.filter(p => p.stockQty <= p.reorderPoint);
}
