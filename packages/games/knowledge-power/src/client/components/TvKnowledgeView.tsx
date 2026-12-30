import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Bot,
  Check,
  FastForward,
  Play,
  RotateCcw,
  Sparkles,
  Trash2,
  Trophy,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import {
  getHubVoiceSettings,
  subscribeHubVoiceSettings,
} from '@fun-time/shared';
import {
  MATCH_PRESETS,
  PACK_THEME_OPTIONS,
  POWER_PLAY_META,
  PYRAMID_APEX_STEP,
} from '../../shared/constants.ts';
import {
  KP_C2S,
  KP_S2C,
  type GamePhase,
  type KnowledgeSettings,
  type KnowledgeSnapshot,
  type MatchLength,
  type PackThemeId,
} from '../../shared/types.ts';
import { disposeKnowledgeSocket, initKnowledgeSocket } from '../lib/socket.ts';
import { knowledgeSound, type PreparedSpeech } from '../lib/soundEngine.ts';
import { KnowledgeStage3D } from '../three/KnowledgeStage3D.tsx';
import { PackManagerModal } from './PackManagerModal.tsx';
import { PlayerPortrait } from './PlayerPortrait.tsx';

interface TvKnowledgeViewProps {
  roomCode: string;
  hostPin?: string;
  onDuckAudio?: (active: boolean) => void;
  onReturnToHub?: () => void;
}

const OPT_CLASSES = ['kp-opt-a', 'kp-opt-b', 'kp-opt-c', 'kp-opt-d'];
const OPT_LETTERS = ['A', 'B', 'C', 'D'];
const CONFETTI_COLORS = ['#34d399', '#fde047', '#f472b6', '#38bdf8', '#fb923c', '#a78bfa'];

