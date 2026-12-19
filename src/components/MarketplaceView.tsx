import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  Coins,
  Eye,
  Lock,
  LogOut,
  MessageSquareOff,
  Minus,
  Plus,
  Search,
  Send,
  Shield,
  Unlock,
  UserX,
  X,
} from 'lucide-react';
import type { Socket } from 'socket.io-client';
import {
  DOGS,
  MYSTERY_PACK_IMAGE_URL,
  getBgDef,
  getItemCount,
  getItemDef,
  getMysteryPackDef,
  getSkinCardTheme,
  getSkinDef,
  getUserOwnedTradeableItems,
  subscribeCatalog,
} from '../data/catalog';
import {
  hasAnyCommandPermission,
  isStaffRank,
  type MarketplaceChatMessage,
  type MarketplaceOffer,
  type MarketplaceSectorId,
  type MarketplaceTrader,
  type OfferCategory,
  type OutfitCategory,
  type Rarity,
  type TradeItemRef,
  type UserProfile,
} from '../types/game';
import { apiFetch } from '../utils/api';
import { drawScenery } from '../utils/drawScenery';
import { getRarityMeta } from '../utils/rarity';
import { sound } from '../utils/sound';
import { ItemThumb, SkinThumb } from './CharacterPreview';
import { PlayerInspectorModal } from './PlayerInspectorModal';
import { StaffRankBadge, copyPlayerIdToClipboard, formatPlayerId } from './RankBadge';

interface MarketplaceViewProps {
  sectorId: MarketplaceSectorId;
  user: UserProfile;
  token: string | null;
  socket: Socket | null;
  onSwitchSector: (next: MarketplaceSectorId) => void;
  onUserUpdate?: (u: UserProfile) => void;
  onInviteRace?: (username: string) => void;
  onInviteCoinFlip?: (username: string) => void;
  onDirectTrade?: (username: string) => void;
  onLeave: () => void;
}

const CATEGORIES: Array<{
  id: OfferCategory;
  label: string;
  boxBorder: string;
  tagBg: string;
  checkBg: string;
}> = [
  { id: 'normal', label: 'normal', boxBorder: 'border-slate-400', tagBg: 'bg-slate-600 text-white', checkBg: 'bg-slate-400' },
  { id: 'prem', label: 'prem', boxBorder: 'border-yellow-400', tagBg: 'bg-yellow-400 text-slate-950', checkBg: 'bg-yellow-400' },
  { id: 'rare', label: 'rare', boxBorder: 'border-emerald-400', tagBg: 'bg-emerald-500 text-slate-950', checkBg: 'bg-emerald-400' },
  { id: 'event', label: 'event', boxBorder: 'border-orange-400', tagBg: 'bg-orange-500 text-white', checkBg: 'bg-orange-400' },
  { id: 'ultra', label: 'ultra', boxBorder: 'border-red-500', tagBg: 'bg-red-600 text-white', checkBg: 'bg-red-500' },
  { id: 'cash', label: 'cash', boxBorder: 'border-sky-400', tagBg: 'bg-sky-400 text-slate-950', checkBg: 'bg-sky-400' },
];

const SECTORS: Array<{ id: MarketplaceSectorId; label: string }> = [
  { id: 'sector-a', label: 'sector a' },
  { id: 'sector-b', label: 'sector b' },
  { id: 'sector-c', label: 'sector c' },
];

function getItemRarity(item: TradeItemRef): Rarity {
  if (item.kind === 'pack') {
    const cat = getMysteryPackDef(item.id).category;
    if (cat === 'ultra') return 'legendary';
    if (cat === 'event') return 'event';
    if (cat === 'rare') return 'rare';
    if (cat === 'prem') return 'epic';
    return 'normal';
  }
  if (item.kind === 'skin') return getSkinDef(item.id)?.rarity || 'normal';
  if (item.kind === 'bg') return getBgDef(item.id)?.rarity || 'rare';
  if (item.kind === 'dog') return 'event';
  return getItemDef(item.kind as OutfitCategory, item.id)?.rarity || 'normal';
}

function getRarityTileBorder(rarity: Rarity): string {
  const meta = getRarityMeta(rarity);
  return `${meta.borderClass} ${meta.bgClass} ${meta.glowClass} ${meta.shineClass}`;
}

function ItemBadgeIcon({ item, size = 34 }: { item: TradeItemRef; size?: number }) {
  if (item.kind === 'pack') {
    const pack = getMysteryPackDef(item.id);
    return (
      <img
        src={pack.imageUrl || MYSTERY_PACK_IMAGE_URL}
        alt={item.name || pack.name || 'Mystery Pack'}
        style={{ width: size, height: size }}
        className="rounded-lg object-cover border border-amber-400/80 shrink-0"
      />
    );
  }
  if (item.kind === 'skin') return <SkinThumb skinId={item.id} size={size} />;
  if (item.kind === 'bg') {
    const bg = getBgDef(item.id);
    if (bg?.imageUrl) {
      return (
        <img
          src={bg.imageUrl}
          alt={bg.name}
          referrerPolicy="no-referrer"
          style={{ width: size, height: size }}
          className="rounded-lg object-cover border border-slate-900 shrink-0"
        />
      );
    }
    return (
      <div
        style={{
          width: size,
          height: size,
          background: bg
            ? `linear-gradient(180deg, ${bg.skyTop}, ${bg.skyBottom} 65%, ${bg.hillFront} 70%)`
            : 'linear-gradient(180deg, #38bdf8, #22c55e)',
        }}
        className="rounded-lg border border-slate-900 flex items-center justify-center text-xs shrink-0"
      />
    );
  }
  if (item.kind === 'dog') {
    const dog = DOGS.find(d => d.id === item.id);
    return (
      <div
        style={{ width: size, height: size, background: dog?.color || '#eab308' }}
        className="rounded-lg border border-slate-900 flex items-center justify-center text-sm shrink-0"
      >
        🐶
      </div>
    );
  }
  return <ItemThumb category={item.kind as OutfitCategory} itemId={item.id} size={size} />;
}

