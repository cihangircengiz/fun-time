import { AVATAR_BASES, AVATAR_HATS, ROLES, SURPRISE_EVENTS } from '../shared/constants';
import type { AvatarConfig, NewspaperRoast, VillageNewspaper } from '../shared/types';
import { computeAccusations, type Room } from './gameEngine';

const DEFAULT_BASE_URL = 'https://integrate.api.nvidia.com/v1';
const DEFAULT_MODEL = 'nvidia/nemotron-3.5-super-vl-120b-a12b';

export function isAiConfigured(): boolean {
  return Boolean(process.env.NVIDIA_API_KEY && process.env.NVIDIA_API_KEY.trim().length > 10);
}

function getConfig() {
  return {
    apiKey: (process.env.NVIDIA_API_KEY ?? '').trim(),
    baseUrl: (process.env.NVIDIA_BASE_URL ?? DEFAULT_BASE_URL).trim().replace(/\/+$/, ''),
    model: (process.env.NVIDIA_MODEL ?? DEFAULT_MODEL).trim(),
  };
}

function describeAvatar(avatar: AvatarConfig): string {
  const baseLabel = AVATAR_BASES.find((b) => b.id === avatar.base)?.label ?? 'karakter';
  const hatLabel =
    avatar.hat !== 'yok'
      ? (AVATAR_HATS.find((h) => h.id === avatar.hat)?.label ?? '')
      : '';
  return hatLabel ? `${hatLabel} ${baseLabel}` : baseLabel;
}

function cleanAiText(raw: string): string {
  return raw
    .replace(/<think>[\s\S]*?<\/think>/gi, '')
    .replace(/^["'“”]+|["'“”]+$/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function trimAtBoundary(text: string, maxLen: number): string {
  if (text.length <= maxLen) return text;
  const slice = text.slice(0, maxLen);
  const lastSentence = Math.max(slice.lastIndexOf('.'), slice.lastIndexOf('!'), slice.lastIndexOf('?'));
  if (lastSentence >= maxLen * 0.45) {
    return slice.slice(0, lastSentence + 1).trim();
  }
  const lastSpace = slice.lastIndexOf(' ');
  return lastSpace > 20 ? `${slice.slice(0, lastSpace).trim()}...` : `${slice.trim()}...`;
}

interface ChatMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

async function callNvidiaChat(
  messages: ChatMessage[],
  options: { maxTokens: number; temperature: number; timeoutMs: number },
): Promise<string> {
  const { apiKey, baseUrl, model } = getConfig();
  if (!apiKey) {
    throw new Error('NVIDIA_API_KEY tanımlı değil.');
  }

  const res = await fetch(`${baseUrl}/chat/completions`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      model,
      messages,
      max_tokens: options.maxTokens,
      temperature: options.temperature,
      chat_template_kwargs: { enable_thinking: false },
    }),
    signal: AbortSignal.timeout(options.timeoutMs),
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`NVIDIA NIM HTTP ${res.status}: ${errText.slice(0, 160)}`);
  }

  const json = (await res.json()) as {
    choices?: Array<{ message?: { content?: string | null } }>;
  };
  const content = json.choices?.[0]?.message?.content ?? '';
  const cleaned = cleanAiText(content);
  if (!cleaned) {
    throw new Error('NVIDIA NIM boş yanıt döndürdü.');
  }
  return cleaned;
}

function fallbackOracleComment(room: Room): string {
  const living = room.players.filter((p) => p.alive);
  if (living.length === 0) return 'Köyde fısıltılar hiç dinmiyor...';
  const a = living[Math.floor(Math.random() * living.length)];
  const b = living.find((p) => p.id !== a.id) ?? a;
  const templates = [
    `Kahin diyor ki: Bu gece ${a.name} fazlasıyla sakin duruyordu; gözünüz ${b.name} üzerinde olsun!`,
    `Yılbaşı karında ayak izleri var! ${a.name} ile ${b.name} aynı hikâyeyi anlatmıyor gibi...`,
    `Şöminenin kıvılcımları yalan söylemez: Masadaki gülümsemelerden biri fazlasıyla şüpheli!`,
    `Biri kahkahasıyla gerçeği saklıyor. Acaba ${a.name} masum rolünü fazla mı iyi oynuyor?`,
  ];
  return templates[Math.floor(Math.random() * templates.length)];
}

