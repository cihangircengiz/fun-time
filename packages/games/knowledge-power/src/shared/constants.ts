import type {
  BasePowerPlayId,
  KnowledgeSettings,
  MatchLength,
  PackThemeId,
  PowerPlayId,
  PyramidStepTrap,
  SelfiePropId,
} from './types.ts';

export interface PowerPlayMeta {
  id: PowerPlayId;
  name: string;
  emoji: string;
  color: string;
  glow: string;
  shortDesc: string;
  instruction: string;
  isDecades: boolean;
}

export const POWER_PLAY_META: Record<PowerPlayId, PowerPlayMeta> = {
  freeze: {
    id: 'freeze',
    name: 'Buz',
    emoji: '❄️',
    color: '#38bdf8',
    glow: 'rgba(56, 189, 248, 0.55)',
    shortDesc: 'Ekranı buzla kaplar!',
    instruction: 'Buzu kırmak için ekrana hızlıca 6 kez dokun!',
    isDecades: false,
  },
  gunk: {
    id: 'gunk',
    name: 'Balçık',
    emoji: '🟢',
    color: '#4ade80',
    glow: 'rgba(74, 222, 128, 0.55)',
    shortDesc: 'Yeşil yapışkan balçık atar!',
    instruction: 'Balçık lekelerini parmağınla silerek temizle!',
    isDecades: false,
  },
  nibblers: {
    id: 'nibblers',
    name: 'Kemirgen',
    emoji: '🐛',
    color: '#fb923c',
    glow: 'rgba(251, 146, 60, 0.55)',
    shortDesc: 'Harfleri kemiren böcekler!',
    instruction: 'Böceklere dokunarak ez ve harfleri geri getir!',
    isDecades: false,
  },
  zipper: {
    id: 'zipper',
    name: 'Fermuar',
    emoji: '🤐',
    color: '#a78bfa',
    glow: 'rgba(167, 139, 250, 0.55)',
    shortDesc: 'Şıkları fermuarla kapatır!',
    instruction: 'Altın fermuar tutamacını sağa çekip aç!',
    isDecades: true,
  },
  bombs: {
    id: 'bombs',
    name: 'Bomba',
    emoji: '💣',
    color: '#f87171',
    glow: 'rgba(248, 113, 113, 0.55)',
    shortDesc: 'Mayınlar şıkları korur!',
    instruction: 'Bombalara çarpmadan şıkkı seç veya imha et!',
    isDecades: false,
  },
  lockdown: {
    id: 'lockdown',
    name: 'Kilit',
    emoji: '🔒',
    color: '#94a3b8',
    glow: 'rgba(148, 163, 184, 0.55)',
    shortDesc: 'Zincirli kilit vurur!',
    instruction: 'Kilidi kırmak için anahtar deliğine 3 kez dokun!',
    isDecades: true,
  },
  disco_ink: {
    id: 'disco_ink',
    name: 'Disko',
    emoji: '🪩',
    color: '#f472b6',
    glow: 'rgba(244, 114, 182, 0.55)',
    shortDesc: 'Disko ışığı ve mürekkep!',
    instruction: 'Şıkları sallayan disko mürekkeplerini tek tek sil!',
    isDecades: true,
  },
  double_trouble: {
    id: 'double_trouble',
    name: 'Çifte Bela',
    emoji: '⚡',
    color: '#facc15',
    glow: 'rgba(250, 204, 21, 0.65)',
    shortDesc: '2 sabotajı üst üste atar!',
    instruction: 'Çifte bela! İki katmanı da sırayla temizle!',
    isDecades: false,
  },
};

export const CLASSIC_BASE_POWER_PLAYS: BasePowerPlayId[] = [
  'freeze',
  'gunk',
  'nibblers',
  'bombs',
];

export const FULL_BASE_POWER_PLAYS: BasePowerPlayId[] = [
  'freeze',
  'gunk',
  'nibblers',
  'zipper',
  'bombs',
  'lockdown',
  'disco_ink',
];

export const CLASSIC_POWER_PLAYS: PowerPlayId[] = [
  ...CLASSIC_BASE_POWER_PLAYS,
  'double_trouble',
];

export const ALL_POWER_PLAYS: PowerPlayId[] = [
  ...FULL_BASE_POWER_PLAYS,
  'double_trouble',
];

export interface SelfiePropMeta {
  id: SelfiePropId;
  label: string;
  emoji: string;
  yOffset: number;
  scale: number;
}

export const SELFIE_PROPS: SelfiePropMeta[] = [
  { id: 'none', label: 'Sade', emoji: '😊', yOffset: 0, scale: 1 },
  { id: 'crown', label: 'Altın Taç', emoji: '👑', yOffset: -0.34, scale: 0.44 },
  { id: 'wizard', label: 'Büyücü', emoji: '🎩', yOffset: -0.36, scale: 0.48 },
  { id: 'sunglasses', label: 'Süper Star', emoji: '🕶️', yOffset: -0.04, scale: 0.46 },
  { id: 'hotdog', label: 'Sosisli', emoji: '🌭', yOffset: -0.34, scale: 0.42 },
  { id: 'disco', label: 'Disko', emoji: '🪩', yOffset: -0.34, scale: 0.4 },
  { id: 'cowboy', label: 'Kovboy', emoji: '🤠', yOffset: -0.33, scale: 0.48 },
  { id: 'party', label: 'Parti', emoji: '🥳', yOffset: -0.32, scale: 0.44 },
  { id: 'ninja', label: 'Ninja', emoji: '🥷', yOffset: -0.08, scale: 0.44 },
  { id: 'alien', label: 'Uzaylı', emoji: '👽', yOffset: -0.34, scale: 0.44 },
];

