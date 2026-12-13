import * as THREE from 'three';
import { getEffectiveWheelSegments } from '../../data/catalog';

function finalizeColorTexture(
  canvas: HTMLCanvasElement,
  anisotropy: number,
  repeat = false,
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.max(1, anisotropy);
  if (repeat) {
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
  }
  tex.needsUpdate = true;
  return tex;
}

function finalizeDataTexture(
  canvas: HTMLCanvasElement,
  anisotropy: number,
  repeat = false,
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.NoColorSpace;
  tex.anisotropy = Math.max(1, anisotropy);
  if (repeat) {
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
  }
  tex.needsUpdate = true;
  return tex;
}

function hash2d(x: number, y: number): number {
  const n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453123;
  return n - Math.floor(n);
}

function smoothNoise(x: number, y: number): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const ux = fx * fx * (3 - 2 * fx);
  const uy = fy * fy * (3 - 2 * fy);
  const a = hash2d(ix, iy);
  const b = hash2d(ix + 1, iy);
  const c = hash2d(ix, iy + 1);
  const d = hash2d(ix + 1, iy + 1);
  return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
}

function fbm(x: number, y: number, octaves = 3): number {
  let val = 0;
  let amp = 0.5;
  let freq = 1;
  for (let i = 0; i < octaves; i++) {
    val += smoothNoise(x * freq, y * freq) * amp;
    freq *= 2.02;
    amp *= 0.5;
  }
  return val;
}

export function createMarbleTexture(
  baseRgb: [number, number, number],
  veinRgb: [number, number, number],
  anisotropy: number,
  repeat = false,
): THREE.CanvasTexture {
  const size = 256;
  const cv = document.createElement('canvas');
  cv.width = size;
  cv.height = size;
  const ctx = cv.getContext('2d')!;
  const img = ctx.createImageData(size, size);
  const data = img.data;

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const nx = x * 0.028;
      const ny = y * 0.028;
      const warp = fbm(nx, ny, 3) * 4.5;
      const vein = Math.pow(Math.abs(Math.sin(nx * 2.2 + ny * 1.4 + warp)), 0.35);
      const subtle = (fbm(nx * 3.1 + 11, ny * 3.1 + 7, 2) - 0.5) * 18;
      const mix = 1 - vein;
      const idx = (y * size + x) * 4;
      data[idx] = Math.max(0, Math.min(255, baseRgb[0] * vein + veinRgb[0] * mix + subtle));
      data[idx + 1] = Math.max(0, Math.min(255, baseRgb[1] * vein + veinRgb[1] * mix + subtle));
      data[idx + 2] = Math.max(0, Math.min(255, baseRgb[2] * vein + veinRgb[2] * mix + subtle));
      data[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return finalizeColorTexture(cv, anisotropy, repeat);
}

export function createWoodGrainTexture(
  darkHex: string,
  lightHex: string,
  anisotropy: number,
  repeat = true,
): THREE.CanvasTexture {
  const w = 256;
  const h = 256;
  const cv = document.createElement('canvas');
  cv.width = w;
  cv.height = h;
  const ctx = cv.getContext('2d')!;

  ctx.fillStyle = darkHex;
  ctx.fillRect(0, 0, w, h);

  ctx.strokeStyle = lightHex;
  for (let y = 0; y < h; y += 2) {
    const wave = Math.sin(y * 0.09) * 8 + (hash2d(y, 3) - 0.5) * 5;
    ctx.globalAlpha = 0.08 + hash2d(y, 17) * 0.16;
    ctx.lineWidth = 1 + hash2d(y, 29) * 1.6;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.bezierCurveTo(w * 0.33, y + wave, w * 0.66, y - wave, w, y + (hash2d(y, 7) - 0.5) * 4);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;

  // Plank join seams
  ctx.strokeStyle = 'rgba(0,0,0,0.28)';
  ctx.lineWidth = 1.5;
  for (let py = 64; py < h; py += 64) {
    ctx.beginPath();
    ctx.moveTo(0, py);
    ctx.lineTo(w, py);
    ctx.stroke();
  }

  return finalizeColorTexture(cv, anisotropy, repeat);
}

export function createLeatherTexture(
  baseHex: string,
  grainHex: string,
  anisotropy: number,
): THREE.CanvasTexture {
  const size = 256;
  const cv = document.createElement('canvas');
  cv.width = size;
  cv.height = size;
  const ctx = cv.getContext('2d')!;

  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, size, size);

  // Fine pebbled leather pores
  for (let i = 0; i < 1800; i++) {
    const x = hash2d(i, 1) * size;
    const y = hash2d(i, 2) * size;
    const r = 0.7 + hash2d(i, 3) * 1.4;
    ctx.fillStyle = grainHex;
    ctx.globalAlpha = 0.07 + hash2d(i, 4) * 0.09;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;

  // Tailored saddle stitching border
  ctx.strokeStyle = 'rgba(255,255,255,0.22)';
  ctx.lineWidth = 2;
  ctx.setLineDash([6, 5]);
  ctx.strokeRect(12, 12, size - 24, size - 24);
  ctx.setLineDash([]);

  return finalizeColorTexture(cv, anisotropy, true);
}

export function createFeltBaizeTexture(
  baseHex: string,
  trimHex: string,
  anisotropy: number,
): THREE.CanvasTexture {
  const size = 512;
  const cv = document.createElement('canvas');
  cv.width = size;
  cv.height = size;
  const ctx = cv.getContext('2d')!;

  const g = ctx.createRadialGradient(size / 2, size / 2, 24, size / 2, size / 2, size * 0.56);
  g.addColorStop(0, baseHex);
  g.addColorStop(1, '#081c11');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);

  // Subtle woven baize wool fibers
  for (let i = 0; i < 3200; i++) {
    const x = hash2d(i, 11) * size;
    const y = hash2d(i, 19) * size;
    ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.035)' : 'rgba(0,0,0,0.06)';
    ctx.fillRect(x, y, 2, 1.5);
  }

  // Crisp gold/cream table markings
  ctx.strokeStyle = trimHex;
  ctx.globalAlpha = 0.72;
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.arc(size / 2, size / 2, size * 0.41, 0, Math.PI * 2);
  ctx.stroke();
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(size / 2, size / 2, size * 0.35, 0, Math.PI * 2);
  ctx.stroke();
  ctx.globalAlpha = 1;

  return finalizeColorTexture(cv, anisotropy);
}

