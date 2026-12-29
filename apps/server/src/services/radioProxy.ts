import dns from 'node:dns/promises';
import net from 'node:net';
import http from 'node:http';
import https from 'node:https';
import type { Express, Request, Response } from 'express';
import { getClientIp, type RateLimiter } from './rateLimit.ts';

const RADIO_MIRRORS = [
  'https://de1.api.radio-browser.info',
  'https://fr1.api.radio-browser.info',
  'https://nl1.api.radio-browser.info',
];

const MAX_ACTIVE_STREAMS_TOTAL = 40;
const MAX_ACTIVE_STREAMS_PER_IP = 4;
const ALLOWED_STREAM_CT_RE = /^(?:audio\/|application\/ogg|application\/octet-stream|binary\/octet-stream)/i;

let activeStreamsTotal = 0;
const activeStreamsByIp = new Map<string, number>();

interface SafeStreamTarget {
  url: URL;
  address: string;
  family: 4 | 6;
}

function isPrivateOrBlockedIp(ip: string): boolean {
  if (net.isIPv4(ip)) {
    const parts = ip.split('.').map(Number);
    const [a, b] = parts;
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true; // link-local / cloud metadata
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT
    if (a >= 224) return true; // multicast/reserved
    return false;
  }
  if (net.isIPv6(ip)) {
    const lower = ip.toLowerCase();
    if (lower === '::1' || lower === '::') return true;
    if (lower.startsWith('fc') || lower.startsWith('fd')) return true; // ULA
    if (lower.startsWith('fe80:') || lower.startsWith('ff')) return true; // link-local / multicast
    if (lower.startsWith('::ffff:')) {
      return isPrivateOrBlockedIp(lower.slice(7));
    }
    return false;
  }
  return true;
}

async function assertSafePublicUrl(rawUrl: string): Promise<SafeStreamTarget> {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new Error('Geçersiz radyo URL.');
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('Yalnızca http/https radyo akışları desteklenir.');
  }
  const hostname = parsed.hostname;
  if (!hostname || hostname === 'localhost' || hostname.endsWith('.local') || hostname.endsWith('.internal')) {
    throw new Error('Engellenen hedef adres.');
  }
  const literalFamily = net.isIP(hostname);
  if (literalFamily) {
    if (isPrivateOrBlockedIp(hostname)) {
      throw new Error('Özel ağ adreslerine proxy yasaktır.');
    }
    return { url: parsed, address: hostname, family: literalFamily as 4 | 6 };
  }
  const records = await dns.lookup(hostname, { all: true });
  if (records.length === 0) throw new Error('Sunucu adresi çözülemedi.');
  for (const rec of records) {
    if (isPrivateOrBlockedIp(rec.address)) {
      throw new Error('Özel ağ adreslerine proxy yasaktır.');
    }
  }
  const first = records[0];
  return {
    url: parsed,
    address: first.address,
    family: first.family === 6 ? 6 : 4,
  };
}

function acquireStreamSlot(clientIp: string): (() => void) | null {
  const currentForIp = activeStreamsByIp.get(clientIp) || 0;
  if (activeStreamsTotal >= MAX_ACTIVE_STREAMS_TOTAL || currentForIp >= MAX_ACTIVE_STREAMS_PER_IP) {
    return null;
  }
  activeStreamsTotal += 1;
  activeStreamsByIp.set(clientIp, currentForIp + 1);
  let released = false;
  return () => {
    if (released) return;
    released = true;
    activeStreamsTotal = Math.max(0, activeStreamsTotal - 1);
    const next = (activeStreamsByIp.get(clientIp) || 1) - 1;
    if (next <= 0) activeStreamsByIp.delete(clientIp);
    else activeStreamsByIp.set(clientIp, next);
  };
}

