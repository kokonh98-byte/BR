import { DOGS, getItemDef, getItemOffset, getSkinDef } from '../data/catalog';

import type { CustomSkinColors, EquippedOutfit, OutfitCategory } from '../types/game';
import { resolveServerUrl } from '../utils/api';

const skinImageCache = new Map<string, HTMLImageElement>();

function getCachedImage(url: string): HTMLImageElement | null {
  if (typeof window === 'undefined' || !url) return null;
  const resolvedUrl = resolveServerUrl(url);
  let img = skinImageCache.get(resolvedUrl);
  if (!img) {
    img = new Image();
    img.crossOrigin = 'anonymous';
    img.src = resolvedUrl;
    skinImageCache.set(resolvedUrl, img);
  }
  return img.complete && img.naturalWidth > 0 ? img : null;
}

const skinImageCache = new Map<string, HTMLImageElement>();

function getCachedImage(url: string): HTMLImageElement | null {
  if (typeof window === 'undefined' || !url) return null;
  let img = skinImageCache.get(url);
  if (!img) {
    img = new Image();
    img.src = url;
    skinImageCache.set(url, img);
  }
  return img.complete && img.naturalWidth > 0 ? img : null;
}

export interface OverrideItemPreview {
  category: OutfitCategory;
  id: string;
  offsetX: number;
  offsetY: number;
  scale: number;
  scaleX?: number;
  scaleY?: number;
  topScale?: number;
  bottomScale?: number;
  flipX?: boolean;
  rotation?: number;
  imageUrl?: string;
}

export interface DrawRunnerOptions {
  skinId: string;
  equipped: EquippedOutfit;
  dogId?: string;
  scale?: number;
  animTime?: number;
  running?: boolean;
  jumping?: boolean;
  shielded?: boolean;
  rocketActive?: boolean;
  magnetActive?: boolean;
  speedActive?: boolean;
  dashActive?: boolean;
  squashX?: number;
  squashY?: number;
  lean?: number;
  flipAngle?: number;
  flying?: boolean;
  sliding?: boolean;
  seated?: boolean;
  drinkCup?: { id: string; lift: number };
  drunkLevel?: number;
  facing?: 1 | -1;
  bartenderSuit?: boolean;
  bartenderBusy?: boolean;
  overrideItem?: OverrideItemPreview;
  customColors?: CustomSkinColors;
}

function resolveSlot(
  cat: OutfitCategory,
  id: string,
  overrideItem?: OverrideItemPreview,
) {
  const def = getItemDef(cat, id);
  if (overrideItem && overrideItem.category === cat && overrideItem.id === id) {
    return {
      def,
      offsetX: overrideItem.offsetX,
      offsetY: overrideItem.offsetY,
      scale: overrideItem.scale || 1,
      scaleX: overrideItem.scaleX ?? def?.scaleX ?? 1,
      scaleY: overrideItem.scaleY ?? def?.scaleY ?? 1,
      topScale: overrideItem.topScale ?? def?.topScale ?? 1,
      bottomScale: overrideItem.bottomScale ?? def?.bottomScale ?? 1,
      flipX: overrideItem.flipX ?? def?.flipX ?? false,
      rotation: overrideItem.rotation ?? def?.rotation ?? 0,
      imageUrl: overrideItem.imageUrl ?? def?.imageUrl,
    };
  }
  const off = getItemOffset(cat, id);
  return {
    def,
    offsetX: off.offsetX || 0,
    offsetY: off.offsetY || 0,
    scale: off.scale || 1,
    scaleX: off.scaleX ?? def?.scaleX ?? 1,
    scaleY: off.scaleY ?? def?.scaleY ?? 1,
    topScale: off.topScale ?? def?.topScale ?? 1,
    bottomScale: off.bottomScale ?? def?.bottomScale ?? 1,
    flipX: off.flipX ?? def?.flipX ?? false,
    rotation: off.rotation ?? def?.rotation ?? 0,
    imageUrl: off.imageUrl || def?.imageUrl,
  };
}

function drawWarpedImage(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  dx: number,
  dy: number,
  dw: number,
  dh: number,
  topScale = 1,
  bottomScale = 1,
) {
  if (Math.abs(topScale - 1) < 0.01 && Math.abs(bottomScale - 1) < 0.01) {
    ctx.drawImage(img, dx, dy, dw, dh);
    return;
  }
  const strips = Math.max(8, Math.min(28, Math.round(dh / 2)));
  const srcStep = img.height / strips;
  const dstStep = dh / strips;
  for (let i = 0; i < strips; i++) {
    const t = strips <= 1 ? 0.5 : i / (strips - 1);
    const rowScale = topScale + (bottomScale - topScale) * t;
    const rowW = dw * rowScale;
    const rowX = dx + (dw - rowW) * 0.5;
    const sy = i * srcStep;
    const rowY = dy + i * dstStep;
    ctx.drawImage(
      img,
      0,
      sy,
      img.width,
      Math.max(1, srcStep),
      rowX,
      rowY,
      rowW,
      dstStep + 0.65,
    );
  }
}

