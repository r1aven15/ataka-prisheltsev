/** Процедурные low-poly модели: бойцы, пришельцы, растительность, техника.
 *
 *  Геометрия частей сливается в один меш с вершинными цветами: у юнита два материала
 *  (корпус и свечение) и около десяти draw calls вместо трёх десятков примитивов.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { PALETTE } from './theme';

/** Общий материал корпуса: цвет приходит из атрибута, поэтому все юниты рисуются одним состоянием. */
const BODY_MATERIAL = new THREE.MeshStandardMaterial({
  vertexColors: true,
  flatShading: true,
  roughness: 0.72,
  metalness: 0.18
});

/** Свечение (визоры, лампы, плазма): без освещения, чтобы блум ловил источник. */
const GLOW_MATERIAL = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false });

export interface UnitModel {
  group: THREE.Group;
  torso: THREE.Object3D;
  leftLeg: THREE.Object3D;
  rightLeg: THREE.Object3D;
  leftArm: THREE.Object3D;
  rightArm: THREE.Object3D;
  head: THREE.Object3D;
  weapon: THREE.Object3D;
  muzzle: THREE.Object3D;
  /** Части для эффекта гибели. */
  parts: THREE.Object3D[];
  /** Поза прицеливания: к чему стремимся при выстреле. */
  aimPose: { leftArm: number; rightArm: number; leftArmZ: number; weaponZ: number };
  /** Походная поза рук. */
  restPose: { leftArm: number; rightArm: number; leftArmZ: number; weaponZ: number };
}

interface Transform {
  x?: number;
  y?: number;
  z?: number;
  rx?: number;
  ry?: number;
  rz?: number;
  s?: number;
}

/** Вершинные цвета: один материал на всю фигуру. */
function paint(geometry: THREE.BufferGeometry, hex: number): THREE.BufferGeometry {
  const geo = geometry.index ? geometry.toNonIndexed() : geometry;
  const count = geo.getAttribute('position').count;
  const c = new THREE.Color(hex);
  const data = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    data[i * 3] = c.r;
    data[i * 3 + 1] = c.g;
    data[i * 3 + 2] = c.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(data, 3));
  if (!geo.getAttribute('uv')) geo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(count * 2), 2));
  return geo;
}

function placed(geometry: THREE.BufferGeometry, t: Transform): THREE.BufferGeometry {
  const matrix = new THREE.Matrix4();
  const quaternion = new THREE.Quaternion().setFromEuler(new THREE.Euler(t.rx ?? 0, t.ry ?? 0, t.rz ?? 0));
  const scale = t.s ?? 1;
  matrix.compose(new THREE.Vector3(t.x ?? 0, t.y ?? 0, t.z ?? 0), quaternion, new THREE.Vector3(scale, scale, scale));
  geometry.applyMatrix4(matrix);
  return geometry;
}

/** Сборщик части тела: копит геометрию и в конце отдаёт один-два меша. */
class Part {
  private body: THREE.BufferGeometry[] = [];
  private glow: THREE.BufferGeometry[] = [];

  add(geometry: THREE.BufferGeometry, hex: number, t: Transform = {}): this {
    this.body.push(paint(placed(geometry, t), hex));
    return this;
  }

  /** Светящийся элемент: визор, лампа, плазменный заряд. */
  light(geometry: THREE.BufferGeometry, hex: number, t: Transform = {}): this {
    this.glow.push(paint(placed(geometry, t), hex));
    return this;
  }

  build(castShadow = true): THREE.Group {
    const group = new THREE.Group();
    if (this.body.length) {
      const merged = mergeGeometries(this.body, false)!;
      this.body.forEach((geo) => geo.dispose());
      const mesh = new THREE.Mesh(merged, BODY_MATERIAL);
      mesh.castShadow = castShadow;
      mesh.receiveShadow = true;
      group.add(mesh);
    }
    if (this.glow.length) {
      const merged = mergeGeometries(this.glow, false)!;
      this.glow.forEach((geo) => geo.dispose());
      group.add(new THREE.Mesh(merged, GLOW_MATERIAL));
    }
    return group;
  }
}

const box = (w: number, h: number, d: number, bevel = 0) =>
  bevel > 0 ? new RoundedBoxGeometry(w, h, d, 2, Math.min(bevel, Math.min(w, h, d) / 2.2)) : new THREE.BoxGeometry(w, h, d);
