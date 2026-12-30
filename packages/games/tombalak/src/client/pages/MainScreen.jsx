import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { io } from 'socket.io-client';
import {
  Award,
  Bot,
  Camera,
  Grid3X3,
  Pause,
  Play,
  Radio,
  RefreshCw,
  Settings,
  Sparkles,
  Trash2,
  Trophy,
  Users,
  Volume2,
  VolumeX,
  Wallet,
} from 'lucide-react';
import { AvatarBadge } from '@fun-time/game-hirsizvar/client';
import { formatMoney, getDecadeColor } from '../../shared/constants.js';
import { radioManager } from '../audio/radioManager.js';
import { soundManager } from '../audio/soundManager.js';
import { TombalaScene } from '../three/TombalaScene.js';
import AwardsCeremonyModal from '../components/AwardsCeremonyModal.jsx';
import Board90Modal from '../components/Board90Modal.jsx';
import CardEditorModal from '../components/CardEditorModal.jsx';
import CelebrationOverlay from '../components/CelebrationOverlay.jsx';
import CountdownWidget from '../components/CountdownWidget.jsx';
import HostSettingsModal from '../components/HostSettingsModal.jsx';
import KasaModal from '../components/KasaModal.jsx';
import PayoutSummaryModal from '../components/PayoutSummaryModal.jsx';
import PhotoAlbumModal from '../components/PhotoAlbumModal.jsx';
import PhotoWallOverlay from '../components/PhotoWallOverlay.jsx';
import RadioModal from '../components/RadioModal.jsx';
import ReactionOverlay from '../components/ReactionOverlay.jsx';
import TombalaCard from '../components/TombalaCard.jsx';