export function createDiceFaceTexture(pips: number, anisotropy: number): THREE.CanvasTexture {
  const size = 128;
  const cv = document.createElement('canvas');
  cv.width = size;
  cv.height = size;
  const ctx = cv.getContext('2d')!;

  const grad = ctx.createRadialGradient(64, 64, 8, 64, 64, 78);
  grad.addColorStop(0, '#ffffff');
  grad.addColorStop(1, '#e2ddd2');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  ctx.strokeStyle = '#cbd5e1';
  ctx.lineWidth = 4;
  ctx.strokeRect(2, 2, size - 4, size - 4);

  const coords: Record<number, Array<[number, number]>> = {
    1: [[64, 64]],
    2: [[36, 36], [92, 92]],
    3: [[34, 34], [64, 64], [94, 94]],
    4: [[36, 36], [92, 36], [36, 92], [92, 92]],
    5: [[34, 34], [94, 34], [64, 64], [34, 94], [94, 94]],
    6: [[36, 30], [92, 30], [36, 64], [92, 64], [36, 98], [92, 98]],
  };

  for (const [px, py] of coords[pips] || coords[1]) {
    ctx.beginPath();
    ctx.arc(px, py, pips === 1 ? 14 : 10, 0, Math.PI * 2);
    ctx.fillStyle = pips === 1 ? '#b91c1c' : '#0f172a';
    ctx.fill();
  }

  return finalizeColorTexture(cv, anisotropy);
}

export function createMarketFloorTexture(
  cols: number,
  rows: number,
  theme: 'market' | 'bank',
  anisotropy: number,
): THREE.CanvasTexture {
  const w = 1024;
  const h = 768;
  const cv = document.createElement('canvas');
  cv.width = w;
  cv.height = h;
  const ctx = cv.getContext('2d')!;

  const sx = w / cols;
  const sy = h / rows;

  // Honed architectural limestone & slate base
  const baseGrad = ctx.createLinearGradient(0, 0, w, h);
  if (theme === 'bank') {
    baseGrad.addColorStop(0, '#334155');
    baseGrad.addColorStop(1, '#1e293b');
  } else {
    baseGrad.addColorStop(0, '#3f5166');
    baseGrad.addColorStop(1, '#263445');
  }
  ctx.fillStyle = baseGrad;
  ctx.fillRect(0, 0, w, h);

  // Honed large-format stone slab tiles with natural tonal variation + bevel edge
  for (let gx = 0; gx < cols; gx++) {
    for (let gy = 0; gy < rows; gy++) {
      const tx = gx * sx;
      const ty = gy * sy;
      const alt = (gx + gy) % 2 === 0;
      const jitter = (hash2d(gx, gy) - 0.5) * 0.045;
      ctx.fillStyle = alt
        ? `rgba(226, 232, 240, ${(0.07 + jitter).toFixed(3)})`
        : `rgba(15, 23, 42, ${(0.11 - jitter).toFixed(3)})`;
      ctx.fillRect(tx + 1.5, ty + 1.5, sx - 3, sy - 3);

      // Soft stone marbling streak inside each tile
      if (hash2d(gx * 3, gy * 7) > 0.35) {
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.04)';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(tx + 4, ty + sy * hash2d(gx, gy + 5));
        ctx.lineTo(tx + sx - 4, ty + sy * hash2d(gx + 2, gy));
        ctx.stroke();
      }
    }
  }

  // Banking Sector (top-left travertine stone inlay + brushed brass border)
  ctx.fillStyle = theme === 'bank' ? 'rgba(180, 142, 72, 0.22)' : 'rgba(148, 163, 184, 0.16)';
  ctx.fillRect(0, 0, 5.6 * sx, 4.4 * sy);
  ctx.strokeStyle = '#c9a24d';
  ctx.lineWidth = 3;
  ctx.strokeRect(5, 5, 5.6 * sx - 10, 4.4 * sy - 10);

  // VIP Stage Carpet around MARKET_STATIONS.vipStage (21.8, 3.4)
  const vipGrad = ctx.createLinearGradient(19.5 * sx, 1.0 * sy, 24.1 * sx, 5.8 * sy);
  vipGrad.addColorStop(0, '#8c6216');
  vipGrad.addColorStop(0.5, '#a8771c');
  vipGrad.addColorStop(1, '#785110');
  ctx.fillStyle = vipGrad;
  ctx.fillRect(19.5 * sx, 1.0 * sy, 4.6 * sx, 4.8 * sy);
  ctx.strokeStyle = '#e5c158';
  ctx.lineWidth = 3;
  ctx.strokeRect(19.65 * sx, 1.15 * sy, 4.3 * sx, 4.5 * sy);

  // Chillout Lounge Woven Indigo Carpet under glassTableA (12.6, 15.6) & glassTableB (19.0, 15.6)
  ctx.fillStyle = '#1f334d';
  ctx.fillRect(10.0 * sx, 13.4 * sy, 11.6 * sx, 4.8 * sy);
  ctx.strokeStyle = 'rgba(148, 197, 232, 0.42)';
  ctx.lineWidth = 3;
  ctx.strokeRect(10.12 * sx, 13.52 * sy, 11.36 * sx, 4.56 * sy);
  ctx.strokeStyle = 'rgba(255,255,255,0.04)';
  ctx.lineWidth = 1;
  for (let lx = 10.2 * sx; lx < 21.4 * sx; lx += 12) {
    ctx.beginPath();
    ctx.moveTo(lx, 13.55 * sy);
    ctx.lineTo(lx, 18.05 * sy);
    ctx.stroke();
  }

  // Central Trading Promenade brushed-stone walkway border
  ctx.fillStyle = 'rgba(15, 23, 42, 0.16)';
  ctx.fillRect(6.2 * sx, 6.2 * sy, 16.4 * sx, 5.2 * sy);
  ctx.strokeStyle = 'rgba(203, 213, 225, 0.24)';
  ctx.lineWidth = 2.5;
  ctx.strokeRect(6.2 * sx, 6.2 * sy, 16.4 * sx, 5.2 * sy);

  // Crisp stone grout lines
  ctx.strokeStyle = 'rgba(9, 14, 24, 0.48)';
  ctx.lineWidth = 2;
  for (let gx = 0; gx <= cols; gx++) {
    ctx.beginPath();
    ctx.moveTo(gx * sx, 0);
    ctx.lineTo(gx * sx, h);
    ctx.stroke();
  }
  for (let gy = 0; gy <= rows; gy++) {
    ctx.beginPath();
    ctx.moveTo(0, gy * sy);
    ctx.lineTo(w, gy * sy);
    ctx.stroke();
  }

  // Brass Floor Inlays (subtle engraved serif/display floor lettering)
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = 'rgba(226, 232, 240, 0.28)';
  ctx.font = 'bold 19px Plus Jakarta Sans, sans-serif';
  ctx.fillText('CHILLOUT LOUNGE', 15.8 * sx, 15.8 * sy);
  ctx.fillStyle = 'rgba(226, 232, 240, 0.22)';
  ctx.fillText('TRADING HALL', 14.4 * sx, 10.7 * sy);

  return finalizeColorTexture(cv, anisotropy);
}

