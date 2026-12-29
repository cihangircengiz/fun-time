import {
  getValidNightTargets,
  revealMayor,
  sendWhisper,
  setGhostGuess,
  setLastWill,
  setPlayerReady,
  submitAccusation,
  submitDefenseVerdict,
  submitNightAction,
  submitVote,
  type PlayerInternal,
  type Room,
} from './gameEngine';
import { BOT_LAST_WILLS, BOT_WHISPERS, ROLES } from '../shared/constants';

function pickRandom<T>(arr: T[], rng: () => number = Math.random): T | null {
  if (arr.length === 0) return null;
  return arr[Math.floor(rng() * arr.length)];
}

export function performBotNightAction(
  room: Room,
  bot: PlayerInternal,
  rng: () => number = Math.random,
): boolean {
  if (room.phase !== 'night' || !bot.alive || !bot.role) return false;
  if (bot.nightActionLocked) return false;

  const valid = getValidNightTargets(room, bot);
  if (valid.length === 0) return false;

  let targetId: string | null = null;

  if (bot.role === 'katil') {
    // Prefer coordinating with a fellow katil's existing selection
    const fellowTarget = room.players.find(
      (p) =>
        p.alive &&
        p.role === 'katil' &&
        p.id !== bot.id &&
        p.nightTargetId !== null &&
        valid.includes(p.nightTargetId),
    )?.nightTargetId;

    if (fellowTarget && rng() < 0.78) {
      targetId = fellowTarget;
    } else {
      // Slightly prefer revealed Mayor to make bots feel clever
      const revealedMayor = room.players.find(
        (p) => p.alive && p.mayorRevealed && valid.includes(p.id),
      );
      if (revealedMayor && rng() < 0.55) {
        targetId = revealedMayor.id;
      } else {
        targetId = pickRandom(valid, rng);
      }
    }
  } else if (bot.role === 'doktor') {
    const revealedMayor = room.players.find(
      (p) => p.alive && p.mayorRevealed && valid.includes(p.id),
    );
    if (revealedMayor && rng() < 0.65) {
      targetId = revealedMayor.id;
    } else if (valid.includes(bot.id) && rng() < 0.18) {
      targetId = bot.id;
    } else {
      const others = valid.filter((id) => id !== bot.id);
      targetId = pickRandom(others.length > 0 ? others : valid, rng);
    }
  } else if (bot.role === 'eskort') {
    targetId = pickRandom(valid, rng);
  } else {
    // Decoy night guess for Köylü, Başkan, Soytarı
    if (bot.role === 'koylu' || bot.role === 'baskan') {
      const nonMayor = valid.filter((id) => !room.players.find((p) => p.id === id)?.mayorRevealed);
      targetId = pickRandom(nonMayor.length > 0 ? nonMayor : valid, rng);
    } else {
      targetId = pickRandom(valid, rng);
    }
  }

  if (!targetId) return false;
  return submitNightAction(room, bot.id, targetId, true).ok;
}

export function performBotDiscussionAction(
  room: Room,
  bot: PlayerInternal,
  rng: () => number = Math.random,
): { revealedMayor: boolean; readied: boolean } {
  let revealedMayor = false;
  let readied = false;

  if (
    room.phase === 'day_discussion' &&
    bot.alive &&
    bot.role === 'baskan' &&
    !bot.mayorRevealed &&
    rng() < (room.round >= 2 ? 0.65 : 0.35)
  ) {
    revealedMayor = revealMayor(room, bot.id).ok;
  }

  if (
    room.phase === 'role_reveal' &&
    bot.alive &&
    !bot.lastWill &&
    rng() < 0.78
  ) {
    const will = pickRandom(BOT_LAST_WILLS, rng);
    if (will) setLastWill(room, bot.id, will);
  }

  if (
    room.phase === 'day_discussion' &&
    !bot.alive &&
    !bot.ghostGuessId
  ) {
    const living = room.players.filter((p) => p.alive);
    const pick = pickRandom(living, rng);
    if (pick) setGhostGuess(room, bot.id, pick.id);
  }

  if (
    room.phase === 'day_discussion' &&
    bot.whispersSentThisRound === 0 &&
    rng() < 0.22
  ) {
    const gossip = pickRandom(BOT_WHISPERS, rng);
    if (gossip) sendWhisper(room, bot.id, gossip);
  }

  if (
    room.phase === 'day_discussion' &&
    bot.alive &&
    !bot.accuseTargetId &&
    rng() < 0.72
  ) {
    const others = room.players.filter((p) => p.alive && p.id !== bot.id);
    const pool =
      bot.role === 'katil'
        ? others.filter((p) => p.role !== 'katil')
        : others.filter((p) => !p.mayorRevealed);
    const suspect = pickRandom(pool.length > 0 ? pool : others, rng);
    if (suspect) submitAccusation(room, bot.id, suspect.id);
  }

  if (
    (room.phase === 'role_reveal' || room.phase === 'day_discussion') &&
    !bot.ready &&
    (room.phase === 'role_reveal' || bot.alive)
  ) {
    readied = setPlayerReady(room, bot.id, true).ok;
  }

  return { revealedMayor, readied };
}

