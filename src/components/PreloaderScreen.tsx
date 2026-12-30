import { useEffect, useRef, useState } from 'react';
import {
  DOGS,
  LOADING_BG_PRESETS,
  MYSTERY_PACK_IMAGE_URL,
  applyCatalogState,
  getEffectiveBgs,
  getEffectiveItems,
  getEffectiveMysteryPacks,
  getEffectiveSkins,
  getLoadingScreenConfig,
  getRuntimeItemOffsets,
  subscribeCatalog,
  type LoadingScreenConfig,
} from '../data/catalog';
import type { CatalogSyncPayload, OutfitCategory } from '../types/game';
import { apiFetch, resolveServerUrl } from '../utils/api';
import { preloadImagesBatched } from '../utils/assetCache';
import { sound } from '../utils/sound';

const LOADING_TIPS = [
  'Tip: Double-jump and chain Box Jumps to rack up huge combo bonuses!',
  'Tip: Beat a Singleplayer record and challenge a friend with an item wager!',
  'Tip: Claim completed Daily Quests right from the Main Menu in one tap.',
  'Tip: Export 9:16 vertical replay clips to share on TikTok, Reels & Shorts.',
  'Tip: Keep your Daily Login Streak alive for multiplier boosts and milestone packs.',
  'Tip: Join a Run Crew to climb the Weekly Crew Wars leaderboard together!',
];

interface PreloaderScreenProps {
  onComplete: () => void;
}

