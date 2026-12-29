import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Bot,
  FastForward,
  Play,
  RotateCcw,
  Sparkles,
  Trash2,
  Trophy,
  Volume2,
  VolumeX,
} from 'lucide-react';
import {
  MATCH_PRESETS,
  PACK_THEME_OPTIONS,
  POWER_PLAY_META,
  PYRAMID_APEX_STEP,
} from '../../shared/constants.ts';
import {
  KP_C2S,
  KP_S2C,
  type KnowledgeSettings,
  type KnowledgeSnapshot,
  type MatchLength,
  type PackThemeId,
} from '../../shared/types.ts';
import { disposeKnowledgeSocket, initKnowledgeSocket } from '../lib/socket.ts';
import { knowledgeSound } from '../lib/soundEngine.ts';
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

export function TvKnowledgeView({ roomCode, hostPin, onDuckAudio, onReturnToHub }: TvKnowledgeViewProps) {
  const [snap, setSnap] = useState<KnowledgeSnapshot | null>(null);
  const [remainingSec, setRemainingSec] = useState<number | null>(null);
  const [hubDockSlot, setHubDockSlot] = useState<HTMLElement | null>(null);
  const [packOpen, setPackOpen] = useState(false);
  const [sfxMuted, setSfxMuted] = useState(() => knowledgeSound.isSfxMuted());
  const [voiceOn, setVoiceOn] = useState(() => knowledgeSound.isVoiceEnabled());
  const [notice, setNotice] = useState<string | null>(null);
  const socketRef = useRef<ReturnType<typeof initKnowledgeSocket> | null>(null);
  const prevPhaseRef = useRef<string | null>(null);

  useEffect(() => {
    setHubDockSlot(document.getElementById('ft-hub-dock-slot'));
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
      knowledgeSound.stopSpeech();
      knowledgeSound.setDuckListener(null);
      sock.off(KP_S2C.STATE, onState);
      sock.off(KP_S2C.ERROR, onError);
      sock.off(KP_S2C.POWER_PLAY_ANIM, onPowerAnim);
      disposeKnowledgeSocket();
      socketRef.current = null;
    };
  }, [roomCode, hostPin, onDuckAudio]);

  // Countdown tick
  useEffect(() => {
    if (!snap?.phaseEndsAt) {
      setRemainingSec(null);
      return;
    }
    const offset = snap.serverNow - Date.now();
    const update = () => {
      const left = Math.max(0, Math.ceil(((snap.phaseEndsAt || 0) - (Date.now() + offset)) / 1000));
      setRemainingSec(left);
    };
    update();
    const id = window.setInterval(update, 250);
    return () => window.clearInterval(id);
  }, [snap?.phaseEndsAt, snap?.serverNow]);

  // Announcer TTS & SFX on phase change
  useEffect(() => {
    if (!snap) return;
    if (prevPhaseRef.current === snap.phase) return;
    prevPhaseRef.current = snap.phase;
    knowledgeSound.setVoiceEnabled(voiceOn && snap.settings.voiceEnabled);

    if (snap.phase === 'door_vote') {
      knowledgeSound.play('doorSelect');
      knowledgeSound.speak(snap.announcement || 'Kapı oylaması başladı!');
    } else if (snap.phase === 'power_play_pick' || snap.phase === 'pyramid_power_play') {
      knowledgeSound.speak('Power Play zamanı! Rakibini seç ve sabotajını fırlat!');
    } else if ((snap.phase === 'question' || snap.phase === 'pyramid_question') && snap.currentQuestion) {
      knowledgeSound.speak(snap.currentQuestion.prompt);
    } else if (snap.phase === 'question_reveal' && snap.currentQuestion) {
      knowledgeSound.play('correct');
      const correctTxt = snap.currentQuestion.options[snap.currentQuestion.correctIndex ?? 0];
      knowledgeSound.speak(`Doğru cevap: ${correctTxt}. ${snap.currentQuestion.funFact || ''}`);
    } else if (snap.phase === 'pyramid_intro') {
      knowledgeSound.play('pyramidStep');
      knowledgeSound.speak('Büyük final! Bilgi Piramidi yükseliyor. Onuncu basamağa ilk ulaşan kazanır!');
    } else if (snap.phase === 'pyramid_climb') {
      knowledgeSound.play('pyramidStep');
      if (snap.announcement) knowledgeSound.speak(snap.announcement);
    } else if (snap.phase === 'victory') {
      knowledgeSound.play('victory');
      if (snap.announcement) knowledgeSound.speak(snap.announcement);
    }
  }, [snap, voiceOn]);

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

  const phaseLabel =
    snap.phase === 'lobby'
      ? 'Lobi'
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
      {remainingSec !== null && (
        <span className={`rounded-full px-2.5 py-0.5 font-mono text-[11px] font-black whitespace-nowrap ${remainingSec <= 4 ? 'bg-rose-500 text-white' : 'bg-amber-400/25 text-amber-200'}`}>
          ⏱ {remainingSec}s
        </span>
      )}
      <button
        type="button"
        onClick={() => {
          const next = !voiceOn;
          setVoiceOn(next);
          knowledgeSound.setVoiceEnabled(next);
          updateSettings({ voiceEnabled: next });
        }}
        className={`rounded-full px-2.5 py-0.5 text-[11px] font-extrabold whitespace-nowrap ${voiceOn ? 'bg-emerald-500/25 text-emerald-200' : 'bg-white/10 text-slate-300'}`}
      >
        🎙 {voiceOn ? 'Spiker Açık' : 'Spiker Kapalı'}
      </button>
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
      />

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
            </section>
          </div>
        )}

        {/* ==================== DOOR VOTE ==================== */}
        {snap.phase === 'door_vote' && (
          <div className="mx-auto my-auto w-full max-w-5xl space-y-6 text-center">
            <div>
              {snap.branchedFromLabel && (
                <span className="inline-block rounded-full bg-amber-400/20 px-3.5 py-1 text-xs font-black text-amber-200">
                  🔗 "{snap.branchedFromLabel}" konusundan dallanan kapılar!
                </span>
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
                      {d.branchedFrom && (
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

        {/* ==================== QUESTION / PYRAMID QUESTION / REVEAL ==================== */}
        {(snap.phase === 'question' ||
          snap.phase === 'question_reveal' ||
          snap.phase === 'pyramid_question' ||
          snap.phase === 'pyramid_climb') &&
          snap.currentQuestion && (
            <div className="mx-auto flex w-full max-w-5xl flex-1 flex-col justify-between gap-4">
              {/* Top announcement / pile-on */}
              {snap.announcement && (
                <div className={`mx-auto rounded-full border px-5 py-1.5 text-sm font-black shadow-xl ${snap.pileOnTargetId ? 'border-rose-400 bg-rose-950/90 text-rose-100' : 'border-amber-300/45 bg-slate-950/80 text-amber-200'}`}>
                  {snap.announcement}
                </div>
              )}

              {/* Question Card */}
              <div className={`kp-glass kp-gold-rim rounded-3xl p-6 text-center ${snap.phase.startsWith('pyramid') ? 'mt-auto bg-slate-950/78' : ''}`}>
                <div className="mb-2 text-xs font-black uppercase tracking-widest text-amber-300">
                  {snap.currentQuestion.categoryEmoji} {snap.currentQuestion.categoryLabel}
                </div>
                <h2 className="text-2xl font-black leading-snug text-white sm:text-4xl">
                  {snap.currentQuestion.prompt}
                </h2>

                <div className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-2">
                  {snap.currentQuestion.options.map((opt, idx) => {
                    const isReveal = snap.phase === 'question_reveal' || snap.phase === 'pyramid_climb';
                    const isCorrect = isReveal && snap.currentQuestion?.correctIndex === idx;
                    const voters = isReveal
                      ? snap.players.filter((p) => p.revealedAnswerIndex === idx)
                      : [];
                    return (
                      <div
                        key={idx}
                        className={`relative flex items-center justify-between rounded-2xl px-5 py-4 text-left shadow-xl transition ${OPT_CLASSES[idx]} ${
                          isReveal ? (isCorrect ? 'ring-4 ring-yellow-300 scale-[1.02]' : 'opacity-40 grayscale-[50%]') : ''
                        }`}
                      >
                        <div className="flex items-center gap-3">
                          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-black/30 text-lg font-black text-white">
                            {OPT_LETTERS[idx]}
                          </span>
                          <span className="text-lg font-black text-white sm:text-xl">{opt}</span>
                        </div>
                        {isReveal && (
                          <div className="flex -space-x-2">
                            {voters.slice(0, 5).map((v) => (
                              <PlayerPortrait key={v.playerId} avatar={v.avatar} selfieDataUrl={v.selfieDataUrl} selfieProp={v.selfieProp} size={30} />
                            ))}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>

                {(snap.phase === 'question_reveal' || snap.phase === 'pyramid_climb') && snap.currentQuestion.funFact && (
                  <div className="mt-4 rounded-2xl border border-emerald-400/35 bg-emerald-950/55 px-4 py-2.5 text-sm font-bold text-emerald-100">
                    💡 {snap.currentQuestion.funFact}
                  </div>
                )}
              </div>

              {/* Live Player Status Strip */}
              <div className="flex flex-wrap justify-center gap-2.5">
                {snap.players.map((p) => {
                  const activeSab = p.incomingPowerPlays[0];
                  const sabMeta = activeSab && !p.sabotageCleared ? POWER_PLAY_META[activeSab.type] : null;
                  return (
                    <div
                      key={p.playerId}
                      className={`kp-glass flex items-center gap-2.5 rounded-2xl px-3 py-2 ${
                        p.playerId === snap.fastestPlayerId ? 'ring-2 ring-amber-300' : ''
                      }`}
                    >
                      <PlayerPortrait avatar={p.avatar} selfieDataUrl={p.selfieDataUrl} selfieProp={p.selfieProp} size={38} />
                      <div className="text-left leading-tight">
                        <div className="text-xs font-black text-white">{p.name}</div>
                        <div className="text-[11px] font-bold text-amber-300">
                          {snap.phase.startsWith('pyramid')
                            ? `Adım ${p.pyramidStep}/${PYRAMID_APEX_STEP}${p.lastStepDelta > 0 && snap.phase === 'pyramid_climb' ? ` (+${p.lastStepDelta})` : ''}`
                            : `${p.score} p${p.lastScoreDelta > 0 && snap.phase === 'question_reveal' ? ` (+${p.lastScoreDelta})` : ''}`}
                        </div>
                        <div className="text-[10px] font-bold text-sky-200">
                          {p.hasAnswered
                            ? `✅ ${((p.currentAnswerMs || 0) / 1000).toFixed(1)}s`
                            : sabMeta
                              ? `${sabMeta.emoji} ${sabMeta.name}...`
                              : '🤔 Düşünüyor'}
                        </div>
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
        {snap.phase === 'victory' && (
          <div className="mx-auto my-auto w-full max-w-4xl space-y-5 text-center">
            <div className="kp-glass kp-gold-rim kp-animate-pop rounded-3xl p-7">
              <div className="text-6xl">👑</div>
              <h2 className="mt-2 text-4xl font-black text-amber-300">
                {snap.players.find((p) => p.playerId === snap.winnerPlayerId)?.name || 'Şampiyon'} Kazandı!
              </h2>

              <div className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-2">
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

              <div className="mt-6 flex flex-wrap justify-center gap-3">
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
        )}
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
