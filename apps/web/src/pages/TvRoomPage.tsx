import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Award,
  Camera,
  Copy,
  Crown,
  Eye,
  EyeOff,
  Home,
  Maximize2,
  Mic,
  MicOff,
  Play,
  Radio,
  Snowflake,
  Sparkles,
  Trophy,
  UserX,
  Users,
  Wifi,
  X,
} from 'lucide-react';
import {
  GAME_CATALOG,
  HUB_C2S,
  HUB_S2C,
  buildHubTtsUrl,
  getHubVoiceOption,
  getHubVoiceSettings,
  subscribeHubVoiceSettings,
  type GameId,
  type HubAck,
  type HubNetworkInfo,
  type HubRadioState,
  type HubReactionEvent,
  type HubRoomSnapshot,
  type HubVoiceSettings,
  type PartyPhoto,
} from '@fun-time/shared';
import { AvatarBadge, HirsizvarTvView } from '@fun-time/game-hirsizvar/client';
import { HotPotatoTvView } from '@fun-time/game-hot-potato/client';
import { BuzzerTvView } from '@fun-time/game-buzzer/client';
import { TabubuTvView } from '@fun-time/game-tabubu/client';
import { TombalakTvView } from '@fun-time/game-tombalak/client';
import { KnowledgeTvView } from '@fun-time/game-knowledge-power/client';
import { ClosingCeremonyModal } from '../components/ClosingCeremonyModal.tsx';
import { HubDock } from '../components/HubDock.tsx';
import { HubStage3D } from '../components/HubStage3D.tsx';
import { MemoryWallBackdrop } from '../components/MemoryWallBackdrop.tsx';
import { NewYearShellLayer } from '../components/NewYearShellLayer.tsx';
import { NightLeaderboardModal } from '../components/NightLeaderboardModal.tsx';
import { PhotoAlbumModal } from '../components/PhotoAlbumModal.tsx';
import { PhotoWallOverlay } from '../components/PhotoWallOverlay.tsx';
import { RadioModal } from '../components/RadioModal.tsx';
import { ThreeReactionStage } from '../components/ThreeReactionStage.tsx';
import { VoiceSettingsModal } from '../components/VoiceSettingsModal.tsx';
import { audioBus } from '../platform/audioBus.ts';
import { getHubSocket, loadTvSession, saveTvSession } from '../platform/hubSocket.ts';
import { radioManager, type RadioState } from '../platform/radioManager.ts';

function CountdownBadge() {
  const [nowMs, setNowMs] = useState(Date.now());
  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);
  const nextYear = new Date(nowMs).getFullYear() + 1;
  const diff = Math.max(0, new Date(nextYear, 0, 1, 0, 0, 0, 0).getTime() - nowMs);
  const days = Math.floor(diff / 86400000);
  const hours = Math.floor((diff % 86400000) / 3600000);
  const mins = Math.floor((diff % 3600000) / 60000);
  const secs = Math.floor((diff % 60000) / 1000);
  const pad = (n: number) => String(n).padStart(2, '0');
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-300/40 bg-slate-950/65 px-3 py-1 text-[11px] font-extrabold text-amber-100 backdrop-blur-md">
      <Sparkles className="h-3.5 w-3.5 text-amber-300" />
      <span>{nextYear}’e</span>
      <span className="font-mono text-amber-300">
        {days > 0 ? `${days}g ` : ''}
        {pad(hours)}:{pad(mins)}:{pad(secs)}
      </span>
    </span>
  );
}

