import { Award, Crown, Home, Play, Radio, Snowflake, Sparkles, X } from 'lucide-react';
import { GAME_CATALOG, type GameId, type HubRadioCommand, type HubRoomSnapshot } from '@fun-time/shared';

interface RemoteHostDrawerProps {
  open: boolean;
  room: HubRoomSnapshot;
  onClose: () => void;
  onLaunchGame: (gameId: GameId) => void;
  onReturnToLobby: () => void;
  onToggleNewYear: () => void;
  onMidnightTest: () => void;
  onRadioCommand: (cmd: HubRadioCommand) => void;
  onOpenCeremony: () => void;
}

export function RemoteHostDrawer({
  open,
  room,
  onClose,
  onLaunchGame,
  onReturnToLobby,
  onToggleNewYear,
  onMidnightTest,
  onRadioCommand,
  onOpenCeremony,
}: RemoteHostDrawerProps) {
  if (!open) return null;

  return (
    <div className="fixed inset-0 z-[135] flex items-end justify-center bg-slate-950/70 p-3 backdrop-blur-sm sm:items-center">
      <div className="ft-glass w-full max-w-md space-y-4 rounded-3xl p-5">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2 text-amber-300">
            <Crown className="h-5 w-5" />
            <h3 className="text-base font-black text-white">Parti Kumandası</h3>
          </div>
          <button type="button" onClick={onClose} className="rounded-xl bg-white/10 p-1.5 text-slate-200">
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="grid grid-cols-2 gap-2">
          {room.activeGame && (
            <button
              type="button"
              onClick={() => {
                onReturnToLobby();
                onClose();
              }}
              className="col-span-2 flex items-center justify-center gap-2 rounded-2xl bg-rose-600 py-2.5 text-sm font-black text-white"
            >
              <Home className="h-4 w-4" /> Oyunu Bitir ve Lobiye Dön
            </button>
          )}
          <button
            type="button"
            onClick={() => onRadioCommand({ action: 'toggle' })}
            className="flex items-center justify-center gap-1.5 rounded-2xl bg-amber-400/20 py-2.5 text-xs font-extrabold text-amber-200 border border-amber-300/30"
          >
            <Radio className="h-4 w-4" /> {room.radio.playing ? 'Radyo Duraklat' : 'Radyo Başlat'}
          </button>
          <button
            type="button"
            onClick={onToggleNewYear}
            className="flex items-center justify-center gap-1.5 rounded-2xl bg-sky-400/20 py-2.5 text-xs font-extrabold text-sky-200 border border-sky-300/30"
          >
            <Snowflake className="h-4 w-4" /> Yılbaşı: {room.newYearMode ? 'Açık' : 'Kapalı'}
          </button>
          <button
            type="button"
            onClick={onMidnightTest}
            className="flex items-center justify-center gap-1.5 rounded-2xl bg-purple-400/20 py-2.5 text-xs font-extrabold text-purple-200 border border-purple-300/30"
          >
            <Sparkles className="h-4 w-4" /> Kutlama Testi
          </button>
          <button
            type="button"
            onClick={() => {
              onOpenCeremony();
              onClose();
            }}
            className="flex items-center justify-center gap-1.5 rounded-2xl bg-rose-400/20 py-2.5 text-xs font-extrabold text-rose-200 border border-rose-300/30"
          >
            <Award className="h-4 w-4" /> Ödül Töreni
          </button>
        </div>

        <div className="space-y-1.5">
          <div className="text-xs font-extrabold text-slate-300 uppercase">Hızlı Oyun Başlat</div>
          <div className="space-y-1.5">
            {GAME_CATALOG.map((g) => (
              <button
                key={g.id}
                type="button"
                onClick={() => {
                  onLaunchGame(g.id);
                  onClose();
                }}
                className="flex w-full items-center justify-between rounded-2xl border border-white/10 bg-white/5 px-3 py-2 text-left hover:bg-white/10"
              >
                <span className="text-sm font-bold text-white">
                  {g.emoji} {g.title}
                </span>
                <Play className="h-4 w-4 text-emerald-300" />
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
