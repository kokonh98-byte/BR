import { useEffect, useMemo, useState } from 'react';
import { ArrowLeftRight, Check, Lock, Plus, ShieldCheck, Unlock, X } from 'lucide-react';
import {
  DOGS,
  MYSTERY_PACK_IMAGE_URL,
  getBgDef,
  getItemCount,
  getItemDef,
  getMysteryPackDef,
  getSkinDef,
  getUserOwnedTradeableItems,
  subscribeCatalog,
} from '../data/catalog';
import type {
  ActiveTradeSession,
  OutfitCategory,
  Rarity,
  TradeItemRef,
  UserProfile,
} from '../types/game';
import { resolveServerUrl } from '../utils/api';
import { getRarityMeta } from '../utils/rarity';
import { sound } from '../utils/sound';
import { ItemThumb, SkinThumb } from './CharacterPreview';
import { StaffRankBadge } from './RankBadge';

interface TradeModalProps {
  user: UserProfile;
  incomingInvite: { tradeId: string; fromUsername: string; fromSkin: string } | null;
  activeTrade: ActiveTradeSession | null;
  onRespondInvite: (tradeId: string, accept: boolean) => void;
  onUpdateOffer: (tradeId: string, items: TradeItemRef[], gold: number, blue: number) => void;
  onToggleLock: (tradeId: string, locked: boolean) => void;
  onAcceptTrade: (tradeId: string) => void;
  onCancelTrade: (tradeId: string) => void;
}

