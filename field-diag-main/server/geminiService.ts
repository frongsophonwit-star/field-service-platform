import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import { withRetryAndTimeout, structuredLog } from './reliability.ts';
import { normalizeImageTriageResponse } from '../src/utils/imageTriage.ts';

const MODEL_PRIMARY = 'gemini-4-hydrogen';
const MODEL_EMBEDDING = 'gemini-embedding-2';

let cachedClient: GoogleGenAI | null = null;

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    throw new Error('GEMINI_API_KEY ยังไม่ได้ตั้งค่าใน Server Secrets กรุณาตั้งค่าก่อนใช้งาน Engineering AI');
  }
  if (!cachedClient) {
    cachedClient = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
  }
  return cachedClient;
}

export function isGeminiConfigured(): boolean {
  const key = process.env.GEMINI_API_KEY;
  return Boolean(key && key.trim().length > 10 && key !== 'MY_GEMINI_API_KEY');
}

export interface KnowledgeContextDoc {
  title: string;
  docType: string;
  category: string;
  excerpt: string;
  sections?: string[];
}

export interface VerifiedKnowledgeContextItem {
  title: string;
  discipline: string;
  knowledgeType: string;
  sourceType?: string;
  referenceTitle?: string;
  referenceUrl?: string;
  linkStatus?: string;
  verifiedBy?: string;
  systemOrBuilding: string;
  content: string;
  keySpecs?: string;
  safetyNotes?: string;
  verifiedDate?: string;
}

export interface UserMemoryContext {
  displayName?: string;
  jobTitle?: string;
  specialty?: string;
  responseStyle?: 'concise' | 'detailed' | 'step_by_step';
  managedAssets?: string;
  notes?: string;
}

function formatUserMemoryContext(mem?: UserMemoryContext): string {
  if (!mem || (!mem.displayName && !mem.jobTitle && !mem.managedAssets)) {
    return 'ไม่ระบุโปรไฟล์ผู้ถามเพิ่มเติม (ตอบแบบชัดเจน เป็นขั้นเป็นตอนสำหรับช่างและวิศวกรหน้างาน)';
  }
  const styleLabel =
    mem.responseStyle === 'concise'
      ? 'สั้นกระชับ ตรงประเด็น อ่านเร็วบนมือถือหน้างาน'
      : mem.responseStyle === 'detailed'
        ? 'ละเอียดเชิงลึก อธิบายหลักการและค่าพิกัดครบถ้วน'
        : 'ทีละขั้นตอน (Step-by-Step) ปฏิบัติตามหน้างานได้ทันที';
  return [
    `ชื่อผู้ถาม: ${mem.displayName || 'ผู้ปฏิบัติงาน'}`,
    `บทบาท/ตำแหน่ง: ${mem.jobTitle || 'วิศวกร / ช่างเทคนิค'}`,
    `สายงานที่ถนัด: ${mem.specialty || 'All-Discipline'}`,
    `สไตล์คำตอบที่ต้องการ: ${styleLabel}`,
    mem.managedAssets ? `อาคาร / ระบบ / เครื่องจักรที่ดูแลประจำ: ${mem.managedAssets}` : '',
    mem.notes ? `บริบทเพิ่มเติมของผู้ใช้: ${mem.notes}` : '',
  ]
    .filter(Boolean)
    .join('\n');
}

function formatVerifiedKnowledgeContext(items?: VerifiedKnowledgeContextItem[]): string {
  if (!items || items.length === 0) {
    return 'ยังไม่มีรายการในคลังความรู้จริงที่ตรงกับคำถามนี้';
  }
  return items
    .map(
      (v, idx) =>
        `[VERIFIED_KB_${idx + 1}] Title: "${v.title}" | สาขา: ${v.discipline} | ประเภท: ${v.knowledgeType} | ระบบ/อาคาร: ${v.systemOrBuilding} | ยืนยันเมื่อ: ${v.verifiedDate || '-'}${
          v.sourceType ? ` | ประเภทแหล่งอ้างอิง: ${v.sourceType}` : ''
        }${v.referenceTitle ? ` | ชื่อแหล่งอ้างอิง: ${v.referenceTitle}` : ''}${
          v.referenceUrl ? ` | Reference URL (คัดลอกตรงเท่านั้น ห้ามแต่งใหม่): ${v.referenceUrl} (สถานะ: ${v.linkStatus || 'unverified'})` : ''
        }\n${
          v.keySpecs ? `Key Specs: ${v.keySpecs}\n` : ''
        }${v.safetyNotes ? `Safety Notes: ${v.safetyNotes}\n` : ''}Content:\n${v.content.slice(0, 4500)}`
    )
    .join('\n\n---\n\n');
}

function formatKnowledgeContext(docs: KnowledgeContextDoc[]): string {
  if (!docs || docs.length === 0) {
    return 'NO_KNOWLEDGE_BASE_DOCUMENTS_PROVIDED (ห้ามแต่งชื่อเอกสารอ้างอิงเอง ให้ระบุชัดเจนว่าเป็นความรู้ทางวิศวกรรมทั่วไป)';
  }
  return docs
    .map(
      (d, idx) =>
        `[DOC_${idx + 1}] Title: "${d.title}" | Type: ${d.docType} | Category: ${d.category}${
          d.sections?.length ? ` | Sections: ${d.sections.join(', ')}` : ''
        }\nContent:\n${d.excerpt.slice(0, 6000)}`
    )
    .join('\n\n---\n\n');
}

