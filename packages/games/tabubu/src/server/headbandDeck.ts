import type { TabooCard } from '../shared/types.ts';

export interface HeadbandDeckEntry {
  id: string;
  word: string;
  category: string;
  emoji: string;
  wikiSlug: string;
  wikiLang?: 'tr' | 'en';
}

export const HEADBAND_DECK: HeadbandDeckEntry[] = [
  // Yeşilçam & Sinema
  { id: 'hb-kemal-sunal', word: 'Kemal Sunal', category: 'Yeşilçam', emoji: '🎬', wikiSlug: 'Kemal_Sunal' },
  { id: 'hb-sener-sen', word: 'Şener Şen', category: 'Yeşilçam', emoji: '🎬', wikiSlug: 'Şener_Şen' },
  { id: 'hb-adile-nasit', word: 'Adile Naşit', category: 'Yeşilçam', emoji: '🎬', wikiSlug: 'Adile_Naşit' },
  { id: 'hb-munir-ozkul', word: 'Münir Özkul', category: 'Yeşilçam', emoji: '🎬', wikiSlug: 'Münir_Özkul' },
  { id: 'hb-turkan-soray', word: 'Türkan Şoray', category: 'Yeşilçam', emoji: '🎬', wikiSlug: 'Türkan_Şoray' },
  { id: 'hb-tarik-akan', word: 'Tarık Akan', category: 'Yeşilçam', emoji: '🎬', wikiSlug: 'Tarık_Akan' },
  { id: 'hb-cuneyt-arkin', word: 'Cüneyt Arkın', category: 'Yeşilçam', emoji: '🎬', wikiSlug: 'Cüneyt_Arkın' },
  { id: 'hb-kadir-inanir', word: 'Kadir İnanır', category: 'Yeşilçam', emoji: '🎬', wikiSlug: 'Kadir_İnanır' },
  { id: 'hb-haluk-bilginer', word: 'Haluk Bilginer', category: 'Oyuncu', emoji: '🎭', wikiSlug: 'Haluk_Bilginer' },
  { id: 'hb-kivanc-tatlitug', word: 'Kıvanç Tatlıtuğ', category: 'Oyuncu', emoji: '🎭', wikiSlug: 'Kıvanç_Tatlıtuğ' },

  // Müzik
  { id: 'hb-tarkan', word: 'Tarkan', category: 'Müzik', emoji: '🎤', wikiSlug: 'Tarkan' },
  { id: 'hb-baris-manco', word: 'Barış Manço', category: 'Müzik', emoji: '🎸', wikiSlug: 'Barış_Manço' },
  { id: 'hb-muslum-gurses', word: 'Müslüm Gürses', category: 'Müzik', emoji: '🎤', wikiSlug: 'Müslüm_Gürses' },
  { id: 'hb-sezen-aksu', word: 'Sezen Aksu', category: 'Müzik', emoji: '🎵', wikiSlug: 'Sezen_Aksu' },
  { id: 'hb-ibrahim-tatlises', word: 'İbrahim Tatlıses', category: 'Müzik', emoji: '🎤', wikiSlug: 'İbrahim_Tatlıses' },
  { id: 'hb-ajda-pekkan', word: 'Ajda Pekkan', category: 'Müzik', emoji: '✨', wikiSlug: 'Ajda_Pekkan' },
  { id: 'hb-cem-karaca', word: 'Cem Karaca', category: 'Müzik', emoji: '🎸', wikiSlug: 'Cem_Karaca' },
  { id: 'hb-neset-ertas', word: 'Neşet Ertaş', category: 'Müzik', emoji: '🪕', wikiSlug: 'Neşet_Ertaş' },
  { id: 'hb-zeki-muren', word: 'Zeki Müren', category: 'Müzik', emoji: '🌟', wikiSlug: 'Zeki_Müren' },
  { id: 'hb-bulent-ersoy', word: 'Bülent Ersoy', category: 'Müzik', emoji: '👑', wikiSlug: 'Bülent_Ersoy' },
  { id: 'hb-sertab-erener', word: 'Sertab Erener', category: 'Müzik', emoji: '🎤', wikiSlug: 'Sertab_Erener' },
  { id: 'hb-hadise', word: 'Hadise', category: 'Müzik', emoji: '🎤', wikiSlug: 'Hadise' },
  { id: 'hb-teoman', word: 'Teoman', category: 'Müzik', emoji: '🎸', wikiSlug: 'Teoman' },
  { id: 'hb-kenan-dogulu', word: 'Kenan Doğulu', category: 'Müzik', emoji: '🎤', wikiSlug: 'Kenan_Doğulu' },

  // Komedi & TV
  { id: 'hb-cem-yilmaz', word: 'Cem Yılmaz', category: 'Komedi', emoji: '😂', wikiSlug: 'Cem_Yılmaz' },
  { id: 'hb-ata-demirer', word: 'Ata Demirer', category: 'Komedi', emoji: '😂', wikiSlug: 'Ata_Demirer' },
  { id: 'hb-sahan-gokbakar', word: 'Şahan Gökbakar', category: 'Komedi', emoji: '😂', wikiSlug: 'Şahan_Gökbakar' },
  { id: 'hb-tolga-cevik', word: 'Tolga Çevik', category: 'Komedi', emoji: '😂', wikiSlug: 'Tolga_Çevik' },
  { id: 'hb-acun-ilicali', word: 'Acun Ilıcalı', category: 'TV', emoji: '📺', wikiSlug: 'Acun_Ilıcalı' },
  { id: 'hb-beyazit-ozturk', word: 'Beyazıt Öztürk', category: 'TV', emoji: '📺', wikiSlug: 'Beyazıt_Öztürk' },
  { id: 'hb-okan-bayulgen', word: 'Okan Bayülgen', category: 'TV', emoji: '📺', wikiSlug: 'Okan_Bayülgen' },
  { id: 'hb-muge-anli', word: 'Müge Anlı', category: 'TV', emoji: '📺', wikiSlug: 'Müge_Anlı' },
  { id: 'hb-nusret-gokce', word: 'Nusret Gökçe', category: 'Viral', emoji: '🥩', wikiSlug: 'Nusret_Gökçe' },

  // Spor
  { id: 'hb-fatih-terim', word: 'Fatih Terim', category: 'Spor', emoji: '⚽', wikiSlug: 'Fatih_Terim' },
  { id: 'hb-arda-guler', word: 'Arda Güler', category: 'Spor', emoji: '⚽', wikiSlug: 'Arda_Güler' },
  { id: 'hb-alex-de-souza', word: 'Alex de Souza', category: 'Spor', emoji: '⚽', wikiSlug: 'Alex_de_Souza' },
  { id: 'hb-sergen-yalcin', word: 'Sergen Yalçın', category: 'Spor', emoji: '⚽', wikiSlug: 'Sergen_Yalçın' },
  { id: 'hb-naim-suleymanoglu', word: 'Naim Süleymanoğlu', category: 'Spor', emoji: '🏋️', wikiSlug: 'Naim_Süleymanoğlu' },
  { id: 'hb-eda-erdem', word: 'Eda Erdem', category: 'Spor', emoji: '🏐', wikiSlug: 'Eda_Erdem' },
  { id: 'hb-melissa-vargas', word: 'Melissa Vargas', category: 'Spor', emoji: '🏐', wikiSlug: 'Melissa_Vargas' },
  { id: 'hb-mete-gazoz', word: 'Mete Gazoz', category: 'Spor', emoji: '🏹', wikiSlug: 'Mete_Gazoz' },
  { id: 'hb-cristiano-ronaldo', word: 'Cristiano Ronaldo', category: 'Spor', emoji: '⚽', wikiSlug: 'Cristiano_Ronaldo' },
  { id: 'hb-lionel-messi', word: 'Lionel Messi', category: 'Spor', emoji: '⚽', wikiSlug: 'Lionel_Messi' },
  { id: 'hb-michael-jordan', word: 'Michael Jordan', category: 'Spor', emoji: '🏀', wikiSlug: 'Michael_Jordan' },

  // Tarih, Bilim & Sanat
  { id: 'hb-ataturk', word: 'Mustafa Kemal Atatürk', category: 'Tarih', emoji: '🇹🇷', wikiSlug: 'Mustafa_Kemal_Atatürk' },
  { id: 'hb-albert-einstein', word: 'Albert Einstein', category: 'Bilim', emoji: '🧠', wikiSlug: 'Albert_Einstein' },
  { id: 'hb-nikola-tesla', word: 'Nikola Tesla', category: 'Bilim', emoji: '⚡', wikiSlug: 'Nikola_Tesla' },
  { id: 'hb-leonardo-da-vinci', word: 'Leonardo da Vinci', category: 'Sanat', emoji: '🎨', wikiSlug: 'Leonardo_da_Vinci' },
  { id: 'hb-frida-kahlo', word: 'Frida Kahlo', category: 'Sanat', emoji: '🎨', wikiSlug: 'Frida_Kahlo' },
  { id: 'hb-mona-lisa', word: 'Mona Lisa', category: 'Sanat', emoji: '🖼️', wikiSlug: 'Mona_Lisa' },

  // Dünya Yıldızları
  { id: 'hb-marilyn-monroe', word: 'Marilyn Monroe', category: 'Sinema', emoji: '🌟', wikiSlug: 'Marilyn_Monroe' },
  { id: 'hb-charlie-chaplin', word: 'Charlie Chaplin', category: 'Sinema', emoji: '🎩', wikiSlug: 'Charlie_Chaplin' },
  { id: 'hb-freddie-mercury', word: 'Freddie Mercury', category: 'Müzik', emoji: '👑', wikiSlug: 'Freddie_Mercury' },
  { id: 'hb-michael-jackson', word: 'Michael Jackson', category: 'Müzik', emoji: '🕺', wikiSlug: 'Michael_Jackson' },
  { id: 'hb-elon-musk', word: 'Elon Musk', category: 'Teknoloji', emoji: '🚀', wikiSlug: 'Elon_Musk' },
  { id: 'hb-johnny-depp', word: 'Johnny Depp', category: 'Sinema', emoji: '🎬', wikiSlug: 'Johnny_Depp' },
  { id: 'hb-brad-pitt', word: 'Brad Pitt', category: 'Sinema', emoji: '🎬', wikiSlug: 'Brad_Pitt' },
  { id: 'hb-angelina-jolie', word: 'Angelina Jolie', category: 'Sinema', emoji: '🎬', wikiSlug: 'Angelina_Jolie' },
  { id: 'hb-jackie-chan', word: 'Jackie Chan', category: 'Sinema', emoji: '🥋', wikiSlug: 'Jackie_Chan' },
  { id: 'hb-mr-bean', word: 'Mr. Bean', category: 'Komedi', emoji: '🧸', wikiSlug: 'Rowan_Atkinson' },

  // Kurgu Karakterler
  { id: 'hb-harry-potter', word: 'Harry Potter', category: 'Karakter', emoji: '⚡', wikiSlug: 'Harry_Potter', wikiLang: 'en' },
  { id: 'hb-darth-vader', word: 'Darth Vader', category: 'Karakter', emoji: '🌌', wikiSlug: 'Darth_Vader', wikiLang: 'en' },
  { id: 'hb-batman', word: 'Batman', category: 'Karakter', emoji: '🦇', wikiSlug: 'Batman', wikiLang: 'en' },
  { id: 'hb-spider-man', word: 'Örümcek Adam', category: 'Karakter', emoji: '🕷️', wikiSlug: 'Spider-Man', wikiLang: 'en' },
  { id: 'hb-spongebob', word: 'Sünger Bob', category: 'Karakter', emoji: '🧽', wikiSlug: 'SpongeBob_SquarePants', wikiLang: 'en' },
];

