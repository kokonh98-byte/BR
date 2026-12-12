import { useEffect, useState } from 'react';
import { Check, Flame, Target, X } from 'lucide-react';
import type { DailyQuestsState, UserProfile } from '../types/game';
import { apiFetch } from '../utils/api';
import { sound } from '../utils/sound';

interface DailyQuestsModalProps {
  token: string;
  user: UserProfile;
  onUserUpdate: (u: UserProfile) => void;
  onClose: () => void;
}

export function DailyQuestsModal({ token, user, onUserUpdate, onClose }: DailyQuestsModalProps) {
  const [questsState, setQuestsState] = useState<DailyQuestsState | null>(user.dailyQuests || null);
  const [loading, setLoading] = useState(true);
  const [claimingId, setClaimingId] = useState<string | null>(null);
  const [msg, setMsg] = useState('');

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
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        sound.click();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  async function handleClaim(questId: string) {
    setClaimingId(questId);
    try {
      const res = await apiFetch<{ user: UserProfile; dailyQuests: DailyQuestsState }>('/api/quests/claim', {
        method: 'POST',
        token,
        body: { questId },
      });
      sound.buy();
      setQuestsState(res.dailyQuests);
      onUserUpdate(res.user);
      setMsg('Quest reward claimed!');
      window.setTimeout(() => setMsg(''), 2500);
    } catch (err) {
      setMsg(err instanceof Error ? err.message : 'Cannot claim yet');
      window.setTimeout(() => setMsg(''), 2500);
    } finally {
      setClaimingId(null);
    }
  }

  const quests = questsState?.quests || [];

  return (
    <div className="fixed inset-0 z-50 bg-black/65 backdrop-blur-md flex items-center justify-center p-2.5 sm:p-6 select-none">
      <div className="w-full max-w-[660px] max-h-[92dvh] flex flex-col rounded-2xl bg-slate-900 border-[4px] border-emerald-400 text-white shadow-2xl overflow-hidden">
        <div className="bg-gradient-to-b from-slate-800 to-slate-900 border-b-2 border-slate-700 px-5 py-3 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <Target className="w-6 h-6 text-emerald-400" />
            <div>
              <h2 className="font-display text-2xl font-bold text-emerald-300 leading-none">
                Daily Quests
              </h2>
              <p className="text-xs text-slate-400 mt-0.5">
                3 random tasks assigned daily ({questsState?.dateKey || 'Today'}) · Complete them for Coins &amp; XP!
              </p>
            </div>
          </div>
          <button
            onClick={() => {
              sound.click();
              onClose();
            }}
            className="arcade-btn w-8 h-8 rounded-full bg-red-600 border-2 border-slate-950 text-white flex items-center justify-center cursor-pointer"
          >
            <X className="w-4 h-4 stroke-[3]" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-3 game-scroll">
          {msg && (
            <div className="px-4 py-2 rounded-xl bg-emerald-500/20 border border-emerald-400 text-emerald-300 text-xs font-bold text-center">
              {msg}
            </div>
          )}

          {loading && quests.length === 0 ? (
            <div className="py-12 text-center text-slate-400 font-display text-lg">
              Loading today&apos;s quests...
            </div>
          ) : (
            quests.map(q => {
              const progress = Math.min(q.target, q.progress || 0);
              const pct = Math.round((progress / q.target) * 100);
              const ready = progress >= q.target && !q.claimed;

              return (
                <div
                  key={q.id}
                  className={`rounded-xl border-2 p-4 space-y-2.5 ${
                    q.claimed
                      ? 'bg-emerald-950/35 border-emerald-600/40 opacity-80'
                      : ready
                        ? 'bg-emerald-950/60 border-emerald-400 shadow-[0_0_15px_rgba(16,185,129,0.2)]'
                        : 'bg-slate-800 border-slate-700'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="font-display text-base sm:text-lg font-bold flex items-center gap-2">
                      <Flame className="w-4 h-4 text-amber-400 shrink-0" />
                      <span>{q.title}</span>
                    </div>
                    <span className="font-num text-xs font-extrabold text-slate-200 px-2.5 py-0.5 rounded-lg bg-slate-950 border border-slate-700 shrink-0">
                      {progress} / {q.target}
                    </span>
                  </div>

                  <div className="w-full h-3 bg-slate-950 rounded-full overflow-hidden border border-slate-700">
                    <div
                      className="h-full bg-gradient-to-r from-emerald-400 to-lime-400 transition-all"
                      style={{ width: `${pct}%` }}
                    />
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-bold">
                    <span className="font-num text-amber-300">
                      Reward: +{q.rewardGold} 🪙 · +{q.rewardBlue} 💎 · +{q.rewardXp} XP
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
                        'In Progress'
                      )}
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
