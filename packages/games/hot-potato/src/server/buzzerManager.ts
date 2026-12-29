import crypto from 'crypto';
import rawCatalog from '../shared/buzzerCatalog.json';
import type {
  BuzzerCatalogItem,
  BuzzerJudgeResult,
  BuzzerPack,
  BuzzerPublicState,
  BuzzerQuestionPublic,
  BuzzerRoundPhase,
  BuzzerSettings,
  BuzzerSummary,
  Player,
  PlayerBuzzerStats,
  StatAward,
} from '../shared/types';

export const BUZZER_CATALOG = rawCatalog as BuzzerCatalogItem[];

export const DEFAULT_BUZZER_SETTINGS: BuzzerSettings = {
  pack: 'mixed',
  totalRounds: 8,
  wrongRule: 'lockout_penalty',
  speedBonus: true,
  answerTimeSec: 10,
  audioOutput: 'tv',
  moderatorPlayerId: null,
};

const TIE_BREAK_WINDOW_MS = 35;
const SPAM_COOLDOWN_MS = 350;
const BASE_CORRECT_POINTS = 10;
const SPEED_BONUS_POINTS = 5;
const SPEED_BONUS_THRESHOLD_MS = 5000;
const WRONG_PENALTY_POINTS = 5;

export function emptyBuzzerStats(): PlayerBuzzerStats {
  return {
    score: 0,
    buzzCount: 0,
    correctCount: 0,
    wrongCount: 0,
    fastestBuzzMs: null,
  };
}

interface BuzzCandidate {
  playerId: string;
  serverTimestampMs: number;
  receivedAtNs: bigint;
  ack?: (res: { ok: boolean; error?: string; data?: { won?: boolean } }) => void;
}

export interface BuzzerRuntime {
  roundNumber: number;
  questionId: string;
  lockVersion: number;
  roundPhase: BuzzerRoundPhase;
  currentItem: BuzzerCatalogItem | null;
  usedQuestionIds: Set<string>;
  questionStartedAtMs: number;
  hintRevealed: boolean;
  answerRevealed: boolean;
  buzzedPlayerId: string | null;
  buzzedAtMs: number | null;
  buzzReactionMs: number | null;
  answerDeadlineMs: number | null;
  reopenDeadlineMs: number | null;
  lockedOutPlayerIds: Set<string>;
  lastJudge: BuzzerJudgeResult | null;
  mediaPlaying: boolean;
  mediaProgress: number;
  mediaFallbackActive: boolean;
  summary: BuzzerSummary | null;
  lastBuzzAttemptMap: Map<string, number>;
  pendingCandidates: BuzzCandidate[];
  tieBreakTimer: NodeJS.Timeout | null;
  penaltyUnlockTimer: NodeJS.Timeout | null;
  reopenTimer: NodeJS.Timeout | null;
}

export function createBuzzerRuntime(): BuzzerRuntime {
  return {
    roundNumber: 0,
    questionId: '',
    lockVersion: 1,
    roundPhase: 'listening',
    currentItem: null,
    usedQuestionIds: new Set(),
    questionStartedAtMs: 0,
    hintRevealed: false,
    answerRevealed: false,
    buzzedPlayerId: null,
    buzzedAtMs: null,
    buzzReactionMs: null,
    answerDeadlineMs: null,
    reopenDeadlineMs: null,
    lockedOutPlayerIds: new Set(),
    lastJudge: null,
    mediaPlaying: false,
    mediaProgress: 0,
    mediaFallbackActive: false,
    summary: null,
    lastBuzzAttemptMap: new Map(),
    pendingCandidates: [],
    tieBreakTimer: null,
    penaltyUnlockTimer: null,
    reopenTimer: null,
  };
}

export function clearBuzzerTimers(rt: BuzzerRuntime | null): void {
  if (!rt) return;
  if (rt.tieBreakTimer) {
    clearTimeout(rt.tieBreakTimer);
    rt.tieBreakTimer = null;
  }
  if (rt.penaltyUnlockTimer) {
    clearTimeout(rt.penaltyUnlockTimer);
    rt.penaltyUnlockTimer = null;
  }
  if (rt.reopenTimer) {
    clearTimeout(rt.reopenTimer);
    rt.reopenTimer = null;
  }
  for (const cand of rt.pendingCandidates) {
    cand.ack?.({ ok: false, error: 'Tur iptal edildi.' });
  }
  rt.pendingCandidates = [];
}

const CATEGORY_PACKS = new Set([
  'tr_pop',
  'yesilcam_tr_film',
  'tr_diziler',
  'magazin_tv',
]);

