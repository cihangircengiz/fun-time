import { getAllowedCorsOrigins, getPort, getTrustProxySetting, isStrictPortEnabled, loadEnv } from './config/env.ts';
loadEnv();

import { spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import express, { type NextFunction, type Request, type Response } from 'express';
import multer from 'multer';
import { Server } from 'socket.io';
import type { GamePluginContext, ServerGamePlugin } from '@fun-time/shared';
import { hirsizvarPlugin } from '@fun-time/game-hirsizvar/server';
import { hotPotatoPlugin } from '@fun-time/game-hot-potato/server';
import { buzzerPlugin } from '@fun-time/game-buzzer/server';
import { tabubuPlugin } from '@fun-time/game-tabubu/server';
import { tombalaPlugin } from '@fun-time/game-tombalak/server';
import { knowledgePowerPlugin } from '@fun-time/game-knowledge-power/server';
import { getTombalakAudioDir, getWebDistDir } from './config/paths.ts';
import { HubRoomManager } from './hub/roomManager.ts';
import { aiService } from './services/ai.ts';
import { buildHubNetworkInfo, detectLanInterfaces } from './services/network.ts';
import { scanTombalakCardImage, shutdownOcrWorker } from './services/ocr.ts';
import {
  addRoomPhoto,
  buildRoomPhotosZip,
  cleanupAllTempPhotos,
  deleteRoomPhoto,
  getPhotoFilePath,
  getRoomPhotos,
} from './services/photoStore.ts';
import { generatePhotoComedy, normalizePhotoStyle } from './services/photoComedy.ts';
import {
  GeminiImageLimitError,
  GeminiImageUnavailableError,
  getGeminiImageStatus,
  normalizeAiTransformStyle,
  transformPhotoWithGemini,
} from './services/geminiImage.ts';
import { registerRadioRoutes } from './services/radioProxy.ts';
import { getClientIp, isLocalRequest, RateLimiter } from './services/rateLimit.ts';
import { getGeminiTtsStatus } from './services/geminiTts.ts';
import { isGoogleCloudTtsConfigured } from './services/googleTts.ts';
import { getPreferredTtsProvider, shutdownTts, synthesizeTurkishSpeech, type TtsProvider } from './services/tts.ts';
import { listenOnAvailablePort } from './services/port.ts';

const PREFERRED_PORT = getPort();
let activePort = PREFERRED_PORT;
const app = express();
app.disable('x-powered-by');
app.set('trust proxy', getTrustProxySetting());
app.use(express.json({ limit: '3mb' }));
app.use((_req, res, next) => {
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  res.setHeader('Permissions-Policy', 'geolocation=(), microphone=(), payment=(), usb=()');
  next();
});

const allowedCorsOrigins = getAllowedCorsOrigins();
const server = http.createServer(app);
const io = new Server(server, {
  cors: {
    credentials: false,
    origin: (origin, cb) => {
      if (!origin) return cb(null, true);
      if (allowedCorsOrigins.has(origin)) return cb(null, true);
      try {
        const u = new URL(origin);
        const h = u.hostname.toLowerCase();
        const isLanOrLocal =
          h === 'localhost' ||
          h === '127.0.0.1' ||
          h === '::1' ||
          /^192\.168\./.test(h) ||
          /^10\./.test(h) ||
          /^172\.(1[6-9]|2\d|3[0-1])\./.test(h);
        if (isLanOrLocal && !process.env.PUBLIC_URL) return cb(null, true);
      } catch {
        // reject malformed origin
      }
      return cb(null, false);
    },
  },
  maxHttpBufferSize: 5e6,
  pingInterval: 10000,
  pingTimeout: 12000,
});

const rateLimiter = new RateLimiter();
const hub = new HubRoomManager(io, rateLimiter);

const photoUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 25 * 1024 * 1024 },
});
const ocrUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 25 * 1024 * 1024 },
});

// Static Tombalak Turkish studio voice packs (555 MP3s)
const audioDir = getTombalakAudioDir();
if (fs.existsSync(audioDir)) {
  app.use('/audio', express.static(audioDir, { maxAge: '7d' }));
}

