import { useState } from 'react';
import {
  Check,
  FastForward,
  Lock,
  Pause,
  Play,
  PlusSquare,
  RotateCcw,
  Shield,
  Undo2,
  X,
} from 'lucide-react';
import { PAWN_META } from '../../shared/boardLayout';
import type { TeamId } from '../../shared/types';
import { CountdownRing } from '../components/CountdownRing';
import { CustomCardsModal } from '../components/CustomCardsModal';
import { TabooCardView } from '../components/TabooCardView';
import { TurnSummaryModal } from '../components/TurnSummaryModal';
import { getSavedModPin, useGameSocket } from '../hooks/useGameSocket';

export interface RemoteModeratorPageProps {
  hubRoomCode?: string;
  hubPlayerId?: string;
  hubHostPin?: string;
}

export function RemoteModeratorPage({ hubRoomCode, hubPlayerId, hubHostPin }: RemoteModeratorPageProps = {}) {
  const { connected, state, errorToast, remainingMs, actions, refreshServerInfo } =
    useGameSocket('moderator', { roomCode: hubRoomCode, playerId: hubPlayerId, pin: hubHostPin });

  const [pinInput, setPinInput] = useState(() => hubHostPin || getSavedModPin());
  const [authError, setAuthError] = useState<string | null>(null);
  const [cardsOpen, setCardsOpen] = useState(false);
  const [resetOpen, setResetOpen] = useState(false);

  const handleUnlock = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    const res = await actions.authModerator(pinInput.trim());
    if (!res.ok) setAuthError(res.error || 'Hatalı PIN.');
  };

  if (!state) {
    return (
      <div className="flex h-[100dvh] items-center justify-center bg-[#091326] text-amber-100">
        <p className="font-display text-lg font-bold">Moderatör paneli bağlanıyor...</p>
      </div>
    );
  }

  // PIN gate when accessed from another LAN device without valid PIN
  if (!state.isModeratorAuthenticated) {
    return (
      <div className="flex min-h-[100dvh] items-center justify-center bg-[#091326] p-4">
        <form onSubmit={handleUnlock} className="glass-panel w-full max-w-sm space-y-4 rounded-3xl p-6 text-center">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-amber-400/20 text-amber-200">
            <Lock className="h-7 w-7" />
          </div>
          <div>
            <h1 className="font-display text-2xl font-black text-white">Moderatör Girişi</h1>
            <p className="mt-1 text-xs font-semibold text-slate-300">
              Ana bilgisayarda görünen 4 haneli PIN kodunu girin.
            </p>
          </div>
          <input
            type="text"
            inputMode="numeric"
            maxLength={4}
            placeholder="0000"
            value={pinInput}
            onChange={(e) => setPinInput(e.target.value.replace(/\D/g, '').slice(0, 4))}
            className="w-full rounded-2xl border border-amber-300/40 bg-slate-950/70 py-3 text-center font-display text-3xl font-black tracking-[0.4em] text-amber-200 outline-none focus:border-amber-300"
          />
          {authError && <p className="text-xs font-bold text-rose-300">{authError}</p>}
          <button
            type="submit"
            className="w-full cursor-pointer rounded-2xl bg-gradient-to-r from-amber-400 to-yellow-300 py-3 font-display text-lg font-black text-slate-950"
          >
            Paneli Aç
          </button>
        </form>
      </div>
    );
  }

  const activeTurn = state.activeTurn;
  const activePlayers = activeTurn
    ? state.players.filter((p) => p.teamId === activeTurn.activeTeamId)
    : [];
  const opposingPlayers = activeTurn
    ? state.players.filter((p) => p.teamId === activeTurn.opposingTeamId)
    : [];

  return (
    <div className="winter-bg-phone scrollable-area min-h-[100dvh] px-4 py-4">
      <div className="mx-auto max-w-4xl space-y-4">
        {/* Header */}
        <header className="glass-panel flex flex-wrap items-center justify-between gap-3 rounded-2xl px-4 py-3">
          <div className="flex items-center gap-2">
            <Shield className="h-5 w-5 text-amber-300" />
            <div>
              <h1 className="font-display text-lg font-black text-white">Moderatör Paneli</h1>
              <p className="text-[11px] font-bold text-slate-300">
                {connected ? '🟢 Canlı' : '🔴 Kopuk'}
                {!hubRoomCode && state.moderatorPin && (
                  <>
                    {' '}
                    · PIN: <span className="text-amber-200">{state.moderatorPin}</span>
                  </>
                )}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setCardsOpen(true)}
              className="flex cursor-pointer items-center gap-1 rounded-xl bg-white/10 px-3 py-1.5 text-xs font-bold text-white"
            >
              <PlusSquare className="h-4 w-4 text-emerald-300" />
              <span>Özel Kart</span>
            </button>
            <button
              type="button"
              onClick={() => setResetOpen(true)}
              className="flex cursor-pointer items-center gap-1 rounded-xl bg-rose-500/20 px-3 py-1.5 text-xs font-bold text-rose-100 hover:bg-rose-500/35"
            >
              <RotateCcw className="h-4 w-4" />
              <span>Sıfırla</span>
            </button>
          </div>
        </header>

        {errorToast && (
          <div className="rounded-xl border border-rose-300/50 bg-rose-800/80 px-4 py-2 text-xs font-bold text-white">
            {errorToast}
          </div>
        )}

        {/* Team Scores */}
        <div className="grid grid-cols-2 gap-3">
          {(['teamA', 'teamB'] as TeamId[]).map((tid) => {
            const t = state.teams[tid];
            return (
              <div
                key={tid}
                className="glass-soft flex items-center justify-between rounded-2xl px-4 py-3"
                style={{ borderColor: `${t.color}66` }}
              >
                <div className="min-w-0">
                  <p className="truncate font-display text-sm font-black text-white">
                    {PAWN_META[t.pawn].emoji} {t.name}
                  </p>
                </div>
                <span className="font-display text-2xl font-black text-white tabular-nums">
                  {t.score}/{state.settings.targetScore}
                </span>
              </div>
            );
          })}
        </div>

        {/* Lobby Controls */}
        {state.phase === 'lobby' && (
          <div className="glass-panel space-y-3 rounded-3xl p-5 text-center">
            <p className="text-sm font-bold text-slate-200">
              Oyuncular katıldığında oyunu buradan da başlatabilirsiniz.
            </p>
            <div className="flex flex-wrap justify-center gap-2">
              <button
                type="button"
                onClick={() =>
                  void actions.updateSettings({
                    headbandOnlyMode: !state.settings.headbandOnlyMode,
                  })
                }
                className={`cursor-pointer rounded-xl border px-3.5 py-2 text-xs font-extrabold transition ${
                  state.settings.headbandOnlyMode
                    ? 'border-rose-300/60 bg-rose-500/25 text-rose-100'
                    : 'border-white/15 bg-white/5 text-slate-300'
                }`}
              >
                🎩 Sadece Alın Bandı: {state.settings.headbandOnlyMode ? 'Açık' : 'Kapalı'}
              </button>
              <button
                type="button"
                onClick={() =>
                  void actions.updateSettings({
                    hardFunnyDeckEnabled: !state.settings.hardFunnyDeckEnabled,
                  })
                }
                className={`cursor-pointer rounded-xl border px-3.5 py-2 text-xs font-extrabold transition ${
                  state.settings.hardFunnyDeckEnabled
                    ? 'border-orange-300/60 bg-orange-500/25 text-orange-100'
                    : 'border-white/15 bg-white/5 text-slate-300'
                }`}
              >
                🌶️ Zor &amp; Komik (+{state.hardFunnyCardCount}):{' '}
                {state.settings.hardFunnyDeckEnabled ? 'Açık' : 'Kapalı'}
              </button>
            </div>
            <button
              type="button"
              onClick={() => void actions.startGame()}
              className="cursor-pointer rounded-2xl bg-gradient-to-r from-amber-400 to-yellow-300 px-8 py-3 font-display text-lg font-black text-slate-950"
            >
              {state.settings.headbandOnlyMode ? '🎩 Alın Bandını Başlat' : 'Oyunu Başlat'}
            </button>
          </div>
        )}

        {/* Ready Controls */}
        {state.phase === 'ready' && activeTurn && (
          <div className="glass-panel space-y-4 rounded-3xl p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-display text-xl font-black text-white">
                {activeTurn.turnNumber}. Tur — {state.teams[activeTurn.activeTeamId].name}
              </h2>
              <button
                type="button"
                onClick={() => void actions.startTurn()}
                className="flex cursor-pointer items-center gap-2 rounded-2xl bg-emerald-400 px-6 py-2.5 font-display text-base font-black text-slate-950"
              >
                <Play className="h-4 w-4 fill-current" />
                Turu Başlat
              </button>
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="rounded-2xl bg-slate-950/50 p-3">
                <p className="mb-1.5 text-[11px] font-bold text-slate-400">Anlatıcı Seç</p>
                <div className="flex flex-wrap gap-1.5">
                  {activePlayers.map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => void actions.setNarrator(p.id)}
                      className={`cursor-pointer rounded-lg px-2.5 py-1 text-xs font-bold ${
                        activeTurn.narratorPlayerId === p.id
                          ? 'bg-emerald-400 text-slate-950'
                          : 'bg-white/10 text-slate-200'
                      }`}
                    >
                      {p.avatar} {p.name}
                    </button>
                  ))}
                </div>
              </div>
              <div className="rounded-2xl bg-slate-950/50 p-3">
                <p className="mb-1.5 text-[11px] font-bold text-amber-200">Tur Moderatörü Seç</p>
                <div className="flex flex-wrap gap-1.5">
                  {opposingPlayers.map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => void actions.setTurnModerator(p.id)}
                      className={`cursor-pointer rounded-lg px-2.5 py-1 text-xs font-bold ${
                        activeTurn.turnModeratorPlayerId === p.id
                          ? 'bg-amber-400 text-slate-950'
                          : 'bg-white/10 text-slate-200'
                      }`}
                    >
                      {p.avatar} {p.name}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Active Playing Control Deck */}
        {state.phase === 'playing' && activeTurn && (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-12">
            <div className="flex flex-col items-center md:col-span-6">
              {activeTurn.activeCard && (
                <TabooCardView
                  card={activeTurn.activeCard}
                  activeSpecial={activeTurn.activeSpecial}
                  pointsPerCorrect={activeTurn.pointsPerCorrect}
                  compact
                />
              )}
            </div>
            <div className="glass-panel flex flex-col justify-between gap-3 rounded-3xl p-4 md:col-span-6">
              <div className="flex items-center justify-between">
                <CountdownRing
                  remainingMs={remainingMs}
                  durationSec={activeTurn.durationSec}
                  paused={activeTurn.paused}
                  size="sm"
                />
                <div className="text-right text-xs font-bold text-slate-300">
                  <p>Tur #{activeTurn.turnNumber}</p>
                  <p>
                    Pas: {activeTurn.passLimit - activeTurn.passesUsed}/{activeTurn.passLimit}
                  </p>
                </div>
              </div>
              <div className={`grid gap-3 pb-1 ${activeTurn.activeSpecial === 'headband' ? 'grid-cols-1' : 'grid-cols-2'}`}>
                <button
                  type="button"
                  disabled={activeTurn.paused}
                  onClick={() => void actions.score('correct')}
                  className="btn-3d-emerald flex cursor-pointer flex-col items-center rounded-2xl py-5 font-display text-lg font-black text-slate-950 disabled:opacity-40"
                >
                  <Check className="h-7 w-7 stroke-[3]" />
                  <span>DOĞRU (+{activeTurn.pointsPerCorrect})</span>
                </button>
                {activeTurn.activeSpecial !== 'headband' && (
                  <button
                    type="button"
                    disabled={activeTurn.paused}
                    onClick={() => void actions.score('taboo')}
                    className="btn-3d-rose flex cursor-pointer flex-col items-center rounded-2xl py-5 font-display text-lg font-black text-white disabled:opacity-40"
                  >
                    <X className="h-7 w-7 stroke-[3]" />
                    <span>TABU (-{state.settings.tabooPenalty})</span>
                  </button>
                )}
              </div>
              <div className="grid grid-cols-3 gap-2">
                <button
                  type="button"
                  disabled={activeTurn.paused || activeTurn.passesUsed >= activeTurn.passLimit}
                  onClick={() => void actions.score('pass')}
                  className="flex cursor-pointer items-center justify-center gap-1 rounded-xl bg-amber-400 py-2.5 text-xs font-black text-slate-950 disabled:opacity-35"
                >
                  <FastForward className="h-4 w-4" />
                  Pas
                </button>
                <button
                  type="button"
                  onClick={() => void (activeTurn.paused ? actions.resume() : actions.pause())}
                  className="flex cursor-pointer items-center justify-center gap-1 rounded-xl bg-white/15 py-2.5 text-xs font-bold text-white"
                >
                  {activeTurn.paused ? <Play className="h-4 w-4" /> : <Pause className="h-4 w-4" />}
                  {activeTurn.paused ? 'Devam' : 'Dur'}
                </button>
                <button
                  type="button"
                  onClick={() => void actions.undoLast()}
                  className="flex cursor-pointer items-center justify-center gap-1 rounded-xl bg-white/15 py-2.5 text-xs font-bold text-white"
                >
                  <Undo2 className="h-4 w-4" />
                  Geri
                </button>
              </div>
              <button
                type="button"
                onClick={() => void actions.endTurnNow()}
                className="cursor-pointer rounded-xl border border-white/15 bg-white/5 py-2 text-xs font-bold text-slate-300"
              >
                Turu Şimdi Bitir
              </button>
            </div>
          </div>
        )}

        {/* Turn Summary */}
        {state.phase === 'turn_summary' && state.turnSummary && (
          <TurnSummaryModal
            embedded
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
        )}

        {/* Finished */}
        {state.phase === 'finished' && state.winnerTeamId && (
          <div className="glass-panel space-y-3 rounded-3xl p-6 text-center">
            <h2 className="font-display text-3xl font-black text-amber-200">
              🏆 {state.teams[state.winnerTeamId].name} Kazandı!
            </h2>
            <div className="flex flex-wrap justify-center gap-2">
              {state.canUndoVictory && (
                <button
                  type="button"
                  onClick={() => void actions.undoVictory()}
                  className="cursor-pointer rounded-2xl bg-rose-600/40 px-4 py-2 text-xs font-extrabold text-rose-100"
                >
                  Son Hamleyi Geri Al
                </button>
              )}
              <button
                type="button"
                onClick={() => void actions.rematch()}
                className="cursor-pointer rounded-2xl bg-amber-400 px-6 py-2 font-display text-sm font-black text-slate-950"
              >
                Rövanş Başlat
              </button>
            </div>
          </div>
        )}
      </div>

      <CustomCardsModal
        open={cardsOpen}
        onClose={() => setCardsOpen(false)}
        moderatorPin={pinInput || state.moderatorPin}
        onChanged={() => void refreshServerInfo()}
      />

      {resetOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-4 backdrop-blur-sm">
          <div className="animate-pop-in glass-panel gold-rim w-full max-w-md space-y-4 rounded-3xl p-6 text-center">
            <h2 className="font-display text-2xl font-black text-white">Oyunu Sıfırla</h2>
            <p className="text-xs font-semibold text-slate-300">Nasıl sıfırlamak istiyorsunuz?</p>
            <div className="space-y-2.5">
              <button
                type="button"
                onClick={() => {
                  void actions.resetGame(false);
                  setResetOpen(false);
                }}
                className="w-full cursor-pointer rounded-2xl border border-amber-300/40 bg-amber-400/20 px-4 py-3 font-display text-sm font-black text-amber-100 hover:bg-amber-400/30"
              >
                🔄 Maçı Sıfırla (Oyuncular Kalsın)
              </button>
              <button
                type="button"
                onClick={() => {
                  void actions.resetGame(true);
                  setResetOpen(false);
                }}
                className="w-full cursor-pointer rounded-2xl border border-rose-400/50 bg-rose-600/30 px-4 py-3 font-display text-sm font-black text-rose-100 hover:bg-rose-600/45"
              >
                🗑️ Tam Sıfırla (Oyuncuları da Temizle)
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
