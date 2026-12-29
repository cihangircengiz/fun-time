import { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  Crown,
  Eye,
  EyeOff,
  FastForward,
  Ghost,
  HelpCircle,
  HeartPulse,
  MessageSquarePlus,
  Moon,
  Plus,
  RotateCcw,
  ScrollText,
  Send,
  ShieldAlert,
  Sparkles,
  Sun,
  Trophy,
  Volume2,
  VolumeX,
} from 'lucide-react';
import {
  MAX_LAST_WILL_LENGTH,
  MAX_WHISPER_LENGTH,
  PHASE_LABELS,
  ROLES,
  SURPRISE_EVENTS,
} from '../../shared/constants';
import type { DefenseVerdict, GameStateSnapshot, PlayerPublic } from '../../shared/types';
import { haptics } from '../lib/haptics';
import { AvatarBadge } from './AvatarBadge';
import { VillageNewspaperCard } from './VillageNewspaperCard';
import { AvatarPreview3D } from '../three/AvatarPreview3D';

interface GameViewProps {
  snapshot: GameStateSnapshot;
  muted: boolean;
  onToggleMute: () => void;
  onOpenRules: () => void;
  onReady: (ready?: boolean) => void;
  onNightAction: (targetId: string | null, lock?: boolean) => void;
  onMayorReveal: () => void;
  onVote: (targetId: string) => void;
  onAccuse: (targetId: string | null) => void;
  onDefenseVerdict: (verdict: DefenseVerdict) => void;
  onSaveLastWill: (text: string) => void;
  onSendWhisper: (text: string) => void;
  onGhostGuess: (targetId: string) => void;
  onGhostBoo: () => void;
  onExtendTimer: (seconds: number) => void;
  onSkipPhase: () => void;
  onResetLobby: () => void;
  onSwitchBackToHost: () => void;
}