const capsule = (r: number, len: number) => new THREE.CapsuleGeometry(r, len, 3, 8);
const cyl = (rt: number, rb: number, h: number, seg = 10) => new THREE.CylinderGeometry(rt, rb, h, seg);
const ball = (r: number, ws = 12, hs = 10) => new THREE.SphereGeometry(r, ws, hs);

/** Акцентные цвета отряда: полоса на шлеме, наплечник и фонарь. */
export const SOLDIER_ACCENTS = [0x3ee6c4, 0xffb347, 0xff6b6b, 0x8be9fd, 0xb46bff, 0x9dff6b] as const;

/** Индекс акцента по имени: одно имя — всегда один цвет, без состояния. */
export function accentIndex(name: string): number {
  let hash = 0;
  for (let i = 0; i < name.length; i++) hash = (hash * 31 + name.charCodeAt(i)) >>> 0;
  return hash % SOLDIER_ACCENTS.length;
}

/** Тир брони по проценту защиты: 0 — форма, 1 — кевлар, 2 — сплав. */
export function armorTier(armor: number): 0 | 1 | 2 {
  if (armor >= 40) return 2;
  if (armor > 0) return 1;
  return 0;
}

/**
 * Боец отряда. Силуэт как в X-COM: шлем с визором и «бровью», нагрудник с фаской,
 * наплечники, наколенники, берцы, ранец с баллонами и антенной, винтовка в двух руках.
 */