function getTradeRarity(item: TradeItemRef): Rarity {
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

function raritySquareStyle(r: Rarity): string {
  const meta = getRarityMeta(r);
  return `${meta.borderClass} ${meta.bgClass} ${meta.shineClass}`;
}

function TradeItemBadge({ item }: { item: TradeItemRef }) {
  if (item.kind === 'pack') {
    const pack = getMysteryPackDef(item.id);
    return (
      <img
        src={resolveServerUrl(pack.imageUrl || MYSTERY_PACK_IMAGE_URL)}
        alt={item.name || pack.name || 'Mystery Pack'}
        crossOrigin="anonymous"
        decoding="async"
        referrerPolicy="no-referrer"
        className="w-8 h-8 rounded-lg border border-amber-400/80 object-cover shrink-0"
      />
    );
  }
  if (item.kind === 'skin') {
    return <SkinThumb skinId={item.id} size={34} />;
  }
  if (item.kind === 'bg') {
    const bg = getBgDef(item.id);
    if (bg?.imageUrl) {
      return (
        <img
          src={resolveServerUrl(bg.imageUrl)}
          alt={bg.name}
          crossOrigin="anonymous"
          decoding="async"
          referrerPolicy="no-referrer"
          className="w-8 h-8 rounded-lg border border-slate-900 object-cover"
        />
      );
    }
    return (
      <div
        className="w-8 h-8 rounded-lg border border-slate-900"
        style={{
          background: bg
            ? `linear-gradient(180deg, ${bg.skyTop}, ${bg.skyBottom} 65%, ${bg.hillFront} 70%)`
            : '#38bdf8',
        }}
      />
    );
  }
  if (item.kind === 'dog') {
    const dog = DOGS.find(d => d.id === item.id);
    return (
      <div
        className="w-8 h-8 rounded-lg border border-slate-900 flex items-center justify-center text-base"
        style={{ background: dog?.color || '#eab308' }}
      >
        🐶
      </div>
    );
  }
  return <ItemThumb category={item.kind as OutfitCategory} itemId={item.id} size={32} />;
}

export function TradeModal({
  user,
  incomingInvite,
  activeTrade,
  onRespondInvite,
  onUpdateOffer,
  onToggleLock,
  onAcceptTrade,
  onCancelTrade,
}: TradeModalProps) {
  const [pickerOpen, setPickerOpen] = useState(false);
  const [catRev, setCatRev] = useState(0);

  useEffect(() => {
    return subscribeCatalog(() => setCatRev(v => v + 1));
  }, []);

  const ownedTradeables = useMemo(() => getUserOwnedTradeableItems(user), [user, catRev]);

  // 1. Incoming Trade Request Prompt
  if (incomingInvite && !activeTrade) {
    return (
      <div className="fixed inset-0 z-50 bg-black/55 backdrop-blur-sm flex items-center justify-center p-4 animate-modal-backdrop-in">
        <div className="w-full max-w-sm rounded-2xl bg-[#101829] border-[3px] border-amber-400 p-5 text-white shadow-2xl animate-modal-spring-in">
          <div className="flex items-center gap-3 mb-3">
            <div className="w-12 h-12 rounded-xl bg-slate-800 border-2 border-sky-400 flex items-center justify-center shrink-0">
              <SkinThumb skinId={incomingInvite.fromSkin} size={40} />
            </div>
            <div>
              <div className="text-xs font-bold text-amber-300 uppercase tracking-wider">Trade Request</div>
              <div className="font-display text-xl font-bold">{incomingInvite.fromUsername}</div>
              <div className="text-xs text-slate-300">wants to trade items &amp; coins with you!</div>
            </div>
          </div>

          <div className="flex items-center gap-2.5 mt-4">
            <button
              onClick={() => { sound.buy(); onRespondInvite(incomingInvite.tradeId, true); }}
              className="arcade-btn flex-1 py-2.5 rounded-xl bg-gradient-to-b from-emerald-400 to-green-600 border-2 border-slate-950 font-display text-base font-bold text-white cursor-pointer"
            >
              Accept Trade
            </button>
            <button
              onClick={() => { sound.click(); onRespondInvite(incomingInvite.tradeId, false); }}
              className="arcade-btn flex-1 py-2.5 rounded-xl bg-gradient-to-b from-rose-500 to-red-700 border-2 border-slate-950 font-display text-base font-bold text-white cursor-pointer"
            >
              Decline
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (!activeTrade) return null;

  const amSideA = activeTrade.a.username.toLowerCase() === user.username.toLowerCase();
  const myOffer = amSideA ? activeTrade.a : activeTrade.b;
  const partnerOffer = amSideA ? activeTrade.b : activeTrade.a;
  const bothLocked = myOffer.locked && partnerOffer.locked;

  function getTradeableAvailable(item: TradeItemRef): number {
    const cnt = getItemCount(user, item.kind, item.id);
    if (item.kind === 'skin' && user.ownedSkins.length <= 1) return Math.max(0, cnt - 1);
    if (item.kind === 'bg' && item.id === 'default') return Math.max(0, cnt - 1);
    return cnt;
  }

  function addItem(item: TradeItemRef) {
    if (myOffer.items.length >= 6) return;
    const usedCount = myOffer.items.filter(x => x.kind === item.kind && x.id === item.id).length;
    if (usedCount >= getTradeableAvailable(item)) return;
    sound.click();
    const next = [...myOffer.items, item];
    onUpdateOffer(activeTrade!.tradeId, next, myOffer.gold, myOffer.blue);
  }

  function removeSlot(idx: number) {
    const target = myOffer.items[idx];
    if (!target) return;
    sound.click();
    const next = myOffer.items.filter((_, i) => i !== idx);
    onUpdateOffer(activeTrade!.tradeId, next, myOffer.gold, myOffer.blue);
  }

  function updateGold(val: string) {
    const num = Math.max(0, Math.min(user.gold, Math.floor(Number(val) || 0)));
    onUpdateOffer(activeTrade!.tradeId, myOffer.items, num, myOffer.blue);
  }

  function updateBlue(val: string) {
    const num = Math.max(0, Math.min(user.blue, Math.floor(Number(val) || 0)));
    onUpdateOffer(activeTrade!.tradeId, myOffer.items, myOffer.gold, num);
  }

  return (
    <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-md flex items-center justify-center p-2.5 sm:p-5 animate-modal-backdrop-in">
      <div className="w-full max-w-[820px] max-h-[92dvh] flex flex-col rounded-2xl bg-[#0f172a] border-[3px] border-sky-400 text-white shadow-2xl overflow-hidden animate-modal-spring-in">
        {/* Header */}
        <div className="bg-gradient-to-r from-sky-600 via-blue-700 to-indigo-700 border-b-2 border-slate-950 px-5 py-3 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <ArrowLeftRight className="w-6 h-6 text-amber-300" />
            <div>
              <h2 className="font-display text-xl font-bold leading-tight">Player Trading Desk</h2>
              <p className="text-[11px] text-sky-100">
                Up to 6 items + Gold &amp; Blue Coins. Lock both sides before confirming!
              </p>
            </div>
          </div>

          <button
            onClick={() => { sound.click(); onCancelTrade(activeTrade.tradeId); }}
            className="arcade-btn w-8 h-8 rounded-full bg-red-600 border-2 border-slate-950 flex items-center justify-center cursor-pointer"
          >
            <X className="w-4 h-4 stroke-[3]" />
          </button>
        </div>

        {/* Body: Dual Trade Sides */}
        <div className="flex-1 overflow-y-auto p-4 space-y-4 game-scroll">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {/* MY SIDE */}
            <div
              className={`rounded-2xl border-2 p-3.5 transition-colors ${
                myOffer.locked
                  ? 'bg-emerald-950/35 border-emerald-400'
                  : 'bg-slate-900 border-slate-700'
              }`}
            >
              <div className="flex items-center justify-between mb-2.5">
                <div className="font-display text-base font-bold text-sky-300 flex items-center gap-1.5 flex-wrap">
                  <span>Your Offer ({myOffer.username})</span>
                  <StaffRankBadge rank={myOffer.rank || user.rank} compact />
                </div>
                <span
                  className={`text-xs font-bold px-2.5 py-0.5 rounded-md ${
                    myOffer.accepted
                      ? 'bg-emerald-500 text-slate-950'
                      : myOffer.locked
                        ? 'bg-amber-400 text-slate-950'
                        : 'bg-slate-800 text-slate-400'
                  }`}
                >
                  {myOffer.accepted ? 'Accepted' : myOffer.locked ? 'Locked' : 'Editing'}
                </span>
              </div>

              {/* 6 Item Slots */}
              <div className="grid grid-cols-3 gap-2 mb-3">
                {Array.from({ length: 6 }).map((_, idx) => {
                  const slot = myOffer.items[idx];
                  return (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => {
                        if (slot) removeSlot(idx);
                        else setPickerOpen(true);
                      }}
                      title={slot ? `Remove ${slot.name}` : 'Add item from inventory'}
                      className={`h-20 rounded-xl border-2 flex flex-col items-center justify-center p-1.5 transition-transform hover:scale-[1.02] cursor-pointer ${
                        slot
                          ? 'bg-slate-800 border-sky-400'
                          : 'bg-slate-950/75 border-dashed border-slate-700 text-slate-500 hover:border-sky-400 hover:text-sky-300'
                      }`}
                    >
                      {slot ? (
                        <>
                          <TradeItemBadge item={slot} />
                          <span className="text-[10px] font-bold truncate w-full text-center mt-1">
                            {slot.name}
                          </span>
                        </>
                      ) : (
                        <>
                          <Plus className="w-4 h-4" />
                          <span className="text-[10px] font-bold mt-0.5">Slot {idx + 1}</span>
                        </>
                      )}
                    </button>
                  );
                })}
              </div>

              {/* Currency Offer Inputs */}
              <div className="grid grid-cols-2 gap-2.5">
                <div className="bg-slate-950 border border-slate-700 rounded-xl p-2">
                  <label className="block text-[11px] font-bold text-amber-300 mb-1">
                    🪙 Gold (Max {user.gold})
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={user.gold}
                    value={myOffer.gold}
                    onChange={e => updateGold(e.target.value)}
                    className="w-full px-2.5 py-1 rounded-lg bg-slate-900 border border-slate-700 font-num text-sm font-bold text-white"
                  />
                </div>
                <div className="bg-slate-950 border border-slate-700 rounded-xl p-2">
                  <label className="block text-[11px] font-bold text-sky-300 mb-1">
                    💎 Blue (Max {user.blue})
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={user.blue}
                    value={myOffer.blue}
                    onChange={e => updateBlue(e.target.value)}
                    className="w-full px-2.5 py-1 rounded-lg bg-slate-900 border border-slate-700 font-num text-sm font-bold text-white"
                  />
                </div>
              </div>

              <button
                type="button"
                onClick={() => setPickerOpen(v => !v)}
                className="mt-2.5 w-full py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-600 text-xs font-bold text-sky-200 cursor-pointer"
              >
                {pickerOpen ? 'Hide My Inventory Picker' : `+ Pick Items From Your Inventory (${ownedTradeables.length})`}
              </button>
            </div>

            {/* PARTNER SIDE */}
            <div
              className={`rounded-2xl border-2 p-3.5 transition-colors ${
                partnerOffer.locked
                  ? 'bg-emerald-950/35 border-emerald-400'
                  : 'bg-slate-900 border-slate-700'
              }`}
            >
              <div className="flex items-center justify-between mb-2.5">
                <div className="font-display text-base font-bold text-amber-300 flex items-center gap-1.5 flex-wrap">
                  <span>{partnerOffer.username}’s Offer</span>
                  <StaffRankBadge rank={partnerOffer.rank} compact />
                </div>
                <span
                  className={`text-xs font-bold px-2.5 py-0.5 rounded-md ${
                    partnerOffer.accepted
                      ? 'bg-emerald-500 text-slate-950'
                      : partnerOffer.locked
                        ? 'bg-amber-400 text-slate-950'
                        : 'bg-slate-800 text-slate-400'
                  }`}
                >
                  {partnerOffer.accepted ? 'Accepted' : partnerOffer.locked ? 'Locked' : 'Editing'}
                </span>
              </div>

              {/* 6 Item Slots */}
              <div className="grid grid-cols-3 gap-2 mb-3">
                {Array.from({ length: 6 }).map((_, idx) => {
                  const slot = partnerOffer.items[idx];
                  return (
                    <div
                      key={idx}
                      className={`h-20 rounded-xl border-2 flex flex-col items-center justify-center p-1.5 ${
                        slot
                          ? 'bg-slate-800 border-amber-400'
                          : 'bg-slate-950/60 border-dashed border-slate-800 text-slate-600'
                      }`}
                    >
                      {slot ? (
                        <>
                          <TradeItemBadge item={slot} />
                          <span className="text-[10px] font-bold truncate w-full text-center mt-1">
                            {slot.name}
                          </span>
                        </>
                      ) : (
                        <span className="text-[10px] font-bold">Empty</span>
                      )}
                    </div>
                  );
                })}
              </div>

              {/* Partner Currency Readout */}
              <div className="grid grid-cols-2 gap-2.5">
                <div className="bg-slate-950 border border-slate-800 rounded-xl p-2.5">
                  <div className="text-[11px] font-bold text-amber-300">🪙 Gold Offered</div>
                  <div className="font-num text-lg font-extrabold mt-0.5">{partnerOffer.gold}</div>
                </div>
                <div className="bg-slate-950 border border-slate-800 rounded-xl p-2.5">
                  <div className="text-[11px] font-bold text-sky-300">💎 Blue Offered</div>
                  <div className="font-num text-lg font-extrabold mt-0.5">{partnerOffer.blue}</div>
                </div>
              </div>

              <div className="mt-2.5 py-1.5 px-3 rounded-lg bg-slate-950/70 border border-slate-800 text-[11px] text-slate-400 flex items-center gap-1.5">
                <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0" />
                <span>Any change to items or coins resets locks automatically.</span>
              </div>
            </div>
          </div>

          {/* OWNED INVENTORY PICKER */}
          {pickerOpen && (
            <div className="rounded-2xl bg-slate-950 border-2 border-slate-700 p-3">
              <div className="flex items-center justify-between mb-2">
                <span className="font-display text-sm font-bold text-amber-300">
                  Your Tradeable Items (click to add — max 6)
                </span>
                <button
                  onClick={() => setPickerOpen(false)}
                  className="text-xs text-slate-400 hover:text-white cursor-pointer"
                >
                  Close
                </button>
              </div>
              {ownedTradeables.length === 0 ? (
                <p className="text-xs text-slate-400 py-4 text-center">
                  You don’t have extra items to trade yet. Buy items in the Shops first!
                </p>
              ) : (
                <div className="flex flex-wrap gap-1.5 max-h-44 overflow-y-auto game-scroll pr-1">
                  {ownedTradeables.map(item => {
                    const usedCount = myOffer.items.filter(x => x.kind === item.kind && x.id === item.id).length;
                    const avail = getTradeableAvailable(item);
                    const rar = getTradeRarity(item);
                    return (
                      <button
                        key={`${item.kind}:${item.id}`}
                        title={`${item.name} (${item.kind}) · ${avail - usedCount} left`}
                        disabled={usedCount >= avail || myOffer.items.length >= 6}
                        onClick={() => addItem(item)}
                        className={`relative w-12 h-12 rounded-2xl border-2 flex items-center justify-center shrink-0 cursor-pointer transition-transform hover:scale-105 disabled:opacity-35 ${raritySquareStyle(
                          rar,
                        )} ${usedCount > 0 ? 'ring-2 ring-sky-400' : ''}`}
                      >
                        <TradeItemBadge item={item} />
                        {avail > 1 && (
                          <span className="absolute -bottom-0.5 -right-0.5 px-1 bg-black/85 text-amber-300 font-num text-[9px] font-extrabold rounded-tl leading-tight">
                            ×{avail - usedCount}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Footer Controls */}
        <div className="bg-slate-950 border-t-2 border-slate-800 px-5 py-3 flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => { sound.click(); onCancelTrade(activeTrade.tradeId); }}
            className="arcade-btn px-4 py-2 rounded-xl bg-slate-800 hover:bg-rose-700 border-2 border-slate-950 text-xs font-bold cursor-pointer whitespace-nowrap"
          >
            Cancel Trade
          </button>

          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => { sound.click(); onToggleLock(activeTrade.tradeId, !myOffer.locked); }}
              className={`arcade-btn px-5 py-2.5 rounded-xl border-2 border-slate-950 font-display text-sm font-bold flex items-center gap-1.5 cursor-pointer whitespace-nowrap ${
                myOffer.locked
                  ? 'bg-amber-400 text-slate-950'
                  : 'bg-sky-500 text-white'
              }`}
            >
              {myOffer.locked ? <Unlock className="w-4 h-4" /> : <Lock className="w-4 h-4" />}
              <span>{myOffer.locked ? 'Unlock Offer' : 'Lock Trade'}</span>
            </button>

            <button
              type="button"
              disabled={!bothLocked || myOffer.accepted}
              onClick={() => { sound.buy(); onAcceptTrade(activeTrade.tradeId); }}
              className="arcade-btn px-6 py-2.5 rounded-xl bg-gradient-to-b from-emerald-400 to-green-600 border-2 border-slate-950 font-display text-sm font-bold text-white flex items-center gap-1.5 cursor-pointer disabled:opacity-40 whitespace-nowrap"
            >
              <Check className="w-4 h-4" />
              <span>{myOffer.accepted ? 'Waiting for Partner...' : 'Confirm Trade'}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
