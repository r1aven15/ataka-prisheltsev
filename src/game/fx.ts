/** Эффекты: трассеры, вспышки, взрывы, огонь, дым, пси-удар. */
import * as THREE from 'three';
import { createGlowTexture, createSmokeTexture } from './textures';
import { PALETTE } from './theme';

interface FxItem {
  object: THREE.Object3D;
  life: number;
  ttl: number;
  update?: (item: FxItem, dt: number, progress: number) => void;
  dispose?: () => void;
}

export class Fx {
  private items: FxItem[] = [];
  private glow = createGlowTexture('255,255,255');
  private glowWarm = createGlowTexture('255,170,80');
  private glowCyan = createGlowTexture('120,240,255');
  private glowPurple = createGlowTexture('190,120,255');
  private smokeTex = createSmokeTexture();
  private fires = new Map<string, { sprite: THREE.Sprite; light: THREE.PointLight }>();

  constructor(private scene: THREE.Scene) {}

  private add(item: FxItem) {
    this.scene.add(item.object);
    this.items.push(item);
    return item;
  }

  private sprite(tex: THREE.Texture, color: number, size: number, pos: THREE.Vector3, opacity = 1) {
    const material = new THREE.SpriteMaterial({
      map: tex,
      color,
      transparent: true,
      opacity,
      depthWrite: false,
      blending: THREE.AdditiveBlending
    });
    const sprite = new THREE.Sprite(material);
    sprite.position.copy(pos);
    sprite.scale.setScalar(size);
    return sprite;
  }

  tracer(from: THREE.Vector3, to: THREE.Vector3, faction: 'xcom' | 'alien') {
    const geometry = new THREE.BufferGeometry().setFromPoints([from, to]);
    const material = new THREE.LineBasicMaterial({
      color: faction === 'xcom' ? PALETTE.tracerXcom : PALETTE.tracerAlien,
      transparent: true,
      opacity: 1,
      blending: THREE.AdditiveBlending
    });
    const line = new THREE.Line(geometry, material);
    this.add({
      object: line,
      life: 0,
      ttl: 0.22,
      update: (_item, _dt, progress) => {
        material.opacity = 1 - progress;
      },
      dispose: () => {
        geometry.dispose();
        material.dispose();
      }
    });

    const flash = this.sprite(faction === 'xcom' ? this.glowCyan : this.glowWarm, 0xffffff, 0.5, from, 0.9);
    this.add({
      object: flash,
      life: 0,
      ttl: 0.12,
      update: (_item, _dt, progress) => {
        (flash.material as THREE.SpriteMaterial).opacity = 0.9 * (1 - progress);
        flash.scale.setScalar(0.5 + progress * 0.4);
      },
      dispose: () => (flash.material as THREE.SpriteMaterial).dispose()
    });

    const impact = this.sprite(this.glowWarm, 0xffffff, 0.6, to, 1);
    this.add({
      object: impact,
      life: 0,
      ttl: 0.25,
      update: (_item, _dt, progress) => {
        (impact.material as THREE.SpriteMaterial).opacity = 1 - progress;
        impact.scale.setScalar(0.6 + progress * 0.8);
      },
      dispose: () => (impact.material as THREE.SpriteMaterial).dispose()
    });
  }

