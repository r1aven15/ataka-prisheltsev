/** Процедурные текстуры на canvas: Земля, ночные огни, свечение, дым, звёзды. */
import * as THREE from 'three';
import { makeRng } from '../logic/rng';

const canvas = (w: number, h: number) => {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return { c, ctx: c.getContext('2d')! };
};

/** Слой значений для шума суши: сетка со сглаживанием и заворотом по долготе. */
function makeLayer(gx: number, gy: number, rng: ReturnType<typeof makeRng>): number[][] {
  const layer: number[][] = [];
  for (let y = 0; y < gy; y++) {
    const row: number[] = [];
    for (let x = 0; x < gx; x++) row.push(rng.next());
    layer.push(row);
  }
  return layer;
}

function sampleLayer(layer: number[][], u: number, v: number): number {
  const gy = layer.length;
  const gx = layer[0].length;
  const fx = u * gx;
  const fy = v * gy;
  const x0 = Math.floor(fx) % gx;
  const y0 = Math.min(gy - 1, Math.max(0, Math.floor(fy)));
  const x1 = (x0 + 1) % gx;
  const y1 = Math.min(gy - 1, y0 + 1);
  const tx = fx - Math.floor(fx);
  const ty = fy - Math.floor(fy);
  const sx = tx * tx * (3 - 2 * tx);
  const sy = ty * ty * (3 - 2 * ty);
  const a = layer[y0][x0];
  const b = layer[y0][x1];
  const c = layer[y1][x0];
  const d = layer[y1][x1];
  return (a * (1 - sx) + b * sx) * (1 - sy) + (c * (1 - sx) + d * sx) * sy;
}

export interface EarthTextures {
  day: THREE.CanvasTexture;
  night: THREE.CanvasTexture;
}

/** Земля: карта высот из октавного шума, суша/океан, пустыни, горы, ночные огни. */
export function createEarthTextures(seed = 7): EarthTextures {
  const w = 2048;
  const h = 1024;
  const { c: dayCanvas, ctx } = canvas(w, h);
  const { c: nightCanvas, ctx: nctx } = canvas(w, h);
  const rng = makeRng(seed);

  const octaves = [
    { gx: 6, gy: 3, amp: 0.55, layer: makeLayer(6, 3, rng) },
    { gx: 12, gy: 6, amp: 0.26, layer: makeLayer(12, 6, rng) },
    { gx: 24, gy: 12, amp: 0.13, layer: makeLayer(24, 12, rng) },
    { gx: 48, gy: 24, amp: 0.06, layer: makeLayer(48, 24, rng) }
  ];
  const bias = makeLayer(8, 4, rng);

  const elevation = (u: number, v: number) => {
    let e = 0;
    for (const octave of octaves) e += sampleLayer(octave.layer, u, v) * octave.amp;
    // Смещение континентов: часть планеты — суша, часть — океан.
    e += (sampleLayer(bias, u, v) - 0.5) * 0.42;
    // Полярные области — суша/лёд.
    e += Math.pow(Math.abs(v - 0.5) * 2, 3) * 0.18;
    return e;
  };

  const img = ctx.createImageData(w, h);
  const nightImg = nctx.createImageData(w, h);
  const pixel = (x: number, y: number, r: number, g: number, b: number, target: Uint8ClampedArray) => {
    const i = (y * w + x) * 4;
    target[i] = r;
    target[i + 1] = g;
    target[i + 2] = b;
    target[i + 3] = 255;
  };

  const step = 2;
  for (let y = 0; y < h; y += step) {
    const v = y / h;
    const lat = Math.abs(v - 0.5) * 180;
    for (let x = 0; x < w; x += step) {
      const u = x / w;
      const e = elevation(u, v);
      const jitter = (rng.next() - 0.5) * 0.02;
      const land = e + jitter > 0.5;
      let r: number;
      let g: number;
      let b: number;

      if (!land) {
        const depth = Math.min(1, Math.max(0, (0.5 - e) * 4));
        r = 12 + (1 - depth) * 30;
        g = 40 + (1 - depth) * 60;
        b = 70 + (1 - depth) * 70;
      } else if (e > 0.63) {
        r = 150;
        g = 145;
        b = 135;
      } else if (lat > 62) {
        r = 226;
        g = 236;
        b = 244;
      } else if (lat > 40 && e > 0.56) {
        r = 96;
        g = 110;
        b = 74;
      } else if (lat < 30 && e < 0.56) {
        r = 168;
        g = 146;
        b = 96;
      } else if (lat < 30) {
        r = 96;
        g = 118;
        b = 62;
      } else {
        r = 62;
        g = 96;
        b = 58;
      }

      // Ночные огни: суша, умеренные широты, кластеры.
      let nr = 0;
      let ng = 2;
      let nb = 8;
      if (land && lat < 66 && e < 0.62) {
        const cluster = sampleLayer(octaves[1].layer, u * 2 % 1, v) * sampleLayer(octaves[2].layer, u, v * 2 % 1);
        if (cluster > 0.32 && rng.next() < 0.22) {
          const bright = 120 + rng.next() * 135;
          nr = bright;
          ng = bright * 0.78;
          nb = bright * 0.42;
        }
      }

      for (let dy = 0; dy < step; dy++) {
        for (let dx = 0; dx < step; dx++) {
          pixel(x + dx, y + dy, r, g, b, img.data);
          pixel(x + dx, y + dy, nr, ng, nb, nightImg.data);
        }
      }
    }
  }

  ctx.putImageData(img, 0, 0);
  nctx.putImageData(nightImg, 0, 0);

  // Лёгкая облачность поверх суши и океана.
  for (let i = 0; i < 220; i++) {
    const x = rng.range(0, w);
    const y = rng.range(h * 0.05, h * 0.95);
    const r = rng.range(24, 110);
    ctx.fillStyle = `rgba(226,238,246,${rng.range(0.03, 0.1)})`;
    ctx.beginPath();
    ctx.ellipse(x, y, r * 1.9, r * 0.55, rng.range(0, Math.PI), 0, Math.PI * 2);
    ctx.fill();
  }

  const day = new THREE.CanvasTexture(dayCanvas);
  day.colorSpace = THREE.SRGBColorSpace;
  day.anisotropy = 4;
  const night = new THREE.CanvasTexture(nightCanvas);
  night.colorSpace = THREE.SRGBColorSpace;
  night.anisotropy = 4;
  return { day, night };
}

