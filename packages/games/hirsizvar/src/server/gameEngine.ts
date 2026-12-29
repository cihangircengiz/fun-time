import crypto from 'node:crypto';
import { sanitizeAvatar as sharedSanitizeAvatar } from '@fun-time/shared';
import {
  BOT_PRESETS,
  DEFAULT_AVATAR,
  ELIMINATION_DARES,
  GHOST_BOO_COOLDOWN_MS,
  MAX_LAST_WILL_LENGTH,
  MAX_WHISPER_LENGTH,
  MAX_WHISPERS_PER_ROUND,
  PHASE_DURATIONS_MS,
  ROLES,
  SURPRISE_EVENTS,
  normalizePlayerName,
} from '../shared/constants';
import type {
  AvatarConfig,
  DefenseState,
  DefenseVerdict,
  DisplayStateSnapshot,
  GameAward,
  GameEventEffect,
  GamePhase,
  GameStateSnapshot,
  HistoryEntry,
  MorningReport,
  OracleComment,
  PlayerPublic,
  PrivatePlayerState,
  RoleId,
  SimulationPlayerInfo,
  SurpriseEventId,
  TeamId,
  VillageNewspaper,
  VoteDetail,
  VoteResultReport,
  WhisperMessage,
} from '../shared/types';

export interface PlayerInternal {
  id: string;
  name: string;
  normalizedName: string;
  avatar: AvatarConfig;
  alive: boolean;
  connected: boolean;
  isHost: boolean;
  isBot: boolean;
  role: RoleId | null;
  mayorRevealed: boolean;
  ready: boolean;
  voteTarget: string | null;
  nightTargetId: string | null;
  nightActionLocked: boolean;
  nightActionSeq: number;
  blockedLastNight: boolean;
  doctorLastProtectedId: string | null;
  doctorSelfProtectUsed: boolean;
  lastWill: string;
  whispersSentThisRound: number;
  ghostGuessId: string | null;
  lastBooAt: number;
  accurateKatilVotes: number;
  accurateNightGuesses: number;
  totalNightGuesses: number;
  jesterNightPredictId: string | null;
  doctorSaves: number;
  escortKatilBlocks: number;
  escortTotalBlocks: number;
  accuseTargetId: string | null;
  defenseVerdict: DefenseVerdict | null;
}

export interface Room {
  roomCode: string;
  players: PlayerInternal[];
  phase: GamePhase;
  round: number;
  phaseEndsAt: number | null;
  morningReport: MorningReport | null;
  voteResult: VoteResultReport | null;
  winner: TeamId | null;
  winReason: string | null;
  history: HistoryEntry[];
  surpriseEventsEnabled: boolean;
  activeSurpriseEvent: SurpriseEventId | null;
  lastSurpriseEvent: SurpriseEventId | null;
  silencedPlayerId: string | null;
  defenseAccusedId: string | null;
  pendingVoteDetails: VoteDetail[];
  pendingVoteTally: Record<string, number>;
  lastDareIndex: number;
  hiddenRoleDeadIds: Set<string>;
  whispers: WhisperMessage[];
  awards: GameAward[];
  oracleComment: OracleComment | null;
  oracleLoading: boolean;
  lastOracleAt: number;
  newspaper: VillageNewspaper | null;
  newspaperLoading: boolean;
  firstEliminatedId: string | null;
  simulationMode: boolean;
  simulationSpeed: 'normal' | 'fast';
  simulationRevealAll: boolean;
  hasDisplayHost: boolean;
  originalHostId: string | null;
  actionSeq: number;
  createdAt: number;
  lastUpdatedAt: number;
}

export interface ResolutionOutcome {
  effects: GameEventEffect[];
  blockedPlayerId: string | null;
  savedPlayerId: string | null;
  killedPlayerId: string | null;
  phaseChangedTo: GamePhase;
}

const ROOM_CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export function generateRoomCode(existing: Set<string>): string {
  for (let attempt = 0; attempt < 100; attempt++) {
    let code = '';
    for (let i = 0; i < 4; i++) {
      code += ROOM_CODE_CHARS[Math.floor(Math.random() * ROOM_CODE_CHARS.length)];
    }
    if (!existing.has(code)) return code;
  }
  return crypto.randomBytes(3).toString('hex').toUpperCase().slice(0, 5);
}

export function createId(): string {
  return crypto.randomUUID();
}

export function createRoom(
  roomCode: string,
  simulationMode = false,
  hasDisplayHost = false,
): Room {
  const now = Date.now();
  return {
    roomCode: roomCode.toUpperCase(),
    players: [],
    phase: 'lobby',
    round: 0,
    phaseEndsAt: null,
    morningReport: null,
    voteResult: null,
    winner: null,
    winReason: null,
    history: [],
    surpriseEventsEnabled: true,
    activeSurpriseEvent: null,
    lastSurpriseEvent: null,
    silencedPlayerId: null,
    defenseAccusedId: null,
    pendingVoteDetails: [],
    pendingVoteTally: {},
    lastDareIndex: -1,
    hiddenRoleDeadIds: new Set<string>(),
    whispers: [],
    awards: [],
    oracleComment: null,
    oracleLoading: false,
    lastOracleAt: 0,
    newspaper: null,
    newspaperLoading: false,
    firstEliminatedId: null,
    simulationMode,
    simulationSpeed: simulationMode ? 'fast' : 'normal',
    simulationRevealAll: false,
    hasDisplayHost,
    originalHostId: null,
    actionSeq: 0,
    createdAt: now,
    lastUpdatedAt: now,
  };
}

export function computeRoleDistribution(playerCount: number): RoleId[] {
  if (playerCount < 4) {
    throw new Error('Oyun en az 4 oyuncu ile başlar.');
  }
  if (playerCount === 4) {
    return ['katil', 'doktor', 'baskan', 'koylu'];
  }
  if (playerCount === 5) {
    return ['katil', 'doktor', 'eskort', 'baskan', 'koylu'];
  }
  if (playerCount === 6) {
    return ['katil', 'doktor', 'eskort', 'baskan', 'soytari', 'koylu'];
  }
  if (playerCount === 7) {
    return ['katil', 'doktor', 'eskort', 'baskan', 'soytari', 'koylu', 'koylu'];
  }
  const katilCount = playerCount >= 12 ? 3 : 2;
  const roles: RoleId[] = [];
  for (let i = 0; i < katilCount; i++) roles.push('katil');
  roles.push('doktor', 'eskort', 'baskan', 'soytari');
  while (roles.length < playerCount) {
    roles.push('koylu');
  }
  return roles;
}

export function addHistory(
  room: Room,
  kind: HistoryEntry['kind'],
  text: string,
  phase: GamePhase = room.phase,
): void {
  room.history.push({
    id: createId(),
    round: room.round,
    phase,
    kind,
    text,
    timestamp: Date.now(),
  });
  if (room.history.length > 80) {
    room.history = room.history.slice(-80);
  }
}

export function sanitizeAvatar(avatar?: Partial<AvatarConfig>): AvatarConfig {
  return sharedSanitizeAvatar(avatar);
}

export function sanitizeName(name: string): string {
  return name.trim().replace(/\s+/g, ' ').slice(0, 20);
}

