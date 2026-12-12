import { useEffect, useState } from 'react';
import { Coins, Gem, X } from 'lucide-react';
import {
  POWERUP_INFO,
  applyCatalogState,
  getEffectiveBgs,
  getEffectiveItems,
  getEffectiveSkins,
  getItemCount,
  subscribeCatalog,
} from '../data/catalog';
import type { CatalogSyncPayload, OutfitCategory, PowerUpKey, UserProfile } from '../types/game';
import { apiFetch } from '../utils/api';
import { getRarityMeta } from '../utils/rarity';
import { sound } from '../utils/sound';
import { ItemThumb, SkinThumb } from './CharacterPreview';

interface ShopModalProps {
  user: UserProfile;
  token: string;
  onUserUpdate: (u: UserProfile) => void;
  onClose: () => void;
}

type ShopMode = 'coins' | 'prem';
type ShopTab = 'all' | 'skin' | OutfitCategory | 'bg' | 'powerup';

const TABS: Array<{ id: ShopTab; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'skin', label: 'Skins' },
  { id: 'head', label: 'Headwear' },
  { id: 'eyes', label: 'Eyes' },
  { id: 'mouth', label: 'Mouth' },
  { id: 'neck', label: 'Neck' },
  { id: 'hands', label: 'Hands' },
  { id: 'shoes', label: 'Shoes' },
  { id: 'wings', label: 'Wings' },
  { id: 'bg', label: 'Backgrounds' },
  { id: 'powerup', label: 'PowerUps' },
];

