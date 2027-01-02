import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  Ban,
  Bell,
  Check,
  Coins,
  Crown,
  Database,
  Download,
  Edit3,
  Eye,
  Flame,
  Gavel,
  Gift,
  Globe,
  History,
  ImagePlus,
  KeyRound,
  Layers,
  Lock,
  LogOut,
  Megaphone,
  MessageSquareOff,
  Move,
  PackagePlus,
  Palette,
  RefreshCw,
  RotateCcw,
  Search,
  Send,
  Shield,
  ShieldAlert,
  Skull,
  Sliders,
  Sparkles,
  Star,
  Store,
  Trash2,
  Trophy,
  Unlock,
  Upload,
  Users,
  UserX,
  X,
  Zap,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { io, type Socket } from 'socket.io-client';
import { ReferralsAdminTab } from './ReferralsAdminTab';
import {
  applyCatalogState,
  CREW_COLORS,
  CREW_EMBLEMS,
  DEFAULT_MYSTERY_PACKS,
  DOGS,
  getCrewBoostMeta,
  getEffectiveAvatarFrames,
  getEffectiveBgs,
  getEffectiveItems,
  getEffectiveMysteryPacks,
  getEffectiveSkins,
  getEffectiveWheelSegments,
  getItemOffset,
  getMysteryPackDef,
  getPackCategoryColor,
  getRuntimeBlacklistedTradeIds,
  MYSTERY_PACK_CATEGORIES,
  MYSTERY_PACK_IMAGE_URL,
  normalizeMysteryPackId,
  resolveCrewEmblem,
  SKINS,
  subscribeCatalog,
  WHEEL_SEGMENTS,
} from '../data/catalog';
import {
  ADMIN_COMMAND_PERMISSIONS,
  ADMIN_PANEL_TAB_PERMISSIONS,
  ALL_ADMIN_PERMISSION_KEYS,
  ALL_USER_RANKS,
  DEFAULT_RANK_PERMISSION_PRESETS,
  canEnterAdminPanel,
  hasAnyCommandPermission,
  isSuperStaffRank,
  type AdminAuditEntry,
  type AdminCommandPermission,
  type AvatarFrameId,
  type BiddingAdminConfig,
  type BiddingLotTemplate,
  type BiddingRoomState,
  type BotLogEntry,
  type CanonicalRarity,
  type CatalogSyncPayload,
  type CrewRole,
  type CustomLevelData,
  type GameLogEntry,
  type IpBanEntry,
  type LoginHistoryEntry,
  type MarketplaceOffer,
  type MarketplaceTrader,
  type MiniGameKind,
  type MysteryPackCategory,
  type MysteryPackDef,
  type MysteryPackPoolEntry,
  type OpenWorldStationKey,
  type OutfitCategory,
  type PremShopItem,
  type Rarity,
  type RoomCountsResponse,
  type RunCrew,
  type StripePublicConfig,
  type TradeItemRef,
  type TradeLogEntry,
  type TradeReputationReview,
  type UserRank,
  type WheelSegmentDef,
} from '../types/game';
import { OPEN_WORLD_STATION_LOCKS } from '../data/worldLayout';
import { apiFetch, resolveServerUrl, SERVER_BASE } from '../utils/api';
import { getRarityMeta, normalizeRarity, RARITY_LIST } from '../utils/rarity';
import { sound } from '../utils/sound';
import { CharacterPreview, ItemThumb, SkinThumb } from './CharacterPreview';
import { StaffRankBadge, copyPlayerIdToClipboard, formatPlayerId } from './RankBadge';
import {
  type AdminBotsStatePayload,
  BotMonitoringTab,
  BotTelemetryStreamTab,
  MarketBotTab,
  MiniGameBotsTab,
} from './AdminBotsTabs';
import { AdminPlayerEditModal } from './AdminPlayerEditModal';
import {
  AdminChatLogTab,
  AutoGiveawayAdminTab,
  AvatarFramesAdminTab,
} from './AdminExtrasTabs';
import { AdminAnalyticsTab } from './AdminAnalyticsTab';

interface AdminSessionState {
  token: string;
  actor: string;
  lastActivity: number;
}

interface AdminPanelProps {
  onBack: () => void;
  playerToken?: string | null;
  userRank?: UserRank;
  userPermissions?: AdminCommandPermission[];
  adminSession?: AdminSessionState | null;
  onAdminSessionChange?: (next: AdminSessionState | null) => void;
  onAdminActivity?: () => void;
}

interface AdminPlayerRow {
  playerId?: number;
  username: string;
  email: string;
  rank: UserRank;
  adminPermissions?: AdminCommandPermission[];
  trustPoints?: number;
  scamPoints?: number;
  muted: boolean;
  gold: number;
  blue: number;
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
  bankGold?: number;
  bankBlue?: number;
  hasBankAccount?: boolean;
  bankAccountNumber?: string;
  bio?: string;
  avatarFrame?: AvatarFrameId;
  favoritePet?: string;
  hideInventory?: boolean;
  equipped?: Partial<Record<OutfitCategory, string>>;
  achievements?: string[];
  created: number;
  lastLogin: number;
  skin: string;
  bg: string;
  banned: boolean;
  isGuest?: boolean;
  registeredIp?: string;
  lastIp?: string;
  loginHistory?: LoginHistoryEntry[];
  itemCounts?: Record<string, number>;
  ownedSkins: string[];
  ownedItems: Record<OutfitCategory, string[]>;
  ownedBgs: string[];
  dog: { owned: string[]; equipped: string; name: string; level: number };
}

interface RecentPlayerSummary {
  playerId?: number;
  username: string;
  email?: string;
  created: number;
  lastLogin?: number;
  gold: number;
  blue?: number;
  best?: number;
  level?: number;
  rank: UserRank | string;
  banned?: boolean;
  muted?: boolean;
  isGuest?: boolean;
  registeredIp?: string;
  lastIp?: string;
  loginHistory?: LoginHistoryEntry[];
}

interface PlayerTradePartnerSummary {
  partnerUsername: string;
  tradeCount: number;
  lastTradeTs: number;
  sources: string[];
  gaveGold: number;
  gaveBlue: number;
  receivedGold: number;
  receivedBlue: number;
  gaveItemsCount: number;
  receivedItemsCount: number;
  coPlayedGamesCount: number;
  coPlayedGameTypes: string[];
  coPlayedLastTs: number | null;
}

interface PlayerActivityDetailsPayload {
  player: AdminPlayerRow;
  trades: TradeLogEntry[];
  games: GameLogEntry[];
  partnerSummaries: PlayerTradePartnerSummary[];
}

interface AdminStats {
  totalPlayers: number;
  onlinePlayers: number;
  totalCoins: number;
  totalBlue: number;
  totalItems: number;
  totalGames: number;
  ownershipCounts: Record<string, number>;
  customPrices: Record<string, { price: number; currency: 'gold' | 'blue' }>;
  reports: Array<{ id: string; reporter: string; target: string; reason: string; created: number }>;
  recentPlayers: RecentPlayerSummary[];
  topPlayers: Array<{ username: string; best: number; level: number }>;
  bannedIps?: IpBanEntry[];
}

interface WorldState {
  online: string[];
  worldPlayers: Array<{ id: string; username: string; x: number; y: number }>;
  marketTraders?: MarketplaceTrader[];
  marketOffers?: MarketplaceOffer[];
  activeTrades: Array<{ tradeId: string; a: { username: string }; b: { username: string } }>;
  racePlayers: Array<{ id: string; username: string; score: number }>;
  roomCounts?: RoomCountsResponse;
  lockedRooms?: string[];
  lockedStations?: Record<string, boolean>;
  roomBans?: Record<string, string[]>;
}

const ALL_LOCKABLE_ROOMS = [
  { id: 'fast-lane', label: 'Race: Fast Lane' },
  { id: 'chill-runs', label: 'Race: Chill Runs' },
  { id: 'run-crew', label: 'Race: Run Crew' },
  { id: 'speed-trials', label: 'Race: Speed Trials' },
  { id: 'sector-a', label: 'Marketplace: Sector A' },
  { id: 'sector-b', label: 'Marketplace: Sector B' },
  { id: 'sector-c', label: 'Marketplace: Sector C' },
  { id: 'marketroom-a', label: 'World: Market Room 1' },
  { id: 'marketroom-b', label: 'World: Market Room 2' },
  { id: 'casino-a', label: 'World: Casino Lobby 1' },
  { id: 'casino-b', label: 'World: Casino Lobby 2' },
  { id: 'minigame:coinflip', label: 'Mini-Game: CoinFlip' },
  { id: 'minigame:tictactoe', label: 'Mini-Game: Tic-Tac-Toe' },
  { id: 'minigame:dotsandboxes', label: 'Mini-Game: Dots & Boxes' },
  { id: 'minigame:mills', label: 'Mini-Game: Mills (Morris)' },
  { id: 'minigame:rps', label: 'Mini-Game: Rock-Paper-Scissors' },
];

interface ServerSettings {
  maxPlayers: number;
  startGold: number;
  startBlue: number;
  goldMultiplier: number;
  xpMultiplier: number;
  registrationEnabled: boolean;
  guestEnabled: boolean;
  maintenanceMode: boolean;
  ballRaceMultiplier?: number;
  lockedStations?: Record<string, boolean>;
  loadingBackgroundUrl?: string;
  loadingBackgroundPreset?: string;
  loadingBackgroundDim?: number;
}

const OUTFIT_CATEGORIES: OutfitCategory[] = ['head', 'eyes', 'mouth', 'neck', 'hands', 'shoes', 'wings'];
const RARITIES: Rarity[] = ['normal', 'premium', 'rare', 'event', 'ultra', 'cash'];

function fileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Failed to read image file'));
    reader.readAsDataURL(file);
  });
}

export function AdminPanel({
  onBack,
  playerToken,
  userRank,
  userPermissions,
  adminSession,
  onAdminSessionChange,
  onAdminActivity,
}: AdminPanelProps) {
  const [adminToken, setAdminToken] = useState<string | null>(() => adminSession?.token || null);
  const [adminActor, setAdminActor] = useState<string>(() => adminSession?.actor || 'ADMIN');
  const [staffRank, setStaffRank] = useState<UserRank>('owner');
  const [staffPerms, setStaffPerms] = useState<AdminCommandPermission[]>([]);
  const [isMasterSession, setIsMasterSession] = useState(false);
  const [cmdInput, setCmdInput] = useState('');
  const [cmdBusy, setCmdBusy] = useState(false);
  const [passcode, setPasscode] = useState('');
  const [err, setErr] = useState('');
  const [tab, setTab] = useState<
    | 'dashboard'
    | 'players'
    | 'items'
    | 'spin-packs'
    | 'trades'
    | 'levels'
    | 'world'
    | 'crews'
    | 'bidding'
    | 'bot-monitor'
    | 'bot-telemetry'
    | 'market-bot'
    | 'minigame-bots'
    | 'auto-giveaway'
    | 'chat-logs'
    | 'avatar-frames'
    | 'referrals'
    | 'analytics'
    | 'settings'
  >('dashboard');
  const [, setCatTick] = useState(0);
  const [stats, setStats] = useState<AdminStats | null>(null);
  const [players, setPlayers] = useState<AdminPlayerRow[]>([]);
  const [worldState, setWorldState] = useState<WorldState | null>(null);
  const [tradeLogs, setTradeLogs] = useState<TradeLogEntry[]>([]);
  const [reputationReviews, setReputationReviews] = useState<TradeReputationReview[]>([]);
  const [expandedReviewId, setExpandedReviewId] = useState<string | null>(null);
  const [reviewBusyId, setReviewBusyId] = useState<string | null>(null);
  const [gameLogs, setGameLogs] = useState<GameLogEntry[]>([]);
  const [auditLogs, setAuditLogs] = useState<AdminAuditEntry[]>([]);
  const [botsState, setBotsState] = useState<AdminBotsStatePayload | null>(null);
  const [whatsNewOpen, setWhatsNewOpen] = useState(false);
  const [roomBans, setRoomBans] = useState<Record<string, string[]>>({});
  const [banRoomId, setBanRoomId] = useState<string>('fast-lane');
  const [banUsername, setBanUsername] = useState<string>('');
  const [adminLevels, setAdminLevels] = useState<CustomLevelData[]>([]);
  const [liveOffers, setLiveOffers] = useState<MarketplaceOffer[]>([]);
  const [spectateOffer, setSpectateOffer] = useState<MarketplaceOffer | null>(null);
  const [spectateChatInput, setSpectateChatInput] = useState('');
  const adminSocketRef = useRef<Socket | null>(null);
  const [bonusGold, setBonusGold] = useState(100);
  const [bonusBlue, setBonusBlue] = useState(2);
  const [bonusPacks, setBonusPacks] = useState(0);
  const [search, setSearch] = useState('');
  const [editing, setEditing] = useState<AdminPlayerRow | null>(null);
  const [grantTarget, setGrantTarget] = useState<AdminPlayerRow | null>(null);
  const [grantKind, setGrantKind] = useState<string>('skin');
  const [grantItemId, setGrantItemId] = useState<string>(SKINS[0]?.id || 'ember');
  const [priceEdit, setPriceEdit] = useState<{ kind: string; id: string; name: string; price: number; currency: 'gold' | 'blue' } | null>(null);
  const [announceMsg, setAnnounceMsg] = useState('');
  const [toast, setToast] = useState('');
  const [confirmDeleteUser, setConfirmDeleteUser] = useState<string | null>(null);
  const [confirmResetDb, setConfirmResetDb] = useState(false);
  const [confirmRemoveCatalogKey, setConfirmRemoveCatalogKey] = useState<string | null>(null);
  const [uploadingField, setUploadingField] = useState<string | null>(null);
  const [reloadingAll, setReloadingAll] = useState(false);
  const [supabaseBusy, setSupabaseBusy] = useState(false);
  const [dbStatus, setDbStatus] = useState<{
    mode: 'postgres' | 'supabase-rest' | 'memory-preview';
    connected: boolean;
    hasPostgresEnv: boolean;
    hasRestEnv: boolean;
    lastError: string | null;
    counts: { profiles: number; userStreaks: number; customItems: number; customLevels: number };
  } | null>(null);

  // Studio: New Skin (3 PNG variants)
  const [skinId, setSkinId] = useState('');
  const [skinName, setSkinName] = useState('');
  const [skinPrice, setSkinPrice] = useState(150);
  const [skinCurrency, setSkinCurrency] = useState<'gold' | 'blue'>('gold');
  const [skinRarity, setSkinRarity] = useState<Rarity>('rare');
  const [skinBonus, setSkinBonus] = useState('');
  const [skinColor, setSkinColor] = useState('#38bdf8');
  const [skinAccent, setSkinAccent] = useState('#0f172a');
  const [skinNotForSale, setSkinNotForSale] = useState(false);
  const [shopImageUrl, setShopImageUrl] = useState('');
  const [menuImageUrl, setMenuImageUrl] = useState('');
  const [marketImageUrl, setMarketImageUrl] = useState('');

  // Studio: New Accessory / Background
  const [itemKind, setItemKind] = useState<'bg' | OutfitCategory>('head');
  const [itemId, setItemId] = useState('');
  const [itemName, setItemName] = useState('');
  const [itemPrice, setItemPrice] = useState(100);
  const [itemCurrency, setItemCurrency] = useState<'gold' | 'blue'>('gold');
  const [itemRarity, setItemRarity] = useState<Rarity>('rare');
  const [itemBonus, setItemBonus] = useState('');
  const [itemColor, setItemColor] = useState('#facc15');
  const [itemAccent, setItemAccent] = useState('#0f172a');
  const [itemNotForSale, setItemNotForSale] = useState(false);
  const [itemImgUrl, setItemImgUrl] = useState('');
  const [bgSkyTop, setBgSkyTop] = useState('#0f172a');
  const [bgSkyBottom, setBgSkyBottom] = useState('#38bdf8');
  const [bgSunColor, setBgSunColor] = useState('#fde047');
  const [bgMountainColor, setBgMountainColor] = useState('#475569');
  const [bgHillBack, setBgHillBack] = useState('#15803d');
  const [bgHillFront, setBgHillFront] = useState('#14532d');
  const [bgTrackColor, setBgTrackColor] = useState('#78350f');

  // Studio: Interactive Outfit Offset & Sprite Fixer
  const [offCat, setOffCat] = useState<OutfitCategory>('head');
  const [offItemId, setOffItemId] = useState<string>(() => getEffectiveItems().head[0]?.id || '');
  const [offX, setOffX] = useState(0);
  const [offY, setOffY] = useState(0);
  const [offScale, setOffScale] = useState(1);
  const [offScaleX, setOffScaleX] = useState(1);
  const [offScaleY, setOffScaleY] = useState(1);
  const [offTopScale, setOffTopScale] = useState(1);
  const [offBottomScale, setOffBottomScale] = useState(1);
  const [offFlipX, setOffFlipX] = useState(false);
  const [offRotation, setOffRotation] = useState(0);
  const [offImgUrl, setOffImgUrl] = useState('');
  const [offPreviewZoom, setOffPreviewZoom] = useState(1.35);
  const [offPanX, setOffPanX] = useState(0);
  const [offPanY, setOffPanY] = useState(0);
  const panDragRef = useRef<{ active: boolean; startX: number; startY: number; origX: number; origY: number }>({
    active: false,
    startX: 0,
    startY: 0,
    origX: 0,
    origY: 0,
  });
  const itemsSectionRef = useRef<HTMLDivElement | null>(null);

  // Studio: Catalog Filter
  const [catalogSearch, setCatalogSearch] = useState('');
  const [catalogFilter, setCatalogFilter] = useState<'all' | 'skin' | 'bg' | 'frame' | OutfitCategory>('all');

  // IP Bans, Recent Registration Detail, Player Logs & Match Log Filters
  const [bannedIps, setBannedIps] = useState<IpBanEntry[]>([]);
  const [manualIpBanInput, setManualIpBanInput] = useState('');
  const [manualIpBanReason, setManualIpBanReason] = useState('');
  const [inspectRecentPlayer, setInspectRecentPlayer] = useState<RecentPlayerSummary | null>(null);
  const [playerActivity, setPlayerActivity] = useState<{
    loading: boolean;
    username: string;
    data?: PlayerActivityDetailsPayload;
    error?: string;
  } | null>(null);
  const [matchLogFilterType, setMatchLogFilterType] = useState<'all' | 'race' | MiniGameKind>('all');
  const [matchLogSearch, setMatchLogSearch] = useState('');
  const [rankPopup, setRankPopup] = useState<{
    username: string;
    playerId?: number;
    previousRank: UserRank;
    rank: UserRank;
    adminPermissions: AdminCommandPermission[];
    passcode: string;
    busy?: boolean;
    error?: string;
  } | null>(null);

  const [settings, setSettings] = useState<ServerSettings>({
    maxPlayers: 100,
    startGold: 250,
    startBlue: 5,
    goldMultiplier: 1,
    xpMultiplier: 1,
    registrationEnabled: true,
    guestEnabled: true,
    maintenanceMode: false,
    ballRaceMultiplier: 4,
    lockedStations: {},
  });

  // Prem Shop & Stripe Settings state
  const [premItems, setPremItems] = useState<PremShopItem[]>([]);
  const [stripeConfig, setStripeConfig] = useState<StripePublicConfig>({
    enabled: true,
    mode: 'test',
    publishableKey: '',
    currency: 'USD',
    merchantLabel: 'Ball Run Prem Shop',
    secretConfigured: false,
  });
  const [premDraft, setPremDraft] = useState<{
    id: string;
    name: string;
    description: string;
    priceUsd: number;
    rewardGold: number;
    rewardBlue: number;
    rewardPackCount: number;
    badge: string;
  }>({
    id: '',
    name: '',
    description: '',
    priceUsd: 4.99,
    rewardGold: 1000,
    rewardBlue: 20,
    rewardPackCount: 1,
    badge: 'Popular',
  });

  // Daily Lucky Spin, Multi-Category Mystery Packs & Trade Blacklist Editors
  const makeFreshPackDraft = (cat: MysteryPackCategory = 'normal'): MysteryPackDef => ({
    id: `mystery_pack_${cat}_${Date.now().toString(36)}`,
    name: '',
    category: cat,
    description: '',
    price: cat === 'normal' ? 120 : 12,
    currency: cat === 'normal' ? 'gold' : 'blue',
    color: getPackCategoryColor(cat),
    imageUrl: '',
    notForSale: false,
    poolMode: 'custom',
    entries: [],
    bonusGoldMin: 25,
    bonusGoldMax: 100,
    bonusBlueChance: 25,
    bonusBlueAmount: 2,
    bonusPowerup: true,
  });
  const [wheelDraft, setWheelDraft] = useState<WheelSegmentDef[]>(() =>
    getEffectiveWheelSegments().map(s => ({ ...s })),
  );
  const [wheelSaving, setWheelSaving] = useState(false);
  const [mysteryPacksList, setMysteryPacksList] = useState<MysteryPackDef[]>(() =>
    getEffectiveMysteryPacks(false).map(p => ({ ...p, entries: [...(p.entries || [])] })),
  );
  const [packCatFilter, setPackCatFilter] = useState<'all' | MysteryPackCategory>('all');
  const [packDraft, setPackDraft] = useState<MysteryPackDef>(() => {
    const first = getEffectiveMysteryPacks(false)[0] || DEFAULT_MYSTERY_PACKS[0];
    return { ...first, entries: [...(first.entries || [])] };
  });
  const [packSaving, setPackSaving] = useState(false);
  const [poolPickKind, setPoolPickKind] = useState<'all' | MysteryPackPoolEntry['kind']>('all');
  const [poolPickRarity, setPoolPickRarity] = useState<'all' | CanonicalRarity>('all');
  const [poolPickSearch, setPoolPickSearch] = useState<string>('');
  const [poolPickWeight, setPoolPickWeight] = useState<number>(10);
  const [blacklistIds, setBlacklistIds] = useState<string[]>(() => getRuntimeBlacklistedTradeIds());
  const [blacklistSearch, setBlacklistSearch] = useState('');
  const [blacklistKindFilter, setBlacklistKindFilter] = useState<'all' | 'skin' | 'bg' | 'dog' | 'pack' | OutfitCategory>('all');
  const [blacklistOnly, setBlacklistOnly] = useState(false);
  const [blacklistBusyKey, setBlacklistBusyKey] = useState<string | null>(null);

  // Run Crews Admin Tab state
  const [crewsList, setCrewsList] = useState<RunCrew[]>([]);
  const [selectedCrewId, setSelectedCrewId] = useState<string>('');
  const [crewSearch, setCrewSearch] = useState('');
  const [crewEditForm, setCrewEditForm] = useState<{
    name: string;
    tag: string;
    emblem: string;
    color: string;
    description: string;
    weeklyPoints: number;
    totalPoints: number;
    exactBoostCount: number;
  }>({
    name: '',
    tag: '',
    emblem: '⚡',
    color: CREW_COLORS[0],
    description: '',
    weeklyPoints: 0,
    totalPoints: 0,
    exactBoostCount: 0,
  });
  const [crewAdminBusy, setCrewAdminBusy] = useState(false);
  const [confirmDeleteCrewId, setConfirmDeleteCrewId] = useState<string | null>(null);

  // Live Bidding Wars Admin Tab state
  const [biddingDash, setBiddingDash] = useState<{
    config: BiddingAdminConfig;
    state: BiddingRoomState;
  } | null>(null);
  const [biddingPickKind, setBiddingPickKind] = useState<'all' | TradeItemRef['kind']>('skin');
  const [biddingPickId, setBiddingPickId] = useState<string>(SKINS[0]?.id || 'ember');
  const [biddingPickStartBid, setBiddingPickStartBid] = useState<number>(25);
  const [biddingPickInc, setBiddingPickInc] = useState<number>(2);
  const [biddingPickMinutes, setBiddingPickMinutes] = useState<number>(60);
  const [biddingPickDesc, setBiddingPickDesc] = useState<string>('');
  const [biddingPickerSearch, setBiddingPickerSearch] = useState<string>('');
  const [biddingBusy, setBiddingBusy] = useState<boolean>(false);

  useEffect(() => {
    return subscribeCatalog(() => setCatTick(v => v + 1));
  }, []);

  const onAdminActivityRef = useRef(onAdminActivity);
  onAdminActivityRef.current = onAdminActivity;

  const flash = useCallback((msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast(prev => (prev === msg ? '' : prev)), 2800);
  }, []);

  const loadAll = useCallback(
    async (
      tok: string,
      override?: { perms?: AdminCommandPermission[]; isUnrestricted?: boolean },
    ) => {
      onAdminActivityRef.current?.();
      const effectiveUnrestricted =
        override?.isUnrestricted ?? (isMasterSession || isSuperStaffRank(staffRank));
      const effectivePerms = override?.perms ?? staffPerms;
      const can = (p: AdminCommandPermission) =>
        effectiveUnrestricted || effectivePerms.includes(p);
      const canAny = (ps: AdminCommandPermission[]) =>
        effectiveUnrestricted || ps.some(p => effectivePerms.includes(p));

      const [st, pl, se, ws, tr, lv, mo, rm, gl, cat, dbs, aud, bots, bip, rep, premIt, premCfg, wheelCfg, packsCfg, blCfg, crewsCfg, biddingCfg] = await Promise.all([
        canAny(['tab_dashboard', 'tab_players'])
          ? apiFetch<AdminStats>('/api/admin/stats', { token: tok }).catch(() => null)
          : Promise.resolve(null),
        can('tab_players')
          ? apiFetch<AdminPlayerRow[]>('/api/admin/players', { token: tok }).catch(() => null)
          : Promise.resolve(null),
        can('tab_settings')
          ? apiFetch<ServerSettings>('/api/admin/settings', { token: tok }).catch(() => null)
          : Promise.resolve(null),
        canAny(['tab_world', 'tab_dashboard', 'tab_trades'])
          ? apiFetch<WorldState>('/api/admin/world-state', { token: tok }).catch(() => null)
          : Promise.resolve(null),
        canAny(['tab_trades', 'tab_dashboard'])
          ? apiFetch<{ trades: TradeLogEntry[] }>('/api/admin/trades', { token: tok }).catch(() => null)
          : Promise.resolve(null),
        can('tab_levels')
          ? apiFetch<{ levels: CustomLevelData[] }>('/api/admin/levels', { token: tok }).catch(() => null)
          : Promise.resolve(null),
        canAny(['tab_trades', 'tab_world'])
          ? apiFetch<{ offers: MarketplaceOffer[] }>('/api/admin/market-offers', { token: tok }).catch(() => null)
          : Promise.resolve(null),
        canAny(['tab_world', 'tab_dashboard'])
          ? apiFetch<{ lockedRooms?: string[]; roomBans?: Record<string, string[]> }>('/api/admin/rooms', { token: tok }).catch(() => null)
          : Promise.resolve(null),
        canAny(['tab_trades', 'tab_dashboard'])
          ? apiFetch<{ logs: GameLogEntry[] }>('/api/admin/game-logs', { token: tok }).catch(() => null)
          : Promise.resolve(null),
        apiFetch<CatalogSyncPayload>('/api/catalog').catch(() => null),
        can('tab_settings')
          ? apiFetch<{
              mode: 'postgres' | 'supabase-rest' | 'memory-preview';
              connected: boolean;
              hasPostgresEnv: boolean;
              hasRestEnv: boolean;
              lastError: string | null;
              counts: { profiles: number; userStreaks: number; customItems: number; customLevels: number };
            }>('/api/admin/supabase/status', { token: tok }).catch(() => null)
          : Promise.resolve(null),
        canAny(['tab_dashboard', 'tab_players'])
          ? apiFetch<{ logs: AdminAuditEntry[] }>('/api/admin/audit-logs', { token: tok }).catch(() => null)
          : Promise.resolve(null),
        canAny(['tab_bot_monitor', 'tab_market_bot', 'tab_minigame_bots'])
          ? apiFetch<AdminBotsStatePayload>('/api/admin/bots/state', { token: tok }).catch(() => null)
          : Promise.resolve(null),
        can('tab_players')
          ? apiFetch<{ bannedIps: IpBanEntry[] }>('/api/admin/banned-ips', { token: tok }).catch(() => null)
          : Promise.resolve(null),
        canAny(['tab_trades', 'tab_dashboard', 'trust', 'scam'])
          ? apiFetch<{ reviews: TradeReputationReview[] }>('/api/admin/reputation-reviews', { token: adminToken ? adminToken : tok }).catch(() => null)
          : Promise.resolve(null),
        can('tab_settings')
          ? apiFetch<{ items: PremShopItem[] }>('/api/prem/items').catch(() => null)
          : Promise.resolve(null),
        can('tab_settings')
          ? apiFetch<{ config: StripePublicConfig }>('/api/prem/config').catch(() => null)
          : Promise.resolve(null),
        canAny(['tab_settings', 'tab_items'])
          ? apiFetch<{ segments: WheelSegmentDef[] }>('/api/admin/lucky-spin/config', { token: tok }).catch(() => null)
          : Promise.resolve(null),
        canAny(['tab_settings', 'tab_items'])
          ? apiFetch<{ packs: MysteryPackDef[] }>('/api/admin/mystery-packs', { token: tok }).catch(() => null)
          : Promise.resolve(null),
        canAny(['tab_settings', 'tab_items'])
          ? apiFetch<{ blacklistedTradeIds: string[] }>('/api/admin/blacklist', { token: tok }).catch(() => null)
          : Promise.resolve(null),
        can('tab_crews')
          ? apiFetch<{ crews: RunCrew[] }>('/api/admin/crews', { token: tok }).catch(() => null)
          : Promise.resolve(null),
        can('tab_bidding')
          ? apiFetch<{ config: BiddingAdminConfig; state: BiddingRoomState }>('/api/admin/bidding', { token: tok }).catch(() => null)
          : Promise.resolve(null),
      ]);
      if (cat) applyCatalogState(cat);
      if (dbs) setDbStatus(dbs);
      if (bots) setBotsState(bots);
      if (st) setStats(st);
      if (pl) {
        setPlayers(pl);
        setGrantTarget(cur => (cur ? pl.find(x => x.username === cur.username) || cur : null));
      }
      if (se) setSettings({ ...se, guestEnabled: se.guestEnabled !== false });
      if (ws) setWorldState(ws);
      if (tr) setTradeLogs(tr.trades || []);
      if (lv) setAdminLevels(lv.levels || []);
      if (mo) setLiveOffers(mo.offers || []);
      if (gl) setGameLogs(gl.logs || []);
      if (aud) setAuditLogs(aud.logs || []);
      if (rm || ws) setRoomBans(rm?.roomBans || ws?.roomBans || {});
      if (bip || st) setBannedIps(bip?.bannedIps || st?.bannedIps || []);
      if (rep) setReputationReviews(rep.reviews || []);
      if (premIt?.items) setPremItems(premIt.items);
      if (premCfg?.config) setStripeConfig(premCfg.config);
      if (wheelCfg?.segments?.length) setWheelDraft(wheelCfg.segments.map(s => ({ ...s })));
      if (packsCfg?.packs?.length) {
        const cloned = packsCfg.packs.map(p => ({ ...p, entries: [...(p.entries || [])] }));
        setMysteryPacksList(cloned);
        setPackDraft(cur => {
          const match = cloned.find(x => x.id === cur.id);
          return match ? { ...match, entries: [...(match.entries || [])] } : cur;
        });
      }
      if (Array.isArray(blCfg?.blacklistedTradeIds)) {
        setBlacklistIds(blCfg.blacklistedTradeIds);
      } else if (Array.isArray(cat?.blacklistedTradeIds)) {
        setBlacklistIds(cat.blacklistedTradeIds);
      }
      if (crewsCfg?.crews) {
        setCrewsList(crewsCfg.crews);
        setSelectedCrewId(cur => (cur && crewsCfg.crews.some(c => c.id === cur) ? cur : crewsCfg.crews[0]?.id || ''));
      }
      if (biddingCfg?.config && biddingCfg?.state) {
        setBiddingDash({ config: biddingCfg.config, state: biddingCfg.state });
      }
    },
    [isMasterSession, staffRank, staffPerms],
  );

  function hasAdminPerm(perm?: AdminCommandPermission): boolean {
    if (isMasterSession || isSuperStaffRank(staffRank)) return true;
    if (!perm) return true;
    return staffPerms.includes(perm);
  }

  const visibleTabs: Array<{ tabId: typeof tab; label: string }> = [];
  for (const t of ADMIN_PANEL_TAB_PERMISSIONS) {
    if (hasAdminPerm(t.key)) {
      visibleTabs.push({ tabId: t.tabId as typeof tab, label: t.label });
    }
    if (t.tabId === 'items' && (hasAdminPerm('tab_items') || hasAdminPerm('tab_settings'))) {
      visibleTabs.push({ tabId: 'spin-packs', label: '🎰 Spin, Packs & Blacklist' });
      visibleTabs.push({ tabId: 'avatar-frames', label: '🖼️ Avatar Frames' });
    }
    if (t.tabId === 'world' && (hasAdminPerm('tab_world') || hasAdminPerm('tab_settings'))) {
      visibleTabs.push({ tabId: 'auto-giveaway', label: '🎁 Auto-Giveaway' });
      visibleTabs.push({ tabId: 'chat-logs', label: '💬 Chat Log' });
    }
    if (t.tabId === 'bot-monitor' && (hasAdminPerm('tab_bot_monitor') || hasAdminPerm('tab_market_bot') || hasAdminPerm('tab_minigame_bots'))) {
      visibleTabs.push({ tabId: 'bot-telemetry', label: '📡 Bot Telemetry' });
    }
    if (t.tabId === 'dashboard' && (hasAdminPerm('tab_dashboard') || hasAdminPerm('tab_settings'))) {
      visibleTabs.push({ tabId: 'analytics', label: '📊 Analytics' });
      visibleTabs.push({ tabId: 'referrals', label: '🤝 Referrals' });
    }
  }
  const hasConsoleCommands =
    isMasterSession ||
    isSuperStaffRank(staffRank) ||
    hasAnyCommandPermission({ rank: staffRank, adminPermissions: staffPerms });

  useEffect(() => {
    if (!adminToken || visibleTabs.length === 0) return;
    if (!visibleTabs.some(t => t.tabId === tab)) {
      setTab(visibleTabs[0].tabId as typeof tab);
    }
  }, [adminToken, visibleTabs, tab]);

  // Resume active in-memory admin session across tab/screen switches within 10-minute idle limit
  useEffect(() => {
    if (!adminSession?.token) {
      setAdminToken(null);
      return;
    }
    let cancelled = false;
    setAdminToken(adminSession.token);
    setAdminActor(adminSession.actor || 'ADMIN');
    apiFetch<{
      username: string;
      actor?: string;
      rank?: UserRank;
      permissions?: AdminCommandPermission[];
      isMaster?: boolean;
    }>('/api/admin/me', { token: adminSession.token })
      .then(me => {
        if (cancelled) return;
        const resolvedRank = me.rank || 'owner';
        const resolvedPerms = Array.isArray(me.permissions) ? me.permissions : [];
        const resolvedMaster = Boolean(me.isMaster);
        if (me.actor) setAdminActor(me.actor);
        if (me.rank) setStaffRank(resolvedRank);
        setStaffPerms(resolvedPerms);
        setIsMasterSession(resolvedMaster);
        onAdminActivityRef.current?.();
        return loadAll(adminSession.token, {
          perms: resolvedPerms,
          isUnrestricted: resolvedMaster || isSuperStaffRank(resolvedRank),
        });
      })
      .catch(() => {
        if (cancelled) return;
        setAdminToken(null);
        onAdminSessionChange?.(null);
        setErr('Admin session expired after 10 minutes of inactivity. Please sign in again.');
      });
    return () => {
      cancelled = true;
    };
  }, [adminSession?.token]);

  // Sync offset sliders when selecting a category or item in Offset Fixer
  useEffect(() => {
    const o = getItemOffset(offCat, offItemId);
    setOffX(o.offsetX ?? 0);
    setOffY(o.offsetY ?? 0);
    setOffScale(o.scale ?? 1);
    setOffScaleX(o.scaleX ?? 1);
    setOffScaleY(o.scaleY ?? 1);
    setOffTopScale(o.topScale ?? 1);
    setOffBottomScale(o.bottomScale ?? 1);
    setOffFlipX(Boolean(o.flipX));
    setOffRotation(o.rotation ?? 0);
    setOffImgUrl(o.imageUrl || '');
  }, [offCat, offItemId]);

  useEffect(() => {
    const c = crewsList.find(x => x.id === selectedCrewId);
    if (!c) return;
    setCrewEditForm({
      name: c.name || '',
      tag: c.tag || '',
      emblem: resolveCrewEmblem(c.emblem),
      color: c.color || CREW_COLORS[0],
      description: c.description || '',
      weeklyPoints: c.weeklyPoints || 0,
      totalPoints: c.totalPoints || 0,
      exactBoostCount: c.boostCount || 0,
    });
  }, [selectedCrewId, crewsList]);

  // Connect dedicated Admin Socket.IO observer when logged into AdminPanel
  useEffect(() => {
    if (!adminToken) {
      if (adminSocketRef.current) {
        adminSocketRef.current.disconnect();
        adminSocketRef.current = null;
      }
      return;
    }

    const sock = io(SERVER_BASE || undefined, { transports: ['websocket', 'polling'] });
    sock.on('connect', () => {
      sock.emit('admin:auth', { adminToken });
    });
    sock.on('market:offer_sync', (offer: MarketplaceOffer) => {
      setSpectateOffer(offer);
    });
    sock.on('market:offer_kicked', (d: { offerId?: string; reason?: string }) => {
      setSpectateOffer(cur => (!cur || cur.offerId === d?.offerId ? null : cur));
      if (d?.reason) flash(d.reason);
    });
    sock.on('market:offer_completed', (d: { withUsername?: string }) => {
      setSpectateOffer(null);
      flash(`Trade completed (${d?.withUsername || ''})`);
      loadAll(adminToken).catch(() => {});
    });
    sock.on('admin:bots_state', (payload: AdminBotsStatePayload) => {
      if (payload) setBotsState(payload);
    });
    sock.on('admin:bot_log', (entry: BotLogEntry) => {
      if (!entry) return;
      setBotsState(prev => {
        if (!prev) return prev;
        const nextLogs = [entry, ...(prev.logs || []).filter(x => x.id !== entry.id)].slice(0, 200);
        return { ...prev, logs: nextLogs };
      });
    });
    sock.on('admin:reputation_review_new', (rev: TradeReputationReview) => {
      if (!rev) return;
      sound.challengeAlert();
      setReputationReviews(prev => [rev, ...prev.filter(x => x.id !== rev.id)]);
      flash(`🔔 New ${rev.vote.toUpperCase()} review: ${rev.reporterUsername} → ${rev.targetUsername}`);
    });
    sock.on('admin:reputation_reviews_updated', () => {
      apiFetch<{ reviews: TradeReputationReview[] }>('/api/admin/reputation-reviews', { token: adminToken })
        .then(res => {
          if (res?.reviews) setReputationReviews(res.reviews);
        })
        .catch(() => {});
    });
    adminSocketRef.current = sock;

    return () => {
      sock.disconnect();
      adminSocketRef.current = null;
    };
  }, [adminToken, loadAll]);

  async function handleAuth(e: React.FormEvent) {
    e.preventDefault();
    setErr('');
    try {
      const res = await apiFetch<{
        token: string;
        actor?: string;
        rank?: UserRank;
        permissions?: AdminCommandPermission[];
        isMaster?: boolean;
      }>('/api/admin/login', {
        method: 'POST',
        body: { passcode, playerToken: playerToken || undefined },
      });
      const resolvedActor = res.actor || 'ADMIN';
      const resolvedRank = res.rank || 'owner';
      const resolvedPerms = Array.isArray(res.permissions) ? res.permissions : [];
      const resolvedMaster = res.isMaster !== false;
      setAdminToken(res.token);
      setAdminActor(resolvedActor);
      setStaffRank(resolvedRank);
      setStaffPerms(resolvedPerms);
      setIsMasterSession(resolvedMaster);
      onAdminSessionChange?.({ token: res.token, actor: resolvedActor, lastActivity: Date.now() });
      await loadAll(res.token, {
        perms: resolvedPerms,
        isUnrestricted: resolvedMaster || isSuperStaffRank(resolvedRank),
      });
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Authentication failed');
    }
  }

  async function handleStaffSsoLogin() {
    if (!playerToken) return;
    setErr('');
    try {
      const res = await apiFetch<{
        token: string;
        actor?: string;
        rank?: UserRank;
        permissions?: AdminCommandPermission[];
        isMaster?: boolean;
      }>('/api/admin/staff-session', {
        method: 'POST',
        body: { playerToken },
      });
      const resolvedActor = res.actor || 'STAFF';
      const resolvedRank = res.rank || 'admin';
      const resolvedPerms = Array.isArray(res.permissions) ? res.permissions : [];
      const resolvedMaster = Boolean(res.isMaster);
      setAdminToken(res.token);
      setAdminActor(resolvedActor);
      setStaffRank(resolvedRank);
      setStaffPerms(resolvedPerms);
      setIsMasterSession(resolvedMaster);
      onAdminSessionChange?.({ token: res.token, actor: resolvedActor, lastActivity: Date.now() });
      await loadAll(res.token, {
        perms: resolvedPerms,
        isUnrestricted: resolvedMaster || isSuperStaffRank(resolvedRank),
      });
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Staff access denied');
    }
  }

  async function handleRunCommand(e: React.FormEvent) {
    e.preventDefault();
    if (!adminToken || !cmdInput.trim() || cmdBusy) return;
    setCmdBusy(true);
    try {
      const res = await apiFetch<{ success: boolean; message?: string }>('/api/admin/command', {
        method: 'POST',
        token: adminToken,
        body: { command: cmdInput.trim() },
      });
      flash(res.message || 'Command executed!');
      setCmdInput('');
      await loadAll(adminToken);
    } catch (errVal) {
      flash(errVal instanceof Error ? errVal.message : 'Command failed');
    } finally {
      setCmdBusy(false);
    }
  }

  function openRankAccessPopup(player: AdminPlayerRow, nextRankOverride?: UserRank) {
    const targetRank = nextRankOverride ?? player.rank;
    const isChangingRank = nextRankOverride !== undefined && nextRankOverride !== player.rank;
    const initialPerms = isChangingRank
      ? [...(DEFAULT_RANK_PERMISSION_PRESETS[targetRank] || [])]
      : player.adminPermissions && player.adminPermissions.length > 0
        ? [...player.adminPermissions]
        : [...(DEFAULT_RANK_PERMISSION_PRESETS[targetRank] || [])];
    setRankPopup({
      username: player.username,
      playerId: player.playerId,
      previousRank: player.rank,
      rank: targetRank,
      adminPermissions: initialPerms,
      passcode: '',
      busy: false,
      error: '',
    });
  }

  async function submitRankAccessPopup(e: React.FormEvent) {
    e.preventDefault();
    if (!rankPopup || !adminToken || rankPopup.busy) return;
    if (!rankPopup.passcode.trim()) {
      setRankPopup(cur => (cur ? { ...cur, error: 'Please enter the Master Admin Panel password to confirm.' } : null));
      return;
    }
    setRankPopup(cur => (cur ? { ...cur, busy: true, error: '' } : null));
    try {
      const res = await apiFetch<{ success: boolean; user: AdminPlayerRow }>('/api/admin/player/staff-permissions', {
        method: 'POST',
        token: adminToken,
        body: {
          username: rankPopup.username,
          rank: rankPopup.rank,
          adminPermissions: rankPopup.adminPermissions,
          adminPasscode: rankPopup.passcode,
        },
      });
      if (editing && editing.username.toLowerCase() === rankPopup.username.toLowerCase()) {
        setEditing(cur =>
          cur
            ? {
                ...cur,
                rank: res.user?.rank ?? rankPopup.rank,
                adminPermissions: res.user?.adminPermissions ?? rankPopup.adminPermissions,
              }
            : null,
        );
      }
      const savedName = rankPopup.username;
      const savedRank = res.user?.rank ?? rankPopup.rank;
      setRankPopup(null);
      flash(`Updated ${savedName} -> ${savedRank.toUpperCase()} (password verified)`);
      await loadAll(adminToken);
    } catch (errVal) {
      const msg = errVal instanceof Error ? errVal.message : 'Failed to verify password or update access';
      setRankPopup(cur => (cur ? { ...cur, busy: false, error: msg } : null));
    }
  }

  async function grantOrRevoke(username: string, kind: string, itemId: string, revoke = false) {
    if (!adminToken) return;
    const ep = revoke ? '/api/admin/player/revoke-item' : '/api/admin/player/grant-item';
    await apiFetch(ep, {
      method: 'POST',
      token: adminToken,
      body: { username, kind, itemId },
    });
    flash(revoke ? `Revoked ${itemId} from ${username}` : `Granted ${itemId} to ${username}`);
    await loadAll(adminToken);
  }

  async function giveCoins(username: string, gold: number, blue = 0) {
    if (!adminToken) return;
    await apiFetch('/api/admin/player/give-coins', {
      method: 'POST',
      token: adminToken,
      body: { username, gold, blue },
    });
    flash(`Credited ${username}`);
    loadAll(adminToken);
  }

  async function toggleMute(username: string) {
    if (!adminToken) return;
    await apiFetch('/api/admin/player/toggle-mute', { method: 'POST', token: adminToken, body: { username } });
    loadAll(adminToken);
  }

  async function toggleBan(username: string) {
    if (!adminToken) return;
    await apiFetch('/api/admin/player/toggle-ban', { method: 'POST', token: adminToken, body: { username } });
    loadAll(adminToken);
  }

  async function kickPlayer(username: string) {
    if (!adminToken) return;
    await apiFetch('/api/admin/player/kick', { method: 'POST', token: adminToken, body: { username } });
    flash(`Kicked ${username}`);
    loadAll(adminToken);
  }

  async function deletePlayer(username: string) {
    if (!adminToken) return;
    await apiFetch('/api/admin/player/delete', { method: 'POST', token: adminToken, body: { username } });
    flash(`Deleted ${username}`);
    loadAll(adminToken);
  }

  async function openPlayerActivity(username: string) {
    if (!adminToken) return;
    setPlayerActivity({ loading: true, username });
    try {
      const data = await apiFetch<PlayerActivityDetailsPayload>(
        `/api/admin/player/details/${encodeURIComponent(username)}`,
        { token: adminToken },
      );
      setPlayerActivity({ loading: false, username, data });
    } catch (e) {
      setPlayerActivity({
        loading: false,
        username,
        error: e instanceof Error ? e.message : 'Failed to load player activity',
      });
    }
  }

  async function ipBanPlayer(opts: { ip?: string; username?: string; reason?: string }) {
    if (!adminToken) return;
    try {
      const res = await apiFetch<{ bannedIp: string; bannedIps: IpBanEntry[]; kickedCount: number }>(
        '/api/admin/player/ip-ban',
        {
          method: 'POST',
          token: adminToken,
          body: {
            ip: opts.ip || undefined,
            username: opts.username || undefined,
            reason: opts.reason || 'IP Banned by administrator.',
            alsoBanAccount: true,
          },
        },
      );
      setBannedIps(res.bannedIps || []);
      flash(`IP Banned ${res.bannedIp}${opts.username ? ` (${opts.username})` : ''} · Kicked ${res.kickedCount}`);
      await loadAll(adminToken);
      if (inspectRecentPlayer && opts.username && inspectRecentPlayer.username === opts.username) {
        setInspectRecentPlayer(cur => (cur ? { ...cur, banned: true } : cur));
      }
      if (playerActivity?.data && opts.username && playerActivity.username === opts.username) {
        openPlayerActivity(opts.username);
      }
    } catch (e) {
      flash(e instanceof Error ? e.message : 'IP Ban failed');
    }
  }

  async function ipUnban(ip: string) {
    if (!adminToken) return;
    try {
      const res = await apiFetch<{ bannedIps: IpBanEntry[] }>('/api/admin/player/ip-unban', {
        method: 'POST',
        token: adminToken,
        body: { ip },
      });
      setBannedIps(res.bannedIps || []);
      flash(`Unbanned IP ${ip}`);
      await loadAll(adminToken);
    } catch (e) {
      flash(e instanceof Error ? e.message : 'IP Unban failed');
    }
  }

  async function sendBroadcast(e: React.FormEvent) {
    e.preventDefault();
    if (!adminToken || !announceMsg.trim()) return;
    await apiFetch('/api/admin/announce', {
      method: 'POST',
      token: adminToken,
      body: { message: announceMsg },
    });
    setAnnounceMsg('');
    flash('Broadcast sent to all live players!');
  }

  async function saveItemPrice() {
    if (!adminToken || !priceEdit) return;
    const res = await apiFetch<{ catalog?: CatalogSyncPayload }>('/api/admin/item/upsert', {
      method: 'POST',
      token: adminToken,
      body: priceEdit,
    });
    if (res.catalog) applyCatalogState(res.catalog);
    setPriceEdit(null);
    flash('Economy price updated & synced live!');
    loadAll(adminToken);
  }

  async function uploadPngField(
    file: File | undefined,
    prefix: string,
    fieldKey: string,
    onUrl: (url: string) => void,
  ) {
    if (!file || !adminToken) return;
    setUploadingField(fieldKey);
    try {
      const dataUrl = await fileToDataUrl(file);
      const res = await apiFetch<{ url: string }>('/api/admin/upload-png', {
        method: 'POST',
        token: adminToken,
        body: { dataUrl, prefix },
      });
      onUrl(res.url);
      flash('Uploaded image!');
    } catch (e) {
      flash(e instanceof Error ? e.message : 'Image upload failed');
    } finally {
      setUploadingField(null);
    }
  }

  async function handleCreateSkin(e: React.FormEvent) {
    e.preventDefault();
    if (!adminToken) return;
    try {
      const cleanId =
        skinId.trim().toLowerCase().replace(/[^a-z0-9_-]/g, '_') ||
        skinName.trim().toLowerCase().replace(/[^a-z0-9_-]/g, '_');
      if (!cleanId || !skinName.trim()) {
        flash('Provide a valid Skin ID and Name.');
        return;
      }
      const res = await apiFetch<{ catalog: CatalogSyncPayload }>('/api/admin/catalog/add-item', {
        method: 'POST',
        token: adminToken,
        body: {
          id: cleanId,
          kind: 'skin',
          name: skinName.trim(),
          price: Number(skinPrice) || 0,
          currency: skinCurrency,
          rarity: skinRarity,
          bonus: skinBonus.trim() || undefined,
          notForSale: skinNotForSale,
          color: skinColor,
          accent: skinAccent,
          skinKind: shopImageUrl ? 'cube_png' : 'cube_custom',
          imageUrl: shopImageUrl || undefined,
          shopImageUrl: shopImageUrl || undefined,
          menuImageUrl: menuImageUrl || undefined,
          marketImageUrl: marketImageUrl || undefined,
        },
      });
      applyCatalogState(res.catalog);
      flash(`Saved skin "${skinName.trim()}"! Click "Reload All Players" to refresh everyone.`);
      setSkinId('');
      setSkinName('');
      setSkinBonus('');
      setSkinNotForSale(false);
      setShopImageUrl('');
      setMenuImageUrl('');
      setMarketImageUrl('');
      loadAll(adminToken);
    } catch (errVal) {
      flash(errVal instanceof Error ? errVal.message : 'Failed to save skin');
    }
  }

  async function handleCreateAccessoryOrBg(e: React.FormEvent) {
    e.preventDefault();
    if (!adminToken) return;
    try {
      const cleanId =
        itemId.trim().toLowerCase().replace(/[^a-z0-9_-]/g, '_') ||
        itemName.trim().toLowerCase().replace(/[^a-z0-9_-]/g, '_');
      if (!cleanId || !itemName.trim()) {
        flash('Provide a valid Item ID and Name.');
        return;
      }
      const res = await apiFetch<{ catalog: CatalogSyncPayload }>('/api/admin/catalog/add-item', {
        method: 'POST',
        token: adminToken,
        body: {
          id: cleanId,
          kind: itemKind,
          name: itemName.trim(),
          price: Number(itemPrice) || 0,
          currency: itemCurrency,
          rarity: itemRarity,
          bonus: itemBonus.trim() || undefined,
          notForSale: itemNotForSale,
          color: itemColor,
          accent: itemAccent,
          imageUrl: itemImgUrl || undefined,
          ...(itemKind === 'bg'
            ? {
                skyTop: bgSkyTop,
                skyBottom: bgSkyBottom,
                sunColor: bgSunColor,
                mountainColor: bgMountainColor,
                hillBack: bgHillBack,
                hillFront: bgHillFront,
                trackColor: bgTrackColor,
              }
            : {}),
        },
      });
      applyCatalogState(res.catalog);
      flash(`Saved ${itemKind} "${itemName.trim()}"!`);
      setItemId('');
      setItemName('');
      setItemBonus('');
      setItemNotForSale(false);
      setItemImgUrl('');
      loadAll(adminToken);
    } catch (errVal) {
      flash(errVal instanceof Error ? errVal.message : 'Failed to save item');
    }
  }

  async function handleSaveOffset() {
    if (!adminToken || !offItemId) return;
    try {
      const res = await apiFetch<{ catalog: CatalogSyncPayload }>('/api/admin/catalog/update-offset', {
        method: 'POST',
        token: adminToken,
        body: {
          kind: offCat,
          id: offItemId,
          offsetX: Number(offX) || 0,
          offsetY: Number(offY) || 0,
          scale: Number(offScale) || 1,
          scaleX: Number(offScaleX) || 1,
          scaleY: Number(offScaleY) || 1,
          topScale: Number(offTopScale) || 1,
          bottomScale: Number(offBottomScale) || 1,
          flipX: Boolean(offFlipX),
          rotation: Number(offRotation) || 0,
          imageUrl: offImgUrl.trim() || undefined,
        },
      });
      applyCatalogState(res.catalog);
      flash(`Saved offset & warp for ${offCat}:${offItemId} across all players!`);
      loadAll(adminToken);
    } catch (errVal) {
      flash(errVal instanceof Error ? errVal.message : 'Failed to save offset');
    }
  }

  async function handleToggleNotForSale(kind: string, id: string) {
    if (!adminToken) return;
    try {
      const res = await apiFetch<{ notForSale: boolean; catalog: CatalogSyncPayload }>(
        '/api/admin/catalog/toggle-not-for-sale',
        {
          method: 'POST',
          token: adminToken,
          body: { kind, id },
        },
      );
      applyCatalogState(res.catalog);
      flash(`${kind}:${id} is now ${res.notForSale ? 'NOT FOR SALE (Exclusive)' : 'Listed in Shop'}`);
      loadAll(adminToken);
    } catch (errVal) {
      flash(errVal instanceof Error ? errVal.message : 'Failed to toggle sale status');
    }
  }

  function handleLoadItemIntoEditor(kind: string, id: string) {
    const ov = stats?.customPrices[`${kind}:${id}`];
    if (kind === 'frame') {
      setTab('avatar-frames');
      flash('Opened Avatar Frames studio to edit this frame.');
      return;
    }
    if (kind === 'skin') {
      const s = getEffectiveSkins().find(x => x.id === id);
      if (!s) return;
      setSkinId(s.id);
      setSkinName(s.name);
      setSkinPrice(ov ? ov.price : s.price);
      setSkinCurrency(ov ? ov.currency : s.currency);
      setSkinRarity(s.rarity);
      setSkinBonus(s.bonus || '');
      setSkinColor(s.color || '#38bdf8');
      setSkinAccent(s.accent || '#0f172a');
      setSkinNotForSale(Boolean(s.notForSale));
      setShopImageUrl(s.shopImageUrl || s.imageUrl || '');
      setMenuImageUrl(s.menuImageUrl || '');
      setMarketImageUrl(s.marketImageUrl || '');
      flash(`Loaded skin "${s.name}" into editor above — click Save to apply!`);
    } else if (kind === 'bg') {
      const b = getEffectiveBgs().find(x => x.id === id);
      if (!b) return;
      setItemKind('bg');
      setItemId(b.id);
      setItemName(b.name);
      setItemPrice(ov ? ov.price : b.price);
      setItemCurrency(ov ? ov.currency : b.currency);
      setItemRarity(b.rarity);
      setItemBonus('');
      setItemNotForSale(Boolean(b.notForSale));
      setItemImgUrl(b.imageUrl || '');
      setBgSkyTop(b.skyTop);
      setBgSkyBottom(b.skyBottom);
      setBgSunColor(b.sunColor);
      setBgMountainColor(b.mountainColor);
      setBgHillBack(b.hillBack);
      setBgHillFront(b.hillFront);
      setBgTrackColor(b.trackColor);
      flash(`Loaded background "${b.name}" into editor above!`);
    } else {
      const cat = kind as OutfitCategory;
      const it = getEffectiveItems()[cat]?.find(x => x.id === id);
      if (!it) return;
      setItemKind(cat);
      setItemId(it.id);
      setItemName(it.name);
      setItemPrice(ov ? ov.price : it.price);
      setItemCurrency(ov ? ov.currency : it.currency);
      setItemRarity(it.rarity);
      setItemBonus(it.bonus || '');
      setItemColor(it.color || '#facc15');
      setItemAccent(it.accent || '#0f172a');
      setItemNotForSale(Boolean(it.notForSale));
      setItemImgUrl(it.imageUrl || '');
      setOffCat(cat);
      setOffItemId(it.id);
      flash(`Loaded "${it.name}" into Accessory Editor + Sprite Fixer!`);
    }
    itemsSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  async function exportCatalogBundle() {
    if (!adminToken) return;
    try {
      const data = await apiFetch<unknown>('/api/admin/catalog/export', { token: adminToken });
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `ballrun-custom-items-bundle-${Date.now()}.json`;
      a.click();
      URL.revokeObjectURL(url);
      flash('Exported Custom Items + PNGs Bundle!');
    } catch (errVal) {
      flash(errVal instanceof Error ? errVal.message : 'Export failed');
    }
  }

  function importCatalogBundle(mode: 'merge' | 'replace') {
    if (!adminToken) return;
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.json';
    input.onchange = async () => {
      const file = input.files?.[0];
      if (!file) return;
      try {
        const text = await file.text();
        const res = await apiFetch<{ customCount?: number; uploadsRestored?: number; catalog?: CatalogSyncPayload }>(
          '/api/admin/catalog/import',
          {
            method: 'POST',
            token: adminToken,
            body: { bundle: JSON.parse(text), mode },
          },
        );
        if (res.catalog) applyCatalogState(res.catalog);
        flash(`Imported ${res.customCount ?? 0} custom item(s) & ${res.uploadsRestored ?? 0} PNG(s) (${mode})!`);
        loadAll(adminToken);
      } catch (errVal) {
        flash(errVal instanceof Error ? errVal.message : 'Invalid bundle JSON');
      }
    };
    input.click();
  }

  async function handleRemoveCatalogItem(kind: string, id: string) {
    if (!adminToken) return;
    try {
      const res = await apiFetch<{ affectedCount: number; catalog: CatalogSyncPayload }>('/api/admin/catalog/remove-item', {
        method: 'POST',
        token: adminToken,
        body: { kind, id },
      });
      applyCatalogState(res.catalog);
      setConfirmRemoveCatalogKey(null);
      flash(`Deleted ${kind}:${id} (cleaned ${res.affectedCount} player DB record(s)).`);
      loadAll(adminToken);
    } catch (errVal) {
      flash(errVal instanceof Error ? errVal.message : 'Failed to remove item');
    }
  }

  async function handleForceReloadAll() {
    if (!adminToken || reloadingAll) return;
    setReloadingAll(true);
    try {
      const res = await apiFetch<{ notifiedSockets: number }>('/api/admin/force-reload', {
        method: 'POST',
        token: adminToken,
      });
      flash(`Force reload sent to ${res.notifiedSockets} connected socket(s)!`);
    } catch (errVal) {
      flash(errVal instanceof Error ? errVal.message : 'Force reload failed');
    } finally {
      setReloadingAll(false);
    }
  }

  async function resolveReport(id: string) {
    if (!adminToken) return;
    await apiFetch('/api/admin/report/resolve', { method: 'POST', token: adminToken, body: { id } });
    loadAll(adminToken);
  }

  async function saveSettings() {
    if (!adminToken) return;
    await apiFetch('/api/admin/settings/update', {
      method: 'POST',
      token: adminToken,
      body: settings,
    });
    flash('Server settings saved!');
    loadAll(adminToken);
  }

  async function handleLoadingBgUpload(file: File | null | undefined) {
    if (!file || !adminToken) return;
    try {
      const dataUrl = await fileToDataUrl(file);
      const res = await apiFetch<{ url: string; settings?: ServerSettings }>(
        '/api/admin/settings/loading-bg/upload',
        {
          method: 'POST',
          token: adminToken,
          body: { dataUrl },
        },
      );
      if (res?.url) {
        setSettings(prev => ({
          ...prev,
          loadingBackgroundUrl: res.url,
          ...(res.settings || {}),
        }));
        flash('Loading screen background uploaded & applied live!');
      }
    } catch (e) {
      flash(e instanceof Error ? e.message : 'Failed to upload loading background');
    }
  }

  async function exportDb() {
    if (!adminToken) return;
    const data = await apiFetch<unknown>('/api/admin/db/export', { token: adminToken });
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `ballrun-db-${Date.now()}.json`;
    a.click();
    URL.revokeObjectURL(url);
  }

  function importDb() {
    if (!adminToken) return;
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.json';
    input.onchange = async () => {
      const file = input.files?.[0];
      if (!file) return;
      const text = await file.text();
      await apiFetch('/api/admin/db/import', {
        method: 'POST',
        token: adminToken,
        body: { data: JSON.parse(text) },
      });
      flash('Database imported!');
      loadAll(adminToken);
    };
    input.click();
  }

  async function resetDb() {
    if (!adminToken) return;
    await apiFetch('/api/admin/db/reset', { method: 'POST', token: adminToken });
    setConfirmResetDb(false);
    flash('Database reset to fresh state.');
    loadAll(adminToken);
  }

  async function handleMigrateToSupabase() {
    if (!adminToken || supabaseBusy) return;
    setSupabaseBusy(true);
    try {
      const res = await apiFetch<{
        ok: boolean;
        migratedProfiles?: number;
        error?: string;
        status?: typeof dbStatus;
      }>('/api/admin/supabase/migrate', {
        method: 'POST',
        token: adminToken,
      });
      if (res.status) setDbStatus(res.status);
      flash(`Migrated ${res.migratedProfiles ?? 0} profile(s) & full game data to Supabase!`);
      await loadAll(adminToken);
    } catch (errVal) {
      flash(errVal instanceof Error ? errVal.message : 'Supabase migration failed');
    } finally {
      setSupabaseBusy(false);
    }
  }

  async function handleReloadFromSupabase() {
    if (!adminToken || supabaseBusy) return;
    setSupabaseBusy(true);
    try {
      const res = await apiFetch<{ ok: boolean; status: NonNullable<typeof dbStatus> }>(
        '/api/admin/supabase/reload',
        {
          method: 'POST',
          token: adminToken,
        },
      );
      setDbStatus(res.status);
      flash(
        res.ok
          ? `Reloaded ${res.status.counts.profiles} profile(s) live from Supabase (${res.status.mode})!`
          : res.status.lastError || 'Supabase env vars not set — running in ephemeral memory preview.',
      );
      await loadAll(adminToken);
    } catch (errVal) {
      flash(errVal instanceof Error ? errVal.message : 'Reload from Supabase failed');
    } finally {
      setSupabaseBusy(false);
    }
  }

  async function handleAdminLogout() {
    if (adminToken) {
      await apiFetch('/api/admin/logout', { method: 'POST', token: adminToken }).catch(() => {});
      setAdminToken(null);
      onAdminSessionChange?.(null);
      setPasscode('');
    }
    onBack();
  }

  async function toggleRoomLock(roomId: string) {
    if (!adminToken) return;
    const res = await apiFetch<{ locked: boolean }>('/api/admin/rooms/toggle-lock', {
      method: 'POST',
      token: adminToken,
      body: { roomId },
    });
    flash(`${roomId} is now ${res.locked ? 'LOCKED 🔒' : 'UNLOCKED 🔓'}`);
    loadAll(adminToken);
  }

  async function toggleStationLock(stationKey: OpenWorldStationKey) {
    if (!adminToken) return;
    try {
      const res = await apiFetch<{
        station: string;
        locked: boolean;
        lockedStations: Record<string, boolean>;
      }>('/api/admin/world/station-lock', {
        method: 'POST',
        token: adminToken,
        body: { station: stationKey },
      });
      flash(`Station [${stationKey.toUpperCase()}] is now ${res.locked ? 'LOCKED 🔒' : 'UNLOCKED 🔓'}`);
      setSettings(prev => ({
        ...prev,
        lockedStations: res.lockedStations,
      }));
      setWorldState(prev => (prev ? { ...prev, lockedStations: res.lockedStations } : prev));
      loadAll(adminToken);
    } catch (err) {
      flash(err instanceof Error ? err.message : 'Station lock failed');
    }
  }

  async function banUserInRoom(e: React.FormEvent) {
    e.preventDefault();
    if (!adminToken || !banUsername.trim() || !banRoomId) return;
    try {
      await apiFetch('/api/admin/rooms/ban-user', {
        method: 'POST',
        token: adminToken,
        body: { roomId: banRoomId, username: banUsername.trim() },
      });
      flash(`Banned ${banUsername.trim()} from ${banRoomId}`);
      setBanUsername('');
      loadAll(adminToken);
    } catch (errVal) {
      flash(errVal instanceof Error ? errVal.message : 'Room ban failed');
    }
  }

  async function unbanUserInRoom(roomId: string, username: string) {
    if (!adminToken) return;
    try {
      await apiFetch('/api/admin/rooms/unban-user', {
        method: 'POST',
        token: adminToken,
        body: { roomId, username },
      });
      flash(`Unbanned ${username} from ${roomId}`);
      loadAll(adminToken);
    } catch (errVal) {
      flash(errVal instanceof Error ? errVal.message : 'Unban failed');
    }
  }

  async function clearAllChats() {
    if (!adminToken) return;
    await apiFetch('/api/admin/chat/clear', { method: 'POST', token: adminToken });
    flash('Cleared all live Marketplace & Race chats!');
  }

  async function sendOnlineBonus(e: React.FormEvent) {
    e.preventDefault();
    if (!adminToken) return;
    const res = await apiFetch<{ count: number }>('/api/admin/event/bonus-online', {
      method: 'POST',
      token: adminToken,
      body: { gold: bonusGold, blue: bonusBlue, packs: bonusPacks },
    });
    flash(`Sent event bonus to ${res.count} online player(s)!`);
    loadAll(adminToken);
  }

  async function updateLevelFlag(levelId: string, patch: { topRated?: boolean; hardest?: boolean; published?: boolean }) {
    if (!adminToken) return;
    await apiFetch('/api/admin/levels/update', {
      method: 'POST',
      token: adminToken,
      body: { levelId, ...patch },
    });
    flash('Level updated!');
    loadAll(adminToken);
  }

  async function deleteLevelAdmin(levelId: string) {
    if (!adminToken) return;
    await apiFetch('/api/admin/levels/delete', {
      method: 'POST',
      token: adminToken,
      body: { levelId },
    });
    flash('Level deleted!');
    loadAll(adminToken);
  }

  async function decideReputationReview(
    reviewId: string,
    action: 'approve_trust' | 'approve_scam' | 'penalize_reporter' | 'reject',
  ) {
    if (!adminToken) return;
    setReviewBusyId(reviewId);
    try {
      const res = await apiFetch<{ reviews?: TradeReputationReview[] }>(
        '/api/admin/reputation-reviews/decide',
        {
          method: 'POST',
          token: adminToken,
          body: { reviewId, action },
        },
      );
      sound.buy();
      if (res?.reviews) setReputationReviews(res.reviews);
      flash(
        action === 'approve_trust'
          ? 'Approved +1 Trust Point!'
          : action === 'approve_scam'
            ? 'Approved +1 Scam Point on target!'
            : action === 'penalize_reporter'
              ? 'Penalized false reporter (+1 Scam Point)!'
              : 'Review dismissed.',
      );
      loadAll(adminToken).catch(() => {});
    } catch (e) {
      sound.errorBuzz();
      flash(e instanceof Error ? e.message : 'Failed to decide review');
    } finally {
      setReviewBusyId(null);
    }
  }

  const pendingReviewsCount = reputationReviews.filter(r => r.status === 'pending').length;

  const effectiveSkins = getEffectiveSkins();
  const effectiveBgs = getEffectiveBgs();
  const effectiveItems = getEffectiveItems();

  const economyCatalog = [
    ...effectiveSkins.map(s => ({
      kind: 'skin',
      id: s.id,
      name: s.name,
      price: s.price,
      currency: s.currency,
      rarity: s.rarity,
      color: s.color,
      notForSale: Boolean(s.notForSale),
    })),
    ...effectiveBgs.map(b => ({
      kind: 'bg',
      id: b.id,
      name: b.name,
      price: b.price,
      currency: b.currency,
      rarity: b.rarity,
      color: b.skyBottom,
      notForSale: Boolean(b.notForSale),
    })),
    ...getEffectiveAvatarFrames().map(f => ({
      kind: 'frame',
      id: f.id,
      name: f.name,
      price: f.price,
      currency: f.currency,
      rarity: (f.rarity || 'rare') as Rarity,
      color: f.borderColor || '#38bdf8',
      notForSale: Boolean(f.notForSale),
    })),
    ...OUTFIT_CATEGORIES.flatMap(cat =>
      effectiveItems[cat].map(it => ({
        kind: cat,
        id: it.id,
        name: it.name,
        price: it.price,
        currency: it.currency,
        rarity: it.rarity,
        color: it.color,
        notForSale: Boolean(it.notForSale),
      })),
    ),
  ];

  const offsetItemsList = effectiveItems[offCat] || [];

  const grantOptions: Array<{
    id: string;
    name: string;
    rarity: Rarity;
    color?: string;
    bgImg?: string;
    skyTop?: string;
    skyBottom?: string;
    hillFront?: string;
  }> =
    grantKind === 'pack'
      ? getEffectiveMysteryPacks(false).map(p => ({
          id: p.id,
          name: `${p.name} (${p.category})`,
          rarity: (p.category === 'ultra' ? 'legendary' : p.category === 'event' ? 'event' : p.category === 'rare' ? 'rare' : p.category === 'prem' ? 'epic' : 'normal') as Rarity,
          color: p.color,
        }))
      : grantKind === 'skin'
        ? effectiveSkins.map(s => ({ id: s.id, name: s.name, rarity: s.rarity, color: s.color }))
        : grantKind === 'bg'
          ? effectiveBgs.map(b => ({
              id: b.id,
              name: b.name,
              rarity: b.rarity,
              bgImg: b.imageUrl,
              skyTop: b.skyTop,
              skyBottom: b.skyBottom,
              hillFront: b.hillFront,
            }))
          : grantKind === 'dog'
            ? DOGS.filter(d => d.id !== 'none').map(d => ({
                id: d.id,
                name: d.name,
                rarity: (d.currency === 'blue' ? 'rare' : 'normal') as Rarity,
                color: d.color,
              }))
            : (effectiveItems[grantKind as OutfitCategory] || []).map(i => ({
                id: i.id,
                name: i.name,
                rarity: i.rarity,
                color: i.color,
              }));

  const bannedIpSet = new Set(bannedIps.map(b => b.ip));

  function renderCatalogThumb(kind: TradeItemRef['kind'], id: string, size = 34) {
    if (kind === 'pack') {
      const pDef = getMysteryPackDef(id);
      return (
        <img
          src={resolveServerUrl(pDef.imageUrl || MYSTERY_PACK_IMAGE_URL)}
          alt={pDef.name || 'Mystery Pack'}
          crossOrigin="anonymous"
          decoding="async"
          referrerPolicy="no-referrer"
          style={{ width: size, height: size, borderColor: pDef.color || '#f59e0b' }}
          className="rounded-lg object-cover border shrink-0"
        />
      );
    }
    if (kind === 'skin') {
      return <SkinThumb skinId={id} size={size} />;
    }
    if (kind === 'bg') {
      const bg = effectiveBgs.find(b => b.id === id);
      if (bg?.imageUrl) {
        return (
          <img
            src={bg.imageUrl}
            alt={bg.name}
            style={{ width: size, height: size }}
            className="rounded-lg object-cover border border-white/30 shrink-0"
          />
        );
      }
      return (
        <div
          style={{
            width: size,
            height: size,
            background: bg
              ? `linear-gradient(180deg, ${bg.skyTop} 0%, ${bg.skyBottom} 62%, ${bg.hillFront} 100%)`
              : '#1e293b',
          }}
          className="rounded-lg border border-white/30 shrink-0"
        />
      );
    }
    if (kind === 'dog') {
      const dog = DOGS.find(d => d.id === id);
      return (
        <div
          style={{ width: size, height: size, backgroundColor: dog?.color || '#334155' }}
          className="rounded-lg border border-white/30 flex items-center justify-center text-base shrink-0"
          title={dog?.name || id}
        >
          🐕
        </div>
      );
    }
    if ((kind as string) === 'frame') {
      const f = getEffectiveAvatarFrames().find(x => x.id === id);
      return (
        <div
          style={{
            width: size,
            height: size,
            borderColor: f?.borderColor || '#38bdf8',
            boxShadow: f?.glowColor ? `0 0 10px ${f.glowColor}` : undefined,
          }}
          className={`rounded-lg bg-slate-800 border-2 flex items-center justify-center overflow-hidden shrink-0 ${f?.ringClass || ''}`}
          title={f?.name || id}
        >
          {f?.imageUrl ? (
            <img src={f.imageUrl} alt={f.name} className="w-full h-full object-cover" />
          ) : (
            <span className="text-xs">🖼️</span>
          )}
        </div>
      );
    }
    return <ItemThumb category={kind as OutfitCategory} itemId={id} size={size} />;
  }

  // ---------- ADMIN RUN CREWS & LIVE BIDDING HANDLERS ----------
  const selectedCrew = crewsList.find(c => c.id === selectedCrewId) || null;
  const filteredCrews = crewsList.filter(c => {
    const q = crewSearch.trim().toLowerCase();
    if (!q) return true;
    return (
      c.name.toLowerCase().includes(q) ||
      c.tag.toLowerCase().includes(q) ||
      c.leaderUsername.toLowerCase().includes(q)
    );
  });

  async function adminPatchCrew(
    crewId: string,
    patch: {
      name?: string;
      tag?: string;
      emblem?: string;
      color?: string;
      description?: string;
      weeklyPoints?: number;
      totalPoints?: number;
      leaderUsername?: string;
      memberRole?: { username: string; role: 'admin' | 'mod' | 'member' };
      kickUsername?: string;
      approveRequestUsername?: string;
      rejectRequestUsername?: string;
    },
    successMsg: string,
  ) {
    if (!adminToken || crewAdminBusy) return;
    setCrewAdminBusy(true);
    onAdminActivity?.();
    try {
      const res = await apiFetch<{ crews: RunCrew[]; deleted?: boolean }>('/api/admin/crews/update', {
        method: 'POST',
        token: adminToken,
        body: { crewId, patch },
      });
      if (Array.isArray(res.crews)) {
        setCrewsList(res.crews);
        if (res.deleted) setSelectedCrewId(res.crews[0]?.id || '');
      }
      flash(successMsg);
    } catch (e) {
      flash(e instanceof Error ? e.message : 'Crew update failed');
    } finally {
      setCrewAdminBusy(false);
    }
  }

  async function adminBoostSelectedCrew(crewId: string, payload: { addBoosts?: number; exactBoostCount?: number }, label: string) {
    if (!adminToken || crewAdminBusy) return;
    setCrewAdminBusy(true);
    onAdminActivity?.();
    try {
      const res = await apiFetch<{ crews: RunCrew[] }>('/api/admin/crews/boost', {
        method: 'POST',
        token: adminToken,
        body: { crewId, ...payload },
      });
      if (Array.isArray(res.crews)) setCrewsList(res.crews);
      flash(label);
    } catch (e) {
      flash(e instanceof Error ? e.message : 'Boost update failed');
    } finally {
      setCrewAdminBusy(false);
    }
  }

  async function adminDeleteSelectedCrew(crewId: string) {
    if (!adminToken || crewAdminBusy) return;
    setCrewAdminBusy(true);
    onAdminActivity?.();
    try {
      const res = await apiFetch<{ crews: RunCrew[] }>('/api/admin/crews/delete', {
        method: 'POST',
        token: adminToken,
        body: { crewId },
      });
      if (Array.isArray(res.crews)) {
        setCrewsList(res.crews);
        setSelectedCrewId(res.crews[0]?.id || '');
      }
      setConfirmDeleteCrewId(null);
      flash('Run Crew permanently deleted.');
    } catch (e) {
      flash(e instanceof Error ? e.message : 'Failed to delete crew');
    } finally {
      setCrewAdminBusy(false);
    }
  }

  // Bidding Catalog Items list for Admin Live Bidding Picker
  const biddingAllCatalogEntries: Array<{
    kind: TradeItemRef['kind'];
    id: string;
    name: string;
    rarity: Rarity;
  }> = [
    ...effectiveSkins.map(s => ({ kind: 'skin' as const, id: s.id, name: s.name, rarity: s.rarity })),
    ...effectiveBgs.map(b => ({ kind: 'bg' as const, id: b.id, name: b.name, rarity: b.rarity })),
    ...OUTFIT_CATEGORIES.flatMap(cat =>
      (effectiveItems[cat] || []).map(it => ({ kind: cat as TradeItemRef['kind'], id: it.id, name: it.name, rarity: it.rarity })),
    ),
    ...getEffectiveMysteryPacks(false).map(p => ({
      kind: 'pack' as const,
      id: p.id,
      name: `${p.name} (${p.category})`,
      rarity: (p.category === 'ultra' ? 'legendary' : p.category === 'event' ? 'event' : p.category === 'rare' ? 'rare' : p.category === 'prem' ? 'epic' : 'normal') as Rarity,
    })),
    ...DOGS.filter(d => d.id !== 'none').map(d => ({
      kind: 'dog' as const,
      id: d.id,
      name: d.name,
      rarity: (d.currency === 'blue' ? 'rare' : 'normal') as Rarity,
    })),
  ];

  const biddingFilteredEntries = biddingAllCatalogEntries.filter(entry => {
    if (biddingPickKind !== 'all' && entry.kind !== biddingPickKind) return false;
    const q = biddingPickerSearch.trim().toLowerCase();
    if (q && !entry.name.toLowerCase().includes(q) && !entry.id.toLowerCase().includes(q)) return false;
    return true;
  });

  const selectedBiddingCatalogItem =
    biddingAllCatalogEntries.find(e => e.id === biddingPickId && (biddingPickKind === 'all' || e.kind === biddingPickKind)) ||
    biddingAllCatalogEntries.find(e => e.id === biddingPickId) ||
    biddingFilteredEntries[0] ||
    null;

  async function saveBiddingMode(mode: 'curated_only' | 'approved_pool') {
    if (!adminToken || biddingBusy) return;
    setBiddingBusy(true);
    onAdminActivity?.();
    try {
      const res = await apiFetch<{ config: BiddingAdminConfig; state: BiddingRoomState }>('/api/admin/bidding/config', {
        method: 'POST',
        token: adminToken,
        body: { mode },
      });
      setBiddingDash({ config: res.config, state: res.state });
      flash(mode === 'curated_only' ? 'Switched to Curated Queue Only (no random drops).' : 'Switched to Queue + Approved Pool Rotation.');
    } catch (e) {
      flash(e instanceof Error ? e.message : 'Failed to update bidding mode');
    } finally {
      setBiddingBusy(false);
    }
  }

  async function launchOrQueueBiddingItem(launchNow: boolean, overrideItem?: { kind: TradeItemRef['kind']; itemId: string; startingBid?: number; minIncrement?: number; durationMinutes?: number; description?: string }) {
    if (!adminToken || biddingBusy) return;
    const targetKind = overrideItem?.kind ?? selectedBiddingCatalogItem?.kind;
    const targetId = overrideItem?.itemId ?? selectedBiddingCatalogItem?.id;
    if (!targetKind || !targetId) {
      flash('Select an item from the catalog first.');
      return;
    }
    setBiddingBusy(true);
    onAdminActivity?.();
    try {
      const res = await apiFetch<{ config: BiddingAdminConfig; state: BiddingRoomState }>('/api/admin/bidding/queue', {
        method: 'POST',
        token: adminToken,
        body: {
          kind: targetKind,
          itemId: targetId,
          startingBid: overrideItem?.startingBid ?? biddingPickStartBid,
          minIncrement: overrideItem?.minIncrement ?? biddingPickInc,
          durationMinutes: overrideItem?.durationMinutes ?? biddingPickMinutes,
          description: overrideItem?.description ?? biddingPickDesc,
          launchNow,
        },
      });
      setBiddingDash({ config: res.config, state: res.state });
      flash(launchNow ? 'Auction lot launched LIVE now!' : 'Lot added to upcoming queue.');
    } catch (e) {
      flash(e instanceof Error ? e.message : 'Failed to queue/launch auction lot');
    } finally {
      setBiddingBusy(false);
    }
  }

  async function addSelectedToApprovedPool() {
    if (!adminToken || biddingBusy || !selectedBiddingCatalogItem) return;
    setBiddingBusy(true);
    onAdminActivity?.();
    try {
      const res = await apiFetch<{ config: BiddingAdminConfig; state: BiddingRoomState }>('/api/admin/bidding/config', {
        method: 'POST',
        token: adminToken,
        body: {
          addApproved: {
            kind: selectedBiddingCatalogItem.kind,
            itemId: selectedBiddingCatalogItem.id,
            startingBid: biddingPickStartBid,
            minIncrement: biddingPickInc,
            durationMinutes: biddingPickMinutes,
            description: biddingPickDesc,
          },
        },
      });
      setBiddingDash({ config: res.config, state: res.state });
      flash(`Added "${selectedBiddingCatalogItem.name}" to Approved Auction Pool!`);
    } catch (e) {
      flash(e instanceof Error ? e.message : 'Failed to add to Approved Pool');
    } finally {
      setBiddingBusy(false);
    }
  }

  async function removeApprovedPoolItem(id: string) {
    if (!adminToken || biddingBusy) return;
    setBiddingBusy(true);
    onAdminActivity?.();
    try {
      const res = await apiFetch<{ config: BiddingAdminConfig; state: BiddingRoomState }>('/api/admin/bidding/config', {
        method: 'POST',
        token: adminToken,
        body: { removeApprovedId: id },
      });
      setBiddingDash({ config: res.config, state: res.state });
      flash('Removed item from Approved Pool.');
    } catch (e) {
      flash(e instanceof Error ? e.message : 'Failed to remove item');
    } finally {
      setBiddingBusy(false);
    }
  }

  async function runBiddingControlAction(action: 'award_now' | 'cancel_refund' | 'remove_queue', targetId?: string) {
    if (!adminToken || biddingBusy) return;
    setBiddingBusy(true);
    onAdminActivity?.();
    try {
      const res = await apiFetch<{ config: BiddingAdminConfig; state: BiddingRoomState }>('/api/admin/bidding/action', {
        method: 'POST',
        token: adminToken,
        body: { action, targetId },
      });
      setBiddingDash({ config: res.config, state: res.state });
      flash(
        action === 'award_now'
          ? 'Auction lot awarded immediately!'
          : action === 'cancel_refund'
            ? 'Current auction cancelled and active bids refunded.'
            : 'Removed lot from upcoming queue.',
      );
    } catch (e) {
      flash(e instanceof Error ? e.message : 'Auction action failed');
    } finally {
      setBiddingBusy(false);
    }
  }

  if (!adminToken) {
    return (
      <div className="h-dvh w-screen overflow-y-auto game-scroll bg-gradient-to-br from-[#5b4bc4] via-[#6d3fc0] to-[#9b4dca] text-white flex items-center justify-center p-3 sm:p-4">
        <div className="w-full max-w-md rounded-2xl bg-slate-950/70 backdrop-blur-md border-2 border-amber-400 p-4 sm:p-6 shadow-2xl my-auto">
          <button
            onClick={onBack}
            className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-300 hover:text-white mb-4 cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" /> Back to Game
          </button>

          <div className="flex items-center gap-2.5 mb-2">
            <Shield className="w-7 h-7 text-amber-400" />
            <h1 className="font-display text-2xl font-bold tracking-wide">
              BALLRUN ADMIN LOGIN
            </h1>
          </div>
          <p className="text-xs text-slate-300 mb-4">
            Enter your unique Admin Panel password (managed exclusively in Supabase table{' '}
            <code className="text-amber-300">public.admin_access</code>).
          </p>

          <form onSubmit={handleAuth} className="space-y-3">
            {playerToken && canEnterAdminPanel({ rank: userRank, adminPermissions: userPermissions }) && (
              <div className="p-3 rounded-xl bg-indigo-950/80 border border-indigo-400/50 space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-bold text-indigo-200">Authorized Access Detected</span>
                  <StaffRankBadge rank={userRank} />
                </div>
                <button
                  type="button"
                  onClick={handleStaffSsoLogin}
                  className="w-full py-2 rounded-xl bg-gradient-to-r from-sky-400 to-indigo-500 text-slate-950 font-display font-bold text-sm cursor-pointer shadow-lg"
                >
                  ⚡ Enter Admin Panel as {String(userRank || 'STAFF').toUpperCase()}
                </button>
              </div>
            )}
            <input
              type="password"
              required
              minLength={1}
              value={passcode}
              onChange={e => setPasscode(e.target.value)}
              placeholder="Or enter Master Admin password"
              className="w-full px-3.5 py-2.5 rounded-xl bg-slate-900 border-2 border-purple-400/50 text-sm text-white"
            />
            {err && <p className="text-xs font-bold text-rose-300">{err}</p>}
            <button
              type="submit"
              className="w-full py-2.5 rounded-xl bg-gradient-to-r from-amber-400 to-orange-500 text-slate-950 font-display font-bold text-base cursor-pointer shadow-lg"
            >
              Unlock Admin Panel
            </button>
          </form>
        </div>
      </div>
    );
  }

  const normalizedSearch = search.trim().toLowerCase().replace(/^#/, '');
  const filteredPlayers = players.filter(
    p =>
      !normalizedSearch ||
      p.username.toLowerCase().includes(normalizedSearch) ||
      (p.email || '').toLowerCase().includes(normalizedSearch) ||
      String(p.playerId || '').includes(normalizedSearch) ||
      (p.lastIp || '').toLowerCase().includes(normalizedSearch) ||
      (p.registeredIp || '').toLowerCase().includes(normalizedSearch),
  );

  return (
    <div
      onPointerDown={() => onAdminActivityRef.current?.()}
      onKeyDown={() => onAdminActivityRef.current?.()}
      className="h-dvh w-screen overflow-y-auto bg-gradient-to-br from-[#5b56d6] via-[#7448c8] to-[#a255c8] text-white p-3 sm:p-6 game-scroll"
    >
      <div className="max-w-6xl mx-auto space-y-5">
        {/* TOP HEADER */}
        <div className="flex flex-col items-center gap-1.5 text-center">
          <div className="inline-flex items-center gap-3 font-display text-3xl sm:text-4xl font-bold tracking-wider text-white text-outline-sm">
            <span>🎮</span>
            <span>BALLRUN ADMIN</span>
            <span>🎮</span>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-2">
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-bold bg-indigo-950/80 border border-indigo-400/60 text-indigo-200">
              <Shield className="w-3.5 h-3.5 text-amber-300" />
              Signed in as: <strong className="text-amber-300">{adminActor}</strong>
              <StaffRankBadge rank={isMasterSession ? 'owner' : staffRank} />
              <span>· Auto-lock after 10m idle</span>
            </span>
            {dbStatus && (
              <div
                className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-bold border ${
                  dbStatus.connected
                    ? 'bg-emerald-950/75 border-emerald-400/70 text-emerald-300'
                    : 'bg-amber-950/75 border-amber-400/70 text-amber-200'
                }`}
              >
                <Database className="w-3.5 h-3.5" />
                <span>
                  {dbStatus.connected
                    ? `Supabase Connected (${dbStatus.mode}) · ${dbStatus.counts.profiles} profiles · ${dbStatus.counts.customItems} custom items`
                    : `Ephemeral Memory Mode (${dbStatus.counts.profiles} profiles — set DATABASE_URL or SUPABASE_SERVICE_ROLE_KEY for cloud save)`}
                </span>
              </div>
            )}
          </div>
        </div>

        {/* NAVIGATION BAR */}
        <div className="flex flex-wrap items-center justify-between gap-2 bg-black/25 backdrop-blur-sm border border-white/20 rounded-2xl p-2">
          <div className="flex flex-wrap items-center gap-1.5 sm:gap-2 flex-1">
            {visibleTabs.map(t => (
              <button
                key={t.tabId}
                onClick={() => {
                  const nextTab = t.tabId as typeof tab;
                  if (nextTab === tab) return;
                  setTab(nextTab);
                  if (adminToken && nextTab !== 'auto-giveaway' && nextTab !== 'chat-logs' && nextTab !== 'avatar-frames' && nextTab !== 'referrals') {
                    loadAll(adminToken).catch(() => {});
                  }
                }}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 sm:py-2 rounded-xl font-display text-xs sm:text-sm font-bold cursor-pointer transition-all whitespace-nowrap ${
                  tab === t.tabId
                    ? 'bg-gradient-to-r from-amber-400 to-orange-500 text-slate-950 border-2 border-white shadow'
                    : 'bg-white/10 text-white hover:bg-white/20'
                }`}
              >
                <span>{t.label}</span>
                {t.tabId === 'trades' && pendingReviewsCount > 0 && (
                  <span className="px-1.5 py-0.5 rounded-full bg-rose-600 text-white text-[10px] font-extrabold animate-pulse">
                    {pendingReviewsCount}
                  </span>
                )}
              </button>
            ))}
            {visibleTabs.length === 0 && (
              <span className="px-3 py-1.5 text-xs font-bold text-amber-200">
                🔒 No Admin Panel tabs assigned — use Staff Console below or ask Owner to grant tabs.
              </span>
            )}
          </div>

          <div className="flex items-center gap-2 shrink-0 flex-wrap">
            <button
              onClick={() => setWhatsNewOpen(true)}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-gradient-to-r from-sky-500 to-indigo-600 text-white font-display text-xs font-bold cursor-pointer whitespace-nowrap shadow"
            >
              <Sparkles className="w-3.5 h-3.5 text-amber-300" />
              <span>What&apos;s New</span>
            </button>
            {(hasAdminPerm('tab_world') || hasAdminPerm('tab_items') || hasAdminPerm('tab_settings')) && (
              <button
                onClick={handleForceReloadAll}
                disabled={reloadingAll}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-display text-xs font-bold cursor-pointer whitespace-nowrap shadow"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${reloadingAll ? 'animate-spin' : ''}`} />
                <span>Reload All Players</span>
              </button>
            )}
            <button
              onClick={handleAdminLogout}
              className="inline-flex items-center gap-1 px-3 py-2 rounded-xl bg-rose-700/80 hover:bg-rose-600 text-xs font-bold cursor-pointer whitespace-nowrap"
              title="Revoke admin session token and exit"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Sign Out</span>
            </button>
            <button
              onClick={onBack}
              className="px-3.5 py-2 rounded-xl bg-slate-950/60 hover:bg-slate-950 text-xs font-bold cursor-pointer whitespace-nowrap"
            >
              Exit Admin
            </button>
          </div>
        </div>

        {pendingReviewsCount > 0 && hasAdminPerm('tab_trades') && (
          <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 rounded-2xl bg-gradient-to-r from-rose-950/90 via-amber-950/85 to-rose-950/90 border-2 border-amber-400 text-white shadow-lg">
            <div className="flex items-center gap-2 text-xs font-bold">
              <Bell className="w-4 h-4 text-amber-300 animate-bounce shrink-0" />
              <span>
                <strong className="text-amber-300">{pendingReviewsCount}</strong> post-trade Trust / Scam review(s) waiting for admin inspection (&gt;10 items/trades milestone).
              </span>
            </div>
            {tab !== 'trades' && (
              <button
                type="button"
                onClick={() => {
                  sound.click();
                  setTab('trades');
                }}
                className="px-3 py-1 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-display text-xs font-extrabold cursor-pointer"
              >
                Inspect &amp; Decide
              </button>
            )}
          </div>
        )}

        {toast && (
          <div className="px-4 py-2 rounded-xl bg-slate-950/85 border border-amber-400 text-amber-300 text-xs font-bold text-center">
            {toast}
          </div>
        )}

        {/* SLASH COMMAND CONSOLE */}
        {hasConsoleCommands && (
          <form
            onSubmit={handleRunCommand}
            className="bg-slate-950/60 backdrop-blur-sm border border-amber-400/40 rounded-2xl p-3 space-y-1.5"
          >
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-display font-bold text-amber-300 shrink-0">⚡ STAFF CONSOLE</span>
              <input
                type="text"
                value={cmdInput}
                onChange={e => setCmdInput(e.target.value)}
                placeholder="Run command (e.g. /give-1001-crown-1, /addcoins-1001-500, /alert-Hello!, /clear)..."
                className="flex-1 min-w-[200px] px-3 py-1.5 rounded-xl bg-slate-900 border border-white/20 text-xs text-white font-mono"
              />
              <button
                type="submit"
                disabled={cmdBusy || !cmdInput.trim()}
                className="px-4 py-1.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-display text-xs font-bold cursor-pointer disabled:opacity-50"
              >
                {cmdBusy ? 'Running...' : 'Execute'}
              </button>
            </div>
            <div className="text-[10px] text-white/70 font-mono leading-relaxed">
              Allowed:{' '}
              {ADMIN_COMMAND_PERMISSIONS.filter(c => hasAdminPerm(c.key))
                .map(c => c.command)
                .join(' · ') || 'None'}
            </div>
          </form>
        )}

        {/* TAB 1: DASHBOARD (STATS, COMPACT REGISTRATIONS, REPORTS & LIVE WORLD) */}
        {tab === 'dashboard' && hasAdminPerm('tab_dashboard') && stats && (
          <div className="space-y-4">
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
              <div className="bg-white/15 backdrop-blur-sm border border-white/25 rounded-2xl p-4 text-center">
                <div className="text-2xl mb-1">👥</div>
                <div className="font-num text-3xl font-bold text-amber-300">{stats.totalPlayers}</div>
                <div className="text-xs text-white/80">Total Players</div>
              </div>
              <div className="bg-white/15 backdrop-blur-sm border border-white/25 rounded-2xl p-4 text-center">
                <div className="text-2xl mb-1">🟢</div>
                <div className="font-num text-3xl font-bold text-emerald-300">{stats.onlinePlayers}</div>
                <div className="text-xs text-white/80">Online Now</div>
              </div>
              <div className="bg-white/15 backdrop-blur-sm border border-white/25 rounded-2xl p-4 text-center">
                <div className="text-2xl mb-1">💰</div>
                <div className="font-num text-3xl font-bold text-amber-300">{stats.totalCoins}</div>
                <div className="text-xs text-white/80">Gold Economy (💎 {stats.totalBlue})</div>
              </div>
              <div className="bg-white/15 backdrop-blur-sm border border-white/25 rounded-2xl p-4 text-center">
                <div className="text-2xl mb-1">🎁</div>
                <div className="font-num text-3xl font-bold text-amber-300">{stats.totalItems}</div>
                <div className="text-xs text-white/80">Owned Items ({stats.totalGames} runs)</div>
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              {/* Compact Recent Registrations (Clickable for Full Time, IP & Quick Actions) */}
              <div className="bg-white/15 backdrop-blur-sm border border-white/25 rounded-2xl p-4 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="font-display text-base font-bold text-amber-300">
                    RECENT REGISTRATIONS ({stats.recentPlayers.length})
                  </h3>
                  <span className="text-[11px] text-white/70">Click row for IP &amp; details</span>
                </div>
                {stats.recentPlayers.length === 0 ? (
                  <p className="text-xs text-white/70">No registered players yet.</p>
                ) : (
                  <div className="max-h-56 overflow-y-auto game-scroll space-y-1.5 pr-1">
                    {stats.recentPlayers.map(p => {
                      const ipDisplay = p.lastIp || p.registeredIp || 'unknown';
                      const isIpBlocked = ipDisplay !== 'unknown' && bannedIpSet.has(ipDisplay);
                      return (
                        <button
                          key={p.username}
                          type="button"
                          onClick={() => setInspectRecentPlayer(p)}
                          className="w-full text-left flex items-center justify-between gap-2 bg-black/25 hover:bg-black/45 border border-amber-400/30 rounded-xl px-3 py-2 text-xs transition-colors cursor-pointer"
                        >
                          <div className="min-w-0 flex items-center gap-2 flex-wrap">
                            <span className="font-bold text-white truncate">{p.username}</span>
                            {p.playerId ? (
                              <span className="text-[10px] font-num px-1.5 py-0.5 rounded bg-sky-500/20 border border-sky-400/40 text-sky-200 font-bold">
                                #{p.playerId}
                              </span>
                            ) : null}
                            <StaffRankBadge rank={p.rank as UserRank} />
                            {p.isGuest && (
                              <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-700 text-slate-200 font-bold">
                                GUEST
                              </span>
                            )}
                            {p.banned && (
                              <span className="text-[10px] px-1.5 py-0.5 rounded bg-rose-600 text-white font-bold">
                                BANNED
                              </span>
                            )}
                            <span
                              className={`text-[10px] font-mono px-1.5 py-0.5 rounded ${
                                isIpBlocked ? 'bg-rose-700/80 text-white' : 'bg-slate-900/80 text-white/75'
                              }`}
                            >
                              {ipDisplay}
                            </span>
                          </div>
                          <div className="flex items-center gap-2.5 shrink-0">
                            <span className="text-[10px] text-white/65 hidden sm:inline">
                              {new Date(p.created).toLocaleString()}
                            </span>
                            <span className="font-num font-bold text-amber-300">🪙 {p.gold}</span>
                            <span className="text-[10px] text-sky-300 font-bold">Inspect →</span>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Player Reports (Moved to Dashboard) */}
              <div className="bg-white/15 backdrop-blur-sm border border-white/25 rounded-2xl p-4 space-y-2">
                <h3 className="font-display text-base font-bold text-amber-300">
                  PLAYER REPORTS ({stats.reports.length})
                </h3>
                {stats.reports.length === 0 ? (
                  <p className="text-xs text-white/70">No active player reports.</p>
                ) : (
                  <div className="max-h-56 overflow-y-auto game-scroll space-y-2 pr-1">
                    {stats.reports.map(r => (
                      <div
                        key={r.id}
                        className="flex flex-wrap items-center justify-between gap-2 bg-black/25 rounded-xl p-2.5 text-xs"
                      >
                        <div className="min-w-0">
                          <div className="font-bold text-amber-300">
                            Target: {r.target} · Reported by {r.reporter}
                          </div>
                          <div className="text-white/85 mt-0.5">{r.reason}</div>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          {hasAdminPerm('ban') && (
                            <>
                              <button
                                onClick={() => toggleBan(r.target)}
                                className="px-2.5 py-1 rounded bg-rose-600 hover:bg-rose-500 font-bold cursor-pointer"
                              >
                                Ban {r.target}
                              </button>
                              <button
                                onClick={() => ipBanPlayer({ username: r.target, reason: `Report: ${r.reason}` })}
                                className="px-2.5 py-1 rounded bg-rose-900 hover:bg-rose-800 border border-rose-400/50 font-bold cursor-pointer"
                              >
                                IP Ban
                              </button>
                            </>
                          )}
                          <button
                            onClick={() => resolveReport(r.id)}
                            className="px-2.5 py-1 rounded bg-emerald-600 hover:bg-emerald-500 font-bold cursor-pointer"
                          >
                            Dismiss
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {/* Online Traders & Online Users + Races (Moved to Dashboard) */}
            {worldState && (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="bg-white/15 backdrop-blur-sm border border-white/25 rounded-2xl p-4 space-y-2">
                  <h3 className="font-display text-base font-bold text-amber-300 flex items-center gap-2">
                    <Globe className="w-4 h-4" /> Online Traders in Marketplace ({worldState.marketTraders?.length || 0})
                  </h3>
                  {(worldState.marketTraders || []).length === 0 && (
                    <p className="text-xs text-white/70">No traders inside Marketplace sectors right now.</p>
                  )}
                  <div className="max-h-48 overflow-y-auto game-scroll space-y-1.5 pr-1">
                    {(worldState.marketTraders || []).map(tr => (
                      <div key={tr.socketId} className="flex items-center justify-between bg-black/25 rounded-xl px-3 py-2 text-xs">
                        <span className="font-bold">
                          {tr.username} ({tr.sectorId})
                        </span>
                        {hasAdminPerm('kick') && (
                          <button
                            onClick={() => kickPlayer(tr.username)}
                            className="px-2.5 py-1 rounded bg-rose-600 hover:bg-rose-500 font-bold cursor-pointer"
                          >
                            Kick
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                </div>

                <div className="bg-white/15 backdrop-blur-sm border border-white/25 rounded-2xl p-4 space-y-2">
                  <h3 className="font-display text-base font-bold text-amber-300">
                    Online Users ({worldState.online.length}) &amp; Races ({worldState.racePlayers.length})
                  </h3>
                  <div className="text-xs text-white/80">
                    Connected: {worldState.online.join(', ') || 'None'}
                  </div>
                  <div className="max-h-40 overflow-y-auto game-scroll space-y-1.5 pr-1">
                    {worldState.racePlayers.map(rp => (
                      <div key={rp.id} className="bg-black/25 rounded-xl px-3 py-2 text-xs flex items-center justify-between">
                        <span>Race: {rp.username}</span>
                        <span className="font-num text-amber-300 font-bold">{Math.floor(rp.score)}m</span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}
          </div>
        )}

        {/* TAB 2: FULL PLAYERS, IP BANS & ACTIVITY CONTROL */}
        {tab === 'players' && hasAdminPerm('tab_players') && (
          <div className="space-y-3">
            <div className="bg-white/15 backdrop-blur-sm border border-white/25 rounded-2xl p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="font-display text-base font-bold text-amber-300">
                  SEARCH, LOGS, IP BANS &amp; EDIT PLAYERS ({filteredPlayers.length})
                </h3>
              </div>
              <input
                type="text"
                value={search}
                onChange={e => setSearch(e.target.value)}
                placeholder="Search by nickname, #PlayerID, email or IP..."
                className="w-full px-4 py-2.5 rounded-xl bg-white text-slate-950 font-bold text-sm"
              />
            </div>

            {/* IP Ban Control Bar */}
            <div className="bg-white/15 backdrop-blur-sm border border-rose-400/40 rounded-2xl p-4 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="font-display text-sm font-bold text-rose-200 flex items-center gap-2">
                  <ShieldAlert className="w-4 h-4 text-rose-400" />
                  <span>BANNED IP ADDRESSES ({bannedIps.length})</span>
                </h3>
                <form
                  onSubmit={e => {
                    e.preventDefault();
                    if (!manualIpBanInput.trim()) return;
                    ipBanPlayer({ ip: manualIpBanInput.trim(), reason: manualIpBanReason.trim() });
                    setManualIpBanInput('');
                    setManualIpBanReason('');
                  }}
                  className="flex flex-wrap items-center gap-1.5 text-xs"
                >
                  <input
                    type="text"
                    value={manualIpBanInput}
                    onChange={e => setManualIpBanInput(e.target.value)}
                    placeholder="IP address (e.g. 203.0.113.5)"
                    className="px-2.5 py-1.5 rounded-lg bg-slate-950/80 border border-white/20 text-white font-mono"
                  />
                  <input
                    type="text"
                    value={manualIpBanReason}
                    onChange={e => setManualIpBanReason(e.target.value)}
                    placeholder="Reason (optional)"
                    className="px-2.5 py-1.5 rounded-lg bg-slate-950/80 border border-white/20 text-white"
                  />
                  <button
                    type="submit"
                    className="px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 font-bold cursor-pointer"
                  >
                    + Ban IP
                  </button>
                </form>
              </div>
              {bannedIps.length === 0 ? (
                <p className="text-xs text-white/70">No banned IP addresses right now.</p>
              ) : (
                <div className="flex flex-wrap gap-2 text-xs">
                  {bannedIps.map(entry => (
                    <div
                      key={entry.ip}
                      className="inline-flex items-center gap-2 px-2.5 py-1.5 rounded-xl bg-rose-950/80 border border-rose-400/50"
                    >
                      <span className="font-mono font-bold text-rose-200">{entry.ip}</span>
                      {entry.targetUsername && (
                        <span className="text-amber-300 font-bold">({entry.targetUsername})</span>
                      )}
                      <span className="text-white/70 truncate max-w-[180px]" title={entry.reason}>
                        {entry.reason}
                      </span>
                      <button
                        type="button"
                        onClick={() => ipUnban(entry.ip)}
                        className="px-2 py-0.5 rounded bg-emerald-600 hover:bg-emerald-500 text-[11px] font-bold cursor-pointer"
                      >
                        Unban IP
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {filteredPlayers.map(p => {
                  const playerIp = p.lastIp || p.registeredIp || '';
                  const isIpBanned = Boolean(playerIp && bannedIpSet.has(playerIp));
                  return (
                    <div
                      key={p.username}
                      className={`rounded-2xl bg-white/15 backdrop-blur-sm border p-4 space-y-3 ${
                        p.banned || isIpBanned ? 'border-rose-400 opacity-80' : 'border-white/25'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-start gap-2.5 min-w-0">
                          <SkinThumb skinId={p.skin} size={42} />
                          <div className="min-w-0">
                            <div className="font-display text-lg font-bold text-amber-300 flex items-center gap-1.5 flex-wrap">
                              <span>{p.username}</span>
                              <button
                                type="button"
                                onClick={() => copyPlayerIdToClipboard(p.playerId, p.username, flash)}
                                className="text-[10px] font-num px-1.5 py-0.5 rounded bg-sky-500/20 border border-sky-400/40 text-sky-200 cursor-pointer"
                                title="Click to copy Player ID"
                              >
                                {formatPlayerId(p.playerId)} 📋
                              </button>
                              <StaffRankBadge rank={p.rank} />
                              {p.isGuest && (
                                <span className="text-[10px] px-2 py-0.5 rounded bg-slate-700 text-slate-200">
                                  GUEST
                                </span>
                              )}
                              {p.muted && <span className="text-[10px] px-2 py-0.5 rounded bg-orange-600 text-white">MUTED</span>}
                              {p.banned && <span className="text-[10px] px-2 py-0.5 rounded bg-rose-600 text-white">BANNED</span>}
                              {isIpBanned && (
                                <span className="text-[10px] px-2 py-0.5 rounded bg-rose-900 border border-rose-400 text-rose-100">
                                  IP BANNED
                                </span>
                              )}
                            </div>
                            <div className="text-xs text-white/75 truncate">{p.email}</div>
                            <div className="text-[11px] text-white/70 flex flex-wrap gap-2 mt-0.5">
                              <span className="font-mono text-sky-200">
                                IP: {playerIp || 'unknown'}
                              </span>
                              <span>· Joined {new Date(p.created).toLocaleDateString()}</span>
                              <span className="text-emerald-300 font-bold">· 🛡️ {p.trustPoints ?? 0}</span>
                              <span className="text-rose-300 font-bold">· ⚠️ {p.scamPoints ?? 0}</span>
                            </div>
                          </div>
                        </div>
                        <div className="text-right font-num text-xs font-bold shrink-0">
                          <div className="text-amber-300">🪙 {p.gold} · 💎 {p.blue}</div>
                          <div className="text-white/80">Best: {p.best}m · Lv.{p.level} · 🔥 {p.loginStreak}d</div>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5">
                        <button
                          onClick={() => openPlayerActivity(p.username)}
                          className="px-2.5 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-xs font-bold flex items-center gap-1 cursor-pointer"
                        >
                          <History className="w-3.5 h-3.5" /> Logs &amp; Partners
                        </button>
                        <button
                          onClick={() => setEditing(p)}
                          className="px-2.5 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-500 text-xs font-bold flex items-center gap-1 cursor-pointer"
                        >
                          <Edit3 className="w-3.5 h-3.5" /> Edit All
                        </button>
                        {(isMasterSession || isSuperStaffRank(staffRank)) && (
                          <button
                            type="button"
                            onClick={() => openRankAccessPopup(p)}
                            className="px-2.5 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-500 text-xs font-bold flex items-center gap-1 cursor-pointer"
                          >
                            <Shield className="w-3.5 h-3.5" /> Rank &amp; Access
                          </button>
                        )}
                        {(hasAdminPerm('give') || hasAdminPerm('remove')) && (
                          <button
                            onClick={() => {
                              setGrantTarget(p);
                              setGrantKind('skin');
                              setGrantItemId(effectiveSkins[0]?.id || SKINS[0].id);
                            }}
                            className="px-2.5 py-1.5 rounded-lg bg-purple-700 hover:bg-purple-600 text-xs font-bold flex items-center gap-1 cursor-pointer"
                          >
                            <PackagePlus className="w-3.5 h-3.5" /> Items
                          </button>
                        )}
                        {hasAdminPerm('addcoins') && (
                          <button
                            onClick={() => giveCoins(p.username, 500, 10)}
                            className="px-2.5 py-1.5 rounded-lg bg-amber-400 text-slate-950 text-xs font-bold flex items-center gap-1 cursor-pointer"
                          >
                            <Coins className="w-3.5 h-3.5" /> +500🪙 / +10💎
                          </button>
                        )}
                        {hasAdminPerm('mute') && (
                          <button
                            onClick={() => toggleMute(p.username)}
                            className="px-2.5 py-1.5 rounded-lg bg-orange-600 text-xs font-bold flex items-center gap-1 cursor-pointer"
                          >
                            <MessageSquareOff className="w-3.5 h-3.5" /> {p.muted ? 'Unmute' : 'Mute'}
                          </button>
                        )}
                        {hasAdminPerm('kick') && (
                          <button
                            onClick={() => kickPlayer(p.username)}
                            className="px-2.5 py-1.5 rounded-lg bg-slate-800 text-xs font-bold flex items-center gap-1 cursor-pointer"
                          >
                            <UserX className="w-3.5 h-3.5" /> Kick
                          </button>
                        )}
                        {hasAdminPerm('ban') && (
                          <>
                            <button
                              onClick={() => toggleBan(p.username)}
                              className="px-2.5 py-1.5 rounded-lg bg-rose-600 text-xs font-bold flex items-center gap-1 cursor-pointer"
                            >
                              <Ban className="w-3.5 h-3.5" /> {p.banned ? 'Unban' : 'Ban'}
                            </button>
                            {isIpBanned ? (
                              <button
                                onClick={() => ipUnban(playerIp)}
                                className="px-2.5 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-600 text-xs font-bold flex items-center gap-1 cursor-pointer"
                              >
                                <ShieldAlert className="w-3.5 h-3.5" /> Unban IP
                              </button>
                            ) : (
                              <button
                                onClick={() =>
                                  ipBanPlayer({
                                    ip: playerIp || undefined,
                                    username: p.username,
                                    reason: `IP Banned (${p.username})`,
                                  })
                                }
                                className="px-2.5 py-1.5 rounded-lg bg-rose-900 hover:bg-rose-800 border border-rose-400/50 text-xs font-bold flex items-center gap-1 cursor-pointer"
                              >
                                <ShieldAlert className="w-3.5 h-3.5" /> IP Ban
                              </button>
                            )}
                          </>
                        )}
                        {(isMasterSession || isSuperStaffRank(staffRank)) && (
                          <button
                            onClick={() => {
                              if (confirmDeleteUser === p.username) {
                                setConfirmDeleteUser(null);
                                deletePlayer(p.username);
                              } else {
                                setConfirmDeleteUser(p.username);
                              }
                            }}
                            className={`px-2.5 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1 cursor-pointer ${
                              confirmDeleteUser === p.username ? 'bg-red-600 ring-2 ring-white' : 'bg-red-800'
                            }`}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            {confirmDeleteUser === p.username && <span>Confirm?</span>}
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
            </div>
          </div>
        )}

        {/* TAB 2B: STUDIO — ADD 3-VARIANT SKINS, ACCESSORIES, BGS, OUTFIT OFFSETS & CASCADING DELETE */}
        {tab === 'items' && hasAdminPerm('tab_items') && (
          <div ref={itemsSectionRef} className="space-y-4">
            {/* 1-CLICK BUNDLE BACKUP BAR (PRESERVES ALL CUSTOM ITEMS + UPLOADED PNGS ACROSS REDEPLOYS) */}
            <div className="bg-slate-950/55 border border-amber-400/50 rounded-2xl p-3.5 flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="font-display text-sm font-bold text-amber-300">
                  📦 Preserve Custom Items &amp; Uploaded PNGs Across Redeploys
                </div>
                <div className="text-[11px] text-white/75">
                  Export a single portable bundle (.json with embedded PNG sprites, offsets &amp; prices) before upgrading the server, then import it anytime!
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setTab('spin-packs')}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-gradient-to-r from-purple-500 to-amber-500 text-slate-950 font-display text-xs font-extrabold cursor-pointer shadow"
                >
                  <Sparkles className="w-3.5 h-3.5" /> Lucky Spin, Mystery Packs &amp; Blacklist
                </button>
                <button
                  type="button"
                  onClick={exportCatalogBundle}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-sky-500 hover:bg-sky-400 text-slate-950 font-display text-xs font-extrabold cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" /> Export Custom Bundle
                </button>
                <button
                  type="button"
                  onClick={() => importCatalogBundle('merge')}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-display text-xs font-extrabold cursor-pointer"
                >
                  <Upload className="w-3.5 h-3.5" /> Import (Merge)
                </button>
                <button
                  type="button"
                  onClick={() => importCatalogBundle('replace')}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-display text-xs font-extrabold cursor-pointer"
                >
                  <Upload className="w-3.5 h-3.5" /> Import (Replace)
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              {/* 1. ADD SKIN (3 PNG VARIANTS) */}
              <form
                onSubmit={handleCreateSkin}
                className="bg-white/15 backdrop-blur-sm border border-white/25 rounded-2xl p-4 space-y-3"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <div
                      className={`w-10 h-10 rounded-xl border-2 ${getRarityMeta(skinRarity).borderClass} bg-slate-950 flex items-center justify-center overflow-hidden shrink-0`}
                      style={{ backgroundColor: shopImageUrl ? undefined : skinColor }}
                    >
                      {shopImageUrl ? (
                        <img src={shopImageUrl} alt="Skin preview" className="w-full h-full object-cover" />
                      ) : (
                        <Palette className="w-4 h-4 text-white drop-shadow" />
                      )}
                    </div>
                    <h3 className="font-display text-base font-bold text-amber-300 flex items-center gap-2">
                      ADD SKIN (3 PNG VARIANTS)
                    </h3>
                  </div>
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-black/30 text-sky-200">
                    Shop · Menu · Marketplace
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                  <div>
                    <label className="text-white/75 font-bold">Skin ID</label>
                    <input
                      type="text"
                      value={skinId}
                      onChange={e => setSkinId(e.target.value)}
                      placeholder="e.g. cyber_knight"
                      className="w-full mt-1 px-3 py-2 rounded-lg bg-slate-950/80 border border-white/20 text-white"
                    />
                  </div>
                  <div>
                    <label className="text-white/75 font-bold">Display Name</label>
                    <input
                      type="text"
                      required
                      value={skinName}
                      onChange={e => setSkinName(e.target.value)}
                      placeholder="e.g. Cyber Knight"
                      className="w-full mt-1 px-3 py-2 rounded-lg bg-slate-950/80 border border-white/20 text-white"
                    />
                  </div>
                  <div>
                    <label className="text-white/75 font-bold">Price</label>
                    <input
                      type="number"
                      min={0}
                      value={skinPrice}
                      onChange={e => setSkinPrice(Number(e.target.value))}
                      className="w-full mt-1 px-3 py-2 rounded-lg bg-slate-950/80 border border-white/20 text-white"
                    />
                  </div>
                  <div>
                    <label className="text-white/75 font-bold">Currency &amp; Rarity</label>
                    <div className="flex gap-1.5 mt-1">
                      <select
                        value={skinCurrency}
                        onChange={e => setSkinCurrency(e.target.value === 'blue' ? 'blue' : 'gold')}
                        className="flex-1 px-2 py-2 rounded-lg bg-slate-950/80 border border-white/20 text-white"
                      >
                        <option value="gold">🪙 Gold</option>
                        <option value="blue">💎 Blue</option>
                      </select>
                      <select
                        value={skinRarity}
                        onChange={e => setSkinRarity(e.target.value as Rarity)}
                        className="flex-1 px-2 py-2 rounded-lg bg-slate-950/80 border border-white/20 text-white uppercase"
                      >
                        {RARITIES.map(r => (
                          <option key={r} value={r}>{r}</option>
                        ))}
                      </select>
                    </div>
                  </div>
                  <div>
                    <label className="text-white/75 font-bold">Bonus Label (optional)</label>
                    <input
                      type="text"
                      value={skinBonus}
                      onChange={e => setSkinBonus(e.target.value)}
                      placeholder="e.g. +10% Coins"
                      className="w-full mt-1 px-3 py-2 rounded-lg bg-slate-950/80 border border-white/20 text-white"
                    />
                  </div>
                  <div>
                    <label className="text-white/75 font-bold">Fallback Colors (Primary / Accent)</label>
                    <div className="flex items-center gap-2 mt-1">
                      <input
                        type="color"
                        value={skinColor}
                        onChange={e => setSkinColor(e.target.value)}
                        className="h-9 w-12 rounded bg-transparent cursor-pointer"
                      />
                      <input
                        type="color"
                        value={skinAccent}
                        onChange={e => setSkinAccent(e.target.value)}
                        className="h-9 w-12 rounded bg-transparent cursor-pointer"
                      />
                    </div>
                  </div>
                </div>

                {/* 3 PNG Variant Uploaders */}
                <div className="space-y-2 pt-1 text-xs">
                  {(
                    [
                      {
                        key: 'shop',
                        label: '1. Shop / Inventory Square PNG',
                        val: shopImageUrl,
                        setVal: setShopImageUrl,
                      },
                      {
                        key: 'menu',
                        label: '2. Menu Profile Card Banner PNG',
                        val: menuImageUrl,
                        setVal: setMenuImageUrl,
                      },
                      {
                        key: 'market',
                        label: '3. Marketplace Traders Banner PNG',
                        val: marketImageUrl,
                        setVal: setMarketImageUrl,
                      },
                    ] as const
                  ).map(slot => (
                    <div key={slot.key} className="bg-black/25 border border-white/15 rounded-xl p-2.5 flex flex-wrap items-center gap-2">
                      <div className="w-10 h-10 rounded-lg bg-slate-950 border border-white/20 flex items-center justify-center overflow-hidden shrink-0">
                        {slot.val ? (
                          <img src={slot.val} alt={slot.label} className="w-full h-full object-cover" />
                        ) : (
                          <ImagePlus className="w-4 h-4 text-white/40" />
                        )}
                      </div>
                      <div className="flex-1 min-w-[150px]">
                        <div className="font-bold text-amber-200 mb-1">{slot.label}</div>
                        <input
                          type="text"
                          value={slot.val}
                          onChange={e => slot.setVal(e.target.value)}
                          placeholder="/uploads/... or https://..."
                          className="w-full px-2.5 py-1 rounded bg-slate-950/80 border border-white/20 text-[11px] text-white"
                        />
                      </div>
                      <label className="px-2.5 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-500 font-bold text-[11px] cursor-pointer shrink-0">
                        {uploadingField === slot.key ? 'Uploading...' : 'Upload PNG'}
                        <input
                          type="file"
                          accept="image/png,image/webp,image/jpeg"
                          className="hidden"
                          onChange={e => {
                            const f = e.target.files?.[0];
                            if (f) uploadPngField(f, `skin_${slot.key}`, slot.key, slot.setVal);
                            e.target.value = '';
                          }}
                        />
                      </label>
                    </div>
                  ))}
                </div>

                <label className="flex items-center gap-2 text-xs font-bold text-amber-200 cursor-pointer pt-1">
                  <input
                    type="checkbox"
                    checked={skinNotForSale}
                    onChange={e => setSkinNotForSale(e.target.checked)}
                    className="accent-amber-400"
                  />
                  <span>Not For Sale in Shop (Exclusive / Drop Only)</span>
                </label>

                <button
                  type="submit"
                  className="w-full py-2.5 rounded-xl bg-gradient-to-r from-amber-400 to-orange-500 text-slate-950 font-display font-bold text-sm cursor-pointer shadow-lg flex items-center justify-center gap-1.5"
                >
                  <Check className="w-4 h-4" /> Save Skin to Game Catalog
                </button>
              </form>

              {/* 2. ADD ACCESSORY OR BACKGROUND */}
              <form
                onSubmit={handleCreateAccessoryOrBg}
                className="bg-white/15 backdrop-blur-sm border border-white/25 rounded-2xl p-4 space-y-3"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <div
                      className={`w-10 h-10 rounded-xl border-2 ${getRarityMeta(itemRarity).borderClass} bg-slate-950 flex items-center justify-center overflow-hidden shrink-0`}
                      style={
                        itemKind === 'bg' && !itemImgUrl
                          ? { background: `linear-gradient(180deg, ${bgSkyTop}, ${bgSkyBottom}, ${bgHillFront})` }
                          : undefined
                      }
                    >
                      {itemImgUrl ? (
                        <img src={itemImgUrl} alt="Preview" className="w-full h-full object-contain" />
                      ) : itemKind === 'bg' ? null : (
                        <PackagePlus className="w-4 h-4 text-emerald-300" />
                      )}
                    </div>
                    <h3 className="font-display text-base font-bold text-emerald-300">
                      ADD ACCESSORY OR BACKGROUND
                    </h3>
                  </div>
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-black/30 text-emerald-200 uppercase">
                    {itemKind}
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                  <div>
                    <label className="text-white/75 font-bold">Category</label>
                    <select
                      value={itemKind}
                      onChange={e => setItemKind(e.target.value as 'bg' | OutfitCategory)}
                      className="w-full mt-1 px-3 py-2 rounded-lg bg-slate-950/80 border border-white/20 text-white uppercase"
                    >
                      {OUTFIT_CATEGORIES.map(c => (
                        <option key={c} value={c}>{c}</option>
                      ))}
                      <option value="bg">bg (Background)</option>
                    </select>
                  </div>
                  <div>
                    <label className="text-white/75 font-bold">Item ID</label>
                    <input
                      type="text"
                      value={itemId}
                      onChange={e => setItemId(e.target.value)}
                      placeholder="e.g. neon_crown"
                      className="w-full mt-1 px-3 py-2 rounded-lg bg-slate-950/80 border border-white/20 text-white"
                    />
                  </div>
                  <div>
                    <label className="text-white/75 font-bold">Display Name</label>
                    <input
                      type="text"
                      required
                      value={itemName}
                      onChange={e => setItemName(e.target.value)}
                      placeholder="e.g. Neon Crown"
                      className="w-full mt-1 px-3 py-2 rounded-lg bg-slate-950/80 border border-white/20 text-white"
                    />
                  </div>
                  <div>
                    <label className="text-white/75 font-bold">Price &amp; Currency</label>
                    <div className="flex gap-1.5 mt-1">
                      <input
                        type="number"
                        min={0}
                        value={itemPrice}
                        onChange={e => setItemPrice(Number(e.target.value))}
                        className="w-24 px-2.5 py-2 rounded-lg bg-slate-950/80 border border-white/20 text-white"
                      />
                      <select
                        value={itemCurrency}
                        onChange={e => setItemCurrency(e.target.value === 'blue' ? 'blue' : 'gold')}
                        className="flex-1 px-2 py-2 rounded-lg bg-slate-950/80 border border-white/20 text-white"
                      >
                        <option value="gold">🪙 Gold</option>
                        <option value="blue">💎 Blue</option>
                      </select>
                    </div>
                  </div>
                  <div>
                    <label className="text-white/75 font-bold">Rarity</label>
                    <select
                      value={itemRarity}
                      onChange={e => setItemRarity(e.target.value as Rarity)}
                      className="w-full mt-1 px-3 py-2 rounded-lg bg-slate-950/80 border border-white/20 text-white uppercase"
                    >
                      {RARITIES.map(r => (
                        <option key={r} value={r}>{r}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="text-white/75 font-bold">Bonus / Colors</label>
                    <div className="flex items-center gap-1.5 mt-1">
                      <input
                        type="text"
                        value={itemBonus}
                        onChange={e => setItemBonus(e.target.value)}
                        placeholder="+5% XP"
                        className="flex-1 min-w-0 px-2.5 py-2 rounded-lg bg-slate-950/80 border border-white/20 text-white"
                      />
                      <input
                        type="color"
                        value={itemColor}
                        onChange={e => setItemColor(e.target.value)}
                        className="h-9 w-9 rounded bg-transparent cursor-pointer shrink-0"
                      />
                      <input
                        type="color"
                        value={itemAccent}
                        onChange={e => setItemAccent(e.target.value)}
                        className="h-9 w-9 rounded bg-transparent cursor-pointer shrink-0"
                      />
                    </div>
                  </div>
                </div>

                {/* Custom Sprite/BG Image Uploader */}
                <div className="bg-black/25 border border-white/15 rounded-xl p-2.5 flex flex-wrap items-center gap-2 text-xs">
                  <div className="w-10 h-10 rounded-lg bg-slate-950 border border-white/20 flex items-center justify-center overflow-hidden shrink-0">
                    {itemImgUrl ? (
                      <img src={itemImgUrl} alt="Sprite" className="w-full h-full object-contain" />
                    ) : (
                      <ImagePlus className="w-4 h-4 text-white/40" />
                    )}
                  </div>
                  <div className="flex-1 min-w-[150px]">
                    <div className="font-bold text-emerald-200 mb-1">
                      {itemKind === 'bg' ? 'Background Backdrop Image (optional)' : 'Custom Outfit PNG Sprite'}
                    </div>
                    <input
                      type="text"
                      value={itemImgUrl}
                      onChange={e => setItemImgUrl(e.target.value)}
                      placeholder="/uploads/... or https://..."
                      className="w-full px-2.5 py-1 rounded bg-slate-950/80 border border-white/20 text-[11px] text-white"
                    />
                  </div>
                  <label className="px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 font-bold text-[11px] cursor-pointer shrink-0">
                    {uploadingField === 'item' ? 'Uploading...' : 'Upload PNG'}
                    <input
                      type="file"
                      accept="image/png,image/webp,image/jpeg"
                      className="hidden"
                      onChange={e => {
                        const f = e.target.files?.[0];
                        if (f) uploadPngField(f, `item_${itemKind}`, 'item', setItemImgUrl);
                        e.target.value = '';
                      }}
                    />
                  </label>
                </div>

                {itemKind === 'bg' && (
                  <div className="grid grid-cols-4 sm:grid-cols-7 gap-2 bg-black/25 border border-white/15 rounded-xl p-2.5 text-[10px] text-center">
                    {(
                      [
                        { label: 'Sky Top', v: bgSkyTop, sv: setBgSkyTop },
                        { label: 'Sky Bot', v: bgSkyBottom, sv: setBgSkyBottom },
                        { label: 'Sun', v: bgSunColor, sv: setBgSunColor },
                        { label: 'Mtn', v: bgMountainColor, sv: setBgMountainColor },
                        { label: 'Hill 1', v: bgHillBack, sv: setBgHillBack },
                        { label: 'Hill 2', v: bgHillFront, sv: setBgHillFront },
                        { label: 'Track', v: bgTrackColor, sv: setBgTrackColor },
                      ] as const
                    ).map(c => (
                      <div key={c.label}>
                        <div className="text-white/75 mb-1 truncate">{c.label}</div>
                        <input
                          type="color"
                          value={c.v}
                          onChange={e => c.sv(e.target.value)}
                          className="w-full h-7 rounded bg-transparent cursor-pointer"
                        />
                      </div>
                    ))}
                  </div>
                )}

                <label className="flex items-center gap-2 text-xs font-bold text-emerald-200 cursor-pointer pt-1">
                  <input
                    type="checkbox"
                    checked={itemNotForSale}
                    onChange={e => setItemNotForSale(e.target.checked)}
                    className="accent-emerald-400"
                  />
                  <span>Not For Sale in Shop (Exclusive / Drop Only)</span>
                </label>

                <button
                  type="submit"
                  className="w-full py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-display font-bold text-sm cursor-pointer shadow-lg flex items-center justify-center gap-1.5"
                >
                  <Check className="w-4 h-4" /> Save {itemKind === 'bg' ? 'Background' : 'Accessory'} to Catalog
                </button>
              </form>
            </div>

            {/* 3. INTERACTIVE OUTFIT OFFSET & SPRITE FIXER */}
            <div className="bg-white/15 backdrop-blur-sm border border-white/25 rounded-2xl p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="font-display text-base font-bold text-amber-300 flex items-center gap-2">
                  <Sliders className="w-4 h-4" /> INTERACTIVE OUTFIT OFFSET &amp; SPRITE FIXER
                </h3>
                <span className="text-xs text-white/75">Adjust exact X/Y/Scale alignment on Stickman Classic</span>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-start">
                <div className="md:col-span-4 flex flex-col items-center justify-center bg-slate-950/60 border border-white/20 rounded-2xl p-3 space-y-2">
                  {/* Interactive Zoom + Pan/Drag Viewport */}
                  <div
                    onWheel={e => {
                      e.preventDefault();
                      const delta = e.deltaY < 0 ? 0.15 : -0.15;
                      setOffPreviewZoom(z => Math.min(3.6, Math.max(0.6, Number((z + delta).toFixed(2)))));
                    }}
                    onPointerDown={e => {
                      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
                      panDragRef.current = {
                        active: true,
                        startX: e.clientX,
                        startY: e.clientY,
                        origX: offPanX,
                        origY: offPanY,
                      };
                    }}
                    onPointerMove={e => {
                      if (!panDragRef.current.active) return;
                      const dx = e.clientX - panDragRef.current.startX;
                      const dy = e.clientY - panDragRef.current.startY;
                      setOffPanX(Math.round(Math.max(-140, Math.min(140, panDragRef.current.origX + dx))));
                      setOffPanY(Math.round(Math.max(-140, Math.min(140, panDragRef.current.origY + dy))));
                    }}
                    onPointerUp={() => {
                      panDragRef.current.active = false;
                    }}
                    onPointerCancel={() => {
                      panDragRef.current.active = false;
                    }}
                    className="relative w-full flex items-center justify-center rounded-xl bg-slate-900/90 border border-white/15 overflow-hidden cursor-grab active:cursor-grabbing select-none touch-none"
                    title="Drag to move stickman view · Scroll to zoom"
                  >
                    <CharacterPreview
                      skinId="stick_white"
                      equipped={{
                        head: '',
                        eyes: '',
                        mouth: '',
                        neck: '',
                        hands: '',
                        shoes: '',
                        wings: '',
                        [offCat]: offItemId,
                      }}
                      overrideItem={{
                        category: offCat,
                        id: offItemId,
                        offsetX: offX,
                        offsetY: offY,
                        scale: offScale,
                        scaleX: offScaleX,
                        scaleY: offScaleY,
                        topScale: offTopScale,
                        bottomScale: offBottomScale,
                        flipX: offFlipX,
                        rotation: offRotation,
                        imageUrl: offImgUrl || undefined,
                      }}
                      width={220}
                      height={250}
                      scale={offPreviewZoom}
                      panX={offPanX}
                      panY={offPanY}
                      animated
                    />
                    <span className="absolute top-2 left-2 px-1.5 py-0.5 rounded bg-black/60 text-[10px] font-num font-bold text-sky-300 pointer-events-none flex items-center gap-1">
                      <Move className="w-3 h-3" /> Drag · {offPreviewZoom.toFixed(2)}x
                    </span>
                  </div>

                  {/* Zoom & Pan Camera Controls */}
                  <div className="w-full space-y-1.5 text-[11px]">
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setOffPreviewZoom(z => Math.max(0.6, Number((z - 0.2).toFixed(2))))}
                        className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-white/15 cursor-pointer"
                        title="Zoom Out"
                      >
                        <ZoomOut className="w-3.5 h-3.5" />
                      </button>
                      <input
                        type="range"
                        min={0.6}
                        max={3.6}
                        step={0.05}
                        value={offPreviewZoom}
                        onChange={e => setOffPreviewZoom(Number(e.target.value))}
                        className="flex-1 accent-sky-400"
                      />
                      <button
                        type="button"
                        onClick={() => setOffPreviewZoom(z => Math.min(3.6, Number((z + 0.2).toFixed(2))))}
                        className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-white/15 cursor-pointer"
                        title="Zoom In"
                      >
                        <ZoomIn className="w-3.5 h-3.5" />
                      </button>
                    </div>
                    <div className="flex items-center justify-between gap-1">
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => setOffPanX(v => Math.max(-140, v - 12))}
                          className="px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 font-bold cursor-pointer"
                        >
                          ←
                        </button>
                        <button
                          type="button"
                          onClick={() => setOffPanY(v => Math.max(-140, v - 12))}
                          className="px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 font-bold cursor-pointer"
                        >
                          ↑
                        </button>
                        <button
                          type="button"
                          onClick={() => setOffPanY(v => Math.min(140, v + 12))}
                          className="px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 font-bold cursor-pointer"
                        >
                          ↓
                        </button>
                        <button
                          type="button"
                          onClick={() => setOffPanX(v => Math.min(140, v + 12))}
                          className="px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 font-bold cursor-pointer"
                        >
                          →
                        </button>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setOffPreviewZoom(1.35);
                          setOffPanX(0);
                          setOffPanY(0);
                        }}
                        className="px-2.5 py-1 rounded bg-sky-700 hover:bg-sky-600 font-bold cursor-pointer"
                      >
                        Reset View
                      </button>
                    </div>
                  </div>

                  <div className="text-[11px] font-num text-amber-300 font-bold text-center">
                    X:{offX} · Y:{offY} · {offScale.toFixed(2)}x · {offRotation}°
                  </div>
                </div>

                <div className="md:col-span-8 space-y-3 text-xs">
                  <div className="space-y-2">
                    <div>
                      <label className="text-white/75 font-bold">Outfit Slot</label>
                      <div className="flex flex-wrap gap-1.5 mt-1">
                        {OUTFIT_CATEGORIES.map(c => (
                          <button
                            key={c}
                            type="button"
                            onClick={() => {
                              setOffCat(c);
                              const firstId = getEffectiveItems()[c]?.[0]?.id || '';
                              setOffItemId(firstId);
                            }}
                            className={`px-2.5 py-1.5 rounded-lg uppercase font-bold text-[11px] cursor-pointer ${
                              offCat === c
                                ? 'bg-amber-400 text-slate-950'
                                : 'bg-slate-950/80 border border-white/20 text-white hover:bg-slate-800'
                            }`}
                          >
                            {c}
                          </button>
                        ))}
                      </div>
                    </div>
                    <div>
                      <label className="text-white/75 font-bold">
                        Select Item ({offsetItemsList.length})
                      </label>
                      {offsetItemsList.length === 0 ? (
                        <div className="mt-1 px-3 py-2 rounded-lg bg-slate-950/70 border border-white/15 text-white/60">
                          No items in this category yet
                        </div>
                      ) : (
                        <div className="grid grid-cols-3 sm:grid-cols-5 lg:grid-cols-6 gap-1.5 max-h-36 overflow-y-auto game-scroll p-1.5 mt-1 rounded-xl bg-slate-950/60 border border-white/15">
                          {offsetItemsList.map(it => {
                            const selected = offItemId === it.id;
                            const meta = getRarityMeta(it.rarity);
                            return (
                              <button
                                key={it.id}
                                type="button"
                                onClick={() => setOffItemId(it.id)}
                                className={`flex flex-col items-center p-1.5 rounded-xl border-2 text-center cursor-pointer transition-all ${
                                  selected
                                    ? 'border-amber-300 bg-amber-400/20 ring-2 ring-amber-300'
                                    : `${meta.borderClass} bg-black/35 hover:bg-black/55`
                                }`}
                              >
                                <ItemThumb category={offCat} itemId={it.id} size={32} />
                                <span className="text-[10px] font-bold text-white truncate w-full mt-1">
                                  {it.name}
                                </span>
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 bg-black/25 rounded-xl p-3 border border-white/15">
                    <div>
                      <div className="flex justify-between font-bold mb-1">
                        <span>Offset X</span>
                        <span className="font-num text-amber-300">{offX}</span>
                      </div>
                      <input
                        type="range"
                        min={-60}
                        max={60}
                        value={offX}
                        onChange={e => setOffX(Number(e.target.value))}
                        className="w-full accent-amber-400"
                      />
                      <input
                        type="number"
                        value={offX}
                        onChange={e => setOffX(Number(e.target.value))}
                        className="w-full mt-1 px-2 py-1 rounded bg-slate-950 border border-white/20 font-num"
                      />
                    </div>
                    <div>
                      <div className="flex justify-between font-bold mb-1">
                        <span>Offset Y</span>
                        <span className="font-num text-amber-300">{offY}</span>
                      </div>
                      <input
                        type="range"
                        min={-60}
                        max={60}
                        value={offY}
                        onChange={e => setOffY(Number(e.target.value))}
                        className="w-full accent-amber-400"
                      />
                      <input
                        type="number"
                        value={offY}
                        onChange={e => setOffY(Number(e.target.value))}
                        className="w-full mt-1 px-2 py-1 rounded bg-slate-950 border border-white/20 font-num"
                      />
                    </div>
                    <div>
                      <div className="flex justify-between font-bold mb-1">
                        <span>Scale</span>
                        <span className="font-num text-amber-300">{offScale.toFixed(2)}x</span>
                      </div>
                      <input
                        type="range"
                        min={0.3}
                        max={2.5}
                        step={0.05}
                        value={offScale}
                        onChange={e => setOffScale(Number(e.target.value))}
                        className="w-full accent-amber-400"
                      />
                      <input
                        type="number"
                        step="0.05"
                        min={0.3}
                        max={2.5}
                        value={offScale}
                        onChange={e => setOffScale(Number(e.target.value))}
                        className="w-full mt-1 px-2 py-1 rounded bg-slate-950 border border-white/20 font-num"
                      />
                    </div>
                    <div>
                      <div className="flex justify-between font-bold mb-1">
                        <span>Rotation</span>
                        <span className="font-num text-amber-300">{offRotation}°</span>
                      </div>
                      <input
                        type="range"
                        min={-180}
                        max={180}
                        value={offRotation}
                        onChange={e => setOffRotation(Number(e.target.value))}
                        className="w-full accent-amber-400"
                      />
                      <input
                        type="number"
                        min={-180}
                        max={180}
                        value={offRotation}
                        onChange={e => setOffRotation(Number(e.target.value))}
                        className="w-full mt-1 px-2 py-1 rounded bg-slate-950 border border-white/20 font-num"
                      />
                    </div>
                    <div>
                      <div className="flex justify-between font-bold mb-1">
                        <span>Width (Scale X)</span>
                        <span className="font-num text-sky-300">{offScaleX.toFixed(2)}</span>
                      </div>
                      <input
                        type="range"
                        min={0.3}
                        max={2.5}
                        step={0.05}
                        value={offScaleX}
                        onChange={e => setOffScaleX(Number(e.target.value))}
                        className="w-full accent-sky-400"
                      />
                    </div>
                    <div>
                      <div className="flex justify-between font-bold mb-1">
                        <span>Height (Scale Y)</span>
                        <span className="font-num text-sky-300">{offScaleY.toFixed(2)}</span>
                      </div>
                      <input
                        type="range"
                        min={0.3}
                        max={2.5}
                        step={0.05}
                        value={offScaleY}
                        onChange={e => setOffScaleY(Number(e.target.value))}
                        className="w-full accent-sky-400"
                      />
                    </div>
                    <div>
                      <div className="flex justify-between font-bold mb-1">
                        <span>Top Taper</span>
                        <span className="font-num text-emerald-300">{offTopScale.toFixed(2)}</span>
                      </div>
                      <input
                        type="range"
                        min={0.3}
                        max={2.2}
                        step={0.05}
                        value={offTopScale}
                        onChange={e => setOffTopScale(Number(e.target.value))}
                        className="w-full accent-emerald-400"
                      />
                    </div>
                    <div>
                      <div className="flex justify-between font-bold mb-1">
                        <span>Bottom Taper</span>
                        <span className="font-num text-emerald-300">{offBottomScale.toFixed(2)}</span>
                      </div>
                      <input
                        type="range"
                        min={0.3}
                        max={2.2}
                        step={0.05}
                        value={offBottomScale}
                        onChange={e => setOffBottomScale(Number(e.target.value))}
                        className="w-full accent-emerald-400"
                      />
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 bg-black/25 rounded-xl p-2.5 border border-white/15">
                    <label className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-slate-800 border border-white/20 font-bold text-[11px] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={offFlipX}
                        onChange={e => setOffFlipX(e.target.checked)}
                        className="accent-amber-400"
                      />
                      <span>Flip Horizontal</span>
                    </label>
                    <input
                      type="text"
                      value={offImgUrl}
                      onChange={e => setOffImgUrl(e.target.value)}
                      placeholder="Optional custom PNG override URL..."
                      className="flex-1 min-w-[160px] px-2.5 py-1.5 rounded bg-slate-950/80 border border-white/20 text-[11px] text-white"
                    />
                    <label className="px-2.5 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-500 font-bold text-[11px] cursor-pointer">
                      {uploadingField === 'offset' ? 'Uploading...' : 'Upload Sprite PNG'}
                      <input
                        type="file"
                        accept="image/png,image/webp,image/jpeg"
                        className="hidden"
                        onChange={e => {
                          const f = e.target.files?.[0];
                          if (f) uploadPngField(f, `off_${offCat}`, 'offset', setOffImgUrl);
                          e.target.value = '';
                        }}
                      />
                    </label>
                    {offImgUrl && (
                      <button
                        type="button"
                        onClick={() => setOffImgUrl('')}
                        className="px-2.5 py-1.5 rounded-lg bg-slate-700 hover:bg-slate-600 font-bold text-[11px] cursor-pointer"
                      >
                        Clear PNG
                      </button>
                    )}
                  </div>

                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={handleSaveOffset}
                      className="px-4 py-2 rounded-xl bg-gradient-to-r from-amber-400 to-orange-500 text-slate-950 font-display font-bold text-xs cursor-pointer shadow"
                    >
                      Save Offset &amp; Warp to All Players
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setOffX(0);
                        setOffY(0);
                        setOffScale(1);
                        setOffScaleX(1);
                        setOffScaleY(1);
                        setOffTopScale(1);
                        setOffBottomScale(1);
                        setOffFlipX(false);
                        setOffRotation(0);
                      }}
                      className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-white font-bold text-xs cursor-pointer"
                    >
                      Reset All
                    </button>
                  </div>
                </div>
              </div>
            </div>

            {/* 4. CATALOG MANAGER (CASCADING DELETE & PRICE EDIT) */}
            <div className="bg-white/15 backdrop-blur-sm border border-white/25 rounded-2xl p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="font-display text-base font-bold text-amber-300">
                  CATALOG MANAGER — DELETE &amp; PRICING ({economyCatalog.length})
                </h3>
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <input
                    type="text"
                    value={catalogSearch}
                    onChange={e => setCatalogSearch(e.target.value)}
                    placeholder="Filter catalog..."
                    className="px-3 py-1.5 rounded-lg bg-slate-950/80 border border-white/20 text-white"
                  />
                  <select
                    value={catalogFilter}
                    onChange={e => setCatalogFilter(e.target.value as 'all' | 'skin' | 'bg' | 'frame' | OutfitCategory)}
                    className="px-3 py-1.5 rounded-lg bg-slate-950/80 border border-white/20 text-white uppercase"
                  >
                    <option value="all">ALL</option>
                    <option value="skin">SKINS</option>
                    <option value="bg">BACKGROUNDS</option>
                    <option value="frame">AVATAR FRAMES</option>
                    {OUTFIT_CATEGORIES.map(c => (
                      <option key={c} value={c}>{c}</option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 max-h-[52vh] overflow-y-auto game-scroll pr-1">
                {economyCatalog
                  .filter(item => catalogFilter === 'all' || item.kind === catalogFilter)
                  .filter(
                    item =>
                      !catalogSearch.trim() ||
                      item.name.toLowerCase().includes(catalogSearch.toLowerCase()) ||
                      item.id.toLowerCase().includes(catalogSearch.toLowerCase()),
                  )
                  .map(item => {
                    const key = `${item.kind}:${item.id}`;
                    const protectedDefault = key === 'skin:stick_white' || key === 'bg:default' || key === 'frame:classic';
                    const ownedCount = stats?.ownershipCounts[key] || 0;
                    const ov = stats?.customPrices[key];
                    const effPrice = ov ? ov.price : item.price;
                    const effCur = ov ? ov.currency : item.currency;
                    const meta = getRarityMeta(item.rarity);
                    return (
                      <div
                        key={key}
                        className={`flex items-center justify-between gap-2 bg-black/30 rounded-2xl border-2 ${meta.borderClass} ${meta.shineClass} p-2.5 text-xs`}
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          {renderCatalogThumb(item.kind as TradeItemRef['kind'], item.id, 40)}
                          <div className="min-w-0">
                            <div className="font-bold text-white truncate">{item.name}</div>
                            <div className="text-[10px] text-white/65 truncate">
                              {item.kind.toUpperCase()} · {item.id} · Owned: {ownedCount}
                            </div>
                            <div className="text-[10px] font-num font-bold text-amber-300 flex items-center gap-1.5">
                              <span>{effPrice} {effCur === 'blue' ? '💎' : '🪙'}</span>
                              <span className={`font-sans uppercase ${meta.textClass}`}>{meta.label}</span>
                              {item.notForSale && (
                                <span className="px-1 rounded bg-rose-600 text-white font-sans text-[9px]">NOT FOR SALE</span>
                              )}
                            </div>
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center justify-end gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => handleLoadItemIntoEditor(item.kind, item.id)}
                            className="px-2 py-1 rounded bg-emerald-600 hover:bg-emerald-500 font-bold text-[11px] cursor-pointer"
                          >
                            Edit
                          </button>
                          <button
                            type="button"
                            onClick={() => handleToggleNotForSale(item.kind, item.id)}
                            className={`px-2 py-1 rounded font-bold text-[11px] cursor-pointer ${
                              item.notForSale
                                ? 'bg-amber-500 text-slate-950 hover:bg-amber-400'
                                : 'bg-slate-700 text-white hover:bg-slate-600'
                            }`}
                            title="Toggle Not For Sale (Exclusive)"
                          >
                            {item.notForSale ? 'Excl.' : 'Sale'}
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setPriceEdit({
                                kind: item.kind,
                                id: item.id,
                                name: item.name,
                                price: effPrice,
                                currency: effCur,
                              })
                            }
                            className="px-2 py-1 rounded bg-sky-600 hover:bg-sky-500 font-bold text-[11px] cursor-pointer"
                          >
                            Price
                          </button>
                          {!protectedDefault && (
                            <button
                              type="button"
                              onClick={() => {
                                if (confirmRemoveCatalogKey === key) {
                                  handleRemoveCatalogItem(item.kind, item.id);
                                } else {
                                  setConfirmRemoveCatalogKey(key);
                                }
                              }}
                              className={`px-2 py-1 rounded font-bold text-[11px] cursor-pointer ${
                                confirmRemoveCatalogKey === key
                                  ? 'bg-red-600 ring-2 ring-white'
                                  : 'bg-rose-800 hover:bg-rose-700'
                              }`}
                            >
                              {confirmRemoveCatalogKey === key ? 'Sure?' : 'Delete'}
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

        {/* TAB 2C: DAILY LUCKY SPIN, MULTI-CATEGORY MYSTERY PACKS & BLACKLISTED ITEMS STUDIO */}
        {tab === 'spin-packs' && (hasAdminPerm('tab_items') || hasAdminPerm('tab_settings')) && (
          <div className="space-y-4">
            {/* TOP STUDIO HEADER */}
            <div className="bg-slate-950/60 border border-amber-400/50 rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="font-display text-xl font-bold text-amber-300 flex items-center gap-2">
                  <Sparkles className="w-5 h-5" />
                  <span>Daily Lucky Spin · Multi-Category Mystery Packs · Blacklisted Items</span>
                </h2>
                <p className="text-xs text-white/80">
                  Manage Lucky Spin weights &amp; rewards, create/edit Mystery Packs across all 5 categories, customize pack drop pools, and lock team/exclusive items from player trades.
                </p>
              </div>
              <div className="flex items-center gap-2 text-xs">
                <span className="px-2.5 py-1 rounded-lg bg-purple-500/20 border border-purple-400/50 text-purple-200 font-bold">
                  {mysteryPacksList.length} Active Packs
                </span>
                <span className="px-2.5 py-1 rounded-lg bg-rose-500/20 border border-rose-400/50 text-rose-200 font-bold">
                  {blacklistIds.length} Blacklisted Items
                </span>
              </div>
            </div>

            {/* 1. DAILY LUCKY SPIN EDITOR */}
            <div className="bg-white/15 backdrop-blur-sm border border-amber-400/50 rounded-2xl p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="font-display text-lg font-bold text-amber-300 flex items-center gap-2">
                    <Sparkles className="w-5 h-5" />
                    <span>Daily Lucky Spin Wheel ({wheelDraft.length} Slices)</span>
                  </h3>
                  <p className="text-[11px] text-white/80">
                    Customize every slice, weight probability, currency/XP drops, Rare Skin rolls, or pick which category Mystery Pack a slice awards.
                  </p>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() =>
                      setWheelDraft(prev => [
                        ...prev,
                        {
                          id: `seg_${Date.now()}`,
                          label: '+150 🪙',
                          weight: 10,
                          color: '#f59e0b',
                          gold: 150,
                          blue: 0,
                          xp: 50,
                          randomItem: false,
                          randomPremium: false,
                        },
                      ])
                    }
                    className="px-2.5 py-1 rounded-lg bg-emerald-500 text-slate-950 text-xs font-extrabold cursor-pointer"
                  >
                    + Add Slice
                  </button>
                  <button
                    type="button"
                    onClick={() => setWheelDraft(WHEEL_SEGMENTS.map(s => ({ ...s })))}
                    className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-white text-xs font-bold cursor-pointer"
                  >
                    Reset Defaults
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 max-h-96 overflow-y-auto game-scroll pr-1">
                {wheelDraft.map((seg, idx) => {
                  const totalWeight = Math.max(
                    1,
                    wheelDraft.reduce((acc, s) => acc + Math.max(1, Number(s.weight) || 1), 0),
                  );
                  const pct = (((Math.max(1, Number(seg.weight) || 1)) / totalWeight) * 100).toFixed(1);
                  const specialMode = seg.randomPremium ? 'rare_skin' : seg.randomItem ? 'pack' : 'none';
                  return (
                    <div
                      key={seg.id || idx}
                      className="rounded-xl bg-slate-950/85 border border-white/15 p-3 space-y-2 text-xs"
                    >
                      <div className="flex flex-wrap items-center gap-2">
                        <input
                          type="color"
                          value={seg.color || '#f59e0b'}
                          onChange={e => {
                            const next = [...wheelDraft];
                            next[idx] = { ...seg, color: e.target.value };
                            setWheelDraft(next);
                          }}
                          className="w-8 h-7 rounded cursor-pointer bg-transparent border-0"
                          title="Slice color"
                        />
                        <input
                          type="text"
                          value={seg.label}
                          placeholder="Label"
                          onChange={e => {
                            const next = [...wheelDraft];
                            next[idx] = { ...seg, label: e.target.value };
                            setWheelDraft(next);
                          }}
                          className="flex-1 min-w-[110px] px-2 py-1 rounded bg-slate-900 border border-slate-700 text-white font-bold"
                        />
                        <span className="px-2 py-0.5 rounded bg-amber-400/20 text-amber-300 font-num text-[11px] font-bold">
                          {pct}%
                        </span>
                        <button
                          type="button"
                          disabled={wheelDraft.length <= 2}
                          onClick={() => setWheelDraft(prev => prev.filter((_, i) => i !== idx))}
                          className="p-1 rounded bg-rose-700 hover:bg-rose-600 disabled:opacity-35 text-white cursor-pointer"
                          title="Delete slice"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>

                      <div className="grid grid-cols-5 gap-1.5 items-end">
                        <div>
                          <label className="block text-[9px] text-slate-400">Weight</label>
                          <input
                            type="number"
                            min={1}
                            value={seg.weight}
                            onChange={e => {
                              const next = [...wheelDraft];
                              next[idx] = { ...seg, weight: Math.max(1, Number(e.target.value) || 1) };
                              setWheelDraft(next);
                            }}
                            className="w-full px-1.5 py-1 rounded bg-slate-900 border border-slate-700 font-num text-white"
                          />
                        </div>
                        <div>
                          <label className="block text-[9px] text-amber-300">Gold 🪙</label>
                          <input
                            type="number"
                            min={0}
                            value={seg.gold}
                            onChange={e => {
                              const next = [...wheelDraft];
                              next[idx] = { ...seg, gold: Math.max(0, Number(e.target.value) || 0) };
                              setWheelDraft(next);
                            }}
                            className="w-full px-1.5 py-1 rounded bg-slate-900 border border-slate-700 font-num text-white"
                          />
                        </div>
                        <div>
                          <label className="block text-[9px] text-sky-300">Blue 💎</label>
                          <input
                            type="number"
                            min={0}
                            value={seg.blue}
                            onChange={e => {
                              const next = [...wheelDraft];
                              next[idx] = { ...seg, blue: Math.max(0, Number(e.target.value) || 0) };
                              setWheelDraft(next);
                            }}
                            className="w-full px-1.5 py-1 rounded bg-slate-900 border border-slate-700 font-num text-white"
                          />
                        </div>
                        <div>
                          <label className="block text-[9px] text-emerald-300">XP</label>
                          <input
                            type="number"
                            min={0}
                            value={seg.xp}
                            onChange={e => {
                              const next = [...wheelDraft];
                              next[idx] = { ...seg, xp: Math.max(0, Number(e.target.value) || 0) };
                              setWheelDraft(next);
                            }}
                            className="w-full px-1.5 py-1 rounded bg-slate-900 border border-slate-700 font-num text-white"
                          />
                        </div>
                        <div>
                          <label className="block text-[9px] text-purple-300">Bonus Type</label>
                          <select
                            value={specialMode}
                            onChange={e => {
                              const v = e.target.value;
                              const next = [...wheelDraft];
                              next[idx] = {
                                ...seg,
                                randomItem: v === 'pack',
                                randomPremium: v === 'rare_skin',
                                packId: v === 'pack' ? seg.packId || mysteryPacksList[0]?.id || 'mystery_pack_normal' : undefined,
                              };
                              setWheelDraft(next);
                            }}
                            className="w-full px-1 py-1 rounded bg-slate-900 border border-slate-700 text-white text-[11px]"
                          >
                            <option value="none">None</option>
                            <option value="pack">+1 Pack</option>
                            <option value="rare_skin">Rare Skin</option>
                          </select>
                        </div>
                      </div>

                      {specialMode === 'pack' && (
                        <div>
                          <label className="block text-[9px] text-purple-300 mb-0.5">Awarded Mystery Pack</label>
                          <select
                            value={seg.packId || mysteryPacksList[0]?.id || 'mystery_pack_normal'}
                            onChange={e => {
                              const next = [...wheelDraft];
                              next[idx] = { ...seg, packId: e.target.value };
                              setWheelDraft(next);
                            }}
                            className="w-full px-2 py-1 rounded bg-slate-900 border border-purple-400/50 text-white font-bold text-[11px]"
                          >
                            {mysteryPacksList.map(p => (
                              <option key={p.id} value={p.id}>
                                {p.name} ({p.category.toUpperCase()})
                              </option>
                            ))}
                          </select>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>

              <button
                type="button"
                disabled={wheelSaving || !adminToken}
                onClick={async () => {
                  if (!adminToken) return;
                  setWheelSaving(true);
                  try {
                    const r = await apiFetch<{ segments: WheelSegmentDef[]; catalog?: CatalogSyncPayload }>(
                      '/api/admin/lucky-spin/config',
                      {
                        method: 'POST',
                        token: adminToken,
                        body: { segments: wheelDraft },
                      },
                    );
                    if (r.segments) setWheelDraft(r.segments.map(s => ({ ...s })));
                    if (r.catalog) applyCatalogState(r.catalog);
                    sound.buy();
                    flash('Daily Lucky Spin wheel updated live!');
                  } catch (err) {
                    flash(err instanceof Error ? err.message : 'Failed to save wheel config');
                  } finally {
                    setWheelSaving(false);
                  }
                }}
                className="w-full py-2.5 rounded-xl bg-gradient-to-r from-amber-400 to-orange-500 text-slate-950 font-display font-black text-xs cursor-pointer disabled:opacity-50"
              >
                {wheelSaving ? 'Saving Lucky Spin...' : 'Save Daily Lucky Spin Wheel'}
              </button>
            </div>

            {/* 2. MULTI-CATEGORY MYSTERY PACKS STUDIO */}
            <div className="bg-white/15 backdrop-blur-sm border border-purple-400/50 rounded-2xl p-4 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  <img
                    src={resolveServerUrl(MYSTERY_PACK_IMAGE_URL)}
                    alt="Mystery Packs"
                    crossOrigin="anonymous"
                    decoding="async"
                    referrerPolicy="no-referrer"
                    className="w-10 h-10 rounded-xl border border-amber-300 object-cover shrink-0"
                  />
                  <div>
                    <h3 className="font-display text-lg font-bold text-purple-200">
                      Multi-Category Mystery Packs Manager ({mysteryPacksList.length})
                    </h3>
                    <p className="text-[11px] text-white/80">
                      Create &amp; edit Mystery Packs across Normal, Prem, Rare, Event &amp; Ultra tiers, customize artwork, prices, and per-pack item drop pools.
                    </p>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  {MYSTERY_PACK_CATEGORIES.map(cat => (
                    <button
                      key={cat.id}
                      type="button"
                      onClick={() => setPackDraft(makeFreshPackDraft(cat.id))}
                      style={{ borderColor: cat.color }}
                      className="px-2.5 py-1 rounded-lg bg-slate-950/85 hover:bg-slate-800 border text-[11px] font-bold text-white cursor-pointer"
                    >
                      + New {cat.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
                {/* LEFT: EXISTING MYSTERY PACKS LIST */}
                <div className="lg:col-span-5 space-y-2.5">
                  <div className="flex flex-wrap gap-1 text-[11px]">
                    <button
                      type="button"
                      onClick={() => setPackCatFilter('all')}
                      className={`px-2.5 py-1 rounded-lg font-bold cursor-pointer ${
                        packCatFilter === 'all' ? 'bg-amber-400 text-slate-950' : 'bg-slate-950/75 text-slate-300'
                      }`}
                    >
                      All ({mysteryPacksList.length})
                    </button>
                    {MYSTERY_PACK_CATEGORIES.map(cat => (
                      <button
                        key={cat.id}
                        type="button"
                        onClick={() => setPackCatFilter(cat.id)}
                        className={`px-2.5 py-1 rounded-lg font-bold cursor-pointer ${
                          packCatFilter === cat.id ? 'bg-purple-500 text-white' : 'bg-slate-950/75 text-slate-300'
                        }`}
                      >
                        {cat.label}
                      </button>
                    ))}
                  </div>

                  <div className="space-y-2 max-h-[540px] overflow-y-auto game-scroll pr-1">
                    {mysteryPacksList
                      .filter(p => packCatFilter === 'all' || p.category === packCatFilter)
                      .map(pack => {
                        const catMeta = MYSTERY_PACK_CATEGORIES.find(c => c.id === pack.category);
                        const accent = pack.color || getPackCategoryColor(pack.category);
                        const isSelected = packDraft.id === pack.id;
                        return (
                          <div
                            key={pack.id}
                            style={{ borderColor: isSelected ? '#fde047' : accent }}
                            className={`rounded-xl p-2.5 border-2 flex items-center justify-between gap-2 text-xs ${
                              isSelected ? 'bg-purple-950/75 ring-1 ring-amber-300' : 'bg-slate-950/80'
                            }`}
                          >
                            <div className="flex items-center gap-2.5 min-w-0">
                              <img
                                src={resolveServerUrl(pack.imageUrl || MYSTERY_PACK_IMAGE_URL)}
                                alt={pack.name}
                                crossOrigin="anonymous"
                                decoding="async"
                                referrerPolicy="no-referrer"
                                className="w-11 h-11 rounded-lg object-cover border border-white/25 shrink-0"
                              />
                              <div className="min-w-0">
                                <div className="font-bold text-white truncate">{pack.name}</div>
                                <div className="flex flex-wrap items-center gap-1 mt-0.5 text-[10px]">
                                  <span
                                    style={{ backgroundColor: `${accent}33`, borderColor: accent }}
                                    className="px-1.5 py-0.5 rounded border font-black uppercase text-white"
                                  >
                                    {catMeta?.label || pack.category}
                                  </span>
                                  <span className="font-num font-bold text-amber-300">
                                    {pack.price} {pack.currency === 'blue' ? '💎' : '🪙'}
                                  </span>
                                  {pack.notForSale && (
                                    <span className="px-1 rounded bg-rose-600 text-white font-bold">EXCL</span>
                                  )}
                                </div>
                                <div className="text-[10px] text-slate-400">
                                  {pack.poolMode === 'custom'
                                    ? `Custom Pool (${pack.entries.length} drops)`
                                    : 'All Catalog Drops'}
                                </div>
                              </div>
                            </div>

                            <div className="flex flex-col gap-1 shrink-0">
                              <button
                                type="button"
                                onClick={() => setPackDraft({ ...pack, entries: [...(pack.entries || [])] })}
                                className="px-2.5 py-1 rounded bg-sky-600 hover:bg-sky-500 text-white font-bold text-[11px] cursor-pointer"
                              >
                                Edit
                              </button>
                              <button
                                type="button"
                                disabled={mysteryPacksList.length <= 1 || !adminToken}
                                onClick={async () => {
                                  if (!adminToken) return;
                                  try {
                                    const r = await apiFetch<{ packs: MysteryPackDef[]; catalog?: CatalogSyncPayload }>(
                                      `/api/admin/mystery-packs/${encodeURIComponent(pack.id)}`,
                                      { method: 'DELETE', token: adminToken },
                                    );
                                    if (r.packs) {
                                      const nextList = r.packs.map(p => ({ ...p, entries: [...(p.entries || [])] }));
                                      setMysteryPacksList(nextList);
                                      if (packDraft.id === pack.id && nextList[0]) {
                                        setPackDraft({ ...nextList[0], entries: [...(nextList[0].entries || [])] });
                                      }
                                    }
                                    if (r.catalog) applyCatalogState(r.catalog);
                                    sound.click();
                                    flash(`Deleted Mystery Pack "${pack.name}"`);
                                  } catch (err) {
                                    flash(err instanceof Error ? err.message : 'Failed to delete Mystery Pack');
                                  }
                                }}
                                className="px-2.5 py-1 rounded bg-rose-700 hover:bg-rose-600 disabled:opacity-40 text-white font-bold text-[11px] cursor-pointer"
                              >
                                Delete
                              </button>
                            </div>
                          </div>
                        );
                      })}
                  </div>
                </div>

                {/* RIGHT: CREATE / EDIT MYSTERY PACK & DROP POOL */}
                <div className="lg:col-span-7 bg-slate-950/80 border border-white/15 rounded-2xl p-3.5 space-y-3 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <div className="font-display text-base font-bold text-amber-300">
                      {mysteryPacksList.some(p => p.id === packDraft.id)
                        ? `Editing Pack: ${packDraft.name || packDraft.id}`
                        : `Creating New ${packDraft.category.toUpperCase()} Mystery Pack`}
                    </div>
                    <span className="font-mono text-[10px] text-slate-400">{packDraft.id}</span>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    <div className="col-span-2">
                      <label className="block text-[10px] text-slate-300 mb-0.5">Pack Name</label>
                      <input
                        type="text"
                        value={packDraft.name}
                        placeholder="e.g. Ultra Neon Crate"
                        onChange={e => setPackDraft(prev => ({ ...prev, name: e.target.value }))}
                        className="w-full px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-white font-bold"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] text-slate-300 mb-0.5">Category</label>
                      <select
                        value={packDraft.category}
                        onChange={e => {
                          const cat = e.target.value as MysteryPackCategory;
                          setPackDraft(prev => ({ ...prev, category: cat, color: getPackCategoryColor(cat) }));
                        }}
                        className="w-full px-2 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-white font-bold"
                      >
                        {MYSTERY_PACK_CATEGORIES.map(c => (
                          <option key={c.id} value={c.id}>{c.label}</option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-[10px] text-slate-300 mb-0.5">Accent Color</label>
                      <input
                        type="color"
                        value={packDraft.color || getPackCategoryColor(packDraft.category)}
                        onChange={e => setPackDraft(prev => ({ ...prev, color: e.target.value }))}
                        className="w-full h-8 rounded bg-slate-900 border border-slate-700 cursor-pointer"
                      />
                    </div>

                    <div className="col-span-2 sm:col-span-4">
                      <label className="block text-[10px] text-slate-300 mb-0.5">Description</label>
                      <input
                        type="text"
                        value={packDraft.description || ''}
                        placeholder="Short crate description shown in Shop..."
                        onChange={e => setPackDraft(prev => ({ ...prev, description: e.target.value }))}
                        className="w-full px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-white"
                      />
                    </div>

                    <div>
                      <label className="block text-[10px] text-amber-300 mb-0.5">Shop Price</label>
                      <input
                        type="number"
                        min={0}
                        value={packDraft.price}
                        onChange={e => setPackDraft(prev => ({ ...prev, price: Math.max(0, Number(e.target.value) || 0) }))}
                        className="w-full px-2 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-white font-num font-bold"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] text-sky-300 mb-0.5">Currency</label>
                      <select
                        value={packDraft.currency}
                        onChange={e =>
                          setPackDraft(prev => ({ ...prev, currency: e.target.value === 'blue' ? 'blue' : 'gold' }))
                        }
                        className="w-full px-2 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-white font-bold"
                      >
                        <option value="gold">Gold 🪙</option>
                        <option value="blue">Blue 💎</option>
                      </select>
                    </div>
                    <div className="col-span-2 flex items-end">
                      <label className="flex items-center gap-2 px-3 py-1.5 rounded-lg bg-slate-900 border border-slate-700 font-bold cursor-pointer w-full">
                        <input
                          type="checkbox"
                          checked={Boolean(packDraft.notForSale)}
                          onChange={e => setPackDraft(prev => ({ ...prev, notForSale: e.target.checked }))}
                        />
                        <span>Not For Sale (Exclusive / Spin Only)</span>
                      </label>
                    </div>
                  </div>

                  {/* Artwork & Bonus Roll Config */}
                  <div className="flex flex-wrap items-center gap-2 bg-slate-900/75 border border-slate-800 rounded-xl p-2.5">
                    <img
                      src={resolveServerUrl(packDraft.imageUrl || MYSTERY_PACK_IMAGE_URL)}
                      alt="Pack Artwork"
                      crossOrigin="anonymous"
                      decoding="async"
                      referrerPolicy="no-referrer"
                      className="w-10 h-10 rounded-lg border border-amber-300 object-cover shrink-0"
                    />
                    <input
                      type="text"
                      value={packDraft.imageUrl || ''}
                      placeholder="Custom Pack Image URL (blank = default Mystery Pack art)"
                      onChange={e => setPackDraft(prev => ({ ...prev, imageUrl: e.target.value }))}
                      className="flex-1 min-w-[150px] px-2.5 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-white"
                    />
                    <label className="px-2.5 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-500 text-white font-bold cursor-pointer">
                      {uploadingField === 'pack_art' ? 'Uploading...' : 'Upload Art PNG'}
                      <input
                        type="file"
                        accept="image/png,image/webp,image/jpeg"
                        className="hidden"
                        onChange={e => {
                          const f = e.target.files?.[0];
                          if (f) {
                            uploadPngField(f, `pack_${packDraft.category}`, 'pack_art', url =>
                              setPackDraft(prev => ({ ...prev, imageUrl: url })),
                            );
                          }
                          e.target.value = '';
                        }}
                      />
                    </label>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-5 gap-1.5 items-end bg-slate-900/75 border border-slate-800 rounded-xl p-2.5">
                    <label className="flex items-center gap-1.5 font-bold cursor-pointer col-span-2 sm:col-span-1">
                      <input
                        type="checkbox"
                        checked={packDraft.bonusPowerup !== false}
                        onChange={e => setPackDraft(prev => ({ ...prev, bonusPowerup: e.target.checked }))}
                      />
                      <span className="text-[11px]">+PowerUp</span>
                    </label>
                    <div>
                      <label className="block text-[9px] text-amber-300">Min Gold</label>
                      <input
                        type="number"
                        min={0}
                        value={packDraft.bonusGoldMin ?? 0}
                        onChange={e => setPackDraft(prev => ({ ...prev, bonusGoldMin: Math.max(0, Number(e.target.value) || 0) }))}
                        className="w-full px-1.5 py-1 rounded bg-slate-950 border border-slate-700 font-num text-white"
                      />
                    </div>
                    <div>
                      <label className="block text-[9px] text-amber-300">Max Gold</label>
                      <input
                        type="number"
                        min={0}
                        value={packDraft.bonusGoldMax ?? 0}
                        onChange={e => setPackDraft(prev => ({ ...prev, bonusGoldMax: Math.max(0, Number(e.target.value) || 0) }))}
                        className="w-full px-1.5 py-1 rounded bg-slate-950 border border-slate-700 font-num text-white"
                      />
                    </div>
                    <div>
                      <label className="block text-[9px] text-sky-300">Blue % (0-100)</label>
                      <input
                        type="number"
                        min={0}
                        max={100}
                        value={packDraft.bonusBlueChance ?? 0}
                        onChange={e =>
                          setPackDraft(prev => ({
                            ...prev,
                            bonusBlueChance: Math.max(0, Math.min(100, Number(e.target.value) || 0)),
                          }))
                        }
                        className="w-full px-1.5 py-1 rounded bg-slate-950 border border-slate-700 font-num text-white"
                      />
                    </div>
                    <div>
                      <label className="block text-[9px] text-sky-300">Blue Amt</label>
                      <input
                        type="number"
                        min={0}
                        value={packDraft.bonusBlueAmount ?? 0}
                        onChange={e => setPackDraft(prev => ({ ...prev, bonusBlueAmount: Math.max(0, Number(e.target.value) || 0) }))}
                        className="w-full px-1.5 py-1 rounded bg-slate-950 border border-slate-700 font-num text-white"
                      />
                    </div>
                  </div>

                  {/* Drop Pool Mode + Item Picker */}
                  <div className="space-y-2 bg-slate-900/75 border border-slate-800 rounded-xl p-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-bold text-purple-200">Crate Item Drop Pool:</span>
                      <div className="flex gap-1.5">
                        <button
                          type="button"
                          onClick={() => setPackDraft(prev => ({ ...prev, poolMode: 'all' }))}
                          className={`px-2.5 py-1 rounded-lg font-bold cursor-pointer ${
                            packDraft.poolMode === 'all' ? 'bg-amber-400 text-slate-950' : 'bg-slate-800 text-slate-300'
                          }`}
                        >
                          All Catalog Items
                        </button>
                        <button
                          type="button"
                          onClick={() => setPackDraft(prev => ({ ...prev, poolMode: 'custom' }))}
                          className={`px-2.5 py-1 rounded-lg font-bold cursor-pointer ${
                            packDraft.poolMode === 'custom' ? 'bg-purple-500 text-white' : 'bg-slate-800 text-slate-300'
                          }`}
                        >
                          Curated Pool ({packDraft.entries.length})
                        </button>
                      </div>
                    </div>

                    {/* Visual Mystery Pack Drop Pool Picker */}
                    <div className="space-y-2 rounded-xl bg-slate-950/70 border border-slate-800 p-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <div className="relative flex-1 min-w-[160px]">
                          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                          <input
                            type="text"
                            value={poolPickSearch}
                            onChange={e => setPoolPickSearch(e.target.value)}
                            placeholder="Search item name or ID..."
                            className="w-full pl-8 pr-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-xs text-white focus:outline-none focus:border-purple-400"
                          />
                        </div>
                        <div className="flex items-center gap-1.5">
                          <span className="text-[10px] font-bold text-slate-400">Weight:</span>
                          <input
                            type="number"
                            min={1}
                            value={poolPickWeight}
                            onChange={e => setPoolPickWeight(Math.max(1, Number(e.target.value) || 1))}
                            className="w-16 px-2 py-1 rounded-lg bg-slate-900 border border-slate-700 font-num text-xs text-white text-center"
                          />
                        </div>
                      </div>

                      {/* Category Pill Tabs */}
                      <div className="flex flex-wrap gap-1">
                        {(
                          [
                            { id: 'all', label: 'All' },
                            { id: 'skin', label: 'Skins' },
                            { id: 'dog', label: 'Dogs' },
                            { id: 'bg', label: 'Backgrounds' },
                            ...OUTFIT_CATEGORIES.map(c => ({ id: c, label: c.charAt(0).toUpperCase() + c.slice(1) })),
                          ] as Array<{ id: 'all' | MysteryPackPoolEntry['kind']; label: string }>
                        ).map(cat => (
                          <button
                            key={cat.id}
                            type="button"
                            onClick={() => setPoolPickKind(cat.id)}
                            className={`px-2 py-0.5 rounded-md text-[10px] font-bold cursor-pointer ${
                              poolPickKind === cat.id
                                ? 'bg-purple-500 text-white'
                                : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                            }`}
                          >
                            {cat.label}
                          </button>
                        ))}
                      </div>

                      {/* Rarity Filter Pills */}
                      <div className="flex flex-wrap items-center gap-1">
                        <span className="text-[9px] uppercase font-bold text-slate-400 mr-1">Rarity:</span>
                        <button
                          type="button"
                          onClick={() => setPoolPickRarity('all')}
                          className={`px-2 py-0.5 rounded-md text-[10px] font-bold cursor-pointer ${
                            poolPickRarity === 'all'
                              ? 'bg-amber-400 text-slate-950'
                              : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                          }`}
                        >
                          All
                        </button>
                        {RARITY_LIST.map(rar => {
                          const rm = getRarityMeta(rar);
                          return (
                            <button
                              key={rar}
                              type="button"
                              onClick={() => setPoolPickRarity(rar)}
                              className={`px-2 py-0.5 rounded-md text-[10px] font-bold border cursor-pointer ${
                                poolPickRarity === rar
                                  ? rm.badgeClass
                                  : 'bg-slate-800 border-slate-700 text-slate-300 hover:bg-slate-700'
                              }`}
                            >
                              {rm.label}
                            </button>
                          );
                        })}
                      </div>

                      {/* Visual Item Grid */}
                      {(() => {
                        const candidates: Array<{
                          kind: MysteryPackPoolEntry['kind'];
                          id: string;
                          name: string;
                          rarity: CanonicalRarity;
                          priceText: string;
                        }> = [
                          ...effectiveSkins
                            .filter(s => s.id !== 'stick_white')
                            .map(s => ({
                              kind: 'skin' as const,
                              id: s.id,
                              name: s.name,
                              rarity: normalizeRarity(s.rarity),
                              priceText: s.notForSale
                                ? 'Exclusive'
                                : `${s.price} ${s.currency === 'blue' ? 'TC' : '🪙'}`,
                            })),
                          ...effectiveBgs
                            .filter(b => b.id !== 'default')
                            .map(b => ({
                              kind: 'bg' as const,
                              id: b.id,
                              name: b.name,
                              rarity: normalizeRarity(b.rarity),
                              priceText: b.notForSale
                                ? 'Exclusive'
                                : `${b.price} ${b.currency === 'blue' ? 'TC' : '🪙'}`,
                            })),
                          ...DOGS.filter(d => d.id !== 'none').map(d => ({
                            kind: 'dog' as const,
                            id: d.id,
                            name: d.name,
                            rarity: normalizeRarity(d.id === 'shadow' ? 'ultra' : d.id === 'cyber' ? 'event' : 'rare'),
                            priceText: `${d.price} ${d.currency === 'blue' ? 'TC' : '🪙'}`,
                          })),
                          ...OUTFIT_CATEGORIES.flatMap(cat =>
                            (effectiveItems[cat] || []).map(it => ({
                              kind: cat as MysteryPackPoolEntry['kind'],
                              id: it.id,
                              name: it.name,
                              rarity: normalizeRarity(it.rarity),
                              priceText: it.notForSale
                                ? 'Exclusive'
                                : `${it.price} ${it.currency === 'blue' ? 'TC' : '🪙'}`,
                            })),
                          ),
                        ];

                        const q = poolPickSearch.trim().toLowerCase();
                        const filtered = candidates.filter(c => {
                          if (poolPickKind !== 'all' && c.kind !== poolPickKind) return false;
                          if (poolPickRarity !== 'all' && c.rarity !== poolPickRarity) return false;
                          if (q && !c.name.toLowerCase().includes(q) && !c.id.toLowerCase().includes(q)) return false;
                          return true;
                        });

                        const existingMap = new Map<string, number>();
                        for (const en of packDraft.entries) {
                          existingMap.set(`${en.kind}:${en.id}`, en.weight);
                        }

                        return filtered.length === 0 ? (
                          <div className="py-5 text-center text-[11px] text-slate-400">
                            No items match these filters.
                          </div>
                        ) : (
                          <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5 max-h-56 overflow-y-auto game-scroll pr-1">
                            {filtered.map(opt => {
                              const rm = getRarityMeta(opt.rarity);
                              const existingWeight = existingMap.get(`${opt.kind}:${opt.id}`);
                              const inPool = typeof existingWeight === 'number';
                              return (
                                <button
                                  key={`${opt.kind}:${opt.id}`}
                                  type="button"
                                  onClick={() => {
                                    sound.click();
                                    setPackDraft(prev => {
                                      const existingIdx = prev.entries.findIndex(
                                        e => e.kind === opt.kind && e.id === opt.id,
                                      );
                                      const nextEntries = [...prev.entries];
                                      if (existingIdx >= 0) {
                                        nextEntries[existingIdx] = {
                                          kind: opt.kind,
                                          id: opt.id,
                                          weight: poolPickWeight,
                                        };
                                      } else {
                                        nextEntries.push({
                                          kind: opt.kind,
                                          id: opt.id,
                                          weight: poolPickWeight,
                                        });
                                      }
                                      return { ...prev, poolMode: 'custom', entries: nextEntries };
                                    });
                                  }}
                                  className={`rounded-lg border p-1.5 text-left flex items-center gap-2 transition-colors cursor-pointer ${
                                    inPool
                                      ? 'bg-emerald-950/55 border-emerald-400/75 hover:bg-emerald-950/80'
                                      : 'bg-slate-900/90 border-white/10 hover:border-purple-400/70 hover:bg-slate-800/90'
                                  }`}
                                >
                                  <div className="shrink-0">
                                    {renderCatalogThumb(opt.kind, opt.id, 34)}
                                  </div>
                                  <div className="min-w-0 flex-1">
                                    <div className="font-bold text-[11px] text-white truncate">
                                      {opt.name}
                                    </div>
                                    <div className="flex items-center gap-1 mt-0.5 flex-wrap">
                                      <span className={`px-1 rounded border text-[9px] font-bold ${rm.badgeClass}`}>
                                        {rm.label}
                                      </span>
                                      <span className="text-[9px] text-slate-400 uppercase">{opt.kind}</span>
                                    </div>
                                    <div className="text-[9px] font-bold mt-0.5 flex items-center justify-between gap-1">
                                      <span className="text-amber-300">{opt.priceText}</span>
                                      <span className={inPool ? 'text-emerald-300' : 'text-purple-300'}>
                                        {inPool ? `✓ w:${existingWeight}` : `+ Add (${poolPickWeight})`}
                                      </span>
                                    </div>
                                  </div>
                                </button>
                              );
                            })}
                          </div>
                        );
                      })()}
                    </div>

                    <div className="max-h-40 overflow-y-auto game-scroll space-y-1.5 pr-1">
                      {packDraft.entries.length === 0 ? (
                        <div className="text-center py-4 text-[11px] text-slate-400">
                          No curated drop items added yet — add items above or use &ldquo;All Catalog Items&rdquo;.
                        </div>
                      ) : (
                        packDraft.entries.map((entry, idx) => {
                          const totalW = Math.max(
                            1,
                            packDraft.entries.reduce((acc, e) => acc + Math.max(1, Number(e.weight) || 1), 0),
                          );
                          const pct = (((Math.max(1, Number(entry.weight) || 1)) / totalW) * 100).toFixed(1);
                          const displayName =
                            entry.kind === 'skin'
                              ? effectiveSkins.find(s => s.id === entry.id)?.name || entry.id
                              : entry.kind === 'bg'
                                ? effectiveBgs.find(b => b.id === entry.id)?.name || entry.id
                                : entry.kind === 'dog'
                                  ? DOGS.find(d => d.id === entry.id)?.name || entry.id
                                  : effectiveItems[entry.kind as OutfitCategory]?.find(i => i.id === entry.id)?.name ||
                                    entry.id;
                          return (
                            <div
                              key={`${entry.kind}:${entry.id}`}
                              className="rounded-lg bg-slate-950 border border-white/10 px-2.5 py-1.5 flex items-center justify-between gap-2"
                            >
                              <div className="flex items-center gap-2 min-w-0">
                                {renderCatalogThumb(entry.kind, entry.id, 26)}
                                <div className="min-w-0">
                                  <div className="font-bold text-white truncate">{displayName}</div>
                                  <div className="text-[10px] text-slate-400 uppercase">{entry.kind} · {pct}%</div>
                                </div>
                              </div>
                              <div className="flex items-center gap-1.5 shrink-0">
                                <input
                                  type="number"
                                  min={1}
                                  value={entry.weight}
                                  onChange={e => {
                                    const w = Math.max(1, Number(e.target.value) || 1);
                                    setPackDraft(prev => {
                                      const next = [...prev.entries];
                                      next[idx] = { ...entry, weight: w };
                                      return { ...prev, entries: next };
                                    });
                                  }}
                                  className="w-14 px-1.5 py-0.5 rounded bg-slate-900 border border-slate-700 font-num text-white text-center"
                                />
                                <button
                                  type="button"
                                  onClick={() =>
                                    setPackDraft(prev => ({
                                      ...prev,
                                      entries: prev.entries.filter((_, i) => i !== idx),
                                    }))
                                  }
                                  className="p-1 rounded bg-rose-700 hover:bg-rose-600 text-white cursor-pointer"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </div>
                          );
                        })
                      )}
                    </div>
                  </div>

                  <button
                    type="button"
                    disabled={packSaving || !adminToken || !packDraft.name.trim()}
                    onClick={async () => {
                      if (!adminToken || !packDraft.name.trim()) return;
                      setPackSaving(true);
                      try {
                        const r = await apiFetch<{
                          pack: MysteryPackDef;
                          packs: MysteryPackDef[];
                          catalog?: CatalogSyncPayload;
                        }>('/api/admin/mystery-packs', {
                          method: 'POST',
                          token: adminToken,
                          body: { pack: packDraft },
                        });
                        if (r.packs) {
                          setMysteryPacksList(r.packs.map(p => ({ ...p, entries: [...(p.entries || [])] })));
                        }
                        if (r.pack) setPackDraft({ ...r.pack, entries: [...(r.pack.entries || [])] });
                        if (r.catalog) applyCatalogState(r.catalog);
                        sound.buy();
                        flash(`Saved Mystery Pack "${packDraft.name}" (${packDraft.category})!`);
                      } catch (err) {
                        flash(err instanceof Error ? err.message : 'Failed to save Mystery Pack');
                      } finally {
                        setPackSaving(false);
                      }
                    }}
                    className="w-full py-2.5 rounded-xl bg-gradient-to-r from-purple-500 to-indigo-500 text-white font-display font-black text-xs cursor-pointer disabled:opacity-50"
                  >
                    {packSaving ? 'Saving Mystery Pack...' : 'Save Mystery Pack & Sync Live'}
                  </button>
                </div>
              </div>
            </div>

            {/* 3. BLACKLISTED ITEMS (NO-TRADE / NO-OFFER LOCK) */}
            <div className="bg-white/15 backdrop-blur-sm border border-rose-400/50 rounded-2xl p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="font-display text-lg font-bold text-rose-300 flex items-center gap-2">
                    <Lock className="w-5 h-5" />
                    <span>Blacklisted Items — Trade &amp; Offer Lock ({blacklistIds.length})</span>
                  </h3>
                  <p className="text-[11px] text-white/80">
                    Blacklisted items (e.g. Team Skins, Founder rewards, exclusive items) cannot be offered in Direct Trades, Marketplace offers, CoinFlip, or Wagers.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <input
                    type="text"
                    value={blacklistSearch}
                    onChange={e => setBlacklistSearch(e.target.value)}
                    placeholder="Search item or skin..."
                    className="px-2.5 py-1.5 rounded-lg bg-slate-950/80 border border-white/20 text-white"
                  />
                  <select
                    value={blacklistKindFilter}
                    onChange={e => setBlacklistKindFilter(e.target.value as typeof blacklistKindFilter)}
                    className="px-2.5 py-1.5 rounded-lg bg-slate-950/80 border border-white/20 text-white uppercase"
                  >
                    <option value="all">All Categories</option>
                    <option value="skin">Skins</option>
                    <option value="pack">Mystery Packs</option>
                    <option value="bg">Backgrounds</option>
                    <option value="dog">Dogs</option>
                    {OUTFIT_CATEGORIES.map(c => (
                      <option key={c} value={c}>{c}</option>
                    ))}
                  </select>
                  <label className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-slate-950/80 border border-white/20 font-bold cursor-pointer">
                    <input
                      type="checkbox"
                      checked={blacklistOnly}
                      onChange={e => setBlacklistOnly(e.target.checked)}
                    />
                    <span>Blacklisted Only</span>
                  </label>
                </div>
              </div>

              {(() => {
                const blSet = new Set(blacklistIds);
                const allBlacklistCandidates: Array<{ kind: TradeItemRef['kind']; id: string; name: string; tag?: string }> = [
                  ...effectiveSkins.map(s => ({
                    kind: 'skin' as const,
                    id: s.id,
                    name: s.name,
                    tag: s.id.startsWith('team_') ? 'TEAM' : s.notForSale ? 'EXCL' : undefined,
                  })),
                  ...mysteryPacksList.map(p => ({
                    kind: 'pack' as const,
                    id: p.id,
                    name: `${p.name} (${p.category})`,
                    tag: p.notForSale ? 'EXCL' : undefined,
                  })),
                  ...effectiveBgs.map(b => ({
                    kind: 'bg' as const,
                    id: b.id,
                    name: b.name,
                    tag: b.notForSale ? 'EXCL' : undefined,
                  })),
                  ...DOGS.filter(d => d.id !== 'none').map(d => ({
                    kind: 'dog' as const,
                    id: d.id,
                    name: d.name,
                  })),
                  ...OUTFIT_CATEGORIES.flatMap(cat =>
                    effectiveItems[cat].map(it => ({
                      kind: cat as TradeItemRef['kind'],
                      id: it.id,
                      name: it.name,
                      tag: it.notForSale ? 'EXCL' : undefined,
                    })),
                  ),
                ];

                const filtered = allBlacklistCandidates.filter(item => {
                  if (blacklistKindFilter !== 'all' && item.kind !== blacklistKindFilter) return false;
                  const key = `${item.kind}:${item.id}`;
                  if (blacklistOnly && !blSet.has(key)) return false;
                  const q = blacklistSearch.trim().toLowerCase();
                  if (q && !item.name.toLowerCase().includes(q) && !item.id.toLowerCase().includes(q)) return false;
                  return true;
                });

                return (
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 max-h-80 overflow-y-auto game-scroll pr-1">
                    {filtered.map(item => {
                      const key = `${item.kind}:${item.id}`;
                      const isBlocked = blSet.has(key);
                      const isBusy = blacklistBusyKey === key;
                      return (
                        <div
                          key={key}
                          className={`flex items-center justify-between gap-2 rounded-xl p-2 border text-xs ${
                            isBlocked
                              ? 'bg-rose-950/65 border-rose-400/75'
                              : 'bg-slate-950/75 border-white/15'
                          }`}
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            {renderCatalogThumb(item.kind, item.id, 32)}
                            <div className="min-w-0">
                              <div className="font-bold text-white truncate flex items-center gap-1">
                                <span className="truncate">{item.name}</span>
                                {item.tag && (
                                  <span className="px-1 rounded bg-amber-500/30 text-amber-200 text-[9px] font-black shrink-0">
                                    {item.tag}
                                  </span>
                                )}
                              </div>
                              <div className="text-[10px] text-slate-400 truncate uppercase">
                                {item.kind} · {item.id}
                              </div>
                            </div>
                          </div>
                          <button
                            type="button"
                            disabled={isBusy || !adminToken}
                            onClick={async () => {
                              if (!adminToken) return;
                              setBlacklistBusyKey(key);
                              try {
                                const r = await apiFetch<{
                                  blacklistedTradeIds: string[];
                                  catalog?: CatalogSyncPayload;
                                }>('/api/admin/blacklist', {
                                  method: 'POST',
                                  token: adminToken,
                                  body: { kind: item.kind, id: item.id, blacklisted: !isBlocked },
                                });
                                if (Array.isArray(r.blacklistedTradeIds)) setBlacklistIds(r.blacklistedTradeIds);
                                if (r.catalog) applyCatalogState(r.catalog);
                                sound.click();
                                flash(
                                  !isBlocked
                                    ? `Blacklisted "${item.name}" from offers & trades.`
                                    : `Removed "${item.name}" from trade blacklist.`,
                                );
                              } catch (err) {
                                flash(err instanceof Error ? err.message : 'Failed to update blacklist');
                              } finally {
                                setBlacklistBusyKey(null);
                              }
                            }}
                            className={`px-2.5 py-1 rounded-lg font-bold text-[11px] shrink-0 cursor-pointer disabled:opacity-50 ${
                              isBlocked
                                ? 'bg-rose-600 hover:bg-rose-500 text-white'
                                : 'bg-slate-800 hover:bg-slate-700 text-slate-200'
                            }`}
                          >
                            {isBlocked ? 'Blocked 🔒' : 'Allow'}
                          </button>
                        </div>
                      );
                    })}
                  </div>
                );
              })()}
            </div>
          </div>
        )}

        {/* TAB 3: LIVE MARKETPLACE OFFERS & TRADE LOG */}
        {tab === 'trades' && hasAdminPerm('tab_trades') && (
          <div className="space-y-4">
            {/* Post-Trade Trust / Scam Verification Queue */}
            <div className="bg-white/15 backdrop-blur-sm border border-amber-400/50 rounded-2xl p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="font-display text-base font-bold text-amber-300 flex items-center gap-2">
                  <Bell className="w-4 h-4 text-rose-400" />
                  <span>TRUST &amp; SCAM VERIFICATION QUEUE ({pendingReviewsCount} Pending)</span>
                </h3>
                <button
                  onClick={() => adminToken && loadAll(adminToken)}
                  className="px-3 py-1 rounded-lg bg-black/30 hover:bg-black/50 text-xs font-bold cursor-pointer"
                >
                  Refresh
                </button>
              </div>
              {reputationReviews.length === 0 ? (
                <p className="text-xs text-white/75">
                  No post-trade Trust/Scam reviews yet. Prompts automatically trigger after pairs exchange &gt;10 items or trades.
                </p>
              ) : (
                <div className="space-y-2.5 max-h-[30rem] overflow-y-auto game-scroll pr-1">
                  {reputationReviews.map(rev => {
                    const isExpanded = expandedReviewId === rev.id;
                    const pairTrades = rev.pairTrades || [];
                    return (
                      <div
                        key={rev.id}
                        className={`rounded-xl border p-3.5 text-xs space-y-2 ${
                          rev.status === 'pending'
                            ? 'bg-slate-950/85 border-amber-400/70'
                            : 'bg-black/35 border-white/15 opacity-85'
                        }`}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-2">
                            <span
                              className={`px-2 py-0.5 rounded font-extrabold uppercase text-[10px] ${
                                rev.vote === 'trust'
                                  ? 'bg-emerald-500 text-slate-950'
                                  : 'bg-rose-600 text-white'
                              }`}
                            >
                              {rev.vote === 'trust' ? '🛡️ Give Trust' : '⚠️ Report Scam'}
                            </span>
                            <span className="font-bold text-white">
                              <span className="text-sky-300">{rev.reporterUsername}</span> →{' '}
                              <span className="text-amber-300">{rev.targetUsername}</span>
                            </span>
                            <span className="text-white/65">
                              ({rev.totalTradesBetween} trades · {rev.totalItemsBetween} items)
                            </span>
                          </div>
                          <div className="flex items-center gap-2">
                            <span
                              className={`px-2 py-0.5 rounded font-bold uppercase text-[10px] ${
                                rev.status === 'pending'
                                  ? 'bg-amber-400 text-slate-950'
                                  : rev.status === 'approved_trust'
                                    ? 'bg-emerald-600 text-white'
                                    : rev.status === 'approved_scam'
                                      ? 'bg-rose-600 text-white'
                                      : rev.status === 'penalized_reporter'
                                        ? 'bg-orange-600 text-white'
                                        : 'bg-slate-700 text-slate-200'
                              }`}
                            >
                              {rev.status.replace('_', ' ')}
                            </span>
                            <span className="text-white/55 font-num">{new Date(rev.createdAt).toLocaleString()}</span>
                          </div>
                        </div>

                        {rev.reason && (
                          <div className="px-2.5 py-1.5 rounded-lg bg-white/5 border border-white/10 text-slate-200">
                            <strong className="text-amber-300">Note:</strong> {rev.reason}
                          </div>
                        )}

                        <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
                          <button
                            type="button"
                            onClick={() => setExpandedReviewId(isExpanded ? null : rev.id)}
                            className="px-2.5 py-1 rounded-lg bg-sky-600/80 hover:bg-sky-500 text-white font-bold flex items-center gap-1.5 cursor-pointer"
                          >
                            <Eye className="w-3.5 h-3.5" />
                            <span>
                              {isExpanded ? 'Hide' : 'Inspect'} Pair Trade History ({pairTrades.length})
                            </span>
                          </button>

                          {rev.status === 'pending' && (
                            <div className="flex flex-wrap items-center gap-1.5">
                              {hasAdminPerm('trust') && (
                                <button
                                  type="button"
                                  disabled={reviewBusyId === rev.id}
                                  onClick={() => decideReputationReview(rev.id, 'approve_trust')}
                                  className="px-2.5 py-1 rounded-lg bg-emerald-500 hover:bg-emerald-400 disabled:opacity-50 text-slate-950 font-extrabold cursor-pointer"
                                >
                                  ✓ Approve Trust (+1 {rev.targetUsername})
                                </button>
                              )}
                              {hasAdminPerm('scam') && (
                                <>
                                  <button
                                    type="button"
                                    disabled={reviewBusyId === rev.id}
                                    onClick={() => decideReputationReview(rev.id, 'approve_scam')}
                                    className="px-2.5 py-1 rounded-lg bg-rose-600 hover:bg-rose-500 disabled:opacity-50 text-white font-extrabold cursor-pointer"
                                  >
                                    ⚠ Approve Scam (+1 {rev.targetUsername})
                                  </button>
                                  <button
                                    type="button"
                                    disabled={reviewBusyId === rev.id}
                                    onClick={() => decideReputationReview(rev.id, 'penalize_reporter')}
                                    className="px-2.5 py-1 rounded-lg bg-orange-600 hover:bg-orange-500 disabled:opacity-50 text-white font-extrabold cursor-pointer"
                                    title="Use if trade logs prove the reporter lied"
                                  >
                                    🤥 Penalize Reporter (+1 Scam {rev.reporterUsername})
                                  </button>
                                </>
                              )}
                              <button
                                type="button"
                                disabled={reviewBusyId === rev.id}
                                onClick={() => decideReputationReview(rev.id, 'reject')}
                                className="px-2.5 py-1 rounded-lg bg-slate-700 hover:bg-slate-600 disabled:opacity-50 text-white font-bold cursor-pointer"
                              >
                                Dismiss
                              </button>
                            </div>
                          )}
                          {rev.status !== 'pending' && rev.reviewedBy && (
                            <span className="text-[11px] text-white/60">
                              Decided by {rev.reviewedBy}
                            </span>
                          )}
                        </div>

                        {isExpanded && (
                          <div className="mt-2 rounded-xl bg-black/50 border border-white/15 p-2.5 space-y-2 max-h-64 overflow-y-auto game-scroll">
                            {pairTrades.length === 0 ? (
                              <div className="text-white/60 text-[11px]">No matching pair trade records in recent log.</div>
                            ) : (
                              pairTrades.map(pt => (
                                <div key={pt.id} className="rounded-lg bg-slate-900/90 border border-white/10 p-2 space-y-1">
                                  <div className="flex justify-between text-[10px] text-amber-300 font-bold">
                                    <span>
                                      [{pt.source.toUpperCase()} · {pt.sectorOrRoom}] {pt.sellerUsername} ↔ {pt.buyerUsername}
                                    </span>
                                    <span className="text-white/55 font-num">{new Date(pt.ts).toLocaleString()}</span>
                                  </div>
                                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-[11px]">
                                    <div className="bg-slate-950/70 rounded p-1.5">
                                      <div className="text-sky-300 font-bold">
                                        {pt.sellerUsername} gave:{' '}
                                        {pt.sellerGaveGold > 0 ? `+${pt.sellerGaveGold}🪙 ` : ''}
                                        {pt.sellerGaveBlue > 0 ? `+${pt.sellerGaveBlue}💎` : ''}
                                      </div>
                                      <div className="flex flex-wrap gap-1 mt-1">
                                        {pt.sellerGaveItems.map((it, idx) => (
                                          <span key={`${it.kind}-${it.id}-${idx}`} className="inline-flex items-center gap-1 px-1 py-0.5 rounded bg-black/50 border border-white/10">
                                            {renderCatalogThumb(it.kind, it.id, 16)}
                                            <span>{it.name}</span>
                                          </span>
                                        ))}
                                        {pt.sellerGaveItems.length === 0 && !pt.sellerGaveGold && !pt.sellerGaveBlue && (
                                          <span className="text-white/45">Nothing</span>
                                        )}
                                      </div>
                                    </div>
                                    <div className="bg-slate-950/70 rounded p-1.5">
                                      <div className="text-emerald-300 font-bold">
                                        {pt.buyerUsername} gave:{' '}
                                        {pt.buyerGaveGold > 0 ? `+${pt.buyerGaveGold}🪙 ` : ''}
                                        {pt.buyerGaveBlue > 0 ? `+${pt.buyerGaveBlue}💎` : ''}
                                      </div>
                                      <div className="flex flex-wrap gap-1 mt-1">
                                        {pt.buyerGaveItems.map((it, idx) => (
                                          <span key={`${it.kind}-${it.id}-${idx}`} className="inline-flex items-center gap-1 px-1 py-0.5 rounded bg-black/50 border border-white/10">
                                            {renderCatalogThumb(it.kind, it.id, 16)}
                                            <span>{it.name}</span>
                                          </span>
                                        ))}
                                        {pt.buyerGaveItems.length === 0 && !pt.buyerGaveGold && !pt.buyerGaveBlue && (
                                          <span className="text-white/45">Nothing</span>
                                        )}
                                      </div>
                                    </div>
                                  </div>
                                </div>
                              ))
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Live Marketplace Offers + Spectate */}
            <div className="bg-white/15 backdrop-blur-sm border border-white/25 rounded-2xl p-4 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="font-display text-base font-bold text-amber-300 flex items-center gap-2">
                  <Store className="w-4 h-4" /> LIVE MARKETPLACE OFFERS ({liveOffers.length})
                </h3>
                <button
                  onClick={() => adminToken && loadAll(adminToken)}
                  className="px-3 py-1 rounded-lg bg-black/30 hover:bg-black/50 text-xs font-bold cursor-pointer"
                >
                  Refresh
                </button>
              </div>
              {liveOffers.length === 0 ? (
                <p className="text-xs text-white/75">No active offers posted in Marketplace sectors right now.</p>
              ) : (
                <div className="space-y-2">
                  {liveOffers.map(off => (
                    <div
                      key={off.offerId}
                      className="flex flex-wrap items-center justify-between gap-2 bg-black/30 border border-white/15 rounded-xl px-3.5 py-2.5 text-xs"
                    >
                      <div>
                        <div className="font-bold text-amber-300">
                          [{off.sectorId}] {off.makerUsername}: {off.makerItem.name}
                          {off.makerGold > 0 ? ` +${off.makerGold}🪙` : ''}
                          {off.makerBlue > 0 ? ` +${off.makerBlue}💎` : ''}
                        </div>
                        <div className="text-white/80 mt-0.5">
                          Category: <span className="uppercase">{off.category}</span> · Buyer:{' '}
                          {off.buyerUsername ? (
                            <span className="text-sky-300 font-bold">
                              {off.buyerUsername} ({off.buyerItems.length} items, {off.buyerGold}🪙, {off.buyerBlue}💎{' '}
                              {off.buyerLocked ? 'LOCKED' : 'editing'})
                            </span>
                          ) : (
                            'Waiting for buyer'
                          )}
                        </div>
                      </div>

                      <button
                        onClick={() => {
                          adminSocketRef.current?.emit('admin:spectate_offer', { offerId: off.offerId });
                          setSpectateOffer(off);
                        }}
                        className="px-3 py-1.5 rounded-lg bg-purple-600 hover:bg-purple-500 font-bold flex items-center gap-1.5 cursor-pointer"
                      >
                        <Eye className="w-3.5 h-3.5" /> Spectate &amp; Chat
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Completed Trade History Audit Log */}
            <div className="bg-white/15 backdrop-blur-sm border border-white/25 rounded-2xl p-4 space-y-3">
              <h3 className="font-display text-base font-bold text-amber-300 flex items-center gap-2">
                <History className="w-4 h-4" /> TRADE AUDIT LOG ({tradeLogs.length})
              </h3>
              {tradeLogs.length === 0 ? (
                <p className="text-xs text-white/75">No completed player trades logged yet.</p>
              ) : (
                <div className="max-h-96 overflow-y-auto game-scroll space-y-2 pr-1">
                  {tradeLogs.map(tr => (
                    <div
                      key={tr.id}
                      className="rounded-xl bg-black/30 border border-white/15 p-3 text-xs space-y-1"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2 text-amber-300 font-bold">
                        <span>
                          [{tr.source.toUpperCase()} · {tr.sectorOrRoom}] {tr.sellerUsername} ↔ {tr.buyerUsername}
                        </span>
                        <span className="text-white/60 font-num">{new Date(tr.ts).toLocaleString()}</span>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1 text-[11px]">
                        <div className="bg-slate-950/60 rounded-lg p-2 space-y-1">
                          <div className="text-sky-300 font-bold">
                            {tr.sellerUsername} gave:
                            {tr.sellerGaveGold > 0 ? ` +${tr.sellerGaveGold}🪙` : ''}
                            {tr.sellerGaveBlue > 0 ? ` +${tr.sellerGaveBlue}💎` : ''}
                          </div>
                          {tr.sellerGaveItems.length > 0 ? (
                            <div className="flex flex-wrap gap-1.5">
                              {tr.sellerGaveItems.map((it, idx) => (
                                <span
                                  key={`${it.kind}-${it.id}-${idx}`}
                                  className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-black/40 border border-white/15"
                                >
                                  {renderCatalogThumb(it.kind, it.id, 20)}
                                  <span>{it.name}</span>
                                </span>
                              ))}
                            </div>
                          ) : (
                            !tr.sellerGaveGold && !tr.sellerGaveBlue && <div className="text-white/50">Nothing</div>
                          )}
                        </div>
                        <div className="bg-slate-950/60 rounded-lg p-2 space-y-1">
                          <div className="text-emerald-300 font-bold">
                            {tr.buyerUsername} gave:
                            {tr.buyerGaveGold > 0 ? ` +${tr.buyerGaveGold}🪙` : ''}
                            {tr.buyerGaveBlue > 0 ? ` +${tr.buyerGaveBlue}💎` : ''}
                          </div>
                          {tr.buyerGaveItems.length > 0 ? (
                            <div className="flex flex-wrap gap-1.5">
                              {tr.buyerGaveItems.map((it, idx) => (
                                <span
                                  key={`${it.kind}-${it.id}-${idx}`}
                                  className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-black/40 border border-white/15"
                                >
                                  {renderCatalogThumb(it.kind, it.id, 20)}
                                  <span>{it.name}</span>
                                </span>
                              ))}
                            </div>
                          ) : (
                            !tr.buyerGaveGold && !tr.buyerGaveBlue && <div className="text-white/50">Nothing</div>
                          )}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {/* TAB 4: LEVEL BROWSER MODERATION (TOP RATED / HARDEST / DELETE) */}
        {tab === 'levels' && hasAdminPerm('tab_levels') && (
          <div className="bg-white/15 backdrop-blur-sm border border-white/25 rounded-2xl p-4 space-y-3">
            <h3 className="font-display text-base font-bold text-amber-300 flex items-center gap-2">
              <Layers className="w-4 h-4" /> CUSTOM LEVELS MODERATION ({adminLevels.length})
            </h3>
            {adminLevels.length === 0 ? (
              <p className="text-xs text-white/75">No custom levels saved by players yet.</p>
            ) : (
              <div className="space-y-2 max-h-[65vh] overflow-y-auto game-scroll pr-1">
                {adminLevels.map(lvl => (
                  <div
                    key={lvl.id}
                    className="flex flex-wrap items-center justify-between gap-2 bg-black/30 border border-white/15 rounded-xl px-3.5 py-2.5 text-xs"
                  >
                    <div>
                      <div className="font-display text-sm font-bold text-white flex items-center gap-2">
                        <span>{lvl.name || '(Untitled)'}</span>
                        <span className="text-[11px] font-normal text-sky-300">by {lvl.author}</span>
                        {lvl.published ? (
                          <span className="px-1.5 py-0.5 rounded bg-emerald-600 text-[10px] font-bold">PUBLISHED</span>
                        ) : (
                          <span className="px-1.5 py-0.5 rounded bg-slate-700 text-[10px] font-bold">DRAFT</span>
                        )}
                      </div>
                      <div className="text-white/75 font-num mt-0.5">
                        {lvl.lengthMeters}m · {lvl.objects.length} items · ▶ {lvl.plays} · ♥ {lvl.likes}
                        {lvl.bestTimeMs ? ` · ⏱️ ${(lvl.bestTimeMs / 1000).toFixed(2)}s (${lvl.bestTimeBy})` : ''}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        onClick={() => updateLevelFlag(lvl.id, { topRated: !lvl.topRated })}
                        className={`px-2.5 py-1.5 rounded-lg font-bold flex items-center gap-1 cursor-pointer ${
                          lvl.topRated ? 'bg-amber-400 text-slate-950' : 'bg-black/40 text-white/80'
                        }`}
                      >
                        <Star className="w-3.5 h-3.5" /> Top Rated
                      </button>
                      <button
                        onClick={() => updateLevelFlag(lvl.id, { hardest: !lvl.hardest })}
                        className={`px-2.5 py-1.5 rounded-lg font-bold flex items-center gap-1 cursor-pointer ${
                          lvl.hardest ? 'bg-rose-500 text-white' : 'bg-black/40 text-white/80'
                        }`}
                      >
                        <Skull className="w-3.5 h-3.5" /> Hardest
                      </button>
                      <button
                        onClick={() => updateLevelFlag(lvl.id, { published: !lvl.published })}
                        className="px-2.5 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-500 font-bold cursor-pointer"
                      >
                        {lvl.published ? 'Unpublish' : 'Publish'}
                      </button>
                      <button
                        onClick={() => deleteLevelAdmin(lvl.id)}
                        className="px-2.5 py-1.5 rounded-lg bg-red-800 hover:bg-red-700 font-bold cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* TAB 5: ROOMS, EVENTS, CLEAR CHAT & REPORTS */}
        {tab === 'world' && hasAdminPerm('tab_world') && (
          <div className="space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {/* Announcement + Clear Chat */}
              <form
                onSubmit={sendBroadcast}
                className="bg-white/15 backdrop-blur-sm border border-white/25 rounded-2xl p-4 space-y-2.5"
              >
                <h3 className="font-display text-base font-bold text-amber-300 flex items-center gap-2">
                  <Megaphone className="w-4 h-4" /> GLOBAL ANNOUNCEMENT &amp; CHAT
                </h3>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={announceMsg}
                    onChange={e => setAnnounceMsg(e.target.value)}
                    placeholder="Broadcast alert message (or /alert in chat)..."
                    className="flex-1 px-3.5 py-2 rounded-xl bg-slate-950/75 border border-white/20 text-sm text-white"
                  />
                  <button
                    type="submit"
                    disabled={!hasAdminPerm('alert')}
                    className="px-4 py-2 rounded-xl bg-amber-400 text-slate-950 font-display font-bold text-sm cursor-pointer disabled:opacity-50"
                  >
                    Alert
                  </button>
                </div>
                {hasAdminPerm('clear') && (
                  <button
                    type="button"
                    onClick={clearAllChats}
                    className="px-3.5 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-xs font-bold cursor-pointer"
                  >
                    🧹 Clear All Server Chats (/clear)
                  </button>
                )}
              </form>

              {/* Event Bonus for All Online Players */}
              <form
                onSubmit={sendOnlineBonus}
                className="bg-white/15 backdrop-blur-sm border border-white/25 rounded-2xl p-4 space-y-2.5"
              >
                <h3 className="font-display text-base font-bold text-emerald-300 flex items-center gap-2">
                  <Gift className="w-4 h-4" /> SERVER EVENT: GIFT ONLINE PLAYERS
                </h3>
                <div className="grid grid-cols-3 gap-2 text-xs">
                  <div>
                    <label className="text-white/75">Gold 🪙</label>
                    <input
                      type="number"
                      min={0}
                      value={bonusGold}
                      onChange={e => setBonusGold(Number(e.target.value) || 0)}
                      className="w-full mt-1 px-2.5 py-1.5 rounded-lg bg-slate-950/80 border border-white/20"
                    />
                  </div>
                  <div>
                    <label className="text-white/75">Blue 💎</label>
                    <input
                      type="number"
                      min={0}
                      value={bonusBlue}
                      onChange={e => setBonusBlue(Number(e.target.value) || 0)}
                      className="w-full mt-1 px-2.5 py-1.5 rounded-lg bg-slate-950/80 border border-white/20"
                    />
                  </div>
                  <div>
                    <label className="text-white/75">Packs 📦</label>
                    <input
                      type="number"
                      min={0}
                      value={bonusPacks}
                      onChange={e => setBonusPacks(Number(e.target.value) || 0)}
                      className="w-full mt-1 px-2.5 py-1.5 rounded-lg bg-slate-950/80 border border-white/20"
                    />
                  </div>
                </div>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl bg-emerald-500 text-slate-950 font-display font-bold text-xs cursor-pointer flex items-center gap-1.5"
                >
                  <Flame className="w-4 h-4" /> Reward All Online ({worldState?.online.length || 0})
                </button>
              </form>
            </div>

            {/* Room / Sector Lock Controls (Admins can enter locked rooms, regular players blocked) */}
            <div className="bg-white/15 backdrop-blur-sm border border-white/25 rounded-2xl p-4 space-y-2.5">
              <h3 className="font-display text-base font-bold text-amber-300 flex items-center gap-2">
                <Lock className="w-4 h-4" /> LOCK / UNLOCK ROOMS &amp; SECTORS (Blocks non-admins)
              </h3>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {ALL_LOCKABLE_ROOMS.map(room => {
                  const locked = (worldState?.lockedRooms || []).includes(room.id);
                  return (
                    <button
                      key={room.id}
                      onClick={() => toggleRoomLock(room.id)}
                      className={`px-3 py-2 rounded-xl border text-xs font-bold flex items-center justify-between gap-2 cursor-pointer ${
                        locked
                          ? 'bg-rose-600/35 border-rose-400 text-rose-100'
                          : 'bg-black/30 border-white/20 text-white hover:bg-black/50'
                      }`}
                    >
                      <span className="truncate">{room.label}</span>
                      {locked ? <Lock className="w-3.5 h-3.5 shrink-0" /> : <Unlock className="w-3.5 h-3.5 shrink-0 text-emerald-300" />}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* OpenWorld Station Locks (Blocks non-admins from minirace, slots, wheel, dice, roulette, coinflip, bank, bar) */}
            <div className="bg-white/15 backdrop-blur-sm border border-white/25 rounded-2xl p-4 space-y-2.5">
              <h3 className="font-display text-base font-bold text-amber-300 flex items-center gap-2">
                <Lock className="w-4 h-4" /> LOCK / UNLOCK OPEN WORLD STATIONS (Blocks non-admins)
              </h3>
              <p className="text-xs text-white/70">
                Locking an interactive station immediately blocks regular players with an in-game notice, while administrators retain full access.
              </p>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {OPEN_WORLD_STATION_LOCKS.map(st => {
                  const locked = Boolean(
                    settings.lockedStations?.[st.key] ?? worldState?.lockedStations?.[st.key],
                  );
                  return (
                    <button
                      key={st.key}
                      onClick={() => toggleStationLock(st.key)}
                      className={`px-3 py-2.5 rounded-xl border text-xs font-bold flex items-center justify-between gap-2 cursor-pointer transition-all ${
                        locked
                          ? 'bg-rose-600/40 border-rose-400 text-rose-100 shadow-lg shadow-rose-950/40'
                          : 'bg-black/30 border-white/20 text-white hover:bg-black/50'
                      }`}
                    >
                      <span className="flex items-center gap-1.5 truncate">
                        <span>{st.icon}</span>
                        <span className="truncate">{st.label}</span>
                      </span>
                      {locked ? (
                        <span className="flex items-center gap-1 text-[10px] text-rose-300 uppercase font-black shrink-0">
                          <Lock className="w-3.5 h-3.5 shrink-0" />
                          <span>LOCKED</span>
                        </span>
                      ) : (
                        <span className="flex items-center gap-1 text-[10px] text-emerald-300 uppercase font-black shrink-0">
                          <Unlock className="w-3.5 h-3.5 shrink-0" />
                          <span>ACTIVE</span>
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Per-Room User Bans */}
            <div className="bg-white/15 backdrop-blur-sm border border-white/25 rounded-2xl p-4 space-y-3">
              <h3 className="font-display text-base font-bold text-rose-300 flex items-center gap-2">
                <Ban className="w-4 h-4" /> PER-ROOM USER BANS
              </h3>
              <form onSubmit={banUserInRoom} className="flex flex-wrap gap-2 text-xs">
                <select
                  value={banRoomId}
                  onChange={e => setBanRoomId(e.target.value)}
                  className="px-3 py-2 rounded-xl bg-slate-950/80 border border-white/20 text-white"
                >
                  {ALL_LOCKABLE_ROOMS.map(r => (
                    <option key={r.id} value={r.id}>
                      {r.label}
                    </option>
                  ))}
                </select>
                <input
                  type="text"
                  value={banUsername}
                  onChange={e => setBanUsername(e.target.value)}
                  placeholder="Player username to ban from this room..."
                  className="flex-1 min-w-[160px] px-3 py-2 rounded-xl bg-slate-950/80 border border-white/20 text-white"
                />
                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-display font-bold cursor-pointer"
                >
                  Ban From Room
                </button>
              </form>

              {Object.entries(roomBans).every(([, arr]) => !arr || arr.length === 0) ? (
                <p className="text-xs text-white/70">No active per-room player bans.</p>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                  {Object.entries(roomBans)
                    .filter(([, arr]) => arr && arr.length > 0)
                    .map(([rId, users]) => (
                      <div key={rId} className="rounded-xl bg-black/30 border border-white/15 p-2.5 space-y-1.5">
                        <div className="font-bold text-amber-300">
                          {ALL_LOCKABLE_ROOMS.find(r => r.id === rId)?.label || rId}
                        </div>
                        <div className="flex flex-wrap gap-1.5">
                          {users.map(uName => (
                            <span
                              key={uName}
                              className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-lg bg-rose-600/30 border border-rose-400/50 text-rose-100 font-bold"
                            >
                              <span>{uName}</span>
                              <button
                                type="button"
                                onClick={() => unbanUserInRoom(rId, uName)}
                                className="text-emerald-300 hover:text-white cursor-pointer"
                                title={`Unban ${uName}`}
                              >
                                ✕
                              </button>
                            </span>
                          ))}
                        </div>
                      </div>
                    ))}
                </div>
              )}
            </div>

            {/* Database Game Logs (Detailed Races & Mini-Games) */}
            <div className="bg-white/15 backdrop-blur-sm border border-white/25 rounded-2xl p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="font-display text-base font-bold text-amber-300 flex items-center gap-2">
                  <History className="w-4 h-4" /> RACE &amp; MINI-GAME MATCH LOGS ({gameLogs.length})
                </h3>
                <button
                  type="button"
                  onClick={() => adminToken && loadAll(adminToken)}
                  className="px-3 py-1 rounded-lg bg-black/30 hover:bg-black/50 text-xs font-bold cursor-pointer"
                >
                  Refresh
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-2 text-xs">
                {(
                  [
                    { id: 'all', label: 'All' },
                    { id: 'race', label: 'Race' },
                    { id: 'coinflip', label: 'CoinFlip' },
                    { id: 'tictactoe', label: 'TicTacToe' },
                    { id: 'dotsandboxes', label: 'Dots&Boxes' },
                    { id: 'mills', label: 'Mills' },
                    { id: 'rps', label: 'RPS' },
                  ] as const
                ).map(f => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setMatchLogFilterType(f.id)}
                    className={`px-2.5 py-1 rounded-lg font-bold cursor-pointer ${
                      matchLogFilterType === f.id
                        ? 'bg-amber-400 text-slate-950'
                        : 'bg-black/30 text-white/80 hover:bg-black/50'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
                <div className="relative flex-1 min-w-[160px]">
                  <Search className="w-3.5 h-3.5 text-white/50 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={matchLogSearch}
                    onChange={e => setMatchLogSearch(e.target.value)}
                    placeholder="Filter by player or room..."
                    className="w-full pl-8 pr-3 py-1 rounded-lg bg-slate-950/80 border border-white/20 text-white"
                  />
                </div>
              </div>

              {gameLogs.length === 0 ? (
                <p className="text-xs text-white/70">No completed Race or Mini-Game matches logged yet.</p>
              ) : (
                <div className="max-h-96 overflow-y-auto game-scroll space-y-2 pr-1">
                  {gameLogs
                    .filter(gl => matchLogFilterType === 'all' || gl.gameType === matchLogFilterType)
                    .filter(gl => {
                      const q = matchLogSearch.trim().toLowerCase();
                      if (!q) return true;
                      return (
                        (gl.roomOrTable || '').toLowerCase().includes(q) ||
                        (gl.summary || '').toLowerCase().includes(q) ||
                        (gl.winnerUsername || '').toLowerCase().includes(q) ||
                        (gl.players || []).some(p => p.toLowerCase().includes(q))
                      );
                    })
                    .map(gl => (
                      <div
                        key={gl.id}
                        className="rounded-xl bg-black/35 border border-white/15 px-3.5 py-2.5 text-xs space-y-1.5"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="font-bold text-amber-300 flex items-center gap-1.5 flex-wrap">
                            <span className="px-1.5 py-0.5 rounded bg-slate-900 border border-white/20 uppercase text-[10px] text-sky-300">
                              {gl.gameType}
                            </span>
                            <span>{gl.roomOrTable}</span>
                            {gl.winnerUsername ? (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-600/30 border border-emerald-400/50 text-emerald-200">
                                <Trophy className="w-3 h-3 text-amber-300" /> Winner: {gl.winnerUsername}
                              </span>
                            ) : (
                              <span className="px-2 py-0.5 rounded bg-slate-700 text-slate-200">Draw / Ended</span>
                            )}
                          </div>
                          <span className="text-[11px] text-white/60 font-num shrink-0">
                            {new Date(gl.ts).toLocaleString()}
                          </span>
                        </div>

                        <div className="text-white/90">{gl.summary}</div>

                        <div className="flex flex-wrap items-center gap-2 text-[11px]">
                          <span className="text-white/70">
                            Participants: <strong className="text-white">{(gl.players || []).join(', ') || '—'}</strong>
                          </span>
                          {gl.loserUsernames && gl.loserUsernames.length > 0 && (
                            <span className="text-rose-300">
                              · Loser(s): <strong>{gl.loserUsernames.join(', ')}</strong>
                            </span>
                          )}
                          {(gl.stakesText || (gl.potGold || 0) + (gl.potBlue || 0) + (gl.potItemsCount || 0) > 0) && (
                            <span className="px-2 py-0.5 rounded bg-amber-500/15 border border-amber-400/35 text-amber-200 font-num font-bold">
                              Stakes: {gl.stakesText || `${gl.potGold || 0}🪙 ${gl.potBlue || 0}💎 ${gl.potItemsCount || 0}📦`}
                            </span>
                          )}
                        </div>

                        {gl.placements && gl.placements.length > 0 && (
                          <div className="flex flex-wrap gap-1.5 pt-0.5">
                            {gl.placements.map(pl => (
                              <span
                                key={`${gl.id}-pl-${pl.rank}-${pl.username}`}
                                className={`px-2 py-0.5 rounded-lg text-[10px] font-num font-bold border ${
                                  pl.rank === 1
                                    ? 'bg-amber-400/20 border-amber-400/60 text-amber-200'
                                    : 'bg-slate-900/80 border-white/15 text-white/80'
                                }`}
                              >
                                #{pl.rank} {pl.username} ({Math.floor(pl.score)}m)
                              </span>
                            ))}
                          </div>
                        )}
                      </div>
                    ))}
                </div>
              )}
            </div>
          </div>
        )}

        {tab === 'auto-giveaway' && (hasAdminPerm('tab_world') || hasAdminPerm('tab_settings')) && adminToken && (
          <AutoGiveawayAdminTab token={adminToken} flash={flash} />
        )}

        {tab === 'chat-logs' && (hasAdminPerm('tab_world') || hasAdminPerm('tab_settings')) && adminToken && (
          <AdminChatLogTab token={adminToken} flash={flash} />
        )}

        {tab === 'avatar-frames' && (hasAdminPerm('tab_items') || hasAdminPerm('tab_settings')) && adminToken && (
          <AvatarFramesAdminTab token={adminToken} flash={flash} />
        )}

        {tab === 'referrals' && (hasAdminPerm('tab_dashboard') || hasAdminPerm('tab_settings')) && adminToken && (
          <ReferralsAdminTab token={adminToken} flash={flash} />
        )}

        {/* TAB 4: SERVER SETTINGS & DATABASE */}
        {tab === 'settings' && hasAdminPerm('tab_settings') && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="bg-white/15 backdrop-blur-sm border border-white/25 rounded-2xl p-4 space-y-3">
              <h3 className="font-display text-lg font-bold text-amber-300">Economy &amp; Server Controls</h3>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs text-white/80 mb-1">Starting Gold</label>
                  <input
                    type="number"
                    value={settings.startGold}
                    onChange={e => setSettings({ ...settings, startGold: Number(e.target.value) })}
                    className="w-full px-3 py-2 rounded-lg bg-slate-950/75 border border-white/20 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs text-white/80 mb-1">Starting Blue</label>
                  <input
                    type="number"
                    value={settings.startBlue}
                    onChange={e => setSettings({ ...settings, startBlue: Number(e.target.value) })}
                    className="w-full px-3 py-2 rounded-lg bg-slate-950/75 border border-white/20 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs text-white/80 mb-1">Global Gold Multiplier</label>
                  <input
                    type="number"
                    step="0.5"
                    min="0.5"
                    max="10"
                    value={settings.goldMultiplier}
                    onChange={e => setSettings({ ...settings, goldMultiplier: Number(e.target.value) })}
                    className="w-full px-3 py-2 rounded-lg bg-slate-950/75 border border-white/20 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs text-white/80 mb-1">Global XP Multiplier</label>
                  <input
                    type="number"
                    step="0.5"
                    min="0.5"
                    max="10"
                    value={settings.xpMultiplier}
                    onChange={e => setSettings({ ...settings, xpMultiplier: Number(e.target.value) })}
                    className="w-full px-3 py-2 rounded-lg bg-slate-950/75 border border-white/20 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs text-white/80 mb-1">Ball Race Multiplier (1–20x)</label>
                  <input
                    type="number"
                    min="1"
                    max="20"
                    value={settings.ballRaceMultiplier ?? 4}
                    onChange={e =>
                      setSettings({
                        ...settings,
                        ballRaceMultiplier: Math.max(1, Math.min(20, Math.floor(Number(e.target.value) || 4))),
                      })
                    }
                    className="w-full px-3 py-2 rounded-lg bg-slate-950/75 border border-white/20 text-sm font-num text-amber-300 font-bold"
                  />
                </div>
              </div>

              <label className="flex items-center gap-2 text-sm font-bold cursor-pointer">
                <input
                  type="checkbox"
                  checked={settings.registrationEnabled}
                  onChange={e => setSettings({ ...settings, registrationEnabled: e.target.checked })}
                />
                Registration Enabled
              </label>

              <label className="flex items-center gap-2 text-sm font-bold text-sky-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={settings.guestEnabled}
                  onChange={e => setSettings({ ...settings, guestEnabled: e.target.checked })}
                />
                Quick Guest Enabled (Show &quot;Quick Guest&quot; button on Login screen)
              </label>

              <label className="flex items-center gap-2 text-sm font-bold text-rose-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={settings.maintenanceMode}
                  onChange={e => setSettings({ ...settings, maintenanceMode: e.target.checked })}
                />
                Maintenance Mode (Blocks non-admin logins/API)
              </label>

              <button
                onClick={saveSettings}
                className="px-5 py-2 rounded-xl bg-emerald-500 text-slate-950 font-display font-bold text-sm cursor-pointer"
              >
                Save All Server Settings
              </button>
            </div>

            {/* LOADING SCREEN BACKGROUND CUSTOMIZER */}
            <div className="bg-white/15 backdrop-blur-sm border border-amber-400/45 rounded-2xl p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h3 className="font-display text-lg font-bold text-amber-300">
                  Loading Screen Background
                </h3>
                <span className="text-[11px] font-bold text-emerald-300">Live Sync</span>
              </div>

              {/* Live Preview */}
              {(() => {
                const presetMap: Record<string, string> = {
                  'sunset-track': 'linear-gradient(160deg, #1d1042 0%, #5b1b5e 38%, #c94b3a 74%, #f59e0b 100%)',
                  'arcade-cosmic': 'linear-gradient(155deg, #0b1033 0%, #24195c 42%, #0d4b7a 78%, #0891b2 100%)',
                  'emerald-arena': 'linear-gradient(160deg, #06211c 0%, #0b4a3e 42%, #0f766e 76%, #34d399 100%)',
                  'golden-stadium': 'linear-gradient(155deg, #1c1308 0%, #4d2c0b 40%, #9a5812 78%, #fbbf24 100%)',
                  'deep-space': 'radial-gradient(circle at 25% 25%, #1d4ed8 0%, #0f172a 48%, #050814 100%)',
                };
                const presetCss = presetMap[settings.loadingBackgroundPreset || 'sunset-track'] || presetMap['sunset-track'];
                const dim = Math.max(0, Math.min(85, Number(settings.loadingBackgroundDim ?? 38))) / 100;
                const imgUrl = settings.loadingBackgroundUrl ? resolveServerUrl(settings.loadingBackgroundUrl) : '';
                return (
                  <div
                    className="relative h-32 w-full overflow-hidden rounded-xl border border-white/25 flex flex-col items-center justify-center"
                    style={{ background: presetCss }}
                  >
                    {imgUrl && (
                      <img
                        src={imgUrl}
                        alt="Loading preview"
                        crossOrigin="anonymous"
                        className="absolute inset-0 h-full w-full object-cover"
                      />
                    )}
                    <div className="absolute inset-0" style={{ backgroundColor: `rgba(6,10,22,${dim})` }} />
                    <div className="relative z-10 text-center">
                      <div className="font-display text-lg font-black text-white drop-shadow">
                        BALL <span className="text-amber-300">RUN</span>
                      </div>
                      <div className="mt-1.5 h-2 w-40 rounded-full bg-slate-950/75 border border-white/20 p-0.5 mx-auto">
                        <div className="h-full w-2/3 rounded-full bg-gradient-to-r from-sky-400 to-amber-300" />
                      </div>
                    </div>
                  </div>
                );
              })()}

              {/* Upload or URL */}
              <div className="space-y-2">
                <label className="block text-xs text-white/80 font-bold">
                  Custom Image URL (or upload below)
                </label>
                <div className="flex flex-wrap gap-2">
                  <input
                    type="text"
                    placeholder="https://... or /uploads/loading_bg.png"
                    value={settings.loadingBackgroundUrl || ''}
                    onChange={e => setSettings({ ...settings, loadingBackgroundUrl: e.target.value })}
                    className="flex-1 min-w-[180px] px-3 py-2 rounded-lg bg-slate-950/75 border border-white/20 text-xs text-white"
                  />
                  <label className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950 font-bold text-xs cursor-pointer">
                    <Upload className="w-3.5 h-3.5" />
                    <span>Upload Image</span>
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      className="hidden"
                      onChange={e => {
                        const f = e.target.files?.[0];
                        e.target.value = '';
                        void handleLoadingBgUpload(f);
                      }}
                    />
                  </label>
                </div>
              </div>

              {/* Preset Theme Picker */}
              <div>
                <label className="block text-xs text-white/80 font-bold mb-1.5">
                  Preset Theme (used when no custom image is set)
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {[
                    { id: 'sunset-track', label: 'Neon Sunset' },
                    { id: 'arcade-cosmic', label: 'Arcade Cosmic' },
                    { id: 'emerald-arena', label: 'Emerald Arena' },
                    { id: 'golden-stadium', label: 'Golden Stadium' },
                    { id: 'deep-space', label: 'Deep Space' },
                  ].map(p => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => setSettings({ ...settings, loadingBackgroundPreset: p.id })}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border cursor-pointer ${
                        (settings.loadingBackgroundPreset || 'sunset-track') === p.id
                          ? 'bg-amber-400 text-slate-950 border-white'
                          : 'bg-slate-950/60 text-white/80 border-white/20 hover:bg-slate-900'
                      }`}
                    >
                      {p.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Dimmer Slider */}
              <div>
                <div className="flex items-center justify-between text-xs font-bold text-white/80 mb-1">
                  <span>Background Dim Overlay</span>
                  <span className="font-num text-amber-300">{settings.loadingBackgroundDim ?? 38}%</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={85}
                  value={settings.loadingBackgroundDim ?? 38}
                  onChange={e => setSettings({ ...settings, loadingBackgroundDim: Number(e.target.value) })}
                  className="w-full accent-amber-400"
                />
              </div>

              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={saveSettings}
                  className="px-4 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-display font-bold text-xs cursor-pointer"
                >
                  Save Loading Background
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setSettings({
                      ...settings,
                      loadingBackgroundUrl: '',
                      loadingBackgroundPreset: 'sunset-track',
                      loadingBackgroundDim: 38,
                    })
                  }
                  className="px-3 py-2 rounded-xl bg-slate-900/75 hover:bg-slate-800 border border-white/20 text-white text-xs font-bold cursor-pointer"
                >
                  Reset to Default
                </button>
              </div>
            </div>

            {/* SUPABASE CLOUD DATABASE & MIGRATION PANEL */}
            <div className="bg-white/15 backdrop-blur-sm border border-emerald-400/50 rounded-2xl p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="font-display text-lg font-bold text-emerald-300 flex items-center gap-2">
                  <Database className="w-5 h-5" />
                  <span>Supabase Cloud Database (`profiles` &amp; `user_streaks`)</span>
                </h3>
                {dbStatus && (
                  <span
                    className={`px-2.5 py-0.5 rounded-full text-xs font-extrabold ${
                      dbStatus.connected ? 'bg-emerald-500 text-slate-950' : 'bg-amber-400 text-slate-950'
                    }`}
                  >
                    {dbStatus.connected ? `LIVE: ${dbStatus.mode}` : 'MEMORY PREVIEW'}
                  </span>
                )}
              </div>
              {dbStatus && (
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
                  <div className="rounded-xl bg-slate-950/60 border border-white/10 p-2.5">
                    <div className="text-white/60">Profiles</div>
                    <div className="font-num text-base font-bold text-amber-300">{dbStatus.counts.profiles}</div>
                  </div>
                  <div className="rounded-xl bg-slate-950/60 border border-white/10 p-2.5">
                    <div className="text-white/60">User Streaks</div>
                    <div className="font-num text-base font-bold text-emerald-300">{dbStatus.counts.userStreaks}</div>
                  </div>
                  <div className="rounded-xl bg-slate-950/60 border border-white/10 p-2.5">
                    <div className="text-white/60">Custom Items</div>
                    <div className="font-num text-base font-bold text-sky-300">{dbStatus.counts.customItems}</div>
                  </div>
                  <div className="rounded-xl bg-slate-950/60 border border-white/10 p-2.5">
                    <div className="text-white/60">Custom Levels</div>
                    <div className="font-num text-base font-bold text-fuchsia-300">{dbStatus.counts.customLevels}</div>
                  </div>
                </div>
              )}
              {dbStatus?.lastError && (
                <div className="rounded-xl bg-rose-950/70 border border-rose-400/60 px-3 py-2 text-xs text-rose-200 font-bold">
                  Connection notice: {dbStatus.lastError}
                </div>
              )}
              <p className="text-xs text-white/80">
                100% Cloud Database via Supabase (`profiles`, `user_streaks`, `game_kv`, `uploads`, `sessions`). All custom items &amp; PNG sprites survive full code replacements.
              </p>
              <div className="flex flex-wrap gap-2">
                <button
                  onClick={handleReloadFromSupabase}
                  disabled={supabaseBusy}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-500 text-slate-950 text-xs font-extrabold cursor-pointer disabled:opacity-50"
                >
                  <RefreshCw className={`w-4 h-4 ${supabaseBusy ? 'animate-spin' : ''}`} />
                  Reload All Data from Supabase
                </button>
                <button
                  onClick={handleMigrateToSupabase}
                  disabled={supabaseBusy}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-amber-400 text-slate-950 text-xs font-extrabold cursor-pointer disabled:opacity-50"
                >
                  <Upload className="w-4 h-4" />
                  Sync Snapshot → Supabase
                </button>
              </div>
            </div>

            <div className="bg-white/15 backdrop-blur-sm border border-white/25 rounded-2xl p-4 space-y-3">
              <h3 className="font-display text-lg font-bold text-amber-300">Database Backups</h3>
              <p className="text-xs text-white/80">
                Export, restore, or reset the full cloud database snapshot.
              </p>
              <div className="flex flex-wrap gap-2">
                <button
                  onClick={exportDb}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-sky-500 text-white text-xs font-bold cursor-pointer"
                >
                  <Download className="w-4 h-4" /> Export JSON
                </button>
                {(isMasterSession || isSuperStaffRank(staffRank)) && (
                  <>
                    <button
                      onClick={importDb}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-amber-400 text-slate-950 text-xs font-bold cursor-pointer"
                    >
                      <Upload className="w-4 h-4" /> Import JSON
                    </button>
                    <button
                      onClick={() => {
                        if (confirmResetDb) {
                          resetDb();
                        } else {
                          setConfirmResetDb(true);
                        }
                      }}
                      className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-white text-xs font-bold cursor-pointer ${
                        confirmResetDb ? 'bg-red-600 ring-2 ring-white' : 'bg-rose-700'
                      }`}
                    >
                      <RotateCcw className="w-4 h-4" /> {confirmResetDb ? 'Click Again to Confirm Reset!' : 'Reset DB'}
                    </button>
                  </>
                )}
              </div>
              <div className="pt-2 border-t border-white/15 space-y-2">
                <div className="text-xs font-bold text-emerald-300">
                  Portable Custom Items + Uploaded PNGs Bundle
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    onClick={exportCatalogBundle}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-sky-500 text-slate-950 text-xs font-extrabold cursor-pointer"
                  >
                    <Download className="w-4 h-4" /> Export Custom Bundle
                  </button>
                  <button
                    onClick={() => importCatalogBundle('merge')}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-500 text-slate-950 text-xs font-extrabold cursor-pointer"
                  >
                    <Upload className="w-4 h-4" /> Import Bundle (Merge)
                  </button>
                  <button
                    onClick={() => importCatalogBundle('replace')}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-amber-400 text-slate-950 text-xs font-extrabold cursor-pointer"
                  >
                    <Upload className="w-4 h-4" /> Import Bundle (Replace)
                  </button>
                </div>
              </div>
            </div>

            {/* STRIPE CHECKOUT & PREM SHOP ITEMS MANAGER */}
            <div className="md:col-span-2 grid grid-cols-1 lg:grid-cols-12 gap-4">
              <div className="lg:col-span-5 bg-white/15 backdrop-blur-sm border border-indigo-400/50 rounded-2xl p-4 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="font-display text-lg font-bold text-indigo-300 flex items-center gap-2">
                    <Store className="w-5 h-5" />
                    <span>Stripe &amp; Prem Shop Settings</span>
                  </h3>
                  <span
                    className={`px-2 py-0.5 rounded-full text-[10px] font-black uppercase ${
                      stripeConfig.secretConfigured
                        ? 'bg-emerald-500 text-slate-950'
                        : 'bg-amber-400 text-slate-950'
                    }`}
                  >
                    {stripeConfig.secretConfigured ? 'Secret Set' : 'Test Demo'}
                  </span>
                </div>
                <p className="text-[11px] text-white/85 leading-relaxed">
                  Public settings are saved in Supabase <code className="text-indigo-300">game_kv</code>. Add{' '}
                  <code className="text-amber-300 font-bold">STRIPE_SECRET_KEY</code> in your server{' '}
                  <strong className="text-amber-200">Environment Variables / Secrets</strong> (AI Studio Settings → Secrets or <code className="text-amber-300">.env</code>),{' '}
                  <strong>never</strong> in Supabase.
                </p>

                <div className="space-y-2.5 text-xs">
                  <label className="flex items-center gap-2 font-bold cursor-pointer">
                    <input
                      type="checkbox"
                      checked={stripeConfig.enabled}
                      onChange={e => setStripeConfig({ ...stripeConfig, enabled: e.target.checked })}
                    />
                    <span>Enable Prem Shop Stripe Checkout</span>
                  </label>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block text-[11px] text-white/80 mb-1">Stripe Mode</label>
                      <select
                        value={stripeConfig.mode}
                        onChange={e =>
                          setStripeConfig({ ...stripeConfig, mode: e.target.value === 'live' ? 'live' : 'test' })
                        }
                        className="w-full px-2.5 py-2 rounded-lg bg-slate-950/80 border border-white/20 text-white font-bold"
                      >
                        <option value="test">Test Mode</option>
                        <option value="live">Live Production</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-[11px] text-white/80 mb-1">Currency</label>
                      <input
                        type="text"
                        value={stripeConfig.currency}
                        onChange={e => setStripeConfig({ ...stripeConfig, currency: e.target.value.toUpperCase() })}
                        className="w-full px-2.5 py-2 rounded-lg bg-slate-950/80 border border-white/20 text-white font-bold"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block text-[11px] text-white/80 mb-1">Merchant Label</label>
                    <input
                      type="text"
                      value={stripeConfig.merchantLabel}
                      onChange={e => setStripeConfig({ ...stripeConfig, merchantLabel: e.target.value })}
                      className="w-full px-2.5 py-2 rounded-lg bg-slate-950/80 border border-white/20 text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-white/80 mb-1">Stripe Publishable Key (Public)</label>
                    <input
                      type="text"
                      value={stripeConfig.publishableKey}
                      placeholder="pk_test_... or pk_live_..."
                      onChange={e => setStripeConfig({ ...stripeConfig, publishableKey: e.target.value })}
                      className="w-full px-2.5 py-2 rounded-lg bg-slate-950/80 border border-white/20 text-white font-mono text-[11px]"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={async () => {
                      if (!adminToken) return;
                      try {
                        const r = await apiFetch<{ config: StripePublicConfig }>('/api/admin/stripe/config', {
                          method: 'POST',
                          token: adminToken,
                          body: stripeConfig,
                        });
                        if (r.config) setStripeConfig(r.config);
                        sound.buy();
                        flash('Stripe config saved to Supabase!');
                      } catch (err) {
                        flash(err instanceof Error ? err.message : 'Failed to save Stripe config');
                      }
                    }}
                    className="w-full py-2 rounded-xl bg-[#635bff] hover:bg-[#5249e8] text-white font-display font-bold text-xs cursor-pointer"
                  >
                    Save Stripe Config
                  </button>
                </div>
              </div>

              <div className="lg:col-span-7 bg-white/15 backdrop-blur-sm border border-amber-400/50 rounded-2xl p-4 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="font-display text-lg font-bold text-amber-300">
                    Prem Shop Real-Money Bundles ({premItems.length})
                  </h3>
                  <button
                    type="button"
                    onClick={() =>
                      setPremDraft({
                        id: `prem_${Date.now()}`,
                        name: '',
                        description: '',
                        priceUsd: 4.99,
                        rewardGold: 1000,
                        rewardBlue: 20,
                        rewardPackCount: 1,
                        badge: 'New',
                      })
                    }
                    className="px-2.5 py-1 rounded-lg bg-amber-400 text-slate-950 text-xs font-extrabold cursor-pointer"
                  >
                    + New Bundle
                  </button>
                </div>

                {/* Add/Edit Prem Bundle Form */}
                <div className="rounded-xl bg-slate-950/70 border border-white/15 p-3 grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
                  <input
                    type="text"
                    placeholder="Bundle Name"
                    value={premDraft.name}
                    onChange={e => setPremDraft({ ...premDraft, name: e.target.value })}
                    className="col-span-2 px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-white font-bold"
                  />
                  <input
                    type="number"
                    step="0.01"
                    min="0.5"
                    placeholder="USD Price"
                    value={premDraft.priceUsd}
                    onChange={e => setPremDraft({ ...premDraft, priceUsd: Number(e.target.value) })}
                    className="px-2.5 py-1.5 rounded-lg bg-slate-900 border border-emerald-500/40 text-emerald-300 font-num font-bold"
                  />
                  <input
                    type="text"
                    placeholder="Badge (e.g. Hot)"
                    value={premDraft.badge}
                    onChange={e => setPremDraft({ ...premDraft, badge: e.target.value })}
                    className="px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-amber-300"
                  />
                  <input
                    type="text"
                    placeholder="Short Description"
                    value={premDraft.description}
                    onChange={e => setPremDraft({ ...premDraft, description: e.target.value })}
                    className="col-span-2 sm:col-span-4 px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-white"
                  />
                  <div>
                    <label className="block text-[10px] text-amber-300">Gold 🪙</label>
                    <input
                      type="number"
                      min={0}
                      value={premDraft.rewardGold}
                      onChange={e => setPremDraft({ ...premDraft, rewardGold: Number(e.target.value) })}
                      className="w-full px-2 py-1 rounded bg-slate-900 border border-slate-700 text-white font-num"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] text-sky-300">Blue 💎</label>
                    <input
                      type="number"
                      min={0}
                      value={premDraft.rewardBlue}
                      onChange={e => setPremDraft({ ...premDraft, rewardBlue: Number(e.target.value) })}
                      className="w-full px-2 py-1 rounded bg-slate-900 border border-slate-700 text-white font-num"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] text-purple-300">Packs 📦</label>
                    <input
                      type="number"
                      min={0}
                      value={premDraft.rewardPackCount}
                      onChange={e => setPremDraft({ ...premDraft, rewardPackCount: Number(e.target.value) })}
                      className="w-full px-2 py-1 rounded bg-slate-900 border border-slate-700 text-white font-num"
                    />
                  </div>
                  <div className="flex items-end">
                    <button
                      type="button"
                      onClick={async () => {
                        if (!adminToken || !premDraft.name.trim()) return;
                        try {
                          const r = await apiFetch<{ items: PremShopItem[] }>('/api/admin/prem/items', {
                            method: 'POST',
                            token: adminToken,
                            body: {
                              ...premDraft,
                              id: premDraft.id || `prem_${Date.now()}`,
                            },
                          });
                          if (r.items) setPremItems(r.items);
                          setPremDraft({
                            id: '',
                            name: '',
                            description: '',
                            priceUsd: 4.99,
                            rewardGold: 1000,
                            rewardBlue: 20,
                            rewardPackCount: 1,
                            badge: 'Popular',
                          });
                          sound.buy();
                          flash('Prem Shop bundle saved!');
                        } catch (err) {
                          flash(err instanceof Error ? err.message : 'Failed to save bundle');
                        }
                      }}
                      className="w-full py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-extrabold cursor-pointer"
                    >
                      Save Bundle
                    </button>
                  </div>
                </div>

                <div className="max-h-52 overflow-y-auto game-scroll space-y-1.5 pr-1">
                  {premItems.map(item => (
                    <div
                      key={item.id}
                      className="rounded-xl bg-black/30 border border-white/15 px-3 py-2 flex items-center justify-between gap-2 text-xs"
                    >
                      <div className="min-w-0">
                        <div className="font-bold text-amber-300 truncate">
                          {item.name} · <span className="text-emerald-300 font-num">${Number(item.priceUsd).toFixed(2)}</span>
                        </div>
                        <div className="text-[11px] text-white/75 truncate">{item.description}</div>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() =>
                            setPremDraft({
                              id: item.id,
                              name: item.name,
                              description: item.description,
                              priceUsd: item.priceUsd,
                              rewardGold: item.rewardGold || 0,
                              rewardBlue: item.rewardBlue || 0,
                              rewardPackCount: item.rewardPackCount || 0,
                              badge: item.badge || '',
                            })
                          }
                          className="px-2 py-1 rounded bg-sky-600 hover:bg-sky-500 text-[11px] font-bold cursor-pointer"
                        >
                          Edit
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            if (!adminToken) return;
                            try {
                              const r = await apiFetch<{ items: PremShopItem[] }>(
                                `/api/admin/prem/items/${encodeURIComponent(item.id)}`,
                                { method: 'DELETE', token: adminToken },
                              );
                              if (r.items) setPremItems(r.items);
                              flash('Prem bundle deleted');
                            } catch (err) {
                              flash(err instanceof Error ? err.message : 'Delete failed');
                            }
                          }}
                          className="px-2 py-1 rounded bg-rose-700 hover:bg-rose-600 text-[11px] font-bold cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            {/* QUICK LINK TO LUCKY SPIN, MYSTERY PACKS & BLACKLIST STUDIO */}
            <div className="md:col-span-2 bg-white/15 backdrop-blur-sm border border-purple-400/50 rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="font-display text-lg font-bold text-amber-300 flex items-center gap-2">
                  <Sparkles className="w-5 h-5" />
                  <span>Daily Lucky Spin · Multi-Category Mystery Packs · Blacklisted Items</span>
                </h3>
                <p className="text-xs text-white/80">
                  Moved into its dedicated management tab for faster editing across all 5 Mystery Pack tiers, wheel slices, and trade locks.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setTab('spin-packs')}
                className="px-4 py-2 rounded-xl bg-gradient-to-r from-amber-400 to-purple-500 text-slate-950 font-display font-black text-xs cursor-pointer shadow"
              >
                Open Spin, Packs &amp; Blacklist Studio →
              </button>
            </div>

            {/* ADMIN SECURITY: SUPABASE-MANAGED PASSWORD & AUDIT LOG */}
            <div className="md:col-span-2 grid grid-cols-1 md:grid-cols-12 gap-4">
              <div className="md:col-span-5 bg-white/15 backdrop-blur-sm border border-purple-400/50 rounded-2xl p-4 space-y-3">
                <h3 className="font-display text-lg font-bold text-amber-300 flex items-center gap-2">
                  <KeyRound className="w-5 h-5" />
                  <span>Supabase Admin Password Lock</span>
                </h3>
                <p className="text-xs text-white/85 leading-relaxed">
                  For maximum security, changing the Admin Panel password inside this UI is disabled. Update it directly in Supabase Dashboard → Table Editor → <code className="text-amber-300">public.admin_access</code> → column <code className="text-amber-300">admin_passcode</code> (row <code className="text-emerald-300">main</code>).
                </p>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handleAdminLogout}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-rose-700 hover:bg-rose-600 text-white font-bold text-xs cursor-pointer"
                  >
                    <LogOut className="w-3.5 h-3.5" /> Sign Out Admin Session
                  </button>
                </div>
              </div>

              <div className="md:col-span-7 bg-white/15 backdrop-blur-sm border border-white/25 rounded-2xl p-4 space-y-2.5">
                <div className="flex items-center justify-between">
                  <h3 className="font-display text-lg font-bold text-amber-300 flex items-center gap-2">
                    <Shield className="w-5 h-5" /> Admin Audit Log ({auditLogs.length})
                  </h3>
                  <button
                    type="button"
                    onClick={() => adminToken && loadAll(adminToken)}
                    className="px-3 py-1 rounded-lg bg-black/30 hover:bg-black/50 text-xs font-bold cursor-pointer"
                  >
                    Refresh
                  </button>
                </div>
                {auditLogs.length === 0 ? (
                  <p className="text-xs text-white/70">No administrator audit entries recorded yet.</p>
                ) : (
                  <div className="max-h-56 overflow-y-auto game-scroll space-y-1.5 pr-1">
                    {auditLogs.map(entry => (
                      <div
                        key={entry.id}
                        className="rounded-xl bg-black/30 border border-white/15 px-3 py-2 text-xs flex flex-wrap items-center justify-between gap-2"
                      >
                        <div className="min-w-0">
                          <div className="font-bold text-amber-300 flex items-center gap-1.5 flex-wrap">
                            <span className="px-1.5 py-0.5 rounded bg-slate-900 border border-white/20 text-[10px] text-sky-300 font-mono">
                              {entry.action}
                            </span>
                            <span className="text-white">{entry.actor}</span>
                          </div>
                          <div className="text-white/85 mt-0.5 truncate">{entry.details}</div>
                        </div>
                        <span className="text-[10px] text-white/60 font-num shrink-0">
                          {new Date(entry.ts).toLocaleString()}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {/* TAB: RUN CREWS FULL ADMIN MANAGEMENT */}
        {tab === 'crews' && hasAdminPerm('tab_crews') && adminToken && (
          <div className="space-y-4">
            <div className="rounded-2xl bg-slate-900/90 border border-cyan-500/40 p-4 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="font-display text-lg font-extrabold text-cyan-300 flex items-center gap-2">
                  <Users className="w-5 h-5" /> Run Crews &amp; Weekly Wars Manager ({crewsList.length})
                </h2>
                <p className="text-xs text-slate-300">
                  Edit crew profiles, emblems, points, Discord-style Boost tiers, member roles, leadership transfers, pending requests, or delete crews. All changes persist to Supabase.
                </p>
              </div>
              <div className="flex items-center gap-2">
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                  <input
                    value={crewSearch}
                    onChange={e => setCrewSearch(e.target.value)}
                    placeholder="Search crew name, tag, leader..."
                    className="pl-8 pr-3 py-1.5 rounded-xl bg-slate-950 border border-slate-700 text-xs text-white w-56"
                  />
                </div>
                <button
                  type="button"
                  onClick={() => loadAll(adminToken).catch(() => {})}
                  className="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-white/15 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                >
                  <RefreshCw className="w-3.5 h-3.5" /> Refresh
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
              {/* Left: Crew List */}
              <div className="lg:col-span-5 space-y-2 max-h-[72vh] overflow-y-auto game-scroll pr-1">
                {filteredCrews.length === 0 ? (
                  <div className="rounded-2xl bg-slate-900/70 border border-white/10 p-6 text-center text-xs text-slate-400">
                    No Run Crews found.
                  </div>
                ) : (
                  filteredCrews.map(c => {
                    const bMeta = getCrewBoostMeta(c.boostCount || 0);
                    const active = selectedCrewId === c.id;
                    const reqCount = (c.joinRequests || []).length;
                    return (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() => setSelectedCrewId(c.id)}
                        className={`w-full text-left rounded-2xl p-3 border transition-all cursor-pointer flex items-center gap-3 ${
                          active
                            ? 'bg-cyan-950/60 border-cyan-400 ring-1 ring-cyan-400/60'
                            : 'bg-slate-900/80 border-white/10 hover:border-white/25'
                        }`}
                      >
                        <div
                          className="w-11 h-11 rounded-xl border-2 flex items-center justify-center text-2xl shrink-0"
                          style={{ borderColor: c.color, background: `${c.color}22` }}
                        >
                          {resolveCrewEmblem(c.emblem)}
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span
                              className="px-1.5 py-0.5 rounded text-[10px] font-extrabold text-slate-950"
                              style={{ backgroundColor: c.color }}
                            >
                              [{c.tag}]
                            </span>
                            <span className="font-display font-bold text-sm text-white truncate">{c.name}</span>
                            {bMeta.level > 0 && (
                              <span className="px-1.5 py-0.5 rounded bg-amber-500/20 border border-amber-400/50 text-[10px] font-bold text-amber-200">
                                {bMeta.badge}
                              </span>
                            )}
                            {reqCount > 0 && (
                              <span className="px-1.5 py-0.5 rounded bg-rose-500/25 border border-rose-400/60 text-[10px] font-bold text-rose-200">
                                {reqCount} req
                              </span>
                            )}
                          </div>
                          <div className="text-[11px] text-slate-300 mt-0.5 flex items-center gap-2 flex-wrap">
                            <span>👑 {c.leaderUsername}</span>
                            <span>· {c.members.length}/{bMeta.maxMembers} members</span>
                            <span>· ⚡ {c.boostCount || 0} boosts</span>
                          </div>
                        </div>
                        <div className="text-right shrink-0">
                          <div className="font-num font-bold text-amber-300 text-xs">{c.weeklyPoints.toLocaleString()}</div>
                          <div className="text-[10px] text-slate-400 font-num">{c.totalPoints.toLocaleString()} total</div>
                        </div>
                      </button>
                    );
                  })
                )}
              </div>

              {/* Right: Selected Crew Inspector & Editor */}
              <div className="lg:col-span-7">
                {!selectedCrew ? (
                  <div className="rounded-2xl bg-slate-900/75 border border-white/10 p-8 text-center text-sm text-slate-400">
                    Select a Run Crew on the left to inspect and edit its details, boosts, members, and requests.
                  </div>
                ) : (
                  <div className="rounded-2xl bg-slate-900/90 border border-white/15 p-4 space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-white/10">
                      <div className="flex items-center gap-3">
                        <div
                          className="w-12 h-12 rounded-2xl border-2 flex items-center justify-center text-2xl"
                          style={{ borderColor: selectedCrew.color, background: `${selectedCrew.color}25` }}
                        >
                          {resolveCrewEmblem(selectedCrew.emblem)}
                        </div>
                        <div>
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="font-display text-lg font-extrabold text-white">
                              [{selectedCrew.tag}] {selectedCrew.name}
                            </span>
                            <span className="text-[10px] text-slate-400 font-mono">ID: {selectedCrew.id}</span>
                          </div>
                          <div className="text-xs text-slate-300">
                            {getCrewBoostMeta(selectedCrew.boostCount || 0).label} · Leader: <strong className="text-amber-300">{selectedCrew.leaderUsername}</strong>
                          </div>
                        </div>
                      </div>
                      {confirmDeleteCrewId === selectedCrew.id ? (
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            disabled={crewAdminBusy}
                            onClick={() => adminDeleteSelectedCrew(selectedCrew.id)}
                            className="px-3 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-xs font-bold cursor-pointer"
                          >
                            Confirm Delete Crew
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteCrewId(null)}
                            className="px-2.5 py-1.5 rounded-xl bg-slate-700 text-xs font-bold cursor-pointer"
                          >
                            Cancel
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteCrewId(selectedCrew.id)}
                          className="px-3 py-1.5 rounded-xl bg-rose-900/70 hover:bg-rose-700 border border-rose-400/50 text-rose-200 text-xs font-bold flex items-center gap-1 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" /> Delete Crew
                        </button>
                      )}
                    </div>

                    {/* Profile & Points Editor */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                      <div>
                        <label className="block text-slate-300 font-bold mb-1">Crew Name</label>
                        <input
                          value={crewEditForm.name}
                          onChange={e => setCrewEditForm(f => ({ ...f, name: e.target.value }))}
                          maxLength={24}
                          className="w-full px-3 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-white"
                        />
                      </div>
                      <div>
                        <label className="block text-slate-300 font-bold mb-1">Crew Tag (2–5 chars)</label>
                        <input
                          value={crewEditForm.tag}
                          onChange={e => setCrewEditForm(f => ({ ...f, tag: e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 5) }))}
                          maxLength={5}
                          className="w-full px-3 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-white uppercase font-mono"
                        />
                      </div>
                      <div className="sm:col-span-2">
                        <label className="block text-slate-300 font-bold mb-1">Description / Motto</label>
                        <input
                          value={crewEditForm.description}
                          onChange={e => setCrewEditForm(f => ({ ...f, description: e.target.value }))}
                          maxLength={120}
                          className="w-full px-3 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-white"
                        />
                      </div>
                      <div>
                        <label className="block text-slate-300 font-bold mb-1">Weekly War Points</label>
                        <input
                          type="number"
                          min={0}
                          value={crewEditForm.weeklyPoints}
                          onChange={e => setCrewEditForm(f => ({ ...f, weeklyPoints: Math.max(0, Number(e.target.value) || 0) }))}
                          className="w-full px-3 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-amber-300 font-num font-bold"
                        />
                      </div>
                      <div>
                        <label className="block text-slate-300 font-bold mb-1">All-Time Total Points</label>
                        <input
                          type="number"
                          min={0}
                          value={crewEditForm.totalPoints}
                          onChange={e => setCrewEditForm(f => ({ ...f, totalPoints: Math.max(0, Number(e.target.value) || 0) }))}
                          className="w-full px-3 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-sky-300 font-num font-bold"
                        />
                      </div>
                    </div>

                    {/* Emblem & Color Pickers */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                      <div>
                        <label className="block text-slate-300 font-bold mb-1">Emblem</label>
                        <div className="flex flex-wrap gap-1.5">
                          {CREW_EMBLEMS.map(em => (
                            <button
                              key={em.id}
                              type="button"
                              onClick={() => setCrewEditForm(f => ({ ...f, emblem: em.icon }))}
                              title={em.label}
                              className={`w-8 h-8 rounded-lg border flex items-center justify-center text-base cursor-pointer ${
                                resolveCrewEmblem(crewEditForm.emblem) === em.icon
                                  ? 'border-cyan-400 bg-cyan-500/25'
                                  : 'border-slate-700 bg-slate-950 hover:bg-slate-800'
                              }`}
                            >
                              {em.icon}
                            </button>
                          ))}
                        </div>
                      </div>
                      <div>
                        <label className="block text-slate-300 font-bold mb-1">Theme Color</label>
                        <div className="flex flex-wrap gap-2 items-center pt-1">
                          {CREW_COLORS.map(col => (
                            <button
                              key={col}
                              type="button"
                              onClick={() => setCrewEditForm(f => ({ ...f, color: col }))}
                              style={{ backgroundColor: col }}
                              className={`w-7 h-7 rounded-full border-2 cursor-pointer ${
                                crewEditForm.color === col ? 'border-white scale-110 ring-2 ring-cyan-300' : 'border-slate-900'
                              }`}
                            />
                          ))}
                        </div>
                      </div>
                    </div>

                    <button
                      type="button"
                      disabled={crewAdminBusy}
                      onClick={() =>
                        adminPatchCrew(
                          selectedCrew.id,
                          {
                            name: crewEditForm.name,
                            tag: crewEditForm.tag,
                            emblem: crewEditForm.emblem,
                            color: crewEditForm.color,
                            description: crewEditForm.description,
                            weeklyPoints: crewEditForm.weeklyPoints,
                            totalPoints: crewEditForm.totalPoints,
                          },
                          `Saved changes for [${crewEditForm.tag}] ${crewEditForm.name}`,
                        )
                      }
                      className="w-full py-2 rounded-xl bg-gradient-to-r from-cyan-500 to-emerald-500 hover:from-cyan-400 hover:to-emerald-400 text-slate-950 font-display font-extrabold text-xs cursor-pointer disabled:opacity-50"
                    >
                      Save Crew Profile &amp; Points
                    </button>

                    {/* Boost Management */}
                    <div className="rounded-xl bg-slate-950/80 border border-amber-400/35 p-3 space-y-2 text-xs">
                      <div className="flex items-center justify-between flex-wrap gap-2">
                        <div className="font-bold text-amber-300 flex items-center gap-1.5">
                          <Zap className="w-4 h-4" /> Crew Boosts ({selectedCrew.boostCount || 0} boosts · Tier {getCrewBoostMeta(selectedCrew.boostCount || 0).level}/3)
                        </div>
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <button
                            type="button"
                            disabled={crewAdminBusy}
                            onClick={() => adminBoostSelectedCrew(selectedCrew.id, { addBoosts: 1 }, 'Added +1 Crew Boost!')}
                            className="px-2.5 py-1 rounded-lg bg-amber-600 hover:bg-amber-500 font-bold cursor-pointer"
                          >
                            +1 Boost
                          </button>
                          <button
                            type="button"
                            disabled={crewAdminBusy}
                            onClick={() => adminBoostSelectedCrew(selectedCrew.id, { addBoosts: 5 }, 'Added +5 Crew Boosts!')}
                            className="px-2.5 py-1 rounded-lg bg-orange-600 hover:bg-orange-500 font-bold cursor-pointer"
                          >
                            +5 Boosts
                          </button>
                          <input
                            type="number"
                            min={0}
                            max={999}
                            value={crewEditForm.exactBoostCount}
                            onChange={e => setCrewEditForm(f => ({ ...f, exactBoostCount: Math.max(0, Number(e.target.value) || 0) }))}
                            className="w-16 px-2 py-1 rounded-lg bg-slate-900 border border-slate-700 text-white font-num"
                          />
                          <button
                            type="button"
                            disabled={crewAdminBusy}
                            onClick={() =>
                              adminBoostSelectedCrew(
                                selectedCrew.id,
                                { exactBoostCount: crewEditForm.exactBoostCount },
                                `Set Crew Boost count to ${crewEditForm.exactBoostCount}`,
                              )
                            }
                            className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 border border-white/15 font-bold cursor-pointer"
                          >
                            Set Exact
                          </button>
                        </div>
                      </div>
                    </div>

                    {/* Pending Join Requests */}
                    {(selectedCrew.joinRequests || []).length > 0 && (
                      <div className="rounded-xl bg-slate-950/80 border border-rose-400/35 p-3 space-y-2 text-xs">
                        <div className="font-bold text-rose-300">Pending Join Requests ({selectedCrew.joinRequests!.length})</div>
                        <div className="space-y-1.5">
                          {selectedCrew.joinRequests!.map(req => (
                            <div key={req.username} className="flex items-center justify-between gap-2 bg-slate-900 px-3 py-2 rounded-lg border border-white/10">
                              <div className="flex items-center gap-2">
                                <SkinThumb skinId={req.skin} size={26} />
                                <div>
                                  <div className="font-bold text-white">{req.username}</div>
                                  <div className="text-[10px] text-slate-400">Lv.{req.level}</div>
                                </div>
                              </div>
                              <div className="flex items-center gap-1.5">
                                <button
                                  type="button"
                                  disabled={crewAdminBusy}
                                  onClick={() =>
                                    adminPatchCrew(
                                      selectedCrew.id,
                                      { approveRequestUsername: req.username },
                                      `Approved ${req.username} into [${selectedCrew.tag}]!`,
                                    )
                                  }
                                  className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 font-bold cursor-pointer"
                                >
                                  Approve
                                </button>
                                <button
                                  type="button"
                                  disabled={crewAdminBusy}
                                  onClick={() =>
                                    adminPatchCrew(
                                      selectedCrew.id,
                                      { rejectRequestUsername: req.username },
                                      `Rejected join request from ${req.username}.`,
                                    )
                                  }
                                  className="px-2.5 py-1 rounded-lg bg-rose-700 hover:bg-rose-600 font-bold cursor-pointer"
                                >
                                  Decline
                                </button>
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* Crew Roster, Roles & Leadership Transfer */}
                    <div className="space-y-2 text-xs">
                      <div className="font-bold text-slate-200">
                        Crew Roster ({selectedCrew.members.length}/{getCrewBoostMeta(selectedCrew.boostCount || 0).maxMembers})
                      </div>
                      <div className="max-h-64 overflow-y-auto game-scroll space-y-1.5 pr-1">
                        {selectedCrew.members.map(m => {
                          const isLeader = m.role === 'leader' || m.username.toLowerCase() === selectedCrew.leaderUsername.toLowerCase();
                          return (
                            <div
                              key={m.username}
                              className="flex flex-wrap items-center justify-between gap-2 bg-slate-950/90 border border-white/10 rounded-xl px-3 py-2"
                            >
                              <div className="flex items-center gap-2 min-w-0">
                                <SkinThumb skinId={m.skin} size={28} />
                                <div className="min-w-0">
                                  <div className="font-bold text-white flex items-center gap-1.5">
                                    <span className="truncate">{m.username}</span>
                                    {isLeader && (
                                      <span className="px-1.5 py-0.5 rounded bg-amber-500/20 border border-amber-400/50 text-[10px] font-bold text-amber-300 flex items-center gap-0.5">
                                        <Crown className="w-3 h-3" /> Leader
                                      </span>
                                    )}
                                  </div>
                                  <div className="text-[10px] text-slate-400 font-num">
                                    Lv.{m.level} · Weekly: {m.weeklyPoints} · Total: {m.totalPoints}
                                  </div>
                                </div>
                              </div>

                              <div className="flex items-center gap-1.5">
                                {!isLeader && (
                                  <>
                                    <select
                                      value={m.role}
                                      disabled={crewAdminBusy}
                                      onChange={e =>
                                        adminPatchCrew(
                                          selectedCrew.id,
                                          { memberRole: { username: m.username, role: e.target.value as Exclude<CrewRole, 'leader'> } },
                                          `Updated ${m.username}'s crew role to ${e.target.value}.`,
                                        )
                                      }
                                      className="px-2 py-1 rounded-lg bg-slate-900 border border-slate-700 text-xs font-bold text-white"
                                    >
                                      <option value="admin">Admin</option>
                                      <option value="mod">Mod</option>
                                      <option value="member">Member</option>
                                    </select>
                                    <button
                                      type="button"
                                      disabled={crewAdminBusy}
                                      onClick={() =>
                                        adminPatchCrew(
                                          selectedCrew.id,
                                          { leaderUsername: m.username },
                                          `Transferred Crew Leadership to ${m.username}!`,
                                        )
                                      }
                                      className="px-2 py-1 rounded-lg bg-amber-600/80 hover:bg-amber-500 text-xs font-bold cursor-pointer"
                                      title="Transfer ownership (demotes current leader to Admin)"
                                    >
                                      Make Leader
                                    </button>
                                  </>
                                )}
                                <button
                                  type="button"
                                  disabled={crewAdminBusy}
                                  onClick={() =>
                                    adminPatchCrew(
                                      selectedCrew.id,
                                      { kickUsername: m.username },
                                      `Removed ${m.username} from [${selectedCrew.tag}].`,
                                    )
                                  }
                                  className="px-2 py-1 rounded-lg bg-rose-800 hover:bg-rose-700 text-xs font-bold cursor-pointer"
                                >
                                  Kick
                                </button>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {/* TAB: LIVE BIDDING WARS CURATED STUDIO */}
        {tab === 'bidding' && hasAdminPerm('tab_bidding') && adminToken && (
          <div className="space-y-4">
            {/* Header + Rotation Mode Toggle */}
            <div className="rounded-2xl bg-slate-900/90 border border-amber-400/40 p-4 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="font-display text-lg font-extrabold text-amber-300 flex items-center gap-2">
                  <Gavel className="w-5 h-5" /> Curated Live Bidding Studio
                </h2>
                <p className="text-xs text-slate-300">
                  Control exact items auctioned in the Live Bidding Room — zero unapproved random drops. Launch lots live, queue upcoming items, or manage the approved pool.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={biddingBusy}
                  onClick={() => saveBiddingMode('curated_only')}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold border cursor-pointer transition-all ${
                    biddingDash?.config.mode !== 'approved_pool'
                      ? 'bg-amber-500 text-slate-950 border-amber-300'
                      : 'bg-slate-950 text-slate-300 border-slate-700 hover:border-slate-500'
                  }`}
                >
                  🔒 Curated Queue Only (Pause if empty)
                </button>
                <button
                  type="button"
                  disabled={biddingBusy}
                  onClick={() => saveBiddingMode('approved_pool')}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold border cursor-pointer transition-all ${
                    biddingDash?.config.mode === 'approved_pool'
                      ? 'bg-emerald-500 text-slate-950 border-emerald-300'
                      : 'bg-slate-950 text-slate-300 border-slate-700 hover:border-slate-500'
                  }`}
                >
                  ♻️ Queue + Approved Pool Rotation
                </button>
              </div>
            </div>

            {/* Live Lot Monitor */}
            {biddingDash?.state && (
              <div className="rounded-2xl bg-slate-900/90 border border-white/15 p-4 flex flex-wrap items-center justify-between gap-4">
                <div className="flex items-center gap-3 min-w-0">
                  {biddingDash.state.item?.id && renderCatalogThumb(biddingDash.state.item.kind, biddingDash.state.item.id, 52)}
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span
                        className={`px-2 py-0.5 rounded text-[10px] font-extrabold uppercase ${
                          biddingDash.state.status === 'active'
                            ? 'bg-emerald-500/25 text-emerald-300 border border-emerald-400/50'
                            : biddingDash.state.status === 'waiting'
                              ? 'bg-amber-500/20 text-amber-300 border border-amber-400/50'
                              : 'bg-sky-500/20 text-sky-300 border border-sky-400/50'
                        }`}
                      >
                        {biddingDash.state.status === 'waiting'
                          ? 'PAUSED / WAITING FOR LOT'
                          : biddingDash.state.status.toUpperCase()}
                      </span>
                      <span className="font-display font-bold text-base text-white truncate">
                        Lot #{biddingDash.state.lotNumber}: {biddingDash.state.item?.name || 'No Item Loaded'}
                      </span>
                    </div>
                    <div className="text-xs text-slate-300 mt-1 flex flex-wrap items-center gap-3">
                      <span>
                        Current Bid:{' '}
                        <strong className="text-sky-300 font-num">
                          {biddingDash.state.currentBid > 0
                            ? `${biddingDash.state.currentBid} 💎 TC`
                            : `Start ${biddingDash.state.startingBid} 💎 TC`}
                        </strong>
                      </span>
                      <span>
                        Highest Bidder:{' '}
                        <strong className="text-amber-300">
                          {biddingDash.state.highestBidder || 'No bids yet'}
                        </strong>
                      </span>
                      <span className="text-slate-400">
                        ({biddingDash.state.bidCount} bids · {biddingDash.state.onlineCount} watching)
                      </span>
                    </div>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={biddingBusy || biddingDash.state.status !== 'active'}
                    onClick={() => runBiddingControlAction('award_now')}
                    className="px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-xs font-bold cursor-pointer"
                  >
                    🏆 Force Award Now
                  </button>
                  <button
                    type="button"
                    disabled={biddingBusy || biddingDash.state.status === 'waiting'}
                    onClick={() => runBiddingControlAction('cancel_refund')}
                    className="px-3 py-2 rounded-xl bg-rose-700 hover:bg-rose-600 disabled:opacity-40 text-xs font-bold cursor-pointer"
                  >
                    ⛔ Cancel &amp; Refund Bids
                  </button>
                </div>
              </div>
            )}

            {/* Catalog Picker & Launch Controls */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
              <div className="lg:col-span-7 rounded-2xl bg-slate-900/90 border border-white/15 p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="font-display font-bold text-sm text-white">Pick Catalog Item to Auction</div>
                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                    <input
                      value={biddingPickerSearch}
                      onChange={e => setBiddingPickerSearch(e.target.value)}
                      placeholder="Filter items..."
                      className="pl-8 pr-3 py-1 rounded-lg bg-slate-950 border border-slate-700 text-xs text-white w-44"
                    />
                  </div>
                </div>

                <div className="flex flex-wrap gap-1.5 text-[11px]">
                  {(
                    [
                      { id: 'all', label: 'All' },
                      { id: 'skin', label: 'Skins' },
                      { id: 'pack', label: 'Mystery Packs' },
                      { id: 'bg', label: 'Backgrounds' },
                      { id: 'dog', label: 'Dogs' },
                      { id: 'head', label: 'Head' },
                      { id: 'eyes', label: 'Eyes' },
                      { id: 'mouth', label: 'Mouth' },
                      { id: 'neck', label: 'Neck' },
                      { id: 'hands', label: 'Hands' },
                      { id: 'shoes', label: 'Shoes' },
                      { id: 'wings', label: 'Wings' },
                    ] as const
                  ).map(k => (
                    <button
                      key={k.id}
                      type="button"
                      onClick={() => setBiddingPickKind(k.id)}
                      className={`px-2 py-1 rounded-lg font-bold cursor-pointer ${
                        biddingPickKind === k.id
                          ? 'bg-amber-500 text-slate-950'
                          : 'bg-slate-950 border border-slate-700 text-slate-300 hover:bg-slate-800'
                      }`}
                    >
                      {k.label}
                    </button>
                  ))}
                </div>

                <div className="grid grid-cols-3 sm:grid-cols-5 gap-2 max-h-64 overflow-y-auto game-scroll p-2 rounded-xl bg-slate-950/80 border border-slate-800">
                  {biddingFilteredEntries.map(entry => {
                    const selected = selectedBiddingCatalogItem?.id === entry.id && selectedBiddingCatalogItem?.kind === entry.kind;
                    const meta = getRarityMeta(entry.rarity);
                    return (
                      <button
                        key={`${entry.kind}:${entry.id}`}
                        type="button"
                        onClick={() => {
                          setBiddingPickKind(entry.kind);
                          setBiddingPickId(entry.id);
                        }}
                        className={`flex flex-col items-center p-2 rounded-xl border-2 text-center cursor-pointer transition-all ${
                          selected
                            ? 'border-amber-300 bg-amber-500/20 ring-2 ring-amber-300'
                            : `${meta.borderClass} bg-slate-900/80 hover:bg-slate-800`
                        }`}
                      >
                        {renderCatalogThumb(entry.kind, entry.id, 36)}
                        <span className="text-[11px] font-bold text-white truncate w-full mt-1">{entry.name}</span>
                        <span className={`text-[9px] uppercase font-bold ${meta.textClass}`}>{meta.label}</span>
                      </button>
                    );
                  })}
                </div>

                {/* Lot Parameters */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs pt-1">
                  <div>
                    <label className="block text-slate-300 font-bold mb-1">Starting Bid (💎 TC)</label>
                    <input
                      type="number"
                      min={1}
                      max={10000}
                      value={biddingPickStartBid}
                      onChange={e => setBiddingPickStartBid(Math.max(1, Number(e.target.value) || 1))}
                      className="w-full px-3 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-sky-300 font-num font-bold"
                    />
                  </div>
                  <div>
                    <label className="block text-slate-300 font-bold mb-1">Min Increment (💎 TC)</label>
                    <input
                      type="number"
                      min={1}
                      max={500}
                      value={biddingPickInc}
                      onChange={e => setBiddingPickInc(Math.max(1, Number(e.target.value) || 1))}
                      className="w-full px-3 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-white font-num font-bold"
                    />
                  </div>
                  <div>
                    <label className="block text-slate-300 font-bold mb-1">Duration (Minutes)</label>
                    <input
                      type="number"
                      min={1}
                      max={180}
                      value={biddingPickMinutes}
                      onChange={e => setBiddingPickMinutes(Math.max(1, Number(e.target.value) || 5))}
                      className="w-full px-3 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-white font-num font-bold"
                    />
                  </div>
                  <div className="sm:col-span-3">
                    <label className="block text-slate-300 font-bold mb-1">Custom Auction Description (Optional)</label>
                    <input
                      value={biddingPickDesc}
                      onChange={e => setBiddingPickDesc(e.target.value)}
                      maxLength={140}
                      placeholder="Highlight rarity, special drop, or collector value..."
                      className="w-full px-3 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-white"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-1 text-xs">
                  <button
                    type="button"
                    disabled={biddingBusy || !selectedBiddingCatalogItem}
                    onClick={() => launchOrQueueBiddingItem(true)}
                    className="py-2.5 px-3 rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-400 hover:to-orange-400 text-slate-950 font-display font-extrabold cursor-pointer disabled:opacity-40"
                  >
                    ⚡ Launch Immediately
                  </button>
                  <button
                    type="button"
                    disabled={biddingBusy || !selectedBiddingCatalogItem}
                    onClick={() => launchOrQueueBiddingItem(false)}
                    className="py-2.5 px-3 rounded-xl bg-sky-600 hover:bg-sky-500 text-white font-bold cursor-pointer disabled:opacity-40"
                  >
                    📥 Add to Queue
                  </button>
                  <button
                    type="button"
                    disabled={biddingBusy || !selectedBiddingCatalogItem}
                    onClick={addSelectedToApprovedPool}
                    className="py-2.5 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold cursor-pointer disabled:opacity-40"
                  >
                    ♻️ Add to Approved Pool
                  </button>
                </div>
              </div>

              {/* Right Column: Upcoming Queue & Approved Pool */}
              <div className="lg:col-span-5 space-y-4">
                {/* Upcoming Queue */}
                <div className="rounded-2xl bg-slate-900/90 border border-white/15 p-4 space-y-2.5 text-xs">
                  <div className="font-display font-bold text-sm text-sky-300 flex items-center justify-between">
                    <span>Upcoming Queue ({biddingDash?.config.queue.length || 0})</span>
                  </div>
                  {(biddingDash?.config.queue || []).length === 0 ? (
                    <div className="text-slate-400 py-4 text-center bg-slate-950/60 rounded-xl border border-white/5">
                      No items queued.
                    </div>
                  ) : (
                    <div className="space-y-1.5 max-h-48 overflow-y-auto game-scroll pr-1">
                      {biddingDash!.config.queue.map((q, idx) => (
                        <div key={q.id} className="flex items-center justify-between gap-2 bg-slate-950/85 border border-white/10 rounded-xl px-2.5 py-2">
                          <div className="flex items-center gap-2 min-w-0">
                            <span className="text-[10px] font-num font-bold text-slate-400">#{idx + 1}</span>
                            {renderCatalogThumb(q.item.kind, q.item.id, 30)}
                            <div className="min-w-0">
                              <div className="font-bold text-white truncate">{q.item.name}</div>
                              <div className="text-[10px] text-slate-400 font-num">
                                Start {q.startingBid} 💎 · +{q.minIncrement} · {q.durationMinutes}m
                              </div>
                            </div>
                          </div>
                          <button
                            type="button"
                            disabled={biddingBusy}
                            onClick={() => runBiddingControlAction('remove_queue', q.id)}
                            className="px-2 py-1 rounded-lg bg-rose-800 hover:bg-rose-700 font-bold text-[11px] cursor-pointer shrink-0"
                          >
                            Remove
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Approved Pool */}
                <div className="rounded-2xl bg-slate-900/90 border border-white/15 p-4 space-y-2.5 text-xs">
                  <div className="font-display font-bold text-sm text-emerald-300 flex items-center justify-between">
                    <span>Approved Pool ({biddingDash?.config.approvedPool.length || 0})</span>
                  </div>
                  {(biddingDash?.config.approvedPool || []).length === 0 ? (
                    <div className="text-slate-400 py-4 text-center bg-slate-950/60 rounded-xl border border-white/5">
                      Approved pool is empty. Use &ldquo;Add to Approved Pool&rdquo; to curate safe rotation items.
                    </div>
                  ) : (
                    <div className="space-y-1.5 max-h-56 overflow-y-auto game-scroll pr-1">
                      {biddingDash!.config.approvedPool.map(p => (
                        <div key={p.id} className="flex items-center justify-between gap-2 bg-slate-950/85 border border-white/10 rounded-xl px-2.5 py-2">
                          <div className="flex items-center gap-2 min-w-0">
                            {renderCatalogThumb(p.item.kind, p.item.id, 30)}
                            <div className="min-w-0">
                              <div className="font-bold text-white truncate">{p.item.name}</div>
                              <div className="text-[10px] text-slate-400 font-num">
                                Start {p.startingBid} 💎 · +{p.minIncrement} · {p.durationMinutes}m
                              </div>
                            </div>
                          </div>
                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              disabled={biddingBusy}
                              onClick={() =>
                                launchOrQueueBiddingItem(false, {
                                  kind: p.item.kind,
                                  itemId: p.item.id,
                                  startingBid: p.startingBid,
                                  minIncrement: p.minIncrement,
                                  durationMinutes: p.durationMinutes,
                                  description: p.description,
                                })
                              }
                              className="px-2 py-1 rounded-lg bg-sky-700 hover:bg-sky-600 font-bold text-[11px] cursor-pointer"
                            >
                              Queue
                            </button>
                            <button
                              type="button"
                              disabled={biddingBusy}
                              onClick={() => removeApprovedPoolItem(p.id)}
                              className="px-2 py-1 rounded-lg bg-rose-800 hover:bg-rose-700 font-bold text-[11px] cursor-pointer"
                            >
                              Remove
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* TAB: BOT MONITORING (SEPARATED LIVE LOGS & FLEET STATUS) */}
        {tab === 'bot-monitor' && hasAdminPerm('tab_bot_monitor') && adminToken && (
          <BotMonitoringTab
            adminToken={adminToken}
            botsState={botsState}
            onStateChange={setBotsState}
            onFlash={flash}
          />
        )}

        {/* TAB: REAL-TIME BOT TELEMETRY STREAM */}
        {tab === 'bot-telemetry' && (hasAdminPerm('tab_bot_monitor') || hasAdminPerm('tab_market_bot') || hasAdminPerm('tab_minigame_bots')) && adminToken && (
          <BotTelemetryStreamTab
            adminToken={adminToken}
            botsState={botsState}
            onClearLogs={() => setBotsState(prev => (prev ? { ...prev, logs: [] } : prev))}
            onFlash={flash}
          />
        )}

        {/* TAB: DAILY GAME ANALYTICS */}
        {tab === 'analytics' && (hasAdminPerm('tab_dashboard') || hasAdminPerm('tab_settings')) && adminToken && (
          <AdminAnalyticsTab adminToken={adminToken} />
        )}

        {/* TAB: MARKETPLACE BOT (SEPARATED PRICING, CATEGORIES & COMMANDS) */}
        {tab === 'market-bot' && hasAdminPerm('tab_market_bot') && adminToken && (
          <MarketBotTab
            adminToken={adminToken}
            botsState={botsState}
            liveOffers={liveOffers}
            onStateChange={setBotsState}
            onFlash={flash}
          />
        )}

        {/* TAB: MINIGAMES 5 BOTS (SEPARATED ROOM BOTS & STAKE MATCHING) */}
        {tab === 'minigame-bots' && hasAdminPerm('tab_minigame_bots') && adminToken && (
          <MiniGameBotsTab
            adminToken={adminToken}
            botsState={botsState}
            onStateChange={setBotsState}
            onFlash={flash}
          />
        )}
      </div>

      {/* EDIT PLAYER FULL PROFILE MODAL (Mirrors Player ProfileModal) */}
      {editing && adminToken && (
        <AdminPlayerEditModal
          player={editing}
          adminToken={adminToken}
          canEditRankAndPerms={isMasterSession || isSuperStaffRank(staffRank)}
          onOpenRankPopup={() => {
            const target = editing;
            setEditing(null);
            openRankAccessPopup(target);
          }}
          onClose={() => setEditing(null)}
          onSaved={updatedUser => {
            flash(`Updated full profile for ${updatedUser.username}!`);
            loadAll(adminToken).catch(() => {});
          }}
        />
      )}

      {/* RANK & ADMIN ACCESS CONFIRMATION POPUP MODAL */}
      {rankPopup && (
        <div className="fixed inset-0 z-[60] bg-black/80 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4 animate-modal-backdrop-in">
          <form
            onSubmit={submitRankAccessPopup}
            className="w-full max-w-2xl max-h-[92dvh] overflow-y-auto game-scroll bg-slate-900 border-2 border-amber-400 rounded-2xl p-4 sm:p-5 space-y-4 shadow-2xl animate-modal-spring-in"
          >
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <Shield className="w-5 h-5 text-amber-400 shrink-0" />
                  <h3 className="font-display text-xl font-bold text-amber-300">
                    Rank &amp; Admin Access: {rankPopup.username}
                  </h3>
                  {typeof rankPopup.playerId === 'number' && (
                    <span className="px-2 py-0.5 rounded bg-sky-500/20 border border-sky-400/50 text-sky-200 font-num text-xs font-bold">
                      {formatPlayerId(rankPopup.playerId)}
                    </span>
                  )}
                </div>
                <div className="text-xs text-slate-300 mt-1 flex items-center gap-2 flex-wrap">
                  <span>Changing rank / permissions:</span>
                  <span className="px-2 py-0.5 rounded bg-slate-800 border border-slate-600 font-bold uppercase text-[11px]">
                    {rankPopup.previousRank}
                  </span>
                  <span className="text-amber-300 font-bold">→</span>
                  <span className="px-2 py-0.5 rounded bg-amber-500/20 border border-amber-400/60 font-bold uppercase text-[11px] text-amber-200">
                    {rankPopup.rank}
                  </span>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setRankPopup(null)}
                className="text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Target Rank Selector + Presets */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-end bg-slate-950/80 border border-white/10 rounded-xl p-3 text-xs">
              <div>
                <label className="text-slate-300 font-bold block mb-1">Target Rank</label>
                <select
                  value={rankPopup.rank}
                  onChange={e => {
                    const nextRank = e.target.value as UserRank;
                    setRankPopup(cur =>
                      cur
                        ? {
                            ...cur,
                            rank: nextRank,
                            adminPermissions: [...(DEFAULT_RANK_PERMISSION_PRESETS[nextRank] || [])],
                            error: '',
                          }
                        : null,
                    );
                  }}
                  className="w-full px-3 py-2 rounded-lg bg-slate-900 border border-amber-500/50 text-white font-bold"
                >
                  {ALL_USER_RANKS.map(r => (
                    <option key={r.value} value={r.value}>
                      {r.label}
                    </option>
                  ))}
                </select>
              </div>
              {rankPopup.rank !== 'owner' && (
                <div className="flex flex-wrap gap-1.5 sm:justify-end">
                  <button
                    type="button"
                    onClick={() =>
                      setRankPopup(cur =>
                        cur
                          ? {
                              ...cur,
                              adminPermissions: [...(DEFAULT_RANK_PERMISSION_PRESETS[cur.rank] || [])],
                            }
                          : null,
                      )
                    }
                    className="px-2.5 py-1.5 rounded-lg bg-sky-700 hover:bg-sky-600 font-bold cursor-pointer"
                  >
                    Preset ({rankPopup.rank})
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setRankPopup(cur => (cur ? { ...cur, adminPermissions: [...ALL_ADMIN_PERMISSION_KEYS] } : null))
                    }
                    className="px-2.5 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-600 font-bold cursor-pointer"
                  >
                    All Perms
                  </button>
                  <button
                    type="button"
                    onClick={() => setRankPopup(cur => (cur ? { ...cur, adminPermissions: [] } : null))}
                    className="px-2.5 py-1.5 rounded-lg bg-slate-700 hover:bg-slate-600 font-bold cursor-pointer"
                  >
                    Clear
                  </button>
                </div>
              )}
            </div>

            {rankPopup.rank === 'owner' ? (
              <div className="rounded-xl bg-amber-950/60 border border-amber-400/60 p-3 text-xs text-amber-200 font-bold">
                👑 OWNER rank grants full unrestricted access to every Admin Panel tab and all slash commands automatically.
              </div>
            ) : (
              <div className="space-y-3 text-xs">
                {/* 1. Admin Panel Tabs Access */}
                <div className="rounded-xl bg-slate-950/85 border border-amber-400/40 p-3 space-y-2">
                  <div className="text-[11px] font-display font-bold text-amber-300 uppercase tracking-wide">
                    1. Admin Panel Tabs Access (choose what {rankPopup.username} can open)
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 max-h-40 overflow-y-auto game-scroll pr-1">
                    {ADMIN_PANEL_TAB_PERMISSIONS.map(tp => {
                      const checked = rankPopup.adminPermissions.includes(tp.key);
                      return (
                        <label
                          key={tp.key}
                          className={`flex items-start gap-2 p-2 rounded-lg border cursor-pointer ${
                            checked
                              ? 'bg-amber-950/60 border-amber-400/60 text-white'
                              : 'bg-slate-900 border-white/10 text-slate-300'
                          }`}
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={e => {
                              setRankPopup(cur => {
                                if (!cur) return null;
                                const next = new Set(cur.adminPermissions);
                                if (e.target.checked) {
                                  next.add(tp.key);
                                  next.add('admin_panel');
                                } else {
                                  next.delete(tp.key);
                                  const hasAnyTab = ADMIN_PANEL_TAB_PERMISSIONS.some(t => next.has(t.key));
                                  if (!hasAnyTab) next.delete('admin_panel');
                                }
                                return { ...cur, adminPermissions: Array.from(next) };
                              });
                            }}
                            className="mt-0.5 accent-amber-400"
                          />
                          <div className="min-w-0">
                            <div className="font-bold text-[11px]">{tp.label}</div>
                            <div className="text-[10px] text-slate-400 truncate">{tp.desc}</div>
                          </div>
                        </label>
                      );
                    })}
                  </div>
                </div>

                {/* 2. Slash Commands & Moderation Powers */}
                <div className="rounded-xl bg-slate-950/85 border border-indigo-400/40 p-3 space-y-2">
                  <div className="text-[11px] font-display font-bold text-sky-300 uppercase tracking-wide">
                    2. Slash Commands &amp; Moderation Powers
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 max-h-44 overflow-y-auto game-scroll pr-1">
                    {ADMIN_COMMAND_PERMISSIONS.map(perm => {
                      const checked = rankPopup.adminPermissions.includes(perm.key);
                      return (
                        <label
                          key={perm.key}
                          className={`flex items-start gap-2 p-2 rounded-lg border cursor-pointer ${
                            checked
                              ? 'bg-indigo-950/70 border-indigo-400/60 text-white'
                              : 'bg-slate-900 border-white/10 text-slate-300'
                          }`}
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={e => {
                              setRankPopup(cur => {
                                if (!cur) return null;
                                const next = new Set(cur.adminPermissions);
                                if (e.target.checked) next.add(perm.key);
                                else next.delete(perm.key);
                                return { ...cur, adminPermissions: Array.from(next) };
                              });
                            }}
                            className="mt-0.5 accent-amber-400"
                          />
                          <div className="min-w-0">
                            <div className="font-bold text-[11px]">{perm.label}</div>
                            <div className="text-[10px] text-slate-400 font-mono truncate">{perm.command}</div>
                          </div>
                        </label>
                      );
                    })}
                  </div>
                </div>
              </div>
            )}

            {/* Master Admin Panel Password Verification */}
            <div className="rounded-xl bg-rose-950/35 border-2 border-rose-400/60 p-3.5 space-y-2">
              <div className="flex items-center gap-2 text-xs font-display font-bold text-rose-200">
                <Lock className="w-4 h-4 text-rose-400 shrink-0" />
                <span>Master Admin Panel Password Required to Confirm</span>
              </div>
              <p className="text-[11px] text-slate-300">
                Re-enter the Admin Panel login password to authorize this rank or access change.
              </p>
              <div className="relative">
                <KeyRound className="w-4 h-4 text-amber-300 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="password"
                  autoFocus
                  autoComplete="current-password"
                  value={rankPopup.passcode}
                  onChange={e => setRankPopup(cur => (cur ? { ...cur, passcode: e.target.value, error: '' } : null))}
                  placeholder="Enter Master Admin Panel password..."
                  className="w-full pl-9 pr-3 py-2 rounded-lg bg-slate-950 border border-rose-400/50 text-white text-sm focus:outline-none focus:border-amber-400"
                />
              </div>
              {rankPopup.error && (
                <div className="text-xs font-bold text-rose-300 bg-rose-950/70 border border-rose-500/50 rounded-lg px-2.5 py-1.5">
                  {rankPopup.error}
                </div>
              )}
            </div>

            <div className="flex gap-2 pt-1">
              <button
                type="submit"
                disabled={Boolean(rankPopup.busy)}
                className="flex-1 py-2.5 rounded-xl bg-gradient-to-r from-amber-500 to-emerald-600 hover:from-amber-400 hover:to-emerald-500 text-slate-950 font-display font-extrabold text-sm cursor-pointer disabled:opacity-50"
              >
                {rankPopup.busy ? 'Verifying & Saving...' : 'Confirm & Save Rank Access'}
              </button>
              <button
                type="button"
                onClick={() => setRankPopup(null)}
                disabled={Boolean(rankPopup.busy)}
                className="px-5 py-2.5 rounded-xl bg-slate-700 hover:bg-slate-600 font-bold text-sm cursor-pointer disabled:opacity-50"
              >
                Cancel
              </button>
            </div>
          </form>
        </div>
      )}

      {/* GRANT / REVOKE PLAYER ITEMS MODAL (VISUAL THUMBNAILS) */}
      {grantTarget && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4 animate-modal-backdrop-in">
          <div className="w-full max-w-2xl max-h-[92dvh] overflow-y-auto game-scroll bg-slate-900 border-2 border-purple-400 rounded-2xl p-4 sm:p-5 space-y-4 animate-modal-spring-in">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <SkinThumb skinId={grantTarget.skin} size={36} />
                <h3 className="font-display text-xl font-bold text-amber-300">
                  Manage Inventory: {grantTarget.username}
                </h3>
              </div>
              <button onClick={() => setGrantTarget(null)} className="cursor-pointer"><X className="w-5 h-5" /></button>
            </div>

            {/* Category Tabs */}
            <div className="flex flex-wrap gap-1.5 text-xs">
              {(
                [
                  { id: 'pack', label: 'Mystery Pack' },
                  { id: 'skin', label: 'Skins' },
                  { id: 'bg', label: 'Backgrounds' },
                  { id: 'dog', label: 'Dogs' },
                  { id: 'head', label: 'Headwear' },
                  { id: 'eyes', label: 'Eyes' },
                  { id: 'mouth', label: 'Mouth' },
                  { id: 'neck', label: 'Neck' },
                  { id: 'hands', label: 'Hands' },
                  { id: 'shoes', label: 'Shoes' },
                  { id: 'wings', label: 'Wings' },
                ] as const
              ).map(catOpt => (
                <button
                  key={catOpt.id}
                  type="button"
                  onClick={() => {
                    const nk = catOpt.id;
                    setGrantKind(nk);
                    if (nk === 'pack') setGrantItemId(getEffectiveMysteryPacks(false)[0]?.id || 'mystery_pack_normal');
                    else if (nk === 'skin') setGrantItemId(effectiveSkins[0]?.id || SKINS[0]?.id || 'ember');
                    else if (nk === 'bg') setGrantItemId(effectiveBgs[0]?.id || 'default');
                    else if (nk === 'dog') setGrantItemId(DOGS[1]?.id || DOGS[0]?.id || 'none');
                    else setGrantItemId(effectiveItems[nk as OutfitCategory]?.[0]?.id || '');
                  }}
                  className={`px-2.5 py-1.5 rounded-lg font-bold cursor-pointer ${
                    grantKind === catOpt.id
                      ? 'bg-purple-500 text-white'
                      : 'bg-slate-950 border border-slate-700 text-slate-300 hover:bg-slate-800'
                  }`}
                >
                  {catOpt.label}
                </button>
              ))}
            </div>

            {/* Visual Item Tile Grid */}
            <div className="grid grid-cols-3 sm:grid-cols-5 gap-2 max-h-56 overflow-y-auto game-scroll p-2 rounded-xl bg-slate-950/80 border border-slate-800">
              {grantOptions.map(o => {
                const selected = grantItemId === o.id;
                const meta = getRarityMeta(o.rarity);
                const ownedQty =
                  grantKind === 'pack'
                    ? grantTarget.itemCounts?.[`pack:${normalizeMysteryPackId(o.id)}`] ?? 0
                    : grantTarget.itemCounts?.[`${grantKind}:${o.id}`] ??
                      (grantKind === 'skin'
                        ? grantTarget.ownedSkins.filter(x => x === o.id).length
                        : grantKind === 'bg'
                          ? grantTarget.ownedBgs.filter(x => x === o.id).length
                          : grantKind === 'dog'
                            ? grantTarget.dog.owned.filter(x => x === o.id).length
                            : (grantTarget.ownedItems?.[grantKind as OutfitCategory] || []).filter(x => x === o.id).length);

                return (
                  <button
                    key={o.id}
                    type="button"
                    onClick={() => setGrantItemId(o.id)}
                    className={`relative flex flex-col items-center p-2 rounded-xl border-2 text-center cursor-pointer transition-all ${
                      selected
                        ? 'border-amber-300 bg-purple-600/35 ring-2 ring-amber-300'
                        : `${meta.borderClass} bg-slate-900/80 hover:bg-slate-800`
                    }`}
                  >
                    {ownedQty > 0 && (
                      <span className="absolute top-1 right-1 px-1.5 py-0.5 rounded bg-emerald-600 text-[9px] font-num font-bold text-white">
                        ×{ownedQty}
                      </span>
                    )}
                    {renderCatalogThumb(grantKind as TradeItemRef['kind'], o.id, 38)}
                    <span className="text-[11px] font-bold text-white truncate w-full mt-1.5">{o.name}</span>
                    <span className={`text-[9px] uppercase font-bold ${meta.textClass}`}>{meta.label}</span>
                  </button>
                );
              })}
            </div>

            <div className="flex gap-2">
              <button
                onClick={() => grantOrRevoke(grantTarget.username, grantKind, grantItemId, false)}
                disabled={!grantItemId}
                className="flex-1 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 font-bold text-sm cursor-pointer"
              >
                + Grant Selected
              </button>
              <button
                onClick={() => grantOrRevoke(grantTarget.username, grantKind, grantItemId, true)}
                disabled={!grantItemId}
                className="flex-1 py-2 rounded-xl bg-rose-700 hover:bg-rose-600 disabled:opacity-40 font-bold text-sm cursor-pointer"
              >
                − Revoke Selected
              </button>
            </div>

            {/* Visual Owned Inventory Summary (click any owned tile to select it) */}
            <div className="max-h-48 overflow-y-auto bg-slate-950 rounded-xl p-3 text-xs space-y-2.5 game-scroll border border-slate-800">
              <div>
                <div className="font-bold text-slate-400 mb-1">Owned Skins ({grantTarget.ownedSkins.length})</div>
                <div className="flex flex-wrap gap-1.5">
                  {Array.from(new Set(grantTarget.ownedSkins)).map(sid => {
                    const cnt = grantTarget.itemCounts?.[`skin:${sid}`] || grantTarget.ownedSkins.filter(x => x === sid).length;
                    return (
                      <button
                        key={sid}
                        type="button"
                        onClick={() => {
                          setGrantKind('skin');
                          setGrantItemId(sid);
                        }}
                        className="flex items-center gap-1.5 px-2 py-1 rounded-lg bg-slate-900 border border-white/15 hover:border-amber-300 cursor-pointer"
                      >
                        <SkinThumb skinId={sid} size={24} />
                        <span className="font-bold">{getEffectiveSkins().find(s => s.id === sid)?.name || sid}</span>
                        {cnt > 1 && <span className="font-num text-amber-300">×{cnt}</span>}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <div className="font-bold text-slate-400 mb-1">Owned Backgrounds ({grantTarget.ownedBgs.length})</div>
                <div className="flex flex-wrap gap-1.5">
                  {Array.from(new Set(grantTarget.ownedBgs)).map(bid => (
                    <button
                      key={bid}
                      type="button"
                      onClick={() => {
                        setGrantKind('bg');
                        setGrantItemId(bid);
                      }}
                      className="flex items-center gap-1.5 px-2 py-1 rounded-lg bg-slate-900 border border-white/15 hover:border-amber-300 cursor-pointer"
                    >
                      {renderCatalogThumb('bg', bid, 22)}
                      <span className="font-bold">{effectiveBgs.find(b => b.id === bid)?.name || bid}</span>
                    </button>
                  ))}
                </div>
              </div>

              {OUTFIT_CATEGORIES.some(cat => (grantTarget.ownedItems?.[cat] || []).length > 0) && (
                <div>
                  <div className="font-bold text-slate-400 mb-1">Owned Accessories</div>
                  <div className="flex flex-wrap gap-1.5">
                    {OUTFIT_CATEGORIES.flatMap(cat =>
                      Array.from(new Set(grantTarget.ownedItems?.[cat] || [])).map(iid => {
                        const cnt =
                          grantTarget.itemCounts?.[`${cat}:${iid}`] ||
                          (grantTarget.ownedItems?.[cat] || []).filter(x => x === iid).length;
                        return (
                          <button
                            key={`${cat}:${iid}`}
                            type="button"
                            onClick={() => {
                              setGrantKind(cat);
                              setGrantItemId(iid);
                            }}
                            className="flex items-center gap-1.5 px-2 py-1 rounded-lg bg-slate-900 border border-white/15 hover:border-amber-300 cursor-pointer"
                          >
                            <ItemThumb category={cat} itemId={iid} size={22} />
                            <span className="font-bold">
                              {effectiveItems[cat]?.find(i => i.id === iid)?.name || iid}
                            </span>
                            {cnt > 1 && <span className="font-num text-amber-300">×{cnt}</span>}
                          </button>
                        );
                      }),
                    )}
                  </div>
                </div>
              )}

              <div>
                <div className="font-bold text-slate-400 mb-1">Owned Dogs ({grantTarget.dog.owned.length})</div>
                {grantTarget.dog.owned.length === 0 ? (
                  <span className="text-slate-500">None</span>
                ) : (
                  <div className="flex flex-wrap gap-1.5">
                    {Array.from(new Set(grantTarget.dog.owned)).map(did => (
                      <button
                        key={did}
                        type="button"
                        onClick={() => {
                          setGrantKind('dog');
                          setGrantItemId(did);
                        }}
                        className="flex items-center gap-1.5 px-2 py-1 rounded-lg bg-slate-900 border border-white/15 hover:border-amber-300 cursor-pointer"
                      >
                        {renderCatalogThumb('dog', did, 22)}
                        <span className="font-bold">{DOGS.find(d => d.id === did)?.name || did}</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <div>
                <div className="font-bold text-slate-400 mb-1">Mystery Packs ({grantTarget.packs || 0})</div>
                <div className="flex flex-wrap gap-1.5">
                  {getEffectiveMysteryPacks(false).map(pDef => {
                    const pQty = grantTarget.itemCounts?.[`pack:${pDef.id}`] || 0;
                    if (pQty <= 0) return null;
                    return (
                      <button
                        key={pDef.id}
                        type="button"
                        onClick={() => {
                          setGrantKind('pack');
                          setGrantItemId(pDef.id);
                        }}
                        className="inline-flex items-center gap-1.5 px-2 py-1 rounded-lg bg-slate-900 border border-amber-400/40 hover:border-amber-300 cursor-pointer"
                      >
                        {renderCatalogThumb('pack', pDef.id, 22)}
                        <span className="font-bold text-amber-300">{pDef.name}</span>
                        <span className="font-num text-white">×{pQty}</span>
                      </button>
                    );
                  })}
                  {(grantTarget.packs || 0) === 0 && <span className="text-slate-500">None</span>}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* EDIT ECONOMY ITEM PRICE MODAL */}
      {priceEdit && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4 animate-modal-backdrop-in">
          <div className="w-full max-w-sm max-h-[92dvh] overflow-y-auto bg-slate-900 border-2 border-amber-400 rounded-2xl p-4 sm:p-5 space-y-3 animate-modal-spring-in">
            <h3 className="font-display text-lg font-bold text-amber-300">Edit Price: {priceEdit.name}</h3>
            <div>
              <label className="block text-xs text-slate-400 mb-1">Price</label>
              <input
                type="number"
                min={0}
                value={priceEdit.price}
                onChange={e => setPriceEdit({ ...priceEdit, price: Number(e.target.value) })}
                className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-700 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-400 mb-1">Shop Currency</label>
              <select
                value={priceEdit.currency}
                onChange={e => setPriceEdit({ ...priceEdit, currency: e.target.value === 'blue' ? 'blue' : 'gold' })}
                className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-700 text-sm"
              >
                <option value="gold">Gold Coins (Coins Shop)</option>
                <option value="blue">Blue Coins (TC)</option>
              </select>
            </div>
            <div className="flex gap-2 pt-1">
              <button onClick={saveItemPrice} className="flex-1 py-2 rounded-xl bg-emerald-600 font-bold text-sm cursor-pointer">
                Save Price
              </button>
              <button onClick={() => setPriceEdit(null)} className="flex-1 py-2 rounded-xl bg-slate-700 font-bold text-sm cursor-pointer">
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ADMIN LIVE OFFER SPECTATE & PRIVATE OFFER CHAT MODAL */}
      {spectateOffer && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4 animate-modal-backdrop-in">
          <div className="w-full max-w-2xl max-h-[92dvh] overflow-y-auto game-scroll rounded-2xl bg-slate-900 border-2 border-purple-400 p-4 text-white shadow-2xl space-y-3 animate-modal-spring-in">
            <div className="flex items-center justify-between border-b border-slate-700 pb-2">
              <div className="font-display text-lg font-bold text-purple-300 flex items-center gap-2">
                <Eye className="w-5 h-5" />
                <span>
                  Spectating: {spectateOffer.makerUsername} vs {spectateOffer.buyerUsername || 'Open'}
                </span>
              </div>
              <button
                onClick={() => {
                  adminSocketRef.current?.emit('admin:leave_spectate', { offerId: spectateOffer.offerId });
                  setSpectateOffer(null);
                }}
                className="p-1 rounded-lg bg-slate-800 hover:bg-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-3 text-xs">
              <div className="bg-slate-950/70 rounded-xl p-3 border border-slate-800">
                <div className="font-bold text-amber-300 mb-1">Maker ({spectateOffer.makerUsername})</div>
                <div>Item: {spectateOffer.makerItem.name}</div>
                <div className="font-num text-slate-300">
                  +{spectateOffer.makerGold}🪙 · +{spectateOffer.makerBlue}💎
                </div>
              </div>
              <div className="bg-slate-950/70 rounded-xl p-3 border border-slate-800">
                <div className="font-bold text-sky-300 mb-1">
                  Buyer ({spectateOffer.buyerUsername || 'None'}) {spectateOffer.buyerLocked ? '🔒 LOCKED' : ''}
                </div>
                <div>Items: {spectateOffer.buyerItems.map(i => i.name).join(', ') || 'None'}</div>
                <div className="font-num text-slate-300">
                  +{spectateOffer.buyerGold}🪙 · +{spectateOffer.buyerBlue}💎
                </div>
              </div>
            </div>

            <div className="h-52 overflow-y-auto game-scroll bg-slate-950 rounded-xl p-3 border border-slate-800 space-y-1.5 text-xs">
              {(spectateOffer.chat || []).map(cm => (
                <div
                  key={cm.id}
                  className={`rounded-lg px-2.5 py-1.5 ${
                    cm.isSystem
                      ? 'bg-amber-500/15 text-amber-200 font-bold'
                      : cm.isAdmin
                        ? 'bg-purple-600/30 border border-purple-400 text-purple-100 font-bold'
                        : 'bg-slate-800 text-slate-100'
                  }`}
                >
                  {!cm.isSystem && (
                    <span className="font-bold mr-1 text-sky-300">
                      {cm.isAdmin ? `[ADMIN] ${cm.username}:` : `${cm.username}:`}
                    </span>
                  )}
                  <span>{cm.text}</span>
                </div>
              ))}
            </div>

            <form
              onSubmit={e => {
                e.preventDefault();
                const clean = spectateChatInput.trim();
                if (!clean || !adminSocketRef.current) return;
                adminSocketRef.current.emit('admin:offer_chat', {
                  offerId: spectateOffer.offerId,
                  text: clean,
                });
                setSpectateChatInput('');
              }}
              className="flex gap-2"
            >
              <input
                type="text"
                value={spectateChatInput}
                onChange={e => setSpectateChatInput(e.target.value)}
                maxLength={180}
                placeholder="Write a message directly into this deal's private chat as [ADMIN]..."
                className="flex-1 px-3 py-2 rounded-xl bg-slate-950 border border-purple-500/50 text-xs text-white"
              />
              <button
                type="submit"
                className="px-4 py-2 rounded-xl bg-purple-600 hover:bg-purple-500 font-bold text-xs flex items-center gap-1 cursor-pointer"
              >
                <Send className="w-3.5 h-3.5" /> Send
              </button>
            </form>
          </div>
        </div>
      )}

      {/* ADMIN WHAT'S NEW CHANGELOG MODAL */}
      {whatsNewOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-md flex items-center justify-center p-3 sm:p-5 animate-modal-backdrop-in">
          <div className="w-full max-w-2xl max-h-[88dvh] overflow-y-auto game-scroll rounded-3xl bg-slate-900/95 border border-sky-400/40 p-5 text-white shadow-2xl space-y-4 animate-modal-spring-in">
            <div className="flex items-center justify-between gap-2 pb-3 border-b border-white/10">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-sky-400 to-indigo-600 flex items-center justify-center">
                  <Sparkles className="w-5 h-5 text-white" />
                </div>
                <div>
                  <h2 className="font-display text-xl font-bold leading-tight">Admin Release Notes (What&apos;s New)</h2>
                  <p className="text-[11px] text-sky-300 font-semibold">Recent Updates &amp; Latest Arena / Security Changelog</p>
                </div>
              </div>
              <button
                onClick={() => setWhatsNewOpen(false)}
                className="w-8 h-8 rounded-full bg-slate-800 hover:bg-slate-700 border border-white/15 flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-3 text-xs sm:text-sm">
              <div className="rounded-2xl bg-gradient-to-br from-indigo-950/80 to-slate-800/80 border border-amber-400/35 p-3.5 space-y-1.5">
                <div className="font-display font-bold text-amber-300">🚀 Latest Update (Current Build)</div>
                <ul className="list-disc pl-5 space-y-1 text-slate-200 text-xs leading-relaxed">
                  <li>
                    <strong>Real Three.js 3D Open World Rooms:</strong> Market Rooms, Bank Vault, and Casino Lobbies upgraded to an interactive 3D spatial arena with third-person behind-character camera, WASD/Arrows + on-screen Virtual Joystick, articulated 3D players &amp; pets, and 3D Lucky Wheel, Rare Slots, CoinFlip, Roulette, Dice, Upgrader, and Ball Race stations.
                  </li>
                  <li>
                    <strong>Player Profile &amp; Security Panel:</strong> Dedicated Profile screen with Avatar Frames, Favorite Pet, Bio editor, full read-only account overview, and Change Password flow requiring the current password.
                  </li>
                  <li>
                    <strong>Last 10 Logins History:</strong> Each player&apos;s last 10 logins (timestamp, IP, client agent) are tracked and inspectable in Admin Player Logs.
                  </li>
                  <li>
                    <strong>Admin Actor Audit Logs &amp; 10-Min Idle Session:</strong> Audit Log entries attribute the real signed-in admin (e.g. <code>admin kokich logged in / logged out / credited ...</code>), and Admin Panel stays unlocked across menu switches until Sign Out or 10 minutes of inactivity.
                  </li>
                  <li>
                    <strong>Engine &amp; Socket Fixes:</strong> Fixed Open World loop resets when sitting, cold-start Supabase socket auth, stale socket locks, and Mini-Game wager draft overwrites during opponent updates.
                  </li>
                </ul>
              </div>

              <div className="rounded-2xl bg-slate-800/75 border border-white/10 p-3.5 space-y-1.5">
                <div className="font-display font-bold text-sky-300">🛠️ Previous Update Highlights</div>
                <ul className="list-disc pl-5 space-y-1 text-slate-300 text-xs leading-relaxed">
                  <li>
                    <strong>World Rooms &amp; RPS Fixes:</strong> Fixed Multiplayer room selection clicks and Rock-Paper-Scissors choice feedback.
                  </li>
                  <li>
                    <strong>Quick Guest Toggle &amp; Economy Cleanup:</strong> Added Admin toggle for Quick Guest login on Auth Screen and removed unnecessary Economy Items bloat.
                  </li>
                  <li>
                    <strong>Visual Item/Skin Thumbnails &amp; Zoom+Pan Fixer:</strong> Added real thumbnails across all item pickers and Zoom + Pan sprite offset editor in Items &amp; Skins.
                  </li>
                  <li>
                    <strong>Compact Registrations, IP Bans &amp; Detailed Match Logs:</strong> Click-to-inspect registrations, IP Ban management, per-player Trade/Mini-Game co-play history, and full Race &amp; Mini-Game logs.
                  </li>
                  <li>
                    <strong>Bots Studio, 6-Tier Rarity Borders &amp; Runner Upgrades:</strong> Marketplace &amp; Mini-Game bots with Profit Charts + Maintenance switch, Supabase-only Admin password, L/R steering, crouch/slide, and x2/x3 jump combos.
                  </li>
                </ul>
              </div>
            </div>

            <button
              onClick={() => setWhatsNewOpen(false)}
              className="arcade-btn w-full py-2.5 rounded-2xl bg-gradient-to-b from-sky-400 to-blue-600 font-display text-sm font-bold text-white shadow-lg cursor-pointer"
            >
              Close Release Notes
            </button>
          </div>
        </div>
      )}

      {/* RECENT REGISTRATION DETAIL & IP BAN MODAL */}
      {inspectRecentPlayer && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4 animate-modal-backdrop-in">
          <div className="w-full max-w-md max-h-[90dvh] overflow-y-auto game-scroll rounded-2xl bg-slate-900 border-2 border-amber-400 p-5 text-white shadow-2xl space-y-3.5 text-xs animate-modal-spring-in">
            <div className="flex items-center justify-between border-b border-white/10 pb-2.5">
              <div>
                <h3 className="font-display text-xl font-bold text-amber-300 flex items-center gap-2 flex-wrap">
                  <span>{inspectRecentPlayer.username}</span>
                  {inspectRecentPlayer.playerId ? (
                    <span className="text-[11px] font-num px-1.5 py-0.5 rounded bg-sky-500/20 text-sky-200">
                      #{inspectRecentPlayer.playerId}
                    </span>
                  ) : null}
                  <StaffRankBadge rank={inspectRecentPlayer.rank as UserRank} />
                </h3>
                {inspectRecentPlayer.email && <div className="text-white/70">{inspectRecentPlayer.email}</div>}
              </div>
              <button onClick={() => setInspectRecentPlayer(null)} className="cursor-pointer p-1 rounded-lg bg-slate-800">
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2 bg-slate-950/80 rounded-xl p-3 border border-white/10">
              <div>
                <div className="text-white/55">Registered</div>
                <div className="font-bold">{new Date(inspectRecentPlayer.created).toLocaleString()}</div>
              </div>
              <div>
                <div className="text-white/55">Last Login</div>
                <div className="font-bold">
                  {inspectRecentPlayer.lastLogin ? new Date(inspectRecentPlayer.lastLogin).toLocaleString() : '—'}
                </div>
              </div>
              <div>
                <div className="text-white/55">Registered IP</div>
                <div className="font-mono font-bold text-sky-300">{inspectRecentPlayer.registeredIp || 'unknown'}</div>
              </div>
              <div>
                <div className="text-white/55">Last IP</div>
                <div className="font-mono font-bold text-emerald-300">{inspectRecentPlayer.lastIp || 'unknown'}</div>
              </div>
              <div>
                <div className="text-white/55">Balance</div>
                <div className="font-num font-bold text-amber-300">
                  🪙 {inspectRecentPlayer.gold} · 💎 {inspectRecentPlayer.blue ?? 0}
                </div>
              </div>
              <div>
                <div className="text-white/55">Progress</div>
                <div className="font-num font-bold">
                  Best: {inspectRecentPlayer.best ?? 0}m · Lv.{inspectRecentPlayer.level ?? 1}
                </div>
              </div>
            </div>

            <div className="bg-slate-950/75 rounded-xl p-3 border border-white/10 space-y-1.5">
              <div className="font-bold text-sky-300 flex items-center justify-between">
                <span>Last 10 Logins</span>
                <span className="text-[10px] text-white/55 font-num">
                  {(inspectRecentPlayer.loginHistory || []).length} recorded
                </span>
              </div>
              {(!inspectRecentPlayer.loginHistory || inspectRecentPlayer.loginHistory.length === 0) ? (
                <div className="text-white/55">No login timestamps recorded yet.</div>
              ) : (
                <div className="max-h-36 overflow-y-auto game-scroll space-y-1 pr-1">
                  {inspectRecentPlayer.loginHistory.slice(0, 10).map((entry, idx) => (
                    <div key={`${entry.ts}-${idx}`} className="flex items-center justify-between gap-2 bg-slate-900/90 px-2 py-1 rounded border border-white/5 text-[11px]">
                      <span className="font-num text-white/90">{new Date(entry.ts).toLocaleString()}</span>
                      <span className="font-mono text-emerald-300 truncate">{entry.ip || 'unknown IP'}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => {
                  const targetName = inspectRecentPlayer.username;
                  setInspectRecentPlayer(null);
                  openPlayerActivity(targetName);
                }}
                className="flex-1 py-2 px-3 rounded-xl bg-indigo-600 hover:bg-indigo-500 font-bold flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <History className="w-3.5 h-3.5" /> View Full Logs
              </button>
              <button
                type="button"
                onClick={() => toggleBan(inspectRecentPlayer.username)}
                className="py-2 px-3 rounded-xl bg-rose-600 hover:bg-rose-500 font-bold cursor-pointer"
              >
                {inspectRecentPlayer.banned ? 'Unban Acc' : 'Ban Acc'}
              </button>
              {(() => {
                const ip = inspectRecentPlayer.lastIp || inspectRecentPlayer.registeredIp || '';
                const isBanned = Boolean(ip && bannedIpSet.has(ip));
                return isBanned ? (
                  <button
                    type="button"
                    onClick={() => ipUnban(ip)}
                    className="py-2 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 font-bold cursor-pointer"
                  >
                    Unban IP
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() =>
                      ipBanPlayer({
                        ip: ip || undefined,
                        username: inspectRecentPlayer.username,
                        reason: `IP Banned (${inspectRecentPlayer.username})`,
                      })
                    }
                    className="py-2 px-3 rounded-xl bg-rose-900 hover:bg-rose-800 border border-rose-400/50 font-bold flex items-center gap-1 cursor-pointer"
                  >
                    <ShieldAlert className="w-3.5 h-3.5" /> IP Ban
                  </button>
                );
              })()}
            </div>
          </div>
        </div>
      )}

      {/* PER-PLAYER TRADES, MINI-GAMES & PARTNER CO-PLAY INSPECTOR MODAL */}
      {playerActivity && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4 animate-modal-backdrop-in">
          <div className="w-full max-w-4xl max-h-[92dvh] overflow-y-auto game-scroll rounded-2xl bg-slate-900 border-2 border-indigo-400 p-4 sm:p-5 text-white shadow-2xl space-y-4 text-xs animate-modal-spring-in">
            <div className="flex items-center justify-between border-b border-white/10 pb-3">
              <div className="flex items-center gap-3">
                {playerActivity.data && <SkinThumb skinId={playerActivity.data.player.skin} size={44} />}
                <div>
                  <h3 className="font-display text-xl font-bold text-amber-300">
                    Activity &amp; Partners: {playerActivity.username}
                  </h3>
                  {playerActivity.data && (
                    <div className="text-white/75 flex flex-wrap gap-2">
                      <span>{playerActivity.data.player.email}</span>
                      <span>· Reg IP: <code className="text-sky-300">{playerActivity.data.player.registeredIp || 'unknown'}</code></span>
                      <span>· Last IP: <code className="text-emerald-300">{playerActivity.data.player.lastIp || 'unknown'}</code></span>
                    </div>
                  )}
                </div>
              </div>
              <div className="flex items-center gap-2">
                {playerActivity.data && (() => {
                  const pIp = playerActivity.data.player.lastIp || playerActivity.data.player.registeredIp || '';
                  const isBanned = Boolean(pIp && bannedIpSet.has(pIp));
                  return isBanned ? (
                    <button
                      type="button"
                      onClick={() => ipUnban(pIp)}
                      className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 font-bold cursor-pointer"
                    >
                      Unban IP ({pIp})
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() =>
                        ipBanPlayer({
                          ip: pIp || undefined,
                          username: playerActivity.username,
                          reason: `Admin activity review (${playerActivity.username})`,
                        })
                      }
                      className="px-3 py-1.5 rounded-lg bg-rose-700 hover:bg-rose-600 font-bold flex items-center gap-1 cursor-pointer"
                    >
                      <ShieldAlert className="w-3.5 h-3.5" /> IP Ban
                    </button>
                  );
                })()}
                <button
                  type="button"
                  onClick={() => setPlayerActivity(null)}
                  className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {playerActivity.loading && (
              <div className="py-10 text-center text-sky-300 font-bold">Loading player trade &amp; match history...</div>
            )}
            {playerActivity.error && (
              <div className="p-3 rounded-xl bg-rose-950/70 border border-rose-400 text-rose-200 font-bold">
                {playerActivity.error}
              </div>
            )}

            {playerActivity.data && (
              <>
                {/* Last 10 Logins History */}
                <div className="bg-slate-950/70 border border-white/15 rounded-xl p-3 space-y-2">
                  <div className="font-display text-sm font-bold text-sky-300 flex items-center justify-between">
                    <span>Last 10 Logins ({(playerActivity.data.player.loginHistory || []).length})</span>
                    <span className="text-[11px] font-normal text-white/60">Newest first</span>
                  </div>
                  {(!playerActivity.data.player.loginHistory || playerActivity.data.player.loginHistory.length === 0) ? (
                    <p className="text-white/60">No login history recorded yet for this account.</p>
                  ) : (
                    <div className="overflow-x-auto max-h-44 overflow-y-auto game-scroll">
                      <table className="w-full text-left border-collapse">
                        <thead>
                          <tr className="border-b border-white/10 text-white/60 text-[11px]">
                            <th className="py-1 pr-3">#</th>
                            <th className="py-1 pr-3">Date &amp; Time</th>
                            <th className="py-1 pr-3">IP Address</th>
                            <th className="py-1">Client</th>
                          </tr>
                        </thead>
                        <tbody>
                          {playerActivity.data.player.loginHistory.slice(0, 10).map((entry, idx) => (
                            <tr key={`${entry.ts}-${idx}`} className="border-b border-white/5">
                              <td className="py-1 pr-3 font-num text-white/55">{idx + 1}</td>
                              <td className="py-1 pr-3 font-num text-white">{new Date(entry.ts).toLocaleString()}</td>
                              <td className="py-1 pr-3 font-mono text-emerald-300">{entry.ip || 'unknown'}</td>
                              <td className="py-1 text-white/70 truncate max-w-[260px]" title={entry.userAgent || ''}>
                                {entry.userAgent || '—'}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>

                {/* Trade Partners & Mini-Game Co-Play Summary */}
                <div className="bg-slate-950/70 border border-white/15 rounded-xl p-3 space-y-2">
                  <div className="font-display text-sm font-bold text-amber-300">
                    Trade Partners &amp; Mini-Game Co-Play Overlap ({playerActivity.data.partnerSummaries.length})
                  </div>
                  {playerActivity.data.partnerSummaries.length === 0 ? (
                    <p className="text-white/60">No completed trades with any partner yet.</p>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full text-left border-collapse">
                        <thead>
                          <tr className="border-b border-white/10 text-white/60 text-[11px]">
                            <th className="py-1.5 pr-3">Partner</th>
                            <th className="py-1.5 pr-3">Trades</th>
                            <th className="py-1.5 pr-3">Gave</th>
                            <th className="py-1.5 pr-3">Received</th>
                            <th className="py-1.5">Played Mini-Games / Races Together?</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-white/10">
                          {playerActivity.data.partnerSummaries.map(ps => (
                            <tr key={ps.partnerUsername}>
                              <td className="py-2 pr-3 font-bold text-sky-300">{ps.partnerUsername}</td>
                              <td className="py-2 pr-3 font-num">
                                <strong>{ps.tradeCount}</strong>{' '}
                                <span className="text-[10px] text-white/55">({ps.sources.join(', ')})</span>
                              </td>
                              <td className="py-2 pr-3 font-num text-rose-200">
                                {ps.gaveItemsCount}📦 · {ps.gaveGold}🪙 · {ps.gaveBlue}💎
                              </td>
                              <td className="py-2 pr-3 font-num text-emerald-200">
                                {ps.receivedItemsCount}📦 · {ps.receivedGold}🪙 · {ps.receivedBlue}💎
                              </td>
                              <td className="py-2">
                                {ps.coPlayedGamesCount > 0 ? (
                                  <span className="px-2 py-0.5 rounded bg-emerald-600/30 border border-emerald-400/50 text-emerald-200 font-bold">
                                    Yes ({ps.coPlayedGamesCount}×: {ps.coPlayedGameTypes.join(', ')})
                                  </span>
                                ) : (
                                  <span className="px-2 py-0.5 rounded bg-slate-800 text-slate-400">No</span>
                                )}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>

                {/* Detailed Trades & Mini-Games Columns */}
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
                  <div className="bg-slate-950/70 border border-white/15 rounded-xl p-3 space-y-2">
                    <div className="font-display text-sm font-bold text-sky-300">
                      Trade History ({playerActivity.data.trades.length})
                    </div>
                    {playerActivity.data.trades.length === 0 ? (
                      <p className="text-white/60">No trades recorded.</p>
                    ) : (
                      <div className="max-h-72 overflow-y-auto game-scroll space-y-2 pr-1">
                        {playerActivity.data.trades.map(tr => (
                          <div key={tr.id} className="rounded-lg bg-black/40 border border-white/10 p-2.5 space-y-1.5">
                            <div className="flex items-center justify-between text-amber-300 font-bold">
                              <span>
                                [{tr.source.toUpperCase()}] {tr.sellerUsername} ↔ {tr.buyerUsername}
                              </span>
                              <span className="text-[10px] text-white/55 font-num">
                                {new Date(tr.ts).toLocaleString()}
                              </span>
                            </div>
                            <div className="text-[11px] text-white/85 flex flex-wrap gap-1.5 items-center">
                              <span className="text-sky-300 font-bold">{tr.sellerUsername}:</span>
                              {tr.sellerGaveItems.map((it, idx) => (
                                <span
                                  key={`${it.kind}-${it.id}-${idx}`}
                                  className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-slate-900 border border-white/15"
                                >
                                  {renderCatalogThumb(it.kind, it.id, 18)}
                                  <span>{it.name}</span>
                                </span>
                              ))}
                              {tr.sellerGaveGold > 0 && <span className="font-num">+{tr.sellerGaveGold}🪙</span>}
                              {tr.sellerGaveBlue > 0 && <span className="font-num">+{tr.sellerGaveBlue}💎</span>}
                            </div>
                            <div className="text-[11px] text-white/85 flex flex-wrap gap-1.5 items-center">
                              <span className="text-emerald-300 font-bold">{tr.buyerUsername}:</span>
                              {tr.buyerGaveItems.map((it, idx) => (
                                <span
                                  key={`${it.kind}-${it.id}-${idx}`}
                                  className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-slate-900 border border-white/15"
                                >
                                  {renderCatalogThumb(it.kind, it.id, 18)}
                                  <span>{it.name}</span>
                                </span>
                              ))}
                              {tr.buyerGaveGold > 0 && <span className="font-num">+{tr.buyerGaveGold}🪙</span>}
                              {tr.buyerGaveBlue > 0 && <span className="font-num">+{tr.buyerGaveBlue}💎</span>}
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="bg-slate-950/70 border border-white/15 rounded-xl p-3 space-y-2">
                    <div className="font-display text-sm font-bold text-emerald-300">
                      Mini-Games &amp; Races ({playerActivity.data.games.length})
                    </div>
                    {playerActivity.data.games.length === 0 ? (
                      <p className="text-white/60">No races or mini-game matches recorded.</p>
                    ) : (
                      <div className="max-h-72 overflow-y-auto game-scroll space-y-2 pr-1">
                        {playerActivity.data.games.map(gl => {
                          const won = gl.winnerUsername?.toLowerCase() === playerActivity.username.toLowerCase();
                          return (
                            <div key={gl.id} className="rounded-lg bg-black/40 border border-white/10 p-2.5 space-y-1">
                              <div className="flex items-center justify-between gap-2">
                                <span className="font-bold text-amber-300">
                                  <span className="uppercase text-sky-300 mr-1.5">[{gl.gameType}]</span>
                                  {gl.roomOrTable}
                                </span>
                                <span
                                  className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${
                                    won
                                      ? 'bg-emerald-600/35 text-emerald-200'
                                      : gl.winnerUsername
                                        ? 'bg-rose-600/30 text-rose-200'
                                        : 'bg-slate-700 text-slate-200'
                                  }`}
                                >
                                  {won ? 'WON' : gl.winnerUsername ? `LOST (🏆 ${gl.winnerUsername})` : 'DRAW'}
                                </span>
                              </div>
                              <div className="text-[11px] text-white/85">{gl.summary}</div>
                              <div className="text-[10px] text-white/60 flex flex-wrap justify-between gap-1">
                                <span>Players: {(gl.players || []).join(', ')}</span>
                                <span className="font-num">{new Date(gl.ts).toLocaleString()}</span>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
