import * as THREE from 'three';
import type { AvatarConfig } from '../../shared/types';

function makeMat(color: THREE.ColorRepresentation, roughness = 0.65, metalness = 0.08) {
  return new THREE.MeshStandardMaterial({
    color,
    roughness,
    metalness,
  });
}

function makeEmissiveMat(
  color: THREE.ColorRepresentation,
  emissive: THREE.ColorRepresentation,
  intensity = 0.75,
  roughness = 0.35,
  metalness = 0.2,
) {
  return new THREE.MeshStandardMaterial({
    color,
    emissive,
    emissiveIntensity: intensity,
    roughness,
    metalness,
  });
}

function addEyes(
  headGroup: THREE.Group,
  y: number,
  z: number,
  spread = 0.14,
  scale = 1,
) {
  const eyeMat = makeMat(0x0f172a, 0.2, 0.25);
  const shineMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const eyeGeo = new THREE.SphereGeometry(0.048 * scale, 10, 10);
  const shineGeo = new THREE.SphereGeometry(0.018 * scale, 6, 6);

  for (const dir of [-1, 1]) {
    const eye = new THREE.Mesh(eyeGeo, eyeMat);
    eye.position.set(dir * spread, y, z);
    headGroup.add(eye);

    const shine = new THREE.Mesh(shineGeo, shineMat);
    shine.position.set(dir * spread + 0.014 * scale, y + 0.017 * scale, z + 0.036 * scale);
    headGroup.add(shine);
  }
}

function createHeartGeometry(scale = 0.09, depth = 0.04): THREE.ExtrudeGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(0, -0.55 * scale);
  shape.bezierCurveTo(0.85 * scale, -0.05 * scale, 1.0 * scale, 0.8 * scale, 0.45 * scale, 0.9 * scale);
  shape.bezierCurveTo(0.15 * scale, 0.95 * scale, 0, 0.65 * scale, 0, 0.45 * scale);
  shape.bezierCurveTo(0, 0.65 * scale, -0.15 * scale, 0.95 * scale, -0.45 * scale, 0.9 * scale);
  shape.bezierCurveTo(-1.0 * scale, 0.8 * scale, -0.85 * scale, -0.05 * scale, 0, -0.55 * scale);

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: true,
    bevelThickness: depth * 0.25,
    bevelSize: scale * 0.08,
    bevelSegments: 2,
  });
  geo.center();
  return geo;
}

function createPhotoFaceTexture(dataUrl: string, fallbackColor: string): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = fallbackColor;
  ctx.beginPath();
  ctx.arc(size / 2, size / 2, size / 2, 0, Math.PI * 2);
  ctx.fill();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;

  const img = new Image();
  img.onload = () => {
    ctx.save();
    ctx.clearRect(0, 0, size, size);
    ctx.beginPath();
    ctx.arc(size / 2, size / 2, size / 2, 0, Math.PI * 2);
    ctx.clip();
    const sw = img.naturalWidth || size;
    const sh = img.naturalHeight || size;
    const side = Math.min(sw, sh);
    const sx = (sw - side) / 2;
    const sy = (sh - side) / 2;
    ctx.drawImage(img, sx, sy, side, side, 0, 0, size, size);
    ctx.restore();
    tex.needsUpdate = true;
  };
  img.src = dataUrl;
  return tex;
}

