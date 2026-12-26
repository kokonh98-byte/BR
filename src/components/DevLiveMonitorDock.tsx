import { Eye, Film, MonitorPlay, Radio, Users, X } from 'lucide-react';
import { useEffect, useState } from 'react';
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
}

export function DevLiveMonitorDock({ socket, authToken, currentUsername }: DevLiveMonitorDockProps) {
  const [open, setOpen] = useState(false);
  const [players, setPlayers] = useState<DevLivePlayer[]>([]);
  const [watchingUser, setWatchingUser] = useState<string | null>(null);
  const [liveFrame, setLiveFrame] = useState<CanvasFramePayload | null>(null);
  const [galleryUser, setGalleryUser] = useState<string | null>(null);

  useEffect(() => {
    if (!socket) return;
    socket.emit('dev:players_subscribe');

    const onList = (d: { players?: DevLivePlayer[] }) => {
      setPlayers(Array.isArray(d?.players) ? d.players : []);
    };
    const onFrame = (d: CanvasFramePayload) => {
      setLiveFrame(d);
    };
    const onEnded = (d: { username?: string }) => {
      if (d?.username && watchingUser && d.username.toLowerCase() === watchingUser.toLowerCase()) {
        setLiveFrame(null);
      }
    };

    socket.on('dev:players_list', onList);
    socket.on('dev:canvas_frame', onFrame);
    socket.on('dev:watch_ended', onEnded);

    return () => {
      socket.emit('dev:watch_stop');
      socket.emit('dev:players_unsubscribe');
      socket.off('dev:players_list', onList);
      socket.off('dev:canvas_frame', onFrame);
      socket.off('dev:watch_ended', onEnded);
    };
  }, [socket, watchingUser]);

  const startWatch = (username: string) => {
    if (!socket) return;
    sound.click();
    setLiveFrame(null);
    setWatchingUser(username);
    socket.emit('dev:watch_start', { targetUsername: username });
  };

  const stopWatch = () => {
    sound.click();
    if (socket && watchingUser) {
      socket.emit('dev:watch_stop', { targetUsername: watchingUser });
    }
    setWatchingUser(null);
    setLiveFrame(null);
  };

  const watchedPlayer = watchingUser
    ? players.find(p => p.username.toLowerCase() === watchingUser.toLowerCase()) || null
    : null;
  const displayPlayers = players.filter(
    p => !currentUsername || p.username.toLowerCase() !== currentUsername.toLowerCase() || players.length === 1,
  );
  const statusColor = (status: DevLivePlayer['status']) =>
    status === 'playing'
      ? 'bg-emerald-400'
      : status === 'lobby'
        ? 'bg-amber-400'
        : 'bg-slate-500';

  return (
    <>
      {/* COLLAPSED QUICK-ACCESS EDGE BUTTON (VISIBLE EVERYWHERE FOR DEV/ADMIN) */}
      <button
        type="button"
        onClick={() => {
          sound.click();
          setOpen(v => !v);
        }}
        className="fixed right-2 bottom-20 sm:bottom-auto sm:top-1/2 sm:-translate-y-1/2 z-[65] px-2.5 py-2 rounded-xl bg-slate-950/90 hover:bg-slate-900 border border-cyan-400/60 shadow-2xl backdrop-blur-md text-white flex items-center gap-1.5 cursor-pointer transition"
        title="Developer Live In-Game Monitor"
      >
        <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
        <Users className="w-4 h-4 text-cyan-300" />
        <span className="font-display text-[11px] font-extrabold text-cyan-200 hidden sm:inline">
          DEV
        </span>
        <span className="font-num text-[11px] font-extrabold px-1.5 py-0.2 rounded bg-cyan-500/20 text-cyan-200">
          {players.length}
        </span>
      </button>

      {/* EXPANDED SIDE PANEL */}
      {open && (
        <div className="fixed right-2 sm:right-3 bottom-32 sm:top-16 sm:bottom-auto z-[66] w-[285px] max-w-[92vw] max-h-[68dvh] flex flex-col rounded-2xl bg-slate-950/95 border-2 border-cyan-400/55 shadow-2xl backdrop-blur-lg text-white overflow-hidden">
          <div className="px-3 py-2.5 bg-slate-900/90 border-b border-white/10 flex items-center justify-between gap-2 shrink-0">
            <div className="flex items-center gap-1.5 min-w-0">
              <Radio className="w-4 h-4 text-emerald-400 animate-pulse shrink-0" />
              <span className="font-display text-xs font-extrabold text-white truncate">
                Live In-Game Monitor
              </span>
            </div>
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="w-6 h-6 rounded-lg bg-slate-800 hover:bg-slate-700 flex items-center justify-center text-slate-200 cursor-pointer"
              aria-label="Collapse monitor"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="px-3 py-1.5 bg-cyan-500/10 border-b border-white/10 flex items-center justify-between gap-2 shrink-0">
            <span className="text-[10px] font-semibold text-cyan-200/90">
              In-game view only
            </span>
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
          </div>

          <div className="flex-1 overflow-y-auto game-scroll p-2 space-y-1.5">
            {displayPlayers.length === 0 ? (
              <div className="py-6 text-center text-xs font-bold text-slate-400">
                No other players online.
              </div>
            ) : (
              displayPlayers.map(p => {
                const isWatching = watchingUser?.toLowerCase() === p.username.toLowerCase();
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
                        onClick={() => (isWatching ? stopWatch() : startWatch(p.username))}
                        className={`flex-1 py-1 rounded-lg text-[10px] font-extrabold flex items-center justify-center gap-1 cursor-pointer transition ${
                          isWatching
                            ? 'bg-rose-500 hover:bg-rose-400 text-white'
                            : 'bg-cyan-500 hover:bg-cyan-400 text-slate-950'
                        }`}
                      >
                        <Eye className="w-3 h-3" />
                        <span>{isWatching ? 'Stop' : 'Watch Stream'}</span>
                      </button>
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
                        <span>Gallery</span>
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}

      {/* FLOATING MINI PiP "WATCH STREAM" WINDOW (IN-GAME CANVAS ONLY) */}
      {watchingUser && (
        <div className="fixed left-2 sm:left-3 bottom-20 sm:bottom-4 z-[67] w-[268px] sm:w-[310px] max-w-[92vw] rounded-2xl bg-slate-950/95 border-2 border-cyan-400/75 shadow-2xl overflow-hidden text-white">
          <div className="px-2.5 py-1.5 bg-slate-900 border-b border-white/10 flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 min-w-0">
              <span className="w-2 h-2 rounded-full bg-rose-500 animate-pulse shrink-0" />
              <span className="font-display text-xs font-extrabold text-white truncate">
                {watchingUser}
              </span>
              <span className="text-[10px] font-semibold text-cyan-300 truncate">
                {watchedPlayer?.location || 'Offline'}
              </span>
            </div>
            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={() => {
                  sound.click();
                  setGalleryUser(watchingUser);
                }}
                className="p-1 rounded-md bg-slate-800 hover:bg-slate-700 text-cyan-300 cursor-pointer"
                title="View saved replays"
              >
                <Film className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={stopWatch}
                className="p-1 rounded-md bg-slate-800 hover:bg-rose-600 text-slate-200 hover:text-white cursor-pointer"
                title="Close stream"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          <div className="relative aspect-video bg-black flex items-center justify-center">
            {liveFrame && liveFrame.username.toLowerCase() === watchingUser.toLowerCase() ? (
              <>
                <img
                  src={liveFrame.frame}
                  alt={`${watchingUser} live game`}
                  className="w-full h-full object-contain bg-black"
                />
                <div className="absolute bottom-1.5 left-1.5 right-1.5 flex items-center justify-between text-[10px] font-bold bg-black/65 backdrop-blur-sm rounded-lg px-2 py-0.5">
                  <span className="text-sky-300 font-num">{liveFrame.score}m</span>
                  <span className="text-amber-300 font-num">🪙{liveFrame.gold}</span>
                  <span className="text-cyan-200 uppercase text-[9px]">{liveFrame.phase || 'live'}</span>
                </div>
              </>
            ) : (
              <div className="px-4 text-center space-y-1.5">
                <MonitorPlay className="w-7 h-7 text-slate-600 mx-auto" />
                <div className="text-[11px] font-bold text-slate-200">
                  {watchedPlayer?.canStreamCanvas
                    ? 'Waiting for live game frame...'
                    : watchedPlayer
                      ? `Currently in: ${watchedPlayer.location}`
                      : 'Player went offline'}
                </div>
                {watchedPlayer && !watchedPlayer.canStreamCanvas && (
                  <div className="text-[10px] text-slate-400">
                    Live video activates automatically when they start a run.
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* PLAYER REPLAY GALLERY MODAL */}
      {galleryUser !== null && (
        <DevReplayGalleryModal
          authToken={authToken}
          initialUsername={galleryUser}
          onClose={() => setGalleryUser(null)}
        />
      )}
    </>
  );
}
