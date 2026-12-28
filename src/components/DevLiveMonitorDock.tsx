import {
  Activity,
  Clock,
  Film,
  MapPin,
  Search,
  Shield,
  Sparkles,
  Trophy,
  Users,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import type { Socket } from 'socket.io-client';
import { DOGS, getItemDef, getSkinDef } from '../data/catalog';
import type { CustomSkinColors, EquippedOutfit, OutfitCategory } from '../types/game';
import { sound } from '../utils/sound';
import { CharacterPreview, ItemThumb, SkinThumb } from './CharacterPreview';
import { DevReplayGalleryModal } from './DevReplayGalleryModal';
import { StaffRankBadge, formatPlayerId } from './RankBadge';

export interface DevLivePlayer {
  username: string;
  playerId?: number;
  skin: string;
  equipped?: EquippedOutfit;
  customColors?: CustomSkinColors;
  dogId?: string;
  avatarFrame?: string;
  level: number;
  rank: string;
  screen: string;
  location: string;
  activityDetail?: string;
  status: 'playing' | 'lobby' | 'idle';
  phase: string;
  score: number;
  gold: number;
  blue: number;
  best?: number;
  gamesPlayed?: number;
  roundsWon?: number;
  roundsLost?: number;
  crewTag?: string;
  crewName?: string;
  crewColor?: string;
  bio?: string;
  roomPeers?: string[];
  onlineSince?: number;
  isStaff?: boolean;
}

interface DevLiveMonitorDockProps {
  socket: Socket | null;
  authToken: string;
  currentUsername?: string;
}

const OUTFIT_SLOTS: Array<{ key: OutfitCategory; label: string }> = [
  { key: 'head', label: 'Head' },
  { key: 'eyes', label: 'Eyes' },
  { key: 'mouth', label: 'Mouth' },
  { key: 'neck', label: 'Neck' },
  { key: 'hands', label: 'Hands' },
  { key: 'shoes', label: 'Shoes' },
  { key: 'wings', label: 'Wings' },
];

function statusColor(status: DevLivePlayer['status']): string {
  if (status === 'playing') return 'bg-emerald-400';
  if (status === 'lobby') return 'bg-amber-400';
  return 'bg-sky-400';
}

function statusBadge(status: DevLivePlayer['status']): { label: string; cls: string } {
  if (status === 'playing') {
    return {
      label: 'IN MATCH',
      cls: 'bg-emerald-500/20 border-emerald-400/60 text-emerald-200',
    };
  }
  if (status === 'lobby') {
    return {
      label: 'ACTIVE',
      cls: 'bg-amber-500/20 border-amber-400/60 text-amber-200',
    };
  }
  return {
    label: 'ONLINE',
    cls: 'bg-sky-500/20 border-sky-400/60 text-sky-200',
  };
}

function formatDuration(onlineSince?: number): string {
  if (!onlineSince) return '—';
  const sec = Math.max(0, Math.floor((Date.now() - onlineSince) / 1000));
  if (sec < 60) return `${sec}s`;
  const min = Math.floor(sec / 60);
  if (min < 60) return `${min}m ${sec % 60}s`;
  const hr = Math.floor(min / 60);
  return `${hr}h ${min % 60}m`;
}

export function DevLiveMonitorDock({
  socket,
  authToken,
  currentUsername,
}: DevLiveMonitorDockProps) {
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [players, setPlayers] = useState<DevLivePlayer[]>([]);
  const [search, setSearch] = useState('');
  const [inspectedUsername, setInspectedUsername] = useState<string | null>(null);
  const [galleryUser, setGalleryUser] = useState<string | null>(null);
  const [, setClockTick] = useState(0);

  useEffect(() => {
    if (!socket) return;
    const onPlayersList = (data: { players?: DevLivePlayer[] }) => {
      if (Array.isArray(data?.players)) {
        setPlayers(data.players);
      }
    };
    socket.on('dev:players_list', onPlayersList);
    socket.emit('dev:players_subscribe', { token: authToken });
    return () => {
      socket.emit('dev:players_unsubscribe');
      socket.off('dev:players_list', onPlayersList);
    };
  }, [socket, authToken]);

  useEffect(() => {
    if (!inspectedUsername) return;
    const id = window.setInterval(() => setClockTick(v => v + 1), 1000);
    return () => window.clearInterval(id);
  }, [inspectedUsername]);

  const filteredPlayers = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = players.filter(p => {
      if (!q) return true;
      return (
        p.username.toLowerCase().includes(q) ||
        p.location.toLowerCase().includes(q) ||
        (p.activityDetail || '').toLowerCase().includes(q) ||
        (p.crewTag || '').toLowerCase().includes(q)
      );
    });
    return list.sort((a, b) => {
      const aMe = currentUsername && a.username.toLowerCase() === currentUsername.toLowerCase() ? 1 : 0;
      const bMe = currentUsername && b.username.toLowerCase() === currentUsername.toLowerCase() ? 1 : 0;
      if (aMe !== bMe) return aMe - bMe;
      if (a.status === 'playing' && b.status !== 'playing') return -1;
      if (b.status === 'playing' && a.status !== 'playing') return 1;
      return a.username.localeCompare(b.username);
    });
  }, [players, search, currentUsername]);

  const inspectedPlayer = useMemo(() => {
    if (!inspectedUsername) return null;
    return players.find(p => p.username.toLowerCase() === inspectedUsername.toLowerCase()) || null;
  }, [players, inspectedUsername]);

  const otherOnlineCount = useMemo(() => {
    if (!currentUsername) return players.length;
    return players.filter(p => p.username.toLowerCase() !== currentUsername.toLowerCase()).length;
  }, [players, currentUsername]);

  const inspectedEquipped: EquippedOutfit = useMemo(() => {
    const raw: Partial<EquippedOutfit> = inspectedPlayer?.equipped || {};
    return {
      head: raw.head || 'none',
      eyes: raw.eyes || 'none',
      mouth: raw.mouth || 'none',
      neck: raw.neck || 'none',
      hands: raw.hands || 'none',
      shoes: raw.shoes || 'none',
      wings: raw.wings || 'none',
    };
  }, [inspectedPlayer]);

  const inspectedSkinDef = inspectedPlayer ? getSkinDef(inspectedPlayer.skin) : null;
  const inspectedPetDef = inspectedPlayer?.dogId
    ? DOGS.find(d => d.id === inspectedPlayer.dogId && d.id !== 'none') || null
    : null;

  return (
    <div data-dev-monitor-ignore="true">
      {/* FLOATING DEV BUTTON (Bottom-Left) */}
      <div className="fixed left-3 bottom-3 z-[65] flex flex-col items-start gap-2">
        {drawerOpen && (
          <div className="w-[310px] sm:w-[345px] max-h-[70vh] flex flex-col rounded-2xl bg-slate-950/95 border border-cyan-400/50 shadow-[0_14px_40px_rgba(0,0,0,0.65)] backdrop-blur-md text-white overflow-hidden">
            {/* Header */}
            <div className="px-3 py-2.5 bg-gradient-to-r from-cyan-950/90 via-slate-900 to-indigo-950/90 border-b border-white/10 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <Shield className="w-4 h-4 text-cyan-300 shrink-0" />
                <div className="min-w-0">
                  <div className="font-display text-sm font-extrabold leading-none text-white">
                    Dev Live Monitor
                  </div>
                  <div className="text-[10px] font-bold text-cyan-200/80 mt-0.5">
                    {players.length} online ({otherOnlineCount} others)
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    sound.click();
                    setGalleryUser('');
                  }}
                  title="Open All Player Replays"
                  className="px-2 py-1 rounded-lg bg-cyan-500/20 hover:bg-cyan-500/35 border border-cyan-400/60 text-cyan-200 text-[10px] font-extrabold flex items-center gap-1 cursor-pointer"
                >
                  <Film className="w-3 h-3" />
                  <span>Replays</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    sound.click();
                    setDrawerOpen(false);
                  }}
                  className="w-7 h-7 rounded-lg bg-white/10 hover:bg-rose-500/80 flex items-center justify-center cursor-pointer"
                  aria-label="Close Dev Monitor"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            {/* Search */}
            <div className="p-2 border-b border-white/10 bg-slate-900/70">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={search}
                  onChange={e => setSearch(e.target.value)}
                  placeholder="Search player, room or activity..."
                  className="w-full pl-8 pr-3 py-1.5 rounded-xl bg-slate-950/90 border border-slate-700 text-xs text-white placeholder:text-slate-400 focus:outline-none focus:border-cyan-400"
                />
              </div>
            </div>

            {/* Online Players Telemetry List */}
            <div className="flex-1 overflow-y-auto game-scroll p-2 space-y-1.5">
              {filteredPlayers.length === 0 ? (
                <div className="text-center text-xs text-slate-400 py-8">
                  No matching players online right now.
                </div>
              ) : (
                filteredPlayers.map(p => {
                  const isMe = Boolean(
                    currentUsername && p.username.toLowerCase() === currentUsername.toLowerCase(),
                  );
                  const selected =
                    inspectedUsername?.toLowerCase() === p.username.toLowerCase();
                  return (
                    <div
                      key={p.username}
                      className={`rounded-xl border transition-colors p-2 flex items-start gap-2 ${
                        selected
                          ? 'bg-cyan-500/15 border-cyan-400/70'
                          : 'bg-slate-900/85 hover:bg-slate-800/90 border-white/10'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => {
                          sound.click();
                          setInspectedUsername(p.username);
                        }}
                        className="flex-1 min-w-0 flex items-start gap-2 text-left cursor-pointer"
                      >
                        <div className="relative shrink-0 mt-0.5">
                          <SkinThumb skinId={p.skin} size={34} />
                          <span
                            className={`absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full border-2 border-slate-950 ${statusColor(p.status)}`}
                          />
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="font-display text-xs font-extrabold text-white truncate">
                              {p.username}
                            </span>
                            {isMe && (
                              <span className="px-1 py-0.2 rounded bg-white/15 text-[9px] font-bold text-slate-200">
                                YOU
                              </span>
                            )}
                            {p.crewTag && (
                              <span
                                className="px-1 rounded text-[9px] font-extrabold text-slate-950"
                                style={{ backgroundColor: p.crewColor || '#38bdf8' }}
                              >
                                [{p.crewTag}]
                              </span>
                            )}
                            <span className="text-[10px] font-bold text-slate-400 font-num">
                              Lv.{p.level}
                            </span>
                          </div>
                          <div className="flex items-center gap-1 text-[11px] font-bold text-cyan-300 mt-0.5 truncate">
                            <MapPin className="w-3 h-3 shrink-0" />
                            <span className="truncate">{p.location}</span>
                          </div>
                          <div className="text-[10px] text-slate-300/90 leading-snug mt-0.5 line-clamp-2">
                            {p.activityDetail || p.location}
                          </div>
                        </div>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          sound.click();
                          setGalleryUser(p.username);
                        }}
                        title={`View ${p.username}'s Replay Gallery`}
                        className="shrink-0 w-7 h-7 rounded-lg bg-slate-800 hover:bg-cyan-500 hover:text-slate-950 border border-white/10 text-cyan-300 flex items-center justify-center cursor-pointer"
                      >
                        <Film className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        )}

        <button
          type="button"
          onClick={() => {
            sound.click();
            setDrawerOpen(v => !v);
          }}
          className="arcade-btn h-9 px-3 rounded-xl bg-slate-950/92 hover:bg-slate-900 border border-cyan-400/70 text-cyan-200 font-display text-xs font-extrabold flex items-center gap-2 shadow-[0_8px_24px_rgba(0,0,0,0.55)] cursor-pointer backdrop-blur-md"
          title="Open Dev Live Telemetry Monitor"
        >
          <span className="relative flex h-2 w-2">
            <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-cyan-400 opacity-75" />
            <span className="relative inline-flex rounded-full h-2 w-2 bg-cyan-400" />
          </span>
          <Users className="w-3.5 h-3.5" />
          <span>DEV · {players.length}</span>
        </button>
      </div>

      {/* DETAILED PLAYER INSPECTOR PANEL (Real-Time Telemetry + Live Stickman Preview) */}
      {inspectedUsername && (
        <div className="fixed right-3 bottom-3 z-[70] w-[calc(100vw-24px)] max-w-[400px] max-h-[82vh] flex flex-col rounded-2xl bg-slate-950/96 border-2 border-cyan-400/60 shadow-[0_18px_55px_rgba(0,0,0,0.75)] backdrop-blur-md text-white overflow-hidden">
          <div className="px-3.5 py-2.5 bg-gradient-to-r from-indigo-950 via-slate-900 to-cyan-950 border-b border-white/10 flex items-center justify-between gap-2 shrink-0">
            <div className="min-w-0 flex items-center gap-2">
              <span
                className={`w-2.5 h-2.5 rounded-full shrink-0 ${
                  inspectedPlayer ? statusColor(inspectedPlayer.status) : 'bg-slate-500'
                }`}
              />
              <div className="min-w-0">
                <div className="flex items-center gap-1.5 flex-wrap">
                  <span className="font-display text-sm sm:text-base font-extrabold truncate">
                    {inspectedPlayer?.username || inspectedUsername}
                  </span>
                  {inspectedPlayer?.playerId && (
                    <span className="text-[10px] font-num font-bold text-slate-400">
                      {formatPlayerId(inspectedPlayer.playerId)}
                    </span>
                  )}
                </div>
                {inspectedPlayer && (
                  <div className="flex items-center gap-1.5 mt-0.5">
                    <StaffRankBadge rank={inspectedPlayer.rank as never} />
                    <span className="text-[10px] font-bold text-slate-300 font-num">
                      Lv.{inspectedPlayer.level}
                    </span>
                    <span
                      className={`px-1.5 py-0.5 rounded border text-[9px] font-extrabold ${
                        statusBadge(inspectedPlayer.status).cls
                      }`}
                    >
                      {statusBadge(inspectedPlayer.status).label}
                    </span>
                  </div>
                )}
              </div>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => {
                  sound.click();
                  setGalleryUser(inspectedUsername);
                }}
                className="px-2.5 py-1 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-display text-[11px] font-extrabold flex items-center gap-1 cursor-pointer"
                title="Open Replay Gallery for this player"
              >
                <Film className="w-3.5 h-3.5" />
                <span>Replays</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  sound.click();
                  setInspectedUsername(null);
                }}
                className="w-7 h-7 rounded-lg bg-white/10 hover:bg-rose-500/80 flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {!inspectedPlayer ? (
            <div className="p-6 text-center text-sm text-slate-300">
              Player <span className="font-bold text-white">{inspectedUsername}</span> went offline.
            </div>
          ) : (
            <div className="flex-1 overflow-y-auto game-scroll p-3.5 space-y-3">
              {/* Live Character Preview */}
              <div className="relative rounded-2xl bg-gradient-to-b from-slate-900 via-sky-950/50 to-slate-900 border border-white/10 p-3 flex items-center justify-center overflow-hidden">
                <div className="absolute top-2 left-2.5 flex items-center gap-1.5 text-[10px] font-bold text-cyan-200/90">
                  <Sparkles className="w-3 h-3 text-amber-300" />
                  <span>{inspectedSkinDef?.name || inspectedPlayer.skin}</span>
                </div>
                {inspectedPlayer.crewTag && (
                  <div
                    className="absolute top-2 right-2.5 px-2 py-0.5 rounded-full text-[10px] font-extrabold text-slate-950"
                    style={{ backgroundColor: inspectedPlayer.crewColor || '#38bdf8' }}
                  >
                    [{inspectedPlayer.crewTag}] {inspectedPlayer.crewName || ''}
                  </div>
                )}
                <CharacterPreview
                  skinId={inspectedPlayer.skin}
                  equipped={inspectedEquipped}
                  dogId={inspectedPlayer.dogId}
                  customColors={inspectedPlayer.customColors}
                  width={220}
                  height={165}
                  scale={1.32}
                  animated
                  running={inspectedPlayer.status === 'playing'}
                />
                {inspectedPetDef && (
                  <div className="absolute bottom-2 right-2.5 px-2 py-0.5 rounded-full bg-slate-950/85 border border-amber-400/50 text-amber-200 text-[10px] font-bold">
                    Pet: {inspectedPetDef.name}
                  </div>
                )}
              </div>

              {/* Real-Time Activity Telemetry */}
              <div className="rounded-xl bg-slate-900/90 border border-cyan-400/30 p-3 space-y-2">
                <div className="flex items-center gap-1.5 text-[11px] font-display font-extrabold text-cyan-300 uppercase tracking-wide">
                  <Activity className="w-3.5 h-3.5" />
                  <span>Live Telemetry</span>
                </div>
                <div className="grid grid-cols-2 gap-2 text-xs">
                  <div className="col-span-2 rounded-lg bg-slate-950/80 border border-white/10 p-2">
                    <div className="text-[10px] text-slate-400 font-bold">Current Location</div>
                    <div className="font-extrabold text-white mt-0.5">{inspectedPlayer.location}</div>
                  </div>
                  <div className="col-span-2 rounded-lg bg-slate-950/80 border border-white/10 p-2">
                    <div className="text-[10px] text-slate-400 font-bold">Active Status</div>
                    <div className="font-semibold text-cyan-100 mt-0.5">
                      {inspectedPlayer.activityDetail || inspectedPlayer.location}
                    </div>
                  </div>
                  <div className="rounded-lg bg-slate-950/80 border border-white/10 p-2">
                    <div className="text-[10px] text-slate-400 font-bold">Screen / Phase</div>
                    <div className="font-bold text-slate-200 mt-0.5 capitalize">
                      {inspectedPlayer.screen}
                      {inspectedPlayer.phase ? ` · ${inspectedPlayer.phase}` : ''}
                    </div>
                  </div>
                  <div className="rounded-lg bg-slate-950/80 border border-white/10 p-2">
                    <div className="text-[10px] text-slate-400 font-bold flex items-center gap-1">
                      <Clock className="w-3 h-3" /> Session
                    </div>
                    <div className="font-num font-bold text-slate-200 mt-0.5">
                      {formatDuration(inspectedPlayer.onlineSince)}
                    </div>
                  </div>
                </div>

                {inspectedPlayer.roomPeers && inspectedPlayer.roomPeers.length > 0 && (
                  <div className="rounded-lg bg-slate-950/80 border border-white/10 p-2">
                    <div className="text-[10px] text-slate-400 font-bold mb-1">
                      With Players ({inspectedPlayer.roomPeers.length})
                    </div>
                    <div className="flex flex-wrap gap-1">
                      {inspectedPlayer.roomPeers.map(peer => (
                        <button
                          key={peer}
                          type="button"
                          onClick={() => setInspectedUsername(peer)}
                          className="px-2 py-0.5 rounded-md bg-slate-800 hover:bg-cyan-500/30 border border-white/10 text-[10px] font-bold text-cyan-200 cursor-pointer"
                        >
                          {peer}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              {/* Balances & Stats */}
              <div className="grid grid-cols-3 gap-2 text-center">
                <div className="rounded-xl bg-slate-900 border border-amber-400/25 p-2">
                  <div className="text-[10px] font-bold text-amber-300/80">Coins</div>
                  <div className="font-num text-sm font-extrabold text-amber-300">
                    {inspectedPlayer.gold.toLocaleString()}
                  </div>
                </div>
                <div className="rounded-xl bg-slate-900 border border-sky-400/25 p-2">
                  <div className="text-[10px] font-bold text-sky-300/80">TC</div>
                  <div className="font-num text-sm font-extrabold text-sky-300">
                    {inspectedPlayer.blue.toLocaleString()}
                  </div>
                </div>
                <div className="rounded-xl bg-slate-900 border border-emerald-400/25 p-2">
                  <div className="text-[10px] font-bold text-emerald-300/80 flex items-center justify-center gap-0.5">
                    <Trophy className="w-3 h-3" /> Best
                  </div>
                  <div className="font-num text-sm font-extrabold text-emerald-300">
                    {(inspectedPlayer.best || 0).toLocaleString()}m
                  </div>
                </div>
              </div>

              <div className="flex items-center justify-between text-[11px] text-slate-300 px-1 font-num font-bold">
                <span>Runs: {inspectedPlayer.gamesPlayed || 0}</span>
                <span className="text-emerald-300">Wins: {inspectedPlayer.roundsWon || 0}</span>
                <span className="text-rose-300">Losses: {inspectedPlayer.roundsLost || 0}</span>
                {inspectedPlayer.score > 0 && (
                  <span className="text-cyan-300">Live: {inspectedPlayer.score}m</span>
                )}
              </div>

              {/* Equipped Outfit Slots */}
              <div className="rounded-xl bg-slate-900/85 border border-white/10 p-2.5">
                <div className="text-[10px] font-bold text-slate-400 uppercase tracking-wide mb-2">
                  Equipped Outfit
                </div>
                <div className="grid grid-cols-4 gap-1.5">
                  {OUTFIT_SLOTS.map(slot => {
                    const id = inspectedEquipped[slot.key] || 'none';
                    const def = id !== 'none' ? getItemDef(slot.key, id) : null;
                    return (
                      <div
                        key={slot.key}
                        className="rounded-lg bg-slate-950/80 border border-white/10 p-1.5 flex flex-col items-center text-center gap-0.5"
                        title={def ? `${slot.label}: ${def.name}` : `${slot.label}: Empty`}
                      >
                        <div className="w-8 h-8 flex items-center justify-center">
                          {id !== 'none' ? (
                            <ItemThumb category={slot.key} itemId={id} size={28} />
                          ) : (
                            <span className="text-slate-600 text-xs font-bold">—</span>
                          )}
                        </div>
                        <span className="text-[9px] font-bold text-slate-400">{slot.label}</span>
                      </div>
                    );
                  })}
                  <div
                    className="rounded-lg bg-slate-950/80 border border-white/10 p-1.5 flex flex-col items-center text-center gap-0.5"
                    title={inspectedPetDef ? `Pet: ${inspectedPetDef.name}` : 'Pet: None'}
                  >
                    <div className="w-8 h-8 flex items-center justify-center text-lg">
                      {inspectedPetDef ? '🐾' : <span className="text-slate-600 text-xs font-bold">—</span>}
                    </div>
                    <span className="text-[9px] font-bold text-slate-400">Pet</span>
                  </div>
                </div>
                {inspectedPlayer.bio && (
                  <p className="mt-2 pt-2 border-t border-white/10 text-[11px] italic text-slate-300">
                    “{inspectedPlayer.bio}”
                  </p>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {/* STAFF REPLAY GALLERY MODAL (kept intact) */}
      {galleryUser !== null && (
        <DevReplayGalleryModal
          authToken={authToken}
          initialUsername={galleryUser}
          onClose={() => setGalleryUser(null)}
        />
      )}
    </div>
  );
}
