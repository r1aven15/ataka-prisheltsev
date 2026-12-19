/** Процедурные low-poly модели: бойцы, пришельцы, растительность, техника. */
import * as THREE from 'three';
import { PALETTE } from './theme';

const mat = (color: number, opts: THREE.MeshStandardMaterialParameters = {}) =>
  new THREE.MeshStandardMaterial({ color, flatShading: true, roughness: 0.72, metalness: 0.18, ...opts });

const emissive = (color: number, intensity = 1.6) =>
  new THREE.MeshStandardMaterial({
    color,
    emissive: color,
    emissiveIntensity: intensity,
    roughness: 0.4,
    metalness: 0.1
  });

export interface UnitModel {
  group: THREE.Group;
  leftLeg: THREE.Object3D;
  rightLeg: THREE.Object3D;
  leftArm: THREE.Object3D;
  rightArm: THREE.Object3D;
  head: THREE.Object3D;
  weapon: THREE.Object3D;
  muzzle: THREE.Object3D;
  /** Части для эффекта гибели. */
  parts: THREE.Object3D[];
}

/** Коробка с позицией — базовый строительный блок моделей. */
function box(w: number, h: number, d: number, material: THREE.Material, x = 0, y = 0, z = 0): THREE.Mesh {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
  mesh.position.set(x, y, z);
  mesh.castShadow = true;
  return mesh;
}

function capsule(radius: number, length: number, material: THREE.Material, x = 0, y = 0, z = 0): THREE.Mesh {
  const mesh = new THREE.Mesh(new THREE.CapsuleGeometry(radius, length, 4, 8), material);
  mesh.position.set(x, y, z);
  mesh.castShadow = true;
  return mesh;
}

function cylinder(rTop: number, rBottom: number, h: number, seg: number, material: THREE.Material, x = 0, y = 0, z = 0): THREE.Mesh {
  const mesh = new THREE.Mesh(new THREE.CylinderGeometry(rTop, rBottom, h, seg), material);
  mesh.position.set(x, y, z);
  mesh.castShadow = true;
  return mesh;
}

/**
 * Боец отряда: шлем с визором, нагрудник, наплечники, перчатки, ранец с антенной.
 * armor 0..7 добавляет пластины и утолщает броню.
 */
