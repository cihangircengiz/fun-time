import { describe, expect, it } from 'vitest';
import {
  areAllNightActionsLocked,
  buildDisplaySnapshot,
  buildPlayerSnapshot,
  computeGameAwards,
  computeRoleDistribution,
  createRoom,
  disconnectPlayer,
  enterDayDiscussion,
  enterDayVoting,
  enterNight,
  fillWithBots,
  getValidNightTargets,
  joinOrReconnectPlayer,
  resolveDefense,
  resolveNight,
  resolveVoting,
  revealMayor,
  sendWhisper,
  setGhostGuess,
  setLastWill,
  setSurpriseEventsEnabled,
  startGame,
  submitAccusation,
  submitDefenseVerdict,
  submitNightAction,
  submitVote,
  triggerGhostBoo,
} from '../packages/games/hirsizvar/src/server/gameEngine.ts';
import { runAllBotsForCurrentPhase } from '../packages/games/hirsizvar/src/server/botRunner.ts';
import type { RoleId } from '../packages/games/hirsizvar/src/shared/types';

function makeRoomWithRoles(roles: RoleId[]) {
  const room = createRoom('TEST');
  roles.forEach((_, idx) => {
    const res = joinOrReconnectPlayer(room, {
      name: `Oyuncu ${idx + 1}`,
      isHost: idx === 0,
    });
    if (!res.ok) throw new Error(res.error);
  });
  const started = startGame(room, { fixedRoles: roles });
  if (!started.ok) throw new Error(started.error);
  return room;
}

describe('computeRoleDistribution', () => {
  it('assigns balanced roles for 4 to 12 players', () => {
    expect(computeRoleDistribution(4)).toEqual(['katil', 'doktor', 'baskan', 'koylu']);
    expect(computeRoleDistribution(5)).toEqual(['katil', 'doktor', 'eskort', 'baskan', 'koylu']);
    expect(computeRoleDistribution(6)).toEqual([
      'katil',
      'doktor',
      'eskort',
      'baskan',
      'soytari',
      'koylu',
    ]);
    const dist8 = computeRoleDistribution(8);
    expect(dist8.filter((r) => r === 'katil').length).toBe(2);
    expect(dist8.filter((r) => r === 'doktor').length).toBe(1);
    expect(dist8.filter((r) => r === 'eskort').length).toBe(1);
    expect(dist8.filter((r) => r === 'baskan').length).toBe(1);
    expect(dist8.filter((r) => r === 'soytari').length).toBe(1);
    expect(dist8.filter((r) => r === 'koylu').length).toBe(2);

    const dist12 = computeRoleDistribution(12);
    expect(dist12.filter((r) => r === 'katil').length).toBe(3);
    expect(dist12.length).toBe(12);
  });
});

