import { Award, Camera, Home, Mic, MicOff, Radio, Snowflake, Trophy } from 'lucide-react';
import { GAME_BY_ID, getHubVoiceOption, type GameId, type HubVoiceSettings } from '@fun-time/shared';
import type { RadioState } from '../platform/radioManager.ts';

interface HubDockProps {
  roomCode: string;
  activeGame?: GameId | null;
  radio: RadioState;
  voiceSettings: HubVoiceSettings;
  newYearMode: boolean;
  photoCount: number;
  onReturnToLobby: () => void;
  onOpenRadio: () => void;
  onOpenVoice: () => void;
  onToggleNewYear: () => void;
  onOpenPhotos: () => void;
  onOpenLeaderboard: () => void;
  onOpenCeremony: () => void;
}

export function HubDock({
  roomCode,
  activeGame,
  radio,
  voiceSettings,
  newYearMode,
  photoCount,
  onReturnToLobby,
  onOpenRadio,
  onOpenVoice,
  onToggleNewYear,
  onOpenPhotos,
  onOpenLeaderboard,
  onOpenCeremony,
}: HubDockProps) {
  const gameMeta = activeGame ? GAME_BY_ID[activeGame] : null;

  return (
    <div className="fixed inset-x-0 top-0 z-[105] flex h-12 items-center justify-between gap-2 border-b border-white/15 bg-slate-950/94 px-3 shadow-lg backdrop-blur-lg sm:px-4">
      {/* LEFT: Brand + single Room Code + Active Game Identity */}
      <div className="flex shrink-0 items-center gap-2 min-w-0">
        <span className="text-sm font-black tracking-tight text-white whitespace-nowrap">
          Fun-<span className="text-amber-300">Time</span>
        </span>
        <span className="text-white/25">·</span>
        <span className="font-mono text-xs font-black tracking-widest text-amber-300 whitespace-nowrap">
          {roomCode}
        </span>
        {gameMeta && (
          <>
            <span className="hidden h-4 w-px bg-white/15 sm:inline-block" />
            <span className="hidden items-center gap-1.5 rounded-full border border-white/12 bg-white/8 px-2.5 py-0.5 text-xs font-extrabold text-slate-100 whitespace-nowrap sm:inline-flex">
              <span>{gameMeta.emoji}</span>
              <span>{gameMeta.title}</span>
            </span>
          </>
        )}
      </div>

      {/* CENTER: Portal target for the active game's own compact settings & status pills */}
      <div
        id="ft-hub-dock-slot"
        className="ft-no-scrollbar flex min-w-0 flex-1 items-center justify-center gap-1.5 overflow-x-auto px-1"
      />

      {/* RIGHT: Global Hub controls */}
      <div className="flex shrink-0 items-center gap-1.5">
        <span className="hidden h-4 w-px bg-white/15 sm:inline-block" />
        <button
          type="button"
          onClick={onReturnToLobby}
          title="Ana Lobiye Dön"
          className="flex items-center gap-1 rounded-full bg-white/10 px-2.5 py-1 text-xs font-extrabold text-white transition hover:bg-white/20 whitespace-nowrap"
        >
          <Home className="h-3.5 w-3.5" />
          <span className="hidden sm:inline">Lobi</span>
        </button>
        <button
          type="button"
          onClick={onOpenRadio}
          title="Parti Radyosu"
          className={`flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-extrabold transition whitespace-nowrap ${
            radio.playing ? 'bg-amber-400 text-slate-950' : 'bg-white/10 text-slate-200 hover:bg-white/20'
          }`}
        >
          <Radio className="h-3.5 w-3.5" />
          <span className="hidden lg:inline">{radio.playing ? radio.station.name : 'Radyo'}</span>
        </button>
        <button
          type="button"
          onClick={onOpenVoice}
          title="Seslendirme Ayarları (Tüm Oyunlar)"
          className={`flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-extrabold transition whitespace-nowrap ${
            voiceSettings.enabled
              ? 'bg-emerald-500/25 text-emerald-100 hover:bg-emerald-500/35'
              : 'bg-white/10 text-slate-400 hover:bg-white/20'
          }`}
        >
          {voiceSettings.enabled ? <Mic className="h-3.5 w-3.5" /> : <MicOff className="h-3.5 w-3.5" />}
          <span className="hidden lg:inline">
            {voiceSettings.enabled
              ? getHubVoiceOption(voiceSettings.voiceId).name
              : 'Ses Kapalı'}
          </span>
        </button>
        <button
          type="button"
          onClick={onToggleNewYear}
          title={newYearMode ? 'Yılbaşı Modu Açık' : 'Yılbaşı Modu Kapalı'}
          className={`rounded-full p-1.5 transition ${
            newYearMode ? 'bg-sky-400 text-slate-950' : 'bg-white/10 text-slate-300 hover:bg-white/20'
          }`}
        >
          <Snowflake className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          onClick={onOpenPhotos}
          title="Fotoğraf Albümü"
          className="relative rounded-full bg-white/10 p-1.5 text-slate-200 transition hover:bg-white/20"
        >
          <Camera className="h-3.5 w-3.5" />
          {photoCount > 0 && (
            <span className="absolute -right-1 -top-1 rounded-full bg-rose-500 px-1 text-[9px] font-black text-white">
              {photoCount}
            </span>
          )}
        </button>
        <button
          type="button"
          onClick={onOpenLeaderboard}
          title="Gece Skoru"
          className="rounded-full bg-white/10 p-1.5 text-amber-300 transition hover:bg-white/20"
        >
          <Trophy className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          onClick={onOpenCeremony}
          title="Ödül Töreni"
          className="rounded-full bg-white/10 p-1.5 text-rose-300 transition hover:bg-white/20"
        >
          <Award className="h-3.5 w-3.5" />
        </button>
      </div>
    </div>
  );
}
