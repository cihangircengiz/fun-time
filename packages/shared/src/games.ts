export type GameId = 'hirsizvar' | 'hot-potato' | 'buzzer' | 'tabubu' | 'tombalak' | 'knowledge-power';

export interface GameCatalogEntry {
  id: GameId;
  title: string;
  subtitle: string;
  description: string;
  emoji: string;
  minPlayers: number;
  recommendedPlayers: string;
  namespace: string;
  accentFrom: string;
  accentTo: string;
  tags: string[];
  supportsBots?: boolean;
}

export const GAME_CATALOG: GameCatalogEntry[] = [
  {
    id: 'hirsizvar',
    title: 'Hırsız Var',
    subtitle: '3D Kış Köyü & Sosyal Çıkarım',
    description: 'Gece Katiller saldırır, Doktor korur, Eskort bloklar, gündüz köy tartışır ve asar! AI Köy Kahini, Köy Gazetesi ve 8 botlu simülasyon modu ile.',
    emoji: '🐺',
    minPlayers: 4,
    recommendedPlayers: '4–12 kişi (veya botla)',
    namespace: '/game/hirsizvar',
    accentFrom: '#1e3a8a',
    accentTo: '#7c3aed',
    tags: ['3D Köy', 'AI Gazete', 'Sesli Sunucu', 'Bot Modu'],
    supportsBots: true,
  },
  {
    id: 'hot-potato',
    title: 'Sıcak Patates',
    subtitle: '3D Bomba & Hızlı Kelime',
    description: 'Kategori gelir, kelimeyi söyle ve bomba elinde patlamadan pasla! Gizli fitil zamanlayıcısı, kaos modları ve telefon titreşim/flaş efektleriyle.',
    emoji: '💣',
    minPlayers: 2,
    recommendedPlayers: '3–12 kişi',
    namespace: '/game/hot-potato',
    accentFrom: '#c2410c',
    accentTo: '#dc2626',
    tags: ['3D Bomba', 'Kaos Modu', 'Flaş Efekti'],
  },
  {
    id: 'buzzer',
    title: 'Müzik & Film Buzzer',
    subtitle: 'Şarkı, Replik & Sahne Yarışı',
    description: 'iTunes/Deezer şarkı önizlemeleri, YouTube klipleri, Yeşilçam replikleri ve AI soru üretici! İlk basan puanı kapar, özel listeler JSON olarak kaydedilir.',
    emoji: '🎵',
    minPlayers: 2,
    recommendedPlayers: '2–16 kişi',
    namespace: '/game/buzzer',
    accentFrom: '#9333ea',
    accentTo: '#ec4899',
    tags: ['iTunes/YT', 'AI Liste', 'Hız Yarışı'],
  },
  {
    id: 'tabubu',
    title: 'Tabubu',
    subtitle: '3D Kış Tahtası & Takım Tabusu',
    description: 'İki takım 3D kış köyü tahtasında yarışır! Sabotaj kartları, kalkan, özel kareler, anti-hile rol ekranları ve özel kart paketi düzenleyici ile.',
    emoji: '🎴',
    minPlayers: 4,
    recommendedPlayers: '4–16 kişi (2 Takım)',
    namespace: '/game/tabubu',
    accentFrom: '#0f766e',
    accentTo: '#2563eb',
    tags: ['3D Tahta', 'Sabotaj', 'Özel Kartlar'],
  },
  {
    id: 'tombalak',
    title: 'Tombalak',
    subtitle: '3D Yılbaşı Tombalası & Kasa',
    description: 'Türkçe maniler, stüdyo sunucu sesleri, fiziksel kart kamera tarama (saf Node OCR), totem, kahin, AI roast ve opsiyonel kasa/ödeme takibi!',
    emoji: '🎱',
    minPlayers: 1,
    recommendedPlayers: '2–20 kişi (veya botla)',
    namespace: '/game/tombalak',
    accentFrom: '#9f1239',
    accentTo: '#d97706',
    tags: ['3D Küre', 'Kart Tarama', 'Stüdyo Ses', 'Kasa'],
    supportsBots: true,
  },
  {
    id: 'knowledge-power',
    title: 'Bilgi Güçtür',
    subtitle: '3D Piramit & Sabotajlı Bilgi Yarışı',
    description: 'Kapı oylaması, 8 dokunmatik Power Play sabotajı (Buz, Balçık, Kemirgen, Fermuar, Bomba, Kilit, Disko, Çifte Bela), 3 mini meydan okuma ve 3D Bilgi Piramidi finali!',
    emoji: '⚡',
    minPlayers: 1,
    recommendedPlayers: '2–8 kişi (veya botla)',
    namespace: '/game/knowledge-power',
    accentFrom: '#4f46e5',
    accentTo: '#f59e0b',
    tags: ['3D Piramit', '8 Sabotaj', 'Mini Oyunlar', 'AI Sorular'],
    supportsBots: true,
  },
];

export const GAME_BY_ID: Record<GameId, GameCatalogEntry> = GAME_CATALOG.reduce(
  (acc, item) => {
    acc[item.id] = item;
    return acc;
  },
  {} as Record<GameId, GameCatalogEntry>,
);

export function isGameId(value: unknown): value is GameId {
  return (
    value === 'hirsizvar' ||
    value === 'hot-potato' ||
    value === 'buzzer' ||
    value === 'tabubu' ||
    value === 'tombalak' ||
    value === 'knowledge-power'
  );
}

export interface GameAwardBadge {
  id: string;
  title: string;
  emoji: string;
}

export interface GameMatchRanking {
  playerId: string;
  rank: number;
  won: boolean;
  gameScore?: number;
  awards?: GameAwardBadge[];
}

export interface GameMatchResult {
  gameId: GameId;
  matchId: string;
  summaryTitle: string;
  completedAt: number;
  rankings: GameMatchRanking[];
}

export interface CalculatedPlayerPoints {
  playerId: string;
  points: number;
  trophies: number;
  rank: number;
  won: boolean;
  awards: GameAwardBadge[];
}

/**
 * Standart Fun-Time Parti Puanı Hesabı:
 * - 1. / kazanan takım: +100 puan (+1 kupa eğer won=true)
 * - 2. sıra: +70 puan
 * - 3. sıra: +50 puan
 * - Diğer katılımcılar: +20 puan
 * - Her özel ödül rozeti: +15 puan
 */
export function calculatePartyPoints(result: GameMatchResult): CalculatedPlayerPoints[] {
  return result.rankings.map((entry) => {
    let basePoints = 20;
    if (entry.won || entry.rank === 1) basePoints = 100;
    else if (entry.rank === 2) basePoints = 70;
    else if (entry.rank === 3) basePoints = 50;

    const awards = Array.isArray(entry.awards) ? entry.awards : [];
    const bonusPoints = awards.length * 15;
    return {
      playerId: entry.playerId,
      points: basePoints + bonusPoints,
      trophies: entry.won ? 1 : 0,
      rank: entry.rank,
      won: entry.won,
      awards,
    };
  });
}