describe('night mechanics', () => {
  it('kills target when unprotected and reveals role', () => {
    const room = makeRoomWithRoles(['katil', 'doktor', 'eskort', 'baskan', 'soytari', 'koylu']);
    enterNight(room);
    const [katil, , , , , koylu] = room.players;

    expect(submitNightAction(room, katil.id, koylu.id).ok).toBe(true);
    const out = resolveNight(room);

    expect(out.killedPlayerId).toBe(koylu.id);
    expect(koylu.alive).toBe(false);
    expect(room.morningReport?.killedPlayerRole).toBe('koylu');

    const snapshot = buildPlayerSnapshot(room, room.players[3].id);
    const deadPub = snapshot.players.find((p) => p.id === koylu.id);
    expect(deadPub?.revealedRole).toBe('koylu');
  });

  it('doctor saves victim, cannot repeat same target consecutively, and self-protect is limited to 1x', () => {
    const room = makeRoomWithRoles(['katil', 'doktor', 'eskort', 'baskan', 'koylu']);
    const [katil, doktor, , baskan, koylu] = room.players;

    // Night 1: doctor protects baskan while katil attacks baskan
    enterNight(room);
    submitNightAction(room, katil.id, baskan.id);
    submitNightAction(room, doktor.id, baskan.id);
    const n1 = resolveNight(room);
    expect(n1.savedPlayerId).toBe(baskan.id);
    expect(baskan.alive).toBe(true);

    // Night 2: doctor cannot protect baskan consecutively, can self-protect once
    enterNight(room, true);
    expect(getValidNightTargets(room, doktor)).not.toContain(baskan.id);
    expect(submitNightAction(room, doktor.id, baskan.id).ok).toBe(false);
    expect(submitNightAction(room, doktor.id, doktor.id).ok).toBe(true);
    submitNightAction(room, katil.id, doktor.id);
    const n2 = resolveNight(room);
    expect(n2.savedPlayerId).toBe(doktor.id);
    expect(doktor.doctorSelfProtectUsed).toBe(true);

    // Night 3: doctor cannot self-protect again, can protect baskan again
    enterNight(room, true);
    expect(getValidNightTargets(room, doktor)).not.toContain(doktor.id);
    expect(getValidNightTargets(room, doktor)).toContain(baskan.id);
    expect(submitNightAction(room, doktor.id, doktor.id).ok).toBe(false);
    expect(submitNightAction(room, doktor.id, koylu.id).ok).toBe(true);
  });

  it('gives decoy night guesses to koylu, baskan, and soytari with full lock-in and Sixth Sense award', () => {
    const room = makeRoomWithRoles(['katil', 'doktor', 'eskort', 'baskan', 'soytari', 'koylu']);
    const [katil, doktor, eskort, baskan, soytari, koylu] = room.players;
    enterNight(room, false, { forcedSurpriseEvent: null });

    // Non-action roles receive living targets excluding themselves
    for (const p of [baskan, soytari, koylu]) {
      const valid = getValidNightTargets(room, p);
      expect(valid).not.toContain(p.id);
      expect(valid.length).toBe(5);
      expect(submitNightAction(room, p.id, p.id, true).ok).toBe(false);
    }

    // Locking only katil/doktor/eskort does not finish night
    const l1 = submitNightAction(room, katil.id, eskort.id, true);
    const l2 = submitNightAction(room, doktor.id, eskort.id, true);
    const l3 = submitNightAction(room, eskort.id, doktor.id, true);
    expect(l1.ok && l1.allLocked).toBe(false);
    expect(l2.ok && l2.allLocked).toBe(false);
    expect(l3.ok && l3.allLocked).toBe(false);
    expect(areAllNightActionsLocked(room)).toBe(false);

    // Non-action roles lock in decoy guesses
    const l4 = submitNightAction(room, baskan.id, doktor.id, true);
    const l5 = submitNightAction(room, soytari.id, eskort.id, true);
    expect(l4.ok && l4.allLocked).toBe(false);
    expect(l5.ok && l5.allLocked).toBe(false);
    const finalLock = submitNightAction(room, koylu.id, katil.id, true);
    expect(finalLock.ok && finalLock.allLocked).toBe(true);
    expect(areAllNightActionsLocked(room)).toBe(true);

    // Decoy guesses do not cause extra deaths/blocks; katil was blocked? no, doktor was blocked -> eskort dies
    const out = resolveNight(room);
    expect(out.killedPlayerId).toBe(eskort.id);
    expect(koylu.alive).toBe(true);
    expect(baskan.alive).toBe(true);
    expect(soytari.alive).toBe(true);

    const awards = computeGameAwards(room);
    const sixth = awards.find((a) => a.id === 'sixth_sense');
    expect(sixth).toBeTruthy();
    expect(sixth?.winnerPlayerId).toBe(koylu.id);
    expect(sixth?.title).toBe('Altıncı His');
  });

  it('escort blocks katil and sends private notification', () => {
    const room = makeRoomWithRoles(['katil', 'doktor', 'eskort', 'baskan', 'koylu']);
    const [katil, , eskort, , koylu] = room.players;
    enterNight(room);

    submitNightAction(room, eskort.id, katil.id);
    submitNightAction(room, katil.id, koylu.id);
    const out = resolveNight(room);

    expect(out.killedPlayerId).toBeNull();
    expect(out.blockedPlayerId).toBe(katil.id);
    expect(koylu.alive).toBe(true);

    const katilSnap = buildPlayerSnapshot(room, katil.id);
    const koyluSnap = buildPlayerSnapshot(room, koylu.id);
    expect(katilSnap.me.blockedLastNight).toBe(true);
    expect(koyluSnap.me.blockedLastNight).toBe(false);
  });

  it('escort blocking doctor cancels protection without consuming self-protect', () => {
    const room = makeRoomWithRoles(['katil', 'doktor', 'eskort', 'baskan', 'koylu']);
    const [katil, doktor, eskort] = room.players;
    enterNight(room);

    submitNightAction(room, eskort.id, doktor.id);
    submitNightAction(room, doktor.id, doktor.id);
    submitNightAction(room, katil.id, doktor.id);
    const out = resolveNight(room);

    expect(out.killedPlayerId).toBe(doktor.id);
    expect(doktor.alive).toBe(false);
    expect(doktor.doctorSelfProtectUsed).toBe(false);
  });
});

