import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Camera,
  Dices,
  ImagePlus,
  RefreshCw,
  Send,
  Sparkles,
  SwitchCamera,
  Timer,
  X,
} from 'lucide-react';
import type {
  AiTransformStyleId,
  GeminiImageStatus,
  PhotoComedyResult,
  PhotoFilterId,
  PhotoStyleId,
} from '@fun-time/shared';
import {
  PHOTO_FILTERS,
  PHOTO_STYLES,
  applyPixelFilter,
  canvasToJpegBlob,
  loadImageFromBlob,
  renderComedyPhoto,
} from '../lib/photoBoothEngine.ts';

const AI_TRANSFORM_STYLES: Array<{ id: AiTransformStyleId; label: string; emoji: string }> = [
  { id: 'caricature', label: 'Karikatür', emoji: '🎨' },
  { id: 'pixar', label: '3D Çizgi', emoji: '🧸' },
  { id: 'superhero', label: 'Kahraman', emoji: '🦸' },
  { id: 'renaissance', label: 'Rönesans', emoji: '👑' },
  { id: 'disco80s', label: "80'ler", emoji: '🪩' },
];

interface PhonePhotoUploadModalProps {
  open: boolean;
  roomCode: string;
  playerId: string;
  playerName: string;
  onClose: () => void;
  onUploaded: () => void;
}

