import crypto from 'node:crypto';
import type { AvatarConfig } from '@fun-time/shared';
import {
  AVATAR_OPTIONS,
  DEFAULT_SETTINGS,
  type ActiveSabotage,
  type AwardItem,
  type CardOutcome,
  type ClientGameState,
  type ClientViewMode,
  type GameEventBanner,
  type GamePhase,
  type GameSettings,
  type GameStats,
  type PauseReason,
  type PawnType,
  type PhoneRole,
  type Player,
  type PlayerStats,
  type SabotageType,
  type SpecialTilePlacement,
  type SpecialTileType,
  type TabooCard,
  type TeamId,
  type TeamState,
  type TurnCardRecord,
  type TurnSummaryState,
} from '../shared/types.ts';
import { SABOTAGE_META, SPECIAL_TILE_META, computeSpecialTiles } from '../shared/boardLayout.ts';
import { CardStore } from './cards.ts';
import {
  HEADBAND_DECK_MAP,
  getHeadbandDeckCards,
  prefetchHeadbandPortraits,
  toHeadbandCard,
} from './headbandDeck.ts';

export interface GameVictorySummary {
  winnerTeamId: TeamId;
  winnerTeamName: string;
  turnCounter: number;
  players: Player[];
  awards: AwardItem[];
}

export interface GameEngineOptions {
  moderatorPin?: string;
  onVictory?: (summary: GameVictorySummary) => void;
}

interface InternalTurnState {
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
  activeCard: TabooCard | null;
}

interface VictoryBackup {
  preWinTeamScore: number;
  preWinTurn: InternalTurnState;
  preWinStats: GameStats;
  preWinRecordCount: number;
  winnerTeamId: TeamId;
  winCardRecord: TurnCardRecord;
}

export interface PersistedSession {
  version: number;
  moderatorPin: string;
  phase: GamePhase;
  settings: GameSettings;
  teams: Record<TeamId, TeamState>;
  players: Player[];
  specialTiles: SpecialTilePlacement[];
  deckIds: string[];
  activeTurn: InternalTurnState | null;
  turnSummary: TurnSummaryState | null;
  lastEvent: GameEventBanner | null;
  winnerTeamId: TeamId | null;
  stats: GameStats;
  awards: AwardItem[];
  nextActiveTeamId: TeamId;
  turnCounter: number;
  // Snapshot for Turn Summary live stat recalculation
  statsBeforeCurrentTurn: GameStats | null;
}

export interface ViewerContext {
  mode: ClientViewMode;
  playerId: string | null;
  isModeratorAuthenticated: boolean;
  isLocalhost: boolean;
}

export interface ActionResult {
  ok: boolean;
  error?: string;
}

const VALID_PAWNS: PawnType[] = ['snowman', 'reindeer', 'sleigh', 'gingerbread'];
const COUNTDOWN_MS = 2400;
const DOUBLE_TAP_GUARD_MS = 350;

function opposingTeam(teamId: TeamId): TeamId {
  return teamId === 'teamA' ? 'teamB' : 'teamA';
}

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

function cloneStats(stats: GameStats): GameStats {
  const byPlayer: Record<string, PlayerStats> = {};
  for (const [k, v] of Object.entries(stats.byPlayer)) {
    byPlayer[k] = { ...v };
  }
  return { ...stats, byPlayer };
}

function emptyStats(): GameStats {
  return {
    totalTurns: 0,
    totalCardsPlayed: 0,
    totalCorrect: 0,
    totalTaboo: 0,
    totalPass: 0,
    bestTurnScore: 0,
    bestTurnTeamId: null,
    bestTurnNarratorName: null,
    bestTurnNumber: null,
    byPlayer: {},
  };
}

