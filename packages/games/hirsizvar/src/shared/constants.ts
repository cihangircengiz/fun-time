import type {
  AvatarConfig,
  GamePhase,
  RoleId,
  SurpriseEventId,
  TeamId,
} from './types';

export {
  AVATAR_BASES,
  AVATAR_COLORS,
  AVATAR_HATS,
  AVATAR_DETAILS,
  DEFAULT_AVATAR,
  randomAvatar,
} from '@fun-time/shared';

export interface RoleDefinition {
  id: RoleId;
  name: string;
  emoji: string;
  team: TeamId;
  teamLabel: string;
  color: string;
  badgeClass: string;
  shortDesc: string;
  detailedRule: string;
  hasNightAction: boolean;
  nightPrompt?: string;
}

export const ROLES: Record<RoleId, RoleDefinition> = {
  katil: {
    id: 'katil',
    name: 'Katil',
    emoji: '🗡️',
    team: 'katiller',
    teamLabel: 'Katiller',
    color: '#ef4444',
    badgeClass: 'bg-red-500/20 text-red-200 border-red-400/40',
    shortDesc: 'Her gece birini öldürür.',
    detailedRule:
      'Her gece yaşayan bir oyuncuyu (diğer Katiller hariç) hedef seçer. Birden fazla Katil varsa ortak hedef belirleyebilirler. Eskort tarafından engellenirse öldürme gerçekleşmez.',
    hasNightAction: true,
    nightPrompt: 'Bu gece kimi ortadan kaldırmak istiyorsun?',
  },
  koylu: {
    id: 'koylu',
    name: 'Köylü',
    emoji: '🧑‍🌾',
    team: 'koyluler',
    teamLabel: 'Köylüler',
    color: '#38bdf8',
    badgeClass: 'bg-sky-500/20 text-sky-200 border-sky-400/40',
    shortDesc: 'Gündüz tartışır ve oy kullanır.',
    detailedRule:
      'Gece özel bir aksiyonu yoktur. Gün doğunca tartışmalara katılır ve Katilleri bulmak için oylamada oy kullanır.',
    hasNightAction: false,
    nightPrompt: 'Sence bu gece Katil kim?',
  },
  baskan: {
    id: 'baskan',
    name: 'Başkan',
    emoji: '👑',
    team: 'koyluler',
    teamLabel: 'Köylüler',
    color: '#f59e0b',
    badgeClass: 'bg-amber-500/20 text-amber-200 border-amber-400/40',
    shortDesc: 'Rolünü açıklarsa oyu 2 sayılır.',
    detailedRule:
      'Gündüz tartışma veya oylama sırasında rolünü herkese ilan edebilir. İlan ettiği andan itibaren ölene kadar oyu 2 oy sayılır.',
    hasNightAction: false,
    nightPrompt: 'Sence bu gece Katil kim?',
  },
  doktor: {
    id: 'doktor',
    name: 'Doktor',
    emoji: '🩺',
    team: 'koyluler',
    teamLabel: 'Köylüler',
    color: '#10b981',
    badgeClass: 'bg-emerald-500/20 text-emerald-200 border-emerald-400/40',
    shortDesc: 'Her gece birini korur.',
    detailedRule:
      'Her gece bir kişiyi korur; Katil o kişiye gelirse ölmez. Üst üste aynı kişiyi koruyamaz ve kendini oyun boyunca en fazla 1 kez koruyabilir.',
    hasNightAction: true,
    nightPrompt: 'Bu gece kimi korumak istiyorsun?',
  },
  eskort: {
    id: 'eskort',
    name: 'Eskort',
    emoji: '💋',
    team: 'koyluler',
    teamLabel: 'Köylüler',
    color: '#ec4899',
    badgeClass: 'bg-pink-500/20 text-pink-200 border-pink-400/40',
    shortDesc: 'Her gece birinin rolünü bloklar.',
    detailedRule:
      'Her gece seçtiği bir oyuncunun aksiyonunu engeller. Engellenen oyuncuya sabah "Bu gece Eskort tarafından engellendin" bildirimi gider.',
    hasNightAction: true,
    nightPrompt: 'Bu gece kimi engelleyip oyalayacaksın?',
  },
  soytari: {
    id: 'soytari',
    name: 'Soytarı',
    emoji: '🃏',
    team: 'soytari',
    teamLabel: 'Tek Başına',
    color: '#a855f7',
    badgeClass: 'bg-purple-500/20 text-purple-200 border-purple-400/40',
    shortDesc: 'Asılırsa tek başına kazanır!',
    detailedRule:
      'Amacı gündüz oylamasında şüphe çekip asılmaktır. Gündüz asılırsa oyun anında biter ve tek başına kazanır. Gece öldürülürse kazanamaz.',
    hasNightAction: false,
    nightPrompt: 'Sence yarın seni kim asmaya çalışacak?',
  },
};