export function joinOrReconnectPlayer(
  room: Room,
  input: { name?: string; avatar?: Partial<AvatarConfig>; playerId?: string; isHost?: boolean },
): { ok: true; player: PlayerInternal; reconnected: boolean } | { ok: false; error: string } {
  room.lastUpdatedAt = Date.now();

  if (input.playerId) {
    const byId = room.players.find((p) => p.id === input.playerId);
    if (byId) {
      byId.connected = true;
      if (input.avatar && room.phase === 'lobby') {
        byId.avatar = sanitizeAvatar(input.avatar);
      }
      return { ok: true, player: byId, reconnected: true };
    }
  }

  const cleanName = sanitizeName(input.name ?? '');
  if (cleanName.length < 2) {
    return { ok: false, error: 'İsmin en az 2 karakter olmalı.' };
  }

  const normalized = normalizePlayerName(cleanName);
  const existing = room.players.find((p) => p.normalizedName === normalized);
  if (existing) {
    if (!existing.connected && !existing.isBot) {
      existing.connected = true;
      return { ok: true, player: existing, reconnected: true };
    }
    return { ok: false, error: 'Bu isimde aktif bir oyuncu zaten odada.' };
  }

  if (room.phase !== 'lobby') {
    return {
      ok: false,
      error: 'Oyun başladı. Bağlantın koptuysa önceki isminle tekrar giriş yap.',
    };
  }

  if (room.players.length >= 16) {
    return { ok: false, error: 'Oda dolu (en fazla 16 oyuncu katılabilir).' };
  }

  const shouldBeHost = Boolean(input.isHost) || (!room.hasDisplayHost && room.players.length === 0);
  const player: PlayerInternal = {
    id: input.playerId?.trim() || createId(),
    name: cleanName,
    normalizedName: normalized,
    avatar: sanitizeAvatar(input.avatar),
    alive: true,
    connected: true,
    isHost: shouldBeHost,
    isBot: false,
    role: null,
    mayorRevealed: false,
    ready: false,
    voteTarget: null,
    nightTargetId: null,
    nightActionLocked: false,
    nightActionSeq: 0,
    blockedLastNight: false,
    doctorLastProtectedId: null,
    doctorSelfProtectUsed: false,
    lastWill: '',
    whispersSentThisRound: 0,
    ghostGuessId: null,
    lastBooAt: 0,
    accurateKatilVotes: 0,
    accurateNightGuesses: 0,
    totalNightGuesses: 0,
    jesterNightPredictId: null,
    doctorSaves: 0,
    escortKatilBlocks: 0,
    escortTotalBlocks: 0,
    accuseTargetId: null,
    defenseVerdict: null,
  };

  if (shouldBeHost && !room.originalHostId) {
    room.originalHostId = player.id;
  }

  room.players.push(player);
  return { ok: true, player, reconnected: false };
}

export function disconnectPlayer(room: Room, playerId: string): void {
  const player = room.players.find((p) => p.id === playerId);
  if (!player || player.isBot) return;
  player.connected = false;
  room.lastUpdatedAt = Date.now();
}

export function updatePlayerAvatar(
  room: Room,
  playerId: string,
  avatar: Partial<AvatarConfig>,
): { ok: true } | { ok: false; error: string } {
  const player = room.players.find((p) => p.id === playerId);
  if (!player) return { ok: false, error: 'Oyuncu bulunamadı.' };
  player.avatar = sanitizeAvatar({ ...player.avatar, ...avatar });
  room.lastUpdatedAt = Date.now();
  return { ok: true };
}

export function fillWithBots(
  room: Room,
  targetCount = 8,
): { ok: true; added: number } | { ok: false; error: string } {
  if (room.phase !== 'lobby') {
    return { ok: false, error: 'Botlar sadece lobi aşamasında eklenebilir.' };
  }
  const desired = Math.min(16, Math.max(4, targetCount));
  let added = 0;
  let presetIndex = 0;
  const usedNames = new Set(room.players.map((p) => p.normalizedName));

  while (room.players.length < desired) {
    const preset = BOT_PRESETS[presetIndex % BOT_PRESETS.length];
    const suffix = presetIndex >= BOT_PRESETS.length ? ` ${Math.floor(presetIndex / BOT_PRESETS.length) + 1}` : '';
    presetIndex++;
    const name = `${preset.name}${suffix}`;
    const normalized = normalizePlayerName(name);
    if (usedNames.has(normalized)) continue;
    usedNames.add(normalized);

    room.players.push({
      id: createId(),
      name,
      normalizedName: normalized,
      avatar: { ...preset.avatar },
      alive: true,
      connected: true,
      isHost: false,
      isBot: true,
      role: null,
      mayorRevealed: false,
      ready: false,
      voteTarget: null,
      nightTargetId: null,
      nightActionLocked: false,
      nightActionSeq: 0,
      blockedLastNight: false,
      doctorLastProtectedId: null,
      doctorSelfProtectUsed: false,
      lastWill: '',
      whispersSentThisRound: 0,
      ghostGuessId: null,
      lastBooAt: 0,
      accurateKatilVotes: 0,
      accurateNightGuesses: 0,
      totalNightGuesses: 0,
      jesterNightPredictId: null,
      doctorSaves: 0,
      escortKatilBlocks: 0,
      escortTotalBlocks: 0,
      accuseTargetId: null,
      defenseVerdict: null,
    });
    added++;
  }

  room.simulationMode = room.players.some((p) => p.isBot);
  room.lastUpdatedAt = Date.now();
  return { ok: true, added };
}

export function removeBots(room: Room): { ok: true; removed: number } | { ok: false; error: string } {
  if (room.phase !== 'lobby') {
    return { ok: false, error: 'Botlar sadece lobi aşamasında temizlenebilir.' };
  }
  const before = room.players.length;
  room.players = room.players.filter((p) => !p.isBot);
  room.simulationMode = false;
  room.simulationRevealAll = false;
  room.lastUpdatedAt = Date.now();
  return { ok: true, removed: before - room.players.length };
}

