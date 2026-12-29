export type HubVoiceId = 'female' | 'male';
export type HubTtsProvider = 'google' | 'edge';

export interface HubVoiceSettings {
  enabled: boolean;
  voiceId: HubVoiceId;
  speed: number;
  provider: HubTtsProvider;
}

export interface HubVoiceOption {
  id: HubVoiceId;
  name: string;
  badge: string;
  description: string;
  tombalakClipProfile: 'ahmet' | 'emel';
}

export const HUB_VOICE_OPTIONS: readonly HubVoiceOption[] = [
  {
    id: 'female',
    name: 'Kadın Spiker',
    badge: 'Google Türkçe / Emel',
    description: 'Doğal akıcı Türkçe kadın sesi (varsayılan)',
    tombalakClipProfile: 'emel',
  },
  {
    id: 'male',
    name: 'Erkek Spiker',
    badge: 'Google Cloud / Ahmet',
    description: 'Tok erkek sunucu sesi (Google Cloud veya Edge Neural)',
    tombalakClipProfile: 'ahmet',
  },
] as const;

export const DEFAULT_HUB_VOICE_SETTINGS: HubVoiceSettings = {
  enabled: true,
  voiceId: 'female',
  speed: 1.0,
  provider: 'google',
};

const STORAGE_KEY = 'ft_hub_voice_v2';
const EVENT_NAME = 'ft:voice-settings';

function clampSpeed(v: unknown): number {
  const num = Number(v);
  if (!Number.isFinite(num)) return DEFAULT_HUB_VOICE_SETTINGS.speed;
  return Math.round(Math.min(1.25, Math.max(0.85, num)) * 20) / 20;
}

function normalizeSettings(raw: Partial<HubVoiceSettings> | Record<string, unknown> | null | undefined): HubVoiceSettings {
  const rawVoice = String(raw?.voiceId || '').trim().toLowerCase();
  const voiceId: HubVoiceId =
    rawVoice === 'male' || rawVoice === 'cem' || rawVoice === 'ahmet' ? 'male' : 'female';
  const provider: HubTtsProvider = raw?.provider === 'edge' ? 'edge' : 'google';
  const enabled = typeof raw?.enabled === 'boolean' ? raw.enabled : DEFAULT_HUB_VOICE_SETTINGS.enabled;
  const speed = clampSpeed(raw?.speed ?? DEFAULT_HUB_VOICE_SETTINGS.speed);
  return { enabled, voiceId, speed, provider };
}

export function getHubVoiceOption(voiceId: HubVoiceId): HubVoiceOption {
  return HUB_VOICE_OPTIONS.find((o) => o.id === voiceId) ?? HUB_VOICE_OPTIONS[0];
}

export function getHubVoiceSettings(): HubVoiceSettings {
  if (typeof window === 'undefined') return { ...DEFAULT_HUB_VOICE_SETTINGS };
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULT_HUB_VOICE_SETTINGS };
    const parsed = JSON.parse(raw) as Partial<HubVoiceSettings>;
    return normalizeSettings(parsed);
  } catch {
    return { ...DEFAULT_HUB_VOICE_SETTINGS };
  }
}

export function setHubVoiceSettings(partial: Partial<HubVoiceSettings>): HubVoiceSettings {
  const current = getHubVoiceSettings();
  const next = normalizeSettings({ ...current, ...partial });
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    } catch {
      // ignore storage quota/privacy errors
    }
    try {
      window.dispatchEvent(new CustomEvent<HubVoiceSettings>(EVENT_NAME, { detail: next }));
    } catch {
      // ignore event errors
    }
  }
  return next;
}

export function subscribeHubVoiceSettings(listener: (settings: HubVoiceSettings) => void): () => void {
  if (typeof window === 'undefined') return () => {};

  const onCustom = (ev: Event) => {
    const custom = ev as CustomEvent<HubVoiceSettings>;
    listener(custom.detail ? normalizeSettings(custom.detail) : getHubVoiceSettings());
  };

  const onStorage = (ev: StorageEvent) => {
    if (ev.key === STORAGE_KEY) {
      listener(getHubVoiceSettings());
    }
  };

  window.addEventListener(EVENT_NAME, onCustom);
  window.addEventListener('storage', onStorage);
  return () => {
    window.removeEventListener(EVENT_NAME, onCustom);
    window.removeEventListener('storage', onStorage);
  };
}

export function buildHubTtsUrl(text: string, overrides?: Partial<HubVoiceSettings>): string {
  const base = getHubVoiceSettings();
  const merged = normalizeSettings({ ...base, ...overrides });
  const params = new URLSearchParams({
    voice: merged.voiceId,
    speed: merged.speed.toFixed(2),
    provider: merged.provider,
    text: String(text || '').trim(),
  });
  return `/api/tts?${params.toString()}`;
}
