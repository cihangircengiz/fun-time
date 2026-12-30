import * as THREE from 'three';
import { buildAvatarMesh } from '@fun-time/game-hirsizvar/client';
import { DEFAULT_AVATAR, type AvatarConfig } from '@fun-time/shared';
import {
  SPECIAL_TILE_META,
  computeBoardPathPoints,
  type BoardPathPoint,
} from '../../shared/boardLayout';
import type {
  GamePhase,
  PawnType,
  Player,
  SabotageType,
  SpecialTilePlacement,
  SpecialTileType,
  TeamId,
  TeamState,
} from '../../shared/types';
import { CameraController } from './CameraController';
import { ParticleEffects } from './ParticleEffects';
import { createPawnInstance, type PawnInstance } from './PawnModels';

export interface SceneSnapshot {
  phase: GamePhase;
  targetScore: number;
  specialTilesEnabled: boolean;
  specialTiles: SpecialTilePlacement[];
  teams: Record<TeamId, TeamState>;
  players: Player[];
  activeTeamId: TeamId | null;
  remainingMs: number;
  activeSabotageType?: SabotageType | null;
}

function makePopupTexture(text: string, colorHex: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 96;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, 256, 96);
  ctx.font = '900 46px Outfit, Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineWidth = 10;
  ctx.strokeStyle = 'rgba(7,15,34,0.92)';
  ctx.lineJoin = 'round';
  ctx.strokeText(text, 128, 50);
  ctx.fillStyle = colorHex;
  ctx.fillText(text, 128, 50);
  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  return tex;
}

function makeRadialGlowTexture(hex: string, strength = 0.85): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  const c = new THREE.Color(hex);
  const r = Math.round(c.r * 255);
  const g = Math.round(c.g * 255);
  const b = Math.round(c.b * 255);
  const grad = ctx.createRadialGradient(64, 64, 2, 64, 64, 62);
  grad.addColorStop(0, `rgba(255,255,255,${strength})`);
  grad.addColorStop(0.28, `rgba(${r},${g},${b},${strength * 0.78})`);
  grad.addColorStop(1, `rgba(${r},${g},${b},0)`);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  return tex;
}

function makeWindowTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 64;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(32, 32, 4, 32, 32, 42);
  grad.addColorStop(0, '#fff7cc');
  grad.addColorStop(0.6, '#fbbf24');
  grad.addColorStop(1, '#b45309');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 64, 64);

  // Dark wooden mullion cross
  ctx.strokeStyle = '#451a03';
  ctx.lineWidth = 6;
  ctx.strokeRect(3, 3, 58, 58);
  ctx.beginPath();
  ctx.moveTo(32, 0);
  ctx.lineTo(32, 64);
  ctx.moveTo(0, 32);
  ctx.lineTo(64, 32);
  ctx.stroke();

  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  return tex;
}

function makeIceTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(128, 128, 18, 128, 128, 130);
  grad.addColorStop(0, '#bae6fd');
  grad.addColorStop(0.6, '#7dd3fc');
  grad.addColorStop(1, '#38bdf8');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 256);

  // Delicate skate swirls
  ctx.strokeStyle = 'rgba(255,255,255,0.42)';
  ctx.lineWidth = 2.5;
  for (let i = 0; i < 12; i++) {
    ctx.beginPath();
    ctx.arc(
      128 + Math.sin(i * 1.4) * 52,
      128 + Math.cos(i * 1.9) * 44,
      16 + (i % 4) * 14,
      i * 0.5,
      i * 0.5 + Math.PI * 0.75,
    );
    ctx.stroke();
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  return tex;
}

function makeCandyStripeTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 64;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#fffdf7';
  ctx.fillRect(0, 0, 64, 64);
  ctx.fillStyle = '#dc2626';
  for (let i = -64; i < 128; i += 24) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i + 12, 0);
    ctx.lineTo(i - 52, 64);
    ctx.lineTo(i - 64, 64);
    ctx.closePath();
    ctx.fill();
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(1, 3);
  tex.needsUpdate = true;
  return tex;
}

function makeLabelTexture(text: string, bg: string, fg: string, border = '#fde68a'): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = bg;
  ctx.beginPath();
  ctx.arc(64, 64, 56, 0, Math.PI * 2);
  ctx.fill();
  ctx.lineWidth = 9;
  ctx.strokeStyle = border;
  ctx.stroke();

  ctx.fillStyle = fg;
  ctx.font = 'bold 54px Outfit, Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, 64, 67);

  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  return tex;
}

function makeEmojiTexture(emoji: string, bg: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(64, 50, 8, 64, 64, 58);
  grad.addColorStop(0, '#ffffff');
  grad.addColorStop(0.28, bg);
  grad.addColorStop(1, '#0f172a');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(64, 64, 55, 0, Math.PI * 2);
  ctx.fill();
  ctx.lineWidth = 6;
  ctx.strokeStyle = '#fef08a';
  ctx.stroke();

  ctx.font = '60px "Segoe UI Emoji", "Apple Color Emoji", Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(emoji, 64, 68);

  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  return tex;
}

function makeStartSignTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 80;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#0f2948';
  ctx.beginPath();
  ctx.roundRect(4, 4, 248, 72, 20);
  ctx.fill();
  ctx.lineWidth = 6;
  ctx.strokeStyle = '#fbbf24';
  ctx.stroke();
  ctx.fillStyle = '#fef08a';
  ctx.font = '900 36px Outfit, Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('BAŞLANGIÇ', 128, 42);
  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  return tex;
}

function makeTeamBannerTexture(name: string, count: number, colorHex: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, 512, 128);
  ctx.fillStyle = 'rgba(7, 15, 36, 0.88)';
  ctx.beginPath();
  ctx.roundRect(10, 14, 492, 100, 32);
  ctx.fill();
  ctx.lineWidth = 8;
  ctx.strokeStyle = colorHex;
  ctx.stroke();

  const label = `${name} · ${count}`;
  ctx.font = '900 42px Outfit, Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#fffdf7';
  ctx.fillText(label.length > 22 ? `${label.slice(0, 21)}…` : label, 256, 66);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function makeNameplateTexture(name: string, colorHex: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 320;
  canvas.height = 84;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, 320, 84);
  ctx.fillStyle = 'rgba(9, 17, 38, 0.86)';
  ctx.beginPath();
  ctx.roundRect(10, 10, 300, 64, 24);
  ctx.fill();
  ctx.lineWidth = 5;
  ctx.strokeStyle = colorHex;
  ctx.stroke();

  const clean = name.length > 14 ? `${name.slice(0, 13)}…` : name;
  ctx.font = '800 32px Outfit, Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#f8fafc';
  ctx.fillText(clean, 160, 44);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function makeVsBadgeTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(128, 128, 18, 128, 128, 118);
  grad.addColorStop(0, '#fef08a');
  grad.addColorStop(0.55, '#f59e0b');
  grad.addColorStop(1, '#b45309');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(128, 128, 108, 0, Math.PI * 2);
  ctx.fill();
  ctx.lineWidth = 12;
  ctx.strokeStyle = '#fffdf7';
  ctx.stroke();

  ctx.fillStyle = '#0f172a';
  ctx.font = '900 96px Outfit, Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('VS', 128, 134);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

interface PawnAnimState {
  instance: PawnInstance | null;
  pawnType: PawnType | null;
  color: string;
  startPos: THREE.Vector3;
  endPos: THREE.Vector3;
  moveProgress: number;
  isMoving: boolean;
  shakeTimer: number;
  landBounceTimer: number;
  spinTimer: number;
  hopQueue: number[];
  displayedScore: number;
}

interface FloatingIcon {
  sprite: THREE.Sprite;
  sculpture: THREE.Object3D;
  baseY: number;
  phase: number;
}

interface TileRef {
  index: number;
  inlayMat: THREE.MeshStandardMaterial;
  baseColor: number;
  baseEmissive: number;
  baseEmissiveInt: number;
  isSpecialOrEnd: boolean;
}

interface FlyingSnowball {
  mesh: THREE.Mesh;
  start: THREE.Vector3;
  end: THREE.Vector3;
  progress: number;
  targetTeamId?: TeamId;
}

interface ShieldWave {
  mesh: THREE.Mesh;
  progress: number;
}

interface ImpactRing {
  mesh: THREE.Mesh;
  progress: number;
}

interface FloatingPopup {
  sprite: THREE.Sprite;
  baseY: number;
  progress: number;
}

interface PineTreeRef {
  group: THREE.Group;
  phase: number;
}

export class WinterBoardScene {
  private readonly container: HTMLElement;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly cameraCtrl: CameraController;
  private readonly particles: ParticleEffects;
  private readonly detachPointer: () => void;
  private readonly resizeObserver: ResizeObserver;

  private readonly boardGroup = new THREE.Group();
  private readonly lobbyStageGroup = new THREE.Group();
  private lobbyAvatarEntries: Array<{
    root: THREE.Group;
    baseY: number;
    phase: number;
    teamId: TeamId;
  }> = [];
  private vsBadgeGroup: THREE.Group | null = null;
  private lastLobbyKey = '';
  private readonly sharedWindowTex: THREE.CanvasTexture;
  private readonly sharedWarmGlowTex: THREE.CanvasTexture;
  private readonly sharedCandyTex: THREE.CanvasTexture;
  private readonly auroraMaterials: THREE.ShaderMaterial[] = [];
  private readonly treeLights: Array<{
    mesh: THREE.Mesh;
    mat: THREE.MeshStandardMaterial;
    halo: THREE.Sprite;
    baseColor: THREE.Color;
    offset: number;
  }> = [];
  private readonly fairyBulbs: Array<{
    mat: THREE.MeshBasicMaterial;
    halo: THREE.Sprite;
    offset: number;
  }> = [];
  private readonly floatingIcons: FloatingIcon[] = [];
  private readonly smokePuffs: Array<{
    mesh: THREE.Mesh;
    baseX: number;
    baseY: number;
    baseZ: number;
    offset: number;
  }> = [];
  private readonly tileRefs: TileRef[] = [];
  private readonly snowballs: FlyingSnowball[] = [];
  private readonly shieldWaves: ShieldWave[] = [];
  private readonly impactRings: ImpactRing[] = [];
  private readonly popups: FloatingPopup[] = [];
  private readonly pineTrees: PineTreeRef[] = [];
  private lastActiveTeamId: TeamId | null = null;

  private starGroup: THREE.Group | null = null;
  private treeLightPoint: THREE.PointLight | null = null;
  private starPointRef: THREE.Points | null = null;
  private plazaPos = new THREE.Vector3(0, 2.4, -9.6);

  private pathPoints: BoardPathPoint[] = [];
  private lastBoardKey = '';
  private snapshot: SceneSnapshot;

  private readonly pawns: Record<TeamId, PawnAnimState> = {
    teamA: {
      instance: null,
      pawnType: null,
      color: '#ef4444',
      startPos: new THREE.Vector3(),
      endPos: new THREE.Vector3(),
      moveProgress: 1,
      isMoving: false,
      shakeTimer: 0,
      landBounceTimer: 0,
      spinTimer: 0,
      hopQueue: [],
      displayedScore: 0,
    },
    teamB: {
      instance: null,
      pawnType: null,
      color: '#10b981',
      startPos: new THREE.Vector3(),
      endPos: new THREE.Vector3(),
      moveProgress: 1,
      isMoving: false,
      shakeTimer: 0,
      landBounceTimer: 0,
      spinTimer: 0,
      hopQueue: [],
      displayedScore: 0,
    },
  };

