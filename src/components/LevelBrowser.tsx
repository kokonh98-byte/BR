import { useEffect, useMemo, useState } from 'react';
import { ArrowLeft, Blocks, CheckCircle2, Heart, Play, Search, User } from 'lucide-react';
import type { CustomLevelData } from '../types/game';
import { apiFetch } from '../utils/api';
import { sound } from '../utils/sound';

interface LevelBrowserProps {
  token: string;
  onPlayLevel: (level: CustomLevelData) => void;
  onOpenEditor: () => void;
  onBack: () => void;
}

export function LevelBrowser({
  token,
  onPlayLevel,
  onOpenEditor,
  onBack,
}: LevelBrowserProps) {
  const [levels, setLevels] = useState<CustomLevelData[]>([]);
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState('');
  const [sortBy, setSortBy] = useState<'newest' | 'plays' | 'likes' | 'topRated' | 'hardest'>('newest');

  async function loadLevels() {
    setLoading(true);
    try {
      const res = await apiFetch<{ levels: CustomLevelData[] }>('/api/levels');
      setLevels(res.levels || []);
    } catch {
      setLevels([]);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadLevels();
  }, []);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return levels
      .filter(l => {
        if (sortBy === 'topRated' && !l.topRated) return false;
        if (sortBy === 'hardest' && !l.hardest) return false;
        if (!q) return true;
        return (
          l.name.toLowerCase().includes(q) ||
          l.author.toLowerCase().includes(q) ||
          (l.description || '').toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        if (sortBy === 'plays') return (b.plays || 0) - (a.plays || 0);
        if (sortBy === 'likes' || sortBy === 'topRated') return (b.likes || 0) - (a.likes || 0);
        return (b.updatedAt || 0) - (a.updatedAt || 0);
      });
  }, [levels, query, sortBy]);

  async function handleLike(levelId: string) {
    try {
      const res = await apiFetch<{ level: CustomLevelData }>('/api/levels/play', {
        method: 'POST',
        token,
        body: { levelId, like: true },
      });
      setLevels(prev => prev.map(l => (l.id === levelId ? res.level : l)));
      sound.coin(true);
    } catch {
      // Ignore
    }
  }

  return (
    <div className="h-dvh w-screen overflow-y-auto game-scroll bg-gradient-to-b from-[#111827] via-[#0f172a] to-[#090d16] text-white flex flex-col select-none">
      {/* Header */}
      <div className="px-5 py-4 bg-slate-950/80 border-b border-slate-800 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <button
            onClick={() => {
              sound.click();
              onBack();
            }}
            className="arcade-btn h-10 px-4 rounded-xl bg-slate-800 border-2 border-slate-950 text-white font-display text-sm font-bold flex items-center gap-1.5 cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Back</span>
          </button>
          <div>
            <h1 className="font-display text-2xl sm:text-3xl font-bold text-sky-400 leading-none">
              LEVEL BROWSER
            </h1>
            <p className="text-xs text-slate-400 mt-0.5">
              Verified custom courses built and finished by real players
            </p>
          </div>
        </div>

        <button
          onClick={() => {
            sound.click();
            onOpenEditor();
          }}
          className="arcade-btn h-10 px-4 rounded-xl bg-gradient-to-b from-amber-400 to-orange-500 border-2 border-slate-950 text-slate-950 font-display text-sm font-bold flex items-center gap-2 cursor-pointer"
        >
          <Blocks className="w-4 h-4" />
          <span>Build Your Own</span>
        </button>
      </div>

      {/* Filters */}
      <div className="px-5 py-3 bg-slate-900/60 border-b border-slate-800/80 flex flex-wrap items-center justify-between gap-3">
        <div className="relative flex-1 min-w-[220px] max-w-md">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={query}
            onChange={e => setQuery(e.target.value)}
            placeholder="Search levels by name or creator..."
            className="w-full h-10 pl-9 pr-3 rounded-xl bg-slate-950 border border-slate-700 text-sm text-white focus:outline-none focus:border-sky-400"
          />
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          {([
            { id: 'newest', label: 'Newest' },
            { id: 'plays', label: 'Most Played' },
            { id: 'likes', label: 'Top Liked' },
            { id: 'topRated', label: '⭐ Top Rated' },
            { id: 'hardest', label: '💀 Hardest' },
          ] as const).map(mode => (
            <button
              key={mode.id}
              onClick={() => setSortBy(mode.id)}
              className={`px-3.5 py-1.5 rounded-xl text-xs font-bold border cursor-pointer ${
                sortBy === mode.id
                  ? 'bg-sky-500 border-sky-300 text-white'
                  : 'bg-slate-800 border-slate-700 text-slate-300 hover:bg-slate-700'
              }`}
            >
              {mode.label}
            </button>
          ))}
        </div>
      </div>

      {/* Content */}
      <div className="flex-1 overflow-y-auto p-5 game-scroll">
        {loading ? (
          <div className="text-center py-20 text-slate-400 font-display text-xl">
            Loading community levels...
          </div>
        ) : filtered.length === 0 ? (
          <div className="max-w-md mx-auto mt-16 rounded-3xl bg-slate-900/90 border-2 border-slate-800 p-8 text-center space-y-4">
            <div className="w-16 h-16 mx-auto rounded-2xl bg-sky-500/15 border border-sky-400/40 flex items-center justify-center">
              <Blocks className="w-8 h-8 text-sky-400" />
            </div>
            <h2 className="font-display text-2xl font-bold">No Published Levels Yet</h2>
            <p className="text-sm text-slate-400">
              Be the first creator! Build a level in Level Editor, beat your own course in Test Run, and publish it here for everyone.
            </p>
            <button
              onClick={() => {
                sound.click();
                onOpenEditor();
              }}
              className="arcade-btn px-6 py-2.5 rounded-xl bg-gradient-to-b from-amber-400 to-orange-500 border-2 border-slate-950 text-slate-950 font-display text-base font-bold cursor-pointer"
            >
              Open Level Editor
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 max-w-6xl mx-auto">
            {filtered.map(lvl => {
              const coinsCount = lvl.objects.filter(o => o.kind === 'coin').length;
              const obsCount = lvl.objects.length - coinsCount;
              return (
                <div
                  key={lvl.id}
                  className="rounded-2xl bg-slate-900 border-2 border-slate-700/80 hover:border-sky-400 p-4 flex flex-col justify-between gap-3 shadow-xl transition-colors"
                >
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <h3 className="font-display text-xl font-bold text-white truncate">
                        {lvl.name}
                      </h3>
                      <span className="shrink-0 inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-500/20 border border-emerald-400/40 text-emerald-300 text-[10px] font-bold">
                        <CheckCircle2 className="w-3 h-3" />
                        Verified
                      </span>
                    </div>

                    <div className="flex items-center gap-2 text-xs text-sky-300 font-bold mt-1">
                      <User className="w-3.5 h-3.5" />
                      <span>by {lvl.author}</span>
                    </div>

                    {lvl.description && (
                      <p className="mt-2 text-xs text-slate-300 line-clamp-2">
                        {lvl.description}
                      </p>
                    )}

                    <div className="mt-3 flex flex-wrap gap-1.5 text-[11px] font-num font-bold">
                      {lvl.topRated && (
                        <span className="px-2 py-0.5 rounded bg-amber-500/20 border border-amber-400/50 text-amber-300">
                          ⭐ TOP RATED
                        </span>
                      )}
                      {lvl.hardest && (
                        <span className="px-2 py-0.5 rounded bg-rose-500/20 border border-rose-400/50 text-rose-300">
                          💀 HARDEST
                        </span>
                      )}
                      <span className="px-2 py-0.5 rounded bg-slate-800 text-amber-300">
                        📏 {lvl.lengthMeters}m
                      </span>
                      <span className="px-2 py-0.5 rounded bg-slate-800 text-slate-200">
                        🧱 {obsCount} obstacles
                      </span>
                      <span className="px-2 py-0.5 rounded bg-slate-800 text-yellow-300">
                        🪙 {coinsCount} coins
                      </span>
                      {lvl.bestTimeMs && (
                        <span className="px-2 py-0.5 rounded bg-cyan-950 border border-cyan-500/40 text-cyan-300">
                          ⏱️ {(lvl.bestTimeMs / 1000).toFixed(2)}s{lvl.bestTimeBy ? ` (${lvl.bestTimeBy})` : ''}
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="pt-2 border-t border-slate-800 flex items-center justify-between gap-2">
                    <div className="flex items-center gap-3 text-xs text-slate-400 font-num font-bold">
                      <span>▶ {lvl.plays || 0}</span>
                      <button
                        onClick={() => handleLike(lvl.id)}
                        className="inline-flex items-center gap-1 text-rose-400 hover:text-rose-300 cursor-pointer"
                        title="Like this level"
                      >
                        <Heart className="w-3.5 h-3.5 fill-rose-500/40" />
                        <span>{lvl.likes || 0}</span>
                      </button>
                    </div>

                    <button
                      onClick={() => {
                        sound.click();
                        apiFetch('/api/levels/play', {
                          method: 'POST',
                          token,
                          body: { levelId: lvl.id, like: false },
                        }).catch(() => {});
                        onPlayLevel(lvl);
                      }}
                      className="arcade-btn px-4 py-1.5 rounded-xl bg-gradient-to-b from-emerald-400 to-green-600 border-2 border-slate-950 text-white font-display text-sm font-bold flex items-center gap-1.5 cursor-pointer"
                    >
                      <Play className="w-4 h-4 fill-white" />
                      <span>Play</span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
