import { useEffect, useState } from 'react';
import { REACTION_EMOJIS, SABOTAGE_META, SIGNAL_META } from '../../shared/boardLayout';
import type { ReactionKind, SabotageType, SignalType } from '../../shared/types';
import { triggerHaptic } from '../utils/haptics';

interface PhonePartyTrayProps {
  mode: 'idle' | 'teammate' | 'observer' | 'turn_moderator_chaos';
  chaosModeEnabled?: boolean;
  chaosCooldownTurns?: number;
  sabotageUsedThisTurn?: boolean;
  shieldCooldownTurns?: number;
  hasActiveSabotage?: boolean;
  paused?: boolean;
  onSendReaction: (payload: { kind: ReactionKind; emoji?: string; signal?: SignalType }) => Promise<{ ok: boolean; cooldownMs?: number }>;
  onTriggerSabotage: (type: SabotageType) => Promise<{ ok: boolean; error?: string }>;
  onUseShield?: () => Promise<{ ok: boolean; error?: string }>;
}

const SABOTAGE_ORDER: SabotageType[] = ['freeze', 'flip', 'storm', 'blackout'];

export function PhonePartyTray({
  mode,
  chaosModeEnabled = false,
  chaosCooldownTurns = 0,
  sabotageUsedThisTurn = false,
  shieldCooldownTurns = 0,
  hasActiveSabotage = false,
  paused = false,
  onSendReaction,
  onTriggerSabotage,
  onUseShield,
}: PhonePartyTrayProps) {
  const [reactCoolUntil, setReactCoolUntil] = useState(0);
  const [bellCoolUntil, setBellCoolUntil] = useState(0);
  const [, setTick] = useState(0);

  const now = Date.now();
  const reactLeftSec = Math.max(0, Math.ceil((reactCoolUntil - now) / 1000));
  const bellLeftSec = Math.max(0, Math.ceil((bellCoolUntil - now) / 1000));

  useEffect(() => {
    if (reactCoolUntil <= Date.now() && bellCoolUntil <= Date.now()) return;
    const id = window.setInterval(() => setTick((t) => t + 1), 250);
    return () => window.clearInterval(id);
  }, [reactCoolUntil, bellCoolUntil]);

  const send = async (payload: { kind: ReactionKind; emoji?: string; signal?: SignalType }) => {
    triggerHaptic('pass');
    const res = await onSendReaction(payload);
    if (res?.ok) {
      if (payload.kind === 'bell') setBellCoolUntil(Date.now() + 2200);
      else setReactCoolUntil(Date.now() + 3000);
    } else if (res?.cooldownMs) {
      if (payload.kind === 'bell') setBellCoolUntil(Date.now() + res.cooldownMs);
      else setReactCoolUntil(Date.now() + res.cooldownMs);
    }
  };

  const canShowChaos =
    chaosModeEnabled && (mode === 'observer' || mode === 'turn_moderator_chaos');
  const chaosReady = !sabotageUsedThisTurn && chaosCooldownTurns === 0 && !paused;
  const chaosStatusText = sabotageUsedThisTurn
    ? 'Bu tur kullanıldı'
    : chaosCooldownTurns > 0
      ? 'Şarj oluyor (1 tur)'
      : 'Hazır!';

  // Compact single-row chaos strip inside Turn Moderator card view
  if (mode === 'turn_moderator_chaos') {
    if (!canShowChaos) return null;
    return (
      <div className="glass-soft rounded-2xl p-2">
        <div className="mb-1.5 flex items-center justify-between px-1 text-[10px] font-black">
          <span className="text-amber-200 uppercase">🌪️ Kaos Sabotaj</span>
          <span className={chaosReady ? 'text-emerald-300' : 'text-slate-400'}>
            {chaosStatusText}
          </span>
        </div>
        <div className="grid grid-cols-2 gap-1.5">
          {SABOTAGE_ORDER.map((type) => {
            const meta = SABOTAGE_META[type];
            return (
              <button
                key={type}
                type="button"
                disabled={!chaosReady}
                onClick={() => {
                  triggerHaptic('taboo');
                  void onTriggerSabotage(type);
                }}
                className="flex cursor-pointer items-center justify-center gap-1 rounded-xl border border-white/15 bg-slate-900/70 py-1.5 text-[11px] font-black text-white transition active:scale-95 disabled:opacity-35"
              >
                <span>{meta.emoji}</span>
                <span>{meta.shortLabel}</span>
              </button>
            );
          })}
        </div>
      </div>
    );
  }

  const shieldReady = chaosModeEnabled && mode === 'teammate' && shieldCooldownTurns === 0 && hasActiveSabotage && !paused;

  return (
    <div className="glass-soft w-full max-w-lg space-y-2 rounded-2xl p-2.5">
      {/* Counter-Shield Bar for Active Team Teammates */}
      {chaosModeEnabled && mode === 'teammate' && onUseShield && (
        <button
          type="button"
          disabled={!shieldReady}
          onClick={() => {
            triggerHaptic('correct');
            void onUseShield();
          }}
          className={`flex w-full items-center justify-center gap-1.5 rounded-xl border py-2 text-xs font-black transition ${
            shieldReady
              ? 'animate-combo-fire cursor-pointer border-cyan-200 bg-gradient-to-r from-cyan-400 to-sky-500 text-slate-950'
              : 'border-white/10 bg-slate-900/55 text-slate-300 opacity-70'
          }`}
        >
          <span>🛡️</span>
          <span>
            {shieldReady
              ? 'KALKAN İLE SABOTAJI BOZ!'
              : shieldCooldownTurns > 0
                ? `Kalkan Şarj Oluyor (${shieldCooldownTurns} tur)`
                : 'Kalkan Hazır (Sabotaj gelirse bas!)'}
          </span>
        </button>
      )}

      {/* Chaos Sabotage Row for Opposing Observers */}
      {canShowChaos && (
        <div className="border-b border-white/10 pb-2">
          <div className="mb-1 flex items-center justify-between px-1 text-[10px] font-black">
            <span className="text-amber-200 uppercase">🌪️ Rakip Anlatıcıyı Sabote Et</span>
            <span className={chaosReady ? 'text-emerald-300' : 'text-slate-400'}>
              {chaosStatusText}
            </span>
          </div>
          <div className="grid grid-cols-2 gap-1.5">
            {SABOTAGE_ORDER.map((type) => {
              const meta = SABOTAGE_META[type];
              return (
                <button
                  key={type}
                  type="button"
                  disabled={!chaosReady}
                  onClick={() => {
                    triggerHaptic('taboo');
                    void onTriggerSabotage(type);
                  }}
                  className="flex cursor-pointer items-center justify-center gap-1 rounded-xl border border-white/15 px-2 py-2 text-xs font-black text-white transition active:scale-95 disabled:opacity-35"
                  style={{ backgroundColor: chaosReady ? `${meta.color}44` : undefined }}
                >
                  <span>{meta.emoji}</span>
                  <span>{meta.shortLabel}</span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Multi-Cheer & Tabu Alert Signals */}
      {(mode === 'observer' || mode === 'teammate') && (
        <div className="grid grid-cols-4 gap-1.5">
          {mode === 'observer' && (
            <button
              type="button"
              disabled={reactLeftSec > 0}
              onClick={() => void send({ kind: 'signal', signal: 'taboo_alert' })}
              className="flex cursor-pointer items-center justify-center gap-1 rounded-xl border border-rose-400/60 bg-rose-600/35 py-2 text-[11px] font-black text-rose-100 active:scale-95 disabled:opacity-40"
            >
              <span>{SIGNAL_META.taboo_alert.emoji}</span>
              <span>Tabu!</span>
            </button>
          )}
          {(['hurry', 'hilarious', 'bravo'] as SignalType[]).map((sig) => (
            <button
              key={sig}
              type="button"
              disabled={reactLeftSec > 0}
              onClick={() => void send({ kind: 'signal', signal: sig })}
              className="flex cursor-pointer items-center justify-center gap-1 rounded-xl border border-white/15 bg-white/10 py-2 text-[11px] font-extrabold text-white active:scale-95 disabled:opacity-40"
            >
              <span>{SIGNAL_META[sig].emoji}</span>
              <span>{SIGNAL_META[sig].label}</span>
            </button>
          ))}
        </div>
      )}

      {/* Snowball + Jingle Bell + Quick Emoji Strip */}
      <div className="grid grid-cols-2 gap-1.5">
        <button
          type="button"
          disabled={reactLeftSec > 0}
          onClick={() => void send({ kind: 'snowball' })}
          className="flex cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-sky-300/40 bg-sky-500/25 py-2 text-xs font-black text-sky-100 active:scale-95 disabled:opacity-40"
        >
          <span>❄️</span>
          <span>{reactLeftSec > 0 ? `Kar Topu (${reactLeftSec})` : 'Kar Topu At'}</span>
        </button>
        <button
          type="button"
          disabled={bellLeftSec > 0}
          onClick={() => void send({ kind: 'bell' })}
          className="flex cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-amber-300/45 bg-amber-400/25 py-2 text-xs font-black text-amber-100 active:scale-95 disabled:opacity-40"
        >
          <span>🔔</span>
          <span>{bellLeftSec > 0 ? `Çıngırak (${bellLeftSec})` : 'Salla / Çıngırak'}</span>
        </button>
      </div>

      <div className="flex items-center justify-between gap-1">
        {REACTION_EMOJIS.map((em) => (
          <button
            key={em}
            type="button"
            disabled={reactLeftSec > 0}
            onClick={() => void send({ kind: 'emoji', emoji: em })}
            className="flex-1 cursor-pointer rounded-xl border border-white/10 bg-slate-900/55 py-1.5 text-lg transition active:scale-90 disabled:opacity-40"
          >
            {em}
          </button>
        ))}
      </div>
    </div>
  );
}