export function createCasinoFloorTexture(
  cols: number,
  rows: number,
  anisotropy: number,
): THREE.CanvasTexture {
  const w = 1024;
  const h = 800;
  const cv = document.createElement('canvas');
  cv.width = w;
  cv.height = h;
  const ctx = cv.getContext('2d')!;

  const sx = w / cols;
  const sy = h / rows;

  // Deep imperial burgundy wool carpet base
  const bg = ctx.createRadialGradient(w * 0.5, h * 0.48, 30, w * 0.5, h * 0.5, w * 0.72);
  bg.addColorStop(0, '#581123');
  bg.addColorStop(0.55, '#3b0916');
  bg.addColorStop(1, '#21040c');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  // Subtle woven carpet fibers
  for (let i = 0; i < 4200; i++) {
    ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.025)' : 'rgba(0,0,0,0.08)';
    ctx.fillRect(hash2d(i, 5) * w, hash2d(i, 9) * h, 2, 2);
  }

  // Ornate champagne-gold jacquard diamond lattice
  ctx.strokeStyle = 'rgba(212, 175, 55, 0.16)';
  ctx.lineWidth = 1.4;
  for (let gx = 0; gx <= cols; gx++) {
    for (let gy = 0; gy <= rows; gy++) {
      const cx = (gx + 0.5) * sx;
      const cy = (gy + 0.5) * sy;
      ctx.beginPath();
      ctx.moveTo(cx, cy - sy * 0.4);
      ctx.lineTo(cx + sx * 0.4, cy);
      ctx.lineTo(cx, cy + sy * 0.4);
      ctx.lineTo(cx - sx * 0.4, cy);
      ctx.closePath();
      ctx.stroke();

      ctx.fillStyle = 'rgba(212, 175, 55, 0.12)';
      ctx.beginPath();
      ctx.arc(cx, cy, 2.2, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Polished Nero Marquina dark marble main walkways aligned to 32x24 fountain (16.0, 11.8)
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 10.8 * sy, w, 2.0 * sy);
  ctx.rect(15.0 * sx, 0, 2.0 * sx, h);
  ctx.clip();

  ctx.fillStyle = '#111622';
  ctx.fillRect(0, 0, w, h);

  for (let i = 0; i < 46; i++) {
    const x0 = hash2d(i, 21) * w;
    const y0 = hash2d(i, 22) * h;
    ctx.strokeStyle = i % 3 === 0 ? 'rgba(212, 175, 55, 0.16)' : 'rgba(226, 232, 240, 0.11)';
    ctx.lineWidth = 0.8 + hash2d(i, 23) * 1.4;
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.bezierCurveTo(
      x0 + (hash2d(i, 24) - 0.5) * 180,
      y0 + (hash2d(i, 25) - 0.5) * 180,
      x0 + (hash2d(i, 26) - 0.5) * 260,
      y0 + (hash2d(i, 27) - 0.5) * 260,
      x0 + (hash2d(i, 28) - 0.5) * 320,
      y0 + (hash2d(i, 29) - 0.5) * 320,
    );
    ctx.stroke();
  }
  ctx.restore();

  // Brushed antique-gold brass runner inlay strips
  ctx.strokeStyle = '#c9a24d';
  ctx.lineWidth = 3.5;
  ctx.strokeRect(2, 10.8 * sy, w - 4, 2.0 * sy);
  ctx.strokeRect(15.0 * sx, 2, 2.0 * sx, h - 4);

  // Fountain Plaza Carrara & slate circular stone medallion (center 16.0, 11.8)
  const fcx = 16.0 * sx;
  const fcy = 11.8 * sy;
  const fr = 3.2 * sx;
  const fGrad = ctx.createRadialGradient(fcx, fcy, fr * 0.25, fcx, fcy, fr);
  fGrad.addColorStop(0, '#334155');
  fGrad.addColorStop(0.75, '#1e293b');
  fGrad.addColorStop(1, '#0f172a');
  ctx.beginPath();
  ctx.arc(fcx, fcy, fr, 0, Math.PI * 2);
  ctx.fillStyle = fGrad;
  ctx.fill();
  ctx.lineWidth = 5;
  ctx.strokeStyle = '#d4af37';
  ctx.stroke();

  // Radial marble compass lines on fountain medallion
  ctx.strokeStyle = 'rgba(212, 175, 55, 0.28)';
  ctx.lineWidth = 2;
  for (let a = 0; a < 12; a++) {
    const rad = (a * Math.PI * 2) / 12;
    ctx.beginPath();
    ctx.moveTo(fcx + Math.cos(rad) * (fr * 0.68), fcy + Math.sin(rad) * (fr * 0.68));
    ctx.lineTo(fcx + Math.cos(rad) * (fr - 6), fcy + Math.sin(rad) * (fr - 6));
    ctx.stroke();
  }

  // CoinFlip wing inlaid carpet pad spanning all 4 CoinFlip tables (x 5.8..24.8, y 19.2)
  ctx.fillStyle = 'rgba(180, 128, 36, 0.14)';
  ctx.fillRect(3.6 * sx, 17.0 * sy, 23.8 * sx, 4.6 * sy);
  ctx.strokeStyle = 'rgba(212, 175, 55, 0.45)';
  ctx.lineWidth = 2.5;
  ctx.strokeRect(3.6 * sx, 17.0 * sy, 23.8 * sx, 4.6 * sy);

  // Subtle brass floor signage
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = 'bold 20px Plus Jakarta Sans, sans-serif';
  ctx.fillStyle = 'rgba(229, 193, 88, 0.46)';
  ctx.fillText('COINFLIP SALON', 15.5 * sx, 22.3 * sy);

  return finalizeColorTexture(cv, anisotropy);
}

export function createFloorRoughnessMap(
  cols: number,
  rows: number,
  theme: 'market' | 'bank' | 'casino',
  anisotropy: number,
): THREE.CanvasTexture {
  const w = 512;
  const h = theme === 'casino' ? 400 : 384;
  const cv = document.createElement('canvas');
  cv.width = w;
  cv.height = h;
  const ctx = cv.getContext('2d')!;
  const sx = w / cols;
  const sy = h / rows;

  if (theme === 'casino') {
    // High roughness (matte 225/255 = 0.88) on wool carpet
    ctx.fillStyle = 'rgb(225, 225, 225)';
    ctx.fillRect(0, 0, w, h);

    // Polished marble walkways (low roughness ~52/255 = 0.20)
    ctx.fillStyle = 'rgb(52, 52, 52)';
    ctx.fillRect(0, 10.8 * sy, w, 2.0 * sy);
    ctx.fillRect(15.0 * sx, 0, 2.0 * sx, h);

    // Polished fountain medallion
    ctx.beginPath();
    ctx.arc(16.0 * sx, 11.8 * sy, 3.2 * sx, 0, Math.PI * 2);
    ctx.fillStyle = 'rgb(44, 44, 44)';
    ctx.fill();
  } else {
    // Honed stone tiles (medium-low sheen ~82/255 = 0.32)
    ctx.fillStyle = 'rgb(82, 82, 82)';
    ctx.fillRect(0, 0, w, h);

    // Matte rugs on VIP & Chillout Lounge
    ctx.fillStyle = 'rgb(228, 228, 228)';
    ctx.fillRect(19.5 * sx, 1.0 * sy, 4.6 * sx, 4.8 * sy);
    ctx.fillRect(10.0 * sx, 13.4 * sy, 11.6 * sx, 4.8 * sy);

    // Matte grout seams
    ctx.strokeStyle = 'rgb(235, 235, 235)';
    ctx.lineWidth = 2;
    for (let gx = 0; gx <= cols; gx++) {
      ctx.beginPath();
      ctx.moveTo(gx * sx, 0);
      ctx.lineTo(gx * sx, h);
      ctx.stroke();
    }
    for (let gy = 0; gy <= rows; gy++) {
      ctx.beginPath();
      ctx.moveTo(0, gy * sy);
      ctx.lineTo(w, gy * sy);
      ctx.stroke();
    }
  }

  return finalizeDataTexture(cv, anisotropy);
}

export function createFloorBumpMap(
  cols: number,
  rows: number,
  theme: 'market' | 'bank' | 'casino',
  anisotropy: number,
): THREE.CanvasTexture {
  const w = 512;
  const h = theme === 'casino' ? 400 : 384;
  const cv = document.createElement('canvas');
  cv.width = w;
  cv.height = h;
  const ctx = cv.getContext('2d')!;
  const sx = w / cols;
  const sy = h / rows;

  ctx.fillStyle = 'rgb(160, 160, 160)';
  ctx.fillRect(0, 0, w, h);

  if (theme !== 'casino') {
    // Recessed tile grout joints
    ctx.strokeStyle = 'rgb(40, 40, 40)';
    ctx.lineWidth = 2.5;
    for (let gx = 0; gx <= cols; gx++) {
      ctx.beginPath();
      ctx.moveTo(gx * sx, 0);
      ctx.lineTo(gx * sx, h);
      ctx.stroke();
    }
    for (let gy = 0; gy <= rows; gy++) {
      ctx.beginPath();
      ctx.moveTo(0, gy * sy);
      ctx.lineTo(w, gy * sy);
      ctx.stroke();
    }
  } else {
    // Subtle diamond weave relief
    ctx.strokeStyle = 'rgb(210, 210, 210)';
    ctx.lineWidth = 1.5;
    for (let gx = 0; gx <= cols; gx++) {
      for (let gy = 0; gy <= rows; gy++) {
        const cx = (gx + 0.5) * sx;
        const cy = (gy + 0.5) * sy;
        ctx.beginPath();
        ctx.moveTo(cx, cy - sy * 0.4);
        ctx.lineTo(cx + sx * 0.4, cy);
        ctx.lineTo(cx, cy + sy * 0.4);
        ctx.lineTo(cx - sx * 0.4, cy);
        ctx.closePath();
        ctx.stroke();
      }
    }
  }

  return finalizeDataTexture(cv, anisotropy);
}

export function createWallPanelTexture(
  theme: 'market' | 'bank' | 'casino',
  anisotropy: number,
): THREE.CanvasTexture {
  const cv = document.createElement('canvas');
  cv.width = 512;
  cv.height = 256;
  const ctx = cv.getContext('2d')!;

  // Venetian plaster upper wall
  const upGrad = ctx.createLinearGradient(0, 0, 0, 146);
  if (theme === 'casino') {
    upGrad.addColorStop(0, '#36101c');
    upGrad.addColorStop(1, '#260a13');
  } else if (theme === 'bank') {
    upGrad.addColorStop(0, '#1e2c3d');
    upGrad.addColorStop(1, '#141f2c');
  } else {
    upGrad.addColorStop(0, '#223347');
    upGrad.addColorStop(1, '#162333');
  }
  ctx.fillStyle = upGrad;
  ctx.fillRect(0, 0, 512, 148);

  // Fine plaster tonal stipple
  for (let i = 0; i < 900; i++) {
    ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.02)' : 'rgba(0,0,0,0.04)';
    ctx.fillRect(hash2d(i, 31) * 512, hash2d(i, 37) * 144, 3, 2);
  }

  // Dark walnut wainscoting lower panel
  const dadoGrad = ctx.createLinearGradient(0, 148, 0, 256);
  dadoGrad.addColorStop(0, theme === 'casino' ? '#2c130e' : '#161b24');
  dadoGrad.addColorStop(1, '#0d1017');
  ctx.fillStyle = dadoGrad;
  ctx.fillRect(0, 148, 512, 108);

  // Subtle vertical wood grain in dado
  ctx.strokeStyle = 'rgba(255,255,255,0.03)';
  ctx.lineWidth = 1;
  for (let gx = 4; gx < 512; gx += 6) {
    ctx.beginPath();
    ctx.moveTo(gx, 148);
    ctx.lineTo(gx + (hash2d(gx, 41) - 0.5) * 4, 256);
    ctx.stroke();
  }

  // Architectural beveled molding panels (highlight top-left, shadow bottom-right)
  for (let x = 24; x < 512; x += 128) {
    // Upper recessed frame
    ctx.strokeStyle = 'rgba(0,0,0,0.38)';
    ctx.lineWidth = 3;
    ctx.strokeRect(x + 2, 20, 80, 106);
    ctx.strokeStyle = 'rgba(255,255,255,0.09)';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(x, 18, 80, 106);

    // Lower raised walnut rail panel
    ctx.strokeStyle = 'rgba(0,0,0,0.55)';
    ctx.lineWidth = 3;
    ctx.strokeRect(x + 2, 166, 80, 70);
    ctx.strokeStyle = 'rgba(212, 175, 55, 0.16)';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(x, 164, 80, 70);
  }

  // Brushed brass chair-rail cornice line + baseboard
  ctx.fillStyle = theme === 'casino' ? '#b8943a' : '#64748b';
  ctx.fillRect(0, 143, 512, 6);
  ctx.fillStyle = 'rgba(255,255,255,0.18)';
  ctx.fillRect(0, 143, 512, 1.5);
  ctx.fillStyle = '#090d14';
  ctx.fillRect(0, 244, 512, 12);

  const tex = finalizeColorTexture(cv, anisotropy, true);
  tex.repeat.set(6, 1);
  return tex;
}

