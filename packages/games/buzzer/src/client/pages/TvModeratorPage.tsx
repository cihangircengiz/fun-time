import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  BellRing,
  Flame,
  Heart,
  Music,
  Play,
  RotateCcw,
  Sparkles,
  Trophy,
  Undo2,
  Users,
  Volume2,
  VolumeX,
  X,
  Zap,
  Award,
  Timer,
} from 'lucide-react';
import type {
  BuzzerCatalogItem,
  BuzzerPack,
  BuzzerQuestionType,
  BuzzerSettings,
  BuzzerWrongRule,
  GameMode,
  RoomPublicState,
  ServerInfoResponse,
  Tempo,
} from '../../shared/types';
import { extractYouTubeInfoFromUrl } from '../lib/youtubePlayer';
import { getSocket } from '../lib/socket';
import { soundEngine } from '../lib/soundEngine';
import { ThreeBombScene } from '../components/ThreeBombScene';
import { ThreeBuzzerStudioScene } from '../components/ThreeBuzzerStudioScene';
import { QrJoinPanel } from '../components/QrJoinPanel';
import { PlayerRing } from '../components/PlayerRing';
import { ReactionOverlay, type FloatingReaction } from '../components/ReactionOverlay';
import { BuzzerTvView } from '../components/BuzzerTvView';

const TEMPO_LABELS: Record<Tempo, { label: string; desc: string }> = {
  yavas: { label: 'Yavaş', desc: 'Rahat sohbet & kahkaha' },
  orta: { label: 'Orta', desc: 'Dengeli parti gerilimi' },
  kaos: { label: 'Kaos', desc: 'Hızlı fitil + bol kaos olayı!' },
};

function getHeatLabel(heat: number): string {
  if (heat < 0.3) return 'FIRIN ISINIYOR...';
  if (heat < 0.6) return 'TERLEMEYE BAŞLADI!';
  if (heat < 0.82) return 'DUMANLAR TÜTÜYOR!';
  return 'HER AN PATLAYABİLİR!';
}

export interface TvModeratorPageProps {
  hubRoomCode?: string;
  embeddedInHub?: boolean;
  onReturnToHub?: () => void;
}

