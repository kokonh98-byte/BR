import { useCallback, useEffect, useState } from 'react';
import { Award, Check, CheckCircle2, Clock, Coins, Crown, Flame, Gem, Gift, Share2, Shield, Sparkles, Swords, Trophy, X } from 'lucide-react';
import { DAILY_LEADERBOARD_REWARDS, PUBLIC_APP_URL, WEEKLY_LEADERBOARD_REWARDS } from '../data/catalog';
import type { CrewLeaderboardEntry, GlobalLeaderboardEntry, UserProfile, WeeklyCycleInfo } from '../types/game';
import { apiFetch } from '../utils/api';
import { sound } from '../utils/sound';
import { CharacterPreview } from './CharacterPreview';
import { StaffRankBadge } from './RankBadge';
import { getTitleBadgeDef } from '../data/titlesAndVictory';
import { useSpringClose } from '../hooks/useSpringClose';

interface GlobalLeaderboardModalProps {
  currentUsername: string;
  user?: UserProfile;
  token?: string | null;
  onUserUpdate?: (u: UserProfile) => void;
  onClose: () => void;
}

type LeaderboardCategory = 'score' | 'boxjumps' | 'wagerWins' | 'crews' | 'coins' | 'tc' | 'mpWins' | 'playtime';

const CATEGORY_TABS: Array<{
  id: LeaderboardCategory;
  label: string;
  subtitle: string;
  icon: typeof Coins;
  accent: string;
}> = [
  {
    id: 'score',
    label: 'Top Score',
    subtitle: 'All-Time Singleplayer High Scores',
    icon: Trophy,
    accent: 'bg-amber-400 border-amber-200 text-slate-950',
  },
  {
    id: 'boxjumps',
    label: 'Box Jumps',
    subtitle: 'Most Total Box Jumps Landed',
    icon: Flame,
    accent: 'bg-orange-400 border-orange-200 text-slate-950',
  },
  {
    id: 'wagerWins',
    label: 'Wager Wins',
    subtitle: 'Top Challenge & Item Wager Champions',
    icon: Swords,
    accent: 'bg-rose-400 border-rose-200 text-slate-950',
  },
  {
    id: 'crews',
    label: 'Top Crews',
    subtitle: 'Weekly Crew Wars Standings',
    icon: Shield,
    accent: 'bg-cyan-400 border-cyan-200 text-slate-950',
  },
  {
    id: 'coins',
    label: 'Coins',
    subtitle: 'Richest Gold Coin holders',
    icon: Coins,
    accent: 'bg-yellow-400 border-yellow-200 text-slate-950',
  },
  {
    id: 'tc',
    label: 'Top TC',
    subtitle: 'Highest Trade Coins balances',
    icon: Gem,
    accent: 'bg-sky-400 border-sky-200 text-slate-950',
  },
  {
    id: 'mpWins',
    label: 'MP Wins',
    subtitle: 'Weekly Multiplayer Race Victories (7-Day Reset)',
    icon: Award,
    accent: 'bg-emerald-400 border-emerald-200 text-slate-950',
  },
  {
    id: 'playtime',
    label: 'Playtime',
    subtitle: 'Weekly Active Playtime (7-Day Reset)',
    icon: Clock,
    accent: 'bg-purple-400 border-purple-200 text-slate-950',
  },
];

function formatDurationMinutes(totalMinutes: number): string {
  const m = Math.max(0, Math.floor(totalMinutes || 0));
  const h = Math.floor(m / 60);
  const rem = m % 60;
  if (h === 0) return `${rem}m`;
  return `${h}h ${rem}m`;
}

function formatCountdownMs(ms: number): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const days = Math.floor(totalSec / 86400);
  const hrs = Math.floor((totalSec % 86400) / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  return `${days}d ${String(hrs).padStart(2, '0')}h ${String(mins).padStart(2, '0')}m ${String(secs).padStart(2, '0')}s`;
}

