export const PRIMARY_TEXT_MODEL = 'nvidia/nemotron-3.5-super-vl-120b-a12b';
export const FALLBACK_TEXT_MODEL = 'nvidia/nemotron-3.5-lightning-30b-a3b';

const CIRCUIT_FAIL_THRESHOLD = 3;
const CIRCUIT_OPEN_MS = 60 * 1000;

let consecutiveFailures = 0;
let circuitOpenUntil = 0;

export function resetAiPartyCircuit() {
  consecutiveFailures = 0;
  circuitOpenUntil = 0;
}

export function getAiPartyStatus() {
  return {
    primaryModel: PRIMARY_TEXT_MODEL,
    fallbackModel: FALLBACK_TEXT_MODEL,
    consecutiveFailures,
    circuitOpen: Date.now() < circuitOpenUntil,
    circuitOpenUntil,
  };
}

function recordSuccess() {
  consecutiveFailures = 0;
  circuitOpenUntil = 0;
}

function recordFailure(hardTrip = false) {
  consecutiveFailures += 1;
  if (hardTrip || consecutiveFailures >= CIRCUIT_FAIL_THRESHOLD) {
    circuitOpenUntil = Date.now() + CIRCUIT_OPEN_MS;
    console.warn(`[ai-party] Devre kesici açıldı (3 dk yerel yedeğe geçildi, hata=${consecutiveFailures}).`);
  }
}

const REFUSAL_PATTERNS = [
  /üzgünüm/i,
  /yapay zek[aâ] olarak/i,
  /bir yapay zeka/i,
  /bu isteği/i,
  /as an ai/i,
  /i cannot/i,
  /i'm sorry/i,
  /sorry,\s*i/i,
];