export function MarketplaceView({
  sectorId,
  user,
  token,
  socket,
  onSwitchSector,
  onUserUpdate,
  onInviteRace,
  onInviteCoinFlip,
  onDirectTrade,
  onLeave,
}: MarketplaceViewProps) {
  const bgRef = useRef<HTMLCanvasElement | null>(null);
  const chatBoxRef = useRef<HTMLDivElement | null>(null);
  const offerChatBoxRef = useRef<HTMLDivElement | null>(null);
  const [catRev, setCatRev] = useState(0);

  const [traders, setTraders] = useState<MarketplaceTrader[]>([]);
  const [traderSearch, setTraderSearch] = useState('');
  const [offers, setOffers] = useState<MarketplaceOffer[]>([]);
  const [hoveredOffer, setHoveredOffer] = useState<{
    offer: MarketplaceOffer;
    rect: { left: number; top: number; right: number; bottom: number; width: number; height: number };
  } | null>(null);
  const [chatLog, setChatLog] = useState<MarketplaceChatMessage[]>([]);
  const [chatInput, setChatInput] = useState('');
  const [toast, setToast] = useState('');
  const [inspectTarget, setInspectTarget] = useState<string | null>(null);
  const [privacyBusy, setPrivacyBusy] = useState(false);
  const canViewPlayerIds = isStaffRank(user.rank) || hasAnyCommandPermission(user);

  const [enabledCats, setEnabledCats] = useState<Record<OfferCategory, boolean>>({
    normal: true,
    prem: true,
    rare: true,
    event: true,
    ultra: true,
    cash: true,
  });

  // Make Offer Modal State
  const [showMakeOffer, setShowMakeOffer] = useState(false);
  const [newCategory, setNewCategory] = useState<OfferCategory>('normal');
  const [newItem, setNewItem] = useState<TradeItemRef | null>(null);
  const [newQty, setNewQty] = useState(1);
  const [newGold, setNewGold] = useState(0);
  const [newBlue, setNewBlue] = useState(0);
  const [newNote, setNewNote] = useState('');

  // Active Negotiation / Spectate Modal State
  const [activeOffer, setActiveOffer] = useState<MarketplaceOffer | null>(null);
  const [offerChatText, setOfferChatText] = useState('');
  const [buyerDraftItems, setBuyerDraftItems] = useState<TradeItemRef[]>([]);
  const [buyerDraftGold, setBuyerDraftGold] = useState(0);
  const [buyerDraftBlue, setBuyerDraftBlue] = useState(0);

  useEffect(() => {
    return subscribeCatalog(() => setCatRev(v => v + 1));
  }, []);

  function notify(text: string) {
    setToast(text);
    window.setTimeout(() => setToast(prev => (prev === text ? '' : prev)), 3200);
  }

  // Animated scenery backdrop
  useEffect(() => {
    const cv = bgRef.current;
    if (!cv) return;
    const ctx = cv.getContext('2d');
    if (!ctx) return;
    let raf = 0;
    let tick = 0;
    const render = () => {
      tick += 0.35;
      const dpr = window.devicePixelRatio || 1;
      const w = window.innerWidth;
      const h = window.innerHeight;
      if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(h * dpr)) {
        cv.width = Math.round(w * dpr);
        cv.height = Math.round(h * dpr);
      }
      ctx.save();
      ctx.scale(dpr, dpr);
      drawScenery(ctx, w, h, user.bg, tick, 'menu');
      ctx.restore();
      raf = requestAnimationFrame(render);
    };
    render();
    return () => cancelAnimationFrame(raf);
  }, [user.bg, catRev]);

  // Marketplace Socket.IO Lifecycle
  useEffect(() => {
    if (!socket) return;

    const joinSector = () => {
      socket.emit('market:join', { sectorId, token: token || undefined });
    };
    joinSector();

    const onConnect = () => joinSector();
    const onTraders = (list: MarketplaceTrader[]) => setTraders(list || []);
    const onOffers = (list: MarketplaceOffer[]) => {
      setOffers(list || []);
      setActiveOffer(cur => {
        if (!cur) return null;
        const found = (list || []).find(o => o.offerId === cur.offerId);
        return found || null;
      });
    };
    const onChatHistory = (msgs: MarketplaceChatMessage[]) => setChatLog(msgs || []);
    const onChat = (msg: MarketplaceChatMessage) => setChatLog(prev => [...prev.slice(-59), msg]);
    const onOfferCreated = (offer: MarketplaceOffer) => {
      sound.offerPost();
      setShowMakeOffer(false);
      setNewQty(1);
      setNewGold(0);
      setNewBlue(0);
      setNewNote('');
      setActiveOffer(offer);
      notify('Offer posted — waiting for another trader to enter!');
    };
    const onOfferSync = (offer: MarketplaceOffer) => {
      setActiveOffer(offer);
      if (offer.buyerUsername === user.username) {
        setBuyerDraftItems(offer.buyerItems || []);
        setBuyerDraftGold(offer.buyerGold || 0);
        setBuyerDraftBlue(offer.buyerBlue || 0);
      }
    };
    const onOfferKicked = (d: { offerId?: string; reason?: string }) => {
      setActiveOffer(cur => (!cur || cur.offerId === d?.offerId ? null : cur));
      if (d?.reason) notify(d.reason);
    };
    const onOfferCompleted = (d: { withUsername?: string; itemName?: string }) => {
      sound.tradeComplete();
      setActiveOffer(null);
      notify(`Deal completed with ${d?.withUsername || 'trader'}! (${d?.itemName || 'Trade'})`);
    };
    const onMarketError = (d: { message?: string }) => {
      sound.errorBuzz();
      notify(d?.message || 'Marketplace error');
    };

    socket.on('connect', onConnect);
    socket.on('market:traders', onTraders);
    socket.on('market:offers', onOffers);
    socket.on('market:chat_history', onChatHistory);
    socket.on('market:chat', onChat);
    socket.on('market:offer_created', onOfferCreated);
    socket.on('market:offer_sync', onOfferSync);
    socket.on('market:offer_kicked', onOfferKicked);
    socket.on('market:offer_completed', onOfferCompleted);
    socket.on('market:error', onMarketError);

    return () => {
      socket.emit('market:leave');
      socket.off('connect', onConnect);
      socket.off('market:traders', onTraders);
      socket.off('market:offers', onOffers);
      socket.off('market:chat_history', onChatHistory);
      socket.off('market:chat', onChat);
      socket.off('market:offer_created', onOfferCreated);
      socket.off('market:offer_sync', onOfferSync);
      socket.off('market:offer_kicked', onOfferKicked);
      socket.off('market:offer_completed', onOfferCompleted);
      socket.off('market:error', onMarketError);
    };
  }, [socket, sectorId, user.username, token]);

  useEffect(() => {
    const el = chatBoxRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [chatLog]);

  useEffect(() => {
    const el = offerChatBoxRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [activeOffer?.chat]);

  const tradeableItems = useMemo(() => {
    return getUserOwnedTradeableItems(user)
      .map(it => {
        const cnt = getItemCount(user, it.kind, it.id);
        let avail = cnt;
        if (it.kind === 'skin' && user.ownedSkins.length <= 1) avail = Math.max(0, cnt - 1);
        else if (it.kind === 'bg' && it.id === 'default') avail = Math.max(0, cnt - 1);
        return { ...it, avail };
      })
      .filter(it => it.avail > 0);
  }, [user, catRev]);
  const myActiveOffer = useMemo(
    () => offers.find(o => o.makerUsername === user.username) || null,
    [offers, user.username],
  );
  const visibleOffers = useMemo(
    () => offers.filter(o => enabledCats[o.category] !== false),
    [offers, enabledCats],
  );
  const filteredTraders = useMemo(() => {
    const q = traderSearch.trim().toLowerCase();
    if (!q) return traders;
    return traders.filter(tr => tr.username.toLowerCase().includes(q));
  }, [traders, traderSearch]);

  const activeDealCount = useMemo(
    () => offers.filter(o => Boolean(o.buyerUsername)).length,
    [offers],
  );

  // Clear tooltip if offer list updates and hovered offer disappeared
  useEffect(() => {
    if (!hoveredOffer) return;
    const latest = offers.find(o => o.offerId === hoveredOffer.offer.offerId);
    if (!latest) setHoveredOffer(null);
    else if (latest !== hoveredOffer.offer) {
      setHoveredOffer(prev => (prev ? { ...prev, offer: latest } : null));
    }
  }, [offers, hoveredOffer]);

  const isMaker = activeOffer?.makerUsername === user.username;
  const isBuyer = activeOffer?.buyerUsername === user.username;
  const isSpectatingAdmin = Boolean(activeOffer && isStaffRank(user.rank) && !isMaker && !isBuyer);

  function pushBuyerProposal(items: TradeItemRef[], gold: number, blue: number) {
    if (!activeOffer || !isBuyer || activeOffer.buyerLocked) return;
    setBuyerDraftItems(items);
    setBuyerDraftGold(gold);
    setBuyerDraftBlue(blue);
    socket?.emit('market:propose', {
      offerId: activeOffer.offerId,
      items,
      gold,
      blue,
    });
  }

  return (
    <div className="relative w-screen h-dvh overflow-y-auto md:overflow-hidden overflow-x-hidden flex flex-col select-none game-scroll bg-gradient-to-b from-[#ffae00] via-[#f79500] to-[#d97706]">
      <canvas ref={bgRef} className="fixed inset-0 w-full h-full pointer-events-none opacity-[0.06]" />

      <div className="relative z-10 w-full max-w-[1220px] mx-auto flex-1 md:h-full flex flex-col p-2 sm:p-3 [@media(max-height:500px)]:p-1.5 gap-1.5">
        {/* TOP WARM AMBER HEADER */}
        <div className="flex flex-wrap items-center justify-between gap-2 px-1 pt-0.5 pb-1">
          <div className="flex flex-wrap items-center gap-2 sm:gap-5">
            <h1 className="font-display text-2xl sm:text-4xl lg:text-[42px] font-black tracking-tight text-[#1c1306] leading-none drop-shadow-[0_2px_0_rgba(255,220,120,0.45)]">
              MARKETPLACE
            </h1>

            <div className="flex flex-col items-start sm:items-center leading-tight">
              <span className="font-display text-sm sm:text-xl font-extrabold text-[#1c1306] tracking-tight">
                ({activeDealCount} {activeDealCount === 1 ? 'deal' : 'deals'} · {offers.length} open)
              </span>
              <div className="flex items-center gap-1 flex-wrap mt-0.5">
                {isStaffRank(user.rank) ? (
                  SECTORS.map(sec => (
                    <button
                      key={sec.id}
                      onClick={() => {
                        sound.click();
                        if (sec.id !== sectorId) onSwitchSector(sec.id);
                      }}
                      className={`px-2 py-0.5 rounded text-[11px] font-display font-bold cursor-pointer transition-colors border ${
                        sec.id === sectorId
                          ? 'bg-[#3f2c07] text-amber-300 border-[#241904]'
                          : 'bg-[#7d4e06]/45 text-[#1c1306] hover:bg-[#5e3904]/60 border-[#5b3b09]/40'
                      }`}
                    >
                      {sec.label}
                    </button>
                  ))
                ) : (
                  <span className="text-xs sm:text-sm font-bold text-[#3f2c07]">
                    {SECTORS.find(s => s.id === sectorId)?.label || sectorId}
                  </span>
                )}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2">
            <button
              type="button"
              disabled={privacyBusy || !token}
              onClick={async () => {
                if (!token || privacyBusy) return;
                sound.click();
                setPrivacyBusy(true);
                try {
                  const res = await apiFetch<{ user: UserProfile; hideInventory: boolean }>('/api/player/privacy', {
                    method: 'POST',
                    token,
                    body: { hideInventory: !user.hideInventory },
                  });
                  if (res?.user) onUserUpdate?.(res.user);
                  notify(res.hideInventory ? 'Inventory & Coins locked (Outfit only visible)' : 'Inventory & Coins unlocked for inspection');
                } catch {
                  notify('Could not update privacy lock');
                } finally {
                  setPrivacyBusy(false);
                }
              }}
              title="Toggle hiding your inventory & coins from player inspection"
              className={`arcade-btn h-8 sm:h-10 px-2.5 sm:px-3 rounded-lg border-2 font-display text-xs font-bold flex items-center gap-1.5 cursor-pointer shadow-md ${
                user.hideInventory
                  ? 'bg-[#3d2a08] border-[#facc15] text-amber-300'
                  : 'bg-[#4f380b]/90 border-[#2f2106] text-amber-100 hover:bg-[#3e2b08]'
              }`}
            >
              {user.hideInventory ? <Lock className="w-3.5 h-3.5" /> : <Unlock className="w-3.5 h-3.5 text-emerald-400" />}
              <span className="hidden sm:inline">{user.hideInventory ? 'Inv Locked' : 'Hide Inv'}</span>
            </button>

            <div className="flex items-center gap-2 px-2.5 sm:px-3 h-8 sm:h-10 rounded-lg bg-[#2e2006]/90 border-2 border-[#6e4f0e] text-xs font-num font-bold text-white shadow-md">
              <span className="text-amber-300">🪙 {user.gold}</span>
              <span className="text-sky-300">💎 {user.blue}</span>
            </div>

            <button
              onClick={() => {
                sound.click();
                onLeave();
              }}
              className="arcade-btn h-8 sm:h-10 px-3 sm:px-5 rounded-lg bg-gradient-to-b from-[#22ee00] via-[#11d400] to-[#00a800] border-2 border-[#0c7a00] text-white font-display text-xs sm:text-base font-extrabold shadow-[0_3px_0_#095900,0_6px_12px_rgba(0,0,0,0.3)] cursor-pointer whitespace-nowrap drop-shadow-[0_1px_1px_rgba(0,0,0,0.5)]"
            >
              &lt; Back To Menu
            </button>
          </div>
        </div>

        {/* MAIN OLIVE-BROWN OUTER FRAME */}
        <div className="flex-1 min-h-0 flex flex-col gap-2.5 rounded-2xl bg-[#48360b] border-[3px] border-[#614a10] p-2.5 sm:p-3 shadow-[0_10px_28px_rgba(0,0,0,0.45),inset_0_2px_0_rgba(255,214,102,0.18)]">
          {/* MIDDLE AREA: LEFT OFFERS + RIGHT TRADERS ONLINE */}
          <div className="flex-1 min-h-0 grid grid-cols-1 md:grid-cols-12 gap-2.5 sm:gap-3">
            {/* LEFT: MAHOGANY OFFERS BOARD + FILTER BAR */}
            <div className="md:col-span-8 lg:col-span-9 flex flex-col min-h-[210px] md:min-h-0 gap-2">
              <div className="flex-1 min-h-[160px] md:min-h-0 flex flex-col rounded-xl overflow-hidden bg-gradient-to-b from-[#5d260c] via-[#53210a] to-[#431907] border-2 border-[#361406] shadow-[inset_0_3px_10px_rgba(0,0,0,0.5)]">
                <div className="px-3.5 pt-2 pb-1.5 flex items-center justify-between gap-2 border-b border-black/30 bg-black/15">
                  <span className="font-display text-sm sm:text-lg font-black tracking-wide text-white uppercase drop-shadow-[0_1px_2px_rgba(0,0,0,0.8)]">
                    OFFERS
                  </span>
                  <span className="text-[10px] sm:text-xs font-bold text-amber-200/90 truncate">
                    {myActiveOffer
                      ? 'Your offer is live — hover any tile for details or click to manage'
                      : 'Hover any tile for details & coins · Click to negotiate'}
                  </span>
                </div>

                {/* Compact Glossy Offer Tiles Grid */}
                <div
                  className="relative flex-1 min-h-0 overflow-y-auto game-scroll p-2.5 sm:p-3"
                  onScroll={() => {
                    if (hoveredOffer) setHoveredOffer(null);
                  }}
                >
                  {visibleOffers.length === 0 ? (
                    <div className="h-full min-h-[140px] flex flex-col items-center justify-center text-center py-6 text-amber-100/90">
                      <p className="font-display text-lg font-bold text-white drop-shadow">
                        No active offers match your filters.
                      </p>
                      <p className="text-xs text-amber-200/75 mt-1">
                        Click &ldquo;Make Offer&rdquo; below to list an item from your inventory!
                      </p>
                    </div>
                  ) : (
                    <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2.5">
                      {visibleOffers.map(offer => {
                        const rarity = getItemRarity(offer.makerItem);
                        const rarityMeta = getRarityMeta(rarity);
                        const mine = offer.makerUsername === user.username;
                        const busyWithOther = Boolean(offer.buyerUsername && offer.buyerUsername !== user.username);
                        const makerQty = offer.makerItems?.length || 1;
                        return (
                          <div
                            key={offer.offerId}
                            role="button"
                            tabIndex={0}
                            onMouseEnter={e => {
                              const rect = e.currentTarget.getBoundingClientRect();
                              setHoveredOffer({
                                offer,
                                rect: {
                                  left: rect.left,
                                  top: rect.top,
                                  right: rect.right,
                                  bottom: rect.bottom,
                                  width: rect.width,
                                  height: rect.height,
                                },
                              });
                            }}
                            onMouseLeave={() => {
                              setHoveredOffer(cur => (cur?.offer.offerId === offer.offerId ? null : cur));
                            }}
                            onFocus={e => {
                              const rect = e.currentTarget.getBoundingClientRect();
                              setHoveredOffer({
                                offer,
                                rect: {
                                  left: rect.left,
                                  top: rect.top,
                                  right: rect.right,
                                  bottom: rect.bottom,
                                  width: rect.width,
                                  height: rect.height,
                                },
                              });
                            }}
                            onBlur={() => {
                              setHoveredOffer(cur => (cur?.offer.offerId === offer.offerId ? null : cur));
                            }}
                            onClick={() => {
                              sound.click();
                              if (busyWithOther && !isStaffRank(user.rank)) {
                                notify(`Offer is busy — ${offer.makerUsername} is negotiating with ${offer.buyerUsername}.`);
                                return;
                              }
                              if (busyWithOther && isStaffRank(user.rank)) {
                                socket?.emit('admin:spectate_offer', { offerId: offer.offerId });
                                return;
                              }
                              setHoveredOffer(null);
                              socket?.emit('market:enter_offer', { offerId: offer.offerId });
                            }}
                            onKeyDown={e => {
                              if (e.key === 'Enter' || e.key === ' ') {
                                e.preventDefault();
                                e.currentTarget.click();
                              }
                            }}
                            className={`group relative h-[60px] rounded-xl overflow-hidden flex items-center gap-2 px-2 bg-gradient-to-b from-[#2f2f2f] via-[#111111] to-[#050505] border text-white shadow-[0_3px_8px_rgba(0,0,0,0.65),inset_0_1px_0_rgba(255,255,255,0.22)] transition-all select-none outline-none focus-visible:ring-2 focus-visible:ring-amber-300 ${
                              mine
                                ? 'border-amber-300 ring-2 ring-amber-400/75 cursor-pointer hover:brightness-110 hover:-translate-y-0.5'
                                : busyWithOther
                                  ? 'border-red-900/80 cursor-pointer'
                                  : 'border-white/15 cursor-pointer hover:border-amber-300/60 hover:brightness-110 hover:-translate-y-0.5'
                            }`}
                          >
                            {/* Glossy top sheen */}
                            <div className="absolute inset-x-0 top-0 h-[44%] bg-gradient-to-b from-white/14 to-transparent pointer-events-none" />

                            {/* Item Icon in Crisp Rarity Square */}
                            <div
                              className={`relative z-10 w-[44px] h-[44px] rounded-lg border-2 bg-[#0b0b0c] flex items-center justify-center shrink-0 ${
                                rarityMeta.borderClass
                              } ${busyWithOther ? 'opacity-50 grayscale-[35%]' : ''}`}
                            >
                              <ItemBadgeIcon item={offer.makerItem} size={36} />
                              {makerQty > 1 && (
                                <span className="absolute -bottom-1 -right-1 px-1 rounded bg-emerald-500 text-slate-950 font-num text-[9px] font-black border border-black leading-tight">
                                  ×{makerQty}
                                </span>
                              )}
                            </div>

                            {/* Maker Username & Subtle Indicator */}
                            <div className={`relative z-10 min-w-0 flex-1 pr-1 ${busyWithOther ? 'opacity-45' : ''}`}>
                              <div className="font-display font-bold text-xs sm:text-[13px] text-white truncate leading-tight">
                                {offer.makerUsername}
                              </div>
                              <div className="flex items-center gap-1 mt-0.5 min-w-0">
                                <span className="text-[10px] text-slate-300/85 truncate leading-none">
                                  {offer.makerGold > 0 || offer.makerBlue > 0 ? (
                                    <span className="font-num font-bold text-amber-300">
                                      {offer.makerGold > 0 ? `+${offer.makerGold}🪙 ` : ''}
                                      {offer.makerBlue > 0 ? `+${offer.makerBlue}💎` : ''}
                                    </span>
                                  ) : (
                                    <span className={`font-semibold ${rarityMeta.textClass}`}>{offer.category}</span>
                                  )}
                                </span>
                                {mine && (
                                  <span className="px-1 rounded bg-amber-400 text-slate-950 text-[8px] font-black leading-tight shrink-0">
                                    {offer.buyerUsername ? 'LIVE' : 'YOU'}
                                  </span>
                                )}
                              </div>
                            </div>

                            {/* Staff Spectate Eye Button */}
                            {isStaffRank(user.rank) && !mine && (
                              <button
                                type="button"
                                onClick={e => {
                                  e.stopPropagation();
                                  sound.click();
                                  setHoveredOffer(null);
                                  socket?.emit('admin:spectate_offer', { offerId: offer.offerId });
                                }}
                                title="Admin Spectate & Chat"
                                className="absolute top-1 right-1 z-30 w-5 h-5 rounded bg-purple-700/90 hover:bg-purple-500 border border-purple-300/50 text-white flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity cursor-pointer"
                              >
                                <Eye className="w-3 h-3" />
                              </button>
                            )}

                            {/* Bold Red X Overlay When Busy / Negotiating */}
                            {busyWithOther && (
                              <svg
                                viewBox="0 0 100 60"
                                preserveAspectRatio="none"
                                className="absolute inset-0 w-full h-full pointer-events-none z-20 drop-shadow-[0_1px_2px_rgba(0,0,0,0.9)]"
                              >
                                <line
                                  x1="12"
                                  y1="8"
                                  x2="88"
                                  y2="52"
                                  stroke="#ef4444"
                                  strokeWidth="7"
                                  strokeLinecap="round"
                                />
                                <line
                                  x1="88"
                                  y1="8"
                                  x2="12"
                                  y2="52"
                                  stroke="#ef4444"
                                  strokeWidth="7"
                                  strokeLinecap="round"
                                />
                              </svg>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>

              {/* BOTTOM OFFERS BAR: Make Offer / Close Offer + 6 Colored Category Checkboxes */}
              <div className="px-1.5 py-1 flex flex-wrap items-center justify-between gap-2.5">
                {myActiveOffer ? (
                  <button
                    onClick={() => {
                      sound.click();
                      socket?.emit('market:cancel_offer', { offerId: myActiveOffer.offerId });
                    }}
                    className="arcade-btn h-10 sm:h-11 px-5 sm:px-7 rounded-xl bg-gradient-to-b from-[#ff3b30] via-[#e11d1d] to-[#a90f0f] border-2 border-[#6e0808] text-white font-display text-sm sm:text-lg font-extrabold flex items-center gap-1.5 shadow-[0_3px_0_#590606,0_5px_12px_rgba(0,0,0,0.35)] cursor-pointer"
                  >
                    <X className="w-4 h-4 stroke-[3]" />
                    <span>Close Offer</span>
                  </button>
                ) : (
                  <button
                    onClick={() => {
                      sound.click();
                      setNewItem(tradeableItems[0] || null);
                      setNewQty(1);
                      setNewGold(0);
                      setNewBlue(0);
                      setNewNote('');
                      setShowMakeOffer(true);
                    }}
                    className="arcade-btn h-10 sm:h-11 px-5 sm:px-7 rounded-xl bg-gradient-to-b from-[#22ee00] via-[#12d400] to-[#009c00] border-2 border-[#0b6f00] text-white font-display text-sm sm:text-lg font-extrabold flex items-center gap-1.5 shadow-[0_3px_0_#074d00,0_5px_12px_rgba(0,0,0,0.35)] cursor-pointer drop-shadow-[0_1px_1px_rgba(0,0,0,0.45)]"
                  >
                    <span>Make Offer</span>
                  </button>
                )}

                <div className="flex flex-wrap items-center gap-2 sm:gap-3.5">
                  <span className="font-display text-xs sm:text-base font-bold text-[#f4ead1] mr-0.5 drop-shadow">
                    Item types:
                  </span>
                  {CATEGORIES.map(cat => {
                    const checked = enabledCats[cat.id];
                    return (
                      <button
                        key={cat.id}
                        type="button"
                        onClick={() => {
                          sound.click();
                          setEnabledCats(prev => ({ ...prev, [cat.id]: !prev[cat.id] }));
                        }}
                        className="flex flex-col items-center gap-0.5 cursor-pointer group"
                      >
                        <span className="text-[10px] sm:text-xs font-bold text-[#e5dcc5] leading-none group-hover:text-white">
                          {cat.label}
                        </span>
                        <span
                          className={`w-6 h-6 sm:w-7 sm:h-7 rounded-[4px] border-[2.5px] ${cat.boxBorder} flex items-center justify-center transition-all shadow-inner ${
                            checked ? cat.checkBg : 'bg-[#1a1306]/85'
                          }`}
                        >
                          {checked && <Check className="w-4 h-4 text-[#120d04] stroke-[4]" />}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* RIGHT: OLIVE-CHARCOAL TRADERS ONLINE PANEL WITH SEARCH + FULL SKIN BANNERS */}
            <div className="md:col-span-4 lg:col-span-3 flex flex-col min-h-[150px] max-h-60 md:max-h-none md:min-h-0 rounded-xl overflow-hidden bg-[#3c3b19] border-2 border-[#2a2910] shadow-[inset_0_2px_6px_rgba(0,0,0,0.45)]">
              <div className="px-3 pt-2 pb-1.5 flex items-center justify-between gap-2 bg-[#323115]">
                <span className="font-display text-xs sm:text-base font-black tracking-wide text-white uppercase drop-shadow">
                  TRADERS ONLINE
                </span>
                <span className="px-1.5 py-0.5 rounded bg-black/40 font-num text-[11px] font-bold text-amber-300 border border-white/10">
                  {filteredTraders.length === traders.length ? traders.length : `${filteredTraders.length}/${traders.length}`}
                </span>
              </div>

              {/* Trader Search Input */}
              <div className="px-2 pb-2 pt-1 bg-[#323115] border-b border-black/35">
                <div className="relative flex items-center">
                  <Search className="w-3.5 h-3.5 text-amber-200/70 absolute left-2 pointer-events-none" />
                  <input
                    type="text"
                    value={traderSearch}
                    onChange={e => setTraderSearch(e.target.value)}
                    placeholder="Search traders..."
                    className="w-full h-7 pl-7 pr-6 rounded-md bg-[#181709] border border-[#5a5827] text-xs text-white placeholder:text-amber-100/45 focus:outline-none focus:border-amber-400"
                  />
                  {traderSearch && (
                    <button
                      type="button"
                      onClick={() => setTraderSearch('')}
                      aria-label="Clear trader search"
                      className="absolute right-1.5 text-amber-200/70 hover:text-white cursor-pointer"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  )}
                </div>
              </div>

              <div className="flex-1 min-h-0 overflow-y-auto game-scroll bg-[#121107] divide-y divide-black/70">
                {filteredTraders.length === 0 ? (
                  <div className="px-3 py-6 text-center text-xs text-amber-100/60">
                    No traders match &ldquo;{traderSearch}&rdquo;
                  </div>
                ) : (
                  filteredTraders.map(tr => {
                    const isMe = tr.username === user.username;
                    const skinDef = getSkinDef(tr.skin);
                    const skinTheme = getSkinCardTheme(tr.skin);
                    const marketBanner = skinDef?.marketImageUrl;
                    return (
                      <div
                        key={tr.socketId}
                        className={`relative px-2 py-1.5 flex items-center justify-between gap-1.5 overflow-hidden ${
                          marketBanner
                            ? 'text-white'
                            : `${skinTheme.cardClass} ${skinTheme.textPrimary}`
                        } ${isMe ? 'ring-2 ring-inset ring-amber-300' : ''}`}
                      >
                        {marketBanner && (
                          <>
                            <img
                              src={marketBanner}
                              alt={skinDef.name}
                              referrerPolicy="no-referrer"
                              className="absolute inset-0 w-full h-full object-cover pointer-events-none"
                            />
                            <div className="absolute inset-0 bg-gradient-to-r from-black/55 via-black/35 to-black/55 pointer-events-none" />
                          </>
                        )}

                        <button
                          type="button"
                          onClick={() => {
                            sound.click();
                            setInspectTarget(tr.username);
                          }}
                          title={`Click to inspect ${tr.username}'s outfit & items`}
                          className="relative z-10 flex items-center gap-2 min-w-0 flex-1 text-left cursor-pointer hover:opacity-95"
                        >
                          <div className="rounded-md overflow-hidden border border-white/25 bg-black/35 shrink-0">
                            <SkinThumb skinId={tr.skin} size={28} />
                          </div>
                          <div className="min-w-0">
                            <div className="font-display font-bold text-[13px] truncate leading-tight flex items-center gap-1 drop-shadow-[0_1px_1px_rgba(0,0,0,0.8)]">
                              <span className="truncate">{tr.username}</span>
                              {canViewPlayerIds && typeof tr.playerId === 'number' && (
                                <span className="font-mono text-[9px] text-amber-300 shrink-0">
                                  {formatPlayerId(tr.playerId)}
                                </span>
                              )}
                              {tr.hideInventory && <Lock className="w-3 h-3 text-amber-300 shrink-0" />}
                              {isMe && (
                                <span className="text-[8px] px-1 rounded bg-black/60 text-amber-300 font-extrabold shrink-0">
                                  YOU
                                </span>
                              )}
                            </div>
                            <div
                              className={`text-[10px] font-bold truncate drop-shadow-[0_1px_1px_rgba(0,0,0,0.75)] ${
                                marketBanner ? 'text-slate-100' : skinTheme.textMuted
                              }`}
                            >
                              {skinDef?.name || tr.skin} · Lv.{tr.level}
                            </div>
                          </div>
                        </button>

                        <div className="relative z-10 flex items-center gap-1 shrink-0">
                          {isStaffRank(user.rank) && !isMe && (
                            <>
                              <button
                                type="button"
                                title={`Mute/Unmute ${tr.username}`}
                                onClick={() => {
                                  sound.click();
                                  socket?.emit('market:admin_moderate', { targetUsername: tr.username, action: 'mute' });
                                }}
                                className="w-5 h-5 rounded bg-orange-600 hover:bg-orange-500 border border-black/80 text-white flex items-center justify-center cursor-pointer"
                              >
                                <MessageSquareOff className="w-3 h-3" />
                              </button>
                              <button
                                type="button"
                                title={`Kick ${tr.username}`}
                                onClick={() => {
                                  sound.click();
                                  socket?.emit('market:admin_moderate', { targetUsername: tr.username, action: 'kick' });
                                }}
                                className="w-5 h-5 rounded bg-rose-700 hover:bg-rose-600 border border-black/80 text-white flex items-center justify-center cursor-pointer"
                              >
                                <UserX className="w-3 h-3" />
                              </button>
                            </>
                          )}
                          <StaffRankBadge rank={tr.rank} compact />
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          </div>

          {/* BOTTOM CHAT TERMINAL WITH SUBTLE SPEECH BUBBLE WATERMARKS */}
          <div className="flex flex-col gap-1.5 shrink-0">
            <div className="relative h-28 sm:h-36 [@media(max-height:500px)]:h-24 rounded-xl overflow-hidden bg-[#0a0704] border-2 border-[#261c08] shadow-[inset_0_3px_12px_rgba(0,0,0,0.85)]">
              {/* Speech Bubble Watermarks matching screenshot */}
              <svg
                viewBox="0 0 120 100"
                className="absolute left-3 bottom-1 w-24 h-20 text-white/[0.045] pointer-events-none select-none"
                fill="currentColor"
              >
                <path d="M60 10C29 10 8 27 8 48c0 12 7 23 19 30l-5 16 20-10c6 1 12 2 18 2 31 0 52-17 52-38S91 10 60 10z" />
              </svg>
              <svg
                viewBox="0 0 160 100"
                className="absolute right-4 bottom-2 w-40 h-24 text-white/[0.045] pointer-events-none select-none"
                fill="currentColor"
              >
                <path d="M80 10c42 0 72 17 72 38 0 14-12 26-31 32l8 16-26-11c-7 1-15 1-23 1-42 0-72-17-72-38S38 10 80 10z" />
              </svg>

              <div
                ref={chatBoxRef}
                className="relative z-10 h-full overflow-y-auto game-scroll px-3.5 py-2 space-y-1 font-mono text-xs sm:text-sm"
              >
                {chatLog.map(m => (
                  <div key={m.id} className="leading-snug break-words">
                    {m.isSystem ? (
                      <span className={m.isAdmin ? 'text-rose-400 font-bold' : 'text-[#38bdf8] font-semibold'}>
                        {m.isAdmin ? '[ADMIN ALERT] ' : ''}
                        {m.text}
                      </span>
                    ) : (
                      <>
                        <button
                          type="button"
                          onClick={() => {
                            if (canViewPlayerIds) {
                              copyPlayerIdToClipboard(m.playerId, m.username, msg => {
                                setToast(msg);
                                window.setTimeout(() => setToast(''), 2500);
                              });
                            }
                            setInspectTarget(m.username);
                          }}
                          title={canViewPlayerIds ? 'Click to copy Player ID & Inspect' : `Inspect ${m.username}`}
                          className="inline-flex items-center gap-1 text-amber-300 font-bold mr-1.5 hover:underline cursor-pointer"
                        >
                          <StaffRankBadge rank={m.rank} compact />
                          <span>{m.username}</span>
                          <span>:</span>
                        </button>
                        <span className="text-slate-100">{m.text}</span>
                      </>
                    )}
                  </div>
                ))}
              </div>
            </div>

            <form
              onSubmit={e => {
                e.preventDefault();
                const clean = chatInput.trim();
                if (!clean || !socket) return;
                socket.emit('market:chat', { text: clean });
                setChatInput('');
              }}
              className="rounded-xl bg-[#1a1408] border-2 border-[#35290d] flex items-center overflow-hidden shadow-inner focus-within:border-amber-400/80"
            >
              <input
                type="text"
                value={chatInput}
                onChange={e => setChatInput(e.target.value)}
                maxLength={160}
                placeholder={
                  isStaffRank(user.rank)
                    ? 'Say something... (Staff cmds: /clear, /alert <msg>, /kick, /give...)'
                    : 'Say something...'
                }
                className="flex-1 bg-transparent px-3.5 py-2 text-xs sm:text-sm text-white placeholder:text-amber-100/40 focus:outline-none"
              />
              <button
                type="submit"
                className="px-4 py-2 text-xs font-bold text-emerald-400 hover:text-emerald-300 flex items-center gap-1 cursor-pointer"
              >
                <Send className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Send</span>
              </button>
            </form>
          </div>
        </div>
      </div>

      {/* FLOATING HOVER TOOLTIP WITH FULL OFFER DETAILS */}
      {hoveredOffer && (() => {
        const o = hoveredOffer.offer;
        const r = hoveredOffer.rect;
        const rarity = getItemRarity(o.makerItem);
        const rarityMeta = getRarityMeta(rarity);
        const catStyle = CATEGORIES.find(c => c.id === o.category) || CATEGORIES[0];
        const mine = o.makerUsername === user.username;
        const busyWithOther = Boolean(o.buyerUsername && o.buyerUsername !== user.username);
        const makerQty = o.makerItems?.length || 1;
        const tooltipW = 264;
        const vw = typeof window !== 'undefined' ? window.innerWidth : 1200;
        const vh = typeof window !== 'undefined' ? window.innerHeight : 800;
        const left = Math.max(10, Math.min(vw - tooltipW - 10, r.left + r.width / 2 - tooltipW / 2));
        const showAbove = r.top > 190 && r.bottom + 185 > vh;
        const top = showAbove ? Math.max(10, r.top - 10) : Math.min(vh - 180, r.bottom + 8);
        return (
          <div
            style={{
              left,
              top,
              width: tooltipW,
              transform: showAbove ? 'translateY(-100%)' : undefined,
            }}
            className={`fixed z-[75] pointer-events-none rounded-2xl bg-[#160e07]/95 backdrop-blur-md border-2 p-3 text-white shadow-[0_14px_34px_rgba(0,0,0,0.75)] space-y-2 ${rarityMeta.borderClass}`}
          >
            <div className="flex items-start gap-2.5">
              <div className={`w-12 h-12 rounded-xl border-2 bg-black flex items-center justify-center shrink-0 ${rarityMeta.borderClass}`}>
                <ItemBadgeIcon item={o.makerItem} size={40} />
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1 flex-wrap">
                  <span className={`px-1.5 py-0.5 rounded text-[9px] font-extrabold uppercase ${catStyle.tagBg}`}>
                    {o.category}
                  </span>
                  <span className={`px-1.5 py-0.5 rounded text-[9px] font-bold uppercase border ${rarityMeta.badgeClass}`}>
                    {rarityMeta.label}
                  </span>
                </div>
                <div className="font-display font-bold text-sm text-amber-200 leading-tight mt-0.5 break-words">
                  {o.makerItem.name}
                  {makerQty > 1 ? ` ×${makerQty}` : ''}
                </div>
              </div>
            </div>

            <div className="flex items-center justify-between gap-2 text-xs bg-black/35 rounded-lg px-2 py-1.5 border border-white/10">
              <div className="flex items-center gap-1.5 min-w-0">
                <SkinThumb skinId={o.makerSkin} size={20} />
                <StaffRankBadge rank={o.makerRank} compact />
                <span className="font-bold text-sky-300 truncate">{o.makerUsername}</span>
              </div>
              <span className="text-[10px] text-slate-400 shrink-0">Maker</span>
            </div>

            {(o.makerGold > 0 || o.makerBlue > 0) && (
              <div className="flex items-center gap-2 text-xs font-num font-bold bg-amber-950/45 border border-amber-400/35 rounded-lg px-2 py-1">
                <span className="text-[10px] font-sans uppercase text-amber-200/80">Includes:</span>
                {o.makerGold > 0 && <span className="text-amber-300">+{o.makerGold} 🪙</span>}
                {o.makerBlue > 0 && <span className="text-sky-300">+{o.makerBlue} 💎 TC</span>}
              </div>
            )}

            {o.note && (
              <div className="text-[11px] text-amber-100/85 italic bg-black/30 rounded-lg px-2 py-1 border-l-2 border-amber-400/70 break-words">
                &ldquo;{o.note}&rdquo;
              </div>
            )}

            <div
              className={`text-[11px] font-bold px-2 py-1 rounded-lg text-center border ${
                busyWithOther
                  ? 'bg-red-950/75 border-red-500/60 text-red-200'
                  : mine
                    ? 'bg-amber-950/75 border-amber-400/60 text-amber-200'
                    : 'bg-emerald-950/75 border-emerald-400/60 text-emerald-200'
              }`}
            >
              {busyWithOther
                ? o.buyerLocked
                  ? `Locked with ${o.buyerUsername}`
                  : `Negotiating with ${o.buyerUsername}`
                : mine
                  ? o.buyerUsername
                    ? `With ${o.buyerUsername} — Click to Manage`
                    : 'Your Offer — Click to Manage'
                  : 'Open Offer — Click to Enter'}
            </div>
          </div>
        );
      })()}

      {/* MAKE OFFER MODAL */}
      {showMakeOffer && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-md flex items-center justify-center p-4">
          <div className="w-full max-w-lg rounded-3xl bg-slate-900/95 border border-emerald-400/50 p-5 text-white shadow-2xl space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-2xl font-bold text-emerald-300">Post Marketplace Offer</h2>
              <button
                onClick={() => setShowMakeOffer(false)}
                className="w-8 h-8 rounded-full bg-rose-600/90 hover:bg-rose-500 border border-white/20 flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-300 mb-1.5">Offer Category</label>
              <div className="grid grid-cols-3 sm:grid-cols-6 gap-1.5">
                {CATEGORIES.map(cat => (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => setNewCategory(cat.id)}
                    className={`py-1.5 rounded-lg border-2 text-xs font-bold uppercase cursor-pointer ${
                      newCategory === cat.id
                        ? `${cat.boxBorder} ${cat.tagBg}`
                        : 'border-slate-700 bg-slate-800 text-slate-300'
                    }`}
                  >
                    {cat.label}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between mb-1.5 gap-2">
                <label className="block text-xs font-bold text-slate-300">
                  Select Owned Item to Trade ({tradeableItems.length} available)
                </label>
                {newItem && (
                  <div className="flex items-center gap-1.5">
                    <span className="text-xs font-bold text-emerald-300 truncate max-w-[140px]">
                      {newItem.name}
                    </span>
                    <button
                      type="button"
                      disabled={newQty <= 1}
                      onClick={() => setNewQty(q => Math.max(1, q - 1))}
                      className="w-5 h-5 rounded bg-slate-700 hover:bg-slate-600 disabled:opacity-35 flex items-center justify-center cursor-pointer"
                    >
                      <Minus className="w-3 h-3" />
                    </button>
                    <span className="font-num text-xs font-black text-amber-300">×{newQty}</span>
                    <button
                      type="button"
                      disabled={newQty >= Math.min(12, getItemCount(user, newItem.kind, newItem.id))}
                      onClick={() =>
                        setNewQty(q => Math.min(12, getItemCount(user, newItem.kind, newItem.id), q + 1))
                      }
                      title="Stack another copy (+)"
                      className="w-5 h-5 rounded bg-emerald-500 hover:bg-emerald-400 disabled:opacity-35 text-slate-950 flex items-center justify-center cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5 stroke-[3]" />
                    </button>
                  </div>
                )}
              </div>
              <div className="max-h-44 overflow-y-auto game-scroll flex flex-wrap gap-1.5 p-2 rounded-xl bg-slate-950 border border-slate-800">
                {tradeableItems.length === 0 ? (
                  <div className="w-full text-center py-6 text-xs text-slate-400">
                    You have no extra tradeable items in your inventory. Buy items in the Shops first!
                  </div>
                ) : (
                  tradeableItems.map(it => {
                    const selected = newItem?.kind === it.kind && newItem?.id === it.id;
                    const rar = getItemRarity(it);
                    const cnt = it.avail;
                    return (
                      <div key={`${it.kind}:${it.id}`} className="relative">
                        <button
                          type="button"
                          title={`${it.name} (${it.kind})`}
                          onClick={() => {
                            sound.click();
                            setNewItem(it);
                            setNewQty(1);
                          }}
                          className={`relative w-12 h-12 rounded-2xl border-2 flex items-center justify-center shrink-0 transition-transform hover:scale-105 cursor-pointer ${getRarityTileBorder(rar)} ${
                            selected ? 'ring-2 ring-white scale-105' : ''
                          }`}
                        >
                          <ItemBadgeIcon item={it} size={34} />
                          {cnt > 1 && (
                            <span className="absolute -bottom-0.5 -right-0.5 px-1 bg-black/85 text-amber-300 font-num text-[9px] font-extrabold rounded-tl leading-tight">
                              ×{selected ? `${newQty}/${cnt}` : cnt}
                            </span>
                          )}
                        </button>
                        {selected && cnt > 1 && newQty < Math.min(12, cnt) && (
                          <button
                            type="button"
                            onClick={e => {
                              e.stopPropagation();
                              sound.click();
                              setNewQty(q => Math.min(12, cnt, q + 1));
                            }}
                            title="Add another copy (+)"
                            className="absolute -top-1.5 -right-1.5 w-5 h-5 rounded-full bg-emerald-500 hover:bg-emerald-400 border border-slate-950 text-slate-950 flex items-center justify-center shadow cursor-pointer"
                          >
                            <Plus className="w-3 h-3 stroke-[3]" />
                          </button>
                        )}
                      </div>
                    );
                  })
                )}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-bold text-amber-300 mb-1">
                  Bonus Gold (Max {user.gold})
                </label>
                <input
                  type="number"
                  min={0}
                  max={user.gold}
                  value={newGold}
                  onChange={e => setNewGold(Math.max(0, Math.min(user.gold, Math.floor(Number(e.target.value) || 0))))}
                  className="w-full px-3 py-1.5 rounded-lg bg-slate-950 border border-slate-700 font-num text-sm"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-sky-300 mb-1">
                  Bonus Blue (Max {user.blue})
                </label>
                <input
                  type="number"
                  min={0}
                  max={user.blue}
                  value={newBlue}
                  onChange={e => setNewBlue(Math.max(0, Math.min(user.blue, Math.floor(Number(e.target.value) || 0))))}
                  className="w-full px-3 py-1.5 rounded-lg bg-slate-950 border border-slate-700 font-num text-sm"
                />
              </div>
            </div>

            <div>
              <label className="block text-[11px] font-bold text-slate-300 mb-1">Note / Wanted (Optional)</label>
              <input
                type="text"
                maxLength={72}
                value={newNote}
                onChange={e => setNewNote(e.target.value)}
                placeholder="e.g. Looking for wings or 200 gold"
                className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-700 text-xs"
              />
            </div>

            <button
              disabled={!newItem}
              onClick={() => {
                if (!newItem || !socket) return;
                const count = Math.max(1, Math.min(12, newQty));
                socket.emit('market:post_offer', {
                  category: newCategory,
                  item: newItem,
                  items: Array.from({ length: count }, () => newItem),
                  gold: newGold,
                  blue: newBlue,
                  note: newNote,
                });
              }}
              className="arcade-btn w-full py-2.5 rounded-xl bg-gradient-to-b from-emerald-400 to-green-600 border-2 border-slate-950 text-slate-950 font-display text-base font-extrabold cursor-pointer disabled:opacity-45"
            >
              Post Offer Now
            </button>
          </div>
        </div>
      )}

      {/* OFFER NEGOTIATION / DEAL PANEL */}
      {activeOffer && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-md flex items-center justify-center p-2.5 sm:p-4">
          <div className="w-full max-w-4xl max-h-[92dvh] flex flex-col rounded-3xl bg-slate-900/95 border border-amber-400/50 text-white shadow-2xl overflow-hidden">
            {/* Header */}
            <div className="px-4 py-3 bg-slate-950/90 border-b border-white/10 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Coins className="w-5 h-5 text-amber-400" />
                <h3 className="font-display text-lg sm:text-xl font-bold">
                  Offer Deal · {activeOffer.makerUsername} vs {activeOffer.buyerUsername || 'Waiting for Buyer...'}
                </h3>
                {activeOffer.buyerLocked && (
                  <span className="px-2 py-0.5 rounded bg-amber-500 text-slate-950 text-xs font-extrabold flex items-center gap-1">
                    <Lock className="w-3 h-3" /> BUYER LOCKED
                  </span>
                )}
                {isSpectatingAdmin && (
                  <span className="px-2 py-0.5 rounded bg-purple-600 text-white text-xs font-bold flex items-center gap-1">
                    <Shield className="w-3 h-3" /> ADMIN SPECTATING
                  </span>
                )}
              </div>

              {isSpectatingAdmin && (
                <button
                  onClick={() => {
                    socket?.emit('admin:leave_spectate', { offerId: activeOffer.offerId });
                    setActiveOffer(null);
                  }}
                  className="px-3 py-1 rounded-lg bg-slate-700 hover:bg-slate-600 text-xs font-bold cursor-pointer"
                >
                  Close Spectate
                </button>
              )}
              {isMaker && (
                <button
                  onClick={() => setActiveOffer(null)}
                  className="px-3 py-1 rounded-lg bg-slate-700 hover:bg-slate-600 text-xs font-bold cursor-pointer"
                >
                  Minimize
                </button>
              )}
            </div>

            {/* Body: Left Trade Sides | Right Private Offer Chat */}
            <div className="flex-1 min-h-0 grid grid-cols-1 md:grid-cols-12 overflow-hidden">
              {/* LEFT: Trade Sides */}
              <div className="md:col-span-7 p-4 overflow-y-auto game-scroll space-y-3 border-b md:border-b-0 md:border-r border-slate-800">
                {/* Maker Box */}
                <div className="rounded-xl bg-slate-800/80 border border-slate-700 p-3">
                  <div className="flex items-center justify-between text-xs font-bold text-amber-300 mb-2">
                    <span>MAKER: {activeOffer.makerUsername}</span>
                    {activeOffer.note && <span className="text-slate-300 italic">&ldquo;{activeOffer.note}&rdquo;</span>}
                  </div>
                  {(() => {
                    const makerQty = activeOffer.makerItems?.length || 1;
                    const makerRarity = getRarityMeta(getItemRarity(activeOffer.makerItem));
                    return (
                      <div className={`flex items-center justify-between gap-3 bg-slate-950/75 rounded-2xl p-2.5 border-2 ${makerRarity.borderClass} ${makerRarity.glowClass} ${makerRarity.shineClass}`}>
                        <div className="relative z-10 flex items-center gap-3 min-w-0">
                          <div className={`relative w-12 h-12 rounded-2xl border-2 flex items-center justify-center shrink-0 ${getRarityTileBorder(getItemRarity(activeOffer.makerItem))}`}>
                            <ItemBadgeIcon item={activeOffer.makerItem} size={38} />
                            {makerQty > 1 && (
                              <span className="absolute -bottom-1 -right-1 px-1 rounded bg-emerald-500 text-slate-950 font-num text-[10px] font-black border border-slate-950">
                                ×{makerQty}
                              </span>
                            )}
                          </div>
                          <div className="min-w-0">
                            <div className="font-display font-bold text-base text-white truncate">
                              {activeOffer.makerItem.name}{makerQty > 1 ? ` ×${makerQty}` : ''}
                            </div>
                            <div className={`text-xs font-bold ${makerRarity.textClass}`}>
                              {makerRarity.label} · {activeOffer.makerItem.kind}
                            </div>
                            {(activeOffer.makerGold > 0 || activeOffer.makerBlue > 0) && (
                              <div className="text-xs font-num font-bold text-amber-300 mt-0.5">
                                +{activeOffer.makerGold} 🪙 · +{activeOffer.makerBlue} 💎
                              </div>
                            )}
                          </div>
                        </div>

                        <span className="relative z-10 px-2.5 py-1 rounded-xl bg-slate-900/80 border border-white/10 text-[10px] font-bold text-slate-300 shrink-0">
                          Posted
                        </span>
                      </div>
                    );
                  })()}
                </div>

                {/* Buyer Box */}
                <div className="rounded-xl bg-slate-800/80 border border-slate-700 p-3 space-y-2.5">
                  <div className="flex items-center justify-between text-xs font-bold">
                    <span className="text-sky-300">
                      BUYER: {activeOffer.buyerUsername || 'No buyer yet'}
                    </span>
                    <span className="text-slate-400 font-num">
                      {activeOffer.buyerItems.length} / 12 items
                    </span>
                  </div>

                  {/* Buyer Current Offer Grid (grouped stacks with ×qty) */}
                  {(() => {
                    const groupedBuyer: Array<{ item: TradeItemRef; qty: number }> = [];
                    const map = new Map<string, { item: TradeItemRef; qty: number }>();
                    for (const it of activeOffer.buyerItems) {
                      const k = `${it.kind}:${it.id}`;
                      const cur = map.get(k);
                      if (cur) cur.qty += 1;
                      else {
                        const entry = { item: it, qty: 1 };
                        map.set(k, entry);
                        groupedBuyer.push(entry);
                      }
                    }
                    const slotCount = Math.max(6, Math.ceil(groupedBuyer.length / 3) * 3);
                    return (
                      <div className="grid grid-cols-3 gap-1.5">
                        {Array.from({ length: slotCount }).map((_, idx) => {
                          const slot = groupedBuyer[idx];
                          return (
                            <div
                              key={slot ? `${slot.item.kind}:${slot.item.id}` : `empty-${idx}`}
                              className="relative h-16 rounded-lg bg-slate-950 border border-slate-700 flex flex-col items-center justify-center p-1 text-center"
                            >
                              {slot ? (
                                <>
                                  <div className="relative">
                                    <ItemBadgeIcon item={slot.item} size={26} />
                                    {slot.qty > 1 && (
                                      <span className="absolute -bottom-1 -right-2 px-1 rounded bg-emerald-500 text-slate-950 font-num text-[9px] font-black border border-slate-950 leading-tight">
                                        ×{slot.qty}
                                      </span>
                                    )}
                                  </div>
                                  <span className="text-[10px] font-bold truncate w-full mt-0.5">
                                    {slot.item.name}
                                  </span>
                                </>
                              ) : (
                                <span className="text-[10px] text-slate-600">Empty</span>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    );
                  })()}

                  <div className="flex items-center justify-between bg-slate-950/70 rounded-lg px-3 py-1.5 text-xs font-num font-bold">
                    <span className="text-amber-300">Gold: {activeOffer.buyerGold} 🪙</span>
                    <span className="text-sky-300">Blue: {activeOffer.buyerBlue} 💎</span>
                  </div>

                  {/* Buyer Controls: Multi-Copy +/- Item Picker + Coins + Lock + Left */}
                  {isBuyer && (
                    <div className="space-y-2 pt-1 border-t border-slate-700">
                      {!activeOffer.buyerLocked && (
                        <>
                          <div className="grid grid-cols-2 gap-2">
                            <div>
                              <label className="text-[10px] text-amber-300 font-bold">Gold ({user.gold})</label>
                              <input
                                type="number"
                                min={0}
                                max={user.gold}
                                value={buyerDraftGold}
                                onChange={e => {
                                  const v = Math.max(0, Math.min(user.gold, Math.floor(Number(e.target.value) || 0)));
                                  pushBuyerProposal(buyerDraftItems, v, buyerDraftBlue);
                                }}
                                className="w-full px-2 py-1 rounded bg-slate-950 border border-slate-700 text-xs font-num"
                              />
                            </div>
                            <div>
                              <label className="text-[10px] text-sky-300 font-bold">Blue ({user.blue})</label>
                              <input
                                type="number"
                                min={0}
                                max={user.blue}
                                value={buyerDraftBlue}
                                onChange={e => {
                                  const v = Math.max(0, Math.min(user.blue, Math.floor(Number(e.target.value) || 0)));
                                  pushBuyerProposal(buyerDraftItems, buyerDraftGold, v);
                                }}
                                className="w-full px-2 py-1 rounded bg-slate-950 border border-slate-700 text-xs font-num"
                              />
                            </div>
                          </div>

                          <div className="max-h-36 overflow-y-auto game-scroll grid grid-cols-1 sm:grid-cols-2 gap-1.5 p-2 rounded-lg bg-slate-950 border border-slate-800">
                            {tradeableItems.length === 0 ? (
                              <div className="col-span-full text-center py-3 text-[11px] text-slate-500">
                                No tradeable items in inventory — offer Gold or Blue Coins!
                              </div>
                            ) : (
                              tradeableItems.map(it => {
                                const qty = buyerDraftItems.filter(x => x.kind === it.kind && x.id === it.id).length;
                                const rar = getItemRarity(it);
                                const avail = it.avail;
                                return (
                                  <div
                                    key={`${it.kind}:${it.id}`}
                                    className={`rounded-lg border p-1.5 flex items-center justify-between gap-1.5 text-[11px] ${
                                      qty > 0
                                        ? 'bg-emerald-950/45 border-emerald-400 text-white'
                                        : 'bg-slate-900/90 border-slate-700 text-slate-200'
                                    }`}
                                  >
                                    <div className="flex items-center gap-1.5 min-w-0">
                                      <div
                                        className={`w-8 h-8 rounded-md border flex items-center justify-center shrink-0 ${getRarityTileBorder(rar)}`}
                                      >
                                        <ItemBadgeIcon item={it} size={24} />
                                      </div>
                                      <div className="min-w-0">
                                        <div className="font-bold truncate">{it.name}</div>
                                        <div className="text-[9px] font-num text-amber-300/90">
                                          Own: ×{avail}
                                        </div>
                                      </div>
                                    </div>
                                    <div className="flex items-center gap-1 shrink-0">
                                      <button
                                        type="button"
                                        disabled={qty <= 0}
                                        title="Remove 1 copy (-)"
                                        onClick={() => {
                                          const idx = buyerDraftItems.findIndex(x => x.kind === it.kind && x.id === it.id);
                                          if (idx === -1) return;
                                          sound.click();
                                          const next = [
                                            ...buyerDraftItems.slice(0, idx),
                                            ...buyerDraftItems.slice(idx + 1),
                                          ];
                                          pushBuyerProposal(next, buyerDraftGold, buyerDraftBlue);
                                        }}
                                        className="w-6 h-6 rounded-md bg-rose-700/80 hover:bg-rose-600 disabled:opacity-30 text-white flex items-center justify-center cursor-pointer"
                                      >
                                        <Minus className="w-3 h-3 stroke-[3]" />
                                      </button>
                                      <span className="font-num font-extrabold text-xs w-5 text-center text-amber-300">
                                        {qty}
                                      </span>
                                      <button
                                        type="button"
                                        disabled={qty >= avail || buyerDraftItems.length >= 12}
                                        title="Add 1 copy (+)"
                                        onClick={() => {
                                          if (qty >= avail || buyerDraftItems.length >= 12) return;
                                          sound.click();
                                          const next = [
                                            ...buyerDraftItems,
                                            { kind: it.kind, id: it.id, name: it.name },
                                          ];
                                          pushBuyerProposal(next, buyerDraftGold, buyerDraftBlue);
                                        }}
                                        className="w-6 h-6 rounded-md bg-emerald-500 hover:bg-emerald-400 disabled:opacity-30 text-slate-950 flex items-center justify-center cursor-pointer"
                                      >
                                        <Plus className="w-3.5 h-3.5 stroke-[3]" />
                                      </button>
                                    </div>
                                  </div>
                                );
                              })
                            )}
                          </div>
                        </>
                      )}

                      <div className="flex gap-2">
                        <button
                          disabled={activeOffer.buyerLocked}
                          onClick={() => socket?.emit('market:lock', { offerId: activeOffer.offerId })}
                          className="arcade-btn flex-1 py-2 rounded-xl bg-amber-400 disabled:opacity-45 text-slate-950 font-display text-sm font-extrabold flex items-center justify-center gap-1.5 cursor-pointer"
                        >
                          <Lock className="w-4 h-4" />
                          <span>{activeOffer.buyerLocked ? 'Locked (Waiting Maker)' : 'Lock'}</span>
                        </button>
                        <button
                          onClick={() => socket?.emit('market:leave_offer', { offerId: activeOffer.offerId })}
                          className="arcade-btn px-4 py-2 rounded-xl bg-rose-600 text-white font-display text-sm font-bold flex items-center justify-center gap-1 cursor-pointer"
                        >
                          <LogOut className="w-4 h-4" />
                          <span>Left</span>
                        </button>
                      </div>
                    </div>
                  )}

                  {/* Maker Controls: Kick, and once Buyer Locks => KICK, ACCEPT, UNLOCK */}
                  {isMaker && (
                    <div className="space-y-2 pt-2 border-t border-slate-700">
                      {!activeOffer.buyerUsername ? (
                        <div className="rounded-xl bg-amber-500/10 border border-amber-400/40 p-2.5 flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2 text-xs font-bold text-amber-200">
                            <span className="w-2.5 h-2.5 rounded-full bg-amber-400 animate-ping shrink-0" />
                            <span>Waiting for another trader to enter your offer...</span>
                          </div>
                          <div className="flex items-center gap-1.5">
                            <button
                              onClick={() => setActiveOffer(null)}
                              className="px-3 py-1.5 rounded-lg bg-slate-700 hover:bg-slate-600 text-xs font-bold cursor-pointer"
                            >
                              Minimize
                            </button>
                            <button
                              onClick={() => socket?.emit('market:cancel_offer', { offerId: activeOffer.offerId })}
                              className="px-3 py-1.5 rounded-lg bg-rose-700 hover:bg-rose-600 text-xs font-bold cursor-pointer"
                            >
                              Cancel Offer
                            </button>
                          </div>
                        </div>
                      ) : activeOffer.buyerLocked ? (
                        <div className="grid grid-cols-3 gap-2">
                          <button
                            onClick={() => socket?.emit('market:kick_buyer', { offerId: activeOffer.offerId })}
                            className="arcade-btn py-2 rounded-xl bg-rose-600 text-white font-display text-xs sm:text-sm font-extrabold flex items-center justify-center gap-1 cursor-pointer"
                          >
                            <UserX className="w-4 h-4" /> KICK
                          </button>
                          <button
                            onClick={() => socket?.emit('market:accept', { offerId: activeOffer.offerId })}
                            className="arcade-btn py-2 rounded-xl bg-emerald-500 text-slate-950 font-display text-xs sm:text-sm font-extrabold flex items-center justify-center gap-1 cursor-pointer"
                          >
                            <Check className="w-4 h-4 stroke-[3]" /> ACCEPT
                          </button>
                          <button
                            onClick={() => socket?.emit('market:unlock', { offerId: activeOffer.offerId })}
                            className="arcade-btn py-2 rounded-xl bg-amber-400 text-slate-950 font-display text-xs sm:text-sm font-extrabold flex items-center justify-center gap-1 cursor-pointer"
                          >
                            <Unlock className="w-4 h-4" /> UNLOCK
                          </button>
                        </div>
                      ) : (
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs text-sky-300">
                            {activeOffer.buyerUsername} is selecting items... Wait for Lock.
                          </span>
                          <button
                            onClick={() => socket?.emit('market:kick_buyer', { offerId: activeOffer.offerId })}
                            className="arcade-btn px-4 py-1.5 rounded-xl bg-rose-600 text-white font-display text-xs font-bold flex items-center gap-1 cursor-pointer"
                          >
                            <UserX className="w-3.5 h-3.5" /> Kick
                          </button>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </div>

              {/* RIGHT: Private Offer Chat */}
              <div className="md:col-span-5 flex flex-col bg-slate-950/90 min-h-[240px]">
                <div className="px-3 py-2 bg-slate-900 border-b border-slate-800 text-xs font-display font-bold text-amber-300">
                  Private Offer Chat (Maker · Buyer · Admin)
                </div>

                <div ref={offerChatBoxRef} className="flex-1 overflow-y-auto game-scroll p-3 space-y-1.5 text-xs">
                  {(activeOffer.chat || []).map(cm => (
                    <div
                      key={cm.id}
                      className={`rounded-lg px-2.5 py-1.5 break-words ${
                        cm.isSystem
                          ? 'bg-amber-500/15 border border-amber-500/35 text-amber-200 font-bold'
                          : cm.isAdmin
                            ? 'bg-purple-600/30 border border-purple-400 text-purple-100 font-bold'
                            : 'bg-slate-800 border border-slate-700 text-slate-100'
                      }`}
                    >
                      {!cm.isSystem && (
                        <button
                          type="button"
                          onClick={() => {
                            if (canViewPlayerIds || isSpectatingAdmin) {
                              copyPlayerIdToClipboard(cm.playerId, cm.username, msg => {
                                setToast(msg);
                                window.setTimeout(() => setToast(''), 2500);
                              });
                            }
                            setInspectTarget(cm.username);
                          }}
                          title={canViewPlayerIds || isSpectatingAdmin ? 'Click to copy Player ID & Inspect' : `Inspect ${cm.username}`}
                          className={`inline-flex items-center gap-1 font-bold mr-1.5 hover:underline cursor-pointer ${cm.isAdmin ? 'text-rose-300' : 'text-sky-300'}`}
                        >
                          <StaffRankBadge rank={cm.rank || (cm.isAdmin ? 'admin' : 'player')} compact />
                          <span>{cm.username}:</span>
                        </button>
                      )}
                      <span>{cm.text}</span>
                    </div>
                  ))}
                </div>

                <form
                  onSubmit={e => {
                    e.preventDefault();
                    const clean = offerChatText.trim();
                    if (!clean || !socket || !activeOffer) return;
                    const event = isSpectatingAdmin ? 'admin:offer_chat' : 'market:offer_chat';
                    socket.emit(event, { offerId: activeOffer.offerId, text: clean });
                    setOfferChatText('');
                  }}
                  className="p-2 border-t border-slate-800 flex gap-1.5 bg-slate-900"
                >
                  <input
                    type="text"
                    value={offerChatText}
                    onChange={e => setOfferChatText(e.target.value)}
                    maxLength={180}
                    placeholder={isSpectatingAdmin ? 'Send admin message to deal...' : 'Negotiate deal...'}
                    className="flex-1 px-2.5 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-xs text-white focus:outline-none focus:border-amber-400"
                  />
                  <button
                    type="submit"
                    className="px-3 py-1.5 rounded-lg bg-amber-400 text-slate-950 font-bold text-xs cursor-pointer"
                  >
                    <Send className="w-3.5 h-3.5" />
                  </button>
                </form>
              </div>
            </div>
          </div>
        </div>
      )}

      {inspectTarget && (
        <PlayerInspectorModal
          targetUsername={inspectTarget}
          currentUsername={user.username}
          currentUser={user}
          token={token}
          onClose={() => setInspectTarget(null)}
          onInviteRace={onInviteRace}
          onInviteCoinFlip={onInviteCoinFlip}
          onDirectTrade={onDirectTrade}
        />
      )}

      {toast && (
        <div className="fixed top-16 left-1/2 -translate-x-1/2 z-50 px-5 py-2 rounded-full bg-slate-950/95 border-2 border-amber-400 text-amber-300 font-display text-sm font-bold shadow-2xl">
          {toast}
        </div>
      )}
    </div>
  );
}