export const ROLE_ORDER: RoleId[] = ['katil', 'doktor', 'eskort', 'baskan', 'soytari', 'koylu'];

export const PHASE_LABELS: Record<GamePhase, string> = {
  lobby: 'Lobi',
  role_reveal: 'Rol Dağıtımı',
  night: 'Gece Fazı',
  morning_report: 'Sabah Raporu',
  day_discussion: 'Gündüz Tartışması',
  day_voting: 'Oylama Zamanı',
  day_defense: 'Sanık Kürsüsü',
  vote_result: 'Oylama Sonucu',
  game_over: 'Oyun Bitti',
};

export const PHASE_DURATIONS_MS: Record<Exclude<GamePhase, 'lobby' | 'game_over'>, number> = {
  role_reveal: 15000,
  night: 45000,
  morning_report: 8000,
  day_discussion: 90000,
  day_voting: 45000,
  day_defense: 15000,
  vote_result: 8000,
};

export interface BotPreset {
  name: string;
  avatar: AvatarConfig;
}

export const BOT_PRESETS: BotPreset[] = [
  { name: 'Ayşe', avatar: { base: 'tilki', color: '#f97316', hat: 'bere', detail: 'atki' } },
  { name: 'Mehmet', avatar: { base: 'geyik', color: '#dc2626', hat: 'noel', detail: 'biyik' } },
  { name: 'Zeynep', avatar: { base: 'tavsan', color: '#ec4899', hat: 'tac_2026', detail: 'kalp_gozluk' } },
  { name: 'Can', avatar: { base: 'panda', color: '#16a34a', hat: 'silindir', detail: 'monokl' } },
  { name: 'Elif', avatar: { base: 'baykus', color: '#9333ea', hat: 'buyucu', detail: 'yildiz_gozluk' } },
  { name: 'Emre', avatar: { base: 'robot', color: '#06b6d4', hat: 'kulaklik', detail: 'gunes_gozluk' } },
  { name: 'Selin', avatar: { base: 'kurabiye', color: '#e11d48', hat: 'parti', detail: 'papyon' } },
  { name: 'Burak', avatar: { base: 'uzayli', color: '#84cc16', hat: 'korsan', detail: 'maske' } },
  { name: 'Deniz', avatar: { base: 'kopek', color: '#0d9488', hat: 'noel', detail: 'papyon' } },
  { name: 'Kerem', avatar: { base: 'ayi', color: '#6366f1', hat: 'bere', detail: 'atki' } },
  { name: 'Defne', avatar: { base: 'kedi', color: '#ec4899', hat: 'boynuz', detail: 'kalp_gozluk' } },
  { name: 'Mert', avatar: { base: 'kardan_adam', color: '#2563eb', hat: 'silindir', detail: 'biyik' } },
];

export function normalizePlayerName(name: string): string {
  return name.trim().replace(/\s+/g, ' ').toLocaleLowerCase('tr-TR');
}

export interface SurpriseEventDefinition {
  id: SurpriseEventId;
  emoji: string;
  name: string;
  shortDesc: string;
  announcement: string;
}

export const SURPRISE_EVENTS: Record<SurpriseEventId, SurpriseEventDefinition> = {
  kar_firtinasi: {
    id: 'kar_firtinasi',
    emoji: '❄️',
    name: 'Kar Fırtınası',
    shortDesc: 'Oylamada canlı oy sayıları gizlenir, sonuç bir anda açıklanır!',
    announcement: 'Dikkat! Kar fırtınası bastırdı. Bu tur oylamada canlı oy sayıları gizli kalacak!',
  },
  sisli_yilbasi: {
    id: 'sisli_yilbasi',
    emoji: '🌫️',
    name: 'Sisli Yılbaşı',
    shortDesc: 'Bu gece ölen oyuncunun rolü sabah açıklanmaz!',
    announcement: 'Köyü yoğun bir yılbaşı sisi kapladı. Bu gece ölen kişinin rolü sabah gizli kalacak!',
  },
  sessizlik_laneti: {
    id: 'sessizlik_laneti',
    emoji: '🤐',
    name: 'Sessizlik Laneti',
    shortDesc: 'Seçilen oyuncu bu tur konuşamaz, sadece el-kol hareketi yapabilir!',
    announcement: 'Sessizlik laneti aktif!',
  },
};

