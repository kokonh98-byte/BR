import { useCallback, useEffect, useMemo, useState } from 'react';
import { Award, Calendar, Check, Clock, Flame, Gift, Lock, RefreshCw, Sparkles, Trophy, X } from 'lucide-react';
import {
  STREAK_MILESTONES,
  STREAK_REWARDS,
  getStreakCycleInfo,
  type StreakMilestoneDef,
} from '../data/catalog';
import type { OutfitCategory, UserProfile } from '../types/game';
import { apiFetch } from '../utils/api';
import { sound } from '../utils/sound';
import { ItemThumb, SkinThumb } from './CharacterPreview';
import { StreakCelebrationOverlay } from './ParticleEffects';
import { useSpringClose } from '../hooks/useSpringClose';

interface StreakMilestoneStatus extends StreakMilestoneDef {
  progress: number;
  unlocked: boolean;
  claimed: boolean;
}

interface StreakStatusResponse {
  username: string;
  currentStreak: number;
  longestStreak: number;
  lastLoginDate: string;
  lastClaimDate: string;
  totalClaims: number;
  claimedDays: number[];
  lastRewardSummary: string;
  claimedToday: boolean;
  activeDay: number;
  cycleDay?: number;
  weekNumber?: number;
  multiplier?: number;
  claimedMilestones?: number[];
  milestones?: StreakMilestoneStatus[];
  nextMilestone?: StreakMilestoneStatus | null;
  nextResetMs?: number;
  storageMode: 'postgres' | 'supabase-rest' | 'memory-preview';
  user?: UserProfile;
}

interface DailyCheckInModalProps {
  user: UserProfile;
  token: string;
  onUserUpdate: (u: UserProfile) => void;
  onClose: () => void;
}

const MULTIPLIER_TIERS = [
  { label: 'Week 1 (1–7d)', mult: 1.0, minDays: 1, maxDays: 7 },
  { label: 'Week 2 (8–14d)', mult: 1.25, minDays: 8, maxDays: 14 },
  { label: 'Week 3 (15–21d)', mult: 1.5, minDays: 15, maxDays: 21 },
  { label: 'Week 4 (22–29d)', mult: 1.75, minDays: 22, maxDays: 29 },
  { label: '30d+ Master', mult: 2.0, minDays: 30, maxDays: Infinity },
];

const TIER_STYLES: Record<
  StreakMilestoneDef['tier'],
  { card: string; badge: string; bar: string; title: string; glow: string }
> = {
  bronze: {
    card: 'from-orange-950/75 via-slate-900 to-amber-950/40 border-orange-400/70',
    badge: 'bg-orange-400 text-slate-950',
    bar: 'from-orange-400 to-amber-300',
    title: 'text-orange-300',
    glow: 'bg-orange-400/15',
  },
  gold: {
    card: 'from-amber-950/80 via-slate-900 to-yellow-950/60 border-amber-400 shadow-[0_0_20px_rgba(250,204,21,0.28)]',
    badge: 'bg-amber-400 text-slate-950',
    bar: 'from-amber-400 to-yellow-300',
    title: 'text-amber-300',
    glow: 'bg-amber-400/15',
  },
  emerald: {
    card: 'from-emerald-950/80 via-slate-900 to-teal-950/60 border-emerald-400/80 shadow-[0_0_20px_rgba(52,211,153,0.22)]',
    badge: 'bg-emerald-400 text-slate-950',
    bar: 'from-emerald-400 to-teal-300',
    title: 'text-emerald-300',
    glow: 'bg-emerald-400/15',
  },
  cyan: {
    card: 'from-sky-950/80 via-slate-900 to-cyan-950/60 border-sky-400/80 shadow-[0_0_22px_rgba(56,189,248,0.26)]',
    badge: 'bg-sky-400 text-slate-950',
    bar: 'from-sky-400 to-cyan-300',
    title: 'text-sky-300',
    glow: 'bg-sky-400/15',
  },
  legendary: {
    card: 'from-purple-950/85 via-slate-900 to-fuchsia-950/70 border-fuchsia-400 shadow-[0_0_28px_rgba(192,132,252,0.38)]',
    badge: 'bg-gradient-to-br from-fuchsia-400 to-purple-600 text-white',
    bar: 'from-purple-400 via-fuchsia-400 to-sky-400',
    title: 'text-fuchsia-300',
    glow: 'bg-fuchsia-500/15',
  },
};

