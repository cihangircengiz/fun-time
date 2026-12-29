import * as THREE from 'three';
import { PAWN_META } from '../../shared/boardLayout';
import type { PawnType } from '../../shared/types';

export interface PawnInstance {
  group: THREE.Group;
  bodyGroup: THREE.Group;
  ringMesh: THREE.Mesh;
  badgeSprite: THREE.Sprite;
  type: PawnType;
  color: string;
  updateBadge: (teamName: string, score: number, color: string) => void;
  dispose: () => void;
}

function makeMat(
  color: string | number,
  opts?: THREE.MeshStandardMaterialParameters,
): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({
    color,
    roughness: 0.5,
    metalness: 0.08,
    flatShading: true,
    ...opts,
  });
}

function makeGlowSprite(hexColor: string | number, scale = 0.7, opacity = 0.75): THREE.Sprite {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 64;
  const ctx = canvas.getContext('2d')!;
  const col = new THREE.Color(hexColor);
  const r = Math.round(col.r * 255);
  const g = Math.round(col.g * 255);
  const b = Math.round(col.b * 255);
  const grad = ctx.createRadialGradient(32, 32, 1, 32, 32, 30);
  grad.addColorStop(0, `rgba(255,255,255,${opacity})`);
  grad.addColorStop(0.35, `rgba(${r},${g},${b},${opacity * 0.85})`);
  grad.addColorStop(1, `rgba(${r},${g},${b},0)`);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 64, 64);

  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  const mat = new THREE.SpriteMaterial({
    map: tex,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const sprite = new THREE.Sprite(mat);
  sprite.scale.set(scale, scale, 1);
  return sprite;
}

function drawBadgeCanvas(
  canvas: HTMLCanvasElement,
  emoji: string,
  teamName: string,
  score: number,
  color: string,
): void {
  const ctx = canvas.getContext('2d')!;
  const w = canvas.width;
  const h = canvas.height;
  ctx.clearRect(0, 0, w, h);

  const padX = 12;
  const padY = 12;
  const r = 34;
  const rw = w - padX * 2;
  const rh = h - padY * 2;

  ctx.save();
  ctx.beginPath();
  ctx.moveTo(padX + r, padY);
  ctx.lineTo(padX + rw - r, padY);
  ctx.quadraticCurveTo(padX + rw, padY, padX + rw, padY + r);
  ctx.lineTo(padX + rw, padY + rh - r);
  ctx.quadraticCurveTo(padX + rw, padY + rh, padX + rw - r, padY + rh);
  ctx.lineTo(padX + r, padY + rh);
  ctx.quadraticCurveTo(padX, padY + rh, padX, padY + rh - r);
  ctx.lineTo(padX, padY + r);
  ctx.quadraticCurveTo(padX, padY, padX + r, padY);
  ctx.closePath();

  const grad = ctx.createLinearGradient(0, padY, 0, padY + rh);
  grad.addColorStop(0, 'rgba(9,19,40,0.92)');
  grad.addColorStop(1, 'rgba(6,12,26,0.92)');
  ctx.fillStyle = grad;
  ctx.fill();

  ctx.lineWidth = 6;
  ctx.strokeStyle = color;
  ctx.stroke();

  // Inner delicate gold shimmer border
  ctx.lineWidth = 2;
  ctx.strokeStyle = 'rgba(253,230,138,0.45)';
  ctx.stroke();
  ctx.restore();

  // Team emoji badge on left
  ctx.font = '46px "Segoe UI Emoji", "Apple Color Emoji", Arial, sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(emoji, 28, h / 2 + 2);

  // Short team name
  const shortName = teamName.length > 12 ? `${teamName.slice(0, 11)}…` : teamName;
  ctx.fillStyle = '#f8fafc';
  ctx.font = 'bold 30px Outfit, Arial, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText(shortName, 84, h / 2 + 1);

  // Score pill on right
  const scoreStr = String(score);
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.roundRect(w - 94, 24, 68, h - 48, 22);
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.font = '900 32px Outfit, Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(scoreStr, w - 60, h / 2 + 2);
}

function buildSnowman(body: THREE.Group, teamColor: string): void {
  const snowMat = makeMat(0xf8fbff, { roughness: 0.65, emissive: 0xdbeafe, emissiveIntensity: 0.08 });
  const scarfMat = makeMat(teamColor, { roughness: 0.52 });
  const coalMat = makeMat(0x0f172a, { roughness: 0.35 });
  const carrotMat = makeMat(0xf97316, { roughness: 0.45, emissive: 0xea580c, emissiveIntensity: 0.15 });
  const goldMat = makeMat(0xfbbf24, { roughness: 0.25, metalness: 0.78 });
  const twigMat = makeMat(0x5c3a21, { roughness: 0.85 });
  const cheekMat = makeMat(0xfb7185, { roughness: 0.6, emissive: 0xf43f5e, emissiveIntensity: 0.18 });

  // Bottom snowball
  const bottom = new THREE.Mesh(new THREE.SphereGeometry(0.45, 14, 12), snowMat);
  bottom.position.y = 0.49;
  bottom.castShadow = true;
  body.add(bottom);

  // Mid snowball
  const mid = new THREE.Mesh(new THREE.SphereGeometry(0.33, 14, 12), snowMat);
  mid.position.y = 1.02;
  mid.castShadow = true;
  body.add(mid);

  // Twig arms + cozy team mittens
  [-1, 1].forEach((side) => {
    const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.04, 0.52, 6), twigMat);
    arm.position.set(side * 0.44, 1.09, 0.04);
    arm.rotation.z = side * -1.05;
    arm.rotation.x = 0.18;
    arm.castShadow = true;
    body.add(arm);

    const mitten = new THREE.Mesh(new THREE.SphereGeometry(0.085, 8, 6), scarfMat);
    mitten.position.set(side * 0.65, 1.22, 0.08);
    body.add(mitten);
  });

  // Plush scarf wrap + double draped tail
  const scarf = new THREE.Mesh(new THREE.TorusGeometry(0.255, 0.075, 10, 18), scarfMat);
  scarf.rotation.x = Math.PI / 2;
  scarf.position.y = 1.25;
  body.add(scarf);

  const tail1 = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.39, 0.07), scarfMat);
  tail1.position.set(0.18, 1.08, 0.24);
  tail1.rotation.z = -0.26;
  tail1.castShadow = true;
  body.add(tail1);

  const tailTrim = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.055, 0.08), goldMat);
  tailTrim.position.set(0.22, 0.91, 0.25);
  tailTrim.rotation.z = -0.26;
  body.add(tailTrim);

  // Head
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.255, 14, 12), snowMat);
  head.position.y = 1.47;
  head.castShadow = true;
  body.add(head);

  // Carrot nose
  const nose = new THREE.Mesh(new THREE.ConeGeometry(0.058, 0.29, 8), carrotMat);
  nose.rotation.x = Math.PI / 2;
  nose.position.set(0, 1.46, 0.31);
  body.add(nose);

  // Eyes + rosy cheeks + coal smile pebbles
  [-0.09, 0.09].forEach((ex) => {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.036, 8, 6), coalMat);
    eye.position.set(ex, 1.54, 0.22);
    body.add(eye);
  });
  [-0.145, 0.145].forEach((cx) => {
    const cheek = new THREE.Mesh(new THREE.SphereGeometry(0.044, 8, 6), cheekMat);
    cheek.scale.set(1.2, 0.72, 0.5);
    cheek.position.set(cx, 1.44, 0.21);
    body.add(cheek);
  });
  [-0.09, -0.045, 0, 0.045, 0.09].forEach((mx, i) => {
    const pebble = new THREE.Mesh(new THREE.SphereGeometry(0.02, 6, 5), coalMat);
    const arcY = 1.39 - (1 - Math.abs(i - 2) * 0.45) * 0.032;
    pebble.position.set(mx, arcY, 0.235);
    body.add(pebble);
  });

  // Buttons
  [0.84, 0.99, 1.12].forEach((by) => {
    const btn = new THREE.Mesh(new THREE.SphereGeometry(0.038, 8, 6), coalMat);
    btn.position.set(0, by, by > 0.9 ? 0.31 : 0.4);
    body.add(btn);
  });

  // Snow-dusted Top Hat + golden buckle
  const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.31, 0.31, 0.055, 14), coalMat);
  brim.position.y = 1.69;
  brim.castShadow = true;
  body.add(brim);

  const hatBand = new THREE.Mesh(new THREE.CylinderGeometry(0.195, 0.195, 0.08, 14), scarfMat);
  hatBand.position.y = 1.75;
  body.add(hatBand);

  const buckle = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.085, 0.04), goldMat);
  buckle.position.set(0, 1.75, 0.195);
  body.add(buckle);

  const hatTop = new THREE.Mesh(new THREE.CylinderGeometry(0.185, 0.17, 0.29, 14), coalMat);
  hatTop.position.y = 1.91;
  hatTop.castShadow = true;
  body.add(hatTop);

  const snowCap = new THREE.Mesh(new THREE.CylinderGeometry(0.19, 0.19, 0.055, 12), snowMat);
  snowCap.position.y = 2.06;
  body.add(snowCap);
}

