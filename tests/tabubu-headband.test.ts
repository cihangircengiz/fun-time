import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CardStore } from '../packages/games/tabubu/src/server/cards.ts';
import { GameEngine, type ViewerContext } from '../packages/games/tabubu/src/server/gameEngine.ts';
import { computeSpecialTiles } from '../packages/games/tabubu/src/shared/boardLayout.ts';

const HOST_CTX: ViewerContext = {
  mode: 'display',
  playerId: null,
  isModeratorAuthenticated: true,
  isLocalhost: true,
};

function playerCtx(playerId: string): ViewerContext {
  return {
    mode: 'player',
    playerId,
    isModeratorAuthenticated: false,
    isLocalhost: false,
  };
}

describe('Tabubu Alın Bandı (headband) special tile', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('places headband as the first special tile on the board', () => {
    const tiles = computeSpecialTiles(45);
    expect(tiles.length).toBeGreaterThanOrEqual(4);
    expect(tiles[0].type).toBe('headband');
    expect(tiles.some((t) => t.type === 'headband')).toBe(true);
  });

  it('activates headband rules, teammate card visibility, narrator scoring (+2), and blocks taboo/sabotage', () => {
    const store = new CardStore();
    const eng = new GameEngine(store, '', () => {}, { moderatorPin: '1234' });
    try {
      eng.joinPlayer({ playerId: 'a1', name: 'Ali', avatar: '🎅', teamId: 'teamA' });
      eng.joinPlayer({ playerId: 'a2', name: 'Ayşe', avatar: '🤶', teamId: 'teamA' });
      eng.joinPlayer({ playerId: 'b1', name: 'Can', avatar: '☃️', teamId: 'teamB' });
      eng.joinPlayer({ playerId: 'b2', name: 'Ece', avatar: '🦌', teamId: 'teamB' });

      expect(eng.startGame(HOST_CTX).ok).toBe(true);
      const firstHeadband = computeSpecialTiles(45).find((t) => t.type === 'headband')!;
      expect(firstHeadband).toBeDefined();

      // Normal Turn 1 (teamA): teammate MUST NOT see the word
      expect(eng.startTurn(HOST_CTX).ok).toBe(true);
      vi.advanceTimersByTime(2500);
      const normalTeammateState = eng.getClientState(playerCtx('a2'));
      expect(normalTeammateState.phase).toBe('playing');
      expect(normalTeammateState.activeTurn?.activeSpecial).toBeNull();
      expect(normalTeammateState.activeTurn?.activeCard).toBeNull();

      // Advance teamA precisely onto the headband special tile
      const modCtx = playerCtx(normalTeammateState.activeTurn!.turnModeratorPlayerId!);
      for (let i = 0; i < firstHeadband.index; i++) {
        vi.advanceTimersByTime(400);
        const res = eng.scoreAction(modCtx, 'correct');
        expect(res.ok).toBe(true);
      }

      // End teamA's turn -> should trigger pendingSpecial = 'headband'
      expect(eng.endTurnNow(HOST_CTX).ok).toBe(true);
      const summary = eng.getClientState(HOST_CTX).turnSummary;
      expect(summary?.triggeredSpecial).toBe('headband');
      expect(eng.getClientState(HOST_CTX).teams.teamA.pendingSpecial).toBe('headband');

      // Advance past teamB's turn back to teamA's headband turn
      expect(eng.nextTurn(HOST_CTX).ok).toBe(true); // teamB ready
      expect(eng.startTurn(HOST_CTX).ok).toBe(true);
      vi.advanceTimersByTime(2500);
      expect(eng.endTurnNow(HOST_CTX).ok).toBe(true); // teamB summary
      expect(eng.nextTurn(HOST_CTX).ok).toBe(true); // teamA ready (headband!)

      const readyState = eng.getClientState(HOST_CTX);
      expect(readyState.activeTurn?.activeTeamId).toBe('teamA');
      expect(readyState.activeTurn?.activeSpecial).toBe('headband');
      expect(readyState.activeTurn?.pointsPerCorrect).toBe(2);

      // Start headband turn
      expect(eng.startTurn(HOST_CTX).ok).toBe(true);
      vi.advanceTimersByTime(2500);

      const active = eng.getClientState(HOST_CTX).activeTurn!;
      const narratorId = active.narratorPlayerId!;
      const teammateId = narratorId === 'a1' ? 'a2' : 'a1';
      const oppModId = active.turnModeratorPlayerId!;
      const oppObserverId = oppModId === 'b1' ? 'b2' : 'b1';

      // TV display NEVER leaks the portrait/word
      expect(eng.getClientState(HOST_CTX).activeTurn?.activeCard).toBeNull();
      // Narrator (Tahminci) sees the portrait + name on forehead
      const narratorCard = eng.getClientState(playerCtx(narratorId)).activeTurn?.activeCard;
      expect(narratorCard).not.toBeNull();
      expect(narratorCard?.imageUrl).toMatch(/^\/api\/tabubu\/headband-image\/hb-/);
      expect(narratorCard?.category).toBeTruthy();
      // Opposing Turn Moderator sees the portrait + name
      expect(eng.getClientState(playerCtx(oppModId)).activeTurn?.activeCard).not.toBeNull();
      // Teammate (explainer) sees NOTHING (timer only!)
      expect(eng.getClientState(playerCtx(teammateId)).activeTurn?.activeCard).toBeNull();
      // Opposing observer (Paparazzi!) sees NOTHING (camera only!)
      expect(eng.getClientState(playerCtx(oppObserverId)).activeTurn?.activeCard).toBeNull();

      // Sabotage and taboo are blocked during headband
      const sabRes = eng.triggerSabotage(playerCtx(oppObserverId), 'freeze');
      expect(sabRes.ok).toBe(false);
      const tabooRes = eng.scoreAction(playerCtx(oppModId), 'taboo');
      expect(tabooRes.ok).toBe(false);

      // Narrator can score 'correct' (+2 steps!) and 'pass'
      const scoreBefore = eng.getClientState(HOST_CTX).teams.teamA.score;
      vi.advanceTimersByTime(400);
      expect(eng.scoreAction(playerCtx(narratorId), 'correct').ok).toBe(true);
      expect(eng.getClientState(HOST_CTX).teams.teamA.score).toBe(scoreBefore + 2);

      vi.advanceTimersByTime(400);
      expect(eng.scoreAction(playerCtx(narratorId), 'pass').ok).toBe(true);
      expect(eng.getClientState(HOST_CTX).activeTurn?.passesUsed).toBe(1);
    } finally {
      eng.shutdown();
    }
  });

  it('supports standalone headbandOnlyMode from Turn 1 with double_points and extra_time tiles', () => {
    const store = new CardStore();
    const eng = new GameEngine(store, '', () => {}, { moderatorPin: '1234' });
    try {
      eng.joinPlayer({ playerId: 'a1', name: 'Ali', avatar: '🎅', teamId: 'teamA' });
      eng.joinPlayer({ playerId: 'a2', name: 'Ayşe', avatar: '🤶', teamId: 'teamA' });
      eng.joinPlayer({ playerId: 'b1', name: 'Can', avatar: '☃️', teamId: 'teamB' });

      expect(eng.updateSettings(HOST_CTX, { headbandOnlyMode: true }).ok).toBe(true);
      const specials = eng.getClientState(HOST_CTX).specialTiles;
      expect(specials.length).toBeGreaterThanOrEqual(4);
      expect(specials.every((t) => t.type === 'double_points' || t.type === 'extra_time')).toBe(true);

      // Start game -> Turn 1 is immediately headband (+1 step!)
      expect(eng.startGame(HOST_CTX).ok).toBe(true);
      const ready1 = eng.getClientState(HOST_CTX);
      expect(ready1.activeTurn?.activeSpecial).toBe('headband');
      expect(ready1.activeTurn?.pointsPerCorrect).toBe(1);

      expect(eng.startTurn(HOST_CTX).ok).toBe(true);
      vi.advanceTimersByTime(2500);

      const t1 = eng.getClientState(HOST_CTX).activeTurn!;
      const n1 = t1.narratorPlayerId!;
      const mate1 = n1 === 'a1' ? 'a2' : 'a1';
      expect(eng.getClientState(HOST_CTX).activeTurn?.activeCard).toBeNull();
      const n1Card = eng.getClientState(playerCtx(n1)).activeTurn?.activeCard;
      expect(n1Card?.imageUrl).toMatch(/^\/api\/tabubu\/headband-image\/hb-/);
      expect(n1Card?.category).toBeTruthy();
      expect(eng.getClientState(playerCtx('b1')).activeTurn?.activeCard).not.toBeNull();
      expect(eng.getClientState(playerCtx(mate1)).activeTurn?.activeCard).toBeNull();
      expect(eng.scoreAction(playerCtx('b1'), 'taboo').ok).toBe(false);
      expect(eng.triggerSabotage(playerCtx('b1'), 'flip').ok).toBe(false);

      // Land teamA precisely on the first double_points tile
      const doubleTile = specials.find((t) => t.type === 'double_points')!;
      for (let i = 0; i < doubleTile.index; i++) {
        vi.advanceTimersByTime(400);
        expect(eng.scoreAction(playerCtx(n1), 'correct').ok).toBe(true);
      }
      expect(eng.getClientState(HOST_CTX).teams.teamA.score).toBe(doubleTile.index);

      expect(eng.endTurnNow(HOST_CTX).ok).toBe(true);
      expect(eng.getClientState(HOST_CTX).teams.teamA.pendingSpecial).toBe('double_points');

      // Turn 2 (teamB) is ALSO headband (+1)
      expect(eng.nextTurn(HOST_CTX).ok).toBe(true);
      const ready2 = eng.getClientState(HOST_CTX);
      expect(ready2.activeTurn?.activeTeamId).toBe('teamB');
      expect(ready2.activeTurn?.activeSpecial).toBe('headband');
      expect(ready2.activeTurn?.pointsPerCorrect).toBe(1);

      expect(eng.startTurn(HOST_CTX).ok).toBe(true);
      vi.advanceTimersByTime(2500);
      expect(eng.endTurnNow(HOST_CTX).ok).toBe(true);

      // Turn 3 (teamA) gets headband WITH double_points -> +2 steps!
      expect(eng.nextTurn(HOST_CTX).ok).toBe(true);
      const ready3 = eng.getClientState(HOST_CTX);
      expect(ready3.activeTurn?.activeTeamId).toBe('teamA');
      expect(ready3.activeTurn?.activeSpecial).toBe('headband');
      expect(ready3.activeTurn?.pointsPerCorrect).toBe(2);
    } finally {
      eng.shutdown();
    }
  });
});