export const HEADBAND_DECK_MAP = new Map<string, HeadbandDeckEntry>(
  HEADBAND_DECK.map((entry) => [entry.id, entry]),
);

export function toHeadbandCard(entry: HeadbandDeckEntry): TabooCard {
  return {
    id: entry.id,
    word: entry.word,
    forbidden: ['', '', '', '', ''],
    pack: 'classic',
    imageUrl: `/api/tabubu/headband-image/${entry.id}`,
    category: entry.category,
    emoji: entry.emoji,
  };
}

export function getHeadbandDeckCards(): TabooCard[] {
  return HEADBAND_DECK.map(toHeadbandCard);
}

const WIKI_USER_AGENT = 'FunTimePartyApp/1.0 (https://fun-time.cengiz.in)';
const ALLOWED_IMAGE_HOST_RE = /^https:\/\/(upload|thumb)\.wikimedia\.org\//i;
const MAX_CACHE_ENTRIES = 100;
const MAX_IMAGE_BYTES = 1_500_000;
const NEGATIVE_CACHE_TTL_MS = 10 * 60 * 1000;

interface CachedPortrait {
  buffer: Buffer;
  contentType: string;
}

const portraitCache = new Map<string, CachedPortrait>();
const negativeCache = new Map<string, number>();
const inflightMap = new Map<string, Promise<CachedPortrait | null>>();

