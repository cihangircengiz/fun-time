import { useEffect, useRef, useState } from 'react';
import { Camera, Crown, FastForward, Play, RotateCcw } from 'lucide-react';
import { POWER_PLAY_META, PYRAMID_APEX_STEP, WAGER_PCT_OPTIONS } from '../../shared/constants.ts';
import {
  KP_C2S,
  KP_S2C,
  type ChallengeActionPayload,
  type ChallengeActionResult,
  type KnowledgeSnapshot,
  type PowerPlayId,
  type SelfiePropId,
} from '../../shared/types.ts';
import { disposeKnowledgeSocket, initKnowledgeSocket } from '../lib/socket.ts';
import { knowledgeSound } from '../lib/soundEngine.ts';
import { ChallengeArena } from './ChallengeArena.tsx';
import { PlayerPortrait } from './PlayerPortrait.tsx';
import { PowerPlayOverlay } from './PowerPlayOverlay.tsx';
import { SelfieBoothModal } from './SelfieBoothModal.tsx';

interface PhoneKnowledgeViewProps {
  roomCode: string;
  playerId: string;
  hostPin?: string;
  isRemoteHost?: boolean;
  onApplyToHubAvatar?: (photoDataUrl: string) => void;
}

const OPT_CLASSES = ['kp-opt-a', 'kp-opt-b', 'kp-opt-c', 'kp-opt-d'];
const OPT_LETTERS = ['A', 'B', 'C', 'D'];