// Health & Network
app.get('/api/health', (_req, res) => {
  res.json({
    ok: true,
    service: 'fun-time',
    port: activePort,
    aiConfigured: aiService.isConfigured(),
    ai: aiService.getStatus(),
    ttsProvider: getPreferredTtsProvider(),
    googleCloudTtsConfigured: isGoogleCloudTtsConfigured(),
    geminiTts: getGeminiTtsStatus(),
    geminiImage: getGeminiImageStatus(),
    uptimeSec: Math.round(process.uptime()),
  });
});

app.get('/api/network', async (req: Request, res: Response) => {
  try {
    const roomCode = typeof req.query.room === 'string' ? req.query.room.trim().toUpperCase() : undefined;
    const selectedIp = roomCode ? hub.getRoomSelectedIp(roomCode) : null;
    const info = await buildHubNetworkInfo(req, activePort, roomCode, selectedIp);
    res.json(info);
  } catch (err) {
    console.warn('[network]', (err as Error).message);
    res.status(500).json({ error: 'Ağ bilgisi alınamadı.' });
  }
});

app.post(
  '/api/network/select',
  rateLimiter.middleware('pin_auth', 20, 5 * 60 * 1000, 'Çok fazla istek gönderildi, lütfen biraz bekleyin.'),
  async (req: Request, res: Response) => {
    const roomCode = String(req.body?.roomCode || '').trim().toUpperCase();
    const ip = String(req.body?.ip || '').trim();
    const pin = String(req.headers['x-host-pin'] || req.body?.pin || '').trim();
    const isAllowed = isLocalRequest(req) || (roomCode && hub.isAuthorizedHost(roomCode, { pin }));
    if (!isAllowed) {
      res.status(403).json({ error: 'Yetkisiz işlem.' });
      return;
    }
    const interfaces = detectLanInterfaces();
    if (!interfaces.some((i) => i.address === ip)) {
      res.status(400).json({ error: 'Geçersiz ağ arayüzü.' });
      return;
    }
    if (roomCode) hub.setRoomSelectedIp(roomCode, ip);
    const info = await buildHubNetworkInfo(req, activePort, roomCode || undefined, ip);
    if (roomCode) hub.notifyNetworkUpdated(roomCode, info);
    res.json(info);
  },
);

// Unified Turkish TTS (Gemini 2.5 Flash TTS / Google TTS / Energetic msedge-tts fallback + disk/RAM cache)
app.get(
  '/api/tts',
  rateLimiter.middleware('tts', 120, 60 * 1000, 'Seslendirme limiti aşıldı.'),
  async (req: Request, res: Response) => {
    const text = String(req.query.text || '').trim();
    const voice = String(req.query.voice || req.query.preset || 'fenrir').trim();
    const rawSpeed = req.query.speed !== undefined ? Number(req.query.speed) : NaN;
    const speed = Number.isFinite(rawSpeed) ? Math.min(1.35, Math.max(0.75, rawSpeed)) : undefined;
    const rawProvider = String(req.query.provider || '').trim().toLowerCase();
    const provider: TtsProvider | undefined =
      rawProvider === 'gemini' || rawProvider === 'google' || rawProvider === 'edge' ? rawProvider : undefined;
    if (!text) {
      res.status(400).json({ error: 'Metin gerekli.' });
      return;
    }
    try {
      const audio = await synthesizeTurkishSpeech(text, { voice, speed, provider });
      res.setHeader('Content-Type', audio.contentType);
      res.setHeader('X-TTS-Provider', audio.provider);
      res.setHeader('X-TTS-Voice', audio.voice);
      res.setHeader('X-TTS-Speed-Applied', audio.speedApplied ? '1' : '0');
      res.setHeader('X-TTS-Cache', audio.cacheHit ? 'HIT' : 'MISS');
      res.setHeader('Cache-Control', 'public, max-age=86400');
      res.send(audio.buffer);
    } catch (err) {
      console.warn('[tts]', (err as Error).message);
      res.status(503).json({ error: 'Ses sentezleme şu an kullanılamıyor.' });
    }
  },
);

// Radio Browser Search + SSRF-safe HTTPS Stream Proxy
registerRadioRoutes(app, rateLimiter);

