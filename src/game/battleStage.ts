/** Построение сцены боя: рельеф, пропсы, трава, туман и корпус НЛО. */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { BattleState, GroundKind, Tile } from '../logic/types';
import type { SceneEngine } from './engine';
import {
  barrelGeometry,
  buildUfoWreck,
  crateGeometry,
  debrisGeometry,
  grassTuftGeometry,
  rockGeometry,
  treeCrownGeometry,
  treeTrunkGeometry,
  wallGeometry
} from './models';
import { createGlowTexture, createGrassTexture, createGroundTexture } from './textures';
import { LEVEL_HEIGHT, PALETTE } from './theme';

export const tileTop = (tile: Tile | null): number => (tile ? 0.18 + tile.height * LEVEL_HEIGHT : 0.18);

/** Поля сцены, нужные сборщикам рельефа, пропсов, травы и тумана. */
export interface StageHost {
  engine: SceneEngine;
  terrainParts: { mesh: THREE.Mesh; tiles: number[]; base: Float32Array; factors: Float32Array }[];
  mapSize: { w: number; h: number };
  objects: { mesh: THREE.InstancedMesh; tiles: number[]; matrices: THREE.Matrix4[] }[];
  grass: THREE.InstancedMesh | null;
  mist: THREE.Points | null;
}

export function buildTerrain(ctx: StageHost, state: BattleState) {
  for (const part of ctx.terrainParts) {
    ctx.engine.scene.remove(part.mesh);
    part.mesh.geometry.dispose();
    (part.mesh.material as THREE.Material).dispose();
  }
  ctx.terrainParts = [];
  for (const obj of ctx.objects) {
    ctx.engine.scene.remove(obj.mesh);
    obj.mesh.geometry.dispose();
    (obj.mesh.material as THREE.Material).dispose();
  }
  ctx.objects = [];

  const { map } = state;
  ctx.mapSize = { w: map.w, h: map.h };
  const groups = new Map<GroundKind, { geos: THREE.BufferGeometry[]; tiles: number[] }>();

  map.tiles.forEach((tile, i) => {
    const x = i % map.w;
    const y = Math.floor(i / map.w);
    const top = tileTop(tile);
    const geo = new THREE.BoxGeometry(1, top + 0.4, 1);
    geo.translate(x - map.w / 2 + 0.5, (top - 0.4) / 2, y - map.h / 2 + 0.5);
    const group = groups.get(tile.ground) ?? { geos: [], tiles: [] };
    group.geos.push(geo);
    group.tiles.push(i);
    groups.set(tile.ground, group);
  });

  for (const [kind, group] of groups) {
    const merged = mergeGeometries(group.geos, false)!;
    group.geos.forEach((geo) => geo.dispose());
    const base = new Float32Array(merged.getAttribute('position').count * 3);
    group.tiles.forEach((tileIndex, tileOrder) => {
      const tx = tileIndex % map.w;
      const ty = Math.floor(tileIndex / map.w);
      const tone = 0.94 + Math.sin(tx * 1.7 + ty * 2.3) * 0.05;
      for (let v = 0; v < 24; v++) {
        const offset = (tileOrder * 24 + v) * 3;
        // Боковые грани чуть темнее верхней — читается как откос.
        const side = v >= 8 && v < 12 ? 1 : 0.9;
        base[offset] = tone * side;
        base[offset + 1] = tone * side;
        base[offset + 2] = tone * side;
      }
    });
    merged.setAttribute('color', new THREE.Float32BufferAttribute(base.slice(), 3));

    const material = new THREE.MeshStandardMaterial({
      map: createGroundTexture(kind),
      vertexColors: true,
      roughness: 0.95,
      metalness: kind === 'metal' ? 0.45 : 0.05
    });
    const mesh = new THREE.Mesh(merged, material);
    mesh.receiveShadow = true;
    mesh.matrixAutoUpdate = false;
    mesh.updateMatrix();
    // На большой карте тени от рельефа слишком дороги: объекты тень дают, земля — нет.
    mesh.castShadow = group.tiles.length < 2500;
    ctx.engine.scene.add(mesh);
    ctx.terrainParts.push({ mesh, tiles: group.tiles, base, factors: new Float32Array(group.tiles.length).fill(-1) });
  }

  const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(map.w * 3, map.h * 3),
    new THREE.MeshStandardMaterial({ color: 0x0b1418, roughness: 1 })
  );
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -0.42;
  ground.receiveShadow = true;
  ground.matrixAutoUpdate = false;
  ground.updateMatrix();
  ctx.engine.scene.add(ground);

  buildObjects(ctx, state);
  buildUfo(ctx, state);
  buildGrass(ctx, state);
  buildMist(ctx, state);
}