describe('day voting, mayor, and jester', () => {
  it('mayor reveal makes vote count as 2 even mid-vote', () => {
    const room = makeRoomWithRoles(['katil', 'doktor', 'baskan', 'koylu', 'soytari']);
    const [katil, doktor, baskan, koylu, soytari] = room.players;
    enterDayVoting(room);

    submitVote(room, baskan.id, katil.id);
    submitVote(room, doktor.id, koylu.id);
    submitVote(room, soytari.id, doktor.id);
    submitVote(room, katil.id, 'skip');
    submitVote(room, koylu.id, baskan.id);

    // Reveal mayor AFTER voting -> baskan's existing vote jumps from 1 to 2
    expect(revealMayor(room, baskan.id).ok).toBe(true);

    const voteOut = resolveVoting(room);
    expect(voteOut.phaseChangedTo).toBe('day_defense');
    expect(room.defenseAccusedId).toBe(katil.id);
    // Execute on defense
    resolveDefense(room);
    expect(room.voteResult?.eliminatedPlayerId).toBe(katil.id);
    expect(room.voteResult?.voteDetails.find((v) => v.voterId === baskan.id)?.weight).toBe(2);
    expect(room.winner).toBe('koyluler');
  });

  it('tie vote eliminates nobody', () => {
    const room = makeRoomWithRoles(['katil', 'doktor', 'baskan', 'koylu']);
    const [katil, doktor, baskan, koylu] = room.players;
    enterDayVoting(room);

    submitVote(room, katil.id, doktor.id);
    submitVote(room, baskan.id, doktor.id);
    submitVote(room, doktor.id, katil.id);
    submitVote(room, koylu.id, katil.id);

    const out = resolveVoting(room);
    expect(out.killedPlayerId).toBeNull();
    expect(room.voteResult?.isTie).toBe(true);
    expect(room.players.every((p) => p.alive)).toBe(true);
  });

  it('jester wins alone when lynched, does not win when killed at night', () => {
    const room1 = makeRoomWithRoles(['katil', 'doktor', 'baskan', 'soytari', 'koylu', 'eskort']);
    const soytari1 = room1.players[3];
    enterDayVoting(room1);
    room1.players.forEach((p) => {
      if (p.id !== soytari1.id) submitVote(room1, p.id, soytari1.id);
    });
    const vOut = resolveVoting(room1);
    expect(vOut.phaseChangedTo).toBe('day_defense');
    const out1 = resolveDefense(room1);
    expect(out1.effects).toContain('jester_win');
    expect(room1.winner).toBe('soytari');
    expect(room1.phase).toBe('game_over');
    expect(room1.voteResult?.jesterWon).toBe(true);

    const room2 = makeRoomWithRoles(['katil', 'doktor', 'baskan', 'soytari', 'koylu', 'eskort']);
    const [katil2, , , soytari2] = room2.players;
    enterNight(room2);
    submitNightAction(room2, katil2.id, soytari2.id);
    resolveNight(room2);
    expect(soytari2.alive).toBe(false);
    expect(room2.winner).toBeNull();
    expect(room2.phase).toBe('morning_report');
  });
});

