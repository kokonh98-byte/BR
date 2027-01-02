import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Check,
  Copy,
  Dices,
  Handshake,
  Lock,
  MessageSquareOff,
  Shield,
  ShieldCheck,
  Sparkles,
  Swords,
  Trophy,
  UserX,
  X,
} from 'lucide-react';
import {
  ACHIEVEMENTS,
  DOGS,
  MYSTERY_PACK_IMAGE_URL,
  PRANK_EFFECTS,
  getAchievementBadgeMeta,
  getBgDef,
  getItemDef,
  getMysteryPackDef,
  getSkinDef,
} from '../data/catalog';
import {
  hasAnyCommandPermission,
  hasStaffPermission,
  isStaffRank,
  type InspectedPlayerProfile,
  type MiniGameKind,
  type OutfitCategory,
  type PrankEffectId,
  type TradeItemRef,
  type UserProfile,
} from '../types/game';
import { apiFetch, resolveServerUrl } from '../utils/api';
import { getRarityMeta } from '../utils/rarity';
import { sound } from '../utils/sound';
import { CharacterPreview, ItemThumb, SkinThumb } from './CharacterPreview';
import { getAvatarFrameDef } from './ProfileModal';
import { StaffRankBadge, copyPlayerIdToClipboard, formatPlayerId } from './RankBadge';
import { useSpringClose } from '../hooks/useSpringClose';

interface PlayerInspectorModalProps {
  targetUsername: string;
  currentUsername: string;
  currentUser?: UserProfile;
  token: string | null;
  onClose: () => void;
  onInviteRace?: (username: string) => void;
  onInviteCoinFlip?: (username: string) => void;
  onInviteMiniGame?: (username: string, gameKind: MiniGameKind) => void;
  onDirectTrade?: (username: string) => void;
}

function getInspectedRarity(item: TradeItemRef): string {
  if (item.kind === 'pack') return 'event';
  if (item.kind === 'skin') return getSkinDef(item.id)?.rarity || 'normal';
  if (item.kind === 'bg') return getBgDef(item.id)?.rarity || 'rare';
  if (item.kind === 'dog') return 'event';
  return getItemDef(item.kind as OutfitCategory, item.id)?.rarity || 'normal';
}

function InspectedItemTile({ item, qty }: { item: TradeItemRef; qty: number }) {
  const rarityMeta = getRarityMeta(getInspectedRarity(item));
  let thumb: React.ReactNode = null;
  if (item.kind === 'pack') {
    const pack = getMysteryPackDef(item.id);
    thumb = (
      <img
        src={resolveServerUrl(pack.imageUrl || MYSTERY_PACK_IMAGE_URL)}
        alt={item.name || pack.name || 'Mystery Pack'}
        crossOrigin="anonymous"
        decoding="async"
        referrerPolicy="no-referrer"
        className="w-8 h-8 rounded-md object-cover border border-amber-400/80 shrink-0"
      />
    );
  } else if (item.kind === 'skin') {
    thumb = <SkinThumb skinId={item.id} size={32} />;
  } else if (item.kind === 'bg') {
    const bg = getBgDef(item.id);
    thumb = bg?.imageUrl ? (
      <img
        src={resolveServerUrl(bg.imageUrl)}
        alt={item.name}
        crossOrigin="anonymous"
        decoding="async"
        referrerPolicy="no-referrer"
        className="w-8 h-8 rounded-md object-cover border border-slate-900 shrink-0"
      />
    ) : (
      <div
        className="w-8 h-8 rounded-md border border-slate-900 shrink-0"
        style={{
          background: bg
            ? `linear-gradient(180deg, ${bg.skyTop}, ${bg.skyBottom} 65%, ${bg.hillFront} 70%)`
            : 'linear-gradient(180deg, #38bdf8, #22c55e)',
        }}
      />
    );
  } else if (item.kind === 'dog') {
    const dog = DOGS.find(d => d.id === item.id);
    thumb = (
      <div
        style={{ background: dog?.color || '#eab308' }}
        className="w-8 h-8 rounded-md border border-slate-900 flex items-center justify-center text-sm shrink-0"
      >
        🐶
      </div>
    );
  } else {
    thumb = <ItemThumb category={item.kind as OutfitCategory} itemId={item.id} size={32} />;
  }

  return (
    <div
      title={`${item.name} (${item.kind} · ${rarityMeta.label}) ×${qty}`}
      className={`relative shrink-0 w-14 rounded-xl border-2 p-1 flex flex-col items-center gap-0.5 ${rarityMeta.borderClass} ${rarityMeta.bgClass} ${rarityMeta.glowClass}`}
    >
      {thumb}
      <span className="text-[8px] font-bold text-slate-100 truncate w-full text-center leading-tight">
        {item.name}
      </span>
      {qty > 1 && (
        <span className="absolute -top-1 -right-1 px-1 rounded bg-emerald-500 text-slate-950 font-num text-[8px] font-black border border-slate-950 shadow leading-tight">
          ×{qty}
        </span>
      )}
    </div>
  );
}

