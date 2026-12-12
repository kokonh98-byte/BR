import { useEffect, useState } from 'react';
import { Award, Clock, Coins, Trophy, X } from 'lucide-react';
import type { GlobalLeaderboardEntry } from '../types/game';
import { apiFetch } from '../utils/api';
import { sound } from '../utils/sound';
import { SkinThumb } from './CharacterPreview';

interface GlobalLeaderboardModalProps {
  currentUsername: string;
  onClose: () => void;
}

type PeriodMode = 'all' | 'weekly';
type SortMode = 'wins' | 'earnings' | 'times';

function formatTimeMs(ms: number | null): string {
  if (!ms || ms <= 0) return '—';
  const totalSec = ms / 1000;
  if (totalSec < 60) return `${totalSec.toFixed(2)}s`;
  const mins = Math.floor(totalSec / 60);
  const rem = (totalSec % 60).toFixed(2).padStart(5, '0');
  return `${mins}:${rem}`;
}

export function GlobalLeaderboardModal({ currentUsername, onClose }: GlobalLeaderboardModalProps) {
  const [period, setPeriod] = useState<PeriodMode>('all');
  const [sortBy, setSortBy] = useState<SortMode>('wins');
  const [entries, setEntries] = useState<GlobalLeaderboardEntry[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    apiFetch<{ entries: GlobalLeaderboardEntry[] }>(
      `/api/leaderboard/global?period=${period}&sortBy=${sortBy}`,
    )
      .then(res => {
        if (!cancelled) setEntries(res.entries || []);
      })
      .catch(() => {
        if (!cancelled) setEntries([]);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [period, sortBy]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        sound.click();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-md flex items-center justify-center p-2.5 sm:p-6 select-none">
      <div className="w-full max-w-4xl max-h-[92dvh] flex flex-col rounded-2xl bg-slate-900 border-[4px] border-amber-400 text-white shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="bg-gradient-to-b from-slate-800 to-slate-900 border-b-2 border-slate-700 px-5 py-3.5 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <Trophy className="w-7 h-7 text-amber-400" />
            <div>
              <h2 className="font-display text-2xl font-bold text-amber-300 leading-none">
                Global Leaderboard · Top 50
              </h2>
              <p className="text-xs text-slate-400 mt-0.5">
                Top competitors ranked by Race Wins, Total Earnings, and Level Completion Times
              </p>
            </div>
          </div>

          <button
            onClick={() => {
              sound.click();
              onClose();
            }}
            className="arcade-btn w-9 h-9 rounded-full bg-red-600 border-2 border-slate-950 text-white flex items-center justify-center cursor-pointer"
          >
            <X className="w-4 h-4 stroke-[3]" />
          </button>
        </div>

        {/* Toggle Controls: All-Time vs This Week + Metric Tabs */}
        <div className="px-5 py-3 bg-slate-950/70 border-b border-slate-800 flex flex-wrap items-center justify-between gap-3">
          {/* Period Toggle */}
          <div className="inline-flex rounded-xl bg-slate-800 border border-slate-700 p-1">
            <button
              onClick={() => {
                sound.click();
                setPeriod('all');
              }}
              className={`px-4 py-1.5 rounded-lg text-xs font-display font-bold cursor-pointer transition-colors ${
                period === 'all' ? 'bg-amber-400 text-slate-950 shadow' : 'text-slate-300 hover:text-white'
              }`}
            >
              All-Time
            </button>
            <button
              onClick={() => {
                sound.click();
                setPeriod('weekly');
              }}
              className={`px-4 py-1.5 rounded-lg text-xs font-display font-bold cursor-pointer transition-colors ${
                period === 'weekly' ? 'bg-emerald-400 text-slate-950 shadow' : 'text-slate-300 hover:text-white'
              }`}
            >
              This Week
            </button>
          </div>

          {/* Sort Metric Tabs */}
          <div className="flex flex-wrap items-center gap-2">
            {([
              { id: 'wins', label: 'Race Wins', icon: Award },
              { id: 'earnings', label: 'Total Earnings', icon: Coins },
              { id: 'times', label: 'Level Completion Times', icon: Clock },
            ] as const).map(tab => {
              const Icon = tab.icon;
              const active = sortBy === tab.id;
              return (
                <button
                  key={tab.id}
                  onClick={() => {
                    sound.click();
                    setSortBy(tab.id);
                  }}
                  className={`px-3.5 py-1.5 rounded-xl border text-xs font-bold flex items-center gap-1.5 cursor-pointer ${
                    active
                      ? 'bg-sky-500 border-sky-300 text-white shadow'
                      : 'bg-slate-800 border-slate-700 text-slate-300 hover:bg-slate-700'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Table Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5 game-scroll">
          {loading ? (
            <div className="py-16 text-center font-display text-lg text-slate-400">
              Loading Top 50 rankings...
            </div>
          ) : entries.length === 0 ? (
            <div className="py-16 text-center text-sm text-slate-400">
              {sortBy === 'times'
                ? 'No custom level clear times recorded for this period yet!'
                : 'No ranked players found for this period yet.'}
            </div>
          ) : (
            <div className="space-y-2">
              <div className="hidden sm:grid grid-cols-12 px-4 py-1.5 text-[11px] font-extrabold uppercase tracking-wider text-slate-400">
                <div className="col-span-1">Rank</div>
                <div className="col-span-5">Player</div>
                <div className="col-span-2 text-right">Race Wins</div>
                <div className="col-span-2 text-right">Earnings</div>
                <div className="col-span-2 text-right">Best Level Time</div>
              </div>

              {entries.map(entry => {
                const isMe = entry.username === currentUsername;
                const medalColor =
                  entry.rank === 1
                    ? 'bg-amber-400 text-slate-950 border-white'
                    : entry.rank === 2
                      ? 'bg-slate-300 text-slate-950 border-white'
                      : entry.rank === 3
                        ? 'bg-amber-700 text-white border-amber-400'
                        : 'bg-slate-950 text-amber-300 border-slate-700';

                return (
                  <div
                    key={`${entry.rank}-${entry.username}`}
                    className={`grid grid-cols-1 sm:grid-cols-12 items-center gap-2 px-3.5 py-2.5 rounded-xl border ${
                      isMe ? 'bg-sky-900/50 border-sky-400' : 'bg-slate-800/80 border-slate-700'
                    }`}
                  >
                    <div className="sm:col-span-1 flex items-center gap-2">
                      <span
                        className={`w-8 h-8 rounded-lg border font-num text-xs font-extrabold flex items-center justify-center ${medalColor}`}
                      >
                        #{entry.rank}
                      </span>
                    </div>

                    <div className="sm:col-span-5 flex items-center gap-2.5 min-w-0">
                      <SkinThumb skinId={entry.skin} size={34} />
                      <div className="min-w-0">
                        <div className="font-display font-bold text-sm truncate flex items-center gap-1.5">
                          <span className="truncate">{entry.username}</span>
                          {entry.playerRank === 'admin' && (
                            <span className="px-1.5 py-0.5 rounded bg-rose-600 text-[9px] font-extrabold uppercase">
                              ADMIN
                            </span>
                          )}
                          {entry.playerRank === 'vip' && (
                            <span className="px-1.5 py-0.5 rounded bg-amber-400 text-slate-950 text-[9px] font-extrabold uppercase">
                              VIP
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-slate-400 font-num">
                          Lv.{entry.level} · Best Run {entry.bestDistance}m
                        </div>
                      </div>
                    </div>

                    <div
                      className={`sm:col-span-2 text-right font-num text-sm font-bold ${
                        sortBy === 'wins' ? 'text-emerald-300 font-extrabold' : 'text-slate-200'
                      }`}
                    >
                      <span className="sm:hidden text-xs text-slate-400 mr-1">Wins:</span>
                      {entry.wins}
                    </div>

                    <div
                      className={`sm:col-span-2 text-right font-num text-sm font-bold ${
                        sortBy === 'earnings' ? 'text-amber-300 font-extrabold' : 'text-slate-200'
                      }`}
                    >
                      <span className="sm:hidden text-xs text-slate-400 mr-1">Earnings:</span>
                      {entry.earnings.toLocaleString()} 🪙
                    </div>

                    <div
                      className={`sm:col-span-2 text-right font-num text-sm font-bold ${
                        sortBy === 'times' ? 'text-cyan-300 font-extrabold' : 'text-slate-300'
                      }`}
                    >
                      <span className="sm:hidden text-xs text-slate-400 mr-1">Time:</span>
                      {formatTimeMs(entry.bestLevelTimeMs)}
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