export function GameView({
  snapshot,
  muted,
  onToggleMute,
  onOpenRules,
  onReady,
  onNightAction,
  onMayorReveal,
  onVote,
  onAccuse,
  onDefenseVerdict,
  onSaveLastWill,
  onSendWhisper,
  onGhostGuess,
  onGhostBoo,
  onExtendTimer,
  onSkipPhase,
  onResetLobby,
  onSwitchBackToHost,
}: GameViewProps) {
  const [now, setNow] = useState(Date.now());
  const [roleVisible, setRoleVisible] = useState(false);
  const [selectedNightTarget, setSelectedNightTarget] = useState<string | null>(null);
  const [confirmMayor, setConfirmMayor] = useState(false);
  const [showWillEditor, setShowWillEditor] = useState(false);
  const [willDraft, setWillDraft] = useState(snapshot.me.lastWill);
  const [whisperDraft, setWhisperDraft] = useState('');

  useEffect(() => {
    setWillDraft(snapshot.me.lastWill);
  }, [snapshot.me.lastWill, snapshot.me.playerId]);

  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 300);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    setRoleVisible(false);
    setConfirmMayor(false);
    if (snapshot.phase === 'night') {
      setSelectedNightTarget(snapshot.me.nightTargetId);
      const me = snapshot.players.find((p) => p.id === snapshot.me.playerId);
      if (me?.alive) {
        haptics.nightTurn();
      }
    } else {
      setSelectedNightTarget(null);
    }
    if (snapshot.phase === 'morning_report' && snapshot.me.blockedLastNight) {
      haptics.blocked();
    }
    if (snapshot.phase === 'game_over') {
      haptics.victory();
    }
  }, [snapshot.phase, snapshot.round, snapshot.me.playerId]);

  const booCooldownLeft =
    snapshot.me.ghostBooCooldownUntil > now
      ? Math.ceil((snapshot.me.ghostBooCooldownUntil - now) / 1000)
      : 0;

  const mePlayer = useMemo(
    () => snapshot.players.find((p) => p.id === snapshot.me.playerId) ?? null,
    [snapshot.players, snapshot.me.playerId],
  );
  const myRole = snapshot.me.role ? ROLES[snapshot.me.role] : null;
  const alivePlayers = useMemo(() => snapshot.players.filter((p) => p.alive), [snapshot.players]);

  const secondsLeft = snapshot.phaseEndsAt
    ? Math.max(0, Math.ceil((snapshot.phaseEndsAt - now) / 1000))
    : null;
  const isUrgent = secondsLeft !== null && secondsLeft <= 10 && secondsLeft > 0;

  const liveVoteTallies = useMemo(() => {
    const map: Record<string, number> = {};
    for (const p of snapshot.players) {
      if (!p.alive || !p.voteTarget) continue;
      const weight = p.mayorRevealed ? 2 : 1;
      map[p.voteTarget] = (map[p.voteTarget] ?? 0) + weight;
    }
    return map;
  }, [snapshot.players]);

  const fellowKatils = useMemo(
    () => snapshot.players.filter((p) => snapshot.me.fellowKatilIds.includes(p.id)),
    [snapshot.players, snapshot.me.fellowKatilIds],
  );

  const winners = useMemo(() => {
    if (snapshot.phase !== 'game_over' || !snapshot.winner) return [];
    if (snapshot.winner === 'soytari') {
      const jesterId = snapshot.voteResult?.eliminatedPlayerId;
      return snapshot.players.filter((p) => p.id === jesterId);
    }
    if (snapshot.winner === 'katiller') {
      return snapshot.players.filter((p) => p.revealedRole === 'katil');
    }
    return snapshot.players.filter(
      (p) => p.revealedRole !== 'katil' && p.revealedRole !== 'soytari',
    );
  }, [snapshot.phase, snapshot.winner, snapshot.players, snapshot.voteResult]);

  const canRevealMayor =
    Boolean(mePlayer?.alive) &&
    snapshot.me.role === 'baskan' &&
    !mePlayer?.mayorRevealed &&
    (snapshot.phase === 'day_discussion' || snapshot.phase === 'day_voting');

  const getNightDisabledReason = (p: PlayerPublic): string | null => {
    if (!p.alive) return 'Öldü';
    if (!snapshot.me.validNightTargetIds.includes(p.id)) {
      if (snapshot.me.role === 'katil' && snapshot.me.fellowKatilIds.includes(p.id)) {
        return 'Ortak Katil';
      }
      if (snapshot.me.role === 'doktor') {
        if (p.id === snapshot.me.playerId && snapshot.me.doctorSelfProtectUsed) {
          return 'Kendini kullandın';
        }
        if (p.id === snapshot.me.doctorLastProtectedId) {
          return 'Dün korudun';
        }
      }
      if (
        (snapshot.me.role === 'eskort' ||
          snapshot.me.role === 'koylu' ||
          snapshot.me.role === 'baskan' ||
          snapshot.me.role === 'soytari') &&
        p.id === snapshot.me.playerId
      ) {
        return 'Kendin';
      }
      return 'Seçilemez';
    }
    return null;
  };

  return (
    <div className="relative z-10 mx-auto flex min-h-screen w-full max-w-2xl flex-col gap-3 px-3 pb-28 pt-3 sm:px-4">
      {/* Perspective banner in simulation */}
      {snapshot.isHostController &&
        snapshot.simulation.enabled &&
        !snapshot.simulation.isControllingOriginalHost &&
        mePlayer && (
        <div className="flex items-center justify-between gap-2 rounded-2xl border border-purple-400/50 bg-purple-900/80 px-3.5 py-2 text-xs text-purple-100 shadow-lg backdrop-blur">
          <span>
            🧪 Şu an <strong>{mePlayer.name}</strong> ekranına bakıyorsun
          </span>
          <button
            type="button"
            onClick={onSwitchBackToHost}
            className="shrink-0 rounded-lg bg-white/15 px-2.5 py-1 font-semibold text-white hover:bg-white/25"
          >
            Kendi ekranına dön
          </button>
        </div>
      )}

      {/* Sticky Top Header */}
      <header className="glass-panel sticky top-2 z-30 rounded-2xl px-3.5 py-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2">
            {snapshot.phase === 'night' ? (
              <Moon className="h-5 w-5 shrink-0 text-sky-300" />
            ) : snapshot.phase === 'game_over' ? (
              <Trophy className="h-5 w-5 shrink-0 text-amber-300" />
            ) : (
              <Sun className="h-5 w-5 shrink-0 text-amber-300" />
            )}
            <div className="min-w-0">
              <div className="truncate text-sm font-bold text-white">
                {PHASE_LABELS[snapshot.phase]}
              </div>
              <div className="text-[11px] text-slate-300">
                Tur {snapshot.round} • {alivePlayers.length}/{snapshot.players.length} Hayatta
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            {secondsLeft !== null && (
              <div
                className={`inline-flex items-center gap-1 rounded-xl px-2.5 py-1 font-mono text-sm font-bold ${
                  isUrgent
                    ? 'animate-pulse bg-red-500/30 text-red-200 ring-1 ring-red-400'
                    : 'bg-white/10 text-amber-200'
                }`}
              >
                <Clock className="h-3.5 w-3.5" />
                {secondsLeft}sn
              </div>
            )}
            <button
              type="button"
              onClick={onToggleMute}
              className="rounded-xl bg-white/10 p-2 text-slate-100 hover:bg-white/20"
              aria-label="Ses"
            >
              {muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
            </button>
            <button
              type="button"
              onClick={onOpenRules}
              className="rounded-xl bg-white/10 p-2 text-slate-100 hover:bg-white/20"
              aria-label="Kurallar"
            >
              <HelpCircle className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Host quick timer controls */}
        {snapshot.isHostController &&
          snapshot.phase !== 'lobby' &&
          snapshot.phase !== 'game_over' && (
            <div className="mt-2 flex items-center justify-end gap-2 border-t border-white/10 pt-2">
              <button
                type="button"
                onClick={() => onExtendTimer(30)}
                className="inline-flex items-center gap-1 rounded-lg bg-white/10 px-2.5 py-1 text-[11px] font-semibold text-slate-100 hover:bg-white/20"
              >
                <Plus className="h-3 w-3" />
                30sn Uzat
              </button>
              <button
                type="button"
                onClick={onSkipPhase}
                className="inline-flex items-center gap-1 rounded-lg bg-amber-400/20 px-2.5 py-1 text-[11px] font-semibold text-amber-200 hover:bg-amber-400/30"
              >
                <FastForward className="h-3 w-3" />
                Fazı Geç
              </button>
            </div>
          )}
      </header>

      {/* Compact self role reminder strip (except role_reveal & game_over) */}
      {snapshot.phase !== 'role_reveal' && snapshot.phase !== 'game_over' && myRole && mePlayer && (
        <div className="glass-card flex items-center justify-between gap-2 rounded-2xl px-3.5 py-2">
          <div className="flex min-w-0 items-center gap-2">
            <AvatarBadge avatar={mePlayer.avatar} size={32} dead={!mePlayer.alive} mayor={mePlayer.mayorRevealed} />
            <div className="min-w-0">
              <div className="truncate text-xs font-semibold text-white">{mePlayer.name}</div>
              <div className="text-[11px] text-slate-300">
                {mePlayer.alive ? 'Hayattasın' : 'Hayalet İzleyici'}
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setRoleVisible((v) => !v)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/10 px-3 py-1.5 text-xs font-semibold text-slate-100"
          >
            {roleVisible ? (
              <>
                <EyeOff className="h-3.5 w-3.5" />
                {myRole.emoji} {myRole.name}
              </>
            ) : (
              <>
                <Eye className="h-3.5 w-3.5" />
                Rolümü Gör
              </>
            )}
          </button>
        </div>
      )}

      {/* Personal Sessizlik Laneti alert */}
      {snapshot.silencedPlayerId === snapshot.me.playerId &&
        (snapshot.phase === 'morning_report' ||
          snapshot.phase === 'day_discussion' ||
          snapshot.phase === 'day_voting' ||
          snapshot.phase === 'day_defense') && (
          <div className="rounded-2xl border border-fuchsia-400/65 bg-fuchsia-950/75 px-4 py-3 text-center text-xs font-bold text-fuchsia-100 shadow-lg backdrop-blur animate-pulse">
            🤐 <strong>SESSİZLİK LANETİ SENDE!</strong> Bu tur ağzını açmak yasak — sadece el-kol
            hareketiyle derdini anlat!
          </div>
        )}

      {/* Active Surprise Event strip on phone */}
      {snapshot.activeSurpriseEvent &&
        snapshot.phase !== 'lobby' &&
        snapshot.phase !== 'game_over' && (
          <div className="rounded-2xl border border-sky-300/40 bg-sky-950/75 px-3 py-2 text-center text-[11px] font-semibold text-sky-100 backdrop-blur">
            {SURPRISE_EVENTS[snapshot.activeSurpriseEvent].emoji}{' '}
            <strong>{SURPRISE_EVENTS[snapshot.activeSurpriseEvent].name}:</strong>{' '}
            {SURPRISE_EVENTS[snapshot.activeSurpriseEvent].shortDesc}
          </div>
        )}

      {/* PHASE: ROLE REVEAL */}
      {snapshot.phase === 'role_reveal' && myRole && mePlayer && (
        <div className="glass-panel space-y-4 rounded-3xl p-5 text-center animate-pop-in">
          <div>
            <div className="text-xs font-semibold uppercase tracking-widest text-amber-300">
              Gizli Rolün Hazır
            </div>
            <h2 className="mt-1 text-2xl font-extrabold text-white">
              Kimseye Gösterme!
            </h2>
          </div>

          <div className="mx-auto max-w-xs overflow-hidden rounded-3xl border border-white/15 bg-slate-900/50">
            <AvatarPreview3D avatars={[mePlayer.avatar]} height={165} />
          </div>

          <div className="role-card-3d mx-auto w-full max-w-xs">
            <div className={`role-card-inner ${roleVisible ? 'is-flipped' : ''}`}>
              {/* Front (Sealed Mysterious Card) */}
              <button
                type="button"
                onClick={() => {
                  haptics.tap();
                  setRoleVisible(true);
                }}
                className="role-card-face animate-shimmer-card flex min-h-[210px] w-full flex-col items-center justify-center gap-3 rounded-3xl border-2 border-amber-400/55 bg-gradient-to-br from-amber-950/80 via-slate-950/85 to-indigo-950/80 px-6 py-8 text-center text-amber-100 shadow-2xl transition hover:brightness-110 active:scale-[0.98]"
              >
                <span className="text-5xl animate-soft-float">🎁</span>
                <span className="inline-flex items-center gap-2 text-base font-extrabold">
                  <Eye className="h-5 w-5" />
                  Rolünü Görmek İçin Dokun
                </span>
                <span className="text-[11px] text-amber-200/75">
                  Kimse ekrana bakmasın!
                </span>
              </button>

              {/* Back (Revealed Role Card) */}
              <div
                onClick={() => setRoleVisible(false)}
                className="role-card-face role-card-back absolute inset-0 flex min-h-[210px] cursor-pointer flex-col items-center justify-center space-y-2 rounded-3xl border-2 p-4 shadow-2xl"
                style={{
                  borderColor: `${myRole.color}aa`,
                  background: `linear-gradient(155deg, ${myRole.color}44 0%, rgba(15,23,42,0.94) 80%)`,
                }}
              >
                <div className="text-4xl">{myRole.emoji}</div>
                <div className="text-2xl font-extrabold text-white">{myRole.name}</div>
                <span className={`inline-block rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${myRole.badgeClass}`}>
                  Takım: {myRole.teamLabel}
                </span>
                <p className="text-xs leading-relaxed text-slate-100/90">
                  {myRole.shortDesc}
                </p>
                {fellowKatils.length > 0 && (
                  <div className="rounded-xl border border-red-400/35 bg-red-950/60 px-2.5 py-1 text-[11px] text-red-200">
                    🤝 Ortağın: <strong>{fellowKatils.map((k) => k.name).join(', ')}</strong>
                  </div>
                )}
                <span className="inline-flex items-center gap-1 rounded-full bg-white/10 px-2.5 py-0.5 text-[10px] text-slate-200">
                  <EyeOff className="h-3 w-3" />
                  Gizlemek için dokun
                </span>
              </div>
            </div>
          </div>

          {roleVisible && (
            <p className="mx-auto max-w-xs text-xs leading-relaxed text-slate-200/90 animate-card-enter">
              {myRole.detailedRule}
            </p>
          )}

          <button
            type="button"
            onClick={() => onReady(!mePlayer.ready)}
            className={`flex w-full items-center justify-center gap-2 rounded-2xl px-5 py-3.5 text-base font-bold transition active:scale-[0.98] ${
              mePlayer.ready
                ? 'border border-emerald-400/50 bg-emerald-500/25 text-emerald-100'
                : 'bg-gradient-to-r from-emerald-500 to-teal-500 text-white shadow-lg'
            }`}
          >
            <CheckCircle2 className="h-5 w-5" />
            {mePlayer.ready
              ? `Hazırsın (${snapshot.players.filter((p) => p.ready).length}/${snapshot.players.length})`
              : 'Rolümü Gördüm / Hazırım'}
          </button>
        </div>
      )}

      {/* PHASE: NIGHT */}
      {snapshot.phase === 'night' && mePlayer && myRole && (
        <div className="glass-panel space-y-4 rounded-3xl p-4 sm:p-5 animate-pop-in">
          {!mePlayer.alive ? (
            <div className="space-y-3 py-8 text-center">
              <div className="text-5xl animate-soft-float">👻</div>
              <h2 className="text-xl font-bold text-white">Hayalet İzleyici Modu</h2>
              <p className="text-sm text-slate-300">
                Artık oyunda değilsin. Gece aksiyonlarını sessizce bekle!
              </p>
            </div>
          ) : (
            <>
              <div className="text-center">
                <span className="inline-flex items-center gap-1.5 rounded-full border border-indigo-400/40 bg-indigo-500/20 px-3 py-1 text-xs font-semibold text-indigo-100">
                  🌙 Gece Seçimi • {myRole.name}
                </span>
                <h2 className="mt-2 text-lg font-bold text-white">
                  {myRole.nightPrompt ?? 'Bu gece bir oyuncu seç.'}
                </h2>
                {myRole.id === 'doktor' ? (
                  <p className="mt-1 text-xs text-indigo-200/80">
                    Üst üste aynı kişiyi koruyamazsın.{' '}
                    {snapshot.me.doctorSelfProtectUsed
                      ? 'Kendini koruma hakkını kullandın.'
                      : 'Kendini 1 kez koruyabilirsin.'}
                  </p>
                ) : myRole.id === 'koylu' || myRole.id === 'baskan' ? (
                  <p className="mt-1 text-xs text-indigo-200/80">
                    Gizli tahminin oyun sonunda Altıncı His ödülüne ve Köy Gazetesine yansır.
                  </p>
                ) : myRole.id === 'soytari' ? (
                  <p className="mt-1 text-xs text-indigo-200/80">
                    Gizli öngörün oyun sonunda Altıncı His ödülüne ve Köy Gazetesine yansır.
                  </p>
                ) : null}
              </div>

              {fellowKatils.length > 0 && (
                <div className="rounded-2xl border border-indigo-400/30 bg-slate-900/75 p-3 text-xs text-indigo-100">
                  <div className="font-semibold">🤝 Katil Koordinasyonu</div>
                  {fellowKatils.map((fk) => {
                    const pickId = snapshot.me.fellowKatilSelections[fk.id];
                    const pickName = snapshot.players.find((p) => p.id === pickId)?.name;
                    return (
                      <div key={fk.id} className="mt-1 text-indigo-200">
                        {fk.name}:{' '}
                        <strong>{pickName ? `🎯 ${pickName}` : 'Henüz seçmedi'}</strong>
                      </div>
                    );
                  })}
                </div>
              )}

              <div className="grid grid-cols-2 gap-2">
                {snapshot.players.map((p) => {
                  const disabledReason = getNightDisabledReason(p);
                  const isSelected = selectedNightTarget === p.id;
                  const fellowTargeting = Object.values(snapshot.me.fellowKatilSelections).includes(
                    p.id,
                  );

                  return (
                    <button
                      key={p.id}
                      type="button"
                      disabled={Boolean(disabledReason)}
                      onClick={() => {
                        setSelectedNightTarget(p.id);
                        if (myRole.id === 'katil') {
                          onNightAction(p.id, false);
                        }
                      }}
                      className={`relative flex items-center gap-2.5 rounded-2xl border p-2.5 text-left transition ${
                        disabledReason
                          ? 'cursor-not-allowed border-white/5 bg-slate-900/40 opacity-45'
                          : isSelected
                            ? 'border-amber-400 bg-amber-400/20 ring-2 ring-amber-400/40'
                            : 'border-white/12 bg-white/5 hover:bg-white/10 active:scale-[0.98]'
                      }`}
                    >
                      <AvatarBadge avatar={p.avatar} size={40} dead={!p.alive} mayor={p.mayorRevealed} />
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-sm font-semibold text-white">
                          {p.name}
                          {p.id === snapshot.me.playerId && (
                            <span className="ml-1 text-[10px] text-amber-300">(Sen)</span>
                          )}
                        </div>
                        {disabledReason ? (
                          <div className="text-[10px] text-slate-400">{disabledReason}</div>
                        ) : fellowTargeting ? (
                          <div className="text-[10px] font-semibold text-indigo-200">
                            🎯 Ortağın seçti
                          </div>
                        ) : p.mayorRevealed ? (
                          <div className="text-[10px] text-amber-300">👑 Başkan</div>
                        ) : (
                          <div className="text-[10px] text-slate-300">Seçilebilir</div>
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>

              <button
                type="button"
                disabled={!selectedNightTarget}
                onClick={() => onNightAction(selectedNightTarget, true)}
                className={`flex w-full items-center justify-center gap-2 rounded-2xl px-5 py-3.5 text-base font-bold transition active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-45 ${
                  snapshot.me.nightActionLocked && snapshot.me.nightTargetId === selectedNightTarget
                    ? 'border border-emerald-400/50 bg-emerald-500/25 text-emerald-100'
                    : 'bg-gradient-to-r from-indigo-500 to-purple-500 text-white shadow-lg'
                }`}
              >
                <CheckCircle2 className="h-5 w-5" />
                {snapshot.me.nightActionLocked && snapshot.me.nightTargetId === selectedNightTarget
                  ? 'Seçim Onaylandı — Diğerleri Bekleniyor'
                  : 'Seçimi Onayla'}
              </button>
            </>
          )}
        </div>
      )}

      {/* PHASE: MORNING REPORT */}
      {snapshot.phase === 'morning_report' && snapshot.morningReport && (
        <div className="space-y-3 animate-pop-in">
          {snapshot.me.blockedLastNight && (
            <div className="flex items-center gap-3 rounded-3xl border border-pink-400/60 bg-pink-600/30 p-4 text-pink-50 shadow-lg backdrop-blur">
              <span className="text-3xl">💋</span>
              <div>
                <div className="text-sm font-bold">Özel Bildirim (Sadece Sen Görüyorsun)</div>
                <div className="text-xs text-pink-100">
                  Bu gece <strong>Eskort tarafından engellendin!</strong> Gece aksiyonun gerçekleşmedi.
                </div>
              </div>
            </div>
          )}

          <div className="glass-panel space-y-3 rounded-3xl p-6 text-center">
            <div className="text-xs font-semibold uppercase tracking-widest text-amber-200">
              {snapshot.morningReport.round}. Gün Doğdu
            </div>

            {snapshot.morningReport.killedPlayerName ? (
              <>
                <div className="text-5xl">💀</div>
                <h2 className="text-2xl font-extrabold text-red-200">
                  {snapshot.morningReport.killedPlayerName} Öldürüldü!
                </h2>
                {snapshot.morningReport.roleHiddenByFog ? (
                  <div className="inline-flex items-center gap-2 rounded-full border border-slate-300/35 bg-slate-800/70 px-4 py-1.5 text-sm font-bold text-slate-100">
                    <span>🌫️</span>
                    <span>Rolü: Sis Yüzünden Belirsiz</span>
                  </div>
                ) : snapshot.morningReport.killedPlayerRole ? (
                  <div className="inline-flex items-center gap-2 rounded-full border border-white/20 bg-white/10 px-4 py-1.5 text-sm font-bold text-white">
                    <span>{ROLES[snapshot.morningReport.killedPlayerRole].emoji}</span>
                    <span>Rolü: {ROLES[snapshot.morningReport.killedPlayerRole].name}</span>
                  </div>
                ) : null}
                {snapshot.morningReport.killedPlayerLastWill && (
                  <div className="rounded-2xl border border-amber-300/45 bg-amber-100/10 p-3 text-left text-xs text-amber-50">
                    <div className="mb-0.5 text-[10px] font-bold uppercase text-amber-300">
                      📜 Son Sözü
                    </div>
                    <p className="italic">&ldquo;{snapshot.morningReport.killedPlayerLastWill}&rdquo;</p>
                  </div>
                )}
                {snapshot.morningReport.eliminationDare && (
                  <div className="rounded-2xl border border-pink-400/45 bg-pink-500/15 p-3 text-left text-xs text-white">
                    <div className="mb-0.5 text-[10px] font-bold uppercase text-pink-200">
                      🥂 Yılbaşı Veda Görevi
                    </div>
                    <p className="font-semibold">{snapshot.morningReport.eliminationDare}</p>
                  </div>
                )}
              </>
            ) : snapshot.morningReport.savedByDoctor ? (
              <>
                <HeartPulse className="mx-auto h-14 w-14 text-emerald-300" />
                <h2 className="text-2xl font-extrabold text-emerald-200">
                  Mucize! Kimse Ölmedi!
                </h2>
                <p className="text-sm text-slate-200">
                  Gece bir saldırı oldu ama <strong>Doktor</strong> zamanında yetişip kurtardı!
                </p>
              </>
            ) : (
              <>
                <Sparkles className="mx-auto h-14 w-14 text-amber-200" />
                <h2 className="text-2xl font-extrabold text-white">Sakin Bir Gece</h2>
                <p className="text-sm text-slate-200">
                  Bu gece köyde kimse ölmedi. Tartışmaya hazır olun!
                </p>
              </>
            )}
          </div>
        </div>
      )}

      {/* PHASE: DAY DISCUSSION */}
      {snapshot.phase === 'day_discussion' && mePlayer && (
        <div className="space-y-3 animate-pop-in">
          {snapshot.me.blockedLastNight && (
            <div className="flex items-center gap-2.5 rounded-2xl border border-pink-400/50 bg-pink-600/25 px-4 py-2.5 text-xs text-pink-100">
              <span className="text-lg">💋</span>
              <span>Hatırlatma: Bu gece Eskort tarafından engellendin!</span>
            </div>
          )}

          {canRevealMayor && (
            <div className="glass-panel rounded-3xl border border-amber-400/45 bg-amber-500/15 p-4 text-center">
              {!confirmMayor ? (
                <button
                  type="button"
                  onClick={() => setConfirmMayor(true)}
                  className="inline-flex w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-amber-400 to-orange-500 px-4 py-3 text-sm font-extrabold text-slate-950 shadow-lg hover:brightness-110 active:scale-[0.98]"
                >
                  <Crown className="h-5 w-5" />
                  Başkanlığını İlan Et (Oyun 2 Sayılır)
                </button>
              ) : (
                <div className="space-y-2">
                  <div className="text-xs font-semibold text-amber-100">
                    Emin misin? Herkes Başkan olduğunu görecek ve oyların 2 sayılacak!
                  </div>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        onMayorReveal();
                        setConfirmMayor(false);
                      }}
                      className="flex-1 rounded-xl bg-amber-400 py-2 text-xs font-bold text-slate-950"
                    >
                      Evet, İlan Et!
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmMayor(false)}
                      className="flex-1 rounded-xl bg-white/10 py-2 text-xs font-semibold text-white"
                    >
                      Vazgeç
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* AI Köy Kahini hint on phones */}
          {snapshot.oracleComment && (
            <div className="animate-shimmer-card animate-card-enter rounded-2xl border border-violet-400/45 bg-violet-950/65 px-4 py-3 text-sm leading-relaxed text-violet-100 shadow-lg backdrop-blur">
              <div className="mb-1 text-xs font-extrabold uppercase tracking-wider text-violet-300">
                🔮 AI Köy Kahini
              </div>
              &ldquo;{snapshot.oracleComment.text}&rdquo;
            </div>
          )}

          <div className="glass-panel space-y-3 rounded-3xl p-4">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold text-white">🗣️ Tartışma Zamanı</h2>
              <span className="text-xs text-slate-300">
                Hazır: {alivePlayers.filter((p) => p.ready).length}/{alivePlayers.length}
              </span>
            </div>
            <p className="text-xs text-slate-300">
              Şüphelendiğin oyuncuya dokunarak büyük 3D ekrana{' '}
              <strong className="text-red-300">🎯 kırmızı spot ışığı</strong> yolla!
            </p>

            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              {snapshot.players.map((p) => {
                const isAccusedByMe = snapshot.me.myAccuseTargetId === p.id;
                const accuseCount = snapshot.accusations[p.id] ?? 0;
                const canAccuse = mePlayer.alive && p.alive && p.id !== mePlayer.id;
                const isSilenced = snapshot.silencedPlayerId === p.id && p.alive;
                return (
                  <button
                    key={p.id}
                    type="button"
                    disabled={!canAccuse}
                    onClick={() => {
                      haptics.tap();
                      onAccuse(isAccusedByMe ? null : p.id);
                    }}
                    className={`relative flex items-center gap-2 rounded-2xl border p-2.5 text-left transition ${
                      !p.alive
                        ? 'cursor-default border-white/5 bg-slate-900/45 opacity-60'
                        : isAccusedByMe
                          ? 'border-red-400 bg-red-500/25 ring-2 ring-red-400/50'
                          : p.mayorRevealed
                            ? 'border-amber-400/50 bg-amber-500/15'
                            : p.ready
                              ? 'border-emerald-400/40 bg-emerald-500/10'
                              : 'border-white/10 bg-white/5 hover:bg-white/10'
                    }`}
                  >
                    {accuseCount > 0 && p.alive && (
                      <span className="absolute -right-1 -top-1 rounded-full bg-red-500 px-1.5 py-0.5 text-[9px] font-black text-white shadow">
                        🎯{accuseCount}
                      </span>
                    )}
                    <AvatarBadge avatar={p.avatar} size={38} dead={!p.alive} mayor={p.mayorRevealed} />
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-xs font-semibold text-white">
                        {isSilenced && '🤐 '}
                        {p.name}
                      </div>
                      {isAccusedByMe ? (
                        <div className="text-[10px] font-bold text-red-200">🎯 Suçluyorsun</div>
                      ) : p.revealedRole ? (
                        <div className="truncate text-[10px] text-amber-200">
                          {ROLES[p.revealedRole].emoji} {ROLES[p.revealedRole].name}
                        </div>
                      ) : p.alive && p.ready ? (
                        <div className="text-[10px] text-emerald-300">✓ Hazır</div>
                      ) : (
                        <div className="text-[10px] text-slate-400">
                          {p.alive ? 'Tartışıyor' : 'Öldü'}
                        </div>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>

            {mePlayer.alive && (
              <button
                type="button"
                onClick={() => onReady(!mePlayer.ready)}
                className={`flex w-full items-center justify-center gap-2 rounded-2xl px-5 py-3.5 text-sm font-bold transition active:scale-[0.98] ${
                  mePlayer.ready
                    ? 'border border-emerald-400/50 bg-emerald-500/25 text-emerald-100'
                    : 'bg-gradient-to-r from-sky-500 to-indigo-500 text-white shadow-lg'
                }`}
              >
                <CheckCircle2 className="h-5 w-5" />
                {mePlayer.ready ? 'Hazırsın (İptal Etmek İçin Dokun)' : 'Oylamaya Hazırım'}
              </button>
            )}
          </div>
        </div>
      )}

      {/* PHASE: DAY VOTING */}
      {snapshot.phase === 'day_voting' && mePlayer && (
        <div className="space-y-3 animate-pop-in">
          {canRevealMayor && (
            <button
              type="button"
              onClick={onMayorReveal}
              className="flex w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-amber-400 to-orange-500 px-4 py-3 text-sm font-extrabold text-slate-950 shadow-lg active:scale-[0.98]"
            >
              <Crown className="h-5 w-5" />
              Başkanlığını İlan Et (Oyun Anında 2 Sayılır!)
            </button>
          )}

          {/* AI Köy Kahini hint on phones */}
          {snapshot.oracleComment && (
            <div className="animate-shimmer-card animate-card-enter rounded-2xl border border-violet-400/45 bg-violet-950/65 px-4 py-3 text-sm leading-relaxed text-violet-100 shadow-lg backdrop-blur">
              <div className="mb-1 text-xs font-extrabold uppercase tracking-wider text-violet-300">
                🔮 AI Köy Kahini
              </div>
              &ldquo;{snapshot.oracleComment.text}&rdquo;
            </div>
          )}

          <div className="glass-panel space-y-3 rounded-3xl p-4">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold text-white">⚖️ Kimi Asalım?</h2>
              <span className="text-xs text-slate-300">
                Oy: {alivePlayers.filter((p) => p.hasVoted).length}/{alivePlayers.length}
              </span>
            </div>
            <p className="text-xs text-slate-300">
              Eşitlik çıkarsa kimse asılmaz.{' '}
              {mePlayer.mayorRevealed && (
                <strong className="text-amber-300">Başkan olduğun için oyun 2 sayılır!</strong>
              )}
            </p>

            <div className="grid grid-cols-2 gap-2">
              {alivePlayers.map((p) => {
                const voteCount = liveVoteTallies[p.id] ?? 0;
                const isMyVote = (snapshot.me.myVoteTarget ?? mePlayer.voteTarget) === p.id;
                return (
                  <button
                    key={p.id}
                    type="button"
                    disabled={!mePlayer.alive}
                    onClick={() => {
                      haptics.vote();
                      onVote(p.id);
                    }}
                    className={`relative flex items-center gap-2.5 rounded-2xl border p-2.5 text-left transition ${
                      isMyVote
                        ? 'border-red-400 bg-red-500/25 ring-2 ring-red-400/50'
                        : 'border-white/12 bg-white/5 hover:bg-white/10 active:scale-[0.98]'
                    } ${!mePlayer.alive ? 'cursor-not-allowed opacity-70' : ''}`}
                  >
                    <AvatarBadge avatar={p.avatar} size={40} mayor={p.mayorRevealed} />
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-sm font-semibold text-white">{p.name}</div>
                      <div className="text-[10px] text-slate-300">
                        {p.mayorRevealed ? '👑 Başkan (2 Oy)' : p.hasVoted ? '✓ Oy kullandı' : 'Bekliyor'}
                      </div>
                    </div>
                    {snapshot.hiddenLiveVotes ? (
                      <span className="flex h-6 min-w-6 items-center justify-center rounded-full bg-sky-500/30 px-1.5 text-[10px] font-bold text-sky-100">
                        ❄️?
                      </span>
                    ) : voteCount > 0 ? (
                      <span className="flex h-6 min-w-6 items-center justify-center rounded-full bg-red-500 px-1.5 text-xs font-extrabold text-white shadow">
                        {voteCount}
                      </span>
                    ) : null}
                  </button>
                );
              })}
            </div>

            {mePlayer.alive && (
              <button
                type="button"
                onClick={() => {
                  haptics.vote();
                  onVote('skip');
                }}
                className={`flex w-full items-center justify-between rounded-2xl border px-4 py-3 text-sm font-semibold transition ${
                  (snapshot.me.myVoteTarget ?? mePlayer.voteTarget) === 'skip'
                    ? 'border-sky-400 bg-sky-500/25 text-sky-100'
                    : 'border-white/15 bg-white/5 text-slate-200 hover:bg-white/10'
                }`}
              >
                <span>⏭️ Pas (Kimseyi Asma)</span>
                {snapshot.hiddenLiveVotes ? (
                  <span className="rounded-full bg-sky-500/30 px-2 py-0.5 text-[10px] font-bold text-sky-100">
                    ❄️?
                  </span>
                ) : (liveVoteTallies.skip ?? 0) > 0 ? (
                  <span className="rounded-full bg-sky-500 px-2 py-0.5 text-xs font-bold text-white">
                    {liveVoteTallies.skip}
                  </span>
                ) : null}
              </button>
            )}
          </div>
        </div>
      )}

      {/* PHASE: DAY DEFENSE (Sanık Kürsüsü) */}
      {snapshot.phase === 'day_defense' && snapshot.defenseState && mePlayer && (
        <div className="glass-panel space-y-4 rounded-3xl border-amber-300/50 p-5 text-center animate-pop-in">
          <div className="inline-flex items-center gap-1.5 rounded-full border border-amber-400/40 bg-amber-400/15 px-3 py-1 text-xs font-bold text-amber-200">
            ⚖️ Sanık Kürsüsü
          </div>

          {mePlayer.id === snapshot.defenseState.accusedPlayerId ? (
            <div className="space-y-3 py-4">
              <div className="text-5xl animate-soft-float">⚖️</div>
              <h2 className="text-2xl font-black text-amber-100">
                SANIK KÜRSÜSÜNDESİN!
              </h2>
              <p className="text-sm leading-relaxed text-slate-200">
                15 saniye içinde kendini savun ve herkesi <strong>&ldquo;Affet&rdquo;</strong>{' '}
                demeye ikna et!
              </p>
            </div>
          ) : !mePlayer.alive ? (
            <div className="py-6 text-sm text-slate-300">
              👻 <strong>{snapshot.defenseState.accusedPlayerName}</strong> savunma yapıyor...
            </div>
          ) : (
            <div className="space-y-4">
              <h2 className="text-xl font-extrabold text-white">
                {snapshot.defenseState.accusedPlayerName} asılsın mı?
              </h2>
              <p className="text-xs text-slate-300">
                Savunmasını dinle ve son kararını ver!{' '}
                {mePlayer.mayorRevealed && (
                  <strong className="text-amber-300">Başkan olduğun için kararın 2 sayılır!</strong>
                )}
              </p>
              <div className="grid grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={() => {
                    haptics.vote();
                    onDefenseVerdict('pardon');
                  }}
                  className={`flex flex-col items-center gap-1 rounded-2xl border px-4 py-5 font-extrabold transition active:scale-95 ${
                    snapshot.me.myDefenseVerdict === 'pardon'
                      ? 'border-emerald-300 bg-emerald-500/40 text-white ring-2 ring-emerald-300'
                      : 'border-emerald-400/40 bg-emerald-500/15 text-emerald-100 hover:bg-emerald-500/25'
                  }`}
                >
                  <span className="text-3xl">👍</span>
                  <span>AFFET</span>
                  <span className="text-xs opacity-85">{snapshot.defenseState.pardonCount} oy</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    haptics.vote();
                    onDefenseVerdict('guilty');
                  }}
                  className={`flex flex-col items-center gap-1 rounded-2xl border px-4 py-5 font-extrabold transition active:scale-95 ${
                    snapshot.me.myDefenseVerdict === 'guilty'
                      ? 'border-red-300 bg-red-500/45 text-white ring-2 ring-red-300'
                      : 'border-red-400/40 bg-red-500/15 text-red-100 hover:bg-red-500/25'
                  }`}
                >
                  <span className="text-3xl">👎</span>
                  <span>AS</span>
                  <span className="text-xs opacity-85">{snapshot.defenseState.guiltyCount} oy</span>
                </button>
              </div>
              <div className="text-[11px] text-slate-400">
                Karar veren: {snapshot.defenseState.verdictsCast}/{snapshot.defenseState.eligibleVoters}
              </div>
            </div>
          )}
        </div>
      )}

      {/* PHASE: VOTE RESULT */}
      {snapshot.phase === 'vote_result' && snapshot.voteResult && (
        <div className="glass-panel space-y-4 rounded-3xl p-5 text-center animate-pop-in">
          <div className="text-xs font-semibold uppercase tracking-widest text-amber-200">
            {snapshot.voteResult.round}. Gün Oylama Sonucu
          </div>

          {snapshot.voteResult.pardoned ? (
            <>
              <div className="text-5xl">🎉🛡️</div>
              <h2 className="text-2xl font-extrabold text-emerald-200">
                {snapshot.voteResult.pardonedPlayerName} Affedildi!
              </h2>
              <p className="text-sm text-slate-200">Savunmasıyla kendini kurtardı!</p>
            </>
          ) : snapshot.voteResult.eliminatedPlayerName ? (
            <>
              <div className="text-5xl">⚖️</div>
              <h2 className="text-2xl font-extrabold text-red-200">
                {snapshot.voteResult.eliminatedPlayerName} Asıldı!
              </h2>
              {snapshot.voteResult.eliminatedPlayerRole && (
                <div className="inline-flex items-center gap-2 rounded-full border border-white/20 bg-white/10 px-4 py-1.5 text-sm font-bold text-white">
                  <span>{ROLES[snapshot.voteResult.eliminatedPlayerRole].emoji}</span>
                  <span>Rolü: {ROLES[snapshot.voteResult.eliminatedPlayerRole].name}</span>
                </div>
              )}
              {snapshot.voteResult.eliminatedPlayerLastWill && (
                <div className="rounded-2xl border border-amber-300/45 bg-amber-100/10 p-3 text-left text-xs text-amber-50">
                  <div className="mb-0.5 text-[10px] font-bold uppercase text-amber-300">
                    📜 Son Sözü
                  </div>
                  <p className="italic">&ldquo;{snapshot.voteResult.eliminatedPlayerLastWill}&rdquo;</p>
                </div>
              )}
              {snapshot.voteResult.eliminationDare && (
                <div className="rounded-2xl border border-pink-400/45 bg-pink-500/15 p-3 text-left text-xs text-white">
                  <div className="mb-0.5 text-[10px] font-bold uppercase text-pink-200">
                    🥂 Yılbaşı Veda Görevi
                  </div>
                  <p className="font-semibold">{snapshot.voteResult.eliminationDare}</p>
                </div>
              )}
            </>
          ) : snapshot.voteResult.isTie ? (
            <>
              <ShieldAlert className="mx-auto h-12 w-12 text-amber-300" />
              <h2 className="text-2xl font-extrabold text-amber-100">Oylar Eşit Çıktı!</h2>
              <p className="text-sm text-slate-200">Kimse asılmadı. Gece çökmek üzere...</p>
            </>
          ) : (
            <>
              <div className="text-5xl">🕊️</div>
              <h2 className="text-2xl font-extrabold text-sky-100">Kimse Asılmadı</h2>
              <p className="text-sm text-slate-200">Köy oylamayı pas geçti. Gece başlıyor...</p>
            </>
          )}

          {snapshot.voteResult.voteDetails.length > 0 && (
            <div className="space-y-1.5 rounded-2xl border border-white/10 bg-slate-950/45 p-3 text-left text-xs">
              <div className="font-semibold text-slate-300">Oy Dökümü</div>
              {snapshot.voteResult.voteDetails.map((vd) => {
                const targetName =
                  vd.targetId === 'skip'
                    ? 'Pas'
                    : snapshot.players.find((p) => p.id === vd.targetId)?.name ?? '?';
                return (
                  <div key={vd.voterId} className="flex items-center justify-between text-slate-200">
                    <span>
                      {vd.voterName}{' '}
                      {vd.weight === 2 && (
                        <span className="rounded bg-amber-400/25 px-1 text-[10px] font-bold text-amber-200">
                          2x
                        </span>
                      )}
                    </span>
                    <span className="font-semibold text-amber-200">→ {targetName}</span>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* PHASE: GAME OVER */}
      {snapshot.phase === 'game_over' && (
        <div className="space-y-4 animate-pop-in">
          <div className="glass-panel space-y-3 rounded-3xl p-5 text-center">
            <div className="text-xs font-semibold uppercase tracking-widest text-amber-300">
              Mutlu Yıllar 🎆
            </div>
            <h2 className="text-3xl font-extrabold text-white">
              {snapshot.winner === 'soytari'
                ? '🃏 Soytarı Kazandı!'
                : snapshot.winner === 'katiller'
                  ? '🗡️ Katiller Kazandı!'
                  : '🎉 Köylüler Kazandı!'}
            </h2>
            {snapshot.winReason && (
              <p className="text-sm text-amber-100/95">{snapshot.winReason}</p>
            )}

            {winners.length > 0 && (
              <div className="mx-auto max-w-md overflow-hidden rounded-3xl border border-amber-400/30 bg-slate-950/40">
                <AvatarPreview3D
                  avatars={winners.slice(0, 5).map((w) => w.avatar)}
                  height={190}
                  celebrate
                />
              </div>
            )}

            {snapshot.isHostController && (
              <button
                type="button"
                onClick={onResetLobby}
                className="flex w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-emerald-500 to-teal-500 px-5 py-3.5 text-base font-bold text-white shadow-lg hover:brightness-110 active:scale-[0.98]"
              >
                <RotateCcw className="h-5 w-5" />
                Yeni Oyun (Aynı Lobi)
              </button>
            )}
          </div>

          {/* 1 Ocak 2027 Köy Gazetesi on phones (screenshot & share!) */}
          <VillageNewspaperCard
            newspaper={snapshot.newspaper}
            loading={snapshot.newspaperLoading}
            players={snapshot.players}
          />

          {/* End-of-Game Awards on phone */}
          {snapshot.awards.length > 0 && (
            <div className="glass-panel rounded-3xl p-4">
              <h3 className="mb-2.5 text-sm font-bold text-amber-200">🏆 Yılbaşı Parti Ödülleri</h3>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {snapshot.awards.map((award) => (
                  <div
                    key={award.id}
                    className="flex items-start gap-2.5 rounded-2xl border border-amber-300/30 bg-amber-500/10 p-3"
                  >
                    <span className="text-xl">{award.emoji}</span>
                    <div className="min-w-0">
                      <div className="text-[11px] font-extrabold uppercase text-amber-200">
                        {award.title}
                      </div>
                      <div className="truncate text-sm font-bold text-white">{award.winnerName}</div>
                      <div className="text-[10px] text-slate-300">{award.detail}</div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* All revealed roles */}
          <div className="glass-panel rounded-3xl p-4">
            <h3 className="mb-3 text-sm font-bold text-white">Tüm Oyuncuların Rolleri</h3>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {snapshot.players.map((p) => {
                const role = p.revealedRole ? ROLES[p.revealedRole] : null;
                return (
                  <div
                    key={p.id}
                    className="flex items-center justify-between gap-2 rounded-2xl border border-white/10 bg-white/5 p-2.5"
                  >
                    <div className="flex min-w-0 items-center gap-2.5">
                      <AvatarBadge avatar={p.avatar} size={38} dead={!p.alive} mayor={p.mayorRevealed} />
                      <div className="min-w-0">
                        <div className="truncate text-sm font-semibold text-white">{p.name}</div>
                        <div className="text-[10px] text-slate-400">
                          {p.alive ? 'Hayatta kaldı' : 'Elendi'}
                        </div>
                      </div>
                    </div>
                    {role && (
                      <span
                        className={`shrink-0 rounded-full border px-2.5 py-1 text-xs font-semibold ${role.badgeClass}`}
                      >
                        {role.emoji} {role.name}
                      </span>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {/* History log */}
          {snapshot.history.length > 0 && (
            <div className="glass-panel rounded-3xl p-4">
              <h3 className="mb-2.5 text-sm font-bold text-white">Oyun Özeti</h3>
              <div className="max-h-60 space-y-1.5 overflow-y-auto pr-1 text-xs text-slate-200">
                {snapshot.history.map((h) => (
                  <div key={h.id} className="rounded-xl bg-white/5 px-3 py-2">
                    {h.text}
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
      {/* Ghost Mode Controls (Dead Players) */}
      {mePlayer &&
        !mePlayer.alive &&
        (snapshot.phase === 'night' ||
          snapshot.phase === 'day_discussion' ||
          snapshot.phase === 'day_voting') && (
          <div className="glass-panel space-y-3 rounded-3xl border-purple-400/35 bg-purple-950/35 p-4">
            <div className="flex items-center justify-between">
              <div className="inline-flex items-center gap-1.5 text-sm font-bold text-purple-200">
                <Ghost className="h-4 w-4" />
                Hayalet Modu
              </div>
              <button
                type="button"
                disabled={booCooldownLeft > 0}
                onClick={() => {
                  haptics.boo();
                  onGhostBoo();
                }}
                className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-cyan-500 to-purple-500 px-3 py-1.5 text-xs font-extrabold text-white shadow disabled:opacity-45"
              >
                👻 {booCooldownLeft > 0 ? `Bööö (${booCooldownLeft}sn)` : 'Bööö! (3D)'}
              </button>
            </div>

            <div className="space-y-1.5">
              <div className="text-[11px] font-semibold text-purple-100/90">
                🕵️ Kim Katil? Tahmin et (bilene oyun sonu Medyum ödülü!)
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                {alivePlayers.map((p) => {
                  const picked = snapshot.me.ghostGuessId === p.id;
                  return (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => {
                        haptics.tap();
                        onGhostGuess(p.id);
                      }}
                      className={`flex items-center gap-2 rounded-xl border px-2.5 py-2 text-left text-xs transition ${
                        picked
                          ? 'border-purple-300 bg-purple-500/35 font-bold text-white'
                          : 'border-white/10 bg-white/5 text-slate-200 hover:bg-white/10'
                      }`}
                    >
                      <AvatarBadge avatar={p.avatar} size={26} mayor={p.mayorRevealed} />
                      <span className="truncate">{p.name}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        )}

      {/* Anonymous Whisper / Gossip Box (Day Discussion & Voting, Living & Dead) */}
      {mePlayer &&
        (snapshot.phase === 'day_discussion' || snapshot.phase === 'day_voting') && (
          <div className="glass-card space-y-2 rounded-2xl p-3">
            <div className="flex items-center justify-between text-xs font-semibold">
              <span className="inline-flex items-center gap-1.5 text-slate-100">
                <MessageSquarePlus className="h-3.5 w-3.5 text-pink-300" />
                {mePlayer.alive ? 'Anonim Köy Dedikodusu' : '👻 Hayaletten Fısıltı'}
              </span>
              <span className="text-[10px] text-slate-400">
                Kalan: {snapshot.me.whispersLeftThisRound}/2
              </span>
            </div>
            <div className="flex gap-2">
              <input
                type="text"
                value={whisperDraft}
                maxLength={MAX_WHISPER_LENGTH}
                disabled={snapshot.me.whispersLeftThisRound <= 0}
                onChange={(e) => setWhisperDraft(e.target.value)}
                placeholder={
                  snapshot.me.whispersLeftThisRound <= 0
                    ? 'Bu tur hakkını kullandın'
                    : 'Büyük ekrana anonim mesaj yaz...'
                }
                className="min-w-0 flex-1 rounded-xl border border-white/15 bg-slate-950/60 px-3 py-2 text-xs text-white placeholder-slate-400 outline-none focus:border-pink-400 disabled:opacity-50"
              />
              <button
                type="button"
                disabled={snapshot.me.whispersLeftThisRound <= 0 || whisperDraft.trim().length < 2}
                onClick={() => {
                  haptics.tap();
                  onSendWhisper(whisperDraft.trim());
                  setWhisperDraft('');
                }}
                className="inline-flex shrink-0 items-center justify-center rounded-xl bg-pink-500/80 px-3 py-2 text-white hover:bg-pink-500 disabled:opacity-40"
                aria-label="Gönder"
              >
                <Send className="h-4 w-4" />
              </button>
            </div>
          </div>
        )}

      {/* Last Will Editor (Living Players) */}
      {mePlayer &&
        mePlayer.alive &&
        snapshot.phase !== 'lobby' &&
        snapshot.phase !== 'game_over' && (
          <div className="glass-card rounded-2xl p-3">
            <button
              type="button"
              onClick={() => setShowWillEditor((v) => !v)}
              className="flex w-full items-center justify-between text-xs font-semibold text-amber-200"
            >
              <span className="inline-flex items-center gap-1.5">
                <ScrollText className="h-3.5 w-3.5" />
                Son Söz / Vasiyet Notum
                {snapshot.me.lastWill && (
                  <span className="rounded bg-emerald-500/25 px-1.5 py-0.5 text-[9px] text-emerald-200">
                    Kayıtlı
                  </span>
                )}
              </span>
              <span className="text-[10px] text-slate-300">
                {showWillEditor ? 'Gizle' : 'Düzenle'}
              </span>
            </button>
            {showWillEditor && (
              <div className="mt-2.5 space-y-2">
                <textarea
                  rows={2}
                  maxLength={MAX_LAST_WILL_LENGTH}
                  value={willDraft}
                  onChange={(e) => setWillDraft(e.target.value)}
                  placeholder="Ölürsen büyük ekranda sesli okunacak son sözün..."
                  className="w-full resize-none rounded-xl border border-white/15 bg-slate-950/60 p-2.5 text-xs text-white placeholder-slate-400 outline-none focus:border-amber-400"
                />
                <div className="flex items-center justify-between">
                  <span className="text-[10px] text-slate-400">
                    {willDraft.length}/{MAX_LAST_WILL_LENGTH}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      haptics.tap();
                      onSaveLastWill(willDraft);
                      setShowWillEditor(false);
                    }}
                    className="rounded-xl bg-amber-400 px-3 py-1.5 text-xs font-bold text-slate-950"
                  >
                    Vasiyeti Kaydet
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
    </div>
  );
}
