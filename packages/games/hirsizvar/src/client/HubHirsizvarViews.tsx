import { useCallback, useEffect, useRef, useState } from 'react';
import { io, type Socket } from 'socket.io-client';
import { ROLES, SURPRISE_EVENTS, type VoicePresetId } from '../shared/constants.ts';
import type {
  AckResult,
  AvatarConfig,
  DefenseVerdict,
  DisplayStateSnapshot,
  GameEventEffect,
  GameStateSnapshot,
} from '../shared/types.ts';
import { soundEngine } from './audio/soundEngine.ts';
import { voiceAnnouncer } from './audio/voiceAnnouncer.ts';
import { DisplayView } from './components/DisplayView.tsx';
import { GameView } from './components/GameView.tsx';
import { LobbyView } from './components/LobbyView.tsx';
import { PhaseBannerOverlay, type CinematicBanner } from './components/PhaseBannerOverlay.tsx';
import { RulesModal } from './components/RulesModal.tsx';
import { SimulationDrawer } from './components/SimulationDrawer.tsx';
import { VillageStage3D, type GhostBooEvent, type StageEffectEvent } from './three/VillageStage3D.tsx';
import './index.css';

export interface HirsizvarViewProps {
  roomCode: string;
  hostPin?: string;
  onDuckAudio?: (active: boolean) => void;
  onReturnToHub?: () => void;
}

export interface HirsizvarPhoneProps extends HirsizvarViewProps {
  playerId: string;
  playerName: string;
  playerAvatar: AvatarConfig;
  hostPin?: string;
}

interface ToastItem {
  id: number;
  message: string;
  kind: 'info' | 'success' | 'warning' | 'error';
}

