import { useEffect, useState } from 'react';
import { CheckCircle2, Coins, CreditCard, ExternalLink, Gem, ShieldCheck, Sparkles, X } from 'lucide-react';
import {
  MYSTERY_PACK_CATEGORIES,
  MYSTERY_PACK_IMAGE_URL,
  POWERUP_INFO,
  applyCatalogState,
  getEffectiveAvatarFrames,
  getEffectiveBgs,
  getEffectiveItems,
  getEffectiveMysteryPacks,
  getEffectiveSkins,
  getItemCount,
  getPackCategoryColor,
  isUserFrameOwned,
  subscribeCatalog,
} from '../data/catalog';
import type {
  CatalogSyncPayload,
  OutfitCategory,
  PowerUpKey,
  PremShopItem,
  StripePublicConfig,
  UserProfile,
} from '../types/game';
import { apiFetch, resolveServerUrl } from '../utils/api';
import { getRarityMeta } from '../utils/rarity';
import { sound } from '../utils/sound';
import { ItemThumb, SkinThumb } from './CharacterPreview';
import { ParticleTrailPreview } from './ParticleEffects';
import { getItemTrailColors } from '../data/titlesAndVictory';
import { useSpringClose } from '../hooks/useSpringClose';

interface ShopModalProps {
  user: UserProfile;
  token: string;
  onUserUpdate: (u: UserProfile) => void;
  onClose: () => void;
}

type ShopMode = 'normal' | 'prem';
type CurrencyFilter = 'all' | 'gold' | 'blue';
type ShopTab = 'all' | 'pack' | 'skin' | 'frame' | OutfitCategory | 'bg' | 'powerup';

