import sharp from 'sharp';
import type { PhotoComedyResult, PhotoStyleId } from '@fun-time/shared';
import { getAiConfig, isCloudflareQuotaError, shouldDisableThinking } from './ai.ts';

export const VALID_PHOTO_STYLES = new Set<PhotoStyleId>([
  'classic',
  'magazine',
  'wanted',
  'meme',
  'movie',
  'roast',
]);

const CIRCUIT_COOLDOWN_MS = 5 * 60 * 1000;
const CF_QUOTA_COOLDOWN_MS = 60 * 60 * 1000;
let cfConsecutiveFailures = 0;
let cfDisabledUntil = 0;
let nvConsecutiveFailures = 0;
let nvDisabledUntil = 0;

export function resetPhotoComedyForTests(): void {
  cfConsecutiveFailures = 0;
  cfDisabledUntil = 0;
  nvConsecutiveFailures = 0;
  nvDisabledUntil = 0;
}

export function normalizePhotoStyle(raw: unknown): PhotoStyleId {
  const s = String(raw || '').trim().toLowerCase() as PhotoStyleId;
  return VALID_PHOTO_STYLES.has(s) ? s : 'classic';
}

function clampText(raw: unknown, maxLen: number): string {
  return String(raw || '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLen);
}

function extractJsonObject(text: string): Record<string, unknown> | null {
  if (!text) return null;
  const cleaned = text
    .replace(/```json\s*/gi, '')
    .replace(/```\s*/g, '')
    .trim();
  try {
    return JSON.parse(cleaned) as Record<string, unknown>;
  } catch {
    const start = cleaned.indexOf('{');
    const end = cleaned.lastIndexOf('}');
    if (start === -1 || end <= start) return null;
    try {
      return JSON.parse(cleaned.slice(start, end + 1)) as Record<string, unknown>;
    } catch {
      return null;
    }
  }
}

function pickRandom<T>(items: T[]): T {
  return items[Math.floor(Math.random() * items.length)];
}

function buildFallbackComedy(style: PhotoStyleId, playerName: string): PhotoComedyResult {
  const name = clampText(playerName, 24) || 'Misafir';

  const pool: Record<Exclude<PhotoStyleId, 'classic'>, Array<Omit<PhotoComedyResult, 'style' | 'usedAi'>>> = {
    magazine: [
      {
        badgeText: 'FLAŞ MAGAZİN',
        topText: 'ŞOK İTİRAF!',
        bottomText: `${name} parti masasında objektiflere yakalandı!`,
        voiceLine: `Flaş magazin! ${name} parti masasında objektiflere yakalandı, kulisler çalkalanıyor!`,
      },
      {
        badgeText: 'SON DAKİKA',
        topText: 'GECENİN OLAYI',
        bottomText: `${name} bu pozla magazin gündemini salladı!`,
        voiceLine: `Son dakika! ${name} bu efsane pozla yılın magazin bombasını patlattı!`,
      },
      {
        badgeText: 'ÖZEL HABER',
        topText: 'KULİS SIZINTISI',
        bottomText: `${name} gizli zafer stratejisini ifşa etti!`,
        voiceLine: `Özel haber! ${name} zafer pozunu şimdiden verdi, rakipler şokta!`,
      },
    ],
    wanted: [
      {
        badgeText: 'ÖDÜL: 1.000.000 ÇEKİRDEK',
        topText: 'ARANİYOR',
        bottomText: `${name} — Suçu: Masadaki en iddialı bakışı atmak`,
        voiceLine: `Dikkat! ${name} aranıyor! Suçu: masadaki en iddialı bakışı atıp herkesi güldürmek!`,
      },
      {
        badgeText: 'ÖDÜL: 5 KASE KURUYEMİŞ',
        topText: 'ARANİYOR',
        bottomText: `${name} — Suçu: Aşırı özgüvenli parti pozu`,
        voiceLine: `Aranıyor! ${name} aşırı özgüvenli parti pozu vermekten ödüle bağlandı!`,
      },
      {
        badgeText: 'ÖDÜL: İLK ÇAY TURU',
        topText: 'ARANİYOR',
        bottomText: `${name} — Suçu: Kamerayı görünce şekilden şekle girmek`,
        voiceLine: `Wanted! ${name} kamerayı görünce şekilden şekle girmekten aranıyor!`,
      },
    ],
    meme: [
      {
        badgeText: 'GÜNÜN MEME',
        topText: 'BEN PARTİDE SADECE İZLERİM',
        bottomText: `5 DAKİKA SONRA ${name.toLocaleUpperCase('tr-TR')}:`,
        voiceLine: `Ben partide sadece izlerim dedikten beş dakika sonra ${name}!`,
      },
      {
        badgeText: 'PARTİ MODU',
        topText: 'KAZANACAĞIMA EMİNİM',
        bottomText: 'AMA KURALI HALA OKUMADIM',
        voiceLine: `${name} kazanmaya kesin emin ama kuralları hala okumadı!`,
      },
      {
        badgeText: 'EFSANE AN',
        topText: 'PAZARTESİ SABAHI SENDROMU YOK',
        bottomText: `${name.toLocaleUpperCase('tr-TR')} TAM GAZ PARTİDE`,
        voiceLine: `Pazartesi sendromu iptal, ${name} tam gaz parti modunda!`,
      },
    ],
    movie: [
      {
        badgeText: 'YAKINDA SİNEMALARDA',
        topText: 'SON PARTİ BÜKÜCÜ',
        bottomText: `Başrolde ${name} · Bir kahkaha bin gerilime bedel!`,
        voiceLine: `Yakında sinemalarda! Başrolde ${name}: Son Parti Bükücü!`,
      },
      {
        badgeText: 'OSCAR ADAYI',
        topText: 'GECEYİ KURTARANLAR',
        bottomText: `${name} sunar · Gözyaşı yok, sadece kahkaha!`,
        voiceLine: `Oscar adayı! ${name} sunar: Geceyi Kurtaranlar!`,
      },
      {
        badgeText: 'TÜM SALONLARDA',
        topText: 'KRİZ MASASI 2027',
        bottomText: `${name} ile durdurulamaz bir macera!`,
        voiceLine: `Tüm salonlarda! ${name} başrolde: Kriz Masası!`,
      },
    ],
    roast: [
      {
        badgeText: 'AI ROAST 🔥',
        topText: 'DÜRÜST OLALIM',
        bottomText: `${name} bu pozla kazanacağına telefonunu şarj etse iyiydi!`,
        voiceLine: `Mini bir takılma! ${name} bu pozla kazanacağına telefonunu şarj etseydi keşke!`,
      },
      {
        badgeText: 'AI ROAST 🔥',
        topText: 'JÜRİ KARARI',
        bottomText: `${name} için karizma 10/10, şans şimdilik şüpheli!`,
        voiceLine: `Jüri kararı! ${name} karizmadan on puan aldı ama şansı hala şüpheli!`,
      },
      {
        badgeText: 'AI ROAST 🔥',
        topText: 'KAMERA KONUŞTU',
        bottomText: `${name} o kadar iddialı baktı ki Wi-Fi bile korkup hızlandı!`,
        voiceLine: `${name} kameraya o kadar iddialı baktı ki evdeki Wi-Fi bile korkup hızlandı!`,
      },
    ],
  };

  if (style === 'classic') {
    return { style: 'classic', topText: '', bottomText: '', badgeText: '', voiceLine: '', usedAi: false };
  }
  const chosen = pickRandom(pool[style]);
  return {
    style,
    ...chosen,
    usedAi: false,
  };
}

function buildVisionPrompt(style: Exclude<PhotoStyleId, 'classic'>, playerName: string): string {
  const styleGuide: Record<Exclude<PhotoStyleId, 'classic'>, string> = {
    magazine:
      'Stil: FLAŞ MAGAZİN KAPAĞI. Fotoğraftaki ifadeye ve ortama bakıp abartılı, komik bir Türk magazin manşeti üret. badgeText kısa etiket (ör. "FLAŞ MAGAZİN"), topText 2-4 kelimelik büyük başlık, bottomText 6-12 kelimelik alt manşet olsun.',
    wanted:
      'Stil: WESTERN ARANIYOR (WANTED) POSTERİ. Kişinin duruşuna/ifadesine göre komik ve masum bir suç uydur. topText "ARANİYOR", badgeText komik ödül (ör. "ÖDÜL: 5 KASE KURUYEMİŞ"), bottomText "Adı — Suçu: ..." formatında kısa olsun.',
    meme:
      'Stil: KLASİK MEME. Fotoğraftaki gerçek yüz ifadesine ve poza tam uyan Türk işi internet meme üst/alt yazısı yaz. topText üst cümle (BÜYÜK HARF), bottomText vurucu alt cümle (BÜYÜK HARF), badgeText "GÜNÜN MEME".',
    movie:
      'Stil: ABSÜRT FİLM AFİŞİ. Fotoğrafı gişe rekoru kıran komik bir Türk/Hollywood filmi gibi düşün. badgeText "YAKINDA SİNEMALARDA" veya "OSCAR ADAYI", topText yaratıcı film adı (2-4 kelime), bottomText kısa afiş sloganı.',
    roast:
      'Stil: TATLI & KOMİK AI ROAST. Fotoğraftaki detaya (saç, poz, gülüş, gözlük, ortam vs.) zararsız ve kahkaha attıracak şekilde dostça takıl; hakaret veya dış görünüş aşağılama kesinlikle olmasın. badgeText "AI ROAST", topText kısa vurgu, bottomText tek cümlelik esprili yorum.',
  };

  return [
    `Sen Türkçe bir ev partisi komedyenisin. Oyuncunun adı: "${playerName}".`,
    'Gönderilen fotoğrafı gerçekten incele (yüz ifadesi, poz, kıyafet, aksesuar, ışık veya arka plan detaylarını yakala).',
    styleGuide[style],
    'Kurallar: Tamamen Türkçe, nazik ama çok komik, aile/arkadaş ortamına uygun, küfür ve hakaret kesinlikle yok.',
    'voiceLine: TV spikerinin yüksek sesle okuyacağı en fazla 15-20 kelimelik enerjik Türkçe anons cümlesi.',
    'SADECE şu geçerli JSON nesnesini döndür (markdown veya ek açıklama yok):',
    '{"badgeText":"...","topText":"...","bottomText":"...","voiceLine":"..."}',
  ].join('\n');
}

export async function generatePhotoComedy(params: {
  buffer: Buffer;
  style: PhotoStyleId;
  playerName: string;
}): Promise<PhotoComedyResult> {
  const style = normalizePhotoStyle(params.style);
  const playerName = clampText(params.playerName, 24) || 'Misafir';
  if (style === 'classic') {
    return { style: 'classic', topText: '', bottomText: '', badgeText: '', voiceLine: '', usedAi: false };
  }

  const ai = getAiConfig();
  if (ai.provider === 'none') {
    return buildFallbackComedy(style, playerName);
  }

  const attempts: Array<{
    provider: 'cloudflare' | 'nvidia';
    baseUrl: string;
    token: string;
    model: string;
  }> = [];

  if (ai.provider === 'cloudflare' && Date.now() >= cfDisabledUntil) {
    attempts.push({
      provider: 'cloudflare',
      baseUrl: ai.cfBaseUrl,
      token: ai.cfApiToken,
      model: ai.cfVisionModel,
    });
    if (ai.cfTextModel !== ai.cfVisionModel) {
      attempts.push({
        provider: 'cloudflare',
        baseUrl: ai.cfBaseUrl,
        token: ai.cfApiToken,
        model: ai.cfTextModel,
      });
    }
    if (ai.forcedProvider !== 'cloudflare' && ai.apiKey && Date.now() >= nvDisabledUntil) {
      attempts.push({
        provider: 'nvidia',
        baseUrl: ai.baseUrl,
        token: ai.apiKey,
        model: ai.visionModel,
      });
    }
  } else if (ai.forcedProvider !== 'cloudflare' && ai.apiKey && Date.now() >= nvDisabledUntil) {
    attempts.push({
      provider: 'nvidia',
      baseUrl: ai.baseUrl,
      token: ai.apiKey,
      model: ai.visionModel,
    });
  }

  if (attempts.length === 0) {
    return buildFallbackComedy(style, playerName);
  }

  try {
    const resized = await sharp(params.buffer)
      .rotate()
      .resize(512, 512, { fit: 'inside', withoutEnlargement: true })
      .jpeg({ quality: 72 })
      .toBuffer();

    const base64 = resized.toString('base64');
    const prompt = buildVisionPrompt(style, playerName);
    let skipCloudflare = false;

    for (const attempt of attempts) {
      if (attempt.provider === 'cloudflare' && skipCloudflare) continue;
      try {
        const body: Record<string, unknown> = {
          model: attempt.model,
          temperature: 0.9,
          max_tokens: 350,
          messages: [
            {
              role: 'user',
              content: [
                { type: 'text', text: prompt },
                { type: 'image_url', image_url: { url: `data:image/jpeg;base64,${base64}` } },
              ],
            },
          ],
        };
        if (shouldDisableThinking(attempt.model)) {
          body.chat_template_kwargs = { enable_thinking: false };
        }

        const res = await fetch(`${attempt.baseUrl}/chat/completions`, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${attempt.token}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify(body),
          signal: AbortSignal.timeout(14_000),
        });

        if (!res.ok) {
          const errText = await res.text().catch(() => '');
          if (attempt.provider === 'cloudflare') {
            if (isCloudflareQuotaError(res.status, errText)) {
              cfDisabledUntil = Date.now() + CF_QUOTA_COOLDOWN_MS;
              skipCloudflare = true;
              console.warn('[photo-comedy] Cloudflare kotası doldu, NVIDIA yedeğe geçiliyor.');
              continue;
            }
            cfConsecutiveFailures += 1;
            if (cfConsecutiveFailures >= 3) {
              cfDisabledUntil = Date.now() + CIRCUIT_COOLDOWN_MS;
              skipCloudflare = true;
              console.warn('[photo-comedy] Cloudflare Vision circuit breaker açıldı (5 dk soğuma).');
            }
          } else {
            nvConsecutiveFailures += 1;
            if (nvConsecutiveFailures >= 3) {
              nvDisabledUntil = Date.now() + CIRCUIT_COOLDOWN_MS;
              console.warn('[photo-comedy] NVIDIA Vision circuit breaker açıldı (5 dk soğuma).');
            }
          }
          continue;
        }

        if (attempt.provider === 'cloudflare') cfConsecutiveFailures = 0;
        else nvConsecutiveFailures = 0;

        const data = (await res.json()) as {
          choices?: Array<{ message?: { content?: string } }>;
        };
        const rawContent = data?.choices?.[0]?.message?.content || '';
        const parsed = extractJsonObject(rawContent);
        if (!parsed) continue;

        const fallback = buildFallbackComedy(style, playerName);
        const topText = clampText(parsed.topText, 56) || fallback.topText;
        const bottomText = clampText(parsed.bottomText, 96) || fallback.bottomText;
        const badgeText = clampText(parsed.badgeText, 28) || fallback.badgeText;
        const voiceLine = clampText(parsed.voiceLine, 160) || fallback.voiceLine;

        return {
          style,
          topText,
          bottomText,
          badgeText,
          voiceLine,
          usedAi: true,
        };
      } catch (err) {
        if (attempt.provider === 'cloudflare') {
          cfConsecutiveFailures += 1;
          if (cfConsecutiveFailures >= 3) {
            cfDisabledUntil = Date.now() + CIRCUIT_COOLDOWN_MS;
            skipCloudflare = true;
          }
        } else {
          nvConsecutiveFailures += 1;
          if (nvConsecutiveFailures >= 3) {
            nvDisabledUntil = Date.now() + CIRCUIT_COOLDOWN_MS;
          }
        }
        console.warn(
          `[photo-comedy] ${attempt.provider}/${attempt.model} hatası:`,
          err instanceof Error ? err.message : String(err),
        );
      }
    }

    return buildFallbackComedy(style, playerName);
  } catch (err) {
    console.warn('[photo-comedy] Görsel işleme hatası, şablona düşülüyor:', err instanceof Error ? err.message : String(err));
    return buildFallbackComedy(style, playerName);
  }
}