export function createWallBumpTexture(anisotropy: number): THREE.CanvasTexture {
  const cv = document.createElement('canvas');
  cv.width = 512;
  cv.height = 256;
  const ctx = cv.getContext('2d')!;

  ctx.fillStyle = 'rgb(128, 128, 128)';
  ctx.fillRect(0, 0, 512, 256);

  // Raised chair rail & baseboard
  ctx.fillStyle = 'rgb(220, 220, 220)';
  ctx.fillRect(0, 142, 512, 8);
  ctx.fillRect(0, 244, 512, 12);

  for (let x = 24; x < 512; x += 128) {
    ctx.strokeStyle = 'rgb(65, 65, 65)';
    ctx.lineWidth = 4;
    ctx.strokeRect(x, 18, 80, 106);
    ctx.strokeStyle = 'rgb(195, 195, 195)';
    ctx.strokeRect(x, 164, 80, 70);
  }

  const tex = finalizeDataTexture(cv, anisotropy, true);
  tex.repeat.set(6, 1);
  return tex;
}

export function createSignTexture(
  title: string,
  subtitle: string,
  accentHex: string,
  bgHex: string,
  anisotropy: number,
): THREE.CanvasTexture {
  const cv = document.createElement('canvas');
  cv.width = 512;
  cv.height = 160;
  const ctx = cv.getContext('2d')!;

  const g = ctx.createLinearGradient(0, 0, 0, 160);
  g.addColorStop(0, bgHex);
  g.addColorStop(1, '#090d16');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 512, 160);

  ctx.strokeStyle = accentHex;
  ctx.lineWidth = 5;
  ctx.strokeRect(8, 8, 496, 144);
  ctx.strokeStyle = 'rgba(255,255,255,0.18)';
  ctx.lineWidth = 1.5;
  ctx.strokeRect(15, 15, 482, 130);

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = accentHex;
  ctx.font = 'bold 40px Plus Jakarta Sans, sans-serif';
  ctx.fillText(title, 256, subtitle ? 64 : 80);

  if (subtitle) {
    ctx.fillStyle = '#e2e8f0';
    ctx.font = '600 20px Plus Jakarta Sans, sans-serif';
    ctx.fillText(subtitle, 256, 118);
  }

  return finalizeColorTexture(cv, anisotropy);
}

