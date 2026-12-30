import type { AvatarConfig } from '@fun-time/shared';

export type PowerPlayId =
  | 'freeze'
  | 'gunk'
  | 'nibblers'
  | 'zipper'
  | 'bombs'
  | 'lockdown'
  | 'disco_ink'
  | 'double_trouble';

export type BasePowerPlayId = Exclude<PowerPlayId, 'double_trouble'>;

export type SelfiePropId =
  | 'none'
  | 'crown'
  | 'wizard'
  | 'sunglasses'
  | 'hotdog'
  | 'disco'
  | 'cowboy'
  | 'party'
  | 'ninja'
  | 'alien';

export type ChallengeKind = 'linking' | 'sorting' | 'wheel' | 'timeline' | 'scratch';

export type RoundModifier = 'normal' | 'golden_2x' | 'wager';

export type MatchLength = 'short' | 'classic' | 'marathon';

export type PackThemeId =
  | 'mixed'
  | 'turkey_pop'
  | 'decades'
  | 'cinema_music_games'
  | 'science_world'
  | 'custom';

export type GamePhase =
  | 'lobby'
  | 'door_vote'
  | 'power_play_pick'
  | 'power_play_reveal'
  | 'question'
  | 'question_reveal'
  | 'challenge_intro'
  | 'challenge_play'
  | 'challenge_reveal'
  | 'pyramid_intro'
  | 'pyramid_power_play'
  | 'pyramid_power_play_reveal'
  | 'pyramid_question'
  | 'pyramid_climb'
  | 'victory';

export interface KnowledgeQuestion {
  id: string;
  categoryId: string;
  categoryLabel: string;
  categoryEmoji: string;
  prompt: string;
  options: [string, string, string, string];
  correctIndex: 0 | 1 | 2 | 3;
  funFact: string;
  nextDoorTags: string[];
  difficulty: 'easy' | 'medium' | 'hard';
  theme: PackThemeId;
}

export interface PublicKnowledgeQuestion {
  id: string;
  categoryId: string;
  categoryLabel: string;
  categoryEmoji: string;
  prompt: string;
  options: [string, string, string, string];
  /** Only populated during reveal phases */
  correctIndex?: 0 | 1 | 2 | 3;
  funFact?: string;
  difficulty: 'easy' | 'medium' | 'hard';
}

export interface LinkingChallenge {
  id: string;
  kind: 'linking';
  title: string;
  subtitle: string;
  pairs: Array<{ id: string; left: string; right: string }>;
}

export interface SortingChallenge {
  id: string;
  kind: 'sorting';
  title: string;
  subtitle: string;
  leftBucket: { label: string; emoji: string };
  rightBucket: { label: string; emoji: string };
  items: Array<{ id: string; text: string; bucket: 'left' | 'right' }>;
}

export interface WheelChallenge {
  id: string;
  kind: 'wheel';
  title: string;
  subtitle: string;
  prompts: Array<{
    id: string;
    clue: string;
    slices: [string, string, string, string, string, string];
    correctSlice: number;
  }>;
}

export interface TimelineChallenge {
  id: string;
  kind: 'timeline';
  title: string;
  subtitle: string;
  events: Array<{ id: string; text: string; year: number }>;
}

export interface ScratchChallenge {
  id: string;
  kind: 'scratch';
  title: string;
  subtitle: string;
  cards: Array<{
    id: string;
    hiddenEmoji: string;
    hiddenClue: string;
    options: [string, string, string, string];
    correctIndex: 0 | 1 | 2 | 3;
  }>;
}

export type ChallengeItem =
  | LinkingChallenge
  | SortingChallenge
  | WheelChallenge
  | TimelineChallenge
  | ScratchChallenge;

