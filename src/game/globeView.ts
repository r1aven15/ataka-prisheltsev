/** 3D-глобус: день/ночь, атмосфера, метки базы и НЛО, вращение с инерцией. */
import * as THREE from 'three';
import type { GeoState } from '../logic/types';
import { SceneEngine } from './engine';
import { createEarthTextures, createGlowTexture, createStars } from './textures';
import { PALETTE, type Quality } from './theme';

const GLOBE_RADIUS = 5;

const VERTEX = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vNormal;
  varying vec3 vViewDir;
  void main() {
    vUv = uv;
    vNormal = normalize(mat3(modelMatrix) * normal);
    vec4 world = modelMatrix * vec4(position, 1.0);
    vViewDir = normalize(cameraPosition - world.xyz);
    gl_Position = projectionMatrix * viewMatrix * world;
  }
`;

const FRAGMENT = /* glsl */ `
  uniform sampler2D dayMap;
  uniform sampler2D nightMap;
  uniform vec3 sunDir;
  varying vec2 vUv;
  varying vec3 vNormal;
  varying vec3 vViewDir;

  void main() {
    float d = dot(normalize(vNormal), normalize(sunDir));
    float dayMix = smoothstep(-0.2, 0.22, d);
    vec3 dayTex = pow(texture2D(dayMap, vUv).rgb, vec3(2.2));
    vec3 nightTex = pow(texture2D(nightMap, vUv).rgb, vec3(2.2));
    vec3 day = dayTex * vec3(1.06, 1.0, 0.92) * (0.75 + 2.9 * clamp(d, 0.0, 1.0));
    vec3 night = nightTex * 3.2;
    vec3 color = mix(night + vec3(0.01, 0.02, 0.04), day, dayMix);
    float rim = pow(1.0 - clamp(dot(normalize(vNormal), normalize(vViewDir)), 0.0, 1.0), 3.6);
    color += vec3(0.12, 0.38, 0.75) * rim * 0.5;
    gl_FragColor = vec4(color, 1.0);
  }
`;

const ATMO_FRAGMENT = /* glsl */ `
  varying vec3 vNormal;
  varying vec3 vViewDir;
  uniform vec3 color;
  void main() {
    float rim = pow(1.0 - clamp(dot(normalize(vNormal), normalize(vViewDir)), 0.0, 1.0), 2.4);
    gl_FragColor = vec4(color, rim * 0.38);
  }