function buildReindeer(body: THREE.Group, teamColor: string): void {
  const furMat = makeMat(0x8d5524, { roughness: 0.68 });
  const lightFurMat = makeMat(0xd6a572, { roughness: 0.72 });
  const hoofMat = makeMat(0x271911, { roughness: 0.5 });
  const eyeMat = makeMat(0x0f172a, { roughness: 0.2, metalness: 0.3 });
  const noseMat = makeMat(0xef4444, { emissive: 0xff2222, emissiveIntensity: 1.5, roughness: 0.2 });
  const antlerMat = makeMat(0xe7e5e4, { roughness: 0.75 });
  const collarMat = makeMat(teamColor, { roughness: 0.45 });
  const goldMat = makeMat(0xfbbf24, { roughness: 0.22, metalness: 0.85, emissive: 0xd97706, emissiveIntensity: 0.3 });

  // Torso
  const torso = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.38, 0.74), furMat);
  torso.position.y = 0.72;
  torso.castShadow = true;
  body.add(torso);

  // Chest fluff
  const chest = new THREE.Mesh(new THREE.SphereGeometry(0.22, 10, 8), lightFurMat);
  chest.position.set(0, 0.74, 0.34);
  body.add(chest);

  // Legs + hooves
  const legGeo = new THREE.CylinderGeometry(0.064, 0.052, 0.42, 7);
  const hoofGeo = new THREE.CylinderGeometry(0.062, 0.072, 0.1, 7);
  [
    [-0.15, 0.24],
    [0.15, 0.24],
    [-0.15, -0.24],
    [0.15, -0.24],
  ].forEach(([lx, lz]) => {
    const leg = new THREE.Mesh(legGeo, furMat);
    leg.position.set(lx, 0.39, lz);
    leg.castShadow = true;
    body.add(leg);

    const hoof = new THREE.Mesh(hoofGeo, hoofMat);
    hoof.position.set(lx, 0.17, lz);
    body.add(hoof);
  });

  // Collar + Golden Jingle Bell
  const collar = new THREE.Mesh(new THREE.TorusGeometry(0.23, 0.06, 8, 14), collarMat);
  collar.rotation.x = Math.PI / 2 - 0.35;
  collar.position.set(0, 0.94, 0.28);
  body.add(collar);

  const bell = new THREE.Mesh(new THREE.SphereGeometry(0.085, 10, 8), goldMat);
  bell.position.set(0, 0.86, 0.48);
  body.add(bell);

  // Neck + Head
  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.145, 0.185, 0.42, 8), furMat);
  neck.position.set(0, 1.05, 0.25);
  neck.rotation.x = 0.32;
  body.add(neck);

  const head = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.31, 0.45), furMat);
  head.position.set(0, 1.32, 0.38);
  head.castShadow = true;
  body.add(head);

  // Cute ears
  [-1, 1].forEach((side) => {
    const ear = new THREE.Mesh(new THREE.ConeGeometry(0.085, 0.22, 6), furMat);
    ear.position.set(side * 0.22, 1.47, 0.24);
    ear.rotation.z = side * -1.1;
    ear.rotation.x = -0.3;
    body.add(ear);
  });

  // Glossy eyes
  [-0.125, 0.125].forEach((ex) => {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.044, 8, 6), eyeMat);
    eye.position.set(ex, 1.36, 0.56);
    body.add(eye);
  });

  // Snout
  const snout = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.19, 0.18), lightFurMat);
  snout.position.set(0, 1.26, 0.63);
  body.add(snout);

  // Glowing Rudolph Nose + soft additive red halo!
  const nose = new THREE.Mesh(new THREE.SphereGeometry(0.085, 10, 8), noseMat);
  nose.position.set(0, 1.29, 0.74);
  body.add(nose);

  const noseGlow = makeGlowSprite(0xff4444, 0.55, 0.85);
  noseGlow.position.set(0, 1.29, 0.78);
  body.add(noseGlow);

  // Multi-tine Antlers
  [-1, 1].forEach((side) => {
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.045, 0.54, 6), antlerMat);
    stem.position.set(side * 0.19, 1.66, 0.28);
    stem.rotation.z = side * -0.42;
    body.add(stem);

    const branch1 = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.032, 0.28, 6), antlerMat);
    branch1.position.set(side * 0.31, 1.72, 0.33);
    branch1.rotation.z = side * -0.95;
    branch1.rotation.x = 0.4;
    body.add(branch1);

    const branch2 = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.028, 0.22, 6), antlerMat);
    branch2.position.set(side * 0.24, 1.88, 0.24);
    branch2.rotation.z = side * -0.15;
    branch2.rotation.x = -0.35;
    body.add(branch2);
  });

  // Tail
  const tail = new THREE.Mesh(new THREE.SphereGeometry(0.1, 8, 6), lightFurMat);
  tail.position.set(0, 0.82, -0.4);
  body.add(tail);
}

