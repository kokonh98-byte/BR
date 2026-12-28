import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Award,
  BarChart3,
  Check,
  Copy,
  Gift,
  Lock,
  Navigation,
  Radio,
  Search,
  Share2,
  Shirt,
  Sparkles,
  Swords,
  Trash2,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import type { Socket } from 'socket.io-client';
import { ACHIEVEMENTS, DOGS, getItemDef, getSkinDef } from '../data/catalog';
import type {
  FriendRequestEntry,
  FriendStatusEntry,
  OutfitCategory,
  ReferralMeResponse,
  UserProfile,
  UserRank,
} from '../types/game';
import { apiFetch } from '../utils/api';
import { sound } from '../utils/sound';
import { CharacterPreview, ItemThumb, SkinThumb } from './CharacterPreview';
import { StaffRankBadge, formatPlayerId } from './RankBadge';
import { useSpringClose } from '../hooks/useSpringClose';

interface OnlinePlayerEntry {
  username: string;
  playerId?: number;
  skin: string;
  level: number;
  rank: UserRank;
  isFriend: boolean;
}

interface FriendsModalProps {
  token: string;
  socket: Socket | null;
  currentUsername: string;
  canViewPlayerIds?: boolean;
  onInviteToPrivateRace: (username: string) => void;
  onCreatePrivateLobby: () => void;
  onJoinFriendRoom?: (friend: FriendStatusEntry) => void;
  onUserUpdate?: (user: UserProfile) => void;
  onFriendsCountChange?: (onlineCount: number, reqCount: number) => void;
  onClose: () => void;
}

type InspectorTab = 'outfit' | 'achievements' | 'stats';

const OUTFIT_SLOTS: Array<{ key: OutfitCategory; label: string }> = [
  { key: 'head', label: 'Head' },
  { key: 'eyes', label: 'Eyes' },
  { key: 'mouth', label: 'Mouth' },
  { key: 'neck', label: 'Neck' },
  { key: 'hands', label: 'Hands' },
  { key: 'shoes', label: 'Shoes' },
  { key: 'wings', label: 'Wings' },
];

