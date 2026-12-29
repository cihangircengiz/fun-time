import * as THREE from 'three';
import type { AvatarConfig, GameEventEffect, GamePhase, SurpriseEventId, TeamId } from '../../shared/types';
import { buildAvatarMesh } from './avatarBuilder';

export interface StagePlayerVisual {
  id: string;
  name: string;
  avatar: AvatarConfig;
  alive: boolean;
  mayorRevealed: boolean;
}

interface PhaseMood {
  sky: number;
  fog: number;
  fogDensity: number;
  ambientColor: number;
  ambientIntensity: number;
  sunColor: number;
  sunIntensity: number;
  sunY: number;
  moonOpacity: number;
  auroraOpacity: number;
  starsOpacity: number;
  windowGlow: number;
  treeGlow: number;
  cameraRadius: number;
  cameraHeight: number;
  lookAtY: number;
}

const PHASE_MOODS: Record<GamePhase, PhaseMood> = {
  lobby: {
    sky: 0x0f1a38,
    fog: 0x132248,
    fogDensity: 0.02,
    ambientColor: 0x9cb8ff,
    ambientIntensity: 0.78,
    sunColor: 0xffd28a,
    sunIntensity: 0.72,
    sunY: -3,
    moonOpacity: 0.9,
    auroraOpacity: 0.55,
    starsOpacity: 0.9,
    windowGlow: 1.65,
    treeGlow: 1.45,
    cameraRadius: 14.8,
    cameraHeight: 5.5,
    lookAtY: 2.1,
  },
  role_reveal: {
    sky: 0x181336,
    fog: 0x1d1740,
    fogDensity: 0.024,
    ambientColor: 0xc0a8ff,
    ambientIntensity: 0.65,
    sunColor: 0xf7b267,
    sunIntensity: 0.5,
    sunY: -4,
    moonOpacity: 0.95,
    auroraOpacity: 0.65,
    starsOpacity: 1.0,
    windowGlow: 1.85,
    treeGlow: 1.35,
    cameraRadius: 12.2,
    cameraHeight: 4.5,
    lookAtY: 2.2,
  },
  night: {
    sky: 0x040817,
    fog: 0x070d24,
    fogDensity: 0.026,
    ambientColor: 0x5278c2,
    ambientIntensity: 0.48,
    sunColor: 0x93c5fd,
    sunIntensity: 0.3,
    sunY: -10,
    moonOpacity: 1.0,
    auroraOpacity: 0.92,
    starsOpacity: 1.0,
    windowGlow: 1.35,
    treeGlow: 0.75,
    cameraRadius: 15.6,
    cameraHeight: 6.1,
    lookAtY: 1.9,
  },
  morning_report: {
    sky: 0x54385c,
    fog: 0x8d5868,
    fogDensity: 0.018,
    ambientColor: 0xfecdd3,
    ambientIntensity: 0.86,
    sunColor: 0xfda47d,
    sunIntensity: 1.4,
    sunY: 3.2,
    moonOpacity: 0.2,
    auroraOpacity: 0.1,
    starsOpacity: 0.18,
    windowGlow: 0.95,
    treeGlow: 0.95,
    cameraRadius: 14.0,
    cameraHeight: 4.9,
    lookAtY: 2.1,
  },
  day_discussion: {
    sky: 0x4b87c4,
    fog: 0x73a8da,
    fogDensity: 0.015,
    ambientColor: 0xebf5ff,
    ambientIntensity: 1.08,
    sunColor: 0xfff5dc,
    sunIntensity: 1.65,
    sunY: 12.0,
    moonOpacity: 0.0,
    auroraOpacity: 0.0,
    starsOpacity: 0.0,
    windowGlow: 0.4,
    treeGlow: 0.8,
    cameraRadius: 14.6,
    cameraHeight: 5.2,
    lookAtY: 2.0,
  },
  day_voting: {
    sky: 0x753844,
    fog: 0xa65446,
    fogDensity: 0.019,
    ambientColor: 0xffcfb3,
    ambientIntensity: 0.9,
    sunColor: 0xff9f5a,
    sunIntensity: 1.5,
    sunY: 3.6,
    moonOpacity: 0.18,
    auroraOpacity: 0.05,
    starsOpacity: 0.15,
    windowGlow: 1.35,
    treeGlow: 1.1,
    cameraRadius: 13.4,
    cameraHeight: 4.8,
    lookAtY: 2.1,
  },
  day_defense: {
    sky: 0x1a0f2e,
    fog: 0x24123b,
    fogDensity: 0.025,
    ambientColor: 0xc4b5fd,
    ambientIntensity: 0.5,
    sunColor: 0xfbbf24,
    sunIntensity: 0.72,
    sunY: -1,
    moonOpacity: 0.85,
    auroraOpacity: 0.35,
    starsOpacity: 0.8,
    windowGlow: 1.55,
    treeGlow: 0.9,
    cameraRadius: 11.8,
    cameraHeight: 4.4,
    lookAtY: 1.9,
  },
  vote_result: {
    sky: 0x26183f,
    fog: 0x352052,
    fogDensity: 0.023,
    ambientColor: 0xc4b5fd,
    ambientIntensity: 0.65,
    sunColor: 0xfb7185,
    sunIntensity: 0.6,
    sunY: -2,
    moonOpacity: 0.78,
    auroraOpacity: 0.48,
    starsOpacity: 0.8,
    windowGlow: 1.45,
    treeGlow: 0.9,
    cameraRadius: 13.0,
    cameraHeight: 4.6,
    lookAtY: 2.2,
  },
  game_over: {
    sky: 0x0b1533,
    fog: 0x101e44,
    fogDensity: 0.017,
    ambientColor: 0xa5c4ff,
    ambientIntensity: 0.82,
    sunColor: 0xfde68a,
    sunIntensity: 0.95,
    sunY: -2,
    moonOpacity: 0.9,
    auroraOpacity: 0.75,
    starsOpacity: 1.0,
    windowGlow: 1.85,
    treeGlow: 1.8,
    cameraRadius: 15.2,
    cameraHeight: 5.3,
    lookAtY: 2.6,
  },
};

interface ParticleBurst {
  points: THREE.Points;
  velocities: Float32Array;
  age: number;
  maxAge: number;
  gravity: number;
  material: THREE.PointsMaterial;
  geometry: THREE.BufferGeometry;
}

interface RingWave {
  mesh: THREE.Mesh;
  age: number;
  maxAge: number;
  startScale: number;
  endScale: number;
  riseSpeed: number;
  material: THREE.MeshBasicMaterial;
  geometry: THREE.BufferGeometry;
}

interface TimedMesh {
  obj: THREE.Object3D;
  age: number;
  maxAge: number;
  update: (progress: number, dt: number) => void;
}

interface SmokePuff {
  sprite: THREE.Sprite;
  origin: THREE.Vector3;
  phase: number;
  speed: number;
}

interface ShootingStar {
  line: THREE.Line;
  velocity: THREE.Vector3;
  age: number;
  maxAge: number;
}

interface FigurineEntry {
  id: string;
  group: THREE.Group;
  bodyGroup: THREE.Group;
  homePos: THREE.Vector3;
  spawnScale: number;
  alive: boolean;
  mayorRevealed: boolean;
  halo?: THREE.Mesh;
  baseAngle: number;
  booTimer: number;
}

interface FireworkRocket {
  mesh: THREE.Mesh;
  trail: THREE.Line;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  targetY: number;
  colorHex: number;
}

interface ConfettiPiece {
  mesh: THREE.Mesh;
  velY: number;
  swayPhase: number;
  rotSpeedX: number;
  rotSpeedY: number;
  age: number;
  maxAge: number;
}

interface SkyComet {
  group: THREE.Group;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  age: number;
  maxAge: number;
}

function createRadialSpriteTexture(inner = 'rgba(255,255,255,1)', outer = 'rgba(255,255,255,0)'): THREE.CanvasTexture {
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createRadialGradient(size / 2, size / 2, 1, size / 2, size / 2, size / 2);
    grad.addColorStop(0, inner);
    grad.addColorStop(0.35, 'rgba(255,255,255,0.75)');
    grad.addColorStop(0.7, 'rgba(255,255,255,0.18)');
    grad.addColorStop(1, outer);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.needsUpdate = true;
  return texture;
}

export class VillageStageController {
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private fog: THREE.FogExp2;
  private ambientLight: THREE.AmbientLight;
  private sunLight: THREE.DirectionalLight;
  private hemiLight: THREE.HemisphereLight;
  private moonMesh: THREE.Mesh;
  private moonMat: THREE.MeshBasicMaterial;
  private moonHaloMat: THREE.SpriteMaterial;
  private sunMesh: THREE.Mesh;
  private sunMat: THREE.MeshBasicMaterial;
  private sunHalo: THREE.Sprite;
  private auroraMesh: THREE.Mesh;
  private auroraMat: THREE.MeshBasicMaterial;
  private auroraBaseZ: Float32Array;
  private auroraMesh2: THREE.Mesh;
  private auroraMat2: THREE.MeshBasicMaterial;
  private auroraBaseZ2: Float32Array;
  private starsMat: THREE.PointsMaterial;
  private snowPositions: Float32Array;
  private snowSpeeds: Float32Array;
  private snowGeometry: THREE.BufferGeometry;
  private windowMaterials: THREE.MeshStandardMaterial[] = [];
  private ornamentMaterials: THREE.MeshStandardMaterial[] = [];
  private lanternMaterials: THREE.MeshStandardMaterial[] = [];
  private garlandMaterials: THREE.MeshStandardMaterial[] = [];
  private starTopperMat: THREE.MeshStandardMaterial;
  private spriteTexture: THREE.CanvasTexture;
  private smokeTexture: THREE.CanvasTexture;
  private smokePuffs: SmokePuff[] = [];

