import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Check,
  EyeOff,
  FastForward,
  Maximize2,
  Minimize2,
  Music,
  Pause,
  Play,
  PlusSquare,
  QrCode,
  RotateCcw,
  Settings,
  Shuffle,
  SlidersHorizontal,
  Trophy,
  Undo2,
  Volume2,
  VolumeX,
  WifiOff,
  X,
} from 'lucide-react';
import { AvatarBadge } from '@fun-time/game-hirsizvar/client';
import { PAWN_META, SABOTAGE_META, SPECIAL_TILE_META } from '../../shared/boardLayout';
import type { LiveReactionPayload, PawnType, TeamId } from '../../shared/types';
import { CountdownRing } from '../components/CountdownRing';
import { CustomCardsModal } from '../components/CustomCardsModal';
import { NewYearCountdown } from '../components/NewYearCountdown';
import { TurnSummaryModal } from '../components/TurnSummaryModal';
import { WinterBoardCanvas } from '../components/WinterBoardCanvas';
import { useGameSocket } from '../hooks/useGameSocket';
import { soundEngine } from '../utils/soundEngine';

const PAWN_OPTIONS: PawnType[] = ['snowman', 'reindeer', 'sleigh', 'gingerbread'];

export interface HostDisplayPageProps {
  hubRoomCode?: string;
  hubHostPin?: string;
  embeddedInHub?: boolean;
  onReturnToHub?: () => void;
}

