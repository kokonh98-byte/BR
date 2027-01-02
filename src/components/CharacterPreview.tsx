import { useEffect, useRef, useState } from 'react';
import { getItemDef, getItemOffset, getSkinDef, subscribeCatalog } from '../data/catalog';
import type { CustomSkinColors, EquippedOutfit, OutfitCategory } from '../types/game';
import { resolveServerUrl } from '../utils/api';
import { subscribeAssetLoaded } from '../utils/assetCache';
import { drawItemGlyph, drawRunnerCharacter, type OverrideItemPreview } from '../utils/drawCharacter';

interface CharacterPreviewProps {
  skinId: string;
  equipped: EquippedOutfit;
  dogId?: string;
  width?: number;
  height?: number;
  scale?: number;
  panX?: number;
  panY?: number;
  animated?: boolean;
  running?: boolean;
  overrideItem?: OverrideItemPreview;
  customColors?: CustomSkinColors;
  className?: string;
  onClick?: () => void;
}

export function CharacterPreview({
  skinId,
  equipped,
  dogId,
  width = 180,
  height = 200,
  scale = 1.35,
  panX = 0,
  panY = 0,
  animated = true,
  running = false,
  overrideItem,
  customColors,
  className = '',
  onClick,
}: CharacterPreviewProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [catTick, setCatTick] = useState(0);

  useEffect(() => {
    const unsubCat = subscribeCatalog(() => setCatTick(v => v + 1));
    const unsubAsset = subscribeAssetLoaded(() => setCatTick(v => v + 1));
    return () => {
      unsubCat();
      unsubAsset();
    };
  }, []);

  useEffect(() => {
    const cv = canvasRef.current;
    if (!cv) return;
    const ctx = cv.getContext('2d');
    if (!ctx) return;

    let raf = 0;
    let tick = 0;
    let lastDrawMs = 0;

    const render = (now: number) => {
      if (animated && lastDrawMs > 0 && now - lastDrawMs < 32) {
        raf = requestAnimationFrame(render);
        return;
      }
      const deltaTicks = lastDrawMs > 0 ? Math.min(3, (now - lastDrawMs) / 16.6667) : 1;
      lastDrawMs = now;
      tick += deltaTicks;
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      const targetW = Math.round(width * dpr);
      const targetH = Math.round(height * dpr);
      if (cv.width !== targetW || cv.height !== targetH) {
        cv.width = targetW;
        cv.height = targetH;
      }
      ctx.save();
      ctx.scale(dpr, dpr);
      ctx.clearRect(0, 0, width, height);
      drawRunnerCharacter(ctx, width * 0.56 + panX, height * 0.86 + panY, {
        skinId,
        equipped,
        dogId,
        scale,
        animTime: tick,
        running,
        overrideItem,
        customColors,
      });
      ctx.restore();

      if (animated) {
        raf = requestAnimationFrame(render);
      }
    };

    render(performance.now());
    return () => {
      if (raf) cancelAnimationFrame(raf);
    };
  }, [skinId, equipped, dogId, width, height, scale, panX, panY, animated, running, overrideItem, customColors, catTick]);

  return (
    <canvas
      ref={canvasRef}
      onClick={onClick}
      style={{ width, height }}
      className={className}
    />
  );
}

interface ItemThumbProps {
  category: OutfitCategory;
  itemId: string;
  size?: number;
}

