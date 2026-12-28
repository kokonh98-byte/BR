import { useCallback, useEffect, useState } from 'react';
import { Gift, RefreshCw, ShieldAlert, ShieldCheck, Users } from 'lucide-react';
import { DOGS, getEffectiveBgs, getEffectiveItems, getEffectiveSkins } from '../data/catalog';
import type { OutfitCategory, ReferralAdminPayload, ReferralConfig, ReferralRewardType } from '../types/game';
import { apiFetch } from '../utils/api';

interface ReferralsAdminTabProps {
  token: string;
  flash: (msg: string) => void;
}

const ITEM_CATEGORIES: Array<{ value: NonNullable<ReferralConfig['rewardItemCategory']>; label: string }> = [
  { value: 'head', label: 'Head' },
  { value: 'eyes', label: 'Eyes' },
  { value: 'mouth', label: 'Mouth' },
  { value: 'neck', label: 'Neck' },
  { value: 'hands', label: 'Hands' },
  { value: 'shoes', label: 'Shoes' },
  { value: 'wings', label: 'Wings' },
  { value: 'skin', label: 'Skin' },
  { value: 'bg', label: 'Background' },
  { value: 'dog', label: 'Pet' },
];

export function ReferralsAdminTab({ token, flash }: ReferralsAdminTabProps) {
  const [data, setData] = useState<ReferralAdminPayload | null>(null);
  const [draft, setDraft] = useState<ReferralConfig>({
    enabled: true,
    rewardType: 'gold',
    rewardAmount: 250,
    inviterBonusAmount: 250,
    rewardItemCategory: 'head',
    rewardItemId: '',
    preventSameIp: true,
  });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiFetch<ReferralAdminPayload>('/api/admin/referrals', { token });
      setData(res);
      setDraft(res.config);
    } catch (err) {
      flash(err instanceof Error ? err.message : 'Failed to load referrals');
    } finally {
      setLoading(false);
    }
  }, [token, flash]);

  useEffect(() => {
    void load();
  }, [load]);

  async function saveConfig() {
    setSaving(true);
    try {
      const res = await apiFetch<ReferralAdminPayload>('/api/admin/referrals/config', {
        method: 'PUT',
        token,
        body: draft,
      });
      setData(res);
      setDraft(res.config);
      flash('Referral settings saved!');
    } catch (err) {
      flash(err instanceof Error ? err.message : 'Failed to save referral settings');
    } finally {
      setSaving(false);
    }
  }

  const itemChoices = (() => {
    const cat = draft.rewardItemCategory || 'head';
    if (cat === 'skin') return getEffectiveSkins().map(s => ({ id: s.id, name: s.name }));
    if (cat === 'bg') return getEffectiveBgs().map(b => ({ id: b.id, name: b.name }));
    if (cat === 'dog') return DOGS.filter(d => d.id !== 'none').map(d => ({ id: d.id, name: d.name }));
    return (getEffectiveItems()[cat as OutfitCategory] || []).map(it => ({ id: it.id, name: it.name }));
  })();

  return (
    <div className="space-y-4">
      {/* Stats Row */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="bg-white/15 backdrop-blur-sm border border-white/25 rounded-2xl p-4 flex items-center gap-3">
          <Gift className="w-8 h-8 text-emerald-300 shrink-0" />
          <div>
            <div className="text-xs text-white/75 font-bold">Rewarded Invites</div>
            <div className="font-num text-2xl font-extrabold text-emerald-300">
              {data?.stats.totalRewarded ?? 0}
            </div>
          </div>
        </div>
        <div className="bg-white/15 backdrop-blur-sm border border-white/25 rounded-2xl p-4 flex items-center gap-3">
          <Users className="w-8 h-8 text-sky-300 shrink-0" />
          <div>
            <div className="text-xs text-white/75 font-bold">Active Referrers</div>
            <div className="font-num text-2xl font-extrabold text-sky-300">
              {data?.stats.uniqueReferrers ?? 0}
            </div>
          </div>
        </div>
        <div className="bg-white/15 backdrop-blur-sm border border-white/25 rounded-2xl p-4 flex items-center gap-3">
          <ShieldAlert className="w-8 h-8 text-amber-300 shrink-0" />
          <div>
            <div className="text-xs text-white/75 font-bold">Blocked Attempts</div>
            <div className="font-num text-2xl font-extrabold text-amber-300">
              {data?.stats.totalBlocked ?? 0}
            </div>
          </div>
        </div>
      </div>

      {/* Config Panel */}
      <div className="bg-white/15 backdrop-blur-sm border border-white/25 rounded-2xl p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="font-display text-lg font-bold text-amber-300">
              Friend Invite &amp; Referral Controls
            </h3>
            <p className="text-xs text-white/75">
              Invite link base: <span className="font-mono text-sky-200">https://kokonh98-byte.github.io/BR/?ref=CODE</span>
            </p>
          </div>
          <button
            type="button"
            onClick={() => void load()}
            className="px-3 py-1.5 rounded-xl bg-black/30 hover:bg-black/45 border border-white/20 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <label className="flex items-center justify-between gap-3 rounded-xl bg-black/25 border border-white/15 p-3 cursor-pointer">
            <div>
              <div className="font-bold text-sm text-white">Enable Referral Program</div>
              <div className="text-[11px] text-white/70">Allow new players to redeem invite codes on signup</div>
            </div>
            <input
              type="checkbox"
              checked={draft.enabled}
              onChange={e => setDraft(d => ({ ...d, enabled: e.target.checked }))}
              className="w-5 h-5 accent-emerald-400 cursor-pointer"
            />
          </label>

          <label className="flex items-center justify-between gap-3 rounded-xl bg-black/25 border border-white/15 p-3 cursor-pointer">
            <div>
              <div className="font-bold text-sm text-white flex items-center gap-1.5">
                <ShieldCheck className="w-4 h-4 text-emerald-300" />
                Block Same-IP Referrals
              </div>
              <div className="text-[11px] text-white/70">Anti-abuse check against duplicate IP farming</div>
            </div>
            <input
              type="checkbox"
              checked={draft.preventSameIp}
              onChange={e => setDraft(d => ({ ...d, preventSameIp: e.target.checked }))}
              className="w-5 h-5 accent-emerald-400 cursor-pointer"
            />
          </label>

          <div>
            <label className="block text-xs font-bold text-white/85 mb-1">Reward Type</label>
            <select
              value={draft.rewardType}
              onChange={e => setDraft(d => ({ ...d, rewardType: e.target.value as ReferralRewardType }))}
              className="w-full px-3 py-2 rounded-xl bg-slate-900 border border-white/25 text-sm text-white"
            >
              <option value="gold">Coins (Gold)</option>
              <option value="blue">TC (Diamonds)</option>
              <option value="item">Catalog Item</option>
            </select>
          </div>

          {draft.rewardType === 'item' ? (
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-xs font-bold text-white/85 mb-1">Item Category</label>
                <select
                  value={draft.rewardItemCategory || 'head'}
                  onChange={e =>
                    setDraft(d => ({
                      ...d,
                      rewardItemCategory: e.target.value as ReferralConfig['rewardItemCategory'],
                      rewardItemId: '',
                    }))
                  }
                  className="w-full px-2.5 py-2 rounded-xl bg-slate-900 border border-white/25 text-sm text-white"
                >
                  {ITEM_CATEGORIES.map(c => (
                    <option key={c.value} value={c.value}>
                      {c.label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-bold text-white/85 mb-1">Item</label>
                <select
                  value={draft.rewardItemId || ''}
                  onChange={e => setDraft(d => ({ ...d, rewardItemId: e.target.value }))}
                  className="w-full px-2.5 py-2 rounded-xl bg-slate-900 border border-white/25 text-sm text-white"
                >
                  <option value="">Select item...</option>
                  {itemChoices.map(it => (
                    <option key={it.id} value={it.id}>
                      {it.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-xs font-bold text-white/85 mb-1">
                  New Player Reward ({draft.rewardType === 'blue' ? 'TC' : 'Coins'})
                </label>
                <input
                  type="number"
                  min={0}
                  max={1000000}
                  value={draft.rewardAmount}
                  onChange={e => setDraft(d => ({ ...d, rewardAmount: Math.max(0, Number(e.target.value) || 0) }))}
                  className="w-full px-3 py-2 rounded-xl bg-slate-900 border border-white/25 text-sm text-white font-num"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-white/85 mb-1">
                  Inviter Bonus ({draft.rewardType === 'blue' ? 'TC' : 'Coins'})
                </label>
                <input
                  type="number"
                  min={0}
                  max={1000000}
                  value={draft.inviterBonusAmount}
                  onChange={e =>
                    setDraft(d => ({ ...d, inviterBonusAmount: Math.max(0, Number(e.target.value) || 0) }))
                  }
                  className="w-full px-3 py-2 rounded-xl bg-slate-900 border border-white/25 text-sm text-white font-num"
                />
              </div>
            </div>
          )}
        </div>

        <button
          type="button"
          disabled={saving}
          onClick={() => void saveConfig()}
          className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-emerald-400 to-teal-500 text-slate-950 font-display font-extrabold text-sm cursor-pointer shadow disabled:opacity-50"
        >
          {saving ? 'Saving...' : 'Save Referral Settings'}
        </button>
      </div>

      {/* Activity Log */}
      <div className="bg-white/15 backdrop-blur-sm border border-white/25 rounded-2xl p-4 sm:p-5 space-y-3">
        <h3 className="font-display text-lg font-bold text-sky-200">
          Referral Activity Log ({data?.logs.length ?? 0})
        </h3>
        {!data || data.logs.length === 0 ? (
          <p className="text-xs text-white/70 py-4 text-center">No referral activity logged yet.</p>
        ) : (
          <div className="overflow-x-auto max-h-96 overflow-y-auto game-scroll">
            <table className="w-full text-xs text-left border-collapse">
              <thead className="sticky top-0 bg-slate-950/90 text-white/80">
                <tr>
                  <th className="px-3 py-2">Time</th>
                  <th className="px-3 py-2">Status</th>
                  <th className="px-3 py-2">Referrer</th>
                  <th className="px-3 py-2">Referred</th>
                  <th className="px-3 py-2">Code</th>
                  <th className="px-3 py-2">Reward / Reason</th>
                  <th className="px-3 py-2">IP</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/10">
                {data.logs.map(log => (
                  <tr key={log.id} className="hover:bg-white/5">
                    <td className="px-3 py-2 font-num whitespace-nowrap text-white/75">
                      {new Date(log.ts).toLocaleString()}
                    </td>
                    <td className="px-3 py-2">
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold ${
                          log.status === 'rewarded'
                            ? 'bg-emerald-500/25 text-emerald-200 border border-emerald-400/50'
                            : 'bg-rose-500/25 text-rose-200 border border-rose-400/50'
                        }`}
                      >
                        {log.status.toUpperCase()}
                      </span>
                    </td>
                    <td className="px-3 py-2 font-bold text-amber-200">{log.referrerUsername}</td>
                    <td className="px-3 py-2 font-bold text-white">{log.referredUsername}</td>
                    <td className="px-3 py-2 font-mono text-sky-200">{log.referralCode}</td>
                    <td className="px-3 py-2 text-white/90">
                      {log.status === 'rewarded' ? log.rewardSummary : log.reason || 'Blocked'}
                    </td>
                    <td className="px-3 py-2 font-mono text-white/60">{log.clientIp || '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