export function buildSoldier(armor = 0): UnitModel {
  const group = new THREE.Group();
  const suit = mat(PALETTE.xcomBody, { roughness: 0.85, metalness: 0.05 });
  const plate = mat(PALETTE.xcomArmor, { metalness: 0.42, roughness: 0.42 });
  const strap = mat(0x1d262b, { roughness: 0.9 });
  const skin = mat(0xc79a74, { roughness: 0.9, metalness: 0 });
  const visor = emissive(PALETTE.xcomVisor, 2.4);
  const dark = mat(0x161c21, { metalness: 0.5, roughness: 0.5 });

  const leg = (side: number) => {
    const pivot = new THREE.Group();
    pivot.position.set(0.115 * side, 0.5, 0);
    pivot.add(capsule(0.075, 0.2, suit, 0, -0.14));
    pivot.add(box(0.14, 0.09, 0.16, plate, 0, -0.28, 0.01));
    pivot.add(capsule(0.062, 0.16, suit, 0, -0.4));
    pivot.add(box(0.15, 0.09, 0.24, dark, 0, -0.5, 0.03));
    if (armor > 0) pivot.add(box(0.13, 0.13, 0.17, plate, 0, -0.3, 0.02));
    return pivot;
  };
  const leftLeg = leg(-1);
  const rightLeg = leg(1);

  const hips = box(0.32, 0.13, 0.21, strap, 0, 0.5, 0);
  const belt = box(0.34, 0.05, 0.23, plate, 0, 0.55, 0);

  const torso = new THREE.Group();
  torso.position.y = 0.72;
  torso.add(box(0.36, 0.3, 0.22, suit));
  const chest = box(0.4, 0.22, 0.27, plate, 0, 0.03, 0.01);
  torso.add(chest);
  torso.add(box(0.1, 0.12, 0.03, emissive(0x5cf0d2, 1.2), 0.11, 0.02, 0.145));
  torso.add(box(0.22, 0.06, 0.24, strap, 0, -0.13, 0.01));
  if (armor >= 3) torso.add(box(0.42, 0.08, 0.29, plate, 0, 0.12, 0.01));

  const shoulder = (side: number) => {
    const pad = new THREE.Group();
    pad.position.set(0.235 * side, 0.83, 0);
    pad.add(capsule(0.085, 0.06, armor > 0 ? plate : suit, 0, 0, 0));
    pad.rotation.z = -0.18 * side;
    return pad;
  };

  const arm = (side: number) => {
    const pivot = new THREE.Group();
    pivot.position.set(0.245 * side, 0.82, 0);
    pivot.add(capsule(0.055, 0.14, suit, 0, -0.13));
    pivot.add(capsule(0.05, 0.12, suit, 0, -0.29));
    pivot.add(box(0.09, 0.09, 0.11, dark, 0, -0.4, 0.02));
    pivot.rotation.z = 0.1 * side;
    return pivot;
  };
  const leftArm = arm(-1);
  const rightArm = arm(1);

  const head = new THREE.Group();
  head.position.y = 1.02;
  head.add(cylinder(0.055, 0.06, 0.08, 8, skin, 0, -0.06));
  const skull = new THREE.Mesh(new THREE.SphereGeometry(0.115, 12, 10), skin);
  skull.castShadow = true;
  head.add(skull);
  const helmet = new THREE.Mesh(
    new THREE.SphereGeometry(0.135, 12, 10, 0, Math.PI * 2, 0, Math.PI / 1.65),
    armor >= 3 ? plate : mat(0x2b3a42, { metalness: 0.3, roughness: 0.55 })
  );
  helmet.position.y = 0.03;
  helmet.castShadow = true;
  head.add(helmet);
  head.add(box(0.2, 0.045, 0.03, visor, 0, 0.02, 0.115));
  head.add(box(0.1, 0.05, 0.06, dark, 0, -0.05, 0.1));
  if (armor >= 5) head.add(box(0.16, 0.03, 0.04, plate, 0, 0.11, 0.1));

  const backpack = new THREE.Group();
  backpack.position.set(0, 0.76, -0.19);
  backpack.add(box(0.26, 0.28, 0.13, strap));
  backpack.add(box(0.2, 0.1, 0.05, plate, 0, 0.08, -0.08));
  const antenna = cylinder(0.008, 0.008, 0.3, 5, dark, 0.1, 0.2, -0.02);
  antenna.rotation.z = 0.22;
  backpack.add(antenna);
  backpack.add(new THREE.Mesh(new THREE.SphereGeometry(0.018, 6, 5), emissive(0x4de8c8, 2)));

  const weapon = new THREE.Group();
  weapon.position.set(0.16, 0.6, 0.18);
  weapon.add(box(0.055, 0.09, 0.34, dark, 0, 0, 0.06));
  weapon.add(box(0.045, 0.045, 0.28, mat(0x2c343b, { metalness: 0.6 }), 0, 0.01, 0.34));
  weapon.add(box(0.05, 0.11, 0.07, mat(0x394049), 0, -0.09, 0.02));
  weapon.add(box(0.04, 0.05, 0.12, dark, 0, 0.01, -0.14));
  weapon.add(box(0.03, 0.03, 0.09, emissive(0x6ff0d4, 1.2), 0, 0.07, 0.12));
  const muzzle = new THREE.Object3D();
  muzzle.position.set(0, 0.01, 0.5);
  weapon.add(muzzle);

  group.add(leftLeg, rightLeg, hips, belt, torso, shoulder(-1), shoulder(1), head, leftArm, rightArm, backpack, weapon);
  return {
    group,
    leftLeg,
    rightLeg,
    leftArm,
    rightArm,
    head,
    weapon,
    muzzle,
    parts: [torso, head, leftArm, rightArm, backpack]
  };
}

