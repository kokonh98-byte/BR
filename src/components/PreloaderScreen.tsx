import { useEffect, useState } from 'react';
import {
  DOGS,
  MYSTERY_PACK_IMAGE_URL,
  applyCatalogState,
  getEffectiveBgs,
  getEffectiveItems,
  getEffectiveMysteryPacks,
  getEffectiveSkins,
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
  const [progress, setProgress] = useState(6);
  const [stage, setStage] = useState('Connecting to Ball Run servers...');
  const [tipIndex, setTipIndex] = useState(0);
  const [fading, setFading] = useState(false);

  useEffect(() => {
    const tipTimer = window.setInterval(() => {
      setTipIndex(i => (i + 1) % LOADING_TIPS.length);
    }, 2400);
    return () => clearInterval(tipTimer);
  }, []);

  useEffect(() => {
    let cancelled = false;

    const run = async () => {
      try {
        setStage('Syncing catalog & live rewards...');
        setProgress(12);
        try {
          const catalogPromise = apiFetch<CatalogSyncPayload>('/api/catalog');
          const timeoutPromise = new Promise<null>(res => window.setTimeout(() => res(null), 4000));
          const cat = await Promise.race([catalogPromise, timeoutPromise]);
          if (!cancelled && cat && typeof cat === 'object') {
            applyCatalogState(cat);
          }
        } catch {
          // Offline / cold-starting server must never block entry
        }

        if (cancelled) return;
        setProgress(24);
        setStage('Collecting skins, packs & worlds...');

        const urls: string[] = [];
        if (MYSTERY_PACK_IMAGE_URL) urls.push(resolveServerUrl(MYSTERY_PACK_IMAGE_URL));

        for (const pack of getEffectiveMysteryPacks(false).slice(0, 12)) {
          if (pack.imageUrl) urls.push(resolveServerUrl(pack.imageUrl));
        }

        for (const skin of getEffectiveSkins().slice(0, 28)) {
          if (skin.imageUrl) urls.push(resolveServerUrl(skin.imageUrl));
        }

        for (const bg of getEffectiveBgs().slice(0, 14)) {
          if (bg.imageUrl) urls.push(resolveServerUrl(bg.imageUrl));
        }

        const allItems = getEffectiveItems();
        for (const cat of Object.keys(allItems) as OutfitCategory[]) {
          for (const item of (allItems[cat] || []).slice(0, 10)) {
            if (item.imageUrl) urls.push(resolveServerUrl(item.imageUrl));
          }
        }

        for (const dog of DOGS.slice(0, 8)) {
          const d = dog as { imageUrl?: string };
          if (d.imageUrl) urls.push(resolveServerUrl(d.imageUrl));
        }

        setStage(urls.length > 0 ? 'Preloading textures & cosmetics...' : 'Preparing game arena...');
        const hardCap = new Promise<number>(res => window.setTimeout(() => res(0), 6500));
        await Promise.race([
          preloadImagesBatched(
            urls,
            p => {
              if (cancelled) return;
              const mapped = 24 + Math.round(p.percent * 0.64);
              setProgress(Math.min(88, mapped));
              if (p.percent > 55) setStage('Caching mystery packs & pets...');
            },
            6,
          ),
          hardCap,
        ]);

        if (cancelled) return;
        setProgress(93);
        setStage('Warming audio engine...');
        try {
          // Ensure sound singleton is touched safely (unlocks on first click)
          void sound;
        } catch {
          // ignore
        }

        await new Promise(res => window.setTimeout(res, 180));
        if (cancelled) return;
        setProgress(100);
        setStage('Ready to run!');
        setFading(true);
        window.setTimeout(() => {
          if (!cancelled) onComplete();
        }, 320);
      } catch {
        if (!cancelled) onComplete();
      }
    };

    void run();
    return () => {
      cancelled = true;
    };
  }, [onComplete]);

  return (
    <div
      className={`fixed inset-0 z-[9999] flex flex-col items-center justify-center bg-[#060914] text-white transition-opacity duration-300 ${
        fading ? 'opacity-0 pointer-events-none' : 'opacity-100'
      }`}
    >
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_50%_30%,rgba(56,189,248,0.18),transparent_55%),radial-gradient(circle_at_20%_80%,rgba(245,158,11,0.12),transparent_45%)]" />

      <div className="relative z-10 w-full max-w-md px-6 text-center">
        <div className="mx-auto mb-5 flex h-20 w-20 items-center justify-center rounded-3xl border border-amber-300/40 bg-gradient-to-br from-amber-400/20 via-sky-500/20 to-indigo-600/20 shadow-[0_0_50px_rgba(56,189,248,0.3)]">
          <div className="h-10 w-10 animate-bounce rounded-full bg-gradient-to-tr from-amber-400 to-yellow-200 shadow-[0_0_25px_rgba(251,191,36,0.75)]" />
        </div>

        <h1 className="text-4xl font-black tracking-tight text-white drop-shadow-[0_2px_18px_rgba(56,189,248,0.4)]">
          BALL <span className="text-amber-300">RUN</span>
        </h1>
        <p className="mt-1 text-xs font-bold uppercase tracking-[0.26em] text-sky-300/80">
          Fast-Paced Stickman Runner
        </p>

        <div className="mt-8 rounded-2xl border border-white/10 bg-slate-900/80 p-4 shadow-2xl backdrop-blur-md">
          <div className="mb-2 flex items-center justify-between text-xs font-bold">
            <span className="text-sky-200 truncate pr-2">{stage}</span>
            <span className="tabular-nums text-amber-300">{progress}%</span>
          </div>
          <div className="h-3 w-full overflow-hidden rounded-full bg-slate-950/90 border border-white/10 p-0.5">
            <div
              className="h-full rounded-full bg-gradient-to-r from-sky-400 via-cyan-300 to-amber-300 transition-[width] duration-200 ease-out"
              style={{ width: `${Math.max(4, progress)}%` }}
            />
          </div>
          <p className="mt-3 min-h-[2.2rem] text-[11px] font-medium leading-relaxed text-slate-300">
            {LOADING_TIPS[tipIndex]}
          </p>
        </div>
      </div>
    </div>
  );
}
