import 'dotenv/config';
import express, { type Request, type Response, type NextFunction } from 'express';
import { enqueuePdpaSafeKnowledge } from '../staff-main/src/server/services/knowledgeOutbox.ts';
import path from 'path';
import { fileURLToPath } from 'url';
import { z } from 'zod';
import {
  analyzeEngineeringQuery,
  analyzeEngineeringImage,
  triageEngineeringImage,
  runTechnicalDiagnosis,
  extractDocumentContent,
  generateMermaidDiagram,
  rankKnowledgeDocsSemantic,
  isGeminiConfigured,
} from './server/geminiService.ts';
import {
  shopeeAdapter,
  lazadaAdapter,
  runMarketplaceAdapterDiagnostic,
} from './server/marketplaceAdapters.ts';
import { createRateLimiter, structuredLog } from './server/reliability.ts';
import { checkReferenceLink, fetchProductUrlMetadata } from './server/safeFetch.ts';
import {
  calcOhmsLaw,
  calcPowerPhase,
  calcCurrentFromPower,
  calcVoltageDrop,
  calcPowerFactorCorrection,
  calcMechanicalTorquePower,
  calcMotorRpm,
  calcPressureForce,
  calcFlowRate,
  calcTemperatureConversion,
  calcPressureConversion,
  calcSuperheatSubcooling,
  calcCoolingCapacity,
} from './src/utils/engineeringCalc.ts';
import { validateSafeExternalUrl } from './src/utils/marketplaceMatcher.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const ALLOWED_IMAGE_MIMES = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif']);
const ALLOWED_DOC_MIMES = new Set(['application/pdf', 'image/jpeg', 'image/png', 'image/webp', 'text/plain']);

const userMemorySchema = z
  .object({
    displayName: z.string().max(120).optional(),
    jobTitle: z.string().max(120).optional(),
    specialty: z.string().max(60).optional(),
    responseStyle: z.enum(['concise', 'detailed', 'step_by_step']).optional(),
    managedAssets: z.string().max(1000).optional(),
    notes: z.string().max(1000).optional(),
  })
  .optional();

const verifiedKnowledgeSchema = z
  .array(
    z.object({
      title: z.string().min(1).max(200),
      discipline: z.string().max(60),
      knowledgeType: z.string().max(60),
      sourceType: z.string().max(120).optional(),
      referenceTitle: z.string().max(240).optional(),
      referenceUrl: z.string().max(1000).optional(),
      linkStatus: z.string().max(40).optional(),
      verifiedBy: z.string().max(200).optional(),
      systemOrBuilding: z.string().max(160),
      content: z.string().max(10000),
      keySpecs: z.string().max(2000).optional(),
      safetyNotes: z.string().max(1500).optional(),
      verifiedDate: z.string().max(40).optional(),
    })
  )
  .max(6)
  .optional();

const knowledgeContextSchema = z
  .array(
    z.object({
      title: z.string().min(1).max(200),
      docType: z.string().max(80),
      category: z.string().max(80),
      excerpt: z.string().max(12000),
      sections: z.array(z.string().max(200)).max(40).optional(),
    })
  )
  .max(8)
  .optional();

const analyzeSchema = z.object({
  prompt: z.string().min(3).max(8000),
  category: z.string().max(100).optional(),
  userMemory: userMemorySchema,
  verifiedKnowledge: verifiedKnowledgeSchema,
  knowledgeDocs: knowledgeContextSchema,
});

const singleImageItemSchema = z.object({
  imageBase64: z.string().min(32).max(15_000_000),
  mimeType: z
    .string()
    .refine((m) => ALLOWED_IMAGE_MIMES.has(m), 'รองรับเฉพาะไฟล์ภาพ JPEG, PNG, WEBP หรือ GIF'),
  label: z.string().max(120).optional(),
});

const imageTriageSchema = z.object({
  images: z.array(singleImageItemSchema).min(1).max(4),
  userHint: z.string().max(1000).optional(),
  userMemory: userMemorySchema,
});

