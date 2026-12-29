import { useState } from 'react';
import { Eye, EyeOff, FlaskConical, Play, Users, X, Zap } from 'lucide-react';
import { ROLES } from '../../shared/constants';
import type { GameStateSnapshot } from '../../shared/types';
import { AvatarBadge } from './AvatarBadge';

interface SimulationDrawerProps {
  snapshot: GameStateSnapshot;
  onSetSpeed: (speed: 'normal' | 'fast') => void;
  onSetReveal: (revealAll: boolean) => void;
  onRunBotsNow: () => void;
  onSwitchPlayer: (playerId: string) => void;
}

export function SimulationDrawer({
  snapshot,
  onSetSpeed,
  onSetReveal,
  onRunBotsNow,
  onSwitchPlayer,
}: SimulationDrawerProps) {
  const [open, setOpen] = useState(false);

  if (!snapshot.simulation.enabled || !snapshot.isHostController) {
    return null;
  }

  return (
    <div className="fixed bottom-4 right-4 z-40">
      {!open ? (
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="inline-flex items-center gap-2 rounded-full border border-purple-400/50 bg-purple-950/90 px-4 py-2.5 text-xs font-bold text-purple-100 shadow-2xl backdrop-blur hover:bg-purple-900 active:scale-95"
        >
          <FlaskConical className="h-4 w-4 text-purple-300" />
          Simülasyon
        </button>
      ) : (
        <div className="glass-panel max-h-[75vh] w-80 max-w-[calc(100vw-2rem)] overflow-y-auto rounded-3xl border-purple-400/40 p-4 text-xs text-slate-100 shadow-2xl animate-pop-in">
          <div className="mb-3 flex items-center justify-between">
            <div className="flex items-center gap-1.5 font-bold text-purple-200">
              <FlaskConical className="h-4 w-4" />
              <span>8 Kişilik Simülasyon Paneli</span>
            </div>
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="rounded-full bg-white/10 p-1 hover:bg-white/20"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {/* Speed toggle */}
          <div className="mb-2.5 flex items-center justify-between rounded-xl bg-white/5 p-2">
            <span className="inline-flex items-center gap-1 text-slate-200">
              <Zap className="h-3.5 w-3.5 text-amber-300" />
              Bot Hızı
            </span>
            <div className="flex gap-1">
              {(['normal', 'fast'] as const).map((spd) => (
                <button
                  key={spd}
                  type="button"
                  onClick={() => onSetSpeed(spd)}
                  className={`rounded-lg px-2.5 py-1 font-semibold ${
                    snapshot.simulation.speed === spd
                      ? 'bg-purple-500 text-white'
                      : 'bg-white/10 text-slate-300 hover:bg-white/20'
                  }`}
                >
                  {spd === 'fast' ? 'Hızlı' : 'Normal'}
                </button>
              ))}
            </div>
          </div>

          {/* Actions */}
          <div className="mb-3 grid grid-cols-1 gap-1.5">
            {snapshot.phase !== 'lobby' && snapshot.phase !== 'game_over' && (
              <button
                type="button"
                onClick={onRunBotsNow}
                className="flex items-center justify-center gap-1.5 rounded-xl bg-emerald-500/25 px-3 py-2 font-semibold text-emerald-100 hover:bg-emerald-500/35"
              >
                <Play className="h-3.5 w-3.5 fill-current" />
                Botları Şimdi Oynat
              </button>
            )}

            <button
              type="button"
              onClick={() => onSetReveal(!snapshot.simulation.revealAll)}
              className="flex items-center justify-center gap-1.5 rounded-xl bg-amber-500/20 px-3 py-2 font-semibold text-amber-100 hover:bg-amber-500/30"
            >
              {snapshot.simulation.revealAll ? (
                <>
                  <EyeOff className="h-3.5 w-3.5" />
                  Rolleri Gizle (Spoiler Kapat)
                </>
              ) : (
                <>
                  <Eye className="h-3.5 w-3.5" />
                  Rolleri Göster (Spoiler)
                </>
              )}
            </button>
          </div>

          {/* Perspective switcher */}
          <div className="space-y-1.5">
            <div className="flex items-center gap-1.5 font-semibold text-slate-300">
              <Users className="h-3.5 w-3.5" />
              Oyuncu Ekranına Geç
            </div>
            {snapshot.players.map((p) => {
              const isCurrent = p.id === snapshot.me.playerId;
              const simInfo = snapshot.simulation.players?.find((sp) => sp.id === p.id);
              const revealedRole = simInfo?.role ? ROLES[simInfo.role] : null;
              return (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => onSwitchPlayer(p.id)}
                  className={`flex w-full items-center justify-between gap-2 rounded-xl border px-2.5 py-1.5 text-left transition ${
                    isCurrent
                      ? 'border-purple-400 bg-purple-500/25 text-white'
                      : 'border-white/10 bg-white/5 text-slate-200 hover:bg-white/10'
                  }`}
                >
                  <div className="flex min-w-0 items-center gap-2">
                    <AvatarBadge avatar={p.avatar} size={24} dead={!p.alive} mayor={p.mayorRevealed} />
                    <span className="truncate font-medium">
                      {p.name}
                      {p.id === snapshot.simulation.originalHostId ? ' (Sen)' : ''}
                    </span>
                  </div>
                  <div className="shrink-0 text-[10px]">
                    {revealedRole ? (
                      <span className="rounded bg-white/10 px-1.5 py-0.5 text-amber-200">
                        {revealedRole.emoji} {revealedRole.name}
                      </span>
                    ) : !p.alive ? (
                      <span className="text-slate-400">Ölü</span>
                    ) : (
                      <span className="text-slate-400">{p.isBot ? 'Bot' : 'İnsan'}</span>
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
