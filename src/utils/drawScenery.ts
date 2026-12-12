import { getBgDef } from '../data/catalog';

const bgImageCache = new Map<string, HTMLImageElement>();

function getCachedBgImage(url: string): HTMLImageElement | null {
  if (typeof window === 'undefined' || !url) return null;
  let img = bgImageCache.get(url);
  if (!img) {
    img = new Image();
    img.src = url;
    bgImageCache.set(url, img);
  }
  return img.complete && img.naturalWidth > 0 ? img : null;
}

export function drawScenery(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  bgId: string,
  scrollOffset: number,
  mode: 'menu' | 'inventory' | 'gameplay',
) {
  const bg = getBgDef(bgId);
  const groundY = Math.round(height * 0.84);
  const sc = Math.min(1.15, Math.max(0.55, height / 580));
  const isDarkTheme = bg.id === 'night' || bg.id === 'space' || bg.id === 'neon';

  const customImg = bg.imageUrl ? getCachedBgImage(bg.imageUrl) : null;

  if (customImg) {
    // Cover-fit custom background image cleanly above and slightly behind ground line
    const targetH = Math.max(1, groundY + 6);
    const scale = Math.max(width / customImg.naturalWidth, targetH / customImg.naturalHeight);
    const drawW = customImg.naturalWidth * scale;
    const drawH = customImg.naturalHeight * scale;
    const dx = (width - drawW) * 0.5;
    const dy = (targetH - drawH) * 0.5;
    ctx.drawImage(customImg, dx, dy, drawW, drawH);

    if (mode === 'inventory') {
      ctx.fillStyle = 'rgba(9, 35, 68, 0.45)';
      ctx.fillRect(0, 0, width, targetH);
    }
  } else {
    const skyGrad = ctx.createLinearGradient(0, 0, 0, groundY);
    if (mode === 'inventory') {
      skyGrad.addColorStop(0, '#092344');
      skyGrad.addColorStop(0.55, '#194a7a');
      skyGrad.addColorStop(1, '#26619c');
    } else if (bg.id === 'default') {
      skyGrad.addColorStop(0, bg.skyTop);
      skyGrad.addColorStop(0.72, bg.skyBottom);
      skyGrad.addColorStop(1, '#cbeeff');
    } else {
      skyGrad.addColorStop(0, bg.skyTop);
      skyGrad.addColorStop(0.75, bg.skyBottom);
      skyGrad.addColorStop(1, bg.skyBottom);
    }
    ctx.fillStyle = skyGrad;
    ctx.fillRect(0, 0, width, groundY + 2);

    // Stars for night / space / neon / inventory
    if (isDarkTheme || mode === 'inventory') {
      ctx.fillStyle = 'rgba(255,255,255,0.7)';
      for (let i = 0; i < 40; i++) {
        const sx = (i * 197 + 41) % Math.max(1, width);
        const sy = (i * 89 + 23) % Math.max(1, groundY * 0.65);
        const r = i % 3 === 0 ? 2 : 1.2;
        ctx.beginPath();
        ctx.arc(sx, sy, r, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Sun / Moon with soft concentric glow rings
    if (mode !== 'inventory') {
      const sunX = mode === 'menu' ? width * 0.48 : width * 0.78;
      const sunY = groundY * 0.25;
      const sunR = Math.max(16, Math.min(width, height) * 0.062);

      const halo = ctx.createRadialGradient(sunX, sunY, sunR * 0.4, sunX, sunY, sunR * 3.2);
      if (isDarkTheme) {
        halo.addColorStop(0, 'rgba(226, 232, 240, 0.35)');
        halo.addColorStop(0.5, 'rgba(148, 163, 184, 0.14)');
      } else {
        halo.addColorStop(0, 'rgba(255, 240, 120, 0.55)');
        halo.addColorStop(0.45, 'rgba(255, 240, 150, 0.22)');
      }
      halo.addColorStop(1, 'rgba(255, 255, 255, 0)');
      ctx.fillStyle = halo;
      ctx.beginPath();
      ctx.arc(sunX, sunY, sunR * 3.2, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = bg.sunColor;
      ctx.beginPath();
      ctx.arc(sunX, sunY, sunR, 0, Math.PI * 2);
      ctx.fill();
    }

    // Drifting fluffy clouds (translucent on dark themes)
    const cloudCount = 6;
    const cloudAlpha = mode === 'inventory' ? 0.22 : isDarkTheme ? 0.16 : 0.88;
    for (let i = 0; i < cloudCount; i++) {
      const baseW = (105 + (i % 3) * 32) * sc;
      const span = width + 320 * sc;
      const rawX = (i * 290 * sc - scrollOffset * (0.08 + (i % 2) * 0.03)) % span;
      const cx = rawX < -180 * sc ? rawX + span : rawX;
      const cy = groundY * (0.12 + (i % 3) * 0.1);
      drawCloud(ctx, cx, cy, baseW, cloudAlpha);
    }

    // Birds in sky
    if ((mode === 'gameplay' || mode === 'menu') && !isDarkTheme) {
      ctx.strokeStyle = 'rgba(30, 41, 59, 0.65)';
      ctx.lineWidth = Math.max(1.5, 2 * sc);
      for (let b = 0; b < 3; b++) {
        const span = width + 120;
        const bx = (((width * 0.25 + b * 240 * sc - scrollOffset * 0.14) % span) + span) % span - 60;
        const by = groundY * (0.2 + (b % 2) * 0.09) + Math.sin(scrollOffset * 0.03 + b) * 4 * sc;
        ctx.beginPath();
        ctx.moveTo(bx - 9 * sc, by - 4 * sc);
        ctx.quadraticCurveTo(bx - 4 * sc, by - 8 * sc, bx, by);
        ctx.quadraticCurveTo(bx + 4 * sc, by - 8 * sc, bx + 9 * sc, by - 4 * sc);
        ctx.stroke();
      }
    }

    // Distant snow-capped mountains (menu & inventory) — anchored to world-space indices
    if (mode !== 'gameplay') {
      const mSpacing = 220 * sc;
      const mScroll = scrollOffset * 0.05;
      const mStart = Math.floor(mScroll / mSpacing) - 1;
      const mEnd = mStart + Math.ceil(width / mSpacing) + 3;
      ctx.fillStyle = bg.mountainColor;
      for (let idx = mStart; idx <= mEnd; idx++) {
        const mx = idx * mSpacing - mScroll;
        const norm = ((idx % 1000) + 1000) % 1000;
        const peakH = (135 + ((norm * 37) % 65)) * sc;
        const baseM = groundY - 26 * sc;
        ctx.beginPath();
        ctx.moveTo(mx - 140 * sc, baseM);
        ctx.lineTo(mx, baseM - peakH);
        ctx.lineTo(mx + 140 * sc, baseM);
        ctx.closePath();
        ctx.fill();

        // Snow cap
        ctx.fillStyle = isDarkTheme ? 'rgba(203, 213, 225, 0.55)' : 'rgba(241, 245, 249, 0.85)';
        ctx.beginPath();
        ctx.moveTo(mx, baseM - peakH);
        ctx.lineTo(mx - 36 * sc, baseM - peakH + 42 * sc);
        ctx.lineTo(mx - 12 * sc, baseM - peakH + 34 * sc);
        ctx.lineTo(mx + 6 * sc, baseM - peakH + 45 * sc);
        ctx.lineTo(mx + 34 * sc, baseM - peakH + 38 * sc);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = bg.mountainColor;
      }
    }

    // Rolling hills layer 1 (back)
    const hillW = 360 * sc;
    const hShift1 = (scrollOffset * 0.16) % hillW;
    ctx.fillStyle = bg.hillBack;
    ctx.beginPath();
    ctx.moveTo(0, groundY);
    for (let x = -hillW; x <= width + hillW * 2; x += hillW) {
      const hx = x - hShift1;
      ctx.quadraticCurveTo(hx + hillW * 0.5, groundY - 118 * sc, hx + hillW, groundY - 32 * sc);
    }
    ctx.lineTo(width, groundY);
    ctx.closePath();
    ctx.fill();

    // Rolling hills layer 2 (front)
    const hillW2 = 280 * sc;
    const hShift2 = (scrollOffset * 0.28) % hillW2;
    ctx.fillStyle = bg.hillFront;
    ctx.beginPath();
    ctx.moveTo(0, groundY);
    for (let x = -hillW2; x <= width + hillW2 * 2; x += hillW2) {
      const hx = x - hShift2;
      ctx.quadraticCurveTo(hx + hillW2 * 0.5, groundY - 72 * sc, hx + hillW2, groundY - 12 * sc);
    }
    ctx.lineTo(width, groundY);
    ctx.closePath();
    ctx.fill();

    // Trees & bushes along the verge — anchored to world-space indices
    const treeStep = 190 * sc;
    const tScroll = scrollOffset * 0.42;
    const tStart = Math.floor(tScroll / treeStep) - 1;
    const tEnd = tStart + Math.ceil(width / treeStep) + 2;
    for (let idx = tStart; idx <= tEnd; idx++) {
      const tx = idx * treeStep - tScroll + 60 * sc;
      const base = groundY - 4;
      if (((idx % 2) + 2) % 2 === 0) {
        ctx.fillStyle = '#5c3a21';
        ctx.fillRect(tx - 6 * sc, base - 54 * sc, 12 * sc, 54 * sc);
        ctx.strokeStyle = '#1e293b';
        ctx.lineWidth = Math.max(1.5, 2 * sc);
        ctx.strokeRect(tx - 6 * sc, base - 54 * sc, 12 * sc, 54 * sc);

        ctx.fillStyle = isDarkTheme ? '#166534' : '#2d8a3e';
        ctx.beginPath();
        ctx.arc(tx, base - 68 * sc, 26 * sc, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = isDarkTheme ? '#22c55e' : '#3fb34f';
        ctx.beginPath();
        ctx.arc(tx - 9 * sc, base - 74 * sc, 16 * sc, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.fillStyle = isDarkTheme ? '#15803d' : '#389e47';
        ctx.strokeStyle = '#1e293b';
        ctx.lineWidth = Math.max(1.5, 2 * sc);
        ctx.beginPath();
        ctx.arc(tx - 13 * sc, base - 11 * sc, 15 * sc, Math.PI, 0);
        ctx.arc(tx + 6 * sc, base - 15 * sc, 18 * sc, Math.PI, 0);
        ctx.arc(tx + 22 * sc, base - 9 * sc, 13 * sc, Math.PI, 0);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      }
    }
  }

  // Ground / Track
  if (mode === 'gameplay') {
    ctx.fillStyle = '#5a3b20';
    ctx.fillRect(0, groundY, width, height - groundY);

    ctx.fillStyle = '#49a835';
    ctx.fillRect(0, groundY - 6, width, 14);
    ctx.strokeStyle = '#1e293b';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, groundY - 6);
    ctx.lineTo(width, groundY - 6);
    ctx.stroke();

    const tuftStep = 36;
    const tuftShift = scrollOffset % tuftStep;
    ctx.fillStyle = '#59c740';
    for (let x = -tuftStep; x < width + tuftStep; x += tuftStep) {
      const gx = x - tuftShift;
      ctx.beginPath();
      ctx.moveTo(gx, groundY - 6);
      ctx.lineTo(gx + 5, groundY - 15);
      ctx.lineTo(gx + 10, groundY - 6);
      ctx.fill();
    }

    const pebbleStep = 80;
    const pShift = scrollOffset % pebbleStep;
    ctx.fillStyle = 'rgba(0,0,0,0.18)';
    for (let x = -pebbleStep; x < width + pebbleStep; x += pebbleStep) {
      const px = x - pShift;
      ctx.beginPath();
      ctx.ellipse(px + 20, groundY + 26, 9, 4, 0, 0, Math.PI * 2);
      ctx.ellipse(px + 56, groundY + 48, 12, 5, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  } else {
    ctx.fillStyle = '#389e47';
    ctx.fillRect(0, groundY - 10, width, 14);
    ctx.fillStyle = bg.trackColor;
    ctx.fillRect(0, groundY, width, height - groundY);

    ctx.strokeStyle = 'rgba(255,255,255,0.65)';
    ctx.lineWidth = 2.5;
    const trackH = height - groundY;
    for (let lane = 0; lane < 3; lane++) {
      const ly = groundY + (trackH * (lane + 0.5)) / 3;
      ctx.beginPath();
      ctx.moveTo(0, ly);
      ctx.lineTo(width, ly);
      ctx.stroke();
    }
  }
}

function drawCloud(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, alpha: number) {
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(x, y, w * 0.24, 0, Math.PI * 2);
  ctx.arc(x + w * 0.2, y - w * 0.1, w * 0.28, 0, Math.PI * 2);
  ctx.arc(x + w * 0.44, y - w * 0.02, w * 0.23, 0, Math.PI * 2);
  ctx.arc(x + w * 0.22, y + w * 0.08, w * 0.24, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}
