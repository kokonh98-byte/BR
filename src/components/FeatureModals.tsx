import { useEffect, useState } from 'react';
import { Award, CheckCircle2, Lock, Music, ShieldAlert, Volume2, VolumeX, X } from 'lucide-react';
import {
  ACHIEVEMENTS,
  MYSTERY_PACK_CATEGORIES,
  MYSTERY_PACK_IMAGE_URL,
  getAchievementBadgeMeta,
  getEffectiveMysteryPacks,
  getPackCategoryColor,
  getUserOwnedMysteryPacks,
  subscribeCatalog,
} from '../data/catalog';
import type { AchievementBadgeTier, TradeItemRef, UserProfile } from '../types/game';
import { apiFetch, resolveServerUrl } from '../utils/api';
import { sound } from '../utils/sound';
import { DailyCheckInModal } from './DailyCheckInModal';
import { ItemVisualTile } from './ItemVisualTile';
import type { ActiveModal } from './MainMenu';
import { useSpringClose } from '../hooks/useSpringClose';

interface FeatureModalsProps {
  modal: Exclude<ActiveModal, null | 'friends' | 'crews' | 'shop' | 'leaderboard' | 'missions' | 'profile' | 'luckySpin' | 'career'>;
  user: UserProfile;
  token: string;
  onUserUpdate: (u: UserProfile) => void;
  onClose: () => void;
  onLogout: () => void;
  onOpenAdmin: () => void;
}