  private figurinesHolder = new THREE.Group();
  private figurines: FigurineEntry[] = [];
  private playersKey = '';
  private currentWinner: TeamId | null = null;
  private mostAccusedPlayerId: string | null = null;
  private defenseAccusedPlayerId: string | null = null;
  private silencedPlayerId: string | null = null;

  private spotlightGroup: THREE.Group;
  private spotlightConeMat: THREE.MeshBasicMaterial;
  private spotlightRingMat: THREE.MeshBasicMaterial;
  private spotlightRing: THREE.Mesh;
  private accusedDiamond: THREE.Mesh;
  private accusedDiamondMat: THREE.MeshBasicMaterial;
  private silenceRing: THREE.Mesh;
  private silenceRingMat: THREE.MeshBasicMaterial;
  private nightWisp: THREE.Group;
  private nightWispMat: THREE.MeshBasicMaterial;

  private bursts: ParticleBurst[] = [];
  private waves: RingWave[] = [];
  private timedMeshes: TimedMesh[] = [];
  private shootingStars: ShootingStar[] = [];
  private shootingStarCooldown = 2.5;
  private rockets: FireworkRocket[] = [];
  private confetti: ConfettiPiece[] = [];
  private comets: SkyComet[] = [];
  private cometCooldown = 6.5;
  private confettiGeo: THREE.PlaneGeometry;

  private currentPhase: GamePhase = 'lobby';
  private currentSurpriseEvent: SurpriseEventId | null = null;
  private focusPlayerId: string | null = null;
  private targetMood: PhaseMood = PHASE_MOODS.lobby;
  private currentLookAt = new THREE.Vector3(0, PHASE_MOODS.lobby.lookAtY, 0);
  private targetSky = new THREE.Color(PHASE_MOODS.lobby.sky);
  private targetFog = new THREE.Color(PHASE_MOODS.lobby.fog);
  private targetAmbient = new THREE.Color(PHASE_MOODS.lobby.ambientColor);
  private targetSun = new THREE.Color(PHASE_MOODS.lobby.sunColor);

  private shakeTimer = 0;
  private redFlashTimer = 0;
  private fireworkCooldown = 0;
  private animId = 0;
  private lastTime = performance.now();
  private elapsed = 0;
  private disposed = false;

  constructor(container: HTMLElement) {
    this.spriteTexture = createRadialSpriteTexture();
    this.smokeTexture = createRadialSpriteTexture('rgba(226,232,240,0.65)', 'rgba(226,232,240,0)');

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(PHASE_MOODS.lobby.sky);
    this.fog = new THREE.FogExp2(PHASE_MOODS.lobby.fog, PHASE_MOODS.lobby.fogDensity);
    this.scene.fog = this.fog;

    const width = Math.max(container.clientWidth, 1);
    const height = Math.max(container.clientHeight, 1);
    this.camera = new THREE.PerspectiveCamera(46, width / height, 0.5, 160);
    this.camera.position.set(0, 5.5, 14.8);

    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: false,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(width, height);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.12;
    container.appendChild(this.renderer.domElement);

    // Lights
    this.ambientLight = new THREE.AmbientLight(
      PHASE_MOODS.lobby.ambientColor,
      PHASE_MOODS.lobby.ambientIntensity,
    );
    this.scene.add(this.ambientLight);

    this.hemiLight = new THREE.HemisphereLight(0xc7d2fe, 0x1e293b, 0.48);
    this.scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight(
      PHASE_MOODS.lobby.sunColor,
      PHASE_MOODS.lobby.sunIntensity,
    );
    this.sunLight.position.set(10, 12, -16);
    this.scene.add(this.sunLight);

    // Snow ground
    const groundGeo = new THREE.PlaneGeometry(115, 115, 48, 48);
    groundGeo.rotateX(-Math.PI / 2);
    const pos = groundGeo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      const dist = Math.sqrt(x * x + z * z);
      const hill =
        dist > 9 ? Math.sin(x * 0.14) * Math.cos(z * 0.14) * 1.4 + (dist - 9) * 0.08 : 0;
      pos.setY(i, hill);
    }
    groundGeo.computeVertexNormals();
    const groundMat = new THREE.MeshStandardMaterial({
      color: 0xdbeafe,
      roughness: 0.9,
      metalness: 0.02,
    });
    this.scene.add(new THREE.Mesh(groundGeo, groundMat));

    // Plaza ring (subtle icy/festive circle under players)
    const plazaMat = new THREE.MeshStandardMaterial({
      color: 0xbfdbfe,
      roughness: 0.6,
      metalness: 0.15,
      transparent: true,
      opacity: 0.42,
    });
    const plaza = new THREE.Mesh(new THREE.RingGeometry(4.2, 6.2, 48), plazaMat);
    plaza.rotation.x = -Math.PI / 2;
    plaza.position.y = 0.03;
    this.scene.add(plaza);

    // Central New Year Tree
    const { topperMat } = this.buildChristmasTree();
    this.starTopperMat = topperMat;

    // Lantern posts & festive fairy-light garlands
    this.buildLanternsAndGarlands();

    // Surrounding snow-capped pine trees
    this.buildForestRing();

    // Cozy winter cottages + chimney smoke puffs
    this.buildCottages();

    // Cute snowman near tree
    this.buildSnowman(-2.9, 0, 2.5);

    // Live 3D Player Figurines Holder
    this.scene.add(this.figurinesHolder);