// Room-Scoped Ephemeral Photo Wall & Album
app.get('/api/rooms/:code/photos', (req: Request, res: Response) => {
  const code = String(req.params.code || '').toUpperCase();
  res.json({ photos: getRoomPhotos(code) });
});

app.get(
  '/api/rooms/:code/photos/archive',
  rateLimiter.middleware('photo_zip', 20, 10 * 60 * 1000, 'Albüm indirme limiti aşıldı, lütfen biraz bekleyin.'),
  (req: Request, res: Response) => {
    const code = String(req.params.code || '').toUpperCase();
    const safeCode = code.replace(/[^A-Z0-9_-]/g, '') || 'room';
    const zip = buildRoomPhotosZip(code);
    if (!zip) {
      res.status(404).json({ error: 'Henüz indirilecek fotoğraf yok.' });
      return;
    }
    res.setHeader('Content-Type', 'application/zip');
    res.setHeader('Content-Disposition', `attachment; filename="fun-time-${safeCode}-album.zip"`);
    res.send(zip);
  },
);

app.get('/api/rooms/:code/photos/:filename', (req: Request, res: Response) => {
  const code = String(req.params.code || '').toUpperCase();
  const filename = String(req.params.filename || '');
  const fp = getPhotoFilePath(code, filename);
  if (!fp) {
    res.status(404).json({ error: 'Fotoğraf bulunamadı.' });
    return;
  }
  res.setHeader('Content-Type', 'image/jpeg');
  res.setHeader('Cache-Control', 'public, max-age=86400');
  res.sendFile(fp);
});

app.get('/api/photos/ai-transform/status', (_req: Request, res: Response) => {
  res.json({ ok: true, status: getGeminiImageStatus() });
});

const aiTransformLimiter = rateLimiter.middleware(
  'photo_transform',
  120,
  60 * 60 * 1000,
  'AI çizim limiti aşıldı, biraz bekleyin.',
);

const handleAiTransform = async (req: Request, res: Response) => {
  if (!req.file?.buffer) {
    res.status(400).json({ ok: false, error: 'Fotoğraf dosyası gerekli.' });
    return;
  }
  const style = normalizeAiTransformStyle(req.body?.style);
  if (!style) {
    res.status(400).json({ ok: false, error: 'Geçersiz AI çizim stili.' });
    return;
  }
  try {
    const playerName = String(req.body?.playerName || 'Misafir').slice(0, 28);
    const result = await transformPhotoWithGemini({
      buffer: req.file.buffer,
      style,
      playerName,
    });
    res.json({ ok: true, ...result, status: getGeminiImageStatus() });
  } catch (err) {
    if (err instanceof GeminiImageLimitError) {
      res.status(429).json({ ok: false, disabled: true, error: err.message, status: getGeminiImageStatus() });
      return;
    }
    if (err instanceof GeminiImageUnavailableError) {
      res.status(503).json({ ok: false, disabled: true, error: err.message, status: getGeminiImageStatus() });
      return;
    }
    console.warn('[gemini-image]', err instanceof Error ? err.message : String(err));
    res.status(500).json({ ok: false, error: 'AI çizim oluşturulamadı.', status: getGeminiImageStatus() });
  }
};

app.post('/api/photos/ai-transform', aiTransformLimiter, photoUpload.single('image'), handleAiTransform);
app.post(
  '/api/rooms/:code/photos/ai-transform',
  aiTransformLimiter,
  photoUpload.single('image'),
  handleAiTransform,
);

app.post(
  '/api/rooms/:code/photos/ai-comedy',
  rateLimiter.middleware('photo_ai', 40, 60 * 60 * 1000, 'AI fotoğraf limiti aşıldı, biraz bekleyin.'),
  photoUpload.single('image'),
  async (req: Request, res: Response) => {
    const code = String(req.params.code || '').toUpperCase();
    if (!hub.hasRoom(code)) {
      res.status(404).json({ ok: false, error: 'Oda bulunamadı.' });
      return;
    }
    if (!req.file?.buffer) {
      res.status(400).json({ ok: false, error: 'Fotoğraf dosyası gerekli.' });
      return;
    }
    try {
      const style = normalizePhotoStyle(req.body?.style);
      const playerName = String(req.body?.playerName || 'Misafir').slice(0, 28);
      const result = await generatePhotoComedy({
        buffer: req.file.buffer,
        style,
        playerName,
      });
      res.json({ ok: true, result });
    } catch (err) {
      console.warn('[photo-comedy]', (err as Error).message);
      res.status(500).json({ ok: false, error: 'AI espri üretilemedi.' });
    }
  },
);