function shuffle<T>(arr: T[], rng: () => number): T[] {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

export function resetToLobby(room: Room): void {
  room.phase = 'lobby';
  room.round = 0;
  room.phaseEndsAt = null;
  room.morningReport = null;
  room.voteResult = null;
  room.winner = null;
  room.winReason = null;
  room.history = [];
  room.activeSurpriseEvent = null;
  room.lastSurpriseEvent = null;
  room.silencedPlayerId = null;
  room.defenseAccusedId = null;
  room.pendingVoteDetails = [];
  room.pendingVoteTally = {};
  room.hiddenRoleDeadIds.clear();
  room.whispers = [];
  room.awards = [];
  room.oracleComment = null;
  room.oracleLoading = false;
  room.lastOracleAt = 0;
  room.newspaper = null;
  room.newspaperLoading = false;
  room.firstEliminatedId = null;
  for (const p of room.players) {
    p.alive = true;
    p.role = null;
    p.mayorRevealed = false;
    p.ready = false;
    p.voteTarget = null;
    p.nightTargetId = null;
    p.nightActionLocked = false;
    p.nightActionSeq = 0;
    p.blockedLastNight = false;
    p.doctorLastProtectedId = null;
    p.doctorSelfProtectUsed = false;
    p.lastWill = '';
    p.whispersSentThisRound = 0;
    p.ghostGuessId = null;
    p.lastBooAt = 0;
    p.accurateKatilVotes = 0;
    p.accurateNightGuesses = 0;
    p.totalNightGuesses = 0;
    p.jesterNightPredictId = null;
    p.doctorSaves = 0;
    p.escortKatilBlocks = 0;
    p.escortTotalBlocks = 0;
    p.accuseTargetId = null;
    p.defenseVerdict = null;
  }
  room.lastUpdatedAt = Date.now();
}

export function startGame(
  room: Room,
  options?: { rng?: () => number; fixedRoles?: RoleId[] },
): { ok: true } | { ok: false; error: string } {
  if (room.phase !== 'lobby') {
    return { ok: false, error: 'Oyun zaten devam ediyor.' };
  }
  if (room.players.length < 4) {
    return { ok: false, error: 'Oyunu başlatmak için en az 4 oyuncu gerekiyor.' };
  }

  const rng = options?.rng ?? Math.random;
  const roles =
    options?.fixedRoles && options.fixedRoles.length === room.players.length
      ? [...options.fixedRoles]
      : shuffle(computeRoleDistribution(room.players.length), rng);

  room.round = 1;
  room.phase = 'role_reveal';
  room.morningReport = null;
  room.voteResult = null;
  room.winner = null;
  room.winReason = null;
  room.history = [];
  room.activeSurpriseEvent = null;
  room.lastSurpriseEvent = null;
  room.silencedPlayerId = null;
  room.defenseAccusedId = null;
  room.pendingVoteDetails = [];
  room.pendingVoteTally = {};
  room.hiddenRoleDeadIds.clear();
  room.whispers = [];
  room.awards = [];
  room.oracleComment = null;
  room.oracleLoading = false;
  room.lastOracleAt = 0;
  room.newspaper = null;
  room.newspaperLoading = false;
  room.firstEliminatedId = null;
  room.phaseEndsAt = Date.now() + PHASE_DURATIONS_MS.role_reveal;

  room.players.forEach((p, idx) => {
    p.alive = true;
    p.role = roles[idx];
    p.mayorRevealed = false;
    p.ready = false;
    p.voteTarget = null;
    p.nightTargetId = null;
    p.nightActionLocked = false;
    p.nightActionSeq = 0;
    p.blockedLastNight = false;
    p.doctorLastProtectedId = null;
    p.doctorSelfProtectUsed = false;
    p.lastWill = '';
    p.whispersSentThisRound = 0;
    p.ghostGuessId = null;
    p.lastBooAt = 0;
    p.accurateKatilVotes = 0;
    p.accurateNightGuesses = 0;
    p.totalNightGuesses = 0;
    p.jesterNightPredictId = null;
    p.doctorSaves = 0;
    p.escortKatilBlocks = 0;
    p.escortTotalBlocks = 0;
    p.accuseTargetId = null;
    p.defenseVerdict = null;
  });

  addHistory(
    room,
    'info',
    `Yılbaşı gecesi başladı! ${room.players.length} oyuncuya roller gizlice dağıtıldı.`,
    'role_reveal',
  );
  room.lastUpdatedAt = Date.now();
  return { ok: true };
}

export function setSurpriseEventsEnabled(
  room: Room,
  enabled: boolean,
): { ok: true } | { ok: false; error: string } {
  if (room.phase !== 'lobby') {
    return { ok: false, error: 'Sürpriz olay ayarı sadece lobide değiştirilebilir.' };
  }
  room.surpriseEventsEnabled = Boolean(enabled);
  room.lastUpdatedAt = Date.now();
  return { ok: true };
}

export function setLastWill(
  room: Room,
  playerId: string,
  text: string,
): { ok: true } | { ok: false; error: string } {
  const player = room.players.find((p) => p.id === playerId);
  if (!player) return { ok: false, error: 'Oyuncu bulunamadı.' };
  if (!player.alive) return { ok: false, error: 'Ölü oyuncular vasiyet değiştiremez.' };
  player.lastWill = text.trim().replace(/\s+/g, ' ').slice(0, MAX_LAST_WILL_LENGTH);
  room.lastUpdatedAt = Date.now();
  return { ok: true };
}

export function sendWhisper(
  room: Room,
  playerId: string,
  text: string,
): { ok: true; message: WhisperMessage } | { ok: false; error: string } {
  if (room.phase !== 'day_discussion' && room.phase !== 'day_voting') {
    return { ok: false, error: 'Dedikodu ve fısıltılar sadece gündüz gönderilebilir.' };
  }
  const player = room.players.find((p) => p.id === playerId);
  if (!player) return { ok: false, error: 'Oyuncu bulunamadı.' };
  if (player.whispersSentThisRound >= MAX_WHISPERS_PER_ROUND) {
    return {
      ok: false,
      error: `Bu tur en fazla ${MAX_WHISPERS_PER_ROUND} mesaj gönderebilirsin.`,
    };
  }
  const clean = text.trim().replace(/\s+/g, ' ').slice(0, MAX_WHISPER_LENGTH);
  if (clean.length < 2) {
    return { ok: false, error: 'Mesaj en az 2 karakter olmalı.' };
  }
  player.whispersSentThisRound += 1;
  const msg: WhisperMessage = {
    id: createId(),
    round: room.round,
    text: clean,
    fromGhost: !player.alive,
    timestamp: Date.now(),
  };
  room.whispers.push(msg);
  if (room.whispers.length > 15) {
    room.whispers = room.whispers.slice(-15);
  }
  room.lastUpdatedAt = Date.now();
  return { ok: true, message: msg };
}

export function setGhostGuess(
  room: Room,
  playerId: string,
  suspectId: string,
): { ok: true } | { ok: false; error: string } {
  const player = room.players.find((p) => p.id === playerId);
  if (!player) return { ok: false, error: 'Oyuncu bulunamadı.' };
  if (player.alive) return { ok: false, error: 'Bu tahmin sadece elenen hayaletler içindir.' };
  const suspect = room.players.find((p) => p.id === suspectId && p.alive);
  if (!suspect) return { ok: false, error: 'Geçerli bir yaşayan oyuncu seçmelisin.' };
  player.ghostGuessId = suspect.id;
  room.lastUpdatedAt = Date.now();
  return { ok: true };
}

export function triggerGhostBoo(
  room: Room,
  playerId: string,
  now = Date.now(),
): { ok: true; cooldownUntil: number; player: PlayerInternal } | { ok: false; error: string } {
  const player = room.players.find((p) => p.id === playerId);
  if (!player) return { ok: false, error: 'Oyuncu bulunamadı.' };
  if (player.alive) return { ok: false, error: 'Sadece hayaletler Bööö yapabilir!' };
  const readyAt = player.lastBooAt + GHOST_BOO_COOLDOWN_MS;
  if (player.lastBooAt > 0 && now < readyAt) {
    const leftSec = Math.ceil((readyAt - now) / 1000);
    return { ok: false, error: `Tekrar Bööö yapmak için ${leftSec}sn bekle.` };
  }
  player.lastBooAt = now;
  room.lastUpdatedAt = now;
  return { ok: true, cooldownUntil: now + GHOST_BOO_COOLDOWN_MS, player };
}

export function pickEliminationDare(room: Room, rng: () => number = Math.random): string {
  if (ELIMINATION_DARES.length === 0) return 'Mutlu yıllar!';
  let idx = Math.floor(rng() * ELIMINATION_DARES.length);
  if (idx === room.lastDareIndex && ELIMINATION_DARES.length > 1) {
    idx = (idx + 1) % ELIMINATION_DARES.length;
  }
  room.lastDareIndex = idx;
  return ELIMINATION_DARES[idx];
}

export function submitAccusation(
  room: Room,
  playerId: string,
  targetId: string | null,
): { ok: true } | { ok: false; error: string } {
  if (room.phase !== 'day_discussion') {
    return { ok: false, error: 'Suçlama spotu sadece tartışma sırasında kullanılabilir.' };
  }
  const player = room.players.find((p) => p.id === playerId);
  if (!player) return { ok: false, error: 'Oyuncu bulunamadı.' };
  if (!player.alive) return { ok: false, error: 'Ölü oyuncular suçlama yapamaz.' };

  if (targetId === null || targetId === player.accuseTargetId) {
    player.accuseTargetId = null;
  } else {
    if (targetId === player.id) {
      return { ok: false, error: 'Kendini suçlayamazsın.' };
    }
    const target = room.players.find((p) => p.id === targetId && p.alive);
    if (!target) return { ok: false, error: 'Geçerli bir yaşayan oyuncu seçmelisin.' };
    player.accuseTargetId = target.id;
  }
  room.lastUpdatedAt = Date.now();
  return { ok: true };
}

export function computeAccusations(room: Room): {
  accusations: Record<string, number>;
  mostAccusedPlayerId: string | null;
} {
  const accusations: Record<string, number> = {};
  for (const p of room.players) {
    if (!p.alive || !p.accuseTargetId) continue;
    const target = room.players.find((t) => t.id === p.accuseTargetId && t.alive);
    if (!target) continue;
    accusations[target.id] = (accusations[target.id] ?? 0) + 1;
  }
  let mostAccusedPlayerId: string | null = null;
  let best = 0;
  for (const [id, count] of Object.entries(accusations)) {
    if (count > best) {
      best = count;
      mostAccusedPlayerId = id;
    }
  }
  return { accusations, mostAccusedPlayerId };
}

export function computeDefenseState(room: Room): DefenseState | null {
  if (room.phase !== 'day_defense' || !room.defenseAccusedId) return null;
  const accused = room.players.find((p) => p.id === room.defenseAccusedId);
  if (!accused) return null;

  let guiltyCount = 0;
  let pardonCount = 0;
  let verdictsCast = 0;
  let eligibleVoters = 0;

  for (const p of room.players) {
    if (!p.alive || p.id === accused.id) continue;
    eligibleVoters += 1;
    if (!p.defenseVerdict) continue;
    verdictsCast += 1;
    const weight = p.role === 'baskan' && p.mayorRevealed ? 2 : 1;
    if (p.defenseVerdict === 'guilty') guiltyCount += weight;
    else pardonCount += weight;
  }

  return {
    accusedPlayerId: accused.id,
    accusedPlayerName: accused.name,
    guiltyCount,
    pardonCount,
    verdictsCast,
    eligibleVoters,
  };
}

export function submitDefenseVerdict(
  room: Room,
  playerId: string,
  verdict: DefenseVerdict,
): { ok: true; allVoted: boolean } | { ok: false; error: string } {
  if (room.phase !== 'day_defense' || !room.defenseAccusedId) {
    return { ok: false, error: 'Şu an sanık kürsüsü açık değil.' };
  }
  const player = room.players.find((p) => p.id === playerId);
  if (!player) return { ok: false, error: 'Oyuncu bulunamadı.' };
  if (!player.alive) return { ok: false, error: 'Ölü oyuncular karar veremez.' };
  if (player.id === room.defenseAccusedId) {
    return { ok: false, error: 'Sanık kendi hakkında karar veremez!' };
  }
  if (verdict !== 'guilty' && verdict !== 'pardon') {
    return { ok: false, error: 'Geçersiz karar.' };
  }

  player.defenseVerdict = verdict;
  room.lastUpdatedAt = Date.now();
  const eligible = room.players.filter((p) => p.alive && p.id !== room.defenseAccusedId);
  const allVoted = eligible.every((p) => p.defenseVerdict !== null);
  return { ok: true, allVoted };
}

export function enterNight(
  room: Room,
  incrementRound = false,
  options?: { rng?: () => number; forcedSurpriseEvent?: SurpriseEventId | null },
): void {
  if (incrementRound) {
    room.round += 1;
  }
  room.phase = 'night';
  room.morningReport = null;
  room.voteResult = null;
  room.silencedPlayerId = null;
  room.defenseAccusedId = null;
  room.pendingVoteDetails = [];
  room.pendingVoteTally = {};
  room.oracleComment = null;
  room.oracleLoading = false;
  room.phaseEndsAt = Date.now() + PHASE_DURATIONS_MS.night;

  // Roll optional New Year's surprise event starting from round 2 (or forced in tests)
  if (options?.forcedSurpriseEvent !== undefined) {
    room.activeSurpriseEvent = options.forcedSurpriseEvent;
  } else if (room.surpriseEventsEnabled && room.round >= 2) {
    const rng = options?.rng ?? Math.random;
    const chance = room.round === 2 ? 0.7 : 0.5;
    if (rng() < chance) {
      const pool: SurpriseEventId[] = ['kar_firtinasi', 'sisli_yilbasi', 'sessizlik_laneti'];
      const filtered = room.lastSurpriseEvent
        ? pool.filter((e) => e !== room.lastSurpriseEvent)
        : pool;
      const pick = filtered[Math.floor(rng() * filtered.length)] ?? pool[0];
      room.activeSurpriseEvent = pick;
      room.lastSurpriseEvent = pick;
      addHistory(
        room,
        'info',
        `${SURPRISE_EVENTS[pick].emoji} Sürpriz Olay: ${SURPRISE_EVENTS[pick].name} — ${SURPRISE_EVENTS[pick].shortDesc}`,
        'night',
      );
    } else {
      room.activeSurpriseEvent = null;
    }
  } else {
    room.activeSurpriseEvent = null;
  }

  for (const p of room.players) {
    p.ready = false;
    p.voteTarget = null;
    p.nightTargetId = null;
    p.nightActionLocked = false;
    p.nightActionSeq = 0;
    p.blockedLastNight = false;
    p.jesterNightPredictId = null;
    p.accuseTargetId = null;
    p.defenseVerdict = null;
  }
  room.lastUpdatedAt = Date.now();
}

export function enterDayDiscussion(room: Room): void {
  room.phase = 'day_discussion';
  room.phaseEndsAt = Date.now() + PHASE_DURATIONS_MS.day_discussion;
  for (const p of room.players) {
    p.ready = false;
    p.voteTarget = null;
    p.whispersSentThisRound = 0;
    p.accuseTargetId = null;
    p.defenseVerdict = null;
  }
  room.lastUpdatedAt = Date.now();
}

export function enterDayVoting(room: Room): void {
  room.phase = 'day_voting';
  room.phaseEndsAt = Date.now() + PHASE_DURATIONS_MS.day_voting;
  for (const p of room.players) {
    p.ready = false;
    p.voteTarget = null;
    p.accuseTargetId = null;
    p.defenseVerdict = null;
  }
  room.lastUpdatedAt = Date.now();
}

export function getValidNightTargets(room: Room, player: PlayerInternal): string[] {
  if (!player.alive || !player.role) return [];
  const living = room.players.filter((p) => p.alive);

  if (player.role === 'katil') {
    return living.filter((p) => p.role !== 'katil').map((p) => p.id);
  }
  if (player.role === 'doktor') {
    return living
      .filter(
        (p) =>
          p.id !== player.doctorLastProtectedId &&
          (p.id !== player.id || !player.doctorSelfProtectUsed),
      )
      .map((p) => p.id);
  }
  if (player.role === 'eskort') {
    return living.filter((p) => p.id !== player.id).map((p) => p.id);
  }
  if (player.role === 'koylu' || player.role === 'baskan' || player.role === 'soytari') {
    return living.filter((p) => p.id !== player.id).map((p) => p.id);
  }
  return [];
}

export function submitNightAction(
  room: Room,
  playerId: string,
  targetId: string | null,
  lock = true,
): { ok: true; allLocked: boolean } | { ok: false; error: string } {
  if (room.phase !== 'night') {
    return { ok: false, error: 'Gece aksiyonu sadece gece fazında yapılabilir.' };
  }
  const player = room.players.find((p) => p.id === playerId);
  if (!player) return { ok: false, error: 'Oyuncu bulunamadı.' };
  if (!player.alive) return { ok: false, error: 'Ölü oyuncular aksiyon alamaz.' };
  if (!player.role) {
    return { ok: false, error: 'Rolün henüz belirlenmedi.' };
  }

  const validTargets = getValidNightTargets(room, player);
  if (targetId !== null && !validTargets.includes(targetId)) {
    if (player.role === 'doktor') {
      if (targetId === player.id && player.doctorSelfProtectUsed) {
        return { ok: false, error: 'Kendini oyun boyunca sadece 1 kez koruyabilirsin.' };
      }
      if (targetId === player.doctorLastProtectedId) {
        return { ok: false, error: 'Üst üste aynı kişiyi koruyamazsın.' };
      }
    }
    if (player.role === 'eskort' && targetId === player.id) {
      return { ok: false, error: 'Kendini engelleyemezsin.' };
    }
    if (
      (player.role === 'koylu' || player.role === 'baskan' || player.role === 'soytari') &&
      targetId === player.id
    ) {
      return { ok: false, error: 'Kendini seçemezsin.' };
    }
    if (player.role === 'katil') {
      return { ok: false, error: 'Geçerli bir hedef seçmelisin (diğer Katiller hariç).' };
    }
    return { ok: false, error: 'Geçersiz hedef seçimi.' };
  }

  room.actionSeq += 1;
  player.nightTargetId = targetId;
  player.nightActionLocked = lock;
  player.nightActionSeq = room.actionSeq;
  room.lastUpdatedAt = Date.now();

  return { ok: true, allLocked: areAllNightActionsLocked(room) };
}

export function areAllNightActionsLocked(room: Room): boolean {
  const actors = room.players.filter((p) => p.alive && p.role !== null);
  return actors.every((actor) => {
    const valid = getValidNightTargets(room, actor);
    if (valid.length === 0) return true;
    return actor.nightActionLocked;
  });
}

export function checkWinCondition(room: Room): { winner: TeamId; winReason: string } | null {
  const aliveKatils = room.players.filter((p) => p.alive && p.role === 'katil');
  const aliveNonKatils = room.players.filter((p) => p.alive && p.role !== 'katil');

  if (aliveKatils.length === 0) {
    return {
      winner: 'koyluler',
      winReason: 'Tüm Katiller yakalandı! Köylüler yılbaşını kurtardı!',
    };
  }

  if (aliveKatils.length >= aliveNonKatils.length) {
    const loneRevealedMayor =
      aliveKatils.length === 1 &&
      aliveNonKatils.length === 1 &&
      aliveNonKatils[0].role === 'baskan' &&
      aliveNonKatils[0].mayorRevealed;
    if (!loneRevealedMayor) {
      return {
        winner: 'katiller',
        winReason: 'Katiller köyün kontrolünü ele geçirdi! Katiller kazandı!',
      };
    }
  }

  return null;
}

export function resolveNight(room: Room): ResolutionOutcome {
  for (const p of room.players) {
    p.blockedLastNight = false;
  }

  // 1) Eskort blocks target
  let blockedPlayerId: string | null = null;
  const eskort = room.players.find((p) => p.alive && p.role === 'eskort');
  if (eskort && eskort.nightTargetId) {
    const target = room.players.find((p) => p.id === eskort.nightTargetId && p.alive);
    if (target) {
      blockedPlayerId = target.id;
      target.blockedLastNight = true;
      eskort.escortTotalBlocks += 1;
      if (target.role === 'katil') {
        eskort.escortKatilBlocks += 1;
      }
    }
  }

  // 2) Doktor protects target (if not blocked)
  let protectedPlayerId: string | null = null;
  const doktor = room.players.find((p) => p.alive && p.role === 'doktor');
  if (doktor) {
    const valid = getValidNightTargets(room, doktor);
    if (
      doktor.id !== blockedPlayerId &&
      doktor.nightTargetId &&
      valid.includes(doktor.nightTargetId)
    ) {
      protectedPlayerId = doktor.nightTargetId;
      doktor.doctorLastProtectedId = doktor.nightTargetId;
      if (doktor.nightTargetId === doktor.id) {
        doktor.doctorSelfProtectUsed = true;
      }
    } else {
      doktor.doctorLastProtectedId = null;
    }
  }

  // 3) Katil(s) choose kill target (blocked Katils don't contribute)
  const activeKatils = room.players.filter(
    (p) =>
      p.alive &&
      p.role === 'katil' &&
      p.id !== blockedPlayerId &&
      p.nightTargetId !== null,
  );

  let chosenKillTargetId: string | null = null;
  if (activeKatils.length > 0) {
    const tally = new Map<string, { count: number; lastSeq: number }>();
    for (const k of activeKatils) {
      const target = room.players.find(
        (p) => p.id === k.nightTargetId && p.alive && p.role !== 'katil',
      );
      if (!target) continue;
      const entry = tally.get(target.id) ?? { count: 0, lastSeq: 0 };
      entry.count += 1;
      entry.lastSeq = Math.max(entry.lastSeq, k.nightActionSeq);
      tally.set(target.id, entry);
    }

    let bestCount = -1;
    let bestSeq = -1;
    for (const [targetId, stats] of tally.entries()) {
      if (
        stats.count > bestCount ||
        (stats.count === bestCount && stats.lastSeq > bestSeq)
      ) {
        bestCount = stats.count;
        bestSeq = stats.lastSeq;
        chosenKillTargetId = targetId;
      }
    }
  }

  // 4) Apply outcome
  const effects: GameEventEffect[] = [];
  let savedPlayerId: string | null = null;
  let killedPlayerId: string | null = null;

  if (chosenKillTargetId) {
    if (chosenKillTargetId === protectedPlayerId) {
      savedPlayerId = chosenKillTargetId;
      if (doktor) doktor.doctorSaves += 1;
      effects.push('saved');
      room.morningReport = {
        round: room.round,
        killedPlayerId: null,
        killedPlayerName: null,
        killedPlayerRole: null,
        killedPlayerLastWill: null,
        eliminationDare: null,
        roleHiddenByFog: false,
        savedByDoctor: true,
        noKill: true,
      };
      addHistory(
        room,
        'save',
        `Gece ${room.round}: Doktor bir saldırıyı önledi! Kimse ölmedi.`,
        'morning_report',
      );
    } else {
      const victim = room.players.find((p) => p.id === chosenKillTargetId);
      if (victim) {
        victim.alive = false;
        if (!room.firstEliminatedId) room.firstEliminatedId = victim.id;
        killedPlayerId = victim.id;
        const hiddenByFog = room.activeSurpriseEvent === 'sisli_yilbasi';
        if (hiddenByFog) {
          room.hiddenRoleDeadIds.add(victim.id);
        }
        effects.push('kill');
        const lastWill = victim.lastWill.trim() || null;
        room.morningReport = {
          round: room.round,
          killedPlayerId: victim.id,
          killedPlayerName: victim.name,
          killedPlayerRole: hiddenByFog ? null : victim.role,
          killedPlayerLastWill: lastWill,
          eliminationDare: pickEliminationDare(room),
          roleHiddenByFog: hiddenByFog,
          savedByDoctor: false,
          noKill: false,
        };
        const roleLabel = victim.role ? ROLES[victim.role].name : 'Bilinmeyen';
        addHistory(
          room,
          'kill',
          hiddenByFog
            ? `Gece ${room.round}: ${victim.name} öldürüldü! (Sis yüzünden rolü belirsiz)`
            : `Gece ${room.round}: ${victim.name} (${roleLabel}) öldürüldü!`,
          'morning_report',
        );
      }
    }
  } else {
    effects.push('dawn');
    room.morningReport = {
      round: room.round,
      killedPlayerId: null,
      killedPlayerName: null,
      killedPlayerRole: null,
      killedPlayerLastWill: null,
      eliminationDare: null,
      roleHiddenByFog: false,
      savedByDoctor: false,
      noKill: true,
    };
    addHistory(
      room,
      'info',
      `Gece ${room.round}: Sakin bir gece geçti, kimse ölmedi.`,
      'morning_report',
    );
  }

  // Assign Sessizlik Laneti to a random living player when active
  if (room.activeSurpriseEvent === 'sessizlik_laneti') {
    const alivePool = room.players.filter((p) => p.alive);
    if (alivePool.length > 0) {
      const cursed = alivePool[Math.floor(Math.random() * alivePool.length)];
      room.silencedPlayerId = cursed.id;
      addHistory(
        room,
        'info',
        `🤐 Sessizlik Laneti: ${cursed.name} bu tur konuşamaz, sadece el-kol hareketi yapabilir!`,
        'morning_report',
      );
    }
  } else {
    room.silencedPlayerId = null;
  }

  // Record decoy night guesses for non-action roles (Köylü, Başkan, Soytarı)
  for (const p of room.players) {
    if (!p.alive) continue;
    if (p.role === 'koylu' || p.role === 'baskan') {
      if (p.nightTargetId) {
        p.totalNightGuesses += 1;
        const target = room.players.find((t) => t.id === p.nightTargetId);
        if (target?.role === 'katil') {
          p.accurateNightGuesses += 1;
        }
      }
    } else if (p.role === 'soytari') {
      if (p.nightTargetId) {
        p.totalNightGuesses += 1;
        p.jesterNightPredictId = p.nightTargetId;
      } else {
        p.jesterNightPredictId = null;
      }
    }
  }

  // Clear night selections after resolution
  for (const p of room.players) {
    p.nightTargetId = null;
    p.nightActionLocked = false;
  }

  // 5) Check win conditions
  const win = checkWinCondition(room);
  if (win) {
    room.winner = win.winner;
    room.winReason = win.winReason;
    room.phase = 'game_over';
    room.phaseEndsAt = null;
    room.awards = computeGameAwards(room);
    effects.push('fireworks');
    addHistory(room, 'win', win.winReason, 'game_over');
  } else {
    room.phase = 'morning_report';
    room.phaseEndsAt = Date.now() + PHASE_DURATIONS_MS.morning_report;
  }

  room.lastUpdatedAt = Date.now();
  return {
    effects,
    blockedPlayerId,
    savedPlayerId,
    killedPlayerId,
    phaseChangedTo: room.phase,
  };
}

export function revealMayor(
  room: Room,
  playerId: string,
): { ok: true; player: PlayerInternal } | { ok: false; error: string } {
  if (room.phase !== 'day_discussion' && room.phase !== 'day_voting') {
    return {
      ok: false,
      error: 'Başkanlığını sadece gündüz tartışma veya oylama sırasında ilan edebilirsin.',
    };
  }
  const player = room.players.find((p) => p.id === playerId);
  if (!player) return { ok: false, error: 'Oyuncu bulunamadı.' };
  if (!player.alive) return { ok: false, error: 'Ölü oyuncular rol açıklayamaz.' };
  if (player.role !== 'baskan') return { ok: false, error: 'Sen Başkan değilsin.' };
  if (player.mayorRevealed) return { ok: false, error: 'Başkanlığını zaten ilan ettin.' };

  player.mayorRevealed = true;
  addHistory(
    room,
    'mayor',
    `👑 ${player.name} Başkanlığını ilan etti! Artık oyu 2 sayılacak.`,
    room.phase,
  );
  room.lastUpdatedAt = Date.now();
  return { ok: true, player };
}

export function setPlayerReady(
  room: Room,
  playerId: string,
  ready = true,
): { ok: true; allReady: boolean } | { ok: false; error: string } {
  if (room.phase !== 'role_reveal' && room.phase !== 'day_discussion') {
    return { ok: false, error: 'Bu fazda hazır bildirimi yapılamaz.' };
  }
  const player = room.players.find((p) => p.id === playerId);
  if (!player) return { ok: false, error: 'Oyuncu bulunamadı.' };
  if (room.phase === 'day_discussion' && !player.alive) {
    return { ok: false, error: 'Ölü oyuncular hazır veremez.' };
  }
  player.ready = ready;
  room.lastUpdatedAt = Date.now();
  const relevant =
    room.phase === 'role_reveal' ? room.players : room.players.filter((p) => p.alive);
  return { ok: true, allReady: relevant.length > 0 && relevant.every((p) => p.ready) };
}

export function submitVote(
  room: Room,
  playerId: string,
  targetId: string,
): { ok: true; allVoted: boolean } | { ok: false; error: string } {
  if (room.phase !== 'day_voting') {
    return { ok: false, error: 'Oylama şu an açık değil.' };
  }
  const player = room.players.find((p) => p.id === playerId);
  if (!player) return { ok: false, error: 'Oyuncu bulunamadı.' };
  if (!player.alive) return { ok: false, error: 'Ölü oyuncular oy kullanamaz.' };

  if (targetId !== 'skip') {
    const target = room.players.find((p) => p.id === targetId && p.alive);
    if (!target) {
      return { ok: false, error: 'Geçersiz oy hedefi.' };
    }
  }

  player.voteTarget = targetId;
  room.lastUpdatedAt = Date.now();
  const allVoted = room.players.filter((p) => p.alive).every((p) => p.voteTarget !== null);
  return { ok: true, allVoted };
}

export function resolveVoting(room: Room): ResolutionOutcome {
  const tally: Record<string, number> = {};
  const voteDetails: VoteDetail[] = [];

  for (const voter of room.players) {
    if (!voter.alive || !voter.voteTarget) continue;
    const weight = voter.role === 'baskan' && voter.mayorRevealed ? 2 : 1;
    tally[voter.voteTarget] = (tally[voter.voteTarget] ?? 0) + weight;
    voteDetails.push({
      voterId: voter.id,
      voterName: voter.name,
      targetId: voter.voteTarget,
      weight,
    });
    if (voter.role !== 'katil' && voter.voteTarget !== 'skip') {
      const target = room.players.find((p) => p.id === voter.voteTarget);
      if (target && target.role === 'katil') {
        voter.accurateKatilVotes += 1;
      }
    }
  }

  // Evaluate Soytarı's night prediction against day votes
  for (const p of room.players) {
    if (p.role === 'soytari' && p.jesterNightPredictId) {
      if (voteDetails.some((vd) => vd.voterId === p.jesterNightPredictId && vd.targetId === p.id)) {
        p.accurateNightGuesses += 1;
      }
    }
    p.jesterNightPredictId = null;
  }

  const entries = Object.entries(tally);
  let eliminated: PlayerInternal | null = null;
  let isTie = false;
  let isSkipped = false;

  if (entries.length === 0) {
    isSkipped = true;
  } else {
    const maxVotes = Math.max(...entries.map(([, v]) => v));
    const leaders = entries.filter(([, v]) => v === maxVotes).map(([k]) => k);
    if (leaders.length > 1) {
      isTie = true;
    } else if (leaders[0] === 'skip') {
      isSkipped = true;
    } else {
      eliminated = room.players.find((p) => p.id === leaders[0]) ?? null;
    }
  }

  const effects: GameEventEffect[] = [];

  if (eliminated) {
    // Enter 15-second Sanık Kürsüsü (day_defense) before final elimination!
    room.defenseAccusedId = eliminated.id;
    room.pendingVoteDetails = voteDetails;
    room.pendingVoteTally = tally;
    for (const p of room.players) {
      p.defenseVerdict = null;
    }
    room.phase = 'day_defense';
    room.phaseEndsAt = Date.now() + PHASE_DURATIONS_MS.day_defense;
    addHistory(
      room,
      'vote',
      `⚖️ ${eliminated.name} sanık kürsüsüne çıkarıldı! 15 saniyelik savunma başladı.`,
      'day_defense',
    );
    room.lastUpdatedAt = Date.now();
    return {
      effects: ['night_fall'],
      blockedPlayerId: null,
      savedPlayerId: null,
      killedPlayerId: null,
      phaseChangedTo: 'day_defense',
    };
  }

  if (isTie) {
    effects.push('night_fall');
    addHistory(
      room,
      'vote',
      `Gündüz ${room.round}: Oylar eşit çıktı! Kimse asılmadı.`,
      'vote_result',
    );
  } else {
    effects.push('night_fall');
    addHistory(
      room,
      'vote',
      `Gündüz ${room.round}: Kimse asılmadı (Pas geçildi).`,
      'vote_result',
    );
  }

  room.voteResult = {
    round: room.round,
    eliminatedPlayerId: null,
    eliminatedPlayerName: null,
    eliminatedPlayerRole: null,
    eliminatedPlayerLastWill: null,
    eliminationDare: null,
    pardoned: false,
    pardonedPlayerName: null,
    isTie,
    isSkipped,
    jesterWon: false,
    tally,
    voteDetails,
  };

  room.phase = 'vote_result';
  room.phaseEndsAt = Date.now() + PHASE_DURATIONS_MS.vote_result;
  room.lastUpdatedAt = Date.now();
  return {
    effects,
    blockedPlayerId: null,
    savedPlayerId: null,
    killedPlayerId: null,
    phaseChangedTo: room.phase,
  };
}

export function resolveDefense(room: Room, rng: () => number = Math.random): ResolutionOutcome {
  const accused = room.defenseAccusedId
    ? room.players.find((p) => p.id === room.defenseAccusedId) ?? null
    : null;
  const tally = { ...room.pendingVoteTally };
  const voteDetails = [...room.pendingVoteDetails];

  let guiltyWeight = 0;
  let pardonWeight = 0;
  if (accused) {
    for (const p of room.players) {
      if (!p.alive || p.id === accused.id || !p.defenseVerdict) continue;
      const weight = p.role === 'baskan' && p.mayorRevealed ? 2 : 1;
      if (p.defenseVerdict === 'guilty') guiltyWeight += weight;
      else pardonWeight += weight;
    }
  }

  // Clear defense state
  room.defenseAccusedId = null;
  room.pendingVoteDetails = [];
  room.pendingVoteTally = {};
  for (const p of room.players) {
    p.defenseVerdict = null;
  }

  if (!accused) {
    room.voteResult = {
      round: room.round,
      eliminatedPlayerId: null,
      eliminatedPlayerName: null,
      eliminatedPlayerRole: null,
      eliminatedPlayerLastWill: null,
      eliminationDare: null,
      pardoned: false,
      pardonedPlayerName: null,
      isTie: false,
      isSkipped: true,
      jesterWon: false,
      tally,
      voteDetails,
    };
    room.phase = 'vote_result';
    room.phaseEndsAt = Date.now() + PHASE_DURATIONS_MS.vote_result;
    room.lastUpdatedAt = Date.now();
    return {
      effects: ['night_fall'],
      blockedPlayerId: null,
      savedPlayerId: null,
      killedPlayerId: null,
      phaseChangedTo: 'vote_result',
    };
  }

  if (pardonWeight > guiltyWeight) {
    room.voteResult = {
      round: room.round,
      eliminatedPlayerId: null,
      eliminatedPlayerName: null,
      eliminatedPlayerRole: null,
      eliminatedPlayerLastWill: null,
      eliminationDare: null,
      pardoned: true,
      pardonedPlayerName: accused.name,
      isTie: false,
      isSkipped: false,
      jesterWon: false,
      tally,
      voteDetails,
    };
    room.phase = 'vote_result';
    room.phaseEndsAt = Date.now() + PHASE_DURATIONS_MS.vote_result;
    addHistory(
      room,
      'save',
      `🎉 ${accused.name} savunmasıyla kendini kurtardı ve affedildi!`,
      'vote_result',
    );
    room.lastUpdatedAt = Date.now();
    return {
      effects: ['saved'],
      blockedPlayerId: null,
      savedPlayerId: accused.id,
      killedPlayerId: null,
      phaseChangedTo: 'vote_result',
    };
  }

  // Executed!
  accused.alive = false;
  if (!room.firstEliminatedId) room.firstEliminatedId = accused.id;
  const dare = pickEliminationDare(room, rng);
  const roleLabel = accused.role ? ROLES[accused.role].name : 'Bilinmeyen';
  const effects: GameEventEffect[] = [];
  let jesterWon = false;

  if (accused.role === 'soytari') {
    jesterWon = true;
    room.winner = 'soytari';
    room.winReason = `🃏 ${accused.name} (Soytarı) gündüz oylamasında asılarak tek başına kazandı!`;
    room.phase = 'game_over';
    room.phaseEndsAt = null;
    effects.push('jester_win', 'fireworks');
    addHistory(room, 'jester', room.winReason, 'game_over');
  } else {
    effects.push('kill');
    addHistory(
      room,
      'vote',
      `Gündüz ${room.round}: ${accused.name} (${roleLabel}) oylamayla asıldı.`,
      'vote_result',
    );
  }

  room.voteResult = {
    round: room.round,
    eliminatedPlayerId: accused.id,
    eliminatedPlayerName: accused.name,
    eliminatedPlayerRole: accused.role,
    eliminatedPlayerLastWill: accused.lastWill.trim() || null,
    eliminationDare: dare,
    pardoned: false,
    pardonedPlayerName: null,
    isTie: false,
    isSkipped: false,
    jesterWon,
    tally,
    voteDetails,
  };

  if (jesterWon) {
    room.awards = computeGameAwards(room);
  } else {
    const win = checkWinCondition(room);
    if (win) {
      room.winner = win.winner;
      room.winReason = win.winReason;
      room.phase = 'game_over';
      room.phaseEndsAt = null;
      room.awards = computeGameAwards(room);
      effects.push('fireworks');
      addHistory(room, 'win', win.winReason, 'game_over');
    } else {
      room.phase = 'vote_result';
      room.phaseEndsAt = Date.now() + PHASE_DURATIONS_MS.vote_result;
    }
  }

  room.lastUpdatedAt = Date.now();
  return {
    effects,
    blockedPlayerId: null,
    savedPlayerId: null,
    killedPlayerId: accused.id,
    phaseChangedTo: room.phase,
  };
}

export function computeGameAwards(room: Room): GameAward[] {
  const awards: GameAward[] = [];

  // 1) Soytarı victory award
  if (room.winner === 'soytari' && room.voteResult?.eliminatedPlayerId) {
    const j = room.players.find((p) => p.id === room.voteResult?.eliminatedPlayerId);
    if (j) {
      awards.push({
        id: 'jester',
        emoji: '🃏',
        title: 'Kaos İmparatoru',
        winnerName: j.name,
        winnerPlayerId: j.id,
        detail: 'Herkesi kandırıp kendini astırdı!',
      });
    }
  }

  // 2) Best Doctor
  const topDoctor = [...room.players]
    .filter((p) => p.doctorSaves > 0)
    .sort((a, b) => b.doctorSaves - a.doctorSaves)[0];
  if (topDoctor) {
    awards.push({
      id: 'doctor',
      emoji: '🩺',
      title: 'Yılın Kurtarıcısı',
      winnerName: topDoctor.name,
      winnerPlayerId: topDoctor.id,
      detail: `Tam ${topDoctor.doctorSaves} kez hayat kurtardı!`,
    });
  }

  // 3) Escort Chaos Master (prioritize blocking Katils)
  const topEscort = [...room.players]
    .filter((p) => p.escortKatilBlocks > 0 || p.escortTotalBlocks > 0)
    .sort((a, b) => b.escortKatilBlocks - a.escortKatilBlocks || b.escortTotalBlocks - a.escortTotalBlocks)[0];
  if (topEscort) {
    awards.push({
      id: 'escort',
      emoji: '💋',
      title: 'Kaos Ustası',
      winnerName: topEscort.name,
      winnerPlayerId: topEscort.id,
      detail:
        topEscort.escortKatilBlocks > 0
          ? `${topEscort.escortKatilBlocks} kez Katili durdurdu!`
          : `${topEscort.escortTotalBlocks} gece birilerini oyaladı!`,
    });
  }

  // 4) Psychic Ghost (guessed a real Katil)
  const psychic = room.players.find((p) => {
    if (p.alive || !p.ghostGuessId) return false;
    const suspect = room.players.find((s) => s.id === p.ghostGuessId);
    return suspect?.role === 'katil';
  });
  if (psychic) {
    awards.push({
      id: 'psychic',
      emoji: '🔮',
      title: 'Medyum Hayalet',
      winnerName: psychic.name,
      winnerPlayerId: psychic.id,
      detail: 'Öbür taraftan Katili doğru tahmin etti!',
    });
  }

  // 5) Sharpest Judge (non-katil voting Katil most accurately)
  const topJudge = [...room.players]
    .filter((p) => p.role !== 'katil' && p.accurateKatilVotes > 0)
    .sort((a, b) => b.accurateKatilVotes - a.accurateKatilVotes)[0];
  if (topJudge) {
    awards.push({
      id: 'judge',
      emoji: '⚖️',
      title: 'Keskin Yargıç',
      winnerName: topJudge.name,
      winnerPlayerId: topJudge.id,
      detail: `${topJudge.accurateKatilVotes} kez doğruca Katili oyladı!`,
    });
  }

  // 5b) Sixth Sense (best night guess among Köylü, Başkan, Soytarı)
  const topSixthSense = [...room.players]
    .filter(
      (p) =>
        (p.role === 'koylu' || p.role === 'baskan' || p.role === 'soytari') &&
        p.accurateNightGuesses > 0,
    )
    .sort(
      (a, b) =>
        b.accurateNightGuesses - a.accurateNightGuesses ||
        a.totalNightGuesses - b.totalNightGuesses,
    )[0];
  if (topSixthSense) {
    awards.push({
      id: 'sixth_sense',
      emoji: '🕵️',
      title: 'Altıncı His',
      winnerName: topSixthSense.name,
      winnerPlayerId: topSixthSense.id,
      detail:
        topSixthSense.role === 'soytari'
          ? `${topSixthSense.accurateNightGuesses}/${topSixthSense.totalNightGuesses} gece öngörüsünde kendini hedef alacak kişiyi bildi!`
          : `${topSixthSense.accurateNightGuesses}/${topSixthSense.totalNightGuesses} gece tahmininde Katili sezdi!`,
    });
  }

  // 6) Master Liar (surviving Katil when Katils win)
  if (room.winner === 'katiller') {
    const smoothKatil = room.players.find((p) => p.role === 'katil' && p.alive);
    if (smoothKatil) {
      awards.push({
        id: 'liar',
        emoji: '🎭',
        title: 'Usta Yalancı',
        winnerName: smoothKatil.name,
        winnerPlayerId: smoothKatil.id,
        detail: 'Hiç yakalanmadan oyunu bitirdi!',
      });
    }
  }

  // 7) First Eliminated Unlucky
  if (room.firstEliminatedId) {
    const unlucky = room.players.find((p) => p.id === room.firstEliminatedId);
    if (unlucky && !awards.some((a) => a.winnerPlayerId === unlucky.id && a.id === 'jester')) {
      awards.push({
        id: 'unlucky',
        emoji: '🎯',
        title: 'İlk Giden Şanssız',
        winnerName: unlucky.name,
        winnerPlayerId: unlucky.id,
        detail: 'İlk elenen oyuncu oldu, afiyet olsun!',
      });
    }
  }

  return awards.slice(0, 7);
}

export function buildPlayerSnapshot(
  room: Room,
  viewerPlayerId: string,
  options?: { isOriginalHost?: boolean },
): GameStateSnapshot {
  const viewer = room.players.find((p) => p.id === viewerPlayerId) ?? room.players[0];
  const isGameOver = room.phase === 'game_over';
  const hiddenLiveVotes =
    room.phase === 'day_voting' && room.activeSurpriseEvent === 'kar_firtinasi';
  const showVoteTargets =
    !hiddenLiveVotes &&
    (room.phase === 'day_voting' || room.phase === 'vote_result' || isGameOver);
  const isHostController = Boolean(options?.isOriginalHost || viewer?.isHost);

  const players: PlayerPublic[] = room.players.map((p) => {
    const shouldRevealRole =
      isGameOver || p.mayorRevealed || (!p.alive && !room.hiddenRoleDeadIds.has(p.id));
    return {
      id: p.id,
      name: p.name,
      avatar: p.avatar,
      alive: p.alive,
      connected: p.connected,
      isHost: p.isHost,
      isBot: p.isBot,
      mayorRevealed: p.mayorRevealed,
      revealedRole: shouldRevealRole ? p.role : null,
      ready: p.ready,
      nightReady: room.phase === 'night' && p.alive && p.nightActionLocked,
      hasVoted: p.voteTarget !== null,
      voteTarget: showVoteTargets ? p.voteTarget : null,
    };
  });

  const fellowKatilIds =
    viewer && viewer.role === 'katil'
      ? room.players
          .filter((p) => p.role === 'katil' && p.id !== viewer.id)
          .map((p) => p.id)
      : [];

  const fellowKatilSelections: Record<string, string> = {};
  if (viewer && viewer.role === 'katil' && room.phase === 'night') {
    for (const kId of fellowKatilIds) {
      const k = room.players.find((p) => p.id === kId);
      if (k && k.alive && k.nightTargetId) {
        fellowKatilSelections[kId] = k.nightTargetId;
      }
    }
  }

  const me: PrivatePlayerState = viewer
    ? {
        playerId: viewer.id,
        role: viewer.role,
        fellowKatilIds,
        fellowKatilSelections,
        nightTargetId: viewer.nightTargetId,
        nightActionLocked: viewer.nightActionLocked,
        blockedLastNight: viewer.blockedLastNight,
        doctorLastProtectedId: viewer.doctorLastProtectedId,
        doctorSelfProtectUsed: viewer.doctorSelfProtectUsed,
        validNightTargetIds:
          room.phase === 'night' ? getValidNightTargets(room, viewer) : [],
        lastWill: viewer.lastWill,
        myVoteTarget: viewer.voteTarget,
        whispersLeftThisRound: Math.max(
          0,
          MAX_WHISPERS_PER_ROUND - viewer.whispersSentThisRound,
        ),
        ghostGuessId: viewer.ghostGuessId,
        ghostBooCooldownUntil:
          viewer.lastBooAt > 0 ? viewer.lastBooAt + GHOST_BOO_COOLDOWN_MS : 0,
        myAccuseTargetId: viewer.accuseTargetId,
        myDefenseVerdict: viewer.defenseVerdict,
      }
    : {
        playerId: viewerPlayerId,
        role: null,
        fellowKatilIds: [],
        fellowKatilSelections: {},
        nightTargetId: null,
        nightActionLocked: false,
        blockedLastNight: false,
        doctorLastProtectedId: null,
        doctorSelfProtectUsed: false,
        validNightTargetIds: [],
        lastWill: '',
        myVoteTarget: null,
        whispersLeftThisRound: 0,
        ghostGuessId: null,
        ghostBooCooldownUntil: 0,
        myAccuseTargetId: null,
        myDefenseVerdict: null,
      };

  const { accusations, mostAccusedPlayerId } = computeAccusations(room);
  const defenseState = computeDefenseState(room);
  const silencedPlayerName = room.silencedPlayerId
    ? (room.players.find((p) => p.id === room.silencedPlayerId)?.name ?? null)
    : null;

  const canSeeSimSpoilers =
    room.simulationMode && room.simulationRevealAll && isHostController;

  const simPlayers: SimulationPlayerInfo[] | undefined = canSeeSimSpoilers
    ? room.players.map((p) => ({
        id: p.id,
        name: p.name,
        role: p.role,
        alive: p.alive,
        isBot: p.isBot,
        nightTargetId: p.nightTargetId,
      }))
    : undefined;

  return {
    roomCode: room.roomCode,
    phase: room.phase,
    round: room.round,
    phaseEndsAt: room.phaseEndsAt,
    players,
    me,
    isHostController,
    hasDisplayHost: room.hasDisplayHost,
    morningReport: room.morningReport,
    voteResult: room.voteResult,
    winner: room.winner,
    winReason: room.winReason,
    history: room.history,
    surpriseEventsEnabled: room.surpriseEventsEnabled,
    activeSurpriseEvent: room.activeSurpriseEvent,
    silencedPlayerId: room.silencedPlayerId,
    silencedPlayerName,
    accusations,
    mostAccusedPlayerId,
    defenseState,
    hiddenLiveVotes,
    whispers: room.whispers,
    awards: room.awards,
    aiEnabled: Boolean(process.env.NVIDIA_API_KEY && process.env.NVIDIA_API_KEY.trim().length > 10),
    oracleComment: room.oracleComment,
    oracleLoading: room.oracleLoading,
    newspaper: room.newspaper,
    newspaperLoading: room.newspaperLoading,
    simulation: {
      enabled: room.simulationMode,
      speed: room.simulationSpeed,
      revealAll: room.simulationRevealAll,
      isControllingOriginalHost: viewer?.id === room.originalHostId,
      originalHostId: room.originalHostId,
      players: simPlayers,
    },
  };
}

export function buildDisplaySnapshot(room: Room): DisplayStateSnapshot {
  const isGameOver = room.phase === 'game_over';
  const hiddenLiveVotes =
    room.phase === 'day_voting' && room.activeSurpriseEvent === 'kar_firtinasi';
  const showVoteTargets =
    !hiddenLiveVotes &&
    (room.phase === 'day_voting' || room.phase === 'vote_result' || isGameOver);

  const players: PlayerPublic[] = room.players.map((p) => {
    const shouldRevealRole =
      isGameOver || p.mayorRevealed || (!p.alive && !room.hiddenRoleDeadIds.has(p.id));
    return {
      id: p.id,
      name: p.name,
      avatar: p.avatar,
      alive: p.alive,
      connected: p.connected,
      isHost: p.isHost,
      isBot: p.isBot,
      mayorRevealed: p.mayorRevealed,
      revealedRole: shouldRevealRole ? p.role : null,
      ready: p.ready,
      nightReady: room.phase === 'night' && p.alive && p.nightActionLocked,
      hasVoted: p.voteTarget !== null,
      voteTarget: showVoteTargets ? p.voteTarget : null,
    };
  });

  const nightActors = room.players.filter((p) => p.alive && p.role !== null);
  const lockedActors = nightActors.filter((p) => {
    const valid = getValidNightTargets(room, p);
    return valid.length === 0 || p.nightActionLocked;
  }).length;

  const { accusations, mostAccusedPlayerId } = computeAccusations(room);
  const defenseState = computeDefenseState(room);
  const silencedPlayerName = room.silencedPlayerId
    ? (room.players.find((p) => p.id === room.silencedPlayerId)?.name ?? null)
    : null;

  const simPlayers: SimulationPlayerInfo[] | undefined =
    room.simulationMode && room.simulationRevealAll
      ? room.players.map((p) => ({
          id: p.id,
          name: p.name,
          role: p.role,
          alive: p.alive,
          isBot: p.isBot,
          nightTargetId: p.nightTargetId,
        }))
      : undefined;

  return {
    roomCode: room.roomCode,
    phase: room.phase,
    round: room.round,
    phaseEndsAt: room.phaseEndsAt,
    players,
    nightProgress: {
      totalActors: nightActors.length,
      lockedActors,
    },
    morningReport: room.morningReport,
    voteResult: room.voteResult,
    winner: room.winner,
    winReason: room.winReason,
    history: room.history,
    surpriseEventsEnabled: room.surpriseEventsEnabled,
    activeSurpriseEvent: room.activeSurpriseEvent,
    silencedPlayerId: room.silencedPlayerId,
    silencedPlayerName,
    accusations,
    mostAccusedPlayerId,
    defenseState,
    hiddenLiveVotes,
    whispers: room.whispers,
    awards: room.awards,
    aiEnabled: Boolean(process.env.NVIDIA_API_KEY && process.env.NVIDIA_API_KEY.trim().length > 10),
    oracleComment: room.oracleComment,
    oracleLoading: room.oracleLoading,
    newspaper: room.newspaper,
    newspaperLoading: room.newspaperLoading,
    simulation: {
      enabled: room.simulationMode,
      speed: room.simulationSpeed,
      revealAll: room.simulationRevealAll,
      players: simPlayers,
    },
  };
}
