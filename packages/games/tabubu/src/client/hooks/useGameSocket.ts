import { useCallback, useEffect, useRef, useState } from 'react';
import { io, type Socket } from 'socket.io-client';
import {
  C2S,
  S2C,
  type CardOutcome,
  type ClientGameState,
  type ClientViewMode,
  type GameSettings,
  type LiveReactionPayload,
  type PawnType,
  type ReactionKind,
  type SabotageType,
  type ServerInfoResponse,
  type SignalType,
  type TeamId,
} from '../../shared/types';

const PLAYER_ID_KEY = 'tabubu_player_id';
const MOD_PIN_KEY = 'tabubu_mod_pin';

export function getOrCreatePlayerId(): string {
  try {
    let existing = localStorage.getItem(PLAYER_ID_KEY);
    if (!existing) {
      existing =
        typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
          ? crypto.randomUUID()
          : `p-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
      localStorage.setItem(PLAYER_ID_KEY, existing);
    }
    return existing;
  } catch {
    return `p-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
  }
}

export function getSavedModPin(): string {
  try {
    return sessionStorage.getItem(MOD_PIN_KEY) || '';
  } catch {
    return '';
  }
}

export function saveModPin(pin: string): void {
  try {
    if (pin) sessionStorage.setItem(MOD_PIN_KEY, pin);
    else sessionStorage.removeItem(MOD_PIN_KEY);
  } catch {
    // Ignore
  }
}

export interface UseGameSocketOptions {
  roomCode?: string;
  playerId?: string;
  pin?: string;
}

export function useGameSocket(mode: ClientViewMode, options?: UseGameSocketOptions) {
  const roomCode = options?.roomCode;
  const externalPlayerId = options?.playerId;
  const externalPin = options?.pin;
  const socketRef = useRef<Socket | null>(null);
  const [connected, setConnected] = useState(false);
  const [state, setState] = useState<ClientGameState | null>(null);
  const [serverInfo, setServerInfo] = useState<ServerInfoResponse | null>(null);
  const [errorToast, setErrorToast] = useState<string | null>(null);
  const [lastReaction, setLastReaction] = useState<LiveReactionPayload | null>(null);
  const [remainingMs, setRemainingMs] = useState(0);
  const [countdownSec, setCountdownSec] = useState<number | null>(null);
  const serverOffsetRef = useRef(0);
  const errorTimerRef = useRef<number | null>(null);

  const showError = useCallback((msg: string) => {
    setErrorToast(msg);
    if (errorTimerRef.current) window.clearTimeout(errorTimerRef.current);
    errorTimerRef.current = window.setTimeout(() => setErrorToast(null), 3200);
  }, []);

  const refreshServerInfo = useCallback(async () => {
    try {
      const qs = roomCode ? `?room=${encodeURIComponent(roomCode)}` : '';
      const res = await fetch(`/api/network${qs}`);
      if (res.ok) {
        const data = (await res.json()) as { selectedIp?: string; playUrl?: string; qrDataUrl?: string; port?: number; interfaces?: Array<{ name: string; address: string }> };
        setServerInfo({
          port: data.port || 3000,
          selectedIp: data.selectedIp || '',
          playUrl: data.playUrl || '',
          moderatorUrl: data.playUrl || '',
          qrDataUrl: data.qrDataUrl || '',
          interfaces: (data.interfaces || []).map((i, idx) => ({ ...i, preferred: idx === 0 })),
          isLocalhost: true,
          totalCards: 0,
          baseCards: 0,
          hardFunnyCards: 0,
          customCards: 0,
        });
      }
    } catch {
      // Ignore offline hiccups
    }
  }, [roomCode]);

  useEffect(() => {
    void refreshServerInfo();

    const playerId = mode === 'player' || mode === 'moderator' ? externalPlayerId || getOrCreatePlayerId() : undefined;
    const savedPin = externalPin || (mode === 'moderator' ? getSavedModPin() : undefined);

    const socket = io('/game/tabubu', {
      transports: ['websocket', 'polling'],
      reconnection: true,
      reconnectionDelay: 600,
      reconnectionDelayMax: 3000,
      auth: {
        roomCode,
        mode,
        playerId,
        pin: savedPin,
      },
    });
    socketRef.current = socket;

    socket.on('connect', () => {
      setConnected(true);
      socket.emit(C2S.REQUEST_SYNC);
      void refreshServerInfo();
    });

    socket.on('disconnect', () => {
      setConnected(false);
    });

    socket.on(S2C.STATE, (nextState: ClientGameState) => {
      serverOffsetRef.current = nextState.serverNow - Date.now();
      setState(nextState);
    });

    socket.on(S2C.ERROR, (payload: { message?: string }) => {
      if (payload?.message) showError(payload.message);
    });

    socket.on(S2C.NETWORK_UPDATED, (info: ServerInfoResponse) => {
      setServerInfo(info);
    });

    socket.on(S2C.CARDS_UPDATED, () => {
      void refreshServerInfo();
    });

    socket.on(S2C.REACTION, (payload: LiveReactionPayload) => {
      setLastReaction(payload);
    });

    return () => {
      if (errorTimerRef.current) window.clearTimeout(errorTimerRef.current);
      socket.disconnect();
      socketRef.current = null;
    };
  }, [mode, roomCode, externalPlayerId, externalPin, refreshServerInfo, showError]);

  // Smooth local countdown interpolation synced to server clock
  useEffect(() => {
    if (!state?.activeTurn) {
      setRemainingMs(0);
      setCountdownSec(null);
      return;
    }

    let raf = 0;
    const tick = () => {
      const turn = state.activeTurn;
      if (!turn) return;
      const estimatedServerNow = Date.now() + serverOffsetRef.current;

      if (state.phase === 'countdown' && turn.countdownEndsAt) {
        const left = Math.max(0, turn.countdownEndsAt - estimatedServerNow);
        setCountdownSec(Math.ceil(left / 800));
        setRemainingMs(turn.durationSec * 1000);
        raf = requestAnimationFrame(tick);
      } else if (state.phase === 'playing' && !turn.paused && turn.endsAt) {
        const left = Math.max(0, turn.endsAt - estimatedServerNow);
        setCountdownSec(null);
        setRemainingMs(left);
        raf = requestAnimationFrame(tick);
      } else {
        setCountdownSec(null);
        setRemainingMs(turn.remainingMs);
      }
    };

    tick();
    return () => {
      if (raf) cancelAnimationFrame(raf);
    };
  }, [state]);

  const emit = useCallback(
    <T = { ok: boolean; error?: string }>(event: string, payload?: unknown): Promise<T> => {
      return new Promise((resolve) => {
        const s = socketRef.current;
        if (!s) {
          resolve({ ok: false, error: 'Sunucu bağlantısı yok.' } as T);
          return;
        }
        if (payload !== undefined) {
          s.emit(event, payload, (res: T) => resolve(res));
        } else {
          s.emit(event, (res: T) => resolve(res));
        }
      });
    },
    [],
  );

  const actions = {
    join: (payload: { playerId?: string; name?: string; avatar?: string; teamId?: TeamId }) =>
      emit<{ ok: boolean; error?: string }>(C2S.JOIN, payload),
    leave: (playerId?: string) => emit(C2S.LEAVE, playerId ? { playerId } : undefined),
    switchTeam: (teamId: TeamId, playerId?: string) =>
      emit(C2S.SWITCH_TEAM, { teamId, playerId }),
    updateProfile: (name?: string, avatar?: string) =>
      emit(C2S.UPDATE_PROFILE, { name, avatar }),
    updateTeamConfig: (teamId: TeamId, config: { name?: string; pawn?: PawnType }) =>
      emit(C2S.UPDATE_TEAM_CONFIG, { teamId, ...config }),
    randomizeTeams: () => emit(C2S.RANDOMIZE_TEAMS),
    updateSettings: (partial: Partial<GameSettings>) => emit(C2S.UPDATE_SETTINGS, partial),
    startGame: () => emit(C2S.START_GAME),
    startTurn: () => emit(C2S.START_TURN),
    score: (outcome: CardOutcome) => emit(C2S.SCORE_ACTION, { outcome }),
    pause: () => emit(C2S.PAUSE_TURN),
    resume: () => emit(C2S.RESUME_TURN),
    endTurnNow: () => emit(C2S.END_TURN_NOW),
    undoLast: () => emit(C2S.UNDO_LAST),
    editSummaryCard: (recordId: string, outcome: CardOutcome) =>
      emit(C2S.EDIT_SUMMARY_CARD, { recordId, outcome }),
    nextTurn: () => emit(C2S.NEXT_TURN),
    setNarrator: (playerId: string) => emit(C2S.SET_NARRATOR, { playerId }),
    setTurnModerator: (playerId: string) => emit(C2S.SET_TURN_MODERATOR, { playerId }),
    claimTurnModerator: () => emit(C2S.CLAIM_TURN_MODERATOR),
    undoVictory: () => emit(C2S.UNDO_VICTORY),
    rematch: () => emit(C2S.REMATCH),
    returnToLobby: () => emit(C2S.RETURN_TO_LOBBY),
    resetGame: (clearPlayers = false) => emit(C2S.RESET_GAME, { clearPlayers }),
    sendReaction: (payload: { kind: ReactionKind; emoji?: string; signal?: SignalType }) =>
      emit<{ ok: boolean; error?: string; cooldownMs?: number }>(C2S.SEND_REACTION, payload),
    triggerSabotage: (type: SabotageType) =>
      emit<{ ok: boolean; error?: string }>(C2S.TRIGGER_SABOTAGE, { type }),
    useShield: () => emit<{ ok: boolean; error?: string }>(C2S.USE_SHIELD),
    authModerator: async (pin: string) => {
      const res = await emit<{ ok: boolean; error?: string }>(C2S.MODERATOR_AUTH, { pin });
      if (res?.ok) saveModPin(pin);
      return res;
    },
  };

  return {
    connected,
    state,
    serverInfo,
    refreshServerInfo,
    errorToast,
    showError,
    lastReaction,
    remainingMs,
    countdownSec,
    actions,
  };
}
