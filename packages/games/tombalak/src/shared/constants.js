export const CARD_COLORS = {
  red: {
    id: 'red',
    label: 'Kırmızı',
    cardBg: '#9f1d2c',
    cardBgDeep: '#6c101b',
    cellBg: '#fff8ec',
    emptyBg: 'rgba(65, 9, 16, 0.55)',
    border: '#f0b865',
    accent: '#ff6b7a',
    stampBg: 'radial-gradient(circle at 35% 30%, #ffe68a, #d97706 72%, #92400e)',
    stampText: '#2c1104',
  },
  green: {
    id: 'green',
    label: 'Yeşil',
    cardBg: '#166541',
    cardBgDeep: '#0c3f28',
    cellBg: '#f6fcf6',
    emptyBg: 'rgba(7, 41, 25, 0.55)',
    border: '#e8c468',
    accent: '#5eeaa0',
    stampBg: 'radial-gradient(circle at 35% 30%, #ffe68a, #d97706 72%, #92400e)',
    stampText: '#2c1104',
  },
  yellow: {
    id: 'yellow',
    label: 'Sarı',
    cardBg: '#b88212',
    cardBgDeep: '#7d5506',
    cellBg: '#fffdf2',
    emptyBg: 'rgba(84, 54, 4, 0.5)',
    border: '#ffe59c',
    accent: '#ffe26a',
    stampBg: 'radial-gradient(circle at 35% 30%, #ff7b89, #be123c 72%, #6d071e)',
    stampText: '#fff6f0',
  },
  blue: {
    id: 'blue',
    label: 'Mavi',
    cardBg: '#1b4f8c',
    cardBgDeep: '#103159',
    cellBg: '#f4f9ff',
    emptyBg: 'rgba(10, 32, 61, 0.56)',
    border: '#e9c878',
    accent: '#7ec4ff',
    stampBg: 'radial-gradient(circle at 35% 30%, #ffe68a, #d97706 72%, #92400e)',
    stampText: '#2c1104',
  },
  purple: {
    id: 'purple',
    label: 'Mor',
    cardBg: '#622d84',
    cardBgDeep: '#3d1954',
    cellBg: '#fcf6ff',
    emptyBg: 'rgba(42, 16, 61, 0.56)',
    border: '#ecc776',
    accent: '#d6a4ff',
    stampBg: 'radial-gradient(circle at 35% 30%, #ffe68a, #d97706 72%, #92400e)',
    stampText: '#2c1104',
  },
  orange: {
    id: 'orange',
    label: 'Turuncu',
    cardBg: '#be5216',
    cardBgDeep: '#7c3108',
    cellBg: '#fff9f2',
    emptyBg: 'rgba(82, 30, 5, 0.52)',
    border: '#f6d186',
    accent: '#ffb273',
    stampBg: 'radial-gradient(circle at 35% 30%, #5eead4, #0f766e 75%, #064e3b)',
    stampText: '#052922',
  },
};

export const CARD_COLOR_LIST = Object.values(CARD_COLORS);

export const REACTION_TYPES = [
  { id: 'clap', emoji: '👏', label: 'Alkış' },
  { id: 'firework', emoji: '🎆', label: 'Havai Fişek' },
  { id: 'snow', emoji: '❄️', label: 'Kar Topu' },
  { id: 'oneaway', emoji: '🔥', label: '1 Kaldı!' },
  { id: 'cheers', emoji: '🥂', label: 'Şerefe!' },
];

export const VOICE_PROFILES = [
  {
    id: 'ahmet',
    label: 'Ahmet (Erkek Sunucu — Önerilen)',
    desc: 'Tok, net ve anlaşılır yılbaşı sunucu sesi',
  },
  {
    id: 'emel',
    label: 'Emel (Kadın Sunucu — Net)',
    desc: 'Sıcak ve akıcı Türkçe sunucu sesi',
  },
];

export const RADIO_PRESETS = [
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

export const SURPRISE_TASKS = [
  '🥂 Kadehler havaya! Herkesle şerefe yap!',
  '🎤 Bir sonraki çekilen sayıyı yüksek sesle sen oku!',
  '🎁 Sağındaki kişiye yeni yıl için güzel bir dilek söyle!',
  '📸 Telefonundan masanın bir anı fotoğrafını TV duvarına gönder!',
  '👏 Masadaki herkes seni 5 saniye alkışlasın!',
  '🕺 Kısa bir yılbaşı zafer dansı yap!',
  '❄️ TV ekranına 2 tane kartopu fırlat!',
  '🔮 Bu eli kimin kazanacağını yüksek sesle tahmin et!',
  '🎶 En sevdiğin yılbaşı şarkısından bir mısra mırıldan!',
  '🤗 Solundaki kişiyle çak bi’ beşlik!',
  '🌟 Yeni yılda gerçekleştirmek istediğin en büyük hayalini söyle!',
  '😂 Masaya hızlı bir yılbaşı esprisi patlat!',
];

export const DEFAULT_SETTINGS = {
  cardPrice: 100,
  currency: 'TL',
  split: {
    cinko1: 20,
    cinko2: 30,
    tombala: 50,
  },
  autoDrawEnabled: false,
  autoDrawIntervalSec: 6,
  rhymesEnabled: true,
  soundEnabled: true,
  voiceEnabled: true,
  voiceProfile: 'ahmet',
  tensionModeEnabled: true,
  surpriseNumberEnabled: true,
  commentaryEnabled: true,
  photoWallEnabled: true,
  aiRhymesEnabled: true,
  aiCommentaryEnabled: true,
  aiRoastEnabled: true,
};

export const DECADE_COLORS = [
  '#dc2626', // 1-9
  '#ea580c', // 10-19
  '#d97706', // 20-29
  '#16a34a', // 30-39
  '#0891b2', // 40-49
  '#2563eb', // 50-59
  '#7c3aed', // 60-69
  '#db2777', // 70-79
  '#b45309', // 80-90
];

export function getDecadeColor(num) {
  if (!num || num < 1) return '#d97706';
  const idx = num >= 90 ? 8 : Math.floor(num / 10);
  return DECADE_COLORS[Math.min(8, Math.max(0, idx))];
}

export function normalizePlayerKey(name) {
  return String(name || '')
    .trim()
    .replace(/\s+/g, ' ')
    .toLocaleLowerCase('tr-TR');
}

export function formatMoney(amount, currency = 'TL') {
  const n = Number(amount || 0);
  const rounded = Math.round(n * 100) / 100;
  const isInt = Math.abs(rounded - Math.round(rounded)) < 0.005;
  const formatted = new Intl.NumberFormat('tr-TR', {
    minimumFractionDigits: isInt ? 0 : 2,
    maximumFractionDigits: isInt ? 0 : 2,
  }).format(rounded);
  return `${formatted} ${currency}`;
}

export function formatSignedMoney(amount, currency = 'TL') {
  const n = Math.round(Number(amount || 0) * 100) / 100;
  if (Math.abs(n) < 0.005) return formatMoney(0, currency);
  if (n > 0) return `+${formatMoney(n, currency)}`;
  return `-${formatMoney(Math.abs(n), currency)}`;
}
