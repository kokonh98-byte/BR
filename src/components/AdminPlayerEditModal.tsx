import React, { useState } from 'react';
import type { UserProfile, UserRank } from '../types/game';
import { ALL_USER_RANKS } from '../types/game';
import { apiFetch } from '../utils/api';
import { sound } from '../utils/sound';

interface Props {
  player: UserProfile;
  adminToken: string;
  onClose: () => void;
  onSaved: (updatedUser: UserProfile) => void;
}

export const AdminPlayerEditModal: React.FC<Props> = ({ player, adminToken, onClose, onSaved }) => {
  const [username, setUsername] = useState(player.username);
  const [email, setEmail] = useState(player.email || '');
  const [newPassword, setNewPassword] = useState('');
  const [rank, setRank] = useState<UserRank>(player.rank);
  const [gold, setGold] = useState(player.gold);
  const [blue, setBlue] = useState(player.blue);
  const [bankGold, setBankGold] = useState(player.bankGold || 0);
  const [bankBlue, setBankBlue] = useState(player.bankBlue || 0);
  const [level, setLevel] = useState(player.level);
  const [xp, setXp] = useState(player.xp);
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setErrorMsg(null);
    sound.click();

    try {
      const res = await apiFetch<{ success: boolean; user: UserProfile; error?: string }>(
        `/api/admin/players/${encodeURIComponent(player.username)}/update`,
        {
          method: 'POST',
          token: adminToken,
          body: JSON.stringify({
            username: username.trim(),
            email: email.trim(),
            newPassword: newPassword.trim() ? newPassword.trim() : undefined,
            rank,
            gold: Math.max(0, Number(gold) || 0),
            blue: Math.max(0, Number(blue) || 0),
            bankGold: Math.max(0, Number(bankGold) || 0),
            bankBlue: Math.max(0, Number(bankBlue) || 0),
            level: Math.max(1, Number(level) || 1),
            xp: Math.max(0, Number(xp) || 0),
          }),
        }
      );
      setBusy(false);
      if (res.error) {
        setErrorMsg(res.error);
      } else if (res.user) {
        sound.tradeComplete();
        onSaved(res.user);
        onClose();
      }
    } catch (err) {
      setBusy(false);
      setErrorMsg(err instanceof Error ? err.message : 'Failed to update player profile');
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4">
      <div className="w-full max-w-lg rounded-3xl bg-slate-950 border-2 border-amber-400/60 p-6 shadow-2xl text-white relative animate-in fade-in zoom-in duration-200">
        <button
          onClick={onClose}
          className="absolute top-4 right-4 w-9 h-9 rounded-full bg-slate-800 hover:bg-slate-700 flex items-center justify-center text-slate-300 font-bold cursor-pointer"
        >
          ✕
        </button>

        <div className="mb-5">
          <div className="inline-block px-3 py-1 rounded-full bg-amber-500/20 border border-amber-400 text-amber-300 font-bold text-xs uppercase tracking-wider mb-1">
            🛠️ Admin Player Editor
          </div>
          <h2 className="text-2xl font-black font-display text-amber-300">Edit Player: {player.username}</h2>
          <p className="text-xs text-slate-400 mt-0.5">Full profile control: modify credentials, ranks, wallets, vault balances, and stats.</p>
        </div>

        {errorMsg && (
          <div className="mb-4 p-3 rounded-xl bg-red-500/20 border border-red-400 text-xs font-bold text-red-200 text-center">
            {errorMsg}
          </div>
        )}

        <form onSubmit={handleSave} className="space-y-4 max-h-[60vh] overflow-y-auto pr-1">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-bold text-slate-300 mb-1">Username</label>
              <input
                type="text"
                value={username}
                onChange={e => setUsername(e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-slate-900 border border-slate-700 text-xs font-bold text-white"
                required
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-slate-300 mb-1">Email</label>
              <input
                type="email"
                value={email}
                onChange={e => setEmail(e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-slate-900 border border-slate-700 text-xs font-bold text-white"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-bold text-slate-300 mb-1">New Password / PIN (optional)</label>
              <input
                type="password"
                placeholder="Leave blank to keep current"
                value={newPassword}
                onChange={e => setNewPassword(e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-slate-900 border border-slate-700 text-xs font-bold text-white"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-slate-300 mb-1">Account Rank</label>
              <select
                value={rank}
                onChange={e => setRank(e.target.value as UserRank)}
                className="w-full px-3 py-2 rounded-xl bg-slate-900 border border-slate-700 text-xs font-bold text-amber-300"
              >
                {ALL_USER_RANKS.map(r => (
                  <option key={r.value} value={r.value}>
                    {r.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-bold text-amber-300 mb-1">Wallet Gold (🪙)</label>
              <input
                type="number"
                value={gold}
                onChange={e => setGold(Number(e.target.value))}
                className="w-full px-3 py-2 rounded-xl bg-slate-900 border border-amber-400/40 font-num text-xs font-bold text-amber-300"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-sky-300 mb-1">Wallet Blue Diamonds (💎)</label>
              <input
                type="number"
                value={blue}
                onChange={e => setBlue(Number(e.target.value))}
                className="w-full px-3 py-2 rounded-xl bg-slate-900 border border-sky-400/40 font-num text-xs font-bold text-sky-300"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-bold text-amber-300 mb-1">Bank Vault Gold (🪙)</label>
              <input
                type="number"
                value={bankGold}
                onChange={e => setBankGold(Number(e.target.value))}
                className="w-full px-3 py-2 rounded-xl bg-slate-900 border border-amber-400/40 font-num text-xs font-bold text-amber-300"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-sky-300 mb-1">Bank Vault Blue (💎)</label>
              <input
                type="number"
                value={bankBlue}
                onChange={e => setBankBlue(Number(e.target.value))}
                className="w-full px-3 py-2 rounded-xl bg-slate-900 border border-sky-400/40 font-num text-xs font-bold text-sky-300"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-bold text-slate-300 mb-1">Level</label>
              <input
                type="number"
                min={1}
                value={level}
                onChange={e => setLevel(Number(e.target.value))}
                className="w-full px-3 py-2 rounded-xl bg-slate-900 border border-slate-700 font-num text-xs font-bold text-white"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-slate-300 mb-1">XP</label>
              <input
                type="number"
                min={0}
                value={xp}
                onChange={e => setXp(Number(e.target.value))}
                className="w-full px-3 py-2 rounded-xl bg-slate-900 border border-slate-700 font-num text-xs font-bold text-white"
              />
            </div>
          </div>

          <div className="flex gap-3 pt-3 border-t border-slate-800">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 font-display text-xs font-bold text-slate-300 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={busy}
              className="flex-1 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 font-display text-xs font-black text-slate-950 shadow cursor-pointer disabled:opacity-50"
            >
              {busy ? 'Saving...' : 'Save Player Profile'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