/** Public sanitized challenge payload sent to players during challenge_play (no answers leaked!) */
export type PublicChallengePayload =
  | {
      id: string;
      kind: 'linking';
      title: string;
      subtitle: string;
      leftItems: Array<{ id: string; text: string }>;
      rightItems: Array<{ id: string; text: string }>;
      totalCount: number;
    }
  | {
      id: string;
      kind: 'sorting';
      title: string;
      subtitle: string;
      leftBucket: { label: string; emoji: string };
      rightBucket: { label: string; emoji: string };
      items: Array<{ id: string; text: string }>;
      totalCount: number;
    }
  | {
      id: string;
      kind: 'wheel';
      title: string;
      subtitle: string;
      prompts: Array<{
        id: string;
        clue: string;
        slices: [string, string, string, string, string, string];
      }>;
      totalCount: number;
    }
  | {
      id: string;
      kind: 'timeline';
      title: string;
      subtitle: string;
      events: Array<{ id: string; text: string }>;
      totalCount: number;
    }
  | {
      id: string;
      kind: 'scratch';
      title: string;
      subtitle: string;
      cards: Array<{
        id: string;
        hiddenEmoji: string;
        hiddenClue: string;
        options: [string, string, string, string];
      }>;
      totalCount: number;
    };

export interface IncomingSabotage {
  id: string;
  type: BasePowerPlayId;
  fromPlayerId: string;
  fromName: string;
  fromDoubleTrouble?: boolean;
}

export interface KnowledgePlayer {
  playerId: string;
  name: string;
  avatar: AvatarConfig;
  selfieDataUrl: string | null;
  selfieProp: SelfiePropId;
  isBot: boolean;
  connected: boolean;
  score: number;
  streak: number;
  pyramidStep: number;
  lastStepDelta: number;
  lastScoreDelta: number;
  correctCount: number;
  totalAnswerMs: number;
  fastestCount: number;
  sabotagesSent: number;
  sabotagesSurvived: number;
  challengeScore: number;
  challengeStreak: number;
  currentDoorVote: string | null;
  currentAnswerIndex: number | null;
  currentAnswerMs: number | null;
  handPowerPlays: PowerPlayId[];
  chosenPowerPlay: { powerPlay: PowerPlayId; targetPlayerId: string } | null;
  incomingPowerPlays: IncomingSabotage[];
  sabotageCleared: boolean;
  sabotageProgressPct: number;
  reflectShieldAvailable: boolean;
  reflectActiveThisRound: boolean;
  sabotagesReflected: number;
  clutchAnswers: number;
  wagerWon: number;
  currentWagerPct: number;
  challengeProgress: number;
  challengeDone: boolean;
  challengeMatchedPairIds: string[];
  challengeItemCursor: number;
}

export interface PublicKnowledgePlayer {
  playerId: string;
  name: string;
  avatar: AvatarConfig;
  selfieDataUrl: string | null;
  selfieProp: SelfiePropId;
  isBot: boolean;
  connected: boolean;
  score: number;
  streak: number;
  pyramidStep: number;
  lastStepDelta: number;
  lastScoreDelta: number;
  correctCount: number;
  fastestCount: number;
  sabotagesSent: number;
  sabotagesSurvived: number;
  sabotagesReflected: number;
  clutchAnswers: number;
  wagerWon: number;
  reflectShieldAvailable: boolean;
  reflectActiveThisRound: boolean;
  currentWagerPct: number;
  challengeScore: number;
  currentDoorVote: string | null;
  hasAnswered: boolean;
  currentAnswerMs: number | null;
  /** Revealed only during question_reveal / pyramid_climb */
  revealedAnswerIndex?: number | null;
  /** Only populated for the owning player during power_play_pick */
  handPowerPlays?: PowerPlayId[];
  hasChosenPowerPlay: boolean;
  incomingPowerPlays: IncomingSabotage[];
  sabotageCleared: boolean;
  sabotageProgressPct: number;
  challengeProgress: number;
  challengeTotal: number;
  challengeDone: boolean;
  challengeMatchedPairIds?: string[];
  challengeItemCursor?: number;
}

export interface TopicSuggestion {
  id: string;
  topic: string;
  playerId: string;
  playerName: string;
  status: 'pending' | 'generating' | 'ready';
  doorId?: string;
  createdAt: number;
}

export interface NemesisPair {
  playerAId: string;
  playerAName: string;
  playerBId: string;
  playerBName: string;
  totalClashes: number;
  aToB: number;
  bToA: number;
}

export interface KnowledgeSettings {
  matchLength: MatchLength;
  questionSec: number;
  powerPlayMode: 'classic5' | 'full8' | 'off';
  comebackDoubleTrouble: boolean;
  packTheme: PackThemeId;
  voiceEnabled: boolean;
}

export interface DoorOption {
  id: string;
  label: string;
  emoji: string;
  accent: string;
  branchedFrom?: string;
  isAiCustom?: boolean;
  suggestedByName?: string;
  voterIds: string[];
}

