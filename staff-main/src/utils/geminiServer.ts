/**
 * Server-Side Gemini AI Service (@google/genai)
 * Uses `gemini-4-hydrogen` with structured JSON `responseSchema` and User-Agent telemetry header.
 * NEVER import this file in client-side browser bundles.
 */
import { GoogleGenAI, Type } from '@google/genai';
import type {
  AiTicketTriageResult,
  PredictiveAiSummary,
  PredictiveAssetRisk,
  RepairPriority,
  SlipVerificationResult,
  UtilityForecastItem,
} from '../types/index.ts';

const GEMINI_MODEL = 'gemini-4-hydrogen';

function getGeminiClient(): GoogleGenAI {
  const apiKey = (process.env.GEMINI_API_KEY || '').trim();
  if (!apiKey) {
    throw new Error(
      'ยังไม่ได้ตั้งค่า GEMINI_API_KEY ใน Settings > Secrets ของเซิร์ฟเวอร์ (ไม่สามารถเรียกใช้ AI วิเคราะห์ได้)'
    );
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

export async function generatePredictiveMaintenanceAiSummary(params: {
  companyName: string;
  assetRisks: PredictiveAssetRisk[];
  utilityForecasts: UtilityForecastItem[];
  openRepairsCount: number;
  lowStockNames: string[];
}): Promise<PredictiveAiSummary> {
  const ai = getGeminiClient();
  const promptPayload = {
    companyName: params.companyName,
    openRepairsCount: params.openRepairsCount,
    topAssets: params.assetRisks.slice(0, 8),
    utilityForecasts: params.utilityForecasts.slice(0, 8),
    lowStockNames: params.lowStockNames.slice(0, 10),
  };

  const response = await ai.models.generateContent({
    model: GEMINI_MODEL,
    contents:
      'วิเคราะห์ข้อมูลงานซ่อมบำรุง, ความเสี่ยงเครื่องจักร (Predictive Asset Risk), พยากรณ์มิเตอร์น้ำ-ไฟ และอะไหล่ใกล้หมดต่อไปนี้ แล้วสรุปเป็นแผนพยากรณ์และข้อเสนอแนะเชิงรุกสำหรับผู้บริหารและหัวหน้าช่างเป็นภาษาไทยที่กระชับ ชัดเจน และนำไปปฏิบัติได้จริง:\n' +
      JSON.stringify(promptPayload),
    config: {
      systemInstruction:
        'คุณคือวิศวกรซ่อมบำรุงอาวุโสและผู้เชี่ยวชาญ Predictive Maintenance สำหรับอาคารและโรงงาน ตอบเป็นภาษาไทยที่เป็นมืออาชีพ กระชับ ตรงประเด็น และอ้างอิงตัวเลขจากข้อมูลจริงเท่านั้น',
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          headline: { type: Type.STRING, description: 'หัวข้อสรุปสถานการณ์หลัก 1 ประโยค' },
          executiveBrief: { type: Type.STRING, description: 'บทสรุปผู้บริหาร 2-3 ประโยค' },
          topFailureAlerts: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                assetName: { type: Type.STRING },
                riskLevel: { type: Type.STRING, description: 'HIGH, MEDIUM, หรือ LOW' },
                prediction: { type: Type.STRING },
                action: { type: Type.STRING },
              },
            },
          },
          utilityInsights: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
          },
          costSavingRecommendations: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
          },
        },
      },
    },
  });

  const rawText = (response.text ?? '{}').trim();
  const parsed = JSON.parse(rawText) as Partial<PredictiveAiSummary>;
  return {
    headline: String(parsed.headline || 'สรุปการพยากรณ์ซ่อมบำรุงและพลังงาน'),
    executiveBrief: String(parsed.executiveBrief || ''),
    topFailureAlerts: Array.isArray(parsed.topFailureAlerts)
      ? parsed.topFailureAlerts.map((item) => ({
          assetName: String(item.assetName || ''),
          riskLevel:
            item.riskLevel === 'HIGH' || item.riskLevel === 'MEDIUM' ? item.riskLevel : 'LOW',
          prediction: String(item.prediction || ''),
          action: String(item.action || ''),
        }))
      : [],
    utilityInsights: Array.isArray(parsed.utilityInsights)
      ? parsed.utilityInsights.map((s) => String(s))
      : [],
    costSavingRecommendations: Array.isArray(parsed.costSavingRecommendations)
      ? parsed.costSavingRecommendations.map((s) => String(s))
      : [],
    generatedAt: new Date().toISOString(),
    model: GEMINI_MODEL,
  };
}

