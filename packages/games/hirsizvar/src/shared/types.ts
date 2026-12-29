export type RoleId = 'katil' | 'koylu' | 'baskan' | 'doktor' | 'eskort' | 'soytari';

export type TeamId = 'koyluler' | 'katiller' | 'soytari';

export type GamePhase =
  | 'lobby'
  | 'role_reveal'
  | 'night'
  | 'morning_report'
  | 'day_discussion'
  | 'day_voting'
  | 'day_defense'
  | 'vote_result'
  | 'game_over';

import type { AvatarConfig } from '@fun-time/shared';
export type { AvatarBase, AvatarHat, AvatarDetail, AvatarConfig } from '@fun-time/shared';

export interface PlayerPublic {
  id: string;
  name: string;
  avatar: AvatarConfig;
  alive: boolean;
  connected: boolean;
  isHost: boolean;
  isBot: boolean;
  mayorRevealed: boolean;
  revealedRole: RoleId | null;
  ready: boolean;
  nightReady: boolean;
  hasVoted: boolean;
  voteTarget: string | null;
}

export type SurpriseEventId = 'kar_firtinasi' | 'sisli_yilbasi' | 'sessizlik_laneti';

export type DefenseVerdict = 'guilty' | 'pardon';

export interface DefenseState {
  accusedPlayerId: string;
  accusedPlayerName: string;
  guiltyCount: number;
  pardonCount: number;
  verdictsCast: number;
  eligibleVoters: number;
}

export interface WhisperMessage {
  id: string;
  round: number;
  text: string;
  fromGhost: boolean;
  fromOracle?: boolean;
  timestamp: number;
}

export interface OracleComment {
  id: string;
  round: number;
  text: string;
  isAi: boolean;
  timestamp: number;
}

export interface NewspaperRoast {
  playerName: string;
  tag: string;
  line: string;
}

export interface VillageNewspaper {
  editionDate: string;
  headline: string;
  subheadline: string;
  story: string;
  playerRoasts: NewspaperRoast[];
  generatedByAi: boolean;
}

export interface GameAward {
  id: string;
  emoji: string;
  title: string;
  winnerName: string;
  winnerPlayerId: string;
  detail: string;
}

export interface PrivatePlayerState {
  playerId: string;
  role: RoleId | null;
  fellowKatilIds: string[];
  fellowKatilSelections: Record<string, string>;
  nightTargetId: string | null;
  nightActionLocked: boolean;
  blockedLastNight: boolean;
  doctorLastProtectedId: string | null;
  doctorSelfProtectUsed: boolean;
  validNightTargetIds: string[];
  lastWill: string;
  myVoteTarget: string | null;
  whispersLeftThisRound: number;
  ghostGuessId: string | null;
  ghostBooCooldownUntil: number;
  myAccuseTargetId: string | null;
  myDefenseVerdict: DefenseVerdict | null;
}

export interface MorningReport {
  round: number;
  killedPlayerId: string | null;
  killedPlayerName: string | null;
  killedPlayerRole: RoleId | null;
  killedPlayerLastWill: string | null;
  eliminationDare: string | null;
  roleHiddenByFog: boolean;
  savedByDoctor: boolean;
  noKill: boolean;
}

export interface VoteDetail {
  voterId: string;
  voterName: string;
  targetId: string;
  weight: number;
}

export interface VoteResultReport {
  round: number;
  eliminatedPlayerId: string | null;
  eliminatedPlayerName: string | null;
  eliminatedPlayerRole: RoleId | null;
  eliminatedPlayerLastWill: string | null;
  eliminationDare: string | null;
  pardoned: boolean;
  pardonedPlayerName: string | null;
  isTie: boolean;
  isSkipped: boolean;
  jesterWon: boolean;
  tally: Record<string, number>;
  voteDetails: VoteDetail[];
}

export interface HistoryEntry {
  id: string;
  round: number;
  phase: GamePhase;
  kind: 'info' | 'kill' | 'save' | 'mayor' | 'vote' | 'jester' | 'win';
  text: string;
  timestamp: number;
}

export type GameEventEffect =
  | 'fireworks'
  | 'kill'
  | 'saved'
  | 'blocked'
  | 'mayor'
  | 'jester_win'
  | 'night_fall'
  | 'dawn'
  | 'ghost_boo';

export interface SimulationPlayerInfo {
  id: string;
  name: string;
  role: RoleId | null;
  alive: boolean;
  isBot: boolean;
  nightTargetId: string | null;
}

export interface SimulationView {
  enabled: boolean;
  speed: 'normal' | 'fast';
  revealAll: boolean;
  isControllingOriginalHost: boolean;
  originalHostId: string | null;
  players?: SimulationPlayerInfo[];
}

export interface DisplayNightProgress {
  totalActors: number;
  lockedActors: number;
}

export interface DisplayStateSnapshot {
  roomCode: string;
  phase: GamePhase;
  round: number;
  phaseEndsAt: number | null;
  players: PlayerPublic[];
  nightProgress: DisplayNightProgress;
  morningReport: MorningReport | null;
  voteResult: VoteResultReport | null;
  winner: TeamId | null;
  winReason: string | null;
  history: HistoryEntry[];
  surpriseEventsEnabled: boolean;
  activeSurpriseEvent: SurpriseEventId | null;
  silencedPlayerId: string | null;
  silencedPlayerName: string | null;
  accusations: Record<string, number>;
  mostAccusedPlayerId: string | null;
  defenseState: DefenseState | null;
  hiddenLiveVotes: boolean;
  whispers: WhisperMessage[];
  awards: GameAward[];
  aiEnabled: boolean;
  oracleComment: OracleComment | null;
  oracleLoading: boolean;
  newspaper: VillageNewspaper | null;
  newspaperLoading: boolean;
  simulation: {
    enabled: boolean;
    speed: 'normal' | 'fast';
    revealAll: boolean;
    players?: SimulationPlayerInfo[];
  };
}

export interface GameStateSnapshot {
  roomCode: string;
  phase: GamePhase;
  round: number;
  phaseEndsAt: number | null;
  players: PlayerPublic[];
  me: PrivatePlayerState;
  isHostController: boolean;
  hasDisplayHost?: boolean;
  morningReport: MorningReport | null;
  voteResult: VoteResultReport | null;
  winner: TeamId | null;
  winReason: string | null;
  history: HistoryEntry[];
  surpriseEventsEnabled: boolean;
  activeSurpriseEvent: SurpriseEventId | null;
  silencedPlayerId: string | null;
  silencedPlayerName: string | null;
  accusations: Record<string, number>;
  mostAccusedPlayerId: string | null;
  defenseState: DefenseState | null;
  hiddenLiveVotes: boolean;
  whispers: WhisperMessage[];
  awards: GameAward[];
  aiEnabled: boolean;
  oracleComment: OracleComment | null;
  oracleLoading: boolean;
  newspaper: VillageNewspaper | null;
  newspaperLoading: boolean;
  simulation: SimulationView;
}

export interface NetworkInfoResponse {
  primaryIp: string;
  port: number;
  primaryUrl: string;
  urls: string[];
  joinUrl: string;
  qrDataUrl: string;
}

export interface AckResult<T = Record<string, never>> {
  ok: boolean;
  error?: string;
  data?: T;
}