function filterCatalogByPack(
  pack: BuzzerPack,
  customQuestions: BuzzerCatalogItem[] = [],
): BuzzerCatalogItem[] {
  if (pack === 'custom') {
    return customQuestions.length > 0 ? [...customQuestions] : [...BUZZER_CATALOG];
  }
  const combined = [...customQuestions, ...BUZZER_CATALOG];
  if (CATEGORY_PACKS.has(pack)) {
    return combined.filter((item) => item.category === pack || item.isCustom);
  }
  if (pack === 'music') {
    return combined.filter((item) => item.type === 'music');
  }
  if (pack === 'film') {
    return combined.filter((item) => item.type === 'quote' || item.type === 'scene');
  }
  return combined;
}

export function pickNextBuzzerItem(
  rt: BuzzerRuntime,
  pack: BuzzerPack,
  customQuestions: BuzzerCatalogItem[] = [],
): BuzzerCatalogItem {
  const pool = filterCatalogByPack(pack, customQuestions);
  const customIds = new Set(customQuestions.map((q) => q.id));
  let available = pool.filter((item) => !rt.usedQuestionIds.has(item.id));
  if (available.length === 0) {
    rt.usedQuestionIds.clear();
    available = [...pool];
  }

  // Moderatörün eklediği özel YouTube soruları öncelikli gelsin
  const customAvailable = available.filter((item) => customIds.has(item.id));
  const target = customAvailable.length > 0 ? customAvailable : available;
  const chosen = target[Math.floor(Math.random() * target.length)];
  rt.usedQuestionIds.add(chosen.id);
  return chosen;
}

export function toPublicQuestion(rt: BuzzerRuntime): BuzzerQuestionPublic | null {
  const item = rt.currentItem;
  if (!item) return null;
  return {
    id: item.id,
    type: item.type,
    category: item.category,
    tags: item.tags,
    audioUrl: item.audioUrl,
    musicQuery: item.musicQuery,
    ttsText: item.ttsText,
    introText: item.introText,
    youtubeId: item.youtubeId,
    backupYoutubeIds: item.backupYoutubeIds,
    youtubeStartSec: item.youtubeStartSec,
    youtubeIntroSec: item.youtubeIntroSec,
    youtubeEndSec: item.youtubeEndSec,
    isCustom: item.isCustom,
    melody: item.melody,
    posterEmoji: item.posterEmoji,
    hintRevealed: rt.hintRevealed,
    hint: rt.hintRevealed || rt.answerRevealed ? item.hint : null,
    answerRevealed: rt.answerRevealed,
    title: rt.answerRevealed ? item.title : null,
    year: rt.answerRevealed ? item.year : null,
  };
}

export function toPublicBuzzerState(
  rt: BuzzerRuntime | null,
  settings: BuzzerSettings,
): BuzzerPublicState | null {
  if (!rt) return null;
  return {
    roundNumber: rt.roundNumber,
    totalRounds: settings.totalRounds,
    questionId: rt.questionId,
    lockVersion: rt.lockVersion,
    roundPhase: rt.roundPhase,
    question: toPublicQuestion(rt),
    buzzedPlayerId: rt.buzzedPlayerId,
    buzzedAtMs: rt.buzzedAtMs,
    buzzReactionMs: rt.buzzReactionMs,
    answerDeadlineMs: rt.answerDeadlineMs,
    reopenDeadlineMs: rt.reopenDeadlineMs,
    lockedOutPlayerIds: [...rt.lockedOutPlayerIds],
    lastJudge: rt.lastJudge,
    mediaPlaying: rt.mediaPlaying,
    mediaProgress: rt.mediaProgress,
    mediaFallbackActive: rt.mediaFallbackActive,
    summary: rt.summary,
  };
}

function deterministicTieHash(questionId: string, lockVersion: number, playerId: string): string {
  return crypto
    .createHash('sha256')
    .update(`${questionId}:${lockVersion}:${playerId}`)
    .digest('hex');
}

