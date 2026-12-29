import crypto from 'node:crypto';
import type { GameAiService } from '@fun-time/shared';
import type { KnowledgeQuestion } from '../shared/types.ts';
import { DOOR_CATEGORIES } from '../shared/constants.ts';
import { QUESTION_BANK } from './questionBank.ts';

function cleanStr(val: unknown, maxLen: number): string {
  return String(val ?? '').trim().replace(/\s+/g, ' ').slice(0, maxLen);
}

export function sanitizeCustomQuestions(raw: unknown): KnowledgeQuestion[] {
  const list = Array.isArray(raw)
    ? raw
    : raw && typeof raw === 'object' && Array.isArray((raw as { questions?: unknown }).questions)
      ? (raw as { questions: unknown[] }).questions
      : [];

  const valid: KnowledgeQuestion[] = [];
  for (const item of list) {
    if (valid.length >= 60) break;
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    const prompt = cleanStr(obj.prompt ?? obj.question, 180);
    const rawOpts = Array.isArray(obj.options) ? obj.options : [];
    const options = rawOpts.slice(0, 4).map((o) => cleanStr(o, 70));
    const correctIndex = Number(obj.correctIndex);
    if (!prompt || options.length !== 4 || options.some((o) => !o)) continue;
    if (!Number.isInteger(correctIndex) || correctIndex < 0 || correctIndex > 3) continue;

    const rawCat = cleanStr(obj.categoryId, 32).toLowerCase();
    const catMeta = DOOR_CATEGORIES.find((c) => c.id === rawCat) || {
      id: rawCat || 'pop_kultur',
      label: cleanStr(obj.categoryLabel, 28) || 'Özel Konu',
      emoji: cleanStr(obj.categoryEmoji, 4) || '✨',
    };

    const difficulty =
      obj.difficulty === 'easy' || obj.difficulty === 'hard' ? obj.difficulty : 'medium';

    valid.push({
      id: cleanStr(obj.id, 40) || `custom_${crypto.randomBytes(4).toString('hex')}`,
      categoryId: catMeta.id,
      categoryLabel: catMeta.label,
      categoryEmoji: catMeta.emoji,
      prompt,
      options: options as [string, string, string, string],
      correctIndex: correctIndex as 0 | 1 | 2 | 3,
      funFact: cleanStr(obj.funFact, 160) || 'Harika bilgi!',
      nextDoorTags: Array.isArray(obj.nextDoorTags)
        ? obj.nextDoorTags.slice(0, 3).map((t) => cleanStr(t, 24)).filter(Boolean)
        : ['pop_kultur', 'bilim', 'turkiye'],
      difficulty,
      theme: 'custom',
    });
  }
  return valid;
}

export async function generateAiQuestionPack(
  ai: GameAiService,
  topic: string,
  count = 8,
): Promise<{ questions: KnowledgeQuestion[]; usedAi: boolean }> {
  const safeTopic = cleanStr(topic, 90);
  const safeCount = Math.max(4, Math.min(12, Math.floor(count || 8)));

  if (ai.isConfigured() && safeTopic) {
    const systemPrompt = [
      'Sen Türkçe çok oyunculu bir TV bilgi yarışması editörüsün (Knowledge is Power tarzı).',
      'Kullanıcının verdiği konu hakkında eğlenceli, doğru, net ve şaşırtıcı çoktan seçmeli sorular üret.',
      'Her sorunun tam 4 şıkkı, 0-3 arası doğru indexi, kısa eğlenceli bir funFact cümlesi olmalı.',
      'SADECE geçerli JSON nesnesi döndür: {"questions":[{"prompt":"...","options":["...","...","...","..."],"correctIndex":0,"funFact":"...","difficulty":"easy|medium|hard"}]}',
    ].join('\n');

    const userPrompt = `Konu: "${safeTopic}"\nLütfen ${safeCount} adet özgün Türkçe bilgi yarışması sorusu üret.`;

    const parsed = await ai.chatJson<{ questions?: unknown[] }>({
      systemPrompt,
      userPrompt,
      temperature: 0.7,
      maxTokens: 2048,
      timeoutMs: 14_000,
    });

    if (parsed?.questions) {
      const cleaned = sanitizeCustomQuestions(
        parsed.questions.map((item) => ({
          ...(item && typeof item === 'object' ? item : {}),
          categoryId: 'pop_kultur',
          categoryLabel: safeTopic.slice(0, 22),
          categoryEmoji: '✨',
        })),
      );
      if (cleaned.length >= 4) {
        return { questions: cleaned, usedAi: true };
      }
    }
  }

  // Fallback: match built-in bank by keywords or pick random varied set
  const lower = safeTopic.toLocaleLowerCase('tr-TR');
  const matched = QUESTION_BANK.filter(
    (q) =>
      q.prompt.toLocaleLowerCase('tr-TR').includes(lower) ||
      q.categoryLabel.toLocaleLowerCase('tr-TR').includes(lower) ||
      q.funFact.toLocaleLowerCase('tr-TR').includes(lower),
  );
  const pool = matched.length >= safeCount ? matched : [...matched, ...QUESTION_BANK];
  const shuffled = [...pool].sort(() => Math.random() - 0.5).slice(0, safeCount);
  return {
    questions: shuffled.map((q) => ({
      ...q,
      id: `fb_${crypto.randomBytes(3).toString('hex')}`,
      theme: 'custom',
    })),
    usedAi: false,
  };
}