export function HostDisplayPage({ hubRoomCode, hubHostPin, embeddedInHub = false }: HostDisplayPageProps = {}) {
  const {
    connected,
    state,
    serverInfo,
    refreshServerInfo,
    errorToast,
    lastReaction,
    remainingMs,
    countdownSec,
    actions,
  } = useGameSocket('display', { roomCode: hubRoomCode, pin: hubHostPin });

  const [barVisible, setBarVisible] = useState(true);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [cardsOpen, setCardsOpen] = useState(false);
  const [qrOpen, setQrOpen] = useState(false);
  const [resetOpen, setResetOpen] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [sfxOn, setSfxOn] = useState(() => soundEngine.isSfxEnabled());
  const [musicOn, setMusicOn] = useState(() => soundEngine.isMusicEnabled());
  const [hubDockSlot, setHubDockSlot] = useState<HTMLElement | null>(null);

  useEffect(() => {
    if (!embeddedInHub) {
      setHubDockSlot(null);
      return;
    }
    setHubDockSlot(document.getElementById('ft-hub-dock-slot'));
  }, [embeddedInHub]);
  const [toastEvent, setToastEvent] = useState<{ id: string; label: string; sublabel?: string; color: string } | null>(null);
  const [floatingReactions, setFloatingReactions] = useState<Array<LiveReactionPayload & { side: 'left' | 'right'; offsetPct: number }>>([]);

  const lastSoundEventRef = useRef<string | null>(null);
  const lastReactionRef = useRef<string | null>(null);
  const lastSecondRef = useRef<number | null>(null);
  const lastCountdownRef = useRef<number | null>(null);
  const prevPhaseRef = useRef<string | null>(null);

  // Unlock Web Audio on first click/key anywhere
  useEffect(() => {
    const unlock = () => soundEngine.unlock();
    window.addEventListener('pointerdown', unlock, { once: true });
    window.addEventListener('keydown', unlock, { once: true });
    return () => {
      window.removeEventListener('pointerdown', unlock);
      window.removeEventListener('keydown', unlock);
    };
  }, []);

  // Track fullscreen changes
  useEffect(() => {
    const onFs = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onFs);
    return () => document.removeEventListener('fullscreenchange', onFs);
  }, []);

  // Trigger SFX + floating banner on game events
  useEffect(() => {
    if (!state?.lastEvent || state.lastEvent.id === lastSoundEventRef.current) return;
    lastSoundEventRef.current = state.lastEvent.id;
    const ev = state.lastEvent;

    let color = 'border-amber-200/40 bg-slate-900/90 text-white';
    if (ev.type === 'correct') {
      color = 'border-emerald-300/70 bg-emerald-600/90 text-white';
      const combo = state.activeTurn?.comboCount ?? 0;
      if (combo >= 3) soundEngine.comboCorrect(combo);
      else if ((ev.delta ?? 1) >= 2) soundEngine.correctDouble();
      else soundEngine.correct();
    } else if (ev.type === 'taboo') {
      color = 'border-rose-300/70 bg-rose-600/90 text-white';
      soundEngine.taboo();
    } else if (ev.type === 'pass') {
      color = 'border-amber-300/70 bg-amber-500/90 text-slate-950';
      soundEngine.pass();
    } else if (ev.type === 'sabotage') {
      color = 'border-sky-200 bg-gradient-to-r from-sky-500 via-indigo-500 to-purple-500 text-white';
      if (state.activeTurn?.activeSabotage) {
        soundEngine.sabotageAlert(state.activeTurn.activeSabotage.type);
      }
    } else if (ev.type === 'shield') {
      color = 'border-cyan-200 bg-gradient-to-r from-cyan-400 to-sky-500 text-slate-950';
      soundEngine.shieldBlock();
    } else if (ev.type === 'special_triggered') {
      color = 'border-amber-200 bg-gradient-to-r from-amber-500 to-yellow-400 text-slate-950';
      soundEngine.specialTile();
    } else if (ev.type === 'turn_end') {
      color = 'border-sky-300/60 bg-slate-900/90 text-amber-100';
      soundEngine.turnEnd();
    } else if (ev.type === 'victory') {
      soundEngine.victory();
    }

    if (
      ev.type === 'correct' ||
      ev.type === 'taboo' ||
      ev.type === 'pass' ||
      ev.type === 'sabotage' ||
      ev.type === 'shield' ||
      ev.type === 'special_triggered' ||
      ev.type === 'undo'
    ) {
      setToastEvent({ id: ev.id, label: ev.label, sublabel: ev.sublabel, color });
    }
  }, [state?.lastEvent]);

  // Live phone reactions (snowball / jingle bell / emojis / cheer signals) -> SFX + edge stream!
  useEffect(() => {
    if (!lastReaction || lastReaction.id === lastReactionRef.current) return;
    lastReactionRef.current = lastReaction.id;

    if (lastReaction.kind === 'snowball') soundEngine.snowballThrow();
    else if (lastReaction.kind === 'bell') soundEngine.jingleBell();
    else soundEngine.reactionPop();

    const side: 'left' | 'right' = Math.random() < 0.5 ? 'left' : 'right';
    const offsetPct = 3 + Math.random() * 14;
    const item = { ...lastReaction, side, offsetPct };
    setFloatingReactions((prev) => [...prev.slice(-11), item]);
    window.setTimeout(() => {
      setFloatingReactions((prev) => prev.filter((r) => r.id !== item.id));
    }, 3600);
  }, [lastReaction]);

  // Countdown tick-tock & final 10-second ticks
  useEffect(() => {
    if (!state) return;
    if (state.phase === 'countdown' && countdownSec !== null && countdownSec > 0) {
      if (lastCountdownRef.current !== countdownSec) {
        lastCountdownRef.current = countdownSec;
        soundEngine.countdownTick();
      }
    } else {
      lastCountdownRef.current = null;
    }

    if (state.phase === 'playing' && prevPhaseRef.current === 'countdown') {
      soundEngine.go();
    }
    prevPhaseRef.current = state.phase;

    if (state.phase === 'playing' && state.activeTurn && !state.activeTurn.paused) {
      const secs = Math.ceil(remainingMs / 1000);
      if (secs <= 10 && secs > 0 && secs !== lastSecondRef.current) {
        lastSecondRef.current = secs;
        if (secs <= 5) soundEngine.timerTickUrgent();
        else soundEngine.timerTick();
      } else if (secs > 10) {
        lastSecondRef.current = null;
      }
    }
  }, [state, remainingMs, countdownSec]);

  // Keyboard shortcuts for Host PC
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (!state) return;
      const key = e.key.toLowerCase();

      if (key === 'h') {
        setBarVisible((v) => !v);
      } else if (key === 'f') {
        void toggleFullscreen();
      } else if (key === 'm') {
        toggleSfx();
      } else if (key === ' ') {
        e.preventDefault();
        if (state.phase === 'ready') void actions.startTurn();
        else if (state.phase === 'playing') {
          if (state.activeTurn?.paused) void actions.resume();
          else void actions.pause();
        } else if (state.phase === 'turn_summary') {
          void actions.nextTurn();
        }
      } else if (state.phase === 'playing' && !state.activeTurn?.paused) {
        if (key === 'd') void actions.score('correct');
        else if (key === 't' && state.activeTurn?.activeSpecial !== 'headband') void actions.score('taboo');
        else if (key === 'p') void actions.score('pass');
        else if (key === 'z') void actions.undoLast();
      } else if (state.phase === 'playing' && key === 'z') {
        void actions.undoLast();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state, sfxOn]);

  const toggleFullscreen = async () => {
    try {
      if (!document.fullscreenElement) await document.documentElement.requestFullscreen();
      else await document.exitFullscreen();
    } catch {
      // Ignore
    }
  };

  const toggleSfx = () => {
    const next = !sfxOn;
    setSfxOn(next);
    soundEngine.setSfxEnabled(next);
  };

  const toggleMusic = () => {
    const next = !musicOn;
    setMusicOn(next);
    soundEngine.setMusicEnabled(next);
  };

  const selectNetworkIp = async (ip: string) => {
    try {
      const res = await fetch('/api/network/select', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(hubRoomCode ? { roomCode: hubRoomCode, ip } : { ip }),
      });
      if (res.ok) await refreshServerInfo();
    } catch {
      // Ignore
    }
  };

  if (!state) {
    return (
      <div className="flex h-screen w-screen items-center justify-center bg-[#091326] text-amber-100">
        <div className="glass-panel rounded-3xl px-8 py-6 text-center">
          <div className="mb-2 text-4xl">🎄</div>
          <p className="font-display text-xl font-bold">Kış Köyü yükleniyor...</p>
        </div>
      </div>
    );
  }

  const teamA = state.teams.teamA;
  const teamB = state.teams.teamB;
  const teamAPlayers = state.players.filter((p) => p.teamId === 'teamA');
  const teamBPlayers = state.players.filter((p) => p.teamId === 'teamB');
  const activeTurn = state.activeTurn;
  const activeTeamId = activeTurn?.activeTeamId ?? null;
  const narrator = activeTurn?.narratorPlayerId
    ? state.players.find((p) => p.id === activeTurn.narratorPlayerId) ?? null
    : null;
  const turnModerator = activeTurn?.turnModeratorPlayerId
    ? state.players.find((p) => p.id === activeTurn.turnModeratorPlayerId) ?? null
    : null;
  const specialMeta = activeTurn?.activeSpecial
    ? SPECIAL_TILE_META[activeTurn.activeSpecial]
    : null;
  const isHeadbandTurn = activeTurn?.activeSpecial === 'headband';
  const canStartGame = teamAPlayers.length > 0 && teamBPlayers.length > 0;
  const winnerTeam = state.winnerTeamId ? state.teams[state.winnerTeamId] : null;
  const isNarratorDisconnected =
    state.phase === 'playing' && activeTurn?.pauseReason === 'narrator_disconnected';

  return (
    <div className="relative h-screen w-screen overflow-hidden select-none">
      {/* Three.js 3D Masalsı Kış Köyü Background */}
      <WinterBoardCanvas state={state} remainingMs={remainingMs} lastReaction={lastReaction} />

      {/* Capped Edge Reaction Stream from Phones (never covers center timer!) */}
      <div className="pointer-events-none fixed inset-0 z-20 overflow-hidden">
        {floatingReactions.map((r) => (
          <div
            key={r.id}
            style={{
              bottom: '12%',
              [r.side]: `${r.offsetPct}%`,
            }}
            className="animate-reaction-float glass-soft absolute flex items-center gap-1.5 rounded-full border border-white/25 px-3 py-1.5 shadow-xl"
          >
            <span className="text-2xl">{r.emoji || '🎉'}</span>
            <span className="text-xs font-black text-white">
              {r.senderAvatar} {r.senderName}
              {r.label ? ` · ${r.label}` : ''}
            </span>
          </div>
        ))}
      </div>

      {/* Subtle top vignette + delicate twinkling holiday fairy-light garland */}
      <div className="pointer-events-none fixed inset-x-0 top-0 z-10 h-44 bg-gradient-to-b from-[#040a1a]/85 via-[#060f24]/35 to-transparent" />
      <FairyGarland />

      {/* Disconnected banner */}
      {!connected && (
        <div className="fixed top-3 left-1/2 z-50 flex -translate-x-1/2 items-center gap-2 rounded-full border border-rose-300/60 bg-rose-700/90 px-4 py-1.5 text-xs font-extrabold text-white shadow-xl">
          <WifiOff className="h-4 w-4" />
          <span>Sunucu bağlantısı koptu, yeniden bağlanılıyor...</span>
        </div>
      )}

      {/* Error Toast */}
      {errorToast && (
        <div className="fixed top-20 left-1/2 z-50 -translate-x-1/2 rounded-2xl border border-rose-300/50 bg-rose-800/95 px-5 py-2.5 text-sm font-extrabold text-white shadow-2xl">
          {errorToast}
        </div>
      )}

      {/* Live Action Floating Toast */}
      {toastEvent && state.phase === 'playing' && (
        <div
          key={toastEvent.id}
          className={`animate-toast-pop pointer-events-none fixed top-64 left-1/2 z-30 rounded-full border-2 px-7 py-2.5 text-center shadow-2xl ${toastEvent.color}`}
        >
          <span className="font-display text-2xl font-black tracking-wide sm:text-3xl">
            {toastEvent.label}
          </span>
          {toastEvent.sublabel && (
            <span className="ml-3 text-sm font-bold opacity-90">{toastEvent.sublabel}</span>
          )}
        </div>
      )}

      {/* ===== TOP HUD (Always visible outside lobby) ===== */}
      {state.phase !== 'lobby' && (
        <header className="pointer-events-none fixed inset-x-0 top-0 z-20 flex items-start justify-between gap-4 px-4 pt-3 sm:px-6 sm:pt-4">
          {/* Team A Card */}
          <TeamScoreCard
            team={teamA}
            targetScore={state.settings.targetScore}
            specialTiles={state.settings.specialTilesEnabled ? state.specialTiles : []}
            isActive={activeTeamId === 'teamA' && state.phase !== 'finished'}
            isModeratorTeam={activeTurn?.opposingTeamId === 'teamA' && state.phase !== 'finished'}
            activeRolePlayer={
              state.phase !== 'finished' && activeTurn
                ? activeTeamId === 'teamA'
                  ? narrator
                  : activeTurn.opposingTeamId === 'teamA'
                    ? turnModerator
                    : null
                : null
            }
            align="left"
            players={teamAPlayers}
          />

          {/* Center New Year Countdown + Turn Countdown Timer + Active Narrator */}
          <div className="flex flex-col items-center gap-1.5">
            {!embeddedInHub && <NewYearCountdown variant="hud" onMidnight={() => soundEngine.victory()} />}
            {activeTurn && state.phase !== 'finished' && (
              <>
                <CountdownRing
                  remainingMs={remainingMs}
                  durationSec={activeTurn.durationSec}
                  paused={activeTurn.paused}
                  size="lg"
                />
                <div className="flex flex-wrap items-center justify-center gap-1.5">
                  <span className="rounded-full border border-white/15 bg-slate-950/75 px-3 py-0.5 text-[11px] font-extrabold text-amber-200 backdrop-blur-sm">
                    {activeTurn.turnNumber}. Tur · Pas {activeTurn.passLimit - activeTurn.passesUsed}/{activeTurn.passLimit}
                  </span>
                  {specialMeta && (
                    <span className="rounded-full border border-amber-300/60 bg-amber-400/20 px-3 py-0.5 text-[11px] font-black text-amber-100 backdrop-blur-sm">
                      {specialMeta.emoji}{' '}
                      {isHeadbandTurn
                        ? activeTurn.pointsPerCorrect > 1
                          ? 'ALIN BANDI +2'
                          : 'ALIN BANDI'
                        : specialMeta.shortLabel}
                    </span>
                  )}
                  {activeTurn.comboCount >= 3 && state.phase === 'playing' && (
                    <span className="animate-combo-fire rounded-full border border-amber-200 bg-gradient-to-r from-orange-500 to-amber-400 px-3 py-0.5 text-[11px] font-black text-slate-950">
                      {activeTurn.comboCount >= 7
                        ? `⚡ EFSANE x${activeTurn.comboCount}`
                        : `🔥 ${activeTurn.comboCount}'LÜ SERİ!`}
                    </span>
                  )}
                  {activeTurn.activeSabotage && state.phase === 'playing' && (
                    <span
                      className="rounded-full border border-white/40 px-3 py-0.5 text-[11px] font-black text-white shadow-lg"
                      style={{ backgroundColor: `${SABOTAGE_META[activeTurn.activeSabotage.type].color}dd` }}
                    >
                      {SABOTAGE_META[activeTurn.activeSabotage.type].emoji}{' '}
                      {SABOTAGE_META[activeTurn.activeSabotage.type].shortLabel}!
                    </span>
                  )}
                </div>

                {/* Prominent Living-Room-Readable Narrator Badge */}
                {(state.phase === 'countdown' || state.phase === 'playing') && (
                  <div
                    key={activeTurn.turnNumber}
                    className="animate-slide-down-bounce glass-panel pointer-events-auto mt-0.5 flex flex-wrap items-center justify-center gap-2.5 rounded-2xl border-2 px-4 py-1.5 shadow-2xl"
                    style={{
                      borderColor: state.teams[activeTurn.activeTeamId].color,
                      boxShadow: `0 0 22px ${state.teams[activeTurn.activeTeamId].color}55`,
                    }}
                  >
                    <div className="flex items-center gap-1.5">
                      <span
                        className={`rounded-lg px-2 py-0.5 text-[10px] font-black tracking-wider uppercase ${
                          isHeadbandTurn
                            ? 'bg-rose-500/30 text-rose-100'
                            : 'bg-emerald-400/25 text-emerald-200'
                        }`}
                      >
                        {isHeadbandTurn ? '🎩 Tahminci' : '🎤 Anlatıcı'}
                      </span>
                      <span className="font-display text-lg font-black text-white sm:text-xl">
                        {narrator
                          ? `${narrator.avatar} ${narrator.name}`
                          : state.teams[activeTurn.activeTeamId].name}
                      </span>
                    </div>
                    <span className="h-4 w-px bg-white/20" />
                    <span className="text-xs font-extrabold text-amber-200">
                      ⚖️ Hakem:{' '}
                      <strong className="text-white">
                        {turnModerator ? `${turnModerator.avatar} ${turnModerator.name}` : 'PC'}
                      </strong>
                    </span>
                  </div>
                )}
              </>
            )}
          </div>

          {/* Team B Card */}
          <TeamScoreCard
            team={teamB}
            targetScore={state.settings.targetScore}
            specialTiles={state.settings.specialTilesEnabled ? state.specialTiles : []}
            isActive={activeTeamId === 'teamB' && state.phase !== 'finished'}
            isModeratorTeam={activeTurn?.opposingTeamId === 'teamB' && state.phase !== 'finished'}
            activeRolePlayer={
              state.phase !== 'finished' && activeTurn
                ? activeTeamId === 'teamB'
                  ? narrator
                  : activeTurn.opposingTeamId === 'teamB'
                    ? turnModerator
                    : null
                : null
            }
            align="right"
            players={teamBPlayers}
          />
        </header>
      )}

      {/* ===== LOBBY OVERLAY ===== */}
      {state.phase === 'lobby' && embeddedInHub && hubDockSlot && createPortal(
        <>
          <span className="shrink-0 whitespace-nowrap rounded-full border border-white/15 bg-white/8 px-2.5 py-1 text-[11px] font-extrabold text-sky-200">
            {state.deckTotal} Kart
          </span>
          <button
            type="button"
            onClick={() => setCardsOpen(true)}
            className="inline-flex shrink-0 cursor-pointer items-center gap-1 whitespace-nowrap rounded-full border border-emerald-400/35 bg-emerald-500/20 px-2.5 py-1 text-xs font-extrabold text-emerald-100 transition hover:bg-emerald-500/30"
          >
            <PlusSquare className="h-3.5 w-3.5 text-emerald-300" />
            <span>Özel Kart ({state.customCardCount})</span>
          </button>
          <button
            type="button"
            onClick={() => setSettingsOpen(true)}
            className="inline-flex shrink-0 cursor-pointer items-center gap-1 whitespace-nowrap rounded-full border border-white/15 bg-white/10 px-2.5 py-1 text-xs font-extrabold text-slate-100 transition hover:bg-white/20"
          >
            <Settings className="h-3.5 w-3.5 text-amber-300" />
            <span>Kurallar</span>
          </button>
          <button
            type="button"
            onClick={() => setResetOpen(true)}
            className="inline-flex shrink-0 cursor-pointer items-center gap-1 whitespace-nowrap rounded-full border border-rose-400/35 bg-rose-500/20 px-2.5 py-1 text-xs font-extrabold text-rose-100 transition hover:bg-rose-500/30"
            title="Oyunu Sıfırla"
          >
            <RotateCcw className="h-3.5 w-3.5 text-rose-300" />
            <span>Sıfırla</span>
          </button>
          <button
            type="button"
            onClick={toggleSfx}
            className="shrink-0 cursor-pointer rounded-full bg-white/10 p-1.5 text-slate-100 transition hover:bg-white/20"
            title="Ses Efektleri (M)"
          >
            {sfxOn ? <Volume2 className="h-3.5 w-3.5 text-emerald-300" /> : <VolumeX className="h-3.5 w-3.5 text-rose-300" />}
          </button>
          <button
            type="button"
            onClick={toggleMusic}
            className={`shrink-0 cursor-pointer rounded-full bg-white/10 p-1.5 transition hover:bg-white/20 ${
              musicOn ? 'text-amber-300' : 'text-slate-400'
            }`}
            title="Yılbaşı Müzik Kutusu"
          >
            <Music className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={toggleFullscreen}
            className="shrink-0 cursor-pointer rounded-full bg-white/10 p-1.5 text-slate-100 transition hover:bg-white/20"
            title="Tam Ekran (F)"
          >
            {isFullscreen ? <Minimize2 className="h-3.5 w-3.5" /> : <Maximize2 className="h-3.5 w-3.5" />}
          </button>
        </>,
        hubDockSlot,
      )}

      {state.phase === 'lobby' && (
        <div className="fixed inset-0 z-20 flex flex-col justify-between p-3 sm:p-4">
          {/* Title bar (hidden when embedded in unified HubDock) */}
          {!embeddedInHub && (
          <div className="flex flex-wrap items-center justify-between gap-2.5">
            <div className="glass-soft flex items-center gap-2.5 rounded-2xl px-3.5 py-2">
              <span className="text-2xl">🎄</span>
              <div>
                <h1 className="font-display text-xl font-black tracking-tight text-amber-100 sm:text-2xl">
                  YILBAŞI TABU
                </h1>
                <p className="text-[11px] font-bold text-sky-200/85">
                  Canlı 3D 2 Grup Yarışma Lobisi · {state.deckTotal} Türkçe Kart
                </p>
              </div>
            </div>

            {!embeddedInHub && (
            <div className="hidden md:flex">
              <NewYearCountdown variant="lobby" onMidnight={() => soundEngine.victory()} />
            </div>
            )}

            <div className="flex flex-wrap items-center gap-2">
              {!embeddedInHub && state.moderatorPin && (
                <div className="glass-soft flex items-center gap-2 rounded-2xl px-3.5 py-2 text-xs font-bold text-amber-200">
                  <SlidersHorizontal className="h-4 w-4" />
                  <span>/moderator PIN:</span>
                  <span className="font-display text-base font-black tracking-widest text-white tabular-nums">
                    {state.moderatorPin}
                  </span>
                </div>
              )}
              <button
                type="button"
                onClick={() => setCardsOpen(true)}
                className="glass-soft flex cursor-pointer items-center gap-1.5 rounded-2xl px-3.5 py-2 text-xs font-extrabold text-slate-100 hover:bg-white/15"
              >
                <PlusSquare className="h-4 w-4 text-emerald-300" />
                <span>Özel Kart ({state.customCardCount})</span>
              </button>
              <button
                type="button"
                onClick={() => setSettingsOpen(true)}
                className="glass-soft flex cursor-pointer items-center gap-1.5 rounded-2xl px-3.5 py-2 text-xs font-extrabold text-slate-100 hover:bg-white/15"
              >
                <Settings className="h-4 w-4 text-amber-300" />
                <span>Kurallar</span>
              </button>
              <button
                type="button"
                onClick={() => setResetOpen(true)}
                className="glass-soft flex cursor-pointer items-center gap-1.5 rounded-2xl px-3.5 py-2 text-xs font-extrabold text-rose-200 hover:bg-rose-500/25"
                title="Oyunu Sıfırla"
              >
                <RotateCcw className="h-4 w-4 text-rose-300" />
                <span>Sıfırla</span>
              </button>
              <button
                type="button"
                onClick={toggleSfx}
                className="glass-soft cursor-pointer rounded-2xl p-2 text-slate-100 hover:bg-white/15"
                title="Ses Efektleri (M)"
              >
                {sfxOn ? <Volume2 className="h-4 w-4 text-emerald-300" /> : <VolumeX className="h-4 w-4 text-rose-300" />}
              </button>
              <button
                type="button"
                onClick={toggleMusic}
                className={`glass-soft cursor-pointer rounded-2xl p-2 hover:bg-white/15 ${
                  musicOn ? 'text-amber-300' : 'text-slate-400'
                }`}
                title="Yılbaşı Müzik Kutusu"
              >
                <Music className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={toggleFullscreen}
                className="glass-soft cursor-pointer rounded-2xl p-2 text-slate-100 hover:bg-white/15"
                title="Tam Ekran (F)"
              >
                {isFullscreen ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}
              </button>
            </div>
          </div>
          )}

          {/* Compact bottom 2-team dock leaving the 3D 2-team racing avatar arena open above */}
          <div className="mt-auto grid w-full max-w-6xl grid-cols-1 gap-2.5 self-center lg:grid-cols-12">
            {/* Gold-framed QR Code Join Panel (hidden when embedded in unified Hub) */}
            {!embeddedInHub && (
              <div className="glass-panel gold-rim flex flex-col items-center justify-center rounded-3xl p-4 text-center lg:col-span-4">
                <p className="mb-1 text-xs font-black tracking-[0.18em] text-amber-200 uppercase">
                  Telefonla Katıl
                </p>
                <div className="mb-2.5 flex items-center justify-center gap-2 text-[10px] font-bold text-slate-300">
                  <span className="rounded-full bg-white/10 px-2 py-0.5">1. QR Okut</span>
                  <span className="rounded-full bg-white/10 px-2 py-0.5">2. Grup Seç</span>
                  <span className="rounded-full bg-white/10 px-2 py-0.5">3. Başla!</span>
                </div>
                {serverInfo?.qrDataUrl ? (
                  <div className="overflow-hidden rounded-2xl border-4 border-amber-300/90 bg-[#fffdf7] p-2 shadow-[0_0_24px_rgba(251,191,36,0.3)]">
                    <img
                      src={serverInfo.qrDataUrl}
                      alt="Oyuna Katıl QR Kodu"
                      className="h-40 w-40 sm:h-44 sm:w-44"
                    />
                  </div>
                ) : (
                  <div className="flex h-40 w-40 items-center justify-center rounded-2xl bg-slate-900/60 text-xs text-slate-400">
                    QR hazırlanıyor...
                  </div>
                )}
                <div className="mt-2.5 w-full rounded-xl border border-amber-200/25 bg-slate-950/75 px-3 py-1.5 font-display text-sm font-black tracking-wide text-amber-200 select-text">
                  {serverInfo?.playUrl || '...'}
                </div>
                {serverInfo && serverInfo.interfaces.length > 1 && (
                  <select
                    value={serverInfo.selectedIp}
                    onChange={(e) => void selectNetworkIp(e.target.value)}
                    className="mt-2 w-full rounded-xl border border-white/15 bg-slate-900/80 px-2.5 py-1.5 text-[11px] font-bold text-slate-200 outline-none"
                  >
                    {serverInfo.interfaces.map((iface) => (
                      <option key={iface.address} value={iface.address}>
                        {iface.name} — {iface.address}
                      </option>
                    ))}
                  </select>
                )}
              </div>
            )}

            {/* Two Team Panels */}
            <div className={`grid grid-cols-1 gap-2.5 sm:grid-cols-2 ${embeddedInHub ? 'lg:col-span-12' : 'lg:col-span-8'}`}>
              {(['teamA', 'teamB'] as TeamId[]).map((tid) => {
                const team = state.teams[tid];
                const players = tid === 'teamA' ? teamAPlayers : teamBPlayers;
                return (
                  <div
                    key={tid}
                    className="glass-panel flex flex-col rounded-2xl p-3"
                    style={{ borderColor: `${team.color}66` }}
                  >
                    <div className="mb-2 flex items-center justify-between gap-2">
                      <input
                        type="text"
                        defaultValue={team.name}
                        key={`${tid}-${team.name}`}
                        onBlur={(e) => {
                          const v = e.target.value.trim();
                          if (v && v !== team.name) void actions.updateTeamConfig(tid, { name: v });
                        }}
                        className="w-full rounded-lg border border-white/10 bg-slate-950/45 px-2.5 py-1 font-display text-base font-black text-white outline-none focus:border-amber-300"
                      />
                      <span
                        className="shrink-0 rounded-full px-2.5 py-0.5 text-xs font-black text-white"
                        style={{ backgroundColor: team.color }}
                      >
                        {players.length}
                      </span>
                    </div>

                    {/* Pawn Picker */}
                    <div className="mb-2 grid grid-cols-4 gap-1">
                      {PAWN_OPTIONS.map((p) => {
                        const selected = team.pawn === p;
                        return (
                          <button
                            key={p}
                            type="button"
                            onClick={() => void actions.updateTeamConfig(tid, { pawn: p })}
                            className={`flex cursor-pointer items-center justify-center gap-1 rounded-lg border px-1.5 py-1 text-center transition ${
                              selected
                                ? 'border-amber-300 bg-amber-400/20 shadow-md'
                                : 'border-white/10 bg-white/5 hover:bg-white/10'
                            }`}
                            title={PAWN_META[p].label}
                          >
                            <span className="text-sm leading-none">{PAWN_META[p].emoji}</span>
                            <span className="text-[10px] font-bold text-slate-200">
                              {PAWN_META[p].label.split(' ')[0]}
                            </span>
                          </button>
                        );
                      })}
                    </div>

                    {/* Roster */}
                    <div className="scrollable-area max-h-[132px] flex-1 space-y-1 overflow-y-auto pr-0.5">
                      {players.length === 0 ? (
                        <div className="flex h-full min-h-[60px] items-center justify-center rounded-xl border border-dashed border-white/15 bg-slate-950/30 p-2 text-center text-xs font-semibold text-slate-400">
                          Bu gruba telefonla katılın...
                        </div>
                      ) : (
                        players.map((pl) => (
                          <div
                            key={pl.id}
                            className="flex items-center justify-between gap-2 rounded-lg bg-slate-900/65 px-2.5 py-1"
                          >
                            <div className="flex min-w-0 items-center gap-2">
                              {pl.avatarConfig ? (
                                <AvatarBadge avatar={pl.avatarConfig} size={28} />
                              ) : (
                                <span className="text-base leading-none">{pl.avatar}</span>
                              )}
                              <span className="truncate text-xs font-extrabold text-white sm:text-sm">
                                {pl.name}
                              </span>
                              <span
                                className={`h-2 w-2 shrink-0 rounded-full ${
                                  pl.connected ? 'bg-emerald-400' : 'bg-rose-400'
                                }`}
                              />
                            </div>
                            <div className="flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() =>
                                  void actions.switchTeam(tid === 'teamA' ? 'teamB' : 'teamA', pl.id)
                                }
                                className="cursor-pointer rounded-md bg-white/10 px-2 py-0.5 text-[10px] font-bold text-slate-200 hover:bg-white/20"
                                title="Diğer gruba taşı"
                              >
                                Taşı
                              </button>
                              <button
                                type="button"
                                onClick={() => void actions.leave(pl.id)}
                                className="cursor-pointer rounded-md p-0.5 text-rose-300 hover:bg-rose-500/20"
                                title="Çıkar"
                              >
                                <X className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          </div>
                        ))
                      )}
                    </div>
                  </div>
                );
              })}

              {/* Slim Action strip */}
              <div className="glass-panel flex flex-wrap items-center justify-between gap-2 rounded-2xl px-4 py-2 sm:col-span-2">
                <div className="flex flex-wrap items-center gap-2 text-xs font-bold text-slate-300">
                  <div className="inline-flex rounded-xl border border-white/15 bg-slate-950/60 p-0.5">
                    <button
                      type="button"
                      onClick={() => void actions.updateSettings({ headbandOnlyMode: false })}
                      className={`cursor-pointer rounded-lg px-2.5 py-1 text-[11px] font-black transition ${
                        !state.settings.headbandOnlyMode
                          ? 'bg-amber-400 text-slate-950 shadow'
                          : 'text-slate-300 hover:text-white'
                      }`}
                    >
                      🎴 Klasik Tabu
                    </button>
                    <button
                      type="button"
                      onClick={() => void actions.updateSettings({ headbandOnlyMode: true })}
                      className={`cursor-pointer rounded-lg px-2.5 py-1 text-[11px] font-black transition ${
                        state.settings.headbandOnlyMode
                          ? 'bg-rose-500 text-white shadow'
                          : 'text-slate-300 hover:text-white'
                      }`}
                    >
                      🎩 Sadece Alın Bandı
                    </button>
                  </div>
                  <span className="rounded-lg bg-white/10 px-2.5 py-1">⏱️ {state.settings.turnDuration} sn</span>
                  <span className="rounded-lg bg-white/10 px-2.5 py-1">⏭️ {state.settings.passLimit} pas</span>
                  <span className="rounded-lg bg-white/10 px-2.5 py-1">🎯 {state.settings.targetScore} kare</span>
                  <span className="rounded-lg bg-white/10 px-2.5 py-1">
                    {state.settings.specialTilesEnabled ? '🎁 Özel Kareler Açık' : '🎲 Saf Klasik'}
                  </span>
                  {!state.settings.headbandOnlyMode && (
                    <span className="rounded-lg bg-white/10 px-2.5 py-1">
                      {state.settings.chaosModeEnabled ? '🌪️ Kaos Açık' : '😌 Kaos Kapalı'}
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={() =>
                      void actions.updateSettings({
                        hardFunnyDeckEnabled: !state.settings.hardFunnyDeckEnabled,
                      })
                    }
                    className={`cursor-pointer rounded-lg border px-2.5 py-1 transition ${
                      state.settings.hardFunnyDeckEnabled
                        ? 'border-orange-300/50 bg-orange-500/25 text-orange-100 hover:bg-orange-500/35'
                        : 'border-white/10 bg-white/5 text-slate-400 hover:bg-white/10'
                    }`}
                  >
                    🌶️ Zor &amp; Komik (+{state.hardFunnyCardCount}):{' '}
                    {state.settings.hardFunnyDeckEnabled ? 'Açık' : 'Kapalı'}
                  </button>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {state.players.length >= 2 && (
                    <button
                      type="button"
                      onClick={() => void actions.randomizeTeams()}
                      className="flex cursor-pointer items-center gap-1.5 rounded-2xl bg-white/10 px-4 py-2.5 text-xs font-extrabold text-white hover:bg-white/20"
                    >
                      <Shuffle className="h-4 w-4 text-sky-300" />
                      <span>Rastgele Dağıt</span>
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={!canStartGame}
                    onClick={() => void actions.startGame()}
                    className={`flex items-center gap-2 rounded-2xl px-7 py-3 font-display text-base font-black transition ${
                      canStartGame
                        ? 'btn-3d-amber cursor-pointer text-slate-950 hover:brightness-105'
                        : 'cursor-not-allowed bg-slate-700/70 text-slate-400'
                    }`}
                  >
                    <Play className="h-5 w-5 fill-current" />
                    <span>
                      {state.settings.headbandOnlyMode ? '🎩 Alın Bandını Başlat' : 'Oyunu Başlat'}
                    </span>
                  </button>
                </div>
              </div>
            </div>
          </div>

          <div />
        </div>
      )}

      {/* ===== READY PHASE OVERLAY ===== */}
      {state.phase === 'ready' && activeTurn && (
        <div className="pointer-events-none fixed inset-0 z-20 flex items-end justify-center px-4 pb-24">
          <div className="pointer-events-auto animate-pop-in glass-panel w-full max-w-xl rounded-3xl p-5 text-center">
            <p className="text-xs font-extrabold tracking-[0.18em] text-amber-200 uppercase">
              {activeTurn.turnNumber}. Tur Hazır
            </p>
            <h2 className="font-display mt-1 text-3xl font-black text-white">
              {PAWN_META[state.teams[activeTurn.activeTeamId].pawn].emoji}{' '}
              {state.teams[activeTurn.activeTeamId].name}
            </h2>
            <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
              <div className="rounded-2xl border border-white/10 bg-slate-950/55 px-4 py-2.5">
                <p className="text-[10px] font-bold tracking-wider text-slate-400 uppercase">
                  {isHeadbandTurn ? '🎩 Tahminci' : '🎤 Anlatıcı'}
                </p>
                <p className="font-display text-lg font-black text-white">
                  {narrator ? `${narrator.avatar} ${narrator.name}` : 'Seçilmedi'}
                </p>
              </div>
              <div className="rounded-2xl border border-amber-300/30 bg-amber-400/10 px-4 py-2.5">
                <p className="text-[10px] font-bold tracking-wider text-amber-200 uppercase">
                  ⚖️ Tur Moderatörü ({state.teams[activeTurn.opposingTeamId].name})
                </p>
                <p className="font-display text-lg font-black text-amber-100">
                  {turnModerator ? `${turnModerator.avatar} ${turnModerator.name}` : 'PC'}
                </p>
              </div>
            </div>
            {specialMeta && (
              <div className="mt-3 rounded-2xl border border-amber-300/50 bg-amber-400/15 px-4 py-2.5 text-sm text-amber-100">
                <span className="font-display font-black">
                  {specialMeta.emoji} {specialMeta.title} (
                  {isHeadbandTurn
                    ? activeTurn.pointsPerCorrect > 1
                      ? 'ALIN BANDI +2'
                      : 'ALIN BANDI'
                    : specialMeta.shortLabel}
                  ):
                </span>{' '}
                <span className="text-xs font-semibold">{specialMeta.description}</span>
              </div>
            )}
            <div className="mt-4 flex items-center justify-center gap-3">
              <button
                type="button"
                onClick={() => void actions.startTurn()}
                className="flex cursor-pointer items-center gap-2 rounded-2xl bg-gradient-to-r from-emerald-400 to-teal-300 px-7 py-3 font-display text-lg font-black text-slate-950 shadow-xl transition hover:brightness-105 active:scale-95"
              >
                <Play className="h-5 w-5 fill-current" />
                <span>Turu Başlat (Space)</span>
              </button>
            </div>
            <p className="mt-2 text-[11px] font-semibold text-slate-400">
              {isHeadbandTurn
                ? 'Tahminci telefonu alnına koyar (resim + isim)! Takım arkadaşları anlatır, karşı hakem Bildi/Pas verir, izleyiciler 📸 paparazzi çeker!'
                : 'Kelime kartı ana ekranda gizlidir; sadece Anlatıcı ve karşı grup telefonlarında görünür.'}
            </p>
          </div>
        </div>
      )}

      {/* ===== 3-2-1 COUNTDOWN OVERLAY ===== */}
      {state.phase === 'countdown' && (
        <div className="pointer-events-none fixed inset-0 z-30 flex items-center justify-center bg-slate-950/25 backdrop-blur-[2px]">
          <div className="relative flex flex-col items-center">
            <span
              key={`ring-${countdownSec ?? 'go'}`}
              className="animate-countdown-ring absolute top-1/2 left-1/2 h-44 w-44 -translate-x-1/2 -translate-y-1/2 rounded-full border-4 border-amber-300/80"
            />
            <span
              key={`num-${countdownSec ?? 'go'}`}
              className="animate-countdown-slam font-display text-[138px] leading-none font-black text-amber-200 drop-shadow-[0_12px_40px_rgba(251,191,36,0.65)]"
            >
              {countdownSec && countdownSec > 0 ? countdownSec : 'BAŞLA!'}
            </span>
            {narrator && (
              <span className="animate-slide-down-bounce mt-2 rounded-full border border-emerald-300/60 bg-slate-950/80 px-6 py-2 font-display text-2xl font-black text-white shadow-xl">
                {isHeadbandTurn ? '🎩' : '🎤'} {narrator.avatar} {narrator.name}
              </span>
            )}
            {specialMeta && (
              <span className="mt-2 rounded-full border border-amber-300/60 bg-slate-950/75 px-5 py-1.5 font-display text-xl font-black text-amber-100">
                {specialMeta.emoji} {specialMeta.title}
              </span>
            )}
          </div>
        </div>
      )}

      {/* ===== DISCONNECTED NARRATOR BANNER DURING PLAY ===== */}
      {isNarratorDisconnected && (
        <div className="fixed inset-x-0 top-64 z-30 flex justify-center px-4">
          <div className="glass-panel flex flex-wrap items-center gap-3 rounded-2xl border-rose-400/60 bg-rose-950/85 px-5 py-3 text-sm font-bold text-rose-100">
            <WifiOff className="h-5 w-5 text-rose-300" />
            <span>Anlatıcının telefon bağlantısı koptu! Süre otomatik duraklatıldı.</span>
            <button
              type="button"
              onClick={() => void actions.resume()}
              className="cursor-pointer rounded-xl bg-amber-400 px-3 py-1.5 text-xs font-black text-slate-950"
            >
              Yine de Devam Et
            </button>
          </div>
        </div>
      )}

      {/* ===== TURN SUMMARY OVERLAY ===== */}
      {state.phase === 'turn_summary' && state.turnSummary && (
        <div className="fixed inset-0 z-30 flex items-center justify-center bg-slate-950/35 p-4 backdrop-blur-[2px]">
          <TurnSummaryModal
            summary={state.turnSummary}
            team={state.teams[state.turnSummary.teamId]}
            narrator={
              state.turnSummary.narratorPlayerId
                ? state.players.find((p) => p.id === state.turnSummary!.narratorPlayerId) ?? null
                : null
            }
            canEdit={true}
            onEditCard={(recordId, outcome) => void actions.editSummaryCard(recordId, outcome)}
            onNextTurn={() => void actions.nextTurn()}
          />
        </div>
      )}

      {/* ===== VICTORY PODIUM & AWARDS OVERLAY ===== */}
      {state.phase === 'finished' && winnerTeam && (
        <div className="fixed inset-0 z-30 flex items-end justify-center bg-slate-950/20 p-4 pb-20">
          <div className="animate-pop-in glass-panel gold-rim max-h-[78vh] w-full max-w-3xl overflow-hidden rounded-3xl">
            <div
              className="px-6 py-6 text-center"
              style={{
                background: `linear-gradient(135deg, ${winnerTeam.color}66, rgba(245,158,11,0.35), rgba(15,29,58,0.85))`,
              }}
            >
              <div className="mb-2 flex items-center justify-center gap-2 text-amber-200">
                <Trophy className="h-7 w-7" />
                <span className="font-display text-sm font-black tracking-[0.2em] uppercase">
                  Şampiyon!
                </span>
              </div>
              <h2 className="font-display text-4xl font-black text-white sm:text-5xl">
                {PAWN_META[winnerTeam.pawn].emoji} {winnerTeam.name}
              </h2>
              <div className="mt-4 flex items-center justify-center gap-6">
                <div className="rounded-2xl bg-slate-950/55 px-5 py-2">
                  <p className="text-[11px] font-bold text-slate-300">{teamA.name}</p>
                  <p className="font-display text-3xl font-black text-white tabular-nums">{teamA.score}</p>
                </div>
                <span className="font-display text-xl font-black text-amber-200">—</span>
                <div className="rounded-2xl bg-slate-950/55 px-5 py-2">
                  <p className="text-[11px] font-bold text-slate-300">{teamB.name}</p>
                  <p className="font-display text-3xl font-black text-white tabular-nums">{teamB.score}</p>
                </div>
              </div>
            </div>

            <div className="scrollable-area space-y-4 p-5">
              {state.awards.length > 0 && (
                <div>
                  <h3 className="mb-2.5 text-center text-xs font-extrabold tracking-[0.16em] text-amber-200 uppercase">
                    ✨ Yılbaşı Gecesi Ödülleri ✨
                  </h3>
                  <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                    {state.awards.map((award) => (
                      <div
                        key={award.id}
                        className="flex items-center gap-3 rounded-2xl border border-white/10 bg-slate-900/65 p-3.5"
                      >
                        <span className="text-3xl">{award.icon}</span>
                        <div className="min-w-0">
                          <p className="text-[11px] font-extrabold tracking-wide text-amber-200 uppercase">
                            {award.title}
                          </p>
                          <p className="truncate font-display text-base font-black text-white">
                            {award.winnerName}
                          </p>
                          <p className="text-xs font-semibold text-slate-300">{award.statText}</p>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div className="flex flex-wrap items-center justify-center gap-2 text-xs font-bold text-slate-300">
                <span className="rounded-full bg-white/10 px-3 py-1">🔄 {state.stats.totalTurns} tur</span>
                <span className="rounded-full bg-white/10 px-3 py-1">🃏 {state.stats.totalCardsPlayed} kart</span>
                <span className="rounded-full bg-emerald-500/20 px-3 py-1 text-emerald-200">
                  ✅ {state.stats.totalCorrect} doğru
                </span>
                <span className="rounded-full bg-rose-500/20 px-3 py-1 text-rose-200">
                  ❌ {state.stats.totalTaboo} tabu
                </span>
                <span className="rounded-full bg-amber-400/20 px-3 py-1 text-amber-200">
                  ⏭️ {state.stats.totalPass} pas
                </span>
              </div>

              <div className="flex flex-wrap items-center justify-center gap-2.5 pt-2">
                {state.canUndoVictory && (
                  <button
                    type="button"
                    onClick={() => void actions.undoVictory()}
                    className="flex cursor-pointer items-center gap-1.5 rounded-2xl border border-rose-300/40 bg-rose-600/30 px-4 py-2.5 text-xs font-extrabold text-rose-100 hover:bg-rose-600/50"
                  >
                    <Undo2 className="h-4 w-4" />
                    <span>Son Hamleyi Geri Al (İtiraz)</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => void actions.returnToLobby()}
                  className="flex cursor-pointer items-center gap-1.5 rounded-2xl bg-white/10 px-5 py-2.5 text-sm font-extrabold text-white hover:bg-white/20"
                >
                  <RotateCcw className="h-4 w-4" />
                  <span>Lobiye Dön</span>
                </button>
                <button
                  type="button"
                  onClick={() => void actions.rematch()}
                  className="flex cursor-pointer items-center gap-2 rounded-2xl bg-gradient-to-r from-amber-400 to-yellow-300 px-6 py-2.5 font-display text-base font-black text-slate-950 shadow-xl hover:brightness-105"
                >
                  <Play className="h-4 w-4 fill-current" />
                  <span>Rövanş Başlat</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ===== BOTTOM COMPACT PC MODERATOR BAR (Toggle with H) ===== */}
      {state.phase !== 'lobby' && (
        <div className="fixed inset-x-0 bottom-3 z-20 flex justify-center px-3">
          {barVisible ? (
            <div className="glass-panel flex max-w-full flex-wrap items-center justify-center gap-2 rounded-2xl px-3 py-2 text-xs">
              {state.phase === 'playing' && activeTurn && (
                <>
                  <button
                    type="button"
                    onClick={() => void actions.score('correct')}
                    disabled={activeTurn.paused}
                    className="flex cursor-pointer items-center gap-1 rounded-xl bg-emerald-500 px-3 py-1.5 font-black text-slate-950 hover:bg-emerald-400 disabled:opacity-40"
                    title="Doğru (D)"
                  >
                    <Check className="h-4 w-4" />
                    <span>Doğru (D)</span>
                  </button>
                  {!isHeadbandTurn && (
                    <button
                      type="button"
                      onClick={() => void actions.score('taboo')}
                      disabled={activeTurn.paused}
                      className="flex cursor-pointer items-center gap-1 rounded-xl bg-rose-500 px-3 py-1.5 font-black text-white hover:bg-rose-400 disabled:opacity-40"
                      title="Tabu (T)"
                    >
                      <X className="h-4 w-4" />
                      <span>Tabu (T)</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => void actions.score('pass')}
                    disabled={activeTurn.paused || activeTurn.passesUsed >= activeTurn.passLimit}
                    className="flex cursor-pointer items-center gap-1 rounded-xl bg-amber-400 px-3 py-1.5 font-black text-slate-950 hover:bg-amber-300 disabled:opacity-40"
                    title="Pas (P)"
                  >
                    <FastForward className="h-4 w-4" />
                    <span>Pas (P)</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void (activeTurn.paused ? actions.resume() : actions.pause())}
                    className="flex cursor-pointer items-center gap-1 rounded-xl bg-white/10 px-2.5 py-1.5 font-bold text-white hover:bg-white/20"
                    title="Duraklat/Devam (Space)"
                  >
                    {activeTurn.paused ? <Play className="h-3.5 w-3.5" /> : <Pause className="h-3.5 w-3.5" />}
                  </button>
                  <button
                    type="button"
                    onClick={() => void actions.undoLast()}
                    className="flex cursor-pointer items-center gap-1 rounded-xl bg-white/10 px-2.5 py-1.5 font-bold text-white hover:bg-white/20"
                    title="Geri Al (Z)"
                  >
                    <Undo2 className="h-3.5 w-3.5" />
                  </button>
                  <span className="h-5 w-px bg-white/15" />
                </>
              )}

              {!embeddedInHub && state.moderatorPin && (
                <span className="rounded-lg bg-slate-950/60 px-2.5 py-1 font-bold text-amber-200 tabular-nums">
                  PIN: <strong className="text-white">{state.moderatorPin}</strong>
                </span>
              )}

              {!embeddedInHub && (
                <button
                  type="button"
                  onClick={() => setQrOpen(true)}
                  className="cursor-pointer rounded-xl bg-white/10 p-1.5 text-slate-100 hover:bg-white/20"
                  title="Katılım QR Kodu"
                >
                  <QrCode className="h-4 w-4" />
                </button>
              )}
              <button
                type="button"
                onClick={() => setSettingsOpen(true)}
                className="cursor-pointer rounded-xl bg-white/10 p-1.5 text-slate-100 hover:bg-white/20"
                title="Ayarlar"
              >
                <Settings className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => setCardsOpen(true)}
                className="cursor-pointer rounded-xl bg-white/10 p-1.5 text-slate-100 hover:bg-white/20"
                title="Özel Kartlar"
              >
                <PlusSquare className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={toggleSfx}
                className="cursor-pointer rounded-xl bg-white/10 p-1.5 text-slate-100 hover:bg-white/20"
                title="Ses (M)"
              >
                {sfxOn ? <Volume2 className="h-4 w-4 text-emerald-300" /> : <VolumeX className="h-4 w-4 text-rose-300" />}
              </button>
              <button
                type="button"
                onClick={toggleMusic}
                className={`cursor-pointer rounded-xl bg-white/10 p-1.5 hover:bg-white/20 ${
                  musicOn ? 'text-amber-300' : 'text-slate-400'
                }`}
                title="Müzik"
              >
                <Music className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={toggleFullscreen}
                className="cursor-pointer rounded-xl bg-white/10 p-1.5 text-slate-100 hover:bg-white/20"
                title="Tam Ekran (F)"
              >
                {isFullscreen ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}
              </button>
              <button
                type="button"
                onClick={() => setResetOpen(true)}
                className="flex cursor-pointer items-center gap-1 rounded-xl bg-rose-500/20 px-2.5 py-1.5 font-extrabold text-rose-100 hover:bg-rose-500/35"
                title="Oyunu Sıfırla"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span>Sıfırla</span>
              </button>
              <button
                type="button"
                onClick={() => setBarVisible(false)}
                className="cursor-pointer rounded-xl bg-white/10 p-1.5 text-slate-300 hover:bg-white/20"
                title="Barı Gizle (H)"
              >
                <EyeOff className="h-4 w-4" />
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setBarVisible(true)}
              className="glass-soft cursor-pointer rounded-full px-3 py-1 text-[11px] font-bold text-slate-300 opacity-55 transition hover:opacity-100"
            >
              Kontrol Barını Göster (H)
            </button>
          )}
        </div>
      )}

      {/* ===== SETTINGS MODAL ===== */}
      {settingsOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4 backdrop-blur-sm">
          <div className="animate-pop-in glass-panel w-full max-w-md rounded-3xl p-5">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="font-display text-xl font-black text-white">Oyun Kuralları</h2>
              <button
                type="button"
                onClick={() => setSettingsOpen(false)}
                className="cursor-pointer rounded-xl bg-white/10 p-2 text-slate-200 hover:bg-white/20"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-4 text-sm">
              <SettingSlider
                label="Tur Süresi"
                value={`${state.settings.turnDuration} sn`}
                min={30}
                max={180}
                step={10}
                current={state.settings.turnDuration}
                onChange={(v) => void actions.updateSettings({ turnDuration: v })}
              />
              <SettingSlider
                label="Pas Hakkı"
                value={`${state.settings.passLimit}`}
                min={0}
                max={6}
                step={1}
                current={state.settings.passLimit}
                onChange={(v) => void actions.updateSettings({ passLimit: v })}
              />
              <SettingSlider
                label="Hedef Kare (Anında Zafer)"
                value={`${state.settings.targetScore} kare`}
                min={15}
                max={60}
                step={5}
                current={state.settings.targetScore}
                onChange={(v) => void actions.updateSettings({ targetScore: v })}
              />
              <SettingSlider
                label="Tabu Cezası"
                value={state.settings.tabooPenalty === 0 ? 'Ceza Yok' : `-${state.settings.tabooPenalty} adım`}
                min={0}
                max={3}
                step={1}
                current={state.settings.tabooPenalty}
                onChange={(v) => void actions.updateSettings({ tabooPenalty: v })}
              />

              <div className="flex items-center justify-between rounded-2xl bg-slate-900/65 px-4 py-3">
                <div>
                  <p className="font-bold text-white">🎩 Sadece Alın Bandı Modu (Heads Up)</p>
                  <p className="text-[11px] text-slate-400">
                    Her tur başından sonuna Alın Bandı olur (yasaklı kelime yok, eğme sensörü &amp; paparazzi açık)
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    void actions.updateSettings({
                      headbandOnlyMode: !state.settings.headbandOnlyMode,
                    })
                  }
                  className={`cursor-pointer rounded-full px-3.5 py-1.5 text-xs font-black transition ${
                    state.settings.headbandOnlyMode
                      ? 'bg-rose-500 text-white'
                      : 'bg-slate-700 text-slate-300'
                  }`}
                >
                  {state.settings.headbandOnlyMode ? 'Açık' : 'Kapalı'}
                </button>
              </div>

              <div className="flex items-center justify-between rounded-2xl bg-slate-900/65 px-4 py-3">
                <div>
                  <p className="font-bold text-white">Özel Yılbaşı Kareleri</p>
                  <p className="text-[11px] text-slate-400">2x Puan, +20sn, Pandomim, Tek Kelime, Alın Bandı</p>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    void actions.updateSettings({
                      specialTilesEnabled: !state.settings.specialTilesEnabled,
                    })
                  }
                  className={`cursor-pointer rounded-full px-3.5 py-1.5 text-xs font-black transition ${
                    state.settings.specialTilesEnabled
                      ? 'bg-emerald-400 text-slate-950'
                      : 'bg-slate-700 text-slate-300'
                  }`}
                >
                  {state.settings.specialTilesEnabled ? 'Açık' : 'Kapalı'}
                </button>
              </div>

              <div className="flex items-center justify-between rounded-2xl bg-slate-900/65 px-4 py-3">
                <div>
                  <p className="font-bold text-white">🌪️ Kaos Parti Modu (Sabotajlar)</p>
                  <p className="text-[11px] text-slate-400">Buzla, Ters, Fırtına, Karartma + Karşı Kalkan</p>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    void actions.updateSettings({
                      chaosModeEnabled: !state.settings.chaosModeEnabled,
                    })
                  }
                  className={`cursor-pointer rounded-full px-3.5 py-1.5 text-xs font-black transition ${
                    state.settings.chaosModeEnabled
                      ? 'bg-amber-400 text-slate-950'
                      : 'bg-slate-700 text-slate-300'
                  }`}
                >
                  {state.settings.chaosModeEnabled ? 'Açık' : 'Kapalı'}
                </button>
              </div>

              <div className="flex items-center justify-between rounded-2xl bg-slate-900/65 px-4 py-3">
                <div>
                  <p className="font-bold text-white">🌶️ Zor &amp; Komik Kelime Paketi</p>
                  <p className="text-[11px] text-slate-400">
                    +{state.hardFunnyCardCount} zor ve komik Türkçe kart (toplam {state.deckTotal})
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    void actions.updateSettings({
                      hardFunnyDeckEnabled: !state.settings.hardFunnyDeckEnabled,
                    })
                  }
                  className={`cursor-pointer rounded-full px-3.5 py-1.5 text-xs font-black transition ${
                    state.settings.hardFunnyDeckEnabled
                      ? 'bg-orange-400 text-slate-950'
                      : 'bg-slate-700 text-slate-300'
                  }`}
                >
                  {state.settings.hardFunnyDeckEnabled ? 'Açık' : 'Kapalı'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ===== QR POPUP ===== */}
      {!embeddedInHub && qrOpen && serverInfo && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4 backdrop-blur-sm">
          <div className="animate-pop-in glass-panel flex flex-col items-center rounded-3xl p-6 text-center">
            <h2 className="font-display mb-3 text-xl font-black text-white">Telefonla Katıl</h2>
            <div className="overflow-hidden rounded-2xl border-4 border-amber-200 bg-[#fffdf7] p-2">
              <img src={serverInfo.qrDataUrl} alt="QR" className="h-56 w-56" />
            </div>
            <p className="mt-3 font-display text-base font-black text-amber-200">{serverInfo.playUrl}</p>
            <button
              type="button"
              onClick={() => setQrOpen(false)}
              className="mt-4 cursor-pointer rounded-2xl bg-white/15 px-6 py-2 text-sm font-bold text-white hover:bg-white/25"
            >
              Kapat
            </button>
          </div>
        </div>
      )}

      {/* ===== CUSTOM CARDS MODAL ===== */}
      <CustomCardsModal
        open={cardsOpen}
        onClose={() => setCardsOpen(false)}
        roomCode={hubRoomCode}
        moderatorPin={hubHostPin || state.moderatorPin}
        onChanged={() => void refreshServerInfo()}
      />

      {/* ===== RESET GAME CONFIRMATION MODAL ===== */}
      {resetOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-4 backdrop-blur-sm">
          <div className="animate-pop-in glass-panel gold-rim w-full max-w-md space-y-4 rounded-3xl p-6 text-center">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-rose-500/20 text-rose-300">
              <RotateCcw className="h-6 w-6" />
            </div>
            <div>
              <h2 className="font-display text-2xl font-black text-white">Oyunu Sıfırla</h2>
              <p className="mt-1 text-xs font-semibold text-slate-300">
                Nasıl sıfırlamak istiyorsunuz?
              </p>
            </div>
            <div className="space-y-2.5">
              <button
                type="button"
                onClick={() => {
                  void actions.resetGame(false);
                  setResetOpen(false);
                }}
                className="w-full cursor-pointer rounded-2xl border border-amber-300/40 bg-amber-400/20 px-4 py-3 font-display text-sm font-black text-amber-100 transition hover:bg-amber-400/30"
              >
                🔄 Maçı Sıfırla (Oyuncular Kalsın)
                <span className="mt-0.5 block font-body text-[11px] font-semibold text-amber-200/80">
                  Skorlar 0&apos;lanır, deste karılır, bağlı oyuncular lobiye döner
                </span>
              </button>
              <button
                type="button"
                onClick={() => {
                  void actions.resetGame(true);
                  setResetOpen(false);
                }}
                className="w-full cursor-pointer rounded-2xl border border-rose-400/50 bg-rose-600/30 px-4 py-3 font-display text-sm font-black text-rose-100 transition hover:bg-rose-600/45"
              >
                🗑️ Tam Sıfırla (Oyuncuları da Temizle)
                <span className="mt-0.5 block font-body text-[11px] font-semibold text-rose-200/80">
                  Tüm telefonlar katılım ekranına döner, sıfırdan başlanır
                </span>
              </button>
              <button
                type="button"
                onClick={() => setResetOpen(false)}
                className="w-full cursor-pointer rounded-2xl bg-white/10 px-4 py-2.5 text-xs font-extrabold text-slate-200 hover:bg-white/20"
              >
                Vazgeç
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function FairyGarland() {
  const bulbs = [
    { x: 6, y: 12, c: '#fef08a', d: '0s' },
    { x: 14, y: 20, c: '#fb7185', d: '0.4s' },
    { x: 22, y: 14, c: '#34d399', d: '0.9s' },
    { x: 31, y: 22, c: '#38bdf8', d: '0.2s' },
    { x: 40, y: 13, c: '#fbbf24', d: '1.1s' },
    { x: 50, y: 21, c: '#f472b6', d: '0.6s' },
    { x: 60, y: 13, c: '#fef08a', d: '1.4s' },
    { x: 69, y: 22, c: '#34d399', d: '0.3s' },
    { x: 78, y: 14, c: '#fb7185', d: '0.8s' },
    { x: 86, y: 20, c: '#38bdf8', d: '1.2s' },
    { x: 94, y: 12, c: '#fbbf24', d: '0.5s' },
  ];
  return (
    <svg
      aria-hidden="true"
      className="pointer-events-none fixed inset-x-0 top-0 z-10 h-10 w-full opacity-90"
      viewBox="0 0 100 30"
      preserveAspectRatio="none"
    >
      <path
        d="M0 4 Q14 26 26 8 Q40 28 50 8 Q62 28 74 8 Q86 26 100 4"
        fill="none"
        stroke="rgba(15,23,42,0.75)"
        strokeWidth="0.6"
      />
      {bulbs.map((b, i) => (
        <g key={i} className="fairy-twinkle" style={{ animationDelay: b.d }}>
          <circle cx={b.x} cy={b.y} r="1.8" fill={b.c} opacity="0.28" />
          <circle cx={b.x} cy={b.y} r="0.65" fill={b.c} />
        </g>
      ))}
    </svg>
  );
}

function TeamScoreCard({
  team,
  targetScore,
  specialTiles,
  isActive,
  isModeratorTeam,
  activeRolePlayer,
  align,
  players,
}: {
  team: { id: TeamId; name: string; color: string; pawn: PawnType; score: number; pendingSpecial: string | null };
  targetScore: number;
  specialTiles: Array<{ index: number; type: keyof typeof SPECIAL_TILE_META }>;
  isActive: boolean;
  isModeratorTeam: boolean;
  activeRolePlayer: { id: string; name: string; avatar: string } | null;
  align: 'left' | 'right';
  players: Array<{ id: string; avatar: string; connected: boolean }>;
}) {
  const pct = Math.min(100, Math.round((team.score / Math.max(1, targetScore)) * 100));
  const pendingMeta =
    team.pendingSpecial && team.pendingSpecial in SPECIAL_TILE_META
      ? SPECIAL_TILE_META[team.pendingSpecial as keyof typeof SPECIAL_TILE_META]
      : null;

  const nextSpecial = specialTiles
    .filter((st) => st.index > team.score && st.index - team.score <= 4)
    .sort((a, b) => a.index - b.index)[0];

  return (
    <div
      className={`pointer-events-auto glass-panel min-w-[180px] max-w-[300px] flex-1 rounded-3xl px-4 py-3 transition-all sm:min-w-[230px] ${
        isActive ? 'gold-rim ring-2 ring-amber-300/90' : 'opacity-92'
      }`}
      style={{
        borderColor: isActive ? '#fde68a' : `${team.color}70`,
      }}
    >
      <div className={`flex items-center gap-3 ${align === 'right' ? 'flex-row-reverse text-right' : ''}`}>
        <div
          className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl text-2xl shadow-lg"
          style={{
            backgroundColor: `${team.color}45`,
            border: `2px solid ${team.color}`,
            boxShadow: isActive ? `0 0 18px ${team.color}88` : undefined,
          }}
        >
          {PAWN_META[team.pawn].emoji}
        </div>
        <div className="min-w-0 flex-1">
          <div className={`flex items-center gap-1.5 ${align === 'right' ? 'justify-end' : ''}`}>
            <span className="truncate font-display text-base font-black text-white sm:text-lg">
              {team.name}
            </span>
          </div>
          <div className={`flex flex-wrap items-center gap-1 text-[10px] font-extrabold ${align === 'right' ? 'justify-end' : ''}`}>
            {isActive && (
              <span className="rounded bg-emerald-400/25 px-1.5 py-0.5 text-emerald-200">
                🎤 {activeRolePlayer ? `${activeRolePlayer.avatar} ${activeRolePlayer.name}` : 'ANLATIYOR'}
              </span>
            )}
            {isModeratorTeam && (
              <span className="rounded bg-amber-400/25 px-1.5 py-0.5 text-amber-200">
                ⚖️ {activeRolePlayer ? `${activeRolePlayer.avatar} ${activeRolePlayer.name}` : 'MODERATÖR'}
              </span>
            )}
            {pendingMeta && (
              <span className="rounded bg-purple-400/30 px-1.5 py-0.5 text-purple-100">
                {pendingMeta.emoji} {pendingMeta.shortLabel}
              </span>
            )}
          </div>
        </div>
        <div className="shrink-0">
          <span
            key={team.score}
            className="animate-score-bump inline-block font-display text-3xl font-black text-white tabular-nums sm:text-4xl"
          >
            {team.score}
          </span>
          <span className="text-xs font-bold text-slate-400">/{targetScore}</span>
        </div>
      </div>

      {/* Progress bar with golden shimmer glide */}
      <div className="mt-2.5 h-2.5 w-full overflow-hidden rounded-full bg-slate-950/65 p-[1px]">
        <div
          className={`h-full rounded-full transition-all duration-500 ${isActive ? 'progress-shimmer' : ''}`}
          style={{
            width: `${pct}%`,
            backgroundImage: isActive
              ? `linear-gradient(90deg, ${team.color} 0%, #fde68a 45%, #ffffff 50%, #fde68a 55%, ${team.color} 100%)`
              : `linear-gradient(90deg, ${team.color}, #fde68a)`,
            boxShadow: `0 0 8px ${team.color}aa`,
          }}
        />
      </div>

      <div className={`mt-1.5 flex items-center justify-between gap-2 ${align === 'right' ? 'flex-row-reverse' : ''}`}>
        <div className="flex items-center gap-1">
          {players.slice(0, 6).map((p) => (
            <span
              key={p.id}
              className={`text-xs ${p.connected ? 'opacity-100' : 'opacity-35 grayscale'}`}
            >
              {p.avatar}
            </span>
          ))}
        </div>
        {nextSpecial && (
          <span className="rounded-full bg-amber-400/15 px-2 py-0.5 text-[9px] font-black text-amber-200">
            {SPECIAL_TILE_META[nextSpecial.type].emoji} {nextSpecial.index - team.score} adım sonra
          </span>
        )}
      </div>
    </div>
  );
}

function SettingSlider({
  label,
  value,
  min,
  max,
  step,
  current,
  onChange,
}: {
  label: string;
  value: string;
  min: number;
  max: number;
  step: number;
  current: number;
  onChange: (val: number) => void;
}) {
  return (
    <div className="rounded-2xl bg-slate-900/65 px-4 py-3">
      <div className="mb-1.5 flex items-center justify-between">
        <span className="font-bold text-slate-200">{label}</span>
        <span className="font-display text-base font-black text-amber-200 tabular-nums">{value}</span>
      </div>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={current}
        onChange={(e) => onChange(Number(e.target.value))}
        className="w-full cursor-pointer accent-amber-400"
      />
    </div>
  );
}
