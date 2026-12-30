import type { AvatarConfig } from '@fun-time/shared';

export type TeamId = 'teamA' | 'teamB';

export type PawnType = 'snowman' | 'reindeer' | 'sleigh' | 'gingerbread';

export type SpecialTileType = 'double_points' | 'extra_time' | 'pantomime' | 'one_word' | 'headband';

export type SabotageType = 'freeze' | 'flip' | 'storm' | 'blackout';

export type ReactionKind = 'snowball' | 'bell' | 'emoji' | 'signal';

export type SignalType = 'taboo_alert' | 'hurry' | 'hilarious' | 'bravo';

export type GamePhase =
  | 'lobby'
  | 'ready'
  | 'countdown'
  | 'playing'
  | 'turn_summary'
  | 'finished';

export type CardOutcome = 'correct' | 'taboo' | 'pass';

export type PauseReason = 'manual' | 'narrator_disconnected' | 'server_restart' | null;

export type CardPack = 'classic' | 'hard_funny' | 'custom';

export interface TabooCard {
  id: string;
  word: string;
  forbidden: [string, string, string, string, string];
  isCustom?: boolean;
  pack?: CardPack;
  imageUrl?: string;
  category?: string;
  emoji?: string;
}

export interface GameSettings {
  turnDuration: number; // default 60
  passLimit: number; // default 3
  targetScore: number; // default 45
  tabooPenalty: number; // default 1
  specialTilesEnabled: boolean; // default true
  chaosModeEnabled: boolean; // default true
  hardFunnyDeckEnabled: boolean; // default true
  headbandOnlyMode: boolean; // default false
}

export interface Player {
  id: string;
  name: string;
  avatar: string;
  avatarConfig?: AvatarConfig;
  teamId: TeamId;
  connected: boolean;
  joinedAt: number;
}

export interface TeamState {
  id: TeamId;
  name: string;
  color: string;
  accentColor: string;
  pawn: PawnType;
  score: number;
  narratorIndex: number;
  moderatorIndex: number;
  pendingSpecial: SpecialTileType | null;
  chaosCooldownTurns: number;
  shieldCooldownTurns: number;
}

export interface ActiveSabotage {
  id: string;
  type: SabotageType;
  triggeredByPlayerId: string | null;
  triggeredByName: string;
  triggeredByAvatar: string;
  startedAt: number;
  endsAt: number | null;
  durationMs: number;
  remainingMs: number;
}

export interface LiveReactionPayload {
  id: string;
  kind: ReactionKind;
  emoji?: string;
  signal?: SignalType;
  label?: string;
  senderPlayerId: string;
  senderName: string;
  senderAvatar: string;
  senderTeamId: TeamId;
  targetTeamId?: TeamId;
  timestamp: number;
}

export interface TurnCardRecord {
  recordId: string;
  card: TabooCard;
  outcome: CardOutcome;
  deltaApplied: number;
  timestamp: number;
  actedBy: string;
}

export interface ActiveTurnState {
  turnNumber: number;
  activeTeamId: TeamId;
  opposingTeamId: TeamId;
  narratorPlayerId: string | null;
  turnModeratorPlayerId: string | null;
  activeSpecial: SpecialTileType | null;
  turnStartScore: number;
  durationSec: number;
  remainingMs: number;
  endsAt: number | null;
  countdownEndsAt: number | null;
  paused: boolean;
  pauseReason: PauseReason;
  passesUsed: number;
  passLimit: number;
  pointsPerCorrect: number;
  comboCount: number;
  sabotageUsedThisTurn: boolean;
  shieldUsedThisTurn: boolean;
  activeSabotage: ActiveSabotage | null;
  cardsPlayed: TurnCardRecord[];
  activeCard: TabooCard | null; // strictly projected per role!
}

export interface TurnSummaryState {
  turnNumber: number;
  teamId: TeamId;
  opposingTeamId: TeamId;
  narratorPlayerId: string | null;
  turnModeratorPlayerId: string | null;
  activeSpecial: SpecialTileType | null;
  turnStartScore: number;
  endScore: number;
  pointsPerCorrect: number;
  tabooPenalty: number;
  correctCount: number;
  tabooCount: number;
  passCount: number;
  deltaTotal: number;
  triggeredSpecial: SpecialTileType | null;
  cards: TurnCardRecord[];
  reason: 'time_up' | 'manual_end' | 'target_reached';
}

export interface GameEventBanner {
  id: string;
  type:
    | 'correct'
    | 'taboo'
    | 'pass'
    | 'undo'
    | 'special_triggered'
    | 'turn_start'
    | 'turn_end'
    | 'victory'
    | 'pause'
    | 'resume'
    | 'role_change'
    | 'sabotage'
    | 'shield'
    | 'info';
  teamId?: TeamId;
  delta?: number;
  label: string;
  sublabel?: string;
  timestamp: number;
}

