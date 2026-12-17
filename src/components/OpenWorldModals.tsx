import { useEffect, useRef, useState } from 'react';
import {
  ArrowLeftRight,
  Beer,
  Check,
  Coins,
  Dices,
  Gift,
  HelpCircle,
  Landmark,
  Lock,
  Navigation,
  ShieldCheck,
  Sparkles,
  TrendingUp,
  UserMinus,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import type { Socket } from 'socket.io-client';
import {
  BAR_DRINKS,
  getEffectiveWheelSegments,
  getUserOwnedTradeableItems,
  subscribeCatalog,
} from '../data/catalog';
import type {
  BallRaceColor,
  BallRaceLiveState,
  CoinFlipTableState,
  FriendRequestEntry,
  FriendStatusEntry,
  OpenWorldRoomId,
  SlotsSpinBroadcast,
  TradeItemRef,
  UserProfile,
  WheelSpinBroadcast,
} from '../types/game';
import { apiFetch } from '../utils/api';
import { sound } from '../utils/sound';
import { SkinThumb } from './CharacterPreview';
import { ItemVisualTile } from './ItemVisualTile';

// ================= FRIENDS SOCIAL PANEL =================
interface FriendsPanelModalProps {
  token: string;
  currentRoomId: OpenWorldRoomId;
  isAdmin?: boolean;
  onInviteTrade: (username: string) => void;
  onSwitchRoom: (roomId: OpenWorldRoomId) => void;
  onJoinFriendRoom?: (friend: FriendStatusEntry) => void;
  onUserUpdate?: (u: UserProfile) => void;
  onAddFriendChatNotice?: (text: string) => void;
  onClose: () => void;
}

const WORLD_ROOM_SET = new Set<string>([
  'marketroom-a',
  'marketroom-b',
  'casino-a',
  'casino-b',
]);

export function FriendsPanelModal({
  token,
  currentRoomId,
  onInviteTrade,
  onSwitchRoom,
  onJoinFriendRoom,
  onUserUpdate,
  onClose,
}: FriendsPanelModalProps) {
  const [friends, setFriends] = useState<FriendStatusEntry[]>([]);
  const [requests, setRequests] = useState<FriendRequestEntry[]>([]);
  const [addName, setAddName] = useState('');
  const [msg, setMsg] = useState('');
  const [loading, setLoading] = useState(true);
  const [giftingName, setGiftingName] = useState<string | null>(null);

  async function refresh() {
    try {
      const res = await apiFetch<{ friends: FriendStatusEntry[]; requests: FriendRequestEntry[] }>('/api/friends', {
        token,
      });
      setFriends(res.friends || []);
      setRequests(res.requests || []);
    } catch {
      // Ignore transient error
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    refresh();
    const id = window.setInterval(refresh, 5000);
    return () => window.clearInterval(id);
  }, [token]);

  async function handleAdd(e: React.FormEvent) {
    e.preventDefault();
    const clean = addName.trim();
    if (!clean) return;
    setMsg('');
    try {
      const res = await apiFetch<{ autoAccepted?: boolean; targetUsername?: string }>('/api/friends/request', {
        method: 'POST',
        token,
        body: { username: clean },
      });
      sound.buy();
      setAddName('');
      setMsg(
        res.autoAccepted
          ? `${res.targetUsername} also requested you — you are now friends!`
          : `Friend request sent to ${res.targetUsername || clean}!`,
      );
      refresh();
    } catch (err) {
      setMsg(err instanceof Error ? err.message : 'Could not send request');
    }
  }

  async function handleRespond(fromUsername: string, accept: boolean) {
    try {
      await apiFetch('/api/friends/respond', {
        method: 'POST',
        token,
        body: { fromUsername, accept },
      });
      sound.click();
      refresh();
    } catch (err) {
      setMsg(err instanceof Error ? err.message : 'Action failed');
    }
  }

  async function handleRemove(username: string) {
    try {
      await apiFetch('/api/friends/remove', {
        method: 'POST',
        token,
        body: { username },
      });
      sound.click();
      refresh();
    } catch {
      // Ignore
    }
  }

  async function handleCoinBasket(username: string) {
    if (giftingName) return;
    setGiftingName(username);
    setMsg('');
    try {
      const res = await apiFetch<{ senderUser?: UserProfile; giftGold?: number; senderBonusGold?: number }>(
        '/api/friends/gift',
        {
          method: 'POST',
          token,
          body: { username },
        },
      );
      sound.coin(false);
      if (res?.senderUser) onUserUpdate?.(res.senderUser);
      setMsg(`🧺 Sent +${res?.giftGold || 50} 🪙 Coin Basket to ${username}! (+${res?.senderBonusGold || 10} 🪙 bonus)`);
      await refresh();
    } catch (err) {
      sound.errorBuzz();
      setMsg(err instanceof Error ? err.message : 'Could not send Coin Basket');
    } finally {
      setGiftingName(null);
    }
  }

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/85 flex items-center justify-center p-4 select-none">
      <div className="w-full max-w-lg rounded-3xl bg-[#111622] border-[3px] border-sky-400 p-5 text-white shadow-2xl space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-sky-500/20 border border-sky-400 flex items-center justify-center">
              <Users className="w-5 h-5 text-sky-400" />
            </div>
            <div>
              <h3 className="font-display text-2xl font-bold leading-none text-white">Friends &amp; Social</h3>
              <p className="text-xs text-slate-400 mt-0.5">
                {friends.filter(f => f.online).length} online · {friends.length} total friends
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="w-8 h-8 rounded-full bg-red-600 border-2 border-slate-950 flex items-center justify-center cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Add Friend Form */}
        <form onSubmit={handleAdd} className="flex gap-2">
          <input
            type="text"
            value={addName}
            onChange={e => setAddName(e.target.value)}
            placeholder="Enter exact player username..."
            className="flex-1 px-3 py-2 rounded-xl bg-slate-900 border border-slate-700 text-sm text-white focus:outline-none focus:border-sky-400"
          />
          <button
            type="submit"
            className="arcade-btn px-4 py-2 rounded-xl bg-emerald-500 border-2 border-slate-950 text-slate-950 font-display text-sm font-bold flex items-center gap-1.5 cursor-pointer"
          >
            <UserPlus className="w-4 h-4" />
            <span>Add</span>
          </button>
        </form>

        {msg && (
          <div className="px-3 py-1.5 rounded-xl bg-sky-500/15 border border-sky-400/40 text-xs font-bold text-sky-200">
            {msg}
          </div>
        )}

        {/* Incoming Requests */}
        {requests.length > 0 && (
          <div className="space-y-1.5">
            <div className="text-[11px] font-extrabold uppercase tracking-wider text-amber-300">
              Pending Requests ({requests.length})
            </div>
            <div className="space-y-1.5 max-h-32 overflow-y-auto game-scroll">
              {requests.map(req => (
                <div
                  key={req.from}
                  className="flex items-center justify-between bg-slate-900 border border-amber-400/40 rounded-xl px-3 py-2"
                >
                  <div className="flex items-center gap-2">
                    <SkinThumb skinId={req.skin} size={28} />
                    <span className="font-display text-sm font-bold">{req.from}</span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      onClick={() => handleRespond(req.from, true)}
                      className="px-2.5 py-1 rounded-lg bg-emerald-500 text-slate-950 font-display text-xs font-bold cursor-pointer"
                    >
                      Accept
                    </button>
                    <button
                      onClick={() => handleRespond(req.from, false)}
                      className="px-2.5 py-1 rounded-lg bg-slate-700 text-slate-200 font-display text-xs font-bold cursor-pointer"
                    >
                      Decline
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Friends List */}
        <div className="space-y-1.5">
          <div className="text-[11px] font-extrabold uppercase tracking-wider text-slate-400">
            Your Friends
          </div>
          <div className="space-y-2 max-h-64 overflow-y-auto game-scroll pr-1">
            {loading ? (
              <div className="text-xs text-slate-400 py-4 text-center">Loading friends list...</div>
            ) : friends.length === 0 ? (
              <div className="text-xs text-slate-400 py-6 text-center bg-slate-900/60 rounded-2xl border border-slate-800">
                No friends added yet. Enter a player’s username above to add them!
              </div>
            ) : (
              friends.map(f => (
                <div
                  key={f.username}
                  className="flex items-center justify-between gap-2 bg-slate-900 border border-slate-800 rounded-2xl px-3 py-2.5"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="relative shrink-0">
                      <SkinThumb skinId={f.skin} size={36} />
                      <span
                        className={`absolute -bottom-0.5 -right-0.5 w-3 h-3 rounded-full border-2 border-slate-900 ${
                          f.online ? 'bg-emerald-400' : 'bg-slate-500'
                        }`}
                      />
                    </div>
                    <div className="min-w-0">
                      <div className="font-display text-sm font-bold text-white truncate">
                        {f.username}{' '}
                        <span className="text-[10px] font-num text-amber-300">Lv.{f.level}</span>
                      </div>
                      <div className={`text-[11px] font-semibold truncate ${f.online ? 'text-emerald-300' : 'text-slate-500'}`}>
                        {f.online ? `Online · ${f.location}` : 'Offline'}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      disabled={f.canGiftToday === false || giftingName === f.username}
                      onClick={() => void handleCoinBasket(f.username)}
                      title={
                        f.canGiftToday === false
                          ? 'Coin Basket already sent today'
                          : 'Send free Coin Basket (+50 Gold)'
                      }
                      className={`px-2 py-1.5 rounded-lg font-display text-xs font-bold flex items-center gap-1 ${
                        f.canGiftToday === false
                          ? 'bg-slate-800 text-slate-500 cursor-not-allowed'
                          : 'bg-amber-400 hover:bg-amber-300 border border-slate-950 text-slate-950 cursor-pointer'
                      }`}
                    >
                      <Gift className="w-3.5 h-3.5" />
                      <span>{f.canGiftToday === false ? 'Sent' : 'Gift'}</span>
                    </button>
                    {f.online && (
                      <button
                        onClick={() => {
                          sound.click();
                          onInviteTrade(f.username);
                          onClose();
                        }}
                        title="Send Trade Invite"
                        className="arcade-btn px-2 py-1.5 rounded-lg bg-emerald-500 border border-slate-950 text-slate-950 font-display text-xs font-bold flex items-center gap-1 cursor-pointer"
                      >
                        <ArrowLeftRight className="w-3.5 h-3.5" />
                        <span>Trade</span>
                      </button>
                    )}
                    {f.online && f.roomId && f.roomId !== currentRoomId && (WORLD_ROOM_SET.has(f.roomId) || Boolean(onJoinFriendRoom)) && (
                      <button
                        onClick={() => {
                          sound.click();
                          if (WORLD_ROOM_SET.has(f.roomId!)) {
                            onSwitchRoom(f.roomId as OpenWorldRoomId);
                          } else if (onJoinFriendRoom) {
                            onJoinFriendRoom(f);
                          }
                          onClose();
                        }}
                        title={`Join ${f.location || 'friend room'}`}
                        className="px-2 py-1.5 rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950 font-display text-xs font-extrabold flex items-center gap-1 cursor-pointer"
                      >
                        <Navigation className="w-3 h-3" />
                        <span>Join</span>
                      </button>
                    )}
                    <button
                      onClick={() => handleRemove(f.username)}
                      title="Remove Friend"
                      className="p-1.5 rounded-lg bg-slate-800 hover:bg-rose-600/80 text-slate-400 hover:text-white cursor-pointer"
                    >
                      <UserMinus className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

// ================= WALL ATM & 5% DAILY INTEREST BANK VAULT MODAL =================
interface BankStaffModalProps {
  user: UserProfile;
  token: string;
  socket?: Socket | null;
  atmOccupiedBy?: string | null;
  onUserUpdate: (u: UserProfile) => void;
  onClose: () => void;
}

interface BankInterestInfo {
  dailyRate: number;
  lastInterestAt: number;
  nextInterestAt: number;
}

function formatCountdown(ms: number): string {
  const sec = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export function BankStaffModal({
  user,
  token,
  socket,
  atmOccupiedBy,
  onUserUpdate,
  onClose,
}: BankStaffModalProps) {
  const [password, setPassword] = useState('');
  const [atmToken, setAtmToken] = useState<string | null>(null);
  const atmTokenRef = useRef<string | null>(null);
  const [atmMode, setAtmMode] = useState<'deposit' | 'withdraw'>('deposit');
  const [amount, setAmount] = useState(100);
  const [currency, setCurrency] = useState<'gold' | 'blue'>('gold');
  const [msg, setMsg] = useState('');
  const [errMsg, setErrMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const [interestInfo, setInterestInfo] = useState<BankInterestInfo | null>(null);
  const [interestBanner, setInterestBanner] = useState('');
  const [nowMs, setNowMs] = useState(Date.now());

  const occupiedByOther = Boolean(atmOccupiedBy && atmOccupiedBy.toLowerCase() !== user.username.toLowerCase());
  const depositedToday = user.dailyDepositedGold || 0;
  const depositLimitLocked = depositedToday >= 800;
  const remainingGoldLimit = Math.max(0, 800 - depositedToday);

  useEffect(() => {
    atmTokenRef.current = atmToken;
  }, [atmToken]);

  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);

  // Keep ATM lock heartbeat alive while open & always release cleanly on close
  useEffect(() => {
    if (occupiedByOther) return;
    socket?.emit('atm:pulse', { state: atmToken ? 'active' : 'pin' });
    const pulseId = window.setInterval(() => {
      socket?.emit('atm:pulse', { state: atmTokenRef.current ? 'active' : 'pin' });
    }, 15_000);
    return () => window.clearInterval(pulseId);
  }, [socket, atmToken, occupiedByOther]);

  useEffect(() => {
    return () => {
      const tok = atmTokenRef.current;
      if (tok) {
        apiFetch('/api/bank/lock-release', {
          method: 'POST',
          token,
          body: { atmToken: tok },
        }).catch(() => {});
      }
      socket?.emit('atm:release');
    };
  }, [socket, token]);

  async function handleVerifyPassword(e: React.FormEvent) {
    e.preventDefault();
    if (!password || busy) return;
    setBusy(true);
    setErrMsg('');
    setMsg('');
    try {
      const res = await apiFetch<{
        atmToken: string;
        user: UserProfile;
        creditedInterestGold: number;
        creditedInterestBlue: number;
        interestInfo: BankInterestInfo;
      }>('/api/bank/verify-password', {
        method: 'POST',
        token,
        body: { password },
      });
      sound.buy();
      setAtmToken(res.atmToken);
      setPassword('');
      setInterestInfo(res.interestInfo);
      onUserUpdate(res.user);
      socket?.emit('atm:pulse', { state: 'active' });
      if (res.creditedInterestGold > 0 || res.creditedInterestBlue > 0) {
        setInterestBanner(
          `+5% Daily Vault Interest Credited: +${res.creditedInterestGold} 🪙${
            res.creditedInterestBlue > 0 ? ` · +${res.creditedInterestBlue} 💎` : ''
          }`,
        );
      }
    } catch (err) {
      setErrMsg(err instanceof Error ? err.message : 'Incorrect password');
    } finally {
      setBusy(false);
    }
  }

  async function handleOpenAccount() {
    if (!atmToken) return;
    setBusy(true);
    setErrMsg('');
    setMsg('');
    try {
      const res = await apiFetch<{ user: UserProfile; accountNumber: string }>('/api/bank/open', {
        method: 'POST',
        token,
        body: { atmToken },
      });
      sound.buy();
      onUserUpdate(res.user);
      socket?.emit('atm:pulse', { state: 'active' });
      setMsg(`Bank Vault ${res.accountNumber} activated! Earn 5% daily interest on stored coins.`);
    } catch (err) {
      setErrMsg(err instanceof Error ? err.message : 'Cannot open account');
    } finally {
      setBusy(false);
    }
  }

  async function handleTransfer(action: 'deposit' | 'withdraw') {
    if (!atmToken) return;
    if (action === 'deposit') {
      if (depositLimitLocked) {
        setErrMsg(
          'Daily ATM deposit limit (800/800 Gold) reached! All deposits — including Blue Coins — are locked until tomorrow.',
        );
        return;
      }
      if (amount > 400) {
        setErrMsg('Maximum deposit per transaction is 400 coins.');
        return;
      }
    }
    setBusy(true);
    setErrMsg('');
    setMsg('');
    try {
      const res = await apiFetch<{ user: UserProfile }>('/api/bank/transfer', {
        method: 'POST',
        token,
        body: { action, currency, amount, atmToken },
      });
      sound.coin(currency === 'blue');
      onUserUpdate(res.user);
      socket?.emit('atm:pulse', { state: 'active' });
      setMsg(
        action === 'deposit'
          ? `Deposited ${amount} ${currency === 'gold' ? 'Gold' : 'Blue'} Coins into ATM Vault.`
          : `Withdrew ${amount} ${currency === 'gold' ? 'Gold' : 'Blue'} Coins to wallet.`,
      );
    } catch (err) {
      setErrMsg(err instanceof Error ? err.message : 'Transfer failed');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4 select-none">
      <div className="w-full max-w-md rounded-3xl bg-[#0b1622] border-[3px] border-amber-400 p-5 text-white shadow-2xl space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-xl bg-amber-400/20 border border-amber-300 flex items-center justify-center">
              <Landmark className="w-6 h-6 text-amber-300" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="font-display text-2xl font-bold text-amber-300 leading-none">
                  BallRun Wall ATM
                </h3>
                <span className="px-2 py-0.5 rounded-full bg-emerald-500/20 border border-emerald-400 text-[10px] font-extrabold text-emerald-300">
                  +5% / DAY
                </span>
              </div>
              <p className="text-xs text-slate-300 mt-0.5">
                Encrypted Vault Terminal · Password Protected
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="w-8 h-8 rounded-full bg-red-600 border-2 border-slate-950 flex items-center justify-center cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {occupiedByOther ? (
          <div className="rounded-2xl bg-amber-500/15 border-2 border-amber-400 p-5 text-center space-y-2">
            <Lock className="w-9 h-9 text-amber-300 mx-auto" />
            <div className="font-display text-lg font-bold text-amber-200">
              ATM Currently In Use
            </div>
            <p className="text-xs text-slate-200">
              <span className="font-bold text-white">{atmOccupiedBy}</span> is currently accessing this ATM terminal. Privacy screen is active — please wait until they finish.
            </p>
            <button
              onClick={onClose}
              className="arcade-btn mt-2 px-5 py-2 rounded-xl bg-slate-800 border border-slate-600 text-xs font-bold cursor-pointer"
            >
              Close
            </button>
          </div>
        ) : !atmToken ? (
          <form onSubmit={handleVerifyPassword} className="space-y-3">
            <div className="rounded-2xl bg-slate-900 border border-sky-400/40 p-4 space-y-2">
              <div className="flex items-center gap-2 text-sky-300 font-display text-sm font-bold">
                <Lock className="w-4 h-4" />
                <span>Enter Account Password to Unlock ATM</span>
              </div>
              <p className="text-[11px] text-slate-300 leading-relaxed">
                For vault security, BallRun ATM requires your account password every session. Stored balances earn{' '}
                <span className="text-emerald-300 font-bold">+5% daily interest</span> automatically.
              </p>
              <input
                type="password"
                autoFocus
                value={password}
                onChange={e => {
                  setPassword(e.target.value);
                  socket?.emit('atm:pulse', { state: 'pin' });
                }}
                placeholder="Enter your account password..."
                className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border-2 border-slate-700 focus:border-amber-400 text-sm font-bold text-white focus:outline-none"
              />
            </div>

            {errMsg && (
              <div className="px-3 py-2 rounded-xl bg-rose-500/20 border border-rose-400/60 text-xs font-bold text-rose-200 text-center">
                {errMsg}
              </div>
            )}

            <button
              type="submit"
              disabled={busy || !password}
              className="arcade-btn w-full py-3 rounded-2xl bg-gradient-to-b from-amber-300 to-amber-500 border-2 border-slate-950 text-slate-950 font-display text-base font-bold cursor-pointer disabled:opacity-50"
            >
              {busy ? 'Verifying...' : 'Unlock ATM Session'}
            </button>
          </form>
        ) : !user.hasBankAccount ? (
          <div className="space-y-3">
            <div className="rounded-2xl bg-slate-900 border border-amber-400/40 p-3.5 space-y-1.5 text-xs">
              <div className="font-display text-sm font-bold text-amber-300 flex items-center gap-1.5">
                <ShieldCheck className="w-4 h-4" /> Open Vault &amp; Earn 5% Daily Interest
              </div>
              <p className="text-slate-300">
                • Store Gold Coins and Blue Coins safely away from wagers &amp; casino losses.
              </p>
              <p className="text-slate-300">
                • Automatic <span className="text-emerald-300 font-bold">+5% daily interest</span> on your vault Gold &amp; Blue balances every 24 hours.
              </p>
              <p className="text-slate-300">
                • Instant deposits &amp; withdrawals at any ATM terminal.
              </p>
            </div>

            {errMsg && (
              <div className="text-xs font-bold text-rose-300 text-center">{errMsg}</div>
            )}

            <button
              disabled={busy || user.gold < 1000}
              onClick={handleOpenAccount}
              className="arcade-btn w-full py-3 rounded-2xl bg-gradient-to-b from-amber-300 to-amber-500 border-2 border-slate-950 text-slate-950 font-display text-lg font-bold cursor-pointer disabled:opacity-50"
            >
              {user.gold >= 1000
                ? 'Open Vault Account (1,000 🪙)'
                : `Need 1,000 🪙 (You have ${user.gold} 🪙)`}
            </button>
          </div>
        ) : (
          <div className="space-y-3">
            {interestBanner && (
              <div className="rounded-xl bg-emerald-500/20 border border-emerald-400 px-3 py-2 text-xs font-bold text-emerald-200 text-center">
                {interestBanner}
              </div>
            )}

            <div className="rounded-xl bg-slate-900 border border-slate-700 px-3 py-2 flex items-center justify-between text-[11px]">
              <span className="text-slate-300">
                Account <span className="font-num font-bold text-amber-300">{user.bankAccountNumber}</span>
              </span>
              {interestInfo && (
                <span className="text-emerald-300 font-num font-bold">
                  Next +5% in {formatCountdown(interestInfo.nextInterestAt - nowMs)}
                </span>
              )}
            </div>

            {/* Dual Wallet Cash + Bank Vault Balances */}
            <div className="grid grid-cols-2 gap-2">
              <div className="rounded-2xl bg-slate-900 border border-slate-700 p-2.5">
                <div className="text-[10px] font-extrabold tracking-wider text-slate-400 uppercase">Wallet Cash</div>
                <div className="flex items-center justify-between mt-1">
                  <span className="font-num text-sm font-extrabold text-amber-300">🪙 {user.gold}</span>
                  <span className="font-num text-sm font-extrabold text-sky-300">💎 {user.blue}</span>
                </div>
              </div>
              <div className="rounded-2xl bg-slate-900 border border-amber-400/50 p-2.5">
                <div className="text-[10px] font-extrabold tracking-wider text-emerald-300 uppercase">
                  Bank Vault (+5%/d)
                </div>
                <div className="flex items-center justify-between mt-1">
                  <span className="font-num text-sm font-extrabold text-amber-300">🪙 {user.bankGold}</span>
                  <span className="font-num text-sm font-extrabold text-sky-300">💎 {user.bankBlue}</span>
                </div>
              </div>
            </div>

            {/* Daily ATM Deposit Limit Meter */}
            <div className="rounded-xl bg-slate-900 border border-slate-700 p-2.5 space-y-1.5">
              <div className="flex items-center justify-between text-[11px] font-bold">
                <span className="text-slate-300">Daily Deposit Limit</span>
                <span className={`font-num ${depositLimitLocked ? 'text-rose-300' : 'text-amber-300'}`}>
                  {depositedToday} / 800 🪙 ({remainingGoldLimit} left)
                </span>
              </div>
              <div className="h-2 rounded-full bg-slate-950 border border-slate-800 overflow-hidden">
                <div
                  className={`h-full transition-all ${depositLimitLocked ? 'bg-rose-500' : 'bg-emerald-400'}`}
                  style={{ width: `${Math.min(100, Math.round((depositedToday / 800) * 100))}%` }}
                />
              </div>
            </div>

            {/* Explicit ATM Mode Selector: Deposit vs Withdraw */}
            <div className="grid grid-cols-2 gap-1.5 bg-slate-900 p-1 rounded-xl border border-slate-700">
              <button
                type="button"
                onClick={() => {
                  setAtmMode('deposit');
                  setAmount(prev => Math.min(400, Math.max(1, prev)));
                  setErrMsg('');
                }}
                className={`py-2 rounded-lg text-xs font-extrabold cursor-pointer ${
                  atmMode === 'deposit' ? 'bg-emerald-500 text-slate-950' : 'text-slate-300 hover:text-white'
                }`}
              >
                ↓ DEPOSIT (Max 400/tx)
              </button>
              <button
                type="button"
                onClick={() => {
                  setAtmMode('withdraw');
                  setErrMsg('');
                }}
                className={`py-2 rounded-lg text-xs font-extrabold cursor-pointer ${
                  atmMode === 'withdraw' ? 'bg-amber-400 text-slate-950' : 'text-slate-300 hover:text-white'
                }`}
              >
                ↑ WITHDRAW CASH
              </button>
            </div>

            {atmMode === 'deposit' && depositLimitLocked && (
              <div className="rounded-xl bg-rose-500/20 border-2 border-rose-400 px-3 py-2 text-xs font-bold text-rose-200 text-center">
                DAILY DEPOSIT LIMIT REACHED (800/800) — All deposits (Gold &amp; Blue) are locked until tomorrow. You can still withdraw anytime.
              </div>
            )}

            <div className="flex items-center justify-between gap-2">
              <div className="flex gap-1.5">
                <button
                  type="button"
                  onClick={() => setCurrency('gold')}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold cursor-pointer ${
                    currency === 'gold' ? 'bg-amber-400 text-slate-950' : 'bg-slate-800 text-slate-300'
                  }`}
                >
                  🪙 Gold
                </button>
                <button
                  type="button"
                  onClick={() => setCurrency('blue')}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold cursor-pointer ${
                    currency === 'blue' ? 'bg-sky-500 text-white' : 'bg-slate-800 text-slate-300'
                  }`}
                >
                  💎 Blue
                </button>
              </div>
              <input
                type="number"
                min={1}
                max={atmMode === 'deposit' ? 400 : undefined}
                value={amount}
                onChange={e => {
                  const val = Math.max(1, Math.floor(Number(e.target.value) || 1));
                  setAmount(atmMode === 'deposit' ? Math.min(400, val) : val);
                }}
                className="w-28 px-3 py-1.5 rounded-xl bg-slate-900 border border-slate-700 font-num text-sm font-bold text-white text-right"
              />
            </div>

            <div className="flex gap-1.5 flex-wrap">
              {(atmMode === 'deposit' ? [50, 100, 200, 400] : [50, 100, 500, 1000]).map(preset => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setAmount(preset)}
                  className={`px-3 py-1.5 rounded-lg font-num text-xs font-bold cursor-pointer border ${
                    amount === preset
                      ? 'bg-sky-500 border-sky-300 text-white'
                      : 'bg-slate-800 hover:bg-slate-700 border-slate-700 text-slate-200'
                  }`}
                >
                  {preset}
                </button>
              ))}
            </div>

            {atmMode === 'deposit' ? (
              <button
                type="button"
                disabled={busy || depositLimitLocked}
                onClick={() => handleTransfer('deposit')}
                className="arcade-btn w-full py-3 rounded-xl bg-emerald-500 border-2 border-slate-950 text-slate-950 font-display text-base font-bold cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
              >
                {depositLimitLocked
                  ? `🔒 Deposits Locked (${currency === 'gold' ? 'Gold' : 'Blue'} Blocked Until Reset)`
                  : `Confirm Deposit ${amount} ${currency === 'gold' ? '🪙' : '💎'} ↓`}
              </button>
            ) : (
              <button
                type="button"
                disabled={busy}
                onClick={() => handleTransfer('withdraw')}
                className="arcade-btn w-full py-3 rounded-xl bg-amber-400 border-2 border-slate-950 text-slate-950 font-display text-base font-bold cursor-pointer disabled:opacity-50"
              >
                Confirm Withdraw {amount} {currency === 'gold' ? '🪙' : '💎'} ↑
              </button>
            )}
          </div>
        )}

        {errMsg && atmToken && <div className="text-xs font-bold text-rose-300 text-center">{errMsg}</div>}
        {msg && <div className="text-xs font-bold text-emerald-300 text-center">{msg}</div>}
      </div>
    </div>
  );
}

// ================= CASINO MINIGAME STATION MODALS =================
export type CasinoStationKind = 'slots' | 'dice' | 'roulette' | 'wheel' | 'bar' | 'minirace';

interface CasinoStationModalProps {
  station: CasinoStationKind;
  user: UserProfile;
  token: string;
  isSeatedAtBar?: boolean;
  liveWheel?: WheelSpinBroadcast | null;
  liveSlots?: SlotsSpinBroadcast | null;
  ballRaceState?: BallRaceLiveState | null;
  onUserUpdate: (u: UserProfile) => void;
  onEmitEmote: (emoji: string) => void;
  onDrinkOrdered?: (drinkId: string, drunkLevel: number, drunkUpdatedAt: number) => void;
  onClose: () => void;
}

const SLOT_SYMBOLS = ['🍒', '🍋', '💎', '⭐', '👑', '🎁'];
const RACE_LANES: Array<{ name: BallRaceColor; bg: string; ring: string }> = [
  { name: 'Red', bg: '#ef4444', ring: '#fecaca' },
  { name: 'Blue', bg: '#38bdf8', ring: '#bae6fd' },
  { name: 'Lime', bg: '#22c55e', ring: '#bbf7d0' },
  { name: 'Gold', bg: '#facc15', ring: '#fef08a' },
];

export function CasinoStationModal({
  station,
  user,
  token,
  isSeatedAtBar = false,
  liveWheel,
  liveSlots,
  ballRaceState,
  onUserUpdate,
  onEmitEmote,
  onDrinkOrdered,
  onClose,
}: CasinoStationModalProps) {
  // Slots + pull-down mechanical lever
  const [slotsBet, setSlotsBet] = useState(2);
  const [slotsReels, setSlotsReels] = useState(['💎', '👑', '💎']);
  const [reelSpinning, setReelSpinning] = useState<[boolean, boolean, boolean]>([false, false, false]);
  const [slotsOutcome, setSlotsOutcome] = useState<{ won: boolean; text: string } | null>(null);
  const [slotsBusy, setSlotsBusy] = useState(false);
  const [leverPull, setLeverPull] = useState(0); // 0 = top, 1 = fully pulled down
  const leverDragRef = useRef<{ startY: number; triggered: boolean } | null>(null);

  // Dice
  const [diceCurrency, setDiceCurrency] = useState<'gold' | 'blue'>('gold');
  const [diceBet, setDiceBet] = useState(50);
  const [dicePick, setDicePick] = useState<'low' | 'lucky7' | 'high'>('high');
  const [diceFaces, setDiceFaces] = useState<[number, number]>([4, 5]);
  const [diceRolling, setDiceRolling] = useState(false);
  const [diceOutcome, setDiceOutcome] = useState<{ won: boolean; text: string } | null>(null);

  // Roulette
  const [rouletteBet, setRouletteBet] = useState(50);
  const [roulettePick, setRoulettePick] = useState<'red' | 'black' | 'green'>('red');
  const [rouletteSpinning, setRouletteSpinning] = useState(false);
  const [rouletteResult, setRouletteResult] = useState<{ pocket: number; color: string; won: boolean; text: string } | null>(null);

  // Wheel
  const [wheelAngle, setWheelAngle] = useState(0);
  const [wheelSpinning, setWheelSpinning] = useState(false);
  const [wheelResult, setWheelResult] = useState('');

  // Bar & Live 10s Minirace (100 💎 Min, 4-Player Pre-race Lobby + Spectator Mode)
  const [barMsg, setBarMsg] = useState('');
  const [barBusy, setBarBusy] = useState(false);
  const [raceBet, setRaceBet] = useState(100);
  const [raceColor, setRaceColor] = useState<BallRaceColor>('Red');
  const [raceBusy, setRaceBusy] = useState(false);
  const [readyBusy, setReadyBusy] = useState(false);
  const [leaveBusy, setLeaveBusy] = useState(false);
  const [raceNowMs, setRaceNowMs] = useState(() => Date.now());
  const [raceResult, setRaceResult] = useState('');

  const [, setCatTick] = useState(0);
  useEffect(() => subscribeCatalog(() => setCatTick(v => v + 1)), []);
  const wheelSegments = getEffectiveWheelSegments();

  const lastSyncedWheelRef = useRef<number | null>(liveWheel?.startedAt ?? null);
  const lastSyncedSlotsRef = useRef<number | null>(liveSlots?.startedAt ?? null);

  useEffect(() => {
    if (station !== 'minirace') return;
    if (ballRaceState?.status === 'racing') {
      let rafId = 0;
      const step = () => {
        setRaceNowMs(Date.now());
        rafId = window.requestAnimationFrame(step);
      };
      rafId = window.requestAnimationFrame(step);
      return () => window.cancelAnimationFrame(rafId);
    }
    setRaceNowMs(Date.now());
    const id = window.setInterval(() => setRaceNowMs(Date.now()), 250);
    return () => window.clearInterval(id);
  }, [station, ballRaceState?.status]);

  // Real-time room sync: animate Lucky Wheel inside open modal when another player spins
  useEffect(() => {
    if (!liveWheel) return;
    if (lastSyncedWheelRef.current === liveWheel.startedAt) return;
    lastSyncedWheelRef.current = liveWheel.startedAt;
    if (station !== 'wheel') return;
    if (liveWheel.username.toLowerCase() === user.username.toLowerCase()) return;

    const segAngle = 360 / Math.max(1, wheelSegments.length);
    const targetCenter = liveWheel.segmentIndex * segAngle + segAngle / 2;
    setWheelSpinning(true);
    setWheelResult(`${liveWheel.username} is spinning the wheel...`);
    setWheelAngle(prev => {
      const base = Math.ceil(prev / 360) * 360;
      return base + 1440 + (360 - targetCenter);
    });
    const finishTimer = window.setTimeout(() => {
      setWheelSpinning(false);
      setWheelResult(`${liveWheel.username} won ${liveWheel.rewardText}!`);
    }, 1750);
    return () => window.clearTimeout(finishTimer);
  }, [liveWheel, station, user.username, wheelSegments.length]);

  // Real-time room sync: animate Rare Slots lever + staggered reels inside open modal when another player spins
  useEffect(() => {
    if (!liveSlots) return;
    if (lastSyncedSlotsRef.current === liveSlots.startedAt) return;
    lastSyncedSlotsRef.current = liveSlots.startedAt;
    if (station !== 'slots') return;
    if (liveSlots.username.toLowerCase() === user.username.toLowerCase()) return;

    setSlotsOutcome(null);
    setLeverPull(1);
    const leverTimer = window.setTimeout(() => setLeverPull(0), 260);
    setReelSpinning([true, true, true]);
    const activeFlags: [boolean, boolean, boolean] = [true, true, true];
    const spinInterval = window.setInterval(() => {
      setSlotsReels(prev => [
        activeFlags[0] ? SLOT_SYMBOLS[Math.floor(Math.random() * SLOT_SYMBOLS.length)] : prev[0],
        activeFlags[1] ? SLOT_SYMBOLS[Math.floor(Math.random() * SLOT_SYMBOLS.length)] : prev[1],
        activeFlags[2] ? SLOT_SYMBOLS[Math.floor(Math.random() * SLOT_SYMBOLS.length)] : prev[2],
      ]);
    }, 80);

    const t1 = window.setTimeout(() => {
      activeFlags[0] = false;
      setReelSpinning([false, true, true]);
      setSlotsReels(prev => [liveSlots.reels[0], prev[1], prev[2]]);
    }, 520);
    const t2 = window.setTimeout(() => {
      activeFlags[1] = false;
      setReelSpinning([false, false, true]);
      setSlotsReels(prev => [liveSlots.reels[0], liveSlots.reels[1], prev[2]]);
    }, 860);
    const t3 = window.setTimeout(() => {
      activeFlags[2] = false;
      window.clearInterval(spinInterval);
      setReelSpinning([false, false, false]);
      setSlotsReels(liveSlots.reels);
      const won = liveSlots.winBlue > 0 || liveSlots.winGold > 0 || Boolean(liveSlots.wonItem);
      setSlotsOutcome({
        won,
        text: won
          ? `${liveSlots.username} won ${liveSlots.winBlue > 0 ? `+${liveSlots.winBlue} 💎 ` : ''}${liveSlots.winGold > 0 ? `+${liveSlots.winGold} 🪙 ` : ''}${liveSlots.wonItem ? `· ${liveSlots.wonItem}` : ''}`
          : `${liveSlots.username} spun ${liveSlots.reels.join(' ')} (no match)`,
      });
    }, 1220);

    return () => {
      window.clearTimeout(leverTimer);
      window.clearInterval(spinInterval);
      window.clearTimeout(t1);
      window.clearTimeout(t2);
      window.clearTimeout(t3);
    };
  }, [liveSlots, station, user.username]);

  async function handleSpinSlots() {
    if (slotsBusy) return;
    setSlotsBusy(true);
    setSlotsOutcome(null);
    setLeverPull(1);
    window.setTimeout(() => setLeverPull(0), 260);
    setReelSpinning([true, true, true]);
    const activeFlags: [boolean, boolean, boolean] = [true, true, true];
    const spinInterval = window.setInterval(() => {
      setSlotsReels(prev => [
        activeFlags[0] ? SLOT_SYMBOLS[Math.floor(Math.random() * SLOT_SYMBOLS.length)] : prev[0],
        activeFlags[1] ? SLOT_SYMBOLS[Math.floor(Math.random() * SLOT_SYMBOLS.length)] : prev[1],
        activeFlags[2] ? SLOT_SYMBOLS[Math.floor(Math.random() * SLOT_SYMBOLS.length)] : prev[2],
      ]);
    }, 80);
    try {
      const res = await apiFetch<{
        user: UserProfile;
        reels: string[];
        winBlue: number;
        winGold: number;
        wonItem: string | null;
      }>('/api/world/slots', {
        method: 'POST',
        token,
        body: { betBlue: slotsBet },
      });
      // Staggered slot reel stops (like a real lottery machine)
      window.setTimeout(() => {
        activeFlags[0] = false;
        sound.click();
        setReelSpinning([false, true, true]);
        setSlotsReels(prev => [res.reels[0], prev[1], prev[2]]);
      }, 520);
      window.setTimeout(() => {
        activeFlags[1] = false;
        sound.click();
        setReelSpinning([false, false, true]);
        setSlotsReels(prev => [res.reels[0], res.reels[1], prev[2]]);
      }, 860);
      window.setTimeout(() => {
        activeFlags[2] = false;
        window.clearInterval(spinInterval);
        setReelSpinning([false, false, false]);
        setSlotsReels(res.reels);
        onUserUpdate(res.user);
        const won = res.winBlue > 0 || res.winGold > 0 || Boolean(res.wonItem);
        if (won) {
          sound.buy();
          setSlotsOutcome({
            won: true,
            text: `JACKPOT WIN! ${res.winBlue > 0 ? `+${res.winBlue} 💎 ` : ''}${res.winGold > 0 ? `+${res.winGold} 🪙 ` : ''}${res.wonItem ? `· Unlocked ${res.wonItem}!` : ''}`,
          });
        } else {
          setSlotsOutcome({ won: false, text: 'No match this spin — pull the lever again!' });
        }
        setSlotsBusy(false);
      }, 1220);
    } catch (err) {
      window.clearInterval(spinInterval);
      setReelSpinning([false, false, false]);
      setSlotsOutcome({ won: false, text: err instanceof Error ? err.message : 'Slots error' });
      setSlotsBusy(false);
    }
  }

  async function handleRollDice() {
    if (diceRolling) return;
    setDiceRolling(true);
    setDiceOutcome(null);
    const rollTimer = window.setInterval(() => {
      setDiceFaces([1 + Math.floor(Math.random() * 6), 1 + Math.floor(Math.random() * 6)]);
    }, 85);
    try {
      const res = await apiFetch<{
        user: UserProfile;
        die1: number;
        die2: number;
        sum: number;
        won: boolean;
        payout: number;
        currency: 'gold' | 'blue';
      }>('/api/world/dice', {
        method: 'POST',
        token,
        body: { currency: diceCurrency, bet: diceBet, pick: dicePick },
      });
      window.setTimeout(() => {
        window.clearInterval(rollTimer);
        setDiceFaces([res.die1, res.die2]);
        onUserUpdate(res.user);
        if (res.won) {
          sound.buy();
          setDiceOutcome({
            won: true,
            text: `YOU WON! Rolled ${res.die1} + ${res.die2} = ${res.sum} (+${res.payout} ${res.currency === 'blue' ? '💎' : '🪙'})`,
          });
        } else {
          setDiceOutcome({
            won: false,
            text: `LOST · Rolled ${res.die1} + ${res.die2} = ${res.sum}`,
          });
        }
        setDiceRolling(false);
      }, 850);
    } catch (err) {
      window.clearInterval(rollTimer);
      setDiceOutcome({ won: false, text: err instanceof Error ? err.message : 'Dice error' });
      setDiceRolling(false);
    }
  }

  async function handleSpinRoulette() {
    if (rouletteSpinning) return;
    setRouletteSpinning(true);
    setRouletteResult(null);
    try {
      const res = await apiFetch<{
        user: UserProfile;
        pocket: number;
        color: string;
        won: boolean;
        payout: number;
      }>('/api/world/roulette', {
        method: 'POST',
        token,
        body: { betGold: rouletteBet, pick: roulettePick },
      });
      window.setTimeout(() => {
        onUserUpdate(res.user);
        if (res.won) sound.buy();
        setRouletteResult({
          pocket: res.pocket,
          color: res.color,
          won: res.won,
          text: res.won
            ? `WON! Ball landed on ${res.pocket} (${res.color.toUpperCase()}) → +${res.payout} 🪙`
            : `Landed on ${res.pocket} (${res.color.toUpperCase()}) — Better luck next spin!`,
        });
        setRouletteSpinning(false);
      }, 900);
    } catch (err) {
      setRouletteResult({
        pocket: 0,
        color: 'red',
        won: false,
        text: err instanceof Error ? err.message : 'Roulette error',
      });
      setRouletteSpinning(false);
    }
  }

  async function handleSpinWheel() {
    if (wheelSpinning) return;
    setWheelSpinning(true);
    setWheelResult('');
    try {
      const res = await apiFetch<{
        user: UserProfile;
        segmentIndex: number;
        segment: { label: string };
        grantedItem: string | null;
      }>('/api/world/wheel', { method: 'POST', token });
      const segAngle = 360 / Math.max(1, wheelSegments.length);
      const targetCenter = res.segmentIndex * segAngle + segAngle / 2;
      setWheelAngle(prev => {
        const base = Math.ceil(prev / 360) * 360;
        return base + 1440 + (360 - targetCenter);
      });
      window.setTimeout(() => {
        sound.buy();
        onUserUpdate(res.user);
        setWheelResult(
          res.grantedItem ? `Won ${res.segment.label}: ${res.grantedItem}!` : `Won ${res.segment.label}!`,
        );
        setWheelSpinning(false);
      }, 1750);
    } catch (err) {
      setWheelResult(err instanceof Error ? err.message : 'Cannot spin now');
      setWheelSpinning(false);
    }
  }

  async function handleOrderDrink(drinkId: string) {
    if (barBusy) return;
    if (!isSeatedAtBar) {
      setBarMsg('Sit on a bar stool first to order from the bartender.');
      return;
    }
    setBarBusy(true);
    setBarMsg('');
    try {
      const res = await apiFetch<{
        user: UserProfile;
        drink: { id: string; name: string; xp: number; sobersUp?: boolean };
        drunkLevel: number;
        drunkUpdatedAt: number;
      }>('/api/world/drink', {
        method: 'POST',
        token,
        body: { drinkId },
      });
      sound.buy();
      onUserUpdate(res.user);
      onDrinkOrdered?.(res.drink.id, res.drunkLevel, res.drunkUpdatedAt);
      if (res.drink.id === 'coffee' || res.drink.sobersUp) {
        setBarMsg(`Served ${res.drink.name}! (+${res.drink.xp} XP · Completely sobered up!)`);
        onEmitEmote('☕');
      } else {
        setBarMsg(
          `Served ${res.drink.name}! (+${res.drink.xp} XP · Drunk ${res.drunkLevel}/6${
            res.drunkLevel >= 3 ? ' · Woozy Vision!' : ''
          })`,
        );
        onEmitEmote(drinkId === 'beer' ? '🍺' : '🍹');
      }
    } catch (err) {
      setBarMsg(err instanceof Error ? err.message : 'Cannot order drink');
    } finally {
      setBarBusy(false);
    }
  }

  async function handleMiniRace() {
    if (raceBusy) return;
    if (user.blue < raceBet) {
      setRaceResult(`Not enough Blue Coins (💎 ${user.blue} / ${raceBet} needed)!`);
      return;
    }
    setRaceBusy(true);
    setRaceResult('');
    try {
      const res = await apiFetch<{
        user: UserProfile;
        race: BallRaceLiveState;
        acceptedBet: { color: BallRaceColor; betBlue: number };
      }>('/api/world/minirace', {
        method: 'POST',
        token,
        body: { betBlue: raceBet, pickedColor: raceColor },
      });
      sound.buy();
      onUserUpdate(res.user);
      setRaceResult(`Bet ${res.acceptedBet.betBlue} 💎 placed on ${res.acceptedBet.color}!`);
    } catch (err) {
      setRaceResult(err instanceof Error ? err.message : 'Bet failed');
    } finally {
      setRaceBusy(false);
    }
  }

  async function handleReadyToggle(nextReady: boolean) {
    if (readyBusy) return;
    setReadyBusy(true);
    setRaceResult('');
    try {
      await apiFetch<{ race: BallRaceLiveState }>('/api/world/minirace/ready', {
        method: 'POST',
        token,
        body: { ready: nextReady },
      });
    } catch (err) {
      setRaceResult(err instanceof Error ? err.message : 'Failed to update ready state');
    } finally {
      setReadyBusy(false);
    }
  }

  async function handleLeaveRace() {
    if (leaveBusy) return;
    setLeaveBusy(true);
    setRaceResult('');
    try {
      const res = await apiFetch<{ race: BallRaceLiveState; user: UserProfile }>('/api/world/minirace/leave', {
        method: 'POST',
        token,
      });
      if (res.user) onUserUpdate(res.user);
      setRaceResult('Left the lobby. Your Blue Coins were refunded!');
    } catch (err) {
      setRaceResult(err instanceof Error ? err.message : 'Failed to leave race');
    } finally {
      setLeaveBusy(false);
    }
  }

  const raceElapsedMs = ballRaceState ? Math.max(0, raceNowMs - ballRaceState.startedAt) : 0;
  const raceDurationMs = ballRaceState?.durationMs || 12_500;
  const raceGateMs = ballRaceState?.countdownMs ?? 2500;
  const raceSprintTotalMs = Math.max(1000, raceDurationMs - raceGateMs);
  const raceIsRacing = ballRaceState?.status === 'racing';
  const raceInCountdown = raceIsRacing && raceElapsedMs < raceGateMs;
  const raceSprintElapsedMs = Math.max(0, raceElapsedMs - raceGateMs);
  const raceSecondsLeft = raceIsRacing
    ? Math.max(0, (raceSprintTotalMs - raceSprintElapsedMs) / 1000)
    : 0;
  const countdownStep = raceInCountdown
    ? raceElapsedMs < 750
      ? '3'
      : raceElapsedMs < 1500
        ? '2'
        : raceElapsedMs < 2200
          ? '1'
          : 'GO!'
    : null;

  const raceProgress: Record<BallRaceColor, number> = { Red: 0, Blue: 0, Lime: 0, Gold: 0 };
  if (ballRaceState && (ballRaceState.status === 'racing' || ballRaceState.status === 'finished')) {
    const t =
      ballRaceState.status === 'finished'
        ? 1
        : raceInCountdown
          ? 0
          : Math.min(1, Math.max(0, raceSprintElapsedMs / raceSprintTotalMs));
    for (const lane of RACE_LANES) {
      const kf = ballRaceState.lanes?.[lane.name];
      let val = 0;
      if (t > 0 && kf && kf.length > 0) {
        const idx = t * (kf.length - 1);
        const lo = Math.floor(idx);
        const hi = Math.min(kf.length - 1, lo + 1);
        const frac = idx - lo;
        val = kf[lo] + (kf[hi] - kf[lo]) * frac;
      }
      raceProgress[lane.name] = val;
    }
  }
  const totalRaceBlue = (ballRaceState?.bets || []).reduce((sum, b) => sum + (b.betBlue || 0), 0);
  const raceRankMap: Record<BallRaceColor, number> = { Red: 1, Blue: 2, Lime: 3, Gold: 4 };
  [...RACE_LANES]
    .sort((a, b) => {
      if (ballRaceState?.status === 'finished' && ballRaceState.winner) {
        if (a.name === ballRaceState.winner) return -1;
        if (b.name === ballRaceState.winner) return 1;
      }
      return (raceProgress[b.name] ?? 0) - (raceProgress[a.name] ?? 0);
    })
    .forEach((lane, idx) => {
      raceRankMap[lane.name] = idx + 1;
    });

  const title =
    station === 'wheel'
      ? 'Lucky Wheel'
      : station === 'slots'
        ? 'Rare Slots Machine'
        : station === 'dice'
          ? 'Casino Dice (2d6)'
          : station === 'roulette'
            ? 'Royal Roulette'
            : station === 'bar'
              ? 'Bartender Cocktail Bar'
              : 'Ball Race Arena';

  const currentDrunk = Math.min(6, Math.max(0, user.drunkLevel || 0));

  return (
    <div className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-2 sm:p-4 select-none">
      <div
        className={`w-full ${
          station === 'minirace' ? 'max-w-lg p-3 sm:p-4 space-y-2' : 'max-w-md p-4 sm:p-5 space-y-3.5'
        } max-h-[84dvh] overflow-y-auto game-scroll rounded-3xl bg-[#0f172a] border-[3px] border-amber-400 text-white shadow-2xl`}
      >
        <div className="flex items-center justify-between gap-2">
          <h3 className="font-display text-lg sm:text-xl font-bold text-amber-300 leading-tight">{title}</h3>
          <div className="flex items-center gap-2">
            <div className="flex items-center gap-2.5 text-[11px] font-num font-bold bg-slate-900 rounded-xl px-2.5 py-1 border border-slate-800">
              <span className="text-amber-300">🪙 {user.gold}</span>
              <span className="text-sky-300">💎 {user.blue}</span>
            </div>
            <button
              onClick={onClose}
              className="w-8 h-8 rounded-full bg-red-600 border-2 border-slate-950 flex items-center justify-center cursor-pointer shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {station === 'slots' && (
          <div className="text-center space-y-3">
            {liveSlots && liveSlots.username.toLowerCase() !== user.username.toLowerCase() && (
              <div className="px-3 py-1 rounded-xl bg-emerald-500/15 border border-emerald-400/50 text-[11px] font-bold text-emerald-200">
                Live in room: {liveSlots.username} spun {liveSlots.reels.join(' ')}
              </div>
            )}
            <div className="flex items-stretch justify-center gap-3">
              {/* Slot Cabinet & Reels */}
              <div className="flex-1 py-4 px-3 bg-gradient-to-b from-emerald-950 to-slate-950 rounded-2xl border-2 border-emerald-400 shadow-inner space-y-2">
                <div className="text-[10px] font-extrabold tracking-widest text-emerald-300 uppercase">
                  BLUE COIN LOTTERY JACKPOT
                </div>
                <div className="flex items-center justify-center gap-2.5">
                  {slotsReels.map((sym, i) => (
                    <div
                      key={i}
                      className={`w-16 h-16 rounded-xl bg-slate-800 border-2 ${
                        reelSpinning[i] ? 'border-amber-400 animate-pulse scale-95' : 'border-emerald-300/70'
                      } text-3xl flex items-center justify-center shadow transition-transform`}
                    >
                      {sym}
                    </div>
                  ))}
                </div>
                <div className="text-[10px] text-slate-400">
                  3× Match = Jackpot + Rare Item · 2× Match = 2× Bet
                </div>
              </div>

              {/* Interactive Mechanical Pull-Down Lever */}
              <div
                onPointerDown={e => {
                  if (slotsBusy) return;
                  e.currentTarget.setPointerCapture(e.pointerId);
                  leverDragRef.current = { startY: e.clientY, triggered: false };
                  setLeverPull(0.18);
                }}
                onPointerMove={e => {
                  const st = leverDragRef.current;
                  if (!st || st.triggered || slotsBusy) return;
                  const pull = Math.max(0.1, Math.min(1, (e.clientY - st.startY) / 56));
                  setLeverPull(pull);
                  if (pull >= 0.72) {
                    st.triggered = true;
                    handleSpinSlots();
                  }
                }}
                onPointerUp={() => {
                  const st = leverDragRef.current;
                  leverDragRef.current = null;
                  if (st && !st.triggered && !slotsBusy) {
                    handleSpinSlots();
                  } else if (!slotsBusy) {
                    setLeverPull(0);
                  }
                }}
                onPointerCancel={() => {
                  leverDragRef.current = null;
                  setLeverPull(0);
                }}
                title="Drag down or click lever to pull!"
                className="w-12 rounded-2xl bg-slate-900 border-2 border-slate-700 relative flex flex-col items-center justify-between py-2 cursor-grab active:cursor-grabbing touch-none"
              >
                <div className="w-2 h-full rounded-full bg-slate-700 mx-auto relative">
                  <div
                    style={{ top: `${Math.round(leverPull * 66)}%` }}
                    className="absolute left-1/2 -translate-x-1/2 -translate-y-1/2 w-8 h-8 rounded-full bg-gradient-to-b from-rose-400 to-red-600 border-2 border-white shadow-lg transition-[top] duration-100"
                  />
                </div>
                <span className="text-[9px] font-extrabold text-amber-300 tracking-wider">PULL</span>
              </div>
            </div>

            <div className="flex items-center justify-center gap-2 flex-wrap">
              <span className="text-xs font-bold text-slate-300">Bet:</span>
              {[1, 2, 5, 10].map(b => (
                <button
                  key={b}
                  onClick={() => setSlotsBet(b)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-num font-bold cursor-pointer ${
                    slotsBet === b ? 'bg-sky-500 text-white' : 'bg-slate-800 text-slate-300'
                  }`}
                >
                  {b} 💎
                </button>
              ))}
            </div>
            {slotsOutcome && (
              <div
                className={`p-3 rounded-xl border-2 font-display text-sm font-bold ${
                  slotsOutcome.won
                    ? 'bg-emerald-500/20 border-emerald-400 text-emerald-300'
                    : 'bg-rose-500/15 border-rose-500/50 text-rose-300'
                }`}
              >
                {slotsOutcome.text}
              </div>
            )}
            <button
              disabled={slotsBusy}
              onClick={handleSpinSlots}
              className="arcade-btn w-full py-2.5 rounded-xl bg-gradient-to-b from-emerald-400 to-green-600 border-2 border-slate-950 text-white font-display text-lg font-bold cursor-pointer disabled:opacity-50"
            >
              {slotsBusy ? 'Spinning Reels...' : `Pull Lever (${slotsBet} 💎)`}
            </button>
          </div>
        )}

        {station === 'dice' && (
          <div className="text-center space-y-3">
            <div className="flex items-center justify-center gap-5 py-4 bg-slate-950 rounded-2xl border-2 border-pink-400">
              {diceFaces.map((f, idx) => (
                <div
                  key={idx}
                  className={`w-16 h-16 rounded-2xl bg-white text-slate-950 font-num text-3xl font-black flex items-center justify-center border-2 border-slate-900 shadow-lg ${
                    diceRolling ? 'animate-spin' : ''
                  }`}
                >
                  {f}
                </div>
              ))}
              <div className="text-left pl-2">
                <div className="text-[10px] font-bold uppercase text-slate-400">Total</div>
                <div className="font-num text-2xl font-black text-amber-300">
                  {diceFaces[0] + diceFaces[1]}
                </div>
              </div>
            </div>

            <div className="grid grid-cols-3 gap-2">
              {[
                { id: 'low' as const, label: 'Under 7', mult: '2×' },
                { id: 'lucky7' as const, label: 'Lucky 7', mult: '5×' },
                { id: 'high' as const, label: 'Over 7', mult: '2×' },
              ].map(opt => (
                <button
                  key={opt.id}
                  onClick={() => setDicePick(opt.id)}
                  className={`py-2 rounded-xl border-2 font-display text-xs font-bold cursor-pointer ${
                    dicePick === opt.id
                      ? 'bg-pink-500 border-white text-white'
                      : 'bg-slate-800 border-slate-700 text-slate-300'
                  }`}
                >
                  <div>{opt.label}</div>
                  <div className="text-[10px] text-amber-300">{opt.mult}</div>
                </button>
              ))}
            </div>

            <div className="flex items-center justify-between gap-2">
              <div className="flex gap-1">
                <button
                  onClick={() => {
                    setDiceCurrency('gold');
                    setDiceBet(50);
                  }}
                  className={`px-2.5 py-1 rounded-lg text-xs font-bold cursor-pointer ${
                    diceCurrency === 'gold' ? 'bg-amber-400 text-slate-950' : 'bg-slate-800 text-slate-300'
                  }`}
                >
                  🪙 Gold
                </button>
                <button
                  onClick={() => {
                    setDiceCurrency('blue');
                    setDiceBet(2);
                  }}
                  className={`px-2.5 py-1 rounded-lg text-xs font-bold cursor-pointer ${
                    diceCurrency === 'blue' ? 'bg-sky-500 text-white' : 'bg-slate-800 text-slate-300'
                  }`}
                >
                  💎 Blue
                </button>
              </div>
              <div className="flex gap-1">
                {(diceCurrency === 'gold' ? [25, 50, 100, 250] : [1, 2, 5, 10]).map(b => (
                  <button
                    key={b}
                    onClick={() => setDiceBet(b)}
                    className={`px-2 py-1 rounded-lg font-num text-xs font-bold cursor-pointer ${
                      diceBet === b ? 'bg-white text-slate-950' : 'bg-slate-800 text-slate-300'
                    }`}
                  >
                    {b}
                  </button>
                ))}
              </div>
            </div>

            {diceOutcome && (
              <div
                className={`p-3 rounded-xl border-2 font-display text-sm font-bold ${
                  diceOutcome.won
                    ? 'bg-emerald-500/20 border-emerald-400 text-emerald-300'
                    : 'bg-rose-500/15 border-rose-500/50 text-rose-300'
                }`}
              >
                {diceOutcome.text}
              </div>
            )}

            <button
              disabled={diceRolling}
              onClick={handleRollDice}
              className="arcade-btn w-full py-2.5 rounded-xl bg-gradient-to-b from-pink-500 to-rose-600 border-2 border-slate-950 text-white font-display text-lg font-bold flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
            >
              <Dices className="w-5 h-5" />
              <span>{diceRolling ? 'Rolling Dice...' : `Roll 2d6 (${diceBet} ${diceCurrency === 'blue' ? '💎' : '🪙'})`}</span>
            </button>
          </div>
        )}

        {station === 'roulette' && (
          <div className="text-center space-y-3">
            <div className="py-4 rounded-2xl bg-slate-950 border-2 border-amber-400 flex flex-col items-center">
              <div
                className={`w-20 h-20 rounded-full border-4 border-amber-300 flex items-center justify-center font-num text-3xl font-black ${
                  rouletteSpinning
                    ? 'animate-spin bg-slate-800'
                    : rouletteResult?.color === 'green'
                      ? 'bg-emerald-600'
                      : rouletteResult?.color === 'black'
                        ? 'bg-slate-900'
                        : 'bg-rose-600'
                }`}
              >
                {rouletteSpinning ? '◌' : rouletteResult ? rouletteResult.pocket : '0'}
              </div>
              <div className="text-[11px] text-slate-400 mt-1.5">European 0–36 Roulette</div>
            </div>
            <div className="grid grid-cols-3 gap-2">
              <button
                onClick={() => setRoulettePick('red')}
                className={`py-2 rounded-xl border-2 font-display text-xs font-bold cursor-pointer ${
                  roulettePick === 'red' ? 'bg-rose-600 border-white' : 'bg-rose-950/60 border-slate-700'
                }`}
              >
                RED (2×)
              </button>
              <button
                onClick={() => setRoulettePick('black')}
                className={`py-2 rounded-xl border-2 font-display text-xs font-bold cursor-pointer ${
                  roulettePick === 'black' ? 'bg-slate-800 border-white' : 'bg-slate-900 border-slate-700'
                }`}
              >
                BLACK (2×)
              </button>
              <button
                onClick={() => setRoulettePick('green')}
                className={`py-2 rounded-xl border-2 font-display text-xs font-bold cursor-pointer ${
                  roulettePick === 'green' ? 'bg-emerald-600 border-white' : 'bg-emerald-950/60 border-slate-700'
                }`}
              >
                GREEN 0 (14×)
              </button>
            </div>
            <div className="flex items-center justify-center gap-2">
              {[25, 50, 100, 500].map(b => (
                <button
                  key={b}
                  onClick={() => setRouletteBet(b)}
                  className={`px-3 py-1 rounded-lg font-num text-xs font-bold cursor-pointer ${
                    rouletteBet === b ? 'bg-amber-400 text-slate-950' : 'bg-slate-800 text-slate-300'
                  }`}
                >
                  {b} 🪙
                </button>
              ))}
            </div>
            {rouletteResult && (
              <div
                className={`p-3 rounded-xl border-2 font-display text-sm font-bold ${
                  rouletteResult.won
                    ? 'bg-emerald-500/20 border-emerald-400 text-emerald-300'
                    : 'bg-rose-500/15 border-rose-500/50 text-rose-300'
                }`}
              >
                {rouletteResult.text}
              </div>
            )}
            <button
              disabled={rouletteSpinning}
              onClick={handleSpinRoulette}
              className="arcade-btn w-full py-2.5 rounded-xl bg-amber-400 border-2 border-slate-950 text-slate-950 font-display text-lg font-bold cursor-pointer disabled:opacity-50"
            >
              {rouletteSpinning ? 'Spinning Wheel...' : `Spin Roulette (${rouletteBet} 🪙)`}
            </button>
          </div>
        )}

        {station === 'wheel' && (
          <div className="text-center space-y-3">
            {liveWheel && liveWheel.username.toLowerCase() !== user.username.toLowerCase() && (
              <div className="px-3 py-1 rounded-xl bg-amber-500/15 border border-amber-400/50 text-[11px] font-bold text-amber-200">
                Live in room: {liveWheel.username} won {liveWheel.rewardText}
              </div>
            )}
            <div className="relative mx-auto w-56 h-56 flex items-center justify-center">
              <div className="absolute -top-2 z-20 text-amber-300 text-2xl drop-shadow-[0_2px_4px_rgba(0,0,0,0.9)]">
                ▼
              </div>
              <svg
                viewBox="0 0 220 220"
                style={{
                  transform: `rotate(${wheelAngle}deg)`,
                  transition: 'transform 1.7s cubic-bezier(0.16, 0.88, 0.24, 1)',
                }}
                className="w-52 h-52 rounded-full drop-shadow-2xl"
              >
                <circle cx="110" cy="110" r="106" fill="#0f172a" stroke="#facc15" strokeWidth="6" />
                {wheelSegments.map((seg, idx) => {
                  const n = wheelSegments.length;
                  const step = (Math.PI * 2) / n;
                  const a0 = -Math.PI / 2 + idx * step;
                  const a1 = a0 + step;
                  const r = 100;
                  const x0 = 110 + Math.cos(a0) * r;
                  const y0 = 110 + Math.sin(a0) * r;
                  const x1 = 110 + Math.cos(a1) * r;
                  const y1 = 110 + Math.sin(a1) * r;
                  const midDeg = (idx * 360) / n + 180 / n - 90;
                  return (
                    <g key={seg.id}>
                      <path
                        d={`M 110 110 L ${x0.toFixed(2)} ${y0.toFixed(2)} A ${r} ${r} 0 0 1 ${x1.toFixed(2)} ${y1.toFixed(2)} Z`}
                        fill={seg.color}
                        stroke="#fef08a"
                        strokeWidth="1.8"
                      />
                      <text
                        x="110"
                        y="110"
                        fill="#ffffff"
                        fontSize="8.8"
                        fontWeight="800"
                        textAnchor="end"
                        dominantBaseline="middle"
                        transform={`rotate(${midDeg}, 110, 110) translate(91, 0)`}
                      >
                        {seg.label}
                      </text>
                    </g>
                  );
                })}
                <circle cx="110" cy="110" r="24" fill="#0f172a" stroke="#fde047" strokeWidth="3.5" />
                <text x="110" y="111" fill="#fde047" fontSize="10" fontWeight="900" textAnchor="middle" dominantBaseline="middle">
                  SPIN
                </text>
              </svg>
            </div>
            <div className="text-xs text-slate-300">
              Free Spins: <span className="font-num font-bold text-amber-300">{user.wheelSpins}</span> (or 3 💎)
            </div>
            {wheelResult && <div className="text-sm font-bold text-emerald-300">{wheelResult}</div>}
            <button
              disabled={wheelSpinning}
              onClick={handleSpinWheel}
              className="arcade-btn w-full py-2.5 rounded-xl bg-gradient-to-b from-amber-300 to-amber-500 border-2 border-slate-950 text-slate-950 font-display text-lg font-bold cursor-pointer disabled:opacity-50"
            >
              {wheelSpinning ? 'Spinning...' : 'Spin Lucky Wheel'}
            </button>
          </div>
        )}

        {station === 'bar' && (
          <div className="space-y-3">
            {!isSeatedAtBar && (
              <div className="px-3 py-2 rounded-xl bg-amber-500/20 border border-amber-400 text-xs font-bold text-amber-200 text-center">
                Sit on a bar stool first to order from the bartender!
              </div>
            )}
            <div className="flex items-center justify-between bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-xs">
              <span className="font-bold text-slate-200 flex items-center gap-1.5">
                <Beer className="w-4 h-4 text-amber-300" />
                Bartender Service · Bar Stools Only
              </span>
              <span
                className={`font-num font-extrabold ${
                  currentDrunk >= 6 ? 'text-rose-400' : currentDrunk >= 3 ? 'text-amber-300' : 'text-emerald-300'
                }`}
              >
                Drunk {currentDrunk}/6
              </span>
            </div>
            <div className="h-2 rounded-full bg-slate-900 border border-slate-700 overflow-hidden">
              <div
                style={{ width: `${(currentDrunk / 6) * 100}%` }}
                className={`h-full transition-all duration-300 ${
                  currentDrunk >= 5 ? 'bg-rose-500' : currentDrunk >= 3 ? 'bg-amber-400' : 'bg-sky-400'
                }`}
              />
            </div>
            <p className="text-[11px] text-slate-400">
              After 3+ drinks your vision sways (max 6). Order Hot Espresso anytime to sober up immediately, or wait 45s per level.
            </p>
            {BAR_DRINKS.map(drink => {
              const isCoffee = Boolean(drink.sobersUp);
              const disabled = !isSeatedAtBar || barBusy || (!isCoffee && currentDrunk >= 6);
              return (
                <div
                  key={drink.id}
                  className="flex items-center justify-between bg-slate-900 border border-slate-700 rounded-xl p-3"
                >
                  <div className="flex items-center gap-3">
                    <span className="text-2xl">{drink.icon}</span>
                    <div>
                      <div className="font-display font-bold">{drink.name}</div>
                      <div className="text-xs text-slate-400">{drink.desc}</div>
                    </div>
                  </div>
                  <button
                    disabled={disabled}
                    onClick={() => handleOrderDrink(drink.id)}
                    className={`arcade-btn px-3.5 py-1.5 rounded-lg font-display text-xs font-bold cursor-pointer disabled:opacity-45 ${
                      isCoffee ? 'bg-amber-400 text-slate-950' : 'bg-sky-500 text-white'
                    }`}
                  >
                    {!isSeatedAtBar
                      ? 'Sit on Stool'
                      : !isCoffee && currentDrunk >= 6
                        ? 'Max 6/6'
                        : isCoffee
                          ? `Espresso ${drink.priceBlue} 💎`
                          : `Buy ${drink.priceBlue} 💎`}
                  </button>
                </div>
              );
            })}
            {barMsg && <div className="text-xs font-bold text-emerald-300 text-center">{barMsg}</div>}
          </div>
        )}

        {station === 'minirace' && (
          <div className="space-y-2.5 text-center">
            {/* Compact Status Bar */}
            <div className="flex items-center justify-between bg-gradient-to-r from-indigo-950 via-slate-900 to-purple-950 border border-indigo-500/50 rounded-xl px-3 py-1.5 text-xs gap-2">
              <span className="font-bold text-amber-300 truncate">
                {raceInCountdown
                  ? `🚦 STARTING GATE · ${countdownStep}`
                  : raceIsRacing
                    ? `🏁 SPRINTING · ${raceSecondsLeft.toFixed(1)}s`
                    : ballRaceState?.status === 'finished' && ballRaceState.winner
                      ? `🏆 ${ballRaceState.winner.toUpperCase()} WON (${ballRaceState.multiplier || 4}×)`
                      : `🏁 4-Ball Arena · ${ballRaceState?.multiplier || 4}× Win Pool`}
              </span>
              <span className="px-2 py-0.5 rounded-md bg-sky-500/20 border border-sky-400/60 font-num text-[11px] font-extrabold text-sky-200 shrink-0">
                💎 {totalRaceBlue} Pot
              </span>
            </div>

            {/* Finished Banner (Compact) */}
            {ballRaceState?.status === 'finished' && ballRaceState.winner && (() => {
              const myBet = ballRaceState.bets.find(b => b.username.toLowerCase() === user.username.toLowerCase());
              return (
                <div className="px-3 py-2 rounded-xl bg-gradient-to-r from-emerald-500/25 via-teal-500/15 to-amber-500/20 border border-emerald-400 flex items-center justify-between gap-2 text-left text-xs">
                  <span className="font-display font-bold text-emerald-200">
                    🏆 {ballRaceState.winner} Ball Won!
                  </span>
                  {myBet ? (
                    myBet.won && typeof myBet.payout === 'number' ? (
                      <span className="font-extrabold text-amber-300 font-num">+{myBet.payout} 💎 Won!</span>
                    ) : (
                      <span className="font-bold text-rose-300">Picked {myBet.color}</span>
                    )
                  ) : (
                    <span className="text-[11px] text-slate-300">Next race open!</span>
                  )}
                </div>
              );
            })()}

            {/* Colorful 4-Lane Glossy Ball Track */}
            <div className="relative rounded-2xl bg-gradient-to-b from-slate-950 via-[#0b1328] to-slate-950 border-2 border-amber-400/70 p-2.5 space-y-1.5 text-left shadow-inner overflow-hidden">
              {/* Start & Checkered Finish Lines */}
              <div className="relative space-y-1.5">
                {RACE_LANES.map(lane => {
                  const pct = Math.min(100, Math.max(0, raceProgress[lane.name] ?? 0));
                  const leftPos = 6 + (pct / 100) * 86;
                  const rank = raceRankMap[lane.name];
                  const isWinner = ballRaceState?.status === 'finished' && ballRaceState.winner === lane.name;
                  const isLeader = (raceIsRacing && !raceInCountdown && rank === 1) || isWinner;

                  const laneThemes: Record<BallRaceColor, { track: string; trail: string; ballDark: string; text: string }> = {
                    Red: {
                      track: 'from-rose-950/90 via-red-950/50 to-slate-900 border-rose-500/50',
                      trail: 'from-rose-600/55 via-red-500/75 to-rose-400',
                      ballDark: '#991b1b',
                      text: 'text-rose-200',
                    },
                    Blue: {
                      track: 'from-sky-950/90 via-blue-950/50 to-slate-900 border-sky-400/50',
                      trail: 'from-blue-600/55 via-sky-500/75 to-cyan-300',
                      ballDark: '#075985',
                      text: 'text-sky-200',
                    },
                    Lime: {
                      track: 'from-emerald-950/90 via-green-950/50 to-slate-900 border-emerald-400/50',
                      trail: 'from-green-600/55 via-emerald-500/75 to-lime-300',
                      ballDark: '#166534',
                      text: 'text-emerald-200',
                    },
                    Gold: {
                      track: 'from-amber-950/90 via-yellow-950/45 to-slate-900 border-amber-400/55',
                      trail: 'from-orange-500/55 via-amber-400/80 to-yellow-200',
                      ballDark: '#92400e',
                      text: 'text-amber-200',
                    },
                  };
                  const th = laneThemes[lane.name];

                  return (
                    <div
                      key={lane.name}
                      className={`relative h-8 rounded-full bg-gradient-to-r ${th.track} border overflow-hidden flex items-center px-2`}
                    >
                      <span className={`text-[10px] font-black uppercase tracking-wide w-10 z-10 shrink-0 ${th.text}`}>
                        {lane.name}
                      </span>

                      <div className="flex-1 relative h-full flex items-center">
                        {/* Starting gate marker */}
                        <div className="absolute left-[6%] inset-y-1 w-[2px] bg-white/25 rounded-full" />
                        {/* Checkered finish line */}
                        <div
                          className="absolute right-2 inset-y-0.5 w-2 rounded-sm opacity-85"
                          style={{
                            backgroundImage:
                              'repeating-linear-gradient(0deg, #fff 0 4px, #0f172a 4px 8px)',
                          }}
                        />

                        {/* Colored speed trail */}
                        <div
                          className={`absolute left-0 top-1.5 bottom-1.5 rounded-full bg-gradient-to-r ${th.trail} transition-none`}
                          style={{ width: `${leftPos}%` }}
                        />

                        {/* Glossy 3D Ball Orb */}
                        <div
                          style={{
                            left: `${leftPos}%`,
                            background: `radial-gradient(circle at 32% 28%, #ffffff 0%, ${lane.bg} 45%, ${th.ballDark} 100%)`,
                            boxShadow: isLeader
                              ? `0 0 12px 2px ${lane.bg}`
                              : `0 2px 6px rgba(0,0,0,0.75)`,
                          }}
                          className={`absolute -translate-x-1/2 w-6 h-6 rounded-full border-2 border-white/90 z-10 flex items-center justify-center ${
                            raceInCountdown ? 'animate-pulse' : ''
                          }`}
                        >
                          <span className="w-1.5 h-1.5 rounded-full bg-white/80 -translate-x-1 -translate-y-1" />
                        </div>
                      </div>

                      {/* Live Rank & % Pill */}
                      <span
                        className={`ml-1.5 px-1.5 py-0.5 rounded-md font-num text-[9px] font-black z-10 shrink-0 ${
                          isLeader
                            ? 'bg-amber-400 text-slate-950'
                            : 'bg-slate-950/80 text-slate-300 border border-white/10'
                        }`}
                      >
                        #{rank}
                      </span>
                    </div>
                  );
                })}
              </div>

              {/* Start Gate 3-2-1-GO Overlay */}
              {raceInCountdown && countdownStep && (
                <div className="absolute inset-0 bg-slate-950/55 flex items-center justify-center pointer-events-none z-20">
                  <div className="px-5 py-2 rounded-2xl bg-gradient-to-b from-amber-300 to-orange-500 border-2 border-white text-slate-950 font-display text-2xl font-black shadow-2xl tracking-wider">
                    {countdownStep === 'GO!' ? '🚀 LAUNCH!' : `STARTING IN ${countdownStep}`}
                  </div>
                </div>
              )}
            </div>

            {/* Compact 4-Player Lobby Roster */}
            <div className="grid grid-cols-2 gap-1.5 text-left">
              {[0, 1, 2, 3].map(slotIdx => {
                const bet = (ballRaceState?.bets || [])[slotIdx];
                if (!bet) {
                  return (
                    <div
                      key={slotIdx}
                      className="rounded-xl border border-dashed border-slate-800 bg-slate-900/40 px-2.5 py-1.5 flex items-center justify-between text-[11px] text-slate-500"
                    >
                      <span>Slot #{slotIdx + 1}</span>
                      <span className="text-[10px] italic">Open</span>
                    </div>
                  );
                }
                const isMe = bet.username.toLowerCase() === user.username.toLowerCase();
                const laneDef = RACE_LANES.find(l => l.name === bet.color);
                return (
                  <div
                    key={slotIdx}
                    className={`rounded-xl border px-2.5 py-1.5 flex items-center justify-between gap-1 ${
                      isMe ? 'bg-sky-950/60 border-sky-400/80' : 'bg-slate-900 border-slate-700'
                    }`}
                  >
                    <div className="min-w-0 flex items-center gap-1.5">
                      <span
                        className="w-3 h-3 rounded-full shrink-0 border border-white/60"
                        style={{ backgroundColor: laneDef?.bg || '#fff' }}
                      />
                      <div className="min-w-0">
                        <div className="font-display font-bold text-[11px] text-white truncate">
                          {bet.username} {isMe && '(You)'}
                        </div>
                        <div className="text-[10px] font-num text-sky-300 font-bold leading-none">
                          💎 {bet.betBlue} · {bet.color}
                        </div>
                      </div>
                    </div>
                    <span
                      className={`px-1.5 py-0.5 rounded text-[9px] font-black shrink-0 ${
                        bet.ready
                          ? 'bg-emerald-500 text-slate-950'
                          : 'bg-amber-400/20 text-amber-300 border border-amber-400/40'
                      }`}
                    >
                      {bet.ready ? 'READY' : 'WAIT'}
                    </span>
                  </div>
                );
              })}
            </div>

            {/* Player Controls */}
            {(() => {
              const myBet = ballRaceState?.bets.find(b => b.username.toLowerCase() === user.username.toLowerCase());
              if (raceIsRacing) {
                return (
                  <div className="py-1.5 rounded-xl bg-amber-500/15 border border-amber-400/40 text-xs font-bold text-amber-200">
                    {raceInCountdown
                      ? `Get ready! Balls launching (${countdownStep})...`
                      : `Live Sprint in progress (${raceSecondsLeft.toFixed(1)}s left) · Spectator Mode`}
                  </div>
                );
              }

              return (
                <div className="space-y-2">
                  {/* Colorful Ball Color Picker */}
                  <div className="grid grid-cols-4 gap-1.5">
                    {RACE_LANES.map(lane => {
                      const active = raceColor === lane.name;
                      return (
                        <button
                          key={lane.name}
                          disabled={raceBusy || readyBusy || leaveBusy || Boolean(myBet?.ready)}
                          onClick={() => setRaceColor(lane.name)}
                          className={`py-1.5 px-2 rounded-xl border-2 font-display text-xs font-bold cursor-pointer disabled:opacity-50 flex items-center justify-center gap-1.5 transition-transform ${
                            active
                              ? 'border-white bg-slate-800 text-white scale-[1.03] shadow-lg'
                              : 'border-slate-800 bg-slate-900/90 text-slate-300 hover:border-slate-600'
                          }`}
                          style={active ? { boxShadow: `0 0 12px ${lane.bg}66`, borderColor: lane.bg } : undefined}
                        >
                          <span
                            className="w-3.5 h-3.5 rounded-full border border-white/80 shrink-0"
                            style={{
                              background: `radial-gradient(circle at 30% 30%, #fff, ${lane.bg} 65%)`,
                            }}
                          />
                          <span>{lane.name}</span>
                        </button>
                      );
                    })}
                  </div>

                  {/* Stake Presets */}
                  <div className="flex flex-wrap items-center justify-center gap-1.5">
                    {[100, 250, 500, 1000].map(amt => (
                      <button
                        key={amt}
                        disabled={raceBusy || readyBusy || leaveBusy || Boolean(myBet?.ready)}
                        onClick={() => setRaceBet(amt)}
                        className={`px-2.5 py-1 rounded-lg font-num text-xs font-bold cursor-pointer disabled:opacity-50 ${
                          raceBet === amt ? 'bg-sky-400 text-slate-950' : 'bg-slate-800 text-slate-300'
                        }`}
                      >
                        {amt} 💎
                      </button>
                    ))}
                    <button
                      disabled={raceBusy || readyBusy || leaveBusy || Boolean(myBet?.ready)}
                      onClick={() => setRaceBet(Math.max(100, user.blue))}
                      className="px-2.5 py-1 rounded-lg font-display text-xs font-bold bg-amber-400 text-slate-950 cursor-pointer disabled:opacity-50"
                    >
                      MAX
                    </button>
                  </div>

                  {raceResult && <div className="text-xs font-bold text-emerald-300">{raceResult}</div>}

                  {/* Main Action Buttons */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <button
                      disabled={raceBusy || readyBusy || leaveBusy || Boolean(myBet?.ready) || user.blue < raceBet}
                      onClick={handleMiniRace}
                      className={`arcade-btn py-2 rounded-xl bg-gradient-to-b from-sky-400 to-blue-600 border-2 border-slate-950 font-display text-sm font-bold text-white cursor-pointer disabled:opacity-50 ${
                        myBet ? '' : 'sm:col-span-2'
                      }`}
                    >
                      {raceBusy
                        ? 'Placing...'
                        : myBet
                          ? `Update (${raceBet} 💎 ${raceColor})`
                          : `Join Race (${raceBet} 💎 on ${raceColor})`}
                    </button>

                    {myBet && (
                      <div className="grid grid-cols-2 gap-1.5">
                        <button
                          disabled={readyBusy || leaveBusy}
                          onClick={() => handleReadyToggle(!myBet.ready)}
                          className={`arcade-btn py-2 rounded-xl border-2 border-slate-950 font-display text-xs font-bold cursor-pointer disabled:opacity-50 ${
                            myBet.ready ? 'bg-amber-400 text-slate-950' : 'bg-emerald-500 text-slate-950'
                          }`}
                        >
                          {readyBusy ? '...' : myBet.ready ? 'Unready' : 'START RACE'}
                        </button>
                        <button
                          disabled={leaveBusy || readyBusy}
                          onClick={handleLeaveRace}
                          className="arcade-btn py-2 rounded-xl bg-rose-600 border-2 border-slate-950 font-display text-xs font-bold text-white cursor-pointer disabled:opacity-50"
                        >
                          {leaveBusy ? '...' : 'Leave'}
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              );
            })()}
          </div>
        )}
      </div>
    </div>
  );
}

// ================= COINFLIP TABLE HUD & HOW-IT-WORKS (matching image_a6fef7db.png) =================
interface CoinFlipHudProps {
  table: CoinFlipTableState;
  history: Array<'H' | 'T'>;
  mySocketId: string;
  user: UserProfile;
  lastFlipBanner: { result: 'heads' | 'tails'; winner: string } | null;
  spectating?: boolean;
  onStopSpectate?: () => void;
  onUpdateStake: (items: TradeItemRef[], gold: number, blue: number) => void;
  onAccept: () => void;
  onLeaveSeat: () => void;
}

export function CoinFlipTableHud({
  table,
  history,
  mySocketId,
  user,
  lastFlipBanner,
  spectating = false,
  onStopSpectate,
  onUpdateStake,
  onAccept,
  onLeaveSeat,
}: CoinFlipHudProps) {
  const [showHowItWorks, setShowHowItWorks] = useState(false);
  const [showPicker, setShowPicker] = useState(false);
  const [, setCatRev] = useState(0);
  useEffect(() => subscribeCatalog(() => setCatRev(v => v + 1)), []);

  const mySide =
    table.heads.socketId === mySocketId
      ? 'heads'
      : table.tails.socketId === mySocketId
        ? 'tails'
        : null;
  const isReadOnlySpectate = spectating || !mySide;
  const myOffer = mySide === 'heads' ? table.heads : table.tails;
  const ownItems = getUserOwnedTradeableItems(user);

  const [draftGold, setDraftGold] = useState(myOffer.gold);
  const [draftBlue, setDraftBlue] = useState(myOffer.blue);
  const [draftItems, setDraftItems] = useState<TradeItemRef[]>(myOffer.items);

  useEffect(() => {
    setDraftGold(myOffer.gold);
    setDraftBlue(myOffer.blue);
    setDraftItems(myOffer.items);
  }, [myOffer.gold, myOffer.blue, myOffer.items]);

  function togglePickItem(ref: TradeItemRef) {
    const exists = draftItems.some(i => i.kind === ref.kind && i.id === ref.id);
    if (exists) {
      setDraftItems(prev => prev.filter(i => !(i.kind === ref.kind && i.id === ref.id)));
    } else if (draftItems.length < 6) {
      setDraftItems(prev => [...prev, ref]);
    }
  }

  return (
    <>
      <div className="fixed bottom-16 left-1/2 -translate-x-1/2 z-30 w-[96vw] max-w-2xl rounded-2xl bg-slate-950/95 border-[3px] border-amber-400 p-3 text-white shadow-2xl space-y-2">
        {/* Top Ticker Row + How CoinFlip Works */}
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 overflow-x-auto">
            <span className="font-display text-xs font-bold text-amber-300 mr-1">
              {table.label} ·{' '}
              {isReadOnlySpectate
                ? 'SPECTATING (ADMIN)'
                : `You are ${mySide === 'heads' ? 'HEADS (Left)' : 'TAILS (Right)'}`}
            </span>
            {history.slice(0, 10).map((h, idx) => (
              <span
                key={idx}
                className={`w-5 h-5 rounded-full text-[10px] font-black flex items-center justify-center border border-slate-950 ${
                  h === 'H' ? 'bg-amber-400 text-slate-950' : 'bg-slate-300 text-slate-950'
                }`}
              >
                {h}
              </span>
            ))}
          </div>
          <button
            onClick={() => setShowHowItWorks(true)}
            className="px-2 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-600 text-[11px] font-bold flex items-center gap-1 cursor-pointer whitespace-nowrap"
          >
            <HelpCircle className="w-3.5 h-3.5 text-amber-300" />
            <span>How CoinFlip Works</span>
          </button>
        </div>

        {/* Flipping or Result Banner */}
        {table.flipping ? (
          <div className="py-3 rounded-xl bg-amber-500/20 border-2 border-amber-300 flex items-center justify-center gap-3">
            <div className="w-9 h-9 rounded-full bg-gradient-to-b from-yellow-300 to-amber-500 border-2 border-white flex items-center justify-center text-slate-950 font-black animate-spin">
              🪙
            </div>
            <span className="font-display text-lg font-bold text-amber-200 animate-pulse">
              Flipping the Coin... Winner takes all!
            </span>
          </div>
        ) : lastFlipBanner ? (
          <div className="py-2 px-3 rounded-xl bg-emerald-500/20 border border-emerald-400 text-center font-display text-sm font-bold text-emerald-200">
            🪙 Landed on <span className="uppercase text-amber-300">{lastFlipBanner.result}</span> ·{' '}
            <span className="text-white">{lastFlipBanner.winner}</span> took the pot!
          </div>
        ) : null}

        {/* Heads (Left) vs Tails (Right) Columns */}
        <div className="grid grid-cols-2 gap-2.5">
          {[
            { label: 'HEADS (Left Stool)', side: table.heads, isHeads: true },
            { label: 'TAILS (Right Stool)', side: table.tails, isHeads: false },
          ].map(col => (
            <div
              key={col.label}
              className={`rounded-xl p-2.5 border-2 ${
                col.side.accepted
                  ? 'bg-emerald-950/50 border-emerald-400'
                  : 'bg-slate-900 border-slate-700'
              }`}
            >
              <div className="flex items-center justify-between text-xs font-bold mb-1.5">
                <span className={col.isHeads ? 'text-amber-300' : 'text-sky-300'}>
                  {col.isHeads ? '🟡' : '⚪'} {col.label}
                </span>
                {col.side.accepted && (
                  <span className="text-[10px] px-1.5 py-0.5 rounded bg-emerald-500 text-slate-950 font-extrabold">
                    ACCEPTED
                  </span>
                )}
              </div>
              <div className="text-xs font-display font-bold text-white truncate">
                {col.side.username || 'Waiting for player...'}
              </div>
              <div className="text-[11px] font-num text-amber-200 mt-1">
                🪙 {col.side.gold} · 💎 {col.side.blue} · 📦 {col.side.items.length}/6 items
              </div>
              {col.side.items.length > 0 && (
                <div className="mt-1.5 flex flex-wrap gap-1.5">
                  {col.side.items.map(it => (
                    <ItemVisualTile key={`${it.kind}:${it.id}`} item={it} size="sm" />
                  ))}
                </div>
              )}
            </div>
          ))}
        </div>

        {/* My Controls (or Admin Spectate Read-Only Bar) */}
        {isReadOnlySpectate ? (
          <div className="flex items-center justify-between gap-2 pt-1">
            <span className="px-2.5 py-1 rounded-lg bg-sky-500/20 border border-sky-400 text-[11px] font-bold text-sky-200">
              Read-only Admin Spectate
            </span>
            <button
              onClick={() => (onStopSpectate ? onStopSpectate() : onLeaveSeat())}
              className="arcade-btn px-4 py-1.5 rounded-xl bg-rose-600 border-2 border-slate-950 text-white font-display text-sm font-bold cursor-pointer"
            >
              Stop Spectating
            </button>
          </div>
        ) : (
          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <div className="flex items-center gap-2">
              <button
                disabled={table.flipping}
                onClick={() => setShowPicker(true)}
                className="arcade-btn px-3 py-1.5 rounded-xl bg-sky-500 border-2 border-slate-950 text-white font-display text-xs font-bold flex items-center gap-1 cursor-pointer disabled:opacity-50"
              >
                <Coins className="w-3.5 h-3.5" />
                <span>Edit Stake ({myOffer.gold}🪙 {myOffer.blue}💎 {myOffer.items.length}📦)</span>
              </button>
            </div>

            <div className="flex items-center gap-2">
              <button
                disabled={table.flipping || !table.heads.username || !table.tails.username || myOffer.accepted}
                onClick={onAccept}
                className="arcade-btn px-4 py-1.5 rounded-xl bg-emerald-500 border-2 border-slate-950 text-slate-950 font-display text-sm font-bold flex items-center gap-1 cursor-pointer disabled:opacity-45"
              >
                <Check className="w-4 h-4 stroke-[3]" />
                <span>{myOffer.accepted ? 'ACCEPTED' : 'ACCEPT'}</span>
              </button>
              <button
                disabled={table.flipping}
                onClick={onLeaveSeat}
                className="arcade-btn px-4 py-1.5 rounded-xl bg-rose-600 border-2 border-slate-950 text-white font-display text-sm font-bold cursor-pointer disabled:opacity-45"
              >
                LEAVE
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Edit CoinFlip Stake Modal */}
      {showPicker && (
        <div className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-2xl bg-slate-900 border-[3px] border-amber-400 p-4 text-white space-y-3 shadow-2xl">
            <div className="flex items-center justify-between">
              <h4 className="font-display text-lg font-bold text-amber-300">Your CoinFlip Stake</h4>
              <button onClick={() => setShowPicker(false)} className="text-slate-400 hover:text-white cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-[11px] font-bold text-amber-300">Gold Coins (max {user.gold})</label>
                <input
                  type="number"
                  min={0}
                  max={user.gold}
                  value={draftGold}
                  onChange={e => setDraftGold(Math.max(0, Math.min(user.gold, Math.floor(Number(e.target.value) || 0))))}
                  className="w-full mt-1 px-2.5 py-1.5 rounded-lg bg-slate-800 border border-slate-700 font-num text-sm font-bold"
                />
              </div>
              <div>
                <label className="text-[11px] font-bold text-sky-300">Blue Coins (max {user.blue})</label>
                <input
                  type="number"
                  min={0}
                  max={user.blue}
                  value={draftBlue}
                  onChange={e => setDraftBlue(Math.max(0, Math.min(user.blue, Math.floor(Number(e.target.value) || 0))))}
                  className="w-full mt-1 px-2.5 py-1.5 rounded-lg bg-slate-800 border border-slate-700 font-num text-sm font-bold"
                />
              </div>
            </div>
            <div>
              <div className="text-[11px] font-bold text-slate-300 mb-1.5">
                Select up to 6 items from inventory ({draftItems.length}/6):
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 max-h-48 overflow-y-auto game-scroll p-1">
                {ownItems.map(it => {
                  const picked = draftItems.some(d => d.kind === it.kind && d.id === it.id);
                  return (
                    <button
                      key={`${it.kind}:${it.id}`}
                      onClick={() => togglePickItem(it)}
                      className={`relative p-1.5 rounded-xl border-2 flex flex-col items-center gap-1 cursor-pointer transition-all ${
                        picked
                          ? 'bg-amber-400/20 border-amber-300 ring-2 ring-amber-400'
                          : 'bg-slate-800 border-slate-700 hover:border-slate-500'
                      }`}
                    >
                      <ItemVisualTile item={it} size="md" />
                      <div className="text-[10px] font-bold text-white truncate max-w-full">
                        {it.name}
                      </div>
                      {picked && (
                        <span className="absolute top-1 right-1 w-4 h-4 rounded-full bg-amber-400 text-slate-950 text-[10px] font-black flex items-center justify-center">
                          ✓
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
            <button
              onClick={() => {
                onUpdateStake(draftItems, draftGold, draftBlue);
                setShowPicker(false);
              }}
              className="arcade-btn w-full py-2.5 rounded-xl bg-emerald-500 border-2 border-slate-950 text-slate-950 font-display text-base font-bold cursor-pointer"
            >
              Put Stake on Table
            </button>
          </div>
        </div>
      )}

      {/* HOW COINFLIP WORKS MODAL (matching image_a6fef7db.png) */}
      {showHowItWorks && (
        <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-2xl bg-slate-900 border-[3px] border-white p-5 text-white shadow-2xl space-y-3">
            <div className="flex items-center justify-between border-b border-slate-700 pb-2">
              <div className="flex items-center gap-2 font-display text-xl font-bold text-amber-300">
                <Sparkles className="w-5 h-5" />
                <span>HOW COINFLIP WORKS</span>
              </div>
              <button
                onClick={() => setShowHowItWorks(false)}
                className="w-7 h-7 rounded-full bg-red-600 flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <ol className="text-xs sm:text-sm text-slate-200 space-y-2 list-decimal pl-5">
              <li>
                <span className="font-bold text-amber-300">HEADS</span> is the left stool and{' '}
                <span className="font-bold text-sky-300">TAILS</span> is the right stool at every CoinFlip table.
              </li>
              <li>
                Both players place up to <span className="font-bold">6 items and/or Coins</span> on the table.
              </li>
              <li>
                When both players are happy with the stakes, both press <span className="font-bold text-emerald-400">ACCEPT</span>.
              </li>
              <li>
                If either side modifies the stake, acceptance resets. Once both accept, the coin flips 50/50 and the{' '}
                <span className="font-bold text-amber-300">winner takes everything</span>!
              </li>
            </ol>
            <button
              onClick={() => setShowHowItWorks(false)}
              className="arcade-btn w-full py-2 rounded-xl bg-emerald-500 border-2 border-slate-950 text-slate-950 font-display text-sm font-bold cursor-pointer"
            >
              Got it!
            </button>
          </div>
        </div>
      )}
    </>
  );
}
