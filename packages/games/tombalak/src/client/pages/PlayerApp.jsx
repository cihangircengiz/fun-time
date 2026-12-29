import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { io } from 'socket.io-client';
import {
  Camera,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Edit3,
  LogOut,
  Pencil,
  Plus,
  Trash2,
  Trophy,
  Volume2,
  VolumeX,
  Wallet,
  X,
} from 'lucide-react';
import {
  formatMoney,
  formatSignedMoney,
  getDecadeColor,
  normalizePlayerKey,
  REACTION_TYPES,
} from '../../shared/constants.js';
import { emptyCardGrid, validateCardGrid } from '../../shared/rhymes.js';
import { CardGridEditor } from '../components/CardEditorModal.jsx';
import TombalaCard from '../components/TombalaCard.jsx';
import { mobileFx } from '../utils/mobileFx.js';

const CONFETTI_COLORS = ['#ffe59e', '#f59e0b', '#fb7185', '#34d399', '#a78bfa', '#ffffff'];
const CONFETTI_PIECES = Array.from({ length: 36 }, (_, i) => ({
  id: i,
  left: ((i * 29 + 7) % 98) + 1,
  delay: ((i * 17) % 14) * 0.06,
  duration: 2.3 + ((i * 13) % 10) * 0.14,
  drift: (((i * 23) % 60) - 30) * 1.8,
  rot: 360 + ((i * 47) % 540),
  color: CONFETTI_COLORS[i % CONFETTI_COLORS.length],
  width: 6 + (i % 4) * 2,
  height: 10 + (i % 3) * 3,
}));

const LS_PLAYER_ID = 'tombalak_player_id';
const LS_PLAYER_NAME = 'tombalak_player_name';

function resizeImageToJpegBlob(file, maxDim = 1400, quality = 0.86) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Fotoğraf okunamadı.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Görsel işlenemedi.'));
      img.onload = () => {
        let w = img.width;
        let h = img.height;
        if (w > maxDim || h > maxDim) {
          const ratio = Math.min(maxDim / w, maxDim / h);
          w = Math.round(w * ratio);
          h = Math.round(h * ratio);
        }
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, w, h);
        canvas.toBlob(
          (blob) => {
            if (!blob) reject(new Error('Görsel sıkıştırılamadı.'));
            else resolve(blob);
          },
          'image/jpeg',
          quality
        );
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  });
}