export function PreloaderScreen({ onComplete }: PreloaderScreenProps) {
  const onCompleteRef = useRef(onComplete);
  onCompleteRef.current = onComplete;

  const [progress, setProgress] = useState(8);
  const [stage, setStage] = useState('Connecting to Ball Run servers...');
  const [tipIndex, setTipIndex] = useState(0);
  const [fading, setFading] = useState(false);
  const [bgFailed, setBgFailed] = useState(false);
  const [showSkip, setShowSkip] = useState(false);
  const [bgConfig, setBgConfig] = useState<LoadingScreenConfig>(() => getLoadingScreenConfig());

  useEffect(() => {
    return subscribeCatalog(() => {
      const next = getLoadingScreenConfig();
      setBgConfig(prev => {
        if (prev.url !== next.url) setBgFailed(false);
        return next;
      });
    });
  }, []);

  useEffect(() => {
    const tipTimer = window.setInterval(() => {
      setTipIndex(i => (i + 1) % LOADING_TIPS.length);
    }, 2400);
    const skipTimer = window.setTimeout(() => setShowSkip(true), 3500);
    return () => {
      clearInterval(tipTimer);
      clearTimeout(skipTimer);
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    let finished = false;

    const finishNow = () => {
      if (finished || cancelled) return;
      finished = true;
      setProgress(100);
      setStage('Ready to run!');
      setFading(true);
      window.setTimeout(() => {
        if (!cancelled) onCompleteRef.current();
      }, 280);
    };

    // Absolute hard failsafe so the loading screen can NEVER stall under any condition
    const failsafeTimer = window.setTimeout(() => finishNow(), 14000);

    const run = async () => {
      try {
        setStage('Syncing catalog & live rewards...');
        setProgress(15);

        try {
          const catalogPromise = apiFetch<CatalogSyncPayload>('/api/catalog');
          const timeoutPromise = new Promise<null>(res => window.setTimeout(() => res(null), 3200));
          const cat = await Promise.race([catalogPromise, timeoutPromise]);
          if (!cancelled && cat && typeof cat === 'object') {
            applyCatalogState(cat);
            const nextCfg = getLoadingScreenConfig();
            setBgConfig(nextCfg);
            setBgFailed(false);
          }
        } catch {
          // Offline or cold-starting backend must never block entry
        }

        if (cancelled || finished) return;
        setProgress(32);
        setStage('Collecting skins, packs & worlds...');

        const urls: string[] = [];
        const latestBg = getLoadingScreenConfig();
        if (latestBg.url) urls.push(resolveServerUrl(latestBg.url));
        if (MYSTERY_PACK_IMAGE_URL) urls.push(resolveServerUrl(MYSTERY_PACK_IMAGE_URL));

        for (const pack of getEffectiveMysteryPacks(false)) {
          if (pack.imageUrl) urls.push(resolveServerUrl(pack.imageUrl));
        }
        for (const skin of getEffectiveSkins()) {
          if (skin.imageUrl) urls.push(resolveServerUrl(skin.imageUrl));
          if (skin.shopImageUrl) urls.push(resolveServerUrl(skin.shopImageUrl));
        }
        for (const bg of getEffectiveBgs()) {
          if (bg.imageUrl) urls.push(resolveServerUrl(bg.imageUrl));
        }
        const allItems = getEffectiveItems();
        for (const cat of Object.keys(allItems) as OutfitCategory[]) {
          for (const item of allItems[cat] || []) {
            if (item.imageUrl) urls.push(resolveServerUrl(item.imageUrl));
          }
        }
        for (const off of Object.values(getRuntimeItemOffsets())) {
          if (off?.imageUrl) urls.push(resolveServerUrl(off.imageUrl));
        }
        for (const dog of DOGS) {
          const d = dog as { imageUrl?: string };
          if (d.imageUrl) urls.push(resolveServerUrl(d.imageUrl));
        }

        setStage(urls.length > 0 ? 'Preloading textures & cosmetics...' : 'Preparing game arena...');
        const hardCap = new Promise<number>(res => window.setTimeout(() => res(0), 9000));
        await Promise.race([
          preloadImagesBatched(
            urls,
            p => {
              if (cancelled || finished) return;
              const mapped = 32 + Math.round(p.percent * 0.58);
              setProgress(Math.min(90, mapped));
              if (p.percent > 55) setStage('Caching mystery packs & pets...');
            },
            10,
          ),
          hardCap,
        ]);

        if (cancelled || finished) return;
        setProgress(95);
        setStage('Warming audio engine...');
        try {
          void sound;
        } catch {
          // ignore
        }

        await new Promise(res => window.setTimeout(res, 160));
        finishNow();
      } catch {
        finishNow();
      } finally {
        clearTimeout(failsafeTimer);
      }
    };

    void run();
    return () => {
      cancelled = true;
      clearTimeout(failsafeTimer);
    };
  }, []);

  const preset =
    LOADING_BG_PRESETS.find(p => p.id === bgConfig.preset) || LOADING_BG_PRESETS[0];
  const resolvedBgUrl = bgConfig.url ? resolveServerUrl(bgConfig.url) : '';
  const hasImageBg = Boolean(resolvedBgUrl && !bgFailed);
  const dimAlpha = Math.max(0, Math.min(0.85, (bgConfig.dim ?? 38) / 100));

  return (
    <div
      className={`fixed inset-0 z-[9999] flex flex-col items-center justify-center overflow-hidden text-white transition-opacity duration-300 ${
        fading ? 'opacity-0 pointer-events-none' : 'opacity-100'
      }`}
      style={{ background: preset.css }}
    >
      {/* Custom admin-uploaded or URL background image */}
      {hasImageBg && (
        <img
          src={resolvedBgUrl}
          alt=""
          crossOrigin="anonymous"
          onError={() => setBgFailed(true)}
          className="pointer-events-none absolute inset-0 h-full w-full object-cover scale-[1.02]"
        />
      )}

      {/* Atmospheric glow accents when using gradient preset */}
      {!hasImageBg && (
        <div className="pointer-events-none absolute inset-0">
          <div className="absolute -left-24 top-1/4 h-80 w-80 rounded-full bg-amber-300/20 blur-3xl" />
          <div className="absolute -right-24 bottom-1/4 h-96 w-96 rounded-full bg-sky-400/20 blur-3xl" />
          <div className="absolute inset-x-0 bottom-0 h-44 bg-gradient-to-t from-slate-950/70 via-slate-950/20 to-transparent" />
          <div className="absolute inset-x-0 bottom-14 h-1.5 bg-gradient-to-r from-transparent via-amber-300/50 to-transparent" />
        </div>
      )}

      {/* Configurable dim overlay for crisp readability */}
      <div
        className="pointer-events-none absolute inset-0"
        style={{ backgroundColor: `rgba(6, 10, 22, ${dimAlpha})` }}
      />

      <div className="relative z-10 w-full max-w-md px-6 text-center">
        <div className="mx-auto mb-5 flex h-20 w-20 items-center justify-center rounded-3xl border border-amber-300/50 bg-slate-950/45 shadow-[0_0_50px_rgba(251,191,36,0.35)] backdrop-blur-sm">
          <div className="h-10 w-10 animate-bounce rounded-full bg-gradient-to-tr from-amber-400 to-yellow-200 shadow-[0_0_25px_rgba(251,191,36,0.85)]" />
        </div>

        <h1 className="text-4xl sm:text-5xl font-black tracking-tight text-white drop-shadow-[0_4px_18px_rgba(0,0,0,0.65)]">
          BALL <span className="text-amber-300">RUN</span>
        </h1>
        <p className="mt-1 text-xs font-bold uppercase tracking-[0.26em] text-amber-100/90 drop-shadow">
          Fast-Paced Stickman Runner
        </p>

        <div className="mt-8 rounded-2xl border border-white/20 bg-slate-950/70 p-4 shadow-2xl backdrop-blur-md">
          <div className="mb-2 flex items-center justify-between text-xs font-bold">
            <span className="text-sky-100 truncate pr-2">{stage}</span>
            <span className="tabular-nums text-amber-300">{progress}%</span>
          </div>
          <div className="h-3 w-full overflow-hidden rounded-full bg-slate-900/90 border border-white/15 p-0.5">
            <div
              className="h-full rounded-full bg-gradient-to-r from-sky-400 via-cyan-300 to-amber-300 transition-[width] duration-200 ease-out"
              style={{ width: `${Math.max(6, progress)}%` }}
            />
          </div>
          <p className="mt-3 min-h-[2.2rem] text-[11px] font-medium leading-relaxed text-slate-200">
            {LOADING_TIPS[tipIndex]}
          </p>
        </div>

        {showSkip && !fading && (
          <button
            type="button"
            onClick={() => onCompleteRef.current()}
            className="mt-4 rounded-xl border border-white/25 bg-slate-950/60 px-4 py-1.5 text-xs font-bold text-white/90 hover:bg-slate-900/80 backdrop-blur-sm cursor-pointer"
          >
            Enter Game →
          </button>
        )}
      </div>
    </div>
  );
}