export function createWheelDialTexture(anisotropy: number): THREE.CanvasTexture {
  const size = 512;
  const cv = document.createElement('canvas');
  cv.width = size;
  cv.height = size;
  const ctx = cv.getContext('2d')!;
  const cx = size / 2;
  const cy = size / 2;
  const r = size / 2 - 12;

  const segs = getEffectiveWheelSegments();
  const step = (Math.PI * 2) / segs.length;

  for (let i = 0; i < segs.length; i++) {
    const a0 = i * step;
    const a1 = a0 + step;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.arc(cx, cy, r, a0, a1);
    ctx.closePath();
    ctx.fillStyle = segs[i].color;
    ctx.fill();

    // Subtle radial gloss overlay
    const rg = ctx.createRadialGradient(cx, cy, 40, cx, cy, r);
    rg.addColorStop(0, 'rgba(0,0,0,0.22)');
    rg.addColorStop(0.7, 'rgba(255,255,255,0.06)');
    rg.addColorStop(1, 'rgba(0,0,0,0.28)');
    ctx.fillStyle = rg;
    ctx.fill();

    ctx.lineWidth = 3;
    ctx.strokeStyle = '#d4af37';
    ctx.stroke();

    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(a0 + step / 2);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 21px Plus Jakarta Sans, sans-serif';
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    ctx.shadowColor = 'rgba(0,0,0,0.75)';
    ctx.shadowBlur = 4;
    ctx.fillText(segs[i].label, r - 24, 0);
    ctx.restore();

    // Metallic rim pin between segments
    ctx.beginPath();
    ctx.arc(cx + Math.cos(a0) * (r - 6), cy + Math.sin(a0) * (r - 6), 5, 0, Math.PI * 2);
    ctx.fillStyle = '#fef08a';
    ctx.fill();
  }

  ctx.beginPath();
  ctx.arc(cx, cy, 44, 0, Math.PI * 2);
  ctx.fillStyle = '#c9a24d';
  ctx.fill();
  ctx.lineWidth = 5;
  ctx.strokeStyle = '#451a03';
  ctx.stroke();

  return finalizeColorTexture(cv, anisotropy);
}

export function createRouletteDialTexture(anisotropy: number): THREE.CanvasTexture {
  const size = 512;
  const cv = document.createElement('canvas');
  cv.width = size;
  cv.height = size;
  const ctx = cv.getContext('2d')!;
  const cx = size / 2;
  const cy = size / 2;
  const r = size / 2 - 14;
  const pockets = 18;
  const step = (Math.PI * 2) / pockets;

  for (let i = 0; i < pockets; i++) {
    const a0 = i * step;
    const a1 = a0 + step;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.arc(cx, cy, r, a0, a1);
    ctx.closePath();
    ctx.fillStyle = i === 0 ? '#15803d' : i % 2 === 1 ? '#991b1b' : '#111827';
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = '#d4af37';
    ctx.stroke();

    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(a0 + step / 2);
    ctx.fillStyle = '#f8fafc';
    ctx.font = 'bold 16px Plus Jakarta Sans, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(i), r - 24, 0);
    ctx.restore();
  }

  const woodGrad = ctx.createRadialGradient(cx, cy, 12, cx, cy, r * 0.56);
  woodGrad.addColorStop(0, '#78350f');
  woodGrad.addColorStop(1, '#3b1506');
  ctx.beginPath();
  ctx.arc(cx, cy, r * 0.56, 0, Math.PI * 2);
  ctx.fillStyle = woodGrad;
  ctx.fill();
  ctx.lineWidth = 4;
  ctx.strokeStyle = '#d4af37';
  ctx.stroke();

  return finalizeColorTexture(cv, anisotropy);
}

