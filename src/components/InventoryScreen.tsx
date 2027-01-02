import { useEffect, useRef, useState } from 'react';
import { Check, Copy, Download, Share2, ShoppingBag, Trash2, X } from 'lucide-react';
import {
  DOGS,
  MYSTERY_PACK_IMAGE_URL,
  POWERUP_INFO,
  getEffectiveBgs,
  getEffectiveItems,
  getEffectiveSkins,
  getItemCount,
  getEquippedBonuses,
  getPackCategoryColor,
  getSkinDef,
  getUserOwnedMysteryPacks,
  subscribeCatalog,
} from '../data/catalog';
import type { OutfitCategory, PowerUpKey, Rarity, UserProfile } from '../types/game';
import { apiFetch, resolveServerUrl } from '../utils/api';
import { drawScenery } from '../utils/drawScenery';
import { getRarityMeta } from '../utils/rarity';
import { generateCharacterShareCard, type GeneratedShareCard } from '../utils/shareCharacterCard';
import { sound } from '../utils/sound';
import { CharacterPreview, ItemThumb, SkinThumb } from './CharacterPreview';
import { ParticleTrailPreview } from './ParticleEffects';
import { getItemTrailColors } from '../data/titlesAndVictory';

interface InventoryScreenProps {
  user: UserProfile;
  token: string;
  onUserUpdate: (u: UserProfile) => void;
  onClose: () => void;
  onOpenShop: () => void;
  onOpenPacks: () => void;
}

const CATEGORIES: OutfitCategory[] = ['head', 'eyes', 'mouth', 'neck', 'hands', 'shoes', 'wings'];
const POWERUP_KEYS: PowerUpKey[] = ['rocket', 'speed', 'shield', 'dash', 'magnet', 'doubleCoins'];

function rarityTileClass(rarity: Rarity, active: boolean): string {
  const meta = getRarityMeta(rarity);
  const base = `${meta.borderClass} ${meta.bgClass} ${meta.glowClass} ${meta.shineClass}`;
  return active ? `${base} ring-2 ring-white scale-105` : base;
}