export function ShopModal({ user, token, onUserUpdate, onClose }: ShopModalProps) {
  const [shopMode, setShopMode] = useState<ShopMode>('coins');
  const [tab, setTab] = useState<ShopTab>('all');
  const [customPrices, setCustomPrices] = useState<Record<string, { price: number; currency: 'gold' | 'blue' }>>({});
  const [msg, setMsg] = useState('');
  const [, setCatRev] = useState(0);

  useEffect(() => {
    const unsub = subscribeCatalog(() => setCatRev(v => v + 1));
    apiFetch<{ customPrices?: Record<string, { price: number; currency: 'gold' | 'blue' }>; catalog?: Partial<CatalogSyncPayload> }>('/api/shop')
      .then(d => {
        if (d.customPrices) setCustomPrices(d.customPrices);
        if (d.catalog) applyCatalogState(d.catalog);
      })
      .catch(() => {});
    return unsub;
  }, []);

  function flash(text: string) {
    setMsg(text);
    window.setTimeout(() => setMsg(prev => (prev === text ? '' : prev)), 2200);
  }

  function resolvePrice(kind: string, id: string, basePrice: number, baseCurrency: 'gold' | 'blue') {
    const ov = customPrices[`${kind}:${id}`];
    return ov ? ov : { price: basePrice, currency: baseCurrency };
  }

  async function buyOrEquip(category: string, item: string, owned: boolean) {
    try {
      const endpoint = owned ? '/api/equip' : '/api/buy';
      const res = await apiFetch<{ user: UserProfile }>(endpoint, {
        method: 'POST',
        token,
        body: { category, item },
      });
      if (owned) sound.click();
      else sound.buy();
      onUserUpdate(res.user);
      flash(owned ? 'Equipped!' : 'Purchased & Equipped!');
    } catch (err) {
      flash(err instanceof Error ? err.message : 'Purchase failed');
    }
  }

  async function buyExtra(category: string, item: string) {
    try {
      const res = await apiFetch<{ user: UserProfile }>('/api/buy', {
        method: 'POST',
        token,
        body: { category, item },
      });
      sound.buy();
      onUserUpdate(res.user);
      flash('Purchased +1 extra copy!');
    } catch (err) {
      flash(err instanceof Error ? err.message : 'Purchase failed');
    }
  }

  async function buyPowerUp(key: PowerUpKey) {
    try {
      const res = await apiFetch<{ user: UserProfile }>('/api/powerup/buy', {
        method: 'POST',
        token,
        body: { key },
      });
      sound.buy();
      onUserUpdate(res.user);
      flash(`Bought +1 ${POWERUP_INFO[key].name}!`);
    } catch (err) {
      flash(err instanceof Error ? err.message : 'Not enough gold');
    }
  }

  const effectiveSkins = getEffectiveSkins();
  const effectiveItems = getEffectiveItems();
  const effectiveBgs = getEffectiveBgs();

  const targetCurrency: 'gold' | 'blue' = shopMode === 'coins' ? 'gold' : 'blue';
  const showSection = (id: ShopTab) => tab === 'all' || tab === id;

  const isPrem = shopMode === 'prem';

  const hasVisibleOutfit = (['head', 'eyes', 'mouth', 'neck', 'hands', 'shoes', 'wings'] as OutfitCategory[]).some(cat => {
    if (!showSection(cat)) return false;
    return effectiveItems[cat].some(item => {
      if (item.notForSale) return false;
      const eff = resolvePrice(cat, item.id, item.price, item.currency);
      return eff.currency === targetCurrency;
    });
  });

  const hasVisibleSkins = showSection('skin') && effectiveSkins.some(s => {
    if (s.notForSale) return false;
    const eff = resolvePrice('skin', s.id, s.price, s.currency);
    return eff.price > 0 && eff.currency === targetCurrency;
  });

  const hasVisibleBgs = showSection('bg') && effectiveBgs.some(bg => {
    if (bg.notForSale) return false;
    const eff = resolvePrice('bg', bg.id, bg.price, bg.currency);
    return eff.price > 0 && eff.currency === targetCurrency;
  });

  const hasVisiblePowerups = showSection('powerup') && shopMode === 'coins';
  const nothingVisible = !hasVisibleOutfit && !hasVisibleSkins && !hasVisibleBgs && !hasVisiblePowerups;

  return (
    <div className="fixed inset-0 z-40 bg-slate-950/75 backdrop-blur-md flex items-center justify-center p-2 sm:p-6">
      <div
        className={`w-full max-w-[720px] max-h-[92dvh] flex flex-col rounded-3xl border shadow-2xl overflow-hidden ${
          isPrem
            ? 'bg-slate-900/95 border-sky-400/45 text-white'
            : 'bg-slate-900/95 border-amber-400/45 text-white'
        }`}
      >
        {/* HEADER */}
        <div
          className={`border-b border-white/10 px-4 py-3 flex flex-wrap items-center justify-between gap-2 ${
            isPrem
              ? 'bg-gradient-to-r from-sky-600/80 to-indigo-700/80 text-white'
              : 'bg-gradient-to-r from-amber-500/85 to-orange-600/85 text-slate-950'
          }`}
        >
          <div className="flex items-center gap-2.5">
            <span className="w-8 h-8 rounded-full bg-slate-950/25 border border-white/25 flex items-center justify-center shrink-0">
              {isPrem ? <Gem className="w-4 h-4 text-sky-200" /> : <Coins className="w-4 h-4 text-yellow-200" />}
            </span>
            <h2 className="font-display text-lg sm:text-2xl font-bold">
              {isPrem ? 'Prem Shop' : 'Coins Shop'}
            </h2>
          </div>

          <div className="flex items-center gap-2 sm:gap-3">
            <div className="flex items-center gap-2 bg-slate-950/75 text-white border border-white/15 rounded-full px-3 py-1 font-num text-xs sm:text-sm font-extrabold">
              <span className="flex items-center gap-1 text-amber-300">
                🪙 {user.gold}
              </span>
              <span className="opacity-40">|</span>
              <span className="flex items-center gap-1 text-sky-300">
                💎 {user.blue}
              </span>
            </div>
            <button
              onClick={() => { sound.click(); onClose(); }}
              className="arcade-btn w-8 h-8 rounded-full bg-red-600/90 hover:bg-red-500 border border-white/25 text-white flex items-center justify-center cursor-pointer"
            >
              <X className="w-4 h-4 stroke-[3]" />
            </button>
          </div>
        </div>

        {/* COINS SHOP vs PREM SHOP SWITCHER */}
        <div className="px-3 sm:px-4 py-2.5 flex items-center gap-2 sm:gap-3 border-b border-white/10 bg-slate-950/70">
          <button
            onClick={() => { sound.tab(); setShopMode('coins'); }}
            className={`arcade-btn flex-1 py-2 rounded-xl border font-display text-sm font-bold flex items-center justify-center gap-2 cursor-pointer whitespace-nowrap ${
              shopMode === 'coins'
                ? 'bg-gradient-to-b from-amber-400 to-orange-500 border-amber-300 text-slate-950 shadow'
                : 'bg-slate-800/80 border-white/10 text-slate-300 hover:bg-slate-800'
            }`}
          >
            <Coins className="w-4 h-4" />
            <span>Coins Shop (Gold)</span>
          </button>
          <button
            onClick={() => { sound.tab(); setShopMode('prem'); }}
            className={`arcade-btn flex-1 py-2 rounded-xl border font-display text-sm font-bold flex items-center justify-center gap-2 cursor-pointer whitespace-nowrap ${
              shopMode === 'prem'
                ? 'bg-gradient-to-b from-sky-400 to-blue-600 border-sky-300 text-white shadow'
                : 'bg-slate-800/80 border-white/10 text-slate-300 hover:bg-slate-800'
            }`}
          >
            <Gem className="w-4 h-4" />
            <span>Prem Shop (Blue Coins)</span>
          </button>
        </div>

        {/* CATEGORY TABS */}
        <div className="px-3 py-2 flex items-center gap-1.5 overflow-x-auto border-b border-white/10 bg-slate-900/90 game-scroll">
          {TABS.map(t => (
            <button
              key={t.id}
              onClick={() => { sound.tab(); setTab(t.id); }}
              className={`px-3 py-1 rounded-lg text-xs font-bold whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                tab === t.id
                  ? isPrem
                    ? 'bg-sky-500 text-white'
                    : 'bg-amber-400 text-slate-950'
                  : 'bg-slate-800/90 text-slate-300 hover:bg-slate-700'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {/* SCROLLABLE ITEMS BODY */}
        <div className="flex-1 overflow-y-auto p-3 sm:p-4 space-y-4 game-scroll bg-slate-950/65">
          {msg && (
            <div className="sticky top-0 z-20 mx-auto w-fit px-4 py-1.5 rounded-full bg-slate-900 border border-amber-400 text-amber-300 font-display text-xs font-bold shadow">
              {msg}
            </div>
          )}

          {nothingVisible && (
            <div className="rounded-2xl bg-slate-900/90 border border-white/10 p-6 text-center space-y-2">
              <div className="font-display text-base font-bold text-amber-300">
                No items in this section yet
              </div>
              <p className="text-xs text-slate-400 max-w-md mx-auto">
                Built-in wardrobe items have been cleared so only your custom additions appear here. Try switching tabs or currency, or add custom items from the Admin Studio!
              </p>
            </div>
          )}

          {/* Skins */}
          {showSection('skin') && (() => {
            const list = effectiveSkins.filter(s => {
              if (s.notForSale) return false;
              const eff = resolvePrice('skin', s.id, s.price, s.currency);
              return eff.price > 0 && eff.currency === targetCurrency;
            });
            if (list.length === 0) return null;
            return (
              <div>
                <h3 className={`text-xs font-extrabold uppercase tracking-wider mb-1.5 px-1 ${isPrem ? 'text-sky-300' : 'text-amber-300'}`}>
                  Skins
                </h3>
                <div className="space-y-2">
                  {list.map(skin => {
                    const eff = resolvePrice('skin', skin.id, skin.price, skin.currency);
                    const owned = user.ownedSkins.includes(skin.id);
                    const equipped = user.skin === skin.id;
                    const count = getItemCount(user, 'skin', skin.id);
                    const rarityMeta = getRarityMeta(skin.rarity);
                    return (
                      <div
                        key={skin.id}
                        className={`flex items-center justify-between gap-3 bg-[#2a313d]/95 rounded-2xl p-2.5 border-2 shadow text-white ${rarityMeta.borderClass} ${rarityMeta.glowClass} ${rarityMeta.shineClass}`}
                      >
                        <div className="relative z-10 flex items-center gap-3 min-w-0">
                          <div className={`relative w-11 h-11 rounded-xl bg-slate-200 border-2 ${rarityMeta.borderClass} flex items-center justify-center shrink-0 overflow-hidden`}>
                            <SkinThumb skinId={skin.id} size={40} />
                            {count > 1 && (
                              <span className="absolute bottom-0 right-0 px-1 bg-black/85 text-amber-300 font-num text-[10px] font-extrabold rounded-tl">
                                ×{count}
                              </span>
                            )}
                          </div>
                          <div className="min-w-0">
                            <div className="font-display text-base font-bold truncate">{skin.name}</div>
                            <div className={`text-[11px] font-bold flex items-center gap-1.5 ${rarityMeta.textClass}`}>
                              <span>{rarityMeta.label}</span>
                              {skin.bonus ? <span className="text-lime-300">· {skin.bonus}</span> : null}
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          {!owned && (
                            <span className={`flex items-center gap-1 font-num text-sm font-bold ${eff.currency === 'blue' ? 'text-sky-300' : 'text-amber-300'}`}>
                              {eff.currency === 'blue' ? '💎' : '🪙'} {eff.price}
                            </span>
                          )}
                          {owned && (
                            <button
                              onClick={() => buyExtra('skin', skin.id)}
                              className="arcade-btn px-2 py-1.5 rounded-lg border-2 border-slate-950 bg-emerald-600 hover:bg-emerald-500 text-white font-display text-xs font-bold cursor-pointer whitespace-nowrap"
                              title="Buy +1 extra stacked copy"
                            >
                              +1 ({eff.currency === 'blue' ? '💎' : '🪙'}{eff.price})
                            </button>
                          )}
                          <button
                            onClick={() => buyOrEquip('skin', skin.id, owned)}
                            className={`arcade-btn px-3.5 py-1.5 rounded-lg border-2 border-slate-950 font-display text-sm font-bold cursor-pointer whitespace-nowrap ${
                              equipped ? 'bg-sky-500 text-white' : owned ? 'bg-slate-600 text-white' : 'bg-[#22c55e] text-white'
                            }`}
                          >
                            {equipped ? 'Equipped' : owned ? 'Equip' : 'Buy'}
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })()}

          {/* Outfit Categories */}
          {(['head', 'eyes', 'mouth', 'neck', 'hands', 'shoes', 'wings'] as OutfitCategory[]).map(cat => {
            if (!showSection(cat)) return null;
            const list = effectiveItems[cat].filter(item => {
              if (item.notForSale) return false;
              const eff = resolvePrice(cat, item.id, item.price, item.currency);
              return eff.currency === targetCurrency;
            });
            if (list.length === 0) return null;
            const titleMap: Record<OutfitCategory, string> = {
              head: 'Headwear',
              eyes: 'Eyes',
              mouth: 'Mouth',
              neck: 'Neckwear',
              hands: 'Hand Gear',
              shoes: 'Footwear',
              wings: 'Wings',
            };
            return (
              <div key={cat}>
                <h3 className={`text-xs font-extrabold uppercase tracking-wider mb-1.5 px-1 ${isPrem ? 'text-sky-300' : 'text-amber-300'}`}>
                  {titleMap[cat]}
                </h3>
                <div className="space-y-2">
                  {list.map(item => {
                    const eff = resolvePrice(cat, item.id, item.price, item.currency);
                    const owned = (user.ownedItems[cat] || []).includes(item.id);
                    const equipped = user.equipped[cat] === item.id;
                    const count = getItemCount(user, cat, item.id);
                    const rarityMeta = getRarityMeta(item.rarity);
                    return (
                      <div
                        key={item.id}
                        className={`flex items-center justify-between gap-3 bg-[#2a313d]/95 rounded-2xl p-2.5 border-2 shadow text-white ${rarityMeta.borderClass} ${rarityMeta.glowClass} ${rarityMeta.shineClass}`}
                      >
                        <div className="relative z-10 flex items-center gap-3 min-w-0">
                          <div className={`relative w-11 h-11 rounded-xl bg-slate-200 border-2 ${rarityMeta.borderClass} flex items-center justify-center shrink-0`}>
                            <ItemThumb category={cat} itemId={item.id} size={38} />
                            {count > 1 && (
                              <span className="absolute bottom-0 right-0 px-1 bg-black/85 text-amber-300 font-num text-[10px] font-extrabold rounded-tl">
                                ×{count}
                              </span>
                            )}
                          </div>
                          <div className="min-w-0">
                            <div className="font-display text-base font-bold truncate">{item.name}</div>
                            <div className={`text-[11px] font-bold flex items-center gap-1.5 ${rarityMeta.textClass}`}>
                              <span>{rarityMeta.label}</span>
                              {item.bonus ? <span className="text-lime-300">· {item.bonus}</span> : null}
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          {!owned && (
                            <span className={`flex items-center gap-1 font-num text-sm font-bold ${eff.currency === 'blue' ? 'text-sky-300' : 'text-amber-300'}`}>
                              {eff.currency === 'blue' ? '💎' : '🪙'} {eff.price}
                            </span>
                          )}
                          {owned && (
                            <button
                              onClick={() => buyExtra(cat, item.id)}
                              className="arcade-btn px-2 py-1.5 rounded-lg border-2 border-slate-950 bg-emerald-600 hover:bg-emerald-500 text-white font-display text-xs font-bold cursor-pointer whitespace-nowrap"
                              title="Buy +1 extra stacked copy"
                            >
                              +1 ({eff.currency === 'blue' ? '💎' : '🪙'}{eff.price})
                            </button>
                          )}
                          <button
                            onClick={() => buyOrEquip(cat, item.id, owned)}
                            className={`arcade-btn px-3.5 py-1.5 rounded-lg border-2 border-slate-950 font-display text-sm font-bold cursor-pointer whitespace-nowrap ${
                              equipped ? 'bg-sky-500 text-white' : owned ? 'bg-slate-600 text-white' : 'bg-[#22c55e] text-white'
                            }`}
                          >
                            {equipped ? 'Equipped' : owned ? 'Equip' : 'Buy'}
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })}

          {/* Backgrounds */}
          {showSection('bg') && (() => {
            const list = effectiveBgs.filter(bg => {
              if (bg.notForSale) return false;
              const eff = resolvePrice('bg', bg.id, bg.price, bg.currency);
              return eff.price > 0 && eff.currency === targetCurrency;
            });
            if (list.length === 0) return null;
            return (
              <div>
                <h3 className={`text-xs font-extrabold uppercase tracking-wider mb-1.5 px-1 ${isPrem ? 'text-sky-300' : 'text-amber-300'}`}>
                  Backgrounds
                </h3>
                <div className="space-y-2">
                  {list.map(bg => {
                    const eff = resolvePrice('bg', bg.id, bg.price, bg.currency);
                    const owned = user.ownedBgs.includes(bg.id);
                    const equipped = user.bg === bg.id;
                    const count = getItemCount(user, 'bg', bg.id);
                    const rarityMeta = getRarityMeta(bg.rarity);
                    return (
                      <div
                        key={bg.id}
                        className={`flex items-center justify-between gap-3 bg-[#2a313d]/95 rounded-2xl p-2.5 border-2 shadow text-white ${rarityMeta.borderClass} ${rarityMeta.glowClass} ${rarityMeta.shineClass}`}
                      >
                        <div className="relative z-10 flex items-center gap-3 min-w-0">
                          <div
                            style={
                              bg.imageUrl
                                ? undefined
                                : {
                                    background: `linear-gradient(180deg, ${bg.skyTop}, ${bg.skyBottom} 65%, ${bg.hillFront} 70%)`,
                                  }
                            }
                            className={`relative w-11 h-11 rounded-xl border-2 ${rarityMeta.borderClass} shrink-0 overflow-hidden`}
                          >
                            {bg.imageUrl && (
                              <img
                                src={bg.imageUrl}
                                alt={bg.name}
                                referrerPolicy="no-referrer"
                                className="w-full h-full object-cover"
                              />
                            )}
                            {count > 1 && (
                              <span className="absolute bottom-0 right-0 px-1 bg-black/85 text-amber-300 font-num text-[10px] font-extrabold rounded-tl">
                                ×{count}
                              </span>
                            )}
                          </div>
                          <div>
                            <div className="font-display text-base font-bold">{bg.name}</div>
                            <div className={`text-[11px] font-bold ${rarityMeta.textClass}`}>{rarityMeta.label}</div>
                          </div>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          {!owned && (
                            <span className={`flex items-center gap-1 font-num text-sm font-bold ${eff.currency === 'blue' ? 'text-sky-300' : 'text-amber-300'}`}>
                              {eff.currency === 'blue' ? '💎' : '🪙'} {eff.price}
                            </span>
                          )}
                          {owned && (
                            <button
                              onClick={() => buyExtra('bg', bg.id)}
                              className="arcade-btn px-2 py-1.5 rounded-lg border-2 border-slate-950 bg-emerald-600 hover:bg-emerald-500 text-white font-display text-xs font-bold cursor-pointer whitespace-nowrap"
                              title="Buy +1 extra stacked copy"
                            >
                              +1 ({eff.currency === 'blue' ? '💎' : '🪙'}{eff.price})
                            </button>
                          )}
                          <button
                            onClick={() => buyOrEquip('bg', bg.id, owned)}
                            className={`arcade-btn px-3.5 py-1.5 rounded-lg border-2 border-slate-950 font-display text-sm font-bold cursor-pointer whitespace-nowrap ${
                              equipped ? 'bg-sky-500 text-white' : owned ? 'bg-slate-600 text-white' : 'bg-[#22c55e] text-white'
                            }`}
                          >
                            {equipped ? 'Equipped' : owned ? 'Equip' : 'Buy'}
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })()}

          {/* PowerUps (Coins Shop) */}
          {showSection('powerup') && shopMode === 'coins' && (
            <div>
              <h3 className="text-xs font-extrabold text-amber-300 uppercase tracking-wider mb-1.5 px-1">
                PowerUps
              </h3>
              <div className="space-y-2">
                {(Object.keys(POWERUP_INFO) as PowerUpKey[]).map(key => {
                  const info = POWERUP_INFO[key];
                  return (
                    <div
                      key={key}
                      className="flex items-center justify-between gap-3 bg-[#3b3f46] rounded-xl p-2 border-2 border-slate-900 shadow text-white"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="w-11 h-11 rounded-lg bg-slate-800 border border-slate-900 flex items-center justify-center text-2xl shrink-0">
                          {info.icon}
                        </div>
                        <div className="min-w-0">
                          <div className="font-display text-base font-bold">
                            {info.name}{' '}
                            <span className="text-xs font-num text-amber-300">(In Bag: {user.powerups[key] || 0})</span>
                          </div>
                          <div className="text-[11px] text-slate-300">{info.desc}</div>
                        </div>
                      </div>

                      <div className="flex items-center gap-2.5 shrink-0">
                        <span className="flex items-center gap-1 font-num text-sm font-bold text-amber-300">
                          🪙 {info.price}
                        </span>
                        <button
                          onClick={() => buyPowerUp(key)}
                          className="arcade-btn px-4 py-1.5 rounded-lg border-2 border-slate-950 bg-[#22c55e] text-white font-display text-sm font-bold cursor-pointer whitespace-nowrap"
                        >
                          Buy
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
