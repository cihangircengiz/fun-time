import type { AvatarConfig } from './avatar.ts';
import type { GameId } from './games.ts';

export interface HubPlayer {
  playerId: string;
  name: string;
  avatar: AvatarConfig;
  connected: boolean;
  joinedAt: number;
  isRemoteHost: boolean;
}

export interface NightBadgeEntry {
  id: string;
  title: string;
  emoji: string;
  gameId: GameId;
  earnedAt: number;
}

export interface NightScoreEntry {
  playerId: string;
  name: string;
  avatar: AvatarConfig;
  totalPoints: number;
  trophies: number;
  badges: NightBadgeEntry[];
  gamesPlayed: number;
  breakdown: Record<GameId, number>;
}

export interface MatchHistoryEntry {
  matchId: string;
  gameId: GameId;
  summaryTitle: string;
  completedAt: number;
  winnerNames: string[];
}

export interface RadioStation {
  id: string;
  name: string;
  category: string;
  url: string;
  country?: string;
}

export const RADIO_PRESETS: RadioStation[] = [
  {
    id: 'power-fm',
    name: 'Power FM',
    category: 'Türkçe & Pop',
    url: 'https://live.powerapp.com.tr/powerfmadver/mpeg/icecast.audio',
  },
  {
    id: 'super-fm',
    name: 'Süper FM',
    category: 'Türkçe & Pop',
    url: 'https://playerservices.streamtheworld.com/api/livestream-redirect/SUPER_FM_SC',
  },
  {
    id: 'trt-fm',
    name: 'TRT FM',
    category: 'Türkçe & Pop',
    url: 'https://trt.radyotvonline.net/trtfm',
  },
  {
    id: 'alem-fm',
    name: 'Alem FM',
    category: 'Türkçe & Pop',
    url: 'https://turkmedya.radyotvonline.net/alemfmaac',
  },
  {
    id: '90lar-tr',
    name: "90'lar Türkçe Pop",
    category: 'Türkçe & Pop',
    url: 'http://37.247.98.8/stream/166/',
  },
  {
    id: 'virgin-tr',
    name: 'Virgin Radio Türkiye',
    category: 'Türkçe & Pop',
    url: 'http://28003.live.streamtheworld.com/VIRGIN_RADIO_SC',
  },
  {
    id: 'christmas-lounge',
    name: 'Christmas Lounge',
    category: 'Yılbaşı & Lounge',
    url: 'https://stupidpotato.com/christmas-lounge/live',
  },
  {
    id: 'christmas-vinyl',
    name: 'Christmas Vinyl HD',
    category: 'Yılbaşı & Lounge',
    url: 'https://icecast.walmradio.com:8443/christmas',
  },
  {
    id: 'smooth-jazz',
    name: 'Smooth Jazz Lounge',
    category: 'Yılbaşı & Lounge',
    url: 'https://radio4.vip-radios.fm:18060/stream-128kmp3-SmoothJazzLounge',
  },
  {
    id: 'chillhouse',
    name: 'Chillhouse Live',
    category: 'Yılbaşı & Lounge',
    url: 'https://stream.chillhouse-live.com/live',
  },
  {
    id: 'offline-ambient',
    name: 'Çevrimdışı Yılbaşı Piyano',
    category: 'Çevrimdışı',
    url: 'builtin://ambient',
  },
];

export interface HubRadioState {
  station: RadioStation;
  volume: number;
  playing: boolean;
}

export interface HubRadioCommand {
  action: 'play' | 'pause' | 'toggle' | 'set_station' | 'set_volume';
  station?: RadioStation;
  volume?: number;
}

export type PhotoStyleId = 'classic' | 'magazine' | 'wanted' | 'meme' | 'movie' | 'roast';

export type PhotoFilterId = 'none' | 'fisheye' | 'vhs' | 'comic' | 'thermal' | 'noir';

export type AiTransformStyleId = 'caricature' | 'pixar' | 'superhero' | 'renaissance' | 'disco80s';

export interface GeminiImageStatus {
  configured: boolean;
  available: boolean;
  provider: 'cloudflare' | 'gemini' | 'none';
  model: string;
  rpmUsed: number;
  rpmLimit: number;
  rpmRemaining: number;
  dailyUsed: number;
  dailyLimit: number; // 0 = no local daily cap (rely on Google quota)
  dailyRemaining: number | null; // null when dailyLimit === 0
  dailyExhausted: boolean;
  coolingDown: boolean;
  cooldownRemainingSec: number;
  reason?: string;
}