export async function generateOracleComment(
  room: Room,
): Promise<{ text: string; isAi: boolean }> {
  if (!isAiConfigured()) {
    return { text: fallbackOracleComment(room), isAi: false };
  }

  // STRICT ANTI-SPOILER: Never include secret roles of living non-revealed players!
  const livingDesc = room.players
    .filter((p) => p.alive)
    .map((p) => {
      const tags: string[] = [describeAvatar(p.avatar)];
      if (p.mayorRevealed) tags.push('Açıklanmış Başkan');
      if (p.id === room.silencedPlayerId) tags.push('Sessizlik lanetli');
      return `${p.name} (${tags.join(', ')})`;
    })
    .join('; ');

  const deadDesc = room.players
    .filter((p) => !p.alive)
    .map((p) => {
      const hidden = room.hiddenRoleDeadIds.has(p.id);
      const roleStr = hidden ? 'sis yüzünden rolü belirsiz' : p.role ? ROLES[p.role].name : 'bilinmiyor';
      return `${p.name} (${roleStr})`;
    })
    .join('; ');

  const { mostAccusedPlayerId } = computeAccusations(room);
  const mostAccusedName = mostAccusedPlayerId
    ? room.players.find((p) => p.id === mostAccusedPlayerId)?.name
    : null;

  const recentEvents = room.history
    .slice(-5)
    .map((h) => h.text)
    .join(' | ');

  const recentWhispers = room.whispers
    .filter((w) => !w.fromOracle)
    .slice(-3)
    .map((w) => `"${w.text}"`)
    .join(', ');

  const surpriseText = room.activeSurpriseEvent
    ? SURPRISE_EVENTS[room.activeSurpriseEvent].name
    : 'Yok';

  const userPrompt = [
    `Tur: ${room.round}`,
    `Yaşayanlar: ${livingDesc || 'Yok'}`,
    `Elenenler: ${deadDesc || 'Henüz yok'}`,
    `Baş şüpheli (spot altında): ${mostAccusedName ?? 'Henüz yok'}`,
    `Aktif sürpriz olay: ${surpriseText}`,
    `Son olaylar: ${recentEvents || 'Oyun yeni başladı.'}`,
    recentWhispers ? `Köy dedikoduları: ${recentWhispers}` : '',
    'Yukarıdaki herkese açık bilgilere dayanarak tartışmayı kızıştıracak, komik, hafif gizemli, tek veya iki kısa cümlelik (en fazla 155 karakter) bir Türkçe Köy Kahini yorumu yaz. Tırnak, markdown veya emoji kullanma. Kimsenin gizli rolünü uydurma veya iddia etme; sadece eğlenceli şüphe uyandır.',
  ]
    .filter(Boolean)
    .join('\n');

  try {
    const raw = await callNvidiaChat(
      [
        {
          role: 'system',
          content:
            'Sen yılbaşı partisinde oynanan Hırsız Köylü oyununun esprili, zeki ve gizemli Türkçe Köy Kahinisin. Doğal ve akıcı Türkçe konuşursun. Sadece yorum cümlesini yazarsın.',
        },
        { role: 'user', content: userPrompt },
      ],
      { maxTokens: 200, temperature: 0.9, timeoutMs: 12_000 },
    );
    const trimmed = trimAtBoundary(raw, 210);
    return { text: trimmed, isAi: true };
  } catch (err) {
    console.warn('AI Köy Kahini hatası:', err instanceof Error ? err.message : err);
    return { text: fallbackOracleComment(room), isAi: false };
  }
}

function fallbackNewspaper(room: Room): VillageNewspaper {
  const winHeadline =
    room.winner === 'soytari'
      ? 'BÜYÜK ŞOK: SOYTARI HERKESİ KANDIRDI!'
      : room.winner === 'katiller'
        ? 'KARANLIK YILBAŞI: KATİLLER KÖYÜ ELE GEÇİRDİ!'
        : 'ZAFER! KÖYLÜLER YILBAŞINI KURTARDI!';

  const playerRoasts: NewspaperRoast[] = room.players.map((p) => {
    const roleLabel = p.role ? ROLES[p.role].name : 'Misafir';
    const desc = describeAvatar(p.avatar);
    return {
      playerName: p.name,
      tag: roleLabel,
      line: p.alive
        ? `${desc} görünümüyle ${roleLabel} olarak finale kadar dimdik ayakta kaldı!`
        : `${desc} haliyle ${roleLabel} sırrını alıp bu yılbaşına erken veda etti.`,
    };
  });

  return {
    editionDate: '1 Ocak 2027 • Yılbaşı Özel Sayısı',
    headline: winHeadline,
    subheadline: room.winReason ?? 'Unutulmaz bir yılbaşı gecesi geride kaldı.',
    story: `${room.round} tur süren nefes kesici mücadelenin ardından yılbaşı köyünde sular duruldu. ${room.winReason ?? ''} Masadaki kahkahalar, suçlamalar ve sürprizlerle 2027'ye efsane bir giriş yapıldı!`,
    playerRoasts,
    generatedByAi: false,
  };
}

function parseJsonObject(raw: string): Record<string, unknown> | null {
  const cleaned = raw.replace(/```json/gi, '').replace(/```/g, '').trim();
  const start = cleaned.indexOf('{');
  const end = cleaned.lastIndexOf('}');
  if (start === -1 || end === -1 || end <= start) return null;
  try {
    return JSON.parse(cleaned.slice(start, end + 1)) as Record<string, unknown>;
  } catch {
    return null;
  }
}