function buildSleigh(body: THREE.Group, teamColor: string): void {
  const sledMat = makeMat(teamColor, { roughness: 0.36, metalness: 0.24 });
  const cushionMat = makeMat(0x7f1d1d, { roughness: 0.8 });
  const goldMat = makeMat(0xfbbf24, { roughness: 0.24, metalness: 0.82 });
  const sackMat = makeMat(0x991b1b, { roughness: 0.85 });
  const giftMat1 = makeMat(0x38bdf8, { roughness: 0.38 });
  const giftMat2 = makeMat(0x34d399, { roughness: 0.38 });
  const ribbonMat = makeMat(0xfef08a, { roughness: 0.3, metalness: 0.6 });
  const lampMat = makeMat(0xfef08a, { emissive: 0xf59e0b, emissiveIntensity: 2.2 });

  // Gilded runners + curled fronts
  [-0.31, 0.31].forEach((rx) => {
    const runner = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.07, 1.18), goldMat);
    runner.position.set(rx, 0.19, 0.02);
    runner.castShadow = true;
    body.add(runner);

    const curl = new THREE.Mesh(new THREE.TorusGeometry(0.155, 0.036, 7, 12, Math.PI), goldMat);
    curl.rotation.y = Math.PI / 2;
    curl.position.set(rx, 0.35, 0.6);
    body.add(curl);

    [-0.3, 0.24].forEach((sz) => {
      const strut = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.26, 0.07), goldMat);
      strut.position.set(rx, 0.31, sz);
      body.add(strut);
    });
  });

  // Base + plush cushion
  const base = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.18, 0.9), sledMat);
  base.position.set(0, 0.46, -0.02);
  base.castShadow = true;
  body.add(base);

  const cushion = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.12, 0.46), cushionMat);
  cushion.position.set(0, 0.56, 0.14);
  body.add(cushion);

  // Curved back & side trims
  const back = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.54, 0.13), sledMat);
  back.position.set(0, 0.72, -0.4);
  back.rotation.x = -0.22;
  back.castShadow = true;
  body.add(back);

  const topTrim = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.72, 10), goldMat);
  topTrim.rotation.z = Math.PI / 2;
  topTrim.position.set(0, 0.98, -0.45);
  body.add(topTrim);

  [-0.31, 0.31].forEach((sx) => {
    const rail = new THREE.Mesh(new THREE.BoxGeometry(0.085, 0.27, 0.8), sledMat);
    rail.position.set(sx, 0.64, -0.02);
    body.add(rail);

    const railTrim = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.055, 0.82), goldMat);
    railTrim.position.set(sx, 0.78, -0.02);
    body.add(railTrim);
  });

  // Front lantern orb + glow
  const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.085, 10, 8), lampMat);
  lamp.position.set(0, 0.66, 0.47);
  body.add(lamp);
  const lampGlow = makeGlowSprite(0xfde68a, 0.65, 0.8);
  lampGlow.position.set(0, 0.66, 0.51);
  body.add(lampGlow);

  // Sack + ribbon-wrapped gift boxes
  const sack = new THREE.Mesh(new THREE.SphereGeometry(0.28, 12, 10), sackMat);
  sack.scale.set(1.0, 1.2, 0.92);
  sack.position.set(-0.08, 0.82, -0.14);
  sack.castShadow = true;
  body.add(sack);

  const gift1 = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.24, 0.24), giftMat1);
  gift1.position.set(0.16, 0.7, 0.14);
  gift1.rotation.y = 0.4;
  body.add(gift1);

  const rib1 = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.06, 0.26), ribbonMat);
  rib1.position.copy(gift1.position);
  rib1.rotation.y = 0.4;
  body.add(rib1);

  const gift2 = new THREE.Mesh(new THREE.BoxGeometry(0.19, 0.28, 0.19), giftMat2);
  gift2.position.set(-0.11, 0.71, 0.24);
  gift2.rotation.y = -0.25;
  body.add(gift2);
}