export interface PhotoComedyResult {
  style: PhotoStyleId;
  topText: string;
  bottomText: string;
  badgeText: string;
  voiceLine: string;
  usedAi: boolean;
}

export interface PartyPhoto {
  id: string;
  roomCode: string;
  filename: string;
  url: string;
  uploaderName: string;
  uploaderId: string;
  caption: string;
  style?: PhotoStyleId;
  aiHeadline?: string;
  aiVoiceLine?: string;
  createdAt: number;
}

export interface HubReactionOption {
  id: string;
  emoji: string;
  label: string;
}

export const HUB_REACTION_EMOJIS: HubReactionOption[] = [
  { id: 'fire', emoji: '🔥', label: 'Efsane!' },
  { id: 'laugh', emoji: '😂', label: 'Kahkaha' },
  { id: 'clap', emoji: '👏', label: 'Alkış' },
  { id: 'party', emoji: '🎉', label: 'Kutlama' },
  { id: 'snow', emoji: '❄️', label: 'Kar Topu' },
  { id: 'shock', emoji: '😱', label: 'Şok' },
  { id: 'love', emoji: '❤️', label: 'Kalp' },
  { id: 'cheers', emoji: '🥂', label: 'Şerefe!' },
];

export interface HubReactionEvent {
  id: string;
  emoji: string;
  label: string;
  playerId: string;
  playerName: string;
  avatar: AvatarConfig;
  createdAt: number;
}

export type HubRoomStatus = 'lobby' | 'in_game';

export interface HubRoomSnapshot {
  roomCode: string;
  /** Yalnızca TV ekranına ve doğrulanmış Host Kumanda telefonlarına gönderilir */
  hostPin?: string;
  status: HubRoomStatus;
  activeGame: GameId | null;
  newYearMode: boolean;
  ceremonyOpen: boolean;
  players: HubPlayer[];
  radio: HubRadioState;
  nightLeaderboard: NightScoreEntry[];
  gameHistory: MatchHistoryEntry[];
  photoCount: number;
  recentPhotos: PartyPhoto[];
  aiConfigured: boolean;
  serverNow: number;
  lastMatchNotice: {
    matchId: string;
    gameId: GameId;
    summaryTitle: string;
    winnerNames: string[];
    timestamp: number;
  } | null;
}

export interface NetworkInterfaceInfo {
  name: string;
  address: string;
}

export interface HubNetworkInfo {
  baseUrl: string;
  playUrl: string;
  qrDataUrl: string;
  isPublic: boolean;
  selectedIp: string;
  interfaces: NetworkInterfaceInfo[];
  port: number;
}

export interface HubAck<T = Record<string, unknown>> {
  ok: boolean;
  error?: string;
  data?: T;
}

export const HUB_C2S = {
  CREATE_ROOM: 'hub:create_room',
  ATTACH_TV: 'hub:attach_tv',
  JOIN_ROOM: 'hub:join_room',
  UPDATE_PROFILE: 'hub:update_profile',
  LEAVE_ROOM: 'hub:leave_room',
  AUTH_HOST_PIN: 'hub:auth_host_pin',
  GRANT_REMOTE: 'hub:grant_remote',
  REVOKE_REMOTE: 'hub:revoke_remote',
  KICK_PLAYER: 'hub:kick_player',
  LAUNCH_GAME: 'hub:launch_game',
  RETURN_TO_LOBBY: 'hub:return_to_lobby',
  TOGGLE_NEW_YEAR: 'hub:toggle_new_year',
  TRIGGER_MIDNIGHT_TEST: 'hub:trigger_midnight_test',
  RADIO_COMMAND: 'hub:radio_command',
  SEND_REACTION: 'hub:send_reaction',
  OPEN_CEREMONY: 'hub:open_ceremony',
  CLOSE_CEREMONY: 'hub:close_ceremony',
  RESET_SCORES: 'hub:reset_scores',
  REQUEST_SYNC: 'hub:request_sync',
} as const;

export const HUB_S2C = {
  STATE: 'hub:state',
  REACTION: 'hub:reaction',
  RADIO_SYNC: 'hub:radio_sync',
  MIDNIGHT_CELEBRATION: 'hub:midnight_celebration',
  PHOTO_ADDED: 'hub:photo_added',
  PHOTO_DELETED: 'hub:photo_deleted',
  KICKED: 'hub:kicked',
  TOAST: 'hub:toast',
  NETWORK_UPDATED: 'hub:network_updated',
} as const;
