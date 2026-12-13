function getCorsHeaders(request, env) {
  const origin = request.headers.get('Origin') || '';
  const allowList = (env.ALLOWED_ORIGINS || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

  const isAllowed =
    !origin ||
    allowList.includes('*') ||
    allowList.includes(origin) ||
    origin.endsWith('.pages.dev');

  return {
    'Access-Control-Allow-Origin': isAllowed ? (origin || '*') : allowList[0] || '*',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
    'Access-Control-Max-Age': '86400',
  };
}

function jsonResponse(payload, status, corsHeaders) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      ...corsHeaders,
    },
  });
}

function parseDataUrl(input) {
  if (!input || typeof input !== 'string') return null;
  const match = input.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/);
  if (match) {
    return { mimeType: match[1], base64Data: match[2] };
  }
  return { mimeType: 'image/jpeg', base64Data: input.trim() };
}

/**
 * กรองค่าตัวเลขมิเตอร์ฝั่ง Server ให้เหลือเฉพาะตัวเลขล้วน ทศนิยมไม่เกิน 1 จุด
 * และตัดค่าที่มีจำนวนหลักเกิน 9 หลักทิ้ง (ป้องกันเลข Serial/บาร์โค้ดหลุดเข้ามา)
 */
export function sanitizeMeterReading(raw) {
  if (raw === null || raw === undefined) return '';
  const str = String(raw)
    .replace(/[๐-๙]/g, (ch) => String('๐๑๒๓๔๕๖๗๘๙'.indexOf(ch)))
    .replace(/,/g, '')
    .trim();

  if (!str) return '';

  // คงไว้เฉพาะตัวเลขและจุดทศนิยม
  const onlyDigitsAndDots = str.replace(/[^0-9.]/g, '');
  if (!onlyDigitsAndDots) return '';

  // อนุญาตจุดทศนิยมไม่เกิน 1 จุด
  const dotIndex = onlyDigitsAndDots.indexOf('.');
  let normalized = onlyDigitsAndDots;
  if (dotIndex !== -1) {
    const intPart = onlyDigitsAndDots.slice(0, dotIndex).replace(/\./g, '');
    const decPart = onlyDigitsAndDots.slice(dotIndex + 1).replace(/\./g, '');
    if (!intPart && !decPart) return '';
    normalized = decPart ? `${intPart || '0'}.${decPart}` : intPart;
  }

  // ตัดค่าที่เกิน 9 หลักทิ้ง (เช่น Serial Number ยาว 9+ หลัก)
  const digitCount = normalized.replace(/\./g, '').length;
  if (digitCount === 0 || digitCount > 9) {
    return '';
  }

  return normalized;
}

function clampConfidencePct(raw) {
  const num = Number(raw);
  if (!Number.isFinite(num) || num <= 0) return 0;
  if (num > 0 && num <= 1) return Math.round(num * 100);
  return Math.max(0, Math.min(100, Math.round(num)));
}

const METER_OCR_RESPONSE_SCHEMA = {
  type: 'OBJECT',
  properties: {
    reading: {
      type: 'STRING',
      description:
        'Main cumulative numeric reading from mechanical roller drums or main LCD counter only (digits and at most 1 decimal point), or empty string "" if unreadable/blurry.',
    },
    confidence_pct: {
      type: 'INTEGER',
      description: 'Confidence score from 0 to 100.',
    },
    notes: {
      type: 'STRING',
      description: 'Short Thai note describing glare, blur, half-rolled digits, or why unreadable.',
    },
  },
  required: ['reading', 'confidence_pct', 'notes'],
};

const TOOL_IDENTIFY_RESPONSE_SCHEMA = {
  type: 'OBJECT',
  properties: {
    tool_name: {
      type: 'STRING',
      description: 'Clear Thai name of the technician tool or equipment shown in the image.',
    },
    tool_category: {
      type: 'STRING',
      description:
        'Thai category, e.g. เครื่องมือไฟฟ้า, เครื่องมือวัดและทดสอบ, เครื่องมือช่างทั่วไป, อุปกรณ์ความปลอดภัย (PPE), เครื่องมือระบบปรับอากาศ/ประปา, หรือ อื่นๆ',
    },
    tool_code: {
      type: 'STRING',
      description:
        'Visible asset/tool tag code or short uppercase reference code if printed on the tool, otherwise empty string.',
    },
    brand_model: {
      type: 'STRING',
      description: 'Visible brand and model name (e.g. Fluke 376, Makita DHP484), or empty string if unclear.',
    },
    estimated_qty: {
      type: 'INTEGER',
      description: 'Estimated count of tools visible in the image (minimum 1).',
    },
    confidence_pct: {
      type: 'INTEGER',
      description: 'Confidence score from 0 to 100.',
    },
    notes: {
      type: 'STRING',
      description: 'Short Thai note about tool condition, accessories, or identification caveats.',
    },
  },
  required: [
    'tool_name',
    'tool_category',
    'tool_code',
    'brand_model',
    'estimated_qty',
    'confidence_pct',
    'notes',
  ],
};

