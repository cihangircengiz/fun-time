import crypto from 'crypto';
import type { BuzzerCatalogItem, BuzzerQuestionType } from '../shared/types';

export interface MusicPreviewLookupResult {
  previewUrl: string;
  artworkUrl?: string;
  artistName: string;
  trackName: string;
  genre?: string;
  source: 'itunes' | 'deezer';
}

export type MusicPreviewLookupFn = (query: string) => Promise<MusicPreviewLookupResult | null>;

export interface AiGeneratedBuzzerItem extends BuzzerCatalogItem {
  mediaVerifiedAs: 'studio_preview' | 'youtube_verified' | 'text_only';
}

export interface AiGenerateResult {
  items: AiGeneratedBuzzerItem[];
  model: string;
  stats: {
    requested: number;
    generated: number;
    studioCount: number;
    youtubeCount: number;
    textOnlyCount: number;
  };
}

interface RawAiItem {
  title?: string;
  year?: number;
  type?: string;
  hint?: string;
  musicQuery?: string;
  youtubeSearchQuery?: string;
  introText?: string;
  tags?: string[];
}

const DEFAULT_BASE_URL = 'https://integrate.api.nvidia.com/v1';
const DEFAULT_MODEL = 'nvidia/nemotron-3.5-super-vl-120b-a12b';

