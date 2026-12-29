export type GameMode = 'hot-potato' | 'buzzer';

export type Tempo = 'yavas' | 'orta' | 'kaos';

export type GamePhase = 'lobby' | 'playing' | 'exploded' | 'finished';

export type ChaosEventType = 'none' | 'reverse' | 'double_answer' | 'turbo_cook';

export type BuzzerQuestionType = 'music' | 'quote' | 'scene';

export type BuzzerCategory =
  | 'tr_pop'
  | 'yesilcam_tr_film'
  | 'tr_diziler'
  | 'magazin_tv';

export type BuzzerPack = 'mixed' | 'custom' | BuzzerCategory | 'music' | 'film';

export type BuzzerWrongRule = 'lockout' | 'lockout_penalty' | 'penalty_only';

export type BuzzerRoundPhase = 'listening' | 'buzzed' | 'revealed';

export type BuzzerMediaCommand =
  | 'toggle_play'
  | 'play_full'
  | 'replay_intro'
  | 'pause'
  | 'resume';

export interface BuzzerModeratorBriefPayload {
  questionId: string;
  title: string;
  year: number;
  hint: string;
  introText?: string;
}

export interface BuzzerMelodyNote {
  freq: number;
  dur: number;
  gap?: number;
  wave?: 'sine' | 'triangle' | 'square' | 'sawtooth';
}

export interface BuzzerCatalogItem {
  id: string;
  type: BuzzerQuestionType;
  category?: BuzzerCategory;
  title: string;
  year: number;
  hint: string;
  audioUrl?: string;
  musicQuery?: string;
  ttsText?: string;
  introText?: string;
  youtubeId?: string;
  backupYoutubeIds?: string[];
  youtubeStartSec?: number;
  youtubeIntroSec?: number;
  youtubeEndSec?: number;
  isCustom?: boolean;
  posterEmoji: string;
  tags: string[];
  melody?: BuzzerMelodyNote[];
}

export interface BuzzerQuestionPublic {
  id: string;
  type: BuzzerQuestionType;
  category?: BuzzerCategory;
  tags: string[];
  audioUrl?: string;
  musicQuery?: string;
  ttsText?: string;
  introText?: string;
  youtubeId?: string;
  backupYoutubeIds?: string[];
  youtubeStartSec?: number;
  youtubeIntroSec?: number;
  youtubeEndSec?: number;
  isCustom?: boolean;
  melody?: BuzzerMelodyNote[];
  posterEmoji: string;
  hintRevealed: boolean;
  hint: string | null;
  answerRevealed: boolean;
  title: string | null;
  year: number | null;
}

export interface BuzzerSettings {
  pack: BuzzerPack;
  totalRounds: number;
  wrongRule: BuzzerWrongRule;
  speedBonus: boolean;
  answerTimeSec: number;
  audioOutput: 'tv';
  moderatorPlayerId: string | null;
}

export interface PlayerBuzzerStats {
  score: number;
  buzzCount: number;
  correctCount: number;
  wrongCount: number;
  fastestBuzzMs: number | null;
}

export interface BuzzerJudgeResult {
  playerId: string;
  playerName: string;
  playerAvatar: string;
  correct: boolean;
  pointsDelta: number;
  speedBonusApplied: boolean;
  reactionMs: number | null;
}

export interface BuzzerSummary {
  podium: Player[];
  fastestBuzzer: StatAward | null;
  bestAccuracy: StatAward | null;
  mostCorrect: StatAward | null;
  mostBuzzes: StatAward | null;
  totalQuestions: number;
  rankings: Player[];
}

export interface BuzzerPublicState {
  roundNumber: number;
  totalRounds: number;
  questionId: string;
  lockVersion: number;
  roundPhase: BuzzerRoundPhase;
  question: BuzzerQuestionPublic | null;
  buzzedPlayerId: string | null;
  buzzedAtMs: number | null;
  buzzReactionMs: number | null;
  answerDeadlineMs: number | null;
  reopenDeadlineMs: number | null;
  lockedOutPlayerIds: string[];
  lastJudge: BuzzerJudgeResult | null;
  mediaPlaying: boolean;
  mediaProgress: number;
  mediaFallbackActive: boolean;
  summary: BuzzerSummary | null;
}

export interface CategoryItem {
  id: string;
  text: string;
}

export interface ChaosEventInfo {
  type: ChaosEventType;
  title: string;
  description: string;
}

