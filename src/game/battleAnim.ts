/** Анимация боя: события, покадровое движение моделей и луч выбора. */
import * as THREE from 'three';
import { idx, tileAt } from '../logic/grid';
import type { BattleEvent, BattleState } from '../logic/types';
import type { SceneEngine } from './engine';
import type { Fx } from './fx';
import { tileTop } from './battleStage';
import type { UnitView } from './battleView';

export interface AnimHost {
  engine: SceneEngine;
  fx: Fx;
  state: BattleState | null;
  unitViews: Map<string, UnitView>;
  pickupViews: Map<string, THREE.Mesh>;
  mist: THREE.Points | null;
  target: THREE.Vector3;
  desired: THREE.Vector3;
  distance: number;
  desiredDistance: number;
  azimuth: number;
  elevation: number;
  cameraDir: THREE.Vector3;
  ring: THREE.Mesh;
  terrainParts: { mesh: THREE.Mesh; tiles: number[]; base: Float32Array; factors: Float32Array }[];
  unitAt(x: number, y: number): UnitView | null;
}

const PICKUP_COLORS: Record<string, number> = {
  stim: 0x64ff9b,
  adrenaline: 0xffd166,
  focus: 0x8be9fd,
  medkit: 0x9ef0ff,
  alloy: 0x8ea4b8,
  elerium: 0x5ea9ff
};

export function playBattleEvents(host: AnimHost, events: BattleEvent[]) {
    if (!host.state) return;
    const { map } = host.state;
    const world = (x: number, y: number, lift = 0) => {
      const top = tileTop(tileAt(map, x, y));
      return new THREE.Vector3(x - map.w / 2 + 0.5, top + lift, y - map.h / 2 + 0.5);
    };

    for (const event of events) {
      if (event.type === 'shot') {
        const to = world(event.to.x, event.to.y, 0.78);
        const from = world(event.from.x, event.from.y, 0.95);
        // Стрелок вскидывает оружие и получает отдачу; вспышка и сгусток летят из дула.
        const shooter = host.unitAt(event.from.x, event.from.y);
        if (shooter) {
          shooter.model.muzzle.getWorldPosition(from);
          shooter.aim = 1.4;
          shooter.recoil = 1;
        }
        host.fx.muzzleFlash(from, event.faction);
        host.fx.tracer(from, to, event.faction);
        if (event.hit) {
          const target = host.unitAt(event.to.x, event.to.y);
          if (target) target.flinch = 1;
          // Щит и искры: у пришельцев оранжевый, у отряда голубой.
          host.fx.shieldHit(to, event.faction === 'xcom' ? 0xffb066 : 0x6fd8ff);
        }
      } else if (event.type === 'explosion') {
        host.fx.explosion(world(event.x, event.y, 0.25), event.radius);
        host.fx.decal(world(event.x, event.y, 0.01), 0x0a0c0e, 0.9 + event.radius * 0.7);
      } else if (event.type === 'down') {
        host.fx.death(world(event.x, event.y, 0.5), 'xcom');
        host.fx.decal(world(event.x, event.y, 0.01), 0x5c1010, 0.55);
      } else if (event.type === 'revive') {
        host.fx.heal(world(event.x, event.y, 0.6));
      } else if (event.type === 'death') {
        host.fx.death(world(event.x, event.y, 0.5), event.faction);
        host.fx.decal(world(event.x, event.y, 0.01), event.faction === 'alien' ? 0x1f8f6a : 0x5c1010, 0.72);
      } else if (event.type === 'heal' || event.type === 'pickup') {
        host.fx.heal(world(event.x, event.y, 0.3));
      } else if (event.type === 'stun') {
        host.fx.stun(world(event.from.x, event.from.y, 0.95), world(event.to.x, event.to.y, 0.8), event.hit);
      } else if (event.type === 'psionic') {
        host.fx.psionic(world(event.from.x, event.from.y, 1.1), world(event.to.x, event.to.y, 0.9));
      }
    }
  }


