import * as THREE from 'three';
import { getDecadeColor } from '../../shared/constants.js';

function createSoftDiscTexture(stops) {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const grad = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  for (const [offset, color] of stops) {
    grad.addColorStop(offset, color);
  }
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createBallTexture(num, accentHex) {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');

  // Rich glossy base coat
  ctx.fillStyle = accentHex;
  ctx.fillRect(0, 0, size, size);

  // Subtle decorative equatorial gold bands
  ctx.fillStyle = 'rgba(255, 224, 140, 0.35)';
  ctx.fillRect(0, size * 0.22, size, 12);
  ctx.fillRect(0, size * 0.78 - 12, size, 12);

  // Draw two white number medallions opposite each other so rotation always reads cleanly
  const centers = [size * 0.25, size * 0.75];
  for (const cx of centers) {
    const cy = size * 0.5;
    ctx.beginPath();
    ctx.arc(cx, cy, 108, 0, Math.PI * 2);
    ctx.fillStyle = '#fff9ec';
    ctx.fill();
    ctx.lineWidth = 9;
    ctx.strokeStyle = '#f2c36b';
    ctx.stroke();

    ctx.fillStyle = '#1b0d07';
    ctx.font = '900 124px "Outfit", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(num), cx, cy + 5);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function createSnowballTexture() {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#edf6ff';
  ctx.fillRect(0, 0, size, size);
  for (let i = 0; i < 420; i++) {
    const x = Math.random() * size;
    const y = Math.random() * size;
    const r = 4 + Math.random() * 16;
    ctx.fillStyle = i % 3 === 0 ? 'rgba(255,255,255,0.85)' : i % 3 === 1 ? 'rgba(186,230,253,0.45)' : 'rgba(224,242,254,0.6)';
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createSmallBallMaterial(num) {
  const color = getDecadeColor(num);
  return new THREE.MeshStandardMaterial({
    color: new THREE.Color(color),
    roughness: 0.22,
    metalness: 0.32,
    emissive: new THREE.Color(color),
    emissiveIntensity: 0.16,
  });
}

export class TombalaScene {
  constructor(canvas) {
    this.canvas = canvas;
    this.width = canvas.parentElement?.clientWidth || window.innerWidth;
    this.height = canvas.parentElement?.clientHeight || window.innerHeight;
    this.disposed = false;
    this.rafId = null;
    this.clock = new THREE.Clock();

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(42, this.width / Math.max(1, this.height), 0.1, 100);
    this.camera.position.set(0, 0, 14);

    this.renderer = new THREE.WebGLRenderer({
      canvas,
      alpha: true,
      antialias: true,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(this.width, this.height, false);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.15;

    this.sphereAnchor = { visible: false, x: 0, y: 0, size: 120 };
    this.spinBoost = 0;

    this.heroBall = null;
    this.heroAnim = null;
    this.fireworks = [];
    this.shockwaves = [];
    this.projectiles = [];
    this.risingParticles = [];
    this.shake = 0;
    this.confetti = null;
    this.snow = null;
    this.snowData = null;
    this.bokeh = null;
    this.fairyLights = [];
    this.starDust = null;
    this.celebrationTimer = 0;
    this.celebrationContinuous = false;
    this.nextAutoRocket = 0;

    this.textures = {
      snow: createSoftDiscTexture([
        [0, 'rgba(255,255,255,0.95)'],
        [0.45, 'rgba(235,244,255,0.5)'],
        [1, 'rgba(255,255,255,0)'],
      ]),
      spark: createSoftDiscTexture([
        [0, 'rgba(255,255,240,1)'],
        [0.3, 'rgba(255,215,120,0.85)'],
        [1, 'rgba(255,140,40,0)'],
      ]),
      bokeh: createSoftDiscTexture([
        [0, 'rgba(255,236,180,0.65)'],
        [0.5, 'rgba(255,190,90,0.18)'],
        [1, 'rgba(255,150,50,0)'],
      ]),
      snowball: createSnowballTexture(),
    };

    this._initLights();
    this._initTombalaSphere();
    this._initConfetti();

    this.lastTime = performance.now();
    this._handleResize = () => this.resize();
    window.addEventListener('resize', this._handleResize);
    this._animate();
  }

  _initLights() {
    const ambient = new THREE.AmbientLight(0xfff1d6, 0.72);
    this.scene.add(ambient);

    const key = new THREE.DirectionalLight(0xffdf9e, 2.2);
    key.position.set(6, 9, 12);
    this.scene.add(key);

    const rubyRim = new THREE.PointLight(0xff3b5c, 28, 30, 1.5);
    rubyRim.position.set(-9, 3, 6);
    this.scene.add(rubyRim);

    const pineRim = new THREE.PointLight(0x22c55e, 22, 28, 1.5);
    pineRim.position.set(9, -4, 6);
    this.scene.add(pineRim);

    this.rubyRim = rubyRim;
    this.pineRim = pineRim;
    this.tensionActive = false;
  }

  setTensionMode(active) {
    this.tensionActive = Boolean(active);
    if (!this.tensionActive && this.rubyRim && this.pineRim) {
      this.rubyRim.intensity = 28;
      this.pineRim.intensity = 22;
    }
  }

  _initSnow() {
    const count = 420;
    const positions = new Float32Array(count * 3);
    const speeds = new Float32Array(count);
    const phases = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      positions[i * 3] = (Math.random() - 0.5) * 28;
      positions[i * 3 + 1] = (Math.random() - 0.5) * 18;
      positions[i * 3 + 2] = -6 + Math.random() * 10;
      speeds[i] = 0.4 + Math.random() * 0.9;
      phases[i] = Math.random() * Math.PI * 2;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const mat = new THREE.PointsMaterial({
      map: this.textures.snow,
      color: 0xf8fbff,
      size: 0.16,
      transparent: true,
      opacity: 0.48,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.snow = new THREE.Points(geo, mat);
    this.snowData = { count, speeds, phases };
    this.scene.add(this.snow);
  }

  _initBokeh() {
    const count = 30;
    const positions = new Float32Array(count * 3);
    const colors = new Float32Array(count * 3);
    const palette = [
      new THREE.Color('#ffd373'),
      new THREE.Color('#ff4d6d'),
      new THREE.Color('#2ecc71'),
      new THREE.Color('#ffe8b6'),
    ];
    for (let i = 0; i < count; i++) {
      positions[i * 3] = (Math.random() - 0.5) * 24;
      positions[i * 3 + 1] = 1.5 + Math.random() * 6.5;
      positions[i * 3 + 2] = -8 + Math.random() * 3;
      const c = palette[i % palette.length];
      colors[i * 3] = c.r;
      colors[i * 3 + 1] = c.g;
      colors[i * 3 + 2] = c.b;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    const mat = new THREE.PointsMaterial({
      map: this.textures.bokeh,
      size: 1.55,
      vertexColors: true,
      transparent: true,
      opacity: 0.25,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.bokeh = new THREE.Points(geo, mat);
    this.scene.add(this.bokeh);
  }

  _initFairyLights() {
    const count = 24;
    const palette = [0xffe08a, 0xff5a7a, 0x34d399, 0xfbbf24];
    for (let i = 0; i < count; i++) {
      const t = i / (count - 1);
      const x = (t - 0.5) * 24;
      const arch = Math.sin(t * Math.PI) * 0.65;
      const y = 5.45 - arch;
      const z = -5.0;
      const mat = new THREE.SpriteMaterial({
        map: this.textures.spark,
        color: palette[i % palette.length],
        transparent: true,
        opacity: 0.72,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const sprite = new THREE.Sprite(mat);
      sprite.position.set(x, y, z);
      const baseScale = 0.62 + (i % 2) * 0.14;
      sprite.scale.setScalar(baseScale);
      this.scene.add(sprite);
      this.fairyLights.push({ sprite, baseScale, phase: i * 0.55 + Math.random() * 0.6 });
    }
  }

  _initStarDust() {
    const count = 70;
    const positions = new Float32Array(count * 3);
    const speeds = new Float32Array(count);
    const phases = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      positions[i * 3] = (Math.random() - 0.5) * 26;
      positions[i * 3 + 1] = (Math.random() - 0.5) * 16;
      positions[i * 3 + 2] = -4 + Math.random() * 7;
      speeds[i] = 0.25 + Math.random() * 0.48;
      phases[i] = Math.random() * Math.PI * 2;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const mat = new THREE.PointsMaterial({
      map: this.textures.spark,
      color: 0xffe49e,
      size: 0.2,
      transparent: true,
      opacity: 0.36,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const points = new THREE.Points(geo, mat);
    this.starDust = { points, count, speeds, phases };
    this.scene.add(points);
  }

  _disposeHeroBall() {
    if (!this.heroBall) return;
    this.scene.remove(this.heroBall);
    this.heroBall.traverse((obj) => {
      if (obj.geometry) obj.geometry.dispose();
      if (obj.material) {
        if (obj.material.map) obj.material.map.dispose();
        obj.material.dispose();
      }
    });
    this.heroBall = null;
    this.heroAnim = null;
  }

  _spawnShockwaveRing(x, y, z, hexColor = '#ffe59e', maxScale = 4.2, duration = 0.72) {
    const geo = new THREE.RingGeometry(0.42, 0.56, 48);
    const mat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(hexColor),
      transparent: true,
      opacity: 0.85,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(x, y, z);
    mesh.scale.setScalar(0.35);
    this.scene.add(mesh);
    this.shockwaves.push({ mesh, age: 0, maxAge: duration, maxScale });
  }

  _initTombalaSphere() {
    this.sphereGroup = new THREE.Group();
    this.sphereGroup.visible = false;

    const glassGeo = new THREE.SphereGeometry(1.0, 36, 36);
    const glassMat = new THREE.MeshPhysicalMaterial({
      color: new THREE.Color('#fff5e4'),
      transparent: true,
      opacity: 0.22,
      roughness: 0.08,
      metalness: 0.05,
      clearcoat: 1.0,
      clearcoatRoughness: 0.05,
      depthWrite: false,
    });
    this.glassShell = new THREE.Mesh(glassGeo, glassMat);
    this.sphereGroup.add(this.glassShell);

    const goldMat = new THREE.MeshStandardMaterial({
      color: 0xf6cf74,
      metalness: 0.9,
      roughness: 0.22,
      emissive: 0x7c500c,
      emissiveIntensity: 0.48,
    });

    const ring1 = new THREE.Mesh(new THREE.TorusGeometry(1.02, 0.04, 12, 64), goldMat);
    const ring2 = new THREE.Mesh(new THREE.TorusGeometry(1.02, 0.032, 12, 64), goldMat);
    ring2.rotation.y = Math.PI / 2;
    const ring3 = new THREE.Mesh(new THREE.TorusGeometry(1.02, 0.028, 12, 64), goldMat);
    ring3.rotation.y = Math.PI / 4;
    ring3.rotation.x = Math.PI / 6;
    const equator = new THREE.Mesh(new THREE.TorusGeometry(1.03, 0.032, 12, 64), goldMat);
    equator.rotation.x = Math.PI / 2;
    this.cage = new THREE.Group();
    this.cage.add(ring1, ring2, ring3, equator);
    this.sphereGroup.add(this.cage);

    const baseRing = new THREE.Mesh(new THREE.TorusGeometry(0.72, 0.06, 14, 48), goldMat);
    baseRing.rotation.x = Math.PI / 2;
    baseRing.position.y = -1.03;
    this.sphereGroup.add(baseRing);

    // 28 tumbling numbered spheres inside the glass cage
    this.innerBalls = [];
    const miniGeo = new THREE.SphereGeometry(0.165, 16, 16);
    for (let i = 0; i < 28; i++) {
      const mat = createSmallBallMaterial((i * 3 + 1) % 90 + 1);
      const mesh = new THREE.Mesh(miniGeo, mat);
      const r = Math.random() * 0.65;
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.acos(2 * Math.random() - 1);
      mesh.position.set(
        r * Math.sin(phi) * Math.cos(theta),
        r * Math.sin(phi) * Math.sin(theta),
        r * Math.cos(phi)
      );
      const vel = new THREE.Vector3(
        (Math.random() - 0.5) * 2.2,
        (Math.random() - 0.5) * 2.2,
        (Math.random() - 0.5) * 2.2
      );
      this.sphereGroup.add(mesh);
      this.innerBalls.push({ mesh, vel });
    }

    this.scene.add(this.sphereGroup);
  }

  _initConfetti() {
    const count = 360;
    const geo = new THREE.PlaneGeometry(0.18, 0.09);
    const mat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.32,
      metalness: 0.76,
      side: THREE.DoubleSide,
      emissive: 0x221104,
      emissiveIntensity: 0.22,
    });
    const mesh = new THREE.InstancedMesh(geo, mat, count);
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.visible = false;

    const palette = [
      new THREE.Color('#ffd36a'),
      new THREE.Color('#f59e0b'),
      new THREE.Color('#ef4444'),
      new THREE.Color('#10b981'),
      new THREE.Color('#fff5e0'),
      new THREE.Color('#f472b6'),
      new THREE.Color('#38bdf8'),
      new THREE.Color('#c084fc'),
    ];
    for (let i = 0; i < count; i++) {
      mesh.setColorAt(i, palette[i % palette.length]);
    }
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;

    this.confetti = {
      mesh,
      count,
      activeCount: 0,
      dummy: new THREE.Object3D(),
      items: Array.from({ length: count }, () => ({
        pos: new THREE.Vector3(),
        vel: new THREE.Vector3(),
        rot: new THREE.Euler(),
        rotVel: new THREE.Vector3(),
        life: 0,
        maxLife: 1,
      })),
    };
    this.scene.add(mesh);
  }

  setSphereAnchor(rect) {
    if (!rect || rect.width < 10 || rect.height < 10) {
      this.sphereAnchor.visible = false;
      this.sphereGroup.visible = false;
      return;
    }
    this.sphereAnchor = {
      visible: true,
      x: rect.left + rect.width / 2,
      y: rect.top + rect.height / 2,
      size: Math.min(rect.width, rect.height),
    };
    this._syncSphereTransform();
  }

  _screenToWorld(px, py, z = 0) {
    const ndcX = (px / Math.max(1, this.width)) * 2 - 1;
    const ndcY = -(py / Math.max(1, this.height)) * 2 + 1;
    const vec = new THREE.Vector3(ndcX, ndcY, 0.5).unproject(this.camera);
    const dir = vec.sub(this.camera.position).normalize();
    const dist = (z - this.camera.position.z) / dir.z;
    return this.camera.position.clone().add(dir.multiplyScalar(dist));
  }

  _worldHeightAtZ(z = 0) {
    const dist = this.camera.position.z - z;
    return 2 * Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2)) * dist;
  }

  _syncSphereTransform() {
    if (!this.sphereAnchor.visible) {
      this.sphereGroup.visible = false;
      return;
    }
    const worldPos = this._screenToWorld(this.sphereAnchor.x, this.sphereAnchor.y, 0);
    const worldH = this._worldHeightAtZ(0);
    const targetWorldDiameter = (this.sphereAnchor.size / Math.max(1, this.height)) * worldH * 0.95;
    const scale = Math.max(0.35, targetWorldDiameter / 2.1);
    this.sphereGroup.position.copy(worldPos);
    this.sphereGroup.scale.setScalar(scale);
    this.sphereGroup.visible = true;
  }

  triggerBallDraw(num) {
    this.spinBoost = 1.0;
    this._disposeHeroBall();

    const accent = getDecadeColor(num);
    const tex = createBallTexture(num, accent);
    const geo = new THREE.SphereGeometry(0.95, 42, 42);
    const mat = new THREE.MeshPhysicalMaterial({
      map: tex,
      roughness: 0.14,
      metalness: 0.18,
      clearcoat: 1.0,
      clearcoatRoughness: 0.06,
      emissive: new THREE.Color(accent),
      emissiveIntensity: 0.14,
    });

    const ball = new THREE.Mesh(geo, mat);

    // Gleaming 3D orbit halo ring around the revealed ball
    const haloGeo = new THREE.TorusGeometry(1.18, 0.04, 12, 64);
    const haloMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(accent).lerp(new THREE.Color('#ffe59e'), 0.55),
      transparent: true,
      opacity: 0.78,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const halo = new THREE.Mesh(haloGeo, haloMat);
    halo.rotation.x = Math.PI * 0.36;
    ball.add(halo);

    const startPos = this.sphereGroup.visible
      ? this.sphereGroup.position.clone()
      : new THREE.Vector3(0, 3.2, 0);
    ball.position.copy(startPos);
    ball.scale.setScalar(0.28);
    this.scene.add(ball);

    this.heroBall = ball;
    this.heroAnim = {
      t: 0,
      duration: 2.45,
      peaked: false,
      trailTimer: 0,
      accent,
      halo,
      startPos,
      midPos: new THREE.Vector3(0, 0.3, 5.8),
      endPos: new THREE.Vector3(startPos.x + 1.6, startPos.y, 1.5),
    };

    // Quick golden sparkle burst on launch
    this._spawnFireworkAt(startPos.x, startPos.y, 2.0, '#ffd978', 42, 2.4);
  }

  triggerCellMatchBeams(rects = [], accentHex = '#ffd36a') {
    if (!Array.isArray(rects) || rects.length === 0) return;
    const start = new THREE.Vector3(0, 0.25, 4.5);
    const limited = rects.slice(0, 8);
    for (const r of limited) {
      if (!r || r.width < 2 || r.height < 2) continue;
      const target = this._screenToWorld(r.left + r.width / 2, r.top + r.height / 2, 2.4);
      const geo = new THREE.SphereGeometry(0.11, 10, 10);
      const mat = new THREE.MeshBasicMaterial({
        color: new THREE.Color('#fff4b8'),
        transparent: true,
        opacity: 0.95,
        blending: THREE.AdditiveBlending,
      });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.copy(start);
      this.scene.add(mesh);
      this.projectiles.push({
        kind: 'matchSpark',
        mesh,
        start: start.clone(),
        end: target,
        t: 0,
        duration: 0.38,
        trailTimer: 0,
        accentHex,
      });
    }
  }

  _spawnFireworkAt(x, y, z, hexColor, count = 72, power = 4.6) {
    const positions = new Float32Array(count * 3);
    const velocities = [];
    const baseColor = new THREE.Color(hexColor);
    const colors = new Float32Array(count * 3);
    const alt = new THREE.Color('#fff5d6');

    for (let i = 0; i < count; i++) {
      positions[i * 3] = x;
      positions[i * 3 + 1] = y;
      positions[i * 3 + 2] = z;

      const u = Math.random();
      const v = Math.random();
      const theta = u * 2 * Math.PI;
      const phi = Math.acos(2 * v - 1);
      const speed = power * (0.45 + Math.random() * 0.72);
      velocities.push(
        new THREE.Vector3(
          Math.sin(phi) * Math.cos(theta) * speed,
          Math.sin(phi) * Math.sin(theta) * speed,
          Math.cos(phi) * speed * 0.6
        )
      );

      const mix = i % 4 === 0 ? alt : baseColor;
      colors[i * 3] = mix.r;
      colors[i * 3 + 1] = mix.g;
      colors[i * 3 + 2] = mix.b;
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));

    const mat = new THREE.PointsMaterial({
      map: this.textures.spark,
      size: 0.42,
      vertexColors: true,
      transparent: true,
      opacity: 1,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });

    const points = new THREE.Points(geo, mat);
    this.scene.add(points);
    this.fireworks.push({
      points,
      velocities,
      age: 0,
      maxAge: 1.55 + Math.random() * 0.55,
    });
  }

  _launchConfetti(count = 160) {
    const c = this.confetti;
    const total = Math.min(c.count, count);
    c.activeCount = total;
    c.mesh.visible = true;
    for (let i = 0; i < total; i++) {
      const item = c.items[i];
      item.pos.set((Math.random() - 0.5) * 14, 5.5 + Math.random() * 3.5, 1.5 + (Math.random() - 0.5) * 4);
      item.vel.set((Math.random() - 0.5) * 4.5, 1.5 + Math.random() * 3.8, (Math.random() - 0.5) * 2.5);
      item.rot.set(Math.random() * Math.PI, Math.random() * Math.PI, Math.random() * Math.PI);
      item.rotVel.set((Math.random() - 0.5) * 10, (Math.random() - 0.5) * 10, (Math.random() - 0.5) * 10);
      item.life = 0;
      item.maxLife = 3.8 + Math.random() * 2.2;
    }
    c.mesh.count = total;
  }

  triggerCelebration(type = 'cinko1') {
    const colors = ['#ffd36a', '#ff4d6d', '#22c55e', '#f59e0b', '#fff5d6', '#a855f7', '#38bdf8'];
    const big = type === 'tombala' || type === 'tulum' || type === 'midnight';
    this._launchConfetti(big ? 360 : 210);
    this.shake = big ? 0.16 : 0.08;

    const burstCount = big ? 7 : 4;
    for (let i = 0; i < burstCount; i++) {
      const delay = i * 240;
      setTimeout(() => {
        if (this.disposed) return;
        const x = (Math.random() - 0.5) * 11;
        const y = -0.3 + Math.random() * 4.8;
        const z = 2.0 + Math.random() * 2;
        const outerHex = colors[i % colors.length];
        // Double-ring chrysanthemum burst + shockwave ring
        this._spawnFireworkAt(x, y, z, outerHex, big ? 96 : 72, big ? 5.8 : 4.8);
        this._spawnFireworkAt(x, y, z + 0.15, '#fff6cc', big ? 48 : 34, big ? 3.1 : 2.6);
        this._spawnShockwaveRing(x, y, z, outerHex, big ? 4.4 : 3.2, 0.78);
      }, delay);
    }

    if (big) {
      this.celebrationContinuous = true;
      this.celebrationTimer = 7.5;
      this.nextAutoRocket = 0.85;
    }
  }

  stopCelebration() {
    this.celebrationContinuous = false;
    this.celebrationTimer = 0;
  }

  _spawnRisingParticles(x, y, z, colorsHex, count = 40, spread = 2.6, upSpeed = 3.2, size = 0.28, maxAge = 1.8) {
    const positions = new Float32Array(count * 3);
    const colors = new Float32Array(count * 3);
    const vels = [];
    const phases = [];
    const palette = colorsHex.map((h) => new THREE.Color(h));

    for (let i = 0; i < count; i++) {
      positions[i * 3] = x + (Math.random() - 0.5) * spread;
      positions[i * 3 + 1] = y + (Math.random() - 0.5) * 1.1;
      positions[i * 3 + 2] = z + (Math.random() - 0.5) * 1.4;
      const c = palette[i % palette.length];
      colors[i * 3] = c.r;
      colors[i * 3 + 1] = c.g;
      colors[i * 3 + 2] = c.b;
      vels.push(new THREE.Vector3((Math.random() - 0.5) * 1.2, upSpeed * (0.55 + Math.random() * 0.65), (Math.random() - 0.5) * 0.6));
      phases.push(Math.random() * Math.PI * 2);
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    const mat = new THREE.PointsMaterial({
      map: this.textures.snow,
      size,
      vertexColors: true,
      transparent: true,
      opacity: 0.95,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const points = new THREE.Points(geo, mat);
    this.scene.add(points);
    this.risingParticles.push({ points, vels, phases, age: 0, maxAge });
  }

  triggerReactionBurst(type, coords = {}) {
    const px = ((coords.xPct ?? 50) / 100) * this.width;
    const py = ((coords.yPct ?? 45) / 100) * this.height;

    if (type === 'snow') {
      // 3D snowball flies straight at the TV glass -> micro-shake + frost chunk burst!
      const target = this._screenToWorld(px, py, 10.2);
      const start = this._screenToWorld(
        this.width * (0.25 + Math.random() * 0.5),
        this.height * 0.95,
        -2.0
      );
      const geo = new THREE.IcosahedronGeometry(0.42, 2);
      const posAttr = geo.attributes.position;
      for (let i = 0; i < posAttr.count; i++) {
        const j = 0.88 + Math.random() * 0.22;
        posAttr.setXYZ(i, posAttr.getX(i) * j, posAttr.getY(i) * j, posAttr.getZ(i) * j);
      }
      geo.computeVertexNormals();
      const mat = new THREE.MeshStandardMaterial({
        map: this.textures.snowball,
        color: 0xf4faff,
        roughness: 0.72,
        metalness: 0.04,
        emissive: 0xbce6ff,
        emissiveIntensity: 0.25,
      });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.copy(start);
      this.scene.add(mesh);

      this.projectiles.push({
        kind: 'snowball',
        mesh,
        start,
        end: target,
        t: 0,
        duration: 0.35,
        trailTimer: 0,
      });
    } else if (type === 'firework') {
      // Rising golden rocket -> 2-ring multi-color 3D firework burst!
      const target = this._screenToWorld(px, py, 2.2);
      const start = this._screenToWorld(px, this.height * 0.98, 1.5);
      const geo = new THREE.SphereGeometry(0.14, 12, 12);
      const mat = new THREE.MeshBasicMaterial({ color: 0xffe696 });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.copy(start);
      this.scene.add(mesh);

      this.projectiles.push({
        kind: 'rocket',
        mesh,
        start,
        end: target,
        t: 0,
        duration: 0.42,
        trailTimer: 0,
      });
    } else if (type === 'cheers') {
      const target = this._screenToWorld(px, py, 2.6);
      this._spawnFireworkAt(target.x, target.y, target.z, '#ffe59e', 28, 2.2);
      this._spawnRisingParticles(target.x, target.y - 0.5, target.z, ['#ffe59e', '#fff7d6', '#f59e0b'], 42, 2.2, 2.6, 0.22, 2.1);
    } else if (type === 'clap') {
      const base = this._screenToWorld(px, this.height * 0.88, 2.0);
      this._spawnRisingParticles(base.x, base.y, base.z, ['#ffd36a', '#fff5d6', '#f9a8d4'], 36, 3.0, 4.2, 0.3, 1.6);
    } else if (type === 'totem') {
      const target = this._screenToWorld(px, py, 2.6);
      this._spawnFireworkAt(target.x, target.y, target.z, '#c084fc', 40, 2.6);
      this._spawnFireworkAt(target.x, target.y, target.z + 0.1, '#ffd36a', 26, 1.8);
      this._spawnRisingParticles(target.x, target.y - 0.6, target.z, ['#e9d5ff', '#ffd36a', '#a855f7'], 46, 2.4, 3.4, 0.26, 1.9);
    } else if (type === 'totemHit') {
      const target = this._screenToWorld(px, py, 2.4);
      this._spawnFireworkAt(target.x, target.y, target.z, '#ffd36a', 96, 5.4);
      this._spawnFireworkAt(target.x, target.y, target.z + 0.1, '#c084fc', 60, 3.6);
      this._spawnRisingParticles(target.x, target.y - 0.4, target.z, ['#fff7d6', '#ffd36a', '#e9d5ff'], 60, 4.2, 4.8, 0.3, 2.2);
      this.shake = 0.14;
    } else if (type === 'surprise') {
      const target = this._screenToWorld(px, py, 2.4);
      this._spawnFireworkAt(target.x, target.y, target.z, '#22c55e', 64, 4.2);
      this._spawnFireworkAt(target.x - 0.8, target.y + 0.3, target.z, '#ffd36a', 48, 3.6);
      this._spawnFireworkAt(target.x + 0.8, target.y + 0.3, target.z, '#ef4444', 48, 3.6);
      this._launchConfetti(110);
    } else if (type === 'roast') {
      const target = this._screenToWorld(px, py, 2.5);
      this._spawnFireworkAt(target.x, target.y, target.z, '#fb7185', 34, 2.7);
      this._spawnFireworkAt(target.x, target.y, target.z + 0.1, '#fbbf24', 28, 2.1);
      this._spawnRisingParticles(target.x, target.y - 0.3, target.z, ['#fde68a', '#fb7185', '#f97316'], 30, 2.4, 2.8, 0.24, 1.5);
    } else if (type === 'oneaway') {
      const target = this._screenToWorld(px, this.height * 0.72, 2.5);
      this._spawnFireworkAt(target.x, target.y, target.z, '#ff5e3a', 36, 3.2);
      this._spawnRisingParticles(target.x, target.y - 0.4, target.z, ['#ff4500', '#ff8c00', '#ffd700'], 50, 3.6, 4.6, 0.32, 1.65);
    }
  }

  resize() {
    if (this.disposed) return;
    this.width = this.canvas.parentElement?.clientWidth || window.innerWidth;
    this.height = this.canvas.parentElement?.clientHeight || window.innerHeight;
    this.camera.aspect = this.width / Math.max(1, this.height);
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(this.width, this.height, false);
    this._syncSphereTransform();
  }

  _animate() {
    if (this.disposed) return;
    this.rafId = requestAnimationFrame(() => this._animate());

    const now = performance.now();
    const dt = Math.min(0.05, (now - this.lastTime) / 1000);
    this.lastTime = now;
    const elapsed = this.clock.getElapsedTime();

    // Update ambient snow (only if enabled)
    if (this.snow && this.snowData) {
      const snowPos = this.snow.geometry.attributes.position.array;
      for (let i = 0; i < this.snowData.count; i++) {
        const idx = i * 3;
        snowPos[idx + 1] -= this.snowData.speeds[i] * dt;
        snowPos[idx] += Math.sin(elapsed * 0.7 + this.snowData.phases[i]) * 0.25 * dt;
        if (snowPos[idx + 1] < -9.5) {
          snowPos[idx + 1] = 9.5;
          snowPos[idx] = (Math.random() - 0.5) * 28;
        }
      }
      this.snow.geometry.attributes.position.needsUpdate = true;
    }

    // Gentle bokeh drift + twinkling fairy lights + rising golden star dust (only if enabled)
    if (this.bokeh) {
      this.bokeh.rotation.z = Math.sin(elapsed * 0.12) * 0.04;
    }
    for (const fl of this.fairyLights) {
      const twinkle = 0.55 + 0.45 * Math.sin(elapsed * 2.4 + fl.phase);
      fl.sprite.material.opacity = 0.38 + twinkle * 0.55;
      fl.sprite.scale.setScalar(fl.baseScale * (0.85 + twinkle * 0.32));
    }
    if (this.starDust) {
      const sdPos = this.starDust.points.geometry.attributes.position.array;
      for (let i = 0; i < this.starDust.count; i++) {
        const idx = i * 3;
        sdPos[idx + 1] += this.starDust.speeds[i] * dt;
        sdPos[idx] += Math.sin(elapsed * 0.9 + this.starDust.phases[i]) * 0.18 * dt;
        if (sdPos[idx + 1] > 8.5) {
          sdPos[idx + 1] = -8.5;
          sdPos[idx] = (Math.random() - 0.5) * 26;
        }
      }
      this.starDust.points.geometry.attributes.position.needsUpdate = true;
    }

    // Final tension pulse (ruby/gold rim lights breathe like a heartbeat)
    if (this.tensionActive && this.rubyRim && this.pineRim) {
      const beat = Math.pow(Math.max(0, Math.sin(elapsed * Math.PI * 1.48)), 6);
      this.rubyRim.intensity = 30 + beat * 70;
      this.pineRim.intensity = 10 + beat * 8;
    }

    // Tombala sphere rotation + tumbling inner balls
    if (this.sphereGroup.visible) {
      this.spinBoost = Math.max(0, this.spinBoost - dt * 0.9);
      const speedMult = 1 + this.spinBoost * 5.2 + (this.tensionActive ? 0.9 : 0);
      this.cage.rotation.y += dt * 0.85 * speedMult;
      this.cage.rotation.x += dt * 0.3 * speedMult;

      const maxR = 0.76;
      for (const b of this.innerBalls) {
        b.mesh.position.addScaledVector(b.vel, dt * speedMult);
        // Gentle gravity pull downward unless spinning fast
        b.vel.y -= dt * (1.8 - this.spinBoost * 1.4);
        const len = b.mesh.position.length();
        if (len > maxR) {
          b.mesh.position.setLength(maxR);
          const normal = b.mesh.position.clone().normalize();
          b.vel.reflect(normal).multiplyScalar(0.86);
          if (this.spinBoost > 0.2) {
            b.vel.x += (Math.random() - 0.5) * 1.8 * this.spinBoost;
            b.vel.y += Math.random() * 2.1 * this.spinBoost;
          }
        }
        // Keep moving softly even at rest
        if (b.vel.lengthSq() < 0.18) {
          b.vel.x += (Math.random() - 0.5) * 0.5;
          b.vel.y += Math.random() * 0.75;
          b.vel.z += (Math.random() - 0.5) * 0.5;
        }
      }
    }

    // Hero drawn ball showcase animation (with orbit halo, comet trail & peak shockwave)
    if (this.heroBall && this.heroAnim) {
      const a = this.heroAnim;
      a.t += dt;
      a.trailTimer += dt;
      const p = Math.min(1, a.t / a.duration);

      if (a.halo) {
        a.halo.rotation.z += dt * 3.4;
        a.halo.rotation.y += dt * 1.4;
      }

      if (p < 0.2) {
        const k = 1 - Math.pow(1 - p / 0.2, 3);
        this.heroBall.position.lerpVectors(a.startPos, a.midPos, k);
        this.heroBall.scale.setScalar(THREE.MathUtils.lerp(0.28, 1.82, k));
        this.heroBall.rotation.y = THREE.MathUtils.lerp(Math.PI * 2, 0, k);
        if (a.trailTimer > 0.025) {
          a.trailTimer = 0;
          this._spawnRisingParticles(
            this.heroBall.position.x,
            this.heroBall.position.y,
            this.heroBall.position.z - 0.15,
            ['#ffe59e', a.accent, '#ffffff'],
            5,
            0.35,
            0.6,
            0.22,
            0.48
          );
        }
      } else if (p < 0.8) {
        if (!a.peaked) {
          a.peaked = true;
          this._spawnShockwaveRing(a.midPos.x, a.midPos.y, a.midPos.z, a.accent, 3.6, 0.65);
          this._spawnFireworkAt(a.midPos.x, a.midPos.y, a.midPos.z, a.accent, 48, 3.2);
        }
        const hold = (p - 0.2) / 0.6;
        this.heroBall.position.copy(a.midPos);
        this.heroBall.position.y += Math.sin(hold * Math.PI * 2) * 0.12;
        this.heroBall.scale.setScalar(1.82 + Math.sin(hold * Math.PI) * 0.14);
        this.heroBall.rotation.y = Math.sin(hold * Math.PI * 2) * 0.22;
      } else {
        const out = (p - 0.8) / 0.2;
        const k = out * out;
        this.heroBall.position.lerpVectors(a.midPos, a.endPos, k);
        this.heroBall.scale.setScalar(THREE.MathUtils.lerp(1.82, 0.01, k));
        this.heroBall.rotation.y += dt * 4.5;
      }

      if (p >= 1) {
        this._disposeHeroBall();
      }
    }

    // Continuous grand celebration fireworks
    if (this.celebrationContinuous) {
      this.celebrationTimer -= dt;
      this.nextAutoRocket -= dt;
      if (this.nextAutoRocket <= 0 && this.celebrationTimer > 0) {
        const colors = ['#ffd36a', '#ff4d6d', '#22c55e', '#f59e0b', '#e879f9', '#38bdf8'];
        this._spawnFireworkAt(
          (Math.random() - 0.5) * 12,
          0 + Math.random() * 4.8,
          1.8 + Math.random() * 2.5,
          colors[Math.floor(Math.random() * colors.length)],
          84,
          5.1
        );
        this.nextAutoRocket = 0.65 + Math.random() * 0.55;
      }
      if (this.celebrationTimer <= 0) {
        this.celebrationContinuous = false;
      }
    }

    // Update flying projectiles (3D snowballs, firework rockets & card-match spark beams)
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const p = this.projectiles[i];
      p.t += dt;
      const ratio = Math.min(1, p.t / p.duration);
      const ease = p.kind === 'snowball' ? ratio : 1 - Math.pow(1 - ratio, 2);
      p.mesh.position.lerpVectors(p.start, p.end, ease);
      p.trailTimer += dt;

      if (p.kind === 'snowball') {
        p.mesh.position.y += Math.sin(ratio * Math.PI) * 1.15;
        p.mesh.rotation.x += dt * 14;
        p.mesh.rotation.z += dt * 10;
        const s = THREE.MathUtils.lerp(0.85, 1.32, ratio);
        p.mesh.scale.setScalar(s);
        if (p.trailTimer > 0.04) {
          p.trailTimer = 0;
          this._spawnRisingParticles(p.mesh.position.x, p.mesh.position.y, p.mesh.position.z - 0.2, ['#ffffff', '#bae6fd'], 3, 0.25, -0.4, 0.16, 0.4);
        }
      } else if (p.kind === 'matchSpark') {
        p.mesh.position.y += Math.sin(ratio * Math.PI) * 0.72;
        if (p.trailTimer > 0.03) {
          p.trailTimer = 0;
          this._spawnRisingParticles(p.mesh.position.x, p.mesh.position.y, p.mesh.position.z, ['#ffe59e', p.accentHex || '#fbbf24'], 2, 0.08, 0.2, 0.14, 0.28);
        }
      } else {
        if (p.trailTimer > 0.03) {
          p.trailTimer = 0;
          this._spawnRisingParticles(p.mesh.position.x, p.mesh.position.y - 0.1, p.mesh.position.z, ['#ffe59e', '#f97316'], 4, 0.12, -1.2, 0.2, 0.35);
        }
      }

      if (ratio >= 1) {
        const hit = p.end.clone();
        this.scene.remove(p.mesh);
        p.mesh.geometry.dispose();
        p.mesh.material.dispose();
        this.projectiles.splice(i, 1);

        if (p.kind === 'snowball') {
          this.shake = 0.24;
          const burstPos = this._screenToWorld(
            ((hit.x / 10 + 0.5) * this.width),
            this.height * 0.5,
            2.2
          );
          this._spawnFireworkAt(hit.x * 0.42, hit.y * 0.42, 4.0, '#e0f2fe', 56, 3.8);
          this._spawnRisingParticles(hit.x * 0.42, hit.y * 0.42, 4.0, ['#ffffff', '#bae6fd'], 22, 1.2, -1.8, 0.22, 1.15);
          void burstPos;
        } else if (p.kind === 'matchSpark') {
          this._spawnFireworkAt(hit.x, hit.y, hit.z, p.accentHex || '#ffd36a', 20, 2.0);
          this._spawnShockwaveRing(hit.x, hit.y, hit.z, p.accentHex || '#ffe59e', 1.45, 0.42);
        } else {
          const palette = ['#ffd36a', '#ff4d6d', '#22c55e', '#38bdf8', '#e879f9'];
          const outer = palette[Math.floor(Math.random() * palette.length)];
          this._spawnFireworkAt(hit.x, hit.y, hit.z, outer, 64, 4.9);
          this._spawnFireworkAt(hit.x, hit.y, hit.z + 0.1, '#fff6cc', 36, 2.7);
          this._spawnShockwaveRing(hit.x, hit.y, hit.z, outer, 3.2, 0.65);
        }
      }
    }

    // Update shockwave rings
    for (let i = this.shockwaves.length - 1; i >= 0; i--) {
      const sw = this.shockwaves[i];
      sw.age += dt;
      const ratio = Math.min(1, sw.age / sw.maxAge);
      const ease = 1 - Math.pow(1 - ratio, 3);
      sw.mesh.scale.setScalar(THREE.MathUtils.lerp(0.35, sw.maxScale, ease));
      sw.mesh.material.opacity = Math.max(0, (1 - ratio) * 0.85);
      if (sw.age >= sw.maxAge) {
        this.scene.remove(sw.mesh);
        sw.mesh.geometry.dispose();
        sw.mesh.material.dispose();
        this.shockwaves.splice(i, 1);
      }
    }

    // Update rising particle systems (bubbles, sparkles, embers, snow trails)
    for (let i = this.risingParticles.length - 1; i >= 0; i--) {
      const rp = this.risingParticles[i];
      rp.age += dt;
      const ratio = rp.age / rp.maxAge;
      const posArr = rp.points.geometry.attributes.position.array;
      for (let j = 0; j < rp.vels.length; j++) {
        const v = rp.vels[j];
        const idx = j * 3;
        posArr[idx] += (v.x + Math.sin(elapsed * 4.5 + rp.phases[j]) * 0.55) * dt;
        posArr[idx + 1] += v.y * dt;
        posArr[idx + 2] += v.z * dt;
      }
      rp.points.geometry.attributes.position.needsUpdate = true;
      rp.points.material.opacity = Math.max(0, 1 - ratio * ratio);
      if (rp.age >= rp.maxAge) {
        this.scene.remove(rp.points);
        rp.points.geometry.dispose();
        rp.points.material.dispose();
        this.risingParticles.splice(i, 1);
      }
    }

    // Camera micro-shake on snowball impact (always settles cleanly back to 0,0,14)
    if (this.shake > 0.002) {
      this.camera.position.x = (Math.random() - 0.5) * this.shake * 1.1;
      this.camera.position.y = (Math.random() - 0.5) * this.shake * 0.9;
      this.shake *= 0.84;
    } else if (this.camera.position.x !== 0 || this.camera.position.y !== 0) {
      this.shake = 0;
      this.camera.position.set(0, 0, 14);
    }

    // Update fireworks particles
    for (let i = this.fireworks.length - 1; i >= 0; i--) {
      const fw = this.fireworks[i];
      fw.age += dt;
      const ratio = fw.age / fw.maxAge;
      const posArr = fw.points.geometry.attributes.position.array;
      for (let j = 0; j < fw.velocities.length; j++) {
        const v = fw.velocities[j];
        v.multiplyScalar(0.962);
        v.y -= 2.4 * dt;
        const idx = j * 3;
        posArr[idx] += v.x * dt;
        posArr[idx + 1] += v.y * dt;
        posArr[idx + 2] += v.z * dt;
      }
      fw.points.geometry.attributes.position.needsUpdate = true;
      fw.points.material.opacity = Math.max(0, 1 - ratio * ratio);
      if (fw.age >= fw.maxAge) {
        this.scene.remove(fw.points);
        fw.points.geometry.dispose();
        fw.points.material.dispose();
        this.fireworks.splice(i, 1);
      }
    }

    // Update instanced 3D confetti
    if (this.confetti.mesh.visible) {
      let alive = 0;
      const { mesh, items, dummy, activeCount } = this.confetti;
      for (let i = 0; i < activeCount; i++) {
        const it = items[i];
        it.life += dt;
        if (it.life >= it.maxLife) {
          dummy.position.set(0, -100, 0);
          dummy.scale.setScalar(0);
          dummy.updateMatrix();
          mesh.setMatrixAt(i, dummy.matrix);
          continue;
        }
        alive += 1;
        it.vel.y -= 4.2 * dt;
        it.vel.x *= 0.992;
        it.vel.x += Math.sin(elapsed * 3.5 + i) * 0.8 * dt;
        it.pos.addScaledVector(it.vel, dt);
        it.rot.x += it.rotVel.x * dt;
        it.rot.y += it.rotVel.y * dt;
        it.rot.z += it.rotVel.z * dt;

        const fadeScale = it.life > it.maxLife - 0.8 ? (it.maxLife - it.life) / 0.8 : 1;
        dummy.position.copy(it.pos);
        dummy.rotation.copy(it.rot);
        dummy.scale.setScalar(Math.max(0, fadeScale));
        dummy.updateMatrix();
        mesh.setMatrixAt(i, dummy.matrix);
      }
      mesh.instanceMatrix.needsUpdate = true;
      if (alive === 0) {
        mesh.visible = false;
      }
    }

    this.renderer.render(this.scene, this.camera);
  }

  dispose() {
    this.disposed = true;
    window.removeEventListener('resize', this._handleResize);
    if (this.rafId) cancelAnimationFrame(this.rafId);
    this._disposeHeroBall();
    for (const sw of this.shockwaves) {
      this.scene.remove(sw.mesh);
      sw.mesh.geometry.dispose();
      sw.mesh.material.dispose();
    }
    this.shockwaves = [];
    for (const p of this.projectiles) {
      this.scene.remove(p.mesh);
      p.mesh.geometry.dispose();
      p.mesh.material.dispose();
    }
    this.projectiles = [];
    if (this.snow) {
      this.scene.remove(this.snow);
      this.snow.geometry.dispose();
      this.snow.material.dispose();
      this.snow = null;
    }
    if (this.bokeh) {
      this.scene.remove(this.bokeh);
      this.bokeh.geometry.dispose();
      this.bokeh.material.dispose();
      this.bokeh = null;
    }
    for (const fl of this.fairyLights) {
      this.scene.remove(fl.sprite);
      fl.sprite.material.dispose();
    }
    this.fairyLights = [];
    if (this.starDust) {
      this.scene.remove(this.starDust.points);
      this.starDust.points.geometry.dispose();
      this.starDust.points.material.dispose();
      this.starDust = null;
    }
    Object.values(this.textures).forEach((t) => t.dispose());
    this.renderer.dispose();
  }
}