export function buildSoldier(armor = 0, accent = 0): UnitModel {
  const tier = armorTier(armor);
  const accentColor = SOLDIER_ACCENTS[accent % SOLDIER_ACCENTS.length];
  const suit = tier === 2 ? 0x4d6272 : tier === 1 ? 0x51646e : 0x566a60;
  const plate = tier === 2 ? 0x8ba4b5 : 0x74899a;
  const dark = 0x232c33;
  const skin = 0xc79a74;

  const group = new THREE.Group();

  const leg = (side: number) => {
    const part = new Part();
    const pivot = new THREE.Group();
    pivot.position.set(0.105 * side, 0.62, 0);
    part.add(capsule(0.072, 0.2), suit, { y: -0.15 });
    part.add(capsule(0.06, 0.18), suit, { y: -0.36 });
    part.add(box(0.15, 0.11, 0.26, 0.03), dark, { y: -0.55, z: 0.03 });
    part.add(box(0.16, 0.035, 0.27, 0.012), 0x11171b, { y: -0.59, z: 0.03 });
    if (tier >= 1) part.add(box(0.145, 0.1, 0.15, 0.03), plate, { y: -0.27, z: 0.015 });
    if (tier >= 2) part.add(box(0.14, 0.1, 0.14, 0.03), plate, { y: -0.42, z: 0.01 });
    pivot.add(part.build());
    return pivot;
  };
  const leftLeg = leg(-1);
  const rightLeg = leg(1);

  const hips = new Part();
  hips.add(box(0.29, 0.13, 0.21, 0.03), suit, { y: 0.63 });
  hips.add(box(0.31, 0.05, 0.23, 0.02), plate, { y: 0.69 });
  hips.add(box(0.08, 0.09, 0.06, 0.02), dark, { x: -0.11, y: 0.61, z: 0.11 });
  hips.add(box(0.08, 0.09, 0.06, 0.02), dark, { x: 0.11, y: 0.61, z: 0.11 });
  const hipsGroup = hips.build();

  const torso = new THREE.Group();
  torso.position.y = 0.82;
  const chest = new Part();
  chest.add(box(0.33, 0.36, 0.22, 0.05), suit);
  chest.add(cyl(0.072, 0.085, 0.05, 10), dark, { y: 0.2 });
  chest.add(box(0.06, 0.05, 0.23, 0.02), dark, { x: -0.1, y: 0.16 });
  chest.add(box(0.06, 0.05, 0.23, 0.02), dark, { x: 0.1, y: 0.16 });
  chest.add(box(0.28, 0.05, 0.2, 0.02), dark, { y: -0.17 });
  chest.add(box(0.07, 0.045, 0.02), accentColor, { x: 0.08, y: 0.1, z: 0.115 });
  if (tier >= 1) {
    chest.add(box(0.37, 0.24, 0.26, 0.06), plate, { y: 0.02, z: 0.005 });
    chest.add(box(0.08, 0.11, 0.07, 0.02), dark, { x: -0.12, y: -0.12, z: 0.12 });
    chest.add(box(0.08, 0.11, 0.07, 0.02), dark, { x: 0.12, y: -0.12, z: 0.12 });
  }
  if (tier >= 2) {
    chest.add(box(0.4, 0.08, 0.28, 0.03), plate, { y: 0.16 });
    chest.add(box(0.34, 0.26, 0.05, 0.02), plate, { y: 0.02, z: -0.13 });
    chest.light(box(0.05, 0.02, 0.02), accentColor, { x: 0.08, y: 0.1, z: 0.135 });
  }
  torso.add(chest.build());

  const backpack = new Part();
  backpack.add(box(0.24, 0.26, 0.12, 0.03), dark, { y: 0.02, z: -0.18 });
  backpack.add(cyl(0.042, 0.042, 0.19, 8), plate, { x: -0.065, y: 0.02, z: -0.235 });
  backpack.add(cyl(0.042, 0.042, 0.19, 8), plate, { x: 0.065, y: 0.02, z: -0.235 });
  backpack.add(cyl(0.006, 0.006, 0.26, 5), dark, { x: 0.09, y: 0.2, z: -0.19, rz: 0.2 });
  backpack.light(ball(0.015, 6, 5), accentColor, { x: 0.12, y: 0.32, z: -0.19 });
  torso.add(backpack.build());

  const head = new THREE.Group();
  head.position.y = 1.1;
  const skull = new Part();
  skull.add(cyl(0.045, 0.05, 0.09, 8), dark, { y: -0.075 });
  skull.add(ball(0.104, 14, 12), skin);
  skull.add(new THREE.SphereGeometry(0.124, 16, 12, 0, Math.PI * 2, 0, Math.PI / 1.8), tier >= 2 ? plate : 0x4b6069, {
    y: 0.016
  });
  skull.add(box(0.215, 0.03, 0.08, 0.012), tier >= 2 ? plate : 0x3a4c55, { y: 0.0, z: 0.062 });
  skull.add(box(0.19, 0.028, 0.02, 0.008), tier >= 2 ? plate : 0x3a4c55, { y: 0.048, z: 0.095 });
  skull.add(box(0.045, 0.05, 0.04, 0.015), dark, { x: -0.11, y: -0.008, z: 0.005 });
  skull.add(box(0.045, 0.05, 0.04, 0.015), dark, { x: 0.11, y: -0.008, z: 0.005 });
  skull.add(box(0.085, 0.05, 0.055, 0.02), dark, { y: -0.052, z: 0.082 });
  skull.add(box(0.025, 0.018, 0.18, 0.008), accentColor, { y: 0.108, z: -0.008 });
  skull.light(box(0.175, 0.05, 0.02), PALETTE.xcomVisor, { y: 0.008, z: 0.094 });
  head.add(skull.build());

  const shoulder = (side: number) => {
    const part = new Part();
    const pivot = new THREE.Group();
    pivot.position.set(0.215 * side, 0.95, 0);
    pivot.rotation.z = -0.14 * side;
    if (tier >= 1) {
      part.add(box(0.135, 0.095, 0.16, 0.035), plate, { y: 0.015 });
      part.add(box(0.1, 0.03, 0.11, 0.012), accentColor, { y: 0.065 });
    } else {
      part.add(ball(0.075, 10, 8), suit, { y: 0.01 });
    }
    pivot.add(part.build());
    return pivot;
  };
  const leftShoulder = shoulder(-1);
  const rightShoulder = shoulder(1);

  const arm = (side: number) => {
    const part = new Part();
    const pivot = new THREE.Group();
    pivot.position.set(0.225 * side, 0.94, 0);
    part.add(capsule(0.052, 0.15), suit, { y: -0.14 });
    part.add(capsule(0.046, 0.14), suit, { y: -0.31 });
    part.add(box(0.085, 0.09, 0.1, 0.025), dark, { y: -0.42, z: 0.02 });
    if (tier >= 2) part.add(box(0.095, 0.07, 0.11, 0.02), plate, { y: -0.28, z: 0.01 });
    pivot.add(part.build());
    return pivot;
  };
  const leftArm = arm(-1);
  const rightArm = arm(1);

  const weapon = new THREE.Group();
  weapon.position.set(0.1, 0.72, 0.2);
  weapon.scale.setScalar(1.15);
  weapon.rotation.y = -0.05;
  const gun = new Part();
  gun.add(box(0.07, 0.11, 0.34, 0.02), 0x333d45, { z: 0.04 });
  gun.add(box(0.055, 0.075, 0.21, 0.02), 0x3d4850, { z: 0.26 });
  gun.add(cyl(0.016, 0.016, 0.28, 8), 0x22282e, { y: 0.012, z: 0.4, rx: Math.PI / 2 });
  gun.add(cyl(0.024, 0.024, 0.055, 8), 0x2c343b, { y: 0.012, z: 0.54, rx: Math.PI / 2 });
  gun.add(box(0.045, 0.13, 0.075, 0.02), 0x2a3239, { y: -0.1, z: 0.05, rx: -0.18 });
  gun.add(box(0.06, 0.09, 0.16, 0.02), 0x2c343b, { z: -0.15 });
  gun.add(box(0.026, 0.03, 0.065, 0.008), 0x39424a, { y: 0.075, z: 0.1 });
  gun.light(box(0.016, 0.016, 0.018), accentColor, { y: 0.075, z: 0.125 });
  gun.light(box(0.028, 0.01, 0.045), 0x6ff0d4, { x: -0.028, y: 0.028, z: 0.06 });
  const muzzle = new THREE.Object3D();
  muzzle.position.set(0, 0.012, 0.58);
  weapon.add(gun.build(), muzzle);

  group.add(leftLeg, rightLeg, hipsGroup, torso, leftShoulder, rightShoulder, head, leftArm, rightArm, weapon);

  return {
    group,
    torso,
    leftLeg,
    rightLeg,
    leftArm,
    rightArm,
    head,
    weapon,
    muzzle,
    parts: [torso, head, leftArm, rightArm],
    restPose: { leftArm: -1.15, rightArm: -0.95, leftArmZ: 0.5, weaponZ: 0 },
    aimPose: { leftArm: -1.45, rightArm: -1.35, leftArmZ: 0.55, weaponZ: 0.05 }
  };
}

