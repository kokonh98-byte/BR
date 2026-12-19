import { useEffect, useState } from 'react';
import {
  ArrowLeftRight,
  Award,
  Check,
  Clock,
  Coins,
  Flame,
  Gift,
  Map as MapIcon,
  Rocket,
  Target,
  Trophy,
  X,
  Zap,
} from 'lucide-react';
import type { DailyQuestMetric, DailyQuestsState, UserProfile } from '../types/game';
import { apiFetch } from '../utils/api';
import { sound } from '../utils/sound';
import { useSpringClose } from '../hooks/useSpringClose';

interface DailyQuestsModalProps {
  token: string;
  user: UserProfile;
  onUserUpdate: (u: UserProfile) => void;
  onClose: () => void;
}

function getMissionIcon(metric: DailyQuestMetric) {
  switch (metric) {
    case 'distance':
      return <Flame className="w-4 h-4 text-orange-400 shrink-0" />;
    case 'mpWins':
      return <Trophy className="w-4 h-4 text-amber-400 shrink-0" />;
    case 'coins':
      return <Coins className="w-4 h-4 text-yellow-400 shrink-0" />;
    case 'powerups':
      return <Zap className="w-4 h-4 text-sky-400 shrink-0" />;
    case 'trades':
      return <ArrowLeftRight className="w-4 h-4 text-emerald-400 shrink-0" />;
    case 'customClears':
      return <MapIcon className="w-4 h-4 text-purple-400 shrink-0" />;
    default:
      return <Rocket className="w-4 h-4 text-lime-400 shrink-0" />;
  }
}

function formatTimeUntilUtcMidnight(): string {
  const now = new Date();
  const next = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1, 0, 0, 0);
  const rem = Math.max(0, next - now.getTime());
  const h = Math.floor(rem / 3600000);
  const m = Math.floor((rem % 3600000) / 60000);
  return `${h}h ${m}m`;
}

