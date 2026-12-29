/** Модели и пропсы боя: вход для сцены. Постройка юнитов — в soldierModel.ts и alienModel.ts.
 *
 *  Геометрия частей сливается в один меш с вершинными цветами: у юнита два материала
 *  (корпус и свечение) и около десяти draw calls вместо трёх десятков примитивов.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { box, cyl, paint, placed, type Transform } from './modelKit';

export { buildSoldier } from './soldierModel';
export { buildAlien } from './alienModel';
export { SOLDIER_ACCENTS, accentIndex, armorTier } from './modelKit';
export type { UnitModel } from './modelKit';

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
