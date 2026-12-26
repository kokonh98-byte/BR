import { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Coins,
  Film,
  KeyRound,
  Landmark,
  Lock,
  Palette,
  PawPrint,
  Shield,
  Sparkles,
  User as UserIcon,
  X,
} from 'lucide-react';
import {
  ACHIEVEMENTS,
  DOGS,
  getAchievementBadgeMeta,
  getEffectiveAvatarFrames,
  getSkinDef,
  isUserFrameOwned,
  subscribeCatalog,
  xpForNextLevel,
} from '../data/catalog';
import type { AvatarFrameId, CustomAvatarFrameDef, CustomSkinColors, UserProfile } from '../types/game';
import { apiFetch } from '../utils/api';
import { sound } from '../utils/sound';
import { CharacterPreview } from './CharacterPreview';
import { StaffRankBadge, copyPlayerIdToClipboard, formatPlayerId } from './RankBadge';
import { useSpringClose } from '../hooks/useSpringClose';
import {
  PolarAngleAxis,
  PolarGrid,
  PolarRadiusAxis,
  Radar,
  RadarChart,
  ResponsiveContainer,
  Tooltip,
} from 'recharts';
import {
  TITLE_BADGES,
  VICTORY_ANIMS,
  getTitleBadgeDef,
} from '../data/titlesAndVictory';
import { VictoryBurstBanner } from './ParticleEffects';
import { VideoGalleryModal } from './VideoGalleryModal';
import { countGalleryReplays } from '../utils/videoGalleryDb';

export interface AvatarFrameDef {
  id: AvatarFrameId;
  name: string;
  desc: string;
  ringClass: string;
  badgeClass: string;
  glowStyle?: string;
  borderColor?: string;
  glowColor?: string;
  imageUrl?: string;
  price?: number;
  currency?: 'gold' | 'blue';
  notForSale?: boolean;
}

export const AVATAR_FRAMES: AvatarFrameDef[] = [
  {
    id: 'classic',
    name: 'Classic Steel',
    desc: 'Clean dark slate border',
    ringClass: 'border-[3px] border-slate-300/70 ring-2 ring-slate-900/60',
    badgeClass: 'bg-slate-600 text-white',
  },
  {
    id: 'gold',
    name: 'Royal Gold',
    desc: 'Polished tournament gold trim',
    ringClass: 'border-[3px] border-amber-300 ring-2 ring-amber-500/60 shadow-[0_0_14px_rgba(251,191,36,0.55)]',
    badgeClass: 'bg-amber-400 text-slate-950',
  },
  {
    id: 'emerald',
    name: 'Emerald Neon',
    desc: 'Vivid emerald glow frame',
    ringClass: 'border-[3px] border-emerald-300 ring-2 ring-emerald-500/60 shadow-[0_0_14px_rgba(16,185,129,0.55)]',
    badgeClass: 'bg-emerald-400 text-slate-950',
  },
  {
    id: 'crimson',
    name: 'Crimson Champion',
    desc: 'Fiery red competitive border',
    ringClass: 'border-[3px] border-rose-400 ring-2 ring-red-600/60 shadow-[0_0_14px_rgba(244,63,94,0.55)]',
    badgeClass: 'bg-rose-500 text-white',
  },
  {
    id: 'cyber',
    name: 'Cyber Cyan',
    desc: 'Electric neon sky halo',
    ringClass: 'border-[3px] border-cyan-300 ring-2 ring-sky-500/65 shadow-[0_0_16px_rgba(34,211,238,0.6)]',
    badgeClass: 'bg-cyan-400 text-slate-950',
  },
  {
    id: 'royal',
    name: 'Imperial Violet',
    desc: 'Amethyst & gold prestige frame',
    ringClass: 'border-[3px] border-fuchsia-300 ring-2 ring-purple-500/70 shadow-[0_0_16px_rgba(192,132,252,0.6)]',
    badgeClass: 'bg-purple-500 text-white',
  },
];

function toAvatarFrameDef(cf: CustomAvatarFrameDef): AvatarFrameDef {
  const builtin = AVATAR_FRAMES.find(b => b.id === cf.id);
  return {
    id: cf.id,
    name: cf.name || builtin?.name || cf.id,
    desc: cf.desc || builtin?.desc || 'Custom avatar frame',
    ringClass: cf.ringClass || builtin?.ringClass || 'border-[3px] border-sky-400 ring-2 ring-sky-600/50',
    badgeClass: cf.badgeClass || builtin?.badgeClass || 'bg-sky-500 text-white',
    borderColor: cf.borderColor,
    glowColor: cf.glowColor,
    imageUrl: cf.imageUrl,
    price: cf.price,
    currency: cf.currency,
    notForSale: cf.notForSale,
  };
}

export function getAllAvatarFrameDefs(): AvatarFrameDef[] {
  return getEffectiveAvatarFrames().map(toAvatarFrameDef);
}

export function getAvatarFrameDef(frameId?: AvatarFrameId): AvatarFrameDef {
  const clean = String(frameId || 'classic').toLowerCase();
  const effective = getEffectiveAvatarFrames().find(f => f.id === clean);
  if (effective) return toAvatarFrameDef(effective);
  return AVATAR_FRAMES.find(f => f.id === clean) || AVATAR_FRAMES[0];
}

interface ProfileModalProps {
  user: UserProfile;
  token: string | null;
  onUserUpdate: (u: UserProfile) => void;
  onClose: () => void;
}

type ProfileTab = 'info' | 'customize' | 'security';

