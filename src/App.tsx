import { useCallback, useEffect, useRef, useState } from 'react';
import { Dices, ShieldAlert, Swords, X } from 'lucide-react';
import { io, type Socket } from 'socket.io-client';
import { AdminPanel } from './components/AdminPanel';
import { AuthScreen } from './components/AuthScreen';
import { BiddingRoomView } from './components/BiddingRoomView';
import { SkinThumb } from './components/CharacterPreview';
import { ChallengeInboxToast } from './components/ChallengeInboxToast';
import { ChallengePlayerModal } from './components/ChallengePlayerModal';
import { DailyLuckySpinModal } from './components/DailyLuckySpinModal';
import { DailyQuestsModal } from './components/DailyQuestsModal';
import { DevLiveMonitorDock } from './components/DevLiveMonitorDock';
import { FeatureModals } from './components/FeatureModals';
import { FriendsModal } from './components/FriendsModal';
import { GameCanvas } from './components/GameCanvas';
import { GiveawayChallengeModal } from './components/GiveawayChallengeModal';
import { GlobalLeaderboardModal } from './components/GlobalLeaderboardModal';
import { CareerStatsModal } from './components/CareerStatsModal';
import { InventoryScreen } from './components/InventoryScreen';
import { LevelBrowser } from './components/LevelBrowser';
import { LevelEditor } from './components/LevelEditor';
import { MainMenu, type ActiveModal } from './components/MainMenu';
import { MarketplaceView } from './components/MarketplaceView';
import { MiniGamesRoom } from './components/MiniGamesRoom';
import { MultiplayerModal } from './components/MultiplayerModal';
import { OpenWorld } from './components/OpenWorld';
import { PrankOverlay } from './components/PrankOverlay';
import { PreloaderScreen } from './components/PreloaderScreen';
import { ProfileModal } from './components/ProfileModal';
import { LandscapePromptBanner, OfflineIndicator } from './components/PWAControls';
import { RunCrewsModal } from './components/RunCrewsModal';
import { ShopModal } from './components/ShopModal';
import { SingleplayerModal } from './components/SingleplayerModal';
import { TradeModal } from './components/TradeModal';
import { TradeReputationPromptModal } from './components/TradeReputationPromptModal';
import { ACHIEVEMENTS, applyCatalogState, subscribeCatalog } from './data/catalog';
import { useDeviceLayout } from './hooks/useDeviceLayout';
import {
  hasAnyCommandPermission,
  isStaffRank,
  type ActiveTradeSession,
  type CatalogSyncPayload,
  type CustomLevelData,
  type FriendRequestEntry,
  type FriendStatusEntry,
  type GiveawayChallengePayload,
  type MarketplaceSectorId,
  type MiniGameInvitePayload,
  type MiniGameKind,
  type OpenWorldRoomId,
  type PrankHitPayload,
  type PrivateRaceInvitePayload,
  type RaceLobbyId,
  type TradeItemRef,
  type TradeReputationPromptPayload,
  type UserProfile,
  type WagerChallenge,
} from './types/game';
import { apiFetch, SERVER_BASE } from './utils/api';
import { sound } from './utils/sound';

type ScreenView =
  | 'auth'
  | 'menu'
  | 'world'
  | 'marketplace'
  | 'bidding'
  | 'minigames'
  | 'inventory'
  | 'single'
  | 'multi'
  | 'admin'
  | 'browser'
  | 'editor';

