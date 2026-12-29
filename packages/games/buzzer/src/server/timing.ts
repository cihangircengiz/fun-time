import type { ChaosEventType, Tempo } from '../shared/types';

export interface DurationRangeMs {
  minMs: number;
  maxMs: number;
}

/**
 * Hayatta kalan oyuncu sayısı, tempo ve kaos olayına göre
 * alt-doğrusal ölçekli tur süresi aralığını (ms) hesaplar.
 * - Kalabalık masalarda (8+ kişi) patatesin herkese en az ~1 tur dönmesine imkan tanır.
 * - Oyuncular elendikçe final turları otomatik hızlanır.
 */
export function computeRoundDurationRange(
  tempo: Tempo,
  aliveCount: number,
  chaos: ChaosEventType,
): DurationRangeMs {
  const n = Math.max(2, Math.min(16, Math.round(aliveCount)));
  const scale = Math.min(4.6, Math.pow(n, 0.55));

  let minSec: number;
  let maxSec: number;

  if (tempo === 'yavas') {
    minSec = Math.min(42, 7.0 + 8.5 * scale);
    maxSec = Math.min(72, 14.0 + 15.0 * scale);
  } else if (tempo === 'orta') {
    minSec = Math.min(32, 4.5 + 6.2 * scale);
    maxSec = Math.min(58, 9.0 + 11.2 * scale);
  } else {
    minSec = Math.max(8, Math.min(22, 3.5 + 4.4 * scale));
    maxSec = Math.min(42, 7.0 + 8.2 * scale);
  }

  if (chaos === 'turbo_cook') {
    const fairnessFloor = Math.min(14, Math.max(7.5, n * 1.1));
    minSec = Math.max(fairnessFloor, minSec * 0.72);
    maxSec = Math.max(minSec + 4, maxSec * 0.72);
  } else if (chaos === 'double_answer') {
    minSec = Math.min(48, minSec * 1.22);
    maxSec = Math.min(75, maxSec * 1.22);
  }

  const minMs = Math.round(minSec * 1000);
  const maxMs = Math.max(minMs + 3000, Math.round(maxSec * 1000));

  return { minMs, maxMs };
}

/**
 * %80 merkez ağırlıklı (üçgensel) "tatlı nokta" dağılımı +
 * %20 tam aralık üniform sürpriz dağılımı ile tahmin edilemeyen tur süresi üretir.
 */
export function rollOptimizedDurationMs(
  tempo: Tempo,
  aliveCount: number,
  chaos: ChaosEventType,
  rng: () => number = Math.random,
): number {
  const { minMs, maxMs } = computeRoundDurationRange(tempo, aliveCount, chaos);
  const useSurprise = rng() < 0.2;
  const u = useSurprise ? rng() : (rng() + rng()) / 2;
  const clampedU = Math.max(0, Math.min(1, u));
  return Math.round(minMs + clampedU * (maxMs - minMs));
}

/**
 * Uzun kalabalık turlarda erken kızarmayı önlemek ve son %25'te ani panik
 * tırmanışı yaratmak için hafif üstel gerilim eğrisi (0..1) hesaplar.
 */
export function computeHeatLevel(
  elapsedMs: number,
  roundDurationMs: number,
  panicThreshold: number,
): number {
  const denom = Math.max(1000, roundDurationMs * panicThreshold);
  const linear = Math.max(0, Math.min(1, elapsedMs / denom));
  const curved = Math.pow(linear, 1.18);
  return Number(Math.max(0, Math.min(1, curved)).toFixed(3));
}
