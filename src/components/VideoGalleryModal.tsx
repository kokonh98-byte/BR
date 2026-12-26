import { Check, Copy, Download, Film, Play, RefreshCw, Share2, Trash2, X } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { useSpringClose } from '../hooks/useSpringClose';
import {
  convertClipToMp4,
  downloadReplayBlob,
  ensureVideoFileName,
} from '../utils/gameRecorder';
import { sound } from '../utils/sound';
import {
  clearGalleryReplays,
  deleteGalleryReplay,
  listGalleryReplays,
  updateGalleryReplayClip,
  type StoredReplayClip,
} from '../utils/videoGalleryDb';

interface VideoGalleryModalProps {
  username: string;
  token?: string;
  onClose: () => void;
}

function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return '0.0 MB';
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function formatDate(ts: number): string {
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

export function VideoGalleryModal({ username, token, onClose }: VideoGalleryModalProps) {
  const { handleClose, backdropClass, panelClass } = useSpringClose(onClose);
  const [clips, setClips] = useState<StoredReplayClip[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [playerUrl, setPlayerUrl] = useState<string | null>(null);
  const [convertingId, setConvertingId] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [note, setNote] = useState('');

  const loadClips = useCallback(async () => {
    setLoading(true);
    const list = await listGalleryReplays(username);
    setClips(list);
    setLoading(false);
  }, [username]);

  useEffect(() => {
    void loadClips();
  }, [loadClips]);

  const selectedClip = clips.find(c => c.id === selectedId) || null;

  useEffect(() => {
    if (!selectedClip) {
      setPlayerUrl(prev => {
        if (prev) URL.revokeObjectURL(prev);
        return null;
      });
      return;
    }
    const url = URL.createObjectURL(selectedClip.blob);
    setPlayerUrl(prev => {
      if (prev) URL.revokeObjectURL(prev);
      return url;
    });
    return () => {
      URL.revokeObjectURL(url);
    };
  }, [selectedClip]);

  const totalBytes = clips.reduce((s, c) => s + (c.sizeBytes || 0), 0);

  const handleDelete = async (id: string) => {
    sound.click();
    const ok = await deleteGalleryReplay(id);
    if (ok) {
      if (selectedId === id) setSelectedId(null);
      setClips(prev => prev.filter(c => c.id !== id));
      setNote('Clip deleted from your browser storage.');
    }
  };

  const handleClearAll = async () => {
    if (!clips.length) return;
    sound.click();
    const ok = await clearGalleryReplays(username);
    if (ok) {
      setSelectedId(null);
      setClips([]);
      setNote('All saved clips removed.');
    }
  };

  const handleDownload = (clip: StoredReplayClip) => {
    sound.click();
    const savedName = downloadReplayBlob(clip.blob, clip.fileName, clip.format);
    setNote(
      clip.format === 'mp4'
        ? `Downloaded ${savedName} (MP4) — ready to upload directly to Facebook!`
        : `Downloaded ${savedName} (WebM). Use MP4 button to convert for Facebook & mobile.`,
    );
  };

  const buildCaption = (clip: StoredReplayClip) =>
    clip.stats.mode === 'multi'
      ? `Check out my Multiplayer Race in Ball Run! Rank #${clip.stats.rank || '-'} · ${clip.stats.score}m · +${clip.stats.gold} Gold!`
      : `I just ran ${clip.stats.score}m in Ball Run and earned +${clip.stats.gold} Gold! Can you beat my score?`;

  const handleNativeShare = async (clip: StoredReplayClip) => {
    sound.click();
    const caption = buildCaption(clip);
    const pageUrl = typeof window !== 'undefined' ? window.location.origin : '';
    const safeName = ensureVideoFileName(clip.fileName, clip.format);
    const file = new File([clip.blob], safeName, { type: clip.format === 'mp4' ? 'video/mp4' : 'video/webm' });
    try {
      if (navigator.canShare?.({ files: [file] })) {
        await navigator.share({ title: 'Ball Run Replay', text: caption, files: [file] });
        setNote('Clip shared!');
        return;
      }
      if (navigator.share) {
        await navigator.share({ title: 'Ball Run Replay', text: caption, url: pageUrl });
        setNote('Link shared!');
        return;
      }
      handleDownload(clip);
    } catch {
      // Cancelled
    }
  };

  const handleCopyCaption = async (clip: StoredReplayClip) => {
    sound.click();
    const pageUrl = typeof window !== 'undefined' ? window.location.origin : '';
    try {
      await navigator.clipboard.writeText(`${buildCaption(clip)} ${pageUrl}`.trim());
      setCopied(true);
      setNote('Caption & link copied!');
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setNote('Could not copy automatically.');
    }
  };

  const handleConvertClipToMp4 = async (clip: StoredReplayClip) => {
    if (clip.format === 'mp4' || convertingId || !token) return;
    sound.click();
    setConvertingId(clip.id);
    setNote('Converting clip to universal H.264 MP4...');
    try {
      const { blob: mp4Blob, error } = await convertClipToMp4(clip.blob, token);
      if (!mp4Blob) {
        setNote(error || 'Could not convert to MP4 right now — try again shortly.');
        return;
      }
      const mp4Name = ensureVideoFileName(clip.fileName, 'mp4');
      const updated = await updateGalleryReplayClip(clip.id, {
        blob: mp4Blob,
        mimeType: 'video/mp4',
        format: 'mp4',
        fileName: mp4Name,
      });
      if (updated) {
        setClips(prev => prev.map(c => (c.id === clip.id ? updated : c)));
        setNote(`Converted to ${mp4Name} (universal MP4)! Ready for Facebook & mobile sharing.`);
      }
    } finally {
      setConvertingId(null);
    }
  };

  return (
    <div
      className={`fixed inset-0 z-[75] bg-slate-950/85 backdrop-blur-md flex items-center justify-center p-3 sm:p-4 ${backdropClass}`}
      onClick={() => {
        sound.click();
        handleClose();
      }}
    >
      <div
        onClick={e => e.stopPropagation()}
        className={`relative w-full max-w-4xl max-h-[92dvh] flex flex-col rounded-3xl bg-slate-900 border-2 border-fuchsia-400/50 shadow-2xl text-white overflow-hidden ${panelClass}`}
      >
        {/* HEADER */}
        <div className="flex items-center justify-between gap-3 px-4 sm:px-6 py-3.5 bg-slate-950/80 border-b border-white/10 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-fuchsia-500 to-rose-500 flex items-center justify-center shadow shrink-0">
              <Film className="w-5 h-5 text-white" />
            </div>
            <div className="min-w-0">
              <h2 className="font-display text-lg sm:text-xl font-extrabold text-white leading-tight truncate">
                Video Gallery
              </h2>
              <div className="text-[11px] font-bold text-slate-400">
                {clips.length} saved clip{clips.length === 1 ? '' : 's'} · {formatBytes(totalBytes)} in IndexedDB
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {clips.length > 0 && (
              <button
                type="button"
                onClick={() => void handleClearAll()}
                className="px-2.5 py-1.5 rounded-xl bg-rose-500/20 hover:bg-rose-500/35 border border-rose-400/40 text-rose-200 text-[11px] font-bold flex items-center gap-1 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Clear All</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                sound.click();
                handleClose();
              }}
              className="w-9 h-9 rounded-full bg-slate-800 hover:bg-slate-700 border border-white/15 flex items-center justify-center text-white cursor-pointer"
              aria-label="Close video gallery"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* BODY */}
        <div className="flex-1 overflow-y-auto game-scroll p-4 sm:p-5 space-y-4">
          {note && (
            <div className="px-3.5 py-2 rounded-xl bg-emerald-500/15 border border-emerald-400/40 text-emerald-200 text-xs font-bold">
              {note}
            </div>
          )}

          {/* ACTIVE PLAYER */}
          {selectedClip && playerUrl && (
            <div className="rounded-2xl bg-slate-950/90 border border-amber-400/45 p-3 sm:p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-display text-base font-extrabold text-white">
                      {selectedClip.stats.mode === 'multi' ? 'Multiplayer Race' : 'Singleplayer Run'} · {selectedClip.stats.score}m
                    </span>
                    <span
                      className={`px-1.5 py-0.5 rounded text-[10px] font-black uppercase ${
                        selectedClip.format === 'mp4'
                          ? 'bg-emerald-500/20 border border-emerald-400/60 text-emerald-300'
                          : 'bg-amber-500/20 border border-amber-400/60 text-amber-300'
                      }`}
                    >
                      .{selectedClip.format}
                    </span>
                  </div>
                  <div className="text-[11px] font-semibold text-slate-400">
                    {selectedClip.durationSec}s · {formatBytes(selectedClip.sizeBytes)} · {formatDate(selectedClip.createdAt)}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedId(null)}
                  className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-bold text-slate-200 cursor-pointer"
                >
                  Close Player
                </button>
              </div>

              <div className="rounded-xl overflow-hidden bg-black border border-white/15 aspect-video">
                <video
                  key={selectedClip.id}
                  src={playerUrl}
                  controls
                  playsInline
                  autoPlay
                  className="w-full h-full object-contain bg-black"
                />
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => handleDownload(selectedClip)}
                  className="arcade-btn px-3.5 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-display text-xs font-extrabold flex items-center gap-1.5 cursor-pointer"
                >
                  <Download className="w-4 h-4" />
                  <span>Download .{selectedClip.format.toUpperCase()}</span>
                </button>
                <button
                  type="button"
                  onClick={() => void handleNativeShare(selectedClip)}
                  className="arcade-btn px-3.5 py-2 rounded-xl bg-sky-500 hover:bg-sky-400 text-white font-display text-xs font-extrabold flex items-center gap-1.5 cursor-pointer"
                >
                  <Share2 className="w-4 h-4" />
                  <span>Share</span>
                </button>
                {selectedClip.format === 'webm' && token && (
                  <button
                    type="button"
                    disabled={convertingId === selectedClip.id}
                    onClick={() => void handleConvertClipToMp4(selectedClip)}
                    className="arcade-btn px-3 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-display text-xs font-extrabold flex items-center gap-1.5 cursor-pointer disabled:opacity-65"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${convertingId === selectedClip.id ? 'animate-spin' : ''}`} />
                    <span>{convertingId === selectedClip.id ? 'Converting...' : 'Export MP4'}</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => void handleCopyCaption(selectedClip)}
                  className="px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-white/15 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                >
                  {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copied ? 'Copied' : 'Caption'}</span>
                </button>
                <a
                  href={`https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(
                    typeof window !== 'undefined' ? window.location.origin : 'https://ballrun.app',
                  )}&quote=${encodeURIComponent(buildCaption(selectedClip))}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => sound.click()}
                  className="px-3 py-2 rounded-xl bg-[#1877F2] hover:bg-[#166fe5] text-white font-display text-xs font-extrabold"
                >
                  Facebook
                </a>
                <button
                  type="button"
                  onClick={() => void handleDelete(selectedClip.id)}
                  className="ml-auto px-3 py-2 rounded-xl bg-rose-600/25 hover:bg-rose-600/45 border border-rose-400/40 text-rose-200 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Delete</span>
                </button>
              </div>
            </div>
          )}

          {/* CLIPS GRID */}
          {loading ? (
            <div className="py-12 text-center text-sm font-bold text-slate-400">
              Loading saved replays...
            </div>
          ) : clips.length === 0 ? (
            <div className="py-12 text-center space-y-2 rounded-2xl bg-slate-950/50 border border-dashed border-slate-700 px-4">
              <Film className="w-10 h-10 text-slate-600 mx-auto" />
              <div className="font-display text-lg font-bold text-slate-300">No recorded clips yet</div>
              <p className="text-xs text-slate-400 max-w-sm mx-auto">
                Every Singleplayer run and Multiplayer race is recorded automatically and saved here when it ends!
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {clips.map(clip => {
                const active = clip.id === selectedId;
                return (
                  <div
                    key={clip.id}
                    className={`group rounded-2xl bg-slate-950/75 border overflow-hidden flex flex-col transition ${
                      active ? 'border-amber-400 ring-1 ring-amber-400/50' : 'border-white/10 hover:border-fuchsia-400/50'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        sound.click();
                        setSelectedId(clip.id);
                      }}
                      className="relative aspect-video w-full bg-black overflow-hidden cursor-pointer"
                    >
                      {clip.thumbnailDataUrl ? (
                        <img
                          src={clip.thumbnailDataUrl}
                          alt={`${clip.stats.score}m replay`}
                          className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                        />
                      ) : (
                        <div className="w-full h-full flex items-center justify-center text-slate-600">
                          <Film className="w-8 h-8" />
                        </div>
                      )}
                      <div className="absolute inset-0 bg-black/25 group-hover:bg-black/40 transition flex items-center justify-center">
                        <div className="w-11 h-11 rounded-full bg-white/90 text-slate-950 flex items-center justify-center shadow-lg">
                          <Play className="w-5 h-5 fill-slate-950 ml-0.5" />
                        </div>
                      </div>
                      <span
                        className={`absolute top-2 left-2 px-1.5 py-0.5 rounded text-[9px] font-black uppercase ${
                          clip.format === 'mp4'
                            ? 'bg-emerald-500 text-slate-950'
                            : 'bg-amber-400 text-slate-950'
                        }`}
                      >
                        {clip.format.toUpperCase()}
                      </span>
                      <span className="absolute top-2 right-2 px-1.5 py-0.5 rounded bg-black/75 text-white text-[9px] font-extrabold uppercase">
                        {clip.stats.mode === 'multi' ? 'MP' : 'SP'}
                      </span>
                      <span className="absolute bottom-2 right-2 px-1.5 py-0.5 rounded bg-black/80 text-white font-num text-[10px] font-bold">
                        {clip.durationSec}s
                      </span>
                    </button>

                    <div className="p-2.5 flex flex-col gap-1.5 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-display text-sm font-extrabold text-white truncate">
                          {clip.stats.score.toLocaleString()} m
                          {clip.stats.mode === 'multi' && clip.stats.rank ? ` · #${clip.stats.rank}` : ''}
                        </span>
                        <span className="font-num text-[11px] font-bold text-amber-300 shrink-0">
                          +{clip.stats.gold}🪙
                        </span>
                      </div>
                      <div className="flex items-center justify-between text-[10px] text-slate-400 font-semibold">
                        <span>{formatDate(clip.createdAt)}</span>
                        <span className="font-num">{formatBytes(clip.sizeBytes)}</span>
                      </div>
                      <div className="flex items-center gap-1.5 pt-1 mt-auto">
                        <button
                          type="button"
                          onClick={() => handleDownload(clip)}
                          className="flex-1 py-1.5 rounded-lg bg-slate-800 hover:bg-emerald-600 text-white text-[11px] font-bold flex items-center justify-center gap-1 cursor-pointer transition"
                        >
                          <Download className="w-3 h-3" />
                          <span>Save</span>
                        </button>
                        {clip.format === 'webm' && token && (
                          <button
                            type="button"
                            disabled={convertingId === clip.id}
                            onClick={() => void handleConvertClipToMp4(clip)}
                            title="Convert to universal MP4"
                            className="px-2 py-1.5 rounded-lg bg-amber-500/90 hover:bg-amber-400 text-slate-950 text-[10px] font-extrabold flex items-center justify-center gap-1 cursor-pointer transition disabled:opacity-60"
                          >
                            <RefreshCw className={`w-3 h-3 ${convertingId === clip.id ? 'animate-spin' : ''}`} />
                            <span>{convertingId === clip.id ? '...' : 'MP4'}</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => void handleNativeShare(clip)}
                          title="Share clip"
                          className="flex-1 py-1.5 rounded-lg bg-sky-600/80 hover:bg-sky-500 text-white text-[11px] font-bold flex items-center justify-center gap-1 cursor-pointer transition"
                        >
                          <Share2 className="w-3 h-3" />
                          <span>Share</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleDelete(clip.id)}
                          title="Delete clip"
                          className="px-2 py-1.5 rounded-lg bg-slate-800 hover:bg-rose-600 text-rose-300 hover:text-white text-[11px] font-bold flex items-center justify-center cursor-pointer transition"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