export function createSlotReelTexture(anisotropy: number): THREE.CanvasTexture {
  const cv = document.createElement('canvas');
  cv.width = 128;
  cv.height = 512;
  const ctx = cv.getContext('2d')!;

  ctx.fillStyle = '#f8fafc';
  ctx.fillRect(0, 0, 128, 512);

  const syms = [
    { label: '777', color: '#b91c1c' },
    { label: 'GEM', color: '#0284c7' },
    { label: 'CROWN', color: '#b45309' },
    { label: 'BAR', color: '#0f172a' },
  ];

  syms.forEach((sym, i) => {
    const y0 = i * 128;
    const g = ctx.createLinearGradient(0, y0, 0, y0 + 128);
    g.addColorStop(0, '#e2e8f0');
    g.addColorStop(0.5, '#ffffff');
    g.addColorStop(1, '#cbd5e1');
    ctx.fillStyle = g;
    ctx.fillRect(2, y0 + 2, 124, 124);
    ctx.strokeStyle = '#94a3b8';
    ctx.lineWidth = 3;
    ctx.strokeRect(4, y0 + 4, 120, 120);
    ctx.fillStyle = sym.color;
    ctx.font = 'bold 28px Plus Jakarta Sans, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(sym.label, 64, y0 + 64);
  });

  const tex = finalizeColorTexture(cv, anisotropy, true);
  return tex;
}

export function createCoinFaceTexture(side: 'H' | 'T', anisotropy: number): THREE.CanvasTexture {
  const size = 256;
  const cv = document.createElement('canvas');
  cv.width = size;
  cv.height = size;
  const ctx = cv.getContext('2d')!;

  const g = ctx.createRadialGradient(96, 96, 16, 128, 128, 124);
  g.addColorStop(0, side === 'H' ? '#fef08a' : '#bae6fd');
  g.addColorStop(1, side === 'H' ? '#b45309' : '#0369a1');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);

  ctx.beginPath();
  ctx.arc(128, 128, 108, 0, Math.PI * 2);
  ctx.lineWidth = 8;
  ctx.strokeStyle = 'rgba(255,255,255,0.75)';
  ctx.stroke();

  ctx.fillStyle = '#0f172a';
  ctx.font = 'bold 120px Plus Jakarta Sans, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(side, 128, 134);

  return finalizeColorTexture(cv, anisotropy);
}