export function submitBuzzCandidate(
  rt: BuzzerRuntime,
  players: Player[],
  payload: { playerId: string; questionId: string; lockVersion: number },
  ack: ((res: { ok: boolean; error?: string; data?: { won?: boolean } }) => void) | undefined,
  onWinner: (winner: BuzzCandidate, player: Player, reactionMs: number) => void,
): void {
  if (rt.roundPhase !== 'listening') {
    ack?.({ ok: false, error: 'Buzzer şu an kilitli.' });
    return;
  }
  if (rt.questionId !== payload.questionId || rt.lockVersion !== payload.lockVersion) {
    ack?.({ ok: false, error: 'Eski soru/kilit paketi reddedildi.' });
    return;
  }
  const player = players.find((p) => p.id === payload.playerId);
  if (!player) {
    ack?.({ ok: false, error: 'Oyuncu bulunamadı.' });
    return;
  }
  if (rt.lockedOutPlayerIds.has(player.id)) {
    ack?.({ ok: false, error: 'Bu sorudan kilitlendin.' });
    return;
  }

  const now = Date.now();
  const lastAttempt = rt.lastBuzzAttemptMap.get(player.id) ?? 0;
  if (now - lastAttempt < SPAM_COOLDOWN_MS) {
    ack?.({ ok: false, error: 'Çok hızlı basıldı.' });
    return;
  }
  rt.lastBuzzAttemptMap.set(player.id, now);

  if (rt.pendingCandidates.some((c) => c.playerId === player.id)) {
    ack?.({ ok: false, error: 'İsteğin zaten değerlendiriliyor.' });
    return;
  }

  rt.pendingCandidates.push({
    playerId: player.id,
    serverTimestampMs: now,
    receivedAtNs: process.hrtime.bigint(),
    ack,
  });

  if (!rt.tieBreakTimer) {
    rt.tieBreakTimer = setTimeout(() => {
      rt.tieBreakTimer = null;
      const batch = rt.pendingCandidates;
      rt.pendingCandidates = [];
      if (batch.length === 0 || rt.roundPhase !== 'listening') {
        batch.forEach((c) => c.ack?.({ ok: false, error: 'Buzzer kapandı.' }));
        return;
      }

      batch.sort((a, b) => {
        if (a.serverTimestampMs !== b.serverTimestampMs) {
          return a.serverTimestampMs - b.serverTimestampMs;
        }
        if (a.receivedAtNs !== b.receivedAtNs) {
          return a.receivedAtNs < b.receivedAtNs ? -1 : 1;
        }
        const ha = deterministicTieHash(rt.questionId, rt.lockVersion, a.playerId);
        const hb = deterministicTieHash(rt.questionId, rt.lockVersion, b.playerId);
        return ha.localeCompare(hb);
      });

      const winner = batch[0];
      const winnerPlayer = players.find((p) => p.id === winner.playerId);
      if (!winnerPlayer) {
        batch.forEach((c) => c.ack?.({ ok: false, error: 'Oyuncu ayrıldı.' }));
        return;
      }

      for (let i = 1; i < batch.length; i++) {
        batch[i].ack?.({ ok: true, data: { won: false } });
      }

      const reactionMs = Math.max(0, winner.serverTimestampMs - rt.questionStartedAtMs);
      winner.ack?.({ ok: true, data: { won: true } });
      onWinner(winner, winnerPlayer, reactionMs);
    }, TIE_BREAK_WINDOW_MS);
  }
}

