import crypto from 'node:crypto';
import {
  sanitizeAvatar,
  type AvatarConfig,
  type GameMatchRanking,
  type GameMatchResult,
  type HubPlayer,
} from '@fun-time/shared';
import {
  ALL_POWER_PLAYS,
  CLASSIC_BASE_POWER_PLAYS,
  CLASSIC_POWER_PLAYS,
  DEFAULT_SETTINGS,
  DOOR_CATEGORIES,
  FULL_BASE_POWER_PLAYS,
  MATCH_PRESETS,
  MAX_PYRAMID_TURNS,
  PHASE_DURATIONS_MS,
  POWER_PLAY_META,
  PYRAMID_APEX_STEP,
  PYRAMID_STEP_TRAPS,
} from '../shared/constants.ts';
import type {
  BasePowerPlayId,
  ChallengeActionPayload,
  ChallengeActionResult,
  ChallengeItem,
  ChallengeKind,
  DoorOption,
  GamePhase,
  IncomingSabotage,
  KnowledgeAward,
  KnowledgeChallengeSummary,
  KnowledgePlayer,
  KnowledgeQuestion,
  KnowledgeSettings,
  KnowledgeSnapshot,
  NemesisPair,
  PowerPlayId,
  PowerPlayNotice,
  PublicChallengePayload,
  PublicKnowledgePlayer,
  RoundModifier,
  SelfiePropId,
  TopicSuggestion,
} from '../shared/types.ts';
import {
  LINKING_CHALLENGES,
  SCRATCH_CHALLENGES,
  SORTING_CHALLENGES,
  TIMELINE_CHALLENGES,
  WHEEL_CHALLENGES,
  filterQuestionsByTheme,
} from './questionBank.ts';

const BOT_NAMES = ['Aylin Bot', 'Berk Bot', 'Ceyda Bot', 'Deniz Bot', 'Eren Bot', 'Feyza Bot', 'Gökhan Bot'];
const BOT_COLORS = ['#3b82f6', '#ec4899', '#10b981', '#f59e0b', '#8b5cf6', '#ef4444', '#06b6d4'];
const BOT_BASES = ['penguen', 'ayi', 'tilki', 'kedi', 'panda', 'baykus', 'rengeyi'];
const VALID_PROPS = new Set<SelfiePropId>([
  'none',
  'crown',
  'wizard',
  'sunglasses',
  'hotdog',
  'disco',
  'cowboy',
  'party',
  'ninja',
  'alien',
]);
const CHALLENGE_SEQUENCE: ChallengeKind[] = ['timeline', 'scratch', 'linking', 'sorting', 'wheel'];

