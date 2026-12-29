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
  private decalMesh: THREE.InstancedMesh | null = null;
  private decalTex: THREE.Texture | null = null;
  private decalNext = 0;
  private decalCount = 0;
  private readonly decalMax = 64;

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

    // Плазменный сгусток летит от стрелка к цели: у пришельцев крупнее и медленнее, у отряда — быстрый импульс.
    const alien = faction === 'alien';
    const boltColor = alien ? 0xff9a5c : 0x9ff6ff;
    const boltTex = alien ? this.glowWarm : this.glowCyan;
    const group = new THREE.Group();
    const head = this.sprite(boltTex, boltColor, alien ? 0.56 : 0.36, from.clone(), 1);
    const tail = this.sprite(boltTex, boltColor, alien ? 0.34 : 0.24, from.clone(), 0.65);
    const light = new THREE.PointLight(boltColor, alien ? 4 : 2.4, 5, 2);
    light.position.copy(from);
    group.add(head, tail, light);
    this.add({
      object: group,
      life: 0,
      ttl: alien ? 0.26 : 0.2,
      update: (_item, _dt, progress) => {
        const t = Math.min(1, progress * 1.15);
        head.position.lerpVectors(from, to, t);
        tail.position.lerpVectors(from, to, Math.max(0, t - 0.14));
        light.position.copy(head.position);
        const fade = progress > 0.75 ? 1 - (progress - 0.75) / 0.25 : 1;
        (head.material as THREE.SpriteMaterial).opacity = 0.95 * fade;
        (tail.material as THREE.SpriteMaterial).opacity = 0.6 * fade;
        light.intensity = (alien ? 4 : 2.4) * fade;
      },
      dispose: () => {
        (head.material as THREE.SpriteMaterial).dispose();
        (tail.material as THREE.SpriteMaterial).dispose();
      }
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

  /** Вспышка у дула: яркая звезда и короткий свет. */
  muzzleFlash(position: THREE.Vector3, faction: 'xcom' | 'alien' = 'xcom') {
    const color = faction === 'alien' ? 0xffa35c : 0x9ff0ff;
    const group = new THREE.Group();
    const flash = this.sprite(faction === 'alien' ? this.glowWarm : this.glowCyan, 0xffffff, 0.85, position.clone(), 1);
    const light = new THREE.PointLight(color, 6, 6, 2);
    light.position.copy(position);
    group.add(flash, light);
    this.add({
      object: group,
      life: 0,
      ttl: 0.12,
      update: (_item, _dt, progress) => {
        flash.scale.setScalar(0.85 + progress * 0.45);
        (flash.material as THREE.SpriteMaterial).opacity = 1 - progress;
        light.intensity = 6 * (1 - progress);
      },
      dispose: () => (flash.material as THREE.SpriteMaterial).dispose()
    });
  }

  /** Эффект щита и искр при попадании: пузырь, кольцо и разлёт искр. */
  shieldHit(position: THREE.Vector3, color = 0x6fd8ff) {
    const group = new THREE.Group();
    const bubbleGeo = new THREE.SphereGeometry(0.46, 14, 10);
    const bubbleMat = new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity: 0.34,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide
    });
    const bubble = new THREE.Mesh(bubbleGeo, bubbleMat);
    bubble.position.copy(position);
    const ringGeo = new THREE.TorusGeometry(0.34, 0.03, 6, 22);
    const ringMat = new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity: 0.85,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    });
    const ring = new THREE.Mesh(ringGeo, ringMat);
    ring.position.copy(position);
    ring.rotation.x = Math.PI / 2;

    const count = 14;
    const positions = new Float32Array(count * 3);
    const velocities: THREE.Vector3[] = [];
    for (let i = 0; i < count; i++) {
      positions[i * 3] = position.x;
      positions[i * 3 + 1] = position.y;
      positions[i * 3 + 2] = position.z;
      const dir = new THREE.Vector3(Math.random() - 0.5, Math.random() * 0.8 + 0.1, Math.random() - 0.5).normalize();
      velocities.push(dir.multiplyScalar(1.4 + Math.random() * 2.6));
    }
    const sparkGeo = new THREE.BufferGeometry();
    sparkGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const sparkMat = new THREE.PointsMaterial({
      size: 0.1,
      color,
      transparent: true,
      opacity: 1,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      map: this.glowCyan
    });
    const sparks = new THREE.Points(sparkGeo, sparkMat);
    group.add(bubble, ring, sparks);
    this.add({
      object: group,
      life: 0,
      ttl: 0.38,
      update: (_item, dt, progress) => {
        bubble.scale.setScalar(1 + progress * 0.7);
        bubbleMat.opacity = 0.34 * (1 - progress);
        ring.scale.setScalar(0.7 + progress * 1.9);
        ringMat.opacity = 0.85 * (1 - progress);
        const attr = sparkGeo.getAttribute('position') as THREE.BufferAttribute;
        for (let i = 0; i < count; i++) {
          velocities[i].y -= 4.5 * dt;
          attr.setXYZ(i, attr.getX(i) + velocities[i].x * dt, attr.getY(i) + velocities[i].y * dt, attr.getZ(i) + velocities[i].z * dt);
        }
        attr.needsUpdate = true;
        sparkMat.opacity = 1 - progress;
      },
      dispose: () => {
        bubbleGeo.dispose();
        bubbleMat.dispose();
        ringGeo.dispose();
        ringMat.dispose();
        sparkGeo.dispose();
        sparkMat.dispose();
      }
    });
  }

  /** Пятно на земле: кровь после гибели или гарь после взрыва. Один инстанс-меш на все пятна. */
  decal(position: THREE.Vector3, color: number, size = 0.7) {
    if (!this.decalMesh) {
      this.decalTex = createDecalTexture();
      const geo = new THREE.PlaneGeometry(1, 1);
      geo.rotateX(-Math.PI / 2);
      const mat = new THREE.MeshBasicMaterial({
        map: this.decalTex,
        transparent: true,
        depthWrite: false,
        opacity: 0.82,
        polygonOffset: true,
        polygonOffsetFactor: -2
      });
      const mesh = new THREE.InstancedMesh(geo, mat, this.decalMax);
      mesh.count = 0;
      mesh.frustumCulled = false;
      mesh.renderOrder = 0;
      this.scene.add(mesh);
      this.decalMesh = mesh;
    }
    const i = this.decalNext % this.decalMax;
    this.decalNext += 1;
    this.decalCount = Math.min(this.decalMax, this.decalCount + 1);
    const matrix = new THREE.Matrix4().compose(
      new THREE.Vector3(position.x, position.y + 0.012, position.z),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(0, Math.random() * Math.PI * 2, 0)),
      new THREE.Vector3(size, 1, size)
    );
    this.decalMesh.setMatrixAt(i, matrix);
    this.decalMesh.setColorAt(i, new THREE.Color(color));
    this.decalMesh.count = this.decalCount;
    this.decalMesh.instanceMatrix.needsUpdate = true;
    if (this.decalMesh.instanceColor) this.decalMesh.instanceColor.needsUpdate = true;
  }

  clearDecals() {
    this.decalNext = 0;
    this.decalCount = 0;
    if (this.decalMesh) this.decalMesh.count = 0;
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
    if (this.decalMesh) {
      this.scene.remove(this.decalMesh);
      this.decalMesh.geometry.dispose();
      (this.decalMesh.material as THREE.Material).dispose();
      this.decalMesh.dispose();
      this.decalMesh = null;
    }
    this.decalTex?.dispose();
    this.decalTex = null;
    this.glow.dispose();
    this.glowWarm.dispose();
    this.glowCyan.dispose();
    this.glowPurple.dispose();
    this.smokeTex.dispose();
  }
}