/** Мягкое радиальное свечение — для искр, огня и бликов. */
export function createGlowTexture(color = '255,255,255'): THREE.Texture {
  const { c, ctx } = canvas(128, 128);
  const grad = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
  grad.addColorStop(0, `rgba(${color},1)`);
  grad.addColorStop(0.35, `rgba(${color},0.55)`);
  grad.addColorStop(1, `rgba(${color},0)`);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Клуб дыма: несколько мягких пятен. */
export function createSmokeTexture(): THREE.Texture {
  const { c, ctx } = canvas(128, 128);
  const rng = makeRng(42);
  for (let i = 0; i < 14; i++) {
    const x = 64 + rng.range(-24, 24);
    const y = 64 + rng.range(-24, 24);
    const r = rng.range(16, 40);
    const grad = ctx.createRadialGradient(x, y, 0, x, y, r);
    grad.addColorStop(0, `rgba(180,185,190,${rng.range(0.15, 0.35)})`);
    grad.addColorStop(1, 'rgba(120,125,130,0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Звёздное небо: точки с разной яркостью. */
export function createStars(count = 1800, radius = 60): THREE.Points {
  const positions = new Float32Array(count * 3);
  const colors = new Float32Array(count * 3);
  const rng = makeRng(99);
  for (let i = 0; i < count; i++) {
    const theta = rng.range(0, Math.PI * 2);
    const phi = Math.acos(rng.range(-1, 1));
    const r = radius * rng.range(0.85, 1);
    positions[i * 3] = r * Math.sin(phi) * Math.cos(theta);
    positions[i * 3 + 1] = r * Math.cos(phi);
    positions[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta);
    const warm = rng.chance(20);
    colors[i * 3] = warm ? 1 : 0.75 + rng.range(0, 0.25);
    colors[i * 3 + 1] = 0.8 + rng.range(0, 0.2);
    colors[i * 3 + 2] = warm ? 0.75 : 1;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  const mat = new THREE.PointsMaterial({
    size: 0.55,
    sizeAttenuation: true,
    vertexColors: true,
    transparent: true,
    depthWrite: false
  });
  return new THREE.Points(geo, mat);
}

/** Текстура поверхности: трава, грунт, дорога, металл, пол НЛО. */
export function createGroundTexture(kind: 'grass' | 'dirt' | 'road' | 'floor' | 'metal'): THREE.Texture {
  const size = 128;
  const { c, ctx } = canvas(size, size);
  const rng = makeRng(kind.length * 977 + 13);

  const fill = (color: string) => {
    ctx.fillStyle = color;
    ctx.fillRect(0, 0, size, size);
  };

  if (kind === 'grass') {
    fill('#4b6b40');
    for (let i = 0; i < 900; i++) {
      const x = rng.range(0, size);
      const y = rng.range(0, size);
      const shade = rng.next();
      ctx.strokeStyle =
        shade < 0.4 ? 'rgba(28,52,28,0.55)' : shade < 0.8 ? 'rgba(90,126,72,0.45)' : 'rgba(120,150,90,0.35)';
      ctx.lineWidth = rng.range(0.6, 1.4);
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + rng.range(-1.5, 1.5), y - rng.range(1, 4));
      ctx.stroke();
    }
    for (let i = 0; i < 40; i++) {
      ctx.fillStyle = `rgba(40,60,35,${rng.range(0.1, 0.25)})`;
      ctx.beginPath();
      ctx.arc(rng.range(0, size), rng.range(0, size), rng.range(4, 14), 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (kind === 'dirt') {
    fill('#5b4a36');
    for (let i = 0; i < 700; i++) {
      const x = rng.range(0, size);
      const y = rng.range(0, size);
      ctx.fillStyle = rng.chance(50) ? 'rgba(90,74,52,0.5)' : 'rgba(48,38,26,0.5)';
      ctx.beginPath();
      ctx.arc(x, y, rng.range(0.6, 2.2), 0, Math.PI * 2);
      ctx.fill();
    }
    for (let i = 0; i < 18; i++) {
      ctx.fillStyle = 'rgba(120,112,96,0.35)';
      ctx.beginPath();
      ctx.ellipse(rng.range(0, size), rng.range(0, size), rng.range(2, 5), rng.range(1.5, 3), rng.range(0, 3), 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (kind === 'road') {
    fill('#33383f');
    for (let i = 0; i < 1400; i++) {
      ctx.fillStyle = rng.chance(50) ? 'rgba(60,66,74,0.4)' : 'rgba(18,20,24,0.5)';
      ctx.fillRect(rng.range(0, size), rng.range(0, size), rng.range(0.8, 2), rng.range(0.8, 2));
    }
    ctx.strokeStyle = 'rgba(90,98,108,0.25)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, size * 0.5);
    ctx.lineTo(size, size * 0.5);
    ctx.stroke();
  } else if (kind === 'metal') {
    fill('#45515c');
    ctx.strokeStyle = 'rgba(120,140,155,0.35)';
    ctx.lineWidth = 1.5;
    for (let i = 0; i <= size; i += 32) {
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i, size);
      ctx.moveTo(0, i);
      ctx.lineTo(size, i);
      ctx.stroke();
    }
    for (let x = 16; x < size; x += 32) {
      for (let y = 16; y < size; y += 32) {
        ctx.fillStyle = 'rgba(150,170,185,0.35)';
        ctx.beginPath();
        ctx.arc(x, y, 1.4, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    for (let i = 0; i < 120; i++) {
      ctx.fillStyle = 'rgba(20,26,32,0.35)';
      ctx.fillRect(rng.range(0, size), rng.range(0, size), rng.range(1, 4), rng.range(1, 3));
    }
  } else {
    fill('#3b4550');
    ctx.strokeStyle = 'rgba(110,128,142,0.3)';
    ctx.lineWidth = 1.2;
    for (let i = 0; i <= size; i += 42) {
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i, size);
      ctx.moveTo(0, i);
      ctx.lineTo(size, i);
      ctx.stroke();
    }
    for (let i = 0; i < 260; i++) {
      ctx.fillStyle = 'rgba(22,28,34,0.3)';
      ctx.fillRect(rng.range(0, size), rng.range(0, size), rng.range(1, 3), rng.range(1, 3));
    }
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 4;
  return tex;
}