export function sanitizeTurkishLine(raw, maxLen = 140) {
  if (typeof raw !== 'string') return '';
  let text = raw
    .replace(/<think>[\s\S]*?<\/think>/gi, '')
    .replace(/```[\s\S]*?```/g, '')
    .replace(/[\r\n]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  // Strip wrapping quotes
  text = text.replace(/^["'“”‘’]+|["'“”‘’]+$/g, '').trim();
  if (text.length < 4) return '';
  if (REFUSAL_PATTERNS.some((re) => re.test(text))) return '';

  if (text.length > maxLen) {
    const cut = text.slice(0, maxLen);
    const lastSpace = cut.lastIndexOf(' ');
    text = (lastSpace > maxLen * 0.6 ? cut.slice(0, lastSpace) : cut).replace(/[,;:\s]+$/, '').trim();
    if (!/[.!?…]$/.test(text)) text += '…';
  }
  return text;
}

function extractJsonObject(raw) {
  if (typeof raw !== 'string') return null;
  const cleaned = raw.replace(/<think>[\s\S]*?<\/think>/gi, '').trim();
  const start = cleaned.indexOf('{');
  const end = cleaned.lastIndexOf('}');
  if (start === -1 || end <= start) return null;
  try {
    const parsed = JSON.parse(cleaned.slice(start, end + 1));
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

async function callNimChat({
  system,
  user,
  maxTokens = 100,
  temperature = 0.8,
  timeoutMs = 3500,
  aiConfig,
  fetchImpl = fetch,
}) {
  const apiKey = String(aiConfig?.apiKey || '').trim();
  if (!apiKey) return null;
  if (Date.now() < circuitOpenUntil) return null;

  const baseUrl = String(aiConfig?.baseUrl || 'https://integrate.api.nvidia.com/v1')
    .trim()
    .replace(/\/+$/, '');
  const endpoint = `${baseUrl}/chat/completions`;
  const startedAt = Date.now();
  const models = [PRIMARY_TEXT_MODEL, FALLBACK_TEXT_MODEL];

  for (let i = 0; i < models.length; i++) {
    const model = models[i];
    const remainingMs = timeoutMs - (Date.now() - startedAt);
    if (remainingMs < 700) break;

    try {
      const res = await fetchImpl(endpoint, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          model,
          messages: [
            { role: 'system', content: system },
            { role: 'user', content: user },
          ],
          temperature,
          max_tokens: maxTokens,
          chat_template_kwargs: { enable_thinking: false },
        }),
        signal: AbortSignal.timeout(remainingMs),
      });

      if (!res.ok) {
        const hardTrip = [401, 403].includes(res.status);
        recordFailure(hardTrip);
        if (hardTrip) return null;
        continue;
      }

      const data = await res.json();
      const content = data?.choices?.[0]?.message?.content;
      if (typeof content === 'string' && content.trim()) {
        recordSuccess();
        return content;
      }
      recordFailure(false);
    } catch (err) {
      console.warn(`[ai-party] ${model} atlandı: ${err?.message || 'hata'}`);
      recordFailure(false);
    }
  }
  return null;
}

export async function generateAiRhymesBatch({
  numbers = [],
  playerNames = [],
  aiConfig,
  fetchImpl = fetch,
}) {
  const cleanNums = [...new Set(numbers.map(Number).filter((n) => Number.isInteger(n) && n >= 1 && n <= 90))];
  if (cleanNums.length === 0 || !aiConfig?.apiKey) return {};

  const names = [...new Set(playerNames.map((n) => String(n || '').trim()).filter(Boolean))].slice(0, 8);
  const nameHint = names.length > 0 ? `Masadaki oyuncular: ${names.join(', ')}. ` : '';

  const raw = await callNimChat({
    system:
      'Sen çok eğlenceli, zeki ve doğal Türkçe konuşan bir yılbaşı tombala sunucususun. Sadece geçerli JSON objesi döndür, açıklama veya markdown yazma. Her tekerleme en fazla 8 kelime olsun, her cümlede "şans" kelimesini tekrarlama.',
    user: `${nameHint}Şu sayılar için birbirinden farklı, taze, yılbaşı ruhlu ve hafif esprili Türkçe tombala tekerlemeleri yaz: [${cleanNums.join(', ')}]. Ara sıra oyuncu adlarına tatlı göndermeler yapabilirsin. Format: {"7":"...","21":"..."}`,
    maxTokens: Math.min(720, cleanNums.length * 42 + 80),
    temperature: 0.85,
    timeoutMs: 7500,
    aiConfig,
    fetchImpl,
  });

  const parsed = extractJsonObject(raw);
  if (!parsed) return {};

  const out = {};
  for (const n of cleanNums) {
    const line = sanitizeTurkishLine(parsed[String(n)], 90);
    if (line) out[n] = line;
  }
  return out;
}

export async function generateAiCommentary({
  context,
  fallbackText = '',
  aiConfig,
  fetchImpl = fetch,
}) {
  if (!context || !aiConfig?.apiKey) {
    return { text: fallbackText, isAi: false };
  }

  const parts = [`Çekilen sayı: ${context.drawnNumber} (${context.drawnCount}. çekim)`];
  if (context.kind) parts.push(`Olay: ${context.kind}`);
  if (context.subjectName) parts.push(`Odak oyuncu: ${context.subjectName}`);
  if (context.subjectDetail) parts.push(`Detay: ${context.subjectDetail}`);
  if (Array.isArray(context.waiters) && context.waiters.length > 0) {
    parts.push(`Tombalaya 1 kalanlar: ${context.waiters.slice(0, 4).join(', ')}`);
  }
  if (context.kasaLeader) parts.push(`Kasa lideri: ${context.kasaLeader}`);
  if (context.kasaSponsor) parts.push(`Kasanın sponsoru: ${context.kasaSponsor}`);

  const raw = await callNimChat({
    system:
      'Sen neşeli, esprili, kibar ve akıcı Türkçe konuşan canlı bir yılbaşı tombala maç spikerisin. Sadece 1 kısa ve komik cümle yaz (en fazla 16 kelime). Tırnak, emoji yığını veya açıklama ekleme.',
    user: `Mevcut durum:\n${parts.join('\n')}\nCanlı spiker yorumu yaz:`,
    maxTokens: 95,
    temperature: 0.8,
    timeoutMs: 3200,
    aiConfig,
    fetchImpl,
  });

  const text = sanitizeTurkishLine(raw, 145);
  if (!text) return { text: fallbackText, isAi: false };
  return { text, isAi: true };
}

function pickFrom(list) {
  return list[Math.floor(Math.random() * list.length)];
}

export function buildFallbackRoast({ senderName, targetName, targetContext = {} }) {
  const { matchedCount = 0, drawnCount = 0, oneAwayFrom = null, kasaNet = 0 } = targetContext;
  if (oneAwayFrom) {
    return pickFrom([
      `${targetName}, o son sayı gelirse masa alkıştan yıkılacak, ${senderName} bile nefesini tuttu!`,
      `${targetName} bir sayıda kaldı, torba resmen seninle dalga geçiyor!`,
    ]);
  }
  if (drawnCount >= 8 && matchedCount <= 2) {
    return pickFrom([
      `${targetName}, kartın hâlâ kış uykusunda; ${drawnCount} çekimde ${matchedCount} sayı da sanat eseri!`,
      `${targetName}, sayılar seni görünce torbanın dibine saklanıyor galiba!`,
    ]);
  }
  if (kasaNet < 0) {
    return pickFrom([
      `${targetName}, kasaya hediye paketleri hazırlıyorsun resmen, yılbaşı sponsorumuz sensin!`,
      `${targetName}, bu hızla gecenin finans müdürü ilan edileceksin!`,
    ]);
  }
  if (kasaNet > 0) {
    return pickFrom([
      `${targetName}, kasanın tadını çıkar; ${senderName} tahtına göz dikti haberin olsun!`,
      `${targetName}, torbayla gizli anlaşma mı yaptın, bu şans nereden geliyor?`,
    ]);
  }
  return pickFrom([
    `${targetName}, yeni yılda bol şans ama bu elde ${senderName} daha iddialı!`,
    `${targetName}, gözlerin karttan ayrılmasın; ${senderName} geliyor!`,
    `${targetName}, biraz daha konsantre ol, torbadan senin sayılar az sonra çıkacak!`,
  ]);
}

export async function generateAiRoast({
  senderName,
  targetName,
  targetContext = {},
  aiConfig,
  fetchImpl = fetch,
}) {
  const isBotTarget = /\s*\(Bot\)\s*$/i.test(String(targetName || ''));
  const cleanTarget = String(targetName || '').replace(/\s*\(Bot\)\s*$/i, '').trim() || targetName;
  const fallback = buildFallbackRoast({ senderName, targetName: cleanTarget, targetContext });
  if (!aiConfig?.apiKey) return { text: fallback, isAi: false };

  const details = [];
  if (isBotTarget) {
    details.push('hedef yapay zekâ bot oyuncu');
  }
  if (Number.isFinite(targetContext.drawnCount) && targetContext.drawnCount > 0) {
    details.push(`şu ana kadar ${targetContext.drawnCount} sayı çekildi ve kartında sadece ${targetContext.matchedCount || 0} sayı eşleşti`);
  }
  if (targetContext.oneAwayFrom) details.push('hedef 1 sayıda bekliyor');
  if (Number(targetContext.kasaNet || 0) !== 0) {
    const net = Math.round(Number(targetContext.kasaNet));
    details.push(`kasa durumu: ${net > 0 ? `+${net}` : net} TL`);
  }
  if (Number(targetContext.snowballsThrown || 0) > 0) {
    details.push(`${targetContext.snowballsThrown} kartopu attı`);
  }
  if (Number(targetContext.nearMisses || 0) > 0) {
    details.push(`${targetContext.nearMisses} kez tombala 1 kaldıda kaybetti`);
  }

  const raw = await callNimChat({
    system:
      'Sen yılbaşı tombala gecesinde arkadaşlar arasında tatlı-komik, neşeli, asla kırıcı olmayan Türkçe espriler yapan sunucusun. Sadece 1 kısa ve doğal cümle yaz (en fazla 14 kelime). Tırnak, açıklama, rakam oranı veya hashtag yazma.',
    user: `Sataşan: ${senderName}. Hedef: ${cleanTarget}. Bilgi: ${details.join(', ') || 'yeni el başladı'}. Tatlı-komik bir yılbaşı sataşması yaz:`,
    maxTokens: 95,
    temperature: 0.88,
    timeoutMs: 4500,
    aiConfig,
    fetchImpl,
  });

  const text = sanitizeTurkishLine(raw, 135);
  if (!text) return { text: fallback, isAi: false };
  return { text, isAi: true };
}
