import { useCallback, useEffect, useState } from 'react';
import { PartyPhotoStudioModal } from '@fun-time/game-hirsizvar/client';
import { SELFIE_PROPS } from '../../shared/constants.ts';
import type { SelfiePropId } from '../../shared/types.ts';

interface SelfieBoothModalProps {
  open: boolean;
  roomCode: string;
  playerName: string;
  currentProp: SelfiePropId;
  currentSelfie: string | null;
  onSave: (dataUrl: string | null | undefined, prop: SelfiePropId) => void;
  onApplyToHubAvatar?: (dataUrl: string) => void;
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

export function SelfieBoothModal({
  open,
  roomCode,
  playerName,
  currentProp,
  currentSelfie,
  onSave,
  onApplyToHubAvatar,
  onClose,
}: SelfieBoothModalProps) {
  const [selectedProp, setSelectedProp] = useState<SelfiePropId>(currentProp);
  const [selectedFrame, setSelectedFrame] = useState<FrameId>('gold');
  const [syncToHubAvatar, setSyncToHubAvatar] = useState(false);

  useEffect(() => {
    if (!open) return;
    setSelectedProp(currentProp);
    setSelectedFrame('gold');
    setSyncToHubAvatar(false);
  }, [open, currentProp]);

  const activeFrame = FRAMES.find((f) => f.id === selectedFrame) ?? FRAMES[0];
  const activeProp = SELFIE_PROPS.find((p) => p.id === selectedProp);

  const decorateCanvas = useCallback(
    (ctx: CanvasRenderingContext2D, size: number) => {
      const frame = FRAMES.find((f) => f.id === selectedFrame) ?? FRAMES[0];
      const grad = ctx.createLinearGradient(0, 0, size, size);
      grad.addColorStop(0, frame.color);
      grad.addColorStop(1, frame.glow);
      const borderW = Math.max(8, Math.round(size * 0.055));
      ctx.lineWidth = borderW;
      ctx.strokeStyle = grad;
      ctx.strokeRect(borderW / 2, borderW / 2, size - borderW, size - borderW);

      const meta = SELFIE_PROPS.find((p) => p.id === selectedProp);
      if (meta && meta.id !== 'none') {
        ctx.font = `${Math.round(size * meta.scale)}px serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(meta.emoji, size / 2, size / 2 + meta.yOffset * size);
      }
    },
    [selectedFrame, selectedProp],
  );

  return (
    <PartyPhotoStudioModal
      open={open}
      title="📸 PlayLink Selfie Kabini"
      roomCode={roomCode}
      playerName={playerName}
      currentPhotoUrl={currentSelfie}
      outputSize={200}
      outputQuality={0.78}
      confirmLabel="Kaydet ve Kullan"
      removeLabel="Sil"
      frameColor={activeFrame.color}
      liveOverlayEmoji={activeProp && activeProp.id !== 'none' ? activeProp.emoji : null}
      liveOverlayTopPct={selectedProp === 'sunglasses' || selectedProp === 'ninja' ? 34 : 6}
      decorateKey={`${selectedFrame}-${selectedProp}`}
      decorateCanvas={decorateCanvas}
      step1SecondaryAction={{
        label: 'Fotoğrafsız sadece aksesuarı kaydet',
        onClick: () => {
          onSave(undefined, selectedProp);
          onClose();
        },
      }}
      renderExtraControls={({ hasPhoto, isFreshPhoto }) => {
        if (hasPhoto && !isFreshPhoto) {
          return (
            <p className="rounded-2xl bg-white/5 px-3 py-2 text-center text-[11px] font-semibold text-slate-300">
              Yeni çerçeve, filtre, AI çizim veya aksesuar için &quot;Yeniden Çek&quot; ya da &quot;Galeri&quot; seç.
            </p>
          );
        }

        return (
          <div className="space-y-2.5">
            <div>
              <div className="mb-1 text-[10px] font-black uppercase tracking-wider text-amber-200/90">
                Çerçeve
              </div>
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
            </div>

            <div>
              <div className="mb-1 text-[10px] font-black uppercase tracking-wider text-amber-200/90">
                Parti Aksesuarı
              </div>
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
            </div>

            {isFreshPhoto && onApplyToHubAvatar && (
              <button
                type="button"
                onClick={() => setSyncToHubAvatar((v) => !v)}
                className={`flex w-full items-center justify-center gap-2 rounded-2xl border px-3 py-2 text-xs font-extrabold transition ${
                  syncToHubAvatar
                    ? 'border-emerald-300 bg-emerald-500/25 text-emerald-100'
                    : 'border-white/15 bg-white/5 text-slate-200 hover:bg-white/10'
                }`}
              >
                <span>{syncToHubAvatar ? '☑️' : '⬜'}</span>
                <span>🎭 Ortak 3D/2D avatarım olarak da kullan</span>
              </button>
            )}
          </div>
        );
      }}
      onConfirm={(dataUrl) => {
        onSave(dataUrl, selectedProp);
        if (dataUrl && syncToHubAvatar && onApplyToHubAvatar) {
          onApplyToHubAvatar(dataUrl);
        }
      }}
      onClose={onClose}
    />
  );
}
