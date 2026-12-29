import { useEffect, useRef, useState } from 'react';
import { Camera, Check, ImagePlus, Trash2, X } from 'lucide-react';
import { SELFIE_PROPS } from '../../shared/constants.ts';
import type { SelfiePropId } from '../../shared/types.ts';

interface SelfieBoothModalProps {
  open: boolean;
  currentProp: SelfiePropId;
  currentSelfie: string | null;
  onSave: (dataUrl: string | null | undefined, prop: SelfiePropId) => void;
  onClose: () => void;
}

type FrameId = 'gold' | 'neon' | 'fire' | 'ice' | 'disco';

const FRAMES: Array<{ id: FrameId; label: string; color: string; glow: string }> = [
  { id: 'gold', label: 'Altın', color: '#facc15', glow: '#f59e0b' },
  { id: 'neon', label: 'Neon', color: '#22d3ee', glow: '#8b5cf6' },
  { id: 'fire', label: 'Ateş', color: '#fb7185', glow: '#f97316' },
  { id: 'ice', label: 'Buz', color: '#bae6fd', glow: '#38bdf8' },
  { id: 'disco', label: 'Disko', color: '#f472b6', glow: '#a855f7' },
];

function compositeSelfie(
  sourceImg: HTMLImageElement | HTMLVideoElement,
  propId: SelfiePropId,
  frameId: FrameId,
  mirror: boolean,
): string {
  const size = 180;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';

  const sw = sourceImg instanceof HTMLVideoElement ? sourceImg.videoWidth : sourceImg.naturalWidth;
  const sh = sourceImg instanceof HTMLVideoElement ? sourceImg.videoHeight : sourceImg.naturalHeight;
  const safeW = sw || size;
  const safeH = sh || size;
  const side = Math.min(safeW, safeH);
  const sx = (safeW - side) / 2;
  const sy = (safeH - side) / 2;

  ctx.save();
  if (mirror) {
    ctx.translate(size, 0);
    ctx.scale(-1, 1);
  }
  ctx.drawImage(sourceImg, sx, sy, side, side, 0, 0, size, size);
  ctx.restore();

  // Frame border overlay
  const frame = FRAMES.find((f) => f.id === frameId) ?? FRAMES[0];
  const grad = ctx.createLinearGradient(0, 0, size, size);
  grad.addColorStop(0, frame.color);
  grad.addColorStop(1, frame.glow);
  ctx.lineWidth = 10;
  ctx.strokeStyle = grad;
  ctx.strokeRect(5, 5, size - 10, size - 10);

  // Selected party prop overlay
  const meta = SELFIE_PROPS.find((p) => p.id === propId);
  if (meta && meta.id !== 'none') {
    ctx.font = `${Math.round(size * meta.scale)}px serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(meta.emoji, size / 2, size / 2 + meta.yOffset * size);
  }

  return canvas.toDataURL('image/jpeg', 0.72);
}

export function SelfieBoothModal({ open, currentProp, currentSelfie, onSave, onClose }: SelfieBoothModalProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const camInputRef = useRef<HTMLInputElement | null>(null);
  const galleryInputRef = useRef<HTMLInputElement | null>(null);
  const [selectedProp, setSelectedProp] = useState<SelfiePropId>(currentProp);
  const [selectedFrame, setSelectedFrame] = useState<FrameId>('gold');
  const [rawPhotoUrl, setRawPhotoUrl] = useState<string | null>(currentSelfie);
  const [composedUrl, setComposedUrl] = useState<string | null>(currentSelfie);
  const [cameraReady, setCameraReady] = useState(false);
  const [cameraHint, setCameraHint] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setSelectedProp(currentProp);
    setRawPhotoUrl(currentSelfie);
    setComposedUrl(currentSelfie);
  }, [currentProp, currentSelfie, open]);

  // Re-composite raw photo whenever user switches prop or frame (NEVER deletes the photo!)
  useEffect(() => {
    if (!rawPhotoUrl) {
      setComposedUrl(null);
      return;
    }
    // If rawPhotoUrl is already the server's saved selfie and user hasn't picked a new raw image,
    // still re-composite smoothly on top so changing prop/frame updates live!
    const img = new Image();
    img.onload = () => {
      const out = compositeSelfie(img, selectedProp, selectedFrame, false);
      if (out) setComposedUrl(out);
    };
    img.src = rawPhotoUrl;
  }, [rawPhotoUrl, selectedProp, selectedFrame]);

  // Optional live video stream ONLY on HTTPS / localhost (where iOS Safari permits getUserMedia).
  // On HTTP LAN (http://192.168.x.x), native capture="user" file input works seamlessly on iOS!
  useEffect(() => {
    if (!open || rawPhotoUrl) return;
    let active = true;

    const startCam = async () => {
      setCameraReady(false);
      if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) {
        setCameraHint('iPhone/iPad için aşağıdaki "Kameradan Çek" düğmesine dokun!');
        return;
      }
      setCameraHint(null);
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: 'user', width: { ideal: 320 }, height: { ideal: 320 } },
          audio: false,
        });
        if (!active) {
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
        setCameraHint('Canlı kamera izni kapalı — aşağıdaki "Kameradan Çek" veya "Galeri" düğmesini kullanabilirsin!');
      }
    };

    void startCam();

    return () => {
      active = false;
      streamRef.current?.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    };
  }, [open, rawPhotoUrl]);

  if (!open) return null;

  const snapLivePhoto = () => {
    const video = videoRef.current;
    if (!video || !cameraReady) return;
    // Save clean raw square photo (without burned prop) so switching props/frames preserves the photo!
    const size = 240;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const vw = video.videoWidth || size;
    const vh = video.videoHeight || size;
    const side = Math.min(vw, vh);
    const sx = (vw - side) / 2;
    const sy = (vh - side) / 2;
    ctx.save();
    ctx.translate(size, 0);
    ctx.scale(-1, 1);
    ctx.drawImage(video, sx, sy, side, side, 0, 0, size, size);
    ctx.restore();
    setRawPhotoUrl(canvas.toDataURL('image/jpeg', 0.85));
  };

  const handleFilePicked = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      if (!result) return;
      const img = new Image();
      img.onload = () => {
        const size = 240;
        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;
        const side = Math.min(img.naturalWidth || size, img.naturalHeight || size);
        const sx = ((img.naturalWidth || size) - side) / 2;
        const sy = ((img.naturalHeight || size) - side) / 2;
        ctx.drawImage(img, sx, sy, side, side, 0, 0, size, size);
        setRawPhotoUrl(canvas.toDataURL('image/jpeg', 0.85));
      };
      img.src = result;
    };
    reader.readAsDataURL(file);
  };

  const activeFrame = FRAMES.find((f) => f.id === selectedFrame) ?? FRAMES[0];

  return (
    <div className="fixed inset-0 z-[140] flex items-center justify-center bg-slate-950/85 p-4 backdrop-blur-md">
      <div className="kp-glass kp-gold-rim max-h-[92vh] w-full max-w-sm space-y-3.5 overflow-y-auto rounded-3xl p-5">
        <div className="flex items-center justify-between">
          <h3 className="text-lg font-black text-amber-200">📸 PlayLink Selfie Kabini</h3>
          <button type="button" onClick={onClose} className="rounded-xl bg-white/10 p-1.5 text-slate-200">
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Hidden iOS-safe native camera & gallery pickers */}
        <input
          ref={camInputRef}
          type="file"
          accept="image/*"
          capture="user"
          onChange={handleFilePicked}
          className="hidden"
        />
        <input
          ref={galleryInputRef}
          type="file"
          accept="image/*"
          onChange={handleFilePicked}
          className="hidden"
        />

        {/* Preview Square */}
        <div
          className="relative mx-auto h-44 w-44 overflow-hidden rounded-3xl border-4 bg-slate-900 shadow-xl"
          style={{ borderColor: activeFrame.color }}
        >
          {composedUrl ? (
            <img src={composedUrl} alt="Önizleme" className="h-full w-full object-cover" />
          ) : (
            <video ref={videoRef} autoPlay playsInline muted className="h-full w-full scale-x-[-1] object-cover" />
          )}
          {!composedUrl && selectedProp !== 'none' && (
            <div
              className="pointer-events-none absolute inset-x-0 text-center text-5xl"
              style={{ top: selectedProp === 'sunglasses' || selectedProp === 'ninja' ? '34%' : '6%' }}
            >
              {SELFIE_PROPS.find((p) => p.id === selectedProp)?.emoji}
            </div>
          )}
          {cameraHint && !composedUrl && (
            <div className="absolute inset-0 flex items-center justify-center bg-slate-900/90 p-3 text-center text-xs font-bold text-amber-100">
              {cameraHint}
            </div>
          )}
        </div>

        {/* iOS-Safe Camera & Gallery Triggers (Always Available!) */}
        <div className="grid grid-cols-2 gap-2">
          {cameraReady && !composedUrl ? (
            <button
              type="button"
              onClick={snapLivePhoto}
              className="flex items-center justify-center gap-1.5 rounded-2xl bg-sky-500 py-2 text-xs font-black text-slate-950"
            >
              <Camera className="h-4 w-4" /> Canlı Çek!
            </button>
          ) : (
            <button
              type="button"
              onClick={() => camInputRef.current?.click()}
              className="flex items-center justify-center gap-1.5 rounded-2xl bg-sky-500 py-2 text-xs font-black text-slate-950"
            >
              <Camera className="h-4 w-4" /> Kameradan Çek
            </button>
          )}
          <button
            type="button"
            onClick={() => galleryInputRef.current?.click()}
            className="flex items-center justify-center gap-1.5 rounded-2xl border border-white/20 bg-white/10 py-2 text-xs font-black text-white"
          >
            <ImagePlus className="h-4 w-4" /> Galeriden Seç
          </button>
        </div>

        {/* Frame Swatches */}
        <div className="flex items-center justify-between gap-1.5">
          {FRAMES.map((fr) => (
            <button
              key={fr.id}
              type="button"
              onClick={() => setSelectedFrame(fr.id)}
              className={`flex-1 rounded-xl border py-1 text-[10px] font-black transition ${
                selectedFrame === fr.id ? 'bg-white/20 text-white' : 'bg-white/5 text-slate-300'
              }`}
              style={{ borderColor: selectedFrame === fr.id ? fr.color : 'rgba(255,255,255,0.12)' }}
            >
              {fr.label}
            </button>
          ))}
        </div>

        {/* 10 Party Props (switching never erases the photo!) */}
        <div className="grid grid-cols-5 gap-1.5">
          {SELFIE_PROPS.map((prop) => (
            <button
              key={prop.id}
              type="button"
              onClick={() => setSelectedProp(prop.id)}
              className={`rounded-xl border px-1 py-1.5 text-center transition ${
                selectedProp === prop.id
                  ? 'border-amber-300 bg-amber-400/25 text-white'
                  : 'border-white/10 bg-white/5 text-slate-300'
              }`}
            >
              <div className="text-lg leading-none">{prop.emoji}</div>
              <div className="mt-0.5 truncate text-[9px] font-bold">{prop.label}</div>
            </button>
          ))}
        </div>

        <div className="flex gap-2">
          {composedUrl && (
            <button
              type="button"
              onClick={() => {
                setRawPhotoUrl(null);
                setComposedUrl(null);
                onSave(null, selectedProp);
              }}
              className="flex items-center justify-center gap-1 rounded-2xl bg-rose-500/25 px-3 py-2.5 text-xs font-black text-rose-200"
            >
              <Trash2 className="h-4 w-4" /> Sil
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              onSave(composedUrl ?? undefined, selectedProp);
              onClose();
            }}
            className="flex flex-1 items-center justify-center gap-1.5 rounded-2xl bg-amber-400 py-2.5 text-sm font-black text-slate-950"
          >
            <Check className="h-4 w-4" /> Kaydet
          </button>
        </div>
      </div>
    </div>
  );
}
