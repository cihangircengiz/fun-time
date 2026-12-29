import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Bot,
  CheckCircle2,
  Clock,
  Crown,
  ExternalLink,
  Eye,
  EyeOff,
  FastForward,
  FlaskConical,
  HeartPulse,
  HelpCircle,
  Mic,
  MicOff,
  Moon,
  Music,
  Play,
  Plus,
  RefreshCw,
  RotateCcw,
  ShieldAlert,
  Sparkles,
  Sun,
  Trash2,
  Trophy,
  Volume2,
  VolumeX,
  X,
  Zap,
} from 'lucide-react';
import { PHASE_LABELS, ROLES, SURPRISE_EVENTS, type VoicePreset, type VoicePresetId } from '../../shared/constants';
import type { DisplayStateSnapshot } from '../../shared/types';
import { PHASE_MUSIC_LABELS } from '../audio/musicComposer';
import { soundEngine } from '../audio/soundEngine';
import { AvatarBadge } from './AvatarBadge';
import { NewYearCountdown } from './NewYearCountdown';
import { QrJoinCard } from './QrJoinCard';
import { VillageNewspaperCard } from './VillageNewspaperCard';
import { AvatarPreview3D } from '../three/AvatarPreview3D';

interface DisplayViewProps {
  snapshot: DisplayStateSnapshot;
  muted: boolean;
  musicMuted: boolean;
  audioUnlocked: boolean;
  voiceEnabled: boolean;
  voiceSpeaking: boolean;
  voicePresets: VoicePreset[];
  selectedVoicePresetId: VoicePresetId;
  onUnlockAudio: () => void;
  onToggleMute: () => void;
  onToggleMusic: () => void;
  onToggleVoice: () => void;
  onSelectVoicePreset: (id: VoicePresetId) => void;
  onTestVoice: () => void;
  onToggleSurpriseEvents: (enabled: boolean) => void;
  onNewYearMidnight: (year: number) => void;
  onAskOracle: () => void;
  onRegenerateNewspaper: () => void;
  onOpenRules: () => void;
  onCreateNewRoom: () => void;
  onStartGame: () => void;
  onStartSim8: (autoStart: boolean) => void;
  onClearBots: () => void;
  onExtendTimer: (seconds: number) => void;
  onSkipPhase: () => void;
  onResetLobby: () => void;
  onSetSimSpeed: (speed: 'normal' | 'fast') => void;
  onSetSimReveal: (revealAll: boolean) => void;
  onRunBotsNow: () => void;
  embeddedInHub?: boolean;
}