export type AlienKind = 'grey' | 'brute' | 'runner' | 'spitter' | 'warden' | 'seer' | 'drone' | 'overseer' | 'queen';

/** Внешний вид расы: масштаб, цвета и тип силуэта. */
const ALIEN_LOOK: Record<AlienKind, { scale: number; skin: number; skinDark: number; under: number; armor: number; eye: number; heavy: boolean }> = {
  grey: { scale: 1, skin: 0x8d9b96, skinDark: 0x7d8a86, under: 0x3d4a46, armor: 0x2c3a3a, eye: 0x9fe8ff, heavy: false },
  brute: { scale: 1.3, skin: 0x8c5a52, skinDark: 0x6f423c, under: 0x35201f, armor: 0x6b2f2c, eye: PALETTE.bruteVisor, heavy: true },
  runner: { scale: 0.95, skin: 0xa89a7a, skinDark: 0x8a7c5c, under: 0x4a4030, armor: 0x3a3020, eye: 0xffd166, heavy: false },
  spitter: { scale: 1.05, skin: 0x6f8f5a, skinDark: 0x557044, under: 0x2f3d26, armor: 0x3d4a2c, eye: 0xa6ff5c, heavy: false },
  warden: { scale: 1.35, skin: 0x7a6a72, skinDark: 0x5f5259, under: 0x2e2a33, armor: 0x5a4a62, eye: 0xc48bff, heavy: true },
  seer: { scale: 1.1, skin: 0x9a8fb8, skinDark: 0x7d72a0, under: 0x332c44, armor: 0x4a3d6b, eye: 0xd9a6ff, heavy: false },
  drone: { scale: 0.72, skin: 0x7f8f9a, skinDark: 0x66747e, under: 0x2a343a, armor: 0x39474e, eye: 0xff7a4d, heavy: false },
  overseer: { scale: 1.22, skin: 0x6f7d9a, skinDark: 0x56617a, under: 0x232a3a, armor: 0x3a4a6b, eye: 0xff4d6d, heavy: true },
  queen: { scale: 1.6, skin: 0x5f4a6b, skinDark: 0x473650, under: 0x2a1d33, armor: 0x3d2a4a, eye: 0xff3d8a, heavy: true }
};