/** Пришелец: «Серый» — головастый и худой, «Броненосец» — тяжёлый, в броне. */
export function buildAlien(kind: 'grey' | 'brute'): UnitModel {
  const group = new THREE.Group();
  const isBrute = kind === 'brute';
  const skin = mat(isBrute ? PALETTE.bruteArmor : PALETTE.alienSkin, {
    roughness: isBrute ? 0.5 : 0.62,
    metalness: isBrute ? 0.35 : 0.02
  });
  const under = mat(isBrute ? 0x35201f : 0x3d4a46, { roughness: 0.85 });
  const armorPlate = mat(isBrute ? 0x6b2f2c : 0x2c3a3a, { metalness: 0.55, roughness: 0.4 });
  const eyeMat = emissive(isBrute ? PALETTE.bruteVisor : 0x0b0f10, isBrute ? 2.2 : 0.15);
  const s = isBrute ? 1.28 : 1;

  const leg = (side: number) => {
    const pivot = new THREE.Group();
    pivot.position.set(0.115 * s * side, 0.46 * s, 0);
    pivot.add(capsule(0.07 * s, 0.2 * s, isBrute ? under : skin, 0, -0.14 * s));
    pivot.add(box(0.16 * s, 0.09 * s, 0.2 * s, armorPlate, 0, -0.42 * s, 0.03 * s));
    if (isBrute) pivot.add(box(0.15 * s, 0.14 * s, 0.18 * s, armorPlate, 0, -0.26 * s, 0.01));
    return pivot;
  };
  const leftLeg = leg(-1);
  const rightLeg = leg(1);

  const torso = new THREE.Group();
  torso.position.y = (isBrute ? 0.76 : 0.74) * s;
  if (isBrute) {
    torso.add(box(0.46 * s, 0.4 * s, 0.3 * s, under));
    torso.add(box(0.52 * s, 0.16 * s, 0.34 * s, armorPlate, 0, 0.12 * s));
    torso.add(box(0.34 * s, 0.1 * s, 0.33 * s, armorPlate, 0, -0.08 * s));
    torso.add(box(0.12 * s, 0.12 * s, 0.05 * s, emissive(PALETTE.bruteVisor, 1.6), 0, 0.02 * s, 0.16 * s));
  } else {
    // Ребристый корпус «Серого»: три сегмента разной ширины.
    torso.add(box(0.3, 0.16, 0.2, skin, 0, 0.1, 0));
    torso.add(box(0.27, 0.14, 0.19, skin, 0, -0.03, 0));
    torso.add(box(0.23, 0.12, 0.17, skin, 0, -0.14, 0));
    torso.add(box(0.32, 0.05, 0.21, under, 0, 0.19, 0));
    torso.add(box(0.06, 0.06, 0.02, emissive(0x7be0c0, 1.4), 0, 0.02, 0.105));
  }

  const head = new THREE.Group();
  head.position.y = (isBrute ? 1.1 : 1.06) * s;
  if (isBrute) {
    head.add(cylinder(0.1 * s, 0.13 * s, 0.14 * s, 8, skin, 0, -0.04 * s));
    head.add(box(0.24 * s, 0.18 * s, 0.22 * s, skin, 0, 0.06 * s));
    head.add(box(0.22 * s, 0.05 * s, 0.06 * s, eyeMat, 0, 0.07 * s, 0.11 * s));
    head.add(box(0.16 * s, 0.06 * s, 0.05 * s, armorPlate, 0, -0.03 * s, 0.1 * s));
  } else {
    const skull = new THREE.Mesh(new THREE.SphereGeometry(0.2 * s, 14, 12), skin);
    skull.scale.set(1, 1.22, 1.08);
    skull.castShadow = true;
    head.add(skull);
    const eye = new THREE.SphereGeometry(0.062 * s, 10, 8);
    const eyeL = new THREE.Mesh(eye, eyeMat);
    eyeL.position.set(-0.075 * s, 0.02 * s, 0.155 * s);
    eyeL.scale.set(1.5, 1.05, 0.55);
    const eyeR = new THREE.Mesh(eye, eyeMat);
    eyeR.position.set(0.075 * s, 0.02 * s, 0.155 * s);
    eyeR.scale.set(1.5, 1.05, 0.55);
    head.add(eyeL, eyeR);
    head.add(box(0.07 * s, 0.02 * s, 0.03 * s, under, 0, -0.09 * s, 0.16 * s));
    const implant = new THREE.Mesh(new THREE.SphereGeometry(0.04 * s, 8, 6), emissive(PALETTE.alienImplant, 2.6));
    implant.position.set(0, 0.06 * s, -0.2 * s);
    head.add(implant);
  }

  const arm = (side: number) => {
    const pivot = new THREE.Group();
    pivot.position.set(0.21 * s * side, 0.88 * s, 0);
    pivot.add(capsule(0.05 * s, 0.16 * s, skin, 0, -0.12 * s));
    pivot.add(capsule(0.045 * s, 0.14 * s, skin, 0, -0.28 * s));
    pivot.add(box(0.07 * s, 0.07 * s, 0.09 * s, isBrute ? armorPlate : skin, 0, -0.38 * s, 0.01));
    if (!isBrute) {
      for (let i = -1; i <= 1; i++) pivot.add(box(0.015, 0.07, 0.015, skin, i * 0.025, -0.43 * s, 0.02));
    }
    return pivot;
  };
  const leftArm = arm(-1);
  const rightArm = arm(1);

  const weapon = new THREE.Group();
  weapon.position.set(0.16 * s, 0.62 * s, 0.2 * s);
  weapon.add(box(0.07 * s, 0.1 * s, isBrute ? 0.5 * s : 0.3 * s, armorPlate));
  weapon.add(cylinder(0.03 * s, 0.04 * s, 0.16 * s, 8, mat(0x22282e, { metalness: 0.7 }), 0, 0, isBrute ? 0.3 * s : 0.2 * s));
  weapon.add(box(0.03 * s, 0.03 * s, 0.12 * s, emissive(isBrute ? PALETTE.bruteVisor : 0x7be0c0, 2), 0, 0.06 * s, 0.04 * s));
  const muzzle = new THREE.Object3D();
  muzzle.position.set(0, 0, isBrute ? 0.42 * s : 0.3 * s);
  weapon.add(muzzle);

  if (isBrute) {
    const pad = new THREE.Group();
    pad.position.y = 0.98 * s;
    pad.add(box(0.68 * s, 0.14 * s, 0.34 * s, armorPlate));
    pad.add(box(0.2 * s, 0.08 * s, 0.2 * s, under, 0, 0.1 * s));
    group.add(pad);
  }

  group.add(leftLeg, rightLeg, torso, head, leftArm, rightArm, weapon);
  return { group, leftLeg, rightLeg, leftArm, rightArm, head, weapon, muzzle, parts: [torso, head, leftArm, rightArm] };
}

