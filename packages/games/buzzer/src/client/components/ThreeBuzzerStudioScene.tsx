import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import type { BuzzerPack } from '../../shared/types';

interface ThreeBuzzerStudioSceneProps {
  pack: BuzzerPack;
}

const PACK_ACCENT: Record<BuzzerPack, string> = {
  mixed: '#f59e0b',
  tr_pop: '#06b6d4',
  yesilcam_tr_film: '#eab308',
  magazin_tv: '#ec4899',
  tr_diziler: '#8b5cf6',
  custom: '#10b981',
  music: '#06b6d4',
  film: '#eab308',
};

const EQ_COLORS = [
  0x06b6d4,
  0x38bdf8,
  0x818cf8,
  0xa855f7,
  0xec4899,
  0xf43f5e,
  0xf59e0b,
  0xfacc15,
];

function disposeSceneTree(root: THREE.Object3D) {
  root.traverse((obj) => {
    if (obj instanceof THREE.Mesh || obj instanceof THREE.Points || obj instanceof THREE.Line) {
      obj.geometry?.dispose();
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const m of mats) {
        if (!m) continue;
        m.dispose();
      }
    }
  });
}

export function ThreeBuzzerStudioScene({ pack }: ThreeBuzzerStudioSceneProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const targetAccentRef = useRef(new THREE.Color(PACK_ACCENT[pack] || '#f59e0b'));
  const [webglFailed, setWebglFailed] = useState(false);

  useEffect(() => {
    targetAccentRef.current.set(PACK_ACCENT[pack] || '#f59e0b');
  }, [pack]);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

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

    const width = Math.max(el.clientWidth, 320);
    const height = Math.max(el.clientHeight, 240);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(width, height);
    renderer.setClearColor(0x000000, 0);
    el.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.fog = new THREE.FogExp2(0x090b1d, 0.036);

    const camera = new THREE.PerspectiveCamera(40, width / height, 0.1, 80);
    camera.position.set(0, 2.55, 8.6);
    camera.lookAt(0, -0.35, 0);

    // Studio lighting
    scene.add(new THREE.AmbientLight(0xdbeafe, 0.85));

    const keyLight = new THREE.DirectionalLight(0xfff7ed, 1.5);
    keyLight.position.set(4, 9, 6);
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0x38bdf8, 1.0);
    rimLight.position.set(-6, 5, -4);
    scene.add(rimLight);

    const orbitLightA = new THREE.PointLight(0xf59e0b, 3.8, 22);
    orbitLightA.position.set(-4.2, 3.0, 2.8);
    scene.add(orbitLightA);

    const orbitLightB = new THREE.PointLight(0x8b5cf6, 3.2, 22);
    orbitLightB.position.set(4.2, 3.0, 2.4);
    scene.add(orbitLightB);

    // Studio floor apron
    const floor = new THREE.Mesh(
      new THREE.CircleGeometry(14, 56),
      new THREE.MeshBasicMaterial({ color: 0x0b1026, transparent: true, opacity: 0.55 }),
    );
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = -0.36;
    scene.add(floor);

    // Illuminated metallic turntable stage
    const stageGroup = new THREE.Group();
    stageGroup.position.y = -0.18;
    scene.add(stageGroup);

    const disc = new THREE.Mesh(
      new THREE.CylinderGeometry(3.6, 4.05, 0.34, 56),
      new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.25, metalness: 0.78 }),
    );
    stageGroup.add(disc);

    const inlay = new THREE.Mesh(
      new THREE.CylinderGeometry(3.32, 3.32, 0.05, 56),
      new THREE.MeshStandardMaterial({
        color: 0x1e1b4b,
        emissive: 0x312e81,
        emissiveIntensity: 0.35,
        roughness: 0.3,
        metalness: 0.55,
      }),
    );
    inlay.position.y = 0.16;
    stageGroup.add(inlay);

    const innerRingMat = new THREE.MeshStandardMaterial({
      color: 0xfde047,
      emissive: 0xf59e0b,
      emissiveIntensity: 1.25,
      roughness: 0.2,
      metalness: 0.7,
    });
    const innerRing = new THREE.Mesh(new THREE.TorusGeometry(2.3, 0.048, 12, 64), innerRingMat);
    innerRing.rotation.x = Math.PI / 2;
    innerRing.position.y = 0.19;
    stageGroup.add(innerRing);

    const outerRingMat = new THREE.MeshStandardMaterial({
      color: 0xf59e0b,
      emissive: 0xf59e0b,
      emissiveIntensity: 1.65,
      roughness: 0.18,
      metalness: 0.6,
    });
    const outerRing = new THREE.Mesh(new THREE.TorusGeometry(3.64, 0.075, 14, 72), outerRingMat);
    outerRing.rotation.x = Math.PI / 2;
    outerRing.position.y = 0.15;
    stageGroup.add(outerRing);

    // Central Chrome Podium + Sculpted Glossy Red/Gold Game-Show Buzzer Button
    const podiumGroup = new THREE.Group();
    podiumGroup.position.set(0, 0.02, 0.35);
    scene.add(podiumGroup);

    const chromeMat = new THREE.MeshStandardMaterial({
      color: 0xe2e8f0,
      metalness: 0.9,
      roughness: 0.18,
    });
    const podiumBase = new THREE.Mesh(new THREE.CylinderGeometry(0.92, 1.15, 0.28, 36), chromeMat);
    podiumBase.position.y = 0.14;
    podiumGroup.add(podiumBase);

    const podiumStem = new THREE.Mesh(
      new THREE.CylinderGeometry(0.46, 0.68, 1.12, 32),
      new THREE.MeshStandardMaterial({ color: 0x1e293b, metalness: 0.65, roughness: 0.28 }),
    );
    podiumStem.position.y = 0.82;
    podiumGroup.add(podiumStem);

    const podiumCollar = new THREE.Mesh(new THREE.TorusGeometry(0.56, 0.04, 10, 40), outerRingMat);
    podiumCollar.rotation.x = Math.PI / 2;
    podiumCollar.position.y = 1.28;
    podiumGroup.add(podiumCollar);

    const socketRim = new THREE.Mesh(new THREE.CylinderGeometry(1.06, 0.96, 0.22, 40), chromeMat);
    socketRim.position.y = 1.44;
    podiumGroup.add(socketRim);

    const buzzerRingMat = new THREE.MeshStandardMaterial({
      color: 0xfef08a,
      emissive: 0xf59e0b,
      emissiveIntensity: 1.45,
      metalness: 0.8,
      roughness: 0.2,
    });
    const buzzerRing = new THREE.Mesh(new THREE.TorusGeometry(0.96, 0.055, 12, 48), buzzerRingMat);
    buzzerRing.rotation.x = Math.PI / 2;
    buzzerRing.position.y = 1.56;
    podiumGroup.add(buzzerRing);

    const domeMat = new THREE.MeshStandardMaterial({
      color: 0xef4444,
      emissive: 0xdc2626,
      emissiveIntensity: 0.85,
      roughness: 0.16,
      metalness: 0.25,
    });
    const dome = new THREE.Mesh(
      new THREE.SphereGeometry(0.84, 36, 20, 0, Math.PI * 2, 0, Math.PI * 0.52),
      domeMat,
    );
    dome.scale.set(1, 0.58, 1);
    dome.position.y = 1.52;
    podiumGroup.add(dome);

    const haloMat = new THREE.MeshBasicMaterial({
      color: 0xfde047,
      transparent: true,
      opacity: 0.65,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const halo = new THREE.Mesh(new THREE.TorusGeometry(1.32, 0.032, 10, 56), haloMat);
    halo.position.y = 1.72;
    halo.rotation.x = Math.PI / 2.25;
    podiumGroup.add(halo);

    // 16 Animated 3D Neon Spectrum Equalizer Pillars in curved semicircle behind podium
    const eqCount = 16;
    const eqPillars: Array<{ mesh: THREE.Mesh; phase: number; speed: number; baseH: number }> = [];
    const pillarGeo = new THREE.BoxGeometry(0.36, 1, 0.28);
    for (let i = 0; i < eqCount; i++) {
      const frac = i / (eqCount - 1) - 0.5;
      const angle = frac * Math.PI * 0.88;
      const rad = 4.65;
      const col = EQ_COLORS[i % EQ_COLORS.length];
      const mat = new THREE.MeshStandardMaterial({
        color: col,
        emissive: col,
        emissiveIntensity: 0.9,
        roughness: 0.25,
        metalness: 0.45,
      });
      const mesh = new THREE.Mesh(pillarGeo, mat);
      mesh.position.set(Math.sin(angle) * rad, 0.9, -Math.cos(angle) * rad + 0.9);
      mesh.rotation.y = -angle;
      scene.add(mesh);
      eqPillars.push({
        mesh,
        phase: i * 0.65,
        speed: 2.1 + (i % 4) * 0.45,
        baseH: 1.05 + (1 - Math.abs(frac) * 1.3) * 0.85,
      });
    }

    // ~180 Twinkling Studio Bokeh Dust Particles
    const dustCount = 180;
    const dustPos = new Float32Array(dustCount * 3);
    const dustCol = new Float32Array(dustCount * 3);
    const dustSpd = new Float32Array(dustCount);
    const dustPalette = [
      new THREE.Color('#fef08a'),
      new THREE.Color('#38bdf8'),
      new THREE.Color('#f472b6'),
      new THREE.Color('#c084fc'),
    ];
    for (let i = 0; i < dustCount; i++) {
      dustPos[i * 3] = (Math.random() - 0.5) * 20;
      dustPos[i * 3 + 1] = Math.random() * 10 - 0.8;
      dustPos[i * 3 + 2] = -10 + Math.random() * 14;
      dustSpd[i] = 0.06 + Math.random() * 0.18;
      const c = dustPalette[i % dustPalette.length];
      dustCol[i * 3] = c.r;
      dustCol[i * 3 + 1] = c.g;
      dustCol[i * 3 + 2] = c.b;
    }
    const dustGeo = new THREE.BufferGeometry();
    dustGeo.setAttribute('position', new THREE.BufferAttribute(dustPos, 3));
    dustGeo.setAttribute('color', new THREE.BufferAttribute(dustCol, 3));
    const dustMat = new THREE.PointsMaterial({
      size: 0.13,
      vertexColors: true,
      transparent: true,
      opacity: 0.72,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const dust = new THREE.Points(dustGeo, dustMat);
    scene.add(dust);

    const onResize = () => {
      const w = Math.max(el.clientWidth, 320);
      const h = Math.max(el.clientHeight, 240);
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    window.addEventListener('resize', onResize);

    const onContextLost = (e: Event) => {
      e.preventDefault();
      setWebglFailed(true);
    };
    renderer.domElement.addEventListener('webglcontextlost', onContextLost);

    const currentAccent = new THREE.Color(PACK_ACCENT[pack] || '#f59e0b');
    let rafId = 0;
    const t0 = performance.now();

    const tick = (now: number) => {
      rafId = requestAnimationFrame(tick);
      const t = (now - t0) / 1000;

      currentAccent.lerp(targetAccentRef.current, 0.07);
      outerRingMat.color.copy(currentAccent);
      outerRingMat.emissive.copy(currentAccent);
      orbitLightA.color.copy(currentAccent);
      haloMat.color.copy(currentAccent);

      orbitLightA.position.set(Math.cos(t * 0.55) * 4.6, 2.8 + Math.sin(t * 1.1) * 0.5, Math.sin(t * 0.55) * 3.8);
      orbitLightB.position.set(Math.cos(t * 0.42 + Math.PI) * 4.8, 3.1 + Math.cos(t * 0.85) * 0.4, Math.sin(t * 0.42 + Math.PI) * 3.6);

      stageGroup.rotation.y = t * 0.16;

      // Subtle buzzer dome pulse + halo rotation
      const pulse = 0.5 + Math.sin(t * 3.0) * 0.5;
      domeMat.emissiveIntensity = 0.65 + pulse * 0.7;
      dome.position.y = 1.52 - Math.pow(pulse, 6) * 0.08;
      halo.rotation.z = t * 0.7;
      halo.rotation.y = Math.sin(t * 0.45) * 0.3;
      halo.scale.setScalar(1 + pulse * 0.07);

      // Animated 3D spectrum equalizer bars
      for (const bar of eqPillars) {
        const wave = 0.5 + 0.5 * Math.sin(t * bar.speed + bar.phase);
        const h = bar.baseH + wave * 2.15;
        bar.mesh.scale.y = h;
        bar.mesh.position.y = -0.1 + h * 0.5;
      }

      // Drifting bokeh dust
      const attr = dustGeo.attributes.position as THREE.BufferAttribute;
      const arr = attr.array as Float32Array;
      for (let i = 0; i < dustCount; i++) {
        arr[i * 3 + 1] += dustSpd[i] * 0.015;
        if (arr[i * 3 + 1] > 9.5) arr[i * 3 + 1] = -0.8;
      }
      attr.needsUpdate = true;

      camera.position.x = Math.sin(t * 0.25) * 0.32;
      camera.lookAt(0, -0.35, 0);

      renderer.render(scene, camera);
    };
    rafId = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('resize', onResize);
      renderer.domElement.removeEventListener('webglcontextlost', onContextLost);
      disposeSceneTree(scene);
      renderer.dispose();
      if (renderer.domElement.parentElement) {
        renderer.domElement.parentElement.removeChild(renderer.domElement);
      }
    };
  }, []);

  if (webglFailed) {
    return (
      <div
        data-testid="buzzer-studio-3d"
        data-webgl="false"
        style={{
          position: 'fixed',
          inset: 0,
          background:
            'radial-gradient(ellipse 65% 45% at 50% 30%, rgba(139, 92, 246, 0.3), transparent 70%), linear-gradient(160deg, #070b1a 0%, #111535 100%)',
        }}
        aria-hidden="true"
      />
    );
  }

  return (
    <div
      ref={containerRef}
      data-testid="buzzer-studio-3d"
      data-webgl="true"
      className="bz-studio-canvas"
      aria-hidden="true"
    />
  );
}
