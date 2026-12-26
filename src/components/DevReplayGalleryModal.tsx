import { Download, Film, RefreshCw, Trash2, Users, X } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { useSpringClose } from '../hooks/useSpringClose';
import { resolveServerUrl } from '../utils/api';
import { sound } from '../utils/sound';

export interface ServerReplayClip {
  id: string;
  username: string;
  mode: 'single' | 'multi';
  score: number;
  gold: number;
  blue: number;
  rank?: number;
  won?: boolean;
  label?: string;
  durationSec: number;
  format: 'mp4' | 'webm';
  mimeType: string;
  fileName: string;
  sizeBytes: number;
  createdAt: number;
}

interface DevReplayGalleryModalProps {
  authToken: string;
  initialUsername?: string;
  onClose: () => void;
}

function formatBytes(b: number): string {
  return `${(Math.max(0, b) / (1024 * 1024)).toFixed(1)} MB`;
}

function formatTime(ts: number): string {
  try {
    return new Date(ts).toLocaleString(undefined, {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return '';
  }
}

export function DevReplayGalleryModal({
  authToken,
  initialUsername = '',
  onClose,
}: DevReplayGalleryModalProps) {
  const { handleClose, backdropClass, panelClass } = useSpringClose(onClose);
  const [clips, setClips] = useState<ServerReplayClip[]>([]);
  const [playerCounts, setPlayerCounts] = useState<Record<string, number>>({});
  const [filterUser, setFilterUser] = useState(initialUsername);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(
    async (userFilter: string) => {
      setLoading(true);
      setError('');
      try {
        const qs = userFilter ? `?username=${encodeURIComponent(userFilter)}` : '';
        const res = await fetch(resolveServerUrl(`/api/dev/replays${qs}`), {
          headers: { Authorization: `Bearer ${authToken}` },
        });
        if (!res.ok) {
          const j = (await res.json().catch(() => ({}))) as { error?: string };
          throw new Error(j.error || `Failed to load replays (${res.status})`);
        }
        const data = (await res.json()) as {
          clips: ServerReplayClip[];
          playerCounts: Record<string, number>;
        };
        setClips(data.clips || []);
        setPlayerCounts(data.playerCounts || {});
      } catch (e) {
        setError(e instanceof Error ? e.message : 'Failed to load player replays.');
      } finally {
        setLoading(false);
      }
    },
    [authToken],
  );

  useEffect(() => {
    void load(filterUser);
  }, [load, filterUser]);

  const selectedClip = clips.find(c => c.id === selectedId) || null;
  const players = Object.keys(playerCounts).sort((a, b) => a.localeCompare(b));

  const streamUrl = (clipId: string) =>
    resolveServerUrl(`/api/dev/replays/file/${encodeURIComponent(clipId)}?token=${encodeURIComponent(authToken)}`);

  const handleDelete = async (id: string) => {
    sound.click();
    try {
      const res = await fetch(resolveServerUrl(`/api/dev/replays/${encodeURIComponent(id)}`), {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${authToken}` },
      });
      if (!res.ok) throw new Error('Delete failed');
      if (selectedId === id) setSelectedId(null);
      await load(filterUser);
    } catch {
      setError('Could not delete replay clip.');
    }
  };

  return (
    <div
      className={`fixed inset-0 z-[95] bg-slate-950/85 backdrop-blur-md flex items-center justify-center p-3 sm:p-4 ${backdropClass}`}
      onClick={() => {
        sound.click();
        handleClose();
      }}
    >
      <div
        onClick={e => e.stopPropagation()}
        className={`relative w-full max-w-4xl max-h-[90dvh] flex flex-col rounded-3xl bg-slate-900 border-2 border-cyan-400/55 shadow-2xl text-white overflow-hidden ${panelClass}`}
      >
        {/* HEADER */}
        <div className="flex items-center justify-between gap-3 px-4 sm:px-5 py-3 bg-slate-950/90 border-b border-white/10 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-cyan-400 to-blue-600 flex items-center justify-center shadow shrink-0">
              <Film className="w-5 h-5 text-slate-950" />
            </div>
            <div className="min-w-0">
              <h2 className="font-display text-lg font-extrabold text-white leading-tight truncate">
                Player In-Game Replays
              </h2>
              <div className="text-[11px] font-bold text-slate-400 truncate">
                {filterUser ? `Showing ${filterUser}` : 'All Players'} · {clips.length} synced clip{clips.length === 1 ? '' : 's'}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => void load(filterUser)}
              className="p-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-white/15 text-slate-200 cursor-pointer"
              title="Refresh replays"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            </button>
            <button
              type="button"
              onClick={() => {
                sound.click();
                handleClose();
              }}
              className="w-9 h-9 rounded-full bg-slate-800 hover:bg-slate-700 border border-white/15 flex items-center justify-center text-white cursor-pointer"
              aria-label="Close player replays"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* FILTER BAR */}
        <div className="px-4 sm:px-5 py-2.5 bg-slate-950/50 border-b border-white/10 flex items-center gap-1.5 overflow-x-auto shrink-0">
          <Users className="w-4 h-4 text-cyan-300 shrink-0 mr-1" />
          <button
            type="button"
            onClick={() => {
              sound.click();
              setSelectedId(null);
              setFilterUser('');
            }}
            className={`px-2.5 py-1 rounded-lg text-[11px] font-bold shrink-0 cursor-pointer transition ${
              !filterUser
                ? 'bg-cyan-400 text-slate-950'
                : 'bg-slate-800 hover:bg-slate-700 text-slate-200'
            }`}
          >
            All ({Object.values(playerCounts).reduce((a, b) => a + b, 0)})
          </button>
          {players.map(name => (
            <button
              key={name}
              type="button"
              onClick={() => {
                sound.click();
                setSelectedId(null);
                setFilterUser(name);
              }}
              className={`px-2.5 py-1 rounded-lg text-[11px] font-bold shrink-0 cursor-pointer transition ${
                filterUser.toLowerCase() === name.toLowerCase()
                  ? 'bg-cyan-400 text-slate-950'
                  : 'bg-slate-800 hover:bg-slate-700 text-slate-200'
              }`}
            >
              {name} ({playerCounts[name]})
            </button>
          ))}
        </div>

        {/* BODY */}
        <div className="flex-1 overflow-y-auto game-scroll p-4 sm:p-5 space-y-4">
          {error && (
            <div className="px-3.5 py-2 rounded-xl bg-rose-500/20 border border-rose-400/50 text-rose-200 text-xs font-bold">
              {error}
            </div>
          )}

          {selectedClip && (
            <div className="rounded-2xl bg-slate-950/90 border border-cyan-400/50 p-3 sm:p-4 space-y-3">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <div>
                  <div className="font-display text-base font-extrabold text-white">
                    {selectedClip.username} · {selectedClip.mode === 'multi' ? 'Multiplayer' : 'Singleplayer'} · {selectedClip.score}m
                  </div>
                  <div className="text-[11px] font-semibold text-slate-400">
                    {selectedClip.durationSec}s · {formatBytes(selectedClip.sizeBytes)} · .{selectedClip.format.toUpperCase()} · {formatTime(selectedClip.createdAt)}
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <a
                    href={streamUrl(selectedClip.id)}
                    download={selectedClip.fileName}
                    onClick={() => sound.click()}
                    className="px-3 py-1.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-extrabold flex items-center gap-1"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Download</span>
                  </a>
                  <button
                    type="button"
                    onClick={() => void handleDelete(selectedClip.id)}
                    className="px-3 py-1.5 rounded-xl bg-rose-600/30 hover:bg-rose-600/55 border border-rose-400/50 text-rose-200 text-xs font-bold flex items-center gap-1 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Delete</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setSelectedId(null)}
                    className="px-2.5 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-bold text-slate-200 cursor-pointer"
                  >
                    Close
                  </button>
                </div>
              </div>
              <div className="rounded-xl overflow-hidden bg-black border border-white/15 aspect-video">
                <video
                  key={selectedClip.id}
                  src={streamUrl(selectedClip.id)}
                  controls
                  autoPlay
                  playsInline
                  className="w-full h-full object-contain bg-black"
                />
              </div>
            </div>
          )}

          {loading ? (
            <div className="py-12 text-center text-sm font-bold text-slate-400">
              Loading synced player replays...
            </div>
          ) : clips.length === 0 ? (
            <div className="py-12 text-center rounded-2xl bg-slate-950/50 border border-dashed border-slate-700 px-4 space-y-1.5">
              <Film className="w-9 h-9 text-slate-600 mx-auto" />
              <div className="font-display text-base font-bold text-slate-300">
                No synced replays yet
              </div>
              <p className="text-xs text-slate-400 max-w-md mx-auto">
                Finished in-game runs automatically sync here (last 5 clips per player). Only in-game gameplay clips are stored.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {clips.map(c => (
                <div
                  key={c.id}
                  className={`rounded-2xl bg-slate-950/80 border p-3 flex flex-col gap-2 transition ${
                    c.id === selectedId
                      ? 'border-cyan-400 ring-1 ring-cyan-400/50'
                      : 'border-white/10 hover:border-cyan-400/45'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-display text-sm font-extrabold text-cyan-300 truncate">
                      {c.username}
                    </span>
                    <span
                      className={`px-1.5 py-0.5 rounded text-[9px] font-black uppercase ${
                        c.format === 'mp4'
                          ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-400/40'
                          : 'bg-amber-500/20 text-amber-300 border border-amber-400/40'
                      }`}
                    >
                      {c.format}
                    </span>
                  </div>
                  <div className="flex items-center justify-between text-xs font-bold text-white">
                    <span>
                      {c.mode === 'multi' ? 'MP' : 'SP'} · {c.score.toLocaleString()}m
                      {c.mode === 'multi' && c.rank ? ` · #${c.rank}` : ''}
                    </span>
                    <span className="font-num text-amber-300">+{c.gold}🪙</span>
                  </div>
                  <div className="flex items-center justify-between text-[10px] font-semibold text-slate-400">
                    <span>{formatTime(c.createdAt)}</span>
                    <span className="font-num">
                      {c.durationSec}s · {formatBytes(c.sizeBytes)}
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5 pt-1 mt-auto">
                    <button
                      type="button"
                      onClick={() => {
                        sound.click();
                        setSelectedId(c.id);
                      }}
                      className="flex-1 py-1.5 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-slate-950 text-[11px] font-extrabold cursor-pointer"
                    >
                      Watch
                    </button>
                    <a
                      href={streamUrl(c.id)}
                      download={c.fileName}
                      onClick={() => sound.click()}
                      className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-emerald-600 text-white text-[11px] font-bold flex items-center gap-1"
                    >
                      <Download className="w-3 h-3" />
                    </a>
                    <button
                      type="button"
                      onClick={() => void handleDelete(c.id)}
                      className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-rose-600 text-rose-300 hover:text-white text-[11px] font-bold cursor-pointer"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
