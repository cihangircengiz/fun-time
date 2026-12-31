import { Trophy, X, Award, RotateCcw } from 'lucide-react';
import { GAME_BY_ID, type MatchHistoryEntry, type NightScoreEntry } from '@fun-time/shared';
import { AvatarBadge } from '@fun-time/game-hirsizvar/client';

interface NightLeaderboardModalProps {
  open: boolean;
  leaderboard: NightScoreEntry[];
  history: MatchHistoryEntry[];
  isHost: boolean;
  onResetScores: () => void;
  onOpenCeremony: () => void;
  onClose: () => void;
}

export function NightLeaderboardModal({
  open,
  leaderboard,
  history,
  isHost,
  onResetScores,
  onOpenCeremony,
  onClose,
}: NightLeaderboardModalProps) {
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-[120] flex items-center justify-center bg-slate-950/75 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="Gece Boyu Genel Skor"
    >
      <div className="ft-glass flex max-h-[86vh] w-full max-w-3xl flex-col overflow-hidden rounded-3xl">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 px-5 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-amber-400/20 text-amber-300">
              <Trophy className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-lg font-black text-white">Gece Boyu Genel Skor</h2>
              <p className="text-xs font-semibold text-slate-300">
                1. / kazanan +100 · 2. +70 · 3. +50 · katılım +20 · rozet +15
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            {isHost && leaderboard.length > 0 && (
              <>
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenCeremony();
                  }}
                  className="flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-amber-400 to-rose-500 px-3 py-1.5 text-xs font-black text-slate-950"
                >
                  <Award className="h-4 w-4" /> Ödül Töreni
                </button>
                <button
                  type="button"
                  onClick={onResetScores}
                  className="flex items-center gap-1 rounded-xl bg-white/10 px-2.5 py-1.5 text-xs font-bold text-slate-200 hover:bg-white/20"
                >
                  <RotateCcw className="h-3.5 w-3.5" /> Sıfırla
                </button>
              </>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Kapat"
              data-tv-close
              className="rounded-xl bg-white/10 p-2.5 text-slate-200 hover:bg-white/20"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        <div className="flex-1 space-y-5 overflow-y-auto p-5">
          {leaderboard.length === 0 ? (
            <div className="py-10 text-center text-sm font-bold text-slate-400">
              Henüz tamamlanan oyun yok.
            </div>
          ) : (
            <div className="space-y-2.5">
              {leaderboard.map((entry, idx) => (
                <div
                  key={entry.playerId}
                  className={`flex flex-wrap items-center justify-between gap-3 rounded-2xl border p-3.5 ${
                    idx === 0
                      ? 'border-amber-300/60 bg-amber-400/15'
                      : 'border-white/10 bg-white/5'
                  }`}
                >
                  <div className="flex items-center gap-3">
                    <span className="w-7 text-center text-lg font-black text-amber-300">
                      {idx === 0 ? '🥇' : idx === 1 ? '🥈' : idx === 2 ? '🥉' : `${idx + 1}.`}
                    </span>
                    <AvatarBadge avatar={entry.avatar} size={40} />
                    <div>
                      <div className="text-base font-black text-white">{entry.name}</div>
                      <div className="flex flex-wrap gap-1.5 text-[11px] font-bold text-slate-300">
                        <span>🏆 {entry.trophies} Kupa</span>
                        <span>· {entry.gamesPlayed} Oyun</span>
                        {entry.badges.slice(0, 4).map((b, bi) => (
                          <span key={`${b.id}-${bi}`} className="rounded-full bg-white/10 px-2 py-0.5 text-[10px]">
                            {b.emoji} {b.title}
                          </span>
                        ))}
                      </div>
                    </div>
                  </div>
                  <div className="text-right">
                    <div className="text-2xl font-black text-amber-300">{entry.totalPoints}</div>
                    <div className="text-[10px] font-extrabold tracking-wider text-slate-400 uppercase">PUAN</div>
                  </div>
                </div>
              ))}
            </div>
          )}

          {history.length > 0 && (
            <div className="space-y-2 border-t border-white/10 pt-4">
              <h3 className="text-xs font-extrabold tracking-wider text-slate-300 uppercase">
                Oynanan Oyun Geçmişi ({history.length})
              </h3>
              <div className="space-y-1.5">
                {history.slice(0, 10).map((h) => (
                  <div key={h.matchId} className="flex items-center justify-between rounded-xl bg-white/5 px-3 py-2 text-xs">
                    <span className="font-bold text-white">
                      {GAME_BY_ID[h.gameId]?.emoji} {h.summaryTitle}
                    </span>
                    <span className="font-semibold text-amber-200/80">
                      {h.winnerNames.length > 0 ? `Kazanan: ${h.winnerNames.join(', ')}` : ''}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
