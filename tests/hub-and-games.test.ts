import { describe, expect, it } from 'vitest';
import { CardStore } from '../packages/games/tabubu/src/server/cards.ts';
import { GameEngine } from '../packages/games/tabubu/src/server/gameEngine.ts';
import { createInitialState, upsertPlayer } from '../packages/games/tombalak/src/server/gameEngine.js';

describe('Multi-room isolation', () => {
  it('keeps Tabubu room custom cards & engines strictly isolated in memory', () => {
    const storeA = new CardStore();
    const storeB = new CardStore();
    expect(storeA.getBaseCount()).toBeGreaterThan(50);

    const added = storeA.addCustomCard({
      word: 'TestKelimeOdaA',
      forbidden: ['Bir', 'İki', 'Üç', 'Dört', 'Beş'],
    });
    expect(added.ok).toBe(true);
    expect(storeA.getCustomCards()).toHaveLength(1);
    expect(storeB.getCustomCards()).toHaveLength(0);

    const engA = new GameEngine(storeA, '', () => {}, { moderatorPin: '1234' });
    const engB = new GameEngine(storeB, '', () => {}, { moderatorPin: '5678' });
    engA.joinPlayer({ playerId: 'u1', name: 'Ali', avatar: '⛄', teamId: 'teamA' });
    expect(engA.getModeratorPin()).toBe('1234');
    expect(engB.getModeratorPin()).toBe('5678');
    const stateA = engA.getClientState({ mode: 'display', playerId: null, isModeratorAuthenticated: true, isLocalhost: true });
    const stateB = engB.getClientState({ mode: 'display', playerId: null, isModeratorAuthenticated: true, isLocalhost: true });
    expect(stateA.players.find((p) => p.id === 'u1')?.name).toBe('Ali');
    expect(stateB.players.find((p) => p.id === 'u1')).toBeUndefined();
    engA.shutdown();
    engB.shutdown();
  });

  it('keeps Tombalak room states strictly isolated', () => {
    const room1 = createInitialState();
    const room2 = createInitialState();
    upsertPlayer(room1, 'p1', 'Zeynep');
    expect(room1.players).toHaveLength(1);
    expect(room2.players).toHaveLength(0);
  });
});