export function FriendsModal({
  token,
  socket,
  currentUsername,
  canViewPlayerIds = false,
  onInviteToPrivateRace,
  onCreatePrivateLobby,
  onJoinFriendRoom,
  onUserUpdate,
  onFriendsCountChange,
  onClose,
}: FriendsModalProps) {
  const [friends, setFriends] = useState<FriendStatusEntry[]>([]);
  const [requests, setRequests] = useState<FriendRequestEntry[]>([]);
  const [onlinePlayers, setOnlinePlayers] = useState<OnlinePlayerEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedName, setSelectedName] = useState<string>('');
  const [inspectorTab, setInspectorTab] = useState<InspectorTab>('outfit');

  const [addInput, setAddInput] = useState('');
  const [statusMsg, setStatusMsg] = useState<{ text: string; ok: boolean } | null>(null);
  const [confirmRemove, setConfirmRemove] = useState<string | null>(null);
  const [invitedUsernames, setInvitedUsernames] = useState<Record<string, boolean>>({});
  const [giftingUsername, setGiftingUsername] = useState<string | null>(null);
  const [showOnlinePicker, setShowOnlinePicker] = useState(false);
  const [showInvitePanel, setShowInvitePanel] = useState(false);
  const [referralInfo, setReferralInfo] = useState<ReferralMeResponse | null>(null);
  const [copiedInvite, setCopiedInvite] = useState<'link' | 'code' | null>(null);
  const { handleClose, backdropClass, panelClass } = useSpringClose(onClose);

  const flashStatus = useCallback((text: string, ok = true) => {
    setStatusMsg({ text, ok });
    window.setTimeout(() => {
      setStatusMsg(cur => (cur?.text === text ? null : cur));
    }, 3500);
  }, []);

  const refreshData = useCallback(async () => {
    try {
      const [frRes, onRes] = await Promise.all([
        apiFetch<{ friends: FriendStatusEntry[]; requests: FriendRequestEntry[] }>('/api/friends', { token }),
        apiFetch<{ players: OnlinePlayerEntry[] }>('/api/players/online', { token }).catch(() => ({ players: [] })),
      ]);
      const list = frRes?.friends || [];
      const reqs = frRes?.requests || [];
      setFriends(list);
      setRequests(reqs);
      setOnlinePlayers(onRes?.players || []);
      onFriendsCountChange?.(list.filter(f => f.online).length, reqs.length);
      setSelectedName(prev => {
        if (prev && list.some(f => f.username === prev)) return prev;
        return list[0]?.username || '';
      });
    } catch {
      // ignore fetch error
    } finally {
      setLoading(false);
    }
  }, [token, onFriendsCountChange]);

  useEffect(() => {
    refreshData();
    apiFetch<ReferralMeResponse>('/api/referrals/me', { token })
      .then(setReferralInfo)
      .catch(() => {});
  }, [refreshData, token]);

  useEffect(() => {
    if (!socket) return;
    const onRefresh = () => {
      refreshData();
    };
    socket.on('friends:updated', onRefresh);
    socket.on('online', onRefresh);
    return () => {
      socket.off('friends:updated', onRefresh);
      socket.off('online', onRefresh);
    };
  }, [socket, refreshData]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') handleClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [handleClose]);

  const sendRequest = async (username: string) => {
    const clean = username.trim();
    if (!clean) return;
    if (clean.toLowerCase() === currentUsername.toLowerCase()) {
      flashStatus('You cannot add yourself as a friend.', false);
      return;
    }
    try {
      const res = await apiFetch<{ message?: string }>('/api/friends/request', {
        method: 'POST',
        token,
        body: { username: clean },
      });
      sound.click();
      setAddInput('');
      flashStatus(res?.message || `Friend request sent to ${clean}!`, true);
      refreshData();
    } catch (e) {
      flashStatus(e instanceof Error ? e.message : 'Could not send request.', false);
    }
  };

  const respondRequest = async (fromUsername: string, accept: boolean) => {
    try {
      await apiFetch('/api/friends/respond', {
        method: 'POST',
        token,
        body: { fromUsername, accept },
      });
      sound.click();
      flashStatus(accept ? `${fromUsername} added to friends!` : `Declined ${fromUsername}.`, true);
      refreshData();
    } catch (e) {
      flashStatus(e instanceof Error ? e.message : 'Action failed.', false);
    }
  };

  const removeFriend = async (username: string) => {
    try {
      await apiFetch('/api/friends/remove', {
        method: 'POST',
        token,
        body: { username },
      });
      sound.click();
      setConfirmRemove(null);
      flashStatus(`Removed ${username} from friends.`, true);
      refreshData();
    } catch (e) {
      flashStatus(e instanceof Error ? e.message : 'Could not remove friend.', false);
    }
  };

  const sendCoinBasket = async (username: string) => {
    if (giftingUsername) return;
    setGiftingUsername(username);
    try {
      const res = await apiFetch<{
        senderUser?: UserProfile;
        giftGold?: number;
        senderBonusGold?: number;
      }>('/api/friends/gift', {
        method: 'POST',
        token,
        body: { username },
      });
      sound.coin(false);
      if (res?.senderUser) {
        onUserUpdate?.(res.senderUser);
      }
      flashStatus(
        `🧺 Sent +${res?.giftGold || 50} 🪙 Coin Basket to ${username}! (+${res?.senderBonusGold || 10} 🪙 bonus)`,
        true,
      );
      await refreshData();
    } catch (e) {
      sound.errorBuzz();
      flashStatus(e instanceof Error ? e.message : 'Could not send Coin Basket.', false);
    } finally {
      setGiftingUsername(null);
    }
  };

  const selectedFriend = useMemo(
    () => friends.find(f => f.username === selectedName) || friends[0] || null,
    [friends, selectedName],
  );

  const onlineNonFriends = useMemo(() => onlinePlayers.filter(p => !p.isFriend), [onlinePlayers]);
  const onlineFriendsCount = useMemo(() => friends.filter(f => f.online).length, [friends]);

  return (
    <div
      className={`fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-sm flex items-center justify-center p-2 sm:p-4 ${backdropClass}`}
      onClick={handleClose}
    >
      <div
        className={`w-full max-w-5xl max-h-[94dvh] rounded-2xl sm:rounded-3xl bg-slate-900 border-[3px] border-sky-400 text-white shadow-2xl flex flex-col overflow-hidden ${panelClass}`}
        onClick={e => e.stopPropagation()}
      >
        {/* HEADER */}
        <div className="px-3.5 sm:px-5 py-2.5 sm:py-3.5 bg-gradient-to-r from-slate-900 via-sky-950/70 to-slate-900 border-b border-slate-700/80 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-sky-500/20 border-2 border-sky-400 flex items-center justify-center text-sky-300">
              <Users className="w-5 h-5" />
            </div>
            <div>
              <h2 className="font-display text-lg sm:text-2xl font-bold leading-none">Friends &amp; Rivals</h2>
              <p className="text-[11px] font-bold text-slate-300 mt-0.5">
                <span className="text-emerald-400">{onlineFriendsCount} online</span> · {friends.length} friends
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={() => {
                sound.click();
                onCreatePrivateLobby();
              }}
              className="arcade-btn px-3 py-1.5 rounded-xl bg-gradient-to-b from-emerald-400 to-emerald-600 border-2 border-slate-950 text-slate-950 font-display text-xs sm:text-sm font-extrabold flex items-center gap-1.5 cursor-pointer shadow"
            >
              <Swords className="w-4 h-4" />
              <span>Private Race Lobby</span>
            </button>
            <button
              onClick={() => {
                sound.click();
                handleClose();
              }}
              aria-label="Close Friends"
              className="w-8 h-8 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-600 flex items-center justify-center cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* ADD FRIEND + ONLINE PLAYERS DISCOVERY BAR */}
        <div className="px-3.5 sm:px-5 py-2.5 bg-slate-950/60 border-b border-slate-800 flex flex-col gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <form
              onSubmit={e => {
                e.preventDefault();
                sendRequest(addInput);
              }}
              className="flex-1 min-w-[210px] flex items-center gap-1.5"
            >
              <div className="relative flex-1">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={addInput}
                  onChange={e => setAddInput(e.target.value)}
                  maxLength={24}
                  placeholder="Enter player username to add..."
                  className="w-full pl-8 pr-3 py-1.5 rounded-xl bg-slate-800 border border-slate-700 text-xs sm:text-sm text-white placeholder:text-slate-400 focus:outline-none focus:border-sky-400"
                />
              </div>
              <button
                type="submit"
                disabled={!addInput.trim()}
                className="arcade-btn px-3 py-1.5 rounded-xl bg-sky-500 hover:bg-sky-400 disabled:opacity-45 text-slate-950 font-display font-bold text-xs sm:text-sm flex items-center gap-1 cursor-pointer shrink-0"
              >
                <UserPlus className="w-4 h-4" />
                <span>Add Friend</span>
              </button>
            </form>

            <button
              type="button"
              onClick={() => {
                sound.click();
                setShowInvitePanel(v => !v);
              }}
              className={`px-3 py-1.5 rounded-xl border text-xs font-bold flex items-center gap-1.5 cursor-pointer ${
                showInvitePanel
                  ? 'bg-amber-400/25 border-amber-400 text-amber-200'
                  : 'bg-amber-500/15 border-amber-400/50 text-amber-200 hover:bg-amber-500/25'
              }`}
            >
              <Share2 className="w-3.5 h-3.5 text-amber-300" />
              <span>Invite Player</span>
            </button>

            <button
              type="button"
              onClick={() => setShowOnlinePicker(v => !v)}
              className={`px-3 py-1.5 rounded-xl border text-xs font-bold flex items-center gap-1.5 cursor-pointer ${
                showOnlinePicker
                  ? 'bg-emerald-500/20 border-emerald-400 text-emerald-200'
                  : 'bg-slate-800 border-slate-700 text-slate-200 hover:bg-slate-700'
              }`}
            >
              <Radio className="w-3.5 h-3.5 text-emerald-400" />
              <span>Online Players ({onlineNonFriends.length})</span>
            </button>
          </div>

          {showInvitePanel && (
            <div className="rounded-xl bg-gradient-to-r from-amber-950/60 via-slate-900 to-sky-950/60 border border-amber-400/50 p-3 space-y-2">
              {!referralInfo ? (
                <div className="text-xs text-slate-300">Loading your invite link...</div>
              ) : !referralInfo.code ? (
                <div className="text-xs text-amber-200">
                  Register a full account to unlock your personal invite link and earn referral rewards!
                </div>
              ) : (
                <>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <div className="font-display text-sm font-extrabold text-amber-300">
                        Invite Friends &amp; Earn Rewards
                      </div>
                      <div className="text-[11px] text-slate-300">
                        {referralInfo.enabled
                          ? `Friend gets ${referralInfo.rewardSummary} · You get ${referralInfo.inviterBonusSummary}`
                          : 'Referral rewards are currently paused by admin.'}
                      </div>
                    </div>
                    <div className="px-2.5 py-1 rounded-lg bg-slate-950/80 border border-amber-400/40 text-xs font-num font-bold text-amber-200">
                      Invited: {referralInfo.referralCount}
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <input
                      type="text"
                      readOnly
                      value={referralInfo.inviteUrl}
                      className="flex-1 min-w-[200px] px-2.5 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-[11px] font-mono text-sky-200"
                    />
                    <button
                      type="button"
                      onClick={async () => {
                        try {
                          await navigator.clipboard.writeText(referralInfo.inviteUrl);
                          setCopiedInvite('link');
                          flashStatus('Invite link copied!', true);
                          window.setTimeout(() => setCopiedInvite(null), 1800);
                        } catch {
                          flashStatus('Could not copy link', false);
                        }
                      }}
                      className="px-3 py-1.5 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-extrabold flex items-center gap-1 cursor-pointer"
                    >
                      {copiedInvite === 'link' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                      <span>{copiedInvite === 'link' ? 'Copied' : 'Copy Link'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        try {
                          await navigator.clipboard.writeText(referralInfo.code);
                          setCopiedInvite('code');
                          flashStatus(`Code ${referralInfo.code} copied!`, true);
                          window.setTimeout(() => setCopiedInvite(null), 1800);
                        } catch {
                          flashStatus('Could not copy code', false);
                        }
                      }}
                      className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-600 text-amber-200 text-xs font-num font-bold cursor-pointer"
                    >
                      {copiedInvite === 'code' ? '✓ ' : ''}Code: {referralInfo.code}
                    </button>
                  </div>
                </>
              )}
            </div>
          )}

          {showOnlinePicker && (
            <div className="rounded-xl bg-slate-900 border border-slate-700/80 p-2">
              {onlineNonFriends.length === 0 ? (
                <div className="text-xs text-slate-400 text-center py-1.5">
                  No other online players outside your friend list right now.
                </div>
              ) : (
                <div className="flex flex-wrap gap-1.5 max-h-24 overflow-y-auto game-scroll">
                  {onlineNonFriends.map(p => (
                    <div
                      key={p.username}
                      className="flex items-center gap-1.5 pl-1.5 pr-2 py-1 rounded-lg bg-slate-800 border border-slate-700 text-xs"
                    >
                      <SkinThumb skinId={p.skin} size={22} />
                      <span className="font-bold">{p.username}</span>
                      <span className="text-[10px] text-slate-400">Lv.{p.level}</span>
                      <button
                        onClick={() => sendRequest(p.username)}
                        className="ml-1 px-2 py-0.5 rounded bg-sky-500 hover:bg-sky-400 text-slate-950 font-extrabold text-[10px] cursor-pointer"
                      >
                        + Add
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {statusMsg && (
            <div
              className={`px-3 py-1.5 rounded-xl border text-xs font-bold ${
                statusMsg.ok
                  ? 'bg-emerald-500/15 border-emerald-400/60 text-emerald-200'
                  : 'bg-rose-500/15 border-rose-400/60 text-rose-200'
              }`}
            >
              {statusMsg.text}
            </div>
          )}

          {/* INCOMING FRIEND REQUESTS */}
          {requests.length > 0 && (
            <div className="rounded-xl bg-amber-500/10 border border-amber-400/50 p-2 flex flex-wrap items-center gap-2">
              <span className="text-xs font-display font-bold text-amber-300 flex items-center gap-1.5 mr-1">
                <span className="relative flex h-2 w-2">
                  <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-amber-400 opacity-75" />
                  <span className="relative inline-flex rounded-full h-2 w-2 bg-amber-400" />
                </span>
                <Sparkles className="w-3.5 h-3.5" /> Requests ({requests.length}):
              </span>
              {requests.map(req => (
                <div
                  key={req.from}
                  className="flex items-center gap-1.5 px-2 py-1 rounded-lg bg-slate-900 border border-amber-400/40 text-xs"
                >
                  <SkinThumb skinId={req.skin} size={22} />
                  <span className="font-bold">{req.from}</span>
                  <button
                    onClick={() => respondRequest(req.from, true)}
                    className="px-2 py-0.5 rounded bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-extrabold text-[10px] cursor-pointer"
                  >
                    Accept
                  </button>
                  <button
                    onClick={() => respondRequest(req.from, false)}
                    className="px-1.5 py-0.5 rounded bg-slate-700 hover:bg-rose-500/60 text-slate-200 font-bold text-[10px] cursor-pointer"
                  >
                    Ignore
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* MAIN 2-PANE BODY */}
        <div className="flex-1 min-h-0 grid grid-cols-1 md:grid-cols-12 overflow-hidden">
          {/* LEFT PANE: FRIENDS LIST */}
          <div className="md:col-span-5 border-b md:border-b-0 md:border-r border-slate-800 overflow-y-auto game-scroll p-2.5 sm:p-3 space-y-2 max-h-[34dvh] md:max-h-none">
            {loading ? (
              <div className="text-center text-xs text-slate-400 py-8">Loading friends...</div>
            ) : friends.length === 0 ? (
              <div className="text-center py-8 px-3">
                <Users className="w-10 h-10 text-slate-600 mx-auto mb-2" />
                <div className="font-display font-bold text-sm text-slate-300">No Friends Added Yet</div>
                <p className="text-xs text-slate-400 mt-1">
                  Search a username above or click Online Players to send friend requests!
                </p>
              </div>
            ) : (
              friends.map(f => {
                const isSelected = selectedFriend?.username === f.username;
                const justInvited = Boolean(invitedUsernames[f.username]);
                return (
                  <div
                    key={f.username}
                    onClick={() => {
                      sound.click();
                      setSelectedName(f.username);
                    }}
                    className={`rounded-xl border p-2 transition-all cursor-pointer flex items-center justify-between gap-2 ${
                      isSelected
                        ? 'bg-sky-950/60 border-sky-400 shadow-lg'
                        : 'bg-slate-800/75 border-slate-700/80 hover:border-slate-500'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div
                        className={`relative shrink-0 w-11 h-12 rounded-xl bg-slate-900/90 border border-slate-700 flex items-center justify-center overflow-hidden ${
                          f.online ? '' : 'opacity-75 grayscale-[25%]'
                        }`}
                      >
                        <CharacterPreview
                          skinId={f.skin}
                          equipped={f.equipped}
                          dogId={f.dogEquipped}
                          width={42}
                          height={46}
                          scale={0.38}
                          animated={false}
                        />
                        <span
                          title={f.online ? 'Online' : 'Offline'}
                          className={`absolute bottom-0.5 right-0.5 w-2.5 h-2.5 rounded-full border-2 border-slate-900 ${
                            f.online ? 'bg-emerald-400' : 'bg-slate-500'
                          }`}
                        />
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span className="font-display font-bold text-sm truncate">{f.username}</span>
                          {canViewPlayerIds && typeof f.playerId === 'number' && (
                            <span className="font-mono text-[10px] text-amber-300 shrink-0">
                              {formatPlayerId(f.playerId)}
                            </span>
                          )}
                          <StaffRankBadge rank={f.rank} compact />
                        </div>
                        <div className="text-[11px] font-bold flex items-center gap-1.5 truncate">
                          <span className="text-amber-300">Lv.{f.level}</span>
                          <span className="text-slate-500">·</span>
                          <span className={f.online ? 'text-emerald-300 truncate' : 'text-slate-400 truncate'}>
                            {f.online ? f.location || 'Online' : 'Offline'}
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-1 shrink-0" onClick={e => e.stopPropagation()}>
                      {f.online && f.roomId && onJoinFriendRoom && (
                        <button
                          onClick={() => {
                            sound.click();
                            onJoinFriendRoom(f);
                            onClose();
                          }}
                          title={`Join ${f.location || 'friend room'}`}
                          className="px-2 py-1 rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950 text-[11px] font-extrabold flex items-center gap-1 cursor-pointer"
                        >
                          <Navigation className="w-3 h-3" />
                          <span>Join</span>
                        </button>
                      )}

                      <button
                        disabled={f.canGiftToday === false || giftingUsername === f.username}
                        onClick={() => void sendCoinBasket(f.username)}
                        title={
                          f.canGiftToday === false
                            ? 'Coin Basket already sent today'
                            : 'Send free daily Coin Basket (+50 Gold to friend, +10 Gold bonus)'
                        }
                        className={`px-2 py-1 rounded-lg text-[11px] font-extrabold flex items-center gap-1 ${
                          f.canGiftToday === false
                            ? 'bg-slate-800 text-slate-500 cursor-not-allowed'
                            : 'bg-amber-400 hover:bg-amber-300 text-slate-950 cursor-pointer'
                        }`}
                      >
                        <Gift className="w-3 h-3" />
                        <span>{f.canGiftToday === false ? 'Sent' : 'Gift'}</span>
                      </button>

                      {f.online && (
                        <button
                          onClick={() => {
                            sound.click();
                            setInvitedUsernames(prev => ({ ...prev, [f.username]: true }));
                            onInviteToPrivateRace(f.username);
                          }}
                          title="Invite to Private Race Lobby"
                          className={`px-2 py-1 rounded-lg text-[11px] font-extrabold flex items-center gap-1 cursor-pointer ${
                            justInvited
                              ? 'bg-emerald-300 text-slate-950'
                              : 'bg-emerald-500 hover:bg-emerald-400 text-slate-950'
                          }`}
                        >
                          {justInvited ? <Check className="w-3 h-3" /> : <Swords className="w-3 h-3" />}
                          <span>{justInvited ? 'Invited' : 'Race'}</span>
                        </button>
                      )}

                      {confirmRemove === f.username ? (
                        <button
                          onClick={() => removeFriend(f.username)}
                          className="px-2 py-1 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-[10px] font-bold cursor-pointer"
                        >
                          Confirm?
                        </button>
                      ) : (
                        <button
                          onClick={() => setConfirmRemove(f.username)}
                          title="Remove Friend"
                          className="p-1.5 rounded-lg bg-slate-900/70 hover:bg-rose-500/30 text-slate-400 hover:text-rose-300 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </div>

          {/* RIGHT PANE: FRIEND INSPECTOR (OUTFIT / ACHIEVEMENTS / STATS) */}
          <div className="md:col-span-7 overflow-y-auto game-scroll p-3 sm:p-4 bg-slate-950/35">
            {!selectedFriend ? (
              <div className="h-full flex flex-col items-center justify-center text-center text-slate-400 py-8">
                <Shirt className="w-10 h-10 text-slate-600 mb-2" />
                <div className="font-display font-bold text-sm">Select a Friend to Inspect</div>
                <p className="text-xs text-slate-500 mt-1">
                  View their equipped outfit, unlocked achievements, and race statistics.
                </p>
              </div>
            ) : (
              <div className="space-y-3">
                {/* FRIEND HEADER CARD */}
                <div className="rounded-2xl bg-slate-900/90 border border-slate-700 p-3 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div
                      className={`w-3 h-3 rounded-full shrink-0 ${
                        selectedFriend.online ? 'bg-emerald-400 shadow-[0_0_8px_#34d399]' : 'bg-slate-500'
                      }`}
                    />
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <h3 className="font-display text-lg font-bold truncate">{selectedFriend.username}</h3>
                        <span className="px-2 py-0.5 rounded-md bg-amber-400/20 border border-amber-400/50 text-amber-300 font-num text-[11px] font-bold">
                          Lv.{selectedFriend.level}
                        </span>
                      </div>
                      <div className="text-xs font-bold text-slate-400">
                        {selectedFriend.online ? `Active: ${selectedFriend.location}` : 'Currently Offline'}
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    {selectedFriend.online && selectedFriend.roomId && onJoinFriendRoom && (
                      <button
                        onClick={() => {
                          sound.click();
                          onJoinFriendRoom(selectedFriend);
                          onClose();
                        }}
                        className="arcade-btn px-3 py-1.5 rounded-xl bg-gradient-to-b from-sky-300 to-sky-500 border-2 border-slate-950 text-slate-950 font-display text-xs font-extrabold flex items-center gap-1.5 cursor-pointer"
                      >
                        <Navigation className="w-3.5 h-3.5" />
                        <span>Join Sector / Room</span>
                      </button>
                    )}

                    <button
                      disabled={selectedFriend.canGiftToday === false || giftingUsername === selectedFriend.username}
                      onClick={() => void sendCoinBasket(selectedFriend.username)}
                      className={`arcade-btn px-3 py-1.5 rounded-xl border-2 border-slate-950 font-display text-xs font-extrabold flex items-center gap-1.5 ${
                        selectedFriend.canGiftToday === false
                          ? 'bg-slate-800 border-slate-700 text-slate-400 cursor-not-allowed'
                          : 'bg-gradient-to-b from-amber-300 to-amber-500 text-slate-950 cursor-pointer'
                      }`}
                    >
                      <Gift className="w-3.5 h-3.5" />
                      <span>{selectedFriend.canGiftToday === false ? 'Basket Sent Today' : 'Coin Basket (+50🪙)'}</span>
                    </button>

                    {selectedFriend.online && (
                      <button
                        onClick={() => {
                          sound.click();
                          setInvitedUsernames(prev => ({ ...prev, [selectedFriend.username]: true }));
                          onInviteToPrivateRace(selectedFriend.username);
                        }}
                        className="arcade-btn px-3 py-1.5 rounded-xl bg-gradient-to-b from-emerald-400 to-emerald-600 border-2 border-slate-950 text-slate-950 font-display text-xs font-extrabold flex items-center gap-1.5 cursor-pointer"
                      >
                        <Swords className="w-4 h-4" />
                        <span>Invite Race</span>
                      </button>
                    )}
                  </div>
                </div>

                {/* INSPECTOR TABS */}
                <div className="grid grid-cols-3 gap-1.5 bg-slate-900 p-1 rounded-xl border border-slate-800">
                  <button
                    onClick={() => {
                      sound.click();
                      setInspectorTab('outfit');
                    }}
                    className={`py-1.5 rounded-lg font-display text-xs sm:text-sm font-bold flex items-center justify-center gap-1.5 cursor-pointer ${
                      inspectorTab === 'outfit' ? 'bg-sky-500 text-slate-950' : 'text-slate-300 hover:bg-slate-800'
                    }`}
                  >
                    <Shirt className="w-3.5 h-3.5" />
                    <span>Outfit</span>
                  </button>
                  <button
                    onClick={() => {
                      sound.click();
                      setInspectorTab('achievements');
                    }}
                    className={`py-1.5 rounded-lg font-display text-xs sm:text-sm font-bold flex items-center justify-center gap-1.5 cursor-pointer ${
                      inspectorTab === 'achievements'
                        ? 'bg-amber-400 text-slate-950'
                        : 'text-slate-300 hover:bg-slate-800'
                    }`}
                  >
                    <Award className="w-3.5 h-3.5" />
                    <span>
                      Achievements ({selectedFriend.achievements.length}/{ACHIEVEMENTS.length})
                    </span>
                  </button>
                  <button
                    onClick={() => {
                      sound.click();
                      setInspectorTab('stats');
                    }}
                    className={`py-1.5 rounded-lg font-display text-xs sm:text-sm font-bold flex items-center justify-center gap-1.5 cursor-pointer ${
                      inspectorTab === 'stats'
                        ? 'bg-emerald-400 text-slate-950'
                        : 'text-slate-300 hover:bg-slate-800'
                    }`}
                  >
                    <BarChart3 className="w-3.5 h-3.5" />
                    <span>Stats</span>
                  </button>
                </div>

                {/* TAB 1: OUTFIT */}
                {inspectorTab === 'outfit' && (
                  <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
                    <div className="sm:col-span-5 rounded-2xl bg-gradient-to-b from-sky-950/80 to-slate-900 border border-slate-700 p-3 flex flex-col items-center justify-center">
                      <CharacterPreview
                        skinId={selectedFriend.skin}
                        equipped={selectedFriend.equipped}
                        dogId={selectedFriend.dogEquipped}
                        width={130}
                        height={140}
                        scale={1.0}
                        animated
                      />
                      <div className="mt-2 flex items-center gap-2 bg-slate-950/75 px-2.5 py-1 rounded-xl border border-slate-700">
                        <SkinThumb skinId={selectedFriend.skin} size={22} />
                        <span className="font-display text-xs font-bold text-amber-300">
                          {getSkinDef(selectedFriend.skin)?.name || selectedFriend.skin}
                        </span>
                      </div>
                      {selectedFriend.dogEquipped && selectedFriend.dogEquipped !== 'none' && (
                        <div className="mt-1.5 text-[11px] font-bold text-sky-300">
                          🐾 {selectedFriend.dogName || DOGS.find(d => d.id === selectedFriend.dogEquipped)?.name}
                        </div>
                      )}
                    </div>

                    <div className="sm:col-span-7 grid grid-cols-2 gap-2">
                      {OUTFIT_SLOTS.map(({ key, label }) => {
                        const eqId = selectedFriend.equipped?.[key] || 'none';
                        const itemDef = eqId && eqId !== 'none' ? getItemDef(key, eqId) : undefined;
                        return (
                          <div
                            key={key}
                            className={`rounded-xl border px-2.5 py-2 flex items-center gap-2 ${
                              itemDef ? 'bg-slate-800/90 border-sky-500/40' : 'bg-slate-900/60 border-slate-800'
                            }`}
                          >
                            <div className="w-8 h-8 rounded-lg bg-slate-950 border border-slate-700 flex items-center justify-center shrink-0">
                              {itemDef ? (
                                <ItemThumb category={key} itemId={itemDef.id} size={28} />
                              ) : (
                                <span className="text-[10px] text-slate-600">—</span>
                              )}
                            </div>
                            <div className="min-w-0">
                              <div className="text-[10px] uppercase font-bold text-slate-400">{label}</div>
                              <div className="text-xs font-bold truncate text-white">
                                {itemDef ? itemDef.name : 'None'}
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* TAB 2: ACHIEVEMENTS */}
                {inspectorTab === 'achievements' && (
                  <div className="space-y-2.5">
                    <div className="rounded-xl bg-slate-900 border border-slate-700 p-2.5">
                      <div className="flex justify-between text-xs font-bold mb-1">
                        <span className="text-amber-300">Unlocked Progress</span>
                        <span className="font-num">
                          {selectedFriend.achievements.length} / {ACHIEVEMENTS.length} (
                          {Math.round((selectedFriend.achievements.length / ACHIEVEMENTS.length) * 100)}%)
                        </span>
                      </div>
                      <div className="w-full h-2 rounded-full bg-slate-800 overflow-hidden">
                        <div
                          className="h-full bg-gradient-to-r from-amber-400 to-emerald-400"
                          style={{
                            width: `${Math.min(100, (selectedFriend.achievements.length / ACHIEVEMENTS.length) * 100)}%`,
                          }}
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-[260px] overflow-y-auto game-scroll pr-1">
                      {ACHIEVEMENTS.map(ach => {
                        const unlocked = selectedFriend.achievements.includes(ach.id);
                        return (
                          <div
                            key={ach.id}
                            className={`rounded-xl border px-2.5 py-2 flex items-center justify-between gap-2 ${
                              unlocked
                                ? 'bg-emerald-950/35 border-emerald-500/60 text-white'
                                : 'bg-slate-900/60 border-slate-800 text-slate-500'
                            }`}
                          >
                            <div className="min-w-0">
                              <div className="font-display font-bold text-xs truncate flex items-center gap-1">
                                {unlocked ? (
                                  <Check className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                                ) : (
                                  <Lock className="w-3 h-3 text-slate-600 shrink-0" />
                                )}
                                <span className="truncate">{ach.name}</span>
                              </div>
                              <div className="text-[10px] opacity-80 truncate">{ach.desc}</div>
                            </div>
                            <span
                              className={`text-[10px] font-bold shrink-0 px-1.5 py-0.5 rounded ${
                                unlocked ? 'bg-emerald-500/20 text-emerald-300' : 'bg-slate-800 text-slate-500'
                              }`}
                            >
                              {unlocked ? 'EARNED' : 'LOCKED'}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* TAB 3: STATS */}
                {inspectorTab === 'stats' && (() => {
                  const st = selectedFriend.stats;
                  const totalMp = (st.roundsWon || 0) + (st.roundsLost || 0);
                  const winRate = totalMp > 0 ? Math.round((st.roundsWon / totalMp) * 100) : 0;
                  const cards = [
                    { label: 'Level', value: `${selectedFriend.level}`, color: 'text-amber-300' },
                    { label: 'Best Run', value: `${st.best} m`, color: 'text-lime-400' },
                    { label: 'Total XP', value: `${st.xp.toLocaleString()}`, color: 'text-sky-300' },
                    { label: 'Total Runs', value: `${st.gamesPlayed}`, color: 'text-white' },
                    { label: 'MP Wins', value: `${st.roundsWon}`, color: 'text-emerald-400' },
                    { label: 'MP Losses', value: `${st.roundsLost}`, color: 'text-rose-400' },
                    { label: 'MP Win Rate', value: `${winRate}%`, color: 'text-cyan-300' },
                    { label: 'Boxjumps', value: `${st.boxjumps}`, color: 'text-yellow-300' },
                    { label: 'Total Distance', value: `${st.totalDistance.toLocaleString()} m`, color: 'text-purple-300' },
                    { label: 'Total Earnings', value: `${st.totalEarnings.toLocaleString()} 🪙`, color: 'text-amber-300' },
                    { label: 'Login Streak', value: `${st.loginStreak} days`, color: 'text-orange-400' },
                  ];
                  return (
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                      {cards.map(c => (
                        <div
                          key={c.label}
                          className="rounded-xl bg-slate-900 border border-slate-800 px-3 py-2 flex flex-col justify-between"
                        >
                          <span className="text-[10px] uppercase font-bold text-slate-400">{c.label}</span>
                          <span className={`font-num text-base sm:text-lg font-extrabold ${c.color}`}>{c.value}</span>
                        </div>
                      ))}
                    </div>
                  );
                })()}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
