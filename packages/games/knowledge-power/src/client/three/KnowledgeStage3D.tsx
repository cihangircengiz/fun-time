import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { POWER_PLAY_META, PYRAMID_APEX_STEP } from '../../shared/constants.ts';
import type { GamePhase, PowerPlayNotice, PublicKnowledgePlayer, PyramidStepTrap } from '../../shared/types.ts';

interface KnowledgeStage3DProps {
  phase: GamePhase;
  players: PublicKnowledgePlayer[];
  pyramidTraps: PyramidStepTrap[];
  powerPlayNotices: PowerPlayNotice[];
  pileOnTargetId?: string | null;
  revealBurstSeq?: number;
}

interface PawnMesh {
  group: THREE.Group;
  targetPos: THREE.Vector3;
  color: string;
}

interface ProjectileFx {
  mesh: THREE.Mesh;
  start: THREE.Vector3;
  end: THREE.Vector3;
  t: number;
}

export function KnowledgeStage3D({
  phase,
  players,
  pyramidTraps,
  powerPlayNotices,
  pileOnTargetId = null,
  revealBurstSeq = 0,
}: KnowledgeStage3DProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const stateRef = useRef({ phase, players, pyramidTraps, pileOnTargetId });
  const pendingNoticesRef = useRef<PowerPlayNotice[]>([]);
  const lastNoticeIdsRef = useRef<Set<string>>(new Set());
  const pendingRevealBurstRef = useRef(0);

  stateRef.current = { phase, players, pyramidTraps, pileOnTargetId };

  useEffect(() => {
    if (revealBurstSeq > 0) pendingRevealBurstRef.current += 1;
  }, [revealBurstSeq]);

  useEffect(() => {
    for (const n of powerPlayNotices) {
      if (!lastNoticeIdsRef.current.has(n.id)) {
        lastNoticeIdsRef.current.add(n.id);
        pendingNoticesRef.current.push(n);
      }
    }
    if (lastNoticeIdsRef.current.size > 100) lastNoticeIdsRef.current.clear();
  }, [powerPlayNotices]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(container.clientWidth || window.innerWidth, container.clientHeight || window.innerHeight);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.15;
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.fog = new THREE.FogExp2(0x0b0e26, 0.026);

    const camera = new THREE.PerspectiveCamera(
      48,
      (container.clientWidth || window.innerWidth) / Math.max(1, container.clientHeight || window.innerHeight),
      0.1,
      120,
    );
    camera.position.set(0, 6.5, 16);

    // Studio Lighting
    const hemi = new THREE.HemisphereLight(0xc7d2fe, 0x1e1b4b, 1.1);
    scene.add(hemi);

    const keyLight = new THREE.DirectionalLight(0xfef08a, 1.6);
    keyLight.position.set(8, 16, 12);
    scene.add(keyLight);

    const rimLeft = new THREE.PointLight(0x818cf8, 28, 35);
    rimLeft.position.set(-10, 6, -4);
    scene.add(rimLeft);

    const rimRight = new THREE.PointLight(0xf472b6, 26, 35);
    rimRight.position.set(10, 6, -4);
    scene.add(rimRight);

    // Glowing concentric studio floor
    const floorGeo = new THREE.CylinderGeometry(13.5, 14, 0.3, 48);
    const floorMat = new THREE.MeshStandardMaterial({
      color: 0x131738,
      metalness: 0.65,
      roughness: 0.28,
    });
    const floor = new THREE.Mesh(floorGeo, floorMat);
    floor.position.y = -0.2;
    scene.add(floor);

    [4.5, 7.6, 10.6].forEach((r, idx) => {
      const ringGeo = new THREE.RingGeometry(r - 0.07, r + 0.07, 64);
      const ringMat = new THREE.MeshBasicMaterial({
        color: idx === 1 ? 0xfbbf24 : 0x6366f1,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: idx === 1 ? 0.5 : 0.35,
      });
      const ring = new THREE.Mesh(ringGeo, ringMat);
      ring.rotation.x = -Math.PI / 2;
      ring.position.y = -0.02 + idx * 0.004;
      scene.add(ring);
    });

    // 4 Glowing Portal Arches for Door Vote
    const doorsGroup = new THREE.Group();
    const doorColors = [0xf43f5e, 0x3b82f6, 0xf59e0b, 0x10b981];
    doorColors.forEach((col, i) => {
      const angle = (i - 1.5) * 0.36;
      const arch = new THREE.Mesh(
        new THREE.TorusGeometry(1.5, 0.14, 14, 36, Math.PI),
        new THREE.MeshStandardMaterial({
          color: col,
          emissive: col,
          emissiveIntensity: 0.75,
          metalness: 0.4,
          roughness: 0.2,
        }),
      );
      arch.position.set(Math.sin(angle) * 9.2, 1.3, -Math.cos(angle) * 7.8 + 2);
      arch.rotation.y = -angle;
      doorsGroup.add(arch);
    });
    scene.add(doorsGroup);

    // 10-Step 3D Pyramid of Knowledge
    const pyramidGroup = new THREE.Group();
    const stepMeshes: THREE.Mesh[] = [];
    for (let s = 0; s <= PYRAMID_APEX_STEP; s++) {
      const size = Math.max(1.4, 8.8 - s * 0.68);
      const stepH = 0.68;
      const geo = new THREE.BoxGeometry(size, stepH, size);
      const isTrap = pyramidTraps.some((tr) => tr.step === s);
      const isApex = s === PYRAMID_APEX_STEP;
      const mat = new THREE.MeshStandardMaterial({
        color: isApex ? 0xf59e0b : s % 2 === 0 ? 0x312e81 : 0x3730a3,
        emissive: isApex ? 0xd97706 : isTrap ? 0x991b1b : 0x1e1b4b,
        emissiveIntensity: isApex ? 0.85 : isTrap ? 0.35 : 0.2,
        metalness: 0.55,
        roughness: 0.25,
      });
      const stepMesh = new THREE.Mesh(geo, mat);
      stepMesh.position.y = s * stepH + stepH / 2;
      pyramidGroup.add(stepMesh);
      stepMeshes.push(stepMesh);

      // Gold trim border
      const trimGeo = new THREE.BoxGeometry(size + 0.12, 0.06, size + 0.12);
      const trimMat = new THREE.MeshBasicMaterial({
        color: isApex ? 0xfef08a : isTrap ? 0xf87171 : 0xfbbf24,
        transparent: true,
        opacity: isApex ? 0.95 : 0.55,
      });
      const trim = new THREE.Mesh(trimGeo, trimMat);
      trim.position.y = s * stepH + stepH + 0.02;
      pyramidGroup.add(trim);
    }

    // Spinning golden apex crown crystal
    const crown = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.85, 0),
      new THREE.MeshStandardMaterial({
        color: 0xfde047,
        emissive: 0xf59e0b,
        emissiveIntensity: 1.0,
        metalness: 0.85,
        roughness: 0.12,
      }),
    );
    crown.position.y = (PYRAMID_APEX_STEP + 1) * 0.68 + 1.3;
    pyramidGroup.add(crown);
    pyramidGroup.position.y = -12;
    scene.add(pyramidGroup);

    // Floating Stardust Particles
    const particleCount = 260;
    const pPos = new Float32Array(particleCount * 3);
    for (let i = 0; i < particleCount; i++) {
      pPos[i * 3] = (Math.random() - 0.5) * 34;
      pPos[i * 3 + 1] = Math.random() * 16;
      pPos[i * 3 + 2] = (Math.random() - 0.5) * 28 - 4;
    }
    const pGeo = new THREE.BufferGeometry();
    pGeo.setAttribute('position', new THREE.BufferAttribute(pPos, 3));
    const pMat = new THREE.PointsMaterial({
      color: 0xfde68a,
      size: 0.14,
      transparent: true,
      opacity: 0.65,
    });
    const particles = new THREE.Points(pGeo, pMat);
    scene.add(particles);

    // Dynamic player pawns map
    const pawns = new Map<string, PawnMesh>();
    const projectiles: ProjectileFx[] = [];
    const bursts: Array<{ mesh: THREE.Mesh; vel: THREE.Vector3; life: number }> = [];

    const ensurePawn = (p: PublicKnowledgePlayer): PawnMesh => {
      const existing = pawns.get(p.playerId);
      if (existing) return existing;
      const g = new THREE.Group();
      const col = new THREE.Color(p.avatar?.color || '#6366f1');
      const body = new THREE.Mesh(
        new THREE.CapsuleGeometry(0.32, 0.45, 8, 16),
        new THREE.MeshStandardMaterial({ color: col, emissive: col, emissiveIntensity: 0.25, roughness: 0.3, metalness: 0.4 }),
      );
      body.position.y = 0.55;
      const head = new THREE.Mesh(
        new THREE.SphereGeometry(0.28, 16, 16),
        new THREE.MeshStandardMaterial({ color: 0xfff7ed, roughness: 0.35 }),
      );
      head.position.y = 1.15;
      g.add(body, head);
      scene.add(g);
      const entry: PawnMesh = { group: g, targetPos: new THREE.Vector3(0, 0, 0), color: p.avatar?.color || '#6366f1' };
      pawns.set(p.playerId, entry);
      return entry;
    };

    const spawnBurst = (pos: THREE.Vector3, hexColor: string) => {
      for (let i = 0; i < 12; i++) {
        const mesh = new THREE.Mesh(
          new THREE.SphereGeometry(0.14, 6, 6),
          new THREE.MeshBasicMaterial({ color: hexColor, transparent: true, opacity: 1 }),
        );
        mesh.position.copy(pos);
        scene.add(mesh);
        bursts.push({
          mesh,
          vel: new THREE.Vector3(
            (Math.random() - 0.5) * 6,
            2 + Math.random() * 4,
            (Math.random() - 0.5) * 6,
          ),
          life: 0.9,
        });
      }
    };

    const onResize = () => {
      if (!container) return;
      const w = container.clientWidth || window.innerWidth;
      const h = Math.max(1, container.clientHeight || window.innerHeight);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    window.addEventListener('resize', onResize);

    const clock = new THREE.Clock();
    let rafId = 0;

    const animate = () => {
      rafId = requestAnimationFrame(animate);
      const dt = Math.min(0.05, clock.getDelta());
      const elapsed = clock.elapsedTime;
      const cur = stateRef.current;
      const isPyramid = cur.phase.startsWith('pyramid') || cur.phase === 'victory';
      const isDoor = cur.phase === 'door_vote';

      // Smoothly show/hide pyramid & doors
      const targetPyrY = isPyramid ? 0 : -14;
      pyramidGroup.position.y += (targetPyrY - pyramidGroup.position.y) * Math.min(1, dt * 3.5);
      pyramidGroup.rotation.y = isPyramid ? Math.sin(elapsed * 0.25) * 0.35 : elapsed * 0.08;
      crown.rotation.y = elapsed * 1.4;
      crown.position.y = (PYRAMID_APEX_STEP + 1) * 0.68 + 1.3 + Math.sin(elapsed * 2.2) * 0.22;

      const targetDoorY = isDoor ? 0 : -6;
      doorsGroup.position.y += (targetDoorY - doorsGroup.position.y) * Math.min(1, dt * 4);

      particles.rotation.y = elapsed * 0.025;
      rimLeft.position.x = -10 + Math.sin(elapsed * 0.8) * 2.5;
      rimRight.position.x = 10 + Math.cos(elapsed * 0.7) * 2.5;

      // Sync player pawns
      const activeIds = new Set(cur.players.map((p) => p.playerId));
      for (const [id, pm] of pawns.entries()) {
        if (!activeIds.has(id)) {
          scene.remove(pm.group);
          pawns.delete(id);
        }
      }

      const count = Math.max(1, cur.players.length);
      cur.players.forEach((p, idx) => {
        const pm = ensurePawn(p);
        if (isPyramid) {
          const stepIdx = Math.max(0, Math.min(PYRAMID_APEX_STEP, p.pyramidStep));
          const stepSize = Math.max(1.4, 8.8 - stepIdx * 0.68);
          const angle = (idx / count) * Math.PI * 2 + pyramidGroup.rotation.y * 0.2;
          const r = stepSize * 0.34;
          pm.targetPos.set(
            Math.cos(angle) * r,
            pyramidGroup.position.y + (stepIdx + 1) * 0.68,
            Math.sin(angle) * r,
          );
        } else {
          const arcSpan = Math.min(Math.PI * 0.9, Math.max(0.8, count * 0.35));
          const angle = count === 1 ? 0 : (idx / (count - 1) - 0.5) * arcSpan;
          pm.targetPos.set(Math.sin(angle) * 6.5, 0, Math.cos(angle) * 3.2 - 1.5);
        }
        pm.group.position.lerp(pm.targetPos, Math.min(1, dt * 4.5));
        pm.group.position.y += Math.sin(elapsed * 3.2 + idx) * 0.015;
      });

      // Spawn queued Power Play projectiles (larger meteors with brighter glow!)
      while (pendingNoticesRef.current.length > 0) {
        const n = pendingNoticesRef.current.shift()!;
        const from = pawns.get(n.fromPlayerId)?.group.position.clone() ?? new THREE.Vector3(-5, 2.2, 0);
        const to = pawns.get(n.targetPlayerId)?.group.position.clone() ?? new THREE.Vector3(5, 2.2, 0);
        const color = POWER_PLAY_META[n.powerPlay]?.color || '#facc15';
        const proj = new THREE.Mesh(
          new THREE.IcosahedronGeometry(0.62, 1),
          new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 1.9 }),
        );
        proj.position.copy(from);
        scene.add(proj);
        projectiles.push({ mesh: proj, start: from.add(new THREE.Vector3(0, 1.6, 0)), end: to.add(new THREE.Vector3(0, 1.4, 0)), t: 0 });
      }

      // Trigger emerald-gold spark bursts on dramatic answer reveal!
      while (pendingRevealBurstRef.current > 0) {
        pendingRevealBurstRef.current -= 1;
        const rColors = ['#34d399', '#fde047', '#6ee7b7', '#fbbf24'];
        for (let k = 0; k < 4; k++) {
          spawnBurst(
            new THREE.Vector3((k - 1.5) * 3.2, 4.2 + (k % 2) * 1.4, -1.5),
            rColors[k % rColors.length],
          );
        }
      }

      // Crimson spotlight flash during pile-on showdown!
      if (cur.pileOnTargetId && (cur.phase === 'power_play_reveal' || cur.phase === 'pyramid_power_play_reveal')) {
        rimLeft.color.setHex(0xf43f5e);
        rimRight.color.setHex(0xfbbf24);
        rimLeft.intensity = 42 + Math.sin(elapsed * 16) * 18;
        rimRight.intensity = 40 + Math.cos(elapsed * 16) * 16;
      } else {
        rimLeft.color.setHex(0x818cf8);
        rimRight.color.setHex(0xf472b6);
        rimLeft.intensity = 28;
        rimRight.intensity = 26;
      }

      // Animate projectiles + comet trail sparks
      for (let i = projectiles.length - 1; i >= 0; i--) {
        const pr = projectiles[i];
        pr.t += dt * 1.05;
        if (pr.t >= 1) {
          const mat = pr.mesh.material as THREE.MeshStandardMaterial;
          spawnBurst(pr.end, `#${mat.color.getHexString()}`);
          scene.remove(pr.mesh);
          projectiles.splice(i, 1);
        } else {
          pr.mesh.position.lerpVectors(pr.start, pr.end, pr.t);
          pr.mesh.position.y += Math.sin(pr.t * Math.PI) * 4.4;
          pr.mesh.rotation.x += dt * 8;
          pr.mesh.rotation.y += dt * 8;
          if (Math.random() < 0.65) {
            const mat = pr.mesh.material as THREE.MeshStandardMaterial;
            const spark = new THREE.Mesh(
              new THREE.SphereGeometry(0.11, 5, 5),
              new THREE.MeshBasicMaterial({ color: mat.color.getHex(), transparent: true, opacity: 0.9 }),
            );
            spark.position.copy(pr.mesh.position);
            scene.add(spark);
            bursts.push({
              mesh: spark,
              vel: new THREE.Vector3((Math.random() - 0.5) * 1.5, Math.random() * 1.2, (Math.random() - 0.5) * 1.5),
              life: 0.45,
            });
          }
        }
      }

      // Animate bursts
      for (let i = bursts.length - 1; i >= 0; i--) {
        const b = bursts[i];
        b.life -= dt;
        if (b.life <= 0) {
          scene.remove(b.mesh);
          bursts.splice(i, 1);
        } else {
          b.vel.y -= dt * 7;
          b.mesh.position.addScaledVector(b.vel, dt);
          (b.mesh.material as THREE.MeshBasicMaterial).opacity = Math.max(0, b.life);
        }
      }

      // Victory fireworks
      if (cur.phase === 'victory' && Math.random() < 0.06) {
        const fColors = ['#fde047', '#f472b6', '#38bdf8', '#4ade80'];
        spawnBurst(
          new THREE.Vector3((Math.random() - 0.5) * 10, 6 + Math.random() * 4, -2 + (Math.random() - 0.5) * 4),
          fColors[Math.floor(Math.random() * fColors.length)],
        );
      }

      // Dynamic camera
      if (isPyramid) {
        const leadStep = Math.max(0, ...cur.players.map((p) => p.pyramidStep));
        const targetCamY = 4.2 + leadStep * 0.55;
        const targetCamX = Math.sin(elapsed * 0.22) * (cur.phase === 'victory' ? 8 : 3.5);
        camera.position.lerp(new THREE.Vector3(targetCamX, targetCamY, cur.phase === 'victory' ? 14 : 15.5), Math.min(1, dt * 2));
        camera.lookAt(0, Math.max(2.2, leadStep * 0.6), 0);
      } else {
        camera.position.lerp(new THREE.Vector3(Math.sin(elapsed * 0.16) * 2.2, 5.4, 13.5), Math.min(1, dt * 2));
        camera.lookAt(0, 1.8, -2);
      }

      renderer.render(scene, camera);
    };

    animate();

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('resize', onResize);
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, []);

  return <div ref={containerRef} className="pointer-events-none fixed inset-0 z-0" aria-hidden="true" />;
}