function shuffle<T>(arr: T[]): T[] {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = crypto.randomInt(i + 1);
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function pickRandom<T>(arr: T[]): T {
  return arr[crypto.randomInt(arr.length)];
}

export class KnowledgeGameEngine {
  public readonly roomCode: string;
  public phase: GamePhase = 'lobby';
  public phaseStartedAt = Date.now();
  public phaseEndsAt: number | null = null;
  public roundIndex = 0;
  public challengeNumber = 0;
  public pyramidTurn = 0;
  public settings: KnowledgeSettings = { ...DEFAULT_SETTINGS };
  public customQuestions: KnowledgeQuestion[] = [];
  public players = new Map<string, KnowledgePlayer>();
  public doors: DoorOption[] = [];
  public selectedDoorId: string | null = null;
  public branchedFromLabel: string | null = null;
  public currentQuestion: KnowledgeQuestion | null = null;
  public fastestPlayerId: string | null = null;
  public currentChallenge: ChallengeItem | null = null;
  public shuffledRightItems: Array<{ id: string; text: string }> = [];
  public shuffledTimelineEvents: Array<{ id: string; text: string }> = [];
  public challengeSummary: KnowledgeChallengeSummary | null = null;
  public winnerPlayerId: string | null = null;
  public awards: KnowledgeAward[] = [];
  public powerPlayNotices: PowerPlayNotice[] = [];
  public pileOnTargetId: string | null = null;
  public announcement: string | null = null;
  public roundModifier: RoundModifier = 'normal';
  public topicSuggestions: TopicSuggestion[] = [];
  public nemesisPair: NemesisPair | null = null;
  public victoryRoast: string | null = null;

  private usedQuestionIds = new Set<string>();
  private usedChallengeIds = new Set<string>();
  private lastNextDoorTags: string[] = [];
  private completedChallengesThisMatch = new Set<number>();
  private sabotageMatrix = new Map<string, number>();
  private aiCustomDoors: Array<{
    id: string;
    label: string;
    suggestedByName: string;
    questions: KnowledgeQuestion[];
    used: boolean;
  }> = [];
  private matchSeq = 1;
  private onMatchFinished: ((result: GameMatchResult) => void) | null = null;
  private aiConfigured = false;
  private reportedMatch = false;

  constructor(
    roomCode: string,
    opts?: { onMatchFinished?: (result: GameMatchResult) => void; aiConfigured?: boolean },
  ) {
    this.roomCode = roomCode.toUpperCase();
    this.onMatchFinished = opts?.onMatchFinished ?? null;
    this.aiConfigured = Boolean(opts?.aiConfigured);
  }

  seedHubPlayers(hubPlayers: HubPlayer[]): void {
    for (const hp of hubPlayers) {
      this.addOrUpdatePlayer({
        playerId: hp.playerId,
        name: hp.name,
        avatar: hp.avatar,
        connected: hp.connected,
        isBot: false,
      });
    }
  }

  addOrUpdatePlayer(input: {
    playerId: string;
    name: string;
    avatar: AvatarConfig;
    connected?: boolean;
    isBot?: boolean;
  }): KnowledgePlayer {
    const existing = this.players.get(input.playerId);
    if (existing) {
      existing.name = input.name.trim().slice(0, 22) || existing.name;
      existing.avatar = sanitizeAvatar(input.avatar);
      if (typeof input.connected === 'boolean') existing.connected = input.connected;
      return existing;
    }
    const created: KnowledgePlayer = {
      playerId: input.playerId,
      name: input.name.trim().slice(0, 22) || 'Oyuncu',
      avatar: sanitizeAvatar(input.avatar),
      selfieDataUrl: null,
      selfieProp: 'none',
      isBot: Boolean(input.isBot),
      connected: input.connected ?? true,
      score: 0,
      streak: 0,
      pyramidStep: 0,
      lastStepDelta: 0,
      lastScoreDelta: 0,
      correctCount: 0,
      totalAnswerMs: 0,
      fastestCount: 0,
      sabotagesSent: 0,
      sabotagesSurvived: 0,
      challengeScore: 0,
      challengeStreak: 0,
      currentDoorVote: null,
      currentAnswerIndex: null,
      currentAnswerMs: null,
      handPowerPlays: [],
      chosenPowerPlay: null,
      incomingPowerPlays: [],
      sabotageCleared: true,
      sabotageProgressPct: 100,
      reflectShieldAvailable: true,
      reflectActiveThisRound: false,
      sabotagesReflected: 0,
      clutchAnswers: 0,
      wagerWon: 0,
      currentWagerPct: 0,
      challengeProgress: 0,
      challengeDone: false,
      challengeMatchedPairIds: [],
      challengeItemCursor: 0,
    };
    this.players.set(created.playerId, created);
    return created;
  }

  setPlayerConnected(playerId: string, connected: boolean): void {
    const p = this.players.get(playerId);
    if (p && !p.isBot) p.connected = connected;
  }

  setPlayerSelfie(playerId: string, dataUrl: string | null | undefined, prop?: SelfiePropId): { ok: boolean; error?: string } {
    const p = this.players.get(playerId);
    if (!p) return { ok: false, error: 'Oyuncu bulunamadı.' };

    if (prop !== undefined) {
      if (!VALID_PROPS.has(prop)) return { ok: false, error: 'Geçersiz aksesuar.' };
      p.selfieProp = prop;
    }

    if (dataUrl === null) {
      p.selfieDataUrl = null;
      return { ok: true };
    }
    if (typeof dataUrl === 'string' && dataUrl.length > 0) {
      if (dataUrl.length > 95_000) {
        return { ok: false, error: 'Selfie boyutu çok büyük (maks. 95 KB).' };
      }
      if (!/^data:image\/(jpeg|jpg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(dataUrl)) {
        return { ok: false, error: 'Geçersiz selfie görsel formatı.' };
      }
      p.selfieDataUrl = dataUrl;
    }
    return { ok: true };
  }

  addBots(count: number): { ok: boolean; added: number; error?: string } {
    const maxTotal = 8;
    const available = maxTotal - this.players.size;
    if (available <= 0) return { ok: false, added: 0, error: 'En fazla 8 oyuncu olabilir.' };
    const toAdd = Math.max(1, Math.min(available, Math.floor(count || 3)));
    let added = 0;
    for (let i = 0; i < toAdd; i++) {
      const idx = this.players.size + i;
      const baseName = BOT_NAMES.find((n) => !Array.from(this.players.values()).some((p) => p.name === n)) || `Bot ${idx + 1}`;
      const pid = `kp_bot_${crypto.randomBytes(3).toString('hex')}`;
      this.addOrUpdatePlayer({
        playerId: pid,
        name: baseName,
        avatar: sanitizeAvatar({
          base: BOT_BASES[idx % BOT_BASES.length],
          color: BOT_COLORS[idx % BOT_COLORS.length],
          hat: 'yok',
          detail: 'yok',
        }),
        connected: true,
        isBot: true,
      });
      added += 1;
    }
    return { ok: true, added };
  }

  clearBots(): void {
    for (const [id, p] of this.players.entries()) {
      if (p.isBot) this.players.delete(id);
    }
  }

  updateSettings(partial: Partial<KnowledgeSettings>): KnowledgeSettings {
    if (partial.matchLength === 'short' || partial.matchLength === 'classic' || partial.matchLength === 'marathon') {
      this.settings.matchLength = partial.matchLength;
    }
    if (typeof partial.questionSec === 'number' && Number.isFinite(partial.questionSec)) {
      this.settings.questionSec = Math.max(10, Math.min(30, Math.round(partial.questionSec)));
    }
    if (partial.powerPlayMode === 'classic5' || partial.powerPlayMode === 'full8' || partial.powerPlayMode === 'off') {
      this.settings.powerPlayMode = partial.powerPlayMode;
    }
    if (typeof partial.comebackDoubleTrouble === 'boolean') {
      this.settings.comebackDoubleTrouble = partial.comebackDoubleTrouble;
    }
    if (
      partial.packTheme === 'mixed' ||
      partial.packTheme === 'turkey_pop' ||
      partial.packTheme === 'decades' ||
      partial.packTheme === 'cinema_music_games' ||
      partial.packTheme === 'science_world' ||
      partial.packTheme === 'custom'
    ) {
      this.settings.packTheme = partial.packTheme;
    }
    if (typeof partial.voiceEnabled === 'boolean') {
      this.settings.voiceEnabled = partial.voiceEnabled;
    }
    return { ...this.settings };
  }

  setCustomQuestions(questions: KnowledgeQuestion[]): void {
    this.customQuestions = questions.slice(0, 60);
    if (this.customQuestions.length >= 4) {
      this.settings.packTheme = 'custom';
    }
  }

  private setPhase(phase: GamePhase, durationMs: number | null): void {
    this.phase = phase;
    this.phaseStartedAt = Date.now();
    this.phaseEndsAt = durationMs !== null ? this.phaseStartedAt + durationMs : null;
  }

  private getMatchPreset() {
    return MATCH_PRESETS[this.settings.matchLength];
  }

  private resetPlayerMatchStats(): void {
    for (const p of this.players.values()) {
      p.score = 0;
      p.streak = 0;
      p.pyramidStep = 0;
      p.lastStepDelta = 0;
      p.lastScoreDelta = 0;
      p.correctCount = 0;
      p.totalAnswerMs = 0;
      p.fastestCount = 0;
      p.sabotagesSent = 0;
      p.sabotagesSurvived = 0;
      p.challengeScore = 0;
      p.challengeStreak = 0;
      p.currentDoorVote = null;
      p.currentAnswerIndex = null;
      p.currentAnswerMs = null;
      p.handPowerPlays = [];
      p.chosenPowerPlay = null;
      p.incomingPowerPlays = [];
      p.sabotageCleared = true;
      p.sabotageProgressPct = 100;
      p.reflectShieldAvailable = true;
      p.reflectActiveThisRound = false;
      p.sabotagesReflected = 0;
      p.clutchAnswers = 0;
      p.wagerWon = 0;
      p.currentWagerPct = 0;
      p.challengeProgress = 0;
      p.challengeDone = false;
      p.challengeMatchedPairIds = [];
      p.challengeItemCursor = 0;
    }
  }

  private getQuestionPool(): KnowledgeQuestion[] {
    return filterQuestionsByTheme(this.settings.packTheme, this.customQuestions);
  }

  startMatch(): { ok: boolean; error?: string } {
    if (this.players.size < 1) {
      return { ok: false, error: 'Başlamak için en az 1 oyuncu (veya bot) gerekli.' };
    }
    this.resetPlayerMatchStats();
    this.usedQuestionIds.clear();
    this.usedChallengeIds.clear();
    this.completedChallengesThisMatch.clear();
    this.sabotageMatrix.clear();
    this.lastNextDoorTags = [];
    this.roundIndex = 0;
    this.challengeNumber = 0;
    this.pyramidTurn = 0;
    this.roundModifier = 'normal';
    this.nemesisPair = null;
    this.victoryRoast = null;
    this.winnerPlayerId = null;
    this.awards = [];
    this.powerPlayNotices = [];
    this.pileOnTargetId = null;
    this.challengeSummary = null;
    this.reportedMatch = false;
    this.enterDoorVote();
    return { ok: true };
  }

  returnToLobby(): void {
    this.resetPlayerMatchStats();
    this.currentQuestion = null;
    this.currentChallenge = null;
    this.challengeSummary = null;
    this.doors = [];
    this.powerPlayNotices = [];
    this.pileOnTargetId = null;
    this.announcement = null;
    this.roundModifier = 'normal';
    this.nemesisPair = null;
    this.victoryRoast = null;
    this.winnerPlayerId = null;
    this.awards = [];
    this.setPhase('lobby', null);
  }

  private enterDoorVote(): void {
    this.roundIndex += 1;
    const preset = this.getMatchPreset();
    if (this.roundIndex === preset.quizRounds) {
      this.roundModifier = 'golden_2x';
    } else if (this.roundIndex === preset.quizRounds - 1 && preset.quizRounds >= 3) {
      this.roundModifier = 'wager';
    } else if (this.settings.matchLength === 'marathon' && this.roundIndex === 5) {
      this.roundModifier = 'golden_2x';
    } else {
      this.roundModifier = 'normal';
    }

    this.currentQuestion = null;
    this.selectedDoorId = null;
    this.fastestPlayerId = null;
    this.powerPlayNotices = [];
    this.pileOnTargetId = null;

    for (const p of this.players.values()) {
      p.currentDoorVote = null;
      p.currentAnswerIndex = null;
      p.currentAnswerMs = null;
      p.incomingPowerPlays = [];
      p.chosenPowerPlay = null;
      p.reflectActiveThisRound = false;
      p.sabotageCleared = true;
      p.sabotageProgressPct = 100;
      p.currentWagerPct = 0;
      p.lastScoreDelta = 0;
    }

    const pool = this.getQuestionPool();
    const availableCats = new Set(pool.filter((q) => !this.usedQuestionIds.has(q.id)).map((q) => q.categoryId));
    const catList = DOOR_CATEGORIES.filter((c) => availableCats.size === 0 || availableCats.has(c.id));

    const branched: DoorOption[] = [];
    const unusedAiDoor = this.aiCustomDoors.find((d) => !d.used && d.questions.length > 0);
    if (unusedAiDoor) {
      branched.push({
        id: unusedAiDoor.id,
        label: unusedAiDoor.label,
        emoji: '✨',
        accent: '#facc15',
        isAiCustom: true,
        suggestedByName: unusedAiDoor.suggestedByName,
        voterIds: [],
      });
    }

    const branchLabel = this.lastNextDoorTags.length > 0 ? this.branchedFromLabel : null;

    if (this.lastNextDoorTags.length > 0) {
      for (const tag of this.lastNextDoorTags) {
        const meta = DOOR_CATEGORIES.find((c) => c.id === tag);
        if (meta && !branched.some((d) => d.id === meta.id) && (availableCats.size === 0 || availableCats.has(meta.id))) {
          branched.push({
            id: meta.id,
            label: meta.label,
            emoji: meta.emoji,
            accent: meta.accent,
            branchedFrom: branchLabel || 'Önceki soru',
            voterIds: [],
          });
        }
        if (branched.length >= 2) break;
      }
    }

    const remaining = shuffle(catList.filter((c) => !branched.some((b) => b.id === c.id)));
    for (const meta of remaining) {
      if (branched.length >= 4) break;
      branched.push({
        id: meta.id,
        label: meta.label,
        emoji: meta.emoji,
        accent: meta.accent,
        voterIds: [],
      });
    }

    // Safety guarantee: always 4 doors
    for (const meta of shuffle(DOOR_CATEGORIES)) {
      if (branched.length >= 4) break;
      if (!branched.some((b) => b.id === meta.id)) {
        branched.push({ id: meta.id, label: meta.label, emoji: meta.emoji, accent: meta.accent, voterIds: [] });
      }
    }

    this.doors = shuffle(branched);
    const modPrefix =
      this.roundModifier === 'golden_2x'
        ? '✨ ALTIN 2× PUAN TURU! '
        : this.roundModifier === 'wager'
          ? '🎲 RİSKLİ BAHİS TURU! '
          : '';
    this.announcement = `${modPrefix}${
      branchLabel
        ? 'Önceki sorudan dallanan kapılar hazır! İstediğin kapıya oy ver!'
        : `${this.roundIndex}. Tur başlıyor! Hangi kapıdan geçiyoruz?`
    }`;
    this.setPhase('door_vote', PHASE_DURATIONS_MS.door_vote);
  }

  castDoorVote(playerId: string, doorId: string): { ok: boolean; error?: string } {
    if (this.phase !== 'door_vote') return { ok: false, error: 'Şu an kapı oylaması aşaması değil.' };
    const player = this.players.get(playerId);
    if (!player) return { ok: false, error: 'Oyuncu bulunamadı.' };
    if (!this.doors.some((d) => d.id === doorId)) return { ok: false, error: 'Geçersiz kapı.' };

    player.currentDoorVote = doorId;
    for (const d of this.doors) {
      d.voterIds = Array.from(this.players.values())
        .filter((p) => p.currentDoorVote === d.id)
        .map((p) => p.playerId);
    }
    return { ok: true };
  }

  areAllDoorsVoted(): boolean {
    if (this.players.size === 0) return false;
    for (const p of this.players.values()) {
      if (p.connected && !p.currentDoorVote) return false;
    }
    return true;
  }

  resolveDoorVote(): void {
    if (this.phase !== 'door_vote') return;
    let maxVotes = -1;
    let winners: DoorOption[] = [];
    for (const d of this.doors) {
      if (d.voterIds.length > maxVotes) {
        maxVotes = d.voterIds.length;
        winners = [d];
      } else if (d.voterIds.length === maxVotes) {
        winners.push(d);
      }
    }
    const chosenDoor = winners.length > 0 ? pickRandom(winners) : pickRandom(this.doors);
    this.selectedDoorId = chosenDoor.id;

    // Pick question matching door category (or AI custom door!)
    const aiDoor = this.aiCustomDoors.find((d) => d.id === chosenDoor.id);
    let picked: KnowledgeQuestion;
    if (aiDoor && aiDoor.questions.length > 0) {
      const unused = aiDoor.questions.filter((q) => !this.usedQuestionIds.has(q.id));
      picked = unused.length > 0 ? pickRandom(unused) : pickRandom(aiDoor.questions);
      aiDoor.used = true;
    } else {
      const pool = this.getQuestionPool();
      let candidates = pool.filter((q) => q.categoryId === chosenDoor.id && !this.usedQuestionIds.has(q.id));
      if (candidates.length === 0) candidates = pool.filter((q) => !this.usedQuestionIds.has(q.id));
      if (candidates.length === 0) candidates = pool;
      picked = pickRandom(candidates);
    }
    this.usedQuestionIds.add(picked.id);
    this.currentQuestion = picked;
    this.lastNextDoorTags = picked.nextDoorTags;
    this.branchedFromLabel = picked.categoryLabel;

    if (this.settings.powerPlayMode !== 'off' && this.players.size >= 2) {
      this.dealPowerPlayHands(false);
      this.announcement = `${chosenDoor.emoji} ${chosenDoor.label} seçildi! Şimdi rakiplere Power Play fırlat!`;
      this.setPhase('power_play_pick', PHASE_DURATIONS_MS.power_play_pick);
    } else {
      this.startQuestionPhase();
    }
  }

  private dealPowerPlayHands(isPyramid: boolean): void {
    const basePool =
      this.settings.powerPlayMode === 'classic5' ? CLASSIC_BASE_POWER_PLAYS : FULL_BASE_POWER_PLAYS;
    const allPool =
      this.settings.powerPlayMode === 'classic5' ? CLASSIC_POWER_PLAYS : ALL_POWER_PLAYS;

    const sorted = Array.from(this.players.values()).sort((a, b) =>
      isPyramid ? b.pyramidStep - a.pyramidStep : b.score - a.score,
    );
    const leaderVal = sorted[0] ? (isPyramid ? sorted[0].pyramidStep : sorted[0].score) : 0;

    for (let i = 0; i < sorted.length; i++) {
      const p = sorted[i];
      p.chosenPowerPlay = null;
      p.incomingPowerPlays = [];
      const myVal = isPyramid ? p.pyramidStep : p.score;
      const isTrailing = i >= Math.ceil(sorted.length / 2) && myVal < leaderVal;
      const handSize = isPyramid ? 2 : 3;
      const hand: PowerPlayId[] = [];

      if (this.settings.comebackDoubleTrouble && isTrailing) {
        hand.push('double_trouble');
      }
      const choices = shuffle(isPyramid ? allPool : basePool);
      for (const id of choices) {
        if (hand.length >= handSize) break;
        if (!hand.includes(id)) hand.push(id);
      }
      p.handPowerPlays = hand;
    }
  }

  castPowerPlay(playerId: string, powerPlay: PowerPlayId, targetPlayerId: string): { ok: boolean; error?: string } {
    if (this.phase !== 'power_play_pick' && this.phase !== 'pyramid_power_play') {
      return { ok: false, error: 'Şu an Power Play seçme aşaması değil.' };
    }
    const attacker = this.players.get(playerId);
    const target = this.players.get(targetPlayerId);
    if (!attacker || !target) return { ok: false, error: 'Oyuncu bulunamadı.' };
    if (attacker.playerId === target.playerId) return { ok: false, error: 'Kendine sabotaj atamazsın!' };
    if (!attacker.handPowerPlays.includes(powerPlay)) {
      return { ok: false, error: 'Bu sabotaj kartı elinde yok.' };
    }
    attacker.chosenPowerPlay = { powerPlay, targetPlayerId };
    return { ok: true };
  }

  areAllPowerPlaysChosen(): boolean {
    if (this.players.size < 2) return true;
    for (const p of this.players.values()) {
      if (p.connected && !p.chosenPowerPlay) return false;
    }
    return true;
  }

  private expandPowerPlay(powerPlay: PowerPlayId): BasePowerPlayId[] {
    if (powerPlay !== 'double_trouble') return [powerPlay];
    const pool = this.settings.powerPlayMode === 'classic5' ? CLASSIC_BASE_POWER_PLAYS : FULL_BASE_POWER_PLAYS;
    const picked = shuffle(pool);
    return [picked[0], picked[1] || 'gunk'];
  }

  resolvePowerPlays(): PowerPlayNotice[] {
    const isPyramid = this.phase === 'pyramid_power_play';
    const targetHits = new Map<string, number>();
    const notices: PowerPlayNotice[] = [];

    for (const p of this.players.values()) {
      p.incomingPowerPlays = [];
      p.sabotageCleared = true;
      p.sabotageProgressPct = 100;
    }

    let firstReflectedText: string | null = null;

    for (const attacker of this.players.values()) {
      if (!attacker.chosenPowerPlay) continue;
      const originalTarget = this.players.get(attacker.chosenPowerPlay.targetPlayerId);
      if (!originalTarget) continue;

      attacker.sabotagesSent += 1;
      const matKey = `${attacker.playerId}->${originalTarget.playerId}`;
      this.sabotageMatrix.set(matKey, (this.sabotageMatrix.get(matKey) || 0) + 1);

      const expanded = this.expandPowerPlay(attacker.chosenPowerPlay.powerPlay);
      const isReflected = originalTarget.reflectActiveThisRound;
      const actualVictim = isReflected ? attacker : originalTarget;
      if (isReflected) {
        originalTarget.sabotagesReflected += 1;
        if (!firstReflectedText) {
          const meta = POWER_PLAY_META[attacker.chosenPowerPlay.powerPlay];
          firstReflectedText = `🪞 AYNA KALKANI! ${originalTarget.name}, ${attacker.name} oyuncusunun ${meta.name} sabotajını geri sektirdi!`;
        }
      }

      targetHits.set(actualVictim.playerId, (targetHits.get(actualVictim.playerId) || 0) + 1);
      const applied: BasePowerPlayId[] = [];

      for (const eff of expanded) {
        if (actualVictim.incomingPowerPlays.length >= 2) break;
        if (actualVictim.incomingPowerPlays.some((s) => s.type === eff)) continue;
        actualVictim.incomingPowerPlays.push({
          id: `sab_${crypto.randomBytes(3).toString('hex')}`,
          type: eff,
          fromPlayerId: isReflected ? originalTarget.playerId : attacker.playerId,
          fromName: isReflected ? `${originalTarget.name} (🪞 Ayna)` : attacker.name,
          fromDoubleTrouble: attacker.chosenPowerPlay.powerPlay === 'double_trouble',
        });
        applied.push(eff);
      }

      if (actualVictim.incomingPowerPlays.length > 0) {
        actualVictim.sabotageCleared = false;
        actualVictim.sabotageProgressPct = 0;
      }

      notices.push({
        id: `ppn_${crypto.randomBytes(3).toString('hex')}`,
        fromPlayerId: attacker.playerId,
        fromName: attacker.name,
        targetPlayerId: originalTarget.playerId,
        targetName: originalTarget.name,
        powerPlay: attacker.chosenPowerPlay.powerPlay,
        appliedEffects: applied,
        ...(isReflected ? { reflected: true, reflectedToName: attacker.name } : {}),
        createdAt: Date.now(),
      });
    }

    // Consume armed reflect shields after resolution
    for (const p of this.players.values()) {
      if (p.reflectActiveThisRound) {
        p.reflectShieldAvailable = false;
        p.reflectActiveThisRound = false;
      }
    }

    // Detect Pile-On ("Hedef Tahtası!")
    let pileOnId: string | null = null;
    for (const [tid, count] of targetHits.entries()) {
      if (count >= 2) {
        pileOnId = tid;
        break;
      }
    }
    this.pileOnTargetId = pileOnId;
    if (firstReflectedText) {
      this.announcement = firstReflectedText;
    } else if (pileOnId) {
      const victim = this.players.get(pileOnId);
      for (const n of notices) {
        if (n.targetPlayerId === pileOnId && !n.reflected) n.isPileOn = true;
      }
      this.announcement = `🎯 HEDEF TAHTASI! Herkes ${victim?.name || 'lider'} üzerine yüklendi!`;
    } else if (notices.length > 0) {
      const first = notices[0];
      const meta = POWER_PLAY_META[first.powerPlay];
      this.announcement = `${first.fromName}, ${first.targetName} oyuncusuna ${meta.emoji} ${meta.name} attı!`;
    } else {
      this.announcement = isPyramid ? 'Piramit sorusu geliyor!' : 'Hazır olun, soru ekranda!';
    }

    this.powerPlayNotices = notices;
    if (notices.length > 0) {
      this.setPhase(
        isPyramid ? 'pyramid_power_play_reveal' : 'power_play_reveal',
        isPyramid ? PHASE_DURATIONS_MS.pyramid_power_play_reveal : PHASE_DURATIONS_MS.power_play_reveal,
      );
    } else if (isPyramid) {
      this.startPyramidQuestionPhase();
    } else {
      this.startQuestionPhase();
    }
    return notices;
  }

  private startQuestionPhase(): void {
    for (const p of this.players.values()) {
      p.currentAnswerIndex = null;
      p.currentAnswerMs = null;
    }
    this.fastestPlayerId = null;
    this.setPhase('question', this.settings.questionSec * 1000);
  }

  markSabotageCleared(playerId: string): boolean {
    const p = this.players.get(playerId);
    if (!p) return false;
    p.sabotageCleared = true;
    p.sabotageProgressPct = 100;
    return true;
  }

  updateSabotageProgress(playerId: string, pct: number): boolean {
    const p = this.players.get(playerId);
    if (!p) return false;
    const clamped = Math.max(0, Math.min(100, Math.round(Number.isFinite(pct) ? pct : 0)));
    p.sabotageProgressPct = Math.max(p.sabotageProgressPct, clamped);
    if (p.sabotageProgressPct >= 100) {
      p.sabotageCleared = true;
    }
    return true;
  }

  activateReflectShield(playerId: string): { ok: boolean; active?: boolean; error?: string } {
    if (this.phase !== 'power_play_pick' && this.phase !== 'pyramid_power_play') {
      return { ok: false, error: 'Ayna Kalkanı yalnızca sabotaj aşamasında açılabilir.' };
    }
    const p = this.players.get(playerId);
    if (!p) return { ok: false, error: 'Oyuncu bulunamadı.' };
    if (!p.reflectShieldAvailable) return { ok: false, error: 'Ayna Kalkanı hakkını zaten kullandın.' };
    p.reflectActiveThisRound = !p.reflectActiveThisRound;
    return { ok: true, active: p.reflectActiveThisRound };
  }

  setWager(playerId: string, pct: number): { ok: boolean; wagerPct?: number; error?: string } {
    if (this.roundModifier !== 'wager') {
      return { ok: false, error: 'Bu tur bahis turu değil.' };
    }
    if (this.phase !== 'door_vote' && this.phase !== 'power_play_pick') {
      return { ok: false, error: 'Bahis süresi geçti.' };
    }
    const p = this.players.get(playerId);
    if (!p) return { ok: false, error: 'Oyuncu bulunamadı.' };
    const allowed = [0, 25, 50, 100];
    const cleanPct = allowed.includes(pct) ? pct : 0;
    p.currentWagerPct = cleanPct;
    return { ok: true, wagerPct: cleanPct };
  }

  suggestTopic(playerId: string, rawTopic: string): { ok: boolean; suggestion?: TopicSuggestion; error?: string } {
    const p = this.players.get(playerId);
    if (!p) return { ok: false, error: 'Oyuncu bulunamadı.' };
    const topic = String(rawTopic || '').trim().replace(/\s+/g, ' ').slice(0, 40);
    if (topic.length < 2) return { ok: false, error: 'Konu en az 2 karakter olmalı.' };
    if (this.topicSuggestions.length >= 8) {
      return { ok: false, error: 'En fazla 8 konu önerisi eklenebilir.' };
    }
    const exists = this.topicSuggestions.some(
      (s) => s.topic.toLocaleLowerCase('tr-TR') === topic.toLocaleLowerCase('tr-TR'),
    );
    if (exists) return { ok: false, error: 'Bu konu zaten önerildi.' };
    const suggestion: TopicSuggestion = {
      id: `top_${crypto.randomBytes(3).toString('hex')}`,
      topic,
      playerId: p.playerId,
      playerName: p.name,
      status: 'pending',
      createdAt: Date.now(),
    };
    this.topicSuggestions.push(suggestion);
    return { ok: true, suggestion };
  }

  markTopicGenerating(suggestionId: string, fallbackTopic: string, hostName = 'Sunucu'): TopicSuggestion {
    let existing = this.topicSuggestions.find((s) => s.id === suggestionId);
    if (!existing) {
      existing = {
        id: suggestionId || `top_${crypto.randomBytes(3).toString('hex')}`,
        topic: fallbackTopic.slice(0, 40),
        playerId: 'host',
        playerName: hostName,
        status: 'generating',
        createdAt: Date.now(),
      };
      this.topicSuggestions.push(existing);
    } else {
      existing.status = 'generating';
    }
    return existing;
  }

  registerAiCustomDoor(
    suggestionId: string,
    topic: string,
    suggestedByName: string,
    questions: KnowledgeQuestion[],
  ): string {
    const doorId = `ai_${crypto.randomBytes(3).toString('hex')}`;
    const tagged = questions.map((q) => ({
      ...q,
      categoryId: doorId,
      categoryLabel: topic.slice(0, 26),
      categoryEmoji: '✨',
    }));
    this.aiCustomDoors.push({
      id: doorId,
      label: topic.slice(0, 26),
      suggestedByName,
      questions: tagged,
      used: false,
    });
    const sug = this.topicSuggestions.find((s) => s.id === suggestionId);
    if (sug) {
      sug.status = 'ready';
      sug.doorId = doorId;
    }
    return doorId;
  }

  submitAnswer(playerId: string, optionIndex: number): { ok: boolean; error?: string } {
    if (this.phase !== 'question' && this.phase !== 'pyramid_question') {
      return { ok: false, error: 'Şu an cevaplama aşaması değil.' };
    }
    const p = this.players.get(playerId);
    if (!p) return { ok: false, error: 'Oyuncu bulunamadı.' };
    if (p.currentAnswerIndex !== null) return { ok: false, error: 'Cevabını zaten kilitledin.' };
    if (!Number.isInteger(optionIndex) || optionIndex < 0 || optionIndex > 3) {
      return { ok: false, error: 'Geçersiz şık.' };
    }

    p.currentAnswerIndex = optionIndex;
    p.currentAnswerMs = Math.max(200, Date.now() - this.phaseStartedAt);
    p.sabotageCleared = true;
    return { ok: true };
  }

  areAllAnswersSubmitted(): boolean {
    if (this.players.size === 0) return false;
    for (const p of this.players.values()) {
      if (p.connected && p.currentAnswerIndex === null) return false;
    }
    return true;
  }

  resolveQuestion(): void {
    if (this.phase !== 'question' || !this.currentQuestion) return;
    const correct = this.currentQuestion.correctIndex;
    const maxMs = Math.max(1000, this.settings.questionSec * 1000);

    const correctPlayers = Array.from(this.players.values())
      .filter((p) => p.currentAnswerIndex === correct)
      .sort((a, b) => (a.currentAnswerMs ?? maxMs) - (b.currentAnswerMs ?? maxMs));

    this.fastestPlayerId = correctPlayers[0]?.playerId ?? null;

    for (const p of this.players.values()) {
      const stake =
        this.roundModifier === 'wager'
          ? Math.round(p.score * (Math.max(0, Math.min(100, p.currentWagerPct)) / 100))
          : 0;
      if (p.currentAnswerIndex === correct) {
        const ms = Math.min(maxMs, p.currentAnswerMs ?? maxMs);
        const speedBonus = Math.round(((maxMs - ms) / maxMs) * 500);
        const isFastest = p.playerId === this.fastestPlayerId;
        const hadSabotage = p.incomingPowerPlays.length > 0;
        const sabBonus = hadSabotage ? 200 : 0;
        let delta = 1000 + speedBonus + (isFastest ? 250 : 0) + sabBonus;
        if (this.roundModifier === 'golden_2x') delta *= 2;
        if (this.roundModifier === 'wager' && stake > 0) {
          delta += stake;
          if (p.currentWagerPct >= 50) p.wagerWon += 1;
        }
        if (maxMs - ms <= 3000) p.clutchAnswers += 1;

        p.score += delta;
        p.lastScoreDelta = delta;
        p.streak += 1;
        p.correctCount += 1;
        p.totalAnswerMs += ms;
        if (isFastest) p.fastestCount += 1;
        if (hadSabotage) p.sabotagesSurvived += 1;
      } else {
        if (this.roundModifier === 'wager' && stake > 0) {
          p.score = Math.max(0, p.score - stake);
          p.lastScoreDelta = -stake;
        } else {
          p.lastScoreDelta = 0;
        }
        p.streak = 0;
      }
    }

    const fastestName = correctPlayers[0]?.name;
    this.announcement = fastestName
      ? `⚡ En hızlı doğru cevap: ${fastestName}!`
      : 'Bu soruda kimse doğru bilemedi!';
    this.setPhase('question_reveal', PHASE_DURATIONS_MS.question_reveal);
  }

  advanceFromQuestionReveal(): void {
    const preset = this.getMatchPreset();
    if (
      preset.challengeAfterRounds.includes(this.roundIndex) &&
      !this.completedChallengesThisMatch.has(this.roundIndex)
    ) {
      this.completedChallengesThisMatch.add(this.roundIndex);
      this.enterChallengeIntro();
      return;
    }

    if (this.roundIndex < preset.quizRounds) {
      this.enterDoorVote();
    } else {
      this.enterPyramidIntro();
    }
  }

  private enterChallengeIntro(): void {
    const kind = CHALLENGE_SEQUENCE[this.challengeNumber % CHALLENGE_SEQUENCE.length];
    this.challengeNumber += 1;
    this.challengeSummary = null;

    const list: ChallengeItem[] =
      kind === 'timeline'
        ? TIMELINE_CHALLENGES
        : kind === 'scratch'
          ? SCRATCH_CHALLENGES
          : kind === 'linking'
            ? LINKING_CHALLENGES
            : kind === 'sorting'
              ? SORTING_CHALLENGES
              : WHEEL_CHALLENGES;

    const unused = list.filter((c) => !this.usedChallengeIds.has(c.id));
    const chosen = unused.length > 0 ? pickRandom(unused) : pickRandom(list);
    this.usedChallengeIds.add(chosen.id);
    this.currentChallenge = chosen;

    if (chosen.kind === 'linking') {
      this.shuffledRightItems = shuffle(chosen.pairs.map((pair) => ({ id: pair.id, text: pair.right })));
      this.shuffledTimelineEvents = [];
    } else if (chosen.kind === 'timeline') {
      this.shuffledTimelineEvents = shuffle(chosen.events.map((ev) => ({ id: ev.id, text: ev.text })));
      this.shuffledRightItems = [];
    } else {
      this.shuffledRightItems = [];
      this.shuffledTimelineEvents = [];
    }

    for (const p of this.players.values()) {
      p.challengeScore = 0;
      p.challengeStreak = 0;
      p.challengeProgress = 0;
      p.challengeDone = false;
      p.challengeMatchedPairIds = [];
      p.challengeItemCursor = 0;
      p.lastScoreDelta = 0;
    }

    const kindLabel =
      chosen.kind === 'timeline'
        ? 'Zaman Çizelgesi'
        : chosen.kind === 'scratch'
          ? 'Kazı & Tahmin Et'
          : chosen.kind === 'linking'
            ? 'Eşleştirme'
            : chosen.kind === 'sorting'
              ? 'Sınıflandırma'
              : 'Kelime Çarkı';
    this.announcement = `🎯 Mini Meydan Okuma: ${kindLabel} — ${chosen.title}!`;
    this.setPhase('challenge_intro', PHASE_DURATIONS_MS.challenge_intro);
  }

  startChallengePlay(): void {
    if (!this.currentChallenge) {
      this.enterDoorVote();
      return;
    }
    this.setPhase('challenge_play', PHASE_DURATIONS_MS.challenge_play);
  }

  private getChallengeTotal(challenge: ChallengeItem | null): number {
    if (!challenge) return 0;
    if (challenge.kind === 'linking') return challenge.pairs.length;
    if (challenge.kind === 'sorting') return challenge.items.length;
    if (challenge.kind === 'timeline') return challenge.events.length;
    if (challenge.kind === 'scratch') return challenge.cards.length;
    return challenge.prompts.length;
  }

  submitChallengeAction(playerId: string, payload: ChallengeActionPayload): ChallengeActionResult {
    if (this.phase !== 'challenge_play' || !this.currentChallenge) {
      return { ok: false, error: 'Şu an mini meydan okuma aktif değil.' };
    }
    const p = this.players.get(playerId);
    if (!p) return { ok: false, error: 'Oyuncu bulunamadı.' };
    if (p.challengeDone) return { ok: true, done: true, pointsDelta: 0 };

    const ch = this.currentChallenge;
    if (payload.kind !== ch.kind) return { ok: false, error: 'Hatalı meydan okuma türü.' };

    let correct = false;
    let delta = 0;

    if (ch.kind === 'linking') {
      const leftId = String(payload.leftId || '');
      const rightId = String(payload.rightId || '');
      if (!leftId || p.challengeMatchedPairIds.includes(leftId)) {
        return { ok: false, error: 'Bu öğe zaten eşleşti.' };
      }
      if (leftId === rightId && ch.pairs.some((pair) => pair.id === leftId)) {
        correct = true;
        p.challengeMatchedPairIds.push(leftId);
        p.challengeProgress = p.challengeMatchedPairIds.length;
        p.challengeStreak += 1;
        delta = 260 + Math.min(120, (p.challengeStreak - 1) * 40);
        if (p.challengeProgress >= ch.pairs.length) {
          p.challengeDone = true;
          delta += 250; // finish bonus
        }
      } else {
        p.challengeStreak = 0;
        delta = -40;
      }
    } else if (ch.kind === 'sorting') {
      const item = ch.items[p.challengeItemCursor];
      if (!item) {
        p.challengeDone = true;
        return { ok: true, done: true, pointsDelta: 0 };
      }
      correct = payload.bucket === item.bucket;
      p.challengeItemCursor += 1;
      p.challengeProgress = p.challengeItemCursor;
      if (correct) {
        p.challengeStreak += 1;
        delta = 140 + Math.min(100, (p.challengeStreak - 1) * 25);
      } else {
        p.challengeStreak = 0;
      }
      if (p.challengeItemCursor >= ch.items.length) {
        p.challengeDone = true;
      }
    } else if (ch.kind === 'wheel') {
      const prompt = ch.prompts[p.challengeItemCursor];
      if (!prompt) {
        p.challengeDone = true;
        return { ok: true, done: true, pointsDelta: 0 };
      }
      correct = Number(payload.sliceIndex) === prompt.correctSlice;
      p.challengeItemCursor += 1;
      p.challengeProgress = p.challengeItemCursor;
      if (correct) {
        p.challengeStreak += 1;
        delta = 260 + Math.min(120, (p.challengeStreak - 1) * 40);
      } else {
        p.challengeStreak = 0;
      }
      if (p.challengeItemCursor >= ch.prompts.length) {
        p.challengeDone = true;
      }
    } else if (ch.kind === 'timeline') {
      const ordered = Array.isArray(payload.orderedIds) ? payload.orderedIds.map(String) : [];
      const correctOrder = [...ch.events].sort((a, b) => a.year - b.year);
      if (ordered.length !== correctOrder.length) {
        return { ok: false, error: 'Tüm olayları sıralamalısın.' };
      }
      let exact = 0;
      for (let i = 0; i < correctOrder.length; i++) {
        if (ordered[i] === correctOrder[i].id) exact += 1;
      }
      correct = exact === correctOrder.length;
      delta = exact * 250 + (correct ? 350 : 0);
      p.challengeProgress = correctOrder.length;
      p.challengeDone = true;
      p.challengeScore = Math.max(0, p.challengeScore + delta);
      return {
        ok: true,
        correct,
        pointsDelta: delta,
        done: true,
        revealedOrder: correctOrder.map((e) => ({ id: e.id, text: e.text, year: e.year })),
      };
    } else if (ch.kind === 'scratch') {
      const card = ch.cards[p.challengeItemCursor];
      if (!card) {
        p.challengeDone = true;
        return { ok: true, done: true, pointsDelta: 0 };
      }
      const scratchPct = Math.max(0, Math.min(100, Math.round(Number(payload.scratchPct) || 50)));
      correct = Number(payload.optionIndex) === card.correctIndex;
      p.challengeItemCursor += 1;
      p.challengeProgress = p.challengeItemCursor;
      if (correct) {
        p.challengeStreak += 1;
        const earlyBonus = Math.round((100 - scratchPct) * 2.4);
        delta = 240 + earlyBonus;
      } else {
        p.challengeStreak = 0;
      }
      if (p.challengeItemCursor >= ch.cards.length) {
        p.challengeDone = true;
      }
    }

    p.challengeScore = Math.max(0, p.challengeScore + delta);
    return { ok: true, correct, pointsDelta: delta, done: p.challengeDone };
  }

  areAllChallengesDone(): boolean {
    if (this.players.size === 0) return false;
    for (const p of this.players.values()) {
      if (p.connected && !p.challengeDone) return false;
    }
    return true;
  }

  resolveChallenge(): void {
    if (!this.currentChallenge) {
      this.advanceFromChallengeReveal();
      return;
    }
    const ranked = Array.from(this.players.values()).sort((a, b) => b.challengeScore - a.challengeScore);
    const bonusTable = [800, 500, 300];
    const rankings = ranked.map((p, idx) => {
      const bonusPoints = idx < bonusTable.length && p.challengeScore > 0 ? bonusTable[idx] : 100;
      const gain = p.challengeScore + bonusPoints;
      p.score += gain;
      p.lastScoreDelta = gain;
      return {
        playerId: p.playerId,
        name: p.name,
        challengeScore: p.challengeScore,
        bonusPoints,
        rank: idx + 1,
      };
    });

    this.challengeSummary = {
      challengeTitle: this.currentChallenge.title,
      kind: this.currentChallenge.kind,
      rankings,
    };
    this.announcement = ranked[0]
      ? `🏆 Meydan Okuma Lideri: ${ranked[0].name} (+${ranked[0].lastScoreDelta} puan)!`
      : 'Meydan okuma bitti!';
    this.setPhase('challenge_reveal', PHASE_DURATIONS_MS.challenge_reveal);
  }

  advanceFromChallengeReveal(): void {
    const preset = this.getMatchPreset();
    if (this.roundIndex < preset.quizRounds) {
      this.enterDoorVote();
    } else {
      this.enterPyramidIntro();
    }
  }

  // ---- 3D Pyramid of Knowledge Finale ----
  enterPyramidIntro(): void {
    this.pyramidTurn = 0;
    const sorted = Array.from(this.players.values()).sort((a, b) => b.score - a.score);
    const maxScore = Math.max(1, sorted[0]?.score ?? 0);
    const minScore = sorted[sorted.length - 1]?.score ?? 0;
    const spread = Math.max(1, maxScore - minScore);

    // Give leader a fair head start (max step 4) while keeping trailing players close!
    sorted.forEach((p, idx) => {
      if (sorted.length === 1) {
        p.pyramidStep = 2;
      } else if (maxScore === minScore) {
        p.pyramidStep = 1;
      } else {
        const normalized = (p.score - minScore) / spread;
        p.pyramidStep = Math.round(normalized * 4);
      }
      if (idx === 0 && p.pyramidStep === 0) p.pyramidStep = 1;
      p.lastStepDelta = 0;
      p.incomingPowerPlays = [];
      p.sabotageCleared = true;
    });

    this.currentChallenge = null;
    this.currentQuestion = null;
    this.announcement = '🏔️ BÜYÜK FİNAL: 3D Bilgi Piramidi! 10. basamağa ilk ulaşan kazanır!';
    this.setPhase('pyramid_intro', PHASE_DURATIONS_MS.pyramid_intro);
  }

  startNextPyramidTurn(): void {
    this.pyramidTurn += 1;
    const pool = this.getQuestionPool();
    const candidates = pool.filter((q) => !this.usedQuestionIds.has(q.id));
    const picked = candidates.length > 0 ? pickRandom(candidates) : pickRandom(pool);
    this.usedQuestionIds.add(picked.id);
    this.currentQuestion = picked;
    this.fastestPlayerId = null;
    this.powerPlayNotices = [];
    this.pileOnTargetId = null;

    if (this.settings.powerPlayMode !== 'off' && this.players.size >= 2) {
      this.dealPowerPlayHands(true);
      this.announcement = `Piramit ${this.pyramidTurn}. Soru! Sabotajını fırlat!`;
      this.setPhase('pyramid_power_play', PHASE_DURATIONS_MS.pyramid_power_play);
    } else {
      this.startPyramidQuestionPhase();
    }
  }

  private startPyramidQuestionPhase(): void {
    for (const p of this.players.values()) {
      p.currentAnswerIndex = null;
      p.currentAnswerMs = null;
      // Add automatic step trap sabotage ONLY if player wasn't already hit with 2 sabotages
      const trap = PYRAMID_STEP_TRAPS.find((t) => t.step === p.pyramidStep);
      if (trap && p.incomingPowerPlays.length < 2 && this.settings.powerPlayMode !== 'off') {
        const eff: BasePowerPlayId =
          this.settings.powerPlayMode === 'classic5' && (trap.powerPlay === 'zipper' || trap.powerPlay === 'lockdown')
            ? 'freeze'
            : trap.powerPlay;
        if (!p.incomingPowerPlays.some((s) => s.type === eff)) {
          p.incomingPowerPlays.push({
            id: `trap_${crypto.randomBytes(3).toString('hex')}`,
            type: eff,
            fromPlayerId: 'pyramid',
            fromName: 'Piramit Tuzağı',
          });
          p.sabotageCleared = false;
        }
      }
    }
    this.setPhase('pyramid_question', PHASE_DURATIONS_MS.pyramid_question);
  }

  resolvePyramidQuestion(): void {
    if (this.phase !== 'pyramid_question' || !this.currentQuestion) return;
    const correct = this.currentQuestion.correctIndex;

    const correctPlayers = Array.from(this.players.values())
      .filter((p) => p.currentAnswerIndex === correct)
      .sort((a, b) => (a.currentAnswerMs ?? 99999) - (b.currentAnswerMs ?? 99999));

    this.fastestPlayerId = correctPlayers[0]?.playerId ?? null;

    for (const p of this.players.values()) {
      if (p.currentAnswerIndex === correct) {
        const isFastest = p.playerId === this.fastestPlayerId;
        const hadSabotage = p.incomingPowerPlays.length > 0;
        const fastWithSab = hadSabotage && (p.currentAnswerMs ?? 99999) <= 7500;
        const steps = (isFastest ? 3 : 2) + (fastWithSab ? 1 : 0);
        const before = p.pyramidStep;
        p.pyramidStep = Math.min(PYRAMID_APEX_STEP, p.pyramidStep + steps);
        p.lastStepDelta = p.pyramidStep - before;
        p.score += p.lastStepDelta * 300;
        p.lastScoreDelta = p.lastStepDelta * 300;
        p.correctCount += 1;
        p.totalAnswerMs += p.currentAnswerMs ?? 8000;
        if (isFastest) p.fastestCount += 1;
        if (hadSabotage) p.sabotagesSurvived += 1;
      } else {
        p.lastStepDelta = 0;
        p.lastScoreDelta = 0;
      }
    }

    const reachedTop = Array.from(this.players.values()).filter((p) => p.pyramidStep >= PYRAMID_APEX_STEP);
    this.announcement = reachedTop.length > 0
      ? `👑 ZİRVEYE ULAŞILDI! ${reachedTop.map((p) => p.name).join(' & ')}!`
      : correctPlayers[0]
        ? `⚡ ${correctPlayers[0].name} +${correctPlayers[0].lastStepDelta} basamak sıçradı!`
        : 'Kimse tırmanamadı!';
    this.setPhase('pyramid_climb', PHASE_DURATIONS_MS.pyramid_climb);
  }

  advanceFromPyramidClimb(): void {
    const anyWinner = Array.from(this.players.values()).some((p) => p.pyramidStep >= PYRAMID_APEX_STEP);
    if (anyWinner || this.pyramidTurn >= MAX_PYRAMID_TURNS) {
      this.finishMatch();
    } else {
      this.startNextPyramidTurn();
    }
  }

  private finishMatch(): void {
    const ranked = Array.from(this.players.values()).sort((a, b) => {
      if (b.pyramidStep !== a.pyramidStep) return b.pyramidStep - a.pyramidStep;
      if (b.score !== a.score) return b.score - a.score;
      return a.totalAnswerMs - b.totalAnswerMs;
    });

    const winner = ranked[0];
    this.winnerPlayerId = winner?.playerId ?? null;

    // Compute Nemesis Rivalry Pair from sabotageMatrix
    let bestNemesis: NemesisPair | null = null;
    const playerIds = Array.from(this.players.keys());
    for (let i = 0; i < playerIds.length; i++) {
      for (let j = i + 1; j < playerIds.length; j++) {
        const idA = playerIds[i];
        const idB = playerIds[j];
        const aToB = this.sabotageMatrix.get(`${idA}->${idB}`) || 0;
        const bToA = this.sabotageMatrix.get(`${idB}->${idA}`) || 0;
        const total = aToB + bToA;
        if (total >= 2 && (!bestNemesis || total > bestNemesis.totalClashes)) {
          const pA = this.players.get(idA)!;
          const pB = this.players.get(idB)!;
          bestNemesis = {
            playerAId: idA,
            playerAName: pA.name,
            playerBId: idB,
            playerBName: pB.name,
            totalClashes: total,
            aToB,
            bToA,
          };
        }
      }
    }
    this.nemesisPair = bestNemesis;

    const awards: KnowledgeAward[] = [];
    if (winner) {
      awards.push({
        id: 'emperor',
        title: 'Bilgi İmparatoru',
        emoji: '👑',
        playerId: winner.playerId,
        playerName: winner.name,
        detail: `${winner.pyramidStep}/${PYRAMID_APEX_STEP} basamak · ${winner.score} puan`,
      });
    }
    const fastest = [...ranked].sort((a, b) => b.fastestCount - a.fastestCount)[0];
    if (fastest && fastest.fastestCount > 0) {
      awards.push({
        id: 'flash',
        title: 'Şimşek Parmak',
        emoji: '⚡',
        playerId: fastest.playerId,
        playerName: fastest.name,
        detail: `${fastest.fastestCount} kez en hızlı cevap!`,
      });
    }
    const saboteur = [...ranked].sort((a, b) => b.sabotagesSent - a.sabotagesSent)[0];
    if (saboteur && saboteur.sabotagesSent > 0) {
      awards.push({
        id: 'saboteur',
        title: 'Sabotaj Ustası',
        emoji: '😈',
        playerId: saboteur.playerId,
        playerName: saboteur.name,
        detail: `${saboteur.sabotagesSent} Power Play fırlattı!`,
      });
    }
    const reflector = [...ranked].sort((a, b) => b.sabotagesReflected - a.sabotagesReflected)[0];
    if (reflector && reflector.sabotagesReflected > 0) {
      awards.push({
        id: 'reflector',
        title: 'Ayna Ustası',
        emoji: '🪞',
        playerId: reflector.playerId,
        playerName: reflector.name,
        detail: `${reflector.sabotagesReflected} sabotajı geri sektirdi!`,
      });
    }
    const clutch = [...ranked].sort((a, b) => b.clutchAnswers - a.clutchAnswers)[0];
    if (clutch && clutch.clutchAnswers > 0) {
      awards.push({
        id: 'clutch',
        title: 'Son Saniye Kahramanı',
        emoji: '⏱️',
        playerId: clutch.playerId,
        playerName: clutch.name,
        detail: `${clutch.clutchAnswers} kez son 3 saniyede bildi!`,
      });
    }
    const gambler = [...ranked].sort((a, b) => b.wagerWon - a.wagerWon)[0];
    if (gambler && gambler.wagerWon > 0) {
      awards.push({
        id: 'gambler',
        title: 'Cesur Kumarbaz',
        emoji: '🎲',
        playerId: gambler.playerId,
        playerName: gambler.name,
        detail: 'Büyük bahsi cesurca kazandı!',
      });
    }
    const survivor = [...ranked].sort((a, b) => b.sabotagesSurvived - a.sabotagesSurvived)[0];
    if (survivor && survivor.sabotagesSurvived > 0) {
      awards.push({
        id: 'survivor',
        title: 'Kriz Kahramanı',
        emoji: '🛡️',
        playerId: survivor.playerId,
        playerName: survivor.name,
        detail: `${survivor.sabotagesSurvived} sabotaja rağmen bildi!`,
      });
    }
    this.awards = awards;

    // Punchy Chirp 3 HD spoken roast summary
    const roastParts: string[] = [];
    if (winner) {
      roastParts.push(`İnanılmaz bir final! ${winner.score} puanla ${winner.name} Bilgi Piramidi’ni fethetti!`);
    }
    if (bestNemesis) {
      roastParts.push(
        `Gecenin baş düşmanları ${bestNemesis.playerAName} ve ${bestNemesis.playerBName}, tam ${bestNemesis.totalClashes} kez birbirine sabotaj yağdırdı!`,
      );
    } else if (saboteur && saboteur.sabotagesSent > 0) {
      roastParts.push(`Gecenin en yaramaz ismi ${saboteur.name} tam ${saboteur.sabotagesSent} sabotaj fırlattı!`);
    }
    if (reflector && reflector.sabotagesReflected > 0) {
      roastParts.push(`${reflector.name} ise ayna kalkanıyla herkesi ters köşe yaptı!`);
    }
    this.victoryRoast = roastParts.join(' ').slice(0, 300) || 'Harika bir yarışma gecesiydi!';
    this.announcement = winner ? `🎉 Tebrikler ${winner.name}! Bilgi Piramidi’nin hakimi!` : 'Maç tamamlandı!';
    this.setPhase('victory', null);

    if (!this.reportedMatch && this.onMatchFinished) {
      this.reportedMatch = true;
      const awardsByPlayer = new Map<string, Array<{ id: string; title: string; emoji: string }>>();
      for (const a of awards) {
        const list = awardsByPlayer.get(a.playerId) || [];
        list.push({ id: a.id, title: a.title, emoji: a.emoji });
        awardsByPlayer.set(a.playerId, list);
      }
      const rankings: GameMatchRanking[] = ranked
        .filter((p) => !p.isBot)
        .map((p) => {
          const rankIdx = ranked.findIndex((x) => x.playerId === p.playerId);
          const won = p.playerId === this.winnerPlayerId;
          return {
            playerId: p.playerId,
            rank: rankIdx + 1,
            won,
            gameScore: p.score,
            awards: awardsByPlayer.get(p.playerId) || [],
          };
        });

      this.onMatchFinished({
        gameId: 'knowledge-power',
        matchId: `kp_${this.roomCode}_${this.matchSeq++}_${Date.now()}`,
        summaryTitle: `Bilgi Güçtür — ${winner?.name || 'Bitti'}`,
        completedAt: Date.now(),
        rankings,
      });
    }
  }

  /** Trigger automatic bot actions for the current phase */
  runBotsForCurrentPhase(): void {
    const bots = Array.from(this.players.values()).filter((p) => p.isBot);
    if (bots.length === 0) return;

    if (this.phase === 'door_vote' && this.doors.length > 0) {
      for (const b of bots) {
        if (!b.currentDoorVote) {
          this.castDoorVote(b.playerId, pickRandom(this.doors).id);
        }
        if (this.roundModifier === 'wager' && b.currentWagerPct === 0) {
          b.currentWagerPct = pickRandom([25, 50, 100]);
        }
      }
    } else if (this.phase === 'power_play_pick' || this.phase === 'pyramid_power_play') {
      const sorted = Array.from(this.players.values()).sort((a, b) =>
        this.phase === 'pyramid_power_play' ? b.pyramidStep - a.pyramidStep : b.score - a.score,
      );
      for (const b of bots) {
        if (b.reflectShieldAvailable && sorted[0]?.playerId === b.playerId && Math.random() < 0.35) {
          b.reflectActiveThisRound = true;
        }
        if (b.chosenPowerPlay || b.handPowerPlays.length === 0) continue;
        const targets = sorted.filter((p) => p.playerId !== b.playerId);
        if (targets.length === 0) continue;
        const target = Math.random() < 0.65 ? targets[0] : pickRandom(targets);
        this.castPowerPlay(b.playerId, pickRandom(b.handPowerPlays), target.playerId);
      }
    } else if ((this.phase === 'question' || this.phase === 'pyramid_question') && this.currentQuestion) {
      for (const b of bots) {
        if (b.currentAnswerIndex !== null) continue;
        const isCorrect = Math.random() < 0.62;
        const idx = isCorrect
          ? this.currentQuestion.correctIndex
          : ((this.currentQuestion.correctIndex + 1 + crypto.randomInt(3)) % 4);
        b.currentAnswerIndex = idx;
        b.currentAnswerMs = 2200 + crypto.randomInt(5500);
        b.sabotageCleared = true;
      }
    } else if (this.phase === 'challenge_play' && this.currentChallenge) {
      const total = this.getChallengeTotal(this.currentChallenge);
      for (const b of bots) {
        if (b.challengeDone) continue;
        const ratio = 0.55 + Math.random() * 0.4;
        const solved = Math.max(1, Math.round(total * ratio));
        b.challengeProgress = Math.min(total, solved);
        b.challengeScore = solved * 210 + crypto.randomInt(150);
        b.challengeDone = true;
      }
    }
  }

  /** Force-advance current phase (timer expiration or Host skip button) */
  advancePhase(): void {
    switch (this.phase) {
      case 'door_vote':
        this.resolveDoorVote();
        break;
      case 'power_play_pick':
      case 'pyramid_power_play':
        this.resolvePowerPlays();
        break;
      case 'power_play_reveal':
        this.startQuestionPhase();
        break;
      case 'pyramid_power_play_reveal':
        this.startPyramidQuestionPhase();
        break;
      case 'question':
        this.resolveQuestion();
        break;
      case 'question_reveal':
        this.advanceFromQuestionReveal();
        break;
      case 'challenge_intro':
        this.startChallengePlay();
        break;
      case 'challenge_play':
        this.resolveChallenge();
        break;
      case 'challenge_reveal':
        this.advanceFromChallengeReveal();
        break;
      case 'pyramid_intro':
        this.startNextPyramidTurn();
        break;
      case 'pyramid_question':
        this.resolvePyramidQuestion();
        break;
      case 'pyramid_climb':
        this.advanceFromPyramidClimb();
        break;
      default:
        break;
    }
  }

  private buildPublicChallenge(): PublicChallengePayload | null {
    const ch = this.currentChallenge;
    if (!ch) return null;
    if (ch.kind === 'linking') {
      return {
        id: ch.id,
        kind: 'linking',
        title: ch.title,
        subtitle: ch.subtitle,
        leftItems: ch.pairs.map((p) => ({ id: p.id, text: p.left })),
        rightItems: this.shuffledRightItems.length > 0
          ? this.shuffledRightItems
          : ch.pairs.map((p) => ({ id: p.id, text: p.right })),
        totalCount: ch.pairs.length,
      };
    }
    if (ch.kind === 'sorting') {
      return {
        id: ch.id,
        kind: 'sorting',
        title: ch.title,
        subtitle: ch.subtitle,
        leftBucket: ch.leftBucket,
        rightBucket: ch.rightBucket,
        items: ch.items.map((it) => ({ id: it.id, text: it.text })),
        totalCount: ch.items.length,
      };
    }
    if (ch.kind === 'timeline') {
      return {
        id: ch.id,
        kind: 'timeline',
        title: ch.title,
        subtitle: ch.subtitle,
        events:
          this.shuffledTimelineEvents.length > 0
            ? this.shuffledTimelineEvents
            : ch.events.map((e) => ({ id: e.id, text: e.text })),
        totalCount: ch.events.length,
      };
    }
    if (ch.kind === 'scratch') {
      return {
        id: ch.id,
        kind: 'scratch',
        title: ch.title,
        subtitle: ch.subtitle,
        cards: ch.cards.map((c) => ({
          id: c.id,
          hiddenEmoji: c.hiddenEmoji,
          hiddenClue: c.hiddenClue,
          options: c.options,
        })),
        totalCount: ch.cards.length,
      };
    }
    return {
      id: ch.id,
      kind: 'wheel',
      title: ch.title,
      subtitle: ch.subtitle,
      prompts: ch.prompts.map((pr) => ({ id: pr.id, clue: pr.clue, slices: pr.slices })),
      totalCount: ch.prompts.length,
    };
  }

  buildSnapshot(viewerPlayerId: string | null): KnowledgeSnapshot {
    const isReveal =
      this.phase === 'question_reveal' || this.phase === 'pyramid_climb' || this.phase === 'victory';
    const preset = this.getMatchPreset();
    const challengeTotal = this.getChallengeTotal(this.currentChallenge);

    const players: PublicKnowledgePlayer[] = Array.from(this.players.values())
      .map((p) => ({
        playerId: p.playerId,
        name: p.name,
        avatar: p.avatar,
        selfieDataUrl: p.selfieDataUrl,
        selfieProp: p.selfieProp,
        isBot: p.isBot,
        connected: p.connected,
        score: p.score,
        streak: p.streak,
        pyramidStep: p.pyramidStep,
        lastStepDelta: p.lastStepDelta,
        lastScoreDelta: p.lastScoreDelta,
        correctCount: p.correctCount,
        fastestCount: p.fastestCount,
        sabotagesSent: p.sabotagesSent,
        sabotagesSurvived: p.sabotagesSurvived,
        sabotagesReflected: p.sabotagesReflected,
        clutchAnswers: p.clutchAnswers,
        wagerWon: p.wagerWon,
        reflectShieldAvailable: p.reflectShieldAvailable,
        reflectActiveThisRound:
          viewerPlayerId && viewerPlayerId === p.playerId ? p.reflectActiveThisRound : false,
        currentWagerPct: p.currentWagerPct,
        challengeScore: p.challengeScore,
        currentDoorVote: p.currentDoorVote,
        hasAnswered: p.currentAnswerIndex !== null,
        currentAnswerMs: p.currentAnswerMs,
        ...(isReveal ? { revealedAnswerIndex: p.currentAnswerIndex } : {}),
        ...(viewerPlayerId && viewerPlayerId === p.playerId
          ? {
              handPowerPlays: p.handPowerPlays,
              challengeMatchedPairIds: p.challengeMatchedPairIds,
              challengeItemCursor: p.challengeItemCursor,
            }
          : {}),
        hasChosenPowerPlay: Boolean(p.chosenPowerPlay),
        incomingPowerPlays: p.incomingPowerPlays,
        sabotageCleared: p.sabotageCleared,
        sabotageProgressPct: p.sabotageProgressPct,
        challengeProgress: p.challengeProgress,
        challengeTotal,
        challengeDone: p.challengeDone,
      }))
      .sort((a, b) => {
        if (this.phase.startsWith('pyramid') || this.phase === 'victory') {
          if (b.pyramidStep !== a.pyramidStep) return b.pyramidStep - a.pyramidStep;
        }
        return b.score - a.score;
      });

    return {
      roomCode: this.roomCode,
      phase: this.phase,
      phaseStartedAt: this.phaseStartedAt,
      phaseEndsAt: this.phaseEndsAt,
      serverNow: Date.now(),
      roundIndex: this.roundIndex,
      totalQuizRounds: preset.quizRounds,
      challengeNumber: this.challengeNumber,
      totalChallenges: preset.challengeAfterRounds.length,
      pyramidTurn: this.pyramidTurn,
      maxPyramidTurns: MAX_PYRAMID_TURNS,
      settings: { ...this.settings },
      customQuestionCount: this.customQuestions.length,
      players,
      doors: this.doors,
      selectedDoorId: this.selectedDoorId,
      branchedFromLabel: this.branchedFromLabel,
      currentQuestion: this.currentQuestion
        ? {
            id: this.currentQuestion.id,
            categoryId: this.currentQuestion.categoryId,
            categoryLabel: this.currentQuestion.categoryLabel,
            categoryEmoji: this.currentQuestion.categoryEmoji,
            prompt: this.currentQuestion.prompt,
            options: this.currentQuestion.options,
            difficulty: this.currentQuestion.difficulty,
            ...(isReveal
              ? {
                  correctIndex: this.currentQuestion.correctIndex,
                  funFact: this.currentQuestion.funFact,
                }
              : {}),
          }
        : null,
      fastestPlayerId: isReveal ? this.fastestPlayerId : null,
      currentChallenge: this.buildPublicChallenge(),
      challengeSummary: this.challengeSummary,
      pyramidTraps: PYRAMID_STEP_TRAPS,
      winnerPlayerId: this.winnerPlayerId,
      awards: this.awards,
      powerPlayNotices: this.powerPlayNotices,
      pileOnTargetId: this.pileOnTargetId,
      announcement: this.announcement,
      roundModifier: this.roundModifier,
      topicSuggestions: this.topicSuggestions,
      nemesisPair: this.nemesisPair,
      victoryRoast: this.victoryRoast,
      mePlayerId: viewerPlayerId,
      aiConfigured: this.aiConfigured,
    };
  }
}