export function DisplayView({
  snapshot,
  muted,
  musicMuted,
  audioUnlocked,
  voiceEnabled,
  voiceSpeaking,
  voicePresets,
  selectedVoicePresetId,
  onUnlockAudio,
  onToggleMute,
  onToggleMusic,
  onToggleVoice,
  onSelectVoicePreset,
  onTestVoice,
  onToggleSurpriseEvents,
  onNewYearMidnight,
  onAskOracle,
  onRegenerateNewspaper,
  onOpenRules,
  onCreateNewRoom,
  onStartGame,
  onStartSim8,
  onClearBots,
  onExtendTimer,
  onSkipPhase,
  onResetLobby,
  onSetSimSpeed,
  onSetSimReveal,
  onRunBotsNow,
  embeddedInHub = false,
}: DisplayViewProps) {
  const [now, setNow] = useState(Date.now());
  const [simOpen, setSimOpen] = useState(false);
  const [voiceMenuOpen, setVoiceMenuOpen] = useState(false);
  const [hubDockSlot, setHubDockSlot] = useState<HTMLElement | null>(null);

  useEffect(() => {
    if (!embeddedInHub) {
      setHubDockSlot(null);
      return;
    }
    setHubDockSlot(document.getElementById('ft-hub-dock-slot'));
  }, [embeddedInHub]);

  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 300);
    return () => window.clearInterval(id);
  }, []);

  const alivePlayers = useMemo(
    () => snapshot.players.filter((p) => p.alive),
    [snapshot.players],
  );
  const hasBots = useMemo(
    () => snapshot.players.some((p) => p.isBot),
    [snapshot.players],
  );
  const canStart = snapshot.players.length >= 4;

  const secondsLeft = snapshot.phaseEndsAt
    ? Math.max(0, Math.ceil((snapshot.phaseEndsAt - now) / 1000))
    : null;
  const isUrgent = secondsLeft !== null && secondsLeft <= 10 && secondsLeft > 0;

  // Dramatic clockwork tick during the final 10 seconds of night / voting
  useEffect(() => {
    if (
      audioUnlocked &&
      isUrgent &&
      (snapshot.phase === 'day_voting' || snapshot.phase === 'night')
    ) {
      soundEngine.play('tick');
    }
  }, [audioUnlocked, isUrgent, secondsLeft, snapshot.phase]);

  const liveVoteTallies = useMemo(() => {
    const map: Record<string, number> = {};
    for (const p of snapshot.players) {
      if (!p.alive || !p.voteTarget) continue;
      const weight = p.mayorRevealed ? 2 : 1;
      map[p.voteTarget] = (map[p.voteTarget] ?? 0) + weight;
    }
    return map;
  }, [snapshot.players]);

  const maxLiveVote = useMemo(
    () => Math.max(1, ...Object.values(liveVoteTallies)),
    [liveVoteTallies],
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

  const recentHistory = useMemo(
    () => [...snapshot.history].reverse().slice(0, 6),
    [snapshot.history],
  );

  const nightPct =
    snapshot.nightProgress.totalActors > 0
      ? Math.round(
          (snapshot.nightProgress.lockedActors / snapshot.nightProgress.totalActors) * 100,
        )
      : 100;

  // Render dedicated fullscreen-3D TV Showcase Lobby when embedded in unified Fun-Time Hub
  const isEmbeddedShowcaseLobby = snapshot.phase === 'lobby' && embeddedInHub;

  return (
    <div
      className={
        isEmbeddedShowcaseLobby
          ? 'fixed inset-0 z-10 flex flex-col justify-between gap-2.5 overflow-hidden px-4 py-3 sm:px-6'
          : 'relative z-10 mx-auto flex min-h-screen w-full max-w-[1600px] flex-col gap-5 px-5 pb-24 pt-4 sm:px-8'
      }
    >
      {/* Portaled Game Controls inside unified HubDock */}
      {embeddedInHub && hubDockSlot && createPortal(
        <>
          {snapshot.phase !== 'lobby' && (
            <span className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full border border-white/15 bg-white/8 px-2.5 py-1 text-[11px] font-extrabold text-slate-100">
              {snapshot.phase === 'night' ? (
                <Moon className="h-3.5 w-3.5 text-sky-300" />
              ) : snapshot.phase === 'game_over' ? (
                <Trophy className="h-3.5 w-3.5 text-amber-300" />
              ) : (
                <Sun className="h-3.5 w-3.5 text-amber-300" />
              )}
              <span>{PHASE_LABELS[snapshot.phase]}</span>
              <span className="text-white/40">·</span>
              <span>T{snapshot.round}</span>
              <span className="text-white/40">·</span>
              <span>{alivePlayers.length}/{snapshot.players.length}</span>
            </span>
          )}

          {secondsLeft !== null && (
            secondsLeft === 0 && voiceSpeaking ? (
              <span className="inline-flex shrink-0 animate-pulse items-center gap-1 whitespace-nowrap rounded-full bg-violet-500/35 px-2.5 py-1 text-xs font-black text-violet-100 ring-1 ring-violet-300/70">
                <Mic className="h-3.5 w-3.5" />
                Spiker...
              </span>
            ) : (
              <span
                className={`inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full px-2.5 py-1 font-mono text-xs font-black ${
                  isUrgent
                    ? 'animate-heartbeat bg-red-500/35 text-red-100 ring-1 ring-red-400'
                    : 'bg-white/10 text-amber-200'
                }`}
              >
                <Clock className="h-3.5 w-3.5" />
                {secondsLeft}sn
              </span>
            )
          )}

          {snapshot.phase !== 'lobby' && snapshot.phase !== 'game_over' && (
            <>
              <button
                type="button"
                onClick={() => onExtendTimer(30)}
                className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full border border-white/15 bg-white/10 px-2.5 py-1 text-xs font-extrabold text-slate-100 transition hover:bg-white/20"
              >
                <Plus className="h-3.5 w-3.5" />
                30sn
              </button>
              <button
                type="button"
                onClick={onSkipPhase}
                className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full border border-amber-300/35 bg-amber-400/20 px-2.5 py-1 text-xs font-extrabold text-amber-200 transition hover:bg-amber-400/30"
              >
                <FastForward className="h-3.5 w-3.5" />
                Fazı Geç
              </button>
            </>
          )}

          {!audioUnlocked ? (
            <button
              type="button"
              onClick={onUnlockAudio}
              className="inline-flex shrink-0 animate-pulse items-center gap-1.5 whitespace-nowrap rounded-full border border-amber-300/60 bg-gradient-to-r from-amber-500/30 to-orange-500/30 px-2.5 py-1 text-xs font-extrabold text-amber-100 transition hover:brightness-110"
            >
              <Music className="h-3.5 w-3.5" />
              Müziği &amp; Sesleri Başlat
            </button>
          ) : (
            <button
              type="button"
              onClick={onToggleMusic}
              className={`inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border px-2.5 py-1 text-xs font-extrabold transition ${
                musicMuted
                  ? 'border-white/15 bg-white/8 text-slate-300 hover:bg-white/15'
                  : 'border-emerald-400/40 bg-emerald-500/20 text-emerald-100 hover:bg-emerald-500/30'
              }`}
              title={musicMuted ? 'Arka plan müziğini aç' : 'Arka plan müziğini kapat'}
            >
              <Music className="h-3.5 w-3.5" />
              <span>{musicMuted ? 'Müzik Kapalı' : PHASE_MUSIC_LABELS[snapshot.phase]}</span>
            </button>
          )}

          <div className="inline-flex shrink-0 overflow-hidden rounded-full border border-white/15 bg-white/10">
            <button
              type="button"
              onClick={onToggleVoice}
              className={`inline-flex items-center gap-1 whitespace-nowrap px-2.5 py-1 text-xs font-extrabold transition ${
                voiceEnabled
                  ? 'bg-amber-400/25 text-amber-100 hover:bg-amber-400/35'
                  : 'text-slate-300 hover:bg-white/15'
              }`}
              title="Türkçe Sesli Moderatörü aç/kapat"
            >
              {voiceEnabled ? <Mic className="h-3.5 w-3.5" /> : <MicOff className="h-3.5 w-3.5" />}
              Spiker
              {voiceEnabled && voiceSpeaking && (
                <span className="inline-block h-2 w-2 animate-pulse rounded-full bg-amber-300" />
              )}
            </button>
            <button
              type="button"
              onClick={() => setVoiceMenuOpen((v) => !v)}
              className="border-l border-white/15 px-2 py-1 text-[11px] font-bold text-slate-200 hover:bg-white/20"
              title="Spiker sesi seç"
            >
              ▾
            </button>
          </div>

          <button
            type="button"
            onClick={onToggleMute}
            className={`shrink-0 rounded-full p-1.5 transition ${
              muted
                ? 'bg-red-500/25 text-red-200 hover:bg-red-500/35'
                : 'bg-white/10 text-slate-100 hover:bg-white/20'
            }`}
            title={muted ? 'Ses efektlerini aç' : 'Ses efektlerini kapat'}
          >
            {muted ? <VolumeX className="h-3.5 w-3.5" /> : <Volume2 className="h-3.5 w-3.5" />}
          </button>
          <button
            type="button"
            onClick={onOpenRules}
            className="shrink-0 rounded-full bg-white/10 p-1.5 text-slate-100 transition hover:bg-white/20"
            title="Roller ve kurallar"
          >
            <HelpCircle className="h-3.5 w-3.5" />
          </button>
        </>,
        hubDockSlot,
      )}

      {/* Main Display Top Bar (Standalone only; inside Hub it moves into HubDock) */}
      {!embeddedInHub && (
      <header
        className={
          isEmbeddedShowcaseLobby
            ? 'glass-panel festive-border flex shrink-0 flex-wrap items-center justify-between gap-2.5 rounded-2xl px-4 py-2.5'
            : 'glass-panel festive-border flex flex-wrap items-center justify-between gap-3 rounded-3xl px-5 py-4 sm:px-6'
        }
      >
        <div className="flex items-center gap-3">
          <span className={isEmbeddedShowcaseLobby ? 'text-2xl' : 'text-4xl'}>🎄</span>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h1
                className={
                  isEmbeddedShowcaseLobby
                    ? 'text-lg font-black tracking-tight text-white sm:text-xl'
                    : 'text-2xl font-black tracking-tight text-white sm:text-3xl'
                }
              >
                Hırsız Köylü
              </h1>
              <span
                className={
                  isEmbeddedShowcaseLobby
                    ? 'rounded-full border border-amber-400/35 bg-amber-400/15 px-2.5 py-0.5 text-[11px] font-bold text-amber-200'
                    : 'rounded-full border border-amber-400/35 bg-amber-400/15 px-3 py-0.5 text-xs font-bold text-amber-200 sm:text-sm'
                }
              >
                Yılbaşı Moderatör Ekranı
              </span>
            </div>
            {!isEmbeddedShowcaseLobby && (
              <div className="mt-1 flex flex-wrap items-center gap-2 text-sm text-slate-300">
                <span className="inline-flex items-center gap-1.5 font-bold text-white">
                  {snapshot.phase === 'night' ? (
                    <Moon className="h-4 w-4 text-sky-300" />
                  ) : snapshot.phase === 'game_over' ? (
                    <Trophy className="h-4 w-4 text-amber-300" />
                  ) : (
                    <Sun className="h-4 w-4 text-amber-300" />
                  )}
                  {PHASE_LABELS[snapshot.phase]}
                </span>
                {snapshot.phase !== 'lobby' && (
                  <>
                    <span>•</span>
                    <span className="font-semibold">Tur {snapshot.round}</span>
                    <span>•</span>
                    <span className="font-semibold">
                      {alivePlayers.length}/{snapshot.players.length} Hayatta
                    </span>
                  </>
                )}
              </div>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Room Code Badge */}
          <div
            className={
              isEmbeddedShowcaseLobby
                ? 'rounded-xl border border-amber-400/40 bg-slate-950/65 px-3 py-1 text-center'
                : 'rounded-2xl border border-amber-400/40 bg-slate-950/65 px-4 py-1.5 text-center'
            }
          >
            <div className="text-[10px] font-bold uppercase tracking-widest text-amber-300">
              Oda Kodu
            </div>
            <div
              className={
                isEmbeddedShowcaseLobby
                  ? 'font-mono text-base font-black leading-tight tracking-widest text-white'
                  : 'font-mono text-2xl font-black leading-tight tracking-widest text-white sm:text-3xl'
              }
            >
              {snapshot.roomCode}
            </div>
          </div>

          {secondsLeft !== null && (
            secondsLeft === 0 && voiceSpeaking ? (
              <div className="inline-flex animate-pulse items-center gap-2 rounded-2xl bg-violet-500/35 px-4 py-2 text-lg font-black text-violet-100 ring-2 ring-violet-300/80 sm:text-2xl">
                <Mic className="h-5 w-5" />
                Spiker...
              </div>
            ) : (
              <div
                className={`inline-flex items-center gap-2 rounded-2xl px-4 py-2 font-mono text-2xl font-black sm:text-3xl ${
                  isUrgent
                    ? 'animate-heartbeat bg-red-500/35 text-red-100 ring-2 ring-red-400'
                    : 'bg-white/10 text-amber-200'
                }`}
              >
                <Clock className="h-6 w-6" />
                {secondsLeft}sn
              </div>
            )
          )}

          {snapshot.phase !== 'lobby' && snapshot.phase !== 'game_over' && (
            <>
              <button
                type="button"
                onClick={() => onExtendTimer(30)}
                className="inline-flex items-center gap-1.5 rounded-xl bg-white/10 px-3.5 py-2.5 text-sm font-semibold text-slate-100 hover:bg-white/20"
              >
                <Plus className="h-4 w-4" />
                30sn
              </button>
              <button
                type="button"
                onClick={onSkipPhase}
                className="inline-flex items-center gap-1.5 rounded-xl bg-amber-400/20 px-3.5 py-2.5 text-sm font-semibold text-amber-200 hover:bg-amber-400/30"
              >
                <FastForward className="h-4 w-4" />
                Fazı Geç
              </button>
            </>
          )}

          {snapshot.phase === 'lobby' && !embeddedInHub && (
            <button
              type="button"
              onClick={onCreateNewRoom}
              className="inline-flex items-center gap-1.5 rounded-xl bg-white/10 px-3.5 py-2.5 text-sm font-semibold text-slate-100 hover:bg-white/20"
              title="Yeni oda kodu oluştur"
            >
              <RefreshCw className="h-4 w-4" />
              Yeni Oda
            </button>
          )}

          {!audioUnlocked ? (
            <button
              type="button"
              onClick={onUnlockAudio}
              className="inline-flex animate-pulse items-center gap-2 rounded-xl border border-amber-300/60 bg-gradient-to-r from-amber-500/30 to-orange-500/30 px-3.5 py-2.5 text-sm font-extrabold text-amber-100 shadow-lg hover:brightness-110 active:scale-95"
            >
              <Music className="h-4 w-4" />
              Müziği & Sesleri Başlat
            </button>
          ) : (
            <button
              type="button"
              onClick={onToggleMusic}
              className={`inline-flex items-center gap-2 rounded-xl border px-3.5 py-2.5 text-sm font-semibold transition ${
                musicMuted
                  ? 'border-white/10 bg-white/5 text-slate-400 hover:bg-white/10'
                  : 'border-emerald-400/40 bg-emerald-500/15 text-emerald-100 hover:bg-emerald-500/25'
              }`}
              title={musicMuted ? 'Arka plan müziğini aç' : 'Arka plan müziğini kapat'}
            >
              {!musicMuted ? (
                <span className="inline-flex h-3.5 items-end gap-[2px]">
                  <span className="eq-bar bg-emerald-300" style={{ animationDelay: '0s' }} />
                  <span className="eq-bar bg-amber-300" style={{ animationDelay: '0.2s' }} />
                  <span className="eq-bar bg-sky-300" style={{ animationDelay: '0.4s' }} />
                </span>
              ) : (
                <Music className="h-4 w-4" />
              )}
              <span>{musicMuted ? 'Müzik Kapalı' : PHASE_MUSIC_LABELS[snapshot.phase]}</span>
            </button>
          )}

          {/* Voice Moderator toggle + picker */}
          <div className="relative">
            <div className="inline-flex overflow-hidden rounded-xl border border-white/15 bg-white/10">
              <button
                type="button"
                onClick={onToggleVoice}
                className={`inline-flex items-center gap-1.5 px-3.5 py-2.5 text-sm font-semibold transition ${
                  voiceEnabled
                    ? 'bg-amber-400/20 text-amber-100 hover:bg-amber-400/30'
                    : 'text-slate-400 hover:bg-white/10'
                }`}
                title="Türkçe Sesli Moderatörü aç/kapat"
              >
                {voiceEnabled ? <Mic className="h-4 w-4" /> : <MicOff className="h-4 w-4" />}
                Spiker
                {voiceEnabled && voiceSpeaking && (
                  <span className="inline-block h-2.5 w-2.5 animate-pulse rounded-full bg-amber-300 shadow-[0_0_8px_rgba(252,211,77,0.9)]" />
                )}
              </button>
              <button
                type="button"
                onClick={() => setVoiceMenuOpen((v) => !v)}
                className="border-l border-white/10 px-2.5 py-2.5 text-xs text-slate-200 hover:bg-white/15"
                title="Spiker sesi seç"
              >
                ▾
              </button>
            </div>
          </div>

          <button
            type="button"
            onClick={onToggleMute}
            className={`rounded-xl p-2.5 transition ${
              muted
                ? 'bg-red-500/20 text-red-200 hover:bg-red-500/30'
                : 'bg-white/10 text-slate-100 hover:bg-white/20'
            }`}
            title={muted ? 'Ses efektlerini aç' : 'Ses efektlerini kapat'}
          >
            {muted ? <VolumeX className="h-5 w-5" /> : <Volume2 className="h-5 w-5" />}
          </button>
          <button
            type="button"
            onClick={onOpenRules}
            className="rounded-xl bg-white/10 p-2.5 text-slate-100 hover:bg-white/20"
            title="Roller ve kurallar"
          >
            <HelpCircle className="h-5 w-5" />
          </button>
        </div>
      </header>
      )}

      {/* Floating Voice Selector Panel (outside header so it is never clipped) */}
      {voiceMenuOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/25"
          onClick={() => setVoiceMenuOpen(false)}
        >
          <div
            className={`glass-panel fixed right-4 ${embeddedInHub ? 'top-2' : 'top-20'} z-50 w-80 max-w-[calc(100vw-2rem)] space-y-2.5 rounded-2xl border border-amber-400/45 bg-slate-950/95 p-4 text-xs text-slate-100 shadow-2xl animate-pop-in`}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <span className="text-sm font-bold text-amber-200">🎙️ Nöral Türkçe Spiker</span>
              <button
                type="button"
                onClick={() => setVoiceMenuOpen(false)}
                className="rounded-full bg-white/10 p-1 hover:bg-white/20"
                aria-label="Kapat"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <p className="text-[11px] leading-relaxed text-slate-300">
              Stüdyo kalitesinde <strong>Microsoft Azure Nöral Türkçe</strong> seslendirme
              (AhmetNeural / EmelNeural).
            </p>
            <div className="space-y-1.5">
              {voicePresets.map((preset) => {
                const active = selectedVoicePresetId === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => onSelectVoicePreset(preset.id)}
                    className={`flex w-full items-center justify-between gap-2 rounded-xl border px-3 py-2 text-left transition ${
                      active
                        ? 'border-amber-400 bg-amber-400/20 text-amber-100'
                        : 'border-white/10 bg-white/5 text-slate-200 hover:bg-white/10'
                    }`}
                  >
                    <span className="flex min-w-0 items-center gap-2 font-medium">
                      <span className="text-base">{preset.emoji}</span>
                      <span className="truncate">{preset.label}</span>
                    </span>
                    <span className="shrink-0 rounded bg-emerald-500/25 px-1.5 py-0.5 text-[9px] font-bold text-emerald-200">
                      {preset.badge}
                    </span>
                  </button>
                );
              })}
            </div>
            <button
              type="button"
              onClick={onTestVoice}
              className="flex w-full items-center justify-center gap-1.5 rounded-xl bg-amber-400/25 px-3 py-2.5 font-bold text-amber-100 hover:bg-amber-400/35"
            >
              🔊 Sesi Test Et
            </button>
          </div>
        </div>
      )}

      {/* Live New Year's Countdown Strip (hidden when embedded in Fun-Time Hub) */}
      {!embeddedInHub && <NewYearCountdown onMidnight={onNewYearMidnight} />}

      {/* Active Surprise Event Banner */}
      {snapshot.activeSurpriseEvent &&
        snapshot.phase !== 'lobby' &&
        snapshot.phase !== 'game_over' && (
          <div className="flex items-center justify-center gap-3 rounded-2xl border border-sky-300/50 bg-gradient-to-r from-sky-900/80 via-indigo-900/80 to-sky-900/80 px-6 py-3.5 text-center text-base font-extrabold text-sky-100 shadow-lg backdrop-blur sm:text-xl">
            <span className="text-2xl">
              {SURPRISE_EVENTS[snapshot.activeSurpriseEvent].emoji}
            </span>
            <span>
              Yılbaşı Sürprizi: {SURPRISE_EVENTS[snapshot.activeSurpriseEvent].name} —{' '}
              <span className="font-semibold text-sky-100/90">
                {SURPRISE_EVENTS[snapshot.activeSurpriseEvent].shortDesc}
              </span>
            </span>
          </div>
        )}

      {/* Sessizlik Laneti Chaos Banner */}
      {snapshot.silencedPlayerName &&
        (snapshot.phase === 'morning_report' ||
          snapshot.phase === 'day_discussion' ||
          snapshot.phase === 'day_voting' ||
          snapshot.phase === 'day_defense') && (
          <div className="flex items-center justify-center gap-3 rounded-2xl border border-fuchsia-400/60 bg-gradient-to-r from-fuchsia-950/90 via-purple-950/90 to-fuchsia-950/90 px-6 py-3.5 text-center text-base font-extrabold text-fuchsia-100 shadow-lg backdrop-blur sm:text-xl animate-pop-in">
            <span className="text-2xl">🤐</span>
            <span>
              Sessizlik Laneti:{' '}
              <strong className="text-amber-200">{snapshot.silencedPlayerName}</strong> bu tur
              KONUŞAMAZ — sadece el-kol hareketi yapabilir!
            </span>
          </div>
        )}

      {/* PHASE: LOBBY (Embedded Fullscreen 3D Showcase) */}
      {isEmbeddedShowcaseLobby && (
        <div className="flex min-h-0 flex-1 flex-col justify-between gap-2.5">
          {/* Mood Pill Strip over Open 3D Winter Village */}
          <div className="pointer-events-none flex flex-wrap items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-sky-300/35 bg-slate-950/60 px-3 py-1 text-xs font-extrabold text-sky-100 backdrop-blur-md">
              ❄️ Canlı 3D Kış Köyü · {snapshot.players.length} Oyuncu
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-300/35 bg-slate-950/60 px-3 py-1 text-xs font-extrabold text-amber-100 backdrop-blur-md">
              🎭 Gizli Roller Telefonlarda · En az 4 Oyuncu
            </span>
          </div>

          {/* Open Scenic 3D Window */}
          <div className="pointer-events-none min-h-[140px] flex-1" aria-hidden="true" />

          {/* Bottom 2-Column Console: LEFT = Oyun Ayarları | RIGHT = Katılan Oyuncular */}
          <div className="grid grid-cols-1 gap-3 lg:grid-cols-12">
            {/* LEFT: Oyun Ayarları */}
            <div className="glass-panel flex flex-col justify-between gap-2.5 rounded-2xl border border-white/15 bg-slate-950/65 p-3.5 backdrop-blur-xl lg:col-span-6">
              <div className="flex items-center justify-between gap-2">
                <h2 className="flex items-center gap-1.5 text-sm font-black text-amber-200 sm:text-base">
                  <Sparkles className="h-4 w-4 text-amber-300" />
                  Oyun Ayarları
                </h2>
                <span className="text-[11px] font-semibold text-slate-300">
                  Herkesin telefonunda gizli rolü otomatik açılır.
                </span>
              </div>

              <button
                type="button"
                onClick={() => onToggleSurpriseEvents(!snapshot.surpriseEventsEnabled)}
                className={`flex w-full items-center justify-between rounded-xl border px-3.5 py-2.5 text-left text-xs transition ${
                  snapshot.surpriseEventsEnabled
                    ? 'border-sky-400/50 bg-sky-500/15 text-sky-100'
                    : 'border-white/10 bg-white/5 text-slate-300 hover:bg-white/10'
                }`}
              >
                <div>
                  <div className="font-extrabold">❄️🌫️🤐 Yılbaşı Sürpriz Olayları</div>
                  <div className="text-[11px] opacity-85">
                    Kar Fırtınası (gizli oy), Sisli Yılbaşı (gizli rol) veya Sessizlik Laneti!
                  </div>
                </div>
                <span
                  className={`shrink-0 rounded-full px-2.5 py-0.5 text-[11px] font-black ${
                    snapshot.surpriseEventsEnabled
                      ? 'bg-emerald-500/30 text-emerald-100'
                      : 'bg-white/10 text-slate-400'
                  }`}
                >
                  {snapshot.surpriseEventsEnabled ? 'AÇIK' : 'KAPALI'}
                </span>
              </button>

              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <button
                  type="button"
                  onClick={() => onStartSim8(true)}
                  className="flex items-center justify-center gap-1.5 rounded-xl border border-purple-400/45 bg-purple-500/20 px-3 py-2 text-xs font-extrabold text-purple-100 hover:bg-purple-500/30 active:scale-[0.98]"
                >
                  <Bot className="h-4 w-4 text-purple-300" />
                  8 Kişilik Simülasyon Başlat
                </button>
                {snapshot.players.length < 8 ? (
                  <button
                    type="button"
                    onClick={() => onStartSim8(false)}
                    className="flex items-center justify-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-3 py-2 text-xs font-bold text-slate-100 hover:bg-white/15 active:scale-[0.98]"
                  >
                    <Sparkles className="h-3.5 w-3.5 text-amber-300" />
                    8 Kişiye Bot Ekle (Lobide Kal)
                  </button>
                ) : hasBots ? (
                  <button
                    type="button"
                    onClick={onClearBots}
                    className="flex items-center justify-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-3 py-2 text-xs font-bold text-slate-100 hover:bg-white/15 active:scale-[0.98]"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Botları Temizle
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={onOpenRules}
                    className="flex items-center justify-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-3 py-2 text-xs font-bold text-slate-100 hover:bg-white/15"
                  >
                    <HelpCircle className="h-3.5 w-3.5 text-sky-300" />
                    Roller &amp; Kurallar
                  </button>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setVoiceMenuOpen((v) => !v)}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-amber-400/35 bg-amber-400/15 px-3 py-1.5 text-xs font-bold text-amber-100 hover:bg-amber-400/25"
                >
                  <Mic className="h-3.5 w-3.5" />
                  Spiker Sesi Seç
                </button>
                <button
                  type="button"
                  onClick={onOpenRules}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-3 py-1.5 text-xs font-bold text-slate-200 hover:bg-white/15"
                >
                  <HelpCircle className="h-3.5 w-3.5" />
                  Roller &amp; Kurallar
                </button>
                {hasBots && snapshot.players.length < 8 && (
                  <button
                    type="button"
                    onClick={onClearBots}
                    className="inline-flex items-center gap-1 rounded-xl border border-rose-400/30 bg-rose-500/15 px-2.5 py-1.5 text-xs font-bold text-rose-100 hover:bg-rose-500/25"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Botları Temizle
                  </button>
                )}
              </div>
            </div>

            {/* RIGHT: Katılan Oyuncular */}
            <div className="glass-panel flex flex-col gap-2.5 rounded-2xl border border-white/15 bg-slate-950/65 p-3.5 backdrop-blur-xl lg:col-span-6">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-sm font-black text-white sm:text-base">
                  Katılan Oyuncular ({snapshot.players.length}/16)
                </h2>
                {snapshot.simulation.enabled ? (
                  <span className="rounded-full border border-purple-400/40 bg-purple-500/20 px-2.5 py-0.5 text-[11px] font-bold text-purple-200">
                    🧪 Simülasyon Aktif
                  </span>
                ) : (
                  <span className="rounded-full border border-white/15 bg-white/5 px-2.5 py-0.5 text-[11px] font-bold text-slate-300">
                    En az 4 oyuncu
                  </span>
                )}
              </div>

              {snapshot.players.length === 0 ? (
                <div className="flex min-h-[112px] flex-1 flex-col items-center justify-center rounded-xl border border-dashed border-white/15 bg-white/5 px-4 py-4 text-center">
                  <div className="text-2xl">📱</div>
                  <div className="mt-1 text-sm font-extrabold text-white">Oyuncular bekleniyor...</div>
                  <p className="mt-0.5 text-xs text-slate-300">
                    Ana lobiden katılabilir veya soldan bot ekleyebilirsiniz.
                  </p>
                </div>
              ) : (
                <div className="grid max-h-[190px] content-start grid-cols-2 gap-2 overflow-y-auto pr-1 xl:grid-cols-3">
                  {snapshot.players.map((p) => (
                    <div
                      key={p.id}
                      className="flex items-center gap-2 rounded-xl border border-white/12 bg-white/5 px-2.5 py-1.5 animate-pop-in"
                    >
                      <AvatarBadge avatar={p.avatar} size={36} />
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-sm font-bold text-white">{p.name}</div>
                        <div className="mt-0.5 flex flex-wrap gap-1 text-[10px] font-bold">
                          {p.isBot ? (
                            <span className="rounded bg-purple-500/25 px-1.5 py-0.5 text-purple-200">
                              Bot
                            </span>
                          ) : p.connected ? (
                            <span className="rounded bg-emerald-500/20 px-1.5 py-0.5 text-emerald-200">
                              Bağlı
                            </span>
                          ) : (
                            <span className="rounded bg-slate-600/60 px-1.5 py-0.5 text-slate-300">
                              Çevrimdışı
                            </span>
                          )}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Slim Bottom Frosted Action Bar */}
          <footer className="glass-panel flex flex-wrap items-center justify-between gap-2.5 rounded-2xl border border-white/15 bg-slate-950/75 px-4 py-2.5 backdrop-blur-xl">
            <div className="flex flex-wrap items-center gap-2 text-xs font-extrabold text-slate-100">
              <span className="rounded-full border border-white/15 bg-white/10 px-3 py-1">
                👥 {snapshot.players.length} Oyuncu
              </span>
              <span className="rounded-full border border-white/15 bg-white/10 px-3 py-1">
                ❄️ Sürpriz: {snapshot.surpriseEventsEnabled ? 'Açık' : 'Kapalı'}
              </span>
              <span className="rounded-full border border-white/15 bg-white/10 px-3 py-1">
                🎙️ Spiker: {voiceEnabled ? 'Açık' : 'Kapalı'}
              </span>
            </div>

            <button
              type="button"
              disabled={!canStart}
              onClick={onStartGame}
              className="flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-500 px-6 py-2.5 text-sm font-black text-white shadow-lg shadow-emerald-900/50 transition hover:brightness-110 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-45 sm:text-base"
            >
              <Play className="h-5 w-5 fill-current" />
              {canStart
                ? `OYUNU BAŞLAT (${snapshot.players.length} Oyuncu)`
                : `EN AZ 4 OYUNCU (${snapshot.players.length}/4)`}
            </button>
          </footer>
        </div>
      )}

      {/* PHASE: LOBBY (Standalone non-embedded) */}
      {snapshot.phase === 'lobby' && !embeddedInHub && (
        <div className="grid flex-1 grid-cols-1 gap-5 lg:grid-cols-12">
          {/* Left: Prominent QR Join Card + Steps */}
          <div className="flex flex-col gap-4 lg:col-span-5">
            {!embeddedInHub && <QrJoinCard roomCode={snapshot.roomCode} large />}

            <div className="glass-panel space-y-3 rounded-3xl p-6">
              <div className="text-base font-extrabold text-amber-200 sm:text-lg">
                {embeddedInHub
                  ? 'Oyun Hazırlığı'
                  : 'Bu ekran oyunu yönetir — katılım telefondan!'}
              </div>
              {embeddedInHub ? (
                <ol className="space-y-2 text-base leading-relaxed text-slate-200 sm:text-lg">
                  <li>
                    <span className="mr-2 font-black text-amber-300">1.</span>
                    Herkesin telefonunda gizli rolü otomatik açılır.
                  </li>
                  <li>
                    <span className="mr-2 font-black text-amber-300">2.</span>
                    Eksik oyuncu varsa bot ekleyin veya <strong>8 Kişilik Simülasyon</strong> başlatın.
                  </li>
                  <li>
                    <span className="mr-2 font-black text-amber-300">3.</span>
                    Sürpriz yılbaşı olayları ve spiker sesini üst menüden ayarlayın.
                  </li>
                  <li>
                    <span className="mr-2 font-black text-amber-300">4.</span>
                    Hazırsanız sağdaki <strong>Oyunu Başlat</strong>&apos;a basın!
                  </li>
                </ol>
              ) : (
                <ol className="space-y-2 text-base leading-relaxed text-slate-200 sm:text-lg">
                  <li>
                    <span className="mr-2 font-black text-amber-300">1.</span>
                    Herkes aynı Wi-Fi ağına bağlansın.
                  </li>
                  <li>
                    <span className="mr-2 font-black text-amber-300">2.</span>
                    Telefon kamerasıyla yukarıdaki QR kodu okutsun.
                  </li>
                  <li>
                    <span className="mr-2 font-black text-amber-300">3.</span>
                    İsmini ve 3D yılbaşı karakterini seçip lobiye düşsün.
                  </li>
                  <li>
                    <span className="mr-2 font-black text-amber-300">4.</span>
                    Herkes gelince buradan <strong>Oyunu Başlat</strong>&apos;a basın!
                  </li>
                </ol>
              )}
            </div>
          </div>

          {/* Right: Live Players Roster + Host Actions */}
          <div className="glass-panel flex flex-col justify-between gap-5 rounded-3xl p-6 lg:col-span-7">
            <div>
              <div className="mb-4 flex items-center justify-between">
                <h2 className="text-xl font-extrabold text-white sm:text-2xl">
                  Katılan Oyuncular ({snapshot.players.length}/16)
                </h2>
                {snapshot.simulation.enabled && (
                  <span className="rounded-full border border-purple-400/40 bg-purple-500/20 px-3.5 py-1 text-sm font-bold text-purple-200">
                    🧪 Simülasyon Aktif
                  </span>
                )}
              </div>

              {snapshot.players.length === 0 ? (
                <div className="flex flex-col items-center justify-center rounded-3xl border border-dashed border-white/15 bg-white/5 px-6 py-16 text-center">
                  <div className="text-6xl animate-soft-float">📱</div>
                  <div className="mt-4 text-xl font-extrabold text-white">
                    Oyuncular bekleniyor...
                  </div>
                  <p className="mt-2 max-w-md text-base text-slate-300">
                    {embeddedInHub
                      ? 'Oyuncular ana lobiden katılabilir veya hemen denemek için aşağıdan '
                      : 'Soldaki QR kodu telefonlarla okutun veya hemen denemek için aşağıdan '}
                    <strong>8 Kişilik Simülasyon</strong> başlatın.
                  </p>
                </div>
              ) : (
                <div className="grid grid-cols-2 gap-3.5 sm:grid-cols-3">
                  {snapshot.players.map((p) => (
                    <div
                      key={p.id}
                      className="flex items-center gap-3.5 rounded-2xl border border-white/12 bg-white/5 p-3.5 animate-pop-in"
                    >
                      <AvatarBadge avatar={p.avatar} size={58} />
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-base font-bold text-white sm:text-lg">
                          {p.name}
                        </div>
                        <div className="mt-1 flex flex-wrap gap-1 text-xs font-semibold">
                          {p.isBot ? (
                            <span className="rounded bg-purple-500/25 px-2 py-0.5 text-purple-200">
                              Bot
                            </span>
                          ) : p.connected ? (
                            <span className="rounded bg-emerald-500/20 px-2 py-0.5 text-emerald-200">
                              Bağlı
                            </span>
                          ) : (
                            <span className="rounded bg-slate-600/60 px-2 py-0.5 text-slate-300">
                              Çevrimdışı
                            </span>
                          )}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="space-y-3 border-t border-white/10 pt-4">
              {/* Toggleable Surprise Events */}
              <button
                type="button"
                onClick={() => onToggleSurpriseEvents(!snapshot.surpriseEventsEnabled)}
                className={`flex w-full items-center justify-between rounded-2xl border px-4 py-3 text-left text-sm transition ${
                  snapshot.surpriseEventsEnabled
                    ? 'border-sky-400/50 bg-sky-500/15 text-sky-100'
                    : 'border-white/10 bg-white/5 text-slate-300 hover:bg-white/10'
                }`}
              >
                <div>
                  <div className="font-bold">❄️🌫️🤐 Yılbaşı Sürpriz Olayları</div>
                  <div className="text-xs opacity-85">
                    Kar Fırtınası (gizli oy), Sisli Yılbaşı (gizli rol) veya Sessizlik Laneti!
                  </div>
                </div>
                <span
                  className={`shrink-0 rounded-full px-3 py-1 text-xs font-extrabold ${
                    snapshot.surpriseEventsEnabled
                      ? 'bg-emerald-500/30 text-emerald-100'
                      : 'bg-white/10 text-slate-400'
                  }`}
                >
                  {snapshot.surpriseEventsEnabled ? 'AÇIK' : 'KAPALI'}
                </span>
              </button>

              <button
                type="button"
                disabled={!canStart}
                onClick={onStartGame}
                className="flex w-full items-center justify-center gap-2.5 rounded-2xl bg-gradient-to-r from-emerald-500 to-teal-500 px-6 py-5 text-lg font-extrabold text-white shadow-xl shadow-emerald-950/50 transition hover:brightness-110 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-40 sm:text-xl"
              >
                <Play className="h-6 w-6 fill-current" />
                {canStart
                  ? `Oyunu Başlat (${snapshot.players.length} Oyuncu)`
                  : `En az 4 oyuncu bekleniyor (${snapshot.players.length}/4)`}
              </button>

              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                <button
                  type="button"
                  onClick={() => onStartSim8(true)}
                  className="flex items-center justify-center gap-2 rounded-xl border border-purple-400/45 bg-purple-500/20 px-4 py-3 text-sm font-bold text-purple-100 hover:bg-purple-500/30 active:scale-[0.98]"
                >
                  <Bot className="h-4 w-4 text-purple-300" />
                  8 Kişilik Simülasyon Başlat
                </button>
                {snapshot.players.length < 8 ? (
                  <button
                    type="button"
                    onClick={() => onStartSim8(false)}
                    className="flex items-center justify-center gap-2 rounded-xl border border-white/15 bg-white/5 px-4 py-3 text-sm font-semibold text-slate-200 hover:bg-white/15 active:scale-[0.98]"
                  >
                    <Sparkles className="h-4 w-4 text-amber-300" />
                    8 Kişiye Bot Ekle (Lobide Kal)
                  </button>
                ) : hasBots ? (
                  <button
                    type="button"
                    onClick={onClearBots}
                    className="flex items-center justify-center gap-2 rounded-xl border border-white/15 bg-white/5 px-4 py-3 text-sm font-semibold text-slate-200 hover:bg-white/15 active:scale-[0.98]"
                  >
                    <Trash2 className="h-4 w-4" />
                    Botları Temizle
                  </button>
                ) : null}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* PHASE: ROLE REVEAL */}
      {snapshot.phase === 'role_reveal' && (
        <div className="glass-panel flex flex-1 flex-col items-center justify-center gap-7 rounded-3xl p-8 text-center animate-pop-in">
          <div className="text-7xl animate-soft-float">📱</div>
          <div>
            <h2 className="text-4xl font-black text-white sm:text-5xl">
              Gizli Roller Telefonlara Gönderildi!
            </h2>
            <p className="mt-3 text-lg text-slate-200 sm:text-xl">
              Herkes kendi telefonuna gizlice baksın ve{' '}
              <strong className="text-amber-300">&ldquo;Rolümü Gördüm / Hazırım&rdquo;</strong> desin.
            </p>
          </div>

          <div className="grid w-full max-w-5xl grid-cols-2 gap-4 sm:grid-cols-4">
            {snapshot.players.map((p) => (
              <div
                key={p.id}
                className={`flex flex-col items-center gap-2.5 rounded-2xl border p-5 transition ${
                  p.ready
                    ? 'border-emerald-400/55 bg-emerald-500/20'
                    : 'border-white/12 bg-white/5'
                }`}
              >
                <AvatarBadge avatar={p.avatar} size={72} />
                <div className="truncate text-lg font-bold text-white">{p.name}</div>
                <div
                  className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-sm font-bold ${
                    p.ready
                      ? 'bg-emerald-500/30 text-emerald-100'
                      : 'bg-white/10 text-slate-300'
                  }`}
                >
                  {p.ready ? (
                    <>
                      <CheckCircle2 className="h-4 w-4" />
                      Hazır
                    </>
                  ) : (
                    'Bakıyor...'
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* PHASE: NIGHT — positioned cleanly low so the 3D moon, aurora & sleeping avatars shine! */}
      {snapshot.phase === 'night' && (
        <div className="flex flex-1 flex-col items-center justify-end pb-4 text-center animate-pop-in">
          <div className="glass-panel festive-border w-full max-w-2xl space-y-5 rounded-3xl p-7">
            <div className="flex items-center justify-center gap-4">
              <span className="text-5xl animate-soft-float">🌙</span>
              <div className="text-left">
                <h2 className="text-3xl font-black text-sky-100 sm:text-4xl">
                  Gece Çöktü — Köy Uyuyor...
                </h2>
                <p className="mt-1 text-base text-slate-300">
                  Herkes telefonunu eline alsın ve gizli gece seçimini onaylasın!
                </p>
              </div>
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between text-base font-bold text-sky-200">
                <span>Gece Seçimleri</span>
                <span>
                  {snapshot.nightProgress.lockedActors}/{snapshot.nightProgress.totalActors}{' '}
                  Tamamlandı
                </span>
              </div>
              <div className="h-4 w-full overflow-hidden rounded-full bg-slate-900/70">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-sky-400 via-indigo-400 to-purple-400 transition-all duration-500"
                  style={{ width: `${nightPct}%` }}
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-center gap-2">
              {alivePlayers.map((p) => (
                <div
                  key={p.id}
                  className={`inline-flex items-center gap-2 rounded-full border px-3 py-1.5 text-sm font-semibold transition sm:text-base ${
                    p.nightReady
                      ? 'border-emerald-400/55 bg-emerald-500/20 text-emerald-100'
                      : 'border-white/10 bg-white/5 text-slate-200'
                  }`}
                >
                  <AvatarBadge avatar={p.avatar} size={24} mayor={p.mayorRevealed} />
                  <span>{p.name}</span>
                  {p.nightReady && <CheckCircle2 className="h-4 w-4 text-emerald-300" />}
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* PHASE: MORNING REPORT */}
      {snapshot.phase === 'morning_report' && snapshot.morningReport && (
        <div className="flex flex-1 items-center justify-center animate-pop-in">
          <div className="glass-panel festive-border w-full max-w-4xl space-y-6 rounded-3xl p-8 text-center sm:p-10">
            <div className="text-base font-bold uppercase tracking-widest text-amber-200">
              {snapshot.morningReport.round}. Gün Doğdu
            </div>

            {snapshot.morningReport.killedPlayerName ? (
              <>
                {(() => {
                  const victim = snapshot.players.find(
                    (p) => p.id === snapshot.morningReport?.killedPlayerId,
                  );
                  return victim ? (
                    <div className="flex justify-center">
                      <AvatarBadge avatar={victim.avatar} size={136} dead />
                    </div>
                  ) : (
                    <div className="text-7xl">💀</div>
                  );
                })()}
                <h2 className="text-4xl font-black text-red-200 sm:text-6xl">
                  {snapshot.morningReport.killedPlayerName} Öldürüldü!
                </h2>
                {snapshot.morningReport.roleHiddenByFog ? (
                  <div className="inline-flex items-center gap-2.5 rounded-full border border-slate-300/35 bg-slate-800/75 px-7 py-2.5 text-xl font-extrabold text-slate-100 sm:text-2xl">
                    <span>🌫️</span>
                    <span>Rolü: Sis Yüzünden Belirsiz</span>
                  </div>
                ) : snapshot.morningReport.killedPlayerRole ? (
                  <div className="inline-flex items-center gap-2.5 rounded-full border border-white/25 bg-white/10 px-7 py-2.5 text-xl font-extrabold text-white sm:text-2xl">
                    <span>{ROLES[snapshot.morningReport.killedPlayerRole].emoji}</span>
                    <span>Rolü: {ROLES[snapshot.morningReport.killedPlayerRole].name}</span>
                  </div>
                ) : null}

                {snapshot.morningReport.killedPlayerLastWill && (
                  <div className="mx-auto max-w-3xl rounded-2xl border border-amber-300/55 bg-amber-100/10 p-5 text-left shadow-inner">
                    <div className="mb-1.5 text-sm font-extrabold uppercase tracking-wider text-amber-300">
                      📜 {snapshot.morningReport.killedPlayerName}&apos;in Son Sözü
                    </div>
                    <p className="text-xl font-semibold italic leading-relaxed text-amber-50 sm:text-2xl">
                      &ldquo;{snapshot.morningReport.killedPlayerLastWill}&rdquo;
                    </p>
                  </div>
                )}

                {snapshot.morningReport.eliminationDare && (
                  <div className="mx-auto max-w-3xl rounded-2xl border border-pink-400/55 bg-pink-500/15 p-5 text-left">
                    <div className="mb-1.5 text-sm font-extrabold uppercase tracking-wider text-pink-200">
                      🥂 {snapshot.morningReport.killedPlayerName}&apos;in Yılbaşı Veda Görevi
                    </div>
                    <p className="text-xl font-bold text-white sm:text-2xl">
                      {snapshot.morningReport.eliminationDare}
                    </p>
                  </div>
                )}
              </>
            ) : snapshot.morningReport.savedByDoctor ? (
              <>
                <HeartPulse className="mx-auto h-24 w-24 text-emerald-300" />
                <h2 className="text-4xl font-black text-emerald-200 sm:text-6xl">
                  Mucize! Kimse Ölmedi!
                </h2>
                <p className="text-xl text-slate-100 sm:text-2xl">
                  Gece bir saldırı oldu ancak <strong>Doktor</strong> zamanında yetişip kurtardı!
                </p>
              </>
            ) : (
              <>
                <Sparkles className="mx-auto h-24 w-24 text-amber-200" />
                <h2 className="text-4xl font-black text-white sm:text-6xl">Sakin Bir Gece</h2>
                <p className="text-xl text-slate-200 sm:text-2xl">
                  Bu gece köyde kimse ölmedi. Tartışmaya hazırlanın!
                </p>
              </>
            )}
          </div>
        </div>
      )}

      {/* PHASE: DAY DISCUSSION */}
      {snapshot.phase === 'day_discussion' && (
        <div className="flex flex-1 flex-col gap-5 animate-pop-in">
          {/* Full-width AI Köy Kahini Hero Banner */}
          <section className="glass-panel animate-shimmer-card animate-card-enter rounded-3xl border-2 border-violet-300/65 bg-gradient-to-r from-violet-950/90 via-indigo-950/88 to-fuchsia-950/85 p-5 shadow-[0_0_55px_rgba(167,139,250,0.28)] sm:p-7">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2.5">
                <span className="inline-flex items-center gap-2 text-sm font-black uppercase tracking-widest text-violet-200 sm:text-base">
                  🔮 AI Köy Kahini
                </span>
                <span className="hidden rounded-full border border-violet-300/35 bg-violet-400/15 px-3 py-0.5 text-xs font-bold text-violet-100 sm:inline-flex">
                  Canlı Analiz
                </span>
              </div>
              <button
                type="button"
                disabled={snapshot.oracleLoading}
                onClick={onAskOracle}
                className="inline-flex items-center gap-2 rounded-full border border-amber-300/55 bg-amber-400/25 px-4 py-2 text-sm font-extrabold text-amber-100 shadow-lg transition hover:bg-amber-400/35 active:scale-95 disabled:opacity-50"
              >
                <Sparkles className="h-4 w-4" />
                {snapshot.oracleLoading ? 'Düşünüyor...' : '✨ Yeni Kehanet'}
              </button>
            </div>
            <div className="mt-3">
              {snapshot.oracleLoading && !snapshot.oracleComment ? (
                <p className="text-xl font-semibold italic text-violet-100/85 animate-pulse sm:text-2xl lg:text-3xl">
                  Küre ısınıyor, dedikodular ve şüpheler taranıyor...
                </p>
              ) : snapshot.oracleComment ? (
                <p
                  key={snapshot.oracleComment.id}
                  className="text-xl font-bold leading-snug text-white drop-shadow animate-card-enter sm:text-2xl lg:text-3xl"
                >
                  &ldquo;{snapshot.oracleComment.text}&rdquo;
                </p>
              ) : (
                <p className="text-lg font-medium text-violet-100/85 sm:text-2xl">
                  Tartışmayı kızıştırmak için sağ üstten <strong>Yeni Kehanet</strong> iste!
                </p>
              )}
            </div>
          </section>

          <div className="grid flex-1 grid-cols-1 gap-5 lg:grid-cols-12">
            {/* Left: Large Player Roster */}
            <div className="glass-panel space-y-4 rounded-3xl p-6 lg:col-span-7">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-3xl font-black text-white sm:text-4xl">
                    🗣️ Gündüz Tartışması
                  </h2>
                  <p className="mt-1 text-sm text-slate-300 sm:text-base">
                    Şüphelendiğin kişiye telefonundan{' '}
                    <strong className="text-red-300">🎯 spot ışığı</strong> yolla! Hazır olunca onay ver.
                  </p>
                </div>
                <span className="rounded-full border border-emerald-400/45 bg-emerald-500/20 px-4 py-1.5 text-sm font-extrabold text-emerald-100 sm:text-base">
                  Hazır: {alivePlayers.filter((p) => p.ready).length}/{alivePlayers.length}
                </span>
              </div>

              <div className="grid grid-cols-2 gap-3.5 sm:grid-cols-3">
                {snapshot.players.map((p) => {
                  const accuseCount = snapshot.accusations[p.id] ?? 0;
                  const isMostAccused = snapshot.mostAccusedPlayerId === p.id && p.alive;
                  const isSilenced = snapshot.silencedPlayerId === p.id && p.alive;
                  return (
                    <div
                      key={p.id}
                      className={`relative flex flex-col items-center gap-2.5 rounded-2xl border p-4 text-center transition ${
                        !p.alive
                          ? 'border-white/5 bg-slate-900/50 opacity-55'
                          : isMostAccused
                            ? 'animate-heartbeat border-red-400 bg-red-500/20 ring-2 ring-red-400/65 shadow-lg'
                            : p.mayorRevealed
                              ? 'border-amber-400/60 bg-amber-500/15 shadow-lg'
                              : p.ready
                                ? 'border-emerald-400/50 bg-emerald-500/15'
                                : 'border-white/12 bg-white/5'
                      }`}
                    >
                      {accuseCount > 0 && p.alive && (
                        <span className="absolute right-2 top-2 rounded-full bg-red-500 px-2.5 py-1 text-sm font-black text-white shadow-lg">
                          🎯 {accuseCount}
                        </span>
                      )}
                      {isSilenced && (
                        <span
                          className="absolute left-2 top-2 rounded-full bg-fuchsia-600 px-2 py-0.5 text-sm font-bold text-white shadow"
                          title="Sessizlik Laneti"
                        >
                          🤐
                        </span>
                      )}
                      <AvatarBadge
                        avatar={p.avatar}
                        size={70}
                        dead={!p.alive}
                        mayor={p.mayorRevealed}
                      />
                      <div className="w-full truncate text-lg font-extrabold text-white sm:text-xl">
                        {p.name}
                      </div>
                      {isMostAccused && (
                        <span className="rounded-full bg-red-500/40 px-2.5 py-0.5 text-xs font-extrabold uppercase tracking-wide text-red-100">
                          🚨 Baş Şüpheli
                        </span>
                      )}
                      {p.revealedRole ? (
                        <span
                          className={`rounded-full border px-2.5 py-0.5 text-xs font-bold sm:text-sm ${ROLES[p.revealedRole].badgeClass}`}
                        >
                          {ROLES[p.revealedRole].emoji} {ROLES[p.revealedRole].name}
                        </span>
                      ) : p.alive && p.ready ? (
                        <span className="text-xs font-bold text-emerald-300 sm:text-sm">
                          ✓ Oylamaya Hazır
                        </span>
                      ) : (
                        <span className="text-xs font-semibold text-slate-400 sm:text-sm">
                          {p.alive ? 'Tartışıyor' : 'Elendi'}
                        </span>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Right: Dedicated TV Broadcast Feed for Gossip & Whispers + Recent History */}
            <aside className="glass-panel flex flex-col gap-4 rounded-3xl p-6 lg:col-span-5">
              <div className="flex items-center justify-between gap-2 border-b border-white/10 pb-3">
                <h3 className="text-lg font-black text-pink-200 sm:text-xl">
                  🗣️ Köy Dedikodusu &amp; 👻 Fısıltılar
                </h3>
                {snapshot.whispers.length > 0 && (
                  <span className="rounded-full bg-pink-500/25 px-2.5 py-0.5 text-xs font-extrabold text-pink-100">
                    {snapshot.whispers.length} mesaj
                  </span>
                )}
              </div>

              {snapshot.whispers.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-white/15 bg-white/5 px-5 py-8 text-center text-base text-slate-300">
                  Telefondan anonim dedikodu veya hayalet fısıltısı gönderildiğinde burada dev ekranda belirir!
                </div>
              ) : (
                <div className="max-h-[460px] space-y-3 overflow-y-auto pr-1">
                  {[...snapshot.whispers].reverse().slice(0, 8).map((w, idx) => {
                    const isNewest = idx === 0;
                    const cardTone = w.fromOracle
                      ? isNewest
                        ? 'border-2 border-violet-300 bg-violet-950/85 text-violet-50 shadow-[0_0_28px_rgba(167,139,250,0.35)]'
                        : 'border border-violet-400/50 bg-violet-950/60 text-violet-100'
                      : w.fromGhost
                        ? isNewest
                          ? 'border-2 border-purple-300 bg-purple-950/85 text-purple-50 shadow-[0_0_28px_rgba(192,132,252,0.35)]'
                          : 'border border-purple-400/45 bg-purple-950/60 text-purple-100'
                        : isNewest
                          ? 'border-2 border-amber-300 bg-amber-950/75 text-amber-50 shadow-[0_0_28px_rgba(251,191,36,0.3)]'
                          : 'border border-amber-400/40 bg-amber-950/50 text-amber-100';
                    const badgeTone = w.fromOracle
                      ? 'bg-violet-500/35 text-violet-100'
                      : w.fromGhost
                        ? 'bg-purple-500/35 text-purple-100'
                        : 'bg-amber-500/30 text-amber-100';
                    return (
                      <div
                        key={w.id}
                        className={`rounded-2xl px-4 py-3.5 ${cardTone} ${isNewest ? 'animate-card-enter' : ''}`}
                      >
                        <div className="mb-1.5 flex items-center justify-between gap-2">
                          <span
                            className={`rounded-full px-2.5 py-0.5 text-xs font-black uppercase tracking-wider ${badgeTone}`}
                          >
                            {w.fromOracle
                              ? '🔮 AI KAHİN'
                              : w.fromGhost
                                ? '👻 HAYALETTEN FISILTI'
                                : '🗣️ KÖY DEDİKODUSU'}
                          </span>
                          {isNewest && (
                            <span className="rounded-full bg-white/15 px-2 py-0.5 text-[11px] font-extrabold text-amber-200">
                              ✨ YENİ
                            </span>
                          )}
                        </div>
                        <p className="text-base font-bold leading-snug sm:text-xl">
                          &ldquo;{w.text}&rdquo;
                        </p>
                      </div>
                    );
                  })}
                </div>
              )}

              <div className="mt-auto space-y-2 border-t border-white/10 pt-3">
                <h4 className="text-sm font-extrabold uppercase tracking-wider text-amber-200">
                  Son Olaylar
                </h4>
                <div className="space-y-1.5 text-sm text-slate-200 sm:text-base">
                  {recentHistory.slice(0, 4).map((h) => (
                    <div key={h.id} className="rounded-xl bg-white/5 px-3.5 py-2 leading-snug">
                      {h.text}
                    </div>
                  ))}
                </div>
              </div>
            </aside>
          </div>
        </div>
      )}

      {/* PHASE: DAY VOTING */}
      {snapshot.phase === 'day_voting' && (
        <div className="flex flex-1 flex-col gap-4 animate-pop-in">
          {/* Compact Latest Whisper Ticker for Voting Phase */}
          {snapshot.whispers.length > 0 && (() => {
            const latest = snapshot.whispers[snapshot.whispers.length - 1];
            const tickerTone = latest.fromOracle
              ? 'border-violet-300/60 bg-violet-950/80 text-violet-100'
              : latest.fromGhost
                ? 'border-purple-300/60 bg-purple-950/80 text-purple-100'
                : 'border-amber-300/60 bg-amber-950/75 text-amber-100';
            return (
              <div
                key={latest.id}
                className={`animate-card-enter flex flex-wrap items-center gap-3 rounded-2xl border px-5 py-3 shadow-lg backdrop-blur ${tickerTone}`}
              >
                <span className="shrink-0 rounded-full bg-white/15 px-3 py-1 text-xs font-black uppercase tracking-wider">
                  {latest.fromOracle
                    ? '🔮 AI KAHİN'
                    : latest.fromGhost
                      ? '👻 HAYALETTEN FISILTI'
                      : '🗣️ KÖY DEDİKODUSU'}
                </span>
                <p className="min-w-0 flex-1 text-base font-bold leading-snug sm:text-xl">
                  &ldquo;{latest.text}&rdquo;
                </p>
              </div>
            );
          })()}

          <div className="glass-panel flex-1 space-y-5 rounded-3xl p-6 sm:p-7">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-3xl font-black text-white sm:text-4xl">
                  ⚖️ Canlı Oylama Tablosu
                </h2>
                <p className="mt-1 text-sm text-slate-300 sm:text-base">
                  Telefonlardan oylar kullanılıyor. Eşitlikte kimse asılmaz; açıklanmış Başkanın oyu{' '}
                  <strong className="text-amber-300">2 sayılır</strong>.
                </p>
              </div>
              <span className="rounded-full border border-red-400/45 bg-red-500/20 px-5 py-2 text-base font-extrabold text-red-100 sm:text-lg">
                Oy: {alivePlayers.filter((p) => p.hasVoted).length}/{alivePlayers.length}
              </span>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {alivePlayers.map((p) => {
                const count = liveVoteTallies[p.id] ?? 0;
                const pct = count > 0 ? Math.round((count / maxLiveVote) * 100) : 0;
                return (
                  <div
                    key={p.id}
                    className="space-y-2.5 rounded-2xl border border-white/12 bg-white/5 p-4"
                  >
                    <div className="flex items-center justify-between gap-3">
                      <div className="flex min-w-0 items-center gap-3">
                        <AvatarBadge avatar={p.avatar} size={58} mayor={p.mayorRevealed} />
                        <div className="min-w-0">
                          <div className="truncate text-xl font-extrabold text-white">
                            {p.name}
                          </div>
                          <div className="text-sm text-slate-300">
                            {p.mayorRevealed ? (
                              <span className="inline-flex items-center gap-1 font-bold text-amber-300">
                                <Crown className="h-4 w-4" /> Başkan (2 Oy)
                              </span>
                            ) : p.hasVoted ? (
                              <span className="font-semibold text-emerald-300">✓ Oy kullandı</span>
                            ) : (
                              'Bekleniyor...'
                            )}
                          </div>
                        </div>
                      </div>
                      <div
                        className={`flex h-11 min-w-11 items-center justify-center rounded-full px-2.5 text-xl font-black ${
                          snapshot.hiddenLiveVotes
                            ? 'bg-sky-500/30 text-sky-100'
                            : count > 0
                              ? 'bg-red-500 text-white shadow-lg'
                              : 'bg-white/10 text-slate-400'
                        }`}
                      >
                        {snapshot.hiddenLiveVotes ? '❄️?' : count}
                      </div>
                    </div>
                    <div className="h-3 w-full overflow-hidden rounded-full bg-slate-900/70">
                      <div
                        className={`h-full rounded-full transition-all duration-300 ${
                          snapshot.hiddenLiveVotes
                            ? 'bg-gradient-to-r from-sky-400/40 to-indigo-400/40'
                            : 'bg-gradient-to-r from-red-500 to-orange-400'
                        }`}
                        style={{ width: snapshot.hiddenLiveVotes ? '100%' : `${pct}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="flex items-center justify-between rounded-2xl border border-sky-400/30 bg-sky-500/12 px-5 py-3.5 text-lg font-bold text-sky-100 sm:text-xl">
              <span>⏭️ Pas (Kimseyi Asma)</span>
              <span className="rounded-full bg-sky-500/35 px-4 py-1 font-mono text-xl font-black">
                {snapshot.hiddenLiveVotes ? '❄️?' : (liveVoteTallies.skip ?? 0)}
              </span>
            </div>
          </div>
        </div>
      )}

      {/* PHASE: DAY DEFENSE (15-second Sanık Kürsüsü) */}
      {snapshot.phase === 'day_defense' && snapshot.defenseState && (
        <div className="flex flex-1 items-center justify-center animate-pop-in">
          {(() => {
            const ds = snapshot.defenseState;
            const accused = snapshot.players.find((p) => p.id === ds.accusedPlayerId);
            const total = Math.max(1, ds.guiltyCount + ds.pardonCount);
            const pardonPct =
              ds.guiltyCount + ds.pardonCount > 0
                ? Math.round((ds.pardonCount / total) * 100)
                : 50;
            return (
              <div className="glass-panel festive-border animate-shimmer-card animate-card-enter w-full max-w-3xl space-y-6 rounded-[2rem] border-amber-300/65 p-8 text-center shadow-[0_0_85px_rgba(251,191,36,0.3)] sm:p-10">
                <div className="inline-flex items-center gap-2 rounded-full border border-amber-400/50 bg-amber-400/15 px-5 py-1.5 text-sm font-extrabold uppercase tracking-widest text-amber-200 sm:text-base">
                  ⚖️ Sanık Kürsüsü • Son Savunma
                </div>
                {accused && (
                  <div className="flex justify-center">
                    <AvatarBadge avatar={accused.avatar} size={136} mayor={accused.mayorRevealed} />
                  </div>
                )}
                <div>
                  <h2 className="text-5xl font-black text-white sm:text-6xl">
                    {ds.accusedPlayerName}
                  </h2>
                  <p className="mt-2 text-lg text-amber-100/95 sm:text-xl">
                    Kendini savun! Diğerleri telefonundan <strong>Affet</strong> veya{' '}
                    <strong>As</strong> kararı versin.
                  </p>
                </div>

                {/* Live Pardon vs Guilty tug-of-war bar */}
                <div className="space-y-3">
                  <div className="flex items-center justify-between text-xl font-black sm:text-2xl">
                    <span className="text-emerald-300">👍 Affet: {ds.pardonCount}</span>
                    <span className="text-base font-bold text-slate-300">
                      {ds.verdictsCast}/{ds.eligibleVoters} karar verdi
                    </span>
                    <span className="text-red-300">👎 As: {ds.guiltyCount}</span>
                  </div>
                  <div className="flex h-6 w-full overflow-hidden rounded-full bg-slate-900/80">
                    <div
                      className="h-full bg-gradient-to-r from-emerald-500 to-teal-400 transition-all duration-300"
                      style={{ width: `${pardonPct}%` }}
                    />
                    <div
                      className="h-full bg-gradient-to-r from-orange-500 to-red-500 transition-all duration-300"
                      style={{ width: `${100 - pardonPct}%` }}
                    />
                  </div>
                </div>
              </div>
            );
          })()}
        </div>
      )}

      {/* PHASE: VOTE RESULT */}
      {snapshot.phase === 'vote_result' && snapshot.voteResult && (
        <div className="flex flex-1 items-center justify-center animate-pop-in">
          <div className="glass-panel w-full max-w-4xl space-y-6 rounded-3xl p-8 text-center sm:p-10">
            <div className="text-base font-bold uppercase tracking-widest text-amber-200">
              {snapshot.voteResult.round}. Gün Oylama Sonucu
            </div>

            {snapshot.voteResult.pardoned ? (
              <>
                <div className="text-7xl">🎉🛡️</div>
                <h2 className="text-4xl font-black text-emerald-200 sm:text-6xl">
                  {snapshot.voteResult.pardonedPlayerName} Affedildi!
                </h2>
                <p className="text-lg text-slate-200 sm:text-xl">
                  Savunması ikna edici oldu! Köy bir şans daha verdi.
                </p>
              </>
            ) : snapshot.voteResult.eliminatedPlayerName ? (
              <>
                {(() => {
                  const elim = snapshot.players.find(
                    (p) => p.id === snapshot.voteResult?.eliminatedPlayerId,
                  );
                  return elim ? (
                    <div className="flex justify-center">
                      <AvatarBadge avatar={elim.avatar} size={124} dead />
                    </div>
                  ) : (
                    <div className="text-7xl">⚖️</div>
                  );
                })()}
                <h2 className="text-4xl font-black text-red-200 sm:text-6xl">
                  {snapshot.voteResult.eliminatedPlayerName} Asıldı!
                </h2>
                {snapshot.voteResult.eliminatedPlayerRole && (
                  <div className="inline-flex items-center gap-2.5 rounded-full border border-white/25 bg-white/10 px-7 py-2.5 text-xl font-extrabold text-white sm:text-2xl">
                    <span>{ROLES[snapshot.voteResult.eliminatedPlayerRole].emoji}</span>
                    <span>Rolü: {ROLES[snapshot.voteResult.eliminatedPlayerRole].name}</span>
                  </div>
                )}

                {snapshot.voteResult.eliminatedPlayerLastWill && (
                  <div className="mx-auto max-w-3xl rounded-2xl border border-amber-300/55 bg-amber-100/10 p-5 text-left shadow-inner">
                    <div className="mb-1.5 text-sm font-extrabold uppercase tracking-wider text-amber-300">
                      📜 {snapshot.voteResult.eliminatedPlayerName}&apos;in Son Sözü
                    </div>
                    <p className="text-xl font-semibold italic leading-relaxed text-amber-50 sm:text-2xl">
                      &ldquo;{snapshot.voteResult.eliminatedPlayerLastWill}&rdquo;
                    </p>
                  </div>
                )}

                {snapshot.voteResult.eliminationDare && (
                  <div className="mx-auto max-w-3xl rounded-2xl border border-pink-400/55 bg-pink-500/15 p-5 text-left">
                    <div className="mb-1.5 text-sm font-extrabold uppercase tracking-wider text-pink-200">
                      🥂 {snapshot.voteResult.eliminatedPlayerName}&apos;in Yılbaşı Veda Görevi
                    </div>
                    <p className="text-xl font-bold text-white sm:text-2xl">
                      {snapshot.voteResult.eliminationDare}
                    </p>
                  </div>
                )}
              </>
            ) : snapshot.voteResult.isTie ? (
              <>
                <ShieldAlert className="mx-auto h-20 w-20 text-amber-300" />
                <h2 className="text-4xl font-black text-amber-100 sm:text-5xl">
                  Oylar Eşit — Kimse Asılmadı!
                </h2>
                <p className="text-lg text-slate-200 sm:text-xl">Gece çökmek üzere...</p>
              </>
            ) : (
              <>
                <div className="text-7xl">🕊️</div>
                <h2 className="text-4xl font-black text-sky-100 sm:text-5xl">Kimse Asılmadı</h2>
                <p className="text-lg text-slate-200 sm:text-xl">
                  Oylama pas geçildi. Gece başlıyor...
                </p>
              </>
            )}

            {snapshot.voteResult.voteDetails.length > 0 && (
              <div className="grid grid-cols-1 gap-2 rounded-2xl border border-white/10 bg-slate-950/45 p-5 text-left text-base sm:grid-cols-2 sm:text-lg">
                {snapshot.voteResult.voteDetails.map((vd) => {
                  const targetName =
                    vd.targetId === 'skip'
                      ? 'Pas'
                      : snapshot.players.find((p) => p.id === vd.targetId)?.name ?? '?';
                  return (
                    <div
                      key={vd.voterId}
                      className="flex items-center justify-between rounded-xl bg-white/5 px-3.5 py-2 text-slate-200"
                    >
                      <span>
                        {vd.voterName}{' '}
                        {vd.weight === 2 && (
                          <span className="rounded bg-amber-400/25 px-1.5 py-0.5 text-xs font-extrabold text-amber-200">
                            2x
                          </span>
                        )}
                      </span>
                      <span className="font-extrabold text-amber-200">→ {targetName}</span>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* PHASE: GAME OVER */}
      {snapshot.phase === 'game_over' && (
        <div className="space-y-5 animate-pop-in">
          <div className="glass-panel space-y-4 rounded-3xl p-7 text-center">
            <div className="text-xs font-bold uppercase tracking-widest text-amber-300">
              Mutlu Yıllar 🎆
            </div>
            <h2 className="text-4xl font-black text-white sm:text-5xl">
              {snapshot.winner === 'soytari'
                ? '🃏 Soytarı Kazandı!'
                : snapshot.winner === 'katiller'
                  ? '🗡️ Katiller Kazandı!'
                  : '🎉 Köylüler Kazandı!'}
            </h2>
            {snapshot.winReason && (
              <p className="text-base text-amber-100">{snapshot.winReason}</p>
            )}

            {winners.length > 0 && (
              <div className="mx-auto max-w-2xl overflow-hidden rounded-3xl border border-amber-400/35 bg-slate-950/45">
                <AvatarPreview3D
                  avatars={winners.slice(0, 6).map((w) => w.avatar)}
                  height={230}
                  celebrate
                />
              </div>
            )}

            <button
              type="button"
              onClick={onResetLobby}
              className="mx-auto inline-flex items-center gap-2 rounded-2xl bg-gradient-to-r from-emerald-500 to-teal-500 px-8 py-4 text-base font-extrabold text-white shadow-xl hover:brightness-110 active:scale-[0.98]"
            >
              <RotateCcw className="h-5 w-5" />
              Yeni Oyun (Aynı Lobi)
            </button>
          </div>

          {/* 1 Ocak 2027 Köy Gazetesi (Parti Hatırası) */}
          <VillageNewspaperCard
            newspaper={snapshot.newspaper}
            loading={snapshot.newspaperLoading}
            players={snapshot.players}
            onRegenerate={onRegenerateNewspaper}
          />

          {/* End-of-Game Funny Party Awards */}
          {snapshot.awards.length > 0 && (
            <div className="glass-panel rounded-3xl p-6">
              <h3 className="mb-4 text-xl font-extrabold text-amber-200">
                🏆 Yılbaşı Parti Ödülleri
              </h3>
              <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
                {snapshot.awards.map((award) => (
                  <div
                    key={award.id}
                    className="animate-shimmer-card animate-card-enter flex items-start gap-3.5 rounded-2xl border border-amber-300/35 bg-amber-500/12 p-4"
                  >
                    <span className="text-3xl">{award.emoji}</span>
                    <div className="min-w-0">
                      <div className="text-sm font-extrabold uppercase tracking-wide text-amber-200">
                        {award.title}
                      </div>
                      <div className="truncate text-xl font-black text-white">
                        {award.winnerName}
                      </div>
                      <div className="mt-0.5 text-sm text-slate-200 sm:text-base">
                        {award.detail}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
            <div className="glass-panel rounded-3xl p-6 lg:col-span-7">
              <h3 className="mb-4 text-xl font-extrabold text-white">Tüm Oyuncuların Rolleri</h3>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                {snapshot.players.map((p) => {
                  const role = p.revealedRole ? ROLES[p.revealedRole] : null;
                  return (
                    <div
                      key={p.id}
                      className="flex items-center justify-between gap-2.5 rounded-2xl border border-white/10 bg-white/5 p-3.5"
                    >
                      <div className="flex min-w-0 items-center gap-3">
                        <AvatarBadge avatar={p.avatar} size={50} dead={!p.alive} mayor={p.mayorRevealed} />
                        <div className="min-w-0">
                          <div className="truncate text-base font-extrabold text-white sm:text-lg">
                            {p.name}
                          </div>
                          <div className="text-xs text-slate-400">
                            {p.alive ? 'Hayatta kaldı' : 'Elendi'}
                          </div>
                        </div>
                      </div>
                      {role && (
                        <span
                          className={`shrink-0 rounded-full border px-3 py-1 text-sm font-bold ${role.badgeClass}`}
                        >
                          {role.emoji} {role.name}
                        </span>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="glass-panel rounded-3xl p-6 lg:col-span-5">
              <h3 className="mb-4 text-xl font-extrabold text-white">Oyun Özeti</h3>
              <div className="max-h-80 space-y-2 overflow-y-auto pr-1 text-sm text-slate-200 sm:text-base">
                {snapshot.history.map((h) => (
                  <div key={h.id} className="rounded-xl bg-white/5 px-3.5 py-2.5">
                    {h.text}
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Floating Simulation Drawer for Display Screen */}
      {snapshot.simulation.enabled && (
        <div className="fixed bottom-4 right-4 z-40">
          {!simOpen ? (
            <button
              type="button"
              onClick={() => setSimOpen(true)}
              className="inline-flex items-center gap-2 rounded-full border border-purple-400/50 bg-purple-950/90 px-4 py-2.5 text-xs font-bold text-purple-100 shadow-2xl backdrop-blur hover:bg-purple-900 active:scale-95"
            >
              <FlaskConical className="h-4 w-4 text-purple-300" />
              Simülasyon Paneli
            </button>
          ) : (
            <div className="glass-panel max-h-[75vh] w-80 overflow-y-auto rounded-3xl border-purple-400/40 p-4 text-xs text-slate-100 shadow-2xl animate-pop-in">
              <div className="mb-3 flex items-center justify-between">
                <span className="inline-flex items-center gap-1.5 font-bold text-purple-200">
                  <FlaskConical className="h-4 w-4" />
                  Simülasyon Kontrolleri
                </span>
                <button
                  type="button"
                  onClick={() => setSimOpen(false)}
                  className="rounded-full bg-white/10 p-1 hover:bg-white/20"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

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
                      onClick={() => onSetSimSpeed(spd)}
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

              <div className="mb-3 space-y-1.5">
                {snapshot.phase !== 'lobby' && snapshot.phase !== 'game_over' && (
                  <button
                    type="button"
                    onClick={onRunBotsNow}
                    className="flex w-full items-center justify-center gap-1.5 rounded-xl bg-emerald-500/25 px-3 py-2 font-semibold text-emerald-100 hover:bg-emerald-500/35"
                  >
                    <Play className="h-3.5 w-3.5 fill-current" />
                    Botları Şimdi Oynat
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => onSetSimReveal(!snapshot.simulation.revealAll)}
                  className="flex w-full items-center justify-center gap-1.5 rounded-xl bg-amber-500/20 px-3 py-2 font-semibold text-amber-100 hover:bg-amber-500/30"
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

                {snapshot.phase === 'lobby' && (
                  <a
                    href={`/play?room=${snapshot.roomCode}`}
                    target="_blank"
                    rel="noreferrer"
                    className="flex w-full items-center justify-center gap-1.5 rounded-xl bg-sky-500/20 px-3 py-2 font-semibold text-sky-100 hover:bg-sky-500/30"
                  >
                    <ExternalLink className="h-3.5 w-3.5" />
                    Yeni Sekmede Oyuncu Olarak Katıl
                  </a>
                )}
              </div>

              {snapshot.simulation.revealAll && snapshot.simulation.players && (
                <div className="space-y-1">
                  <div className="font-semibold text-slate-300">Gizli Roller (Spoiler)</div>
                  {snapshot.simulation.players.map((sp) => {
                    const role = sp.role ? ROLES[sp.role] : null;
                    const targetName = sp.nightTargetId
                      ? snapshot.players.find((p) => p.id === sp.nightTargetId)?.name
                      : null;
                    return (
                      <div
                        key={sp.id}
                        className={`flex items-center justify-between gap-2 rounded-lg bg-white/5 px-2.5 py-1.5 ${
                          sp.alive ? '' : 'opacity-45 line-through'
                        }`}
                      >
                        <span className="truncate font-medium">{sp.name}</span>
                        <div className="flex shrink-0 items-center gap-1.5 text-[10px]">
                          {targetName && (
                            <span className="text-sky-300">→ {targetName}</span>
                          )}
                          {role && (
                            <span className="rounded bg-white/10 px-1.5 py-0.5 text-amber-200">
                              {role.emoji} {role.name}
                            </span>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