function proxyStream(target: SafeStreamTarget, res: Response, releaseSlot: () => void, redirectsLeft = 3): void {
  const isHttps = target.url.protocol === 'https:';
  const client = isHttps ? https : http;
  const pinnedLookup = (
    _hostname: string,
    opts: unknown,
    cb: (err: NodeJS.ErrnoException | null, address: string | Array<{ address: string; family: number }>, family?: number) => void,
  ) => {
    if (opts && typeof opts === 'object' && 'all' in opts && Boolean((opts as { all?: boolean }).all)) {
      cb(null, [{ address: target.address, family: target.family }]);
    } else {
      cb(null, target.address, target.family);
    }
  };

  const reqOpts: https.RequestOptions = {
    headers: {
      'User-Agent': 'FunTimePartyRadio/1.0',
      Accept: 'audio/*,*/*;q=0.8',
    },
    timeout: 12000,
    lookup: pinnedLookup as unknown as https.RequestOptions['lookup'],
    ...(isHttps && !net.isIP(target.url.hostname) ? { servername: target.url.hostname } : {}),
  };

  const upstreamReq = client.get(target.url, reqOpts, (upstreamRes) => {
    const status = upstreamRes.statusCode || 500;
    if ([301, 302, 303, 307, 308].includes(status) && upstreamRes.headers.location && redirectsLeft > 0) {
      upstreamRes.resume();
      let nextUrl: URL;
      try {
        nextUrl = new URL(upstreamRes.headers.location, target.url);
      } catch {
        releaseSlot();
        if (!res.headersSent) res.status(502).json({ error: 'Geçersiz yönlendirme.' });
        return;
      }
      assertSafePublicUrl(nextUrl.toString())
        .then((safe) => proxyStream(safe, res, releaseSlot, redirectsLeft - 1))
        .catch(() => {
          releaseSlot();
          if (!res.headersSent) res.status(403).json({ error: 'Güvenli olmayan yönlendirme engellendi.' });
        });
      return;
    }

    if (status < 200 || status >= 300) {
      upstreamRes.resume();
      releaseSlot();
      if (!res.headersSent) res.status(502).json({ error: `Radyo yayını yanıt vermedi (${status}).` });
      return;
    }

    const contentType = String(upstreamRes.headers['content-type'] || '').trim().split(';')[0].trim();
    if (contentType && !ALLOWED_STREAM_CT_RE.test(contentType)) {
      upstreamRes.resume();
      releaseSlot();
      if (!res.headersSent) res.status(502).json({ error: 'Hedef geçerli bir ses akışı değil.' });
      return;
    }

    res.setHeader('Content-Type', contentType || 'audio/mpeg');
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    upstreamRes.pipe(res);

    const onDone = () => {
      releaseSlot();
    };
    upstreamRes.on('end', onDone);
    upstreamRes.on('error', onDone);
    res.on('close', () => {
      onDone();
      upstreamRes.destroy();
      upstreamReq.destroy();
    });
  });

  upstreamReq.on('timeout', () => {
    upstreamReq.destroy(new Error('timeout'));
  });

  upstreamReq.on('error', () => {
    releaseSlot();
    if (!res.headersSent) {
      res.status(502).json({ error: 'Radyo yayınına bağlanılamadı.' });
    } else {
      res.end();
    }
  });
}

export function registerRadioRoutes(app: Express, rateLimiter: RateLimiter): void {
  app.get(
    '/api/radio/search',
    rateLimiter.middleware('radio_search', 60, 60 * 1000, 'Radyo arama limiti aşıldı.'),
    async (req: Request, res: Response) => {
      const q = String(req.query.q || '').trim().slice(0, 80);
      const country = String(req.query.country || 'ALL').toUpperCase();
      const params = new URLSearchParams({
        limit: '25',
        order: 'clickcount',
        reverse: 'true',
        hidebroken: 'true',
      });
      if (q) params.set('name', q);
      if (country === 'TR') params.set('countrycode', 'TR');

      let lastErr: Error | null = null;
      for (const base of RADIO_MIRRORS) {
        try {
          const apiRes = await fetch(`${base}/json/stations/search?${params.toString()}`, {
            headers: { 'User-Agent': 'FunTimePartyApp/1.0' },
            signal: AbortSignal.timeout(7000),
          });
          if (!apiRes.ok) continue;
          const list = (await apiRes.json()) as Array<Record<string, unknown>>;
          if (!Array.isArray(list)) continue;
          const stations = list
            .map((st) => {
              const url = String(st.url_resolved || st.url || '').trim();
              const codec = String(st.codec || '').toUpperCase();
              return {
                id: String(st.stationuuid || url),
                name: String(st.name || '').trim() || 'Radyo',
                url,
                country: String(st.countrycode || ''),
                category: String(st.tags || '').split(',').filter(Boolean).slice(0, 2).join(', ') || 'Canlı Radyo',
                bitrate: Number(st.bitrate || 0),
                codec,
                isHls: /\.m3u8(\?|$)/i.test(url) || codec.includes('HLS'),
              };
            })
            .filter((st) => /^https?:\/\//i.test(st.url) && !st.isHls)
            .map(({ isHls: _isHls, ...rest }) => rest);

          res.json({ stations });
          return;
        } catch (err) {
          lastErr = err as Error;
        }
      }

      if (lastErr) console.warn('[radio] Arama servisi hatası:', lastErr.message);
      res.status(502).json({
        error: 'Radyo arama servisine şu an ulaşılamıyor.',
        stations: [],
      });
    },
  );

  app.get(
    '/api/radio/stream',
    rateLimiter.middleware('radio_stream', 40, 60 * 1000, 'Radyo bağlantı limiti aşıldı.'),
    async (req: Request, res: Response) => {
      const rawUrl = String(req.query.url || '').trim();
      if (!rawUrl) {
        res.status(400).json({ error: 'Radyo URL parametresi gerekli.' });
        return;
      }
      const clientIp = getClientIp(req);
      let safeTarget: SafeStreamTarget;
      try {
        safeTarget = await assertSafePublicUrl(rawUrl);
      } catch (err) {
        res.status(403).json({ error: (err as Error).message || 'Engellenen radyo adresi.' });
        return;
      }
      const releaseSlot = acquireStreamSlot(clientIp);
      if (!releaseSlot) {
        res.status(429).json({ error: 'Aktif radyo yayın limiti dolu, lütfen biraz bekleyin.' });
        return;
      }
      proxyStream(safeTarget, res, releaseSlot);
    },
  );
}
