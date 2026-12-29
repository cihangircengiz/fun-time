import * as THREE from 'three';
import type { GamePhase } from '../../shared/types';

export class CameraController {
  private readonly camera: THREE.PerspectiveCamera;
  private readonly currentPos = new THREE.Vector3(0, 20, 31);
  private readonly currentTarget = new THREE.Vector3(0, 2.2, 0);
  private readonly desiredPos = new THREE.Vector3();
  private readonly desiredTarget = new THREE.Vector3();
  private userYawOffset = 0;
  private userPitchOffset = 0;
  private dragging = false;
  private lastX = 0;
  private lastY = 0;
  private shakeTimer = 0;
  private shakeIntensity = 0;
  private punchTimer = 0;
  private punchDuration = 0.5;
  private punchZoomDelta = 0;

  constructor(camera: THREE.PerspectiveCamera) {
    this.camera = camera;
    this.camera.position.copy(this.currentPos);
    this.camera.lookAt(this.currentTarget);
  }

  public attachPointer(dom: HTMLElement): () => void {
    const onDown = (e: PointerEvent) => {
      if (e.button !== 0) return;
      this.dragging = true;
      this.lastX = e.clientX;
      this.lastY = e.clientY;
    };
    const onMove = (e: PointerEvent) => {
      if (!this.dragging) return;
      const dx = e.clientX - this.lastX;
      const dy = e.clientY - this.lastY;
      this.lastX = e.clientX;
      this.lastY = e.clientY;
      this.userYawOffset = Math.max(-0.55, Math.min(0.55, this.userYawOffset - dx * 0.004));
      this.userPitchOffset = Math.max(-0.2, Math.min(0.32, this.userPitchOffset + dy * 0.003));
    };
    const onUp = () => {
      this.dragging = false;
    };

    dom.addEventListener('pointerdown', onDown);
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);

    return () => {
      dom.removeEventListener('pointerdown', onDown);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
  }

  public triggerShake(intensity = 0.45, duration = 0.3): void {
    this.shakeIntensity = Math.max(this.shakeIntensity, intensity);
    this.shakeTimer = Math.max(this.shakeTimer, duration);
  }

  public triggerPunch(zoomDelta = -3.2, duration = 0.5): void {
    this.punchZoomDelta = zoomDelta;
    this.punchDuration = duration;
    this.punchTimer = duration;
  }

  public update(
    dt: number,
    elapsed: number,
    phase: GamePhase,
    focusPos: THREE.Vector3,
    plazaPos: THREE.Vector3,
    urgency = 0,
  ): void {
    if (!this.dragging) {
      this.userYawOffset *= Math.pow(0.45, dt);
      this.userPitchOffset *= Math.pow(0.45, dt);
    }

    // Spring-damped elastic zoom punch for big moments
    let punchOffset = 0;
    if (this.punchTimer > 0) {
      this.punchTimer = Math.max(0, this.punchTimer - dt);
      const t = 1 - this.punchTimer / Math.max(0.05, this.punchDuration);
      punchOffset = this.punchZoomDelta * Math.sin(t * Math.PI) * (1 - t * 0.35);
    }

    if (phase === 'lobby') {
      const sway = Math.sin(elapsed * 0.22) * 0.1 + this.userYawOffset;
      const radius = 22.8 + punchOffset * 0.35;
      const height = 7.4 + this.userPitchOffset * 8;
      this.desiredPos.set(Math.sin(sway) * 20.5, height, 11.2 + Math.cos(sway) * radius);
      this.desiredTarget.set(0, -1.35, 10.6);
    } else if (phase === 'finished') {
      const orbit = elapsed * 0.34 + this.userYawOffset;
      const radius = 19.2 + punchOffset * 0.5;
      this.desiredPos.set(
        plazaPos.x + Math.sin(orbit) * radius,
        plazaPos.y + 8.5 + Math.sin(elapsed * 0.5) * 1.2 + this.userPitchOffset * 10,
        plazaPos.z + Math.cos(orbit) * radius,
      );
      this.desiredTarget.set(plazaPos.x, plazaPos.y + 4.4, plazaPos.z);
    } else if (phase === 'turn_summary') {
      const angle = Math.sin(elapsed * 0.12) * 0.12 + this.userYawOffset;
      this.desiredPos.set(
        Math.sin(angle) * 32,
        22.5 + this.userPitchOffset * 12,
        Math.cos(angle) * 32 + 1.5,
      );
      this.desiredTarget.set(0, 1.8, 0.2);
    } else {
      // Dramatic subtle zoom-in + heartbeat sway in final 15s urgency!
      const heartbeat = urgency > 0 ? Math.sin(elapsed * 8.4) * 0.38 * urgency : 0;
      const sway = Math.sin(elapsed * (0.18 + urgency * 0.22)) * (0.08 + urgency * 0.05) + this.userYawOffset;
      const bx = focusPos.x * (0.34 + urgency * 0.12);
      const bz = focusPos.z * (0.24 + urgency * 0.08);
      const dist = (phase === 'playing' ? 28.2 : 30.5) - urgency * 2.8 + punchOffset + heartbeat;
      this.desiredPos.set(
        bx + Math.sin(sway) * dist,
        18.0 - urgency * 1.2 + Math.max(0, focusPos.y * 0.35) + this.userPitchOffset * 12,
        bz + Math.cos(sway) * dist + 2.2,
      );
      this.desiredTarget.set(
        focusPos.x * 0.44,
        focusPos.y * 0.55 + 1.8,
        focusPos.z * 0.44 - 1.2,
      );
    }

    const lerpRate = 1 - Math.exp(-3.4 * dt);
    this.currentPos.lerp(this.desiredPos, lerpRate);
    this.currentTarget.lerp(this.desiredTarget, lerpRate);

    let sx = 0;
    let sy = 0;
    if (this.shakeTimer > 0) {
      this.shakeTimer = Math.max(0, this.shakeTimer - dt);
      const decay = this.shakeTimer * 3;
      sx = (Math.random() - 0.5) * this.shakeIntensity * decay;
      sy = (Math.random() - 0.5) * this.shakeIntensity * decay;
      if (this.shakeTimer === 0) this.shakeIntensity = 0;
    }

    this.camera.position.set(this.currentPos.x + sx, this.currentPos.y + sy, this.currentPos.z);
    this.camera.lookAt(this.currentTarget);
  }
}