export function PhonePhotoUploadModal({
  open,
  roomCode,
  playerId,
  playerName,
  onClose,
  onUploaded,
}: PhonePhotoUploadModalProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const camInputRef = useRef<HTMLInputElement | null>(null);
  const galleryInputRef = useRef<HTMLInputElement | null>(null);
  const liveFilterCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const previewCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const countdownRef = useRef<number | null>(null);
  const aiSeqRef = useRef(0);
  const transformSeqRef = useRef(0);
  const comedyCacheRef = useRef<Partial<Record<PhotoStyleId, PhotoComedyResult>>>({});
  const originalRawBlobRef = useRef<Blob | null>(null);
  const originalRawImageRef = useRef<HTMLImageElement | null>(null);

  const [facingMode, setFacingMode] = useState<'user' | 'environment'>('user');
  const [cameraReady, setCameraReady] = useState(false);
  const [cameraError, setCameraError] = useState('');
  const [countdown, setCountdown] = useState<number | null>(null);
  const [flashActive, setFlashActive] = useState(false);

  const [rawBlob, setRawBlob] = useState<Blob | null>(null);
  const [rawImage, setRawImage] = useState<HTMLImageElement | null>(null);
  const [rawFallbackUrl, setRawFallbackUrl] = useState('');

  const [aiImageStatus, setAiImageStatus] = useState<GeminiImageStatus | null>(null);
  const [transformLoading, setTransformLoading] = useState(false);
  const [activeTransform, setActiveTransform] = useState<AiTransformStyleId | null>(null);

  const [filter, setFilter] = useState<PhotoFilterId>('none');
  const [style, setStyle] = useState<PhotoStyleId>('classic');
  const [topText, setTopText] = useState('');
  const [bottomText, setBottomText] = useState('');
  const [badgeText, setBadgeText] = useState('');
  const [voiceLine, setVoiceLine] = useState('');
  const [usedAi, setUsedAi] = useState(false);
  const [aiLoading, setAiLoading] = useState(false);

  const [caption, setCaption] = useState('');
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState('');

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

  const resetCaptured = useCallback(() => {
    aiSeqRef.current += 1;
    transformSeqRef.current += 1;
    comedyCacheRef.current = {};
    originalRawBlobRef.current = null;
    originalRawImageRef.current = null;
    setRawBlob(null);
    setRawImage(null);
    setActiveTransform(null);
    setTransformLoading(false);
    setRawFallbackUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return '';
    });
    setFilter('none');
    setStyle('classic');
    setTopText('');
    setBottomText('');
    setBadgeText('');
    setVoiceLine('');
    setUsedAi(false);
    setAiLoading(false);
    setCaption('');
    setError('');
  }, []);

  // Load Gemini Image status whenever modal opens
  useEffect(() => {
    if (!open) return;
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
  }, [open]);

  // Auto-refresh status after per-minute cooldown ends
  useEffect(() => {
    if (
      !open ||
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
    aiImageStatus?.configured,
    aiImageStatus?.coolingDown,
    aiImageStatus?.dailyExhausted,
    aiImageStatus?.cooldownRemainingSec,
  ]);

  // Cleanup everything when modal closes
  useEffect(() => {
    if (!open) {
      stopCamera();
      resetCaptured();
    }
    return () => {
      stopCamera();
    };
  }, [open, stopCamera, resetCaptured]);

  // Start live camera when modal is open and no photo is captured yet
  useEffect(() => {
    if (!open || rawBlob) {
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
            width: { ideal: 1080 },
            height: { ideal: 1080 },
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
  }, [open, rawBlob, facingMode, stopCamera]);

  // Render real-time pixel filter preview onto live <canvas> (~24 FPS) while camera is open
  useEffect(() => {
    if (!open || rawBlob || !cameraReady || filter === 'none') return;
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
        const vw = video.videoWidth;
        const vh = video.videoHeight;
        if (video.readyState >= 2 && vw > 0 && vh > 0) {
          const side = Math.min(vw, vh);
          const sx = (vw - side) / 2;
          const sy = (vh - side) / 2;
          ctx.save();
          ctx.setTransform(1, 0, 0, 1, 0, 0);
          if (facingMode === 'user') {
            ctx.translate(size, 0);
            ctx.scale(-1, 1);
          }
          ctx.drawImage(video, sx, sy, side, side, 0, 0, size, size);
          ctx.restore();
          applyPixelFilter(ctx, size, size, filter);
        }
      }
      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);
    return () => {
      window.cancelAnimationFrame(rafId);
    };
  }, [open, rawBlob, cameraReady, filter, facingMode]);

  // Render live filtered + posterized preview onto <canvas>
  useEffect(() => {
    if (!rawImage || !previewCanvasRef.current) return;
    const rendered = renderComedyPhoto(rawImage, {
      filter,
      style,
      topText,
      bottomText,
      badgeText,
      playerName,
      maxDim: 640,
    });
    const target = previewCanvasRef.current;
    target.width = rendered.width;
    target.height = rendered.height;
    const ctx = target.getContext('2d');
    if (ctx) {
      ctx.clearRect(0, 0, target.width, target.height);
      ctx.drawImage(rendered, 0, 0);
    }
  }, [rawImage, filter, style, topText, bottomText, badgeText, playerName]);

  const requestAiComedy = useCallback(
    async (targetStyle: PhotoStyleId, sourceBlob: Blob, forceRefresh = false) => {
      if (targetStyle === 'classic') {
        setTopText('');
        setBottomText('');
        setBadgeText('');
        setVoiceLine('');
        setUsedAi(false);
        setAiLoading(false);
        return;
      }

      const cached = !forceRefresh ? comedyCacheRef.current[targetStyle] : undefined;
      if (cached) {
        setTopText(cached.topText);
        setBottomText(cached.bottomText);
        setBadgeText(cached.badgeText);
        setVoiceLine(cached.voiceLine);
        setUsedAi(cached.usedAi);
        setAiLoading(false);
        return;
      }

      const seq = ++aiSeqRef.current;
      setAiLoading(true);
      setError('');
      try {
        const fd = new FormData();
        fd.append('image', sourceBlob, 'photo.jpg');
        fd.append('style', targetStyle);
        fd.append('playerName', playerName);
        const res = await fetch(`/api/rooms/${encodeURIComponent(roomCode)}/photos/ai-comedy`, {
          method: 'POST',
          body: fd,
        });
        const data = (await res.json().catch(() => ({}))) as {
          ok?: boolean;
          result?: PhotoComedyResult;
          error?: string;
        };
        if (seq !== aiSeqRef.current) return;
        if (!res.ok || !data.result) {
          throw new Error(data.error || 'AI espri üretilemedi.');
        }
        comedyCacheRef.current[targetStyle] = data.result;
        setTopText(data.result.topText);
        setBottomText(data.result.bottomText);
        setBadgeText(data.result.badgeText);
        setVoiceLine(data.result.voiceLine);
        setUsedAi(data.result.usedAi);
      } catch (err) {
        if (seq !== aiSeqRef.current) return;
        setError((err as Error).message || 'AI espri alınamadı, yazıyı elle düzenleyebilirsiniz.');
      } finally {
        if (seq === aiSeqRef.current) setAiLoading(false);
      }
    },
    [roomCode, playerName],
  );

  const captureFromVideo = useCallback(async () => {
    const video = videoRef.current;
    if (!video || !cameraReady) return;

    setFlashActive(true);
    window.setTimeout(() => setFlashActive(false), 180);

    const vw = video.videoWidth || 720;
    const vh = video.videoHeight || 720;
    const scale = Math.min(1, 1280 / Math.max(vw, vh));
    const w = Math.max(1, Math.round(vw * scale));
    const h = Math.max(1, Math.round(vh * scale));

    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    if (facingMode === 'user') {
      ctx.translate(w, 0);
      ctx.scale(-1, 1);
    }
    ctx.drawImage(video, 0, 0, w, h);

    try {
      const blob = await canvasToJpegBlob(canvas, 0.88);
      const img = await loadImageFromBlob(blob);
      stopCamera();
      originalRawBlobRef.current = blob;
      originalRawImageRef.current = img;
      setRawBlob(blob);
      setRawImage(img);
      setError('');
    } catch {
      setError('Fotoğraf yakalanamadı, tekrar deneyin.');
    }
  }, [cameraReady, facingMode, stopCamera]);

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
    comedyCacheRef.current = {};
    setError('');

    try {
      const img = await loadImageFromBlob(picked);
      const sw = img.naturalWidth || img.width;
      const sh = img.naturalHeight || img.height;
      const scale = Math.min(1, 1280 / Math.max(sw, sh));
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(sw * scale));
      canvas.height = Math.max(1, Math.round(sh * scale));
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        const normalizedBlob = await canvasToJpegBlob(canvas, 0.88);
        const normalizedImg = await loadImageFromBlob(normalizedBlob);
        originalRawBlobRef.current = normalizedBlob;
        originalRawImageRef.current = normalizedImg;
        setRawBlob(normalizedBlob);
        setRawImage(normalizedImg);
        setRawFallbackUrl('');
        return;
      }
      originalRawBlobRef.current = picked;
      originalRawImageRef.current = img;
      setRawBlob(picked);
      setRawImage(img);
      setRawFallbackUrl('');
    } catch {
      // Fallback for formats browser cannot decode directly (e.g. raw HEIC)
      originalRawBlobRef.current = picked;
      originalRawImageRef.current = null;
      setRawBlob(picked);
      setRawImage(null);
      setRawFallbackUrl((prev) => {
        if (prev) URL.revokeObjectURL(prev);
        return URL.createObjectURL(picked);
      });
    }
  };

  const handleStyleChange = (nextStyle: PhotoStyleId) => {
    setStyle(nextStyle);
    if (rawBlob) {
      void requestAiComedy(nextStyle, rawBlob, false);
    }
  };

  const handleAiTransform = async (targetStyle: AiTransformStyleId) => {
    const baseBlob = originalRawBlobRef.current || rawBlob;
    if (!baseBlob || transformLoading) return;
    const seq = ++transformSeqRef.current;
    setTransformLoading(true);
    setError('');
    try {
      const fd = new FormData();
      fd.append('image', baseBlob, 'photo.jpg');
      fd.append('style', targetStyle);
      fd.append('playerName', playerName);
      const res = await fetch(`/api/rooms/${encodeURIComponent(roomCode)}/photos/ai-transform`, {
        method: 'POST',
        body: fd,
      });
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        imageDataUrl?: string;
        voiceLine?: string;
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
      setRawFallbackUrl('');
      setActiveTransform(targetStyle);
      if (data.voiceLine && !voiceLine) setVoiceLine(data.voiceLine);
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

  const handleSubmit = async () => {
    if (!rawBlob) return;
    setUploading(true);
    setError('');
    try {
      let uploadBlob: Blob = rawBlob;
      let filename = rawBlob instanceof File ? rawBlob.name : 'photo.jpg';

      if (rawImage) {
        const finalCanvas = renderComedyPhoto(rawImage, {
          filter,
          style,
          topText,
          bottomText,
          badgeText,
          playerName,
          maxDim: 1080,
        });
        uploadBlob = await canvasToJpegBlob(finalCanvas, 0.85);
        filename = 'party-photo.jpg';
      }

      const fd = new FormData();
      fd.append('image', uploadBlob, filename);
      fd.append('playerId', playerId);
      fd.append('playerName', playerName);
      fd.append('caption', caption.trim());
      fd.append('style', style);
      if (style !== 'classic') {
        const headline = [topText.trim(), bottomText.trim()].filter(Boolean).join(' — ');
        fd.append('aiHeadline', headline.slice(0, 120));
        fd.append('aiVoiceLine', voiceLine.trim().slice(0, 180));
      } else if (activeTransform && voiceLine.trim()) {
        fd.append('aiVoiceLine', voiceLine.trim().slice(0, 180));
      }

      const res = await fetch(`/api/rooms/${encodeURIComponent(roomCode)}/photos`, {
        method: 'POST',
        body: fd,
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) throw new Error(data.error || 'Fotoğraf yüklenemedi.');
      resetCaptured();
      onUploaded();
      onClose();
    } catch (err) {
      setError((err as Error).message || 'Hata oluştu.');
    } finally {
      setUploading(false);
    }
  };

  if (!open) return null;

  const activeFilterMeta = PHOTO_FILTERS.find((f) => f.id === filter) ?? PHOTO_FILTERS[0];
  const isEditing = Boolean(rawBlob);

  return (
    <div className="fixed inset-0 z-[130] flex items-center justify-center bg-slate-950/88 p-3 backdrop-blur-md">
      <div className="ft-glass flex max-h-[94vh] w-full max-w-md flex-col overflow-hidden rounded-3xl">
        {/* Header */}
        <div className="flex shrink-0 items-center justify-between border-b border-white/10 px-4 py-3">
          <h3 className="flex items-center gap-2 text-base font-black text-white">
            <Camera className="h-5 w-5 text-amber-300" />
            {isEditing ? 'AI Komik Fotoğraf Stüdyosu' : 'Canlı Parti Kamerası'}
          </h3>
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

        {/* Hidden native pickers (iOS/Android fallback) */}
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
          {!isEditing ? (
            <>
              {/* Live HTTPS camera viewfinder */}
              <div className="relative aspect-[4/4] w-full overflow-hidden rounded-2xl border border-white/15 bg-slate-900">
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

                {!cameraReady && (
                  <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-slate-950/85 p-5 text-center">
                    <Camera className="h-10 w-10 text-amber-300/80" />
                    <p className="text-xs font-semibold text-slate-300">
                      {cameraError || 'Canlı kamera açılıyor...'}
                    </p>
                  </div>
                )}

                {countdown !== null && (
                  <div className="absolute inset-0 flex items-center justify-center bg-slate-950/45">
                    <span className="animate-ping text-8xl font-black text-amber-300 drop-shadow-[0_0_24px_rgba(250,204,21,0.9)]">
                      {countdown}
                    </span>
                  </div>
                )}

                {flashActive && <div className="pointer-events-none absolute inset-0 bg-white/90" />}

                {cameraReady && (
                  <button
                    type="button"
                    onClick={() => setFacingMode((m) => (m === 'user' ? 'environment' : 'user'))}
                    className="absolute right-3 top-3 flex h-10 w-10 items-center justify-center rounded-full bg-slate-950/75 text-white backdrop-blur hover:bg-slate-900"
                    title="Kamerayı Çevir"
                  >
                    <SwitchCamera className="h-5 w-5" />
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

              {/* Shutter buttons */}
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  disabled={!cameraReady || countdown !== null}
                  onClick={() => void captureFromVideo()}
                  className="flex items-center justify-center gap-1.5 rounded-2xl bg-gradient-to-r from-amber-400 to-rose-500 py-3 text-sm font-black text-slate-950 shadow-lg disabled:opacity-40"
                >
                  <Camera className="h-4 w-4" /> Şipşak Çek
                </button>
                <button
                  type="button"
                  disabled={!cameraReady || countdown !== null}
                  onClick={startCountdownCapture}
                  className="flex items-center justify-center gap-1.5 rounded-2xl bg-indigo-500/80 py-3 text-sm font-black text-white shadow-lg disabled:opacity-40"
                >
                  <Timer className="h-4 w-4" /> 3-2-1 Çek
                </button>
              </div>

              {/* Always-available native fallbacks */}
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => camInputRef.current?.click()}
                  className="flex items-center justify-center gap-1.5 rounded-xl bg-white/10 py-2 text-xs font-bold text-slate-200 hover:bg-white/20"
                >
                  <Camera className="h-3.5 w-3.5" /> Sistem Kamerası
                </button>
                <button
                  type="button"
                  onClick={() => galleryInputRef.current?.click()}
                  className="flex items-center justify-center gap-1.5 rounded-xl bg-white/10 py-2 text-xs font-bold text-slate-200 hover:bg-white/20"
                >
                  <ImagePlus className="h-3.5 w-3.5" /> Galeriden Seç
                </button>
              </div>
            </>
          ) : (
            <>
              {/* Composed Studio Preview */}
              <div className="relative overflow-hidden rounded-2xl border border-white/15 bg-slate-950">
                {rawImage ? (
                  <canvas
                    ref={previewCanvasRef}
                    className="mx-auto block max-h-[300px] w-auto max-w-full object-contain"
                  />
                ) : (
                  <img
                    src={rawFallbackUrl}
                    alt="Önizleme"
                    className="mx-auto block max-h-[300px] w-auto max-w-full object-contain"
                  />
                )}
                {(aiLoading || transformLoading) && (
                  <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-slate-950/75 backdrop-blur-sm">
                    <Sparkles className="h-8 w-8 animate-pulse text-amber-300" />
                    <span className="text-xs font-black text-amber-100">
                      {transformLoading
                        ? aiImageStatus?.provider === 'cloudflare'
                          ? '🎨 FLUX.2 fotoğrafı çiziyor (~4 sn)...'
                          : '🎨 AI fotoğrafı çiziyor (~5 sn)...'
                        : 'AI fotoğrafa bakıp espri yazıyor...'}
                    </span>
                  </div>
                )}
              </div>

              {/* Funny Pixel Filters */}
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

              {/* Optional Gemini 2.5 Flash Image Transform (auto-disables when free quota ends) */}
              {aiImageStatus?.configured && (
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
                        ? `Dakikalık hız sınırı (${aiImageStatus.cooldownRemainingSec} sn sonra otomatik açılır) — filtreler ve AI şablonlar aktif!`
                        : `${aiImageStatus.reason || 'Günlük AI çizim kotası doldu.'} Filtreler ve AI şablonlar aktif!`}
                    </div>
                  )}
                </div>
              )}

              {/* AI Comedy Poster Templates */}
              <div>
                <div className="mb-1.5 flex items-center justify-between">
                  <span className="text-[11px] font-black uppercase tracking-wider text-amber-200">
                    AI Komikleştirme Şablonu
                  </span>
                  {style !== 'classic' && rawBlob && (
                    <button
                      type="button"
                      disabled={aiLoading}
                      onClick={() => void requestAiComedy(style, rawBlob, true)}
                      className="flex items-center gap-1 rounded-full bg-amber-400/20 px-2.5 py-0.5 text-[11px] font-extrabold text-amber-200 hover:bg-amber-400/30 disabled:opacity-40"
                    >
                      <Dices className="h-3 w-3" /> Başka Espri
                    </button>
                  )}
                </div>
                <div className="grid grid-cols-3 gap-1.5">
                  {PHOTO_STYLES.map((s) => (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => handleStyleChange(s.id)}
                      className={`flex flex-col items-center rounded-xl border px-2 py-2 text-center transition ${
                        style === s.id
                          ? 'border-amber-300 bg-amber-400/20 text-white shadow'
                          : 'border-white/10 bg-white/5 text-slate-200 hover:bg-white/10'
                      }`}
                    >
                      <span className="text-lg leading-none">{s.emoji}</span>
                      <span className="mt-1 text-[11px] font-black leading-tight">{s.label}</span>
                    </button>
                  ))}
                </div>
              </div>

              {/* Optional manual edits for AI text */}
              {style !== 'classic' && (
                <div className="space-y-1.5 rounded-2xl border border-white/10 bg-slate-950/50 p-2.5">
                  <div className="flex items-center justify-between text-[10px] font-bold text-slate-400">
                    <span>{usedAi ? '✨ AI Vision tarafından yazıldı' : 'Yazıyı düzenleyebilirsin'}</span>
                  </div>
                  <input
                    type="text"
                    maxLength={56}
                    value={topText}
                    onChange={(e) => setTopText(e.target.value)}
                    placeholder="Üst başlık..."
                    className="w-full rounded-lg border border-white/15 bg-slate-900/80 px-2.5 py-1.5 text-xs font-bold text-white outline-none focus:border-amber-300"
                  />
                  <input
                    type="text"
                    maxLength={96}
                    value={bottomText}
                    onChange={(e) => setBottomText(e.target.value)}
                    placeholder="Alt espri / manşet..."
                    className="w-full rounded-lg border border-white/15 bg-slate-900/80 px-2.5 py-1.5 text-xs font-semibold text-white outline-none focus:border-amber-300"
                  />
                </div>
              )}

              <input
                type="text"
                maxLength={90}
                placeholder="Kısa bir not ekle (opsiyonel)..."
                value={caption}
                onChange={(e) => setCaption(e.target.value)}
                className="w-full rounded-xl border border-white/15 bg-slate-950/60 px-3 py-2 text-xs font-semibold text-white outline-none focus:border-amber-300"
              />

              {error && <div className="text-xs font-bold text-rose-300">{error}</div>}

              <div className="flex gap-2">
                <button
                  type="button"
                  disabled={uploading}
                  onClick={resetCaptured}
                  className="flex shrink-0 items-center justify-center gap-1 rounded-2xl bg-white/10 px-4 py-3 text-xs font-black text-slate-100 hover:bg-white/20 disabled:opacity-40"
                >
                  <RefreshCw className="h-4 w-4" /> Tekrar Çek
                </button>
                <button
                  type="button"
                  disabled={uploading || aiLoading || transformLoading}
                  onClick={() => void handleSubmit()}
                  className="flex flex-1 items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-rose-500 to-amber-500 py-3 text-sm font-black text-white shadow-lg disabled:opacity-40"
                >
                  <Send className="h-4 w-4" /> {uploading ? 'Gönderiliyor...' : 'TV Duvarına Gönder!'}
                </button>
              </div>
            </>
          )}

          {!isEditing && error && <div className="text-xs font-bold text-rose-300">{error}</div>}
        </div>
      </div>
    </div>
  );
}