export interface PlayerStats {
  playerId: string;
  name: string;
  avatar: string;
  teamId: TeamId;
  narratedCorrect: number;
  narratedTaboo: number;
  narratedPass: number;
  turnsNarrated: number;
}

export interface GameStats {
  totalTurns: number;
  totalCardsPlayed: number;
  totalCorrect: number;
  totalTaboo: number;
  totalPass: number;
  bestTurnScore: number;
  bestTurnTeamId: TeamId | null;
  bestTurnNarratorName: string | null;
  bestTurnNumber: number | null;
  byPlayer: Record<string, PlayerStats>;
}

export interface AwardItem {
  id: string;
  icon: string;
  title: string;
  winnerName: string;
  winnerTeamId: TeamId;
  statText: string;
}

export interface SpecialTilePlacement {
  index: number;
  type: SpecialTileType;
}

export type ClientViewMode = 'display' | 'player' | 'moderator';

export type PhoneRole =
  | 'narrator'
  | 'teammate'
  | 'turn_moderator'
  | 'opponent_observer'
  | 'spectator';

export interface NetworkInterfaceInfo {
  name: string;
  address: string;
  preferred: boolean;
}

export interface ServerInfoResponse {
  port: number;
  selectedIp: string;
  playUrl: string;
  moderatorUrl: string;
  qrDataUrl: string;
  interfaces: NetworkInterfaceInfo[];
  isLocalhost: boolean;
  totalCards: number;
  baseCards: number;
  hardFunnyCards: number;
  customCards: number;
}

export interface ClientGameState {
  phase: GamePhase;
  settings: GameSettings;
  teams: Record<TeamId, TeamState>;
  players: Player[];
  specialTiles: SpecialTilePlacement[];
  activeTurn: ActiveTurnState | null;
  turnSummary: TurnSummaryState | null;
  lastEvent: GameEventBanner | null;
  winnerTeamId: TeamId | null;
  stats: GameStats;
  awards: AwardItem[];
  deckRemaining: number;
  deckTotal: number;
  hardFunnyCardCount: number;
  customCardCount: number;
  serverNow: number;
  // Authorization & role projection
  viewerMode: ClientViewMode;
  mePlayerId: string | null;
  myPhoneRole: PhoneRole | null;
  isModeratorAuthenticated: boolean;
  moderatorPin: string | null; // ONLY sent to display or authenticated localhost/moderator
  canUndoVictory: boolean;
}

export const C2S = {
  JOIN: 'c2s:join',
  LEAVE: 'c2s:leave',
  SWITCH_TEAM: 'c2s:switch_team',
  UPDATE_PROFILE: 'c2s:update_profile',
  UPDATE_TEAM_CONFIG: 'c2s:update_team_config',
  RANDOMIZE_TEAMS: 'c2s:randomize_teams',
  UPDATE_SETTINGS: 'c2s:update_settings',
  START_GAME: 'c2s:start_game',
  START_TURN: 'c2s:start_turn',
  SCORE_ACTION: 'c2s:score_action',
  PAUSE_TURN: 'c2s:pause_turn',
  RESUME_TURN: 'c2s:resume_turn',
  END_TURN_NOW: 'c2s:end_turn_now',
  UNDO_LAST: 'c2s:undo_last',
  EDIT_SUMMARY_CARD: 'c2s:edit_summary_card',
  NEXT_TURN: 'c2s:next_turn',
  SET_NARRATOR: 'c2s:set_narrator',
  SET_TURN_MODERATOR: 'c2s:set_turn_moderator',
  CLAIM_TURN_MODERATOR: 'c2s:claim_turn_moderator',
  UNDO_VICTORY: 'c2s:undo_victory',
  REMATCH: 'c2s:rematch',
  RETURN_TO_LOBBY: 'c2s:return_to_lobby',
  RESET_GAME: 'c2s:reset_game',
  SEND_REACTION: 'c2s:send_reaction',
  TRIGGER_SABOTAGE: 'c2s:trigger_sabotage',
  USE_SHIELD: 'c2s:use_shield',
  REQUEST_SYNC: 'c2s:request_sync',
  MODERATOR_AUTH: 'c2s:moderator_auth',
} as const;

export const S2C = {
  STATE: 's2c:state',
  ERROR: 's2c:error',
  TOAST: 's2c:toast',
  REACTION: 's2c:reaction',
  CARDS_UPDATED: 's2c:cards_updated',
  NETWORK_UPDATED: 's2c:network_updated',
} as const;

export const AVATAR_OPTIONS = [
  '🎅',
  '🤶',
  '☃️',
  '🦌',
  '🧝',
  '🐧',
  '🐻‍❄️',
  '🍪',
  '🎁',
  '❄️',
  '🔔',
  '⭐',
];

export const DEFAULT_SETTINGS: GameSettings = {
  turnDuration: 60,
  passLimit: 3,
  targetScore: 45,
  tabooPenalty: 1,
  specialTilesEnabled: true,
  chaosModeEnabled: true,
  hardFunnyDeckEnabled: true,
  headbandOnlyMode: false,
};
