import {
  Eye,
  EyeOff,
  Film,
  LayoutGrid,
  Maximize2,
  Minimize2,
  Radio,
  Tv,
  Users,
  X,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { Socket } from 'socket.io-client';
import { SkinThumb } from './CharacterPreview';
import { DevReplayGalleryModal } from './DevReplayGalleryModal';
import { sound } from '../utils/sound';

export interface DevLivePlayer {
  username: string;
  skin: string;
  level: number;
  rank: string;
  screen: string;
  location: string;
  status: 'playing' | 'lobby' | 'idle';
  phase: string;
  score: number;
  gold: number;
  blue: number;
  canStreamCanvas: boolean;
  watchedCount: number;
  isStaff?: boolean;
}

interface CanvasFramePayload {
  username: string;
  frame: string;
  phase: string;
  score: number;
  gold: number;
  blue: number;
  ts: number;
}

interface DevLiveMonitorDockProps {
  socket: Socket | null;
  authToken: string;
  currentUsername?: string;
  isStaffMonitor: boolean;
}

function getStageGradient(screen: string): string {
  switch (screen) {
    case 'single':
    case 'multi':
      return 'from-sky-950 via-indigo-950 to-slate-950';
    case 'marketplace':
      return 'from-emerald-950 via-teal-950 to-slate-950';
    case 'minigames':
      return 'from-fuchsia-950 via-purple-950 to-slate-950';
    case 'bidding':
      return 'from-amber-950 via-orange-950 to-slate-950';
    case 'world':
      return 'from-cyan-950 via-blue-950 to-slate-950';
    case 'editor':
    case 'browser':
      return 'from-violet-950 via-slate-900 to-slate-950';
    default:
      return 'from-slate-900 via-indigo-950 to-slate-950';
  }
}

export function DevLiveMonitorDock({
  socket,
  authToken,
  currentUsername,
  isStaffMonitor,
}: DevLiveMonitorDockProps) {
  const [open, setOpen] = useState(false);
  const [gridOpen, setGridOpen] = useState(false);
  const [players, setPlayers] = useState<DevLivePlayer[]>([]);
  const [watchingUsers, setWatchingUsers] = useState<string[]>([]);
  const [fullscreenUser, setFullscreenUser] = useState<string | null>(null);
  const [framesMap, setFramesMap] = useState<Record<string, CanvasFramePayload>>({});
  const [galleryUser, setGalleryUser] = useState<string | null>(null);
  const [hideMyStream, setHideMyStream] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem('ballrun_hide_live_stream') === '1';
    } catch {
      return false;
    }
  });

  const fullscreenContainerRef = useRef<HTMLDivElement | null>(null);
  const watchingRef = useRef<string[]>([]);
  const fullscreenRef = useRef<string | null>(null);
  watchingRef.current = watchingUsers;
  fullscreenRef.current = fullscreenUser;

  // Keep socket subscription completely stable so changing watched users NEVER triggers unsubscribe/cancel!
  useEffect(() => {
    if (!socket) return;
    const subEvent = isStaffMonitor ? 'dev:players_subscribe' : 'live:runs_subscribe';
    const unsubEvent = isStaffMonitor ? 'dev:players_unsubscribe' : 'live:runs_unsubscribe';
    const listEvent = isStaffMonitor ? 'dev:players_list' : 'live:runs_list';

    socket.emit(subEvent);

    const onList = (d: { players?: DevLivePlayer[] }) => {
      setPlayers(Array.isArray(d?.players) ? d.players : []);
    };
    const onFrame = (d: CanvasFramePayload) => {
      if (!d?.username || !d?.frame) return;
      const key = d.username.toLowerCase();
      setFramesMap(prev => ({ ...prev, [key]: d }));
    };
    const onEnded = (d: { username?: string }) => {
      if (!d?.username) return;
      const key = d.username.toLowerCase();
      setFramesMap(prev => {
        if (!prev[key]) return prev;
        const copy = { ...prev };
        delete copy[key];
        return copy;
      });
    };

    socket.on(listEvent, onList);
    socket.on('dev:canvas_frame', onFrame);
    socket.on('dev:watch_ended', onEnded);

    return () => {
      socket.emit('dev:watch_stop');
      socket.emit(unsubEvent);
      socket.off(listEvent, onList);
      socket.off('dev:canvas_frame', onFrame);
      socket.off('dev:watch_ended', onEnded);
    };
  }, [socket, isStaffMonitor]);

  // Sync desired watch list + HD fullscreen target cleanly whenever selection changes
  useEffect(() => {
    if (!socket) return;
    const targetSet = new Set<string>(watchingUsers.slice(0, 4));
    if (fullscreenUser) {
      targetSet.add(fullscreenUser);
    }
    const list = [...targetSet].slice(0, 4);
    socket.emit('dev:watch_set', {
      usernames: list,
      hdUser: fullscreenUser || null,
    });
  }, [socket, watchingUsers, fullscreenUser]);

  // Sync public stream opt-out preference
  useEffect(() => {
    if (!socket) return;
    socket.emit('live:toggle_public_share', { hidden: hideMyStream });
    try {
      window.localStorage.setItem('ballrun_hide_live_stream', hideMyStream ? '1' : '0');
    } catch {
      // Ignore storage error
    }
  }, [socket, hideMyStream]);

  // Keyboard Escape closes Fullscreen Theater
  useEffect(() => {
    if (!fullscreenUser) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (document.fullscreenElement) {
          void document.exitFullscreen().catch(() => {});
        }
        setFullscreenUser(null);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [fullscreenUser]);

  const toggleWatchUser = (username: string) => {
    sound.click();
    const lower = username.toLowerCase();
    setWatchingUsers(prev => {
      const exists = prev.some(u => u.toLowerCase() === lower);
      if (exists) {
        if (fullscreenRef.current?.toLowerCase() === lower) {
          setFullscreenUser(null);
        }
        return prev.filter(u => u.toLowerCase() !== lower);
      }
      const next = [...prev, username].slice(-4);
      setGridOpen(true);
      return next;
    });
  };

  const openWatchGridAll = () => {
    sound.click();
    const candidates = players
      .filter(p => !currentUsername || p.username.toLowerCase() !== currentUsername.toLowerCase() || players.length === 1)
      .sort((a, b) => Number(b.canStreamCanvas) - Number(a.canStreamCanvas) || Number(b.status === 'playing') - Number(a.status === 'playing'))
      .slice(0, 4)
      .map(p => p.username);
    if (candidates.length === 0) return;
    setWatchingUsers(candidates);
    setGridOpen(true);
  };

  const openFullscreen = (username: string) => {
    sound.click();
    setWatchingUsers(prev =>
      prev.some(u => u.toLowerCase() === username.toLowerCase()) ? prev : [...prev, username].slice(-4),
    );
    setFullscreenUser(username);
  };

  const closeFullscreen = () => {
    sound.click();
    if (document.fullscreenElement) {
      void document.exitFullscreen().catch(() => {});
    }
    setFullscreenUser(null);
  };

  const toggleNativeBrowserFullscreen = () => {
    sound.click();
    const el = fullscreenContainerRef.current;
    if (!el) return;
    if (document.fullscreenElement) {
      void document.exitFullscreen().catch(() => {});
    } else {
      void el.requestFullscreen?.().catch(() => {});
    }
  };

  const stopAllWatching = () => {
    sound.click();
    setWatchingUsers([]);
    setGridOpen(false);
    setFullscreenUser(null);
  };

  const displayPlayers = players.filter(
    p => !currentUsername || p.username.toLowerCase() !== currentUsername.toLowerCase() || players.length === 1,
  );
  const activeRunCount = displayPlayers.filter(p => p.status === 'playing' || p.canStreamCanvas).length;
  const statusColor = (status: DevLivePlayer['status']) =>
    status === 'playing' ? 'bg-emerald-400' : status === 'lobby' ? 'bg-amber-400' : 'bg-slate-500';

  const renderVisualTile = (username: string, isFullscreen = false) => {
    const key = username.toLowerCase();
    const frame = framesMap[key];
    const meta = players.find(p => p.username.toLowerCase() === key) || null;
    const isFreshFrame = frame && Date.now() - frame.ts < 8000;

    if (isFreshFrame && frame) {
      return (
        <div className="relative w-full h-full bg-black overflow-hidden">
          <img
            src={frame.frame}
            alt={`${username} live game`}
            className="w-full h-full object-contain bg-black"
          />
          <div
            className={`absolute bottom-2 left-2 right-2 flex items-center justify-between gap-2 bg-black/70 backdrop-blur-sm rounded-lg px-2.5 py-1 ${
              isFullscreen ? 'text-xs sm:text-sm' : 'text-[10px]'
            } font-bold`}
          >
            <span className="text-sky-300 font-num">{frame.score.toLocaleString()}m</span>
            <span className="text-amber-300 font-num">🪙 {frame.gold.toLocaleString()}</span>
            <span className="text-indigo-300 font-num">💎 {frame.blue.toLocaleString()}</span>
            <span className="text-emerald-300 uppercase tracking-wide">{frame.phase || 'live'}</span>
          </div>
        </div>
      );
    }

    // Animated visual in-game stage card for non-canvas rooms or while waiting for first frame
    return (
      <div
        className={`relative w-full h-full bg-gradient-to-br ${getStageGradient(meta?.screen || 'menu')} flex flex-col items-center justify-center p-4 text-center overflow-hidden`}
      >
        <div className="absolute inset-0 opacity-20 bg-[radial-gradient(circle_at_30%_25%,rgba(56,189,248,0.6),transparent_50%),radial-gradient(circle_at_75%_75%,rgba(250,204,21,0.45),transparent_55%)]" />
        <div className="relative z-10 flex flex-col items-center gap-2">
          <div className="animate-bounce" style={{ animationDuration: '2.6s' }}>
            <SkinThumb skinId={meta?.skin || 'default'} size={isFullscreen ? 96 : 56} />
          </div>
          <div className={`font-display font-extrabold text-white ${isFullscreen ? 'text-2xl' : 'text-sm'}`}>
            {username}
          </div>
          <div
            className={`px-2.5 py-0.5 rounded-full bg-cyan-500/20 border border-cyan-400/50 text-cyan-200 font-bold ${
              isFullscreen ? 'text-sm' : 'text-[10px]'
            }`}
          >
            {meta?.location || 'Offline'}
          </div>
          <div className={`flex items-center gap-3 text-slate-200 font-num font-bold ${isFullscreen ? 'text-sm' : 'text-[10px]'}`}>
            {meta && meta.score > 0 && <span className="text-sky-300">{meta.score}m</span>}
            {meta && <span className="text-amber-300">🪙 {meta.gold}</span>}
            {meta && <span className="text-indigo-300">💎 {meta.blue}</span>}
          </div>
          <div className={`${isFullscreen ? 'text-xs' : 'text-[9px]'} text-slate-300/80 max-w-xs`}>
            {meta?.canStreamCanvas
              ? 'Connecting to live game video...'
              : 'Live gameplay video switches on automatically when they enter a run or mini-game.'}
          </div>
        </div>
      </div>
    );
  };

  // Non-staff players don't see the floating dock when there are no active live runs AND dock is closed
  const badgeCount = isStaffMonitor ? players.length : activeRunCount;

  return (
    <>
      {/* FLOATING EDGE QUICK-ACCESS BUTTON */}
      <button
        type="button"
        onClick={() => {
          sound.click();
          setOpen(v => !v);
        }}
        className={`fixed right-2 bottom-20 sm:bottom-auto sm:top-1/2 sm:-translate-y-1/2 z-[65] px-2.5 py-2 rounded-xl bg-slate-950/90 hover:bg-slate-900 border shadow-2xl backdrop-blur-md text-white flex items-center gap-1.5 cursor-pointer transition ${
          isStaffMonitor ? 'border-cyan-400/65' : 'border-rose-400/60'
        }`}
        title={isStaffMonitor ? 'Developer Live In-Game Monitor & Streams' : 'Watch Live Active Runs'}
      >
        <span
          className={`w-2 h-2 rounded-full animate-pulse ${
            badgeCount > 0 ? 'bg-emerald-400' : 'bg-slate-500'
          }`}
        />
        {isStaffMonitor ? (
          <Users className="w-4 h-4 text-cyan-300" />
        ) : (
          <Tv className="w-4 h-4 text-rose-300" />
        )}
        <span
          className={`font-display text-[11px] font-extrabold hidden sm:inline ${
            isStaffMonitor ? 'text-cyan-200' : 'text-rose-200'
          }`}
        >
          {isStaffMonitor ? 'DEV' : 'LIVE'}
        </span>
        <span
          className={`font-num text-[11px] font-extrabold px-1.5 rounded ${
            isStaffMonitor ? 'bg-cyan-500/20 text-cyan-200' : 'bg-rose-500/20 text-rose-200'
          }`}
        >
          {badgeCount}
        </span>
      </button>

      {/* EXPANDED SIDE DRAWER */}
      {open && (
        <div className="fixed right-2 sm:right-3 bottom-32 sm:top-16 sm:bottom-auto z-[66] w-[295px] max-w-[92vw] max-h-[70dvh] flex flex-col rounded-2xl bg-slate-950/95 border-2 border-cyan-400/55 shadow-2xl backdrop-blur-lg text-white overflow-hidden">
          <div className="px-3 py-2.5 bg-slate-900/90 border-b border-white/10 flex items-center justify-between gap-2 shrink-0">
            <div className="flex items-center gap-1.5 min-w-0">
              <Radio className="w-4 h-4 text-emerald-400 animate-pulse shrink-0" />
              <span className="font-display text-xs font-extrabold text-white truncate">
                {isStaffMonitor ? 'Live In-Game Monitor' : 'Live Active Runs'}
              </span>
            </div>
            <div className="flex items-center gap-1 shrink-0">
              {displayPlayers.length > 0 && (
                <button
                  type="button"
                  onClick={openWatchGridAll}
                  className="px-2 py-0.5 rounded-md bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-[10px] font-extrabold flex items-center gap-1 cursor-pointer"
                  title="Watch up to 4 live streams in a grid"
                >
                  <LayoutGrid className="w-3 h-3" />
                  <span>Grid</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="w-6 h-6 rounded-lg bg-slate-800 hover:bg-slate-700 flex items-center justify-center text-slate-200 cursor-pointer"
                aria-label="Collapse live panel"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          <div className="px-3 py-1.5 bg-cyan-500/10 border-b border-white/10 flex items-center justify-between gap-2 shrink-0">
            <button
              type="button"
              onClick={() => {
                sound.click();
                setHideMyStream(v => !v);
              }}
              className="text-[10px] font-bold text-slate-200 hover:text-white flex items-center gap-1 cursor-pointer"
              title="Toggle whether regular players can watch your active runs in the public Live Grid"
            >
              {hideMyStream ? (
                <EyeOff className="w-3 h-3 text-amber-300" />
              ) : (
                <Eye className="w-3 h-3 text-emerald-300" />
              )}
              <span>{hideMyStream ? 'My Run: Hidden' : 'My Run: Public'}</span>
            </button>

            {isStaffMonitor && (
              <button
                type="button"
                onClick={() => {
                  sound.click();
                  setGalleryUser('');
                }}
                className="px-2 py-0.5 rounded-md bg-cyan-400 hover:bg-cyan-300 text-slate-950 text-[10px] font-extrabold flex items-center gap-1 cursor-pointer"
              >
                <Film className="w-3 h-3" />
                <span>All Replays</span>
              </button>
            )}
          </div>

          <div className="flex-1 overflow-y-auto game-scroll p-2 space-y-1.5">
            {displayPlayers.length === 0 ? (
              <div className="py-6 text-center text-xs font-bold text-slate-400">
                {isStaffMonitor
                  ? 'No other players online right now.'
                  : 'No active runs streaming right now.'}
              </div>
            ) : (
              displayPlayers.map(p => {
                const isWatching = watchingUsers.some(u => u.toLowerCase() === p.username.toLowerCase());
                return (
                  <div
                    key={p.username}
                    className={`rounded-xl p-2 border transition space-y-1.5 ${
                      isWatching
                        ? 'bg-cyan-950/50 border-cyan-400/70'
                        : 'bg-slate-900/80 border-white/10 hover:border-cyan-400/35'
                    }`}
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <div className="relative shrink-0">
                        <SkinThumb skinId={p.skin} size={28} />
                        <span
                          className={`absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full border border-slate-950 ${statusColor(p.status)}`}
                        />
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1">
                          <span className="font-display text-xs font-extrabold text-white truncate">
                            {p.username}
                          </span>
                          <span className="text-[9px] font-bold text-slate-400 shrink-0">
                            Lv.{p.level}
                          </span>
                        </div>
                        <div className="text-[10px] font-semibold text-cyan-300 truncate">
                          {p.location}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => toggleWatchUser(p.username)}
                        className={`flex-1 py-1 rounded-lg text-[10px] font-extrabold flex items-center justify-center gap-1 cursor-pointer transition ${
                          isWatching
                            ? 'bg-rose-500 hover:bg-rose-400 text-white'
                            : 'bg-cyan-500 hover:bg-cyan-400 text-slate-950'
                        }`}
                      >
                        <Eye className="w-3 h-3" />
                        <span>{isWatching ? 'Hide' : 'Watch'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => openFullscreen(p.username)}
                        className="px-2 py-1 rounded-lg bg-slate-800 hover:bg-sky-600 text-white text-[10px] font-bold flex items-center gap-1 cursor-pointer"
                        title="Open Fullscreen live stream"
                      >
                        <Maximize2 className="w-3 h-3" />
                      </button>
                      {isStaffMonitor && (
                        <button
                          type="button"
                          onClick={() => {
                            sound.click();
                            setGalleryUser(p.username);
                          }}
                          className="px-2 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-[10px] font-bold flex items-center gap-1 cursor-pointer"
                          title={`Open ${p.username}'s replay gallery`}
                        >
                          <Film className="w-3 h-3" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}

      {/* COLLAPSIBLE FLOATING LIVE STREAM GRID WIDGET (UP TO 4 SIMULTANEOUS IN-GAME STREAMS) */}
      {gridOpen && watchingUsers.length > 0 && !fullscreenUser && (
        <div
          className={`fixed left-2 sm:left-3 bottom-20 sm:bottom-3 z-[67] rounded-2xl bg-slate-950/95 border-2 border-cyan-400/70 shadow-2xl overflow-hidden text-white flex flex-col ${
            watchingUsers.length === 1
              ? 'w-[320px] sm:w-[390px]'
              : 'w-[94vw] sm:w-[680px]'
          } max-w-[95vw]`}
        >
          <div className="px-3 py-1.5 bg-slate-900 border-b border-white/10 flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 min-w-0">
              <span className="w-2 h-2 rounded-full bg-rose-500 animate-pulse shrink-0" />
              <span className="font-display text-xs font-extrabold text-white truncate">
                Live Streams ({watchingUsers.length})
              </span>
            </div>
            <div className="flex items-center gap-1 shrink-0">
              {watchingUsers.length === 1 && (
                <button
                  type="button"
                  onClick={() => openFullscreen(watchingUsers[0])}
                  className="p-1 rounded-md bg-slate-800 hover:bg-sky-600 text-cyan-200 cursor-pointer"
                  title="Fullscreen"
                >
                  <Maximize2 className="w-3.5 h-3.5" />
                </button>
              )}
              <button
                type="button"
                onClick={() => setGridOpen(false)}
                className="px-1.5 py-0.5 rounded-md bg-slate-800 hover:bg-slate-700 text-[10px] font-bold text-slate-200 cursor-pointer"
                title="Collapse grid"
              >
                <Minimize2 className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={stopAllWatching}
                className="p-1 rounded-md bg-slate-800 hover:bg-rose-600 text-slate-200 hover:text-white cursor-pointer"
                title="Close all streams"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          <div
            className={`grid gap-1.5 p-1.5 bg-slate-950 ${
              watchingUsers.length === 1 ? 'grid-cols-1' : 'grid-cols-1 sm:grid-cols-2'
            }`}
          >
            {watchingUsers.map(uname => (
              <div
                key={uname}
                className="relative rounded-xl overflow-hidden border border-white/15 bg-black aspect-video group"
              >
                {renderVisualTile(uname, false)}
                <div className="absolute top-1.5 left-1.5 right-1.5 flex items-center justify-between gap-1 pointer-events-none">
                  <div className="px-2 py-0.5 rounded-md bg-black/75 backdrop-blur-sm flex items-center gap-1.5 min-w-0">
                    <span className="w-1.5 h-1.5 rounded-full bg-rose-500 animate-pulse shrink-0" />
                    <span className="font-display text-[10px] font-extrabold text-white truncate">
                      {uname}
                    </span>
                  </div>
                  <div className="flex items-center gap-1 pointer-events-auto">
                    <button
                      type="button"
                      onClick={() => openFullscreen(uname)}
                      className="p-1 rounded-md bg-black/75 hover:bg-sky-600 text-white cursor-pointer"
                      title="Open Fullscreen"
                    >
                      <Maximize2 className="w-3 h-3" />
                    </button>
                    {isStaffMonitor && (
                      <button
                        type="button"
                        onClick={() => {
                          sound.click();
                          setGalleryUser(uname);
                        }}
                        className="p-1 rounded-md bg-black/75 hover:bg-cyan-600 text-white cursor-pointer"
                        title="Replay Gallery"
                      >
                        <Film className="w-3 h-3" />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => toggleWatchUser(uname)}
                      className="p-1 rounded-md bg-black/75 hover:bg-rose-600 text-white cursor-pointer"
                      title="Remove from grid"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* FULLSCREEN THEATER VIEWER */}
      {fullscreenUser && (
        <div
          ref={fullscreenContainerRef}
          className="fixed inset-0 z-[90] bg-slate-950/98 flex flex-col text-white"
        >
          <div className="px-4 py-2.5 bg-slate-900 border-b border-white/10 flex items-center justify-between gap-3 shrink-0">
            <div className="flex items-center gap-2 min-w-0">
              <span className="w-2.5 h-2.5 rounded-full bg-rose-500 animate-pulse shrink-0" />
              <span className="font-display text-base sm:text-lg font-extrabold text-white truncate">
                {fullscreenUser}
              </span>
              <span className="px-2 py-0.5 rounded-md bg-cyan-500/20 border border-cyan-400/50 text-cyan-200 text-[11px] font-bold truncate">
                {players.find(p => p.username.toLowerCase() === fullscreenUser.toLowerCase())?.location || 'Offline'}
              </span>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {isStaffMonitor && (
                <button
                  type="button"
                  onClick={() => {
                    sound.click();
                    setGalleryUser(fullscreenUser);
                  }}
                  className="px-3 py-1.5 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-display text-xs font-extrabold flex items-center gap-1.5 cursor-pointer"
                >
                  <Film className="w-4 h-4" />
                  <span className="hidden sm:inline">Replays</span>
                </button>
              )}
              <button
                type="button"
                onClick={toggleNativeBrowserFullscreen}
                className="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-sky-600 text-white font-display text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                title="Toggle Fullscreen"
              >
                <Maximize2 className="w-4 h-4" />
                <span className="hidden sm:inline">Full Screen</span>
              </button>
              <button
                type="button"
                onClick={closeFullscreen}
                className="px-3 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-display text-xs font-extrabold flex items-center gap-1.5 cursor-pointer"
              >
                <Minimize2 className="w-4 h-4" />
                <span>Exit</span>
              </button>
            </div>
          </div>

          <div className="flex-1 min-h-0 flex items-center justify-center bg-black p-2 sm:p-4">
            <div className="w-full h-full max-w-[1440px] max-h-[82vh] rounded-2xl overflow-hidden border border-white/15 bg-black shadow-2xl">
              {renderVisualTile(fullscreenUser, true)}
            </div>
          </div>

          {displayPlayers.length > 1 && (
            <div className="px-3 py-2 bg-slate-900 border-t border-white/10 flex items-center gap-2 overflow-x-auto shrink-0">
              {displayPlayers.map(p => (
                <button
                  key={p.username}
                  type="button"
                  onClick={() => openFullscreen(p.username)}
                  className={`px-3 py-1.5 rounded-xl flex items-center gap-1.5 shrink-0 cursor-pointer text-xs font-bold transition ${
                    p.username.toLowerCase() === fullscreenUser.toLowerCase()
                      ? 'bg-cyan-400 text-slate-950'
                      : 'bg-slate-800 hover:bg-slate-700 text-white'
                  }`}
                >
                  <span className={`w-2 h-2 rounded-full ${statusColor(p.status)}`} />
                  <span>{p.username}</span>
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {/* STAFF REPLAY GALLERY MODAL */}
      {isStaffMonitor && galleryUser !== null && (
        <DevReplayGalleryModal
          authToken={authToken}
          initialUsername={galleryUser}
          onClose={() => setGalleryUser(null)}
        />
      )}
    </>
  );
}
