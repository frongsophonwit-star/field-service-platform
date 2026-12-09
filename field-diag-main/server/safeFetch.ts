import dns from 'dns/promises';
import net from 'net';

export type ServerLinkStatus = 'verified' | 'unverified' | 'broken' | 'no-link';

export interface ReferenceLinkCheckResult {
  validFormat: boolean;
  linkStatus: ServerLinkStatus;
  httpStatus: number | null;
  finalUrl: string;
  checkedAt: string;
  message: string;
}

export interface ProductMetadataFetchResult {
  fetched: boolean;
  blocked: boolean;
  title: string;
  description: string;
  imageUrl: string;
  finalUrl: string;
  message: string;
}

function isBlockedIpv4(ip: string): boolean {
  const parts = ip.split('.').map(Number);
  if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) {
    return true;
  }
  const [a, b] = parts;
  if (a === 0 || a === 10 || a === 127) return true; // 0.0.0.0/8, 10.0.0.0/8, 127.0.0.0/8
  if (a === 100 && b >= 64 && b <= 127) return true; // Carrier-grade NAT 100.64.0.0/10
  if (a === 169 && b === 254) return true; // Link-local & Cloud Metadata 169.254.0.0/16
  if (a === 172 && b >= 16 && b <= 31) return true; // Private 172.16.0.0/12
  if (a === 192 && b === 168) return true; // Private 192.168.0.0/16
  if (a === 192 && b === 0) return true; // IETF protocol / TEST-NET-1
  if (a === 198 && (b === 18 || b === 19)) return true; // Benchmarking 198.18.0.0/15
  if (a >= 224) return true; // Multicast & Reserved
  return false;
}

function isBlockedIp(ip: string): boolean {
  const normalized = ip.trim().toLowerCase();
  const ver = net.isIP(normalized);
  if (ver === 4) {
    return isBlockedIpv4(normalized);
  }
  if (ver === 6) {
    if (normalized === '::1' || normalized === '::') return true;
    // IPv4-mapped IPv6 (e.g. ::ffff:127.0.0.1)
    if (normalized.startsWith('::ffff:')) {
      const mapped = normalized.slice(7);
      if (net.isIP(mapped) === 4) return isBlockedIpv4(mapped);
    }
    if (
      normalized.startsWith('fc') ||
      normalized.startsWith('fd') ||
      normalized.startsWith('fe8') ||
      normalized.startsWith('fe9') ||
      normalized.startsWith('fea') ||
      normalized.startsWith('feb') ||
      normalized.startsWith('ff')
    ) {
      return true;
    }
    return false;
  }
  return true;
}

/**
 * Validates that a user-supplied URL is a public HTTPS URL with non-private DNS resolution.
 */
export async function validatePublicHttpsUrl(
  rawUrl: string
): Promise<{ ok: true; url: URL } | { ok: false; reason: string }> {
  const trimmed = rawUrl.trim();
  if (!trimmed || trimmed.length > 1000) {
    return { ok: false, reason: 'URL ว่างหรือยาวเกินกำหนด (สูงสุด 1,000 ตัวอักษร)' };
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { ok: false, reason: 'รูปแบบ URL ไม่ถูกต้อง กรุณาขึ้นต้นด้วย https://' };
  }

  if (parsed.protocol !== 'https:') {
    return { ok: false, reason: 'อนุญาตเฉพาะลิงก์ที่ขึ้นต้นด้วย https:// เท่านั้นเพื่อความปลอดภัย' };
  }

  if (parsed.username || parsed.password) {
    return { ok: false, reason: 'ไม่อนุญาตให้ฝังชื่อผู้ใช้หรือรหัสผ่านใน URL' };
  }

  const host = parsed.hostname.toLowerCase();
  if (
    !host ||
    host === 'localhost' ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    host.endsWith('.localhost')
  ) {
    return { ok: false, reason: 'ไม่อนุญาตให้เชื่อมต่อโฮสต์ภายในหรือ Localhost' };
  }

  if (net.isIP(host)) {
    if (isBlockedIp(host)) {
      return { ok: false, reason: 'ไม่อนุญาตให้เชื่อมต่อ IP เครือข่ายภายใน' };
    }
    return { ok: true, url: parsed };
  }

  try {
    const records = await dns.lookup(host, { all: true });
    if (!records || records.length === 0) {
      return { ok: false, reason: 'ไม่พบโดเมนปลายทางในระบบ DNS' };
    }
    for (const rec of records) {
      if (isBlockedIp(rec.address)) {
        return { ok: false, reason: 'โดเมนปลายทางชี้ไปยังเครือข่ายภายในซึ่งถูกจำกัดการเข้าถึง' };
      }
    }
    return { ok: true, url: parsed };
  } catch {
    return { ok: false, reason: 'ไม่สามารถค้นหาที่อยู่โดเมน (DNS Lookup Failed)' };
  }
}

