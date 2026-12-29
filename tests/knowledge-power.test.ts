import { describe, expect, it } from 'vitest';
import { sanitizeAvatar, type GameMatchResult } from '@fun-time/shared';
import { PYRAMID_APEX_STEP } from '../packages/games/knowledge-power/src/shared/constants.ts';
import { sanitizeCustomQuestions } from '../packages/games/knowledge-power/src/server/aiPackGenerator.ts';
import { KnowledgeGameEngine } from '../packages/games/knowledge-power/src/server/gameEngine.ts';
import {
  LINKING_CHALLENGES,
  QUESTION_BANK,
  SCRATCH_CHALLENGES,
  SORTING_CHALLENGES,
  TIMELINE_CHALLENGES,
  WHEEL_CHALLENGES,
} from '../packages/games/knowledge-power/src/server/questionBank.ts';

describe('Knowledge is Power (Bilgi Güçtür) engine', () => {
  it('ships a rich Turkish question & challenge bank', () => {
    expect(QUESTION_BANK.length).toBeGreaterThanOrEqual(70);
    expect(LINKING_CHALLENGES.length).toBeGreaterThanOrEqual(6);
    expect(SORTING_CHALLENGES.length).toBeGreaterThanOrEqual(5);
    expect(WHEEL_CHALLENGES.length).toBeGreaterThanOrEqual(4);
    expect(TIMELINE_CHALLENGES.length).toBeGreaterThanOrEqual(3);
    expect(SCRATCH_CHALLENGES.length).toBeGreaterThanOrEqual(3);
    for (const q of QUESTION_BANK) {
      expect(q.options.length).toBe(4);
      expect(q.correctIndex).toBeGreaterThanOrEqual(0);
      expect(q.correctIndex).toBeLessThanOrEqual(3);
    }
  });

  it('validates selfie dataUrl & prop safely', () => {
    const engine = new KnowledgeGameEngine('TEST');
    engine.addOrUpdatePlayer({ playerId: 'p1', name: 'Ali', avatar: sanitizeAvatar(null) });

    expect(engine.setPlayerSelfie('p1', 'data:text/html;base64,PGh0bWw+', 'crown').ok).toBe(false);
    expect(engine.setPlayerSelfie('p1', `data:image/jpeg;base64,${'A'.repeat(100_000)}`, 'crown').ok).toBe(false);
    expect(engine.setPlayerSelfie('p1', 'data:image/jpeg;base64,/9j/4AAQSkZJRg==', 'wizard').ok).toBe(true);
    expect(engine.setPlayerSelfie('p1', undefined, 'ninja').ok).toBe(true);
    expect(engine.setPlayerSelfie('p1', undefined, 'party').ok).toBe(true);
    expect(engine.setPlayerSelfie('p1', undefined, 'alien').ok).toBe(true);

    const p = engine.players.get('p1')!;
    expect(p.selfieProp).toBe('alien');
    expect(p.selfieDataUrl).toContain('data:image/jpeg;base64,');
  });

  it('supports reflect shield bounce, live sabotage progress, AI custom doors, timeline & scratch challenges', () => {
    const engine = new KnowledgeGameEngine('MEGA');
    engine.updateSettings({ matchLength: 'short', powerPlayMode: 'full8' });
    engine.addOrUpdatePlayer({ playerId: 'p1', name: 'Ayşe', avatar: sanitizeAvatar(null) });
    engine.addOrUpdatePlayer({ playerId: 'p2', name: 'Mehmet', avatar: sanitizeAvatar(null) });

    // AI custom topic suggestion + door registration
    const sug = engine.suggestTopic('p1', 'Uzay Savaşları');
    expect(sug.ok).toBe(true);
    engine.registerAiCustomDoor(sug.suggestion!.id, 'Uzay Savaşları', 'Ayşe', [
      {
        id: 'aiq1',
        categoryId: 'pop_kultur',
        categoryLabel: 'Uzay Savaşları',
        categoryEmoji: '✨',
        prompt: 'Test sorusu?',
        options: ['A', 'B', 'C', 'D'],
        correctIndex: 0,
        funFact: 'Test!',
        nextDoorTags: ['bilim'],
        difficulty: 'easy',
        theme: 'custom',
      },
    ]);

    engine.startMatch();
    expect(engine.doors.some((d) => d.isAiCustom && d.label === 'Uzay Savaşları')).toBe(true);

    // Move to power_play_pick
    engine.castDoorVote('p1', engine.doors[0].id);
    engine.castDoorVote('p2', engine.doors[0].id);
    engine.advancePhase();
    expect(engine.phase).toBe('power_play_pick');

    // p2 activates reflect shield; p1 attacks p2 -> bounces back onto p1!
    const p1 = engine.players.get('p1')!;
    expect(engine.activateReflectShield('p2').ok).toBe(true);
    expect(engine.castPowerPlay('p1', p1.handPowerPlays[0], 'p2').ok).toBe(true);
    engine.advancePhase();
    expect(engine.phase).toBe('power_play_reveal');
    expect(engine.powerPlayNotices.some((n) => n.reflected === true)).toBe(true);
    expect(engine.players.get('p2')!.sabotagesReflected).toBe(1);
    expect(engine.players.get('p2')!.reflectShieldAvailable).toBe(false);
    expect(engine.players.get('p1')!.incomingPowerPlays.length).toBeGreaterThanOrEqual(1);

    // Live sabotage progress tracking
    expect(engine.updateSabotageProgress('p1', 45)).toBe(true);
    expect(engine.players.get('p1')!.sabotageProgressPct).toBe(45);
    expect(engine.players.get('p1')!.sabotageCleared).toBe(false);
    expect(engine.updateSabotageProgress('p1', 100)).toBe(true);
    expect(engine.players.get('p1')!.sabotageCleared).toBe(true);
  });

  it('sanitizes custom imported question packs', () => {
    const cleaned = sanitizeCustomQuestions({
      questions: [
        { prompt: 'Geçerli?', options: ['A', 'B', 'C', 'D'], correctIndex: 2 },
        { prompt: 'Eksik şık', options: ['A', 'B'], correctIndex: 0 },
        { prompt: 'Hatalı index', options: ['A', 'B', 'C', 'D'], correctIndex: 9 },
      ],
    });
    expect(cleaned.length).toBe(1);
    expect(cleaned[0].correctIndex).toBe(2);
  });

  it('runs a full short match: door vote, power plays, quiz, challenge, pyramid climb & victory result', () => {
    let emitted: GameMatchResult | null = null;
    const engine = new KnowledgeGameEngine('KIP1', {
      onMatchFinished: (res) => {
        emitted = res;
      },
    });
    engine.updateSettings({ matchLength: 'short', powerPlayMode: 'full8', comebackDoubleTrouble: true });
    engine.addOrUpdatePlayer({ playerId: 'p1', name: 'Ayşe', avatar: sanitizeAvatar(null) });
    engine.addOrUpdatePlayer({ playerId: 'p2', name: 'Mehmet', avatar: sanitizeAvatar(null) });
    engine.addBots(2);
    expect(engine.players.size).toBe(4);

    const startRes = engine.startMatch();
    expect(startRes.ok).toBe(true);
    expect(engine.phase).toBe('door_vote');
    expect(engine.doors.length).toBe(4);

    // Run through all 4 quiz rounds + mini challenge
    let safety = 0;
    while (engine.phase !== 'pyramid_intro' && safety++ < 60) {
      if (engine.phase === 'door_vote') {
        engine.castDoorVote('p1', engine.doors[0].id);
        engine.castDoorVote('p2', engine.doors[0].id);
        engine.runBotsForCurrentPhase();
        expect(engine.areAllDoorsVoted()).toBe(true);
        engine.advancePhase();
      } else if (engine.phase === 'power_play_pick') {
        const p1 = engine.players.get('p1')!;
        const p2 = engine.players.get('p2')!;
        expect(p1.handPowerPlays.length).toBeGreaterThanOrEqual(2);
        // Self-target blocked
        expect(engine.castPowerPlay('p1', p1.handPowerPlays[0], 'p1').ok).toBe(false);
        expect(engine.castPowerPlay('p1', p1.handPowerPlays[0], 'p2').ok).toBe(true);
        expect(engine.castPowerPlay('p2', p2.handPowerPlays[0], 'p1').ok).toBe(true);
        engine.runBotsForCurrentPhase();
        engine.advancePhase();
        expect(engine.phase).toBe('power_play_reveal');
        expect(engine.powerPlayNotices.length).toBeGreaterThanOrEqual(2);
        engine.advancePhase();
        expect(engine.phase).toBe('question');
      } else if (engine.phase === 'question') {
        const snapHidden = engine.buildSnapshot('p1');
        expect(snapHidden.currentQuestion?.correctIndex).toBeUndefined();
        const correct = engine.currentQuestion!.correctIndex;
        engine.submitAnswer('p1', correct);
        engine.submitAnswer('p2', (correct + 1) % 4);
        engine.runBotsForCurrentPhase();
        engine.advancePhase();
      } else if (engine.phase === 'challenge_play') {
        const ch = engine.currentChallenge!;
        if (ch.kind === 'linking') {
          for (const pair of ch.pairs) {
            const res = engine.submitChallengeAction('p1', { kind: 'linking', leftId: pair.id, rightId: pair.id });
            expect(res.correct).toBe(true);
          }
        } else if (ch.kind === 'sorting') {
          for (const it of ch.items) {
            const res = engine.submitChallengeAction('p1', { kind: 'sorting', itemId: it.id, bucket: it.bucket });
            expect(res.correct).toBe(true);
          }
        } else if (ch.kind === 'wheel') {
          for (const pr of ch.prompts) {
            const res = engine.submitChallengeAction('p1', { kind: 'wheel', promptId: pr.id, sliceIndex: pr.correctSlice });
            expect(res.correct).toBe(true);
          }
        } else if (ch.kind === 'timeline') {
          const ordered = [...ch.events].sort((a, b) => a.year - b.year).map((e) => e.id);
          const res = engine.submitChallengeAction('p1', { kind: 'timeline', orderedIds: ordered });
          expect(res.correct).toBe(true);
          expect(res.revealedOrder?.length).toBe(ch.events.length);
        } else if (ch.kind === 'scratch') {
          for (const card of ch.cards) {
            const res = engine.submitChallengeAction('p1', {
              kind: 'scratch',
              cardId: card.id,
              optionIndex: card.correctIndex,
              scratchPct: 30,
            });
            expect(res.correct).toBe(true);
          }
        }
        engine.runBotsForCurrentPhase();
        engine.advancePhase();
      } else {
        engine.advancePhase();
      }
    }

    expect(engine.phase).toBe('pyramid_intro');
    expect(engine.players.get('p1')!.pyramidStep).toBeGreaterThanOrEqual(1);

    // Run pyramid finale until victory
    let pSafety = 0;
    while (engine.phase !== 'victory' && pSafety++ < 60) {
      if (engine.phase === 'pyramid_power_play') {
        const p1 = engine.players.get('p1')!;
        engine.castPowerPlay('p1', p1.handPowerPlays[0], 'p2');
        engine.runBotsForCurrentPhase();
        engine.advancePhase();
        expect(engine.phase).toBe('pyramid_power_play_reveal');
        engine.advancePhase();
        expect(engine.phase).toBe('pyramid_question');
      } else if (engine.phase === 'pyramid_question') {
        engine.submitAnswer('p1', engine.currentQuestion!.correctIndex);
        engine.runBotsForCurrentPhase();
        engine.advancePhase();
      } else {
        engine.advancePhase();
      }
    }

    expect(engine.phase).toBe('victory');
    expect(engine.players.get('p1')!.pyramidStep).toBeLessThanOrEqual(PYRAMID_APEX_STEP);
    expect(engine.victoryRoast).toBeTruthy();
    expect(engine.nemesisPair).not.toBeNull();
    expect(emitted).not.toBeNull();
    expect(emitted!.gameId).toBe('knowledge-power');
    expect(emitted!.rankings.length).toBe(2); // only human Hub players
  });
});
