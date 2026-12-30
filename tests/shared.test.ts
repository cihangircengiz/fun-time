import { describe, expect, it } from 'vitest';
import {
  AVATAR_BASES,
  AVATAR_COLORS,
  AVATAR_DETAILS,
  AVATAR_HATS,
  calculatePartyPoints,
  GAME_CATALOG,
  avatarToEmoji,
  DEFAULT_AVATAR,
  sanitizeAvatar,
} from '../packages/shared/src/index.ts';

describe('@fun-time/shared', () => {
  it('lists all 6 standalone games with unique namespaces', () => {
    expect(GAME_CATALOG).toHaveLength(6);
    const ids = new Set(GAME_CATALOG.map((g) => g.id));
    expect(ids).toEqual(new Set(['hirsizvar', 'hot-potato', 'buzzer', 'tabubu', 'tombalak', 'knowledge-power']));
    const namespaces = new Set(GAME_CATALOG.map((g) => g.namespace));
    expect(namespaces.size).toBe(6);
  });

  it('calculates standard party points, trophies and badge bonuses accurately', () => {
    const scored = calculatePartyPoints({
      gameId: 'buzzer',
      matchId: 'm1',
      summaryTitle: 'Test',
      completedAt: Date.now(),
      rankings: [
        { playerId: 'p1', rank: 1, won: true, awards: [{ id: 'fast', title: 'Hızlı', emoji: '⚡' }] },
        { playerId: 'p2', rank: 2, won: false, awards: [] },
        { playerId: 'p3', rank: 3, won: false, awards: [{ id: 'acc', title: 'Keskin', emoji: '🎯' }] },
        { playerId: 'p4', rank: 4, won: false, awards: [] },
      ],
    });
    expect(scored[0]).toMatchObject({ playerId: 'p1', points: 115, trophies: 1 });
    expect(scored[1]).toMatchObject({ playerId: 'p2', points: 70, trophies: 0 });
    expect(scored[2]).toMatchObject({ playerId: 'p3', points: 65, trophies: 0 });
    expect(scored[3]).toMatchObject({ playerId: 'p4', points: 20, trophies: 0 });
  });

  it('exposes expanded avatar catalog (14 bases, 10 hats, 9 details, 12 colors)', () => {
    expect(AVATAR_BASES).toHaveLength(14);
    expect(AVATAR_HATS).toHaveLength(10);
    expect(AVATAR_DETAILS).toHaveLength(9);
    expect(AVATAR_COLORS).toHaveLength(12);
    expect(new Set(AVATAR_BASES.map((b) => b.id)).size).toBe(14);
    expect(new Set(AVATAR_HATS.map((h) => h.id)).size).toBe(10);
    expect(new Set(AVATAR_DETAILS.map((d) => d.id)).size).toBe(9);
    expect(new Set(AVATAR_COLORS.map((c) => c.hex)).size).toBe(12);
  });

  it('sanitizes avatars and converts base to emoji', () => {
    const safe = sanitizeAvatar({ base: 'penguen', color: 'invalid' });
    expect(safe.base).toBe('penguen');
    expect(safe.color).toBe(DEFAULT_AVATAR.color);
    expect(avatarToEmoji(safe)).toBe('🐧');

    const newChar = sanitizeAvatar({
      base: 'robot',
      hat: 'kulaklik',
      detail: 'kalp_gozluk',
      color: '#06b6d4',
    });
    expect(newChar).toEqual({
      base: 'robot',
      hat: 'kulaklik',
      detail: 'kalp_gozluk',
      color: '#06b6d4',
    });
    expect(avatarToEmoji(newChar)).toBe('🤖');
    expect(avatarToEmoji(sanitizeAvatar({ base: 'tilki' }))).toBe('🦊');
    expect(avatarToEmoji(sanitizeAvatar({ base: 'kurabiye' }))).toBe('🍪');

    const validPhoto = 'data:image/jpeg;base64,/9j/4AAQSkZJRg==';
    expect(sanitizeAvatar({ base: 'kedi', photoDataUrl: validPhoto }).photoDataUrl).toBe(validPhoto);
    expect(sanitizeAvatar({ base: 'kedi', photoDataUrl: 'data:image/svg+xml;base64,PHN2Zz4=' }).photoDataUrl).toBeUndefined();
    expect(sanitizeAvatar({ base: 'kedi', photoDataUrl: 'javascript:alert(1)' }).photoDataUrl).toBeUndefined();
    const oversized = `data:image/jpeg;base64,${'A'.repeat(95_001)}`;
    expect(sanitizeAvatar({ base: 'kedi', photoDataUrl: oversized }).photoDataUrl).toBeUndefined();
  });
});