export default function PlayerApp({
  hubRoomCode,
  hubPlayerId,
  hubPlayerName,
  hubHostPin,
  isRemoteHost = false,
  embeddedInHub = false,
} = {}) {
  const [playerId, setPlayerId] = useState(() => localStorage.getItem(LS_PLAYER_ID) || '');
  const [playerName, setPlayerName] = useState(() => localStorage.getItem(LS_PLAYER_NAME) || '');
  const [joined, setJoined] = useState(false);
  const [nameInput, setNameInput] = useState(() => localStorage.getItem(LS_PLAYER_NAME) || '');
  const [connected, setConnected] = useState(false);
  const [gameState, setGameState] = useState(null);

  const [scanning, setScanning] = useState(false);
  const [draft, setDraft] = useState(null); // { cardId?, rows, color, label, previewDataUrl?, engineLabel?, warnings? }
  const [zoomPhoto, setZoomPhoto] = useState(false);
  const [banner, setBanner] = useState(null); // { type, text }
  const [submitting, setSubmitting] = useState(false);
  const [rxCooldown, setRxCooldown] = useState(false);
  const [totemCooldown, setTotemCooldown] = useState(false);
  const [roastCooldownSec, setRoastCooldownSec] = useState(0);
  const [roastSending, setRoastSending] = useState(false);
  const [roastToast, setRoastToast] = useState(null);
  const [showRoastPicker, setShowRoastPicker] = useState(false);
  const [photoDraft, setPhotoDraft] = useState(null); // { blob, previewUrl, caption }
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [kasaExpanded, setKasaExpanded] = useState(false);
  const [mobileSoundOn, setMobileSoundOn] = useState(() => mobileFx.isSoundEnabled());
  const [matchedFx, setMatchedFx] = useState(null); // { id, num, cardIds }
  const [winConfetti, setWinConfetti] = useState(null); // { id, title }
  const [rxPop, setRxPop] = useState(null); // { id, emoji, label }

  const socketRef = useRef(null);
  const fileInputRef = useRef(null);
  const photoInputRef = useRef(null);
  const lastWinKeyRef = useRef('');
  const lastMatchedKeyRef = useRef('');
  const lastHotKeyRef = useRef('');
  const lastSurpriseKeyRef = useRef('');
  const roastTimerRef = useRef(null);
  const roastToastTimerRef = useRef(null);

  const showRoastToast = useCallback((type, text, autoClearMs = 4500) => {
    if (roastToastTimerRef.current) clearTimeout(roastToastTimerRef.current);
    const id = Date.now();
    setRoastToast({ id, type, text });
    if (autoClearMs) {
      roastToastTimerRef.current = setTimeout(() => {
        roastToastTimerRef.current = null;
        setRoastToast((prev) => (prev?.id === id ? null : prev));
      }, autoClearMs);
    }
  }, []);

  useEffect(() => {
    return () => {
      if (roastTimerRef.current) clearTimeout(roastTimerRef.current);
      if (roastToastTimerRef.current) clearTimeout(roastToastTimerRef.current);
    };
  }, []);

  const showBanner = useCallback((type, text, autoClearMs = 4500) => {
    setBanner({ type, text });
    if (autoClearMs) {
      setTimeout(() => {
        setBanner((prev) => (prev?.text === text ? null : prev));
      }, autoClearMs);
    }
  }, []);

  // Connect socket & auto-rejoin if session saved (or direct Hub identity!)
  useEffect(() => {
    const socket = io('/game/tombalak', {
      auth: { roomCode: hubRoomCode, role: 'player', playerId: hubPlayerId, pin: hubHostPin },
      reconnection: true,
    });
    socketRef.current = socket;

    const doRejoin = () => {
      if (hubPlayerId && hubPlayerName) {
        socket.emit('player:join', { playerId: hubPlayerId, name: hubPlayerName }, (res) => {
          if (res?.ok && res.player) {
            setPlayerId(res.player.id);
            setPlayerName(res.player.name);
            setJoined(true);
          }
        });
        return;
      }
      const savedId = localStorage.getItem(LS_PLAYER_ID);
      const savedName = localStorage.getItem(LS_PLAYER_NAME);
      if (savedId && savedName) {
        socket.emit('player:join', { playerId: savedId, name: savedName }, (res) => {
          if (res?.ok && res.player) {
            setPlayerId(res.player.id);
            setPlayerName(res.player.name);
            setJoined(true);
          }
        });
      }
    };

    socket.on('connect', () => {
      setConnected(true);
      doRejoin();
    });

    socket.on('disconnect', () => {
      setConnected(false);
    });

    socket.on('game:state', (next) => {
      setGameState(next);
    });

    return () => {
      socket.disconnect();
      socketRef.current = null;
    };
  }, [hubRoomCode, hubPlayerId, hubPlayerName, hubHostPin]);

  useEffect(() => {
    if (gameState?.phase === 'finished') setKasaExpanded(true);
    else if (gameState?.phase === 'playing') setKasaExpanded(false);
  }, [gameState?.phase]);

  // Unlock Web Audio on first user touch so server-driven chimes play cleanly on mobile
  useEffect(() => {
    const onFirstTouch = () => mobileFx.unlock();
    window.addEventListener('pointerdown', onFirstTouch, { passive: true });
    return () => window.removeEventListener('pointerdown', onFirstTouch);
  }, []);

  // Haptic + confetti + audio celebration when player wins a tier
  useEffect(() => {
    const cel = gameState?.pendingCelebration;
    if (!cel || !playerId) return;
    const myHit = (cel.entries || []).find((e) => e.playerId === playerId);
    if (!myHit) return;
    const key = `${gameState.roundNumber}_${cel.type}_${cel.number}`;
    if (lastWinKeyRef.current !== key) {
      lastWinKeyRef.current = key;
      mobileFx.triggerHaptic('win');
      mobileFx.playSound('win');
      const id = Date.now();
      setWinConfetti({ id, title: cel.title || 'TEBRİKLER!' });
      setTimeout(() => {
        setWinConfetti((prev) => (prev?.id === id ? null : prev));
      }, 3800);
    }
  }, [gameState?.pendingCelebration, gameState?.roundNumber, playerId]);

  function handleJoin(e) {
    e.preventDefault();
    mobileFx.unlock();
    mobileFx.triggerHaptic('tap');
    const clean = nameInput.trim();
    if (!clean) {
      showBanner('error', 'Lütfen adınızı yazın.');
      return;
    }
    socketRef.current?.emit('player:join', { playerId: playerId || undefined, name: clean }, (res) => {
      if (!res?.ok) {
        showBanner('error', res?.error || 'Bağlantı kurulamadı.');
        return;
      }
      localStorage.setItem(LS_PLAYER_ID, res.player.id);
      localStorage.setItem(LS_PLAYER_NAME, res.player.name);
      setPlayerId(res.player.id);
      setPlayerName(res.player.name);
      setJoined(true);
    });
  }

  function handleSwitchPlayer() {
    if (!window.confirm('İsminizi değiştirmek veya çıkış yapmak istiyor musunuz?')) return;
    localStorage.removeItem(LS_PLAYER_ID);
    localStorage.removeItem(LS_PLAYER_NAME);
    setPlayerId('');
    setPlayerName('');
    setJoined(false);
    setDraft(null);
  }

  async function handleFileSelected(e) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setScanning(true);
    setBanner(null);
    try {
      const resizedBlob = await resizeImageToJpegBlob(file, 1800, 0.86);
      const fd = new FormData();
      fd.append('image', resizedBlob, 'card.jpg');

      const scanUrl = hubRoomCode
        ? `/api/rooms/${encodeURIComponent(hubRoomCode)}/tombalak/scan-card`
        : '/api/scan-card';
      const res = await fetch(scanUrl, { method: 'POST', body: fd });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Kart fotoğrafı okunamadı.');

      setDraft({
        rows: data.rows || emptyCardGrid(),
        color: data.color || 'red',
        label: `Kart #${myCards.length + 1}`,
        previewDataUrl: data.previewDataUrl || null,
        engineLabel: data.engineLabel || 'OCR',
        warnings: data.warnings || [],
      });
    } catch (err) {
      showBanner('warn', `${err.message} Sayıları elle girebilirsiniz.`);
      setDraft({
        rows: emptyCardGrid(),
        color: 'red',
        label: `Kart #${myCards.length + 1}`,
        previewDataUrl: null,
        engineLabel: 'Manuel Giriş',
        warnings: [],
      });
    } finally {
      setScanning(false);
    }
  }

  function openManualDraft() {
    setDraft({
      rows: emptyCardGrid(),
      color: 'red',
      label: `Kart #${myCards.length + 1}`,
      previewDataUrl: null,
      engineLabel: 'Manuel Giriş',
      warnings: [],
    });
  }

  function openEditDraft(card) {
    setDraft({
      cardId: card.id,
      rows: card.rows.map((r) => r.slice()),
      color: card.color,
      label: card.label,
      previewDataUrl: null,
      engineLabel: null,
      warnings: [],
    });
  }

  function handleSaveDraft() {
    mobileFx.unlock();
    mobileFx.triggerHaptic('tap');
    if (!draft) return;
    const val = validateCardGrid(draft.rows);
    if (!val.valid) {
      showBanner('error', val.errors[0]);
      return;
    }

    setSubmitting(true);
    const event = draft.cardId ? 'player:updateCard' : 'player:addCard';
    const payload = {
      playerId,
      cardId: draft.cardId,
      rows: draft.rows,
      color: draft.color,
      label: draft.label,
    };

    socketRef.current?.emit(event, payload, (res) => {
      setSubmitting(false);
      if (!res?.ok) {
        showBanner('error', res?.error || 'Kart kaydedilemedi.');
        return;
      }
      setDraft(null);
      if (res.duplicateWarning) {
        showBanner('warn', res.duplicateWarning, 7000);
      } else {
        showBanner('success', draft.cardId ? 'Kart güncellendi!' : 'Kart masaya eklendi!', 3200);
      }
    });
  }

  function handleDeleteCard(card) {
    if (!window.confirm(`"${card.label}" silinsin mi?`)) return;
    socketRef.current?.emit('player:deleteCard', { cardId: card.id, playerId }, (res) => {
      if (res && !res.ok) showBanner('error', res.error);
    });
  }

  function handleReaction(type) {
    if (rxCooldown) return;
    setRxCooldown(true);
    mobileFx.unlock();
    mobileFx.triggerHaptic('reaction');
    mobileFx.playSound('reaction');
    const meta = REACTION_TYPES.find((r) => r.id === type);
    if (meta) {
      const popId = Date.now();
      setRxPop({ id: popId, emoji: meta.emoji, label: meta.label });
      setTimeout(() => {
        setRxPop((prev) => (prev?.id === popId ? null : prev));
      }, 1100);
    }
    socketRef.current?.emit('player:reaction', { type }, (res) => {
      if (res && !res.ok) showBanner('warn', res.error, 2000);
    });
    setTimeout(() => setRxCooldown(false), 1400);
  }

  function handleCallTotem(number) {
    if (totemCooldown || !number) return;
    setTotemCooldown(true);
    mobileFx.unlock();
    mobileFx.triggerHaptic('totem');
    mobileFx.playSound('totem');
    socketRef.current?.emit('player:callNumber', { playerId, number }, (res) => {
      if (!res?.ok) {
        showBanner('warn', res?.error || 'Totem gönderilemedi.', 2600);
      } else {
        showBanner('success', `🧲 ${number} sayısı TV ekranına çağırıldı!`, 2800);
      }
    });
    setTimeout(() => setTotemCooldown(false), 4000);
  }

  useEffect(() => {
    if (roastCooldownSec <= 0) return undefined;
    const id = setTimeout(() => setRoastCooldownSec((s) => Math.max(0, s - 1)), 1000);
    return () => clearTimeout(id);
  }, [roastCooldownSec]);

  function handleSendRoast(target) {
    if (!target || roastCooldownSec > 0 || roastSending) return;
    mobileFx.unlock();
    mobileFx.triggerHaptic('reaction');
    mobileFx.playSound('reaction');
    setShowRoastPicker(false);
    setRoastSending(true);
    if (roastTimerRef.current) clearTimeout(roastTimerRef.current);
    roastTimerRef.current = setTimeout(() => {
      roastTimerRef.current = null;
      setRoastSending(false);
      showRoastToast('warn', 'Sunucu yanıt vermedi. Ana bilgisayarda npm start yeniden başlatılmalı.', 5200);
    }, 6500);
    socketRef.current?.emit(
      'player:roast',
      { playerId, targetKey: target.key, targetId: target.id },
      (res) => {
        if (roastTimerRef.current) {
          clearTimeout(roastTimerRef.current);
          roastTimerRef.current = null;
        }
        setRoastSending(false);
        if (!res?.ok) {
          showRoastToast('warn', res?.error || 'Laf atılamadı.', 3600);
        } else if (res.roast?.text) {
          setRoastCooldownSec(10);
          showRoastToast('success', `💬 ${res.roast.targetName}: "${res.roast.text}"`, 5500);
        }
      }
    );
  }

  function handlePredictWinner(targetKey) {
    mobileFx.unlock();
    mobileFx.triggerHaptic('tap');
    socketRef.current?.emit('player:predictWinner', { playerId, targetKey }, (res) => {
      if (!res?.ok) {
        showBanner('warn', res?.error || 'Tahmin kaydedilemedi.', 2800);
      } else {
        showBanner('success', `🔮 Tahminin kaydedildi: ${res.prediction.targetName}!`, 2600);
      }
    });
  }

  async function handleMemoryPhotoSelected(e) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const blob = await resizeImageToJpegBlob(file, 1080, 0.82);
      const previewUrl = URL.createObjectURL(blob);
      setPhotoDraft((prev) => {
        if (prev?.previewUrl) URL.revokeObjectURL(prev.previewUrl);
        return { blob, previewUrl, caption: '' };
      });
    } catch (err) {
      showBanner('error', err.message || 'Fotoğraf hazırlanamadı.');
    }
  }

  function cancelPhotoDraft() {
    setPhotoDraft((prev) => {
      if (prev?.previewUrl) URL.revokeObjectURL(prev.previewUrl);
      return null;
    });
  }

  async function handleUploadMemoryPhoto() {
    if (!photoDraft?.blob) return;
    setUploadingPhoto(true);
    try {
      const fd = new FormData();
      fd.append('image', photoDraft.blob, 'memory.jpg');
      fd.append('playerId', playerId);
      fd.append('playerName', playerName);
      fd.append('caption', photoDraft.caption.trim());
      const photoUrl = hubRoomCode
        ? `/api/rooms/${encodeURIComponent(hubRoomCode)}/photos`
        : '/api/photos';
      const res = await fetch(photoUrl, { method: 'POST', body: fd });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Fotoğraf gönderilemedi.');
      cancelPhotoDraft();
      showBanner('success', '📸 Fotoğrafın TV Anı Duvarına uçtu!', 3500);
    } catch (err) {
      showBanner('error', err.message || 'Fotoğraf gönderilemedi.');
    } finally {
      setUploadingPhoto(false);
    }
  }

  function handleNextRoundChoice(choice) {
    mobileFx.unlock();
    mobileFx.triggerHaptic('tap');
    socketRef.current?.emit('player:nextRoundChoice', { playerId, choice }, (res) => {
      if (!res?.ok) {
        showBanner('error', res?.error || 'Seçim kaydedilemedi.');
        return;
      }
      if (choice === 'change') {
        setDraft(null);
      } else if (choice === 'keep') {
        setDraft(null);
        showBanner('success', 'Aynı kartınızla yeni ele hazırsınız!', 3500);
      } else if (choice === 'ready') {
        setDraft(null);
        showBanner('success', 'Yeni kartınız onaylandı! Yönetici eli başlatınca oynayacaksınız.', 4000);
      }
    });
  }

  const myCards = useMemo(
    () => (gameState?.cards || []).filter((c) => c.playerId === playerId),
    [gameState?.cards, playerId]
  );
  const myPlayer = useMemo(
    () => (gameState?.players || []).find((p) => p.id === playerId) || null,
    [gameState?.players, playerId]
  );
  const drawnSet = useMemo(() => new Set(gameState?.drawnNumbers || []), [gameState?.drawnNumbers]);
  const recentNums = useMemo(
    () => (gameState?.drawnNumbers || []).slice(-5, -1).reverse(),
    [gameState?.drawnNumbers]
  );
  const myWins = useMemo(() => {
    const payouts = gameState?.payoutSummary?.payouts || [];
    return payouts.find((p) => p.playerId === playerId) || null;
  }, [gameState?.payoutSummary?.payouts, playerId]);

  const myLedger = useMemo(() => {
    const ledger = gameState?.nightLedger;
    if (!ledger || !ledger.roundCount) return null;
    const myKey = normalizePlayerKey(playerName);
    if (!myKey) return null;
    const balance = (ledger.balances || []).find((b) => b.playerKey === myKey) || null;
    if (!balance) return null;
    const transfers = (ledger.transfers || []).filter(
      (t) => t.fromKey === myKey || t.toKey === myKey
    );
    return {
      myKey,
      roundCount: ledger.roundCount,
      roundingStep: ledger.roundingStep || 5,
      hasRoundingDiff: Boolean(ledger.hasRoundingDiff),
      balance,
      transfers,
    };
  }, [gameState?.nightLedger, playerName]);

  const oracleCandidates = useMemo(() => {
    const byKey = new Map();
    for (const p of gameState?.players || []) {
      if ((p.cardCount || 0) < 1) continue;
      const key = normalizePlayerKey(p.name);
      if (key && !byKey.has(key)) byKey.set(key, { key, name: p.name, isBot: Boolean(p.isBot) });
    }
    return [...byKey.values()];
  }, [gameState?.players]);

  const otherPlayers = useMemo(() => {
    const myKey = normalizePlayerKey(playerName);
    const byKey = new Map();
    for (const p of gameState?.players || []) {
      const k = normalizePlayerKey(p.name);
      if (!k || p.id === playerId || k === myKey) continue;
      if ((p.cardCount || 0) <= 0 && !p.connected) continue;
      const existing = byKey.get(k);
      if (!existing || ((p.cardCount || 0) > existing.cardCount)) {
        byKey.set(k, {
          id: p.id,
          key: k,
          name: p.name,
          isBot: Boolean(p.isBot),
          cardCount: p.cardCount || 0,
        });
      }
    }
    return [...byKey.values()]
      .sort((a, b) => (b.cardCount > 0 ? 1 : 0) - (a.cardCount > 0 ? 1 : 0))
      .map(({ id, key, name, isBot }) => ({ id, key, name, isBot }));
  }, [gameState?.players, playerId, playerName]);

  const myPrediction = useMemo(() => {
    const myKey = normalizePlayerKey(playerName);
    if (!myKey) return null;
    return (gameState?.oracle?.predictions || []).find((pr) => pr.predictorKey === myKey) || null;
  }, [gameState?.oracle?.predictions, playerName]);

  const totemTarget = useMemo(() => {
    if (!gameState || gameState.phase !== 'playing') return null;
    for (const c of myCards) {
      if (c.progress?.oneAwayFrom && c.progress.winningNumbersNeeded?.length > 0) {
        return c.progress.winningNumbersNeeded[0];
      }
    }
    let bestNum = null;
    let bestMatched = -1;
    for (const c of myCards) {
      const counts = c.progress?.rowMatchedCounts || [0, 0, 0];
      for (let r = 0; r < 3; r++) {
        if (counts[r] >= 5 || counts[r] <= bestMatched) continue;
        const missing = (c.rows?.[r] || []).find((v) => Number.isInteger(v) && !drawnSet.has(v));
        if (missing) {
          bestMatched = counts[r];
          bestNum = missing;
        }
      }
    }
    return bestNum;
  }, [gameState, myCards, drawnSet]);

  const hotCard = useMemo(
    () => myCards.find((c) => c.progress?.oneAwayFrom) || null,
    [myCards]
  );

  const mySurpriseTask = useMemo(() => {
    const st = gameState?.surpriseStatus;
    if (!st?.triggered || !playerName) return null;
    const myKey = normalizePlayerKey(playerName);
    const isMine = (st.holders || []).some((h) => h.playerKey === myKey);
    return isMine ? st : null;
  }, [gameState?.surpriseStatus, playerName]);

  // Number match visual flash + card shake + haptic + chime
  useEffect(() => {
    const phase = gameState?.phase;
    const num = gameState?.currentNumber;
    if (!joined || !num || !['playing', 'celebrating', 'finished'].includes(phase)) return;
    const key = `${gameState.roundNumber}_${num}`;
    if (lastMatchedKeyRef.current === key) return;
    lastMatchedKeyRef.current = key;

    const hitIds = myCards
      .filter((c) => (c.rows || []).some((r) => r.includes(num)))
      .map((c) => c.id);

    if (hitIds.length > 0) {
      mobileFx.triggerHaptic('match');
      mobileFx.playSound('match');
      const fxId = Date.now();
      setMatchedFx({ id: fxId, num, cardIds: hitIds });
      setTimeout(() => {
        setMatchedFx((prev) => (prev?.id === fxId ? null : prev));
      }, 1700);
    }
  }, [gameState?.phase, gameState?.roundNumber, gameState?.currentNumber, joined, myCards]);

  // 1 Kaldı! heartbeat & haptic pulse
  useEffect(() => {
    if (!joined || !hotCard || !gameState || gameState.phase === 'lobby' || gameState.phase === 'finished') return;
    const key = `${gameState.roundNumber}_${hotCard.id}_${hotCard.progress.oneAwayFrom}`;
    if (lastHotKeyRef.current === key) return;
    lastHotKeyRef.current = key;
    mobileFx.triggerHaptic('oneaway');
    mobileFx.playSound('oneaway');
  }, [joined, hotCard, gameState]);

  // Personal surprise task chime & haptic
  useEffect(() => {
    if (!joined || !mySurpriseTask || !gameState) return;
    const key = `${gameState.roundNumber}_${mySurpriseTask.number}`;
    if (lastSurpriseKeyRef.current === key) return;
    lastSurpriseKeyRef.current = key;
    mobileFx.triggerHaptic('surprise');
    mobileFx.playSound('surprise');
  }, [joined, mySurpriseTask, gameState]);

  const currency = gameState?.settings?.currency || 'TL';

  if (!joined) {
    return (
      <div className="player-join-wrap">
        <form className="player-join-card" onSubmit={handleJoin}>
          <div style={{ fontSize: '2.6rem', marginBottom: '0.25rem' }}>🎄</div>
          <h1 className="brand-title" style={{ marginBottom: '0.35rem' }}>Tombalak</h1>
          <p style={{ color: 'var(--muted)', fontSize: '0.92rem', margin: '0 0 1.25rem' }}>
            Yılbaşı Tombala masasına katılmak için adınızı yazın ve kartınızı okutun.
          </p>

          <input
            type="text"
            className="field-input"
            style={{ textAlign: 'center', fontSize: '1.12rem', padding: '0.78rem', marginBottom: '0.9rem' }}
            placeholder="Adınız (Örn: Ayşe)"
            maxLength={28}
            autoFocus
            value={nameInput}
            onChange={(e) => setNameInput(e.target.value)}
          />

          <button type="submit" className="btn-gold player-scan-primary" disabled={!connected}>
            {connected ? 'Masaya Katıl 🎉' : 'Sunucuya bağlanılıyor...'}
          </button>

          {banner && (
            <div className={`status-banner ${banner.type}`} style={{ marginTop: '0.8rem' }}>
              {banner.text}
            </div>
          )}
        </form>
      </div>
    );
  }

  const isLobby = !gameState || gameState.phase === 'lobby';
  const isFinished = gameState?.phase === 'finished';
  const myNextChoice = myPlayer?.nextRoundStatus || 'pending';
  const canEditCards = isLobby || (isFinished && myNextChoice === 'changing');
  const draftValidation = draft ? validateCardGrid(draft.rows) : null;
  const isHotTension = !isLobby && !isFinished && Boolean(hotCard);

  return (
    <div className={`player-shell ${isHotTension ? 'is-hot-tension' : ''}`}>
      {/* Non-blocking mobile visual FX layers */}
      {matchedFx && (
        <>
          <div key={`flash-${matchedFx.id}`} className="player-fx-flash match" aria-hidden="true" />
          <div key={`toast-${matchedFx.id}`} className="player-match-toast" aria-hidden="true">
            ✨ #{matchedFx.num} EŞLEŞTİ!
          </div>
        </>
      )}

      {winConfetti && (
        <>
          <div key={`wflash-${winConfetti.id}`} className="player-fx-flash win" aria-hidden="true" />
          <div key={`conf-${winConfetti.id}`} className="mobile-confetti-layer" aria-hidden="true">
            {CONFETTI_PIECES.map((p) => (
              <span
                key={p.id}
                className="mobile-confetti-piece"
                style={{
                  left: `${p.left}%`,
                  width: p.width,
                  height: p.height,
                  backgroundColor: p.color,
                  animationDelay: `${p.delay}s`,
                  animationDuration: `${p.duration}s`,
                  '--drift': `${p.drift}px`,
                  '--rot': `${p.rot}deg`,
                }}
              />
            ))}
            <div className="mobile-win-toast">🎉 {winConfetti.title} 🎉</div>
          </div>
        </>
      )}

      {rxPop && (
        <div key={rxPop.id} className="rx-pop-float" aria-hidden="true">
          <span>{rxPop.emoji}</span>
          <span>{rxPop.label}</span>
        </div>
      )}

      {/* Hidden Native Mobile Camera Input (Zero SSL Warnings!) */}
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        capture="environment"
        style={{ display: 'none' }}
        onChange={handleFileSelected}
      />

      {/* Hidden Memory Photo Wall Input */}
      <input
        ref={photoInputRef}
        type="file"
        accept="image/*"
        style={{ display: 'none' }}
        onChange={handleMemoryPhotoSelected}
      />

      {/* Sticky Top Bar */}
      <header className="player-topbar">
        <div className="player-name-pill">
          <span className={`conn-dot ${connected ? '' : 'offline'}`} />
          <div style={{ minWidth: 0 }}>
            <div style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
              {playerName} {myPlayer?.isOracle ? '🔮' : ''}
            </div>
            <div style={{ fontSize: '0.68rem', color: 'var(--muted)', fontWeight: 600 }}>
              {gameState ? `${gameState.roundNumber}. El · ${myCards.length} Kart` : 'Bağlanıyor...'}
            </div>
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
          <button
            type="button"
            className="icon-btn"
            title={mobileSoundOn ? 'Telefon efekt seslerini kapat' : 'Telefon efekt seslerini aç'}
            onClick={() => {
              const next = !mobileSoundOn;
              setMobileSoundOn(next);
              mobileFx.setSoundEnabled(next);
              mobileFx.triggerHaptic('tap');
              if (next) mobileFx.playSound('tap');
            }}
          >
            {mobileSoundOn ? <Volume2 size={15} /> : <VolumeX size={15} />}
          </button>

          {gameState?.settings?.photoWallEnabled !== false && (
            <button
              type="button"
              className="icon-btn"
              title="Anı Duvarına Fotoğraf Gönder"
              onClick={() => photoInputRef.current?.click()}
            >
              <Camera size={15} />
            </button>
          )}

          {!isLobby && gameState?.currentNumber ? (
            <div className="player-live-hud">
              <div className="player-recent-row">
                {recentNums.map((n) => (
                  <span
                    key={n}
                    className="mini-ball"
                    style={{ width: 28, height: 28, fontSize: '0.76rem', '--ball-accent': getDecadeColor(n) }}
                  >
                    {n}
                  </span>
                ))}
              </div>
              <div
                className="player-current-num"
                style={{ '--ball-accent': getDecadeColor(gameState.currentNumber) }}
              >
                {gameState.currentNumber}
              </div>
            </div>
          ) : (
            <button
              type="button"
              className="icon-btn"
              title="Çıkış / İsim Değiştir"
              onClick={handleSwitchPlayer}
            >
              <LogOut size={15} />
            </button>
          )}
        </div>
      </header>

      {/* Memory Photo Share Sheet */}
      {photoDraft && (
        <div className="glass-card photo-share-sheet">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <strong style={{ color: 'var(--gold-bright)', fontSize: '0.9rem' }}>📸 TV Anı Duvarına Gönder</strong>
            <button type="button" className="icon-btn" onClick={cancelPhotoDraft}>
              <X size={15} />
            </button>
          </div>
          <div className="photo-preview-box">
            <img src={photoDraft.previewUrl} alt="Paylaşılacak fotoğraf" />
          </div>
          <input
            type="text"
            className="field-input"
            maxLength={80}
            placeholder="Kısa not ekle (isteğe bağlı, örn: Şerefe!)"
            value={photoDraft.caption}
            onChange={(e) => setPhotoDraft((d) => (d ? { ...d, caption: e.target.value } : d))}
          />
          <div style={{ display: 'flex', gap: '0.5rem' }}>
            <button type="button" className="btn-glass" style={{ flex: 1 }} onClick={cancelPhotoDraft}>
              İptal
            </button>
            <button
              type="button"
              className="btn-gold"
              style={{ flex: 2 }}
              disabled={uploadingPhoto}
              onClick={handleUploadMemoryPhoto}
            >
              {uploadingPhoto ? 'Gönderiliyor...' : 'TV Duvarına Gönder 📸'}
            </button>
          </div>
        </div>
      )}

      {banner && <div className={`status-banner ${banner.type}`}>{banner.text}</div>}

      {/* Personal Surprise Task Alert */}
      {mySurpriseTask && (
        <div className="status-banner surprise-mine">
          <div style={{ fontWeight: 900, fontSize: '0.96rem', color: '#fef08a' }}>
            🎁 SÜRPRİZ GÖREV SENDE! (#{mySurpriseTask.number})
          </div>
          <div style={{ marginTop: '0.2rem', fontSize: '0.9rem' }}>{mySurpriseTask.task}</div>
        </div>
      )}

      {/* Personal Win Banner */}
      {myWins && (
        <div className="status-banner win">
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '0.4rem', fontSize: '1.05rem' }}>
            <Trophy size={18} color="#ffe59e" />
            <span>Tebrikler! Kazancınız: {formatMoney(myWins.totalWon, currency)}</span>
          </div>
          <div style={{ fontSize: '0.78rem', marginTop: '0.2rem', opacity: 0.92 }}>
            {myWins.wins.map((w) => `${w.label} (${formatMoney(w.amount, currency)})`).join(' · ')}
          </div>
        </div>
      )}

      {/* Personalized Night Ledger Card */}
      {myLedger && (() => {
        const { balance, transfers } = myLedger;
        const statusCls = balance.roundedNet > 0 ? 'pos' : balance.roundedNet < 0 ? 'neg' : 'zero';
        const pillText =
          balance.roundedNet > 0
            ? `${formatSignedMoney(balance.roundedNet, currency)} Alacaklı`
            : balance.roundedNet < 0
              ? `${formatSignedMoney(balance.roundedNet, currency)} Borçlu`
              : `${formatMoney(0, currency)} Denk ✓`;
        const showExact = Math.abs(balance.roundingDiff) >= 0.01;
        return (
          <div className="glass-card player-kasa-card">
            <button
              type="button"
              className="player-kasa-header"
              onClick={() => setKasaExpanded((v) => !v)}
              aria-expanded={kasaExpanded}
            >
              <span className="player-kasa-title">
                <Wallet size={16} color="#f4c66a" />
                <span>Gece Kasan ({myLedger.roundCount} El)</span>
              </span>
              <span className="player-kasa-right">
                <span className={`player-kasa-pill ${statusCls}`}>{pillText}</span>
                {kasaExpanded ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
              </span>
            </button>

            {kasaExpanded && (
              <div className="player-kasa-body">
                <div className="player-kasa-stats">
                  <div className="player-kasa-stat">
                    <span className="lbl">Harcadığın</span>
                    <span className="val">{formatMoney(balance.totalSpent, currency)}</span>
                  </div>
                  <div className="player-kasa-stat">
                    <span className="lbl">Kazandığın</span>
                    <span className="val">{formatMoney(balance.totalWon, currency)}</span>
                  </div>
                  <div className="player-kasa-stat">
                    <span className="lbl">Net</span>
                    <span className={`val ${statusCls}`}>{formatSignedMoney(balance.roundedNet, currency)}</span>
                    {showExact && (
                      <span className="exact">kesin: {formatSignedMoney(balance.exactNet, currency)}</span>
                    )}
                  </div>
                </div>

                {transfers.length === 0 ? (
                  <div className="player-kasa-even">
                    ✓ Hesabın denk — vereceğin veya alacağın tutar yok.
                  </div>
                ) : (
                  <div className="player-kasa-tx-list">
                    {transfers.map((t) => {
                      const outgoing = t.fromKey === myLedger.myKey;
                      return (
                        <div key={t.id} className={`player-kasa-tx ${outgoing ? 'out' : 'in'}`}>
                          <div className="player-kasa-tx-left">
                            <span className={`player-kasa-tx-badge ${outgoing ? 'out' : 'in'}`}>
                              {outgoing ? 'ÖDEYECEKSİN' : 'ALACAKSIN'}
                            </span>
                            <span className="player-kasa-tx-parties">
                              {outgoing ? `Sen → ${t.toName}` : `${t.fromName} → Sen`}
                            </span>
                          </div>
                          <span className="player-kasa-tx-amt">{formatMoney(t.amount, currency)}</span>
                        </div>
                      );
                    })}
                  </div>
                )}

                {myLedger.hasRoundingDiff && (
                  <div className="player-kasa-note">
                    Nakit kolaylığı için tutarlar {myLedger.roundingStep} {currency}&apos;nin katlarına dengeli yuvarlanır.
                  </div>
                )}
              </div>
            )}
          </div>
        );
      })()}

      {/* One-Away Alert */}
      {!isLobby && hotCard && (
        <div className="status-banner warn" style={{ textAlign: 'center', borderWidth: 2 }}>
          🔥 <strong>1 KALDI!</strong> Beklenen sayı:{' '}
          <strong style={{ fontSize: '1.1rem', fontFamily: 'var(--font-mono)' }}>
            {hotCard.progress.winningNumbersNeeded.join(', ')}
          </strong>
        </div>
      )}

      {/* Totem: Call Needed Number to TV */}
      {!isLobby && !isFinished && totemTarget && (
        <button
          type="button"
          className="totem-call-btn"
          disabled={totemCooldown || !connected}
          onClick={() => handleCallTotem(totemTarget)}
        >
          🧲 {totemTarget} Sayısını Çağır! {totemCooldown ? '(Bekle...)' : '(Totem)'}
        </button>
      )}

      {/* Lobby Oracle Prediction */}
      {isLobby && oracleCandidates.length >= 2 && (
        <div className="glass-card oracle-box">
          <div className="oracle-title">🔮 Kâhin Tahmini — Bu eli kim kazanır?</div>
          <div className="oracle-chips">
            {oracleCandidates.map((cand) => {
              const selected = myPrediction?.targetKey === cand.key;
              return (
                <button
                  key={cand.key}
                  type="button"
                  className={`oracle-chip ${selected ? 'selected' : ''}`}
                  onClick={() => handlePredictWinner(cand.key)}
                >
                  {cand.isBot ? '🤖 ' : ''}{cand.name}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Current Rhyme Ticker */}
      {!isLobby && gameState?.currentNumber && gameState?.settings?.rhymesEnabled && (
        <div style={{ textAlign: 'center', fontSize: '0.84rem', color: 'var(--gold-bright)', fontStyle: 'italic' }}>
          &ldquo;{gameState.currentRhyme}&rdquo;
        </div>
      )}

      {/* Prize Status Strip */}
      {!isLobby && gameState && (
        <div className="tier-strip" style={{ justifyContent: 'center' }}>
          <span className={`tier-chip ${gameState.winners.cinko1 ? 'claimed' : gameState.activeTargetTier === 'cinko1' ? 'active' : ''}`}>
            1.Ç: {formatMoney(gameState.tierPools.cinko1, currency)}{gameState.winners.cinko1 ? ' ✓' : ''}
          </span>
          <span className={`tier-chip ${gameState.winners.cinko2 ? 'claimed' : gameState.activeTargetTier === 'cinko2' ? 'active' : ''}`}>
            2.Ç: {formatMoney(gameState.tierPools.cinko2, currency)}{gameState.winners.cinko2 ? ' ✓' : ''}
          </span>
          <span className={`tier-chip ${gameState.winners.tombala ? 'claimed' : gameState.activeTargetTier === 'tombala' ? 'active' : ''}`}>
            T: {formatMoney(gameState.tierPools.tombala, currency)}{gameState.winners.tombala ? ' ✓' : ''}
          </span>
        </div>
      )}

      {/* Post-Tombala Choice Panel */}
      {isFinished && (
        <div className="glass-card" style={{ display: 'flex', flexDirection: 'column', gap: '0.6rem', borderColor: 'var(--gold-bright)' }}>
          <div style={{ fontFamily: 'var(--font-display)', fontSize: '1.18rem', color: 'var(--gold-bright)', textAlign: 'center' }}>
            Tombala Bitti! Yeni El İçin Ne Yapmak İstersin?
          </div>

          {myNextChoice === 'pending' && (
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.55rem' }}>
              <button
                type="button"
                className="btn-gold"
                style={{ minHeight: 50, fontSize: '0.9rem', padding: '0.5rem' }}
                disabled={myCards.length < 1}
                onClick={() => handleNextRoundChoice('keep')}
              >
                ✓ Aynı Kartla Devam
              </button>
              <button
                type="button"
                className="btn-glass active"
                style={{ minHeight: 50, fontSize: '0.9rem', padding: '0.5rem' }}
                onClick={() => handleNextRoundChoice('change')}
              >
                🔄 Kartı Değiştir
              </button>
            </div>
          )}

          {myNextChoice === 'keep' && (
            <div style={{ textAlign: 'center', display: 'flex', flexDirection: 'column', gap: '0.45rem' }}>
              <div className="status-banner success">✓ Aynı kartınızla yeni ele hazırsınız!</div>
              <button
                type="button"
                className="btn-glass"
                style={{ fontSize: '0.84rem' }}
                onClick={() => handleNextRoundChoice('change')}
              >
                Kartımı Değiştirmek İstiyorum
              </button>
            </div>
          )}

          {myNextChoice === 'changing' && (
            <div style={{ textAlign: 'center', display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
              <div className="status-banner warn">
                Eski kartınızı silebilir/düzenleyebilir veya yeni kart okutabilirsiniz. Bitince &ldquo;Hazırım&rdquo;a basın.
              </div>
              <button
                type="button"
                className="btn-gold"
                style={{ minHeight: 48 }}
                disabled={myCards.length < 1 || Boolean(draft)}
                onClick={() => handleNextRoundChoice('ready')}
              >
                <CheckCircle2 size={18} /> Kartlarım Hazır — Devam Et
              </button>
            </div>
          )}

          {myNextChoice === 'ready' && (
            <div style={{ textAlign: 'center', display: 'flex', flexDirection: 'column', gap: '0.45rem' }}>
              <div className="status-banner success">
                ✓ Yeni kartınızla hazırsınız! Yönetici eli başlatınca oyun başlayacak.
              </div>
              <button
                type="button"
                className="btn-glass"
                style={{ fontSize: '0.84rem' }}
                onClick={() => handleNextRoundChoice('change')}
              >
                Tekrar Düzenle
              </button>
            </div>
          )}
        </div>
      )}

      {/* Lobby / Post-Tombala Card Swap Scanner */}
      {canEditCards && !draft && (
        <div className="glass-card player-scan-actions">
          <div style={{ fontSize: '0.88rem', color: 'var(--muted)', textAlign: 'center' }}>
            Kart başı ücret:{' '}
            <strong style={{ color: 'var(--gold-bright)' }}>
              {formatMoney(gameState?.settings?.cardPrice || 0, currency)}
            </strong>{' '}
            · İstediğiniz kadar kart ekleyebilirsiniz.
          </div>

          <button
            type="button"
            className="btn-gold player-scan-primary"
            disabled={scanning}
            onClick={() => fileInputRef.current?.click()}
          >
            {scanning ? (
              <>
                <span className="spinner" /> Kart yapay zekâ ile okunuyor...
              </>
            ) : (
              <>
                <Camera size={22} /> Kart Fotoğrafı Çek
              </>
            )}
          </button>

          <div style={{ fontSize: '0.74rem', color: 'var(--muted)', textAlign: 'center' }}>
            İpucu: Kartı düz ve yakından, parmaklar sayıları kapatmadan çekin.
          </div>

          <button
            type="button"
            className="btn-glass"
            style={{ width: '100%', minHeight: 46 }}
            disabled={scanning}
            onClick={openManualDraft}
          >
            <Edit3 size={17} /> Manuel Kart Gir
          </button>
        </div>
      )}

      {/* Verification / Editing Sheet */}
      {canEditCards && draft && (
        <div className="glass-card" style={{ display: 'flex', flexDirection: 'column', gap: '0.78rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <h3 style={{ margin: 0, fontFamily: 'var(--font-display)', color: 'var(--gold-bright)' }}>
              {draft.cardId ? 'Kartı Düzenle' : 'Kartı Doğrula'}
            </h3>
            <button type="button" className="icon-btn" onClick={() => setDraft(null)}>
              <X size={16} />
            </button>
          </div>

          {draft.previewDataUrl && (
            <div className="photo-preview-box" onClick={() => setZoomPhoto(true)}>
              <img src={draft.previewDataUrl} alt="Kart fotoğrafı önizleme" />
              {draft.engineLabel && <span className="engine-badge">{draft.engineLabel}</span>}
            </div>
          )}

          {draft.warnings?.length > 0 && (
            <div className="status-banner warn" style={{ fontSize: '0.78rem' }}>
              {draft.warnings.map((w, i) => (
                <div key={i}>• {w}</div>
              ))}
            </div>
          )}

          <CardGridEditor
            rows={draft.rows}
            onChange={(rows) => setDraft((d) => ({ ...d, rows }))}
            color={draft.color}
            onColorChange={(color) => setDraft((d) => ({ ...d, color }))}
            label={draft.label}
            onLabelChange={(label) => setDraft((d) => ({ ...d, label }))}
          />

          <div style={{ display: 'flex', gap: '0.55rem' }}>
            <button type="button" className="btn-glass" style={{ flex: 1 }} onClick={() => setDraft(null)}>
              İptal
            </button>
            <button
              type="button"
              className="btn-gold"
              style={{ flex: 2, minHeight: 48 }}
              disabled={submitting || !draftValidation?.valid}
              onClick={handleSaveDraft}
            >
              <CheckCircle2 size={18} />
              {submitting ? 'Kaydediliyor...' : 'Kartı Onayla & Masaya Ekle'}
            </button>
          </div>
        </div>
      )}

      {/* Player's Cards */}
      <div className="player-card-list">
        {myCards.length === 0 && !draft && (
          <div className="glass-card" style={{ textAlign: 'center', color: 'var(--muted)', padding: '1.6rem 1rem' }}>
            {isLobby ? 'Henüz kart eklemediniz. Yukarıdan fotoğraf çekin veya manuel girin!' : 'Bu elde aktif kartınız yok.'}
          </div>
        )}

        {myCards.map((card) => (
          <div key={card.id}>
            <div className={`player-card-wrap ${matchedFx?.cardIds?.includes(card.id) ? 'card-hit-fx' : ''}`}>
              <TombalaCard
                card={card}
                drawnSet={drawnSet}
                currentNumber={gameState?.currentNumber}
                hidePlayerName
              />
            </div>
            {canEditCards && !draft && (
              <div className="player-card-actions">
                <button type="button" className="btn-glass" onClick={() => openEditDraft(card)}>
                  <Pencil size={14} /> Düzenle
                </button>
                <button type="button" className="btn-danger" onClick={() => handleDeleteCard(card)}>
                  <Trash2 size={14} /> Sil
                </button>
              </div>
            )}
          </div>
        ))}

        {canEditCards && myCards.length > 0 && !draft && (
          <button
            type="button"
            className="btn-glass"
            style={{ width: '100%', minHeight: 44 }}
            onClick={() => fileInputRef.current?.click()}
          >
            <Plus size={16} /> Bir Kart Daha Okut
          </button>
        )}
      </div>

      {/* Photo Zoom Lightbox */}
      {zoomPhoto && draft?.previewDataUrl && (
        <div className="modal-backdrop" onClick={() => setZoomPhoto(false)}>
          <img
            src={draft.previewDataUrl}
            alt="Büyütülmüş kart"
            style={{ maxWidth: '96vw', maxHeight: '90vh', borderRadius: 12 }}
          />
        </div>
      )}

      {roastToast && (
        <div key={roastToast.id} className={`roast-toast-float ${roastToast.type}`} role="status">
          {roastToast.text}
        </div>
      )}

      {/* Fixed Bottom Party Reactions Dock */}
      {gameState?.settings?.aiRoastEnabled !== false && otherPlayers.length > 0 && (
        <div className="roast-dock-wrap">
          {showRoastPicker && (
            <div className="glass-card roast-picker-card">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.4rem' }}>
                <span style={{ fontSize: '0.82rem', fontWeight: 800, color: '#fde68a' }}>
                  🎯 Kime tatlı-komik laf atalım?
                </span>
                <button type="button" className="icon-btn" style={{ width: 24, height: 24 }} onClick={() => setShowRoastPicker(false)}>
                  <X size={13} />
                </button>
              </div>
              <div className="roast-chips">
                {otherPlayers.map((op) => (
                  <button
                    key={op.key}
                    type="button"
                    className="roast-chip"
                    onClick={() => handleSendRoast(op)}
                  >
                    {op.isBot ? '🤖 ' : ''}{op.name}
                  </button>
                ))}
              </div>
            </div>
          )}
          <button
            type="button"
            className="roast-trigger-btn"
            disabled={roastSending || roastCooldownSec > 0 || !connected}
            onClick={() => {
              mobileFx.unlock();
              mobileFx.triggerHaptic('tap');
              setShowRoastPicker((v) => !v);
            }}
          >
            {roastSending
              ? '⏳ AI laf hazırlıyor...'
              : roastCooldownSec > 0
                ? `💬 Laf At (${roastCooldownSec}s)`
                : '💬 AI Laf At!'}
          </button>
        </div>
      )}

      <nav className="reaction-dock" aria-label="Parti Tepkileri">
        <div className="reaction-dock-inner">
          {REACTION_TYPES.map((rx) => (
            <button
              key={rx.id}
              type="button"
              className="reaction-btn"
              disabled={rxCooldown || !connected}
              onClick={() => handleReaction(rx.id)}
            >
              <span className="emoji">{rx.emoji}</span>
              <span>{rx.label}</span>
            </button>
          ))}
        </div>
      </nav>
    </div>
  );
}