export function createContactShadowTexture(): THREE.CanvasTexture {
  const size = 128;
  const cv = document.createElement('canvas');
  cv.width = size;
  cv.height = size;
  const ctx = cv.getContext('2d')!;

  const g = ctx.createRadialGradient(64, 64, 6, 64, 64, 60);
  g.addColorStop(0, 'rgba(2, 6, 23, 0.65)');
  g.addColorStop(0.55, 'rgba(2, 6, 23, 0.28)');
  g.addColorStop(1, 'rgba(2, 6, 23, 0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);

  return new THREE.CanvasTexture(cv);
}

export function paintPlayerBadgeCanvas(
  cv: HTMLCanvasElement,
  opts: {
    username: string;
    isSelf: boolean;
    rank?: string;
    chatText?: string;
    showingItemName?: string;
    emote?: string;
  },
) {
  const ctx = cv.getContext('2d')!;
  const w = cv.width;
  const h = cv.height;
  ctx.clearRect(0, 0, w, h);

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  // Chat bubble (top band)
  if (opts.chatText) {
    const snippet = opts.chatText.slice(0, 28);
    ctx.font = 'bold 20px Plus Jakarta Sans, sans-serif';
    const bw = Math.min(w - 20, ctx.measureText(snippet).width + 32);
    const bx = (w - bw) / 2;
    ctx.fillStyle = '#ffffff';
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.roundRect(bx, 10, bw, 38, 12);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#0f172a';
    ctx.fillText(snippet, w / 2, 29);
  }

  // Showing item pill (middle band)
  if (opts.showingItemName) {
    const label = `SHOWING: ${opts.showingItemName}`.slice(0, 26);
    ctx.font = 'bold 17px Plus Jakarta Sans, sans-serif';
    const iw = Math.min(w - 20, ctx.measureText(label).width + 26);
    ctx.fillStyle = 'rgba(217, 119, 6, 0.96)';
    ctx.strokeStyle = '#451a03';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.roundRect((w - iw) / 2, 54, iw, 30, 10);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#ffffff';
    ctx.fillText(label, w / 2, 69);
  }

  // Username pill (bottom band)
  const rankTagMap: Record<string, string> = {
    owner: '[OWNER] ',
    developer: '[DEV] ',
    admin: '[ADMIN] ',
    'co-admin': '[CO-ADMIN] ',
    moderator: '[MOD] ',
    helper: '[HELPER] ',
    donator: '[DONATOR] ',
    'vip+': '[VIP+] ',
    vip: '[VIP] ',
  };
  const rankStrokeMap: Record<string, string> = {
    owner: '#f59e0b',
    developer: '#22d3ee',
    admin: '#f43f5e',
    'co-admin': '#fb923c',
    moderator: '#38bdf8',
    helper: '#34d399',
    donator: '#f472b6',
    'vip+': '#fde047',
    vip: '#eab308',
    legend: '#eab308',
  };
  const rankTag = rankTagMap[opts.rank || 'player'] || '';
  const baseName = `${rankTag}${opts.username}`;
  const nameText = opts.emote ? `${opts.emote} ${baseName}` : baseName;
  ctx.font = 'bold 22px Plus Jakarta Sans, sans-serif';
  const tw = Math.min(w - 24, ctx.measureText(nameText).width + 36);
  const pillY = 92;
  ctx.fillStyle = opts.isSelf ? 'rgba(14, 116, 144, 0.95)' : 'rgba(15, 23, 42, 0.92)';
  ctx.strokeStyle = opts.isSelf ? '#bae6fd' : rankStrokeMap[opts.rank || 'player'] || '#475569';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.roundRect((w - tw) / 2, pillY, tw, 38, 18);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = '#ffffff';
  ctx.fillText(nameText, w / 2, pillY + 19);
}

export function paintAtmScreenCanvas(
  cv: HTMLCanvasElement,
  opts: {
    occupiedBy: string | null;
    busy: boolean;
    state?: 'pin' | 'active';
    pulseTs: number;
    nowMs: number;
  },
) {
  const ctx = cv.getContext('2d')!;
  const w = cv.width;
  const h = cv.height;
  ctx.clearRect(0, 0, w, h);

  // Screen background
  const bg = ctx.createLinearGradient(0, 0, 0, h);
  bg.addColorStop(0, '#041428');
  bg.addColorStop(1, '#082644');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  if (!opts.busy || !opts.occupiedBy) {
    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 5;
    ctx.strokeRect(8, 8, w - 16, h - 16);

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#facc15';
    ctx.font = 'bold 26px Plus Jakarta Sans, sans-serif';
    ctx.fillText('BALLRUN ATM', w / 2, 48);

    ctx.fillStyle = '#34d399';
    ctx.font = 'bold 18px Plus Jakarta Sans, sans-serif';
    ctx.fillText('+5% DAILY INTEREST', w / 2, 86);

    const pulse = 0.55 + 0.45 * Math.sin(opts.nowMs * 0.005);
    ctx.fillStyle = `rgba(56, 189, 248, ${pulse.toFixed(2)})`;
    ctx.beginPath();
    ctx.roundRect(w / 2 - 96, 114, 192, 40, 10);
    ctx.fill();

    ctx.fillStyle = '#041428';
    ctx.font = 'bold 18px Plus Jakarta Sans, sans-serif';
    ctx.fillText('CLICK TO ACCESS', w / 2, 134);
    return;
  }

  ctx.save();
  if ('filter' in ctx) {
    ctx.filter = 'blur(5px)';
  }
  const shimmer = Math.sin(opts.nowMs * 0.006 + opts.pulseTs * 0.01);
  ctx.fillStyle = 'rgba(250, 204, 21, 0.42)';
  ctx.fillRect(24, 24, 118, 46);
  ctx.fillStyle = 'rgba(56, 189, 248, 0.42)';
  ctx.fillRect(156, 24, 118, 46);

  if (opts.state === 'pin') {
    for (let i = 0; i < 6; i++) {
      const lit = ((Math.floor(opts.nowMs / 280) + i) % 3) === 0;
      ctx.fillStyle = lit ? '#38bdf8' : 'rgba(148, 163, 184, 0.45)';
      ctx.beginPath();
      ctx.arc(54 + i * 38, 102, 10, 0, Math.PI * 2);
      ctx.fill();
    }
  } else {
    ctx.fillStyle = 'rgba(16, 185, 129, 0.55)';
    ctx.fillRect(26, 86, 140 + shimmer * 35, 22);
    ctx.fillStyle = 'rgba(251, 191, 36, 0.52)';
    ctx.fillRect(26, 118, 175 - shimmer * 25, 22);
  }
  ctx.fillStyle = 'rgba(255, 255, 255, 0.2)';
  ctx.fillRect(26, 148, w - 52, 22);
  ctx.restore();

  ctx.fillStyle = 'rgba(2, 6, 23, 0.56)';
  ctx.fillRect(0, 0, w, h);
  ctx.strokeStyle = '#f59e0b';
  ctx.lineWidth = 5;
  ctx.strokeRect(8, 8, w - 16, h - 16);

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#fbbf24';
  ctx.font = 'bold 20px Plus Jakarta Sans, sans-serif';
  ctx.fillText('PRIVACY SCREEN · IN USE', w / 2, 56);

  ctx.fillStyle = '#f8fafc';
  ctx.font = 'bold 17px Plus Jakarta Sans, sans-serif';
  const shortUser = opts.occupiedBy.slice(0, 16);
  ctx.fillText(`USER: ${shortUser}`, w / 2, 94);

  const dotStep = Math.floor(opts.nowMs / 400) % 4;
  const dots = '.'.repeat(dotStep);
  ctx.fillStyle = opts.state === 'pin' ? '#38bdf8' : '#34d399';
  ctx.font = 'bold 15px Plus Jakarta Sans, sans-serif';
  ctx.fillText(
    opts.state === 'pin' ? `VERIFYING PASSWORD${dots}` : `VAULT SESSION ACTIVE${dots}`,
    w / 2,
    132,
  );
}

export function paintSlotDisplayCanvas(
  cv: HTMLCanvasElement,
  opts: {
    activeUser?: string | null;
    reels?: string[];
    winText?: string | null;
    spinning?: boolean;
    nowMs: number;
  },
) {
  const ctx = cv.getContext('2d')!;
  const w = cv.width;
  const h = cv.height;
  ctx.clearRect(0, 0, w, h);

  const grad = ctx.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0, '#022c22');
  grad.addColorStop(1, '#064e3b');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  ctx.strokeStyle = opts.spinning ? '#facc15' : '#34d399';
  ctx.lineWidth = 6;
  ctx.strokeRect(6, 6, w - 12, h - 12);

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  const SPIN_SYMBOLS = ['💎', '👑', '⭐', '🍒', '🔔', '7️⃣'];

  if (opts.activeUser || opts.spinning) {
    const userLabel = (opts.activeUser || 'PLAYER').slice(0, 14);
    ctx.fillStyle = '#fde047';
    ctx.font = 'bold 20px Plus Jakarta Sans, sans-serif';
    ctx.fillText(opts.spinning ? `${userLabel} PULLING...` : `${userLabel} SPUN`, w / 2, 34);

    const spinStep = Math.floor(opts.nowMs / 90);
    const reels = opts.spinning
      ? [0, 1, 2].map(i => SPIN_SYMBOLS[(spinStep + i * 2) % SPIN_SYMBOLS.length])
      : opts.reels || ['💎', '👑', '💎'];

    for (let i = 0; i < 3; i++) {
      const bx = w / 2 + (i - 1) * 92;
      const jitterY = opts.spinning ? ((spinStep + i) % 2 === 0 ? -3 : 3) : 0;
      ctx.fillStyle = opts.spinning ? '#1e293b' : '#0f172a';
      ctx.strokeStyle = opts.spinning ? '#fbbf24' : '#34d399';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.roundRect(bx - 36, 56, 72, 68, 12);
      ctx.fill();
      ctx.stroke();
      ctx.font = '38px sans-serif';
      ctx.fillText(reels[i] || '💎', bx, 92 + jitterY);
    }

    ctx.fillStyle = opts.winText ? '#4ade80' : opts.spinning ? '#facc15' : '#cbd5e1';
    ctx.font = 'bold 18px Plus Jakarta Sans, sans-serif';
    ctx.fillText(
      (opts.spinning ? 'REELS SPINNING...' : opts.winText || 'GOOD LUCK!').slice(0, 26),
      w / 2,
      148,
    );
  } else {
    ctx.fillStyle = '#34d399';
    ctx.font = 'bold 28px Plus Jakarta Sans, sans-serif';
    ctx.fillText('RARE SLOTS', w / 2, 54);
    ctx.fillStyle = '#fde047';
    ctx.font = 'bold 20px Plus Jakarta Sans, sans-serif';
    ctx.fillText('BLUE COIN JACKPOT', w / 2, 98);
    const pulse = 0.55 + 0.45 * Math.sin(opts.nowMs * 0.005);
    ctx.fillStyle = `rgba(52, 211, 153, ${pulse.toFixed(2)})`;
    ctx.font = 'bold 16px Plus Jakarta Sans, sans-serif';
    ctx.fillText('PULL LEVER TO PLAY', w / 2, 138);
  }
}