`;

export interface GlobeCallbacks {
  onBaseClick?: () => void;
  onUfoClick?: () => void;
}

export class GlobeView {
  private engine: SceneEngine;
  private globeGroup = new THREE.Group();
  private earthMaterial: THREE.ShaderMaterial;
  private atmosphere: THREE.Mesh;
  private clouds: THREE.Mesh;
  private baseMarker: THREE.Group;
  private ufoMarker: THREE.Group;
  private sun: THREE.DirectionalLight;
  private spin = 0.12;
  /** Множитель автопрокрутки: задаётся скоростью игрового времени (1×/5×/30×). */
  private spinScale = 0.35;
  private tilt = 0.25;
  private velocity = 0;
  private distance = 25.5;
  private desiredDistance = 25.5;
  private pointers = new Map<number, { x: number; y: number }>();
  private lastPointer = { x: 0, y: 0 };
  private dragging = false;
  private pinchStart = 0;
  private pinchDistance = 0;
  private idle = 0;
  private raycaster = new THREE.Raycaster();
  private disposed = false;

  constructor(
    container: HTMLElement,
    private callbacks: GlobeCallbacks = {},
    quality: Quality = 'high',
    interactive = true
  ) {
    this.engine = new SceneEngine(container, { quality, fov: 30, bloom: { strength: 0.7, radius: 0.8, threshold: 0.62 } });
    this.engine.scene.background = new THREE.Color(0x03070b);
    this.engine.camera.position.set(0, 2.2, this.distance);

    const textures = createEarthTextures(7);
    this.earthMaterial = new THREE.ShaderMaterial({
      uniforms: {
        dayMap: { value: textures.day },
        nightMap: { value: textures.night },
        sunDir: { value: new THREE.Vector3(1, 0.35, 0.55).normalize() }
      },
      vertexShader: VERTEX,
      fragmentShader: FRAGMENT
    });
    const earth = new THREE.Mesh(new THREE.SphereGeometry(GLOBE_RADIUS, 96, 64), this.earthMaterial);
    earth.castShadow = false;
    earth.receiveShadow = false;

    this.atmosphere = new THREE.Mesh(
      new THREE.SphereGeometry(GLOBE_RADIUS * 1.035, 64, 48),
      new THREE.ShaderMaterial({
        uniforms: { color: { value: new THREE.Color(0x3fa9ff) } },
        vertexShader: VERTEX,
        fragmentShader: ATMO_FRAGMENT,
        transparent: true,
        blending: THREE.AdditiveBlending,
        side: THREE.BackSide,
        depthWrite: false
      })
    );

    this.clouds = new THREE.Mesh(
      new THREE.SphereGeometry(GLOBE_RADIUS * 1.012, 64, 48),
      new THREE.MeshStandardMaterial({
        color: 0xdfeaf2,
        transparent: true,
        opacity: 0.05,
        roughness: 1,
        depthWrite: false
      })
    );

    this.globeGroup.add(earth, this.atmosphere, this.clouds);
    this.engine.scene.add(this.globeGroup);

    this.engine.scene.add(createStars(1600, 90));

    this.sun = new THREE.DirectionalLight(0xfff1d0, 2.4);
    this.sun.position.set(12, 8, 10);
    this.engine.scene.add(this.sun, new THREE.AmbientLight(0x3a5a7a, 0.6));

    const sunGlow = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: createGlowTexture('255,240,200'),
        color: 0xffffff,
        transparent: true,
        opacity: 0.85,
        blending: THREE.AdditiveBlending,
        depthWrite: false
      })
    );
    sunGlow.scale.setScalar(14);
    sunGlow.position.set(26, 16, 22);
    this.engine.scene.add(sunGlow);

    this.baseMarker = this.buildBaseMarker();
    this.ufoMarker = this.buildUfoMarker();
    this.globeGroup.add(this.baseMarker, this.ufoMarker);

    this.engine.onUpdate(this.update);
    if (interactive) this.bindInput();
  }

  private buildBaseMarker(): THREE.Group {
    const group = new THREE.Group();
    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(0.2, 0.028, 8, 28),
      new THREE.MeshStandardMaterial({ color: PALETTE.accent, emissive: PALETTE.accent, emissiveIntensity: 2.6 })
    );
    ring.rotation.x = Math.PI / 2;
    const pin = new THREE.Mesh(
      new THREE.ConeGeometry(0.08, 0.3, 8),
      new THREE.MeshStandardMaterial({ color: 0x9df6e4, emissive: PALETTE.accent, emissiveIntensity: 1.6 })
    );
    pin.position.y = 0.18;
    const halo = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: createGlowTexture('110,240,220'),
        color: 0xffffff,
        transparent: true,
        opacity: 0.5,
        blending: THREE.AdditiveBlending,
        depthWrite: false
      })
    );
    halo.scale.setScalar(1.1);
    halo.position.y = 0.2;
    group.add(ring, pin, halo);
    group.userData.kind = 'base';
    return group;
  }

  private buildUfoMarker(): THREE.Group {
    const group = new THREE.Group();
    const body = new THREE.Mesh(
      new THREE.CylinderGeometry(0.16, 0.1, 0.06, 12),
      new THREE.MeshStandardMaterial({ color: 0x9a9a9a, metalness: 0.7, roughness: 0.3 })
    );
    const dome = new THREE.Mesh(
      new THREE.SphereGeometry(0.08, 10, 8, 0, Math.PI * 2, 0, Math.PI / 2),
      new THREE.MeshStandardMaterial({ color: PALETTE.danger, emissive: PALETTE.danger, emissiveIntensity: 2.2 })
    );
    dome.position.y = 0.03;
    const glow = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: createGlowTexture('255,110,120'),
        color: 0xffffff,
        transparent: true,
        opacity: 0.75,
        blending: THREE.AdditiveBlending,
        depthWrite: false
      })
    );
    glow.scale.setScalar(0.8);
    group.add(body, dome, glow);
    group.userData.kind = 'ufo';
    group.visible = false;
    return group;
  }

  private toVector(lat: number, lon: number, radius = GLOBE_RADIUS * 1.004): THREE.Vector3 {
    const phi = ((90 - lat) * Math.PI) / 180;
    const theta = ((lon + 180) * Math.PI) / 180;
    return new THREE.Vector3(
      -radius * Math.sin(phi) * Math.cos(theta),
      radius * Math.cos(phi),
      radius * Math.sin(phi) * Math.sin(theta)
    );
  }

  private orientToSurface(group: THREE.Group, position: THREE.Vector3) {
    group.position.copy(position);
    const normal = position.clone().normalize();
    group.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), normal);
  }

  /** Скорость автопрокрутки глобуса: 0 — стоит, 1 — 1×, 30 — 30×. */
  setSpinSpeed(scale: number) {
    this.spinScale = scale;
  }

  /** Текущий угол поворота — для тестов и отладки. */
  get spinAngle(): number {
    return this.spin;
  }

  setGeo(geo: GeoState) {
    this.orientToSurface(this.baseMarker, this.toVector(geo.base.lat, geo.base.lon));
    if (geo.ufo) {
      this.ufoMarker.visible = true;
      this.orientToSurface(this.ufoMarker, this.toVector(geo.ufo.lat, geo.ufo.lon, GLOBE_RADIUS * 1.02));
    } else {
      this.ufoMarker.visible = false;
    }
    this.setSunTime(geo.time);
  }

  /** Положение солнца зависит от времени суток на базе. */
  setSunTime(minutes: number) {
    const hours = ((minutes / 60) % 24 + 24) % 24;
    const angle = ((hours - 12) / 24) * Math.PI * 2;
    // Смещение в сторону камеры: видимая сторона всегда частично освещена.
    const dir = new THREE.Vector3(Math.cos(angle) * 0.55, 0.32, 0.95).normalize();
    (this.earthMaterial.uniforms.sunDir.value as THREE.Vector3).copy(dir);
    this.sun.position.copy(dir).multiplyScalar(30);
  }

  private bindInput() {
    const element = this.engine.renderer.domElement;

    const onDown = (event: PointerEvent) => {
      element.setPointerCapture(event.pointerId);
      this.pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
      this.lastPointer = { x: event.clientX, y: event.clientY };
      this.dragging = false;
      this.idle = 0;
      if (this.pointers.size === 2) {
        const [a, b] = [...this.pointers.values()];
        this.pinchStart = Math.hypot(a.x - b.x, a.y - b.y);
        this.pinchDistance = this.desiredDistance;
      }
    };

    const onMove = (event: PointerEvent) => {
      if (!this.pointers.has(event.pointerId)) return;
      this.pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
      this.idle = 0;

      if (this.pointers.size === 2) {
        const [a, b] = [...this.pointers.values()];
        const dist = Math.hypot(a.x - b.x, a.y - b.y);
        if (this.pinchStart > 0) {
          this.desiredDistance = THREE.MathUtils.clamp(this.pinchDistance * (this.pinchStart / Math.max(1, dist)), 11, 30);
        }
        return;
      }

      const dx = event.clientX - this.lastPointer.x;
      const dy = event.clientY - this.lastPointer.y;
      if (Math.abs(dx) + Math.abs(dy) > 2) this.dragging = true;
      this.spin += dx * 0.005;
      this.tilt = THREE.MathUtils.clamp(this.tilt + dy * 0.003, -0.7, 0.7);
      this.velocity = dx * 0.0006;
      this.lastPointer = { x: event.clientX, y: event.clientY };
    };

    const onUp = (event: PointerEvent) => {
      this.pointers.delete(event.pointerId);
      if (this.pointers.size < 2) this.pinchStart = 0;
      if (!this.dragging) {
        const rect = element.getBoundingClientRect();
        const pointer = new THREE.Vector2(
          ((event.clientX - rect.left) / rect.width) * 2 - 1,
          -((event.clientY - rect.top) / rect.height) * 2 + 1
        );
        this.raycaster.setFromCamera(pointer, this.engine.camera);
        const hits = this.raycaster.intersectObjects([this.baseMarker, this.ufoMarker], true);
        if (hits.length) {
          let node: THREE.Object3D | null = hits[0].object;
          while (node && !node.userData.kind) node = node.parent;
          if (node?.userData.kind === 'base') this.callbacks.onBaseClick?.();
          if (node?.userData.kind === 'ufo') this.callbacks.onUfoClick?.();
        }
      }
      this.dragging = false;
    };

    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      this.desiredDistance = THREE.MathUtils.clamp(this.desiredDistance * (1 + event.deltaY * 0.001), 11, 30);
    };

    element.addEventListener('pointerdown', onDown);
    element.addEventListener('pointermove', onMove);
    element.addEventListener('pointerup', onUp);
    element.addEventListener('pointercancel', onUp);
    element.addEventListener('wheel', onWheel, { passive: false });
    this.cleanupInput = () => {
      element.removeEventListener('pointerdown', onDown);
      element.removeEventListener('pointermove', onMove);
      element.removeEventListener('pointerup', onUp);
      element.removeEventListener('pointercancel', onUp);
      element.removeEventListener('wheel', onWheel);
    };
  }

  private cleanupInput: () => void = () => {};

  private update = (dt: number, elapsed: number) => {
    this.idle += dt;
    if (!this.dragging) {
      // Автопрокрутка — в радианах в секунду; инерция после броска остаётся «покадровой».
      const autoSpin = this.idle > 2.5 ? Math.min(1, 0.05 * this.spinScale) : 0;
      this.spin += this.velocity * dt * 60 + autoSpin * dt;
      this.velocity *= 0.94;
    }
    this.globeGroup.rotation.y = this.spin;
    this.globeGroup.rotation.x = this.tilt;
    this.clouds.rotation.y += dt * 0.02 * Math.min(4, Math.max(0.6, this.spinScale));

    this.distance += (this.desiredDistance - this.distance) * Math.min(1, dt * 5);
    this.engine.camera.position.set(0, 2.2, this.distance);
    this.engine.camera.lookAt(0, 0, 0);

    if (this.ufoMarker.visible) {
      const pulse = 1 + Math.sin(elapsed * 4) * 0.18;
      this.ufoMarker.scale.setScalar(pulse);
    }
    this.baseMarker.children.forEach((child, i) => {
      if (i === 2) {
        const material = (child as THREE.Sprite).material as THREE.SpriteMaterial;
        material.opacity = 0.35 + Math.sin(elapsed * 2) * 0.12;
      }
    });
  };

  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    this.cleanupInput();
    this.engine.dispose();
  }
}
