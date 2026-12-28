import { useState } from 'react';
import { PUBLIC_APP_URL } from '../data/catalog';
import type { UserProfile, WagerChallenge } from '../types/game';
import { apiFetch } from '../utils/api';
import { ItemVisualTile } from './ItemVisualTile';

interface ChallengeInboxToastProps {
  token: string;
  incoming: WagerChallenge[];
  outgoing: WagerChallenge[];
  history: WagerChallenge[];
  onStartAcceptedChallenge: (challenge: WagerChallenge) => void;
  onRefresh: () => void;
  onUserUpdated?: (user: UserProfile) => void;
}

export function ChallengeInboxToast({
  token,
  incoming,
  outgoing,
  history,
  onStartAcceptedChallenge,
  onRefresh,
  onUserUpdated,
}: ChallengeInboxToastProps) {
  const [open, setOpen] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [msg, setMsg] = useState('');

  const pendingIncoming = incoming.filter(c => c.status === 'pending');
  const activeAccepted = incoming.filter(c => c.status === 'accepted');
  const badgeCount = pendingIncoming.length + activeAccepted.length;

  const handleRespond = async (ch: WagerChallenge, accept: boolean) => {
    setBusyId(ch.id);
    setMsg('');
    try {
      const res = await apiFetch<{
        challenge: WagerChallenge;
        updatedUsers?: Record<string, UserProfile>;
      }>(`/api/challenges/${encodeURIComponent(ch.id)}/respond`, {
        method: 'POST',
        token,
        body: { accept },
      });
      onRefresh();
      if (accept) {
        setOpen(false);
        onStartAcceptedChallenge(res.challenge);
      } else {
        setMsg(`Declined challenge from ${ch.creatorUsername}.`);
      }
    } catch (e) {
      setMsg(e instanceof Error ? e.message : 'Action failed');
    } finally {
      setBusyId(null);
    }
  };

  const handleCancel = async (ch: WagerChallenge) => {
    setBusyId(ch.id);
    setMsg('');
    try {
      const res = await apiFetch<{ challenge: WagerChallenge; creatorUser?: UserProfile }>(
        `/api/challenges/${encodeURIComponent(ch.id)}/cancel`,
        { method: 'POST', token },
      );
      if (res.creatorUser && onUserUpdated) onUserUpdated(res.creatorUser);
      setMsg('Challenge cancelled & item refunded.');
      onRefresh();
    } catch (e) {
      setMsg(e instanceof Error ? e.message : 'Cancel failed');
    } finally {
      setBusyId(null);
    }
  };

  const copyLink = (ch: WagerChallenge) => {
    const url = `${PUBLIC_APP_URL}?challenge=${encodeURIComponent(ch.code)}`;
    void navigator.clipboard?.writeText(url);
    setCopiedId(ch.id);
    window.setTimeout(() => setCopiedId(null), 1600);
  };

  if (!open && incoming.length === 0 && outgoing.length === 0 && history.length === 0) {
    return null;
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className={`fixed bottom-4 left-4 z-[90] flex items-center gap-2 rounded-2xl border px-3.5 py-2 text-xs font-black shadow-xl backdrop-blur-md transition hover:scale-105 ${
          badgeCount > 0
            ? 'border-amber-400/70 bg-amber-500/25 text-amber-200 animate-pulse'
            : 'border-white/15 bg-slate-900/85 text-slate-200 hover:bg-slate-800'
        }`}
      >
        <span>⚔️ Challenges</span>
        {badgeCount > 0 && (
          <span className="rounded-lg bg-amber-400 px-1.5 py-0.5 text-[10px] font-black text-slate-950">
            {badgeCount}
          </span>
        )}
      </button>

      {open && (
        <div className="fixed inset-0 z-[125] flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
          <div className="w-full max-w-lg max-h-[85vh] overflow-y-auto rounded-3xl border border-amber-400/30 bg-slate-950/95 p-5 text-white shadow-2xl">
            <div className="flex items-center justify-between mb-4">
              <div>
                <h2 className="text-lg font-black text-amber-300">⚔️ Wager Challenge Inbox</h2>
                <p className="text-xs text-slate-400">Accept a target to win the escrowed item</p>
              </div>
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="rounded-xl border border-white/15 bg-white/5 px-3 py-1.5 text-xs font-bold hover:bg-white/15"
              >
                ✕
              </button>
            </div>

            {msg && (
              <div className="mb-3 rounded-xl border border-sky-400/30 bg-sky-500/15 px-3 py-2 text-xs font-bold text-sky-200">
                {msg}
              </div>
            )}

            <div className="space-y-4">
              <div>
                <div className="text-[11px] font-bold uppercase tracking-wider text-amber-300 mb-2">
                  Incoming ({incoming.length})
                </div>
                {incoming.length === 0 ? (
                  <div className="rounded-xl border border-white/10 bg-slate-900/50 p-3 text-xs text-slate-400">
                    No active incoming challenges.
                  </div>
                ) : (
                  <div className="space-y-2">
                    {incoming.map(ch => (
                      <div
                        key={ch.id}
                        className="flex items-center gap-3 rounded-2xl border border-amber-400/25 bg-slate-900/80 p-3"
                      >
                        <ItemVisualTile item={ch.itemRef} size="sm" title={ch.itemName} />
                        <div className="min-w-0 flex-1">
                          <div className="text-xs font-black text-white truncate">
                            {ch.creatorUsername} wagered {ch.itemName}
                          </div>
                          <div className="text-[11px] text-amber-200">
                            Beat {ch.targetValue.toLocaleString()}{' '}
                            {ch.targetType === 'boxjumps' ? 'Box Jumps' : 'Score'}
                          </div>
                        </div>
                        <div className="flex flex-col gap-1">
                          {ch.status === 'pending' ? (
                            <>
                              <button
                                type="button"
                                disabled={busyId === ch.id}
                                onClick={() => void handleRespond(ch, true)}
                                className="rounded-lg bg-emerald-400 px-2.5 py-1 text-[11px] font-black text-slate-950 hover:bg-emerald-300 disabled:opacity-50"
                              >
                                Accept & Play
                              </button>
                              <button
                                type="button"
                                disabled={busyId === ch.id}
                                onClick={() => void handleRespond(ch, false)}
                                className="rounded-lg border border-rose-400/40 bg-rose-500/15 px-2.5 py-1 text-[11px] font-bold text-rose-200 hover:bg-rose-500/25 disabled:opacity-50"
                              >
                                Decline
                              </button>
                            </>
                          ) : (
                            <button
                              type="button"
                              onClick={() => {
                                setOpen(false);
                                onStartAcceptedChallenge(ch);
                              }}
                              className="rounded-lg bg-amber-400 px-2.5 py-1 text-[11px] font-black text-slate-950 hover:bg-amber-300"
                            >
                              Play Now
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div>
                <div className="text-[11px] font-bold uppercase tracking-wider text-sky-300 mb-2">
                  Outgoing ({outgoing.length})
                </div>
                {outgoing.length === 0 ? (
                  <div className="rounded-xl border border-white/10 bg-slate-900/50 p-3 text-xs text-slate-400">
                    No outgoing challenges pending.
                  </div>
                ) : (
                  <div className="space-y-2">
                    {outgoing.map(ch => (
                      <div
                        key={ch.id}
                        className="flex items-center gap-3 rounded-2xl border border-white/10 bg-slate-900/70 p-3"
                      >
                        <ItemVisualTile item={ch.itemRef} size="sm" title={ch.itemName} />
                        <div className="min-w-0 flex-1">
                          <div className="text-xs font-black text-white truncate">
                            vs {ch.opponentUsername} · {ch.itemName}
                          </div>
                          <div className="text-[11px] text-slate-300">
                            Target: {ch.targetValue.toLocaleString()}{' '}
                            {ch.targetType === 'boxjumps' ? 'Jumps' : 'Score'} ({ch.status})
                          </div>
                        </div>
                        <div className="flex flex-col gap-1">
                          <button
                            type="button"
                            onClick={() => copyLink(ch)}
                            className="rounded-lg bg-sky-500/20 border border-sky-400/35 px-2.5 py-1 text-[10px] font-bold text-sky-200 hover:bg-sky-500/30"
                          >
                            {copiedId === ch.id ? 'Copied!' : 'Copy Link'}
                          </button>
                          {ch.status === 'pending' && (
                            <button
                              type="button"
                              disabled={busyId === ch.id}
                              onClick={() => void handleCancel(ch)}
                              className="rounded-lg border border-white/15 bg-white/5 px-2.5 py-1 text-[10px] font-bold text-slate-300 hover:bg-white/15 disabled:opacity-50"
                            >
                              Cancel
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {history.length > 0 && (
                <div>
                  <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-2">
                    Recent History ({history.length})
                  </div>
                  <div className="space-y-1.5 max-h-40 overflow-y-auto">
                    {history.slice(0, 12).map(ch => (
                      <div
                        key={ch.id}
                        className="flex items-center justify-between rounded-xl border border-white/10 bg-slate-900/50 px-3 py-2 text-[11px]"
                      >
                        <span className="truncate text-slate-200">
                          {ch.creatorUsername} → {ch.opponentUsername} ({ch.itemName})
                        </span>
                        <span className="ml-2 shrink-0 font-bold uppercase text-amber-300">
                          {ch.status.replace(/_/g, ' ')}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
