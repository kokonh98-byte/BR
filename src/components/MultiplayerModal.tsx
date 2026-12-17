import { useEffect, useState } from 'react';
import { ArrowLeft, Ban, Compass, Dices, Footprints, Gavel, Lock, Shield, Store, Swords, Users, X } from 'lucide-react';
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
  { id: 'tictactoe', lockId: 'minigame:tictactoe', name: 'Tic-Tac-Toe 1v1', desc: 'Classic 3×3 duel · Optional stakes', icon: '⭕' },
  { id: 'dotsandboxes', lockId: 'minigame:dotsandboxes', name: 'Dots & Boxes', desc: 'Claim squares in turn-based 1v1', icon: '🔲' },
  { id: 'mills', lockId: 'minigame:mills', name: 'Mills (Morris)', desc: 'Classic 9-piece board strategy 1v1', icon: '♟️' },
  { id: 'rps', lockId: 'minigame:rps', name: 'Rock-Paper-Scissors', desc: 'Best of 3 (2 wins) · Coins & Items', icon: '✊' },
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
  const [counts, setCounts] = useState<RoomCountsResponse>(EMPTY_COUNTS);
  const [selectedRoom, setSelectedRoom] = useState<{ id: PublicRaceRoomId; name: string } | null>(null);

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
        else onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose, selectedRoom]);

  const lockedSet = new Set(counts.lockedRooms || []);
  const isRoomBanned = (roomId: string) => {
    const list = counts.roomBans?.[roomId] || [];
    return list.some(u => u.toLowerCase() === username.toLowerCase());
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-md flex items-center justify-center p-2.5 sm:p-4 select-none">
      <div
        className="relative w-full max-w-5xl max-h-[92dvh] overflow-y-auto game-scroll rounded-3xl bg-slate-900/95 border border-white/15 shadow-2xl p-3.5 sm:p-6 text-white"
      >
        <div className="flex items-start justify-between mb-4 [@media(max-height:500px)]:mb-3">
          <div>
            <h2 className="font-display text-2xl sm:text-4xl font-bold tracking-tight leading-none">
              {selectedRoom ? `${selectedRoom.name} · Choose Mode` : 'Multiplayer'}
            </h2>
            <p className="text-xs sm:text-sm text-slate-400 font-medium mt-1">
              {selectedRoom
                ? `Pick whether to play a Wager Match or normal multiplayer race in ${selectedRoom.name}`
                : 'Race up to 4 players, trade in Marketplace Sectors, or duel 1v1 in Mini-Games'}
            </p>
          </div>
          <button
            onClick={() => {
              sound.click();
              onClose();
            }}
            className="arcade-btn w-10 h-10 sm:w-11 sm:h-11 rounded-full bg-gradient-to-b from-red-500 to-red-700 border border-white/25 flex items-center justify-center shadow-lg cursor-pointer shrink-0"
          >
            <X className="w-5 h-5 stroke-[3]" />
          </button>
        </div>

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
                  <div className="w-12 h-12 rounded-xl bg-slate-950/35 border border-white/25 flex items-center justify-center">
                    <Users className="w-6 h-6 text-white" />
                  </div>
                  <span className="px-2.5 py-1 rounded-lg bg-slate-950/50 text-sky-200 font-num text-xs font-bold">
                    No Stake Needed
                  </span>
                </div>
                <div>
                  <div className="font-display text-xl sm:text-2xl font-bold text-white text-outline-sm">
                    3-Round Championship Race
                  </div>
                  <p className="text-xs sm:text-sm text-sky-100/90 mt-1">
                    Championship race across 3 full rounds! Points per round: 1st 10 · 2nd 6 · 3rd 4 · 4th 3. Highest total points wins the podium prizes!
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
                  <div className="w-12 h-12 rounded-xl bg-slate-950/35 border border-white/25 flex items-center justify-center">
                    <Swords className="w-6 h-6 text-amber-200" />
                  </div>
                  <span className="px-2.5 py-1 rounded-lg bg-slate-950/60 text-amber-300 font-num text-xs font-bold">
                    3 Rounds · Winner Takes All
                  </span>
                </div>
                <div>
                  <div className="font-display text-xl sm:text-2xl font-bold text-white text-outline-sm">
                    3-Round Wager Match
                  </div>
                  <p className="text-xs sm:text-sm text-amber-50/95 mt-1">
                    Bet Gold, Blue Gems, or up to 6 items! Compete over 3 rounds; the racer with the most championship points takes the entire wager pot!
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
          <div className="space-y-5">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              {/* LEFT: RUNNING LOBBIES */}
              <div>
                <div className="flex items-center justify-between text-xs font-extrabold uppercase tracking-widest text-slate-400 mb-2">
                  <span>RUNNING LOBBIES</span>
                  <span className="text-amber-300">Max 4 · Play or Wager</span>
                </div>
                <div className="space-y-2">
                  {RUNNING_LOBBIES.map(lobby => {
                    const online = counts.race[lobby.id] || 0;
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
                        className={`arcade-btn w-full h-13 px-3.5 py-2 rounded-2xl bg-slate-950/80 border border-white/10 flex items-center justify-between shadow ${
                          blocked ? 'opacity-50 cursor-not-allowed' : 'hover:bg-slate-800/80 hover:border-sky-400/50 cursor-pointer'
                        }`}
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <Footprints className="w-5 h-5 text-sky-400 shrink-0" />
                          <div className="text-left min-w-0">
                            <div className="font-display text-sm sm:text-base font-bold text-white leading-none flex items-center gap-1.5 flex-wrap">
                              <span>{lobby.name}</span>
                              {lobby.id === 'run-crew' && (
                                <span className="px-1.5 py-0.5 rounded bg-cyan-500/20 border border-cyan-400/50 text-[10px] text-cyan-300 font-num font-extrabold">
                                  2x Crew Pts
                                </span>
                              )}
                              {isLocked && (
                                <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-rose-500/20 border border-rose-400/50 text-[10px] text-rose-300">
                                  <Lock className="w-2.5 h-2.5" /> Locked
                                </span>
                              )}
                              {bannedHere && (
                                <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-red-600/25 border border-red-400/60 text-[10px] text-red-300">
                                  <Ban className="w-2.5 h-2.5" /> Banned
                                </span>
                              )}
                            </div>
                            <div className="text-[11px] text-slate-400 mt-1 truncate">
                              Click to choose: Wager Game or Play with Others
                            </div>
                          </div>
                        </div>
                        <span
                          className={`font-num text-xs font-extrabold px-2.5 py-1 rounded-lg border shrink-0 ${
                            isFull
                              ? 'bg-rose-500/20 border-rose-500/50 text-rose-300'
                              : 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
                          }`}
                        >
                          {online} / 4
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* RIGHT: MARKETPLACE SECTORS */}
              <div>
                <div className="flex items-center justify-between text-xs font-extrabold uppercase tracking-widest text-slate-400 mb-2">
                  <span>MARKETPLACE SECTORS</span>
                  <span className="text-emerald-400">Unlimited Deals</span>
                </div>
                <div className="space-y-2.5">
                  {MARKETPLACE_SECTORS.map(sec => {
                    const online = counts.marketplace[sec.id] || 0;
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
                        className={`arcade-btn w-full p-3 rounded-2xl bg-slate-950/80 border border-white/10 flex items-center justify-between gap-2 shadow ${
                          blocked ? 'opacity-50 cursor-not-allowed' : 'hover:bg-slate-800/80 hover:border-emerald-400/50 cursor-pointer'
                        }`}
                      >
                        <div className="flex items-center gap-3 text-left min-w-0">
                          <div className="w-10 h-10 rounded-xl bg-emerald-500/15 border border-emerald-400/40 flex items-center justify-center shrink-0">
                            <Store className="w-5 h-5 text-emerald-400" />
                          </div>
                          <div className="min-w-0">
                            <div className="font-display text-sm sm:text-base font-bold text-emerald-300 leading-none flex items-center gap-1.5 flex-wrap">
                              <span>Marketplace · {sec.label}</span>
                              {isLocked && (
                                <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-rose-500/20 border border-rose-400/50 text-[10px] text-rose-300">
                                  <Lock className="w-2.5 h-2.5" /> Locked
                                </span>
                              )}
                              {bannedHere && (
                                <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-red-600/25 border border-red-400/60 text-[10px] text-red-300">
                                  <Ban className="w-2.5 h-2.5" /> Banned
                                </span>
                              )}
                            </div>
                            <div className="text-[11px] text-slate-400 mt-1 truncate">{sec.desc}</div>
                          </div>
                        </div>
                        <span className="font-num text-xs font-extrabold px-2.5 py-1 rounded-lg bg-emerald-500/15 border border-emerald-500/40 text-emerald-300 shrink-0">
                          {online} online
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* LIVE BIDDING WARS & RUN CREWS WARS FEATURED ROW */}
            {(onOpenBiddingRoom || onOpenCrews) && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {onOpenBiddingRoom && (
                  <button
                    type="button"
                    onClick={() => {
                      sound.click();
                      onOpenBiddingRoom();
                    }}
                    className="arcade-btn p-3.5 rounded-2xl bg-gradient-to-r from-amber-500/20 via-orange-500/15 to-slate-950 border-2 border-amber-400/75 hover:border-amber-300 text-left flex items-center justify-between gap-3 cursor-pointer shadow-lg"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-11 h-11 rounded-xl bg-amber-400/20 border border-amber-300 flex items-center justify-center text-amber-300 shrink-0">
                        <Gavel className="w-6 h-6" />
                      </div>
                      <div className="min-w-0">
                        <div className="font-display text-base font-bold text-amber-300 leading-none">
                          Live Bidding Wars Room
                        </div>
                        <div className="text-[11px] text-slate-300 mt-1 truncate">
                          Hourly ultra-rare auctions · Bid with TC (💎) &amp; overtime snipes!
                        </div>
                      </div>
                    </div>
                    <span className="font-num text-xs font-extrabold px-2.5 py-1 rounded-lg bg-amber-400/20 border border-amber-400/60 text-amber-200 shrink-0">
                      {counts.bidding || 0} live
                    </span>
                  </button>
                )}

                {onOpenCrews && (
                  <button
                    type="button"
                    onClick={() => {
                      sound.click();
                      onOpenCrews();
                    }}
                    className="arcade-btn p-3.5 rounded-2xl bg-gradient-to-r from-cyan-500/20 via-sky-500/15 to-slate-950 border-2 border-cyan-400/75 hover:border-cyan-300 text-left flex items-center justify-between gap-3 cursor-pointer shadow-lg"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-11 h-11 rounded-xl bg-cyan-400/20 border border-cyan-300 flex items-center justify-center text-cyan-300 shrink-0">
                        <Shield className="w-6 h-6" />
                      </div>
                      <div className="min-w-0">
                        <div className="font-display text-base font-bold text-cyan-300 leading-none">
                          Run Crews &amp; Weekly Wars
                        </div>
                        <div className="text-[11px] text-slate-300 mt-1 truncate">
                          Join a squad, win Weekly War Mystery Packs &amp; earn 2x in Run Crew!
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

            {/* OPEN WORLD ROOMS (PLAZA, BANK & CASINO) */}
            <div>
              <div className="flex items-center justify-between text-xs font-extrabold uppercase tracking-widest text-slate-400 mb-2">
                <span className="flex items-center gap-1.5">
                  <Compass className="w-4 h-4 text-sky-400" />
                  <span>OPEN WORLD HUBS, BANK &amp; CASINO</span>
                </span>
                <span className="text-sky-300">6 World Rooms</span>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2">
                {WORLD_ROOMS.map(wr => {
                  const online = counts.world?.[wr.id] || 0;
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
                      className={`arcade-btn p-2.5 rounded-2xl bg-slate-950/80 border border-white/10 text-left flex flex-col justify-between gap-1.5 shadow ${
                        blocked ? 'opacity-50 cursor-not-allowed' : 'hover:bg-slate-800/80 hover:border-sky-400/55 cursor-pointer'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1">
                        <span className="text-lg">{wr.icon}</span>
                        <span className="font-num text-[10px] font-extrabold px-1.5 py-0.5 rounded bg-sky-500/15 border border-sky-400/40 text-sky-300">
                          {online} online
                        </span>
                      </div>
                      <div>
                        <div className="font-display text-xs sm:text-sm font-bold text-sky-200 flex items-center gap-1 flex-wrap">
                          <span>{wr.label}</span>
                          {isLocked && (
                            <span className="inline-flex items-center gap-0.5 px-1 rounded bg-rose-500/20 text-[9px] text-rose-300">
                              <Lock className="w-2.5 h-2.5" />
                            </span>
                          )}
                          {bannedHere && (
                            <span className="inline-flex items-center gap-0.5 px-1 rounded bg-red-600/25 text-[9px] text-red-300">
                              <Ban className="w-2.5 h-2.5" />
                            </span>
                          )}
                        </div>
                        <div className="text-[10px] text-slate-400 mt-0.5 leading-tight">{wr.desc}</div>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* MINI-GAMES ARENA (5 ROOMS) */}
            <div>
              <div className="flex items-center justify-between text-xs font-extrabold uppercase tracking-widest text-slate-400 mb-2">
                <span className="flex items-center gap-1.5">
                  <Dices className="w-4 h-4 text-amber-400" />
                  <span>MINI-GAMES ARENA (1V1 ROOMS &amp; LIVE PLAZA)</span>
                </span>
                <span className="text-amber-300">5 Game Modes</span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
                {MINIGAME_ROOMS.map(room => {
                  const online = counts.minigame?.[room.id] || 0;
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
                      className={`arcade-btn p-3 rounded-2xl bg-slate-950/80 border border-white/10 text-left flex flex-col justify-between gap-2 shadow ${
                        blocked ? 'opacity-50 cursor-not-allowed' : 'hover:bg-slate-800/80 hover:border-amber-400/55 cursor-pointer'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xl">{room.icon}</span>
                        <span className="font-num text-[11px] font-extrabold px-2 py-0.5 rounded bg-amber-500/15 border border-amber-400/40 text-amber-300">
                          {online} online
                        </span>
                      </div>
                      <div>
                        <div className="font-display text-sm font-bold text-amber-300 flex items-center gap-1 flex-wrap">
                          <span>{room.name}</span>
                          {isLocked && (
                            <span className="inline-flex items-center gap-0.5 px-1 py-0.2 rounded bg-rose-500/20 text-[9px] text-rose-300">
                              <Lock className="w-2.5 h-2.5" /> Locked
                            </span>
                          )}
                          {bannedHere && (
                            <span className="inline-flex items-center gap-0.5 px-1 py-0.2 rounded bg-red-600/25 text-[9px] text-red-300">
                              <Ban className="w-2.5 h-2.5" /> Banned
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-slate-400 mt-0.5">{room.desc}</div>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        <div className="mt-5 pt-3 border-t border-white/10 flex items-center gap-2 text-xs text-slate-400 font-medium">
          <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 shadow-[0_0_8px_#34d399]" />
          <span>
            Server online · Race (1st: 100🪙 · 2nd: 50🪙 · 3rd: 25🪙), post deals in Marketplace, or duel in Mini-Games
          </span>
        </div>
      </div>
    </div>
  );
}
