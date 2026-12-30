import { useState } from 'react';
import { Camera, RotateCcw, Shuffle, Sparkles } from 'lucide-react';
import {
  AVATAR_BASES,
  AVATAR_COLORS,
  AVATAR_DETAILS,
  AVATAR_HATS,
  randomAvatar,
} from '../../shared/constants';
import type { AvatarConfig } from '../../shared/types';
import { AvatarPreview3D } from '../three/AvatarPreview3D';
import { PartyPhotoStudioModal } from './PartyPhotoStudioModal.tsx';

type CustomizerTab = 'base' | 'hat' | 'detail' | 'color';

interface AvatarCustomizerProps {
  value: AvatarConfig;
  onChange: (next: AvatarConfig) => void;
  compact?: boolean;
  roomCode?: string;
  playerName?: string;
}

export function AvatarCustomizer({
  value,
  onChange,
  compact = false,
  roomCode,
  playerName,
}: AvatarCustomizerProps) {
  const [tab, setTab] = useState<CustomizerTab>('base');
  const [pulseSeq, setPulseSeq] = useState(0);
  const [photoStudioOpen, setPhotoStudioOpen] = useState(false);

  const triggerChange = (next: AvatarConfig) => {
    onChange(next);
    setPulseSeq((n) => n + 1);
  };

  const activeBase = AVATAR_BASES.find((b) => b.id === value.base) ?? AVATAR_BASES[0];
  const activeHat = AVATAR_HATS.find((h) => h.id === value.hat) ?? AVATAR_HATS[0];
  const activeDetail = AVATAR_DETAILS.find((d) => d.id === value.detail) ?? AVATAR_DETAILS[0];
  const activeColor = AVATAR_COLORS.find((c) => c.hex.toLowerCase() === value.color.toLowerCase());

  const tabs: Array<{ id: CustomizerTab; label: string; count: number }> = [
    { id: 'base', label: 'Karakter', count: AVATAR_BASES.length },
    { id: 'hat', label: 'Şapka', count: AVATAR_HATS.length },
    { id: 'detail', label: 'Aksesuar', count: AVATAR_DETAILS.length },
    { id: 'color', label: 'Renk', count: AVATAR_COLORS.length },
  ];

  return (
    <div className="space-y-3">
      {/* Live 3D Stage */}
      <div
        className="relative overflow-hidden rounded-2xl border border-white/15 bg-gradient-to-b from-slate-900/80 via-slate-950/65 to-indigo-950/75"
        style={{
          boxShadow: `inset 0 0 42px ${value.color}33`,
        }}
      >
        <AvatarPreview3D
          avatars={[value]}
          height={compact ? 170 : 210}
          pulseTrigger={pulseSeq}
        />

        <button
          type="button"
          onClick={() => setPulseSeq((n) => n + 1)}
          className="absolute left-2.5 top-2.5 inline-flex items-center gap-1 rounded-full border border-white/20 bg-slate-900/80 px-2.5 py-1.5 text-[11px] font-bold text-sky-200 backdrop-blur hover:bg-slate-800/95 active:scale-95"
        >
          <Sparkles className="h-3.5 w-3.5" />
          Poz Ver
        </button>
        <button
          type="button"
          onClick={() =>
            triggerChange({
              ...randomAvatar(),
              ...(value.photoDataUrl ? { photoDataUrl: value.photoDataUrl } : {}),
            })
          }
          className="absolute right-2.5 top-2.5 inline-flex items-center gap-1 rounded-full border border-amber-300/35 bg-slate-900/80 px-2.5 py-1.5 text-[11px] font-bold text-amber-200 backdrop-blur hover:bg-slate-800/95 active:scale-95"
        >
          <Shuffle className="h-3.5 w-3.5" />
          Rastgele
        </button>

        <div className="pointer-events-none absolute bottom-2 left-0 right-0 text-center text-[11px] text-slate-300/80">
          Çevirmek için sürükle · Dokun ve incele
        </div>
      </div>

      {/* Photo-to-Avatar CTA strip */}
      {!value.photoDataUrl ? (
        <button
          type="button"
          onClick={() => setPhotoStudioOpen(true)}
          className="flex w-full items-center justify-center gap-2 rounded-2xl border border-fuchsia-400/35 bg-gradient-to-r from-sky-500/20 via-fuchsia-500/20 to-amber-400/20 px-3 py-2.5 text-xs font-black text-amber-100 shadow transition hover:brightness-110 active:scale-[0.99]"
        >
          <Camera className="h-4 w-4 text-amber-300" />
          Fotoğraftan Avatar Yap (Kamera &amp; AI Çizim)
        </button>
      ) : (
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => setPhotoStudioOpen(true)}
            className="flex items-center justify-center gap-1.5 rounded-2xl border border-amber-300/35 bg-amber-400/15 py-2 text-xs font-black text-amber-100 hover:bg-amber-400/25"
          >
            <Camera className="h-3.5 w-3.5" /> Fotoğrafı Değiştir
          </button>
          <button
            type="button"
            onClick={() => {
              const { photoDataUrl: _drop, ...rest } = value;
              triggerChange(rest);
            }}
            className="flex items-center justify-center gap-1.5 rounded-2xl border border-white/15 bg-white/10 py-2 text-xs font-bold text-slate-200 hover:bg-white/20"
          >
            <RotateCcw className="h-3.5 w-3.5" /> 3D Karaktere Dön
          </button>
        </div>
      )}

      {/* Live Selection Summary Chips */}
      <div className="flex flex-wrap items-center justify-center gap-1.5 text-[11px] font-bold">
        <button
          type="button"
          onClick={() => setTab('base')}
          className="inline-flex items-center gap-1 rounded-full border border-white/15 bg-white/8 px-2.5 py-1 text-slate-100 hover:bg-white/15"
        >
          <span>{activeBase.emoji}</span>
          <span>{activeBase.label}</span>
        </button>
        <button
          type="button"
          onClick={() => setTab('hat')}
          className="inline-flex items-center gap-1 rounded-full border border-white/15 bg-white/8 px-2.5 py-1 text-slate-100 hover:bg-white/15"
        >
          <span>{activeHat.emoji}</span>
          <span>{activeHat.label}</span>
        </button>
        <button
          type="button"
          onClick={() => setTab('detail')}
          className="inline-flex items-center gap-1 rounded-full border border-white/15 bg-white/8 px-2.5 py-1 text-slate-100 hover:bg-white/15"
        >
          <span>{activeDetail.emoji}</span>
          <span>{activeDetail.label}</span>
        </button>
        <button
          type="button"
          onClick={() => setTab('color')}
          className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/8 px-2.5 py-1 text-slate-100 hover:bg-white/15"
        >
          <span
            className="h-3 w-3 rounded-full border border-white/60"
            style={{ backgroundColor: value.color }}
          />
          <span>{activeColor?.label ?? value.color}</span>
        </button>
      </div>

      {/* 4-Tab Bar */}
      <div className="grid grid-cols-4 gap-1 rounded-2xl border border-white/10 bg-slate-950/60 p-1">
        {tabs.map((item) => {
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`rounded-xl px-1.5 py-2 text-[11px] font-extrabold transition ${
                active
                  ? 'bg-amber-400 text-slate-950 shadow'
                  : 'text-slate-300 hover:bg-white/10 hover:text-white'
              }`}
            >
              <span className="block truncate">{item.label}</span>
              <span className={`text-[10px] font-bold ${active ? 'text-slate-900/80' : 'text-slate-400'}`}>
                ({item.count})
              </span>
            </button>
          );
        })}
      </div>

      {/* Tab Content */}
      <div className="min-h-[146px] rounded-2xl border border-white/10 bg-slate-950/35 p-2.5">
        {tab === 'base' && (
          <div className="grid max-h-[210px] grid-cols-3 gap-1.5 overflow-y-auto pr-0.5 sm:grid-cols-4">
            {AVATAR_BASES.map((item) => {
              const active = value.base === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => triggerChange({ ...value, base: item.id })}
                  className={`flex flex-col items-center justify-center gap-0.5 rounded-xl border px-1.5 py-2 text-[11px] font-bold transition active:scale-95 ${
                    active
                      ? 'border-amber-400 bg-amber-400/20 text-amber-100 shadow-inner'
                      : 'border-white/10 bg-white/5 text-slate-200 hover:bg-white/10'
                  }`}
                >
                  <span className="text-xl leading-none">{item.emoji}</span>
                  <span className="w-full truncate text-center">{item.label}</span>
                </button>
              );
            })}
          </div>
        )}

        {tab === 'hat' && (
          <div className="grid max-h-[210px] grid-cols-3 gap-1.5 overflow-y-auto pr-0.5">
            {AVATAR_HATS.map((item) => {
              const active = value.hat === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => triggerChange({ ...value, hat: item.id })}
                  className={`flex flex-col items-center justify-center gap-0.5 rounded-xl border px-2 py-2.5 text-[11px] font-bold transition active:scale-95 ${
                    active
                      ? 'border-amber-400 bg-amber-400/20 text-amber-100 shadow-inner'
                      : 'border-white/10 bg-white/5 text-slate-200 hover:bg-white/10'
                  }`}
                >
                  <span className="text-lg leading-none">{item.emoji}</span>
                  <span className="w-full leading-tight text-center">{item.label}</span>
                </button>
              );
            })}
          </div>
        )}

        {tab === 'detail' && (
          <div className="grid max-h-[210px] grid-cols-3 gap-1.5 overflow-y-auto pr-0.5">
            {AVATAR_DETAILS.map((item) => {
              const active = value.detail === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => triggerChange({ ...value, detail: item.id })}
                  className={`flex flex-col items-center justify-center gap-0.5 rounded-xl border px-2 py-2.5 text-[11px] font-bold transition active:scale-95 ${
                    active
                      ? 'border-amber-400 bg-amber-400/20 text-amber-100 shadow-inner'
                      : 'border-white/10 bg-white/5 text-slate-200 hover:bg-white/10'
                  }`}
                >
                  <span className="text-lg leading-none">{item.emoji}</span>
                  <span className="w-full leading-tight text-center">{item.label}</span>
                </button>
              );
            })}
          </div>
        )}

        {tab === 'color' && (
          <div className="grid grid-cols-3 gap-2 p-1">
            {AVATAR_COLORS.map((c) => {
              const active = value.color.toLowerCase() === c.hex.toLowerCase();
              return (
                <button
                  key={c.hex}
                  type="button"
                  title={c.label}
                  onClick={() => triggerChange({ ...value, color: c.hex })}
                  className={`flex flex-col items-center gap-1 rounded-xl border p-2 transition active:scale-95 ${
                    active
                      ? 'border-amber-400 bg-amber-400/15'
                      : 'border-white/10 bg-white/5 hover:bg-white/10'
                  }`}
                >
                  <span
                    className={`h-8 w-8 rounded-full border-2 shadow ${
                      active ? 'scale-105 border-white ring-2 ring-amber-400' : 'border-white/30'
                    }`}
                    style={{ backgroundColor: c.hex }}
                  />
                  <span className="w-full leading-tight text-center text-[10px] font-semibold text-slate-200">
                    {c.label}
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </div>

      <PartyPhotoStudioModal
        open={photoStudioOpen}
        title="📸 Fotoğraftan Avatar Yap"
        roomCode={roomCode}
        playerName={playerName}
        currentPhotoUrl={value.photoDataUrl || null}
        outputSize={200}
        outputQuality={0.78}
        confirmLabel="Avatar Olarak Kullan"
        removeLabel="Fotoğrafı Kaldır"
        onConfirm={(dataUrl) => {
          if (dataUrl) {
            triggerChange({ ...value, photoDataUrl: dataUrl });
          } else {
            const { photoDataUrl: _drop, ...rest } = value;
            triggerChange(rest);
          }
        }}
        onClose={() => setPhotoStudioOpen(false)}
      />
    </div>
  );
}