app.post(
  '/api/rooms/:code/photos',
  rateLimiter.middleware('photo', 60, 60 * 60 * 1000, 'Fotoğraf yükleme limiti aşıldı.'),
  photoUpload.single('image'),
  async (req: Request, res: Response) => {
    const code = String(req.params.code || '').toUpperCase();
    if (!hub.hasRoom(code)) {
      res.status(404).json({ error: 'Oda bulunamadı.' });
      return;
    }
    if (!req.file?.buffer) {
      res.status(400).json({ error: 'Fotoğraf dosyası gerekli.' });
      return;
    }
    try {
      const photo = await addRoomPhoto({
        roomCode: code,
        buffer: req.file.buffer,
        uploaderId: String(req.body?.playerId || 'guest').slice(0, 64),
        uploaderName: String(req.body?.playerName || 'Misafir').slice(0, 28),
        caption: String(req.body?.caption || '').slice(0, 90),
        style: normalizePhotoStyle(req.body?.style),
        aiHeadline: String(req.body?.aiHeadline || '').slice(0, 120),
        aiVoiceLine: String(req.body?.aiVoiceLine || '').slice(0, 180),
      });
      hub.notifyPhotoAdded(code, photo);
      res.json({ ok: true, photo });
    } catch (err) {
      console.warn('[photos]', (err as Error).message);
      res.status(500).json({ error: 'Fotoğraf işlenemedi.' });
    }
  },
);

app.delete(
  '/api/rooms/:code/photos/:id',
  rateLimiter.middleware('pin_auth', 20, 5 * 60 * 1000, 'Çok fazla istek gönderildi, lütfen biraz bekleyin.'),
  (req: Request, res: Response) => {
    const code = String(req.params.code || '').toUpperCase();
    const pin = String(req.headers['x-host-pin'] || req.query.pin || '').trim();
    const isAllowed = isLocalRequest(req) || hub.isAuthorizedHost(code, { pin });
    if (!isAllowed) {
      res.status(403).json({ error: 'Fotoğraf silmek için Host PIN gerekli.' });
      return;
    }
    const ok = deleteRoomPhoto(code, String(req.params.id || ''));
    if (!ok) {
      res.status(404).json({ error: 'Fotoğraf bulunamadı.' });
      return;
    }
    hub.notifyPhotoDeleted(code, String(req.params.id || ''));
    res.json({ ok: true });
  },
);

// Pure Node Tombalak Physical Card OCR (Zero Python!)
const handleOcr = async (req: Request, res: Response) => {
  if (!req.file?.buffer) {
    res.status(400).json({ error: 'Kart fotoğrafı yüklenmedi.' });
    return;
  }
  try {
    const result = await scanTombalakCardImage(req.file.buffer);
    res.json(result);
  } catch (err) {
    console.warn('[ocr]', (err as Error).message);
    res.status(500).json({ error: 'Kart okuma sırasında bir hata oluştu.' });
  }
};
app.post('/api/rooms/:code/tombalak/scan-card', rateLimiter.middleware('ocr', 40, 60 * 60 * 1000), ocrUpload.single('image'), handleOcr);
app.post('/api/scan-card', rateLimiter.middleware('ocr', 40, 60 * 60 * 1000), ocrUpload.single('image'), handleOcr);

// Hub Socket.IO Namespace (/)
io.on('connection', (socket) => {
  hub.attachSocketHandlers(socket);
});

// Register all 5 Game Plugins
const pluginContext: GamePluginContext = {
  app,
  io,
  hostAuth: hub,
  ai: aiService,
  rateLimit: {
    check: (bucket, key, max, windowMs) => rateLimiter.check(bucket, key, max, windowMs),
  },
  isLocalRequest,
  getClientIp,
  onGameFinished: (roomCode, result) => hub.recordMatchResult(roomCode, result),
  onReturnRequested: (roomCode) => hub.returnToLobby(roomCode),
};

