const SPARE_PART_STORE_BASE_URL = 'https://web-staging-del.pages.dev/';

export function buildSparePartStoreUrl(partName: string): string {
  return `${SPARE_PART_STORE_BASE_URL}?part=${encodeURIComponent(partName.trim())}`;
}