function getFallbackResetMs(): number {
  const now = Date.now();
  const d = new Date(now);
  return Math.max(0, Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + 1, 0, 0, 0) - now);
}

function formatResetCountdown(ms: number): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  return `${String(h).padStart(2, '0')}h ${String(m).padStart(2, '0')}m ${String(s).padStart(2, '0')}s`;
}

function buildFallbackMilestones(bestStreak: number, claimedList: number[]): StreakMilestoneStatus[] {
  return STREAK_MILESTONES.map(m => ({
    ...m,
    progress: Math.min(m.days, bestStreak),
    unlocked: bestStreak >= m.days,
    claimed: claimedList.includes(m.days),
  }));
}

export function DailyCheckInModal({ user, token, onUserUpdate, onClose }: DailyCheckInModalProps) {
  const { handleClose, backdropClass, panelClass } = useSpringClose(onClose);
  const [status, setStatus] = useState<StreakStatusResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [claiming, setClaiming] = useState(false);
  const [claimingMilestoneDays, setClaimingMilestoneDays] = useState<number | null>(null);
  const [msg, setMsg] = useState('');
  const [resetDeadline, setResetDeadline] = useState<number>(() => Date.now() + getFallbackResetMs());
  const [nowTick, setNowTick] = useState<number>(() => Date.now());
  const [claimPopup, setClaimPopup] = useState<{
    heading: string;
    subtitle?: string;
    gold: number;
    blue: number;
    packs: number;
    spins: number;
    xp: number;
    rewardItem?: { kind: string; id: string; name: string; rarity: string } | null;
  } | null>(null);

  const loadStreakStatus = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiFetch<StreakStatusResponse>('/api/streak', { token });
      setStatus(res);
      if (typeof res.nextResetMs === 'number' && Number.isFinite(res.nextResetMs)) {
        setResetDeadline(Date.now() + Math.max(0, res.nextResetMs));
      } else {
        setResetDeadline(Date.now() + getFallbackResetMs());
      }
      if (res.user) {
        onUserUpdate(res.user);
      }
    } catch (err) {
      setMsg(err instanceof Error ? err.message : 'Unable to fetch daily streak status');
    } finally {
      setLoading(false);
    }
  }, [token, onUserUpdate]);

  useEffect(() => {
    void loadStreakStatus();
  }, [loadStreakStatus]);

  useEffect(() => {
    const id = window.setInterval(() => setNowTick(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);

  async function handleClaimStreak() {
    if (claiming) return;
    setClaiming(true);
    setMsg('');
    try {
      const res = await apiFetch<{
        user: UserProfile;
        reward: {
          gold: number;
          blue: number;
          packs?: number;
          spins: number;
          xp: number;
          label: string;
          multiplier?: number;
          weekNumber?: number;
        };
        day: number;
        weekNumber?: number;
        multiplier?: number;
        rewardItem?: { kind: string; id: string; name: string; rarity: string } | null;
        streak?: Partial<StreakStatusResponse>;
      }>('/api/streak/claim', { method: 'POST', token });

      sound.buy();
      onUserUpdate(res.user);
      const nextStreak = res.streak?.currentStreak ?? status?.currentStreak ?? (res.user.loginStreak || 1);
      const nextBest = Math.max(res.streak?.longestStreak ?? status?.longestStreak ?? nextStreak, nextStreak);
      const cycleInfo = getStreakCycleInfo(nextStreak);
      const nextCycleDay = res.streak?.cycleDay ?? res.day ?? cycleInfo.cycleDay;
      const nextWeek = res.streak?.weekNumber ?? res.weekNumber ?? cycleInfo.weekNumber;
      const nextMult = res.streak?.multiplier ?? res.multiplier ?? cycleInfo.multiplier;
      const claimedList = status?.claimedMilestones ?? res.user.claimedStreakMilestones ?? [];
      const updatedMilestones = buildFallbackMilestones(nextBest, claimedList);

      setStatus(prev => ({
        username: user.username,
        currentStreak: nextStreak,
        longestStreak: nextBest,
        lastLoginDate: res.streak?.lastLoginDate ?? prev?.lastLoginDate ?? new Date().toISOString().slice(0, 10),
        lastClaimDate: res.streak?.lastClaimDate ?? new Date().toISOString().slice(0, 10),
        totalClaims: res.streak?.totalClaims ?? (prev?.totalClaims ?? 0) + 1,
        claimedDays: res.streak?.claimedDays ?? prev?.claimedDays ?? [nextCycleDay],
        lastRewardSummary: res.streak?.lastRewardSummary ?? res.reward.label,
        claimedToday: true,
        activeDay: nextCycleDay,
        cycleDay: nextCycleDay,
        weekNumber: nextWeek,
        multiplier: nextMult,
        claimedMilestones: claimedList,
        milestones: updatedMilestones,
        nextMilestone: updatedMilestones.find(m => !m.claimed) || null,
        nextResetMs: prev?.nextResetMs ?? getFallbackResetMs(),
        storageMode: res.streak?.storageMode ?? prev?.storageMode ?? 'memory-preview',
      }));

      setClaimPopup({
        heading: `Week ${nextWeek} · Day ${nextCycleDay} Claimed!`,
        subtitle: nextMult > 1 ? `${nextMult}× consecutive streak multiplier applied!` : 'Keep your streak going tomorrow!',
        gold: res.reward.gold,
        blue: res.reward.blue,
        packs: res.reward.packs || 0,
        spins: res.reward.spins || 0,
        xp: res.reward.xp,
        rewardItem: res.rewardItem || null,
      });
    } catch (err) {
      setMsg(err instanceof Error ? err.message : 'Already claimed today');
    } finally {
      setClaiming(false);
    }
  }

  async function handleClaimMilestone(days: number) {
    if (claimingMilestoneDays !== null) return;
    setClaimingMilestoneDays(days);
    setMsg('');
    try {
      const res = await apiFetch<{
        user: UserProfile;
        milestone: StreakMilestoneDef;
        rewardItem?: { kind: string; id: string; name: string; rarity: string } | null;
        claimedMilestones: number[];
        status?: StreakStatusResponse;
      }>('/api/streak/claim-milestone', {
        method: 'POST',
        token,
        body: JSON.stringify({ days }),
      });

      sound.buy();
      onUserUpdate(res.user);
      if (res.status) {
        setStatus(res.status);
        if (typeof res.status.nextResetMs === 'number') {
          setResetDeadline(Date.now() + Math.max(0, res.status.nextResetMs));
        }
      } else {
        setStatus(prev => {
          if (!prev) return prev;
          const best = Math.max(prev.longestStreak, prev.currentStreak);
          const updated = buildFallbackMilestones(best, res.claimedMilestones);
          return {
            ...prev,
            claimedMilestones: res.claimedMilestones,
            milestones: updated,
            nextMilestone: updated.find(m => !m.claimed) || null,
          };
        });
      }

      setClaimPopup({
        heading: `${res.milestone.title} Unlocked!`,
        subtitle: `${res.milestone.days}-day consecutive streak milestone reward added to your balance.`,
        gold: res.milestone.gold,
        blue: res.milestone.blue,
        packs: res.milestone.packs || 0,
        spins: res.milestone.spins || 0,
        xp: res.milestone.xp,
        rewardItem: res.rewardItem || null,
      });
    } catch (err) {
      setMsg(err instanceof Error ? err.message : 'Could not claim milestone reward');
    } finally {
      setClaimingMilestoneDays(null);
    }
  }

  const todayKey = new Date().toISOString().slice(0, 10);
  const currentStreak = Math.max(1, status?.currentStreak ?? (user.loginStreak || 1));
  const longestStreak = Math.max(currentStreak, status?.longestStreak ?? currentStreak);
  const fallbackCycle = getStreakCycleInfo(currentStreak);
  const cycleDay = status?.cycleDay ?? status?.activeDay ?? fallbackCycle.cycleDay;
  const weekNumber = status?.weekNumber ?? fallbackCycle.weekNumber;
  const multiplier = status?.multiplier ?? fallbackCycle.multiplier;
  const totalClaims = status?.totalClaims ?? 0;
  const claimedToday = status ? status.claimedToday : user.lastStreakClaimDate === todayKey;
  const cloudBacked = status?.storageMode === 'postgres' || status?.storageMode === 'supabase-rest';
  const remainingMs = Math.max(0, resetDeadline - nowTick);

  const milestones = useMemo<StreakMilestoneStatus[]>(() => {
    if (Array.isArray(status?.milestones) && status.milestones.length > 0) {
      return status.milestones;
    }
    return buildFallbackMilestones(longestStreak, user.claimedStreakMilestones || []);
  }, [status?.milestones, longestStreak, user.claimedStreakMilestones]);

  const unclaimedReadyCount = milestones.filter(m => m.unlocked && !m.claimed).length;
  const nextMilestone = useMemo(
    () => milestones.find(m => !m.claimed) || null,
    [milestones],
  );

  return (
    <div
      className={`fixed inset-0 z-40 bg-black/65 backdrop-blur-md flex items-center justify-center p-2.5 sm:p-6 ${backdropClass}`}
      onClick={handleClose}
    >
      <div
        className={`w-full max-w-[760px] max-h-[92dvh] flex flex-col rounded-3xl bg-slate-900/95 border border-amber-400/50 text-white shadow-2xl overflow-hidden ${panelClass}`}
        onClick={e => e.stopPropagation()}
      >
        {/* Header */}
        <div className="bg-gradient-to-b from-slate-800 to-slate-900 border-b-2 border-slate-700 px-5 py-3 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <Flame className="w-6 h-6 text-amber-400 fill-orange-500 shrink-0" />
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="font-display text-lg sm:text-2xl font-bold text-amber-300 leading-tight">
                  Daily Check-In — Day {currentStreak}
                </h2>
                <span className="px-2 py-0.5 rounded-full bg-amber-400/20 border border-amber-400/50 text-[10px] font-extrabold text-amber-200 font-num whitespace-nowrap">
                  W{weekNumber} · {multiplier}× Bonus
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-slate-300">
                <span>{cloudBacked ? 'Cloud streak synced' : 'Profile streak synced'}</span>
                <span>·</span>
                <span className="font-num text-amber-200">
                  Balance: 🪙 {user.gold.toLocaleString()} · 💎 {user.blue.toLocaleString()}
                </span>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => {
                sound.click();
                void loadStreakStatus();
              }}
              title="Refresh streak status"
              className="arcade-btn w-8 h-8 rounded-full bg-slate-700 border-2 border-slate-950 text-white flex items-center justify-center cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            </button>
            <button
              type="button"
              onClick={() => {
                sound.click();
                handleClose();
              }}
              className="arcade-btn w-8 h-8 rounded-full bg-red-600 border-2 border-slate-950 text-white flex items-center justify-center cursor-pointer"
            >
              <X className="w-4 h-4 stroke-[3]" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4 game-scroll">
          {msg && (
            <div className="px-4 py-2 rounded-xl bg-amber-500/20 border border-amber-400 text-amber-200 text-xs font-bold text-center">
              {msg}
            </div>
          )}

          {/* Hero Streak Banner & Stats */}
          <div className="rounded-2xl bg-gradient-to-r from-orange-600/35 via-amber-500/25 to-yellow-500/20 border-2 border-amber-400 p-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="w-12 h-12 rounded-xl bg-amber-400 text-slate-950 flex flex-col items-center justify-center shrink-0 shadow-md">
                <Flame className="w-6 h-6 fill-orange-600" />
                <span className="text-[9px] font-black leading-none -mt-0.5 font-num">{multiplier}×</span>
              </div>
              <div>
                <div className="font-display text-lg sm:text-xl font-bold leading-tight">
                  {currentStreak} Consecutive Day{currentStreak > 1 ? 's' : ''}!
                </div>
                <div className="text-xs text-slate-200 flex flex-wrap items-center gap-x-2 gap-y-1 mt-0.5">
                  <span className="inline-flex items-center gap-1 font-bold text-amber-200">
                    <Sparkles className="w-3.5 h-3.5" /> Week {weekNumber} · Cycle {cycleDay}/7
                  </span>
                  <span>·</span>
                  <span className="inline-flex items-center gap-1">
                    <Award className="w-3.5 h-3.5 text-amber-300" /> Best: {longestStreak}d
                  </span>
                  <span>·</span>
                  <span className="inline-flex items-center gap-1">
                    <Calendar className="w-3.5 h-3.5 text-sky-300" /> Claims: {totalClaims}
                  </span>
                </div>
                <div className="text-[11px] text-amber-100/80 flex flex-wrap items-center gap-x-2 mt-1 font-num">
                  <span className="inline-flex items-center gap-1">
                    <Clock className="w-3 h-3 text-amber-300" />
                    Next reset (UTC): <strong className="text-white">{formatResetCountdown(remainingMs)}</strong>
                  </span>
                  {status?.lastClaimDate && (
                    <>
                      <span>·</span>
                      <span>Last check-in: {status.lastClaimDate}</span>
                    </>
                  )}
                </div>
              </div>
            </div>

            <button
              type="button"
              disabled={claimedToday || claiming || loading}
              onClick={handleClaimStreak}
              className="arcade-btn px-5 py-2.5 rounded-xl bg-gradient-to-b from-emerald-400 to-green-600 border-2 border-slate-950 font-display text-sm font-bold text-white cursor-pointer disabled:opacity-45 whitespace-nowrap"
            >
              {claiming
                ? 'Applying Reward...'
                : claimedToday
                  ? 'Checked In Today ✓'
                  : `Claim Day ${cycleDay}${multiplier > 1 ? ` (${multiplier}×)` : ''}`}
            </button>
          </div>

          {/* Progressive Multiplier Track */}
          <div className="rounded-2xl bg-slate-800/70 border border-slate-700 p-3 space-y-2">
            <div className="flex items-center justify-between text-[11px] font-extrabold uppercase tracking-wider text-slate-300">
              <span className="text-amber-300">Progressive Reward Multiplier</span>
              <span className="font-num text-emerald-300">Active: {multiplier}× Gold, Blue &amp; XP</span>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-1.5">
              {MULTIPLIER_TIERS.map(tier => {
                const isActive = currentStreak >= tier.minDays && currentStreak <= tier.maxDays;
                const isReached = currentStreak > tier.maxDays;
                return (
                  <div
                    key={tier.label}
                    className={`rounded-xl px-2 py-1.5 text-center border transition-all ${
                      isActive
                        ? 'bg-amber-400/20 border-amber-400 text-amber-200 ring-1 ring-amber-300/60'
                        : isReached
                          ? 'bg-emerald-950/60 border-emerald-500/50 text-emerald-300'
                          : 'bg-slate-900/70 border-slate-700 text-slate-400'
                    }`}
                  >
                    <div className="font-num text-sm font-black leading-tight">{tier.mult}×</div>
                    <div className="text-[10px] font-bold truncate">{tier.label}</div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* 7-Day Cycling Reward Cards */}
          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs font-extrabold uppercase tracking-wider text-slate-300">
              <span>Week {weekNumber} Daily Rewards</span>
              {multiplier > 1 && (
                <span className="text-[11px] text-emerald-300 font-num">Scaled by {multiplier}× Streak Bonus</span>
              )}
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              {STREAK_REWARDS.map(r => {
                const isCurrent = r.day === cycleDay;
                const isPassed =
                  r.day < cycleDay ||
                  (isCurrent && claimedToday) ||
                  Boolean(status?.claimedDays?.includes(r.day) && r.day <= cycleDay);
                const isDay7 = r.day === 7;
                const scaledGold = Math.round(r.gold * multiplier);
                const scaledBlue = Math.round(r.blue * multiplier);
                const scaledXp = Math.round(r.xp * multiplier);
                return (
                  <div
                    key={r.day}
                    className={`rounded-xl border-2 p-3 flex flex-col justify-between gap-2 transition-all relative overflow-hidden ${
                      isDay7
                        ? 'col-span-2 sm:col-span-2 bg-gradient-to-br from-amber-950/80 via-slate-900 to-yellow-950/60 border-amber-400 shadow-[0_0_20px_rgba(251,191,36,0.3)]'
                        : isCurrent && !claimedToday
                          ? 'bg-amber-500/20 border-amber-400 ring-2 ring-amber-300'
                          : isPassed
                            ? 'bg-emerald-950/50 border-emerald-500/60'
                            : 'bg-slate-800/80 border-slate-700'
                    }`}
                  >
                    {isDay7 && (
                      <div className="absolute -top-6 -right-6 w-16 h-16 bg-amber-400/20 rounded-full blur-xl pointer-events-none" />
                    )}
                    <div className="flex items-center justify-between gap-1">
                      <span className="font-display text-sm font-bold text-amber-300 flex items-center gap-1">
                        {isDay7 && <Sparkles className="w-3.5 h-3.5 text-amber-300" />}
                        Day {r.day} {isDay7 ? '· Finale' : ''}
                      </span>
                      <div className="flex items-center gap-1">
                        {multiplier > 1 && (
                          <span className="text-[9px] font-black px-1.5 py-0.5 rounded bg-emerald-500/20 border border-emerald-400/40 text-emerald-300 font-num">
                            {multiplier}×
                          </span>
                        )}
                        {isPassed ? (
                          <Check className="w-4 h-4 text-emerald-400" />
                        ) : isCurrent ? (
                          <Sparkles className="w-4 h-4 text-amber-300 animate-pulse" />
                        ) : null}
                      </div>
                    </div>
                    <div className={`text-xs font-bold text-white space-y-0.5 font-num ${isDay7 ? 'sm:grid sm:grid-cols-2 sm:gap-1 sm:space-y-0' : ''}`}>
                      <div>🪙 +{scaledGold.toLocaleString()} Gold</div>
                      <div>💎 +{scaledBlue.toLocaleString()} Blue</div>
                      {r.packs > 0 && <div>📦 +{r.packs} Pack{r.packs > 1 ? 's' : ''}</div>}
                      {r.spins > 0 && <div>🎡 +{r.spins} Spin{r.spins > 1 ? 's' : ''}</div>}
                      {r.bonusItem && (
                        <div className="text-fuchsia-300 font-extrabold">
                          🎁 +{isDay7 || weekNumber >= 2 ? 'Premium Item' : 'Bonus Item'}
                        </div>
                      )}
                    </div>
                    <div className="text-[10px] font-bold text-lime-400 font-num">+{scaledXp.toLocaleString()} XP</div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Claimable Progressive Streak Milestones */}
          <div className="space-y-3 pt-1">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-extrabold uppercase tracking-wider text-amber-300">
              <span className="flex items-center gap-1.5">
                <Trophy className="w-4 h-4 text-amber-400" />
                Progressive Streak Milestones
                {unclaimedReadyCount > 0 && (
                  <span className="px-2 py-0.5 rounded-full bg-emerald-500 text-slate-950 text-[10px] font-black">
                    {unclaimedReadyCount} Ready!
                  </span>
                )}
              </span>
              <span className="text-[11px] font-bold text-slate-300 font-num normal-case">
                {nextMilestone
                  ? `Next: ${nextMilestone.days}d (${Math.max(0, nextMilestone.days - longestStreak)}d left)`
                  : 'All milestones claimed!'}
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {milestones.map(m => {
                const style = TIER_STYLES[m.tier] || TIER_STYLES.gold;
                const pct = Math.min(100, Math.round((m.progress / m.days) * 100));
                const isClaimingThis = claimingMilestoneDays === m.days;
                const isLegendary = m.tier === 'legendary';
                return (
                  <div
                    key={m.days}
                    className={`relative rounded-2xl bg-gradient-to-br border-2 p-3.5 text-left overflow-hidden space-y-2.5 ${style.card} ${
                      isLegendary ? 'sm:col-span-2' : ''
                    }`}
                  >
                    <div className={`absolute top-0 right-0 w-24 h-24 rounded-full blur-2xl pointer-events-none ${style.glow}`} />
                    <div className="relative flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div className={`w-9 h-9 rounded-xl font-black flex items-center justify-center text-sm shadow-md shrink-0 font-num ${style.badge}`}>
                          {m.days}d
                        </div>
                        <div className="min-w-0">
                          <div className={`font-display text-sm font-extrabold leading-tight truncate ${style.title}`}>
                            {m.title}
                          </div>
                          <div className="text-[10px] text-slate-300">{m.subtitle}</div>
                        </div>
                      </div>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold uppercase shrink-0 font-num ${
                          m.claimed
                            ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-400/50'
                            : m.unlocked
                              ? 'bg-emerald-500 text-slate-950'
                              : 'bg-slate-950/60 text-slate-300 border border-slate-600'
                        }`}
                      >
                        {m.claimed ? 'Claimed ✓' : m.unlocked ? 'Unlocked' : `${m.progress}/${m.days}d`}
                      </span>
                    </div>

                    {/* Progress bar */}
                    <div className="relative space-y-1">
                      <div className="flex justify-between text-[10px] font-bold text-slate-300 font-num">
                        <span>Best Streak: {m.progress}/{m.days} days</span>
                        <span>{pct}%</span>
                      </div>
                      <div className="h-2 rounded-full bg-slate-950/80 border border-white/15 overflow-hidden">
                        <div
                          style={{ width: `${pct}%` }}
                          className={`h-full bg-gradient-to-r transition-all duration-500 ${style.bar}`}
                        />
                      </div>
                    </div>

                    {/* Rewards */}
                    <div className="relative text-[11px] font-bold text-slate-200 bg-slate-950/55 border border-white/10 rounded-xl p-2.5 flex flex-wrap items-center gap-x-3 gap-y-1 font-num">
                      <span className="text-amber-300">🪙 +{m.gold.toLocaleString()}</span>
                      <span className="text-sky-300">💎 +{m.blue.toLocaleString()}</span>
                      {m.packs > 0 && <span className="text-fuchsia-300">📦 +{m.packs}</span>}
                      {m.spins > 0 && <span className="text-purple-300">🎡 +{m.spins}</span>}
                      <span className="text-lime-300">⭐ +{m.xp.toLocaleString()} XP</span>
                      {m.bonusItem && (
                        <span className="text-pink-300 inline-flex items-center gap-1">
                          <Gift className="w-3 h-3" /> {m.premiumItem ? 'Premium Item' : 'Bonus Item'}
                        </span>
                      )}
                    </div>

                    {/* Action button */}
                    <div className="relative">
                      {m.claimed ? (
                        <div className="w-full py-1.5 rounded-xl bg-emerald-950/60 border border-emerald-500/40 text-emerald-300 text-xs font-extrabold text-center flex items-center justify-center gap-1.5">
                          <Check className="w-3.5 h-3.5" /> Reward Claimed
                        </div>
                      ) : m.unlocked ? (
                        <button
                          type="button"
                          disabled={claimingMilestoneDays !== null}
                          onClick={() => void handleClaimMilestone(m.days)}
                          className="arcade-btn w-full py-2 rounded-xl bg-gradient-to-b from-amber-300 to-orange-500 border-2 border-slate-950 text-slate-950 font-display text-xs font-extrabold cursor-pointer disabled:opacity-50"
                        >
                          {isClaimingThis ? 'Claiming Milestone...' : `Claim ${m.days}-Day Milestone Reward!`}
                        </button>
                      ) : (
                        <div className="w-full py-1.5 rounded-xl bg-slate-950/50 border border-slate-700 text-slate-400 text-[11px] font-bold text-center flex items-center justify-center gap-1.5 font-num">
                          <Lock className="w-3 h-3" /> {m.days - m.progress} more consecutive day{m.days - m.progress === 1 ? '' : 's'} to unlock
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {status?.lastRewardSummary && !claimPopup && (
            <div className="rounded-xl bg-slate-800/70 border border-slate-700 px-3.5 py-2 text-xs text-slate-300 flex flex-wrap items-center justify-between gap-2">
              <span>Last Applied Reward:</span>
              <span className="font-bold text-amber-300">{status.lastRewardSummary}</span>
            </div>
          )}

          {claimPopup && (
            <div className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-emerald-900/90 via-slate-900 to-amber-900/80 border-[3px] border-amber-400 p-5 text-center shadow-2xl space-y-3 animate-modal-spring-in">
              <StreakCelebrationOverlay active={Boolean(claimPopup)} />
              <div className="relative z-10 text-4xl animate-bounce">🎉</div>
              <div className="relative z-10 space-y-1">
                <h3 className="font-display text-2xl font-extrabold text-amber-300">{claimPopup.heading}</h3>
                {claimPopup.subtitle && <p className="text-xs font-bold text-emerald-200">{claimPopup.subtitle}</p>}
              </div>
              <div className="relative z-10 flex flex-wrap items-center justify-center gap-2 text-xs sm:text-sm font-num font-extrabold">
                <span className="animate-hud-pill-bounce px-3 py-1 rounded-lg bg-amber-500/20 border border-amber-400 text-amber-300">
                  🪙 +{claimPopup.gold.toLocaleString()} Gold
                </span>
                <span className="animate-hud-pill-bounce px-3 py-1 rounded-lg bg-sky-500/20 border border-sky-400 text-sky-300">
                  💎 +{claimPopup.blue.toLocaleString()} Blue
                </span>
                {claimPopup.packs > 0 && (
                  <span className="px-3 py-1 rounded-lg bg-fuchsia-500/20 border border-fuchsia-400 text-fuchsia-200">
                    📦 +{claimPopup.packs} Pack{claimPopup.packs > 1 ? 's' : ''}
                  </span>
                )}
                {claimPopup.spins > 0 && (
                  <span className="px-3 py-1 rounded-lg bg-purple-500/20 border border-purple-400 text-purple-200">
                    🎡 +{claimPopup.spins} Spin{claimPopup.spins > 1 ? 's' : ''}
                  </span>
                )}
                <span className="px-3 py-1 rounded-lg bg-lime-500/20 border border-lime-400 text-lime-300">
                  ⭐ +{claimPopup.xp.toLocaleString()} XP
                </span>
              </div>
              {claimPopup.rewardItem && (
                <div className="relative z-10 mx-auto w-fit px-4 py-2 rounded-xl bg-slate-950/80 border-2 border-fuchsia-400 flex items-center gap-2.5 text-left">
                  {claimPopup.rewardItem.kind === 'skin' ? (
                    <SkinThumb skinId={claimPopup.rewardItem.id} size={36} />
                  ) : (
                    <ItemThumb
                      category={claimPopup.rewardItem.kind as OutfitCategory}
                      itemId={claimPopup.rewardItem.id}
                      size={36}
                    />
                  )}
                  <div>
                    <div className="text-xs font-extrabold text-fuchsia-300">BONUS STREAK ITEM!</div>
                    <div className="font-display text-sm font-bold text-white">
                      {claimPopup.rewardItem.name}{' '}
                      <span className="text-[10px] uppercase text-amber-300">({claimPopup.rewardItem.rarity})</span>
                    </div>
                  </div>
                </div>
              )}
              <button
                type="button"
                onClick={() => {
                  sound.click();
                  setClaimPopup(null);
                }}
                className="relative z-10 arcade-btn px-6 py-2 rounded-xl bg-gradient-to-b from-emerald-400 to-green-600 border-2 border-slate-950 text-slate-950 font-display text-sm font-extrabold cursor-pointer"
              >
                Awesome, Continue!
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
