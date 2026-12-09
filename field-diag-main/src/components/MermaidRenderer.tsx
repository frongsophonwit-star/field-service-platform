import React, { useEffect, useState, useCallback, useRef } from 'react';
import {
  Copy,
  Check,
  Download,
  Wrench,
  ZoomIn,
  ZoomOut,
  RotateCcw,
  Maximize2,
  Minimize2,
  Move,
  Code2,
} from 'lucide-react';
import { apiClient } from '../services/apiClient';

let mermaidLoader: Promise<typeof import('mermaid').default> | null = null;

async function getMermaid() {
  if (!mermaidLoader) {
    mermaidLoader = import('mermaid').then((mod) => {
      const m = mod.default;
      m.initialize({
        startOnLoad: false,
        securityLevel: 'strict',
        theme: 'neutral',
        flowchart: {
          useMaxWidth: false,
          htmlLabels: true,
          curve: 'basis',
          nodeSpacing: 40,
          rankSpacing: 52,
        },
        fontFamily: 'Plus Jakarta Sans, Noto Sans Thai, sans-serif',
      });
      return m;
    });
  }
  return mermaidLoader;
}

/**
 * Strips markdown code fences and stray BOM characters from LLM-generated Mermaid blocks.
 */
export function sanitizeMermaidCode(raw: string): string {
  return (raw || '')
    .replace(/^\uFEFF/, '')
    .trim()
    .replace(/^```(?:mermaid)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
}

const MIN_ZOOM = 0.4;
const MAX_ZOOM = 3.0;
const ZOOM_STEP = 0.25;

interface MermaidRendererProps {
  code: string;
  title?: string;
  diagramType?: string;
  onCodeFixed?: (fixedCode: string) => void;
  onSyntaxStateChange?: (error: string | null) => void;
  showSourceToggle?: boolean;
}

export function MermaidRenderer({
  code,
  title = 'diagram',
  diagramType = 'Wiring Diagram',
  onCodeFixed,
  onSyntaxStateChange,
  showSourceToggle = false,
}: MermaidRendererProps) {
  const [svg, setSvg] = useState<string>('');
  const [rendering, setRendering] = useState(false);
  const [syntaxError, setSyntaxError] = useState<string | null>(null);
  const [fixing, setFixing] = useState(false);
  const [fixError, setFixError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [showSource, setShowSource] = useState(false);

  // Interactive Zoom & Pan state
  const [zoom, setZoom] = useState<number>(1);
  const [pan, setPan] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [isDragging, setIsDragging] = useState(false);
  const [expanded, setExpanded] = useState(false);

  const dragOriginRef = useRef<{ pointerX: number; pointerY: number; startX: number; startY: number } | null>(
    null
  );

  const cleanCode = sanitizeMermaidCode(code);

  const resetView = useCallback(() => {
    setZoom(1);
    setPan({ x: 0, y: 0 });
  }, []);

  const zoomIn = useCallback(() => {
    setZoom((prev) => Math.min(MAX_ZOOM, Number((prev + ZOOM_STEP).toFixed(2))));
  }, []);

  const zoomOut = useCallback(() => {
    setZoom((prev) => Math.max(MIN_ZOOM, Number((prev - ZOOM_STEP).toFixed(2))));
  }, []);

  const renderCode = useCallback(
    async (source: string) => {
      const cleaned = sanitizeMermaidCode(source);
      if (!cleaned) {
        setSvg('');
        setSyntaxError(null);
        setFixError(null);
        onSyntaxStateChange?.(null);
        return;
      }
      setRendering(true);
      setFixError(null);
      try {
        const mermaid = await getMermaid();
        await mermaid.parse(cleaned);
        const uid = `mmd_${Date.now()}_${Math.floor(Math.random() * 100000)}`;
        const out = await mermaid.render(uid, cleaned);
        // Defensive cleanup: remove any orphaned error svg nodes mermaid may inject into body
        const orphan = document.getElementById(`d${uid}`);
        if (orphan) orphan.remove();
        setSvg(out.svg || '');
        setSyntaxError(null);
        onSyntaxStateChange?.(null);
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Mermaid syntax error';
        setSvg('');
        setSyntaxError(msg);
        onSyntaxStateChange?.(msg);
      } finally {
        setRendering(false);
      }
    },
    [onSyntaxStateChange]
  );

  useEffect(() => {
    resetView();
    const timer = setTimeout(() => {
      void renderCode(code);
    }, 150);
    return () => clearTimeout(timer);
  }, [code, renderCode, resetView]);

  const handleAutoFix = async () => {
    if (!syntaxError) return;
    setFixing(true);
    setFixError(null);
    try {
      const res = await apiClient.fixDiagram({
        diagramType,
        existingCode: cleanCode,
        syntaxError,
      });
      if (res.data?.mermaidCode) {
        onCodeFixed?.(res.data.mermaidCode);
        await renderCode(res.data.mermaidCode);
      } else {
        setFixError('AI ไม่สามารถสร้างโค้ดที่แก้ไขได้ กรุณาคัดลอกโค้ดไปปรับแก้เอง');
      }
    } catch (err) {
      setFixError(err instanceof Error ? err.message : 'ซ่อม Syntax อัตโนมัติไม่สำเร็จ');
    } finally {
      setFixing(false);
    }
  };

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(cleanCode);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // ignore clipboard permission issues
    }
  };

  const handleDownloadSvg = () => {
    if (!svg) return;
    const blob = new Blob([svg], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${title.replace(/[^a-zA-Z0-9ก-๙_-]+/g, '_') || 'diagram'}.svg`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!svg || e.button !== 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    setIsDragging(true);
    dragOriginRef.current = {
      pointerX: e.clientX,
      pointerY: e.clientY,
      startX: pan.x,
      startY: pan.y,
    };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isDragging || !dragOriginRef.current) return;
    const dx = e.clientX - dragOriginRef.current.pointerX;
    const dy = e.clientY - dragOriginRef.current.pointerY;
    setPan({
      x: dragOriginRef.current.startX + dx,
      y: dragOriginRef.current.startY + dy,
    });
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (isDragging) {
      setIsDragging(false);
      dragOriginRef.current = null;
      try {
        e.currentTarget.releasePointerCapture(e.pointerId);
      } catch {
        // ignore if capture already released
      }
    }
  };

  const handleWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    // Only zoom on Ctrl/Cmd + Wheel so normal page scrolling never gets trapped
    if (!e.ctrlKey && !e.metaKey) return;
    e.preventDefault();
    if (e.deltaY < 0) {
      zoomIn();
    } else {
      zoomOut();
    }
  };

  return (
    <div
      className={
        expanded
          ? 'fixed inset-3 sm:inset-6 z-50 bg-white border border-slate-300 rounded-2xl shadow-2xl p-4 sm:p-5 flex flex-col gap-3'
          : 'space-y-3'
      }
    >
      {/* Toolbar: Zoom / Pan Controls + Code / Copy / SVG Export */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            disabled={!svg || zoom <= MIN_ZOOM}
            onClick={zoomOut}
            title="ย่อแผนภาพ"
            className="inline-flex items-center justify-center min-w-[36px] min-h-[36px] px-2 border border-slate-300 bg-white text-slate-700 rounded-lg hover:bg-slate-50 disabled:opacity-40"
          >
            <ZoomOut className="w-3.5 h-3.5" />
          </button>
          <span className="px-2 py-1 text-xs font-mono tabular-nums text-slate-700 bg-slate-100 border border-slate-200 rounded-md min-w-[56px] text-center">
            {Math.round(zoom * 100)}%
          </span>
          <button
            type="button"
            disabled={!svg || zoom >= MAX_ZOOM}
            onClick={zoomIn}
            title="ขยายแผนภาพ"
            className="inline-flex items-center justify-center min-w-[36px] min-h-[36px] px-2 border border-slate-300 bg-white text-slate-700 rounded-lg hover:bg-slate-50 disabled:opacity-40"
          >
            <ZoomIn className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            disabled={!svg}
            onClick={resetView}
            title="รีเซ็ตมุมมอง 100%"
            className="inline-flex items-center gap-1 min-h-[36px] px-2.5 text-xs font-medium border border-slate-300 bg-white text-slate-700 rounded-lg hover:bg-slate-50 disabled:opacity-40"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            รีเซ็ต
          </button>
          <button
            type="button"
            disabled={!svg}
            onClick={() => setExpanded((v) => !v)}
            title={expanded ? 'ย่อกลับขนาดปกติ' : 'ขยายเต็มจอ'}
            className="inline-flex items-center gap-1 min-h-[36px] px-2.5 text-xs font-medium border border-slate-300 bg-white text-slate-700 rounded-lg hover:bg-slate-50 disabled:opacity-40"
          >
            {expanded ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
            <span className="hidden sm:inline">{expanded ? 'ย่อหน้าต่าง' : 'เต็มจอ'}</span>
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {showSourceToggle && (
            <button
              type="button"
              onClick={() => setShowSource((v) => !v)}
              className="inline-flex items-center gap-1.5 min-h-[36px] px-2.5 text-xs font-medium border border-slate-300 bg-white text-slate-700 rounded-lg hover:bg-slate-50"
            >
              <Code2 className="w-3.5 h-3.5" />
              {showSource ? 'ซ่อนโค้ด' : 'ดูโค้ด Mermaid'}
            </button>
          )}
          <button
            type="button"
            onClick={() => void handleCopy()}
            className="inline-flex items-center gap-1.5 min-h-[36px] px-2.5 text-xs font-medium border border-slate-300 bg-white text-slate-700 rounded-lg hover:bg-slate-50"
          >
            {copied ? <Check className="w-3.5 h-3.5 text-emerald-700" /> : <Copy className="w-3.5 h-3.5" />}
            {copied ? 'คัดลอกแล้ว' : 'Copy โค้ด'}
          </button>
          <button
            type="button"
            disabled={!svg}
            onClick={handleDownloadSvg}
            className="inline-flex items-center gap-1.5 min-h-[36px] px-2.5 text-xs font-medium border border-slate-300 bg-white text-slate-700 rounded-lg hover:bg-slate-50 disabled:opacity-40"
          >
            <Download className="w-3.5 h-3.5" />
            SVG
          </button>
        </div>
      </div>

      {/* Crash-Proof Syntax Fallback OR Interactive Zoom/Pan Canvas */}
      {syntaxError ? (
        <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <p className="text-xs font-semibold text-amber-950">
                ไม่สามารถวาดแผนภาพ Mermaid จากโค้ดชุดนี้ได้ — ระบบสลับเป็นโหมดโค้ดสำรองให้ปลอดภัย
              </p>
              <p className="text-[11px] text-amber-900 mt-0.5">
                หน้าเว็บยังคงใช้งานต่อได้ตามปกติ สามารถกดซ่อม Syntax ด้วย AI หรือคัดลอกโค้ดไปปรับแก้ได้ทันที
              </p>
            </div>
            <button
              type="button"
              disabled={fixing}
              onClick={() => void handleAutoFix()}
              className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-slate-900 hover:bg-slate-800 text-white rounded-lg disabled:opacity-50 min-h-[40px] shrink-0"
            >
              <Wrench className="w-3.5 h-3.5" />
              {fixing ? 'กำลังซ่อม Syntax...' : 'ซ่อม Syntax อัตโนมัติด้วย AI'}
            </button>
          </div>

          <pre className="p-2.5 rounded-lg bg-red-50 border border-red-200 text-[11px] font-mono text-red-900 whitespace-pre-wrap break-words">
            {syntaxError}
          </pre>

          {fixError && (
            <p className="text-xs text-red-800 font-medium">{fixError}</p>
          )}

          <div className="space-y-1">
            <p className="text-[11px] font-medium text-slate-700">โค้ด Mermaid ต้นฉบับ (Fallback Code):</p>
            <pre className="p-3.5 rounded-lg bg-slate-950 text-slate-100 text-xs font-mono overflow-x-auto leading-relaxed max-h-[260px]">
              {cleanCode}
            </pre>
          </div>
        </div>
      ) : rendering && !svg ? (
        <div className="min-h-[260px] flex items-center justify-center bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-500">
          กำลังเรนเดอร์แผนภาพ Mermaid.js...
        </div>
      ) : (
        <div
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
          onWheel={handleWheel}
          className={`relative overflow-hidden select-none touch-none bg-slate-50/80 border border-slate-200 rounded-xl ${
            expanded ? 'flex-1 min-h-[360px]' : 'min-h-[300px] h-[380px] sm:h-[430px]'
          } ${isDragging ? 'cursor-grabbing' : 'cursor-grab'}`}
        >
          <div className="pointer-events-none absolute bottom-2.5 left-3 z-10 inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-white/90 border border-slate-200 text-[11px] text-slate-600">
            <Move className="w-3 h-3 text-slate-500" />
            <span>ลากเพื่อเลื่อนดู (Pan) · กด +/- หรือ Ctrl+ลูกกลิ้งเพื่อซูม</span>
          </div>

          <div
            className="w-full h-full flex items-center justify-center p-6 origin-center"
            style={{
              transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
              transition: isDragging ? 'none' : 'transform 120ms ease-out',
            }}
            dangerouslySetInnerHTML={{ __html: svg }}
          />
        </div>
      )}

      {showSource && !syntaxError && (
        <pre className="p-4 rounded-xl bg-slate-950 text-slate-100 text-xs font-mono overflow-x-auto leading-relaxed max-h-[280px]">
          {cleanCode}
        </pre>
      )}
    </div>
  );
}