export function PlayerInspectorModal({
  targetUsername,
  currentUsername,
  currentUser,
  token,
  onClose,
  onInviteRace,
  onInviteCoinFlip,
  onInviteMiniGame,
  onDirectTrade,
}: PlayerInspectorModalProps) {
  const { handleClose, backdropClass, panelClass } = useSpringClose(onClose);
  const [profile, setProfile] = useState<InspectedPlayerProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [copiedId, setCopiedId] = useState(false);
  const [staffStatus, setStaffStatus] = useState('');
  const [staffBusy, setStaffBusy] = useState(false);
  const [prankBusy, setPrankBusy] = useState<'bc' | 'stripe' | null>(null);
  const [prankStatus, setPrankStatus] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const [selectedPrankId, setSelectedPrankId] = useState<PrankEffectId | 'random'>('random');

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError('');
    apiFetch<{ profile: InspectedPlayerProfile }>(
      `/api/player/profile/${encodeURIComponent(targetUsername)}`,
      { token },
    )
      .then(res => {
        if (active) setProfile(res.profile);
      })
      .catch(err => {
        if (active) setError(err instanceof Error ? err.message : 'Could not load player profile.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [targetUsername, token]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') handleClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [handleClose]);

  const isSelf = targetUsername.toLowerCase() === currentUsername.toLowerCase();
  const activeSkin = profile ? getSkinDef(profile.skin) : undefined;
  const equippedList = profile
    ? (['head', 'eyes', 'mouth', 'neck', 'hands', 'shoes', 'wings'] as OutfitCategory[])
        .map(cat => {
          const id = profile.equipped[cat];
          if (!id || id === 'none') return null;
          return { cat, name: getItemDef(cat, id)?.name || id };
        })
        .filter((x): x is { cat: OutfitCategory; name: string } => Boolean(x))
    : [];
  const favPetId = profile
    ? profile.favoritePet && profile.favoritePet !== 'none'
      ? profile.favoritePet
      : profile.dogEquipped
    : 'none';
  const favPetName =
    favPetId && favPetId !== 'none' ? DOGS.find(d => d.id === favPetId)?.name || favPetId : 'None';

  return (
    <div
      className={`fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-2 sm:p-4 select-none ${backdropClass}`}
      onClick={handleClose}
    >
      <div
        className={`w-full max-w-xl max-h-[90dvh] flex flex-col rounded-2xl border-2 border-amber-400/85 bg-slate-900/98 text-white shadow-[0_24px_64px_rgba(0,0,0,0.7)] overflow-hidden ${panelClass}`}
        onClick={e => e.stopPropagation()}
      >
        {/* Compact Header */}
        <div className="shrink-0 px-3 sm:px-4 py-2 bg-gradient-to-r from-slate-950 via-amber-950/40 to-slate-950 border-b border-white/10 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <Shield className="w-4 h-4 text-amber-400 shrink-0" />
            <span className="font-display text-sm sm:text-base font-bold truncate">
              Player Card · {targetUsername}
            </span>
          </div>
          <button
            type="button"
            onClick={() => {
              sound.click();
              handleClose();
            }}
            className="w-7 h-7 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-600 flex items-center justify-center cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Scrollable Compact Body */}
        <div className="flex-1 min-h-0 overflow-y-auto game-scroll p-2.5 sm:p-3.5 space-y-2.5">
          {loading ? (
            <div className="py-10 text-center text-xs font-bold text-slate-400">Loading player card...</div>
          ) : error || !profile ? (
            <div className="py-8 text-center text-xs font-bold text-rose-300">{error || 'Player unavailable.'}</div>
          ) : (
            <>
              {/* COMPACT SIDE-BY-SIDE IDENTITY CARD (works on phone AND desktop!) */}
              <div className="flex gap-2.5 sm:gap-3 items-start bg-slate-950/75 border border-white/10 rounded-xl p-2.5">
                <div
                  className={`w-20 h-24 sm:w-24 sm:h-28 rounded-xl bg-gradient-to-b from-slate-800 to-slate-950 flex items-center justify-center shrink-0 overflow-hidden ${
                    getAvatarFrameDef(profile.avatarFrame).ringClass
                  }`}
                >
                  <CharacterPreview
                    skinId={profile.skin}
                    equipped={profile.equipped}
                    dogId={favPetId}
                    width={92}
                    height={108}
                    scale={0.74}
                    animated
                  />
                </div>

                <div className="flex-1 min-w-0 space-y-1.5">
                  <div className="flex flex-wrap items-center gap-1">
                    <span className="font-display text-base sm:text-lg font-bold leading-none truncate">
                      {profile.username}
                    </span>
                    {(profile.username === currentUsername ||
                      (currentUser && (isStaffRank(currentUser.rank) || hasAnyCommandPermission(currentUser)))) && (
                      <button
                        type="button"
                        onClick={() => {
                          sound.click();
                          copyPlayerIdToClipboard(profile.playerId, profile.username);
                          setCopiedId(true);
                          window.setTimeout(() => setCopiedId(false), 1800);
                        }}
                        title="Copy Player ID"
                        className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-slate-900 border border-amber-400/45 text-amber-300 font-mono text-[9px] font-bold hover:bg-slate-800 cursor-pointer"
                      >
                        <span>{formatPlayerId(profile.playerId)}</span>
                        {copiedId ? <Check className="w-2.5 h-2.5 text-emerald-400" /> : <Copy className="w-2.5 h-2.5" />}
                      </button>
                    )}
                    <StaffRankBadge rank={profile.rank} compact />
                    <span
                      className={`px-1.5 py-0.5 rounded text-[9px] font-extrabold ${
                        profile.online
                          ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-400/40'
                          : 'bg-slate-800 text-slate-400'
                      }`}
                    >
                      {profile.online ? '● Online' : '○ Offline'}
                    </span>
                    {profile.isBot && (
                      <span className="px-1.5 py-0.5 rounded text-[9px] font-extrabold bg-sky-500/20 text-sky-300 border border-sky-400/40">
                        🤖 Bot
                      </span>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5 text-[10px] font-bold">
                    <span className="text-amber-300">Lv.{profile.level} · {activeSkin?.name || profile.skin}</span>
                    <span className="inline-flex items-center gap-0.5 px-1.5 py-0.2 rounded bg-emerald-500/15 border border-emerald-400/35 text-emerald-300">
                      <ShieldCheck className="w-2.5 h-2.5" /> {profile.trustPoints ?? 0}
                    </span>
                    <span className="inline-flex items-center gap-0.5 px-1.5 py-0.2 rounded bg-rose-500/15 border border-rose-400/35 text-rose-300">
                      <AlertTriangle className="w-2.5 h-2.5" /> {profile.scamPoints ?? 0}
                    </span>
                  </div>

                  {profile.bio && (
                    <div className="text-[10px] italic text-slate-300 bg-slate-900/85 border border-white/10 rounded-lg px-2 py-0.5 truncate">
                      "{profile.bio}"
                    </div>
                  )}

                  {/* Compact 3-cell Stats Strip */}
                  <div className="grid grid-cols-3 gap-1 text-center bg-slate-900/90 border border-white/10 rounded-lg py-1 px-1">
                    <div>
                      <div className="text-[8px] font-bold uppercase text-slate-400 leading-none">Best</div>
                      <div className="font-num text-[11px] font-extrabold text-white mt-0.5">{profile.stats.best}m</div>
                    </div>
                    <div className="border-x border-white/10">
                      <div className="text-[8px] font-bold uppercase text-slate-400 leading-none">Wins</div>
                      <div className="font-num text-[11px] font-extrabold text-emerald-300 mt-0.5">{profile.stats.roundsWon}</div>
                    </div>
                    <div>
                      <div className="text-[8px] font-bold uppercase text-slate-400 leading-none">Pet</div>
                      <div className="text-[10px] font-bold text-sky-300 truncate mt-0.5">{favPetName}</div>
                    </div>
                  </div>
                </div>
              </div>

              {/* Single-row horizontally scrollable Outfit & Badges (keeps height tiny!) */}
              {(equippedList.length > 0 || (Array.isArray(profile.achievements) && profile.achievements.length > 0)) && (
                <div className="flex flex-col gap-1.5 bg-slate-950/55 border border-white/10 rounded-xl px-2.5 py-2">
                  {equippedList.length > 0 && (
                    <div className="flex items-center gap-1 overflow-x-auto game-scroll pb-0.5">
                      <span className="text-[9px] font-black uppercase text-slate-400 shrink-0 mr-0.5">Gear:</span>
                      {equippedList.map(eq => (
                        <span
                          key={eq.cat}
                          className="shrink-0 px-1.5 py-0.5 rounded bg-slate-800 border border-slate-700 text-[9px] font-bold text-slate-200 whitespace-nowrap"
                        >
                          {eq.name}
                        </span>
                      ))}
                    </div>
                  )}
                  {Array.isArray(profile.achievements) && profile.achievements.length > 0 && (
                    <div className="flex items-center gap-1 overflow-x-auto game-scroll pb-0.5">
                      <span className="text-[9px] font-black uppercase text-amber-300 shrink-0 mr-0.5">Badges:</span>
                      {profile.achievements.slice(0, 10).map(achId => {
                        const ach = ACHIEVEMENTS.find(a => a.id === achId);
                        if (!ach) return null;
                        const meta = getAchievementBadgeMeta(ach);
                        return (
                          <span
                            key={ach.id}
                            title={`${ach.name} (${meta.label}): ${ach.desc}`}
                            className={`shrink-0 inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded border text-[9px] font-bold text-white whitespace-nowrap ${meta.bgClass} ${meta.borderClass}`}
                          >
                            <span>{meta.icon}</span>
                            <span>{ach.name}</span>
                          </span>
                        );
                      })}
                      {profile.achievements.length > 10 && (
                        <span className="shrink-0 text-[9px] font-bold text-slate-400">
                          +{profile.achievements.length - 10}
                        </span>
                      )}
                    </div>
                  )}
                </div>
              )}

              {/* Compact Inventory Row */}
              <div className="rounded-xl bg-slate-950/70 border border-white/10 px-2.5 py-2">
                <div className="flex items-center justify-between mb-1">
                  <span className="text-[10px] font-display font-bold uppercase tracking-wider text-slate-300">
                    Inventory &amp; Balance
                  </span>
                  {!profile.hideInventory && (
                    <div className="flex items-center gap-2 font-num text-[11px] font-bold">
                      <span className="text-amber-300">🪙 {profile.gold ?? 0}</span>
                      <span className="text-sky-300">💎 {profile.blue ?? 0}</span>
                    </div>
                  )}
                </div>

                {profile.hideInventory ? (
                  <div className="flex items-center justify-center gap-1.5 py-1.5 px-2 rounded-lg bg-slate-900/90 border border-white/10 text-[10px] font-bold text-amber-300">
                    <Lock className="w-3.5 h-3.5 shrink-0" />
                    <span>Inventory &amp; coins hidden (Outfit only).</span>
                  </div>
                ) : !profile.items || profile.items.length === 0 ? (
                  <div className="py-1.5 text-center text-[10px] text-slate-400">No tradeable items found.</div>
                ) : (
                  <div className="flex flex-nowrap items-stretch gap-1.5 overflow-x-auto game-scroll pb-1">
                    {profile.items.map(entry => (
                      <InspectedItemTile
                        key={`${entry.kind}:${entry.id}`}
                        item={{ kind: entry.kind, id: entry.id, name: entry.name }}
                        qty={entry.qty}
                      />
                    ))}
                  </div>
                )}
              </div>

              {/* Compact Action Row (Real players only — bots show full Challenge Games card below) */}
              {!isSelf && profile.online && !profile.isBot && (onInviteRace || onInviteCoinFlip || onDirectTrade) && (
                <div className="grid grid-cols-3 gap-1.5 sm:gap-2">
                  {onInviteRace && (
                    <button
                      type="button"
                      onClick={() => {
                        sound.click();
                        onInviteRace(profile.username);
                        onClose();
                      }}
                      className="arcade-btn py-2 px-1.5 sm:px-2.5 rounded-xl bg-gradient-to-b from-sky-500 to-blue-700 border border-slate-950 text-white font-display text-[10px] sm:text-xs font-bold flex items-center justify-center gap-1 cursor-pointer whitespace-nowrap"
                    >
                      <Swords className="w-3.5 h-3.5 shrink-0" />
                      <span>1v1 Race</span>
                    </button>
                  )}
                  {onInviteCoinFlip && (
                    <button
                      type="button"
                      onClick={() => {
                        sound.click();
                        onInviteCoinFlip(profile.username);
                        onClose();
                      }}
                      className="arcade-btn py-2 px-1.5 sm:px-2.5 rounded-xl bg-gradient-to-b from-amber-400 to-orange-600 border border-slate-950 text-slate-950 font-display text-[10px] sm:text-xs font-extrabold flex items-center justify-center gap-1 cursor-pointer whitespace-nowrap"
                    >
                      <Dices className="w-3.5 h-3.5 shrink-0" />
                      <span>CoinFlip</span>
                    </button>
                  )}
                  {onDirectTrade && (
                    <button
                      type="button"
                      onClick={() => {
                        sound.click();
                        onDirectTrade(profile.username);
                        onClose();
                      }}
                      className="arcade-btn py-2 px-1.5 sm:px-2.5 rounded-xl bg-gradient-to-b from-emerald-400 to-emerald-600 border border-slate-950 text-slate-950 font-display text-[10px] sm:text-xs font-extrabold flex items-center justify-center gap-1 cursor-pointer whitespace-nowrap"
                    >
                      <Handshake className="w-3.5 h-3.5 shrink-0" />
                      <span>Trade</span>
                    </button>
                  )}
                </div>
              )}
              {!isSelf && !profile.online && (
                <div className="flex items-center justify-center gap-1.5 text-[10px] font-bold text-slate-400 py-0.5">
                  <Trophy className="w-3 h-3" />
                  <span>Offline — invites &amp; pranks available when online.</span>
                </div>
              )}

              {/* Challenge Games List for Bots (replaces Pranks) */}
              {!isSelf && profile.online && profile.isBot && (
                <div className="rounded-xl bg-gradient-to-r from-sky-950/65 via-indigo-950/60 to-slate-950/85 border border-sky-400/45 p-2.5 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 text-[10px] font-display font-extrabold text-sky-300 uppercase tracking-wider">
                      <Swords className="w-3.5 h-3.5" />
                      <span>Challenge {profile.username}</span>
                    </div>
                    <span className="text-[9px] font-bold text-slate-400">Pick any game</span>
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
                    {onInviteRace && (
                      <button
                        type="button"
                        onClick={() => {
                          sound.click();
                          onInviteRace(profile.username);
                          onClose();
                        }}
                        className="arcade-btn py-2 px-2 rounded-xl bg-gradient-to-b from-sky-500 to-blue-700 border border-slate-950 text-white font-display text-[10px] sm:text-[11px] font-extrabold flex items-center justify-center gap-1 cursor-pointer whitespace-nowrap"
                      >
                        <span>🏁</span>
                        <span>1v1 Race</span>
                      </button>
                    )}
                    {(
                      [
                        { kind: 'coinflip', icon: '🪙', label: 'CoinFlip', cls: 'from-amber-400 to-orange-600 text-slate-950' },
                        { kind: 'tictactoe', icon: '⭕', label: 'Tic-Tac-Toe', cls: 'from-emerald-400 to-teal-600 text-slate-950' },
                        { kind: 'dotsandboxes', icon: '🔲', label: 'Dots & Boxes', cls: 'from-cyan-400 to-sky-600 text-slate-950' },
                        { kind: 'mills', icon: '⚫', label: 'Morris', cls: 'from-violet-400 to-purple-600 text-white' },
                        { kind: 'rps', icon: '✊', label: 'RPS Duel', cls: 'from-rose-400 to-pink-600 text-white' },
                      ] as Array<{ kind: MiniGameKind; icon: string; label: string; cls: string }>
                    ).map(g => {
                      const handler =
                        onInviteMiniGame
                          ? () => onInviteMiniGame(profile.username, g.kind)
                          : g.kind === 'coinflip' && onInviteCoinFlip
                            ? () => onInviteCoinFlip(profile.username)
                            : null;
                      if (!handler) return null;
                      return (
                        <button
                          key={g.kind}
                          type="button"
                          onClick={() => {
                            sound.click();
                            handler();
                            onClose();
                          }}
                          className={`arcade-btn py-2 px-2 rounded-xl bg-gradient-to-b ${g.cls} border border-slate-950 font-display text-[10px] sm:text-[11px] font-extrabold flex items-center justify-center gap-1 cursor-pointer whitespace-nowrap`}
                        >
                          <span>{g.icon}</span>
                          <span>{g.label}</span>
                        </button>
                      );
                    })}
                  </div>
                  {onDirectTrade && (
                    <button
                      type="button"
                      onClick={() => {
                        sound.click();
                        onDirectTrade(profile.username);
                        onClose();
                      }}
                      className="arcade-btn w-full py-2 px-3 rounded-xl bg-gradient-to-b from-emerald-400 to-emerald-600 border border-slate-950 text-slate-950 font-display text-xs font-extrabold flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <Handshake className="w-3.5 h-3.5 shrink-0" />
                      <span>Trade with {profile.username}</span>
                    </button>
                  )}
                </div>
              )}

              {/* Compact Prank Picker ("ПАКОСТИ") — Real players only */}
              {!isSelf && profile.online && !profile.isBot && token && (
                <div className="rounded-xl bg-gradient-to-r from-fuchsia-950/60 via-purple-950/60 to-slate-950/80 border border-fuchsia-400/45 p-2 space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1 text-[10px] font-display font-extrabold text-fuchsia-300 uppercase tracking-wider">
                      <Sparkles className="w-3 h-3" />
                      <span>Prank {profile.username}</span>
                    </div>
                    <select
                      value={selectedPrankId}
                      onChange={e => setSelectedPrankId(e.target.value as PrankEffectId | 'random')}
                      className="bg-slate-950/90 border border-fuchsia-400/40 rounded-lg px-2 py-0.5 text-[10px] font-bold text-fuchsia-200 max-w-[165px]"
                    >
                      <option value="random">🎲 Random ({PRANK_EFFECTS.length})</option>
                      {PRANK_EFFECTS.map(eff => (
                        <option key={eff.id} value={eff.id}>
                          {eff.emoji} {eff.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      disabled={prankBusy !== null}
                      onClick={async () => {
                        sound.click();
                        setPrankBusy('bc');
                        setPrankStatus(null);
                        try {
                          const res = await apiFetch<{ prank?: { effectName?: string } }>('/api/prank/send', {
                            method: 'POST',
                            token,
                            body: {
                              targetUsername: profile.username,
                              effectId: selectedPrankId === 'random' ? undefined : selectedPrankId,
                            },
                          });
                          sound.buy();
                          setPrankStatus({
                            kind: 'ok',
                            text: `Sent ${res.prank?.effectName || 'a prank'}!`,
                          });
                        } catch (err) {
                          sound.errorBuzz();
                          setPrankStatus({
                            kind: 'err',
                            text: err instanceof Error ? err.message : 'Failed to send prank.',
                          });
                        } finally {
                          setPrankBusy(null);
                        }
                      }}
                      className="arcade-btn py-1.5 px-2 rounded-xl bg-gradient-to-b from-sky-400 to-blue-600 border border-slate-950 text-white font-display text-[10px] sm:text-[11px] font-extrabold cursor-pointer disabled:opacity-50"
                    >
                      {prankBusy === 'bc' ? 'Sending...' : '💎 1,000 BC Prank'}
                    </button>
                    <button
                      type="button"
                      disabled={prankBusy !== null}
                      onClick={async () => {
                        sound.click();
                        setPrankBusy('stripe');
                        setPrankStatus(null);
                        try {
                          const sess = await apiFetch<{
                            sessionId: string;
                            checkoutUrl?: string;
                            isDemo?: boolean;
                          }>('/api/prank/stripe-session', {
                            method: 'POST',
                            token,
                            body: {
                              targetUsername: profile.username,
                              effectId: selectedPrankId === 'random' ? undefined : selectedPrankId,
                            },
                          });
                          if (sess.isDemo || !sess.checkoutUrl) {
                            const v = await apiFetch<{ prank?: { effectName?: string } }>(
                              '/api/prank/verify-stripe',
                              {
                                method: 'POST',
                                token,
                                body: {
                                  sessionId: sess.sessionId,
                                  effectId: selectedPrankId === 'random' ? undefined : selectedPrankId,
                                },
                              },
                            );
                            sound.victory();
                            setPrankStatus({
                              kind: 'ok',
                              text: `Test prank sent: ${v.prank?.effectName || 'Surprise'}!`,
                            });
                          } else {
                            window.location.href = sess.checkoutUrl;
                          }
                        } catch (err) {
                          sound.errorBuzz();
                          setPrankStatus({
                            kind: 'err',
                            text: err instanceof Error ? err.message : 'Stripe prank failed.',
                          });
                        } finally {
                          setPrankBusy(null);
                        }
                      }}
                      className="arcade-btn py-1.5 px-2 rounded-xl bg-gradient-to-b from-fuchsia-500 to-purple-700 border border-slate-950 text-white font-display text-[10px] sm:text-[11px] font-extrabold cursor-pointer disabled:opacity-50"
                    >
                      {prankBusy === 'stripe' ? 'Starting...' : '💳 $1.00 USD Prank'}
                    </button>
                  </div>
                  {prankStatus && (
                    <div
                      className={`text-[10px] font-bold px-2 py-0.5 rounded-lg ${
                        prankStatus.kind === 'ok'
                          ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-400/40'
                          : 'bg-rose-500/20 text-rose-300 border border-rose-400/40'
                      }`}
                    >
                      {prankStatus.text}
                    </div>
                  )}
                </div>
              )}

              {/* Compact Staff Quick Actions — Real players only */}
              {!isSelf && !profile.isBot && currentUser && (isStaffRank(currentUser.rank) || hasAnyCommandPermission(currentUser)) && token && (
                <div className="rounded-xl bg-rose-950/35 border border-rose-500/40 px-2.5 py-2 space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[10px] font-display font-extrabold uppercase tracking-wider text-rose-300">
                      Staff Actions
                    </span>
                    {staffStatus && <span className="text-[10px] font-bold text-amber-300 truncate">{staffStatus}</span>}
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {hasStaffPermission(currentUser, 'mute') && (
                      <button
                        type="button"
                        disabled={staffBusy}
                        onClick={async () => {
                          setStaffBusy(true);
                          setStaffStatus('');
                          try {
                            const res = await apiFetch<{ message?: string }>('/api/world/admin/player-action', {
                              method: 'POST',
                              token,
                              body: { target: profile.username, action: 'mute' },
                            });
                            setStaffStatus(res.message || 'Updated mute');
                          } catch (err) {
                            setStaffStatus(err instanceof Error ? err.message : 'Failed');
                          } finally {
                            setStaffBusy(false);
                          }
                        }}
                        className="px-2 py-1 rounded-lg bg-orange-600 hover:bg-orange-500 disabled:opacity-50 text-white text-[10px] font-bold flex items-center gap-1 cursor-pointer"
                      >
                        <MessageSquareOff className="w-3 h-3" /> Mute
                      </button>
                    )}
                    {hasStaffPermission(currentUser, 'kick') && (
                      <button
                        type="button"
                        disabled={staffBusy}
                        onClick={async () => {
                          setStaffBusy(true);
                          setStaffStatus('');
                          try {
                            const res = await apiFetch<{ message?: string }>('/api/world/admin/player-action', {
                              method: 'POST',
                              token,
                              body: { target: profile.username, action: 'kick' },
                            });
                            setStaffStatus(res.message || 'Kicked');
                          } catch (err) {
                            setStaffStatus(err instanceof Error ? err.message : 'Failed');
                          } finally {
                            setStaffBusy(false);
                          }
                        }}
                        className="px-2 py-1 rounded-lg bg-rose-700 hover:bg-rose-600 disabled:opacity-50 text-white text-[10px] font-bold flex items-center gap-1 cursor-pointer"
                      >
                        <UserX className="w-3 h-3" /> Kick
                      </button>
                    )}
                    {hasStaffPermission(currentUser, 'trust') && (
                      <button
                        type="button"
                        disabled={staffBusy}
                        onClick={async () => {
                          setStaffBusy(true);
                          setStaffStatus('');
                          try {
                            const res = await apiFetch<{ message?: string; profile?: { trustPoints?: number } }>(
                              '/api/world/admin/player-action',
                              {
                                method: 'POST',
                                token,
                                body: { target: profile.username, action: 'give_trust', amount: 1 },
                              },
                            );
                            if (res.profile) {
                              setProfile(prev => (prev ? { ...prev, trustPoints: res.profile?.trustPoints } : prev));
                            }
                            setStaffStatus(res.message || '+1 Trust');
                          } catch (err) {
                            setStaffStatus(err instanceof Error ? err.message : 'Failed');
                          } finally {
                            setStaffBusy(false);
                          }
                        }}
                        className="px-2 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-[10px] font-bold cursor-pointer"
                      >
                        +1 Trust
                      </button>
                    )}
                    {hasStaffPermission(currentUser, 'scam') && (
                      <button
                        type="button"
                        disabled={staffBusy}
                        onClick={async () => {
                          setStaffBusy(true);
                          setStaffStatus('');
                          try {
                            const res = await apiFetch<{ message?: string; profile?: { scamPoints?: number } }>(
                              '/api/world/admin/player-action',
                              {
                                method: 'POST',
                                token,
                                body: { target: profile.username, action: 'give_scam', amount: 1 },
                              },
                            );
                            if (res.profile) {
                              setProfile(prev => (prev ? { ...prev, scamPoints: res.profile?.scamPoints } : prev));
                            }
                            setStaffStatus(res.message || '+1 Scam');
                          } catch (err) {
                            setStaffStatus(err instanceof Error ? err.message : 'Failed');
                          } finally {
                            setStaffBusy(false);
                          }
                        }}
                        className="px-2 py-1 rounded-lg bg-amber-600 hover:bg-amber-500 disabled:opacity-50 text-white text-[10px] font-bold cursor-pointer"
                      >
                        +1 Scam
                      </button>
                    )}
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