/** Пришелец: у каждой расы свой силуэт, масштаб и свечение. */
export function buildAlien(kind: AlienKind | string): UnitModel {
  const id = (kind in ALIEN_LOOK ? kind : 'grey') as AlienKind;
  const look = ALIEN_LOOK[id];
  const group = new THREE.Group();
  const isBrute = look.heavy;
  const s = look.scale;
  const skin = look.skin;
  const skinDark = look.skinDark;
  const under = look.under;
  const armorPlate = look.armor;
  const eyeGlow = look.eye;

  const leg = (side: number) => {
    const part = new Part();
    const pivot = new THREE.Group();
    pivot.position.set(0.115 * s * side, 0.46 * s, 0);
    part.add(capsule(0.07 * s, 0.18 * s), isBrute ? under : skin, { y: -0.13 * s });
    part.add(capsule(0.055 * s, 0.16 * s), isBrute ? under : skin, { y: -0.31 * s });
    part.add(box(0.17 * s, 0.1 * s, 0.24 * s, 0.03), armorPlate, { y: -0.42 * s, z: 0.03 * s });
    if (isBrute) part.add(box(0.16 * s, 0.13 * s, 0.19 * s, 0.03), armorPlate, { y: -0.24 * s, z: 0.01 });
    pivot.add(part.build());
    return pivot;
  };
  const leftLeg = leg(-1);
  const rightLeg = leg(1);

  const torso = new THREE.Group();
  torso.position.y = (isBrute ? 0.74 : 0.72) * s;
  const chest = new Part();
  if (isBrute) {
    chest.add(box(0.46 * s, 0.4 * s, 0.3 * s, 0.06), under);
    chest.add(box(0.53 * s, 0.17 * s, 0.35 * s, 0.05), armorPlate, { y: 0.12 * s });
    chest.add(box(0.35 * s, 0.1 * s, 0.34 * s, 0.03), armorPlate, { y: -0.1 * s });
    chest.add(cyl(0.06 * s, 0.07 * s, 0.14 * s, 8), skinDark, { y: 0.02 * s, z: 0.17 * s, rx: Math.PI / 2 });
    chest.light(box(0.13 * s, 0.03 * s, 0.02), eyeGlow, { y: 0.02 * s, z: 0.24 * s });
    chest.add(new THREE.TorusGeometry(0.11 * s, 0.022 * s, 5, 12), under, { x: -0.2 * s, y: 0.06 * s, z: 0.1 * s, ry: 1.2 });
  } else {
    // Ребристый корпус «Серого»: три сегмента разной ширины.
    chest.add(box(0.3, 0.17, 0.21, 0.05), skin, { y: 0.09 });
    chest.add(box(0.27, 0.14, 0.2, 0.045), skin, { y: -0.04 });
    chest.add(box(0.23, 0.12, 0.18, 0.04), skin, { y: -0.15 });
    chest.add(box(0.32, 0.055, 0.22, 0.02), under, { y: 0.19 });
    chest.add(box(0.05, 0.05, 0.02), skinDark, { y: 0.05, z: 0.105 });
    chest.light(box(0.05, 0.02, 0.02), 0x7be0c0, { y: 0, z: 0.11 });
  }
  torso.add(chest.build());

  const head = new THREE.Group();
  head.position.y = (isBrute ? 1.08 : 1.05) * s;
  const skull = new Part();
  if (isBrute) {
    skull.add(cyl(0.1 * s, 0.14 * s, 0.14 * s, 8), skinDark, { y: -0.06 * s });
    skull.add(box(0.25 * s, 0.19 * s, 0.23 * s, 0.06), skin, { y: 0.05 * s });
    skull.add(box(0.2 * s, 0.06 * s, 0.04 * s, 0.015), armorPlate, { y: 0.14 * s, z: 0.06 * s });
    skull.add(box(0.17 * s, 0.07 * s, 0.06 * s, 0.02), armorPlate, { y: -0.04 * s, z: 0.1 * s });
    skull.add(box(0.03 * s, 0.05 * s, 0.03 * s), 0xd9cdb4, { x: -0.09 * s, y: -0.02 * s, z: 0.12 * s, rx: 0.4 });
    skull.add(box(0.03 * s, 0.05 * s, 0.03 * s), 0xd9cdb4, { x: 0.09 * s, y: -0.02 * s, z: 0.12 * s, rx: 0.4 });
    skull.light(box(0.2 * s, 0.035 * s, 0.02), eyeGlow, { y: 0.055 * s, z: 0.125 * s });
  } else {
    skull.add(ball(0.2 * s, 16, 14), skin, { y: 0.02 * s });
    skull.add(ball(0.19 * s, 12, 10), skin, { y: 0.11 * s, s: 1.06 });
    // Затылочный гребень: силуэт перестаёт быть «шариком».
    skull.add(box(0.06 * s, 0.26 * s, 0.1 * s, 0.02), skinDark, { y: 0.04 * s, z: -0.12 * s, rx: -0.25 });
    const eye = (side: number) => {
      const eyeball = ball(0.07 * s, 12, 10);
      eyeball.scale(1.25, 1.05, 0.7);
      skull.add(eyeball, 0x080c0e, { x: 0.082 * s * side, y: 0.012 * s, z: 0.145 * s });
      skull.light(ball(0.014 * s, 8, 6), 0xbfe9ff, { x: 0.105 * s * side, y: 0.04 * s, z: 0.19 * s });
    };
    eye(-1);
    eye(1);
    skull.add(box(0.07 * s, 0.02 * s, 0.03 * s), under, { y: -0.1 * s, z: 0.155 * s });
    skull.add(ball(0.04 * s, 8, 6), skinDark, { y: 0.05 * s, z: -0.2 * s });
    skull.light(ball(0.022 * s, 8, 6), PALETTE.alienImplant, { y: 0.05 * s, z: -0.23 * s });
  }
  head.add(skull.build());

  const arm = (side: number) => {
    const part = new Part();
    const pivot = new THREE.Group();
    pivot.position.set(0.215 * s * side, 0.87 * s, 0);
    part.add(capsule(0.05 * s, 0.16 * s), isBrute ? under : skin, { y: -0.12 * s });
    part.add(capsule(0.045 * s, 0.14 * s), isBrute ? under : skin, { y: -0.28 * s });
    part.add(box(0.075 * s, 0.075 * s, 0.095 * s, 0.02), isBrute ? armorPlate : skin, { y: -0.38 * s, z: 0.01 });
    if (!isBrute) {
      for (let i = -1; i <= 1; i++) part.add(box(0.014, 0.07, 0.014), skinDark, { x: i * 0.026, y: -0.43 * s, z: 0.02 });
    }
    if (isBrute) part.add(box(0.14 * s, 0.1 * s, 0.16 * s, 0.03), armorPlate, { y: 0.02 * s });
    pivot.add(part.build());
    return pivot;
  };
  const leftArm = arm(-1);
  const rightArm = arm(1);

  const weapon = new THREE.Group();
  weapon.position.set(0.15 * s, 0.62 * s, 0.2 * s);
  const gun = new Part();
  gun.add(box(0.07 * s, 0.1 * s, (isBrute ? 0.5 : 0.3) * s, 0.02), armorPlate);
  gun.add(cyl(0.028 * s, 0.04 * s, 0.16 * s, 8), 0x22282e, { y: 0.01 * s, z: (isBrute ? 0.32 : 0.22) * s, rx: Math.PI / 2 });
  gun.light(box(0.03 * s, 0.03 * s, 0.12 * s), isBrute ? eyeGlow : 0x7be0c0, { y: 0.06 * s, z: 0.04 * s });
  gun.light(cyl(0.02 * s, 0.02 * s, 0.03 * s, 8), isBrute ? eyeGlow : 0x9fe8ff, {
    y: 0.01 * s,
    z: (isBrute ? 0.41 : 0.31) * s,
    rx: Math.PI / 2
  });
  const muzzle = new THREE.Object3D();
  muzzle.position.set(0, 0.01 * s, (isBrute ? 0.44 : 0.34) * s);
  weapon.add(gun.build(), muzzle);

  if (isBrute) {
    const pad = new Part();
    pad.add(box(0.56 * s, 0.12 * s, 0.32 * s, 0.05), armorPlate, { y: 0.93 * s });
    pad.add(box(0.18 * s, 0.07 * s, 0.18 * s, 0.03), under, { y: 1.01 * s });
    pad.add(box(0.1 * s, 0.025 * s, 0.09 * s, 0.01), 0xd9cdb4, { x: -0.17 * s, y: 1.0 * s, z: 0.05 * s });
    group.add(pad.build());
  }

  // Отличительные детали расы: по силуэту врага видно с первого взгляда.
  if (id === 'spitter') {
    const sac = new Part();
    sac.add(ball(0.17 * s, 12, 10), 0x4f7a3a, { y: 0.66 * s, z: -0.2 * s, s: 1.1 });
    sac.light(ball(0.06 * s, 8, 6), 0xa6ff5c, { y: 0.7 * s, z: -0.28 * s });
    group.add(sac.build());
  }
  if (id === 'warden') {
    const shield = new Part();
    shield.add(box(0.1 * s, 0.5 * s, 0.42 * s, 0.04), armorPlate, { x: -0.34 * s, y: 0.62 * s, z: 0.06 * s, rz: 0.1 });
    shield.light(box(0.03 * s, 0.3 * s, 0.05 * s), eyeGlow, { x: -0.4 * s, y: 0.62 * s, z: 0.06 * s });
    group.add(shield.build());
  }
  if (id === 'seer') {
    const crown = new Part();
    crown.add(new THREE.TorusGeometry(0.16 * s, 0.018 * s, 5, 16), 0x6b5a94, { y: 1.28 * s, rx: Math.PI / 2 });
    crown.light(ball(0.045 * s, 8, 6), eyeGlow, { y: 1.31 * s });
    group.add(crown.build());
  }
  if (id === 'runner') {
    const antenna = new Part();
    antenna.add(cyl(0.008, 0.008, 0.22 * s, 5), skinDark, { x: -0.07 * s, y: 1.22 * s, z: -0.02 * s, rz: 0.25 });
    antenna.add(cyl(0.008, 0.008, 0.22 * s, 5), skinDark, { x: 0.07 * s, y: 1.22 * s, z: -0.02 * s, rz: -0.25 });
    antenna.light(ball(0.016 * s, 6, 5), eyeGlow, { x: -0.11 * s, y: 1.33 * s });
    antenna.light(ball(0.016 * s, 6, 5), eyeGlow, { x: 0.11 * s, y: 1.33 * s });
    group.add(antenna.build());
  }

  group.add(leftLeg, rightLeg, torso, head, leftArm, rightArm, weapon);

  return {
    group,
    torso,
    leftLeg,
    rightLeg,
    leftArm,
    rightArm,
    head,
    weapon,
    muzzle,
    parts: [torso, head, leftArm, rightArm],
    restPose: { leftArm: 0.1, rightArm: -0.1, leftArmZ: 0.06, weaponZ: 0 },
    aimPose: { leftArm: -1.05, rightArm: -1.2, leftArmZ: 0.5, weaponZ: 0.05 }
  };
}