export function TvModeratorPage({ hubRoomCode, embeddedInHub = false, onReturnToHub }: TvModeratorPageProps = {}) {
  const [roomState, setRoomState] = useState<RoomPublicState | null>(null);
  const [serverInfo, setServerInfo] = useState<ServerInfoResponse | null>(null);
  const [muted, setMuted] = useState(false);
  const [audioUnlocked, setAudioUnlocked] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string>('');
  const [passCounter, setPassCounter] = useState(0);
  const [undoCounter, setUndoCounter] = useState(0);
  const [explosionCounter, setExplosionCounter] = useState(0);
  const [reactions, setReactions] = useState<FloatingReaction[]>([]);
  const [autoCountdown, setAutoCountdown] = useState<number | null>(null);
  const [ytUrlInput, setYtUrlInput] = useState('');
  const [ytTitleInput, setYtTitleInput] = useState('');
  const [ytTypeInput, setYtTypeInput] = useState<BuzzerQuestionType>('music');
  const [ytStartInput, setYtStartInput] = useState(0);
  const [ytHintInput, setYtHintInput] = useState('');
  const [ytVerifiedId, setYtVerifiedId] = useState('');
  const [ytStatus, setYtStatus] = useState<{ text: string; isErr?: boolean } | null>(null);
  const [studioModalOpen, setStudioModalOpen] = useState(false);

  useEffect(() => {
    if (!studioModalOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setStudioModalOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [studioModalOpen]);
  const [ytChecking, setYtChecking] = useState(false);
  const [aiTopic, setAiTopic] = useState('');
  const [aiCount, setAiCount] = useState(8);
  const [aiContentType, setAiContentType] = useState<'mixed' | 'music' | 'film'>('music');
  const [aiLoading, setAiLoading] = useState(false);
  const [aiStatus, setAiStatus] = useState<{ text: string; isErr?: boolean } | null>(null);
  const [hubDockSlot, setHubDockSlot] = useState<HTMLElement | null>(null);

  useEffect(() => {
    if (!embeddedInHub) {
      setHubDockSlot(null);
      return;
    }
    setHubDockSlot(document.getElementById('ft-hub-dock-slot'));
  }, [embeddedInHub]);

  const roomStateRef = useRef<RoomPublicState | null>(null);
  const mutedRef = useRef(muted);
  const tickToggleRef = useRef(false);
  const lastRoundIdRef = useRef('');

  useEffect(() => {
    roomStateRef.current = roomState;
  }, [roomState]);

  useEffect(() => {
    mutedRef.current = muted;
  }, [muted]);

  const unlockAudio = useCallback(async () => {
    const ok = await soundEngine.unlock();
    setAudioUnlocked(ok);
  }, []);

  // İlk tıklamada sesi otomatik aç
  useEffect(() => {
    const handleFirstInteract = () => {
      if (!soundEngine.isUnlocked) {
        soundEngine.unlock().then((ok) => setAudioUnlocked(ok));
      }
    };
    window.addEventListener('pointerdown', handleFirstInteract, { once: true });
    return () => window.removeEventListener('pointerdown', handleFirstInteract);
  }, []);

  // LAN bilgilerini çek
  useEffect(() => {
    if (embeddedInHub) return;
    fetch('/api/server-info')
      .then((r) => r.json())
      .then((data: ServerInfoResponse) => setServerInfo(data))
      .catch(() => {});
  }, [embeddedInHub]);

  // Faz değiştiğinde kaydırma konumunu sıfırla
  useEffect(() => {
    const scroller = document.querySelector('.ft-scope-buzzer');
    if (scroller) scroller.scrollTop = 0;
  }, [roomState?.phase]);

  // Socket yaşam döngüsü ve oda kurulumu
  useEffect(() => {
    const socket = getSocket();

    const initRoom = () => {
      if (hubRoomCode) {
        socket.emit('attach_host', { roomCode: hubRoomCode }, (res) => {
          if (res.ok && res.data) setRoomState(res.data.state);
        });
        return;
      }
      const savedCode = sessionStorage.getItem('hot_potato_host_room');
      if (savedCode) {
        socket.emit('attach_host', { roomCode: savedCode }, (res) => {
          if (res.ok && res.data) {
            setRoomState(res.data.state);
          } else {
            socket.emit('create_room', undefined, (createRes) => {
              if (createRes.ok && createRes.data) {
                sessionStorage.setItem('hot_potato_host_room', createRes.data.roomCode);
                setRoomState(createRes.data.state);
              }
            });
          }
        });
      } else {
        socket.emit('create_room', undefined, (res) => {
          if (res.ok && res.data) {
            sessionStorage.setItem('hot_potato_host_room', res.data.roomCode);
            setRoomState(res.data.state);
          }
        });
      }
    };

    if (socket.connected) {
      initRoom();
    }
    socket.on('connect', initRoom);

    socket.on('room_state', (next) => {
      setRoomState(next);
      if (next.phase === 'playing' && next.roundId !== lastRoundIdRef.current) {
        lastRoundIdRef.current = next.roundId;
        if (next.chaosEvent.type !== 'none' && !mutedRef.current) {
          soundEngine.playChaos();
        }
      }
      if (next.phase === 'finished' && !mutedRef.current) {
        soundEngine.playVictory();
      }
    });

    socket.on('heat_update', (payload) => {
      setRoomState((prev) => {
        if (!prev || prev.roundId !== payload.roundId) return prev;
        return { ...prev, heat: payload.heat };
      });
    });

    socket.on('turn_passed', () => {
      setPassCounter((c) => c + 1);
      if (!mutedRef.current) {
        soundEngine.playPass();
      }
    });

    socket.on('pass_undone', () => {
      setUndoCounter((c) => c + 1);
      if (!mutedRef.current) {
        soundEngine.playUndo();
      }
    });

    socket.on('bomb_exploded', () => {
      setExplosionCounter((c) => c + 1);
      if (!mutedRef.current) {
        soundEngine.playExplosion();
      }
    });

    socket.on('reaction_event', (reaction) => {
      const floating: FloatingReaction = {
        ...reaction,
        leftPercent: 12 + Math.random() * 76,
      };
      setReactions((prev) => [...prev.slice(-14), floating]);
      window.setTimeout(() => {
        setReactions((prev) => prev.filter((item) => item.id !== reaction.id));
      }, 2800);
    });

    return () => {
      socket.off('connect', initRoom);
      socket.off('room_state');
      socket.off('heat_update');
      socket.off('turn_passed');
      socket.off('pass_undone');
      socket.off('bomb_exploded');
      socket.off('reaction_event');
    };
  }, [hubRoomCode]);

  // TV üzerinde hızlanan tik-tak + cızırtı ses döngüsü (yalnızca Hot Potato)
  useEffect(() => {
    if (roomState?.gameMode !== 'hot-potato' || roomState?.phase !== 'playing') return;
    let cancelled = false;
    let timerId: number | null = null;

    const scheduleTick = () => {
      if (cancelled) return;
      const cur = roomStateRef.current;
      if (!cur || cur.gameMode !== 'hot-potato' || cur.phase !== 'playing') return;
      const h = cur.heat;
      if (!mutedRef.current && soundEngine.isUnlocked) {
        soundEngine.playTick(h, tickToggleRef.current, 'tv');
        tickToggleRef.current = !tickToggleRef.current;
      }
      const interval = Math.round(920 - h * 710); // 920ms -> 210ms
      timerId = window.setTimeout(scheduleTick, Math.max(190, interval));
    };

    scheduleTick();
    return () => {
      cancelled = true;
      if (timerId !== null) window.clearTimeout(timerId);
    };
  }, [roomState?.phase, roomState?.roundId]);

  // Patlama sonrası otomatik geçiş geri sayımı (yalnızca autoNextAtMs varsa)
  useEffect(() => {
    const target = roomState?.lastExplosion?.autoNextAtMs;
    if (roomState?.phase !== 'exploded' || !target) {
      setAutoCountdown(null);
      return;
    }
    const update = () => {
      const remain = Math.max(0, Math.ceil((target - Date.now()) / 1000));
      setAutoCountdown(remain);
    };
    update();
    const id = window.setInterval(update, 250);
    return () => window.clearInterval(id);
  }, [roomState?.phase, roomState?.lastExplosion?.autoNextAtMs]);

  const showError = (msg?: string) => {
    if (!msg) return;
    setErrorMsg(msg);
    window.setTimeout(() => setErrorMsg(''), 3200);
  };

  const handleUpdateSettings = (patch: Partial<{ tempo: Tempo; startingLives: number; autoNextRound: boolean }>) => {
    if (!roomState) return;
    unlockAudio();
    getSocket().emit('update_settings', { roomCode: roomState.roomCode, ...patch });
  };

  const handleSetGameMode = (mode: GameMode) => {
    if (!roomState) return;
    unlockAudio();
    getSocket().emit('set_game_mode', { roomCode: roomState.roomCode, mode });
  };

  const handleUpdateBuzzerSettings = (patch: Partial<BuzzerSettings>) => {
    if (!roomState) return;
    unlockAudio();
    getSocket().emit('update_buzzer_settings', { roomCode: roomState.roomCode, ...patch });
  };

  const handleCheckYouTubeUrl = async () => {
    const raw = ytUrlInput.trim();
    if (!raw) return;
    setYtChecking(true);
    setYtStatus(null);
    try {
      const r = await fetch(`/api/youtube-info?url=${encodeURIComponent(raw)}`);
      const data = (await r.json()) as {
        ok: boolean;
        videoId?: string;
        title?: string;
        suggestedStartSec?: number;
        error?: string;
      };
      if (!data.ok || !data.videoId) {
        setYtVerifiedId('');
        setYtStatus({ text: data.error ?? 'Link doğrulanamadı.', isErr: true });
      } else {
        setYtVerifiedId(data.videoId);
        if (!ytTitleInput && data.title) setYtTitleInput(data.title);
        if (typeof data.suggestedStartSec === 'number') setYtStartInput(data.suggestedStartSec);
        setYtStatus({ text: `✅ Embed açık! (${data.videoId})` });
      }
    } catch {
      const fallback = extractYouTubeInfoFromUrl(raw);
      if (fallback) {
        setYtVerifiedId(fallback.videoId);
        setYtStartInput(fallback.startSec);
        setYtStatus({ text: `⚠️ Çevrimiçi kontrol başarısız; ID alındı (${fallback.videoId})` });
      } else {
        setYtStatus({ text: 'Geçersiz YouTube linki.', isErr: true });
      }
    } finally {
      setYtChecking(false);
    }
  };

  const handleAddCustomYouTube = () => {
    if (!roomState) return;
    const videoId = ytVerifiedId || extractYouTubeInfoFromUrl(ytUrlInput)?.videoId || '';
    if (!videoId) {
      setYtStatus({ text: 'Önce geçerli bir YouTube linki girip kontrol et.', isErr: true });
      return;
    }
    if (!ytTitleInput.trim()) {
      setYtStatus({ text: 'Cevap / başlık alanını doldur.', isErr: true });
      return;
    }
    getSocket().emit(
      'buzzer_add_custom_question',
      {
        roomCode: roomState.roomCode,
        type: ytTypeInput,
        title: ytTitleInput.trim(),
        hint: ytHintInput.trim(),
        youtubeId: videoId,
        youtubeStartSec: Number(ytStartInput) || 0,
        youtubeIntroSec: 6,
      },
      (res) => {
        if (!res?.ok) {
          setYtStatus({ text: res?.error ?? 'Eklenemedi.', isErr: true });
          return;
        }
        setYtUrlInput('');
        setYtTitleInput('');
        setYtHintInput('');
        setYtStartInput(0);
        setYtVerifiedId('');
        setYtStatus({ text: '✅ Özel YouTube sorusu eklendi! Oyunda öncelikli çıkacak.' });
      },
    );
  };

  const handleRemoveCustomYouTube = (questionId: string) => {
    if (!roomState) return;
    getSocket().emit('buzzer_remove_custom_question', {
      roomCode: roomState.roomCode,
      questionId,
    });
  };

  const handleClearCustomQuestions = () => {
    if (!roomState) return;
    getSocket().emit('buzzer_clear_custom_questions', { roomCode: roomState.roomCode });
    setAiStatus(null);
  };

  const handleGenerateAiList = async () => {
    if (!roomState || !aiTopic.trim() || aiLoading) return;
    setAiLoading(true);
    setAiStatus({ text: '✨ NVIDIA AI listeyi oluşturuyor ve ses/video kaynaklarını doğruluyor...' });
    try {
      const r = await fetch('/api/ai/generate-buzzer', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          topic: aiTopic.trim(),
          count: aiCount,
          contentType: aiContentType,
        }),
      });
      const data = (await r.json()) as {
        ok: boolean;
        error?: string;
        items?: BuzzerCatalogItem[];
        stats?: {
          generated: number;
          studioCount: number;
          youtubeCount: number;
          textOnlyCount: number;
        };
      };
      if (!r.ok || !data.ok || !data.items || data.items.length === 0) {
        setAiStatus({
          text: data.error ?? 'AI listesi oluşturulamadı.',
          isErr: true,
        });
        setAiLoading(false);
        return;
      }

      getSocket().emit(
        'buzzer_add_bulk_questions',
        {
          roomCode: roomState.roomCode,
          items: data.items,
          switchToCustomPack: true,
        },
        (ack) => {
          setAiLoading(false);
          if (!ack?.ok) {
            setAiStatus({ text: ack?.error ?? 'Sorular odaya eklenemedi.', isErr: true });
            return;
          }
          const st = data.stats;
          setAiStatus({
            text: `✅ ${ack.data?.added ?? data.items?.length} soru eklendi ve "AI / Özel Liste" seçildi! (🎧 ${st?.studioCount ?? 0} Stüdyo Ses · ▶ ${st?.youtubeCount ?? 0} YouTube)`,
          });
        },
      );
    } catch {
      setAiLoading(false);
      setAiStatus({ text: 'Sunucuya bağlanılamadı.', isErr: true });
    }
  };

  const handleStartGame = () => {
    if (!roomState) return;
    unlockAudio();
    getSocket().emit('start_game', { roomCode: roomState.roomCode }, (res) => {
      if (!res?.ok) showError(res?.error);
    });
  };

  const handleKick = (playerId: string) => {
    if (!roomState) return;
    getSocket().emit('kick_player', { roomCode: roomState.roomCode, targetPlayerId: playerId });
  };

  const handleUndo = () => {
    if (!roomState) return;
    unlockAudio();
    getSocket().emit('undo_pass', { roomCode: roomState.roomCode }, (res) => {
      if (!res?.ok) showError(res?.error);
    });
  };

  const handleNextRound = () => {
    if (!roomState) return;
    unlockAudio();
    getSocket().emit('next_round', { roomCode: roomState.roomCode }, (res) => {
      if (!res?.ok) showError(res?.error);
    });
  };

  const handlePlayAgain = () => {
    if (!roomState) return;
    unlockAudio();
    getSocket().emit('play_again', { roomCode: roomState.roomCode }, (res) => {
      if (!res?.ok) showError(res?.error);
    });
  };

  const handleReturnToLobby = () => {
    if (!roomState) return;
    getSocket().emit('return_to_lobby', { roomCode: roomState.roomCode });
  };

  const handleExportCustomJson = () => {
    if (!roomState || roomState.customBuzzerQuestions.length === 0) return;
    const blob = new Blob([JSON.stringify(roomState.customBuzzerQuestions, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `fun-time-buzzer-liste-${roomState.roomCode}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleImportCustomJson = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !roomState) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result || '[]'));
        const items = Array.isArray(parsed) ? parsed : Array.isArray(parsed?.items) ? parsed.items : [];
        if (items.length === 0) {
          setYtStatus({ text: 'JSON dosyasında geçerli soru bulunamadı.', isErr: true });
          return;
        }
        getSocket().emit(
          'buzzer_add_bulk_questions',
          { roomCode: roomState.roomCode, items, switchToCustomPack: true },
          (ack) => {
            if (!ack?.ok) setYtStatus({ text: ack?.error ?? 'Yüklenemedi.', isErr: true });
            else setYtStatus({ text: `✅ ${ack.data?.added ?? items.length} soru JSON’dan yüklendi!` });
          },
        );
      } catch {
        setYtStatus({ text: 'Geçersiz JSON formatı.', isErr: true });
      }
    };
    reader.readAsText(file, 'utf-8');
  };

  const handleResetRoom = () => {
    if (!roomState) return;
    if (embeddedInHub) {
      onReturnToHub?.();
      return;
    }
    if (!window.confirm('Tüm oyuncular çıkarılarak yeni bir oda kodu oluşturulsun mu?')) return;
    getSocket().emit('reset_room', { roomCode: roomState.roomCode }, (res) => {
      if (res.ok && res.data) {
        sessionStorage.setItem('hot_potato_host_room', res.data.roomCode);
        setRoomState(res.data.state);
      }
    });
  };

  const toggleMute = () => {
    unlockAudio();
    setMuted((m) => !m);
  };

  const activeHolder =
    roomState?.players.find((p) => p.id === roomState.currentHolderId) ?? null;

  const isShowcaseLobby = Boolean(
    embeddedInHub && roomState?.phase === 'lobby' && roomState?.gameMode === 'buzzer',
  );

  const packShortLabels: Record<BuzzerPack, string> = {
    mixed: 'Karışık (300)',
    tr_pop: 'Türkçe Müzik (233)',
    yesilcam_tr_film: 'Yeşilçam & Film (30)',
    magazin_tv: 'Magazin & TV (19)',
    tr_diziler: 'Türk Dizileri (18)',
    custom: `Özel Liste (${roomState?.customBuzzerQuestions.length ?? 0})`,
    music: 'Türkçe Müzik (233)',
    film: 'Yeşilçam & Film (30)',
  };

  const wrongRuleShortLabels: Record<BuzzerWrongRule, string> = {
    lockout: 'Sadece Kilitle',
    lockout_penalty: 'Kilitle & -5p',
    penalty_only: 'Sadece -5p',
  };

  const moderatorPlayer = roomState?.players.find(
    (p) => p.id === roomState.buzzerSettings.moderatorPlayerId,
  );

  return (
    <div
      className={[
        'tv-shell',
        isShowcaseLobby ? 'is-lobby-showcase' : '',
        roomState?.phase === 'exploded' ? 'is-exploded' : '',
        roomState?.phase === 'playing' && (roomState.heat ?? 0) > 0.72 ? 'is-critical' : '',
      ]
        .filter(Boolean)
        .join(' ')}
    >
      {isShowcaseLobby && roomState && (
        <>
          <div className="bz-lobby-stage-bg" aria-hidden="true">
            <ThreeBuzzerStudioScene pack={roomState.buzzerSettings.pack} />
          </div>
          <div className="bz-lobby-vignette" aria-hidden="true" />
        </>
      )}

      <ReactionOverlay reactions={reactions} />

      {embeddedInHub && hubDockSlot && createPortal(
        <>
          {roomState && roomState.phase !== 'lobby' && roomState.buzzer && (
            <span className="shrink-0 whitespace-nowrap rounded-full border border-white/15 bg-white/8 px-2.5 py-1 text-[11px] font-extrabold text-amber-200">
              Soru {roomState.buzzer.roundNumber}/{roomState.buzzer.totalRounds}
            </span>
          )}
          {isShowcaseLobby && roomState && (
            <button
              type="button"
              onClick={() => setStudioModalOpen(true)}
              className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full border border-emerald-400/45 bg-emerald-500/20 px-2.5 py-1 text-xs font-extrabold text-emerald-100 transition hover:bg-emerald-500/30"
            >
              <Sparkles size={13} />
              <span>AI &amp; Özel Liste ({roomState.customBuzzerQuestions.length})</span>
            </button>
          )}
          <button
            type="button"
            onClick={toggleMute}
            title={muted ? 'Sesi Aç' : 'Sesi Kapat'}
            className={`inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-extrabold transition ${
              muted
                ? 'border border-rose-400/40 bg-rose-500/20 text-rose-100 hover:bg-rose-500/30'
                : audioUnlocked
                  ? 'border border-emerald-400/35 bg-emerald-500/20 text-emerald-100 hover:bg-emerald-500/30'
                  : 'border border-amber-300/50 bg-amber-400/20 text-amber-100 hover:bg-amber-400/30'
            }`}
          >
            {muted ? <VolumeX size={14} /> : <Volume2 size={14} />}
            <span>{audioUnlocked || muted ? (muted ? 'Sessiz' : 'Ses Açık') : 'Sesi Aç'}</span>
          </button>
          {roomState && roomState.phase !== 'lobby' && (
            <button
              type="button"
              onClick={handleReturnToLobby}
              className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full border border-white/15 bg-white/10 px-2.5 py-1 text-xs font-extrabold text-slate-100 transition hover:bg-white/20"
            >
              <RotateCcw size={13} /> Oyun Lobisi
            </button>
          )}
        </>,
        hubDockSlot,
      )}

      {!embeddedInHub && (
      <header className="tv-topbar">
        <div className="tv-brand">
          <span className="brand-icon">
            {roomState?.gameMode === 'buzzer' ? '🔔🎬' : '🥔💣'}
          </span>
          <div>
            <h1>{roomState?.gameMode === 'buzzer' ? 'BUZZER ARENA' : 'SICAK PATATES'}</h1>
            <span className="brand-sub">
              {roomState?.gameMode === 'buzzer'
                ? 'Müzik & Film Tahmini · TV / Moderatör'
                : 'Bomba Parti Modu · TV / Moderatör'}
            </span>
          </div>
        </div>

        <div className="tv-topbar-meta">
          {roomState && roomState.phase !== 'lobby' && roomState.gameMode === 'hot-potato' && (
            <>
              <span className="hud-chip">Tur {roomState.roundNumber}</span>
              <span className="hud-chip">
                Kategori {roomState.usedCategoryCount}/{roomState.totalCategoryCount}
              </span>
            </>
          )}
          {roomState && roomState.phase !== 'lobby' && roomState.gameMode === 'buzzer' && roomState.buzzer && (
            <span className="hud-chip">
              Soru {roomState.buzzer.roundNumber}/{roomState.buzzer.totalRounds}
            </span>
          )}
          {isShowcaseLobby && roomState && (
            <button
              type="button"
              className="bz-studio-open-btn"
              onClick={() => setStudioModalOpen(true)}
            >
              <Sparkles size={15} />
              <span>AI &amp; Özel Liste ({roomState.customBuzzerQuestions.length})</span>
            </button>
          )}
          <span className="hud-chip code-chip">ODA: {roomState?.roomCode ?? '----'}</span>

          <button
            type="button"
            className="icon-btn"
            onClick={toggleMute}
            title={muted ? 'Sesi Aç' : 'Sesi Kapat'}
          >
            {muted ? <VolumeX size={18} /> : <Volume2 size={18} />}
            <span>{audioUnlocked || muted ? (muted ? 'Sessiz' : 'Ses Açık') : 'Sesi Aç'}</span>
          </button>

          {roomState && roomState.phase !== 'lobby' && (
            <button type="button" className="icon-btn" onClick={handleReturnToLobby}>
              <RotateCcw size={16} /> Lobiye Dön
            </button>
          )}
          {!embeddedInHub && (
            <button
              type="button"
              className="icon-btn danger-outline"
              onClick={handleResetRoom}
              title="Odayı sıfırla ve yeni kod oluştur"
            >
              Sıfırla
            </button>
          )}
        </div>
      </header>
      )}

      {errorMsg && <div className="toast-error">{errorMsg}</div>}

      {/* LOBİ EKRANI (HUB FULLSCREEN 3D NEON STUDIO SHOWCASE) */}
      {isShowcaseLobby && roomState && (
        <>
          <div className="bz-lobby-viewport">
            <div className="bz-lobby-mood-row">
              <span className="bz-mood-pill">
                <Music size={14} />
                300 Türkçe Şarkı, Film, Dizi &amp; Magazin Klibi
              </span>
              <span className="bz-mood-pill is-accent">
                <BellRing size={14} />
                Seçili Paket: {packShortLabels[roomState.buzzerSettings.pack]}
              </span>
            </div>
          </div>

          <section className="bz-lobby-console">
            {/* Left Card: Pack, Wrong Rule, Rounds, Speed Bonus */}
            <div className="bz-glass-card">
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                <h2 className="section-title">
                  <BellRing size={17} /> Kategori &amp; Kurallar
                </h2>
                <button
                  type="button"
                  className="bz-rule-pill"
                  onClick={() => setStudioModalOpen(true)}
                  style={{ borderColor: 'rgba(110,231,183,0.45)', color: '#a7f3d0' }}
                >
                  ✨ AI / YouTube / JSON
                </button>
              </div>

              <div className="bz-pack-grid">
                {([
                  ['mixed', '🎲 Karışık (300)', 'Tüm Türkiye arşivi'],
                  ['tr_pop', '🎵 Türkçe Müzik (233)', 'Pop, Rock, Rap, Arabesk'],
                  ['yesilcam_tr_film', '🎬 Yeşilçam & Film (30)', 'Hababam, G.O.R.A., Kolpaçino'],
                  ['magazin_tv', '📺 Magazin & TV (19)', 'Efsane TV & viral anlar'],
                  ['tr_diziler', '✨ Türk Dizileri (18)', 'Süper Baba, Ezel, Çukur'],
                ] as [BuzzerPack, string, string][]).map(([pack, label, desc]) => (
                  <button
                    key={pack}
                    type="button"
                    className={`bz-pack-tile ${roomState.buzzerSettings.pack === pack ? 'is-active' : ''}`}
                    onClick={() => handleUpdateBuzzerSettings({ pack })}
                  >
                    <strong>{label}</strong>
                    <small>{desc}</small>
                  </button>
                ))}
                <button
                  type="button"
                  className={`bz-pack-tile is-custom ${roomState.buzzerSettings.pack === 'custom' ? 'is-active' : ''}`}
                  onClick={() => {
                    if (roomState.customBuzzerQuestions.length > 0) {
                      handleUpdateBuzzerSettings({ pack: 'custom' });
                    } else {
                      setStudioModalOpen(true);
                    }
                  }}
                >
                  <strong>✨ AI / Özel Liste ({roomState.customBuzzerQuestions.length})</strong>
                  <small>
                    {roomState.customBuzzerQuestions.length > 0
                      ? 'Özel listeni kullan'
                      : 'Tıkla ve hemen oluştur'}
                  </small>
                </button>
              </div>

              <div className="bz-rules-row">
                <div className="bz-compact-pills">
                  <span className="setting-label" style={{ margin: '0 4px 0 0', fontSize: '0.72rem' }}>Yanlış:</span>
                  {([
                    ['lockout', 'Sadece Kilitle'],
                    ['lockout_penalty', 'Kilitle & -5p'],
                    ['penalty_only', 'Sadece -5p'],
                  ] as [BuzzerWrongRule, string][]).map(([rule, label]) => (
                    <button
                      key={rule}
                      type="button"
                      className={`bz-rule-pill ${roomState.buzzerSettings.wrongRule === rule ? 'is-active' : ''}`}
                      onClick={() => handleUpdateBuzzerSettings({ wrongRule: rule })}
                    >
                      {label}
                    </button>
                  ))}
                </div>

                <div className="bz-compact-pills">
                  <span className="setting-label" style={{ margin: '0 4px 0 0', fontSize: '0.72rem' }}>Tur:</span>
                  {[5, 8, 10, 15, 20].map((n) => (
                    <button
                      key={n}
                      type="button"
                      className={`life-pill ${roomState.buzzerSettings.totalRounds === n ? 'is-active' : ''}`}
                      style={{ width: 32, height: 30, fontSize: '0.78rem' }}
                      onClick={() => handleUpdateBuzzerSettings({ totalRounds: n })}
                    >
                      {n}
                    </button>
                  ))}
                  <button
                    type="button"
                    className={`toggle-btn ${roomState.buzzerSettings.speedBonus ? 'is-active' : ''}`}
                    style={{ padding: '5px 10px', fontSize: '0.74rem' }}
                    onClick={() =>
                      handleUpdateBuzzerSettings({ speedBonus: !roomState.buzzerSettings.speedBonus })
                    }
                  >
                    ⚡ Hız +5p: {roomState.buzzerSettings.speedBonus ? 'Açık' : 'Kapalı'}
                  </button>
                </div>
              </div>
            </div>

            {/* Right Card: Players & Remote Moderator Picker */}
            <div className="bz-glass-card">
              <div className="players-lobby-head">
                <h2 className="section-title">
                  <Users size={17} /> Oyuncular &amp; Moderatör ({roomState.players.length})
                </h2>
                <button
                  type="button"
                  className={`mod-pill ${!roomState.buzzerSettings.moderatorPlayerId ? 'is-active' : ''}`}
                  style={{ padding: '4px 10px', fontSize: '0.72rem' }}
                  onClick={() => handleUpdateBuzzerSettings({ moderatorPlayerId: null })}
                >
                  🖥️ TV / PC Moderatör
                </button>
              </div>

              {roomState.players.length === 0 ? (
                <div className="bz-empty-roster">
                  <p>Oyuncular bekleniyor 🔔</p>
                  <small>Oyuncular ortak lobiden geldiğinde burada görünür.</small>
                </div>
              ) : (
                <div className="bz-players-grid">
                  {roomState.players.map((p) => {
                    const isMod = roomState.buzzerSettings.moderatorPlayerId === p.id;
                    return (
                      <div
                        key={p.id}
                        className={`bz-player-card ${!p.connected ? 'is-offline' : ''} ${isMod ? 'is-moderator' : ''}`}
                      >
                        <div className="bz-player-info">
                          <span className="lobby-avatar">{p.avatar}</span>
                          <span className="lobby-name">{p.name}</span>
                        </div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                          <button
                            type="button"
                            className={`mod-chip-btn ${isMod ? 'is-active' : ''}`}
                            onClick={() =>
                              handleUpdateBuzzerSettings({
                                moderatorPlayerId: isMod ? null : p.id,
                              })
                            }
                            title={isMod ? 'Moderatörlüğü kaldır' : 'Buzzer moderatörü yap'}
                          >
                            {isMod ? '🎙️ MOD' : '🎙️'}
                          </button>
                          <button
                            type="button"
                            className="kick-btn"
                            onClick={() => handleKick(p.id)}
                            title="Oyuncuyu çıkar"
                          >
                            <X size={13} />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              <p className="dynamic-pacing-note" style={{ margin: 'auto 0 0', fontSize: '0.72rem' }}>
                <Volume2 size={13} style={{ flexShrink: 0 }} />
                <span>
                  {moderatorPlayer
                    ? `${moderatorPlayer.name} telefonundan yönetir; ses bu TV / PC’den çıkar.`
                    : 'Ses TV / PC hoparlöründen çıkar. İstersen bir oyuncuyu 🎙️ ile moderatör seç.'}
                </span>
              </p>
            </div>
          </section>

          <footer className="bz-lobby-footer">
            <div className="bz-footer-chips">
              <span className="bz-footer-chip">🎵 {packShortLabels[roomState.buzzerSettings.pack]}</span>
              <span className="bz-footer-chip">🔁 {roomState.buzzerSettings.totalRounds} Tur</span>
              <span className="bz-footer-chip">⚠️ {wrongRuleShortLabels[roomState.buzzerSettings.wrongRule]}</span>
              <span className="bz-footer-chip">
                🎙️ {moderatorPlayer ? moderatorPlayer.name : 'TV / PC'}
              </span>
              <span className="bz-footer-chip">👥 {roomState.players.length} Oyuncu</span>
            </div>

            <button
              type="button"
              className="primary-cta bz-start-cta"
              disabled={
                roomState.players.filter(
                  (p) => p.id !== roomState.buzzerSettings.moderatorPlayerId,
                ).length < 1
              }
              onClick={handleStartGame}
            >
              <Play size={20} fill="currentColor" />
              <span>BUZZER OYUNUNU BAŞLAT</span>
            </button>
          </footer>

          {/* Dedicated AI & Özel Liste Frosted Glass Modal (preserves 100% of studio tools!) */}
          {studioModalOpen && (
            <div
              className="bz-studio-modal-backdrop"
              onClick={() => setStudioModalOpen(false)}
              role="dialog"
              aria-modal="true"
              aria-label="AI ve Özel Liste Stüdyosu"
            >
              <div className="bz-studio-modal-panel" onClick={(e) => e.stopPropagation()}>
                <div className="bz-studio-modal-head">
                  <h2>
                    <Sparkles size={20} color="#6ee7b7" /> AI &amp; Özel Liste Stüdyosu
                  </h2>
                  <button
                    type="button"
                    className="icon-btn"
                    onClick={() => setStudioModalOpen(false)}
                  >
                    <X size={16} /> Kapat
                  </button>
                </div>

                {/* NVIDIA NIM AI LİSTE OLUŞTURUCU */}
                <div className="ai-gen-card" style={{ margin: 0 }}>
                  <div className="ai-gen-head">
                    <span className="setting-label">
                      <Sparkles size={14} /> AI ile Anında Liste Oluştur (NVIDIA NIM)
                    </span>
                    {roomState.customBuzzerQuestions.length > 0 && (
                      <button
                        type="button"
                        className="ai-clear-btn"
                        onClick={handleClearCustomQuestions}
                      >
                        Özel Listeyi Temizle ({roomState.customBuzzerQuestions.length})
                      </button>
                    )}
                  </div>

                  <div className="ai-preset-chips">
                    {[
                      'Anadolu Rock Efsaneleri',
                      'Türkçe Rap Hitleri',
                      '90’lar Türkçe Pop',
                      'Arabesk & Fantezi',
                      '2000’ler Türkçe Rock',
                      'Düğün & Halay Şarkıları',
                      'Yeşilçam Komik Replikler',
                      'Türk Dizi Müzikleri',
                    ].map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        className={`ai-chip ${aiTopic === preset ? 'is-active' : ''}`}
                        onClick={() => {
                          setAiTopic(preset);
                          setAiContentType(
                            preset.includes('Replik') ? 'film' : 'music',
                          );
                        }}
                      >
                        {preset}
                      </button>
                    ))}
                  </div>

                  <div className="custom-yt-row">
                    <input
                      type="text"
                      className="custom-yt-input"
                      placeholder="İstediğin kategoriyi yaz (ör. Sezen Aksu şarkıları, 2010'lar yaz hitleri...)"
                      value={aiTopic}
                      onChange={(e) => setAiTopic(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') handleGenerateAiList();
                      }}
                    />
                    <select
                      className="custom-yt-input"
                      style={{ maxWidth: '130px' }}
                      value={aiContentType}
                      onChange={(e) =>
                        setAiContentType(e.target.value as 'mixed' | 'music' | 'film')
                      }
                    >
                      <option value="music">🎵 Müzik</option>
                      <option value="film">🎬 Film / Dizi</option>
                      <option value="mixed">✨ Karışık</option>
                    </select>
                    <select
                      className="custom-yt-input"
                      style={{ maxWidth: '86px' }}
                      value={aiCount}
                      onChange={(e) => setAiCount(Number(e.target.value))}
                    >
                      {[5, 8, 10, 15].map((n) => (
                        <option key={n} value={n}>
                          {n} soru
                        </option>
                      ))}
                    </select>
                  </div>

                  <button
                    type="button"
                    className="ai-generate-btn"
                    disabled={aiLoading || !aiTopic.trim()}
                    onClick={handleGenerateAiList}
                  >
                    <Sparkles size={16} />
                    <span>
                      {aiLoading
                        ? 'NVIDIA AI listeyi oluşturuyor & kaynakları doğruluyor...'
                        : 'AI ile Oluştur & Odaya Ekle'}
                    </span>
                  </button>

                  {aiStatus && (
                    <small className={`custom-yt-status ${aiStatus.isErr ? 'is-err' : ''}`}>
                      {aiStatus.text}
                    </small>
                  )}
                </div>

                {/* ÖZEL YOUTUBE SORUSU & JSON */}
                <div className="custom-yt-card" style={{ margin: 0, paddingTop: 10 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                    <span className="setting-label" style={{ margin: 0 }}>+ Özel YouTube Sorusu Ekle ({roomState.customBuzzerQuestions.length})</span>
                    <div style={{ display: 'flex', gap: '6px' }}>
                      <button
                        type="button"
                        className="icon-btn"
                        style={{ padding: '4px 10px', fontSize: '0.78rem' }}
                        disabled={roomState.customBuzzerQuestions.length === 0}
                        onClick={handleExportCustomJson}
                      >
                        JSON İndir
                      </button>
                      <label className="icon-btn" style={{ padding: '4px 10px', fontSize: '0.78rem', cursor: 'pointer' }}>
                        JSON Yükle
                        <input type="file" accept=".json,application/json" style={{ display: 'none' }} onChange={handleImportCustomJson} />
                      </label>
                    </div>
                  </div>
                  <div className="custom-yt-row">
                    <input
                      type="text"
                      className="custom-yt-input"
                      placeholder="YouTube linki yapıştır (ör. youtu.be/...)"
                      value={ytUrlInput}
                      onChange={(e) => {
                        setYtUrlInput(e.target.value);
                        setYtVerifiedId('');
                      }}
                    />
                    <button
                      type="button"
                      className="icon-btn"
                      disabled={ytChecking || !ytUrlInput.trim()}
                      onClick={handleCheckYouTubeUrl}
                    >
                      {ytChecking ? 'Kontrol...' : 'Kontrol Et'}
                    </button>
                  </div>

                  <div className="custom-yt-row">
                    <input
                      type="text"
                      className="custom-yt-input"
                      placeholder="Doğru Cevap (ör. Duman - Her Şeyi Yak)"
                      value={ytTitleInput}
                      onChange={(e) => setYtTitleInput(e.target.value)}
                    />
                    <select
                      className="custom-yt-input"
                      style={{ maxWidth: '140px' }}
                      value={ytTypeInput}
                      onChange={(e) => setYtTypeInput(e.target.value as BuzzerQuestionType)}
                    >
                      <option value="music">🎵 Müzik</option>
                      <option value="quote">🎬 Replik</option>
                      <option value="scene">✨ Sahne</option>
                    </select>
                    <input
                      type="number"
                      min={0}
                      className="custom-yt-num"
                      title="Başlangıç saniyesi"
                      placeholder="Başl. sn"
                      value={ytStartInput}
                      onChange={(e) => setYtStartInput(Number(e.target.value) || 0)}
                    />
                  </div>

                  <div className="custom-yt-row">
                    <input
                      type="text"
                      className="custom-yt-input"
                      placeholder="İpucu (opsiyonel)"
                      value={ytHintInput}
                      onChange={(e) => setYtHintInput(e.target.value)}
                    />
                    <button
                      type="button"
                      className="icon-btn"
                      onClick={handleAddCustomYouTube}
                    >
                      Listeye Ekle
                    </button>
                  </div>

                  {ytStatus && (
                    <small className={`custom-yt-status ${ytStatus.isErr ? 'is-err' : ''}`}>
                      {ytStatus.text}
                    </small>
                  )}

                  {roomState.customBuzzerQuestions.length > 0 && (
                    <div className="custom-yt-list" style={{ maxHeight: '160px' }}>
                      {roomState.customBuzzerQuestions.map((q) => (
                        <div key={q.id} className="custom-yt-item">
                          <span>
                            {q.posterEmoji} {q.title} ({q.youtubeStartSec ?? 0}s)
                          </span>
                          <button
                            type="button"
                            className="kick-btn"
                            onClick={() => handleRemoveCustomYouTube(q.id)}
                            title="Özel soruyu sil"
                          >
                            <X size={13} />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}
        </>
      )}

      {/* LOBİ EKRANI (STANDALONE) */}
      {roomState && roomState.phase === 'lobby' && !isShowcaseLobby && (
        <main className="tv-lobby-grid">
          <section className="lobby-left">
            <div className="stage-card glass-card">
              {roomState.gameMode === 'buzzer' ? (
                <div className="buzzer-lobby-preview">
                  <div className="stage-badge">
                    <Music size={15} /> BUZZER STÜDYO ÖNİZLEME
                  </div>
                  <div className="preview-bell">🔔</div>
                  <h3>300 Türkçe Pop, Rock, Rap, Film, Dizi &amp; Magazin Klibi</h3>
                  <p>
                    233 Türkçe Pop, Rock, Rap &amp; Arabesk stüdyo şarkısı (reklamsız anında ses), 30 Yeşilçam &amp; Türk sineması, 18 efsane dizi ve 19 unutulmaz Türk magazin/TV anı!
                  </p>
                  <div className="preview-eq" aria-hidden="true">
                    {Array.from({ length: 10 }).map((_, i) => (
                      <span key={i} style={{ animationDelay: `${(i % 5) * 0.14}s` }} />
                    ))}
                  </div>
                </div>
              ) : (
                <>
                  <div className="stage-badge">
                    <Flame size={15} /> CANLI 3D ÖNİZLEME
                  </div>
                  <ThreeBombScene
                    phase="lobby"
                    heat={0}
                    direction={1}
                    chaosType="none"
                    passCounter={passCounter}
                    undoCounter={undoCounter}
                    explosionCounter={explosionCounter}
                  />
                </>
              )}
            </div>

            {!embeddedInHub && <QrJoinPanel roomCode={roomState.roomCode} serverInfo={serverInfo} />}
          </section>

          <section className="lobby-right">
            {!embeddedInHub && (
            <div className="glass-card mode-selector-card">
              <span className="setting-label">Oyun Modu Seç</span>
              <div className="mode-cards-grid">
                <button
                  type="button"
                  className={`mode-card ${roomState.gameMode === 'hot-potato' ? 'is-selected' : ''}`}
                  onClick={() => handleSetGameMode('hot-potato')}
                >
                  <span className="mode-emoji">🥔💣</span>
                  <div>
                    <strong>Sıcak Patates / Bomba</strong>
                    <small>Kategoriyi söyle, patlamadan devret</small>
                  </div>
                </button>
                <button
                  type="button"
                  className={`mode-card mode-buzzer ${roomState.gameMode === 'buzzer' ? 'is-selected' : ''}`}
                  onClick={() => handleSetGameMode('buzzer')}
                >
                  <span className="mode-emoji">🔔🎬</span>
                  <div>
                    <strong>Buzzer (Müzik &amp; Film)</strong>
                    <small>İlk basan kapar, puanı toplar</small>
                  </div>
                </button>
              </div>
            </div>
            )}

            {roomState.gameMode === 'hot-potato' ? (
            <div className="glass-card settings-card">
              <h2 className="section-title">
                <Sparkles size={20} /> Sıcak Patates Ayarları
              </h2>

              <div className="setting-group">
                <span className="setting-label">Tempo / Gerilim</span>
                <div className="tempo-grid">
                  {(['yavas', 'orta', 'kaos'] as Tempo[]).map((t) => (
                    <button
                      key={t}
                      type="button"
                      className={`tempo-btn ${roomState.tempo === t ? 'is-active' : ''} tempo-${t}`}
                      onClick={() => handleUpdateSettings({ tempo: t })}
                    >
                      <strong>{TEMPO_LABELS[t].label}</strong>
                      <small>{TEMPO_LABELS[t].desc}</small>
                    </button>
                  ))}
                </div>
                <p className="dynamic-pacing-note">
                  <Timer size={14} />
                  <span>
                    {roomState.players.length < 2
                      ? 'Süre, hayatta kalan oyuncu sayısına göre otomatik ölçeklenir.'
                      : `${roomState.players.length} oyuncu için dinamik süre dengesi aktif — oyuncular elendikçe fitil otomatik hızlanır!`}
                  </span>
                </p>
              </div>

              <div className="setting-row">
                <div className="setting-group compact">
                  <span className="setting-label">
                    <Heart size={14} /> Can Sayısı
                  </span>
                  <div className="lives-selector">
                    {[1, 2, 3, 4, 5].map((n) => (
                      <button
                        key={n}
                        type="button"
                        className={`life-pill ${roomState.startingLives === n ? 'is-active' : ''}`}
                        onClick={() => handleUpdateSettings({ startingLives: n })}
                      >
                        {n}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="setting-group compact">
                  <span className="setting-label">Tur Geçişi</span>
                  <button
                    type="button"
                    className={`toggle-btn ${roomState.autoNextRound ? 'is-active' : ''}`}
                    onClick={() =>
                      handleUpdateSettings({ autoNextRound: !roomState.autoNextRound })
                    }
                  >
                    {roomState.autoNextRound ? 'Otomatik (5 sn)' : 'Moderatör Onaylı'}
                  </button>
                </div>
              </div>
            </div>
            ) : (
            <div className="glass-card settings-card">
              <h2 className="section-title">
                <BellRing size={20} /> Buzzer Ayarları
              </h2>

              <div className="setting-group">
                <span className="setting-label">Kategori / Paket</span>
                <div className="pack-grid">
                  {([
                    ['mixed', 'Karışık (300)', 'Tüm Türkiye arşivi'],
                    ['tr_pop', 'Türkçe Müzik (233)', 'Pop, Rock, Rap, Arabesk & Türkü'],
                    ['yesilcam_tr_film', 'Yeşilçam & TR Film (30)', 'Hababam, G.O.R.A., Kolpaçino...'],
                    ['magazin_tv', 'Magazin & TV Sahneleri (19)', 'Fatih Terim, Ajdar, Beyaz Show...'],
                    ['tr_diziler', 'Türk Dizileri & Jenerik (18)', 'Süper Baba, Cendere, Çukur, Ezel...'],
                    ...(roomState.customBuzzerQuestions.length > 0
                      ? [
                          [
                            'custom',
                            `✨ AI / Özel Liste (${roomState.customBuzzerQuestions.length})`,
                            'Sadece oluşturduğun özel sorular',
                          ] as [BuzzerPack, string, string],
                        ]
                      : []),
                  ] as [BuzzerPack, string, string][]).map(([pack, label, desc]) => (
                    <button
                      key={pack}
                      type="button"
                      className={`tempo-btn pack-btn ${roomState.buzzerSettings.pack === pack ? 'is-active tempo-orta' : ''}`}
                      onClick={() => handleUpdateBuzzerSettings({ pack })}
                    >
                      <strong>{label}</strong>
                      <small>{desc}</small>
                    </button>
                  ))}
                </div>
              </div>

              <div className="setting-group">
                <span className="setting-label">Yanlış Cevap Kuralı</span>
                <div className="tempo-grid">
                  {([
                    ['lockout', 'Sadece Kilitle', '0 puan, soru kilit'],
                    ['lockout_penalty', 'Kilitle & -5p', 'Kilit + 5 puan ceza'],
                    ['penalty_only', 'Sadece -5p', 'Tekrar basabilir'],
                  ] as [BuzzerWrongRule, string, string][]).map(([rule, label, desc]) => (
                    <button
                      key={rule}
                      type="button"
                      className={`tempo-btn ${roomState.buzzerSettings.wrongRule === rule ? 'is-active tempo-kaos' : ''}`}
                      onClick={() => handleUpdateBuzzerSettings({ wrongRule: rule })}
                    >
                      <strong>{label}</strong>
                      <small>{desc}</small>
                    </button>
                  ))}
                </div>
              </div>

              <div className="setting-row">
                <div className="setting-group compact">
                  <span className="setting-label">Tur Sayısı</span>
                  <div className="lives-selector">
                    {[5, 8, 10, 15, 20].map((n) => (
                      <button
                        key={n}
                        type="button"
                        className={`life-pill ${roomState.buzzerSettings.totalRounds === n ? 'is-active' : ''}`}
                        onClick={() => handleUpdateBuzzerSettings({ totalRounds: n })}
                      >
                        {n}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="setting-group compact">
                  <span className="setting-label">Hız Bonusu (+5p)</span>
                  <button
                    type="button"
                    className={`toggle-btn ${roomState.buzzerSettings.speedBonus ? 'is-active' : ''}`}
                    onClick={() =>
                      handleUpdateBuzzerSettings({ speedBonus: !roomState.buzzerSettings.speedBonus })
                    }
                  >
                    {roomState.buzzerSettings.speedBonus ? 'Açık (≤5 sn)' : 'Kapalı'}
                  </button>
                </div>
              </div>

              <div className="setting-group">
                <span className="setting-label">🎙️ Telefon Moderatörü (Kumanda)</span>
                <div className="mod-picker-row">
                  <button
                    type="button"
                    className={`mod-pill ${!roomState.buzzerSettings.moderatorPlayerId ? 'is-active' : ''}`}
                    onClick={() => handleUpdateBuzzerSettings({ moderatorPlayerId: null })}
                  >
                    🖥️ Sadece TV / PC
                  </button>
                  {roomState.players.map((p) => {
                    const isMod = roomState.buzzerSettings.moderatorPlayerId === p.id;
                    return (
                      <button
                        key={p.id}
                        type="button"
                        className={`mod-pill ${isMod ? 'is-active' : ''}`}
                        onClick={() =>
                          handleUpdateBuzzerSettings({
                            moderatorPlayerId: isMod ? null : p.id,
                          })
                        }
                      >
                        <span>{p.avatar}</span>
                        <span>{p.name}</span>
                        {isMod && <small>MOD</small>}
                      </button>
                    );
                  })}
                </div>
                <p className="dynamic-pacing-note">
                  <Volume2 size={14} />
                  <span>
                    {roomState.buzzerSettings.moderatorPlayerId
                      ? 'Seçilen oyuncu telefonundan doğru/yanlış, pas, ipucu ve sesi yönetir (buzzer yarışına girmez). Ses TV’den çıkar.'
                      : 'Ses çıkışı bu TV / PC hoparlöründen verilir. İstersen bir oyuncuyu telefon moderatörü seçebilirsin.'}
                  </span>
                </p>
              </div>

              {/* NVIDIA NIM AI LİSTE OLUŞTURUCU */}
              <div className="ai-gen-card">
                <div className="ai-gen-head">
                  <span className="setting-label">
                    <Sparkles size={14} /> AI ile Anında Liste Oluştur (NVIDIA NIM)
                  </span>
                  {roomState.customBuzzerQuestions.length > 0 && (
                    <button
                      type="button"
                      className="ai-clear-btn"
                      onClick={handleClearCustomQuestions}
                    >
                      Özel Listeyi Temizle ({roomState.customBuzzerQuestions.length})
                    </button>
                  )}
                </div>

                <div className="ai-preset-chips">
                  {[
                    'Anadolu Rock Efsaneleri',
                    'Türkçe Rap Hitleri',
                    '90’lar Türkçe Pop',
                    'Arabesk & Fantezi',
                    '2000’ler Türkçe Rock',
                    'Düğün & Halay Şarkıları',
                    'Yeşilçam Komik Replikler',
                    'Türk Dizi Müzikleri',
                  ].map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      className={`ai-chip ${aiTopic === preset ? 'is-active' : ''}`}
                      onClick={() => {
                        setAiTopic(preset);
                        setAiContentType(
                          preset.includes('Replik') ? 'film' : 'music',
                        );
                      }}
                    >
                      {preset}
                    </button>
                  ))}
                </div>

                <div className="custom-yt-row">
                  <input
                    type="text"
                    className="custom-yt-input"
                    placeholder="İstediğin kategoriyi yaz (ör. Sezen Aksu şarkıları, 2010'lar yaz hitleri...)"
                    value={aiTopic}
                    onChange={(e) => setAiTopic(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') handleGenerateAiList();
                    }}
                  />
                  <select
                    className="custom-yt-input"
                    style={{ maxWidth: '130px' }}
                    value={aiContentType}
                    onChange={(e) =>
                      setAiContentType(e.target.value as 'mixed' | 'music' | 'film')
                    }
                  >
                    <option value="music">🎵 Müzik</option>
                    <option value="film">🎬 Film / Dizi</option>
                    <option value="mixed">✨ Karışık</option>
                  </select>
                  <select
                    className="custom-yt-input"
                    style={{ maxWidth: '86px' }}
                    value={aiCount}
                    onChange={(e) => setAiCount(Number(e.target.value))}
                  >
                    {[5, 8, 10, 15].map((n) => (
                      <option key={n} value={n}>
                        {n} soru
                      </option>
                    ))}
                  </select>
                </div>

                <button
                  type="button"
                  className="ai-generate-btn"
                  disabled={aiLoading || !aiTopic.trim()}
                  onClick={handleGenerateAiList}
                >
                  <Sparkles size={16} />
                  <span>
                    {aiLoading
                      ? 'NVIDIA AI listeyi oluşturuyor & kaynakları doğruluyor...'
                      : 'AI ile Oluştur & Odaya Ekle'}
                  </span>
                </button>

                {aiStatus && (
                  <small className={`custom-yt-status ${aiStatus.isErr ? 'is-err' : ''}`}>
                    {aiStatus.text}
                  </small>
                )}
              </div>

              <div className="custom-yt-card">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                  <span className="setting-label" style={{ margin: 0 }}>+ Özel YouTube Sorusu Ekle ({roomState.customBuzzerQuestions.length})</span>
                  <div style={{ display: 'flex', gap: '6px' }}>
                    <button
                      type="button"
                      className="icon-btn"
                      style={{ padding: '4px 10px', fontSize: '0.78rem' }}
                      disabled={roomState.customBuzzerQuestions.length === 0}
                      onClick={handleExportCustomJson}
                    >
                      JSON İndir
                    </button>
                    <label className="icon-btn" style={{ padding: '4px 10px', fontSize: '0.78rem', cursor: 'pointer' }}>
                      JSON Yükle
                      <input type="file" accept=".json,application/json" style={{ display: 'none' }} onChange={handleImportCustomJson} />
                    </label>
                  </div>
                </div>
                <div className="custom-yt-row">
                  <input
                    type="text"
                    className="custom-yt-input"
                    placeholder="YouTube linki yapıştır (ör. youtu.be/...)"
                    value={ytUrlInput}
                    onChange={(e) => {
                      setYtUrlInput(e.target.value);
                      setYtVerifiedId('');
                    }}
                  />
                  <button
                    type="button"
                    className="icon-btn"
                    disabled={ytChecking || !ytUrlInput.trim()}
                    onClick={handleCheckYouTubeUrl}
                  >
                    {ytChecking ? 'Kontrol...' : 'Kontrol Et'}
                  </button>
                </div>

                <div className="custom-yt-row">
                  <input
                    type="text"
                    className="custom-yt-input"
                    placeholder="Doğru Cevap (ör. Duman - Her Şeyi Yak)"
                    value={ytTitleInput}
                    onChange={(e) => setYtTitleInput(e.target.value)}
                  />
                  <select
                    className="custom-yt-input"
                    style={{ maxWidth: '140px' }}
                    value={ytTypeInput}
                    onChange={(e) => setYtTypeInput(e.target.value as BuzzerQuestionType)}
                  >
                    <option value="music">🎵 Müzik</option>
                    <option value="quote">🎬 Replik</option>
                    <option value="scene">✨ Sahne</option>
                  </select>
                  <input
                    type="number"
                    min={0}
                    className="custom-yt-num"
                    title="Başlangıç saniyesi"
                    placeholder="Başl. sn"
                    value={ytStartInput}
                    onChange={(e) => setYtStartInput(Number(e.target.value) || 0)}
                  />
                </div>

                <div className="custom-yt-row">
                  <input
                    type="text"
                    className="custom-yt-input"
                    placeholder="İpucu (opsiyonel)"
                    value={ytHintInput}
                    onChange={(e) => setYtHintInput(e.target.value)}
                  />
                  <button
                    type="button"
                    className="icon-btn"
                    onClick={handleAddCustomYouTube}
                  >
                    Listeye Ekle
                  </button>
                </div>

                {ytStatus && (
                  <small className={`custom-yt-status ${ytStatus.isErr ? 'is-err' : ''}`}>
                    {ytStatus.text}
                  </small>
                )}

                {roomState.customBuzzerQuestions.length > 0 && (
                  <div className="custom-yt-list">
                    {roomState.customBuzzerQuestions.map((q) => (
                      <div key={q.id} className="custom-yt-item">
                        <span>
                          {q.posterEmoji} {q.title} ({q.youtubeStartSec ?? 0}s)
                        </span>
                        <button
                          type="button"
                          className="kick-btn"
                          onClick={() => handleRemoveCustomYouTube(q.id)}
                          title="Özel soruyu sil"
                        >
                          <X size={13} />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
            )}

            <div className="glass-card players-lobby-card">
              <div className="players-lobby-head">
                <h2 className="section-title">
                  <Users size={20} /> Oyuncular ({roomState.players.length})
                </h2>
                <span className="hint-chip">
                  {roomState.gameMode === 'buzzer' ? 'En az 1 oyuncu yeterli' : 'En az 2 oyuncu gerekli'}
                </span>
              </div>

              {roomState.players.length === 0 ? (
                <div className="empty-lobby">
                  <p>Henüz kimse katılmadı 🔔</p>
                  <small>
                    {embeddedInHub
                      ? 'Oyuncular ortak lobiden geldiğinde burada görünür.'
                      : 'Telefonlardan QR kodu okutup odaya girin!'}
                  </small>
                </div>
              ) : (
                <div className="lobby-player-list">
                  {roomState.players.map((p) => {
                    const isMod =
                      roomState.gameMode === 'buzzer' &&
                      roomState.buzzerSettings.moderatorPlayerId === p.id;
                    return (
                      <div
                        key={p.id}
                        className={`lobby-player-chip ${!p.connected ? 'is-offline' : ''} ${isMod ? 'is-moderator' : ''}`}
                      >
                        <span className="lobby-avatar">{p.avatar}</span>
                        <span className="lobby-name">{p.name}</span>
                        {roomState.gameMode === 'buzzer' && (
                          <button
                            type="button"
                            className={`mod-chip-btn ${isMod ? 'is-active' : ''}`}
                            onClick={() =>
                              handleUpdateBuzzerSettings({
                                moderatorPlayerId: isMod ? null : p.id,
                              })
                            }
                            title={isMod ? 'Moderatörlüğü kaldır' : 'Buzzer moderatörü yap'}
                          >
                            {isMod ? '🎙️ MOD' : '🎙️'}
                          </button>
                        )}
                        <button
                          type="button"
                          className="kick-btn"
                          onClick={() => handleKick(p.id)}
                          title="Oyuncuyu çıkar"
                        >
                          <X size={14} />
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}

              <button
                type="button"
                className="primary-cta start-cta"
                disabled={
                  roomState.gameMode === 'buzzer'
                    ? roomState.players.filter(
                        (p) => p.id !== roomState.buzzerSettings.moderatorPlayerId,
                      ).length < 1
                    : roomState.players.length < 2
                }
                onClick={handleStartGame}
              >
                <Play size={22} fill="currentColor" />
                <span>
                  {roomState.gameMode === 'buzzer' ? 'BUZZER OYUNUNU BAŞLAT' : 'OYUNU BAŞLAT'}
                </span>
              </button>
            </div>
          </section>
        </main>
      )}

      {/* BUZZER EKRANI */}
      {roomState && roomState.phase !== 'lobby' && roomState.gameMode === 'buzzer' && (
        <BuzzerTvView
          roomState={roomState}
          muted={muted}
          onReturnToLobby={handleReturnToLobby}
          onPlayAgain={handlePlayAgain}
        />
      )}

      {/* OYUN VE PATLAMA EKRANI */}
      {roomState &&
        roomState.gameMode === 'hot-potato' &&
        (roomState.phase === 'playing' || roomState.phase === 'exploded') && (
        <main className="tv-game-layout">
          <div className="category-stage glass-card">
            <div className="category-kicker">
              <span>AKTİF KATEGORİ</span>
              {roomState.chaosEvent.type !== 'none' && (
                <span className={`chaos-banner chaos-${roomState.chaosEvent.type}`}>
                  <Zap size={16} />
                  <strong>{roomState.chaosEvent.title}</strong> — {roomState.chaosEvent.description}
                </span>
              )}
            </div>
            <h2 className="category-title">{roomState.category?.text ?? '...'}</h2>
          </div>

          <div className="game-center-grid">
            <div className="scene-arena">
              <ThreeBombScene
                phase={roomState.phase}
                heat={roomState.heat}
                direction={roomState.direction}
                chaosType={roomState.chaosEvent.type}
                passCounter={passCounter}
                undoCounter={undoCounter}
                explosionCounter={explosionCounter}
              />

              {roomState.phase === 'playing' && (
                <div className="tension-overlay-pill">
                  <span
                    className={`tension-dot ${roomState.heat > 0.72 ? 'dot-hot' : roomState.heat > 0.4 ? 'dot-warm' : ''}`}
                  />
                  <span>{getHeatLabel(roomState.heat)}</span>
                </div>
              )}

              {roomState.phase === 'playing' && activeHolder && (
                <div className="active-holder-banner">
                  <span className="holder-banner-emoji">{activeHolder.avatar}</span>
                  <div>
                    <small>ŞU AN BOMBA ONDA</small>
                    <strong>{activeHolder.name}</strong>
                  </div>
                </div>
              )}

              {/* PATLAMA ÖZETİ */}
              {roomState.phase === 'exploded' && roomState.lastExplosion && (
                <div className="explosion-overlay-card">
                  <div className="boom-title">💥 GÜÜÜM! PATLADI!</div>
                  <div className="boom-victim">
                    <span className="boom-avatar">{roomState.lastExplosion.victimAvatar}</span>
                    <div>
                      <strong>{roomState.lastExplosion.victimName}</strong>
                      <p>{roomState.lastExplosion.quip}</p>
                    </div>
                  </div>
                  <div className="boom-badges">
                    <span className={roomState.lastExplosion.eliminated ? 'badge-eliminated' : 'badge-hurt'}>
                      {roomState.lastExplosion.eliminated
                        ? 'ELENDİ!'
                        : `Kalan Can: ${roomState.lastExplosion.remainingLives}`}
                    </span>
                    <span className="badge-neutral">
                      Turda {roomState.lastExplosion.passesInRound} pas atıldı
                    </span>
                  </div>

                  {roomState.players.filter((p) => !p.eliminated).length > 1 ? (
                    <button type="button" className="primary-cta next-round-btn" onClick={handleNextRound}>
                      <Play size={18} fill="currentColor" />
                      <span>
                        {autoCountdown !== null
                          ? `Sonraki Tur (${autoCountdown} sn) — Hemen Başlat`
                          : 'SONRAKİ TURU BAŞLAT'}
                      </span>
                    </button>
                  ) : (
                    <div className="finishing-hint">
                      🏆 Şampiyon açıklanıyor{autoCountdown !== null ? ` (${autoCountdown} sn)...` : '...'}
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>

          <div className="moderator-bar">
            <button
              type="button"
              className="undo-btn"
              disabled={!roomState.canUndo}
              onClick={handleUndo}
            >
              <Undo2 size={18} />
              <span>Geçersiz Say / Geri Al</span>
            </button>
            <div className="moderator-tip">
              Cevabı beğenmedin mi? <strong>Geri Al</strong> ile patatesi bir önceki oyuncuya iade et!
            </div>
          </div>

          <PlayerRing
            players={roomState.players}
            currentHolderId={roomState.currentHolderId}
            direction={roomState.direction}
            heat={roomState.heat}
            isPlaying={roomState.phase === 'playing'}
          />
        </main>
      )}

      {/* KAZANAN VE İSTATİSTİKLER */}
      {roomState &&
        roomState.gameMode === 'hot-potato' &&
        roomState.phase === 'finished' &&
        roomState.gameSummary && (
        <main className="tv-finish-layout">
          <div className="finish-hero glass-card">
            <div className="finish-scene">
              <ThreeBombScene
                phase="finished"
                heat={0}
                direction={1}
                chaosType="none"
                passCounter={passCounter}
                undoCounter={undoCounter}
                explosionCounter={explosionCounter}
              />
            </div>

            <div className="winner-panel">
              <span className="winner-kicker">
                <Trophy size={18} /> ŞAMPİYON
              </span>
              {roomState.gameSummary.winner ? (
                <>
                  <div className="winner-avatar">{roomState.gameSummary.winner.avatar}</div>
                  <h2 className="winner-name">{roomState.gameSummary.winner.name}</h2>
                  <p className="winner-meta">
                    {roomState.gameSummary.totalRounds} tur · Toplam {roomState.gameSummary.totalPasses} pas
                  </p>
                </>
              ) : (
                <h2 className="winner-name">Oyun Tamamlandı</h2>
              )}

              <div className="finish-actions">
                <button type="button" className="primary-cta" onClick={handlePlayAgain}>
                  <Play size={18} fill="currentColor" /> Aynı Oyuncularla Tekrar Oyna
                </button>
                <button type="button" className="secondary-cta" onClick={handleReturnToLobby}>
                  <RotateCcw size={18} /> Lobiye Dön
                </button>
              </div>
            </div>
          </div>

          <div className="awards-grid">
            {roomState.gameSummary.mostPasses && (
              <div className="award-card glass-card">
                <Award size={20} className="award-icon" />
                <span className="award-title">En Çok Pas Devreden</span>
                <strong>
                  {roomState.gameSummary.mostPasses.avatar} {roomState.gameSummary.mostPasses.name}
                </strong>
                <small>{roomState.gameSummary.mostPasses.valueLabel}</small>
              </div>
            )}
            {roomState.gameSummary.fastestPass && (
              <div className="award-card glass-card">
                <Timer size={20} className="award-icon" />
                <span className="award-title">En Hızlı Devreden</span>
                <strong>
                  {roomState.gameSummary.fastestPass.avatar} {roomState.gameSummary.fastestPass.name}
                </strong>
                <small>{roomState.gameSummary.fastestPass.valueLabel}</small>
              </div>
            )}
            {roomState.gameSummary.longestHold && (
              <div className="award-card glass-card">
                <Flame size={20} className="award-icon" />
                <span className="award-title">En Uzun Tutan</span>
                <strong>
                  {roomState.gameSummary.longestHold.avatar} {roomState.gameSummary.longestHold.name}
                </strong>
                <small>{roomState.gameSummary.longestHold.valueLabel}</small>
              </div>
            )}
            {roomState.gameSummary.mostChaosSurvived && (
              <div className="award-card glass-card">
                <Zap size={20} className="award-icon" />
                <span className="award-title">En Çok Kaos Atlatan</span>
                <strong>
                  {roomState.gameSummary.mostChaosSurvived.avatar}{' '}
                  {roomState.gameSummary.mostChaosSurvived.name}
                </strong>
                <small>{roomState.gameSummary.mostChaosSurvived.valueLabel}</small>
              </div>
            )}
          </div>

          <div className="rankings-card glass-card">
            <h3>Sıralama</h3>
            <div className="rankings-list">
              {roomState.gameSummary.rankings.map((p, idx) => (
                <div key={p.id} className="ranking-row">
                  <span className="rank-num">#{idx + 1}</span>
                  <span className="rank-avatar">{p.avatar}</span>
                  <span className="rank-name">{p.name}</span>
                  <span className="rank-stat">{p.stats.passCount} pas</span>
                  <span className="rank-stat">{p.stats.explosionsTaken} patlama</span>
                  <span className="rank-lives">
                    {p.eliminated ? 'Elendi' : `${p.lives} can`}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </main>
      )}
    </div>
  );
}