export function updateBattle(host: AnimHost, dt: number, elapsed: number) {
    host.fx.update(dt);
    host.target.lerp(host.desired, Math.min(1, dt * 6));
    host.distance += (host.desiredDistance - host.distance) * Math.min(1, dt * 6);

    // Переиспользуемый вектор: в кадре не должно быть аллокаций.
    const dir = host.cameraDir;
    dir.set(
      Math.sin(host.azimuth) * Math.cos(host.elevation),
      Math.sin(host.elevation),
      Math.cos(host.azimuth) * Math.cos(host.elevation)
    );
    host.engine.camera.position.copy(host.target).addScaledVector(dir, host.distance);
    host.engine.camera.lookAt(host.target);

    for (const mesh of host.pickupViews.values()) {
      if (!mesh.visible) continue;
      mesh.rotation.y = elapsed * 1.6;
      mesh.position.y += Math.sin(elapsed * 3 + mesh.position.x) * 0.0012;
    }

    host.ring.rotation.z = elapsed * 0.9;
    const pulse = 1 + Math.sin(elapsed * 3) * 0.06;
    host.ring.scale.setScalar(pulse);

    // Туман медленно дрейфует: лёгкий наклон и дыхание по высоте.
    if (host.mist) {
      host.mist.rotation.y = Math.sin(elapsed * 0.05) * 0.05;
      host.mist.position.y = Math.sin(elapsed * 0.35) * 0.06;
    }

    for (const view of host.unitViews.values()) {
      const { model } = view;
      const rest = model.restPose;
      const aim = model.aimPose;
      // 0 — походная поза, 1 — прицел; таймер плавно гаснет после выстрела.
      view.aim = Math.max(0, view.aim - dt * 0.9);
      if (view.recoil > 0) view.recoil = Math.max(0, view.recoil - dt * 5.2);
      const blend = Math.min(1, view.aim);
      const recoil = view.recoil;
      const walk = view.walk;
      // Бег: шире шаг, корпус наклонён вперёд, руки работают в противофазе ног.
      const step = Math.sin(elapsed * (10 + walk * 6)) * walk;

      if (view.walk > 0) view.walk = Math.max(0, view.walk - dt * 2.4);
      if (view.flinch > 0) view.flinch = Math.max(0, view.flinch - dt * 3.2);

      // Дыхание: корпус и голова живут, даже когда боец стоит.
      const breath = Math.sin(elapsed * 1.7 + view.seed);
      model.torso.position.y = view.torsoY + breath * 0.006 + Math.abs(step) * 0.012;
      model.torso.rotation.x = -walk * 0.12 - blend * 0.05 + recoil * 0.1;
      model.torso.rotation.z = Math.sin(elapsed * 7 + view.seed) * 0.03 * walk;
      model.head.rotation.y = Math.sin(elapsed * 0.6 + view.seed) * 0.08 - blend * 0.12;
      model.head.rotation.x = walk * 0.08;

      model.leftLeg.rotation.x = step * 0.62;
      model.rightLeg.rotation.x = -step * 0.62;
      model.leftArm.rotation.x = rest.leftArm + (aim.leftArm - rest.leftArm) * blend - step * 0.42 - recoil * 0.12;
      model.rightArm.rotation.x = rest.rightArm + (aim.rightArm - rest.rightArm) * blend + step * 0.34 + recoil * 0.2;
      model.leftArm.rotation.z = rest.leftArmZ + (aim.leftArmZ - rest.leftArmZ) * blend;
      model.rightArm.rotation.z = -rest.leftArmZ * 0.5;
      // Отдача: оружие уходит назад и задирает ствол вверх.
      model.weapon.position.z = 0.16 + (aim.weaponZ - 0.16) * blend - recoil * 0.09;
      model.weapon.rotation.x = -blend * 0.12 - recoil * 0.32;

      // Ветер: антенна и трубки покачиваются, у каждого юнита свой ритм.
      if (model.sway) {
        model.sway.rotation.x = Math.sin(elapsed * 1.6 + view.seed) * 0.16 + step * 0.05;
        model.sway.rotation.z = Math.cos(elapsed * 1.25 + view.seed * 1.7) * 0.18;
      }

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
        // Падение: заваливается назад со своим боковым креном, руки разлетаются, корпус чуть подпрыгивает.
        model.group.rotation.x = -Math.PI * 0.48 * eased;
        model.group.rotation.z = view.deathTilt * eased;
        model.group.position.y = -0.08 * eased + Math.sin(k * Math.PI) * 0.03;
        model.group.scale.setScalar(1 - 0.12 * eased);
        model.leftArm.rotation.z = -rest.leftArmZ * 0.5 - eased * 0.9;
        model.rightArm.rotation.z = rest.leftArmZ * 0.5 + eased * 0.7;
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
  }

export function standUpUnit(view: UnitView) {
  view.death = -1;
  view.recoil = 0;
  view.model.group.rotation.x = 0;
  view.model.group.rotation.z = 0;
  view.model.group.position.y = 0;
  view.model.group.scale.setScalar(1);
  view.bar.sprite.visible = true;
  view.shadow.visible = true;
  if (view.marker) view.marker.visible = false;
  if (view.halo) view.halo.visible = false;
}


export function pickFrom(host: AnimHost, clientX: number, clientY: number): { unitId?: string; tile?: { x: number; y: number } } {
  const state = host.state;
  if (!state) return {};
  const rect = host.engine.renderer.domElement.getBoundingClientRect();
  const pointer = new THREE.Vector2(
    ((clientX - rect.left) / rect.width) * 2 - 1,
    -((clientY - rect.top) / rect.height) * 2 + 1
  );
  const raycaster = new THREE.Raycaster();
  raycaster.setFromCamera(pointer, host.engine.camera);

  const unitGroups: THREE.Object3D[] = [];
  for (const [id, view] of host.unitViews) {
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

  if (host.terrainParts.length) {
    const hits = raycaster.intersectObjects(host.terrainParts.map((part) => part.mesh), false);
    if (hits.length) {
      const point = hits[0].point;
      const x = Math.floor(point.x + state.map.w / 2);
      const y = Math.floor(point.z + state.map.h / 2);
      if (x >= 0 && y >= 0 && x < state.map.w && y < state.map.h) return { tile: { x, y } };
    }
  }
  return {};
}

/** Светящиеся кристаллы артефактов; подобранные исчезают. */
export function syncPickupViews(host: AnimHost, state: BattleState) {
  const seen = new Set<string>();
  for (const pickup of state.pickups) {
    seen.add(pickup.id);
    let mesh = host.pickupViews.get(pickup.id);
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
      host.engine.scene.add(mesh);
      host.pickupViews.set(pickup.id, mesh);
    }
    const explored = state.explored[idx(state.map, pickup.x, pickup.y)];
    mesh.visible = !pickup.taken && Boolean(explored);
  }
  for (const [id, mesh] of host.pickupViews) {
    if (seen.has(id)) continue;
    host.engine.scene.remove(mesh);
    mesh.geometry.dispose();
    (mesh.material as THREE.Material).dispose();
    host.pickupViews.delete(id);
  }
}