  explosion(position: THREE.Vector3, radius = 2) {
    const ringGeo = new THREE.RingGeometry(0.2, 0.3, 28);
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0xffb066,
      transparent: true,
      opacity: 0.9,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending
    });
    const ring = new THREE.Mesh(ringGeo, ringMat);
    ring.rotation.x = -Math.PI / 2;
    ring.position.copy(position);
    this.add({
      object: ring,
      life: 0,
      ttl: 0.55,
      update: (_item, _dt, progress) => {
        ring.scale.setScalar(1 + progress * radius * 3);
        ringMat.opacity = 0.9 * (1 - progress);
      },
      dispose: () => {
        ringGeo.dispose();
        ringMat.dispose();
      }
    });

    const light = new THREE.PointLight(0xffa050, 8, radius * 4, 2);
    light.position.copy(position).add(new THREE.Vector3(0, 0.8, 0));
    this.add({
      object: light,
      life: 0,
      ttl: 0.4,
      update: (_item, _dt, progress) => {
        light.intensity = 8 * (1 - progress);
      }
    });

    const count = 26;
    const positions = new Float32Array(count * 3);
    const velocities: THREE.Vector3[] = [];
    for (let i = 0; i < count; i++) {
      positions[i * 3] = position.x;
      positions[i * 3 + 1] = position.y + 0.3;
      positions[i * 3 + 2] = position.z;
      const dir = new THREE.Vector3(Math.random() - 0.5, Math.random() * 0.9, Math.random() - 0.5).normalize();
      velocities.push(dir.multiplyScalar(2 + Math.random() * 4));
    }
    const sparkGeo = new THREE.BufferGeometry();
    sparkGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const sparkMat = new THREE.PointsMaterial({
      size: 0.14,
      color: 0xffc070,
      transparent: true,
      opacity: 1,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      map: this.glowWarm
    });
    const sparks = new THREE.Points(sparkGeo, sparkMat);
    this.add({
      object: sparks,
      life: 0,
      ttl: 0.9,
      update: (_item, dt, progress) => {
        const attr = sparkGeo.getAttribute('position') as THREE.BufferAttribute;
        for (let i = 0; i < count; i++) {
          velocities[i].y -= 9 * dt;
          attr.setXYZ(
            i,
            attr.getX(i) + velocities[i].x * dt,
            attr.getY(i) + velocities[i].y * dt,
            attr.getZ(i) + velocities[i].z * dt
          );
        }
        attr.needsUpdate = true;
        sparkMat.opacity = 1 - progress;
      },
      dispose: () => {
        sparkGeo.dispose();
        sparkMat.dispose();
      }
    });

    for (let i = 0; i < 5; i++) {
      const puff = this.sprite(this.smokeTex, 0x8d9299, 1.4, position.clone().add(new THREE.Vector3((Math.random() - 0.5) * 1.2, 0.4 + Math.random() * 0.6, (Math.random() - 0.5) * 1.2)), 0.6);
      (puff.material as THREE.SpriteMaterial).blending = THREE.NormalBlending;
      this.add({
        object: puff,
        life: -i * 0.05,
        ttl: 1.4,
        update: (_item, dt, progress) => {
          puff.position.y += dt * 0.55;
          puff.scale.setScalar(1.4 + progress * 1.8);
          (puff.material as THREE.SpriteMaterial).opacity = 0.5 * (1 - progress);
        },
        dispose: () => (puff.material as THREE.SpriteMaterial).dispose()
      });
    }
  }

  muzzleFlash(position: THREE.Vector3) {
    const light = new THREE.PointLight(0x9ff0ff, 6, 6, 2);
    light.position.copy(position);
    this.add({
      object: light,
      life: 0,
      ttl: 0.1,
      update: (_item, _dt, progress) => {
        light.intensity = 6 * (1 - progress);
      }
    });
  }

  death(position: THREE.Vector3, faction: 'xcom' | 'alien') {
    const color = faction === 'alien' ? 0xff6a5c : 0x9fd8ff;
    for (let i = 0; i < 6; i++) {
      const puff = this.sprite(this.smokeTex, color, 0.8, position.clone().add(new THREE.Vector3((Math.random() - 0.5) * 0.5, 0.3 + Math.random() * 0.4, (Math.random() - 0.5) * 0.5)), 0.55);
      (puff.material as THREE.SpriteMaterial).blending = THREE.NormalBlending;
      this.add({
        object: puff,
        life: 0,
        ttl: 1.1,
        update: (_item, dt, progress) => {
          puff.position.y += dt * 0.4;
          puff.scale.setScalar(0.8 + progress * 1.1);
          (puff.material as THREE.SpriteMaterial).opacity = 0.5 * (1 - progress);
        },
        dispose: () => (puff.material as THREE.SpriteMaterial).dispose()
      });
    }
  }

  heal(position: THREE.Vector3) {
    for (let i = 0; i < 5; i++) {
      const sprite = this.sprite(this.glowCyan, 0x6bffb0, 0.45, position.clone().add(new THREE.Vector3((Math.random() - 0.5) * 0.4, 0.4 + i * 0.18, (Math.random() - 0.5) * 0.4)), 0.9);
      this.add({
        object: sprite,
        life: 0,
        ttl: 0.9,
        update: (_item, dt, progress) => {
          sprite.position.y += dt * 0.8;
          (sprite.material as THREE.SpriteMaterial).opacity = 0.9 * (1 - progress);
        },
        dispose: () => (sprite.material as THREE.SpriteMaterial).dispose()
      });
    }
  }

  psionic(from: THREE.Vector3, to: THREE.Vector3) {
    const geometry = new THREE.BufferGeometry().setFromPoints([from, to]);
    const material = new THREE.LineBasicMaterial({
      color: 0xc07bff,
      transparent: true,
      opacity: 1,
      blending: THREE.AdditiveBlending
    });
    const line = new THREE.Line(geometry, material);
    this.add({
      object: line,
      life: 0,
      ttl: 0.5,
      update: (_item, _dt, progress) => {
        material.opacity = Math.sin(progress * Math.PI) * 1;
      },
      dispose: () => {
        geometry.dispose();
        material.dispose();
      }
    });
    const burst = this.sprite(this.glowPurple, 0xffffff, 1.2, to, 0.9);
    this.add({
      object: burst,
      life: 0,
      ttl: 0.5,
      update: (_item, _dt, progress) => {
        burst.scale.setScalar(1.2 + progress);
        (burst.material as THREE.SpriteMaterial).opacity = 0.9 * (1 - progress);
      },
      dispose: () => (burst.material as THREE.SpriteMaterial).dispose()
    });
  }

  /** Стан-луч: ломаная электрическая дуга от бойца к пришельцу. */
  stun(from: THREE.Vector3, to: THREE.Vector3, hit: boolean) {
    const points: THREE.Vector3[] = [from];
    const segments = 6;
    for (let i = 1; i < segments; i++) {
      const t = i / segments;
      const point = from.clone().lerp(to, t);
      const jitter = hit ? 0.22 : 0.5;
      point.x += (Math.random() - 0.5) * jitter;
      point.y += (Math.random() - 0.5) * jitter;
      point.z += (Math.random() - 0.5) * jitter;
      points.push(point);
    }
    points.push(to);
    const geometry = new THREE.BufferGeometry().setFromPoints(points);
    const material = new THREE.LineBasicMaterial({
      color: hit ? 0x5cf0d2 : 0x8aa8b8,
      transparent: true,
      opacity: 1,
      blending: THREE.AdditiveBlending
    });
    const arc = new THREE.Line(geometry, material);
    this.add({
      object: arc,
      life: 0,
      ttl: 0.32,
      update: (_item, _dt, progress) => {
        material.opacity = (1 - progress) * (0.6 + Math.random() * 0.4);
      },
      dispose: () => {
        geometry.dispose();
        material.dispose();
      }
    });
    if (!hit) return;
    const burst = this.sprite(this.glowCyan, 0xffffff, 1.1, to, 0.9);
    this.add({
      object: burst,
      life: 0,
      ttl: 0.45,
      update: (_item, _dt, progress) => {
        burst.scale.setScalar(1.1 + progress * 0.8);
        (burst.material as THREE.SpriteMaterial).opacity = 0.9 * (1 - progress);
      },
      dispose: () => (burst.material as THREE.SpriteMaterial).dispose()
    });
  }

  /** Постоянный очаг огня на клетке. */
  setFire(key: string, position: THREE.Vector3, on: boolean) {
    const existing = this.fires.get(key);
    if (!on) {
      if (existing) {
        this.scene.remove(existing.sprite, existing.light);
        (existing.sprite.material as THREE.SpriteMaterial).dispose();
        this.fires.delete(key);
      }
      return;
    }
    if (existing) return;
    const sprite = this.sprite(this.glowWarm, 0xffb066, 0.9, position.clone().add(new THREE.Vector3(0, 0.3, 0)), 0.9);
    const light = new THREE.PointLight(0xff7a33, 2.4, 5, 2);
    light.position.copy(position).add(new THREE.Vector3(0, 0.6, 0));
    this.scene.add(sprite, light);
    this.fires.set(key, { sprite, light });
  }

  clearFires() {
    for (const key of [...this.fires.keys()]) this.setFire(key, new THREE.Vector3(), false);
  }

  update(dt: number) {
    for (let i = this.items.length - 1; i >= 0; i--) {
      const item = this.items[i];
      item.life += dt;
      if (item.life < 0) continue;
      const progress = Math.min(1, item.life / item.ttl);
      item.update?.(item, dt, progress);
      if (item.life >= item.ttl) {
        this.scene.remove(item.object);
        item.dispose?.();
        this.items.splice(i, 1);
      }
    }
    for (const { sprite, light } of this.fires.values()) {
      const flicker = 0.85 + Math.sin(performance.now() * 0.012) * 0.12 + Math.random() * 0.06;
      sprite.scale.setScalar(0.9 * flicker);
      light.intensity = 2.4 * flicker;
    }
  }

  dispose() {
    for (const item of this.items) {
      this.scene.remove(item.object);
      item.dispose?.();
    }
    this.items = [];
    this.clearFires();
    this.glow.dispose();
    this.glowWarm.dispose();
    this.glowCyan.dispose();
    this.glowPurple.dispose();
    this.smokeTex.dispose();
  }
}