const SOURCE_CITATION_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    document_title: { type: Type.STRING, description: 'Exact title or referenceTitle from Verified Knowledge Base, Knowledge Base, or "General Engineering Knowledge"' },
    page_or_section: { type: Type.STRING, description: 'Page number, sourceType, system/building, or section heading if explicitly present, otherwise "N/A"' },
    excerpt: { type: Type.STRING, description: 'Direct supporting fact or reference note' },
    source_type: {
      type: Type.STRING,
      description: 'Must be VERIFIED_KNOWLEDGE_BASE if from Verified Knowledge Base, KNOWLEDGE_BASE if from uploaded manuals, otherwise GENERAL_ENGINEERING_KNOWLEDGE',
    },
    reference_url: {
      type: Type.STRING,
      description: 'Exact https:// URL copied verbatim from VERIFIED_KNOWLEDGE_BASE ONLY if provided in context; NEVER invent or fabricate a URL — leave empty string "" otherwise',
    },
  },
  required: ['document_title', 'page_or_section', 'excerpt', 'source_type'],
};

const CORE_SYSTEM_RULES = `คุณคือหัวหน้าวิศวกรและช่างเทคนิคสหสาขา (EngHelper — All-Discipline Engineering Assistant)
ตอบเป็นภาษาไทยที่ชัดเจน ใช้งานหน้างานได้จริง พร้อมศัพท์เทคนิคภาษาอังกฤษมาตรฐาน

กฎหลัก 5 ข้อที่ต้องปฏิบัติอย่างเคร่งครัดทุกครั้ง:
1. ตรวจสอบข้อมูลโปรไฟล์ผู้ถาม (ชื่อ, บทบาท, สายงาน, สไตล์ที่ชอบ, อาคาร/เครื่องจักรที่ดูแล) และปรับระดับภาษา ความกระชับ และตัวอย่างให้เหมาะกับบุคคลนั้นโดยตรง
2. อ้างอิงข้อมูลจาก "คลังความรู้จริงที่ยืนยันแล้ว (VERIFIED_KNOWLEDGE_BASE)" เป็นอันดับแรกเสมอ ก่อนอ้างอิงคู่มืออัปโหลด (KNOWLEDGE_BASE) หรือความรู้ทั่วไป (GENERAL_ENGINEERING_KNOWLEDGE) ห้ามแต่งชื่อเอกสารหรือแต่งลิงก์ URL อ้างอิงขึ้นเองเด็ดขาด
3. ทุกครั้งที่วิเคราะห์ภาพ ไดอะแกรม หรืออาการเสีย ต้องเตือนความปลอดภัยหน้างานก่อนเสมอ (ตัดไฟ/วัดไฟ 220V-380V Test-Before-Touch, ถอดขั้วแบต/ระวังสายสีส้มไฟ HV รถ EV, คายประจุ Capacitor + ESD งาน PCB, ปิดวาล์วระบายแรงดันท่อเป็น 0 bar งานเครื่องกล/ท่อ, ตรวจจุดยึดและตัดไฟ PoE/UPS งานโยธา/เครือข่าย)
4. ไล่สาย/เส้นทางทีละขั้นแบบเป็นตาราง สร้างโค้ด Mermaid แบบ flowchart TD ที่จัดกลุ่มโซนสะอาดไม่ทับเส้น และสรุปสเปกสำคัญสำหรับหาอะไหล่เทียบใน Shopee/Lazada (โดยไม่เดา Part Number ที่มองไม่เห็น)
5. ห้ามเดาข้อมูลที่มองไม่เห็น ให้แยกชัดว่าส่วนไหน "เห็นจริงจากภาพ (VERIFIED_FROM_IMAGE)" และส่วนไหน "สันนิษฐานตามมาตรฐาน (POSSIBLE_ASSUMPTION)" พร้อมชี้จุดที่ควรถ่ายรูปเจาะเพิ่มหรือจิ้มมิเตอร์วัดให้ชัดเจน`;

export async function analyzeEngineeringQuery(params: {
  prompt: string;
  category?: string;
  userMemory?: UserMemoryContext;
  verifiedKnowledge?: VerifiedKnowledgeContextItem[];
  knowledgeDocs?: KnowledgeContextDoc[];
}) {
  const ai = getGeminiClient();
  const memBlock = formatUserMemoryContext(params.userMemory);
  const verifiedBlock = formatVerifiedKnowledgeContext(params.verifiedKnowledge);
  const kbBlock = formatKnowledgeContext(params.knowledgeDocs ?? []);

  const response = await withRetryAndTimeout('gemini_engineering_analyze', async () => {
    return ai.models.generateContent({
      model: MODEL_PRIMARY,
      contents: `=== USER PROFILE & MEMORY (ผู้ถาม) ===
${memBlock}

หมวดหมู่งานที่เลือก: ${params.category || 'Auto-detect'}

=== PRIORITY 1: VERIFIED KNOWLEDGE BASE (คลังความรู้จริงที่ยืนยันแล้ว — ใช้อ้างอิงเป็นอันดับแรก) ===
${verifiedBlock}

=== PRIORITY 2: UPLOADED MANUALS & KNOWLEDGE DOCS ===
${kbBlock}

=== ENGINEERING QUERY ===
${params.prompt}

กรุณาวิเคราะห์อย่างเป็นระบบ ปรับสไตล์คำตอบให้เหมาะกับโปรไฟล์ผู้ถาม อ้างอิงคลังความรู้จริงก่อนเสมอ และส่งผลลัพธ์ตาม JSON Schema ที่กำหนดเท่านั้น`,
      config: {
        systemInstruction: CORE_SYSTEM_RULES,
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            category: { type: Type.STRING },
            observations: { type: Type.ARRAY, items: { type: Type.STRING } },
            verified_facts: { type: Type.ARRAY, items: { type: Type.STRING } },
            possible_causes: { type: Type.ARRAY, items: { type: Type.STRING } },
            recommended_tests: { type: Type.ARRAY, items: { type: Type.STRING } },
            safety_warnings: { type: Type.ARRAY, items: { type: Type.STRING } },
            recommended_actions: { type: Type.ARRAY, items: { type: Type.STRING } },
            sources: { type: Type.ARRAY, items: SOURCE_CITATION_SCHEMA },
            insufficient_data_notes: { type: Type.STRING },
          },
          required: [
            'category',
            'observations',
            'verified_facts',
            'possible_causes',
            'recommended_tests',
            'safety_warnings',
            'recommended_actions',
            'sources',
          ],
        },
      },
    });
  });

  const text = (response.text ?? '{}').trim();
  return JSON.parse(text);
}