export function performBotVote(
  room: Room,
  bot: PlayerInternal,
  rng: () => number = Math.random,
): boolean {
  if (room.phase !== 'day_voting' || !bot.alive || bot.voteTarget !== null) return false;

  const candidates = room.players.filter((p) => p.alive && p.id !== bot.id);
  if (candidates.length === 0) {
    return submitVote(room, bot.id, 'skip').ok;
  }

  let choice: string = 'skip';

  if (bot.role === 'katil') {
    const nonKatils = candidates.filter((p) => p.role !== 'katil');
    if (nonKatils.length > 0 && rng() < 0.92) {
      const target = pickRandom(nonKatils, rng);
      choice = target ? target.id : 'skip';
    } else {
      choice = 'skip';
    }
  } else if (bot.role === 'soytari') {
    // Soytarı votes unpredictably or skips to stir suspicion
    if (rng() < 0.25) {
      choice = 'skip';
    } else {
      const target = pickRandom(candidates, rng);
      choice = target ? target.id : 'skip';
    }
  } else {
    // Town avoids voting revealed Mayor
    const safePool = candidates.filter((p) => !p.mayorRevealed);
    const pool = safePool.length > 0 ? safePool : candidates;
    if (rng() < 0.12) {
      choice = 'skip';
    } else {
      const target = pickRandom(pool, rng);
      choice = target ? target.id : 'skip';
    }
  }

  return submitVote(room, bot.id, choice).ok;
}

export function performBotDefenseVerdict(
  room: Room,
  bot: PlayerInternal,
  rng: () => number = Math.random,
): boolean {
  if (
    room.phase !== 'day_defense' ||
    !bot.alive ||
    !room.defenseAccusedId ||
    bot.id === room.defenseAccusedId ||
    bot.defenseVerdict !== null
  ) {
    return false;
  }
  const accused = room.players.find((p) => p.id === room.defenseAccusedId);
  if (!accused) return false;

  let verdict: 'guilty' | 'pardon' = 'guilty';
  if (bot.role === 'katil' && accused.role === 'katil') {
    verdict = rng() < 0.88 ? 'pardon' : 'guilty';
  } else if (accused.mayorRevealed) {
    verdict = rng() < 0.85 ? 'pardon' : 'guilty';
  } else {
    verdict = rng() < 0.68 ? 'guilty' : 'pardon';
  }
  return submitDefenseVerdict(room, bot.id, verdict).ok;
}

export function runAllBotsForCurrentPhase(
  room: Room,
  controlledPlayerId: string | null,
  rng: () => number = Math.random,
): { mayorRevealedIds: string[]; changed: boolean } {
  const mayorRevealedIds: string[] = [];
  let changed = false;

  for (const p of room.players) {
    if (!p.isBot) continue;
    if (controlledPlayerId && p.id === controlledPlayerId) continue;

    if (room.phase === 'role_reveal') {
      const res = performBotDiscussionAction(room, p, rng);
      if (res.readied) changed = true;
    } else if (room.phase === 'night') {
      if (performBotNightAction(room, p, rng)) changed = true;
    } else if (room.phase === 'day_discussion') {
      const res = performBotDiscussionAction(room, p, rng);
      if (res.revealedMayor) {
        mayorRevealedIds.push(p.id);
        changed = true;
      }
      if (res.readied) changed = true;
    } else if (room.phase === 'day_voting') {
      if (performBotVote(room, p, rng)) changed = true;
    } else if (room.phase === 'day_defense') {
      if (performBotDefenseVerdict(room, p, rng)) changed = true;
    }
  }

  return { mayorRevealedIds, changed };
}
