import { useCallback, useEffect, useState } from 'react';
import { Award, Calendar, Check, Database, Flame, RefreshCw, Sparkles, X } from 'lucide-react';
import { STREAK_REWARDS } from '../data/catalog';
import type { OutfitCategory, UserProfile } from '../types/game';
import { apiFetch } from '../utils/api';
import { sound } from '../utils/sound';
import { ItemThumb, SkinThumb } from './CharacterPreview';
import { StreakCelebrationOverlay } from './ParticleEffects';
import { useSpringClose } from '../hooks/useSpringClose';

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
  storageMode: 'postgres' | 'supabase-rest' | 'memory-preview';
  user?: UserProfile;
}

interface DailyCheckInModalProps {
  user: UserProfile;
  token: string;
  onUserUpdate: (u: UserProfile) => void;
  onClose: () => void;
}

export function DailyCheckInModal({ user, token, onUserUpdate, onClose }: DailyCheckInModalProps) {
  const { handleClose, backdropClass, panelClass } = useSpringClose(onClose);
  const [status, setStatus] = useState<StreakStatusResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [claiming, setClaiming] = useState(false);
  const [msg, setMsg] = useState('');
  const [claimPopup, setClaimPopup] = useState<{
    day: number;
    gold: number;
    blue: number;
    packs: number;
    spins: number;
    xp: number;
    label: string;
    rewardItem?: { kind: string; id: string; name: string; rarity: string } | null;
  } | null>(null);

  const loadStreakStatus = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiFetch<StreakStatusResponse>('/api/streak', { token });
      setStatus(res);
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

  async function handleClaimStreak() {
    if (claiming) return;
    setClaiming(true);
    setMsg('');
    try {
      const res = await apiFetch<{
        user: UserProfile;
        reward: { gold: number; blue: number; packs?: number; spins: number; xp: number; label: string };
        day: number;
        rewardItem?: { kind: string; id: string; name: string; rarity: string } | null;
        streak?: Partial<StreakStatusResponse>;
      }>('/api/streak/claim', { method: 'POST', token });

      sound.buy();
      onUserUpdate(res.user);
      if (res.streak) {
        setStatus(prev => ({
          username: user.username,
          currentStreak: res.streak?.currentStreak ?? prev?.currentStreak ?? res.day,
          longestStreak: res.streak?.longestStreak ?? prev?.longestStreak ?? res.day,
          lastLoginDate: res.streak?.lastLoginDate ?? prev?.lastLoginDate ?? new Date().toISOString().slice(0, 10),
          lastClaimDate: res.streak?.lastClaimDate ?? new Date().toISOString().slice(0, 10),
          totalClaims: res.streak?.totalClaims ?? (prev?.totalClaims ?? 0) + 1,
          claimedDays: res.streak?.claimedDays ?? prev?.claimedDays ?? [res.day],
          lastRewardSummary: res.streak?.lastRewardSummary ?? res.reward.label,
          claimedToday: true,
          activeDay: res.day,
          storageMode: res.streak?.storageMode ?? prev?.storageMode ?? 'memory-preview',
        }));
      }
      setClaimPopup({
        day: res.day,
        gold: res.reward.gold,
        blue: res.reward.blue,
        packs: res.reward.packs || 0,
        spins: res.reward.spins || 0,
        xp: res.reward.xp,
        label: res.reward.label,
        rewardItem: res.rewardItem || null,
      });
    } catch (err) {
      setMsg(err instanceof Error ? err.message : 'Already claimed today');
    } finally {
      setClaiming(false);
    }
  }

  const todayKey = new Date().toISOString().slice(0, 10);
  const currentStreak = status?.currentStreak ?? (user.loginStreak || 1);
  const longestStreak = status?.longestStreak ?? currentStreak;
  const totalClaims = status?.totalClaims ?? 0;
  const activeDay = status?.activeDay ?? Math.min(7, Math.max(1, currentStreak));
  const claimedToday = status ? status.claimedToday : user.lastStreakClaimDate === todayKey;
  const cloudBacked = status?.storageMode === 'postgres' || status?.storageMode === 'supabase-rest';

  return (
    <div
      className={`fixed inset-0 z-40 bg-black/65 backdrop-blur-md flex items-center justify-center p-2.5 sm:p-6 ${backdropClass}`}
      onClick={handleClose}
    >
      <div
        className={`w-full max-w-[700px] max-h-[92dvh] flex flex-col rounded-3xl bg-slate-900/95 border border-amber-400/50 text-white shadow-2xl overflow-hidden ${panelClass}`}
        onClick={e => e.stopPropagation()}
      >
        {/* Header */}
        <div className="bg-gradient-to-b from-slate-800 to-slate-900 border-b-2 border-slate-700 px-5 py-3 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <Flame className="w-6 h-6 text-amber-400 fill-orange-500" />
            <div>
              <h2 className="font-display text-xl sm:text-2xl font-bold text-amber-300 leading-tight">
                Daily Check-In — Day {currentStreak}
              </h2>
              <div className="flex items-center gap-2 text-[11px] text-slate-300">
                <span className="inline-flex items-center gap-1">
                  <Database className="w-3 h-3 text-emerald-400" />
                  {cloudBacked ? 'Synced with Supabase user_streaks' : 'Synced with Player Profile'}
                </span>
                <span>·</span>
                <span className="font-num text-amber-200">
                  Balance: 🪙 {user.gold} · 💎 {user.blue}
                </span>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => {
                sound.click();
                void loadStreakStatus();
              }}
              title="Refresh from database"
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
          <div className="rounded-2xl bg-gradient-to-r from-orange-600/35 to-amber-500/25 border-2 border-amber-400 p-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="w-12 h-12 rounded-xl bg-amber-400 text-slate-950 flex items-center justify-center shrink-0">
                <Flame className="w-7 h-7 fill-orange-600" />
              </div>
              <div>
                <div className="font-display text-xl font-bold">
                  {currentStreak} Consecutive Day{currentStreak > 1 ? 's' : ''}!
                </div>
                <div className="text-xs text-slate-300 flex flex-wrap items-center gap-2 mt-0.5">
                  <span className="inline-flex items-center gap-1">
                    <Award className="w-3.5 h-3.5 text-amber-300" /> Best: {longestStreak}d
                  </span>
                  <span>·</span>
                  <span className="inline-flex items-center gap-1">
                    <Calendar className="w-3.5 h-3.5 text-sky-300" /> Claims: {totalClaims}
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
                  : `Check In & Claim Day ${activeDay}`}
            </button>
          </div>

          {/* 7-Day Escalating Reward Cards */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            {STREAK_REWARDS.map(r => {
              const isCurrent = r.day === activeDay;
              const isPassed =
                r.day < activeDay ||
                (isCurrent && claimedToday) ||
                Boolean(status?.claimedDays?.includes(r.day) && r.day <= activeDay);
              const isDay7 = r.day === 7;
              return (
                <div
                  key={r.day}
                  className={`rounded-xl border-2 p-3 flex flex-col justify-between gap-2 transition-all relative overflow-hidden ${
                    isDay7
                      ? 'col-span-2 sm:col-span-2 bg-gradient-to-br from-amber-950/80 via-slate-900 to-yellow-950/60 border-amber-400 shadow-[0_0_20px_rgba(251,191,36,0.35)]'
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
                  <div className="flex items-center justify-between">
                    <span className={`font-display text-sm font-bold ${isDay7 ? 'text-amber-300 flex items-center gap-1.5' : 'text-amber-300'}`}>
                      {isDay7 && <Sparkles className="w-4 h-4 text-amber-300 animate-spin" />}
                      Day {r.day} {isDay7 ? '· 7-Day Finale' : ''}
                    </span>
                    {isPassed ? (
                      <Check className="w-4 h-4 text-emerald-400" />
                    ) : isCurrent ? (
                      <Sparkles className="w-4 h-4 text-amber-300 animate-pulse" />
                    ) : null}
                  </div>
                  <div className={`text-xs font-bold text-white space-y-0.5 ${isDay7 ? 'sm:grid sm:grid-cols-2 sm:gap-1 sm:space-y-0' : ''}`}>
                    <div>🪙 +{r.gold} Gold</div>
                    <div>💎 +{r.blue} Blue</div>
                    {r.packs > 0 && <div>📦 +{r.packs} Pack{r.packs > 1 ? 's' : ''}</div>}
                    {r.spins > 0 && <div>🎡 +{r.spins} Wheel Spin{r.spins > 1 ? 's' : ''}</div>}
                    {r.bonusItem && <div className="text-fuchsia-300 font-extrabold">🎁 +Bonus Item</div>}
                  </div>
                  <div className="text-[10px] font-bold text-lime-400">+{r.xp} XP</div>
                </div>
              );
            })}
          </div>

          {/* GLOWING MILESTONE VAULT (7-DAY & 30-DAY GLOWING CARDS) */}
          <div className="space-y-3 pt-1">
            <div className="flex items-center justify-between text-xs font-extrabold uppercase tracking-widest text-amber-300">
              <span className="flex items-center gap-1.5">
                <Sparkles className="w-4 h-4 text-amber-400" />
                Glowing Streak Milestones
              </span>
              <span className="text-[11px] font-bold text-slate-400 font-num">
                Current Streak: {currentStreak} Days
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {/* 7-DAY GOLDEN MILESTONE */}
              <div className="relative rounded-2xl bg-gradient-to-br from-amber-950/80 via-slate-900 to-yellow-950/60 border-[3px] border-amber-400 p-4 text-left shadow-[0_0_25px_rgba(250,204,21,0.4)] overflow-hidden space-y-2.5">
                <div className="absolute top-0 right-0 w-28 h-28 bg-amber-400/15 rounded-full blur-2xl pointer-events-none" />
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <div className="w-8 h-8 rounded-xl bg-amber-400 text-slate-950 font-black flex items-center justify-center text-sm shadow-md">
                      7d
                    </div>
                    <div>
                      <div className="font-display text-sm font-extrabold text-amber-300 leading-tight">
                        7-DAY CHAMPION REWARD
                      </div>
                      <div className="text-[10px] text-amber-200/80">Weekly Loyalty Crown</div>
                    </div>
                  </div>
                  <span
                    className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold uppercase ${
                      currentStreak >= 7
                        ? 'bg-emerald-500 text-slate-950 shadow-sm'
                        : 'bg-amber-400/20 text-amber-300 border border-amber-400/50'
                    }`}
                  >
                    {currentStreak >= 7 ? 'Unlocked ✓' : `${Math.min(7, currentStreak)}/7 Days`}
                  </span>
                </div>

                {/* Progress bar */}
                <div className="space-y-1">
                  <div className="flex justify-between text-[10px] font-bold text-slate-300">
                    <span>Progress: {Math.min(7, currentStreak)}/7</span>
                    <span>{Math.round((Math.min(7, currentStreak) / 7) * 100)}%</span>
                  </div>
                  <div className="h-2 rounded-full bg-slate-950/80 border border-amber-400/40 overflow-hidden">
                    <div
                      style={{ width: `${(Math.min(7, currentStreak) / 7) * 100}%` }}
                      className="h-full bg-gradient-to-r from-amber-400 to-yellow-300 transition-all duration-500"
                    />
                  </div>
                </div>

                {/* Perks list */}
                <div className="text-[11px] font-bold text-slate-200 space-y-1 bg-slate-950/50 border border-amber-400/30 rounded-xl p-2.5">
                  <div className="flex items-center justify-between">
                    <span className="text-amber-300">🪙 +750 Gold</span>
                    <span className="text-sky-300">💎 +10 Blue Coins</span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-purple-300">🎡 +3 Wheel Spins</span>
                    <span className="text-fuchsia-300">📦 +1 Rare Pack</span>
                  </div>
                  <div className="text-lime-300 text-[10px] pt-0.5">
                    🎁 Guaranteed Bonus Item &amp; +350 XP
                  </div>
                </div>
              </div>

              {/* 30-DAY COSMIC LEGENDARY MILESTONE */}
              <div className="relative rounded-2xl bg-gradient-to-br from-purple-950/80 via-slate-900 to-sky-950/70 border-[3px] border-fuchsia-400 p-4 text-left shadow-[0_0_30px_rgba(168,85,247,0.45)] overflow-hidden space-y-2.5">
                <div className="absolute top-0 right-0 w-32 h-32 bg-fuchsia-500/15 rounded-full blur-2xl pointer-events-none" />
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <div className="w-8 h-8 rounded-xl bg-gradient-to-br from-fuchsia-400 to-purple-600 text-white font-black flex items-center justify-center text-sm shadow-md animate-pulse">
                      30d
                    </div>
                    <div>
                      <div className="font-display text-sm font-extrabold text-fuchsia-300 leading-tight">
                        30-DAY LEGENDARY MILESTONE
                      </div>
                      <div className="text-[10px] text-purple-200/80">Monthly Grand Master Vault</div>
                    </div>
                  </div>
                  <span
                    className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold uppercase ${
                      currentStreak >= 30
                        ? 'bg-fuchsia-400 text-slate-950 shadow-sm'
                        : 'bg-purple-500/20 text-purple-200 border border-purple-400/50'
                    }`}
                  >
                    {currentStreak >= 30 ? 'Unlocked ✓' : `${Math.min(30, currentStreak)}/30 Days`}
                  </span>
                </div>

                {/* Progress bar */}
                <div className="space-y-1">
                  <div className="flex justify-between text-[10px] font-bold text-slate-300">
                    <span>Progress: {Math.min(30, currentStreak)}/30</span>
                    <span>{Math.round((Math.min(30, currentStreak) / 30) * 100)}%</span>
                  </div>
                  <div className="h-2 rounded-full bg-slate-950/80 border border-purple-400/40 overflow-hidden">
                    <div
                      style={{ width: `${(Math.min(30, currentStreak) / 30) * 100}%` }}
                      className="h-full bg-gradient-to-r from-purple-400 via-fuchsia-400 to-sky-400 transition-all duration-500"
                    />
                  </div>
                </div>

                {/* Perks list */}
                <div className="text-[11px] font-bold text-slate-200 space-y-1 bg-slate-950/50 border border-purple-400/30 rounded-xl p-2.5">
                  <div className="flex items-center justify-between">
                    <span className="text-amber-300">🪙 +5,000 Gold</span>
                    <span className="text-sky-300">💎 +150 Blue Coins</span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-purple-300">🎡 +10 Wheel Spins</span>
                    <span className="text-fuchsia-300">📦 +3 Ultra Packs</span>
                  </div>
                  <div className="text-amber-300 text-[10px] pt-0.5">
                    👑 Exclusive Legendary Crown &amp; Wings + 2,500 XP
                  </div>
                </div>
              </div>
            </div>
          </div>

          {status?.lastRewardSummary && !claimPopup && (
            <div className="rounded-xl bg-slate-800/70 border border-slate-700 px-3.5 py-2 text-xs text-slate-300 flex items-center justify-between gap-2">
              <span>Last Applied Reward:</span>
              <span className="font-bold text-amber-300">{status.lastRewardSummary}</span>
            </div>
          )}

          {claimPopup && (
            <div className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-emerald-900/90 via-slate-900 to-amber-900/80 border-[3px] border-amber-400 p-5 text-center shadow-2xl space-y-3 animate-modal-spring-in">
              <StreakCelebrationOverlay active={Boolean(claimPopup)} />
              <div className="relative z-10 text-4xl animate-bounce">🎉</div>
              <h3 className="relative z-10 font-display text-2xl font-extrabold text-amber-300">
                Day {claimPopup.day} Check-In Applied to Balance!
              </h3>
              <div className="relative z-10 flex flex-wrap items-center justify-center gap-2 text-xs sm:text-sm font-num font-extrabold">
                <span className="animate-hud-pill-bounce px-3 py-1 rounded-lg bg-amber-500/20 border border-amber-400 text-amber-300">
                  🪙 +{claimPopup.gold} Gold
                </span>
                <span className="animate-hud-pill-bounce px-3 py-1 rounded-lg bg-sky-500/20 border border-sky-400 text-sky-300">
                  💎 +{claimPopup.blue} Blue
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
                  ⭐ +{claimPopup.xp} XP
                </span>
              </div>
              {claimPopup.rewardItem && (
                <div className="mx-auto w-fit px-4 py-2 rounded-xl bg-slate-950/80 border-2 border-fuchsia-400 flex items-center gap-2.5 text-left">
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
                className="arcade-btn px-6 py-2 rounded-xl bg-gradient-to-b from-emerald-400 to-green-600 border-2 border-slate-950 text-slate-950 font-display text-sm font-extrabold cursor-pointer"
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