  private rafId: number | null = null;
  private lastTime = performance.now();
  private elapsed = 0;
  private disposed = false;

  constructor(container: HTMLElement, initialSnapshot: SceneSnapshot, onFireworkPop?: () => void) {
    this.container = container;
    this.snapshot = initialSnapshot;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x091632);
    this.scene.fog = new THREE.FogExp2(0x0e2042, 0.0102);

    this.sharedWindowTex = makeWindowTexture();
    this.sharedWarmGlowTex = makeRadialGlowTexture('#fbbf24', 0.85);
    this.sharedCandyTex = makeCandyStripeTexture();

    const w = Math.max(1, container.clientWidth);
    const h = Math.max(1, container.clientHeight);
    this.camera = new THREE.PerspectiveCamera(43, w / h, 0.5, 190);

    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: 'high-performance',
    });
    this.renderer.setSize(w, h);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.15;
    container.appendChild(this.renderer.domElement);

    this.cameraCtrl = new CameraController(this.camera);
    this.detachPointer = this.cameraCtrl.attachPointer(this.renderer.domElement);

    this.particles = new ParticleEffects(onFireworkPop);
    this.scene.add(this.particles.group);
    this.scene.add(this.boardGroup);
    this.scene.add(this.lobbyStageGroup);

    this.buildSkyAndAurora();
    this.buildEnvironment();
    this.rebuildBoard(
      initialSnapshot.targetScore,
      initialSnapshot.specialTiles,
      initialSnapshot.specialTilesEnabled,
    );
    this.rebuildLobbyStage();
    this.syncPawns(initialSnapshot.teams, true);
    this.updateTrailLights(initialSnapshot.teams);

    this.resizeObserver = new ResizeObserver(() => this.handleResize());
    this.resizeObserver.observe(container);

    this.lastTime = performance.now();
    this.loop(this.lastTime);
  }

  private buildSkyAndAurora(): void {
    // Twilight gradient Sky Dome
    const skyGeo = new THREE.SphereGeometry(95, 24, 16);
    const skyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: {
        uTop: { value: new THREE.Color(0x040a1a) },
        uMid: { value: new THREE.Color(0x102752) },
        uHorizon: { value: new THREE.Color(0x213d6e) },
      },
      vertexShader: `
        varying vec3 vWorldPos;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldPos = wp.xyz;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: `
        uniform vec3 uTop;
        uniform vec3 uMid;
        uniform vec3 uHorizon;
        varying vec3 vWorldPos;
        void main() {
          float h = clamp(normalize(vWorldPos).y, 0.0, 1.0);
          vec3 col = mix(uHorizon, uMid, smoothstep(0.0, 0.28, h));
          col = mix(col, uTop, smoothstep(0.28, 0.82, h));
          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });
    this.scene.add(new THREE.Mesh(skyGeo, skyMat));

    // Shimmering Aurora Borealis curtains behind the mountain ridge
    const auroraConfigs = [
      { z: -42, y: 20, w: 72, h: 16, rotY: 0.08, c1: 0x34d399, c2: 0x38bdf8, speed: 0.42 },
      { z: -46, y: 23, w: 66, h: 15, rotY: -0.14, c1: 0x2dd4bf, c2: 0xa855f7, speed: 0.34 },
    ];
    auroraConfigs.forEach((cfg, idx) => {
      const mat = new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        uniforms: {
          uTime: { value: idx * 3.1 },
          uSpeed: { value: cfg.speed },
          uColorA: { value: new THREE.Color(cfg.c1) },
          uColorB: { value: new THREE.Color(cfg.c2) },
        },
        vertexShader: `
          uniform float uTime;
          uniform float uSpeed;
          varying vec2 vUv;
          void main() {
            vUv = uv;
            vec3 pos = position;
            pos.z += sin(pos.x * 0.1 + uTime * uSpeed) * 3.8;
            pos.y += cos(pos.x * 0.07 + uTime * uSpeed * 0.7) * 1.1;
            gl_Position = projectionMatrix * modelViewMatrix * vec4(pos, 1.0);
          }
        `,
        fragmentShader: `
          uniform float uTime;
          uniform float uSpeed;
          uniform vec3 uColorA;
          uniform vec3 uColorB;
          varying vec2 vUv;
          void main() {
            float wave = 0.5 + 0.5 * sin(vUv.x * 16.0 + uTime * uSpeed * 1.5);
            float streak = 0.4 + 0.6 * sin(vUv.x * 38.0 - uTime * uSpeed * 1.1);
            float fadeX = smoothstep(0.0, 0.22, vUv.x) * smoothstep(1.0, 0.78, vUv.x);
            float fadeY = smoothstep(0.0, 0.3, vUv.y) * smoothstep(1.0, 0.18, vUv.y);
            vec3 col = mix(uColorA, uColorB, vUv.y * 0.8 + wave * 0.2);
            float alpha = fadeX * fadeY * (0.16 + 0.18 * wave * streak);
            gl_FragColor = vec4(col, alpha);
          }
        `,
      });
      this.auroraMaterials.push(mat);
      const plane = new THREE.Mesh(new THREE.PlaneGeometry(cfg.w, cfg.h, 28, 4), mat);
      plane.position.set(idx === 0 ? -4 : 6, cfg.y, cfg.z);
      plane.rotation.y = cfg.rotY;
      this.scene.add(plane);
    });

    // Twinkling Starfield
    const starCount = 520;
    const starPositions = new Float32Array(starCount * 3);
    for (let i = 0; i < starCount; i++) {
      const r = 70 + Math.random() * 20;
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.random() * Math.PI * 0.45;
      starPositions[i * 3] = Math.sin(phi) * Math.cos(theta) * r;
      starPositions[i * 3 + 1] = Math.cos(phi) * r + 4;
      starPositions[i * 3 + 2] = Math.sin(phi) * Math.sin(theta) * r;
    }
    const starGeo = new THREE.BufferGeometry();
    starGeo.setAttribute('position', new THREE.BufferAttribute(starPositions, 3));
    const starMat = new THREE.PointsMaterial({
      color: 0xfefce8,
      size: 0.6,
      transparent: true,
      opacity: 0.92,
      depthWrite: false,
    });
    const stars = new THREE.Points(starGeo, starMat);
    this.scene.add(stars);
    this.starPointRef = stars;

    // Moon + soft radiant halo
    const moon = new THREE.Mesh(
      new THREE.SphereGeometry(2.85, 22, 22),
      new THREE.MeshBasicMaterial({ color: 0xfef9c3 }),
    );
    moon.position.set(-24, 24.5, -40);
    this.scene.add(moon);

    const moonHalo = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: makeRadialGlowTexture('#fef08a', 0.55),
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    moonHalo.position.copy(moon.position);
    moonHalo.scale.set(14, 14, 1);
    this.scene.add(moonHalo);
  }

  private buildEnvironment(): void {
    // Moonlight blue + cozy village amber contrast lighting
    const hemi = new THREE.HemisphereLight(0x9ec5ff, 0x1e293b, 0.92);
    this.scene.add(hemi);

    const moonDir = new THREE.DirectionalLight(0xe0ecff, 1.5);
    moonDir.position.set(16, 28, 18);
    moonDir.castShadow = true;
    moonDir.shadow.mapSize.set(1024, 1024);
    moonDir.shadow.camera.near = 2;
    moonDir.shadow.camera.far = 85;
    moonDir.shadow.camera.left = -28;
    moonDir.shadow.camera.right = 28;
    moonDir.shadow.camera.top = 26;
    moonDir.shadow.camera.bottom = -26;
    moonDir.shadow.bias = -0.0008;
    this.scene.add(moonDir);

    const warmRim = new THREE.DirectionalLight(0xf59e0b, 0.52);
    warmRim.position.set(-22, 12, -16);
    this.scene.add(warmRim);

    // Vertex-colored rolling snow terrain (warm moonlit crests, cool blue hollows)
    const groundGeo = new THREE.PlaneGeometry(98, 78, 38, 30);
    const pos = groundGeo.attributes.position;
    const colors = new Float32Array(pos.count * 3);
    const crestCol = new THREE.Color(0xf4f8ff);
    const shadowCol = new THREE.Color(0xb0ccf0);
    const tmpCol = new THREE.Color();

    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const y = pos.getY(i);
      const hillRise = Math.max(0, (y - 6) * 0.085);
      const edgeLift = Math.max(0, (Math.hypot(x * 0.72, y) - 22) * 0.22);
      const wave = Math.sin(x * 0.16) * Math.cos(y * 0.18) * 0.36;
      const z = hillRise + edgeLift + wave - 0.1;
      pos.setZ(i, z);

      const t = Math.max(0, Math.min(1, (z + 0.5) / 2.2));
      tmpCol.copy(shadowCol).lerp(crestCol, t);
      colors[i * 3] = tmpCol.r;
      colors[i * 3 + 1] = tmpCol.g;
      colors[i * 3 + 2] = tmpCol.b;
    }
    groundGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    groundGeo.computeVertexNormals();

    const ground = new THREE.Mesh(
      groundGeo,
      new THREE.MeshStandardMaterial({
        vertexColors: true,
        roughness: 0.86,
        metalness: 0.04,
        flatShading: true,
      }),
    );
    ground.rotation.x = -Math.PI / 2;
    ground.receiveShadow = true;
    this.scene.add(ground);

    // Upgraded Frozen Pond with skate-swirl ice texture, snow rocks & wooden dock
    const iceTex = makeIceTexture();
    const pond = new THREE.Mesh(
      new THREE.CylinderGeometry(4.35, 4.35, 0.2, 24),
      new THREE.MeshStandardMaterial({
        map: iceTex,
        roughness: 0.14,
        metalness: 0.38,
        emissive: 0x0ea5e9,
        emissiveIntensity: 0.18,
      }),
    );
    pond.scale.set(1.25, 1, 0.86);
    pond.position.set(16.6, 0.05, 5.2);
    pond.receiveShadow = true;
    this.scene.add(pond);

    const rockMat = new THREE.MeshStandardMaterial({ color: 0x475569, flatShading: true, roughness: 0.9 });
    [
      [12.2, 4.2, 0.55], [13.5, 7.6, 0.45], [20.6, 3.0, 0.6],
      [21.2, 7.1, 0.48], [16.5, 8.7, 0.4],
    ].forEach(([rx, rz, rs]) => {
      const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(rs, 0), rockMat);
      rock.position.set(rx, rs * 0.35, rz);
      rock.scale.set(1.2, 0.65, 1);
      rock.castShadow = true;
      this.scene.add(rock);
    });

    const dockWood = new THREE.MeshStandardMaterial({ color: 0x78350f, roughness: 0.85, flatShading: true });
    for (let i = 0; i < 4; i++) {
      const plank = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.1, 0.34), dockWood);
      plank.position.set(13.0 + i * 0.42, 0.22, 5.2);
      plank.castShadow = true;
      this.scene.add(plank);
    }

    // Distant low-poly snowy mountain amphitheater
    const mtnMat = new THREE.MeshStandardMaterial({ color: 0x1a3458, flatShading: true, roughness: 0.92 });
    const capMat = new THREE.MeshStandardMaterial({ color: 0xe6f0ff, flatShading: true, roughness: 0.82 });
    [
      [-30, -29, 13, 18], [-13, -34, 15, 21], [11, -33, 14, 19],
      [29, -28, 12, 16], [-36, -12, 10, 14], [36, -12, 11, 14],
    ].forEach(([mx, mz, r, h]) => {
      const mtn = new THREE.Mesh(new THREE.ConeGeometry(r, h, 7), mtnMat);
      mtn.position.set(mx, h * 0.43, mz);
      this.scene.add(mtn);
      const cap = new THREE.Mesh(new THREE.ConeGeometry(r * 0.39, h * 0.39, 7), capMat);
      cap.position.set(mx, h * 0.73, mz);
      this.scene.add(cap);
    });

    // Cozy Winter Village Cottages
    const cottages: Array<[number, number, number, number]> = [
      [-17.8, -2.5, 0.55, 0x92400e],
      [-19.8, 7.3, 0.95, 0x7c2d12],
      [-13.0, -14.5, 0.3, 0x854d0e],
      [13.6, -13.9, -0.45, 0x9a3412],
      [19.0, -4.6, -0.82, 0x78350f],
      [19.4, 12.2, -1.2, 0x7f1d1d],
      [-16.4, 15.6, 1.35, 0x3f6212],
    ];
    cottages.forEach(([cx, cz, rot, wallColor], idx) => {
      this.addCottage(cx, cz, rot, wallColor, idx);
    });

    // Snow-capped Pine Forest
    const treeCoords: Array<[number, number, number]> = [
      [-23, -8, 1.32], [-22, 1, 1.1], [-24, 10, 1.24], [-15, 19, 1.02],
      [-11, -20, 1.45], [-4, -18, 1.12], [6, -19, 1.34], [14, -20, 1.24],
      [23, -10, 1.38], [24, -1, 1.16], [23, 8, 1.26], [14, 18, 1.08],
      [-11.5, 11.4, 0.85], [11.5, 12.6, 0.9], [-9.2, -6.5, 0.96], [10.4, -6.2, 0.92],
      [-15.4, -9.2, 1.08], [15.5, -9.4, 1.06], [-7.5, 17.5, 0.85], [7.8, 17.8, 0.82],
      [-21, -17, 1.5], [20, -17, 1.42], [-1.5, 19.5, 0.78], [2.5, 18.8, 0.72],
    ];
    treeCoords.forEach(([tx, tz, sc]) => this.addPineTree(tx, tz, sc));

    // Lantern Posts + Catenary Fairy-Light Strings!
    const lanterns: Array<[number, number]> = [
      [-13.5, 11.8],
      [12.4, 10.6],
      [-11.2, -1.2],
      [12.2, -1.6],
      [-6.8, -11.4],
      [6.8, -11.4],
    ];
    lanterns.forEach(([lx, lz]) => this.addLanternPost(lx, lz));

    this.addFairyString([-13.5, 2.7, 11.8], [-11.2, 2.7, -1.2]);
    this.addFairyString([12.4, 2.7, 10.6], [12.2, 2.7, -1.6]);
    this.addFairyString([-11.2, 2.7, -1.2], [-6.8, 2.7, -11.4]);
    this.addFairyString([12.2, 2.7, -1.6], [6.8, 2.7, -11.4]);
  }

  private addCottage(x: number, z: number, rotY: number, wallColor: number, idx: number): void {
    const group = new THREE.Group();
    const baseY = Math.max(0.1, (-z - 6) * 0.06);
    group.position.set(x, baseY, z);
    group.rotation.y = rotY;

    const wall = new THREE.Mesh(
      new THREE.BoxGeometry(3.3, 2.35, 2.65),
      new THREE.MeshStandardMaterial({ color: wallColor, flatShading: true, roughness: 0.8 }),
    );
    wall.position.y = 1.18;
    wall.castShadow = true;
    wall.receiveShadow = true;
    group.add(wall);

    // Timber eaves roof + thick snow blanket
    const eaves = new THREE.Mesh(
      new THREE.ConeGeometry(2.85, 2.18, 4),
      new THREE.MeshStandardMaterial({ color: 0x451a03, flatShading: true, roughness: 0.85 }),
    );
    eaves.rotation.y = Math.PI / 4;
    eaves.position.y = 3.16;
    group.add(eaves);

    const roofSnow = new THREE.Mesh(
      new THREE.ConeGeometry(2.74, 2.18, 4),
      new THREE.MeshStandardMaterial({ color: 0xf8fbff, flatShading: true, roughness: 0.72 }),
    );
    roofSnow.rotation.y = Math.PI / 4;
    roofSnow.position.y = 3.3;
    roofSnow.castShadow = true;
    group.add(roofSnow);

    // Mullioned glowing windows + soft golden halo glow
    const winMat = new THREE.MeshStandardMaterial({
      map: this.sharedWindowTex,
      emissive: 0xf59e0b,
      emissiveMap: this.sharedWindowTex,
      emissiveIntensity: 1.55,
      roughness: 0.25,
    });
    [-0.82, 0.82].forEach((wx) => {
      const win = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.74, 0.1), winMat);
      win.position.set(wx, 1.34, 1.33);
      group.add(win);

      const halo = new THREE.Sprite(
        new THREE.SpriteMaterial({
          map: this.sharedWarmGlowTex,
          transparent: true,
          opacity: 0.5,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        }),
      );
      halo.position.set(wx, 1.34, 1.48);
      halo.scale.set(1.9, 1.9, 1);
      group.add(halo);
    });

    // Door + cute festive evergreen wreath
    const door = new THREE.Mesh(
      new THREE.BoxGeometry(0.72, 1.15, 0.12),
      new THREE.MeshStandardMaterial({ color: 0x3b1506, roughness: 0.8 }),
    );
    door.position.set(0, 0.58, 1.33);
    group.add(door);

    const wreath = new THREE.Mesh(
      new THREE.TorusGeometry(0.16, 0.048, 6, 12),
      new THREE.MeshStandardMaterial({ color: 0x16a34a, roughness: 0.7 }),
    );
    wreath.position.set(0, 0.9, 1.41);
    group.add(wreath);

    const bow = new THREE.Mesh(
      new THREE.SphereGeometry(0.05, 6, 6),
      new THREE.MeshStandardMaterial({ color: 0xef4444 }),
    );
    bow.position.set(0, 0.74, 1.43);
    group.add(bow);

    // Chimney + smoke puffs
    const chimney = new THREE.Mesh(
      new THREE.BoxGeometry(0.58, 1.15, 0.58),
      new THREE.MeshStandardMaterial({ color: 0x64748b, flatShading: true }),
    );
    chimney.position.set(0.88, 3.42, -0.35);
    group.add(chimney);

    for (let k = 0; k < 2; k++) {
      const puff = new THREE.Mesh(
        new THREE.SphereGeometry(0.3, 8, 6),
        new THREE.MeshBasicMaterial({ color: 0xe2e8f0, transparent: true, opacity: 0.38 }),
      );
      puff.position.set(x + 0.6, baseY + 4.3, z - 0.2);
      this.scene.add(puff);
      this.smokePuffs.push({
        mesh: puff,
        baseX: puff.position.x,
        baseY: puff.position.y,
        baseZ: puff.position.z,
        offset: idx * 1.1 + k * 0.5,
      });
    }

    this.scene.add(group);
  }

  private addPineTree(x: number, z: number, scale: number): void {
    const group = new THREE.Group();
    const baseY = Math.max(0, (-z - 6) * 0.06);
    group.position.set(x, baseY, z);
    group.scale.setScalar(scale);

    const trunk = new THREE.Mesh(
      new THREE.CylinderGeometry(0.2, 0.28, 0.95, 6),
      new THREE.MeshStandardMaterial({ color: 0x5c3a21, flatShading: true }),
    );
    trunk.position.y = 0.48;
    group.add(trunk);

    const leafMat = new THREE.MeshStandardMaterial({ color: 0x155d35, flatShading: true, roughness: 0.78 });
    const snowCapMat = new THREE.MeshStandardMaterial({ color: 0xf4f8ff, flatShading: true, roughness: 0.76 });

    [
      { y: 1.5, r: 1.38, h: 1.85 },
      { y: 2.58, r: 1.08, h: 1.58 },
      { y: 3.48, r: 0.74, h: 1.32 },
    ].forEach((tier) => {
      const cone = new THREE.Mesh(new THREE.ConeGeometry(tier.r, tier.h, 7), leafMat);
      cone.position.y = tier.y;
      cone.castShadow = true;
      group.add(cone);

      const cap = new THREE.Mesh(new THREE.ConeGeometry(tier.r * 0.56, tier.h * 0.44, 7), snowCapMat);
      cap.position.y = tier.y + tier.h * 0.3;
      group.add(cap);
    });

    this.scene.add(group);
    this.pineTrees.push({ group, phase: x * 0.43 + z * 0.27 });
  }

  private addLanternPost(x: number, z: number): void {
    const group = new THREE.Group();
    group.position.set(x, 0, z);

    const post = new THREE.Mesh(
      new THREE.CylinderGeometry(0.085, 0.125, 2.7, 7),
      new THREE.MeshStandardMaterial({ color: 0x1e293b, metalness: 0.6, roughness: 0.45 }),
    );
    post.position.y = 1.35;
    group.add(post);

    const cap = new THREE.Mesh(
      new THREE.ConeGeometry(0.32, 0.25, 6),
      new THREE.MeshStandardMaterial({ color: 0x1e293b, metalness: 0.6 }),
    );
    cap.position.y = 2.95;
    group.add(cap);

    const lamp = new THREE.Mesh(
      new THREE.SphereGeometry(0.24, 10, 8),
      new THREE.MeshStandardMaterial({
        color: 0xfef9c3,
        emissive: 0xf59e0b,
        emissiveIntensity: 2.4,
      }),
    );
    lamp.position.y = 2.72;
    group.add(lamp);

    const halo = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: this.sharedWarmGlowTex,
        transparent: true,
        opacity: 0.72,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    halo.position.y = 2.72;
    halo.scale.set(2.4, 2.4, 1);
    group.add(halo);

    this.scene.add(group);
  }

  private addFairyString(a: [number, number, number], b: [number, number, number]): void {
    const start = new THREE.Vector3(...a);
    const end = new THREE.Vector3(...b);
    const mid = start.clone().lerp(end, 0.5);
    mid.y -= 1.05;
    const curve = new THREE.QuadraticBezierCurve3(start, mid, end);
    const cord = new THREE.Mesh(
      new THREE.TubeGeometry(curve, 16, 0.025, 4, false),
      new THREE.MeshBasicMaterial({ color: 0x0f172a }),
    );
    this.scene.add(cord);

    const count = 9;
    const bulbGeo = new THREE.SphereGeometry(0.085, 6, 5);
    for (let i = 1; i < count; i++) {
      const p = curve.getPoint(i / count);
      const colHex = i % 2 === 0 ? 0xfef08a : 0xfb923c;
      const mat = new THREE.MeshBasicMaterial({ color: colHex });
      const bulb = new THREE.Mesh(bulbGeo, mat);
      bulb.position.copy(p);
      this.scene.add(bulb);

      const halo = new THREE.Sprite(
        new THREE.SpriteMaterial({
          map: this.sharedWarmGlowTex,
          transparent: true,
          opacity: 0.6,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        }),
      );
      halo.position.copy(p);
      halo.scale.set(0.85, 0.85, 1);
      this.scene.add(halo);
      this.fairyBulbs.push({ mat, halo, offset: i * 0.8 + a[0] * 0.3 });
    }
  }

  private addStartArch(pt: BoardPathPoint): void {
    const group = new THREE.Group();
    group.position.set(pt.x, pt.y, pt.z);
    group.rotation.y = Math.atan2(pt.tangentX, pt.tangentZ);

    const poleMat = new THREE.MeshStandardMaterial({
      map: this.sharedCandyTex,
      roughness: 0.35,
    });
    const archMat = new THREE.MeshStandardMaterial({ color: 0x15803d, flatShading: true, roughness: 0.72 });

    [-1.25, 1.25].forEach((px) => {
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.16, 2.75, 10), poleMat);
      pole.position.set(px, 1.38, 0);
      pole.castShadow = true;
      group.add(pole);

      const topBall = new THREE.Mesh(
        new THREE.SphereGeometry(0.19, 10, 8),
        new THREE.MeshStandardMaterial({ color: 0xfbbf24, metalness: 0.8, roughness: 0.2 }),
      );
      topBall.position.set(px, 2.8, 0);
      group.add(topBall);
    });

    const arch = new THREE.Mesh(new THREE.TorusGeometry(1.25, 0.16, 8, 22, Math.PI), archMat);
    arch.position.set(0, 2.65, 0);
    arch.castShadow = true;
    group.add(arch);

    const signTex = makeStartSignTexture();
    const sign = new THREE.Sprite(new THREE.SpriteMaterial({ map: signTex, transparent: true }));
    sign.position.set(0, 3.65, 0);
    sign.scale.set(2.3, 0.72, 1);
    group.add(sign);

    this.boardGroup.add(group);
  }

  private createSpecialSculpture(type: SpecialTileType): THREE.Object3D {
    const g = new THREE.Group();
    const goldMat = new THREE.MeshStandardMaterial({
      color: 0xfbbf24,
      metalness: 0.8,
      roughness: 0.22,
      emissive: 0xd97706,
      emissiveIntensity: 0.3,
    });

    if (type === 'double_points') {
      const box = new THREE.Mesh(
        new THREE.BoxGeometry(0.46, 0.42, 0.46),
        new THREE.MeshStandardMaterial({ color: 0xf59e0b, emissive: 0xd97706, emissiveIntensity: 0.5 }),
      );
      const r1 = new THREE.Mesh(new THREE.BoxGeometry(0.49, 0.44, 0.11), new THREE.MeshStandardMaterial({ color: 0xdc2626 }));
      const r2 = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.44, 0.49), new THREE.MeshStandardMaterial({ color: 0xdc2626 }));
      g.add(box, r1, r2);
    } else if (type === 'extra_time') {
      const ring = new THREE.Mesh(
        new THREE.TorusGeometry(0.26, 0.06, 8, 18),
        new THREE.MeshStandardMaterial({ color: 0x38bdf8, emissive: 0x0284c7, emissiveIntensity: 0.75 }),
      );
      const inner = new THREE.Mesh(new THREE.OctahedronGeometry(0.13, 0), goldMat);
      g.add(ring, inner);
    } else if (type === 'pantomime') {
      const crystal = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.28, 0),
        new THREE.MeshStandardMaterial({ color: 0xc084fc, emissive: 0x9333ea, emissiveIntensity: 0.7 }),
      );
      const haloRing = new THREE.Mesh(new THREE.TorusGeometry(0.36, 0.03, 6, 16), goldMat);
      haloRing.rotation.x = Math.PI / 2;
      g.add(crystal, haloRing);
    } else if (type === 'headband') {
      const hatMat = new THREE.MeshStandardMaterial({
        color: 0xf43f5e,
        emissive: 0xe11d48,
        emissiveIntensity: 0.55,
        roughness: 0.3,
        metalness: 0.25,
      });
      const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.36, 0.06, 20), hatMat);
      brim.position.y = -0.1;
      const crown = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.25, 0.34, 20), hatMat);
      crown.position.y = 0.08;
      const band = new THREE.Mesh(new THREE.CylinderGeometry(0.252, 0.256, 0.075, 20), goldMat);
      band.position.y = -0.02;
      const haloRing = new THREE.Mesh(
        new THREE.TorusGeometry(0.4, 0.03, 6, 18),
        new THREE.MeshStandardMaterial({ color: 0xfda4af, emissive: 0xf43f5e, emissiveIntensity: 0.7 }),
      );
      haloRing.rotation.x = Math.PI / 2.6;
      g.add(brim, crown, band, haloRing);
    } else {
      const spire = new THREE.Mesh(
        new THREE.ConeGeometry(0.22, 0.56, 6),
        new THREE.MeshStandardMaterial({ color: 0x34d399, emissive: 0x059669, emissiveIntensity: 0.75 }),
      );
      const haloRing = new THREE.Mesh(new THREE.TorusGeometry(0.3, 0.03, 6, 16), goldMat);
      haloRing.rotation.x = Math.PI / 2;
      g.add(spire, haloRing);
    }
    return g;
  }

  private addGrandNewYearTree(plaza: BoardPathPoint): void {
    const group = new THREE.Group();
    group.position.set(plaza.x, plaza.y, plaza.z);

    // Ornate snow-stone plaza with glowing gold border ring
    const plazaDisc = new THREE.Mesh(
      new THREE.CylinderGeometry(4.8, 5.4, 0.72, 32),
      new THREE.MeshStandardMaterial({ color: 0xe6eefc, roughness: 0.58, metalness: 0.12 }),
    );
    plazaDisc.position.y = -0.35;
    plazaDisc.receiveShadow = true;
    group.add(plazaDisc);

    const goldRing = new THREE.Mesh(
      new THREE.TorusGeometry(4.82, 0.16, 12, 46),
      new THREE.MeshStandardMaterial({
        color: 0xfbbf24,
        emissive: 0xd97706,
        emissiveIntensity: 0.75,
        metalness: 0.8,
        roughness: 0.22,
      }),
    );
    goldRing.rotation.x = Math.PI / 2;
    goldRing.position.y = 0.04;
    group.add(goldRing);

    // Mini candy-cane perimeter posts around plaza
    const caneMat = new THREE.MeshStandardMaterial({ map: this.sharedCandyTex, roughness: 0.35 });
    for (let i = 0; i < 6; i++) {
      const a = -Math.PI * 0.85 + (i / 5) * Math.PI * 1.7;
      if (Math.sin(a) > 0.75) continue; // Keep path entrance open
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.1, 1.15, 8), caneMat);
      post.position.set(Math.cos(a) * 4.55, 0.58, Math.sin(a) * 4.55 - 0.5);
      group.add(post);
    }

    // Centerpiece 6-tier Grand Tree
    const tree = new THREE.Group();
    tree.position.set(0, 0, -1.75);

    const trunk = new THREE.Mesh(
      new THREE.CylinderGeometry(0.55, 0.78, 1.9, 9),
      new THREE.MeshStandardMaterial({ color: 0x451a03, flatShading: true }),
    );
    trunk.position.y = 0.95;
    tree.add(trunk);

    const pineMat = new THREE.MeshStandardMaterial({
      color: 0x147037,
      flatShading: true,
      roughness: 0.68,
    });
    const tiers = [
      { y: 2.35, r: 3.35, h: 2.8 },
      { y: 3.9, r: 2.8, h: 2.5 },
      { y: 5.3, r: 2.3, h: 2.2 },
      { y: 6.55, r: 1.78, h: 1.95 },
      { y: 7.65, r: 1.28, h: 1.75 },
      { y: 8.6, r: 0.82, h: 1.45 },
    ];
    tiers.forEach((t) => {
      const cone = new THREE.Mesh(new THREE.ConeGeometry(t.r, t.h, 12), pineMat);
      cone.position.y = t.y;
      cone.castShadow = true;
      tree.add(cone);
    });

    // Spiraling golden garland ribbon wrapping the tree!
    const garlandPts: THREE.Vector3[] = [];
    for (let i = 0; i <= 54; i++) {
      const u = i / 54;
      const y = 1.65 + u * 6.8;
      const radius = (3.15 * (1 - u * 0.82)) + 0.08;
      const theta = u * Math.PI * 8.0;
      garlandPts.push(new THREE.Vector3(Math.cos(theta) * radius, y, Math.sin(theta) * radius));
    }
    const garlandCurve = new THREE.CatmullRomCurve3(garlandPts);
    const garland = new THREE.Mesh(
      new THREE.TubeGeometry(garlandCurve, 90, 0.075, 5, false),
      new THREE.MeshStandardMaterial({
        color: 0xfde047,
        emissive: 0xd97706,
        emissiveIntensity: 0.85,
        metalness: 0.8,
        roughness: 0.25,
      }),
    );
    tree.add(garland);

    // Twinkling ornaments + soft glow halos (reacting intensely to final 15s!)
    const bulbPalette = [0xfef08a, 0xef4444, 0x38bdf8, 0xf472b6, 0x34d399];
    this.treeLights.length = 0;
    tiers.forEach((t, ti) => {
      const count = Math.max(4, 10 - ti);
      for (let i = 0; i < count; i++) {
        const a = (i / count) * Math.PI * 2 + ti * 0.55;
        const baseColor = new THREE.Color(bulbPalette[(i + ti) % bulbPalette.length]);
        const mat = new THREE.MeshStandardMaterial({
          color: baseColor,
          emissive: baseColor,
          emissiveIntensity: 1.65,
          roughness: 0.18,
          metalness: 0.3,
        });
        const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.18, 10, 8), mat);
        const br = t.r * 0.82;
        bulb.position.set(Math.cos(a) * br, t.y - t.h * 0.28, Math.sin(a) * br);
        tree.add(bulb);

        const halo = new THREE.Sprite(
          new THREE.SpriteMaterial({
            map: this.sharedWarmGlowTex,
            transparent: true,
            opacity: 0.5,
            blending: THREE.AdditiveBlending,
            depthWrite: false,
            color: baseColor,
          }),
        );
        halo.position.copy(bulb.position);
        halo.scale.set(0.95, 0.95, 1);
        tree.add(halo);
        this.treeLights.push({ mesh: bulb, mat, halo, baseColor, offset: i * 0.7 + ti * 1.1 });
      }
    });

    // Radiant Multi-Spike 3D Star Topper + starburst glow halo
    const starGroup = new THREE.Group();
    starGroup.position.y = 9.65;
    const starMat = new THREE.MeshStandardMaterial({
      color: 0xfef08a,
      emissive: 0xfbbf24,
      emissiveIntensity: 2.5,
      metalness: 0.65,
      roughness: 0.15,
    });
    const oct1 = new THREE.Mesh(new THREE.OctahedronGeometry(0.82, 0), starMat);
    const oct2 = new THREE.Mesh(new THREE.OctahedronGeometry(0.82, 0), starMat);
    oct2.rotation.y = Math.PI / 4;
    oct2.rotation.z = Math.PI / 4;
    starGroup.add(oct1, oct2);

    const starHalo = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: this.sharedWarmGlowTex,
        transparent: true,
        opacity: 0.9,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    starHalo.scale.set(4.5, 4.5, 1);
    starGroup.add(starHalo);
    tree.add(starGroup);
    this.starGroup = starGroup;

    // Warm Tree PointLight
    const light = new THREE.PointLight(0xfde68a, 10, 26, 1.35);
    light.position.set(0, 5.8, 1.4);
    tree.add(light);
    this.treeLightPoint = light;

    // Ribbon-wrapped gift boxes under the tree
    const giftColors = [0xef4444, 0x3b82f6, 0xf59e0b, 0x10b981, 0xa855f7, 0xec4899];
    const ribbonMat = new THREE.MeshStandardMaterial({ color: 0xfef08a, metalness: 0.65, roughness: 0.25 });
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 1.65 + 0.35;
      const h = 0.62 + (i % 3) * 0.22;
      const gx = Math.cos(a) * 2.35;
      const gz = Math.sin(a) * 2.15 + 0.65;
      const box = new THREE.Mesh(
        new THREE.BoxGeometry(0.88, h, 0.88),
        new THREE.MeshStandardMaterial({ color: giftColors[i % giftColors.length], roughness: 0.38 }),
      );
      box.position.set(gx, h / 2, gz);
      box.rotation.y = a;
      box.castShadow = true;
      tree.add(box);

      const rib = new THREE.Mesh(new THREE.BoxGeometry(0.92, h + 0.04, 0.14), ribbonMat);
      rib.position.copy(box.position);
      rib.rotation.y = a;
      tree.add(rib);
    }

    group.add(tree);
    this.boardGroup.add(group);
  }

  private clearBoardGroup(): void {
    this.floatingIcons.length = 0;
    this.treeLights.length = 0;
    this.tileRefs.length = 0;
    this.starGroup = null;
    this.treeLightPoint = null;

    while (this.boardGroup.children.length > 0) {
      const child = this.boardGroup.children.pop()!;
      child.traverse((obj) => {
        if (obj instanceof THREE.Mesh) {
          obj.geometry.dispose();
          if (Array.isArray(obj.material)) obj.material.forEach((m) => m.dispose());
          else obj.material.dispose();
        } else if (obj instanceof THREE.Sprite) {
          if (obj.material.map && obj.material.map !== this.sharedWarmGlowTex) {
            obj.material.map.dispose();
          }
          obj.material.dispose();
        }
      });
    }
  }

  private rebuildBoard(
    targetScore: number,
    specialTiles: SpecialTilePlacement[],
    specialTilesEnabled: boolean,
  ): void {
    const key = `${targetScore}|${specialTilesEnabled ? specialTiles.map((s) => `${s.index}:${s.type}`).join(',') : 'off'}`;
    if (key === this.lastBoardKey) return;
    this.lastBoardKey = key;

    this.clearBoardGroup();
    this.pathPoints = computeBoardPathPoints(targetScore);
    const specialMap = new Map<number, SpecialTileType>();
    if (specialTilesEnabled) {
      specialTiles.forEach((st) => specialMap.set(st.index, st.type));
    }

    // Double-layered warm glowing cobblestone snow-path ribbon
    const curvePts = this.pathPoints.map((p) => new THREE.Vector3(p.x, p.y - 0.14, p.z));
    const curve = new THREE.CatmullRomCurve3(curvePts);
    const pathTube = new THREE.Mesh(
      new THREE.TubeGeometry(curve, Math.max(90, targetScore * 3), 0.78, 6, false),
      new THREE.MeshStandardMaterial({ color: 0x1e3a5f, roughness: 0.85, metalness: 0.1 }),
    );
    pathTube.scale.y = 0.25;
    pathTube.position.y = 0.06;
    pathTube.receiveShadow = true;
    this.boardGroup.add(pathTube);

    const outerGeo = new THREE.CylinderGeometry(0.84, 0.92, 0.22, 18);
    const inlayGeo = new THREE.CylinderGeometry(0.68, 0.72, 0.1, 18);
    const rimMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.55, metalness: 0.15 });

    for (const pt of this.pathPoints) {
      const isStart = pt.index === 0;
      const isGoal = pt.index === targetScore;
      const specialType = specialMap.get(pt.index);
      const isMilestone = pt.index > 0 && !isGoal && pt.index % 5 === 0;

      let tileColor = pt.index % 2 === 0 ? 0x1d3b66 : 0x264e85;
      let emissive = 0x0f172a;
      let emissiveInt = 0.22;

      if (isStart) {
        tileColor = 0x0ea5e9;
        emissive = 0x0284c7;
        emissiveInt = 0.65;
      } else if (isGoal) {
        tileColor = 0xfbbf24;
        emissive = 0xf59e0b;
        emissiveInt = 1.05;
      } else if (specialType) {
        const meta = SPECIAL_TILE_META[specialType];
        tileColor = new THREE.Color(meta.color).getHex();
        emissive = tileColor;
        emissiveInt = 0.75;
      } else if (isMilestone) {
        tileColor = 0xe2e8f0;
        emissive = 0x94a3b8;
        emissiveInt = 0.4;
      }

      const outer = new THREE.Mesh(outerGeo, rimMat);
      outer.position.set(pt.x, pt.y - 0.1, pt.z);
      outer.receiveShadow = true;
      outer.castShadow = true;

      const inlayMat = new THREE.MeshStandardMaterial({
        color: tileColor,
        emissive,
        emissiveIntensity: emissiveInt,
        roughness: 0.35,
        metalness: specialType || isGoal ? 0.35 : 0.12,
      });
      const inlay = new THREE.Mesh(inlayGeo, inlayMat);
      inlay.position.set(pt.x, pt.y + 0.03, pt.z);
      inlay.receiveShadow = true;

      const sc = isGoal ? 1.4 : isStart || specialType ? 1.18 : 1;
      outer.scale.set(sc, 1, sc);
      inlay.scale.set(sc, 1, sc);
      this.boardGroup.add(outer, inlay);

      this.tileRefs.push({
        index: pt.index,
        inlayMat,
        baseColor: tileColor,
        baseEmissive: emissive,
        baseEmissiveInt: emissiveInt,
        isSpecialOrEnd: isStart || isGoal || Boolean(specialType),
      });

      if (isMilestone) {
        const tex = makeLabelTexture(String(pt.index), '#0b1933', '#fef08a');
        const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true }));
        sprite.position.set(pt.x, pt.y + 0.56, pt.z);
        sprite.scale.set(0.84, 0.84, 1);
        this.boardGroup.add(sprite);
      }

      // Special Tile Spotlight Pillar + Rotating 3D Sculpture + Icon Badge
      if (specialType) {
        const meta = SPECIAL_TILE_META[specialType];
        const pillar = new THREE.Mesh(
          new THREE.CylinderGeometry(0.65, 0.85, 2.2, 16, 1, true),
          new THREE.MeshBasicMaterial({
            color: meta.color,
            transparent: true,
            opacity: 0.18,
            side: THREE.DoubleSide,
            blending: THREE.AdditiveBlending,
            depthWrite: false,
          }),
        );
        pillar.position.set(pt.x, pt.y + 1.15, pt.z);
        this.boardGroup.add(pillar);

        const sculpture = this.createSpecialSculpture(specialType);
        sculpture.position.set(pt.x, pt.y + 0.92, pt.z);
        this.boardGroup.add(sculpture);

        const tex = makeEmojiTexture(meta.emoji, meta.color);
        const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true }));
        sprite.position.set(pt.x, pt.y + 1.72, pt.z);
        sprite.scale.set(0.86, 0.86, 1);
        this.boardGroup.add(sprite);
        this.floatingIcons.push({
          sprite,
          sculpture,
          baseY: pt.y + 0.92,
          phase: pt.index * 0.65,
        });
      }
    }

    // Festive Candy-Cane Start Arch straddling tile 0
    if (this.pathPoints[0]) {
      this.addStartArch(this.pathPoints[0]);
    }

    // Centerpiece Grand New Year Tree Plaza at final tile
    const lastPt = this.pathPoints[this.pathPoints.length - 1];
    this.plazaPos.set(lastPt.x, lastPt.y, lastPt.z);
    this.addGrandNewYearTree(lastPt);
  }

  private updateTrailLights(teams: Record<TeamId, TeamState>): void {
    const lead = Math.max(teams.teamA.score, teams.teamB.score);
    for (const tr of this.tileRefs) {
      if (tr.isSpecialOrEnd) continue;
      if (tr.index <= lead && lead > 0) {
        tr.inlayMat.emissive.setHex(0xfbbf24);
        tr.inlayMat.emissiveIntensity = 0.5;
      } else {
        tr.inlayMat.emissive.setHex(tr.baseEmissive);
        tr.inlayMat.emissiveIntensity = tr.baseEmissiveInt;
      }
    }
  }

  private getTilePosition(score: number, teamId: TeamId, teams: Record<TeamId, TeamState>): THREE.Vector3 {
    const idx = Math.max(0, Math.min(this.pathPoints.length - 1, score));
    const pt = this.pathPoints[idx] || { x: 0, y: 0.3, z: 0, tangentX: 1, tangentZ: 0 };
    const sameTile = teams.teamA.score === teams.teamB.score;
    const offsetMag = sameTile ? 0.66 : 0.0;
    const side = teamId === 'teamA' ? -1 : 1;
    const perpX = -pt.tangentZ * side * offsetMag;
    const perpZ = pt.tangentX * side * offsetMag;
    return new THREE.Vector3(pt.x + perpX, pt.y + 0.08, pt.z + perpZ);
  }

  private syncPawns(teams: Record<TeamId, TeamState>, instant = false): void {
    (['teamA', 'teamB'] as TeamId[]).forEach((teamId) => {
      const team = teams[teamId];
      const state = this.pawns[teamId];

      if (!state.instance || state.pawnType !== team.pawn || state.color !== team.color) {
        if (state.instance) {
          this.scene.remove(state.instance.group);
          state.instance.dispose();
        }
        state.instance = createPawnInstance(team.pawn, team.color, team.name, team.score);
        state.pawnType = team.pawn;
        state.color = team.color;
        this.scene.add(state.instance.group);
        instant = true;
      } else {
        state.instance.updateBadge(team.name, team.score, team.color);
      }

      const targetPos = this.getTilePosition(team.score, teamId, teams);

      if (instant) {
        state.instance.group.position.copy(targetPos);
        state.startPos.copy(targetPos);
        state.endPos.copy(targetPos);
        state.moveProgress = 1;
        state.isMoving = false;
        state.hopQueue.length = 0;
        state.landBounceTimer = 0;
        state.displayedScore = team.score;
      } else if (team.score !== state.displayedScore) {
        const delta = team.score - state.displayedScore;
        const fromIdx = state.displayedScore;
        const toIdx = team.score;
        state.displayedScore = team.score;
        state.hopQueue.length = 0;

        // Queue step-by-step tile hops (capped at 4 intermediate steps for big summary edits)
        const absDelta = Math.abs(delta);
        if (absDelta >= 2 && absDelta <= 4) {
          const step = delta > 0 ? 1 : -1;
          for (let s = fromIdx + step; s !== toIdx; s += step) {
            state.hopQueue.push(s);
          }
        }
        state.hopQueue.push(toIdx);

        if (!state.isMoving) {
          this.startNextHop(teamId, teams);
        }

        if (delta > 0) {
          if (delta >= 2) this.cameraCtrl.triggerPunch(-3.0, 0.52);
          this.particles.spawnBurst(
            targetPos,
            delta >= 2 ? 0xfbbf24 : team.accentColor,
            delta >= 2 ? 78 : 46,
            delta >= 2 ? 7.8 : 5.6,
          );
        } else {
          state.shakeTimer = 0.54;
          this.cameraCtrl.triggerShake(0.48, 0.3);
          this.particles.spawnBurst(state.startPos, 0xef4444, 42, 5.2);
        }
      } else {
        state.endPos.copy(targetPos);
        if (!state.isMoving && state.hopQueue.length === 0) {
          state.instance.group.position.lerp(targetPos, 0.25);
        }
      }

      const idx = Math.max(0, Math.min(this.pathPoints.length - 1, team.score));
      const pt = this.pathPoints[idx];
      if (pt) {
        state.instance.group.rotation.y = Math.atan2(pt.tangentX, pt.tangentZ);
      }
    });
  }

  private startNextHop(teamId: TeamId, teams: Record<TeamId, TeamState>): void {
    const state = this.pawns[teamId];
    if (!state.instance || state.hopQueue.length === 0) return;
    const nextIdx = state.hopQueue.shift()!;
    state.startPos.copy(state.instance.group.position);
    state.endPos.copy(this.getTilePosition(nextIdx, teamId, teams));
    state.moveProgress = 0;
    state.isMoving = true;
  }

  private spawnImpactRing(pos: THREE.Vector3, colorHex: number): void {
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(0.42, 0.62, 26),
      new THREE.MeshBasicMaterial({
        color: colorHex,
        transparent: true,
        opacity: 0.9,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(pos.x, pos.y + 0.08, pos.z);
    this.scene.add(ring);
    this.impactRings.push({ mesh: ring, progress: 0 });
  }

  private spawnPopup(pos: THREE.Vector3, text: string, colorHex: string): void {
    const tex = makePopupTexture(text, colorHex);
    const mat = new THREE.SpriteMaterial({
      map: tex,
      transparent: true,
      depthTest: false,
    });
    const sprite = new THREE.Sprite(mat);
    sprite.renderOrder = 30;
    const baseY = pos.y + 3.2;
    sprite.position.set(pos.x, baseY, pos.z);
    sprite.scale.set(2.4, 0.9, 1);
    this.scene.add(sprite);
    this.popups.push({ sprite, baseY, progress: 0 });
  }

  public updateSnapshot(next: SceneSnapshot): void {
    if (
      next.activeTeamId &&
      next.activeTeamId !== this.lastActiveTeamId &&
      (next.phase === 'ready' || next.phase === 'countdown')
    ) {
      this.pawns[next.activeTeamId].spinTimer = 0.65;
    }
    this.lastActiveTeamId = next.activeTeamId;
    this.snapshot = next;
    this.rebuildBoard(next.targetScore, next.specialTiles, next.specialTilesEnabled);
    this.rebuildLobbyStage();
    this.syncPawns(next.teams, false);
    this.updateTrailLights(next.teams);
  }

  private clearLobbyStage(): void {
    this.lobbyAvatarEntries = [];
    this.vsBadgeGroup = null;
    while (this.lobbyStageGroup.children.length > 0) {
      const child = this.lobbyStageGroup.children.pop()!;
      child.traverse((obj) => {
        if (obj instanceof THREE.Mesh) {
          obj.geometry?.dispose();
          const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
          for (const m of mats) {
            if (!m) continue;
            const std = m as THREE.MeshStandardMaterial;
            if (std.map && std.map !== this.sharedCandyTex && std.map !== this.sharedWindowTex) {
              std.map.dispose();
            }
            m.dispose();
          }
        } else if (obj instanceof THREE.Sprite) {
          if (obj.material.map && obj.material.map !== this.sharedWarmGlowTex) {
            obj.material.map.dispose();
          }
          obj.material.dispose();
        }
      });
    }
  }

  private rebuildLobbyStage(): void {
    const isLobby = this.snapshot.phase === 'lobby';
    this.lobbyStageGroup.visible = isLobby;
    if (!isLobby) return;

    const teamA = this.snapshot.teams.teamA;
    const teamB = this.snapshot.teams.teamB;
    const players = this.snapshot.players || [];
    const lobbyKey = [
      teamA.name,
      teamA.color,
      teamB.name,
      teamB.color,
      ...players.map(
        (p) =>
          `${p.id}:${p.name}:${p.teamId}:${p.avatarConfig?.base ?? ''}:${p.avatarConfig?.color ?? ''}:${p.avatarConfig?.hat ?? ''}:${p.avatarConfig?.detail ?? ''}`,
      ),
    ].join('|');
    if (lobbyKey === this.lastLobbyKey) return;
    this.lastLobbyKey = lobbyKey;

    this.clearLobbyStage();

    const stageZ = 11.2;
    const teamCenters: Record<TeamId, number> = {
      teamA: -5.6,
      teamB: 5.6,
    };

    // Center racing divider strip leading toward the 3D winter village board
    const trackGroup = new THREE.Group();
    const stripeMatA = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.55 });
    const stripeMatB = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.65 });
    const tileGeo = new THREE.BoxGeometry(0.95, 0.14, 0.95);
    for (let rz = 0; rz < 6; rz++) {
      for (let rx = 0; rx < 2; rx++) {
        const checker = new THREE.Mesh(tileGeo, (rx + rz) % 2 === 0 ? stripeMatA : stripeMatB);
        checker.position.set((rx - 0.5) * 0.96, 0.08, stageZ - 2.4 + rz * 0.96);
        checker.receiveShadow = true;
        trackGroup.add(checker);
      }
    }
    const postGeo = new THREE.CylinderGeometry(0.14, 0.18, 3.2, 12);
    const postMat = new THREE.MeshStandardMaterial({
      map: this.sharedCandyTex,
      roughness: 0.4,
      metalness: 0.1,
    });
    for (const dir of [-1, 1]) {
      const post = new THREE.Mesh(postGeo, postMat);
      post.position.set(dir * 1.15, 1.65, stageZ - 0.3);
      post.castShadow = true;
      trackGroup.add(post);
    }
    this.lobbyStageGroup.add(trackGroup);

    // Floating rotating golden VS medallion
    const vsGroup = new THREE.Group();
    vsGroup.position.set(0, 2.95, stageZ - 0.25);
    const vsHalo = new THREE.Mesh(
      new THREE.TorusGeometry(1.12, 0.075, 12, 36),
      new THREE.MeshBasicMaterial({
        color: 0xfbbf24,
        transparent: true,
        opacity: 0.85,
        blending: THREE.AdditiveBlending,
      }),
    );
    vsGroup.add(vsHalo);
    const vsSprite = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: makeVsBadgeTexture(),
        transparent: true,
        depthWrite: false,
      }),
    );
    vsSprite.scale.set(2.05, 2.05, 1);
    vsGroup.add(vsSprite);
    this.vsBadgeGroup = vsGroup;
    this.lobbyStageGroup.add(vsGroup);

    // Build Left (Team A) and Right (Team B) competing stage pads + 3D player avatars
    (['teamA', 'teamB'] as TeamId[]).forEach((tid) => {
      const team = this.snapshot.teams[tid];
      const cx = teamCenters[tid];
      const teamPlayers = players.filter((p) => p.teamId === tid);

      const pad = new THREE.Mesh(
        new THREE.CylinderGeometry(3.8, 4.1, 0.28, 36),
        new THREE.MeshStandardMaterial({
          color: 0xe2e8f0,
          roughness: 0.48,
          metalness: 0.12,
        }),
      );
      pad.position.set(cx, 0.16, stageZ);
      pad.receiveShadow = true;
      pad.castShadow = true;
      this.lobbyStageGroup.add(pad);

      const innerDisc = new THREE.Mesh(
        new THREE.CylinderGeometry(3.25, 3.25, 0.06, 36),
        new THREE.MeshStandardMaterial({
          color: 0x0f172a,
          emissive: new THREE.Color(team.color),
          emissiveIntensity: 0.22,
          roughness: 0.35,
          metalness: 0.38,
        }),
      );
      innerDisc.position.set(cx, 0.31, stageZ);
      innerDisc.receiveShadow = true;
      this.lobbyStageGroup.add(innerDisc);

      const neonRing = new THREE.Mesh(
        new THREE.TorusGeometry(3.85, 0.11, 14, 48),
        new THREE.MeshStandardMaterial({
          color: new THREE.Color(team.color),
          emissive: new THREE.Color(team.color),
          emissiveIntensity: 1.15,
          roughness: 0.2,
          metalness: 0.5,
        }),
      );
      neonRing.rotation.x = Math.PI / 2;
      neonRing.position.set(cx, 0.3, stageZ);
      this.lobbyStageGroup.add(neonRing);

      // Subtle rim glow spotlight over each competing team stage
      const bannerSprite = new THREE.Sprite(
        new THREE.SpriteMaterial({
          map: makeTeamBannerTexture(team.name, teamPlayers.length, team.color),
          transparent: true,
          depthWrite: false,
        }),
      );
      bannerSprite.position.set(cx, 4.85, stageZ - 0.5);
      bannerSprite.scale.set(5.4, 1.35, 1);
      this.lobbyStageGroup.add(bannerSprite);

      // Render each joined player as their real 3D avatar facing the rival group
      const fallbackBases: AvatarConfig['base'][] = ['kardan_adam', 'geyik', 'penguen', 'elf'];
      teamPlayers.forEach((pl, idx) => {
        const count = teamPlayers.length;
        const row = idx >= 4 ? 1 : 0;
        const rowCount = row === 0 ? Math.min(count, 4) : Math.max(1, count - 4);
        const col = row === 0 ? idx : idx - 4;
        const frac = rowCount === 1 ? 0 : col / (rowCount - 1) - 0.5;
        const radius = row === 0 ? 1.95 : 2.95;
        const localX = frac * Math.min(4.6, rowCount * 1.55);
        const localZ = (row === 0 ? 0.55 : -0.95) - Math.cos(frac * Math.PI) * (radius * 0.22);

        const cfg: AvatarConfig = pl.avatarConfig ?? {
          ...DEFAULT_AVATAR,
          base: fallbackBases[idx % fallbackBases.length],
          color: team.color,
        };
        const root = new THREE.Group();
        const avatarMesh = buildAvatarMesh(cfg);
        avatarMesh.scale.setScalar(1.35);
        avatarMesh.rotation.y = tid === 'teamA' ? 0.34 : -0.34;
        root.add(avatarMesh);

        const nameSprite = new THREE.Sprite(
          new THREE.SpriteMaterial({
            map: makeNameplateTexture(pl.name, team.color),
            transparent: true,
            depthWrite: false,
          }),
        );
        nameSprite.position.set(0, 3.02, 0);
        nameSprite.scale.set(2.25, 0.59, 1);
        root.add(nameSprite);

        root.position.set(cx + localX, 0.36, stageZ + localZ);
        this.lobbyStageGroup.add(root);
        this.lobbyAvatarEntries.push({
          root,
          baseY: 0.36,
          phase: idx * 1.15 + (tid === 'teamB' ? 0.8 : 0),
          teamId: tid,
        });
      });
    });
  }

  public pulseEvent(
    type: 'correct' | 'taboo' | 'pass' | 'special',
    teamId?: TeamId,
    delta?: number,
  ): void {
    const tid: TeamId = teamId || this.snapshot.activeTeamId || 'teamA';
    const pawn = this.pawns[tid];
    const pos = pawn.instance ? pawn.instance.group.position.clone() : new THREE.Vector3(0, 1, 0);

    if (type === 'correct') {
      const d = delta && delta > 0 ? delta : 1;
      this.spawnImpactRing(pos, d >= 2 ? 0xfbbf24 : 0x34d399);
      this.spawnPopup(pos, d >= 2 ? `+${d} SÜPER!` : `+${d}`, d >= 2 ? '#fde047' : '#6ee7b7');
      this.particles.spawnBurst(pos, d >= 2 ? 0xfbbf24 : 0x34d399, d >= 2 ? 70 : 54, 6.6);
    } else if (type === 'taboo') {
      pawn.shakeTimer = 0.58;
      this.cameraCtrl.triggerShake(0.6, 0.36);
      this.spawnImpactRing(pos, 0xef4444);
      this.spawnPopup(pos, delta && delta < 0 ? `${delta} TABU!` : 'TABU!', '#fda4af');
      this.particles.spawnBurst(pos, 0xef4444, 52, 6.2);
    } else if (type === 'special') {
      this.cameraCtrl.triggerPunch(-3.4, 0.55);
      this.spawnImpactRing(pos, 0xfbbf24);
      this.spawnPopup(pos, '🎁 SÜRPRİZ!', '#fde047');
      this.particles.spawnBurst(pos, 0xfbbf24, 88, 7.8);
    } else {
      this.spawnPopup(pos, 'PAS', '#bae6fd');
      this.particles.spawnBurst(pos, 0x93c5fd, 28, 4.2);
    }
  }

  public launchSnowball(targetTeamId?: TeamId): void {
    const start = this.camera.position.clone();
    const forward = new THREE.Vector3();
    this.camera.getWorldDirection(forward);
    start.addScaledVector(forward, 3.2);
    start.x += (Math.random() - 0.5) * 8;
    start.y -= 1.8;

    const targetPawn = targetTeamId ? this.pawns[targetTeamId] : null;
    const end = targetPawn?.instance
      ? targetPawn.instance.group.position.clone().add(new THREE.Vector3(0, 1.15, 0))
      : this.plazaPos.clone().add(new THREE.Vector3((Math.random() - 0.5) * 4, 2.2, (Math.random() - 0.5) * 2));

    const mesh = new THREE.Mesh(
      new THREE.SphereGeometry(0.42, 12, 10),
      new THREE.MeshStandardMaterial({
        color: 0xffffff,
        emissive: 0xbae6fd,
        emissiveIntensity: 0.45,
        roughness: 0.65,
      }),
    );
    mesh.position.copy(start);
    this.scene.add(mesh);

    this.snowballs.push({
      mesh,
      start,
      end,
      progress: 0,
      targetTeamId,
    });
  }

  public triggerBellSparkle(): void {
    const target = this.snapshot.activeTeamId
      ? this.pawns[this.snapshot.activeTeamId].instance?.group.position.clone()
      : null;
    this.particles.spawnBurst(this.plazaPos.clone().add(new THREE.Vector3(0, 5.2, -1.2)), 0xfef08a, 54, 7.2);
    if (target) {
      this.particles.spawnBurst(target, 0xfbbf24, 32, 5.0);
    }
  }

  public triggerSabotageFx(type: SabotageType, teamId?: TeamId): void {
    const tid: TeamId = teamId || this.snapshot.activeTeamId || 'teamA';
    const pawn = this.pawns[tid];
    const pos = pawn.instance ? pawn.instance.group.position.clone() : this.plazaPos.clone();
    const color =
      type === 'freeze'
        ? 0x38bdf8
        : type === 'flip'
          ? 0xc084fc
          : type === 'blackout'
            ? 0x6366f1
            : 0xf59e0b;
    pawn.shakeTimer = 0.65;
    this.cameraCtrl.triggerShake(0.62, 0.36);
    this.cameraCtrl.triggerPunch(-2.6, 0.45);
    this.spawnImpactRing(pos, color);
    this.spawnPopup(
      pos,
      type === 'freeze'
        ? '🧊 BUZ!'
        : type === 'flip'
          ? '🙃 TERS!'
          : type === 'blackout'
            ? '🔦 KARARTMA!'
            : '🌪️ FIRTINA!',
      type === 'freeze' ? '#7dd3fc' : type === 'flip' ? '#e9d5ff' : type === 'blackout' ? '#c7d2fe' : '#fde68a',
    );
    this.particles.spawnBurst(pos, color, 88, 7.6);
  }

  public triggerShieldFx(teamId?: TeamId): void {
    const tid: TeamId = teamId || this.snapshot.activeTeamId || 'teamA';
    const pos = this.pawns[tid].instance?.group.position.clone() ?? this.plazaPos.clone();
    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(0.95, 0.14, 12, 32),
      new THREE.MeshBasicMaterial({
        color: 0x67e8f9,
        transparent: true,
        opacity: 0.95,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    ring.rotation.x = Math.PI / 2;
    ring.position.set(pos.x, pos.y + 0.9, pos.z);
    this.scene.add(ring);
    this.shieldWaves.push({ mesh: ring, progress: 0 });
    this.cameraCtrl.triggerPunch(-2.5, 0.44);
    this.spawnPopup(pos, '🛡️ KALKAN!', '#67e8f9');
    this.particles.spawnBurst(pos, 0x67e8f9, 58, 7.0);
    this.particles.spawnBurst(pos, 0xfef08a, 38, 5.4);
  }

  public triggerComboBurst(teamId: TeamId, combo: number): void {
    const p = this.pawns[teamId];
    const pos = p.instance?.group.position.clone() ?? this.plazaPos.clone();
    const count = Math.min(120, 52 + combo * 9);
    p.spinTimer = 0.55;
    this.cameraCtrl.triggerPunch(-3.1, 0.48);
    this.spawnImpactRing(pos, combo >= 5 ? 0xf97316 : 0xfbbf24);
    this.spawnPopup(pos, `🔥 SERİ x${combo}!`, combo >= 5 ? '#fdba74' : '#fde047');
    this.particles.spawnBurst(pos, combo >= 5 ? 0xf97316 : 0xfbbf24, count, 8.2);
  }

  private handleResize(): void {
    if (this.disposed) return;
    const w = Math.max(1, this.container.clientWidth);
    const h = Math.max(1, this.container.clientHeight);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  }

  private loop = (now: number): void => {
    if (this.disposed) return;
    this.rafId = requestAnimationFrame(this.loop);

    const dt = Math.min(0.05, (now - this.lastTime) / 1000);
    this.lastTime = now;
    this.elapsed += dt;

    // Update Aurora shader time
    for (const mat of this.auroraMaterials) {
      mat.uniforms.uTime.value = this.elapsed;
    }

    if (this.starPointRef) {
      (this.starPointRef.material as THREE.PointsMaterial).opacity =
        0.78 + Math.sin(this.elapsed * 1.4) * 0.14;
    }

    // Determine final-15-second urgency + live sabotage atmosphere
    const isPlaying = this.snapshot.phase === 'playing';
    const sabType = this.snapshot.activeSabotageType ?? null;
    const baseUrgency =
      isPlaying && this.snapshot.remainingMs > 0 && this.snapshot.remainingMs <= 15000
        ? Math.min(1, (15000 - this.snapshot.remainingMs) / 10000)
        : 0;
    const urgency = sabType === 'storm' ? Math.max(baseUrgency, 0.92) : baseUrgency;

    // Gentle living wind sway on pine trees
    const windAmp = 0.018 + urgency * 0.055;
    const windSpeed = 1.15 + urgency * 2.4;
    for (const pt of this.pineTrees) {
      pt.group.rotation.z = Math.sin(this.elapsed * windSpeed + pt.phase) * windAmp;
    }

    // Animate pawns (step-by-step hops + elastic squash-rebound + spin-hop!)
    (['teamA', 'teamB'] as TeamId[]).forEach((teamId) => {
      const p = this.pawns[teamId];
      if (!p.instance) return;

      if (p.isMoving) {
        const hopSpeed = p.hopQueue.length > 0 ? 3.2 : 2.5;
        p.moveProgress = Math.min(1, p.moveProgress + dt * hopSpeed);
        const t = p.moveProgress;
        const ease = t * t * (3 - 2 * t);
        p.instance.group.position.lerpVectors(p.startPos, p.endPos, ease);
        const hopHeight = Math.sin(t * Math.PI) * 1.95;
        p.instance.bodyGroup.position.y = hopHeight;
        p.instance.badgeSprite.position.y = 2.75 + hopHeight * 0.65;
        const stretch = 1 + Math.sin(t * Math.PI) * 0.2;
        p.instance.bodyGroup.scale.set(1 / Math.sqrt(stretch), stretch, 1 / Math.sqrt(stretch));

        if (p.moveProgress >= 1) {
          p.isMoving = false;
          p.instance.bodyGroup.position.y = 0;
          p.instance.badgeSprite.position.y = 2.75;
          p.landBounceTimer = 0.34;
          this.spawnImpactRing(p.instance.group.position, new THREE.Color(p.color).getHex());
          if (p.hopQueue.length > 0) {
            this.startNextHop(teamId, this.snapshot.teams);
          }
        }
      } else if (
        this.snapshot.phase === 'finished' &&
        this.snapshot.teams[teamId].score >= this.snapshot.targetScore
      ) {
        const bounce = Math.abs(Math.sin(this.elapsed * 5.2)) * 1.15;
        p.instance.bodyGroup.position.y = bounce;
        p.instance.badgeSprite.position.y = 2.75 + bounce * 0.8;
        p.instance.bodyGroup.scale.set(1, 1, 1);
      } else {
        const isActive =
          this.snapshot.activeTeamId === teamId &&
          (isPlaying || this.snapshot.phase === 'ready');
        const bob = isActive ? Math.abs(Math.sin(this.elapsed * 3.3)) * 0.2 : 0;
        p.instance.bodyGroup.position.y = bob;
        p.instance.badgeSprite.position.y = 2.75 + bob * 0.6;
        if (p.landBounceTimer > 0) {
          p.landBounceTimer = Math.max(0, p.landBounceTimer - dt);
          const bt = 1 - p.landBounceTimer / 0.34;
          const squash = Math.sin(bt * Math.PI * 2) * (1 - bt) * 0.24;
          const sy = Math.max(0.76, 1 - squash);
          const sxz = 1 / Math.sqrt(sy);
          p.instance.bodyGroup.scale.set(sxz, sy, sxz);
        } else {
          const breathe = 1 + Math.sin(this.elapsed * 2.5) * 0.025;
          p.instance.bodyGroup.scale.set(1 / Math.sqrt(breathe), breathe, 1 / Math.sqrt(breathe));
        }
      }

      if (p.spinTimer > 0) {
        p.spinTimer = Math.max(0, p.spinTimer - dt);
        const st = 1 - p.spinTimer / 0.65;
        p.instance.bodyGroup.rotation.y = Math.sin(st * Math.PI) * Math.PI * 2;
      } else {
        p.instance.bodyGroup.rotation.y = 0;
      }

      if (p.shakeTimer > 0) {
        p.shakeTimer = Math.max(0, p.shakeTimer - dt);
        p.instance.bodyGroup.rotation.z =
          Math.sin(this.elapsed * 46) * 0.3 * (p.shakeTimer / 0.58);
      } else {
        p.instance.bodyGroup.rotation.z = 0;
      }

      const isTurnTeam =
        (this.snapshot.phase === 'ready' ||
          this.snapshot.phase === 'countdown' ||
          this.snapshot.phase === 'playing') &&
        this.snapshot.activeTeamId === teamId;
      const ringMat = p.instance.ringMesh.material as THREE.MeshBasicMaterial;
      ringMat.opacity = isTurnTeam ? 0.6 + Math.sin(this.elapsed * 5.2) * 0.28 : 0;
    });

    // Special tile floating icons + rotating 3D sculptures
    for (const fi of this.floatingIcons) {
      const bob = Math.sin(this.elapsed * 2.4 + fi.phase) * 0.15;
      fi.sculpture.position.y = fi.baseY + bob;
      fi.sculpture.rotation.y += dt * 1.35;
      fi.sprite.position.y = fi.baseY + 0.82 + bob * 0.7;
    }

    // Fairy string lights twinkle
    for (const fb of this.fairyBulbs) {
      const op = 0.38 + 0.42 * (0.5 + 0.5 * Math.sin(this.elapsed * 2.8 + fb.offset));
      fb.halo.material.opacity = op;
    }

    // Chimney smoke
    for (const s of this.smokePuffs) {
      const cyc = (this.elapsed * 0.42 + s.offset) % 1;
      s.mesh.position.y = s.baseY + cyc * 2.6;
      s.mesh.position.x = s.baseX + Math.sin(this.elapsed + s.offset) * 0.4;
      s.mesh.scale.setScalar(0.55 + cyc * 1.25);
      (s.mesh.material as THREE.MeshBasicMaterial).opacity = (1 - cyc) * 0.36;
    }

    // Grand Tree twinkling bulbs + halos
    const flashSpeed = 2.6 + urgency * 11.5;
    for (const tl of this.treeLights) {
      const wave = 0.55 + 0.45 * Math.sin(this.elapsed * flashSpeed + tl.offset);
      if (urgency > 0.1) {
        const urgentColor = new THREE.Color(0xef4444).lerp(tl.baseColor, 1 - urgency * 0.75);
        tl.mat.emissive.copy(urgentColor);
        tl.mat.emissiveIntensity = 1.2 + wave * 2.8;
        tl.halo.material.color.copy(urgentColor);
        tl.halo.material.opacity = 0.45 + wave * 0.45;
      } else {
        tl.mat.emissive.copy(tl.baseColor);
        tl.mat.emissiveIntensity = 1.05 + wave * 1.6;
        tl.halo.material.color.copy(tl.baseColor);
        tl.halo.material.opacity = 0.3 + wave * 0.35;
      }
    }

    if (this.starGroup) {
      this.starGroup.rotation.y += dt * (0.95 + urgency * 3.0);
      const sc = 1 + Math.sin(this.elapsed * (3.2 + urgency * 8)) * 0.12;
      this.starGroup.scale.setScalar(sc);
    }

    if (this.treeLightPoint) {
      if (sabType === 'blackout') {
        this.treeLightPoint.color.setHex(0x6366f1);
        this.treeLightPoint.intensity = 4.2 + Math.sin(this.elapsed * 6) * 0.8;
      } else if (sabType === 'freeze') {
        this.treeLightPoint.color.setHex(0x38bdf8);
        this.treeLightPoint.intensity = 10.5 + Math.sin(this.elapsed * 5) * 1.4;
      } else if (baseUrgency > 0.1) {
        const pulse = 0.5 + 0.5 * Math.sin(this.elapsed * 9.8);
        this.treeLightPoint.color.setHex(0xef4444).lerp(new THREE.Color(0xfde68a), pulse * 0.38);
        this.treeLightPoint.intensity = 9 + pulse * 7;
      } else {
        this.treeLightPoint.color.setHex(0xfde68a);
        this.treeLightPoint.intensity = 9.5 + Math.sin(this.elapsed * 2.1) * 1.3;
      }
    }

    // Flying 3D snowballs with frosty comet trails!
    for (let i = this.snowballs.length - 1; i >= 0; i--) {
      const sb = this.snowballs[i];
      sb.progress += dt * 1.65;
      const t = Math.min(1, sb.progress);
      sb.mesh.position.lerpVectors(sb.start, sb.end, t);
      sb.mesh.position.y += Math.sin(t * Math.PI) * 5.2;
      sb.mesh.rotation.x += dt * 10;
      sb.mesh.rotation.z += dt * 8;
      if (Math.random() < 0.65) {
        this.particles.spawnBurst(sb.mesh.position.clone().add(new THREE.Vector3(0, -0.9, 0)), 0xe0f2fe, 2, 1.4);
      }

      if (t >= 1) {
        this.particles.spawnBurst(sb.end, 0xe0f2fe, 56, 6.6);
        if (sb.targetTeamId && this.pawns[sb.targetTeamId].shakeTimer < 0.25) {
          this.pawns[sb.targetTeamId].shakeTimer = 0.32;
        }
        this.scene.remove(sb.mesh);
        sb.mesh.geometry.dispose();
        (sb.mesh.material as THREE.Material).dispose();
        this.snowballs.splice(i, 1);
      }
    }

    // Expanding golden-cyan 3D Shield shockwave rings
    for (let i = this.shieldWaves.length - 1; i >= 0; i--) {
      const sw = this.shieldWaves[i];
      sw.progress += dt * 1.45;
      const t = Math.min(1, sw.progress);
      sw.mesh.scale.setScalar(1 + t * 3.4);
      sw.mesh.position.y += dt * 1.2;
      (sw.mesh.material as THREE.MeshBasicMaterial).opacity = (1 - t) * 0.95;
      if (t >= 1) {
        this.scene.remove(sw.mesh);
        sw.mesh.geometry.dispose();
        (sw.mesh.material as THREE.Material).dispose();
        this.shieldWaves.splice(i, 1);
      }
    }

    // 3D Tile Impact Ripple Rings
    for (let i = this.impactRings.length - 1; i >= 0; i--) {
      const ir = this.impactRings[i];
      ir.progress += dt * 2.1;
      const t = Math.min(1, ir.progress);
      ir.mesh.scale.setScalar(1 + t * 2.4);
      (ir.mesh.material as THREE.MeshBasicMaterial).opacity = (1 - t) * 0.85;
      if (t >= 1) {
        this.scene.remove(ir.mesh);
        ir.mesh.geometry.dispose();
        (ir.mesh.material as THREE.Material).dispose();
        this.impactRings.splice(i, 1);
      }
    }

    // 3D Floating Score Popups
    for (let i = this.popups.length - 1; i >= 0; i--) {
      const fp = this.popups[i];
      fp.progress += dt * 0.92;
      const t = Math.min(1, fp.progress);
      fp.sprite.position.y = fp.baseY + t * 2.15;
      const scPop = t < 0.16 ? 0.55 + (t / 0.16) * 0.65 : t < 0.28 ? 1.2 - ((t - 0.16) / 0.12) * 0.2 : 1.0;
      fp.sprite.scale.set(2.4 * scPop, 0.9 * scPop, 1);
      fp.sprite.material.opacity = t > 0.62 ? Math.max(0, 1 - (t - 0.62) / 0.38) : 1;
      if (t >= 1) {
        this.scene.remove(fp.sprite);
        fp.sprite.material.map?.dispose();
        fp.sprite.material.dispose();
        this.popups.splice(i, 1);
      }
    }

    // Animate competing 3D avatars & VS gate during Lobby phase
    if (this.snapshot.phase === 'lobby' && this.lobbyStageGroup.visible) {
      for (const entry of this.lobbyAvatarEntries) {
        const cheer = Math.abs(Math.sin(this.elapsed * 3.1 + entry.phase)) * 0.28;
        entry.root.position.y = entry.baseY + cheer;
        entry.root.rotation.z = Math.sin(this.elapsed * 2.2 + entry.phase) * 0.05;
        const baseFacing = entry.teamId === 'teamA' ? 0.08 : -0.08;
        entry.root.rotation.y = baseFacing + Math.sin(this.elapsed * 1.4 + entry.phase) * 0.09;
      }
      if (this.vsBadgeGroup) {
        this.vsBadgeGroup.position.y = 2.95 + Math.sin(this.elapsed * 2.4) * 0.16;
        this.vsBadgeGroup.rotation.y = Math.sin(this.elapsed * 1.2) * 0.28;
      }
    }

    // Particles
    this.particles.update(
      dt,
      this.elapsed,
      urgency,
      this.snapshot.phase === 'finished',
      this.plazaPos,
    );

    // Camera
    const activeTid = this.snapshot.activeTeamId || 'teamA';
    const focusObj = this.pawns[activeTid].instance?.group.position ?? new THREE.Vector3();
    this.cameraCtrl.update(
      dt,
      this.elapsed,
      this.snapshot.phase,
      focusObj,
      this.plazaPos,
      baseUrgency,
    );

    this.renderer.render(this.scene, this.camera);
  };

  public dispose(): void {
    this.disposed = true;
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    this.resizeObserver.disconnect();
    this.detachPointer();
    (['teamA', 'teamB'] as TeamId[]).forEach((tid) => {
      this.pawns[tid].instance?.dispose();
    });
    for (const sb of this.snowballs) {
      this.scene.remove(sb.mesh);
      sb.mesh.geometry.dispose();
      (sb.mesh.material as THREE.Material).dispose();
    }
    this.snowballs.length = 0;
    for (const sw of this.shieldWaves) {
      this.scene.remove(sw.mesh);
      sw.mesh.geometry.dispose();
      (sw.mesh.material as THREE.Material).dispose();
    }
    this.shieldWaves.length = 0;
    for (const ir of this.impactRings) {
      this.scene.remove(ir.mesh);
      ir.mesh.geometry.dispose();
      (ir.mesh.material as THREE.Material).dispose();
    }
    this.impactRings.length = 0;
    for (const fp of this.popups) {
      this.scene.remove(fp.sprite);
      fp.sprite.material.map?.dispose();
      fp.sprite.material.dispose();
    }
    this.popups.length = 0;
    this.clearBoardGroup();
    this.clearLobbyStage();
    this.particles.dispose();
    this.sharedWindowTex.dispose();
    this.sharedWarmGlowTex.dispose();
    this.sharedCandyTex.dispose();
    this.auroraMaterials.forEach((m) => m.dispose());
    this.renderer.dispose();
    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