function buildMeterPrompt(meterType) {
  const meterLabel =
    meterType === 'ELECTRIC'
      ? 'electric utility meter (kWh)'
      : 'water utility meter (m3)';

  return [
    `You are a strict industrial OCR engine reading a ${meterLabel}.`,
    'RULES:',
    '1. Read ONLY the main cumulative numeric reading on the mechanical Roller Drums (ตัวเลขล้อหมุน) or the primary LCD counter display (จอ LCD หลัก).',
    '2. NEVER read or return Serial Numbers (S/N, No., barcode numbers, or any 9+ digit identifier).',
    '3. NEVER read faceplate specifications (e.g., 220V, 230V, 5(15)A, 15(45)A, 50Hz, 60Hz, rev/kWh, imp/kWh, Class 1/2), manufacture years (e.g., 2021, 2022), brand names, model numbers, or unit labels (kWh, m3, ลบ.ม.).',
    '4. Include at most 1 decimal point if a red/decimal drum or decimal digit is clearly part of the main counter.',
    '5. If the main dial is blurry, obstructed, out of focus, or unreadable, you MUST return reading as empty string "" and confidence_pct as 0. NEVER guess or substitute a Serial Number or nameplate number.',
    '6. Provide notes in concise Thai.',
  ].join(' ');
}

function buildToolIdentifyPrompt() {
  return [
    'คุณคือระบบ AI Vision สำหรับงานวิศวกรรมอาคารและคลังเครื่องมือช่าง',
    'จงวิเคราะห์ภาพเครื่องมือช่างหรืออุปกรณ์วัดทดสอบที่แนบมา แล้วตอบเป็น JSON ตาม Schema ที่กำหนดเป็นภาษาไทยที่ชัดเจน:',
    '- tool_name: ชื่อเครื่องมือช่างภาษาไทยที่ชัดเจนและระบุชนิดตรงตามจริง (เช่น "คลิปแอมป์ดิจิทัล", "สว่านกระแทกไร้สาย", "ประแจเลื่อน 10 นิ้ว") หากมองไม่ชัดให้คืนค่าว่าง ""',
    '- tool_category: เลือกให้ตรงกับหนึ่งในหมวดนี้: "เครื่องมือไฟฟ้า", "เครื่องมือวัดและทดสอบ", "เครื่องมือช่างทั่วไป", "อุปกรณ์ความปลอดภัย (PPE)", "เครื่องมือระบบปรับอากาศ/ประปา", "อื่นๆ"',
    '- tool_code: รหัสครุภัณฑ์/บาร์โค้ด/สติกเกอร์รหัสที่ติดบนตัวเครื่องมือ (ถ้าไม่มีให้คืนค่าว่าง "")',
    '- brand_model: ยี่ห้อและรุ่นที่มองเห็นชัดบนตัวเครื่อง (ถ้าไม่เห็นให้คืนค่าว่าง "")',
    '- estimated_qty: จำนวนชิ้น/เครื่องที่มองเห็นในภาพเป็นจำนวนเต็มอย่างน้อย 1',
    '- confidence_pct: ความมั่นใจ 0-100 (หากภาพเบลอ มืด หรือไม่เห็นเครื่องมือชัดให้ให้คะแนนต่ำกว่า 75)',
    '- notes: หมายเหตุสั้นๆ ภาษาไทยเกี่ยวกับสภาพ อุปกรณ์เสริม หรือความชัดเจนของภาพ',
  ].join(' ');
}