export async function generateVillageNewspaper(room: Room): Promise<VillageNewspaper> {
  if (!isAiConfigured()) {
    return fallbackNewspaper(room);
  }

  const playersSummary = room.players
    .map((p) => {
      const roleName = p.role ? ROLES[p.role].name : 'Bilinmeyen';
      const status = p.alive ? 'Hayatta kaldı' : 'Elendi';
      const will = p.lastWill ? ` | Son sözü: "${p.lastWill}"` : '';
      const guess =
        p.totalNightGuesses > 0
          ? ` | Gece tahmini: ${p.accurateNightGuesses}/${p.totalNightGuesses} isabet`
          : '';
      return `- ${p.name} | Görünüm: ${describeAvatar(p.avatar)} | Rol: ${roleName} | ${status}${will}${guess}`;
    })
    .join('\n');

  const awardsSummary = room.awards
    .map((a) => `- ${a.title}: ${a.winnerName} (${a.detail})`)
    .join('\n');

  const historySummary = room.history
    .slice(-16)
    .map((h) => `- ${h.text}`)
    .join('\n');

  const prompt = [
    `Kazanan: ${room.winner ?? 'bilinmiyor'} — ${room.winReason ?? ''}`,
    `Toplam tur: ${room.round}`,
    'Oyuncular:',
    playersSummary,
    awardsSummary ? `Ödüller:\n${awardsSummary}` : '',
    `Olaylar:\n${historySummary}`,
    '',
    'Bu oyun verileriyle "1 Ocak 2027 Yılbaşı Özel Sayısı" için çok komik, sıcak, arkadaş grubunun ekran görüntüsü alıp paylaşacağı bir Türkçe Köy Gazetesi ilk sayfası oluştur.',
    'SADECE geçerli bir JSON objesi döndür, başka hiçbir açıklama yazma:',
    '{',
    '  "headline": "BÜYÜK MANŞET (maks 65 karakter)",',
    '  "subheadline": "Alt başlık (maks 110 karakter)",',
    '  "story": "Olayları ve vasiyetleri mizahi bir dille özetleyen 2-3 cümlelik haber (maks 360 karakter)",',
    '  "playerRoasts": [',
    '    { "playerName": "Oyuncu Adı", "tag": "Rolü veya lakap (2-3 kelime)", "line": "Görünümüne veya oyundaki haline tatlı 1 cümlelik takılma (maks 115 karakter)" }',
    '  ]',
    '}',
  ]
    .filter(Boolean)
    .join('\n');

  try {
    const raw = await callNvidiaChat(
      [
        {
          role: 'system',
          content:
            'Sen Türkiye’nin en komik yılbaşı köy gazetesinin baş editörüsün. Akıcı, esprili ve samimi Türkçe yazarsın. Daima sadece geçerli JSON döndürürsün; küfür veya kırıcı hakaret asla kullanmazsın.',
        },
        { role: 'user', content: prompt },
      ],
      { maxTokens: 1200, temperature: 0.85, timeoutMs: 22_000 },
    );

    const parsed = parseJsonObject(raw);
    if (!parsed) throw new Error('JSON ayrıştırılamadı.');

    const headline = typeof parsed.headline === 'string' ? parsed.headline.trim().slice(0, 80) : '';
    const subheadline =
      typeof parsed.subheadline === 'string' ? parsed.subheadline.trim().slice(0, 140) : '';
    const story = typeof parsed.story === 'string' ? parsed.story.trim().slice(0, 440) : '';

    if (!headline || !story) {
      throw new Error('Eksik gazete alanları.');
    }

    const rawRoasts = Array.isArray(parsed.playerRoasts) ? parsed.playerRoasts : [];
    const roastByName = new Map<string, NewspaperRoast>();
    for (const item of rawRoasts) {
      if (!item || typeof item !== 'object') continue;
      const obj = item as Record<string, unknown>;
      const name = typeof obj.playerName === 'string' ? obj.playerName.trim() : '';
      const tag = typeof obj.tag === 'string' ? obj.tag.trim().slice(0, 32) : '';
      const line = typeof obj.line === 'string' ? obj.line.trim().slice(0, 140) : '';
      if (name && line) {
        roastByName.set(name.toLocaleLowerCase('tr-TR'), {
          playerName: name,
          tag: tag || 'Köy Sakini',
          line,
        });
      }
    }

    const playerRoasts: NewspaperRoast[] = room.players.map((p) => {
      const hit = roastByName.get(p.name.toLocaleLowerCase('tr-TR'));
      if (hit) return { ...hit, playerName: p.name };
      const roleLabel = p.role ? ROLES[p.role].name : 'Misafir';
      return {
        playerName: p.name,
        tag: roleLabel,
        line: `${describeAvatar(p.avatar)} olarak bu geceye damgasını vurdu!`,
      };
    });

    return {
      editionDate: '1 Ocak 2027 • Yılbaşı Özel Sayısı',
      headline,
      subheadline: subheadline || (room.winReason ?? 'Unutulmaz bir yılbaşı gecesi!'),
      story,
      playerRoasts,
      generatedByAi: true,
    };
  } catch (err) {
    console.warn('AI Köy Gazetesi hatası:', err instanceof Error ? err.message : err);
    return fallbackNewspaper(room);
  }
}
