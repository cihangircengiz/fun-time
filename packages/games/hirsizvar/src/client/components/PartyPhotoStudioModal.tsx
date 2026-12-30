import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import {
  Camera,
  Check,
  ImagePlus,
  RotateCcw,
  Sparkles,
  SwitchCamera,
  Timer,
  Trash2,
  X,
} from 'lucide-react';
import type { AiTransformStyleId, GeminiImageStatus, PhotoFilterId } from '@fun-time/shared';
import {
  AI_TRANSFORM_STYLES,
  PHOTO_FILTERS,
  applyPixelFilter,
  canvasToBoundedJpegDataUrl,
  canvasToJpegBlob,
  loadImageFromBlob,
} from '../lib/pixelFilters.ts';

export interface PartyPhotoStudioModalProps {
  open: boolean;
  title: string;
  roomCode?: string;
  playerName?: string;
  currentPhotoUrl?: string | null;
  outputSize?: number;
  outputQuality?: number;
  confirmLabel?: string;
  removeLabel?: string;
  frameColor?: string;
  liveOverlayEmoji?: string | null;
  liveOverlayTopPct?: number;
  decorateKey?: string;
  decorateCanvas?: (ctx: CanvasRenderingContext2D, size: number) => void;
  renderExtraControls?: (ctx: { hasPhoto: boolean; isFreshPhoto: boolean }) => ReactNode;
  step1SecondaryAction?: { label: string; onClick: () => void };
  onConfirm: (dataUrl: string | null) => void;
  onClose: () => void;
}

function drawSquareCover(
  ctx: CanvasRenderingContext2D,
  source: HTMLImageElement | HTMLVideoElement,
  size: number,
  mirror = false,
): void {
  const sw = source instanceof HTMLVideoElement ? source.videoWidth : source.naturalWidth || source.width;
  const sh = source instanceof HTMLVideoElement ? source.videoHeight : source.naturalHeight || source.height;
  const safeW = sw || size;
  const safeH = sh || size;
  const side = Math.min(safeW, safeH);
  const sx = (safeW - side) / 2;
  const sy = (safeH - side) / 2;

  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  if (mirror) {
    ctx.translate(size, 0);
    ctx.scale(-1, 1);
  }
  ctx.drawImage(source, sx, sy, side, side, 0, 0, size, size);
  ctx.restore();
}