export const ELIMINATION_DARES: string[] = [
  'Kadehini kaldırıp herkesin duyacağı şekilde yeni yıl dileği tut!',
  'Katilin kim olduğunu düşündüğün tek bir ismi gözlerinin içine bakarak söyle!',
  'Bir sonraki tur bitene kadar hiç gülmeden ciddi bir dedektif gibi otur!',
  'Masadaki sağındaki kişiye yılbaşına özel komik bir iltifat et!',
  'İçeceğinden büyük bir yudum al ve "Masumdum ama kader utansın" de!',
  '3 saniye boyunca sessizce yılbaşı ağacı pozu ver!',
  'Bir sonraki oylamaya kadar sadece fısıldayarak konuşabilirsin!',
  'Telefonunun fenerini açmadan, ellerinle en sevdiğin hayvanı taklit et!',
  'Odadaki herkese "Mutlu yıllar, intikamım acı olacak!" diyerek selam çak!',
  'Sağındaki ve solundaki oyuncuyla kadeh veya yumruk tokuştur!',
];

export const MAX_LAST_WILL_LENGTH = 120;
export const MAX_WHISPER_LENGTH = 90;
export const MAX_WHISPERS_PER_ROUND = 2;
export const GHOST_BOO_COOLDOWN_MS = 15_000;

export const BOT_LAST_WILLS: string[] = [
  'Beni vururlarsa bilin ki suçlu hep en sessiz durandır!',
  'Yılbaşı hindisinden payımı yemeden gitmem demiştim...',
  'Gözüm arkada kalmadı ama şu çok konuşandan şüpheleniyorum!',
  'Doktor beni unuttuysa hesabım mahşere kaldı!',
  'Ben masumdum! Kahvemi soğutmayın, oyunu kazanın!',
  'Mutlu yıllar millet, mezarlıkta da kar yağıyor mu?',
  'Bu gece rüyamda çok şüpheli bir geyik gördüm.',
  'Şampiyon köylüler olacak, buna kalıbımı basarım!',
];

export const BOT_WHISPERS: string[] = [
  'Bence aramızda biri fazla rahat gülümsüyor...',
  'Geçen tur pas geçenler biraz şüpheli değil mi?',
  'Göz göze geldiğimizde hemen telefonuna baktı!',
  'Bu yılbaşı hediyemi çalanı bulacağım!',
  'Çok sessiz kalanlardan korkulur.',
  'Birileri kesin blöf yapıyor, hissediyorum!',
];

export type VoicePresetId =
  | 'ahmet_dramatik'
  | 'emel_sicak'
  | 'ahmet_enerjik'
  | 'emel_gizemli';

export interface VoicePreset {
  id: VoicePresetId;
  label: string;
  voice: 'tr-TR-AhmetNeural' | 'tr-TR-EmelNeural';
  rate: string;
  pitch: string;
  emoji: string;
  badge: string;
}

export const VOICE_PRESETS: Record<VoicePresetId, VoicePreset> = {
  ahmet_dramatik: {
    id: 'ahmet_dramatik',
    label: 'Ahmet — Dramatik Moderatör',
    voice: 'tr-TR-AhmetNeural',
    rate: '-5%',
    pitch: '-2Hz',
    emoji: '🎭',
    badge: 'Önerilen',
  },
  emel_sicak: {
    id: 'emel_sicak',
    label: 'Emel — Doğal Anlatıcı',
    voice: 'tr-TR-EmelNeural',
    rate: '-4%',
    pitch: '+0Hz',
    emoji: '✨',
    badge: 'Doğal',
  },
  ahmet_enerjik: {
    id: 'ahmet_enerjik',
    label: 'Ahmet — Canlı Parti Spikeri',
    voice: 'tr-TR-AhmetNeural',
    rate: '+5%',
    pitch: '+1Hz',
    emoji: '🎉',
    badge: 'Enerjik',
  },
  emel_gizemli: {
    id: 'emel_gizemli',
    label: 'Emel — Gizemli Masalcı',
    voice: 'tr-TR-EmelNeural',
    rate: '-10%',
    pitch: '-2Hz',
    emoji: '🌙',
    badge: 'Gizemli',
  },
};

export const VOICE_PRESET_LIST: VoicePreset[] = Object.values(VOICE_PRESETS);
export const DEFAULT_VOICE_PRESET_ID: VoicePresetId = 'ahmet_dramatik';