export const treeTrunkGeometry = () => new THREE.CylinderGeometry(0.07, 0.11, 0.8, 6);
export const treeCrownGeometry = () => new THREE.IcosahedronGeometry(0.52, 0);
export const rockGeometry = () => new THREE.IcosahedronGeometry(0.34, 0);
export const crateGeometry = () => new THREE.BoxGeometry(0.72, 0.62, 0.72);
export const barrelGeometry = () => new THREE.CylinderGeometry(0.28, 0.28, 0.72, 10);
export const wallGeometry = () => new THREE.BoxGeometry(0.92, 1.15, 0.28);
export const debrisGeometry = () => new THREE.BoxGeometry(0.5, 0.16, 0.34);

/** Обломки корабля пришельцев: наклонённая «тарелка» с эмиссивным кольцом. */
export function buildUfoWreck(): THREE.Group {
  const group = new THREE.Group();
  const hull = mat(0x4a5761, { metalness: 0.2, roughness: 0.6 });
  const body = new THREE.Mesh(new THREE.CylinderGeometry(1.5, 1.15, 0.42, 14), hull);
  body.castShadow = true;
  body.receiveShadow = true;
  const dome = new THREE.Mesh(new THREE.SphereGeometry(0.85, 14, 10, 0, Math.PI * 2, 0, Math.PI / 2), mat(0x5a6b77, { metalness: 0.25, roughness: 0.5 }));
  dome.position.y = 0.2;
  dome.scale.set(1.05, 0.6, 1.05);
  dome.castShadow = true;
  const ring = new THREE.Mesh(new THREE.TorusGeometry(1.45, 0.045, 6, 28), emissive(0x66f0d0, 1.5));
  ring.rotation.x = Math.PI / 2;
  ring.position.y = 0.02;
  const glow = new THREE.Mesh(new THREE.CircleGeometry(1.1, 20), new THREE.MeshBasicMaterial({ color: 0x4de8c8, transparent: true, opacity: 0.16 }));
  glow.rotation.x = -Math.PI / 2;
  glow.position.y = -0.18;
  group.add(body, dome, ring, glow);
  group.rotation.z = 0.22;
  group.rotation.x = 0.08;
  return group;
}

export interface HealthBar {
  sprite: THREE.Sprite;
  update: (hp: number, maxHp: number, faction: 'xcom' | 'alien') => void;
  dispose: () => void;
}

/** Полоса здоровья над юнитом (canvas-спрайт). */
export function buildHealthBar(): HealthBar {
  const canvas = document.createElement('canvas');
  canvas.width = 96;
  canvas.height = 16;
  const ctx = canvas.getContext('2d')!;
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  const material = new THREE.SpriteMaterial({ map: texture, transparent: true, depthTest: false });
  const sprite = new THREE.Sprite(material);
  sprite.scale.set(0.85, 0.14, 1);
  sprite.center.set(0.5, 0);

  const draw = (hp: number, maxHp: number, faction: 'xcom' | 'alien') => {
    ctx.clearRect(0, 0, 96, 16);
    ctx.fillStyle = 'rgba(4,10,12,0.82)';
    ctx.fillRect(0, 0, 96, 16);
    ctx.strokeStyle = 'rgba(120,220,200,0.5)';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(1, 1, 94, 14);
    const ratio = Math.max(0, Math.min(1, hp / maxHp));
    const color = faction === 'alien' ? (ratio > 0.5 ? '#ff7a5c' : '#ff3d52') : ratio > 0.5 ? '#4ee6a0' : ratio > 0.25 ? '#ffc14d' : '#ff5a5a';
    ctx.fillStyle = color;
    ctx.fillRect(3, 3, 90 * ratio, 10);
    texture.needsUpdate = true;
  };

  draw(1, 1, 'xcom');
  return {
    sprite,
    update: draw,
    dispose: () => {
      texture.dispose();
      material.dispose();
    }
  };
}
