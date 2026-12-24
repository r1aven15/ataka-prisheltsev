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
export function createGroundTexture(kind: 'grass' | 'dirt' | 'road' | 'floor' | 'metal' | 'sand' | 'snow' | 'concrete'): THREE.Texture {
  const size = 256;
  const { c, ctx } = canvas(size, size);
  const rng = makeRng(kind.length * 977 + 13);

  const fill = (color: string) => {
    ctx.fillStyle = color;
    ctx.fillRect(0, 0, size, size);
  };

  /** Пятна произвольного размера: неровности грунта, потёртости, масляные следы. */
  const blotches = (count: number, colors: string[], min: number, max: number, alpha: [number, number]) => {
    for (let i = 0; i < count; i++) {
      ctx.fillStyle = colors[Math.floor(rng.next() * colors.length)];
      ctx.globalAlpha = rng.range(alpha[0], alpha[1]);
      ctx.beginPath();
      ctx.ellipse(
        rng.range(0, size),
        rng.range(0, size),
        rng.range(min, max),
        rng.range(min * 0.6, max * 0.7),
        rng.range(0, Math.PI),
        0,
        Math.PI * 2
      );
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  };

  if (kind === 'grass') {
    fill('#4c6c41');
    // Подложка: крупные пятна мха и вытоптанной земли.
    blotches(26, ['#3c5734', '#587a49', '#46613a'], 18, 46, [0.25, 0.5]);
    blotches(10, ['#5b4a36', '#4a3d2c'], 6, 16, [0.2, 0.4]);
    // Травинки: три оттенка, разная длина и наклон.
    for (let i = 0; i < 2600; i++) {
      const x = rng.range(0, size);
      const y = rng.range(0, size);
      const shade = rng.next();
      ctx.strokeStyle =
        shade < 0.35 ? 'rgba(32,58,30,0.55)' : shade < 0.72 ? 'rgba(96,132,74,0.5)' : 'rgba(134,164,96,0.42)';
      ctx.lineWidth = rng.range(0.6, 1.5);
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + rng.range(-2.2, 2.2), y - rng.range(2, 6));
      ctx.stroke();
    }
    // Камешки и сухие листья.
    for (let i = 0; i < 60; i++) {
      ctx.fillStyle = rng.chance(50) ? 'rgba(150,148,130,0.35)' : 'rgba(90,74,44,0.4)';
      ctx.beginPath();
      ctx.ellipse(rng.range(0, size), rng.range(0, size), rng.range(1, 2.6), rng.range(0.8, 1.8), rng.range(0, 3), 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (kind === 'dirt') {
    fill('#5c4a35');
    blotches(30, ['#6b5740', '#4a3b2a', '#65523a'], 10, 40, [0.2, 0.45]);
    for (let i = 0; i < 2200; i++) {
      ctx.fillStyle = rng.chance(50) ? 'rgba(96,78,54,0.5)' : 'rgba(46,36,25,0.5)';
      ctx.beginPath();
      ctx.arc(rng.range(0, size), rng.range(0, size), rng.range(0.6, 2.4), 0, Math.PI * 2);
      ctx.fill();
    }
    // Камешки с тенью: объём без геометрии.
    for (let i = 0; i < 40; i++) {
      const x = rng.range(0, size);
      const y = rng.range(0, size);
      const r = rng.range(1.6, 4);
      ctx.fillStyle = 'rgba(20,16,12,0.35)';
      ctx.beginPath();
      ctx.ellipse(x + 0.8, y + 1, r, r * 0.7, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(150,138,116,0.55)';
      ctx.beginPath();
      ctx.ellipse(x, y, r, r * 0.72, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    // Трещины высохшей земли.
    ctx.strokeStyle = 'rgba(34,26,18,0.4)';
    ctx.lineWidth = 1;
    for (let i = 0; i < 14; i++) {
      let x = rng.range(0, size);
      let y = rng.range(0, size);
      ctx.beginPath();
      ctx.moveTo(x, y);
      for (let step = 0; step < 4; step++) {
        x += rng.range(-16, 16);
        y += rng.range(-16, 16);
        ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
  } else if (kind === 'road') {
    fill('#454b52');
    blotches(18, ['#3b4148', '#50575f'], 20, 60, [0.2, 0.4]);
    for (let i = 0; i < 3200; i++) {
      ctx.fillStyle = rng.chance(50) ? 'rgba(66,72,80,0.4)' : 'rgba(16,18,22,0.45)';
      ctx.fillRect(rng.range(0, size), rng.range(0, size), rng.range(0.8, 2.2), rng.range(0.8, 2.2));
    }
    // Разметка: две пунктирные полосы, стёртые по краям.
    ctx.fillStyle = 'rgba(196,188,150,0.32)';
    for (let y = 0; y < size; y += 64) ctx.fillRect(size * 0.48, y + 8, 4, 34);
    ctx.fillStyle = 'rgba(196,188,150,0.2)';
    for (let y = 24; y < size; y += 64) ctx.fillRect(size * 0.15, y, 3, 22);
    // Трещины и залитые швы.
    ctx.strokeStyle = 'rgba(12,14,18,0.5)';
    ctx.lineWidth = 1.4;
    for (let i = 0; i < 10; i++) {
      let x = rng.range(0, size);
      let y = rng.range(0, size);
      ctx.beginPath();
      ctx.moveTo(x, y);
      for (let step = 0; step < 5; step++) {
        x += rng.range(-20, 20);
        y += rng.range(-20, 20);
        ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
  } else if (kind === 'sand') {
    fill('#c8a878');
    blotches(28, ['#d8bc8e', '#b89768', '#c4a276'], 14, 44, [0.2, 0.45]);
    // Рябь на песке: короткие дуги, повторяющие ветер.
    ctx.strokeStyle = 'rgba(160,132,94,0.35)';
    ctx.lineWidth = 1.2;
    for (let i = 0; i < 90; i++) {
      const y = rng.range(0, size);
      ctx.beginPath();
      ctx.arc(rng.range(0, size), y, rng.range(8, 26), Math.PI * 0.15, Math.PI * 0.85);
      ctx.stroke();
    }
    for (let i = 0; i < 2400; i++) {
      ctx.fillStyle = rng.chance(50) ? 'rgba(226,206,170,0.5)' : 'rgba(150,124,88,0.45)';
      ctx.fillRect(rng.range(0, size), rng.range(0, size), rng.range(0.7, 1.8), rng.range(0.7, 1.8));
    }
    // Камни и сухие кустики.
    for (let i = 0; i < 26; i++) {
      const x = rng.range(0, size);
      const y = rng.range(0, size);
      ctx.fillStyle = 'rgba(94,78,58,0.5)';
      ctx.beginPath();
      ctx.ellipse(x, y, rng.range(1.6, 4), rng.range(1.2, 2.8), rng.range(0, 3), 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (kind === 'snow') {
    fill('#b9ccd8');
    blotches(22, ['#dceaf2', '#b6c8d4', '#c2d3de'], 18, 48, [0.25, 0.5]);
    // Наст: мелкие блёстки и трещины.
    for (let i = 0; i < 1800; i++) {
      ctx.fillStyle = rng.chance(60) ? 'rgba(246,252,255,0.75)' : 'rgba(150,172,188,0.35)';
      ctx.fillRect(rng.range(0, size), rng.range(0, size), rng.range(0.6, 1.6), rng.range(0.6, 1.6));
    }
    ctx.strokeStyle = 'rgba(120,146,164,0.35)';
    ctx.lineWidth = 1.1;
    for (let i = 0; i < 18; i++) {
      let x = rng.range(0, size);
      let y = rng.range(0, size);
      ctx.beginPath();
      ctx.moveTo(x, y);
      for (let step = 0; step < 3; step++) {
        x += rng.range(-22, 22);
        y += rng.range(-14, 14);
        ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
    // Проталины и лёд.
    blotches(10, ['#9fb6c6', '#e8f4fa'], 6, 20, [0.15, 0.3]);
    // Шов плитки: на белом снегу без него не видно границ хода.
    ctx.strokeStyle = 'rgba(74, 104, 122, 0.38)';
    ctx.lineWidth = 2;
    ctx.strokeRect(1, 1, size - 2, size - 2);
  } else if (kind === 'concrete') {
    fill('#6d7276');
    // Бетонные плиты: швы по краям и мелкая крошка.
    blotches(24, ['#767b7f', '#61666a', '#7e8386'], 16, 52, [0.2, 0.45]);
    ctx.strokeStyle = 'rgba(40,44,48,0.22)';
    ctx.lineWidth = 3;
    ctx.strokeRect(0, 0, size, size);
    for (let i = 0; i < 2600; i++) {
      ctx.fillStyle = rng.chance(50) ? 'rgba(146,150,152,0.35)' : 'rgba(48,52,56,0.35)';
      ctx.fillRect(rng.range(0, size), rng.range(0, size), rng.range(0.7, 2), rng.range(0.7, 2));
    }
    // Масляные пятна и трещины.
    blotches(8, ['#3c4145', '#565b5f'], 6, 18, [0.12, 0.3]);
    ctx.strokeStyle = 'rgba(36,40,44,0.5)';
    ctx.lineWidth = 1.2;
    for (let i = 0; i < 10; i++) {
      let x = rng.range(0, size);
      let y = rng.range(0, size);
      ctx.beginPath();
      ctx.moveTo(x, y);
      for (let step = 0; step < 4; step++) {
        x += rng.range(-18, 18);
        y += rng.range(-18, 18);
        ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
  } else if (kind === 'metal') {
    fill('#48545f');
    // Панели обшивки: сдвинутые прямоугольники с фаской.
    const panels = 4;
    const step = size / panels;
    for (let px = 0; px < panels; px++) {
      for (let py = 0; py < panels; py++) {
        const tone = rng.range(-12, 12);
        ctx.fillStyle = `rgb(${72 + tone},${84 + tone},${95 + tone})`;
        ctx.fillRect(px * step + 1.5, py * step + 1.5, step - 3, step - 3);
        ctx.strokeStyle = 'rgba(150,170,185,0.28)';
        ctx.lineWidth = 1.5;
        ctx.strokeRect(px * step + 1.5, py * step + 1.5, step - 3, step - 3);
      }
    }
    // Заклёпки по углам панелей.
    for (let px = 0; px <= panels; px++) {
      for (let py = 0; py <= panels; py++) {
        const x = Math.min(size - 5, Math.max(5, px * step));
        const y = Math.min(size - 5, Math.max(5, py * step));
        ctx.fillStyle = 'rgba(168,186,200,0.55)';
        ctx.beginPath();
        ctx.arc(x, y, 1.9, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = 'rgba(18,24,30,0.4)';
        ctx.beginPath();
        ctx.arc(x + 0.9, y + 0.9, 1.5, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    // Потёртости и подпалины от плазмы.
    blotches(14, ['#2c3742', '#5c6b78'], 8, 26, [0.15, 0.35]);
    for (let i = 0; i < 220; i++) {
      ctx.fillStyle = 'rgba(20,26,32,0.35)';
      ctx.fillRect(rng.range(0, size), rng.range(0, size), rng.range(1, 4), rng.range(1, 3));
    }
  } else {
    fill('#3b4550');
    // Внутренние плиты: сетка с подсветкой стыка.
    ctx.strokeStyle = 'rgba(118,138,152,0.35)';
    ctx.lineWidth = 2;
    for (let i = 0; i <= size; i += size / 4) {
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i, size);
      ctx.moveTo(0, i);
      ctx.lineTo(size, i);
      ctx.stroke();
    }
    ctx.strokeStyle = 'rgba(12,18,24,0.5)';
    ctx.lineWidth = 1;
    for (let i = 0; i <= size; i += size / 4) {
      ctx.beginPath();
      ctx.moveTo(i + 2, 0);
      ctx.lineTo(i + 2, size);
      ctx.moveTo(0, i + 2);
      ctx.lineTo(size, i + 2);
      ctx.stroke();
    }
    blotches(20, ['#2f3942', '#48545f'], 10, 34, [0.18, 0.38]);
    for (let i = 0; i < 400; i++) {
      ctx.fillStyle = 'rgba(20,26,32,0.28)';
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

/** Мягкая круглая тень под юнитом: заземляет фигуру без лишнего прохода теней. */
export function createBlobShadowTexture(): THREE.Texture {
  const size = 64;
  const { c, ctx } = canvas(size, size);
  const gradient = ctx.createRadialGradient(size / 2, size / 2, 2, size / 2, size / 2, size / 2);
  gradient.addColorStop(0, 'rgba(0,0,0,0.55)');
  gradient.addColorStop(0.55, 'rgba(0,0,0,0.28)');
  gradient.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Красное пятно под раненым: тело на траве иначе теряется. */
export function createDownedHaloTexture(): THREE.Texture {
  const size = 64;
  const { c, ctx } = canvas(size, size);
  const gradient = ctx.createRadialGradient(size / 2, size / 2, 2, size / 2, size / 2, size / 2);
  gradient.addColorStop(0, 'rgba(255, 93, 93, 0.55)');
  gradient.addColorStop(0.6, 'rgba(255, 93, 93, 0.28)');
  gradient.addColorStop(1, 'rgba(255, 93, 93, 0)');
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Значок раненого: зелёный крест в тёмном круге — виден поверх травы и моделей. */
export function createDownedMarkerTexture(): THREE.Texture {
  const size = 64;
  const { c, ctx } = canvas(size, size);
  ctx.clearRect(0, 0, size, size);
  ctx.beginPath();
  ctx.arc(size / 2, size / 2, size / 2 - 3, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(9, 20, 24, 0.82)';
  ctx.fill();
  ctx.lineWidth = 3;
  ctx.strokeStyle = '#5cf0d2';
  ctx.stroke();
  ctx.fillStyle = '#5cf0d2';
  ctx.fillRect(size / 2 - 6, size / 2 - 18, 12, 36);
  ctx.fillRect(size / 2 - 18, size / 2 - 6, 36, 12);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Значок оглушённого пришельца: молния в бирюзовом круге. */
export function createStunMarkerTexture(): THREE.Texture {
  const size = 64;
  const { c, ctx } = canvas(size, size);
  ctx.clearRect(0, 0, size, size);
  ctx.beginPath();
  ctx.arc(size / 2, size / 2, size / 2 - 3, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(9, 20, 24, 0.82)';
  ctx.fill();
  ctx.lineWidth = 3;
  ctx.strokeStyle = '#5cf0d2';
  ctx.stroke();
  ctx.fillStyle = '#5cf0d2';
  ctx.beginPath();
  ctx.moveTo(size * 0.58, size * 0.16);
  ctx.lineTo(size * 0.36, size * 0.52);
  ctx.lineTo(size * 0.5, size * 0.52);
  ctx.lineTo(size * 0.42, size * 0.84);
  ctx.lineTo(size * 0.66, size * 0.44);
  ctx.lineTo(size * 0.51, size * 0.44);
  ctx.closePath();
  ctx.fill();
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Кустик травы с прозрачностью: альфа-тест вместо полупрозрачности — без сортировки. */
export function createGrassTexture(): THREE.Texture {
  const size = 64;
  const { c, ctx } = canvas(size, size);
  const rng = makeRng(4242);
  for (let i = 0; i < 18; i++) {
    const x = rng.range(6, size - 6);
    const h = rng.range(20, 46);
    const lean = rng.range(-10, 10);
    const shade = rng.next();
    ctx.strokeStyle = shade < 0.3 ? '#2f5230' : shade < 0.7 ? '#477a3d' : '#6a9c52';
    ctx.lineWidth = rng.range(1.4, 2.6);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(x, size - 1);
    ctx.quadraticCurveTo(x + lean * 0.4, size - h * 0.6, x + lean, size - h);
    ctx.stroke();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