async function lookupWikiThumbnailUrl(slug: string, lang: 'tr' | 'en'): Promise<string | null> {
  try {
    const endpoint = `https://${lang}.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(slug)}`;
    const res = await fetch(endpoint, {
      headers: { 'User-Agent': WIKI_USER_AGENT, Accept: 'application/json' },
      signal: AbortSignal.timeout(5000),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { thumbnail?: { source?: string } };
    const src = data?.thumbnail?.source;
    if (typeof src === 'string' && ALLOWED_IMAGE_HOST_RE.test(src)) {
      return src;
    }
    return null;
  } catch {
    return null;
  }
}

async function downloadValidatedImage(url: string): Promise<CachedPortrait | null> {
  if (!ALLOWED_IMAGE_HOST_RE.test(url)) return null;
  try {
    const imgRes = await fetch(url, {
      headers: { 'User-Agent': WIKI_USER_AGENT, Accept: 'image/*' },
      signal: AbortSignal.timeout(5000),
    });
    if (!imgRes.ok) return null;
    const contentType = (imgRes.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
    if (!contentType.startsWith('image/')) return null;

    const arr = await imgRes.arrayBuffer();
    if (arr.byteLength === 0 || arr.byteLength > MAX_IMAGE_BYTES) return null;
    return {
      buffer: Buffer.from(arr),
      contentType,
    };
  } catch {
    return null;
  }
}

async function resolvePortraitFromWiki(entry: HeadbandDeckEntry): Promise<CachedPortrait | null> {
  const primaryLang = entry.wikiLang ?? 'tr';
  let thumbUrl = await lookupWikiThumbnailUrl(entry.wikiSlug, primaryLang);
  if (!thumbUrl && primaryLang === 'tr') {
    thumbUrl = await lookupWikiThumbnailUrl(entry.wikiSlug, 'en');
  }
  if (!thumbUrl || !ALLOWED_IMAGE_HOST_RE.test(thumbUrl)) return null;

  // Prefer sharper 640px Wikimedia thumbnail when URL exposes a px size, falling back to default thumbnail
  const hiResUrl = /\/\d+px-/.test(thumbUrl) ? thumbUrl.replace(/\/\d+px-/, '/640px-') : null;
  if (hiResUrl && hiResUrl !== thumbUrl) {
    const hiRes = await downloadValidatedImage(hiResUrl);
    if (hiRes) return hiRes;
  }
  return downloadValidatedImage(thumbUrl);
}

export async function fetchHeadbandPortrait(
  id: string,
): Promise<{ buffer: Buffer; contentType: string; cached: boolean } | null> {
  const entry = HEADBAND_DECK_MAP.get(id);
  if (!entry) return null;

  const hit = portraitCache.get(id);
  if (hit) {
    return { buffer: hit.buffer, contentType: hit.contentType, cached: true };
  }

  const negAt = negativeCache.get(id);
  if (negAt && Date.now() - negAt < NEGATIVE_CACHE_TTL_MS) {
    return null;
  }

  let promise = inflightMap.get(id);
  if (!promise) {
    promise = resolvePortraitFromWiki(entry)
      .then((res) => {
        if (res) {
          if (portraitCache.size >= MAX_CACHE_ENTRIES) {
            const oldestKey = portraitCache.keys().next().value;
            if (oldestKey) portraitCache.delete(oldestKey);
          }
          portraitCache.set(id, res);
          negativeCache.delete(id);
        } else {
          negativeCache.set(id, Date.now());
        }
        return res;
      })
      .finally(() => {
        inflightMap.delete(id);
      });
    inflightMap.set(id, promise);
  }

  const fetched = await promise;
  if (!fetched) return null;
  return { buffer: fetched.buffer, contentType: fetched.contentType, cached: false };
}

export function prefetchHeadbandPortraits(ids: string[]): void {
  if (process.env.VITEST) return;
  const targets = ids
    .filter((id) => HEADBAND_DECK_MAP.has(id) && !portraitCache.has(id))
    .slice(0, 3);
  for (const id of targets) {
    void fetchHeadbandPortrait(id).catch(() => {});
  }
}