describe('reconnect and snapshot privacy', () => {
  it('reclaims disconnected player seat by playerId or Turkish-normalized name', () => {
    const room = createRoom('YIL2');
    const a = joinOrReconnectPlayer(room, { name: 'Çağrı', isHost: true });
    joinOrReconnectPlayer(room, { name: 'Işıl' });
    joinOrReconnectPlayer(room, { name: 'Can' });
    joinOrReconnectPlayer(room, { name: 'Elif' });
    if (!a.ok) throw new Error('setup failed');

    startGame(room);
    disconnectPlayer(room, a.player.id);

    // Duplicate active name should fail
    const dup = joinOrReconnectPlayer(room, { name: 'CAN' });
    expect(dup.ok).toBe(false);

    // Turkish lowercase reconnect should succeed
    const rec = joinOrReconnectPlayer(room, { name: '  çağrı ' });
    expect(rec.ok).toBe(true);
    if (rec.ok) {
      expect(rec.reconnected).toBe(true);
      expect(rec.player.id).toBe(a.player.id);
      expect(rec.player.connected).toBe(true);
    }
  });

  it('hides secret roles of alive non-revealed players from other players', () => {
    const room = makeRoomWithRoles(['katil', 'katil', 'doktor', 'eskort', 'baskan', 'soytari', 'koylu', 'koylu']);
    const [k1, k2, doktor, , baskan] = room.players;

    const dokSnap = buildPlayerSnapshot(room, doktor.id);
    expect(dokSnap.players.find((p) => p.id === k1.id)?.revealedRole).toBeNull();
    expect(dokSnap.players.find((p) => p.id === baskan.id)?.revealedRole).toBeNull();
    expect(dokSnap.me.fellowKatilIds).toEqual([]);

    const k1Snap = buildPlayerSnapshot(room, k1.id);
    expect(k1Snap.me.fellowKatilIds).toEqual([k2.id]);
  });

  it('completes full 8-player bot simulation cleanly', () => {
    const room = createRoom('SIM8', true);
    fillWithBots(room, 8);
    expect(startGame(room).ok).toBe(true);

    let guard = 0;
    while (room.phase !== 'game_over' && guard < 35) {
      guard++;
      enterNight(room, guard > 1);
      runAllBotsForCurrentPhase(room, null);
      const nightOut = resolveNight(room);
      if (nightOut.phaseChangedTo === 'game_over') break;
      enterDayDiscussion(room);
      runAllBotsForCurrentPhase(room, null);
      enterDayVoting(room);
      runAllBotsForCurrentPhase(room, null);
      const voteOut = resolveVoting(room);
      if (voteOut.phaseChangedTo === 'day_defense') {
        runAllBotsForCurrentPhase(room, null);
        resolveDefense(room);
      }
    }

    expect(room.phase).toBe('game_over');
    expect(room.winner).toBeTruthy();
  });

  it('supports display-hosted rooms without promoting first phone to host and hides secret roles', () => {
    const room = createRoom('DISP', false, true);
    const p1 = joinOrReconnectPlayer(room, { name: 'Ali' });
    const p2 = joinOrReconnectPlayer(room, { name: 'Veli' });
    const p3 = joinOrReconnectPlayer(room, { name: 'Ayşe' });
    const p4 = joinOrReconnectPlayer(room, { name: 'Zeynep' });
    if (!p1.ok || !p2.ok || !p3.ok || !p4.ok) throw new Error('join failed');

    expect(p1.player.isHost).toBe(false);
    expect(startGame(room, { fixedRoles: ['katil', 'doktor', 'baskan', 'koylu'] }).ok).toBe(true);

    enterNight(room);
    const snapBefore = buildDisplaySnapshot(room);
    expect(snapBefore.nightProgress).toEqual({ totalActors: 4, lockedActors: 0 });
    expect(snapBefore.players.every((p) => p.revealedRole === null)).toBe(true);

    submitNightAction(room, p1.player.id, p4.player.id, true);
    const snapAfter = buildDisplaySnapshot(room);
    expect(snapAfter.nightProgress).toEqual({ totalActors: 4, lockedActors: 1 });
    expect(snapAfter.players.find((p) => p.id === p1.player.id)?.nightReady).toBe(true);
    expect(snapAfter.players.find((p) => p.id === p4.player.id)?.nightReady).toBe(false);
    expect(snapAfter.players.every((p) => p.revealedRole === null)).toBe(true);
  });
});

