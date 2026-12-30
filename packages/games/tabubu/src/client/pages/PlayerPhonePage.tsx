import { useEffect, useRef, useState } from 'react';
import {
  Camera,
  Check,
  FastForward,
  LogOut,
  Pause,
  Play,
  Shield,
  Undo2,
  Users,
  WifiOff,
  X,
} from 'lucide-react';
import { PAWN_META, SPECIAL_TILE_META } from '../../shared/boardLayout';
import { AVATAR_OPTIONS, type TeamId } from '../../shared/types';
import { CountdownRing } from '../components/CountdownRing';
import { HeadbandCardView } from '../components/HeadbandCardView';
import { PhonePartyTray } from '../components/PhonePartyTray';
import { TabooCardView } from '../components/TabooCardView';
import { TurnSummaryModal } from '../components/TurnSummaryModal';
import { useGameSocket } from '../hooks/useGameSocket';
import { triggerHaptic } from '../utils/haptics';
import { keepAwake } from '../utils/keepAwake';
import { useShakeDetector } from '../utils/useShakeDetector';

export interface PlayerPhonePageProps {
  hubRoomCode?: string;
  hubPlayerId?: string;
  hubHostPin?: string;
  onOpenPhoto?: () => void;
}

export function PlayerPhonePage({ hubRoomCode, hubPlayerId, hubHostPin, onOpenPhoto }: PlayerPhonePageProps = {}) {
  const { connected, state, errorToast, lastReaction, remainingMs, countdownSec, actions } =
    useGameSocket('player', { roomCode: hubRoomCode, playerId: hubPlayerId, pin: hubHostPin });

  const [selectedTeam, setSelectedTeam] = useState<TeamId>('teamA');
  const [nameInput, setNameInput] = useState('');
  const [avatar, setAvatar] = useState(AVATAR_OPTIONS[0]);
  const [joining, setJoining] = useState(false);
  const [flashColor, setFlashColor] = useState<{ id: string; className: string } | null>(null);
  const [transferOpen, setTransferOpen] = useState(false);
  const [tabooAlertBanner, setTabooAlertBanner] = useState<{ id: string; text: string } | null>(null);
  const lastEventIdRef = useRef<string | null>(null);
  const lastTickSecRef = useRef<number | null>(null);
  const lastReactionIdRef = useRef<string | null>(null);
  const tabooAlertTimerRef = useRef<number | null>(null);

  const isActiveNarratorNow = Boolean(
    state &&
      state.phase === 'playing' &&
      state.mePlayerId &&
      state.activeTurn?.narratorPlayerId === state.mePlayerId,
  );

  // Shake phone for holiday jingle bell (disabled for narrator during active turn so card stays steady)
  useShakeDetector(Boolean(state?.mePlayerId && !isActiveNarratorNow), () => {
    triggerHaptic('pass');
    void actions.sendReaction({ kind: 'bell' });
  });

  // Strong haptic + red pulsing alert for Turn Moderator when opposing observer hits "TABU!"
  useEffect(() => {
    if (!lastReaction || lastReaction.id === lastReactionIdRef.current) return;
    lastReactionIdRef.current = lastReaction.id;
    if (
      lastReaction.kind === 'signal' &&
      lastReaction.signal === 'taboo_alert' &&
      state?.myPhoneRole === 'turn_moderator'
    ) {
      triggerHaptic('taboo');
      setTabooAlertBanner({
        id: lastReaction.id,
        text: `🚨 ${lastReaction.senderAvatar} ${lastReaction.senderName} TABU diyor!`,
      });
      if (tabooAlertTimerRef.current) window.clearTimeout(tabooAlertTimerRef.current);
      tabooAlertTimerRef.current = window.setTimeout(() => setTabooAlertBanner(null), 2800);
    }
  }, [lastReaction, state?.myPhoneRole]);

  // Trigger haptics + full-screen color flash on game events
  useEffect(() => {
    if (!state?.lastEvent || state.lastEvent.id === lastEventIdRef.current) return;
    lastEventIdRef.current = state.lastEvent.id;
    const ev = state.lastEvent;

    if (ev.type === 'correct') {
      triggerHaptic('correct');
      setFlashColor({ id: ev.id, className: 'bg-emerald-500' });
    } else if (ev.type === 'taboo') {
      triggerHaptic('taboo');
      setFlashColor({ id: ev.id, className: 'bg-rose-600' });
    } else if (ev.type === 'pass') {
      triggerHaptic('pass');
      setFlashColor({ id: ev.id, className: 'bg-amber-400' });
    } else if (ev.type === 'turn_end') {
      triggerHaptic('turnEnd');
    } else if (ev.type === 'victory') {
      triggerHaptic('victory');
    } else if (ev.type === 'sabotage') {
      triggerHaptic('taboo');
      setFlashColor({ id: ev.id, className: 'bg-sky-500' });
    } else if (ev.type === 'shield') {
      triggerHaptic('correct');
      setFlashColor({ id: ev.id, className: 'bg-cyan-400' });
    }
  }, [state?.lastEvent]);

  // Subtle tick vibration in last 5 seconds
  useEffect(() => {
    if (state?.phase === 'playing' && state.activeTurn && !state.activeTurn.paused) {
      const s = Math.ceil(remainingMs / 1000);
      if (s <= 5 && s > 0 && s !== lastTickSecRef.current) {
        lastTickSecRef.current = s;
        triggerHaptic('tick');
      } else if (s > 5) {
        lastTickSecRef.current = null;
      }
    }
  }, [state?.phase, state?.activeTurn, remainingMs]);

  const handleJoin = async (e: React.FormEvent) => {
    e.preventDefault();
    void keepAwake.enable();
    setJoining(true);
    await actions.join({
      teamId: selectedTeam,
      name: nameInput.trim() || undefined,
      avatar,
    });
    setJoining(false);
  };

  if (!state) {
    return (
      <div className="flex h-[100dvh] items-center justify-center bg-[#091326] p-6 text-center text-amber-100">
        <div>
          <div className="mb-2 text-4xl">🎄</div>
          <p className="font-display text-lg font-bold">Bağlanılıyor...</p>
        </div>
      </div>
    );
  }

  const me = state.mePlayerId
    ? state.players.find((p) => p.id === state.mePlayerId) ?? null
    : null;

  // ===== JOIN SCREEN =====
  if (!me) {
    return (
      <div className="winter-bg-phone scrollable-area flex min-h-[100dvh] flex-col justify-center px-4 py-6">
        <div className="mx-auto w-full max-w-md space-y-5">
          <div className="text-center">
            <div className="mx-auto mb-2 flex h-20 w-20 items-center justify-center rounded-full border-2 border-amber-300/60 bg-gradient-to-b from-sky-900/60 to-slate-950/80 text-5xl shadow-[0_0_32px_rgba(251,191,36,0.28)]">
              🎄
            </div>
            <h1 className="font-display text-3xl font-black tracking-tight text-amber-100 drop-shadow">
              Yılbaşı Tabu
            </h1>
            <p className="mt-1 text-xs font-bold text-sky-200/85">
              Grubunu seç ve hemen katıl (isim isteğe bağlı)
            </p>
          </div>

          <form onSubmit={handleJoin} className="glass-panel gold-rim space-y-4 rounded-3xl p-5">
            {/* Group Selection */}
            <div className="grid grid-cols-2 gap-3">
              {(['teamA', 'teamB'] as TeamId[]).map((tid) => {
                const t = state.teams[tid];
                const count = state.players.filter((p) => p.teamId === tid).length;
                const active = selectedTeam === tid;
                return (
                  <button
                    key={tid}
                    type="button"
                    onClick={() => setSelectedTeam(tid)}
                    className={`cursor-pointer rounded-2xl border-2 p-3 text-center transition ${
                      active
                        ? 'border-amber-300 bg-white/15 shadow-[0_0_20px_rgba(251,191,36,0.25)]'
                        : 'border-white/10 bg-slate-950/45 opacity-80'
                    }`}
                  >
                    <div className="text-3xl">{PAWN_META[t.pawn].emoji}</div>
                    <p className="mt-1 truncate font-display text-sm font-black text-white">
                      {t.name}
                    </p>
                    <p className="text-[11px] font-bold text-slate-300">{count} oyuncu</p>
                  </button>
                );
              })}
            </div>

            {/* Name */}
            <input
              type="text"
              maxLength={20}
              placeholder="Adın (opsiyonel)"
              value={nameInput}
              onChange={(e) => setNameInput(e.target.value)}
              className="w-full rounded-2xl border border-white/15 bg-slate-950/60 px-4 py-3 text-center font-display text-lg font-bold text-white outline-none focus:border-amber-300"
            />

            {/* Avatar grid */}
            <div className="grid grid-cols-6 gap-2">
              {AVATAR_OPTIONS.map((av) => (
                <button
                  key={av}
                  type="button"
                  onClick={() => setAvatar(av)}
                  className={`cursor-pointer rounded-xl py-2 text-2xl transition ${
                    avatar === av
                      ? 'scale-105 border-2 border-amber-300 bg-amber-400/25 shadow-md'
                      : 'border border-white/10 bg-slate-950/40'
                  }`}
                >
                  {av}
                </button>
              ))}
            </div>

            <button
              type="submit"
              disabled={joining}
              className="btn-3d-amber w-full cursor-pointer rounded-2xl py-3.5 font-display text-xl font-black text-slate-950"
            >
              {joining ? 'Katılınıyor...' : 'Oyuna Katıl 🎄'}
            </button>
          </form>
        </div>
      </div>
    );
  }

  const myTeam = state.teams[me.teamId];
  const activeTurn = state.activeTurn;
  const role = state.myPhoneRole;
  const specialMeta = activeTurn?.activeSpecial
    ? SPECIAL_TILE_META[activeTurn.activeSpecial]
    : null;
  const isHeadbandTurn = activeTurn?.activeSpecial === 'headband';
  const opposingTeammates =
    activeTurn
      ? state.players.filter((p) => p.teamId === activeTurn.opposingTeamId)
      : state.turnSummary
        ? state.players.filter((p) => p.teamId === state.turnSummary!.opposingTeamId)
        : [];
  const narrator = activeTurn?.narratorPlayerId
    ? state.players.find((p) => p.id === activeTurn.narratorPlayerId) ?? null
    : null;
  const turnModerator = activeTurn?.turnModeratorPlayerId
    ? state.players.find((p) => p.id === activeTurn.turnModeratorPlayerId) ?? null
    : null;

  return (
    <div
      onPointerDown={() => void keepAwake.enable()}
      className="winter-bg-phone relative flex h-[100dvh] flex-col overflow-hidden"
    >
      {/* Full-screen action flash */}
      {flashColor && (
        <div
          key={flashColor.id}
          className={`animate-flash-fade pointer-events-none fixed inset-0 z-50 ${flashColor.className}`}
        />
      )}

      {/* Disconnected pill */}
      {!connected && (
        <div className="fixed top-2 left-1/2 z-50 flex -translate-x-1/2 items-center gap-1.5 rounded-full bg-rose-700 px-3 py-1 text-xs font-extrabold text-white shadow-lg">
          <WifiOff className="h-3.5 w-3.5" />
          <span>Bağlantı koptu...</span>
        </div>
      )}

      {/* Error toast */}
      {errorToast && (
        <div className="fixed top-14 left-1/2 z-50 max-w-[90vw] -translate-x-1/2 rounded-2xl border border-rose-300/60 bg-rose-800/95 px-4 py-2 text-center text-xs font-extrabold text-white shadow-xl">
          {errorToast}
        </div>
      )}

      {/* Turn Moderator incoming TABU DUYDUM alert banner */}
      {tabooAlertBanner && (
        <div
          key={tabooAlertBanner.id}
          className="animate-slide-down-bounce fixed top-16 left-1/2 z-50 max-w-[92vw] -translate-x-1/2 rounded-2xl border-2 border-rose-300 bg-rose-700/95 px-4 py-2.5 text-center font-display text-sm font-black text-white shadow-[0_0_28px_rgba(225,29,72,0.75)]"
        >
          {tabooAlertBanner.text}
        </div>
      )}

      {/* Compact Sticky Phone Header */}
      <header className="pt-safe shrink-0 border-b border-white/10 bg-slate-950/50 px-3 pb-2.5 backdrop-blur-md">
        <div className="mx-auto flex max-w-lg items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2">
            <span className="text-xl">{me.avatar}</span>
            <div className="min-w-0">
              <p className="truncate font-display text-sm font-black text-white">{me.name}</p>
              <p className="truncate text-[10px] font-extrabold" style={{ color: myTeam.accentColor }}>
                {PAWN_META[myTeam.pawn].emoji} {myTeam.name} · {myTeam.score}/{state.settings.targetScore}
              </p>
            </div>
          </div>

          {activeTurn && (state.phase === 'playing' || state.phase === 'countdown') && (
            <CountdownRing
              remainingMs={remainingMs}
              durationSec={activeTurn.durationSec}
              paused={activeTurn.paused}
              size="sm"
            />
          )}

          {state.phase === 'lobby' && (
            <button
              type="button"
              onClick={() => void actions.leave()}
              className="rounded-xl bg-white/10 p-2 text-slate-300"
              title="Ayrıl"
            >
              <LogOut className="h-4 w-4" />
            </button>
          )}
        </div>
      </header>

      {/* Main Content Area */}
      <main className="scrollable-area pb-safe mx-auto flex w-full max-w-lg flex-1 flex-col px-3 pt-3">
        {/* ===== LOBBY ===== */}
        {state.phase === 'lobby' && (
          <div className="my-auto space-y-4 text-center">
            <div className="glass-panel rounded-3xl p-5">
              <div className="mb-2 text-4xl">{PAWN_META[myTeam.pawn].emoji}</div>
              <p className="text-xs font-extrabold tracking-widest text-amber-200 uppercase">
                Lobiye Katıldın!
              </p>
              <h2 className="font-display mt-1 text-2xl font-black text-white">{myTeam.name}</h2>
              <p className="mt-1 text-xs font-semibold text-slate-300">
                Ana bilgisayardan oyun başlatılmasını bekliyoruz...
              </p>

              <div className="mt-4 grid grid-cols-2 gap-2">
                {(['teamA', 'teamB'] as TeamId[]).map((tid) => (
                  <button
                    key={tid}
                    type="button"
                    onClick={() => void actions.switchTeam(tid)}
                    className={`cursor-pointer rounded-xl border px-3 py-2 text-xs font-extrabold transition ${
                      me.teamId === tid
                        ? 'border-amber-300 bg-amber-400/20 text-amber-100'
                        : 'border-white/10 bg-white/5 text-slate-300'
                    }`}
                  >
                    {PAWN_META[state.teams[tid].pawn].emoji} {state.teams[tid].name}
                  </button>
                ))}
              </div>
            </div>

            <div className="glass-soft rounded-2xl p-3 text-left text-xs text-slate-300">
              <p className="mb-1 flex items-center gap-1.5 font-extrabold text-amber-200">
                <Users className="h-3.5 w-3.5" />
                <span>Bağlı Oyuncular ({state.players.length})</span>
              </p>
              <div className="flex flex-wrap gap-1.5">
                {state.players.map((p) => (
                  <span
                    key={p.id}
                    className="rounded-full px-2.5 py-1 text-[11px] font-bold text-white"
                    style={{ backgroundColor: `${state.teams[p.teamId].color}55` }}
                  >
                    {p.avatar} {p.name}
                  </span>
                ))}
              </div>
            </div>

            <div className="flex justify-center">
              <PhonePartyTray
                mode="idle"
                onSendReaction={actions.sendReaction}
                onTriggerSabotage={actions.triggerSabotage}
              />
            </div>
          </div>
        )}

        {/* ===== READY / COUNTDOWN ===== */}
        {(state.phase === 'ready' || state.phase === 'countdown') && activeTurn && (
          <div className="my-auto space-y-4 text-center">
            {state.phase === 'countdown' ? (
              <div className="glass-panel relative overflow-hidden rounded-3xl py-12">
                <span
                  key={`pring-${countdownSec ?? 'go'}`}
                  className="animate-countdown-ring absolute top-1/2 left-1/2 h-32 w-32 -translate-x-1/2 -translate-y-1/2 rounded-full border-4 border-amber-300/70"
                />
                <p className="relative z-10 text-xs font-extrabold tracking-widest text-amber-200 uppercase">
                  Hazır Ol!
                </p>
                <p
                  key={`pnum-${countdownSec ?? 'go'}`}
                  className="animate-countdown-slam relative z-10 font-display mt-2 text-8xl font-black text-amber-200 drop-shadow-[0_10px_28px_rgba(251,191,36,0.55)]"
                >
                  {countdownSec && countdownSec > 0 ? countdownSec : 'BAŞLA!'}
                </p>
              </div>
            ) : (
              <div className="glass-panel space-y-4 rounded-3xl p-5">
                <RoleBadge role={role} />
                <div>
                  <p className="text-xs font-bold text-slate-400">{activeTurn.turnNumber}. Tur</p>
                  <h2 className="font-display text-2xl font-black text-white">
                    {state.teams[activeTurn.activeTeamId].name} Anlatıyor
                  </h2>
                </div>

                <div className="grid grid-cols-2 gap-2 text-xs">
                  <div className="rounded-2xl bg-slate-950/55 p-3">
                    <p className="text-[10px] font-bold text-slate-400 uppercase">🎤 Anlatıcı</p>
                    <p className="mt-0.5 truncate font-display text-sm font-black text-white">
                      {narrator ? `${narrator.avatar} ${narrator.name}` : '-'}
                    </p>
                  </div>
                  <div className="rounded-2xl bg-amber-400/10 p-3">
                    <p className="text-[10px] font-bold text-amber-200 uppercase">⚖️ Moderatör</p>
                    <p className="mt-0.5 truncate font-display text-sm font-black text-amber-100">
                      {turnModerator ? `${turnModerator.avatar} ${turnModerator.name}` : 'PC'}
                    </p>
                  </div>
                </div>

                {specialMeta && (
                  <div className="rounded-2xl border border-amber-300/40 bg-amber-400/15 p-3 text-left text-xs text-amber-100">
                    <p className="font-display text-sm font-black">
                      {specialMeta.emoji} {specialMeta.title} (
                      {isHeadbandTurn
                        ? activeTurn.pointsPerCorrect > 1
                          ? 'ALIN BANDI +2'
                          : 'ALIN BANDI'
                        : specialMeta.shortLabel}
                      )
                    </p>
                    <p className="mt-0.5">{specialMeta.description}</p>
                  </div>
                )}

                {role === 'turn_moderator' && (
                  <button
                    type="button"
                    onClick={() => void actions.startTurn()}
                    className="btn-3d-emerald flex w-full cursor-pointer items-center justify-center gap-2 rounded-2xl py-4 font-display text-xl font-black text-slate-950"
                  >
                    <Play className="h-6 w-6 fill-current" />
                    <span>Turu Başlat!</span>
                  </button>
                )}

                {role === 'opponent_observer' && (
                  <button
                    type="button"
                    onClick={() => void actions.claimTurnModerator()}
                    className="w-full cursor-pointer rounded-2xl border border-amber-300/40 bg-amber-400/15 py-2.5 text-xs font-extrabold text-amber-100"
                  >
                    ⚖️ Moderatörlüğü Devral
                  </button>
                )}

                {role === 'narrator' && (
                  <p className="rounded-2xl bg-emerald-500/15 p-3 text-xs font-bold text-emerald-200">
                    {isHeadbandTurn
                      ? '🎩 Alın Bandı! Tur başlayınca telefonu alnına koy — resmin ve ismin dev ekranda açılacak, takım arkadaşların serbestçe anlatacak!'
                      : 'Sıra sende! Karşı gruptaki Tur Moderatörü başlatınca kelimen burada açılacak.'}
                  </p>
                )}

                {role === 'teammate' && (
                  <p className="rounded-2xl bg-sky-500/15 p-3 text-xs font-bold text-sky-200">
                    {isHeadbandTurn
                      ? '🎩 Alın Bandı! Tur başlayınca telefonunda hiçbir şey görünmeyecek — sadece tahmincinin alnına bakıp yasaksız anlat!'
                      : 'Tahmin etmeye hazır ol! Kart burada görünmeyecek, sadece süreyi takip edeceksin.'}
                  </p>
                )}
              </div>
            )}
          </div>
        )}

        {/* ===== PLAYING ===== */}
        {state.phase === 'playing' && activeTurn && (
          <div className="flex flex-1 flex-col gap-3">
            {/* Role Header Bar */}
            <div className="flex items-center justify-between gap-2">
              <RoleBadge role={role} isHeadband={isHeadbandTurn} />
              <span className="rounded-full bg-white/10 px-2.5 py-1 text-[11px] font-bold text-slate-200">
                Pas: {activeTurn.passLimit - activeTurn.passesUsed}/{activeTurn.passLimit}
              </span>
            </div>

            {activeTurn.paused && (
              <div className="rounded-2xl border border-amber-300/50 bg-amber-500/20 px-3 py-2 text-center text-xs font-extrabold text-amber-100">
                {activeTurn.pauseReason === 'narrator_disconnected'
                  ? '⏸️ Anlatıcının bağlantısı koptu — süre durduruldu'
                  : '⏸️ Oyun duraklatıldı'}
              </div>
            )}

            {/* 1. NARRATOR VIEW: Forehead Headband mode OR Classic Taboo Card + ONLY PASS button */}
            {role === 'narrator' && (
              isHeadbandTurn && activeTurn.activeCard ? (
                <HeadbandCardView
                  card={activeTurn.activeCard}
                  remainingMs={remainingMs}
                  durationSec={activeTurn.durationSec}
                  passesLeft={activeTurn.passLimit - activeTurn.passesUsed}
                  passLimit={activeTurn.passLimit}
                  pointsPerCorrect={activeTurn.pointsPerCorrect}
                  comboCount={activeTurn.comboCount}
                  paused={activeTurn.paused}
                  onCorrect={() => actions.score('correct')}
                  onPass={() => actions.score('pass')}
                />
              ) : (
              <div className="flex flex-1 flex-col items-center justify-between gap-3 pb-1">
                {activeTurn.comboCount >= 3 && (
                  <div className="animate-combo-fire rounded-full border border-amber-200 bg-gradient-to-r from-orange-500 to-amber-400 px-4 py-1 font-display text-xs font-black text-slate-950">
                    {activeTurn.comboCount >= 7
                      ? `⚡ EFSANE SERİ! x${activeTurn.comboCount}`
                      : activeTurn.comboCount >= 5
                        ? `🔥🔥 YANIYOR! x${activeTurn.comboCount}`
                        : `🔥 ${activeTurn.comboCount}'LÜ SERİ!`}
                  </div>
                )}

                {activeTurn.activeCard ? (
                  <TabooCardView
                    card={activeTurn.activeCard}
                    activeSpecial={activeTurn.activeSpecial}
                    activeSabotage={activeTurn.activeSabotage}
                    isNarrator={true}
                  />
                ) : (
                  <div className="glass-panel rounded-3xl p-8 text-center text-sm text-slate-300">
                    Kart yükleniyor...
                  </div>
                )}

                <div className="w-full max-w-lg space-y-2">
                  {state.settings.chaosModeEnabled &&
                    activeTurn.activeSabotage &&
                    state.teams[activeTurn.activeTeamId].shieldCooldownTurns === 0 &&
                    !activeTurn.paused && (
                      <button
                        type="button"
                        onClick={() => {
                          triggerHaptic('correct');
                          void actions.useShield();
                        }}
                        className="animate-combo-fire flex w-full cursor-pointer items-center justify-center gap-2 rounded-2xl border-2 border-cyan-200 bg-gradient-to-r from-cyan-400 to-sky-500 py-3 font-display text-lg font-black text-slate-950 shadow-xl"
                      >
                        <span>🛡️</span>
                        <span>KALKAN İLE SABOTAJI BOZ!</span>
                      </button>
                    )}
                  <button
                    type="button"
                    disabled={activeTurn.paused || activeTurn.passesUsed >= activeTurn.passLimit}
                    onClick={() => void actions.score('pass')}
                    className="btn-3d-amber flex w-full cursor-pointer items-center justify-center gap-2 rounded-2xl py-4 font-display text-2xl font-black text-slate-950 disabled:opacity-35"
                  >
                    <FastForward className="h-6 w-6" />
                    <span>
                      PAS ({activeTurn.passLimit - activeTurn.passesUsed} kaldı)
                    </span>
                  </button>
                  <p className="text-center text-[11px] font-semibold text-slate-400">
                    Doğru ve Tabu kararlarını karşı gruptaki Tur Moderatörü işaretler.
                  </p>
                </div>
              </div>
              )
            )}

            {/* 2. TEAMMATE VIEW: Classic hidden word OR Alın Bandı pure timer screen (no word, no photo, no paparazzi!) */}
            {role === 'teammate' && (
              isHeadbandTurn ? (
                <div className="my-auto flex flex-col items-center gap-4 text-center">
                  {activeTurn.comboCount >= 3 && (
                    <div className="animate-combo-fire rounded-full border border-amber-200 bg-gradient-to-r from-orange-500 to-amber-400 px-4 py-1 font-display text-sm font-black text-slate-950">
                      🔥 {activeTurn.comboCount}&apos;LÜ SERİ!
                    </div>
                  )}
                  <CountdownRing
                    remainingMs={remainingMs}
                    durationSec={activeTurn.durationSec}
                    paused={activeTurn.paused}
                    size="lg"
                  />
                  <div className="glass-panel w-full max-w-sm rounded-3xl border border-rose-300/35 p-5">
                    <p className="text-xs font-extrabold tracking-widest text-rose-200 uppercase">
                      🎩 Alın Bandı · Alnına Bak ve Anlat!
                    </p>
                    <h2 className="font-display mt-1.5 text-2xl font-black text-white">
                      {narrator ? `${narrator.avatar} ${narrator.name}` : 'Tahminci'} alnında tutuyor!
                    </h2>
                    <p className="mt-2 text-xs font-semibold leading-relaxed text-slate-300">
                      Yasaklı kelime yok! Sadece tahmincinin alnındaki resme/isme bakıp serbestçe anlat.
                    </p>
                  </div>
                </div>
              ) : (
              <div className="my-auto flex flex-col items-center gap-3 text-center">
                {activeTurn.comboCount >= 3 && (
                  <div className="animate-combo-fire rounded-full border border-amber-200 bg-gradient-to-r from-orange-500 to-amber-400 px-4 py-1 font-display text-sm font-black text-slate-950">
                    🔥 {activeTurn.comboCount}&apos;LÜ SERİ!
                  </div>
                )}
                <CountdownRing
                  remainingMs={remainingMs}
                  durationSec={activeTurn.durationSec}
                  paused={activeTurn.paused}
                  size="lg"
                />
                <div className="glass-panel w-full rounded-3xl p-4">
                  <p className="text-xs font-extrabold tracking-widest text-sky-200 uppercase">
                    Takımını Tahminlerle Destekle!
                  </p>
                  <h2 className="font-display mt-1 text-2xl font-black text-white">
                    {narrator ? `${narrator.avatar} ${narrator.name}` : 'Anlatıcı'} anlatıyor...
                  </h2>
                  {specialMeta && (
                    <div className="mt-2.5 rounded-2xl border border-amber-300/40 bg-amber-400/15 p-2.5 text-xs font-bold text-amber-100">
                      {specialMeta.emoji} {specialMeta.title}: {specialMeta.description}
                    </div>
                  )}
                  <p className="mt-2 text-[11px] font-semibold text-slate-400">
                    Kelime burada gizlidir. Telefonu sallayıp çıngırak çalabilirsin!
                  </p>
                </div>
                <PhonePartyTray
                  mode="teammate"
                  chaosModeEnabled={state.settings.chaosModeEnabled}
                  shieldCooldownTurns={state.teams[activeTurn.activeTeamId].shieldCooldownTurns}
                  hasActiveSabotage={Boolean(activeTurn.activeSabotage)}
                  paused={activeTurn.paused}
                  onSendReaction={actions.sendReaction}
                  onTriggerSabotage={actions.triggerSabotage}
                  onUseShield={actions.useShield}
                />
              </div>
              )
            )}

            {/* 3. TURN MODERATOR VIEW (Opposing group): Card + FULL CONTROLS + Chaos Strip */}
            {role === 'turn_moderator' && (
              <div className="flex flex-1 flex-col items-center justify-between gap-2 pb-1">
                {activeTurn.activeCard && (
                  <TabooCardView
                    card={activeTurn.activeCard}
                    activeSpecial={activeTurn.activeSpecial}
                    activeSabotage={activeTurn.activeSabotage}
                    pointsPerCorrect={activeTurn.pointsPerCorrect}
                    compact
                  />
                )}

                <div className="w-full max-w-lg space-y-2">
                  {/* Giant Tactile 3D Doğru / Tabu buttons (TABU hidden during Alın Bandı) */}
                  <div className={`grid gap-3 pb-1 ${isHeadbandTurn ? 'grid-cols-1' : 'grid-cols-2'}`}>
                    <button
                      type="button"
                      disabled={activeTurn.paused}
                      onClick={() => void actions.score('correct')}
                      className="btn-3d-emerald flex cursor-pointer flex-col items-center justify-center rounded-2xl py-4 font-display text-xl font-black text-slate-950 disabled:opacity-40"
                    >
                      <Check className="h-7 w-7 stroke-[3]" />
                      <span>{isHeadbandTurn ? `BİLDİ (+${activeTurn.pointsPerCorrect})` : `DOĞRU (+${activeTurn.pointsPerCorrect})`}</span>
                    </button>
                    {!isHeadbandTurn && (
                      <button
                        type="button"
                        disabled={activeTurn.paused}
                        onClick={() => void actions.score('taboo')}
                        className="btn-3d-rose flex cursor-pointer flex-col items-center justify-center rounded-2xl py-4 font-display text-xl font-black text-white disabled:opacity-40"
                      >
                        <X className="h-7 w-7 stroke-[3]" />
                        <span>
                          TABU {state.settings.tabooPenalty > 0 ? `(-${state.settings.tabooPenalty})` : ''}
                        </span>
                      </button>
                    )}
                  </div>

                  {/* Secondary Moderator controls */}
                  <div className="grid grid-cols-3 gap-2">
                    <button
                      type="button"
                      disabled={activeTurn.paused || activeTurn.passesUsed >= activeTurn.passLimit}
                      onClick={() => void actions.score('pass')}
                      className="flex cursor-pointer items-center justify-center gap-1 rounded-xl bg-amber-400 py-2.5 text-xs font-black text-slate-950 disabled:opacity-35"
                    >
                      <FastForward className="h-4 w-4" />
                      <span>Pas ({activeTurn.passLimit - activeTurn.passesUsed})</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => void (activeTurn.paused ? actions.resume() : actions.pause())}
                      className="flex cursor-pointer items-center justify-center gap-1 rounded-xl bg-white/15 py-2.5 text-xs font-extrabold text-white"
                    >
                      {activeTurn.paused ? (
                        <>
                          <Play className="h-4 w-4" />
                          <span>Devam</span>
                        </>
                      ) : (
                        <>
                          <Pause className="h-4 w-4" />
                          <span>Duraklat</span>
                        </>
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => void actions.undoLast()}
                      className="flex cursor-pointer items-center justify-center gap-1 rounded-xl bg-white/15 py-2.5 text-xs font-extrabold text-white"
                    >
                      <Undo2 className="h-4 w-4" />
                      <span>Geri Al</span>
                    </button>
                  </div>

                  {/* Rechargeable Chaos Sabotage strip for Turn Moderator (disabled during Alın Bandı) */}
                  <PhonePartyTray
                    mode="turn_moderator_chaos"
                    chaosModeEnabled={!isHeadbandTurn && state.settings.chaosModeEnabled}
                    chaosCooldownTurns={state.teams[activeTurn.opposingTeamId].chaosCooldownTurns}
                    sabotageUsedThisTurn={activeTurn.sabotageUsedThisTurn}
                    paused={activeTurn.paused}
                    onSendReaction={actions.sendReaction}
                    onTriggerSabotage={actions.triggerSabotage}
                  />

                  {opposingTeammates.length > 1 && (
                    <button
                      type="button"
                      onClick={() => setTransferOpen((v) => !v)}
                      className="w-full cursor-pointer rounded-xl bg-white/5 py-1.5 text-[11px] font-bold text-slate-300"
                    >
                      Yetkiyi Başka Birine Devret...
                    </button>
                  )}

                  {transferOpen && (
                    <div className="glass-soft flex flex-wrap gap-1.5 rounded-xl p-2">
                      {opposingTeammates
                        .filter((p) => p.id !== me.id)
                        .map((p) => (
                          <button
                            key={p.id}
                            type="button"
                            onClick={() => {
                              void actions.setTurnModerator(p.id);
                              setTransferOpen(false);
                            }}
                            className="cursor-pointer rounded-lg bg-amber-400/20 px-2.5 py-1 text-xs font-bold text-amber-100"
                          >
                            {p.avatar} {p.name}
                          </button>
                        ))}
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* 4. OPPONENT OBSERVER VIEW: Dedicated Paparazzi Camera (Alın Bandı) OR Read-only card (Classic Tabu) */}
            {role === 'opponent_observer' && (
              isHeadbandTurn ? (
                <div className="flex flex-1 flex-col items-center justify-between gap-3 py-2 text-center">
                  <CountdownRing
                    remainingMs={remainingMs}
                    durationSec={activeTurn.durationSec}
                    paused={activeTurn.paused}
                    size="sm"
                  />
                  <div className="glass-panel w-full max-w-sm space-y-3 rounded-3xl border border-rose-300/45 p-5">
                    <div className="text-4xl">📸</div>
                    <p className="text-xs font-black tracking-[0.16em] text-rose-200 uppercase">
                      Paparazzi Modu
                    </p>
                    <h2 className="font-display text-xl font-black text-white">
                      {narrator ? `${narrator.avatar} ${narrator.name}` : 'Tahminci'}&apos;in şaşkın ve komik anlarını yakala, TV&apos;ye fırlat!
                    </h2>
                    {onOpenPhoto && (
                      <button
                        type="button"
                        onClick={onOpenPhoto}
                        className="flex w-full cursor-pointer items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-rose-500 to-amber-400 py-4 font-display text-base font-black text-slate-950 shadow-2xl active:scale-[0.98]"
                      >
                        <Camera className="h-5 w-5" />
                        <span>📸 Paparazzi Fotoğrafı Çek &amp; TV&apos;ye At!</span>
                      </button>
                    )}
                  </div>
                  <div className="w-full max-w-lg space-y-2">
                    <PhonePartyTray
                      mode="observer"
                      chaosModeEnabled={false}
                      chaosCooldownTurns={0}
                      sabotageUsedThisTurn={true}
                      paused={activeTurn.paused}
                      onSendReaction={actions.sendReaction}
                      onTriggerSabotage={actions.triggerSabotage}
                    />
                    <div className="flex items-center justify-between gap-2 px-1 text-[11px] font-bold text-slate-300">
                      <span>
                        Hakem:{' '}
                        <span className="text-amber-200">
                          {turnModerator ? `${turnModerator.avatar} ${turnModerator.name}` : 'PC'}
                        </span>
                      </span>
                      <button
                        type="button"
                        onClick={() => void actions.claimTurnModerator()}
                        className="flex cursor-pointer items-center gap-1 rounded-lg border border-amber-300/40 bg-amber-400/15 px-2.5 py-1 text-[11px] font-extrabold text-amber-100"
                      >
                        <Shield className="h-3.5 w-3.5" />
                        <span>Yetkiyi Devral</span>
                      </button>
                    </div>
                  </div>
                </div>
              ) : (
              <div className="flex flex-1 flex-col items-center justify-between gap-2 pb-1">
                {activeTurn.activeCard && (
                  <TabooCardView
                    card={activeTurn.activeCard}
                    activeSpecial={activeTurn.activeSpecial}
                    activeSabotage={activeTurn.activeSabotage}
                    pointsPerCorrect={activeTurn.pointsPerCorrect}
                    compact
                    readOnly
                  />
                )}
                <div className="w-full max-w-lg space-y-2 text-center">
                  <PhonePartyTray
                    mode="observer"
                    chaosModeEnabled={state.settings.chaosModeEnabled}
                    chaosCooldownTurns={state.teams[activeTurn.opposingTeamId].chaosCooldownTurns}
                    sabotageUsedThisTurn={activeTurn.sabotageUsedThisTurn}
                    paused={activeTurn.paused}
                    onSendReaction={actions.sendReaction}
                    onTriggerSabotage={actions.triggerSabotage}
                  />
                  <div className="flex items-center justify-between gap-2 px-1 text-[11px] font-bold text-slate-300">
                    <span>
                      Hakem:{' '}
                      <span className="text-amber-200">
                        {turnModerator ? `${turnModerator.avatar} ${turnModerator.name}` : 'PC'}
                      </span>
                    </span>
                    <button
                      type="button"
                      onClick={() => void actions.claimTurnModerator()}
                      className="flex cursor-pointer items-center gap-1 rounded-lg border border-amber-300/40 bg-amber-400/15 px-2.5 py-1 text-[11px] font-extrabold text-amber-100"
                    >
                      <Shield className="h-3.5 w-3.5" />
                      <span>Yetkiyi Devral</span>
                    </button>
                  </div>
                </div>
              </div>
              )
            )}
          </div>
        )}

        {/* ===== TURN SUMMARY ===== */}
        {state.phase === 'turn_summary' && state.turnSummary && (
          <div className="my-auto flex flex-1 flex-col gap-2 py-1">
            <TurnSummaryModal
              embedded
              summary={state.turnSummary}
              team={state.teams[state.turnSummary.teamId]}
              narrator={
                state.turnSummary.narratorPlayerId
                  ? state.players.find((p) => p.id === state.turnSummary!.narratorPlayerId) ?? null
                  : null
              }
              canEdit={role === 'turn_moderator'}
              onEditCard={(recordId, outcome) => void actions.editSummaryCard(recordId, outcome)}
              onNextTurn={() => void actions.nextTurn()}
            />
            <div className="flex justify-center">
              <PhonePartyTray
                mode="idle"
                onSendReaction={actions.sendReaction}
                onTriggerSabotage={actions.triggerSabotage}
              />
            </div>
          </div>
        )}

        {/* ===== FINISHED ===== */}
        {state.phase === 'finished' && state.winnerTeamId && (
          <div className="my-auto space-y-3">
            <div className="glass-panel rounded-3xl p-6 text-center">
              <div className="text-6xl">
                {state.winnerTeamId === me.teamId ? '🏆' : '🎉'}
              </div>
              <h2 className="font-display mt-2 text-3xl font-black text-amber-200">
                {state.teams[state.winnerTeamId].name} Kazandı!
              </h2>
              <p className="mt-1 text-sm font-bold text-slate-200">
                {state.winnerTeamId === me.teamId ? 'Harika oynadınız!' : 'Bir sonraki oyunda rövanş!'}
              </p>
              <div className="mt-4 flex justify-center gap-4">
                <div className="rounded-2xl bg-slate-950/55 px-4 py-2">
                  <p className="text-[10px] font-bold text-slate-400">{state.teams.teamA.name}</p>
                  <p className="font-display text-2xl font-black text-white">{state.teams.teamA.score}</p>
                </div>
                <div className="rounded-2xl bg-slate-950/55 px-4 py-2">
                  <p className="text-[10px] font-bold text-slate-400">{state.teams.teamB.name}</p>
                  <p className="font-display text-2xl font-black text-white">{state.teams.teamB.score}</p>
                </div>
              </div>
              {role === 'turn_moderator' && state.canUndoVictory && (
                <button
                  type="button"
                  onClick={() => void actions.undoVictory()}
                  className="mt-5 w-full cursor-pointer rounded-2xl border border-rose-300/40 bg-rose-600/30 py-3 text-xs font-extrabold text-rose-100"
                >
                  ↩️ Son Hamleyi Geri Al (İtiraz)
                </button>
              )}
            </div>
            <div className="flex justify-center">
              <PhonePartyTray
                mode="idle"
                onSendReaction={actions.sendReaction}
                onTriggerSabotage={actions.triggerSabotage}
              />
            </div>
          </div>
        )}
      </main>
    </div>
  );
}

function RoleBadge({ role, isHeadband = false }: { role: string | null; isHeadband?: boolean }) {
  if (role === 'narrator') {
    return (
      <span
        className={`inline-flex items-center gap-1 rounded-full px-3 py-1 text-xs font-black ${
          isHeadband
            ? 'border border-rose-300/60 bg-rose-500/25 text-rose-100'
            : 'bg-emerald-400/20 text-emerald-200'
        }`}
      >
        {isHeadband ? '🎩 TAHMİNCİ (ALIN BANDI)' : '🎤 ANLATICI'}
      </span>
    );
  }
  if (role === 'turn_moderator') {
    return (
      <span className="inline-flex items-center gap-1 rounded-full border border-amber-300/50 bg-amber-400/25 px-3 py-1 text-xs font-black text-amber-100">
        ⚖️ TUR MODERATÖRÜ
      </span>
    );
  }
  if (role === 'opponent_observer') {
    return (
      <span
        className={`inline-flex items-center gap-1 rounded-full px-3 py-1 text-xs font-black ${
          isHeadband
            ? 'border border-rose-300/50 bg-rose-500/25 text-rose-100'
            : 'bg-purple-400/20 text-purple-200'
        }`}
      >
        {isHeadband ? '📸 PAPARAZZİ' : '👀 KARŞI GRUP İZLEYİCİ'}
      </span>
    );
  }
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full px-3 py-1 text-xs font-black ${
        isHeadband ? 'bg-rose-400/20 text-rose-200' : 'bg-sky-400/20 text-sky-200'
      }`}
    >
      {isHeadband ? '🗣️ ANLATICI TAKIM' : '⏱️ GRUP ARKADAŞI'}
    </span>
  );
}