export async function generateRepairTriageWithAi(params: {
  description: string;
  department: string;
  issueGroup: string;
  availablePartNames: string[];
}): Promise<AiTicketTriageResult> {
  const ai = getGeminiClient();
  const prompt = [
    `สถานที่/แผนก: ${params.department}`,
    `หมวดงาน: ${params.issueGroup}`,
    `อาการเสียที่ลูกค้าแจ้ง (ภาษาพูด): ${params.description}`,
    params.availablePartNames.length > 0
      ? `รายการอะไหล่ที่มีในคลังปัจจุบัน: ${params.availablePartNames.slice(0, 30).join(', ')}`
      : '',
  ]
    .filter(Boolean)
    .join('\n');

  const response = await ai.models.generateContent({
    model: GEMINI_MODEL,
    contents:
      'ช่วยสรุปอาการเสียจากภาษาพูดของลูกค้าให้ออกมาเป็นหัวข้อช่างที่เข้าใจง่าย ประเมินความเร่งด่วน สาเหตุที่เป็นไปได้ ขั้นตอนตรวจเช็กเบื้องต้นทีละข้อ อะไหล่ที่ควรเตรียมไป และข้อควรระวังความปลอดภัย:\n' +
      prompt,
    config: {
      systemInstruction:
        'คุณคือหัวหน้าช่างวิศวกรรมอาคารที่มีประสบการณ์ 20 ปี ตอบเป็นภาษาไทยสั้น กระชับ ชัดเจน เพื่อให้ช่างภาคสนามอ่านบนมือถือแล้วลงมือซ่อมได้ทันที',
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          headline: { type: Type.STRING, description: 'หัวข้อสรุปอาการแบบภาษาช่างไม่เกิน 80 ตัวอักษร' },
          suggestedPriority: {
            type: Type.STRING,
            description: 'ต้องเป็นหนึ่งใน: ปกติ, ด่วน, ด่วนมาก',
          },
          probableCauses: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
          },
          troubleshootingSteps: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
          },
          recommendedParts: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
          },
          safetyNote: { type: Type.STRING },
          estimatedDuration: { type: Type.STRING, description: 'เช่น 30-45 นาที หรือ 1-2 ชั่วโมง' },
        },
      },
    },
  });

  const rawText = (response.text ?? '{}').trim();
  const parsed = JSON.parse(rawText) as Partial<AiTicketTriageResult>;
  const priority: RepairPriority =
    parsed.suggestedPriority === 'ด่วนมาก'
      ? 'ด่วนมาก'
      : parsed.suggestedPriority === 'ด่วน'
        ? 'ด่วน'
        : 'ปกติ';

  return {
    headline: String(parsed.headline || params.description.slice(0, 80)),
    suggestedPriority: priority,
    probableCauses: Array.isArray(parsed.probableCauses)
      ? parsed.probableCauses.map(String).slice(0, 5)
      : [],
    troubleshootingSteps: Array.isArray(parsed.troubleshootingSteps)
      ? parsed.troubleshootingSteps.map(String).slice(0, 6)
      : [],
    recommendedParts: Array.isArray(parsed.recommendedParts)
      ? parsed.recommendedParts.map(String).slice(0, 6)
      : [],
    safetyNote: String(parsed.safetyNote || 'ตัดเบรกเกอร์และสวมอุปกรณ์ป้องกันก่อนปฏิบัติงาน'),
    estimatedDuration: String(parsed.estimatedDuration || '30–60 นาที'),
    model: GEMINI_MODEL,
  };
}

