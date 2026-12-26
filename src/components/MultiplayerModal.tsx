import { useEffect, useState } from 'react';
import {
  ArrowLeft,
  Ban,
  Compass,
  Dices,
  Footprints,
  Gavel,
  Lock,
  Radio,
  Shield,
  Store,
  Swords,
  Users,
  X,
} from 'lucide-react';
import type { Socket } from 'socket.io-client';
import {
  isStaffRank,
  type MarketplaceSectorId,
  type MiniGameKind,
  type OpenWorldRoomId,
  type RaceLobbyId,
  type RoomCountsResponse,
  type UserRank,
} from '../types/game';
import { apiFetch } from '../utils/api';
import { sound } from '../utils/sound';
import { useSpringClose } from '../hooks/useSpringClose';

interface MultiplayerModalProps {
  socket: Socket | null;
  username: string;
  userRank: UserRank;
  onJoinWorldRoom: (roomId: OpenWorldRoomId) => void;
  onJoinMarketplace: (sectorId: MarketplaceSectorId) => void;
  onJoinRaceLobby: (lobbyId: RaceLobbyId, openWagerPrompt?: boolean) => void;
  onOpenMiniGames: (kind: MiniGameKind) => void;
  onOpenBiddingRoom?: () => void;
  onOpenCrews?: () => void;
  onClose: () => void;
}

const EMPTY_COUNTS: RoomCountsResponse = {
  world: {
    'marketroom-a': 0,
    'marketroom-b': 0,
    'casino-a': 0,
    'casino-b': 0,
  },
  marketplace: {
    'sector-a': 0,
    'sector-b': 0,
    'sector-c': 0,
  },
  race: {
    'fast-lane': 0,
    'chill-runs': 0,
    'run-crew': 0,
    'speed-trials': 0,
  },
  minigame: {
    coinflip: 0,
    tictactoe: 0,
    dotsandboxes: 0,
    mills: 0,
    rps: 0,
  },
  bidding: 0,
  lockedRooms: [],
  roomBans: {},
};

type PublicRaceRoomId = 'fast-lane' | 'chill-runs' | 'run-crew' | 'speed-trials';
type HubTab = 'all' | 'races' | 'market' | 'world' | 'minigames';

const RUNNING_LOBBIES: Array<{ id: PublicRaceRoomId; name: string }> = [
  { id: 'fast-lane', name: 'Fast Lane' },
  { id: 'chill-runs', name: 'Chill Runs' },
  { id: 'run-crew', name: 'Run Crew' },
  { id: 'speed-trials', name: 'Speed Trials' },
];

const MARKETPLACE_SECTORS: Array<{ id: MarketplaceSectorId; label: string; desc: string }> = [
  { id: 'sector-a', label: 'Sector A', desc: 'Main trading hub · Unlimited deals' },
  { id: 'sector-b', label: 'Sector B', desc: 'High-volume trade hall · Unlimited deals' },
  { id: 'sector-c', label: 'Sector C', desc: 'Collectibles & skins exchange' },
];

const MINIGAME_ROOMS: Array<{ id: MiniGameKind; lockId: string; name: string; desc: string; icon: string }> = [
  { id: 'coinflip', lockId: 'minigame:coinflip', name: 'CoinFlip Arena', desc: '1v1 Heads vs Tails · Coins & Items', icon: '🪙' },
  { id: 'tictactoe', lockId: 'minigame:tictactoe', name: 'Infinity Tic-Tac-Toe', desc: 'Max 3 marks each — 4th deletes oldest!', icon: '∞' },
  { id: 'dotsandboxes', lockId: 'minigame:dotsandboxes', name: 'Dots & Boxes', desc: 'Claim squares in turn-based 1v1', icon: '🔲' },
  { id: 'mills', lockId: 'minigame:mills', name: 'Mills (Morris)', desc: '9-piece board strategy 1v1', icon: '♟️' },
  { id: 'rps', lockId: 'minigame:rps', name: 'Rock-Paper-Scissors', desc: 'Best of 3 · Coins & Items', icon: '✊' },
];

