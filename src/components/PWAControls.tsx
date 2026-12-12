import { useState } from 'react';
import { Download, RotateCw, Smartphone, WifiOff, X } from 'lucide-react';
import {
  requestLandscapeFullscreen,
  useIsPortraitMobile,
  useOnlineStatus,
  usePWAInstall,
} from '../hooks/usePWAInstall';
import { sound } from '../utils/sound';

export function PWAInstallButton({ compact = false }: { compact?: boolean }) {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  if (isInstalled) return null;

  async function handleClick() {
    sound.click();
    if (isInstallable) {
      const ok = await install();
      if (ok) {
        requestLandscapeFullscreen().catch(() => {});
      }
      return;
    }
    setShowGuide(true);
  }

  return (
    <>
      <button
        type="button"
        onClick={handleClick}
        title="Install Android / Mobile App (Landscape)"
        className={`arcade-btn flex items-center gap-1.5 rounded-full border-2 border-slate-900 bg-gradient-to-b from-emerald-400 to-green-600 text-white font-display font-bold shadow-md cursor-pointer whitespace-nowrap ${
          compact ? 'px-2.5 py-1 text-[11px]' : 'px-3 py-1.5 text-xs'
        }`}
      >
        <Download className={compact ? 'w-3.5 h-3.5' : 'w-4 h-4'} />
        <span>{isInstallable ? 'Install App' : 'Android App'}</span>
      </button>

      {showGuide && (
        <div className="fixed inset-0 z-[80] bg-black/75 backdrop-blur-sm flex items-center justify-center p-3">
          <div className="w-full max-w-md max-h-[90dvh] overflow-y-auto game-scroll rounded-2xl bg-slate-900 border-[3px] border-emerald-400 p-4 sm:p-5 text-white shadow-2xl space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Smartphone className="w-5 h-5 text-emerald-400" />
                <h3 className="font-display text-lg font-bold text-emerald-300">
                  Install Ball Run on Phone
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                className="w-8 h-8 rounded-full bg-slate-800 hover:bg-slate-700 flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {isIOS ? (
              <ol className="text-xs sm:text-sm text-slate-200 space-y-2 list-decimal list-inside bg-slate-950/70 rounded-xl p-3 border border-slate-700">
                <li>Open this game URL directly in Safari.</li>
                <li>Tap the Share icon at the bottom/top of Safari.</li>
                <li>Tap &ldquo;Add to Home Screen&rdquo; to install fullscreen.</li>
              </ol>
            ) : (
              <ol className="text-xs sm:text-sm text-slate-200 space-y-2 list-decimal list-inside bg-slate-950/70 rounded-xl p-3 border border-slate-700">
                <li>Open the Shared App link directly in Android Chrome (not inside an embedded preview).</li>
                <li>Tap Chrome menu (⋮) in the top-right corner.</li>
                <li>Tap &ldquo;Install app&rdquo; or &ldquo;Add to Home screen&rdquo; — Ball Run launches fullscreen in Landscape!</li>
              </ol>
            )}

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => {
                  requestLandscapeFullscreen().catch(() => {});
                  setShowGuide(false);
                }}
                className="arcade-btn px-4 py-2 rounded-xl bg-sky-500 border-2 border-slate-950 text-white font-display text-xs font-bold cursor-pointer"
              >
                Enter Landscape Fullscreen
              </button>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                className="px-4 py-2 rounded-xl bg-slate-700 hover:bg-slate-600 text-xs font-bold cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

export function OfflineIndicator() {
  const isOnline = useOnlineStatus();
  if (isOnline) return null;

  return (
    <div className="fixed top-2 left-1/2 -translate-x-1/2 z-[85] px-4 py-1.5 rounded-full bg-rose-600 border-2 border-white text-white font-display text-xs font-bold shadow-xl flex items-center gap-2 pointer-events-none">
      <WifiOff className="w-3.5 h-3.5" />
      <span>Offline — Reconnecting to Ball Run servers...</span>
    </div>
  );
}

export function LandscapePromptBanner() {
  const isPortrait = useIsPortraitMobile();
  const [dismissed, setDismissed] = useState(false);

  if (!isPortrait || dismissed) return null;

  return (
    <div className="fixed bottom-3 left-1/2 -translate-x-1/2 z-[75] w-[92vw] max-w-md rounded-2xl bg-slate-950/95 border-2 border-amber-400 px-3.5 py-2.5 text-white shadow-2xl flex items-center justify-between gap-2.5">
      <div className="flex items-center gap-2.5 min-w-0">
        <div className="w-9 h-9 rounded-xl bg-amber-400/20 border border-amber-400/60 flex items-center justify-center shrink-0 text-amber-300">
          <RotateCw className="w-5 h-5" />
        </div>
        <div className="min-w-0">
          <div className="font-display text-xs font-bold text-amber-300 leading-tight">
            Best in Landscape Mode
          </div>
          <div className="text-[11px] text-slate-300 truncate">
            Rotate your phone sideways for full arcade view
          </div>
        </div>
      </div>

      <div className="flex items-center gap-1.5 shrink-0">
        <button
          type="button"
          onClick={() => {
            sound.click();
            requestLandscapeFullscreen().catch(() => {});
          }}
          className="arcade-btn px-2.5 py-1.5 rounded-lg bg-amber-400 text-slate-950 font-display text-[11px] font-extrabold cursor-pointer whitespace-nowrap"
        >
          Landscape
        </button>
        <button
          type="button"
          onClick={() => setDismissed(true)}
          aria-label="Dismiss"
          className="w-7 h-7 rounded-lg bg-slate-800 hover:bg-slate-700 flex items-center justify-center text-slate-300 cursor-pointer"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
}
