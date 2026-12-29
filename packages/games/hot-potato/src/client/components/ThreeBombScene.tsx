import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import type { ChaosEventType, GamePhase } from '../../shared/types';

interface ThreeBombSceneProps {
  phase: GamePhase;
  heat: number;
  direction: 1 | -1;
  chaosType: ChaosEventType;
  passCounter: number;
  undoCounter: number;
  explosionCounter: number;
  lobbyShowcase?: boolean;
}

interface BurstParticle {
  mesh: THREE.Mesh;
  vel: THREE.Vector3;
  rotVel: THREE.Vector3;
  life: number;
  maxLife: number;
  kind: 'debris' | 'confetti';
}

interface SteamPuff {
  mesh: THREE.Mesh;
  velY: number;
  driftX: number;
  driftZ: number;
  life: number;
  maxLife: number;
}

interface SweatDrop {
  mesh: THREE.Mesh;
  vel: THREE.Vector3;
  life: number;
  maxLife: number;
}

interface SparkParticle {
  mesh: THREE.Mesh;
  vel: THREE.Vector3;
  life: number;
  maxLife: number;
}

function createPotatoTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;

  const grad = ctx.createLinearGradient(0, 0, 0, 512);
  grad.addColorStop(0, '#c89657');
  grad.addColorStop(0.5, '#b88244');
  grad.addColorStop(1, '#94612f');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 512, 512);

  // Deterministik organik kabuk benekleri ve göz çukurları
  let seed = 4219;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  for (let i = 0; i < 320; i++) {
    const x = rand() * 512;
    const y = rand() * 512;
    const r = 1.5 + rand() * 4.5;
    ctx.fillStyle = rand() > 0.4 ? 'rgba(92, 58, 28, 0.32)' : 'rgba(232, 194, 130, 0.25)';
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  for (let i = 0; i < 24; i++) {
    const x = rand() * 512;
    const y = rand() * 512;
    const rx = 5 + rand() * 9;
    const ry = 3 + rand() * 5;
    ctx.fillStyle = 'rgba(72, 42, 18, 0.4)';
    ctx.beginPath();
    ctx.ellipse(x, y, rx, ry, rand() * Math.PI, 0, Math.PI * 2);
    ctx.fill();
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function createWoodTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#6c4324';
  ctx.fillRect(0, 0, 512, 512);

  for (let y = 0; y < 512; y += 6) {
    const wave = Math.sin(y * 0.09) * 14;
    ctx.fillStyle = y % 12 === 0 ? 'rgba(130, 82, 42, 0.35)' : 'rgba(56, 30, 14, 0.28)';
    ctx.fillRect(0, y, 512, 4 + (Math.abs(wave) % 3));
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function createSweatbandTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 64;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#d92f2f';
  ctx.fillRect(0, 0, 256, 64);
  ctx.fillStyle = '#fff5e4';
  ctx.fillRect(0, 18, 256, 10);
  ctx.fillRect(0, 36, 256, 10);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.RepeatWrapping;
  texture.repeat.set(3, 1);
  return texture;
}

export function ThreeBombScene({
  phase,
  heat,
  direction,
  chaosType,
  passCounter,
  undoCounter,
  explosionCounter,
  lobbyShowcase = false,
}: ThreeBombSceneProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [webglFailed, setWebglFailed] = useState(false);
  const stateRef = useRef({
    phase,
    heat,
    direction,
    chaosType,
    passCounter,
    undoCounter,
    explosionCounter,
    lobbyShowcase,
  });

  useEffect(() => {
    stateRef.current = {
      phase,
      heat,
      direction,
      chaosType,
      passCounter,
      undoCounter,
      explosionCounter,
      lobbyShowcase,
    };
  }, [phase, heat, direction, chaosType, passCounter, undoCounter, explosionCounter, lobbyShowcase]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const scene = new THREE.Scene();

    const width = Math.max(container.clientWidth, 300);
    const height = Math.max(container.clientHeight, 260);
    const camera = new THREE.PerspectiveCamera(42, width / height, 0.1, 100);
    const baseCamPos = new THREE.Vector3(0, 2.3, 6.2);
    const showcaseCamPos = new THREE.Vector3(0, 1.85, 7.1);
    const currentCamPos = (stateRef.current.lobbyShowcase && stateRef.current.phase === 'lobby'
      ? showcaseCamPos
      : baseCamPos
    ).clone();
    const currentLookTarget = new THREE.Vector3(
      0,
      stateRef.current.lobbyShowcase && stateRef.current.phase === 'lobby' ? 0.0 : 0.85,
      0,
    );
    const desiredCamPos = new THREE.Vector3();
    const desiredLookTarget = new THREE.Vector3();
    camera.position.copy(currentCamPos);
    camera.lookAt(currentLookTarget);

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    } catch {
      setWebglFailed(true);
      return;
    }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(width, height);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.appendChild(renderer.domElement);

    // Işıklandırma (Sıcak mutfak + gerilim ışığı)
    const ambient = new THREE.AmbientLight('#ffe8cf', 0.85);
    scene.add(ambient);

    const keyLight = new THREE.DirectionalLight('#fff2dc', 1.6);
    keyLight.position.set(4.5, 8, 5);
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.set(1024, 1024);
    keyLight.shadow.camera.near = 1;
    keyLight.shadow.camera.far = 20;
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight('#ff7b3b', 0.9);
    rimLight.position.set(-5, 3, -4);
    scene.add(rimLight);

    const heatLight = new THREE.PointLight('#ff5a1f', 1.2, 12);
    heatLight.position.set(0, 0.6, 1.8);
    scene.add(heatLight);

    // Kesme tahtası & Ocak halkası
    const woodTex = createWoodTexture();
    const boardGeo = new THREE.CylinderGeometry(2.55, 2.68, 0.28, 48);
    const boardMat = new THREE.MeshStandardMaterial({
      map: woodTex,
      roughness: 0.78,
      metalness: 0.05,
    });
    const board = new THREE.Mesh(boardGeo, boardMat);
    board.position.y = -0.32;
    board.receiveShadow = true;
    scene.add(board);

    const burnerGeo = new THREE.TorusGeometry(1.48, 0.085, 16, 64);
    const burnerMat = new THREE.MeshStandardMaterial({
      color: '#3498db',
      emissive: '#ff5100',
      emissiveIntensity: 0.55,
      roughness: 0.3,
    });
    const burnerRing = new THREE.Mesh(burnerGeo, burnerMat);
    burnerRing.rotation.x = Math.PI / 2;
    burnerRing.position.y = -0.15;
    scene.add(burnerRing);

    // Kaos halkaları
    const chaosHaloGroup = new THREE.Group();
    chaosHaloGroup.position.y = 0.85;
    const reverseRingMat = new THREE.MeshStandardMaterial({
      color: '#c084fc',
      emissive: '#9333ea',
      emissiveIntensity: 1.1,
      transparent: true,
      opacity: 0.9,
    });
    const reverseRing = new THREE.Mesh(new THREE.TorusGeometry(1.88, 0.06, 12, 48), reverseRingMat);
    reverseRing.rotation.x = Math.PI / 2.25;
    reverseRing.visible = false;
    chaosHaloGroup.add(reverseRing);

    const doubleHaloMat = new THREE.MeshStandardMaterial({
      color: '#fde047',
      emissive: '#f59e0b',
      emissiveIntensity: 0.9,
      transparent: true,
      opacity: 0.85,
    });
    const doubleRingA = new THREE.Mesh(new THREE.TorusGeometry(1.75, 0.045, 10, 48), doubleHaloMat);
    doubleRingA.rotation.x = Math.PI / 2;
    const doubleRingB = new THREE.Mesh(new THREE.TorusGeometry(2.05, 0.045, 10, 48), doubleHaloMat);
    doubleRingB.rotation.x = Math.PI / 2;
    doubleRingA.visible = false;
    doubleRingB.visible = false;
    chaosHaloGroup.add(doubleRingA, doubleRingB);

    const flameRingGroup = new THREE.Group();
    const flameMat = new THREE.MeshBasicMaterial({
      color: '#ff6b1a',
      transparent: true,
      opacity: 0.85,
    });
    for (let i = 0; i < 14; i++) {
      const angle = (i / 14) * Math.PI * 2;
      const flame = new THREE.Mesh(new THREE.ConeGeometry(0.14, 0.55, 7), flameMat);
      flame.position.set(Math.cos(angle) * 1.48, -0.78, Math.sin(angle) * 1.48);
      flameRingGroup.add(flame);
    }
    flameRingGroup.visible = false;
    chaosHaloGroup.add(flameRingGroup);
    scene.add(chaosHaloGroup);

    // Ana Patates Karakter Grubu
    const potatoGroup = new THREE.Group();
    potatoGroup.position.y = 1.02;
    scene.add(potatoGroup);

    // Deterministik tümsekli patates gövdesi
    const potatoGeo = new THREE.SphereGeometry(1.02, 36, 28);
    const posAttr = potatoGeo.attributes.position;
    for (let i = 0; i < posAttr.count; i++) {
      let vx = posAttr.getX(i);
      let vy = posAttr.getY(i);
      let vz = posAttr.getZ(i);
      const bump =
        1 +
        Math.sin(vx * 3.1 + vy * 2.2) * 0.08 +
        Math.cos(vy * 3.7 - vz * 2.5) * 0.065 +
        Math.sin(vz * 2.9 + vx * 1.8) * 0.045;
      vx *= 1.12 * bump;
      vy *= 0.96 * bump;
      vz *= 0.98 * bump;
      posAttr.setXYZ(i, vx, vy, vz);
    }
    potatoGeo.computeVertexNormals();

    const potatoTex = createPotatoTexture();
    const potatoMat = new THREE.MeshStandardMaterial({
      map: potatoTex,
      roughness: 0.82,
      metalness: 0.02,
      emissive: new THREE.Color('#ff2a00'),
      emissiveIntensity: 0,
    });
    const potatoBody = new THREE.Mesh(potatoGeo, potatoMat);
    potatoBody.castShadow = true;
    potatoBody.receiveShadow = true;
    potatoGroup.add(potatoBody);

    // Ter Bandı
    const sweatbandTex = createSweatbandTexture();
    const sweatband = new THREE.Mesh(
      new THREE.TorusGeometry(1.03, 0.1, 12, 36),
      new THREE.MeshStandardMaterial({ map: sweatbandTex, roughness: 0.95 }),
    );
    sweatband.rotation.x = Math.PI / 2 - 0.12;
    sweatband.scale.set(1.08, 0.94, 0.95);
    sweatband.position.y = 0.36;
    potatoGroup.add(sweatband);

    // Eriyen Tereyağı Küpü (Tepede)
    const butterMat = new THREE.MeshStandardMaterial({
      color: '#ffe066',
      emissive: '#f59e0b',
      emissiveIntensity: 0.15,
      roughness: 0.35,
    });
    const butter = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.24, 0.42), butterMat);
    butter.position.set(0.05, 1.02, 0.05);
    butter.rotation.set(0.1, 0.45, -0.08);
    butter.castShadow = true;
    potatoGroup.add(butter);

    // Gözler, Göz Bebekleri ve Kaşlar
    const eyeWhiteGeo = new THREE.SphereGeometry(0.24, 18, 16);
    const eyeWhiteMat = new THREE.MeshStandardMaterial({ color: '#fffdf7', roughness: 0.2 });
    const pupilGeo = new THREE.SphereGeometry(0.1, 14, 12);
    const pupilMat = new THREE.MeshStandardMaterial({ color: '#140c0a', roughness: 0.15 });
    const browGeo = new THREE.BoxGeometry(0.36, 0.075, 0.08);
    const browMat = new THREE.MeshStandardMaterial({ color: '#3b2112', roughness: 0.9 });

    const leftEye = new THREE.Mesh(eyeWhiteGeo, eyeWhiteMat);
    leftEye.position.set(-0.34, 0.12, 0.88);
    leftEye.scale.set(1, 1.12, 0.72);
    const leftPupil = new THREE.Mesh(pupilGeo, pupilMat);
    leftPupil.position.set(0, 0, 0.2);
    leftEye.add(leftPupil);

    const rightEye = new THREE.Mesh(eyeWhiteGeo, eyeWhiteMat);
    rightEye.position.set(0.34, 0.12, 0.88);
    rightEye.scale.set(1, 1.12, 0.72);
    const rightPupil = new THREE.Mesh(pupilGeo, pupilMat);
    rightPupil.position.set(0, 0, 0.2);
    rightEye.add(rightPupil);

    const leftBrow = new THREE.Mesh(browGeo, browMat);
    leftBrow.position.set(-0.34, 0.36, 0.92);
    const rightBrow = new THREE.Mesh(browGeo, browMat);
    rightBrow.position.set(0.34, 0.36, 0.92);

    potatoGroup.add(leftEye, rightEye, leftBrow, rightBrow);

    // Çığlık atan ağız
    const mouth = new THREE.Mesh(
      new THREE.SphereGeometry(0.2, 16, 14),
      new THREE.MeshStandardMaterial({ color: '#2b0b08', roughness: 0.7 }),
    );
    mouth.position.set(0, -0.28, 0.93);
    mouth.scale.set(1.25, 0.65, 0.45);
    potatoGroup.add(mouth);

    const tongue = new THREE.Mesh(
      new THREE.SphereGeometry(0.11, 12, 10),
      new THREE.MeshStandardMaterial({ color: '#ef4444', roughness: 0.4 }),
    );
    tongue.position.set(0, -0.08, 0.08);
    tongue.scale.set(1.1, 0.5, 0.8);
    mouth.add(tongue);

    // Dinamit Demeti (Sağ yana bantlı)
    const dynamiteGroup = new THREE.Group();
    dynamiteGroup.position.set(1.06, 0.05, 0.05);
    dynamiteGroup.rotation.z = -0.28;
    const stickMat = new THREE.MeshStandardMaterial({
      color: '#d92626',
      emissive: '#7f1d1d',
      emissiveIntensity: 0.2,
      roughness: 0.45,
    });
    const stickGeo = new THREE.CylinderGeometry(0.12, 0.12, 0.95, 14);
    const stickOffsets = [
      [-0.1, 0, -0.08],
      [0.1, 0, -0.08],
      [0, 0, 0.1],
    ];
    stickOffsets.forEach(([x, y, z]) => {
      const stick = new THREE.Mesh(stickGeo, stickMat);
      stick.position.set(x, y, z);
      stick.castShadow = true;
      dynamiteGroup.add(stick);
    });
    const tapeMat = new THREE.MeshStandardMaterial({ color: '#1b1b1d', roughness: 0.6 });
    const tapeTop = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 0.12, 18), tapeMat);
    tapeTop.position.y = 0.25;
    const tapeBot = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 0.12, 18), tapeMat);
    tapeBot.position.y = -0.25;
    dynamiteGroup.add(tapeTop, tapeBot);

    // Kıvrımlı Fitil
    const fuseCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0.48, 0),
      new THREE.Vector3(0.08, 0.82, -0.05),
      new THREE.Vector3(-0.2, 1.05, 0.12),
      new THREE.Vector3(-0.12, 1.24, 0.25),
    ]);
    const fuse = new THREE.Mesh(
      new THREE.TubeGeometry(fuseCurve, 20, 0.032, 8, false),
      new THREE.MeshStandardMaterial({ color: '#c4a484', roughness: 0.95 }),
    );
    dynamiteGroup.add(fuse);

    const sparkBall = new THREE.Mesh(
      new THREE.SphereGeometry(0.11, 12, 10),
      new THREE.MeshBasicMaterial({ color: '#fff2a6' }),
    );
    sparkBall.position.set(-0.12, 1.24, 0.25);
    dynamiteGroup.add(sparkBall);

    const sparkLight = new THREE.PointLight('#ffbb33', 2.2, 6);
    sparkLight.position.copy(sparkBall.position);
    dynamiteGroup.add(sparkLight);

    potatoGroup.add(dynamiteGroup);

    // Altın Şampiyon Tacı (sadece finished fazında görünür)
    const crownGroup = new THREE.Group();
    const crownMat = new THREE.MeshStandardMaterial({
      color: '#facc15',
      emissive: '#a16207',
      emissiveIntensity: 0.35,
      metalness: 0.78,
      roughness: 0.22,
    });
    const crownBase = new THREE.Mesh(new THREE.CylinderGeometry(0.56, 0.48, 0.26, 20), crownMat);
    crownGroup.add(crownBase);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      const spike = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.34, 8), crownMat);
      spike.position.set(Math.cos(a) * 0.44, 0.28, Math.sin(a) * 0.44);
      crownGroup.add(spike);
    }
    crownGroup.position.set(0, 1.25, 0);
    crownGroup.visible = false;
    potatoGroup.add(crownGroup);

    // Parçacık dizileri
    const burstParticles: BurstParticle[] = [];
    const steamPuffs: SteamPuff[] = [];
    const sweatDrops: SweatDrop[] = [];
    const sparkParticles: SparkParticle[] = [];

    const steamGeo = new THREE.SphereGeometry(0.18, 10, 8);
    const sweatGeo = new THREE.SphereGeometry(0.065, 8, 8);
    const sparkGeo = new THREE.BoxGeometry(0.055, 0.055, 0.055);
    const fryGeo = new THREE.BoxGeometry(0.11, 0.11, 0.56);
    const mashGeo = new THREE.SphereGeometry(0.16, 10, 8);
    const confettiGeo = new THREE.BoxGeometry(0.18, 0.04, 0.12);

    const confettiColors = ['#ff5f6d', '#ffc371', '#22d3ee', '#a855f7', '#4ade80', '#facc15'];

    const triggerExplosionBurst = () => {
      for (let i = 0; i < 95; i++) {
        const isConfetti = i >= 60;
        let mesh: THREE.Mesh;
        if (isConfetti) {
          mesh = new THREE.Mesh(
            confettiGeo,
            new THREE.MeshStandardMaterial({
              color: confettiColors[i % confettiColors.length],
              emissive: confettiColors[i % confettiColors.length],
              emissiveIntensity: 0.25,
            }),
          );
        } else if (i % 3 === 0) {
          mesh = new THREE.Mesh(
            fryGeo,
            new THREE.MeshStandardMaterial({ color: '#eab308', roughness: 0.55 }),
          );
        } else if (i % 3 === 1) {
          mesh = new THREE.Mesh(
            mashGeo,
            new THREE.MeshStandardMaterial({ color: '#fde68a', roughness: 0.85 }),
          );
        } else {
          mesh = new THREE.Mesh(
            mashGeo,
            new THREE.MeshStandardMaterial({
              color: i % 2 === 0 ? '#ff6a00' : '#ff2e2e',
              emissive: '#ff4500',
              emissiveIntensity: 0.8,
            }),
          );
        }
        mesh.position.set(0, 1.0, 0);
        const theta = Math.random() * Math.PI * 2;
        const speed = 2.6 + Math.random() * 5.6;
        const vel = new THREE.Vector3(
          Math.cos(theta) * speed,
          3.4 + Math.random() * 5.5,
          Math.sin(theta) * speed,
        );
        const rotVel = new THREE.Vector3(
          (Math.random() - 0.5) * 14,
          (Math.random() - 0.5) * 14,
          (Math.random() - 0.5) * 14,
        );
        scene.add(mesh);
        burstParticles.push({
          mesh,
          vel,
          rotVel,
          life: 0,
          maxLife: 1.6 + Math.random() * 1.3,
          kind: isConfetti ? 'confetti' : 'debris',
        });
      }
    };

    const spawnVictoryConfetti = () => {
      const color = confettiColors[Math.floor(Math.random() * confettiColors.length)];
      const mesh = new THREE.Mesh(
        confettiGeo,
        new THREE.MeshStandardMaterial({ color, roughness: 0.4 }),
      );
      mesh.position.set((Math.random() - 0.5) * 6, 4.8, (Math.random() - 0.5) * 2.5);
      scene.add(mesh);
      burstParticles.push({
        mesh,
        vel: new THREE.Vector3((Math.random() - 0.5) * 1.2, -1.6 - Math.random() * 1.2, (Math.random() - 0.5) * 0.8),
        rotVel: new THREE.Vector3(Math.random() * 6, Math.random() * 6, Math.random() * 6),
        life: 0,
        maxLife: 3.4,
        kind: 'confetti',
      });
    };

    // Takip değişkenleri
    let lastPassCounter = stateRef.current.passCounter;
    let lastUndoCounter = stateRef.current.undoCounter;
    let lastExplosionCounter = stateRef.current.explosionCounter;
    let flipVel = 0;
    let flipAngle = 0;
    let bounceTimer = 0;
    let shakeTimer = 0;
    let clockTime = 0;
    let steamAccum = 0;
    let sweatAccum = 0;
    let sparkAccum = 0;
    let victoryAccum = 0;
    let lastFrameTime = performance.now();
    let rafId = 0;

    const resizeObserver = new ResizeObserver(() => {
      const w = Math.max(container.clientWidth, 100);
      const h = Math.max(container.clientHeight, 100);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    });
    resizeObserver.observe(container);

    const hotColor = new THREE.Color('#ff2200');
    const charredColor = new THREE.Color('#2c1c16');
    const normalTint = new THREE.Color('#ffffff');

    const animate = (now: number) => {
      rafId = requestAnimationFrame(animate);
      const dt = Math.min(0.05, Math.max(0.001, (now - lastFrameTime) / 1000));
      lastFrameTime = now;
      clockTime += dt;

      const s = stateRef.current;
      const heat = s.phase === 'playing' ? s.heat : s.phase === 'exploded' ? 1 : 0;

      // Olay tetiklemeleri
      if (s.passCounter !== lastPassCounter) {
        lastPassCounter = s.passCounter;
        flipVel = 15 * s.direction;
        bounceTimer = 0.42;
      }
      if (s.undoCounter !== lastUndoCounter) {
        lastUndoCounter = s.undoCounter;
        flipVel = -14 * s.direction;
        bounceTimer = 0.35;
        shakeTimer = Math.max(shakeTimer, 0.25);
      }
      if (s.explosionCounter !== lastExplosionCounter) {
        lastExplosionCounter = s.explosionCounter;
        shakeTimer = 1.05;
        triggerExplosionBurst();
      }

      // Fitil & Dinamit görünürlüğü
      dynamiteGroup.visible = s.phase !== 'exploded' && s.phase !== 'finished';
      crownGroup.visible = s.phase === 'finished';

      // Kaos halkaları
      reverseRing.visible = s.phase === 'playing' && s.chaosType === 'reverse';
      doubleRingA.visible = s.phase === 'playing' && s.chaosType === 'double_answer';
      doubleRingB.visible = s.phase === 'playing' && s.chaosType === 'double_answer';
      flameRingGroup.visible =
        s.phase === 'playing' && (s.chaosType === 'turbo_cook' || heat > 0.72);

      if (reverseRing.visible) {
        reverseRing.rotation.z += dt * 4.5 * s.direction;
      }
      if (doubleRingA.visible) {
        doubleRingA.rotation.z += dt * 2.2;
        doubleRingB.rotation.z -= dt * 2.6;
        const p = 1 + Math.sin(clockTime * 7) * 0.08;
        doubleRingA.scale.set(p, p, p);
        doubleRingB.scale.set(1 / p, 1 / p, 1 / p);
      }
      if (flameRingGroup.visible) {
        const boost = s.chaosType === 'turbo_cook' ? 1.45 : 0.7 + heat * 0.65;
        flameRingGroup.rotation.y += dt * (s.chaosType === 'turbo_cook' ? 4.0 : 1.9);
        flameRingGroup.children.forEach((child, i) => {
          child.scale.set(
            1,
            boost * (0.75 + Math.sin(clockTime * 15 + i) * 0.35),
            1,
          );
        });
      }

      // Patates animasyonları
      if (s.phase === 'lobby') {
        potatoMat.color.copy(normalTint);
        potatoMat.emissiveIntensity = 0.03;
        potatoGroup.position.set(0, 1.02 + Math.abs(Math.sin(clockTime * 2.6)) * 0.22, 0);
        potatoGroup.rotation.set(0, Math.sin(clockTime * 0.8) * 0.28, Math.sin(clockTime * 2.1) * 0.07);
        potatoGroup.scale.set(1, 1 + Math.sin(clockTime * 5.2) * 0.04, 1);
        mouth.scale.set(1.1, 0.38, 0.42);
        leftBrow.rotation.z = 0.08;
        rightBrow.rotation.z = -0.08;
        const blink = Math.sin(clockTime * 0.9) > 0.96 ? 0.12 : 1.12;
        leftEye.scale.y = blink;
        rightEye.scale.y = blink;
        leftPupil.position.set(0, 0, 0.2);
        rightPupil.position.set(0, 0, 0.2);
      } else if (s.phase === 'playing') {
        const pulseSpeed = 3.2 + heat * 14;
        const pulse = Math.sin(clockTime * pulseSpeed);
        const swell = 1 + heat * 0.28;
        const shakeAmt = heat * heat * 0.16;

        potatoMat.color.copy(normalTint).lerp(new THREE.Color('#ff8e66'), heat * 0.55);
        potatoMat.emissive.copy(hotColor);
        potatoMat.emissiveIntensity = 0.08 + heat * 0.72 + Math.max(0, pulse) * heat * 0.28;

        // Pass/Undo takla decay
        flipAngle += flipVel * dt;
        flipVel *= Math.pow(0.08, dt);
        if (Math.abs(flipVel) < 0.05) flipAngle *= Math.pow(0.01, dt);
        bounceTimer = Math.max(0, bounceTimer - dt);
        const hop = bounceTimer > 0 ? Math.sin((bounceTimer / 0.42) * Math.PI) * 0.55 : 0;

        potatoGroup.position.set(
          (Math.random() - 0.5) * shakeAmt,
          1.02 + Math.abs(pulse) * (0.05 + heat * 0.18) + hop,
          (Math.random() - 0.5) * shakeAmt,
        );
        potatoGroup.rotation.set(
          (Math.random() - 0.5) * shakeAmt * 0.9,
          flipAngle + Math.sin(clockTime * 2.2) * 0.22 * s.direction,
          Math.sin(clockTime * (6 + heat * 14)) * (0.04 + heat * 0.18),
        );
        potatoGroup.scale.set(
          swell + pulse * 0.06 * (0.4 + heat),
          swell - pulse * 0.06 * (0.4 + heat),
          swell + pulse * 0.04,
        );

        // Göz bebekleri panikle titrer, kaşlar çatılır, ağız açılır
        leftEye.scale.y = 1.12 + heat * 0.35;
        rightEye.scale.y = 1.12 + heat * 0.35;
        const panicX = Math.sin(clockTime * (9 + heat * 12)) * 0.055 * (0.4 + heat);
        const panicY = Math.cos(clockTime * (7 + heat * 14)) * 0.045 * (0.4 + heat);
        leftPupil.position.set(panicX, panicY, 0.2);
        rightPupil.position.set(-panicX, panicY, 0.2);
        leftBrow.rotation.z = -0.15 - heat * 0.5;
        rightBrow.rotation.z = 0.15 + heat * 0.5;
        mouth.scale.set(1.15 + heat * 0.4, 0.48 + heat * 0.85, 0.48);

        // Tereyağı hafifçe eriyip kayar
        butter.scale.set(1 + heat * 0.28, Math.max(0.32, 1 - heat * 0.6), 1 + heat * 0.22);
        butter.position.y = 1.02 - heat * 0.1;
      } else if (s.phase === 'exploded') {
        potatoMat.color.copy(charredColor);
        potatoMat.emissiveIntensity = 0.05;
        potatoGroup.position.set(0, 0.72, 0);
        potatoGroup.rotation.set(-0.18, Math.sin(clockTime * 1.4) * 0.15, 0.22);
        potatoGroup.scale.set(1.22, 0.68, 1.15);
        leftEye.scale.y = 0.22;
        rightEye.scale.y = 0.22;
        leftBrow.rotation.z = 0.4;
        rightBrow.rotation.z = -0.4;
        mouth.scale.set(1.6, 0.25, 0.4);
      } else {
        // finished — taçlı şampiyon patates
        potatoMat.color.copy(normalTint);
        potatoMat.emissiveIntensity = 0.08;
        potatoGroup.position.set(0, 1.02 + Math.abs(Math.sin(clockTime * 4.2)) * 0.48, 0);
        potatoGroup.rotation.set(0, clockTime * 1.2, Math.sin(clockTime * 4.2) * 0.12);
        potatoGroup.scale.set(1.06, 1.06, 1.06);
        butter.scale.set(1, 1, 1);
        butter.position.y = 1.02;
        leftEye.scale.y = 1.15;
        rightEye.scale.y = 1.15;
        leftBrow.rotation.z = 0.18;
        rightBrow.rotation.z = -0.18;
        mouth.scale.set(1.3, 0.55, 0.45);
        victoryAccum += dt;
        if (victoryAccum > 0.09) {
          victoryAccum = 0;
          spawnVictoryConfetti();
        }
      }

      // Ocak halkası ve gerilim ışığı
      const burnerGlow = 0.45 + heat * 2.2;
      burnerMat.color.set(s.chaosType === 'turbo_cook' ? '#38bdf8' : heat > 0.55 ? '#ff3b1f' : '#ff7b29');
      burnerMat.emissive.set(s.chaosType === 'turbo_cook' ? '#0ea5e9' : '#ff3d00');
      burnerMat.emissiveIntensity = burnerGlow;
      heatLight.intensity = 1.0 + heat * 3.8 + (s.phase === 'exploded' ? 2.5 * shakeTimer : 0);

      // Fitil kıvılcımı
      const sparkPulse = 0.75 + Math.sin(clockTime * 34) * 0.35 + heat * 0.6;
      sparkBall.scale.setScalar(sparkPulse);
      sparkLight.intensity = dynamiteGroup.visible ? 1.5 + heat * 3.5 + Math.random() * 1.2 : 0;

      if (dynamiteGroup.visible) {
        sparkAccum += dt;
        if (sparkAccum > 0.055 - heat * 0.03) {
          sparkAccum = 0;
          const m = new THREE.Mesh(
            sparkGeo,
            new THREE.MeshBasicMaterial({ color: Math.random() > 0.4 ? '#fde047' : '#ff5a1f' }),
          );
          sparkBall.getWorldPosition(m.position);
          scene.add(m);
          sparkParticles.push({
            mesh: m,
            vel: new THREE.Vector3(
              (Math.random() - 0.5) * 2.6,
              1.6 + Math.random() * 2.2,
              (Math.random() - 0.5) * 2.6,
            ),
            life: 0,
            maxLife: 0.38,
          });
        }
      }

      // Buhar bulutları
      if (s.phase === 'playing' || s.phase === 'exploded') {
        steamAccum += dt;
        const steamInterval = s.phase === 'exploded' ? 0.08 : 0.28 - heat * 0.2;
        if (steamAccum > Math.max(0.06, steamInterval)) {
          steamAccum = 0;
          const puffMat = new THREE.MeshBasicMaterial({
            color: s.phase === 'exploded' ? '#57534e' : '#f5f5f4',
            transparent: true,
            opacity: s.phase === 'exploded' ? 0.55 : 0.28 + heat * 0.25,
          });
          const puff = new THREE.Mesh(steamGeo, puffMat);
          puff.position.set((Math.random() - 0.5) * 1.1, 1.55, (Math.random() - 0.5) * 0.6);
          puff.scale.setScalar(0.55 + Math.random() * 0.5);
          scene.add(puff);
          steamPuffs.push({
            mesh: puff,
            velY: 1.2 + Math.random() * 0.9,
            driftX: (Math.random() - 0.5) * 0.5,
            driftZ: (Math.random() - 0.5) * 0.3,
            life: 0,
            maxLife: 1.1 + Math.random() * 0.5,
          });
        }
      }

      // Ter damlaları (s.phase === 'playing' && heat > 0.32)
      if (s.phase === 'playing' && heat > 0.32) {
        sweatAccum += dt;
        if (sweatAccum > 0.36 - heat * 0.22) {
          sweatAccum = 0;
          const drop = new THREE.Mesh(
            sweatGeo,
            new THREE.MeshBasicMaterial({ color: '#38bdf8' }),
          );
          const side = Math.random() > 0.5 ? 1 : -1;
          drop.position.set(side * 0.72, 1.48, 0.55);
          scene.add(drop);
          sweatDrops.push({
            mesh: drop,
            vel: new THREE.Vector3(side * (1.1 + Math.random() * 1.2), 1.4 + Math.random(), 0.4),
            life: 0,
            maxLife: 0.75,
          });
        }
      }

      // Parçacık güncelleme
      for (let i = burstParticles.length - 1; i >= 0; i--) {
        const p = burstParticles[i];
        p.life += dt;
        if (p.life >= p.maxLife) {
          scene.remove(p.mesh);
          (p.mesh.material as THREE.Material).dispose();
          burstParticles.splice(i, 1);
          continue;
        }
        p.vel.y -= (p.kind === 'confetti' ? 2.4 : 9.2) * dt;
        p.mesh.position.addScaledVector(p.vel, dt);
        p.mesh.rotation.x += p.rotVel.x * dt;
        p.mesh.rotation.y += p.rotVel.y * dt;
        p.mesh.rotation.z += p.rotVel.z * dt;
        if (p.mesh.position.y < -0.25 && p.kind === 'debris') {
          p.mesh.position.y = -0.25;
          p.vel.y = Math.abs(p.vel.y) * 0.38;
          p.vel.x *= 0.75;
          p.vel.z *= 0.75;
        }
      }

      for (let i = steamPuffs.length - 1; i >= 0; i--) {
        const sf = steamPuffs[i];
        sf.life += dt;
        if (sf.life >= sf.maxLife) {
          scene.remove(sf.mesh);
          (sf.mesh.material as THREE.Material).dispose();
          steamPuffs.splice(i, 1);
          continue;
        }
        const t = sf.life / sf.maxLife;
        sf.mesh.position.y += sf.velY * dt;
        sf.mesh.position.x += sf.driftX * dt;
        sf.mesh.position.z += sf.driftZ * dt;
        sf.mesh.scale.setScalar(0.6 + t * 1.6);
        (sf.mesh.material as THREE.MeshBasicMaterial).opacity = (1 - t) * 0.45;
      }

      for (let i = sweatDrops.length - 1; i >= 0; i--) {
        const d = sweatDrops[i];
        d.life += dt;
        if (d.life >= d.maxLife) {
          scene.remove(d.mesh);
          (d.mesh.material as THREE.Material).dispose();
          sweatDrops.splice(i, 1);
          continue;
        }
        d.vel.y -= 8.0 * dt;
        d.mesh.position.addScaledVector(d.vel, dt);
      }

      for (let i = sparkParticles.length - 1; i >= 0; i--) {
        const sp = sparkParticles[i];
        sp.life += dt;
        if (sp.life >= sp.maxLife) {
          scene.remove(sp.mesh);
          (sp.mesh.material as THREE.Material).dispose();
          sparkParticles.splice(i, 1);
          continue;
        }
        sp.vel.y -= 7.5 * dt;
        sp.mesh.position.addScaledVector(sp.vel, dt);
        sp.mesh.scale.setScalar(1 - sp.life / sp.maxLife);
      }

      // Kamera sarsıntısı ve lobby showcase çerçevelemesi
      shakeTimer = Math.max(0, shakeTimer - dt);
      const camShake = shakeTimer > 0 ? shakeTimer * 0.38 : 0;
      const useShowcaseCam = Boolean(s.lobbyShowcase && s.phase === 'lobby');
      desiredCamPos.copy(useShowcaseCam ? showcaseCamPos : baseCamPos);
      desiredLookTarget.set(0, useShowcaseCam ? 0.0 : 0.85, 0);
      const lerpAlpha = 1 - Math.exp(-dt * 4.5);
      currentCamPos.lerp(desiredCamPos, lerpAlpha);
      currentLookTarget.lerp(desiredLookTarget, lerpAlpha);
      camera.position.set(
        currentCamPos.x + (Math.random() - 0.5) * camShake,
        currentCamPos.y + (Math.random() - 0.5) * camShake,
        currentCamPos.z + (Math.random() - 0.5) * camShake * 0.5,
      );
      camera.lookAt(currentLookTarget);

      renderer.render(scene, camera);
    };

    rafId = requestAnimationFrame(animate);

    return () => {
      cancelAnimationFrame(rafId);
      resizeObserver.disconnect();
      potatoTex.dispose();
      woodTex.dispose();
      sweatbandTex.dispose();
      scene.traverse((obj) => {
        if (obj instanceof THREE.Mesh || obj instanceof THREE.Points || obj instanceof THREE.Line) {
          obj.geometry?.dispose();
          if (Array.isArray(obj.material)) obj.material.forEach((m) => m.dispose());
          else obj.material?.dispose();
        }
      });
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, []);

  if (webglFailed) {
    return (
      <div
        className="three-scene-container"
        aria-label="3D Sıcak Patates Sahnesi"
        style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', flexDirection: 'column', gap: 12 }}
      >
        <div style={{ fontSize: 96, filter: 'drop-shadow(0 12px 24px rgba(0,0,0,0.5))' }}>🥔💣</div>
        <div style={{ fontWeight: 800, color: '#fed7aa', fontSize: 18 }}>
          {phase === 'exploded' ? 'BUM!' : `Isı: %${Math.round(heat * 100)}`}
        </div>
      </div>
    );
  }

  return <div ref={containerRef} className="three-scene-container" aria-label="3D Sıcak Patates Sahnesi" />;
}