const WORLD_ROOMS: Array<{ id: OpenWorldRoomId; label: string; desc: string; icon: string }> = [
  { id: 'marketroom-a', label: 'MarketRooms A', desc: 'Open Plaza · Bar, Wheel & P2P Trade', icon: '🏙️' },
  { id: 'marketroom-b', label: 'MarketRooms B', desc: 'Plaza B · Hangout & Trade Lounge', icon: '🌆' },
  { id: 'casino-a', label: 'Casino A', desc: 'Prize Wheel, Tables & CoinFlip', icon: '🎰' },
  { id: 'casino-b', label: 'Casino B', desc: 'VIP Casino Hall & High Stakes', icon: '🎲' },
];

export function MultiplayerModal({
  socket,
  username,
  userRank,
  onJoinWorldRoom,
  onJoinMarketplace,
  onJoinRaceLobby,
  onOpenMiniGames,
  onOpenBiddingRoom,
  onOpenCrews,
  onClose,
}: MultiplayerModalProps) {
  const { handleClose, backdropClass, panelClass } = useSpringClose(onClose);
  const [counts, setCounts] = useState<RoomCountsResponse>(EMPTY_COUNTS);
  const [selectedRoom, setSelectedRoom] = useState<{ id: PublicRaceRoomId; name: string } | null>(null);
  const [hubTab, setHubTab] = useState<HubTab>('all');

  useEffect(() => {
    apiFetch<RoomCountsResponse>('/api/rooms')
      .then(setCounts)
      .catch(() => {});

    if (!socket) return;
    const onCounts = (next: RoomCountsResponse) => {
      if (next && next.race && next.marketplace) setCounts(next);
    };
    socket.on('rooms:counts', onCounts);
    return () => {
      socket.off('rooms:counts', onCounts);
    };
  }, [socket]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        sound.click();
        if (selectedRoom) setSelectedRoom(null);
        else handleClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [handleClose, selectedRoom]);

  const lockedSet = new Set(counts.lockedRooms || []);
  const isRoomBanned = (roomId: string) => {
    const list = counts.roomBans?.[roomId] || [];
    return list.some(u => u.toLowerCase() === username.toLowerCase());
  };

  const raceTotal = Object.values(counts.race || {}).reduce((s, n) => s + (n || 0), 0);
  const marketTotal = Object.values(counts.marketplace || {}).reduce((s, n) => s + (n || 0), 0) + (counts.bidding || 0);
  const worldTotal = Object.values(counts.world || {}).reduce((s, n) => s + (n || 0), 0);
  const miniTotal = Object.values(counts.minigame || {}).reduce((s, n) => s + (n || 0), 0);
  const grandTotal = raceTotal + marketTotal + worldTotal + miniTotal;
  const barDenom = Math.max(1, grandTotal);

  const getActivityBadge = (count: number, cap?: number) => {
    if (cap && count >= cap) return { label: 'FULL', cls: 'bg-rose-500/20 text-rose-300 border-rose-400/50' };
    if (count >= 8) return { label: 'HOT', cls: 'bg-orange-500/20 text-amber-200 border-orange-400/50' };
    if (count >= 3) return { label: 'LIVE', cls: 'bg-emerald-500/20 text-emerald-300 border-emerald-400/50' };
    if (count >= 1) return { label: 'ACTIVE', cls: 'bg-sky-500/20 text-sky-300 border-sky-400/45' };
    return { label: 'OPEN', cls: 'bg-slate-800/80 text-slate-400 border-slate-700' };
  };

  return (
    <div
      className={`fixed inset-0 z-50 bg-slate-950/85 backdrop-blur-md flex items-center justify-center p-2.5 sm:p-4 select-none ${backdropClass}`}
      onClick={handleClose}
    >
      <div
        className={`relative w-full max-w-5xl max-h-[90dvh] flex flex-col rounded-3xl bg-gradient-to-b from-slate-900/95 via-[#0b1222]/95 to-slate-950/95 border border-sky-400/25 shadow-[0_24px_80px_rgba(2,6,23,0.9),0_0_40px_rgba(56,189,248,0.12)] text-white overflow-hidden ${panelClass}`}
        onClick={e => e.stopPropagation()}
      >
        {/* Top Neon Accent Line */}
        <div className="h-[2px] w-full bg-gradient-to-r from-sky-500 via-emerald-400 to-amber-400 shrink-0" />

        {/* Modern Live Hub Header */}
        <div className="px-4 sm:px-5 py-3 bg-slate-950/75 border-b border-white/10 flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div className="min-w-0">
            <div className="flex items-center gap-2.5 flex-wrap">
              <h2 className="font-display text-xl sm:text-3xl font-bold tracking-tight leading-none bg-gradient-to-r from-white via-sky-100 to-emerald-200 bg-clip-text text-transparent">
                {selectedRoom ? `${selectedRoom.name} · Choose Mode` : 'Online Hub'}
              </h2>
              {!selectedRoom && (
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-500/15 border border-emerald-400/45 text-emerald-300 font-num text-[11px] font-extrabold shadow-[0_0_16px_rgba(16,185,129,0.2)]">
                  <span className="relative flex h-2 w-2">
                    <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
                    <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-400" />
                  </span>
                  {grandTotal} LIVE
                </span>
              )}
            </div>
            <p className="text-[11px] sm:text-xs text-slate-400 font-medium mt-1">
              {selectedRoom
                ? `Pick Wager Match or Standard Championship Race in ${selectedRoom.name}`
                : 'Real-time activity across Race Lobbies, Marketplace, Bidding, 3D Hubs & Mini-Games'}
            </p>
          </div>
          <button
            onClick={() => {
              sound.click();
              handleClose();
            }}
            className="arcade-btn w-9 h-9 rounded-full bg-gradient-to-b from-red-500 to-red-700 border border-white/25 flex items-center justify-center shadow-lg cursor-pointer shrink-0"
          >
            <X className="w-4 h-4 stroke-[3]" />
          </button>
        </div>

        {/* Live Population Distribution Pulse Bar */}
        {!selectedRoom && (
          <div className="px-4 sm:px-5 pt-2.5 pb-1 bg-slate-950/55 shrink-0 space-y-1.5">
            <div className="flex items-center justify-between text-[10px] font-bold uppercase tracking-wider text-slate-400">
              <span className="inline-flex items-center gap-1.5">
                <Radio className="w-3 h-3 text-emerald-400 animate-pulse" />
                Live Network Pulse
              </span>
              <div className="flex items-center gap-3 font-num">
                <span className="text-sky-300">Races {raceTotal}</span>
                <span className="text-emerald-300">Market {marketTotal}</span>
                <span className="text-cyan-300">3D {worldTotal}</span>
                <span className="text-amber-300">Mini {miniTotal}</span>
              </div>
            </div>
            <div className="h-1.5 w-full rounded-full bg-slate-800/90 overflow-hidden flex">
              <div className="bg-sky-400 transition-all duration-500" style={{ width: `${(raceTotal / barDenom) * 100}%` }} />
              <div className="bg-emerald-400 transition-all duration-500" style={{ width: `${(marketTotal / barDenom) * 100}%` }} />
              <div className="bg-cyan-400 transition-all duration-500" style={{ width: `${(worldTotal / barDenom) * 100}%` }} />
              <div className="bg-amber-400 transition-all duration-500" style={{ width: `${(miniTotal / barDenom) * 100}%` }} />
            </div>
          </div>
        )}

        {/* Category Tabs (hidden when picking wager vs normal race inside selectedRoom) */}
        {!selectedRoom && (
          <div className="px-4 sm:px-5 py-2 bg-slate-950/50 border-b border-white/10 flex items-center gap-1.5 overflow-x-auto game-scroll shrink-0">
            {[
              { id: 'all' as HubTab, label: 'All Rooms', count: grandTotal },
              { id: 'races' as HubTab, label: '🏃 Races & Crews', count: raceTotal },
              { id: 'market' as HubTab, label: '🏪 Market & Bidding', count: marketTotal },
              { id: 'world' as HubTab, label: '🏙️ 3D World Hubs', count: worldTotal },
              { id: 'minigames' as HubTab, label: '🎲 Mini-Games', count: miniTotal },
            ].map(t => (
              <button
                key={t.id}
                type="button"
                onClick={() => {
                  sound.tab();
                  setHubTab(t.id);
                }}
                className={`px-3 py-1.5 rounded-xl font-display text-xs font-bold flex items-center gap-1.5 whitespace-nowrap border cursor-pointer transition ${
                  hubTab === t.id
                    ? 'bg-gradient-to-r from-sky-400 to-cyan-300 text-slate-950 border-white/50 shadow-[0_0_16px_rgba(56,189,248,0.3)]'
                    : 'bg-slate-800/70 text-slate-300 border-white/10 hover:bg-slate-800 hover:border-white/25'
                }`}
              >
                <span>{t.label}</span>
                {t.count > 0 && (
                  <span
                    className={`px-1.5 py-0.2 rounded-full font-num text-[10px] font-extrabold ${
                      hubTab === t.id ? 'bg-slate-950/20 text-slate-950' : 'bg-emerald-500/20 text-emerald-300'
                    }`}
                  >
                    {t.count}
                  </span>
                )}
              </button>
            ))}
          </div>
        )}

        {/* Scrollable Compact Content Area */}
        <div className="flex-1 overflow-y-auto p-3.5 sm:p-4 space-y-3.5 game-scroll">
          {selectedRoom ? (
            <div className="space-y-4">
              <div className="flex items-center justify-between bg-[#111317] border-2 border-slate-800 rounded-xl px-4 py-2.5">
                <div className="flex items-center gap-2.5">
                  <Footprints className="w-5 h-5 text-sky-400" />
                  <span className="font-display text-base sm:text-lg font-bold">{selectedRoom.name}</span>
                </div>
                <span className="font-num text-xs font-extrabold px-2.5 py-1 rounded-lg bg-emerald-500/15 border border-emerald-500/40 text-emerald-300">
                  {counts.race[selectedRoom.id] || 0} / 4 Runners Online
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <button
                  type="button"
                  onClick={() => {
                    sound.click();
                    onJoinRaceLobby(selectedRoom.id, false);
                  }}
                  className="arcade-btn rounded-2xl bg-gradient-to-b from-sky-500 via-blue-600 to-indigo-700 border-[3px] border-slate-950 p-5 text-left shadow-[0_6px_0_#09111e] flex flex-col justify-between gap-3 cursor-pointer"
                >
                  <div className="flex items-center justify-between">
                    <div className="w-11 h-11 rounded-xl bg-slate-950/35 border border-white/25 flex items-center justify-center">
                      <Users className="w-6 h-6 text-white" />
                    </div>
                    <span className="px-2.5 py-1 rounded-lg bg-slate-950/50 text-sky-200 font-num text-xs font-bold">
                      No Stake Needed
                    </span>
                  </div>
                  <div>
                    <div className="font-display text-xl font-bold text-white text-outline-sm">
                      3-Round Championship Race
                    </div>
                    <p className="text-xs text-sky-100/90 mt-1">
                      3 rounds: 1st 10 · 2nd 6 · 3rd 4 · 4th 3. Highest points wins podium Gold &amp; Crew War Pts!
                    </p>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    sound.click();
                    onJoinRaceLobby(selectedRoom.id, true);
                  }}
                  className="arcade-btn rounded-2xl bg-gradient-to-b from-amber-400 via-orange-500 to-red-600 border-[3px] border-slate-950 p-5 text-left shadow-[0_6px_0_#09111e] flex flex-col justify-between gap-3 cursor-pointer"
                >
                  <div className="flex items-center justify-between">
                    <div className="w-11 h-11 rounded-xl bg-slate-950/35 border border-white/25 flex items-center justify-center">
                      <Swords className="w-6 h-6 text-amber-200" />
                    </div>
                    <span className="px-2.5 py-1 rounded-lg bg-slate-950/60 text-amber-300 font-num text-xs font-bold">
                      3 Rounds · Winner Takes All
                    </span>
                  </div>
                  <div>
                    <div className="font-display text-xl font-bold text-white text-outline-sm">
                      3-Round Wager Match
                    </div>
                    <p className="text-xs text-amber-50/95 mt-1">
                      Bet Gold, Blue Gems, or up to 6 items! Top championship score takes the entire pot!
                    </p>
                  </div>
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    sound.click();
                    setSelectedRoom(null);
                  }}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-600 text-xs font-bold text-slate-200 cursor-pointer"
                >
                  <ArrowLeft className="w-4 h-4" />
                  <span>Back to All Rooms</span>
                </button>

                {selectedRoom.id === 'run-crew' && onOpenCrews && (
                  <button
                    type="button"
                    onClick={() => {
                      sound.click();
                      onOpenCrews();
                    }}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-cyan-500/20 hover:bg-cyan-500/30 border border-cyan-400 text-xs font-display font-bold text-cyan-200 cursor-pointer"
                  >
                    <Shield className="w-4 h-4 text-cyan-300" />
                    <span>Manage / Browse Run Crews (2x Crew War Points Here!)</span>
                  </button>
                )}
              </div>
            </div>
          ) : (
            <>
              {/* FEATURED ROW: BIDDING WARS & RUN CREWS (shown on all/races/market) */}
              {(hubTab === 'all' || hubTab === 'races' || hubTab === 'market') && (onOpenBiddingRoom || onOpenCrews) && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {onOpenBiddingRoom && (hubTab === 'all' || hubTab === 'market') && (
                    <button
                      type="button"
                      onClick={() => {
                        sound.click();
                        onOpenBiddingRoom();
                      }}
                      className="arcade-btn p-3 rounded-2xl bg-gradient-to-r from-amber-500/20 via-orange-500/15 to-slate-950 border-2 border-amber-400/75 hover:border-amber-300 text-left flex items-center justify-between gap-2.5 cursor-pointer shadow"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div className="w-10 h-10 rounded-xl bg-amber-400/20 border border-amber-300 flex items-center justify-center text-amber-300 shrink-0">
                          <Gavel className="w-5 h-5" />
                        </div>
                        <div className="min-w-0">
                          <div className="font-display text-sm sm:text-base font-bold text-amber-300 leading-none">
                            Live Bidding Wars Room
                          </div>
                          <div className="text-[11px] text-slate-300 mt-1 truncate">
                            Curated rare auctions · Bid with TC (💎) &amp; overtime snipes
                          </div>
                        </div>
                      </div>
                      <span className="font-num text-xs font-extrabold px-2.5 py-1 rounded-lg bg-amber-400/20 border border-amber-400/60 text-amber-200 shrink-0">
                        {counts.bidding || 0} live
                      </span>
                    </button>
                  )}

                  {onOpenCrews && (hubTab === 'all' || hubTab === 'races') && (
                    <button
                      type="button"
                      onClick={() => {
                        sound.click();
                        onOpenCrews();
                      }}
                      className="arcade-btn p-3 rounded-2xl bg-gradient-to-r from-cyan-500/20 via-sky-500/15 to-slate-950 border-2 border-cyan-400/75 hover:border-cyan-300 text-left flex items-center justify-between gap-2.5 cursor-pointer shadow"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div className="w-10 h-10 rounded-xl bg-cyan-400/20 border border-cyan-300 flex items-center justify-center text-cyan-300 shrink-0">
                          <Shield className="w-5 h-5" />
                        </div>
                        <div className="min-w-0">
                          <div className="font-display text-sm sm:text-base font-bold text-cyan-300 leading-none">
                            Run Crews &amp; Weekly Wars
                          </div>
                          <div className="text-[11px] text-slate-300 mt-1 truncate">
                            Boost crews, invite squadmates &amp; win Weekly Mystery Packs
                          </div>
                        </div>
                      </div>
                      <span className="font-display text-xs font-extrabold px-2.5 py-1 rounded-lg bg-cyan-400/20 border border-cyan-400/60 text-cyan-200 shrink-0">
                        Open Wars
                      </span>
                    </button>
                  )}
                </div>
              )}

              {/* RACES + MARKETPLACE COMPACT GRID */}
              {(hubTab === 'all' || hubTab === 'races' || hubTab === 'market') && (
                <div className={`grid grid-cols-1 ${hubTab === 'all' ? 'md:grid-cols-2' : ''} gap-3.5`}>
                  {(hubTab === 'all' || hubTab === 'races') && (
                    <div>
                      <div className="flex items-center justify-between text-[11px] font-extrabold uppercase tracking-widest text-slate-400 mb-1.5">
                        <span>🏃 Running Lobbies</span>
                        <span className="text-amber-300">Max 4 · Play or Wager</span>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        {RUNNING_LOBBIES.map(lobby => {
                          const online = counts.race[lobby.id] || 0;
                          const badge = getActivityBadge(online, 4);
                          const isFull = online >= 4;
                          const isLocked = lockedSet.has(lobby.id);
                          const bannedHere = isRoomBanned(lobby.id);
                          const blocked = (isLocked || bannedHere) && !isStaffRank(userRank);
                          return (
                            <button
                              key={lobby.id}
                              disabled={blocked}
                              onClick={() => {
                                sound.click();
                                setSelectedRoom(lobby);
                              }}
                              className={`arcade-btn px-3 py-2.5 rounded-2xl bg-gradient-to-br from-slate-950/90 to-sky-950/25 border border-white/10 flex items-center justify-between gap-2 shadow transition ${
                                blocked ? 'opacity-50 cursor-not-allowed' : 'hover:border-sky-400/60 hover:shadow-[0_0_20px_rgba(56,189,248,0.18)] cursor-pointer'
                              }`}
                            >
                              <div className="flex items-center gap-2 min-w-0">
                                <div className="relative shrink-0">
                                  <Footprints className="w-4 h-4 text-sky-400" />
                                  {online > 0 && <span className="absolute -top-0.5 -right-0.5 w-2 h-2 rounded-full bg-emerald-400" />}
                                </div>
                                <div className="text-left min-w-0">
                                  <div className="font-display text-sm font-bold text-white leading-tight flex items-center gap-1 flex-wrap">
                                    <span className="truncate">{lobby.name}</span>
                                    {lobby.id === 'run-crew' && (
                                      <span className="px-1 py-0.2 rounded bg-cyan-500/20 border border-cyan-400/50 text-[9px] text-cyan-300 font-num font-extrabold">
                                        2x
                                      </span>
                                    )}
                                    <span className={`px-1 py-0.2 rounded border text-[8px] font-extrabold ${badge.cls}`}>{badge.label}</span>
                                    {isLocked && <Lock className="w-3 h-3 text-rose-400" />}
                                    {bannedHere && <Ban className="w-3 h-3 text-red-400" />}
                                  </div>
                                  <div className="text-[10px] text-slate-400 truncate">Play or Wager</div>
                                </div>
                              </div>
                              <span
                                className={`font-num text-[11px] font-extrabold px-2 py-0.5 rounded-lg border shrink-0 ${
                                  isFull
                                    ? 'bg-rose-500/20 border-rose-500/50 text-rose-300'
                                    : 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
                                }`}
                              >
                                {online}/4
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {(hubTab === 'all' || hubTab === 'market') && (
                    <div>
                      <div className="flex items-center justify-between text-[11px] font-extrabold uppercase tracking-widest text-slate-400 mb-1.5">
                        <span>🏪 Marketplace Sectors</span>
                        <span className="text-emerald-400">Unlimited Deals</span>
                      </div>
                      <div className="space-y-1.5">
                        {MARKETPLACE_SECTORS.map(sec => {
                          const online = counts.marketplace[sec.id] || 0;
                          const badge = getActivityBadge(online);
                          const isLocked = lockedSet.has(sec.id);
                          const bannedHere = isRoomBanned(sec.id);
                          const blocked = (isLocked || bannedHere) && !isStaffRank(userRank);
                          return (
                            <button
                              key={sec.id}
                              disabled={blocked}
                              onClick={() => {
                                sound.click();
                                onJoinMarketplace(sec.id);
                              }}
                              className={`arcade-btn w-full px-3 py-2.5 rounded-2xl bg-gradient-to-r from-slate-950/90 to-emerald-950/25 border border-white/10 flex items-center justify-between gap-2 shadow transition ${
                                blocked ? 'opacity-50 cursor-not-allowed' : 'hover:border-emerald-400/60 hover:shadow-[0_0_20px_rgba(16,185,129,0.18)] cursor-pointer'
                              }`}
                            >
                              <div className="flex items-center gap-2.5 text-left min-w-0">
                                <div className="relative w-8 h-8 rounded-xl bg-emerald-500/15 border border-emerald-400/40 flex items-center justify-center shrink-0">
                                  <Store className="w-4 h-4 text-emerald-400" />
                                  {online > 0 && (
                                    <span className="absolute -top-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-emerald-400 border border-slate-950" />
                                  )}
                                </div>
                                <div className="min-w-0">
                                  <div className="font-display text-sm font-bold text-emerald-300 leading-tight flex items-center gap-1.5">
                                    <span>Marketplace · {sec.label}</span>
                                    <span className={`px-1.5 py-0.2 rounded border text-[9px] font-extrabold ${badge.cls}`}>{badge.label}</span>
                                    {isLocked && <Lock className="w-3 h-3 text-rose-400" />}
                                    {bannedHere && <Ban className="w-3 h-3 text-red-400" />}
                                  </div>
                                  <div className="text-[10px] text-slate-400 truncate">{sec.desc}</div>
                                </div>
                              </div>
                              <span className="font-num text-[11px] font-extrabold px-2.5 py-0.5 rounded-lg bg-emerald-500/15 border border-emerald-500/40 text-emerald-300 shrink-0">
                                {online} live
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* OPEN WORLD ROOMS */}
              {(hubTab === 'all' || hubTab === 'world') && (
                <div>
                  <div className="flex items-center justify-between text-[11px] font-extrabold uppercase tracking-widest text-slate-400 mb-1.5">
                    <span className="flex items-center gap-1.5">
                      <Compass className="w-3.5 h-3.5 text-sky-400" />
                      <span>3D World Hubs &amp; Casinos</span>
                    </span>
                    <span className="text-sky-300">Plaza, Bank, Bar &amp; Tables</span>
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    {WORLD_ROOMS.map(wr => {
                      const online = counts.world?.[wr.id] || 0;
                      const badge = getActivityBadge(online);
                      const isLocked = lockedSet.has(wr.id);
                      const bannedHere = isRoomBanned(wr.id);
                      const blocked = (isLocked || bannedHere) && !isStaffRank(userRank);
                      return (
                        <button
                          key={wr.id}
                          type="button"
                          disabled={blocked}
                          onClick={() => {
                            sound.click();
                            onJoinWorldRoom(wr.id);
                          }}
                          className={`arcade-btn p-2.5 rounded-2xl bg-gradient-to-br from-slate-950/90 to-cyan-950/20 border border-white/10 text-left flex flex-col justify-between gap-1.5 shadow transition ${
                            blocked ? 'opacity-50 cursor-not-allowed' : 'hover:border-sky-400/60 hover:shadow-[0_0_20px_rgba(34,211,238,0.16)] cursor-pointer'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-1">
                            <span className="text-base">{wr.icon}</span>
                            <div className="flex items-center gap-1">
                              <span className={`px-1 py-0.2 rounded border text-[8px] font-extrabold ${badge.cls}`}>{badge.label}</span>
                              <span className="font-num text-[10px] font-extrabold px-1.5 py-0.5 rounded bg-sky-500/15 border border-sky-400/40 text-sky-300">
                                {online}
                              </span>
                            </div>
                          </div>
                          <div>
                            <div className="font-display text-xs sm:text-sm font-bold text-sky-200 flex items-center gap-1 flex-wrap">
                              <span>{wr.label}</span>
                              {isLocked && <Lock className="w-3 h-3 text-rose-400" />}
                              {bannedHere && <Ban className="w-3 h-3 text-red-400" />}
                            </div>
                            <div className="text-[10px] text-slate-400 mt-0.5 leading-tight truncate">{wr.desc}</div>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* MINI-GAMES ARENA */}
              {(hubTab === 'all' || hubTab === 'minigames') && (
                <div>
                  <div className="flex items-center justify-between text-[11px] font-extrabold uppercase tracking-widest text-slate-400 mb-1.5">
                    <span className="flex items-center gap-1.5">
                      <Dices className="w-3.5 h-3.5 text-amber-400" />
                      <span>Mini-Games Arena (1v1)</span>
                    </span>
                    <span className="text-amber-300">5 Game Modes</span>
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2">
                    {MINIGAME_ROOMS.map(room => {
                      const online = counts.minigame?.[room.id] || 0;
                      const badge = getActivityBadge(online);
                      const isLocked = lockedSet.has(room.lockId);
                      const bannedHere = isRoomBanned(room.lockId);
                      const blocked = (isLocked || bannedHere) && !isStaffRank(userRank);
                      return (
                        <button
                          key={room.id}
                          disabled={blocked}
                          onClick={() => {
                            sound.click();
                            onOpenMiniGames(room.id);
                          }}
                          className={`arcade-btn p-2.5 rounded-2xl bg-gradient-to-br from-slate-950/90 to-amber-950/20 border border-white/10 text-left flex flex-col justify-between gap-1.5 shadow transition ${
                            blocked ? 'opacity-50 cursor-not-allowed' : 'hover:border-amber-400/60 hover:shadow-[0_0_20px_rgba(251,191,36,0.16)] cursor-pointer'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-1">
                            <span className="text-lg">{room.icon}</span>
                            <div className="flex items-center gap-1">
                              <span className={`px-1 py-0.2 rounded border text-[8px] font-extrabold ${badge.cls}`}>{badge.label}</span>
                              <span className="font-num text-[10px] font-extrabold px-1.5 py-0.5 rounded bg-amber-500/15 border border-amber-400/40 text-amber-300">
                                {online}
                              </span>
                            </div>
                          </div>
                          <div>
                            <div className="font-display text-xs sm:text-sm font-bold text-amber-300 flex items-center gap-1 flex-wrap">
                              <span className="truncate">{room.name}</span>
                              {isLocked && <Lock className="w-3 h-3 text-rose-400" />}
                              {bannedHere && <Ban className="w-3 h-3 text-red-400" />}
                            </div>
                            <div className="text-[10px] text-slate-400 mt-0.5 truncate">{room.desc}</div>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </>
          )}
        </div>

        <div className="px-4 sm:px-5 py-2.5 bg-slate-950/80 border-t border-white/10 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-400 font-medium shrink-0">
          <div className="flex items-center gap-2">
            <span className="w-2 h-2 rounded-full bg-emerald-400 shadow-[0_0_8px_#34d399] animate-pulse" />
            <span>
              Live server · Race (1st: 100🪙 · 2nd: 50🪙 · 3rd: 25🪙), trade in Marketplace, or duel in Mini-Games
            </span>
          </div>
          <span className="font-num font-bold text-emerald-300">{grandTotal} players active now</span>
        </div>
      </div>
    </div>
  );
}
