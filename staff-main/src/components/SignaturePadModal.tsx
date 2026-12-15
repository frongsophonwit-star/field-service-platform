import React, { useEffect, useRef, useState } from 'react';
import { Check, Eraser, PenTool, Star, X } from 'lucide-react';

interface SignaturePadModalProps {
  open: boolean;
  ticketId: string;
  defaultSignerName?: string;
  busy?: boolean;
  onCancel: () => void;
  onSubmit: (payload: {
    signedByName: string;
    dataUrl: string;
    rating?: number;
    feedback?: string;
  }) => Promise<void>;
}

const RATING_LABELS: Record<number, string> = {
  1: 'ต้องปรับปรุง',
  2: 'พอใช้',
  3: 'ปานกลาง',
  4: 'ดีมาก',
  5: 'ยอดเยี่ยม ประทับใจมาก',
};

export const SignaturePadModal: React.FC<SignaturePadModalProps> = ({
  open,
  ticketId,
  defaultSignerName = '',
  busy = false,
  onCancel,
  onSubmit,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const drawingRef = useRef(false);
  const [hasStroke, setHasStroke] = useState(false);
  const [signerName, setSignerName] = useState(defaultSignerName);
  const [rating, setRating] = useState<number>(5);
  const [feedback, setFeedback] = useState('');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setSignerName(defaultSignerName);
    setHasStroke(false);
    setRating(5);
    setFeedback('');
    setError(null);

    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.strokeStyle = '#0F172A';
    ctx.lineWidth = 2.6;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
  }, [open, defaultSignerName]);

  if (!open) return null;

  const getPoint = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current!;
    const rect = canvas.getBoundingClientRect();
    const scaleX = canvas.width / rect.width;
    const scaleY = canvas.height / rect.height;
    return {
      x: (e.clientX - rect.left) * scaleX,
      y: (e.clientY - rect.top) * scaleY,
    };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    canvas.setPointerCapture(e.pointerId);
    const pt = getPoint(e);
    drawingRef.current = true;
    ctx.beginPath();
    ctx.moveTo(pt.x, pt.y);
    setHasStroke(true);
    setError(null);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!drawingRef.current) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const pt = getPoint(e);
    ctx.lineTo(pt.x, pt.y);
    ctx.stroke();
  };

  const handlePointerUp = () => {
    drawingRef.current = false;
  };

  const handleClear = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    setHasStroke(false);
  };

  const handleSave = async () => {
    const cleanName = signerName.trim();
    if (cleanName.length < 2) {
      setError('กรุณากรอกชื่อผู้ลงนามรับมอบงาน');
      return;
    }
    if (!hasStroke || !canvasRef.current) {
      setError('กรุณาเซ็นลายเซ็นในช่องด้านบนก่อนบันทึก');
      return;
    }
    setError(null);
    try {
      const dataUrl = canvasRef.current.toDataURL('image/png');
      await onSubmit({
        signedByName: cleanName,
        dataUrl,
        rating: rating >= 1 && rating <= 5 ? rating : undefined,
        feedback: feedback.trim() || undefined,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'บันทึกลายเซ็นไม่สำเร็จ');
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-[#09152B]/60 p-0 backdrop-blur-xs sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="ลงลายเซ็นรับมอบงาน"
    >
      <div className="max-h-[92dvh] w-full max-w-lg overflow-y-auto rounded-t-3xl border border-slate-200/80 bg-white p-5 pb-[calc(1.5rem+env(safe-area-inset-bottom,0px))] shadow-2xl sm:rounded-2xl sm:p-6">
        <div className="mx-auto mb-3 h-1.5 w-10 rounded-full bg-slate-200 sm:hidden" />
        <div className="flex items-center justify-between border-b border-slate-100 pb-3.5">
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-blue-50 text-[#0F244A]">
              <PenTool className="h-4.5 w-4.5" />
            </span>
            <div>
              <h3 className="text-base font-bold text-slate-900">
                ลายเซ็นลูกค้าตรวจรับงาน
              </h3>
              <p className="font-mono text-xs text-slate-500">ใบงาน {ticketId}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onCancel}
            disabled={busy}
            aria-label="ปิดหน้าต่างลายเซ็น"
            className="flex h-9 w-9 items-center justify-center rounded-xl bg-slate-100 text-slate-600 hover:bg-slate-200"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-4 space-y-4">
          <div>
            <label className="block text-xs font-bold text-slate-700">
              ชื่อผู้ลงนามรับมอบงาน *
            </label>
            <input
              type="text"
              value={signerName}
              onChange={(e) => setSignerName(e.target.value)}
              placeholder="เช่น คุณสมชาย ใจดี (ผู้รับงาน)"
              className="mt-1.5 min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-3.5 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
            />
          </div>

          <div>
            <div className="flex items-center justify-between">
              <label className="text-xs font-bold text-slate-700">
                เซ็นชื่อในกรอบด้านล่าง (รองรับนิ้วสัมผัสและเมาส์)
              </label>
              <button
                type="button"
                onClick={handleClear}
                disabled={busy}
                className="inline-flex items-center gap-1 text-xs font-semibold text-slate-500 hover:text-slate-900"
              >
                <Eraser className="h-3.5 w-3.5" />
                ล้างลายเซ็น
              </button>
            </div>

            <div className="mt-1.5 overflow-hidden rounded-2xl border-2 border-dashed border-slate-300 bg-white">
              <canvas
                ref={canvasRef}
                width={640}
                height={240}
                onPointerDown={handlePointerDown}
                onPointerMove={handlePointerMove}
                onPointerUp={handlePointerUp}
                onPointerCancel={handlePointerUp}
                className="h-40 w-full touch-none cursor-crosshair bg-white sm:h-44"
              />
            </div>
          </div>

          {/* Customer 1-5 Star Satisfaction Rating */}
          <div className="rounded-2xl border border-amber-200 bg-amber-50/50 p-3.5 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold text-slate-800">ประเมินความพึงพอใจงานซ่อม (1–5 ดาว)</span>
              <span className="text-xs font-bold text-amber-700">
                {rating}/5 · {RATING_LABELS[rating]}
              </span>
            </div>
            <div className="flex items-center gap-1.5">
              {[1, 2, 3, 4, 5].map((star) => (
                <button
                  key={star}
                  type="button"
                  onClick={() => setRating(star)}
                  aria-label={`ให้คะแนน ${star} ดาว`}
                  className="p-1 rounded-lg transition hover:scale-110 cursor-pointer"
                >
                  <Star
                    className={`h-7 w-7 ${
                      star <= rating ? 'fill-amber-400 text-amber-500' : 'text-slate-300'
                    }`}
                  />
                </button>
              ))}
            </div>
            <input
              type="text"
              value={feedback}
              onChange={(e) => setFeedback(e.target.value)}
              maxLength={500}
              placeholder="ข้อเสนอแนะเพิ่มเติมจากลูกค้า (ไม่บังคับ)..."
              className="min-h-[38px] w-full rounded-xl border border-amber-200 bg-white px-3 text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
            />
          </div>

          {error && (
            <div className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-semibold text-red-700">
              {error}
            </div>
          )}

          <div className="flex flex-col-reverse gap-2.5 pt-1 sm:flex-row sm:justify-end">
            <button
              type="button"
              onClick={onCancel}
              disabled={busy}
              className="min-h-[44px] rounded-xl border border-slate-200 bg-white px-4 text-xs font-bold text-slate-700 hover:bg-slate-50"
            >
              ยกเลิก
            </button>
            <button
              type="button"
              onClick={handleSave}
              disabled={busy}
              className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-blue-600 px-5 text-xs font-bold text-white transition hover:bg-blue-700 disabled:opacity-60"
            >
              <Check className="h-4 w-4" />
              {busy ? 'กำลังบันทึกขึ้น Google Drive...' : 'ยืนยันและบันทึกลายเซ็น'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
