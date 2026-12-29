import { useEffect, useRef, useState } from 'react';
import { Camera, Check, Trash2, X } from 'lucide-react';
import { SELFIE_PROPS } from '../../shared/constants.ts';
import type { SelfiePropId } from '../../shared/types.ts';

interface SelfieBoothModalProps {
  open: boolean;
  currentProp: SelfiePropId;
  currentSelfie: string | null;
  onSave: (dataUrl: string | null | undefined, prop: SelfiePropId) => void;
  onClose: () => void;
}

export function SelfieBoothModal({ open, currentProp, currentSelfie, onSave, onClose }: SelfieBoothModalProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [selectedProp, setSelectedProp] = useState<SelfiePropId>(currentProp);
  const [previewUrl, setPreviewUrl] = useState<string | null>(currentSelfie);
  const [cameraReady, setCameraReady] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);

  useEffect(() => {
    setSelectedProp(currentProp);
    setPreviewUrl(currentSelfie);
  }, [currentProp, currentSelfie, open]);

  useEffect(() => {
    if (!open) return;
    let active = true;

    const startCam = async () => {
      setCameraError(null);
      setCameraReady(false);
      if (!navigator.mediaDevices?.getUserMedia) {
        setCameraError('Tarayıcı kamera desteği yok — aşağıdan sadece parti aksesuarı seçebilirsin!');
        return;
      }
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
        setCameraError('Kamera izni verilmedi — avatarına eğlenceli bir aksesuar takarak devam edebilirsin!');
      }
    };

    void startCam();

    return () => {
      active = false;
      streamRef.current?.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    };
  }, [open]);

  if (!open) return null;

  const snapPhoto = () => {
    const video = videoRef.current;
    if (!video || !cameraReady) return;
    const canvas = document.createElement('canvas');
    canvas.width = 180;
    canvas.height = 180;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const vw = video.videoWidth || 180;
    const vh = video.videoHeight || 180;
    const side = Math.min(vw, vh);
    const sx = (vw - side) / 2;
    const sy = (vh - side) / 2;

    // Mirror selfie horizontally
    ctx.save();
    ctx.translate(180, 0);
    ctx.scale(-1, 1);
    ctx.drawImage(video, sx, sy, side, side, 0, 0, 180, 180);
    ctx.restore();

    // Burn selected PlayLink prop onto selfie
    const meta = SELFIE_PROPS.find((p) => p.id === selectedProp);
    if (meta && meta.id !== 'none') {
      ctx.font = `${Math.round(180 * meta.scale)}px serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(meta.emoji, 90, 90 + meta.yOffset * 180);
    }

    const dataUrl = canvas.toDataURL('image/jpeg', 0.72);
    setPreviewUrl(dataUrl);
  };

  return (
    <div className="fixed inset-0 z-[140] flex items-center justify-center bg-slate-950/80 p-4 backdrop-blur-md">
      <div className="kp-glass kp-gold-rim w-full max-w-sm space-y-4 rounded-3xl p-5">
        <div className="flex items-center justify-between">
          <h3 className="text-lg font-black text-amber-200">📸 PlayLink Selfie Kabini</h3>
          <button type="button" onClick={onClose} className="rounded-xl bg-white/10 p-1.5 text-slate-200">
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="relative mx-auto h-48 w-48 overflow-hidden rounded-3xl border-4 border-amber-300/70 bg-slate-900 shadow-xl">
          {previewUrl ? (
            <img src={previewUrl} alt="Önizleme" className="h-full w-full object-cover" />
          ) : (
            <video ref={videoRef} playsInline muted className="h-full w-full scale-x-[-1] object-cover" />
          )}
          {!previewUrl && selectedProp !== 'none' && (
            <div
              className="pointer-events-none absolute inset-x-0 text-center text-5xl"
              style={{ top: selectedProp === 'sunglasses' ? '34%' : '6%' }}
            >
              {SELFIE_PROPS.find((p) => p.id === selectedProp)?.emoji}
            </div>
          )}
          {cameraError && !previewUrl && (
            <div className="absolute inset-0 flex items-center justify-center bg-slate-900/90 p-3 text-center text-xs font-bold text-slate-200">
              {cameraError}
            </div>
          )}
        </div>

        <div className="grid grid-cols-4 gap-1.5">
          {SELFIE_PROPS.map((prop) => (
            <button
              key={prop.id}
              type="button"
              onClick={() => {
                setSelectedProp(prop.id);
                if (previewUrl) setPreviewUrl(null);
              }}
              className={`rounded-xl border px-1.5 py-2 text-center transition ${
                selectedProp === prop.id
                  ? 'border-amber-300 bg-amber-400/25 text-white'
                  : 'border-white/10 bg-white/5 text-slate-300'
              }`}
            >
              <div className="text-xl">{prop.emoji}</div>
              <div className="text-[10px] font-bold truncate">{prop.label}</div>
            </button>
          ))}
        </div>

        <div className="flex gap-2">
          {cameraReady && !previewUrl && (
            <button
              type="button"
              onClick={snapPhoto}
              className="flex flex-1 items-center justify-center gap-1.5 rounded-2xl bg-sky-500 py-2.5 text-sm font-black text-slate-950"
            >
              <Camera className="h-4 w-4" /> Çek!
            </button>
          )}
          {previewUrl && (
            <button
              type="button"
              onClick={() => {
                setPreviewUrl(null);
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
              onSave(previewUrl ?? undefined, selectedProp);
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