export function TvKnowledgeView({ roomCode, hostPin, onDuckAudio, onReturnToHub }: TvKnowledgeViewProps) {
  const [snap, setSnap] = useState<KnowledgeSnapshot | null>(null);
  const [remainingSec, setRemainingSec] = useState<number | null>(null);
  const [hubDockSlot, setHubDockSlot] = useState<HTMLElement | null>(null);
  const [packOpen, setPackOpen] = useState(false);
  const [aiTopicInput, setAiTopicInput] = useState('');
  const [sfxMuted, setSfxMuted] = useState(() => knowledgeSound.isSfxMuted());
  const [notice, setNotice] = useState<string | null>(null);
  const [revealStage, setRevealStage] = useState<'suspense' | 'revealed'>('revealed');
  const [revealBurstSeq, setRevealBurstSeq] = useState(0);
  const [confettiSeed, setConfettiSeed] = useState(0);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const socketRef = useRef<ReturnType<typeof initKnowledgeSocket> | null>(null);
  const prevPhaseKeyRef = useRef<string | null>(null);
  const revealTimerRef = useRef<number | null>(null);
  const pendingPreparedRef = useRef<PreparedSpeech | null>(null);
  const lastHeartbeatSecRef = useRef<number | null>(null);
  const snapRef = useRef<KnowledgeSnapshot | null>(null);
  snapRef.current = snap;

  const emitTtsStatus = (speaking: boolean, phase: GamePhase, phaseStartedAt: number) => {
    const isSame = snapRef.current?.phase === phase && snapRef.current?.phaseStartedAt === phaseStartedAt;
    if (isSame) setIsSpeaking(speaking);
    socketRef.current?.emit(KP_C2S.TTS_STATUS, { speaking, phase, phaseStartedAt });
  };

  const speakForPhase = (
    textOrPrepared: string | PreparedSpeech,
    phase: GamePhase,
    phaseStartedAt: number,
    alreadyNotifiedSpeaking = false,
  ) => {
    if (typeof textOrPrepared === 'string') {
      if (!textOrPrepared.trim() || !getHubVoiceSettings().enabled || !knowledgeSound.isVoiceEnabled()) {
        if (alreadyNotifiedSpeaking) emitTtsStatus(false, phase, phaseStartedAt);
        return;
      }
    }
    if (!alreadyNotifiedSpeaking) {
      emitTtsStatus(true, phase, phaseStartedAt);
    }
    knowledgeSound.speak(textOrPrepared, () => {
      emitTtsStatus(false, phase, phaseStartedAt);
    });
  };

  useEffect(() => {
    setHubDockSlot(document.getElementById('ft-hub-dock-slot'));
    knowledgeSound.setVoiceEnabled(getHubVoiceSettings().enabled);
    return subscribeHubVoiceSettings((next) => {
      knowledgeSound.setVoiceEnabled(next.enabled);
    });
  }, []);

  const showNotice = (msg: string) => {
    setNotice(msg);
    window.setTimeout(() => setNotice((p) => (p === msg ? null : p)), 3500);
  };

  useEffect(() => {
    knowledgeSound.setDuckListener(onDuckAudio ?? null);
    const sock = initKnowledgeSocket({ roomCode, mode: 'tv', pin: hostPin });
    socketRef.current = sock;

    const onState = (next: KnowledgeSnapshot) => setSnap(next);
    const onError = (p: { message?: string }) => {
      if (p?.message) showNotice(p.message);
    };
    const onPowerAnim = () => knowledgeSound.play('powerPlayThrow');

    sock.on(KP_S2C.STATE, onState);
    sock.on(KP_S2C.ERROR, onError);
    sock.on(KP_S2C.POWER_PLAY_ANIM, onPowerAnim);
    if (sock.connected) sock.emit(KP_C2S.REQUEST_SYNC);

    return () => {
      if (revealTimerRef.current) {
        window.clearTimeout(revealTimerRef.current);
        revealTimerRef.current = null;
      }
      if (pendingPreparedRef.current) {
        pendingPreparedRef.current.audio.pause();
        pendingPreparedRef.current.audio.src = '';
        pendingPreparedRef.current = null;
      }
      knowledgeSound.stopSpeech();
      knowledgeSound.setDuckListener(null);
      sock.off(KP_S2C.STATE, onState);
      sock.off(KP_S2C.ERROR, onError);
      sock.off(KP_S2C.POWER_PLAY_ANIM, onPowerAnim);
      disposeKnowledgeSocket();
      socketRef.current = null;
    };
  }, [roomCode, hostPin, onDuckAudio]);

  // Countdown tick + last-5-seconds heartbeat tension
  useEffect(() => {
    if (!snap?.phaseEndsAt) {
      setRemainingSec(null);
      lastHeartbeatSecRef.current = null;
      return;
    }
    const offset = snap.serverNow - Date.now();
    const update = () => {
      const left = Math.max(0, Math.ceil(((snap.phaseEndsAt || 0) - (Date.now() + offset)) / 1000));
      setRemainingSec(left);
      if (
        (snap.phase === 'question' || snap.phase === 'pyramid_question') &&
        left >= 1 &&
        left <= 5 &&
        lastHeartbeatSecRef.current !== left
      ) {
        lastHeartbeatSecRef.current = left;
        knowledgeSound.play('heartbeat');
      }
    };
    update();
    const id = window.setInterval(update, 200);
    return () => window.clearInterval(id);
  }, [snap?.phaseEndsAt, snap?.serverNow, snap?.phase]);

  // Announcer TTS, Power Play chaos SFX & 2-stage drumroll answer reveal
  useEffect(() => {
    if (!snap) return;
    const phaseKey = `${snap.phase}:${snap.phaseStartedAt}`;
    if (prevPhaseKeyRef.current === phaseKey) return;
    prevPhaseKeyRef.current = phaseKey;
    const currentPhase = snap.phase;
    const currentPhaseStartedAt = snap.phaseStartedAt;
    knowledgeSound.setVoiceEnabled(getHubVoiceSettings().enabled);

    if (revealTimerRef.current) {
      window.clearTimeout(revealTimerRef.current);
      revealTimerRef.current = null;
    }
    if (pendingPreparedRef.current) {
      pendingPreparedRef.current.audio.pause();
      pendingPreparedRef.current.audio.src = '';
      pendingPreparedRef.current = null;
    }
    knowledgeSound.stopSpeech();
    setIsSpeaking(false);

    if (currentPhase === 'door_vote') {
      knowledgeSound.play('doorSelect');
      speakForPhase(snap.announcement || 'Kapı oylaması başladı!', currentPhase, currentPhaseStartedAt);
    } else if (currentPhase === 'power_play_pick' || currentPhase === 'pyramid_power_play') {
      speakForPhase('Power Play zamanı! Rakibini seç ve sabotajını fırlat!', currentPhase, currentPhaseStartedAt);
    } else if (currentPhase === 'power_play_reveal' || currentPhase === 'pyramid_power_play_reveal') {
      const reflectedNotice = snap.powerPlayNotices.find((n) => n.reflected);
      if (reflectedNotice) {
        knowledgeSound.play('shieldReflect');
        speakForPhase(
          `Ayna kalkanı! ${reflectedNotice.targetName}, ${reflectedNotice.fromName} oyuncusunun sabotajını geri sektirdi!`,
          currentPhase,
          currentPhaseStartedAt,
        );
      } else if (snap.pileOnTargetId) {
        knowledgeSound.play('pileOnSiren');
        const victim = snap.players.find((p) => p.playerId === snap.pileOnTargetId);
        speakForPhase(`Hedef tahtası! Herkes ${victim?.name || 'lidere'} yüklendi!`, currentPhase, currentPhaseStartedAt);
      } else {
        snap.powerPlayNotices.slice(0, 4).forEach((_, idx) => {
          window.setTimeout(() => knowledgeSound.play('sabotageBoom'), idx * 240);
        });
        const first = snap.powerPlayNotices[0];
        if (first) {
          const meta = POWER_PLAY_META[first.powerPlay];
          speakForPhase(
            `${first.fromName}, ${first.targetName} oyuncusuna ${meta.name} attı!`,
            currentPhase,
            currentPhaseStartedAt,
          );
        }
      }
    } else if ((currentPhase === 'question' || currentPhase === 'pyramid_question') && snap.currentQuestion) {
      lastHeartbeatSecRef.current = null;
      speakForPhase(snap.currentQuestion.prompt, currentPhase, currentPhaseStartedAt);
    } else if (currentPhase === 'question_reveal' || currentPhase === 'pyramid_climb') {
      // Stage A: 1.75s high-tension drumroll while preloading the reveal TTS MP3!
      setRevealStage('suspense');
      knowledgeSound.play('drumroll');

      const revealSpeechText =
        currentPhase === 'question_reveal' && snap.currentQuestion
          ? `Doğru cevap: ${snap.currentQuestion.options[snap.currentQuestion.correctIndex ?? 0]}. ${snap.currentQuestion.funFact || ''}`
          : currentPhase === 'pyramid_climb' && snap.announcement
            ? snap.announcement
            : '';
      const prepared = revealSpeechText ? knowledgeSound.prepareSpeech(revealSpeechText) : null;
      if (prepared) {
        pendingPreparedRef.current = prepared;
        emitTtsStatus(true, currentPhase, currentPhaseStartedAt);
      }

      revealTimerRef.current = window.setTimeout(() => {
        revealTimerRef.current = null;
        const latest = snapRef.current;
        if (!latest || latest.phase !== currentPhase || latest.phaseStartedAt !== currentPhaseStartedAt) {
          if (pendingPreparedRef.current === prepared && prepared) {
            prepared.audio.pause();
            prepared.audio.src = '';
            pendingPreparedRef.current = null;
            emitTtsStatus(false, currentPhase, currentPhaseStartedAt);
          }
          return;
        }
        setRevealStage('revealed');
        setRevealBurstSeq((s) => s + 1);
        setConfettiSeed((s) => s + 1);
        const anyoneCorrect = latest.players.some(
          (p) => p.revealedAnswerIndex === latest.currentQuestion?.correctIndex,
        );
        knowledgeSound.play(anyoneCorrect ? 'correct' : 'wrong');
        if (latest.phase === 'pyramid_climb' && latest.announcement) {
          knowledgeSound.play('pyramidStep');
        }
        if (prepared) {
          pendingPreparedRef.current = null;
          speakForPhase(prepared, currentPhase, currentPhaseStartedAt, true);
        }
      }, 1750);
    } else if (currentPhase === 'pyramid_intro') {
      knowledgeSound.play('pyramidStep');
      speakForPhase(
        'Büyük final! Bilgi Piramidi yükseliyor. Onuncu basamağa ilk ulaşan kazanır!',
        currentPhase,
        currentPhaseStartedAt,
      );
    } else if (currentPhase === 'victory') {
      setRevealStage('revealed');
      setConfettiSeed((s) => s + 1);
      knowledgeSound.play('victory');
      if (snap.victoryRoast || snap.announcement) {
        speakForPhase(snap.victoryRoast || snap.announcement || '', currentPhase, currentPhaseStartedAt);
      }
    } else {
      setRevealStage('revealed');
    }
  }, [snap]);

  const emit = (event: string, payload?: unknown) => {
    socketRef.current?.emit(event, payload ?? {}, (res: { ok?: boolean; error?: string }) => {
      if (res && !res.ok && res.error) showNotice(res.error);
    });
  };

  const updateSettings = (partial: Partial<KnowledgeSettings>) => {
    emit(KP_C2S.UPDATE_SETTINGS, partial);
  };

  if (!snap) {
    return (
      <div className="ft-scope-knowledge fixed inset-0 flex items-center justify-center">
        <div className="kp-glass rounded-3xl px-8 py-6 text-center">
          <div className="text-4xl">⚡</div>
          <div className="mt-2 text-lg font-black text-white">Bilgi Güçtür stüdyosu kuruluyor...</div>
        </div>
      </div>
    );
  }

  const isQuestionActive = snap.phase === 'question' || snap.phase === 'pyramid_question';
  const isRevealPhase = snap.phase === 'question_reveal' || snap.phase === 'pyramid_climb';
  const isSuspense = isRevealPhase && revealStage === 'suspense';
  const isRevealed = isRevealPhase && revealStage === 'revealed';
  const isUrgent = isQuestionActive && remainingSec !== null && remainingSec <= 5 && remainingSec >= 1;
  const isPowerShowdown = snap.phase === 'power_play_reveal' || snap.phase === 'pyramid_power_play_reveal';

  const phaseLabel =
    snap.phase === 'lobby'
      ? 'Lobi'
      : isPowerShowdown
        ? 'Sabotaj Şovu!'
        : snap.phase.startsWith('pyramid')
          ? `Piramit ${snap.pyramidTurn}/${snap.maxPyramidTurns}`
          : snap.phase.startsWith('challenge')
            ? `Mini Oyun ${snap.challengeNumber}/${snap.totalChallenges}`
            : snap.phase === 'victory'
              ? 'Final!'
              : `Tur ${snap.roundIndex}/${snap.totalQuizRounds}`;

  const dockContent = (
    <div className="flex items-center gap-1.5">
      <span className="rounded-full bg-indigo-500/35 px-2.5 py-0.5 text-[11px] font-black text-indigo-100 whitespace-nowrap">
        {phaseLabel}
      </span>
      {isSpeaking && (remainingSec === null || remainingSec === 0) ? (
        <span className="animate-pulse rounded-full bg-emerald-500/30 px-2.5 py-0.5 text-[11px] font-black text-emerald-100 whitespace-nowrap">
          🎙️ Sunucu konuşuyor...
        </span>
      ) : (
        remainingSec !== null && (
          <span
            className={`rounded-full px-2.5 py-0.5 font-mono text-[11px] font-black whitespace-nowrap transition-transform ${
              isUrgent ? 'scale-110 bg-rose-500 text-white shadow-lg shadow-rose-500/50' : 'bg-amber-400/25 text-amber-200'
            }`}
          >
            {isUrgent ? `🔥 ${remainingSec}s` : `⏱ ${remainingSec}s`}
          </span>
        )
      )}
      <button
        type="button"
        onClick={() => {
          const next = !sfxMuted;
          setSfxMuted(next);
          knowledgeSound.setSfxMuted(next);
        }}
        className="rounded-full bg-white/10 p-1 text-slate-100 hover:bg-white/20"
        title="Efekt Sesi"
      >
        {sfxMuted ? <VolumeX className="h-3.5 w-3.5" /> : <Volume2 className="h-3.5 w-3.5" />}
      </button>
      <button
        type="button"
        onClick={() => setPackOpen(true)}
        className="rounded-full bg-amber-400/20 px-2.5 py-0.5 text-[11px] font-extrabold text-amber-200 hover:bg-amber-400/30 whitespace-nowrap"
      >
        <Sparkles className="mr-1 inline h-3 w-3" /> Soru Paketi
      </button>
      {snap.phase !== 'lobby' && snap.phase !== 'victory' && (
        <button
          type="button"
          onClick={() => emit(KP_C2S.SKIP_PHASE)}
          className="rounded-full bg-white/10 px-2 py-0.5 text-[11px] font-extrabold text-slate-100 hover:bg-white/20 whitespace-nowrap"
          title="Bu aşamayı ilerlet"
        >
          <FastForward className="inline h-3 w-3" /> Geç
        </button>
      )}
    </div>
  );

  return (
    <div className="ft-scope-knowledge fixed inset-0 overflow-hidden">
      <KnowledgeStage3D
        phase={snap.phase}
        players={snap.players}
        pyramidTraps={snap.pyramidTraps}
        powerPlayNotices={snap.powerPlayNotices}
        pileOnTargetId={snap.pileOnTargetId}
        revealBurstSeq={revealBurstSeq}
      />

      {/* Last-5-seconds pulsing crimson heartbeat tension vignette */}
      {isUrgent && (
        <div
          className="kp-tension-vignette pointer-events-none fixed inset-0 z-30"
          aria-hidden="true"
        />
      )}

      {/* Celebratory confetti sparks on reveal & victory */}
      {(isRevealed || snap.phase === 'victory') && confettiSeed > 0 && (
        <div key={confettiSeed} className="pointer-events-none fixed inset-0 z-30 overflow-hidden" aria-hidden="true">
          {Array.from({ length: 24 }, (_, i) => (
            <span
              key={i}
              className="kp-confetti-piece absolute top-0 block rounded-sm"
              style={{
                left: `${(i * 4.3 + (confettiSeed % 5)) % 98}%`,
                width: 8 + (i % 4) * 3,
                height: 12 + (i % 3) * 4,
                background: CONFETTI_COLORS[i % CONFETTI_COLORS.length],
                animationDuration: `${1.8 + (i % 5) * 0.35}s`,
                animationDelay: `${(i % 6) * 0.08}s`,
              }}
            />
          ))}
        </div>
      )}

      {hubDockSlot && createPortal(dockContent, hubDockSlot)}

      {notice && (
        <div className="pointer-events-none fixed left-1/2 top-16 z-50 -translate-x-1/2 rounded-full border border-amber-300/60 bg-slate-950/90 px-5 py-2 text-sm font-black text-amber-100 shadow-2xl">
          {notice}
        </div>
      )}

      <div className="relative z-10 flex h-full w-full flex-col overflow-auto px-4 py-4 sm:px-6">
        {/* ==================== LOBBY (LEFT = Ayarlar, RIGHT = Oyuncular) ==================== */}
        {snap.phase === 'lobby' && (
          <div className="mx-auto grid w-full max-w-[1360px] flex-1 grid-cols-1 items-start gap-5 lg:grid-cols-12">
            {/* LEFT: Game Settings */}
            <aside className="kp-glass kp-gold-rim space-y-4 rounded-3xl p-5 lg:col-span-5">
              <div className="flex items-center gap-3">
                <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br from-indigo-500 to-amber-400 text-2xl shadow-lg">
                  ⚡
                </div>
                <div>
                  <h2 className="text-2xl font-black text-white">Bilgi Güçtür</h2>
                  <p className="text-xs font-bold text-indigo-200">
                    Kapı Oylaması · 8 Sabotaj · 3 Mini Oyun · 3D Piramit
                  </p>
                </div>
              </div>

              <div className="space-y-3 text-xs">
                <div>
                  <div className="mb-1 font-black uppercase text-slate-300">Maç Uzunluğu</div>
                  <div className="grid grid-cols-3 gap-1.5">
                    {(['short', 'classic', 'marathon'] as MatchLength[]).map((len) => (
                      <button
                        key={len}
                        type="button"
                        onClick={() => updateSettings({ matchLength: len })}
                        className={`rounded-xl py-2 font-black transition ${
                          snap.settings.matchLength === len
                            ? 'bg-amber-400 text-slate-950'
                            : 'bg-white/10 text-slate-200 hover:bg-white/20'
                        }`}
                      >
                        {MATCH_PRESETS[len].shortLabel}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <div className="mb-1 font-black uppercase text-slate-300">Power Play Sabotaj Modu</div>
                  <div className="grid grid-cols-3 gap-1.5">
                    {([
                      ['full8', 'Tam 8 (Decades)'],
                      ['classic5', 'Klasik 5'],
                      ['off', 'Kapalı'],
                    ] as const).map(([val, lbl]) => (
                      <button
                        key={val}
                        type="button"
                        onClick={() => updateSettings({ powerPlayMode: val })}
                        className={`rounded-xl py-2 font-black transition ${
                          snap.settings.powerPlayMode === val
                            ? 'bg-indigo-500 text-white'
                            : 'bg-white/10 text-slate-200 hover:bg-white/20'
                        }`}
                      >
                        {lbl}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <div className="mb-1 font-black uppercase text-slate-300">Soru Süresi</div>
                    <select
                      value={snap.settings.questionSec}
                      onChange={(e) => updateSettings({ questionSec: Number(e.target.value) })}
                      className="w-full rounded-xl border border-white/15 bg-slate-900/90 px-3 py-2 font-bold text-white"
                    >
                      <option value={12}>12 saniye (Hızlı)</option>
                      <option value={15}>15 saniye (Normal)</option>
                      <option value={20}>20 saniye (Rahat)</option>
                    </select>
                  </div>
                  <div>
                    <div className="mb-1 font-black uppercase text-slate-300">Soru Teması</div>
                    <select
                      value={snap.settings.packTheme}
                      onChange={(e) => updateSettings({ packTheme: e.target.value as PackThemeId })}
                      className="w-full rounded-xl border border-white/15 bg-slate-900/90 px-3 py-2 font-bold text-white"
                    >
                      {PACK_THEME_OPTIONS.map((t) => (
                        <option key={t.id} value={t.id}>{t.emoji} {t.label}</option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="flex items-center justify-between rounded-2xl bg-white/5 px-3.5 py-2.5">
                  <span className="font-bold text-slate-200">Geriden Gelenlere Çifte Bela</span>
                  <button
                    type="button"
                    onClick={() => updateSettings({ comebackDoubleTrouble: !snap.settings.comebackDoubleTrouble })}
                    className={`rounded-full px-3 py-1 font-black ${snap.settings.comebackDoubleTrouble ? 'bg-amber-400 text-slate-950' : 'bg-slate-700 text-slate-300'}`}
                  >
                    {snap.settings.comebackDoubleTrouble ? 'Açık' : 'Kapalı'}
                  </button>
                </div>

                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => emit(KP_C2S.ADD_BOTS, { count: 3 })}
                    className="flex flex-1 items-center justify-center gap-1 rounded-xl bg-sky-500/25 py-2 font-black text-sky-100 hover:bg-sky-500/35"
                  >
                    <Bot className="h-4 w-4" /> +3 Bot
                  </button>
                  <button
                    type="button"
                    onClick={() => emit(KP_C2S.CLEAR_BOTS)}
                    className="flex items-center justify-center gap-1 rounded-xl bg-white/10 px-3 py-2 font-black text-slate-200 hover:bg-rose-500/30"
                  >
                    <Trash2 className="h-3.5 w-3.5" /> Bot Sil
                  </button>
                  <button
                    type="button"
                    onClick={() => setPackOpen(true)}
                    className="flex items-center justify-center gap-1 rounded-xl bg-purple-500/30 px-3 py-2 font-black text-purple-100 hover:bg-purple-500/45"
                  >
                    <Sparkles className="h-3.5 w-3.5" /> AI Paket ({snap.customQuestionCount})
                  </button>
                </div>
              </div>

              <button
                type="button"
                onClick={() => emit(KP_C2S.START_GAME)}
                disabled={snap.players.length < 1}
                className="kp-pulse-gold flex w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-amber-400 via-yellow-300 to-amber-500 py-4 text-lg font-black text-slate-950 shadow-2xl transition hover:scale-[1.01] disabled:opacity-40"
              >
                <Play className="h-5 w-5 fill-slate-950" /> Yarışmayı Başlat!
              </button>
            </aside>

            {/* RIGHT: Players Grid */}
            <section className="kp-glass space-y-4 rounded-3xl p-5 lg:col-span-7">
              <div className="flex items-center justify-between">
                <h3 className="text-lg font-black text-white">
                  Yarışmacılar ({snap.players.length}/8)
                </h3>
                <span className="rounded-full bg-indigo-500/30 px-3 py-1 text-xs font-bold text-indigo-100">
                  📸 Telefonlardan Selfie Çekebilirsiniz!
                </span>
              </div>

              {snap.players.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-white/20 py-14 text-center text-sm font-bold text-slate-300">
                  Oyuncular lobiden bekleniyor veya sol panelden bot ekleyebilirsiniz.
                </div>
              ) : (
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4">
                  {snap.players.map((p) => (
                    <div
                      key={p.playerId}
                      className={`kp-animate-pop flex flex-col items-center rounded-2xl border p-3 text-center transition ${
                        p.connected ? 'border-white/15 bg-white/8' : 'border-rose-400/30 bg-slate-900/60 opacity-60'
                      }`}
                    >
                      <PlayerPortrait
                        avatar={p.avatar}
                        selfieDataUrl={p.selfieDataUrl}
                        selfieProp={p.selfieProp}
                        size={64}
                      />
                      <div className="mt-2 w-full truncate text-sm font-black text-white">{p.name}</div>
                      <div className="text-[10px] font-bold text-amber-200/80">
                        {p.isBot ? '🤖 Bot Yarışmacı' : p.selfieDataUrl ? '📸 Selfie Hazır' : 'Hazır'}
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {/* Live AI Custom Doors Queue (Host 1-click build!) */}
              <div className="space-y-2.5 rounded-2xl border border-purple-400/30 bg-purple-950/35 p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-sm font-black text-purple-100">
                    ✨ Canlı AI Özel Kapı Önerileri
                  </div>
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      const clean = aiTopicInput.trim();
                      if (clean.length < 2) return;
                      emit(KP_C2S.BUILD_AI_DOOR, { topic: clean });
                      setAiTopicInput('');
                      showNotice(`"${clean}" AI kapısı üretiliyor...`);
                    }}
                    className="flex gap-1.5"
                  >
                    <input
                      type="text"
                      maxLength={40}
                      value={aiTopicInput}
                      onChange={(e) => setAiTopicInput(e.target.value)}
                      placeholder="Hızlı AI konu ekle..."
                      className="rounded-xl border border-white/15 bg-slate-950/80 px-3 py-1 text-xs font-bold text-white outline-none focus:border-amber-300"
                    />
                    <button
                      type="submit"
                      className="rounded-xl bg-amber-400 px-3 py-1 text-xs font-black text-slate-950"
                    >
                      + Üret
                    </button>
                  </form>
                </div>

                {snap.topicSuggestions.length === 0 ? (
                  <p className="text-xs font-semibold text-purple-200/75">
                    Oyuncular telefonlarından istedikleri konuyu önerebilir — tek tıkla 4 soruluk özel AI kapısına dönüşür!
                  </p>
                ) : (
                  <div className="flex flex-wrap gap-2">
                    {snap.topicSuggestions.map((s) => (
                      <div
                        key={s.id}
                        className="flex items-center gap-2 rounded-full border border-white/15 bg-slate-950/75 px-3 py-1 text-xs font-bold text-white"
                      >
                        <span>✨ {s.topic}</span>
                        <span className="text-[10px] text-slate-400">({s.playerName})</span>
                        {s.status === 'ready' ? (
                          <span className="rounded-full bg-emerald-500/25 px-2 py-0.5 text-[10px] font-black text-emerald-200">
                            Hazır!
                          </span>
                        ) : s.status === 'generating' ? (
                          <span className="rounded-full bg-amber-400/25 px-2 py-0.5 text-[10px] font-black text-amber-200">
                            Üretiliyor...
                          </span>
                        ) : (
                          <button
                            type="button"
                            onClick={() => emit(KP_C2S.BUILD_AI_DOOR, { suggestionId: s.id })}
                            className="rounded-full bg-purple-500 px-2.5 py-0.5 text-[10px] font-black text-white hover:bg-purple-400"
                          >
                            AI Kapı Üret
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </section>
          </div>
        )}

        {/* ==================== DOOR VOTE ==================== */}
        {snap.phase === 'door_vote' && (
          <div className="mx-auto my-auto w-full max-w-5xl space-y-6 text-center">
            <div className="space-y-2">
              {snap.roundModifier === 'golden_2x' && (
                <div className="kp-siren-pulse mx-auto inline-block rounded-full border-2 border-yellow-200 bg-gradient-to-r from-amber-500 to-yellow-400 px-6 py-1.5 text-sm font-black text-slate-950 shadow-2xl">
                  ✨ ALTIN SORU — BU TUR 2× PUAN! ✨
                </div>
              )}
              {snap.roundModifier === 'wager' && (
                <div className="kp-siren-pulse mx-auto inline-block rounded-full border-2 border-rose-300 bg-gradient-to-r from-rose-600 to-orange-500 px-6 py-1.5 text-sm font-black text-white shadow-2xl">
                  🎲 RİSKLİ BAHİS TURU — TELEFONDAN ALL-IN YAPABİLİRSİN!
                </div>
              )}
              {snap.branchedFromLabel && (
                <div>
                  <span className="inline-block rounded-full bg-amber-400/20 px-3.5 py-1 text-xs font-black text-amber-200">
                    🔗 "{snap.branchedFromLabel}" konusundan dallanan kapılar!
                  </span>
                </div>
              )}
              <h2 className="mt-2 text-4xl font-black text-white drop-shadow">
                Hangi Kapıdan Geçiyoruz?
              </h2>
            </div>

            <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
              {snap.doors.map((d) => {
                const voters = snap.players.filter((p) => d.voterIds.includes(p.playerId));
                return (
                  <div
                    key={d.id}
                    className="kp-glass kp-animate-float flex min-h-[220px] flex-col items-center justify-between rounded-3xl border-2 p-5 shadow-2xl"
                    style={{ borderColor: d.accent, boxShadow: `0 0 32px ${d.accent}44` }}
                  >
                    <div className="text-5xl">{d.emoji}</div>
                    <div>
                      <div className="text-xl font-black text-white">{d.label}</div>
                      {d.isAiCustom && (
                        <div className="mt-1 rounded-full bg-amber-400/25 px-2 py-0.5 text-[10px] font-black text-amber-200">
                          ✨ {d.suggestedByName || 'Oyuncu'} AI Kapısı
                        </div>
                      )}
                      {!d.isAiCustom && d.branchedFrom && (
                        <div className="mt-1 text-[10px] font-extrabold text-amber-300">🔗 Bağlantılı</div>
                      )}
                    </div>
                    <div className="flex min-h-[38px] flex-wrap items-center justify-center gap-1">
                      {voters.map((v) => (
                        <PlayerPortrait key={v.playerId} avatar={v.avatar} selfieDataUrl={v.selfieDataUrl} selfieProp={v.selfieProp} size={32} />
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* ==================== POWER PLAY PICK ==================== */}
        {(snap.phase === 'power_play_pick' || snap.phase === 'pyramid_power_play') && (
          <div className="mx-auto my-auto w-full max-w-4xl space-y-5 text-center">
            <h2 className="text-4xl font-black text-amber-200 drop-shadow">
              ⚡ Power Play Sabotaj Zamanı!
            </h2>
            <p className="text-base font-bold text-indigo-100">
              Telefonundan bir sabotaj kartı seç ve lider rakibine fırlat!
            </p>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              {snap.players.map((p) => (
                <div
                  key={p.playerId}
                  className={`kp-glass flex flex-col items-center rounded-2xl p-4 transition ${
                    p.hasChosenPowerPlay ? 'border-2 border-emerald-400 bg-emerald-950/40' : ''
                  }`}
                >
                  <PlayerPortrait avatar={p.avatar} selfieDataUrl={p.selfieDataUrl} selfieProp={p.selfieProp} size={56} />
                  <div className="mt-2 font-black text-white">{p.name}</div>
                  <div className="mt-1 text-xs font-extrabold text-amber-300">
                    {snap.phase === 'pyramid_power_play' ? `Basamak ${p.pyramidStep}` : `${p.score} Puan`}
                  </div>
                  <div className="mt-2 rounded-full bg-white/10 px-3 py-0.5 text-[11px] font-black">
                    {p.hasChosenPowerPlay ? '🎯 Hedef Kilitledi!' : '⏳ Seçiyor...'}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* ==================== POWER PLAY CHAOS SHOWDOWN ("KİM KİME NE SALDIRDI!") ==================== */}
        {isPowerShowdown && (
          <div className="mx-auto my-auto w-full max-w-5xl space-y-5 text-center">
            {snap.pileOnTargetId ? (
              <div className="kp-siren-pulse mx-auto inline-flex items-center gap-3 rounded-3xl border-2 border-rose-400 bg-rose-950/90 px-7 py-3 text-2xl font-black text-amber-200 shadow-2xl sm:text-3xl">
                🚨 HEDEF TAHTASI! HERKES{' '}
                <span className="text-white underline decoration-amber-300">
                  {snap.players.find((p) => p.playerId === snap.pileOnTargetId)?.name?.toUpperCase()}
                </span>
                ’E YÜKLENDİ!
              </div>
            ) : (
              <h2 className="kp-clash-slam text-4xl font-black text-amber-200 drop-shadow">
                💥 SABOTAJ FIRTINASI!
              </h2>
            )}

            <div className="grid grid-cols-1 gap-3.5 md:grid-cols-2">
              {snap.powerPlayNotices.map((n, idx) => {
                const attacker = snap.players.find((p) => p.playerId === n.fromPlayerId);
                const victim = snap.players.find((p) => p.playerId === n.targetPlayerId);
                const meta = POWER_PLAY_META[n.powerPlay];
                return (
                  <div
                    key={n.id}
                    className={`kp-glass kp-clash-slam flex items-center justify-between gap-3 rounded-3xl border-2 px-5 py-4 shadow-2xl ${
                      n.isPileOn ? 'border-rose-400 bg-rose-950/55' : 'bg-slate-950/75'
                    }`}
                    style={{
                      borderColor: n.isPileOn ? '#fb7185' : meta.color,
                      animationDelay: `${idx * 220}ms`,
                      boxShadow: `0 0 32px ${meta.glow}`,
                    }}
                  >
                    {/* Attacker */}
                    <div className="flex w-28 shrink-0 flex-col items-center">
                      {attacker && (
                        <PlayerPortrait
                          avatar={attacker.avatar}
                          selfieDataUrl={attacker.selfieDataUrl}
                          selfieProp={attacker.selfieProp}
                          size={58}
                        />
                      )}
                      <span className="mt-1.5 w-full truncate text-xs font-black text-white">{n.fromName}</span>
                      <span className="text-[10px] font-bold text-slate-300">Saldıran</span>
                    </div>

                    {/* Flying Beam & Power Play Stamp */}
                    <div className="flex min-w-0 flex-1 flex-col items-center gap-1.5">
                      <div
                        className="rounded-full px-3.5 py-1 text-xs font-black text-slate-950 shadow-lg sm:text-sm"
                        style={{ background: n.reflected ? '#22d3ee' : meta.color }}
                      >
                        {n.reflected ? '🪞 AYNA KALKANIYLA SEKTİ!' : `${meta.emoji} ${meta.name.toUpperCase()}!`}
                      </div>
                      <div
                        className="kp-beam-track h-2.5 w-full rounded-full"
                        style={{
                          backgroundImage: n.reflected
                            ? 'linear-gradient(90deg, transparent, #22d3ee, #ffffff, #22d3ee, transparent)'
                            : `linear-gradient(90deg, transparent, ${meta.color}, #ffffff, ${meta.color}, transparent)`,
                        }}
                      />
                      {n.reflected && (
                        <span className="rounded-full bg-cyan-950/90 px-2.5 py-0.5 text-[10px] font-black text-cyan-200">
                          ↩️ {n.targetName} → {n.reflectedToName || n.fromName}
                        </span>
                      )}
                      {n.appliedEffects.length > 1 && (
                        <div className="flex flex-wrap justify-center gap-1">
                          {n.appliedEffects.map((eff) => (
                            <span
                              key={eff}
                              className="rounded-full bg-white/15 px-2 py-0.5 text-[10px] font-black text-amber-200"
                            >
                              {POWER_PLAY_META[eff].emoji} {POWER_PLAY_META[eff].name}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>

                    {/* Victim */}
                    <div className="kp-impact-hit flex w-28 shrink-0 flex-col items-center" style={{ animationDelay: `${idx * 220 + 260}ms` }}>
                      <div className="rounded-2xl p-0.5 ring-4 ring-rose-500/80">
                        {victim && (
                          <PlayerPortrait
                            avatar={victim.avatar}
                            selfieDataUrl={victim.selfieDataUrl}
                            selfieProp={victim.selfieProp}
                            size={58}
                          />
                        )}
                      </div>
                      <span className="mt-1.5 w-full truncate text-xs font-black text-rose-200">{n.targetName}</span>
                      <span className="text-[10px] font-black text-rose-400">
                        {n.isPileOn ? '🎯 HEDEF!' : 'Kurban'}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* ==================== QUESTION / PYRAMID QUESTION / 2-STAGE REVEAL ==================== */}
        {(isQuestionActive || isRevealPhase) && snap.currentQuestion && (
          <div className="mx-auto flex w-full max-w-5xl flex-1 flex-col justify-between gap-4">
            {/* Active chaos ticker strip during question */}
            {isQuestionActive && snap.powerPlayNotices.length > 0 && (
              <div className="flex flex-wrap justify-center gap-2">
                {snap.powerPlayNotices.map((n) => (
                  <span
                    key={n.id}
                    className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-slate-950/80 px-3 py-1 text-[11px] font-black text-slate-100 shadow-lg"
                  >
                    <span className="text-amber-300">{n.fromName}</span>
                    <span>→ {POWER_PLAY_META[n.powerPlay].emoji} →</span>
                    <span className="text-rose-300">{n.targetName}</span>
                  </span>
                ))}
              </div>
            )}

            {/* Top banner: Suspense vs Revealed */}
            {isSuspense && (
              <div className="kp-siren-pulse mx-auto rounded-full border-2 border-amber-300 bg-slate-950/90 px-6 py-2 text-base font-black text-amber-200 shadow-2xl">
                🥁 CEVAPLAR KİLİTLENDİ — DOĞRU CEVAP AÇIKLANIYOR...
              </div>
            )}
            {isRevealed && snap.announcement && (
              <div className="kp-clash-slam mx-auto rounded-full border-2 border-emerald-400 bg-emerald-950/90 px-6 py-2 text-base font-black text-emerald-100 shadow-2xl">
                {snap.announcement}
              </div>
            )}
            {isUrgent && (
              <div className="kp-siren-pulse mx-auto rounded-full border-2 border-rose-400 bg-rose-950/90 px-6 py-1.5 text-lg font-black text-white shadow-2xl">
                🔥 SON {remainingSec} SANİYE!
              </div>
            )}

            {/* Question Card */}
            <div className={`kp-glass kp-gold-rim rounded-3xl p-6 text-center ${snap.phase.startsWith('pyramid') ? 'mt-auto bg-slate-950/80' : ''}`}>
              <div className="mb-2 flex flex-wrap items-center justify-center gap-2 text-xs font-black uppercase tracking-widest text-amber-300">
                <span>{snap.currentQuestion.categoryEmoji} {snap.currentQuestion.categoryLabel}</span>
                {snap.roundModifier === 'golden_2x' && (
                  <span className="rounded-full bg-amber-400 px-2.5 py-0.5 text-[10px] text-slate-950">✨ 2× PUAN</span>
                )}
                {snap.roundModifier === 'wager' && (
                  <span className="rounded-full bg-rose-500 px-2.5 py-0.5 text-[10px] text-white">🎲 BAHİS TURU</span>
                )}
              </div>
              <h2 className="text-2xl font-black leading-snug text-white sm:text-4xl">
                {snap.currentQuestion.prompt}
              </h2>

              <div className="mt-5 grid grid-cols-1 gap-3.5 sm:grid-cols-2">
                {snap.currentQuestion.options.map((opt, idx) => {
                  const isCorrect = isRevealed && snap.currentQuestion?.correctIndex === idx;
                  const isWrongRevealed = isRevealed && snap.currentQuestion?.correctIndex !== idx;
                  const voters = isRevealPhase
                    ? snap.players.filter((p) => p.revealedAnswerIndex === idx)
                    : [];

                  return (
                    <div
                      key={idx}
                      className={`relative flex min-h-[82px] items-center justify-between gap-2 rounded-2xl px-5 py-4 text-left shadow-xl transition-all duration-300 ${
                        isCorrect
                          ? 'kp-correct-pop border-4 border-yellow-300 bg-gradient-to-r from-emerald-500 via-green-400 to-emerald-600'
                          : isWrongRevealed
                            ? 'border-2 border-rose-500/35 bg-slate-950/75 opacity-35 grayscale-[70%]'
                            : isSuspense
                              ? `${OPT_CLASSES[idx]} kp-suspense-sweep`
                              : OPT_CLASSES[idx]
                      }`}
                    >
                      <div className="flex min-w-0 items-center gap-3">
                        <span
                          className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-lg font-black ${
                            isCorrect ? 'bg-slate-950 text-emerald-300' : 'bg-black/30 text-white'
                          }`}
                        >
                          {isCorrect ? <Check className="h-6 w-6 stroke-[3.5]" /> : isWrongRevealed ? <X className="h-5 w-5 text-rose-400" /> : OPT_LETTERS[idx]}
                        </span>
                        <span className={`text-lg font-black sm:text-xl ${isCorrect ? 'text-slate-950' : 'text-white'}`}>
                          {opt}
                        </span>
                      </div>

                      <div className="flex shrink-0 flex-col items-end gap-1.5">
                        {isCorrect && (
                          <span className="rounded-full bg-slate-950/90 px-3 py-0.5 text-[11px] font-black text-emerald-300 shadow">
                            ✅ DOĞRU CEVAP!
                          </span>
                        )}
                        {isWrongRevealed && (
                          <span className="rounded-full bg-rose-950/90 px-2.5 py-0.5 text-[10px] font-black text-rose-300">
                            ✗ YANLIŞ
                          </span>
                        )}
                        {voters.length > 0 && (
                          <div className="flex -space-x-2">
                            {voters.slice(0, 5).map((v) => (
                              <div
                                key={v.playerId}
                                className={`relative rounded-full ${isCorrect ? 'ring-2 ring-yellow-200' : isWrongRevealed ? 'opacity-70 grayscale' : 'ring-2 ring-white'}`}
                              >
                                <PlayerPortrait avatar={v.avatar} selfieDataUrl={v.selfieDataUrl} selfieProp={v.selfieProp} size={32} />
                                {isWrongRevealed && (
                                  <span className="absolute -bottom-1 -right-1 rounded-full bg-rose-600 px-1 text-[8px] font-black text-white">✗</span>
                                )}
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>

              {isRevealed && snap.currentQuestion.funFact && (
                <div className="kp-clash-slam mt-4 rounded-2xl border border-emerald-400/45 bg-emerald-950/65 px-4 py-2.5 text-sm font-bold text-emerald-100">
                  💡 {snap.currentQuestion.funFact}
                </div>
              )}
            </div>

            {/* Live Player Status Strip with Sabotage & Floating Score Delta */}
            <div className="flex flex-wrap justify-center gap-2.5">
              {snap.players.map((p) => {
                const activeSab = p.incomingPowerPlays[0];
                const sabMeta = activeSab && !p.sabotageCleared ? POWER_PLAY_META[activeSab.type] : null;
                const wonThis = isRevealed && p.revealedAnswerIndex === snap.currentQuestion?.correctIndex;
                const lostThis = isRevealed && p.revealedAnswerIndex !== snap.currentQuestion?.correctIndex;
                return (
                  <div
                    key={p.playerId}
                    className={`kp-glass relative flex items-center gap-2.5 rounded-2xl border px-3 py-2 transition-all ${
                      wonThis
                        ? 'scale-105 border-emerald-400 bg-emerald-950/65 ring-2 ring-emerald-300'
                        : lostThis
                          ? 'border-rose-500/45 opacity-75'
                          : sabMeta
                            ? 'border-rose-400/60 bg-rose-950/35'
                            : 'border-white/15'
                    }`}
                  >
                    {/* Floating score / step popup on reveal */}
                    {isRevealed && (p.lastScoreDelta !== 0 || p.lastStepDelta > 0) && (
                      <span
                        className={`kp-score-float pointer-events-none absolute -top-5 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-full px-2.5 py-0.5 text-[11px] font-black shadow-xl ${
                          p.lastScoreDelta < 0 ? 'bg-rose-500 text-white' : 'bg-amber-400 text-slate-950'
                        }`}
                      >
                        {snap.phase === 'pyramid_climb'
                          ? `🚀 +${p.lastStepDelta} BASAMAK!`
                          : p.lastScoreDelta > 0
                            ? `+${p.lastScoreDelta}p!`
                            : `${p.lastScoreDelta}p!`}
                      </span>
                    )}

                    <PlayerPortrait avatar={p.avatar} selfieDataUrl={p.selfieDataUrl} selfieProp={p.selfieProp} size={40} />
                    <div className="min-w-[110px] text-left leading-tight">
                      <div className="text-xs font-black text-white">
                        {p.name}
                        {snap.roundModifier === 'wager' && p.currentWagerPct > 0 && (
                          <span className="ml-1 rounded bg-rose-500/80 px-1 py-0.5 text-[9px] text-white">
                            %{p.currentWagerPct}
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] font-bold text-amber-300">
                        {snap.phase.startsWith('pyramid')
                          ? `Adım ${p.pyramidStep}/${PYRAMID_APEX_STEP}`
                          : `${p.score} p`}
                        {p.playerId === snap.fastestPlayerId && isRevealed && ' · ⚡ HIZLI'}
                        {p.streak >= 2 && isRevealed && ` · 🔥x${p.streak}`}
                      </div>
                      <div className="text-[10px] font-bold text-sky-200">
                        {wonThis
                          ? '✅ Doğru!'
                          : lostThis
                            ? '❌ Yanlış'
                            : p.hasAnswered
                              ? `🔒 ${((p.currentAnswerMs || 0) / 1000).toFixed(1)}s`
                              : sabMeta
                                ? `${sabMeta.emoji} ${sabMeta.name} (%${p.sabotageProgressPct})`
                                : activeSab && p.sabotageCleared
                                  ? '💥 Sabotajı kırdı!'
                                  : '🤔 Düşünüyor'}
                      </div>
                      {!isRevealPhase && !p.hasAnswered && sabMeta && (
                        <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-slate-900/90">
                          <div
                            className="h-full rounded-full transition-all duration-200"
                            style={{
                              width: `${Math.max(4, p.sabotageProgressPct)}%`,
                              background: sabMeta.color,
                            }}
                          />
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* ==================== CHALLENGE INTRO / PLAY / REVEAL ==================== */}
        {snap.phase.startsWith('challenge') && (
          <div className="mx-auto my-auto w-full max-w-4xl space-y-5 text-center">
            <div className="kp-glass kp-gold-rim rounded-3xl p-6">
              <div className="text-xs font-black uppercase tracking-widest text-amber-300">
                Mini Meydan Okuma {snap.challengeNumber}/{snap.totalChallenges}
              </div>
              <h2 className="mt-1 text-4xl font-black text-white">
                {snap.currentChallenge?.kind === 'timeline' && '📅 '}
                {snap.currentChallenge?.kind === 'scratch' && '🪙 '}
                {snap.currentChallenge?.kind === 'linking' && '🔗 '}
                {snap.currentChallenge?.kind === 'sorting' && '⚡ '}
                {snap.currentChallenge?.kind === 'wheel' && '🎡 '}
                {snap.currentChallenge?.title}
              </h2>
              <p className="mt-1 text-base font-bold text-indigo-100">{snap.currentChallenge?.subtitle}</p>
            </div>

            {snap.phase === 'challenge_reveal' && snap.challengeSummary ? (
              <div className="kp-glass space-y-2.5 rounded-3xl p-5">
                {snap.challengeSummary.rankings.map((r) => (
                  <div key={r.playerId} className="flex items-center justify-between rounded-2xl bg-white/8 px-4 py-3">
                    <span className="text-lg font-black text-white">#{r.rank} {r.name}</span>
                    <span className="font-mono text-sm font-black text-amber-300">
                      {r.challengeScore} + {r.bonusPoints} bonus
                    </span>
                  </div>
                ))}
              </div>
            ) : (
              <div className="kp-glass space-y-3 rounded-3xl p-5">
                {snap.players.map((p) => {
                  const pct = p.challengeTotal > 0 ? Math.round((p.challengeProgress / p.challengeTotal) * 100) : 0;
                  return (
                    <div key={p.playerId} className="flex items-center gap-3">
                      <PlayerPortrait avatar={p.avatar} selfieDataUrl={p.selfieDataUrl} selfieProp={p.selfieProp} size={42} />
                      <div className="flex-1 text-left">
                        <div className="flex justify-between text-xs font-black">
                          <span className="text-white">{p.name}</span>
                          <span className="text-amber-300">
                            {p.challengeDone ? '🏆 Bitti!' : `${p.challengeProgress}/${p.challengeTotal}`} · {p.challengeScore} p
                          </span>
                        </div>
                        <div className="mt-1 h-3 w-full overflow-hidden rounded-full bg-slate-900">
                          <div
                            className="h-full rounded-full bg-gradient-to-r from-sky-400 via-indigo-400 to-amber-300 transition-all duration-300"
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* ==================== PYRAMID INTRO ==================== */}
        {snap.phase === 'pyramid_intro' && (
          <div className="mx-auto mt-auto mb-6 w-full max-w-4xl text-center space-y-4">
            <div className="kp-glass kp-gold-rim rounded-3xl p-6">
              <h2 className="text-4xl font-black text-amber-300">🏔️ 3D Bilgi Piramidi Finali!</h2>
              <p className="mt-1 text-base font-bold text-white">
                Önceki puanlar başlangıç avantajı verdi. Şimdi hızlı cevaplarla 10. basamağa ilk ulaşan kazanır!
              </p>
              <div className="mt-4 flex flex-wrap justify-center gap-3">
                {snap.players.map((p) => (
                  <div key={p.playerId} className="flex items-center gap-2 rounded-2xl bg-white/10 px-3.5 py-2">
                    <PlayerPortrait avatar={p.avatar} selfieDataUrl={p.selfieDataUrl} selfieProp={p.selfieProp} size={36} />
                    <div className="text-left text-xs font-black">
                      <div className="text-white">{p.name}</div>
                      <div className="text-amber-300">Başlangıç: Basamak {p.pyramidStep}</div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* ==================== VICTORY ==================== */}
        {snap.phase === 'victory' && (() => {
          const champ = snap.players.find((p) => p.playerId === snap.winnerPlayerId);
          return (
            <div className="mx-auto my-auto w-full max-w-4xl space-y-4 text-center">
              <div className="kp-glass kp-gold-rim kp-animate-pop rounded-3xl p-6 sm:p-7 space-y-4">
                <div className="flex flex-col items-center">
                  {champ && (
                    <div className="mb-2 rounded-3xl p-1.5 ring-4 ring-amber-300 shadow-[0_0_50px_rgba(251,191,36,0.55)]">
                      <PlayerPortrait
                        avatar={champ.avatar}
                        selfieDataUrl={champ.selfieDataUrl}
                        selfieProp={champ.selfieProp}
                        size={108}
                      />
                    </div>
                  )}
                  <h2 className="text-4xl font-black text-amber-300">
                    👑 {champ?.name || 'Şampiyon'} Kazandı!
                  </h2>
                </div>

                {/* Chirp 3 HD Spoken Victory Roast Card */}
                {snap.victoryRoast && (
                  <div className="mx-auto flex max-w-2xl flex-col items-center gap-2 rounded-2xl border border-indigo-300/35 bg-slate-950/75 px-5 py-3.5">
                    <p className="text-sm font-bold leading-relaxed text-amber-50 sm:text-base">
                      🎙️ “{snap.victoryRoast}”
                    </p>
                    <button
                      type="button"
                      onClick={() => knowledgeSound.speak(snap.victoryRoast || '')}
                      className="rounded-full bg-indigo-500/35 px-3 py-1 text-[11px] font-black text-indigo-100 hover:bg-indigo-500/50"
                    >
                      🔊 Spiker Yorumunu Tekrar Dinle
                    </button>
                  </div>
                )}

                {/* Nemesis Rivalry Spotlight */}
                {snap.nemesisPair && (
                  <div className="mx-auto inline-flex flex-wrap items-center justify-center gap-2 rounded-2xl border-2 border-rose-400/60 bg-rose-950/60 px-5 py-2.5 text-sm font-black text-rose-100 shadow-lg">
                    <span>⚔️ BAŞ DÜŞMANLAR:</span>
                    <span className="text-amber-200">{snap.nemesisPair.playerAName}</span>
                    <span className="rounded-full bg-slate-950/80 px-2.5 py-0.5 font-mono text-xs text-rose-300">
                      {snap.nemesisPair.aToB} ↔ {snap.nemesisPair.bToA}
                    </span>
                    <span className="text-amber-200">{snap.nemesisPair.playerBName}</span>
                    <span className="text-xs text-rose-200">({snap.nemesisPair.totalClashes} çatışma!)</span>
                  </div>
                )}

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  {snap.awards.map((a) => (
                    <div key={a.id} className="flex items-center gap-3 rounded-2xl border border-amber-300/35 bg-white/8 p-3 text-left">
                      <span className="text-3xl">{a.emoji}</span>
                      <div>
                        <div className="text-sm font-black text-amber-200">{a.title}: {a.playerName}</div>
                        <div className="text-xs font-bold text-slate-300">{a.detail}</div>
                      </div>
                    </div>
                  ))}
                </div>

                <div className="flex flex-wrap justify-center gap-3 pt-1">
                  <button
                    type="button"
                    onClick={() => emit(KP_C2S.REMATCH)}
                    className="inline-flex items-center gap-2 rounded-2xl bg-amber-400 px-6 py-3 text-sm font-black text-slate-950"
                  >
                    <RotateCcw className="h-4 w-4" /> Yeni Maç
                  </button>
                  <button
                    type="button"
                    onClick={() => emit(KP_C2S.RETURN_LOBBY)}
                    className="inline-flex items-center gap-2 rounded-2xl bg-white/15 px-6 py-3 text-sm font-black text-white"
                  >
                    <Trophy className="h-4 w-4" /> Oyun Lobisine Dön
                  </button>
                  {onReturnToHub && (
                    <button
                      type="button"
                      onClick={onReturnToHub}
                      className="rounded-2xl border border-white/20 px-6 py-3 text-sm font-black text-slate-200"
                    >
                      Ana Lobiye Dön
                    </button>
                  )}
                </div>
              </div>
            </div>
          );
        })()}
      </div>

      <PackManagerModal
        open={packOpen}
        roomCode={roomCode}
        hostPin={hostPin}
        customCount={snap.customQuestionCount}
        aiConfigured={snap.aiConfigured}
        onClose={() => setPackOpen(false)}
        onNotice={showNotice}
      />
    </div>
  );
}