function buildGingerbread(body: THREE.Group, teamColor: string): void {
  const cookieMat = makeMat(0xb45309, { roughness: 0.74 });
  const icingMat = makeMat(0xffffff, { roughness: 0.3, emissive: 0xe2e8f0, emissiveIntensity: 0.12 });
  const candyMat = makeMat(teamColor, { roughness: 0.3 });
  const eyeMat = makeMat(0x0f172a, { roughness: 0.3 });
  const cheekMat = makeMat(0xfda4af, { roughness: 0.5 });
  const hatMat = makeMat(0xdc2626, { roughness: 0.6 });

  // Torso
  const torso = new THREE.Mesh(new THREE.BoxGeometry(0.49, 0.59, 0.22), cookieMat);
  torso.position.y = 0.69;
  torso.castShadow = true;
  body.add(torso);

  // Legs + white icing cuffs
  [-0.145, 0.145].forEach((lx) => {
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.108, 0.095, 0.39, 10), cookieMat);
    leg.position.set(lx, 0.31, 0);
    leg.castShadow = true;
    body.add(leg);

    const cuff = new THREE.Mesh(new THREE.TorusGeometry(0.102, 0.032, 6, 12), icingMat);
    cuff.rotation.x = Math.PI / 2;
    cuff.position.set(lx, 0.22, 0);
    body.add(cuff);
  });

  // Arms + icing wrist trims
  [-1, 1].forEach((side) => {
    const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.088, 0.085, 0.42, 10), cookieMat);
    arm.position.set(side * 0.34, 0.82, 0);
    arm.rotation.z = side * 0.82;
    arm.castShadow = true;
    body.add(arm);

    const cuff = new THREE.Mesh(new THREE.TorusGeometry(0.084, 0.028, 6, 10), icingMat);
    cuff.position.set(side * 0.46, 0.92, 0);
    cuff.rotation.z = side * 0.82;
    cuff.rotation.y = Math.PI / 2;
    body.add(cuff);
  });

  // Head
  const head = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.28, 0.22, 16), cookieMat);
  head.rotation.x = Math.PI / 2;
  head.position.y = 1.24;
  head.castShadow = true;
  body.add(head);

  // Eyes, cheeks & frosting smile
  [-0.095, 0.095].forEach((ex) => {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.042, 8, 6), eyeMat);
    eye.position.set(ex, 1.29, 0.12);
    body.add(eye);
  });
  [-0.16, 0.16].forEach((cx) => {
    const cheek = new THREE.Mesh(new THREE.SphereGeometry(0.042, 8, 6), cheekMat);
    cheek.scale.set(1.2, 0.75, 0.4);
    cheek.position.set(cx, 1.21, 0.12);
    body.add(cheek);
  });
  const smile = new THREE.Mesh(new THREE.TorusGeometry(0.095, 0.022, 6, 12, Math.PI), icingMat);
  smile.rotation.z = Math.PI;
  smile.position.set(0, 1.21, 0.12);
  body.add(smile);

  // Bowtie & candy buttons
  const bowtie = new THREE.Mesh(new THREE.BoxGeometry(0.29, 0.11, 0.08), candyMat);
  bowtie.position.set(0, 0.97, 0.13);
  body.add(bowtie);

  [0.77, 0.59].forEach((by) => {
    const btn = new THREE.Mesh(new THREE.SphereGeometry(0.06, 8, 6), candyMat);
    btn.position.set(0, by, 0.13);
    body.add(btn);
  });

  // Cute Santa Hat with pom-pom!
  const hatBrim = new THREE.Mesh(new THREE.TorusGeometry(0.22, 0.065, 8, 14), icingMat);
  hatBrim.rotation.x = Math.PI / 2 - 0.15;
  hatBrim.position.set(0, 1.48, 0.0);
  body.add(hatBrim);

  const hatCone = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.42, 12), hatMat);
  hatCone.position.set(-0.04, 1.69, -0.04);
  hatCone.rotation.z = 0.25;
  hatCone.castShadow = true;
  body.add(hatCone);

  const pom = new THREE.Mesh(new THREE.SphereGeometry(0.075, 8, 6), icingMat);
  pom.position.set(-0.11, 1.88, -0.05);
  body.add(pom);
}