const triageContextSchema = z
  .object({
    primary_discipline: z.string().max(40),
    secondary_disciplines: z.array(z.string().max(40)).max(5).optional(),
    ocr_text: z.array(z.string().max(300)).max(40).optional(),
    brief_summary_th: z.string().max(1000).optional(),
  })
  .optional();

const imageAnalysisSchema = z
  .object({
    imageBase64: z.string().min(32).max(15_000_000).optional(),
    mimeType: z
      .string()
      .refine((m) => ALLOWED_IMAGE_MIMES.has(m), 'รองรับเฉพาะไฟล์ภาพ JPEG, PNG, WEBP หรือ GIF')
      .optional(),
    images: z.array(singleImageItemSchema).min(1).max(4).optional(),
    autoDetectDiscipline: z.boolean().optional(),
    quickAction: z
      .enum([
        'explain_and_trace',
        'wire_color_pin_table',
        'mermaid_diagram',
        'meter_probe_points',
        'spare_part_specs',
      ])
      .optional(),
    equipmentHint: z.string().max(160).optional(),
    userQuestion: z.string().max(3000).optional(),
    triageContext: triageContextSchema,
    userMemory: userMemorySchema,
    verifiedKnowledge: verifiedKnowledgeSchema,
    knowledgeDocs: knowledgeContextSchema,
  })
  .refine((data) => Boolean((data.images && data.images.length > 0) || (data.imageBase64 && data.mimeType)), {
    message: 'กรุณาอัปโหลดภาพหน้างานอย่างน้อย 1 รูป',
  });

const diagnosisSchema = z.object({
  domain: z.string().min(2).max(100),
  equipmentName: z.string().min(1).max(200),
  symptom: z.string().min(3).max(4000),
  measurements: z.string().max(3000).optional(),
  history: z.string().max(3000).optional(),
  userMemory: userMemorySchema,
  verifiedKnowledge: verifiedKnowledgeSchema,
  knowledgeDocs: knowledgeContextSchema,
});

const extractDocSchema = z.object({
  fileBase64: z.string().min(8).max(15_000_000),
  mimeType: z.string().refine((m) => ALLOWED_DOC_MIMES.has(m), 'รองรับเฉพาะไฟล์ PDF, JPEG, PNG, WEBP หรือ TXT'),
  fileName: z.string().min(1).max(255),
});

const semanticSearchSchema = z.object({
  query: z.string().min(1).max(1000),
  docs: z
    .array(
      z.object({
        id: z.string().min(1).max(128),
        title: z.string().max(200),
        summary: z.string().max(2000),
        extractedText: z.string().max(25000),
        tags: z.array(z.string().max(100)).max(20),
      })
    )
    .max(50),
});

const diagramSchema = z.object({
  diagramType: z.string().min(2).max(100),
  description: z.string().min(3).max(4000),
});

const diagramFixSchema = z.object({
  diagramType: z.string().min(2).max(100),
  existingCode: z.string().min(3).max(25000),
  syntaxError: z.string().min(1).max(2000),
});

const marketplaceSearchSchema = z.object({
  keyword: z.string().min(1).max(200),
  partNumber: z.string().max(120).optional(),
  brand: z.string().max(100).optional(),
  marketplace: z.enum(['all', 'shopee', 'lazada']).default('all'),
});