export function paintWheelStatusCanvas(
  cv: HTMLCanvasElement,
  opts: {
    activeUser?: string | null;
    spinning?: boolean;
    rewardText?: string | null;
  },
) {
  const ctx = cv.getContext('2d')!;
  const w = cv.width;
  const h = cv.height;
  ctx.clearRect(0, 0, w, h);

  ctx.fillStyle = '#0f172a';
  ctx.fillRect(0, 0, w, h);
  ctx.strokeStyle = opts.spinning ? '#facc15' : '#eab308';
  ctx.lineWidth = 6;
  ctx.strokeRect(5, 5, w - 10, h - 10);

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#facc15';
  ctx.font = 'bold 28px Plus Jakarta Sans, sans-serif';
  ctx.fillText('LUCKY WHEEL', w / 2, 42);

  ctx.fillStyle = opts.spinning ? '#38bdf8' : opts.rewardText ? '#4ade80' : '#e2e8f0';
  ctx.font = 'bold 20px Plus Jakarta Sans, sans-serif';
  const line = opts.spinning
    ? `${opts.activeUser || 'Player'} SPINNING!`
    : opts.rewardText
      ? `${opts.activeUser || 'Player'}: ${opts.rewardText}`.slice(0, 26)
      : 'FREE DAILY SPIN';
  ctx.fillText(line, w / 2, 96);
}

export function paintBallRaceBoardCanvas(
  cv: HTMLCanvasElement,
  opts: {
    status: 'idle' | 'lobby' | 'racing' | 'finished';
    secondsLeft: number;
    leader: string | null;
    betCount: number;
    readyCount?: number;
    totalBlue?: number;
    multiplier?: number;
    winner: string | null;
  },
) {
  const ctx = cv.getContext('2d')!;
  const w = cv.width;
  const h = cv.height;
  ctx.clearRect(0, 0, w, h);

  // Dark obsidian holographic background gradient
  const bg = ctx.createLinearGradient(0, 0, 0, h);
  bg.addColorStop(0, '#020617');
  bg.addColorStop(0.55, '#091529');
  bg.addColorStop(1, '#020617');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  // Subtle holographic scanlines
  ctx.strokeStyle = 'rgba(56, 189, 248, 0.08)';
  ctx.lineWidth = 1;
  for (let y = 8; y < h; y += 8) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(w, y);
    ctx.stroke();
  }

  const accent =
    opts.status === 'racing'
      ? '#fb7185'
      : opts.status === 'finished'
        ? '#4ade80'
        : opts.status === 'lobby'
          ? '#facc15'
          : '#38bdf8';

  ctx.strokeStyle = accent;
  ctx.lineWidth = 4;
  ctx.strokeRect(4, 4, w - 8, h - 8);

  // Header telemetry bar
  ctx.fillStyle = 'rgba(15, 23, 42, 0.9)';
  ctx.fillRect(6, 6, w - 12, 42);
  ctx.fillStyle = accent;
  ctx.fillRect(6, 46, w - 12, 2);

  const mult = opts.multiplier || 4;
  const potBlue = opts.totalBlue || 0;
  const readyCount = opts.readyCount || 0;

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#fde047';
  ctx.font = '900 22px Plus Jakarta Sans, sans-serif';
  ctx.fillText(`CYBER BALL RACE · ${mult}× PAYOUT`, w / 2, 27);

  if (opts.status === 'racing') {
    ctx.fillStyle = '#fb7185';
    ctx.font = '800 24px Plus Jakarta Sans, sans-serif';
    ctx.fillText(
      `LIVE ${opts.secondsLeft.toFixed(1)}s  ·  #1 ${(opts.leader || '...').toUpperCase()}`,
      w / 2,
      88,
    );
    ctx.fillStyle = '#7dd3fc';
    ctx.font = 'bold 16px Plus Jakarta Sans, sans-serif';
    ctx.fillText(`ARENA POT: ${potBlue} BLUE  ·  TELEMETRY ACTIVE`, w / 2, 134);
  } else if (opts.status === 'lobby') {
    ctx.fillStyle = '#fde047';
    ctx.font = '800 23px Plus Jakarta Sans, sans-serif';
    ctx.fillText(`GRID LOBBY ${opts.betCount}/4  ·  ${readyCount} READY`, w / 2, 88);
    ctx.fillStyle = '#38bdf8';
    ctx.font = 'bold 16px Plus Jakarta Sans, sans-serif';
    ctx.fillText(`POT: ${potBlue} BLUE  ·  MIN 100 BLUE  ·  CLICK TO JOIN`, w / 2, 134);
  } else if (opts.status === 'finished' && opts.winner) {
    ctx.fillStyle = '#4ade80';
    ctx.font = '900 26px Plus Jakarta Sans, sans-serif';
    ctx.fillText(`CHAMPION: ${opts.winner.toUpperCase()} SPHERE!`, w / 2, 88);
    ctx.fillStyle = '#e2e8f0';
    ctx.font = 'bold 16px Plus Jakarta Sans, sans-serif';
    ctx.fillText(`TOTAL POT: ${potBlue} BLUE  ·  ${mult}× SHARED PAYOUT`, w / 2, 134);
  } else {
    ctx.fillStyle = '#f8fafc';
    ctx.font = '800 21px Plus Jakarta Sans, sans-serif';
    ctx.fillText('RED  ·  CYAN  ·  LIME  ·  GOLD SPHERES', w / 2, 88);
    ctx.fillStyle = '#38bdf8';
    ctx.font = 'bold 16px Plus Jakarta Sans, sans-serif';
    ctx.fillText('MIN 100 BLUE  ·  CLICK ARENA TO PLACE WAGER', w / 2, 134);
  }
}