export function ProfileModal({ user, token, onUserUpdate, onClose }: ProfileModalProps) {
  const { handleClose, backdropClass, panelClass } = useSpringClose(onClose);
  const [tab, setTab] = useState<ProfileTab>('info');
  const [bio, setBio] = useState(user.bio || '');
  const [avatarFrame, setAvatarFrame] = useState<AvatarFrameId>(user.avatarFrame || 'classic');
  const [favoritePet, setFavoritePet] = useState<string>(
    user.favoritePet && user.favoritePet !== '' ? user.favoritePet : user.dog?.equipped || 'none',
  );
  const [equippedTitle, setEquippedTitle] = useState<string>(user.equippedTitle || 'rookie');
  const [victoryAnim, setVictoryAnim] = useState<string>(user.victoryAnim || 'confetti_crown');
  const [previewVictoryId, setPreviewVictoryId] = useState<string | null>(null);
  const [customColors, setCustomColors] = useState<CustomSkinColors>({
    enabled: Boolean(user.customColors?.enabled),
    primary: user.customColors?.primary || '#38bdf8',
    secondary: user.customColors?.secondary || '#a855f7',
    glow: user.customColors?.glow || '#22d3ee',
  });
  const [savingCustom, setSavingCustom] = useState(false);
  const [customFeedback, setCustomFeedback] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  const [oldPassword, setOldPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [savingPass, setSavingPass] = useState(false);
  const [passFeedback, setPassFeedback] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  const [, setCatTick] = useState(0);
  const [showVideoGallery, setShowVideoGallery] = useState(false);
  const [savedVideoCount, setSavedVideoCount] = useState(0);
  const allFrames = getAllAvatarFrameDefs();
  const activeFrame = getAvatarFrameDef(tab === 'customize' ? avatarFrame : user.avatarFrame);
  const skinDef = getSkinDef(user.skin);
  const nextXp = xpForNextLevel(user.level || 1);
  const xpPct = Math.min(100, Math.round(((user.xp || 0) / nextXp) * 100));

  useEffect(() => {
    const unsub = subscribeCatalog(() => setCatTick(t => t + 1));
    return unsub;
  }, []);

  useEffect(() => {
    if (!showVideoGallery) {
      void countGalleryReplays(user.username).then(setSavedVideoCount);
    }
  }, [showVideoGallery, user.username]);

  const ownedAccessoriesCount = Object.values(user.ownedItems || {}).reduce(
    (sum, arr) => sum + (Array.isArray(arr) ? arr.length : 0),
    0,
  );
  const ownedPets = (user.dog?.owned || []).filter(id => id && id !== 'none');
  const displayFavPetId = tab === 'customize' ? favoritePet : user.favoritePet || user.dog?.equipped || 'none';
  const displayFavPetName =
    displayFavPetId !== 'none'
      ? DOGS.find(d => d.id === displayFavPetId)?.name || displayFavPetId
      : 'None';

  const isGuestAccount = Boolean(user.isGuest || user.email?.endsWith('@guest.local'));

  async function handleSaveCustomization(e: React.FormEvent) {
    e.preventDefault();
    if (!token || savingCustom) return;
    setSavingCustom(true);
    setCustomFeedback(null);
    try {
      const res = await apiFetch<{ user: UserProfile }>('/api/profile/customize', {
        method: 'POST',
        token,
        body: { bio, avatarFrame, favoritePet, equippedTitle, victoryAnim, customColors },
      });
      if (res.user) {
        onUserUpdate(res.user);
        sound.buy();
        setCustomFeedback({ kind: 'ok', text: 'Profile customization saved!' });
      }
    } catch (err) {
      sound.crash();
      setCustomFeedback({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Failed to save customization.',
      });
    } finally {
      setSavingCustom(false);
    }
  }

  async function handleChangePassword(e: React.FormEvent) {
    e.preventDefault();
    if (!token || savingPass) return;
    setPassFeedback(null);
    if (!oldPassword) {
      setPassFeedback({ kind: 'err', text: 'Please enter your current password first.' });
      return;
    }
    if (newPassword.length < 4) {
      setPassFeedback({ kind: 'err', text: 'New password must be at least 4 characters.' });
      return;
    }
    if (newPassword !== confirmPassword) {
      setPassFeedback({ kind: 'err', text: 'New password and confirmation do not match.' });
      return;
    }
    setSavingPass(true);
    try {
      await apiFetch('/api/profile/change-password', {
        method: 'POST',
        token,
        body: { oldPassword, newPassword },
      });
      sound.buy();
      setOldPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setPassFeedback({ kind: 'ok', text: 'Password updated successfully!' });
    } catch (err) {
      sound.crash();
      setPassFeedback({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Could not change password.',
      });
    } finally {
      setSavingPass(false);
    }
  }

  return (
    <div
      className={`fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-2.5 sm:p-4 select-none ${backdropClass}`}
      onClick={handleClose}
    >
      <div
        className={`w-full max-w-3xl max-h-[92dvh] rounded-3xl border-[3px] border-amber-400/90 bg-slate-900 text-white shadow-2xl flex flex-col overflow-hidden ${panelClass}`}
        onClick={e => e.stopPropagation()}
      >
        {/* HEADER */}
        <div className="px-4 sm:px-6 py-3.5 bg-gradient-to-r from-slate-950 via-indigo-950/60 to-slate-950 border-b border-slate-800 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-amber-400 text-slate-950 flex items-center justify-center shadow shrink-0">
              <UserIcon className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2 className="font-display text-lg sm:text-xl font-bold truncate leading-tight">
                Player Profile · {user.username}
              </h2>
              <p className="text-[11px] font-bold text-slate-400 truncate">
                View your full account overview, customize look &amp; update password
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              sound.click();
              handleClose();
            }}
            className="w-8 h-8 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-600 flex items-center justify-center cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* TABS */}
        <div className="px-4 sm:px-6 pt-3 pb-2 bg-slate-950/60 border-b border-slate-800 flex flex-wrap gap-2 shrink-0">
          <button
            type="button"
            onClick={() => {
              sound.tab();
              setTab('info');
            }}
            className={`px-3.5 py-2 rounded-xl text-xs sm:text-sm font-display font-bold flex items-center gap-1.5 border cursor-pointer transition ${
              tab === 'info'
                ? 'bg-sky-500 text-slate-950 border-sky-300 shadow'
                : 'bg-slate-800/80 text-slate-300 border-slate-700 hover:bg-slate-800'
            }`}
          >
            <Shield className="w-4 h-4" />
            <span>Account Info</span>
          </button>
          <button
            type="button"
            onClick={() => {
              sound.tab();
              setTab('customize');
            }}
            className={`px-3.5 py-2 rounded-xl text-xs sm:text-sm font-display font-bold flex items-center gap-1.5 border cursor-pointer transition ${
              tab === 'customize'
                ? 'bg-amber-400 text-slate-950 border-amber-200 shadow'
                : 'bg-slate-800/80 text-slate-300 border-slate-700 hover:bg-slate-800'
            }`}
          >
            <Palette className="w-4 h-4" />
            <span>Customize Profile</span>
          </button>
          <button
            type="button"
            onClick={() => {
              sound.tab();
              setTab('security');
            }}
            className={`px-3.5 py-2 rounded-xl text-xs sm:text-sm font-display font-bold flex items-center gap-1.5 border cursor-pointer transition ${
              tab === 'security'
                ? 'bg-emerald-400 text-slate-950 border-emerald-200 shadow'
                : 'bg-slate-800/80 text-slate-300 border-slate-700 hover:bg-slate-800'
            }`}
          >
            <KeyRound className="w-4 h-4" />
            <span>Change Password</span>
          </button>
          <button
            type="button"
            onClick={() => {
              sound.click();
              setShowVideoGallery(true);
            }}
            className="px-3.5 py-2 rounded-xl text-xs sm:text-sm font-display font-bold flex items-center gap-1.5 border cursor-pointer transition bg-fuchsia-500/15 text-fuchsia-200 border-fuchsia-400/40 hover:bg-fuchsia-500/30"
          >
            <Film className="w-4 h-4" />
            <span>Video Gallery</span>
            {savedVideoCount > 0 && (
              <span className="px-1.5 py-0.2 rounded-full bg-fuchsia-400 text-slate-950 font-num text-[10px] font-black">
                {savedVideoCount}
              </span>
            )}
          </button>
        </div>

        {/* BODY */}
        <div className="flex-1 overflow-y-auto game-scroll p-4 sm:p-6 space-y-4">
          {/* PROFILE HERO BANNER */}
          <div className="rounded-2xl bg-slate-950/75 border border-slate-800 p-4 flex flex-col sm:flex-row items-center gap-4">
            <div
              className={`w-24 h-28 rounded-2xl bg-gradient-to-b from-slate-800 to-slate-950 flex items-center justify-center shrink-0 overflow-hidden ${activeFrame.ringClass}`}
            >
              <CharacterPreview
                skinId={user.skin}
                equipped={user.equipped}
                dogId={displayFavPetId !== 'none' ? displayFavPetId : user.dog?.equipped}
                width={90}
                height={104}
                scale={0.76}
                animated
                customColors={tab === 'customize' ? customColors : user.customColors}
              />
            </div>

            <div className="flex-1 min-w-0 w-full space-y-1.5 text-center sm:text-left">
              <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2">
                <span className="font-display text-2xl font-bold text-white truncate">{user.username}</span>
                {typeof user.playerId === 'number' && (
                  <button
                    type="button"
                    onClick={() => {
                      sound.click();
                      copyPlayerIdToClipboard(user.playerId, user.username);
                    }}
                    title="Click to copy your Player ID"
                    className="px-2 py-0.5 rounded-md text-[10px] font-mono font-extrabold bg-slate-900 border border-amber-400/50 text-amber-300 hover:bg-slate-800 cursor-pointer"
                  >
                    {formatPlayerId(user.playerId)}
                  </button>
                )}
                <StaffRankBadge rank={user.rank} />
                {(() => {
                  const tb = getTitleBadgeDef(tab === 'customize' ? equippedTitle : user.equippedTitle);
                  return (
                    <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[10px] font-extrabold ${tb.badgeClass}`}>
                      <span>{tb.emoji}</span>
                      <span>{tb.label}</span>
                    </span>
                  );
                })()}
                <span className={`px-2 py-0.5 rounded-md text-[10px] font-extrabold ${activeFrame.badgeClass}`}>
                  {activeFrame.name}
                </span>
                {isGuestAccount && (
                  <span className="px-2 py-0.5 rounded-md text-[10px] font-extrabold bg-slate-700 text-amber-300">
                    GUEST
                  </span>
                )}
              </div>

              <div className="flex flex-wrap items-center justify-center sm:justify-start gap-x-4 gap-y-1 text-xs font-bold text-slate-300">
                <span>Lv.{user.level || 1} ({xpPct}% XP)</span>
                <span className="text-amber-300">Skin: {skinDef?.name || user.skin}</span>
                <span className="text-emerald-300">Trust: {user.trustPoints ?? 0}</span>
                <span className="text-rose-300">Scam: {user.scamPoints ?? 0}</span>
                <span className="text-sky-300 inline-flex items-center gap-1">
                  <PawPrint className="w-3.5 h-3.5" />
                  Fav Pet: {displayFavPetName}
                </span>
              </div>

              <div className="rounded-xl bg-slate-900/90 border border-slate-800 px-3 py-2 text-xs text-slate-200 italic min-h-[38px] flex items-center justify-center sm:justify-start">
                {(tab === 'customize' ? bio : user.bio)
                  ? `"${tab === 'customize' ? bio : user.bio}"`
                  : 'No bio written yet — personalize your profile in Customize!'}
              </div>
            </div>
          </div>

          {tab === 'info' && (
            <div className="space-y-4">
              <div className="flex items-center gap-2 rounded-xl bg-sky-500/10 border border-sky-400/30 px-3.5 py-2 text-xs font-bold text-sky-200">
                <Lock className="w-4 h-4 text-sky-400 shrink-0" />
                <span>Account statistics &amp; balances are read-only here (managed exclusively via Admin Panel).</span>
              </div>

              {/* CORE ACCOUNT DETAILS */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 text-xs">
                <div className="rounded-xl bg-slate-950/70 border border-slate-800 p-3">
                  <div className="text-[10px] uppercase font-bold text-slate-400">Username, ID &amp; Rank</div>
                  <div className="font-bold text-white mt-0.5">
                    {user.username} {formatPlayerId(user.playerId)} · <span className="uppercase text-amber-300">{user.rank}</span>
                  </div>
                </div>
                <div className="rounded-xl bg-slate-950/70 border border-slate-800 p-3">
                  <div className="text-[10px] uppercase font-bold text-slate-400">Email</div>
                  <div className="font-bold text-slate-200 truncate mt-0.5">
                    {user.email || (isGuestAccount ? 'Guest Account' : '—')}
                  </div>
                </div>
                <div className="rounded-xl bg-slate-950/70 border border-slate-800 p-3">
                  <div className="text-[10px] uppercase font-bold text-slate-400">Member Since</div>
                  <div className="font-bold text-slate-200 mt-0.5">
                    {user.created ? new Date(user.created).toLocaleString() : '—'}
                  </div>
                </div>
                <div className="rounded-xl bg-slate-950/70 border border-slate-800 p-3">
                  <div className="text-[10px] uppercase font-bold text-slate-400">Last Login</div>
                  <div className="font-bold text-slate-200 mt-0.5">
                    {user.lastLogin ? new Date(user.lastLogin).toLocaleString() : 'Active now'}
                  </div>
                </div>
                <div className="rounded-xl bg-slate-950/70 border border-slate-800 p-3">
                  <div className="text-[10px] uppercase font-bold text-slate-400">Login Streak</div>
                  <div className="font-num font-bold text-orange-300 mt-0.5">{user.loginStreak || 1} day(s)</div>
                </div>
                <div className="rounded-xl bg-slate-950/70 border border-slate-800 p-3">
                  <div className="text-[10px] uppercase font-bold text-slate-400">Privacy Lock</div>
                  <div className="font-bold text-slate-200 mt-0.5">
                    {user.hideInventory ? 'Inventory Hidden' : 'Public Inventory'}
                  </div>
                </div>
              </div>

              {/* BALANCES & BANK */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                <div className="rounded-xl bg-amber-500/10 border border-amber-400/30 p-3">
                  <div className="text-[10px] uppercase font-bold text-amber-300 flex items-center gap-1">
                    <Coins className="w-3.5 h-3.5" /> Wallet Gold
                  </div>
                  <div className="font-num text-lg font-extrabold text-amber-300 mt-0.5">{user.gold}</div>
                </div>
                <div className="rounded-xl bg-sky-500/10 border border-sky-400/30 p-3">
                  <div className="text-[10px] uppercase font-bold text-sky-300">Wallet Blue</div>
                  <div className="font-num text-lg font-extrabold text-sky-300 mt-0.5">{user.blue}</div>
                </div>
                <div className="rounded-xl bg-slate-950/70 border border-slate-800 p-3">
                  <div className="text-[10px] uppercase font-bold text-emerald-300 flex items-center gap-1">
                    <Landmark className="w-3.5 h-3.5" /> Bank Gold
                  </div>
                  <div className="font-num text-lg font-extrabold text-white mt-0.5">
                    {user.hasBankAccount ? user.bankGold : 'No Vault'}
                  </div>
                </div>
                <div className="rounded-xl bg-slate-950/70 border border-slate-800 p-3">
                  <div className="text-[10px] uppercase font-bold text-cyan-300">Bank Blue</div>
                  <div className="font-num text-lg font-extrabold text-white mt-0.5">
                    {user.hasBankAccount ? user.bankBlue : '—'}
                  </div>
                </div>
              </div>

              {/* PLAYER STATS RADAR CHART */}
              <div className="rounded-2xl bg-slate-950/70 border border-slate-800 p-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                  <div className="text-[11px] font-extrabold uppercase tracking-wide text-cyan-300">
                    📊 Player Performance Radar
                  </div>
                  <span className="text-[10px] font-bold text-slate-400">
                    Speed · Agility · Wins · Wealth · Trade Rating
                  </span>
                </div>
                {(() => {
                  const speedVal = Math.min(100, Math.max(8, Math.round(((user.best || 0) / 2000) * 100)));
                  const agilityVal = Math.min(100, Math.max(8, Math.round(((user.boxjumps || 0) / 100) * 100)));
                  const winsVal = Math.min(100, Math.max(8, Math.round(((user.roundsWon || 0) / 15) * 100)));
                  const wealthVal = Math.min(
                    100,
                    Math.max(8, Math.round((((user.gold || 0) + (user.blue || 0) * 25) / 5000) * 100)),
                  );
                  const tradeVal = Math.min(
                    100,
                    Math.max(10, Math.round(50 + ((user.trustPoints || 0) - (user.scamPoints || 0)) * 12)),
                  );
                  const radarData = [
                    { stat: 'Speed', value: speedVal, fullMark: 100 },
                    { stat: 'Agility', value: agilityVal, fullMark: 100 },
                    { stat: 'Wins', value: winsVal, fullMark: 100 },
                    { stat: 'Wealth', value: wealthVal, fullMark: 100 },
                    { stat: 'Trade', value: tradeVal, fullMark: 100 },
                  ];
                  return (
                    <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-center">
                      <div className="md:col-span-7 h-56 w-full">
                        <ResponsiveContainer width="100%" height="100%">
                          <RadarChart cx="50%" cy="50%" outerRadius="72%" data={radarData}>
                            <PolarGrid stroke="#334155" />
                            <PolarAngleAxis
                              dataKey="stat"
                              tick={{ fill: '#e2e8f0', fontSize: 12, fontWeight: 700 }}
                            />
                            <PolarRadiusAxis
                              angle={90}
                              domain={[0, 100]}
                              tick={{ fill: '#64748b', fontSize: 10 }}
                              axisLine={false}
                            />
                            <Tooltip
                              contentStyle={{
                                backgroundColor: '#0f172a',
                                borderColor: '#38bdf8',
                                borderRadius: 12,
                                fontSize: 12,
                                color: '#f8fafc',
                              }}
                              formatter={(val) => [`${val ?? 0} / 100`, 'Rating']}
                            />
                            <Radar
                              name="Rating"
                              dataKey="value"
                              stroke="#38bdf8"
                              strokeWidth={2.5}
                              fill="#38bdf8"
                              fillOpacity={0.32}
                            />
                          </RadarChart>
                        </ResponsiveContainer>
                      </div>
                      <div className="md:col-span-5 space-y-2 text-xs">
                        {radarData.map(row => (
                          <div key={row.stat} className="space-y-0.5">
                            <div className="flex justify-between font-bold">
                              <span className="text-slate-300">{row.stat}</span>
                              <span className="font-num text-cyan-300">{row.value}/100</span>
                            </div>
                            <div className="w-full h-1.5 rounded-full bg-slate-800 overflow-hidden">
                              <div
                                className="h-full rounded-full bg-gradient-to-r from-sky-400 to-emerald-400 transition-all"
                                style={{ width: `${row.value}%` }}
                              />
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  );
                })()}
              </div>

              {/* FULL STATS GRID */}
              <div className="rounded-2xl bg-slate-950/60 border border-slate-800 p-3.5">
                <div className="text-[11px] font-extrabold uppercase tracking-wide text-slate-400 mb-2.5">
                  Gameplay &amp; Inventory Summary (Read-Only)
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
                  <div className="rounded-lg bg-slate-900 border border-slate-800 p-2.5">
                    <div className="text-[10px] text-slate-400 font-bold uppercase">Level &amp; XP</div>
                    <div className="font-num font-extrabold text-white">Lv.{user.level} · {user.xp}/{nextXp}</div>
                  </div>
                  <div className="rounded-lg bg-slate-900 border border-slate-800 p-2.5">
                    <div className="text-[10px] text-slate-400 font-bold uppercase">Best Score</div>
                    <div className="font-num font-extrabold text-amber-300">{user.best}m</div>
                  </div>
                  <div className="rounded-lg bg-slate-900 border border-slate-800 p-2.5">
                    <div className="text-[10px] text-slate-400 font-bold uppercase">Runs Played</div>
                    <div className="font-num font-extrabold text-white">{user.gamesPlayed}</div>
                  </div>
                  <div className="rounded-lg bg-slate-900 border border-slate-800 p-2.5">
                    <div className="text-[10px] text-slate-400 font-bold uppercase">Wins / Losses</div>
                    <div className="font-num font-extrabold text-emerald-300">
                      {user.roundsWon}W <span className="text-slate-500">/</span>{' '}
                      <span className="text-rose-400">{user.roundsLost}L</span>
                    </div>
                  </div>
                  <div className="rounded-lg bg-slate-900 border border-slate-800 p-2.5">
                    <div className="text-[10px] text-slate-400 font-bold uppercase">Boxjumps</div>
                    <div className="font-num font-extrabold text-white">{user.boxjumps}</div>
                  </div>
                  <div className="rounded-lg bg-slate-900 border border-slate-800 p-2.5">
                    <div className="text-[10px] text-slate-400 font-bold uppercase">Total Distance</div>
                    <div className="font-num font-extrabold text-white">{user.totalDistance}m</div>
                  </div>
                  <div className="rounded-lg bg-slate-900 border border-slate-800 p-2.5">
                    <div className="text-[10px] text-slate-400 font-bold uppercase">Total Earnings</div>
                    <div className="font-num font-extrabold text-amber-300">{user.totalEarnings}g</div>
                  </div>
                  <div className="rounded-lg bg-slate-900 border border-slate-800 p-2.5">
                    <div className="text-[10px] text-slate-400 font-bold uppercase">Packs / Spins</div>
                    <div className="font-num font-extrabold text-sky-300">{user.packs}p / {user.wheelSpins}s</div>
                  </div>
                  <div className="rounded-lg bg-slate-900 border border-slate-800 p-2.5">
                    <div className="text-[10px] text-slate-400 font-bold uppercase">Owned Skins</div>
                    <div className="font-num font-extrabold text-white">{user.ownedSkins.length}</div>
                  </div>
                  <div className="rounded-lg bg-slate-900 border border-slate-800 p-2.5">
                    <div className="text-[10px] text-slate-400 font-bold uppercase">Outfit Items</div>
                    <div className="font-num font-extrabold text-white">{ownedAccessoriesCount}</div>
                  </div>
                  <div className="rounded-lg bg-slate-900 border border-slate-800 p-2.5">
                    <div className="text-[10px] text-slate-400 font-bold uppercase">Backgrounds</div>
                    <div className="font-num font-extrabold text-white">{user.ownedBgs.length}</div>
                  </div>
                  <div className="rounded-lg bg-slate-900 border border-slate-800 p-2.5">
                    <div className="text-[10px] text-slate-400 font-bold uppercase">Owned Pets</div>
                    <div className="font-num font-extrabold text-white">{ownedPets.length}</div>
                  </div>
                </div>
              </div>

              {/* ACHIEVEMENT BADGES SHOWCASE */}
              <div className="rounded-2xl bg-slate-950/60 border border-slate-800 p-3.5">
                <div className="flex items-center justify-between mb-2">
                  <div className="text-[11px] font-extrabold uppercase tracking-wide text-amber-300">
                    🏆 Achievement Badges ({user.achievements?.length || 0} / {ACHIEVEMENTS.length})
                  </div>
                  <div className="font-num text-[11px] font-bold text-emerald-300">
                    +
                    {ACHIEVEMENTS.filter(a => (user.achievements || []).includes(a.id))
                      .reduce((s, a) => s + a.rewardGold, 0)
                      .toLocaleString()}
                    g Earned
                  </div>
                </div>
                {(user.achievements || []).length === 0 ? (
                  <div className="text-xs text-slate-400 py-2">
                    Play runs, jump crates, and win races to unlock your first Achievement Badge!
                  </div>
                ) : (
                  <div className="flex flex-wrap gap-1.5">
                    {ACHIEVEMENTS.filter(a => (user.achievements || []).includes(a.id)).map(a => {
                      const meta = getAchievementBadgeMeta(a);
                      return (
                        <div
                          key={a.id}
                          title={`${a.name} (${meta.label}) — ${a.desc}`}
                          className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl border text-[11px] font-bold ${meta.bgClass} ${meta.borderClass} text-white`}
                        >
                          <span>{meta.icon}</span>
                          <span>{a.name}</span>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          )}

          {tab === 'customize' && (
            <form onSubmit={handleSaveCustomization} className="space-y-4">
              {/* AVATAR FRAME SELECTION */}
              <div className="rounded-2xl bg-slate-950/60 border border-slate-800 p-4 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-sm font-display font-bold text-amber-300">
                    <Sparkles className="w-4 h-4" />
                    <span>Select Avatar Frame</span>
                  </div>
                  <span className="text-[10px] font-bold text-slate-400">Unlock more in Prem Shop</span>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                  {allFrames.map(f => {
                    const owned = isUserFrameOwned(user, f.id);
                    const selected = avatarFrame === f.id;
                    const customBorderStyle =
                      f.borderColor && !AVATAR_FRAMES.some(b => b.id === f.id)
                        ? {
                            borderColor: f.borderColor,
                            boxShadow: f.glowColor ? `0 0 14px ${f.glowColor}` : undefined,
                          }
                        : undefined;
                    return (
                      <button
                        key={f.id}
                        type="button"
                        disabled={!owned}
                        onClick={() => {
                          if (!owned) return;
                          sound.click();
                          setAvatarFrame(f.id);
                        }}
                        className={`relative p-2.5 rounded-xl border text-left flex items-center gap-2.5 transition ${
                          !owned
                            ? 'bg-slate-900/40 border-slate-800/70 opacity-65 cursor-not-allowed'
                            : selected
                              ? 'bg-amber-400/15 border-amber-400 cursor-pointer'
                              : 'bg-slate-900/80 border-slate-800 hover:border-slate-600 cursor-pointer'
                        }`}
                      >
                        <div
                          className={`w-10 h-10 rounded-xl bg-slate-800 shrink-0 flex items-center justify-center overflow-hidden ${f.ringClass}`}
                          style={customBorderStyle}
                        >
                          {f.imageUrl ? (
                            <img src={f.imageUrl} alt={f.name} referrerPolicy="no-referrer" className="w-full h-full object-cover" />
                          ) : !owned ? (
                            <Lock className="w-3.5 h-3.5 text-slate-400" />
                          ) : null}
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="text-xs font-bold text-white truncate">{f.name}</div>
                          <div className="text-[10px] text-slate-400 truncate">
                            {owned ? f.desc : `${f.price || 0} ${f.currency === 'gold' ? 'Gold' : 'BC'}`}
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* FAVORITE PET SELECTION */}
              <div className="rounded-2xl bg-slate-950/60 border border-slate-800 p-4 space-y-2.5">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2 text-sm font-display font-bold text-sky-300">
                    <PawPrint className="w-4 h-4" />
                    <span>Favorite Pet</span>
                  </div>
                  <span className="text-[11px] font-bold text-slate-400">
                    {ownedPets.length} owned pet(s)
                  </span>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      sound.click();
                      setFavoritePet('none');
                    }}
                    className={`px-3 py-2 rounded-xl border text-xs font-bold text-left cursor-pointer ${
                      favoritePet === 'none'
                        ? 'bg-sky-500/20 border-sky-400 text-white'
                        : 'bg-slate-900 border-slate-800 text-slate-300 hover:border-slate-600'
                    }`}
                  >
                    None (No Favorite)
                  </button>
                  {DOGS.map(pet => {
                    const owned = ownedPets.includes(pet.id);
                    const selected = favoritePet === pet.id;
                    return (
                      <button
                        key={pet.id}
                        type="button"
                        disabled={!owned}
                        onClick={() => {
                          if (!owned) return;
                          sound.click();
                          setFavoritePet(pet.id);
                        }}
                        className={`px-3 py-2 rounded-xl border text-xs font-bold flex items-center gap-2 text-left transition ${
                          !owned
                            ? 'bg-slate-900/40 border-slate-800/60 text-slate-500 opacity-55 cursor-not-allowed'
                            : selected
                              ? 'bg-sky-500/20 border-sky-400 text-white cursor-pointer'
                              : 'bg-slate-900 border-slate-800 text-slate-200 hover:border-slate-600 cursor-pointer'
                        }`}
                      >
                        <span
                          className="w-4 h-4 rounded-full border border-slate-950 shrink-0"
                          style={{ backgroundColor: pet.color }}
                        />
                        <span className="truncate">{pet.name}</span>
                        {!owned && <span className="ml-auto text-[9px] text-slate-500">Locked</span>}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* UNLOCKABLE TITLE BADGE SELECTION */}
              <div className="rounded-2xl bg-slate-950/60 border border-slate-800 p-4 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-sm font-display font-bold text-cyan-300">
                    <Sparkles className="w-4 h-4" />
                    <span>Equip Title Badge</span>
                  </div>
                  <span className="text-[10px] font-bold text-slate-400">
                    Shown next to your username in lobbies &amp; leaderboards
                  </span>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                  {TITLE_BADGES.map(tb => {
                    const unlocked = tb.isUnlocked(user);
                    const selected = equippedTitle === tb.id;
                    return (
                      <button
                        key={tb.id}
                        type="button"
                        disabled={!unlocked}
                        onClick={() => {
                          if (!unlocked) return;
                          sound.click();
                          setEquippedTitle(tb.id);
                        }}
                        className={`p-2.5 rounded-xl border text-left transition ${
                          !unlocked
                            ? 'bg-slate-900/40 border-slate-800/70 opacity-55 cursor-not-allowed'
                            : selected
                              ? 'bg-cyan-500/20 border-cyan-300 ring-1 ring-cyan-300/60 cursor-pointer'
                              : 'bg-slate-900/80 border-slate-800 hover:border-slate-600 cursor-pointer'
                        }`}
                      >
                        <div className="flex items-center gap-1.5">
                          <span className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md border text-[10px] font-extrabold ${tb.badgeClass}`}>
                            <span>{tb.emoji}</span>
                            <span className="truncate">{tb.label}</span>
                          </span>
                          {!unlocked && <Lock className="w-3 h-3 text-slate-500 ml-auto shrink-0" />}
                        </div>
                        <div className="text-[10px] text-slate-400 mt-1 truncate">{tb.desc}</div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* CUSTOM VICTORY ANIMATIONS & TAUNTS */}
              <div className="rounded-2xl bg-slate-950/60 border border-slate-800 p-4 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-sm font-display font-bold text-fuchsia-300">
                    <Sparkles className="w-4 h-4" />
                    <span>Victory Animation &amp; Taunt</span>
                  </div>
                  <span className="text-[10px] font-bold text-slate-400">
                    Plays when you win multiplayer races or mini-games
                  </span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {VICTORY_ANIMS.map(va => {
                    const unlocked = va.isUnlocked(user);
                    const selected = victoryAnim === va.id;
                    return (
                      <div
                        key={va.id}
                        className={`rounded-xl border p-2.5 flex items-center justify-between gap-2 transition ${
                          !unlocked
                            ? 'bg-slate-900/40 border-slate-800/70 opacity-60'
                            : selected
                              ? 'bg-fuchsia-500/20 border-fuchsia-300 ring-1 ring-fuchsia-300/60'
                              : 'bg-slate-900/80 border-slate-800 hover:border-slate-600'
                        }`}
                      >
                        <button
                          type="button"
                          disabled={!unlocked}
                          onClick={() => {
                            if (!unlocked) return;
                            sound.click();
                            setVictoryAnim(va.id);
                          }}
                          className={`flex items-center gap-2.5 text-left min-w-0 flex-1 ${unlocked ? 'cursor-pointer' : 'cursor-not-allowed'}`}
                        >
                          <div className={`w-10 h-10 rounded-xl bg-gradient-to-br ${va.badgeClass} flex items-center justify-center text-xl shrink-0 shadow`}>
                            {va.emoji}
                          </div>
                          <div className="min-w-0">
                            <div className="text-xs font-bold text-white flex items-center gap-1.5">
                              <span className="truncate">{va.name}</span>
                              {!unlocked && <Lock className="w-3 h-3 text-slate-400 shrink-0" />}
                            </div>
                            <div className="text-[10px] text-amber-200/90 italic truncate">“{va.taunt}”</div>
                            <div className="text-[9px] text-slate-400 truncate">{va.desc}</div>
                          </div>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            sound.victory();
                            setPreviewVictoryId(va.id);
                            window.setTimeout(() => {
                              setPreviewVictoryId(prev => (prev === va.id ? null : prev));
                            }, 2800);
                          }}
                          className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-white/15 text-[10px] font-extrabold text-amber-300 cursor-pointer shrink-0"
                        >
                          ▶ Preview
                        </button>
                      </div>
                    );
                  })}
                </div>
                {previewVictoryId && (
                  <div className="pt-1">
                    <VictoryBurstBanner
                      animId={previewVictoryId}
                      winnerName={user.username}
                      subtitle="Victory Animation Preview!"
                      compact
                    />
                  </div>
                )}
              </div>

              {/* CUSTOM SKIN COLOR GRADIENT PICKER */}
              <div className="rounded-2xl bg-slate-950/60 border border-slate-800 p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-sm font-display font-bold text-cyan-300">
                    <Palette className="w-4 h-4" />
                    <span>Custom Runner Color Gradient</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      sound.click();
                      setCustomColors(prev => ({ ...prev, enabled: !prev.enabled }));
                    }}
                    className={`px-3 py-1 rounded-full text-[11px] font-extrabold border cursor-pointer transition ${
                      customColors.enabled
                        ? 'bg-emerald-500/20 border-emerald-400 text-emerald-300'
                        : 'bg-slate-900 border-slate-700 text-slate-400'
                    }`}
                  >
                    {customColors.enabled ? 'ENABLED ✓' : 'OFF (Default)'}
                  </button>
                </div>

                <div className="flex flex-col sm:flex-row items-center gap-4">
                  <div className="shrink-0 rounded-2xl bg-slate-900/90 border border-slate-700/80 p-2 flex flex-col items-center">
                    <CharacterPreview
                      skinId={user.skin}
                      equipped={user.equipped}
                      dogId={favoritePet !== 'none' ? favoritePet : user.dog?.equipped}
                      width={120}
                      height={128}
                      scale={1.02}
                      animated
                      customColors={customColors}
                    />
                    <span className="text-[10px] font-bold text-slate-400 mt-1">Live Preview</span>
                  </div>

                  <div className="flex-1 w-full space-y-3">
                    <div className="grid grid-cols-3 gap-2">
                      <label className="flex flex-col gap-1 bg-slate-900/80 border border-slate-800 rounded-xl p-2 cursor-pointer">
                        <span className="text-[10px] font-bold text-slate-400 uppercase">Top</span>
                        <div className="flex items-center gap-2">
                          <input
                            type="color"
                            value={customColors.primary}
                            onChange={e => setCustomColors(p => ({ ...p, enabled: true, primary: e.target.value }))}
                            className="w-7 h-7 rounded cursor-pointer bg-transparent border-0"
                          />
                          <span className="font-num text-[10px] text-white/80 uppercase">{customColors.primary}</span>
                        </div>
                      </label>
                      <label className="flex flex-col gap-1 bg-slate-900/80 border border-slate-800 rounded-xl p-2 cursor-pointer">
                        <span className="text-[10px] font-bold text-slate-400 uppercase">Bottom</span>
                        <div className="flex items-center gap-2">
                          <input
                            type="color"
                            value={customColors.secondary}
                            onChange={e => setCustomColors(p => ({ ...p, enabled: true, secondary: e.target.value }))}
                            className="w-7 h-7 rounded cursor-pointer bg-transparent border-0"
                          />
                          <span className="font-num text-[10px] text-white/80 uppercase">{customColors.secondary}</span>
                        </div>
                      </label>
                      <label className="flex flex-col gap-1 bg-slate-900/80 border border-slate-800 rounded-xl p-2 cursor-pointer">
                        <span className="text-[10px] font-bold text-slate-400 uppercase">Glow</span>
                        <div className="flex items-center gap-2">
                          <input
                            type="color"
                            value={customColors.glow || '#22d3ee'}
                            onChange={e => setCustomColors(p => ({ ...p, enabled: true, glow: e.target.value }))}
                            className="w-7 h-7 rounded cursor-pointer bg-transparent border-0"
                          />
                          <span className="font-num text-[10px] text-white/80 uppercase">{customColors.glow || '#22d3ee'}</span>
                        </div>
                      </label>
                    </div>

                    <div>
                      <div className="text-[10px] font-bold text-slate-400 uppercase mb-1.5">Quick Presets</div>
                      <div className="flex flex-wrap gap-1.5">
                        {[
                          { name: 'Cyber', p: '#22d3ee', s: '#a855f7', g: '#38bdf8' },
                          { name: 'Sunset', p: '#fde047', s: '#f43f5e', g: '#fb923c' },
                          { name: 'Toxic', p: '#bef264', s: '#059669', g: '#4ade80' },
                          { name: 'Royal', p: '#fbbf24', s: '#4f46e5', g: '#facc15' },
                          { name: 'Frost', p: '#f0f9ff', s: '#0284c7', g: '#7dd3fc' },
                          { name: 'Void', p: '#e879f9', s: '#0f172a', g: '#c084fc' },
                        ].map(pr => (
                          <button
                            key={pr.name}
                            type="button"
                            onClick={() => {
                              sound.click();
                              setCustomColors({ enabled: true, primary: pr.p, secondary: pr.s, glow: pr.g });
                            }}
                            className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 border border-white/15 text-[11px] font-bold text-white cursor-pointer"
                          >
                            <span
                              className="w-3.5 h-3.5 rounded-full border border-white/40"
                              style={{ background: `linear-gradient(135deg, ${pr.p}, ${pr.s})` }}
                            />
                            <span>{pr.name}</span>
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              {/* SHORT BIO */}
              <div className="rounded-2xl bg-slate-950/60 border border-slate-800 p-4 space-y-2">
                <div className="flex items-center justify-between">
                  <label htmlFor="profile-bio" className="text-sm font-display font-bold text-white">
                    Short Bio
                  </label>
                  <span className="font-num text-[11px] font-bold text-slate-400">{bio.length} / 160</span>
                </div>
                <textarea
                  id="profile-bio"
                  value={bio}
                  maxLength={160}
                  rows={2}
                  onChange={e => setBio(e.target.value)}
                  placeholder="Write a short bio shown on your profile card and player inspector..."
                  className="w-full rounded-xl bg-slate-900 border border-slate-700 focus:border-amber-400 outline-none px-3 py-2 text-xs sm:text-sm text-white placeholder:text-slate-500 resize-none"
                />
              </div>

              {customFeedback && (
                <div
                  className={`rounded-xl px-3.5 py-2.5 text-xs font-bold flex items-center gap-2 border ${
                    customFeedback.kind === 'ok'
                      ? 'bg-emerald-500/15 border-emerald-400/50 text-emerald-300'
                      : 'bg-rose-500/15 border-rose-400/50 text-rose-300'
                  }`}
                >
                  {customFeedback.kind === 'ok' && <CheckCircle2 className="w-4 h-4 shrink-0" />}
                  <span>{customFeedback.text}</span>
                </div>
              )}

              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={savingCustom}
                  className="arcade-btn px-5 py-2.5 rounded-xl bg-amber-400 hover:bg-amber-300 disabled:opacity-60 border-2 border-slate-950 text-slate-950 font-display font-extrabold text-sm cursor-pointer"
                >
                  {savingCustom ? 'Saving...' : 'Save Profile Customization'}
                </button>
              </div>
            </form>
          )}

          {tab === 'security' && (
            <div className="rounded-2xl bg-slate-950/60 border border-slate-800 p-4 sm:p-5 space-y-4">
              <div className="flex items-center gap-2 text-sm font-display font-bold text-emerald-300">
                <KeyRound className="w-4 h-4" />
                <span>Change Account Password</span>
              </div>

              {isGuestAccount ? (
                <div className="rounded-xl bg-amber-500/15 border border-amber-400/40 p-4 text-xs font-bold text-amber-200">
                  Guest accounts do not use a personal password. Register a full account from the login screen to set and update your password.
                </div>
              ) : (
                <form onSubmit={handleChangePassword} className="space-y-3 max-w-md">
                  <div>
                    <label className="block text-xs font-bold text-slate-300 mb-1">Current Password *</label>
                    <input
                      type="password"
                      value={oldPassword}
                      onChange={e => setOldPassword(e.target.value)}
                      placeholder="Enter your current password"
                      required
                      className="w-full rounded-xl bg-slate-900 border border-slate-700 focus:border-emerald-400 outline-none px-3 py-2 text-sm text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-300 mb-1">New Password *</label>
                    <input
                      type="password"
                      value={newPassword}
                      onChange={e => setNewPassword(e.target.value)}
                      placeholder="At least 4 characters"
                      minLength={4}
                      maxLength={128}
                      required
                      className="w-full rounded-xl bg-slate-900 border border-slate-700 focus:border-emerald-400 outline-none px-3 py-2 text-sm text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-300 mb-1">Confirm New Password *</label>
                    <input
                      type="password"
                      value={confirmPassword}
                      onChange={e => setConfirmPassword(e.target.value)}
                      placeholder="Re-enter new password"
                      minLength={4}
                      maxLength={128}
                      required
                      className="w-full rounded-xl bg-slate-900 border border-slate-700 focus:border-emerald-400 outline-none px-3 py-2 text-sm text-white"
                    />
                  </div>

                  {passFeedback && (
                    <div
                      className={`rounded-xl px-3.5 py-2.5 text-xs font-bold flex items-center gap-2 border ${
                        passFeedback.kind === 'ok'
                          ? 'bg-emerald-500/15 border-emerald-400/50 text-emerald-300'
                          : 'bg-rose-500/15 border-rose-400/50 text-rose-300'
                      }`}
                    >
                      {passFeedback.kind === 'ok' && <CheckCircle2 className="w-4 h-4 shrink-0" />}
                      <span>{passFeedback.text}</span>
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={savingPass}
                    className="arcade-btn px-5 py-2.5 rounded-xl bg-emerald-400 hover:bg-emerald-300 disabled:opacity-60 border-2 border-slate-950 text-slate-950 font-display font-extrabold text-sm cursor-pointer"
                  >
                    {savingPass ? 'Updating...' : 'Update Password'}
                  </button>
                </form>
              )}
            </div>
          )}
        </div>
      </div>
      {showVideoGallery && (
        <VideoGalleryModal
          username={user.username}
          token={token ?? undefined}
          onClose={() => setShowVideoGallery(false)}
        />
      )}
    </div>
  );
}