export function HirsizvarTvView({ roomCode, hostPin, onDuckAudio, onReturnToHub }: HirsizvarViewProps) {
  const socketRef = useRef<Socket | null>(null);
  const [displaySnap, setDisplaySnap] = useState<DisplayStateSnapshot | null>(null);
  const [connected, setConnected] = useState(false);
  const [rulesOpen, setRulesOpen] = useState(false);
  const [muted, setMuted] = useState(() => soundEngine.isSfxMuted());
  const [musicMuted, setMusicMuted] = useState(() => soundEngine.isMusicMuted());
  const [audioUnlocked, setAudioUnlocked] = useState(() => soundEngine.isUnlocked());
  const [voiceEnabled, setVoiceEnabled] = useState(() => voiceAnnouncer.isEnabled());
  const [voiceSpeaking, setVoiceSpeaking] = useState(() => voiceAnnouncer.isBusy());
  const [voicePresets] = useState(() => voiceAnnouncer.getPresets());
  const [selectedVoicePresetId, setSelectedVoicePresetId] = useState<VoicePresetId>(() => voiceAnnouncer.getSelectedPresetId());
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [banner, setBanner] = useState<CinematicBanner | null>(null);
  const [effectEvent, setEffectEvent] = useState<StageEffectEvent | null>(null);
  const [ghostBooEvent, setGhostBooEvent] = useState<GhostBooEvent | null>(null);
  const [oraclePulseId, setOraclePulseId] = useState(0);

  const seqRef = useRef(0);
  const lastPhaseRef = useRef<string | null>(null);
  const lastAnnouncedKeyRef = useRef('');
  const lastOracleRef = useRef('');
  const lastPaperRef = useRef('');

  const pushToast = useCallback((message: string, kind: ToastItem['kind'] = 'info') => {
    const id = ++seqRef.current;
    setToasts((prev) => [...prev.slice(-3), { id, message, kind }]);
    window.setTimeout(() => setToasts((prev) => prev.filter((t) => t.id !== id)), 4200);
  }, []);

  const showBanner = useCallback((b: Omit<CinematicBanner, 'id'>) => {
    const id = ++seqRef.current;
    setBanner({ ...b, id });
    window.setTimeout(() => setBanner((prev) => (prev?.id === id ? null : prev)), 3200);
  }, []);

  useEffect(() => {
    soundEngine.setSessionActive(true);
    voiceAnnouncer.setRoleDefault(true);
    voiceAnnouncer.setDuckListener(onDuckAudio ?? null);
    const unsub = voiceAnnouncer.subscribe(() => {
      setVoiceEnabled(voiceAnnouncer.isEnabled());
      setVoiceSpeaking(voiceAnnouncer.isBusy());
      setSelectedVoicePresetId(voiceAnnouncer.getSelectedPresetId());
      socketRef.current?.emit('display:speech_status', {
        speaking: voiceAnnouncer.isBusy(),
        voiceEnabled: voiceAnnouncer.isEnabled(),
      });
    });

    const socket = io('/game/hirsizvar', {
      auth: { roomCode, mode: 'tv', pin: hostPin },
      reconnection: true,
    });
    socketRef.current = socket;

    const attach = () => {
      setConnected(true);
      socket.emit('display:attach', { roomCode, pin: hostPin }, (res: AckResult) => {
        if (!res.ok) pushToast(res.error || 'Odaya bağlanılamadı.', 'error');
        socket.emit('display:speech_status', {
          speaking: voiceAnnouncer.isBusy(),
          voiceEnabled: voiceAnnouncer.isEnabled(),
        });
      });
    };

    if (socket.connected) attach();
    socket.on('connect', attach);
    socket.on('disconnect', () => setConnected(false));
    socket.on('display:state', (snap: DisplayStateSnapshot) => setDisplaySnap(snap));
    socket.on('game:toast', (p: { message: string; kind?: ToastItem['kind'] }) => pushToast(p.message, p.kind ?? 'info'));
    socket.on('game:effect', (p: { effect: GameEventEffect }) => {
      setEffectEvent({ id: ++seqRef.current, effect: p.effect });
      if (p.effect === 'kill') soundEngine.play('kill');
      else if (p.effect === 'mayor') soundEngine.play('mayor');
      else if (p.effect === 'saved') soundEngine.play('saved');
      else if (p.effect === 'blocked') soundEngine.play('blocked');
      else if (p.effect === 'fireworks' || p.effect === 'jester_win') soundEngine.play(p.effect);
      else if (p.effect === 'night_fall') soundEngine.play('night_fall');
      else if (p.effect === 'dawn') soundEngine.play('dawn');
      else if (p.effect === 'ghost_boo') soundEngine.play('ghost_boo');
    });
    socket.on('game:ghost_boo', (p: { playerId: string }) => {
      setGhostBooEvent({ id: ++seqRef.current, playerId: p.playerId });
    });

    return () => {
      unsub();
      soundEngine.setSessionActive(false);
      voiceAnnouncer.cancel();
      voiceAnnouncer.setDuckListener(null);
      socket.disconnect();
      socketRef.current = null;
    };
  }, [roomCode, hostPin, onDuckAudio, pushToast]);

  const activePhase = displaySnap?.phase ?? 'lobby';
  const activeWinner = displaySnap?.winner ?? null;
  const activeRound = displaySnap?.round ?? 0;

  useEffect(() => {
    soundEngine.setPhaseMusic(activePhase, activeWinner);
    if (lastPhaseRef.current === activePhase) return;
    const prev = lastPhaseRef.current;
    lastPhaseRef.current = activePhase;
    if (!prev || !displaySnap) return;

    if (activePhase === 'night') showBanner({ emoji: '🌙', title: 'Gece Çöküyor', subtitle: 'Herkes telefonunu eline alsın!', tone: 'night' });
    else if (activePhase === 'morning_report') showBanner({ emoji: '🌅', title: 'Gün Doğuyor', subtitle: 'Sabah uyanışı başladı...', tone: 'dawn' });
    else if (activePhase === 'day_voting') showBanner({ emoji: '⚖️', title: 'Oylama Başladı!', subtitle: 'Şüphelinizi seçin!', tone: 'danger' });
    else if (activePhase === 'day_defense') showBanner({ emoji: '⚖️', title: 'Sanık Kürsüsü!', subtitle: 'Son savunma için 15 saniye!', tone: 'mayor' });
    else if (activePhase === 'game_over') showBanner({ emoji: '🎆', title: 'Oyun Sona Erdi!', subtitle: 'Yeni yılınız kutlu olsun!', tone: 'gold' });

    const key = `${displaySnap.roomCode}:${activeRound}:${activePhase}`;
    if (lastAnnouncedKeyRef.current === key) return;
    lastAnnouncedKeyRef.current = key;

    const surpriseNote = displaySnap.activeSurpriseEvent ? ` ${SURPRISE_EVENTS[displaySnap.activeSurpriseEvent].announcement}` : '';
    if (activePhase === 'role_reveal') {
      voiceAnnouncer.speak('Roller telefonlara dağıtıldı. Lütfen gizlice rolünüzü kontrol edin ve hazır olun.');
    } else if (activePhase === 'night') {
      voiceAnnouncer.speak(`Gece çöktü, köy uyuyor. Herkes telefonunu eline alıp gizli gece seçimini yapsın.${surpriseNote}`);
    } else if (activePhase === 'morning_report' && displaySnap.morningReport) {
      const mr = displaySnap.morningReport;
      if (mr.killedPlayerName) {
        const rolePart = mr.roleHiddenByFog ? 'Sis yüzünden rolü belirlenemedi.' : mr.killedPlayerRole ? `Rolü ${ROLES[mr.killedPlayerRole].name} idi.` : '';
        const willPart = mr.killedPlayerLastWill ? ` Son sözü şöyle: ${mr.killedPlayerLastWill}` : '';
        const darePart = mr.eliminationDare ? ` Veda görevi: ${mr.eliminationDare}` : '';
        voiceAnnouncer.speak(`Gün doğdu. Maalesef ${mr.killedPlayerName} bu gece öldürüldü. ${rolePart}${willPart}${darePart}`);
      } else if (mr.savedByDoctor) {
        voiceAnnouncer.speak('Gün doğdu! Mucize eseri kimse ölmedi, doktor bir hayat kurtardı.');
      } else {
        voiceAnnouncer.speak('Gün doğdu! Sakin bir gece geçti, kimse ölmedi.');
      }
    } else if (activePhase === 'day_discussion') {
      const silencePart = displaySnap.silencedPlayerName ? ` Dikkat! Sessizlik laneti ${displaySnap.silencedPlayerName} üzerine düştü.` : '';
      voiceAnnouncer.speak(`Tartışma zamanı başladı. Şüphelilerinizi konuşun.${silencePart}`);
    } else if (activePhase === 'day_voting') {
      voiceAnnouncer.speak(displaySnap.hiddenLiveVotes ? 'Oylama başladı! Kar fırtınası yüzünden oy sayıları gizli tutulacak.' : 'Oylama başladı! Telefonlarınızdan oy kullanın.');
    } else if (activePhase === 'day_defense' && displaySnap.defenseState) {
      voiceAnnouncer.speak(`Sanık kürsüsü! ${displaySnap.defenseState.accusedPlayerName}, son savunman için on beş saniyen var!`);
    } else if (activePhase === 'vote_result' && displaySnap.voteResult) {
      const vr = displaySnap.voteResult;
      if (vr.pardoned) voiceAnnouncer.speak(`İnanılmaz! ${vr.pardonedPlayerName} savunmasıyla affedildi!`);
      else if (vr.eliminatedPlayerName) {
        const rolePart = vr.eliminatedPlayerRole ? `Rolü ${ROLES[vr.eliminatedPlayerRole].name} idi.` : '';
        voiceAnnouncer.speak(`Oylama sonuçlandı. ${vr.eliminatedPlayerName} asıldı. ${rolePart}`);
      } else voiceAnnouncer.speak('Kimse asılmadı.');
    } else if (activePhase === 'game_over' && displaySnap.winReason) {
      voiceAnnouncer.speak(`Oyun sona erdi! ${displaySnap.winReason}`);
    }
  }, [activePhase, activeRound, displaySnap, showBanner]);

  useEffect(() => {
    const oc = displaySnap?.oracleComment;
    if (!oc || lastOracleRef.current === oc.id) return;
    lastOracleRef.current = oc.id;
    setOraclePulseId((v) => v + 1);
    showBanner({ emoji: '🔮', title: 'AI Köy Kahini Konuştu!', subtitle: oc.text, tone: 'oracle' });
    voiceAnnouncer.speak(`Köy kahini fısıldıyor: ${oc.text}`);
  }, [displaySnap?.oracleComment, showBanner]);

  useEffect(() => {
    if (!displaySnap?.newspaper || displaySnap.phase !== 'game_over') return;
    const key = `${displaySnap.roomCode}:${displaySnap.round}:${displaySnap.newspaper.headline}`;
    if (lastPaperRef.current === key) return;
    lastPaperRef.current = key;
    voiceAnnouncer.speak(`Son dakika! Köy Gazetesi çıktı! Manşet: ${displaySnap.newspaper.headline}.`);
  }, [displaySnap]);

  const emitAck = (event: string, payload?: unknown) => {
    const s = socketRef.current;
    if (!s) return;
    const cb = (res: AckResult) => {
      if (!res?.ok && res?.error) pushToast(res.error, 'error');
    };
    if (payload !== undefined) s.emit(event, payload, cb);
    else s.emit(event, cb);
  };

  return (
    <div className="ft-scope-hirsizvar fixed inset-0 overflow-auto">
      <div className="relative min-h-screen w-full overflow-x-hidden">
        <VillageStage3D
          phase={activePhase}
          players={displaySnap?.players ?? []}
          winner={activeWinner}
          surpriseEvent={displaySnap?.activeSurpriseEvent ?? null}
          mostAccusedPlayerId={displaySnap?.mostAccusedPlayerId ?? null}
          defenseAccusedPlayerId={displaySnap?.defenseState?.accusedPlayerId ?? null}
          silencedPlayerId={displaySnap?.silencedPlayerId ?? null}
          focusPlayerId={
            activePhase === 'morning_report'
              ? (displaySnap?.morningReport?.killedPlayerId ?? null)
              : activePhase === 'vote_result'
                ? (displaySnap?.voteResult?.eliminatedPlayerId ?? null)
                : null
          }
          oraclePulseId={oraclePulseId}
          ghostBooEvent={ghostBooEvent}
          effectEvent={effectEvent}
        />
        <div className="scene-vignette pointer-events-none fixed inset-0 z-[1]" aria-hidden="true" />
        <PhaseBannerOverlay banner={banner} />

        {!connected && (
          <div className="fixed left-1/2 top-2 z-50 -translate-x-1/2 rounded-full bg-red-600/90 px-3 py-1 text-xs font-bold text-white shadow-lg">
            Bağlantı koptu, yeniden bağlanılıyor...
          </div>
        )}

        <div className="pointer-events-none fixed left-1/2 top-16 z-50 flex w-[92vw] max-w-md -translate-x-1/2 flex-col gap-2">
          {toasts.map((t) => (
            <div
              key={t.id}
              className={`rounded-2xl border px-4 py-2.5 text-center text-sm font-bold shadow-xl backdrop-blur-md ${
                t.kind === 'error'
                  ? 'border-red-400/50 bg-red-950/90 text-red-100'
                  : t.kind === 'warning'
                    ? 'border-amber-400/50 bg-amber-950/90 text-amber-100'
                    : 'border-sky-400/40 bg-slate-950/90 text-white'
              }`}
            >
              {t.message}
            </div>
          ))}
        </div>

        {displaySnap && (
          <DisplayView
            snapshot={displaySnap}
            embeddedInHub
            muted={muted}
            musicMuted={musicMuted}
            audioUnlocked={audioUnlocked}
            voiceEnabled={voiceEnabled}
            voiceSpeaking={voiceSpeaking}
            voicePresets={voicePresets}
            selectedVoicePresetId={selectedVoicePresetId}
            onUnlockAudio={() => {
              soundEngine.unlock();
              setAudioUnlocked(true);
            }}
            onToggleMute={() => setMuted(soundEngine.toggleSfx())}
            onToggleMusic={() => setMusicMuted(soundEngine.toggleMusic())}
            onToggleVoice={() => setVoiceEnabled(voiceAnnouncer.toggleEnabled())}
            onSelectVoicePreset={(id) => voiceAnnouncer.setPresetId(id)}
            onTestVoice={() => voiceAnnouncer.speak('Hoş geldiniz! Hırsız Var yılbaşı köyünde ses sistemi hazır.', { force: true })}
            onToggleSurpriseEvents={(enabled) => emitAck('lobby:set_surprise_events', { enabled })}
            onNewYearMidnight={() => setEffectEvent({ id: ++seqRef.current, effect: 'fireworks' })}
            onAskOracle={() => emitAck('ai:ask_oracle')}
            onRegenerateNewspaper={() => emitAck('ai:regenerate_newspaper')}
            onOpenRules={() => setRulesOpen(true)}
            onCreateNewRoom={() => onReturnToHub?.()}
            onStartGame={() => emitAck('game:start')}
            onStartSim8={(autoStart) => emitAck('display:start_sim_8', { autoStart })}
            onClearBots={() => emitAck('lobby:clear_bots')}
            onExtendTimer={(seconds) => emitAck('game:extend_timer', { seconds })}
            onSkipPhase={() => emitAck('game:skip_phase')}
            onResetLobby={() => emitAck('game:reset_lobby')}
            onSetSimSpeed={(speed) => emitAck('sim:set_speed', { speed })}
            onSetSimReveal={(revealAll) => emitAck('sim:set_reveal', { revealAll })}
            onRunBotsNow={() => emitAck('sim:run_bots_now')}
          />
        )}

        <RulesModal open={rulesOpen} onClose={() => setRulesOpen(false)} />
      </div>
    </div>
  );
}