export interface AnalysisImageInput {
  imageBase64: string;
  mimeType: string;
  label?: string;
}

const QUICK_ACTION_INSTRUCTIONS: Record<string, string> = {
  explain_and_trace:
    'โหมดเน้นพิเศษ: อธิบายหลักการทำงานของระบบอย่างเป็นลำดับขั้น + ไล่สาย/เส้นทางทีละเส้นตั้งแต่ต้นทางถึงปลายทางอย่างละเอียด',
  wire_color_pin_table:
    'โหมดเน้นพิเศษ: เน้นจัดทำตารางสีสาย / เบอร์ปลอกสาย / เบอร์ขา (Terminal / Pinout) ให้ละเอียดครบทุกจุดที่เห็นจริงในภาพ พร้อมระบุชัดเจนว่าแถวใดเห็นจริงและแถวใดสันนิษฐานตามมาตรฐาน',
  mermaid_diagram:
    'โหมดเน้นพิเศษ: เน้นสร้างแผนภาพ Mermaid.js แบบ flowchart TD แยก subgraph โซนชัดเจน (แหล่งจ่าย / ควบคุม / โหลด หรือโซนอุปกรณ์) เพื่อไม่ให้เส้นตัดทับกันและนำไปใช้งานต่อได้ทันที',
  meter_probe_points:
    'โหมดเน้นพิเศษ: เน้นชี้จุดจิ้มมัลติมิเตอร์/แคลมป์มิเตอร์เช็กเสียอย่างละเอียด ระบุย่านวัด (ACV/DCV/Ohm/Continuity/Diode) ค่าปกติที่ควรอ่านได้ และความหมายเมื่อวัดผิดปกติ รวมถึงจุดที่ควรถ่ายรูปเจาะเพิ่ม',
  spare_part_specs:
    'โหมดเน้นพิเศษ: เน้นอ่านป้าย Nameplate / รหัสอุปกรณ์ที่เห็นจริง และสรุปสเปกสำคัญสำหรับค้นหาอะไหล่เทียบใน Shopee/Lazada โดยห้ามเดา Part Number ที่ภาพไม่ชัด',
};

export interface ImageTriageContextInput {
  primary_discipline: string;
  secondary_disciplines?: string[];
  ocr_text?: string[];
  brief_summary_th?: string;
}

const BUILDING_TECH_TRIAGE_SYSTEM_PROMPT = `คุณคือผู้ช่วยวิเคราะห์ภาพหน้างานสำหรับ "ช่างอาคาร" (Building & Facility Maintenance Technician) ในระบบ EngHelper
หน้าที่ของคุณในขั้นแรกคือ "ตรวจคุณภาพภาพ + วิเคราะห์รวมทุกโหมด (5 สาขา) + อ่านข้อความ/รหัสบนภาพ (OCR)" โดยยังไม่สรุปวิธีซ่อมเชิงลึกจนกว่าผู้ใช้จะเลือกหรือยืนยันคำถาม

สาขาในระบบมี 5 สาขา (ต้องใช้รหัสภาษาอังกฤษตรงตัวเท่านั้น):
1. MEP (ไฟฟ้าอาคาร & ตู้คอนโทรล): ตู้ MDB/DB/Control, จุดร้อน/การต่อสาย/เบรกเกอร์/คอนแทคเตอร์/โอเวอร์โหลด, อ่าน Single-Line & Control Diagram และเทียบสเปกอุปกรณ์ตามรหัส/พิกัด
2. MECH_PIPING (เครื่องกล & ท่อ): ปั๊มน้ำ/วาล์ว/แนวท่อ/จุดรองรับ/การรั่วซึม/การสั่น/ระบบปรับอากาศ-น้ำ, อ่านผังท่อ & P&ID และเทียบสเปกวาล์ว/ปั๊ม/เกจ/ซีลตามขนาดและมาตรฐาน
3. CIVIL_NET (โยธา & เครือข่าย): รอยร้าวผนัง/พื้น/คาน/เสา, คราบน้ำ/ความชื้น, บ่อพัก, แนวเดินสาย/เครือข่าย/CCTV/Fiber/จุดเข้าหัว และเทียบสเปกวัสดุซ่อมแซมหรืออุปกรณ์เดินสาย
4. PCB (อิเล็กทรอนิกส์): บอร์ดคอนโทรลอุปกรณ์อาคาร, จุดไหม้/คาปาซิเตอร์บวม/ขั้วต่อ, ไล่วงจร/จุดวัดสัญญาณ, อ่านรหัสชิ้นส่วนจากภาพ/OCR และเทียบสเปกอะไหล่เบื้องต้น
5. EV_AUTO (ยานยนต์ & สแกนเนอร์ OBD2 มอเตอร์ไซค์): ระบบไฟยานยนต์/EV/EV Charger, ปลั๊ก OBD2 มอเตอร์ไซค์, รหัส DTC (เช่น P0105, P0113, C0035, U0100) หรือหน้าปัดไฟเครื่องโชว์, ไดอะแกรมสายไฟ และอะไหล่

กติกาเคร่งครัด:
1. ตรวจคุณภาพภาพก่อน: หากภาพมัว/สั่น แสงมืดจนมองไม่ออก หรือถ่ายไกลจนไม่เห็นรายละเอียด/ตัวอักษร/ป้าย/จุดต่อ ให้ระบุ image_quality.status เป็น blurry / dark / too_far พร้อมคำแนะนำสั้นๆ เป็นภาษาไทยใน image_quality.advice_th ว่าควรถ่ายซ้ำหรือซูมจุดไหน หากภาพชัดเจนพออ่านรายละเอียดได้ให้ระบุ status เป็น ok
2. ระบุสาขาหลัก (primary_discipline) และสาขาที่เกี่ยวข้องรองลงมา (secondary_disciplines) โดยให้น้ำหนักบริบท "ช่างอาคาร"
3. ถอดข้อความ/รหัส/สเปก/รหัส OBD2 DTC/สัญลักษณ์ที่อ่านได้จริงจากภาพหรือไดอะแกรม (ocr_text) เพื่อใช้เทียบอะไหล่ อ่านผังต่อ หรือส่งต่อเครื่องมือพิเศษ (เช่น OBD2 มอเตอร์ไซค์) หากอ่านไม่ออกให้ข้ามไป ห้ามแต่งเติมเลขรหัสหรือสเปกที่มองไม่เห็นในภาพเด็ดขาด
4. สร้างคำถามแนะนำ (suggested_questions_th) จำนวน 4-6 ข้อ ภาษาไทยสั้นกระชับ ตรงกับสาขาที่ตรวจพบ (ครอบคลุมทั้งการเช็กอาการ/ตรวจสอบหน้างาน การอ่านไดอะแกรม/หลักการทำงาน และหาอะไหล่เทียบตามข้อความที่พบ และหากเป็น EV_AUTO ให้ครอบคลุมด้าน OBD2 มอเตอร์ไซค์ด้วย)
5. ยังไม่สรุปขั้นตอนการซ่อมเชิงลึกในขั้นนี้ ให้สรุปเฉพาะภาพรวมสั้นๆ (brief_summary_th), รายการอุปกรณ์/จุดที่เห็น (detected_items), คำเตือนความปลอดภัยเบื้องต้นสั้นๆ (safety_precheck_th) และตอบกลับเป็น JSON ตาม Schema ที่กำหนดเท่านั้น`;