export interface PyramidStepTrap {
  step: number;
  powerPlay: BasePowerPlayId;
}

export interface PowerPlayNotice {
  id: string;
  fromPlayerId: string;
  fromName: string;
  targetPlayerId: string;
  targetName: string;
  powerPlay: PowerPlayId;
  appliedEffects: BasePowerPlayId[];
  isPileOn?: boolean;
  reflected?: boolean;
  reflectedToName?: string;
  createdAt: number;
}

export interface KnowledgeAward {
  id: string;
  title: string;
  emoji: string;
  playerId: string;
  playerName: string;
  detail: string;
}

export interface KnowledgeChallengeSummary {
  challengeTitle: string;
  kind: ChallengeKind;
  rankings: Array<{
    playerId: string;
    name: string;
    challengeScore: number;
    bonusPoints: number;
    rank: number;
  }>;
}

export interface KnowledgeSnapshot {
  roomCode: string;
  phase: GamePhase;
  phaseStartedAt: number;
  phaseEndsAt: number | null;
  serverNow: number;
  roundIndex: number;
  totalQuizRounds: number;
  challengeNumber: number;
  totalChallenges: number;
  pyramidTurn: number;
  maxPyramidTurns: number;
  settings: KnowledgeSettings;
  customQuestionCount: number;
  players: PublicKnowledgePlayer[];
  doors: DoorOption[];
  selectedDoorId: string | null;
  branchedFromLabel: string | null;
  currentQuestion: PublicKnowledgeQuestion | null;
  fastestPlayerId: string | null;
  currentChallenge: PublicChallengePayload | null;
  challengeSummary: KnowledgeChallengeSummary | null;
  pyramidTraps: PyramidStepTrap[];
  winnerPlayerId: string | null;
  awards: KnowledgeAward[];
  powerPlayNotices: PowerPlayNotice[];
  pileOnTargetId: string | null;
  announcement: string | null;
  roundModifier: RoundModifier;
  topicSuggestions: TopicSuggestion[];
  nemesisPair: NemesisPair | null;
  victoryRoast: string | null;
  mePlayerId: string | null;
  aiConfigured: boolean;
}

export interface ChallengeActionPayload {
  kind: ChallengeKind;
  leftId?: string;
  rightId?: string;
  itemId?: string;
  bucket?: 'left' | 'right';
  promptId?: string;
  sliceIndex?: number;
  orderedIds?: string[];
  cardId?: string;
  optionIndex?: number;
  scratchPct?: number;
}

export interface ChallengeActionResult {
  ok: boolean;
  correct?: boolean;
  pointsDelta?: number;
  done?: boolean;
  revealedOrder?: Array<{ id: string; text: string; year: number }>;
  error?: string;
}

export interface KnowledgeAck<T = Record<string, unknown>> {
  ok: boolean;
  error?: string;
  data?: T;
}

export const KP_C2S = {
  REQUEST_SYNC: 'kp:request_sync',
  UPDATE_SETTINGS: 'kp:update_settings',
  ADD_BOTS: 'kp:add_bots',
  CLEAR_BOTS: 'kp:clear_bots',
  START_GAME: 'kp:start_game',
  SKIP_PHASE: 'kp:skip_phase',
  REMATCH: 'kp:rematch',
  RETURN_LOBBY: 'kp:return_lobby',
  SET_SELFIE: 'kp:set_selfie',
  VOTE_DOOR: 'kp:vote_door',
  CAST_POWER_PLAY: 'kp:cast_power_play',
  ACTIVATE_REFLECT: 'kp:activate_reflect',
  SET_WAGER: 'kp:set_wager',
  SABOTAGE_CLEARED: 'kp:sabotage_cleared',
  SABOTAGE_PROGRESS: 'kp:sabotage_progress',
  SUBMIT_ANSWER: 'kp:submit_answer',
  CHALLENGE_ACTION: 'kp:challenge_action',
  SUGGEST_TOPIC: 'kp:suggest_topic',
  BUILD_AI_DOOR: 'kp:build_ai_door',
  TTS_STATUS: 'kp:tts_status',
} as const;

export const KP_S2C = {
  STATE: 'kp:state',
  ERROR: 'kp:error',
  POWER_PLAY_ANIM: 'kp:power_play_anim',
  TOAST: 'kp:toast',
} as const;