export function GlobalLeaderboardModal({
  currentUsername,
  user,
  token,
  onUserUpdate,
  onClose,
}: GlobalLeaderboardModalProps) {
  const { handleClose, backdropClass, panelClass } = useSpringClose(onClose);
  const [category, setCategory] = useState<LeaderboardCategory>('score');
  const [entries, setEntries] = useState<GlobalLeaderboardEntry[]>([]);
  const [crewEntries, setCrewEntries] = useState<CrewLeaderboardEntry[]>([]);
  const [beatCopied, setBeatCopied] = useState(false);
  const [weeklyCycle, setWeeklyCycle] = useState<WeeklyCycleInfo | null>(null);
  const [myBestRank, setMyBestRank] = useState<number | null>(null);
  const [myBestCategoryLabel, setMyBestCategoryLabel] = useState('');
  const [todayUtc, setTodayUtc] = useState(() => new Date().toISOString().slice(0, 10));
  const [loading, setLoading] = useState(true);
  const [showPrizes, setShowPrizes] = useState(false);
  const [dismissingReward, setDismissingReward] = useState(false);
  const [claimingDaily, setClaimingDaily] = useState(false);
  const [dailyNotice, setDailyNotice] = useState<{ text: string; ok: boolean } | null>(null);
  const [nowMs, setNowMs] = useState(Date.now());

  const fetchBoard = useCallback((cat: LeaderboardCategory) => {
    setLoading(true);
    return apiFetch<{
      entries: GlobalLeaderboardEntry[];
      crewEntries?: CrewLeaderboardEntry[];
      category: LeaderboardCategory;
      weeklyCycle?: WeeklyCycleInfo;
      myBestRank?: number | null;
      myBestCategoryLabel?: string;
      todayUtc?: string;
    }>(`/api/leaderboard/global?category=${cat}`, token ? { token } : undefined)
      .then(res => {
        setEntries((res.entries || []).slice(0, 10));
        setCrewEntries((res.crewEntries || []).slice(0, 10));
        if (res.weeklyCycle) setWeeklyCycle(res.weeklyCycle);
        if (typeof res.myBestRank !== 'undefined') setMyBestRank(res.myBestRank);
        if (typeof res.myBestCategoryLabel === 'string') setMyBestCategoryLabel(res.myBestCategoryLabel);
        if (res.todayUtc) setTodayUtc(res.todayUtc);
      })
      .catch(() => {
        setEntries([]);
        setCrewEntries([]);
      })
      .finally(() => {
        setLoading(false);
      });
  }, [token]);

  useEffect(() => {
    void fetchBoard(category);
  }, [category, fetchBoard]);

  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        sound.click();
        handleClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [handleClose]);

  const handleDismissWeeklyNotice = async () => {
    if (!token || dismissingReward) return;
    setDismissingReward(true);
    try {
      const res = await apiFetch<{ user: UserProfile }>('/api/leaderboard/dismiss-reward', {
        method: 'POST',
        token,
      });
      sound.coin(true);
      if (res?.user) onUserUpdate?.(res.user);
    } catch {
      // ignore
    } finally {
      setDismissingReward(false);
    }
  };

  const handleClaimDailyReward = async () => {
    if (!token || claimingDaily) return;
    setClaimingDaily(true);
    setDailyNotice(null);
    try {
      const res = await apiFetch<{
        user: UserProfile;
        bestRank: number;
        categoryLabel: string;
        reward: { gold: number; blue: number; xp: number };
      }>('/api/leaderboard/claim-daily', {
        method: 'POST',
        token,
      });
      sound.victory();
      if (res.user) onUserUpdate?.(res.user);
      setDailyNotice({
        text: `Claimed Daily #${res.bestRank} (${res.categoryLabel}) Reward: +${res.reward.gold} 🪙, +${res.reward.blue} 💎 TC, +${res.reward.xp} XP!`,
        ok: true,
      });
    } catch (err) {
      sound.errorBuzz();
      setDailyNotice({
        text: err instanceof Error ? err.message : 'Unable to claim daily leaderboard reward.',
        ok: false,
      });
    } finally {
      setClaimingDaily(false);
    }
  };

  const remainingMs = weeklyCycle ? Math.max(0, weeklyCycle.endsAt - nowMs) : 0;
  const activeTabMeta = CATEGORY_TABS.find(t => t.id === category) || CATEGORY_TABS[0];
  const dailyRewardTier =
    myBestRank && myBestRank >= 1 && myBestRank <= 10
      ? DAILY_LEADERBOARD_REWARDS.find(r => r.rank === myBestRank) || DAILY_LEADERBOARD_REWARDS[DAILY_LEADERBOARD_REWARDS.length - 1]
      : null;
  const dailyClaimedToday = Boolean(user?.lastDailyLeaderboardClaimDate && user.lastDailyLeaderboardClaimDate === todayUtc);

  return (
    <div
      className={`fixed inset-0 z-50 bg-black/75 backdrop-blur-md flex items-center justify-center p-2.5 sm:p-5 select-none ${backdropClass}`}
      onClick={handleClose}
    >
      <div
        className={`w-full max-w-5xl max-h-[95dvh] flex flex-col rounded-3xl bg-slate-900 border-[4px] border-amber-400 text-white shadow-2xl overflow-hidden ${panelClass}`}
        onClick={e => e.stopPropagation()}
      >
        {/* Header */}
        <div className="shrink-0 bg-gradient-to-r from-slate-900 via-amber-950/40 to-slate-900 border-b-2 border-slate-700 px-3 sm:px-5 py-2 sm:py-3 [@media(max-height:540px)]:py-1.5 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 sm:gap-3">
            <div className="w-9 h-9 sm:w-11 sm:h-11 [@media(max-height:540px)]:w-8 [@media(max-height:540px)]:h-8 rounded-2xl bg-amber-400/20 border-2 border-amber-400 flex items-center justify-center shrink-0">
              <Trophy className="w-5 h-5 sm:w-6 sm:h-6 text-amber-300" />
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="font-display text-xl sm:text-2xl font-bold text-amber-300 leading-none">
                  Global Leaderboard · Top 10
                </h2>
                {weeklyCycle && (
                  <span className="px-2.5 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-400/50 text-[11px] font-num font-bold text-emerald-300">
                    Cycle #{weeklyCycle.cycleId} · Resets in {formatCountdownMs(remainingMs)}
                  </span>
                )}
              </div>
              <p className="text-xs text-slate-300 mt-1">{activeTabMeta.subtitle}</p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                sound.click();
                const score = Math.max(0, Math.floor(user?.best || 0));
                const url = `${PUBLIC_APP_URL}?beat=${score}&from=${encodeURIComponent(currentUsername)}`;
                void navigator.clipboard?.writeText(
                  `Can you beat my ${score}m high score in Ball Run? ${url}`,
                );
                setBeatCopied(true);
                window.setTimeout(() => setBeatCopied(false), 2000);
              }}
              className="arcade-btn px-3 py-1.5 rounded-xl border border-emerald-400/60 bg-emerald-500/20 text-emerald-200 hover:bg-emerald-500/35 text-xs font-display font-bold flex items-center gap-1.5 cursor-pointer"
            >
              {beatCopied ? <Check className="w-3.5 h-3.5" /> : <Share2 className="w-3.5 h-3.5" />}
              <span>{beatCopied ? 'Link Copied!' : 'Beat My Score'}</span>
            </button>
            <button
              onClick={() => {
                sound.click();
                setShowPrizes(v => !v);
              }}
              className={`arcade-btn px-3 py-1.5 rounded-xl border text-xs font-display font-bold flex items-center gap-1.5 cursor-pointer ${
                showPrizes
                  ? 'bg-amber-400 border-white text-slate-950'
                  : 'bg-slate-800 border-amber-400/50 text-amber-300 hover:bg-slate-700'
              }`}
            >
              <Gift className="w-3.5 h-3.5" />
              <span>{showPrizes ? 'Hide Prizes' : 'Weekly Prizes'}</span>
            </button>
            <button
              onClick={() => {
                sound.click();
                handleClose();
              }}
              aria-label="Close Leaderboard"
              className="arcade-btn w-9 h-9 rounded-full bg-red-600 border-2 border-slate-950 text-white flex items-center justify-center cursor-pointer"
            >
              <X className="w-4 h-4 stroke-[3]" />
            </button>
          </div>
        </div>

        {/* Category Tabs */}
        <div className="shrink-0 px-3 sm:px-5 py-1.5 sm:py-2.5 [@media(max-height:540px)]:py-1.5 bg-slate-950/75 border-b border-slate-800 grid grid-cols-2 sm:grid-cols-4 gap-1.5 sm:gap-2">
          {CATEGORY_TABS.map(tab => {
            const Icon = tab.icon;
            const active = category === tab.id;
            return (
              <button
                key={tab.id}
                onClick={() => {
                  sound.click();
                  setCategory(tab.id);
                }}
                className={`arcade-btn px-2.5 sm:px-3 py-1.5 sm:py-2 rounded-xl border text-xs sm:text-sm font-display font-bold flex items-center justify-center gap-1.5 cursor-pointer transition-all ${
                  active
                    ? `${tab.accent} shadow-lg`
                    : 'bg-slate-800/80 border-slate-700 text-slate-300 hover:bg-slate-800'
                }`}
              >
                <Icon className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
                <span className="truncate">{tab.label}</span>
              </button>
            );
          })}
        </div>

        {/* Daily Top-10 Rank Reward Claim Section */}
        <div className="shrink-0 mx-3 sm:mx-5 mt-2 sm:mt-3 [@media(max-height:540px)]:mt-1.5 rounded-2xl bg-gradient-to-r from-amber-500/15 via-slate-950/90 to-sky-500/15 border border-amber-400/50 px-3 sm:px-3.5 py-1.5 sm:py-2.5 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-amber-400/20 border border-amber-300/60 flex items-center justify-center text-amber-300 shrink-0">
              <Crown className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="font-display text-xs sm:text-sm font-bold text-amber-200 flex items-center gap-1.5 flex-wrap">
                <span>Daily Top-10 Rank Reward</span>
                {myBestRank && myBestRank <= 10 ? (
                  <span className="px-2 py-0.5 rounded-full bg-emerald-500/20 border border-emerald-400/60 text-emerald-200 font-num text-[10px] font-extrabold">
                    Your Best: #{myBestRank} ({myBestCategoryLabel})
                  </span>
                ) : (
                  <span className="px-2 py-0.5 rounded-full bg-slate-800 border border-slate-700 text-slate-300 text-[10px] font-bold">
                    #1: 500🪙+15TC · #2: 350🪙+10TC · #3: 250🪙+7TC · #4–10: up to 180🪙
                  </span>
                )}
              </div>
              <p className="text-[11px] text-slate-300 truncate mt-0.5">
                {dailyRewardTier
                  ? `Today's claim for Rank #${myBestRank}: +${dailyRewardTier.gold} 🪙 Gold, +${dailyRewardTier.blue} 💎 TC & +${dailyRewardTier.xp} XP`
                  : 'Place inside the Top 10 in any category to claim bonus Gold, TC & XP once every UTC day!'}
              </p>
            </div>
          </div>

          {token && (
            <div className="flex items-center gap-2 shrink-0 ml-auto">
              {dailyClaimedToday ? (
                <span className="px-3 py-1.5 rounded-xl bg-emerald-500/15 border border-emerald-400/50 text-emerald-300 font-display text-xs font-extrabold flex items-center gap-1.5">
                  <CheckCircle2 className="w-4 h-4" />
                  <span>Claimed Today</span>
                </span>
              ) : (
                <button
                  type="button"
                  disabled={!dailyRewardTier || claimingDaily}
                  onClick={() => void handleClaimDailyReward()}
                  className={`arcade-btn px-3.5 py-1.5 rounded-xl border-2 border-slate-950 font-display text-xs font-extrabold flex items-center gap-1.5 ${
                    dailyRewardTier
                      ? 'bg-gradient-to-b from-amber-300 to-amber-500 text-slate-950 cursor-pointer shadow'
                      : 'bg-slate-800 text-slate-400 border-slate-700 cursor-not-allowed opacity-70'
                  }`}
                >
                  <Gift className="w-3.5 h-3.5" />
                  <span>
                    {claimingDaily
                      ? 'Claiming...'
                      : dailyRewardTier
                        ? `Claim #${myBestRank} Reward`
                        : 'Top 10 Required'}
                  </span>
                </button>
              )}
            </div>
          )}
        </div>

        {dailyNotice && (
          <div
            className={`mx-4 sm:mx-5 mt-2 px-3.5 py-2 rounded-xl border text-xs font-bold ${
              dailyNotice.ok
                ? 'bg-emerald-500/15 border-emerald-400/60 text-emerald-200'
                : 'bg-rose-500/15 border-rose-400/60 text-rose-200'
            }`}
          >
            {dailyNotice.text}
          </div>
        )}

        {/* Weekly Reward Claim/Notice Banner */}
        {user?.weeklyRewardNotice && (
          <div className="mx-4 sm:mx-5 mt-3 rounded-2xl bg-gradient-to-r from-amber-500/20 via-emerald-500/20 to-sky-500/20 border-2 border-amber-400 p-3 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <Sparkles className="w-6 h-6 text-amber-300 shrink-0" />
              <div className="min-w-0">
                <div className="font-display font-bold text-sm text-amber-200">
                  Weekly Reset Rewards Credited (Cycle #{user.weeklyRewardNotice.cycleId})!
                </div>
                <div className="text-xs text-slate-100 truncate">
                  {user.weeklyRewardNotice.summary}
                </div>
              </div>
            </div>
            {token && (
              <button
                disabled={dismissingReward}
                onClick={() => void handleDismissWeeklyNotice()}
                className="arcade-btn px-3 py-1.5 rounded-xl bg-emerald-400 hover:bg-emerald-300 border-2 border-slate-950 text-slate-950 font-display text-xs font-extrabold cursor-pointer shrink-0"
              >
                {dismissingReward ? 'Saving...' : 'Awesome! Dismiss'}
              </button>
            )}
          </div>
        )}

        {/* Collapsible Weekly Reset Prize Schedule */}
        {showPrizes && (
          <div className="mx-4 sm:mx-5 mt-3 rounded-2xl bg-slate-950/85 border border-amber-400/50 p-3.5 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="font-display font-bold text-sm text-amber-300 flex items-center gap-1.5">
                <Crown className="w-4 h-4" />
                <span>7-Day Reset Prizes · Top 10 MP Winners &amp; Top 10 Time in Game</span>
              </div>
              <span className="text-[11px] text-slate-400">
                Awarded automatically to accounts every 7-day cycle reset
              </span>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
              {WEEKLY_LEADERBOARD_REWARDS.map(r => (
                <div
                  key={r.rank}
                  className={`rounded-xl border px-2.5 py-2 flex flex-col justify-between ${
                    r.rank === 1
                      ? 'bg-amber-400/15 border-amber-400 text-amber-200'
                      : r.rank === 2
                        ? 'bg-slate-300/15 border-slate-300 text-slate-100'
                        : r.rank === 3
                          ? 'bg-orange-500/15 border-orange-400 text-orange-200'
                          : 'bg-slate-900 border-slate-700 text-slate-200'
                  }`}
                >
                  <span className="font-num text-[11px] font-extrabold text-slate-400">Rank #{r.rank}</span>
                  <span className="font-display text-xs font-bold mt-0.5">{r.label}</span>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Body: Strictly Top 10 */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5 game-scroll">
          {loading ? (
            <div className="py-16 text-center font-display text-lg text-slate-400">
              Loading Top 10 rankings...
            </div>
          ) : category === 'crews' ? (
            crewEntries.length === 0 ? (
              <div className="py-16 text-center text-sm text-slate-400">
                No crews ranked yet. Create a Run Crew to claim #1!
              </div>
            ) : (
              <div className="space-y-2.5">
                {crewEntries.map((crew, idx) => (
                  <div
                    key={crew.id}
                    className="rounded-2xl border border-cyan-400/30 bg-slate-800/85 p-3 flex items-center justify-between gap-3"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-10 h-10 rounded-xl border-2 border-cyan-300/60 bg-slate-950 text-cyan-300 font-num text-sm font-extrabold flex items-center justify-center shrink-0">
                        #{idx + 1}
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span
                            className="px-2 py-0.5 rounded-lg text-[11px] font-black text-slate-950"
                            style={{ backgroundColor: crew.color || '#38bdf8' }}
                          >
                            [{crew.tag}]
                          </span>
                          <span className="font-display font-bold text-base text-white truncate">
                            {crew.name}
                          </span>
                        </div>
                        <div className="text-[11px] text-slate-400 mt-0.5">
                          Leader: {crew.leaderUsername} · {crew.memberCount} members
                        </div>
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <div className="text-[10px] uppercase font-bold text-cyan-300/80">Weekly Score</div>
                      <div className="font-num text-base font-extrabold text-cyan-300">
                        {(crew.weeklyPoints || 0).toLocaleString()} pts
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )
          ) : entries.length === 0 ? (
            <div className="py-16 text-center text-sm text-slate-400">
              No ranked players recorded in this category yet.
            </div>
          ) : (
            <div className="space-y-2.5">
              {entries.map(entry => {
                const isMe = entry.username.toLowerCase() === currentUsername.toLowerCase();
                const medalColor =
                  entry.rank === 1
                    ? 'bg-gradient-to-b from-yellow-300 to-amber-500 text-slate-950 border-white shadow-[0_0_14px_rgba(251,191,36,0.5)]'
                    : entry.rank === 2
                      ? 'bg-gradient-to-b from-slate-200 to-slate-400 text-slate-950 border-white'
                      : entry.rank === 3
                        ? 'bg-gradient-to-b from-amber-600 to-amber-800 text-white border-amber-300'
                        : 'bg-slate-950 text-amber-300 border-slate-700';

                const weeklyPrize =
                  category === 'mpWins' || category === 'playtime'
                    ? WEEKLY_LEADERBOARD_REWARDS.find(w => w.rank === entry.rank)
                    : undefined;

                return (
                  <div
                    key={`${entry.rank}-${entry.username}`}
                    className={`rounded-2xl border p-2.5 sm:p-3 flex flex-wrap items-center justify-between gap-3 transition-all ${
                      isMe
                        ? 'bg-sky-950/75 border-sky-400 shadow-[0_0_18px_rgba(56,189,248,0.22)]'
                        : entry.rank <= 3
                          ? 'bg-slate-800/95 border-amber-400/35'
                          : 'bg-slate-800/75 border-slate-700/80'
                    }`}
                  >
                    {/* Left: Rank + Full Avatar Preview + Name + Crew Tag + Rank */}
                    <div className="flex items-center gap-3 min-w-0 flex-1">
                      <div
                        className={`w-9 h-9 sm:w-10 sm:h-10 rounded-xl border-2 font-num text-sm font-extrabold flex items-center justify-center shrink-0 ${medalColor}`}
                      >
                        #{entry.rank}
                      </div>

                      <div className="w-13 h-14 rounded-xl bg-slate-950/80 border border-slate-700 flex items-center justify-center overflow-hidden shrink-0">
                        <CharacterPreview
                          skinId={entry.skin}
                          equipped={entry.equipped}
                          dogId={entry.dog && entry.dog !== 'none' ? entry.dog : undefined}
                          width={50}
                          height={54}
                          scale={0.44}
                          animated={false}
                        />
                      </div>

                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          {entry.crewTag && (
                            <span
                              style={{ borderColor: entry.crewColor || '#38bdf8', color: entry.crewColor || '#7dd3fc' }}
                              className="px-1.5 py-0.2 rounded bg-slate-950/90 border font-num text-[10px] font-extrabold shrink-0"
                            >
                              [{entry.crewTag}]
                            </span>
                          )}
                          <span className="font-display font-bold text-sm sm:text-base text-white truncate">
                            {entry.username}
                          </span>
                          {(() => {
                            const tb = getTitleBadgeDef(entry.equippedTitle);
                            return (
                              <span
                                className={`inline-flex items-center gap-0.5 px-1.5 py-0.2 rounded-md border text-[9px] font-extrabold shrink-0 ${tb.badgeClass}`}
                              >
                                <span>{tb.emoji}</span>
                                <span>{tb.label}</span>
                              </span>
                            );
                          })()}
                          {isMe && (
                            <span className="px-1.5 py-0.2 rounded bg-sky-500 text-slate-950 text-[10px] font-extrabold">
                              YOU
                            </span>
                          )}
                          <StaffRankBadge rank={entry.playerRank} compact />
                        </div>

                        <div className="text-[11px] font-num text-slate-400 flex items-center gap-2 flex-wrap mt-0.5">
                          <span className="text-amber-300 font-bold">Lv.{entry.level}</span>
                          <span>·</span>
                          <span>Best Run {entry.bestDistance}m</span>
                          {weeklyPrize && (
                            <>
                              <span>·</span>
                              <span className="text-emerald-300 font-bold">🎁 Prize: {weeklyPrize.label}</span>
                            </>
                          )}
                        </div>
                      </div>
                    </div>

                    {/* Right: Metric Pills */}
                    <div className="flex items-center gap-2 sm:gap-3 shrink-0 ml-auto">
                      {category === 'score' && (
                        <div className="px-3 py-1.5 rounded-xl border bg-amber-400/15 border-amber-400/60 text-amber-300 text-right">
                          <div className="text-[9px] uppercase font-bold opacity-75">High Score</div>
                          <div className="font-num text-xs sm:text-sm font-extrabold">
                            {(entry.bestDistance || 0).toLocaleString()}m
                          </div>
                        </div>
                      )}
                      {category === 'boxjumps' && (
                        <div className="px-3 py-1.5 rounded-xl border bg-orange-400/15 border-orange-400/60 text-orange-300 text-right">
                          <div className="text-[9px] uppercase font-bold opacity-75">Box Jumps</div>
                          <div className="font-num text-xs sm:text-sm font-extrabold">
                            {(entry.boxjumps || 0).toLocaleString()}
                          </div>
                        </div>
                      )}
                      {category === 'wagerWins' && (
                        <div className="px-3 py-1.5 rounded-xl border bg-rose-400/15 border-rose-400/60 text-rose-300 text-right">
                          <div className="text-[9px] uppercase font-bold opacity-75">Wager Wins</div>
                          <div className="font-num text-xs sm:text-sm font-extrabold">
                            {(entry.wagerWins || 0).toLocaleString()}
                          </div>
                        </div>
                      )}
                      <div
                        className={`px-3 py-1.5 rounded-xl border text-right ${
                          category === 'coins'
                            ? 'bg-amber-400/15 border-amber-400/60 text-amber-300'
                            : 'bg-slate-900/80 border-slate-700 text-slate-300 hidden sm:block'
                        }`}
                      >
                        <div className="text-[9px] uppercase font-bold opacity-75">Coins</div>
                        <div className="font-num text-xs sm:text-sm font-extrabold">
                          {entry.gold.toLocaleString()} 🪙
                        </div>
                      </div>

                      <div
                        className={`px-3 py-1.5 rounded-xl border text-right ${
                          category === 'tc'
                            ? 'bg-sky-400/15 border-sky-400/60 text-sky-300'
                            : 'bg-slate-900/80 border-slate-700 text-slate-300 hidden sm:block'
                        }`}
                      >
                        <div className="text-[9px] uppercase font-bold opacity-75">TC</div>
                        <div className="font-num text-xs sm:text-sm font-extrabold">
                          {entry.blue.toLocaleString()} 💎
                        </div>
                      </div>

                      <div
                        className={`px-3 py-1.5 rounded-xl border text-right ${
                          category === 'mpWins'
                            ? 'bg-emerald-400/15 border-emerald-400/60 text-emerald-300'
                            : 'bg-slate-900/80 border-slate-700 text-slate-300 hidden md:block'
                        }`}
                      >
                        <div className="text-[9px] uppercase font-bold opacity-75">MP Wins</div>
                        <div className="font-num text-xs sm:text-sm font-extrabold">
                          {entry.wins} 🏆
                        </div>
                      </div>

                      <div
                        className={`px-3 py-1.5 rounded-xl border text-right ${
                          category === 'playtime'
                            ? 'bg-purple-400/15 border-purple-400/60 text-purple-300'
                            : 'bg-slate-900/80 border-slate-700 text-slate-300 hidden md:block'
                        }`}
                      >
                        <div className="text-[9px] uppercase font-bold opacity-75">Time Played</div>
                        <div className="font-num text-xs sm:text-sm font-extrabold">
                          {formatDurationMinutes(entry.playtimeMinutes)}
                        </div>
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