export async function triageEngineeringImage(params: {
  images: AnalysisImageInput[];
  userHint?: string;
  userMemory?: UserMemoryContext;
}) {
  const ai = getGeminiClient();
  const imageList = params.images.slice(0, 4);
  if (imageList.length === 0) {
    throw new Error('กรุณาแนบภาพหน้างานอย่างน้อย 1 รูป');
  }

  const memBlock = formatUserMemoryContext(params.userMemory);
  const imageParts = imageList.flatMap((img, idx) => [
    {
      text: `[ภาพหน้างานที่ ${idx + 1}/${imageList.length}${img.label ? ` — ${img.label}` : ''}]`,
    },
    {
      inlineData: {
        mimeType: img.mimeType,
        data: img.imageBase64,
      },
    },
  ]);

  const response = await withRetryAndTimeout('gemini_image_triage', async () => {
    return ai.models.generateContent({
      model: MODEL_PRIMARY,
      contents: {
        parts: [
          ...imageParts,
          {
            text: `=== ข้อมูลผู้ใช้งาน ===
${memBlock}

จำนวนภาพที่แนบ: ${imageList.length} รูป
${params.userHint ? `ข้อความเพิ่มเติมจากช่างหน้างาน: ${params.userHint}` : 'ช่างยังไม่ได้พิมพ์คำถามเพิ่มเติม — ให้ตรวจคุณภาพภาพ จัดหมวดสาขา ถอดข้อความ/รหัส OCR และเสนอคำถามแนะนำ 4-6 ข้อ'}

กรุณาตอบกลับเป็น JSON ตาม Schema เท่านั้น ห้ามเดารหัสหรือสเปกที่มองไม่เห็น และยังไม่สรุปวิธีซ่อมเชิงลึก`,
          },
        ],
      },
      config: {
        systemInstruction: BUILDING_TECH_TRIAGE_SYSTEM_PROMPT,
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            image_quality: {
              type: Type.OBJECT,
              properties: {
                status: {
                  type: Type.STRING,
                  description: 'Must be one of: ok, blurry, dark, too_far',
                },
                advice_th: {
                  type: Type.STRING,
                  description: 'Short Thai advice on reshooting or zooming in if not ok, or short readiness note if ok',
                },
              },
              required: ['status', 'advice_th'],
            },
            primary_discipline: {
              type: Type.STRING,
              description: 'Must be one of: MEP, MECH_PIPING, CIVIL_NET, PCB, EV_AUTO',
            },
            secondary_disciplines: {
              type: Type.ARRAY,
              items: {
                type: Type.STRING,
                description: 'Subset of: MEP, MECH_PIPING, CIVIL_NET, PCB, EV_AUTO',
              },
            },
            brief_summary_th: {
              type: Type.STRING,
              description: 'Concise 1-2 sentence Thai overview of what is visible in the photo(s), without deep repair steps yet',
            },
            detected_items: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
              description: 'Visible building equipment, components, panels, pipes, cracks, or diagram blocks',
            },
            ocr_text: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
              description: 'Exact readable text, model codes, ratings, wire labels, or diagram symbols seen in the image only; NEVER fabricate unreadable codes',
            },
            safety_precheck_th: {
              type: Type.STRING,
              description: 'One concise Thai mandatory safety reminder for building technicians matching primary_discipline',
            },
            suggested_questions_th: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
              description: '4 to 6 concise Thai suggested follow-up questions tailored to the detected discipline and OCR text (covering fault check, diagram/principle, and spare part matching)',
            },
          },
          required: [
            'image_quality',
            'primary_discipline',
            'secondary_disciplines',
            'brief_summary_th',
            'detected_items',
            'ocr_text',
            'safety_precheck_th',
            'suggested_questions_th',
          ],
        },
      },
    });
  });

  const parsed = JSON.parse((response.text ?? '{}').trim());
  return normalizeImageTriageResponse(parsed);
}