export function buildAvatarMesh(config: AvatarConfig): THREE.Group {
  const root = new THREE.Group();
  const primary = makeMat(config.color, 0.52, 0.12);
  const whiteMat = makeMat(0xf8fafc, 0.72, 0.02);
  const darkMat = makeMat(0x0f172a, 0.42, 0.18);
  const goldMat = new THREE.MeshStandardMaterial({
    color: 0xfbbf24,
    emissive: 0xd97706,
    emissiveIntensity: 0.35,
    roughness: 0.25,
    metalness: 0.78,
  });

  // Ground pedestal disc + glowing rim ring matching player color
  const basePlate = new THREE.Mesh(
    new THREE.CylinderGeometry(0.72, 0.8, 0.14, 28),
    makeMat(0x1e293b, 0.45, 0.32),
  );
  basePlate.position.y = 0.07;
  root.add(basePlate);

  const rimRing = new THREE.Mesh(
    new THREE.TorusGeometry(0.74, 0.036, 10, 36),
    makeEmissiveMat(config.color, config.color, 0.55, 0.3, 0.35),
  );
  rimRing.position.y = 0.13;
  rimRing.rotation.x = Math.PI / 2;
  root.add(rimRing);

  let headY = 1.34;
  let headZ = 0;
  let headRadius = 0.34;
  let eyeY = 1.39;
  let eyeZ = 0.3;
  let eyeSpread = 0.13;
  let eyeScale = 1;
  let hatBaseY = 1.6;
  let neckY = 1.06;
  let neckRadius = 0.28;
  let frontZ = 0.33;

  const bodyGroup = new THREE.Group();
  root.add(bodyGroup);
  const hasClosedHat = ['noel', 'bere', 'silindir', 'korsan', 'buyucu'].includes(config.hat);
  const hasPhoto = Boolean(config.photoDataUrl);

  if (hasPhoto && config.photoDataUrl) {
    // 3D Bobblehead Party Figure with player's photo medallion
    const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.32, 0.42, 10, 14), primary);
    torso.position.y = 0.6;
    bodyGroup.add(torso);

    const belt = new THREE.Mesh(new THREE.CylinderGeometry(0.33, 0.34, 0.1, 18), darkMat);
    belt.position.y = 0.48;
    bodyGroup.add(belt);
    const buckle = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.12, 0.08), goldMat);
    buckle.position.set(0, 0.48, 0.32);
    bodyGroup.add(buckle);

    for (const dir of [-1, 1]) {
      const arm = new THREE.Mesh(new THREE.CapsuleGeometry(0.08, 0.22, 6, 8), primary);
      arm.position.set(dir * 0.4, 0.66, 0.02);
      arm.rotation.z = dir * 0.42;
      bodyGroup.add(arm);

      const hand = new THREE.Mesh(new THREE.SphereGeometry(0.082, 10, 10), whiteMat);
      hand.position.set(dir * 0.48, 0.52, 0.04);
      bodyGroup.add(hand);
    }

    const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.14, 0.2, 12), makeMat(0xfcd5b5, 0.65));
    neck.position.y = 0.96;
    bodyGroup.add(neck);

    headY = 1.44;
    headRadius = 0.45;
    hatBaseY = headY + headRadius * 0.88;
    neckY = 0.98;
    neckRadius = 0.27;
    frontZ = 0.22;

    const headBacking = new THREE.Mesh(
      new THREE.CylinderGeometry(headRadius, headRadius, 0.2, 32),
      primary,
    );
    headBacking.rotation.x = Math.PI / 2;
    headBacking.position.y = headY;
    bodyGroup.add(headBacking);

    const headRim = new THREE.Mesh(
      new THREE.TorusGeometry(headRadius, 0.045, 10, 32),
      goldMat,
    );
    headRim.position.y = headY;
    bodyGroup.add(headRim);

    const faceTex = createPhotoFaceTexture(config.photoDataUrl, config.color);
    const faceMat = new THREE.MeshBasicMaterial({ map: faceTex });

    const frontFace = new THREE.Mesh(new THREE.CircleGeometry(headRadius * 0.94, 32), faceMat);
    frontFace.position.set(0, headY, 0.105);
    bodyGroup.add(frontFace);

    const backFace = new THREE.Mesh(new THREE.CircleGeometry(headRadius * 0.94, 32), faceMat);
    backFace.rotation.y = Math.PI;
    backFace.position.set(0, headY, -0.105);
    bodyGroup.add(backFace);
  } else if (config.base === 'kardan_adam') {
    const bottom = new THREE.Mesh(new THREE.SphereGeometry(0.5, 18, 16), whiteMat);
    bottom.position.y = 0.55;
    bodyGroup.add(bottom);

    const middle = new THREE.Mesh(new THREE.SphereGeometry(0.36, 18, 16), whiteMat);
    middle.position.y = 1.1;
    bodyGroup.add(middle);

    const btnMat = makeMat(0x1e293b, 0.4);
    for (let i = 0; i < 2; i++) {
      const btn = new THREE.Mesh(new THREE.SphereGeometry(0.045, 8, 8), btnMat);
      btn.position.set(0, 1.0 + i * 0.17, 0.34);
      bodyGroup.add(btn);
    }

    headY = 1.62;
    headRadius = 0.3;
    const head = new THREE.Mesh(new THREE.SphereGeometry(headRadius, 18, 16), whiteMat);
    head.position.y = headY;
    bodyGroup.add(head);

    const carrot = new THREE.Mesh(
      new THREE.ConeGeometry(0.06, 0.32, 10),
      makeMat(0xf97316, 0.5),
    );
    carrot.position.set(0, headY - 0.02, headRadius + 0.12);
    carrot.rotation.x = Math.PI / 2;
    bodyGroup.add(carrot);

    const collar = new THREE.Mesh(new THREE.TorusGeometry(0.28, 0.075, 10, 20), primary);
    collar.position.y = 1.34;
    collar.rotation.x = Math.PI / 2;
    bodyGroup.add(collar);

    eyeY = headY + 0.05;
    eyeZ = headRadius * 0.88;
    eyeSpread = headRadius * 0.36;
    hatBaseY = headY + headRadius * 0.76;
    neckY = 1.33;
    neckRadius = 0.27;
    frontZ = headRadius * 0.96;
  } else if (config.base === 'penguen') {
    const body = new THREE.Mesh(new THREE.SphereGeometry(0.46, 18, 16), makeMat(0x1e293b, 0.5));
    body.scale.set(0.95, 1.18, 0.9);
    body.position.y = 0.68;
    bodyGroup.add(body);

    const belly = new THREE.Mesh(new THREE.SphereGeometry(0.36, 16, 16), whiteMat);
    belly.scale.set(0.85, 1.0, 0.5);
    belly.position.set(0, 0.66, 0.28);
    bodyGroup.add(belly);

    const sweater = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.45, 0.34, 18), primary);
    sweater.position.y = 0.55;
    bodyGroup.add(sweater);

    for (const dir of [-1, 1]) {
      const flipper = new THREE.Mesh(
        new THREE.CapsuleGeometry(0.08, 0.32, 6, 8),
        makeMat(0x1e293b, 0.5),
      );
      flipper.position.set(dir * 0.46, 0.72, 0.02);
      flipper.rotation.z = dir * 0.4;
      bodyGroup.add(flipper);
    }

    headY = 1.36;
    headRadius = 0.34;
    const head = new THREE.Mesh(new THREE.SphereGeometry(headRadius, 18, 16), makeMat(0x1e293b, 0.5));
    head.position.y = headY;
    bodyGroup.add(head);

    const face = new THREE.Mesh(new THREE.SphereGeometry(0.27, 14, 14), whiteMat);
    face.position.set(0, headY - 0.02, 0.14);
    bodyGroup.add(face);

    const beak = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.22, 6), makeMat(0xf59e0b, 0.45));
    beak.position.set(0, headY - 0.05, headRadius + 0.09);
    beak.rotation.x = Math.PI / 2;
    bodyGroup.add(beak);

    eyeY = headY + 0.05;
    eyeZ = 0.34;
    eyeSpread = 0.12;
    hatBaseY = headY + headRadius * 0.76;
    neckY = headY - headRadius * 0.78;
    neckRadius = headRadius * 0.82;
    frontZ = headRadius * 1.05;
  } else if (config.base === 'geyik') {
    const furMat = makeMat(0x8d5524, 0.75);
    const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.32, 0.45, 10, 14), primary);
    torso.position.y = 0.65;
    bodyGroup.add(torso);

    headY = 1.34;
    headRadius = 0.34;
    const head = new THREE.Mesh(new THREE.SphereGeometry(headRadius, 18, 16), furMat);
    head.position.y = headY;
    bodyGroup.add(head);

    const snout = new THREE.Mesh(new THREE.SphereGeometry(0.18, 14, 12), makeMat(0xc68642, 0.7));
    snout.scale.set(1.15, 0.85, 1);
    snout.position.set(0, headY - 0.08, 0.28);
    bodyGroup.add(snout);

    const nose = new THREE.Mesh(
      new THREE.SphereGeometry(0.075, 12, 12),
      makeEmissiveMat(0xef4444, 0xdc2626, 0.65, 0.35),
    );
    nose.position.set(0, headY - 0.05, 0.44);
    bodyGroup.add(nose);

    for (const dir of [-1, 1]) {
      const ear = new THREE.Mesh(new THREE.SphereGeometry(0.11, 10, 10), furMat);
      ear.scale.set(0.6, 1.3, 0.4);
      ear.position.set(dir * 0.34, headY + 0.12, -0.02);
      ear.rotation.z = -dir * 0.75;
      bodyGroup.add(ear);
    }

    eyeY = headY + 0.05;
    eyeZ = headRadius * 0.88;
    eyeSpread = headRadius * 0.36;
    hatBaseY = headY + headRadius * 0.76;
    neckY = headY - headRadius * 0.78;
    neckRadius = headRadius * 0.82;
    frontZ = headRadius * 0.96;
  } else if (config.base === 'elf') {
    const skinMat = makeMat(0xfcd5b5, 0.65);
    const tunic = new THREE.Mesh(new THREE.ConeGeometry(0.46, 0.92, 16), primary);
    tunic.position.y = 0.62;
    bodyGroup.add(tunic);

    const belt = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.35, 0.12, 16), makeMat(0x1f2937, 0.5));
    belt.position.y = 0.52;
    bodyGroup.add(belt);
    const buckle = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.14, 0.08), goldMat);
    buckle.position.set(0, 0.52, 0.32);
    bodyGroup.add(buckle);

    headY = 1.35;
    headRadius = 0.34;
    const head = new THREE.Mesh(new THREE.SphereGeometry(headRadius, 18, 16), skinMat);
    head.position.y = headY;
    bodyGroup.add(head);

    for (const dir of [-1, 1]) {
      const ear = new THREE.Mesh(new THREE.ConeGeometry(0.08, 0.3, 8), skinMat);
      ear.position.set(dir * 0.38, headY + 0.04, -0.02);
      ear.rotation.z = -dir * 1.25;
      bodyGroup.add(ear);
    }

    eyeY = headY + 0.05;
    eyeZ = headRadius * 0.88;
    eyeSpread = headRadius * 0.36;
    hatBaseY = headY + headRadius * 0.76;
    neckY = headY - headRadius * 0.78;
    neckRadius = headRadius * 0.82;
    frontZ = headRadius * 0.96;
  } else if (config.base === 'kedi') {
    const furMat = makeMat(0xe2e8f0, 0.72);
    const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.33, 0.42, 10, 14), primary);
    torso.position.y = 0.64;
    bodyGroup.add(torso);

    headY = 1.33;
    headRadius = 0.35;
    const head = new THREE.Mesh(new THREE.SphereGeometry(headRadius, 18, 16), furMat);
    head.position.y = headY;
    bodyGroup.add(head);

    for (const dir of [-1, 1]) {
      const ear = new THREE.Mesh(new THREE.ConeGeometry(0.12, 0.28, 6), furMat);
      ear.position.set(dir * (hasClosedHat ? 0.29 : 0.23), headY + (hasClosedHat ? 0.22 : 0.3), 0);
      ear.rotation.z = -dir * (hasClosedHat ? 0.56 : 0.25);
      bodyGroup.add(ear);
    }
    const pinkNose = new THREE.Mesh(new THREE.SphereGeometry(0.05, 8, 8), makeMat(0xf472b6, 0.4));
    pinkNose.position.set(0, headY - 0.06, headRadius + 0.02);
    bodyGroup.add(pinkNose);

    eyeY = headY + 0.05;
    eyeZ = headRadius * 0.88;
    eyeSpread = headRadius * 0.36;
    hatBaseY = headY + headRadius * 0.76;
    neckY = headY - headRadius * 0.78;
    neckRadius = headRadius * 0.82;
    frontZ = headRadius * 0.96;
  } else if (config.base === 'tilki') {
    const orangeMat = makeMat(0xea580c, 0.68);
    const creamMat = makeMat(0xfef3c7, 0.74);

    const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.32, 0.42, 10, 14), primary);
    torso.position.y = 0.64;
    bodyGroup.add(torso);

    const chest = new THREE.Mesh(new THREE.SphereGeometry(0.24, 12, 12), creamMat);
    chest.scale.set(0.82, 1.05, 0.45);
    chest.position.set(0, 0.85, 0.24);
    bodyGroup.add(chest);

    // Bushy fox tail behind with white tip
    const tail = new THREE.Mesh(new THREE.CapsuleGeometry(0.14, 0.42, 8, 12), orangeMat);
    tail.position.set(0.18, 0.56, -0.44);
    tail.rotation.set(-0.95, 0, -0.35);
    bodyGroup.add(tail);

    const tailTip = new THREE.Mesh(new THREE.SphereGeometry(0.135, 10, 10), whiteMat);
    tailTip.position.set(0.32, 0.72, -0.68);
    bodyGroup.add(tailTip);

    headY = 1.34;
    headRadius = 0.34;
    const head = new THREE.Mesh(new THREE.SphereGeometry(headRadius, 18, 16), orangeMat);
    head.scale.set(1.08, 0.96, 0.96);
    head.position.y = headY;
    bodyGroup.add(head);

    // Cream cheek tufts
    for (const dir of [-1, 1]) {
      const cheek = new THREE.Mesh(new THREE.SphereGeometry(0.16, 12, 10), creamMat);
      cheek.scale.set(1.1, 0.68, 0.65);
      cheek.position.set(dir * 0.2, headY - 0.1, 0.2);
      bodyGroup.add(cheek);

      const ear = new THREE.Mesh(new THREE.ConeGeometry(0.13, 0.34, 6), orangeMat);
      ear.position.set(dir * (hasClosedHat ? 0.3 : 0.24), headY + (hasClosedHat ? 0.23 : 0.31), -0.02);
      ear.rotation.z = -dir * (hasClosedHat ? 0.56 : 0.28);
      bodyGroup.add(ear);

      const earTip = new THREE.Mesh(new THREE.ConeGeometry(0.068, 0.16, 6), darkMat);
      earTip.position.set(dir * (hasClosedHat ? 0.36 : 0.27), headY + (hasClosedHat ? 0.32 : 0.42), -0.02);
      earTip.rotation.z = -dir * (hasClosedHat ? 0.56 : 0.28);
      bodyGroup.add(earTip);
    }

    const snout = new THREE.Mesh(new THREE.ConeGeometry(0.14, 0.28, 10), creamMat);
    snout.position.set(0, headY - 0.08, 0.35);
    snout.rotation.x = Math.PI / 2;
    bodyGroup.add(snout);

    const nose = new THREE.Mesh(new THREE.SphereGeometry(0.048, 8, 8), darkMat);
    nose.position.set(0, headY - 0.07, 0.49);
    bodyGroup.add(nose);

    eyeY = headY + 0.05;
    eyeZ = 0.3;
    eyeSpread = 0.13;
    hatBaseY = headY + 0.25;
    neckY = headY - 0.27;
    neckRadius = 0.28;
    frontZ = 0.34;
  } else if (config.base === 'panda') {
    const blackFur = makeMat(0x111827, 0.68);
    const torso = new THREE.Mesh(new THREE.SphereGeometry(0.42, 18, 16), whiteMat);
    torso.scale.set(1.0, 1.12, 0.92);
    torso.position.y = 0.66;
    bodyGroup.add(torso);

    // Primary color sweater vest band (scaled to wrap cleanly around torso with zero z-fighting)
    const vest = new THREE.Mesh(new THREE.CylinderGeometry(0.435, 0.448, 0.34, 24), primary);
    vest.scale.set(1.0, 1.0, 0.92);
    vest.position.y = 0.62;
    bodyGroup.add(vest);

    // Iconic black panda shoulders/arms
    for (const dir of [-1, 1]) {
      const arm = new THREE.Mesh(new THREE.CapsuleGeometry(0.1, 0.28, 6, 8), blackFur);
      arm.position.set(dir * 0.42, 0.72, 0.04);
      arm.rotation.z = dir * 0.35;
      bodyGroup.add(arm);
    }

    headY = 1.35;
    headRadius = 0.37;
    const head = new THREE.Mesh(new THREE.SphereGeometry(headRadius, 18, 16), whiteMat);
    head.position.y = headY;
    bodyGroup.add(head);

    for (const dir of [-1, 1]) {
      const ear = new THREE.Mesh(new THREE.SphereGeometry(0.125, 12, 12), blackFur);
      ear.position.set(dir * 0.28, headY + 0.29, -0.02);
      bodyGroup.add(ear);

      const patch = new THREE.Mesh(new THREE.SphereGeometry(0.11, 12, 12), blackFur);
      patch.scale.set(1.0, 0.85, 0.45);
      patch.position.set(dir * 0.14, headY + 0.04, 0.31);
      patch.rotation.z = dir * -0.25;
      bodyGroup.add(patch);
    }

    const nose = new THREE.Mesh(new THREE.SphereGeometry(0.056, 10, 10), blackFur);
    nose.scale.set(1.2, 0.85, 0.9);
    nose.position.set(0, headY - 0.06, 0.38);
    bodyGroup.add(nose);

    // Crisp white sclera glow discs placed slightly behind dark pupils so panda eyes pop
    for (const dir of [-1, 1]) {
      const whiteDot = new THREE.Mesh(
        new THREE.SphereGeometry(0.044, 10, 10),
        new THREE.MeshBasicMaterial({ color: 0xffffff }),
      );
      whiteDot.scale.set(1.0, 1.0, 0.55);
      whiteDot.position.set(dir * 0.135, headY + 0.05, 0.332);
      bodyGroup.add(whiteDot);
    }

    eyeY = headY + 0.05;
    eyeZ = 0.355;
    eyeSpread = 0.135;
    eyeScale = 0.9;
    hatBaseY = headY + headRadius * 0.76;
    neckY = headY - headRadius * 0.78;
    neckRadius = headRadius * 0.82;
    frontZ = 0.39;
  } else if (config.base === 'kopek') {
    const furMat = makeMat(0xc28144, 0.72);
    const darkEarMat = makeMat(0x7c4a1e, 0.76);
    const muzzleMat = makeMat(0xe5b887, 0.72);

    const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.33, 0.42, 10, 14), primary);
    torso.position.y = 0.64;
    bodyGroup.add(torso);

    const tail = new THREE.Mesh(new THREE.CapsuleGeometry(0.06, 0.24, 6, 8), darkEarMat);
    tail.position.set(0, 0.56, -0.38);
    tail.rotation.x = -0.8;
    bodyGroup.add(tail);

    headY = 1.34;
    headRadius = 0.35;
    const head = new THREE.Mesh(new THREE.SphereGeometry(headRadius, 18, 16), furMat);
    head.position.y = headY;
    bodyGroup.add(head);

    // Floppy ears
    for (const dir of [-1, 1]) {
      const ear = new THREE.Mesh(new THREE.CapsuleGeometry(0.11, 0.28, 6, 10), darkEarMat);
      ear.scale.set(0.85, 1.0, 0.52);
      ear.position.set(dir * 0.36, headY - 0.03, -0.02);
      ear.rotation.z = dir * 0.26;
      bodyGroup.add(ear);
    }

    const muzzle = new THREE.Mesh(new THREE.SphereGeometry(0.16, 12, 12), muzzleMat);
    muzzle.scale.set(1.15, 0.84, 0.92);
    muzzle.position.set(0, headY - 0.08, 0.27);
    bodyGroup.add(muzzle);

    const nose = new THREE.Mesh(new THREE.SphereGeometry(0.062, 10, 10), darkMat);
    nose.scale.set(1.2, 0.9, 0.9);
    nose.position.set(0, headY - 0.04, 0.41);
    bodyGroup.add(nose);

    const tongue = new THREE.Mesh(new THREE.CapsuleGeometry(0.042, 0.06, 4, 8), makeMat(0xf472b6, 0.45));
    tongue.position.set(0.02, headY - 0.16, 0.37);
    tongue.rotation.x = 0.35;
    bodyGroup.add(tongue);

    eyeY = headY + 0.06;
    eyeZ = headRadius * 0.88;
    eyeSpread = headRadius * 0.36;
    hatBaseY = headY + headRadius * 0.76;
    neckY = headY - headRadius * 0.78;
    neckRadius = headRadius * 0.82;
    frontZ = headRadius * 0.96;
  } else if (config.base === 'tavsan') {
    const bunnyFur = makeMat(0xf1f5f9, 0.76);
    const pinkMat = makeMat(0xfda4af, 0.65);

    const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.32, 0.42, 10, 14), primary);
    torso.position.y = 0.64;
    bodyGroup.add(torso);

    // Cotton tail
    const tail = new THREE.Mesh(new THREE.SphereGeometry(0.15, 10, 10), whiteMat);
    tail.position.set(0, 0.5, -0.36);
    bodyGroup.add(tail);

    headY = 1.34;
    headRadius = 0.34;
    const head = new THREE.Mesh(new THREE.SphereGeometry(headRadius, 18, 16), bunnyFur);
    head.position.y = headY;
    bodyGroup.add(head);

    // Long bunny ears (framed outward when wearing a closed hat so they never clip)
    for (const dir of [-1, 1]) {
      const earPivot = new THREE.Group();
      earPivot.position.set(dir * (hasClosedHat ? 0.24 : 0.16), headY + (hasClosedHat ? 0.18 : 0.25), -0.05);
      earPivot.rotation.z = hasClosedHat ? -dir * 0.48 : dir === 1 ? -0.18 : 0.12;
      earPivot.rotation.x = -0.16;

      const outer = new THREE.Mesh(new THREE.CapsuleGeometry(0.085, 0.42, 6, 10), bunnyFur);
      outer.scale.set(0.95, 1, 0.55);
      outer.position.y = 0.28;
      earPivot.add(outer);

      const inner = new THREE.Mesh(new THREE.CapsuleGeometry(0.048, 0.3, 6, 8), pinkMat);
      inner.scale.set(0.95, 1, 0.45);
      inner.position.set(0, 0.27, 0.036);
      earPivot.add(inner);

      bodyGroup.add(earPivot);

      const cheek = new THREE.Mesh(new THREE.SphereGeometry(0.06, 8, 8), pinkMat);
      cheek.scale.set(1.2, 0.7, 0.4);
      cheek.position.set(dir * 0.21, headY - 0.05, 0.27);
      bodyGroup.add(cheek);
    }

    const nose = new THREE.Mesh(new THREE.SphereGeometry(0.048, 8, 8), makeMat(0xf472b6, 0.4));
    nose.position.set(0, headY - 0.04, headRadius + 0.02);
    bodyGroup.add(nose);

    eyeY = headY + 0.05;
    eyeZ = headRadius * 0.88;
    eyeSpread = headRadius * 0.36;
    hatBaseY = headY + 0.28;
    neckY = headY - headRadius * 0.78;
    neckRadius = headRadius * 0.82;
    frontZ = headRadius * 0.96;
  } else if (config.base === 'baykus') {
    const featherMat = makeMat(0x6d4c3d, 0.72);
    const creamMat = makeMat(0xfef3c7, 0.75);

    const body = new THREE.Mesh(new THREE.SphereGeometry(0.43, 18, 16), featherMat);
    body.scale.set(0.96, 1.15, 0.9);
    body.position.y = 0.68;
    bodyGroup.add(body);

    const belly = new THREE.Mesh(new THREE.SphereGeometry(0.32, 14, 14), creamMat);
    belly.scale.set(0.86, 1.0, 0.46);
    belly.position.set(0, 0.66, 0.27);
    bodyGroup.add(belly);

    // Primary scarf/vest band
    const band = new THREE.Mesh(new THREE.CylinderGeometry(0.39, 0.42, 0.28, 18), primary);
    band.position.y = 0.54;
    bodyGroup.add(band);

    // Folded wings
    for (const dir of [-1, 1]) {
      const wing = new THREE.Mesh(new THREE.CapsuleGeometry(0.095, 0.32, 6, 8), makeMat(0x4e342e, 0.7));
      wing.scale.set(0.75, 1, 1.15);
      wing.position.set(dir * 0.42, 0.72, 0);
      wing.rotation.z = dir * 0.24;
      bodyGroup.add(wing);
    }

    headY = 1.34;
    headRadius = 0.36;
    const head = new THREE.Mesh(new THREE.SphereGeometry(headRadius, 18, 16), featherMat);
    head.position.y = headY;
    bodyGroup.add(head);

    // Owl ear tufts + large pale eye discs + golden irises
    for (const dir of [-1, 1]) {
      const tuft = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.22, 6), makeMat(0x4e342e, 0.7));
      tuft.position.set(dir * (hasClosedHat ? 0.32 : 0.25), headY + (hasClosedHat ? 0.2 : 0.28), 0.02);
      tuft.rotation.z = -dir * (hasClosedHat ? 0.56 : 0.42);
      bodyGroup.add(tuft);

      const disc = new THREE.Mesh(new THREE.SphereGeometry(0.145, 12, 12), creamMat);
      disc.scale.set(1.0, 1.0, 0.36);
      disc.position.set(dir * 0.14, headY + 0.05, 0.3);
      bodyGroup.add(disc);

      const iris = new THREE.Mesh(new THREE.TorusGeometry(0.068, 0.018, 8, 14), goldMat);
      iris.position.set(dir * 0.14, headY + 0.05, 0.335);
      bodyGroup.add(iris);
    }

    const beak = new THREE.Mesh(new THREE.ConeGeometry(0.075, 0.2, 6), makeMat(0xf59e0b, 0.4));
    beak.position.set(0, headY - 0.06, 0.38);
    beak.rotation.x = Math.PI / 2 + 0.28;
    bodyGroup.add(beak);

    eyeY = headY + 0.05;
    eyeZ = 0.325;
    eyeSpread = 0.14;
    eyeScale = 1.15;
    hatBaseY = headY + headRadius * 0.76;
    neckY = headY - headRadius * 0.78;
    neckRadius = headRadius * 0.82;
    frontZ = 0.38;
  } else if (config.base === 'robot') {
    const metalMat = makeMat(0x94a3b8, 0.3, 0.75);
    const cyanGlow = makeEmissiveMat(0x22d3ee, 0x06b6d4, 1.2, 0.2, 0.3);

    const torso = new THREE.Mesh(new THREE.BoxGeometry(0.66, 0.72, 0.46), metalMat);
    torso.position.y = 0.64;
    bodyGroup.add(torso);

    const chestPlate = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.42, 0.06), primary);
    chestPlate.position.set(0, 0.68, 0.24);
    bodyGroup.add(chestPlate);

    const core = new THREE.Mesh(new THREE.CylinderGeometry(0.095, 0.095, 0.06, 16), cyanGlow);
    core.rotation.x = Math.PI / 2;
    core.position.set(0, 0.7, 0.28);
    bodyGroup.add(core);

    for (const dir of [-1, 1]) {
      const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.075, 0.46, 10), metalMat);
      arm.position.set(dir * 0.44, 0.66, 0);
      arm.rotation.z = dir * 0.2;
      bodyGroup.add(arm);

      const joint = new THREE.Mesh(new THREE.SphereGeometry(0.09, 10, 10), primary);
      joint.position.set(dir * 0.41, 0.88, 0);
      bodyGroup.add(joint);
    }

    headY = 1.34;
    headRadius = 0.34;
    const head = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.56, 0.56), metalMat);
    head.position.y = headY;
    bodyGroup.add(head);

    const visor = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.32, 0.05), darkMat);
    visor.position.set(0, headY + 0.02, 0.27);
    bodyGroup.add(visor);

    // Side ear bolts (hidden when wearing headphones to avoid overlap)
    if (config.hat !== 'kulaklik') {
      for (const dir of [-1, 1]) {
        const bolt = new THREE.Mesh(new THREE.CylinderGeometry(0.095, 0.095, 0.09, 12), primary);
        bolt.rotation.z = Math.PI / 2;
        bolt.position.set(dir * 0.38, headY + 0.02, 0);
        bodyGroup.add(bolt);
      }
    }

    // Antenna (hidden when wearing any hat/headphones so it never clips through)
    if (config.hat === 'yok') {
      const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.028, 0.28, 8), metalMat);
      rod.position.set(0, headY + 0.41, 0);
      bodyGroup.add(rod);

      const bobble = new THREE.Mesh(new THREE.SphereGeometry(0.068, 10, 10), cyanGlow);
      bobble.position.set(0, headY + 0.56, 0);
      bodyGroup.add(bobble);
    }

    eyeY = headY + 0.04;
    eyeZ = 0.278;
    eyeSpread = 0.14;
    hatBaseY = headY + 0.28;
    neckY = headY - 0.3;
    neckRadius = 0.28;
    frontZ = 0.31;
  } else if (config.base === 'uzayli') {
    const alienMat = makeMat(0x4ade80, 0.46, 0.14);
    const antennaGlow = makeEmissiveMat(0xfde047, 0x22d3ee, 1.0, 0.25);

    const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.27, 0.46, 10, 14), primary);
    torso.position.y = 0.62;
    bodyGroup.add(torso);

    const collar = new THREE.Mesh(
      new THREE.TorusGeometry(0.24, 0.045, 8, 18),
      makeMat(0xe2e8f0, 0.3, 0.72),
    );
    collar.position.y = 0.99;
    collar.rotation.x = Math.PI / 2;
    bodyGroup.add(collar);

    headY = 1.38;
    headRadius = 0.34;
    const head = new THREE.Mesh(new THREE.SphereGeometry(headRadius, 18, 16), alienMat);
    head.scale.set(1.06, 1.18, 0.92);
    head.position.y = headY;
    bodyGroup.add(head);

    // Twin antennae (angled wider outward with closed hats to avoid clipping)
    for (const dir of [-1, 1]) {
      const stalk = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.028, 0.32, 8), alienMat);
      stalk.position.set(dir * (hasClosedHat ? 0.3 : 0.2), headY + (hasClosedHat ? 0.33 : 0.42), 0);
      stalk.rotation.z = -dir * (hasClosedHat ? 0.62 : 0.38);
      bodyGroup.add(stalk);

      const orb = new THREE.Mesh(new THREE.SphereGeometry(0.068, 10, 10), antennaGlow);
      orb.position.set(dir * (hasClosedHat ? 0.4 : 0.27), headY + (hasClosedHat ? 0.45 : 0.56), 0);
      bodyGroup.add(orb);

      // Almond outer eye base
      const almond = new THREE.Mesh(new THREE.SphereGeometry(0.115, 12, 12), darkMat);
      almond.scale.set(0.95, 1.25, 0.38);
      almond.position.set(dir * 0.145, headY + 0.03, 0.28);
      almond.rotation.z = dir * -0.35;
      bodyGroup.add(almond);
    }

    eyeY = headY + 0.04;
    eyeZ = 0.3;
    eyeSpread = 0.145;
    eyeScale = 0.9;
    hatBaseY = headY + 0.32;
    neckY = headY - 0.36;
    neckRadius = 0.24;
    frontZ = 0.34;
  } else if (config.base === 'kurabiye') {
    const cookieMat = makeMat(0xb4692e, 0.82, 0.02);
    const icingMat = makeMat(0xf8fafc, 0.55, 0.05);

    const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.32, 0.38, 10, 14), cookieMat);
    torso.scale.set(1.06, 1.0, 0.65);
    torso.position.y = 0.63;
    bodyGroup.add(torso);

    // Colorful gumdrop buttons
    const dropColors = [0xef4444, 0x22c55e, 0xfbbf24];
    dropColors.forEach((col, i) => {
      const btn = new THREE.Mesh(new THREE.SphereGeometry(0.055, 10, 10), makeMat(col, 0.3));
      btn.position.set(0, 0.8 - i * 0.16, 0.21);
      bodyGroup.add(btn);
    });

    // Primary scarf/icing trim across chest
    const trim = new THREE.Mesh(new THREE.TorusGeometry(0.28, 0.048, 8, 20), primary);
    trim.position.y = 0.95;
    trim.rotation.x = Math.PI / 2;
    trim.scale.set(1, 0.65, 1);
    bodyGroup.add(trim);

    headY = 1.33;
    headRadius = 0.36;
    const head = new THREE.Mesh(new THREE.SphereGeometry(headRadius, 20, 16), cookieMat);
    head.scale.set(1.06, 1.0, 0.6);
    head.position.y = headY;
    bodyGroup.add(head);

    // White icing wavy smile
    const smile = new THREE.Mesh(
      new THREE.TorusGeometry(0.11, 0.024, 8, 16, Math.PI),
      icingMat,
    );
    smile.rotation.x = Math.PI;
    smile.position.set(0, headY - 0.05, 0.215);
    bodyGroup.add(smile);

    // Pink candy cheeks
    for (const dir of [-1, 1]) {
      const cheek = new THREE.Mesh(new THREE.SphereGeometry(0.055, 8, 8), makeMat(0xf472b6, 0.4));
      cheek.scale.set(1.1, 0.72, 0.38);
      cheek.position.set(dir * 0.2, headY - 0.04, 0.2);
      bodyGroup.add(cheek);
    }

    eyeY = headY + 0.06;
    eyeZ = 0.205;
    eyeSpread = 0.135;
    hatBaseY = headY + 0.28;
    neckY = headY - 0.3;
    neckRadius = 0.27;
    frontZ = 0.245;
  } else {
    // Polar bear (ayi)
    const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.38, 0.4, 10, 14), primary);
    torso.position.y = 0.65;
    bodyGroup.add(torso);

    headY = 1.34;
    headRadius = 0.37;
    const head = new THREE.Mesh(new THREE.SphereGeometry(headRadius, 18, 16), whiteMat);
    head.position.y = headY;
    bodyGroup.add(head);

    for (const dir of [-1, 1]) {
      const ear = new THREE.Mesh(new THREE.SphereGeometry(0.12, 12, 12), whiteMat);
      ear.position.set(dir * 0.27, headY + 0.28, -0.02);
      bodyGroup.add(ear);
    }
    const muzzle = new THREE.Mesh(new THREE.SphereGeometry(0.14, 12, 12), makeMat(0xe2e8f0, 0.7));
    muzzle.position.set(0, headY - 0.08, 0.3);
    bodyGroup.add(muzzle);
    const nose = new THREE.Mesh(new THREE.SphereGeometry(0.055, 8, 8), makeMat(0x0f172a, 0.3));
    nose.position.set(0, headY - 0.04, 0.42);
    bodyGroup.add(nose);

    eyeY = headY + 0.05;
    eyeZ = headRadius * 0.88;
    eyeSpread = headRadius * 0.36;
    hatBaseY = headY + headRadius * 0.76;
    neckY = headY - headRadius * 0.78;
    neckRadius = headRadius * 0.82;
    frontZ = headRadius * 0.96;
  }

  // Eyes & face accessories (skipped when rendering a photo bobblehead so the photo stays clear!)
  if (!hasPhoto) {
    addEyes(bodyGroup, eyeY, headZ + eyeZ, eyeSpread, eyeScale);
  }

  // Face / neck detail accessory
  if (!hasPhoto && config.detail === 'yildiz_gozluk') {
    for (const dir of [-1, 1]) {
      const star = new THREE.Mesh(new THREE.OctahedronGeometry(0.11, 0), goldMat);
      star.scale.set(1.1, 1.1, 0.35);
      star.position.set(dir * eyeSpread, eyeY, frontZ);
      bodyGroup.add(star);
    }
    const bridge = new THREE.Mesh(new THREE.BoxGeometry(eyeSpread * 2, 0.03, 0.04), goldMat);
    bridge.position.set(0, eyeY, frontZ);
    bodyGroup.add(bridge);
  } else if (!hasPhoto && config.detail === 'gunes_gozluk') {
    const shadeMat = makeMat(0x020617, 0.15, 0.65);
    for (const dir of [-1, 1]) {
      const lens = new THREE.Mesh(new THREE.BoxGeometry(0.19, 0.12, 0.05), shadeMat);
      lens.position.set(dir * eyeSpread, eyeY, frontZ);
      bodyGroup.add(lens);
    }
    const bar = new THREE.Mesh(new THREE.BoxGeometry(eyeSpread * 3.1, 0.03, 0.05), makeMat(0x475569, 0.3, 0.6));
    bar.position.set(0, eyeY + 0.03, frontZ);
    bodyGroup.add(bar);
  } else if (!hasPhoto && config.detail === 'kalp_gozluk') {
    const heartMat = makeEmissiveMat(0xf43f5e, 0xe11d48, 0.45, 0.2, 0.4);
    const heartGeo = createHeartGeometry(0.1, 0.035);
    for (const dir of [-1, 1]) {
      const lens = new THREE.Mesh(heartGeo, heartMat);
      lens.position.set(dir * eyeSpread, eyeY, frontZ);
      bodyGroup.add(lens);
    }
    const bridge = new THREE.Mesh(new THREE.BoxGeometry(eyeSpread * 1.9, 0.028, 0.035), goldMat);
    bridge.position.set(0, eyeY + 0.015, frontZ);
    bodyGroup.add(bridge);
  } else if (!hasPhoto && config.detail === 'monokl') {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.095, 0.02, 8, 18), goldMat);
    ring.position.set(eyeSpread, eyeY, frontZ);
    bodyGroup.add(ring);
  } else if (!hasPhoto && config.detail === 'maske') {
    const maskMat = makeMat(0x312e81, 0.35, 0.35);
    const band = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.16, 0.06), maskMat);
    band.position.set(0, eyeY, frontZ - 0.01);
    bodyGroup.add(band);

    for (const dir of [-1, 1]) {
      const rim = new THREE.Mesh(new THREE.TorusGeometry(0.075, 0.016, 6, 14), goldMat);
      rim.position.set(dir * eyeSpread, eyeY, frontZ + 0.02);
      bodyGroup.add(rim);
    }
  } else if (!hasPhoto && config.detail === 'biyik') {
    const stacheMat = makeMat(0x3b2314, 0.72, 0.05);
    for (const dir of [-1, 1]) {
      const wing = new THREE.Mesh(new THREE.CapsuleGeometry(0.042, 0.14, 6, 8), stacheMat);
      wing.rotation.z = Math.PI / 2 - dir * 0.38;
      wing.position.set(dir * 0.105, eyeY - 0.16, frontZ + 0.02);
      bodyGroup.add(wing);

      const curl = new THREE.Mesh(new THREE.SphereGeometry(0.042, 8, 8), stacheMat);
      curl.position.set(dir * 0.19, eyeY - 0.125, frontZ + 0.01);
      bodyGroup.add(curl);
    }
  } else if (config.detail === 'papyon') {
    const bowMat = makeMat(0xe11d48, 0.45, 0.15);
    for (const dir of [-1, 1]) {
      const flap = new THREE.Mesh(new THREE.ConeGeometry(0.095, 0.17, 4), bowMat);
      flap.rotation.z = dir * (Math.PI / 2);
      flap.scale.set(1, 1, 0.45);
      flap.position.set(dir * 0.09, neckY - 0.01, neckRadius * 0.92 + 0.04);
      bodyGroup.add(flap);
    }
    const knot = new THREE.Mesh(new THREE.SphereGeometry(0.05, 10, 10), goldMat);
    knot.position.set(0, neckY - 0.01, neckRadius * 0.92 + 0.06);
    bodyGroup.add(knot);
  } else if (config.detail === 'atki' && (hasPhoto || config.base !== 'kardan_adam')) {
    const scarfMat = makeMat(0xef4444, 0.72);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(neckRadius, 0.072, 10, 20), scarfMat);
    ring.position.y = neckY;
    ring.rotation.x = Math.PI / 2;
    bodyGroup.add(ring);

    const tail = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.36, 0.06), scarfMat);
    tail.position.set(0.16, neckY - 0.14, neckRadius * 0.78);
    tail.rotation.z = -0.25;
    bodyGroup.add(tail);
  }

  // Hat
  if (config.hat === 'noel') {
    const brim = new THREE.Mesh(new THREE.TorusGeometry(headRadius * 0.85, 0.08, 10, 20), whiteMat);
    brim.position.y = hatBaseY;
    brim.rotation.x = Math.PI / 2;
    bodyGroup.add(brim);

    const cone = new THREE.Mesh(new THREE.ConeGeometry(headRadius * 0.82, 0.62, 14), makeMat(0xdc2626, 0.6));
    cone.position.set(0.04, hatBaseY + 0.28, -0.02);
    cone.rotation.z = -0.18;
    bodyGroup.add(cone);

    const pom = new THREE.Mesh(new THREE.SphereGeometry(0.1, 10, 10), whiteMat);
    pom.position.set(0.12, hatBaseY + 0.56, -0.02);
    bodyGroup.add(pom);
  } else if (config.hat === 'tac_2026') {
    const crown = new THREE.Mesh(
      new THREE.CylinderGeometry(headRadius * 0.78, headRadius * 0.62, 0.28, 6),
      goldMat,
    );
    crown.position.y = hatBaseY + 0.12;
    bodyGroup.add(crown);

    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      const tip = new THREE.Mesh(new THREE.SphereGeometry(0.055, 8, 8), goldMat);
      tip.position.set(
        Math.cos(a) * headRadius * 0.78,
        hatBaseY + 0.28,
        Math.sin(a) * headRadius * 0.78,
      );
      bodyGroup.add(tip);
    }
  } else if (config.hat === 'bere') {
    const cap = new THREE.Mesh(
      new THREE.SphereGeometry(headRadius * 0.9, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.55),
      primary,
    );
    if (hasPhoto) {
      cap.position.y = hatBaseY - 0.06;
      cap.scale.set(0.95, 0.52, 0.52);
    } else {
      cap.position.y = headY + headRadius * 0.15;
    }
    bodyGroup.add(cap);

    const pom = new THREE.Mesh(new THREE.SphereGeometry(0.12, 10, 10), whiteMat);
    pom.position.y = hasPhoto ? hatBaseY + 0.26 : headY + headRadius * 1.1;
    bodyGroup.add(pom);
  } else if (config.hat === 'silindir') {
    const brim = new THREE.Mesh(new THREE.CylinderGeometry(headRadius * 1.1, headRadius * 1.1, 0.06, 18), darkMat);
    brim.position.y = hatBaseY + 0.02;
    bodyGroup.add(brim);

    const top = new THREE.Mesh(new THREE.CylinderGeometry(headRadius * 0.68, headRadius * 0.62, 0.48, 18), darkMat);
    top.position.y = hatBaseY + 0.26;
    bodyGroup.add(top);

    const band = new THREE.Mesh(new THREE.CylinderGeometry(headRadius * 0.69, headRadius * 0.67, 0.09, 18), goldMat);
    band.position.y = hatBaseY + 0.12;
    bodyGroup.add(band);
  } else if (config.hat === 'boynuz') {
    const antlerMat = makeMat(0x78350f, 0.7);
    const bulbMat = makeEmissiveMat(0xfde047, 0xf59e0b, 1.5);
    for (const dir of [-1, 1]) {
      const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.045, 0.5, 8), antlerMat);
      stem.position.set(dir * 0.24, hatBaseY + 0.22, 0);
      stem.rotation.z = -dir * 0.42;
      bodyGroup.add(stem);

      const branch = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.032, 0.24, 6), antlerMat);
      branch.position.set(dir * 0.34, hatBaseY + 0.28, 0.06);
      branch.rotation.z = -dir * 1.05;
      bodyGroup.add(branch);

      const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.06, 8, 8), bulbMat);
      bulb.position.set(dir * 0.38, hatBaseY + 0.44, 0.02);
      bodyGroup.add(bulb);
    }
  } else if (config.hat === 'korsan') {
    const hatMat = makeMat(0x111827, 0.55, 0.22);
    const brim = new THREE.Mesh(new THREE.CylinderGeometry(headRadius * 1.25, headRadius * 1.15, 0.09, 3), hatMat);
    brim.position.set(0, hatBaseY + 0.04, 0);
    brim.rotation.y = Math.PI / 2;
    bodyGroup.add(brim);

    const peak = new THREE.Mesh(new THREE.BoxGeometry(headRadius * 1.25, 0.3, 0.16), hatMat);
    peak.position.set(0, hatBaseY + 0.16, 0.12);
    peak.rotation.x = -0.18;
    bodyGroup.add(peak);

    const goldTrim = new THREE.Mesh(new THREE.TorusGeometry(headRadius * 0.8, 0.028, 8, 18), goldMat);
    goldTrim.position.y = hatBaseY + 0.06;
    goldTrim.rotation.x = Math.PI / 2;
    bodyGroup.add(goldTrim);

    const emblem = new THREE.Mesh(new THREE.OctahedronGeometry(0.075, 0), whiteMat);
    emblem.scale.set(1, 1.15, 0.45);
    emblem.position.set(0, hatBaseY + 0.18, 0.22);
    bodyGroup.add(emblem);
  } else if (config.hat === 'buyucu') {
    const wizMat = makeMat(0x4c1d95, 0.52, 0.2);
    const brim = new THREE.Mesh(new THREE.CylinderGeometry(headRadius * 1.45, headRadius * 1.45, 0.06, 22), wizMat);
    brim.position.y = hatBaseY;
    bodyGroup.add(brim);

    const cone = new THREE.Mesh(new THREE.ConeGeometry(headRadius * 0.82, 0.85, 18), wizMat);
    cone.position.set(0, hatBaseY + 0.4, -0.05);
    cone.rotation.x = -0.22;
    bodyGroup.add(cone);

    const band = new THREE.Mesh(new THREE.CylinderGeometry(headRadius * 0.72, headRadius * 0.8, 0.1, 18), goldMat);
    band.position.y = hatBaseY + 0.08;
    bodyGroup.add(band);

    const star = new THREE.Mesh(new THREE.OctahedronGeometry(0.085, 0), makeEmissiveMat(0xfde047, 0xf59e0b, 1.2));
    star.scale.set(1, 1, 0.4);
    star.position.set(0, hatBaseY + 0.28, headRadius * 0.62);
    bodyGroup.add(star);
  } else if (config.hat === 'kulaklik') {
    const bandMat = makeMat(0x1e293b, 0.35, 0.7);
    const glowRingMat = makeEmissiveMat(0x22d3ee, 0x06b6d4, 1.25);

    const arch = new THREE.Mesh(new THREE.TorusGeometry(headRadius * 1.15, 0.048, 10, 28, Math.PI), bandMat);
    arch.position.y = headY + 0.08;
    bodyGroup.add(arch);

    for (const dir of [-1, 1]) {
      const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.145, 0.145, 0.12, 18), primary);
      cup.rotation.z = Math.PI / 2;
      cup.position.set(dir * (headRadius * 1.16), headY + 0.04, 0);
      bodyGroup.add(cup);

      const led = new THREE.Mesh(new THREE.TorusGeometry(0.105, 0.02, 8, 18), glowRingMat);
      led.rotation.y = Math.PI / 2;
      led.position.set(dir * (headRadius * 1.16 + 0.062), headY + 0.04, 0);
      bodyGroup.add(led);
    }
  } else if (config.hat === 'parti') {
    const coneMat = makeMat(0xec4899, 0.45, 0.15);
    const coneGroup = new THREE.Group();
    coneGroup.position.set(0.08, hatBaseY, 0);
    coneGroup.rotation.z = -0.22;

    const cone = new THREE.Mesh(new THREE.ConeGeometry(headRadius * 0.62, 0.62, 16), coneMat);
    cone.position.y = 0.28;
    coneGroup.add(cone);

    const stripe = new THREE.Mesh(new THREE.TorusGeometry(headRadius * 0.46, 0.028, 8, 18), goldMat);
    stripe.rotation.x = Math.PI / 2;
    stripe.position.y = 0.18;
    coneGroup.add(stripe);

    const stripe2 = new THREE.Mesh(new THREE.TorusGeometry(headRadius * 0.29, 0.024, 8, 18), makeEmissiveMat(0x22d3ee, 0x06b6d4, 0.9));
    stripe2.rotation.x = Math.PI / 2;
    stripe2.position.y = 0.36;
    coneGroup.add(stripe2);

    const pom = new THREE.Mesh(new THREE.SphereGeometry(0.095, 10, 10), goldMat);
    pom.position.y = 0.6;
    coneGroup.add(pom);

    bodyGroup.add(coneGroup);
  }

  root.userData = { bodyGroup };
  return root;
}