export interface PlayerStats {
  passCount: number;
  fastestPassMs: number | null;
  totalHoldMs: number;
  chaosSurvived: number;
  explosionsTaken: number;
}

export interface Player {
  id: string;
  name: string;
  avatar: string;
  lives: number;
  maxLives: number;
  eliminated: boolean;
  connected: boolean;
  stats: PlayerStats;
  buzzerStats: PlayerBuzzerStats;
}

export interface ExplosionSummary {
  victimId: string;
  victimName: string;
  victimAvatar: string;
  remainingLives: number;
  eliminated: boolean;
  categoryText: string;
  quip: string;
  passesInRound: number;
  autoNextAtMs?: number;
}

export interface StatAward {
  playerId: string;
  name: string;
  avatar: string;
  valueLabel: string;
}

export interface GameStatsSummary {
  winner: Player | null;
  mostPasses: StatAward | null;
  fastestPass: StatAward | null;
  longestHold: StatAward | null;
  mostChaosSurvived: StatAward | null;
  totalPasses: number;
  totalRounds: number;
  rankings: Player[];
}

export interface RoomSettings {
  tempo: Tempo;
  startingLives: number;
  autoNextRound: boolean;
}

/**
 * Sunucudan istemciye yayınlanan güvenli oda durumu.
 * DİKKAT: Bomba süresi, bitiş zamanı veya kalan saniye ASLA bu nesnede bulunmaz!
 */
export interface RoomPublicState {
  roomCode: string;
  gameMode: GameMode;
  phase: GamePhase;
  tempo: Tempo;
  startingLives: number;
  autoNextRound: boolean;
  players: Player[];
  roundNumber: number;
  roundId: string;
  turnSeq: number;
  currentHolderId: string | null;
  previousHolderId: string | null;
  canUndo: boolean;
  direction: 1 | -1;
  category: CategoryItem | null;
  chaosEvent: ChaosEventInfo;
  heat: number;
  lastExplosion: ExplosionSummary | null;
  gameSummary: GameStatsSummary | null;
  usedCategoryCount: number;
  totalCategoryCount: number;
  buzzerSettings: BuzzerSettings;
  customBuzzerQuestions: BuzzerCatalogItem[];
  buzzer: BuzzerPublicState | null;
}

export interface HeatUpdatePayload {
  roomCode: string;
  roundId: string;
  turnSeq: number;
  heat: number;
}

export interface TurnPassedPayload {
  roomCode: string;
  roundId: string;
  turnSeq: number;
  fromId: string;
  toId: string;
  holdMs: number;
}

export interface PassUndonePayload {
  roomCode: string;
  roundId: string;
  turnSeq: number;
  restoredHolderId: string;
  revertedFromId: string;
}

export interface ReactionPayload {
  id: string;
  playerId: string;
  playerName: string;
  emoji: string;
  timestamp: number;
}

export interface BuzzerLockedPayload {
  playerId: string;
  playerName: string;
  playerAvatar: string;
  reactionMs: number;
  lockVersion: number;
}

export interface BuzzerUnlockedPayload {
  lockVersion: number;
  reason: string;
}

export interface BuzzerQuestionStartedPayload {
  roundNumber: number;
  questionId: string;
  type: BuzzerQuestionType;
  lockVersion: number;
}

export interface ServerInfoResponse {
  lanIp: string;
  allIps: { name: string; address: string }[];
  port: number;
  isProd: boolean;
}

export interface AckResult<T = object> {
  ok: boolean;
  error?: string;
  data?: T;
}