async function startServer() {
  const app = express();
  const PORT = Number(process.env.PORT || 3000);

  app.set('trust proxy', 1);
  app.use(express.json({ limit: '28mb' }));

  // Baseline security headers
  app.use((_req: Request, res: Response, next: NextFunction) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    next();
  });

  // Instant zero-dependency readiness probe for Cloud Run
  app.get('/healthz', (_req: Request, res: Response) => {
    res.status(200).json({ status: 'ok', ts: Date.now() });
  });

  const apiLimiter = createRateLimiter({ windowMs: 60_000, maxRequests: 90, label: 'api_v1' });
  const aiLimiter = createRateLimiter({ windowMs: 60_000, maxRequests: 25, label: 'ai_v1' });

  const v1 = express.Router();
  v1.use(apiLimiter);

  // 1. Health Check Endpoint (Part 17)
  v1.get('/health', async (_req: Request, res: Response) => {
    const [shopee, lazada] = await Promise.all([
      shopeeAdapter.healthCheck(),
      lazadaAdapter.healthCheck(),
    ]);
    res.json({
      status: 'ok',
      service: 'engineering-ai-assistant',
      apiVersion: 'v1',
      timestamp: new Date().toISOString(),
      geminiConfigured: isGeminiConfigured(),
      marketplaces: {
        shopee,
        lazada,
      },
    });
  });

  // 2. Engineering AI Core (Part 3)
  v1.post('/ai/analyze', aiLimiter, async (req: Request, res: Response, next: NextFunction) => {
    try {
      const parsed = analyzeSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'ข้อมูลคำขอไม่ถูกต้อง', details: parsed.error.flatten() });
        return;
      }
      const data = await analyzeEngineeringQuery(parsed.data);
      res.json({ ok: true, data });
    } catch (err) {
      next(err);
    }
  });

  // 3a. Stage-1 Image Triage for Building & Facility Technicians (Quality + 5-Discipline + OCR + Suggested Questions)
  v1.post('/ai/image-triage', aiLimiter, async (req: Request, res: Response, next: NextFunction) => {
    try {
      const parsed = imageTriageSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'ไฟล์ภาพไม่ถูกต้อง กรุณาแนบภาพหน้างานอย่างน้อย 1 รูป', details: parsed.error.flatten() });
        return;
      }
      const data = await triageEngineeringImage(parsed.data);
      res.json({ ok: true, data });
    } catch (err) {
      next(err);
    }
  });

  // 3b. Stage-2 Advanced Deep Image Analysis (Part 5)
  v1.post('/ai/image-analysis', aiLimiter, async (req: Request, res: Response, next: NextFunction) => {
    try {
      const parsed = imageAnalysisSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'ไฟล์ภาพหรือข้อมูลประกอบไม่ถูกต้อง', details: parsed.error.flatten() });
        return;
      }
      const data = await analyzeEngineeringImage(parsed.data);
      res.json({ ok: true, data });
    } catch (err) {
      next(err);
    }
  });

  // 4. Technical Diagnosis RCA (Part 6)
  v1.post('/ai/diagnosis', aiLimiter, async (req: Request, res: Response, next: NextFunction) => {
    try {
      const parsed = diagnosisSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'กรุณากรอกข้อมูลอุปกรณ์และอาการผิดปกติให้ครบถ้วน', details: parsed.error.flatten() });
        return;
      }
      const data = await runTechnicalDiagnosis(parsed.data);
      res.json({ ok: true, data });
    } catch (err) {
      next(err);
    }
  });

  // 5. Knowledge Base Document Text Extraction (Part 4)
  v1.post('/ai/extract-document', aiLimiter, async (req: Request, res: Response, next: NextFunction) => {
    try {
      const parsed = extractDocSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'ไฟล์ไม่รองรับหรือขนาดเกินกำหนด', details: parsed.error.flatten() });
        return;
      }
      const data = await extractDocumentContent(parsed.data);
      res.json({ ok: true, data });
    } catch (err) {
      next(err);
    }
  });

  // 6. Semantic Search with Gemini Embedding 2 + Lexical Fallback (Part 4)
  v1.post('/ai/semantic-search', aiLimiter, async (req: Request, res: Response, next: NextFunction) => {
    try {
      const parsed = semanticSearchSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'พารามิเตอร์ค้นหาไม่ถูกต้อง', details: parsed.error.flatten() });
        return;
      }
      const data = await rankKnowledgeDocsSemantic(parsed.data.query, parsed.data.docs);
      res.json({ ok: true, data });
    } catch (err) {
      next(err);
    }
  });

  // 7. Diagram Generator & Auto Syntax Repair (Part 8)
  v1.post('/ai/diagram', aiLimiter, async (req: Request, res: Response, next: NextFunction) => {
    try {
      const parsed = diagramSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'กรุณาระบุประเภทและคำอธิบายไดอะแกรม', details: parsed.error.flatten() });
        return;
      }
      const data = await generateMermaidDiagram(parsed.data);
      res.json({ ok: true, data });
    } catch (err) {
      next(err);
    }
  });

  v1.post('/ai/diagram/fix', aiLimiter, async (req: Request, res: Response, next: NextFunction) => {
    try {
      const parsed = diagramFixSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'ข้อมูลสำหรับแก้ไข Mermaid Syntax ไม่ครบถ้วน', details: parsed.error.flatten() });
        return;
      }
      const data = await generateMermaidDiagram({
        diagramType: parsed.data.diagramType,
        description: 'Repair syntax error',
        existingCode: parsed.data.existingCode,
        syntaxError: parsed.data.syntaxError,
      });
      res.json({ ok: true, data });
    } catch (err) {
      next(err);
    }
  });

  // 8. Deterministic Engineering Calculator API (Part 7)
  v1.post('/calculate', (req: Request, res: Response) => {
    const { calculator, params } = req.body ?? {};
    if (typeof calculator !== 'string' || !params || typeof params !== 'object') {
      res.status(400).json({ error: 'กรุณาระบุสูตรคำนวณ (calculator) และค่าพารามิเตอร์ (params)' });
      return;
    }
    try {
      let result;
      switch (calculator) {
        case 'ohms_law':
          result = calcOhmsLaw(params);
          break;
        case 'power_phase':
          result = calcPowerPhase(params);
          break;
        case 'current_from_power':
          result = calcCurrentFromPower(params);
          break;
        case 'voltage_drop':
          result = calcVoltageDrop(params);
          break;
        case 'pf_correction':
          result = calcPowerFactorCorrection(params);
          break;
        case 'mechanical_torque_power':
          result = calcMechanicalTorquePower(params);
          break;
        case 'motor_rpm':
          result = calcMotorRpm(params);
          break;
        case 'pressure_force':
          result = calcPressureForce(params);
          break;
        case 'flow_rate':
          result = calcFlowRate(params);
          break;
        case 'temp_conversion':
          result = calcTemperatureConversion(params);
          break;
        case 'pressure_conversion':
          result = calcPressureConversion(params);
          break;
        case 'superheat_subcooling':
          result = calcSuperheatSubcooling(params);
          break;
        case 'cooling_capacity':
          result = calcCoolingCapacity(params);
          break;
        default:
          res.status(400).json({ error: `ไม่รองรับสูตรคำนวณ: ${calculator}` });
          return;
      }
      res.json({ ok: true, calculator, result, calculatedAt: new Date().toISOString() });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'ค่าคำนวณไม่ถูกต้อง' });
    }
  });

  // 9. Marketplace Adapters (Shopee & Lazada — Part 10, 11, 12)
  v1.get('/marketplace/status', async (_req: Request, res: Response) => {
    const [shopee, lazada] = await Promise.all([
      shopeeAdapter.healthCheck(),
      lazadaAdapter.healthCheck(),
    ]);
    res.json({ ok: true, adapters: [shopee, lazada], checkedAt: new Date().toISOString() });
  });

  v1.post('/marketplace/search', async (req: Request, res: Response, next: NextFunction) => {
    try {
      const parsed = marketplaceSearchSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'พารามิเตอร์ค้นหา Marketplace ไม่ถูกต้อง', details: parsed.error.flatten() });
        return;
      }
      const { keyword, partNumber, brand, marketplace } = parsed.data;
      const results = [];
      if (marketplace === 'all' || marketplace === 'shopee') {
        results.push(await shopeeAdapter.searchProducts({ keyword, partNumber, brand }));
      }
      if (marketplace === 'all' || marketplace === 'lazada') {
        results.push(await lazadaAdapter.searchProducts({ keyword, partNumber, brand }));
      }
      res.json({ ok: true, results, queriedAt: new Date().toISOString() });
    } catch (err) {
      next(err);
    }
  });

  v1.post('/marketplace/validate-url', (req: Request, res: Response) => {
    const url = typeof req.body?.url === 'string' ? req.body.url : '';
    const marketplace = req.body?.marketplace;
    if (marketplace === 'Shopee Thailand') {
      res.json({ ok: true, validation: shopeeAdapter.validateProductLink(url) });
      return;
    }
    if (marketplace === 'Lazada Thailand') {
      res.json({ ok: true, validation: lazadaAdapter.validateProductLink(url) });
      return;
    }
    res.json({ ok: true, validation: validateSafeExternalUrl(url) });
  });

  v1.post('/marketplace/demo-test', async (req: Request, res: Response) => {
    const simulateShopeeFailure = Boolean(req.body?.simulateShopeeFailure);
    const report = await runMarketplaceAdapterDiagnostic(simulateShopeeFailure);
    res.json({ ok: true, report });
  });

  // 10. Verified Knowledge Reference Link Verification (HTTPS + SSRF-safe)
  v1.post('/knowledge/check-link', aiLimiter, async (req: Request, res: Response, next: NextFunction) => {
    try {
      const url = typeof req.body?.url === 'string' ? req.body.url : '';
      const result = await checkReferenceLink(url);
      res.json({ ok: true, result });
    } catch (err) {
      next(err);
    }
  });

  v1.post('/knowledge/feedback', aiLimiter, (req: Request, res: Response) => {
    const saved = enqueuePdpaSafeKnowledge({
      industryPack: String(req.body?.industryPack || 'GENERAL_SERVICE'),
      equipmentCategory: String(req.body?.equipmentCategory || 'GENERAL'),
      symptomOrDtc: String(req.body?.symptomOrDtc || ''),
      measuredValues: req.body?.measuredValues || {},
      partsReplaced: Array.isArray(req.body?.partsReplaced)
        ? req.body.partsReplaced.map(String)
        : [],
      fixSummary: String(req.body?.fixSummary || ''),
      aiFeedbackScore: Number(req.body?.aiFeedbackScore ?? 1),
      tenant_id: String(req.body?.tenant_id || req.headers['x-tenant-id'] || 'field-diag'),
    });
    res.status(201).json({ ok: true, record: saved });
  });

  // 11. Auto-Fetch Product Image & OpenGraph Metadata (HTTPS + SSRF-safe with graceful anti-bot fallback)
  v1.post('/marketplace/fetch-metadata', aiLimiter, async (req: Request, res: Response, next: NextFunction) => {
    try {
      const url = typeof req.body?.url === 'string' ? req.body.url : '';
      const result = await fetchProductUrlMetadata(url);
      res.json({ ok: true, result });
    } catch (err) {
      next(err);
    }
  });

  app.use('/api/v1', v1);

  // Centralized Error Handler (Part 17)
  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    const message = err instanceof Error ? err.message : 'เกิดข้อผิดพลาดภายในเซิร์ฟเวอร์';
    structuredLog('error', 'api_unhandled_error', { message });

    if (message.includes('API_KEY_INVALID') || message.includes('PERMISSION_DENIED')) {
      res.status(502).json({
        error: 'การเชื่อมต่อ Gemini API ไม่สำเร็จ กรุณาตรวจสอบ GEMINI_API_KEY ใน Settings > Secrets',
        code: 'GEMINI_AUTH_ERROR',
      });
      return;
    }
    if (message.includes('RESOURCE_EXHAUSTED') || message.includes('429')) {
      res.status(429).json({
        error: 'โควตาการเรียกใช้ Gemini API เต็มชั่วคราว กรุณาลองใหม่ภายหลัง',
        code: 'GEMINI_QUOTA_EXCEEDED',
      });
      return;
    }
    res.status(500).json({ error: message, code: 'INTERNAL_ERROR' });
  });

  // Mount Vite in development or static dist in production
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(
      express.static(distPath, {
        setHeaders(res, filePath) {
          if (filePath.endsWith('sw.js') || filePath.endsWith('manifest.webmanifest')) {
            res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
          }
        },
      })
    );
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    structuredLog('info', 'server_started', {
      port: PORT,
      env: process.env.NODE_ENV || 'development',
      geminiConfigured: isGeminiConfigured(),
    });
  });
}

startServer().catch((err) => {
  structuredLog('error', 'server_boot_failed', { error: err instanceof Error ? err.message : String(err) });
  process.exit(1);
});
