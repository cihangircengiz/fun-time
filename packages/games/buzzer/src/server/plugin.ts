import type { Request, Response } from 'express';
import type { Namespace, Socket } from 'socket.io';
import type {
  GameInitOptions,
  GamePluginContext,
  HubPlayer,
  ServerGamePlugin,
} from '@fun-time/shared';
import type { ClientToServerEvents, ServerToClientEvents } from '../shared/types.ts';
import { generateAiBuzzerList } from './aiListGenerator.ts';
import { GameManager } from './gameManager.ts';

interface MusicPreviewEntry {
  previewUrl: string;
  artworkUrl?: string;
  artistName: string;
  trackName: string;
  genre?: string;
  source: 'itunes' | 'deezer';
  cachedAt: number;
}

const musicPreviewCache = new Map<string, MusicPreviewEntry>();
const MUSIC_CACHE_TTL_MS = 10 * 60 * 1000;
const MUSIC_CACHE_MAX_SIZE = 500;

function setMusicCache(key: string, entry: MusicPreviewEntry): void {
  if (musicPreviewCache.size >= MUSIC_CACHE_MAX_SIZE) {
    const oldestKey = musicPreviewCache.keys().next().value;
    if (oldestKey !== undefined) musicPreviewCache.delete(oldestKey);
  }
  musicPreviewCache.set(key, entry);
}