export const treeTrunkGeometry = () => new THREE.CylinderGeometry(0.07, 0.12, 0.9, 6);
export const treeCrownGeometry = () => new THREE.IcosahedronGeometry(0.52, 0);
export const rockGeometry = () => new THREE.IcosahedronGeometry(0.34, 0);

/** Слияние раскрашенных кусков в одну геометрию: деталь без лишних draw calls. */
function assembled(items: { geo: THREE.BufferGeometry; color: number; t?: Transform }[]): THREE.BufferGeometry {
  const parts = items.map((item) => paint(placed(item.geo, item.t ?? {}), item.color));
  const merged = mergeGeometries(parts, false)!;
  parts.forEach((geo) => geo.dispose());
  return merged;
}

/** Ящик: доски, металлические ленты и уголки. */
export const crateGeometry = () =>
  assembled([
    { geo: box(0.72, 0.62, 0.72, 0.02), color: 0x7a5730 },
    { geo: box(0.75, 0.07, 0.75, 0.01), color: 0x3d3225, t: { y: 0.2 } },
    { geo: box(0.75, 0.07, 0.75, 0.01), color: 0x3d3225, t: { y: -0.2 } },
    { geo: box(0.08, 0.64, 0.08, 0.01), color: 0x2f2a22, t: { x: -0.34, z: 0.34 } },
    { geo: box(0.08, 0.64, 0.08, 0.01), color: 0x2f2a22, t: { x: 0.34, z: 0.34 } },
    { geo: box(0.08, 0.64, 0.08, 0.01), color: 0x2f2a22, t: { x: -0.34, z: -0.34 } },
    { geo: box(0.08, 0.64, 0.08, 0.01), color: 0x2f2a22, t: { x: 0.34, z: -0.34 } }
  ]);