export const WAGER_PCT_OPTIONS = [0, 25, 50, 100] as const;

export interface MatchPresetMeta {
  id: MatchLength;
  label: string;
  shortLabel: string;
  quizRounds: number;
  challengeAfterRounds: number[];
}

export const MATCH_PRESETS: Record<MatchLength, MatchPresetMeta> = {
  short: {
    id: 'short',
    label: 'Kısa (4 Soru + 1 Mini + Piramit)',
    shortLabel: 'Kısa',
    quizRounds: 4,
    challengeAfterRounds: [2],
  },
  classic: {
    id: 'classic',
    label: 'Klasik (6 Soru + 2 Mini + Piramit)',
    shortLabel: 'Klasik',
    quizRounds: 6,
    challengeAfterRounds: [3, 6],
  },
  marathon: {
    id: 'marathon',
    label: 'Maraton (9 Soru + 3 Mini + Piramit)',
    shortLabel: 'Maraton',
    quizRounds: 9,
    challengeAfterRounds: [3, 6, 9],
  },
};

export const PACK_THEME_OPTIONS: Array<{ id: PackThemeId; label: string; emoji: string }> = [
  { id: 'mixed', label: 'Karışık Genel Kültür', emoji: '🌍' },
  { id: 'turkey_pop', label: 'Türkiye & Pop Kültür', emoji: '🇹🇷' },
  { id: 'decades', label: "80'ler / 90'lar / 2000'ler", emoji: '📼' },
  { id: 'cinema_music_games', label: 'Sinema, Müzik & Oyun', emoji: '🎬' },
  { id: 'science_world', label: 'Bilim, Tarih & Dünya', emoji: '🚀' },
  { id: 'custom', label: 'Özel / AI Paket', emoji: '✨' },
];

export const DEFAULT_SETTINGS: KnowledgeSettings = {
  matchLength: 'classic',
  questionSec: 15,
  powerPlayMode: 'full8',
  comebackDoubleTrouble: true,
  packTheme: 'mixed',
  voiceEnabled: true,
};

export const PYRAMID_APEX_STEP = 10;
export const MAX_PYRAMID_TURNS = 10;

export const PYRAMID_STEP_TRAPS: PyramidStepTrap[] = [
  { step: 2, powerPlay: 'freeze' },
  { step: 4, powerPlay: 'gunk' },
  { step: 6, powerPlay: 'zipper' },
  { step: 7, powerPlay: 'nibblers' },
  { step: 8, powerPlay: 'lockdown' },
  { step: 9, powerPlay: 'bombs' },
];

export interface DoorCategoryMeta {
  id: string;
  label: string;
  emoji: string;
  accent: string;
}

export const DOOR_CATEGORIES: DoorCategoryMeta[] = [
  { id: 'sinema', label: 'Sinema', emoji: '🎬', accent: '#f43f5e' },
  { id: 'muzik', label: 'Müzik', emoji: '🎵', accent: '#a855f7' },
  { id: 'doksanlar', label: "90'lar Nostalji", emoji: '📼', accent: '#ec4899' },
  { id: 'turkiye', label: 'Türkiye', emoji: '🇹🇷', accent: '#ef4444' },
  { id: 'bilim', label: 'Bilim & Uzay', emoji: '🚀', accent: '#06b6d4' },
  { id: 'tarih', label: 'Tarih', emoji: '🏛️', accent: '#d97706' },
  { id: 'spor', label: 'Spor', emoji: '⚽', accent: '#22c55e' },
  { id: 'mutfak', label: 'Dünya Mutfağı', emoji: '🍕', accent: '#f97316' },
  { id: 'oyun_tekno', label: 'Oyun & Tekno', emoji: '🎮', accent: '#3b82f6' },
  { id: 'cografya', label: 'Coğrafya', emoji: '🗺️', accent: '#14b8a6' },
  { id: 'pop_kultur', label: 'Pop Kültür', emoji: '🌟', accent: '#eab308' },
  { id: 'mitoloji', label: 'Mitoloji', emoji: '⚡', accent: '#8b5cf6' },
];

export const PHASE_DURATIONS_MS = {
  door_vote: 12_000,
  power_play_pick: 9_000,
  power_play_reveal: 5_200,
  question_reveal: 8_200,
  challenge_intro: 4_500,
  challenge_play: 30_000,
  challenge_reveal: 6_500,
  pyramid_intro: 5_500,
  pyramid_power_play: 7_500,
  pyramid_power_play_reveal: 4_400,
  pyramid_question: 14_000,
  pyramid_climb: 6_800,
} as const;
