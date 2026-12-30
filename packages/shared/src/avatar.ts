export type AvatarBase =
  | 'kardan_adam'
  | 'geyik'
  | 'penguen'
  | 'elf'
  | 'kedi'
  | 'ayi'
  | 'tilki'
  | 'panda'
  | 'kopek'
  | 'tavsan'
  | 'baykus'
  | 'robot'
  | 'uzayli'
  | 'kurabiye';

export type AvatarHat =
  | 'noel'
  | 'tac_2026'
  | 'bere'
  | 'silindir'
  | 'boynuz'
  | 'korsan'
  | 'buyucu'
  | 'kulaklik'
  | 'parti'
  | 'yok';

export type AvatarDetail =
  | 'klasik'
  | 'yildiz_gozluk'
  | 'gunes_gozluk'
  | 'monokl'
  | 'atki'
  | 'papyon'
  | 'biyik'
  | 'kalp_gozluk'
  | 'maske';

export interface AvatarConfig {
  base: AvatarBase;
  color: string;
  hat: AvatarHat;
  detail: AvatarDetail;
  photoDataUrl?: string;
}

export const AVATAR_BASES: Array<{ id: AvatarBase; label: string; emoji: string }> = [
  { id: 'kardan_adam', label: 'Kardan Adam', emoji: '⛄' },
  { id: 'geyik', label: 'Geyik', emoji: '🦌' },
  { id: 'penguen', label: 'Penguen', emoji: '🐧' },
  { id: 'elf', label: 'Elf', emoji: '🧝' },
  { id: 'kedi', label: 'Kedi', emoji: '🐱' },
  { id: 'ayi', label: 'Kutup Ayısı', emoji: '🐻‍❄️' },
  { id: 'tilki', label: 'Tilki', emoji: '🦊' },
  { id: 'panda', label: 'Panda', emoji: '🐼' },
  { id: 'kopek', label: 'Köpek', emoji: '🐶' },
  { id: 'tavsan', label: 'Tavşan', emoji: '🐰' },
  { id: 'baykus', label: 'Baykuş', emoji: '🦉' },
  { id: 'robot', label: 'Robot', emoji: '🤖' },
  { id: 'uzayli', label: 'Uzaylı', emoji: '👽' },
  { id: 'kurabiye', label: 'Kurabiye', emoji: '🍪' },
];

export const AVATAR_COLORS: Array<{ hex: string; label: string }> = [
  { hex: '#dc2626', label: 'Noel Kırmızısı' },
  { hex: '#16a34a', label: 'Çam Yeşili' },
  { hex: '#f59e0b', label: 'Altın' },
  { hex: '#2563eb', label: 'Buz Mavisi' },
  { hex: '#9333ea', label: 'Kraliyet Moru' },
  { hex: '#ec4899', label: 'Şeker Pembe' },
  { hex: '#0d9488', label: 'Kuzey Turkuazı' },
  { hex: '#f97316', label: 'Tarçın Turuncu' },
  { hex: '#06b6d4', label: 'Neon Cyan' },
  { hex: '#84cc16', label: 'Fıstık Yeşili' },
  { hex: '#e11d48', label: 'Yakut Pembe' },
  { hex: '#6366f1', label: 'Galaksi İndigo' },
];

export const AVATAR_HATS: Array<{ id: AvatarHat; label: string; emoji: string }> = [
  { id: 'noel', label: 'Noel Şapkası', emoji: '🎅' },
  { id: 'tac_2026', label: '2026 Tacı', emoji: '👑' },
  { id: 'bere', label: 'Ponpon Bere', emoji: '🧶' },
  { id: 'silindir', label: 'Silindir Şapka', emoji: '🎩' },
  { id: 'boynuz', label: 'Işıklı Boynuz', emoji: '✨' },
  { id: 'korsan', label: 'Korsan', emoji: '🏴‍☠️' },
  { id: 'buyucu', label: 'Büyücü', emoji: '🧙' },
  { id: 'kulaklik', label: 'Kulaklık', emoji: '🎧' },
  { id: 'parti', label: 'Parti Külahı', emoji: '🥳' },
  { id: 'yok', label: 'Yok', emoji: '—' },
];

export const AVATAR_DETAILS: Array<{ id: AvatarDetail; label: string; emoji: string }> = [
  { id: 'klasik', label: 'Klasik', emoji: '😊' },
  { id: 'yildiz_gozluk', label: 'Yıldız Gözlük', emoji: '🤩' },
  { id: 'gunes_gozluk', label: 'Güneş Gözlüğü', emoji: '😎' },
  { id: 'monokl', label: 'Monokl', emoji: '🧐' },
  { id: 'atki', label: 'Atkı', emoji: '🧣' },
  { id: 'papyon', label: 'Papyon', emoji: '🎀' },
  { id: 'biyik', label: 'Bıyık', emoji: '🥸' },
  { id: 'kalp_gozluk', label: 'Kalp Gözlük', emoji: '😍' },
  { id: 'maske', label: 'Süper Maske', emoji: '🎭' },
];

export const DEFAULT_AVATAR: AvatarConfig = {
  base: 'kardan_adam',
  color: '#dc2626',
  hat: 'noel',
  detail: 'atki',
};

const BASE_EMOJI_MAP: Record<AvatarBase, string> = {
  kardan_adam: '⛄',
  geyik: '🦌',
  penguen: '🐧',
  elf: '🧝',
  kedi: '🐱',
  ayi: '🐻‍❄️',
  tilki: '🦊',
  panda: '🐼',
  kopek: '🐶',
  tavsan: '🐰',
  baykus: '🦉',
  robot: '🤖',
  uzayli: '👽',
  kurabiye: '🍪',
};

export function avatarToEmoji(avatar?: AvatarConfig | null): string {
  if (!avatar) return '⛄';
  return BASE_EMOJI_MAP[avatar.base] || '⛄';
}

export function avatarToColor(avatar?: AvatarConfig | null): string {
  if (!avatar?.color) return '#dc2626';
  return avatar.color;
}

export function randomAvatar(): AvatarConfig {
  const pick = <T,>(arr: T[]): T => arr[Math.floor(Math.random() * arr.length)];
  return {
    base: pick(AVATAR_BASES).id,
    color: pick(AVATAR_COLORS).hex,
    hat: pick(AVATAR_HATS).id,
    detail: pick(AVATAR_DETAILS).id,
  };
}

export function sanitizeAvatarPhoto(raw: unknown): string | undefined {
  if (typeof raw !== 'string' || raw.length === 0 || raw.length > 95_000) return undefined;
  return /^data:image\/(jpeg|jpg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(raw) ? raw : undefined;
}

export function sanitizeAvatar(raw: unknown): AvatarConfig {
  const input = (raw && typeof raw === 'object' ? raw : {}) as Partial<AvatarConfig>;
  const base = AVATAR_BASES.some((b) => b.id === input.base) ? input.base! : DEFAULT_AVATAR.base;
  const color = AVATAR_COLORS.some((c) => c.hex === input.color)
    ? input.color!
    : typeof input.color === 'string' && /^#[0-9a-fA-F]{6}$/.test(input.color)
      ? input.color
      : DEFAULT_AVATAR.color;
  const hat = AVATAR_HATS.some((h) => h.id === input.hat) ? input.hat! : DEFAULT_AVATAR.hat;
  const detail = AVATAR_DETAILS.some((d) => d.id === input.detail) ? input.detail! : DEFAULT_AVATAR.detail;
  const photoDataUrl = sanitizeAvatarPhoto(input.photoDataUrl);
  return { base, color, hat, detail, ...(photoDataUrl ? { photoDataUrl } : {}) };
}
