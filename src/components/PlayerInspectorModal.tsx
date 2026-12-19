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
  getAchievementBadgeMeta,
  getBgDef,
  getItemDef,
  getSkinDef,
} from '../data/catalog';
import {
  hasAnyCommandPermission,
  hasStaffPermission,
  isStaffRank,
  type InspectedPlayerProfile,
  type OutfitCategory,
  type TradeItemRef,
  type UserProfile,
} from '../types/game';
import { apiFetch } from '../utils/api';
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
    thumb = (
      <img
        src={MYSTERY_PACK_IMAGE_URL}
        alt={item.name || 'Mystery Pack'}
        className="w-[34px] h-[34px] rounded-lg object-cover border border-amber-400/80 shrink-0"
      />
    );
  } else if (item.kind === 'skin') {
    thumb = <SkinThumb skinId={item.id} size={34} />;
  } else if (item.kind === 'bg') {
    const bg = getBgDef(item.id);
    thumb = bg?.imageUrl ? (
      <img
        src={bg.imageUrl}
        alt={item.name}
        referrerPolicy="no-referrer"
        className="w-[34px] h-[34px] rounded-lg object-cover border border-slate-900 shrink-0"
      />
    ) : (
      <div
        className="w-[34px] h-[34px] rounded-lg border border-slate-900 shrink-0"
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
        className="w-[34px] h-[34px] rounded-lg border border-slate-900 flex items-center justify-center text-sm shrink-0"
      >
        🐶
      </div>
    );
  } else {
    thumb = <ItemThumb category={item.kind as OutfitCategory} itemId={item.id} size={34} />;
  }

  return (
    <div
      title={`${item.name} (${item.kind} · ${rarityMeta.label}) ×${qty}`}
      className={`relative shrink-0 w-16 rounded-2xl border-2 p-1.5 flex flex-col items-center gap-1 ${rarityMeta.borderClass} ${rarityMeta.bgClass} ${rarityMeta.glowClass} ${rarityMeta.shineClass}`}
    >
      <div className="relative z-10 flex flex-col items-center gap-1 w-full">
        {thumb}
        <span className="text-[9px] font-bold text-slate-100 truncate w-full text-center leading-tight">
          {item.name}
        </span>
      </div>
      {qty > 1 && (
        <span className="relative z-10 -mt-0.5 px-1 py-0.2 rounded bg-emerald-500 text-slate-950 font-num text-[9px] font-black border border-slate-950 shadow">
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

  return (
    <div
      className={`fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-2.5 sm:p-4 select-none ${backdropClass}`}
      onClick={handleClose}
    >
      <div
        className={`w-full max-w-lg rounded-2xl border-2 border-amber-400 bg-slate-900 text-white shadow-2xl overflow-hidden ${panelClass}`}
        onClick={e => e.stopPropagation()}
      >
        <div className="px-4 py-2.5 bg-gradient-to-r from-slate-950 via-amber-950/35 to-slate-950 border-b border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-2 min-w-0">
            <Shield className="w-4 h-4 text-amber-400 shrink-0" />
            <span className="font-display text-base sm:text-lg font-bold truncate">
              Player Inspector · {targetUsername}
            </span>
          </div>
          <button
            type="button"
            onClick={() => {
              sound.click();
              handleClose();
            }}
            className="w-7 h-7 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-600 flex items-center justify-center cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-3.5 sm:p-4 space-y-3">
          {loading ? (
            <div className="py-10 text-center text-xs font-bold text-slate-400">Loading player outfit &amp; stats...</div>
          ) : error || !profile ? (
            <div className="py-8 text-center text-xs font-bold text-rose-300">{error || 'Player unavailable.'}</div>
          ) : (
            <>
              {/* TOP OUTFIT & STATS */}
              <div className="flex flex-col sm:flex-row gap-3 items-center sm:items-stretch bg-slate-950/75 border border-slate-800 rounded-xl p-3">
                <div
                  className={`w-28 h-32 rounded-xl bg-gradient-to-b from-slate-800 to-slate-950 flex items-center justify-center shrink-0 overflow-hidden ${
                    getAvatarFrameDef(profile.avatarFrame).ringClass
                  }`}
                >
                  <CharacterPreview
                    skinId={profile.skin}
                    equipped={profile.equipped}
                    dogId={profile.favoritePet && profile.favoritePet !== 'none' ? profile.favoritePet : profile.dogEquipped}
                    width={106}
                    height={122}
                    scale={0.84}
                    animated
                  />
                </div>

                <div className="flex-1 min-w-0 w-full flex flex-col justify-between gap-2">
                  <div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-display text-xl font-bold truncate">{profile.username}</span>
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
                          className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-slate-900 border border-amber-400/45 text-amber-300 font-mono text-[10px] font-bold hover:bg-slate-800 cursor-pointer"
                        >
                          <span>{formatPlayerId(profile.playerId)}</span>
                          {copiedId ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
                        </button>
                      )}
                      <StaffRankBadge rank={profile.rank} />
                      <span
                        className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${
                          profile.online
                            ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-400/40'
                            : 'bg-slate-800 text-slate-400'
                        }`}
                      >
                        {profile.online ? '● Online' : '○ Offline'}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 text-[11px] font-bold mt-1">
                      <span className="text-amber-300">Lv.{profile.level} · {activeSkin?.name || profile.skin}</span>
                      <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-emerald-500/15 border border-emerald-400/35 text-emerald-300 text-[10px]">
                        <ShieldCheck className="w-3 h-3" /> Trust {profile.trustPoints ?? 0}
                      </span>
                      <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-rose-500/15 border border-rose-400/35 text-rose-300 text-[10px]">
                        <AlertTriangle className="w-3 h-3" /> Scam {profile.scamPoints ?? 0}
                      </span>
                    </div>
                    {profile.bio && (
                      <div className="mt-1 text-[11px] italic text-slate-300 bg-slate-900/80 border border-slate-800 rounded-lg px-2 py-1 line-clamp-2">
                        "{profile.bio}"
                      </div>
                    )}
                  </div>

                  <div className="grid grid-cols-3 gap-1.5 text-center bg-slate-900/90 border border-slate-800 rounded-lg p-1.5">
                    <div>
                      <div className="text-[9px] font-bold uppercase text-slate-400">Best</div>
                      <div className="font-num text-xs font-extrabold text-white">{profile.stats.best}m</div>
                    </div>
                    <div>
                      <div className="text-[9px] font-bold uppercase text-slate-400">MP Wins</div>
                      <div className="font-num text-xs font-extrabold text-emerald-300">{profile.stats.roundsWon}</div>
                    </div>
                    <div>
                      <div className="text-[9px] font-bold uppercase text-slate-400">Fav Pet</div>
                      <div className="text-[11px] font-bold text-sky-300 truncate">
                        {(profile.favoritePet && profile.favoritePet !== 'none'
                          ? profile.favoritePet
                          : profile.dogEquipped) !== 'none'
                          ? DOGS.find(
                              d =>
                                d.id ===
                                (profile.favoritePet && profile.favoritePet !== 'none'
                                  ? profile.favoritePet
                                  : profile.dogEquipped),
                            )?.name ||
                            (profile.favoritePet && profile.favoritePet !== 'none'
                              ? profile.favoritePet
                              : profile.dogEquipped)
                          : 'None'}
                      </div>
                    </div>
                  </div>

                  {/* Equipped Outfit Summary Chips */}
                  <div className="flex flex-wrap gap-1">
                    {(['head', 'eyes', 'mouth', 'neck', 'hands', 'shoes', 'wings'] as OutfitCategory[]).map(cat => {
                      const id = profile.equipped[cat];
                      if (!id || id === 'none') return null;
                      const def = getItemDef(cat, id);
                      return (
                        <span
                          key={cat}
                          className="px-1.5 py-0.5 rounded bg-slate-800 border border-slate-700 text-[10px] font-bold text-slate-200"
                        >
                          {def?.name || id}
                        </span>
                      );
                    })}
                  </div>

                  {/* Achievement Badges Strip */}
                  {Array.isArray(profile.achievements) && profile.achievements.length > 0 && (
                    <div className="flex flex-wrap items-center gap-1 pt-0.5">
                      <span className="text-[9px] font-black uppercase text-amber-300 mr-0.5">Badges:</span>
                      {profile.achievements.slice(0, 8).map(achId => {
                        const ach = ACHIEVEMENTS.find(a => a.id === achId);
                        if (!ach) return null;
                        const meta = getAchievementBadgeMeta(ach);
                        return (
                          <span
                            key={ach.id}
                            title={`${ach.name} (${meta.label}): ${ach.desc}`}
                            className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md border text-[10px] font-bold text-white ${meta.bgClass} ${meta.borderClass}`}
                          >
                            <span>{meta.icon}</span>
                            <span className="hidden sm:inline">{ach.name}</span>
                          </span>
                        );
                      })}
                      {profile.achievements.length > 8 && (
                        <span className="text-[10px] font-bold text-slate-400">
                          +{profile.achievements.length - 8}
                        </span>
                      )}
                    </div>
                  )}
                </div>
              </div>

              {/* 1-ROW HORIZONTALLY SCROLLABLE INVENTORY & COINS (OR LOCKED NOTICE) */}
              <div className="rounded-xl bg-slate-950/75 border border-slate-800 p-2.5">
                <div className="flex items-center justify-between mb-1.5">
                  <span className="text-[11px] font-display font-bold uppercase tracking-wider text-slate-300">
                    Inventory &amp; Balance
                  </span>
                  {!profile.hideInventory && (
                    <div className="flex items-center gap-2 font-num text-xs font-bold">
                      <span className="text-amber-300">🪙 {profile.gold ?? 0}</span>
                      <span className="text-sky-300">💎 {profile.blue ?? 0}</span>
                    </div>
                  )}
                </div>

                {profile.hideInventory ? (
                  <div className="flex items-center justify-center gap-2 py-3 px-2 rounded-lg bg-slate-900/90 border border-slate-800 text-xs font-bold text-amber-300">
                    <Lock className="w-4 h-4 shrink-0" />
                    <span>Player has locked &amp; hidden their inventory &amp; coins (Outfit only).</span>
                  </div>
                ) : !profile.items || profile.items.length === 0 ? (
                  <div className="py-2 text-center text-xs text-slate-400">No tradeable items found.</div>
                ) : (
                  <div className="flex flex-nowrap items-stretch gap-2 overflow-x-auto game-scroll pb-1.5">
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

              {/* ACTION BUTTONS */}
              {!isSelf && profile.online && (onInviteRace || onInviteCoinFlip || onDirectTrade) && (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  {onInviteRace && (
                    <button
                      type="button"
                      onClick={() => {
                        sound.click();
                        onInviteRace(profile.username);
                        onClose();
                      }}
                      className="arcade-btn py-2 px-3 rounded-xl bg-gradient-to-b from-sky-500 to-blue-700 border border-slate-950 text-white font-display text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <Swords className="w-4 h-4" />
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
                      className="arcade-btn py-2 px-3 rounded-xl bg-gradient-to-b from-amber-400 to-orange-600 border border-slate-950 text-slate-950 font-display text-xs font-extrabold flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <Dices className="w-4 h-4" />
                      <span>CoinFlip Battle</span>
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
                      className="arcade-btn py-2 px-3 rounded-xl bg-gradient-to-b from-emerald-400 to-emerald-600 border border-slate-950 text-slate-950 font-display text-xs font-extrabold flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <Handshake className="w-4 h-4" />
                      <span>Trade Invite</span>
                    </button>
                  )}
                </div>
              )}
              {!isSelf && !profile.online && (
                <div className="flex items-center justify-center gap-1.5 text-[11px] font-bold text-slate-400">
                  <Trophy className="w-3.5 h-3.5" />
                  <span>Player is offline — battle invites &amp; pranks are available when online.</span>
                </div>
              )}

              {/* PRANK PLAYER ("ПАКОСТИ") */}
              {!isSelf && profile.online && token && (
                <div className="rounded-xl bg-gradient-to-r from-fuchsia-950/60 via-purple-950/60 to-slate-950/80 border border-fuchsia-400/50 p-2.5 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 text-[11px] font-display font-extrabold text-fuchsia-300 uppercase tracking-wider">
                      <Sparkles className="w-3.5 h-3.5" />
                      <span>Prank {profile.username}</span>
                    </div>
                    <span className="text-[10px] font-bold text-slate-300">Random screen mess!</span>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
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
                            body: { targetUsername: profile.username },
                          });
                          sound.buy();
                          setPrankStatus({
                            kind: 'ok',
                            text: `Sent ${res.prank?.effectName || 'a prank'} to ${profile.username}!`,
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
                      className="arcade-btn py-2 px-2.5 rounded-xl bg-gradient-to-b from-sky-400 to-blue-600 border border-slate-950 text-white font-display text-[11px] font-extrabold cursor-pointer disabled:opacity-50"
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
                            body: { targetUsername: profile.username },
                          });
                          if (sess.isDemo || !sess.checkoutUrl) {
                            const v = await apiFetch<{ prank?: { effectName?: string } }>(
                              '/api/prank/verify-stripe',
                              {
                                method: 'POST',
                                token,
                                body: { sessionId: sess.sessionId },
                              },
                            );
                            sound.victory();
                            setPrankStatus({
                              kind: 'ok',
                              text: `Test Stripe prank sent: ${v.prank?.effectName || 'Surprise'}!`,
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
                      className="arcade-btn py-2 px-2.5 rounded-xl bg-gradient-to-b from-fuchsia-500 to-purple-700 border border-slate-950 text-white font-display text-[11px] font-extrabold cursor-pointer disabled:opacity-50"
                    >
                      {prankBusy === 'stripe' ? 'Starting...' : '💳 $1.00 USD Prank'}
                    </button>
                  </div>
                  {prankStatus && (
                    <div
                      className={`text-[10px] font-bold px-2 py-1 rounded-lg ${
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

              {!isSelf && currentUser && (isStaffRank(currentUser.rank) || hasAnyCommandPermission(currentUser)) && token && (
                <div className="rounded-xl bg-rose-950/35 border border-rose-500/40 p-2.5 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] font-display font-extrabold uppercase tracking-wider text-rose-300">
                      Staff Quick Actions
                    </span>
                    {staffStatus && <span className="text-[10px] font-bold text-amber-300">{staffStatus}</span>}
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {hasStaffPermission(currentUser, 'mute') && (
                      <button
                        type="button"
                        disabled={staffBusy}
                        onClick={async () => {
                          setStaffBusy(true);
                          try {
                            const res = await apiFetch<{ message?: string }>('/api/world/admin/player-action', {
                              method: 'POST',
                              token,
                              body: JSON.stringify({ target: profile.username, action: 'mute' }),
                            });
                            setStaffStatus(res.message || 'Updated mute');
                          } catch (err) {
                            setStaffStatus(err instanceof Error ? err.message : 'Failed');
                          } finally {
                            setStaffBusy(false);
                          }
                        }}
                        className="px-2 py-1 rounded bg-orange-600 hover:bg-orange-500 text-white text-[10px] font-bold flex items-center gap-1 cursor-pointer"
                      >
                        <MessageSquareOff className="w-3 h-3" /> Mute / Unmute
                      </button>
                    )}
                    {hasStaffPermission(currentUser, 'kick') && (
                      <button
                        type="button"
                        disabled={staffBusy}
                        onClick={async () => {
                          setStaffBusy(true);
                          try {
                            const res = await apiFetch<{ message?: string }>('/api/world/admin/player-action', {
                              method: 'POST',
                              token,
                              body: JSON.stringify({ target: profile.username, action: 'kick' }),
                            });
                            setStaffStatus(res.message || 'Kicked');
                          } catch (err) {
                            setStaffStatus(err instanceof Error ? err.message : 'Failed');
                          } finally {
                            setStaffBusy(false);
                          }
                        }}
                        className="px-2 py-1 rounded bg-rose-700 hover:bg-rose-600 text-white text-[10px] font-bold flex items-center gap-1 cursor-pointer"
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
                          try {
                            const res = await apiFetch<{ message?: string; profile?: { trustPoints?: number } }>(
                              '/api/world/admin/player-action',
                              {
                                method: 'POST',
                                token,
                                body: JSON.stringify({ target: profile.username, action: 'give_trust', amount: 1 }),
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
                        className="px-2 py-1 rounded bg-emerald-600 hover:bg-emerald-500 text-white text-[10px] font-bold cursor-pointer"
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
                          try {
                            const res = await apiFetch<{ message?: string; profile?: { scamPoints?: number } }>(
                              '/api/world/admin/player-action',
                              {
                                method: 'POST',
                                token,
                                body: JSON.stringify({ target: profile.username, action: 'give_scam', amount: 1 }),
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
                        className="px-2 py-1 rounded bg-amber-600 hover:bg-amber-500 text-white text-[10px] font-bold cursor-pointer"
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
