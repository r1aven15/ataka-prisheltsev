/** 3D-сцена боя: рельеф, юниты, туман войны, подсветка пути, камера, эффекты. */
import * as THREE from 'three';
import { idx, tileAt } from '../logic/grid';

import type { BattleEvent, BattleState } from '../logic/types';
import { SceneEngine } from './engine';
import { Fx } from './fx';
import { accentIndex, buildAlien, buildHealthBar, buildSoldier, type HealthBar, type UnitModel } from './models';
import {
  createBlobShadowTexture,
  createDownedHaloTexture,
  createDownedMarkerTexture,
  createStunMarkerTexture,
  createStars
} from './textures';
import { soldierRole } from './roles';
import { PALETTE, type Quality } from './theme';
import { buildTerrain, tileTop } from './battleStage';
import { pickFrom, playBattleEvents, standUpUnit, syncPickupViews, updateBattle } from './battleAnim';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

export interface BattleCallbacks {
  onTileClick: (x: number, y: number) => void;
  onUnitClick: (id: string) => void;
  onHover: (tile: { x: number; y: number } | null) => void;
}

export interface UnitView {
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
  /** 0..1 — отдача после выстрела: оружие уходит назад, корпус отклоняется. */
  recoil: number;
  /** Боковой наклон при гибели: у каждого своё направление падения. */
  deathTilt: number;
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



/** Текстуры креста и пятна общие: канвас на каждого раненого — лишняя память. */
let downedMarkerTexture: THREE.Texture | null = null;
let downedHaloTexture: THREE.Texture | null = null;
let stunMarkerTex: THREE.Texture | null = null;
const markerTexture = (): THREE.Texture => (downedMarkerTexture ??= createDownedMarkerTexture());
const haloTexture = (): THREE.Texture => (downedHaloTexture ??= createDownedHaloTexture());
const stunTexture = (): THREE.Texture => (stunMarkerTex ??= createStunMarkerTexture());

export class BattleView {
  engine: SceneEngine;
  fx: Fx;
  terrainParts: { mesh: THREE.Mesh; tiles: number[]; base: Float32Array; factors: Float32Array }[] = [];
  mapSize = { w: 0, h: 0 };
  unitViews = new Map<string, UnitView>();
  objects: { mesh: THREE.InstancedMesh; tiles: number[]; matrices: THREE.Matrix4[] }[] = [];
  private hoverBox: THREE.LineSegments;
  private reachMesh: THREE.Mesh | null = null;
  private pathGroup = new THREE.Group();
  ring: THREE.Mesh;
  private sun: THREE.DirectionalLight;
  state: BattleState | null = null;
  target = new THREE.Vector3();
  desired = new THREE.Vector3();
  distance = 14;
  desiredDistance = 14;
  azimuth = Math.PI * 0.25;
  elevation = 0.78;
  private pointers = new Map<number, { x: number; y: number }>();
  private dragStart = { x: 0, y: 0, time: 0 };
  private dragging = false;
  private pinchMid: { x: number; y: number } | null = null;
  private pinchStart = 0;
  private pinchDistance = 0;
  private disposed = false;
  private lastFocusId: string | null = null;
  cameraDir = new THREE.Vector3();
  grass: THREE.InstancedMesh | null = null;
  mist: THREE.Points | null = null;

  constructor(
    container: HTMLElement,
    private callbacks: BattleCallbacks,
    quality: Quality = 'high'
  ) {
    this.engine = new SceneEngine(container, { quality, fov: 45, bloom: { strength: 0.42, radius: 0.6, threshold: 0.85 } });
    // Холодная ночная подсветка: синеватый туман, лунный ключевой свет и синий контровой.
    this.engine.scene.background = new THREE.Color(0x08131c);
    this.engine.scene.fog = new THREE.FogExp2(0x0c1b28, 0.011);
    this.fx = new Fx(this.engine.scene);

    const hemi = new THREE.HemisphereLight(0xb9d6ff, 0x1d2622, 1.2);
    this.engine.scene.add(hemi);

    this.sun = new THREE.DirectionalLight(0xe9f2ff, 3.4);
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

    const rim = new THREE.DirectionalLight(0x5b93e0, 1.15);
    rim.position.set(-14, 8, -12);
    this.engine.scene.add(rim);

    this.engine.scene.add(new THREE.AmbientLight(0x3a4a60, 0.55));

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
    // Новая карта — старые пятна крови и гари не переносим.
    if (this.state && this.state.map !== state.map) this.fx.clearDecals();
    this.state = state;
    if (!this.terrainParts.length || this.mapSize.w !== state.map.w || this.mapSize.h !== state.map.h) {
      buildTerrain(this, state);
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

  private syncUnits(state: BattleState) {
    const seen = new Set<string>();
    for (const unit of state.units) {
      seen.add(unit.id);
      let view = this.unitViews.get(unit.id);
      if (!view) {
        const model =
          unit.faction === 'xcom'
            ? buildSoldier(unit.armor, accentIndex(unit.name), soldierRole(unit))
            : buildAlien(unit.alienId === 'brute' ? 'brute' : 'grey');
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
          recoil: 0,
          deathTilt: ((unit.id.length * 37 + unit.x * 13 + unit.y * 7) % 100) / 100 - 0.5,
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

  pickupViews = new Map<string, THREE.Mesh>();

  /** Светящиеся кристаллы артефактов; подобранные исчезают. */
  private syncPickups(state: BattleState) {
    syncPickupViews(this, state);
  }

  /** Подсветка достижимых клеток мягкой заливкой. */
  setReachable(tiles: { x: number; y: number; cost: number }[] | null) {
    if (this.reachMesh) {
      this.engine.scene.remove(this.reachMesh);
      this.reachMesh.geometry.dispose();
      (this.reachMesh.material as THREE.Material).dispose();
      this.reachMesh = null;
    }
    if (!tiles || !tiles.length || !this.state) return;
    const { map } = this.state;
    const geometries: THREE.BufferGeometry[] = [];
    for (const tile of tiles) {
      const geo = new THREE.PlaneGeometry(0.94, 0.94);
      geo.rotateX(-Math.PI / 2);
      geo.translate(
        tile.x - map.w / 2 + 0.5,
        tileTop(tileAt(map, tile.x, tile.y)) + 0.012,
        tile.y - map.h / 2 + 0.5
      );
      geometries.push(geo);
    }
    const merged = mergeGeometries(geometries, false)!;
    geometries.forEach((geo) => geo.dispose());
    const material = new THREE.MeshBasicMaterial({
      color: 0x5cf0d2,
      transparent: true,
      opacity: 0.1,
      depthWrite: false
    });
    this.reachMesh = new THREE.Mesh(merged, material);
    this.engine.scene.add(this.reachMesh);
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
  unitAt(x: number, y: number): UnitView | null {
    const state = this.state;
    if (!state) return null;
    const unit = state.units.find((u) => u.x === x && u.y === y);
    return unit ? this.unitViews.get(unit.id) ?? null : null;
  }

  playEvents(events: BattleEvent[]) {
    playBattleEvents(this, events);
  }
  private update = (dt: number, elapsed: number) => updateBattle(this, dt, elapsed);
    private standUp(view: UnitView) {
    standUpUnit(view);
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

  pick(clientX: number, clientY: number): { unitId?: string; tile?: { x: number; y: number } } {
    return pickFrom(this, clientX, clientY);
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
    this.engine.dispose();
    const debug = window as unknown as { __BATTLE__?: BattleView };
    if (debug.__BATTLE__ === this) delete debug.__BATTLE__;
  }
}