const plugins: ServerGamePlugin[] = [
  hirsizvarPlugin,
  hotPotatoPlugin,
  buzzerPlugin,
  tabubuPlugin,
  tombalaPlugin,
  knowledgePowerPlugin,
];

for (const plugin of plugins) {
  plugin.register(pluginContext);
  hub.registerPlugin(plugin);
  console.log(`[plugin] Registered ${plugin.id} on ${plugin.namespace}`);
}

// Serve built web SPA (Express 5 safe fallback middleware)
const webDist = getWebDistDir();
if (fs.existsSync(webDist)) {
  app.use(express.static(webDist));
  app.use((req, res, next) => {
    if (
      req.method !== 'GET' ||
      req.path.startsWith('/api/') ||
      req.path.startsWith('/socket.io/') ||
      req.path.startsWith('/audio/')
    ) {
      return next();
    }
    res.sendFile(path.join(webDist, 'index.html'));
  });
}

// Final error handler (multer limits, malformed JSON, unexpected errors)
app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
  if (err && typeof err === 'object' && 'code' in err && (err as { code?: string }).code === 'LIMIT_FILE_SIZE') {
    res.status(413).json({ error: 'Yüklenen dosya boyutu sınırı aşıyor (en fazla 25 MB).' });
    return;
  }
  if (err instanceof SyntaxError && 'status' in err && (err as { status?: number }).status === 400) {
    res.status(400).json({ error: 'Geçersiz JSON isteği.' });
    return;
  }
  console.warn('[http] Beklenmeyen hata:', err instanceof Error ? err.message : String(err));
  if (!res.headersSent) {
    res.status(500).json({ error: 'Sunucu hatası oluştu.' });
  }
});

function openBrowserUrl(url: string): void {
  const cmd = process.platform === 'win32' ? 'cmd' : process.platform === 'darwin' ? 'open' : 'xdg-open';
  const args = process.platform === 'win32' ? ['/c', 'start', '', url] : [url];
  const child = spawn(cmd, args, { detached: true, stdio: 'ignore' });
  child.on('error', () => {});
  child.unref();
}

async function startServer(): Promise<void> {
  const { port, fallbackFrom } = await listenOnAvailablePort(server, PREFERRED_PORT, {
    host: '0.0.0.0',
    maxAttempts: 50,
    strict: isStrictPortEnabled(),
  });
  activePort = port;
  const lan = detectLanInterfaces();
  console.log('');
  if (fallbackFrom !== null) {
    console.log(`[server] Port ${fallbackFrom} kullanımda — otomatik olarak ${activePort} portuna geçildi.`);
  }
  console.log('====================================================');
  console.log('  FUN-TIME PARTİ PLATFORMU HAZIR!');
  console.log(`  TV / Ana Ekran : http://localhost:${activePort}`);
  if (lan[0]) {
    console.log(`  Yerel Ağ (LAN) : http://${lan[0].address}:${activePort}`);
  }
  if (process.env.PUBLIC_URL) {
    console.log(`  Public URL     : ${process.env.PUBLIC_URL}`);
  }
  console.log(`  AI Özellikleri : ${aiService.isConfigured() ? 'AKTİF (NVIDIA NIM)' : 'ŞABLON YEDEK MODU'}`);
  console.log('====================================================');
  console.log('');

  if (process.argv.includes('--open') && !process.argv.includes('--no-open')) {
    openBrowserUrl(`http://localhost:${activePort}`);
  }
}

startServer().catch((err) => {
  console.error('[server] Başlatılamadı:', err instanceof Error ? err.message : String(err));
  process.exit(1);
});

function gracefulShutdown() {
  console.log('[server] Kapatılıyor...');
  hub.dispose();
  rateLimiter.dispose();
  shutdownOcrWorker();
  shutdownTts();
  cleanupAllTempPhotos();
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 2500).unref();
}

process.on('SIGINT', gracefulShutdown);
process.on('SIGTERM', gracefulShutdown);
