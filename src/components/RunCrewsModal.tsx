import { useCallback, useEffect, useState } from 'react';
import { Crown, LogOut, Plus, Shield, Swords, Trophy, UserMinus, Users, X } from 'lucide-react';
import type { Socket } from 'socket.io-client';
import { CREW_COLORS, CREW_EMBLEMS } from '../data/catalog';
import type { CrewLeaderboardEntry, RunCrew, UserProfile, WeeklyCycleInfo } from '../types/game';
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

function formatCountdownMs(ms: number): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const d = Math.floor(totalSec / 86400);
  const h = Math.floor((totalSec % 86400) / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  return `${d}d ${String(h).padStart(2, '0')}h ${String(m).padStart(2, '0')}m ${String(s).padStart(2, '0')}s`;
}

export function RunCrewsModal({
  token,
  socket,
  user,
  onUserUpdate,
  onJoinCrewLobby,
  onClose,
}: RunCrewsModalProps) {
  const [crews, setCrews] = useState<CrewLeaderboardEntry[]>([]);
  const [myCrew, setMyCrew] = useState<RunCrew | null>(null);
  const [weeklyCycle, setWeeklyCycle] = useState<WeeklyCycleInfo | null>(null);
  const [tab, setTab] = useState<CrewTab>(user.crewId ? 'my-crew' : 'leaderboard');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [statusMsg, setStatusMsg] = useState<{ text: string; ok: boolean } | null>(null);
  const [confirmLeave, setConfirmLeave] = useState(false);

  // Create form state
  const [name, setName] = useState('');
  const [tag, setTag] = useState('');
  const [emblem, setEmblem] = useState(CREW_EMBLEMS[0].icon);
  const [color, setColor] = useState(CREW_COLORS[0]);
  const [description, setDescription] = useState('');

  const [nowMs, setNowMs] = useState(Date.now());

  const flash = useCallback((text: string, ok = true) => {
    setStatusMsg({ text, ok });
    window.setTimeout(() => {
      setStatusMsg(cur => (cur?.text === text ? null : cur));
    }, 3600);
  }, []);

  const refreshCrews = useCallback(async () => {
    try {
      const res = await apiFetch<{
        crews: CrewLeaderboardEntry[];
        myCrew: RunCrew | null;
        weeklyCycle?: WeeklyCycleInfo;
      }>('/api/crews', { token });
      setCrews(res.crews || []);
      setMyCrew(res.myCrew || null);
      if (res.weeklyCycle) setWeeklyCycle(res.weeklyCycle);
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
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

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
      if (res.state) {
        setCrews(res.state.crews || []);
        setMyCrew(res.state.myCrew || null);
        if (res.state.weeklyCycle) setWeeklyCycle(res.state.weeklyCycle);
      }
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

  const handleJoinCrew = async (crewId: string) => {
    if (busy) return;
    setBusy(true);
    try {
      const res = await apiFetch<{
        user?: UserProfile;
        state?: { crews: CrewLeaderboardEntry[]; myCrew: RunCrew | null };
      }>('/api/crews/join', {
        method: 'POST',
        token,
        body: { crewId },
      });
      sound.buy();
      if (res.user) onUserUpdate(res.user);
      if (res.state) {
        setCrews(res.state.crews || []);
        setMyCrew(res.state.myCrew || null);
      }
      setTab('my-crew');
      flash('Joined Run Crew!', true);
    } catch (err) {
      sound.errorBuzz();
      flash(err instanceof Error ? err.message : 'Could not join crew.', false);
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
      if (res.state) {
        setCrews(res.state.crews || []);
        setMyCrew(res.state.myCrew || null);
      }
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
      if (res.state) {
        setCrews(res.state.crews || []);
        setMyCrew(res.state.myCrew || null);
      }
      flash(`Removed ${memberUsername} from crew.`, true);
    } catch (err) {
      sound.errorBuzz();
      flash(err instanceof Error ? err.message : 'Failed to remove member.', false);
    } finally {
      setBusy(false);
    }
  };

  const remainingMs = weeklyCycle ? Math.max(0, weeklyCycle.endsAt - nowMs) : 0;
  const isLeader = Boolean(myCrew && myCrew.leaderUsername.toLowerCase() === user.username.toLowerCase());

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-md flex items-center justify-center p-2.5 sm:p-5 select-none">
      <div className="w-full max-w-5xl max-h-[93dvh] rounded-3xl bg-slate-900 border-[4px] border-cyan-400 text-white shadow-2xl flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-4 sm:px-5 py-3.5 bg-gradient-to-r from-slate-900 via-cyan-950/60 to-slate-900 border-b border-slate-700 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-2xl bg-cyan-500/20 border-2 border-cyan-400 flex items-center justify-center text-cyan-300 shrink-0">
              <Shield className="w-6 h-6" />
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="font-display text-xl sm:text-2xl font-bold text-cyan-300 leading-none">
                  Run Crews &amp; Weekly Wars
                </h2>
                {weeklyCycle && (
                  <span className="px-2.5 py-0.5 rounded-full bg-amber-400/15 border border-amber-400/50 text-[11px] font-num font-bold text-amber-300">
                    War Ends: {formatCountdownMs(remainingMs)}
                  </span>
                )}
              </div>
              <p className="text-xs text-slate-300 mt-1">
                Earn War Points from solo runs, Daily Missions, and <strong className="text-cyan-300">2x points</strong> in the Run Crew MP lobby!
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {onJoinCrewLobby && (
              <button
                onClick={() => {
                  sound.click();
                  onJoinCrewLobby();
                  onClose();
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
                onClose();
              }}
              aria-label="Close Run Crews"
              className="arcade-btn w-9 h-9 rounded-full bg-red-600 border-2 border-slate-950 text-white flex items-center justify-center cursor-pointer"
            >
              <X className="w-4 h-4 stroke-[3]" />
            </button>
          </div>
        </div>

        {/* Weekly War Top-3 Prizes Banner */}
        <div className="px-4 sm:px-5 py-2 bg-slate-950/80 border-b border-slate-800 flex flex-wrap items-center justify-between gap-2 text-xs">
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
        <div className="px-4 sm:px-5 py-2.5 bg-slate-900 border-b border-slate-800 flex flex-wrap items-center gap-2">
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
            <span>Crew Wars Rankings ({crews.length})</span>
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

        {statusMsg && (
          <div
            className={`mx-4 sm:mx-5 mt-3 px-3.5 py-2 rounded-xl border text-xs font-bold ${
              statusMsg.ok
                ? 'bg-emerald-500/15 border-emerald-400/60 text-emerald-200'
                : 'bg-rose-500/15 border-rose-400/60 text-rose-200'
            }`}
          >
            {statusMsg.text}
          </div>
        )}

        {/* Body */}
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
                    return (
                      <div
                        key={c.id}
                        style={{ borderColor: isMine ? '#22d3ee' : `${c.color}66` }}
                        className={`rounded-2xl border-2 p-3 sm:p-3.5 flex flex-wrap items-center justify-between gap-3 ${
                          isMine ? 'bg-cyan-950/45' : 'bg-slate-800/80'
                        }`}
                      >
                        <div className="flex items-center gap-3 min-w-0 flex-1">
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
                            className="w-12 h-12 rounded-2xl border-2 flex items-center justify-center text-2xl shrink-0"
                          >
                            {c.emblem}
                          </div>

                          <div className="min-w-0">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span
                                style={{ borderColor: c.color, color: c.color }}
                                className="px-2 py-0.5 rounded bg-slate-950 border font-num text-xs font-extrabold"
                              >
                                [{c.tag}]
                              </span>
                              <h3 className="font-display text-base sm:text-lg font-bold text-white truncate">
                                {c.name}
                              </h3>
                              {isMine && (
                                <span className="px-2 py-0.5 rounded bg-cyan-400 text-slate-950 text-[10px] font-extrabold">
                                  YOUR CREW
                                </span>
                              )}
                            </div>
                            <div className="text-xs text-slate-300 truncate mt-0.5">
                              {c.description || `Led by ${c.leaderUsername}`}
                            </div>
                            <div className="flex items-center gap-2 mt-1 text-[11px] text-slate-400 font-num">
                              <span>👥 {c.memberCount} / 25</span>
                              <span>·</span>
                              <span>👑 {c.leaderUsername}</span>
                              {c.topMembers.length > 0 && (
                                <>
                                  <span>·</span>
                                  <span className="text-slate-300">
                                    MVP: {c.topMembers[0].username} ({c.topMembers[0].weeklyPoints} pts)
                                  </span>
                                </>
                              )}
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center gap-3 shrink-0 ml-auto">
                          <div className="text-right">
                            <div className="text-[10px] uppercase font-bold text-amber-300">Weekly War</div>
                            <div className="font-num text-lg font-extrabold text-amber-300">
                              {c.weeklyPoints.toLocaleString()} pts
                            </div>
                            <div className="text-[10px] text-slate-400 font-num">
                              All-time: {c.totalPoints.toLocaleString()}
                            </div>
                          </div>

                          {!myCrew && c.memberCount < 25 && (
                            <button
                              disabled={busy}
                              onClick={() => void handleJoinCrew(c.id)}
                              className="arcade-btn px-3.5 py-2 rounded-xl bg-emerald-400 hover:bg-emerald-300 border-2 border-slate-950 text-slate-950 font-display text-xs font-extrabold cursor-pointer"
                            >
                              Join Crew
                            </button>
                          )}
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
                    Join a top-ranked crew or create your own to compete in Weekly Crew Wars!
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
                        {myCrew.emblem}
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
                        </div>
                        <p className="text-xs text-slate-300 mt-1">
                          {myCrew.description || 'Racing together to top the Weekly Crew Wars!'}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-3">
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

                  {/* Roster */}
                  <div>
                    <div className="text-xs font-extrabold uppercase tracking-wider text-slate-400 mb-2">
                      Crew Roster ({myCrew.members.length} / 25)
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {[...myCrew.members]
                        .sort((a, b) => b.weeklyPoints - a.weeklyPoints)
                        .map(m => {
                          const isSelf = m.username.toLowerCase() === user.username.toLowerCase();
                          return (
                            <div
                              key={m.username}
                              className="rounded-xl bg-slate-800/80 border border-slate-700 px-3 py-2.5 flex items-center justify-between gap-2"
                            >
                              <div className="flex items-center gap-2.5 min-w-0">
                                <SkinThumb skinId={m.skin} size={34} />
                                <div className="min-w-0">
                                  <div className="flex items-center gap-1.5">
                                    <span className="font-display font-bold text-sm text-white truncate">
                                      {m.username}
                                    </span>
                                    {m.role === 'leader' && (
                                      <span className="px-1.5 py-0.2 rounded bg-amber-400/20 border border-amber-400/50 text-amber-300 text-[10px] font-bold flex items-center gap-0.5">
                                        <Crown className="w-2.5 h-2.5" /> Leader
                                      </span>
                                    )}
                                  </div>
                                  <div className="text-[11px] font-num text-slate-400">
                                    Lv.{m.level} · Weekly: <strong className="text-cyan-300">{m.weeklyPoints}</strong> · Total: {m.totalPoints}
                                  </div>
                                </div>
                              </div>

                              {isLeader && !isSelf && (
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
      </div>
    </div>
  );
}
