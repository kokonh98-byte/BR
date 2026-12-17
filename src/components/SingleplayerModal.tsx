import { useEffect } from 'react';
import { Blocks, LayoutGrid, PersonStanding, X } from 'lucide-react';
import { sound } from '../utils/sound';
import { useSpringClose } from '../hooks/useSpringClose';

interface SingleplayerModalProps {
  onSelectClassic: () => void;
  onSelectBrowser: () => void;
  onSelectEditor: () => void;
  onClose: () => void;
}

export function SingleplayerModal({
  onSelectClassic,
  onSelectBrowser,
  onSelectEditor,
  onClose,
}: SingleplayerModalProps) {
  const { handleClose, backdropClass, panelClass } = useSpringClose(onClose);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === '1') {
        sound.click();
        onSelectClassic();
      } else if (e.key === '2') {
        sound.click();
        onSelectBrowser();
      } else if (e.key === '3') {
        sound.click();
        onSelectEditor();
      } else if (e.key === 'Escape') {
        sound.click();
        handleClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onSelectClassic, onSelectBrowser, onSelectEditor, handleClose]);

  return (
    <div
      className={`fixed inset-0 z-50 bg-slate-950/55 backdrop-blur-[3px] overflow-y-auto flex flex-col items-center justify-start sm:justify-center p-3 sm:p-4 py-4 sm:py-6 select-none game-scroll ${backdropClass}`}
      onClick={handleClose}
    >
      {/* Close button */}
      <button
        onClick={e => {
          e.stopPropagation();
          sound.click();
          handleClose();
        }}
        className="arcade-btn fixed sm:absolute top-3 right-3 sm:top-6 sm:right-6 z-10 w-9 h-9 sm:w-12 sm:h-12 rounded-full bg-gradient-to-b from-red-500 to-red-700 border-[3px] border-white text-white flex items-center justify-center shadow-xl cursor-pointer"
        aria-label="Close"
      >
        <X className="w-5 h-5 sm:w-6 sm:h-6 stroke-[3]" />
      </button>

      <h2 className={`font-display text-3xl sm:text-5xl [@media(max-height:500px)]:text-2xl font-bold tracking-wide text-white text-outline-lg mb-4 sm:mb-7 [@media(max-height:500px)]:mb-3 ${panelClass}`}>
        SINGLEPLAYER
      </h2>

      <div
        className={`grid grid-cols-1 sm:grid-cols-3 gap-3 sm:gap-5 w-full max-w-4xl px-2 ${panelClass}`}
        onClick={e => e.stopPropagation()}
      >
        {/* 1. Classic Run */}
        <button
          onClick={() => {
            sound.click();
            onSelectClassic();
          }}
          className="arcade-btn group relative rounded-3xl bg-gradient-to-b from-[#98f888] via-[#4cd846] to-[#119529] border-[4px] border-slate-950 shadow-[0_10px_0_#09111e] p-5 sm:p-6 pt-7 pb-6 [@media(max-height:500px)]:p-3.5 flex flex-col items-center text-center text-white cursor-pointer transition-transform hover:-translate-y-1"
        >
          <span className="absolute top-3 left-3 w-7 h-7 rounded-full bg-black/25 font-num text-sm font-extrabold flex items-center justify-center">
            1
          </span>
          <div className="w-20 h-20 sm:w-28 sm:h-28 [@media(max-height:500px)]:w-14 [@media(max-height:500px)]:h-14 rounded-full bg-black/15 border border-black/10 shadow-inner flex items-center justify-center mb-3 sm:mb-5 [@media(max-height:500px)]:mb-2">
            <PersonStanding className="w-12 h-12 sm:w-16 sm:h-16 [@media(max-height:500px)]:w-8 [@media(max-height:500px)]:h-8 text-white drop-shadow" />
          </div>
          <div className="font-display text-xl sm:text-3xl [@media(max-height:500px)]:text-lg font-bold text-outline-sm">
            Classic Run
          </div>
          <p className="mt-1.5 text-xs sm:text-sm [@media(max-height:500px)]:text-[11px] font-bold text-white/95 leading-snug max-w-[200px]">
            The endless run: how far can you go?
          </p>
        </button>

        {/* 2. Level Browser */}
        <button
          onClick={() => {
            sound.click();
            onSelectBrowser();
          }}
          className="arcade-btn group relative rounded-3xl bg-gradient-to-b from-[#9bc2ff] via-[#5c8df6] to-[#1a49dc] border-[4px] border-slate-950 shadow-[0_10px_0_#09111e] p-5 sm:p-6 pt-7 pb-6 [@media(max-height:500px)]:p-3.5 flex flex-col items-center text-center text-white cursor-pointer transition-transform hover:-translate-y-1"
        >
          <span className="absolute top-3 left-3 w-7 h-7 rounded-full bg-black/25 font-num text-sm font-extrabold flex items-center justify-center">
            2
          </span>
          <div className="w-20 h-20 sm:w-28 sm:h-28 [@media(max-height:500px)]:w-14 [@media(max-height:500px)]:h-14 rounded-full bg-black/15 border border-black/10 shadow-inner flex items-center justify-center mb-3 sm:mb-5 [@media(max-height:500px)]:mb-2">
            <LayoutGrid className="w-11 h-11 sm:w-14 sm:h-14 [@media(max-height:500px)]:w-8 [@media(max-height:500px)]:h-8 text-white drop-shadow" />
          </div>
          <div className="font-display text-xl sm:text-3xl [@media(max-height:500px)]:text-lg font-bold text-outline-sm">
            Level Browser
          </div>
          <p className="mt-1.5 text-xs sm:text-sm [@media(max-height:500px)]:text-[11px] font-bold text-white/95 leading-snug max-w-[200px]">
            Play levels made by other players
          </p>
        </button>

        {/* 3. Level Editor */}
        <button
          onClick={() => {
            sound.click();
            onSelectEditor();
          }}
          className="arcade-btn group relative rounded-3xl bg-gradient-to-b from-[#ffd388] via-[#f49f46] to-[#dc690f] border-[4px] border-slate-950 shadow-[0_10px_0_#09111e] p-5 sm:p-6 pt-7 pb-6 [@media(max-height:500px)]:p-3.5 flex flex-col items-center text-center text-white cursor-pointer transition-transform hover:-translate-y-1"
        >
          <span className="absolute top-3 left-3 w-7 h-7 rounded-full bg-black/25 font-num text-sm font-extrabold flex items-center justify-center">
            3
          </span>
          <div className="w-20 h-20 sm:w-28 sm:h-28 [@media(max-height:500px)]:w-14 [@media(max-height:500px)]:h-14 rounded-full bg-black/15 border border-black/10 shadow-inner flex items-center justify-center mb-3 sm:mb-5 [@media(max-height:500px)]:mb-2">
            <Blocks className="w-11 h-11 sm:w-14 sm:h-14 [@media(max-height:500px)]:w-8 [@media(max-height:500px)]:h-8 text-white drop-shadow" />
          </div>
          <div className="font-display text-xl sm:text-3xl [@media(max-height:500px)]:text-lg font-bold text-outline-sm">
            Level Editor
          </div>
          <p className="mt-1.5 text-xs sm:text-sm [@media(max-height:500px)]:text-[11px] font-bold text-white/95 leading-snug max-w-[200px]">
            Build your own levels and publish them
          </p>
        </button>
      </div>

      <div className="mt-5 [@media(max-height:500px)]:mt-2.5 text-xs font-bold text-slate-200/90">
        Press 1, 2 or 3 · Esc to close
      </div>
    </div>
  );
}