async function fetchWithSafeRedirects(
  startUrl: string,
  method: 'HEAD' | 'GET',
  timeoutMs = 6000,
  maxRedirects = 3
): Promise<{ response: Response; finalUrl: string }> {
  let currentUrl = startUrl;
  for (let hop = 0; hop <= maxRedirects; hop++) {
    const check = await validatePublicHttpsUrl(currentUrl);
    if (!check.ok) {
      throw new Error(check.reason);
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    let res: Response;
    try {
      res = await fetch(check.url.toString(), {
        method,
        redirect: 'manual',
        signal: controller.signal,
        headers: {
          'User-Agent':
            'Mozilla/5.0 (compatible; EngHelperLinkVerifier/1.0; +https://enghelper.app)',
          Accept: method === 'GET' ? 'text/html,application/xhtml+xml,*/*;q=0.8' : '*/*',
          ...(method === 'GET' ? { Range: 'bytes=0-131072' } : {}),
        },
      });
    } finally {
      clearTimeout(timer);
    }

    if (res.status >= 300 && res.status < 400) {
      const location = res.headers.get('location');
      if (!location || hop === maxRedirects) {
        return { response: res, finalUrl: currentUrl };
      }
      try {
        currentUrl = new URL(location, currentUrl).toString();
      } catch {
        throw new Error('Redirect URL ปลายทางไม่ถูกต้อง');
      }
      continue;
    }

    return { response: res, finalUrl: currentUrl };
  }

  throw new Error('มีการเปลี่ยนเส้นทาง (Redirect) มากเกินกำหนด');
}

export async function checkReferenceLink(rawUrl: string): Promise<ReferenceLinkCheckResult> {
  const checkedAt = new Date().toISOString();
  const trimmed = (rawUrl || '').trim();
  if (!trimmed) {
    return {
      validFormat: true,
      linkStatus: 'no-link',
      httpStatus: null,
      finalUrl: '',
      checkedAt,
      message: 'ไม่ได้ระบุลิงก์แหล่งอ้างอิง (no-link)',
    };
  }

  const check = await validatePublicHttpsUrl(trimmed);
  if (!check.ok) {
    return {
      validFormat: false,
      linkStatus: 'broken',
      httpStatus: null,
      finalUrl: trimmed,
      checkedAt,
      message: check.reason,
    };
  }

  try {
    let { response, finalUrl } = await fetchWithSafeRedirects(check.url.toString(), 'HEAD', 5500);

    // Some sites block HEAD with 405/403/501 — retry lightweight GET once
    if ([403, 405, 501].includes(response.status)) {
      const retry = await fetchWithSafeRedirects(finalUrl, 'GET', 5500);
      response = retry.response;
      finalUrl = retry.finalUrl;
      await response.body?.cancel().catch(() => null);
    }

    if (response.status >= 200 && response.status < 300) {
      return {
        validFormat: true,
        linkStatus: 'verified',
        httpStatus: response.status,
        finalUrl,
        checkedAt,
        message: `ตรวจสอบผ่านแล้ว (HTTPS · HTTP ${response.status})`,
      };
    }

    if ([401, 403, 429].includes(response.status)) {
      return {
        validFormat: true,
        linkStatus: 'unverified',
        httpStatus: response.status,
        finalUrl,
        checkedAt,
        message: `รูปแบบ https:// ถูกต้อง แต่เว็บปลายทางจำกัดบอทตรวจอัตโนมัติ (HTTP ${response.status}) กรุณาเปิดตรวจด้วยตนเอง`,
      };
    }

    return {
      validFormat: true,
      linkStatus: 'broken',
      httpStatus: response.status,
      finalUrl,
      checkedAt,
      message: `ไม่พบหน้าเว็บปลายทางหรือเซิร์ฟเวอร์ตอบกลับผิดพลาด (HTTP ${response.status})`,
    };
  } catch (err) {
    const msg =
      err instanceof Error && err.name === 'AbortError'
        ? 'หมดเวลาเชื่อมต่อปลายทาง (Timeout)'
        : err instanceof Error
          ? err.message
          : 'ไม่สามารถเข้าถึงลิงก์ปลายทางได้';
    return {
      validFormat: true,
      linkStatus: 'broken',
      httpStatus: null,
      finalUrl: trimmed,
      checkedAt,
      message: msg,
    };
  }
}

function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/\s+/g, ' ')
    .trim();
}

