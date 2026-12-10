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
      const meterType = body.meter_type === 'ELECTRIC' ? 'ELECTRIC' : 'WATER';
      const parsedImage = parseDataUrl(body.image_base64);

      if (!parsedImage || !parsedImage.base64Data) {
        return jsonResponse({ error: 'Missing image_base64' }, 400, corsHeaders);
      }

      // จำกัดขนาด payload ประมาณ 2MB เพื่อป้องกัน Abuse
      if (parsedImage.base64Data.length > 2_800_000) {
        return jsonResponse({ error: 'Image too large (max ~2MB)' }, 413, corsHeaders);
      }

      const meterLabel =
        meterType === 'ELECTRIC'
          ? 'electric utility meter (kWh)'
          : 'water utility meter (m3)';

      const prompt = [
        `You are an OCR system reading a ${meterLabel} dial.`,
        'Extract ONLY the main cumulative numeric reading shown on the mechanical or digital counter.',
        'Ignore serial numbers, model codes, years, or unit labels.',
        'If there is a red/decimal digit at the rightmost position, include at most 1 decimal place (e.g. "00458.2" or "1294").',
        'Return strictly valid JSON with keys:',
        '{ "reading": "<digits and optional decimal only, or empty string if unreadable>", "confidence_pct": <0-100 integer>, "notes": "<short Thai note if glare/blur/half-rolled>" }',
      ].join(' ');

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
            temperature: 0.1,
            responseMimeType: 'application/json',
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

      let extracted = { reading: '', confidence_pct: 0, notes: '' };
      try {
        extracted = JSON.parse(rawText);
      } catch {
        const fallbackDigits = rawText.replace(/[^0-9.]/g, '');
        extracted = { reading: fallbackDigits, confidence_pct: 60, notes: 'fallback parse' };
      }

      const cleanReading = String(extracted.reading ?? '').replace(/[^0-9.]/g, '');

      return jsonResponse(
        {
          ok: true,
          meter_type: meterType,
          reading: cleanReading,
          text: cleanReading, // รองรับทั้ง data.text และ data.reading
          confidence_pct: Number(extracted.confidence_pct) || 0,
          notes: String(extracted.notes || ''),
        },
        200,
        corsHeaders
      );
    } catch (err) {
      return jsonResponse(
        { error: 'Invalid request or internal error', detail: err instanceof Error ? err.message : String(err) },
        500,
        corsHeaders
      );
    }
  },
};
