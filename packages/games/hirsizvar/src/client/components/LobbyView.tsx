import { useState } from 'react';
import {
  Bot,
  HelpCircle,
  LogOut,
  Palette,
  Play,
  Trash2,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type { AvatarConfig, GameStateSnapshot } from '../../shared/types';
import { AvatarBadge } from './AvatarBadge';
import { AvatarCustomizer } from './AvatarCustomizer';
import { QrJoinCard } from './QrJoinCard';

interface LobbyViewProps {
  snapshot: GameStateSnapshot;
  myAvatar: AvatarConfig;
  muted: boolean;
  onToggleMute: () => void;
  onOpenRules: () => void;
  onUpdateAvatar: (avatar: AvatarConfig) => void;
  onFillBots: (count: number) => void;
  onClearBots: () => void;
  onStartGame: () => void;
  onLeave: () => void;
  embeddedInHub?: boolean;
}

export function LobbyView({
  snapshot,
  myAvatar,
  muted,
  onToggleMute,
  onOpenRules,
  onUpdateAvatar,
  onFillBots,
  onClearBots,
  onStartGame,
  onLeave,
  embeddedInHub = false,
}: LobbyViewProps) {
  const [showCustomizer, setShowCustomizer] = useState(false);

  const hasBots = snapshot.players.some((p) => p.isBot);
  const canStart = snapshot.players.length >= 4;

  return (
    <div className="relative z-10 mx-auto flex min-h-screen w-full max-w-2xl flex-col gap-4 px-4 pb-24 pt-4">
      {/* Header */}
      <div className="glass-panel flex items-center justify-between rounded-2xl px-4 py-3">
        <div className="flex items-center gap-2.5">
          <span className="text-2xl">🎄</span>
          <div>
            <div className="text-xs font-medium uppercase tracking-wider text-amber-300">
              Oda Kodu
            </div>
            <div className="font-mono text-2xl font-extrabold tracking-widest text-white">
              {snapshot.roomCode}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={onToggleMute}
            className="rounded-xl bg-white/10 p-2 text-slate-100 hover:bg-white/20"
            title={muted ? 'Sesi aç' : 'Sesi kapat'}
          >
            {muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
          </button>
          <button
            type="button"
            onClick={onOpenRules}
            className="rounded-xl bg-white/10 p-2 text-slate-100 hover:bg-white/20"
            title="Roller ve kurallar"
          >
            <HelpCircle className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={onLeave}
            className="rounded-xl bg-red-500/20 p-2 text-red-200 hover:bg-red-500/30"
            title="Odadan ayrıl"
          >
            <LogOut className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* QR Code & LAN Join Card */}
      {!embeddedInHub && <QrJoinCard roomCode={snapshot.roomCode} />}

      {/* Avatar Customizer toggle */}
      <div className="glass-panel rounded-3xl p-4">
        <button
          type="button"
          onClick={() => setShowCustomizer((v) => !v)}
          className="flex w-full items-center justify-between gap-3"
        >
          <div className="flex items-center gap-3">
            <AvatarBadge avatar={myAvatar} size={46} />
            <div className="text-left">
              <div className="text-sm font-bold text-white">Görünümünü Seç (3D)</div>
              <div className="text-xs text-slate-300">
                {showCustomizer ? 'Düzenleyiciyi kapatmak için dokun' : 'Karakter, renk, şapka ve aksesuarını değiştir'}
              </div>
            </div>
          </div>
          <span className="inline-flex items-center gap-1 rounded-full bg-amber-400/20 px-3 py-1.5 text-xs font-semibold text-amber-200">
            <Palette className="h-3.5 w-3.5" />
            {showCustomizer ? 'Gizle' : 'Düzenle'}
          </span>
        </button>

        {showCustomizer && (
          <div className="mt-4 border-t border-white/10 pt-4">
            <AvatarCustomizer value={myAvatar} onChange={onUpdateAvatar} compact />
          </div>
        )}
      </div>

      {/* Players roster */}
      <div className="glass-panel rounded-3xl p-4">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-sm font-bold text-white">
            Oyuncular ({snapshot.players.length}/16)
          </h2>
          {snapshot.simulation.enabled && (
            <span className="rounded-full border border-purple-400/40 bg-purple-500/20 px-2.5 py-0.5 text-[11px] font-medium text-purple-200">
              🧪 Simülasyon Modu
            </span>
          )}
        </div>

        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          {snapshot.players.map((p) => {
            const isMe = p.id === snapshot.me.playerId;
            return (
              <div
                key={p.id}
                className={`flex items-center gap-2.5 rounded-2xl border p-2.5 ${
                  isMe
                    ? 'border-amber-400/50 bg-amber-400/15'
                    : 'border-white/10 bg-white/5'
                }`}
              >
                <AvatarBadge avatar={p.avatar} size={42} />
                <div className="min-w-0 flex-1">
                  <div className="truncate text-sm font-semibold text-white">
                    {p.name}
                    {isMe && <span className="ml-1 text-[10px] text-amber-300">(Sen)</span>}
                  </div>
                  <div className="flex flex-wrap items-center gap-1 text-[10px]">
                    {p.isHost && (
                      <span className="rounded bg-amber-500/25 px-1.5 py-0.5 text-amber-200">
                        Kurucu
                      </span>
                    )}
                    {p.isBot && (
                      <span className="rounded bg-purple-500/25 px-1.5 py-0.5 text-purple-200">
                        Bot
                      </span>
                    )}
                    {!p.connected && !p.isBot && (
                      <span className="rounded bg-slate-600/60 px-1.5 py-0.5 text-slate-300">
                        Çevrimdışı
                      </span>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Host controls */}
      {snapshot.isHostController ? (
        <div className="glass-panel space-y-2.5 rounded-3xl p-4">
          <button
            type="button"
            disabled={!canStart}
            onClick={onStartGame}
            className="flex w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-emerald-500 to-teal-500 px-5 py-3.5 text-base font-bold text-white shadow-lg shadow-emerald-950/50 transition hover:brightness-110 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-45"
          >
            <Play className="h-5 w-5 fill-current" />
            {canStart
              ? `Oyunu Başlat (${snapshot.players.length} Oyuncu)`
              : `En az 4 oyuncu gerekiyor (${snapshot.players.length}/4)`}
          </button>

          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {snapshot.players.length < 8 && (
              <button
                type="button"
                onClick={() => onFillBots(8)}
                className="flex items-center justify-center gap-2 rounded-xl border border-purple-400/35 bg-purple-500/15 px-3 py-2.5 text-xs font-semibold text-purple-100 hover:bg-purple-500/25 active:scale-[0.98]"
              >
                <Bot className="h-4 w-4" />
                8 Kişiye Botla Tamamla
              </button>
            )}
            {hasBots && (
              <button
                type="button"
                onClick={onClearBots}
                className="flex items-center justify-center gap-2 rounded-xl border border-white/15 bg-white/5 px-3 py-2.5 text-xs font-semibold text-slate-200 hover:bg-white/15 active:scale-[0.98]"
              >
                <Trash2 className="h-4 w-4" />
                Botları Temizle
              </button>
            )}
          </div>
        </div>
      ) : (
        <div className="glass-panel rounded-2xl p-4 text-center text-sm text-slate-200">
          Oda sahibinin oyunu başlatması bekleniyor... 🎅
        </div>
      )}
    </div>
  );
}