export function PartyPhotoStudioModal({
  open,
  title,
  roomCode,
  playerName = 'Misafir',
  currentPhotoUrl = null,
  outputSize = 220,
  outputQuality = 0.78,
  confirmLabel = 'Kaydet ve Kullan',
  removeLabel = 'Kaldır',
  frameColor,
  liveOverlayEmoji = null,
  liveOverlayTopPct = 6,
  decorateKey = '',
  decorateCanvas,
  renderExtraControls,
  step1SecondaryAction,
  onConfirm,
  onClose,
}: PartyPhotoStudioModalProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const liveFilterCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const previewCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const camInputRef = useRef<HTMLInputElement | null>(null);
  const galleryInputRef = useRef<HTMLInputElement | null>(null);
  const countdownRef = useRef<number | null>(null);
  const transformSeqRef = useRef(0);
  const originalRawBlobRef = useRef<Blob | null>(null);
  const originalRawImageRef = useRef<HTMLImageElement | null>(null);
  const decorateCanvasRef = useRef(decorateCanvas);
  decorateCanvasRef.current = decorateCanvas;

  const [facingMode, setFacingMode] = useState<'user' | 'environment'>('user');
  const [cameraReady, setCameraReady] = useState(false);
  const [cameraError, setCameraError] = useState('');
  const [countdown, setCountdown] = useState<number | null>(null);
  const [flashActive, setFlashActive] = useState(false);

  const [rawBlob, setRawBlob] = useState<Blob | null>(null);
  const [rawImage, setRawImage] = useState<HTMLImageElement | null>(null);
  const [savedViewUrl, setSavedViewUrl] = useState<string | null>(null);
  const [filter, setFilter] = useState<PhotoFilterId>('none');

  const [aiImageStatus, setAiImageStatus] = useState<GeminiImageStatus | null>(null);
  const [transformLoading, setTransformLoading] = useState(false);
  const [activeTransform, setActiveTransform] = useState<AiTransformStyleId | null>(null);
  const [error, setError] = useState('');

  const normalizedRoomCode = (roomCode || '').trim().toUpperCase();
  const canUseAiTransform = normalizedRoomCode.length >= 3;
  const isFreshPhoto = Boolean(rawBlob);
  const hasPhoto = Boolean(rawBlob || savedViewUrl);

  const stopCamera = useCallback(() => {
    if (countdownRef.current !== null) {
      window.clearInterval(countdownRef.current);
      countdownRef.current = null;
    }
    setCountdown(null);
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setCameraReady(false);
  }, []);

  const resetToLiveCamera = useCallback(() => {
    transformSeqRef.current += 1;
    originalRawBlobRef.current = null;
    originalRawImageRef.current = null;
    setRawBlob(null);
    setRawImage(null);
    setSavedViewUrl(null);
    setActiveTransform(null);
    setTransformLoading(false);
    setFilter('none');
    setError('');
  }, []);

  // Initialize state when modal opens / closes
  useEffect(() => {
    if (!open) {
      stopCamera();
      resetToLiveCamera();
      return;
    }
    transformSeqRef.current += 1;
    originalRawBlobRef.current = null;
    originalRawImageRef.current = null;
    setRawBlob(null);
    setRawImage(null);
    setSavedViewUrl(currentPhotoUrl || null);
    setActiveTransform(null);
    setTransformLoading(false);
    setFilter('none');
    setFlashActive(false);
    setError('');
  }, [open, currentPhotoUrl, stopCamera, resetToLiveCamera]);

  // Fetch AI image transform status whenever modal opens in a room
  useEffect(() => {
    if (!open || !canUseAiTransform) {
      if (!canUseAiTransform) setAiImageStatus(null);
      return;
    }
    let cancelled = false;
    fetch('/api/photos/ai-transform/status')
      .then((r) => (r.ok ? r.json() : null))
      .then((data: { status?: GeminiImageStatus } | null) => {
        if (!cancelled && data?.status) setAiImageStatus(data.status);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [open, canUseAiTransform]);

  // Auto-refresh status after per-minute cooldown ends
  useEffect(() => {
    if (
      !open ||
      !canUseAiTransform ||
      !aiImageStatus?.configured ||
      !aiImageStatus.coolingDown ||
      aiImageStatus.dailyExhausted ||
      aiImageStatus.cooldownRemainingSec <= 0
    ) {
      return;
    }
    const timer = window.setTimeout(() => {
      fetch('/api/photos/ai-transform/status')
        .then((r) => (r.ok ? r.json() : null))
        .then((data: { status?: GeminiImageStatus } | null) => {
          if (data?.status) setAiImageStatus(data.status);
        })
        .catch(() => {});
    }, (aiImageStatus.cooldownRemainingSec + 1) * 1000);
    return () => window.clearTimeout(timer);
  }, [
    open,
    canUseAiTransform,
    aiImageStatus?.configured,
    aiImageStatus?.coolingDown,
    aiImageStatus?.dailyExhausted,
    aiImageStatus?.cooldownRemainingSec,
  ]);

  // Start live HTTPS camera in Step 1 only
  useEffect(() => {
    if (!open || hasPhoto) {
      stopCamera();
      return;
    }

    let cancelled = false;
    const startCam = async () => {
      setCameraReady(false);
      setCameraError('');
      if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) {
        setCameraError('Canlı kamera yalnızca HTTPS üzerinde açılır. Aşağıdan kamera veya galeri seçebilirsiniz.');
        return;
      }
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode,
            width: { ideal: 720 },
            height: { ideal: 720 },
          },
          audio: false,
        });
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play().catch(() => {});
        }
        setCameraReady(true);
      } catch {
        if (!cancelled) {
          setCameraError('Kamera izni alınamadı — aşağıdaki sistem kamerası veya galeri butonunu kullanabilirsiniz.');
        }
      }
    };

    void startCam();
    return () => {
      cancelled = true;
      stopCamera();
    };
  }, [open, hasPhoto, facingMode, stopCamera]);

  // Real-time ~24 FPS pixel filter overlay on live camera (iOS Safari safe: <video> stays opacity-0, never display:none)
  useEffect(() => {
    if (!open || hasPhoto || !cameraReady || filter === 'none') return;
    const canvas = liveFilterCanvasRef.current;
    const video = videoRef.current;
    if (!canvas || !video) return;

    const size = 300;
    if (canvas.width !== size || canvas.height !== size) {
      canvas.width = size;
      canvas.height = size;
    }
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return;

    let rafId = 0;
    let lastFrameAt = 0;
    const tick = (now: number) => {
      if (now - lastFrameAt >= 40) {
        lastFrameAt = now;
        if (video.readyState >= 2 && video.videoWidth > 0 && video.videoHeight > 0) {
          drawSquareCover(ctx, video, size, facingMode === 'user');
          applyPixelFilter(ctx, size, size, filter);
        }
      }
      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);
    return () => {
      window.cancelAnimationFrame(rafId);
    };
  }, [open, hasPhoto, cameraReady, filter, facingMode]);

  // Render Step 2 preview canvas (only for fresh photos so reopening saved selfies never double-stamps)
  useEffect(() => {
    if (!isFreshPhoto || !rawImage || !previewCanvasRef.current) return;
    const target = previewCanvasRef.current;
    const size = 280;
    target.width = size;
    target.height = size;
    const ctx = target.getContext('2d');
    if (!ctx) return;
    drawSquareCover(ctx, rawImage, size, false);
    applyPixelFilter(ctx, size, size, filter);
    decorateCanvasRef.current?.(ctx, size);
  }, [isFreshPhoto, rawImage, filter, decorateKey]);

  if (!open) return null;

  const captureFromVideo = async () => {
    const video = videoRef.current;
    if (!video || !cameraReady) return;

    setFlashActive(true);
    window.setTimeout(() => setFlashActive(false), 180);

    const size = 640;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    drawSquareCover(ctx, video, size, facingMode === 'user');

    try {
      const blob = await canvasToJpegBlob(canvas, 0.88);
      const img = await loadImageFromBlob(blob);
      stopCamera();
      originalRawBlobRef.current = blob;
      originalRawImageRef.current = img;
      setRawBlob(blob);
      setRawImage(img);
      setSavedViewUrl(null);
      setActiveTransform(null);
      setError('');
    } catch {
      setError('Fotoğraf yakalanamadı, tekrar deneyin.');
    }
  };

  const startCountdownCapture = () => {
    if (!cameraReady || countdown !== null) return;
    let remaining = 3;
    setCountdown(remaining);
    countdownRef.current = window.setInterval(() => {
      remaining -= 1;
      if (remaining > 0) {
        setCountdown(remaining);
      } else {
        if (countdownRef.current !== null) {
          window.clearInterval(countdownRef.current);
          countdownRef.current = null;
        }
        setCountdown(null);
        void captureFromVideo();
      }
    }, 850);
  };

  const handleFilePicked = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const picked = e.target.files?.[0];
    e.target.value = '';
    if (!picked) return;

    stopCamera();
    setError('');
    setActiveTransform(null);

    try {
      const img = await loadImageFromBlob(picked);
      const size = 640;
      const canvas = document.createElement('canvas');
      canvas.width = size;
      canvas.height = size;
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('Canvas oluşturulamadı.');
      drawSquareCover(ctx, img, size, false);
      const normalizedBlob = await canvasToJpegBlob(canvas, 0.88);
      const normalizedImg = await loadImageFromBlob(normalizedBlob);
      originalRawBlobRef.current = normalizedBlob;
      originalRawImageRef.current = normalizedImg;
      setRawBlob(normalizedBlob);
      setRawImage(normalizedImg);
      setSavedViewUrl(null);
    } catch {
      setError('Görsel tarayıcıda işlenemedi, lütfen farklı bir fotoğraf seçin.');
    }
  };

  const handleAiTransform = async (targetStyle: AiTransformStyleId) => {
    const baseBlob = originalRawBlobRef.current || rawBlob;
    if (!baseBlob || transformLoading || !canUseAiTransform) return;
    const seq = ++transformSeqRef.current;
    setTransformLoading(true);
    setError('');
    try {
      const fd = new FormData();
      fd.append('image', baseBlob, 'photo.jpg');
      fd.append('style', targetStyle);
      fd.append('playerName', playerName);
      const res = await fetch(`/api/rooms/${encodeURIComponent(normalizedRoomCode)}/photos/ai-transform`, {
        method: 'POST',
        body: fd,
      });
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        imageDataUrl?: string;
        error?: string;
        status?: GeminiImageStatus;
      };
      if (seq !== transformSeqRef.current) return;
      if (data.status) setAiImageStatus(data.status);
      if (!res.ok || !data.imageDataUrl) {
        setError(data.error || 'AI çizim oluşturulamadı.');
        return;
      }
      const blobRes = await fetch(data.imageDataUrl);
      const outBlob = await blobRes.blob();
      const outImg = await loadImageFromBlob(outBlob);
      if (seq !== transformSeqRef.current) return;
      setRawBlob(outBlob);
      setRawImage(outImg);
      setActiveTransform(targetStyle);
    } catch {
      if (seq === transformSeqRef.current) {
        setError('AI çizim sırasında bağlantı hatası oluştu.');
      }
    } finally {
      if (seq === transformSeqRef.current) setTransformLoading(false);
    }
  };

  const handleRestoreOriginal = () => {
    if (!originalRawBlobRef.current) return;
    transformSeqRef.current += 1;
    setTransformLoading(false);
    setRawBlob(originalRawBlobRef.current);
    setRawImage(originalRawImageRef.current);
    setActiveTransform(null);
    setError('');
  };

  const handleConfirm = () => {
    if (!isFreshPhoto) {
      onClose();
      return;
    }
    if (!rawImage) {
      setError('Görsel hazırlanamadı, tekrar deneyin.');
      return;
    }
    const finalCanvas = document.createElement('canvas');
    finalCanvas.width = outputSize;
    finalCanvas.height = outputSize;
    const ctx = finalCanvas.getContext('2d');
    if (!ctx) {
      setError('Görsel oluşturulamadı.');
      return;
    }
    drawSquareCover(ctx, rawImage, outputSize, false);
    applyPixelFilter(ctx, outputSize, outputSize, filter);
    decorateCanvasRef.current?.(ctx, outputSize);
    const dataUrl = canvasToBoundedJpegDataUrl(finalCanvas, 90_000, outputQuality);
    onConfirm(dataUrl);
    onClose();
  };

  const stepLabel = !hasPhoto ? '1/2 · Pozunu Çek' : isFreshPhoto ? '2/2 · Düzenle & Onayla' : 'Kayıtlı Fotoğraf';
  const activeFilterMeta = PHOTO_FILTERS.find((f) => f.id === filter) ?? PHOTO_FILTERS[0];

  return (
    <div className="fixed inset-0 z-[150] flex items-center justify-center bg-slate-950/88 p-3 backdrop-blur-md">
      <div className="ft-glass flex max-h-[94vh] w-full max-w-sm flex-col overflow-hidden rounded-3xl border border-white/15">
        {/* Header */}
        <div className="flex shrink-0 items-center justify-between border-b border-white/10 px-4 py-3">
          <div>
            <h3 className="text-base font-black leading-tight text-amber-200">{title}</h3>
            <span className="mt-1 inline-block rounded-full bg-white/10 px-2.5 py-0.5 text-[10px] font-black uppercase tracking-wider text-amber-100">
              {stepLabel}
            </span>
          </div>
          <button
            type="button"
            onClick={() => {
              stopCamera();
              onClose();
            }}
            className="rounded-xl bg-white/10 p-1.5 text-slate-200 hover:bg-white/20"
            aria-label="Kapat"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Hidden iOS-safe native camera & gallery pickers */}
        <input
          ref={camInputRef}
          type="file"
          accept="image/*"
          capture={facingMode}
          className="hidden"
          onChange={(e) => void handleFilePicked(e)}
        />
        <input
          ref={galleryInputRef}
          type="file"
          accept="image/*"
          className="hidden"
          onChange={(e) => void handleFilePicked(e)}
        />

        <div className="flex-1 space-y-3 overflow-y-auto p-4">
          {!hasPhoto ? (
            <>
              {/* Step 1: Live HTTPS camera viewfinder */}
              <div
                className="relative mx-auto aspect-square w-full max-w-[260px] overflow-hidden rounded-3xl border-4 bg-slate-900 shadow-xl"
                style={{ borderColor: frameColor || 'rgba(255,255,255,0.18)' }}
              >
                <video
                  ref={videoRef}
                  autoPlay
                  playsInline
                  muted
                  className={`h-full w-full object-cover ${facingMode === 'user' ? 'scale-x-[-1]' : ''} ${
                    cameraReady && filter !== 'none' ? 'opacity-0' : ''
                  }`}
                  style={{ filter: filter === 'none' ? 'none' : activeFilterMeta.cssPreview }}
                />

                {cameraReady && filter !== 'none' && (
                  <canvas
                    ref={liveFilterCanvasRef}
                    className="pointer-events-none absolute inset-0 h-full w-full object-cover"
                  />
                )}

                {liveOverlayEmoji && (
                  <div
                    className="pointer-events-none absolute inset-x-0 text-center text-5xl drop-shadow"
                    style={{ top: `${liveOverlayTopPct}%` }}
                  >
                    {liveOverlayEmoji}
                  </div>
                )}

                {!cameraReady && (
                  <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-slate-950/88 p-4 text-center">
                    <Camera className="h-9 w-9 text-amber-300/80" />
                    <p className="text-xs font-semibold text-slate-300">
                      {cameraError || 'Canlı kamera açılıyor...'}
                    </p>
                  </div>
                )}

                {countdown !== null && (
                  <div className="absolute inset-0 flex items-center justify-center bg-slate-950/45">
                    <span className="animate-ping text-7xl font-black text-amber-300 drop-shadow-[0_0_24px_rgba(250,204,21,0.9)]">
                      {countdown}
                    </span>
                  </div>
                )}

                {flashActive && <div className="pointer-events-none absolute inset-0 bg-white/90" />}

                {cameraReady && (
                  <button
                    type="button"
                    onClick={() => setFacingMode((m) => (m === 'user' ? 'environment' : 'user'))}
                    className="absolute right-2.5 top-2.5 flex h-9 w-9 items-center justify-center rounded-full bg-slate-950/75 text-white backdrop-blur hover:bg-slate-900"
                    title="Kamerayı Çevir"
                  >
                    <SwitchCamera className="h-4.5 w-4.5" />
                  </button>
                )}
              </div>

              {/* Filter preview bar */}
              <div className="ft-no-scrollbar flex gap-1.5 overflow-x-auto pb-0.5">
                {PHOTO_FILTERS.map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setFilter(f.id)}
                    className={`shrink-0 rounded-full px-3 py-1.5 text-xs font-extrabold transition ${
                      filter === f.id
                        ? 'bg-amber-400 text-slate-950 shadow'
                        : 'bg-white/10 text-slate-200 hover:bg-white/20'
                    }`}
                  >
                    {f.emoji} {f.label}
                  </button>
                ))}
              </div>

              {renderExtraControls?.({ hasPhoto: false, isFreshPhoto: false })}

              {/* Step 1 primary shutters */}
              {cameraReady ? (
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    disabled={countdown !== null}
                    onClick={() => void captureFromVideo()}
                    className="flex items-center justify-center gap-1.5 rounded-2xl bg-gradient-to-r from-amber-400 to-rose-400 py-3 text-sm font-black text-slate-950 shadow-lg disabled:opacity-40"
                  >
                    <Camera className="h-4 w-4" /> Şipşak Çek
                  </button>
                  <button
                    type="button"
                    disabled={countdown !== null}
                    onClick={startCountdownCapture}
                    className="flex items-center justify-center gap-1.5 rounded-2xl bg-indigo-500/85 py-3 text-sm font-black text-white shadow-lg disabled:opacity-40"
                  >
                    <Timer className="h-4 w-4" /> 3-2-1 Çek
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => camInputRef.current?.click()}
                  className="flex w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-amber-400 to-rose-400 py-3 text-sm font-black text-slate-950 shadow-lg"
                >
                  <Camera className="h-4 w-4" /> Kamerayı Aç ve Çek
                </button>
              )}

              {/* Quiet secondary triggers */}
              <div className={`grid gap-2 ${cameraReady ? 'grid-cols-2' : 'grid-cols-1'}`}>
                <button
                  type="button"
                  onClick={() => galleryInputRef.current?.click()}
                  className="flex items-center justify-center gap-1.5 rounded-xl bg-white/10 py-2 text-xs font-bold text-slate-200 hover:bg-white/20"
                >
                  <ImagePlus className="h-3.5 w-3.5" /> Galeriden Seç
                </button>
                {cameraReady && (
                  <button
                    type="button"
                    onClick={() => camInputRef.current?.click()}
                    className="flex items-center justify-center gap-1.5 rounded-xl bg-white/10 py-2 text-xs font-bold text-slate-200 hover:bg-white/20"
                  >
                    <Camera className="h-3.5 w-3.5" /> Sistem Kamerası
                  </button>
                )}
              </div>

              {step1SecondaryAction && (
                <button
                  type="button"
                  onClick={step1SecondaryAction.onClick}
                  className="w-full py-1 text-center text-[11px] font-bold text-slate-400 underline-offset-2 hover:text-amber-200 hover:underline"
                >
                  {step1SecondaryAction.label}
                </button>
              )}
            </>
          ) : (
            <>
              {/* Step 2: Composed Square Preview */}
              <div
                className="relative mx-auto aspect-square w-full max-w-[240px] overflow-hidden rounded-3xl border-4 bg-slate-950 shadow-xl"
                style={{ borderColor: frameColor || 'rgba(255,255,255,0.18)' }}
              >
                {isFreshPhoto ? (
                  <canvas ref={previewCanvasRef} className="h-full w-full object-cover" />
                ) : (
                  <img src={savedViewUrl || ''} alt="Kayıtlı fotoğraf" className="h-full w-full object-cover" />
                )}

                {transformLoading && (
                  <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-slate-950/75 p-3 text-center backdrop-blur-sm">
                    <Sparkles className="h-8 w-8 animate-pulse text-amber-300" />
                    <span className="text-xs font-black text-amber-100">
                      {aiImageStatus?.provider === 'cloudflare'
                        ? '🎨 FLUX.2 fotoğrafı çiziyor (~4 sn)...'
                        : '🎨 AI fotoğrafı çiziyor (~5 sn)...'}
                    </span>
                  </div>
                )}
              </div>

              {/* Filter & AI transform controls (fresh photos only) */}
              {isFreshPhoto && (
                <>
                  <div>
                    <div className="mb-1.5 text-[11px] font-black uppercase tracking-wider text-slate-300">
                      Komik Filtre
                    </div>
                    <div className="ft-no-scrollbar flex gap-1.5 overflow-x-auto pb-0.5">
                      {PHOTO_FILTERS.map((f) => (
                        <button
                          key={f.id}
                          type="button"
                          onClick={() => setFilter(f.id)}
                          className={`shrink-0 rounded-full px-3 py-1.5 text-xs font-extrabold transition ${
                            filter === f.id
                              ? 'bg-sky-400 text-slate-950 shadow'
                              : 'bg-white/10 text-slate-200 hover:bg-white/20'
                          }`}
                        >
                          {f.emoji} {f.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {canUseAiTransform && aiImageStatus?.configured && (
                    <div className="rounded-2xl border border-fuchsia-400/25 bg-fuchsia-950/25 p-2.5">
                      <div className="mb-1.5 flex items-center justify-between gap-2">
                        <span className="text-[11px] font-black uppercase tracking-wider text-fuchsia-200">
                          🎨 AI Çizime Dönüştür
                        </span>
                        <div className="flex items-center gap-1.5">
                          {activeTransform && (
                            <button
                              type="button"
                              onClick={handleRestoreOriginal}
                              className="rounded-full bg-white/10 px-2 py-0.5 text-[10px] font-bold text-slate-100 hover:bg-white/20"
                            >
                              ↩️ Orijinale Dön
                            </button>
                          )}
                          {aiImageStatus.available ? (
                            <span className="rounded-full bg-emerald-500/25 px-2 py-0.5 text-[10px] font-black text-emerald-200">
                              {aiImageStatus.dailyLimit > 0 && aiImageStatus.dailyRemaining !== null
                                ? `⚡ ${aiImageStatus.rpmRemaining}/${aiImageStatus.rpmLimit} dk · ${aiImageStatus.dailyRemaining}/${aiImageStatus.dailyLimit} gün`
                                : `⚡ ${aiImageStatus.rpmRemaining}/${aiImageStatus.rpmLimit} / dk`}
                            </span>
                          ) : aiImageStatus.coolingDown ? (
                            <span className="rounded-full bg-amber-500/25 px-2 py-0.5 text-[10px] font-black text-amber-200">
                              ⏳ {aiImageStatus.cooldownRemainingSec} sn
                            </span>
                          ) : (
                            <span className="rounded-full bg-rose-500/25 px-2 py-0.5 text-[10px] font-black text-rose-200">
                              Limit Doldu
                            </span>
                          )}
                        </div>
                      </div>
                      {aiImageStatus.available ? (
                        <div className="ft-no-scrollbar flex gap-1.5 overflow-x-auto pb-0.5">
                          {AI_TRANSFORM_STYLES.map((st) => (
                            <button
                              key={st.id}
                              type="button"
                              disabled={transformLoading}
                              onClick={() => void handleAiTransform(st.id)}
                              className={`shrink-0 rounded-full border px-2.5 py-1 text-xs font-extrabold transition disabled:opacity-40 ${
                                activeTransform === st.id
                                  ? 'border-fuchsia-300 bg-fuchsia-400 text-slate-950 shadow'
                                  : 'border-white/15 bg-white/10 text-fuchsia-100 hover:bg-white/20'
                              }`}
                            >
                              {st.emoji} {st.label}
                            </button>
                          ))}
                        </div>
                      ) : (
                        <div className="text-[11px] font-semibold text-fuchsia-100/80">
                          ⏳{' '}
                          {aiImageStatus.coolingDown
                            ? `Dakikalık hız sınırı (${aiImageStatus.cooldownRemainingSec} sn sonra otomatik açılır) — filtreler aktif!`
                            : `${aiImageStatus.reason || 'Günlük AI çizim kotası doldu.'} Filtreler aktif!`}
                        </div>
                      )}
                    </div>
                  )}
                </>
              )}

              {renderExtraControls?.({ hasPhoto: true, isFreshPhoto })}

              {/* Step 2 secondary buttons */}
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={resetToLiveCamera}
                  className="flex flex-1 items-center justify-center gap-1.5 rounded-2xl bg-white/10 py-2 text-xs font-bold text-slate-100 hover:bg-white/20"
                >
                  <RotateCcw className="h-3.5 w-3.5" /> Yeniden Çek
                </button>
                <button
                  type="button"
                  onClick={() => galleryInputRef.current?.click()}
                  className="flex flex-1 items-center justify-center gap-1.5 rounded-2xl bg-white/10 py-2 text-xs font-bold text-slate-100 hover:bg-white/20"
                >
                  <ImagePlus className="h-3.5 w-3.5" /> Galeri
                </button>
                {currentPhotoUrl && (
                  <button
                    type="button"
                    onClick={() => {
                      onConfirm(null);
                      onClose();
                    }}
                    className="flex items-center justify-center gap-1 rounded-2xl bg-rose-500/20 px-3 py-2 text-xs font-bold text-rose-200 hover:bg-rose-500/30"
                  >
                    <Trash2 className="h-3.5 w-3.5" /> {removeLabel}
                  </button>
                )}
              </div>

              {/* Single primary CTA */}
              {isFreshPhoto ? (
                <button
                  type="button"
                  disabled={transformLoading}
                  onClick={handleConfirm}
                  className="flex w-full items-center justify-center gap-1.5 rounded-2xl bg-gradient-to-r from-emerald-400 to-amber-300 py-3 text-sm font-black text-slate-950 shadow-lg disabled:opacity-45"
                >
                  <Check className="h-4 w-4" /> {confirmLabel}
                </button>
              ) : (
                <button
                  type="button"
                  onClick={onClose}
                  className="flex w-full items-center justify-center gap-1.5 rounded-2xl bg-amber-400 py-3 text-sm font-black text-slate-950 shadow-lg"
                >
                  <Check className="h-4 w-4" /> Tamam
                </button>
              )}
            </>
          )}

          {error && (
            <div className="rounded-xl border border-rose-400/40 bg-rose-950/75 px-3 py-2 text-center text-xs font-bold text-rose-100">
              {error}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