export async function verifyPaymentSlipWithAi(params: {
  imageDataUrl: string;
  expectedAmount: number;
  expectedReceiver?: string;
  existingRefs: string[];
}): Promise<SlipVerificationResult> {
  const ai = getGeminiClient();
  const match = /^data:(image\/[a-zA-Z0-9.+-]+);base64,([A-Za-z0-9+/=]+)$/.exec(
    params.imageDataUrl.trim()
  );
  if (!match) {
    throw new Error('รูปแบบไฟล์รูปสลิปไม่ถูกต้อง กรุณาอัปโหลดไฟล์ภาพ PNG หรือ JPG');
  }
  const mimeType = match[1];
  const base64Data = match[2];

  const response = await ai.models.generateContent({
    model: GEMINI_MODEL,
    contents: {
      parts: [
        {
          inlineData: {
            mimeType,
            data: base64Data,
          },
        },
        {
          text:
            `ตรวจสอบสลิปการโอนเงินธนาคารของประเทศไทยในภาพนี้ ยอดที่ต้องชำระคือ ${params.expectedAmount.toFixed(2)} บาท` +
            (params.expectedReceiver ? ` ชื่อบัญชีผู้รับที่คาดหวัง: ${params.expectedReceiver}` : '') +
            ' อ่านจำนวนเงิน, ชื่อธนาคาร, เลขอ้างอิง (Ref No.), วันเวลาโอน, ชื่อผู้โอน, ชื่อผู้รับ และประเมินความน่าเชื่อถือว่าเป็นสลิปการโอนจริงหรือไม่',
        },
      ],
    },
    config: {
      systemInstruction:
        'คุณคือผู้ตรวจสอบบัญชีอัตโนมัติ (Thai Bank Slip Verification) อ่านข้อมูลจากภาพสลิปตามที่เห็นจริงเท่านั้น ห้ามเดาตัวเลขหากอ่านไม่ออก',
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          isValidSlipImage: { type: Type.BOOLEAN },
          confidence: { type: Type.STRING, description: 'HIGH, MEDIUM, หรือ LOW' },
          extractedAmount: { type: Type.NUMBER, description: 'จำนวนเงินที่โอน (บาท) หรือ 0 หากอ่านไม่ออก' },
          bankName: { type: Type.STRING },
          transactionRef: { type: Type.STRING },
          transferDateTime: { type: Type.STRING },
          senderName: { type: Type.STRING },
          receiverName: { type: Type.STRING },
          notes: { type: Type.STRING },
        },
      },
    },
  });

  const rawText = (response.text ?? '{}').trim();
  const parsed = JSON.parse(rawText) as {
    isValidSlipImage?: boolean;
    confidence?: string;
    extractedAmount?: number;
    bankName?: string;
    transactionRef?: string;
    transferDateTime?: string;
    senderName?: string;
    receiverName?: string;
    notes?: string;
  };

  const extractedAmount =
    typeof parsed.extractedAmount === 'number' && parsed.extractedAmount > 0
      ? Number(parsed.extractedAmount.toFixed(2))
      : null;
  const amountMatch =
    extractedAmount !== null && Math.abs(extractedAmount - params.expectedAmount) <= 0.05;
  const txRef = String(parsed.transactionRef || '').trim();
  const isDuplicateRef =
    Boolean(txRef) &&
    params.existingRefs.some((r) => r.trim().toLowerCase() === txRef.toLowerCase());
  const confidence: 'HIGH' | 'MEDIUM' | 'LOW' =
    parsed.confidence === 'HIGH'
      ? 'HIGH'
      : parsed.confidence === 'MEDIUM'
        ? 'MEDIUM'
        : 'LOW';

  const verified = Boolean(parsed.isValidSlipImage) && amountMatch && !isDuplicateRef;

  return {
    verified,
    confidence,
    amountMatch,
    isDuplicateRef,
    extractedAmount,
    expectedAmount: params.expectedAmount,
    bankName: String(parsed.bankName || 'ไม่ระบุธนาคาร'),
    transactionRef: txRef || '-',
    transferDateTime: String(parsed.transferDateTime || '-'),
    senderName: String(parsed.senderName || '-'),
    receiverName: String(parsed.receiverName || '-'),
    notes: isDuplicateRef
      ? 'พบเลขอ้างอิงสลิปนี้ซ้ำกับรายการที่เคยบันทึกแล้ว กรุณาตรวจสอบก่อนอนุมัติ'
      : String(
          parsed.notes ||
            (verified
              ? 'ยอดเงินและข้อมูลสลิปตรงกับใบแจ้งหนี้'
              : 'ยอดเงินหรือไม่พบข้อมูลสลิปที่ตรงกับใบแจ้งหนี้')
        ),
    model: GEMINI_MODEL,
  };
}
