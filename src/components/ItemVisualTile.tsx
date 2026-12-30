import { useEffect, useState } from 'react';
import {
  DOGS,
  MYSTERY_PACK_IMAGE_URL,
  getBgDef,
  getItemDef,
  getMysteryPackDef,
  getSkinDef,
  subscribeCatalog,
} from '../data/catalog';
import type { OutfitCategory, Rarity, TradeItemRef } from '../types/game';
import { resolveServerUrl } from '../utils/api';
import { getRarityMeta } from '../utils/rarity';
import { ItemThumb, SkinThumb } from './CharacterPreview';

export function resolveTradeItemRarity(item: TradeItemRef): Rarity {
  if (item.kind === 'pack') {
    const cat = getMysteryPackDef(item.id).category;
    if (cat === 'ultra') return 'legendary';
    if (cat === 'event') return 'event';
    if (cat === 'rare') return 'rare';
    if (cat === 'prem') return 'epic';
    return 'normal';
  }
  if (item.kind === 'skin') return getSkinDef(item.id).rarity || 'normal';
  if (item.kind === 'bg') return getBgDef(item.id).rarity || 'normal';
  if (item.kind === 'dog') {
    const dog = DOGS.find(d => d.id === item.id) as { rarity?: Rarity; currency?: string } | undefined;
    return dog?.rarity || (dog?.currency === 'blue' ? 'rare' : 'normal');
  }
  return getItemDef(item.kind as OutfitCategory, item.id)?.rarity || 'normal';
}

interface ItemVisualTileProps {
  item: TradeItemRef;
  qty?: number;
  selected?: boolean;
  onClick?: () => void;
  showLabel?: boolean;
  size?: 'sm' | 'md';
  title?: string;
}

/**
 * Shared Inventory-grade visual item tile (matching InventoryScreen 48x48px rarity tiles)
 * used across Wager stakes, CoinFlip stakes, Mini-Games felt pots, and Show Item modal.
 */
export function ItemVisualTile({
  item,
  qty,
  selected = false,
  onClick,
  showLabel = false,
  size = 'md',
  title,
}: ItemVisualTileProps) {
  const [, setTick] = useState(0);
  useEffect(() => subscribeCatalog(() => setTick(v => v + 1)), []);

  const rarity = resolveTradeItemRarity(item);
  const meta = getRarityMeta(rarity);
  const thumbSize = size === 'sm' ? 30 : 36;
  const boxDim = size === 'sm' ? 'w-10 h-10 rounded-xl' : 'w-12 h-12 rounded-2xl';
  const ringCls = selected ? 'ring-2 ring-white scale-105' : '';
  const frameCls = `${meta.borderClass} ${meta.bgClass} ${meta.glowClass} ${meta.shineClass} ${ringCls}`;


  
  const renderArtwork = () => {
        if (item.kind === 'pack') {
      const rawSrc = pack.imageUrl || MYSTERY_PACK_IMAGE_URL;
const src = rawSrc ? resolveServerUrl(rawSrc) : undefined;

      return (
        <img
          src={rawPackUrl ? resolveServerUrl(rawPackUrl) : undefined}
          alt={item.name || pack.name || 'Mystery Pack'}
          crossOrigin="anonymous"
          decoding="async"
          referrerPolicy="no-referrer"
          className="w-full h-full object-cover pointer-events-none"
        />
      );
    }

    if (item.kind === 'skin') {
      return <SkinThumb skinId={item.id} size={thumbSize} />;
    }
    if (item.kind === 'bg') {
      const bg = getBgDef(item.id);
      return (
        <div
          className="relative w-full h-full flex items-end justify-center overflow-hidden rounded-xl"
          style={
            bg.imageUrl
              ? undefined
              : {
                  background: `linear-gradient(180deg, ${bg.skyTop}, ${bg.skyBottom} 68%, ${bg.hillFront} 70%)`,
                }
          }
        >
                    {bg.imageUrl && (
            <img
              src={resolveServerUrl(bg.imageUrl)}
              alt={bg.name}
              crossOrigin="anonymous"
              decoding="async"
              referrerPolicy="no-referrer"
              className="absolute inset-0 w-full h-full object-cover pointer-events-none"
            />
          )}

          <span className="relative z-10 text-[8px] font-bold text-white bg-black/65 px-1 truncate w-full text-center">
            {bg.name}
          </span>
        </div>
      );
    }
    if (item.kind === 'dog') {
      const dog = DOGS.find(d => d.id === item.id) as { name: string; imageUrl?: string } | undefined;
      if (dog?.imageUrl) {
        return (
          <img
            src={resolveServerUrl(dog.imageUrl)}
            alt={dog.name}
            crossOrigin="anonymous"
            decoding="async"
            referrerPolicy="no-referrer"
            style={{ width: thumbSize, height: thumbSize }}
            className="object-contain rounded pointer-events-none"
          />
        );
      }
      return <span className="text-xl leading-none">🐾</span>;
    }

    return <ItemThumb category={item.kind as OutfitCategory} itemId={item.id} size={thumbSize} />;
  };

  const innerTile = (
    <div
      className={`relative ${boxDim} border-2 flex items-center justify-center shrink-0 overflow-hidden transition-transform ${frameCls}`}
      title={title || `${item.name}${qty && qty > 1 ? ` ×${qty}` : ''} · ${meta.label}`}
    >
      {renderArtwork()}
      {qty !== undefined && qty > 1 && (
        <span className="absolute bottom-0 right-0 px-1 bg-black/85 text-amber-300 font-num text-[9px] font-extrabold rounded-tl leading-tight z-10">
          ×{qty}
        </span>
      )}
    </div>
  );

  if (onClick) {
    return (
      <button
        type="button"
        onClick={onClick}
        className={`group flex ${
          showLabel ? 'flex-col items-center gap-1 p-1.5 rounded-2xl bg-slate-900/75 hover:bg-slate-800/90 border border-white/10 w-[78px]' : 'inline-flex'
        } cursor-pointer transition-transform hover:scale-105`}
      >
        {innerTile}
        {showLabel && (
          <span className="text-[10px] font-bold text-slate-100 truncate w-full text-center leading-tight">
            {item.name}
          </span>
        )}
      </button>
    );
  }

  if (showLabel) {
    return (
      <div className="inline-flex flex-col items-center gap-1 w-[72px]">
        {innerTile}
        <span className="text-[10px] font-bold text-slate-200 truncate w-full text-center leading-tight">
          {item.name}
        </span>
      </div>
    );
  }

  return innerTile;
}
