import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import type { HubReactionEvent } from '@fun-time/shared';
import { GlobalReactionOverlay } from './GlobalReactionOverlay.tsx';

export type ReactionKind =
  | 'fire'
  | 'snow'
  | 'party'
  | 'love'
  | 'laugh'
  | 'clap'
  | 'shock'
  | 'cheers';

interface FallbackReaction extends HubReactionEvent {
  leftPercent: number;
}

interface ParticleState {
  mesh: THREE.Object3D;
  vx: number;
  vy: number;
  vz: number;
  rx: number;
  ry: number;
  rz: number;
  gravity: number;
  drag: number;
  baseScale: number;
  delay?: number;
  swayPhase?: number;
  swayAmp?: number;
  startPos?: THREE.Vector3;
}

interface ActiveEffect {
  id: string;
  kind: ReactionKind;
  group: THREE.Group;
  labelSprite: THREE.Sprite;
  labelBaseY: number;
  originX: number;
  apexY: number;
  createdAt: number;
  duration: number;
  burstDone: boolean;
  core?: THREE.Mesh;
  halo?: THREE.Mesh;
  rings: THREE.Mesh[];
  particles: ParticleState[];
  materials: THREE.Material[];
  geometries: THREE.BufferGeometry[];
  textures: THREE.Texture[];
}

const THEME_COLOR: Record<ReactionKind, string> = {
  fire: '#f97316',
  snow: '#38bdf8',
  party: '#facc15',
  love: '#f43f5e',
  laugh: '#fbbf24',
  clap: '#f59e0b',
  shock: '#22d3ee',
  cheers: '#fde047',
};

const MAX_ACTIVE_EFFECTS = 12;
const EFFECT_DURATION_MS = 3200;

function resolveKind(rx: HubReactionEvent): ReactionKind {
  switch (rx.emoji) {
    case '🔥':
      return 'fire';
    case '❄️':
      return 'snow';
    case '🎉':
      return 'party';
    case '❤️':
      return 'love';
    case '😂':
      return 'laugh';
    case '👏':
      return 'clap';
    case '😱':
      return 'shock';
    case '🥂':
      return 'cheers';
    default: {
      const lbl = (rx.label || '').toLocaleLowerCase('tr-TR');
      if (lbl.includes('efsane')) return 'fire';
      if (lbl.includes('kar')) return 'snow';
      if (lbl.includes('kalp')) return 'love';
      if (lbl.includes('kahkaha')) return 'laugh';
      if (lbl.includes('alkış') || lbl.includes('alkis')) return 'clap';
      if (lbl.includes('şok') || lbl.includes('sok')) return 'shock';
      if (lbl.includes('şeref') || lbl.includes('seref')) return 'cheers';
      return 'party';
    }
  }
}

function createHeartGeometry(scale = 0.28, depth = 0.14): THREE.ExtrudeGeometry {
  const s = new THREE.Shape();
  s.moveTo(0, -0.65 * scale);
  s.bezierCurveTo(0.95 * scale, -0.05 * scale, 1.05 * scale, 0.85 * scale, 0.48 * scale, 0.96 * scale);
  s.bezierCurveTo(0.16 * scale, 1.02 * scale, 0, 0.68 * scale, 0, 0.46 * scale);
  s.bezierCurveTo(0, 0.68 * scale, -0.16 * scale, 1.02 * scale, -0.48 * scale, 0.96 * scale);
  s.bezierCurveTo(-1.05 * scale, 0.85 * scale, -0.95 * scale, -0.05 * scale, 0, -0.65 * scale);

  const geo = new THREE.ExtrudeGeometry(s, {
    depth,
    bevelEnabled: true,
    bevelThickness: depth * 0.26,
    bevelSize: scale * 0.08,
    bevelSegments: 2,
  });
  geo.center();
  return geo;
}

