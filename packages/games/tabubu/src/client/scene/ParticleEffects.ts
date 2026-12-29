import * as THREE from 'three';

function makeSoftCircleTexture(innerAlpha = 1): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 64;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(32, 32, 1, 32, 32, 30);
  grad.addColorStop(0, `rgba(255,255,255,${innerAlpha})`);
  grad.addColorStop(0.4, `rgba(240,248,255,${innerAlpha * 0.72})`);
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 64, 64);
  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  return tex;
}

interface BurstParticle {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  r: number;
  g: number;
  b: number;
  life: number;
  maxLife: number;
}

interface FireworkRocket {
  x: number;
  y: number;
  z: number;
  vy: number;
  targetY: number;
  color: THREE.Color;
  trailTimer: number;
}

const MAX_BURST = 1350;
const SNOW_FAR_COUNT = 850;
const SNOW_NEAR_COUNT = 220;
const FIREFLY_COUNT = 55;

export class ParticleEffects {
  public readonly group = new THREE.Group();
  private readonly texture: THREE.CanvasTexture;
  private readonly bokehTexture: THREE.CanvasTexture;

  // Far fine snowfall
  private readonly snowGeo: THREE.BufferGeometry;
  private readonly snowMat: THREE.PointsMaterial;
  private readonly snowPos: Float32Array;
  private readonly snowVel: Float32Array;

  // Foreground soft bokeh flakes
  private readonly bokehGeo: THREE.BufferGeometry;
  private readonly bokehMat: THREE.PointsMaterial;
  private readonly bokehPos: Float32Array;
  private readonly bokehVel: Float32Array;

  // Warm golden magic fireflies around Grand Tree Plaza
  private readonly flyGeo: THREE.BufferGeometry;
  private readonly flyMat: THREE.PointsMaterial;
  private readonly flyPos: Float32Array;
  private readonly flyPhase: Float32Array;

  // Burst + Fireworks pool
  private readonly burstGeo: THREE.BufferGeometry;
  private readonly burstMat: THREE.PointsMaterial;
  private readonly burstPos: Float32Array;
  private readonly burstCol: Float32Array;
  private readonly particles: BurstParticle[] = [];
  private readonly rockets: FireworkRocket[] = [];
  private fireworkCooldown = 0;

  private onFireworkPop?: () => void;

