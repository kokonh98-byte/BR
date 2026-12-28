import { useMemo, useState } from 'react';
import {
  PUBLIC_APP_URL,
  getItemCount,
  getUserOwnedTradeableItems,
} from '../data/catalog';
import type {
  TradeItemRef,
  UserProfile,
  WagerChallenge,
  WagerChallengeTargetType,
} from '../types/game';
import { apiFetch } from '../utils/api';
import { ItemVisualTile } from './ItemVisualTile';

interface ChallengePlayerModalProps {
  user: UserProfile;
  token: string;
  defaultTargetType?: WagerChallengeTargetType;
  defaultScore: number;
  defaultBoxJumps: number;
  onlinePlayers: string[];
  onChallengeCreated: (challenge: WagerChallenge, updatedUser?: UserProfile) => void;
  onClose: () => void;
}

export function ChallengePlayerModal({
  user,
  token,
  defaultTargetType = 'score',
  defaultScore,
  defaultBoxJumps,
  onlinePlayers,
  onChallengeCreated,
  onClose,
}: ChallengePlayerModalProps) {
  const [targetType, setTargetType] = useState<WagerChallengeTargetType>(defaultTargetType);
  const [targetValue, setTargetValue] = useState<number>(
    Math.max(
      1,
      Math.floor(defaultTargetType === 'boxjumps' ? defaultBoxJumps || 5 : defaultScore || 100),
    ),
  );
  const [opponent, setOpponent] = useState<string>('');
  const [searchTerm, setSearchTerm] = useState<string>('');
  const [selectedItem, setSelectedItem] = useState<TradeItemRef | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [createdChallenge, setCreatedChallenge] = useState<WagerChallenge | null>(null);
  const [copied, setCopied] = useState(false);

  const tradeableItems = useMemo(() => {
    const list = getUserOwnedTradeableItems(user);
    return list.filter(item => getItemCount(user, item.kind, item.id) > 0);
  }, [user]);

  const candidates = useMemo(() => {
    const myKey = user.username.toLowerCase();
    const map = new Map<string, { username: string; isOnline: boolean; isFriend: boolean }>();
    for (const f of user.friends || []) {
      const k = f.toLowerCase();
      if (k === myKey) continue;
      map.set(k, { username: f, isOnline: false, isFriend: true });
    }
    for (const o of onlinePlayers || []) {
      const k = o.toLowerCase();
      if (k === myKey) continue;
      const existing = map.get(k);
      map.set(k, { username: o, isOnline: true, isFriend: Boolean(existing?.isFriend) });
    }
    const q = searchTerm.trim().toLowerCase();
    return Array.from(map.values())
      .filter(c => !q || c.username.toLowerCase().includes(q))
      .sort((a, b) => Number(b.isOnline) - Number(a.isOnline) || Number(b.isFriend) - Number(a.isFriend));
  }, [user.friends, user.username, onlinePlayers, searchTerm]);

  const handleTargetSwitch = (next: WagerChallengeTargetType) => {
    setTargetType(next);
    setTargetValue(Math.max(1, Math.floor(next === 'boxjumps' ? defaultBoxJumps || 5 : defaultScore || 100)));
  };

  const handleSubmit = async () => {
    const opp = opponent.trim();
    if (!opp) {
      setError('Select or enter an opponent username.');
      return;
    }
    if (!selectedItem) {
      setError('Pick an item from your inventory to wager.');
      return;
    }
    if (!Number.isFinite(targetValue) || targetValue <= 0) {
      setError('Enter a valid target score or box jump count.');
      return;
    }
    setSubmitting(true);
    setError('');
    try {
      const res = await apiFetch<{ challenge: WagerChallenge; creatorUser?: UserProfile }>(
        '/api/challenges/create',
        {
          method: 'POST',
          token,
          body: {
            opponentUsername: opp,
            targetType,
            targetValue: Math.floor(targetValue),
            itemRef: selectedItem,
          },
        },
      );
      setCreatedChallenge(res.challenge);
      onChallengeCreated(res.challenge, res.creatorUser);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to create challenge');
    } finally {
      setSubmitting(false);
    }
  };

  const shareUrl = createdChallenge
    ? `${PUBLIC_APP_URL}?challenge=${encodeURIComponent(createdChallenge.code)}`
    : '';

  const copyShareUrl = () => {
    if (!shareUrl) return;
    void navigator.clipboard?.writeText(shareUrl);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1800);
  };

  return (
    <div className="fixed inset-0 z-[120] flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
      <div className="w-full max-w-xl max-h-[90vh] overflow-y-auto rounded-3xl border border-amber-400/35 bg-slate-950/95 p-5 text-white shadow-[0_24px_80px_rgba(0,0,0,0.8)]">
        <div className="flex items-start justify-between gap-3 mb-4">
          <div>
            <h2 className="text-xl font-black text-amber-300">⚔️ Challenge a Player</h2>
            <p className="text-xs text-slate-300">
              Lock an item in secure escrow — if they beat your target, they win it!
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-white/15 bg-white/5 px-3 py-1.5 text-xs font-bold text-slate-200 hover:bg-white/15"
          >
            ✕
          </button>
        </div>

        {createdChallenge ? (
          <div className="space-y-4">
            <div className="rounded-2xl border border-emerald-400/35 bg-emerald-500/10 p-4 text-center">
              <div className="text-3xl mb-2">🔥</div>
              <div className="text-lg font-black text-emerald-300">Challenge Sent!</div>
              <p className="mt-1 text-xs text-slate-200">
                <b>{createdChallenge.opponentUsername}</b> must beat{' '}
                <b>
                  {createdChallenge.targetValue.toLocaleString()}{' '}
                  {createdChallenge.targetType === 'boxjumps' ? 'Box Jumps' : 'Score'}
                </b>{' '}
                to win your <b>{createdChallenge.itemName}</b>.
              </p>
              <div className="mt-3 inline-flex items-center gap-2 rounded-xl border border-white/15 bg-slate-900 px-3 py-1.5 font-mono text-sm font-black tracking-wider text-amber-300">
                CODE: {createdChallenge.code}
              </div>
            </div>

            <div className="rounded-2xl border border-white/10 bg-slate-900/80 p-3">
              <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-1.5">
                Shareable Challenge Link
              </div>
              <div className="flex items-center gap-2">
                <input
                  readOnly
                  value={shareUrl}
                  className="flex-1 rounded-xl border border-white/15 bg-slate-950 px-3 py-2 text-xs text-sky-200 outline-none"
                />
                <button
                  type="button"
                  onClick={copyShareUrl}
                  className="rounded-xl bg-sky-500 px-3 py-2 text-xs font-black text-slate-950 hover:bg-sky-400"
                >
                  {copied ? 'Copied!' : 'Copy'}
                </button>
              </div>
            </div>

            <button
              type="button"
              onClick={onClose}
              className="w-full rounded-2xl bg-amber-400 py-3 text-sm font-black text-slate-950 hover:bg-amber-300"
            >
              Done
            </button>
          </div>
        ) : (
          <div className="space-y-4">
            {/* Target Mode */}
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => handleTargetSwitch('score')}
                className={`rounded-2xl border px-3 py-2.5 text-left transition ${
                  targetType === 'score'
                    ? 'border-amber-400 bg-amber-500/20 text-amber-200'
                    : 'border-white/10 bg-white/5 text-slate-300 hover:bg-white/10'
                }`}
              >
                <div className="text-xs font-black">🏆 Score Target</div>
                <div className="text-[11px] opacity-80">Run Score: {defaultScore.toLocaleString()}</div>
              </button>
              <button
                type="button"
                onClick={() => handleTargetSwitch('boxjumps')}
                className={`rounded-2xl border px-3 py-2.5 text-left transition ${
                  targetType === 'boxjumps'
                    ? 'border-cyan-400 bg-cyan-500/20 text-cyan-200'
                    : 'border-white/10 bg-white/5 text-slate-300 hover:bg-white/10'
                }`}
              >
                <div className="text-xs font-black">📦 Box Jumps Target</div>
                <div className="text-[11px] opacity-80">Run Jumps: {defaultBoxJumps.toLocaleString()}</div>
              </button>
            </div>

            <div>
              <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-1">
                Target to Beat ({targetType === 'boxjumps' ? 'Box Jumps' : 'Score'})
              </label>
              <input
                type="number"
                min={1}
                max={targetType === 'boxjumps' ? 50000 : 10000000}
                value={targetValue}
                onChange={e => setTargetValue(Math.max(1, Math.floor(Number(e.target.value) || 0)))}
                className="w-full rounded-xl border border-white/15 bg-slate-900 px-3 py-2 text-sm font-black text-amber-300 outline-none focus:border-amber-400"
              />
            </div>

            {/* Opponent Picker */}
            <div>
              <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-1">
                Opponent (Online / Friends / Username)
              </label>
              <div className="flex gap-2 mb-2">
                <input
                  type="text"
                  placeholder="Enter exact username or filter below..."
                  value={opponent}
                  onChange={e => {
                    setOpponent(e.target.value);
                    setSearchTerm(e.target.value);
                  }}
                  className="flex-1 rounded-xl border border-white/15 bg-slate-900 px-3 py-2 text-xs text-white outline-none focus:border-sky-400"
                />
              </div>
              {candidates.length > 0 && (
                <div className="flex flex-wrap gap-1.5 max-h-24 overflow-y-auto rounded-xl border border-white/10 bg-slate-900/60 p-2">
                  {candidates.slice(0, 20).map(c => (
                    <button
                      key={c.username}
                      type="button"
                      onClick={() => setOpponent(c.username)}
                      className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-bold transition ${
                        opponent.toLowerCase() === c.username.toLowerCase()
                          ? 'border-sky-400 bg-sky-500/25 text-sky-200'
                          : 'border-white/10 bg-white/5 text-slate-200 hover:bg-white/15'
                      }`}
                    >
                      <span
                        className={`h-2 w-2 rounded-full ${c.isOnline ? 'bg-emerald-400' : 'bg-slate-500'}`}
                      />
                      {c.username}
                      {c.isFriend && <span className="text-amber-300 text-[10px]">★</span>}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Item Wager Picker */}
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                  Pick Item Wager (Escrowed)
                </label>
                {selectedItem && (
                  <span className="text-[11px] font-bold text-amber-300">
                    Selected: {selectedItem.name}
                  </span>
                )}
              </div>
              {tradeableItems.length === 0 ? (
                <div className="rounded-xl border border-white/10 bg-slate-900/60 p-4 text-center text-xs text-slate-400">
                  No eligible items available to wager right now.
                </div>
              ) : (
                <div className="grid grid-cols-5 sm:grid-cols-6 gap-2 max-h-44 overflow-y-auto rounded-2xl border border-white/10 bg-slate-900/60 p-2.5">
                  {tradeableItems.map(item => {
                    const key = `${item.kind}:${item.id}`;
                    const isSel = selectedItem?.kind === item.kind && selectedItem?.id === item.id;
                    const qty = getItemCount(user, item.kind, item.id);
                    return (
                      <div key={key} className="flex flex-col items-center">
                        <ItemVisualTile
                          item={item}
                          qty={qty}
                          selected={isSel}
                          onClick={() => setSelectedItem(item)}
                          title={`${item.name} (x${qty})`}
                        />
                        <span className="mt-1 max-w-[54px] truncate text-[9px] text-slate-300">
                          {item.name}
                        </span>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {error && (
              <div className="rounded-xl border border-rose-500/40 bg-rose-500/15 px-3 py-2 text-xs font-bold text-rose-200">
                {error}
              </div>
            )}

            <div className="flex gap-2 pt-1">
              <button
                type="button"
                onClick={onClose}
                className="rounded-2xl border border-white/15 bg-white/5 px-4 py-3 text-xs font-bold text-slate-200 hover:bg-white/10"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={submitting || !selectedItem || !opponent.trim()}
                onClick={() => void handleSubmit()}
                className="flex-1 rounded-2xl bg-gradient-to-r from-amber-400 to-orange-500 py-3 text-sm font-black text-slate-950 shadow-lg hover:brightness-110 disabled:opacity-45"
              >
                {submitting ? 'Locking Escrow...' : '⚔️ Send Item Wager Challenge'}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
