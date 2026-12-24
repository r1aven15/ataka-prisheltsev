/** 3D-сцена боя: рельеф, юниты, туман войны, подсветка пути, камера, эффекты. */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { idx, tileAt } from '../logic/grid';
import { BIOMES } from '../logic/biomes';
import { weatherStyle } from '../logic/weather';
import { reachStyle } from '../logic/visibility';
import { makeRng } from '../logic/rng';
const PICKUP_COLORS: Record<string, number> = {
  stim: 0x64ff9b,
  adrenaline: 0xffd166,
  focus: 0x8be9fd,
  medkit: 0x9ef0ff,
  alloy: 0x8ea4b8,
  elerium: 0x5ea9ff
};

import type { BattleEvent, BattleState, GroundKind, Tile } from '../logic/types';
import { SceneEngine } from './engine';
import { Fx } from './fx';
import {
  accentIndex,
  buildAlien,
  buildHealthBar,
  buildSoldier,
  buildUfoWreck,
  barrelGeometry,
  crateGeometry,
  debrisGeometry,
  grassTuftGeometry,
  rockGeometry,
  treeCrownGeometry,
  treeTrunkGeometry,
  wallGeometry,
  type HealthBar,
  type UnitModel
} from './models';
import {
  createBlobShadowTexture,
  createDownedHaloTexture,
  createDownedMarkerTexture,
  createStunMarkerTexture,
  createGrassTexture,
  createGroundTexture,
  createStars
} from './textures';
import { LEVEL_HEIGHT, PALETTE, type Quality } from './theme';

export interface BattleCallbacks {
  onTileClick: (x: number, y: number) => void;
  onUnitClick: (id: string) => void;
  onHover: (tile: { x: number; y: number } | null) => void;
}

interface UnitView {
  model: UnitModel;
  bar: HealthBar;
  group: THREE.Group;
  shadow: THREE.Mesh;
  corpse?: THREE.Mesh;
  walk: number;
  facing: number;
  hp: number;
  /** 0..1 — насколько боец в позе прицеливания. */
  aim: number;
  /** 0..1 — вспышка от попадания. */
  flinch: number;
  /** 0..1 — прогресс падения при гибели; -1 пока юнит жив. */
  death: number;
  /** Раненый лежит без сознания: модель не убирается с карты. */
  downed: boolean;
  /** Плавающий крест над раненым — подсказка «подойди и подними». */
  marker?: THREE.Sprite;
  /** Красное пятно под телом: раненого видно на траве. */
  halo?: THREE.Mesh;
  /** Молния над оглушённым пришельцем: видно, кого берут живым. */
  stunMarker?: THREE.Sprite;
  /** Фаза дыхания: у каждого бойца своя, чтобы отряд не «дышал» синхронно. */
  seed: number;
  /** Базовые высоты корпуса и всей фигуры — для дыхания и покачивания шага. */
  torsoY: number;
  baseY: number;
}


const tileTop = (tile: Tile | null): number => (tile ? 0.18 + tile.height * LEVEL_HEIGHT : 0.18);

/** Текстуры креста и пятна общие: канвас на каждого раненого — лишняя память. */
let downedMarkerTexture: THREE.Texture | null = null;
let downedHaloTexture: THREE.Texture | null = null;
let stunMarkerTex: THREE.Texture | null = null;
const markerTexture = (): THREE.Texture => (downedMarkerTexture ??= createDownedMarkerTexture());
const haloTexture = (): THREE.Texture => (downedHaloTexture ??= createDownedHaloTexture());
const stunTexture = (): THREE.Texture => (stunMarkerTex ??= createStunMarkerTexture());

export class BattleView {
  private engine: SceneEngine;
  private fx: Fx;
  private terrainParts: { mesh: THREE.Mesh; tiles: number[]; base: Float32Array; factors: Float32Array }[] = [];
  private mapSize = { w: 0, h: 0 };
  private unitViews = new Map<string, UnitView>();
  private objects: { mesh: THREE.InstancedMesh; tiles: number[]; matrices: THREE.Matrix4[] }[] = [];
  private hoverBox: THREE.LineSegments;
  private reachMesh: THREE.Mesh | null = null;
  private reachBorder: THREE.LineSegments | null = null;
  private pathGroup = new THREE.Group();
  private ring: THREE.Mesh;
  private sun: THREE.DirectionalLight;
  private state: BattleState | null = null;
  private target = new THREE.Vector3();
  private desired = new THREE.Vector3();
  private distance = 14;
  private desiredDistance = 14;
  private azimuth = Math.PI * 0.25;
  private elevation = 0.78;
  private pointers = new Map<number, { x: number; y: number }>();
  private dragStart = { x: 0, y: 0, time: 0 };
  private dragging = false;
  private pinchMid: { x: number; y: number } | null = null;
  private pinchStart = 0;
  private pinchDistance = 0;
  private disposed = false;
  private lastFocusId: string | null = null;
  private cameraDir = new THREE.Vector3();
  private grass: THREE.InstancedMesh | null = null;
  private weather: THREE.Points | null = null;
  private weatherLines: THREE.LineSegments | null = null;
  private lightning: THREE.PointLight | null = null;
  private lightningTimer = 0;
  private lightningFlash = 0;
  private weatherSpeed = 0;
  private weatherDrift = 0;
  private weatherArea = { w: 100, h: 100 };

