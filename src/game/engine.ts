/** Базовый слой рендера: WebGL2, тени, постобработка и цикл кадров. */
import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { SMAAPass } from 'three/examples/jsm/postprocessing/SMAAPass.js';
import type { Quality } from './theme';
import { FpsMeter, nextPixelRatio, pixelRatioCap } from './quality';

export interface EngineOptions {
  quality?: Quality;
  fov?: number;
  bloom?: { strength: number; radius: number; threshold: number };
}

export interface RenderStats {
  fps: number;
  calls: number;
  triangles: number;
  pixelRatio: number;
}

/**
 * Виньетка и мягкая цветокоррекция: тёмные края держат фокус на центре карты,
 * лёгкий подъём контраста убирает «плоскость» однотонных полигонов.
 */
const GradeShader = {
  uniforms: {
    tDiffuse: { value: null as THREE.Texture | null },
    strength: { value: 0.55 },
    contrast: { value: 1.06 }
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform float strength;
    uniform float contrast;
    varying vec2 vUv;
    void main() {
      vec4 color = texture2D(tDiffuse, vUv);
      vec2 centered = vUv - 0.5;
      float vignette = smoothstep(0.85, 0.25, length(centered));
      color.rgb *= mix(1.0, vignette, strength);
      color.rgb = (color.rgb - 0.5) * contrast + 0.5;
      gl_FragColor = color;
    }
  `
};

export class SceneEngine {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly camera: THREE.PerspectiveCamera;
  readonly clock = new THREE.Clock();
  private composer: EffectComposer | null = null;
  private frame = 0;
  private running = true;
  private resizeObserver: ResizeObserver | null = null;
  private updateFns: ((dt: number, elapsed: number) => void)[] = [];
  private meter = new FpsMeter();
  private ratioCap: number;
  private ratioAge = 0;
  private frames = 0;
  readonly quality: Quality;

  constructor(readonly container: HTMLElement, options: EngineOptions = {}) {
    this.quality = options.quality ?? 'high';
    this.ratioCap = pixelRatioCap(this.quality);
    this.renderer = new THREE.WebGLRenderer({
      antialias: this.quality !== 'low',
      powerPreference: 'high-performance',
      alpha: false
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, this.ratioCap));
    this.renderer.shadowMap.enabled = this.quality !== 'low';
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.12;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    // Счётчик вызовов копим за весь кадр: иначе композер обнуляет его на каждом проходе.
    this.renderer.info.autoReset = false;
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    this.renderer.domElement.style.touchAction = 'none';
    container.appendChild(this.renderer.domElement);

    const width = container.clientWidth || window.innerWidth;
    const height = container.clientHeight || window.innerHeight;
    this.camera = new THREE.PerspectiveCamera(options.fov ?? 34, width / height, 0.1, 400);
    this.camera.position.set(0, 18, 18);

    if (this.quality !== 'low') {
      const composer = new EffectComposer(this.renderer);
      composer.addPass(new RenderPass(this.scene, this.camera));
      const bloom = new UnrealBloomPass(
        new THREE.Vector2(width, height),
        options.bloom?.strength ?? 0.45,
        options.bloom?.radius ?? 0.7,
        options.bloom?.threshold ?? 0.8
      );
      composer.addPass(bloom);
      composer.addPass(new OutputPass());
      if (this.quality === 'high') composer.addPass(new SMAAPass(width, height));
      composer.addPass(new ShaderPass(GradeShader));
      this.composer = composer;
    }

    this.resize();
    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(container);
    this.loop();
  }

  onUpdate(fn: (dt: number, elapsed: number) => void) {
    this.updateFns.push(fn);
  }

  /** Метрики кадра — для отладки и e2e-бюджета. */
  stats(): RenderStats {
    return {
      fps: Math.round(this.meter.fps),
      calls: this.renderer.info.render.calls,
      triangles: this.renderer.info.render.triangles,
      pixelRatio: this.renderer.getPixelRatio()
    };
  }

  resize() {
    const width = this.container.clientWidth || window.innerWidth;
    const height = this.container.clientHeight || window.innerHeight;
    if (!width || !height) return;
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height, false);
    this.composer?.setSize(width, height);
  }

  /** Адаптивное разрешение: держим частоту кадров ценой чёткости, а не наоборот. */
  private adapt(dt: number) {
    const fps = this.meter.sample(dt);
    this.ratioAge += dt;
    const current = this.renderer.getPixelRatio();
    const next = nextPixelRatio(current, fps, this.ratioAge, this.ratioCap);
    if (next !== current) {
      this.renderer.setPixelRatio(next);
      this.ratioAge = 0;
      this.resize();
    }
  }

  private loop = () => {
    if (!this.running) return;
    this.frame = requestAnimationFrame(this.loop);
    const dt = Math.min(this.clock.getDelta(), 0.05);
    const elapsed = this.clock.elapsedTime;
    this.renderer.info.reset();
    for (const fn of this.updateFns) fn(dt, elapsed);
    if (this.composer) this.composer.render(dt);
    else this.renderer.render(this.scene, this.camera);

    // Первые кадры — разогрев шейдеров, их FPS не показателен.
    this.frames += 1;
    if (this.frames > 20) this.adapt(dt);
  };

  dispose() {
    this.running = false;
    cancelAnimationFrame(this.frame);
    this.resizeObserver?.disconnect();
    this.scene.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (mesh.geometry) mesh.geometry.dispose();
      const material = mesh.material as THREE.Material | THREE.Material[] | undefined;
      if (Array.isArray(material)) material.forEach((m) => m.dispose());
      else material?.dispose();
    });
    this.renderer.dispose();
    this.renderer.domElement.remove();
    this.composer = null;
  }
}
