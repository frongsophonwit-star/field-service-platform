import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Camera,
  Check,
  Flashlight,
  FlashlightOff,
  Loader2,
  RefreshCw,
  RotateCcw,
  SwitchCamera,
  Upload,
  X,
  AlertTriangle,
} from 'lucide-react';
import {
  resizeFieldImage,
  resizeImageDataUrl,
  type ResizedImageResult,
} from '../utils/imageResize';

interface LiveCameraCaptureProps {
  maxDimension: number;
  onCaptured: (result: ResizedImageResult, sourceLabel: string) => void;
  onClose: () => void;
}

type FacingMode = 'environment' | 'user';

interface TorchTrackCapabilities extends MediaTrackCapabilities {
  torch?: boolean;
}

export function LiveCameraCapture({
  maxDimension,
  onCaptured,
  onClose,
}: LiveCameraCaptureProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const requestSeqRef = useRef(0);
  const isMountedRef = useRef(true);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      requestSeqRef.current += 1;
    };
  }, []);

  const [facingMode, setFacingMode] = useState<FacingMode>('environment');
  const [torchSupported, setTorchSupported] = useState(false);
  const [torchOn, setTorchOn] = useState(false);
  const [cameraLoading, setCameraLoading] = useState(true);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [capturedDataUrl, setCapturedDataUrl] = useState<string | null>(null);
  const [processingCapture, setProcessingCapture] = useState(false);

  const safeCap = Math.min(1600, Math.max(640, maxDimension));

  const stopStream = useCallback(() => {
    const active = streamRef.current;
    if (active) {
      active.getTracks().forEach((track) => {
        try {
          track.stop();
        } catch {
          // ignore track stop failure
        }
      });
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setTorchOn(false);
    setTorchSupported(false);
  }, []);

  const startCamera = useCallback(
    async (targetFacing: FacingMode) => {
      const seq = ++requestSeqRef.current;
      stopStream();
      setCameraLoading(true);
      setCameraError(null);

      if (
        typeof navigator === 'undefined' ||
        !navigator.mediaDevices ||
        typeof navigator.mediaDevices.getUserMedia !== 'function'
      ) {
        setCameraLoading(false);
        setCameraError(
          'เบราว์เซอร์นี้ไม่รองรับการเปิดกล้องสดผ่านหน้าเว็บ — คุณสามารถกดปุ่ม "เปิดกล้องมือถือ (ระบบเครื่อง)" ด้านล่างแทนได้ทันที'
        );
        return;
      }

      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: { ideal: targetFacing },
            width: { ideal: 1920 },
            height: { ideal: 1080 },
          },
          audio: false,
        });

        // Prevent hardware MediaStream leak if unmounted or superseded while awaiting permission
        if (!isMountedRef.current || seq !== requestSeqRef.current) {
          stream.getTracks().forEach((t) => {
            try {
              t.stop();
            } catch {
              // ignore
            }
          });
          return;
        }

        streamRef.current = stream;

        const [videoTrack] = stream.getVideoTracks();
        if (videoTrack && typeof videoTrack.getCapabilities === 'function') {
          try {
            const caps = videoTrack.getCapabilities() as TorchTrackCapabilities;
            setTorchSupported(Boolean(caps?.torch));
          } catch {
            setTorchSupported(false);
          }
        } else {
          setTorchSupported(false);
        }

        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play().catch(() => {
            // Autoplay promise may reject on some mobile WebViews; playsInline handles playback
          });
        }
      } catch (err) {
        const name = err instanceof DOMException ? err.name : '';
        if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
          setCameraError(
            'ยังไม่ได้อนุญาตสิทธิ์เข้าถึงกล้อง กรุณากดอนุญาตกล้องในเบราว์เซอร์ หรือใช้ปุ่ม "เปิดกล้องมือถือ (ระบบเครื่อง)" ด้านล่าง'
          );
        } else if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
          setCameraError(
            'ไม่พบกล้องบนอุปกรณ์นี้ กรุณาใช้ปุ่มเลือกภาพหรือเปิดกล้องจากระบบมือถือแทน'
          );
        } else {
          setCameraError(
            'ไม่สามารถเปิดกล้องสดได้ในขณะนี้ (อาจถูกใช้งานอยู่หรืออยู่ในหน้าต่างที่จำกัดสิทธิ์) — แนะนำใช้ปุ่ม "เปิดกล้องมือถือ (ระบบเครื่อง)" ด้านล่าง'
          );
        }
      } finally {
        setCameraLoading(false);
      }
    },
    [stopStream]
  );

  useEffect(() => {
    if (!capturedDataUrl) {
      void startCamera(facingMode);
    }
    return () => {
      stopStream();
    };
  }, [facingMode, capturedDataUrl, startCamera, stopStream]);

  const handleToggleTorch = async () => {
    const track = streamRef.current?.getVideoTracks()?.[0];
    if (!track || !torchSupported) return;
    const nextState = !torchOn;
    try {
      await track.applyConstraints({
        advanced: [{ torch: nextState } as MediaTrackConstraintSet],
      });
      setTorchOn(nextState);
    } catch {
      setTorchSupported(false);
      setTorchOn(false);
    }
  };

  const handleSwitchCamera = () => {
    setFacingMode((prev) => (prev === 'environment' ? 'user' : 'environment'));
  };

  const handleCaptureSnapshot = () => {
    const video = videoRef.current;
    if (!video || !video.videoWidth || !video.videoHeight) return;

    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    const snapshotUrl = canvas.toDataURL('image/jpeg', 0.92);
    stopStream();
    setCapturedDataUrl(snapshotUrl);
  };

  const handleRetake = () => {
    setCapturedDataUrl(null);
  };

  const handleConfirmPhoto = async () => {
    if (!capturedDataUrl) return;
    setProcessingCapture(true);
    try {
      const resized = await resizeImageDataUrl(capturedDataUrl, safeCap, 0.86);
      onCaptured(resized, 'ภาพถ่ายสดหน้างาน');
    } catch (err) {
      setCameraError(
        err instanceof Error ? err.message : 'ไม่สามารถย่อขนาดภาพที่ถ่ายได้ กรุณาลองใหม่'
      );
      setCapturedDataUrl(null);
    } finally {
      setProcessingCapture(false);
    }
  };

  const handleNativeCameraFallback = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setProcessingCapture(true);
    try {
      const resized = await resizeFieldImage(file, safeCap, 0.86);
      stopStream();
      onCaptured(resized, 'ภาพถ่ายจากกล้องมือถือ');
    } catch (err) {
      setCameraError(
        err instanceof Error ? err.message : 'ไม่สามารถประมวลผลภาพจากกล้องมือถือได้'
      );
    } finally {
      setProcessingCapture(false);
    }
  };

  const handleClose = () => {
    stopStream();
    onClose();
  };

  return (
    <div className="rounded-xl border-2 border-slate-900 bg-slate-950 text-white overflow-hidden">
      {/* Top Bar */}
      <div className="px-4 py-3 bg-slate-900 border-b border-slate-800 flex items-center justify-between gap-2">
        <div className="min-w-0">
          <p className="text-xs font-semibold text-white flex items-center gap-1.5">
            <Camera className="w-4 h-4 text-sky-400 shrink-0" />
            กล้องถ่ายภาพสดหน้างาน ({facingMode === 'environment' ? 'กล้องหลัง' : 'กล้องหน้า'})
          </p>
          <p className="text-[11px] text-slate-400 truncate">
            ย่อภาพอัตโนมัติสูงสุด {safeCap}px เพื่อส่งวิเคราะห์บนมือถือได้รวดเร็วและคมชัด
          </p>
        </div>
        <button
          type="button"
          onClick={handleClose}
          className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 transition-colors"
          aria-label="ปิดกล้องถ่ายภาพสด"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Viewport */}
      <div className="relative bg-black aspect-[4/3] sm:aspect-video flex items-center justify-center overflow-hidden">
        {capturedDataUrl ? (
          <img
            src={capturedDataUrl}
            alt="ตัวอย่างภาพที่เพิ่งถ่าย"
            className="w-full h-full object-contain bg-black"
          />
        ) : cameraError ? (
          <div className="p-5 max-w-md text-center space-y-3">
            <AlertTriangle className="w-8 h-8 text-amber-400 mx-auto" />
            <p className="text-xs sm:text-sm text-slate-200 leading-relaxed">{cameraError}</p>
            <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
              <button
                type="button"
                onClick={() => void startCamera(facingMode)}
                className="min-h-[44px] inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-semibold bg-slate-800 hover:bg-slate-700 text-white rounded-lg"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                ลองเปิดกล้องสดอีกครั้ง
              </button>
              <label className="min-h-[44px] inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-semibold bg-sky-600 hover:bg-sky-500 text-white rounded-lg cursor-pointer">
                <Camera className="w-3.5 h-3.5" />
                เปิดกล้องมือถือ (ระบบเครื่อง)
                <input
                  type="file"
                  accept="image/*"
                  capture="environment"
                  onChange={(e) => void handleNativeCameraFallback(e)}
                  className="hidden"
                />
              </label>
            </div>
          </div>
        ) : (
          <>
            <video
              ref={videoRef}
              autoPlay
              playsInline
              muted
              className="w-full h-full object-cover"
            />
            {cameraLoading && (
              <div className="absolute inset-0 bg-slate-950/80 flex flex-col items-center justify-center gap-2 text-xs text-slate-200">
                <Loader2 className="w-6 h-6 animate-spin text-sky-400" />
                <span>กำลังเปิดกล้องหลัง (environment)...</span>
              </div>
            )}
            {/* Subtle framing reticle for alignment */}
            {!cameraLoading && (
              <div className="pointer-events-none absolute inset-4 sm:inset-6 border border-white/25 rounded-lg" />
            )}
          </>
        )}
      </div>

      {/* Controls Bar */}
      <div className="p-3.5 sm:p-4 bg-slate-900 border-t border-slate-800 space-y-2.5">
        {capturedDataUrl ? (
          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              disabled={processingCapture}
              onClick={handleRetake}
              className="min-h-[48px] inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs sm:text-sm font-semibold bg-slate-800 hover:bg-slate-700 text-white rounded-lg disabled:opacity-50"
            >
              <RotateCcw className="w-4 h-4" />
              ถ่ายซ้ำ
            </button>
            <button
              type="button"
              disabled={processingCapture}
              onClick={() => void handleConfirmPhoto()}
              className="min-h-[48px] inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs sm:text-sm font-semibold bg-emerald-600 hover:bg-emerald-500 text-white rounded-lg disabled:opacity-50"
            >
              {processingCapture ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Check className="w-4 h-4" />
              )}
              {processingCapture ? 'กำลังย่อภาพ...' : `ใช้ภาพนี้ (≤${safeCap}px)`}
            </button>
          </div>
        ) : (
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={cameraLoading || Boolean(cameraError)}
                onClick={handleSwitchCamera}
                className="min-h-[44px] inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium bg-slate-800 hover:bg-slate-700 text-white rounded-lg disabled:opacity-40"
              >
                <SwitchCamera className="w-4 h-4" />
                สลับกล้อง
              </button>

              <button
                type="button"
                disabled={cameraLoading || Boolean(cameraError) || !torchSupported}
                onClick={() => void handleToggleTorch()}
                title={
                  torchSupported
                    ? 'เปิด/ปิดแฟลช (ไฟฉาย)'
                    : 'เบราว์เซอร์หรือกล้องนี้ไม่รองรับการควบคุมแฟลชผ่านเว็บ'
                }
                className={`min-h-[44px] inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg disabled:opacity-40 ${
                  torchOn
                    ? 'bg-amber-500 hover:bg-amber-400 text-slate-950 font-semibold'
                    : 'bg-slate-800 hover:bg-slate-700 text-white'
                }`}
              >
                {torchOn ? (
                  <Flashlight className="w-4 h-4" />
                ) : (
                  <FlashlightOff className="w-4 h-4" />
                )}
                {torchSupported ? (torchOn ? 'ปิดแฟลช' : 'เปิดแฟลช') : 'แฟลช (ไม่รองรับ)'}
              </button>
            </div>

            <div className="flex items-center gap-2 flex-1 sm:flex-none justify-end">
              <label className="min-h-[44px] inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium bg-slate-800 hover:bg-slate-700 text-slate-200 rounded-lg cursor-pointer">
                <Upload className="w-3.5 h-3.5" />
                กล้องเครื่อง
                <input
                  type="file"
                  accept="image/*"
                  capture="environment"
                  onChange={(e) => void handleNativeCameraFallback(e)}
                  className="hidden"
                />
              </label>
              <button
                type="button"
                disabled={cameraLoading || Boolean(cameraError)}
                onClick={handleCaptureSnapshot}
                className="min-h-[48px] flex-1 sm:flex-none inline-flex items-center justify-center gap-2 px-5 py-2.5 text-sm font-semibold bg-sky-600 hover:bg-sky-500 text-white rounded-lg disabled:opacity-40"
              >
                <Camera className="w-4 h-4" />
                ถ่ายภาพ
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