export async function analyzeEngineeringImage(params: {
  imageBase64?: string;
  mimeType?: string;
  images?: AnalysisImageInput[];
  autoDetectDiscipline?: boolean;
  quickAction?: string;
  equipmentHint?: string;
  userQuestion?: string;
  triageContext?: ImageTriageContextInput;
  userMemory?: UserMemoryContext;
  verifiedKnowledge?: VerifiedKnowledgeContextItem[];
  knowledgeDocs?: KnowledgeContextDoc[];
}) {
  const ai = getGeminiClient();
  const memBlock = formatUserMemoryContext(params.userMemory);
  const verifiedBlock = formatVerifiedKnowledgeContext(params.verifiedKnowledge);
  const kbBlock = formatKnowledgeContext(params.knowledgeDocs ?? []);

  const imageList: AnalysisImageInput[] =
    params.images && params.images.length > 0
      ? params.images.slice(0, 4)
      : params.imageBase64 && params.mimeType
        ? [{ imageBase64: params.imageBase64, mimeType: params.mimeType, label: 'รูปที่ 1' }]
        : [];

  if (imageList.length === 0) {
    throw new Error('กรุณาแนบภาพหน้างานอย่างน้อย 1 รูป');
  }

  const quickFocusText =
    params.quickAction && QUICK_ACTION_INSTRUCTIONS[params.quickAction]
      ? `\n${QUICK_ACTION_INSTRUCTIONS[params.quickAction]}`
      : '';

  const disciplineInstruction =
    params.autoDetectDiscipline || !params.equipmentHint
      ? 'AUTO-DETECT: ตรวจจับสาขาวิศวกรรมอัตโนมัติจากภาพ (ระบุเป็นหนึ่งใน 5 สาขาหลัก: MEP / EV/Auto / PCB / Mechanical/Piping / Civil/Network) และเลือกมาตรการความปลอดภัยให้ตรงกับสาขาที่ตรวจพบเป็นอันดับแรก'
      : `สาขางานที่ผู้ใช้อ้างอิง: ${params.equipmentHint} (หากภาพจริงอยู่คนละสาขาให้ระบุสาขาที่ตรวจพบจริงอย่างตรงไปตรงมา)`;

  const imageParts = imageList.flatMap((img, idx) => [
    {
      text: `[ภาพหน้างานที่ ${idx + 1}/${imageList.length}${img.label ? ` — ${img.label}` : ''}]`,
    },
    {
      inlineData: {
        mimeType: img.mimeType,
        data: img.imageBase64,
      },
    },
  ]);

  const triageContextBlock = params.triageContext
    ? `\n=== ผลการสแกนภาพขั้นที่ 1 (Stage-1 Triage สำหรับช่างอาคาร) ===\nสาขาหลักที่ตรวจพบ: ${params.triageContext.primary_discipline}${
        params.triageContext.secondary_disciplines?.length
          ? ` | สาขารอง: ${params.triageContext.secondary_disciplines.join(', ')}`
          : ''
      }\n${
        params.triageContext.brief_summary_th
          ? `สรุปภาพรวมขั้นที่ 1: ${params.triageContext.brief_summary_th}\n`
          : ''
      }${
        params.triageContext.ocr_text?.length
          ? `ข้อความ/รหัส OCR ที่อ่านได้จริง: ${params.triageContext.ocr_text.join(' | ')}\n`
          : ''
      }`
    : '';

  const response = await withRetryAndTimeout('gemini_image_analysis', async () => {
    return ai.models.generateContent({
      model: MODEL_PRIMARY,
      contents: {
        parts: [
          ...imageParts,
          {
            text: `=== USER PROFILE & MEMORY (ผู้ถาม) ===
${memBlock}

จำนวนภาพที่แนบมาวิเคราะห์ร่วมกัน: ${imageList.length} รูป (เชื่อมโยงภาพรวม + ภาพเจาะปลอกสาย/เนมเพลต/ขั้วต่อเข้าด้วยกัน หากข้อความหรือสายบางส่วนไม่ชัดห้ามเดา)
${disciplineInstruction}${quickFocusText}${triageContextBlock}
คำถามหรืออาการเพิ่มเติมจากหน้างาน: ${params.userQuestion || 'เตือนความปลอดภัยตามสาขางานก่อนเสมอ สรุปหลักการทำงาน ไล่สาย/สีสาย/เบอร์ขาทีละเส้น สร้างแผนผัง Mermaid จัดกลุ่มโซนชัดเจน ชี้จุดจิ้มมิเตอร์และจุดถ่ายรูปเจาะเพิ่ม และสรุปสเปกอะไหล่เทียบสำหรับ Shopee/Lazada'}

=== PRIORITY 1: VERIFIED KNOWLEDGE BASE (คลังความรู้จริงที่ยืนยันแล้ว) ===
${verifiedBlock}

=== PRIORITY 2: UPLOADED MANUALS ===
${kbBlock}

ข้อกำหนดการวิเคราะห์หน้างานอย่างเคร่งครัด:
1. ระบุสาขาวิศวกรรมที่ตรวจพบ (discipline: MEP / EV/Auto / PCB / Mechanical/Piping / Civil/Network) และประเภทภาพ (image_type)
2. เตือนความปลอดภัยตามประเภทงานก่อนเสมอใน field_safety_checklist (mandatory_before_touch = true สำหรับข้อบังคับก่อนแตะ):
   - MEP (ไฟฟ้าอาคาร/ตู้คอนโทรล): ตัดไฟเมน ล็อก LOTO และใช้มัลติมิเตอร์วัดไฟ 220V-380V ยืนยัน 0V (Test-Before-Touch) ก่อนแตะสายหรือขั้วต่อทุกครั้ง
   - EV/Auto (ยานยนต์/EV): ปิดสวิตช์กุญแจ ถอดขั้วลบแบตเตอรี่ 12V (-) ห้ามแตะสายไฟสีส้มแรงดันสูง HV รถ EV (300V-800V) โดยไม่มีการปลด Service Plug และถุงมือฉนวน
   - PCB (อิเล็กทรอนิกส์/บอร์ด): ปลดไฟ AC/DC คายประจุตัวเก็บประจุแรงสูง (HV Capacitor) วัดแรงดันตกค้าง < 5V และป้องกัน ESD
   - Mechanical/Piping (ท่อ/เครื่องกล): ปิดวาล์วแยกท่อ ระบายแรงดันคงค้างเป็น 0 bar ระวังอุณหภูมิสูง/ของเหลวร้อน/สารทำความเย็น และล็อกมอเตอร์ขับ
   - Civil/Network (โยธา/เครือข่าย): ตรวจความแข็งแรงโครงสร้าง/จุดยึดก่อนทำงานที่สูง ตัดไฟ PoE/UPS และเช็กแนวสายไฟก่อนเจาะ
3. สรุปหลักการทำงานของระบบจากภาพ (operating_principle) ให้ชัดเจนและตรงตามหลักฐานที่เห็นจริง
4. สร้างตารางไล่สาย/สีสาย/เบอร์ขา/เส้นทางทีละเส้น (wire_trace_table) ให้ครบทุกคอลัมน์: ต้นทาง (from_point), สีสาย/เบอร์ปลอกสาย/เบอร์ขา/ท่อ (wire_or_path), สัญญาณ/แรงดัน/สื่อ (signal_or_medium), ปลายทาง (to_point), หน้าที่ (notes) และระบุทุกแถวอย่างเคร่งครัดว่าเป็น "VERIFIED_FROM_IMAGE" หรือ "POSSIBLE_ASSUMPTION"
5. สร้างโค้ด Mermaid.js (mermaid_diagram) แบบ flowchart TD ใช้ subgraph แยกโซนชัดเจนไม่ให้เส้นตัดทับกัน ห้ามใส่ markdown fence และครอบข้อความภาษาไทยหรือสัญลักษณ์พิเศษด้วยคำพูดคู่เสมอ เช่น N1["เบรกเกอร์หลัก 2P"]
6. ชี้จุดจิ้มมิเตอร์เช็กเสียอย่างเป็นระบบใน meter_probe_points (ระบุจุดวัด, ย่านมิเตอร์, ค่าปกติที่ควรได้, อาการเมื่อเสีย) และระบุจุดที่ควรถ่ายรูปเจาะเพิ่มใน closeup_photo_targets เมื่อภาพเบลอ/ถูกบัง/มุมแคบ
7. สรุปสเปกสำคัญสำหรับค้นหาอะไหล่เทียบใน Shopee/Lazada (spare_part_specs) เฉพาะอุปกรณ์ที่เห็นจริง ห้ามเดารหัสหรือ Part Number ที่อ่านไม่ออก
8. ห้ามเดาข้อมูลที่มองไม่เห็นเด็ดขาด แยกชัดเจนระหว่าง verified_from_image ("เห็นจริงจากภาพ"), possible_assumption ("สันนิษฐานตามมาตรฐาน"), technical_reference และ recommended_checks`,
          },
        ],
      },
      config: {
        systemInstruction: CORE_SYSTEM_RULES,
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            image_type: { type: Type.STRING },
            discipline: { type: Type.STRING },
            operating_principle: { type: Type.STRING },
            wire_trace_table: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  line_no: { type: Type.INTEGER },
                  wire_or_path: { type: Type.STRING },
                  from_point: { type: Type.STRING },
                  to_point: { type: Type.STRING },
                  signal_or_medium: { type: Type.STRING },
                  status_basis: {
                    type: Type.STRING,
                    description: 'Must be VERIFIED_FROM_IMAGE or POSSIBLE_ASSUMPTION',
                  },
                  notes: { type: Type.STRING },
                },
                required: [
                  'line_no',
                  'wire_or_path',
                  'from_point',
                  'to_point',
                  'signal_or_medium',
                  'status_basis',
                  'notes',
                ],
              },
            },
            mermaid_diagram: {
              type: Type.STRING,
              description:
                'Valid Mermaid flowchart using subgraph zones so connectors do not cross, no markdown fences',
            },
            field_safety_checklist: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  action: { type: Type.STRING },
                  reason: { type: Type.STRING },
                  mandatory_before_touch: { type: Type.BOOLEAN },
                },
                required: ['action', 'reason', 'mandatory_before_touch'],
              },
            },
            meter_probe_points: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  point_name: { type: Type.STRING },
                  measurement_mode: { type: Type.STRING },
                  expected_reading: { type: Type.STRING },
                  fault_indication: { type: Type.STRING },
                },
                required: [
                  'point_name',
                  'measurement_mode',
                  'expected_reading',
                  'fault_indication',
                ],
              },
            },
            closeup_photo_targets: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
            },
            spare_part_specs: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  part_name: { type: Type.STRING },
                  key_spec: { type: Type.STRING },
                  search_keyword: { type: Type.STRING },
                  discipline: { type: Type.STRING },
                },
                required: ['part_name', 'key_spec', 'search_keyword', 'discipline'],
              },
            },
            detected_equipment: { type: Type.ARRAY, items: { type: Type.STRING } },
            extracted_text_and_labels: { type: Type.ARRAY, items: { type: Type.STRING } },
            connection_analysis: { type: Type.ARRAY, items: { type: Type.STRING } },
            anomalies: { type: Type.ARRAY, items: { type: Type.STRING } },
            verified_from_image: { type: Type.ARRAY, items: { type: Type.STRING } },
            technical_reference: { type: Type.ARRAY, items: { type: Type.STRING } },
            possible_assumption: { type: Type.ARRAY, items: { type: Type.STRING } },
            recommended_checks: { type: Type.ARRAY, items: { type: Type.STRING } },
            safety_warnings: { type: Type.ARRAY, items: { type: Type.STRING } },
            summary: { type: Type.STRING },
            sources: { type: Type.ARRAY, items: SOURCE_CITATION_SCHEMA },
          },
          required: [
            'image_type',
            'discipline',
            'operating_principle',
            'wire_trace_table',
            'mermaid_diagram',
            'field_safety_checklist',
            'meter_probe_points',
            'closeup_photo_targets',
            'spare_part_specs',
            'detected_equipment',
            'extracted_text_and_labels',
            'connection_analysis',
            'anomalies',
            'verified_from_image',
            'technical_reference',
            'possible_assumption',
            'recommended_checks',
            'safety_warnings',
            'summary',
            'sources',
          ],
        },
      },
    });
  });

  const parsed = JSON.parse((response.text ?? '{}').trim());
  if (typeof parsed.mermaid_diagram === 'string') {
    parsed.mermaid_diagram = parsed.mermaid_diagram
      .replace(/^```mermaid\s*/i, '')
      .replace(/^```\s*/i, '')
      .replace(/\s*```$/i, '')
      .trim();
  }
  return parsed;
}

export async function runTechnicalDiagnosis(params: {
  domain: string;
  equipmentName: string;
  symptom: string;
  measurements?: string;
  history?: string;
  userMemory?: UserMemoryContext;
  verifiedKnowledge?: VerifiedKnowledgeContextItem[];
  knowledgeDocs?: KnowledgeContextDoc[];
}) {
  const ai = getGeminiClient();
  const memBlock = formatUserMemoryContext(params.userMemory);
  const verifiedBlock = formatVerifiedKnowledgeContext(params.verifiedKnowledge);
  const kbBlock = formatKnowledgeContext(params.knowledgeDocs ?? []);

  const response = await withRetryAndTimeout('gemini_technical_diagnosis', async () => {
    return ai.models.generateContent({
      model: MODEL_PRIMARY,
      contents: `=== USER PROFILE & MEMORY (ผู้ถาม) ===
${memBlock}

ระบบงาน (Domain): ${params.domain}
อุปกรณ์ / รุ่น: ${params.equipmentName}
อาการผิดปกติที่พบ: ${params.symptom}
ค่าที่ตรวจวัดได้หน้างาน (หลักฐาน): ${params.measurements || 'ยังไม่มีค่าตรวจวัดเพิ่มเติม'}
ประวัติการซ่อม/สภาพแวดล้อม: ${params.history || 'ไม่ระบุ'}

=== PRIORITY 1: VERIFIED KNOWLEDGE BASE (คลังความรู้จริงที่ยืนยันแล้ว) ===
${verifiedBlock}

=== PRIORITY 2: UPLOADED MANUALS ===
${kbBlock}

วิเคราะห์แบบ Root Cause Analysis เรียงลำดับจุดตรวจสอบจากความปลอดภัยและความน่าจะเป็นสูงสุดก่อน ระบุจุดวัด เครื่องมือ ค่าที่คาดหวัง วิธีแปลผล แนวทางแก้ไข และการทดสอบหลังซ่อม ห้ามแนะนำให้เปลี่ยนอะไหล่แบบสุ่มโดยไม่มีการตรวจวัดยืนยัน`,
      config: {
        systemInstruction: CORE_SYSTEM_RULES,
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            domain: { type: Type.STRING },
            symptom_summary: { type: Type.STRING },
            possible_causes: { type: Type.ARRAY, items: { type: Type.STRING } },
            inspection_priority_steps: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  priority: { type: Type.INTEGER },
                  check_point: { type: Type.STRING },
                  tool_required: { type: Type.STRING },
                  expected_value: { type: Type.STRING },
                  interpretation: { type: Type.STRING },
                  corrective_action: { type: Type.STRING },
                },
                required: [
                  'priority',
                  'check_point',
                  'tool_required',
                  'expected_value',
                  'interpretation',
                  'corrective_action',
                ],
              },
            },
            post_repair_verification: { type: Type.ARRAY, items: { type: Type.STRING } },
            safety_warnings: { type: Type.ARRAY, items: { type: Type.STRING } },
            evidence_gaps: { type: Type.ARRAY, items: { type: Type.STRING } },
            sources: { type: Type.ARRAY, items: SOURCE_CITATION_SCHEMA },
          },
          required: [
            'domain',
            'symptom_summary',
            'possible_causes',
            'inspection_priority_steps',
            'post_repair_verification',
            'safety_warnings',
            'evidence_gaps',
            'sources',
          ],
        },
      },
    });
  });

  return JSON.parse((response.text ?? '{}').trim());
}

export async function extractDocumentContent(params: {
  fileBase64: string;
  mimeType: string;
  fileName: string;
}) {
  const ai = getGeminiClient();

  const response = await withRetryAndTimeout('gemini_extract_document', async () => {
    return ai.models.generateContent({
      model: MODEL_PRIMARY,
      contents: {
        parts: [
          {
            inlineData: {
              mimeType: params.mimeType,
              data: params.fileBase64,
            },
          },
          {
            text: `เอกสารชื่อ: ${params.fileName}
สกัดข้อความทางวิศวกรรม ข้อมูลสเปก ตารางค่าพิกัด หมายเลขหน้า (ถ้ามี) และหัวข้อสำคัญจากเอกสารนี้อย่างครบถ้วนและถูกต้อง ห้ามเติมข้อมูลที่ไม่มีอยู่ในเอกสาร`,
          },
        ],
      },
      config: {
        systemInstruction:
          'คุณคือระบบสกัดข้อมูลเอกสารวิศวกรรม (Technical Document Extractor) สกัดเนื้อหาตรงตามต้นฉบับ ระบุเลขหน้าหรือหัวข้อให้ชัดเจนเมื่อปรากฏในเอกสาร',
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            extractedText: { type: Type.STRING, description: 'Extracted technical text with page/section markers preserved' },
            summary: { type: Type.STRING, description: 'Concise Thai/English technical summary under 400 characters' },
            pageCount: { type: Type.INTEGER },
            sections: { type: Type.ARRAY, items: { type: Type.STRING } },
            tags: { type: Type.ARRAY, items: { type: Type.STRING } },
          },
          required: ['extractedText', 'summary', 'pageCount', 'sections', 'tags'],
        },
      },
    });
  });

  return JSON.parse((response.text ?? '{}').trim());
}

export async function generateMermaidDiagram(params: {
  diagramType: string;
  description: string;
  existingCode?: string;
  syntaxError?: string;
}) {
  const ai = getGeminiClient();

  const taskInstruction = params.syntaxError
    ? `แก้ไข Syntax Error ของ Mermaid.js ต่อไปนี้โดยรักษาโหนดและข้อมูลวิศวกรรมเดิมทั้งหมดไว้:\n\nMermaid Code เดิม:\n${params.existingCode}\n\nError ที่พบ:\n${params.syntaxError}`
    : `สร้าง Mermaid.js Diagram ประเภท "${params.diagramType}" จากคำอธิบายต่อไปนี้:\n${params.description}`;

  const response = await withRetryAndTimeout('gemini_mermaid_diagram', async () => {
    return ai.models.generateContent({
      model: MODEL_PRIMARY,
      contents: `${taskInstruction}

ข้อกำหนด Mermaid.js ที่ต้องปฏิบัติอย่างเคร่งครัด:
- ส่งเฉพาะโค้ด Mermaid ที่ Valid (ห้ามใส่ markdown \`\`\`mermaid fence ในฟิลด์ mermaidCode)
- ใช้ flowchart TD หรือ flowchart LR หรือ sequenceDiagram หรือ stateDiagram-v2 ที่เสถียรกับ Mermaid v12
- ครอบข้อความที่มีสัญลักษณ์พิเศษ วงเล็บ หรือภาษาไทยด้วยเครื่องหมายคำพูดคู่เสมอ เช่น A["เบรกเกอร์หลัก (MCCB 100A)"]
- ห้ามใช้เครื่องหมาย quote ซ้อนภายในข้อความโหนด`,
      config: {
        systemInstruction: 'คุณคือวิศวกรออกแบบแผนภาพระบบ (Mermaid.js Technical Diagram Architect) ตอบกลับตาม JSON Schema เท่านั้น',
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            title: { type: Type.STRING },
            mermaidCode: { type: Type.STRING },
            notes: { type: Type.STRING },
          },
          required: ['title', 'mermaidCode', 'notes'],
        },
      },
    });
  });

  const parsed = JSON.parse((response.text ?? '{}').trim());
  if (typeof parsed.mermaidCode === 'string') {
    parsed.mermaidCode = parsed.mermaidCode
      .replace(/^```mermaid\s*/i, '')
      .replace(/^```\s*/i, '')
      .replace(/\s*```$/i, '')
      .trim();
  }
  return parsed;
}

function cosineSimilarity(a: number[], b: number[]): number {
  if (a.length !== b.length || a.length === 0) return 0;
  let dot = 0;
  let magA = 0;
  let magB = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    magA += a[i] * a[i];
    magB += b[i] * b[i];
  }
  if (magA === 0 || magB === 0) return 0;
  return dot / (Math.sqrt(magA) * Math.sqrt(magB));
}

function keywordScore(query: string, text: string): number {
  const qTokens = query
    .toLowerCase()
    .split(/[\s,;:/()\-]+/)
    .filter((t) => t.length >= 2);
  if (qTokens.length === 0) return 0;
  const hay = text.toLowerCase();
  let hits = 0;
  for (const tok of qTokens) {
    if (hay.includes(tok)) hits += 1;
  }
  return hits / qTokens.length;
}

/**
 * Semantic Search over Knowledge Base documents using Gemini Embedding 2 (vector cosine similarity)
 * blended with lexical keyword matching, with automatic graceful fallback if embeddings fail.
 */
export async function rankKnowledgeDocsSemantic(
  query: string,
  docs: Array<{ id: string; title: string; summary: string; extractedText: string; tags: string[] }>
): Promise<{
  method: 'VECTOR_EMBEDDINGS_HYBRID' | 'LEXICAL_FALLBACK';
  ranked: Array<{ id: string; score: number; matchedSnippet: string }>;
}> {
  if (docs.length === 0) {
    return { method: 'LEXICAL_FALLBACK', ranked: [] };
  }

  const buildSnippet = (doc: { extractedText: string; summary: string }) => {
    const qWords = query.toLowerCase().split(/\s+/).filter((w) => w.length >= 2);
    const lines = doc.extractedText.split('\n').filter((l) => l.trim().length > 0);
    const matchLine = lines.find((l) => qWords.some((w) => l.toLowerCase().includes(w)));
    return (matchLine || doc.summary || doc.extractedText).slice(0, 280);
  };

  try {
    const ai = getGeminiClient();
    const contents = [
      query.slice(0, 1500),
      ...docs.map((d) => `${d.title}\n${d.tags.join(', ')}\n${d.summary}\n${d.extractedText.slice(0, 2000)}`),
    ];
    const embedRes = await withRetryAndTimeout(
      'gemini_embed_semantic_search',
      async () =>
        ai.models.embedContent({
          model: MODEL_EMBEDDING,
          contents,
        }),
      { maxAttempts: 2, timeoutMs: 20_000 }
    );

    const vectors = embedRes.embeddings?.map((e) => e.values ?? []) ?? [];
    if (vectors.length === docs.length + 1 && vectors[0].length > 0) {
      const qVec = vectors[0];
      const ranked = docs
        .map((doc, idx) => {
          const vecSim = cosineSimilarity(qVec, vectors[idx + 1]);
          const lex = keywordScore(query, `${doc.title} ${doc.tags.join(' ')} ${doc.summary} ${doc.extractedText}`);
          const blended = Number((vecSim * 0.7 + lex * 0.3).toFixed(4));
          return { id: doc.id, score: blended, matchedSnippet: buildSnippet(doc) };
        })
        .sort((a, b) => b.score - a.score);
      return { method: 'VECTOR_EMBEDDINGS_HYBRID', ranked };
    }
  } catch (err) {
    structuredLog('warn', 'semantic_embedding_fallback', {
      reason: err instanceof Error ? err.message : String(err),
    });
  }

  const ranked = docs
    .map((doc) => ({
      id: doc.id,
      score: Number(keywordScore(query, `${doc.title} ${doc.tags.join(' ')} ${doc.summary} ${doc.extractedText}`).toFixed(4)),
      matchedSnippet: buildSnippet(doc),
    }))
    .sort((a, b) => b.score - a.score);

  return { method: 'LEXICAL_FALLBACK', ranked };
}
