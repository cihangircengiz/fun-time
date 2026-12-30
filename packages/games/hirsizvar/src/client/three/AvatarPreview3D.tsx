import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import type { AvatarConfig } from '../../shared/types';
import { AvatarBadge } from '../components/AvatarBadge';
import { buildAvatarMesh } from './avatarBuilder';

interface AvatarPreview3DProps {
  avatars: AvatarConfig[];
  height?: number;
  celebrate?: boolean;
  pulseTrigger?: number;
  className?: string;
}

function disposeGroup(group: THREE.Object3D) {
  group.traverse((obj) => {
    if (obj instanceof THREE.Mesh || obj instanceof THREE.Points) {
      obj.geometry.dispose();
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const m of mats) {
        if (!m) continue;
        if ('map' in m && m.map instanceof THREE.Texture) m.map.dispose();
        m.dispose();
      }
    }
  });
}

export function AvatarPreview3D({
  avatars,
  height = 190,
  celebrate = false,
  pulseTrigger = 0,
  className = '',
}: AvatarPreview3DProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const groupRef = useRef<THREE.Group | null>(null);
  const sparklesMatRef = useRef<THREE.PointsMaterial | null>(null);
  const dragAngleRef = useRef(0);
  const pulseStartRef = useRef(-10000);
  const [webglFailed, setWebglFailed] = useState(false);
  const avatarKey = JSON.stringify(avatars);
  const primaryColor = avatars[0]?.color || '#fbbf24';

  useEffect(() => {
    if (pulseTrigger > 0) {
      pulseStartRef.current = performance.now();
    }
  }, [pulseTrigger]);

  useEffect(() => {
    if (sparklesMatRef.current) {
      sparklesMatRef.current.color.set(primaryColor);
    }
  }, [primaryColor]);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const width = Math.max(el.clientWidth, 160);
    const scene = new THREE.Scene();

    const camera = new THREE.PerspectiveCamera(36, width / height, 0.1, 30);
    const isMulti = avatars.length > 1;
    camera.position.set(0, isMulti ? 2.1 : 1.78, isMulti ? Math.min(7.5, 3.6 + avatars.length * 0.9) : 4.95);
    camera.lookAt(0, isMulti ? 0.95 : 1.06, 0);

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

    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(width, height);
    el.appendChild(renderer.domElement);

    const amb = new THREE.AmbientLight(0xe2e8f0, 0.98);
    scene.add(amb);

    const key = new THREE.DirectionalLight(0xfff7ed, 1.4);
    key.position.set(3, 5, 4);
    scene.add(key);

    const rim = new THREE.DirectionalLight(0x93c5fd, 0.78);
    rim.position.set(-4, 3, -3);
    scene.add(rim);

    // Subtle orbiting golden/player-color sparkles
    const sparkleCount = 26;
    const sparklePos = new Float32Array(sparkleCount * 3);
    for (let i = 0; i < sparkleCount; i++) {
      const angle = (i / sparkleCount) * Math.PI * 2;
      const rad = 1.15 + Math.random() * 0.75;
      sparklePos[i * 3] = Math.cos(angle) * rad;
      sparklePos[i * 3 + 1] = 0.2 + Math.random() * 1.9;
      sparklePos[i * 3 + 2] = Math.sin(angle) * rad;
    }
    const sparkleGeo = new THREE.BufferGeometry();
    sparkleGeo.setAttribute('position', new THREE.BufferAttribute(sparklePos, 3));
    const sparkleMat = new THREE.PointsMaterial({
      color: new THREE.Color(primaryColor),
      size: 0.085,
      transparent: true,
      opacity: 0.65,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    sparklesMatRef.current = sparkleMat;
    const sparkles = new THREE.Points(sparkleGeo, sparkleMat);
    scene.add(sparkles);

    const holder = new THREE.Group();
    scene.add(holder);
    groupRef.current = holder;

    let dragging = false;
    let lastX = 0;
    const onPointerDown = (e: PointerEvent) => {
      dragging = true;
      lastX = e.clientX;
    };
    const onPointerMove = (e: PointerEvent) => {
      if (!dragging) return;
      const dx = e.clientX - lastX;
      lastX = e.clientX;
      dragAngleRef.current += dx * 0.014;
    };
    const onPointerUp = () => {
      dragging = false;
    };

    const dom = renderer.domElement;
    dom.style.touchAction = 'pan-y';
    dom.style.cursor = 'grab';
    dom.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);

    const handleResize = () => {
      const w = Math.max(el.clientWidth, 160);
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      camera.aspect = w / height;
      camera.updateProjectionMatrix();
      renderer.setSize(w, height);
    };
    window.addEventListener('resize', handleResize);

    let animId = 0;
    const clockStart = performance.now();
    const tick = () => {
      animId = requestAnimationFrame(tick);
      const now = performance.now();
      const t = (now - clockStart) / 1000;
      const pulseElapsed = (now - pulseStartRef.current) / 1000;
      const isPulsing = pulseElapsed >= 0 && pulseElapsed < 0.65;
      const pulseP = isPulsing ? pulseElapsed / 0.65 : 0;

      if (!dragging) {
        dragAngleRef.current += isPulsing ? 0.045 : 0.008;
      }
      holder.rotation.y = dragAngleRef.current + (isPulsing ? Math.sin(pulseP * Math.PI) * 0.85 : 0);

      sparkles.rotation.y = -t * 0.28;
      sparkles.position.y = Math.sin(t * 1.4) * 0.08;
      sparkleMat.opacity = isPulsing ? 0.95 : 0.55 + Math.sin(t * 2.5) * 0.18;

      holder.children.forEach((child, idx) => {
        const body = child.userData?.bodyGroup as THREE.Group | undefined;
        if (!body) return;
        if (celebrate) {
          body.position.y = Math.abs(Math.sin(t * 4.5 + idx * 1.1)) * 0.34;
          body.rotation.z = Math.sin(t * 5.2 + idx) * 0.09;
        } else if (isPulsing) {
          body.position.y = Math.sin(pulseP * Math.PI) * 0.32;
          body.rotation.z = Math.sin(pulseP * Math.PI * 2) * 0.1;
        } else {
          body.position.y = Math.sin(t * 2.2 + idx) * 0.04;
          body.rotation.z = Math.sin(t * 1.4 + idx) * 0.025;
        }
      });

      renderer.render(scene, camera);
    };
    tick();

    return () => {
      cancelAnimationFrame(animId);
      dom.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('resize', handleResize);
      disposeGroup(holder);
      sparkleGeo.dispose();
      sparkleMat.dispose();
      sparklesMatRef.current = null;
      renderer.dispose();
      if (dom.parentElement) dom.parentElement.removeChild(dom);
      groupRef.current = null;
    };
  }, [height, celebrate, avatars.length]);

  useEffect(() => {
    const holder = groupRef.current;
    if (!holder) return;

    while (holder.children.length > 0) {
      const child = holder.children[0];
      holder.remove(child);
      disposeGroup(child);
    }

    const parsed = JSON.parse(avatarKey) as AvatarConfig[];
    const spacing = parsed.length > 3 ? 1.45 : 1.75;
    const totalWidth = (parsed.length - 1) * spacing;
    parsed.forEach((cfg, idx) => {
      const mesh = buildAvatarMesh(cfg);
      mesh.position.x = idx * spacing - totalWidth / 2;
      if (parsed.length > 1) {
        mesh.scale.setScalar(parsed.length > 3 ? 0.85 : 0.95);
      }
      holder.add(mesh);
    });
  }, [avatarKey]);

  if (webglFailed && avatars[0]) {
    return (
      <div
        style={{ height }}
        className={`relative flex w-full select-none items-center justify-center overflow-hidden rounded-2xl ${className}`}
      >
        <AvatarBadge avatar={avatars[0]} size={Math.min(120, height - 24)} />
      </div>
    );
  }

  return (
    <div
      ref={containerRef}
      style={{ height }}
      className={`relative w-full select-none overflow-hidden rounded-2xl ${className}`}
    />
  );
}
