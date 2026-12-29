/** Общий набор для процедурных low-poly моделей: материалы, детали, сборка и акценты отряда. */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';

/** Общий материал корпуса: цвет приходит из атрибута, поэтому все юниты рисуются одним состоянием. */
export const BODY_MATERIAL = new THREE.MeshStandardMaterial({
  vertexColors: true,
  flatShading: true,
  roughness: 0.72,
  metalness: 0.18
});

/** Свечение (визоры, лампы, плазма): без освещения, чтобы блум ловил источник. */
export const GLOW_MATERIAL = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false });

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
  /** Гибкая часть (антенна, трубки): покачивается от ветра в такт анимации. */
  sway?: THREE.Object3D;
  /** Части для эффекта гибели. */
  parts: THREE.Object3D[];
  /** Поза прицеливания: к чему стремимся при выстреле. */
  aimPose: { leftArm: number; rightArm: number; leftArmZ: number; weaponZ: number };
  /** Походная поза рук. */
  restPose: { leftArm: number; rightArm: number; leftArmZ: number; weaponZ: number };
}

export interface Transform {
  x?: number;
  y?: number;
  z?: number;
  rx?: number;
  ry?: number;
  rz?: number;
  s?: number;
}

/** Вершинные цвета: один материал на всю фигуру. */
export function paint(geometry: THREE.BufferGeometry, hex: number): THREE.BufferGeometry {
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

export function placed(geometry: THREE.BufferGeometry, t: Transform): THREE.BufferGeometry {
  const matrix = new THREE.Matrix4();
  const quaternion = new THREE.Quaternion().setFromEuler(new THREE.Euler(t.rx ?? 0, t.ry ?? 0, t.rz ?? 0));
  const scale = t.s ?? 1;
  matrix.compose(new THREE.Vector3(t.x ?? 0, t.y ?? 0, t.z ?? 0), quaternion, new THREE.Vector3(scale, scale, scale));
  geometry.applyMatrix4(matrix);
  return geometry;
}

/** Сборщик части тела: копит геометрию и в конце отдаёт один-два меша. */
export class Part {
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

export const box = (w: number, h: number, d: number, bevel = 0) => {
  if (bevel <= 0) return new THREE.BoxGeometry(w, h, d);
  const radius = Math.min(bevel, Math.min(w, h, d) / 2.2);
  // Крупные детали — мягкая фаска в два сегмента, мелкие — в один: меньше треугольников.
  return new RoundedBoxGeometry(w, h, d, bevel >= 0.04 ? 2 : 1, radius);
};
export const capsule = (r: number, len: number) => new THREE.CapsuleGeometry(r, len, 3, 8);
export const cyl = (rt: number, rb: number, h: number, seg = 10) => new THREE.CylinderGeometry(rt, rb, h, seg);
export const ball = (r: number, ws = 12, hs = 10) => new THREE.SphereGeometry(r, ws, hs);
export const cone = (r: number, h: number, seg = 8) => new THREE.ConeGeometry(r, h, seg);
export const torus = (r: number, tube: number, seg = 8, rad = 14) => new THREE.TorusGeometry(r, tube, seg, rad);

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