describe('party fun features', () => {
  it('saves last will and exposes it upon night death and day elimination', () => {
    const room = makeRoomWithRoles(['katil', 'doktor', 'eskort', 'baskan', 'soytari', 'koylu']);
    const [katil, , , , , koylu] = room.players;

    expect(setLastWill(room, koylu.id, 'Beni vuran utansın!').ok).toBe(true);
    enterNight(room, false, { forcedSurpriseEvent: null });
    submitNightAction(room, katil.id, koylu.id);
    resolveNight(room);

    expect(room.morningReport?.killedPlayerLastWill).toBe('Beni vuran utansın!');
    expect(setLastWill(room, koylu.id, 'Değiştiremem').ok).toBe(false);
  });

  it('supports anonymous whispers for living and ghost players with 2/round limit', () => {
    const room = makeRoomWithRoles(['katil', 'doktor', 'baskan', 'koylu']);
    const [katil, , , koylu] = room.players;
    enterNight(room, false, { forcedSurpriseEvent: null });
    submitNightAction(room, katil.id, koylu.id);
    resolveNight(room);

    // Not allowed outside day
    expect(sendWhisper(room, koylu.id, 'Gece fısıltı').ok).toBe(false);

    enterDayDiscussion(room);
    expect(sendWhisper(room, katil.id, 'Köyden selam').ok).toBe(true);
    expect(sendWhisper(room, katil.id, 'İkinci mesaj').ok).toBe(true);
    expect(sendWhisper(room, katil.id, 'Üçüncü engellenmeli').ok).toBe(false);

    expect(sendWhisper(room, koylu.id, 'Öbür taraftan fısıltı!').ok).toBe(true);
    expect(room.whispers[0].fromGhost).toBe(false);
    expect(room.whispers[2].fromGhost).toBe(true);
  });

  it('enforces 15s cooldown on ghost boo and awards Medyum Hayalet for correct guess', () => {
    const room = makeRoomWithRoles(['katil', 'doktor', 'eskort', 'baskan', 'koylu']);
    const [katil, , , , koylu] = room.players;
    enterNight(room, false, { forcedSurpriseEvent: null });
    submitNightAction(room, katil.id, koylu.id);
    resolveNight(room);

    const t0 = 1_000_000;
    expect(triggerGhostBoo(room, koylu.id, t0).ok).toBe(true);
    expect(triggerGhostBoo(room, koylu.id, t0 + 5_000).ok).toBe(false);
    expect(triggerGhostBoo(room, koylu.id, t0 + 15_000).ok).toBe(true);

    expect(setGhostGuess(room, koylu.id, katil.id).ok).toBe(true);
    const awards = computeGameAwards(room);
    expect(awards.some((a) => a.id === 'psychic' && a.winnerPlayerId === koylu.id)).toBe(true);
    expect(awards.some((a) => a.id === 'unlucky' && a.winnerPlayerId === koylu.id)).toBe(true);
  });

  it('applies kar_firtinasi (hidden live votes) and sisli_yilbasi (fogged role)', () => {
    const room = makeRoomWithRoles(['katil', 'doktor', 'eskort', 'baskan', 'koylu']);
    const [katil, doktor, , , koylu] = room.players;

    // Lobby toggle check
    const lobby = createRoom('SURP');
    expect(lobby.surpriseEventsEnabled).toBe(true);
    expect(setSurpriseEventsEnabled(lobby, false).ok).toBe(true);
    expect(lobby.surpriseEventsEnabled).toBe(false);

    // Sisli Yılbaşı hides victim's role on morning report and public snapshots
    enterNight(room, false, { forcedSurpriseEvent: 'sisli_yilbasi' });
    submitNightAction(room, katil.id, koylu.id);
    resolveNight(room);
    expect(room.morningReport?.roleHiddenByFog).toBe(true);
    expect(room.morningReport?.killedPlayerRole).toBeNull();
    expect(
      buildDisplaySnapshot(room).players.find((p) => p.id === koylu.id)?.revealedRole,
    ).toBeNull();

    // Kar Fırtınası hides live vote targets while preserving myVoteTarget
    enterNight(room, true, { forcedSurpriseEvent: 'kar_firtinasi' });
    submitNightAction(room, katil.id, doktor.id);
    submitNightAction(room, doktor.id, doktor.id); // save!
    resolveNight(room);
    enterDayVoting(room);
    submitVote(room, doktor.id, katil.id);

    const disp = buildDisplaySnapshot(room);
    expect(disp.hiddenLiveVotes).toBe(true);
    expect(disp.players.every((p) => p.voteTarget === null)).toBe(true);

    const docSnap = buildPlayerSnapshot(room, doktor.id);
    expect(docSnap.hiddenLiveVotes).toBe(true);
    expect(docSnap.me.myVoteTarget).toBe(katil.id);
  });

  it('supports sessizlik_laneti, accusations spotlight, day_defense pardon/guilty (mayor 2x), and elimination dare', () => {
    const room = makeRoomWithRoles(['katil', 'doktor', 'eskort', 'baskan', 'koylu']);
    const [katil, doktor, eskort, baskan, koylu] = room.players;

    // Sessizlik Laneti curses a living player + night kill assigns eliminationDare
    enterNight(room, false, { forcedSurpriseEvent: 'sessizlik_laneti' });
    submitNightAction(room, katil.id, koylu.id);
    resolveNight(room);
    expect(room.silencedPlayerId).toBeTruthy();
    expect(room.players.find((p) => p.id === room.silencedPlayerId)?.alive).toBe(true);
    expect(room.morningReport?.eliminationDare).toBeTruthy();

    // Accusations spotlight during day_discussion
    enterDayDiscussion(room);
    expect(submitAccusation(room, doktor.id, katil.id).ok).toBe(true);
    expect(submitAccusation(room, eskort.id, katil.id).ok).toBe(true);
    expect(submitAccusation(room, baskan.id, doktor.id).ok).toBe(true);
    const dispAcc = buildDisplaySnapshot(room);
    expect(dispAcc.mostAccusedPlayerId).toBe(katil.id);
    expect(dispAcc.accusations[katil.id]).toBe(2);
    // Toggle off own accusation
    expect(submitAccusation(room, doktor.id, katil.id).ok).toBe(true);
    expect(buildDisplaySnapshot(room).accusations[katil.id]).toBe(1);

    // Defense Pardon via revealed Mayor 2x weight vs 1 guilty
    expect(revealMayor(room, baskan.id).ok).toBe(true);
    enterDayVoting(room);
    submitVote(room, doktor.id, katil.id);
    submitVote(room, eskort.id, katil.id);
    submitVote(room, katil.id, 'skip');
    submitVote(room, baskan.id, 'skip'); // baskan(2) vs doktor+eskort(2)? make eskort vote katil + doktor vote katil + baskan vote katil!
    submitVote(room, baskan.id, katil.id);

    const voteOut = resolveVoting(room);
    expect(voteOut.phaseChangedTo).toBe('day_defense');
    expect(submitDefenseVerdict(room, katil.id, 'pardon').ok).toBe(false); // accused cannot vote
    expect(submitDefenseVerdict(room, doktor.id, 'guilty').ok).toBe(true);
    expect(submitDefenseVerdict(room, eskort.id, 'guilty').ok).toBe(true);
    expect(submitDefenseVerdict(room, baskan.id, 'pardon').ok).toBe(true); // 2 vs 2 -> tie executes!
    // Check tie executes:
    const tieDefense = resolveDefense(room);
    expect(tieDefense.killedPlayerId).toBe(katil.id);
    expect(room.voteResult?.pardoned).toBe(false);
    expect(room.voteResult?.eliminationDare).toBeTruthy();

    // Test strict pardon (pardonWeight > guiltyWeight) keeps accused alive
    const room2 = makeRoomWithRoles(['katil', 'doktor', 'eskort', 'baskan', 'koylu']);
    const [k2, d2, e2, b2] = room2.players;
    enterDayDiscussion(room2);
    revealMayor(room2, b2.id);
    enterDayVoting(room2);
    submitVote(room2, d2.id, e2.id);
    submitVote(room2, b2.id, e2.id);
    expect(resolveVoting(room2).phaseChangedTo).toBe('day_defense');
    submitDefenseVerdict(room2, d2.id, 'guilty');
    submitDefenseVerdict(room2, k2.id, 'pardon');
    submitDefenseVerdict(room2, b2.id, 'pardon'); // pardon=3 vs guilty=1
    const pardoned = resolveDefense(room2);
    expect(pardoned.killedPlayerId).toBeNull();
    expect(room2.voteResult?.pardoned).toBe(true);
    expect(e2.alive).toBe(true);
  });

  it('clears oracleComment and newspaper cleanly on enterNight and startGame', () => {
    const room = makeRoomWithRoles(['katil', 'doktor', 'eskort', 'baskan', 'koylu']);
    room.oracleComment = {
      id: 'o1',
      round: 1,
      text: 'Test kehanet',
      isAi: true,
      timestamp: Date.now(),
    };
    room.newspaper = {
      editionDate: '1 Ocak 2027',
      headline: 'TEST',
      subheadline: 'Alt',
      story: 'Hikaye',
      playerRoasts: [],
      generatedByAi: true,
    };

    enterNight(room, true, { forcedSurpriseEvent: null });
    expect(room.oracleComment).toBeNull();
    expect(room.oracleLoading).toBe(false);

    // Full reset on new game via lobby
    room.phase = 'lobby';
    expect(startGame(room).ok).toBe(true);
    expect(room.newspaper).toBeNull();
    expect(room.oracleComment).toBeNull();
  });
});
