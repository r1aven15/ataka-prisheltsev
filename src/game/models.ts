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

function limb(w: number, h: number, d: number, material: THREE.Material, x: number, y: number): THREE.Mesh {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
  mesh.position.set(x, y, 0);
  mesh.castShadow = true;
  return mesh;
}

/** Боец отряда: броня, визор, винтовка. armor 0..7 меняет толщину пластин. */
export function buildSoldier(armor = 0): UnitModel {
  const group = new THREE.Group();
  const body = mat(PALETTE.xcomBody);
  const plate = mat(PALETTE.xcomArmor, { metalness: 0.35, roughness: 0.5 });
  const visor = emissive(PALETTE.xcomVisor, 2.2);
  const dark = mat(0x1b2228);

  const leftLeg = new THREE.Group();
  leftLeg.position.set(-0.12, 0.44, 0);
  leftLeg.add(limb(0.16, 0.44, 0.18, body, 0, -0.22));
  leftLeg.add(limb(0.17, 0.1, 0.24, dark, 0, -0.44));
  const rightLeg = new THREE.Group();
  rightLeg.position.set(0.12, 0.44, 0);
  rightLeg.add(limb(0.16, 0.44, 0.18, body, 0, -0.22));
  rightLeg.add(limb(0.17, 0.1, 0.24, dark, 0, -0.44));

  const torso = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.46, 0.26), body);
  torso.position.y = 0.7;
  torso.castShadow = true;
  const chest = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.3, 0.3), plate);
  chest.position.y = 0.78;
  chest.castShadow = true;

  const head = new THREE.Group();
  head.position.y = 1.04;
  const skull = new THREE.Mesh(new THREE.SphereGeometry(0.14, 10, 8), mat(0x2a3238));
  skull.castShadow = true;
  const visorMesh = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.06, 0.03), visor);
  visorMesh.position.set(0, 0.01, 0.125);
  head.add(skull, visorMesh);

  const leftArm = new THREE.Group();
  leftArm.position.set(-0.28, 0.86, 0);
  leftArm.add(limb(0.12, 0.4, 0.13, body, 0, -0.2));
  const rightArm = new THREE.Group();
  rightArm.position.set(0.28, 0.86, 0);
  rightArm.add(limb(0.12, 0.4, 0.13, body, 0, -0.2));

  const backpack = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.3, 0.14), mat(0x2b3a44));
  backpack.position.set(0, 0.76, -0.19);
  backpack.castShadow = true;

  const weapon = new THREE.Group();
  weapon.position.set(0.2, 0.62, 0.22);
  const barrel = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.07, 0.52), dark);
  barrel.position.z = 0.16;
  barrel.castShadow = true;
  const mag = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.14, 0.08), mat(0x394049));
  mag.position.set(0, -0.08, 0.02);
  const muzzle = new THREE.Object3D();
  muzzle.position.set(0, 0, 0.44);
  weapon.add(barrel, mag, muzzle);

  if (armor > 0) {
    const padGeo = new THREE.BoxGeometry(0.16, 0.1, 0.2);
    const padL = new THREE.Mesh(padGeo, plate);
    padL.position.set(-0.26, 0.95, 0);
    const padR = new THREE.Mesh(padGeo, plate);
    padR.position.set(0.26, 0.95, 0);
    const kneeGeo = new THREE.BoxGeometry(0.15, 0.12, 0.17);
    const kneeL = new THREE.Mesh(kneeGeo, plate);
    kneeL.position.set(-0.12, 0.24, 0.03);
    const kneeR = new THREE.Mesh(kneeGeo, plate);
    kneeR.position.set(0.12, 0.24, 0.03);
    group.add(padL, padR, kneeL, kneeR);
    if (armor >= 3) {
      const helmet = new THREE.Mesh(new THREE.SphereGeometry(0.17, 10, 8, 0, Math.PI * 2, 0, Math.PI / 1.7), plate);
      helmet.position.y = 1.06;
      helmet.castShadow = true;
      group.add(helmet);
    }
  }

  group.add(leftLeg, rightLeg, torso, chest, head, leftArm, rightArm, backpack, weapon);
  return { group, leftLeg, rightLeg, leftArm, rightArm, head, weapon, muzzle, parts: [torso, chest, head, leftArm, rightArm] };
}

