import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Camera,
  Crown,
  Lock,
  LogOut,
  Smile,
  Trophy,
  UserCog,
} from 'lucide-react';
import {
  DEFAULT_AVATAR,
  GAME_BY_ID,
  HUB_C2S,
  HUB_REACTION_EMOJIS,
  HUB_S2C,
  type AvatarConfig,
  type HubAck,
  type HubRoomSnapshot,
} from '@fun-time/shared';
import {
  AvatarBadge,
  AvatarCustomizer,
  HirsizvarPhoneView,
} from '@fun-time/game-hirsizvar/client';
import { HotPotatoPhoneView } from '@fun-time/game-hot-potato/client';
import { BuzzerPhoneView } from '@fun-time/game-buzzer/client';
import { TabubuPhoneView } from '@fun-time/game-tabubu/client';
import { TombalakPhoneView } from '@fun-time/game-tombalak/client';
import { KnowledgePhoneView } from '@fun-time/game-knowledge-power/client';
import { NightLeaderboardModal } from '../components/NightLeaderboardModal.tsx';
import { PhonePhotoUploadModal } from '../components/PhonePhotoUploadModal.tsx';
import { RemoteHostDrawer } from '../components/RemoteHostDrawer.tsx';
import {
  getHubSocket,
  getOrCreatePlayerId,
  loadPlayerSession,
  savePlayerSession,
  saveRemotePin,
} from '../platform/hubSocket.ts';

