import { DOGS, getItemDef, getSkinDef } from '../data/catalog';
import type { OutfitCategory, UserProfile } from '../types/game';
import { resolveServerUrl } from './api';
import { drawRunnerCharacter } from './drawCharacter';

export const GAME_PUBLIC_URL = 'https://kokonh98-byte.github.io/BR/';

const CATEGORIES: OutfitCategory[] = ['head', 'eyes', 'mouth', 'neck', 'hands', 'shoes', 'wings'];

function preloadImageCors(rawUrl?: string): Promise<void> {
  if (!rawUrl || typeof window === 'undefined') return Promise.resolve();
  const url = resolveServerUrl(rawUrl);
  if (!url) return Promise.resolve();
  return new Promise(resolve => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.referrerPolicy = 'no-referrer';
    const done = () => resolve();
    img.onload = done;
    img.onerror = done;
    window.setTimeout(done, 4500);
    img.src = url;
  });
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

export interface GeneratedShareCard {
  dataUrl: string;
  blob: Blob | null;
  fileName: string;
  shareUrl: string;
  quote: string;
}

export async function generateCharacterShareCard(user: UserProfile): Promise<GeneratedShareCard> {
  const skinDef = getSkinDef(user.skin);
  const urlsToPreload: Array<string | undefined> = [skinDef.imageUrl, skinDef.shopImageUrl];
  const equippedLines: Array<{ label: string; name: string }> = [];

  for (const cat of CATEGORIES) {
    const id = user.equipped?.[cat];
    if (!id || id === 'none') continue;
    const def = getItemDef(cat, id);
    if (def) {
      urlsToPreload.push(def.imageUrl);
      equippedLines.push({ label: cat.toUpperCase(), name: def.name });
    }
  }

  const petId = user.dog?.equipped;
  const petDef = petId && petId !== 'none' ? DOGS.find(d => d.id === petId) : null;
  if (petDef) {
    equippedLines.push({ label: 'PET', name: petDef.name });
  }

  await Promise.all(urlsToPreload.map(preloadImageCors));

  const W = 1200;
  const H = 630;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Could not initialize canvas renderer');
  }

  // Deep arcade gradient background
  const bgGrad = ctx.createLinearGradient(0, 0, W, H);
  bgGrad.addColorStop(0, '#0f172a');
  bgGrad.addColorStop(0.5, '#1e293b');
  bgGrad.addColorStop(1, '#0c4a6e');
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, W, H);

  // Subtle glow circles
  const glow1 = ctx.createRadialGradient(340, 320, 20, 340, 320, 320);
  glow1.addColorStop(0, 'rgba(56, 189, 248, 0.34)');
  glow1.addColorStop(1, 'rgba(56, 189, 248, 0)');
  ctx.fillStyle = glow1;
  ctx.fillRect(0, 0, W, H);

  const glow2 = ctx.createRadialGradient(960, 140, 10, 960, 140, 280);
  glow2.addColorStop(0, 'rgba(251, 191, 36, 0.25)');
  glow2.addColorStop(1, 'rgba(251, 191, 36, 0)');
  ctx.fillStyle = glow2;
  ctx.fillRect(0, 0, W, H);

  // Outer card frame
  drawRoundedRect(ctx, 28, 28, W - 56, H - 56, 36);
  ctx.lineWidth = 5;
  ctx.strokeStyle = 'rgba(56, 189, 248, 0.55)';
  ctx.stroke();

  // Left character showcase pedestal
  drawRoundedRect(ctx, 68, 76, 480, 478, 30);
  ctx.fillStyle = 'rgba(2, 6, 23, 0.62)';
  ctx.fill();
  ctx.lineWidth = 3;
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
  ctx.stroke();

  // Floor spotlight ellipse
  ctx.save();
  ctx.fillStyle = 'rgba(56, 189, 248, 0.22)';
  ctx.beginPath();
  ctx.ellipse(308, 466, 128, 24, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Draw the player's stickman character
  drawRunnerCharacter(ctx, 308, 456, {
    skinId: user.skin,
    equipped: user.equipped,
    dogId: petId && petId !== 'none' ? petId : undefined,
    customColors: user.customColors,
    scale: 2.85,
    animTime: 0.4,
    running: false,
  });

  // Right column — Branding & Player Info
  ctx.textBaseline = 'top';

  // Game Branding
  ctx.font = '900 44px system-ui, -apple-system, sans-serif';
  ctx.fillStyle = '#ffffff';
  ctx.fillText('BALL', 598, 84);
  const ballWidth = ctx.measureText('BALL ').width;
  ctx.fillStyle = '#fbbf24';
  ctx.fillText('RUN', 598 + ballWidth, 84);

  // Subtle badge
  drawRoundedRect(ctx, 598, 146, 224, 34, 17);
  ctx.fillStyle = 'rgba(56, 189, 248, 0.18)';
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = 'rgba(56, 189, 248, 0.55)';
  ctx.stroke();
  ctx.font = '700 15px system-ui, -apple-system, sans-serif';
  ctx.fillStyle = '#7dd3fc';
  ctx.fillText('CHARACTER SHOWCASE', 618, 155);

  // Player Name + Crew Tag
  ctx.font = '900 58px system-ui, -apple-system, sans-serif';
  ctx.fillStyle = '#ffffff';
  const nameLine = user.crewTag ? `[${user.crewTag}] ${user.username}` : user.username;
  ctx.fillText(nameLine.slice(0, 20), 598, 204);

  // Level / Skin / Best line
  ctx.font = '700 24px system-ui, -apple-system, sans-serif';
  ctx.fillStyle = '#fbbf24';
  ctx.fillText(`Lv.${user.level || 1}  ·  ${skinDef.name}`, 598, 280);

  // Equipped items panel
  drawRoundedRect(ctx, 598, 330, 528, 166, 22);
  ctx.fillStyle = 'rgba(2, 6, 23, 0.58)';
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.12)';
  ctx.stroke();

  ctx.font = '800 15px system-ui, -apple-system, sans-serif';
  ctx.fillStyle = '#94a3b8';
  ctx.fillText('EQUIPPED LOADOUT', 624, 348);

  if (equippedLines.length === 0) {
    ctx.font = '600 22px system-ui, -apple-system, sans-serif';
    ctx.fillStyle = '#cbd5e1';
    ctx.fillText('Classic Stickman Setup', 624, 404);
  } else {
    const visible = equippedLines.slice(0, 6);
    visible.forEach((item, idx) => {
      const col = idx % 2;
      const row = Math.floor(idx / 2);
      const x = 624 + col * 246;
      const y = 382 + row * 34;
      ctx.font = '800 13px system-ui, -apple-system, sans-serif';
      ctx.fillStyle = '#38bdf8';
      ctx.fillText(`${item.label}:`, x, y + 4);
      const lw = ctx.measureText(`${item.label}: `).width;
      ctx.font = '700 16px system-ui, -apple-system, sans-serif';
      ctx.fillStyle = '#f8fafc';
      ctx.fillText(item.name.slice(0, 18), x + lw, y + 2);
    });
  }

  // Footer link CTA
  ctx.font = '700 20px system-ui, -apple-system, sans-serif';
  ctx.fillStyle = '#7dd3fc';
  ctx.fillText(`Play free at ${GAME_PUBLIC_URL}`, 598, 526);

  const safeName = user.username.replace(/[^a-zA-Z0-9_-]/g, '') || 'player';
  const fileName = `ballrun-${safeName}.png`;
  const shareUrl = user.referralCode
    ? `${GAME_PUBLIC_URL}?ref=${encodeURIComponent(user.referralCode)}`
    : GAME_PUBLIC_URL;
  const quote = `Check out my ${skinDef.name} stickman in Ball Run (${user.username} · Lv.${user.level})! Come race with me: ${shareUrl}`;

  let dataUrl = '';
  let blob: Blob | null = null;
  try {
    dataUrl = canvas.toDataURL('image/png');
    blob = await new Promise<Blob | null>(resolve => canvas.toBlob(b => resolve(b), 'image/png'));
  } catch {
    throw new Error('Could not export card image due to cross-origin asset restriction.');
  }

  return { dataUrl, blob, fileName, shareUrl, quote };
}