  constructor(
    container: HTMLElement,
    private callbacks: BattleCallbacks,
    quality: Quality = 'high'
  ) {
    this.engine = new SceneEngine(container, { quality, fov: 45, bloom: { strength: 0.42, radius: 0.6, threshold: 0.85 } });
    this.engine.scene.background = new THREE.Color(0x0a151b);
    this.engine.scene.fog = new THREE.FogExp2(0x0e1c22, 0.008);
    this.fx = new Fx(this.engine.scene);

    const hemi = new THREE.HemisphereLight(0xa8cfe4, 0x343430, 1.35);
    this.engine.scene.add(hemi);

    this.sun = new THREE.DirectionalLight(0xfff0d4, 3.8);
    this.sun.position.set(12, 20, 9);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    this.sun.shadow.camera.near = 1;
    this.sun.shadow.camera.far = 70;
    this.sun.shadow.camera.left = -20;
    this.sun.shadow.camera.right = 20;
    this.sun.shadow.camera.top = 20;
    this.sun.shadow.camera.bottom = -20;
    this.sun.shadow.bias = -0.0006;
    this.sun.shadow.normalBias = 0.02;
    this.engine.scene.add(this.sun, this.sun.target);

    const rim = new THREE.DirectionalLight(0x6fa8d8, 0.85);
    rim.position.set(-14, 8, -12);
    this.engine.scene.add(rim);

    this.engine.scene.add(new THREE.AmbientLight(0x4e4e4a, 0.7));

    const sky = createStars(900, 90);
    this.engine.scene.add(sky);

    this.hoverBox = new THREE.LineSegments(
      new THREE.EdgesGeometry(new THREE.BoxGeometry(0.96, 0.12, 0.96)),
      new THREE.LineBasicMaterial({ color: PALETTE.accent, transparent: true, opacity: 0.9 })
    );
    this.hoverBox.visible = false;
    this.engine.scene.add(this.hoverBox, this.pathGroup);

    this.ring = new THREE.Mesh(
      new THREE.TorusGeometry(0.4, 0.022, 8, 36),
      new THREE.MeshStandardMaterial({ color: PALETTE.accent, emissive: PALETTE.accent, emissiveIntensity: 1.1 })
    );
    this.ring.rotation.x = Math.PI / 2;
    this.ring.visible = false;
    this.engine.scene.add(this.ring);

    this.engine.onUpdate(this.update);
    this.bindInput();
    // Отладочный доступ: метрики кадра и сцена для e2e.
    (window as unknown as { __BATTLE__?: BattleView }).__BATTLE__ = this;
  }

  get scene(): THREE.Scene {
    return this.engine.scene;
  }

  /** Метрики кадра: draw calls, треугольники, FPS. */
  stats() {
    return this.engine.stats();
  }

