import type {
  PawnType,
  SabotageType,
  SignalType,
  SpecialTilePlacement,
  SpecialTileType,
} from './types.ts';

export interface BoardPathPoint {
  index: number;
  x: number;
  y: number;
  z: number;
  tangentX: number;
  tangentZ: number;
}

export interface SpecialTileMeta {
  type: SpecialTileType;
  emoji: string;
  title: string;
  shortLabel: string;
  description: string;
  color: string;
  glowColor: string;
  pointsPerCorrect: number;
  extraSeconds: number;
}

export const SPECIAL_TILE_META: Record<SpecialTileType, SpecialTileMeta> = {
  double_points: {
    type: 'double_points',
    emoji: '🎁',
    title: 'Altın Hediye',
    shortLabel: '2x PUAN',
    description: 'Sonraki turda her doğru cevap +2 adım kazandırır!',
    color: '#f59e0b',
    glowColor: '#fde68a',
    pointsPerCorrect: 2,
    extraSeconds: 0,
  },
  extra_time: {
    type: 'extra_time',
    emoji: '⏰',
    title: 'Gece Yarısı',
    shortLabel: '+20 SN',
    description: 'Sonraki turda ekstra +20 saniye süre verilir!',
    color: '#38bdf8',
    glowColor: '#bae6fd',
    pointsPerCorrect: 1,
    extraSeconds: 20,
  },
  pantomime: {
    type: 'pantomime',
    emoji: '🎭',
    title: 'Sessiz Anlatım',
    shortLabel: 'PANDOMİM +2',
    description: 'Konuşmadan ve ses çıkarmadan anlat! Her doğru +2 adım, konuşmak Tabu.',
    color: '#c084fc',
    glowColor: '#e9d5ff',
    pointsPerCorrect: 2,
    extraSeconds: 0,
  },
  one_word: {
    type: 'one_word',
    emoji: '☝️',
    title: 'Tek Kelime',
    shortLabel: 'TEK KELİME +2',
    description: 'Her ipucunda yalnızca tek kelime söyle! Her doğru +2 adım.',
    color: '#34d399',
    glowColor: '#a7f3d0',
    pointsPerCorrect: 2,
    extraSeconds: 0,
  },
  headband: {
    type: 'headband',
    emoji: '🎩',
    title: 'Alın Bandı',
    shortLabel: 'ALIN BANDI +2',
    description:
      'Telefonu alnına koy! Arkadaşların yasaksız serbestçe anlatsın, karşı hakem Bildi/Pas versin, izleyiciler 📸 fotoğraf çeksin!',
    color: '#f43f5e',
    glowColor: '#fda4af',
    pointsPerCorrect: 2,
    extraSeconds: 0,
  },
};

export interface PawnMeta {
  type: PawnType;
  emoji: string;
  label: string;
}

export const PAWN_META: Record<PawnType, PawnMeta> = {
  snowman: { type: 'snowman', emoji: '☃️', label: 'Kardan Adam' },
  reindeer: { type: 'reindeer', emoji: '🦌', label: 'Ren Geyiği' },
  sleigh: { type: 'sleigh', emoji: '🛷', label: 'Noel Kızağı' },
  gingerbread: { type: 'gingerbread', emoji: '🍪', label: 'Kurabiye Adam' },
};

export interface SabotageMeta {
  type: SabotageType;
  emoji: string;
  title: string;
  shortLabel: string;
  durationMs: number;
  color: string;
  description: string;
}

export const SABOTAGE_META: Record<SabotageType, SabotageMeta> = {
  freeze: {
    type: 'freeze',
    emoji: '🧊',
    title: 'Ekranı Buzla',
    shortLabel: 'BUZLA',
    durationMs: 8000,
    color: '#38bdf8',
    description: 'Anlatıcının kartını 8 sn buz kaplar; parmağıyla kazır!',
  },
  flip: {
    type: 'flip',
    emoji: '🙃',
    title: 'Kartı Ters Çevir',
    shortLabel: 'TERS ÇEVİR',
    durationMs: 10000,
    color: '#c084fc',
    description: 'Anlatıcının kartını 10 sn baş aşağı çevirir!',
  },
  storm: {
    type: 'storm',
    emoji: '🌪️',
    title: 'Kar Fırtınası',
    shortLabel: 'FIRTINA',
    durationMs: 8000,
    color: '#f59e0b',
    description: 'Anlatıcının kartını 8 sn sallayıp kar fırtınası estirir!',
  },
  blackout: {
    type: 'blackout',
    emoji: '🔦',
    title: 'Karartma (El Feneri)',
    shortLabel: 'KARARTMA',
    durationMs: 8000,
    color: '#6366f1',
    description: 'Kart kararır; anlatıcı parmağıyla fener tutarak okur!',
  },
};