export function createPawnInstance(
  type: PawnType,
  teamColor: string,
  teamName: string,
  score: number,
): PawnInstance {
  const group = new THREE.Group();
  const bodyGroup = new THREE.Group();
  group.add(bodyGroup);

  // Double-beveled metallic gold-trimmed pedestal
  const baseMat = new THREE.MeshStandardMaterial({
    color: teamColor,
    roughness: 0.28,
    metalness: 0.35,
    emissive: teamColor,
    emissiveIntensity: 0.3,
  });
  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.6, 0.68, 0.18, 24), baseMat);
  base.position.y = 0.09;
  base.receiveShadow = true;
  base.castShadow = true;
  group.add(base);

  const goldRim = new THREE.Mesh(
    new THREE.TorusGeometry(0.64, 0.045, 8, 28),
    new THREE.MeshStandardMaterial({
      color: 0xfbbf24,
      metalness: 0.85,
      roughness: 0.22,
      emissive: 0xd97706,
      emissiveIntensity: 0.25,
    }),
  );
  goldRim.rotation.x = Math.PI / 2;
  goldRim.position.y = 0.17;
  group.add(goldRim);

  // Active turn spotlight ring
  const ringMat = new THREE.MeshBasicMaterial({
    color: 0xfef08a,
    transparent: true,
    opacity: 0,
    side: THREE.DoubleSide,
  });
  const ringMesh = new THREE.Mesh(new THREE.RingGeometry(0.75, 1.02, 32), ringMat);
  ringMesh.rotation.x = -Math.PI / 2;
  ringMesh.position.y = 0.06;
  group.add(ringMesh);

  switch (type) {
    case 'snowman':
      buildSnowman(bodyGroup, teamColor);
      break;
    case 'reindeer':
      buildReindeer(bodyGroup, teamColor);
      break;
    case 'sleigh':
      buildSleigh(bodyGroup, teamColor);
      break;
    case 'gingerbread':
      buildGingerbread(bodyGroup, teamColor);
      break;
  }

  // Floating Team Nameplate Sprite
  const badgeCanvas = document.createElement('canvas');
  badgeCanvas.width = 384;
  badgeCanvas.height = 104;
  const badgeTex = new THREE.CanvasTexture(badgeCanvas);
  const badgeMat = new THREE.SpriteMaterial({
    map: badgeTex,
    transparent: true,
    depthTest: false,
  });
  const badgeSprite = new THREE.Sprite(badgeMat);
  badgeSprite.renderOrder = 20;
  badgeSprite.position.set(0, 2.75, 0);
  badgeSprite.scale.set(2.9, 0.78, 1);
  group.add(badgeSprite);

  let lastBadgeKey = '';
  const updateBadge = (name: string, sc: number, col: string) => {
    const key = `${type}|${name}|${sc}|${col}`;
    if (key === lastBadgeKey) return;
    lastBadgeKey = key;
    drawBadgeCanvas(badgeCanvas, PAWN_META[type].emoji, name, sc, col);
    badgeTex.needsUpdate = true;
  };
  updateBadge(teamName, score, teamColor);

  const dispose = () => {
    badgeTex.dispose();
    badgeMat.dispose();
    group.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        obj.geometry.dispose();
        if (Array.isArray(obj.material)) obj.material.forEach((m) => m.dispose());
        else obj.material.dispose();
      } else if (obj instanceof THREE.Sprite && obj !== badgeSprite) {
        obj.material.map?.dispose();
        obj.material.dispose();
      }
    });
  };

  return { group, bodyGroup, ringMesh, badgeSprite, type, color: teamColor, updateBadge, dispose };
}