export function InventoryScreen({
  user,
  token,
  onUserUpdate,
  onClose,
  onOpenShop,
  onOpenPacks,
}: InventoryScreenProps) {
  const bgRef = useRef<HTMLCanvasElement | null>(null);
  const [toast, setToast] = useState('');
  const [recycleOpen, setRecycleOpen] = useState(false);
  const [hoveredKey, setHoveredKey] = useState<string | null>(null);
  const [catRev, setCatRev] = useState(0);
  const [shareCard, setShareCard] = useState<GeneratedShareCard | null>(null);
  const [shareBusy, setShareBusy] = useState(false);
  const [shareModalOpen, setShareModalOpen] = useState(false);
  const [copiedShareLink, setCopiedShareLink] = useState(false);

  useEffect(() => {
    return subscribeCatalog(() => setCatRev(v => v + 1));
  }, []);

  useEffect(() => {
    const cv = bgRef.current;
    if (!cv) return;
    const ctx = cv.getContext('2d');
    if (!ctx) return;
    let raf = 0;
    let tick = 0;
    const loop = () => {
      tick += 0.4;
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      const w = window.innerWidth;
      const h = window.innerHeight;
      if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(h * dpr)) {
        cv.width = Math.round(w * dpr);
        cv.height = Math.round(h * dpr);
      }
      ctx.save();
      ctx.scale(dpr, dpr);
      drawScenery(ctx, w, h, user.bg, tick, 'inventory');
      ctx.restore();
      raf = requestAnimationFrame(loop);
    };
    loop();
    return () => cancelAnimationFrame(raf);
  }, [user.bg, catRev]);

  function notify(msg: string) {
    setToast(msg);
    window.setTimeout(() => setToast(prev => (prev === msg ? '' : prev)), 2200);
  }

  async function handleEquip(category: string, itemId: string) {
    try {
      const res = await apiFetch<{ user: UserProfile }>('/api/equip', {
        method: 'POST',
        token,
        body: { category, item: itemId },
      });
      sound.equip();
      onUserUpdate(res.user);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Equip failed');
    }
  }

  async function handleEquipDog(dogId: string) {
    try {
      const res = await apiFetch<{ user: UserProfile }>('/api/dog', {
        method: 'POST',
        token,
        body: { dogId },
      });
      sound.equip();
      onUserUpdate(res.user);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Action failed');
    }
  }

  async function handleUnequipAll() {
    try {
      const res = await apiFetch<{ user: UserProfile }>('/api/unequip-all', {
        method: 'POST',
        token,
      });
      sound.equip();
      onUserUpdate(res.user);
      notify('Outfit unequipped');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed');
    }
  }

  async function handleRecycleItem(category: OutfitCategory, itemId: string) {
    try {
      const res = await apiFetch<{ user: UserProfile; refund: number }>('/api/trade', {
        method: 'POST',
        token,
        body: { category, item: itemId },
      });
      sound.coin(false);
      onUserUpdate(res.user);
      notify(`Recycled for +${res.refund} gold!`);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Recycle failed');
    }
  }

  async function handleOpenShareCard() {
    sound.click();
    setShareModalOpen(true);
    setShareBusy(true);
    setShareCard(null);
    setCopiedShareLink(false);
    try {
      const card = await generateCharacterShareCard(user);
      setShareCard(card);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not create share card');
    } finally {
      setShareBusy(false);
    }
  }

  async function handleNativeShare() {
    if (!shareCard) return;
    try {
      if (shareCard.blob && typeof navigator.share === 'function') {
        const file = new File([shareCard.blob], shareCard.fileName, { type: 'image/png' });
        if (typeof navigator.canShare === 'function' && navigator.canShare({ files: [file] })) {
          await navigator.share({ title: 'My Ball Run Stickman', text: shareCard.quote, files: [file] });
          return;
        }
        await navigator.share({ title: 'My Ball Run Stickman', text: shareCard.quote, url: shareCard.shareUrl });
        return;
      }
    } catch {
      // user cancelled or unsupported
    }
    notify('Use Download PNG or Share on Facebook below.');
  }

  async function handleCopyShareLink() {
    if (!shareCard) return;
    try {
      await navigator.clipboard.writeText(shareCard.shareUrl);
      setCopiedShareLink(true);
      window.setTimeout(() => setCopiedShareLink(false), 2000);
      notify('Share link copied!');
    } catch {
      notify('Copy failed — copy the link manually.');
    }
  }

  const effectiveSkins = getEffectiveSkins();
  const effectiveBgs = getEffectiveBgs();
  const effectiveItems = getEffectiveItems();

  // STRICT DATABASE FILTER: Only items present in the user's DB arrays are displayed!
  const ownedSkinsList = effectiveSkins.filter(s => s.id !== 'stick_white' && user.ownedSkins.includes(s.id));
  const ownedBgsList = effectiveBgs.filter(b => user.ownedBgs.includes(b.id));
  const ownedDogsList = DOGS.filter(d => d.id !== 'none' && user.dog.owned.includes(d.id));
  const ownedPowerups = POWERUP_KEYS.filter(k => (user.powerups[k] || 0) > 0);
  const totalOutfitOwned = CATEGORIES.reduce((sum, cat) => sum + (user.ownedItems[cat]?.length || 0), 0);

  const bonuses = getEquippedBonuses(user);
  const currentSkinDef = getSkinDef(user.skin);

  return (
    <div className="relative w-screen h-dvh overflow-y-auto overflow-x-hidden select-none game-scroll">
      <canvas ref={bgRef} className="fixed inset-0 w-full h-full pointer-events-none" />

      <div className="relative z-10 max-w-[1380px] mx-auto px-3 sm:px-5 py-3 flex flex-col min-h-dvh">
        {/* TOP HEADER */}
        <div className="flex flex-wrap items-center justify-between gap-2.5 mb-3">
          <div>
            <h1 className="font-display text-3xl sm:text-5xl font-bold text-white text-outline">
              Inventory
            </h1>
            <p className="text-[11px] sm:text-xs font-bold text-white/90 text-outline-sm">
              Select skins, outfit tiles &amp; backgrounds owned in your account
            </p>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <div className="flex items-center gap-2.5 bg-slate-950/75 backdrop-blur-md border border-white/15 rounded-full px-3 py-1 text-white font-num text-xs sm:text-sm font-bold">
              <span>🪙 {user.gold}</span>
              <span className="text-sky-300">💎 {user.blue}</span>
            </div>

            <button
              onClick={handleOpenShareCard}
              className="arcade-btn flex items-center gap-1.5 px-3 sm:px-4 py-1.5 rounded-full bg-gradient-to-b from-[#1877f2] to-[#0e56b3] border border-white/30 text-white font-display text-xs sm:text-sm font-bold shadow cursor-pointer whitespace-nowrap"
              title="Share your stickman card to Facebook"
            >
              <Share2 className="w-4 h-4" />
              <span>Share to Facebook</span>
            </button>

            <button
              onClick={() => { sound.click(); onOpenShop(); }}
              className="arcade-btn flex items-center gap-1.5 px-3 sm:px-4 py-1.5 rounded-full bg-gradient-to-b from-sky-400 to-blue-600 border border-white/25 text-white font-display text-xs sm:text-sm font-bold shadow cursor-pointer whitespace-nowrap"
            >
              <ShoppingBag className="w-4 h-4" />
              <span>Visit Shops</span>
            </button>

            {user.packs > 0 && (
              <button
                onClick={() => { sound.click(); onOpenPacks(); }}
                className="arcade-btn relative flex items-center gap-1.5 px-3 sm:px-4 py-1.5 rounded-full bg-gradient-to-b from-amber-300 to-amber-500 border border-amber-200/60 text-slate-900 font-display text-xs sm:text-sm font-bold shadow cursor-pointer whitespace-nowrap"
              >
                <img
                  src={resolveServerUrl(MYSTERY_PACK_IMAGE_URL)}
                  alt="Mystery Pack"
                  crossOrigin="anonymous"
                  decoding="async"
                  referrerPolicy="no-referrer"
                  className="w-5 h-5 rounded-md object-cover border border-slate-900"
                />
                <span>Packs ({user.packs})</span>
              </button>
            )}

            <button
              onClick={() => { sound.click(); onClose(); }}
              className="arcade-btn w-9 h-9 sm:w-10 sm:h-10 rounded-full bg-red-600/90 border border-white/25 text-white flex items-center justify-center shadow-lg cursor-pointer"
            >
              <X className="w-5 h-5 sm:w-6 sm:h-6 stroke-[3]" />
            </button>
          </div>
        </div>

        {/* TOP: SELECT SKIN (48x48 SQUARES) + SELECT BACKGROUND (48x48 SQUARES) */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 mb-4">
          <div className="lg:col-span-8 bg-slate-950/70 backdrop-blur-md border border-white/15 rounded-3xl p-3 sm:p-4 shadow-xl">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-2.5">
              <span className="font-display text-base sm:text-lg font-bold text-white text-outline-sm">
                Select Skin ({ownedSkinsList.length})
              </span>
              <span className="text-xs font-bold text-amber-300">
                Active: {currentSkinDef.name} (Runner stays Stickman Classic)
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {ownedSkinsList.map(skin => {
                const active = user.skin === skin.id;
                const count = getItemCount(user, 'skin', skin.id);
                const hoverKey = `skin:${skin.id}`;
                return (
                  <button
                    key={skin.id}
                    title={`${skin.name}${skin.bonus ? ` · ${skin.bonus}` : ''}`}
                    onMouseEnter={() => setHoveredKey(hoverKey)}
                    onMouseLeave={() => setHoveredKey(prev => (prev === hoverKey ? null : prev))}
                    onClick={() => handleEquip('skin', skin.id)}
                    className={`relative w-12 h-12 rounded-2xl border-2 flex items-center justify-center shrink-0 transition-transform hover:scale-105 cursor-pointer overflow-hidden ${rarityTileClass(
                      skin.rarity,
                      active,
                    )}`}
                  >
                    <ParticleTrailPreview
                      active={hoveredKey === hoverKey}
                      colors={getItemTrailColors(skin.name, skin.rarity, 'skin')}
                    />
                    <SkinThumb skinId={skin.id} size={38} />
                    {count > 1 && (
                      <span className="absolute bottom-0 right-0 px-1 bg-black/85 text-amber-300 font-num text-[10px] font-extrabold rounded-tl z-20">
                        ×{count}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="lg:col-span-4 bg-slate-950/70 backdrop-blur-md border border-white/15 rounded-3xl p-3 sm:p-4 shadow-xl">
            <div className="flex items-center justify-between mb-2.5">
              <span className="font-display text-base sm:text-lg font-bold text-white text-outline-sm">
                Backgrounds ({ownedBgsList.length})
              </span>
            </div>
            <div className="flex flex-wrap gap-2">
              {ownedBgsList.map(bg => {
                const active = user.bg === bg.id;
                const count = getItemCount(user, 'bg', bg.id);
                return (
                  <button
                    key={bg.id}
                    title={bg.name}
                    onClick={() => handleEquip('bg', bg.id)}
                    style={
                      bg.imageUrl
                        ? undefined
                        : {
                            background: `linear-gradient(180deg, ${bg.skyTop}, ${bg.skyBottom} 68%, ${bg.hillFront} 70%)`,
                          }
                    }
                    className={`relative w-12 h-12 rounded-2xl border-2 overflow-hidden transition-transform hover:scale-105 cursor-pointer flex items-end justify-center shrink-0 ${rarityTileClass(
                      bg.rarity,
                      active,
                    )}`}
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
                    <span className="relative z-10 text-[9px] font-bold text-white bg-black/65 px-1 truncate w-full text-center">
                      {bg.name}
                    </span>
                    {count > 1 && (
                      <span className="absolute top-0 right-0 px-1 bg-black/85 text-amber-300 font-num text-[10px] font-extrabold rounded-bl">
                        ×{count}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* CHARACTER STAGE + SQUARE TILE OUTFIT GRID */}
        <div className="flex-1 bg-slate-950/70 backdrop-blur-md border border-white/15 rounded-3xl p-3 sm:p-4 mb-4 shadow-xl">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
            <span className="font-display text-lg sm:text-xl font-bold text-white text-outline-sm">
              Outfit ({totalOutfitOwned} items)
            </span>
            <span className="font-display text-xs sm:text-sm font-bold text-lime-400 text-outline-sm">
              {bonuses.summary}
            </span>
          </div>

          <div className="flex flex-col md:flex-row gap-4 sm:gap-5 items-stretch">
            {/* Character Stage */}
            <div className="w-full md:w-[165px] flex md:flex-col items-center justify-between md:justify-start gap-3 shrink-0">
              <div className="w-[140px] sm:w-[150px] h-[200px] sm:h-[220px] rounded-2xl bg-slate-900/60 border-2 border-white/25 flex items-center justify-center overflow-hidden shadow-inner">
                <CharacterPreview
                  skinId={user.skin}
                  equipped={user.equipped}
                  dogId={user.dog.equipped}
                  width={150}
                  height={220}
                  scale={1.2}
                  animated
                />
              </div>

              <button
                onClick={handleUnequipAll}
                className="arcade-btn md:w-full flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-red-600 border-2 border-slate-950 text-white text-xs font-bold cursor-pointer whitespace-nowrap"
              >
                <Trash2 className="w-4 h-4" />
                <span>Unequip All</span>
              </button>
            </div>

            {/* Strictly Owned Outfit Categories as 48x48 Square Rarity Tiles */}
            <div className="flex-1 min-w-0 space-y-2">
              {CATEGORIES.map(cat => {
                const equippedId = user.equipped[cat] || 'none';
                const ownedIds = user.ownedItems[cat] || [];
                const ownedCatItems = effectiveItems[cat].filter(item => ownedIds.includes(item.id));

                return (
                  <div
                    key={cat}
                    className="flex items-center gap-2 sm:gap-2.5 bg-slate-900/65 border border-white/10 rounded-xl px-2.5 py-1.5"
                  >
                    <span className="w-12 sm:w-14 text-right font-display text-xs sm:text-sm font-bold text-white capitalize shrink-0">
                      {cat}
                    </span>

                    {/* Current/Clear Square Slot */}
                    <button
                      onClick={() => {
                        if (equippedId !== 'none') handleEquip(cat, 'none');
                      }}
                      title={equippedId === 'none' ? 'Empty' : 'Click to unequip'}
                      className={`w-12 h-12 rounded-xl border-2 flex items-center justify-center shrink-0 cursor-pointer ${
                        equippedId === 'none'
                          ? 'bg-slate-800 border-slate-600 text-rose-500 text-lg font-extrabold'
                          : 'bg-slate-700 border-amber-400 shadow-[0_0_8px_rgba(251,191,36,0.45)]'
                      }`}
                    >
                      {equippedId === 'none' ? '✕' : <ItemThumb category={cat} itemId={equippedId} size={36} />}
                    </button>

                    {/* Only Owned Items in DB as 48x48 Squares */}
                    <div className="flex-1 flex items-center gap-1.5 overflow-x-auto game-scroll py-0.5">
                      {ownedCatItems.length === 0 ? (
                        <span className="text-[11px] font-semibold text-slate-400 italic px-2 whitespace-nowrap">
                          No {cat} items yet — visit Shop or Marketplace
                        </span>
                      ) : (
                        ownedCatItems.map(item => {
                          const active = equippedId === item.id;
                          const count = getItemCount(user, cat, item.id);
                          const hoverKey = `${cat}:${item.id}`;
                          return (
                            <button
                              key={item.id}
                              title={`${item.name}${count > 1 ? ` (×${count})` : ''}${item.bonus ? ` (${item.bonus})` : ''}`}
                              onMouseEnter={() => setHoveredKey(hoverKey)}
                              onMouseLeave={() => setHoveredKey(prev => (prev === hoverKey ? null : prev))}
                              onClick={() => handleEquip(cat, active ? 'none' : item.id)}
                              className={`relative overflow-hidden w-12 h-12 rounded-2xl border-2 shrink-0 flex items-center justify-center transition-transform hover:scale-105 cursor-pointer ${rarityTileClass(
                                item.rarity,
                                active,
                              )}`}
                            >
                              <ParticleTrailPreview
                                active={hoveredKey === hoverKey}
                                colors={getItemTrailColors(item.name, item.rarity, cat)}
                              />
                              <ItemThumb category={cat} itemId={item.id} size={36} />
                              {count > 1 && (
                                <span className="absolute -bottom-0.5 -right-0.5 px-1 bg-black/85 text-amber-300 font-num text-[10px] font-extrabold rounded-tl border border-slate-700 leading-tight z-20">
                                  ×{count}
                                </span>
                              )}
                            </button>
                          );
                        })
                      )}
                    </div>
                  </div>
                );
              })}

              {totalOutfitOwned === 0 && (
                <div className="rounded-xl bg-sky-950/60 border border-sky-400/40 p-3 flex flex-wrap items-center justify-between gap-2 text-xs text-sky-100">
                  <span>Your outfit wardrobe is currently empty. Visit the Coins &amp; Prem Shops or trade in the Marketplace!</span>
                  <button
                    onClick={() => { sound.click(); onOpenShop(); }}
                    className="arcade-btn px-3.5 py-1.5 rounded-lg bg-amber-400 text-slate-950 font-display font-bold cursor-pointer whitespace-nowrap"
                  >
                    Open Shops
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* OWNED DOGS + MYSTERY PACKS + OWNED POWERUPS FOOTER */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pb-4">
          <div className="bg-slate-950/70 backdrop-blur-md border border-white/15 rounded-3xl p-3.5 flex flex-wrap items-center justify-between gap-3 shadow-xl">
            <div>
              <span className="font-display text-base font-bold text-white block">
                Owned Companions ({ownedDogsList.length})
              </span>
              <div className="flex flex-wrap gap-2 mt-2">
                {ownedDogsList.length === 0 ? (
                  <span className="text-xs text-slate-300">No pets adopted yet.</span>
                ) : (
                  ownedDogsList.map(dog => {
                    const active = user.dog.equipped === dog.id;
                    const count = getItemCount(user, 'dog', dog.id);
                    return (
                      <button
                        key={dog.id}
                        onClick={() => handleEquipDog(active ? 'none' : dog.id)}
                        className={`px-3 py-1.5 rounded-lg border-2 text-xs font-bold cursor-pointer ${
                          active ? 'bg-emerald-500 border-white text-white' : 'bg-slate-800 border-slate-950 text-slate-200'
                        }`}
                      >
                        🐶 {dog.name} {count > 1 ? `×${count} ` : ''}{active ? '(Active)' : ''}
                      </button>
                    );
                  })
                )}
              </div>
            </div>
          </div>

          {(() => {
            const ownedPacks = getUserOwnedMysteryPacks(user);
            return (
              <div className="bg-slate-950/70 backdrop-blur-md border border-amber-400/35 rounded-3xl p-3.5 flex items-center justify-between gap-3 shadow-xl">
                <div className="min-w-0 flex-1">
                  <span className="font-display text-base font-bold text-amber-300 block truncate">
                    Mystery Packs ({user.packs})
                  </span>
                  {ownedPacks.length > 0 ? (
                    <div className="flex flex-wrap gap-1.5 mt-1.5">
                      {ownedPacks.map(({ pack, qty }) => (
                        <div
                          key={pack.id}
                          style={{ borderColor: pack.color || getPackCategoryColor(pack.category) }}
                          className="relative flex items-center gap-1.5 px-2 py-1 rounded-xl bg-slate-900 border"
                        >
                          <img
                            src={resolveServerUrl(pack.imageUrl || MYSTERY_PACK_IMAGE_URL)}
                            alt={pack.name}
                            crossOrigin="anonymous"
                            decoding="async"
                            referrerPolicy="no-referrer"
                            className="w-6 h-6 rounded object-cover"
                          />

                          <span className="text-[11px] font-bold text-white truncate max-w-[110px]">{pack.name}</span>
                          <span className="font-num text-[11px] font-extrabold text-amber-300">×{qty}</span>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <span className="text-[11px] text-slate-300 block mt-1">
                      Buy in Shop, win from Lucky Spin, or trade
                    </span>
                  )}
                </div>
                <button
                  onClick={() => { sound.click(); onOpenPacks(); }}
                  className="arcade-btn px-3.5 py-2 rounded-xl bg-gradient-to-b from-amber-300 to-amber-500 border-2 border-slate-950 text-slate-950 font-display font-bold text-xs shadow cursor-pointer whitespace-nowrap shrink-0"
                >
                  {user.packs > 0 ? 'Open Packs' : 'View'}
                </button>
              </div>
            );
          })()}

          <div className="bg-slate-950/70 backdrop-blur-md border border-white/15 rounded-3xl p-3.5 flex flex-wrap items-center justify-between gap-3 shadow-xl">
            <div>
              <span className="font-display text-base font-bold text-white block">
                PowerUps in Bag
              </span>
              <div className="flex flex-wrap gap-2 mt-2">
                {ownedPowerups.length === 0 ? (
                  <span className="text-xs text-slate-300">No PowerUps stored — buy in Coins Shop!</span>
                ) : (
                  ownedPowerups.map(key => (
                    <div
                      key={key}
                      className="px-2.5 py-1 rounded-lg bg-slate-900 border border-slate-700 text-xs font-bold text-amber-300"
                    >
                      {POWERUP_INFO[key].icon} {POWERUP_INFO[key].name} ×{user.powerups[key]}
                    </div>
                  ))
                )}
              </div>
            </div>

            <button
              onClick={() => { sound.click(); setRecycleOpen(true); }}
              className="arcade-btn px-4 py-2 rounded-xl bg-gradient-to-b from-amber-400 to-orange-500 border-2 border-slate-950 text-slate-950 font-display font-bold text-sm shadow cursor-pointer whitespace-nowrap"
            >
              Recycle for Gold
            </button>
          </div>
        </div>
      </div>

      {/* RECYCLE FOR GOLD MODAL */}
      {recycleOpen && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-lg bg-slate-900 border-[3px] border-amber-400 rounded-2xl p-5 text-white shadow-2xl">
            <div className="flex items-center justify-between mb-3">
              <h3 className="font-display text-2xl font-bold">Recycle Owned Items for Gold</h3>
              <button
                onClick={() => setRecycleOpen(false)}
                className="w-8 h-8 rounded-full bg-red-600 border-2 border-slate-950 flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-slate-300 mb-3">
              Sell unwanted owned outfit items back to the vault for Gold Coins, or trade them with other players in the Marketplace.
            </p>
            <div className="max-h-72 overflow-y-auto space-y-2 game-scroll pr-1">
              {CATEGORIES.flatMap(cat =>
                (user.ownedItems[cat] || []).map(itemId => {
                  const def = effectiveItems[cat].find(i => i.id === itemId);
                  if (!def) return null;
                  const count = getItemCount(user, cat, itemId);
                  const refund = def.currency === 'blue' ? Math.max(25, def.price * 8) : Math.max(10, Math.floor(def.price * 0.6));
                  return (
                    <div
                      key={`${cat}-${itemId}`}
                      className="flex items-center justify-between bg-slate-800 rounded-xl px-3 py-2 border border-slate-700"
                    >
                      <div className="flex items-center gap-2.5">
                        <ItemThumb category={cat} itemId={itemId} size={32} />
                        <div>
                          <div className="font-bold text-sm">
                            {def.name}{' '}
                            {count > 1 && <span className="text-amber-300 font-num text-xs">×{count}</span>}
                          </div>
                          <div className="text-[11px] text-slate-400 capitalize">{cat}</div>
                        </div>
                      </div>
                      <button
                        onClick={() => handleRecycleItem(cat, itemId)}
                        className="arcade-btn px-3 py-1.5 rounded-lg bg-amber-500 text-slate-950 font-num text-xs font-extrabold cursor-pointer"
                      >
                        Sell 1 (+{refund} 🪙)
                      </button>
                    </div>
                  );
                }),
              )}
              {totalOutfitOwned === 0 && (
                <p className="text-center text-sm text-slate-400 py-8">No owned outfit items to recycle.</p>
              )}
            </div>
          </div>
        </div>
      )}

      {shareModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-2xl bg-slate-900 border-[3px] border-[#1877f2] rounded-2xl p-4 sm:p-5 text-white shadow-2xl space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h3 className="font-display text-xl sm:text-2xl font-bold leading-none">
                  Share Your Stickman to Facebook
                </h3>
                <p className="text-xs text-slate-300 mt-1">
                  Download your card image or share the link directly to Facebook!
                </p>
              </div>
              <button
                onClick={() => setShareModalOpen(false)}
                className="w-8 h-8 rounded-full bg-red-600 border-2 border-slate-950 flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="rounded-xl overflow-hidden border border-white/15 bg-slate-950 min-h-[220px] flex items-center justify-center">
              {shareBusy ? (
                <div className="py-16 text-sm font-bold text-sky-300 animate-pulse">
                  Rendering your character share card...
                </div>
              ) : shareCard ? (
                <img
                  src={shareCard.dataUrl}
                  alt="Ball Run character share card"
                  className="w-full h-auto block"
                />
              ) : (
                <div className="py-14 text-sm text-rose-300 font-bold">
                  Could not generate card image. Please try again.
                </div>
              )}
            </div>

            {shareCard && (
              <div className="flex flex-wrap items-center gap-2.5">
                <a
                  href={`https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(shareCard.shareUrl)}&quote=${encodeURIComponent(shareCard.quote)}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="arcade-btn flex-1 min-w-[160px] flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#1877f2] hover:bg-[#166fe5] text-white font-display text-sm font-extrabold shadow"
                >
                  <Share2 className="w-4 h-4" />
                  <span>Share on Facebook</span>
                </a>
                <a
                  href={shareCard.dataUrl}
                  download={shareCard.fileName}
                  className="arcade-btn flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-display text-sm font-extrabold shadow"
                >
                  <Download className="w-4 h-4" />
                  <span>Download PNG</span>
                </a>
                {typeof navigator !== 'undefined' && typeof navigator.share === 'function' && (
                  <button
                    type="button"
                    onClick={handleNativeShare}
                    className="arcade-btn flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-sky-500 hover:bg-sky-400 text-slate-950 font-display text-sm font-extrabold cursor-pointer"
                  >
                    <Share2 className="w-4 h-4" />
                    <span>Device Share</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleCopyShareLink}
                  className="arcade-btn flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-600 text-white font-display text-sm font-bold cursor-pointer"
                >
                  {copiedShareLink ? <Check className="w-4 h-4 text-emerald-400" /> : <Copy className="w-4 h-4" />}
                  <span>{copiedShareLink ? 'Copied!' : 'Copy Link'}</span>
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {toast && (
        <div className="fixed bottom-5 left-1/2 -translate-x-1/2 z-50 px-5 py-2 rounded-full bg-slate-950/90 border-2 border-amber-400 text-amber-300 font-display text-sm font-bold shadow-xl">
          {toast}
        </div>
      )}
    </div>
  );
}
