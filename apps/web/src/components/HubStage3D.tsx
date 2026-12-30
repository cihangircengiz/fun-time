import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import type { AvatarConfig, HubPlayer } from '@fun-time/shared';
import { buildAvatarMesh } from '@fun-time/game-hirsizvar/client';

export interface HubStage3DProps {
  mode: 'home' | 'lobby';
  variant?: 'fullscreen' | 'ambient' | 'embedded';
  players?: HubPlayer[];
  newYearMode?: boolean;
  accentColor?: string;
  className?: string;
}

const HOME_SHOWCASE_AVATARS: AvatarConfig[] = [
  { base: 'robot', color: '#06b6d4', hat: 'kulaklik', detail: 'kalp_gozluk' },
  { base: 'tilki', color: '#f97316', hat: 'buyucu', detail: 'papyon' },
  { base: 'panda', color: '#16a34a', hat: 'tac_2026', detail: 'gunes_gozluk' },
  { base: 'kurabiye', color: '#e11d48', hat: 'parti', detail: 'biyik' },
  { base: 'uzayli', color: '#84cc16', hat: 'korsan', detail: 'yildiz_gozluk' },
];

const EMPTY_LOBBY_MASCOTS: Array<{ name: string; avatar: AvatarConfig }> = [
  { name: 'Tilki', avatar: { base: 'tilki', color: '#f97316', hat: 'buyucu', detail: 'papyon' } },
  { name: 'Kardan Adam', avatar: { base: 'kardan_adam', color: '#dc2626', hat: 'noel', detail: 'atki' } },
  { name: 'Robot', avatar: { base: 'robot', color: '#06b6d4', hat: 'kulaklik', detail: 'kalp_gozluk' } },
];

function disposeObjectTree(root: THREE.Object3D) {
  root.traverse((obj) => {
    if (obj instanceof THREE.Mesh || obj instanceof THREE.Points || obj instanceof THREE.Line) {
      obj.geometry?.dispose();
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const m of mats) {
        if (!m) continue;
        if ('map' in m && m.map instanceof THREE.Texture) m.map.dispose();
        m.dispose();
      }
    } else if (obj instanceof THREE.Sprite) {
      if (obj.material.map) obj.material.map.dispose();
      obj.material.dispose();
    }
  });
}

function createAuroraTexture(hexA: string, hexB: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;

  const grad = ctx.createLinearGradient(0, 0, 0, 128);
  grad.addColorStop(0, 'rgba(0,0,0,0)');
  grad.addColorStop(0.28, `${hexA}66`);
  grad.addColorStop(0.55, `${hexB}bb`);
  grad.addColorStop(0.82, `${hexA}44`);
  grad.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 512, 128);

  // Horizontal edge fade so ribbons melt into the dark sky
  ctx.globalCompositeOperation = 'destination-in';
  const hGrad = ctx.createLinearGradient(0, 0, 512, 0);
  hGrad.addColorStop(0, 'rgba(255,255,255,0)');
  hGrad.addColorStop(0.18, 'rgba(255,255,255,1)');
  hGrad.addColorStop(0.82, 'rgba(255,255,255,1)');
  hGrad.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = hGrad;
  ctx.fillRect(0, 0, 512, 128);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function createNameplateSprite(name: string, accentHex: string, isHost: boolean): THREE.Sprite {
  const canvas = document.createElement('canvas');
  const dpr = 2;
  const font = '800 26px "Outfit", "Nunito", system-ui, sans-serif';
  const ctx = canvas.getContext('2d')!;
  ctx.font = font;
  const text = `${isHost ? '👑 ' : ''}${name.slice(0, 14)}`;
  const measured = ctx.measureText(text).width;
  const w = Math.max(120, Math.min(320, Math.ceil(measured + 40)));
  const h = 52;
  canvas.width = w * dpr;
  canvas.height = h * dpr;
  ctx.scale(dpr, dpr);

  ctx.beginPath();
  ctx.roundRect(3, 3, w - 6, h - 6, h / 2 - 3);
  ctx.fillStyle = 'rgba(9, 14, 32, 0.86)';
  ctx.fill();
  ctx.lineWidth = 2.5;
  ctx.strokeStyle = isHost ? '#fbbf24' : accentHex;
  ctx.stroke();

  ctx.font = font;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#f8fafc';
  ctx.fillText(text, w / 2, h / 2 + 1);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;

  const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false });
  const sprite = new THREE.Sprite(mat);
  const aspect = w / h;
  const spriteH = 0.42;
  sprite.scale.set(spriteH * aspect, spriteH, 1);
  sprite.renderOrder = 6;
  return sprite;
}

