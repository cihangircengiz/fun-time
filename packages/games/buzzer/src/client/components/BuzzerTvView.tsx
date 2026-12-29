import { useEffect, useRef, useState } from 'react';
import {
  Award,
  CheckCircle2,
  Clapperboard,
  Eye,
  Film,
  Lightbulb,
  Lock,
  Music,
  Pause,
  Play,
  RotateCcw,
  SkipForward,
  Sparkles,
  Timer,
  Trophy,
  Volume2,
  XCircle,
  Zap,
} from 'lucide-react';
import type {
  BuzzerMediaCommand,
  BuzzerQuestionType,
  RoomPublicState,
} from '../../shared/types';
import { BuzzerMediaEngine, type MediaPlaybackState } from '../lib/buzzerMediaEngine';
import { getSocket } from '../lib/socket';
import { playBuzzerSfx } from '../lib/soundEngine';

interface BuzzerTvViewProps {
  roomState: RoomPublicState;
  muted: boolean;
  onReturnToLobby: () => void;
  onPlayAgain: () => void;
}

const TYPE_META: Record<BuzzerQuestionType, { label: string; icon: typeof Music }> = {
  music: { label: 'MÜZİK', icon: Music },
  quote: { label: 'FİLM REPLİĞİ', icon: Clapperboard },
  scene: { label: 'İKONİK SAHNE / TEMA', icon: Film },
};