export function DailyQuestsModal({ token, user, onUserUpdate, onClose }: DailyQuestsModalProps) {
  const [questsState, setQuestsState] = useState<DailyQuestsState | null>(user.dailyQuests || null);
  const [loading, setLoading] = useState(true);
  const [claimingId, setClaimingId] = useState<string | null>(null);
  const [claimingBonus, setClaimingBonus] = useState(false);
  const [msg, setMsg] = useState('');
  const [resetLabel, setResetLabel] = useState(formatTimeUntilUtcMidnight());
  const { handleClose, backdropClass, panelClass } = useSpringClose(onClose);

  useEffect(() => {
    apiFetch<{ dailyQuests: DailyQuestsState; user: UserProfile }>('/api/quests', { token })
      .then(res => {
        setQuestsState(res.dailyQuests);
        onUserUpdate(res.user);
      })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [token]);

  useEffect(() => {
    const id = window.setInterval(() => setResetLabel(formatTimeUntilUtcMidnight()), 30000);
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

  async function handleClaim(questId: string) {
    setClaimingId(questId);
    try {
      const res = await apiFetch<{ user: UserProfile; dailyQuests?: DailyQuestsState }>('/api/quests/claim', {
        method: 'POST',
        token,
        body: { questId },
      });
      sound.buy();
      setQuestsState(res.user.dailyQuests || res.dailyQuests || null);
      onUserUpdate(res.user);
      setMsg('Mission reward claimed! +25 Crew War pts if in a crew.');
      window.setTimeout(() => setMsg(''), 2800);
    } catch (err) {
      setMsg(err instanceof Error ? err.message : 'Cannot claim yet');
      window.setTimeout(() => setMsg(''), 2500);
    } finally {
      setClaimingId(null);
    }
  }

  async function handleClaimBonus() {
    setClaimingBonus(true);
    try {
      const res = await apiFetch<{
        user: UserProfile;
        reward: { gold: number; blue: number; packName: string };
      }>('/api/quests/bonus', {
        method: 'POST',
        token,
      });
      sound.buy();
      setQuestsState(res.user.dailyQuests);
      onUserUpdate(res.user);
      setMsg(`All-Missions Bonus! +${res.reward.gold} Gold, +${res.reward.blue} TC & ${res.reward.packName}!`);
      window.setTimeout(() => setMsg(''), 4000);
    } catch (err) {
      setMsg(err instanceof Error ? err.message : 'Complete and claim all missions first.');
      window.setTimeout(() => setMsg(''), 2500);
    } finally {
      setClaimingBonus(false);
    }
  }

  const quests = questsState?.quests || [];
  const readyQuests = quests.filter(q => Math.min(q.target, q.progress || 0) >= q.target && !q.claimed);
  const completedCount = quests.filter(q => q.claimed).length;
  const allClaimed = quests.length > 0 && completedCount === quests.length;
  const bonusClaimed = Boolean(questsState?.bonusClaimed);

  async function handleClaimAll() {
    if (readyQuests.length === 0 || claimingId) return;
    setClaimingId('__all__');
    let latestUser: UserProfile | null = null;
    try {
      for (const rq of readyQuests) {
        const res = await apiFetch<{ user: UserProfile; dailyQuests?: DailyQuestsState }>('/api/quests/claim', {
          method: 'POST',
          token,
          body: { questId: rq.id },
        });
        latestUser = res.user;
        setQuestsState(res.user.dailyQuests || res.dailyQuests || null);
      }
      if (latestUser) onUserUpdate(latestUser);
      sound.victory();
      setMsg(`Quick-claimed ${readyQuests.length} mission${readyQuests.length === 1 ? '' : 's'}!`);
      window.setTimeout(() => setMsg(''), 3000);
    } catch (err) {
      setMsg(err instanceof Error ? err.message : 'Unable to claim all missions');
      window.setTimeout(() => setMsg(''), 2500);
    } finally {
      setClaimingId(null);
    }
  }

  return (
    <div
      className={`fixed inset-0 z-50 bg-black/65 backdrop-blur-md flex items-center justify-center p-2.5 sm:p-6 select-none ${backdropClass}`}
      onClick={handleClose}
    >
      <div
        className={`w-full max-w-[680px] max-h-[92dvh] flex flex-col rounded-2xl bg-slate-900 border-[4px] border-emerald-400 text-white shadow-2xl overflow-hidden ${panelClass}`}
        onClick={e => e.stopPropagation()}
      >
        <div className="bg-gradient-to-b from-slate-800 to-slate-900 border-b-2 border-slate-700 px-5 py-3 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <Target className="w-6 h-6 text-emerald-400 shrink-0" />
            <div>
              <h2 className="font-display text-2xl font-bold text-emerald-300 leading-none">
                Daily Missions
              </h2>
              <p className="text-xs text-slate-400 mt-0.5 flex items-center gap-2 flex-wrap">
                <span>Complete daily objectives for Gold, TC &amp; Mystery Pack bonus</span>
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-slate-950 border border-white/10 text-emerald-300 font-num">
                  <Clock className="w-3 h-3" /> Resets in {resetLabel}
                </span>
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {readyQuests.length > 1 && (
              <button
                type="button"
                disabled={Boolean(claimingId)}
                onClick={handleClaimAll}
                className="arcade-btn px-3 py-1.5 rounded-xl bg-gradient-to-r from-emerald-400 to-lime-400 text-slate-950 font-display text-xs font-extrabold shadow-lg cursor-pointer disabled:opacity-60"
              >
                {claimingId === '__all__' ? 'Claiming...' : `Claim All (${readyQuests.length})`}
              </button>
            )}
            <button
              onClick={() => {
                sound.click();
                handleClose();
              }}
              className="arcade-btn w-8 h-8 rounded-full bg-red-600 border-2 border-slate-950 text-white flex items-center justify-center cursor-pointer shrink-0"
            >
              <X className="w-4 h-4 stroke-[3]" />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-3 game-scroll">
          {msg && (
            <div className="px-4 py-2 rounded-xl bg-emerald-500/20 border border-emerald-400 text-emerald-300 text-xs font-bold text-center">
              {msg}
            </div>
          )}

          {loading && quests.length === 0 ? (
            <div className="py-12 text-center text-slate-400 font-display text-lg">
              Loading today&apos;s missions...
            </div>
          ) : (
            <>
              {quests.map(q => {
                const progress = Math.min(q.target, q.progress || 0);
                const pct = Math.round((progress / q.target) * 100);
                const ready = progress >= q.target && !q.claimed;

                return (
                  <div
                    key={q.id}
                    className={`rounded-xl border-2 p-3.5 sm:p-4 space-y-2.5 ${
                      q.claimed
                        ? 'bg-emerald-950/35 border-emerald-600/40 opacity-80'
                        : ready
                          ? 'bg-emerald-950/60 border-emerald-400 shadow-[0_0_15px_rgba(16,185,129,0.2)]'
                          : 'bg-slate-800 border-slate-700'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="font-display text-base sm:text-lg font-bold flex items-center gap-2 min-w-0">
                        {getMissionIcon(q.metric)}
                        <span className="truncate">{q.title}</span>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        {ready && (
                          <button
                            type="button"
                            disabled={claimingId === q.id || claimingId === '__all__'}
                            onClick={() => handleClaim(q.id)}
                            className="arcade-btn inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-gradient-to-r from-amber-400 via-yellow-300 to-emerald-400 text-slate-950 font-display text-[11px] font-black shadow-[0_0_12px_rgba(251,191,36,0.45)] animate-pulse cursor-pointer disabled:opacity-60"
                          >
                            <Zap className="w-3 h-3 fill-slate-950" />
                            <span>{claimingId === q.id ? '...' : 'Quick Claim'}</span>
                          </button>
                        )}
                        <span className="font-num text-xs font-extrabold text-slate-200 px-2.5 py-0.5 rounded-lg bg-slate-950 border border-slate-700 shrink-0">
                          {progress.toLocaleString()} / {q.target.toLocaleString()}
                        </span>
                      </div>
                    </div>

                    <div className="w-full h-3 bg-slate-950 rounded-full overflow-hidden border border-slate-700">
                      <div
                        className="h-full bg-gradient-to-r from-emerald-400 to-lime-400 transition-all"
                        style={{ width: `${pct}%` }}
                      />
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-bold">
                      <span className="font-num text-amber-300">
                        Reward: +{q.rewardGold} 🪙 · +{q.rewardBlue} 💎 TC · +{q.rewardXp} XP
                      </span>
                      <button
                        disabled={!ready || claimingId === q.id}
                        onClick={() => handleClaim(q.id)}
                        className={`arcade-btn px-4 py-1.5 rounded-lg font-display text-sm font-bold cursor-pointer ${
                          q.claimed
                            ? 'bg-slate-700 text-slate-300 cursor-default'
                            : ready
                              ? 'bg-emerald-500 hover:bg-emerald-400 text-slate-950'
                              : 'bg-slate-700 text-slate-400 opacity-60 cursor-not-allowed'
                        }`}
                      >
                        {q.claimed ? (
                          <span className="inline-flex items-center gap-1">
                            <Check className="w-3.5 h-3.5" /> Claimed
                          </span>
                        ) : ready ? (
                          claimingId === q.id ? 'Claiming...' : 'Claim Reward'
                        ) : (
                          `${pct}% Done`
                        )}
                      </button>
                    </div>
                  </div>
                );
              })}

              {/* ALL-MISSIONS DAILY BONUS CHEST */}
              <div
                className={`rounded-2xl border-2 p-4 flex flex-wrap items-center justify-between gap-3 ${
                  bonusClaimed
                    ? 'bg-slate-800/60 border-slate-700 opacity-75'
                    : allClaimed
                      ? 'bg-gradient-to-r from-amber-500/20 via-yellow-500/15 to-emerald-500/20 border-amber-400 shadow-[0_0_22px_rgba(251,191,36,0.25)]'
                      : 'bg-slate-950/70 border-slate-700'
                }`}
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-11 h-11 rounded-xl bg-amber-400/20 border border-amber-400/40 flex items-center justify-center shrink-0">
                    <Gift className="w-6 h-6 text-amber-300" />
                  </div>
                  <div className="min-w-0">
                    <div className="font-display text-base font-bold text-amber-300 flex items-center gap-1.5">
                      <Award className="w-4 h-4 shrink-0" />
                      <span>Daily Grand Chest ({completedCount}/{quests.length})</span>
                    </div>
                    <div className="text-xs text-slate-300 font-num">
                      +250 🪙 · +3 💎 TC · +1 Normal Mystery Pack · +100 XP
                    </div>
                  </div>
                </div>
                <button
                  disabled={!allClaimed || bonusClaimed || claimingBonus}
                  onClick={handleClaimBonus}
                  className={`arcade-btn px-4 py-2 rounded-xl font-display text-sm font-bold cursor-pointer ${
                    bonusClaimed
                      ? 'bg-slate-700 text-slate-300 cursor-default'
                      : allClaimed
                        ? 'bg-gradient-to-r from-amber-400 to-yellow-300 text-slate-950'
                        : 'bg-slate-800 text-slate-400 opacity-60 cursor-not-allowed'
                  }`}
                >
                  {bonusClaimed ? 'Chest Claimed' : claimingBonus ? 'Opening...' : allClaimed ? 'Open Grand Chest!' : 'Finish All Missions'}
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