  /** Меши моделей юнитов: проверка, что фигура собрана из слитых частей, а не из десятков кусков. */
  unitMeshCount(): { meshes: number; units: number } {
    let meshes = 0;
    for (const view of this.unitViews.values()) {
      view.group.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) meshes += 1;
      });
    }
    return { meshes, units: this.unitViews.size };
  }

  /** Полная пересборка сцены боя. */
  setBattle(state: BattleState) {
    this.state = state;
    if (!this.terrainParts.length || this.mapSize.w !== state.map.w || this.mapSize.h !== state.map.h) {
      this.buildTerrain(state);
      this.centerCamera();
      const first = state.units.find((u) => u.id === state.selectedId) ?? state.units.find((u) => u.faction === 'xcom');
      if (first) this.focusUnit(first.id, false);
    }
    this.syncUnits(state);
    this.refreshVisibility(state);
    this.syncFires(state);
    this.syncPickups(state);
    if (!this.lastFocusId) {
      // Первый кадр: не уводим камеру с центра карты.
      this.lastFocusId = state.selectedId;
    } else if (state.selectedId && state.selectedId !== this.lastFocusId) {
      this.lastFocusId = state.selectedId;
      this.focusUnit(state.selectedId, true);
    }
  }

  private buildTerrain(state: BattleState) {
    for (const part of this.terrainParts) {
      this.engine.scene.remove(part.mesh);
      part.mesh.geometry.dispose();
      (part.mesh.material as THREE.Material).dispose();
    }
    this.terrainParts = [];
    for (const obj of this.objects) {
      this.engine.scene.remove(obj.mesh);
      obj.mesh.geometry.dispose();
      (obj.mesh.material as THREE.Material).dispose();
    }
    this.objects = [];

    const { map } = state;
    const biome = BIOMES[map.biome ?? 'forest'];
    // Палитра биома: небо, туман, солнце и погода задают настроение карты.
    this.engine.scene.background = new THREE.Color(biome.sky);
    this.engine.scene.fog = new THREE.FogExp2(biome.fog, biome.fogDensity);
    this.sun.color.setHex(biome.sun);
    this.sun.intensity = biome.sunIntensity;
    this.buildWeather(map, biome);
    this.mapSize = { w: map.w, h: map.h };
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
        color: new THREE.Color(biome.tint[kind] ?? 0xffffff),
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
      this.engine.scene.add(mesh);
      this.terrainParts.push({ mesh, tiles: group.tiles, base, factors: new Float32Array(group.tiles.length).fill(-1) });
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
    this.engine.scene.add(ground);

    this.buildObjects(state);
    this.buildUfo(state);
    this.buildGrass(state);
  }

  /** Кустики травы: одна инстанс-геометрия на всю карту, без тени — только приём. */
  private buildGrass(state: BattleState) {
    if (this.grass) {
      this.engine.scene.remove(this.grass);
      this.grass.geometry.dispose();
      (this.grass.material as THREE.Material).dispose();
      this.grass = null;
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
    this.engine.scene.add(mesh);
    this.grass = mesh;
  }

  private buildObjects(state: BattleState) {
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
      this.engine.scene.add(mesh);
      this.objects.push({ mesh, tiles: list.map((entry) => entry.tile), matrices: list.map((entry) => entry.matrix) });
    }
  }

  private buildUfo(state: BattleState) {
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
    this.engine.scene.add(wreck);
  }

  /** Очищает погодные объекты перед сменой карты. */
  private clearWeather() {
    if (this.weather) {
      this.engine.scene.remove(this.weather);
      this.weather.geometry.dispose();
      (this.weather.material as THREE.Material).dispose();
      this.weather = null;
    }
    if (this.weatherLines) {
      this.engine.scene.remove(this.weatherLines);
      this.weatherLines.geometry.dispose();
      (this.weatherLines.material as THREE.Material).dispose();
      this.weatherLines = null;
    }
    if (this.lightning) {
      this.engine.scene.remove(this.lightning);
      this.lightning.dispose();
      this.lightning = null;
    }
  }

  /** Погода: дождь — штрихи с молниями, снег и пыль — точки. Всё одним draw call. */
  private buildWeather(map: BattleState['map'], biome: (typeof BIOMES)[keyof typeof BIOMES]) {
    this.clearWeather();
    this.weatherArea = { w: map.w, h: map.h };
    const style = weatherStyle(biome.weather);
    if (!style) return;

    const count = this.engine.quality === 'low' ? 420 : this.engine.quality === 'medium' ? 800 : 1300;
    const rng = makeRng(map.w * 131 + map.h * 17);
    const top = 16;
    const halfW = map.w / 2;
    const halfH = map.h / 2;

    if (style.streak > 0) {
      const positions = new Float32Array(count * 6);
      for (let i = 0; i < count; i++) {
        const x = rng.range(-halfW, halfW);
        const y = rng.range(0, top);
        const z = rng.range(-halfH, halfH);
        positions[i * 6] = x;
        positions[i * 6 + 1] = y;
        positions[i * 6 + 2] = z;
        positions[i * 6 + 3] = x;
        positions[i * 6 + 4] = y - style.streak;
        positions[i * 6 + 5] = z;
      }
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
      const material = new THREE.LineBasicMaterial({
        color: style.color,
        transparent: true,
        opacity: style.opacity,
        depthWrite: false
      });
      this.weatherLines = new THREE.LineSegments(geometry, material);
      this.weatherLines.frustumCulled = false;
      this.engine.scene.add(this.weatherLines);
    } else {
      const positions = new Float32Array(count * 3);
      for (let i = 0; i < count; i++) {
        positions[i * 3] = rng.range(-halfW, halfW);
        positions[i * 3 + 1] = rng.range(0, top);
        positions[i * 3 + 2] = rng.range(-halfH, halfH);
      }
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
      const material = new THREE.PointsMaterial({
        color: style.color,
        size: style.size,
        transparent: true,
        opacity: style.opacity,
        depthWrite: false,
        sizeAttenuation: true
      });
      this.weather = new THREE.Points(geometry, material);
      this.weather.frustumCulled = false;
      this.engine.scene.add(this.weather);
    }

    this.weatherSpeed = style.speed;
    this.weatherDrift = style.drift;
    if (style.lightning) {
      this.lightning = new THREE.PointLight(0xbcd7ff, 0, 80);
      this.lightning.position.set(0, 22, 0);
      this.engine.scene.add(this.lightning);
      this.lightningTimer = 2 + rng.range(0, 5);
    }
  }

  private syncUnits(state: BattleState) {
    const seen = new Set<string>();
    for (const unit of state.units) {
      seen.add(unit.id);
      let view = this.unitViews.get(unit.id);
      if (!view) {
        const model =
          unit.faction === 'xcom'
            ? buildSoldier(unit.armor, accentIndex(unit.name))
            : buildAlien(unit.alienId ?? 'grey');
        const group = new THREE.Group();
        group.add(model.group);
        const bar = buildHealthBar();
        bar.sprite.position.y = 1.42;
        group.add(bar.sprite);
        group.position.set(unit.x - state.map.w / 2 + 0.5, tileTop(tileAt(state.map, unit.x, unit.y)), unit.y - state.map.h / 2 + 0.5);
        group.rotation.y = unit.faction === 'xcom' ? Math.PI * 0.15 : Math.PI * 1.15;
        this.engine.scene.add(group);
        // Контактная тень: держит фигуру на земле, когда солнечная тень падает далеко.
        const shadow = new THREE.Mesh(
          new THREE.PlaneGeometry(0.72, 0.72),
          new THREE.MeshBasicMaterial({
            map: createBlobShadowTexture(),
            transparent: true,
            depthWrite: false,
            opacity: 0.75
          })
        );
        shadow.rotation.x = -Math.PI / 2;
        shadow.position.y = 0.012;
        shadow.renderOrder = 1;
        group.add(shadow);
        view = {
          model,
          bar,
          group,
          shadow,
          walk: 0,
          facing: group.rotation.y,
          hp: unit.hp,
          aim: 0,
          flinch: 0,
          death: unit.alive || unit.downed ? (unit.downed ? 0 : -1) : 1,
          downed: Boolean(unit.downed),
          seed: unit.id.length * 1.7 + unit.x * 0.31,
          torsoY: model.torso.position.y,
          baseY: group.position.y
        };
        this.unitViews.set(unit.id, view);
      }

      const wx = unit.x - state.map.w / 2 + 0.5;
      const wz = unit.y - state.map.h / 2 + 0.5;
      const wy = tileTop(tileAt(state.map, unit.x, unit.y));
      if (Math.abs(view.group.position.x - wx) > 0.01 || Math.abs(view.group.position.z - wz) > 0.01) {
        view.facing = Math.atan2(wx - view.group.position.x, wz - view.group.position.z);
        view.walk = 1;
      }
      view.baseY = wy;
      view.group.position.set(wx, wy, wz);
      view.bar.update(unit.hp, unit.maxHp, unit.faction);
      // Раненый лежит без сознания: модель падает и остаётся на карте, пока его не поднимут.
      if (unit.downed && view.death < 0) view.death = 0;
      if (unit.alive && view.death >= 0) {
        view.death = -1;
        this.standUp(view);
        if (view.corpse) {
          this.engine.scene.remove(view.corpse);
          view.corpse = undefined;
        }
      }
      view.downed = Boolean(unit.downed);
      if (unit.downed && !view.halo) {
        const halo = new THREE.Mesh(
          new THREE.PlaneGeometry(1.5, 1.5),
          new THREE.MeshBasicMaterial({ map: haloTexture(), transparent: true, depthWrite: false })
        );
        halo.rotation.x = -Math.PI / 2;
        halo.position.y = 0.02;
        halo.renderOrder = 2;
        view.group.add(halo);
        view.halo = halo;
      }
      if (view.halo) view.halo.visible = Boolean(unit.downed);
      if (unit.downed && !view.marker) {
        const marker = new THREE.Sprite(
          new THREE.SpriteMaterial({ map: markerTexture(), transparent: true, depthTest: false })
        );
        marker.scale.setScalar(0.62);
        marker.position.y = 0.95;
        marker.renderOrder = 12;
        view.group.add(marker);
        view.marker = marker;
      }
      if (view.marker) view.marker.visible = Boolean(unit.downed);
      // Оглушённый стан-лучом пришелец получает молнию над головой.
      const stunned = unit.faction === 'alien' && Boolean(unit.stunTurns);
      if (stunned && !view.stunMarker) {
        const sprite = new THREE.Sprite(
          new THREE.SpriteMaterial({ map: stunTexture(), transparent: true, depthTest: false })
        );
        sprite.scale.setScalar(0.6);
        sprite.position.y = 1.05;
        sprite.renderOrder = 12;
        view.group.add(sprite);
        view.stunMarker = sprite;
      }
      if (view.stunMarker) view.stunMarker.visible = stunned;
      if (!unit.alive && !unit.downed && view.death < 0) view.death = 0;
      // Пока идёт падение, модель видима: труп-подложка появляется в конце анимации.
      view.group.visible = Boolean(unit.alive || unit.downed) || (view.death >= 0 && view.death < 1);
      // Крест над раненым виден, пока клетка разведана: бойца не теряем в тумане.
      const known = Boolean(state.visible[idx(state.map, unit.x, unit.y)] || state.explored[idx(state.map, unit.x, unit.y)]);
      if (view.marker) view.marker.visible = Boolean(unit.downed) && known;
      if (view.halo) view.halo.visible = Boolean(unit.downed) && known;
      if (!unit.alive && !unit.downed && view.death >= 1 && !view.corpse) {
        const corpse = new THREE.Mesh(
          new THREE.BoxGeometry(0.62, 0.1, 0.34),
          new THREE.MeshStandardMaterial({ color: unit.faction === 'alien' ? 0x5b4a4a : 0x2c3a42, roughness: 1 })
        );
        corpse.position.set(wx, wy + 0.05, wz);
        corpse.rotation.y = Math.random() * Math.PI;
        this.engine.scene.add(corpse);
        view.corpse = corpse;
      }
      if (view.corpse) {
        const i = idx(state.map, unit.x, unit.y);
        view.corpse.visible = state.explored[i];
      }
    }

    for (const [id, view] of this.unitViews) {
      if (seen.has(id)) continue;
      this.engine.scene.remove(view.group);
      view.bar.dispose();
      (view.shadow.material as THREE.Material).dispose();
      view.shadow.geometry.dispose();
      this.unitViews.delete(id);
    }

    const selected = state.units.find((u) => u.id === state.selectedId);
    if (selected) {
      this.ring.visible = true;
      this.ring.position.set(
        selected.x - state.map.w / 2 + 0.5,
        tileTop(tileAt(state.map, selected.x, selected.y)) + 0.06,
        selected.y - state.map.h / 2 + 0.5
      );
    } else {
      this.ring.visible = false;
    }
  }

  private refreshVisibility(state: BattleState) {
    const { visible, explored } = state;
    for (const part of this.terrainParts) {
      const attr = part.mesh.geometry.getAttribute('color') as THREE.BufferAttribute;
      const array = attr.array as Float32Array;
      let dirty = false;
      part.tiles.forEach((tileIndex, tileOrder) => {
        const factor = visible[tileIndex] ? 1 : explored[tileIndex] ? 0.5 : 0.16;
        if (part.factors[tileOrder] === factor) return;
        part.factors[tileOrder] = factor;
        dirty = true;
        const start = tileOrder * 24 * 3;
        for (let v = 0; v < 24 * 3; v++) {
          array[start + v] = part.base[start + v] * factor;
        }
      });
      if (dirty) attr.needsUpdate = true;
    }

    for (const obj of this.objects) {
      obj.tiles.forEach((tile, i) => {
        const exploredTile = explored[tile];
        const matrix = obj.matrices[i];
        if (exploredTile) {
          obj.mesh.setMatrixAt(i, matrix);
        } else {
          const hidden = matrix.clone().multiply(new THREE.Matrix4().makeScale(0, 0, 0));
          obj.mesh.setMatrixAt(i, hidden);
        }
      });
      obj.mesh.instanceMatrix.needsUpdate = true;
    }

    for (const unit of state.units) {
      const view = this.unitViews.get(unit.id);
      if (!view) continue;
      const i = idx(state.map, unit.x, unit.y);
      if (unit.faction === 'alien') {
        view.group.visible = unit.alive && visible[i];
      } else {
        // Раненый боец остаётся на карте: его нужно найти и поднять аптечкой.
        view.group.visible = Boolean(unit.alive || (unit.downed && (visible[i] || explored[i])));
      }
    }
  }

  private syncFires(state: BattleState) {
    const active = new Set(state.fires.map((f) => `${f.x}:${f.y}`));
    for (const fire of state.fires) {
      const key = `${fire.x}:${fire.y}`;
      const top = tileTop(tileAt(state.map, fire.x, fire.y));
      this.fx.setFire(key, new THREE.Vector3(fire.x - state.map.w / 2 + 0.5, top, fire.y - state.map.h / 2 + 0.5), true);
    }
    for (const key of this.firesCache) {
      if (!active.has(key)) {
        this.fx.setFire(key, new THREE.Vector3(), false);
      }
    }
    this.firesCache = active;
  }

  private firesCache = new Set<string>();

  private pickupViews = new Map<string, THREE.Mesh>();

  /** Светящиеся кристаллы артефактов; подобранные исчезают. */
  private syncPickups(state: BattleState) {
    const seen = new Set<string>();
    for (const pickup of state.pickups) {
      seen.add(pickup.id);
      let mesh = this.pickupViews.get(pickup.id);
      if (!mesh) {
        const color = PICKUP_COLORS[pickup.kind];
        const geo = new THREE.OctahedronGeometry(0.22, 0);
        const mat = new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 0.3, roughness: 0.4, metalness: 0.35 });
        mesh = new THREE.Mesh(geo, mat);
        // Тёмная подставка: предмет читается как объект, а не как пятно свечения.
        const base = new THREE.Mesh(
          new THREE.CylinderGeometry(0.2, 0.24, 0.05, 12),
          new THREE.MeshStandardMaterial({ color: 0x1b242a, roughness: 0.9 })
        );
        base.position.y = -0.34;
        mesh.add(base);
        mesh.position.set(
          pickup.x - state.map.w / 2 + 0.5,
          tileTop(tileAt(state.map, pickup.x, pickup.y)) + 0.42,
          pickup.y - state.map.h / 2 + 0.5
        );
        this.engine.scene.add(mesh);
        this.pickupViews.set(pickup.id, mesh);
      }
      const explored = state.explored[idx(state.map, pickup.x, pickup.y)];
      mesh.visible = !pickup.taken && Boolean(explored);
    }
    for (const [id, mesh] of this.pickupViews) {
      if (seen.has(id)) continue;
      this.engine.scene.remove(mesh);
      mesh.geometry.dispose();
      (mesh.material as THREE.Material).dispose();
      this.pickupViews.delete(id);
    }
  }

  /** Подсветка достижимых клеток мягкой заливкой. */
  setReachable(tiles: { x: number; y: number; cost: number }[] | null) {
    if (this.reachMesh) {
      this.engine.scene.remove(this.reachMesh);
      this.reachMesh.geometry.dispose();
      (this.reachMesh.material as THREE.Material).dispose();
      this.reachMesh = null;
    }
    if (this.reachBorder) {
      this.engine.scene.remove(this.reachBorder);
      this.reachBorder.geometry.dispose();
      (this.reachBorder.material as THREE.Material).dispose();
      this.reachBorder = null;
    }
    if (!tiles || !tiles.length || !this.state) return;
    const { map } = this.state;
    const style = reachStyle(map.biome);
    const geometries: THREE.BufferGeometry[] = [];
    const borders: number[] = [];
    for (const tile of tiles) {
      const cx = tile.x - map.w / 2 + 0.5;
      const cz = tile.y - map.h / 2 + 0.5;
      const top = tileTop(tileAt(map, tile.x, tile.y)) + 0.012;
      const geo = new THREE.PlaneGeometry(0.94, 0.94);
      geo.rotateX(-Math.PI / 2);
      geo.translate(cx, top, cz);
      geometries.push(geo);

      // Контур клетки: на снегу заливка без рамки сливается с землёй.
      const h = 0.47;
      const corners = [
        [cx - h, cz - h],
        [cx + h, cz - h],
        [cx + h, cz + h],
        [cx - h, cz + h]
      ];
      for (let i = 0; i < 4; i++) {
        const a = corners[i];
        const b = corners[(i + 1) % 4];
        borders.push(a[0], top + 0.006, a[1], b[0], top + 0.006, b[1]);
      }
    }
    const merged = mergeGeometries(geometries, false)!;
    geometries.forEach((geo) => geo.dispose());
    const material = new THREE.MeshBasicMaterial({
      color: style.fill,
      transparent: true,
      opacity: style.fillOpacity,
      depthWrite: false
    });
    this.reachMesh = new THREE.Mesh(merged, material);
    this.engine.scene.add(this.reachMesh);

    const borderGeo = new THREE.BufferGeometry();
    borderGeo.setAttribute('position', new THREE.Float32BufferAttribute(borders, 3));
    this.reachBorder = new THREE.LineSegments(
      borderGeo,
      new THREE.LineBasicMaterial({ color: style.border, transparent: true, opacity: style.borderOpacity })
    );
    this.engine.scene.add(this.reachBorder);
  }

  setPath(points: { x: number; y: number }[] | null) {
    this.pathGroup.clear();
    if (!points || points.length < 2 || !this.state) return;
    const material = new THREE.MeshStandardMaterial({
      color: PALETTE.accentWarm,
      emissive: PALETTE.accentWarm,
      emissiveIntensity: 1.8,
      transparent: true,
      opacity: 0.95
    });
    for (let i = 1; i < points.length; i++) {
      const p = points[i];
      const dot = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.05, 0.16), material);
      dot.position.set(
        p.x - this.state.map.w / 2 + 0.5,
        tileTop(tileAt(this.state.map, p.x, p.y)) + 0.05,
        p.y - this.state.map.h / 2 + 0.5
      );
      this.pathGroup.add(dot);
    }
    const end = points[points.length - 1];
    const marker = new THREE.Mesh(
      new THREE.TorusGeometry(0.3, 0.04, 6, 20),
      new THREE.MeshStandardMaterial({ color: PALETTE.accentWarm, emissive: PALETTE.accentWarm, emissiveIntensity: 2.2 })
    );
    marker.rotation.x = Math.PI / 2;
    marker.position.set(
      end.x - this.state.map.w / 2 + 0.5,
      tileTop(tileAt(this.state.map, end.x, end.y)) + 0.06,
      end.y - this.state.map.h / 2 + 0.5
    );
    this.pathGroup.add(marker);
  }

  setHover(tile: { x: number; y: number } | null) {
    if (!tile || !this.state) {
      this.hoverBox.visible = false;
      return;
    }
    this.hoverBox.visible = true;
    this.hoverBox.position.set(
      tile.x - this.state.map.w / 2 + 0.5,
      tileTop(tileAt(this.state.map, tile.x, tile.y)) + 0.08,
      tile.y - this.state.map.h / 2 + 0.5
    );
  }

  focusUnit(id: string, smooth = true) {
    const state = this.state;
    if (!state) return;
    const unit = state.units.find((u) => u.id === id);
    if (!unit) return;
    this.desired.set(unit.x - state.map.w / 2 + 0.5, 0, unit.y - state.map.h / 2 + 0.5);
    if (!smooth) this.target.copy(this.desired);
  }

  /** Экранные координаты клетки — для тестов и подсказок интерфейса. */
  tileToScreen(x: number, y: number): { x: number; y: number } {
    const state = this.state;
    const rect = this.engine.renderer.domElement.getBoundingClientRect();
    if (!state) return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
    const point = new THREE.Vector3(
      x - state.map.w / 2 + 0.5,
      tileTop(tileAt(state.map, x, y)) + 0.1,
      y - state.map.h / 2 + 0.5
    ).project(this.engine.camera);
    return {
      x: rect.left + ((point.x + 1) / 2) * rect.width,
      y: rect.top + ((1 - point.y) / 2) * rect.height
    };
  }

  private centerCamera() {
    this.target.set(0, 0, 0);
    this.desired.set(0, 0, 0);
    // Карту целиком не показываем: в бою важны окрестности отряда, а не весь полигон.
    const aspect = this.engine.camera.aspect;
    this.distance = aspect < 1 ? 18 : 14;
    this.desiredDistance = this.distance;
  }

  /** Вид юнита, стоящего на клетке: нужен для реакции моделей на события. */
  private unitAt(x: number, y: number): UnitView | null {
    const state = this.state;
    if (!state) return null;
    const unit = state.units.find((u) => u.x === x && u.y === y);
    return unit ? this.unitViews.get(unit.id) ?? null : null;
  }

  playEvents(events: BattleEvent[]) {
    if (!this.state) return;
    const { map } = this.state;
    const world = (x: number, y: number, lift = 0) => {
      const top = tileTop(tileAt(map, x, y));
      return new THREE.Vector3(x - map.w / 2 + 0.5, top + lift, y - map.h / 2 + 0.5);
    };

    for (const event of events) {
      if (event.type === 'shot') {
        const from = world(event.from.x, event.from.y, 0.95);
        const to = world(event.to.x, event.to.y, 0.75);
        this.fx.tracer(from, to, event.faction);
        this.fx.muzzleFlash(from);
        // Стрелок вскидывает оружие, цель дёргается от попадания.
        const shooter = this.unitAt(event.from.x, event.from.y);
        if (shooter) shooter.aim = 1.4;
        if (event.hit) {
          this.fx.explosion(to.clone().setY(to.y - 0.2), 0.5);
          const target = this.unitAt(event.to.x, event.to.y);
          if (target) target.flinch = 1;
        }
      } else if (event.type === 'explosion') {
        this.fx.explosion(world(event.x, event.y, 0.25), event.radius);
      } else if (event.type === 'down') {
        this.fx.death(world(event.x, event.y, 0.5), 'xcom');
      } else if (event.type === 'revive') {
        this.fx.heal(world(event.x, event.y, 0.6));
      } else if (event.type === 'death') {
        this.fx.death(world(event.x, event.y, 0.5), event.faction);
      } else if (event.type === 'heal' || event.type === 'pickup') {
        this.fx.heal(world(event.x, event.y, 0.3));
      } else if (event.type === 'stun') {
        this.fx.stun(world(event.from.x, event.from.y, 0.95), world(event.to.x, event.to.y, 0.8), event.hit);
      } else if (event.type === 'psionic') {
        this.fx.psionic(world(event.from.x, event.from.y, 1.1), world(event.to.x, event.to.y, 0.9));
      }
    }
  }

  private update = (dt: number, elapsed: number) => {
    this.fx.update(dt);
    const top = 16;
    const halfW = this.weatherArea.w / 2;
    const halfH = this.weatherArea.h / 2;
    const gust = 1 + Math.sin(elapsed * 0.9) * 0.4;
    if (this.weatherLines) {
      const attr = this.weatherLines.geometry.getAttribute('position') as THREE.BufferAttribute;
      const array = attr.array as Float32Array;
      for (let i = 0; i < array.length; i += 6) {
        array[i + 1] -= this.weatherSpeed * dt;
        array[i + 4] -= this.weatherSpeed * dt;
        array[i] += this.weatherDrift * dt;
        array[i + 3] += this.weatherDrift * dt;
        if (array[i + 4] < 0) {
          array[i + 1] += top;
          array[i + 4] += top;
        }
        if (array[i] > halfW) {
          array[i] -= this.weatherArea.w;
          array[i + 3] -= this.weatherArea.w;
        }
        if (array[i] < -halfW) {
          array[i] += this.weatherArea.w;
          array[i + 3] += this.weatherArea.w;
        }
      }
      attr.needsUpdate = true;
    } else if (this.weather) {
      const attr = this.weather.geometry.getAttribute('position') as THREE.BufferAttribute;
      const array = attr.array as Float32Array;
      for (let i = 0; i < array.length; i += 3) {
        array[i + 1] -= this.weatherSpeed * dt;
        array[i] += this.weatherDrift * gust * dt;
        if (array[i + 1] < 0) array[i + 1] += top;
        if (array[i] > halfW) array[i] -= this.weatherArea.w;
        if (array[i] < -halfW) array[i] += this.weatherArea.w;
        if (array[i + 2] > halfH) array[i + 2] -= this.weatherArea.h;
        if (array[i + 2] < -halfH) array[i + 2] += this.weatherArea.h;
      }
      attr.needsUpdate = true;
    }
    if (this.lightning) {
      this.lightningTimer -= dt;
      if (this.lightningTimer <= 0) {
        this.lightningFlash = 0.16;
        this.lightningTimer = 4 + Math.random() * 6;
      }
      if (this.lightningFlash > 0) {
        this.lightningFlash = Math.max(0, this.lightningFlash - dt);
        this.lightning.intensity = this.lightningFlash * 320;
      } else {
        this.lightning.intensity = 0;
      }
    }
    this.target.lerp(this.desired, Math.min(1, dt * 6));
    this.distance += (this.desiredDistance - this.distance) * Math.min(1, dt * 6);

    // Переиспользуемый вектор: в кадре не должно быть аллокаций.
    const dir = this.cameraDir;
    dir.set(
      Math.sin(this.azimuth) * Math.cos(this.elevation),
      Math.sin(this.elevation),
      Math.cos(this.azimuth) * Math.cos(this.elevation)
    );
    this.engine.camera.position.copy(this.target).addScaledVector(dir, this.distance);
    this.engine.camera.lookAt(this.target);

    for (const mesh of this.pickupViews.values()) {
      if (!mesh.visible) continue;
      mesh.rotation.y = elapsed * 1.6;
      mesh.position.y += Math.sin(elapsed * 3 + mesh.position.x) * 0.0012;
    }

    this.ring.rotation.z = elapsed * 0.9;
    const pulse = 1 + Math.sin(elapsed * 3) * 0.06;
    this.ring.scale.setScalar(pulse);

    for (const view of this.unitViews.values()) {
      const { model } = view;
      const rest = model.restPose;
      const aim = model.aimPose;
      // 0 — походная поза, 1 — прицел; таймер плавно гаснет после выстрела.
      view.aim = Math.max(0, view.aim - dt * 0.9);
      const blend = Math.min(1, view.aim);
      const walk = view.walk;
      const step = Math.sin(elapsed * 14) * walk;

      if (view.walk > 0) view.walk = Math.max(0, view.walk - dt * 2.4);
      if (view.flinch > 0) view.flinch = Math.max(0, view.flinch - dt * 3.2);

      // Дыхание: корпус и голова живут, даже когда боец стоит.
      const breath = Math.sin(elapsed * 1.7 + view.seed);
      model.torso.position.y = view.torsoY + breath * 0.006 + Math.abs(step) * 0.01;
      model.head.rotation.y = Math.sin(elapsed * 0.6 + view.seed) * 0.08 - blend * 0.12;

      model.leftLeg.rotation.x = step * 0.5;
      model.rightLeg.rotation.x = -step * 0.5;
      model.leftArm.rotation.x = rest.leftArm + (aim.leftArm - rest.leftArm) * blend - step * 0.3;
      model.rightArm.rotation.x = rest.rightArm + (aim.rightArm - rest.rightArm) * blend + step * 0.2;
      model.leftArm.rotation.z = rest.leftArmZ + (aim.leftArmZ - rest.leftArmZ) * blend;
      model.rightArm.rotation.z = -rest.leftArmZ * 0.5;
      model.weapon.position.z = 0.16 + (aim.weaponZ - 0.16) * blend;
      model.weapon.rotation.x = -blend * 0.12;

      if (view.walk > 0) {
        view.group.rotation.y += (view.facing - view.group.rotation.y) * Math.min(1, dt * 8);
      }

      // Флинч от попадания: короткая дрожь корпуса.
      const shake = view.flinch > 0 ? Math.sin(elapsed * 70) * 0.04 * view.flinch : 0;
      model.group.position.x = shake;
      model.group.position.z = shake * 0.6;

      // Гибель: заваливание назад с проседанием, затем труп-подложка.
      if (view.death >= 0 && view.death < 1) {
        view.death = Math.min(1, view.death + dt * 1.9);
        const k = view.death;
        const eased = 1 - (1 - k) * (1 - k);
        model.group.rotation.x = -Math.PI * 0.48 * eased;
        model.group.position.y = -0.08 * eased;
        model.group.scale.setScalar(1 - 0.12 * eased);
        view.bar.sprite.visible = false;
        view.shadow.visible = k < 0.35;
      }

      if (view.group.visible) {
        view.group.position.y = view.baseY + (view.walk > 0 ? Math.abs(step) * 0.03 : 0);
      }

      // Крест над раненым пульсирует, чтобы его было видно на фоне травы и обломков.
      if (view.stunMarker?.visible) {
        const pulse = 1 + Math.sin(elapsed * 6 + view.seed) * 0.16;
        view.stunMarker.scale.setScalar(0.6 * pulse);
        view.stunMarker.position.y = 1.05 + Math.sin(elapsed * 3.4 + view.seed) * 0.05;
      }
      if (view.marker?.visible) {
        const pulse = 1 + Math.sin(elapsed * 4.2 + view.seed) * 0.14;
        view.marker.scale.setScalar(0.72 * pulse);
        view.marker.position.y = 0.95 + Math.sin(elapsed * 2.6 + view.seed) * 0.06;
        if (view.halo) {
          const glow = 0.55 + Math.sin(elapsed * 4.2 + view.seed) * 0.25;
          (view.halo.material as THREE.MeshBasicMaterial).opacity = glow;
        }
      }
    }
  };

  /** Возвращает бойца в стойку после реанимации: убираем позу падения и прячем крест. */
  private standUp(view: UnitView) {
    view.death = -1;
    view.model.group.rotation.x = 0;
    view.model.group.position.y = 0;
    view.model.group.scale.setScalar(1);
    view.bar.sprite.visible = true;
    view.shadow.visible = true;
    if (view.marker) view.marker.visible = false;
    if (view.halo) view.halo.visible = false;
  }

  /** Экранная точка тела бойца — для подсказок и e2e. */
  unitScreenPoint(id: string): { x: number; y: number } | null {
    const state = this.state;
    const view = this.unitViews.get(id);
    if (!state || !view) return null;
    const rect = this.engine.renderer.domElement.getBoundingClientRect();
    const point = new THREE.Vector3(view.group.position.x, view.group.position.y + 0.25, view.group.position.z).project(
      this.engine.camera
    );
    return {
      x: rect.left + ((point.x + 1) / 2) * rect.width,
      y: rect.top + ((1 - point.y) / 2) * rect.height
    };
  }

  /** Луч из экранной точки: юнит под курсором или клетка рельефа. */
  pick(clientX: number, clientY: number): { unitId?: string; tile?: { x: number; y: number } } {
    const state = this.state;
    if (!state) return {};
    const rect = this.engine.renderer.domElement.getBoundingClientRect();
    const pointer = new THREE.Vector2(
      ((clientX - rect.left) / rect.width) * 2 - 1,
      -((clientY - rect.top) / rect.height) * 2 + 1
    );
    const raycaster = new THREE.Raycaster();
    raycaster.setFromCamera(pointer, this.engine.camera);

    const unitGroups: THREE.Object3D[] = [];
    for (const [id, view] of this.unitViews) {
      if (!view.group.visible) continue;
      view.group.userData.unitId = id;
      unitGroups.push(view.group);
    }
    const unitHits = raycaster.intersectObjects(unitGroups, true);
    if (unitHits.length) {
      let node: THREE.Object3D | null = unitHits[0].object;
      while (node && !node.userData.unitId) node = node.parent;
      if (node?.userData.unitId) return { unitId: node.userData.unitId as string };
    }

    if (this.terrainParts.length) {
      const hits = raycaster.intersectObjects(this.terrainParts.map((part) => part.mesh), false);
      if (hits.length) {
        const point = hits[0].point;
        const x = Math.floor(point.x + state.map.w / 2);
        const y = Math.floor(point.z + state.map.h / 2);
        if (x >= 0 && y >= 0 && x < state.map.w && y < state.map.h) return { tile: { x, y } };
      }
    }
    return {};
  }

  private bindInput() {
    const element = this.engine.renderer.domElement;

    const onPointerDown = (event: PointerEvent) => {
      element.setPointerCapture(event.pointerId);
      this.pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
      this.dragStart = { x: event.clientX, y: event.clientY, time: performance.now() };
      this.dragging = false;
      if (this.pointers.size === 2) {
        const [a, b] = [...this.pointers.values()];
        this.pinchStart = Math.hypot(a.x - b.x, a.y - b.y);
        this.pinchDistance = this.desiredDistance;
        this.pinchMid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
      }
    };

    const onPointerMove = (event: PointerEvent) => {
      if (!this.pointers.has(event.pointerId)) {
        const hit = this.pick(event.clientX, event.clientY);
        this.callbacks.onHover(hit.tile ?? null);
        if (hit.tile) this.setHover(hit.tile);
        else this.hoverBox.visible = false;
        return;
      }
      this.pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });

      if (this.pointers.size === 2) {
        const [a, b] = [...this.pointers.values()];
        const dist = Math.hypot(a.x - b.x, a.y - b.y);
        if (this.pinchStart > 0) {
          const ratio = this.pinchStart / Math.max(1, dist);
          this.desiredDistance = THREE.MathUtils.clamp(this.pinchDistance * ratio, 6, 26);
        }
        const midX = (a.x + b.x) / 2;
        const midY = (a.y + b.y) / 2;
        if (this.pinchMid) {
          this.panBy(midX - this.pinchMid.x, midY - this.pinchMid.y);
        }
        this.pinchMid = { x: midX, y: midY };
        this.hoverBox.visible = false;
        return;
      }

      const dx = event.clientX - this.dragStart.x;
      const dy = event.clientY - this.dragStart.y;
      if (!this.dragging && Math.hypot(dx, dy) > 8) this.dragging = true;
      if (this.dragging) {
        this.panBy(dx, dy);
        this.dragStart = { x: event.clientX, y: event.clientY, time: this.dragStart.time };
        this.hoverBox.visible = false;
      }
    };

    const onPointerUp = (event: PointerEvent) => {
      const wasDragging = this.dragging;
      this.pointers.delete(event.pointerId);
      if (this.pointers.size < 2) {
        this.pinchStart = 0;
        this.pinchMid = null;
      }
      if (wasDragging) {
        this.dragging = false;
        return;
      }
      const hit = this.pick(event.clientX, event.clientY);
      if (hit.unitId) this.callbacks.onUnitClick(hit.unitId);
      else if (hit.tile) this.callbacks.onTileClick(hit.tile.x, hit.tile.y);
      this.dragging = false;
    };

    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      this.desiredDistance = THREE.MathUtils.clamp(this.desiredDistance * (1 + event.deltaY * 0.0012), 6, 26);
    };

    element.addEventListener('pointerdown', onPointerDown);
    element.addEventListener('pointermove', onPointerMove);
    element.addEventListener('pointerup', onPointerUp);
    element.addEventListener('pointercancel', onPointerUp);
    element.addEventListener('wheel', onWheel, { passive: false });
    this.cleanupInput = () => {
      element.removeEventListener('pointerdown', onPointerDown);
      element.removeEventListener('pointermove', onPointerMove);
      element.removeEventListener('pointerup', onPointerUp);
      element.removeEventListener('pointercancel', onPointerUp);
      element.removeEventListener('wheel', onWheel);
    };
  }

  private cleanupInput: () => void = () => {};

  /** Сдвиг камеры по экранному вектору: 1 клетка ≈ 1 клетка под курсором. */
  private panBy(dx: number, dy: number) {
    const scale = this.distance * 0.0014;
    const right = new THREE.Vector3(Math.cos(this.azimuth), 0, -Math.sin(this.azimuth));
    const forward = new THREE.Vector3(Math.sin(this.azimuth), 0, Math.cos(this.azimuth));
    this.desired.addScaledVector(right, -dx * scale).addScaledVector(forward, -dy * scale);
    this.clampTarget();
  }

  /** Плавно навести камеру на клетку. */
  centerOn(x: number, y: number) {
    const state = this.state;
    if (!state) return;
    this.desired.set(x - state.map.w / 2 + 0.5, 0, y - state.map.h / 2 + 0.5);
    this.clampTarget();
  }

  private clampTarget() {
    const state = this.state;
    if (!state) return;
    this.desired.x = THREE.MathUtils.clamp(this.desired.x, -state.map.w / 2 + 2, state.map.w / 2 - 2);
    this.desired.z = THREE.MathUtils.clamp(this.desired.z, -state.map.h / 2 + 2, state.map.h - state.map.h / 2 - 2);
  }

  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    this.cleanupInput();
    for (const view of this.unitViews.values()) view.bar.dispose();
    this.unitViews.clear();
    this.fx.dispose();
    this.clearWeather();
    this.engine.dispose();
    const debug = window as unknown as { __BATTLE__?: BattleView };
    if (debug.__BATTLE__ === this) delete debug.__BATTLE__;
  }
}
