export const REACTION_TYPES: Array<{ id: string; emoji: string; label: string }>;
export const CARD_COLORS: Record<string, unknown>;
export const DEFAULT_SETTINGS: Record<string, unknown>;
export const RADIO_PRESETS: Array<{ id: string; name: string; category: string; url: string }>;
export function normalizePlayerKey(name: string): string;
export function getDecadeColor(num: number): string;
export function formatMoney(amount: number, currency?: string): string;