/** Пришелец: «Серый» — худой и головастый, «Броненосец» — тяжёлый. */
export function buildAlien(kind: 'grey' | 'brute'): UnitModel {
  const group = new THREE.Group();
  const isBrute = kind === 'brute';
  const skin = mat(isBrute ? PALETTE.bruteArmor : PALETTE.alienSkin, {
    roughness: 0.55,
    metalness: isBrute ? 0.4 : 0.05
  });
  const suit = mat(isBrute ? 0x3a2222 : 0x4a5550);
  const eyeMat = emissive(isBrute ? PALETTE.bruteVisor : 0x101010, isBrute ? 2 : 0.2);

  const scale = isBrute ? 1.25 : 0.95;
  const leftLeg = new THREE.Group();
  leftLeg.position.set(-0.13 * scale, 0.46 * scale, 0);
  leftLeg.add(limb(0.15 * scale, 0.46 * scale, 0.16 * scale, skin, 0, -0.23 * scale));
  const rightLeg = new THREE.Group();
  rightLeg.position.set(0.13 * scale, 0.46 * scale, 0);
  rightLeg.add(limb(0.15 * scale, 0.46 * scale, 0.16 * scale, skin, 0, -0.23 * scale));

  const torso = new THREE.Mesh(
    new THREE.BoxGeometry(0.34 * scale, 0.44 * scale, 0.24 * scale),
    isBrute ? skin : suit
  );
  torso.position.y = 0.72 * scale;
  torso.castShadow = true;

  const head = new THREE.Group();
  head.position.y = (isBrute ? 1.06 : 1.0) * scale;
  const skull = new THREE.Mesh(
    new THREE.SphereGeometry((isBrute ? 0.17 : 0.21) * scale, 12, 10),
    skin
  );
  skull.scale.set(1, isBrute ? 0.9 : 1.15, isBrute ? 1 : 1.1);
  skull.castShadow = true;
  const eyeGeo = new THREE.SphereGeometry(0.055 * scale, 8, 6);
  const eyeL = new THREE.Mesh(eyeGeo, eyeMat);
  eyeL.position.set(-0.07 * scale, 0.02, 0.16 * scale);
  eyeL.scale.set(1.5, 1, 0.6);
  const eyeR = new THREE.Mesh(eyeGeo, eyeMat);
  eyeR.position.set(0.07 * scale, 0.02, 0.16 * scale);
  eyeR.scale.set(1.5, 1, 0.6);
  head.add(skull, eyeL, eyeR);

  if (!isBrute) {
    const implant = new THREE.Mesh(new THREE.SphereGeometry(0.045, 8, 6), emissive(PALETTE.alienImplant, 2.4));
    implant.position.set(0, 0.06, -0.19);
    head.add(implant);
  }

  const leftArm = new THREE.Group();
  leftArm.position.set(-0.24 * scale, 0.86 * scale, 0);
  leftArm.add(limb(0.1 * scale, 0.42 * scale, 0.11 * scale, skin, 0, -0.21 * scale));
  const rightArm = new THREE.Group();
  rightArm.position.set(0.24 * scale, 0.86 * scale, 0);
  rightArm.add(limb(0.1 * scale, 0.42 * scale, 0.11 * scale, skin, 0, -0.21 * scale));

  const weapon = new THREE.Group();
  weapon.position.set(0.18 * scale, 0.6 * scale, 0.2 * scale);
  const barrel = new THREE.Mesh(
    new THREE.BoxGeometry(0.08, 0.08, isBrute ? 0.62 : 0.36),
    mat(0x2a2f36, { metalness: 0.5 })
  );
  barrel.position.z = 0.2;
  barrel.castShadow = true;
  const core = new THREE.Mesh(
    new THREE.BoxGeometry(0.04, 0.04, 0.1),
    emissive(isBrute ? PALETTE.bruteVisor : 0x7be0c0, 1.8)
  );
  core.position.z = 0.06;
  const muzzle = new THREE.Object3D();
  muzzle.position.set(0, 0, isBrute ? 0.52 : 0.4);
  weapon.add(barrel, core, muzzle);

  if (isBrute) {
    const shoulders = new THREE.Mesh(new THREE.BoxGeometry(0.62 * scale, 0.16 * scale, 0.3 * scale), mat(0x4a2a2a, { metalness: 0.5 }));
    shoulders.position.y = 0.94 * scale;
    shoulders.castShadow = true;
    group.add(shoulders);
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