function normalizeTrText(input: string): string {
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

function isGoodMusicMatch(query: string, artistName: string, trackName: string): boolean {
  const qNorm = normalizeTrText(query);
  const aNorm = normalizeTrText(artistName);
  const tNorm = normalizeTrText(trackName);
  if (!qNorm || (!aNorm && !tNorm)) return false;
  const stop = new Set(['the', 'and', 'feat', 'ft', 'official', 'video', 'remix', 'live', 'bir', 've', 'ile']);
  const qTokens = qNorm.split(' ').filter((w) => w.length >= 2 && !stop.has(w));
  if (qTokens.length === 0) return false;
  const artistHits = qTokens.filter((w) => aNorm.includes(w));
  const nonArtistTokens = qTokens.filter((w) => !aNorm.includes(w));
  const trackHits = nonArtistTokens.filter((w) => tNorm.includes(w));
  if (artistHits.length === 0) return false;
  if (nonArtistTokens.length > 0) {
    const ratio = trackHits.length / nonArtistTokens.length;
    if (trackHits.length === 0 || ratio < 0.5) return false;
  }
  return true;
}

async function lookupMusicPreview(query: string): Promise<MusicPreviewEntry | null> {
  const key = query.trim().toLowerCase();
  const cached = musicPreviewCache.get(key);
  if (cached && Date.now() - cached.cachedAt < MUSIC_CACHE_TTL_MS) return cached;

  try {
    const r = await fetch(
      `https://itunes.apple.com/search?term=${encodeURIComponent(query)}&country=TR&media=music&limit=8`,
      { signal: AbortSignal.timeout(6000) },
    );
    if (r.ok) {
      const data = (await r.json()) as { results?: Array<{ previewUrl?: string; artworkUrl100?: string; artistName?: string; trackName?: string; primaryGenreName?: string }> };
      const match = data.results?.find((item) => Boolean(item.previewUrl) && isGoodMusicMatch(query, item.artistName ?? '', item.trackName ?? ''));
      if (match?.previewUrl) {
        const entry: MusicPreviewEntry = {
          previewUrl: match.previewUrl,
          artworkUrl: match.artworkUrl100?.replace('100x100bb', '400x400bb'),
          artistName: match.artistName ?? '',
          trackName: match.trackName ?? '',
          genre: match.primaryGenreName ?? '',
          source: 'itunes',
          cachedAt: Date.now(),
        };
        setMusicCache(key, entry);
        return entry;
      }
    }
  } catch {
    // ignore
  }

  try {
    const r = await fetch(`https://api.deezer.com/search?q=${encodeURIComponent(query)}&limit=8`, { signal: AbortSignal.timeout(6000) });
    if (r.ok) {
      const data = (await r.json()) as { data?: Array<{ preview?: string; title?: string; artist?: { name?: string }; album?: { cover_medium?: string } }> };
      const match = data.data?.find((item) => Boolean(item.preview) && isGoodMusicMatch(query, item.artist?.name ?? '', item.title ?? ''));
      if (match?.preview) {
        const entry: MusicPreviewEntry = {
          previewUrl: match.preview,
          artworkUrl: match.album?.cover_medium,
          artistName: match.artist?.name ?? '',
          trackName: match.title ?? '',
          source: 'deezer',
          cachedAt: Date.now(),
        };
        setMusicCache(key, entry);
        return entry;
      }
    }
  } catch {
    // ignore
  }
  return null;
}

function parseTimeParam(raw: string | null): number {
  if (!raw) return 0;
  if (/^\d+$/.test(raw)) return Math.max(0, Number(raw));
  const match = raw.match(/(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s)?/i);
  if (!match) return 0;
  return Number(match[1] ?? 0) * 3600 + Number(match[2] ?? 0) * 60 + Number(match[3] ?? 0);
}

function parseYouTubeUrl(rawUrl: string): { videoId: string; startSec: number } | null {
  const input = rawUrl.trim();
  if (!input) return null;
  if (/^[a-zA-Z0-9_-]{11}$/.test(input)) return { videoId: input, startSec: 0 };
  try {
    const u = new URL(input.startsWith('http') ? input : `https://${input}`);
    const host = u.hostname.replace(/^www\./i, '').toLowerCase();
    let videoId = '';
    if (host === 'youtu.be') videoId = u.pathname.replace(/^\//, '').slice(0, 11);
    else if (host.endsWith('youtube.com') || host.endsWith('youtube-nocookie.com')) {
      if (u.pathname === '/watch') videoId = u.searchParams.get('v') ?? '';
      else {
        const seg = u.pathname.match(/\/(?:embed|shorts|v|live)\/([a-zA-Z0-9_-]{11})/);
        if (seg) videoId = seg[1];
      }
    }
    if (!/^[a-zA-Z0-9_-]{11}$/.test(videoId)) return null;
    return { videoId, startSec: parseTimeParam(u.searchParams.get('t') || u.searchParams.get('start')) };
  } catch {
    return null;
  }
}

class BuzzerPlugin implements ServerGamePlugin {
  id = 'buzzer' as const;
  namespace = '/game/buzzer';

  private ctx!: GamePluginContext;
  private nsp!: Namespace<ClientToServerEvents, ServerToClientEvents>;
  private manager!: GameManager;

  register(ctx: GamePluginContext): void {
    this.ctx = ctx;
    this.nsp = ctx.io.of(this.namespace) as Namespace<ClientToServerEvents, ServerToClientEvents>;
    this.manager = new GameManager(this.nsp, 'buzzer');
    this.nsp.on('connection', (socket) => this.handleConnection(socket));

    const handleMusicPreview = async (req: Request, res: Response) => {
      const ip = ctx.getClientIp(req);
      if (!ctx.rateLimit.check('buzzer_preview', ip, 60, 60 * 1000)) {
        res.status(429).json({ ok: false, error: 'Önizleme arama limiti aşıldı, biraz bekleyin.' });
        return;
      }
      const q = typeof req.query.q === 'string' ? req.query.q.trim().slice(0, 120) : '';
      if (!q) {
        res.status(400).json({ ok: false, error: 'Arama terimi gerekli.' });
        return;
      }
      const entry = await lookupMusicPreview(q);
      if (!entry) {
        res.status(404).json({ ok: false, error: 'Müzik önizlemesi bulunamadı.' });
        return;
      }
      res.json({ ok: true, previewUrl: entry.previewUrl, artworkUrl: entry.artworkUrl, artistName: entry.artistName, trackName: entry.trackName, source: entry.source });
    };

    const handleAiGenerate = async (req: Request, res: Response) => {
      const ip = ctx.getClientIp(req);
      if (!ctx.rateLimit.check('buzzer_ai', ip, 30, 60 * 60 * 1000)) {
        res.status(429).json({ ok: false, error: 'AI liste limiti aşıldı, biraz bekleyin.' });
        return;
      }
      const body = (req.body ?? {}) as { topic?: string; count?: number; contentType?: 'mixed' | 'music' | 'film' };
      const topic = typeof body.topic === 'string' ? body.topic.trim().slice(0, 120) : '';
      if (!topic) {
        res.status(400).json({ ok: false, error: 'Lütfen bir kategori veya konu yaz.' });
        return;
      }
      const count = typeof body.count === 'number' ? body.count : 8;
      const contentType = body.contentType === 'music' || body.contentType === 'film' ? body.contentType : 'mixed';
      try {
        const result = await generateAiBuzzerList({ topic, count, contentType }, lookupMusicPreview);
        res.json({ ok: true, ...result });
      } catch (err) {
        console.warn('[buzzer] AI liste hatası:', err instanceof Error ? err.message : String(err));
        res.status(500).json({ ok: false, error: 'AI listesi oluşturulamadı.' });
      }
    };

    const handleYoutubeInfo = async (req: Request, res: Response) => {
      const ip = ctx.getClientIp(req);
      if (!ctx.rateLimit.check('buzzer_yt', ip, 60, 60 * 1000)) {
        res.status(429).json({ ok: false, error: 'YouTube doğrulama limiti aşıldı, biraz bekleyin.' });
        return;
      }
      const rawUrl = typeof req.query.url === 'string' ? req.query.url.trim().slice(0, 300) : '';
      const parsed = parseYouTubeUrl(rawUrl);
      if (!parsed) {
        res.status(400).json({ ok: false, error: 'Geçerli bir YouTube linki veya 11 haneli video ID gir.' });
        return;
      }
      try {
        const r = await fetch(`https://www.youtube.com/oembed?url=${encodeURIComponent(`https://www.youtube.com/watch?v=${parsed.videoId}`)}&format=json`, { signal: AbortSignal.timeout(6000) });
        if (r.status === 401 || r.status === 403) {
          res.status(403).json({ ok: false, error: 'Bu videonun sahibi gömmeyi (embed) kapatmış.' });
          return;
        }
        if (!r.ok) {
          res.status(404).json({ ok: false, error: 'YouTube videosu bulunamadı.' });
          return;
        }
        const meta = (await r.json()) as { title?: string; author_name?: string; thumbnail_url?: string };
        res.json({ ok: true, videoId: parsed.videoId, startSec: parsed.startSec, title: meta.title ?? '', author: meta.author_name ?? '', thumbnailUrl: meta.thumbnail_url ?? '' });
      } catch {
        res.status(502).json({ ok: false, error: 'YouTube doğrulaması yapılamadı.' });
      }
    };

    // Primary + legacy aliases so buzzerMediaEngine.ts works unmodified
    ctx.app.get('/api/buzzer/music-preview', handleMusicPreview);
    ctx.app.get('/api/music-preview', handleMusicPreview);
    ctx.app.post('/api/buzzer/ai/generate', handleAiGenerate);
    ctx.app.post('/api/ai/generate-buzzer', handleAiGenerate);
    ctx.app.get('/api/buzzer/youtube-info', handleYoutubeInfo);
    ctx.app.get('/api/youtube-info', handleYoutubeInfo);
  }

  initRoom(roomCode: string, players: HubPlayer[], opts: GameInitOptions): void {
    this.manager.initHubRoom(roomCode, players, opts.onGameFinished, 'buzzer');
  }

  destroyRoom(roomCode: string): void {
    this.manager.destroyRoom(roomCode);
  }

  private isAuthorized(socket: Socket, roomCode: string): boolean {
    const auth = (socket.handshake.auth || {}) as { playerId?: string; pin?: string };
    const pid = (socket.data.playerId || auth.playerId) as string | undefined;
    const modId = this.manager.getModeratorId(roomCode);
    if (pid && modId && pid === modId) return true;
    return this.ctx.hostAuth.isAuthorizedHost(roomCode, {
      isTv: Boolean(socket.data.isTv),
      playerId: pid,
      pin: socket.data.pin || auth.pin,
    });
  }

  private handleConnection(socket: Socket<ClientToServerEvents, ServerToClientEvents>): void {
    const auth = (socket.handshake.auth || {}) as { roomCode?: string; mode?: string; playerId?: string; pin?: string };
    if (auth.pin) socket.data.pin = auth.pin;
    if (auth.playerId) socket.data.playerId = auth.playerId;
    if (auth.mode === 'tv' && auth.roomCode && this.ctx.hostAuth.isAuthorizedHost(auth.roomCode, { pin: auth.pin })) {
      socket.data.isTv = true;
    }

    socket.on('attach_host', (payload, ack) => {
      const pin = String((payload as { pin?: string })?.pin || socket.data.pin || auth.pin || '').trim();
      if (!this.ctx.hostAuth.isAuthorizedHost(payload.roomCode, { pin })) {
        return ack?.({ ok: false, error: 'Yetkisiz TV bağlantısı.' });
      }
      const state = this.manager.attachHost(socket.id, payload.roomCode);
      if (!state) return ack?.({ ok: false, error: 'Oda bulunamadı.' });
      socket.data.isTv = true;
      socket.data.pin = pin;
      socket.join(state.roomCode);
      ack?.({ ok: true, data: { state } });
    });

    socket.on('reconnect_player', (payload, ack) => {
      const res = this.manager.reconnectPlayer(socket.id, payload.roomCode, payload.playerId);
      if (!res.ok) return ack?.({ ok: false, error: res.error });
      socket.data.playerId = res.playerId;
      socket.join(res.roomCode);
      ack?.({ ok: true, data: { playerId: res.playerId, roomCode: res.roomCode, state: res.state } });
    });

    socket.on('join_room', (payload, ack) => {
      const res = this.manager.joinRoom(socket.id, payload.roomCode, payload.name, payload.avatar);
      if (!res.ok) return ack?.({ ok: false, error: res.error });
      socket.data.playerId = res.playerId;
      socket.join(res.roomCode);
      ack?.({ ok: true, data: { playerId: res.playerId, roomCode: res.roomCode, state: res.state } });
    });

    socket.on('update_buzzer_settings', (payload, ack) => {
      if (!this.isAuthorized(socket, payload.roomCode)) return ack?.({ ok: false, error: 'Yetkisiz işlem.' });
      const res = this.manager.updateBuzzerSettings(payload.roomCode, payload);
      ack?.(res);
    });

    socket.on('kick_player', (payload, ack) => {
      if (!this.isAuthorized(socket, payload.roomCode)) return ack?.({ ok: false, error: 'Yetkisiz işlem.' });
      const res = this.manager.kickPlayer(payload.roomCode, payload.targetPlayerId);
      ack?.(res);
    });

    socket.on('start_game', (payload, ack) => {
      if (!this.isAuthorized(socket, payload.roomCode)) return ack?.({ ok: false, error: 'Yetkisiz işlem.' });
      const res = this.manager.startGame(payload.roomCode);
      ack?.(res);
    });

    socket.on('play_again', (payload, ack) => {
      if (!this.isAuthorized(socket, payload.roomCode)) return ack?.({ ok: false, error: 'Yetkisiz işlem.' });
      const res = this.manager.playAgain(payload.roomCode);
      ack?.(res);
    });

    socket.on('return_to_lobby', (payload, ack) => {
      if (!this.isAuthorized(socket, payload.roomCode)) return ack?.({ ok: false, error: 'Yetkisiz işlem.' });
      const res = this.manager.returnToLobby(payload.roomCode);
      ack?.(res);
    });

    socket.on('send_reaction', (payload, ack) => {
      if (!socket.data.isTv && (!socket.data.playerId || payload.playerId !== socket.data.playerId)) {
        return ack?.({ ok: false, error: 'Yetkisiz işlem.' });
      }
      const res = this.manager.sendReaction(payload.roomCode, payload.playerId, payload.emoji);
      ack?.(res);
    });

    socket.on('buzzer_press', (payload, ack) => {
      this.manager.handleBuzzerPress(payload, ack);
    });

    socket.on('buzzer_reveal_hint', (payload, ack) => {
      if (!this.isAuthorized(socket, payload.roomCode)) return ack?.({ ok: false, error: 'Yetkisiz işlem.' });
      const res = this.manager.buzzerRevealHint(payload.roomCode);
      ack?.(res);
    });

    socket.on('buzzer_judge', (payload, ack) => {
      if (!this.isAuthorized(socket, payload.roomCode)) return ack?.({ ok: false, error: 'Yetkisiz işlem.' });
      const res = this.manager.buzzerJudge(payload.roomCode, payload.correct);
      ack?.(res);
    });

    socket.on('buzzer_skip_reveal', (payload, ack) => {
      if (!this.isAuthorized(socket, payload.roomCode)) return ack?.({ ok: false, error: 'Yetkisiz işlem.' });
      const res = this.manager.buzzerSkipReveal(payload.roomCode);
      ack?.(res);
    });

    socket.on('buzzer_next_question', (payload, ack) => {
      if (!this.isAuthorized(socket, payload.roomCode)) return ack?.({ ok: false, error: 'Yetkisiz işlem.' });
      const res = this.manager.buzzerNextQuestion(payload.roomCode);
      ack?.(res);
    });

    socket.on('buzzer_media_sync', (payload) => {
      if (!this.isAuthorized(socket, payload.roomCode)) return;
      this.manager.buzzerMediaSync(payload);
    });

    socket.on('buzzer_media_command', (payload, ack) => {
      if (!this.isAuthorized(socket, payload.roomCode)) return ack?.({ ok: false, error: 'Yetkisiz işlem.' });
      const res = this.manager.buzzerMediaCommand(payload.roomCode, payload.command);
      ack?.(res);
    });

    socket.on('buzzer_add_custom_question', (payload, ack) => {
      if (!this.isAuthorized(socket, payload.roomCode)) return ack?.({ ok: false, error: 'Yetkisiz işlem.' });
      const res = this.manager.addCustomBuzzerQuestion(payload);
      ack?.(res.ok ? { ok: true, data: { item: res.item } } : { ok: false, error: res.error });
    });

    socket.on('buzzer_remove_custom_question', (payload, ack) => {
      if (!this.isAuthorized(socket, payload.roomCode)) return ack?.({ ok: false, error: 'Yetkisiz işlem.' });
      const res = this.manager.removeCustomBuzzerQuestion(payload.roomCode, payload.questionId);
      ack?.(res);
    });

    socket.on('buzzer_add_bulk_questions', (payload, ack) => {
      if (!this.isAuthorized(socket, payload.roomCode)) return ack?.({ ok: false, error: 'Yetkisiz işlem.' });
      const res = this.manager.addBulkCustomBuzzerQuestions(payload.roomCode, payload.items, payload.switchToCustomPack);
      ack?.(res.ok ? { ok: true, data: { added: res.added, total: res.total } } : { ok: false, error: res.error });
    });

    socket.on('buzzer_clear_custom_questions', (payload, ack) => {
      if (!this.isAuthorized(socket, payload.roomCode)) return ack?.({ ok: false, error: 'Yetkisiz işlem.' });
      const res = this.manager.clearCustomBuzzerQuestions(payload.roomCode);
      ack?.(res);
    });

    socket.on('disconnect', () => {
      this.manager.handleDisconnect(socket.id);
    });
  }
}

export const buzzerPlugin = new BuzzerPlugin();