function createLabelTexture(emoji: string, name: string, accentHex: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  const dpr = 2;
  const font = '800 30px "Outfit", "Nunito", system-ui, sans-serif';
  const ctx = canvas.getContext('2d')!;
  ctx.font = font;
  const text = `${emoji} ${name.slice(0, 18)}`;
  const measured = ctx.measureText(text).width;
  const w = Math.max(180, Math.min(440, Math.ceil(measured + 52)));
  const h = 68;
  canvas.width = w * dpr;
  canvas.height = h * dpr;
  ctx.scale(dpr, dpr);

  // Pill background
  const r = h / 2 - 4;
  ctx.beginPath();
  ctx.roundRect(4, 4, w - 8, h - 8, r);
  ctx.fillStyle = 'rgba(10, 15, 34, 0.88)';
  ctx.fill();
  ctx.lineWidth = 3;
  ctx.strokeStyle = accentHex;
  ctx.stroke();

  ctx.font = font;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.shadowColor = 'rgba(0,0,0,0.65)';
  ctx.shadowBlur = 8;
  ctx.fillStyle = '#ffffff';
  ctx.fillText(text, w / 2, h / 2 + 1);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function createEmojiFaceTexture(emoji: string, bg: string): THREE.CanvasTexture {
  const size = 192;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  const grad = ctx.createRadialGradient(size * 0.35, size * 0.3, 10, size / 2, size / 2, size / 2);
  grad.addColorStop(0, '#fef08a');
  grad.addColorStop(0.75, bg);
  grad.addColorStop(1, '#b45309');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(size / 2, size / 2, size / 2 - 4, 0, Math.PI * 2);
  ctx.fill();
  ctx.lineWidth = 6;
  ctx.strokeStyle = '#ffffff';
  ctx.stroke();

  ctx.font = '104px "Segoe UI Emoji", "Apple Color Emoji", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(emoji, size / 2, size / 2 + 6);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function disposeEffect(effect: ActiveEffect, scene: THREE.Scene) {
  scene.remove(effect.group);
  for (const g of effect.geometries) g.dispose();
  for (const m of effect.materials) m.dispose();
  for (const t of effect.textures) t.dispose();
}

function buildReactionEffect(
  rx: HubReactionEvent,
  scene: THREE.Scene,
  halfW: number,
): ActiveEffect {
  const kind = resolveKind(rx);
  const accent = THEME_COLOR[kind];
  const group = new THREE.Group();
  const originX = (Math.random() * 2 - 1) * Math.min(halfW * 0.65, 5.8);
  const apexY = 0.25 + Math.random() * 1.9;
  const startY = -3.7;
  group.position.set(originX, startY, (Math.random() - 0.5) * 1.6);

  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];
  const textures: THREE.Texture[] = [];
  const particles: ParticleState[] = [];
  const rings: THREE.Mesh[] = [];
  let core: THREE.Mesh | undefined;
  let halo: THREE.Mesh | undefined;

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geometries.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    materials.push(m);
    return m;
  };
  const trackTex = <T extends THREE.Texture>(t: T): T => {
    textures.push(t);
    return t;
  };

  // High-DPI Sender Nameplate Sprite
  const labelTex = trackTex(createLabelTexture(rx.emoji, rx.playerName, accent));
  const labelMat = trackMat(
    new THREE.SpriteMaterial({ map: labelTex, transparent: true, opacity: 1, depthTest: false }),
  );
  const labelSprite = new THREE.Sprite(labelMat);
  const aspect = labelTex.image.width / Math.max(1, labelTex.image.height);
  const labelH = 0.62;
  labelSprite.scale.set(labelH * aspect, labelH, 1);
  labelSprite.renderOrder = 10;
  const labelBaseY = 1.15;
  labelSprite.position.set(0, labelBaseY, 0.8);
  group.add(labelSprite);

  if (kind === 'fire') {
    const coreGeo = trackGeo(new THREE.IcosahedronGeometry(0.46, 1));
    const coreMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xfef08a,
        emissive: 0xf97316,
        emissiveIntensity: 1.5,
        roughness: 0.25,
        transparent: true,
        opacity: 1,
      }),
    );
    core = new THREE.Mesh(coreGeo, coreMat);
    group.add(core);

    const haloGeo = trackGeo(new THREE.SphereGeometry(0.68, 16, 14));
    const haloMat = trackMat(
      new THREE.MeshBasicMaterial({
        color: 0xef4444,
        transparent: true,
        opacity: 0.45,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    halo = new THREE.Mesh(haloGeo, haloMat);
    group.add(halo);

    const emberGeo = trackGeo(new THREE.OctahedronGeometry(0.11, 0));
    const emberCols = [0xfef08a, 0xfbbf24, 0xf97316, 0xef4444, 0xdc2626];
    for (let i = 0; i < 28; i++) {
      const m = trackMat(
        new THREE.MeshBasicMaterial({
          color: emberCols[i % emberCols.length],
          transparent: true,
          opacity: 1,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        }),
      );
      const mesh = new THREE.Mesh(emberGeo, m);
      const a = Math.random() * Math.PI * 2;
      const spd = 0.8 + Math.random() * 2.5;
      mesh.position.set((Math.random() - 0.5) * 0.4, (Math.random() - 0.5) * 0.4, (Math.random() - 0.5) * 0.4);
      group.add(mesh);
      particles.push({
        mesh,
        vx: Math.cos(a) * spd,
        vy: 1.5 + Math.random() * 2.8,
        vz: Math.sin(a) * spd * 0.7,
        rx: (Math.random() - 0.5) * 6,
        ry: (Math.random() - 0.5) * 6,
        rz: (Math.random() - 0.5) * 6,
        gravity: -0.9,
        drag: 0.96,
        baseScale: 0.65 + Math.random() * 1.15,
      });
    }
  } else if (kind === 'snow') {
    const ballGeo = trackGeo(new THREE.IcosahedronGeometry(0.45, 2));
    const ballMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xe0f2fe,
        emissive: 0x38bdf8,
        emissiveIntensity: 0.55,
        roughness: 0.25,
        metalness: 0.15,
        transparent: true,
        opacity: 1,
      }),
    );
    core = new THREE.Mesh(ballGeo, ballMat);
    group.add(core);

    const frostRingGeo = trackGeo(new THREE.TorusGeometry(0.55, 0.055, 10, 32));
    const frostRingMat = trackMat(
      new THREE.MeshBasicMaterial({
        color: 0x7dd3fc,
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    const frostRing = new THREE.Mesh(frostRingGeo, frostRingMat);
    frostRing.rotation.x = Math.PI / 3;
    rings.push(frostRing);
    group.add(frostRing);

    const shardGeo = trackGeo(new THREE.OctahedronGeometry(0.13, 0));
    for (let i = 0; i < 24; i++) {
      const m = trackMat(
        new THREE.MeshStandardMaterial({
          color: i % 2 === 0 ? 0xf8fafc : 0x7dd3fc,
          emissive: 0x0ea5e9,
          emissiveIntensity: 0.5,
          roughness: 0.2,
          transparent: true,
          opacity: 0,
        }),
      );
      const mesh = new THREE.Mesh(shardGeo, m);
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.acos(2 * Math.random() - 1);
      const spd = 2.0 + Math.random() * 2.8;
      group.add(mesh);
      particles.push({
        mesh,
        vx: Math.sin(phi) * Math.cos(theta) * spd,
        vy: Math.cos(phi) * spd + 0.8,
        vz: Math.sin(phi) * Math.sin(theta) * spd * 0.6,
        rx: (Math.random() - 0.5) * 7,
        ry: (Math.random() - 0.5) * 7,
        rz: (Math.random() - 0.5) * 7,
        gravity: 2.3,
        drag: 0.94,
        baseScale: 0.6 + Math.random() * 1.1,
        swayPhase: Math.random() * Math.PI * 2,
        swayAmp: 0.55,
      });
    }
  } else if (kind === 'party') {
    const confettiGeo = trackGeo(new THREE.PlaneGeometry(0.24, 0.13));
    const ribbonGeo = trackGeo(new THREE.TorusGeometry(0.2, 0.032, 6, 16, Math.PI * 1.3));
    const palette = [0xfacc15, 0xec4899, 0x22d3ee, 0x4ade80, 0xf43f5e, 0xa855f7, 0xf97316];

    for (let i = 0; i < 42; i++) {
      const m = trackMat(
        new THREE.MeshStandardMaterial({
          color: palette[i % palette.length],
          emissive: palette[i % palette.length],
          emissiveIntensity: 0.35,
          metalness: 0.55,
          roughness: 0.25,
          side: THREE.DoubleSide,
          transparent: true,
          opacity: 1,
        }),
      );
      const mesh = new THREE.Mesh(confettiGeo, m);
      const angle = (Math.random() - 0.5) * Math.PI * 1.1;
      const spd = 2.0 + Math.random() * 3.8;
      group.add(mesh);
      particles.push({
        mesh,
        vx: Math.sin(angle) * spd,
        vy: Math.cos(angle) * spd + 1.6,
        vz: (Math.random() - 0.5) * 2.2,
        rx: (Math.random() - 0.5) * 12,
        ry: (Math.random() - 0.5) * 12,
        rz: (Math.random() - 0.5) * 12,
        gravity: 3.1,
        drag: 0.96,
        baseScale: 0.8 + Math.random() * 0.9,
        swayPhase: Math.random() * Math.PI * 2,
        swayAmp: 0.9,
      });
    }
    for (let i = 0; i < 8; i++) {
      const m = trackMat(
        new THREE.MeshStandardMaterial({
          color: i % 2 === 0 ? 0xfbbf24 : 0xf43f5e,
          emissive: i % 2 === 0 ? 0xd97706 : 0xbe123c,
          emissiveIntensity: 0.45,
          metalness: 0.75,
          roughness: 0.2,
          transparent: true,
          opacity: 1,
        }),
      );
      const mesh = new THREE.Mesh(ribbonGeo, m);
      const a = (i / 8) * Math.PI * 2;
      group.add(mesh);
      particles.push({
        mesh,
        vx: Math.cos(a) * (1.8 + Math.random() * 1.5),
        vy: 1.8 + Math.random() * 2.1,
        vz: Math.sin(a) * 1.2,
        rx: 5 + Math.random() * 5,
        ry: 4 + Math.random() * 5,
        rz: 4 + Math.random() * 5,
        gravity: 2.2,
        drag: 0.96,
        baseScale: 0.9 + Math.random() * 0.45,
      });
    }
  } else if (kind === 'love') {
    const heroHeartGeo = trackGeo(createHeartGeometry(0.62, 0.22));
    const heroHeartMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xf43f5e,
        emissive: 0xe11d48,
        emissiveIntensity: 0.55,
        roughness: 0.22,
        metalness: 0.35,
        transparent: true,
        opacity: 1,
      }),
    );
    core = new THREE.Mesh(heroHeartGeo, heroHeartMat);
    group.add(core);

    const miniHeartGeo = trackGeo(createHeartGeometry(0.24, 0.09));
    const heartCols = [0xf43f5e, 0xfb7185, 0xec4899, 0xfbbf24];
    for (let i = 0; i < 12; i++) {
      const m = trackMat(
        new THREE.MeshStandardMaterial({
          color: heartCols[i % heartCols.length],
          emissive: heartCols[i % heartCols.length],
          emissiveIntensity: 0.45,
          roughness: 0.25,
          metalness: 0.25,
          transparent: true,
          opacity: 1,
        }),
      );
      const mesh = new THREE.Mesh(miniHeartGeo, m);
      const a = (i / 12) * Math.PI * 2;
      group.add(mesh);
      particles.push({
        mesh,
        vx: Math.cos(a) * (1.2 + Math.random() * 1.4),
        vy: 0.8 + Math.sin(a) * 1.1 + Math.random() * 0.8,
        vz: (Math.random() - 0.5) * 1.2,
        rx: (Math.random() - 0.5) * 3,
        ry: (Math.random() - 0.5) * 5,
        rz: (Math.random() - 0.5) * 2,
        gravity: -0.3,
        drag: 0.97,
        baseScale: 0.65 + Math.random() * 0.7,
        swayPhase: Math.random() * Math.PI * 2,
        swayAmp: 0.4,
      });
    }

    const ringGeo = trackGeo(new THREE.TorusGeometry(0.6, 0.04, 10, 28));
    const ringMat = trackMat(
      new THREE.MeshBasicMaterial({
        color: 0xfda4af,
        transparent: true,
        opacity: 0.85,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    const ring = new THREE.Mesh(ringGeo, ringMat);
    rings.push(ring);
    group.add(ring);
  } else if (kind === 'laugh') {
    const faceTex = trackTex(createEmojiFaceTexture('😂', '#f59e0b'));
    const coinGeo = trackGeo(new THREE.CylinderGeometry(0.55, 0.55, 0.14, 28));
    const edgeMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xfbbf24,
        metalness: 0.82,
        roughness: 0.22,
        transparent: true,
        opacity: 1,
      }),
    );
    const faceMat = trackMat(
      new THREE.MeshBasicMaterial({
        map: faceTex,
        transparent: true,
        opacity: 1,
      }),
    );
    core = new THREE.Mesh(coinGeo, [edgeMat, faceMat, faceMat]);
    core.rotation.x = Math.PI / 2;
    group.add(core);

    const starGeo = trackGeo(new THREE.OctahedronGeometry(0.14, 0));
    const starCols = [0xfef08a, 0xfbbf24, 0xf97316];
    for (let i = 0; i < 16; i++) {
      const m = trackMat(
        new THREE.MeshStandardMaterial({
          color: starCols[i % starCols.length],
          emissive: starCols[i % starCols.length],
          emissiveIntensity: 0.65,
          metalness: 0.7,
          roughness: 0.2,
          transparent: true,
          opacity: 1,
        }),
      );
      const mesh = new THREE.Mesh(starGeo, m);
      const a = (i / 16) * Math.PI * 2;
      const spd = 1.6 + Math.random() * 2.1;
      group.add(mesh);
      particles.push({
        mesh,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd + 1.0,
        vz: (Math.random() - 0.5) * 1.4,
        rx: 6,
        ry: 7,
        rz: 5,
        gravity: 1.8,
        drag: 0.96,
        baseScale: 0.75 + Math.random() * 0.7,
      });
    }
  } else if (kind === 'clap') {
    const faceTex = trackTex(createEmojiFaceTexture('👏', '#d97706'));
    const coreGeo = trackGeo(new THREE.CylinderGeometry(0.48, 0.48, 0.12, 24));
    const edgeMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xfde047,
        metalness: 0.85,
        roughness: 0.2,
        transparent: true,
        opacity: 1,
      }),
    );
    const faceMat = trackMat(
      new THREE.MeshBasicMaterial({ map: faceTex, transparent: true, opacity: 1 }),
    );
    core = new THREE.Mesh(coreGeo, [edgeMat, faceMat, faceMat]);
    core.rotation.x = Math.PI / 2;
    group.add(core);

    for (let i = 0; i < 4; i++) {
      const rGeo = trackGeo(new THREE.TorusGeometry(0.45 + i * 0.16, 0.045, 10, 32));
      const rMat = trackMat(
        new THREE.MeshBasicMaterial({
          color: i % 2 === 0 ? 0xfde047 : 0xf59e0b,
          transparent: true,
          opacity: 0.9,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        }),
      );
      const ring = new THREE.Mesh(rGeo, rMat);
      ring.userData = { delay: i * 0.16 };
      rings.push(ring);
      group.add(ring);
    }

    const sparkGeo = trackGeo(new THREE.OctahedronGeometry(0.095, 0));
    for (let i = 0; i < 22; i++) {
      const m = trackMat(
        new THREE.MeshBasicMaterial({
          color: i % 2 === 0 ? 0xfef08a : 0xfbbf24,
          transparent: true,
          opacity: 1,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        }),
      );
      const mesh = new THREE.Mesh(sparkGeo, m);
      const a = (i / 22) * Math.PI * 2;
      const spd = 1.9 + Math.random() * 2.2;
      group.add(mesh);
      particles.push({
        mesh,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd + 0.6,
        vz: (Math.random() - 0.5) * 1.4,
        rx: 7,
        ry: 8,
        rz: 5,
        gravity: 1.5,
        drag: 0.95,
        baseScale: 0.7 + Math.random() * 0.9,
      });
    }
  } else if (kind === 'shock') {
    const faceTex = trackTex(createEmojiFaceTexture('😱', '#7c3aed'));
    const coreGeo = trackGeo(new THREE.CylinderGeometry(0.5, 0.5, 0.12, 24));
    const edgeMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x22d3ee,
        emissive: 0x06b6d4,
        emissiveIntensity: 0.85,
        metalness: 0.7,
        roughness: 0.2,
        transparent: true,
        opacity: 1,
      }),
    );
    const faceMat = trackMat(
      new THREE.MeshBasicMaterial({ map: faceTex, transparent: true, opacity: 1 }),
    );
    core = new THREE.Mesh(coreGeo, [edgeMat, faceMat, faceMat]);
    core.rotation.x = Math.PI / 2;
    group.add(core);

    const flashGeo = trackGeo(new THREE.TorusGeometry(0.65, 0.065, 8, 28));
    const flashMat = trackMat(
      new THREE.MeshBasicMaterial({
        color: 0x22d3ee,
        transparent: true,
        opacity: 0.95,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    const flashRing = new THREE.Mesh(flashGeo, flashMat);
    rings.push(flashRing);
    group.add(flashRing);

    const boltGeo = trackGeo(new THREE.ConeGeometry(0.085, 0.72, 4));
    for (let i = 0; i < 16; i++) {
      const m = trackMat(
        new THREE.MeshBasicMaterial({
          color: i % 2 === 0 ? 0x22d3ee : 0xa855f7,
          transparent: true,
          opacity: 1,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        }),
      );
      const mesh = new THREE.Mesh(boltGeo, m);
      const a = (i / 16) * Math.PI * 2;
      mesh.rotation.z = a - Math.PI / 2;
      group.add(mesh);
      particles.push({
        mesh,
        vx: Math.cos(a) * (3.2 + Math.random() * 1.4),
        vy: Math.sin(a) * (3.2 + Math.random() * 1.4),
        vz: (Math.random() - 0.5) * 1.2,
        rx: 0,
        ry: 0,
        rz: 0,
        gravity: 0,
        drag: 0.92,
        baseScale: 0.8 + Math.random() * 0.65,
      });
    }
  } else {
    // cheers
    const starburstGeo = trackGeo(new THREE.OctahedronGeometry(0.32, 0));
    const starMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xfef08a,
        emissive: 0xf59e0b,
        emissiveIntensity: 0.95,
        metalness: 0.85,
        roughness: 0.18,
        transparent: true,
        opacity: 1,
      }),
    );
    core = new THREE.Mesh(starburstGeo, starMat);
    group.add(core);

    const flashGeo = trackGeo(new THREE.TorusGeometry(0.55, 0.045, 8, 28));
    const flashMat = trackMat(
      new THREE.MeshBasicMaterial({
        color: 0xfde047,
        transparent: true,
        opacity: 0.85,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    const ring = new THREE.Mesh(flashGeo, flashMat);
    rings.push(ring);
    group.add(ring);

    const bubbleGeo = trackGeo(new THREE.SphereGeometry(0.16, 14, 14));
    for (let i = 0; i < 26; i++) {
      const m = trackMat(
        new THREE.MeshStandardMaterial({
          color: i % 3 === 0 ? 0xfef08a : i % 3 === 1 ? 0xfde68a : 0xffffff,
          emissive: 0xf59e0b,
          emissiveIntensity: 0.25,
          metalness: 0.6,
          roughness: 0.08,
          transparent: true,
          opacity: 0.72,
        }),
      );
      const mesh = new THREE.Mesh(bubbleGeo, m);
      mesh.position.set((Math.random() - 0.5) * 1.1, (Math.random() - 0.5) * 1.2, (Math.random() - 0.5) * 0.6);
      group.add(mesh);
      particles.push({
        mesh,
        vx: (Math.random() - 0.5) * 1.1,
        vy: 1.5 + Math.random() * 2.2,
        vz: (Math.random() - 0.5) * 0.9,
        rx: 0,
        ry: 0,
        rz: 0,
        gravity: -0.65,
        drag: 0.985,
        baseScale: 0.45 + Math.random() * 1.1,
        swayPhase: Math.random() * Math.PI * 2,
        swayAmp: 0.7,
      });
    }
  }

  scene.add(group);
  return {
    id: rx.id,
    kind,
    group,
    labelSprite,
    labelBaseY,
    originX,
    apexY,
    createdAt: performance.now(),
    duration: EFFECT_DURATION_MS,
    burstDone: kind !== 'snow',
    core,
    halo,
    rings,
    particles,
    materials,
    geometries,
    textures,
  };
}

function setObjOpacity(obj: THREE.Object3D, opacity: number) {
  if (obj instanceof THREE.Mesh || obj instanceof THREE.Sprite) {
    const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
    for (const m of mats) {
      if ('opacity' in m) {
        (m as THREE.Material & { opacity: number }).opacity = opacity;
      }
    }
  }
}

export function ThreeReactionStage({ reactions }: { reactions: HubReactionEvent[] }) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const sceneRef = useRef<THREE.Scene | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const rendererRef = useRef<THREE.WebGLRenderer | null>(null);
  const effectsRef = useRef<ActiveEffect[]>([]);
  const seenIdsRef = useRef<Set<string>>(new Set());
  const rafRef = useRef<number | null>(null);
  const lastFrameRef = useRef<number>(0);
  const lastCountRef = useRef<number>(0);
  const [webglFailed, setWebglFailed] = useState(false);
  const [activeCount, setActiveCount] = useState(0);

  const startLoopRef = useRef<() => void>(() => {});

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        alpha: true,
        antialias: true,
        powerPreference: 'high-performance',
      });
    } catch {
      setWebglFailed(true);
      return;
    }

    const width = Math.max(window.innerWidth, 320);
    const height = Math.max(window.innerHeight, 240);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(width, height);
    renderer.setClearColor(0x000000, 0);
    el.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(45, width / height, 0.1, 100);
    camera.position.set(0, 0, 12);
    camera.lookAt(0, 0, 0);

    scene.add(new THREE.AmbientLight(0xffffff, 0.95));
    const keyLight = new THREE.DirectionalLight(0xfff7ed, 1.5);
    keyLight.position.set(5, 8, 10);
    scene.add(keyLight);
    const accentLight = new THREE.PointLight(0xfbbf24, 1.25, 30);
    accentLight.position.set(0, 1.5, 6);
    scene.add(accentLight);

    sceneRef.current = scene;
    cameraRef.current = camera;
    rendererRef.current = renderer;

    const onResize = () => {
      const w = Math.max(window.innerWidth, 320);
      const h = Math.max(window.innerHeight, 240);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
      if (effectsRef.current.length === 0) {
        renderer.clear();
      }
    };
    window.addEventListener('resize', onResize);

    const onContextLost = (e: Event) => {
      e.preventDefault();
      setWebglFailed(true);
    };
    renderer.domElement.addEventListener('webglcontextlost', onContextLost);

    const tick = (now: number) => {
      const dt = Math.min(0.05, Math.max(0.004, (now - (lastFrameRef.current || now)) / 1000));
      lastFrameRef.current = now;

      const list = effectsRef.current;
      const alive: ActiveEffect[] = [];

      for (const fx of list) {
        const elapsedMs = now - fx.createdAt;
        const p = elapsedMs / fx.duration;
        if (p >= 1) {
          disposeEffect(fx, scene);
          continue;
        }
        const t = elapsedMs / 1000;
        const fadeOut = p > 0.72 ? Math.max(0, 1 - (p - 0.72) / 0.28) : 1;
        const easeOut = 1 - Math.pow(1 - Math.min(1, p / 0.26), 3);

        // Smooth launch up from bottom toward apex
        const baseY = -3.7 + (fx.apexY + 3.7) * easeOut;
        const driftY = Math.max(0, p - 0.26) * 0.9;
        const shakeX = fx.kind === 'shock' && p < 0.45 ? Math.sin(t * 58) * 0.16 * (1 - p / 0.45) : 0;
        fx.group.position.x = fx.originX + shakeX;
        fx.group.position.y = baseY + driftY;

        // Label bob & fade
        fx.labelSprite.position.y = fx.labelBaseY + Math.sin(t * 3.5) * 0.08;
        setObjOpacity(fx.labelSprite, fadeOut);

        if (fx.kind === 'fire') {
          if (fx.core) {
            const pulse = 1 + Math.sin(t * 22) * 0.16;
            fx.core.scale.setScalar(pulse * Math.max(0.2, 1 - p * 0.35));
            fx.core.rotation.y += dt * 4;
            fx.core.rotation.x += dt * 2.5;
            setObjOpacity(fx.core, fadeOut);
          }
          if (fx.halo) {
            fx.halo.scale.setScalar(1.1 + Math.sin(t * 16) * 0.22);
            setObjOpacity(fx.halo, 0.42 * fadeOut);
          }
        } else if (fx.kind === 'snow') {
          if (p < 0.25 && fx.core) {
            fx.core.rotation.y += dt * 5;
            fx.core.rotation.z += dt * 3;
            fx.core.scale.setScalar(0.85 + p * 1.4);
          } else if (!fx.burstDone) {
            fx.burstDone = true;
            if (fx.core) fx.core.visible = false;
            fx.particles.forEach((pt) => setObjOpacity(pt.mesh, 1));
          }
          if (fx.burstDone) {
            const bp = (p - 0.25) / 0.75;
            fx.rings.forEach((ring) => {
              ring.scale.setScalar(0.6 + bp * 4.2);
              setObjOpacity(ring, Math.max(0, (1 - bp) * 0.85));
            });
          }
        } else if (fx.kind === 'love') {
          if (fx.core) {
            const beat = 1 + Math.pow(Math.abs(Math.sin(t * 5.2)), 4) * 0.28;
            fx.core.scale.setScalar(beat);
            fx.core.rotation.y = Math.sin(t * 2.4) * 0.55;
            setObjOpacity(fx.core, fadeOut);
          }
          fx.rings.forEach((ring) => {
            ring.scale.setScalar(0.5 + p * 3.1);
            setObjOpacity(ring, Math.max(0, (1 - p) * 0.65));
          });
        } else if (fx.kind === 'laugh') {
          if (fx.core) {
            const bounce = Math.abs(Math.sin(t * 7.5)) * 0.28 * (1 - p * 0.5);
            fx.core.position.y = bounce;
            fx.core.scale.set(1 + bounce * 0.2, 1 - bounce * 0.15, 1 + bounce * 0.2);
            fx.core.rotation.y += dt * 2.8;
            setObjOpacity(fx.core, fadeOut);
          }
        } else if (fx.kind === 'clap') {
          if (fx.core) {
            const clapScale = 0.92 + Math.abs(Math.sin(t * 9.5)) * 0.26;
            fx.core.scale.setScalar(clapScale);
            fx.core.rotation.y = Math.sin(t * 3) * 0.35;
            setObjOpacity(fx.core, fadeOut);
          }
          fx.rings.forEach((ring) => {
            const delay = (ring.userData?.delay as number) || 0;
            const rp = Math.max(0, Math.min(1, (t - delay) / 1.15));
            ring.scale.setScalar(0.5 + rp * 3.6);
            setObjOpacity(ring, rp > 0 ? Math.max(0, (1 - rp) * 0.88) * fadeOut : 0);
          });
        } else if (fx.kind === 'shock') {
          if (fx.core) {
            const pop = 1 + Math.sin(t * 26) * 0.14;
            fx.core.scale.setScalar(pop);
            setObjOpacity(fx.core, fadeOut);
          }
          fx.rings.forEach((ring) => {
            ring.scale.setScalar(0.7 + p * 4.4);
            setObjOpacity(ring, Math.max(0, (1 - p * 1.4) * 0.95));
          });
        } else if (fx.kind === 'cheers') {
          if (fx.core) {
            fx.core.rotation.y += dt * 3.6;
            fx.core.rotation.z += dt * 2.2;
            fx.core.scale.setScalar(0.85 + Math.sin(t * 10) * 0.2);
            setObjOpacity(fx.core, fadeOut);
          }
          fx.rings.forEach((ring) => {
            ring.scale.setScalar(0.45 + p * 3.4);
            setObjOpacity(ring, Math.max(0, (1 - p * 1.2) * 0.82));
          });
        }

        // Particle physics step
        if (fx.burstDone) {
          for (const pt of fx.particles) {
            pt.vy -= pt.gravity * dt;
            pt.vx *= Math.pow(pt.drag, dt * 60);
            pt.vy *= Math.pow(pt.drag, dt * 60);
            pt.vz *= Math.pow(pt.drag, dt * 60);
            const sway =
              pt.swayPhase !== undefined
                ? Math.sin(t * 4.5 + pt.swayPhase) * (pt.swayAmp || 0.5) * dt
                : 0;
            pt.mesh.position.x += pt.vx * dt + sway;
            pt.mesh.position.y += pt.vy * dt;
            pt.mesh.position.z += pt.vz * dt;
            pt.mesh.rotation.x += pt.rx * dt;
            pt.mesh.rotation.y += pt.ry * dt;
            pt.mesh.rotation.z += pt.rz * dt;
            pt.mesh.scale.setScalar(pt.baseScale * Math.max(0.15, fadeOut));
            setObjOpacity(pt.mesh, fx.kind === 'cheers' ? 0.72 * fadeOut : fadeOut);
          }
        }

        alive.push(fx);
      }

      effectsRef.current = alive;
      if (alive.length !== lastCountRef.current) {
        lastCountRef.current = alive.length;
        setActiveCount(alive.length);
      }
      if (alive.length > 0) {
        renderer.render(scene, camera);
        rafRef.current = requestAnimationFrame(tick);
      } else {
        renderer.clear();
        rafRef.current = null;
      }
    };

    startLoopRef.current = () => {
      if (rafRef.current === null) {
        lastFrameRef.current = performance.now();
        rafRef.current = requestAnimationFrame(tick);
      }
    };

    return () => {
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
      window.removeEventListener('resize', onResize);
      renderer.domElement.removeEventListener('webglcontextlost', onContextLost);
      for (const fx of effectsRef.current) {
        disposeEffect(fx, scene);
      }
      effectsRef.current = [];
      renderer.dispose();
      if (renderer.domElement.parentElement) {
        renderer.domElement.parentElement.removeChild(renderer.domElement);
      }
      sceneRef.current = null;
      cameraRef.current = null;
      rendererRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (webglFailed) return;
    const scene = sceneRef.current;
    const camera = cameraRef.current;
    if (!scene || !camera) return;

    const halfH = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * camera.position.z;
    const halfW = halfH * camera.aspect;
    let spawned = false;

    for (const rx of reactions) {
      if (seenIdsRef.current.has(rx.id)) continue;
      seenIdsRef.current.add(rx.id);
      if (seenIdsRef.current.size > 200) {
        const first = seenIdsRef.current.values().next().value;
        if (first) seenIdsRef.current.delete(first);
      }

      while (effectsRef.current.length >= MAX_ACTIVE_EFFECTS) {
        const oldest = effectsRef.current.shift();
        if (oldest) disposeEffect(oldest, scene);
      }

      effectsRef.current.push(buildReactionEffect(rx, scene, halfW));
      spawned = true;
    }

    if (spawned) {
      if (effectsRef.current.length !== lastCountRef.current) {
        lastCountRef.current = effectsRef.current.length;
        setActiveCount(effectsRef.current.length);
      }
      startLoopRef.current();
    }
  }, [reactions, webglFailed]);

  if (webglFailed) {
    const fallback: FallbackReaction[] = reactions.map((rx, idx) => ({
      ...rx,
      leftPercent: 12 + ((idx * 17 + rx.id.length * 13) % 76),
    }));
    return <GlobalReactionOverlay reactions={fallback} />;
  }

  return (
    <div
      ref={containerRef}
      data-testid="three-reaction-stage"
      data-webgl="true"
      data-active-count={activeCount}
      className="pointer-events-none fixed inset-0 z-[110] overflow-hidden"
      aria-hidden="true"
    />
  );
}