export function applyJudgeDecision(
  rt: BuzzerRuntime,
  players: Player[],
  settings: BuzzerSettings,
  correct: boolean,
): {
  ok: boolean;
  error?: string;
  result?: BuzzerJudgeResult;
  unlocked?: boolean;
  allLockedOut?: boolean;
} {
  if (rt.roundPhase !== 'buzzed' || !rt.buzzedPlayerId) {
    return { ok: false, error: 'Şu an değerlendirilecek aktif bir buzzer yok.' };
  }

  const player = players.find((p) => p.id === rt.buzzedPlayerId);
  if (!player) {
    return { ok: false, error: 'Oyuncu bulunamadı.' };
  }

  const reactionMs = rt.buzzReactionMs;
  if (correct) {
    const speedBonusApplied = Boolean(
      settings.speedBonus &&
        !rt.hintRevealed &&
        reactionMs !== null &&
        reactionMs <= SPEED_BONUS_THRESHOLD_MS,
    );
    const pointsDelta = BASE_CORRECT_POINTS + (speedBonusApplied ? SPEED_BONUS_POINTS : 0);

    player.buzzerStats.score += pointsDelta;
    player.buzzerStats.correctCount += 1;
    if (
      reactionMs !== null &&
      (player.buzzerStats.fastestBuzzMs === null || reactionMs < player.buzzerStats.fastestBuzzMs)
    ) {
      player.buzzerStats.fastestBuzzMs = reactionMs;
    }

    const result: BuzzerJudgeResult = {
      playerId: player.id,
      playerName: player.name,
      playerAvatar: player.avatar,
      correct: true,
      pointsDelta,
      speedBonusApplied,
      reactionMs,
    };

    rt.lastJudge = result;
    rt.roundPhase = 'revealed';
    rt.answerRevealed = true;
    rt.answerDeadlineMs = null;
    rt.mediaPlaying = false;
    return { ok: true, result };
  }

  // Yanlış cevap
  player.buzzerStats.wrongCount += 1;
  let pointsDelta = 0;
  if (settings.wrongRule === 'lockout_penalty' || settings.wrongRule === 'penalty_only') {
    pointsDelta = -WRONG_PENALTY_POINTS;
    player.buzzerStats.score += pointsDelta;
  }
  if (settings.wrongRule === 'lockout' || settings.wrongRule === 'lockout_penalty') {
    rt.lockedOutPlayerIds.add(player.id);
  }

  const result: BuzzerJudgeResult = {
    playerId: player.id,
    playerName: player.name,
    playerAvatar: player.avatar,
    correct: false,
    pointsDelta,
    speedBonusApplied: false,
    reactionMs,
  };
  rt.lastJudge = result;

  const remaining = players.filter(
    (p) => p.id !== settings.moderatorPlayerId && !rt.lockedOutPlayerIds.has(p.id),
  );
  if (remaining.length === 0) {
    rt.buzzedPlayerId = null;
    rt.buzzedAtMs = null;
    rt.answerDeadlineMs = null;
    rt.reopenDeadlineMs = null;
    rt.roundPhase = 'revealed';
    rt.answerRevealed = true;
    rt.mediaPlaying = false;
    return { ok: true, result, allLockedOut: true };
  }

  rt.buzzedPlayerId = null;
  rt.buzzedAtMs = null;
  rt.buzzReactionMs = null;
  rt.answerDeadlineMs = null;
  rt.questionStartedAtMs = Date.now();
  rt.reopenDeadlineMs = Date.now() + settings.answerTimeSec * 1000;
  rt.lockVersion += 1;
  rt.roundPhase = 'listening';
  rt.mediaPlaying = true;
  return { ok: true, result, unlocked: true };
}

function buildAward(
  players: Player[],
  pick: (p: Player) => number | null,
  mode: 'max' | 'min',
  format: (v: number) => string,
): StatAward | null {
  let bestPlayer: Player | null = null;
  let bestValue: number | null = null;

  for (const p of players) {
    const val = pick(p);
    if (val === null) continue;
    if (mode === 'max' && val <= 0) continue;
    if (bestValue === null || (mode === 'max' ? val > bestValue : val < bestValue)) {
      bestValue = val;
      bestPlayer = p;
    }
  }

  if (!bestPlayer || bestValue === null) return null;
  return {
    playerId: bestPlayer.id,
    name: bestPlayer.name,
    avatar: bestPlayer.avatar,
    valueLabel: format(bestValue),
  };
}

export function buildBuzzerSummary(players: Player[], totalQuestions: number): BuzzerSummary {
  const rankings = [...players]
    .sort((a, b) => {
      if (b.buzzerStats.score !== a.buzzerStats.score) {
        return b.buzzerStats.score - a.buzzerStats.score;
      }
      if (b.buzzerStats.correctCount !== a.buzzerStats.correctCount) {
        return b.buzzerStats.correctCount - a.buzzerStats.correctCount;
      }
      const fa = a.buzzerStats.fastestBuzzMs ?? Infinity;
      const fb = b.buzzerStats.fastestBuzzMs ?? Infinity;
      return fa - fb;
    })
    .map((p) => ({
      ...p,
      stats: { ...p.stats },
      buzzerStats: { ...p.buzzerStats },
    }));

  const accuracyAward = buildAward(
    players,
    (p) => {
      const total = p.buzzerStats.correctCount + p.buzzerStats.wrongCount;
      return total > 0 ? p.buzzerStats.correctCount / total : null;
    },
    'max',
    (ratio) => `%${Math.round(ratio * 100)} isabet`,
  );

  return {
    podium: rankings.slice(0, 3),
    fastestBuzzer: buildAward(
      players,
      (p) => p.buzzerStats.fastestBuzzMs,
      'min',
      (ms) => `${(ms / 1000).toFixed(2)} sn`,
    ),
    bestAccuracy: accuracyAward,
    mostCorrect: buildAward(
      players,
      (p) => p.buzzerStats.correctCount,
      'max',
      (v) => `${v} doğru`,
    ),
    mostBuzzes: buildAward(
      players,
      (p) => p.buzzerStats.buzzCount,
      'max',
      (v) => `${v} basış`,
    ),
    totalQuestions,
    rankings,
  };
}
