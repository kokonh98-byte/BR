import { useEffect, useMemo, useRef, useState } from 'react';
import { Flame, Gavel, History, LogOut, Send, Sparkles, Timer, Users } from 'lucide-react';
import type { Socket } from 'socket.io-client';
import { DOGS, MYSTERY_PACK_IMAGE_URL, getBgDef, getMysteryPackDef } from '../data/catalog';
import type { BiddingRoomState, OutfitCategory, TradeItemRef, UserProfile } from '../types/game';
import { apiFetch, resolveServerUrl } from '../utils/api';
import { drawScenery } from '../utils/drawScenery';
import { getRarityMeta } from '../utils/rarity';
import { sound } from '../utils/sound';
import { CharacterPreview, ItemThumb, SkinThumb } from './CharacterPreview';
import { StaffRankBadge } from './RankBadge';

interface BiddingRoomViewProps {
  user: UserProfile;
  socket: Socket | null;
  onUserUpdate?: (u: UserProfile) => void;
  onLeave: () => void;
}

function formatClock(ms: number): string {
  const totalSec = Math.max(0, Math.ceil(ms / 1000));
  const hrs = Math.floor(totalSec / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  if (hrs > 0) {
    return `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function AuctionShowcaseVisual({ item }: { item: TradeItemRef }) {
  if (item.kind === 'skin') {
    return (
      <CharacterPreview
        skinId={item.id}
        equipped={{ head: 'none', eyes: 'none', mouth: 'none', neck: 'none', hands: 'none', shoes: 'none', wings: 'none' }}
        width={150}
        height={150}
        scale={1.15}
        animated
      />
    );
  }
  if (item.kind === 'pack') {
    const pack = getMysteryPackDef(item.id);
    return (
      <img
        src={resolveServerUrl(pack.imageUrl || MYSTERY_PACK_IMAGE_URL)}
        alt={item.name}
        crossOrigin="anonymous"
        decoding="async"
        referrerPolicy="no-referrer"
        className="w-28 h-28 rounded-2xl object-cover border-[3px] border-amber-300 shadow-2xl"
      />
    );
  }
  if (item.kind === 'bg') {
    const bg = getBgDef(item.id);
    if (bg?.imageUrl) {
      return (
        <img
          src={resolveServerUrl(bg.imageUrl)}
          alt={item.name}
          crossOrigin="anonymous"
          decoding="async"
          referrerPolicy="no-referrer"
          className="w-36 h-24 rounded-2xl object-cover border-[3px] border-sky-300 shadow-2xl"
        />
      );
    }
    return (
      <div
        style={{
          background: bg
            ? `linear-gradient(180deg, ${bg.skyTop}, ${bg.skyBottom} 65%, ${bg.hillFront} 75%)`
            : 'linear-gradient(180deg, #0ea5e9, #10b981)',
        }}
        className="w-36 h-24 rounded-2xl border-[3px] border-sky-300 shadow-2xl"
      />
    );
  }
  if (item.kind === 'dog') {
    const dog = DOGS.find(d => d.id === item.id);
    return (
      <div
        style={{ backgroundColor: dog?.color || '#f59e0b' }}
        className="w-28 h-28 rounded-2xl border-[3px] border-amber-200 flex items-center justify-center text-5xl shadow-2xl"
      >
        🐾
      </div>
    );
  }
  return <ItemThumb category={item.kind as OutfitCategory} itemId={item.id} size={96} />;
}

export function BiddingRoomView({ user, socket, onUserUpdate, onLeave }: BiddingRoomViewProps) {
  const bgCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const chatEndRef = useRef<HTMLDivElement | null>(null);
  const [state, setState] = useState<BiddingRoomState | null>(null);
  const [clockOffsetMs, setClockOffsetMs] = useState(0);
  const [nowMs, setNowMs] = useState(Date.now());
  const [customBid, setCustomBid] = useState('');
  const [chatInput, setChatInput] = useState('');
  const [notice, setNotice] = useState<{ text: string; tone: 'ok' | 'warn' | 'err' } | null>(null);
  const [tcPopKey, setTcPopKey] = useState(0);
  const prevTcRef = useRef(user.blue);

  const flashNotice = (text: string, tone: 'ok' | 'warn' | 'err' = 'ok') => {
    setNotice({ text, tone });
    window.setTimeout(() => {
      setNotice(cur => (cur?.text === text ? null : cur));
    }, 4200);
  };

  useEffect(() => {
    if (user.blue !== prevTcRef.current) {
      prevTcRef.current = user.blue;
      setTcPopKey(Date.now());
    }
  }, [user.blue]);

  // Animated scenery canvas backdrop matching MarketplaceView
  useEffect(() => {
    const cv = bgCanvasRef.current;
    if (!cv) return;
    const ctx = cv.getContext('2d');
    if (!ctx) return;
    let raf = 0;
    let tick = 0;
    const render = () => {
      tick += 0.5;
      const dpr = window.devicePixelRatio || 1;
      const w = cv.clientWidth || window.innerWidth;
      const h = cv.clientHeight || window.innerHeight;
      if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(h * dpr)) {
        cv.width = Math.round(w * dpr);
        cv.height = Math.round(h * dpr);
      }
      ctx.save();
      ctx.scale(dpr, dpr);
      drawScenery(ctx, w, h, user.bg, tick, 'menu');
      ctx.fillStyle = 'rgba(7, 11, 24, 0.72)';
      ctx.fillRect(0, 0, w, h);
      ctx.restore();
      raf = requestAnimationFrame(render);
    };
    render();
    return () => cancelAnimationFrame(raf);
  }, [user.bg]);

  // Initial fetch & Socket.io Bidding Wars synchronization
  useEffect(() => {
    apiFetch<BiddingRoomState>('/api/bidding')
      .then(s => {
        if (s && s.auctionId) {
          setState(s);
          if (s.serverNow) setClockOffsetMs(s.serverNow - Date.now());
        }
      })
      .catch(() => {});

    if (!socket) return;

    const joinRoom = () => socket.emit('bidding:join');
    joinRoom();

    const onState = (next: BiddingRoomState) => {
      setState(next);
      if (next.serverNow) setClockOffsetMs(next.serverNow - Date.now());
    };
    const onOutbid = (d: { byUsername: string; newBid: number; itemName: string }) => {
      sound.errorBuzz();
      flashNotice(`Outbid by ${d.byUsername} (${d.newBid} TC) — your TC was refunded!`, 'warn');
    };
    const onOvertime = () => {
      sound.challengeAlert();
      flashNotice('OVERTIME! +15s added to the clock after a last-second bid!', 'warn');
    };
    const onWon = (d: { winnerUsername: string | null; finalBid: number; itemName: string }) => {
      if (d.winnerUsername) {
        const isMe = d.winnerUsername.toLowerCase() === user.username.toLowerCase();
        if (isMe) {
          sound.victory();
          flashNotice(`🎉 SOLD TO YOU! Won "${d.itemName}" for ${d.finalBid} TC!`, 'ok');
        } else {
          sound.buy();
          flashNotice(`🔨 SOLD! ${d.winnerUsername} won "${d.itemName}" for ${d.finalBid} TC!`, 'ok');
        }
      }
    };
    const onErr = (d: { message?: string }) => {
      sound.errorBuzz();
      flashNotice(d?.message || 'Bid rejected.', 'err');
    };
    const onSync = (updated: UserProfile) => onUserUpdate?.(updated);

    socket.on('connect', joinRoom);
    socket.on('bidding:state', onState);
    socket.on('bidding:outbid', onOutbid);
    socket.on('bidding:overtime', onOvertime);
    socket.on('bidding:won', onWon);
    socket.on('bidding:error', onErr);
    socket.on('user:sync', onSync);

    return () => {
      socket.emit('bidding:leave');
      socket.off('connect', joinRoom);
      socket.off('bidding:state', onState);
      socket.off('bidding:outbid', onOutbid);
      socket.off('bidding:overtime', onOvertime);
      socket.off('bidding:won', onWon);
      socket.off('bidding:error', onErr);
      socket.off('user:sync', onSync);
    };
  }, [socket, user.username, onUserUpdate]);

  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 250);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [state?.chat?.length]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && document.activeElement?.tagName !== 'INPUT') {
        sound.click();
        onLeave();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onLeave]);

  const syncedNow = nowMs + clockOffsetMs;
  const remainingMs = state
    ? state.status === 'intermission'
      ? Math.max(0, (state.nextLotAt || state.endsAt) - syncedNow)
      : Math.max(0, state.endsAt - syncedNow)
    : 0;
  const isOvertimeZone = Boolean(state?.status === 'active' && remainingMs > 0 && remainingMs <= 15_000);

  const nextMinBid = useMemo(() => {
    if (!state) return 1;
    if (state.bidCount === 0 || !state.highestBidder) return state.startingBid;
    return state.currentBid + (state.minIncrement || 5);
  }, [state]);

  const placeBid = (amount: number) => {
    if (!socket || !state || state.status !== 'active') return;
    const clean = Math.floor(amount);
    if (!Number.isFinite(clean) || clean < nextMinBid) {
      flashNotice(`Minimum bid right now is ${nextMinBid} TC.`, 'err');
      return;
    }
    if (user.blue < clean) {
      flashNotice(`Not enough TC! You have ${user.blue} TC.`, 'err');
      return;
    }
    sound.coin(true);
    socket.emit('bidding:bid', { amount: clean });
    setCustomBid('');
  };

  const sendChat = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = chatInput.trim();
    if (!clean || !socket) return;
    socket.emit('bidding:chat', { text: clean });
    setChatInput('');
  };

  const rarityMeta = getRarityMeta(state?.rarity || 'rare');
  const isLeading = Boolean(
    state?.highestBidder && state.highestBidder.toLowerCase() === user.username.toLowerCase(),
  );

  return (
    <div className="relative w-screen h-dvh overflow-hidden select-none text-white flex flex-col">
      <canvas ref={bgCanvasRef} className="fixed inset-0 w-full h-full pointer-events-none" />

      {/* Top Bar */}
      <header className="relative z-10 shrink-0 px-3 sm:px-5 py-2 sm:py-2.5 [@media(max-height:540px)]:py-1.5 bg-slate-950/85 backdrop-blur-md border-b border-amber-400/35 flex flex-wrap items-center justify-between gap-2 safe-pad-x">
        <div className="flex items-center gap-2">
          <button
            onClick={() => {
              sound.click();
              onLeave();
            }}
            className="arcade-btn px-2.5 sm:px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-600 text-xs font-display font-bold flex items-center gap-1.5 cursor-pointer"
          >
            <LogOut className="w-4 h-4 text-rose-400" />
            <span>Leave Hall</span>
          </button>

          <div className="flex items-center gap-2">
            <div className="w-8 h-8 sm:w-9 sm:h-9 rounded-xl bg-amber-400/20 border-2 border-amber-400 flex items-center justify-center text-amber-300 shrink-0">
              <Gavel className="w-4 h-4 sm:w-5 sm:h-5" />
            </div>
            <div>
              <h1 className="font-display text-base sm:text-xl font-bold text-amber-300 leading-none">
                LIVE BIDDING WARS
              </h1>
              <div className="text-[10px] sm:text-[11px] font-bold text-slate-300 flex items-center gap-2 mt-0.5">
                <span>Lot #{state?.lotNumber || 1}</span>
                <span>·</span>
                <span className="text-emerald-300 flex items-center gap-1">
                  <Users className="w-3 h-3" /> {state?.onlineCount || 1} Bidders Live
                </span>
              </div>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2.5">
          <div className="px-3 py-1.5 rounded-full bg-slate-900 border-2 border-sky-400/60 flex items-center gap-2 shadow-lg">
            <span className="w-4 h-4 rounded-full bg-gradient-to-b from-sky-300 to-blue-600 border border-white/80" />
            <span className="text-[11px] font-display font-bold text-sky-300">Your TC:</span>
            <span key={tcPopKey} className={`font-num text-sm font-extrabold text-white ${tcPopKey ? 'animate-hud-pop' : ''}`}>
              {user.blue.toLocaleString()}
            </span>
          </div>
        </div>
      </header>

      {notice && (
        <div
          className={`relative z-20 mx-auto mt-2 px-4 py-1.5 rounded-full border-2 text-xs font-display font-bold shadow-xl ${
            notice.tone === 'ok'
              ? 'bg-emerald-950/95 border-emerald-400 text-emerald-200'
              : notice.tone === 'warn'
                ? 'bg-amber-950/95 border-amber-400 text-amber-200 animate-pulse'
                : 'bg-rose-950/95 border-rose-500 text-rose-200'
          }`}
        >
          {notice.text}
        </div>
      )}

      {/* Main Layout */}
      <div className="relative z-10 flex-1 min-h-0 p-2.5 sm:p-4 lg:p-5 flex flex-col lg:grid lg:grid-cols-12 gap-3 sm:gap-4 overflow-y-auto lg:overflow-hidden game-scroll safe-pad-x pb-4">
        {/* LEFT/CENTER: AUCTION STAGE */}
        <div className="shrink-0 lg:shrink lg:col-span-7 xl:col-span-8 flex flex-col gap-3 lg:min-h-0 lg:overflow-y-auto game-scroll">
          {!state ? (
            <div className="min-h-[200px] lg:flex-1 rounded-3xl bg-slate-900/90 border-2 border-slate-700 flex items-center justify-center font-display text-lg text-slate-400">
              Connecting to Auction Floor...
            </div>
          ) : (
            <div
              className={`shrink-0 rounded-3xl bg-slate-900/92 backdrop-blur-md border-[3px] p-3 sm:p-5 flex flex-col justify-between gap-3 sm:gap-4 shadow-2xl transition-colors ${
                isOvertimeZone
                  ? 'border-rose-500 shadow-[0_0_32px_rgba(244,63,94,0.35)]'
                  : 'border-amber-400/75'
              }`}
            >
              {/* Status + Countdown Row */}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 flex-wrap">
                  <span
                    className={`px-3 py-1 rounded-full text-xs font-display font-extrabold border uppercase tracking-wide ${
                      state.status === 'waiting'
                        ? 'bg-slate-800 border-slate-600 text-slate-300'
                        : state.status === 'intermission'
                          ? 'bg-sky-500/20 border-sky-400 text-sky-200'
                          : isOvertimeZone
                            ? 'bg-rose-500/25 border-rose-400 text-rose-200 animate-pulse'
                            : 'bg-emerald-500/20 border-emerald-400 text-emerald-200'
                    }`}
                  >
                    {state.status === 'waiting'
                      ? '⏸️ Awaiting Curated Lot'
                      : state.status === 'intermission'
                        ? 'Next Lot Incoming'
                        : isOvertimeZone
                          ? '🔥 Going Once! (<15s Overtime)'
                          : '🟢 Live Auction Open'}
                  </span>
                  {state.overtimeExtendedSec > 0 && state.status === 'active' && (
                    <span className="px-2.5 py-0.5 rounded-full bg-amber-400/15 border border-amber-400/50 text-[11px] font-num font-bold text-amber-300">
                      +{state.overtimeExtendedSec}s Overtime
                    </span>
                  )}
                </div>

                <div
                  className={`px-4 py-1.5 rounded-2xl border-2 font-num text-xl sm:text-2xl font-extrabold flex items-center gap-2 ${
                    state.status === 'waiting'
                      ? 'bg-slate-950/90 border-slate-700 text-slate-400'
                      : isOvertimeZone
                        ? 'bg-rose-600/30 border-rose-400 text-rose-200 animate-pulse'
                        : 'bg-slate-950/90 border-slate-700 text-amber-300'
                  }`}
                >
                  <Timer className="w-5 h-5" />
                  <span>{state.status === 'waiting' ? '--:--' : formatClock(remainingMs)}</span>
                </div>
              </div>

              {/* Showcase Area */}
              {state.status === 'waiting' ? (
                <div className="py-10 text-center space-y-2.5 rounded-2xl bg-slate-950/75 border border-slate-800 px-4">
                  <Gavel className="w-11 h-11 text-amber-300/80 mx-auto" />
                  <h2 className="font-display text-2xl font-bold text-amber-200">
                    Waiting for Next Admin-Approved Lot
                  </h2>
                  <p className="text-sm text-slate-300 max-w-md mx-auto">
                    {state.lastWinnerUsername
                      ? `Last lot sold to ${state.lastWinnerUsername} for ${state.lastWinningBid} TC. `
                      : ''}
                    The Auction Floor only runs curated &amp; approved items. Stay tuned for the next scheduled drop!
                  </p>
                </div>
              ) : state.status === 'intermission' ? (
                <div className="py-8 text-center space-y-2 rounded-2xl bg-slate-950/75 border border-slate-800 px-4">
                  <Sparkles className="w-10 h-10 text-amber-300 mx-auto" />
                  <h2 className="font-display text-2xl font-bold text-amber-300">
                    {state.lastWinnerUsername
                      ? `Sold to ${state.lastWinnerUsername} for ${state.lastWinningBid} TC!`
                      : 'Lot Ended With No Bids'}
                  </h2>
                  <p className="text-sm text-slate-300">
                    Preparing next ultra-rare auction item in <strong className="font-num text-sky-300">{formatClock(remainingMs)}</strong>...
                  </p>
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-center rounded-2xl bg-slate-950/75 border border-slate-800 p-4">
                  {/* Visual Pod */}
                  <div
                    className={`md:col-span-5 rounded-2xl border-2 p-4 flex flex-col items-center justify-center gap-2 ${rarityMeta.borderClass} ${rarityMeta.bgClass} ${rarityMeta.glowClass} ${rarityMeta.shineClass}`}
                  >
                    <AuctionShowcaseVisual item={state.item} />
                    <span className="px-2.5 py-0.5 rounded-full bg-slate-950/80 border border-white/25 font-display text-[11px] font-extrabold uppercase text-amber-300">
                      {rarityMeta.label} · {state.item.kind.toUpperCase()}
                    </span>
                  </div>

                  {/* Lot Details & Highest Bidder */}
                  <div className="md:col-span-7 space-y-3">
                    <div>
                      <h2 className="font-display text-2xl sm:text-3xl font-bold text-white leading-tight">
                        {state.item.name}
                      </h2>
                      <p className="text-xs sm:text-sm text-slate-300 mt-1">{state.description}</p>
                    </div>

                    <div className="grid grid-cols-2 gap-2.5">
                      <div className="rounded-xl bg-slate-900 border border-sky-400/50 p-3">
                        <div className="text-[11px] font-extrabold uppercase text-sky-300">
                          {state.highestBidder ? 'Current Highest Bid' : 'Starting Bid'}
                        </div>
                        <div className="font-num text-2xl font-extrabold text-white mt-0.5 flex items-center gap-1.5">
                          <span>💎 {state.currentBid.toLocaleString()}</span>
                          <span className="text-xs text-sky-300">TC</span>
                        </div>
                      </div>

                      <div className="rounded-xl bg-slate-900 border border-slate-700 p-3">
                        <div className="text-[11px] font-extrabold uppercase text-slate-400">
                          Highest Bidder
                        </div>
                        {state.highestBidder ? (
                          <div className="flex items-center gap-2 mt-1">
                            <SkinThumb skinId={state.highestBidderSkin || 'ember'} size={28} />
                            <div className="min-w-0">
                              <div className="flex items-center gap-1">
                                <span className={`font-display text-sm font-bold truncate ${isLeading ? 'text-emerald-300' : 'text-amber-300'}`}>
                                  {state.highestBidder}
                                </span>
                                {state.highestBidderRank && <StaffRankBadge rank={state.highestBidderRank} compact />}
                              </div>
                              <div className="text-[10px] text-slate-400">
                                {isLeading ? 'You are leading!' : `${state.bidCount} total bids`}
                              </div>
                            </div>
                          </div>
                        ) : (
                          <div className="text-sm font-bold text-slate-400 mt-1.5">No bids yet — be first!</div>
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* Bidding Action Controls */}
              <div className="shrink-0 rounded-2xl bg-slate-950/85 border border-slate-800 p-3 sm:p-3.5 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="font-bold text-slate-300">
                    Next Minimum Bid: <strong className="font-num text-sky-300">{nextMinBid} TC</strong>
                  </span>
                  <span className="text-[11px] text-slate-400">
                    Bids under 15s add <strong className="text-rose-300">+15s</strong> overtime · Outbid TC refunds instantly!
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {[
                    { label: `Bid ${nextMinBid} TC`, amt: nextMinBid, primary: true },
                    { label: `+5 (${nextMinBid + 5})`, amt: nextMinBid + 5, primary: false },
                    { label: `+10 (${nextMinBid + 10})`, amt: nextMinBid + 10, primary: false },
                    { label: `+25 (${nextMinBid + 25})`, amt: nextMinBid + 25, primary: false },
                  ].map(btn => (
                    <button
                      key={btn.label}
                      disabled={state.status !== 'active' || isLeading || user.blue < btn.amt}
                      onClick={() => placeBid(btn.amt)}
                      className={`arcade-btn px-3.5 py-2 rounded-xl border-2 border-slate-950 font-display text-xs sm:text-sm font-extrabold flex items-center gap-1 cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed ${
                        btn.primary
                          ? 'bg-gradient-to-b from-amber-300 to-amber-500 text-slate-950'
                          : 'bg-sky-500 hover:bg-sky-400 text-slate-950'
                      }`}
                    >
                      <Flame className="w-3.5 h-3.5" />
                      <span>{btn.label}</span>
                    </button>
                  ))}

                  <form
                    onSubmit={e => {
                      e.preventDefault();
                      placeBid(Number(customBid));
                    }}
                    className="flex items-center gap-1.5 ml-auto"
                  >
                    <input
                      type="number"
                      min={nextMinBid}
                      value={customBid}
                      onChange={e => setCustomBid(e.target.value)}
                      placeholder={`${nextMinBid}+ TC`}
                      disabled={state.status !== 'active' || isLeading}
                      className="w-24 sm:w-28 px-2.5 py-2 rounded-xl bg-slate-800 border border-slate-700 font-num text-xs sm:text-sm text-white focus:outline-none focus:border-amber-400"
                    />
                    <button
                      type="submit"
                      disabled={state.status !== 'active' || isLeading || !customBid}
                      className="arcade-btn px-3 py-2 rounded-xl bg-emerald-400 hover:bg-emerald-300 disabled:opacity-45 border-2 border-slate-950 text-slate-950 font-display text-xs sm:text-sm font-extrabold cursor-pointer"
                    >
                      Bid
                    </button>
                  </form>
                </div>
                {isLeading && state.status === 'active' && (
                  <div className="text-xs font-bold text-emerald-300">
                    ✅ You hold the highest bid! Wait to win or hold off challengers.
                  </div>
                )}
              </div>

              {/* Recent Sold History */}
              {state.history.length > 0 && (
                <div className="shrink-0 rounded-2xl bg-slate-950/75 border border-slate-800 p-3">
                  <div className="text-[11px] font-extrabold uppercase tracking-wider text-slate-400 flex items-center gap-1.5 mb-2">
                    <History className="w-3.5 h-3.5 text-amber-300" />
                    <span>Recent Auction Results</span>
                  </div>
                  <div className="flex gap-2 overflow-x-auto game-scroll pb-1">
                    {state.history.slice(0, 6).map(h => (
                      <div
                        key={h.auctionId}
                        className="shrink-0 px-3 py-1.5 rounded-xl bg-slate-900 border border-slate-700 text-xs"
                      >
                        <div className="font-display font-bold text-white truncate max-w-[140px]">
                          {h.item.name}
                        </div>
                        <div className="text-[11px] font-num text-slate-300">
                          {h.winnerUsername ? (
                            <span>
                              Won by <strong className="text-amber-300">{h.winnerUsername}</strong> · 💎 {h.finalBid}
                            </span>
                          ) : (
                            <span className="text-slate-500">No bids</span>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        {/* RIGHT: LIVE BID FEED + AUCTION CHAT */}
        <div className="shrink-0 lg:shrink lg:col-span-5 xl:col-span-4 flex flex-col gap-3 lg:min-h-0">
          {/* Live Bid History */}
          <div className="shrink-0 lg:shrink rounded-3xl bg-slate-900/92 backdrop-blur-md border-2 border-slate-700 p-3.5 flex flex-col min-h-[160px] max-h-[260px] lg:max-h-[34dvh]">
            <div className="text-xs font-extrabold uppercase tracking-wider text-amber-300 flex items-center justify-between mb-2">
              <span>Live Bid Feed</span>
              <span className="font-num text-slate-400">{state?.bids.length || 0} bids</span>
            </div>
            <div className="flex-1 overflow-y-auto game-scroll space-y-1.5 pr-1">
              {!state || state.bids.length === 0 ? (
                <div className="text-xs text-slate-500 text-center py-6">No bids placed on this lot yet.</div>
              ) : (
                state.bids.map((b, i) => (
                  <div
                    key={b.id}
                    className={`px-2.5 py-1.5 rounded-xl border flex items-center justify-between gap-2 text-xs ${
                      i === 0
                        ? 'bg-amber-400/15 border-amber-400/60 text-amber-200'
                        : 'bg-slate-800/75 border-slate-700 text-slate-200'
                    }`}
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <SkinThumb skinId={b.skin} size={22} />
                      <span className="font-display font-bold truncate">{b.username}</span>
                      <StaffRankBadge rank={b.rank} compact />
                    </div>
                    <span className="font-num font-extrabold text-sky-300 shrink-0">💎 {b.amount} TC</span>
                  </div>
                ))
              )}
            </div>
          </div>

          {/* Live Auction Chat */}
          <div className="shrink-0 lg:flex-1 min-h-[200px] max-h-[300px] lg:max-h-none rounded-3xl bg-slate-900/92 backdrop-blur-md border-2 border-slate-700 p-3.5 flex flex-col">
            <div className="text-xs font-extrabold uppercase tracking-wider text-sky-300 mb-2">
              Auction Floor Chat
            </div>
            <div className="flex-1 overflow-y-auto game-scroll space-y-1.5 pr-1 mb-2">
              {!state || state.chat.length === 0 ? (
                <div className="text-xs text-slate-500 text-center py-6">
                  Chat with other bidders live while watching the lot!
                </div>
              ) : (
                state.chat.map(m => (
                  <div
                    key={m.id}
                    className={`text-xs px-2.5 py-1 rounded-lg ${
                      m.isSystem ? 'bg-amber-500/15 border border-amber-400/40 text-amber-200' : 'bg-slate-800/60 text-slate-100'
                    }`}
                  >
                    {!m.isSystem && (
                      <span className="inline-flex items-center gap-1 mr-1.5 font-display font-bold text-sky-300">
                        {m.rank && <StaffRankBadge rank={m.rank} compact />}
                        <span>{m.username}:</span>
                      </span>
                    )}
                    <span className="break-words">{m.text}</span>
                  </div>
                ))
              )}
              <div ref={chatEndRef} />
            </div>

            <form onSubmit={sendChat} className="flex items-center gap-1.5">
              <input
                type="text"
                maxLength={140}
                value={chatInput}
                onChange={e => setChatInput(e.target.value)}
                placeholder="Say something to bidders..."
                className="flex-1 px-3 py-2 rounded-xl bg-slate-800 border border-slate-700 text-xs text-white focus:outline-none focus:border-sky-400"
              />
              <button
                type="submit"
                disabled={!chatInput.trim()}
                className="arcade-btn px-3 py-2 rounded-xl bg-sky-500 hover:bg-sky-400 disabled:opacity-45 text-slate-950 font-bold cursor-pointer"
              >
                <Send className="w-4 h-4" />
              </button>
            </form>
          </div>
        </div>
      </div>
    </div>
  );
}
