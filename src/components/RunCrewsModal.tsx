import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Check,
  CreditCard,
  Crown,
  Edit3,
  ExternalLink,
  LogOut,
  Mail,
  Plus,
  Send,
  Shield,
  Sparkles,
  Swords,
  Trophy,
  UserMinus,
  UserPlus,
  Users,
  X,
  Zap,
} from 'lucide-react';
import type { Socket } from 'socket.io-client';
import { CREW_COLORS, CREW_EMBLEMS, getCrewBoostMeta, resolveCrewEmblem } from '../data/catalog';
import { useSpringClose } from '../hooks/useSpringClose';
import type {
  CrewLeaderboardEntry,
  CrewMemberEntry,
  CrewRole,
  RunCrew,
  UserProfile,
  WeeklyCycleInfo,
} from '../types/game';
import { apiFetch } from '../utils/api';
import { sound } from '../utils/sound';
import { SkinThumb } from './CharacterPreview';

interface RunCrewsModalProps {
  token: string;
  socket: Socket | null;
  user: UserProfile;
  onUserUpdate: (u: UserProfile) => void;
  onJoinCrewLobby?: () => void;
  onClose: () => void;
}

type CrewTab = 'leaderboard' | 'my-crew' | 'create';

interface OnlinePlayerMini {
  username: string;
  skin: string;
  level: number;
}

interface CrewBoostTarget {
  id: string;
  name: string;
  tag: string;
  emblem: string;
  color: string;
  boostCount: number;
}

function formatCountdownMs(ms: number): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const d = Math.floor(totalSec / 86400);
  const h = Math.floor((totalSec % 86400) / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  return `${d}d ${String(h).padStart(2, '0')}h ${String(m).padStart(2, '0')}m ${String(s).padStart(2, '0')}s`;
}

function roleBadge(role: CrewRole) {
  if (role === 'leader') {
    return (
      <span className="px-1.5 py-0.2 rounded bg-amber-400/20 border border-amber-400/50 text-amber-300 text-[10px] font-bold flex items-center gap-0.5">
        <Crown className="w-2.5 h-2.5" /> Leader
      </span>
    );
  }
  if (role === 'admin') {
    return (
      <span className="px-1.5 py-0.2 rounded bg-purple-400/20 border border-purple-400/50 text-purple-200 text-[10px] font-bold flex items-center gap-0.5">
        🛡️ Admin
      </span>
    );
  }
  if (role === 'mod') {
    return (
      <span className="px-1.5 py-0.2 rounded bg-sky-400/20 border border-sky-400/50 text-sky-200 text-[10px] font-bold flex items-center gap-0.5">
        ⚔️ Mod
      </span>
    );
  }
  return null;
}