export function TvRoomPage({ initialCode, onGoHome }: { initialCode?: string; onGoHome: () => void }) {
  const [room, setRoom] = useState<HubRoomSnapshot | null>(null);
  const [network, setNetwork] = useState<HubNetworkInfo | null>(null);
  const [radio, setRadio] = useState<RadioState>(() => radioManager.getState());
  const [showPin, setShowPin] = useState(false);
  const [qrExpanded, setQrExpanded] = useState(false);
  const [radioOpen, setRadioOpen] = useState(false);
  const [voiceOpen, setVoiceOpen] = useState(false);
  const [voiceSettings, setVoiceSettings] = useState<HubVoiceSettings>(() => getHubVoiceSettings());
  const [photosOpen, setPhotosOpen] = useState(false);
  const [leaderboardOpen, setLeaderboardOpen] = useState(false);
  const [reactions, setReactions] = useState<HubReactionEvent[]>([]);
  const [livePolaroids, setLivePolaroids] = useState<PartyPhoto[]>([]);
  const [roomPhotos, setRoomPhotos] = useState<PartyPhoto[]>([]);
  const [newestPhotoId, setNewestPhotoId] = useState<string | null>(null);
  const [midnightSeq, setMidnightSeq] = useState(0);
  const [hoveredAccent, setHoveredAccent] = useState('#f59e0b');
  const [toast, setToast] = useState('');
  const [copied, setCopied] = useState(false);
  const roomRef = useRef<HubRoomSnapshot | null>(null);
  roomRef.current = room;
  const activeGameRef = useRef<GameId | null>(null);
  activeGameRef.current = room?.activeGame ?? null;
  const photoAudioRef = useRef<HTMLAudioElement | null>(null);
  const newestTimerRef = useRef<number | null>(null);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast((prev) => (prev === msg ? '' : prev)), 3600);
  }, []);

  const refreshNetwork = useCallback(async (roomCode: string) => {
    try {
      const res = await fetch(`/api/network?room=${encodeURIComponent(roomCode)}`);
      if (res.ok) setNetwork((await res.json()) as HubNetworkInfo);
    } catch {
      // ignore
    }
  }, []);

  const refreshRoomPhotos = useCallback(async (roomCode: string) => {
    try {
      const res = await fetch(`/api/rooms/${encodeURIComponent(roomCode)}/photos`);
      if (res.ok) {
        const data = (await res.json()) as { photos?: PartyPhoto[] };
        setRoomPhotos(data.photos || []);
      }
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    if (room?.roomCode) {
      void refreshRoomPhotos(room.roomCode);
    }
  }, [room?.roomCode, room?.photoCount, refreshRoomPhotos]);

  useEffect(() => radioManager.subscribe(setRadio), []);
  useEffect(() => subscribeHubVoiceSettings(setVoiceSettings), []);

  useEffect(() => {
    if (!qrExpanded) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setQrExpanded(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [qrExpanded]);

  const handleCloseVoice = useCallback(() => setVoiceOpen(false), []);

  const handleDuckTts = useCallback((active: boolean) => {
    if (active) audioBus.acquire('game-tts', 'duck');
    else audioBus.release('game-tts');
  }, []);

  const handleDuckMedia = useCallback((active: boolean) => {
    if (active) audioBus.acquire('game-media', 'mute');
    else audioBus.release('game-media');
  }, []);

  useEffect(() => {
    const socket = getHubSocket();

    const attachOrCreate = () => {
      const saved = loadTvSession();
      const targetCode = (initialCode || saved?.roomCode || '').toUpperCase();
      const targetPin = targetCode === saved?.roomCode ? saved?.hostPin : undefined;

      if (targetCode) {
        socket.emit(
          HUB_C2S.ATTACH_TV,
          { roomCode: targetCode, hostPin: targetPin },
          (res: HubAck<{ roomCode: string; hostPin: string }>) => {
            if (res.ok && res.data) {
              saveTvSession({ roomCode: res.data.roomCode, hostPin: res.data.hostPin });
              window.history.replaceState(null, '', `/room/${res.data.roomCode}`);
              void refreshNetwork(res.data.roomCode);
              return;
            }
            socket.emit(HUB_C2S.CREATE_ROOM, {}, (cRes: HubAck<{ roomCode: string; hostPin: string }>) => {
              if (cRes.ok && cRes.data) {
                saveTvSession({ roomCode: cRes.data.roomCode, hostPin: cRes.data.hostPin });
                window.history.replaceState(null, '', `/room/${cRes.data.roomCode}`);
                void refreshNetwork(cRes.data.roomCode);
              }
            });
          },
        );
      } else {
        socket.emit(HUB_C2S.CREATE_ROOM, {}, (cRes: HubAck<{ roomCode: string; hostPin: string }>) => {
          if (cRes.ok && cRes.data) {
            saveTvSession({ roomCode: cRes.data.roomCode, hostPin: cRes.data.hostPin });
            window.history.replaceState(null, '', `/room/${cRes.data.roomCode}`);
            void refreshNetwork(cRes.data.roomCode);
          }
        });
      }
    };

    const onState = (next: HubRoomSnapshot) => {
      setRoom(next);
    };
    const onReaction = (rx: HubReactionEvent) => {
      setReactions((prev) => [...prev.slice(-18), rx]);
      window.setTimeout(() => setReactions((prev) => prev.filter((r) => r.id !== rx.id)), 3600);
    };
    const onPhoto = (photo: PartyPhoto) => {
      const displayMs = photo.style && photo.style !== 'classic' ? 12_000 : 9_000;
      setLivePolaroids((prev) => [photo, ...prev].slice(0, 3));
      window.setTimeout(() => setLivePolaroids((prev) => prev.filter((p) => p.id !== photo.id)), displayMs);

      setRoomPhotos((prev) => [photo, ...prev.filter((p) => p.id !== photo.id)].slice(0, 60));
      setNewestPhotoId(photo.id);
      if (newestTimerRef.current) window.clearTimeout(newestTimerRef.current);
      newestTimerRef.current = window.setTimeout(() => {
        setNewestPhotoId((curr) => (curr === photo.id ? null : curr));
        newestTimerRef.current = null;
      }, 6500);

      const ag = activeGameRef.current;
      const canSpeakPhoto = !ag || ag === 'hot-potato' || ag === 'tabubu';
      if (photo.aiVoiceLine && getHubVoiceSettings().enabled && canSpeakPhoto) {
        if (photoAudioRef.current) {
          photoAudioRef.current.pause();
          photoAudioRef.current = null;
        }
        audioBus.acquire('photo-roast', 'duck');
        const audio = new Audio(buildHubTtsUrl(photo.aiVoiceLine));
        photoAudioRef.current = audio;
        const done = () => {
          if (photoAudioRef.current === audio) {
            photoAudioRef.current = null;
          }
          audioBus.release('photo-roast');
        };
        audio.onended = done;
        audio.onerror = done;
        audio.play().catch(done);
      }
    };
    const onPhotoDeleted = (payload: { id?: string }) => {
      if (!payload?.id) return;
      const targetId = payload.id;
      setRoomPhotos((prev) => prev.filter((p) => p.id !== targetId));
      setLivePolaroids((prev) => prev.filter((p) => p.id !== targetId));
      setNewestPhotoId((curr) => (curr === targetId ? null : curr));
    };
    const onRadioSync = (rState: HubRadioState) => {
      radioManager.applyRemoteSync(rState);
    };
    const onMidnight = () => {
      setMidnightSeq((s) => s + 1);
    };
    const onToast = (p: { message?: string }) => {
      if (p?.message) showToast(p.message);
    };
    const onNetwork = (info: HubNetworkInfo) => setNetwork(info);

    if (socket.connected) attachOrCreate();
    socket.on('connect', attachOrCreate);
    socket.on(HUB_S2C.STATE, onState);
    socket.on(HUB_S2C.REACTION, onReaction);
    socket.on(HUB_S2C.PHOTO_ADDED, onPhoto);
    socket.on(HUB_S2C.PHOTO_DELETED, onPhotoDeleted);
    socket.on(HUB_S2C.RADIO_SYNC, onRadioSync);
    socket.on(HUB_S2C.MIDNIGHT_CELEBRATION, onMidnight);
    socket.on(HUB_S2C.TOAST, onToast);
    socket.on(HUB_S2C.NETWORK_UPDATED, onNetwork);

    return () => {
      if (newestTimerRef.current) {
        window.clearTimeout(newestTimerRef.current);
        newestTimerRef.current = null;
      }
      if (photoAudioRef.current) {
        photoAudioRef.current.pause();
        photoAudioRef.current = null;
        audioBus.release('photo-roast');
      }
      socket.off('connect', attachOrCreate);
      socket.off(HUB_S2C.STATE, onState);
      socket.off(HUB_S2C.REACTION, onReaction);
      socket.off(HUB_S2C.PHOTO_ADDED, onPhoto);
      socket.off(HUB_S2C.PHOTO_DELETED, onPhotoDeleted);
      socket.off(HUB_S2C.RADIO_SYNC, onRadioSync);
      socket.off(HUB_S2C.MIDNIGHT_CELEBRATION, onMidnight);
      socket.off(HUB_S2C.TOAST, onToast);
      socket.off(HUB_S2C.NETWORK_UPDATED, onNetwork);
    };
  }, [initialCode, refreshNetwork, showToast]);

  const emitAck = (event: string, payload?: unknown, onOk?: () => void) => {
    getHubSocket().emit(event, payload ?? {}, (res: HubAck) => {
      if (res && !res.ok && res.error) showToast(res.error);
      else if (res?.ok) onOk?.();
    });
  };

  const handleLaunchGame = (gameId: GameId) => {
    emitAck(HUB_C2S.LAUNCH_GAME, { gameId });
  };

  const handleSelectIp = async (ip: string) => {
    if (!room) return;
    await fetch('/api/network/select', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(room.hostPin ? { 'x-host-pin': room.hostPin } : {}),
      },
      body: JSON.stringify({ roomCode: room.roomCode, ip }),
    });
  };

  const copyJoinUrl = () => {
    if (!network?.playUrl) return;
    navigator.clipboard?.writeText(network.playUrl).catch(() => {});
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1800);
  };

  if (!room) {
    return (
      <div className="relative flex min-h-screen items-center justify-center">
        <HubStage3D mode="lobby" newYearMode accentColor="#f59e0b" />
        <div className="ft-glass relative z-10 rounded-3xl px-8 py-6 text-center">
          <div className="text-4xl mb-2">🎉</div>
          <div className="text-lg font-black text-white">Fun-Time odası hazırlanıyor...</div>
        </div>
      </div>
    );
  }

  // Render active game view seamlessly while keeping shell overlays & radio mounted!
  const renderActiveGame = () => {
    if (!room.activeGame) return null;
    if (room.activeGame === 'hirsizvar') {
      return (
        <HirsizvarTvView
          roomCode={room.roomCode}
          hostPin={room.hostPin}
          onDuckAudio={handleDuckTts}
          onReturnToHub={() => emitAck(HUB_C2S.RETURN_TO_LOBBY)}
        />
      );
    }
    if (room.activeGame === 'hot-potato') {
      return (
        <HotPotatoTvView
          roomCode={room.roomCode}
          hostPin={room.hostPin}
          onReturnToHub={() => emitAck(HUB_C2S.RETURN_TO_LOBBY)}
        />
      );
    }
    if (room.activeGame === 'buzzer') {
      return (
        <BuzzerTvView
          roomCode={room.roomCode}
          hostPin={room.hostPin}
          onDuckAudio={handleDuckMedia}
          onReturnToHub={() => emitAck(HUB_C2S.RETURN_TO_LOBBY)}
        />
      );
    }
    if (room.activeGame === 'tabubu') {
      return (
        <TabubuTvView
          roomCode={room.roomCode}
          hostPin={room.hostPin}
          onReturnToHub={() => emitAck(HUB_C2S.RETURN_TO_LOBBY)}
        />
      );
    }
    if (room.activeGame === 'knowledge-power') {
      return (
        <KnowledgeTvView
          roomCode={room.roomCode}
          hostPin={room.hostPin}
          onDuckAudio={handleDuckTts}
          onReturnToHub={() => emitAck(HUB_C2S.RETURN_TO_LOBBY)}
        />
      );
    }
    return (
      <TombalakTvView
        roomCode={room.roomCode}
        hostPin={room.hostPin}
        onDuckAudio={handleDuckTts}
        onOpenRadio={() => setRadioOpen(true)}
        onOpenPhotos={() => setPhotosOpen(true)}
        onOpenAwards={() => emitAck(HUB_C2S.OPEN_CEREMONY)}
      />
    );
  };

  return (
    <div className="relative min-h-screen w-full">
      {room.activeGame ? (
        <>
          <HubDock
            roomCode={room.roomCode}
            activeGame={room.activeGame}
            radio={radio}
            voiceSettings={voiceSettings}
            newYearMode={room.newYearMode}
            photoCount={room.photoCount}
            onReturnToLobby={() => emitAck(HUB_C2S.RETURN_TO_LOBBY)}
            onOpenRadio={() => setRadioOpen(true)}
            onOpenVoice={() => setVoiceOpen(true)}
            onToggleNewYear={() => emitAck(HUB_C2S.TOGGLE_NEW_YEAR)}
            onOpenPhotos={() => setPhotosOpen(true)}
            onOpenLeaderboard={() => setLeaderboardOpen(true)}
            onOpenCeremony={() => emitAck(HUB_C2S.OPEN_CEREMONY)}
          />
          <div className="fixed inset-x-0 top-12 bottom-0 overflow-hidden [transform:translate3d(0,0,0)]">
            {renderActiveGame()}
          </div>
        </>
      ) : (
        <>
          {/* Ambient 3D Aurora & Starfield behind the Lobby */}
          <HubStage3D
            mode="lobby"
            variant="ambient"
            newYearMode={room.newYearMode}
            accentColor={hoveredAccent}
          />
          <div
            className="pointer-events-none fixed inset-0 z-[1]"
            style={{
              background:
                'linear-gradient(180deg, rgba(7,11,26,0.34) 0%, rgba(7,11,26,0.08) 38%, rgba(7,11,26,0.58) 78%, rgba(7,11,26,0.8) 100%)',
            }}
            aria-hidden="true"
          />

          {/* Persistent Accumulating Polaroid Memory Wall in Lobby Background */}
          <MemoryWallBackdrop photos={roomPhotos} newestPhotoId={newestPhotoId} />

          <div className="relative z-10 mx-auto max-w-[1440px] space-y-5 px-4 py-4 pb-16 sm:px-6">
            {/* Lobby Top Bar */}
            <header className="ft-glass flex flex-wrap items-center justify-between gap-3 rounded-3xl px-5 py-3">
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={onGoHome}
                  className="flex h-10 w-10 items-center justify-center rounded-2xl bg-white/10 text-slate-200 hover:bg-white/20"
                  title="Ana sayfa"
                >
                  <Home className="h-5 w-5" />
                </button>
                <div>
                  <h1 className="text-2xl font-black tracking-tight text-white">
                    Fun-<span className="text-amber-300">Time</span>
                  </h1>
                  <p className="text-xs font-semibold text-slate-200/85">
                    Canlı 3D Parti Lobisi · {room.players.length} Oyuncu Bağlı
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setRadioOpen(true)}
                  className={`flex items-center gap-1.5 rounded-full px-3.5 py-2 text-xs font-extrabold transition ${
                    radio.playing
                      ? 'bg-amber-400 text-slate-950'
                      : 'bg-white/10 text-slate-100 hover:bg-white/20'
                  }`}
                >
                  <Radio className="h-4 w-4" />
                  <span>{radio.playing ? radio.station.name : 'Radyo'}</span>
                </button>

                <button
                  type="button"
                  onClick={() => setVoiceOpen(true)}
                  className={`flex items-center gap-1.5 rounded-full px-3.5 py-2 text-xs font-extrabold transition ${
                    voiceSettings.enabled
                      ? 'bg-emerald-500/25 text-emerald-100 hover:bg-emerald-500/35'
                      : 'bg-white/10 text-slate-300 hover:bg-white/20'
                  }`}
                >
                  {voiceSettings.enabled ? <Mic className="h-4 w-4" /> : <MicOff className="h-4 w-4" />}
                  <span>
                    {voiceSettings.enabled
                      ? `Ses: ${getHubVoiceOption(voiceSettings.voiceId).name}`
                      : 'Ses: Kapalı'}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => emitAck(HUB_C2S.TOGGLE_NEW_YEAR)}
                  className={`flex items-center gap-1.5 rounded-full px-3.5 py-2 text-xs font-extrabold transition ${
                    room.newYearMode
                      ? 'bg-sky-400 text-slate-950'
                      : 'bg-white/10 text-slate-200 hover:bg-white/20'
                  }`}
                >
                  <Snowflake className="h-4 w-4" />
                  Yılbaşı: {room.newYearMode ? 'Açık' : 'Kapalı'}
                </button>

                <button
                  type="button"
                  onClick={() => setPhotosOpen(true)}
                  className="flex items-center gap-1.5 rounded-full bg-white/10 px-3.5 py-2 text-xs font-extrabold text-white hover:bg-white/20"
                >
                  <Camera className="h-4 w-4" /> Anılar {room.photoCount > 0 ? `(${room.photoCount})` : ''}
                </button>

                <button
                  type="button"
                  onClick={() => setLeaderboardOpen(true)}
                  className="flex items-center gap-1.5 rounded-full border border-amber-300/35 bg-amber-400/20 px-3.5 py-2 text-xs font-extrabold text-amber-200 hover:bg-amber-400/30"
                >
                  <Trophy className="h-4 w-4" /> Skor
                </button>

                <button
                  type="button"
                  onClick={() => emitAck(HUB_C2S.OPEN_CEREMONY)}
                  className="flex items-center gap-1.5 rounded-full bg-gradient-to-r from-amber-400 to-rose-500 px-3.5 py-2 text-xs font-black text-slate-950"
                >
                  <Award className="h-4 w-4" /> Ödül Töreni
                </button>
              </div>
            </header>

            {/* Main Grid: QR + Players | Live 3D Stage Window + 5 Games */}
            <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
              {/* Left Column */}
              <aside className="space-y-4 lg:col-span-4">
                <div className="ft-glass rounded-3xl p-4 text-center space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="text-left leading-none">
                      <div className="text-[10px] font-extrabold uppercase tracking-wider text-amber-300/90">
                        Oda Kodu
                      </div>
                      <div className="mt-0.5 font-mono text-3xl font-black tracking-[0.18em] text-amber-300 sm:text-4xl">
                        {room.roomCode}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setShowPin((v) => !v)}
                      className="inline-flex shrink-0 items-center gap-1 rounded-full bg-white/10 px-2.5 py-1.5 text-[11px] font-bold text-slate-200 hover:bg-white/20"
                    >
                      {showPin ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                      PIN: {showPin ? room.hostPin : '••••'}
                    </button>
                  </div>

                  {network?.qrDataUrl && (
                    <button
                      type="button"
                      onClick={() => setQrExpanded(true)}
                      title="Tam ekran büyük QR aç"
                      className="group relative mx-auto block w-full max-w-[235px] aspect-square rounded-2xl border-4 border-amber-300 bg-white p-2.5 shadow-2xl transition hover:scale-[1.015] hover:border-amber-200 xl:max-w-[255px]"
                    >
                      <img
                        src={network.qrDataUrl}
                        alt="Katılım QR Kodu"
                        className="h-full w-full object-contain"
                        style={{ imageRendering: 'pixelated' }}
                      />
                      <span className="absolute bottom-2 right-2 inline-flex items-center gap-1 rounded-full bg-slate-950/85 px-2.5 py-1 text-[10px] font-extrabold text-amber-200 shadow-lg backdrop-blur group-hover:bg-amber-400 group-hover:text-slate-950">
                        <Maximize2 className="h-3 w-3" /> Tam Ekran Büyüt
                      </span>
                    </button>
                  )}

                  {network && (
                    <div className="space-y-2">
                      <button
                        type="button"
                        onClick={copyJoinUrl}
                        className="flex w-full items-center justify-center gap-2 rounded-xl bg-white/10 px-3 py-2 text-xs font-bold text-slate-100 hover:bg-white/20"
                      >
                        <Copy className="h-3.5 w-3.5" />
                        <span className="truncate">{copied ? 'Kopyalandı!' : network.playUrl}</span>
                      </button>

                      {!network.isPublic && network.interfaces.length > 1 && (
                        <div className="flex items-center gap-2 rounded-xl bg-slate-950/55 px-3 py-1.5 text-xs">
                          <Wifi className="h-3.5 w-3.5 text-sky-300" />
                          <select
                            value={network.selectedIp}
                            onChange={(e) => void handleSelectIp(e.target.value)}
                            className="flex-1 bg-transparent font-bold text-slate-200 outline-none"
                          >
                            {network.interfaces.map((iface) => (
                              <option key={iface.address} value={iface.address} className="bg-slate-900">
                                {iface.name} ({iface.address})
                              </option>
                            ))}
                          </select>
                        </div>
                      )}
                    </div>
                  )}
                </div>

                {/* Connected Players + Embedded Live 3D Party Stage */}
                <div className="ft-glass rounded-3xl p-4 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="flex items-center gap-2 text-sm font-black text-white sm:text-base">
                      <Users className="h-4 w-4 text-emerald-300" /> Oyuncular ({room.players.length})
                    </h2>
                    <span className="inline-flex items-center gap-1 rounded-full border border-amber-300/30 bg-slate-950/55 px-2.5 py-0.5 text-[10px] font-extrabold text-amber-200">
                      <Sparkles className="h-3 w-3 text-amber-300" />
                      {room.players.length > 0 ? `${room.players.length} Sahnede` : '3D Önizleme'}
                    </span>
                  </div>

                  <div
                    className="relative overflow-hidden rounded-2xl border border-white/15 shadow-[inset_0_0_32px_rgba(255,255,255,0.05)]"
                    style={{
                      background:
                        'radial-gradient(ellipse 80% 65% at 50% 82%, rgba(245, 158, 11, 0.16), rgba(9, 14, 32, 0.62) 72%)',
                    }}
                  >
                    <HubStage3D
                      mode="lobby"
                      variant="embedded"
                      players={room.players}
                      newYearMode={room.newYearMode}
                      accentColor={hoveredAccent}
                    />
                    <div className="pointer-events-none absolute inset-x-0 bottom-2 flex items-center justify-center px-2">
                      <span className="rounded-full border border-white/10 bg-slate-950/75 px-2.5 py-0.5 text-[10px] font-bold text-slate-200/90 backdrop-blur">
                        {room.players.length === 0
                          ? 'Telefonla QR okutup 3D sahneye çıkın!'
                          : '↔ Sürükleyerek 3D sahneyi çevir'}
                      </span>
                    </div>
                  </div>

                  {room.players.length > 0 && (
                    <div className="grid max-h-[175px] grid-cols-1 gap-2 overflow-y-auto pr-0.5 sm:grid-cols-2 lg:grid-cols-1">
                      {room.players.map((p) => (
                        <div
                          key={p.playerId}
                          className="flex items-center justify-between rounded-2xl border border-white/10 bg-white/8 px-3 py-2"
                        >
                          <div className="flex min-w-0 items-center gap-2.5">
                            <AvatarBadge avatar={p.avatar} size={34} />
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5 truncate text-sm font-extrabold text-white">
                                <span className="truncate">{p.name}</span>
                                {p.isRemoteHost && <Crown className="h-3.5 w-3.5 shrink-0 text-amber-300" />}
                              </div>
                              <div className="text-[10px] font-bold text-slate-300">
                                {p.connected ? '🟢 Çevrimiçi' : '⚪ Bağlantı bekleniyor'}
                              </div>
                            </div>
                          </div>
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              title={p.isRemoteHost ? 'Kumanda yetkisini al' : 'Kumanda yetkisi ver'}
                              onClick={() =>
                                emitAck(
                                  p.isRemoteHost ? HUB_C2S.REVOKE_REMOTE : HUB_C2S.GRANT_REMOTE,
                                  { playerId: p.playerId },
                                  () =>
                                    showToast(
                                      p.isRemoteHost
                                        ? `${p.name} kumanda yetkisi alındı.`
                                        : `👑 ${p.name} artık Parti Kumandası!`,
                                    ),
                                )
                              }
                              className={`rounded-lg p-1.5 transition ${
                                p.isRemoteHost
                                  ? 'border border-amber-300/60 bg-amber-400/25 text-amber-300'
                                  : 'bg-white/5 text-slate-400 hover:bg-white/15 hover:text-amber-200'
                              }`}
                            >
                              <Crown className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              title="Odadan çıkar"
                              onClick={() => emitAck(HUB_C2S.KICK_PLAYER, { playerId: p.playerId })}
                              className="rounded-lg bg-white/5 p-1.5 text-slate-300 hover:bg-rose-500/25 hover:text-rose-200"
                            >
                              <UserX className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </aside>

              {/* Right Column: Compact Top Bar + Balanced 3x2 6-Game Grid */}
              <main className="flex flex-col space-y-4 lg:col-span-8">
                <div className="ft-glass flex flex-wrap items-center justify-between gap-2.5 rounded-2xl px-4 py-2.5">
                  {room.nightLeaderboard.some((e) => e.totalPoints > 0) ? (
                    <div className="flex flex-wrap items-center gap-2">
                      <div className="flex flex-wrap items-center gap-1.5">
                        {room.nightLeaderboard.slice(0, 3).map((e, i) => (
                          <div
                            key={e.playerId}
                            className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-slate-950/70 px-2.5 py-1 backdrop-blur-md"
                          >
                            <span className="text-sm">{i === 0 ? '🥇' : i === 1 ? '🥈' : '🥉'}</span>
                            <AvatarBadge avatar={e.avatar} size={22} />
                            <span className="max-w-[96px] truncate text-xs font-extrabold text-white">{e.name}</span>
                            <span className="text-[11px] font-black text-amber-300">{e.totalPoints}p</span>
                          </div>
                        ))}
                      </div>
                      <button
                        type="button"
                        onClick={() => setLeaderboardOpen(true)}
                        className="rounded-full border border-amber-300/35 bg-slate-950/70 px-3 py-1 text-[11px] font-extrabold text-amber-300 backdrop-blur-md hover:bg-slate-900"
                      >
                        Tüm Skor
                      </button>
                    </div>
                  ) : (
                    <span className="inline-flex items-center gap-1.5 text-xs font-extrabold text-amber-200">
                      <Sparkles className="h-3.5 w-3.5 text-amber-300" />
                      Bir oyun seç ve partiyi başlat · 1 kez katıl, hep oyna
                    </span>
                  )}

                  {room.newYearMode ? (
                    <CountdownBadge />
                  ) : (
                    <span className="rounded-full border border-white/15 bg-slate-950/55 px-3 py-1 text-[11px] font-bold text-slate-200 backdrop-blur-md">
                      Oyun kartına gel, 3D sahne ışığı değişsin ✨
                    </span>
                  )}
                </div>

                {/* Balanced Luminous 6-Game Grid (3x2 on desktop, 2x3 on tablet) */}
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
                  {GAME_CATALOG.map((g) => (
                    <div
                      key={g.id}
                      onMouseEnter={() => setHoveredAccent(g.accentFrom)}
                      onMouseLeave={() => setHoveredAccent('#f59e0b')}
                      className="ft-glass flex flex-col justify-between rounded-3xl p-4 transition hover:-translate-y-0.5 hover:border-amber-300/60"
                      style={{
                        backgroundImage: `linear-gradient(135deg, ${g.accentFrom}42, ${g.accentTo}26)`,
                      }}
                    >
                      <div>
                        <div className="flex items-start gap-2.5">
                          <span className="text-3xl leading-none">{g.emoji}</span>
                          <div className="min-w-0 flex-1">
                            <h3 className="text-base font-black leading-tight text-white">{g.title}</h3>
                            <p className="text-[11px] font-bold leading-snug text-amber-200/90">{g.subtitle}</p>
                            <span className="mt-1 inline-block rounded-full bg-slate-950/55 px-2 py-0.5 text-[10px] font-extrabold text-slate-200">
                              {g.recommendedPlayers}
                            </span>
                          </div>
                        </div>
                        <p className="mt-2 line-clamp-2 text-xs font-medium text-slate-100/90">{g.description}</p>
                        <div className="mt-2 flex flex-wrap gap-1">
                          {g.tags.slice(0, 3).map((t) => (
                            <span
                              key={t}
                              className="rounded-full border border-white/15 bg-slate-950/40 px-2 py-0.5 text-[10px] font-extrabold text-slate-100"
                            >
                              {t}
                            </span>
                          ))}
                        </div>
                      </div>

                      <div className="mt-3.5 flex items-center justify-between gap-2">
                        <span className="truncate text-[11px] font-bold text-slate-200">
                          {room.players.length >= g.minPlayers
                            ? '✅ Hazır'
                            : g.supportsBots
                              ? `🤖 Bot destekli`
                              : `Önerilen ${g.minPlayers}+`}
                        </span>
                        <button
                          type="button"
                          onClick={() => handleLaunchGame(g.id)}
                          className="inline-flex shrink-0 items-center gap-1.5 rounded-2xl bg-amber-400 px-4 py-2 text-xs font-black text-slate-950 shadow-lg transition hover:bg-amber-300"
                        >
                          <Play className="h-3.5 w-3.5 fill-slate-950" /> Başlat
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </main>
            </div>
          </div>
        </>
      )}

      {/* Always-Live Global Overlays */}
      <NewYearShellLayer
        enabled={room.newYearMode}
        midnightTriggerSeq={midnightSeq}
        showCountdownBadge={false}
        playerNames={room.players.map((p) => p.name)}
      />
      <ThreeReactionStage reactions={reactions} />
      <PhotoWallOverlay
        photos={livePolaroids}
        onDismiss={(id) => setLivePolaroids((prev) => prev.filter((p) => p.id !== id))}
      />

      {toast && (
        <div className="pointer-events-none fixed left-1/2 top-16 z-[150] -translate-x-1/2 rounded-full border border-amber-300/50 bg-slate-950/92 px-5 py-2 text-sm font-extrabold text-amber-100 shadow-2xl">
          {toast}
        </div>
      )}

      <RadioModal
        open={radioOpen}
        radio={radio}
        onClose={() => setRadioOpen(false)}
        onSelectStation={(st) => {
          radioManager.setStation(st, true);
          emitAck(HUB_C2S.RADIO_COMMAND, { action: 'set_station', station: st });
        }}
        onTogglePlay={() => {
          radioManager.toggle();
          emitAck(HUB_C2S.RADIO_COMMAND, { action: radio.playing ? 'pause' : 'play' });
        }}
        onChangeVolume={(vol) => {
          radioManager.setVolume(vol);
          emitAck(HUB_C2S.RADIO_COMMAND, { action: 'set_volume', volume: vol });
        }}
      />

      <VoiceSettingsModal open={voiceOpen} onClose={handleCloseVoice} />

      <PhotoAlbumModal
        open={photosOpen}
        roomCode={room.roomCode}
        hostPin={room.hostPin}
        isHost
        onClose={() => setPhotosOpen(false)}
      />

      <NightLeaderboardModal
        open={leaderboardOpen}
        leaderboard={room.nightLeaderboard}
        history={room.gameHistory}
        isHost
        onResetScores={() => emitAck(HUB_C2S.RESET_SCORES)}
        onOpenCeremony={() => emitAck(HUB_C2S.OPEN_CEREMONY)}
        onClose={() => setLeaderboardOpen(false)}
      />

      {/* Fullscreen Couch-Distance TV QR Overlay */}
      {qrExpanded && network?.qrDataUrl && (
        <div
          className="fixed inset-0 z-[145] flex flex-col items-center justify-center bg-slate-950/90 p-5 backdrop-blur-xl"
          onClick={() => setQrExpanded(false)}
          role="dialog"
          aria-modal="true"
          aria-label="Tam Ekran Katılım QR Kodu"
        >
          <button
            type="button"
            onClick={() => setQrExpanded(false)}
            data-tv-close
            aria-label="Kapat"
            className="absolute right-5 top-5 inline-flex items-center gap-1.5 rounded-full border border-white/25 bg-white/10 px-4 py-2 text-sm font-extrabold text-white transition hover:bg-white/20"
          >
            <X className="h-4 w-4" /> Kapat
          </button>

          <div
            className="flex flex-col items-center gap-4 text-center"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex flex-col items-center gap-1">
              <span className="text-xs font-extrabold uppercase tracking-[0.22em] text-amber-300">
                Kameranızı Okutup Katılın
              </span>
              <div className="font-mono text-5xl font-black tracking-[0.25em] text-amber-300 sm:text-6xl">
                {room.roomCode}
              </div>
            </div>

            <div className="w-[min(74vw,56vh,540px)] aspect-square rounded-3xl border-[6px] border-amber-300 bg-white p-4 shadow-[0_0_90px_rgba(251,191,36,0.35)] sm:p-5">
              <img
                src={network.qrDataUrl}
                alt="Büyük Katılım QR Kodu"
                className="h-full w-full object-contain"
                style={{ imageRendering: 'pixelated' }}
              />
            </div>

            <button
              type="button"
              onClick={copyJoinUrl}
              className="inline-flex max-w-[90vw] items-center gap-2 rounded-full border border-white/20 bg-white/10 px-5 py-2 text-sm font-bold text-slate-100 hover:bg-white/20"
            >
              <Copy className="h-4 w-4 shrink-0" />
              <span className="truncate">{copied ? 'Kopyalandı!' : network.playUrl}</span>
            </button>

            <div className="flex max-w-3xl flex-wrap items-center justify-center gap-2">
              <span className="rounded-full bg-emerald-500/20 px-3 py-1 text-xs font-extrabold text-emerald-200 border border-emerald-400/35">
                {room.players.length} Oyuncu Katıldı
              </span>
              {room.players.map((p) => (
                <span
                  key={p.playerId}
                  className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/10 px-2.5 py-1 text-xs font-bold text-white"
                >
                  <AvatarBadge avatar={p.avatar} size={20} />
                  <span>{p.name}</span>
                </span>
              ))}
            </div>
          </div>
        </div>
      )}

      <ClosingCeremonyModal
        open={room.ceremonyOpen}
        leaderboard={room.nightLeaderboard}
        onClose={() => emitAck(HUB_C2S.CLOSE_CEREMONY)}
      />
    </div>
  );
}