function createStageAvatarEntry(
  cfg: AvatarConfig,
  label: string | null,
  isHost: boolean,
  connected: boolean,
  isNew: boolean,
): THREE.Group {
  const wrapper = new THREE.Group();
  const mesh = buildAvatarMesh(cfg);
  mesh.scale.setScalar(label ? 0.72 : 0.84);
  wrapper.add(mesh);

  if (label) {
    const sprite = createNameplateSprite(label, cfg.color || '#fbbf24', isHost);
    sprite.position.set(0, 1.94, 0);
    if (!connected) sprite.material.opacity = 0.55;
    wrapper.add(sprite);
  }

  wrapper.userData = {
    bodyGroup: mesh.userData?.bodyGroup as THREE.Group | undefined,
    spawnAt: isNew ? performance.now() : -10000,
    phaseOffset: Math.random() * Math.PI * 2,
    connected,
  };
  return wrapper;
}

export function HubStage3D({
  mode,
  variant = 'fullscreen',
  players = [],
  newYearMode = true,
  accentColor = '#f59e0b',
  className = '',
}: HubStage3DProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const avatarGroupRef = useRef<THREE.Group | null>(null);
  const seenPlayersRef = useRef<Set<string>>(new Set());
  const modeRef = useRef(mode);
  const newYearRef = useRef(newYearMode);
  const stageCountRef = useRef<number>(3);
  const targetAccentRef = useRef(new THREE.Color(accentColor));
  const [webglFailed, setWebglFailed] = useState(false);

  modeRef.current = mode;
  newYearRef.current = newYearMode;

  useEffect(() => {
    try {
      targetAccentRef.current.set(accentColor || '#f59e0b');
    } catch {
      targetAccentRef.current.set('#f59e0b');
    }
  }, [accentColor]);

  const playersKey = JSON.stringify(
    players.slice(0, 12).map((p) => ({
      id: p.playerId,
      name: p.name,
      avatar: p.avatar,
      connected: p.connected,
      isRemoteHost: p.isRemoteHost,
    })),
  );

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const isEmbedded = variant === 'embedded';
    const isAmbient = variant === 'ambient';

    const getSize = () => {
      if (isEmbedded) {
        return {
          width: Math.max(el.clientWidth, 240),
          height: Math.max(el.clientHeight, 180),
        };
      }
      return {
        width: Math.max(window.innerWidth, 320),
        height: Math.max(window.innerHeight, 240),
      };
    };

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: true,
        alpha: true,
        powerPreference: 'high-performance',
      });
    } catch {
      setWebglFailed(true);
      return;
    }

    const { width, height } = getSize();
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(width, height);
    renderer.setClearColor(0x000000, 0);
    if (isEmbedded) {
      renderer.domElement.style.display = 'block';
      renderer.domElement.style.width = '100%';
      renderer.domElement.style.height = '100%';
      renderer.domElement.style.touchAction = 'pan-y';
    }
    el.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.fog = new THREE.FogExp2(0x070b1a, isEmbedded ? 0.014 : 0.032);

    const camera = new THREE.PerspectiveCamera(isEmbedded ? 38 : 40, width / height, 0.1, 100);
    camera.position.set(0, isEmbedded ? 2.08 : 2.3, isEmbedded ? 6.95 : 8.8);

    // Lighting
    scene.add(new THREE.AmbientLight(0xdbeafe, 0.92));

    const keyLight = new THREE.DirectionalLight(0xfff7ed, 1.45);
    keyLight.position.set(4, 8, 6);
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0x38bdf8, 0.95);
    rimLight.position.set(-6, 5, -5);
    scene.add(rimLight);

    const orbitLightA = new THREE.PointLight(0xf59e0b, 3.2, 22);
    orbitLightA.position.set(-4, 2.8, 3);
    scene.add(orbitLightA);

    const orbitLightB = new THREE.PointLight(0xa855f7, 2.8, 22);
    orbitLightB.position.set(4, 3.2, 2);
    scene.add(orbitLightB);

    let stageRoot: THREE.Group | null = null;
    let stageGroup: THREE.Group | null = null;
    let outerRingMat: THREE.MeshStandardMaterial | null = null;
    let crystalGroup: THREE.Group | null = null;
    let crystal: THREE.Mesh | null = null;
    let crystalMat: THREE.MeshStandardMaterial | null = null;
    let haloRingA: THREE.Mesh | null = null;
    let haloRingB: THREE.Mesh | null = null;
    const propMeshes: Array<{ mesh: THREE.Mesh; r: number; y: number; a: number; idx: number }> = [];
    let avatarGroup: THREE.Group | null = null;

    if (!isAmbient) {
      stageRoot = new THREE.Group();
      scene.add(stageRoot);

      // Ground glow / reflection apron
      const floorGlow = new THREE.Mesh(
        new THREE.CircleGeometry(isEmbedded ? 6.5 : 13, 48),
        new THREE.MeshBasicMaterial({
          color: 0x0b1530,
          transparent: true,
          opacity: isEmbedded ? 0.34 : 0.42,
        }),
      );
      floorGlow.rotation.x = -Math.PI / 2;
      floorGlow.position.y = -0.32;
      scene.add(floorGlow);

      // Illuminated 3D Party Turntable Stage
      stageGroup = new THREE.Group();
      stageGroup.position.y = -0.14;
      if (isEmbedded) {
        stageGroup.scale.setScalar(0.8);
      }
      stageRoot.add(stageGroup);

      const disc = new THREE.Mesh(
        new THREE.CylinderGeometry(3.75, 4.18, 0.3, 56),
        new THREE.MeshStandardMaterial({
          color: 0x0f172a,
          roughness: 0.28,
          metalness: 0.72,
        }),
      );
      stageGroup.add(disc);

      const topInlay = new THREE.Mesh(
        new THREE.CylinderGeometry(3.52, 3.52, 0.04, 56),
        new THREE.MeshStandardMaterial({
          color: 0x172554,
          emissive: 0x1e3a8a,
          emissiveIntensity: 0.28,
          roughness: 0.35,
          metalness: 0.5,
        }),
      );
      topInlay.position.y = 0.14;
      stageGroup.add(topInlay);

      const innerRingMat = new THREE.MeshStandardMaterial({
        color: 0xfde047,
        emissive: 0xf59e0b,
        emissiveIntensity: 1.25,
        roughness: 0.2,
        metalness: 0.65,
      });
      const innerRing = new THREE.Mesh(new THREE.TorusGeometry(2.65, 0.048, 12, 72), innerRingMat);
      innerRing.rotation.x = Math.PI / 2;
      innerRing.position.y = 0.17;
      stageGroup.add(innerRing);

      outerRingMat = new THREE.MeshStandardMaterial({
        color: 0xf59e0b,
        emissive: 0xf59e0b,
        emissiveIntensity: 1.5,
        roughness: 0.2,
        metalness: 0.6,
      });
      const outerRing = new THREE.Mesh(new THREE.TorusGeometry(3.78, 0.068, 14, 72), outerRingMat);
      outerRing.rotation.x = Math.PI / 2;
      outerRing.position.y = 0.13;
      stageGroup.add(outerRing);

      // Subtle glowing radial rim posts around stage edge
      const postGeo = new THREE.CylinderGeometry(0.035, 0.035, 0.22, 8);
      const bulbGeo = new THREE.SphereGeometry(0.075, 10, 10);
      const bulbMatA = new THREE.MeshBasicMaterial({ color: 0xfde047 });
      const bulbMatB = new THREE.MeshBasicMaterial({ color: 0x38bdf8 });
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * Math.PI * 2;
        const post = new THREE.Mesh(postGeo, innerRingMat);
        post.position.set(Math.cos(a) * 3.82, 0.22, Math.sin(a) * 3.82);
        stageGroup.add(post);

        const bulb = new THREE.Mesh(bulbGeo, i % 2 === 0 ? bulbMatA : bulbMatB);
        bulb.position.set(Math.cos(a) * 3.82, 0.35, Math.sin(a) * 3.82);
        stageGroup.add(bulb);
      }

      // Suspended Rotating Disco Crystal / Star Centerpiece
      crystalGroup = new THREE.Group();
      crystalGroup.position.set(0, isEmbedded ? 2.75 : 3.25, isEmbedded ? -0.45 : -0.5);
      if (isEmbedded) {
        crystalGroup.scale.setScalar(0.76);
      }
      scene.add(crystalGroup);

      crystalMat = new THREE.MeshStandardMaterial({
        color: 0xfef08a,
        emissive: 0xf59e0b,
        emissiveIntensity: 0.85,
        metalness: 0.88,
        roughness: 0.12,
      });
      crystal = new THREE.Mesh(new THREE.OctahedronGeometry(0.46, 0), crystalMat);
      crystalGroup.add(crystal);

      haloRingA = new THREE.Mesh(
        new THREE.TorusGeometry(0.84, 0.025, 10, 48),
        new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.72 }),
      );
      haloRingA.rotation.x = Math.PI / 2.6;
      crystalGroup.add(haloRingA);

      haloRingB = new THREE.Mesh(
        new THREE.TorusGeometry(1.06, 0.02, 10, 48),
        new THREE.MeshBasicMaterial({ color: 0xfbbf24, transparent: true, opacity: 0.55 }),
      );
      haloRingB.rotation.y = Math.PI / 3;
      crystalGroup.add(haloRingB);

      // Floating Glossy 3D Party Props orbiting behind/above outer rim (never blocking avatars)
      const propsGroup = new THREE.Group();
      scene.add(propsGroup);
      const propSpecs = [
        { geo: new THREE.IcosahedronGeometry(0.22, 0), col: 0xf43f5e, r: 5.5, y: 2.3, a: 2.2 },
        { geo: new THREE.TorusGeometry(0.22, 0.065, 10, 20), col: 0x38bdf8, r: 5.8, y: 2.8, a: 3.1 },
        { geo: new THREE.OctahedronGeometry(0.22, 0), col: 0xfacc15, r: 5.4, y: 1.9, a: 4.1 },
        { geo: new THREE.SphereGeometry(0.19, 14, 14), col: 0xc084fc, r: 5.7, y: 3.1, a: 5.0 },
        { geo: new THREE.DodecahedronGeometry(0.2, 0), col: 0x34d399, r: 5.6, y: 2.5, a: 5.6 },
        { geo: new THREE.TorusGeometry(0.18, 0.055, 10, 20), col: 0xfb923c, r: 5.5, y: 2.7, a: 3.7 },
      ];
      propSpecs.forEach((sp, idx) => {
        const m = new THREE.MeshStandardMaterial({
          color: sp.col,
          emissive: sp.col,
          emissiveIntensity: 0.4,
          metalness: 0.65,
          roughness: 0.22,
        });
        const mesh = new THREE.Mesh(sp.geo, m);
        if (isEmbedded) {
          mesh.scale.setScalar(0.78);
        }
        propsGroup.add(mesh);
        propMeshes.push({
          mesh,
          r: isEmbedded ? 3.1 + (idx % 3) * 0.25 : sp.r,
          y: isEmbedded ? 1.65 + (idx % 3) * 0.35 : sp.y,
          a: sp.a,
          idx,
        });
      });

      // Live Avatar Group standing on top of the turntable
      avatarGroup = new THREE.Group();
      avatarGroup.position.y = 0.04;
      stageRoot.add(avatarGroup);
      avatarGroupRef.current = avatarGroup;
    } else {
      avatarGroupRef.current = null;
    }

    // Animated 3D Aurora Ribbons
    const nyAuroraTex: THREE.CanvasTexture[] = [];
    const studioAuroraTex: THREE.CanvasTexture[] = [];
    const auroraRibbons: Array<{
      mesh: THREE.Mesh;
      basePos: Float32Array;
      speed: number;
      amp: number;
      offset: number;
      mat: THREE.MeshBasicMaterial;
    }> = [];
    if (!isEmbedded) {
      nyAuroraTex.push(
        createAuroraTexture('#10b981', '#38bdf8'),
        createAuroraTexture('#6366f1', '#22d3ee'),
        createAuroraTexture('#f59e0b', '#ec4899'),
      );
      studioAuroraTex.push(
        createAuroraTexture('#ec4899', '#8b5cf6'),
        createAuroraTexture('#06b6d4', '#3b82f6'),
        createAuroraTexture('#f59e0b', '#f43f5e'),
      );
      const ribbonConfigs = [
        { y: 4.4, z: -8.5, rotX: 0.14, rotZ: -0.05, w: 26, h: 3.4, speed: 0.7, amp: 0.55, offset: 0 },
        { y: 5.3, z: -10.8, rotX: 0.2, rotZ: 0.04, w: 28, h: 4.1, speed: 0.5, amp: 0.72, offset: 2.1 },
        { y: 3.6, z: -9.6, rotX: 0.08, rotZ: -0.08, w: 24, h: 2.8, speed: 0.9, amp: 0.45, offset: 4.2 },
      ];
      ribbonConfigs.forEach((rc, i) => {
        const geo = new THREE.PlaneGeometry(rc.w, rc.h, 48, 2);
        const posAttr = geo.attributes.position as THREE.BufferAttribute;
        const basePos = new Float32Array(posAttr.array.length);
        basePos.set(posAttr.array);
        const mat = new THREE.MeshBasicMaterial({
          map: newYearRef.current ? nyAuroraTex[i] : studioAuroraTex[i],
          transparent: true,
          opacity: 0.62,
          side: THREE.DoubleSide,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        });
        const mesh = new THREE.Mesh(geo, mat);
        mesh.position.set(0, rc.y, rc.z);
        mesh.rotation.set(rc.rotX, 0, rc.rotZ);
        scene.add(mesh);
        auroraRibbons.push({ mesh, basePos, speed: rc.speed, amp: rc.amp, offset: rc.offset, mat });
      });
    }

    // Twinkling 3D Starfield & Floating Gold Bokeh Dust
    const starCount = isEmbedded ? 95 : 260;
    const starPositions = new Float32Array(starCount * 3);
    const starSpeeds = new Float32Array(starCount);
    const starColors = new Float32Array(starCount * 3);
    const dustPalette = [
      new THREE.Color('#fef08a'),
      new THREE.Color('#ffffff'),
      new THREE.Color('#7dd3fc'),
      new THREE.Color('#f9a8d4'),
    ];
    for (let i = 0; i < starCount; i++) {
      if (isEmbedded) {
        starPositions[i * 3] = (Math.random() - 0.5) * 10;
        starPositions[i * 3 + 1] = -0.5 + Math.random() * 5.3;
        starPositions[i * 3 + 2] = -5 + Math.random() * 8;
      } else {
        starPositions[i * 3] = (Math.random() - 0.5) * 28;
        starPositions[i * 3 + 1] = Math.random() * 14 - 1.2;
        starPositions[i * 3 + 2] = -14 + Math.random() * 20;
      }
      starSpeeds[i] = 0.08 + Math.random() * 0.24;
      const c = dustPalette[i % dustPalette.length];
      starColors[i * 3] = c.r;
      starColors[i * 3 + 1] = c.g;
      starColors[i * 3 + 2] = c.b;
    }
    const starGeo = new THREE.BufferGeometry();
    starGeo.setAttribute('position', new THREE.BufferAttribute(starPositions, 3));
    starGeo.setAttribute('color', new THREE.BufferAttribute(starColors, 3));
    const starMat = new THREE.PointsMaterial({
      size: isEmbedded ? 0.11 : 0.14,
      vertexColors: true,
      transparent: true,
      opacity: 0.78,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const stars = new THREE.Points(starGeo, starMat);
    scene.add(stars);

    // Subtle pointer parallax (fullscreen/ambient) or horizontal turntable drag (embedded)
    let targetPx = 0;
    let targetPy = 0;
    let px = 0;
    let py = 0;
    let isDragging = false;
    let lastDragX = 0;
    let dragRotY = 0;
    let curRotY = 0;

    const onWindowPointerMove = (e: PointerEvent) => {
      if (isEmbedded) {
        if (!isDragging) return;
        const dx = e.clientX - lastDragX;
        lastDragX = e.clientX;
        dragRotY += dx * 0.012;
        return;
      }
      const nx = (e.clientX / Math.max(window.innerWidth, 1)) * 2 - 1;
      const ny = (e.clientY / Math.max(window.innerHeight, 1)) * 2 - 1;
      targetPx = nx * 0.45;
      targetPy = -ny * 0.28;
    };

    const onCanvasPointerDown = (e: PointerEvent) => {
      isDragging = true;
      lastDragX = e.clientX;
    };

    const onWindowPointerUp = () => {
      isDragging = false;
    };

    if (isEmbedded) {
      renderer.domElement.addEventListener('pointerdown', onCanvasPointerDown);
      window.addEventListener('pointermove', onWindowPointerMove, { passive: true });
      window.addEventListener('pointerup', onWindowPointerUp);
      window.addEventListener('pointercancel', onWindowPointerUp);
    } else {
      window.addEventListener('pointermove', onWindowPointerMove, { passive: true });
    }

    const onResize = () => {
      const { width: w, height: h } = getSize();
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    window.addEventListener('resize', onResize);

    let resizeObserver: ResizeObserver | null = null;
    if (isEmbedded && typeof ResizeObserver !== 'undefined') {
      resizeObserver = new ResizeObserver(onResize);
      resizeObserver.observe(el);
    }

    const onContextLost = (e: Event) => {
      e.preventDefault();
      setWebglFailed(true);
    };
    renderer.domElement.addEventListener('webglcontextlost', onContextLost);

    const currentAccent = new THREE.Color('#f59e0b');
    let curCamY = 2.08;
    let curCamZ = 6.95;
    let curLookY = 1.08;
    let lastNewYear = newYearRef.current;
    let rafId = 0;
    const startTime = performance.now();

    const animate = (now: number) => {
      rafId = requestAnimationFrame(animate);
      const t = (now - startTime) / 1000;
      const aspect = window.innerWidth / Math.max(window.innerHeight, 1);
      const isDesktop = window.innerWidth >= 1024;
      const isLobby = modeRef.current === 'lobby';

      // Smoothly switch aurora texture theme when New Year toggle changes
      if (!isEmbedded && newYearRef.current !== lastNewYear) {
        lastNewYear = newYearRef.current;
        auroraRibbons.forEach((rb, i) => {
          rb.mat.map = lastNewYear ? nyAuroraTex[i] : studioAuroraTex[i];
          rb.mat.needsUpdate = true;
        });
      }

      // Lerp accent spotlight & neon ring color smoothly to hovered game card
      currentAccent.lerp(targetAccentRef.current, 0.06);
      orbitLightA.color.copy(currentAccent);
      if (!isAmbient) {
        outerRingMat?.color.copy(currentAccent);
        outerRingMat?.emissive.copy(currentAccent);
        crystalMat?.emissive.copy(currentAccent);
      }

      // Orbiting colored lights
      orbitLightA.position.set(Math.cos(t * 0.48) * 4.5, 2.7 + Math.sin(t * 0.9) * 0.5, Math.sin(t * 0.48) * 4.0);
      orbitLightB.position.set(Math.cos(t * 0.36 + Math.PI) * 4.8, 3.0 + Math.cos(t * 0.7) * 0.45, Math.sin(t * 0.36 + Math.PI) * 4.2);

      // Camera framing
      if (isEmbedded) {
        const count = stageCountRef.current;
        let targetZ = 8.65;
        let targetY = 2.38;
        let targetLookY = 0.96;
        if (count <= 1) {
          targetZ = 6.1;
          targetY = 1.92;
          targetLookY = 1.12;
        } else if (count <= 3) {
          targetZ = 6.95;
          targetY = 2.08;
          targetLookY = 1.08;
        } else if (count <= 6) {
          targetZ = 7.85;
          targetY = 2.22;
          targetLookY = 1.02;
        }
        if (camera.aspect < 1.25) {
          targetZ *= 1.25 / Math.max(camera.aspect, 0.85);
        }
        curCamY += (targetY - curCamY) * 0.06;
        curCamZ += (targetZ - curCamZ) * 0.06;
        curLookY += (targetLookY - curLookY) * 0.06;
        camera.position.set(0, curCamY, curCamZ);
        camera.lookAt(0, curLookY, 0);

        if (stageRoot) {
          const targetRot = isDragging ? dragRotY : dragRotY + Math.sin(t * 0.28) * 0.22;
          curRotY += (targetRot - curRotY) * 0.08;
          stageRoot.rotation.y = curRotY;
        }
      } else if (isAmbient) {
        px += (targetPx - px) * 0.04;
        py += (targetPy - py) * 0.04;
        camera.position.set(px * 0.65, 2.0 + py * 0.35, 6.2);
        camera.lookAt(0, 1.5, -6);
      } else {
        // Smooth pointer parallax & responsive camera framing
        px += (targetPx - px) * 0.04;
        py += (targetPy - py) * 0.04;

        const baseX = isLobby && isDesktop ? -1.8 : 0;
        const baseY = isLobby && isDesktop ? 2.25 : 2.35;
        const baseZ = aspect < 0.9 ? 11.4 : isLobby && isDesktop ? 10.1 : 8.5;
        const lookX = baseX;
        const lookY = isLobby && isDesktop ? 0.12 : 0.65;

        camera.position.set(baseX + px, baseY + py, baseZ);
        camera.lookAt(lookX, lookY, 0);
      }

      if (!isAmbient) {
        // Turntable gentle spin
        if (stageGroup) stageGroup.rotation.y = t * 0.14;

        // Suspended crystal centerpiece
        if (crystal && crystalGroup && haloRingA && haloRingB) {
          crystal.rotation.y = t * 0.62;
          crystal.rotation.x = Math.sin(t * 0.4) * 0.25;
          crystalGroup.position.y = isEmbedded
            ? 2.75 + Math.sin(t * 1.15) * 0.1
            : 3.2 + Math.sin(t * 1.15) * 0.16;
          haloRingA.rotation.z = t * 0.55;
          haloRingB.rotation.x = t * 0.4;
        }

        // Orbiting floating party props (kept in the back semicircle so they stay behind avatars)
        for (const p of propMeshes) {
          const sweep = p.a + Math.sin(t * 0.28 + p.idx) * 0.45;
          p.mesh.position.set(
            Math.cos(sweep) * p.r,
            p.y + Math.sin(t * 1.4 + p.idx) * (isEmbedded ? 0.18 : 0.24),
            isEmbedded
              ? -Math.abs(Math.sin(sweep) * p.r * 0.55) - 0.85
              : -Math.abs(Math.sin(sweep) * p.r * 0.65) - 1.2,
          );
          p.mesh.rotation.x = t * 0.7 + p.idx;
          p.mesh.rotation.y = t * 0.5 + p.idx * 0.7;
        }

        // Avatar gentle breathing, bobbing & spawn hop
        if (avatarGroup) {
          avatarGroup.children.forEach((entry, idx) => {
            const body = entry.userData?.bodyGroup as THREE.Group | undefined;
            const phaseOffset = (entry.userData?.phaseOffset as number) || idx;
            const spawnElapsed = (now - ((entry.userData?.spawnAt as number) ?? -10000)) / 1000;
            const spawnHop = spawnElapsed >= 0 && spawnElapsed < 0.7
              ? Math.sin((spawnElapsed / 0.7) * Math.PI) * 0.55
              : 0;

            if (body) {
              const wave = Math.sin(t * 2.2 + phaseOffset) * 0.055;
              const playfulHop = Math.max(0, Math.sin(t * 1.1 + idx * 1.45)) > 0.92
                ? Math.sin((t * 8 + idx) % Math.PI) * 0.14
                : 0;
              body.position.y = wave + playfulHop + spawnHop;
              body.rotation.z = Math.sin(t * 1.5 + phaseOffset) * 0.04;
            }
            entry.rotation.y = Math.sin(t * 0.8 + phaseOffset) * 0.22;
          });
        }
      }

      // Animated undulating aurora ribbons
      if (!isEmbedded) {
        for (const rb of auroraRibbons) {
          const pos = rb.mesh.geometry.attributes.position as THREE.BufferAttribute;
          const arr = pos.array as Float32Array;
          const base = rb.basePos;
          for (let i = 0; i < arr.length; i += 3) {
            const bx = base[i];
            const by = base[i + 1];
            arr[i + 1] = by + Math.sin(bx * 0.28 + t * rb.speed + rb.offset) * rb.amp;
            arr[i + 2] = Math.cos(bx * 0.2 + t * rb.speed * 0.8 + rb.offset) * (rb.amp * 1.6);
          }
          pos.needsUpdate = true;
        }
      }

      // Twinkling upward-drifting bokeh dust
      const sAttr = starGeo.attributes.position as THREE.BufferAttribute;
      const sArr = sAttr.array as Float32Array;
      const maxStarY = isEmbedded ? 4.8 : 12.5;
      const minStarY = isEmbedded ? -0.5 : -1.2;
      for (let i = 0; i < starCount; i++) {
        sArr[i * 3 + 1] += starSpeeds[i] * 0.014;
        if (sArr[i * 3 + 1] > maxStarY) sArr[i * 3 + 1] = minStarY;
      }
      sAttr.needsUpdate = true;
      starMat.opacity = 0.65 + Math.sin(t * 1.8) * 0.14;

      renderer.render(scene, camera);
    };
    rafId = requestAnimationFrame(animate);

    return () => {
      cancelAnimationFrame(rafId);
      if (isEmbedded) {
        renderer.domElement.removeEventListener('pointerdown', onCanvasPointerDown);
        window.removeEventListener('pointermove', onWindowPointerMove);
        window.removeEventListener('pointerup', onWindowPointerUp);
        window.removeEventListener('pointercancel', onWindowPointerUp);
      } else {
        window.removeEventListener('pointermove', onWindowPointerMove);
      }
      window.removeEventListener('resize', onResize);
      resizeObserver?.disconnect();
      renderer.domElement.removeEventListener('webglcontextlost', onContextLost);
      disposeObjectTree(scene);
      nyAuroraTex.forEach((tx) => tx.dispose());
      studioAuroraTex.forEach((tx) => tx.dispose());
      renderer.dispose();
      if (renderer.domElement.parentElement) {
        renderer.domElement.parentElement.removeChild(renderer.domElement);
      }
      avatarGroupRef.current = null;
    };
  }, [variant]);

  // Sync live 3D avatars without recreating the WebGLRenderer
  useEffect(() => {
    if (variant === 'ambient') return;
    const group = avatarGroupRef.current;
    if (!group) return;

    const list = players.slice(0, 12);
    stageCountRef.current =
      mode === 'home'
        ? HOME_SHOWCASE_AVATARS.length
        : list.length === 0
          ? EMPTY_LOBBY_MASCOTS.length
          : list.length;

    while (group.children.length > 0) {
      const child = group.children[0];
      group.remove(child);
      disposeObjectTree(child);
    }

    if (mode === 'home') {
      const count = HOME_SHOWCASE_AVATARS.length;
      HOME_SHOWCASE_AVATARS.forEach((cfg, idx) => {
        const frac = count > 1 ? idx / (count - 1) - 0.5 : 0;
        const angle = frac * 1.25;
        const x = Math.sin(angle) * 3.15;
        const z = Math.cos(angle) * 0.95 - 0.45;
        const entry = createStageAvatarEntry(cfg, null, false, true, false);
        entry.position.set(x, 0, z);
        entry.rotation.y = -angle * 0.35;
        group.add(entry);
      });
      return;
    }

    const isEmbedded = variant === 'embedded';

    // Lobby mode: show connected Hub players (up to 12) OR 3 preview mascots when empty
    if (list.length === 0) {
      EMPTY_LOBBY_MASCOTS.forEach((m, idx) => {
        const frac = idx / 2 - 0.5;
        const entry = createStageAvatarEntry(m.avatar, m.name, false, true, false);
        if (isEmbedded) {
          entry.position.set(frac * 2.55, 0, idx === 1 ? 0.45 : -0.22);
          entry.scale.setScalar(idx === 1 ? 1.0 : 0.88);
        } else {
          entry.position.set(frac * 3.2, 0, idx === 1 ? 0.55 : -0.15);
          entry.scale.setScalar(idx === 1 ? 1.04 : 0.92);
        }
        group.add(entry);
      });
      return;
    }

    const total = list.length;
    const isTwoRows = total > 6;
    list.forEach((p, idx) => {
      const isNew = !seenPlayersRef.current.has(p.playerId);
      seenPlayersRef.current.add(p.playerId);
      const entry = createStageAvatarEntry(p.avatar, p.name, p.isRemoteHost, p.connected, isNew);

      if (isEmbedded) {
        if (total === 1) {
          entry.position.set(0, 0, 0.2);
          entry.scale.setScalar(1.08);
        } else if (!isTwoRows) {
          const frac = idx / (total - 1) - 0.5;
          const span = Math.min(3.6, 1.18 * (total - 1));
          const angle = frac * Math.min(1.45, 0.42 * (total - 1));
          entry.position.set(
            Math.sin(angle) * (span * 0.62),
            0,
            Math.cos(angle) * 0.72 - 0.28,
          );
          entry.scale.setScalar(total <= 3 ? 0.96 : 0.84);
        } else {
          const row = idx < 6 ? 0 : 1;
          const rowIdx = row === 0 ? idx : idx - 6;
          const rowCount = row === 0 ? 6 : total - 6;
          const frac = rowCount > 1 ? rowIdx / (rowCount - 1) - 0.5 : 0;
          entry.position.set(
            frac * (row === 0 ? 3.7 : 3.3),
            0,
            row === 0 ? 0.78 : -0.62,
          );
          entry.scale.setScalar(0.72);
        }
      } else if (!isTwoRows) {
        const frac = total > 1 ? idx / (total - 1) - 0.5 : 0;
        const span = Math.min(4.8, 1.35 * Math.max(1, total - 1));
        const angle = frac * Math.min(1.5, 0.38 * Math.max(1, total - 1));
        entry.position.set(
          Math.sin(angle) * (span * 0.65),
          0,
          Math.cos(angle) * 0.9 - 0.35,
        );
        entry.scale.setScalar(total <= 3 ? 1.0 : 0.88);
      } else {
        const row = idx < 6 ? 0 : 1;
        const rowIdx = row === 0 ? idx : idx - 6;
        const rowCount = row === 0 ? 6 : total - 6;
        const frac = rowCount > 1 ? rowIdx / (rowCount - 1) - 0.5 : 0;
        entry.position.set(frac * (row === 0 ? 4.8 : 4.2), row === 0 ? 0 : 0, row === 0 ? 0.95 : -0.65);
        entry.scale.setScalar(0.76);
      }
      group.add(entry);
    });
  }, [mode, variant, playersKey]);

  const testId = variant === 'embedded' ? 'hub-stage-3d-embedded' : 'hub-stage-3d';

  if (webglFailed) {
    if (variant === 'embedded') {
      return (
        <div
          data-testid={testId}
          data-variant={variant}
          data-webgl="false"
          className={`relative h-[245px] w-full overflow-hidden rounded-2xl ${className}`}
          style={{
            background:
              'radial-gradient(ellipse 65% 45% at 50% 60%, rgba(245, 158, 11, 0.24), transparent 70%), radial-gradient(ellipse 55% 40% at 20% 80%, rgba(16, 185, 129, 0.16), transparent 65%)',
          }}
          aria-hidden="true"
        />
      );
    }
    return (
      <div
        data-testid={testId}
        data-variant={variant}
        data-webgl="false"
        className="pointer-events-none fixed inset-0 z-0"
        style={{
          background:
            'radial-gradient(ellipse 65% 45% at 50% 25%, rgba(245, 158, 11, 0.22), transparent 65%), radial-gradient(ellipse 55% 40% at 20% 75%, rgba(16, 185, 129, 0.16), transparent 65%)',
        }}
        aria-hidden="true"
      />
    );
  }

  if (variant === 'embedded') {
    return (
      <div
        ref={containerRef}
        data-testid={testId}
        data-variant={variant}
        data-webgl="true"
        className={`relative h-[245px] w-full cursor-grab select-none overflow-hidden rounded-2xl active:cursor-grabbing sm:h-[265px] ${className}`}
        title="3D sahneyi döndürmek için sürükleyin"
      />
    );
  }

  return (
    <div
      ref={containerRef}
      data-testid={testId}
      data-variant={variant}
      data-webgl="true"
      className="pointer-events-none fixed inset-0 z-0 overflow-hidden"
      aria-hidden="true"
    />
  );
}
