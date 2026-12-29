import { useEffect, useRef } from 'react';
import type { GameEventEffect, GamePhase, SurpriseEventId, TeamId } from '../../shared/types';
import { VillageStageController, type StagePlayerVisual } from './stageScene';

export interface StageEffectEvent {
  id: number;
  effect: GameEventEffect;
}

export interface GhostBooEvent {
  id: number;
  playerId: string;
}

interface VillageStage3DProps {
  phase: GamePhase;
  players?: StagePlayerVisual[];
  winner?: TeamId | null;
  surpriseEvent?: SurpriseEventId | null;
  mostAccusedPlayerId?: string | null;
  defenseAccusedPlayerId?: string | null;
  silencedPlayerId?: string | null;
  focusPlayerId?: string | null;
  oraclePulseId?: number;
  ghostBooEvent?: GhostBooEvent | null;
  effectEvent: StageEffectEvent | null;
}

export function VillageStage3D({
  phase,
  players = [],
  winner = null,
  surpriseEvent = null,
  mostAccusedPlayerId = null,
  defenseAccusedPlayerId = null,
  silencedPlayerId = null,
  focusPlayerId = null,
  oraclePulseId = 0,
  ghostBooEvent = null,
  effectEvent,
}: VillageStage3DProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const controllerRef = useRef<VillageStageController | null>(null);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    let ctrl: VillageStageController | null = null;
    try {
      ctrl = new VillageStageController(el);
      controllerRef.current = ctrl;
      ctrl.setPhase(phase);
      ctrl.setPlayers(players);
      ctrl.setWinner(winner);
    } catch (err) {
      console.warn('WebGL 3D sahne başlatılamadı:', err);
    }

    return () => {
      ctrl?.dispose();
      controllerRef.current = null;
    };
  }, []);

  useEffect(() => {
    controllerRef.current?.setPhase(phase);
  }, [phase]);

  useEffect(() => {
    controllerRef.current?.setPlayers(players);
  }, [players]);

  useEffect(() => {
    controllerRef.current?.setWinner(winner);
  }, [winner]);

  useEffect(() => {
    controllerRef.current?.setSurpriseEvent(surpriseEvent);
  }, [surpriseEvent]);

  useEffect(() => {
    controllerRef.current?.setChaosTargets({
      mostAccusedPlayerId,
      defenseAccusedPlayerId,
      silencedPlayerId,
    });
  }, [mostAccusedPlayerId, defenseAccusedPlayerId, silencedPlayerId]);

  useEffect(() => {
    controllerRef.current?.setFocusPlayer(focusPlayerId);
  }, [focusPlayerId]);

  useEffect(() => {
    if (oraclePulseId > 0) {
      controllerRef.current?.triggerOracleSwirl();
    }
  }, [oraclePulseId]);

  useEffect(() => {
    if (ghostBooEvent) {
      controllerRef.current?.triggerGhostBoo(ghostBooEvent.playerId);
    }
  }, [ghostBooEvent]);

  useEffect(() => {
    if (effectEvent) {
      controllerRef.current?.triggerEffect(effectEvent.effect);
    }
  }, [effectEvent]);

  return (
    <div
      ref={containerRef}
      aria-hidden="true"
      className="fixed inset-0 z-0 pointer-events-none overflow-hidden"
      style={{
        background:
          'radial-gradient(circle at 50% 20%, #1e2952 0%, #0b1224 65%, #050914 100%)',
      }}
    />
  );
}