/** Низкий туман: одно облако точек на всю карту, плывёт медленно в такт времени сцены. */
export function buildMist(ctx: StageHost, state: BattleState) {
  if (ctx.mist) {
    ctx.engine.scene.remove(ctx.mist);
    ctx.mist.geometry.dispose();
    const old = ctx.mist.material as THREE.PointsMaterial;
    old.map?.dispose();
    old.dispose();
    ctx.mist = null;
  }
  const { map } = state;
  const count = 140;
  const positions = new Float32Array(count * 3);
  let seed = map.w * 131 + map.h * 17 + 7;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed & 0xffff) / 0xffff;
  };
  for (let i = 0; i < count; i++) {
    positions[i * 3] = (rand() - 0.5) * (map.w - 2);
    positions[i * 3 + 1] = 0.35 + rand() * 0.85;
    positions[i * 3 + 2] = (rand() - 0.5) * (map.h - 2);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  const mat = new THREE.PointsMaterial({
    map: createGlowTexture('190,225,255'),
    color: 0xbcd8ff,
    size: 7,
    transparent: true,
    opacity: 0.07,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    sizeAttenuation: true
  });
  const points = new THREE.Points(geo, mat);
  points.frustumCulled = false;
  points.renderOrder = 3;
  ctx.engine.scene.add(points);
  ctx.mist = points;
}

/** Кустики травы: одна инстанс-геометрия на всю карту, без тени — только приём. */
export function buildGrass(ctx: StageHost, state: BattleState) {
  if (ctx.grass) {
    ctx.engine.scene.remove(ctx.grass);
    ctx.grass.geometry.dispose();
    (ctx.grass.material as THREE.Material).dispose();
    ctx.grass = null;
  }
  const { map } = state;
  const spots: THREE.Matrix4[] = [];
  map.tiles.forEach((tile, i) => {
    if (tile.ground !== 'grass' || tile.object) return;
    if (i % 6 !== 0) return;
    const x = i % map.w;
    const y = Math.floor(i / map.w);
    const yaw = (((i * 37) % 100) / 100) * Math.PI;
    const scale = 0.55 + (((i * 13) % 45) / 100);
    spots.push(
      new THREE.Matrix4().compose(
        new THREE.Vector3(x - map.w / 2 + 0.5, tileTop(tile), y - map.h / 2 + 0.5),
        new THREE.Quaternion().setFromEuler(new THREE.Euler(0, yaw, 0)),
        new THREE.Vector3(scale, scale, scale)
      )
    );
  });
  if (!spots.length) return;
  const material = new THREE.MeshStandardMaterial({
    map: createGrassTexture(),
    color: 0xffffff,
    side: THREE.DoubleSide,
    roughness: 1,
    alphaTest: 0.4,
    transparent: false
  });
  const mesh = new THREE.InstancedMesh(grassTuftGeometry(), material, spots.length);
  const tint = new THREE.Color();
  spots.forEach((matrix, i) => {
    mesh.setMatrixAt(i, matrix);
    const shade = 0.85 + ((i * 29) % 40) / 260;
    tint.setHex(i % 3 === 0 ? 0xa8cf92 : 0x86b47a).multiplyScalar(shade);
    mesh.setColorAt(i, tint);
  });
  mesh.instanceMatrix.needsUpdate = true;
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  mesh.receiveShadow = true;
  mesh.matrixAutoUpdate = false;
  mesh.updateMatrix();
  ctx.engine.scene.add(mesh);
  ctx.grass = mesh;
}