function normalizeTr(input: string): string {
  return input
    .toLocaleLowerCase('tr-TR')
    .replace(/ç/g, 'c')
    .replace(/ğ/g, 'g')
    .replace(/ı/g, 'i')
    .replace(/ö/g, 'o')
    .replace(/ş/g, 's')
    .replace(/ü/g, 'u')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function isGenreCompatible(topic: string, itunesGenre?: string): boolean {
  if (!itunesGenre) return true;
  const t = normalizeTr(topic);
  const g = normalizeTr(itunesGenre);

  if (/\b(rock|metal|punk|anadolu rock)\b/.test(t)) {
    if (/(hip hop|rap|trap|electronic|dance|classical|jazz)/.test(g)) return false;
  }
  if (/\b(rap|hip hop|trap)\b/.test(t)) {
    if (/(rock|metal|classical|arabesque|folk|jazz)/.test(g)) return false;
  }
  if (/\b(arabesk|fantezi)\b/.test(t)) {
    if (/(hip hop|rap|rock|metal|electronic|dance|pop)/.test(g)) return false;
  }
  if (/\b(pop)\b/.test(t) && !/\b(rock|rap)\b/.test(t)) {
    if (/(hip hop|rap|metal|classical)/.test(g)) return false;
  }
  return true;
}

function isGoodYouTubeTitleMatch(
  expectedTitle: string,
  oembedTitle: string,
  oembedAuthor: string,
): boolean {
  const stop = new Set([
    'the', 'and', 'feat', 'ft', 'official', 'video', 'audio', 'klip', 'hd',
    'lyrics', 'sozleri', 'sahne', 'sahnesi', 'replik', 'replikleri', 'bir', 've', 'ile',
  ]);
  const hay = normalizeTr(`${oembedTitle} ${oembedAuthor}`);
  const titleNorm = normalizeTr(oembedTitle);
  if (!titleNorm) return false;

  // "Sanatçı - Şarkı" formatındaysa iki tarafı ayrı kontrol et
  const dashParts = expectedTitle.split(/\s*[-–—]\s*/);
  if (dashParts.length >= 2) {
    const leftTokens = normalizeTr(dashParts[0])
      .split(' ')
      .filter((w) => w.length >= 2 && !stop.has(w));
    const rightTokens = normalizeTr(dashParts.slice(1).join(' '))
      .split(' ')
      .filter((w) => w.length >= 2 && !stop.has(w));

    const leftHit = leftTokens.length === 0 || leftTokens.some((w) => hay.includes(w));
    const rightHits = rightTokens.filter((w) => titleNorm.includes(w));
    const rightOk =
      rightTokens.length === 0 ||
      (rightHits.length > 0 && rightHits.length / rightTokens.length >= 0.5);
    return leftHit && rightOk;
  }

  const tokens = normalizeTr(expectedTitle)
    .split(' ')
    .filter((w) => w.length >= 3 && !stop.has(w));
  if (tokens.length === 0) return true;
  const hits = tokens.filter((w) => hay.includes(w));
  return hits.length > 0 && hits.length / tokens.length >= 0.5;
}

async function searchEmbeddableYouTubeIds(
  query: string,
  expectedTitle: string,
  maxIds = 2,
): Promise<string[]> {
  const q = query.trim();
  if (!q) return [];
  try {
    const url = `https://www.youtube.com/results?search_query=${encodeURIComponent(q)}&hl=tr&gl=TR`;
    const r = await fetch(url, {
      headers: {
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
        'Accept-Language': 'tr-TR,tr;q=0.9,en;q=0.5',
      },
    });
    if (!r.ok) return [];
    const html = await r.text();
    const seen = new Set<string>();
    const candidates: string[] = [];
    const regex = /"videoId":"([a-zA-Z0-9_-]{11})"/g;
    let m: RegExpExecArray | null;
    while ((m = regex.exec(html)) !== null && candidates.length < 8) {
      const id = m[1];
      if (!seen.has(id)) {
        seen.add(id);
        candidates.push(id);
      }
    }

    const verified: string[] = [];
    for (const id of candidates) {
      if (verified.length >= maxIds) break;
      try {
        const oembed = await fetch(
          `https://www.youtube.com/oembed?url=${encodeURIComponent(
            `https://www.youtube.com/watch?v=${id}`,
          )}&format=json`,
        );
        if (!oembed.ok) continue;
        const meta = (await oembed.json()) as { title?: string; author_name?: string };
        const ytTitle = meta.title ?? '';
        const ytAuthor = meta.author_name ?? '';
        if (!isGoodYouTubeTitleMatch(expectedTitle, ytTitle, ytAuthor)) {
          console.warn(
            `[ai-buzzer] YouTube RED (alakasız): "${expectedTitle}" != "${ytTitle}" (${ytAuthor})`,
          );
          continue;
        }
        verified.push(id);
      } catch {
        // sonraki adayı dene
      }
    }
    return verified;
  } catch {
    return [];
  }
}

function extractJsonArray(rawText: string): RawAiItem[] {
  const cleaned = rawText
    .replace(/```json\s*/gi, '')
    .replace(/```\s*/g, '')
    .trim();

  // 1. Doğrudan dizi veya { items: [...] } nesnesi dene
  try {
    const parsed = JSON.parse(cleaned) as RawAiItem[] | { items?: RawAiItem[] };
    if (Array.isArray(parsed)) return parsed;
    if (parsed && Array.isArray(parsed.items)) return parsed.items;
  } catch {
    // devam
  }

  // 2. İlk [ ... ] bloğunu ayıkla (sondaki olası trailing comma'ları temizle)
  const start = cleaned.indexOf('[');
  const end = cleaned.lastIndexOf(']');
  if (start !== -1 && end > start) {
    const slice = cleaned
      .slice(start, end + 1)
      .replace(/,\s*([}\]])/g, '$1');
    try {
      const parsed = JSON.parse(slice) as RawAiItem[];
      if (Array.isArray(parsed)) return parsed;
    } catch {
      // 3. Kısmi kurtarma: tamamlanmış tek tek {...} objelerini kurtar
    }
  }

  // 3. Kısmi JSON kurtarma (kesilmiş yanıt olsa bile tamamlanmış öğeleri al)
  const recovered: RawAiItem[] = [];
  const objMatches = cleaned.match(/\{[^{}]*"title"\s*:[^{}]*\}/g);
  if (objMatches) {
    for (const chunk of objMatches) {
      try {
        const obj = JSON.parse(chunk.replace(/,\s*}/g, '}')) as RawAiItem;
        if (obj && typeof obj.title === 'string' && obj.title.trim()) {
          recovered.push(obj);
        }
      } catch {
        // bozuk tekil objeyi atla
      }
    }
  }
  if (recovered.length > 0) return recovered;

  throw new Error('AI çıktısından geçerli JSON listesi okunamadı.');
}

async function runWithConcurrency<T, R>(
  list: T[],
  limit: number,
  worker: (item: T, idx: number) => Promise<R>,
): Promise<R[]> {
  const results = new Array<R>(list.length);
  let cursor = 0;
  const runners = Array.from({ length: Math.min(limit, list.length) }, async () => {
    while (cursor < list.length) {
      const idx = cursor++;
      results[idx] = await worker(list[idx], idx);
    }
  });
  await Promise.all(runners);
  return results;
}

export async function generateAiBuzzerList(
  params: {
    topic: string;
    count: number;
    contentType: 'mixed' | 'music' | 'film';
  },
  lookupMusicPreview: MusicPreviewLookupFn,
): Promise<AiGenerateResult> {
  const apiKey = (process.env.NVIDIA_API_KEY || '').trim();
  if (!apiKey) {
    throw new Error('Sunucuda NVIDIA_API_KEY tanımlı değil (.env dosyasını kontrol et).');
  }

  const baseUrl = (process.env.NVIDIA_BASE_URL || DEFAULT_BASE_URL).replace(/\/$/, '');
  const model = (process.env.NVIDIA_VISION_MODEL || DEFAULT_MODEL).trim();
  const requestedCount = Math.max(3, Math.min(20, Math.round(params.count || 8)));
  const askCount = Math.min(24, requestedCount + 5);

  const typeInstruction =
    params.contentType === 'music'
      ? 'Tüm öğeler type="music" (şarkı) olsun ve her birinde iTunes/Deezer\'da kolayca bulunacak temiz "Sanatçı ŞarkıAdı" formatında musicQuery bulunsun.'
      : params.contentType === 'film'
        ? 'Tüm öğeler type="quote" (film/dizi repliği) veya type="scene" (ikonik sahne/magazin/dizi jeneriği) olsun; her birinde youtubeSearchQuery ve kısa eğlenceli introText bulunsun.'
        : 'Konuya en uygun şekilde type="music", "quote" veya "scene" karışık üret. Müzik/şarkı/dizi müziği olanlarda mutlaka temiz musicQuery ver; film/replik/magazin olanlarda mutlaka youtubeSearchQuery ve introText ver.';

  const systemPrompt = [
    'Sen Türkiye\'de oynanan bir yerel parti oyunu (Buzzer Arena) için soru kataloğu üreten müzik ve kültür uzmanısın.',
    'Sadece geçerli bir JSON dizisi döndür. Açıklama, markdown veya ekstra metin YAZMA.',
    'Her eleman şu şemada olmalı:',
    '{"title":"Sanatçı - Gerçek Şarkı veya Film/Sahne Adı","year":1998,"type":"music|quote|scene","hint":"Spoiler vermeyen kısa eğlenceli Türkçe ipucu","musicQuery":"Sanatçı ŞarkıAdı (sadece müzikse)","youtubeSearchQuery":"YouTube arama sorgusu","introText":"Varsa ikonik kısa replik (en fazla 1 cümle)","tags":["Etiket1","Etiket2"]}',
    'KESİN KURALLAR:',
    '- SADECE istenen kategoriye/türe %100 uyan eserler seç! Başka müzik türünden sanatçı ASLA karıştırma:',
    '  * Rock / 2000\'ler Rock: Duman, Mor ve Ötesi, maNga, Şebnem Ferah, Teoman, Athena, Kurban, Yüksek Sadakat, Gripin, Seksendört, Pinhani, Hayko Cepkin, Pentagram, Redd, MVÖ (ASLA rap/pop koyma!).',
    '  * Anadolu Rock: Barış Manço, Cem Karaca, Erkin Koray, Moğollar, Edip Akbayram, Selda Bağcan, Fikret Kızılok, Haluk Levent, Kıraç.',
    '  * Türkçe Rap: Ceza, Sagopa Kajmer, Ezhel, Ben Fero, Gazapizm, Şanışer, Norm Ender, Cartel, Fuat Ergin, Mode XL, Şehinşah, Uzi, Lvbel C5.',
    '  * Arabesk & Fantezi: Müslüm Gürses, Ferdi Tayfur, Orhan Gencebay, İbrahim Tatlıses, Bergen, Kibariye, Güllü, Ebru Gündeş, Cengiz Kurtoğlu, Yıldız Tilbe, Azer Bülbül, Ümit Besen.',
    '- Şarkı adını ASLA uydurma! Yalnızca Apple Music / Spotify / YouTube\'da kesinlikle bulunan en meşhur orijinal hitleri yaz.',
    '- Aynı sanatçıyı veya filmi tekrar etme.',
    '- YouTube video ID UYDURMA, sadece arama sorgusu (youtubeSearchQuery) ve müzik sorgusu (musicQuery) ver.',
    `- ${typeInstruction}`,
  ].join('\n');

  const userPrompt = `Kategori / Konu: "${params.topic.trim()}"\nİstenen adet: ${askCount}\nLütfen ${askCount} adet benzersiz öğeyi SADECE JSON dizisi olarak döndür.`;

  console.log(`[ai-buzzer] NVIDIA NIM isteği: topic="${params.topic}" count=${requestedCount} model=${model} (thinking=off)`);

  let rawItems: RawAiItem[] = [];
  let lastErr: Error | null = null;
  for (let attempt = 1; attempt <= 2; attempt += 1) {
    try {
      const response = await fetch(`${baseUrl}/chat/completions`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          model,
          messages: [
            { role: 'system', content: systemPrompt },
            { role: 'user', content: userPrompt },
          ],
          temperature: attempt === 1 ? 0.45 : 0.25,
          max_tokens: 4096,
          chat_template_kwargs: { enable_thinking: false },
        }),
      });

      if (!response.ok) {
        const errText = await response.text().catch(() => '');
        throw new Error(`NVIDIA NIM HTTP ${response.status}: ${errText.slice(0, 180)}`);
      }

      const payload = (await response.json()) as {
        choices?: Array<{ message?: { content?: string | null }; finish_reason?: string }>;
      };
      const content = payload.choices?.[0]?.message?.content;
      if (!content) {
        throw new Error('NVIDIA NIM boş yanıt döndürdü.');
      }

      rawItems = extractJsonArray(content);
      if (rawItems.length > 0) {
        lastErr = null;
        break;
      }
      throw new Error('AI boş liste döndürdü.');
    } catch (err) {
      lastErr = err instanceof Error ? err : new Error(String(err));
      console.warn(`[ai-buzzer] Deneme ${attempt} başarısız: ${lastErr.message}`);
    }
  }

  if (lastErr || rawItems.length === 0) {
    throw lastErr ?? new Error('AI listesi oluşturulamadı.');
  }
  const deduped: RawAiItem[] = [];
  const seenTitles = new Set<string>();
  for (const item of rawItems) {
    const title = (item.title ?? '').trim();
    if (!title) continue;
    const key = title.toLowerCase();
    if (seenTitles.has(key)) continue;
    seenTitles.add(key);
    deduped.push(item);
  }

  const verifiedAll = await runWithConcurrency(deduped, 4, async (raw): Promise<AiGeneratedBuzzerItem> => {
    const type: BuzzerQuestionType =
      raw.type === 'quote' || raw.type === 'scene' ? raw.type : 'music';
    const title = (raw.title ?? 'Bilinmeyen').trim().slice(0, 84);
    const year =
      typeof raw.year === 'number' && raw.year > 1920 && raw.year <= 2030
        ? Math.round(raw.year)
        : new Date().getFullYear();
    const hint = (raw.hint ?? 'AI tarafından oluşturulan soru!').trim().slice(0, 140);
    const musicQuery = (raw.musicQuery ?? (type === 'music' ? title.replace(/\s*-\s*/g, ' ') : '')).trim();
    const ytSearch = (raw.youtubeSearchQuery ?? title).trim();
    const introText = raw.introText ? raw.introText.trim().slice(0, 140) : undefined;
    const rawTags = Array.isArray(raw.tags)
      ? raw.tags.map((t) => String(t).trim()).filter(Boolean).slice(0, 2)
      : [];
    const tags = ['AI', ...rawTags];

    let verifiedMusicQuery: string | undefined;
    let verifiedYtIds: string[] = [];
    let mediaVerifiedAs: AiGeneratedBuzzerItem['mediaVerifiedAs'] = 'text_only';

    // 1. Önce müzik / stüdyo önizleme doğrulaması (Apple Music TR / Deezer + Tür kontrolü!)
    let resolvedTitle = title;
    let genreRejected = false;
    if (musicQuery) {
      const preview = await lookupMusicPreview(musicQuery);
      if (preview) {
        if (isGenreCompatible(params.topic, preview.genre)) {
          verifiedMusicQuery = musicQuery;
          mediaVerifiedAs = 'studio_preview';
          // Çalan gerçek stüdyo kaydıyla cevap kartının %100 eşleşmesi için resmi sanatçı/şarkı adını kullan
          if (preview.artistName && preview.trackName) {
            resolvedTitle = `${preview.artistName} - ${preview.trackName}`.slice(0, 84);
          }
        } else {
          genreRejected = true;
          console.warn(
            `[ai-buzzer] Tür uyumsuzluğu RED: "${title}" -> Apple Music türü "${preview.genre}" (istenen: "${params.topic}")`,
          );
        }
      }
    }

    // 2. Stüdyo önizleme yoksa (ve tür reddedilmediyse) canlı YouTube arama + oEmbed BAŞLIK doğrulaması
    if (!genreRejected && mediaVerifiedAs !== 'studio_preview' && ytSearch) {
      verifiedYtIds = await searchEmbeddableYouTubeIds(ytSearch, title, 2);
      if (verifiedYtIds.length > 0) {
        mediaVerifiedAs = 'youtube_verified';
        console.log(`[ai-buzzer] YouTube OK: "${ytSearch}" -> ${verifiedYtIds.join(', ')}`);
      } else {
        console.warn(`[ai-buzzer] YouTube doğrulanmış eşleşme yok: "${ytSearch}"`);
      }
    }

    return {
      id: `ai-${crypto.randomUUID().slice(0, 8)}`,
      type,
      title: resolvedTitle,
      year,
      hint,
      musicQuery: verifiedMusicQuery,
      youtubeId: verifiedYtIds[0],
      backupYoutubeIds: verifiedYtIds.length > 1 ? verifiedYtIds.slice(1) : undefined,
      youtubeStartSec: type === 'music' ? 15 : 3,
      youtubeIntroSec: 7,
      youtubeEndSec: type === 'music' ? 45 : 33,
      introText,
      isCustom: true,
      posterEmoji: type === 'music' ? '🎵' : type === 'quote' ? '🎬' : '✨',
      tags,
      mediaVerifiedAs,
    };
  });

  // Sadece Apple Music/Deezer veya başlığı doğrulanmış YouTube kaynağı bulunanları al!
  const verifiedOnly = verifiedAll.filter((item) => item.mediaVerifiedAs !== 'text_only');
  const sorted = [...verifiedOnly].sort((a, b) => {
    const rank = (m: AiGeneratedBuzzerItem['mediaVerifiedAs']) =>
      m === 'studio_preview' ? 0 : m === 'youtube_verified' ? 1 : 2;
    return rank(a.mediaVerifiedAs) - rank(b.mediaVerifiedAs);
  });
  const finalItems = sorted.slice(0, requestedCount);

  const studioCount = finalItems.filter((i) => i.mediaVerifiedAs === 'studio_preview').length;
  const youtubeCount = finalItems.filter((i) => i.mediaVerifiedAs === 'youtube_verified').length;
  const textOnlyCount = finalItems.filter((i) => i.mediaVerifiedAs === 'text_only').length;

  console.log(
    `[ai-buzzer] Tamamlandı: ${finalItems.length} öğe (Stüdyo: ${studioCount}, YouTube: ${youtubeCount}, Metin: ${textOnlyCount})`,
  );

  return {
    items: finalItems,
    model,
    stats: {
      requested: requestedCount,
      generated: finalItems.length,
      studioCount,
      youtubeCount,
      textOnlyCount,
    },
  };
}