function extractMetaContent(html: string, keys: string[]): string {
  for (const key of keys) {
    const escaped = key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const patterns = [
      new RegExp(`<meta[^>]+(?:property|name)=["']${escaped}["'][^>]+content=["']([^"']{1,1200})["']`, 'i'),
      new RegExp(`<meta[^>]+content=["']([^"']{1,1200})["'][^>]+(?:property|name)=["']${escaped}["']`, 'i'),
    ];
    for (const re of patterns) {
      const m = html.match(re);
      if (m?.[1]) return decodeHtmlEntities(m[1]);
    }
  }
  return '';
}

async function readBoundedText(response: Response, maxBytes = 200_000): Promise<string> {
  if (!response.body) return '';
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (total < maxBytes) {
      const { done, value } = await reader.read();
      if (done || !value) break;
      chunks.push(value);
      total += value.byteLength;
    }
  } finally {
    await reader.cancel().catch(() => null);
  }
  const merged = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    merged.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return new TextDecoder('utf-8', { fatal: false }).decode(merged);
}

export async function fetchProductUrlMetadata(rawUrl: string): Promise<ProductMetadataFetchResult> {
  const check = await validatePublicHttpsUrl(rawUrl);
  if (!check.ok) {
    return {
      fetched: false,
      blocked: true,
      title: '',
      description: '',
      imageUrl: '',
      finalUrl: rawUrl,
      message: check.reason,
    };
  }

  try {
    const { response, finalUrl } = await fetchWithSafeRedirects(check.url.toString(), 'GET', 6500);
    if (!response.ok) {
      await response.body?.cancel().catch(() => null);
      return {
        fetched: false,
        blocked: true,
        title: '',
        description: '',
        imageUrl: '',
        finalUrl,
        message: `เว็บปลายทางไม่อนุญาตให้ดึงข้อมูลอัตโนมัติ (HTTP ${response.status}) กรุณาวาง URL รูปภาพและกรอกชื่อสินค้าด้วยตนเอง`,
      };
    }

    const html = await readBoundedText(response, 220_000);
    const ogTitle = extractMetaContent(html, ['og:title', 'twitter:title']);
    const titleTagMatch = html.match(/<title[^>]*>([^<]{1,400})<\/title>/i);
    const title = (ogTitle || (titleTagMatch?.[1] ? decodeHtmlEntities(titleTagMatch[1]) : '')).slice(0, 240);
    const description = extractMetaContent(html, ['og:description', 'description', 'twitter:description']).slice(0, 500);
    const rawImage = extractMetaContent(html, ['og:image', 'og:image:secure_url', 'twitter:image']);

    let safeImageUrl = '';
    if (rawImage) {
      try {
        const resolvedImg = new URL(rawImage, finalUrl).toString();
        const imgCheck = await validatePublicHttpsUrl(resolvedImg);
        if (imgCheck.ok) {
          safeImageUrl = imgCheck.url.toString().slice(0, 1000);
        }
      } catch {
        safeImageUrl = '';
      }
    }

    const looksBlocked =
      (!title && !safeImageUrl) ||
      /captcha|verify you are human|access denied|robot check/i.test(title);

    if (looksBlocked) {
      return {
        fetched: false,
        blocked: true,
        title: '',
        description: '',
        imageUrl: '',
        finalUrl,
        message:
          'เว็บปลายทางป้องกันการดึงข้อมูลอัตโนมัติ (Anti-Bot/SPA) กรุณาวาง URL รูปสินค้าและกรอกรายละเอียดเอง',
      };
    }

    return {
      fetched: true,
      blocked: false,
      title,
      description,
      imageUrl: safeImageUrl,
      finalUrl,
      message: safeImageUrl
        ? 'ดึงรูปภาพและข้อมูลสินค้าเบื้องต้นสำเร็จ กรุณาตรวจสอบก่อนบันทึก'
        : 'ดึงชื่อสินค้าได้บางส่วน แต่ไม่พบรูปภาพจากเว็บปลายทาง กรุณาวาง URL รูปภาพเพิ่มเติมด้วยตนเอง',
    };
  } catch (err) {
    const msg =
      err instanceof Error && err.name === 'AbortError'
        ? 'หมดเวลาเชื่อมต่อเว็บปลายทาง กรุณาวาง URL รูปภาพและกรอกข้อมูลด้วยตนเอง'
        : 'เว็บปลายทางบล็อกการดึงข้อมูลอัตโนมัติ กรุณาวาง URL รูปภาพและกรอกข้อมูลด้วยตนเอง';
    return {
      fetched: false,
      blocked: true,
      title: '',
      description: '',
      imageUrl: '',
      finalUrl: rawUrl,
      message: msg,
    };
  }
}