/** Пятно-декаль для земли: брызги крови и гарь от взрыва. Белое, чтобы тонировать цветом экземпляра. */
function createDecalTexture(): THREE.Texture {
  const size = 128;
  const c = document.createElement("canvas");
  c.width = size;
  c.height = size;
  const ctx = c.getContext("2d")!;
  let seed = 777;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed & 0xffff) / 0xffff;
  };
  const cx = size / 2;
  const cy = size / 2;
  const blot = (x: number, y: number, r: number) => {
    const grad = ctx.createRadialGradient(x, y, 0, x, y, r);
    grad.addColorStop(0, "rgba(255,255,255,0.95)");
    grad.addColorStop(0.65, "rgba(255,255,255,0.75)");
    grad.addColorStop(1, "rgba(255,255,255,0)");
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  };
  blot(cx, cy, 34);
  for (let i = 0; i < 10; i++) {
    const angle = rand() * Math.PI * 2;
    const dist = 18 + rand() * 30;
    blot(cx + Math.cos(angle) * dist, cy + Math.sin(angle) * dist, 6 + rand() * 10);
  }
  for (let i = 0; i < 14; i++) {
    const angle = rand() * Math.PI * 2;
    const dist = 38 + rand() * 20;
    blot(cx + Math.cos(angle) * dist, cy + Math.sin(angle) * dist, 1.5 + rand() * 2.5);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
