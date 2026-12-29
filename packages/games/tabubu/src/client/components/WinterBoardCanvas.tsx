import { useEffect, useRef } from 'react';
import type { ClientGameState, LiveReactionPayload } from '../../shared/types';
import { WinterBoardScene } from '../scene/WinterBoardScene';
import { soundEngine } from '../utils/soundEngine';

interface WinterBoardCanvasProps {
  state: ClientGameState;
  remainingMs: number;
  lastReaction?: LiveReactionPayload | null;
}

export function WinterBoardCanvas({
  state,
  remainingMs,
  lastReaction = null,
}: WinterBoardCanvasProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const sceneRef = useRef<WinterBoardScene | null>(null);
  const lastEventIdRef = useRef<string | null>(null);
  const lastReactionIdRef = useRef<string | null>(null);
  const lastSabotageIdRef = useRef<string | null>(null);
  const lastComboRef = useRef<number>(0);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const scene = new WinterBoardScene(
      el,
      {
        phase: state.phase,
        targetScore: state.settings.targetScore,
        specialTilesEnabled: state.settings.specialTilesEnabled,
        specialTiles: state.specialTiles,
        teams: state.teams,
        players: state.players,
        activeTeamId: state.activeTurn?.activeTeamId ?? null,
        remainingMs,
        activeSabotageType: state.activeTurn?.activeSabotage?.type ?? null,
      },
      () => soundEngine.fireworkPop(),
    );
    sceneRef.current = scene;

    return () => {
      scene.dispose();
      sceneRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    sceneRef.current?.updateSnapshot({
      phase: state.phase,
      targetScore: state.settings.targetScore,
      specialTilesEnabled: state.settings.specialTilesEnabled,
      specialTiles: state.specialTiles,
      teams: state.teams,
      players: state.players,
      activeTeamId: state.activeTurn?.activeTeamId ?? null,
      remainingMs,
      activeSabotageType: state.activeTurn?.activeSabotage?.type ?? null,
    });
  }, [state, remainingMs]);

  useEffect(() => {
    if (!state.lastEvent || state.lastEvent.id === lastEventIdRef.current) return;
    lastEventIdRef.current = state.lastEvent.id;
    const ev = state.lastEvent;
    if (ev.type === 'correct') {
      sceneRef.current?.pulseEvent('correct', ev.teamId, ev.delta);
    } else if (ev.type === 'taboo') {
      sceneRef.current?.pulseEvent('taboo', ev.teamId, ev.delta);
    } else if (ev.type === 'pass') {
      sceneRef.current?.pulseEvent('pass', ev.teamId);
    } else if (ev.type === 'special_triggered') {
      sceneRef.current?.pulseEvent('special', ev.teamId);
    } else if (ev.type === 'shield') {
      sceneRef.current?.triggerShieldFx(ev.teamId);
    }
  }, [state.lastEvent]);

  // Combo fire bursts on 3+ streaks
  useEffect(() => {
    const combo = state.activeTurn?.comboCount ?? 0;
    const teamId = state.activeTurn?.activeTeamId;
    if (teamId && combo >= 3 && combo > lastComboRef.current) {
      sceneRef.current?.triggerComboBurst(teamId, combo);
    }
    lastComboRef.current = combo;
  }, [state.activeTurn?.comboCount, state.activeTurn?.activeTeamId]);

  // Sabotage 3D bursts
  useEffect(() => {
    const sab = state.activeTurn?.activeSabotage;
    if (!sab || sab.id === lastSabotageIdRef.current) return;
    lastSabotageIdRef.current = sab.id;
    sceneRef.current?.triggerSabotageFx(sab.type, state.activeTurn?.activeTeamId);
  }, [state.activeTurn?.activeSabotage, state.activeTurn?.activeTeamId]);

  // 3D Snowballs & Jingle Bell sparkles from phones!
  useEffect(() => {
    if (!lastReaction || lastReaction.id === lastReactionIdRef.current) return;
    lastReactionIdRef.current = lastReaction.id;
    if (lastReaction.kind === 'snowball') {
      sceneRef.current?.launchSnowball(lastReaction.targetTeamId);
    } else if (lastReaction.kind === 'bell') {
      sceneRef.current?.triggerBellSparkle();
    }
  }, [lastReaction]);

  return (
    <div
      ref={containerRef}
      className="fixed inset-0 z-0 h-full w-full cursor-grab overflow-hidden active:cursor-grabbing"
    />
  );
}