export default function App() {
  useDeviceLayout();
  const [token, setToken] = useState<string | null>(() => {
    try {
      return sessionStorage.getItem('ballrun_token');
    } catch {
      return null;
    }
  });
  const [user, setUser] = useState<UserProfile | null>(null);
  const [screen, setScreen] = useState<ScreenView>('auth');
  const [activeModal, setActiveModal] = useState<ActiveModal>(null);
  const [showSingleChooser, setShowSingleChooser] = useState(false);
  const [showMultiChooser, setShowMultiChooser] = useState(false);
  const [, setCatalogRev] = useState(0);

  const [worldRoomId, setWorldRoomId] = useState<OpenWorldRoomId>('marketroom-a');
  const [marketSectorId, setMarketSectorId] = useState<MarketplaceSectorId>('sector-a');
  const [miniGameKind, setMiniGameKind] = useState<MiniGameKind>('coinflip');
  const [raceLobbyId, setRaceLobbyId] = useState<RaceLobbyId>('fast-lane');
  const [openWagerOnJoin, setOpenWagerOnJoin] = useState(false);

  // Custom levels state (Browser + Level Editor test/verify flow)
  const [activeCustomLevel, setActiveCustomLevel] = useState<CustomLevelData | undefined>(undefined);
  const [verifyMode, setVerifyMode] = useState(false);
  const [returnScreen, setReturnScreen] = useState<'menu' | 'browser' | 'editor'>('menu');
  const [editorSlot, setEditorSlot] = useState(1);
  const [verifiedOverride, setVerifiedOverride] = useState<CustomLevelData | null>(null);

  const [socket, setSocket] = useState<Socket | null>(null);
  const [onlineCount, setOnlineCount] = useState(1);
  const [onlineFriendsCount, setOnlineFriendsCount] = useState(0);
  const [pendingFriendRequests, setPendingFriendRequests] = useState(0);
  const [unreadNavCount, setUnreadNavCount] = useState(0);
  const [toast, setToast] = useState('');
  const [announcement, setAnnouncement] = useState('');
  const [spamMuteAlert, setSpamMuteAlert] = useState<{ message: string; durationSec: number } | null>(null);
  const [preloaderDone, setPreloaderDone] = useState(false);
  const [quickClaimingQuests, setQuickClaimingQuests] = useState(false);
  const [challenges, setChallenges] = useState<{
    incoming: WagerChallenge[];
    outgoing: WagerChallenge[];
    history: WagerChallenge[];
  }>({ incoming: [], outgoing: [], history: [] });
  const [activeChallenge, setActiveChallenge] = useState<WagerChallenge | null>(null);
  const [challengeModalStats, setChallengeModalStats] = useState<{ score: number; boxjumps: number } | null>(null);
  const [onlinePlayerNames, setOnlinePlayerNames] = useState<string[]>([]);
  const [linkChallengePrompt, setLinkChallengePrompt] = useState<WagerChallenge | null>(null);
  const [beatPrompt, setBeatPrompt] = useState<{ score: number; from: string } | null>(null);
  const pendingChallengeCodeRef = useRef<string | null>(null);
  // Strictly in-memory Admin Studio session (never persisted in localStorage/sessionStorage), expires after 10 min inactivity
  const [adminSession, setAdminSession] = useState<{
    token: string;
    actor: string;
    lastActivity: number;
  } | null>(null);

  useEffect(() => {
    if (!adminSession) return;
    const id = window.setInterval(() => {
      setAdminSession(prev => {
        if (!prev) return null;
        if (Date.now() - prev.lastActivity > 10 * 60 * 1000) {
          return null;
        }
        return prev;
      });
    }, 15000);
    return () => window.clearInterval(id);
  }, [Boolean(adminSession)]);

  const showToast = useCallback((text: string) => {
    setToast(text);
    window.setTimeout(() => setToast(prev => (prev === text ? '' : prev)), 3200);
  }, []);

  // Global P2P Trade & Private Race / Mini-Game Invite state
  const [incomingTrade, setIncomingTrade] = useState<{
    tradeId: string;
    fromUsername: string;
    fromSkin: string;
  } | null>(null);
  const [activeTrade, setActiveTrade] = useState<ActiveTradeSession | null>(null);
  const [incomingRaceInvite, setIncomingRaceInvite] = useState<PrivateRaceInvitePayload | null>(null);
  const [incomingMiniInvite, setIncomingMiniInvite] = useState<MiniGameInvitePayload | null>(null);
  const [pendingRaceInvite, setPendingRaceInvite] = useState<{ targetUsername: string; roomId: RaceLobbyId } | null>(null);
  const [pendingMiniInvite, setPendingMiniInvite] = useState<{ targetUsername: string; gameKind: MiniGameKind; inviteId?: string } | null>(null);

  const screenRef = useRef(screen);
  useEffect(() => {
    screenRef.current = screen;
    if (screen === 'single' || screen === 'multi') {
      setIncomingRaceInvite(null);
      setIncomingMiniInvite(null);
    }
    if (socket?.connected) {
      socket.emit('player:activity', { screen });
    }
  }, [screen, socket]);

  const userGoldBlueRef = useRef<{ gold: number; blue: number }>({ gold: 0, blue: 0 });
  userGoldBlueRef.current = { gold: user?.gold ?? 0, blue: user?.blue ?? 0 };

  // Room-scoped /gc-item challenge modal & post-trade Trust/Scam prompt modal
  const [activeGiveaway, setActiveGiveaway] = useState<GiveawayChallengePayload | null>(null);
  const [giveawayError, setGiveawayError] = useState('');
  const [giveawaySubmitting, setGiveawaySubmitting] = useState(false);

  const [activeRepPrompt, setActiveRepPrompt] = useState<TradeReputationPromptPayload | null>(null);
  const [repSubmitting, setRepSubmitting] = useState(false);
  const [repError, setRepError] = useState('');
  const [activePrank, setActivePrank] = useState<PrankHitPayload | null>(null);
  const [theme, setTheme] = useState<'dark' | 'normal'>(() => {
    try {
      return window.localStorage.getItem('ballrun_theme') === 'normal' ? 'normal' : 'dark';
    } catch {
      return 'dark';
    }
  });

  useEffect(() => {
    try {
      document.documentElement.classList.toggle('theme-normal', theme === 'normal');
      window.localStorage.setItem('ballrun_theme', theme);
    } catch {
      // ignore storage errors
    }
  }, [theme]);

  const friendBadgeTimerRef = useRef<number | null>(null);
  const lastFriendFetchAtRef = useRef(0);

  const refreshFriendBadges = useCallback(async (tok: string, immediate = false) => {
    if (!tok) return;
    const now = Date.now();
    const elapsed = now - lastFriendFetchAtRef.current;

    const execute = async () => {
      lastFriendFetchAtRef.current = Date.now();
      try {
        const res = await apiFetch<{ friends: FriendStatusEntry[]; requests: FriendRequestEntry[] }>('/api/friends', {
          token: tok,
        });
        const nextOnline = (res?.friends || []).filter(f => f.online).length;
        const nextPending = (res?.requests || []).length;
        setOnlineFriendsCount(prev => (prev === nextOnline ? prev : nextOnline));
        setPendingFriendRequests(prev => (prev === nextPending ? prev : nextPending));
      } catch {
        // ignore
      }
    };

    if (immediate || elapsed >= 2500) {
      if (friendBadgeTimerRef.current) {
        window.clearTimeout(friendBadgeTimerRef.current);
        friendBadgeTimerRef.current = null;
      }
      await execute();
      return;
    }

    if (!friendBadgeTimerRef.current) {
      friendBadgeTimerRef.current = window.setTimeout(() => {
        friendBadgeTimerRef.current = null;
        void execute();
      }, 2500 - elapsed);
    }
  }, []);

  // Sync dynamic catalog & restore per-tab session on mount
  useEffect(() => {
    const unsub = subscribeCatalog(() => setCatalogRev(v => v + 1));
    apiFetch<Partial<CatalogSyncPayload>>('/api/catalog')
      .then(cat => applyCatalogState(cat))
      .catch(() => {});

    let savedTok: string | null = null;
    try {
      savedTok = sessionStorage.getItem('ballrun_token');
    } catch {
      savedTok = null;
    }
    if (savedTok) {
      apiFetch<{ user: UserProfile }>('/api/me', { token: savedTok })
        .then(res => {
          if (res?.user) {
            setToken(savedTok);
            setUser(res.user);
            setScreen(prev => (prev === 'auth' ? 'menu' : prev));
          }
        })
        .catch(() => {
          try {
            sessionStorage.removeItem('ballrun_token');
          } catch {
            // ignore
          }
          setToken(null);
        });
    }
    return unsub;
  }, []);

  // Track active screen for Daily Game Analytics (countVisit: false so only auth/connect increments daily visit count)
  useEffect(() => {
    if (!token || !user || screen === 'auth') return;
    apiFetch('/api/analytics/visit', {
      method: 'POST',
      token,
      body: { screen, countVisit: false },
    }).catch(() => {});
  }, [screen, token, user?.username]);

  const showToastRef = useRef(showToast);
  showToastRef.current = showToast;
  const refreshFriendBadgesRef = useRef(refreshFriendBadges);
  refreshFriendBadgesRef.current = refreshFriendBadges;
  const userRef = useRef(user);
  userRef.current = user;
  const trackedAchievementsRef = useRef<{ username: string; ids: Set<string> } | null>(null);

  useEffect(() => {
    if (!user) {
      trackedAchievementsRef.current = null;
      return;
    }
    const currentIds = new Set(user.achievements || []);
    if (!trackedAchievementsRef.current || trackedAchievementsRef.current.username !== user.username) {
      trackedAchievementsRef.current = { username: user.username, ids: currentIds };
      return;
    }
    const newlyUnlocked = [...currentIds].filter(id => !trackedAchievementsRef.current!.ids.has(id));
    trackedAchievementsRef.current = { username: user.username, ids: currentIds };
    if (newlyUnlocked.length > 0) {
      const firstDef = ACHIEVEMENTS.find(a => a.id === newlyUnlocked[0]);
      sound.victory();
      showToastRef.current(
        firstDef
          ? `🏆 Achievement Unlocked: ${firstDef.name} (+${firstDef.rewardGold} 🪙)!`
          : `🏆 ${newlyUnlocked.length} Achievement Badge(s) Unlocked!`,
      );
    }
  }, [user]);

  // Dismiss room-scoped giveaway modal whenever player switches room or leaves room screen
  useEffect(() => {
    const activeRoomKey =
      screen === 'world'
        ? `world:${worldRoomId}`
        : screen === 'marketplace'
          ? `market:${marketSectorId}`
          : screen === 'multi'
            ? `race:${raceLobbyId}`
            : screen === 'minigames'
              ? `minigame:room:${miniGameKind}`
              : 'menu';
    setActiveGiveaway(prev => {
      if (!prev) return null;
      if (prev.roomKey === 'global') return prev;
      return prev.roomKey === activeRoomKey ? prev : null;
    });
    setGiveawayError('');
    setGiveawaySubmitting(false);
  }, [screen, worldRoomId, marketSectorId, raceLobbyId, miniGameKind]);

  // Verify returned Stripe Checkout session after external redirect
  useEffect(() => {
    if (!token || !user || typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    const stripeSessionId = params.get('stripe_session_id');
    const stripeCancelled = params.get('stripe_cancelled');
    const crewBoostSessionId = params.get('crew_boost_session_id');
    const crewBoostCancelled = params.get('crew_boost_cancelled');
    const prankSessionId = params.get('prank_session_id');
    const prankCancelled = params.get('prank_cancelled');
    if (!stripeSessionId && !stripeCancelled && !crewBoostSessionId && !crewBoostCancelled && !prankSessionId && !prankCancelled) return;
    window.history.replaceState({}, document.title, window.location.pathname);
    if (stripeCancelled || crewBoostCancelled || prankCancelled) {
      showToast('Stripe checkout was cancelled.');
      return;
    }
    if (prankSessionId) {
      apiFetch<{ prank?: { effectName?: string; targetUsername?: string } }>(
        '/api/prank/verify-stripe',
        {
          method: 'POST',
          token,
          body: { sessionId: prankSessionId },
        },
      )
        .then(res => {
          sound.victory();
          showToast(
            `🎭 Prank sent to ${res.prank?.targetUsername || 'player'}: ${res.prank?.effectName || 'Surprise'}!`,
          );
        })
        .catch(err => {
          showToast(err instanceof Error ? err.message : 'Unable to verify prank payment.');
        });
      return;
    }
    if (crewBoostSessionId) {
      apiFetch<{ crew: { name: string; tag: string }; amount?: number }>(
        '/api/crews/boost/verify-stripe',
        {
          method: 'POST',
          token,
          body: { sessionId: crewBoostSessionId },
        },
      )
        .then(res => {
          sound.victory();
          showToast(
            `⚡ Crew Boost confirmed (+${res.amount || 1}) for [${res.crew?.tag || 'CREW'}] ${res.crew?.name || ''}!`,
          );
        })
        .catch(err => {
          showToast(err instanceof Error ? err.message : 'Unable to verify Crew Boost payment.');
        });
      return;
    }
    if (stripeSessionId) {
      apiFetch<{ success: boolean; user: UserProfile; item?: { name?: string } }>(
        '/api/prem/stripe/verify-session',
        {
          method: 'POST',
          token,
          body: { sessionId: stripeSessionId },
        },
      )
        .then(res => {
          if (res.user) {
            setUser(res.user);
            sound.victory();
            showToast(`Stripe purchase confirmed! Unlocked "${res.item?.name || 'Prem Bundle'}".`);
          }
        })
        .catch(err => {
          showToast(err instanceof Error ? err.message : 'Unable to verify Stripe payment.');
        });
    }
  }, [token, Boolean(user), showToast]);

  useEffect(() => {
    if (!token) {
      if (friendBadgeTimerRef.current) {
        window.clearTimeout(friendBadgeTimerRef.current);
        friendBadgeTimerRef.current = null;
      }
      setSocket(prev => {
        if (prev) {
          prev.removeAllListeners();
          prev.disconnect();
        }
        return null;
      });
      return;
    }

    let disposed = false;
    const s = io(SERVER_BASE || undefined, {
      transports: ['websocket', 'polling'],
      reconnectionDelay: 600,
      reconnectionDelayMax: 4000,
    });

    s.on('connect', () => {
      if (disposed) return;
      s.emit('auth', token);
      s.emit('player:activity', { screen: screenRef.current });
      void refreshFriendBadgesRef.current(token, true);
    });
    s.on('catalog:sync', (data: Partial<CatalogSyncPayload>) => {
      applyCatalogState(data);
    });
    s.on('system:force_reload', () => {
      showToastRef.current('Admin updated assets — reloading game...');
      window.setTimeout(() => {
        window.location.reload();
      }, 350);
    });
    s.on('online', (data: { count: number }) => {
      const nextCount = Math.max(1, data?.count || 1);
      setOnlineCount(prev => (prev === nextCount ? prev : nextCount));
    });
    s.on('friends:updated', () => {
      void refreshFriendBadgesRef.current(token, false);
    });
    s.on('friends:gift_received', (d: { fromUsername?: string; gold?: number }) => {
      sound.coin(false);
      showToastRef.current(
        `🧺 ${d?.fromUsername || 'A friend'} sent you a free Coin Basket (+${d?.gold || 50} 🪙)!`,
      );
    });
    s.on('weekly:reset', (cycle: { cycleId?: number }) => {
      sound.victory();
      showToastRef.current(
        `🏆 Weekly Cycle #${cycle?.cycleId || ''} started! Top 10 & Crew War prizes awarded!`,
      );
    });
    s.on('crew:join_request', (d: { crewTag?: string; crewName?: string; requesterUsername?: string }) => {
      sound.challengeAlert();
      showToastRef.current(
        `🛡️ ${d?.requesterUsername || 'A player'} requested to join [${d?.crewTag || 'CREW'}] ${d?.crewName || ''}! Open Run Crews to review.`,
      );
    });
    s.on('crew:request_result', (d: { approved?: boolean; promotedLeader?: boolean; crewTag?: string; crewName?: string }) => {
      if (d?.promotedLeader) {
        sound.victory();
        showToastRef.current(`👑 You are now the Leader of [${d?.crewTag || ''}] ${d?.crewName || 'your crew'}!`);
      } else if (d?.approved) {
        sound.victory();
        showToastRef.current(`🛡️ Your request to join [${d?.crewTag || ''}] ${d?.crewName || 'the crew'} was accepted!`);
      } else {
        showToastRef.current(`Your request to join [${d?.crewTag || ''}] ${d?.crewName || 'the crew'} was declined.`);
      }
    });
    s.on('crew:invite_incoming', (d: { crewTag?: string; crewName?: string; fromUsername?: string }) => {
      sound.powerup();
      showToastRef.current(
        `✉️ Crew Invite from [${d?.crewTag || ''}] ${d?.crewName || 'Crew'} (by ${d?.fromUsername || 'staff'}) — open Run Crews to respond!`,
      );
    });
    s.on('crew:boosted', (d: { boostedBy?: string; crewTag?: string; crewName?: string; amount?: number }) => {
      sound.coin(false);
      showToastRef.current(
        `⚡ ${d?.boostedBy || 'A player'} boosted [${d?.crewTag || ''}] ${d?.crewName || 'Crew'} (+${d?.amount || 1})!`,
      );
    });
    s.on('user:sync', (updated: UserProfile) => {
      setUser(updated);
    });
    s.on('playtime:reward', (d: { gold?: number; message?: string }) => {
      sound.buy();
      showToastRef.current(d?.message || `+${d?.gold || 20} Gold · 10-Minute Loyalty Reward!`);
    });
    s.on('system:announcement', (d: { text: string }) => {
      setAnnouncement(d.text);
      window.setTimeout(() => setAnnouncement(prev => (prev === d.text ? '' : prev)), 7000);
    });
    s.on('chat:spam_alert', (d: { message: string; durationSec: number }) => {
      sound.crash();
      setSpamMuteAlert({
        message: d?.message || 'Spamming is not allowed! You have been muted for 5 minutes.',
        durationSec: d?.durationSec || 300,
      });
    });
    s.on('room:locked_kick', (d: { roomId?: string }) => {
      setScreen('menu');
      showToastRef.current(`${d?.roomId || 'Room'} was locked or restricted by an Administrator.`);
    });
    s.on('system:kicked', (d: { reason: string }) => {
      try {
        sessionStorage.removeItem('ballrun_token');
      } catch {
        // ignore
      }
      setToken(null);
      setUser(null);
      setActiveTrade(null);
      setIncomingTrade(null);
      setIncomingRaceInvite(null);
      setIncomingMiniInvite(null);
      setPendingRaceInvite(null);
      setPendingMiniInvite(null);
      setScreen('auth');
      showToastRef.current(d.reason || 'Disconnected by administrator');
    });

    // Private race & mini-game invite lifecycle listeners
    s.on('race:private_created', (d: { roomId: RaceLobbyId }) => {
      setActiveModal(null);
      setShowSingleChooser(false);
      setShowMultiChooser(false);
      setOpenWagerOnJoin(false);
      setRaceLobbyId(d.roomId);
      setScreen('multi');
      showToastRef.current('Entered Private Race Lobby!');
    });
    s.on('race:invite_incoming', (inv: PrivateRaceInvitePayload) => {
      if (screenRef.current === 'single' || screenRef.current === 'multi') return;
      sound.powerup();
      setIncomingRaceInvite(inv);
      setUnreadNavCount(c => c + 1);
    });
    s.on('race:bot_joined', (d: { botUsername?: string; byUsername?: string; count?: number }) => {
      const name = d?.botUsername || d?.byUsername || 'Bot';
      sound.coin();
      showToastRef.current(`🤖 ${name} joined the race lobby${d?.count ? ` (${d.count}/4)` : ''}!`);
    });
    s.on('race:invite_sent', (d: { targetUsername: string; roomId?: RaceLobbyId }) => {
      if (d?.roomId) setPendingRaceInvite({ targetUsername: d.targetUsername, roomId: d.roomId });
      showToastRef.current(`1v1 Race invite sent to ${d.targetUsername} — waiting for response...`);
    });
    s.on('race:invite_accepted', (d: { byUsername: string; roomId: RaceLobbyId }) => {
      setPendingRaceInvite(null);
      setIncomingRaceInvite(null);
      setActiveModal(null);
      setShowSingleChooser(false);
      setShowMultiChooser(false);
      setOpenWagerOnJoin(false);
      setRaceLobbyId(d.roomId);
      setScreen('multi');
      sound.victory();
      showToastRef.current(`⚔️ Entering 1v1 Private Race Lobby with ${d.byUsername}!`);
    });
    s.on('race:invite_declined', (d: { byUsername: string }) => {
      setPendingRaceInvite(null);
      sound.errorBuzz();
      showToastRef.current(`❌ ${d.byUsername} declined your 1v1 Race invite.`);
    });
    s.on('race:invite_cancelled', (d: { byUsername?: string }) => {
      setIncomingRaceInvite(null);
      if (d?.byUsername) showToastRef.current(`${d.byUsername} cancelled the 1v1 Race invite.`);
    });
    s.on('minigame:invite_incoming', (inv: MiniGameInvitePayload) => {
      if (screenRef.current === 'single' || screenRef.current === 'multi') return;
      sound.powerup();
      setIncomingMiniInvite(inv);
      setUnreadNavCount(c => c + 1);
    });
    s.on('minigame:invite_sent', (d: { targetUsername: string; gameKind: MiniGameKind; inviteId?: string }) => {
      setPendingMiniInvite({ targetUsername: d.targetUsername, gameKind: d.gameKind, inviteId: d.inviteId });
      showToastRef.current(`${d.gameKind.toUpperCase()} challenge sent to ${d.targetUsername} — waiting...`);
    });
    s.on('minigame:invite_accepted', (d: { byUsername: string; gameKind: MiniGameKind; tableId?: string }) => {
      setPendingMiniInvite(null);
      setActiveModal(null);
      setShowSingleChooser(false);
      setShowMultiChooser(false);
      setMiniGameKind(d.gameKind);
      setScreen('minigames');
      sound.victory();
      showToastRef.current(`🎲 ${d.byUsername} accepted your ${d.gameKind} challenge!`);
      if (d.tableId) {
        window.setTimeout(() => {
          s.emit('minigame:join_table', { tableId: d.tableId });
        }, 200);
      }
    });
    s.on('minigame:invite_declined', (d: { byUsername: string; gameKind: MiniGameKind }) => {
      setPendingMiniInvite(null);
      sound.errorBuzz();
      showToastRef.current(`❌ ${d.byUsername} declined your ${d.gameKind} challenge.`);
    });
    s.on('minigame:invite_cancelled', (d: { byUsername?: string }) => {
      setIncomingMiniInvite(null);
      if (d?.byUsername) showToastRef.current(`${d.byUsername} cancelled the challenge.`);
    });

    // Trade lifecycle listeners
    s.on('trade:incoming', (inv: { tradeId: string; fromUsername: string; fromSkin: string }) => {
      sound.powerup();
      setIncomingTrade(inv);
      setUnreadNavCount(c => c + 1);
    });
    s.on('trade:sent', (d: { toUsername: string }) => {
      showToastRef.current(`Trade request sent to ${d.toUsername}...`);
    });
    s.on('trade:state', (session: ActiveTradeSession) => {
      setIncomingTrade(null);
      setActiveTrade(session);
    });
    s.on('trade:completed', (d: { withUsername: string }) => {
      sound.tradeComplete();
      setActiveTrade(null);
      setIncomingTrade(null);
      showToastRef.current(`Trade completed with ${d.withUsername}!`);
    });
    s.on('trade:closed', (d: { reason: string }) => {
      setActiveTrade(null);
      setIncomingTrade(null);
      showToastRef.current(d.reason || 'Trade closed');
    });
    s.on('trade:error', (d: { message: string }) => {
      showToastRef.current(d.message || 'Trade error');
    });

    // Room-scoped /gc giveaway challenge & post-trade reputation review prompts
    s.on('giveaway:challenge', (payload: GiveawayChallengePayload) => {
      sound.challengeAlert();
      setGiveawayError('');
      setGiveawaySubmitting(false);
      setActiveGiveaway(payload);
    });
    s.on('giveaway:alert_sound', () => {
      sound.challengeAlert();
    });
    s.on('prank:hit', (payload: PrankHitPayload) => {
      sound.prankHit();
      setActivePrank(payload);
    });
    s.on('giveaway:wrong', (d: { challengeId?: string; message?: string }) => {
      sound.errorBuzz();
      setGiveawaySubmitting(false);
      setGiveawayError(d?.message || 'Incorrect answer — try again!');
    });
    s.on(
      'giveaway:closed',
      (d: { challengeId?: string; winnerUsername?: string; itemName?: string; expired?: boolean }) => {
        setGiveawaySubmitting(false);
        setGiveawayError('');
        setActiveGiveaway(prev => (!prev || !d?.challengeId || prev.id === d.challengeId ? null : prev));
        if (!d?.expired && d?.winnerUsername) {
          const isMe = d.winnerUsername.toLowerCase() === (userRef.current?.username || '').toLowerCase();
          if (isMe) {
            sound.victory();
            showToastRef.current(`🎉 You solved it first and won "${d.itemName || 'Reward'}"!`);
          } else {
            showToastRef.current(`🎁 ${d.winnerUsername} solved the challenge & won "${d.itemName || 'Reward'}"!`);
          }
        }
      },
    );
    s.on('trade:reputation_prompt', (payload: TradeReputationPromptPayload) => {
      sound.challengeAlert();
      setRepError('');
      setRepSubmitting(false);
      setActiveRepPrompt(payload);
    });
    s.on('challenge:received', (d: { challenge?: WagerChallenge }) => {
      sound.challengeAlert();
      if (d?.challenge) {
        showToastRef.current(
          `⚔️ ${d.challenge.creatorUsername} challenged you for ${d.challenge.itemName}!`,
        );
      }
      void refreshChallengesRef.current();
    });
    s.on('challenge:updated', () => {
      void refreshChallengesRef.current();
    });
    s.on('challenge:resolved', (d: { challenge?: WagerChallenge; won?: boolean }) => {
      if (d?.challenge) {
        showToastRef.current(
          d.won
            ? `⚔️ ${d.challenge.opponentUsername} beat your challenge and won ${d.challenge.itemName}!`
            : `🛡️ ${d.challenge.opponentUsername} missed your target — ${d.challenge.itemName} returned!`,
        );
      }
      void refreshChallengesRef.current();
    });
    s.on('player:toast', (d: { message?: string; from?: string }) => {
      if (d?.message) {
        sound.challengeAlert();
        showToastRef.current(d.from ? `[STAFF ${d.from}] ${d.message}` : d.message);
      }
    });
    s.on('player:frozen', (d: { frozenUntil?: number }) => {
      setUser(prev => (prev ? { ...prev, frozenUntil: d?.frozenUntil || 0 } : prev));
      if (d?.frozenUntil && d.frozenUntil > Date.now()) {
        showToastRef.current('Your session was temporarily frozen by staff.');
      } else {
        showToastRef.current('Your session has been unfrozen.');
      }
    });
    s.on('player:session_reset', () => {
      setActiveChallenge(null);
      setScreen('menu');
      showToastRef.current('Staff reset your session to the Main Menu.');
    });

    setSocket(s);

    return () => {
      disposed = true;
      if (friendBadgeTimerRef.current) {
        window.clearTimeout(friendBadgeTimerRef.current);
        friendBadgeTimerRef.current = null;
      }
      s.removeAllListeners();
      s.disconnect();
    };
  }, [token]);

  const refreshChallenges = useCallback(async () => {
    if (!token) return;
    try {
      const res = await apiFetch<{
        incoming: WagerChallenge[];
        outgoing: WagerChallenge[];
        history: WagerChallenge[];
      }>('/api/challenges', { token });
      setChallenges({
        incoming: res.incoming || [],
        outgoing: res.outgoing || [],
        history: res.history || [],
      });
    } catch {
      // ignore
    }
  }, [token]);

  const refreshChallengesRef = useRef(refreshChallenges);
  refreshChallengesRef.current = refreshChallenges;

  // Load challenges & online friend names when authenticated
  useEffect(() => {
    if (!token || !user) return;
    void refreshChallenges();
    apiFetch<{ friends?: FriendStatusEntry[] }>('/api/friends', { token })
      .then(res => {
        const online = (res.friends || []).filter(f => f.online).map(f => f.username);
        setOnlinePlayerNames(online);
      })
      .catch(() => undefined);
  }, [token, user?.username, refreshChallenges]);

  // Parse shareable URL query params (?challenge=<code>, ?beat=<score>&from=<user>, ?ref=<code>)
  useEffect(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      const chCode = params.get('challenge');
      const beatScore = params.get('beat');
      const beatFrom = params.get('from');
      if (chCode) {
        pendingChallengeCodeRef.current = chCode.trim().toUpperCase();
        apiFetch<{ challenge?: WagerChallenge }>(`/api/challenges/by-code/${encodeURIComponent(chCode.trim())}`)
          .then(res => {
            if (res?.challenge) setLinkChallengePrompt(res.challenge);
          })
          .catch(() => undefined);
      }
      if (beatScore && Number(beatScore) > 0) {
        setBeatPrompt({ score: Math.floor(Number(beatScore)), from: (beatFrom || 'a player').slice(0, 32) });
      }
    } catch {
      // ignore
    }
  }, []);

  // Periodic RTT ping measurement so Dev Live Monitor shows live latency
  useEffect(() => {
    if (!socket) return;
    const ping = () => {
      const t0 = performance.now();
      socket.emit('player:ping', Date.now(), () => {
        const rtt = Math.max(1, Math.round(performance.now() - t0));
        socket.emit('player:activity', { screen: screenRef.current, pingMs: rtt });
      });
    };
    const id = window.setInterval(ping, 10_000);
    return () => window.clearInterval(id);
  }, [socket]);

  const handleQuickClaimQuests = useCallback(async () => {
    if (!token || !user || quickClaimingQuests) return;
    const claimable = (user.dailyQuests?.quests || []).filter(q => !q.claimed && q.progress >= q.target);
    if (!claimable.length) return;
    setQuickClaimingQuests(true);
    let latestUser: UserProfile = user;
    let claimedCount = 0;
    try {
      for (const q of claimable) {
        try {
          const res = await apiFetch<{ user: UserProfile }>('/api/quests/claim', {
            method: 'POST',
            token,
            body: { questId: q.id },
          });
          if (res?.user) {
            latestUser = res.user;
            claimedCount += 1;
          }
        } catch {
          // continue claiming remaining
        }
      }
      setUser(latestUser);
      if (claimedCount > 0) {
        sound.victory();
        showToast(`Claimed ${claimedCount} daily quest reward${claimedCount === 1 ? '' : 's'}!`);
      }
    } finally {
      setQuickClaimingQuests(false);
    }
  }, [token, user, quickClaimingQuests]);

  // Marketplace 1-minute heartbeat for Daily Quest ("Spend 5 minutes in Marketplace")
  useEffect(() => {
    if (!token || screen !== 'marketplace') return;
    const id = window.setInterval(() => {
      apiFetch<{ user: UserProfile }>('/api/quests/heartbeat', {
        method: 'POST',
        token,
      })
        .then(res => {
          if (res?.user) setUser(res.user);
        })
        .catch(() => {});
    }, 60_000);
    return () => clearInterval(id);
  }, [token, screen]);

  function handleAuthSuccess(newToken: string, newUser: UserProfile) {
    try {
      sessionStorage.setItem('ballrun_token', newToken);
    } catch {
      // ignore
    }
    setToken(newToken);
    setUser(newUser);
    setScreen('menu');
    const todayKey = new Date().toISOString().slice(0, 10);
    let alreadyPrompted = false;
    try {
      alreadyPrompted = sessionStorage.getItem('ballrun_streak_prompted') === todayKey;
    } catch {
      alreadyPrompted = false;
    }
    if (newUser.lastStreakClaimDate !== todayKey && !alreadyPrompted) {
      try {
        sessionStorage.setItem('ballrun_streak_prompted', todayKey);
      } catch {
        // ignore
      }
      setActiveModal('streak');
    }
  }

  async function handleLogout() {
    if (token) {
      await apiFetch('/api/logout', { method: 'POST', token }).catch(() => {});
    }
    try {
      sessionStorage.removeItem('ballrun_token');
    } catch {
      // ignore
    }
    setActiveModal(null);
    setShowSingleChooser(false);
    setShowMultiChooser(false);
    setActiveTrade(null);
    setIncomingTrade(null);
    setIncomingRaceInvite(null);
    setIncomingMiniInvite(null);
    setPendingRaceInvite(null);
    setPendingMiniInvite(null);
    setActiveGiveaway(null);
    setActiveRepPrompt(null);
    setSpamMuteAlert(null);
    setAdminSession(null);
    setToken(null);
    setUser(null);
    setScreen('auth');
  }

  async function handleSubmitReputationVote(promptId: string, vote: 'trust' | 'scam', reason: string) {
    if (!token) return;
    setRepSubmitting(true);
    setRepError('');
    try {
      await apiFetch('/api/trade/reputation-vote', {
        method: 'POST',
        token,
        body: { promptId, vote, reason },
      });
      sound.buy();
      setActiveRepPrompt(null);
      showToast('Submitted to Admin Panel for trade review!');
    } catch (e) {
      sound.errorBuzz();
      setRepError(e instanceof Error ? e.message : 'Failed to submit review');
    } finally {
      setRepSubmitting(false);
    }
  }

  const handleConsumedOpenWager = useCallback(() => {
    setOpenWagerOnJoin(false);
  }, []);

  const handleCustomLevelVerified = useCallback(
    (lvl: CustomLevelData) => {
      setVerifiedOverride(lvl);
      showToast(`Verified "${lvl.name}"! You can now publish it.`);
    },
    [showToast],
  );

  const handleExitGameCanvas = useCallback(() => {
    const dest = screen === 'single' && activeCustomLevel ? returnScreen : 'menu';
    setActiveCustomLevel(undefined);
    setVerifyMode(false);
    setOpenWagerOnJoin(false);
    setScreen(dest);
  }, [screen, activeCustomLevel, returnScreen]);

  const handleQuickJoinFriend = useCallback(
    (friend: FriendStatusEntry) => {
      const roomId = friend.roomId || '';
      if (!friend.online || !roomId) {
        showToast(`${friend.username} is not in a joinable room right now.`);
        return;
      }
      setActiveModal(null);
      setShowSingleChooser(false);
      setShowMultiChooser(false);
      if (roomId === 'bidding') {
        setScreen('bidding');
        showToast(`Joined ${friend.username} in Live Bidding Wars!`);
        return;
      }
      if (roomId === 'sector-a' || roomId === 'sector-b' || roomId === 'sector-c') {
        setMarketSectorId(roomId);
        setScreen('marketplace');
        showToast(`Joined ${friend.username} in Marketplace (${roomId.toUpperCase()})!`);
        return;
      }
      if (
        roomId === 'marketroom-a' ||
        roomId === 'marketroom-b' ||
        roomId === 'casino-a' ||
        roomId === 'casino-b'
      ) {
        setWorldRoomId(roomId);
        setScreen('world');
        showToast(`Joined ${friend.username} in ${friend.location}!`);
        return;
      }
      if (roomId.startsWith('minigame:')) {
        const kind = roomId.slice('minigame:'.length) as MiniGameKind;
        setMiniGameKind(kind);
        setScreen('minigames');
        showToast(`Joined ${friend.username} in ${friend.location}!`);
        return;
      }
      if (
        roomId === 'fast-lane' ||
        roomId === 'chill-runs' ||
        roomId === 'run-crew' ||
        roomId === 'speed-trials' ||
        roomId.startsWith('private-')
      ) {
        setOpenWagerOnJoin(false);
        setRaceLobbyId(roomId as RaceLobbyId);
        setScreen('multi');
        showToast(`Joined ${friend.username}'s race lobby!`);
        return;
      }
      showToast(`${friend.username} is currently in ${friend.location || 'Singleplayer'}.`);
    },
    [showToast],
  );

  const isDevOrAdmin =
    Boolean(adminSession) ||
    user?.rank === 'owner' ||
    user?.rank === 'developer' ||
    user?.rank === 'admin' ||
    user?.rank === 'co-admin';

  if (screen === 'admin') {
    const activeAdminSession =
      adminSession && Date.now() - adminSession.lastActivity <= 10 * 60 * 1000 ? adminSession : null;
    return (
      <>
      <AdminPanel
        playerToken={token}
        userRank={user?.rank}
        userPermissions={user?.adminPermissions}
        adminSession={activeAdminSession}
        onAdminSessionChange={next => setAdminSession(next)}
        onAdminActivity={() =>
          setAdminSession(prev =>
            prev && Date.now() - prev.lastActivity > 15_000
              ? { ...prev, lastActivity: Date.now() }
              : prev,
          )
        }
        onBack={() => {
          setScreen(user ? 'menu' : 'auth');
        }}
      />
      {isDevOrAdmin && (
        <DevLiveMonitorDock
          socket={socket}
          authToken={adminSession?.token || token || ''}
          currentUsername={user?.username}
        />
      )}
      </>
    );
  }

  if (!preloaderDone) {
    return <PreloaderScreen onComplete={() => setPreloaderDone(true)} />;
  }

  if (!token || !user || screen === 'auth') {
    return (
      <>
        <OfflineIndicator />
        <LandscapePromptBanner />
        <AuthScreen onSuccess={handleAuthSuccess} />
        {toast && (
          <div className="fixed bottom-5 left-1/2 -translate-x-1/2 z-50 px-5 py-2.5 rounded-full bg-slate-950/95 border-2 border-amber-400 text-amber-300 font-display text-sm font-bold shadow-2xl">
            {toast}
          </div>
        )}
      </>
    );
  }

  if (screen === 'single' || screen === 'multi') {
    return (
      <>
        <GameCanvas
          mode={screen}
          user={user}
          token={token}
          socket={socket}
          customLevel={screen === 'single' ? activeCustomLevel : undefined}
          verifyMode={screen === 'single' && verifyMode}
          raceRoomId={raceLobbyId}
          openWagerOnJoin={screen === 'multi' && openWagerOnJoin}
          onConsumedOpenWager={handleConsumedOpenWager}
          onUserUpdate={setUser}
          onCustomLevelVerified={handleCustomLevelVerified}
          onExit={() => {
            setActiveChallenge(null);
            handleExitGameCanvas();
          }}
          activeChallenge={screen === 'single' ? activeChallenge : null}
          onChallengeFinished={(ch, won, achieved) => {
            setActiveChallenge(null);
            void refreshChallenges();
            if (won) {
              sound.victory();
              showToast(`🏆 Won ${ch.itemName}! (${achieved} vs ${ch.targetValue})`);
            } else {
              showToast(`Missed target (${achieved}/${ch.targetValue}). Better luck next time!`);
            }
          }}
          onOpenChallengeModal={stats => setChallengeModalStats(stats)}
        />
        {challengeModalStats && (
          <ChallengePlayerModal
            user={user}
            token={token}
            defaultScore={challengeModalStats.score}
            defaultBoxJumps={challengeModalStats.boxjumps}
            onlinePlayers={onlinePlayerNames}
            onChallengeCreated={(_, updatedUser) => {
              if (updatedUser) setUser(updatedUser);
              void refreshChallenges();
            }}
            onClose={() => setChallengeModalStats(null)}
          />
        )}
        {isDevOrAdmin && (
          <DevLiveMonitorDock
            socket={socket}
            authToken={adminSession?.token || token || ''}
            currentUsername={user?.username}
          />
        )}
        {toast && (
          <div className="fixed bottom-16 left-1/2 -translate-x-1/2 z-50 px-5 py-2.5 rounded-full bg-slate-950/95 border-2 border-amber-400 text-amber-300 font-display text-sm font-bold shadow-2xl">
            {toast}
          </div>
        )}
      </>
    );
  }

  if (screen === 'browser') {
    return (
      <LevelBrowser
        token={token}
        onPlayLevel={lvl => {
          setActiveCustomLevel(lvl);
          setVerifyMode(false);
          setReturnScreen('browser');
          setScreen('single');
        }}
        onOpenEditor={() => {
          setVerifiedOverride(null);
          setScreen('editor');
        }}
        onBack={() => setScreen('menu')}
      />
    );
  }

  if (screen === 'editor') {
    return (
      <LevelEditor
        token={token}
        initialSlot={editorSlot}
        verifiedLevelOverride={verifiedOverride}
        onTestLevel={lvl => {
          setEditorSlot(lvl.slot || 1);
          setActiveCustomLevel(lvl);
          setVerifyMode(true);
          setReturnScreen('editor');
          setVerifiedOverride(null);
          setScreen('single');
        }}
        onBack={() => {
          setVerifiedOverride(null);
          setScreen('menu');
        }}
      />
    );
  }

  if (screen === 'inventory') {
    return (
      <InventoryScreen
        user={user}
        token={token}
        onUserUpdate={setUser}
        onClose={() => setScreen('menu')}
        onOpenShop={() => {
          setScreen('menu');
          setActiveModal('shop');
        }}
        onOpenPacks={() => {
          setScreen('menu');
          setActiveModal('packs');
        }}
      />
    );
  }

  return (
    <>
      <OfflineIndicator />
      <LandscapePromptBanner />
      {screen === 'world' ? (
        <OpenWorld
          roomId={worldRoomId}
          user={user}
          token={token}
          socket={socket}
          onUserUpdate={setUser}
          onLeave={() => setScreen('menu')}
          onSwitchRoom={nextRoom => setWorldRoomId(nextRoom)}
          onOpenShop={() => setActiveModal('shop')}
          onOpenInventory={() => setScreen('inventory')}
          onOpenStreak={() => setActiveModal('streak')}
          onInitiateTrade={targetSocketId => socket?.emit('trade:request', { targetSocketId })}
          onInviteFriendTrade={targetUsername => socket?.emit('trade:invite_friend', { targetUsername })}
          onJoinFriendRoom={handleQuickJoinFriend}
        />
      ) : screen === 'bidding' ? (
        <BiddingRoomView
          user={user}
          socket={socket}
          onUserUpdate={setUser}
          onLeave={() => setScreen('menu')}
        />
      ) : screen === 'marketplace' ? (
        <MarketplaceView
          sectorId={marketSectorId}
          user={user}
          token={token}
          socket={socket}
          onSwitchSector={nextSector => setMarketSectorId(nextSector)}
          onUserUpdate={setUser}
          onInviteRace={targetUsername => socket?.emit('race:private_invite', { targetUsername })}
          onInviteCoinFlip={targetUsername => {
            socket?.emit('minigame:invite', { targetUsername, gameKind: 'coinflip' });
            showToast(`CoinFlip battle invite sent to ${targetUsername}!`);
          }}
          onInviteMiniGame={(targetUsername, gameKind) => {
            socket?.emit('minigame:invite', { targetUsername, gameKind });
            showToast(`Challenge invite (${gameKind}) sent to ${targetUsername}!`);
          }}
          onDirectTrade={targetUsername => socket?.emit('trade:invite_friend', { targetUsername })}
          onLeave={() => setScreen('menu')}
        />
      ) : screen === 'minigames' ? (
        <MiniGamesRoom
          user={user}
          token={token}
          socket={socket}
          initialGameKind={miniGameKind}
          onUserUpdate={setUser}
          onInviteRace={targetUsername => socket?.emit('race:private_invite', { targetUsername })}
          onInviteCoinFlip={targetUsername => {
            socket?.emit('minigame:invite', { targetUsername, gameKind: 'coinflip' });
            showToast(`CoinFlip battle invite sent to ${targetUsername}!`);
          }}
          onInviteMiniGame={(targetUsername, gameKind) => {
            socket?.emit('minigame:invite', { targetUsername, gameKind });
            showToast(`Challenge invite (${gameKind}) sent to ${targetUsername}!`);
          }}
          onDirectTrade={targetUsername => socket?.emit('trade:invite_friend', { targetUsername })}
          onLeave={() => setScreen('menu')}
        />
      ) : (
        <MainMenu
          user={user}
          onlineCount={onlineCount}
          onlineFriendsCount={onlineFriendsCount}
          pendingFriendRequests={pendingFriendRequests}
          unreadMessagesCount={unreadNavCount}
          onPlaySingle={() => setShowSingleChooser(true)}
          onPlayMulti={() => {
            setUnreadNavCount(0);
            setShowMultiChooser(true);
          }}
          onOpenInventory={() => setScreen('inventory')}
          onOpenModal={m => {
            if (m === 'friends') setUnreadNavCount(0);
            setActiveModal(m);
          }}
          onOpenAdminPanel={() => setScreen('admin')}
          onQuickClaimQuests={() => void handleQuickClaimQuests()}
          quickClaimingQuests={quickClaimingQuests}
          theme={theme}
          onToggleTheme={() => setTheme(prev => (prev === 'normal' ? 'dark' : 'normal'))}
        />
      )}

      {showSingleChooser && (
        <SingleplayerModal
          onSelectClassic={() => {
            setShowSingleChooser(false);
            setActiveCustomLevel(undefined);
            setVerifyMode(false);
            setReturnScreen('menu');
            setScreen('single');
          }}
          onSelectBrowser={() => {
            setShowSingleChooser(false);
            setScreen('browser');
          }}
          onSelectEditor={() => {
            setShowSingleChooser(false);
            setVerifiedOverride(null);
            setScreen('editor');
          }}
          onClose={() => setShowSingleChooser(false)}
        />
      )}

      {showMultiChooser && (
        <MultiplayerModal
          socket={socket}
          username={user.username}
          userRank={user.rank}
          onJoinWorldRoom={roomId => {
            setShowMultiChooser(false);
            setWorldRoomId(roomId);
            setScreen('world');
          }}
          onJoinMarketplace={sectorId => {
            setShowMultiChooser(false);
            setMarketSectorId(sectorId);
            setScreen('marketplace');
          }}
          onJoinRaceLobby={(lobbyId, openWagerPrompt) => {
            setShowMultiChooser(false);
            setOpenWagerOnJoin(Boolean(openWagerPrompt));
            setRaceLobbyId(lobbyId);
            setScreen('multi');
          }}
          onOpenMiniGames={kind => {
            setShowMultiChooser(false);
            setMiniGameKind(kind);
            setScreen('minigames');
          }}
          onOpenBiddingRoom={() => {
            setShowMultiChooser(false);
            setScreen('bidding');
          }}
          onOpenCrews={() => {
            setShowMultiChooser(false);
            setActiveModal('crews');
          }}
          onClose={() => setShowMultiChooser(false)}
        />
      )}

      {activeModal === 'friends' && (
        <FriendsModal
          token={token}
          socket={socket}
          currentUsername={user.username}
          canViewPlayerIds={isStaffRank(user.rank) || hasAnyCommandPermission(user)}
          onInviteToPrivateRace={targetUsername => {
            socket?.emit('race:private_invite', { targetUsername });
          }}
          onCreatePrivateLobby={() => {
            socket?.emit('race:private_create');
          }}
          onJoinFriendRoom={handleQuickJoinFriend}
          onUserUpdate={setUser}
          onFriendsCountChange={(onCnt, reqCnt) => {
            setOnlineFriendsCount(onCnt);
            setPendingFriendRequests(reqCnt);
          }}
          onClose={() => setActiveModal(null)}
        />
      )}

      {activeModal === 'crews' && (
        <RunCrewsModal
          token={token}
          socket={socket}
          user={user}
          onUserUpdate={setUser}
          onJoinCrewLobby={() => {
            setOpenWagerOnJoin(false);
            setRaceLobbyId('run-crew');
            setScreen('multi');
          }}
          onClose={() => setActiveModal(null)}
        />
      )}

      {activeModal === 'shop' && (
        <ShopModal
          user={user}
          token={token}
          onUserUpdate={setUser}
          onClose={() => setActiveModal(null)}
        />
      )}

      {activeModal === 'leaderboard' && (
        <GlobalLeaderboardModal
          currentUsername={user.username}
          user={user}
          token={token}
          onUserUpdate={setUser}
          onClose={() => setActiveModal(null)}
        />
      )}

      {activeModal === 'profile' && (
        <ProfileModal
          user={user}
          token={token}
          onUserUpdate={setUser}
          onClose={() => setActiveModal(null)}
        />
      )}

      {activeModal === 'missions' && (
        <DailyQuestsModal
          token={token}
          user={user}
          onUserUpdate={setUser}
          onClose={() => setActiveModal(null)}
        />
      )}

      {activeModal === 'luckySpin' && (
        <DailyLuckySpinModal
          user={user}
          token={token || ''}
          onUpdateUser={setUser}
          onClose={() => setActiveModal(null)}
        />
      )}

      {activeModal === 'career' && (
        <CareerStatsModal
          user={user}
          onClose={() => setActiveModal(null)}
        />
      )}

      {activeModal &&
        activeModal !== 'profile' &&
        activeModal !== 'friends' &&
        activeModal !== 'crews' &&
        activeModal !== 'shop' &&
        activeModal !== 'leaderboard' &&
        activeModal !== 'missions' &&
        activeModal !== 'luckySpin' &&
        activeModal !== 'career' && (
          <FeatureModals
            modal={activeModal}
            user={user}
            token={token}
            onUserUpdate={setUser}
            onClose={() => setActiveModal(null)}
            onLogout={handleLogout}
            onOpenAdmin={() => {
              setActiveModal(null);
              setScreen('admin');
            }}
          />
        )}

      {screen === 'menu' && !activeModal && user.weeklyRewardNotice && (
        <button
          type="button"
          onClick={() => {
            sound.click();
            setActiveModal('leaderboard');
          }}
          className="fixed bottom-4 left-1/2 -translate-x-1/2 z-40 px-4 py-2 rounded-2xl bg-gradient-to-r from-amber-400 via-yellow-300 to-emerald-400 border-2 border-slate-950 text-slate-950 font-display text-xs sm:text-sm font-extrabold shadow-2xl cursor-pointer animate-bounce"
        >
          🏆 Weekly Prize Credited! {user.weeklyRewardNotice.summary} — Click to View
        </button>
      )}

      {(incomingTrade || activeTrade) && (
        <TradeModal
          user={user}
          incomingInvite={incomingTrade}
          activeTrade={activeTrade}
          onRespondInvite={(tradeId, accept) => {
            socket?.emit('trade:respond', { tradeId, accept });
            if (!accept) setIncomingTrade(null);
          }}
          onUpdateOffer={(tradeId: string, items: TradeItemRef[], gold: number, blue: number) => {
            socket?.emit('trade:update', { tradeId, items, gold, blue });
          }}
          onToggleLock={(tradeId, locked) => {
            socket?.emit('trade:lock', { tradeId, locked });
          }}
          onAcceptTrade={tradeId => {
            socket?.emit('trade:accept', { tradeId });
          }}
          onCancelTrade={tradeId => {
            socket?.emit('trade:cancel', { tradeId });
          }}
        />
      )}

      {/* INCOMING PRIVATE RACE INVITE MODAL */}
      {incomingRaceInvite && (
        <div className="fixed inset-0 z-[70] bg-black/70 backdrop-blur-sm flex items-center justify-center p-4 animate-modal-backdrop-in">
          <div className="w-full max-w-sm rounded-2xl bg-slate-900 border-[3px] border-emerald-400 p-5 text-white text-center shadow-2xl space-y-3 animate-modal-spring-in">
            <div className="flex justify-end -mb-2">
              <button
                onClick={() => setIncomingRaceInvite(null)}
                className="p-1 rounded-lg bg-slate-800 hover:bg-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="flex justify-center">
              <SkinThumb skinId={incomingRaceInvite.hostSkin} size={52} />
            </div>
            <h3 className="font-display text-xl font-bold text-emerald-300 flex items-center justify-center gap-2">
              <Swords className="w-5 h-5" />
              <span>Private Race Invite!</span>
            </h3>
            <p className="text-sm text-slate-200">
              <strong className="text-amber-300">{incomingRaceInvite.hostUsername}</strong> (Lv.
              {incomingRaceInvite.hostLevel}) invited you to a Private Running Lobby!
            </p>
            <div className="flex gap-2.5 pt-1">
              <button
                onClick={() => {
                  socket?.emit('race:invite_decline', {
                    roomId: incomingRaceInvite.roomId,
                    hostUsername: incomingRaceInvite.hostUsername,
                  });
                  setIncomingRaceInvite(null);
                }}
                className="flex-1 py-2 rounded-xl bg-slate-700 hover:bg-slate-600 font-display font-bold text-sm cursor-pointer"
              >
                Decline
              </button>
              <button
                onClick={() => {
                  const inv = incomingRaceInvite;
                  setIncomingRaceInvite(null);
                  socket?.emit('race:invite_accept', {
                    roomId: inv.roomId,
                    hostUsername: inv.hostUsername,
                  });
                }}
                className="arcade-btn flex-1 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 border-2 border-slate-950 text-slate-950 font-display font-extrabold text-sm cursor-pointer"
              >
                Join Race
              </button>
            </div>
          </div>
        </div>
      )}

      {/* INCOMING MINI-GAME CHALLENGE INVITE MODAL */}
      {incomingMiniInvite && (
        <div className="fixed inset-0 z-[70] bg-black/70 backdrop-blur-sm flex items-center justify-center p-4 animate-modal-backdrop-in">
          <div className="w-full max-w-sm rounded-2xl bg-slate-900 border-[3px] border-amber-400 p-5 text-white text-center shadow-2xl space-y-3 animate-modal-spring-in">
            <div className="flex justify-end -mb-2">
              <button
                onClick={() => setIncomingMiniInvite(null)}
                className="p-1 rounded-lg bg-slate-800 hover:bg-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="flex justify-center">
              <SkinThumb skinId={incomingMiniInvite.fromSkin} size={52} />
            </div>
            <h3 className="font-display text-xl font-bold text-amber-300 flex items-center justify-center gap-2">
              <Dices className="w-5 h-5" />
              <span>Mini-Game Challenge!</span>
            </h3>
            <p className="text-sm text-slate-200">
              <strong className="text-amber-300">{incomingMiniInvite.fromUsername}</strong> challenged you to{' '}
              <strong className="text-emerald-300 uppercase">{incomingMiniInvite.gameKind}</strong>!
            </p>
            <div className="flex gap-2.5 pt-1">
              <button
                onClick={() => {
                  const inv = incomingMiniInvite;
                  setIncomingMiniInvite(null);
                  socket?.emit('minigame:invite_decline', {
                    fromUsername: inv.fromUsername,
                    gameKind: inv.gameKind,
                  });
                }}
                className="flex-1 py-2 rounded-xl bg-slate-700 hover:bg-slate-600 font-display font-bold text-sm cursor-pointer"
              >
                Decline
              </button>
              <button
                onClick={() => {
                  const inv = incomingMiniInvite;
                  setIncomingMiniInvite(null);
                  socket?.emit('minigame:invite_accept', {
                    fromUsername: inv.fromUsername,
                    gameKind: inv.gameKind,
                    tableId: inv.tableId,
                  });
                  setShowSingleChooser(false);
                  setShowMultiChooser(false);
                  setActiveModal(null);
                  setMiniGameKind(inv.gameKind);
                  setScreen('minigames');
                  if (inv.tableId) {
                    window.setTimeout(() => {
                      socket?.emit('minigame:join_table', { tableId: inv.tableId });
                    }, 180);
                  }
                }}
                className="arcade-btn flex-1 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 border-2 border-slate-950 text-slate-950 font-display font-extrabold text-sm cursor-pointer"
              >
                Accept &amp; Enter
              </button>
            </div>
          </div>
        </div>
      )}

      {/* PRIVATE SPAM AUTO-MUTE POPUP ALERT (ONLY VISIBLE TO THE MUTED USER) */}
      {spamMuteAlert && (
        <div className="fixed inset-0 z-[70] bg-black/75 backdrop-blur-sm flex items-center justify-center p-4 animate-modal-backdrop-in">
          <div className="w-full max-w-md rounded-2xl bg-slate-900 border-[3px] border-rose-500 p-6 text-white text-center shadow-2xl space-y-3 animate-modal-spring-in">
            <ShieldAlert className="w-12 h-12 text-rose-500 mx-auto" />
            <h2 className="font-display text-2xl font-bold text-rose-400">Anti-Spam Auto-Mute</h2>
            <p className="text-sm text-slate-200">{spamMuteAlert.message}</p>
            <button
              onClick={() => setSpamMuteAlert(null)}
              className="arcade-btn px-6 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-display font-bold text-sm cursor-pointer"
            >
              Understood
            </button>
          </div>
        </div>
      )}

      {/* ROOM-SCOPED /GC CHALLENGE MODAL */}
      {activeGiveaway && (
        <GiveawayChallengeModal
          challenge={activeGiveaway}
          errorText={giveawayError}
          submitting={giveawaySubmitting}
          onSubmitAnswer={(challengeId, answer) => {
            if (!socket) return;
            setGiveawayError('');
            setGiveawaySubmitting(true);
            socket.emit('giveaway:submit_answer', { challengeId, answer });
          }}
          onDismiss={() => {
            setActiveGiveaway(null);
            setGiveawayError('');
            setGiveawaySubmitting(false);
          }}
        />
      )}

      {/* POST-TRADE TRUST / SCAM PROMPT (>10 ITEMS OR TRADES) */}
      {activeRepPrompt && (
        <TradeReputationPromptModal
          prompt={activeRepPrompt}
          submitting={repSubmitting}
          errorText={repError}
          onSubmitVote={(promptId, vote, reason) => {
            void handleSubmitReputationVote(promptId, vote, reason);
          }}
          onDismiss={() => {
            setActiveRepPrompt(null);
            setRepError('');
          }}
        />
      )}

      {/* FULL-SCREEN PRANK OVERLAY */}
      {activePrank && (
        <PrankOverlay
          prank={activePrank}
          onDismiss={() => setActivePrank(null)}
        />
      )}

      {announcement && (
        <div className="fixed top-4 left-1/2 -translate-x-1/2 z-[60] px-6 py-2.5 rounded-2xl bg-gradient-to-r from-amber-500 to-orange-600 border-2 border-white text-slate-950 font-display text-sm font-bold shadow-2xl">
          📢 SERVER ANNOUNCEMENT: {announcement}
        </div>
      )}

      {(pendingRaceInvite || pendingMiniInvite) && (
        <div className="fixed top-3 left-1/2 -translate-x-1/2 z-[65] flex items-center gap-2.5 px-4 py-2 rounded-full bg-slate-950/92 backdrop-blur-md border border-sky-400/70 text-white shadow-[0_8px_28px_rgba(14,165,233,0.3)] animate-modal-spring-in">
          <span className="w-2.5 h-2.5 rounded-full bg-amber-400 animate-ping shrink-0" />
          <span className="font-display text-xs sm:text-sm font-bold whitespace-nowrap">
            {pendingRaceInvite
              ? `Waiting for ${pendingRaceInvite.targetUsername} (1v1 Race)...`
              : `Waiting for ${pendingMiniInvite?.targetUsername} (${pendingMiniInvite?.gameKind})...`}
          </span>
          <button
            type="button"
            onClick={() => {
              sound.click();
              if (pendingRaceInvite) {
                socket?.emit('race:invite_cancel', {
                  roomId: pendingRaceInvite.roomId,
                  targetUsername: pendingRaceInvite.targetUsername,
                });
                setPendingRaceInvite(null);
              } else if (pendingMiniInvite) {
                socket?.emit('minigame:invite_cancel', {
                  targetUsername: pendingMiniInvite.targetUsername,
                  inviteId: pendingMiniInvite.inviteId,
                });
                setPendingMiniInvite(null);
              }
              showToast('Invite cancelled.');
            }}
            className="px-2.5 py-0.5 rounded-full bg-rose-600 hover:bg-rose-500 text-[11px] font-bold text-white cursor-pointer"
          >
            Cancel
          </button>
        </div>
      )}

      {isDevOrAdmin && (
        <DevLiveMonitorDock
          socket={socket}
          authToken={adminSession?.token || token || ''}
          currentUsername={user?.username}
        />
      )}

      {token && user && (
        <ChallengeInboxToast
          token={token}
          incoming={challenges.incoming}
          outgoing={challenges.outgoing}
          history={challenges.history}
          onStartAcceptedChallenge={ch => {
            setActiveChallenge(ch);
            setActiveCustomLevel(undefined);
            setVerifyMode(false);
            setReturnScreen('menu');
            setScreen('single');
          }}
          onRefresh={() => void refreshChallenges()}
          onUserUpdated={u => setUser(u)}
        />
      )}

      {linkChallengePrompt && (
        <div className="fixed inset-0 z-[130] flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
          <div className="w-full max-w-md rounded-3xl border-2 border-amber-400/60 bg-slate-950/95 p-5 text-center text-white shadow-2xl">
            <div className="text-3xl mb-2">⚔️</div>
            <h3 className="text-xl font-black text-amber-300">Wager Challenge Link!</h3>
            <p className="mt-2 text-sm text-slate-200">
              <b>{linkChallengePrompt.creatorUsername}</b> wagered{' '}
              <b className="text-amber-300">{linkChallengePrompt.itemName}</b>! Beat{' '}
              <b>
                {linkChallengePrompt.targetValue.toLocaleString()}{' '}
                {linkChallengePrompt.targetType === 'boxjumps' ? 'Box Jumps' : 'Score'}
              </b>{' '}
              to claim it.
            </p>
            <div className="mt-4 flex gap-2">
              <button
                type="button"
                onClick={() => setLinkChallengePrompt(null)}
                className="flex-1 rounded-xl border border-white/15 bg-white/10 py-2.5 text-xs font-bold"
              >
                Later
              </button>
              <button
                type="button"
                onClick={() => {
                  const ch = linkChallengePrompt;
                  setLinkChallengePrompt(null);
                  if (ch.status === 'pending' && token) {
                    void apiFetch<{ challenge: WagerChallenge }>(
                      `/api/challenges/${encodeURIComponent(ch.id)}/respond`,
                      { method: 'POST', token, body: { accept: true } },
                    )
                      .then(r => {
                        setActiveChallenge(r.challenge);
                        setScreen('single');
                      })
                      .catch(e => showToast(e instanceof Error ? e.message : 'Unable to start challenge'));
                  } else if (ch.status === 'accepted') {
                    setActiveChallenge(ch);
                    setScreen('single');
                  } else {
                    showToast(`Challenge status: ${ch.status}`);
                  }
                }}
                className="flex-1 rounded-xl bg-amber-400 py-2.5 text-xs font-black text-slate-950 hover:bg-amber-300"
              >
                Accept & Run!
              </button>
            </div>
          </div>
        </div>
      )}

      {beatPrompt && !linkChallengePrompt && (
        <div className="fixed inset-0 z-[130] flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
          <div className="w-full max-w-sm rounded-3xl border-2 border-emerald-400/60 bg-slate-950/95 p-5 text-center text-white shadow-2xl">
            <div className="text-3xl mb-2">🏆</div>
            <h3 className="text-xl font-black text-emerald-300">Beat My Score!</h3>
            <p className="mt-2 text-sm text-slate-200">
              Can you beat <b>{beatPrompt.from}</b>&apos;s record of{' '}
              <b className="text-amber-300">{beatPrompt.score.toLocaleString()}m</b>?
            </p>
            <div className="mt-4 flex gap-2">
              <button
                type="button"
                onClick={() => setBeatPrompt(null)}
                className="flex-1 rounded-xl border border-white/15 bg-white/10 py-2.5 text-xs font-bold"
              >
                Close
              </button>
              <button
                type="button"
                onClick={() => {
                  setBeatPrompt(null);
                  setActiveCustomLevel(undefined);
                  setVerifyMode(false);
                  setReturnScreen('menu');
                  setScreen('single');
                }}
                className="flex-1 rounded-xl bg-emerald-400 py-2.5 text-xs font-black text-slate-950 hover:bg-emerald-300"
              >
                Play Now!
              </button>
            </div>
          </div>
        </div>
      )}

      {user?.frozenUntil && user.frozenUntil > Date.now() && (
        <div className="fixed inset-x-4 top-4 z-[140] mx-auto max-w-md rounded-2xl border-2 border-sky-400 bg-slate-950/95 px-4 py-2.5 text-center text-xs font-bold text-sky-200 shadow-2xl">
          ❄️ Your session is temporarily frozen by staff. Please wait briefly.
        </div>
      )}

      {toast && (
        <div className="fixed bottom-16 left-1/2 -translate-x-1/2 z-50 px-5 py-2.5 rounded-full bg-slate-950/95 border-2 border-amber-400 text-amber-300 font-display text-sm font-bold shadow-2xl">
          {toast}
        </div>
      )}
    </>
  );
}