export default {
  async fetch(request, env) {
    const corsHeaders = getCorsHeaders(request, env);

    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: corsHeaders });
    }

    if (request.method !== 'POST') {
      return jsonResponse({ error: 'Method Not Allowed. Use POST.' }, 405, corsHeaders);
    }

    if (!env.GEMINI_API_KEY) {
      return jsonResponse({ error: 'Server missing GEMINI_API_KEY secret' }, 500, corsHeaders);
    }

    try {
      const body = await request.json();
      const mode = body.mode === 'tool_identify' ? 'tool_identify' : 'meter_ocr';
      const parsedImage = parseDataUrl(body.image_base64 || body.image);

      if (!parsedImage || !parsedImage.base64Data) {
        return jsonResponse({ error: 'Missing image_base64' }, 400, corsHeaders);
      }

      // จำกัดขนาด payload ประมาณ 2MB เพื่อป้องกัน Abuse
      if (parsedImage.base64Data.length > 2_800_000) {
        return jsonResponse({ error: 'Image too large (max ~2MB)' }, 413, corsHeaders);
      }

      const meterType = body.meter_type === 'ELECTRIC' ? 'ELECTRIC' : 'WATER';
      const prompt =
        mode === 'tool_identify' ? buildToolIdentifyPrompt() : buildMeterPrompt(meterType);
      const responseSchema =
        mode === 'tool_identify' ? TOOL_IDENTIFY_RESPONSE_SCHEMA : METER_OCR_RESPONSE_SCHEMA;

      const model = env.GEMINI_MODEL || 'gemini-2.5-flash';
      const geminiUrl = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(env.GEMINI_API_KEY)}`;

      const geminiRes = await fetch(geminiUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [
            {
              parts: [
                { text: prompt },
                {
                  inline_data: {
                    mime_type: parsedImage.mimeType,
                    data: parsedImage.base64Data,
                  },
                },
              ],
            },
          ],
          generationConfig: {
            temperature: 0,
            responseMimeType: 'application/json',
            responseSchema,
          },
        }),
      });

      if (!geminiRes.ok) {
        const errText = await geminiRes.text();
        return jsonResponse(
          { error: `Gemini API error (${geminiRes.status})`, detail: errText.slice(0, 300) },
          502,
          corsHeaders
        );
      }

      const geminiData = await geminiRes.json();
      const rawText = geminiData?.candidates?.[0]?.content?.parts?.[0]?.text || '{}';

      if (mode === 'tool_identify') {
        let extracted = {
          tool_name: '',
          tool_category: 'อื่นๆ',
          tool_code: '',
          brand_model: '',
          estimated_qty: 1,
          confidence_pct: 0,
          notes: '',
        };
        try {
          const parsed = JSON.parse(rawText);
          if (parsed && typeof parsed === 'object') {
            extracted = { ...extracted, ...parsed };
          }
        } catch {
          extracted.notes = 'ไม่สามารถแปลงผลลัพธ์ JSON จาก Gemini ได้';
        }

        const toolName = String(extracted.tool_name || '').trim();
        const toolCategory = String(extracted.tool_category || '').trim() || 'เครื่องมือช่างทั่วไป';
        const toolCode = String(extracted.tool_code || '').trim();
        const brandModel = String(extracted.brand_model || '').trim();
        const parsedQty = Math.floor(Number(extracted.estimated_qty));
        const estimatedQty = Number.isFinite(parsedQty) && parsedQty >= 1 ? parsedQty : 1;
        const confidencePct = toolName ? clampConfidencePct(extracted.confidence_pct) : 0;
        const notes = String(extracted.notes || '').trim();

        return jsonResponse(
          {
            ok: Boolean(toolName),
            mode: 'tool_identify',
            tool_name: toolName,
            tool_category: toolCategory,
            tool_code: toolCode,
            brand_model: brandModel,
            estimated_qty: estimatedQty,
            confidence_pct: confidencePct,
            notes,
          },
          200,
          corsHeaders
        );
      }

      let extracted = { reading: '', confidence_pct: 0, notes: '' };
      try {
        const parsed = JSON.parse(rawText);
        if (parsed && typeof parsed === 'object') {
          extracted = { ...extracted, ...parsed };
        }
      } catch {
        extracted = {
          reading: sanitizeMeterReading(rawText),
          confidence_pct: 50,
          notes: 'แปลงผลลัพธ์สำรอง',
        };
      }

      const cleanReading = sanitizeMeterReading(extracted.reading);
      const confidencePct = cleanReading ? clampConfidencePct(extracted.confidence_pct) : 0;
      const notes = String(extracted.notes || '').trim();

      return jsonResponse(
        {
          ok: Boolean(cleanReading),
          mode: 'meter_ocr',
          meter_type: meterType,
          reading: cleanReading,
          text: cleanReading,
          value: cleanReading,
          confidence_pct: confidencePct,
          notes,
        },
        200,
        corsHeaders
      );
    } catch (err) {
      return jsonResponse(
        {
          error: 'Invalid request or internal error',
          detail: err instanceof Error ? err.message : String(err),
        },
        500,
        corsHeaders
      );
    }
  },
};