    // Dynamic 3D Spotlight Cone + Target Ground Ring (Red Accusation / Gold Defense)
    this.spotlightGroup = new THREE.Group();
    this.spotlightGroup.visible = false;
    this.spotlightConeMat = new THREE.MeshBasicMaterial({
      color: 0xef4444,
      transparent: true,
      opacity: 0.24,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const cone = new THREE.Mesh(
      new THREE.CylinderGeometry(0.35, 1.55, 8.5, 24, 1, true),
      this.spotlightConeMat,
    );
    cone.position.y = 4.25;
    this.spotlightGroup.add(cone);

    this.spotlightRingMat = new THREE.MeshBasicMaterial({
      color: 0xef4444,
      transparent: true,
      opacity: 0.85,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const ringGeo = new THREE.TorusGeometry(1.15, 0.08, 10, 32);
    ringGeo.rotateX(Math.PI / 2);
    this.spotlightRing = new THREE.Mesh(ringGeo, this.spotlightRingMat);
    this.spotlightRing.position.y = 0.08;
    this.spotlightGroup.add(this.spotlightRing);

    // Spinning crimson/gold crystal diamond hovering above accused player
    this.accusedDiamondMat = new THREE.MeshBasicMaterial({
      color: 0xf87171,
      transparent: true,
      opacity: 0.92,
      blending: THREE.AdditiveBlending,
    });
    this.accusedDiamond = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.28, 0),
      this.accusedDiamondMat,
    );
    this.accusedDiamond.position.y = 2.95;
    this.accusedDiamond.scale.set(0.85, 1.35, 0.85);
    this.spotlightGroup.add(this.accusedDiamond);
    this.scene.add(this.spotlightGroup);

    // Prowling eerie shadow wisp for night phase
    this.nightWisp = new THREE.Group();
    this.nightWisp.visible = false;
    this.nightWispMat = new THREE.MeshBasicMaterial({
      color: 0x991b1b,
      transparent: true,
      opacity: 0.42,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.nightWisp.add(new THREE.Mesh(new THREE.SphereGeometry(0.45, 12, 12), this.nightWispMat));
    const wispHalo = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: this.spriteTexture,
        color: 0xef4444,
        transparent: true,
        opacity: 0.35,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    wispHalo.scale.set(2.2, 2.2, 1);
    this.nightWisp.add(wispHalo);
    this.scene.add(this.nightWisp);

    // Shared geometry for 3D falling confetti ribbons
    this.confettiGeo = new THREE.PlaneGeometry(0.16, 0.28);

    // Purple/Magenta 3D Silence Curse Halo around silenced player
    this.silenceRingMat = new THREE.MeshBasicMaterial({
      color: 0xd946ef,
      transparent: true,
      opacity: 0.88,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const silGeo = new THREE.TorusGeometry(0.68, 0.06, 10, 28);
    silGeo.rotateX(Math.PI / 2);
    this.silenceRing = new THREE.Mesh(silGeo, this.silenceRingMat);
    this.silenceRing.visible = false;
    this.scene.add(this.silenceRing);

    // Stars
    const starCount = 380;
    const starPos = new Float32Array(starCount * 3);
    for (let i = 0; i < starCount; i++) {
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.random() * Math.PI * 0.43 + 0.06;
      const r = 68;
      starPos[i * 3] = Math.sin(phi) * Math.cos(theta) * r;
      starPos[i * 3 + 1] = Math.cos(phi) * r + 4;
      starPos[i * 3 + 2] = Math.sin(phi) * Math.sin(theta) * r;
    }
    const starsGeo = new THREE.BufferGeometry();
    starsGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
    this.starsMat = new THREE.PointsMaterial({
      color: 0xf8fafc,
      size: 0.85,
      map: this.spriteTexture,
      transparent: true,
      opacity: PHASE_MOODS.lobby.starsOpacity,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.scene.add(new THREE.Points(starsGeo, this.starsMat));

    // Moon + soft halo
    this.moonMat = new THREE.MeshBasicMaterial({
      color: 0xfef9c3,
      transparent: true,
      opacity: PHASE_MOODS.lobby.moonOpacity,
    });
    this.moonMesh = new THREE.Mesh(new THREE.SphereGeometry(2.2, 20, 20), this.moonMat);
    this.moonMesh.position.set(-14, 18, -42);
    this.scene.add(this.moonMesh);

    this.moonHaloMat = new THREE.SpriteMaterial({
      map: this.spriteTexture,
      color: 0xfde68a,
      transparent: true,
      opacity: 0.38,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const moonHalo = new THREE.Sprite(this.moonHaloMat);
    moonHalo.scale.set(13, 13, 1);
    moonHalo.position.copy(this.moonMesh.position);
    this.scene.add(moonHalo);

    // Sun + warm glow halo
    this.sunMat = new THREE.MeshBasicMaterial({
      color: 0xffd27d,
      transparent: true,
      opacity: 0.96,
    });
    this.sunMesh = new THREE.Mesh(new THREE.SphereGeometry(3.3, 24, 24), this.sunMat);
    this.sunMesh.position.set(16, -3, -46);
    this.scene.add(this.sunMesh);

    const sunHaloMat = new THREE.SpriteMaterial({
      map: this.spriteTexture,
      color: 0xffb347,
      transparent: true,
      opacity: 0.45,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.sunHalo = new THREE.Sprite(sunHaloMat);
    this.sunHalo.scale.set(22, 22, 1);
    this.sunHalo.position.copy(this.sunMesh.position);
    this.scene.add(this.sunHalo);

    // Double Aurora Borealis ribbons
    const auroraGeo = new THREE.PlaneGeometry(62, 9.5, 42, 4);
    this.auroraBaseZ = new Float32Array(auroraGeo.attributes.position.count);
    for (let i = 0; i < auroraGeo.attributes.position.count; i++) {
      this.auroraBaseZ[i] = auroraGeo.attributes.position.getZ(i);
    }
    this.auroraMat = new THREE.MeshBasicMaterial({
      color: 0x34d399,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: PHASE_MOODS.lobby.auroraOpacity * 0.45,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.auroraMesh = new THREE.Mesh(auroraGeo, this.auroraMat);
    this.auroraMesh.position.set(0, 17, -30);
    this.auroraMesh.rotation.x = 0.25;
    this.scene.add(this.auroraMesh);

    const auroraGeo2 = new THREE.PlaneGeometry(54, 7.5, 36, 4);
    this.auroraBaseZ2 = new Float32Array(auroraGeo2.attributes.position.count);
    for (let i = 0; i < auroraGeo2.attributes.position.count; i++) {
      this.auroraBaseZ2[i] = auroraGeo2.attributes.position.getZ(i);
    }
    this.auroraMat2 = new THREE.MeshBasicMaterial({
      color: 0xa855f7,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: PHASE_MOODS.lobby.auroraOpacity * 0.28,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.auroraMesh2 = new THREE.Mesh(auroraGeo2, this.auroraMat2);
    this.auroraMesh2.position.set(-4, 21, -36);
    this.auroraMesh2.rotation.x = 0.3;
    this.auroraMesh2.rotation.z = -0.14;
    this.scene.add(this.auroraMesh2);

    // 3D Snowfall
    const snowCount = 520;
    this.snowPositions = new Float32Array(snowCount * 3);
    this.snowSpeeds = new Float32Array(snowCount);
    for (let i = 0; i < snowCount; i++) {
      this.snowPositions[i * 3] = (Math.random() - 0.5) * 46;
      this.snowPositions[i * 3 + 1] = Math.random() * 24;
      this.snowPositions[i * 3 + 2] = (Math.random() - 0.5) * 46;
      this.snowSpeeds[i] = 0.95 + Math.random() * 1.55;
    }
    this.snowGeometry = new THREE.BufferGeometry();
    this.snowGeometry.setAttribute('position', new THREE.BufferAttribute(this.snowPositions, 3));
    const snowMat = new THREE.PointsMaterial({
      color: 0xffffff,
      size: 0.35,
      map: this.spriteTexture,
      transparent: true,
      opacity: 0.88,
      depthWrite: false,
    });
    this.scene.add(new THREE.Points(this.snowGeometry, snowMat));

    window.addEventListener('resize', this.handleResize);
    this.animate();
  }

  private buildLanternsAndGarlands(): void {
    const postMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.5, metalness: 0.65 });
    const count = 6;
    const radius = 7.4;
    const tops: THREE.Vector3[] = [];

    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2 + 0.35;
      const x = Math.cos(a) * radius;
      const z = Math.sin(a) * radius;

      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.12, 3.0, 8), postMat);
      pole.position.set(x, 1.5, z);
      this.scene.add(pole);

      const cap = new THREE.Mesh(new THREE.ConeGeometry(0.32, 0.28, 6), postMat);
      cap.position.set(x, 3.22, z);
      this.scene.add(cap);

      const bulbMat = new THREE.MeshStandardMaterial({
        color: 0xfef08a,
        emissive: 0xf59e0b,
        emissiveIntensity: 1.6,
        roughness: 0.2,
      });
      this.lanternMaterials.push(bulbMat);
      const bulb = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.36, 0.28), bulbMat);
      bulb.position.set(x, 2.95, z);
      this.scene.add(bulb);

      const halo = new THREE.Sprite(
        new THREE.SpriteMaterial({
          map: this.spriteTexture,
          color: 0xffc861,
          transparent: true,
          opacity: 0.38,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        }),
      );
      halo.position.set(x, 2.95, z);
      halo.scale.set(2.1, 2.1, 1);
      this.scene.add(halo);

      tops.push(new THREE.Vector3(x, 2.95, z));
    }

    // Fairy-light catenary garlands between neighboring lampposts
    const bulbPalette = [0xef4444, 0xfbbf24, 0x38bdf8, 0x4ade80, 0xf472b6];
    const miniGeo = new THREE.SphereGeometry(0.085, 7, 7);
    for (let i = 0; i < count; i++) {
      const start = tops[i];
      const end = tops[(i + 1) % count];
      const bulbsPerSpan = 7;
      for (let b = 1; b < bulbsPerSpan; b++) {
        const t = b / bulbsPerSpan;
        const p = new THREE.Vector3().lerpVectors(start, end, t);
        p.y -= Math.sin(t * Math.PI) * 0.65;
        const color = bulbPalette[(i * bulbsPerSpan + b) % bulbPalette.length];
        const mat = new THREE.MeshStandardMaterial({
          color,
          emissive: color,
          emissiveIntensity: 1.35,
          roughness: 0.25,
        });
        this.garlandMaterials.push(mat);
        const mesh = new THREE.Mesh(miniGeo, mat);
        mesh.position.copy(p);
        this.scene.add(mesh);
      }
    }
  }

  private buildChristmasTree(): { topperMat: THREE.MeshStandardMaterial } {
    const group = new THREE.Group();

    const trunk = new THREE.Mesh(
      new THREE.CylinderGeometry(0.32, 0.48, 1.4, 8),
      new THREE.MeshStandardMaterial({ color: 0x5c3a21, roughness: 0.9 }),
    );
    trunk.position.y = 0.7;
    group.add(trunk);

    const pineMat = new THREE.MeshStandardMaterial({
      color: 0x155e3b,
      roughness: 0.85,
      flatShading: true,
    });
    const snowCapMat = new THREE.MeshStandardMaterial({
      color: 0xeef6ff,
      roughness: 0.9,
      flatShading: true,
    });

    const tiers = [
      { y: 2.1, r: 2.35, h: 2.5 },
      { y: 3.6, r: 1.75, h: 2.1 },
      { y: 4.9, r: 1.15, h: 1.7 },
    ];
    for (const tier of tiers) {
      const cone = new THREE.Mesh(new THREE.ConeGeometry(tier.r, tier.h, 9), pineMat);
      cone.position.y = tier.y;
      group.add(cone);

      const snowCap = new THREE.Mesh(
        new THREE.ConeGeometry(tier.r * 0.72, tier.h * 0.36, 9),
        snowCapMat,
      );
      snowCap.position.y = tier.y + tier.h * 0.32;
      group.add(snowCap);
    }

    // Ornaments
    const ornamentPalette = [0xef4444, 0xfbbf24, 0x38bdf8, 0xf472b6, 0x4ade80];
    const orbGeo = new THREE.SphereGeometry(0.16, 10, 10);
    for (let i = 0; i < 28; i++) {
      const tierIdx = i % tiers.length;
      const tier = tiers[tierIdx];
      const angle = (i / 28) * Math.PI * 6 + tierIdx * 0.9;
      const t = 0.25 + ((i * 7) % 10) / 16;
      const r = tier.r * (1 - t * 0.55) * 0.96;
      const y = tier.y - tier.h * 0.4 + tier.h * t * 0.7;

      const color = ornamentPalette[i % ornamentPalette.length];
      const mat = new THREE.MeshStandardMaterial({
        color,
        emissive: color,
        emissiveIntensity: 1.25,
        roughness: 0.3,
        metalness: 0.4,
      });
      this.ornamentMaterials.push(mat);

      const orb = new THREE.Mesh(orbGeo, mat);
      orb.position.set(Math.cos(angle) * r, y, Math.sin(angle) * r);
      group.add(orb);
    }

    // Gift boxes under the tree
    const giftColors = [0xdc2626, 0x2563eb, 0xf59e0b, 0x9333ea];
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2 + 0.4;
      const gSize = 0.42 + (i % 2) * 0.14;
      const box = new THREE.Mesh(
        new THREE.BoxGeometry(gSize, gSize * 0.85, gSize),
        new THREE.MeshStandardMaterial({ color: giftColors[i % giftColors.length], roughness: 0.45 }),
      );
      box.position.set(Math.cos(a) * 1.55, gSize * 0.42, Math.sin(a) * 1.55);
      box.rotation.y = a;
      group.add(box);
    }

    // Golden star topper
    const topperMat = new THREE.MeshStandardMaterial({
      color: 0xfde047,
      emissive: 0xf59e0b,
      emissiveIntensity: 1.7,
      roughness: 0.2,
      metalness: 0.6,
    });
    const topper = new THREE.Mesh(new THREE.OctahedronGeometry(0.45, 0), topperMat);
    topper.position.y = 5.95;
    topper.scale.set(1, 1.28, 0.45);
    group.add(topper);

    const starHalo = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: this.spriteTexture,
        color: 0xfde047,
        transparent: true,
        opacity: 0.55,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    starHalo.position.y = 5.95;
    starHalo.scale.set(2.4, 2.4, 1);
    group.add(starHalo);

    const treeLight = new THREE.PointLight(0xffcf70, 2.5, 13);
    treeLight.position.set(0, 3.6, 0);
    group.add(treeLight);

    this.scene.add(group);
    return { topperMat };
  }

  private buildForestRing(): void {
    const pineMat = new THREE.MeshStandardMaterial({
      color: 0x0f4c36,
      roughness: 0.9,
      flatShading: true,
    });
    const snowMat = new THREE.MeshStandardMaterial({
      color: 0xe2eeff,
      roughness: 0.92,
      flatShading: true,
    });
    const trunkMat = new THREE.MeshStandardMaterial({ color: 0x4b2e19, roughness: 0.9 });

    const count = 18;
    for (let i = 0; i < count; i++) {
      const angle = (i / count) * Math.PI * 2 + (i % 2 === 0 ? 0.12 : -0.08);
      const dist = 13.0 + (i % 3) * 3.1;
      const x = Math.cos(angle) * dist;
      const z = Math.sin(angle) * dist;
      const scale = 0.8 + (i % 4) * 0.22;

      const tree = new THREE.Group();
      tree.position.set(x, dist > 13.5 ? 0.35 : 0, z);
      tree.scale.setScalar(scale);

      const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.28, 0.9, 6), trunkMat);
      trunk.position.y = 0.45;
      tree.add(trunk);

      const c1 = new THREE.Mesh(new THREE.ConeGeometry(1.5, 2.2, 7), pineMat);
      c1.position.y = 1.6;
      tree.add(c1);

      const c2 = new THREE.Mesh(new THREE.ConeGeometry(1.05, 1.8, 7), pineMat);
      c2.position.y = 2.8;
      tree.add(c2);

      const cap = new THREE.Mesh(new THREE.ConeGeometry(0.7, 0.75, 7), snowMat);
      cap.position.y = 3.45;
      tree.add(cap);

      this.scene.add(tree);
    }
  }

  private buildCottages(): void {
    const wallMat = new THREE.MeshStandardMaterial({ color: 0x7c4f32, roughness: 0.88, flatShading: true });
    const roofMat = new THREE.MeshStandardMaterial({ color: 0xeef5ff, roughness: 0.9, flatShading: true });

    const placements = [
      { x: -8.8, z: -5.8, rot: 0.7 },
      { x: 8.6, z: -6.4, rot: -0.65 },
      { x: -9.8, z: 3.6, rot: 1.85 },
      { x: 9.4, z: 3.2, rot: -1.7 },
      { x: 0.8, z: -10.8, rot: 0.05 },
    ];

    for (const p of placements) {
      const house = new THREE.Group();
      house.position.set(p.x, 0, p.z);
      house.rotation.y = p.rot;

      const body = new THREE.Mesh(new THREE.BoxGeometry(2.4, 1.55, 2.0), wallMat);
      body.position.y = 0.78;
      house.add(body);

      const roof = new THREE.Mesh(new THREE.ConeGeometry(2.05, 1.4, 4), roofMat);
      roof.position.y = 2.15;
      roof.rotation.y = Math.PI / 4;
      house.add(roof);

      const chimney = new THREE.Mesh(
        new THREE.BoxGeometry(0.36, 0.95, 0.36),
        new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.85 }),
      );
      chimney.position.set(0.55, 2.3, -0.3);
      house.add(chimney);

      const winMat = new THREE.MeshStandardMaterial({
        color: 0xfef08a,
        emissive: 0xf59e0b,
        emissiveIntensity: 1.5,
        roughness: 0.2,
      });
      this.windowMaterials.push(winMat);

      const winGeo = new THREE.PlaneGeometry(0.48, 0.48);
      const w1 = new THREE.Mesh(winGeo, winMat);
      w1.position.set(-0.55, 0.82, 1.01);
      house.add(w1);

      const w2 = new THREE.Mesh(winGeo, winMat);
      w2.position.set(0.55, 0.82, 1.01);
      house.add(w2);

      this.scene.add(house);

      // Compute world chimney top for rising smoke puffs
      const chimneyWorld = new THREE.Vector3(0.55, 2.95, -0.3)
        .applyAxisAngle(new THREE.Vector3(0, 1, 0), p.rot)
        .add(new THREE.Vector3(p.x, 0, p.z));

      for (let s = 0; s < 3; s++) {
        const sprite = new THREE.Sprite(
          new THREE.SpriteMaterial({
            map: this.smokeTexture,
            transparent: true,
            opacity: 0.35,
            depthWrite: false,
          }),
        );
        sprite.position.copy(chimneyWorld);
        this.scene.add(sprite);
        this.smokePuffs.push({
          sprite,
          origin: chimneyWorld.clone(),
          phase: s * 0.33 + Math.random() * 0.2,
          speed: 0.24 + Math.random() * 0.08,
        });
      }
    }
  }

  private buildSnowman(x: number, y: number, z: number): void {
    const group = new THREE.Group();
    group.position.set(x, y, z);
    const whiteMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.8 });

    const b1 = new THREE.Mesh(new THREE.SphereGeometry(0.5, 12, 12), whiteMat);
    b1.position.y = 0.45;
    group.add(b1);

    const b2 = new THREE.Mesh(new THREE.SphereGeometry(0.36, 12, 12), whiteMat);
    b2.position.y = 1.08;
    group.add(b2);

    const head = new THREE.Mesh(new THREE.SphereGeometry(0.26, 12, 12), whiteMat);
    head.position.y = 1.56;
    group.add(head);

    const scarf = new THREE.Mesh(
      new THREE.TorusGeometry(0.26, 0.06, 8, 16),
      new THREE.MeshStandardMaterial({ color: 0xef4444, roughness: 0.7 }),
    );
    scarf.position.y = 1.32;
    scarf.rotation.x = Math.PI / 2;
    group.add(scarf);

    const nose = new THREE.Mesh(
      new THREE.ConeGeometry(0.05, 0.24, 6),
      new THREE.MeshStandardMaterial({ color: 0xf97316, roughness: 0.5 }),
    );
    nose.position.set(0, 1.56, 0.32);
    nose.rotation.x = Math.PI / 2;
    group.add(nose);

    this.scene.add(group);
  }

  public setPlayers(players: StagePlayerVisual[]): void {
    const key = JSON.stringify(
      players.map((p) => ({
        id: p.id,
        a: p.avatar,
        alive: p.alive,
        m: p.mayorRevealed,
      })),
    );
    if (key === this.playersKey) return;
    this.playersKey = key;

    // Clean up existing figurines
    while (this.figurinesHolder.children.length > 0) {
      const child = this.figurinesHolder.children[0];
      this.figurinesHolder.remove(child);
      child.traverse((obj) => {
        if (obj instanceof THREE.Mesh) {
          obj.geometry.dispose();
          if (Array.isArray(obj.material)) obj.material.forEach((m) => m.dispose());
          else obj.material.dispose();
        }
      });
    }
    this.figurines = [];

    if (players.length === 0) return;

    const ringRadius = players.length > 10 ? 5.8 : 5.0;
    players.forEach((p, idx) => {
      const angle = (idx / players.length) * Math.PI * 2;
      const fig = buildAvatarMesh(p.avatar);
      const homePos = new THREE.Vector3(
        Math.cos(angle) * ringRadius,
        0,
        Math.sin(angle) * ringRadius,
      );
      fig.scale.setScalar(0.05);
      fig.position.copy(homePos);
      // Face slightly inward toward the village tree
      fig.lookAt(0, 0, 0);

      // Gentle sparkle burst when figurines pop onto the snowy plaza
      this.spawnBurst(homePos.clone().add(new THREE.Vector3(0, 0.9, 0)), 0xfde68a, 14, 2.4, -0.5, 0.85);

      if (!p.alive) {
        // Spectral translucent ghost material for eliminated players
        fig.traverse((obj) => {
          if (obj instanceof THREE.Mesh) {
            if (Array.isArray(obj.material)) {
              obj.material.forEach((m) => m.dispose());
            } else {
              obj.material.dispose();
            }
            obj.material = new THREE.MeshStandardMaterial({
              color: 0xcbe8ff,
              emissive: 0x38bdf8,
              emissiveIntensity: 0.45,
              transparent: true,
              opacity: 0.36,
              roughness: 0.3,
              depthWrite: false,
            });
          }
        });
      }

      let halo: THREE.Mesh | undefined;
      if (p.mayorRevealed && p.alive) {
        halo = new THREE.Mesh(
          new THREE.TorusGeometry(0.45, 0.055, 8, 24),
          new THREE.MeshBasicMaterial({
            color: 0xfde047,
            transparent: true,
            opacity: 0.92,
          }),
        );
        halo.rotation.x = Math.PI / 2;
        halo.position.y = 2.45;
        fig.add(halo);
      }

      this.figurinesHolder.add(fig);
      this.figurines.push({
        id: p.id,
        group: fig,
        bodyGroup: (fig.userData?.bodyGroup as THREE.Group) ?? fig,
        homePos,
        spawnScale: 0.05,
        alive: p.alive,
        mayorRevealed: p.mayorRevealed,
        halo,
        baseAngle: angle,
        booTimer: 0,
      });
    });
  }

  public setWinner(winner: TeamId | null): void {
    this.currentWinner = winner;
  }

  public setFocusPlayer(playerId: string | null): void {
    this.focusPlayerId = playerId;
  }

  public triggerOracleSwirl(): void {
    const colors = [0xa855f7, 0xc084fc, 0xfde047, 0x38bdf8];
    for (let i = 0; i < 4; i++) {
      setTimeout(() => {
        if (this.disposed) return;
        const a = (i / 4) * Math.PI * 2;
        this.spawnBurst(
          new THREE.Vector3(Math.cos(a) * 1.8, 1.5 + i * 1.0, Math.sin(a) * 1.8),
          colors[i % colors.length],
          36,
          3.4,
          -1.6,
          1.4,
        );
      }, i * 140);
    }
    this.spawnRing(0xa855f7, 0.7, 8.8, 2.5, 1.45);
  }

  public setSurpriseEvent(event: SurpriseEventId | null): void {
    this.currentSurpriseEvent = event;
  }

  public setChaosTargets(targets: {
    mostAccusedPlayerId: string | null;
    defenseAccusedPlayerId: string | null;
    silencedPlayerId: string | null;
  }): void {
    this.mostAccusedPlayerId = targets.mostAccusedPlayerId;
    this.defenseAccusedPlayerId = targets.defenseAccusedPlayerId;
    this.silencedPlayerId = targets.silencedPlayerId;
  }

  public triggerGhostBoo(playerId: string): void {
    const f = this.figurines.find((item) => item.id === playerId);
    if (f) {
      f.booTimer = 1.9;
      const worldPos = new THREE.Vector3();
      f.group.getWorldPosition(worldPos);
      worldPos.y += 1.8;
      this.spawnBurst(worldPos, 0x67e8f9, 55, 4.6, -1.2, 1.5);
      this.spawnBurst(worldPos, 0xc084fc, 40, 3.8, -0.8, 1.35);
    } else {
      this.spawnBurst(new THREE.Vector3(0, 3.2, 0), 0x67e8f9, 55, 4.8, -1.2, 1.5);
    }
    this.spawnRing(0xa855f7, 0.8, 9.2, 2.1, 1.35);
  }

  public setPhase(phase: GamePhase): void {
    this.currentPhase = phase;
    const mood = PHASE_MOODS[phase];
    this.targetMood = mood;
    this.targetSky.setHex(mood.sky);
    this.targetFog.setHex(mood.fog);
    this.targetAmbient.setHex(mood.ambientColor);
    this.targetSun.setHex(mood.sunColor);

    if (phase === 'game_over') {
      this.fireworkCooldown = 0.1;
    }
  }

  public triggerEffect(effect: GameEventEffect): void {
    if (effect === 'fireworks') {
      const palette = [0xfde047, 0xef4444, 0x38bdf8, 0x4ade80, 0xf472b6];
      for (let i = 0; i < 5; i++) {
        setTimeout(() => {
          if (this.disposed) return;
          this.launchRocket(palette[i % palette.length]);
        }, i * 260);
      }
      this.spawnConfetti(48);
    } else if (effect === 'jester_win') {
      const rainbow = [0xa855f7, 0xec4899, 0xfde047, 0x22d3ee, 0x4ade80, 0xf97316];
      for (let i = 0; i < 7; i++) {
        setTimeout(() => {
          if (this.disposed) return;
          this.launchRocket(rainbow[i % rainbow.length]);
        }, i * 210);
      }
      this.spawnConfetti(75);
      this.spawnRing(0xa855f7, 1.0, 12.5, 1.4, 1.4);
    } else if (effect === 'kill') {
      this.shakeTimer = 0.72;
      this.redFlashTimer = 1.0;
      this.spawnRing(0xef4444, 0.8, 13.5, 0.35, 1.3);
      this.spawnBurst(new THREE.Vector3(0, 3.0, 0), 0xdc2626, 95, 6.2, 4.0, 1.8);
      const victimFig = this.focusPlayerId
        ? this.figurines.find((f) => f.id === this.focusPlayerId)
        : undefined;
      const soulOrigin = victimFig ? victimFig.homePos.clone() : new THREE.Vector3(0, 0.5, 0);
      soulOrigin.y += 1.2;
      this.spawnBurst(soulOrigin, 0x67e8f9, 55, 3.8, -3.2, 2.2);
      this.spawnBurst(soulOrigin, 0xf87171, 35, 2.9, -2.1, 1.8);
    } else if (effect === 'saved') {
      this.spawnRing(0x10b981, 0.9, 10.5, 1.5, 1.45);
      this.spawnBurst(new THREE.Vector3(0, 2.2, 0), 0x34d399, 80, 5.2, -1.9, 1.9);
      this.spawnShieldDome();
      this.spawnConfetti(28);
    } else if (effect === 'blocked') {
      this.spawnRing(0xec4899, 0.7, 8.2, 2.6, 1.35);
      this.spawnBurst(new THREE.Vector3(0, 2.8, 0), 0xf472b6, 65, 4.6, -0.9, 1.55);
    } else if (effect === 'mayor') {
      this.spawnRing(0xf59e0b, 0.8, 11.2, 2.2, 1.6);
      this.spawnBurst(new THREE.Vector3(0, 4.0, 0), 0xfde047, 110, 6.8, 1.0, 2.2);
      this.spawnLightPillar(0xfbbf24);
      this.spawnConfetti(42);
    } else if (effect === 'night_fall') {
      this.spawnBurst(new THREE.Vector3(0, 8.5, -8), 0x60a5fa, 45, 3.6, 0.6, 1.6);
    } else if (effect === 'dawn') {
      this.spawnBurst(new THREE.Vector3(0, 5.0, -10), 0xfdba74, 55, 4.4, -0.5, 1.65);
      this.spawnLightPillar(0xfdba74);
    } else if (effect === 'ghost_boo') {
      this.spawnRing(0x67e8f9, 0.7, 9.8, 2.2, 1.35);
    }
  }

  private launchRocket(colorHex: number): void {
    const startX = (Math.random() - 0.5) * 14;
    const startZ = -6 + (Math.random() - 0.5) * 7;
    const pos = new THREE.Vector3(startX, 0.2, startZ);
    const vel = new THREE.Vector3(
      (Math.random() - 0.5) * 1.4,
      11 + Math.random() * 3.5,
      (Math.random() - 0.5) * 1.1,
    );
    const targetY = 7.2 + Math.random() * 4.5;

    const head = new THREE.Mesh(
      new THREE.SphereGeometry(0.14, 8, 8),
      new THREE.MeshBasicMaterial({ color: 0xfef08a }),
    );
    head.position.copy(pos);
    this.scene.add(head);

    const trailGeo = new THREE.BufferGeometry().setFromPoints([
      pos.clone(),
      pos.clone().add(new THREE.Vector3(0, -1.6, 0)),
    ]);
    const trail = new THREE.Line(
      trailGeo,
      new THREE.LineBasicMaterial({
        color: colorHex,
        transparent: true,
        opacity: 0.9,
        blending: THREE.AdditiveBlending,
      }),
    );
    this.scene.add(trail);
    this.rockets.push({ mesh: head, trail, pos, vel, targetY, colorHex });
  }

  private spawnConfetti(count: number): void {
    const palette = [0xfde047, 0xef4444, 0x38bdf8, 0x4ade80, 0xf472b6, 0xa855f7];
    for (let i = 0; i < count; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: palette[i % palette.length],
        side: THREE.DoubleSide,
      });
      const mesh = new THREE.Mesh(this.confettiGeo, mat);
      mesh.position.set(
        (Math.random() - 0.5) * 14,
        7.5 + Math.random() * 6,
        (Math.random() - 0.5) * 10,
      );
      this.scene.add(mesh);
      this.confetti.push({
        mesh,
        velY: 1.6 + Math.random() * 1.8,
        swayPhase: Math.random() * Math.PI * 2,
        rotSpeedX: (Math.random() - 0.5) * 7,
        rotSpeedY: (Math.random() - 0.5) * 7,
        age: 0,
        maxAge: 4.5 + Math.random() * 2.5,
      });
    }
  }

  private spawnComet(): void {
    const group = new THREE.Group();
    const pos = new THREE.Vector3(-28, 17 + Math.random() * 6, -30 - Math.random() * 10);
    const vel = new THREE.Vector3(11.5, -1.2 + Math.random() * 1.2, 2.2);

    const orb = new THREE.Mesh(
      new THREE.SphereGeometry(0.42, 12, 12),
      new THREE.MeshBasicMaterial({ color: 0xfef9c3 }),
    );
    group.add(orb);

    const halo = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: this.spriteTexture,
        color: 0xfde047,
        transparent: true,
        opacity: 0.78,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    halo.scale.set(3.2, 3.2, 1);
    group.add(halo);

    const tail = new THREE.Line(
      new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(0, 0, 0),
        vel.clone().multiplyScalar(-0.48),
      ]),
      new THREE.LineBasicMaterial({
        color: 0xfde68a,
        transparent: true,
        opacity: 0.85,
        blending: THREE.AdditiveBlending,
      }),
    );
    group.add(tail);
    group.position.copy(pos);
    this.scene.add(group);
    this.comets.push({ group, pos, vel, age: 0, maxAge: 5.5 });
  }

  private spawnShieldDome(): void {
    const group = new THREE.Group();
    const domeGeo = new THREE.IcosahedronGeometry(6.8, 2);
    const domeMat = new THREE.MeshBasicMaterial({
      color: 0x10b981,
      transparent: true,
      opacity: 0.22,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const wireMat = new THREE.MeshBasicMaterial({
      color: 0x6ee7b7,
      wireframe: true,
      transparent: true,
      opacity: 0.65,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    group.add(new THREE.Mesh(domeGeo, domeMat));
    group.add(new THREE.Mesh(domeGeo, wireMat));
    group.position.y = 0.6;
    this.scene.add(group);

    this.timedMeshes.push({
      obj: group,
      age: 0,
      maxAge: 2.3,
      update: (progress, dt) => {
        const scale = 0.72 + Math.sin(progress * Math.PI * 0.5) * 0.36;
        group.scale.setScalar(scale);
        group.rotation.y += dt * 0.55;
        const fade = Math.sin(progress * Math.PI);
        domeMat.opacity = fade * 0.22;
        wireMat.opacity = fade * 0.68;
      },
    });
  }

  private spawnLightPillar(colorHex: number): void {
    const geo = new THREE.CylinderGeometry(1.1, 2.2, 24, 20, 1, true);
    const mat = new THREE.MeshBasicMaterial({
      color: colorHex,
      transparent: true,
      opacity: 0.48,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.y = 11;
    this.scene.add(mesh);

    this.timedMeshes.push({
      obj: mesh,
      age: 0,
      maxAge: 2.1,
      update: (progress) => {
        const fade = Math.sin(progress * Math.PI);
        mat.opacity = fade * 0.45;
        const width = 0.8 + progress * 0.75;
        mesh.scale.set(width, 1, width);
      },
    });
  }

  private spawnShootingStar(): void {
    const start = new THREE.Vector3(
      -26 + Math.random() * 24,
      20 + Math.random() * 12,
      -34 - Math.random() * 16,
    );
    const vel = new THREE.Vector3(16 + Math.random() * 8, -7 - Math.random() * 4, 2);
    const tail = start.clone().addScaledVector(vel, -0.18);
    const geo = new THREE.BufferGeometry().setFromPoints([start, tail]);
    const mat = new THREE.LineBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.95,
      blending: THREE.AdditiveBlending,
    });
    const line = new THREE.Line(geo, mat);
    this.scene.add(line);
    this.shootingStars.push({ line, velocity: vel, age: 0, maxAge: 1.2 });
  }

  private spawnBurst(
    origin: THREE.Vector3,
    colorHex: number,
    count: number,
    speed: number,
    gravity: number,
    maxAge: number,
  ): void {
    const positions = new Float32Array(count * 3);
    const velocities = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      positions[i * 3] = origin.x;
      positions[i * 3 + 1] = origin.y;
      positions[i * 3 + 2] = origin.z;

      const u = Math.random();
      const v = Math.random();
      const theta = u * 2 * Math.PI;
      const phi = Math.acos(2 * v - 1);
      const spd = speed * (0.45 + Math.random() * 0.75);
      velocities[i * 3] = Math.sin(phi) * Math.cos(theta) * spd;
      velocities[i * 3 + 1] = Math.cos(phi) * spd;
      velocities[i * 3 + 2] = Math.sin(phi) * Math.sin(theta) * spd;
    }

    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const material = new THREE.PointsMaterial({
      color: colorHex,
      size: 0.58,
      map: this.spriteTexture,
      transparent: true,
      opacity: 1,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const points = new THREE.Points(geometry, material);
    this.scene.add(points);
    this.bursts.push({ points, velocities, age: 0, maxAge, gravity, material, geometry });
  }

  private spawnRing(
    colorHex: number,
    startScale: number,
    endScale: number,
    riseSpeed: number,
    maxAge: number,
  ): void {
    const geometry = new THREE.TorusGeometry(1, 0.08, 10, 48);
    geometry.rotateX(Math.PI / 2);
    const material = new THREE.MeshBasicMaterial({
      color: colorHex,
      transparent: true,
      opacity: 0.9,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.y = 0.6;
    mesh.scale.setScalar(startScale);
    this.scene.add(mesh);
    this.waves.push({ mesh, age: 0, maxAge, startScale, endScale, riseSpeed, material, geometry });
  }

  private handleResize = (): void => {
    if (this.disposed) return;
    const parent = this.renderer.domElement.parentElement;
    if (!parent) return;
    const width = Math.max(parent.clientWidth, 1);
    const height = Math.max(parent.clientHeight, 1);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height);
  };

  private animate = (): void => {
    if (this.disposed) return;
    this.animId = requestAnimationFrame(this.animate);

    const now = performance.now();
    const dt = Math.min((now - this.lastTime) / 1000, 0.05);
    this.lastTime = now;
    this.elapsed += dt;

    const lerpRate = 1 - Math.exp(-dt * 2.2);

    // Optional crimson atmosphere pulse on kill
    if (this.redFlashTimer > 0) {
      this.redFlashTimer = Math.max(0, this.redFlashTimer - dt);
      const redTint = new THREE.Color(0x550812);
      const amt = this.redFlashTimer * 0.5;
      this.fog.color.lerp(redTint, amt);
      (this.scene.background as THREE.Color).lerp(redTint, amt);
    } else {
      (this.scene.background as THREE.Color).lerp(this.targetSky, lerpRate);
      this.fog.color.lerp(this.targetFog, lerpRate);
    }
    const desiredFogDensity =
      this.currentSurpriseEvent === 'sisli_yilbasi'
        ? 0.056
        : this.currentSurpriseEvent === 'kar_firtinasi'
          ? 0.038
          : this.targetMood.fogDensity;
    this.fog.density = THREE.MathUtils.lerp(this.fog.density, desiredFogDensity, lerpRate);

    this.ambientLight.color.lerp(this.targetAmbient, lerpRate);
    this.ambientLight.intensity = THREE.MathUtils.lerp(
      this.ambientLight.intensity,
      this.targetMood.ambientIntensity,
      lerpRate,
    );
    this.sunLight.color.lerp(this.targetSun, lerpRate);
    this.sunLight.intensity = THREE.MathUtils.lerp(
      this.sunLight.intensity,
      this.targetMood.sunIntensity,
      lerpRate,
    );

    this.sunMesh.position.y = THREE.MathUtils.lerp(this.sunMesh.position.y, this.targetMood.sunY, lerpRate);
    this.sunHalo.position.copy(this.sunMesh.position);
    this.moonMat.opacity = THREE.MathUtils.lerp(this.moonMat.opacity, this.targetMood.moonOpacity, lerpRate);
    this.moonHaloMat.opacity = this.moonMat.opacity * 0.4;
    this.starsMat.opacity = THREE.MathUtils.lerp(this.starsMat.opacity, this.targetMood.starsOpacity, lerpRate);

    // Double Aurora Borealis animation
    this.auroraMat.opacity = THREE.MathUtils.lerp(
      this.auroraMat.opacity,
      this.targetMood.auroraOpacity * 0.44,
      lerpRate,
    );
    this.auroraMat2.opacity = THREE.MathUtils.lerp(
      this.auroraMat2.opacity,
      this.targetMood.auroraOpacity * 0.3,
      lerpRate,
    );
    const aurPos = this.auroraMesh.geometry.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < aurPos.count; i++) {
      const x = aurPos.getX(i);
      const y = aurPos.getY(i);
      aurPos.setZ(
        i,
        this.auroraBaseZ[i] +
          Math.sin(x * 0.16 + this.elapsed * 0.9) * 2.6 +
          Math.cos(y * 0.3 + this.elapsed * 0.6) * 0.9,
      );
    }
    aurPos.needsUpdate = true;
    this.auroraMat.color.setHSL(0.45 + Math.sin(this.elapsed * 0.25) * 0.08, 0.8, 0.6);

    const aurPos2 = this.auroraMesh2.geometry.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < aurPos2.count; i++) {
      const x = aurPos2.getX(i);
      aurPos2.setZ(i, this.auroraBaseZ2[i] + Math.cos(x * 0.15 + this.elapsed * 0.7) * 2.2);
    }
    aurPos2.needsUpdate = true;
    this.auroraMat2.color.setHSL(0.79 + Math.sin(this.elapsed * 0.22) * 0.07, 0.78, 0.62);

    // Cottage windows, lanterns, garlands & tree ornaments twinkle
    for (let i = 0; i < this.windowMaterials.length; i++) {
      const flicker = 0.92 + Math.sin(this.elapsed * 2.4 + i * 1.7) * 0.08;
      this.windowMaterials[i].emissiveIntensity = THREE.MathUtils.lerp(
        this.windowMaterials[i].emissiveIntensity,
        this.targetMood.windowGlow * flicker,
        lerpRate,
      );
    }
    for (let i = 0; i < this.lanternMaterials.length; i++) {
      const flick = 0.9 + Math.sin(this.elapsed * 3.1 + i * 2.1) * 0.1;
      this.lanternMaterials[i].emissiveIntensity = (0.7 + this.targetMood.windowGlow * 0.75) * flick;
    }
    for (let i = 0; i < this.garlandMaterials.length; i++) {
      const twinkle = 0.55 + 0.6 * Math.abs(Math.sin(this.elapsed * 2.2 + i * 0.65));
      this.garlandMaterials[i].emissiveIntensity = this.targetMood.treeGlow * twinkle;
    }
    for (let i = 0; i < this.ornamentMaterials.length; i++) {
      const twinkle = 0.65 + 0.55 * Math.abs(Math.sin(this.elapsed * 1.9 + i * 0.8));
      this.ornamentMaterials[i].emissiveIntensity = this.targetMood.treeGlow * twinkle;
    }
    this.starTopperMat.emissiveIntensity =
      this.targetMood.treeGlow * (1.35 + Math.sin(this.elapsed * 3.1) * 0.35);

    // Animate chimney smoke puffs
    for (const puff of this.smokePuffs) {
      puff.phase = (puff.phase + puff.speed * dt) % 1;
      const t = puff.phase;
      puff.sprite.position.set(
        puff.origin.x + Math.sin(this.elapsed * 0.8 + t * 4) * 0.35 + t * 0.8,
        puff.origin.y + t * 2.7,
        puff.origin.z + Math.cos(this.elapsed * 0.7 + t * 3) * 0.2,
      );
      const scale = 0.45 + t * 1.3;
      puff.sprite.scale.set(scale, scale, 1);
      (puff.sprite.material as THREE.SpriteMaterial).opacity = Math.sin(t * Math.PI) * 0.36;
    }

    // Animate live 3D player figurines around the plaza (elastic spawn + defense step-forward!)
    for (let i = 0; i < this.figurines.length; i++) {
      const f = this.figurines[i];

      if (f.spawnScale < 0.88) {
        f.spawnScale = Math.min(0.88, f.spawnScale + dt * 2.2);
        const overshoot =
          f.spawnScale < 0.72
            ? f.spawnScale * 1.18
            : THREE.MathUtils.lerp(0.95, 0.88, (f.spawnScale - 0.72) / 0.16);
        f.group.scale.setScalar(overshoot);
      }

      const isOnTrial = this.currentPhase === 'day_defense' && f.id === this.defenseAccusedPlayerId && f.alive;
      const desiredPos = isOnTrial ? f.homePos.clone().setLength(2.65) : f.homePos;
      f.group.position.lerp(desiredPos, lerpRate * 2.2);

      if (!f.alive) {
        if (f.booTimer > 0) {
          f.booTimer = Math.max(0, f.booTimer - dt);
          f.bodyGroup.position.y = 1.65 + Math.sin(this.elapsed * 14) * 0.25;
          f.bodyGroup.rotation.y += dt * 7.5;
          f.bodyGroup.scale.setScalar(1.25 + Math.sin(this.elapsed * 16) * 0.12);
        } else {
          f.bodyGroup.position.y = 0.75 + Math.sin(this.elapsed * 2.2 + i) * 0.22;
          f.bodyGroup.rotation.z = Math.sin(this.elapsed * 1.4 + i) * 0.08;
          f.bodyGroup.rotation.y = THREE.MathUtils.lerp(f.bodyGroup.rotation.y, 0, lerpRate);
          f.bodyGroup.scale.lerp(new THREE.Vector3(1, 1, 1), lerpRate);
        }
      } else if (isOnTrial) {
        f.bodyGroup.position.y = Math.sin(this.elapsed * 5.0) * 0.08;
        f.bodyGroup.rotation.z = Math.sin(this.elapsed * 4.0) * 0.06;
        f.bodyGroup.rotation.x = THREE.MathUtils.lerp(f.bodyGroup.rotation.x, 0, lerpRate);
      } else if (this.currentPhase === 'night') {
        f.bodyGroup.position.y = Math.sin(this.elapsed * 1.1 + i) * 0.02;
        f.bodyGroup.rotation.z = Math.sin(this.elapsed * 0.9 + i) * 0.05;
        f.bodyGroup.rotation.x = THREE.MathUtils.lerp(f.bodyGroup.rotation.x, 0.16, lerpRate);
      } else if (this.currentPhase === 'game_over') {
        const bounce = this.currentWinner === 'katiller' ? 0.18 : 0.42;
        f.bodyGroup.position.y = Math.abs(Math.sin(this.elapsed * 5.1 + i * 0.9)) * bounce;
        f.bodyGroup.rotation.z = Math.sin(this.elapsed * 4.8 + i) * 0.1;
        f.bodyGroup.rotation.x = THREE.MathUtils.lerp(f.bodyGroup.rotation.x, 0, lerpRate);
      } else {
        f.bodyGroup.position.y = Math.abs(Math.sin(this.elapsed * 2.4 + i * 0.8)) * 0.09;
        f.bodyGroup.rotation.z = Math.sin(this.elapsed * 1.6 + i) * 0.035;
        f.bodyGroup.rotation.x = THREE.MathUtils.lerp(f.bodyGroup.rotation.x, 0, lerpRate);
      }
      if (f.halo) {
        f.halo.rotation.z += dt * 1.5;
        f.halo.position.y = 2.45 + Math.sin(this.elapsed * 3.0) * 0.08;
      }
    }

    // Prowling shadow wisp gliding around perimeter during night
    if (this.currentPhase === 'night') {
      this.nightWisp.visible = true;
      const wa = this.elapsed * 0.72;
      this.nightWisp.position.set(
        Math.cos(wa) * 6.4,
        1.15 + Math.sin(this.elapsed * 3.2) * 0.35,
        Math.sin(wa) * 6.4,
      );
      this.nightWispMat.opacity = 0.28 + Math.sin(this.elapsed * 5.0) * 0.12;
    } else {
      this.nightWisp.visible = false;
    }

    // Dynamic 3D Spotlight (Golden Courtroom in day_defense, Crimson Police in day_discussion)
    const spotTargetId =
      this.currentPhase === 'day_defense'
        ? this.defenseAccusedPlayerId
        : this.currentPhase === 'day_discussion'
          ? this.mostAccusedPlayerId
          : null;
    const spotFig = spotTargetId
      ? this.figurines.find((item) => item.id === spotTargetId && item.alive)
      : undefined;
    if (spotFig) {
      this.spotlightGroup.visible = true;
      const targetPos = new THREE.Vector3();
      spotFig.group.getWorldPosition(targetPos);
      this.spotlightGroup.position.x = THREE.MathUtils.lerp(
        this.spotlightGroup.position.x,
        targetPos.x,
        lerpRate * 2.5,
      );
      this.spotlightGroup.position.z = THREE.MathUtils.lerp(
        this.spotlightGroup.position.z,
        targetPos.z,
        lerpRate * 2.5,
      );
      const isDefense = this.currentPhase === 'day_defense';
      const hex = isDefense ? 0xfbbf24 : 0xef4444;
      this.spotlightConeMat.color.setHex(hex);
      this.spotlightRingMat.color.setHex(hex);
      this.spotlightConeMat.opacity = (isDefense ? 0.32 : 0.24) + Math.sin(this.elapsed * 5.2) * 0.06;
      const pulse = 1.0 + Math.sin(this.elapsed * 4.8) * 0.15;
      this.spotlightRing.scale.set(pulse, 1, pulse);

      this.accusedDiamond.visible = true;
      this.accusedDiamondMat.color.setHex(isDefense ? 0xfde047 : 0xf87171);
      this.accusedDiamond.rotation.y += dt * 3.0;
      this.accusedDiamond.position.y = 2.95 + Math.sin(this.elapsed * 4.5) * 0.22;
    } else {
      this.spotlightGroup.visible = false;
      this.accusedDiamond.visible = false;
    }

    // 3D Silence Curse Halo around cursed living player
    const silencedFig =
      this.silencedPlayerId &&
      (this.currentPhase === 'morning_report' ||
        this.currentPhase === 'day_discussion' ||
        this.currentPhase === 'day_voting' ||
        this.currentPhase === 'day_defense')
        ? this.figurines.find((item) => item.id === this.silencedPlayerId && item.alive)
        : undefined;
    if (silencedFig) {
      this.silenceRing.visible = true;
      const sp = new THREE.Vector3();
      silencedFig.group.getWorldPosition(sp);
      this.silenceRing.position.set(sp.x, 1.35 + Math.sin(this.elapsed * 3.8) * 0.2, sp.z);
      this.silenceRing.rotation.z += dt * 2.2;
      const silScale = 0.96 + Math.sin(this.elapsed * 4.5) * 0.1;
      this.silenceRing.scale.setScalar(silScale);
    } else {
      this.silenceRing.visible = false;
    }

    // Update snowfall (blizzard boost during kar_firtinasi!)
    const isBlizzard = this.currentSurpriseEvent === 'kar_firtinasi';
    const snowFallMult = isBlizzard ? 2.9 : 1.0;
    const windSpeed = isBlizzard ? 5.2 : 0.42;
    for (let i = 0; i < this.snowSpeeds.length; i++) {
      this.snowPositions[i * 3 + 1] -= this.snowSpeeds[i] * snowFallMult * dt;
      this.snowPositions[i * 3] +=
        (isBlizzard ? windSpeed : Math.sin(this.elapsed * 0.7 + i) * windSpeed) * dt;
      if (this.snowPositions[i * 3] > 23) this.snowPositions[i * 3] = -23;
      if (this.snowPositions[i * 3 + 1] < 0) {
        this.snowPositions[i * 3 + 1] = 22 + Math.random() * 4;
        this.snowPositions[i * 3] = (Math.random() - 0.5) * 46;
        this.snowPositions[i * 3 + 2] = (Math.random() - 0.5) * 46;
      }
    }
    (this.snowGeometry.attributes.position as THREE.BufferAttribute).needsUpdate = true;

    // Occasional shooting stars in starry phases
    if (
      this.currentPhase === 'night' ||
      this.currentPhase === 'lobby' ||
      this.currentPhase === 'game_over'
    ) {
      this.shootingStarCooldown -= dt;
      if (this.shootingStarCooldown <= 0) {
        this.shootingStarCooldown = 4.2 + Math.random() * 4.5;
        this.spawnShootingStar();
      }
    }
    for (let i = this.shootingStars.length - 1; i >= 0; i--) {
      const s = this.shootingStars[i];
      s.age += dt;
      if (s.age >= s.maxAge) {
        this.scene.remove(s.line);
        s.line.geometry.dispose();
        (s.line.material as THREE.LineBasicMaterial).dispose();
        this.shootingStars.splice(i, 1);
        continue;
      }
      s.line.position.addScaledVector(s.velocity, dt);
      (s.line.material as THREE.LineBasicMaterial).opacity = 1 - s.age / s.maxAge;
    }

    // Periodic launching firework rockets during game_over
    if (this.currentPhase === 'game_over') {
      this.fireworkCooldown -= dt;
      if (this.fireworkCooldown <= 0) {
        this.fireworkCooldown = 1.35;
        const palette = [0xfde047, 0x38bdf8, 0xf472b6, 0x4ade80, 0xf97316];
        this.launchRocket(palette[Math.floor(Math.random() * palette.length)]);
      }
    }

    // Update flying firework rockets -> explode into double-shell glittering starbursts!
    for (let i = this.rockets.length - 1; i >= 0; i--) {
      const r = this.rockets[i];
      r.pos.addScaledVector(r.vel, dt);
      r.vel.y -= 2.2 * dt;
      r.mesh.position.copy(r.pos);
      const tAttr = r.trail.geometry.attributes.position as THREE.BufferAttribute;
      tAttr.setXYZ(0, r.pos.x, r.pos.y, r.pos.z);
      tAttr.setXYZ(1, r.pos.x - r.vel.x * 0.14, r.pos.y - r.vel.y * 0.14, r.pos.z - r.vel.z * 0.14);
      tAttr.needsUpdate = true;

      if (r.pos.y >= r.targetY || r.vel.y <= 1.2) {
        this.spawnBurst(r.pos.clone(), r.colorHex, 78, 7.0, 2.3, 1.9);
        this.spawnBurst(r.pos.clone(), 0xffffff, 30, 3.6, 1.6, 1.25);
        this.scene.remove(r.mesh);
        this.scene.remove(r.trail);
        r.mesh.geometry.dispose();
        (r.mesh.material as THREE.Material).dispose();
        r.trail.geometry.dispose();
        (r.trail.material as THREE.Material).dispose();
        this.rockets.splice(i, 1);
      }
    }

    // Update 3D falling confetti ribbons
    for (let i = this.confetti.length - 1; i >= 0; i--) {
      const c = this.confetti[i];
      c.age += dt;
      if (c.age >= c.maxAge || c.mesh.position.y < -0.5) {
        this.scene.remove(c.mesh);
        (c.mesh.material as THREE.Material).dispose();
        this.confetti.splice(i, 1);
        continue;
      }
      c.mesh.position.y -= c.velY * dt;
      c.mesh.position.x += Math.sin(this.elapsed * 3.0 + c.swayPhase) * 0.85 * dt;
      c.mesh.rotation.x += c.rotSpeedX * dt;
      c.mesh.rotation.y += c.rotSpeedY * dt;
    }

    // Luminous festive sky comet in starry phases
    if (
      this.currentPhase === 'lobby' ||
      this.currentPhase === 'night' ||
      this.currentPhase === 'game_over'
    ) {
      this.cometCooldown -= dt;
      if (this.cometCooldown <= 0) {
        this.cometCooldown = 13 + Math.random() * 6;
        this.spawnComet();
      }
    }
    for (let i = this.comets.length - 1; i >= 0; i--) {
      const cm = this.comets[i];
      cm.age += dt;
      if (cm.age >= cm.maxAge) {
        this.scene.remove(cm.group);
        cm.group.traverse((obj) => {
          if (obj instanceof THREE.Mesh || obj instanceof THREE.Line) {
            obj.geometry.dispose();
            (obj.material as THREE.Material).dispose();
          } else if (obj instanceof THREE.Sprite) {
            obj.material.dispose();
          }
        });
        this.comets.splice(i, 1);
        continue;
      }
      cm.pos.addScaledVector(cm.vel, dt);
      cm.group.position.copy(cm.pos);
    }

    // Update particle bursts
    for (let i = this.bursts.length - 1; i >= 0; i--) {
      const b = this.bursts[i];
      b.age += dt;
      if (b.age >= b.maxAge) {
        this.scene.remove(b.points);
        b.geometry.dispose();
        b.material.dispose();
        this.bursts.splice(i, 1);
        continue;
      }
      const attr = b.geometry.attributes.position as THREE.BufferAttribute;
      for (let j = 0; j < attr.count; j++) {
        b.velocities[j * 3 + 1] -= b.gravity * dt;
        attr.setXYZ(
          j,
          attr.getX(j) + b.velocities[j * 3] * dt,
          attr.getY(j) + b.velocities[j * 3 + 1] * dt,
          attr.getZ(j) + b.velocities[j * 3 + 2] * dt,
        );
      }
      attr.needsUpdate = true;
      b.material.opacity = Math.max(0, 1 - b.age / b.maxAge);
    }

    // Update expanding rings
    for (let i = this.waves.length - 1; i >= 0; i--) {
      const w = this.waves[i];
      w.age += dt;
      if (w.age >= w.maxAge) {
        this.scene.remove(w.mesh);
        w.geometry.dispose();
        w.material.dispose();
        this.waves.splice(i, 1);
        continue;
      }
      const progress = w.age / w.maxAge;
      const eased = 1 - Math.pow(1 - progress, 3);
      w.mesh.scale.setScalar(THREE.MathUtils.lerp(w.startScale, w.endScale, eased));
      w.mesh.position.y += w.riseSpeed * dt;
      w.material.opacity = (1 - progress) * 0.9;
    }

    // Update timed meshes (shield dome, golden light pillar)
    for (let i = this.timedMeshes.length - 1; i >= 0; i--) {
      const tm = this.timedMeshes[i];
      tm.age += dt;
      if (tm.age >= tm.maxAge) {
        this.scene.remove(tm.obj);
        tm.obj.traverse((obj) => {
          if (obj instanceof THREE.Mesh) {
            obj.geometry.dispose();
            if (Array.isArray(obj.material)) obj.material.forEach((m) => m.dispose());
            else obj.material.dispose();
          }
        });
        this.timedMeshes.splice(i, 1);
        continue;
      }
      tm.update(tm.age / tm.maxAge, dt);
    }

    // Camera gentle orbit + optional shake
    const orbitSpeed = this.currentPhase === 'night' ? 0.065 : 0.105;
    const angle = this.elapsed * orbitSpeed;
    const desiredX = Math.sin(angle) * this.targetMood.cameraRadius;
    const desiredZ = Math.cos(angle) * this.targetMood.cameraRadius;
    const desiredY = this.targetMood.cameraHeight + Math.sin(this.elapsed * 0.45) * 0.25;

    let shakeX = 0;
    let shakeY = 0;
    if (this.shakeTimer > 0) {
      this.shakeTimer = Math.max(0, this.shakeTimer - dt);
      const amp = this.shakeTimer * 0.72;
      shakeX = (Math.random() - 0.5) * amp;
      shakeY = (Math.random() - 0.5) * amp;
    }

    // Dynamic cinematic camera lookAt targeting spotlight/accused/victim smoothly
    const desiredLookAt = new THREE.Vector3(0, this.targetMood.lookAtY, 0);
    const camFocusId =
      this.currentPhase === 'day_defense'
        ? this.defenseAccusedPlayerId
        : this.currentPhase === 'morning_report' || this.currentPhase === 'vote_result'
          ? this.focusPlayerId
          : this.currentPhase === 'day_discussion'
            ? this.mostAccusedPlayerId
            : null;
    if (camFocusId) {
      const fFig = this.figurines.find((item) => item.id === camFocusId);
      if (fFig) {
        const fp = new THREE.Vector3();
        fFig.group.getWorldPosition(fp);
        const weight = this.currentPhase === 'day_defense' ? 0.65 : 0.35;
        desiredLookAt.x = fp.x * weight;
        desiredLookAt.z = fp.z * weight;
        desiredLookAt.y = 1.7;
      }
    }
    this.currentLookAt.lerp(desiredLookAt, lerpRate * 1.4);

    this.camera.position.x = THREE.MathUtils.lerp(this.camera.position.x, desiredX, lerpRate) + shakeX;
    this.camera.position.y = THREE.MathUtils.lerp(this.camera.position.y, desiredY, lerpRate) + shakeY;
    this.camera.position.z = THREE.MathUtils.lerp(this.camera.position.z, desiredZ, lerpRate);
    this.camera.lookAt(this.currentLookAt);

    this.renderer.render(this.scene, this.camera);
  };

  public dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.animId);
    window.removeEventListener('resize', this.handleResize);

    this.scene.traverse((obj) => {
      if (obj instanceof THREE.Mesh || obj instanceof THREE.Points || obj instanceof THREE.Line) {
        obj.geometry.dispose();
        if (Array.isArray(obj.material)) {
          obj.material.forEach((m) => m.dispose());
        } else {
          obj.material.dispose();
        }
      } else if (obj instanceof THREE.Sprite) {
        obj.material.dispose();
      }
    });
    this.spriteTexture.dispose();
    this.smokeTexture.dispose();
    this.confettiGeo.dispose();
    this.renderer.dispose();
    if (this.renderer.domElement.parentElement) {
      this.renderer.domElement.parentElement.removeChild(this.renderer.domElement);
    }
  }
}
