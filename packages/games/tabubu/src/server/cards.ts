import baseCardsRaw from '../../data/cards-tr.json' with { type: 'json' };
import hardFunnyCardsRaw from '../../data/cards-hard-funny-tr.json' with { type: 'json' };
import type { CardPack, TabooCard } from '../shared/types.ts';

function toLowerTR(str: string): string {
  return str.trim().toLocaleLowerCase('tr-TR');
}

function normalizeCard(
  raw: unknown,
  idPrefix: string,
  idx: number,
  pack: CardPack,
): TabooCard | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  const word = typeof obj.word === 'string' ? obj.word.trim() : '';
  if (!word) return null;
  if (!Array.isArray(obj.forbidden) || obj.forbidden.length !== 5) return null;

  const forbiddenList: string[] = [];
  const seen = new Set<string>([toLowerTR(word)]);
  for (const item of obj.forbidden) {
    if (typeof item !== 'string') return null;
    const trimmed = item.trim();
    if (!trimmed) return null;
    const low = toLowerTR(trimmed);
    if (seen.has(low)) return null;
    seen.add(low);
    forbiddenList.push(trimmed);
  }

  const id =
    typeof obj.id === 'string' && obj.id.trim().length > 0
      ? obj.id.trim()
      : `${idPrefix}-${Date.now()}-${idx}`;

  return {
    id,
    word,
    forbidden: forbiddenList as [string, string, string, string, string],
    pack,
    ...(pack === 'custom' ? { isCustom: true } : {}),
  };
}

function loadStaticPack(rawList: unknown, prefix: string, pack: CardPack, seen: Set<string>): TabooCard[] {
  const out: TabooCard[] = [];
  if (!Array.isArray(rawList)) return out;
  rawList.forEach((entry, idx) => {
    const card = normalizeCard(entry, prefix, idx + 1, pack);
    if (!card) return;
    const key = toLowerTR(card.word);
    if (seen.has(key)) return;
    seen.add(key);
    out.push(card);
  });
  return out;
}

const sharedSeen = new Set<string>();
const SHARED_BASE_CARDS: TabooCard[] = loadStaticPack(baseCardsRaw, 'tr', 'classic', sharedSeen);
const SHARED_HARD_FUNNY_CARDS: TabooCard[] = loadStaticPack(hardFunnyCardsRaw, 'hf', 'hard_funny', sharedSeen);

export class CardStore {
  private baseCards: TabooCard[] = SHARED_BASE_CARDS;
  private hardFunnyCards: TabooCard[] = SHARED_HARD_FUNNY_CARDS;
  private customCards: TabooCard[] = [];

  constructor(_dataDir?: string) {
    // Ephemeral per-room custom cards (base packs statically bundled via JSON import)
  }

  public getBaseCount(): number {
    return this.baseCards.length;
  }

  public getHardFunnyCount(): number {
    return this.hardFunnyCards.length;
  }

  public getHardFunnyIds(): Set<string> {
    return new Set(this.hardFunnyCards.map((c) => c.id));
  }

  public getCustomCards(): TabooCard[] {
    return [...this.customCards];
  }

  public getActiveCards(includeHardFunny: boolean): TabooCard[] {
    return includeHardFunny
      ? [...this.baseCards, ...this.hardFunnyCards, ...this.customCards]
      : [...this.baseCards, ...this.customCards];
  }

  public getAllCards(): TabooCard[] {
    return [...this.baseCards, ...this.hardFunnyCards, ...this.customCards];
  }

  public addCustomCard(input: { word: string; forbidden: string[] }): {
    ok: boolean;
    card?: TabooCard;
    error?: string;
  } {
    const word = typeof input.word === 'string' ? input.word.trim() : '';
    if (!word) return { ok: false, error: 'Ana kelime boş olamaz.' };
    if (!Array.isArray(input.forbidden) || input.forbidden.length !== 5) {
      return { ok: false, error: 'Tam olarak 5 yasaklı kelime girmelisiniz.' };
    }

    const forbiddenClean: string[] = [];
    const seen = new Set<string>([toLowerTR(word)]);
    for (const f of input.forbidden) {
      const t = typeof f === 'string' ? f.trim() : '';
      if (!t) return { ok: false, error: 'Yasaklı kelimelerin hiçbiri boş olamaz.' };
      const key = toLowerTR(t);
      if (key === toLowerTR(word)) {
        return { ok: false, error: 'Yasaklı kelime ana kelimeyle aynı olamaz.' };
      }
      if (seen.has(key)) {
        return { ok: false, error: `Tekrar eden yasaklı kelime: "${t}"` };
      }
      seen.add(key);
      forbiddenClean.push(t);
    }

    const existingWords = new Set(this.getAllCards().map((c) => toLowerTR(c.word)));
    if (existingWords.has(toLowerTR(word))) {
      return { ok: false, error: `"${word}" kelimesi destede zaten mevcut.` };
    }

    const card: TabooCard = {
      id: `custom-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      word,
      forbidden: forbiddenClean as [string, string, string, string, string],
      pack: 'custom',
      isCustom: true,
    };

    this.customCards.unshift(card);
    return { ok: true, card };
  }

  public importCustomCards(rawList: unknown): { added: number; skipped: number; error?: string } {
    if (!Array.isArray(rawList)) {
      return { added: 0, skipped: 0, error: 'JSON verisi bir kart dizisi ([]) olmalıdır.' };
    }

    const existingWords = new Set(this.getAllCards().map((c) => toLowerTR(c.word)));
    let added = 0;
    let skipped = 0;

    for (let i = 0; i < rawList.length; i++) {
      const item = rawList[i] as Record<string, unknown>;
      if (!item || typeof item !== 'object') {
        skipped++;
        continue;
      }
      const card = normalizeCard({ word: item.word, forbidden: item.forbidden }, 'custom', i + 1, 'custom');
      if (!card) {
        skipped++;
        continue;
      }
      const key = toLowerTR(card.word);
      if (existingWords.has(key)) {
        skipped++;
        continue;
      }
      existingWords.add(key);
      card.id = `custom-${Date.now()}-${i}-${Math.random().toString(36).slice(2, 5)}`;
      this.customCards.unshift(card);
      added++;
    }

    return { added, skipped };
  }

  public deleteCustomCard(id: string): boolean {
    const idx = this.customCards.findIndex((c) => c.id === id);
    if (idx === -1) return false;
    this.customCards.splice(idx, 1);
    return true;
  }
}