/** Бочка: рёбра жёсткости и предупреждающая полоса. */
export const barrelGeometry = () =>
  assembled([
    { geo: cyl(0.28, 0.28, 0.72, 12), color: 0x7a3b2a },
    { geo: cyl(0.295, 0.295, 0.06, 12), color: 0x33302c, t: { y: 0.24 } },
    { geo: cyl(0.295, 0.295, 0.06, 12), color: 0x33302c, t: { y: -0.24 } },
    { geo: cyl(0.285, 0.285, 0.1, 12), color: 0xc9a83c, t: { y: 0.02 } },
    { geo: cyl(0.2, 0.2, 0.02, 12), color: 0x2a2622, t: { y: 0.36 } }
  ]);

/** Стена: бетонная плита с панелями и верхней крышкой. */
export const wallGeometry = () =>
  assembled([
    { geo: box(0.92, 1.15, 0.28, 0.02), color: 0x67757f },
    { geo: box(0.96, 0.06, 0.32, 0.01), color: 0x4a555d, t: { y: 0.57 } },
    { geo: box(0.94, 0.05, 0.3, 0.01), color: 0x515c65, t: { y: 0.18 } },
    { geo: box(0.94, 0.05, 0.3, 0.01), color: 0x515c65, t: { y: -0.2 } },
    { geo: box(0.06, 1.15, 0.3, 0.01), color: 0x4d5860, t: { x: -0.44 } },
    { geo: box(0.06, 1.15, 0.3, 0.01), color: 0x4d5860, t: { x: 0.44 } }
  ]);

