import { useCallback, useEffect, useRef, useState } from 'react';
import {
  BellRing,
  CheckCircle2,
  Eye,
  Lightbulb,
  Lock,
  Mic,
  Pause,
  Play,
  RotateCcw,
  SkipForward,
  Timer,
  Trophy,
  XCircle,
} from 'lucide-react';
import type {
  BuzzerMediaCommand,
  BuzzerModeratorBriefPayload,
  Player,
  RoomPublicState,
} from '../../shared/types';
import { REACTION_EMOJIS } from '../lib/avatars';
import { getSocket } from '../lib/socket';
import {
  vibrateBuzzerUnlock,
  vibrateBuzzerWin,
  vibrateBuzzerWrong,
} from '../lib/phoneEffects';
import { playBuzzerSfx, soundEngine } from '../lib/soundEngine';

interface BuzzerPhoneViewProps {
  roomState: RoomPublicState;
  me: Player | null;
  playerId: string;
  soundEnabled: boolean;
  isIos: boolean;
  canVibrate: boolean;
  onSendReaction: (emoji: string) => void;
  onLeaveRoom: () => void;
}

const TYPE_LABEL: Record<string, string> = {
  music: '🎵 Müzik Tahmini',
  quote: '🎬 Film Repliği',
  scene: '✨ İkonik Sahne / Tema',
};