function shuffle<T>(arr: T[]): T[] {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function makeDefaultTeams(): Record<TeamId, TeamState> {
  return {
    teamA: {
      id: 'teamA',
      name: 'Kırmızı Çamlar',
      color: '#ef4444',
      accentColor: '#fca5a5',
      pawn: 'snowman',
      score: 0,
      narratorIndex: 0,
      moderatorIndex: 0,
      pendingSpecial: null,
      chaosCooldownTurns: 0,
      shieldCooldownTurns: 0,
    },
    teamB: {
      id: 'teamB',
      name: 'Zümrüt Yıldızlar',
      color: '#10b981',
      accentColor: '#6ee7b7',
      pawn: 'reindeer',
      score: 0,
      narratorIndex: 0,
      moderatorIndex: 0,
      pendingSpecial: null,
      chaosCooldownTurns: 0,
      shieldCooldownTurns: 0,
    },
  };
}

function generatePin(): string {
  return String(Math.floor(1000 + Math.random() * 9000));
}

export class GameEngine {
  private readonly cardStore: CardStore;
  private readonly onStateChange: () => void;
  private readonly onVictory?: (summary: GameVictorySummary) => void;

  private moderatorPin: string = generatePin();
  private phase: GamePhase = 'lobby';
  private settings: GameSettings = { ...DEFAULT_SETTINGS };
  private teams: Record<TeamId, TeamState> = makeDefaultTeams();
  private players: Player[] = [];
  private specialTiles: SpecialTilePlacement[] = [];
  private deckIds: string[] = [];
  private headbandDeckIds: string[] = [];
  private activeTurn: InternalTurnState | null = null;
  private turnSummary: TurnSummaryState | null = null;
  private lastEvent: GameEventBanner | null = null;
  private winnerTeamId: TeamId | null = null;
  private stats: GameStats = emptyStats();
  private awards: AwardItem[] = [];
  private nextActiveTeamId: TeamId = 'teamA';
  private turnCounter = 0;
  private statsBeforeCurrentTurn: GameStats | null = null;
  private victoryBackup: VictoryBackup | null = null;

  private countdownTimer: NodeJS.Timeout | null = null;
  private turnEndTimer: NodeJS.Timeout | null = null;
  private sabotageTimer: NodeJS.Timeout | null = null;
  private lastScoreActionAt = 0;

  constructor(
    cardStore: CardStore,
    _sessionFilePath: string,
    onStateChange: () => void,
    options?: GameEngineOptions,
  ) {
    this.cardStore = cardStore;
    this.onStateChange = onStateChange;
    this.onVictory = options?.onVictory;
    if (options?.moderatorPin) this.moderatorPin = options.moderatorPin;

    this.restoreOrInitialize();
  }

  private restoreOrInitialize(): void {
    this.specialTiles = computeSpecialTiles(this.settings.targetScore, this.settings.headbandOnlyMode);
    this.refillDeck();
    this.refillHeadbandDeck();
  }

  public shutdown(): void {
    this.clearTimers();
  }

  public getModeratorPin(): string {
    return this.moderatorPin;
  }

  public verifyPin(pin: string): boolean {
    if (typeof pin !== 'string') return false;
    return pin.trim() === this.moderatorPin;
  }

  public dispose(): void {
    this.clearTimers();
  }

  public onCardsChanged(): void {
    const validIds = new Set(
      this.cardStore.getActiveCards(this.settings.hardFunnyDeckEnabled).map((c) => c.id),
    );
    this.deckIds = this.deckIds.filter((id) => validIds.has(id));
    // Add any newly created custom cards into the shuffled deck so they show up right away
    const existingInDeck = new Set(this.deckIds);
    const customIds = this.cardStore
      .getCustomCards()
      .map((c) => c.id)
      .filter((id) => !existingInDeck.has(id));
    if (customIds.length > 0) {
      // Insert near the front randomly so friends see their custom cards!
      for (const cid of customIds) {
        const pos = Math.floor(Math.random() * Math.min(Math.max(1, this.deckIds.length), 15));
        this.deckIds.splice(pos, 0, cid);
      }
    }
    this.ensureDeckHasCards();
    this.emitAndPersist(false);
  }

  private clearTimers(): void {
    if (this.countdownTimer) {
      clearTimeout(this.countdownTimer);
      this.countdownTimer = null;
    }
    if (this.turnEndTimer) {
      clearTimeout(this.turnEndTimer);
      this.turnEndTimer = null;
    }
    if (this.sabotageTimer) {
      clearTimeout(this.sabotageTimer);
      this.sabotageTimer = null;
    }
  }

  public getPlayerById(playerId: string | null): Player | null {
    if (!playerId) return null;
    return this.players.find((p) => p.id === playerId) ?? null;
  }

  public getTurnContextInfo(): {
    phase: GamePhase;
    activeTeamId: TeamId | null;
    opposingTeamId: TeamId | null;
  } {
    return {
      phase: this.phase,
      activeTeamId: this.activeTurn?.activeTeamId ?? null,
      opposingTeamId: this.activeTurn?.opposingTeamId ?? null,
    };
  }

  private scheduleSabotageClear(ms: number): void {
    if (this.sabotageTimer) {
      clearTimeout(this.sabotageTimer);
      this.sabotageTimer = null;
    }
    this.sabotageTimer = setTimeout(() => {
      this.sabotageTimer = null;
      if (this.activeTurn?.activeSabotage) {
        this.activeTurn.activeSabotage = null;
        this.emitAndPersist(true);
      }
    }, Math.max(0, ms));
  }

  private computeTrailingCombo(cards: TurnCardRecord[]): number {
    let combo = 0;
    for (let i = cards.length - 1; i >= 0; i--) {
      if (cards[i].outcome === 'correct') combo++;
      else break;
    }
    return combo;
  }

  private serialize(): PersistedSession {
    return {
      version: 1,
      moderatorPin: this.moderatorPin,
      phase: this.phase,
      settings: this.settings,
      teams: this.teams,
      players: this.players,
      specialTiles: this.specialTiles,
      deckIds: this.deckIds,
      activeTurn: this.activeTurn,
      turnSummary: this.turnSummary,
      lastEvent: this.lastEvent,
      winnerTeamId: this.winnerTeamId,
      stats: this.stats,
      awards: this.awards,
      nextActiveTeamId: this.nextActiveTeamId,
      turnCounter: this.turnCounter,
      statsBeforeCurrentTurn: this.statsBeforeCurrentTurn,
    };
  }

  private emitAndPersist(_immediate = false): void {
    this.onStateChange();
  }

  private saveImmediate(): void {
    // Ephemeral in-memory room state (no disk writes)
  }

  private refillDeck(): void {
    const activeIds = this.cardStore
      .getActiveCards(this.settings.hardFunnyDeckEnabled)
      .map((c) => c.id);
    this.deckIds = shuffle(activeIds);
  }

  private ensureDeckHasCards(): void {
    if (this.deckIds.length === 0) {
      this.refillDeck();
    }
  }

  private drawCard(): TabooCard {
    this.ensureDeckHasCards();
    const activeMap = new Map(
      this.cardStore.getActiveCards(this.settings.hardFunnyDeckEnabled).map((c) => [c.id, c]),
    );
    while (this.deckIds.length > 0) {
      const id = this.deckIds.shift()!;
      const card = activeMap.get(id);
      if (card) return card;
    }
    this.refillDeck();
    const fallbackId = this.deckIds.shift();
    if (fallbackId && activeMap.has(fallbackId)) {
      return activeMap.get(fallbackId)!;
    }
    return {
      id: 'fallback-1',
      word: 'Yılbaşı',
      forbidden: ['Aralık', 'Ağaç', 'Noel', 'Gece', 'Kutlama'],
      pack: 'classic',
    };
  }

  private refillHeadbandDeck(): void {
    this.headbandDeckIds = shuffle(getHeadbandDeckCards().map((c) => c.id));
  }

  private drawHeadbandCard(): TabooCard {
    if (this.headbandDeckIds.length === 0) {
      this.refillHeadbandDeck();
    }
    const id = this.headbandDeckIds.shift();
    const entry = id ? HEADBAND_DECK_MAP.get(id) : undefined;
    prefetchHeadbandPortraits(this.headbandDeckIds.slice(0, 3));
    if (entry) {
      return toHeadbandCard(entry);
    }
    return toHeadbandCard(Array.from(HEADBAND_DECK_MAP.values())[0]);
  }

  private drawCardForActiveTurn(): TabooCard {
    if (this.activeTurn?.activeSpecial === 'headband') {
      return this.drawHeadbandCard();
    }
    return this.drawCard();
  }

  private pushEvent(
    type: GameEventBanner['type'],
    label: string,
    opts?: { teamId?: TeamId; delta?: number; sublabel?: string },
  ): void {
    this.lastEvent = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      type,
      label,
      teamId: opts?.teamId,
      delta: opts?.delta,
      sublabel: opts?.sublabel,
      timestamp: Date.now(),
    };
  }

  private getTeamPlayers(teamId: TeamId): Player[] {
    return this.players.filter((p) => p.teamId === teamId);
  }

  private getOrderedTeamPlayersForRole(teamId: TeamId): Player[] {
    const connected = this.players.filter((p) => p.teamId === teamId && p.connected);
    if (connected.length > 0) return connected;
    return this.players.filter((p) => p.teamId === teamId);
  }

  private pickRolePlayer(teamId: TeamId, indexField: 'narratorIndex' | 'moderatorIndex'): Player | null {
    const list = this.getOrderedTeamPlayersForRole(teamId);
    if (list.length === 0) return null;
    const idx = this.teams[teamId][indexField] % list.length;
    return list[idx] || list[0];
  }

  private computeRemainingMs(): number {
    if (!this.activeTurn) return 0;
    if (this.phase === 'playing' && !this.activeTurn.paused && this.activeTurn.endsAt !== null) {
      return Math.max(0, this.activeTurn.endsAt - Date.now());
    }
    return Math.max(0, this.activeTurn.remainingMs);
  }

  private isHostOrModerator(ctx: ViewerContext): boolean {
    return ctx.isLocalhost || ctx.isModeratorAuthenticated;
  }

  private isActiveTurnModerator(ctx: ViewerContext): boolean {
    if (!ctx.playerId || !this.activeTurn) return false;
    return this.activeTurn.turnModeratorPlayerId === ctx.playerId;
  }

  private isActiveNarrator(ctx: ViewerContext): boolean {
    if (!ctx.playerId || !this.activeTurn) return false;
    return this.activeTurn.narratorPlayerId === ctx.playerId;
  }

  private computePhoneRole(playerId: string | null): PhoneRole | null {
    if (!playerId) return null;
    const player = this.players.find((p) => p.id === playerId);
    if (!player) return null;
    if (!this.activeTurn && !this.turnSummary) return 'spectator';

    if (this.phase === 'turn_summary' && this.turnSummary) {
      if (player.id === this.turnSummary.narratorPlayerId) return 'narrator';
      if (player.id === this.turnSummary.turnModeratorPlayerId) return 'turn_moderator';
      if (player.teamId === this.turnSummary.teamId) return 'teammate';
      return 'opponent_observer';
    }

    if (this.activeTurn) {
      if (player.id === this.activeTurn.narratorPlayerId) return 'narrator';
      if (player.id === this.activeTurn.turnModeratorPlayerId) return 'turn_moderator';
      if (player.teamId === this.activeTurn.activeTeamId) return 'teammate';
      return 'opponent_observer';
    }

    return 'spectator';
  }

  private ensureRolesAssignedForActiveTurn(): void {
    if (!this.activeTurn) return;
    const activePlayers = this.getOrderedTeamPlayersForRole(this.activeTurn.activeTeamId);
    const opposingPlayers = this.getOrderedTeamPlayersForRole(this.activeTurn.opposingTeamId);

    if (
      !this.activeTurn.narratorPlayerId ||
      !activePlayers.some((p) => p.id === this.activeTurn!.narratorPlayerId)
    ) {
      this.activeTurn.narratorPlayerId = activePlayers[0]?.id ?? null;
    }

    if (
      !this.activeTurn.turnModeratorPlayerId ||
      !opposingPlayers.some((p) => p.id === this.activeTurn!.turnModeratorPlayerId)
    ) {
      this.activeTurn.turnModeratorPlayerId = opposingPlayers[0]?.id ?? null;
    }
  }

  private getSpecialTileAt(score: number): SpecialTileType | null {
    if (!this.settings.specialTilesEnabled) return null;
    if (score <= 0 || score >= this.settings.targetScore) return null;
    const found = this.specialTiles.find((t) => t.index === score);
    return found ? found.type : null;
  }

  public getClientState(ctx: ViewerContext): ClientGameState {
    const canSeeCard = (() => {
      if (this.phase !== 'playing' || !this.activeTurn) return false;
      if (ctx.mode === 'display') return false; // NEVER leak word on main TV screen!
      if (ctx.mode === 'moderator') return this.isHostOrModerator(ctx);
      if (ctx.mode === 'player') {
        const player = ctx.playerId
          ? this.players.find((p) => p.id === ctx.playerId)
          : undefined;
        if (!player) return false;
        if (this.activeTurn.activeSpecial === 'headband') {
          // Alın Bandı: ONLY guesser (forehead phone) and opposing Turn Moderator see the portrait/name!
          // Teammates see timer only; opposing observers see Paparazzi camera!
          return (
            player.id === this.activeTurn.narratorPlayerId ||
            player.id === this.activeTurn.turnModeratorPlayerId
          );
        }
        // Classic Tabu: narrator sees card + opposing team sees card (moderator & observers)
        if (player.id === this.activeTurn.narratorPlayerId) return true;
        if (player.teamId === this.activeTurn.opposingTeamId) return true;
        return false; // Active team non-narrators NEVER see the card on normal Tabu turns!
      }
      return false;
    })();

    const projectedSabotage = this.activeTurn?.activeSabotage
      ? {
          ...this.activeTurn.activeSabotage,
          remainingMs:
            this.phase === 'playing' &&
            !this.activeTurn.paused &&
            this.activeTurn.activeSabotage.endsAt !== null
              ? Math.max(0, this.activeTurn.activeSabotage.endsAt - Date.now())
              : Math.max(0, this.activeTurn.activeSabotage.remainingMs),
        }
      : null;

    const projectedTurn = this.activeTurn
      ? {
          ...this.activeTurn,
          remainingMs: this.computeRemainingMs(),
          activeSabotage: projectedSabotage,
          activeCard: canSeeCard ? this.activeTurn.activeCard : null,
          // Keep full played cards hidden during live play from display/active teammates
          cardsPlayed:
            ctx.mode === 'display' && this.phase === 'playing'
              ? []
              : this.activeTurn.cardsPlayed,
        }
      : null;

    const showPin =
      ctx.mode === 'display' || this.isHostOrModerator(ctx);

    return {
      phase: this.phase,
      settings: this.settings,
      teams: this.teams,
      players: this.players,
      specialTiles: this.specialTiles,
      activeTurn: projectedTurn,
      turnSummary: this.turnSummary,
      lastEvent: this.lastEvent,
      winnerTeamId: this.winnerTeamId,
      stats: this.stats,
      awards: this.awards,
      deckRemaining: this.deckIds.length,
      deckTotal: this.cardStore.getActiveCards(this.settings.hardFunnyDeckEnabled).length,
      hardFunnyCardCount: this.cardStore.getHardFunnyCount(),
      customCardCount: this.cardStore.getCustomCards().length,
      serverNow: Date.now(),
      viewerMode: ctx.mode,
      mePlayerId: ctx.playerId,
      myPhoneRole: ctx.mode === 'player' ? this.computePhoneRole(ctx.playerId) : null,
      isModeratorAuthenticated: this.isHostOrModerator(ctx),
      moderatorPin: showPin ? this.moderatorPin : null,
      canUndoVictory: this.phase === 'finished' && this.victoryBackup !== null,
    };
  }

  // ---- Connection & Player Lobby ----

  public joinPlayer(input: {
    playerId?: string;
    name?: string;
    avatar?: string;
    avatarConfig?: AvatarConfig;
    teamId?: TeamId;
  }): { ok: boolean; player?: Player; error?: string } {
    const cleanId =
      typeof input.playerId === 'string' && input.playerId.trim().length > 0
        ? input.playerId.trim().slice(0, 64)
        : crypto.randomUUID();

    const existing = this.players.find((p) => p.id === cleanId);
    if (existing) {
      existing.connected = true;
      if (typeof input.name === 'string' && input.name.trim().length > 0) {
        existing.name = input.name.trim().slice(0, 20);
      }
      if (typeof input.avatar === 'string' && input.avatar.trim().length > 0) {
        existing.avatar = input.avatar.trim().slice(0, 8);
      }
      if (input.avatarConfig) {
        existing.avatarConfig = input.avatarConfig;
      }
      if (
        this.phase === 'lobby' &&
        (input.teamId === 'teamA' || input.teamId === 'teamB')
      ) {
        existing.teamId = input.teamId;
      }

      this.ensureStatsEntry(existing);
      if (this.phase === 'ready') {
        this.ensureRolesAssignedForActiveTurn();
      }
      this.emitAndPersist(true);
      return { ok: true, player: existing };
    }

    const teamA = this.getTeamPlayers('teamA').length;
    const teamB = this.getTeamPlayers('teamB').length;
    const teamId: TeamId =
      input.teamId === 'teamA' || input.teamId === 'teamB'
        ? input.teamId
        : teamA <= teamB
          ? 'teamA'
          : 'teamB';

    const teamNumber = this.getTeamPlayers(teamId).length + 1;
    const defaultName = teamId === 'teamA' ? `Grup 1 - ${teamNumber}` : `Grup 2 - ${teamNumber}`;
    const name =
      typeof input.name === 'string' && input.name.trim().length > 0
        ? input.name.trim().slice(0, 20)
        : defaultName;

    const avatar =
      typeof input.avatar === 'string' && input.avatar.trim().length > 0
        ? input.avatar.trim().slice(0, 8)
        : AVATAR_OPTIONS[this.players.length % AVATAR_OPTIONS.length];

    const player: Player = {
      id: cleanId,
      name,
      avatar,
      avatarConfig: input.avatarConfig,
      teamId,
      connected: true,
      joinedAt: Date.now(),
    };

    this.players.push(player);
    this.ensureStatsEntry(player);

    if (this.activeTurn && (this.phase === 'ready' || this.phase === 'playing')) {
      this.ensureRolesAssignedForActiveTurn();
    }

    this.pushEvent('info', `${player.avatar} ${player.name} katıldı`, {
      teamId: player.teamId,
      sublabel: this.teams[player.teamId].name,
    });
    this.emitAndPersist(true);
    return { ok: true, player };
  }

  public markConnected(playerId: string): void {
    const player = this.players.find((p) => p.id === playerId);
    if (!player) return;
    if (!player.connected) {
      player.connected = true;
      if (this.activeTurn && (this.phase === 'ready' || this.phase === 'playing')) {
        this.ensureRolesAssignedForActiveTurn();
      }
      this.emitAndPersist(false);
    }
  }

  public markDisconnected(playerId: string): void {
    const player = this.players.find((p) => p.id === playerId);
    if (!player) return;
    player.connected = false;

    // Auto-pause if active narrator drops mid-turn!
    if (
      this.phase === 'playing' &&
      this.activeTurn &&
      !this.activeTurn.paused &&
      this.activeTurn.narratorPlayerId === playerId
    ) {
      this.pauseTurnInternal('narrator_disconnected');
      this.pushEvent('pause', 'Anlatıcı bağlantısı koptu!', {
        teamId: this.activeTurn.activeTeamId,
        sublabel: 'Süre otomatik duraklatıldı',
      });
    }

    this.emitAndPersist(true);
  }

  public leavePlayer(ctx: ViewerContext, targetPlayerId?: string): ActionResult {
    const idToRemove = targetPlayerId && this.isHostOrModerator(ctx)
      ? targetPlayerId
      : ctx.playerId;
    if (!idToRemove) return { ok: false, error: 'Oyuncu bulunamadı.' };

    const idx = this.players.findIndex((p) => p.id === idToRemove);
    if (idx === -1) return { ok: false, error: 'Oyuncu bulunamadı.' };

    const removed = this.players[idx];
    this.players.splice(idx, 1);

    if (this.activeTurn && this.phase === 'ready') {
      this.ensureRolesAssignedForActiveTurn();
    } else if (
      this.activeTurn &&
      this.phase === 'playing' &&
      removed.id === this.activeTurn.narratorPlayerId
    ) {
      this.pauseTurnInternal('narrator_disconnected');
      this.ensureRolesAssignedForActiveTurn();
    } else if (
      this.activeTurn &&
      removed.id === this.activeTurn.turnModeratorPlayerId
    ) {
      this.ensureRolesAssignedForActiveTurn();
    }

    this.emitAndPersist(true);
    return { ok: true };
  }

  public switchTeam(ctx: ViewerContext, targetTeamId: TeamId, targetPlayerId?: string): ActionResult {
    if (targetTeamId !== 'teamA' && targetTeamId !== 'teamB') {
      return { ok: false, error: 'Geçersiz takım.' };
    }
    const pid = targetPlayerId && this.isHostOrModerator(ctx) ? targetPlayerId : ctx.playerId;
    if (!pid) return { ok: false, error: 'Oyuncu bulunamadı.' };
    if (pid !== ctx.playerId && !this.isHostOrModerator(ctx)) {
      return { ok: false, error: 'Başka bir oyuncuyu taşıyamazsınız.' };
    }

    const player = this.players.find((p) => p.id === pid);
    if (!player) return { ok: false, error: 'Oyuncu bulunamadı.' };

    if (this.phase === 'playing') {
      return { ok: false, error: 'Tur devam ederken takım değiştirilemez.' };
    }

    player.teamId = targetTeamId;
    if (this.stats.byPlayer[player.id]) {
      this.stats.byPlayer[player.id].teamId = targetTeamId;
    }
    if (this.activeTurn && this.phase === 'ready') {
      this.ensureRolesAssignedForActiveTurn();
    }

    this.emitAndPersist(true);
    return { ok: true };
  }

  public updateProfile(ctx: ViewerContext, name?: string, avatar?: string): ActionResult {
    if (!ctx.playerId) return { ok: false, error: 'Oyuncu bulunamadı.' };
    const player = this.players.find((p) => p.id === ctx.playerId);
    if (!player) return { ok: false, error: 'Oyuncu bulunamadı.' };

    if (typeof name === 'string' && name.trim().length > 0) {
      player.name = name.trim().slice(0, 20);
    }
    if (typeof avatar === 'string' && avatar.trim().length > 0) {
      player.avatar = avatar.trim().slice(0, 8);
    }
    this.ensureStatsEntry(player);
    this.emitAndPersist(false);
    return { ok: true };
  }

  public updateTeamConfig(
    ctx: ViewerContext,
    teamId: TeamId,
    config: { name?: string; pawn?: PawnType },
  ): ActionResult {
    if (!this.isHostOrModerator(ctx)) {
      return { ok: false, error: 'Sadece moderatör takım ayarlarını değiştirebilir.' };
    }
    if (teamId !== 'teamA' && teamId !== 'teamB') {
      return { ok: false, error: 'Geçersiz takım.' };
    }
    const team = this.teams[teamId];
    if (typeof config.name === 'string' && config.name.trim().length > 0) {
      team.name = config.name.trim().slice(0, 24);
    }
    if (config.pawn && VALID_PAWNS.includes(config.pawn)) {
      team.pawn = config.pawn;
    }
    this.emitAndPersist(true);
    return { ok: true };
  }

  public randomizeTeams(ctx: ViewerContext): ActionResult {
    if (!this.isHostOrModerator(ctx)) {
      return { ok: false, error: 'Bu işlem sadece moderatör içindir.' };
    }
    if (this.phase !== 'lobby') {
      return { ok: false, error: 'Takımlar sadece lobide karıştırılabilir.' };
    }
    const shuffled = shuffle(this.players);
    shuffled.forEach((p, idx) => {
      p.teamId = idx % 2 === 0 ? 'teamA' : 'teamB';
      if (this.stats.byPlayer[p.id]) {
        this.stats.byPlayer[p.id].teamId = p.teamId;
      }
    });
    this.pushEvent('info', 'Takımlar rastgele dağıtıldı!');
    this.emitAndPersist(true);
    return { ok: true };
  }

  public updateSettings(ctx: ViewerContext, partial: Partial<GameSettings>): ActionResult {
    if (!this.isHostOrModerator(ctx)) {
      return { ok: false, error: 'Bu işlem sadece moderatör içindir.' };
    }
    if (typeof partial.turnDuration === 'number') {
      this.settings.turnDuration = clamp(Math.round(partial.turnDuration), 30, 180);
    }
    if (typeof partial.passLimit === 'number') {
      this.settings.passLimit = clamp(Math.round(partial.passLimit), 0, 10);
    }
    if (typeof partial.targetScore === 'number') {
      this.settings.targetScore = clamp(Math.round(partial.targetScore), 10, 60);
    }
    if (typeof partial.tabooPenalty === 'number') {
      this.settings.tabooPenalty = clamp(Math.round(partial.tabooPenalty), 0, 3);
    }
    if (typeof partial.specialTilesEnabled === 'boolean') {
      this.settings.specialTilesEnabled = partial.specialTilesEnabled;
    }
    if (typeof partial.chaosModeEnabled === 'boolean') {
      this.settings.chaosModeEnabled = partial.chaosModeEnabled;
    }
    if (typeof partial.headbandOnlyMode === 'boolean') {
      this.settings.headbandOnlyMode = partial.headbandOnlyMode;
    }
    if (
      typeof partial.hardFunnyDeckEnabled === 'boolean' &&
      partial.hardFunnyDeckEnabled !== this.settings.hardFunnyDeckEnabled
    ) {
      this.settings.hardFunnyDeckEnabled = partial.hardFunnyDeckEnabled;
      const hfIds = this.cardStore.getHardFunnyIds();
      if (!this.settings.hardFunnyDeckEnabled) {
        this.deckIds = this.deckIds.filter((id) => !hfIds.has(id));
        this.ensureDeckHasCards();
      } else if (this.phase === 'lobby') {
        this.refillDeck();
      } else {
        const present = new Set(this.deckIds);
        for (const id of shuffle(Array.from(hfIds))) {
          if (!present.has(id)) {
            const pos = Math.floor(Math.random() * (this.deckIds.length + 1));
            this.deckIds.splice(pos, 0, id);
          }
        }
      }
    }

    this.specialTiles = this.settings.specialTilesEnabled
      ? computeSpecialTiles(this.settings.targetScore, this.settings.headbandOnlyMode)
      : [];

    // Update current ready turn preview duration/mode if still in ready state
    if (this.phase === 'ready' && this.activeTurn) {
      if (this.settings.headbandOnlyMode) {
        this.activeTurn.activeSpecial = 'headband';
        this.activeTurn.pointsPerCorrect = 1;
      } else if (this.activeTurn.activeSpecial === 'headband' && !this.settings.specialTilesEnabled) {
        this.activeTurn.activeSpecial = null;
        this.activeTurn.pointsPerCorrect = 1;
      }
      const extraSec = this.activeTurn.activeSpecial === 'extra_time' ? 20 : 0;
      this.activeTurn.durationSec = this.settings.turnDuration + extraSec;
      this.activeTurn.remainingMs = this.activeTurn.durationSec * 1000;
      this.activeTurn.passLimit = this.settings.passLimit;
    }

    this.emitAndPersist(true);
    return { ok: true };
  }

  // ---- Game Lifecycle ----

  public startGame(ctx: ViewerContext): ActionResult {
    if (!this.isHostOrModerator(ctx)) {
      return { ok: false, error: 'Oyunu sadece ana bilgisayar veya moderatör başlatabilir.' };
    }
    if (this.getTeamPlayers('teamA').length === 0 || this.getTeamPlayers('teamB').length === 0) {
      return { ok: false, error: 'Her iki grupta da en az 1 oyuncu (telefon) olmalı.' };
    }

    this.clearTimers();
    this.teams.teamA.score = 0;
    this.teams.teamA.narratorIndex = 0;
    this.teams.teamA.moderatorIndex = 0;
    this.teams.teamA.pendingSpecial = null;
    this.teams.teamA.chaosCooldownTurns = 0;
    this.teams.teamA.shieldCooldownTurns = 0;

    this.teams.teamB.score = 0;
    this.teams.teamB.narratorIndex = 0;
    this.teams.teamB.moderatorIndex = 0;
    this.teams.teamB.pendingSpecial = null;
    this.teams.teamB.chaosCooldownTurns = 0;
    this.teams.teamB.shieldCooldownTurns = 0;

    this.specialTiles = this.settings.specialTilesEnabled
      ? computeSpecialTiles(this.settings.targetScore, this.settings.headbandOnlyMode)
      : [];

    this.stats = emptyStats();
    this.players.forEach((p) => this.ensureStatsEntry(p));
    this.awards = [];
    this.winnerTeamId = null;
    this.turnSummary = null;
    this.victoryBackup = null;
    this.statsBeforeCurrentTurn = null;
    this.nextActiveTeamId = 'teamA';
    this.turnCounter = 0;
    this.refillDeck();
    this.refillHeadbandDeck();

    this.prepareNextTurn();
    this.pushEvent(
      'turn_start',
      this.settings.headbandOnlyMode ? '🎩 Alın Bandı Başladı!' : 'Oyun Başladı! 🎄',
      {
        teamId: this.activeTurn!.activeTeamId,
        sublabel: `${this.teams[this.activeTurn!.activeTeamId].name} başlıyor`,
      },
    );
    this.emitAndPersist(true);
    return { ok: true };
  }

  private prepareNextTurn(): void {
    const teamId = this.nextActiveTeamId;
    const oppTeamId = opposingTeam(teamId);
    const activeTeam = this.teams[teamId];

    const tileSpecial = this.settings.specialTilesEnabled ? activeTeam.pendingSpecial : null;
    activeTeam.pendingSpecial = null;

    const special: SpecialTileType | null = this.settings.headbandOnlyMode ? 'headband' : tileSpecial;
    if (special === 'headband') {
      if (this.headbandDeckIds.length === 0) this.refillHeadbandDeck();
      prefetchHeadbandPortraits(this.headbandDeckIds.slice(0, 3));
    }

    const narrator = this.pickRolePlayer(teamId, 'narratorIndex');
    const moderator = this.pickRolePlayer(oppTeamId, 'moderatorIndex');

    const extraSeconds = tileSpecial === 'extra_time' ? 20 : 0;
    const pointsPerCorrect = this.settings.headbandOnlyMode
      ? tileSpecial === 'double_points'
        ? 2
        : 1
      : special && SPECIAL_TILE_META[special]
        ? SPECIAL_TILE_META[special].pointsPerCorrect
        : 1;
    const durationSec = this.settings.turnDuration + extraSeconds;

    this.turnCounter++;
    this.activeTurn = {
      turnNumber: this.turnCounter,
      activeTeamId: teamId,
      opposingTeamId: oppTeamId,
      narratorPlayerId: narrator?.id ?? null,
      turnModeratorPlayerId: moderator?.id ?? null,
      activeSpecial: special,
      turnStartScore: activeTeam.score,
      durationSec,
      remainingMs: durationSec * 1000,
      endsAt: null,
      countdownEndsAt: null,
      paused: false,
      pauseReason: null,
      passesUsed: 0,
      passLimit: this.settings.passLimit,
      pointsPerCorrect,
      comboCount: 0,
      sabotageUsedThisTurn: false,
      shieldUsedThisTurn: false,
      activeSabotage: null,
      cardsPlayed: [],
      activeCard: null,
    };

    this.turnSummary = null;
    this.statsBeforeCurrentTurn = null;
    this.phase = 'ready';
  }

  public startTurn(ctx: ViewerContext): ActionResult {
    if (this.phase !== 'ready' || !this.activeTurn) {
      return { ok: false, error: 'Şu anda tur başlatılamaz.' };
    }
    if (!this.isHostOrModerator(ctx) && !this.isActiveTurnModerator(ctx)) {
      return {
        ok: false,
        error: 'Turu sadece karşı gruptaki Tur Moderatörü veya PC yöneticisi başlatabilir.',
      };
    }

    this.clearTimers();
    this.ensureRolesAssignedForActiveTurn();
    this.statsBeforeCurrentTurn = cloneStats(this.stats);
    this.victoryBackup = null;

    this.phase = 'countdown';
    this.activeTurn.countdownEndsAt = Date.now() + COUNTDOWN_MS;
    this.activeTurn.paused = false;
    this.activeTurn.pauseReason = null;

    this.pushEvent('turn_start', 'Hazır Olun!', {
      teamId: this.activeTurn.activeTeamId,
      sublabel: this.activeTurn.activeSpecial
        ? `${SPECIAL_TILE_META[this.activeTurn.activeSpecial].emoji} ${SPECIAL_TILE_META[this.activeTurn.activeSpecial].title}`
        : this.teams[this.activeTurn.activeTeamId].name,
    });

    this.emitAndPersist(true);

    this.countdownTimer = setTimeout(() => {
      this.countdownTimer = null;
      this.beginActivePlaying();
    }, COUNTDOWN_MS);

    return { ok: true };
  }

  private beginActivePlaying(): void {
    if (this.phase !== 'countdown' || !this.activeTurn) return;

    this.phase = 'playing';
    this.activeTurn.countdownEndsAt = null;
    this.activeTurn.remainingMs = this.activeTurn.durationSec * 1000;
    this.activeTurn.endsAt = Date.now() + this.activeTurn.remainingMs;
    this.activeTurn.paused = false;
    this.activeTurn.pauseReason = null;
    this.activeTurn.activeCard = this.drawCardForActiveTurn();

    this.scheduleTurnEndTimer(this.activeTurn.remainingMs);
    this.emitAndPersist(true);
  }

  private scheduleTurnEndTimer(ms: number): void {
    if (this.turnEndTimer) {
      clearTimeout(this.turnEndTimer);
      this.turnEndTimer = null;
    }
    this.turnEndTimer = setTimeout(() => {
      this.turnEndTimer = null;
      this.finishTurn('time_up');
    }, Math.max(0, ms));
  }

  public scoreAction(ctx: ViewerContext, outcome: CardOutcome): ActionResult {
    if (this.phase !== 'playing' || !this.activeTurn || !this.activeTurn.activeCard) {
      return { ok: false, error: 'Aktif kart yok.' };
    }
    if (this.activeTurn.paused) {
      return { ok: false, error: 'Oyun duraklatılmış durumda.' };
    }

    // Strict Authorization Matrix!
    const isMod = this.isHostOrModerator(ctx) || this.isActiveTurnModerator(ctx);
    const isNarrator = this.isActiveNarrator(ctx);
    const isHeadband = this.activeTurn.activeSpecial === 'headband';

    if (outcome === 'pass') {
      if (!isMod && !isNarrator) {
        return { ok: false, error: 'Pas hakkını sadece Anlatıcı veya Tur Moderatörü kullanabilir.' };
      }
      if (this.activeTurn.passesUsed >= this.activeTurn.passLimit) {
        return { ok: false, error: 'Pas hakkı bitti!' };
      }
    } else if (outcome === 'correct') {
      if (!isMod && !(isHeadband && isNarrator)) {
        return {
          ok: false,
          error: isHeadband
            ? 'Doğru kararını sadece Tahminci veya karşı gruptaki Tur Moderatörü verebilir.'
            : 'Doğru / Tabu kararını sadece karşı gruptaki Tur Moderatörü verebilir.',
        };
      }
    } else if (outcome === 'taboo') {
      if (isHeadband) {
        return { ok: false, error: 'Alın Bandı turunda yasaklı kelime yok — serbest anlatım!' };
      }
      if (!isMod) {
        return {
          ok: false,
          error: 'Doğru / Tabu kararını sadece karşı gruptaki Tur Moderatörü verebilir.',
        };
      }
    } else {
      return { ok: false, error: 'Geçersiz hamle.' };
    }

    const now = Date.now();
    if (now - this.lastScoreActionAt < DOUBLE_TAP_GUARD_MS) {
      return { ok: false, error: 'Çok hızlı basıldı.' };
    }
    this.lastScoreActionAt = now;

    const team = this.teams[this.activeTurn.activeTeamId];
    const currentCard = this.activeTurn.activeCard;
    const preScore = team.score;
    let deltaApplied = 0;

    if (outcome === 'correct') {
      const nextScore = clamp(team.score + this.activeTurn.pointsPerCorrect, 0, this.settings.targetScore);
      deltaApplied = nextScore - team.score;
      team.score = nextScore;
    } else if (outcome === 'taboo') {
      const nextScore = clamp(team.score - this.settings.tabooPenalty, 0, this.settings.targetScore);
      deltaApplied = nextScore - team.score;
      team.score = nextScore;
    } else if (outcome === 'pass') {
      this.activeTurn.passesUsed++;
      deltaApplied = 0;
    }

    const record: TurnCardRecord = {
      recordId: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      card: currentCard,
      outcome,
      deltaApplied,
      timestamp: now,
      actedBy: ctx.playerId || 'host',
    };

    this.activeTurn.cardsPlayed.push(record);

    if (outcome === 'correct') {
      this.activeTurn.comboCount++;
      const combo = this.activeTurn.comboCount;
      const comboSub =
        combo >= 7
          ? `⚡ EFSANE SERİ! x${combo}`
          : combo >= 5
            ? `🔥🔥 YANIYOR! x${combo}`
            : combo >= 3
              ? `🔥 ${combo}'LÜ SERİ!`
              : undefined;
      this.pushEvent(
        'correct',
        deltaApplied > 1 ? `+${deltaApplied} SÜPER!` : `+${deltaApplied} DOĞRU!`,
        { teamId: team.id, delta: deltaApplied, sublabel: comboSub },
      );
    } else if (outcome === 'taboo') {
      this.activeTurn.comboCount = 0;
      this.pushEvent(
        'taboo',
        deltaApplied < 0 ? `${deltaApplied} TABU!` : 'TABU!',
        { teamId: team.id, delta: deltaApplied },
      );
    } else {
      this.activeTurn.comboCount = 0;
      this.pushEvent('pass', 'PAS', {
        teamId: team.id,
        delta: 0,
        sublabel: `Kalan pas: ${this.activeTurn.passLimit - this.activeTurn.passesUsed}`,
      });
    }

    // Check Instant Victory!
    if (outcome === 'correct' && team.score >= this.settings.targetScore) {
      const remaining = this.computeRemainingMs();
      this.activeTurn.remainingMs = remaining;
      this.activeTurn.endsAt = null;
      this.clearTimers();

      // Save full backup so "Son Hamleyi Geri Al (İtiraz)" works seamlessly!
      this.victoryBackup = {
        preWinTeamScore: preScore,
        preWinTurn: {
          ...this.activeTurn,
          cardsPlayed: [...this.activeTurn.cardsPlayed.slice(0, -1)],
        },
        preWinStats: cloneStats(this.stats),
        preWinRecordCount: this.activeTurn.cardsPlayed.length - 1,
        winnerTeamId: team.id,
        winCardRecord: record,
      };

      this.finalizeStatsForCompletedTurn(this.activeTurn);
      this.winnerTeamId = team.id;
      this.awards = this.computeAwards();
      this.phase = 'finished';
      this.activeTurn.activeCard = null;

      this.pushEvent('victory', `${team.name} KAZANDI! 🎉`, {
        teamId: team.id,
        sublabel: `${this.settings.targetScore}. kareye ulaşıldı!`,
      });
      this.onVictory?.({
        winnerTeamId: team.id,
        winnerTeamName: team.name,
        turnCounter: this.turnCounter,
        players: this.players.map((p) => ({ ...p })),
        awards: [...this.awards],
      });
      this.emitAndPersist(true);
      return { ok: true };
    }

    // Draw next card immediately
    this.activeTurn.activeCard = this.drawCardForActiveTurn();
    this.emitAndPersist(true);
    return { ok: true };
  }

  public pauseTurn(ctx: ViewerContext): ActionResult {
    if (this.phase !== 'playing' || !this.activeTurn) {
      return { ok: false, error: 'Duraklatılacak aktif tur yok.' };
    }
    if (!this.isHostOrModerator(ctx) && !this.isActiveTurnModerator(ctx)) {
      return { ok: false, error: 'Turu sadece Tur Moderatörü veya PC yöneticisi duraklatabilir.' };
    }
    if (this.activeTurn.paused) return { ok: true };

    this.pauseTurnInternal('manual');
    this.pushEvent('pause', 'Oyun Duraklatıldı', { teamId: this.activeTurn.activeTeamId });
    this.emitAndPersist(true);
    return { ok: true };
  }

  private pauseTurnInternal(reason: PauseReason): void {
    if (!this.activeTurn) return;
    this.activeTurn.remainingMs = this.computeRemainingMs();
    this.activeTurn.endsAt = null;
    this.activeTurn.paused = true;
    this.activeTurn.pauseReason = reason;
    if (this.activeTurn.activeSabotage) {
      const rem =
        this.activeTurn.activeSabotage.endsAt !== null
          ? Math.max(0, this.activeTurn.activeSabotage.endsAt - Date.now())
          : Math.max(0, this.activeTurn.activeSabotage.remainingMs);
      if (rem <= 0) {
        this.activeTurn.activeSabotage = null;
      } else {
        this.activeTurn.activeSabotage.remainingMs = rem;
        this.activeTurn.activeSabotage.endsAt = null;
      }
    }
    this.clearTimers();
  }

  public resumeTurn(ctx: ViewerContext): ActionResult {
    if (this.phase !== 'playing' || !this.activeTurn) {
      return { ok: false, error: 'Devam edilecek tur yok.' };
    }
    if (!this.isHostOrModerator(ctx) && !this.isActiveTurnModerator(ctx)) {
      return { ok: false, error: 'Turu sadece Tur Moderatörü veya PC yöneticisi devam ettirebilir.' };
    }
    if (!this.activeTurn.paused) return { ok: true };

    this.activeTurn.paused = false;
    this.activeTurn.pauseReason = null;
    this.activeTurn.remainingMs = Math.max(1000, this.activeTurn.remainingMs);
    this.activeTurn.endsAt = Date.now() + this.activeTurn.remainingMs;
    this.scheduleTurnEndTimer(this.activeTurn.remainingMs);

    if (this.activeTurn.activeSabotage && this.activeTurn.activeSabotage.remainingMs > 0) {
      this.activeTurn.activeSabotage.endsAt =
        Date.now() + this.activeTurn.activeSabotage.remainingMs;
      this.scheduleSabotageClear(this.activeTurn.activeSabotage.remainingMs);
    }

    this.pushEvent('resume', 'Devam!', { teamId: this.activeTurn.activeTeamId });
    this.emitAndPersist(true);
    return { ok: true };
  }

  public triggerSabotage(ctx: ViewerContext, type: SabotageType): ActionResult {
    if (!this.settings.chaosModeEnabled) {
      return { ok: false, error: 'Kaos Parti Modu kapalı.' };
    }
    if (this.phase !== 'playing' || !this.activeTurn) {
      return { ok: false, error: 'Sabotaj sadece aktif tur sırasında atılabilir.' };
    }
    if (this.activeTurn.paused) {
      return { ok: false, error: 'Oyun duraklatılmışken sabotaj atılamaz.' };
    }
    if (this.activeTurn.activeSpecial === 'headband') {
      return { ok: false, error: 'Alın Bandı turunda sabotaj atılamaz — kamerayı açıp fotoğraf çek!' };
    }
    if (type !== 'freeze' && type !== 'flip' && type !== 'storm' && type !== 'blackout') {
      return { ok: false, error: 'Geçersiz sabotaj.' };
    }

    const sender = this.getPlayerById(ctx.playerId);
    const isOpposingPlayer = sender !== null && sender.teamId === this.activeTurn.opposingTeamId;
    if (!isOpposingPlayer && !this.isHostOrModerator(ctx)) {
      return { ok: false, error: 'Sabotajı sadece karşı grup atabilir!' };
    }
    if (this.activeTurn.sabotageUsedThisTurn) {
      return { ok: false, error: 'Bu turda zaten sabotaj kullanıldı!' };
    }

    const oppTeam = this.teams[this.activeTurn.opposingTeamId];
    if (oppTeam.chaosCooldownTurns > 0) {
      return { ok: false, error: 'Sabotaj şarj oluyor (sonraki savunma turunda hazır)!' };
    }

    const meta = SABOTAGE_META[type];
    const now = Date.now();
    oppTeam.chaosCooldownTurns = 1;
    this.activeTurn.sabotageUsedThisTurn = true;
    this.activeTurn.activeSabotage = {
      id: `${now}-${Math.random().toString(36).slice(2, 7)}`,
      type,
      triggeredByPlayerId: sender?.id ?? null,
      triggeredByName: sender?.name ?? 'Moderatör',
      triggeredByAvatar: sender?.avatar ?? '🎭',
      startedAt: now,
      endsAt: now + meta.durationMs,
      durationMs: meta.durationMs,
      remainingMs: meta.durationMs,
    };

    this.scheduleSabotageClear(meta.durationMs);
    this.pushEvent(
      'sabotage',
      `${meta.emoji} ${sender ? `${sender.avatar} ${sender.name}` : 'Moderatör'} ${meta.shortLabel}!`,
      {
        teamId: this.activeTurn.activeTeamId,
        sublabel: meta.title,
      },
    );
    this.emitAndPersist(true);
    return { ok: true };
  }

  public triggerShield(ctx: ViewerContext): ActionResult {
    if (!this.settings.chaosModeEnabled) {
      return { ok: false, error: 'Kaos Parti Modu kapalı.' };
    }
    if (this.phase !== 'playing' || !this.activeTurn) {
      return { ok: false, error: 'Kalkan sadece aktif tur sırasında kullanılabilir.' };
    }
    if (this.activeTurn.paused) {
      return { ok: false, error: 'Oyun duraklatılmışken kalkan kullanılamaz.' };
    }
    if (!this.activeTurn.activeSabotage) {
      return { ok: false, error: 'Şu anda engellenecek aktif bir sabotaj yok!' };
    }

    const sender = this.getPlayerById(ctx.playerId);
    const isActiveTeamMember = sender !== null && sender.teamId === this.activeTurn.activeTeamId;
    if (!isActiveTeamMember && !this.isHostOrModerator(ctx)) {
      return { ok: false, error: 'Kalkanı sadece anlatan grup kullanabilir!' };
    }

    const activeTeam = this.teams[this.activeTurn.activeTeamId];
    if (activeTeam.shieldCooldownTurns > 0) {
      return {
        ok: false,
        error: `Kalkan şarj oluyor (${activeTeam.shieldCooldownTurns} tur sonra hazır)!`,
      };
    }

    if (this.sabotageTimer) {
      clearTimeout(this.sabotageTimer);
      this.sabotageTimer = null;
    }
    const blockedType = this.activeTurn.activeSabotage.type;
    this.activeTurn.activeSabotage = null;
    this.activeTurn.shieldUsedThisTurn = true;
    activeTeam.shieldCooldownTurns = 2;

    this.pushEvent(
      'shield',
      `🛡️ ${sender ? `${sender.avatar} ${sender.name}` : 'Takım'} KALKAN!`,
      {
        teamId: activeTeam.id,
        sublabel: `${SABOTAGE_META[blockedType].title} engellendi!`,
      },
    );
    this.emitAndPersist(true);
    return { ok: true };
  }

  public endTurnNow(ctx: ViewerContext): ActionResult {
    if (this.phase !== 'playing' || !this.activeTurn) {
      return { ok: false, error: 'Bitirilecek aktif tur yok.' };
    }
    if (!this.isHostOrModerator(ctx) && !this.isActiveTurnModerator(ctx)) {
      return { ok: false, error: 'Bu işlem sadece Tur Moderatörü veya PC yöneticisi içindir.' };
    }
    this.finishTurn('manual_end');
    return { ok: true };
  }

  public undoLastAction(ctx: ViewerContext): ActionResult {
    if (this.phase !== 'playing' || !this.activeTurn) {
      return { ok: false, error: 'Geri alınacak hamle yok.' };
    }
    if (!this.isHostOrModerator(ctx) && !this.isActiveTurnModerator(ctx)) {
      return { ok: false, error: 'Geri alma yetkisi sadece Tur Moderatörü veya PC yöneticisindedir.' };
    }
    if (this.activeTurn.cardsPlayed.length === 0) {
      return { ok: false, error: 'Bu turda henüz hamle yapılmadı.' };
    }

    const last = this.activeTurn.cardsPlayed.pop()!;
    const team = this.teams[this.activeTurn.activeTeamId];
    team.score = clamp(team.score - last.deltaApplied, 0, this.settings.targetScore);

    if (last.outcome === 'pass' && this.activeTurn.passesUsed > 0) {
      this.activeTurn.passesUsed--;
    }

    // Put current card back on top of deck so we don't lose it, and restore the undone card
    if (this.activeTurn.activeCard) {
      this.deckIds.unshift(this.activeTurn.activeCard.id);
    }
    this.activeTurn.activeCard = last.card;
    this.activeTurn.comboCount = this.computeTrailingCombo(this.activeTurn.cardsPlayed);

    this.pushEvent('undo', 'Son Hamle Geri Alındı', {
      teamId: team.id,
      sublabel: `"${last.card.word}"`,
    });
    this.emitAndPersist(true);
    return { ok: true };
  }

  private finishTurn(reason: 'time_up' | 'manual_end'): void {
    if (!this.activeTurn) return;
    this.clearTimers();

    const turn = this.activeTurn;
    turn.remainingMs = 0;
    turn.endsAt = null;
    turn.paused = false;
    turn.pauseReason = null;
    turn.activeCard = null;
    turn.activeSabotage = null;

    const team = this.teams[turn.activeTeamId];
    // Recharge defending team's chaos sabotage if they didn't use one this turn
    const oppTeam = this.teams[turn.opposingTeamId];
    if (!turn.sabotageUsedThisTurn && oppTeam.chaosCooldownTurns > 0) {
      oppTeam.chaosCooldownTurns = Math.max(0, oppTeam.chaosCooldownTurns - 1);
    }
    // Recharge active team's shield if they didn't use it this turn
    if (!turn.shieldUsedThisTurn && team.shieldCooldownTurns > 0) {
      team.shieldCooldownTurns = Math.max(0, team.shieldCooldownTurns - 1);
    }
    const correctCount = turn.cardsPlayed.filter((c) => c.outcome === 'correct').length;
    const tabooCount = turn.cardsPlayed.filter((c) => c.outcome === 'taboo').length;
    const passCount = turn.cardsPlayed.filter((c) => c.outcome === 'pass').length;
    const triggeredSpecial = this.getSpecialTileAt(team.score);
    team.pendingSpecial = triggeredSpecial;

    this.turnSummary = {
      turnNumber: turn.turnNumber,
      teamId: turn.activeTeamId,
      opposingTeamId: turn.opposingTeamId,
      narratorPlayerId: turn.narratorPlayerId,
      turnModeratorPlayerId: turn.turnModeratorPlayerId,
      activeSpecial: turn.activeSpecial,
      turnStartScore: turn.turnStartScore,
      endScore: team.score,
      pointsPerCorrect: turn.pointsPerCorrect,
      tabooPenalty: this.settings.tabooPenalty,
      correctCount,
      tabooCount,
      passCount,
      deltaTotal: team.score - turn.turnStartScore,
      triggeredSpecial,
      cards: [...turn.cardsPlayed],
      reason,
    };

    this.finalizeStatsForCompletedTurn(turn);
    this.phase = 'turn_summary';

    // Advance rotation indices for next turn
    const activeCount = Math.max(1, this.getOrderedTeamPlayersForRole(turn.activeTeamId).length);
    const oppCount = Math.max(1, this.getOrderedTeamPlayersForRole(turn.opposingTeamId).length);
    this.teams[turn.activeTeamId].narratorIndex =
      (this.teams[turn.activeTeamId].narratorIndex + 1) % activeCount;
    this.teams[turn.opposingTeamId].moderatorIndex =
      (this.teams[turn.opposingTeamId].moderatorIndex + 1) % oppCount;
    this.nextActiveTeamId = turn.opposingTeamId;

    this.pushEvent(
      triggeredSpecial ? 'special_triggered' : 'turn_end',
      triggeredSpecial
        ? `${SPECIAL_TILE_META[triggeredSpecial].emoji} ${SPECIAL_TILE_META[triggeredSpecial].title}!`
        : 'Süre Doldu!',
      {
        teamId: team.id,
        sublabel: triggeredSpecial
          ? `Sonraki turda: ${SPECIAL_TILE_META[triggeredSpecial].shortLabel}`
          : `${correctCount} Doğru · ${tabooCount} Tabu · ${passCount} Pas`,
      },
    );

    this.emitAndPersist(true);
  }

  public editTurnSummaryCard(
    ctx: ViewerContext,
    recordId: string,
    newOutcome: CardOutcome,
  ): ActionResult {
    if (this.phase !== 'turn_summary' || !this.turnSummary) {
      return { ok: false, error: 'Düzenlenecek tur özeti yok.' };
    }
    const isSummaryMod =
      ctx.playerId !== null && ctx.playerId === this.turnSummary.turnModeratorPlayerId;
    if (!this.isHostOrModerator(ctx) && !isSummaryMod) {
      return {
        ok: false,
        error: 'Tur özetini sadece Tur Moderatörü veya PC yöneticisi düzenleyebilir.',
      };
    }
    if (newOutcome !== 'correct' && newOutcome !== 'taboo' && newOutcome !== 'pass') {
      return { ok: false, error: 'Geçersiz sonuç.' };
    }

    const summary = this.turnSummary;
    const cardRecord = summary.cards.find((c) => c.recordId === recordId);
    if (!cardRecord) return { ok: false, error: 'Kart bulunamadı.' };

    cardRecord.outcome = newOutcome;

    // Deterministic score recalculation from turnStartScore!
    let score = summary.turnStartScore;
    let correctCount = 0;
    let tabooCount = 0;
    let passCount = 0;

    for (const rec of summary.cards) {
      const prev = score;
      if (rec.outcome === 'correct') {
        score = clamp(score + summary.pointsPerCorrect, 0, this.settings.targetScore);
        correctCount++;
      } else if (rec.outcome === 'taboo') {
        score = clamp(score - summary.tabooPenalty, 0, this.settings.targetScore);
        tabooCount++;
      } else {
        passCount++;
      }
      rec.deltaApplied = score - prev;
    }

    const team = this.teams[summary.teamId];
    team.score = score;

    summary.endScore = score;
    summary.correctCount = correctCount;
    summary.tabooCount = tabooCount;
    summary.passCount = passCount;
    summary.deltaTotal = score - summary.turnStartScore;

    const triggered = this.getSpecialTileAt(score);
    summary.triggeredSpecial = triggered;
    team.pendingSpecial = triggered;

    // Recompute stats accurately from statsBeforeCurrentTurn
    if (this.statsBeforeCurrentTurn) {
      this.stats = cloneStats(this.statsBeforeCurrentTurn);
      this.applyTurnToStats(
        summary.teamId,
        summary.narratorPlayerId,
        summary.turnNumber,
        summary.deltaTotal,
        summary.cards,
      );
    }

    // Did edit push the team to targetScore? Trigger Instant Victory!
    if (score >= this.settings.targetScore) {
      this.winnerTeamId = team.id;
      this.awards = this.computeAwards();
      this.phase = 'finished';
      this.victoryBackup = null;
      this.pushEvent('victory', `${team.name} KAZANDI! 🎉`, {
        teamId: team.id,
        sublabel: 'İtiraz düzeltmesi sonrası hedefe ulaşıldı',
      });
      this.onVictory?.({
        winnerTeamId: team.id,
        winnerTeamName: team.name,
        turnCounter: this.turnCounter,
        players: this.players.map((p) => ({ ...p })),
        awards: [...this.awards],
      });
    } else {
      this.pushEvent('undo', 'Tur Özeti Güncellendi', {
        teamId: team.id,
        sublabel: `Yeni skor: ${score}`,
      });
    }

    this.emitAndPersist(true);
    return { ok: true };
  }

  public nextTurn(ctx: ViewerContext): ActionResult {
    if (this.phase !== 'turn_summary') {
      return { ok: false, error: 'Özet ekranında değilsiniz.' };
    }
    const isSummaryMod =
      this.turnSummary !== null &&
      ctx.playerId !== null &&
      ctx.playerId === this.turnSummary.turnModeratorPlayerId;
    if (!this.isHostOrModerator(ctx) && !isSummaryMod) {
      return {
        ok: false,
        error: 'Sonraki tura sadece Tur Moderatörü veya PC yöneticisi geçebilir.',
      };
    }

    this.prepareNextTurn();
    this.pushEvent('turn_start', `Sıra: ${this.teams[this.activeTurn!.activeTeamId].name}`, {
      teamId: this.activeTurn!.activeTeamId,
      sublabel: this.activeTurn!.activeSpecial
        ? `${SPECIAL_TILE_META[this.activeTurn!.activeSpecial].emoji} ${SPECIAL_TILE_META[this.activeTurn!.activeSpecial].title} aktif!`
        : undefined,
    });
    this.emitAndPersist(true);
    return { ok: true };
  }

  public undoVictory(ctx: ViewerContext): ActionResult {
    if (this.phase !== 'finished' || !this.victoryBackup) {
      return { ok: false, error: 'Geri alınabilecek zafer hamlesi yok.' };
    }
    if (!this.isHostOrModerator(ctx) && !this.isActiveTurnModerator(ctx)) {
      return { ok: false, error: 'Bu işlem sadece Tur Moderatörü veya PC yöneticisi içindir.' };
    }

    const backup = this.victoryBackup;
    this.victoryBackup = null;

    this.teams[backup.winnerTeamId].score = backup.preWinTeamScore;
    this.stats = cloneStats(backup.preWinStats);
    this.winnerTeamId = null;
    this.awards = [];

    // Restore paused turn with the disputed winning card active again so moderator can re-score it!
    this.activeTurn = {
      ...backup.preWinTurn,
      activeCard: backup.winCardRecord.card,
      paused: true,
      pauseReason: 'manual',
      endsAt: null,
      remainingMs: Math.max(5000, backup.preWinTurn.remainingMs),
    };
    this.phase = 'playing';

    this.pushEvent('undo', 'Son Hamle İptal Edildi!', {
      teamId: backup.winnerTeamId,
      sublabel: `"${backup.winCardRecord.card.word}" yeniden değerlendirilebilir`,
    });
    this.emitAndPersist(true);
    return { ok: true };
  }

  // ---- Role Selection / Transfer ----

  public setNarrator(ctx: ViewerContext, playerId: string): ActionResult {
    if (!this.activeTurn) return { ok: false, error: 'Aktif tur yok.' };
    if (!this.isHostOrModerator(ctx) && !this.isActiveTurnModerator(ctx)) {
      return { ok: false, error: 'Anlatıcıyı sadece moderatör değiştirebilir.' };
    }
    const target = this.players.find((p) => p.id === playerId);
    if (!target || target.teamId !== this.activeTurn.activeTeamId) {
      return { ok: false, error: 'Anlatıcı aktif gruptan olmalıdır.' };
    }
    this.activeTurn.narratorPlayerId = target.id;
    this.pushEvent('role_change', `Yeni Anlatıcı: ${target.avatar} ${target.name}`, {
      teamId: target.teamId,
    });
    this.emitAndPersist(true);
    return { ok: true };
  }

  public setTurnModerator(ctx: ViewerContext, playerId: string): ActionResult {
    if (this.phase === 'turn_summary' && this.turnSummary) {
      const isCurrentMod = ctx.playerId === this.turnSummary.turnModeratorPlayerId;
      if (!this.isHostOrModerator(ctx) && !isCurrentMod) {
        return { ok: false, error: 'Moderatörlüğü sadece mevcut moderatör veya PC yöneticisi devredebilir.' };
      }
      const target = this.players.find((p) => p.id === playerId);
      if (!target || target.teamId !== this.turnSummary.opposingTeamId) {
        return { ok: false, error: 'Tur Moderatörü karşı gruptan olmalıdır.' };
      }
      this.turnSummary.turnModeratorPlayerId = target.id;
      if (this.activeTurn) this.activeTurn.turnModeratorPlayerId = target.id;
      this.pushEvent('role_change', `Tur Moderatörü: ${target.avatar} ${target.name}`, {
        teamId: target.teamId,
      });
      this.emitAndPersist(true);
      return { ok: true };
    }

    if (!this.activeTurn) return { ok: false, error: 'Aktif tur yok.' };
    const isCurrentMod = this.isActiveTurnModerator(ctx);
    if (!this.isHostOrModerator(ctx) && !isCurrentMod) {
      return { ok: false, error: 'Moderatörlüğü sadece mevcut moderatör veya PC yöneticisi devredebilir.' };
    }
    const target = this.players.find((p) => p.id === playerId);
    if (!target || target.teamId !== this.activeTurn.opposingTeamId) {
      return { ok: false, error: 'Tur Moderatörü karşı gruptan olmalıdır.' };
    }
    this.activeTurn.turnModeratorPlayerId = target.id;
    this.pushEvent('role_change', `Tur Moderatörü: ${target.avatar} ${target.name}`, {
      teamId: target.teamId,
    });
    this.emitAndPersist(true);
    return { ok: true };
  }

  public claimTurnModerator(ctx: ViewerContext): ActionResult {
    if (!ctx.playerId) return { ok: false, error: 'Oyuncu bulunamadı.' };
    const player = this.players.find((p) => p.id === ctx.playerId);
    if (!player) return { ok: false, error: 'Oyuncu bulunamadı.' };

    if (this.phase === 'turn_summary' && this.turnSummary) {
      if (player.teamId !== this.turnSummary.opposingTeamId) {
        return { ok: false, error: 'Sadece karşı gruptaki oyuncular moderatörlük alabilir.' };
      }
      this.turnSummary.turnModeratorPlayerId = player.id;
      if (this.activeTurn) this.activeTurn.turnModeratorPlayerId = player.id;
      this.pushEvent('role_change', `Tur Moderatörü: ${player.avatar} ${player.name}`, {
        teamId: player.teamId,
      });
      this.emitAndPersist(true);
      return { ok: true };
    }

    if (!this.activeTurn) return { ok: false, error: 'Aktif tur yok.' };
    if (player.teamId !== this.activeTurn.opposingTeamId) {
      return { ok: false, error: 'Sadece karşı gruptaki oyuncular moderatörlük alabilir.' };
    }
    this.activeTurn.turnModeratorPlayerId = player.id;
    this.pushEvent('role_change', `Tur Moderatörü: ${player.avatar} ${player.name}`, {
      teamId: player.teamId,
    });
    this.emitAndPersist(true);
    return { ok: true };
  }

  public rematch(ctx: ViewerContext): ActionResult {
    if (!this.isHostOrModerator(ctx)) {
      return { ok: false, error: 'Bu işlem sadece PC yöneticisi veya moderatör içindir.' };
    }
    return this.startGame(ctx);
  }

  public returnToLobby(ctx: ViewerContext): ActionResult {
    if (!this.isHostOrModerator(ctx)) {
      return { ok: false, error: 'Bu işlem sadece PC yöneticisi veya moderatör içindir.' };
    }
    this.clearTimers();
    this.phase = 'lobby';
    this.activeTurn = null;
    this.turnSummary = null;
    this.winnerTeamId = null;
    this.awards = [];
    this.victoryBackup = null;
    this.statsBeforeCurrentTurn = null;
    this.teams.teamA.score = 0;
    this.teams.teamA.pendingSpecial = null;
    this.teams.teamA.chaosCooldownTurns = 0;
    this.teams.teamA.shieldCooldownTurns = 0;
    this.teams.teamB.score = 0;
    this.teams.teamB.pendingSpecial = null;
    this.teams.teamB.chaosCooldownTurns = 0;
    this.teams.teamB.shieldCooldownTurns = 0;
    this.pushEvent('info', 'Lobiye dönüldü');
    this.emitAndPersist(true);
    return { ok: true };
  }

  public resetGame(ctx: ViewerContext, opts?: { clearPlayers?: boolean }): ActionResult {
    if (!this.isHostOrModerator(ctx)) {
      return { ok: false, error: 'Oyunu sadece ana bilgisayar veya moderatör sıfırlayabilir.' };
    }
    const clearPlayers = Boolean(opts?.clearPlayers);
    this.clearTimers();
    this.phase = 'lobby';
    this.activeTurn = null;
    this.turnSummary = null;
    this.winnerTeamId = null;
    this.awards = [];
    this.victoryBackup = null;
    this.statsBeforeCurrentTurn = null;
    this.nextActiveTeamId = 'teamA';
    this.turnCounter = 0;
    this.stats = emptyStats();

    this.teams.teamA.score = 0;
    this.teams.teamA.narratorIndex = 0;
    this.teams.teamA.moderatorIndex = 0;
    this.teams.teamA.pendingSpecial = null;
    this.teams.teamA.chaosCooldownTurns = 0;
    this.teams.teamA.shieldCooldownTurns = 0;

    this.teams.teamB.score = 0;
    this.teams.teamB.narratorIndex = 0;
    this.teams.teamB.moderatorIndex = 0;
    this.teams.teamB.pendingSpecial = null;
    this.teams.teamB.chaosCooldownTurns = 0;
    this.teams.teamB.shieldCooldownTurns = 0;

    if (clearPlayers) {
      this.players = [];
    } else {
      this.players.forEach((p) => this.ensureStatsEntry(p));
    }

    this.refillDeck();
    this.refillHeadbandDeck();
    this.pushEvent('info', clearPlayers ? 'Oyun ve oyuncular sıfırlandı' : 'Oyun sıfırlandı');
    this.emitAndPersist(true);
    return { ok: true };
  }

  // ---- Stats & Awards ----

  private ensureStatsEntry(player: Player): void {
    const existing = this.stats.byPlayer[player.id];
    if (existing) {
      existing.name = player.name;
      existing.avatar = player.avatar;
      existing.teamId = player.teamId;
      return;
    }
    this.stats.byPlayer[player.id] = {
      playerId: player.id,
      name: player.name,
      avatar: player.avatar,
      teamId: player.teamId,
      narratedCorrect: 0,
      narratedTaboo: 0,
      narratedPass: 0,
      turnsNarrated: 0,
    };
  }

  private finalizeStatsForCompletedTurn(turn: InternalTurnState): void {
    const deltaTotal = this.teams[turn.activeTeamId].score - turn.turnStartScore;
    this.applyTurnToStats(
      turn.activeTeamId,
      turn.narratorPlayerId,
      turn.turnNumber,
      deltaTotal,
      turn.cardsPlayed,
    );
  }

  private applyTurnToStats(
    teamId: TeamId,
    narratorId: string | null,
    turnNumber: number,
    deltaTotal: number,
    cards: TurnCardRecord[],
  ): void {
    this.stats.totalTurns++;
    this.stats.totalCardsPlayed += cards.length;

    let cCount = 0;
    let tCount = 0;
    let pCount = 0;
    for (const c of cards) {
      if (c.outcome === 'correct') cCount++;
      else if (c.outcome === 'taboo') tCount++;
      else pCount++;
    }

    this.stats.totalCorrect += cCount;
    this.stats.totalTaboo += tCount;
    this.stats.totalPass += pCount;

    const narrator = narratorId ? this.players.find((p) => p.id === narratorId) : null;
    if (narrator) {
      this.ensureStatsEntry(narrator);
      const ps = this.stats.byPlayer[narrator.id];
      ps.narratedCorrect += cCount;
      ps.narratedTaboo += tCount;
      ps.narratedPass += pCount;
      ps.turnsNarrated += 1;
    }

    if (deltaTotal > this.stats.bestTurnScore) {
      this.stats.bestTurnScore = deltaTotal;
      this.stats.bestTurnTeamId = teamId;
      this.stats.bestTurnNarratorName = narrator?.name ?? this.teams[teamId].name;
      this.stats.bestTurnNumber = turnNumber;
    }
  }

  private computeAwards(): AwardItem[] {
    const list = Object.values(this.stats.byPlayer);
    const awards: AwardItem[] = [];

    const topNarrator = [...list].sort((a, b) => b.narratedCorrect - a.narratedCorrect)[0];
    if (topNarrator && topNarrator.narratedCorrect > 0) {
      awards.push({
        id: 'top_narrator',
        icon: '🎤',
        title: 'Gecenin Anlatıcısı',
        winnerName: `${topNarrator.avatar} ${topNarrator.name}`,
        winnerTeamId: topNarrator.teamId,
        statText: `${topNarrator.narratedCorrect} doğru kelime anlattı`,
      });
    }

    const tabooKing = [...list].sort((a, b) => b.narratedTaboo - a.narratedTaboo)[0];
    if (tabooKing && tabooKing.narratedTaboo > 0) {
      awards.push({
        id: 'taboo_king',
        icon: '🚨',
        title: 'Tabu Kralı',
        winnerName: `${tabooKing.avatar} ${tabooKing.name}`,
        winnerTeamId: tabooKing.teamId,
        statText: `${tabooKing.narratedTaboo} kez yasaklı kelimeye yakalandı`,
      });
    }

    if (this.stats.bestTurnScore > 0 && this.stats.bestTurnTeamId) {
      awards.push({
        id: 'best_turn',
        icon: '⚡',
        title: 'Efsane Tur',
        winnerName: this.stats.bestTurnNarratorName || this.teams[this.stats.bestTurnTeamId].name,
        winnerTeamId: this.stats.bestTurnTeamId,
        statText: `Tek turda +${this.stats.bestTurnScore} adım (${this.stats.bestTurnNumber}. tur)`,
      });
    }

    const passMaster = [...list].sort((a, b) => b.narratedPass - a.narratedPass)[0];
    if (passMaster && passMaster.narratedPass > 0) {
      awards.push({
        id: 'pass_master',
        icon: '⏭️',
        title: 'Pas Ustası',
        winnerName: `${passMaster.avatar} ${passMaster.name}`,
        winnerTeamId: passMaster.teamId,
        statText: `${passMaster.narratedPass} kartı pas geçti`,
      });
    }

    return awards;
  }
}