export const debrisGeometry = () => new THREE.BoxGeometry(0.5, 0.16, 0.34);

/** Кустик травы: три скрещённых плоскости — дёшево и читается в изометрии. */
export const grassTuftGeometry = () => {
  const planes: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 2; i++) {
    const plane = new THREE.PlaneGeometry(0.42, 0.3);
    plane.translate(0, 0.15, 0);
    plane.rotateY((i / 2) * Math.PI);
    planes.push(plane);
  }
  return mergeGeometries(planes, false)!;
};

/** Обломки корабля пришельцев: наклонённая «тарелка» с эмиссивным кольцом. */
export function buildUfoWreck(): THREE.Group {
  const group = new THREE.Group();
  const hull = new THREE.MeshStandardMaterial({ color: 0x4a5761, metalness: 0.25, roughness: 0.55 });
  const body = new THREE.Mesh(new THREE.CylinderGeometry(1.5, 1.15, 0.42, 18), hull);
  body.castShadow = true;
  body.receiveShadow = true;
  const dome = new THREE.Mesh(
    new THREE.SphereGeometry(0.85, 18, 12, 0, Math.PI * 2, 0, Math.PI / 2),
    new THREE.MeshStandardMaterial({ color: 0x5a6b77, metalness: 0.3, roughness: 0.45 })
  );
  dome.position.y = 0.2;
  dome.scale.set(1.05, 0.6, 1.05);
  dome.castShadow = true;
  const ring = new THREE.Mesh(
    new THREE.TorusGeometry(1.45, 0.05, 8, 32),
    new THREE.MeshBasicMaterial({ color: 0x66f0d0, toneMapped: false })
  );
  ring.rotation.x = Math.PI / 2;
  ring.position.y = 0.02;
  const glow = new THREE.Mesh(
    new THREE.CircleGeometry(1.1, 20),
    new THREE.MeshBasicMaterial({ color: 0x4de8c8, transparent: true, opacity: 0.16 })
  );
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
  sprite.scale.set(0.52, 0.085, 1);
  sprite.center.set(0.5, 0);

  const draw = (hp: number, maxHp: number, faction: 'xcom' | 'alien') => {
    ctx.clearRect(0, 0, 96, 16);
    ctx.fillStyle = 'rgba(4,10,12,0.9)';
    ctx.fillRect(0, 0, 96, 16);
    ctx.strokeStyle = 'rgba(96,180,164,0.65)';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(1, 1, 94, 14);
    const ratio = Math.max(0, Math.min(1, hp / maxHp));
    const fill = faction === 'alien' ? (ratio > 0.5 ? '#d9553c' : '#c02a3c') : ratio > 0.5 ? '#2fbf7a' : ratio > 0.25 ? '#d99a2b' : '#c8402f';
    ctx.fillStyle = fill;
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
