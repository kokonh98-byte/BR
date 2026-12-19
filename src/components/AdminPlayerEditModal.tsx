import React, { useState } from 'react';
import {
  CheckCircle2,
  Coins,
  KeyRound,
  Landmark,
  Palette,
  PawPrint,
  Shield,
  ShieldAlert,
  Sparkles,
  User as UserIcon,
  X,
} from 'lucide-react';
import {
  ACHIEVEMENTS,
  DOGS,
  getAchievementBadgeMeta,
  getEffectiveBgs,
  getEffectiveSkins,
  getSkinDef,
  xpForNextLevel,
} from '../data/catalog';
import {
  ALL_USER_RANKS,
  type AdminCommandPermission,
  type AvatarFrameId,
  type OutfitCategory,
  type UserProfile,
  type UserRank,
} from '../types/game';
import { apiFetch } from '../utils/api';
import { sound } from '../utils/sound';
import { CharacterPreview, ItemThumb, SkinThumb } from './CharacterPreview';
import { getAllAvatarFrameDefs, getAvatarFrameDef } from './ProfileModal';
import { StaffRankBadge, copyPlayerIdToClipboard, formatPlayerId } from './RankBadge';
import { useSpringClose } from '../hooks/useSpringClose';

interface AdminEditablePlayer {
  playerId?: number;
  username: string;
  email: string;
  rank: UserRank;
  adminPermissions?: AdminCommandPermission[];
  trustPoints?: number;
  scamPoints?: number;
  muted: boolean;
  banned: boolean;
  gold: number;
  blue: number;
  bankGold?: number;
  bankBlue?: number;
  hasBankAccount?: boolean;
  bankAccountNumber?: string;
  best: number;
  xp: number;
  level: number;
  loginStreak: number;
  packs: number;
  wheelSpins: number;
  gamesPlayed: number;
  roundsWon: number;
  roundsLost?: number;
  boxjumps?: number;
  totalDistance?: number;
  totalEarnings?: number;
  created: number;
  lastLogin: number;
  skin: string;
  bg: string;
  bio?: string;
  avatarFrame?: AvatarFrameId;
  favoritePet?: string;
  hideInventory?: boolean;
  isGuest?: boolean;
  equipped?: Partial<Record<OutfitCategory, string>>;
  ownedSkins?: string[];
  ownedItems?: Record<string, string[]>;
  ownedBgs?: string[];
  achievements?: string[];
  dog?: { owned: string[]; equipped: string; name: string; level: number };
}

interface Props {
  player: AdminEditablePlayer;
  adminToken: string;
  canEditRankAndPerms: boolean;
  onOpenRankPopup?: () => void;
  onClose: () => void;
  onSaved: (updatedUser: UserProfile) => void;
}

type EditTab = 'profile' | 'economy' | 'cosmetics';