export function drawRunnerCharacter(
  ctx: CanvasRenderingContext2D,
  cx: number,
  groundY: number,
  opts: DrawRunnerOptions,
) {
  const s = opts.scale ?? 1;
  const t = opts.animTime ?? 0;
  // Touch getSkinDef so catalog state stays reactive if needed
  getSkinDef(opts.skinId);

  const isSliding = Boolean(opts.sliding && !opts.flying);

  // Ground shadow
  ctx.save();
  ctx.fillStyle = 'rgba(0,0,0,0.28)';
  ctx.beginPath();
  ctx.ellipse(cx, groundY + 4 * s, (isSliding ? 34 : 24) * s, 6 * s, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Optional dog companion trailing behind
  if (opts.dogId && opts.dogId !== 'none') {
    drawDogCompanion(ctx, cx - 56 * s, groundY, opts.dogId, s * 0.88, t, opts.running, opts.jumping, opts.flying);
  }

  ctx.save();
  ctx.translate(cx, groundY);
  ctx.scale((opts.facing === -1 ? -1 : 1) * s, s);

  const sqX = opts.squashX ?? 1;
  const sqY = opts.squashY ?? 1;
  const drunkAmt = opts.drunkLevel && opts.drunkLevel >= 3 ? Math.min(1, (opts.drunkLevel - 2) / 4) : 0;
  const drunkSway = drunkAmt > 0 ? Math.sin(t * 0.11) * 0.08 * drunkAmt : 0;
  const leanRad =
    (isSliding
      ? 0
      : opts.seated
        ? 0.03
        : opts.lean ?? (opts.flying ? 0.24 : opts.running ? (opts.jumping ? 0.06 : 0.11) : 0)) + drunkSway;

  // Speed / Dash streaks behind runner
  if (opts.speedActive || opts.dashActive || opts.rocketActive || isSliding) {
    ctx.save();
    ctx.strokeStyle = isSliding
      ? 'rgba(251, 191, 36, 0.72)'
      : opts.dashActive
        ? 'rgba(192, 132, 252, 0.78)'
        : 'rgba(56, 189, 248, 0.72)';
    ctx.lineWidth = isSliding ? 2.4 : 3;
    ctx.lineCap = 'round';
    const streakCount = isSliding ? 3 : 4;
    for (let i = 0; i < streakCount; i++) {
      const sy = isSliding ? -6 - i * 8 + Math.sin(t * 0.6 + i) * 1.5 : -78 + i * 18 + Math.sin(t * 0.4 + i) * 2;
      const sx = -26 - ((t * 5 + i * 17) % 34);
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.lineTo(sx - (isSliding ? 18 : 22), sy);
      ctx.stroke();
    }
    ctx.restore();
  }

  const bob = isSliding
    ? 0
    : opts.seated
      ? -1 + Math.sin(t * 0.06) * 0.7
      : opts.flying
        ? Math.sin(t * 0.14) * 5
        : opts.running
          ? Math.abs(Math.sin(t * 0.25)) * -4
          : Math.sin(t * 0.08) * 2;
  ctx.translate(0, bob);
  if (sqX !== 1 || sqY !== 1) ctx.scale(sqX, sqY);
  if (leanRad !== 0) ctx.rotate(leanRad);
  if (opts.flipAngle && Math.abs(opts.flipAngle) > 0.001) {
    ctx.translate(0, -48);
    ctx.rotate(opts.flipAngle);
    ctx.translate(0, 48);
  }

  // Admin Free-Flight glowing jet/aura
  if (opts.flying) {
    ctx.save();
    const grad = ctx.createRadialGradient(0, -46, 8, 0, -46, 62);
    grad.addColorStop(0, 'rgba(250, 204, 21, 0.38)');
    grad.addColorStop(0.6, 'rgba(56, 189, 248, 0.22)');
    grad.addColorStop(1, 'rgba(56, 189, 248, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(0, -46, 62, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(250, 204, 21, 0.72)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.ellipse(0, 4, 22 + Math.sin(t * 0.25) * 3, 6, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  // Bubble shield glow
  if (opts.shielded) {
    ctx.save();
    ctx.strokeStyle = 'rgba(34, 211, 238, 0.9)';
    ctx.fillStyle = 'rgba(34, 211, 238, 0.22)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(isSliding ? -2 : 0, isSliding ? -18 : -48, isSliding ? 42 : 52, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  // Magnet aura
  if (opts.magnetActive) {
    ctx.save();
    ctx.strokeStyle = 'rgba(249, 115, 22, 0.7)';
    ctx.lineWidth = 2;
    ctx.setLineDash([6, 6]);
    ctx.beginPath();
    ctx.arc(isSliding ? -2 : 0, isSliding ? -18 : -48, (isSliding ? 46 : 58) + Math.sin(t * 0.2) * 4, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  // Rocket flame trail
  if (opts.rocketActive) {
    ctx.save();
    ctx.fillStyle = '#f97316';
    ctx.beginPath();
    ctx.moveTo(-16, -26);
    ctx.lineTo(-46 - Math.random() * 14, -18);
    ctx.lineTo(-16, -10);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#fde047';
    ctx.beginPath();
    ctx.moveTo(-16, -23);
    ctx.lineTo(-34 - Math.random() * 8, -18);
    ctx.lineTo(-16, -13);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  const cc = opts.customColors;
  const hasCustomGrad = Boolean(cc?.enabled && cc.primary && cc.secondary);
  let bodyColor: string | CanvasGradient = '#ffffff';
  if (hasCustomGrad && cc) {
    const grad = ctx.createLinearGradient(0, isSliding ? -40 : -96, 0, isSliding ? -2 : -2);
    grad.addColorStop(0, cc.primary);
    grad.addColorStop(1, cc.secondary);
    bodyColor = grad;
  }
  const bodyGlow = cc?.enabled && cc.glow ? cc.glow : '';

  if (isSliding) {
    // Low streamlined parkour slide pose (~28px tall clearance)
    if (opts.equipped.wings && opts.equipped.wings !== 'none') {
      drawWings(ctx, -18, -22, opts.equipped.wings, t, opts.overrideItem);
    }

    const drawSlideLimb = (x1: number, y1: number, mx: number, my: number, x2: number, y2: number) => {
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 8.5;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(mx, my);
      ctx.lineTo(x2, y2);
      ctx.stroke();

      ctx.strokeStyle = bodyColor;
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(mx, my);
      ctx.lineTo(x2, y2);
      ctx.stroke();
    };

    // Back arm braced behind
    drawSlideLimb(-14, -18, -26, -12, -32, -5);
    // Back bent leg tucked low
    drawSlideLimb(2, -10, -8, -4, -20, -4);
    drawShoe(ctx, -20, -4, opts.equipped.shoes, opts.overrideItem);
    // Extended leading leg kicking forward
    drawSlideLimb(2, -10, 18, -9, 32, -6);
    drawShoe(ctx, 32, -6, opts.equipped.shoes, opts.overrideItem);

    // Reclined torso
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 10;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-14, -19);
    ctx.lineTo(2, -10);
    ctx.stroke();
    ctx.strokeStyle = bodyColor;
    ctx.lineWidth = 6.5;
    ctx.beginPath();
    ctx.moveTo(-14, -19);
    ctx.lineTo(2, -10);
    ctx.stroke();

    // Front arm extended forward for balance + held hand item
    drawSlideLimb(-12, -18, 2, -20, 15, -18);
    if (opts.equipped.hands && opts.equipped.hands !== 'none') {
      drawHandItem(ctx, 15, -18, opts.equipped.hands, opts.overrideItem);
    }

    // Neck accessory
    drawNeckAccessory(ctx, -14, -19, opts.equipped.neck, opts.overrideItem);

    // Low head tucked safely under 28px clearance
    if (bodyGlow) {
      ctx.save();
      ctx.shadowColor = bodyGlow;
      ctx.shadowBlur = 12;
    }
    ctx.fillStyle = bodyColor;
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.arc(-18, -24, 15, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    if (bodyGlow) ctx.restore();

    drawFaceAccessories(ctx, -15, -24, opts.equipped, opts.overrideItem);
    drawHeadAccessory(ctx, -18, -37, opts.equipped.head, opts.overrideItem);
    ctx.restore();
    return;
  }

  // 1. WINGS (behind body)
  if (opts.equipped.wings && opts.equipped.wings !== 'none') {
    drawWings(ctx, -6, -54, opts.equipped.wings, t, opts.overrideItem);
  }

  // Articulated Multi-Joint Leg & Arm Kinematics
  const runPhase = opts.running ? t * 0.28 : 0;
  if (bodyGlow && !opts.bartenderSuit) {
    ctx.save();
    ctx.shadowColor = bodyGlow;
    ctx.shadowBlur = 10;
  }
  drawStickLimbs(
    ctx,
    opts.bartenderSuit ? '#111827' : (bodyColor as string),
    runPhase,
    Boolean(opts.running),
    Boolean(opts.jumping),
    Boolean(opts.seated),
    opts.drinkCup,
    opts.equipped.shoes,
    opts.equipped.hands,
    opts.overrideItem,
    opts.bartenderSuit,
    opts.bartenderBusy,
    t,
  );
  if (bodyGlow && !opts.bartenderSuit) ctx.restore();

  // Torso
  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = opts.bartenderSuit ? 14 : 10;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(0, -64);
  ctx.lineTo(0, -34);
  ctx.stroke();

  ctx.strokeStyle = opts.bartenderSuit ? '#111827' : bodyColor;
  ctx.lineWidth = opts.bartenderSuit ? 11 : 6.5;
  ctx.beginPath();
  ctx.moveTo(0, -64);
  ctx.lineTo(0, -34);
  ctx.stroke();

  if (opts.bartenderSuit) {
    // Crisp white shirt V + gold/black bow tie + gold vest buttons
    ctx.fillStyle = '#f8fafc';
    ctx.beginPath();
    ctx.moveTo(-4, -63);
    ctx.lineTo(4, -63);
    ctx.lineTo(0, -51);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = '#facc15';
    ctx.beginPath();
    ctx.arc(0, -45, 1.7, 0, Math.PI * 2);
    ctx.arc(0, -39, 1.7, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#e11d48';
    ctx.beginPath();
    ctx.moveTo(-5, -63);
    ctx.lineTo(0, -60.5);
    ctx.lineTo(-5, -58);
    ctx.closePath();
    ctx.moveTo(5, -63);
    ctx.lineTo(0, -60.5);
    ctx.lineTo(5, -58);
    ctx.closePath();
    ctx.fill();
  }

  // Neck item
  drawNeckAccessory(ctx, 0, -60, opts.equipped.neck, opts.overrideItem);

  // Head circle
  if (bodyGlow && !opts.bartenderSuit) {
    ctx.save();
    ctx.shadowColor = bodyGlow;
    ctx.shadowBlur = 14;
  }
  ctx.fillStyle = bodyColor;
  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = 2.6;
  ctx.beginPath();
  ctx.arc(0, -79, 17, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  if (bodyGlow && !opts.bartenderSuit) ctx.restore();

  if (opts.bartenderSuit) {
    // Bartender friendly eyes & sleek hair
    ctx.fillStyle = '#0f172a';
    ctx.beginPath();
    ctx.arc(-4, -81, 2.2, 0, Math.PI * 2);
    ctx.arc(5, -81, 2.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(0.5, -75, 4.5, 0.2, Math.PI - 0.2);
    ctx.stroke();
    ctx.fillStyle = '#0f172a';
    ctx.beginPath();
    ctx.arc(0, -86, 15, Math.PI * 1.05, Math.PI * 1.95);
    ctx.fill();
  }

  // Eyes, Mouth, Hat
  drawFaceAccessories(ctx, 3, -79, opts.equipped, opts.overrideItem);
  drawHeadAccessory(ctx, 0, -94, opts.equipped.head, opts.overrideItem);

  ctx.restore();
}

function drawDrinkCup(ctx: CanvasRenderingContext2D, x: number, y: number, drinkId: string, lift = 0) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(1.25, 1.25);
  ctx.rotate(-0.42 * Math.max(0, Math.min(1, lift)));
  if (drinkId === 'coffee') {
    // Hot Espresso cup with cream & steam
    ctx.fillStyle = '#f8fafc';
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(-5, -11, 11, 11, 3);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#451a03';
    ctx.fillRect(-4, -10, 9, 3);
    ctx.fillStyle = '#f59e0b';
    ctx.fillRect(-3, -10, 7, 1.5);
    ctx.strokeStyle = 'rgba(255,255,255,0.85)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(-2, -14);
    ctx.quadraticCurveTo(0, -18, -2, -21);
    ctx.moveTo(2, -14);
    ctx.quadraticCurveTo(4, -18, 2, -21);
    ctx.stroke();
  } else if (drinkId === 'mojito') {
    // Mojito cocktail glass with mint & straw
    ctx.fillStyle = '#34d399';
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(-5, -14, 11, 15, 3);
    ctx.fill();
    ctx.stroke();
    ctx.strokeStyle = '#f43f5e';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(2, -12);
    ctx.lineTo(7, -21);
    ctx.stroke();
    ctx.fillStyle = '#fef08a';
    ctx.beginPath();
    ctx.arc(-4, -14, 3.2, 0, Math.PI * 2);
    ctx.fill();
  } else {
    // Cold frothy beer mug
    ctx.fillStyle = '#f59e0b';
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(-5, -13, 12, 14, 2.5);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.roundRect(-6, -16, 14, 5, 2.5);
    ctx.fill();
    ctx.stroke();
  }
  if (lift > 0.55) {
    ctx.fillStyle = 'rgba(255, 255, 255, 0.95)';
    ctx.beginPath();
    ctx.arc(-7, -18, 2.1, 0, Math.PI * 2);
    ctx.arc(8, -16, 1.8, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function drawStickLimbs(
  ctx: CanvasRenderingContext2D,
  color: string | CanvasGradient,
  runPhase: number,
  running: boolean,
  jumping: boolean,
  seated: boolean,
  drinkCup: { id: string; lift: number } | undefined,
  shoesId: string,
  handsId: string,
  overrideItem?: OverrideItemPreview,
  bartenderSuit?: boolean,
  bartenderBusy?: boolean,
  t = 0,
) {
  const drawJointedLimb = (x1: number, y1: number, kx: number, ky: number, x2: number, y2: number) => {
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 8.5;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(kx, ky);
    ctx.lineTo(x2, y2);
    ctx.stroke();

    ctx.strokeStyle = color;
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(kx, ky);
    ctx.lineTo(x2, y2);
    ctx.stroke();
  };

  const thighLen = 16;
  const shinLen = 16;
  const upperArm = 12;
  const forearm = 12;

  const solveLeg = (phase: number) => {
    if (seated) {
      const offset = phase > 0 ? 3 : -2;
      return { kx: 15 + offset, ky: -32, fx: 17 + offset, fy: -16 };
    }
    if (jumping) {
      // Dynamic mid-air tucked stride
      const hipAng = phase > 0 ? 0.65 : -0.45;
      const kneeBend = phase > 0 ? -0.95 : -0.55;
      const kx = Math.sin(hipAng) * thighLen;
      const ky = -34 + Math.cos(hipAng) * thighLen;
      const fx = kx + Math.sin(hipAng + kneeBend) * shinLen;
      const fy = ky + Math.cos(hipAng + kneeBend) * shinLen;
      return { kx, ky, fx, fy };
    }
    if (!running) {
      const hipAng = phase > 0 ? 0.14 : -0.14;
      const kx = Math.sin(hipAng) * thighLen;
      const ky = -34 + Math.cos(hipAng) * thighLen;
      const fx = kx + Math.sin(hipAng * 0.4) * shinLen;
      const fy = ky + Math.cos(hipAng * 0.4) * shinLen;
      return { kx, ky, fx, fy };
    }
    const hipAng = Math.sin(phase) * 0.72;
    const liftBend = Math.max(0, -Math.cos(phase)) * 0.9 + 0.18;
    const kx = Math.sin(hipAng) * thighLen;
    const ky = -34 + Math.cos(hipAng) * thighLen;
    const shinAng = hipAng - liftBend;
    const fx = kx + Math.sin(shinAng) * shinLen;
    const fy = ky + Math.cos(shinAng) * shinLen;
    return { kx, ky, fx, fy };
  };

  const solveArm = (phase: number, isFront: boolean) => {
    if (bartenderSuit) {
      if (bartenderBusy) {
        const shake = Math.sin(t * 0.55 + (isFront ? 0 : Math.PI)) * 6;
        return isFront
          ? { ex: 9, ey: -54, hx: 14, hy: -64 + shake }
          : { ex: -8, ey: -54, hx: -4, hy: -62 - shake * 0.5 };
      }
      const wipe = Math.sin(t * 0.12) * 8;
      return isFront
        ? { ex: 8, ey: -50, hx: 12 + wipe, hy: -45 }
        : { ex: -7, ey: -50, hx: -11, hy: -43 };
    }
    if (isFront && drinkCup) {
      const lift = Math.max(0, Math.min(1, drinkCup.lift));
      const rest = { ex: 6, ey: -48, hx: 12, hy: -40 };
      const sip = { ex: 13, ey: -60, hx: 10, hy: -73 };
      return {
        ex: rest.ex + (sip.ex - rest.ex) * lift,
        ey: rest.ey + (sip.ey - rest.ey) * lift,
        hx: rest.hx + (sip.hx - rest.hx) * lift,
        hy: rest.hy + (sip.hy - rest.hy) * lift,
      };
    }
    if (seated) {
      return isFront
        ? { ex: 6, ey: -48, hx: 15, hy: -44 }
        : { ex: -4, ey: -48, hx: 4, hy: -44 };
    }
    if (jumping) {
      const shAng = isFront ? -0.85 : 0.65;
      const ex = (isFront ? 2 : -1) + Math.sin(shAng) * upperArm;
      const ey = -58 + Math.cos(shAng) * upperArm;
      const hx = ex + Math.sin(shAng + 0.7) * forearm;
      const hy = ey + Math.cos(shAng + 0.7) * forearm;
      return { ex, ey, hx, hy };
    }
    if (!running) {
      const shAng = isFront ? 0.24 : -0.18;
      const ex = (isFront ? 2 : -1) + Math.sin(shAng) * upperArm;
      const ey = -58 + Math.cos(shAng) * upperArm;
      const hx = ex + Math.sin(shAng + 0.35) * forearm;
      const hy = ey + Math.cos(shAng + 0.35) * forearm;
      return { ex, ey, hx, hy };
    }
    const shAng = Math.cos(phase) * 0.68;
    const ex = (isFront ? 2 : -1) + Math.sin(shAng) * upperArm;
    const ey = -58 + Math.cos(shAng) * upperArm;
    const elbowBend = 0.62 + Math.max(0, Math.sin(phase)) * 0.35;
    const hx = ex + Math.sin(shAng + elbowBend) * forearm;
    const hy = ey + Math.cos(shAng + elbowBend) * forearm;
    return { ex, ey, hx, hy };
  };

  // Back arm
  const backArm = solveArm(runPhase + Math.PI, false);
  drawJointedLimb(0, -58, backArm.ex, backArm.ey, backArm.hx, backArm.hy);

  // Back leg + shoe
  const backLeg = solveLeg(jumping ? -1 : running ? runPhase + Math.PI : -1);
  drawJointedLimb(0, -34, backLeg.kx, backLeg.ky, backLeg.fx, backLeg.fy);
  drawShoe(ctx, backLeg.fx, backLeg.fy, shoesId, overrideItem);

  // Front leg + shoe
  const frontLeg = solveLeg(jumping ? 1 : running ? runPhase : 1);
  drawJointedLimb(0, -34, frontLeg.kx, frontLeg.ky, frontLeg.fx, frontLeg.fy);
  drawShoe(ctx, frontLeg.fx, frontLeg.fy, shoesId, overrideItem);

  // Front arm + held item / drink cup / cocktail shaker
  const frontArm = solveArm(runPhase, true);
  drawJointedLimb(0, -58, frontArm.ex, frontArm.ey, frontArm.hx, frontArm.hy);
  if (bartenderSuit && bartenderBusy) {
    ctx.save();
    ctx.translate(frontArm.hx, frontArm.hy);
    ctx.rotate(Math.sin(t * 0.55) * 0.45);
    ctx.fillStyle = '#cbd5e1';
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(-5, -13, 10, 15, 3);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  } else if (drinkCup) {
    drawDrinkCup(ctx, frontArm.hx, frontArm.hy, drinkCup.id, drinkCup.lift);
  } else if (handsId && handsId !== 'none') {
    drawHandItem(ctx, frontArm.hx, frontArm.hy, handsId, overrideItem);
  }
}

function drawShoe(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  shoeId: string,
  overrideItem?: OverrideItemPreview,
) {
  if (!shoeId || shoeId === 'none') return;
  const slot = resolveSlot('shoes', shoeId, overrideItem);
  const col = slot.def?.color || '#ef4444';
  ctx.save();
  ctx.translate(x + slot.offsetX, y + slot.offsetY);
  if (slot.rotation) ctx.rotate((slot.rotation * Math.PI) / 180);
  ctx.scale((slot.flipX ? -1 : 1) * slot.scale * slot.scaleX, slot.scale * slot.scaleY);
  if (slot.imageUrl) {
    const img = getCachedImage(slot.imageUrl);
    if (img) {
      drawWarpedImage(ctx, img, -12, -12, 26, 22, slot.topScale, slot.bottomScale);
      ctx.restore();
      return;
    }
  }
  ctx.fillStyle = col;
  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(-5, -4, 15, 8, 3);
  ctx.fill();
  ctx.stroke();
  if (shoeId === 'rocket') {
    ctx.fillStyle = '#f97316';
    ctx.beginPath();
    ctx.arc(-6, 0, 3, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function drawHandItem(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  handId: string,
  overrideItem?: OverrideItemPreview,
) {
  const slot = resolveSlot('hands', handId, overrideItem);
  const col = slot.def?.color || '#22d3ee';
  ctx.save();
  ctx.translate(x + slot.offsetX, y + slot.offsetY);
  if (slot.rotation) ctx.rotate((slot.rotation * Math.PI) / 180);
  ctx.scale((slot.flipX ? -1 : 1) * slot.scale * slot.scaleX, slot.scale * slot.scaleY);
  if (slot.imageUrl) {
    const img = getCachedImage(slot.imageUrl);
    if (img) {
      drawWarpedImage(ctx, img, -18, -32, 38, 38, slot.topScale, slot.bottomScale);
      ctx.restore();
      return;
    }
  }
  if (handId === 'sword' || handId === 'magic' || handId === 'wand') {
    ctx.rotate(-0.45);
    ctx.fillStyle = '#78350f';
    ctx.fillRect(-3, -6, 6, 10);
    ctx.fillStyle = col;
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(-4, -6);
    ctx.lineTo(0, -44);
    ctx.lineTo(4, -6);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  } else if (handId === 'trophy') {
    ctx.fillStyle = '#facc15';
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.arc(4, -8, 7, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  } else if (handId === 'boxing') {
    ctx.fillStyle = '#dc2626';
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(2, 0, 8, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  } else {
    ctx.fillStyle = col;
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.roundRect(-2, -16, 10, 16, 4);
    ctx.fill();
    ctx.stroke();
  }
  ctx.restore();
}

function drawNeckAccessory(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  neckId: string,
  overrideItem?: OverrideItemPreview,
) {
  if (!neckId || neckId === 'none') return;
  const slot = resolveSlot('neck', neckId, overrideItem);
  const col = slot.def?.color || '#ef4444';
  ctx.save();
  ctx.translate(x + slot.offsetX, y + slot.offsetY);
  if (slot.rotation) ctx.rotate((slot.rotation * Math.PI) / 180);
  ctx.scale((slot.flipX ? -1 : 1) * slot.scale * slot.scaleX, slot.scale * slot.scaleY);
  if (slot.imageUrl) {
    const img = getCachedImage(slot.imageUrl);
    if (img) {
      drawWarpedImage(ctx, img, -15, -10, 30, 26, slot.topScale, slot.bottomScale);
      ctx.restore();
      return;
    }
  }
  ctx.fillStyle = col;
  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = 1.6;
  if (neckId === 'scarf') {
    ctx.beginPath();
    ctx.roundRect(-10, -3, 20, 6, 3);
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.roundRect(-14, 1, 7, 14, 3);
    ctx.fill();
    ctx.stroke();
  } else if (neckId === 'bowtie') {
    ctx.beginPath();
    ctx.moveTo(-9, -4);
    ctx.lineTo(9, 4);
    ctx.lineTo(9, -4);
    ctx.lineTo(-9, 4);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  } else if (neckId === 'medal' || neckId === 'chain') {
    ctx.beginPath();
    ctx.arc(2, 6, 5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  } else {
    ctx.beginPath();
    ctx.moveTo(-3, 0);
    ctx.lineTo(3, 0);
    ctx.lineTo(4, 14);
    ctx.lineTo(0, 18);
    ctx.lineTo(-4, 14);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }
  ctx.restore();
}

function drawFaceAccessories(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  eq: EquippedOutfit,
  overrideItem?: OverrideItemPreview,
) {
  // Eyes
  if (eq.eyes === 'none') {
    ctx.fillStyle = '#0f172a';
    ctx.beginPath();
    ctx.arc(cx - 4, cy - 2, 2.3, 0, Math.PI * 2);
    ctx.arc(cx + 5, cy - 2, 2.3, 0, Math.PI * 2);
    ctx.fill();
  } else {
    const slot = resolveSlot('eyes', eq.eyes, overrideItem);
    ctx.save();
    ctx.translate(cx + slot.offsetX, cy + slot.offsetY);
    if (slot.rotation) ctx.rotate((slot.rotation * Math.PI) / 180);
    ctx.scale((slot.flipX ? -1 : 1) * slot.scale * slot.scaleX, slot.scale * slot.scaleY);
    const img = slot.imageUrl ? getCachedImage(slot.imageUrl) : null;
    if (img) {
      drawWarpedImage(ctx, img, -14, -10, 28, 16, slot.topScale, slot.bottomScale);
    } else if (eq.eyes === 'sunglasses' || eq.eyes === 'cool' || eq.eyes === 'vr') {
      ctx.fillStyle = eq.eyes === 'vr' ? '#0ea5e9' : '#0f172a';
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.roundRect(-10, -6, 10, 7, 2);
      ctx.roundRect(1, -6, 10, 7, 2);
      ctx.fill();
      ctx.stroke();
    } else if (eq.eyes === 'ninja') {
      ctx.fillStyle = '#312e81';
      ctx.fillRect(-15, -7, 30, 8);
      ctx.fillStyle = '#38bdf8';
      ctx.fillRect(-6, -5, 5, 4);
      ctx.fillRect(3, -5, 5, 4);
    } else if (eq.eyes === 'laser') {
      ctx.fillStyle = '#ef4444';
      ctx.fillRect(-12, -5, 24, 5);
    } else {
      ctx.fillStyle = slot.def?.color || '#3b82f6';
      ctx.beginPath();
      ctx.arc(-4, -2, 3, 0, Math.PI * 2);
      ctx.arc(5, -2, 3, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  // Mouth
  if (eq.mouth !== 'none') {
    const slot = resolveSlot('mouth', eq.mouth, overrideItem);
    ctx.save();
    ctx.translate(cx + slot.offsetX, cy + slot.offsetY);
    if (slot.rotation) ctx.rotate((slot.rotation * Math.PI) / 180);
    ctx.scale((slot.flipX ? -1 : 1) * slot.scale * slot.scaleX, slot.scale * slot.scaleY);
    const img = slot.imageUrl ? getCachedImage(slot.imageUrl) : null;
    if (img) {
      drawWarpedImage(ctx, img, -12, -1, 24, 16, slot.topScale, slot.bottomScale);
    } else if (eq.mouth === 'mask') {
      ctx.fillStyle = '#312e81';
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.roundRect(-12, 2, 24, 12, 4);
      ctx.fill();
      ctx.stroke();
    } else if (eq.mouth === 'smile' || eq.mouth === 'teeth') {
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(1, 4, 5, 0.1 * Math.PI, 0.9 * Math.PI);
      ctx.stroke();
    } else {
      ctx.fillStyle = slot.def?.color || '#ef4444';
      ctx.beginPath();
      ctx.roundRect(-5, 4, 11, 5, 2);
      ctx.fill();
    }
    ctx.restore();
  }
}

function drawHeadAccessory(
  ctx: CanvasRenderingContext2D,
  cx: number,
  topY: number,
  headId: string,
  overrideItem?: OverrideItemPreview,
) {
  if (!headId || headId === 'none') return;
  const slot = resolveSlot('head', headId, overrideItem);
  const col = slot.def?.color || '#2563eb';
  ctx.save();
  ctx.translate(cx + slot.offsetX, topY + slot.offsetY);
  if (slot.rotation) ctx.rotate((slot.rotation * Math.PI) / 180);
  ctx.scale((slot.flipX ? -1 : 1) * slot.scale * slot.scaleX, slot.scale * slot.scaleY);

  if (slot.imageUrl) {
    const img = getCachedImage(slot.imageUrl);
    if (img) {
      drawWarpedImage(ctx, img, -20, -24, 40, 32, slot.topScale, slot.bottomScale);
      ctx.restore();
      return;
    }
  }

  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = 2;

  if (headId === 'crown') {
    ctx.fillStyle = '#facc15';
    ctx.beginPath();
    ctx.moveTo(-13, 2);
    ctx.lineTo(-15, -12);
    ctx.lineTo(-6, -4);
    ctx.lineTo(0, -15);
    ctx.lineTo(6, -4);
    ctx.lineTo(15, -12);
    ctx.lineTo(13, 2);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  } else if (headId === 'halo') {
    ctx.strokeStyle = '#fde047';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.ellipse(0, -10, 14, 4.5, 0, 0, Math.PI * 2);
    ctx.stroke();
  } else if (headId === 'spiky_hair') {
    ctx.fillStyle = '#18181b';
    ctx.beginPath();
    ctx.moveTo(-16, 4);
    ctx.lineTo(-14, -14);
    ctx.lineTo(-5, -6);
    ctx.lineTo(0, -19);
    ctx.lineTo(7, -7);
    ctx.lineTo(16, -15);
    ctx.lineTo(14, 4);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  } else if (headId === 'wizard' || headId === 'party' || headId === 'santa' || headId === 'paper_hat') {
    ctx.fillStyle = col;
    ctx.beginPath();
    ctx.moveTo(-16, 2);
    ctx.lineTo(0, -22);
    ctx.lineTo(16, 2);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  } else if (headId === 'cap') {
    ctx.fillStyle = col;
    ctx.beginPath();
    ctx.arc(0, 2, 15, Math.PI, 0);
    ctx.fill();
    ctx.stroke();
    ctx.fillRect(2, -1, 18, 4);
  } else {
    ctx.fillStyle = col;
    ctx.beginPath();
    ctx.roundRect(-14, -12, 28, 14, 5);
    ctx.fill();
    ctx.stroke();
  }
  ctx.restore();
}

function drawWings(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  wingsId: string,
  t: number,
  overrideItem?: OverrideItemPreview,
) {
  const slot = resolveSlot('wings', wingsId, overrideItem);
  const col = slot.def?.color || '#ffffff';
  const acc = slot.def?.accent || '#38bdf8';
  const flap = Math.sin(t * 0.2) * 0.14;

  ctx.save();
  ctx.translate(x + slot.offsetX, y + slot.offsetY);
  ctx.scale((slot.flipX ? -1 : 1) * slot.scale * slot.scaleX, slot.scale * slot.scaleY);
  ctx.rotate(flap + ((slot.rotation || 0) * Math.PI) / 180);

  if (slot.imageUrl) {
    const img = getCachedImage(slot.imageUrl);
    if (img) {
      drawWarpedImage(ctx, img, -50, -28, 56, 48, slot.topScale, slot.bottomScale);
      ctx.restore();
      return;
    }
  }

  ctx.fillStyle = col;
  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = 2;

  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.quadraticCurveTo(-36, -34, -46, -12);
  ctx.quadraticCurveTo(-34, 4, -40, 14);
  ctx.quadraticCurveTo(-18, 18, 0, 8);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = acc;
  ctx.globalAlpha = 0.7;
  ctx.beginPath();
  ctx.ellipse(-26, -8, 10, 4, -0.3, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

export function drawDogCompanion(
  ctx: CanvasRenderingContext2D,
  x: number,
  groundY: number,
  dogId: string,
  s: number,
  t: number,
  running?: boolean,
  jumping?: boolean,
  flying?: boolean,
) {
  const def = DOGS.find(d => d.id === dogId);
  if (!def || dogId === 'none') return;
  const active = Boolean(running || jumping || flying);
  const hop = flying
    ? Math.sin(t * 0.25) * 6 - 10
    : jumping
      ? -10 + Math.sin(t * 0.4) * 3
      : running
        ? Math.abs(Math.sin(t * 0.34)) * -8.5
        : Math.max(0, Math.sin(t * 0.14) - 0.8) * -10 + Math.sin(t * 0.1) * 1.5;

  // Ground shadow under dog
  ctx.save();
  const shadowScale = Math.max(0.55, 1 + hop * 0.02);
  ctx.fillStyle = 'rgba(0,0,0,0.22)';
  ctx.beginPath();
  ctx.ellipse(x, groundY + 3 * s, 16 * s * shadowScale, 3.8 * s * shadowScale, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  ctx.save();
  ctx.translate(x, groundY + hop * s);
  ctx.scale(s, s);
  if (running) ctx.rotate(Math.sin(t * 0.34) * 0.09);
  else if (flying) ctx.rotate(-0.1 + Math.sin(t * 0.22) * 0.08);
  else ctx.rotate(Math.sin(t * 0.1) * 0.03);

  // Back legs (darker)
  const stride = active ? Math.sin(t * 0.42) * 5.5 : 0;
  ctx.fillStyle = def.accent;
  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.roundRect(-13 - stride, -11, 5.2, 11, 2.5);
  ctx.roundRect(3 + stride, -11, 5.2, 11, 2.5);
  ctx.fill();
  ctx.stroke();

  // Animated tail wag
  ctx.save();
  ctx.translate(-15, -20);
  ctx.rotate(-0.55 + Math.sin(t * (active ? 0.82 : 0.36)) * (active ? 0.62 : 0.42));
  ctx.fillStyle = def.accent;
  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.roundRect(-10, -3.2, 12, 5.6, 3);
  ctx.fill();
  ctx.stroke();
  ctx.restore();

  // Body
  ctx.fillStyle = def.color;
  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.roundRect(-16, -24, 28, 16, 7.5);
  ctx.fill();
  ctx.stroke();

  // Front legs
  ctx.fillStyle = def.color;
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.roundRect(-11 + stride, -10.5, 5.4, 10.8, 2.5);
  ctx.roundRect(5 - stride, -10.5, 5.4, 10.8, 2.5);
  ctx.fill();
  ctx.stroke();

  // Collar + golden tag
  ctx.fillStyle = '#b91c1c';
  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.roundRect(6, -23.5, 8.5, 13, 3);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#facc15';
  ctx.beginPath();
  ctx.arc(13.5, -14.5, 2.6, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Head
  ctx.fillStyle = def.color;
  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = 2.1;
  ctx.beginPath();
  ctx.arc(14, -25, 10.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Back ear + front floppy ear
  ctx.fillStyle = def.accent;
  ctx.beginPath();
  ctx.ellipse(19, -32, 3.4, 6.2, 0.35 + Math.sin(t * 0.32) * 0.16, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.beginPath();
  ctx.ellipse(8.5, -31.5, 4.2, 7.6, -0.35 - Math.sin(t * (active ? 0.55 : 0.28)) * 0.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Happy panting tongue when active
  if (active || Math.sin(t * 0.08) > 0.2) {
    ctx.fillStyle = '#fb7185';
    ctx.beginPath();
    ctx.ellipse(21.5, -18.2, 2.8, 3.6 + Math.sin(t * 0.5) * 0.8, 0.35, 0, Math.PI * 2);
    ctx.fill();
  }

  // Eye with glint + nose
  ctx.fillStyle = '#0f172a';
  ctx.beginPath();
  ctx.arc(17, -26.5, 2, 0, Math.PI * 2);
  ctx.arc(23.5, -23, 2.3, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(17.6, -27.2, 0.7, 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();
}

export function drawItemGlyph(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  category: OutfitCategory,
  itemId: string,
) {
  ctx.clearRect(0, 0, w, h);
  const def = getItemDef(category, itemId);
  const off = getItemOffset(category, itemId);
  const imgUrl = off.imageUrl || def?.imageUrl;
  if (imgUrl) {
    const img = getCachedImage(imgUrl);
    if (img) {
      const pad = 4;
      ctx.drawImage(img, pad, pad, w - pad * 2, h - pad * 2);
      return;
    }
  }

  ctx.save();
  ctx.translate(w / 2, h / 2);
  const sc = Math.min(w, h) / 48;
  ctx.scale(sc, sc);

  const neutralOverride: OverrideItemPreview = {
    category,
    id: itemId,
    offsetX: 0,
    offsetY: 0,
    scale: 1,
    scaleX: 1,
    scaleY: 1,
    topScale: 1,
    bottomScale: 1,
    flipX: false,
    imageUrl: imgUrl,
  };

  if (category === 'head') {
    drawHeadAccessory(ctx, 0, 8, itemId, neutralOverride);
  } else if (category === 'eyes') {
    drawFaceAccessories(
      ctx,
      0,
      2,
      {
        head: 'none',
        eyes: itemId,
        mouth: 'none',
        neck: 'none',
        hands: 'none',
        shoes: 'none',
        wings: 'none',
      },
      neutralOverride,
    );
  } else if (category === 'mouth') {
    drawFaceAccessories(
      ctx,
      0,
      -4,
      {
        head: 'none',
        eyes: 'none',
        mouth: itemId,
        neck: 'none',
        hands: 'none',
        shoes: 'none',
        wings: 'none',
      },
      neutralOverride,
    );
  } else if (category === 'neck') {
    drawNeckAccessory(ctx, 0, -6, itemId, neutralOverride);
  } else if (category === 'hands') {
    ctx.translate(-2, 14);
    drawHandItem(ctx, 0, 0, itemId, neutralOverride);
  } else if (category === 'shoes') {
    drawShoe(ctx, -2, 2, itemId, neutralOverride);
  } else if (category === 'wings') {
    ctx.translate(18, 2);
    ctx.scale(0.85, 0.85);
    drawWings(ctx, 0, 0, itemId, 0, neutralOverride);
  }
  ctx.restore();
}