export interface ClientToServerEvents {
  create_room: (
    payload: { preferredCode?: string } | undefined,
    ack: (res: AckResult<{ roomCode: string; state: RoomPublicState }>) => void,
  ) => void;
  attach_host: (
    payload: { roomCode: string },
    ack: (res: AckResult<{ state: RoomPublicState }>) => void,
  ) => void;
  join_room: (
    payload: { roomCode: string; name: string; avatar: string },
    ack: (res: AckResult<{ playerId: string; roomCode: string; state: RoomPublicState }>) => void,
  ) => void;
  reconnect_player: (
    payload: { roomCode: string; playerId: string },
    ack: (res: AckResult<{ playerId: string; roomCode: string; state: RoomPublicState }>) => void,
  ) => void;
  set_game_mode: (
    payload: { roomCode: string; mode: GameMode },
    ack?: (res: AckResult) => void,
  ) => void;
  update_settings: (
    payload: { roomCode: string } & Partial<RoomSettings>,
    ack?: (res: AckResult) => void,
  ) => void;
  update_buzzer_settings: (
    payload: { roomCode: string } & Partial<BuzzerSettings>,
    ack?: (res: AckResult) => void,
  ) => void;
  kick_player: (
    payload: { roomCode: string; targetPlayerId: string },
    ack?: (res: AckResult) => void,
  ) => void;
  start_game: (
    payload: { roomCode: string },
    ack?: (res: AckResult) => void,
  ) => void;
  pass_potato: (
    payload: { roomCode: string; playerId: string; roundId: string; turnSeq: number },
    ack?: (res: AckResult<{ turnSeq: number }>) => void,
  ) => void;
  undo_pass: (
    payload: { roomCode: string },
    ack?: (res: AckResult) => void,
  ) => void;
  next_round: (
    payload: { roomCode: string },
    ack?: (res: AckResult) => void,
  ) => void;
  play_again: (
    payload: { roomCode: string },
    ack?: (res: AckResult) => void,
  ) => void;
  return_to_lobby: (
    payload: { roomCode: string },
    ack?: (res: AckResult) => void,
  ) => void;
  reset_room: (
    payload: { roomCode: string },
    ack?: (res: AckResult<{ roomCode: string; state: RoomPublicState }>) => void,
  ) => void;
  send_reaction: (
    payload: { roomCode: string; playerId: string; emoji: string },
    ack?: (res: AckResult) => void,
  ) => void;
  // Buzzer Events
  buzzer_press: (
    payload: { roomCode: string; playerId: string; questionId: string; lockVersion: number },
    ack?: (res: AckResult<{ won?: boolean }>) => void,
  ) => void;
  buzzer_reveal_hint: (
    payload: { roomCode: string },
    ack?: (res: AckResult) => void,
  ) => void;
  buzzer_judge: (
    payload: { roomCode: string; correct: boolean },
    ack?: (res: AckResult) => void,
  ) => void;
  buzzer_skip_reveal: (
    payload: { roomCode: string },
    ack?: (res: AckResult) => void,
  ) => void;
  buzzer_next_question: (
    payload: { roomCode: string },
    ack?: (res: AckResult) => void,
  ) => void;
  buzzer_media_sync: (
    payload: { roomCode: string; playing: boolean; progress: number; fallbackActive: boolean },
  ) => void;
  buzzer_media_command: (
    payload: { roomCode: string; command: BuzzerMediaCommand },
    ack?: (res: AckResult) => void,
  ) => void;
  buzzer_add_custom_question: (
    payload: {
      roomCode: string;
      type: BuzzerQuestionType;
      title: string;
      year?: number;
      hint?: string;
      youtubeId?: string;
      musicQuery?: string;
      youtubeStartSec?: number;
      youtubeIntroSec?: number;
    },
    ack?: (res: AckResult<{ item: BuzzerCatalogItem }>) => void,
  ) => void;
  buzzer_remove_custom_question: (
    payload: { roomCode: string; questionId: string },
    ack?: (res: AckResult) => void,
  ) => void;
  buzzer_add_bulk_questions: (
    payload: { roomCode: string; items: BuzzerCatalogItem[]; switchToCustomPack?: boolean },
    ack?: (res: AckResult<{ added: number; total: number }>) => void,
  ) => void;
  buzzer_clear_custom_questions: (
    payload: { roomCode: string },
    ack?: (res: AckResult) => void,
  ) => void;
}

export interface ServerToClientEvents {
  room_state: (state: RoomPublicState) => void;
  heat_update: (payload: HeatUpdatePayload) => void;
  turn_passed: (payload: TurnPassedPayload) => void;
  pass_undone: (payload: PassUndonePayload) => void;
  bomb_exploded: (summary: ExplosionSummary) => void;
  reaction_event: (reaction: ReactionPayload) => void;
  player_kicked: (payload: { reason: string }) => void;
  // Buzzer Events
  buzzer_locked: (payload: BuzzerLockedPayload) => void;
  buzzer_unlocked: (payload: BuzzerUnlockedPayload) => void;
  buzzer_judged: (result: BuzzerJudgeResult) => void;
  buzzer_question_started: (payload: BuzzerQuestionStartedPayload) => void;
  buzzer_media_command: (payload: { command: BuzzerMediaCommand }) => void;
  buzzer_moderator_brief: (payload: BuzzerModeratorBriefPayload) => void;
}