export const AdminPlayerEditModal: React.FC<Props> = ({
  player,
  adminToken,
  canEditRankAndPerms,
  onOpenRankPopup,
  onClose,
  onSaved,
}) => {
  const { handleClose, backdropClass, panelClass } = useSpringClose(onClose);
  const [tab, setTab] = useState<EditTab>('profile');
  const [username, setUsername] = useState(player.username);
  const [email, setEmail] = useState(player.email || '');
  const [newPassword, setNewPassword] = useState('');
  const [rank, setRank] = useState<UserRank>(player.rank);
  const [adminPasscode, setAdminPasscode] = useState('');

  const [gold, setGold] = useState(player.gold || 0);
  const [blue, setBlue] = useState(player.blue || 0);
  const [bankGold, setBankGold] = useState(player.bankGold || 0);
  const [bankBlue, setBankBlue] = useState(player.bankBlue || 0);
  const [best, setBest] = useState(player.best || 0);
  const [level, setLevel] = useState(player.level || 1);
  const [xp, setXp] = useState(player.xp || 0);
  const [gamesPlayed, setGamesPlayed] = useState(player.gamesPlayed || 0);
  const [roundsWon, setRoundsWon] = useState(player.roundsWon || 0);
  const [roundsLost, setRoundsLost] = useState(player.roundsLost || 0);
  const [loginStreak, setLoginStreak] = useState(player.loginStreak || 1);
  const [packs, setPacks] = useState(player.packs || 0);
  const [wheelSpins, setWheelSpins] = useState(player.wheelSpins || 0);
  const [trustPoints, setTrustPoints] = useState(player.trustPoints || 0);
  const [scamPoints, setScamPoints] = useState(player.scamPoints || 0);

  const [bio, setBio] = useState(player.bio || '');
  const [avatarFrame, setAvatarFrame] = useState<AvatarFrameId>(player.avatarFrame || 'classic');
  const [favoritePet, setFavoritePet] = useState<string>(player.favoritePet || 'none');
  const [skin, setSkin] = useState(player.skin || 'ember');
  const [bg, setBg] = useState(player.bg || 'default');
  const [hideInventory, setHideInventory] = useState(Boolean(player.hideInventory));
  const [muted, setMuted] = useState(Boolean(player.muted));
  const [banned, setBanned] = useState(Boolean(player.banned));

  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState(false);

  const effectiveSkins = getEffectiveSkins();
  const effectiveBgs = getEffectiveBgs();
  const frameDef = getAvatarFrameDef(avatarFrame);
  const skinDef = getSkinDef(skin);
  const nextXp = xpForNextLevel(Math.max(1, level));
  const xpPct = Math.min(100, Math.round((Math.max(0, xp) / nextXp) * 100));
  const rankChanged = rank !== player.rank;

  const equippedMap: Record<OutfitCategory, string> = {
    head: player.equipped?.head || 'none',
    eyes: player.equipped?.eyes || 'none',
    mouth: player.equipped?.mouth || 'none',
    neck: player.equipped?.neck || 'none',
    hands: player.equipped?.hands || 'none',
    shoes: player.equipped?.shoes || 'none',
    wings: player.equipped?.wings || 'none',
  };

  const displayPetId = favoritePet !== 'none' ? favoritePet : player.dog?.equipped || 'none';
  const earnedAch = ACHIEVEMENTS.filter(a => (player.achievements || []).includes(a.id));

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (rankChanged && !adminPasscode.trim()) {
      setErrorMsg('Changing Rank requires the Master Admin Panel Password.');
      setTab('cosmetics');
      return;
    }
    setBusy(true);
    setErrorMsg(null);
    sound.click();

    try {
      const payload: Record<string, unknown> = {
        username: username.trim(),
        email: email.trim(),
        gold: Math.max(0, Math.floor(Number(gold) || 0)),
        blue: Math.max(0, Math.floor(Number(blue) || 0)),
        bankGold: Math.max(0, Math.floor(Number(bankGold) || 0)),
        bankBlue: Math.max(0, Math.floor(Number(bankBlue) || 0)),
        best: Math.max(0, Math.floor(Number(best) || 0)),
        level: Math.max(1, Math.floor(Number(level) || 1)),
        xp: Math.max(0, Math.floor(Number(xp) || 0)),
        gamesPlayed: Math.max(0, Math.floor(Number(gamesPlayed) || 0)),
        roundsWon: Math.max(0, Math.floor(Number(roundsWon) || 0)),
        roundsLost: Math.max(0, Math.floor(Number(roundsLost) || 0)),
        loginStreak: Math.max(1, Math.floor(Number(loginStreak) || 1)),
        packs: Math.max(0, Math.floor(Number(packs) || 0)),
        wheelSpins: Math.max(0, Math.floor(Number(wheelSpins) || 0)),
        trustPoints: Math.max(0, Math.floor(Number(trustPoints) || 0)),
        scamPoints: Math.max(0, Math.floor(Number(scamPoints) || 0)),
        bio,
        avatarFrame,
        favoritePet,
        skin,
        bg,
        hideInventory,
        muted,
        banned,
      };
      if (newPassword.trim()) payload.newPassword = newPassword.trim();
      if (rankChanged && canEditRankAndPerms) {
        payload.rank = rank;
        payload.adminPasscode = adminPasscode.trim();
      }

      const res = await apiFetch<{ success: boolean; user: UserProfile; error?: string }>(
        `/api/admin/players/${encodeURIComponent(player.username)}/update`,
        {
          method: 'POST',
          token: adminToken,
          body: payload,
        },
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
    <div
      className={`fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-md flex items-center justify-center p-2 sm:p-5 select-none ${backdropClass}`}
      onClick={handleClose}
    >
      <div
        className={`w-full max-w-[820px] max-h-[94dvh] flex flex-col rounded-3xl bg-slate-900 border-[3px] border-amber-400/75 text-white shadow-2xl overflow-hidden ${panelClass}`}
        onClick={e => e.stopPropagation()}
      >
        {/* TOP HEADER (ProfileModal style) */}
        <div className="bg-gradient-to-r from-slate-950 via-amber-950/35 to-slate-950 border-b border-white/10 px-5 py-3.5 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <UserIcon className="w-5 h-5 text-amber-300 shrink-0" />
            <h2 className="font-display text-lg sm:text-2xl font-bold text-amber-300 truncate">
              Player Profile Inspector &amp; Editor · {player.username}
            </h2>
          </div>
          <button
            type="button"
            onClick={() => {
              sound.click();
              handleClose();
            }}
            className="arcade-btn w-8 h-8 rounded-full bg-red-600/90 hover:bg-red-500 border border-white/25 text-white flex items-center justify-center cursor-pointer shrink-0"
          >
            <X className="w-4 h-4 stroke-[3]" />
          </button>
        </div>

        {/* NAVIGATION TABS */}
        <div className="px-4 py-2 flex flex-wrap gap-2 bg-slate-950/75 border-b border-white/10">
          {(
            [
              { id: 'profile', label: 'Profile & Credentials', icon: <UserIcon className="w-3.5 h-3.5" /> },
              { id: 'economy', label: 'Wallets, Vault & Stats', icon: <Coins className="w-3.5 h-3.5" /> },
              { id: 'cosmetics', label: 'Skins, Cosmetics & Rank', icon: <Palette className="w-3.5 h-3.5" /> },
            ] as const
          ).map(t => (
            <button
              key={t.id}
              type="button"
              onClick={() => {
                sound.tab();
                setTab(t.id);
              }}
              className={`px-3.5 py-1.5 rounded-xl font-display text-xs sm:text-sm font-bold flex items-center gap-1.5 cursor-pointer transition ${
                tab === t.id
                  ? 'bg-amber-400 text-slate-950 shadow'
                  : 'bg-slate-800/80 text-slate-300 hover:bg-slate-700'
              }`}
            >
              {t.icon}
              <span>{t.label}</span>
            </button>
          ))}
        </div>

        {/* BODY */}
        <form onSubmit={handleSave} className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4 game-scroll">
          {errorMsg && (
            <div className="px-4 py-2.5 rounded-xl bg-rose-500/20 border border-rose-400 text-rose-200 text-xs font-bold flex items-center gap-2">
              <ShieldAlert className="w-4 h-4 shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}

          {/* PROFILE HERO CARD (Mirrors ProfileModal visually!) */}
          <div className="rounded-2xl bg-gradient-to-br from-slate-950 via-slate-900 to-indigo-950/60 border border-white/10 p-4 flex flex-col sm:flex-row items-center gap-4">
            <div
              className={`w-28 h-28 rounded-2xl bg-slate-900/90 flex items-center justify-center shrink-0 overflow-hidden ${frameDef.ringClass}`}
            >
              <CharacterPreview
                skinId={skin}
                equipped={equippedMap}
                dogId={displayPetId !== 'none' ? displayPetId : undefined}
                width={104}
                height={104}
                scale={0.86}
                animated
              />
            </div>

            <div className="flex-1 min-w-0 text-center sm:text-left space-y-1.5 w-full">
              <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2">
                <span className="font-display text-2xl font-bold text-white truncate">{username || player.username}</span>
                {typeof player.playerId === 'number' && (
                  <button
                    type="button"
                    onClick={() => {
                      sound.click();
                      copyPlayerIdToClipboard(player.playerId, player.username);
                      setCopiedId(true);
                      window.setTimeout(() => setCopiedId(false), 1800);
                    }}
                    className="px-2 py-0.5 rounded-md bg-slate-800 border border-amber-400/50 text-amber-300 font-mono text-xs font-bold hover:bg-slate-700 cursor-pointer"
                  >
                    {copiedId ? 'Copied!' : formatPlayerId(player.playerId)}
                  </button>
                )}
                <StaffRankBadge rank={rank} />
                <span className={`px-2 py-0.5 rounded-md text-[10px] font-extrabold ${frameDef.badgeClass}`}>
                  {frameDef.name}
                </span>
                {player.isGuest && (
                  <span className="px-2 py-0.5 rounded-md text-[10px] font-extrabold bg-slate-700 text-amber-300">
                    GUEST
                  </span>
                )}
                {muted && <span className="px-2 py-0.5 rounded-md text-[10px] font-extrabold bg-orange-600 text-white">MUTED</span>}
                {banned && <span className="px-2 py-0.5 rounded-md text-[10px] font-extrabold bg-rose-600 text-white">BANNED</span>}
              </div>

              <div className="flex flex-wrap items-center justify-center sm:justify-start gap-x-4 gap-y-1 text-xs font-bold text-slate-300">
                <span>Lv.{level} ({xpPct}% XP)</span>
                <span className="text-amber-300">Skin: {skinDef?.name || skin}</span>
                <span className="text-emerald-300">Trust: {trustPoints}</span>
                <span className="text-rose-300">Scam: {scamPoints}</span>
                <span className="text-sky-300 inline-flex items-center gap-1">
                  <PawPrint className="w-3.5 h-3.5" />
                  Pet: {displayPetId !== 'none' ? DOGS.find(d => d.id === displayPetId)?.name || displayPetId : 'None'}
                </span>
              </div>

              <div className="rounded-xl bg-slate-900/90 border border-slate-800 px-3 py-1.5 text-xs text-slate-200 italic truncate">
                {bio ? `"${bio}"` : 'No bio written yet.'}
              </div>
            </div>
          </div>

          {/* TAB 1: PROFILE & CREDENTIALS */}
          {tab === 'profile' && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <div>
                  <label className="block text-[11px] font-bold text-slate-300 mb-1">Username</label>
                  <input
                    type="text"
                    value={username}
                    onChange={e => setUsername(e.target.value)}
                    minLength={2}
                    maxLength={20}
                    required
                    className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white font-bold"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-300 mb-1">Email Address</label>
                  <input
                    type="email"
                    value={email}
                    onChange={e => setEmail(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white font-bold"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-amber-300 mb-1 flex items-center gap-1">
                    <KeyRound className="w-3.5 h-3.5" /> Set New Account Password (optional)
                  </label>
                  <input
                    type="password"
                    value={newPassword}
                    onChange={e => setNewPassword(e.target.value)}
                    placeholder="Enter new password (3+ chars) or leave blank"
                    className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-amber-400/40 text-white font-bold"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-300 mb-1">Bio / Status Quote</label>
                  <input
                    type="text"
                    maxLength={180}
                    value={bio}
                    onChange={e => setBio(e.target.value)}
                    placeholder="Player bio..."
                    className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
                <label className="flex items-center gap-2 rounded-xl bg-slate-950/70 border border-slate-800 px-3 py-2.5 font-bold cursor-pointer">
                  <input
                    type="checkbox"
                    checked={hideInventory}
                    onChange={e => setHideInventory(e.target.checked)}
                  />
                  <span>Lock / Hide Inventory</span>
                </label>
                <label className="flex items-center gap-2 rounded-xl bg-orange-950/35 border border-orange-500/40 px-3 py-2.5 font-bold text-orange-200 cursor-pointer">
                  <input type="checkbox" checked={muted} onChange={e => setMuted(e.target.checked)} />
                  <span>Chat Muted</span>
                </label>
                <label className="flex items-center gap-2 rounded-xl bg-rose-950/35 border border-rose-500/40 px-3 py-2.5 font-bold text-rose-200 cursor-pointer">
                  <input type="checkbox" checked={banned} onChange={e => setBanned(e.target.checked)} />
                  <span>Account Banned</span>
                </label>
              </div>

              {/* Account Metadata + Badges Readout */}
              <div className="rounded-2xl bg-slate-950/60 border border-slate-800 p-3.5 space-y-2.5">
                <div className="flex flex-wrap justify-between gap-2 text-[11px] text-slate-400">
                  <span>Member Since: {player.created ? new Date(player.created).toLocaleString() : '—'}</span>
                  <span>Last Login: {player.lastLogin ? new Date(player.lastLogin).toLocaleString() : '—'}</span>
                </div>
                <div className="text-[11px] font-bold text-amber-300">
                  Unlocked Achievement Badges ({earnedAch.length} / {ACHIEVEMENTS.length})
                </div>
                {earnedAch.length === 0 ? (
                  <div className="text-xs text-slate-500">No achievements unlocked yet.</div>
                ) : (
                  <div className="flex flex-wrap gap-1.5">
                    {earnedAch.map(a => {
                      const meta = getAchievementBadgeMeta(a);
                      return (
                        <span
                          key={a.id}
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-lg border text-[10px] font-bold text-white ${meta.bgClass} ${meta.borderClass}`}
                        >
                          <span>{meta.icon}</span>
                          <span>{a.name}</span>
                        </span>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* TAB 2: WALLETS, BANK VAULT & STATS */}
          {tab === 'economy' && (
            <div className="space-y-4">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                <div className="rounded-xl bg-amber-500/10 border border-amber-400/35 p-3">
                  <label className="block text-[10px] uppercase font-bold text-amber-300 mb-1">Wallet Gold 🪙</label>
                  <input
                    type="number"
                    min={0}
                    value={gold}
                    onChange={e => setGold(Number(e.target.value))}
                    className="w-full px-2.5 py-1.5 rounded-lg bg-slate-950 border border-amber-400/40 font-num font-bold text-amber-300"
                  />
                </div>
                <div className="rounded-xl bg-sky-500/10 border border-sky-400/35 p-3">
                  <label className="block text-[10px] uppercase font-bold text-sky-300 mb-1">Wallet Blue 💎</label>
                  <input
                    type="number"
                    min={0}
                    value={blue}
                    onChange={e => setBlue(Number(e.target.value))}
                    className="w-full px-2.5 py-1.5 rounded-lg bg-slate-950 border border-sky-400/40 font-num font-bold text-sky-300"
                  />
                </div>
                <div className="rounded-xl bg-emerald-500/10 border border-emerald-400/35 p-3">
                  <label className="block text-[10px] uppercase font-bold text-emerald-300 mb-1 flex items-center gap-1">
                    <Landmark className="w-3 h-3" /> Bank Gold
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={bankGold}
                    onChange={e => setBankGold(Number(e.target.value))}
                    className="w-full px-2.5 py-1.5 rounded-lg bg-slate-950 border border-emerald-400/40 font-num font-bold text-white"
                  />
                </div>
                <div className="rounded-xl bg-cyan-500/10 border border-cyan-400/35 p-3">
                  <label className="block text-[10px] uppercase font-bold text-cyan-300 mb-1">Bank Blue</label>
                  <input
                    type="number"
                    min={0}
                    value={bankBlue}
                    onChange={e => setBankBlue(Number(e.target.value))}
                    className="w-full px-2.5 py-1.5 rounded-lg bg-slate-950 border border-cyan-400/40 font-num font-bold text-white"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2.5 text-xs">
                {[
                  { label: 'Level', val: level, set: setLevel, min: 1 },
                  { label: 'XP', val: xp, set: setXp, min: 0 },
                  { label: 'Best Score (m)', val: best, set: setBest, min: 0 },
                  { label: 'Login Streak (d)', val: loginStreak, set: setLoginStreak, min: 1 },
                  { label: 'Runs Played', val: gamesPlayed, set: setGamesPlayed, min: 0 },
                  { label: 'MP Wins', val: roundsWon, set: setRoundsWon, min: 0 },
                  { label: 'MP Losses', val: roundsLost, set: setRoundsLost, min: 0 },
                  { label: 'Mystery Packs', val: packs, set: setPacks, min: 0 },
                  { label: 'Wheel Spins', val: wheelSpins, set: setWheelSpins, min: 0 },
                  { label: '🛡️ Trust Points', val: trustPoints, set: setTrustPoints, min: 0 },
                  { label: '⚠️ Scam Points', val: scamPoints, set: setScamPoints, min: 0 },
                ].map(f => (
                  <div key={f.label} className="rounded-xl bg-slate-950/70 border border-slate-800 p-2.5">
                    <label className="block text-[10px] uppercase font-bold text-slate-400 mb-1">{f.label}</label>
                    <input
                      type="number"
                      min={f.min}
                      value={f.val}
                      onChange={e => f.set(Number(e.target.value))}
                      className="w-full px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-700 font-num font-bold text-white"
                    />
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* TAB 3: COSMETICS, SKIN, FRAME & RANK */}
          {tab === 'cosmetics' && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <div className="rounded-xl bg-slate-950/70 border border-slate-800 p-3 space-y-2">
                  <label className="block text-[11px] font-bold text-amber-300">Equipped Skin (Grants if unowned)</label>
                  <div className="flex items-center gap-2">
                    <SkinThumb skinId={skin} size={36} />
                    <select
                      value={skin}
                      onChange={e => setSkin(e.target.value)}
                      className="flex-1 px-3 py-2 rounded-lg bg-slate-900 border border-slate-700 text-white font-bold"
                    >
                      {effectiveSkins.map(s => (
                        <option key={s.id} value={s.id}>
                          {s.name} ({s.rarity})
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="rounded-xl bg-slate-950/70 border border-slate-800 p-3 space-y-2">
                  <label className="block text-[11px] font-bold text-sky-300">Equipped Background (Grants if unowned)</label>
                  <select
                    value={bg}
                    onChange={e => setBg(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg bg-slate-900 border border-slate-700 text-white font-bold"
                  >
                    {effectiveBgs.map(b => (
                      <option key={b.id} value={b.id}>
                        {b.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="rounded-xl bg-slate-950/70 border border-slate-800 p-3 space-y-2">
                  <label className="block text-[11px] font-bold text-purple-300 flex items-center gap-1">
                    <Sparkles className="w-3.5 h-3.5" /> Avatar Frame
                  </label>
                  <select
                    value={avatarFrame}
                    onChange={e => setAvatarFrame(e.target.value as AvatarFrameId)}
                    className="w-full px-3 py-2 rounded-lg bg-slate-900 border border-slate-700 text-white font-bold"
                  >
                    {getAllAvatarFrameDefs().map(f => (
                      <option key={f.id} value={f.id}>
                        {f.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="rounded-xl bg-slate-950/70 border border-slate-800 p-3 space-y-2">
                  <label className="block text-[11px] font-bold text-emerald-300 flex items-center gap-1">
                    <PawPrint className="w-3.5 h-3.5" /> Favorite Pet
                  </label>
                  <select
                    value={favoritePet}
                    onChange={e => setFavoritePet(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg bg-slate-900 border border-slate-700 text-white font-bold"
                  >
                    <option value="none">None</option>
                    {DOGS.filter(d => d.id !== 'none').map(d => (
                      <option key={d.id} value={d.id}>
                        {d.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Owned Items Viewer */}
              {player.ownedItems && (
                <div className="rounded-xl bg-slate-950/70 border border-slate-800 p-3">
                  <div className="text-[11px] font-bold uppercase text-slate-400 mb-2">
                    Owned Wardrobe Items &amp; Skins
                  </div>
                  <div className="flex flex-wrap gap-1.5 max-h-28 overflow-y-auto game-scroll">
                    {(player.ownedSkins || []).map(sid => (
                      <div key={`sk:${sid}`} className="flex items-center gap-1 px-2 py-1 rounded-lg bg-slate-900 border border-slate-700 text-[10px] font-bold">
                        <SkinThumb skinId={sid} size={18} />
                        <span>{sid}</span>
                      </div>
                    ))}
                    {(['head', 'eyes', 'mouth', 'neck', 'hands', 'shoes', 'wings'] as OutfitCategory[]).flatMap(cat =>
                      (player.ownedItems?.[cat] || []).map(iid => (
                        <div key={`${cat}:${iid}`} className="flex items-center gap-1 px-2 py-1 rounded-lg bg-slate-900 border border-slate-700 text-[10px] font-bold">
                          <ItemThumb category={cat} itemId={iid} size={18} />
                          <span>{iid}</span>
                        </div>
                      )),
                    )}
                  </div>
                </div>
              )}

              {/* Rank & Master Admin Access Controls */}
              <div className="rounded-2xl bg-slate-950 border border-amber-400/50 p-3.5 space-y-2.5 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="font-display font-bold text-amber-300 flex items-center gap-1.5">
                    <Shield className="w-4 h-4" />
                    <span>Account Rank &amp; Admin Permissions</span>
                  </div>
                  {canEditRankAndPerms && onOpenRankPopup && (
                    <button
                      type="button"
                      onClick={onOpenRankPopup}
                      className="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-500 text-white font-bold flex items-center gap-1.5 cursor-pointer"
                    >
                      <KeyRound className="w-3.5 h-3.5" /> Configure Tab/Command Permissions
                    </button>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] font-bold text-slate-300 mb-1">Account Rank</label>
                    <select
                      value={rank}
                      disabled={!canEditRankAndPerms}
                      onChange={e => setRank(e.target.value as UserRank)}
                      className="w-full px-3 py-2 rounded-lg bg-slate-900 border border-amber-500/40 text-amber-300 font-bold disabled:opacity-50"
                    >
                      {ALL_USER_RANKS.map(r => (
                        <option key={r.value} value={r.value}>
                          {r.label}
                        </option>
                      ))}
                    </select>
                  </div>
                  {rankChanged && canEditRankAndPerms && (
                    <div>
                      <label className="block text-[11px] font-bold text-rose-300 mb-1">
                        Master Admin Password (Required to Change Rank)
                      </label>
                      <input
                        type="password"
                        value={adminPasscode}
                        onChange={e => setAdminPasscode(e.target.value)}
                        placeholder="Enter Master Admin Password"
                        className="w-full px-3 py-2 rounded-lg bg-slate-900 border border-rose-400/60 text-white font-bold"
                      />
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* SAVE FOOTER */}
          <div className="flex gap-3 pt-3 border-t border-white/10">
            <button
              type="button"
              onClick={() => {
                sound.click();
                onClose();
              }}
              className="flex-1 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 font-display text-sm font-bold text-slate-300 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={busy}
              className="arcade-btn flex-1 py-2.5 rounded-xl bg-gradient-to-r from-amber-400 to-orange-500 border-2 border-slate-950 font-display text-sm font-black text-slate-950 shadow cursor-pointer disabled:opacity-50 flex items-center justify-center gap-1.5"
            >
              <CheckCircle2 className="w-4 h-4" />
              <span>{busy ? 'Saving Profile...' : 'Save Full Player Profile'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
