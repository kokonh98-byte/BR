import { Check, Copy, Download, Film, RefreshCw, Share2, X } from 'lucide-react';
import { useState } from 'react';
import { useSpringClose } from '../hooks/useSpringClose';
import { convertClipToMp4, type RecordedReplay } from '../utils/gameRecorder';
import { sound } from '../utils/sound';
import { updateGalleryReplayClip } from '../utils/videoGalleryDb';

interface ReplayShareModalProps {
  replay: RecordedReplay;
  convertingMp4?: boolean;
  token?: string;
  onReplayUpdated?: (clip: RecordedReplay) => void;
  onClose: () => void;
}

export function ReplayShareModal({
  replay,
  convertingMp4 = false,
  token,
  onReplayUpdated,
  onClose,
}: ReplayShareModalProps) {
  const { handleClose, backdropClass, panelClass } = useSpringClose(onClose);
  const [copied, setCopied] = useState(false);
  const [manualConverting, setManualConverting] = useState(false);
  const [shareNote, setShareNote] = useState('');

  const isConverting = convertingMp4 || manualConverting;

  const pageUrl = typeof window !== 'undefined' ? window.location.origin : 'https://ballrun.app';
  const modeLabel = replay.stats.mode === 'multi' ? 'Multiplayer Race' : 'Singleplayer Run';
  const caption =
    replay.stats.mode === 'multi'
      ? `Check out my ${modeLabel} in Ball Run! Rank #${replay.stats.rank || '-'} · ${replay.stats.score}m · +${replay.stats.gold} Gold!`
      : `I just ran ${replay.stats.score}m in Ball Run (${modeLabel}) and earned +${replay.stats.gold} Gold! Can you beat my score?`;

  const encodedUrl = encodeURIComponent(pageUrl);
  const encodedText = encodeURIComponent(`${caption} ${pageUrl}`);
  const encodedFbQuote = encodeURIComponent(caption);

  const shareTargets = [
    {
      label: 'Facebook',
      href: `https://www.facebook.com/sharer/sharer.php?u=${encodedUrl}&quote=${encodedFbQuote}`,
      cls: 'bg-[#1877F2] hover:bg-[#166fe5] text-white',
    },
    {
      label: 'X / Twitter',
      href: `https://twitter.com/intent/tweet?text=${encodeURIComponent(caption)}&url=${encodedUrl}`,
      cls: 'bg-slate-800 hover:bg-slate-700 text-white border border-white/20',
    },
    {
      label: 'WhatsApp',
      href: `https://wa.me/?text=${encodedText}`,
      cls: 'bg-[#25D366] hover:bg-[#1fb858] text-slate-950',
    },
    {
      label: 'Telegram',
      href: `https://t.me/share/url?url=${encodedUrl}&text=${encodeURIComponent(caption)}`,
      cls: 'bg-[#229ED9] hover:bg-[#1b8ec4] text-white',
    },
  ];

  const handleDownload = () => {
    sound.click();
    const a = document.createElement('a');
    a.href = replay.url;
    a.download = replay.fileName;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setShareNote(
      replay.format === 'mp4'
        ? 'MP4 saved! Ready to upload directly to Facebook, TikTok, or Instagram.'
        : 'Video saved! You can also tap Convert to MP4 for wider social media compatibility.',
    );
  };

  const handleConvertMp4 = async () => {
    if (replay.format === 'mp4' || isConverting || !token) return;
    sound.click();
    setManualConverting(true);
    setShareNote('Converting clip to universal H.264 MP4...');
    try {
      const mp4Blob = await convertClipToMp4(replay.blob, token);
      if (!mp4Blob) {
        setShareNote('MP4 conversion is temporarily unavailable — try downloading or retrying in a moment.');
        return;
      }
      const mp4Name = replay.fileName.replace(/\.webm$/i, '.mp4');
      const mp4Url = URL.createObjectURL(mp4Blob);
      if (replay.galleryId) {
        await updateGalleryReplayClip(replay.galleryId, {
          blob: mp4Blob,
          mimeType: 'video/mp4',
          format: 'mp4',
          fileName: mp4Name,
        });
      }
      onReplayUpdated?.({
        ...replay,
        blob: mp4Blob,
        url: mp4Url,
        mimeType: 'video/mp4',
        format: 'mp4',
        codecLabel: 'MP4 · H.264',
        fileName: mp4Name,
      });
      setShareNote('Converted to universal H.264 MP4! Ready for Facebook & mobile sharing.');
    } finally {
      setManualConverting(false);
    }
  };

  const handleCopyCaption = async () => {
    sound.click();
    try {
      await navigator.clipboard.writeText(`${caption} ${pageUrl}`);
      setCopied(true);
      setShareNote('Share caption & link copied!');
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setShareNote('Could not copy automatically.');
    }
  };

  const handleNativeShare = async () => {
    sound.click();
    const file = new File([replay.blob], replay.fileName, { type: replay.mimeType });
    try {
      if (navigator.canShare?.({ files: [file] })) {
        await navigator.share({
          title: 'Ball Run Replay',
          text: caption,
          files: [file],
        });
        setShareNote('Shared successfully!');
        return;
      }
      if (navigator.share) {
        await navigator.share({
          title: 'Ball Run Replay',
          text: caption,
          url: pageUrl,
        });
        setShareNote('Link shared!');
        return;
      }
      handleDownload();
    } catch {
      // User cancelled share sheet
    }
  };

  return (
    <div
      className={`fixed inset-0 z-[70] bg-slate-950/80 backdrop-blur-md flex items-center justify-center p-3 sm:p-4 ${backdropClass}`}
      onClick={() => {
        sound.click();
        handleClose();
      }}
    >
      <div
        onClick={e => e.stopPropagation()}
        className={`relative w-full max-w-2xl max-h-[92dvh] overflow-y-auto game-scroll rounded-3xl bg-slate-900 border-2 border-amber-400/60 shadow-2xl text-white p-4 sm:p-5 space-y-4 ${panelClass}`}
      >
        <button
          type="button"
          onClick={() => {
            sound.click();
            handleClose();
          }}
          className="absolute top-3.5 right-3.5 w-9 h-9 rounded-full bg-slate-800 hover:bg-slate-700 border border-white/15 flex items-center justify-center text-white cursor-pointer"
          aria-label="Close replay modal"
        >
          <X className="w-5 h-5" />
        </button>

        <div className="flex items-center gap-2.5 pr-10">
          <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-rose-500 to-amber-400 flex items-center justify-center shadow-lg">
            <Film className="w-5 h-5 text-slate-950" />
          </div>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="font-display text-xl sm:text-2xl font-extrabold text-white leading-tight">
                Gameplay Replay Ready!
              </h2>
              <span
                className={`px-2 py-0.5 rounded-md text-[10px] font-black uppercase ${
                  isConverting
                    ? 'bg-sky-500/20 border border-sky-400/60 text-sky-300 animate-pulse'
                    : replay.format === 'mp4'
                      ? 'bg-emerald-500/20 border border-emerald-400/60 text-emerald-300'
                      : 'bg-amber-500/20 border border-amber-400/60 text-amber-300'
                }`}
              >
                {isConverting ? 'Converting MP4...' : replay.codecLabel}
              </span>
            </div>
            <p className="text-xs font-semibold text-slate-300">
              {modeLabel} · {replay.stats.score}m · {replay.durationSec}s · {(replay.blob.size / (1024 * 1024)).toFixed(1)} MB · Saved to Profile Video Gallery
            </p>
          </div>
        </div>

        {/* VIDEO PLAYER */}
        <div className="rounded-2xl overflow-hidden bg-black border-2 border-white/15 shadow-inner aspect-video">
          <video
            key={replay.url}
            src={replay.url}
            controls
            playsInline
            autoPlay
            loop
            className="w-full h-full object-contain bg-black"
          />
        </div>

        {/* PRIMARY ACTIONS */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
          <button
            type="button"
            onClick={handleDownload}
            className="arcade-btn py-2.5 px-3 rounded-xl bg-gradient-to-b from-emerald-400 to-emerald-600 border-2 border-slate-950 text-slate-950 font-display text-sm font-extrabold flex items-center justify-center gap-2 cursor-pointer"
          >
            <Download className="w-4 h-4" />
            <span>Download .{replay.format.toUpperCase()}</span>
          </button>

          <button
            type="button"
            onClick={handleNativeShare}
            className="arcade-btn py-2.5 px-3 rounded-xl bg-gradient-to-b from-sky-400 to-blue-600 border-2 border-slate-950 text-white font-display text-sm font-extrabold flex items-center justify-center gap-2 cursor-pointer"
          >
            <Share2 className="w-4 h-4" />
            <span>Share Clip</span>
          </button>

          {replay.format === 'webm' && token ? (
            <button
              type="button"
              disabled={isConverting}
              onClick={() => void handleConvertMp4()}
              className="arcade-btn py-2.5 px-3 rounded-xl bg-gradient-to-b from-amber-400 to-orange-500 border-2 border-slate-950 text-slate-950 font-display text-sm font-extrabold flex items-center justify-center gap-2 cursor-pointer disabled:opacity-65"
            >
              <RefreshCw className={`w-4 h-4 ${isConverting ? 'animate-spin' : ''}`} />
              <span>{isConverting ? 'Converting...' : 'Convert to MP4'}</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={handleCopyCaption}
              className="arcade-btn py-2.5 px-3 rounded-xl bg-slate-800 hover:bg-slate-700 border-2 border-white/20 text-white font-display text-sm font-extrabold flex items-center justify-center gap-2 cursor-pointer"
            >
              {copied ? <Check className="w-4 h-4 text-emerald-400" /> : <Copy className="w-4 h-4" />}
              <span>{copied ? 'Copied!' : 'Copy Caption'}</span>
            </button>
          )}
        </div>

        {/* SOCIAL LINKS (using anchor tags, never window.open) */}
        <div className="space-y-1.5">
          <div className="text-[11px] font-display font-extrabold uppercase tracking-wider text-amber-300">
            Share Online
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            {shareTargets.map(t => (
              <a
                key={t.label}
                href={t.href}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => sound.click()}
                className={`py-2 px-3 rounded-xl font-display text-xs font-extrabold text-center transition shadow-md ${t.cls}`}
              >
                {t.label}
              </a>
            ))}
          </div>
          {shareNote && (
            <p className="text-xs font-bold text-emerald-300 pt-1">{shareNote}</p>
          )}
          <p className="text-[11px] text-slate-400 pt-0.5">
            {replay.format === 'mp4'
              ? 'Universal H.264 MP4 — ready to upload directly to Facebook, Reels, TikTok, or WhatsApp!'
              : isConverting
                ? 'Automatically converting to universal H.264 MP4 in the background...'
                : 'Tip: Saved in your Profile Video Gallery. Use Convert to MP4 for Facebook & mobile uploads!'}
          </p>
        </div>
      </div>
    </div>
  );
}