export function RunCrewsModal({
  token,
  socket,
  user,
  onUserUpdate,
  onJoinCrewLobby,
  onClose,
}: RunCrewsModalProps) {
  const { handleClose, backdropClass, panelClass } = useSpringClose(onClose);
  const [crews, setCrews] = useState<CrewLeaderboardEntry[]>([]);
  const [myCrew, setMyCrew] = useState<RunCrew | null>(null);
  const [weeklyCycle, setWeeklyCycle] = useState<WeeklyCycleInfo | null>(null);
  const [tab, setTab] = useState<CrewTab>(user.crewId ? 'my-crew' : 'leaderboard');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [statusMsg, setStatusMsg] = useState<{ text: string; ok: boolean } | null>(null);
  const [confirmLeave, setConfirmLeave] = useState(false);
  const [confirmTransferTarget, setConfirmTransferTarget] = useState<string | null>(null);

  // Create form state
  const [name, setName] = useState('');
  const [tag, setTag] = useState('');
  const [emblem, setEmblem] = useState(CREW_EMBLEMS[0].icon);
  const [color, setColor] = useState(CREW_COLORS[0]);
  const [description, setDescription] = useState('');

  // Edit Crew drawer state
  const [editingCrew, setEditingCrew] = useState(false);
  const [editName, setEditName] = useState('');
  const [editTag, setEditTag] = useState('');
  const [editEmblem, setEditEmblem] = useState('⚡');
  const [editColor, setEditColor] = useState(CREW_COLORS[0]);
  const [editDesc, setEditDesc] = useState('');

  // Invite player state
  const [inviteUsername, setInviteUsername] = useState('');
  const [onlinePlayers, setOnlinePlayers] = useState<OnlinePlayerMini[]>([]);

  // Boost Modal state
  const [boostTarget, setBoostTarget] = useState<CrewBoostTarget | null>(null);
  const [stripeTestSession, setStripeTestSession] = useState<{
    sessionId: string;
    crewId: string;
    crewName: string;
    amount: number;
    amountStr: string;
    currency: string;
    checkoutUrl: string;
    isDemo: boolean;
  } | null>(null);

  const [nowMs, setNowMs] = useState(Date.now());

  const flash = useCallback((text: string, ok = true) => {
    setStatusMsg({ text, ok });
    window.setTimeout(() => {
      setStatusMsg(cur => (cur?.text === text ? null : cur));
    }, 4200);
  }, []);

  const applyStatePayload = useCallback(
    (st?: { crews: CrewLeaderboardEntry[]; myCrew: RunCrew | null; weeklyCycle?: WeeklyCycleInfo } | null) => {
      if (!st) return;
      setCrews(st.crews || []);
      setMyCrew(st.myCrew || null);
      if (st.weeklyCycle) setWeeklyCycle(st.weeklyCycle);
      if (boostTarget && st.crews) {
        const refreshed = st.crews.find(c => c.id === boostTarget.id);
        if (refreshed) {
          setBoostTarget({
            id: refreshed.id,
            name: refreshed.name,
            tag: refreshed.tag,
            emblem: resolveCrewEmblem(refreshed.emblem),
            color: refreshed.color,
            boostCount: refreshed.boostCount || 0,
          });
        }
      }
    },
    [boostTarget],
  );

  const refreshCrews = useCallback(async () => {
    try {
      const [res, onRes] = await Promise.all([
        apiFetch<{
          crews: CrewLeaderboardEntry[];
          myCrew: RunCrew | null;
          weeklyCycle?: WeeklyCycleInfo;
        }>('/api/crews', { token }),
        apiFetch<{ players: OnlinePlayerMini[] }>('/api/players/online', { token }).catch(() => ({ players: [] })),
      ]);
      setCrews(res.crews || []);
      setMyCrew(res.myCrew || null);
      if (res.weeklyCycle) setWeeklyCycle(res.weeklyCycle);
      setOnlinePlayers(onRes?.players || []);
    } catch {
      // ignore
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    void refreshCrews();
  }, [refreshCrews]);

  useEffect(() => {
    if (myCrew && editingCrew) {
      setEditName(myCrew.name);
      setEditTag(myCrew.tag);
      setEditEmblem(resolveCrewEmblem(myCrew.emblem));
      setEditColor(myCrew.color || CREW_COLORS[0]);
      setEditDesc(myCrew.description || '');
    }
  }, [myCrew, editingCrew]);

  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    if (!socket) return;
    const onUpdated = () => {
      void refreshCrews();
    };
    socket.on('crews:updated', onUpdated);
    return () => {
      socket.off('crews:updated', onUpdated);
    };
  }, [socket, refreshCrews]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        sound.click();
        if (boostTarget) setBoostTarget(null);
        else handleClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [boostTarget, handleClose]);

  const handleCreateCrew = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    try {
      const res = await apiFetch<{
        user?: UserProfile;
        state?: { crews: CrewLeaderboardEntry[]; myCrew: RunCrew | null; weeklyCycle?: WeeklyCycleInfo };
      }>('/api/crews/create', {
        method: 'POST',
        token,
        body: { name, tag, emblem, color, description },
      });
      sound.victory();
      if (res.user) onUserUpdate(res.user);
      applyStatePayload(res.state);
      setName('');
      setTag('');
      setDescription('');
      setTab('my-crew');
      flash('Run Crew created! Invite runners and dominate Weekly Crew Wars!', true);
    } catch (err) {
      sound.errorBuzz();
      flash(err instanceof Error ? err.message : 'Failed to create crew.', false);
    } finally {
      setBusy(false);
    }
  };

  const handleRequestJoin = async (crewId: string) => {
    if (busy) return;
    setBusy(true);
    try {
      const res = await apiFetch<{
        state?: { crews: CrewLeaderboardEntry[]; myCrew: RunCrew | null; weeklyCycle?: WeeklyCycleInfo };
      }>('/api/crews/request-join', {
        method: 'POST',
        token,
        body: { crewId },
      });
      sound.buy();
      applyStatePayload(res.state);
      flash('Join request sent! The Crew Leader will be notified right away.', true);
    } catch (err) {
      sound.errorBuzz();
      flash(err instanceof Error ? err.message : 'Could not send join request.', false);
    } finally {
      setBusy(false);
    }
  };

  const handleCancelRequest = async (crewId: string) => {
    if (busy) return;
    setBusy(true);
    try {
      const res = await apiFetch<{
        state?: { crews: CrewLeaderboardEntry[]; myCrew: RunCrew | null; weeklyCycle?: WeeklyCycleInfo };
      }>('/api/crews/cancel-request', {
        method: 'POST',
        token,
        body: { crewId },
      });
      sound.click();
      applyStatePayload(res.state);
      flash('Join request cancelled.', true);
    } catch (err) {
      sound.errorBuzz();
      flash(err instanceof Error ? err.message : 'Could not cancel request.', false);
    } finally {
      setBusy(false);
    }
  };

  const handleRespondJoinRequest = async (targetUsername: string, approve: boolean) => {
    if (busy) return;
    setBusy(true);
    try {
      const res = await apiFetch<{
        approved?: boolean;
        state?: { crews: CrewLeaderboardEntry[]; myCrew: RunCrew | null; weeklyCycle?: WeeklyCycleInfo };
      }>('/api/crews/request-respond', {
        method: 'POST',
        token,
        body: { targetUsername, approve },
      });
      sound.buy();
      applyStatePayload(res.state);
      flash(approve ? `Accepted ${targetUsername} into your crew!` : `Declined ${targetUsername}.`, true);
    } catch (err) {
      sound.errorBuzz();
      flash(err instanceof Error ? err.message : 'Could not review request.', false);
    } finally {
      setBusy(false);
    }
  };

  const handleInvitePlayer = async (targetName: string) => {
    const clean = targetName.trim();
    if (!clean || busy) return;
    setBusy(true);
    try {
      const res = await apiFetch<{
        state?: { crews: CrewLeaderboardEntry[]; myCrew: RunCrew | null; weeklyCycle?: WeeklyCycleInfo };
      }>('/api/crews/invite', {
        method: 'POST',
        token,
        body: { targetUsername: clean },
      });
      sound.click();
      setInviteUsername('');
      applyStatePayload(res.state);
      flash(`Sent Run Crew invitation to ${clean}!`, true);
    } catch (err) {
      sound.errorBuzz();
      flash(err instanceof Error ? err.message : 'Could not send crew invite.', false);
    } finally {
      setBusy(false);
    }
  };

  const handleRespondInvite = async (crewId: string, accept: boolean) => {
    if (busy) return;
    setBusy(true);
    try {
      const res = await apiFetch<{
        accepted?: boolean;
        user?: UserProfile;
        state?: { crews: CrewLeaderboardEntry[]; myCrew: RunCrew | null; weeklyCycle?: WeeklyCycleInfo };
      }>('/api/crews/invite/respond', {
        method: 'POST',
        token,
        body: { crewId, accept },
      });
      if (accept) sound.victory();
      else sound.click();
      if (res.user) onUserUpdate(res.user);
      applyStatePayload(res.state);
      if (accept) setTab('my-crew');
      flash(accept ? 'Joined Run Crew via invite!' : 'Declined crew invite.', true);
    } catch (err) {
      sound.errorBuzz();
      flash(err instanceof Error ? err.message : 'Could not respond to invite.', false);
    } finally {
      setBusy(false);
    }
  };

  const handleSaveCrewEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    try {
      const res = await apiFetch<{
        state?: { crews: CrewLeaderboardEntry[]; myCrew: RunCrew | null; weeklyCycle?: WeeklyCycleInfo };
      }>('/api/crews/edit', {
        method: 'POST',
        token,
        body: {
          name: editName,
          tag: editTag,
          emblem: editEmblem,
          color: editColor,
          description: editDesc,
        },
      });
      sound.buy();
      applyStatePayload(res.state);
      setEditingCrew(false);
      flash('Crew settings saved!', true);
    } catch (err) {
      sound.errorBuzz();
      flash(err instanceof Error ? err.message : 'Failed to update crew settings.', false);
    } finally {
      setBusy(false);
    }
  };

  const handleSetRole = async (targetUsername: string, role: 'admin' | 'mod' | 'member') => {
    if (busy) return;
    setBusy(true);
    try {
      const res = await apiFetch<{
        state?: { crews: CrewLeaderboardEntry[]; myCrew: RunCrew | null; weeklyCycle?: WeeklyCycleInfo };
      }>('/api/crews/role', {
        method: 'POST',
        token,
        body: { targetUsername, role },
      });
      sound.click();
      applyStatePayload(res.state);
      flash(`${targetUsername} is now Crew ${role.toUpperCase()}.`, true);
    } catch (err) {
      sound.errorBuzz();
      flash(err instanceof Error ? err.message : 'Could not update role.', false);
    } finally {
      setBusy(false);
    }
  };

  const handleTransferLeader = async (newLeaderUsername: string) => {
    if (busy) return;
    setBusy(true);
    try {
      const res = await apiFetch<{
        newLeaderUsername: string;
        state?: { crews: CrewLeaderboardEntry[]; myCrew: RunCrew | null; weeklyCycle?: WeeklyCycleInfo };
      }>('/api/crews/transfer-leader', {
        method: 'POST',
        token,
        body: { newLeaderUsername },
      });
      sound.victory();
      setConfirmTransferTarget(null);
      applyStatePayload(res.state);
      flash(`Leadership transferred to ${res.newLeaderUsername}. You are now a Crew Admin.`, true);
    } catch (err) {
      sound.errorBuzz();
      flash(err instanceof Error ? err.message : 'Transfer failed.', false);
    } finally {
      setBusy(false);
    }
  };

  const handleBoostWithTc = async (crewId: string, amount: number) => {
    if (busy) return;
    setBusy(true);
    try {
      const res = await apiFetch<{
        updatedUser?: UserProfile | null;
        amount: number;
        leveledUp?: boolean;
        boostMeta?: { label: string; badge: string };
        state?: { crews: CrewLeaderboardEntry[]; myCrew: RunCrew | null; weeklyCycle?: WeeklyCycleInfo };
      }>('/api/crews/boost/tc', {
        method: 'POST',
        token,
        body: { crewId, amount },
      });
      sound.victory();
      if (res.updatedUser) onUserUpdate(res.updatedUser);
      applyStatePayload(res.state);
      flash(
        `⚡ Sent +${res.amount} Boost${res.amount > 1 ? 's' : ''}! ${res.leveledUp ? `Crew leveled up: ${res.boostMeta?.badge || ''}!` : ''}`,
        true,
      );
    } catch (err) {
      sound.errorBuzz();
      flash(err instanceof Error ? err.message : 'TC Boost failed.', false);
    } finally {
      setBusy(false);
    }
  };

  const handleBoostWithStripe = async (crew: CrewBoostTarget, amount: 1 | 5) => {
    if (busy) return;
    setBusy(true);
    try {
      const res = await apiFetch<{
        sessionId: string;
        checkoutUrl: string;
        isDemo: boolean;
        amountStr: string;
        currency: string;
      }>('/api/crews/boost/stripe-session', {
        method: 'POST',
        token,
        body: { crewId: crew.id, amount },
      });
      if (res.checkoutUrl && !res.isDemo) {
        window.location.href = res.checkoutUrl;
        return;
      }
      setStripeTestSession({
        sessionId: res.sessionId,
        crewId: crew.id,
        crewName: `[${crew.tag}] ${crew.name}`,
        amount,
        amountStr: res.amountStr,
        currency: res.currency,
        checkoutUrl: res.checkoutUrl,
        isDemo: res.isDemo,
      });
    } catch (err) {
      sound.errorBuzz();
      flash(err instanceof Error ? err.message : 'Could not start Stripe Boost checkout.', false);
    } finally {
      setBusy(false);
    }
  };

  const handleVerifyTestStripeBoost = async () => {
    if (!stripeTestSession || busy) return;
    setBusy(true);
    try {
      const res = await apiFetch<{
        amount: number;
        leveledUp?: boolean;
        boostMeta?: { badge: string };
        state?: { crews: CrewLeaderboardEntry[]; myCrew: RunCrew | null; weeklyCycle?: WeeklyCycleInfo };
      }>('/api/crews/boost/verify-stripe', {
        method: 'POST',
        token,
        body: { sessionId: stripeTestSession.sessionId },
      });
      sound.victory();
      setStripeTestSession(null);
      applyStatePayload(res.state);
      flash(
        `⚡ Stripe Boost verified! +${res.amount} Boost${res.amount > 1 ? 's' : ''} added! ${res.leveledUp ? `Unlocked ${res.boostMeta?.badge || ''}!` : ''}`,
        true,
      );
    } catch (err) {
      sound.errorBuzz();
      flash(err instanceof Error ? err.message : 'Boost verification failed.', false);
    } finally {
      setBusy(false);
    }
  };

  const handleLeaveCrew = async () => {
    if (busy) return;
    setBusy(true);
    try {
      const res = await apiFetch<{
        user?: UserProfile;
        state?: { crews: CrewLeaderboardEntry[]; myCrew: RunCrew | null };
      }>('/api/crews/leave', {
        method: 'POST',
        token,
      });
      sound.click();
      if (res.user) onUserUpdate(res.user);
      applyStatePayload(res.state);
      setConfirmLeave(false);
      setTab('leaderboard');
      flash('Left Run Crew.', true);
    } catch (err) {
      sound.errorBuzz();
      flash(err instanceof Error ? err.message : 'Could not leave crew.', false);
    } finally {
      setBusy(false);
    }
  };

  const handleKickMember = async (memberUsername: string) => {
    if (busy) return;
    setBusy(true);
    try {
      const res = await apiFetch<{
        state?: { crews: CrewLeaderboardEntry[]; myCrew: RunCrew | null };
      }>('/api/crews/kick', {
        method: 'POST',
        token,
        body: { username: memberUsername },
      });
      sound.click();
      applyStatePayload(res.state);
      flash(`Removed ${memberUsername} from crew.`, true);
    } catch (err) {
      sound.errorBuzz();
      flash(err instanceof Error ? err.message : 'Failed to remove member.', false);
    } finally {
      setBusy(false);
    }
  };

  // Deduplicate roster defensively so no member can ever render twice
  const deduplicatedMembers = useMemo<CrewMemberEntry[]>(() => {
    if (!myCrew) return [];
    const seen = new Map<string, CrewMemberEntry>();
    for (const m of myCrew.members || []) {
      const key = m.username.toLowerCase();
      if (!seen.has(key)) seen.set(key, m);
    }
    const roleWeight = (r: CrewRole) => (r === 'leader' ? 4 : r === 'admin' ? 3 : r === 'mod' ? 2 : 1);
    return [...seen.values()].sort(
      (a, b) => roleWeight(b.role) - roleWeight(a.role) || b.weeklyPoints - a.weeklyPoints,
    );
  }, [myCrew]);

  const myMemberEntry = useMemo(
    () => deduplicatedMembers.find(m => m.username.toLowerCase() === user.username.toLowerCase()) || null,
    [deduplicatedMembers, user.username],
  );

  const isLeader = Boolean(myCrew && myCrew.leaderUsername.toLowerCase() === user.username.toLowerCase());
  const canEditCrew = Boolean(isLeader || myMemberEntry?.role === 'admin');
  const canModerateCrew = Boolean(canEditCrew || myMemberEntry?.role === 'mod');
  const myBoostMeta = useMemo(() => getCrewBoostMeta(myCrew?.boostCount), [myCrew?.boostCount]);

  const pendingInvites = user.crewInvites || [];
  const pendingRequests = myCrew?.joinRequests || [];
  const remainingMs = weeklyCycle ? Math.max(0, weeklyCycle.endsAt - nowMs) : 0;

  return (
    <div
      className={`fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-md flex items-center justify-center p-2.5 sm:p-5 select-none ${backdropClass}`}
      onClick={handleClose}
    >
      <div
        className={`w-full max-w-5xl max-h-[93dvh] rounded-3xl bg-slate-900 border-[4px] border-cyan-400 text-white shadow-2xl flex flex-col overflow-hidden relative ${panelClass}`}
        onClick={e => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-4 sm:px-5 py-3 bg-gradient-to-r from-slate-900 via-cyan-950/60 to-slate-900 border-b border-slate-700 flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-cyan-500/20 border-2 border-cyan-400 flex items-center justify-center text-cyan-300 shrink-0">
              <Shield className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="font-display text-lg sm:text-2xl font-bold text-cyan-300 leading-none">
                  Run Crews &amp; Weekly Wars
                </h2>
                {weeklyCycle && (
                  <span className="px-2.5 py-0.5 rounded-full bg-amber-400/15 border border-amber-400/50 text-[11px] font-num font-bold text-amber-300">
                    War Ends: {formatCountdownMs(remainingMs)}
                  </span>
                )}
              </div>
              <p className="text-[11px] sm:text-xs text-slate-300 mt-0.5">
                Request to join squads, boost crews for <strong className="text-fuchsia-300">+60% War Pts</strong>, and win Weekly Packs!
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {onJoinCrewLobby && (
              <button
                onClick={() => {
                  sound.click();
                  onJoinCrewLobby();
                  handleClose();
                }}
                className="arcade-btn px-3 py-1.5 rounded-xl bg-gradient-to-b from-emerald-400 to-emerald-600 border-2 border-slate-950 text-slate-950 font-display text-xs font-extrabold flex items-center gap-1.5 cursor-pointer"
              >
                <Swords className="w-4 h-4" />
                <span>2x Crew War Lobby</span>
              </button>
            )}
            <button
              onClick={() => {
                sound.click();
                handleClose();
              }}
              aria-label="Close Run Crews"
              className="arcade-btn w-9 h-9 rounded-full bg-red-600 border-2 border-slate-950 text-white flex items-center justify-center cursor-pointer"
            >
              <X className="w-4 h-4 stroke-[3]" />
            </button>
          </div>
        </div>

        {/* Weekly War Top-3 Prizes Banner */}
        <div className="px-4 sm:px-5 py-2 bg-slate-950/80 border-b border-slate-800 flex flex-wrap items-center justify-between gap-2 text-xs shrink-0">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="font-display font-bold text-amber-300 flex items-center gap-1">
              <Trophy className="w-3.5 h-3.5" /> Weekly War Payouts:
            </span>
            <span className="px-2 py-0.5 rounded bg-amber-400/15 border border-amber-400/50 text-amber-200 font-bold">
              #1 Rare Pack + 500 🪙
            </span>
            <span className="px-2 py-0.5 rounded bg-slate-300/15 border border-slate-300/40 text-slate-200 font-bold">
              #2 Prem Pack + 250 🪙
            </span>
            <span className="px-2 py-0.5 rounded bg-orange-500/15 border border-orange-400/40 text-orange-200 font-bold">
              #3 Event Pack + 150 🪙
            </span>
          </div>
          {myCrew && (
            <span className="font-num font-bold text-cyan-300">
              Your Crew: [{myCrew.tag}] · {myCrew.weeklyPoints.toLocaleString()} War Pts
            </span>
          )}
        </div>

        {/* Tabs */}
        <div className="px-4 sm:px-5 py-2 bg-slate-900 border-b border-slate-800 flex flex-wrap items-center gap-2 shrink-0">
          <button
            onClick={() => {
              sound.click();
              setTab('leaderboard');
            }}
            className={`px-3.5 py-1.5 rounded-xl font-display text-xs sm:text-sm font-bold flex items-center gap-1.5 cursor-pointer ${
              tab === 'leaderboard'
                ? 'bg-cyan-400 text-slate-950'
                : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
            }`}
          >
            <Trophy className="w-4 h-4" />
            <span>Active Crews ({crews.length})</span>
          </button>

          <button
            onClick={() => {
              sound.click();
              setTab('my-crew');
            }}
            className={`px-3.5 py-1.5 rounded-xl font-display text-xs sm:text-sm font-bold flex items-center gap-1.5 cursor-pointer ${
              tab === 'my-crew'
                ? 'bg-emerald-400 text-slate-950'
                : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
            }`}
          >
            <Users className="w-4 h-4" />
            <span>{myCrew ? `My Crew [${myCrew.tag}]` : 'My Crew'}</span>
            {canModerateCrew && pendingRequests.length > 0 && (
              <span className="px-1.5 py-0.2 rounded-full bg-rose-500 text-white font-num text-[10px] font-black">
                {pendingRequests.length}
              </span>
            )}
          </button>

          {!myCrew && (
            <button
              onClick={() => {
                sound.click();
                setTab('create');
              }}
              className={`px-3.5 py-1.5 rounded-xl font-display text-xs sm:text-sm font-bold flex items-center gap-1.5 cursor-pointer ${
                tab === 'create'
                  ? 'bg-amber-400 text-slate-950'
                  : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
              }`}
            >
              <Plus className="w-4 h-4" />
              <span>Create Crew</span>
            </button>
          )}
        </div>

        {/* Pending Invites Inbox Banner */}
        {pendingInvites.length > 0 && (
          <div className="mx-4 sm:mx-5 mt-2.5 rounded-2xl bg-indigo-950/75 border-2 border-indigo-400 p-3 space-y-2 shrink-0">
            <div className="text-xs font-display font-bold text-indigo-200 flex items-center gap-1.5">
              <Mail className="w-4 h-4 text-indigo-300" />
              <span>Incoming Run Crew Invitations ({pendingInvites.length})</span>
            </div>
            <div className="space-y-1.5">
              {pendingInvites.map(inv => (
                <div
                  key={inv.crewId}
                  className="rounded-xl bg-slate-900/90 border border-indigo-400/40 px-3 py-2 flex flex-wrap items-center justify-between gap-2"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="text-xl">{resolveCrewEmblem(inv.crewEmblem)}</span>
                    <div className="text-xs">
                      <span style={{ color: inv.crewColor }} className="font-num font-extrabold mr-1">
                        [{inv.crewTag}]
                      </span>
                      <strong className="text-white">{inv.crewName}</strong>{' '}
                      <span className="text-slate-400">· invited by {inv.fromUsername}</span>
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      disabled={busy || Boolean(myCrew)}
                      onClick={() => void handleRespondInvite(inv.crewId, true)}
                      className="px-2.5 py-1 rounded-lg bg-emerald-400 hover:bg-emerald-300 disabled:opacity-45 text-slate-950 font-display text-xs font-extrabold cursor-pointer"
                    >
                      Accept
                    </button>
                    <button
                      disabled={busy}
                      onClick={() => void handleRespondInvite(inv.crewId, false)}
                      className="px-2.5 py-1 rounded-lg bg-slate-700 hover:bg-rose-600 text-white font-display text-xs font-bold cursor-pointer"
                    >
                      Decline
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {statusMsg && (
          <div
            className={`mx-4 sm:mx-5 mt-2.5 px-3.5 py-2 rounded-xl border text-xs font-bold shrink-0 ${
              statusMsg.ok
                ? 'bg-emerald-500/15 border-emerald-400/60 text-emerald-200'
                : 'bg-rose-500/15 border-rose-400/60 text-rose-200'
            }`}
          >
            {statusMsg.text}
          </div>
        )}

        {/* Scrollable Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5 game-scroll">
          {tab === 'leaderboard' && (
            <>
              {loading ? (
                <div className="py-12 text-center text-slate-400 font-display">Loading Run Crews...</div>
              ) : crews.length === 0 ? (
                <div className="py-12 text-center space-y-3">
                  <Shield className="w-12 h-12 text-slate-600 mx-auto" />
                  <div className="font-display text-lg font-bold text-slate-300">No Run Crews Founded Yet</div>
                  <p className="text-xs text-slate-400 max-w-md mx-auto">
                    Found the very first Run Crew, pick your emblem and tag, and earn Weekly War Mystery Packs with your squad!
                  </p>
                  {!myCrew && (
                    <button
                      onClick={() => setTab('create')}
                      className="arcade-btn px-4 py-2 rounded-xl bg-amber-400 border-2 border-slate-950 text-slate-950 font-display text-sm font-extrabold cursor-pointer"
                    >
                      Create First Crew
                    </button>
                  )}
                </div>
              ) : (
                <div className="space-y-2.5">
                  {crews.map(c => {
                    const isMine = myCrew?.id === c.id;
                    const resolvedEmblem = resolveCrewEmblem(c.emblem);
                    const bMeta = getCrewBoostMeta(c.boostCount);
                    const maxCap = c.maxMembers || bMeta.maxMembers;
                    return (
                      <div
                        key={c.id}
                        style={{ borderColor: isMine ? '#22d3ee' : `${c.color}66` }}
                        className={`rounded-2xl border-2 p-3 sm:p-3.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 ${
                          isMine ? 'bg-cyan-950/45' : 'bg-slate-800/80'
                        }`}
                      >
                        <div className="flex items-center gap-3 w-full sm:w-auto min-w-0 sm:flex-1">
                          <div
                            className={`w-9 h-9 rounded-xl font-num text-sm font-extrabold flex items-center justify-center border shrink-0 ${
                              c.rank === 1
                                ? 'bg-amber-400 text-slate-950 border-white'
                                : c.rank === 2
                                  ? 'bg-slate-300 text-slate-950 border-white'
                                  : c.rank === 3
                                    ? 'bg-amber-700 text-white border-amber-400'
                                    : 'bg-slate-950 text-slate-300 border-slate-700'
                            }`}
                          >
                            #{c.rank}
                          </div>

                          <div
                            style={{ background: `${c.color}25`, borderColor: c.color }}
                            className="w-11 h-11 sm:w-12 sm:h-12 rounded-2xl border-2 flex items-center justify-center text-2xl shrink-0"
                          >
                            {resolvedEmblem}
                          </div>

                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span
                                style={{ borderColor: c.color, color: c.color }}
                                className="px-2 py-0.5 rounded bg-slate-950 border font-num text-xs font-extrabold whitespace-nowrap"
                              >
                                [{c.tag}]
                              </span>
                              <h3 className="font-display text-base sm:text-lg font-bold text-white truncate">
                                {c.name}
                              </h3>
                              {bMeta.badge && (
                                <span className="px-2 py-0.5 rounded-full bg-fuchsia-500/20 border border-fuchsia-400/60 text-fuchsia-200 text-[10px] font-extrabold whitespace-nowrap">
                                  {bMeta.badge}
                                </span>
                              )}
                              {isMine && (
                                <span className="px-2 py-0.5 rounded bg-cyan-400 text-slate-950 text-[10px] font-extrabold whitespace-nowrap">
                                  YOUR CREW
                                </span>
                              )}
                            </div>
                            <div className="text-xs text-slate-300 truncate mt-0.5">
                              {c.description || `Led by ${c.leaderUsername}`}
                            </div>
                            <div className="flex items-center gap-x-2 gap-y-0.5 mt-1 text-[11px] text-slate-400 font-num flex-wrap">
                              <span className="whitespace-nowrap">
                                👥 {c.memberCount} / {maxCap}
                              </span>
                              <span>·</span>
                              <span className="truncate max-w-[140px]">👑 {c.leaderUsername}</span>
                              <span>·</span>
                              <span className="text-fuchsia-300 whitespace-nowrap">⚡ {c.boostCount || 0} Boosts</span>
                              {c.topMembers.length > 0 && (
                                <>
                                  <span>·</span>
                                  <span className="text-slate-300 whitespace-nowrap">
                                    MVP: {c.topMembers[0].username} ({c.topMembers[0].weeklyPoints} pts)
                                  </span>
                                </>
                              )}
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center justify-between sm:justify-end gap-2.5 w-full sm:w-auto pt-2 sm:pt-0 border-t border-white/10 sm:border-t-0 shrink-0">
                          <div className="text-left sm:text-right mr-1">
                            <div className="text-[10px] uppercase font-bold text-amber-300 whitespace-nowrap">Weekly War</div>
                            <div className="font-num text-base sm:text-lg font-extrabold text-amber-300 leading-tight whitespace-nowrap">
                              {c.weeklyPoints.toLocaleString()} pts
                            </div>
                            <div className="text-[10px] text-slate-400 font-num whitespace-nowrap">
                              All-time: {c.totalPoints.toLocaleString()}
                            </div>
                          </div>

                          <div className="flex items-center gap-2 shrink-0">
                            <button
                              type="button"
                              onClick={() => {
                                sound.click();
                                setStripeTestSession(null);
                                setBoostTarget({
                                  id: c.id,
                                  name: c.name,
                                  tag: c.tag,
                                  emblem: resolvedEmblem,
                                  color: c.color,
                                  boostCount: c.boostCount || 0,
                                });
                              }}
                              className="arcade-btn px-3 py-2 rounded-xl bg-gradient-to-b from-fuchsia-400 to-purple-600 border-2 border-slate-950 text-white font-display text-xs font-extrabold flex items-center gap-1 cursor-pointer shadow whitespace-nowrap"
                            >
                              <Zap className="w-3.5 h-3.5" />
                              <span>Boost</span>
                            </button>

                            {!myCrew && (
                              c.hasPendingRequest ? (
                                <button
                                  disabled={busy}
                                  onClick={() => void handleCancelRequest(c.id)}
                                  className="px-3 py-2 rounded-xl bg-slate-700 hover:bg-rose-600 border-2 border-slate-950 text-amber-200 font-display text-xs font-extrabold cursor-pointer whitespace-nowrap"
                                >
                                  Pending · Cancel
                                </button>
                              ) : c.memberCount < maxCap ? (
                                <button
                                  disabled={busy}
                                  onClick={() => void handleRequestJoin(c.id)}
                                  className="arcade-btn px-3.5 py-2 rounded-xl bg-emerald-400 hover:bg-emerald-300 border-2 border-slate-950 text-slate-950 font-display text-xs font-extrabold cursor-pointer whitespace-nowrap"
                                >
                                  Request Join
                                </button>
                              ) : (
                                <span className="px-2.5 py-1.5 rounded-xl bg-slate-900 border border-slate-700 text-[11px] font-bold text-slate-400 whitespace-nowrap">
                                  Full
                                </span>
                              )
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </>
          )}

          {tab === 'my-crew' && (
            <>
              {!myCrew ? (
                <div className="py-12 text-center space-y-3">
                  <Users className="w-12 h-12 text-slate-600 mx-auto" />
                  <div className="font-display text-lg font-bold text-slate-300">You Are Not in a Run Crew</div>
                  <p className="text-xs text-slate-400">
                    Request to join an active crew or create your own to compete in Weekly Crew Wars!
                  </p>
                  <div className="flex justify-center gap-2">
                    <button
                      onClick={() => setTab('leaderboard')}
                      className="px-4 py-2 rounded-xl bg-cyan-500 text-slate-950 font-display text-xs font-extrabold cursor-pointer"
                    >
                      Browse Crews
                    </button>
                    <button
                      onClick={() => setTab('create')}
                      className="px-4 py-2 rounded-xl bg-amber-400 text-slate-950 font-display text-xs font-extrabold cursor-pointer"
                    >
                      Create Crew
                    </button>
                  </div>
                </div>
              ) : (
                <div className="space-y-4">
                  {/* Crew Banner */}
                  <div
                    style={{ borderColor: myCrew.color }}
                    className="rounded-2xl bg-slate-950/80 border-2 p-4 flex flex-wrap items-center justify-between gap-3"
                  >
                    <div className="flex items-center gap-3.5 min-w-0">
                      <div
                        style={{ background: `${myCrew.color}25`, borderColor: myCrew.color }}
                        className="w-14 h-14 rounded-2xl border-2 flex items-center justify-center text-3xl shrink-0"
                      >
                        {resolveCrewEmblem(myCrew.emblem)}
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span
                            style={{ borderColor: myCrew.color, color: myCrew.color }}
                            className="px-2 py-0.5 rounded bg-slate-900 border font-num text-xs font-extrabold"
                          >
                            [{myCrew.tag}]
                          </span>
                          <h3 className="font-display text-xl font-bold text-white truncate">{myCrew.name}</h3>
                          <span className="px-2 py-0.5 rounded-full bg-fuchsia-500/20 border border-fuchsia-400/50 text-fuchsia-200 text-[11px] font-extrabold">
                            ⚡ {myCrew.boostCount || 0} Boosts · {myBoostMeta.label}
                          </span>
                        </div>
                        <p className="text-xs text-slate-300 mt-1">
                          {myCrew.description || 'Racing together to top the Weekly Crew Wars!'}
                        </p>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <div className="px-3 py-1.5 rounded-xl bg-slate-900 border border-amber-400/40 text-right">
                        <div className="text-[10px] uppercase font-bold text-amber-300">Weekly War Pts</div>
                        <div className="font-num text-lg font-extrabold text-amber-300">
                          {myCrew.weeklyPoints.toLocaleString()}
                        </div>
                      </div>
                      <div className="px-3 py-1.5 rounded-xl bg-slate-900 border border-slate-700 text-right">
                        <div className="text-[10px] uppercase font-bold text-slate-400">All-Time Pts</div>
                        <div className="font-num text-lg font-extrabold text-white">
                          {myCrew.totalPoints.toLocaleString()}
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() => {
                          sound.click();
                          setStripeTestSession(null);
                          setBoostTarget({
                            id: myCrew.id,
                            name: myCrew.name,
                            tag: myCrew.tag,
                            emblem: resolveCrewEmblem(myCrew.emblem),
                            color: myCrew.color,
                            boostCount: myCrew.boostCount || 0,
                          });
                        }}
                        className="arcade-btn px-3 py-2 rounded-xl bg-gradient-to-b from-fuchsia-400 to-purple-600 border-2 border-slate-950 text-white font-display text-xs font-extrabold flex items-center gap-1 cursor-pointer"
                      >
                        <Zap className="w-3.5 h-3.5" />
                        <span>Boost Crew</span>
                      </button>

                      {canEditCrew && (
                        <button
                          type="button"
                          onClick={() => {
                            sound.click();
                            setEditingCrew(v => !v);
                          }}
                          className={`px-3 py-2 rounded-xl border font-display text-xs font-bold flex items-center gap-1 cursor-pointer ${
                            editingCrew
                              ? 'bg-cyan-400 text-slate-950 border-cyan-200'
                              : 'bg-slate-800 hover:bg-slate-700 border-slate-600 text-cyan-200'
                          }`}
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                          <span>{editingCrew ? 'Close Editor' : 'Edit Crew'}</span>
                        </button>
                      )}

                      {confirmLeave ? (
                        <button
                          disabled={busy}
                          onClick={() => void handleLeaveCrew()}
                          className="px-3 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-display text-xs font-bold cursor-pointer"
                        >
                          Confirm Leave?
                        </button>
                      ) : (
                        <button
                          onClick={() => setConfirmLeave(true)}
                          className="px-3 py-2 rounded-xl bg-slate-800 hover:bg-rose-600/80 border border-slate-700 text-slate-200 font-display text-xs font-bold flex items-center gap-1 cursor-pointer"
                        >
                          <LogOut className="w-3.5 h-3.5" />
                          <span>Leave</span>
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Leader / Admin Edit Crew Drawer */}
                  {canEditCrew && editingCrew && (
                    <form
                      onSubmit={e => void handleSaveCrewEdit(e)}
                      className="rounded-2xl bg-slate-950/90 border-2 border-cyan-400/70 p-4 space-y-3"
                    >
                      <div className="font-display text-sm font-bold text-cyan-300 flex items-center gap-1.5">
                        <Edit3 className="w-4 h-4" />
                        <span>Edit Run Crew Identity &amp; Appearance</span>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                        <div className="sm:col-span-2">
                          <label className="block text-[11px] font-bold uppercase text-slate-400 mb-1">
                            Crew Name
                          </label>
                          <input
                            type="text"
                            required
                            minLength={3}
                            maxLength={24}
                            value={editName}
                            onChange={e => setEditName(e.target.value)}
                            className="w-full px-3 py-2 rounded-xl bg-slate-800 border border-slate-700 text-sm text-white"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-bold uppercase text-slate-400 mb-1">
                            Tag (2–5)
                          </label>
                          <input
                            type="text"
                            required
                            minLength={2}
                            maxLength={5}
                            value={editTag}
                            onChange={e => setEditTag(e.target.value.replace(/[^a-zA-Z0-9]/g, '').toUpperCase())}
                            className="w-full px-3 py-2 rounded-xl bg-slate-800 border border-slate-700 font-num text-sm font-bold text-white uppercase"
                          />
                        </div>
                      </div>

                      <div>
                        <label className="block text-[11px] font-bold uppercase text-slate-400 mb-1">
                          Description
                        </label>
                        <input
                          type="text"
                          maxLength={120}
                          value={editDesc}
                          onChange={e => setEditDesc(e.target.value)}
                          className="w-full px-3 py-2 rounded-xl bg-slate-800 border border-slate-700 text-sm text-white"
                        />
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                          <label className="block text-[11px] font-bold uppercase text-slate-400 mb-1">
                            Emblem
                          </label>
                          <div className="grid grid-cols-6 gap-1.5">
                            {CREW_EMBLEMS.map(em => (
                              <button
                                type="button"
                                key={em.id}
                                onClick={() => setEditEmblem(em.icon)}
                                className={`h-9 rounded-lg border text-lg flex items-center justify-center cursor-pointer ${
                                  editEmblem === em.icon
                                    ? 'bg-cyan-500/25 border-cyan-400'
                                    : 'bg-slate-800 border-slate-700'
                                }`}
                              >
                                {em.icon}
                              </button>
                            ))}
                          </div>
                        </div>

                        <div>
                          <label className="block text-[11px] font-bold uppercase text-slate-400 mb-1">
                            Crew Color
                          </label>
                          <div className="grid grid-cols-4 gap-1.5">
                            {CREW_COLORS.map(c => (
                              <button
                                type="button"
                                key={c}
                                onClick={() => setEditColor(c)}
                                style={{ backgroundColor: c }}
                                className={`h-9 rounded-lg border-2 cursor-pointer ${
                                  editColor === c ? 'border-white scale-105' : 'border-slate-900 opacity-80'
                                }`}
                              />
                            ))}
                          </div>
                        </div>
                      </div>

                      <div className="flex justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => setEditingCrew(false)}
                          className="px-4 py-1.5 rounded-xl bg-slate-800 border border-slate-700 text-xs font-bold text-slate-300 cursor-pointer"
                        >
                          Cancel
                        </button>
                        <button
                          type="submit"
                          disabled={busy}
                          className="arcade-btn px-4 py-1.5 rounded-xl bg-cyan-400 text-slate-950 font-display text-xs font-extrabold cursor-pointer"
                        >
                          {busy ? 'Saving...' : 'Save Changes'}
                        </button>
                      </div>
                    </form>
                  )}

                  {/* Pending Join Requests (Leader / Admin / Mod) */}
                  {canModerateCrew && pendingRequests.length > 0 && (
                    <div className="rounded-2xl bg-amber-950/35 border-2 border-amber-400/70 p-3.5 space-y-2.5">
                      <div className="font-display text-sm font-bold text-amber-300 flex items-center gap-1.5">
                        <UserPlus className="w-4 h-4" />
                        <span>Pending Join Requests ({pendingRequests.length})</span>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        {pendingRequests.map(req => (
                          <div
                            key={req.username}
                            className="rounded-xl bg-slate-900/90 border border-slate-700 px-3 py-2 flex items-center justify-between gap-2"
                          >
                            <div className="flex items-center gap-2.5 min-w-0">
                              <SkinThumb skinId={req.skin} size={30} />
                              <div className="min-w-0">
                                <div className="font-display text-sm font-bold text-white truncate">
                                  {req.username}
                                </div>
                                <div className="text-[11px] font-num text-slate-400">Lv.{req.level}</div>
                              </div>
                            </div>
                            <div className="flex items-center gap-1.5 shrink-0">
                              <button
                                disabled={busy}
                                onClick={() => void handleRespondJoinRequest(req.username, true)}
                                className="px-2.5 py-1 rounded-lg bg-emerald-400 hover:bg-emerald-300 text-slate-950 font-display text-xs font-extrabold flex items-center gap-1 cursor-pointer"
                              >
                                <Check className="w-3 h-3" /> Accept
                              </button>
                              <button
                                disabled={busy}
                                onClick={() => void handleRespondJoinRequest(req.username, false)}
                                className="px-2.5 py-1 rounded-lg bg-slate-700 hover:bg-rose-600 text-white font-display text-xs font-bold cursor-pointer"
                              >
                                Decline
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Invite Players Bar (Leader / Admin / Mod) */}
                  {canModerateCrew && (
                    <div className="rounded-2xl bg-slate-950/70 border border-slate-800 p-3.5 space-y-2">
                      <div className="text-xs font-display font-bold text-cyan-300 flex items-center gap-1.5">
                        <Send className="w-3.5 h-3.5" />
                        <span>Invite Players to [{myCrew.tag}]</span>
                      </div>
                      <form
                        onSubmit={e => {
                          e.preventDefault();
                          void handleInvitePlayer(inviteUsername);
                        }}
                        className="flex flex-wrap items-center gap-2"
                      >
                        <input
                          type="text"
                          maxLength={24}
                          value={inviteUsername}
                          onChange={e => setInviteUsername(e.target.value)}
                          placeholder="Enter exact player username..."
                          className="flex-1 min-w-[180px] px-3 py-1.5 rounded-xl bg-slate-800 border border-slate-700 text-xs text-white focus:outline-none focus:border-cyan-400"
                        />
                        <button
                          type="submit"
                          disabled={busy || !inviteUsername.trim()}
                          className="arcade-btn px-3.5 py-1.5 rounded-xl bg-cyan-400 hover:bg-cyan-300 disabled:opacity-45 text-slate-950 font-display text-xs font-extrabold cursor-pointer"
                        >
                          Send Crew Invite
                        </button>
                      </form>

                      {onlinePlayers.filter(
                        p => !deduplicatedMembers.some(m => m.username.toLowerCase() === p.username.toLowerCase()),
                      ).length > 0 && (
                        <div className="flex items-center gap-1.5 flex-wrap pt-1">
                          <span className="text-[10px] font-bold uppercase text-slate-400">Online now:</span>
                          {onlinePlayers
                            .filter(
                              p => !deduplicatedMembers.some(m => m.username.toLowerCase() === p.username.toLowerCase()),
                            )
                            .slice(0, 6)
                            .map(op => (
                              <button
                                key={op.username}
                                type="button"
                                disabled={busy}
                                onClick={() => void handleInvitePlayer(op.username)}
                                className="px-2 py-0.5 rounded-lg bg-slate-800 hover:bg-cyan-500/20 border border-slate-700 hover:border-cyan-400/50 text-[11px] font-bold text-slate-200 cursor-pointer"
                              >
                                + {op.username}
                              </button>
                            ))}
                        </div>
                      )}
                    </div>
                  )}

                  {/* Roster (Deduplicated) */}
                  <div>
                    <div className="flex items-center justify-between text-xs font-extrabold uppercase tracking-wider text-slate-400 mb-2">
                      <span>
                        Crew Roster ({deduplicatedMembers.length} / {myBoostMeta.maxMembers})
                      </span>
                      {isLeader && (
                        <span className="text-amber-300/90 normal-case font-semibold">
                          Tip: Transferring Leader steps you down to Crew Admin.
                        </span>
                      )}
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {deduplicatedMembers.map(m => {
                        const isSelf = m.username.toLowerCase() === user.username.toLowerCase();
                        const roleRank = (r: CrewRole) => (r === 'leader' ? 4 : r === 'admin' ? 3 : r === 'mod' ? 2 : 1);
                        const canKick = Boolean(
                          !isSelf &&
                            myMemberEntry &&
                            (isLeader || roleRank(myMemberEntry.role) > roleRank(m.role)),
                        );
                        return (
                          <div
                            key={m.username.toLowerCase()}
                            className="rounded-xl bg-slate-800/80 border border-slate-700 px-3 py-2.5 flex items-center justify-between gap-2"
                          >
                            <div className="flex items-center gap-2.5 min-w-0">
                              <SkinThumb skinId={m.skin} size={34} />
                              <div className="min-w-0">
                                <div className="flex items-center gap-1.5 flex-wrap">
                                  <span className="font-display font-bold text-sm text-white truncate">
                                    {m.username}
                                  </span>
                                  {roleBadge(m.role)}
                                </div>
                                <div className="text-[11px] font-num text-slate-400">
                                  Lv.{m.level} · Weekly: <strong className="text-cyan-300">{m.weeklyPoints}</strong> · Total: {m.totalPoints}
                                </div>
                              </div>
                            </div>

                            <div className="flex items-center gap-1 shrink-0">
                              {isLeader && !isSelf && (
                                <>
                                  <select
                                    disabled={busy}
                                    value={m.role === 'leader' ? 'admin' : m.role}
                                    onChange={e =>
                                      void handleSetRole(m.username, e.target.value as 'admin' | 'mod' | 'member')
                                    }
                                    className="px-1.5 py-1 rounded-lg bg-slate-900 border border-slate-600 text-[11px] font-bold text-slate-200 cursor-pointer"
                                  >
                                    <option value="member">Member</option>
                                    <option value="mod">Mod</option>
                                    <option value="admin">Admin</option>
                                  </select>

                                  {confirmTransferTarget === m.username ? (
                                    <button
                                      disabled={busy}
                                      onClick={() => void handleTransferLeader(m.username)}
                                      className="px-2 py-1 rounded-lg bg-amber-400 text-slate-950 font-display text-[10px] font-extrabold cursor-pointer"
                                    >
                                      Confirm?
                                    </button>
                                  ) : (
                                    <button
                                      disabled={busy}
                                      onClick={() => setConfirmTransferTarget(m.username)}
                                      title={`Transfer Crew Leadership to ${m.username}`}
                                      className="p-1.5 rounded-lg bg-slate-900 hover:bg-amber-500/25 border border-slate-700 text-amber-300 cursor-pointer"
                                    >
                                      <Crown className="w-3.5 h-3.5" />
                                    </button>
                                  )}
                                </>
                              )}

                              {canKick && (
                                <button
                                  disabled={busy}
                                  onClick={() => void handleKickMember(m.username)}
                                  title={`Remove ${m.username}`}
                                  className="p-1.5 rounded-lg bg-slate-900 hover:bg-rose-600/80 text-slate-400 hover:text-white cursor-pointer"
                                >
                                  <UserMinus className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </div>
              )}
            </>
          )}

          {tab === 'create' && !myCrew && (
            <form onSubmit={e => void handleCreateCrew(e)} className="max-w-2xl mx-auto space-y-4">
              <div className="rounded-2xl bg-slate-950/75 border border-slate-800 p-4 flex items-center gap-4">
                <div
                  style={{ background: `${color}25`, borderColor: color }}
                  className="w-16 h-16 rounded-2xl border-2 flex items-center justify-center text-3xl shrink-0"
                >
                  {emblem}
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span
                      style={{ borderColor: color, color }}
                      className="px-2 py-0.5 rounded bg-slate-900 border font-num text-xs font-extrabold"
                    >
                      [{(tag || 'TAG').toUpperCase()}]
                    </span>
                    <span className="font-display text-lg font-bold text-white truncate">
                      {name || 'Your Run Crew Name'}
                    </span>
                  </div>
                  <div className="text-xs text-slate-400 mt-1 truncate">
                    {description || 'Live preview of your Run Crew badge & colors'}
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-bold uppercase text-slate-400 mb-1">
                    Crew Name (3–24 chars)
                  </label>
                  <input
                    type="text"
                    required
                    minLength={3}
                    maxLength={24}
                    value={name}
                    onChange={e => setName(e.target.value)}
                    placeholder="e.g. Neon Sprinters"
                    className="w-full px-3 py-2 rounded-xl bg-slate-800 border border-slate-700 text-sm text-white focus:outline-none focus:border-cyan-400"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold uppercase text-slate-400 mb-1">
                    Tag (2–5 chars)
                  </label>
                  <input
                    type="text"
                    required
                    minLength={2}
                    maxLength={5}
                    value={tag}
                    onChange={e => setTag(e.target.value.replace(/[^a-zA-Z0-9]/g, '').toUpperCase())}
                    placeholder="NEON"
                    className="w-full px-3 py-2 rounded-xl bg-slate-800 border border-slate-700 font-num text-sm font-bold text-white uppercase focus:outline-none focus:border-cyan-400"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold uppercase text-slate-400 mb-1">
                  Description (Optional)
                </label>
                <input
                  type="text"
                  maxLength={120}
                  value={description}
                  onChange={e => setDescription(e.target.value)}
                  placeholder="Daily grinders & 2x Crew War champions!"
                  className="w-full px-3 py-2 rounded-xl bg-slate-800 border border-slate-700 text-sm text-white focus:outline-none focus:border-cyan-400"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold uppercase text-slate-400 mb-1.5">
                    Pick Crew Emblem
                  </label>
                  <div className="grid grid-cols-6 gap-1.5">
                    {CREW_EMBLEMS.map(e => (
                      <button
                        type="button"
                        key={e.id}
                        onClick={() => {
                          sound.click();
                          setEmblem(e.icon);
                        }}
                        title={e.label}
                        className={`h-10 rounded-xl border text-xl flex items-center justify-center cursor-pointer ${
                          emblem === e.icon
                            ? 'bg-cyan-500/25 border-cyan-400 scale-105'
                            : 'bg-slate-800 border-slate-700 hover:bg-slate-700'
                        }`}
                      >
                        {e.icon}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold uppercase text-slate-400 mb-1.5">
                    Pick Crew Color
                  </label>
                  <div className="grid grid-cols-4 gap-2">
                    {CREW_COLORS.map(c => (
                      <button
                        type="button"
                        key={c}
                        onClick={() => {
                          sound.click();
                          setColor(c);
                        }}
                        style={{ backgroundColor: c }}
                        className={`h-10 rounded-xl border-2 cursor-pointer transition-transform ${
                          color === c ? 'border-white scale-105 shadow-lg' : 'border-slate-900 opacity-80'
                        }`}
                      />
                    ))}
                  </div>
                </div>
              </div>

              <button
                type="submit"
                disabled={busy || name.trim().length < 3 || tag.trim().length < 2}
                className="arcade-btn w-full py-3 rounded-2xl bg-gradient-to-b from-amber-300 to-amber-500 disabled:opacity-45 border-2 border-slate-950 text-slate-950 font-display text-base font-extrabold cursor-pointer shadow-lg"
              >
                {busy ? 'Founding Crew...' : 'Found Run Crew (Free)'}
              </button>
            </form>
          )}
        </div>

        {/* DISCORD-STYLE CREW BOOST MODAL OVERLAY */}
        {boostTarget && (() => {
          const meta = getCrewBoostMeta(boostTarget.boostCount);
          const nextThreshold = meta.nextAt || 10;
          const pct = Math.min(100, Math.round((boostTarget.boostCount / nextThreshold) * 100));
          return (
            <div
              className="fixed inset-0 z-[70] bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-3 animate-modal-backdrop-in"
              onClick={() => setBoostTarget(null)}
            >
              <div
                className="w-full max-w-lg rounded-3xl bg-slate-900 border-[3px] border-fuchsia-400 p-5 text-white shadow-2xl space-y-4 animate-modal-spring-in"
                onClick={e => e.stopPropagation()}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div
                      style={{ background: `${boostTarget.color}25`, borderColor: boostTarget.color }}
                      className="w-11 h-11 rounded-2xl border-2 flex items-center justify-center text-2xl shrink-0"
                    >
                      {boostTarget.emblem}
                    </div>
                    <div className="min-w-0">
                      <h3 className="font-display text-lg font-bold text-fuchsia-300 truncate">
                        Boost [{boostTarget.tag}] {boostTarget.name}
                      </h3>
                      <p className="text-[11px] text-slate-300">
                        Any player can boost any crew — just like Discord Server Boosts!
                      </p>
                    </div>
                  </div>
                  <button
                    onClick={() => setBoostTarget(null)}
                    className="w-8 h-8 rounded-full bg-slate-800 hover:bg-slate-700 flex items-center justify-center cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                {/* Progress Bar & Tier Perks */}
                <div className="rounded-2xl bg-slate-950/85 border border-fuchsia-400/40 p-3.5 space-y-2.5">
                  <div className="flex items-center justify-between text-xs font-bold">
                    <span className="text-fuchsia-200 flex items-center gap-1">
                      <Sparkles className="w-3.5 h-3.5" />
                      {meta.badge || 'Tier 0'} · {boostTarget.boostCount} Boosts
                    </span>
                    <span className="text-slate-400 font-num">
                      {meta.nextAt ? `Next Tier at ${meta.nextAt} Boosts` : 'MAX TIER UNLOCKED'}
                    </span>
                  </div>
                  <div className="h-2.5 rounded-full bg-slate-800 overflow-hidden border border-white/10">
                    <div
                      style={{ width: `${pct}%` }}
                      className="h-full bg-gradient-to-r from-fuchsia-500 via-purple-400 to-amber-300 transition-all"
                    />
                  </div>
                  <div className="grid grid-cols-3 gap-1.5 text-[10px]">
                    <div className={`p-2 rounded-xl border ${meta.level >= 1 ? 'bg-fuchsia-500/20 border-fuchsia-400 text-fuchsia-100' : 'bg-slate-900 border-slate-800 text-slate-400'}`}>
                      <div className="font-bold">⚡ Tier 1 (2+)</div>
                      <div>+15% War Pts · 35 Cap</div>
                    </div>
                    <div className={`p-2 rounded-xl border ${meta.level >= 2 ? 'bg-fuchsia-500/20 border-fuchsia-400 text-fuchsia-100' : 'bg-slate-900 border-slate-800 text-slate-400'}`}>
                      <div className="font-bold">🔥 Tier 2 (5+)</div>
                      <div>+35% War Pts · 50 Cap</div>
                    </div>
                    <div className={`p-2 rounded-xl border ${meta.level >= 3 ? 'bg-amber-400/20 border-amber-400 text-amber-100' : 'bg-slate-900 border-slate-800 text-slate-400'}`}>
                      <div className="font-bold">👑 Tier 3 (10+)</div>
                      <div>+60% War Pts · 75 Cap</div>
                    </div>
                  </div>
                </div>

                {stripeTestSession ? (
                  <div className="rounded-2xl bg-indigo-950/60 border-2 border-indigo-400 p-4 space-y-3 text-center">
                    <div className="font-display font-bold text-base text-indigo-200">
                      Stripe Test Checkout Ready ({stripeTestSession.amountStr} {stripeTestSession.currency})
                    </div>
                    <p className="text-xs text-slate-300">
                      Sending <strong>+{stripeTestSession.amount} Boosts</strong> to {stripeTestSession.crewName}.
                    </p>
                    <div className="flex gap-2 justify-center">
                      {stripeTestSession.checkoutUrl && (
                        <a
                          href={stripeTestSession.checkoutUrl}
                          className="px-3.5 py-2 rounded-xl bg-indigo-500 text-white font-display text-xs font-bold flex items-center gap-1"
                        >
                          <ExternalLink className="w-3.5 h-3.5" /> Open Stripe
                        </a>
                      )}
                      <button
                        disabled={busy}
                        onClick={() => void handleVerifyTestStripeBoost()}
                        className="arcade-btn px-4 py-2 rounded-xl bg-emerald-400 text-slate-950 font-display text-xs font-extrabold cursor-pointer"
                      >
                        {busy ? 'Applying...' : 'Confirm & Apply Boost'}
                      </button>
                      <button
                        onClick={() => setStripeTestSession(null)}
                        className="px-3 py-2 rounded-xl bg-slate-800 text-slate-300 text-xs font-bold cursor-pointer"
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {/* Boost with TC */}
                    <div className="rounded-2xl bg-slate-950/80 border border-sky-400/40 p-3 space-y-2">
                      <div className="font-display text-xs font-bold text-sky-300 uppercase">
                        Boost with Trade Coins (💎 {user.blue})
                      </div>
                      <button
                        disabled={busy || user.blue < 25}
                        onClick={() => void handleBoostWithTc(boostTarget.id, 1)}
                        className="arcade-btn w-full py-2 rounded-xl bg-sky-500 hover:bg-sky-400 disabled:opacity-45 text-slate-950 font-display text-xs font-extrabold cursor-pointer"
                      >
                        +1 Boost · 25 TC
                      </button>
                      <button
                        disabled={busy || user.blue < 100}
                        onClick={() => void handleBoostWithTc(boostTarget.id, 5)}
                        className="arcade-btn w-full py-2 rounded-xl bg-gradient-to-b from-sky-300 to-indigo-500 disabled:opacity-45 text-slate-950 font-display text-xs font-extrabold cursor-pointer"
                      >
                        +5 Boosts (Save 25 TC) · 100 TC
                      </button>
                    </div>

                    {/* Boost with Real Money / Stripe */}
                    <div className="rounded-2xl bg-slate-950/80 border border-fuchsia-400/40 p-3 space-y-2">
                      <div className="font-display text-xs font-bold text-fuchsia-300 uppercase flex items-center gap-1">
                        <CreditCard className="w-3.5 h-3.5" />
                        <span>Real-Money Boost (Stripe)</span>
                      </div>
                      <button
                        disabled={busy}
                        onClick={() => void handleBoostWithStripe(boostTarget, 1)}
                        className="arcade-btn w-full py-2 rounded-xl bg-gradient-to-b from-fuchsia-400 to-purple-600 disabled:opacity-45 text-white font-display text-xs font-extrabold cursor-pointer"
                      >
                        +1 Boost · $1.99
                      </button>
                      <button
                        disabled={busy}
                        onClick={() => void handleBoostWithStripe(boostTarget, 5)}
                        className="arcade-btn w-full py-2 rounded-xl bg-gradient-to-b from-amber-300 to-orange-500 disabled:opacity-45 text-slate-950 font-display text-xs font-extrabold cursor-pointer"
                      >
                        +5 Boosts Pack · $7.99
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>
          );
        })()}
      </div>
    </div>
  );
}
