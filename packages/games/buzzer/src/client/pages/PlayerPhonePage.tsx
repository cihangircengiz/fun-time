import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Flame,
  Flashlight,
  Heart,
  Skull,
  Smartphone,
  Trophy,
  Vibrate,
  Volume2,
  VolumeX,
  Zap,
} from 'lucide-react';
import type { RoomPublicState } from '../../shared/types';
import { AVATAR_OPTIONS, REACTION_EMOJIS } from '../lib/avatars';
import { BuzzerPhoneView } from '../components/BuzzerPhoneView';
import { getSocket } from '../lib/socket';
import { soundEngine } from '../lib/soundEngine';
import {
  acquireWakeLock,
  isIosDevice,
  releaseWakeLock,
  stopVibration,
  supportsVibration,
  torchController,
  vibrateChaos,
  vibrateExplosion,
  vibrateTick,
  vibrateTurnStart,
} from '../lib/phoneEffects';

const STORAGE_KEY = 'hot_potato_player_session';

interface SavedSession {
  roomCode: string;
  playerId: string;
}

export interface PlayerPhonePageProps {
  hubRoomCode?: string;
  hubPlayerId?: string;
  embeddedInHub?: boolean;
  onReturnToHub?: () => void;
}

export function PlayerPhonePage({ hubRoomCode, hubPlayerId, embeddedInHub = false }: PlayerPhonePageProps = {}) {
  const initialRoomFromUrl = useMemo(() => {
    const params = new URLSearchParams(window.location.search);
    return (params.get('room') ?? '').toUpperCase().slice(0, 4);
  }, []);
  const isIos = useMemo(() => isIosDevice(), []);
  const canVibrate = useMemo(() => supportsVibration(), []);

  const [roomCodeInput, setRoomCodeInput] = useState(initialRoomFromUrl);
  const [nameInput, setNameInput] = useState('');
  const [selectedAvatar, setSelectedAvatar] = useState('🥔');
  const [session, setSession] = useState<SavedSession | null>(null);
  const [roomState, setRoomState] = useState<RoomPublicState | null>(null);
  const [errorMsg, setErrorMsg] = useState('');
  const [joining, setJoining] = useState(false);

  const [soundEnabled, setSoundEnabled] = useState(true);
  const [torchEnabled, setTorchEnabled] = useState(false);
  const [torchNote, setTorchNote] = useState('');
  const [isFlashLit, setIsFlashLit] = useState(false);
  const [isExplosionFlash, setIsExplosionFlash] = useState(false);
  const [passPendingSeq, setPassPendingSeq] = useState<number | null>(null);
  const [testActive, setTestActive] = useState(false);

  const roomStateRef = useRef<RoomPublicState | null>(null);
  const sessionRef = useRef<SavedSession | null>(null);
  const soundEnabledRef = useRef(soundEnabled);
  const torchEnabledRef = useRef(torchEnabled);
  const tickTockRef = useRef(false);
  const prevTurnKeyRef = useRef('');
  const prevRoundChaosRef = useRef('');

  useEffect(() => {
    roomStateRef.current = roomState;
  }, [roomState]);
  useEffect(() => {
    sessionRef.current = session;
  }, [session]);
  useEffect(() => {
    soundEnabledRef.current = soundEnabled;
  }, [soundEnabled]);
  useEffect(() => {
    torchEnabledRef.current = torchEnabled;
  }, [torchEnabled]);

  const showError = (msg?: string) => {
    if (!msg) return;
    setErrorMsg(msg);
    window.setTimeout(() => setErrorMsg(''), 3500);
  };

  // Wake Lock & Torch temizliği
  useEffect(() => {
    return () => {
      torchController.disable();
      stopVibration();
      releaseWakeLock();
    };
  }, []);

  // Socket bağlantısı ve otomatik yeniden bağlanma
  useEffect(() => {
    const socket = getSocket();

    const tryReconnectSaved = () => {
      if (hubRoomCode && hubPlayerId) {
        socket.emit('reconnect_player', { roomCode: hubRoomCode, playerId: hubPlayerId }, (res) => {
          if (res.ok && res.data) {
            setSession({ roomCode: res.data.roomCode, playerId: res.data.playerId });
            setRoomState(res.data.state);
          }
        });
        return;
      }
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return;
      try {
        const saved = JSON.parse(raw) as SavedSession;
        if (
          !saved.roomCode ||
          !saved.playerId ||
          (initialRoomFromUrl && saved.roomCode !== initialRoomFromUrl)
        ) {
          return;
        }
        socket.emit('reconnect_player', saved, (res) => {
          if (res.ok && res.data) {
            setSession({ roomCode: res.data.roomCode, playerId: res.data.playerId });
            setRoomState(res.data.state);
          } else {
            localStorage.removeItem(STORAGE_KEY);
          }
        });
      } catch {
        localStorage.removeItem(STORAGE_KEY);
      }
    };

    if (socket.connected) {
      tryReconnectSaved();
    }
    socket.on('connect', tryReconnectSaved);

    socket.on('room_state', (next) => {
      setRoomState(next);
      setPassPendingSeq((pending) => (pending !== null && next.turnSeq !== pending ? null : pending));
    });

    socket.on('heat_update', (payload) => {
      setRoomState((prev) => {
        if (!prev || prev.roundId !== payload.roundId) return prev;
        return { ...prev, heat: payload.heat };
      });
    });

    socket.on('bomb_exploded', (summary) => {
      const me = sessionRef.current?.playerId;
      const isVictim = summary.victimId === me;
      vibrateExplosion(isVictim);
      if (soundEnabledRef.current) {
        soundEngine.playExplosion();
      }
      if (isVictim) {
        setIsExplosionFlash(true);
        if (torchEnabledRef.current) {
          torchController.pulse(320);
        }
        window.setTimeout(() => setIsExplosionFlash(false), 950);
      }
    });

    socket.on('player_kicked', (payload) => {
      localStorage.removeItem(STORAGE_KEY);
      setSession(null);
      setRoomState(null);
      stopVibration();
      torchController.setOn(false);
      showError(payload.reason);
    });

    return () => {
      socket.off('connect', tryReconnectSaved);
      socket.off('room_state');
      socket.off('heat_update');
      socket.off('bomb_exploded');
      socket.off('player_kicked');
    };
  }, [initialRoomFromUrl, hubRoomCode, hubPlayerId]);

  const me = roomState?.players.find((p) => p.id === session?.playerId) ?? null;
  const isMyTurn = Boolean(
    roomState &&
      session &&
      roomState.gameMode === 'hot-potato' &&
      roomState.phase === 'playing' &&
      roomState.currentHolderId === session.playerId,
  );
  const currentHolder = roomState?.players.find((p) => p.id === roomState.currentHolderId) ?? null;

  // Sıra bana geçtiği an: ilk güçlü titreşim + kaos bildirimi
  useEffect(() => {
    if (!roomState || !session) return;
    const roundKey = `${roomState.roundId}:${roomState.chaosEvent.type}`;
    if (
      roomState.phase === 'playing' &&
      roomState.chaosEvent.type !== 'none' &&
      roundKey !== prevRoundChaosRef.current
    ) {
      prevRoundChaosRef.current = roundKey;
      vibrateChaos();
    }

    const turnKey = `${roomState.roundId}:${roomState.turnSeq}`;
    if (isMyTurn && turnKey !== prevTurnKeyRef.current) {
      prevTurnKeyRef.current = turnKey;
      vibrateTurnStart();
    }
    if (!isMyTurn) {
      setIsFlashLit(false);
      torchController.setOn(false);
    }
  }, [isMyTurn, roomState, session]);

  // 🔥 SIRA BENDEYKEN: IŞIK (EKRAN STROBE + LED FLAŞ) + TİK-TAK SES + TİTREŞİM!
  useEffect(() => {
    if (!isMyTurn) {
      setIsFlashLit(false);
      torchController.setOn(false);
      return;
    }

    let cancelled = false;
    let tickTimer: number | null = null;
    let flashOffTimer: number | null = null;

    const pulseBeat = () => {
      if (cancelled) return;
      const cur = roomStateRef.current;
      if (!cur || cur.phase !== 'playing' || cur.currentHolderId !== sessionRef.current?.playerId) {
        setIsFlashLit(false);
        return;
      }

      const h = Math.max(0, Math.min(1, cur.heat));
      const beatInterval = Math.max(190, Math.round(860 - h * 650));
      const flashDuration = Math.max(85, Math.min(200, Math.round(beatInterval * 0.42)));

      // 1. Işık (Ekran feneri + destekliyorsa kamera LED flaşı)
      setIsFlashLit(true);
      if (torchEnabledRef.current) {
        torchController.pulse(flashDuration);
      }
      flashOffTimer = window.setTimeout(() => {
        if (!cancelled) setIsFlashLit(false);
      }, flashDuration);

      // 2. Tik-Tak sesi (telefon hoparlörü)
      if (soundEnabledRef.current) {
        soundEngine.playTick(h, tickTockRef.current, 'phone');
        tickTockRef.current = !tickTockRef.current;
      }

      // 3. Titreşim (hızlanan ve güçlenen)
      vibrateTick(h);

      tickTimer = window.setTimeout(pulseBeat, beatInterval);
    };

    pulseBeat();

    return () => {
      cancelled = true;
      if (tickTimer !== null) window.clearTimeout(tickTimer);
      if (flashOffTimer !== null) window.clearTimeout(flashOffTimer);
      setIsFlashLit(false);
      torchController.setOn(false);
    };
  }, [isMyTurn, roomState?.roundId]);

  const handleJoin = async (e: React.FormEvent) => {
    e.preventDefault();
    const code = roomCodeInput.trim().toUpperCase();
    const name = nameInput.trim();
    if (code.length !== 4) {
      showError('4 haneli oda kodunu gir.');
      return;
    }
    if (!name) {
      showError('Lütfen adını yaz.');
      return;
    }

    setJoining(true);
    // Kullanıcı dokunuşuyla ses kanalını ve wake lock'u hemen aç
    await soundEngine.unlock();
    acquireWakeLock();

    getSocket().emit(
      'join_room',
      { roomCode: code, name, avatar: selectedAvatar },
      (res) => {
        setJoining(false);
        if (!res.ok || !res.data) {
          showError(res.error ?? 'Odaya katılınamadı.');
          return;
        }
        const saved: SavedSession = {
          roomCode: res.data.roomCode,
          playerId: res.data.playerId,
        };
        localStorage.setItem(STORAGE_KEY, JSON.stringify(saved));
        setSession(saved);
        setRoomState(res.data.state);
        vibrateTurnStart();
        if (soundEnabledRef.current) soundEngine.playPass();
      },
    );
  };

  const handlePass = useCallback(() => {
    if (!roomState || !session || !isMyTurn) return;
    if (passPendingSeq === roomState.turnSeq) return;

    soundEngine.unlock();
    const currentSeq = roomState.turnSeq;
    setPassPendingSeq(currentSeq);
    setIsFlashLit(false);
    torchController.setOn(false);
    stopVibration();

    getSocket().emit(
      'pass_potato',
      {
        roomCode: roomState.roomCode,
        playerId: session.playerId,
        roundId: roomState.roundId,
        turnSeq: currentSeq,
      },
      (res) => {
        if (res?.ok) {
          if (soundEnabledRef.current) soundEngine.playPass();
        } else {
          setPassPendingSeq(null);
          if (res?.error && !res.error.includes('geçti')) {
            showError(res.error);
          }
        }
      },
    );
  }, [isMyTurn, passPendingSeq, roomState, session]);

  const handleToggleTorch = async () => {
    if (torchEnabled) {
      torchController.disable();
      setTorchEnabled(false);
      setTorchNote('');
      return;
    }
    const res = await torchController.enable();
    if (res.ok) {
      setTorchEnabled(true);
      setTorchNote('Arka kamera LED flaşı aktif!');
      torchController.pulse(120);
    } else {
      setTorchEnabled(false);
      setTorchNote(res.message ?? 'Ekran ışığı kullanılacak.');
    }
  };

  const handleTestEffects = async () => {
    setTestActive(true);
    await soundEngine.unlock();
    acquireWakeLock();
    setIsFlashLit(true);
    vibrateTurnStart();
    if (soundEnabledRef.current) soundEngine.playTick(0.65, false, 'phone');
    if (torchEnabledRef.current) torchController.pulse(180);

    window.setTimeout(() => {
      setIsFlashLit(false);
      window.setTimeout(() => {
        setIsFlashLit(true);
        if (soundEnabledRef.current) soundEngine.playTick(0.95, true, 'phone');
        vibrateTick(0.9);
        if (torchEnabledRef.current) torchController.pulse(180);
        window.setTimeout(() => {
          setIsFlashLit(false);
          setTestActive(false);
        }, 180);
      }, 180);
    }, 180);
  };

  const handleLeaveRoom = () => {
    localStorage.removeItem(STORAGE_KEY);
    torchController.disable();
    stopVibration();
    releaseWakeLock();
    setSession(null);
    setRoomState(null);
  };

  const sendReaction = (emoji: string) => {
    if (!roomState || !session) return;
    getSocket().emit('send_reaction', {
      roomCode: roomState.roomCode,
      playerId: session.playerId,
      emoji,
    });
  };

  const heat = roomState?.heat ?? 0;

  // KATILMA EKRANI
  if (!session || !roomState) {
    if (embeddedInHub) {
      return (
        <div className="phone-shell phone-join">
          <div className="phone-card" style={{ textAlign: 'center', padding: '2rem' }}>
            <div className="phone-logo">🔔🎬</div>
            <h2>Buzzer Arena’ya bağlanılıyor...</h2>
          </div>
        </div>
      );
    }
    return (
      <div className="phone-shell phone-join">
        <div className="phone-card">
          <div className="phone-brand">
            <span className="phone-logo">🥔💣</span>
            <h1>SICAK PATATES</h1>
            <p>TV’deki odaya katıl ve patatesi elinden kaçırma!</p>
          </div>

          {errorMsg && <div className="phone-error">{errorMsg}</div>}

          <form onSubmit={handleJoin} className="join-form">
            <label className="field-label">
              <span>Oda Kodu (4 Hane)</span>
              <input
                type="text"
                inputMode="text"
                autoCapitalize="characters"
                maxLength={4}
                placeholder="ABCD"
                value={roomCodeInput}
                onChange={(e) => setRoomCodeInput(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))}
                className="code-input"
                required
              />
            </label>

            <label className="field-label">
              <span>Takma Adın</span>
              <input
                type="text"
                maxLength={18}
                placeholder="Örn: Ege, Zeynep, PatatesKral"
                value={nameInput}
                onChange={(e) => setNameInput(e.target.value)}
                required
              />
            </label>

            <div className="field-label">
              <span>Avatarını Seç</span>
              <div className="avatar-picker">
                {AVATAR_OPTIONS.map((opt) => (
                  <button
                    key={opt.emoji}
                    type="button"
                    className={`avatar-opt ${selectedAvatar === opt.emoji ? 'is-selected' : ''}`}
                    onClick={() => setSelectedAvatar(opt.emoji)}
                    aria-label={opt.label}
                  >
                    {opt.emoji}
                  </button>
                ))}
              </div>
            </div>

            <button type="submit" className="phone-primary-btn" disabled={joining}>
              {joining ? 'Bağlanılıyor...' : 'ODAYA KATIL'}
            </button>
          </form>
        </div>
      </div>
    );
  }

  return (
    <div
      className={[
        'phone-shell',
        isMyTurn ? 'phone-hot-turn' : '',
        isFlashLit ? 'phone-strobe-on' : '',
        isExplosionFlash ? 'phone-boom-flash' : '',
        me?.eliminated ? 'phone-eliminated' : '',
      ]
        .filter(Boolean)
        .join(' ')}
      style={{ '--phone-heat': heat } as React.CSSProperties}
    >
      {/* Ekran Feneri / Strobe Işık Katmanı */}
      <div className="strobe-overlay" aria-hidden="true" />

      <header className="phone-topbar">
        <div className="phone-me-pill">
          <span>{me?.avatar ?? '🥔'}</span>
          <strong>{me?.name ?? 'Oyuncu'}</strong>
        </div>

        <div className="phone-top-controls">
          <button
            type="button"
            className="phone-mini-btn"
            onClick={() => {
              soundEngine.unlock();
              setSoundEnabled((s) => !s);
            }}
            aria-label={soundEnabled ? 'Telefon sesini kapat' : 'Telefon sesini aç'}
          >
            {soundEnabled ? <Volume2 size={18} /> : <VolumeX size={18} />}
          </button>

          <button
            type="button"
            className={`phone-mini-btn ${torchEnabled ? 'is-on' : ''}`}
            onClick={handleToggleTorch}
            aria-label="Kamera LED flaş aç veya kapat"
          >
            <Flashlight size={18} />
          </button>
        </div>
      </header>

      {errorMsg && <div className="phone-error floating">{errorMsg}</div>}

      {/* LOBİ BEKLEME */}
      {roomState.phase === 'lobby' && (
        <main className="phone-center">
          <div className="phone-status-card">
            <span className="status-emoji-big">{me?.avatar}</span>
            <span className="lobby-mode-pill">
              {roomState.gameMode === 'buzzer' ? '🔔 Buzzer (Müzik & Film)' : '🥔 Sıcak Patates / Bomba'}
            </span>
            {roomState.gameMode === 'buzzer' &&
              roomState.buzzerSettings.moderatorPlayerId === session.playerId && (
                <div className="phone-mod-lobby-banner">
                  🎙️ <strong>Moderatör Seçildin!</strong> Oyun başlayınca kumanda ekranın açılacak.
                </div>
              )}
            <h2>Odaya Bağlandın!</h2>
            <p>
              Oda <strong>{roomState.roomCode}</strong> · {roomState.players.length} oyuncu hazır.
              Moderatör oyunu başlatınca burası yanıp sönecek!
            </p>

            {isIos && !canVibrate ? (
              <label className={`test-fx-btn ${testActive ? 'is-active' : ''}`} role="button">
                <input
                  type="checkbox"
                  tabIndex={-1}
                  className="ios-haptic-switch"
                  ref={(el) => {
                    if (el) el.setAttribute('switch', '');
                  }}
                  onChange={() => {
                    handleTestEffects();
                  }}
                />
                <Vibrate size={18} />
                <span>Ses, Işık &amp; Sarsıntı Testi</span>
              </label>
            ) : (
              <button
                type="button"
                className={`test-fx-btn ${testActive ? 'is-active' : ''}`}
                onClick={handleTestEffects}
              >
                <Vibrate size={18} />
                <span>{canVibrate ? 'Ses, Titreşim & Işık Testi' : 'Ses, Işık & Sarsıntı Testi'}</span>
              </button>
            )}

            <p className="fx-hint">
              <Smartphone size={14} style={{ flexShrink: 0 }} />{' '}
              {roomState.gameMode === 'buzzer'
                ? 'Soru çaldığında ilk sen bas, cevabı ver ve puanları topla!'
                : !canVibrate
                  ? "iPhone tarayıcıları otomatik titreşimi kısıtlıyor — yerine güçlü tik-tak sesi (sessiz modda da çalar), ekran sarsıntısı, flaş ışığı ve Pasa Bas'ta Taptic dokunuş aktif!"
                  : 'Sıra sana gelince ekran ışığı yanıp söner, tik-tak çalar ve telefon titrer!'}
            </p>
            {torchNote && <small className="torch-note">{torchNote}</small>}

            {!embeddedInHub && (
              <button type="button" className="phone-link-btn" onClick={handleLeaveRoom}>
                Odadan Çık
              </button>
            )}
          </div>
        </main>
      )}

      {/* BUZZER OYUNU TELEFON EKRANI */}
      {roomState.phase !== 'lobby' && roomState.gameMode === 'buzzer' && (
        <BuzzerPhoneView
          roomState={roomState}
          me={me}
          playerId={session.playerId}
          soundEnabled={soundEnabled}
          isIos={isIos}
          canVibrate={canVibrate}
          onSendReaction={sendReaction}
          onLeaveRoom={handleLeaveRoom}
        />
      )}

      {/* AKTİF SIRA (DEV PASA BAS + IŞIK + TİK-TAK + TİTREŞİM) */}
      {roomState.gameMode === 'hot-potato' && roomState.phase === 'playing' && isMyTurn && (
        <main className="phone-turn-layout">
          <div className="turn-alert-strip">
            <Flame size={22} />
            <span>SIRA SENDE! CEVABI SÖYLE VE DEVRET!</span>
          </div>

          {roomState.chaosEvent.type !== 'none' && (
            <div className="phone-chaos-pill">
              <Zap size={16} />
              <strong>{roomState.chaosEvent.title}</strong>
              <span>{roomState.chaosEvent.description}</span>
            </div>
          )}

          <div className="phone-category-reminder">
            <small>KATEGORİ</small>
            <h2>{roomState.category?.text}</h2>
          </div>

          {isIos && !canVibrate ? (
            <label
              className={`mega-pass-btn ${passPendingSeq === roomState.turnSeq ? 'is-disabled' : ''}`}
              role="button"
              aria-disabled={passPendingSeq === roomState.turnSeq}
              onPointerDown={() => {
                soundEngine.unlock();
              }}
            >
              <input
                type="checkbox"
                tabIndex={-1}
                className="ios-haptic-switch"
                disabled={passPendingSeq === roomState.turnSeq}
                ref={(el) => {
                  if (el) el.setAttribute('switch', '');
                }}
                onChange={handlePass}
              />
              <span className="pass-emoji">🔥🥔</span>
              <strong>{passPendingSeq === roomState.turnSeq ? 'DEVREDİLİYOR...' : 'PASA BAS'}</strong>
              <span className="pass-sub">
                {roomState.chaosEvent.type === 'double_answer'
                  ? '2 cevap söyledikten sonra DEVRET!'
                  : 'Cevabı sesli söyle & hemen DEVRET!'}
              </span>
            </label>
          ) : (
            <button
              type="button"
              className="mega-pass-btn"
              disabled={passPendingSeq === roomState.turnSeq}
              onPointerDown={() => {
                // Hızlı dokunmatik tepki için
                soundEngine.unlock();
              }}
              onClick={handlePass}
            >
              <span className="pass-emoji">🔥🥔</span>
              <strong>{passPendingSeq === roomState.turnSeq ? 'DEVREDİLİYOR...' : 'PASA BAS'}</strong>
              <span className="pass-sub">
                {roomState.chaosEvent.type === 'double_answer'
                  ? '2 cevap söyledikten sonra DEVRET!'
                  : 'Cevabı sesli söyle & hemen DEVRET!'}
              </span>
            </button>
          )}
        </main>
      )}

      {/* BEKLEME / İZLEYİCİ EKRANI */}
      {roomState.gameMode === 'hot-potato' && roomState.phase === 'playing' && !isMyTurn && (
        <main className="phone-center">
          <div className="phone-wait-card">
            {me?.eliminated ? (
              <div className="spectator-banner">
                <Skull size={18} /> ELENDİN — İZLEYİCİ MODU
              </div>
            ) : (
              <div className="phone-lives-row">
                {Array.from({ length: me?.maxLives ?? 3 }).map((_, i) => (
                  <Heart
                    key={i}
                    size={22}
                    className={i < (me?.lives ?? 0) ? 'heart-full' : 'heart-empty'}
                    fill={i < (me?.lives ?? 0) ? 'currentColor' : 'none'}
                  />
                ))}
              </div>
            )}

            <div className="waiting-holder-box">
              <small>ŞU AN PATATES ONDA</small>
              <span className="waiting-avatar">{currentHolder?.avatar ?? '🥔'}</span>
              <strong>{currentHolder?.name ?? '...'}</strong>
            </div>

            <div className="phone-category-reminder compact">
              <small>KATEGORİ</small>
              <h3>{roomState.category?.text}</h3>
            </div>

            {roomState.chaosEvent.type !== 'none' && (
              <div className="phone-chaos-pill compact">
                <Zap size={14} /> <strong>{roomState.chaosEvent.title}</strong>
              </div>
            )}

            <p className="wait-hint">
              Hazır ol! Sıra sana gelince ekran ışığın yanıp sönecek, tik-tak çalacak ve telefonun titreyecek.
            </p>

            <div className="reaction-bar">
              {REACTION_EMOJIS.map((emoji) => (
                <button
                  key={emoji}
                  type="button"
                  className="reaction-btn"
                  onClick={() => sendReaction(emoji)}
                >
                  {emoji}
                </button>
              ))}
            </div>
          </div>
        </main>
      )}

      {/* PATLAMA EKRANI */}
      {roomState.gameMode === 'hot-potato' && roomState.phase === 'exploded' && roomState.lastExplosion && (
        <main className="phone-center">
          <div
            className={`phone-status-card ${roomState.lastExplosion.victimId === session.playerId ? 'is-victim' : ''}`}
          >
            <span className="status-emoji-big">
              {roomState.lastExplosion.victimId === session.playerId ? '💥' : '😮‍💨'}
            </span>
            <h2>
              {roomState.lastExplosion.victimId === session.playerId
                ? 'SENDE PATLADI!'
                : `${roomState.lastExplosion.victimName} Patladı!`}
            </h2>
            <p>{roomState.lastExplosion.quip}</p>

            <div className="phone-lives-row">
              {me?.eliminated ? (
                <span className="badge-eliminated">ELENDİN — İzleyici Oldun</span>
              ) : (
                Array.from({ length: me?.maxLives ?? 3 }).map((_, i) => (
                  <Heart
                    key={i}
                    size={24}
                    className={i < (me?.lives ?? 0) ? 'heart-full' : 'heart-empty'}
                    fill={i < (me?.lives ?? 0) ? 'currentColor' : 'none'}
                  />
                ))
              )}
            </div>

            <div className="reaction-bar">
              {REACTION_EMOJIS.map((emoji) => (
                <button
                  key={emoji}
                  type="button"
                  className="reaction-btn"
                  onClick={() => sendReaction(emoji)}
                >
                  {emoji}
                </button>
              ))}
            </div>

            <small className="wait-hint">Yeni tur TV ekranından başlatılıyor...</small>
          </div>
        </main>
      )}

      {/* OYUN SONU */}
      {roomState.gameMode === 'hot-potato' && roomState.phase === 'finished' && roomState.gameSummary && (
        <main className="phone-center">
          <div className="phone-status-card">
            <Trophy size={44} className="trophy-gold" />
            <h2>
              {roomState.gameSummary.winner?.id === session.playerId
                ? 'ŞAMPİYON SENSİN! 🎉'
                : `Kazanan: ${roomState.gameSummary.winner?.name ?? '-'}`}
            </h2>
            {me && (
              <div className="my-stats-grid">
                <div>
                  <strong>{me.stats.passCount}</strong>
                  <span>Pas</span>
                </div>
                <div>
                  <strong>
                    {me.stats.fastestPassMs !== null
                      ? `${(me.stats.fastestPassMs / 1000).toFixed(2)}s`
                      : '-'}
                  </strong>
                  <span>En Hızlı</span>
                </div>
                <div>
                  <strong>{me.stats.explosionsTaken}</strong>
                  <span>Patlama</span>
                </div>
              </div>
            )}
            <p className="wait-hint">Yeni oyun için TV ekranına bak!</p>
            {!embeddedInHub && (
              <button type="button" className="phone-link-btn" onClick={handleLeaveRoom}>
                Odadan Çık
              </button>
            )}
          </div>
        </main>
      )}
    </div>
  );
}