export function PhonePlayerPage({ initialRoomCode }: { initialRoomCode?: string }) {
  const [playerId] = useState(() => getOrCreatePlayerId());
  const saved = loadPlayerSession();
  const [roomCodeInput, setRoomCodeInput] = useState(
    (initialRoomCode || saved?.lastRoomCode || '').toUpperCase().slice(0, 6),
  );
  const [name, setName] = useState(saved?.name || '');
  const [avatar, setAvatar] = useState<AvatarConfig>(saved?.avatar || DEFAULT_AVATAR);
  const [room, setRoom] = useState<HubRoomSnapshot | null>(null);
  const [joined, setJoined] = useState(false);
  const [hostPin, setHostPin] = useState('');
  const prevRemoteHostRef = useRef<boolean | null>(null);
  const [pinInput, setPinInput] = useState('');
  const [pinOpen, setPinOpen] = useState(false);
  const [avatarOpen, setAvatarOpen] = useState(false);
  const [photoOpen, setPhotoOpen] = useState(false);
  const [reactOpen, setReactOpen] = useState(false);
  const [remoteOpen, setRemoteOpen] = useState(false);
  const [leaderboardOpen, setLeaderboardOpen] = useState(false);
  const [joining, setJoining] = useState(false);
  const [error, setError] = useState('');
  const [toast, setToast] = useState('');

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast((prev) => (prev === msg ? '' : prev)), 3000);
  }, []);

  useEffect(() => {
    const socket = getHubSocket();

    const tryAutoRejoin = () => {
      const code = (initialRoomCode || loadPlayerSession()?.lastRoomCode || '').toUpperCase();
      const s = loadPlayerSession();
      if (code && s?.name) {
        socket.emit(
          HUB_C2S.JOIN_ROOM,
          { roomCode: code, playerId, name: s.name, avatar: s.avatar },
          (res: HubAck<{ roomCode: string; hostPin?: string; isRemoteHost?: boolean }>) => {
            if (res.ok && res.data) {
              setJoined(true);
              if (res.data.isRemoteHost && res.data.hostPin) {
                setHostPin(res.data.hostPin);
                saveRemotePin(res.data.hostPin);
              } else {
                setHostPin('');
                saveRemotePin('');
                setRemoteOpen(false);
              }
            }
          },
        );
      }
    };

    const onState = (next: HubRoomSnapshot) => {
      setRoom(next);
      const nextMe = next.players.find((p) => p.playerId === playerId);
      const nextIsRemote = Boolean(nextMe?.isRemoteHost);
      if (nextIsRemote && next.hostPin) {
        setHostPin(next.hostPin);
        saveRemotePin(next.hostPin);
      } else {
        setHostPin('');
        saveRemotePin('');
        setRemoteOpen(false);
      }
      if (prevRemoteHostRef.current === false && nextIsRemote) {
        showToast('👑 Kumanda yetkisi verildi!');
      } else if (prevRemoteHostRef.current === true && !nextIsRemote) {
        showToast('🔒 Kumanda yetkiniz kaldırıldı.');
      }
      prevRemoteHostRef.current = nextIsRemote;
    };
    const onKicked = (p: { message?: string }) => {
      setJoined(false);
      setRoom(null);
      setHostPin('');
      saveRemotePin('');
      setRemoteOpen(false);
      prevRemoteHostRef.current = null;
      setError(p?.message || 'Odadan çıkarıldınız.');
    };

    if (socket.connected && initialRoomCode && saved?.name) {
      tryAutoRejoin();
    }
    socket.on('connect', tryAutoRejoin);
    socket.on(HUB_S2C.STATE, onState);
    socket.on(HUB_S2C.KICKED, onKicked);

    return () => {
      socket.off('connect', tryAutoRejoin);
      socket.off(HUB_S2C.STATE, onState);
      socket.off(HUB_S2C.KICKED, onKicked);
    };
  }, [initialRoomCode, playerId, showToast]);

  const handleJoin = (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    const code = roomCodeInput.trim().toUpperCase();
    const cleanName = name.trim();
    if (code.length < 3) {
      setError('Geçerli bir oda kodu girin.');
      return;
    }
    if (cleanName.length < 2) {
      setError('Adınız en az 2 karakter olmalı.');
      return;
    }
    setJoining(true);
    getHubSocket().emit(
      HUB_C2S.JOIN_ROOM,
      { roomCode: code, playerId, name: cleanName, avatar },
      (res: HubAck<{ roomCode: string; hostPin?: string; isRemoteHost?: boolean }>) => {
        setJoining(false);
        if (!res.ok || !res.data) {
          setError(res.error || 'Odaya katılınamadı.');
          return;
        }
        savePlayerSession({ playerId, name: cleanName, avatar, lastRoomCode: res.data.roomCode });
        window.history.replaceState(null, '', `/play?room=${res.data.roomCode}`);
        if (res.data.isRemoteHost && res.data.hostPin) {
          setHostPin(res.data.hostPin);
          saveRemotePin(res.data.hostPin);
        } else {
          setHostPin('');
          saveRemotePin('');
          setRemoteOpen(false);
        }
        prevRemoteHostRef.current = Boolean(res.data.isRemoteHost);
        setJoined(true);
        window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
      },
    );
  };

  const handleUpdateAvatar = (next: AvatarConfig) => {
    setAvatar(next);
    savePlayerSession({ playerId, name, avatar: next, lastRoomCode: room?.roomCode });
    if (joined) {
      getHubSocket().emit(HUB_C2S.UPDATE_PROFILE, { avatar: next });
    }
  };

  const handleAuthPin = (e: React.FormEvent) => {
    e.preventDefault();
    getHubSocket().emit(HUB_C2S.AUTH_HOST_PIN, { pin: pinInput.trim() }, (res: HubAck<{ hostPin: string }>) => {
      if (!res.ok || !res.data) {
        showToast(res.error || 'Hatalı PIN.');
        return;
      }
      prevRemoteHostRef.current = true;
      setHostPin(res.data.hostPin);
      saveRemotePin(res.data.hostPin);
      setPinInput('');
      setPinOpen(false);
      showToast('👑 Kumanda yetkisi aktif!');
    });
  };

  const handleSendReaction = (id: string, emoji: string) => {
    getHubSocket().emit(HUB_C2S.SEND_REACTION, { id, emoji });
    setReactOpen(false);
  };

  const handleLeave = () => {
    getHubSocket().emit(HUB_C2S.LEAVE_ROOM);
    setJoined(false);
    setRoom(null);
    setHostPin('');
    saveRemotePin('');
    setRemoteOpen(false);
    prevRemoteHostRef.current = null;
  };

  const me = room?.players.find((p) => p.playerId === playerId);
  const isRemoteHost = Boolean(me?.isRemoteHost);
  const activeHostPin = isRemoteHost ? (room?.hostPin || hostPin || undefined) : undefined;

  // Step 1: Join Form with 3D/2D Avatar Customizer
  if (!joined || !room) {
    return (
      <div className="min-h-screen px-4 py-6 flex items-center justify-center">
        <div className="ft-glass w-full max-w-md space-y-5 rounded-3xl p-5">
          <div className="text-center space-y-1">
            <h1 className="text-3xl font-black text-white">
              Fun-<span className="text-amber-300">Time</span>
            </h1>
            <p className="text-xs font-semibold text-slate-300">
              1 kez katıl, avatarını oluştur; tüm oyunlarda hazır ol!
            </p>
          </div>

          <form onSubmit={handleJoin} className="space-y-4">
            <div className="grid grid-cols-5 gap-2">
              <div className="col-span-2">
                <label className="mb-1 block text-[11px] font-extrabold text-amber-200 uppercase">Oda</label>
                <input
                  type="text"
                  maxLength={6}
                  placeholder="ABCD"
                  value={roomCodeInput}
                  onChange={(e) => setRoomCodeInput(e.target.value.toUpperCase())}
                  className="w-full rounded-2xl border border-white/20 bg-slate-950/70 px-3 py-2.5 text-center font-mono text-lg font-black tracking-widest text-amber-300 outline-none focus:border-amber-300"
                />
              </div>
              <div className="col-span-3">
                <label className="mb-1 block text-[11px] font-extrabold text-slate-300 uppercase">İsmin</label>
                <input
                  type="text"
                  maxLength={22}
                  placeholder="Örn. Ayşe"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="w-full rounded-2xl border border-white/20 bg-slate-950/70 px-3.5 py-2.5 text-base font-bold text-white outline-none focus:border-amber-300"
                />
              </div>
            </div>

            <div className="ft-scope-hirsizvar rounded-2xl border border-white/10 bg-slate-950/40 p-3">
              <div className="mb-2 text-center text-[11px] font-extrabold text-amber-200 uppercase">
                Ortak 3D Avatarın
              </div>
              <AvatarCustomizer
                value={avatar}
                onChange={handleUpdateAvatar}
                roomCode={roomCodeInput.trim().toUpperCase()}
                playerName={name.trim() || 'Misafir'}
              />
            </div>

            {error && (
              <div className="rounded-xl border border-rose-400/50 bg-rose-950/80 px-3.5 py-2.5 text-center text-xs font-extrabold text-rose-100">
                <Lock className="mr-1 inline h-3.5 w-3.5" /> {error}
              </div>
            )}

            <button
              type="submit"
              disabled={joining}
              className="w-full rounded-2xl bg-gradient-to-r from-amber-400 to-rose-500 py-3.5 text-base font-black text-slate-950 shadow-xl disabled:opacity-50"
            >
              {joining ? 'Katılınıyor...' : 'Partiye Katıl!'}
            </button>
          </form>
        </div>
      </div>
    );
  }

  // Active Game Switcher + Compact Floating Party Tray
  const renderGamePhone = () => {
    if (!room.activeGame) return null;
    if (room.activeGame === 'hirsizvar') {
      return (
        <HirsizvarPhoneView
          roomCode={room.roomCode}
          playerId={playerId}
          playerName={name}
          playerAvatar={avatar}
          hostPin={activeHostPin}
        />
      );
    }
    if (room.activeGame === 'hot-potato') {
      return (
        <HotPotatoPhoneView
          roomCode={room.roomCode}
          playerId={playerId}
          hostPin={activeHostPin}
        />
      );
    }
    if (room.activeGame === 'buzzer') {
      return (
        <BuzzerPhoneView
          roomCode={room.roomCode}
          playerId={playerId}
          hostPin={activeHostPin}
        />
      );
    }
    if (room.activeGame === 'tabubu') {
      return (
        <TabubuPhoneView
          roomCode={room.roomCode}
          playerId={playerId}
          hostPin={activeHostPin}
          isRemoteHost={isRemoteHost}
          onOpenPhoto={() => setPhotoOpen(true)}
        />
      );
    }
    if (room.activeGame === 'knowledge-power') {
      return (
        <KnowledgePhoneView
          roomCode={room.roomCode}
          playerId={playerId}
          hostPin={activeHostPin}
          isRemoteHost={isRemoteHost}
          onApplyToHubAvatar={(photoDataUrl) => handleUpdateAvatar({ ...avatar, photoDataUrl })}
        />
      );
    }
    return (
      <TombalakPhoneView
        roomCode={room.roomCode}
        playerId={playerId}
        playerName={name}
        hostPin={activeHostPin}
        isRemoteHost={isRemoteHost}
      />
    );
  };

  return (
    <div className="relative min-h-screen w-full">
      {room.activeGame ? (
        renderGamePhone()
      ) : (
        /* Step 2: Persistent Hub Lobby (Phone View) */
        <div className="mx-auto max-w-md space-y-4 px-4 py-5 pb-24">
          <div className="ft-glass flex items-center justify-between rounded-3xl p-4">
            <div className="flex items-center gap-3">
              <AvatarBadge avatar={avatar} size={46} />
              <div>
                <div className="flex items-center gap-1.5 text-lg font-black text-white">
                  {name}
                  {isRemoteHost && <Crown className="h-4 w-4 text-amber-300" />}
                </div>
                <div className="font-mono text-xs font-bold text-amber-300">
                  ODA: {room.roomCode} · {room.players.length} Kişi
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={handleLeave}
              className="rounded-xl bg-white/10 p-2 text-slate-300"
              title="Odadan ayrıl"
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>

          <div className="ft-glass rounded-3xl p-5 text-center space-y-2">
            <div className="text-3xl">🎉</div>
            <h2 className="text-xl font-black text-white">Lobidesin!</h2>
            <p className="text-xs font-semibold text-slate-300">
              TV ekranından (veya Parti Kumandasından) oyun başlatıldığında otomatik olarak geçeceksin.
            </p>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={() => setAvatarOpen(true)}
              className="ft-glass-soft flex flex-col items-center gap-1 rounded-2xl p-3.5 text-xs font-extrabold text-white"
            >
              <UserCog className="h-5 w-5 text-amber-300" /> Avatar Düzenle
            </button>
            <button
              type="button"
              onClick={() => setPhotoOpen(true)}
              className="ft-glass-soft flex flex-col items-center gap-1 rounded-2xl p-3.5 text-xs font-extrabold text-white"
            >
              <Camera className="h-5 w-5 text-rose-300" /> Fotoğraf Gönder
            </button>
            <button
              type="button"
              onClick={() => setLeaderboardOpen(true)}
              className="ft-glass-soft flex flex-col items-center gap-1 rounded-2xl p-3.5 text-xs font-extrabold text-white"
            >
              <Trophy className="h-5 w-5 text-emerald-300" /> Gece Skoru
            </button>
            <button
              type="button"
              onClick={() => (isRemoteHost ? setRemoteOpen(true) : setPinOpen(true))}
              className={`flex flex-col items-center gap-1 rounded-2xl p-3.5 text-xs font-extrabold ${
                isRemoteHost
                  ? 'border border-amber-300/60 bg-amber-400/20 text-amber-200'
                  : 'ft-glass-soft text-slate-200'
              }`}
            >
              <Crown className="h-5 w-5 text-amber-300" /> {isRemoteHost ? 'Parti Kumandası' : 'Kumanda Ol (PIN)'}
            </button>
          </div>

          <div className="ft-glass rounded-3xl p-4 space-y-2.5">
            <div className="text-xs font-extrabold text-amber-300 uppercase">TV’ye Canlı Tepki Gönder</div>
            <div className="grid grid-cols-4 gap-2">
              {HUB_REACTION_EMOJIS.map((rx) => (
                <button
                  key={rx.id}
                  type="button"
                  onClick={() => handleSendReaction(rx.id, rx.emoji)}
                  className="flex flex-col items-center rounded-2xl bg-white/10 py-2.5 text-2xl active:scale-95"
                >
                  <span>{rx.emoji}</span>
                  <span className="mt-0.5 text-[10px] font-bold text-slate-300">{rx.label}</span>
                </button>
              ))}
            </div>
          </div>

          <div className="ft-glass rounded-3xl p-4 space-y-2">
            <div className="text-xs font-extrabold text-slate-300 uppercase">Bu Gecenin Oyunları</div>
            <div className="flex flex-wrap gap-1.5">
              {Object.values(GAME_BY_ID).map((g) => (
                <span key={g.id} className="rounded-full bg-white/10 px-2.5 py-1 text-xs font-bold text-white">
                  {g.emoji} {g.title}
                </span>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Floating Compact Phone Party Tray (hidden in Tombalak where reaction/photo/host controls already sit at bottom) */}
      {room.activeGame !== 'tombalak' && (
        <div className="fixed bottom-2.5 right-2.5 z-[125] flex items-center gap-1.5">
          {reactOpen && (
            <div className="flex items-center gap-1 rounded-full border border-white/20 bg-slate-950/92 px-2 py-1 shadow-2xl backdrop-blur-lg">
              {HUB_REACTION_EMOJIS.slice(0, 6).map((rx) => (
                <button
                  key={rx.id}
                  type="button"
                  onClick={() => handleSendReaction(rx.id, rx.emoji)}
                  className="rounded-full p-1 text-xl active:scale-90"
                >
                  {rx.emoji}
                </button>
              ))}
            </div>
          )}
          <button
            type="button"
            onClick={() => setReactOpen((v) => !v)}
            className="flex h-10 w-10 items-center justify-center rounded-full border border-white/20 bg-slate-950/88 text-amber-300 shadow-2xl backdrop-blur-lg"
            title="Canlı Emoji"
          >
            <Smile className="h-4.5 w-4.5" />
          </button>
          <button
            type="button"
            onClick={() => setPhotoOpen(true)}
            className="flex h-10 w-10 items-center justify-center rounded-full border border-white/20 bg-slate-950/88 text-rose-300 shadow-2xl backdrop-blur-lg"
            title="Fotoğraf Gönder"
          >
            <Camera className="h-4.5 w-4.5" />
          </button>
          {isRemoteHost && (
            <button
              type="button"
              onClick={() => setRemoteOpen(true)}
              className="flex h-10 w-10 items-center justify-center rounded-full border border-amber-300/60 bg-amber-400 text-slate-950 shadow-2xl"
              title="Parti Kumandası"
            >
              <Crown className="h-4.5 w-4.5" />
            </button>
          )}
        </div>
      )}

      {toast && (
        <div className="pointer-events-none fixed left-1/2 top-4 z-[160] -translate-x-1/2 rounded-full bg-slate-950/92 px-4 py-2 text-xs font-extrabold text-amber-200 shadow-xl">
          {toast}
        </div>
      )}

      {/* Avatar Editor Modal */}
      {avatarOpen && (
        <div className="fixed inset-0 z-[140] flex items-center justify-center bg-slate-950/80 p-4 backdrop-blur-sm">
          <div className="ft-glass ft-scope-hirsizvar w-full max-w-sm space-y-3 rounded-3xl p-4">
            <AvatarCustomizer
              value={avatar}
              onChange={handleUpdateAvatar}
              roomCode={room.roomCode}
              playerName={name.trim() || 'Misafir'}
            />
            <button
              type="button"
              onClick={() => setAvatarOpen(false)}
              className="w-full rounded-2xl bg-amber-400 py-2.5 text-sm font-black text-slate-950"
            >
              Tamam
            </button>
          </div>
        </div>
      )}

      {/* Host PIN Modal */}
      {pinOpen && (
        <div className="fixed inset-0 z-[140] flex items-center justify-center bg-slate-950/80 p-4 backdrop-blur-sm">
          <form onSubmit={handleAuthPin} className="ft-glass w-full max-w-xs space-y-4 rounded-3xl p-5 text-center">
            <Crown className="mx-auto h-8 w-8 text-amber-300" />
            <h3 className="text-lg font-black text-white">Host PIN Gir</h3>
            <p className="text-xs text-slate-300">TV ekranındaki 4 haneli Host PIN kodunu girin.</p>
            <input
              type="text"
              inputMode="numeric"
              maxLength={4}
              placeholder="0000"
              value={pinInput}
              onChange={(e) => setPinInput(e.target.value.replace(/\D/g, '').slice(0, 4))}
              className="w-full rounded-2xl border border-amber-300/40 bg-slate-950/70 py-3 text-center font-mono text-2xl font-black tracking-[0.4em] text-amber-300 outline-none"
            />
            <div className="flex gap-2">
              <button type="button" onClick={() => setPinOpen(false)} className="flex-1 rounded-2xl bg-white/10 py-2.5 text-xs font-bold text-white">
                İptal
              </button>
              <button type="submit" className="flex-1 rounded-2xl bg-amber-400 py-2.5 text-xs font-black text-slate-950">
                Doğrula
              </button>
            </div>
          </form>
        </div>
      )}

      <PhonePhotoUploadModal
        open={photoOpen}
        roomCode={room.roomCode}
        playerId={playerId}
        playerName={name}
        onClose={() => setPhotoOpen(false)}
        onUploaded={() => showToast('📸 Fotoğraf TV duvarına gönderildi!')}
      />

      <NightLeaderboardModal
        open={leaderboardOpen}
        leaderboard={room.nightLeaderboard}
        history={room.gameHistory}
        isHost={isRemoteHost}
        onResetScores={() => getHubSocket().emit(HUB_C2S.RESET_SCORES)}
        onOpenCeremony={() => getHubSocket().emit(HUB_C2S.OPEN_CEREMONY)}
        onClose={() => setLeaderboardOpen(false)}
      />

      <RemoteHostDrawer
        open={remoteOpen && isRemoteHost}
        room={room}
        onClose={() => setRemoteOpen(false)}
        onLaunchGame={(gameId) => getHubSocket().emit(HUB_C2S.LAUNCH_GAME, { gameId })}
        onReturnToLobby={() => getHubSocket().emit(HUB_C2S.RETURN_TO_LOBBY)}
        onToggleNewYear={() => getHubSocket().emit(HUB_C2S.TOGGLE_NEW_YEAR)}
        onMidnightTest={() => getHubSocket().emit(HUB_C2S.TRIGGER_MIDNIGHT_TEST)}
        onRadioCommand={(cmd) => getHubSocket().emit(HUB_C2S.RADIO_COMMAND, cmd)}
        onOpenCeremony={() => getHubSocket().emit(HUB_C2S.OPEN_CEREMONY)}
      />
    </div>
  );
}