export default function MainScreen({
  hubRoomCode,
  hubHostPin,
  embeddedInHub = false,
  onOpenRadio,
  onOpenPhotos,
  onOpenAwards,
} = {}) {
  const [gameState, setGameState] = useState(null);
  const [network, setNetwork] = useState(null);
  const [radio, setRadio] = useState(() => radioManager.getState());
  const [showBoard, setShowBoard] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [showRadio, setShowRadio] = useState(false);
  const [showKasa, setShowKasa] = useState(false);
  const [showSummary, setShowSummary] = useState(false);
  const [showAwards, setShowAwards] = useState(false);
  const [showPhotos, setShowPhotos] = useState(false);
  const [livePolaroids, setLivePolaroids] = useState([]);
  const [surpriseBanner, setSurpriseBanner] = useState(null);
  const [commentaryBanner, setCommentaryBanner] = useState('');
  const [editingCard, setEditingCard] = useState(null);
  const [midnightOverlay, setMidnightOverlay] = useState(false);
  const [reactions, setReactions] = useState([]);
  const [autoRemainingSec, setAutoRemainingSec] = useState(null);
  const [toast, setToast] = useState('');
  const [hubDockSlot, setHubDockSlot] = useState(null);

  useEffect(() => {
    soundManager.setHubVoiceMode(embeddedInHub);
    return () => {
      if (embeddedInHub) soundManager.setHubVoiceMode(false);
    };
  }, [embeddedInHub]);

  useEffect(() => {
    if (!embeddedInHub) {
      setHubDockSlot(null);
      return;
    }
    setHubDockSlot(document.getElementById('ft-hub-dock-slot'));
  }, [embeddedInHub]);

  const [priceDraft, setPriceDraft] = useState('100');
  const [c1Draft, setC1Draft] = useState('20');
  const [c2Draft, setC2Draft] = useState('30');
  const [tbDraft, setTbDraft] = useState('50');

  const canvasRef = useRef(null);
  const sceneRef = useRef(null);
  const sphereSlotRef = useRef(null);
  const socketRef = useRef(null);
  const stateRef = useRef(null);
  const surpriseTimerRef = useRef(null);

  stateRef.current = gameState;

  useEffect(() => radioManager.subscribe(setRadio), []);

  const showToast = useCallback((msg) => {
    setToast(msg);
    setTimeout(() => {
      setToast((prev) => (prev === msg ? '' : prev));
    }, 3200);
  }, []);

  // Init Three.js festive scene
  useEffect(() => {
    if (!canvasRef.current) return undefined;
    const scene = new TombalaScene(canvasRef.current);
    sceneRef.current = scene;
    return () => {
      scene.dispose();
      sceneRef.current = null;
    };
  }, []);

  // Sync 3D Tombala Sphere anchor rect to DOM slot
  useEffect(() => {
    const sync = () => {
      if (!sceneRef.current) return;
      if (gameState && gameState.phase !== 'lobby' && sphereSlotRef.current) {
        const rect = sphereSlotRef.current.getBoundingClientRect();
        const cRect = canvasRef.current?.getBoundingClientRect() || { left: 0, top: 0 };
        sceneRef.current.setSphereAnchor({
          left: rect.left - cRect.left,
          top: rect.top - cRect.top,
          width: rect.width,
          height: rect.height,
        });
      } else {
        sceneRef.current.setSphereAnchor(null);
      }
    };
    sync();
    const rafId = requestAnimationFrame(sync);
    window.addEventListener('resize', sync);
    window.addEventListener('scroll', sync, { passive: true });
    const id = setInterval(sync, 300);
    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('resize', sync);
      window.removeEventListener('scroll', sync);
      clearInterval(id);
    };
  }, [gameState?.phase]);

  useEffect(() => {
    fetch('/api/network')
      .then((r) => r.json())
      .then(setNetwork)
      .catch(() => {});
  }, []);

  // Init socket on /game/tombalak
  useEffect(() => {
    const socket = io('/game/tombalak', {
      auth: { roomCode: hubRoomCode, role: 'tv', pin: hubHostPin },
      reconnection: true,
    });
    socketRef.current = socket;

    socket.on('game:state', (next) => {
      setGameState(next);
      soundManager.setPreferences({
        soundEnabled: next.settings?.soundEnabled,
        voiceEnabled: next.settings?.voiceEnabled,
        rhymesEnabled: next.settings?.rhymesEnabled,
        voiceProfile: next.settings?.voiceProfile || 'ahmet',
      });
    });

    socket.on('game:network', (netInfo) => {
      setNetwork(netInfo);
    });

    socket.on('game:drawn', (payload) => {
      const { number, celebration, totemHits, surpriseHit, commentary } = payload;
      soundManager.playSphereSpin();
      soundManager.playBallPop();
      sceneRef.current?.triggerBallDraw(number);
      setTimeout(() => {
        const els = Array.from(document.querySelectorAll('.side-cards-col .tombala-cell.is-latest')).slice(0, 8);
        if (els.length > 0) {
          const cRect = canvasRef.current?.getBoundingClientRect() || { left: 0, top: 0 };
          sceneRef.current?.triggerCellMatchBeams(
            els.map((el) => {
              const r = el.getBoundingClientRect();
              return { left: r.left - cRect.left, top: r.top - cRect.top, width: r.width, height: r.height };
            }),
            getDecadeColor(number)
          );
        }
      }, 360);

      if (totemHits?.length > 0) {
        const names = totemHits.map((t) => t.playerName).join(', ');
        const rx = {
          id: `tmhit_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          type: 'totemHit',
          playerName: names,
          number,
          xPct: 50,
          yPct: 30,
        };
        setReactions((prev) => [...prev.slice(-12), rx]);
        soundManager.playTotemHit();
        sceneRef.current?.triggerReactionBurst('totemHit', { xPct: 50, yPct: 35 });
        setTimeout(() => {
          setReactions((prev) => prev.filter((item) => item.id !== rx.id));
        }, 5000);
      }

      if (surpriseHit) {
        if (surpriseTimerRef.current) clearTimeout(surpriseTimerRef.current);
        setSurpriseBanner(surpriseHit);
        soundManager.playSurpriseChime();
        sceneRef.current?.triggerReactionBurst('surprise', { xPct: 50, yPct: 30 });
        surpriseTimerRef.current = setTimeout(() => {
          surpriseTimerRef.current = null;
          setSurpriseBanner(null);
        }, 22000);
      }

      if (celebration) {
        soundManager.prefetchCelebration(celebration);
        setTimeout(() => {
          sceneRef.current?.triggerCelebration(celebration.type);
          if (celebration.type === 'cinko1' || celebration.type === 'cinko2') {
            soundManager.playCinkoFanfare();
          } else {
            soundManager.playTombalaFanfare();
          }
          soundManager.announceCelebration(celebration);
        }, 520);
      } else {
        if (commentary?.text) {
          setCommentaryBanner(commentary.text);
          setTimeout(() => {
            setCommentaryBanner((prev) => (prev === commentary.text ? '' : prev));
          }, 6500);
        }
        soundManager.announceNumber(number, commentary?.text || '', {
          rhymeText: payload.rhyme || '',
          rhymeIsAi: Boolean(payload.rhymeIsAi),
        });
      }
    });

    socket.on('game:commentary', (payload) => {
      if (!payload?.text) return;
      const line = payload.isAi ? `🤖 ${payload.text}` : payload.text;
      setCommentaryBanner(line);
      setTimeout(() => {
        setCommentaryBanner((prev) => (prev === line ? '' : prev));
      }, 6500);
      soundManager.queueCommentary(payload.text);
    });

    socket.on('game:roast', (roast) => {
      if (!roast?.text) return;
      const xPct = 50;
      const yPct = 24;
      const enriched = {
        id: roast.id || `rs_${Date.now()}`,
        type: 'roast',
        senderName: roast.senderName,
        targetName: roast.targetName,
        text: roast.text,
        isAi: Boolean(roast.isAi),
        xPct,
        yPct,
      };
      setReactions((prev) => [...prev.slice(-12), enriched]);
      soundManager.playRoastPop();
      soundManager.queueRoast(roast.text);
      sceneRef.current?.triggerReactionBurst('roast', { xPct, yPct });
      setTimeout(() => {
        setReactions((prev) => prev.filter((item) => item.id !== enriched.id));
      }, 7500);
    });

    socket.on('game:totem', (totem) => {
      const xPct = 24 + Math.random() * 52;
      const yPct = 24 + Math.random() * 28;
      const enriched = {
        id: totem.id || `tm_${Date.now()}`,
        type: 'totem',
        playerName: totem.playerName,
        number: totem.number,
        xPct,
        yPct,
      };
      setReactions((prev) => [...prev.slice(-12), enriched]);
      soundManager.playTotemCall();
      sceneRef.current?.triggerReactionBurst('totem', { xPct, yPct });
      setTimeout(() => {
        setReactions((prev) => prev.filter((item) => item.id !== enriched.id));
      }, 4200);
    });

    socket.on('game:photo', (photo) => {
      setLivePolaroids((prev) => [...prev.slice(-1), photo]);
      soundManager.playCameraShutter();
      setTimeout(() => {
        setLivePolaroids((prev) => prev.filter((p) => p.id !== photo.id));
      }, 8000);
    });

    socket.on('game:reaction', (rx) => {
      let xPct = 20 + Math.random() * 60;
      let yPct = 40 + Math.random() * 25;
      if (rx.type === 'snow') {
        xPct = 18 + Math.random() * 64;
        yPct = 18 + Math.random() * 54;
      } else if (rx.type === 'firework') {
        xPct = 16 + Math.random() * 68;
        yPct = 14 + Math.random() * 28;
      } else if (rx.type === 'cheers') {
        xPct = 22 + Math.random() * 56;
        yPct = 26 + Math.random() * 38;
      } else if (rx.type === 'clap') {
        xPct = 18 + Math.random() * 64;
      } else if (rx.type === 'oneaway') {
        xPct = 32 + Math.random() * 36;
      }

      const enriched = { ...rx, xPct, yPct };
      setReactions((prev) => [...prev.slice(-12), enriched]);
      soundManager.playReaction(rx.type);
      sceneRef.current?.triggerReactionBurst(rx.type, { xPct, yPct });
      setTimeout(() => {
        setReactions((prev) => prev.filter((item) => item.id !== enriched.id));
      }, 4200);
    });

    socket.on('game:midnight', () => {
      setMidnightOverlay(true);
      sceneRef.current?.triggerCelebration('midnight');
      soundManager.playTombalaFanfare();
      soundManager.playFireworkBoom();
      soundManager.announceClip('new_year', 'Mutlu yıllar!');
    });

    return () => {
      if (surpriseTimerRef.current) {
        clearTimeout(surpriseTimerRef.current);
        surpriseTimerRef.current = null;
      }
      socket.disconnect();
      socketRef.current = null;
    };
  }, [hubRoomCode, hubHostPin]);

  useEffect(() => {
    const unsubscribe = soundManager.subscribeSpeaking(({ speaking, kind }) => {
      socketRef.current?.emit('host:speechState', { speaking, kind });
    });
    return () => {
      unsubscribe();
      socketRef.current?.emit('host:speechState', { speaking: false, kind: null });
    };
  }, []);

  useEffect(() => {
    if (!gameState?.settings) return;
    setPriceDraft(String(gameState.settings.cardPrice));
    setC1Draft(String(gameState.settings.split.cinko1));
    setC2Draft(String(gameState.settings.split.cinko2));
    setTbDraft(String(gameState.settings.split.tombala));
  }, [
    gameState?.settings?.cardPrice,
    gameState?.settings?.split?.cinko1,
    gameState?.settings?.split?.cinko2,
    gameState?.settings?.split?.tombala,
  ]);

  useEffect(() => {
    if (!gameState?.autoDrawActive || !gameState?.autoDrawDeadline) {
      setAutoRemainingSec(null);
      return undefined;
    }
    const tick = () => {
      const rem = Math.max(0, (gameState.autoDrawDeadline - Date.now()) / 1000);
      setAutoRemainingSec(Math.ceil(rem));
    };
    tick();
    const id = setInterval(tick, 200);
    return () => clearInterval(id);
  }, [gameState?.autoDrawActive, gameState?.autoDrawDeadline]);

  const emitHost = useCallback((event, payload = {}, onOk = null) => {
    soundManager.unlock();
    socketRef.current?.emit(event, payload, (res) => {
      if (res && res.ok === false) {
        showToast(res.error || 'İşlem gerçekleştirilemedi.');
      } else {
        onOk?.(res);
      }
    });
  }, [showToast]);

  const handleDraw = useCallback(() => {
    const s = stateRef.current;
    if (!s || s.phase !== 'playing') return;
    emitHost('host:draw');
  }, [emitHost]);

  const handleResume = useCallback(() => {
    sceneRef.current?.stopCelebration();
    soundManager.stopVoice();
    emitHost('host:resume');
  }, [emitHost]);

  const handlePrimaryAction = useCallback(() => {
    const s = stateRef.current;
    if (!s) return;
    if (midnightOverlay) {
      setMidnightOverlay(false);
      sceneRef.current?.stopCelebration();
      return;
    }
    if (s.phase === 'celebrating' && s.pendingCelebration) {
      handleResume();
    } else if (s.phase === 'finished') {
      if (s.pendingCelebration) emitHost('host:resume');
      setShowSummary(true);
    } else if (s.phase === 'playing') {
      handleDraw();
    }
  }, [emitHost, handleDraw, handleResume, midnightOverlay]);

  const handleToggleAuto = useCallback(() => {
    const s = stateRef.current;
    if (!s) return;
    emitHost('host:toggleAutoDraw', { enabled: !s.autoDrawActive });
  }, [emitHost]);

  const handleUpdateSettings = useCallback((partial) => {
    emitHost('host:updateSettings', partial);
  }, [emitHost]);

  const handleSavePotSettings = () => {
    const c1 = Number(c1Draft);
    const c2 = Number(c2Draft);
    const tb = Number(tbDraft);
    if (c1 + c2 + tb !== 100) {
      showToast('Ödül yüzdeleri toplamı tam %100 olmalıdır.');
      return;
    }
    handleUpdateSettings({
      cardPrice: Number(priceDraft),
      split: { cinko1: c1, cinko2: c2, tombala: tb },
    });
    showToast('Kasa ayarları güncellendi.');
  };

  useEffect(() => {
    const onKeyDown = (e) => {
      const tag = e.target?.tagName?.toLowerCase();
      if (tag === 'input' || tag === 'textarea' || tag === 'select') return;
      const s = stateRef.current;
      if (!s) return;

      if (e.code === 'Space') {
        e.preventDefault();
        if (midnightOverlay) {
          setMidnightOverlay(false);
          sceneRef.current?.stopCelebration();
          return;
        }
        if (s.phase === 'celebrating' && s.pendingCelebration) {
          handleResume();
        } else if (s.phase === 'finished' && s.pendingCelebration) {
          emitHost('host:resume');
          setShowSummary(true);
        } else if (s.phase === 'playing') {
          handleDraw();
        }
      } else if (e.key === 'b' || e.key === 'B') {
        setShowBoard((v) => !v);
      } else if (e.key === 'k' || e.key === 'K') {
        setShowKasa((v) => !v);
      } else if (e.key === 'a' || e.key === 'A') {
        if (s.phase === 'playing') handleToggleAuto();
      } else if (e.key === 'm' || e.key === 'M') {
        if (embeddedInHub) {
          handleUpdateSettings({ soundEnabled: !s.settings.soundEnabled });
        } else {
          handleUpdateSettings({
            voiceEnabled: !(s.settings.voiceEnabled && s.settings.soundEnabled),
            soundEnabled: !(s.settings.voiceEnabled && s.settings.soundEnabled),
          });
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [emitHost, handleDraw, handleResume, handleToggleAuto, handleUpdateSettings, midnightOverlay]);

  const drawnSet = useMemo(() => new Set(gameState?.drawnNumbers || []), [gameState?.drawnNumbers]);
  const recentBalls = useMemo(
    () => (gameState?.drawnNumbers || []).slice(-6, -1).reverse(),
    [gameState?.drawnNumbers]
  );

  const { leftCards, rightCards } = useMemo(() => {
    const cards = gameState?.cards || [];
    const left = [];
    const right = [];
    cards.forEach((c, idx) => {
      if (idx % 2 === 0) left.push(c);
      else right.push(c);
    });
    return { leftCards: left, rightCards: right };
  }, [gameState?.cards]);

  const handleMidnightFire = useCallback(() => {
    setMidnightOverlay(true);
    sceneRef.current?.triggerCelebration('midnight');
    soundManager.playTombalaFanfare();
    soundManager.announceClip('new_year', 'Mutlu yıllar!');
  }, []);

  const handleSpeakDynamic = useCallback((text) => soundManager.speakDynamicText(text), []);
  const handleStopSpeak = useCallback(() => soundManager.stopVoice(), []);
  const handleAwardsFireworks = useCallback(() => {
    sceneRef.current?.triggerCelebration('tombala');
  }, []);

  const tensionActive = Boolean(gameState?.tension?.active);
  useEffect(() => {
    sceneRef.current?.setTensionMode(tensionActive);
    radioManager.setTensionDucked(tensionActive);
    soundManager.setTensionHeartbeat(tensionActive);
    return () => {
      sceneRef.current?.setTensionMode(false);
      radioManager.setTensionDucked(false);
      soundManager.setTensionHeartbeat(false);
    };
  }, [tensionActive]);

  useEffect(() => {
    if (gameState?.phase === 'playing' && !midnightOverlay) {
      sceneRef.current?.stopCelebration();
    }
  }, [gameState?.phase, midnightOverlay]);

  useEffect(() => {
    if (gameState?.phase === 'lobby') {
      if (surpriseTimerRef.current) {
        clearTimeout(surpriseTimerRef.current);
        surpriseTimerRef.current = null;
      }
      setSurpriseBanner(null);
    }
  }, [gameState?.phase]);

  const currency = gameState?.settings?.currency || 'TL';
  const mutedAll = !gameState?.settings?.soundEnabled && !gameState?.settings?.voiceEnabled;
  const activeCelebration = midnightOverlay
    ? { type: 'midnight', title: 'MUTLU YILLAR! 🎉' }
    : gameState?.pendingCelebration;

  const renderRadioMiniBar = (compact = false) => (
    <div className={`radio-mini-bar ${compact ? 'compact' : ''}`}>
      <button
        type="button"
        className={`icon-btn radio-mini-play ${radio.playing ? 'playing' : ''}`}
        title={radio.playing ? 'Radyoyu Durdur' : 'Radyoyu Başlat'}
        onClick={() => radioManager.toggle()}
      >
        {radio.playing ? <Pause size={14} /> : <Play size={14} />}
      </button>

      <div className="radio-mini-info" onClick={() => setShowRadio(true)} title="Radyo seç">
        <div className="radio-mini-name">
          <Radio size={12} color="#f4c66a" />
          <span>{radio.station?.name || 'Radyo Seç'}</span>
        </div>
        {radio.playing && (
          <div className="radio-mini-state">
            {radio.buffering ? 'Bağlanıyor...' : radio.ducked ? 'Okuyucu için kısıldı' : 'Canlı çalıyor'}
          </div>
        )}
      </div>

      <input
        type="range"
        min="0"
        max="0.75"
        step="0.01"
        aria-label="Radyo sesi"
        className="radio-mini-slider"
        value={radio.volume}
        onChange={(e) => radioManager.setVolume(Number(e.target.value))}
      />

      <button
        type="button"
        className="btn-glass radio-mini-pick"
        onClick={() => setShowRadio(true)}
      >
        Radyo
      </button>
    </div>
  );

  return (
    <div
      className={`main-shell ${tensionActive ? 'tension-active' : ''} ${surpriseBanner ? 'has-surprise-bar' : ''}`}
      style={!gameState ? { alignItems: 'center', justifyContent: 'center' } : undefined}
    >
      <canvas ref={canvasRef} className="three-canvas" />
      {!gameState ? (
        <div className="glass-card" style={{ zIndex: 20, textAlign: 'center', padding: '2rem 2.6rem' }}>
          <h1 className="brand-title">Tombalak</h1>
          <p style={{ color: 'var(--muted)' }}>Yılbaşı masası hazırlanıyor...</p>
        </div>
      ) : (
        <>
          {tensionActive && <div className="tension-vignette" aria-hidden="true" />}
          <ReactionOverlay reactions={reactions} />
          <PhotoWallOverlay
            photos={livePolaroids}
            onDismiss={(id) => setLivePolaroids((prev) => prev.filter((p) => p.id !== id))}
          />

          <div className="main-content">
        {embeddedInHub && hubDockSlot && createPortal(
          <>
            <span className="shrink-0 whitespace-nowrap rounded-full border border-white/15 bg-white/8 px-2.5 py-1 text-[11px] font-extrabold text-amber-200">
              {gameState.roundNumber}. El · {formatMoney(gameState.pot, currency)} · {gameState.cards.length} Kart
            </span>
            {(() => {
              const ledgerRounds = gameState.nightLedger?.roundCount || 0;
              return (
                <button
                  type="button"
                  title="Gece Kasası & Hesaplaşma [K]"
                  onClick={() => setShowKasa(true)}
                  className={`inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full border px-2.5 py-1 text-xs font-extrabold transition ${
                    ledgerRounds > 0
                      ? 'border-amber-300/45 bg-amber-400/20 text-amber-100 hover:bg-amber-400/30'
                      : 'border-white/15 bg-white/10 text-slate-100 hover:bg-white/20'
                  }`}
                >
                  <Wallet size={13} /> Kasa{ledgerRounds > 0 ? ` (${ledgerRounds} El)` : ''}
                </button>
              );
            })()}
            <button
              type="button"
              title="Büyük 1–90 Sayı Panosu [B]"
              onClick={() => setShowBoard(true)}
              className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full border border-white/15 bg-white/10 px-2.5 py-1 text-xs font-extrabold text-slate-100 transition hover:bg-white/20"
            >
              <Grid3X3 size={13} /> Pano ({gameState.drawnNumbers.length})
            </button>
            <button
              type="button"
              title="Efekt seslerini aç/kapat [M]"
              onClick={() =>
                handleUpdateSettings({
                  soundEnabled: !gameState.settings.soundEnabled,
                })
              }
              className={`shrink-0 rounded-full p-1.5 transition ${
                !gameState.settings.soundEnabled
                  ? 'bg-rose-500/25 text-rose-200 hover:bg-rose-500/35'
                  : 'bg-emerald-500/20 text-emerald-200 hover:bg-emerald-500/30'
              }`}
            >
              {!gameState.settings.soundEnabled ? <VolumeX size={14} /> : <Volume2 size={14} />}
            </button>
            {gameState.phase === 'finished' && (
              <button
                type="button"
                onClick={() => setShowSummary(true)}
                className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full border border-amber-300/45 bg-amber-400/25 px-2.5 py-1 text-xs font-extrabold text-amber-100 transition hover:bg-amber-400/35"
              >
                <Trophy size={13} /> Ödül Özeti
              </button>
            )}
            <button
              type="button"
              onClick={() => setShowSettings(true)}
              className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full border border-white/15 bg-white/10 px-2.5 py-1 text-xs font-extrabold text-slate-100 transition hover:bg-white/20"
            >
              <Settings size={13} /> Ayarlar
            </button>
          </>,
          hubDockSlot,
        )}

        {/* Global Top Bar (standalone only; inside Hub it moves into HubDock) */}
        {!embeddedInHub && (
        <header className="top-header">
          <div className="brand-mark">
            <div>
              <h1 className="brand-title">🎄 Tombalak</h1>
              <div className="brand-sub">
                {gameState.roundNumber}. El · Kasa: {formatMoney(gameState.pot, currency)} · {gameState.cards.length} Kart · Ses: {gameState.settings.voiceProfile === 'emel' ? 'Emel' : 'Ahmet'}
              </div>
            </div>
          </div>

          <div className="header-right">
            {!embeddedInHub && gameState.phase === 'lobby' && renderRadioMiniBar(true)}

            {!embeddedInHub && <CountdownWidget onMidnight={handleMidnightFire} />}

            {(() => {
              const ledgerRounds = gameState.nightLedger?.roundCount || 0;
              return (
                <button
                  type="button"
                  className={`btn-glass ${ledgerRounds > 0 ? 'active' : ''}`}
                  title="Gece Kasası & Hesaplaşma [K]"
                  onClick={() => setShowKasa(true)}
                >
                  <Wallet size={16} /> Kasa{ledgerRounds > 0 ? ` (${ledgerRounds} El)` : ''}
                </button>
              );
            })()}

            <button
              type="button"
              className="btn-glass"
              title="Yılbaşı Ödül Töreni"
              onClick={() => (embeddedInHub && onOpenAwards ? onOpenAwards() : setShowAwards(true))}
            >
              <Award size={16} /> Ödüller
            </button>

            <button
              type="button"
              className="btn-glass"
              title="Yılbaşı Anı Duvarı"
              onClick={() => (embeddedInHub && onOpenPhotos ? onOpenPhotos() : setShowPhotos(true))}
            >
              <Camera size={16} /> Anılar{(gameState.photoCount || 0) > 0 ? ` (${gameState.photoCount})` : ''}
            </button>

            <button
              type="button"
              className="btn-glass"
              title="Büyük 1–90 Sayı Panosu [B]"
              onClick={() => setShowBoard(true)}
            >
              <Grid3X3 size={16} /> Pano ({gameState.drawnNumbers.length})
            </button>

            <button
              type="button"
              className={`btn-glass ${mutedAll ? '' : 'active'}`}
              title="Sesi aç/kapat [M]"
              onClick={() =>
                handleUpdateSettings({
                  voiceEnabled: mutedAll,
                  soundEnabled: mutedAll,
                })
              }
            >
              {mutedAll ? <VolumeX size={16} /> : <Volume2 size={16} />}
            </button>

            {gameState.phase === 'finished' && (
              <button type="button" className="btn-glass active" onClick={() => setShowSummary(true)}>
                <Trophy size={16} /> Ödül Özeti
              </button>
            )}

            <button type="button" className="btn-glass" onClick={() => setShowSettings(true)}>
              <Settings size={16} /> Ayarlar
            </button>
          </div>
        </header>
        )}

        {toast && (
          <div className="status-banner warn" style={{ textAlign: 'center', zIndex: 35 }}>
            {toast}
          </div>
        )}

        {tensionActive && (
          <div className="tension-strip" role="status">
            🔥 <strong>FİNAL GERİLİMİ:</strong>{' '}
            {(gameState.tension?.waiters || [])
              .map((w) => `${w.playerName}: ${(w.needed || []).join(', ')}`)
              .join(' · ')}
          </div>
        )}

        {commentaryBanner && (
          <div className="commentary-ticker" role="status">
            🎙️ {commentaryBanner}
          </div>
        )}

        {/* LOBBY VIEW: LEFT = Kullanıcı Kartları & Bağlı Oyuncular | RIGHT = Oyun & Kasa Ayarları */}
        {gameState.phase === 'lobby' ? (
          <div className="lobby-layout">
            <section className="lobby-gallery">
              <div className="glass-card gallery-header">
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
                  <Users size={20} color="#f4c66a" />
                  <div>
                    <div style={{ fontWeight: 800, fontSize: '1.08rem' }}>
                      Masa Lobisi — {gameState.players.length} Oyuncu, {gameState.cards.length} Kart
                    </div>
                    <div style={{ fontSize: '0.78rem', color: 'var(--muted)' }}>
                      Oyuncular kartlarını okutup onayladıkça avatarlarıyla anında burada görünür.
                    </div>
                  </div>
                </div>
                <span className="tier-chip active">
                  Toplam Kasa: {formatMoney(gameState.pot, currency)}
                </span>
              </div>

              {gameState.players.length > 0 && (
                <div className="lobby-players-strip">
                  {gameState.players.map((p) => (
                    <div key={p.id} className="lobby-player-pill">
                      {p.avatar ? (
                        <span className="lobby-player-avatar">
                          <AvatarBadge avatar={p.avatar} size={28} />
                        </span>
                      ) : (
                        <span className="lobby-player-fallback">{p.isBot ? '🤖' : '🎄'}</span>
                      )}
                      <div className="lobby-player-meta">
                        <span className="lobby-player-name">{p.name}</span>
                        <span className="lobby-player-count">
                          {p.cardCount > 0 ? `${p.cardCount} kart` : 'Kart bekleniyor'}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {gameState.cards.length === 0 ? (
                <div className="empty-lobby-state">
                  <Sparkles size={40} color="#f4c66a" />
                  <h3 style={{ margin: '0.3rem 0 0', color: 'var(--gold-bright)' }}>Henüz kart okutulmadı</h3>
                  <p style={{ margin: 0, maxWidth: 400 }}>
                    {embeddedInHub
                      ? 'Telefonlardan kart fotoğrafı çekip onaylayın veya sağdaki ayarlar panelinden bot ekleyin.'
                      : 'Arkadaşlarınız sağdaki QR kodu okutup kartlarını tarasın veya bot ekleyin.'}
                  </p>
                </div>
              ) : (
                <div className="lobby-cards-grid">
                  {gameState.cards.map((card) => (
                    <TombalaCard
                      key={card.id}
                      card={card}
                      showActions
                      onEdit={setEditingCard}
                      onDelete={(c) => {
                        if (window.confirm(`"${c.playerName}" adlı oyuncunun kartı silinsin mi?`)) {
                          emitHost('host:deleteCard', { cardId: c.id });
                        }
                      }}
                    />
                  ))}
                </div>
              )}
            </section>

            <aside className="lobby-sidebar">
              {!embeddedInHub && (
                <div className="glass-card qr-box">
                  <div style={{ fontSize: '0.84rem', fontWeight: 700, color: 'var(--gold)' }}>
                    TELEFONLA KATIL &amp; KART OKUT
                  </div>
                  {network?.qrDataUrl && (
                    <div className="qr-frame">
                      <img src={network.qrDataUrl} alt="Katılım QR Kodu" />
                    </div>
                  )}
                  <div className="join-url">{network?.joinUrl || 'http://localhost:3000/join'}</div>
                  <div style={{ fontSize: '0.78rem', color: 'var(--muted)' }}>
                    Aynı Wi-Fi ağından kameranızla okutun. Uygulama yüklemeye gerek yoktur.
                  </div>
                </div>
              )}

              <div className="glass-card" style={{ display: 'flex', flexDirection: 'column', gap: '0.6rem' }}>
                <div style={{ fontWeight: 800, color: 'var(--gold)', fontSize: '0.92rem' }}>
                  Masa &amp; Bot Kontrolleri
                </div>
                <button
                  type="button"
                  className="btn-gold"
                  style={{ width: '100%', fontSize: '1.05rem', padding: '0.86rem 1.2rem' }}
                  disabled={gameState.cards.length < 1}
                  onClick={() => emitHost('host:startRound')}
                >
                  <Play size={18} /> Oyunu Başlat
                </button>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.45rem' }}>
                  <button
                    type="button"
                    className="btn-glass"
                    style={{ width: '100%', justifyContent: 'center', fontSize: '0.86rem' }}
                    onClick={() => emitHost('host:addBots', { count: 1 })}
                  >
                    <Bot size={15} /> +1 Bot
                  </button>
                  <button
                    type="button"
                    className="btn-glass active"
                    style={{ width: '100%', justifyContent: 'center', fontSize: '0.86rem' }}
                    onClick={() => emitHost('host:addBots', { count: 5 })}
                  >
                    <Bot size={15} /> +5 Bot
                  </button>
                </div>
                {(gameState.botCount || 0) > 0 && (
                  <button
                    type="button"
                    className="btn-danger"
                    style={{ width: '100%', justifyContent: 'center', fontSize: '0.84rem' }}
                    onClick={() => emitHost('host:clearBots')}
                  >
                    <Trash2 size={15} /> Botları Temizle ({gameState.botCount})
                  </button>
                )}
              </div>

              <div className="glass-card">
                <div style={{ fontWeight: 800, color: 'var(--gold)', fontSize: '0.9rem', marginBottom: '0.5rem' }}>
                  Kasa ve Ödül Ayarları
                </div>
                <label className="field-label">Kart Başı Ücret ({currency})</label>
                <input
                  type="number"
                  min="0"
                  className="field-input"
                  value={priceDraft}
                  onChange={(e) => setPriceDraft(e.target.value)}
                />

                <div className="pot-settings-grid">
                  <div>
                    <label className="field-label">1. Çinko %</label>
                    <input type="number" min="0" max="100" className="field-input" value={c1Draft} onChange={(e) => setC1Draft(e.target.value)} />
                  </div>
                  <div>
                    <label className="field-label">2. Çinko %</label>
                    <input type="number" min="0" max="100" className="field-input" value={c2Draft} onChange={(e) => setC2Draft(e.target.value)} />
                  </div>
                  <div>
                    <label className="field-label">Tombala %</label>
                    <input type="number" min="0" max="100" className="field-input" value={tbDraft} onChange={(e) => setTbDraft(e.target.value)} />
                  </div>
                </div>

                <div className="pot-preview-row">
                  <span style={{ color: 'var(--muted)' }}>Toplam Kasa</span>
                  <span className="pot-total">{formatMoney(gameState.pot, currency)}</span>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.76rem', color: 'var(--muted)', marginTop: '0.28rem' }}>
                  <span>1.Ç: {formatMoney(gameState.tierPools.cinko1, currency)}</span>
                  <span>2.Ç: {formatMoney(gameState.tierPools.cinko2, currency)}</span>
                  <span>T: {formatMoney(gameState.tierPools.tombala, currency)}</span>
                </div>

                <button
                  type="button"
                  className="btn-glass"
                  style={{ width: '100%', marginTop: '0.68rem', justifyContent: 'center' }}
                  onClick={handleSavePotSettings}
                >
                  Ayarları Uygula
                </button>
              </div>

              <div className="glass-card" style={{ display: 'flex', flexDirection: 'column', gap: '0.45rem' }}>
                <div style={{ fontWeight: 800, color: 'var(--gold)', fontSize: '0.86rem' }}>
                  Hızlı Oyun Ayarları
                </div>
                <div style={{ display: 'flex', gap: '0.45rem', flexWrap: 'wrap' }}>
                  {!embeddedInHub && (
                    <button
                      type="button"
                      className={`btn-glass ${gameState.settings.voiceProfile === 'emel' ? 'active' : ''}`}
                      style={{ flex: 1, justifyContent: 'center', fontSize: '0.8rem' }}
                      onClick={() =>
                        handleUpdateSettings({
                          voiceProfile: gameState.settings.voiceProfile === 'emel' ? 'ahmet' : 'emel',
                        })
                      }
                    >
                      <Volume2 size={14} /> Ses: {gameState.settings.voiceProfile === 'emel' ? 'Emel' : 'Ahmet'}
                    </button>
                  )}
                  <button
                    type="button"
                    className={`btn-glass ${gameState.settings.rhymesEnabled ? 'active' : ''}`}
                    style={{ flex: 1, justifyContent: 'center', fontSize: '0.8rem' }}
                    onClick={() =>
                      handleUpdateSettings({ rhymesEnabled: !gameState.settings.rhymesEnabled })
                    }
                  >
                    <Sparkles size={14} /> Maniler: {gameState.settings.rhymesEnabled ? 'Açık' : 'Kapalı'}
                  </button>
                </div>
                <button
                  type="button"
                  className="btn-glass"
                  style={{ width: '100%', justifyContent: 'center', fontSize: '0.82rem' }}
                  onClick={() => setShowSettings(true)}
                >
                  <Settings size={14} /> Tüm Ayarlar
                </button>
              </div>
            </aside>
          </div>
        ) : (
          /* 3-COLUMN TV BROADCAST ARENA: Left Cards | Center Live 1-90 Board + 3D Hub | Right Cards */
          <div className="broadcast-layout">
            {/* LEFT CARDS COLUMN */}
            <aside className={`side-cards-col ${leftCards.length >= 6 ? 'ultra-dense' : leftCards.length >= 4 ? 'dense' : ''}`}>
              {leftCards.map((card) => (
                <TombalaCard
                  key={card.id}
                  card={card}
                  drawnSet={drawnSet}
                  currentNumber={gameState.currentNumber}
                />
              ))}
            </aside>

            {/* CENTER BROADCAST HUB */}
            <main className="center-hub">
              {/* Top Row: 3D Sphere + Current Drawn Number */}
              <div className="hub-hero glass-card">
                <button
                  type="button"
                  className="sphere-slot-hub"
                  ref={sphereSlotRef}
                  onClick={handlePrimaryAction}
                  title="Küreye tıklayarak sayı çek [Space]"
                  aria-label="Torbadan sayı çek"
                />

                <div className="hub-current">
                  <div
                    key={`ball-${gameState.currentNumber ?? 'idle'}`}
                    className={`current-ball-badge hub-ball ${gameState.currentNumber ? 'ball-reveal-pop' : ''}`}
                    style={{ '--ball-accent': getDecadeColor(gameState.currentNumber) }}
                    onClick={handlePrimaryAction}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        handlePrimaryAction();
                      }
                    }}
                    role="button"
                    tabIndex={0}
                    title="Sayı çekmek için tıkla [Space]"
                  >
                    {gameState.currentNumber ?? '—'}
                  </div>
                  <div
                    key={`word-${gameState.currentNumber ?? 'idle'}`}
                    className={`current-ball-info ${gameState.currentNumber ? 'ball-info-enter' : ''}`}
                  >
                    <div className="current-ball-word">
                      {gameState.currentNumber ? gameState.currentWord : 'Torba Hazır!'}
                    </div>
                    <div className="current-ball-rhyme">
                      {gameState.currentNumber
                        ? gameState.settings.rhymesEnabled
                          ? (
                            <>
                              {gameState.currentRhyme}
                              {gameState.currentRhymeIsAi && <span className="ai-rhyme-pill">✨ AI</span>}
                            </>
                          )
                          : `${gameState.remainingCount} sayı kaldı`
                        : 'Küreye tıklayın, butona basın veya Space tuşunu kullanın.'}
                    </div>
                  </div>
                </div>

                {recentBalls.length > 0 && (
                  <div className="hub-recent-row">
                    <span className="hub-recent-label">Son çekilenler:</span>
                    <div className="recent-balls">
                      {recentBalls.map((n) => (
                        <span
                          key={n}
                          className="mini-ball"
                          style={{ width: 28, height: 28, fontSize: '0.78rem', '--ball-accent': getDecadeColor(n) }}
                        >
                          {n}
                        </span>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              {/* Tier Pools & Controls (placed above the 1-90 board so always visible & clickable) */}
              <div className="hub-controls glass-card">
                {gameState.autoDrawActive && gameState.autoDrawDeadline && (
                  <div className="auto-draw-progress" aria-hidden="true">
                    <div
                      key={gameState.autoDrawDeadline}
                      className="auto-draw-progress-fill"
                      style={{
                        animationDuration: `${Math.max(0.2, (gameState.autoDrawDeadline - Date.now()) / 1000)}s`,
                      }}
                    />
                  </div>
                )}
                <div className="tier-strip" style={{ justifyContent: 'center' }}>
                  <span className={`tier-chip ${gameState.winners.cinko1 ? 'claimed' : gameState.activeTargetTier === 'cinko1' ? 'active' : ''}`}>
                    1. Çinko: {formatMoney(gameState.tierPools.cinko1, currency)}
                    {gameState.winners.cinko1 ? ' ✓' : ''}
                  </span>
                  <span className={`tier-chip ${gameState.winners.cinko2 ? 'claimed' : gameState.activeTargetTier === 'cinko2' ? 'active' : ''}`}>
                    2. Çinko: {formatMoney(gameState.tierPools.cinko2, currency)}
                    {gameState.winners.cinko2 ? ' ✓' : ''}
                  </span>
                  <span className={`tier-chip ${gameState.winners.tombala ? 'claimed' : gameState.activeTargetTier === 'tombala' ? 'active' : ''}`}>
                    Tombala: {formatMoney(gameState.tierPools.tombala, currency)}
                    {gameState.winners.tombala ? ' ✓' : ''}
                  </span>
                </div>

                <div className="hub-btn-row">
                  {gameState.phase === 'finished' ? (
                    <button type="button" className="btn-gold hub-draw-btn" onClick={() => setShowSummary(true)}>
                      <Trophy size={18} /> Ödül Özeti &amp; Yeni El
                    </button>
                  ) : gameState.phase === 'celebrating' ? (
                    <button type="button" className="btn-gold hub-draw-btn" onClick={handleResume}>
                      <Play size={18} /> Devam Et [Space]
                    </button>
                  ) : (
                    <button type="button" className="btn-gold hub-draw-btn" onClick={handleDraw}>
                      <Sparkles size={18} /> Sayı Çek [Space]
                    </button>
                  )}

                  {gameState.phase !== 'finished' && (
                    <button
                      type="button"
                      className={`btn-glass ${gameState.autoDrawActive ? 'active' : ''}`}
                      onClick={handleToggleAuto}
                      title="Otomatik Çekim [A]"
                    >
                      {gameState.autoDrawActive ? (
                        <><Pause size={15} /> {autoRemainingSec ?? gameState.settings.autoDrawIntervalSec}s</>
                      ) : (
                        <><Play size={15} /> Oto</>
                      )}
                    </button>
                  )}

                  <button
                    type="button"
                    className="btn-glass"
                    onClick={() => {
                      if (window.confirm('Mevcut eli bitirip yeni el lobisine dönmek istiyor musunuz?')) {
                        emitHost('host:newRound', { mode: 'keep-cards' });
                      }
                    }}
                    title="Yeni Ele Geç"
                  >
                    <RefreshCw size={15} /> Yeni El
                  </button>
                </div>

                {/* Integrated Background Radio Mini-Player */}
                {!embeddedInHub && renderRadioMiniBar(false)}
              </div>

              {/* ALWAYS-VISIBLE LIVE 1-90 BOARD */}
              <div className="live-board-card glass-card">
                <div className="live-board-header">
                  <span>Çekilen Sayılar (1–90)</span>
                  <span className="live-board-count">
                    {gameState.drawnNumbers.length} / 90 çekildi · {gameState.remainingCount} kaldı
                  </span>
                </div>
                <div className="live-board90-grid">
                  {Array.from({ length: 90 }, (_, i) => i + 1).map((num) => {
                    const drawn = drawnSet.has(num);
                    const latest = num === gameState.currentNumber;
                    const surpriseHit =
                      Boolean(gameState.surpriseStatus?.triggered) &&
                      gameState.surpriseStatus.number === num;
                    return (
                      <div
                        key={num}
                        className={`live-board90-cell ${drawn ? 'drawn' : ''} ${latest ? 'latest' : ''} ${surpriseHit ? 'surprise-hit' : ''}`}
                      >
                        {surpriseHit ? '🎁' : num}
                      </div>
                    );
                  })}
                </div>
              </div>
            </main>

            {/* RIGHT CARDS COLUMN */}
            <aside className={`side-cards-col ${rightCards.length >= 6 ? 'ultra-dense' : rightCards.length >= 4 ? 'dense' : ''}`}>
              {rightCards.length > 0 ? (
                rightCards.map((card) => (
                  <TombalaCard
                    key={card.id}
                    card={card}
                    drawnSet={drawnSet}
                    currentNumber={gameState.currentNumber}
                  />
                ))
              ) : (
                <div className="glass-card" style={{ textAlign: 'center', padding: '1.4rem 1rem', color: 'var(--muted)' }}>
                  <div style={{ fontWeight: 800, color: 'var(--gold)', marginBottom: '0.4rem' }}>Masa Durumu</div>
                  <div style={{ fontSize: '0.9rem' }}>{gameState.players.length} oyuncu · {gameState.cards.length} kart</div>
                  <div style={{ marginTop: '0.5rem', fontSize: '0.82rem' }}>
                    Toplam Kasa: <strong style={{ color: 'var(--gold-bright)' }}>{formatMoney(gameState.pot, currency)}</strong>
                  </div>
                </div>
              )}
            </aside>
          </div>
        )}
      </div>

      {surpriseBanner && (
        <div className="surprise-marquee-bar" role="status" aria-live="polite">
          <div className="surprise-marquee-badge">
            <span>🎁 SÜRPRİZ SAYI</span>
            <span className="surprise-marquee-num">#{surpriseBanner.number}</span>
          </div>
          <div className="surprise-marquee-viewport">
            <div key={`${surpriseBanner.number}-${surpriseBanner.task}`} className="surprise-marquee-track">
              {[0, 1].map((copyIdx) => (
                <div key={copyIdx} className="surprise-marquee-copy" aria-hidden={copyIdx === 1}>
                  {[0, 1].map((repIdx) => (
                    <span key={repIdx} className="surprise-marquee-item">
                      {surpriseBanner.holders?.length > 0 ? (
                        <>
                          <strong className="surprise-marquee-holders">
                            {surpriseBanner.holders.map((h) => h.playerName).join(', ')}
                          </strong>
                          <span className="surprise-marquee-sep">—</span>
                        </>
                      ) : (
                        <>
                          <strong className="surprise-marquee-holders">TÜM MASA</strong>
                          <span className="surprise-marquee-sep">—</span>
                        </>
                      )}
                      <span>{surpriseBanner.task}</span>
                      <span className="surprise-marquee-star">★</span>
                    </span>
                  ))}
                </div>
              ))}
            </div>
          </div>
          <button
            type="button"
            className="surprise-marquee-close"
            aria-label="Sürpriz bandını kapat"
            onClick={() => {
              if (surpriseTimerRef.current) {
                clearTimeout(surpriseTimerRef.current);
                surpriseTimerRef.current = null;
              }
              setSurpriseBanner(null);
            }}
          >
            ✕
          </button>
        </div>
      )}

      {/* Overlays & Modals */}
      {activeCelebration && (
        <CelebrationOverlay
          celebration={activeCelebration}
          currency={currency}
          resumeDeadline={midnightOverlay ? null : gameState.celebrationResumeDeadline}
          onContinue={() => {
            if (midnightOverlay) {
              setMidnightOverlay(false);
              sceneRef.current?.stopCelebration();
            } else {
              handleResume();
            }
          }}
          onShowSummary={() => {
            sceneRef.current?.stopCelebration();
            emitHost('host:resume');
            setShowSummary(true);
          }}
        />
      )}

      {showBoard && (
        <Board90Modal
          drawnNumbers={gameState.drawnNumbers}
          currentNumber={gameState.currentNumber}
          onClose={() => setShowBoard(false)}
        />
      )}

      {showSettings && (
        <HostSettingsModal
          settings={gameState.settings}
          network={network}
          embeddedInHub={embeddedInHub}
          onUpdateSettings={handleUpdateSettings}
          onSelectIp={(ip) => emitHost('host:selectIp', { ip })}
          onTriggerMidnightTest={() => emitHost('host:triggerMidnightTest')}
          onClose={() => setShowSettings(false)}
        />
      )}

      {!embeddedInHub && showRadio && <RadioModal onClose={() => setShowRadio(false)} />}

      {!embeddedInHub && showAwards && (
        <AwardsCeremonyModal
          awards={gameState.partyAwards?.awards || []}
          onSpeak={handleSpeakDynamic}
          onStopSpeak={handleStopSpeak}
          onTriggerFireworks={handleAwardsFireworks}
          onClose={() => setShowAwards(false)}
        />
      )}

      {!embeddedInHub && showPhotos && (
        <PhotoAlbumModal onClose={() => setShowPhotos(false)} />
      )}

      {showKasa && (
        <KasaModal
          ledger={gameState.nightLedger}
          onDeleteRound={(roundId) =>
            emitHost('host:deleteLedgerRound', { roundId }, () => {
              showToast('El kasa kaydı silindi ve hesaplaşma güncellendi.');
            })
          }
          onResetLedger={() =>
            emitHost('host:resetLedger', {}, () => {
              showToast('Gece kasası sıfırlandı.');
            })
          }
          onClose={() => setShowKasa(false)}
        />
      )}

      {showSummary && (
        <PayoutSummaryModal
          summary={gameState.payoutSummary}
          players={gameState.players}
          nextRoundStats={gameState.nextRoundStats}
          roundNumber={gameState.roundNumber}
          botCount={gameState.botCount || 0}
          nightLedger={gameState.nightLedger}
          oracle={gameState.oracle}
          onOpenAwards={() => {
            setShowSummary(false);
            setShowAwards(true);
          }}
          onDeleteLedgerRound={(roundId) =>
            emitHost('host:deleteLedgerRound', { roundId }, () => {
              showToast('El kasa kaydı silindi ve hesaplaşma güncellendi.');
            })
          }
          onResetLedger={() =>
            emitHost('host:resetLedger', {}, () => {
              showToast('Gece kasası sıfırlandı.');
            })
          }
          onAddBots={(count) => emitHost('host:addBots', { count })}
          onClearBots={() => emitHost('host:clearBots')}
          onStartNextRoundDirect={() => {
            setShowSummary(false);
            sceneRef.current?.stopCelebration();
            emitHost('host:startNextRoundDirect');
          }}
          onNewRound={(mode) => {
            setShowSummary(false);
            sceneRef.current?.stopCelebration();
            emitHost('host:newRound', { mode });
          }}
          onClose={() => setShowSummary(false)}
        />
      )}

      {editingCard && (
        <CardEditorModal
          card={editingCard}
          onSave={(payload, onErr) => {
            emitHost('host:editCard', payload, (res) => {
              setEditingCard(null);
              if (res?.duplicateWarning) showToast(res.duplicateWarning);
            });
            if (onErr) onErr('');
          }}
          onClose={() => setEditingCard(null)}
        />
      )}
        </>
      )}
    </div>
  );
}