  constructor(onFireworkPop?: () => void) {
    this.onFireworkPop = onFireworkPop;
    this.texture = makeSoftCircleTexture(1);
    this.bokehTexture = makeSoftCircleTexture(0.68);

    // 1. Far crisp snowfall
    this.snowPos = new Float32Array(SNOW_FAR_COUNT * 3);
    this.snowVel = new Float32Array(SNOW_FAR_COUNT * 3);
    for (let i = 0; i < SNOW_FAR_COUNT; i++) {
      this.snowPos[i * 3] = (Math.random() - 0.5) * 76;
      this.snowPos[i * 3 + 1] = Math.random() * 36;
      this.snowPos[i * 3 + 2] = (Math.random() - 0.5) * 66;
      this.snowVel[i * 3] = (Math.random() - 0.5) * 0.6;
      this.snowVel[i * 3 + 1] = 1.45 + Math.random() * 1.9;
      this.snowVel[i * 3 + 2] = (Math.random() - 0.5) * 0.4;
    }
    this.snowGeo = new THREE.BufferGeometry();
    this.snowGeo.setAttribute('position', new THREE.BufferAttribute(this.snowPos, 3));
    this.snowMat = new THREE.PointsMaterial({
      map: this.texture,
      size: 0.42,
      transparent: true,
      opacity: 0.85,
      depthWrite: false,
      color: 0xf0f7ff,
    });
    this.group.add(new THREE.Points(this.snowGeo, this.snowMat));

    // 2. Soft foreground bokeh flakes
    this.bokehPos = new Float32Array(SNOW_NEAR_COUNT * 3);
    this.bokehVel = new Float32Array(SNOW_NEAR_COUNT * 3);
    for (let i = 0; i < SNOW_NEAR_COUNT; i++) {
      this.bokehPos[i * 3] = (Math.random() - 0.5) * 52;
      this.bokehPos[i * 3 + 1] = Math.random() * 26;
      this.bokehPos[i * 3 + 2] = (Math.random() - 0.5) * 44;
      this.bokehVel[i * 3] = (Math.random() - 0.5) * 0.9;
      this.bokehVel[i * 3 + 1] = 2.0 + Math.random() * 2.1;
      this.bokehVel[i * 3 + 2] = (Math.random() - 0.5) * 0.55;
    }
    this.bokehGeo = new THREE.BufferGeometry();
    this.bokehGeo.setAttribute('position', new THREE.BufferAttribute(this.bokehPos, 3));
    this.bokehMat = new THREE.PointsMaterial({
      map: this.bokehTexture,
      size: 0.95,
      transparent: true,
      opacity: 0.38,
      depthWrite: false,
      color: 0xe0f2fe,
    });
    this.group.add(new THREE.Points(this.bokehGeo, this.bokehMat));

    // 3. Magic golden fireflies drifting gently across village
    this.flyPos = new Float32Array(FIREFLY_COUNT * 3);
    this.flyPhase = new Float32Array(FIREFLY_COUNT);
    for (let i = 0; i < FIREFLY_COUNT; i++) {
      this.flyPos[i * 3] = (Math.random() - 0.5) * 34;
      this.flyPos[i * 3 + 1] = 1.0 + Math.random() * 8.5;
      this.flyPos[i * 3 + 2] = -14 + Math.random() * 28;
      this.flyPhase[i] = Math.random() * Math.PI * 2;
    }
    this.flyGeo = new THREE.BufferGeometry();
    this.flyGeo.setAttribute('position', new THREE.BufferAttribute(this.flyPos, 3));
    this.flyMat = new THREE.PointsMaterial({
      map: this.texture,
      size: 0.45,
      transparent: true,
      opacity: 0.78,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      color: 0xfde68a,
    });
    this.group.add(new THREE.Points(this.flyGeo, this.flyMat));

    // 4. Burst & Firework particles
    this.burstPos = new Float32Array(MAX_BURST * 3);
    this.burstCol = new Float32Array(MAX_BURST * 3);
    for (let i = 0; i < MAX_BURST; i++) {
      this.burstPos[i * 3 + 1] = -999;
    }
    this.burstGeo = new THREE.BufferGeometry();
    this.burstGeo.setAttribute('position', new THREE.BufferAttribute(this.burstPos, 3));
    this.burstGeo.setAttribute('color', new THREE.BufferAttribute(this.burstCol, 3));
    this.burstMat = new THREE.PointsMaterial({
      map: this.texture,
      size: 0.72,
      vertexColors: true,
      transparent: true,
      opacity: 0.98,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.group.add(new THREE.Points(this.burstGeo, this.burstMat));
  }

  public spawnBurst(pos: THREE.Vector3, hexColor: string | number, count = 48, speed = 5.8): void {
    const color = new THREE.Color(hexColor);
    const gold = new THREE.Color(0xfef08a);
    for (let i = 0; i < count; i++) {
      if (this.particles.length >= MAX_BURST) break;
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.random() * Math.PI * 0.72;
      const spd = speed * (0.45 + Math.random() * 0.8);
      const c = i % 5 === 0 ? gold : color;
      this.particles.push({
        x: pos.x,
        y: pos.y + 0.95,
        z: pos.z,
        vx: Math.sin(phi) * Math.cos(theta) * spd,
        vy: Math.cos(phi) * spd + 2.0,
        vz: Math.sin(phi) * Math.sin(theta) * spd,
        r: Math.min(1, c.r * 1.1),
        g: Math.min(1, c.g * 1.1),
        b: Math.min(1, c.b * 1.1),
        life: 0,
        maxLife: 0.75 + Math.random() * 0.65,
      });
    }
  }

  public spawnFireworkExplosion(center: THREE.Vector3, color: THREE.Color): void {
    const count = 110;
    const alt = new THREE.Color(0xfef08a);
    const white = new THREE.Color(0xffffff);
    for (let i = 0; i < count; i++) {
      if (this.particles.length >= MAX_BURST) break;
      const u = Math.random() * 2 - 1;
      const theta = Math.random() * Math.PI * 2;
      const s = Math.sqrt(1 - u * u);
      const spd = 4.6 + Math.random() * 6.5;
      const c = i % 6 === 0 ? white : i % 3 === 0 ? alt : color;
      this.particles.push({
        x: center.x,
        y: center.y,
        z: center.z,
        vx: s * Math.cos(theta) * spd,
        vy: u * spd + 1.5,
        vz: s * Math.sin(theta) * spd,
        r: c.r,
        g: c.g,
        b: c.b,
        life: 0,
        maxLife: 1.2 + Math.random() * 0.85,
      });
    }
    this.onFireworkPop?.();
  }

  public update(
    dt: number,
    elapsed: number,
    urgency: number,
    fireworksActive: boolean,
    plazaPos: THREE.Vector3,
  ): void {
    const speedMult = 1 + urgency * 2.8;
    const windBoost = urgency * 3.0;

    // 1. Far snow
    for (let i = 0; i < SNOW_FAR_COUNT; i++) {
      const idx = i * 3;
      this.snowPos[idx] += (this.snowVel[idx] + Math.sin(elapsed * 0.75 + i) * 0.35 + windBoost) * dt;
      this.snowPos[idx + 1] -= this.snowVel[idx + 1] * speedMult * dt;
      this.snowPos[idx + 2] += this.snowVel[idx + 2] * dt;
      if (this.snowPos[idx + 1] < -0.5) {
        this.snowPos[idx + 1] = 33 + Math.random() * 5;
        this.snowPos[idx] = (Math.random() - 0.5) * 76;
        this.snowPos[idx + 2] = (Math.random() - 0.5) * 66;
      }
      if (this.snowPos[idx] > 38) this.snowPos[idx] = -38;
      if (this.snowPos[idx] < -38) this.snowPos[idx] = 38;
    }
    this.snowGeo.attributes.position.needsUpdate = true;

    // 2. Bokeh near snow
    for (let i = 0; i < SNOW_NEAR_COUNT; i++) {
      const idx = i * 3;
      this.bokehPos[idx] += (this.bokehVel[idx] + Math.cos(elapsed * 0.55 + i) * 0.5 + windBoost * 0.9) * dt;
      this.bokehPos[idx + 1] -= this.bokehVel[idx + 1] * speedMult * dt;
      this.bokehPos[idx + 2] += this.bokehVel[idx + 2] * dt;
      if (this.bokehPos[idx + 1] < -0.5) {
        this.bokehPos[idx + 1] = 24 + Math.random() * 4;
        this.bokehPos[idx] = (Math.random() - 0.5) * 52;
        this.bokehPos[idx + 2] = (Math.random() - 0.5) * 44;
      }
      if (this.bokehPos[idx] > 26) this.bokehPos[idx] = -26;
      if (this.bokehPos[idx] < -26) this.bokehPos[idx] = 26;
    }
    this.bokehGeo.attributes.position.needsUpdate = true;

    // 3. Magic golden fireflies
    for (let i = 0; i < FIREFLY_COUNT; i++) {
      const idx = i * 3;
      const ph = this.flyPhase[i];
      this.flyPos[idx] += Math.sin(elapsed * 0.9 + ph) * 0.45 * dt;
      this.flyPos[idx + 1] += 0.35 * dt + Math.cos(elapsed * 1.4 + ph) * 0.25 * dt;
      this.flyPos[idx + 2] += Math.cos(elapsed * 0.8 + ph) * 0.3 * dt;
      if (this.flyPos[idx + 1] > 11) {
        this.flyPos[idx + 1] = 0.8 + Math.random() * 1.5;
        this.flyPos[idx] = (Math.random() - 0.5) * 32;
        this.flyPos[idx + 2] = -14 + Math.random() * 26;
      }
    }
    this.flyMat.opacity = 0.55 + Math.sin(elapsed * 2.5) * 0.22;
    this.flyGeo.attributes.position.needsUpdate = true;

    // 4. Fireworks rockets with visible comet trails
    if (fireworksActive) {
      this.fireworkCooldown -= dt;
      if (this.fireworkCooldown <= 0) {
        this.fireworkCooldown = 0.38 + Math.random() * 0.45;
        const palette = [0xfef08a, 0xf87171, 0x34d399, 0x38bdf8, 0xf472b6, 0xfb923c];
        const col = new THREE.Color(palette[Math.floor(Math.random() * palette.length)]);
        this.rockets.push({
          x: plazaPos.x + (Math.random() - 0.5) * 18,
          y: plazaPos.y + 1,
          z: plazaPos.z + (Math.random() - 0.5) * 9,
          vy: 15 + Math.random() * 5,
          targetY: plazaPos.y + 9.5 + Math.random() * 5,
          color: col,
          trailTimer: 0,
        });
      }
    } else if (this.rockets.length > 0) {
      this.rockets.length = 0;
    }

    for (let i = this.rockets.length - 1; i >= 0; i--) {
      const r = this.rockets[i];
      r.y += r.vy * dt;
      r.vy -= 4.2 * dt;
      r.trailTimer -= dt;
      if (r.trailTimer <= 0 && this.particles.length < MAX_BURST) {
        r.trailTimer = 0.03;
        this.particles.push({
          x: r.x + (Math.random() - 0.5) * 0.2,
          y: r.y,
          z: r.z + (Math.random() - 0.5) * 0.2,
          vx: (Math.random() - 0.5) * 0.8,
          vy: -1.4,
          vz: (Math.random() - 0.5) * 0.8,
          r: 1.0,
          g: 0.92,
          b: 0.65,
          life: 0,
          maxLife: 0.35,
        });
      }
      if (r.y >= r.targetY || r.vy <= 2) {
        this.spawnFireworkExplosion(new THREE.Vector3(r.x, r.y, r.z), r.color);
        this.rockets.splice(i, 1);
      }
    }

    // 5. Burst particles update
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life += dt;
      if (p.life >= p.maxLife) {
        this.particles.splice(i, 1);
        continue;
      }
      p.vy -= 7.2 * dt;
      p.vx *= 0.985;
      p.vz *= 0.985;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
    }

    for (let i = 0; i < MAX_BURST; i++) {
      const idx = i * 3;
      if (i < this.particles.length) {
        const p = this.particles[i];
        const fade = Math.max(0, 1 - p.life / p.maxLife);
        this.burstPos[idx] = p.x;
        this.burstPos[idx + 1] = p.y;
        this.burstPos[idx + 2] = p.z;
        this.burstCol[idx] = p.r * fade;
        this.burstCol[idx + 1] = p.g * fade;
        this.burstCol[idx + 2] = p.b * fade;
      } else {
        this.burstPos[idx + 1] = -999;
      }
    }
    this.burstGeo.attributes.position.needsUpdate = true;
    this.burstGeo.attributes.color.needsUpdate = true;
  }

  public dispose(): void {
    this.texture.dispose();
    this.bokehTexture.dispose();
    this.snowGeo.dispose();
    this.snowMat.dispose();
    this.bokehGeo.dispose();
    this.bokehMat.dispose();
    this.flyGeo.dispose();
    this.flyMat.dispose();
    this.burstGeo.dispose();
    this.burstMat.dispose();
  }
}