const TABS: Array<{ id: ShopTab; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'pack', label: 'Mystery Packs' },
  { id: 'skin', label: 'Skins' },
  { id: 'frame', label: 'Avatar Frames' },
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
  const { handleClose, backdropClass, panelClass } = useSpringClose(onClose);
  const [shopMode, setShopMode] = useState<ShopMode>('normal');
  const [currencyFilter, setCurrencyFilter] = useState<CurrencyFilter>('all');
  const [tab, setTab] = useState<ShopTab>('all');
  const [customPrices, setCustomPrices] = useState<Record<string, { price: number; currency: 'gold' | 'blue' }>>({});
  const [msg, setMsg] = useState('');
  const [hoveredKey, setHoveredKey] = useState<string | null>(null);
  const [, setCatRev] = useState(0);

  // Prem Shop & Stripe state
  const [premItems, setPremItems] = useState<PremShopItem[]>([]);
  const [stripeConfig, setStripeConfig] = useState<StripePublicConfig | null>(null);
  const [premLoading, setPremLoading] = useState(false);
  const [activeSession, setActiveSession] = useState<{
    sessionId: string;
    item: PremShopItem;
    isDemo: boolean;
    checkoutUrl: string;
    amountStr: string;
    currency: string;
  } | null>(null);
  const [checkoutBusy, setCheckoutBusy] = useState(false);

  useEffect(() => {
    const unsub = subscribeCatalog(() => setCatRev(v => v + 1));
    apiFetch<{ customPrices?: Record<string, { price: number; currency: 'gold' | 'blue' }>; catalog?: Partial<CatalogSyncPayload> }>('/api/shop')
      .then(d => {
        if (d.customPrices) setCustomPrices(d.customPrices);
        if (d.catalog) applyCatalogState(d.catalog);
      })
      .catch(() => {});

    setPremLoading(true);
    Promise.all([
      apiFetch<{ items: PremShopItem[] }>('/api/prem/items').catch(() => ({ items: [] })),
      apiFetch<{ config: StripePublicConfig }>('/api/prem/config').catch(() => ({ config: null })),
    ])
      .then(([itRes, cfgRes]) => {
        setPremItems(itRes.items || []);
        if (cfgRes?.config) setStripeConfig(cfgRes.config);
      })
      .finally(() => setPremLoading(false));

    return unsub;
  }, []);

  function flash(text: string) {
    setMsg(text);
    window.setTimeout(() => setMsg(prev => (prev === text ? '' : prev)), 2600);
  }

  function resolvePrice(kind: string, id: string, basePrice: number, baseCurrency: 'gold' | 'blue') {
    const ov = customPrices[`${kind}:${id}`];
    return ov ? ov : { price: basePrice, currency: baseCurrency };
  }

  function matchesCurrency(curr: 'gold' | 'blue') {
    return currencyFilter === 'all' || currencyFilter === curr;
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

  async function buyOrEquipFrame(frameId: string, owned: boolean) {
    try {
      const res = owned
        ? await apiFetch<{ user: UserProfile }>('/api/profile/customize', {
            method: 'POST',
            token,
            body: { avatarFrame: frameId },
          })
        : await apiFetch<{ user: UserProfile }>('/api/frames/buy', {
            method: 'POST',
            token,
            body: { frameId },
          });
      if (owned) sound.click();
      else sound.buy();
      onUserUpdate(res.user);
      flash(owned ? 'Avatar Frame equipped!' : 'Avatar Frame unlocked & equipped!');
    } catch (err) {
      flash(err instanceof Error ? err.message : 'Unable to purchase frame');
    }
  }

  async function startStripeCheckout(item: PremShopItem) {
    if (checkoutBusy) return;
    setCheckoutBusy(true);
    sound.click();
    try {
      const session = await apiFetch<{
        sessionId: string;
        isDemo: boolean;
        checkoutUrl: string;
        amountStr: string;
        currency: string;
      }>('/api/prem/stripe/create-session', {
        method: 'POST',
        token,
        body: { itemId: item.id },
      });
      setActiveSession({
        sessionId: session.sessionId,
        item,
        isDemo: Boolean(session.isDemo),
        checkoutUrl: session.checkoutUrl || '',
        amountStr: session.amountStr,
        currency: session.currency || 'USD',
      });
    } catch (err) {
      flash(err instanceof Error ? err.message : 'Unable to start Stripe checkout');
    } finally {
      setCheckoutBusy(false);
    }
  }

  async function completeStripeSession() {
    if (!activeSession || checkoutBusy) return;
    setCheckoutBusy(true);
    try {
      const res = await apiFetch<{ success: boolean; user: UserProfile; item: PremShopItem }>(
        '/api/prem/stripe/verify-session',
        {
          method: 'POST',
          token,
          body: { sessionId: activeSession.sessionId },
        },
      );
      if (res.user) onUserUpdate(res.user);
      sound.victory();
      flash(`✅ Stripe payment complete! Unlocked "${activeSession.item.name}".`);
      setActiveSession(null);
    } catch (err) {
      flash(err instanceof Error ? err.message : 'Payment not completed or verification failed.');
    } finally {
      setCheckoutBusy(false);
    }
  }

  const effectiveSkins = getEffectiveSkins();
  const effectiveItems = getEffectiveItems();
  const effectiveBgs = getEffectiveBgs();
  const effectivePacks = getEffectiveMysteryPacks(false);
  const effectiveFrames = getEffectiveAvatarFrames();

  const showSection = (id: ShopTab) => tab === 'all' || tab === id;
  const isPrem = shopMode === 'prem';

  const hasVisiblePacks = showSection('pack') && effectivePacks.some(p => {
    if (p.notForSale) return false;
    const eff = resolvePrice('pack', p.id, p.price, p.currency);
    return eff.price >= 0 && matchesCurrency(eff.currency);
  });

  const hasVisibleFrames = showSection('frame') && effectiveFrames.some(f => {
    if (f.id === 'classic' || f.notForSale) return false;
    const eff = resolvePrice('frame', f.id, f.price, f.currency);
    return eff.price >= 0 && matchesCurrency(eff.currency);
  });

  const hasVisibleOutfit = (['head', 'eyes', 'mouth', 'neck', 'hands', 'shoes', 'wings'] as OutfitCategory[]).some(cat => {
    if (!showSection(cat)) return false;
    return effectiveItems[cat].some(item => {
      if (item.notForSale) return false;
      const eff = resolvePrice(cat, item.id, item.price, item.currency);
      return matchesCurrency(eff.currency);
    });
  });

  const hasVisibleSkins = showSection('skin') && effectiveSkins.some(s => {
    if (s.notForSale) return false;
    const eff = resolvePrice('skin', s.id, s.price, s.currency);
    return eff.price >= 0 && matchesCurrency(eff.currency);
  });

  const hasVisibleBgs = showSection('bg') && effectiveBgs.some(bg => {
    if (bg.notForSale) return false;
    const eff = resolvePrice('bg', bg.id, bg.price, bg.currency);
    return eff.price >= 0 && matchesCurrency(eff.currency);
  });

  const hasVisiblePowerups = showSection('powerup') && matchesCurrency('gold');
  const nothingVisible = !hasVisiblePacks && !hasVisibleFrames && !hasVisibleOutfit && !hasVisibleSkins && !hasVisibleBgs && !hasVisiblePowerups;

  return (
    <div
      className={`fixed inset-0 z-40 bg-slate-950/75 backdrop-blur-md flex items-center justify-center p-2 sm:p-6 ${backdropClass}`}
      onClick={handleClose}
    >
      <div
        className={`w-full max-w-[740px] max-h-[94dvh] flex flex-col rounded-3xl border shadow-2xl overflow-hidden ${panelClass} ${
          isPrem
            ? 'bg-slate-900/95 border-indigo-400/50 text-white'
            : 'bg-slate-900/95 border-amber-400/45 text-white'
        }`}
        onClick={e => e.stopPropagation()}
      >
        {/* HEADER */}
        <div
          className={`shrink-0 border-b border-white/10 px-3 sm:px-4 py-2 sm:py-3 [@media(max-height:540px)]:py-1.5 flex flex-wrap items-center justify-between gap-2 ${
            isPrem
              ? 'bg-gradient-to-r from-[#003087] via-[#0070ba] to-indigo-700 text-white'
              : 'bg-gradient-to-r from-amber-500/90 to-orange-600/90 text-slate-950'
          }`}
        >
          <div className="flex items-center gap-2.5">
            <span className="w-8 h-8 rounded-full bg-slate-950/25 border border-white/25 flex items-center justify-center shrink-0">
              {isPrem ? <CreditCard className="w-4 h-4 text-sky-200" /> : <Coins className="w-4 h-4 text-yellow-200" />}
            </span>
            <div>
              <h2 className="font-display text-lg sm:text-2xl font-bold leading-tight">
                {isPrem ? 'Prem Shop · Real-Money Store' : 'Normal Shop · Gold & Blue'}
              </h2>
            </div>
          </div>

          <div className="flex items-center gap-2 sm:gap-3">
            <div className="flex items-center gap-2 bg-slate-950/75 text-white border border-white/15 rounded-full px-3 py-1 font-num text-xs sm:text-sm font-extrabold">
              <span className="flex items-center gap-1 text-amber-300">🪙 {user.gold}</span>
              <span className="opacity-40">|</span>
              <span className="flex items-center gap-1 text-sky-300">💎 {user.blue}</span>
            </div>
            <button
              onClick={() => {
                sound.click();
                handleClose();
              }}
              className="arcade-btn w-8 h-8 rounded-full bg-red-600/90 hover:bg-red-500 border border-white/25 text-white flex items-center justify-center cursor-pointer"
            >
              <X className="w-4 h-4 stroke-[3]" />
            </button>
          </div>
        </div>

        {/* NORMAL SHOP vs PREM SHOP SWITCHER */}
        <div className="shrink-0 px-3 sm:px-4 py-2 [@media(max-height:540px)]:py-1.5 flex items-center gap-2 sm:gap-3 border-b border-white/10 bg-slate-950/70">
          <button
            onClick={() => {
              sound.tab();
              setShopMode('normal');
              setActiveSession(null);
            }}
            className={`arcade-btn flex-1 py-1.5 sm:py-2 rounded-xl border font-display text-xs sm:text-sm font-bold flex items-center justify-center gap-1.5 sm:gap-2 cursor-pointer whitespace-nowrap ${
              shopMode === 'normal'
                ? 'bg-gradient-to-b from-amber-400 to-orange-500 border-amber-300 text-slate-950 shadow'
                : 'bg-slate-800/80 border-white/10 text-slate-300 hover:bg-slate-800'
            }`}
          >
            <Coins className="w-4 h-4" />
            <span>Normal Shop (🪙 Gold &amp; 💎 Blue)</span>
          </button>
          <button
            onClick={() => {
              sound.tab();
              setShopMode('prem');
            }}
            className={`arcade-btn flex-1 py-1.5 sm:py-2 rounded-xl border font-display text-xs sm:text-sm font-bold flex items-center justify-center gap-1.5 sm:gap-2 cursor-pointer whitespace-nowrap ${
              shopMode === 'prem'
                ? 'bg-gradient-to-b from-[#635bff] to-[#4338ca] border-indigo-300 text-white shadow'
                : 'bg-slate-800/80 border-white/10 text-slate-300 hover:bg-slate-800'
            }`}
          >
            <Gem className="w-4 h-4 text-indigo-200" />
            <span>Prem Shop ($ USD · Stripe)</span>
          </button>
        </div>

        {shopMode === 'normal' ? (
          <>
            {/* CURRENCY FILTER + CATEGORY TABS */}
            <div className="shrink-0 px-3 py-1.5 sm:py-2 flex flex-wrap items-center justify-between gap-2 border-b border-white/10 bg-slate-900/95">
              <div className="flex items-center gap-1.5 overflow-x-auto game-scroll flex-1 min-w-0 pb-2">
                {TABS.map(t => (
                  <button
                    key={t.id}
                    onClick={() => {
                      sound.tab();
                      setTab(t.id);
                    }}
                    className={`px-3 py-1 rounded-lg text-xs font-bold whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                      tab === t.id
                        ? 'bg-amber-400 text-slate-950'
                        : 'bg-slate-800/90 text-slate-300 hover:bg-slate-700'
                    }`}
                  >
                    {t.label}
                  </button>
                ))}
              </div>
              <div className="flex items-center gap-1 bg-slate-950/90 border border-slate-700 rounded-lg p-0.5 shrink-0">
                {(
                  [
                    { id: 'all', label: 'All' },
                    { id: 'gold', label: '🪙 Gold' },
                    { id: 'blue', label: '💎 Blue' },
                  ] as const
                ).map(cf => (
                  <button
                    key={cf.id}
                    type="button"
                    onClick={() => {
                      sound.click();
                      setCurrencyFilter(cf.id);
                    }}
                    className={`px-2 py-0.5 rounded-md text-[11px] font-bold cursor-pointer ${
                      currencyFilter === cf.id
                        ? cf.id === 'blue'
                          ? 'bg-sky-500 text-white'
                          : 'bg-amber-400 text-slate-950'
                        : 'text-slate-300 hover:text-white'
                    }`}
                  >
                    {cf.label}
                  </button>
                ))}
              </div>
            </div>

            {/* NORMAL SHOP BODY */}
            <div className="flex-1 overflow-y-auto p-3 sm:p-4 space-y-4 game-scroll bg-slate-950/65">
              {msg && (
                <div className="sticky top-0 z-20 mx-auto w-fit px-4 py-1.5 rounded-full bg-slate-900 border border-amber-400 text-amber-300 font-display text-xs font-bold shadow">
                  {msg}
                </div>
              )}

              {nothingVisible && (
                <div className="rounded-2xl bg-slate-900/90 border border-white/10 p-6 text-center space-y-2">
                  <div className="font-display text-base font-bold text-amber-300">No items match this filter</div>
                  <p className="text-xs text-slate-400 max-w-md mx-auto">
                    Try switching category tabs or selecting All currencies above.
                  </p>
                </div>
              )}

              {/* Mystery Packs (All Categories) */}
              {showSection('pack') &&
                (() => {
                  const list = effectivePacks.filter(p => {
                    if (p.notForSale) return false;
                    const eff = resolvePrice('pack', p.id, p.price, p.currency);
                    return eff.price > 0 && matchesCurrency(eff.currency);
                  });
                  if (list.length === 0) return null;
                  return (
                    <div>
                      <h3 className="text-xs font-extrabold uppercase tracking-wider mb-1.5 px-1 text-purple-300">
                        Mystery Packs ({list.length})
                      </h3>
                      <div className="space-y-2">
                        {list.map(pack => {
                          const eff = resolvePrice('pack', pack.id, pack.price, pack.currency);
                          const count = getItemCount(user, 'pack', pack.id);
                          const catMeta = MYSTERY_PACK_CATEGORIES.find(c => c.id === pack.category);
                          const accent = pack.color || getPackCategoryColor(pack.category);
                          return (
                            <div
                              key={pack.id}
                              style={{ borderColor: accent }}
                              className="flex items-center justify-between gap-3 bg-[#242938]/95 rounded-2xl p-2.5 border-2 shadow text-white"
                            >
                              <div className="flex items-center gap-3 min-w-0">
                                <div
                                  style={{ borderColor: accent }}
                                  className="relative w-12 h-12 rounded-xl bg-slate-900 border-2 flex items-center justify-center shrink-0 overflow-hidden"
                                >
                                  <img
                                    src={resolveServerUrl(pack.imageUrl || MYSTERY_PACK_IMAGE_URL)}
                                    alt={pack.name}
                                    crossOrigin="anonymous"
                                    decoding="async"
                                    referrerPolicy="no-referrer"
                                    className="w-full h-full object-cover"
                                  />
                                  {count > 0 && (
                                    <span className="absolute bottom-0 right-0 px-1 bg-black/85 text-amber-300 font-num text-[10px] font-extrabold rounded-tl">
                                      ×{count}
                                    </span>
                                  )}
                                </div>
                                <div className="min-w-0">
                                  <div className="flex flex-wrap items-center gap-1.5">
                                    <span className="font-display text-base font-bold truncate">{pack.name}</span>
                                    <span
                                      style={{ backgroundColor: `${accent}33`, borderColor: accent, color: '#fff' }}
                                      className="px-1.5 py-0.5 rounded border text-[9px] font-black uppercase"
                                    >
                                      {catMeta?.label || pack.category}
                                    </span>
                                  </div>
                                  <div className="text-[11px] text-slate-300 truncate">
                                    {pack.description || 'Open in Mystery Packs or trade with players!'}
                                  </div>
                                </div>
                              </div>

                              <div className="flex items-center gap-2 shrink-0">
                                <span
                                  className={`flex items-center gap-1 font-num text-sm font-bold ${
                                    eff.currency === 'blue' ? 'text-sky-300' : 'text-amber-300'
                                  }`}
                                >
                                  {eff.currency === 'blue' ? '💎' : '🪙'} {eff.price}
                                </span>
                                <button
                                  type="button"
                                  onClick={() => buyExtra('pack', pack.id)}
                                  className="arcade-btn px-3.5 py-1.5 rounded-lg border-2 border-slate-950 bg-[#22c55e] hover:bg-emerald-400 text-white font-display text-sm font-bold cursor-pointer whitespace-nowrap"
                                >
                                  Buy Pack
                                </button>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  );
                })()}

              {/* Avatar Frames */}
              {showSection('frame') &&
                (() => {
                  const list = effectiveFrames.filter(f => {
                    if (f.id === 'classic' || f.notForSale) return false;
                    const eff = resolvePrice('frame', f.id, f.price, f.currency);
                    return eff.price >= 0 && matchesCurrency(eff.currency);
                  });
                  if (list.length === 0) return null;
                  return (
                    <div>
                      <h3 className="text-xs font-extrabold uppercase tracking-wider mb-1.5 px-1 text-cyan-300">
                        Avatar Frames ({list.length})
                      </h3>
                      <div className="space-y-2">
                        {list.map(frame => {
                          const eff = resolvePrice('frame', frame.id, frame.price, frame.currency);
                          const owned = isUserFrameOwned(user, frame.id);
                          const equipped = user.avatarFrame === frame.id;
                          const rarityMeta = getRarityMeta(frame.rarity || 'rare');
                          return (
                            <div
                              key={frame.id}
                              className={`flex items-center justify-between gap-3 bg-[#242c3b]/95 rounded-2xl p-2.5 border-2 shadow text-white ${rarityMeta.borderClass} ${rarityMeta.glowClass} ${rarityMeta.shineClass}`}
                            >
                              <div className="relative z-10 flex items-center gap-3 min-w-0">
                                <div
                                  className={`w-11 h-11 rounded-xl bg-slate-900 flex items-center justify-center shrink-0 overflow-hidden ${frame.ringClass || ''}`}
                                  style={
                                    !frame.ringClass
                                      ? {
                                          border: `3px solid ${frame.borderColor || '#38bdf8'}`,
                                          boxShadow: frame.glowColor ? `0 0 12px ${frame.glowColor}` : undefined,
                                        }
                                      : undefined
                                  }
                                >
                                  {frame.imageUrl ? (
                                    <img src={frame.imageUrl} alt={frame.name} referrerPolicy="no-referrer" className="w-full h-full object-cover" />
                                  ) : (
                                    <span className="font-display text-sm font-black text-white/90">🖼️</span>
                                  )}
                                </div>
                                <div className="min-w-0">
                                  <div className="font-display text-base font-bold truncate flex items-center gap-1.5">
                                    <span className="truncate">{frame.name}</span>
                                    {frame.badgeText && (
                                      <span className="px-1.5 py-0.5 rounded bg-slate-950/80 border border-cyan-400/50 text-[9px] font-black text-cyan-200 uppercase">
                                        {frame.badgeText}
                                      </span>
                                    )}
                                  </div>
                                  <div className={`text-[11px] font-bold ${rarityMeta.textClass}`}>
                                    {rarityMeta.label} · {frame.desc || 'Custom Avatar Frame'}
                                  </div>
                                </div>
                              </div>
                              <div className="flex items-center gap-2 shrink-0">
                                {!owned && (
                                  <span
                                    className={`flex items-center gap-1 font-num text-sm font-bold ${
                                      eff.currency === 'blue' ? 'text-sky-300' : 'text-amber-300'
                                    }`}
                                  >
                                    {eff.currency === 'blue' ? '💎' : '🪙'} {eff.price}
                                  </span>
                                )}
                                <button
                                  type="button"
                                  onClick={() => buyOrEquipFrame(frame.id, owned)}
                                  className={`arcade-btn px-3.5 py-1.5 rounded-lg border-2 border-slate-950 font-display text-sm font-bold cursor-pointer whitespace-nowrap ${
                                    equipped
                                      ? 'bg-sky-500 text-white'
                                      : owned
                                        ? 'bg-slate-600 text-white'
                                        : 'bg-[#22c55e] text-white'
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

              {/* Skins */}
              {showSection('skin') &&
                (() => {
                  const list = effectiveSkins.filter(s => {
                    if (s.notForSale) return false;
                    const eff = resolvePrice('skin', s.id, s.price, s.currency);
                    return eff.price > 0 && matchesCurrency(eff.currency);
                  });
                  if (list.length === 0) return null;
                  return (
                    <div>
                      <h3 className="text-xs font-extrabold uppercase tracking-wider mb-1.5 px-1 text-amber-300">
                        Skins
                      </h3>
                      <div className="space-y-2">
                        {list.map(skin => {
                          const eff = resolvePrice('skin', skin.id, skin.price, skin.currency);
                          const owned = user.ownedSkins.includes(skin.id);
                          const equipped = user.skin === skin.id;
                          const count = getItemCount(user, 'skin', skin.id);
                          const rarityMeta = getRarityMeta(skin.rarity);
                          const hoverKey = `skin:${skin.id}`;
                          return (
                            <div
                              key={skin.id}
                              onMouseEnter={() => setHoveredKey(hoverKey)}
                              onMouseLeave={() => setHoveredKey(prev => (prev === hoverKey ? null : prev))}
                              className={`relative overflow-hidden flex items-center justify-between gap-3 bg-[#2a313d]/95 rounded-2xl p-2.5 border-2 shadow text-white ${rarityMeta.borderClass} ${rarityMeta.glowClass} ${rarityMeta.shineClass}`}
                            >
                              <ParticleTrailPreview
                                active={hoveredKey === hoverKey}
                                colors={getItemTrailColors(skin.name, skin.rarity, 'skin')}
                              />
                              <div className="relative z-10 flex items-center gap-3 min-w-0">
                                <div
                                  className={`relative w-11 h-11 rounded-xl bg-slate-200 border-2 ${rarityMeta.borderClass} flex items-center justify-center shrink-0 overflow-hidden`}
                                >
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
                                  <span
                                    className={`flex items-center gap-1 font-num text-sm font-bold ${
                                      eff.currency === 'blue' ? 'text-sky-300' : 'text-amber-300'
                                    }`}
                                  >
                                    {eff.currency === 'blue' ? '💎' : '🪙'} {eff.price}
                                  </span>
                                )}
                                {owned && (
                                  <button
                                    onClick={() => buyExtra('skin', skin.id)}
                                    className="arcade-btn px-2 py-1.5 rounded-lg border-2 border-slate-950 bg-emerald-600 hover:bg-emerald-500 text-white font-display text-xs font-bold cursor-pointer whitespace-nowrap"
                                    title="Buy +1 extra stacked copy"
                                  >
                                    +1 ({eff.currency === 'blue' ? '💎' : '🪙'}
                                    {eff.price})
                                  </button>
                                )}
                                <button
                                  onClick={() => buyOrEquip('skin', skin.id, owned)}
                                  className={`arcade-btn px-3.5 py-1.5 rounded-lg border-2 border-slate-950 font-display text-sm font-bold cursor-pointer whitespace-nowrap ${
                                    equipped
                                      ? 'bg-sky-500 text-white'
                                      : owned
                                        ? 'bg-slate-600 text-white'
                                        : 'bg-[#22c55e] text-white'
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
                  return matchesCurrency(eff.currency);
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
                    <h3 className="text-xs font-extrabold uppercase tracking-wider mb-1.5 px-1 text-amber-300">
                      {titleMap[cat]}
                    </h3>
                    <div className="space-y-2">
                      {list.map(item => {
                        const eff = resolvePrice(cat, item.id, item.price, item.currency);
                        const owned = (user.ownedItems[cat] || []).includes(item.id);
                        const equipped = user.equipped[cat] === item.id;
                        const count = getItemCount(user, cat, item.id);
                        const rarityMeta = getRarityMeta(item.rarity);
                        const hoverKey = `${cat}:${item.id}`;
                        return (
                          <div
                            key={item.id}
                            onMouseEnter={() => setHoveredKey(hoverKey)}
                            onMouseLeave={() => setHoveredKey(prev => (prev === hoverKey ? null : prev))}
                            className={`relative overflow-hidden flex items-center justify-between gap-3 bg-[#2a313d]/95 rounded-2xl p-2.5 border-2 shadow text-white ${rarityMeta.borderClass} ${rarityMeta.glowClass} ${rarityMeta.shineClass}`}
                          >
                            <ParticleTrailPreview
                              active={hoveredKey === hoverKey}
                              colors={getItemTrailColors(item.name, item.rarity, cat)}
                            />
                            <div className="relative z-10 flex items-center gap-3 min-w-0">
                              <div
                                className={`relative w-11 h-11 rounded-xl bg-slate-200 border-2 ${rarityMeta.borderClass} flex items-center justify-center shrink-0`}
                              >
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
                                <span
                                  className={`flex items-center gap-1 font-num text-sm font-bold ${
                                    eff.currency === 'blue' ? 'text-sky-300' : 'text-amber-300'
                                  }`}
                                >
                                  {eff.currency === 'blue' ? '💎' : '🪙'} {eff.price}
                                </span>
                              )}
                              {owned && (
                                <button
                                  onClick={() => buyExtra(cat, item.id)}
                                  className="arcade-btn px-2 py-1.5 rounded-lg border-2 border-slate-950 bg-emerald-600 hover:bg-emerald-500 text-white font-display text-xs font-bold cursor-pointer whitespace-nowrap"
                                  title="Buy +1 extra stacked copy"
                                >
                                  +1 ({eff.currency === 'blue' ? '💎' : '🪙'}
                                  {eff.price})
                                </button>
                              )}
                              <button
                                onClick={() => buyOrEquip(cat, item.id, owned)}
                                className={`arcade-btn px-3.5 py-1.5 rounded-lg border-2 border-slate-950 font-display text-sm font-bold cursor-pointer whitespace-nowrap ${
                                  equipped
                                    ? 'bg-sky-500 text-white'
                                    : owned
                                      ? 'bg-slate-600 text-white'
                                      : 'bg-[#22c55e] text-white'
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
              {showSection('bg') &&
                (() => {
                  const list = effectiveBgs.filter(bg => {
                    if (bg.notForSale) return false;
                    const eff = resolvePrice('bg', bg.id, bg.price, bg.currency);
                    return eff.price > 0 && matchesCurrency(eff.currency);
                  });
                  if (list.length === 0) return null;
                  return (
                    <div>
                      <h3 className="text-xs font-extrabold uppercase tracking-wider mb-1.5 px-1 text-amber-300">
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
                                  <span
                                    className={`flex items-center gap-1 font-num text-sm font-bold ${
                                      eff.currency === 'blue' ? 'text-sky-300' : 'text-amber-300'
                                    }`}
                                  >
                                    {eff.currency === 'blue' ? '💎' : '🪙'} {eff.price}
                                  </span>
                                )}
                                {owned && (
                                  <button
                                    onClick={() => buyExtra('bg', bg.id)}
                                    className="arcade-btn px-2 py-1.5 rounded-lg border-2 border-slate-950 bg-emerald-600 hover:bg-emerald-500 text-white font-display text-xs font-bold cursor-pointer whitespace-nowrap"
                                    title="Buy +1 extra stacked copy"
                                  >
                                    +1 ({eff.currency === 'blue' ? '💎' : '🪙'}
                                    {eff.price})
                                  </button>
                                )}
                                <button
                                  onClick={() => buyOrEquip('bg', bg.id, owned)}
                                  className={`arcade-btn px-3.5 py-1.5 rounded-lg border-2 border-slate-950 font-display text-sm font-bold cursor-pointer whitespace-nowrap ${
                                    equipped
                                      ? 'bg-sky-500 text-white'
                                      : owned
                                        ? 'bg-slate-600 text-white'
                                        : 'bg-[#22c55e] text-white'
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

              {/* PowerUps */}
              {showSection('powerup') && matchesCurrency('gold') && (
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
          </>
        ) : (
          /* PREM SHOP (REAL-MONEY USD + STRIPE CHECKOUT) */
          <div className="flex-1 overflow-y-auto p-3 sm:p-4 space-y-4 game-scroll bg-slate-950/75">
            {msg && (
              <div className="sticky top-0 z-20 mx-auto w-fit px-4 py-1.5 rounded-full bg-slate-900 border border-emerald-400 text-emerald-300 font-display text-xs font-bold shadow">
                {msg}
              </div>
            )}

            <div className="rounded-2xl bg-gradient-to-r from-[#312e81]/60 via-slate-900 to-indigo-950/70 border border-indigo-400/35 p-3.5 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <ShieldCheck className="w-5 h-5 text-indigo-300 shrink-0" />
                <div>
                  <div className="font-display text-sm font-bold text-white flex items-center gap-2">
                    <span>{stripeConfig?.merchantLabel || 'Ball Run Prem Shop'} · Stripe Verified Checkout</span>
                    <span
                      className={`px-2 py-0.5 rounded text-[10px] font-black uppercase ${
                        stripeConfig?.mode === 'live'
                          ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-400/40'
                          : 'bg-amber-400/20 text-amber-200 border border-amber-400/40'
                      }`}
                    >
                      {stripeConfig?.mode === 'live' ? 'LIVE STRIPE' : 'TEST MODE'}
                    </span>
                  </div>
                  <div className="text-[11px] text-slate-300">
                    Server-verified Stripe Checkout · Instant credit for Gold, Blue Diamonds, Mystery Packs &amp; Ranks.
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    sound.tab();
                    setShopMode('normal');
                    setCurrencyFilter('blue');
                    setTab('all');
                  }}
                  className="px-3 py-1.5 rounded-xl bg-sky-500/20 hover:bg-sky-500/35 border border-sky-400/60 text-sky-200 font-display text-xs font-bold cursor-pointer"
                >
                  💎 Browse Blue Coins Shop
                </button>
                {stripeConfig && !stripeConfig.enabled && (
                  <span className="px-2.5 py-1 rounded-lg bg-rose-500/20 border border-rose-400 text-rose-200 text-xs font-bold">
                    Checkout Paused
                  </span>
                )}
              </div>
            </div>

            {activeSession && (
              <div className="rounded-2xl bg-slate-900 border-2 border-[#635bff] p-4 space-y-3 shadow-xl">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Sparkles className="w-5 h-5 text-indigo-300" />
                    <span className="font-display text-base font-bold text-white">
                      Stripe Checkout Ready: {activeSession.item.name}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setActiveSession(null)}
                    className="text-xs text-slate-400 hover:text-white cursor-pointer"
                  >
                    Cancel
                  </button>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 text-xs bg-slate-950/80 border border-slate-800 rounded-xl p-3">
                  <div>
                    <div className="text-slate-400 text-[10px] uppercase font-bold">Checkout Session</div>
                    <div className="font-mono font-bold text-indigo-300 truncate">{activeSession.sessionId}</div>
                  </div>
                  <div>
                    <div className="text-slate-400 text-[10px] uppercase font-bold">Amount</div>
                    <div className="font-num font-extrabold text-emerald-300">
                      ${activeSession.amountStr} {activeSession.currency}
                    </div>
                  </div>
                  <div className="col-span-2 sm:col-span-1">
                    <div className="text-slate-400 text-[10px] uppercase font-bold">Mode</div>
                    <div className="font-bold text-amber-300">
                      {activeSession.isDemo ? 'Stripe Test Simulator' : 'Stripe Checkout Hosted'}
                    </div>
                  </div>
                </div>
                <div className="flex flex-wrap gap-2">
                  {activeSession.checkoutUrl && (
                    <a
                      href={activeSession.checkoutUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex-1 min-w-[180px] py-2.5 px-4 rounded-xl bg-[#635bff] hover:bg-[#5249e8] text-white font-display font-bold text-xs flex items-center justify-center gap-1.5"
                    >
                      <ExternalLink className="w-4 h-4" />
                      <span>1. Pay in Stripe</span>
                    </a>
                  )}
                  <button
                    type="button"
                    disabled={checkoutBusy}
                    onClick={completeStripeSession}
                    className="arcade-btn flex-1 min-w-[180px] py-2.5 px-4 rounded-xl bg-emerald-500 hover:bg-emerald-400 border-2 border-slate-950 text-slate-950 font-display font-extrabold text-xs flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                  >
                    <CheckCircle2 className="w-4 h-4" />
                    <span>
                      {checkoutBusy
                        ? 'Verifying Payment...'
                        : activeSession.checkoutUrl
                          ? '2. Verify & Claim Bundle'
                          : 'Confirm Test Stripe Purchase'}
                    </span>
                  </button>
                </div>
              </div>
            )}

            {premLoading ? (
              <div className="py-12 text-center text-xs font-bold text-slate-400">
                Loading Prem Shop bundles from Supabase...
              </div>
            ) : premItems.length === 0 ? (
              <div className="py-10 text-center text-xs font-bold text-slate-400">
                No Prem Shop bundles configured yet. Add bundles inside Admin Panel → Settings.
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {premItems.map(item => (
                  <div
                    key={item.id}
                    className="rounded-2xl bg-slate-900 border-2 border-slate-800 hover:border-indigo-400/60 p-4 flex flex-col justify-between gap-3 transition shadow-lg"
                  >
                    <div className="space-y-2">
                      <div className="flex items-start justify-between gap-2">
                        <div className="font-display text-lg font-extrabold text-amber-300 leading-snug">
                          {item.name}
                        </div>
                        {item.badge && (
                          <span className="px-2 py-0.5 rounded-md bg-amber-400/20 border border-amber-400/50 text-[10px] font-black uppercase text-amber-200 shrink-0">
                            {item.badge}
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-slate-300">{item.description}</p>
                      <div className="flex flex-wrap gap-1.5 text-[11px] font-bold pt-1">
                        {item.rewardGold ? (
                          <span className="px-2 py-0.5 rounded bg-amber-500/15 border border-amber-400/40 text-amber-300">
                            🪙 +{item.rewardGold.toLocaleString()}
                          </span>
                        ) : null}
                        {item.rewardBlue ? (
                          <span className="px-2 py-0.5 rounded bg-sky-500/15 border border-sky-400/40 text-sky-300">
                            💎 +{item.rewardBlue}
                          </span>
                        ) : null}
                        {item.rewardPackCount ? (
                          <span className="px-2 py-0.5 rounded bg-purple-500/15 border border-purple-400/40 text-purple-300">
                            📦 +{item.rewardPackCount} Pack(s)
                          </span>
                        ) : null}
                        {item.rewardItemId ? (
                          <span className="px-2 py-0.5 rounded bg-pink-500/15 border border-pink-400/40 text-pink-200">
                            ✨ Special Item
                          </span>
                        ) : null}
                      </div>
                    </div>

                    <div className="flex items-center justify-between pt-3 border-t border-slate-800">
                      <div className="font-num text-xl font-black text-emerald-300">
                        ${Number(item.priceUsd).toFixed(2)}{' '}
                        <span className="text-[11px] text-slate-400 font-bold">
                          {stripeConfig?.currency || 'USD'}
                        </span>
                      </div>
                      <button
                        type="button"
                        disabled={checkoutBusy || stripeConfig?.enabled === false}
                        onClick={() => startStripeCheckout(item)}
                        className="arcade-btn px-4 py-2 rounded-xl bg-[#635bff] hover:bg-[#5249e8] border-2 border-slate-950 text-white font-display text-xs font-extrabold cursor-pointer disabled:opacity-50 flex items-center gap-1.5"
                      >
                        <CreditCard className="w-3.5 h-3.5" />
                        <span>Pay with Stripe</span>
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
