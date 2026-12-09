import test from 'node:test';
import assert from 'node:assert/strict';
import {
  deleteAppRegistryItem,
  filterVisibleRegistryApps,
  INITIAL_APPS_REGISTRY,
  isAppVisibleToPublic,
  upsertAppRegistryItem,
} from './appsRegistryLogic';
import { computeResizedDimensions, formatFileSize } from './imageCompressor';

test('Apps_Registry hides Owner-Only and In Progress apps from public visitors', () => {
  const publicApps = filterVisibleRegistryApps(INITIAL_APPS_REGISTRY, false);
  const ownerApps = filterVisibleRegistryApps(INITIAL_APPS_REGISTRY, true);

  assert.ok(ownerApps.length > publicApps.length);
  for (const app of publicApps) {
    assert.equal(app.Visibility, 'สาธารณะ');
    assert.notEqual(app.Badge_Text.trim().toLowerCase(), 'in progress');
  }

  assert.equal(
    isAppVisibleToPublic({
      ...INITIAL_APPS_REGISTRY[0],
      Visibility: 'สาธารณะ',
      Badge_Text: 'In Progress',
    }),
    false
  );
});

test('Apps_Registry supports adding, editing, and deleting apps with URL validation', () => {
  const invalid = upsertAppRegistryItem(INITIAL_APPS_REGISTRY, {
    Title: 'Test App',
    Category: 'AI & Code',
    Description: 'Valid description for testing',
    Live_URL: 'javascript:alert(1)',
    Pricing_Model: 'ฟรี',
    Monthly_Price: 0,
    Yearly_Price: 0,
    Buyout_Price: 0,
    Visibility: 'สาธารณะ',
    Badge_Text: 'พร้อมใช้งาน',
  });
  assert.equal(invalid.ok, false);

  const added = upsertAppRegistryItem(INITIAL_APPS_REGISTRY, {
    Title: 'Smart Solar Monitor',
    Category: 'เครื่องมือช่าง',
    Description: 'ติดตามกำลังผลิตแผงโซลาร์และแจ้งเตือนอินเวอร์เตอร์แบบเรียลไทม์',
    Live_URL: 'https://solar-monitor.pages.dev',
    Pricing_Model: 'เช่ารายเดือน-รายปี',
    Monthly_Price: 990,
    Yearly_Price: 9900,
    Buyout_Price: 12000,
    Visibility: 'สาธารณะ',
    Badge_Text: 'พร้อมใช้งาน',
  });
  assert.equal(added.ok, true);
  assert.ok(added.saved);
  assert.equal(added.items.length, INITIAL_APPS_REGISTRY.length + 1);

  const removed = deleteAppRegistryItem(added.items, added.saved!.App_ID);
  assert.equal(removed.length, INITIAL_APPS_REGISTRY.length);
});

test('imageCompressor computes aspect-preserving dimensions capped at 1024px and formats sizes', () => {
  assert.deepEqual(computeResizedDimensions(4000, 3000, 1024, 1024), {
    width: 1024,
    height: 768,
  });
  assert.deepEqual(computeResizedDimensions(600, 800, 1024, 1024), {
    width: 600,
    height: 800,
  });
  assert.equal(formatFileSize(512), '512 B');
  assert.equal(formatFileSize(150 * 1024), '150 KB');
  assert.equal(formatFileSize(2 * 1024 * 1024), '2.00 MB');
});