export const REACTION_EMOJIS = ['🔥', '👏', '😂', '😱', '🎄'] as const;

export const SIGNAL_META: Record<SignalType, { type: SignalType; emoji: string; label: string }> = {
  taboo_alert: { type: 'taboo_alert', emoji: '🚨', label: 'TABU!' },
  hurry: { type: 'hurry', emoji: '⏰', label: 'Hızlı!' },
  hilarious: { type: 'hilarious', emoji: '😂', label: 'Efsane!' },
  bravo: { type: 'bravo', emoji: '👏', label: 'Bravo!' },
};

export const SPECIAL_TILE_CYCLE: SpecialTileType[] = [
  'headband',
  'double_points',
  'pantomime',
  'extra_time',
  'one_word',
];

export const HEADBAND_SPECIAL_TILE_CYCLE: SpecialTileType[] = [
  'double_points',
  'extra_time',
];

/**
 * Places ~20% special tiles evenly along the board path (never tile 0 or within 2 tiles of goal).
 */
export function computeSpecialTiles(targetScore: number, headbandOnly = false): SpecialTilePlacement[] {
  const maxIdx = targetScore - 3;
  if (maxIdx < 4) return [];

  const desiredCount = Math.max(4, Math.min(14, Math.round(targetScore * 0.2)));
  const minIdx = 4;
  const span = maxIdx - minIdx;
  const cycle = headbandOnly ? HEADBAND_SPECIAL_TILE_CYCLE : SPECIAL_TILE_CYCLE;
  const placements: SpecialTilePlacement[] = [];

  for (let i = 0; i < desiredCount; i++) {
    const t = desiredCount === 1 ? 0.5 : i / (desiredCount - 1);
    const idx = Math.round(minIdx + t * span);
    if (placements.some((p) => p.index === idx)) continue;
    placements.push({
      index: idx,
      type: cycle[i % cycle.length],
    });
  }

  return placements;
}

/**
 * Generates an amphitheater S-curve path climbing gently from front-left (0)
 * up toward the elevated Grand New Year Tree plaza in the back-center (targetScore).
 */
export function computeBoardPathPoints(targetScore: number): BoardPathPoint[] {
  const count = Math.max(2, targetScore + 1);
  const raw: Array<{ x: number; y: number; z: number }> = [];

  // Gentle 2.5-wave horizontal S-curve climbing from foreground (z=+13.5) to tree plaza (z=-10.2)
  const zStart = 12.8;
  const zEnd = -9.6;

  // Build dense curve first and resample by arc length for even tile spacing
  const samples = 400;
  const dense: Array<{ x: number; y: number; z: number; s: number }> = [];
  let acc = 0;

  for (let i = 0; i <= samples; i++) {
    const u = i / samples;
    // Slight front-to-back taper toward the plaza
    const amp = 13.8 * (1 - 0.52 * Math.pow(u, 1.35)) + 0.6;
    // Start slightly left (-8), sweep right, left, right, end centered at x=0
    const wave = Math.sin(u * Math.PI * 3.0 - Math.PI * 0.35);
    const endBlend = Math.pow(u, 3.2);
    const x = wave * amp * (1 - endBlend);
    const z = zStart + (zEnd - zStart) * u;
    const y = 0.25 + Math.pow(u, 1.15) * 2.15;

    if (i > 0) {
      const prev = dense[i - 1];
      acc += Math.hypot(x - prev.x, y - prev.y, z - prev.z);
    }
    dense.push({ x, y, z, s: acc });
  }

  const totalLen = dense[dense.length - 1].s;
  let cursor = 0;

  for (let idx = 0; idx < count; idx++) {
    const targetS = (idx / (count - 1)) * totalLen;
    while (cursor < dense.length - 2 && dense[cursor + 1].s < targetS) {
      cursor++;
    }
    const a = dense[cursor];
    const b = dense[cursor + 1];
    const segLen = Math.max(1e-6, b.s - a.s);
    const f = Math.max(0, Math.min(1, (targetS - a.s) / segLen));
    raw.push({
      x: a.x + (b.x - a.x) * f,
      y: a.y + (b.y - a.y) * f,
      z: a.z + (b.z - a.z) * f,
    });
  }

  return raw.map((pt, index) => {
    const prev = raw[Math.max(0, index - 1)];
    const next = raw[Math.min(raw.length - 1, index + 1)];
    const dx = next.x - prev.x;
    const dz = next.z - prev.z;
    const len = Math.max(1e-5, Math.hypot(dx, dz));
    return {
      index,
      x: pt.x,
      y: pt.y,
      z: pt.z,
      tangentX: dx / len,
      tangentZ: dz / len,
    };
  });
}