export function buildObjects(ctx: StageHost, state: BattleState) {
  const { map } = state;
  const groups: Record<string, { geometry: THREE.BufferGeometry; color: number; metalness?: number }> = {
    tree: { geometry: treeTrunkGeometry(), color: PALETTE.treeTrunk },
    crown: { geometry: treeCrownGeometry(), color: PALETTE.treeCrown },
    rock: { geometry: rockGeometry(), color: PALETTE.rock },
    crate: { geometry: crateGeometry(), color: 0xffffff },
    barrel: { geometry: barrelGeometry(), color: 0xffffff, metalness: 0.35 },
    wall: { geometry: wallGeometry(), color: 0xffffff, metalness: 0.2 },
    'ufo-wall': { geometry: wallGeometry(), color: 0xb9c8d2, metalness: 0.7 },
    debris: { geometry: debrisGeometry(), color: 0x555c60 }
  };

  const placements: Record<string, { tile: number; matrix: THREE.Matrix4; color?: number }[]> = {};
  for (const key of Object.keys(groups)) placements[key] = [];

  // Центр корпуса НЛО: кольцо обшивки выставляется по касательной.
  let metalSum = 0;
  let metalX = 0;
  let metalZ = 0;
  map.tiles.forEach((tile, i) => {
    if (tile.ground !== 'metal') return;
    metalSum += 1;
    metalX += (i % map.w) - map.w / 2 + 0.5;
    metalZ += Math.floor(i / map.w) - map.h / 2 + 0.5;
  });
  const hullX = metalSum ? metalX / metalSum : 0;
  const hullZ = metalSum ? metalZ / metalSum : 0;

  map.tiles.forEach((tile, i) => {
    if (!tile.object) return;
    const x = i % map.w;
    const y = Math.floor(i / map.w);
    const wx = x - map.w / 2 + 0.5;
    const wz = y - map.h / 2 + 0.5;
    const top = tileTop(tile);
    const yaw = ((i * 53) % 100) / 100 * Math.PI * 2;
    const matrix = new THREE.Matrix4();

    if (tile.object === 'tree') {
      matrix.compose(new THREE.Vector3(wx, top + 0.42, wz), new THREE.Quaternion(), new THREE.Vector3(1, 1, 1));
      placements.tree.push({ tile: i, matrix: matrix.clone() });
      // Три слоя кроны: снизу темнее и шире, сверху светлее — объём без доп. геометрии.
      const layers = [
        { y: 0.86, s: 1.0, c: 0x2b5230, dx: 0, dz: 0 },
        { y: 1.12, s: 0.74, c: 0x3a6b3c, dx: 0.06, dz: -0.05 },
        { y: 1.3, s: 0.46, c: 0x4a7f45, dx: -0.04, dz: 0.04 }
      ];
      for (const layer of layers) {
        const crownMatrix = new THREE.Matrix4().compose(
          new THREE.Vector3(wx + layer.dx, top + layer.y, wz + layer.dz),
          new THREE.Quaternion().setFromEuler(new THREE.Euler(0, yaw, 0)),
          new THREE.Vector3(layer.s, layer.s * 1.1, layer.s)
        );
        placements.crown.push({ tile: i, matrix: crownMatrix, color: layer.c });
      }
    } else if (tile.object === 'wall') {
      matrix.compose(
        new THREE.Vector3(wx, top + 0.55, wz),
        new THREE.Quaternion().setFromEuler(new THREE.Euler(0, yaw, 0)),
        new THREE.Vector3(1, 1, 1)
      );
      placements.wall.push({ tile: i, matrix });
    } else if (tile.object === 'ufo-wall') {
      const tangent = Math.atan2(wz - hullZ, wx - hullX) + Math.PI / 2;
      matrix.compose(
        new THREE.Vector3(wx, top + 0.62, wz),
        new THREE.Quaternion().setFromEuler(new THREE.Euler(0, tangent, 0)),
        new THREE.Vector3(2.6, 1.25, 0.45)
      );
      placements['ufo-wall'].push({ tile: i, matrix });
    } else if (tile.object === 'crate' || tile.object === 'barrel' || tile.object === 'rock' || tile.object === 'debris') {
      const key = tile.object;
      const scale = key === 'rock' ? 0.9 + ((i * 17) % 30) / 100 : 1;
      matrix.compose(
        new THREE.Vector3(wx, top + (key === 'crate' ? 0.3 : key === 'barrel' ? 0.36 : key === 'rock' ? 0.2 : 0.05), wz),
        new THREE.Quaternion().setFromEuler(new THREE.Euler(0, yaw, 0)),
        new THREE.Vector3(scale, scale, scale)
      );
      placements[key].push({ tile: i, matrix });
    }
  });

  for (const [key, list] of Object.entries(placements)) {
    if (!list.length) continue;
    const cfg = groups[key];
    const material = new THREE.MeshStandardMaterial({
      color: cfg.color,
      // Цвета вершин есть только у детализированных пропсов (ящик, бочка, стена).
      vertexColors: Boolean(cfg.geometry.getAttribute('color')),
      flatShading: true,
      roughness: 0.85,
      metalness: cfg.metalness ?? 0.1
    });
    const mesh = new THREE.InstancedMesh(cfg.geometry, material, list.length);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    const tint = new THREE.Color();
    list.forEach((entry, i) => {
      mesh.setMatrixAt(i, entry.matrix);
      if (entry.color !== undefined) {
        tint.setHex(entry.color);
        mesh.setColorAt(i, tint);
      }
    });
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.instanceMatrix.needsUpdate = true;
    // Статика: матрицы не пересчитываются каждый кадр.
    mesh.matrixAutoUpdate = false;
    mesh.updateMatrix();
    ctx.engine.scene.add(mesh);
    ctx.objects.push({ mesh, tiles: list.map((entry) => entry.tile), matrices: list.map((entry) => entry.matrix) });
  }
}

export function buildUfo(ctx: StageHost, state: BattleState) {
  const { map } = state;
  let cx = 0;
  let cz = 0;
  let count = 0;
  map.tiles.forEach((tile, i) => {
    if (tile.ground !== 'metal') return;
    cx += (i % map.w) - map.w / 2 + 0.5;
    cz += Math.floor(i / map.w) - map.h / 2 + 0.5;
    count++;
  });
  if (!count) return;
  cx /= count;
  cz /= count;
  const wreck = buildUfoWreck();
  wreck.position.set(cx, 0.02, cz);
  wreck.rotation.y = 0.6;
  wreck.rotation.z = 0.04;
  wreck.scale.setScalar(1.7);
  ctx.engine.scene.add(wreck);
}