export function HirsizvarPhoneView({
  roomCode,
  playerId,
  playerName,
  playerAvatar,
  hostPin,
  onReturnToHub,
}: HirsizvarPhoneProps) {
  const socketRef = useRef<Socket | null>(null);
  const [snapshot, setSnapshot] = useState<GameStateSnapshot | null>(null);
  const [rulesOpen, setRulesOpen] = useState(false);
  const [muted, setMuted] = useState(() => soundEngine.isSfxMuted());
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [effectEvent, setEffectEvent] = useState<StageEffectEvent | null>(null);
  const seqRef = useRef(0);

  const pushToast = useCallback((message: string, kind: ToastItem['kind'] = 'info') => {
    const id = ++seqRef.current;
    setToasts((prev) => [...prev.slice(-2), { id, message, kind }]);
    window.setTimeout(() => setToasts((prev) => prev.filter((t) => t.id !== id)), 3600);
  }, []);

  useEffect(() => {
    const socket = io('/game/hirsizvar', {
      auth: { roomCode, playerId, pin: hostPin, mode: 'player' },
      reconnection: true,
    });
    socketRef.current = socket;

    const join = () => {
      socket.emit('room:join', { roomCode, playerId, name: playerName, avatar: playerAvatar }, (res: AckResult) => {
        if (!res.ok) pushToast(res.error || 'Oyuna bağlanılamadı.', 'error');
      });
    };
    if (socket.connected) join();
    socket.on('connect', join);
    socket.on('game:state', (snap: GameStateSnapshot) => setSnapshot(snap));
    socket.on('game:toast', (p: { message: string; kind?: ToastItem['kind'] }) => pushToast(p.message, p.kind ?? 'info'));
    socket.on('game:effect', (p: { effect: GameEventEffect }) => {
      setEffectEvent({ id: ++seqRef.current, effect: p.effect });
    });

    return () => {
      socket.disconnect();
      socketRef.current = null;
    };
  }, [roomCode, playerId, playerName, playerAvatar, hostPin, pushToast]);

  const emitAck = (event: string, payload?: unknown) => {
    const s = socketRef.current;
    if (!s) return;
    const cb = (res: AckResult) => {
      if (!res?.ok && res?.error) pushToast(res.error, 'error');
    };
    if (payload !== undefined) s.emit(event, payload, cb);
    else s.emit(event, cb);
  };

  return (
    <div className="ft-scope-hirsizvar fixed inset-0 overflow-auto">
      <div className="relative min-h-screen w-full overflow-x-hidden pb-20">
        <VillageStage3D
          phase={snapshot?.phase ?? 'lobby'}
          players={snapshot?.players ?? []}
          winner={snapshot?.winner ?? null}
          surpriseEvent={snapshot?.activeSurpriseEvent ?? null}
          mostAccusedPlayerId={snapshot?.mostAccusedPlayerId ?? null}
          defenseAccusedPlayerId={snapshot?.defenseState?.accusedPlayerId ?? null}
          silencedPlayerId={snapshot?.silencedPlayerId ?? null}
          effectEvent={effectEvent}
        />
        <div className="scene-vignette pointer-events-none fixed inset-0 z-[1]" aria-hidden="true" />

        <div className="pointer-events-none fixed left-1/2 top-14 z-50 flex w-[92vw] max-w-sm -translate-x-1/2 flex-col gap-2">
          {toasts.map((t) => (
            <div key={t.id} className="rounded-xl border border-white/20 bg-slate-950/90 px-3 py-2 text-center text-xs font-bold text-white shadow-lg">
              {t.message}
            </div>
          ))}
        </div>

        {!snapshot ? (
          <div className="relative z-10 flex min-h-screen items-center justify-center p-6 text-center text-white">
            <div className="glass-panel rounded-3xl p-6">
              <div className="text-3xl mb-2">🐺</div>
              <div className="font-bold">Hırsız Var köyüne bağlanılıyor...</div>
            </div>
          </div>
        ) : snapshot.phase === 'lobby' ? (
          <LobbyView
            snapshot={snapshot}
            myAvatar={playerAvatar}
            muted={muted}
            onToggleMute={() => setMuted(soundEngine.toggleSfx())}
            onOpenRules={() => setRulesOpen(true)}
            onUpdateAvatar={(avatar) => emitAck('player:update_avatar', { avatar })}
            onFillBots={(count) => emitAck('lobby:fill_bots', { targetCount: count })}
            onClearBots={() => emitAck('lobby:clear_bots')}
            onStartGame={() => emitAck('game:start')}
            onLeave={() => onReturnToHub?.()}
            embeddedInHub
          />
        ) : (
          <GameView
            snapshot={snapshot}
            muted={muted}
            onToggleMute={() => setMuted(soundEngine.toggleSfx())}
            onOpenRules={() => setRulesOpen(true)}
            onReady={(ready) => emitAck('game:ready', { ready })}
            onNightAction={(targetId, lock) => emitAck('game:night_action', { targetId, lock })}
            onMayorReveal={() => emitAck('game:mayor_reveal')}
            onVote={(targetId) => emitAck('game:vote', { targetId })}
            onAccuse={(targetId) => emitAck('game:accuse', { targetId })}
            onDefenseVerdict={(verdict: DefenseVerdict) => emitAck('game:defense_verdict', { verdict })}
            onSaveLastWill={(text) => emitAck('game:set_last_will', { text })}
            onSendWhisper={(text) => emitAck('game:send_whisper', { text })}
            onGhostGuess={(targetId) => emitAck('game:ghost_guess', { targetId })}
            onGhostBoo={() => emitAck('game:ghost_boo')}
            onExtendTimer={(seconds) => emitAck('game:extend_timer', { seconds })}
            onSkipPhase={() => emitAck('game:skip_phase')}
            onResetLobby={() => emitAck('game:reset_lobby')}
            onSwitchBackToHost={() => emitAck('sim:switch_player', { targetPlayerId: snapshot.simulation.originalHostId ?? snapshot.me.playerId })}
          />
        )}

        {snapshot?.simulation.enabled && snapshot.isHostController && (
          <SimulationDrawer
            snapshot={snapshot}
            onSwitchPlayer={(id) => emitAck('sim:switch_player', { targetPlayerId: id })}
            onSetSpeed={(speed) => emitAck('sim:set_speed', { speed })}
            onSetReveal={(revealAll) => emitAck('sim:set_reveal', { revealAll })}
            onRunBotsNow={() => emitAck('sim:run_bots_now')}
          />
        )}

        <RulesModal open={rulesOpen} onClose={() => setRulesOpen(false)} />
      </div>
    </div>
  );
}