export function FeatureModals({
  modal,
  user,
  token,
  onUserUpdate,
  onClose,
  onLogout,
  onOpenAdmin,
}: FeatureModalsProps) {
  const { handleClose, backdropClass, panelClass } = useSpringClose(onClose);
  const [packReward, setPackReward] = useState<{
    kind: string;
    id: string;
    name: string;
    rarity: string;
    duplicate: boolean;
    bonusGold: number;
    bonusBlue?: number;
    bonusPowerUp: string;
    openedPack?: { id: string; name: string; category: string };
  } | null>(null);
  const [reportTarget, setReportTarget] = useState('');
  const [reportReason, setReportReason] = useState('');
  const [msg, setMsg] = useState('');
  const [achFilter, setAchFilter] = useState<'all' | 'earned' | 'locked' | AchievementBadgeTier>('all');
  const [masterVol, setMasterVol] = useState(() => Math.round(sound.masterVolume * 100));
  const [musicVol, setMusicVol] = useState(() => Math.round(sound.musicVolume * 100));
  const [sfxVol, setSfxVol] = useState(() => Math.round(sound.sfxVolume * 100));
  const [uiVol, setUiVol] = useState(() => Math.round(sound.uiVolume * 100));
  const [musicOn, setMusicOn] = useState(() => sound.musicEnabled);
  const [sfxOn, setSfxOn] = useState(() => sound.sfxEnabled);
  const [masterMuted, setMasterMuted] = useState(() => sound.masterMuted);
  const [, setCatTick] = useState(0);

  useEffect(() => subscribeCatalog(() => setCatTick(v => v + 1)), []);

  useEffect(() => {
    if (modal === 'settings') {
      setMasterVol(Math.round(sound.masterVolume * 100));
      setMusicVol(Math.round(sound.musicVolume * 100));
      setSfxVol(Math.round(sound.sfxVolume * 100));
      setUiVol(Math.round(sound.uiVolume * 100));
      setMusicOn(sound.musicEnabled);
      setSfxOn(sound.sfxEnabled);
      setMasterMuted(sound.masterMuted);
    }
  }, [modal]);

  if (modal === 'streak') {
    return (
      <DailyCheckInModal
        user={user}
        token={token}
        onUserUpdate={onUserUpdate}
        onClose={onClose}
      />
    );
  }

  function flash(text: string) {
    setMsg(text);
    window.setTimeout(() => setMsg(prev => (prev === text ? '' : prev)), 2600);
  }

  async function handleOpenPack(packId?: string) {
    try {
      const res = await apiFetch<{
        user: UserProfile;
        reward: {
          kind: string;
          id: string;
          name: string;
          rarity: string;
          duplicate: boolean;
          bonusGold: number;
          bonusBlue?: number;
          bonusPowerUp: string;
          openedPack?: { id: string; name: string; category: string };
        };
      }>('/api/pack/open', {
        method: 'POST',
        token,
        body: packId ? { packId } : {},
      });
      sound.powerup();
      onUserUpdate(res.user);
      setPackReward(res.reward);
    } catch (err) {
      flash(err instanceof Error ? err.message : 'No packs to open');
    }
  }


  async function handleSubmitReport(e: React.FormEvent) {
    e.preventDefault();
    try {
      await apiFetch('/api/report-player', {
        method: 'POST',
        token,
        body: { target: reportTarget, reason: reportReason },
      });
      sound.click();
      setReportTarget('');
      setReportReason('');
      flash('Report submitted to moderators.');
    } catch (err) {
      flash(err instanceof Error ? err.message : 'Failed to submit report');
    }
  }

  const headerTitle: Record<Exclude<typeof modal, 'streak'>, string> = {
    packs: 'Mystery Packs',
    achievements: `Achievements (${user.achievements.length} / 31)`,
    report: 'Report Player',
    settings: 'Game Settings',
  };

  return (
    <div
      className={`fixed inset-0 z-40 bg-black/60 backdrop-blur-md flex items-center justify-center p-2.5 sm:p-6 ${backdropClass}`}
      onClick={handleClose}
    >
      <div
        className={`w-full max-w-[680px] max-h-[92dvh] flex flex-col rounded-2xl bg-slate-900 border-[4px] border-amber-400 text-white shadow-2xl overflow-hidden ${panelClass}`}
        onClick={e => e.stopPropagation()}
      >
        {/* Header */}
        <div className="bg-gradient-to-b from-slate-800 to-slate-900 border-b-2 border-slate-700 px-5 py-3 flex items-center justify-between">
          <h2 className="font-display text-2xl font-bold text-amber-300">{headerTitle[modal]}</h2>
          <button
            onClick={() => { sound.click(); handleClose(); }}
            className="arcade-btn w-8 h-8 rounded-full bg-red-600 border-2 border-slate-950 text-white flex items-center justify-center cursor-pointer"
          >
            <X className="w-4 h-4 stroke-[3]" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4 game-scroll">
          {msg && (
            <div className="px-4 py-2 rounded-xl bg-emerald-500/20 border border-emerald-400 text-emerald-300 text-xs font-bold text-center">
              {msg}
            </div>
          )}

          {/* MYSTERY PACKS (Multi-Category Open & Tradeable Inventory Packs) */}
          {modal === 'packs' && (() => {
            const ownedPacks = getUserOwnedMysteryPacks(user);
            const allPacks = getEffectiveMysteryPacks(false);
            return (
              <div className="space-y-4">
                <div className="rounded-2xl bg-gradient-to-br from-purple-900/70 to-indigo-950 border-2 border-purple-400 p-4 text-center">
                  <div className="font-display text-xl font-bold">
                    Total Owned Mystery Packs: <span className="font-num text-amber-300">{user.packs}</span>
                  </div>
                  <p className="text-xs text-purple-200 mt-1">
                    Open category crates to win Skins, Outfits, Backgrounds, Pets &amp; PowerUps — or trade Mystery Packs with players!
                  </p>
                </div>

                {ownedPacks.length > 0 ? (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {ownedPacks.map(({ pack, qty }) => {
                      const catMeta = MYSTERY_PACK_CATEGORIES.find(c => c.id === pack.category);
                      const accent = pack.color || getPackCategoryColor(pack.category);
                      return (
                        <div
                          key={pack.id}
                          style={{ borderColor: accent }}
                          className="rounded-2xl bg-slate-950/85 border-2 p-3.5 flex items-center justify-between gap-3 shadow-lg"
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            <div
                              style={{ borderColor: accent }}
                              className="relative w-14 h-14 rounded-xl border-2 overflow-hidden bg-slate-900 shrink-0"
                            >
                              <img
                                src={resolveServerUrl(pack.imageUrl || MYSTERY_PACK_IMAGE_URL)}
                                alt={pack.name}
                                crossOrigin="anonymous"
                                decoding="async"
                                referrerPolicy="no-referrer"
                                className="w-full h-full object-cover"
                              />
                              <span className="absolute bottom-0 right-0 px-1 bg-black/85 text-amber-300 font-num text-[10px] font-extrabold rounded-tl">
                                ×{qty}
                              </span>
                            </div>
                            <div className="min-w-0">
                              <div className="font-display text-sm font-bold text-white truncate">{pack.name}</div>
                              <span
                                style={{ backgroundColor: `${accent}33`, borderColor: accent }}
                                className="inline-block mt-0.5 px-1.5 py-0.5 rounded border text-[9px] font-black uppercase text-white"
                              >
                                {catMeta?.label || pack.category}
                              </span>
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => handleOpenPack(pack.id)}
                            className="arcade-btn px-3.5 py-2 rounded-xl bg-gradient-to-b from-amber-300 to-amber-500 border-2 border-slate-950 text-slate-950 font-display text-xs font-extrabold cursor-pointer shrink-0 whitespace-nowrap"
                          >
                            Open 1
                          </button>
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <div className="rounded-2xl bg-slate-950/75 border border-slate-700 p-5 text-center space-y-2">
                    <img
                      src={resolveServerUrl(MYSTERY_PACK_IMAGE_URL)}
                      alt="Mystery Pack"
                      crossOrigin="anonymous"
                      decoding="async"
                      referrerPolicy="no-referrer"
                      className="w-16 h-16 mx-auto rounded-xl border border-amber-400/60 object-cover opacity-75"
                    />
                    <div className="font-display text-base font-bold text-slate-300">No Mystery Packs in Inventory</div>
                    <div className="text-[11px] text-slate-400">
                      Available crate tiers ({allPacks.length}):{' '}
                      {MYSTERY_PACK_CATEGORIES.map(c => c.label).join(' · ')}
                    </div>
                  </div>
                )}

                {packReward && (
                  <div className="rounded-2xl bg-slate-800 border-2 border-amber-400 p-4 flex items-center justify-between gap-2">
                    <div className="flex items-center gap-3">
                      <ItemVisualTile
                        item={{
                          kind: packReward.kind as TradeItemRef['kind'],
                          id: packReward.id,
                          name: packReward.name,
                        }}
                        size="md"
                      />
                      <div>
                        {packReward.openedPack && (
                          <div className="text-[10px] font-bold uppercase text-purple-300">
                            Opened {packReward.openedPack.name} ({packReward.openedPack.category})
                          </div>
                        )}
                        <div className="font-display text-lg font-bold text-amber-300">{packReward.name}</div>
                        <div className="text-xs text-slate-300 capitalize">
                          {packReward.rarity} {packReward.kind}
                          {packReward.bonusPowerUp && packReward.bonusPowerUp !== 'xp' ? ` · +1 ${packReward.bonusPowerUp}` : ''}
                          {packReward.bonusBlue ? ` · +${packReward.bonusBlue} 💎` : ''}
                        </div>
                      </div>
                    </div>
                    <div className="text-xs font-bold text-emerald-400 shrink-0 text-right">
                      {packReward.duplicate
                        ? `Duplicate! +${packReward.bonusGold} 🪙`
                        : packReward.bonusGold > 0
                          ? `NEW UNLOCK! +${packReward.bonusGold} 🪙`
                          : 'NEW UNLOCK!'}
                    </div>
                  </div>
                )}

                <div className="rounded-xl bg-slate-950/75 border border-purple-500/40 px-3.5 py-2.5 text-center text-xs font-bold text-purple-200">
                  Buy Normal, Prem, Rare, Event &amp; Ultra Mystery Packs in Shop, or win them from Lucky Spin &amp; Trades!
                </div>
              </div>
            );
          })()}

          {/* ACHIEVEMENT BADGE SYSTEM */}
          {modal === 'achievements' && (() => {
            const earnedSet = new Set(user.achievements || []);
            const earnedCount = ACHIEVEMENTS.filter(a => earnedSet.has(a.id)).length;
            const totalBonusGoldEarned = ACHIEVEMENTS.filter(a => earnedSet.has(a.id)).reduce(
              (sum, a) => sum + a.rewardGold,
              0,
            );
            const totalBonusGoldAvailable = ACHIEVEMENTS.reduce((sum, a) => sum + a.rewardGold, 0);
            const filtered = ACHIEVEMENTS.filter(a => {
              const earned = earnedSet.has(a.id);
              const meta = getAchievementBadgeMeta(a);
              if (achFilter === 'earned') return earned;
              if (achFilter === 'locked') return !earned;
              if (achFilter !== 'all') return meta.tier === achFilter;
              return true;
            });

            return (
              <div className="space-y-3">
                <div className="rounded-2xl bg-gradient-to-br from-slate-800/90 via-slate-900 to-amber-950/35 border border-amber-400/40 p-3.5 flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2 font-display text-base font-extrabold text-amber-300">
                      <Award className="w-5 h-5 text-amber-400" />
                      <span>Achievement Badges: {earnedCount} / {ACHIEVEMENTS.length}</span>
                    </div>
                    <div className="text-[11px] text-slate-300 mt-0.5">
                      Unlock milestone badges automatically to earn bonus Gold Coins &amp; XP!
                    </div>
                  </div>
                  <div className="text-right">
                    <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Bonus Gold Earned</div>
                    <div className="font-num text-sm font-black text-amber-300">
                      {totalBonusGoldEarned.toLocaleString()} / {totalBonusGoldAvailable.toLocaleString()} 🪙
                    </div>
                  </div>
                </div>

                {/* Filter tabs */}
                <div className="flex flex-wrap gap-1.5">
                  {(
                    [
                      { id: 'all', label: 'All' },
                      { id: 'earned', label: `Earned (${earnedCount})` },
                      { id: 'locked', label: `In Progress (${ACHIEVEMENTS.length - earnedCount})` },
                      { id: 'diamond', label: 'Diamond' },
                      { id: 'gold', label: 'Gold' },
                      { id: 'silver', label: 'Silver' },
                      { id: 'bronze', label: 'Bronze' },
                    ] as const
                  ).map(btn => (
                    <button
                      key={btn.id}
                      type="button"
                      onClick={() => {
                        sound.click();
                        setAchFilter(btn.id);
                      }}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border transition cursor-pointer ${
                        achFilter === btn.id
                          ? 'bg-amber-400 text-slate-950 border-amber-300 shadow'
                          : 'bg-slate-800/80 text-slate-300 border-slate-700 hover:bg-slate-700'
                      }`}
                    >
                      {btn.label}
                    </button>
                  ))}
                </div>

                <div className="space-y-2">
                  {filtered.map(a => {
                    const earned = earnedSet.has(a.id);
                    const meta = getAchievementBadgeMeta(a);
                    const prog = a.progress ? a.progress(user) : { current: earned ? 1 : 0, target: 1 };
                    const clamped = Math.min(prog.target, Math.max(0, prog.current || 0));
                    const pct = prog.target > 0 ? Math.min(100, Math.round((clamped / prog.target) * 100)) : 0;

                    return (
                      <div
                        key={a.id}
                        className={`flex items-center justify-between gap-3 rounded-xl px-3.5 py-2.5 border transition ${
                          earned
                            ? 'bg-slate-950/90 border-emerald-500/50 shadow-md'
                            : 'bg-slate-800/60 border-slate-700/80 opacity-90'
                        }`}
                      >
                        <div className="flex items-center gap-3 min-w-0 flex-1">
                          <div
                            className={`relative w-11 h-11 rounded-xl border-2 flex items-center justify-center shrink-0 text-xl ${
                              earned
                                ? `${meta.bgClass} ${meta.borderClass} ${meta.glowClass}`
                                : 'bg-slate-800 border-slate-700 text-slate-500 grayscale'
                            }`}
                          >
                            <span>{meta.icon}</span>
                            {earned ? (
                              <CheckCircle2 className="w-4 h-4 text-emerald-300 bg-slate-950 rounded-full absolute -bottom-1 -right-1" />
                            ) : (
                              <Lock className="w-3.5 h-3.5 text-slate-300 bg-slate-900 rounded-full p-0.5 absolute -bottom-1 -right-1" />
                            )}
                          </div>

                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="font-display text-sm font-bold text-white truncate">{a.name}</span>
                              <span
                                className={`px-1.5 py-0.5 rounded text-[9px] font-black uppercase border ${
                                  earned
                                    ? `${meta.borderClass} ${meta.badgeText} bg-slate-900/90`
                                    : 'border-slate-700 text-slate-400 bg-slate-900/60'
                                }`}
                              >
                                {meta.label}
                              </span>
                            </div>
                            <div className="text-xs text-slate-300">{a.desc}</div>
                            <div className="mt-1.5 flex items-center gap-2">
                              <div className="flex-1 h-1.5 rounded-full bg-slate-950 border border-slate-800 overflow-hidden">
                                <div
                                  className={`h-full transition-all ${
                                    earned ? 'bg-emerald-400' : 'bg-amber-400/80'
                                  }`}
                                  style={{ width: `${earned ? 100 : pct}%` }}
                                />
                              </div>
                              <span className="font-num text-[10px] font-bold text-slate-300 shrink-0">
                                {earned ? 'UNLOCKED' : `${clamped.toLocaleString()} / ${prog.target.toLocaleString()}`}
                              </span>
                            </div>
                          </div>
                        </div>

                        <div className="text-right font-num text-xs font-bold shrink-0">
                          <div className="text-amber-300">+{a.rewardGold} 🪙</div>
                          <div className="text-lime-400">+{a.rewardXp} XP</div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })()}


          {/* REPORT PLAYER */}
          {modal === 'report' && (
            <form onSubmit={handleSubmitReport} className="space-y-3">
              <div className="flex items-center gap-2 text-xs text-slate-300 bg-slate-800 p-3 rounded-xl">
                <ShieldAlert className="w-5 h-5 text-rose-400 shrink-0" />
                <span>Report abusive usernames or suspicious behavior to moderators.</span>
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-300 mb-1">Player Username</label>
                <input
                  type="text"
                  required
                  value={reportTarget}
                  onChange={e => setReportTarget(e.target.value)}
                  placeholder="Enter username"
                  className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-700 text-sm text-white"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-300 mb-1">Reason</label>
                <textarea
                  rows={3}
                  required
                  value={reportReason}
                  onChange={e => setReportReason(e.target.value)}
                  placeholder="Describe the issue..."
                  className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-700 text-sm text-white"
                />
              </div>
              <button
                type="submit"
                className="arcade-btn w-full py-2.5 rounded-xl bg-rose-600 font-display font-bold text-base cursor-pointer"
              >
                Submit Report
              </button>
            </form>
          )}

          {/* SETTINGS */}
          {modal === 'settings' && (
            <div className="space-y-3">
              <div className="rounded-xl bg-slate-800 border border-slate-700 p-4 flex items-center justify-between">
                <div>
                  <div className="font-display font-bold">Signed in as {user.username}</div>
                  <div className="text-xs text-slate-400">
                    {user.isGuest ? 'Guest session' : 'Registered account'} · Level {user.level} · 🔥 {user.loginStreak || 1}d streak
                  </div>
                </div>
                <button
                  onClick={() => { sound.click(); onLogout(); }}
                  className="arcade-btn px-4 py-2 rounded-lg bg-rose-600 text-xs font-bold cursor-pointer"
                >
                  Log Out
                </button>
              </div>

              <div className="rounded-xl bg-slate-800 border border-slate-700 p-4 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="font-display font-bold text-sm">Audio Settings</div>
                  <button
                    type="button"
                    onClick={() => {
                      const next = !masterMuted;
                      sound.setMasterMuted(next);
                      setMasterMuted(next);
                      if (!next) sound.click();
                    }}
                    className={`px-3 py-1 rounded-lg border text-[11px] font-extrabold uppercase tracking-wider flex items-center gap-1.5 cursor-pointer transition ${
                      masterMuted
                        ? 'bg-rose-500/25 border-rose-400/70 text-rose-200 hover:bg-rose-500/35'
                        : 'bg-slate-900 border-slate-600 text-slate-200 hover:bg-slate-700'
                    }`}
                  >
                    {masterMuted ? <VolumeX className="w-3.5 h-3.5 text-rose-300" /> : <Volume2 className="w-3.5 h-3.5 text-emerald-400" />}
                    {masterMuted ? 'Unmute All' : 'Mute All'}
                  </button>
                </div>
                <div className={`space-y-1.5 transition-opacity ${masterMuted ? 'opacity-50' : ''}`}>
                  <div className="flex items-center justify-between text-xs text-slate-300">
                    <span className="flex items-center gap-1.5">
                      <Music className="w-3.5 h-3.5 text-sky-400" />
                      Music Volume
                    </span>
                    <div className="flex items-center gap-2">
                      <span className="font-num font-bold text-sky-300">
                        {masterMuted ? 'All Muted' : musicOn && musicVol > 0 ? `${musicVol}%` : 'Muted'}
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          const next = !musicOn;
                          if (masterMuted && next) {
                            sound.setMasterMuted(false);
                            setMasterMuted(false);
                          }
                          setMusicOn(next);
                          if (next && musicVol === 0) {
                            setMusicVol(50);
                            sound.setMusicVolume(0.5);
                          } else {
                            sound.setMusic(next);
                          }
                        }}
                        className={`px-2 py-0.5 rounded text-[10px] font-bold cursor-pointer ${
                          !masterMuted && musicOn && musicVol > 0 ? 'bg-sky-500 text-slate-950' : 'bg-slate-700 text-slate-300'
                        }`}
                      >
                        {!masterMuted && musicOn && musicVol > 0 ? 'ON' : 'OFF'}
                      </button>
                    </div>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={musicVol}
                    onChange={e => {
                      const val = Number(e.target.value);
                      setMusicVol(val);
                      if (masterMuted && val > 0) {
                        sound.setMasterMuted(false);
                        setMasterMuted(false);
                      }
                      setMusicOn(val > 0);
                      sound.setMusicVolume(val / 100);
                    }}
                    className="w-full accent-sky-400 cursor-pointer"
                  />
                </div>
                <div className={`space-y-1.5 transition-opacity ${masterMuted ? 'opacity-50' : ''}`}>
                  <div className="flex items-center justify-between text-xs text-slate-300">
                    <span className="flex items-center gap-1.5">
                      {!masterMuted && sfxOn && sfxVol > 0 ? (
                        <Volume2 className="w-3.5 h-3.5 text-emerald-400" />
                      ) : (
                        <VolumeX className="w-3.5 h-3.5 text-slate-400" />
                      )}
                      Sound Effects Volume
                    </span>
                    <div className="flex items-center gap-2">
                      <span className="font-num font-bold text-emerald-300">
                        {masterMuted ? 'All Muted' : sfxOn && sfxVol > 0 ? `${sfxVol}%` : 'Muted'}
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          const next = !sfxOn;
                          if (masterMuted && next) {
                            sound.setMasterMuted(false);
                            setMasterMuted(false);
                          }
                          setSfxOn(next);
                          if (next && sfxVol === 0) {
                            setSfxVol(80);
                            sound.setSfxVolume(0.8);
                          } else {
                            sound.setSfxEnabled(next);
                          }
                          if (next) sound.click();
                        }}
                        className={`px-2 py-0.5 rounded text-[10px] font-bold cursor-pointer ${
                          !masterMuted && sfxOn && sfxVol > 0 ? 'bg-emerald-500 text-slate-950' : 'bg-slate-700 text-slate-300'
                        }`}
                      >
                        {!masterMuted && sfxOn && sfxVol > 0 ? 'ON' : 'OFF'}
                      </button>
                    </div>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={sfxVol}
                    onChange={e => {
                      const val = Number(e.target.value);
                      setSfxVol(val);
                      if (masterMuted && val > 0) {
                        sound.setMasterMuted(false);
                        setMasterMuted(false);
                      }
                      setSfxOn(val > 0);
                      sound.setSfxVolume(val / 100);
                    }}
                    onMouseUp={() => sound.coin(false)}
                    onTouchEnd={() => sound.coin(false)}
                    className="w-full accent-emerald-400 cursor-pointer"
                  />
                </div>
                <div className={`space-y-1.5 transition-opacity ${masterMuted ? 'opacity-50' : ''}`}>
                  <div className="flex items-center justify-between text-xs text-slate-300">
                    <span>UI Feedback Clicks</span>
                    <span className="font-num font-bold text-fuchsia-300">
                      {masterMuted ? 'All Muted' : uiVol > 0 ? `${uiVol}%` : 'Muted'}
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={uiVol}
                    onChange={e => {
                      const val = Number(e.target.value);
                      setUiVol(val);
                      if (masterMuted && val > 0) {
                        sound.setMasterMuted(false);
                        setMasterMuted(false);
                      }
                      sound.setUiVolume(val / 100);
                    }}
                    onMouseUp={() => sound.click()}
                    onTouchEnd={() => sound.click()}
                    className="w-full accent-fuchsia-400 cursor-pointer"
                  />
                </div>
                <div className="space-y-1.5 pt-2 border-t border-slate-700/80">
                  <div className="flex items-center justify-between text-xs text-slate-300">
                    <span>Master Output Volume</span>
                    <span className="font-num font-bold text-amber-300">
                      {masterMuted ? 'Muted' : `${masterVol}%`}
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={masterMuted ? 0 : masterVol}
                    onChange={e => {
                      const val = Number(e.target.value);
                      setMasterVol(val);
                      sound.setMasterVolume(val / 100);
                      setMasterMuted(val <= 0);
                    }}
                    className="w-full accent-amber-400 cursor-pointer"
                  />
                </div>
                <button
                  type="button"
                  onClick={() => {
                    if (masterMuted) {
                      sound.setMasterMuted(false);
                      setMasterMuted(false);
                    }
                    sound.coin(true);
                  }}
                  className="w-full py-1.5 rounded-lg bg-slate-900 hover:bg-slate-700 border border-slate-600/80 text-xs font-bold text-amber-300 cursor-pointer"
                >
                  Test Sound Effect
                </button>
              </div>

              <div className="rounded-xl bg-slate-800 border border-slate-700 p-4 flex items-center justify-between">
                <div>
                  <div className="font-display font-bold">Fullscreen Mode</div>
                  <div className="text-xs text-slate-400">Toggle immersive arcade viewport</div>
                </div>
                <button
                  onClick={() => {
                    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
                    else document.documentElement.requestFullscreen().catch(() => {});
                  }}
                  className="arcade-btn px-4 py-2 rounded-lg bg-sky-600 text-xs font-bold cursor-pointer"
                >
                  Toggle Fullscreen
                </button>
              </div>

              <div className="rounded-xl bg-slate-800 border border-slate-700 p-4 flex items-center justify-between">
                <div>
                  <div className="font-display font-bold">Server Administration</div>
                  <div className="text-xs text-slate-400">Manage all players, items, live world &amp; settings</div>
                </div>
                <button
                  onClick={() => { sound.click(); onOpenAdmin(); }}
                  className="arcade-btn px-4 py-2 rounded-lg bg-amber-500 text-slate-950 text-xs font-bold cursor-pointer"
                >
                  Open Admin Panel
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