export function ItemThumb({ category, itemId, size = 38 }: ItemThumbProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [catTick, setCatTick] = useState(0);

  useEffect(() => {
    const unsubCat = subscribeCatalog(() => setCatTick(v => v + 1));
    const unsubAsset = subscribeAssetLoaded(() => setCatTick(v => v + 1));
    return () => {
      unsubCat();
      unsubAsset();
    };
  }, []);

  const def = getItemDef(category, itemId);
  const off = getItemOffset(category, itemId);
  const rawImgUrl = off.imageUrl || def?.imageUrl;
  const imgUrl = rawImgUrl ? resolveServerUrl(rawImgUrl) : '';


  useEffect(() => {
    if (imgUrl) return;
    const cv = canvasRef.current;
    if (!cv) return;
    const ctx = cv.getContext('2d');
    if (!ctx) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    cv.width = size * dpr;
    cv.height = size * dpr;
    ctx.save();
    ctx.scale(dpr, dpr);
    drawItemGlyph(ctx, size, size, category, itemId);
    ctx.restore();
  }, [category, itemId, size, imgUrl, catTick]);

  if (imgUrl) {
    return (
      <img
        src={resolveServerUrl(imgUrl)}
        alt={def?.name || itemId}
        crossOrigin="anonymous"
        decoding="async"
        referrerPolicy="no-referrer"
        style={{ width: size, height: size }}
        className="object-contain rounded pointer-events-none"
      />
    );
  }

  return <canvas ref={canvasRef} style={{ width: size, height: size }} className="pointer-events-none" />;
}

interface SkinThumbProps {
  skinId: string;
  size?: number;
}

export function SkinThumb({ skinId, size = 48 }: SkinThumbProps) {
  const [, setCatTick] = useState(0);
  useEffect(() => {
    return subscribeCatalog(() => setCatTick(v => v + 1));
  }, []);

  const skin = getSkinDef(skinId);
  const rawThumbUrl = skin.shopImageUrl || skin.imageUrl;
  const thumbUrl = rawThumbUrl ? resolveServerUrl(rawThumbUrl) : '';

  if (thumbUrl) {
    return (
      <img
        src={resolveServerUrl(thumbUrl)}
        alt={skin.name}
        crossOrigin="anonymous"
        decoding="async"
        referrerPolicy="no-referrer"
        style={{ width: size, height: size }}
        className="rounded-lg object-cover pointer-events-none"
      />
    );
  }
  if (skin.kind === 'stickman') {
    return (
      <div
        style={{ width: size, height: size }}
        className="rounded-lg bg-slate-100 border border-slate-300 flex items-center justify-center pointer-events-none"
      >
        <svg viewBox="0 0 40 48" className="w-4/5 h-4/5">
          <circle cx="20" cy="11" r="6" fill={skin.color} stroke="#0f172a" strokeWidth="2.5" />
          <line x1="20" y1="17" x2="20" y2="31" stroke="#0f172a" strokeWidth="5.5" strokeLinecap="round" />
          <line x1="20" y1="17" x2="20" y2="31" stroke={skin.color} strokeWidth="3" strokeLinecap="round" />
          <line x1="20" y1="21" x2="11" y2="28" stroke="#0f172a" strokeWidth="4.5" strokeLinecap="round" />
          <line x1="20" y1="21" x2="29" y2="28" stroke="#0f172a" strokeWidth="4.5" strokeLinecap="round" />
          <line x1="20" y1="31" x2="13" y2="43" stroke="#0f172a" strokeWidth="4.5" strokeLinecap="round" />
          <line x1="20" y1="31" x2="27" y2="43" stroke="#0f172a" strokeWidth="4.5" strokeLinecap="round" />
        </svg>
      </div>
    );
  }
  return (
    <div
      style={{
        width: size,
        height: size,
        background:
          skin.id === 'rainbow'
            ? 'linear-gradient(135deg, #ef4444, #eab308, #22c55e, #3b82f6, #a855f7)'
            : skin.color,
      }}
      className="rounded-lg border-2 border-slate-800 shadow-inner flex items-center justify-center text-xs font-bold pointer-events-none"
    >
      {skin.id === 'hardcore' && <span className="text-red-500 text-lg">☠</span>}
      {skin.id === 'lol' && <span className="text-slate-900 font-display text-xs">LOL</span>}
      {skin.id === 'infinity' && <span className="text-white text-lg">∞</span>}
      {skin.id === 'radioactive' && <span className="text-slate-900 text-lg">☢</span>}
    </div>
  );
}