export function BuzzerPhoneView({
  roomState,
  me,
  playerId,
  soundEnabled,
  isIos,
  canVibrate,
  onSendReaction,
  onLeaveRoom,
}: BuzzerPhoneViewProps) {
  const buzzer = roomState.buzzer;
  const isModerator = roomState.buzzerSettings.moderatorPlayerId === playerId;
  const [pendingLockKey, setPendingLockKey] = useState<string | null>(null);
  const [answerRemainSec, setAnswerRemainSec] = useState<number | null>(null);
  const [reopenRemainSec, setReopenRemainSec] = useState<number | null>(null);
  const [modBrief, setModBrief] = useState<BuzzerModeratorBriefPayload | null>(null);
  const prevLockKeyRef = useRef('');
  const soundEnabledRef = useRef(soundEnabled);

  useEffect(() => {
    soundEnabledRef.current = soundEnabled;
  }, [soundEnabled]);

  // Moderatör için gizli doğru cevap bilgisini dinle
  useEffect(() => {
    const socket = getSocket();
    const onBrief = (payload: BuzzerModeratorBriefPayload) => {
      setModBrief(payload);
    };
    socket.on('buzzer_moderator_brief', onBrief);
    return () => {
      socket.off('buzzer_moderator_brief', onBrief);
    };
  }, []);

  // Yeni soru / kilit açılışında telefon titreşim + ses bildirimi
  useEffect(() => {
    if (!buzzer || roomState.phase !== 'playing' || isModerator) return;
    const key = `${buzzer.questionId}:${buzzer.lockVersion}:${buzzer.roundPhase}`;
    if (key === prevLockKeyRef.current) return;
    prevLockKeyRef.current = key;

    if (buzzer.roundPhase === 'listening') {
      vibrateBuzzerUnlock();
      if (soundEnabledRef.current) playBuzzerSfx('unlock');
    } else if (buzzer.roundPhase === 'buzzed' && buzzer.buzzedPlayerId === playerId) {
      vibrateBuzzerWin();
      if (soundEnabledRef.current) playBuzzerSfx('press');
    }
  }, [buzzer?.questionId, buzzer?.lockVersion, buzzer?.roundPhase, buzzer?.buzzedPlayerId, playerId, roomState.phase, isModerator]);

  // Değerlendirme sonucu geri bildirimi
  useEffect(() => {
    const socket = getSocket();
    const onJudged = (res: { playerId: string; correct: boolean }) => {
      if (res.playerId === playerId) {
        if (res.correct) {
          vibrateBuzzerWin();
          if (soundEnabledRef.current) playBuzzerSfx('correct');
        } else {
          vibrateBuzzerWrong();
          if (soundEnabledRef.current) playBuzzerSfx('wrong');
        }
      }
    };
    socket.on('buzzer_judged', onJudged);
    return () => {
      socket.off('buzzer_judged', onJudged);
    };
  }, [playerId]);

  useEffect(() => {
    const deadline = buzzer?.answerDeadlineMs;
    if (buzzer?.roundPhase !== 'buzzed' || !deadline) {
      setAnswerRemainSec(null);
      return;
    }
    const update = () => {
      setAnswerRemainSec(Math.max(0, (deadline - Date.now()) / 1000));
    };
    update();
    const id = window.setInterval(update, 100);
    return () => window.clearInterval(id);
  }, [buzzer?.roundPhase, buzzer?.answerDeadlineMs]);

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

  const currentLockKey = buzzer ? `${buzzer.questionId}:${buzzer.lockVersion}` : '';

  const handleBuzz = useCallback(() => {
    if (!buzzer || buzzer.roundPhase !== 'listening') return;
    if (buzzer.lockedOutPlayerIds.includes(playerId)) return;
    if (pendingLockKey === currentLockKey) return;

    soundEngine.unlock();
    setPendingLockKey(currentLockKey);

    getSocket().emit(
      'buzzer_press',
      {
        roomCode: roomState.roomCode,
        playerId,
        questionId: buzzer.questionId,
        lockVersion: buzzer.lockVersion,
      },
      (res) => {
        if (!res?.ok || res.data?.won === false) {
          setPendingLockKey(null);
        }
      },
    );
  }, [buzzer, currentLockKey, pendingLockKey, playerId, roomState.roomCode]);

  if (!buzzer) return null;

  const sendMediaCommand = (command: BuzzerMediaCommand) => {
    getSocket().emit('buzzer_media_command', {
      roomCode: roomState.roomCode,
      command,
    });
  };

  // ==================== MODERATÖR TELEFON KUMANDASI ====================
  if (isModerator) {
    if (roomState.phase === 'finished' && buzzer.summary) {
      const winner = buzzer.summary.podium[0];
      return (
        <main className="phone-center">
          <div className="phone-status-card">
            <Trophy size={44} className="trophy-gold" />
            <span className="lobby-mode-pill">🎙️ MODERATÖR</span>
            <h2>Oyun Bitti!</h2>
            <p>
              {winner
                ? `Şampiyon: ${winner.avatar} ${winner.name} (${winner.buzzerStats.score} puan)`
                : 'Final tablosu TV ekranında!'}
            </p>
            <div className="mod-finish-actions">
              <button
                type="button"
                className="primary-cta"
                onClick={() =>
                  getSocket().emit('play_again', { roomCode: roomState.roomCode })
                }
              >
                <Play size={18} fill="currentColor" /> Tekrar Oyna
              </button>
              <button
                type="button"
                className="secondary-cta"
                onClick={() =>
                  getSocket().emit('return_to_lobby', { roomCode: roomState.roomCode })
                }
              >
                <RotateCcw size={18} /> Lobiye Dön
              </button>
            </div>
          </div>
        </main>
      );
    }

    const question = buzzer.question;
    const activeBrief =
      modBrief && modBrief.questionId === buzzer.questionId ? modBrief : null;
    const secretTitle = activeBrief?.title ?? question?.title ?? 'Yükleniyor...';
    const secretYear = activeBrief?.year ?? question?.year ?? null;
    const secretHint = activeBrief?.hint ?? question?.hint ?? null;
    const buzzedPlayer =
      roomState.players.find((p) => p.id === buzzer.buzzedPlayerId) ?? null;
    const contestants = [...roomState.players]
      .filter((p) => p.id !== playerId)
      .sort((a, b) => b.buzzerStats.score - a.buzzerStats.score);

    return (
      <main className="phone-mod-layout">
        <div className="phone-buzzer-meta">
          <span className="buzzer-phone-chip mod-role-chip">🎙️ MODERATÖR</span>
          <span className="buzzer-phone-chip">
            Soru {buzzer.roundNumber}/{buzzer.totalRounds}
          </span>
        </div>

        {/* Sadece Moderatörün Gördüğü Doğru Cevap Kartı */}
        <div className="mod-secret-card">
          <small>🔒 DOĞRU CEVAP (Sadece Sen Görürsün)</small>
          <h2>{secretTitle}</h2>
          <div className="mod-secret-meta">
            {question && <span>{TYPE_LABEL[question.type]}</span>}
            {secretYear && <span>• {secretYear}</span>}
          </div>
          {secretHint && (
            <p className="mod-secret-hint">
              <Lightbulb size={13} /> {secretHint}
            </p>
          )}
        </div>

        {/* Canlı Tur Durumu */}
        <div
          className={`mod-status-card ${
            buzzer.roundPhase === 'buzzed'
              ? 'is-buzzed'
              : reopenRemainSec !== null
                ? 'is-reopen'
                : ''
          }`}
        >
          {buzzer.roundPhase === 'buzzed' && buzzedPlayer ? (
            <>
              <div className="mod-buzzed-who">
                <span className="mod-buzzed-avatar">{buzzedPlayer.avatar}</span>
                <div>
                  <small>BUZZER’A İLK BASAN</small>
                  <strong>{buzzedPlayer.name}</strong>
                </div>
              </div>
              {answerRemainSec !== null && (
                <span className={`mod-timer-pill ${answerRemainSec <= 3 ? 'is-urgent' : ''}`}>
                  <Timer size={14} />{' '}
                  {answerRemainSec <= 0 ? 'Süre Doldu!' : `${answerRemainSec.toFixed(1)} sn`}
                </span>
              )}
            </>
          ) : buzzer.roundPhase === 'listening' ? (
            <div className="mod-listening-line">
              <span>
                {reopenRemainSec !== null
                  ? '🔥 Yanlış sonrası diğer oyunculara söz hakkı açıldı!'
                  : '🎧 Buzzer açık — oyuncular dinliyor...'}
              </span>
              {reopenRemainSec !== null && (
                <strong className="mod-timer-pill">
                  <Timer size={14} /> {reopenRemainSec.toFixed(1)} sn
                </strong>
              )}
            </div>
          ) : (
            <div className="mod-listening-line">
              <span>✅ Cevap TV’de açıldı — sonraki soruya geçebilirsin.</span>
            </div>
          )}
        </div>

        {/* TV Ses & Medya Kumandası */}
        <div className="mod-media-grid">
          <button
            type="button"
            className="mod-ctrl-btn"
            onClick={() => sendMediaCommand('toggle_play')}
          >
            {buzzer.mediaPlaying ? <Pause size={18} /> : <Play size={18} />}
            <span>{buzzer.mediaPlaying ? 'Duraklat' : 'Çal'}</span>
          </button>
          <button
            type="button"
            className="mod-ctrl-btn"
            onClick={() => sendMediaCommand('replay_intro')}
          >
            <RotateCcw size={17} />
            <span>Tekrar Çal</span>
          </button>
          <button
            type="button"
            className="mod-ctrl-btn"
            onClick={() => sendMediaCommand('play_full')}
          >
            <Play size={17} fill="currentColor" />
            <span>Baştan Çal</span>
          </button>
        </div>

        {/* Doğru / Yanlış Değerlendirme */}
        <div className="mod-judge-grid">
          <button
            type="button"
            className="mod-judge-btn is-correct"
            disabled={buzzer.roundPhase !== 'buzzed'}
            onClick={() =>
              getSocket().emit('buzzer_judge', {
                roomCode: roomState.roomCode,
                correct: true,
              })
            }
          >
            <CheckCircle2 size={24} />
            <strong>DOĞRU</strong>
            <small>+Puan &amp; Cevabı Aç</small>
          </button>

          <button
            type="button"
            className="mod-judge-btn is-wrong"
            disabled={buzzer.roundPhase !== 'buzzed'}
            onClick={() =>
              getSocket().emit('buzzer_judge', {
                roomCode: roomState.roomCode,
                correct: false,
              })
            }
          >
            <XCircle size={24} />
            <strong>YANLIŞ</strong>
            <small>Yeni Süreyle Söz Hakkı Ver</small>
          </button>
        </div>

        {/* İpucu / Pas / Sonraki Soru */}
        <div className="mod-flow-grid">
          <button
            type="button"
            className="mod-ctrl-btn is-hint"
            disabled={Boolean(question?.hintRevealed) || buzzer.roundPhase === 'revealed'}
            onClick={() =>
              getSocket().emit('buzzer_reveal_hint', { roomCode: roomState.roomCode })
            }
          >
            <Lightbulb size={18} />
            <span>{question?.hintRevealed ? 'İpucu Açık' : 'İpucu Aç'}</span>
          </button>

          {buzzer.roundPhase !== 'revealed' ? (
            <button
              type="button"
              className="mod-ctrl-btn is-reveal"
              onClick={() =>
                getSocket().emit('buzzer_skip_reveal', { roomCode: roomState.roomCode })
              }
            >
              <Eye size={18} />
              <span>Pas / Cevabı Aç</span>
            </button>
          ) : (
            <button
              type="button"
              className="mod-ctrl-btn is-next"
              onClick={() =>
                getSocket().emit('buzzer_next_question', { roomCode: roomState.roomCode })
              }
            >
              <SkipForward size={18} />
              <span>
                {buzzer.roundNumber >= buzzer.totalRounds ? 'Podyumu Gör' : 'Sonraki Soru'}
              </span>
            </button>
          )}
        </div>

        {/* Yarışmacı Skor Özeti */}
        {contestants.length > 0 && (
          <div className="mod-mini-scores">
            {contestants.map((p) => {
              const locked = buzzer.lockedOutPlayerIds.includes(p.id);
              return (
                <div
                  key={p.id}
                  className={`mod-mini-score-pill ${locked ? 'is-locked' : ''}`}
                >
                  <span>
                    {p.avatar} {p.name}
                  </span>
                  <strong>{p.buzzerStats.score}p</strong>
                </div>
              );
            })}
          </div>
        )}
      </main>
    );
  }

  // FİNAL (YARIŞMACI)
  if (roomState.phase === 'finished' && buzzer.summary) {
    const myRank =
      buzzer.summary.rankings.findIndex((p) => p.id === playerId) + 1;
    const stats = me?.buzzerStats;
    const attempts = (stats?.correctCount ?? 0) + (stats?.wrongCount ?? 0);
    const acc = attempts > 0 ? Math.round(((stats?.correctCount ?? 0) / attempts) * 100) : 0;

    return (
      <main className="phone-center">
        <div className="phone-status-card">
          <Trophy size={44} className="trophy-gold" />
          <h2>{myRank === 1 ? '1. OLDUN! ŞAMPİYON!' : `${myRank}. Sırada Bitirdin!`}</h2>
          <div className="my-stats-grid">
            <div>
              <strong>{stats?.score ?? 0}</strong>
              <span>Puan</span>
            </div>
            <div>
              <strong>%{acc}</strong>
              <span>İsabet</span>
            </div>
            <div>
              <strong>
                {stats?.fastestBuzzMs !== null && stats?.fastestBuzzMs !== undefined
                  ? `${(stats.fastestBuzzMs / 1000).toFixed(2)}s`
                  : '-'}
              </strong>
              <span>En Hızlı</span>
            </div>
          </div>
          <p className="wait-hint">Yeni oyun için TV ekranına bak!</p>
          <button type="button" className="phone-link-btn" onClick={onLeaveRoom}>
            Odadan Çık
          </button>
        </div>
      </main>
    );
  }

  const question = buzzer.question;
  const isLockedOut = buzzer.lockedOutPlayerIds.includes(playerId);
  const iWonBuzz = buzzer.roundPhase === 'buzzed' && buzzer.buzzedPlayerId === playerId;
  const otherBuzzed =
    buzzer.roundPhase === 'buzzed' && buzzer.buzzedPlayerId !== playerId
      ? roomState.players.find((p) => p.id === buzzer.buzzedPlayerId) ?? null
      : null;

  // AKTİF DİNLEME — DEV BUZZER BUTONU
  if (buzzer.roundPhase === 'listening' && !isLockedOut) {
    const busy = pendingLockKey === currentLockKey;
    return (
      <main className="phone-buzzer-layout">
        <div className="phone-buzzer-meta">
          <span className="buzzer-phone-chip">
            Soru {buzzer.roundNumber}/{buzzer.totalRounds}
          </span>
          <span className="buzzer-phone-chip score-chip">
            {me?.buzzerStats.score ?? 0} puan
          </span>
        </div>

        <div className="phone-category-reminder">
          <small>SORU TİPİ</small>
          <h2>{question ? TYPE_LABEL[question.type] : 'Müzik & Film'}</h2>
          {reopenRemainSec !== null && (
            <p className="phone-reopen-banner">
              <Timer size={15} /> SÖZ HAKKI AÇILDI! {reopenRemainSec.toFixed(1)} sn
            </p>
          )}
          {question?.hintRevealed && question.hint && (
            <p className="phone-hint-line">
              <Lightbulb size={14} /> {question.hint}
            </p>
          )}
        </div>

        {isIos && !canVibrate ? (
          <label
            className={`mega-buzzer-btn ${busy ? 'is-disabled' : ''}`}
            role="button"
            aria-disabled={busy}
            onPointerDown={() => {
              soundEngine.unlock();
            }}
          >
            <input
              type="checkbox"
              tabIndex={-1}
              className="ios-haptic-switch"
              disabled={busy}
              ref={(el) => {
                if (el) el.setAttribute('switch', '');
              }}
              onChange={handleBuzz}
            />
            <BellRing size={54} />
            <strong>{busy ? 'GÖNDERİLİYOR...' : 'BUZZER!'}</strong>
            <span>Bildiysen anında bas!</span>
          </label>
        ) : (
          <button
            type="button"
            className="mega-buzzer-btn"
            disabled={busy}
            onPointerDown={() => {
              soundEngine.unlock();
              handleBuzz();
            }}
          >
            <BellRing size={54} />
            <strong>{busy ? 'GÖNDERİLİYOR...' : 'BUZZER!'}</strong>
            <span>Bildiysen anında bas!</span>
          </button>
        )}
      </main>
    );
  }

  // SÖZ SENDE!
  if (iWonBuzz) {
    return (
      <main className="phone-center">
        <div className="phone-buzzer-win-card">
          <Mic size={58} />
          <h2>SÖZ SENDE!</h2>
          <p>Cevabını sesli söyle! TV moderatörü puanını verecek.</p>
          <div className="win-meta-row">
            <span>
              Tepki:{' '}
              {buzzer.buzzReactionMs !== null
                ? `${(buzzer.buzzReactionMs / 1000).toFixed(2)} sn`
                : '-'}
            </span>
            {answerRemainSec !== null && (
              <strong>
                {answerRemainSec <= 0 ? 'Süre Doldu!' : `${answerRemainSec.toFixed(1)} sn`}
              </strong>
            )}
          </div>
        </div>
      </main>
    );
  }

  // KİLİTLİ / BAŞKASI BASTI / CEVAP AÇILDI
  return (
    <main className="phone-center">
      <div className="phone-status-card">
        {buzzer.roundPhase === 'listening' && isLockedOut && (
          <>
            <Lock size={44} className="trophy-gold" />
            <h2>Bu Sorudan Kilitlendin</h2>
            <p>Yanlış cevap verdiğin için sonraki soruya kadar beklemen gerekiyor.</p>
          </>
        )}

        {buzzer.roundPhase === 'buzzed' && otherBuzzed && (
          <>
            <span className="status-emoji-big">{otherBuzzed.avatar}</span>
            <h2>{otherBuzzed.name} Cevaplıyor...</h2>
            <p>Yanlış bilirse buzzer kilidi tekrar açılacak, tetikte kal!</p>
          </>
        )}

        {buzzer.roundPhase === 'revealed' && question && (
          <>
            <span className="status-emoji-big">{question.posterEmoji}</span>
            <h2>{question.title}</h2>
            {question.year && <small className="wait-hint">{question.year}</small>}
            {buzzer.lastJudge && (
              <div
                className={`phone-judge-pill ${buzzer.lastJudge.correct ? 'is-ok' : 'is-bad'}`}
              >
                {buzzer.lastJudge.correct ? (
                  <CheckCircle2 size={16} />
                ) : (
                  <XCircle size={16} />
                )}
                <span>
                  {buzzer.lastJudge.playerName}:{' '}
                  {buzzer.lastJudge.pointsDelta >= 0 ? '+' : ''}
                  {buzzer.lastJudge.pointsDelta} puan
                </span>
              </div>
            )}
          </>
        )}

        <div className="phone-buzzer-meta compact">
          <span className="buzzer-phone-chip score-chip">
            Skorun: {me?.buzzerStats.score ?? 0} puan
          </span>
        </div>

        <div className="reaction-bar">
          {REACTION_EMOJIS.map((emoji) => (
            <button
              key={emoji}
              type="button"
              className="reaction-btn"
              onClick={() => onSendReaction(emoji)}
            >
              {emoji}
            </button>
          ))}
        </div>
      </div>
    </main>
  );
}