export function BuzzerTvView({
  roomState,
  muted,
  onReturnToLobby,
  onPlayAgain,
}: BuzzerTvViewProps) {
  const buzzer = roomState.buzzer;
  const mediaEngineRef = useRef<BuzzerMediaEngine | null>(null);
  const ytContainerRef = useRef<HTMLDivElement | null>(null);
  const lastQuestionKeyRef = useRef('');
  const lastJudgeRef = useRef('');
  const mutedRef = useRef(muted);

  const [mediaState, setMediaState] = useState<MediaPlaybackState>({
    playing: false,
    progress: 0,
    fallbackActive: false,
    autoplayBlocked: false,
    mode: 'idle',
  });
  const [answerRemainSec, setAnswerRemainSec] = useState<number | null>(null);
  const [reopenRemainSec, setReopenRemainSec] = useState<number | null>(null);
  const [showDebugLog, setShowDebugLog] = useState(false);
  const [logCopied, setLogCopied] = useState(false);
  const mediaStateRef = useRef(mediaState);
  const currentQuestionRef = useRef(buzzer?.question ?? null);

  useEffect(() => {
    mediaStateRef.current = mediaState;
  }, [mediaState]);

  useEffect(() => {
    currentQuestionRef.current = buzzer?.question ?? null;
  }, [buzzer?.question]);

  useEffect(() => {
    mutedRef.current = muted;
    mediaEngineRef.current?.setMuted(muted);
  }, [muted]);

  // Media engine yaşam döngüsü (StrictMode remount uyumlu!)
  useEffect(() => {
    lastQuestionKeyRef.current = '';
    const engine = new BuzzerMediaEngine();
    mediaEngineRef.current = engine;
    if (ytContainerRef.current) {
      engine.attachYouTubeContainer(ytContainerRef.current);
    }
    return () => {
      lastQuestionKeyRef.current = '';
      engine.attachYouTubeContainer(null);
      engine.stop();
      mediaEngineRef.current = null;
    };
  }, []);

  // Cevap açıldığında container'ın DOM'da her zaman bağlı kalmasını sağla
  useEffect(() => {
    if (ytContainerRef.current && mediaEngineRef.current) {
      mediaEngineRef.current.attachYouTubeContainer(ytContainerRef.current);
    }
  }, [roomState.phase]);

  // Yeni soru başladığında giriş / kısa klibi otomatik çal
  useEffect(() => {
    const engine = mediaEngineRef.current;
    if (!engine || !buzzer || !buzzer.question) return;
    if (roomState.phase !== 'playing') {
      engine.stop();
      return;
    }

    const qKey = `${buzzer.roundNumber}:${buzzer.questionId}`;
    if (qKey !== lastQuestionKeyRef.current) {
      lastQuestionKeyRef.current = qKey;
      if (!mutedRef.current) {
        engine.loadAndPlayIntro(buzzer.question, (st) => {
          setMediaState(st);
        });
      }
    }
  }, [buzzer?.questionId, buzzer?.roundNumber, buzzer?.question, roomState.phase]);

  // Buzzer kilitlendiğinde sesi durdur, kilit açıldığında veya cevap açıldığında yönet
  useEffect(() => {
    const engine = mediaEngineRef.current;
    if (!engine || !buzzer) return;

    if (buzzer.roundPhase === 'buzzed') {
      engine.pause();
      if (!mutedRef.current) {
        playBuzzerSfx('press');
      }
    } else if (buzzer.roundPhase === 'revealed') {
      engine.pause();
    }
  }, [buzzer?.roundPhase, buzzer?.buzzedPlayerId]);

  // Socket lock/unlock/judge SFX
  useEffect(() => {
    const socket = getSocket();
    const onUnlocked = () => {
      if (!mutedRef.current) {
        playBuzzerSfx('unlock');
        mediaEngineRef.current?.resume();
      }
    };
    const onJudged = (res: { correct: boolean; playerId: string; pointsDelta: number }) => {
      const key = `${res.playerId}:${res.correct}:${res.pointsDelta}:${Date.now()}`;
      if (key === lastJudgeRef.current) return;
      lastJudgeRef.current = key;
      if (!mutedRef.current) {
        playBuzzerSfx(res.correct ? 'correct' : 'wrong');
      }
    };
    const onMediaCommand = (payload: { command: BuzzerMediaCommand }) => {
      const engine = mediaEngineRef.current;
      if (!engine) return;
      if (payload.command === 'toggle_play') {
        if (mediaStateRef.current.playing) {
          engine.pause();
        } else if (
          mediaStateRef.current.progress >= 0.96 ||
          mediaStateRef.current.mode === 'idle'
        ) {
          engine.playFull();
        } else {
          engine.resume();
        }
      } else if (payload.command === 'play_full') {
        engine.playFull();
      } else if (payload.command === 'replay_intro') {
        const q = currentQuestionRef.current;
        if (q) {
          engine.loadAndPlayIntro(q, (st) => {
            setMediaState(st);
          });
        }
      } else if (payload.command === 'pause') {
        engine.pause();
      } else if (payload.command === 'resume') {
        engine.resume();
      }
    };
    socket.on('buzzer_unlocked', onUnlocked);
    socket.on('buzzer_judged', onJudged);
    socket.on('buzzer_media_command', onMediaCommand);
    return () => {
      socket.off('buzzer_unlocked', onUnlocked);
      socket.off('buzzer_judged', onJudged);
      socket.off('buzzer_media_command', onMediaCommand);
    };
  }, []);

  // Medya oynatma durumunu telefon moderatörüyle senkronize et
  const lastSyncedPlayingRef = useRef<boolean | null>(null);
  useEffect(() => {
    if (roomState.phase !== 'playing') return;
    if (lastSyncedPlayingRef.current === mediaState.playing) return;
    lastSyncedPlayingRef.current = mediaState.playing;
    getSocket().emit('buzzer_media_sync', {
      roomCode: roomState.roomCode,
      playing: mediaState.playing,
      progress: mediaState.progress,
      fallbackActive: mediaState.fallbackActive,
    });
  }, [mediaState.playing, mediaState.progress, mediaState.fallbackActive, roomState.phase, roomState.roomCode]);

  // Yanlış sonrası diğer oyuncular için yeni söz hakkı geri sayımı
  useEffect(() => {
    const deadline = buzzer?.reopenDeadlineMs;
    if (buzzer?.roundPhase !== 'listening' || !deadline) {
      setReopenRemainSec(null);
      return;
    }
    const update = () => {
      setReopenRemainSec(Math.max(0, (deadline - Date.now()) / 1000));
    };
    update();
    const id = window.setInterval(update, 100);
    return () => window.clearInterval(id);
  }, [buzzer?.roundPhase, buzzer?.reopenDeadlineMs]);

  // Cevaplama geri sayımı
  useEffect(() => {
    const deadline = buzzer?.answerDeadlineMs;
    if (buzzer?.roundPhase !== 'buzzed' || !deadline) {
      setAnswerRemainSec(null);
      return;
    }
    const update = () => {
      const rem = Math.max(0, (deadline - Date.now()) / 1000);
      setAnswerRemainSec(rem);
    };
    update();
    const id = window.setInterval(update, 100);
    return () => window.clearInterval(id);
  }, [buzzer?.roundPhase, buzzer?.answerDeadlineMs]);

  if (!buzzer) return null;

  // FİNAL PODYUM & İSTATİSTİKLER
  if (roomState.phase === 'finished' && buzzer.summary) {
    const { podium, fastestBuzzer, bestAccuracy, mostCorrect, mostBuzzes, rankings } =
      buzzer.summary;

    return (
      <main className="buzzer-finish-layout">
        <div className="glass-card buzzer-podium-card">
          <span className="winner-kicker">
            <Trophy size={18} /> BUZZER ŞAMPİYONLARI
          </span>

          <div className="podium-stage">
            {[1, 0, 2].map((pos) => {
              const p = podium[pos];
              if (!p) return <div key={pos} className="podium-slot is-empty" />;
              const place = pos + 1;
              return (
                <div key={p.id} className={`podium-slot place-${place}`}>
                  <span className="podium-medal">
                    {place === 1 ? '🥇' : place === 2 ? '🥈' : '🥉'}
                  </span>
                  <span className="podium-avatar">{p.avatar}</span>
                  <strong className="podium-name">{p.name}</strong>
                  <span className="podium-score">{p.buzzerStats.score} puan</span>
                  <div className="podium-pillar">#{place}</div>
                </div>
              );
            })}
          </div>

          <div className="finish-actions">
            <button type="button" className="primary-cta" onClick={onPlayAgain}>
              <Play size={18} fill="currentColor" /> Aynı Oyuncularla Tekrar Oyna
            </button>
            <button type="button" className="secondary-cta" onClick={onReturnToLobby}>
              <RotateCcw size={18} /> Lobiye Dön
            </button>
          </div>
        </div>

        <div className="awards-grid">
          {fastestBuzzer && (
            <div className="award-card glass-card">
              <Timer size={20} className="award-icon" />
              <span className="award-title">En Hızlı Buzzer</span>
              <strong>
                {fastestBuzzer.avatar} {fastestBuzzer.name}
              </strong>
              <small>{fastestBuzzer.valueLabel}</small>
            </div>
          )}
          {bestAccuracy && (
            <div className="award-card glass-card">
              <Award size={20} className="award-icon" />
              <span className="award-title">En Yüksek İsabet</span>
              <strong>
                {bestAccuracy.avatar} {bestAccuracy.name}
              </strong>
              <small>{bestAccuracy.valueLabel}</small>
            </div>
          )}
          {mostCorrect && (
            <div className="award-card glass-card">
              <CheckCircle2 size={20} className="award-icon" />
              <span className="award-title">En Çok Doğru</span>
              <strong>
                {mostCorrect.avatar} {mostCorrect.name}
              </strong>
              <small>{mostCorrect.valueLabel}</small>
            </div>
          )}
          {mostBuzzes && (
            <div className="award-card glass-card">
              <Zap size={20} className="award-icon" />
              <span className="award-title">En Çok Buzzer Basan</span>
              <strong>
                {mostBuzzes.avatar} {mostBuzzes.name}
              </strong>
              <small>{mostBuzzes.valueLabel}</small>
            </div>
          )}
        </div>

        <div className="rankings-card glass-card">
          <h3>Final Skor Tablosu</h3>
          <div className="rankings-list">
            {rankings.map((p, idx) => {
              const attempts = p.buzzerStats.correctCount + p.buzzerStats.wrongCount;
              const acc = attempts > 0 ? Math.round((p.buzzerStats.correctCount / attempts) * 100) : 0;
              return (
                <div key={p.id} className="ranking-row">
                  <span className="rank-num">#{idx + 1}</span>
                  <span className="rank-avatar">{p.avatar}</span>
                  <span className="rank-name">{p.name}</span>
                  <span className="rank-stat">
                    {p.buzzerStats.correctCount}D / {p.buzzerStats.wrongCount}Y
                  </span>
                  <span className="rank-stat">%{acc} isabet</span>
                  <span className="rank-lives">{p.buzzerStats.score} p</span>
                </div>
              );
            })}
          </div>
        </div>
      </main>
    );
  }

  const question = buzzer.question;
  const typeMeta = question ? TYPE_META[question.type] : TYPE_META.music;
  const TypeIcon = typeMeta.icon;
  const buzzedPlayer =
    roomState.players.find((p) => p.id === buzzer.buzzedPlayerId) ?? null;

  const moderatorPlayer =
    roomState.players.find((p) => p.id === roomState.buzzerSettings.moderatorPlayerId) ?? null;

  const sortedPlayers = [...roomState.players]
    .filter((p) => p.id !== roomState.buzzerSettings.moderatorPlayerId)
    .sort((a, b) => b.buzzerStats.score - a.buzzerStats.score);

  const handleTogglePlay = () => {
    const engine = mediaEngineRef.current;
    if (!engine) return;
    if (mediaState.playing) {
      engine.pause();
    } else if (mediaState.progress >= 0.96 || mediaState.mode === 'idle') {
      engine.playFull();
    } else {
      engine.resume();
    }
  };

  const handlePlayFull = () => {
    mediaEngineRef.current?.playFull();
  };

  const handleRevealHint = () => {
    if (!mutedRef.current) playBuzzerSfx('hint');
    getSocket().emit('buzzer_reveal_hint', { roomCode: roomState.roomCode });
  };

  const handleJudge = (correct: boolean) => {
    getSocket().emit('buzzer_judge', { roomCode: roomState.roomCode, correct });
  };

  const handleSkipReveal = () => {
    mediaEngineRef.current?.pause();
    getSocket().emit('buzzer_skip_reveal', { roomCode: roomState.roomCode });
  };

  const handleNextQuestion = () => {
    mediaEngineRef.current?.stop();
    getSocket().emit('buzzer_next_question', { roomCode: roomState.roomCode });
  };

  const handleOpenInYouTubePremium = () => {
    if (!question?.youtubeId) return;
    mediaEngineRef.current?.pause();
    const start = Math.max(0, Math.round(question.youtubeStartSec ?? 0));
    const url = `https://www.youtube.com/watch?v=${question.youtubeId}${start > 0 ? `&t=${start}s` : ''}`;
    window.open(url, 'hot_potato_yt_premium', 'width=480,height=300');
  };

  const isTimeUp = answerRemainSec !== null && answerRemainSec <= 0;
  const isYtUnveiled =
    buzzer.roundPhase === 'revealed' &&
    Boolean(question?.youtubeId) &&
    mediaState.mode === 'youtube';
  const showVeiledYt =
    buzzer.roundPhase !== 'revealed' && mediaState.mode === 'youtube';

  return (
    <main className="buzzer-tv-layout">
      {/* Kalıcı YouTube IFrame Konteyneri: tahmin anında görünür katmanda ama opak anti-spoiler perde altında (tarayıcı duraklatmaz!) */}
      <div
        className={`yt-player-wrap ${
          isYtUnveiled ? 'is-unveiled' : showVeiledYt ? 'is-veiled-active' : 'is-veiled'
        }`}
        aria-hidden={!isYtUnveiled}
      >
        <div ref={ytContainerRef} className="yt-player-mount" />
        {!isYtUnveiled && <div className="yt-spoiler-curtain" />}
      </div>

      {/* ÜST SORU & MEDYA BARI */}
      <div className="glass-card buzzer-header-card">
        <div className="buzzer-q-meta">
          <span className={`buzzer-type-badge type-${question?.type ?? 'music'}`}>
            <TypeIcon size={16} /> {typeMeta.label}
          </span>
          <span className="hud-chip">
            Soru {buzzer.roundNumber} / {buzzer.totalRounds}
          </span>
          {mediaState.mode === 'preview' && (
            <span className="studio-badge">🎧 {mediaState.sourceLabel ?? 'Stüdyo Ses (30sn)'}</span>
          )}
          {mediaState.mode === 'youtube' && !mediaState.fallbackActive && (
            <span className="yt-badge">▶ YouTube Canlı Ses</span>
          )}
          <span className="hud-chip">
            <Volume2 size={14} /> Ses: TV / PC
          </span>
          {moderatorPlayer && (
            <span className="hud-chip mod-hud-chip">
              🎙️ Moderatör: {moderatorPlayer.avatar} {moderatorPlayer.name}
            </span>
          )}
          {mediaState.fallbackActive && (
            <span className="fallback-chip">
              {mediaState.youtubeError ? `${mediaState.youtubeError} · Fallback` : 'Alternatif Mod'}
            </span>
          )}
          <button
            type="button"
            className="hud-chip debug-log-toggle"
            onClick={() => setShowDebugLog((v) => !v)}
            title="Medya teşhis logunu aç/kapat"
          >
            Log ({mediaState.debugLogs?.length ?? 0})
          </button>
        </div>

        {(showDebugLog || mediaState.fallbackActive) &&
          mediaState.debugLogs &&
          mediaState.debugLogs.length > 0 && (
            <div className="media-debug-box">
              <div className="media-debug-head">
                <strong>Medya Teşhis Logu (mod: {mediaState.mode})</strong>
                <button
                  type="button"
                  className="media-debug-copy"
                  onClick={() => {
                    const text = (mediaState.debugLogs ?? []).join('\n');
                    navigator.clipboard?.writeText(text).then(() => {
                      setLogCopied(true);
                      window.setTimeout(() => setLogCopied(false), 1800);
                    }).catch(() => {});
                  }}
                >
                  {logCopied ? 'Kopyalandı ✓' : 'Logu Kopyala'}
                </button>
              </div>
              <pre className="media-debug-pre">{mediaState.debugLogs.join('\n')}</pre>
            </div>
          )}

        <div className="media-progress-track">
          <div
            className="media-progress-fill"
            style={{ width: `${Math.round(mediaState.progress * 100)}%` }}
          />
        </div>

        {question?.tags && question.tags.length > 0 && (
          <div className="buzzer-tags">
            {question.tags.map((tag) => (
              <span key={tag} className="tag-pill">
                #{tag}
              </span>
            ))}
          </div>
        )}
      </div>

      {/* ORTA SAHNE */}
      <div
        className={[
          'glass-card buzzer-stage-card',
          buzzer.roundPhase === 'buzzed' ? 'is-buzzed' : '',
          buzzer.roundPhase === 'revealed' ? 'is-revealed' : '',
        ]
          .filter(Boolean)
          .join(' ')}
      >
        {buzzer.roundPhase === 'listening' && (
          <div className="buzzer-listening-stage">
            <div className={`eq-bars ${mediaState.playing ? 'is-playing' : ''}`} aria-hidden="true">
              {Array.from({ length: 14 }).map((_, i) => (
                <span key={i} style={{ animationDelay: `${(i % 5) * 0.11}s` }} />
              ))}
            </div>
            <h2 className="buzzer-open-title">
              {mediaState.playing ? 'DİNLE & BUZZER’A BAS!' : 'BUZZER AÇIK — İLK BASAN KONUŞUR!'}
            </h2>

            {mediaState.autoplayBlocked && (
              <button
                type="button"
                className="autoplay-rescue-btn"
                onClick={() => mediaEngineRef.current?.resume()}
              >
                <Play size={18} fill="currentColor" /> Sesi Başlat
              </button>
            )}

            {question?.type !== 'music' && question?.introText && mediaState.fallbackActive && (
              <p className="buzzer-quote-preview">“{question.introText}”</p>
            )}

            {buzzer.lastJudge && !buzzer.lastJudge.correct && (
              <div className="judge-toast is-wrong">
                <XCircle size={18} /> {buzzer.lastJudge.playerName} yanlış bildi (
                {buzzer.lastJudge.pointsDelta} puan) — söz hakkı diğer oyunculara geçti!
                {reopenRemainSec !== null && (
                  <strong style={{ marginLeft: 8 }}>
                    ⏱ {reopenRemainSec.toFixed(1)} sn
                  </strong>
                )}
              </div>
            )}

            {question?.hintRevealed && question.hint && (
              <div className="hint-banner">
                <Lightbulb size={18} /> <span>{question.hint}</span>
              </div>
            )}
          </div>
        )}

        {buzzer.roundPhase === 'buzzed' && buzzedPlayer && (
          <div className="buzzer-spotlight-stage">
            <div className="spotlight-ring">
              <span className="spotlight-avatar">{buzzedPlayer.avatar}</span>
            </div>
            <div className="spotlight-label">
              <Zap size={18} /> BUZZER’A İLK BASAN
            </div>
            <h2 className="spotlight-name">{buzzedPlayer.name}</h2>
            <div className="spotlight-stats">
              <span className="hud-chip">
                Tepki: {buzzer.buzzReactionMs !== null ? `${(buzzer.buzzReactionMs / 1000).toFixed(2)} sn` : '-'}
              </span>
              {answerRemainSec !== null && (
                <span className={`countdown-chip ${isTimeUp ? 'is-zero' : answerRemainSec <= 3 ? 'is-urgent' : ''}`}>
                  <Timer size={15} /> {isTimeUp ? 'SÜRE DOLDU!' : `${answerRemainSec.toFixed(1)} sn`}
                </span>
              )}
            </div>
            {question?.hintRevealed && question.hint && (
              <div className="hint-banner compact">
                <Lightbulb size={16} /> <span>{question.hint}</span>
              </div>
            )}
          </div>
        )}

        {buzzer.roundPhase === 'revealed' && question && (
          <div className="buzzer-reveal-stage">
            {!isYtUnveiled &&
              (mediaState.artworkUrl ? (
                <img
                  src={mediaState.artworkUrl}
                  alt={question.title ?? 'Albüm kapağı'}
                  className="reveal-artwork"
                />
              ) : (
                <div className="reveal-poster">{question.posterEmoji}</div>
              ))}
            <div className="reveal-content">
              <span className="reveal-kicker">
                <Sparkles size={15} /> DOĞRU CEVAP
              </span>
              <h2 className="reveal-title">{question.title}</h2>
              <div className="reveal-meta">
                {question.year && <span className="hud-chip">{question.year}</span>}
                <span className="hud-chip">{typeMeta.label}</span>
                {question.youtubeId && (
                  <button
                    type="button"
                    className="watch-clip-btn"
                    onClick={() => mediaEngineRef.current?.playRevealYouTube()}
                  >
                    <Play size={14} fill="currentColor" /> YouTube Klibini İzle
                  </button>
                )}
              </div>
              {question.ttsText && (
                <p className="reveal-quote">“{question.ttsText}”</p>
              )}
              {buzzer.lastJudge?.correct && (
                <div className="judge-toast is-correct">
                  <CheckCircle2 size={18} />
                  <strong>{buzzer.lastJudge.playerName}</strong> bildi! (+
                  {buzzer.lastJudge.pointsDelta} puan
                  {buzzer.lastJudge.speedBonusApplied ? ' · ⚡ Hız Bonusu!' : ''})
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      {/* MODERATÖR KONTROLLERİ */}
      <div className="buzzer-controls-bar glass-card">
        <button type="button" className="ctrl-btn" onClick={handleTogglePlay}>
          {mediaState.playing ? <Pause size={18} /> : <Play size={18} />}
          <span>{mediaState.playing ? 'Duraklat' : 'Çal'}</span>
        </button>

        <button type="button" className="ctrl-btn" onClick={handlePlayFull}>
          <RotateCcw size={17} />
          <span>Baştan / Tam Çal</span>
        </button>

        {question?.youtubeId && (
          <button
            type="button"
            className={`ctrl-btn ${mediaState.youtubeError ? 'wrong-btn' : ''}`}
            onClick={handleOpenInYouTubePremium}
            title="YouTube Premium hesabınla reklamsız ayrı pencerede aç"
          >
            <Play size={16} />
            <span>YouTube Premium’da Aç</span>
          </button>
        )}

        <button
          type="button"
          className="ctrl-btn hint-btn"
          disabled={Boolean(question?.hintRevealed) || buzzer.roundPhase === 'revealed'}
          onClick={handleRevealHint}
        >
          <Lightbulb size={18} />
          <span>İpucu Aç</span>
        </button>

        <button
          type="button"
          className="ctrl-btn correct-btn"
          disabled={buzzer.roundPhase !== 'buzzed'}
          onClick={() => handleJudge(true)}
        >
          <CheckCircle2 size={18} />
          <span>Doğru (+Puan)</span>
        </button>

        <button
          type="button"
          className="ctrl-btn wrong-btn"
          disabled={buzzer.roundPhase !== 'buzzed'}
          onClick={() => handleJudge(false)}
        >
          <XCircle size={18} />
          <span>Yanlış / Kilidi Aç</span>
        </button>

        {buzzer.roundPhase !== 'revealed' ? (
          <button type="button" className="ctrl-btn reveal-btn" onClick={handleSkipReveal}>
            <Eye size={18} />
            <span>Cevabı Aç / Pas</span>
          </button>
        ) : (
          <button type="button" className="primary-cta next-q-btn" onClick={handleNextQuestion}>
            <SkipForward size={18} />
            <span>
              {buzzer.roundNumber >= buzzer.totalRounds ? 'Podyumu Gör' : 'Sonraki Soru'}
            </span>
          </button>
        )}
      </div>

      {/* CANLI SKOR TABLOSU */}
      <div className="buzzer-scoreboard">
        {sortedPlayers.map((p) => {
          const isBuzzed = buzzer.buzzedPlayerId === p.id && buzzer.roundPhase === 'buzzed';
          const isLocked = buzzer.lockedOutPlayerIds.includes(p.id);
          return (
            <div
              key={p.id}
              className={[
                'score-seat',
                isBuzzed ? 'is-buzzed' : '',
                isLocked ? 'is-locked' : '',
                !p.connected ? 'is-disconnected' : '',
              ]
                .filter(Boolean)
                .join(' ')}
            >
              <span className="score-avatar">{p.avatar}</span>
              <div className="score-info">
                <strong>{p.name}</strong>
                <small>
                  {p.buzzerStats.correctCount}D · {p.buzzerStats.wrongCount}Y
                </small>
              </div>
              <div className="score-points">{p.buzzerStats.score}</div>
              {isLocked && (
                <span className="lock-chip" title="Bu sorudan kilitlendi">
                  <Lock size={12} />
                </span>
              )}
            </div>
          );
        })}
      </div>
    </main>
  );
}