export function PhoneKnowledgeView({
  roomCode,
  playerId,
  hostPin,
  isRemoteHost,
  onApplyToHubAvatar,
}: PhoneKnowledgeViewProps) {
  const [snap, setSnap] = useState<KnowledgeSnapshot | null>(null);
  const [selfieOpen, setSelfieOpen] = useState(false);
  const [topicDraft, setTopicDraft] = useState('');
  const [remoteBarOpen, setRemoteBarOpen] = useState(false);
  const [pickedPowerPlay, setPickedPowerPlay] = useState<PowerPlayId | null>(null);
  const [lockedAnswer, setLockedAnswer] = useState<number | null>(null);
  const [revealStage, setRevealStage] = useState<'suspense' | 'revealed'>('revealed');
  const [toast, setToast] = useState<string | null>(null);
  const socketRef = useRef<ReturnType<typeof initKnowledgeSocket> | null>(null);
  const lastPhaseRef = useRef<string | null>(null);
  const revealTimerRef = useRef<number | null>(null);
  const snapRef = useRef<KnowledgeSnapshot | null>(null);
  snapRef.current = snap;

  const showToast = (msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast((p) => (p === msg ? null : p)), 2600);
  };

  useEffect(() => {
    if (!isRemoteHost && !hostPin) setRemoteBarOpen(false);
  }, [isRemoteHost, hostPin]);

  useEffect(() => {
    const sock = initKnowledgeSocket({ roomCode, mode: 'player', playerId, pin: hostPin });
    socketRef.current = sock;

    const onState = (next: KnowledgeSnapshot) => {
      setSnap(next);
      if (lastPhaseRef.current !== next.phase) {
        lastPhaseRef.current = next.phase;
        if (revealTimerRef.current) {
          window.clearTimeout(revealTimerRef.current);
          revealTimerRef.current = null;
        }
        if (next.phase === 'power_play_pick' || next.phase === 'pyramid_power_play') {
          setPickedPowerPlay(null);
        }
        if (next.phase === 'question' || next.phase === 'pyramid_question' || next.phase === 'door_vote') {
          setLockedAnswer(null);
        }
        if (next.phase === 'power_play_reveal' || next.phase === 'pyramid_power_play_reveal') {
          const meNow = next.players.find((p) => p.playerId === playerId);
          if (meNow && meNow.incomingPowerPlays.length > 0) {
            navigator.vibrate?.([100, 50, 120]);
          }
        }
        if (next.phase === 'question_reveal' || next.phase === 'pyramid_climb') {
          setRevealStage('suspense');
          revealTimerRef.current = window.setTimeout(() => {
            revealTimerRef.current = null;
            setRevealStage('revealed');
            const latest = snapRef.current;
            const meNow = latest?.players.find((p) => p.playerId === playerId);
            if (meNow && latest?.currentQuestion?.correctIndex !== undefined) {
              if (meNow.revealedAnswerIndex === latest.currentQuestion.correctIndex) {
                navigator.vibrate?.([50, 30, 80]);
              } else {
                navigator.vibrate?.(180);
              }
            }
          }, 1750);
        } else {
          setRevealStage('revealed');
        }
      }
    };
    const onError = (p: { message?: string }) => {
      if (p?.message) showToast(p.message);
    };

    sock.on(KP_S2C.STATE, onState);
    sock.on(KP_S2C.ERROR, onError);
    if (sock.connected) sock.emit(KP_C2S.REQUEST_SYNC);

    return () => {
      if (revealTimerRef.current) window.clearTimeout(revealTimerRef.current);
      sock.off(KP_S2C.STATE, onState);
      sock.off(KP_S2C.ERROR, onError);
      disposeKnowledgeSocket();
      socketRef.current = null;
    };
  }, [roomCode, playerId, hostPin]);

  const emit = (event: string, payload?: unknown) => {
    socketRef.current?.emit(event, payload ?? {}, (res: { ok?: boolean; error?: string }) => {
      if (res && !res.ok && res.error) showToast(res.error);
    });
  };

  const handleChallengeAction = (payload: ChallengeActionPayload): Promise<ChallengeActionResult> => {
    return new Promise((resolve) => {
      const sock = socketRef.current;
      if (!sock) return resolve({ ok: false, error: 'Bağlantı yok' });
      sock.emit(KP_C2S.CHALLENGE_ACTION, payload, (res: ChallengeActionResult) => resolve(res));
    });
  };

  if (!snap) {
    return (
      <div className="ft-scope-knowledge fixed inset-0 flex items-center justify-center p-6 text-center">
        <div className="kp-glass rounded-3xl p-6">
          <div className="text-4xl">⚡</div>
          <div className="mt-2 font-black text-white">Bilgi Güçtür’e bağlanılıyor...</div>
        </div>
      </div>
    );
  }

  const me = snap.players.find((p) => p.playerId === playerId) || null;
  const rivals = snap.players.filter((p) => p.playerId !== playerId);
  const canRemote = Boolean(isRemoteHost || hostPin);
  const isPowerShowdown = snap.phase === 'power_play_reveal' || snap.phase === 'pyramid_power_play_reveal';
  const myAttacks = snap.powerPlayNotices.filter((n) => n.fromPlayerId === playerId);
  const isRevealPhase = snap.phase === 'question_reveal' || snap.phase === 'pyramid_climb';
  const correctIdx = snap.currentQuestion?.correctIndex;
  const didIWin = isRevealPhase && me && correctIdx !== undefined && me.revealedAnswerIndex === correctIdx;

  return (
    <div className="ft-scope-knowledge fixed inset-0 flex flex-col overflow-auto pb-24">
      {/* Compact top bar with optional Remote Host controls */}
      <div className="sticky top-0 z-40 flex items-center justify-between border-b border-white/10 bg-slate-950/90 px-3 py-2 backdrop-blur-md">
        <div className="flex items-center gap-2">
          <span className="text-xs font-black text-amber-300">⚡ Bilgi Güçtür</span>
          {me && (
            <span className="rounded-full bg-white/10 px-2 py-0.5 text-[10px] font-black text-white">
              {snap.phase.startsWith('pyramid') ? `Basamak ${me.pyramidStep}` : `${me.score} p`}
            </span>
          )}
        </div>
        {canRemote && (
          <button
            type="button"
            onClick={() => setRemoteBarOpen((v) => !v)}
            className="flex items-center gap-1 rounded-full border border-amber-300/60 bg-amber-400/15 px-2.5 py-1 text-[11px] font-black text-amber-200"
          >
            <Crown className="h-3.5 w-3.5" /> Kumanda
          </button>
        )}
      </div>

      {remoteBarOpen && canRemote && (
        <div className="mx-3 mt-2 flex flex-wrap gap-1.5 rounded-2xl border border-amber-300/35 bg-slate-900/95 p-2 shadow-xl">
          {snap.phase === 'lobby' && (
            <button type="button" onClick={() => emit(KP_C2S.START_GAME)} className="flex items-center gap-1 rounded-xl bg-amber-400 px-3 py-1.5 text-xs font-black text-slate-950">
              <Play className="h-3.5 w-3.5" /> Başlat
            </button>
          )}
          {snap.phase !== 'lobby' && snap.phase !== 'victory' && (
            <button type="button" onClick={() => emit(KP_C2S.SKIP_PHASE)} className="flex items-center gap-1 rounded-xl bg-sky-500 px-3 py-1.5 text-xs font-black text-slate-950">
              <FastForward className="h-3.5 w-3.5" /> Aşamayı Geç
            </button>
          )}
          {snap.phase === 'victory' && (
            <button type="button" onClick={() => emit(KP_C2S.REMATCH)} className="flex items-center gap-1 rounded-xl bg-emerald-500 px-3 py-1.5 text-xs font-black text-slate-950">
              <RotateCcw className="h-3.5 w-3.5" /> Yeni Maç
            </button>
          )}
        </div>
      )}

      {toast && (
        <div className="mx-auto mt-2 rounded-full bg-rose-950/90 px-4 py-1 text-xs font-black text-rose-100 shadow">
          {toast}
        </div>
      )}

      <div className="mx-auto w-full max-w-md flex-1 space-y-4 p-4">
        {/* ---- LOBBY ---- */}
        {snap.phase === 'lobby' && me && (
          <div className="space-y-4 text-center">
            <div className="kp-glass kp-gold-rim flex flex-col items-center rounded-3xl p-6">
              <PlayerPortrait avatar={me.avatar} selfieDataUrl={me.selfieDataUrl} selfieProp={me.selfieProp} size={96} />
              <div className="mt-3 text-xl font-black text-white">{me.name}</div>
              <p className="mt-1 text-xs font-bold text-indigo-200">
                Hazırsan TV’den yarışma başlayınca telefonun oyun kumandasına dönüşecek!
              </p>
              <button
                type="button"
                onClick={() => setSelfieOpen(true)}
                className="mt-4 flex items-center gap-2 rounded-2xl bg-gradient-to-r from-sky-400 to-indigo-400 px-5 py-3 text-sm font-black text-slate-950 shadow-lg"
              >
                <Camera className="h-4 w-4" /> Selfie / Aksesuar Seç
              </button>
            </div>

            {/* Player Live AI Topic Suggestion */}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const trimmed = topicDraft.trim();
                if (trimmed.length < 2) return;
                emit(KP_C2S.SUGGEST_TOPIC, { topic: trimmed });
                setTopicDraft('');
                showToast(`"${trimmed}" TV'ye gönderildi!`);
              }}
              className="kp-glass space-y-2 rounded-3xl p-4 text-left"
            >
              <div className="text-xs font-black text-amber-200">✨ Kendi AI Kapını Öner</div>
              <div className="flex gap-2">
                <input
                  type="text"
                  maxLength={40}
                  value={topicDraft}
                  onChange={(e) => setTopicDraft(e.target.value)}
                  placeholder="Örn: Harry Potter, 90'lar Türkçe Pop..."
                  className="flex-1 rounded-xl border border-white/15 bg-slate-950/70 px-3 py-2 text-xs font-bold text-white outline-none focus:border-amber-300"
                />
                <button
                  type="submit"
                  className="rounded-xl bg-purple-500 px-3.5 py-2 text-xs font-black text-white active:scale-95"
                >
                  Gönder
                </button>
              </div>
            </form>
          </div>
        )}

        {/* ---- DOOR VOTE ---- */}
        {snap.phase === 'door_vote' && (
          <div className="space-y-3">
            <div className="text-center">
              {snap.roundModifier === 'golden_2x' && (
                <div className="mb-1.5 inline-block rounded-full bg-amber-400 px-3.5 py-1 text-[11px] font-black text-slate-950">
                  ✨ ALTIN 2× PUAN TURU!
                </div>
              )}
              {snap.roundModifier === 'wager' && (
                <div className="mb-1.5 inline-block rounded-full bg-rose-500 px-3.5 py-1 text-[11px] font-black text-white">
                  🎲 RİSKLİ BAHİS TURU!
                </div>
              )}
              <h2 className="text-xl font-black text-amber-200">🚪 Bir Kapı Seç!</h2>
              {snap.branchedFromLabel && (
                <div className="text-[11px] font-bold text-indigo-200">🔗 "{snap.branchedFromLabel}" konusundan bağlantılı!</div>
              )}
            </div>

            {snap.roundModifier === 'wager' && me && (
              <div className="kp-glass rounded-2xl p-3 text-center">
                <div className="mb-2 text-[11px] font-black text-rose-200">
                  🎲 Puanının Ne Kadarını Bahse Koyuyorsun? ({me.score}p)
                </div>
                <div className="grid grid-cols-4 gap-1.5">
                  {WAGER_PCT_OPTIONS.map((pct) => (
                    <button
                      key={pct}
                      type="button"
                      onClick={() => emit(KP_C2S.SET_WAGER, { pct })}
                      className={`rounded-xl py-2 text-xs font-black transition ${
                        me.currentWagerPct === pct
                          ? 'bg-rose-500 text-white ring-2 ring-amber-300'
                          : 'bg-white/10 text-slate-200'
                      }`}
                    >
                      {pct === 100 ? 'ALL-IN' : `%${pct}`}
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 gap-2.5">
              {snap.doors.map((d) => {
                const chosen = me?.currentDoorVote === d.id;
                return (
                  <button
                    key={d.id}
                    type="button"
                    onClick={() => {
                      knowledgeSound.play('doorSelect');
                      navigator.vibrate?.(25);
                      emit(KP_C2S.VOTE_DOOR, { doorId: d.id });
                    }}
                    style={{ borderColor: chosen ? '#fde047' : d.accent }}
                    className={`flex items-center justify-between rounded-2xl border-2 px-4 py-4 text-left shadow-lg transition active:scale-95 ${
                      chosen ? 'bg-amber-400/30 ring-2 ring-amber-300' : 'bg-slate-900/75'
                    }`}
                  >
                    <div className="flex items-center gap-3">
                      <span className="text-3xl">{d.emoji}</span>
                      <div>
                        <div className="text-base font-black text-white">{d.label}</div>
                        {d.isAiCustom && (
                          <div className="text-[10px] font-extrabold text-amber-300">
                            ✨ {d.suggestedByName || 'Oyuncu'} AI Kapısı
                          </div>
                        )}
                        {!d.isAiCustom && d.branchedFrom && (
                          <div className="text-[10px] font-extrabold text-amber-300">🔗 Dallanan Kapı</div>
                        )}
                      </div>
                    </div>
                    <span className="rounded-full bg-white/10 px-2.5 py-1 text-xs font-black text-white">
                      {chosen ? 'Seçildi!' : `${d.voterIds.length} oy`}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* ---- POWER PLAY PICK ---- */}
        {(snap.phase === 'power_play_pick' || snap.phase === 'pyramid_power_play') && me && (
          <div className="space-y-4">
            <div className="text-center">
              <h2 className="text-xl font-black text-amber-200">⚡ Sabotajını Seç!</h2>
              <p className="text-xs font-bold text-slate-300">
                {me.hasChosenPowerPlay
                  ? 'Sabotajın fırlatılmaya hazır! Diğer oyuncular bekleniyor...'
                  : pickedPowerPlay
                    ? 'Şimdi hedef alacağın rakibe dokun!'
                    : 'Önce elinden bir Power Play seç'}
              </p>
            </div>

            {/* Ayna Kalkanı (Reflect Counter-Sabotage — 1 use per match!) */}
            {me.reflectShieldAvailable && (
              <button
                type="button"
                onClick={() => {
                  knowledgeSound.play('shieldReflect');
                  navigator.vibrate?.([35, 25, 35]);
                  emit(KP_C2S.ACTIVATE_REFLECT);
                }}
                className={`flex w-full items-center justify-center gap-2 rounded-2xl border-2 py-3 text-xs font-black transition active:scale-95 ${
                  me.reflectActiveThisRound
                    ? 'border-cyan-200 bg-cyan-400 text-slate-950 shadow-[0_0_24px_rgba(34,211,238,0.6)]'
                    : 'border-cyan-400/60 bg-cyan-950/55 text-cyan-200'
                }`}
              >
                {me.reflectActiveThisRound
                  ? '🪞 AYNA KALKANI AKTİF! Saldırılar Geri Sekecek!'
                  : '🛡️ Ayna Kalkanını Aç (1 Hak · Sabotajı Geri Sektir!)'}
              </button>
            )}

            {!me.hasChosenPowerPlay && (
              <>
                <div className="grid grid-cols-1 gap-2">
                  {(me.handPowerPlays || []).map((pid) => {
                    const meta = POWER_PLAY_META[pid];
                    const active = pickedPowerPlay === pid;
                    return (
                      <button
                        key={pid}
                        type="button"
                        onClick={() => setPickedPowerPlay(pid)}
                        style={{ borderColor: active ? '#fde047' : meta.color }}
                        className={`flex items-center gap-3 rounded-2xl border-2 px-4 py-3 text-left transition active:scale-95 ${
                          active ? 'bg-amber-400/25 ring-2 ring-amber-300' : 'bg-slate-900/75'
                        }`}
                      >
                        <span className="text-3xl">{meta.emoji}</span>
                        <div>
                          <div className="text-sm font-black text-white">{meta.name}</div>
                          <div className="text-[11px] font-bold text-slate-300">{meta.shortDesc}</div>
                        </div>
                      </button>
                    );
                  })}
                </div>

                {pickedPowerPlay && (
                  <div className="space-y-2">
                    <div className="text-center text-xs font-black uppercase text-rose-300">🎯 Hedef Seç</div>
                    <div className="grid grid-cols-2 gap-2">
                      {rivals.map((rv) => (
                        <button
                          key={rv.playerId}
                          type="button"
                          onClick={() => {
                            knowledgeSound.play('powerPlayThrow');
                            navigator.vibrate?.(45);
                            emit(KP_C2S.CAST_POWER_PLAY, { powerPlay: pickedPowerPlay, targetPlayerId: rv.playerId });
                          }}
                          className="flex items-center gap-2 rounded-2xl border border-rose-400/60 bg-rose-950/55 p-2.5 text-left active:scale-95"
                        >
                          <PlayerPortrait avatar={rv.avatar} selfieDataUrl={rv.selfieDataUrl} selfieProp={rv.selfieProp} size={36} />
                          <div className="min-w-0">
                            <div className="truncate text-xs font-black text-white">{rv.name}</div>
                            <div className="text-[10px] font-bold text-amber-300">
                              {snap.phase === 'pyramid_power_play' ? `Adım ${rv.pyramidStep}` : `${rv.score} p`}
                            </div>
                          </div>
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </>
            )}
          </div>
        )}

        {/* ---- POWER PLAY SHOWDOWN ALERT (PHONE) ---- */}
        {isPowerShowdown && me && (
          <div className="space-y-3 text-center">
            {me.incomingPowerPlays.length > 0 ? (
              <div className="kp-siren-pulse kp-clash-slam space-y-3 rounded-3xl border-2 border-rose-400 bg-rose-950/85 p-6 shadow-2xl">
                <div className="text-5xl">😱</div>
                <div className="text-2xl font-black text-amber-200">
                  {snap.pileOnTargetId === playerId ? '🎯 HEDEF TAHTASI OLDUN!' : 'SALDIRI ALTINDASIN!'}
                </div>
                <div className="space-y-2">
                  {me.incomingPowerPlays.map((s) => (
                    <div
                      key={s.id}
                      className="flex items-center justify-center gap-2 rounded-2xl bg-slate-950/75 px-4 py-2.5 text-sm font-black text-white"
                    >
                      <span className="text-2xl">{POWER_PLAY_META[s.type].emoji}</span>
                      <span>
                        <span className="text-rose-300">{s.fromName}</span> sana{' '}
                        <span style={{ color: POWER_PLAY_META[s.type].color }}>{POWER_PLAY_META[s.type].name}</span> attı!
                      </span>
                    </div>
                  ))}
                </div>
                <div className="text-xs font-bold text-amber-100">Birazdan soru ekranında temizlemeye hazırlan!</div>
              </div>
            ) : (
              <div className="kp-glass kp-clash-slam space-y-3 rounded-3xl border-2 border-emerald-400/70 bg-emerald-950/50 p-6">
                <div className="text-5xl">😎</div>
                <div className="text-2xl font-black text-emerald-200">GÜVENDESİN!</div>
                <div className="text-xs font-bold text-slate-200">Kimse seni hedef almadı — rahat rahat cevapla!</div>
              </div>
            )}

            {myAttacks.length > 0 && (
              <div className="kp-glass rounded-2xl p-3 text-xs font-black text-amber-200 space-y-1">
                {myAttacks.map((a) => (
                  <div key={a.id} className={a.reflected ? 'text-cyan-300' : ''}>
                    {a.reflected
                      ? `🪞 EYVAH! ${a.targetName} ayna kalkanıyla ${POWER_PLAY_META[a.powerPlay].name} sabotajını SANA geri sektirdi!`
                      : `🚀 ${a.targetName} hedefine ${POWER_PLAY_META[a.powerPlay].emoji} ${POWER_PLAY_META[a.powerPlay].name} fırlattın!`}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* ---- QUESTION / PYRAMID QUESTION ---- */}
        {(snap.phase === 'question' || snap.phase === 'pyramid_question') && snap.currentQuestion && me && (
          <div className="space-y-3">
            <div className="kp-glass rounded-2xl p-3 text-center">
              <div className="text-[10px] font-black uppercase text-amber-300">
                {snap.currentQuestion.categoryEmoji} {snap.currentQuestion.categoryLabel}
              </div>
              <div className="mt-1 text-base font-black text-white">{snap.currentQuestion.prompt}</div>
            </div>

            {me.hasAnswered || lockedAnswer !== null ? (
              <div className="kp-glass kp-gold-rim rounded-3xl p-8 text-center">
                <div className="text-4xl">🔒</div>
                <div className="mt-2 text-lg font-black text-amber-200">
                  {lockedAnswer !== null ? `${OPT_LETTERS[lockedAnswer]} Şıkkı Kilitlendi!` : 'Cevabın Kilitlendi!'}
                </div>
                <div className="mt-1 text-xs font-bold text-slate-300">Sonuçlar TV ekranında açıklanıyor...</div>
              </div>
            ) : (
              <PowerPlayOverlay
                sabotages={me.incomingPowerPlays}
                onProgress={(pct) => emit(KP_C2S.SABOTAGE_PROGRESS, { pct })}
                onAllCleared={() => emit(KP_C2S.SABOTAGE_CLEARED)}
              >
                {({ wobble, maskText }) => (
                  <div className="grid grid-cols-1 gap-2.5 p-1">
                    {snap.currentQuestion!.options.map((opt, idx) => (
                      <button
                        key={idx}
                        type="button"
                        onClick={() => {
                          knowledgeSound.play('answerLock');
                          navigator.vibrate?.(30);
                          setLockedAnswer(idx);
                          emit(KP_C2S.SUBMIT_ANSWER, { optionIndex: idx });
                        }}
                        className={`flex items-center gap-3 rounded-2xl px-4 py-4 text-left shadow-xl active:scale-95 ${OPT_CLASSES[idx]} ${
                          wobble ? 'kp-animate-disco' : ''
                        }`}
                      >
                        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-black/30 font-black text-white">
                          {OPT_LETTERS[idx]}
                        </span>
                        <span className="text-base font-black text-white">{maskText(opt)}</span>
                      </button>
                    ))}
                  </div>
                )}
              </PowerPlayOverlay>
            )}
          </div>
        )}

        {/* ---- CHALLENGE ---- */}
        {snap.phase === 'challenge_intro' && snap.currentChallenge && (
          <div className="kp-glass kp-gold-rim rounded-3xl p-8 text-center space-y-2">
            <div className="text-5xl">
              {snap.currentChallenge.kind === 'timeline'
                ? '📅'
                : snap.currentChallenge.kind === 'scratch'
                  ? '🪙'
                  : snap.currentChallenge.kind === 'linking'
                    ? '🔗'
                    : snap.currentChallenge.kind === 'sorting'
                      ? '⚡'
                      : '🎡'}
            </div>
            <div className="text-2xl font-black text-amber-200">{snap.currentChallenge.title}</div>
            <p className="text-sm font-bold text-slate-200">{snap.currentChallenge.subtitle}</p>
            <div className="text-xs font-black text-sky-300">Hazır ol, başlıyor!</div>
          </div>
        )}

        {snap.phase === 'challenge_play' && snap.currentChallenge && me && (
          <ChallengeArena
            challenge={snap.currentChallenge}
            matchedPairIds={me.challengeMatchedPairIds || []}
            itemCursor={me.challengeItemCursor || 0}
            done={me.challengeDone}
            score={me.challengeScore}
            onAction={handleChallengeAction}
          />
        )}

        {/* ---- SYNCED 2-STAGE QUESTION / PYRAMID REVEAL ---- */}
        {isRevealPhase && me && (
          revealStage === 'suspense' ? (
            <div className="kp-glass kp-siren-pulse rounded-3xl border-2 border-amber-300 p-8 text-center space-y-3">
              <div className="text-5xl">🥁</div>
              <div className="text-xl font-black text-amber-200">Doğru cevap açıklanıyor...</div>
              {lockedAnswer !== null && (
                <div className="inline-block rounded-full bg-white/10 px-4 py-1 text-xs font-black text-white">
                  Seçimin: {OPT_LETTERS[lockedAnswer]}
                </div>
              )}
            </div>
          ) : didIWin ? (
            <div className="kp-correct-pop rounded-3xl border-4 border-yellow-300 bg-gradient-to-br from-emerald-500 to-green-700 p-7 text-center space-y-2 shadow-2xl">
              <div className="text-6xl">🎉</div>
              <div className="text-3xl font-black text-slate-950">DOĞRU BİLDİN!</div>
              <div className="text-xl font-black text-white">
                {snap.phase === 'pyramid_climb'
                  ? `🚀 +${me.lastStepDelta} Basamak Tırmandın!`
                  : `+${me.lastScoreDelta} Puan!`}
              </div>
              {snap.fastestPlayerId === playerId && (
                <div className="inline-block rounded-full bg-slate-950/80 px-3 py-1 text-xs font-black text-amber-300">
                  ⚡ En hızlı cevap senindi!
                </div>
              )}
              {me.incomingPowerPlays.length > 0 && (
                <div className="inline-block rounded-full bg-slate-950/80 px-3 py-1 text-xs font-black text-emerald-300">
                  🛡️ Sabotaja rağmen bildin!
                </div>
              )}
            </div>
          ) : (
            <div className="kp-clash-slam rounded-3xl border-2 border-rose-400 bg-gradient-to-br from-rose-900/95 to-slate-950 p-7 text-center space-y-3 shadow-2xl">
              <div className="text-5xl">💥</div>
              <div className="text-2xl font-black text-rose-200">YANLIŞ CEVAP!</div>
              {me.lastScoreDelta < 0 && (
                <div className="text-lg font-black text-rose-300">
                  🎲 {me.lastScoreDelta} Puan Bahis Kaybı!
                </div>
              )}
              {snap.currentQuestion && correctIdx !== undefined && (
                <div className="rounded-2xl border border-emerald-400/55 bg-emerald-950/80 px-4 py-3 text-sm font-black text-emerald-200">
                  ✅ Doğru cevap: {OPT_LETTERS[correctIdx]} — {snap.currentQuestion.options[correctIdx]}
                </div>
              )}
              <div className="text-xs font-bold text-slate-300">Pes etme, bir sonraki turda telafi edebilirsin!</div>
            </div>
          )
        )}

        {/* ---- CHALLENGE REVEAL / PYRAMID INTRO ---- */}
        {(snap.phase === 'challenge_reveal' || snap.phase === 'pyramid_intro') && me && (
          <div className="kp-glass kp-gold-rim rounded-3xl p-7 text-center space-y-2">
            <div className="text-5xl">{snap.phase === 'pyramid_intro' ? '🏔️' : '🎉'}</div>
            <div className="text-2xl font-black text-white">
              {snap.phase === 'pyramid_intro'
                ? `Başlangıç: Adım ${me.pyramidStep}/${PYRAMID_APEX_STEP}`
                : `+${me.lastScoreDelta} Puan!`}
            </div>
            <div className="text-sm font-bold text-amber-300">TV ekranını takip et!</div>
          </div>
        )}

        {/* ---- VICTORY ---- */}
        {snap.phase === 'victory' && (
          <div className="kp-glass kp-gold-rim rounded-3xl p-7 text-center space-y-2">
            <div className="text-5xl">{snap.winnerPlayerId === playerId ? '👑' : '🏁'}</div>
            <div className="text-2xl font-black text-amber-300">
              {snap.winnerPlayerId === playerId ? 'TEBRİKLER, KAZANDIN!' : 'Yarışma Bitti!'}
            </div>
            <div className="text-sm font-bold text-white">
              Toplam: {me?.score || 0} Puan · Basamak {me?.pyramidStep || 0}/{PYRAMID_APEX_STEP}
            </div>
          </div>
        )}
      </div>

      <SelfieBoothModal
        open={selfieOpen}
        roomCode={roomCode}
        playerName={me?.name || 'Oyuncu'}
        currentProp={me?.selfieProp || 'none'}
        currentSelfie={me?.selfieDataUrl || null}
        onSave={(dataUrl, prop: SelfiePropId) => emit(KP_C2S.SET_SELFIE, { dataUrl, prop })}
        onApplyToHubAvatar={onApplyToHubAvatar}
        onClose={() => setSelfieOpen(false)}
      />
    </div>
  );
}
