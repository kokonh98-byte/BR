export type OutfitCategory =
  | 'head'
  | 'eyes'
  | 'mouth'
  | 'neck'
  | 'hands'
  | 'shoes'
  | 'wings';

export type CanonicalRarity = 'normal' | 'premium' | 'rare' | 'event' | 'ultra' | 'cash';

export type Rarity = CanonicalRarity | 'starter' | 'common' | 'epic' | 'legendary';

export type PowerUpKey = 'rocket' | 'speed' | 'shield' | 'dash' | 'magnet' | 'doubleCoins';

export interface EquippedOutfit {
  head: string;
  eyes: string;
  mouth: string;
  neck: string;
  hands: string;
  shoes: string;
  wings: string;
}

export interface OwnedItems {
  head: string[];
  eyes: string[];
  mouth: string[];
  neck: string[];
  hands: string[];
  shoes: string[];
  wings: string[];
}

export interface DogState {
  owned: string[];
  equipped: string;
  name: string;
  level: number;
}

export interface PowerUpCounts {
  rocket: number;
  speed: number;
  shield: number;
  dash: number;
  magnet: number;
  doubleCoins: number;
}

export type DailyQuestMetric =
  | 'mpWins'
  | 'runs'
  | 'coins'
  | 'trades'
  | 'customClears'
  | 'boxjumps'
  | 'distance'
  | 'marketplaceMinutes'
  | 'powerups'
  | 'challenges';

export interface DailyQuestItem {
  id: string;
  title: string;
  metric: DailyQuestMetric;
  target: number;
  progress: number;
  rewardGold: number;
  rewardBlue: number;
  rewardXp: number;
  claimed: boolean;
}

export interface DailyQuestsState {
  dateKey: string;
  quests: DailyQuestItem[];
  bonusClaimed?: boolean;
}

export interface WeeklyPlayerStats {
  weekKey: string;
  wins: number;
  earnings: number;
  bestLevelTimeMs: number | null;
  playtimeMinutes?: number;
}

export type AvatarFrameId = 'classic' | 'gold' | 'emerald' | 'crimson' | 'cyber' | 'royal' | (string & {});

export interface CustomAvatarFrameDef {
  id: string;
  name: string;
  desc?: string;
  price: number;
  currency: 'gold' | 'blue';
  rarity?: Rarity;
  borderColor?: string;
  glowColor?: string;
  badgeColor?: string;
  badgeText?: string;
  imageUrl?: string;
  ringClass?: string;
  badgeClass?: string;
  notForSale?: boolean;
}

export interface LoginHistoryEntry {
  ts: number;
  ip?: string;
  userAgent?: string;
}

export type StaffRank = 'helper' | 'moderator' | 'co-admin' | 'admin' | 'developer' | 'owner';
export type UserRank = 'player' | 'donator' | 'vip' | 'vip+' | StaffRank;

export const ALL_USER_RANKS: Array<{ value: UserRank; label: string; isStaff: boolean }> = [
  { value: 'owner', label: 'Owner', isStaff: true },
  { value: 'developer', label: 'Developer', isStaff: true },
  { value: 'admin', label: 'Admin', isStaff: true },
  { value: 'co-admin', label: 'Co-Admin', isStaff: true },
  { value: 'moderator', label: 'Moderator', isStaff: true },
  { value: 'helper', label: 'Helper', isStaff: true },
  { value: 'donator', label: 'Donator', isStaff: false },
  { value: 'vip+', label: 'VIP+', isStaff: false },
  { value: 'vip', label: 'VIP', isStaff: false },
  { value: 'player', label: 'Player', isStaff: false },
];

export const RANK_POWER: Record<UserRank, number> = {
  owner: 100,
  developer: 80,
  admin: 60,
  'co-admin': 50,
  moderator: 40,
  helper: 30,
  donator: 20,
  'vip+': 15,
  vip: 10,
  player: 0,
};

export function getRankPower(rank?: string | null): number {
  const key = String(rank || 'player').toLowerCase() as UserRank;
  return RANK_POWER[key] ?? 0;
}

export type AdminTabPermission =
  | 'tab_dashboard'
  | 'tab_players'
  | 'tab_items'
  | 'tab_trades'
  | 'tab_crews'
  | 'tab_bidding'
  | 'tab_levels'
  | 'tab_world'
  | 'tab_bot_monitor'
  | 'tab_market_bot'
  | 'tab_minigame_bots'
  | 'tab_settings';

export type AdminCommandPermission =
  | AdminTabPermission
  | 'clear'
  | 'alert'
  | 'kick'
  | 'mute'
  | 'ban'
  | 'give'
  | 'remove'
  | 'rewipe'
  | 'addcoins'
  | 'removecoins'
  | 'adddiamonds'
  | 'removediamonds'
  | 'play'
  | 'gc'
  | 'trust'
  | 'scam'
  | 'admin_panel';

export const ADMIN_PANEL_TAB_PERMISSIONS: Array<{
  key: AdminTabPermission;
  tabId: string;
  label: string;
  desc: string;
}> = [
  { key: 'tab_dashboard', tabId: 'dashboard', label: '🏠 Dashboard', desc: 'Stats, Recent Registrations & Reports' },
  { key: 'tab_players', tabId: 'players', label: '👥 Players', desc: 'Search players, view IPs, edit & moderate' },
  { key: 'tab_items', tabId: 'items', label: '🎨 Items, Skins & Offsets', desc: 'Create items/skins, sprites & offsets' },
  { key: 'tab_trades', tabId: 'trades', label: '🏪 Marketplace', desc: 'Spectate offers, trade logs & match logs' },
  { key: 'tab_crews', tabId: 'crews', label: '🛡️ Run Crews', desc: 'Manage Run Crews, members, boosts & leadership' },
  { key: 'tab_bidding', tabId: 'bidding', label: '🔨 Live Bidding', desc: 'Approve auction items, manage queue & active lots' },
  { key: 'tab_levels', tabId: 'levels', label: '🗺️ Levels', desc: 'Manage Top Rated, Hardest & custom levels' },
  { key: 'tab_world', tabId: 'world', label: '🌐 World & Rooms', desc: 'Room/station locks, room bans & alerts' },
  { key: 'tab_bot_monitor', tabId: 'bot-monitor', label: '📡 Bot Monitoring', desc: 'View live bot logs & analytics' },
  { key: 'tab_market_bot', tabId: 'market-bot', label: '🤖 Market Bot', desc: 'Configure Marketplace Bot settings & inventory' },
  { key: 'tab_minigame_bots', tabId: 'minigame-bots', label: '🎮 MiniGame Bots', desc: 'Configure 5 MiniGame Bot settings' },
  { key: 'tab_settings', tabId: 'settings', label: '⚙️ Settings', desc: 'Server rates, DB backup & Supabase sync' },
];

export const ADMIN_COMMAND_PERMISSIONS: Array<{
  key: AdminCommandPermission;
  label: string;
  command: string;
  desc: string;
}> = [
  { key: 'clear', label: 'Clear Chats', command: '/clear', desc: 'Clear all live chat logs' },
  { key: 'alert', label: 'Global Alert', command: '/alert-<msg>', desc: 'Broadcast server-wide announcements' },
  { key: 'kick', label: 'Kick Players', command: '/kick', desc: 'Kick online players from the server' },
  { key: 'mute', label: 'Mute / Unmute', command: '/mute', desc: 'Mute or unmute players in chat' },
  { key: 'ban', label: 'Ban Players', command: 'Ban / IP Ban', desc: 'Ban players by account, IP, or room' },
  { key: 'give', label: 'Give Items', command: '/give-id-item-qty', desc: 'Grant skins, outfits, dogs, or backgrounds' },
  { key: 'remove', label: 'Remove Items', command: '/remove-id-item-qty', desc: 'Remove items from a player inventory' },
  { key: 'rewipe', label: 'Rewipe Account', command: '/rewipe-id', desc: 'Reset a player account progress & inventory' },
  { key: 'addcoins', label: 'Add Coins', command: '/addcoins-id-qty', desc: 'Add gold coins to a player' },
  { key: 'removecoins', label: 'Remove Coins', command: '/removecoins-id-qty', desc: 'Remove gold coins from a player' },
  { key: 'adddiamonds', label: 'Add Diamonds', command: '/adddiamonds-id-qty', desc: 'Add diamonds (blue) to a player' },
  { key: 'removediamonds', label: 'Remove Diamonds', command: '/removediamonds-id-qty', desc: 'Remove diamonds from a player' },
  { key: 'play', label: 'Force Start / Play', command: '/play', desc: 'Start active race or game countdown' },
  { key: 'gc', label: 'Giveaway / Drop Item', command: '/gc-item', desc: 'Create a chat giveaway/reward drop for an item' },
  { key: 'trust', label: 'Trust Points', command: '/givetrust /removetrust', desc: 'Give or remove player trust points' },
  { key: 'scam', label: 'Scam Points', command: '/givescam /removescam', desc: 'Give or remove player scam reports' },
];

export const ALL_ADMIN_PERMISSION_KEYS: AdminCommandPermission[] = [
  'admin_panel',
  ...ADMIN_PANEL_TAB_PERMISSIONS.map(t => t.key),
  ...ADMIN_COMMAND_PERMISSIONS.map(c => c.key),
];

export const DEFAULT_RANK_PERMISSION_PRESETS: Record<UserRank, AdminCommandPermission[]> = {
  owner: [...ALL_ADMIN_PERMISSION_KEYS],
  developer: [...ALL_ADMIN_PERMISSION_KEYS],
  admin: [
    'admin_panel',
    'tab_dashboard',
    'tab_players',
    'tab_trades',
    'tab_crews',
    'tab_bidding',
    'tab_levels',
    'tab_world',
    'clear',
    'alert',
    'kick',
    'mute',
    'ban',
    'play',
    'gc',
    'trust',
    'scam',
  ],
  'co-admin': [
    'admin_panel',
    'tab_dashboard',
    'tab_players',
    'tab_world',
    'clear',
    'alert',
    'kick',
    'mute',
    'ban',
    'play',
    'trust',
    'scam',
  ],
  moderator: ['admin_panel', 'tab_dashboard', 'tab_players', 'clear', 'alert', 'kick', 'mute', 'ban', 'trust', 'scam'],
  helper: ['admin_panel', 'tab_dashboard', 'clear', 'mute', 'kick'],
  donator: [],
  'vip+': [],
  vip: [],
  player: [],
};

export function isStaffRank(rank?: string | null): rank is StaffRank {
  return (
    rank === 'helper' ||
    rank === 'moderator' ||
    rank === 'co-admin' ||
    rank === 'admin' ||
    rank === 'developer' ||
    rank === 'owner'
  );
}

export function isVipOrAboveRank(rank?: string | null): boolean {
  return rank === 'donator' || rank === 'vip' || rank === 'vip+' || isStaffRank(rank);
}

export function isSuperStaffRank(rank?: string | null): boolean {
  return rank === 'owner';
}

export function hasStaffPermission(
  user: { rank?: string | null; adminPermissions?: AdminCommandPermission[] } | null | undefined,
  perm: AdminCommandPermission
): boolean {
  if (!user) return false;
  if (user.rank === 'owner') return true;
  return Array.isArray(user.adminPermissions) && user.adminPermissions.includes(perm);
}

export function canEnterAdminPanel(
  user: { rank?: string | null; adminPermissions?: AdminCommandPermission[] } | null | undefined
): boolean {
  if (!user) return false;
  if (user.rank === 'owner') return true;
  if (!Array.isArray(user.adminPermissions) || user.adminPermissions.length === 0) return false;
  return user.adminPermissions.some(p => p === 'admin_panel' || p.startsWith('tab_'));
}

export function hasAnyCommandPermission(
  user: { rank?: string | null; adminPermissions?: AdminCommandPermission[] } | null | undefined
): boolean {
  if (!user) return false;
  if (user.rank === 'owner') return true;
  return (
    Array.isArray(user.adminPermissions) &&
    user.adminPermissions.some(p => p !== 'admin_panel' && !p.startsWith('tab_'))
  );
}

export interface CustomSkinColors {
  enabled?: boolean;
  primary: string;
  secondary: string;
  glow?: string;
}

export interface UserProfile {
  playerId?: number;
  username: string;
  email?: string;
  isGuest?: boolean;
  isBot?: boolean;
  rank: UserRank;
  adminPermissions?: AdminCommandPermission[];
  trustPoints?: number;
  scamPoints?: number;
  created?: number;
  lastLogin?: number;
  bio?: string;
  avatarFrame?: AvatarFrameId;
  ownedFrames?: string[];
  favoritePet?: string;
  equippedTitle?: string;
  victoryAnim?: string;
  customColors?: CustomSkinColors;
  muted?: boolean;
  mutedUntil?: number;
  frozenUntil?: number;
  gold: number;
  blue: number;
  best: number;
  xp: number;
  level: number;
  gamesPlayed: number;
  roundsWon: number;
  roundsLost: number;
  wagerWins?: number;
  boxjumps: number;
  totalDistance: number;
  totalEarnings: number;
  bestLevelTimeMs: number | null;
  weeklyStats: WeeklyPlayerStats;
  dailyQuests: DailyQuestsState;
  loginStreak: number;
  lastLoginDate: string;
  lastStreakClaimDate: string;
  claimedStreakMilestones?: number[];
  wheelSpins: number;
  lastFreeWheelDate: string;
  skin: string;
  ownedSkins: string[];
  equipped: EquippedOutfit;
  ownedItems: OwnedItems;
  bg: string;
  ownedBgs: string[];
  dog: DogState;
  itemCounts?: Record<string, number>;
  packs: number;
  powerups: PowerUpCounts;
  achievements: string[];
  claimedMissions: string[];
  missionProgress: {
    runs: number;
    coins: number;
    boxjumps: number;
    distance: number;
    mpRaces: number;
  };
  dailyLastClaim: number;
  friends: string[];
  friendRequests: Array<{ from: string; ts: number }>;
  hasBankAccount: boolean;
  bankAccountNumber: string;
  bankGold: number;
  bankBlue: number;
  lastBankInterestAt?: number;
  drunkLevel?: number;
  drunkUpdatedAt?: number;
  hideInventory?: boolean;
  lastLuckySpinTs?: number;
  dailyDepositedGold?: number;
  lastDepositResetTs?: string;
  totalPlaytimeMinutes?: number;
  crewId?: string;
  crewTag?: string;
  crewName?: string;
  crewColor?: string;
  crewInvites?: CrewInviteEntry[];
  referralCode?: string;
  referredBy?: string;
  referralCount?: number;
  lastDailyLeaderboardClaimDate?: string;
  dailyFriendGifts?: {
    dateKey: string;
    sentTo: string[];
  };
  weeklyRewardNotice?: {
    cycleId: number;
    summary: string;
    packIds: string[];
    gold: number;
    blue: number;
    ts: number;
  } | null;
}

export interface PremShopItem {
  id: string;
  name: string;
  description: string;
  priceUsd: number;
  rewardGold?: number;
  rewardBlue?: number;
  rewardItemKind?: string;
  rewardItemId?: string;
  rewardPackCount?: number;
  imageUrl?: string;
  badge?: string;
}

export interface StripePublicConfig {
  enabled: boolean;
  mode: 'test' | 'live';
  publishableKey: string;
  currency: string;
  merchantLabel: string;
  secretConfigured?: boolean;
}

export interface SkinDef {
  id: string;
  name: string;
  price: number;
  currency: 'gold' | 'blue';
  rarity: Rarity;
  kind: 'cube_png' | 'cube_custom' | 'stickman';
  color: string;
  accent?: string;
  imageUrl?: string;
  shopImageUrl?: string;
  menuImageUrl?: string;
  marketImageUrl?: string;
  bonus?: string;
  notForSale?: boolean;
}

export interface ItemDef {
  id: string;
  name: string;
  category: OutfitCategory;
  price: number;
  currency: 'gold' | 'blue';
  rarity: Rarity;
  color: string;
  accent?: string;
  bonus?: string;
  imageUrl?: string;
  offsetX?: number;
  offsetY?: number;
  scale?: number;
  scaleX?: number;
  scaleY?: number;
  topScale?: number;
  bottomScale?: number;
  flipX?: boolean;
  rotation?: number;
  notForSale?: boolean;
}

export interface BgDef {
  id: string;
  name: string;
  price: number;
  currency: 'gold' | 'blue';
  rarity: Rarity;
  skyTop: string;
  skyBottom: string;
  sunColor: string;
  mountainColor: string;
  hillBack: string;
  hillFront: string;
  trackColor: string;
  imageUrl?: string;
  notForSale?: boolean;
}

export interface ItemOffsetConfig {
  offsetX: number;
  offsetY: number;
  scale: number;
  scaleX?: number;
  scaleY?: number;
  topScale?: number;
  bottomScale?: number;
  flipX?: boolean;
  rotation?: number;
  imageUrl?: string;
}

export interface CustomCatalogEntry {
  id: string;
  kind: 'skin' | 'bg' | OutfitCategory;
  name: string;
  price: number;
  currency: 'gold' | 'blue';
  rarity: Rarity;
  color?: string;
  accent?: string;
  bonus?: string;
  notForSale?: boolean;
  skinKind?: 'cube_png' | 'cube_custom' | 'stickman';
  imageUrl?: string;
  shopImageUrl?: string;
  menuImageUrl?: string;
  marketImageUrl?: string;
  offsetX?: number;
  offsetY?: number;
  scale?: number;
  scaleX?: number;
  scaleY?: number;
  topScale?: number;
  bottomScale?: number;
  flipX?: boolean;
  rotation?: number;
  skyTop?: string;
  skyBottom?: string;
  sunColor?: string;
  mountainColor?: string;
  hillBack?: string;
  hillFront?: string;
  trackColor?: string;
}

export interface WheelSegmentDef {
  id: string;
  label: string;
  weight: number;
  color: string;
  blue: number;
  gold: number;
  xp: number;
  randomItem?: boolean;
  randomPremium?: boolean;
  packId?: string;
}

export type MysteryPackCategory = 'normal' | 'prem' | 'rare' | 'event' | 'ultra';

export interface MysteryPackPoolEntry {
  kind: 'skin' | 'bg' | 'dog' | OutfitCategory;
  id: string;
  weight: number;
}

export interface MysteryPackDef {
  id: string;
  name: string;
  category: MysteryPackCategory;
  description?: string;
  price: number;
  currency: 'gold' | 'blue';
  color?: string;
  imageUrl?: string;
  notForSale?: boolean;
  poolMode: 'all' | 'custom';
  entries: MysteryPackPoolEntry[];
  bonusGoldMin?: number;
  bonusGoldMax?: number;
  bonusBlueChance?: number;
  bonusBlueAmount?: number;
  bonusPowerup?: boolean;
}

export interface MysteryPackPoolConfig {
  mode: 'all' | 'custom';
  entries: MysteryPackPoolEntry[];
  bonusGoldMin?: number;
  bonusGoldMax?: number;
  bonusBlueChance?: number;
  bonusBlueAmount?: number;
  bonusPowerup?: boolean;
}

export interface CatalogSyncPayload {
  customItems: CustomCatalogEntry[];
  disabledIds: string[];
  notForSaleIds?: string[];
  blacklistedTradeIds?: string[];
  itemOffsets: Record<string, ItemOffsetConfig>;
  customPrices: Record<string, { price: number; currency: 'gold' | 'blue' }>;
  wheelSegments?: WheelSegmentDef[];
  mysteryPackPool?: MysteryPackPoolConfig;
  mysteryPacks?: MysteryPackDef[];
  avatarFrames?: CustomAvatarFrameDef[];
  loadingBackgroundUrl?: string;
  loadingBackgroundPreset?: string;
  loadingBackgroundDim?: number;
}

export type AchievementBadgeTier = 'bronze' | 'silver' | 'gold' | 'diamond';

export interface AchievementDef {
  id: string;
  name: string;
  desc: string;
  rewardGold: number;
  rewardXp: number;
  tier?: AchievementBadgeTier;
  icon?: string;
  progress?: (u: UserProfile) => { current: number; target: number };
  check: (u: UserProfile) => boolean;
}

export interface MissionDef {
  id: string;
  title: string;
  target: number;
  metric: 'runs' | 'coins' | 'boxjumps' | 'distance' | 'mpRaces';
  rewardGold: number;
  rewardBlue: number;
  rewardXp: number;
}

export interface LeaderboardEntry {
  username: string;
  best: number;
  level: number;
  roundsWon: number;
  loginStreak: number;
  skin: string;
}

export interface OpponentRunner {
  id: string;
  playerId?: number;
  username: string;
  rank?: UserRank;
  y: number;
  vy: number;
  score: number;
  skin: string;
  equipped: EquippedOutfit;
  dog: string;
  alive: boolean;
  frame: number;
  flipAngle?: number;
  pxOffset?: number;
  sliding?: boolean;
  roundScores?: number[];
  roundPlacements?: number[];
  roundPoints?: number[];
  totalScore?: number;
  totalPoints?: number;
}

export interface TradeItemRef {
  kind: 'skin' | 'bg' | 'dog' | 'pack' | OutfitCategory;
  id: string;
  name: string;
}

export interface TradeSideOffer {
  username: string;
  rank?: UserRank;
  items: TradeItemRef[];
  gold: number;
  blue: number;
  locked: boolean;
  accepted: boolean;
}

export interface ActiveTradeSession {
  tradeId: string;
  a: TradeSideOffer;
  b: TradeSideOffer;
}

export interface GlobalLeaderboardEntry {
  rank: number;
  playerId?: number;
  username: string;
  skin: string;
  equipped: EquippedOutfit;
  dog: string;
  level: number;
  playerRank: UserRank;
  gold: number;
  blue: number;
  wins: number;
  playtimeMinutes: number;
  earnings: number;
  bestLevelTimeMs: number | null;
  bestDistance: number;
  boxjumps?: number;
  wagerWins?: number;
  crewTag?: string;
  crewColor?: string;
  equippedTitle?: string;
  victoryAnim?: string;
}

export type WagerChallengeTargetType = 'score' | 'boxjumps';
export type WagerChallengeStatus =
  | 'pending'
  | 'accepted'
  | 'won_by_opponent'
  | 'won_by_creator'
  | 'declined'
  | 'cancelled'
  | 'expired';

export interface WagerChallenge {
  id: string;
  code: string;
  creatorUsername: string;
  creatorSkin: string;
  creatorLevel?: number;
  opponentUsername: string;
  opponentSkin?: string;
  targetType: WagerChallengeTargetType;
  targetValue: number;
  itemRef: TradeItemRef;
  itemName: string;
  itemRarity: string;
  status: WagerChallengeStatus;
  createdAt: number;
  expiresAt: number;
  acceptedAt?: number;
  resolvedAt?: number;
  opponentAchieved?: number;
  winnerUsername?: string;
  shareUrl?: string;
}

export interface WeeklyCycleInfo {
  cycleId: number;
  startedAt: number;
  endsAt: number;
  remainingMs: number;
}

export type MarketplaceSectorId = 'sector-a' | 'sector-b' | 'sector-c';

export type OpenWorldRoomId =
  | 'marketroom-a'
  | 'marketroom-b'
  | 'casino-a'
  | 'casino-b';

export type OpenWorldStationKey =
  | 'wheel'
  | 'slots'
  | 'minirace'
  | 'dice'
  | 'roulette'
  | 'bank'
  | 'bar'
  | 'coinflip';

export interface WorldConfigPayload {
  ballRaceMultiplier: number;
  lockedStations: Partial<Record<OpenWorldStationKey, boolean>>;
}

export type RaceLobbyId =
  | 'fast-lane'
  | 'chill-runs'
  | 'run-crew'
  | 'speed-trials'
  | `private-${string}`;

export interface RoomCountsResponse {
  world: Record<OpenWorldRoomId, number>;
  marketplace: Record<MarketplaceSectorId, number>;
  race: Record<'fast-lane' | 'chill-runs' | 'run-crew' | 'speed-trials', number>;
  minigame?: Record<MiniGameKind, number>;
  bidding?: number;
  lockedRooms?: string[];
  roomBans?: Record<string, string[]>;
}

export type OfferCategory = 'normal' | 'prem' | 'rare' | 'event' | 'ultra' | 'cash';

export interface OfferChatMessage {
  id: string;
  username: string;
  playerId?: number;
  rank?: UserRank;
  text: string;
  isAdmin?: boolean;
  isSystem?: boolean;
  ts: number;
}

export interface MarketplaceOffer {
  offerId: string;
  sectorId: MarketplaceSectorId;
  category: OfferCategory;
  note: string;
  makerUsername: string;
  makerPlayerId?: number;
  makerSkin: string;
  makerRank: UserRank;
  makerItem: TradeItemRef;
  makerItems?: TradeItemRef[];
  makerGold: number;
  makerBlue: number;
  buyerUsername: string | null;
  buyerPlayerId?: number | null;
  buyerSkin: string | null;
  buyerItems: TradeItemRef[];
  buyerGold: number;
  buyerBlue: number;
  buyerLocked: boolean;
  chat: OfferChatMessage[];
  createdAt: number;
}

export interface MarketplaceTrader {
  socketId: string;
  playerId?: number;
  username: string;
  skin: string;
  equipped?: EquippedOutfit;
  dog?: string;
  rank: UserRank;
  level: number;
  sectorId: MarketplaceSectorId;
  hideInventory?: boolean;
}

export interface InspectedPlayerProfile {
  playerId?: number;
  username: string;
  online: boolean;
  isBot?: boolean;
  skin: string;
  level: number;
  rank: UserRank;
  trustPoints?: number;
  scamPoints?: number;
  muted?: boolean;
  bio?: string;
  avatarFrame?: AvatarFrameId;
  favoritePet?: string;
  achievements?: string[];
  equipped: EquippedOutfit;
  dogEquipped: string;
  dogName: string;
  hideInventory: boolean;
  gold?: number;
  blue?: number;
  items?: Array<TradeItemRef & { qty: number }>;
  stats: {
    best: number;
    xp: number;
    gamesPlayed: number;
    roundsWon: number;
    roundsLost: number;
  };
}

export interface MarketplaceChatMessage {
  id: string;
  playerId?: number;
  username: string;
  rank?: UserRank;
  text: string;
  isSystem?: boolean;
  isAdmin?: boolean;
  ts: number;
}

export interface TradeLogEntry {
  id: string;
  source: 'marketplace' | 'direct' | 'wager' | 'coinflip';
  sectorOrRoom: string;
  sellerUsername: string;
  sellerGaveItems: TradeItemRef[];
  sellerGaveGold: number;
  sellerGaveBlue: number;
  buyerUsername: string;
  buyerGaveItems: TradeItemRef[];
  buyerGaveGold: number;
  buyerGaveBlue: number;
  ts: number;
}

export interface FriendStatusEntry {
  playerId?: number;
  username: string;
  online: boolean;
  location: string;
  roomId?: string;
  skin: string;
  level: number;
  rank: UserRank;
  equipped: EquippedOutfit;
  dogEquipped: string;
  dogName: string;
  canGiftToday?: boolean;
  giftedToday?: boolean;
  achievements: string[];
  stats: {
    best: number;
    xp: number;
    gamesPlayed: number;
    roundsWon: number;
    roundsLost: number;
    boxjumps: number;
    totalDistance: number;
    totalEarnings: number;
    loginStreak: number;
  };
}

export interface FriendRequestEntry {
  from: string;
  ts: number;
  skin: string;
}

export interface PrivateRaceInvitePayload {
  inviteId: string;
  roomId: RaceLobbyId;
  hostUsername: string;
  hostSkin: string;
  hostLevel: number;
}

export interface RaceChatMessage {
  id: string;
  playerId?: number;
  username: string;
  rank?: UserRank;
  text: string;
  isSystem?: boolean;
  isAdmin?: boolean;
  ts: number;
}

export interface RaceWagerParticipant {
  socketId: string;
  username: string;
  items: TradeItemRef[];
  gold: number;
  blue: number;
  locked: boolean;
}

export interface RaceWagerState {
  wagerId: string;
  hostUsername: string;
  hostSocketId: string;
  participants: RaceWagerParticipant[];
  started: boolean;
}

export interface CoinFlipSideState {
  socketId: string | null;
  username: string | null;
  items: TradeItemRef[];
  gold: number;
  blue: number;
  accepted: boolean;
}

export interface CoinFlipTableState {
  tableId: string;
  label: string;
  heads: CoinFlipSideState;
  tails: CoinFlipSideState;
  flipping: boolean;
  lastResult: 'heads' | 'tails' | null;
  lastWinner: string | null;
  potGold: number;
  potBlue: number;
  potItemsCount: number;
}

export interface MiniGameSideState {
  socketId: string | null;
  playerId?: number | null;
  username: string | null;
  rank?: UserRank;
  skin: string;
  equipped: EquippedOutfit;
  dog: string;
  items: TradeItemRef[];
  gold: number;
  blue: number;
  accepted: boolean;
}

export interface MiniGameChatMessage {
  id: string;
  playerId?: number;
  username: string;
  rank?: UserRank;
  text: string;
  isSystem?: boolean;
  isAdmin?: boolean;
  ts: number;
}

export type MiniGameKind = 'coinflip' | 'tictactoe' | 'dotsandboxes' | 'mills' | 'rps';

export interface MiniGamePlazaPlayer {
  socketId: string;
  playerId?: number;
  username: string;
  rank: UserRank;
  skin: string;
  equipped: EquippedOutfit;
  dog: string;
  gameKind: MiniGameKind;
  x: number;
  y: number;
  vy: number;
  dir: 1 | -1;
  jumping: boolean;
  flying: boolean;
  flipAngle?: number;
}

export interface TicTacToeBoardState {
  cells: Array<'heads' | 'tails' | null>;
  turn: 'heads' | 'tails';
  winLine: number[] | null;
  draw: boolean;
  infinity?: boolean;
  moveQueues?: {
    heads: number[];
    tails: number[];
  };
}

export interface DotsAndBoxesBoardState {
  size: number;
  hEdges: Array<'heads' | 'tails' | null>;
  vEdges: Array<'heads' | 'tails' | null>;
  boxes: Array<'heads' | 'tails' | null>;
  turn: 'heads' | 'tails';
  scores: { heads: number; tails: number };
}

export interface MillsBoardState {
  nodes: Array<'heads' | 'tails' | null>;
  phase: 'placing' | 'moving';
  toPlace: { heads: number; tails: number };
  turn: 'heads' | 'tails';
  mustCapture: boolean;
  selectedNode: number | null;
  lastActionText?: string;
}

export type RpsChoice = 'rock' | 'paper' | 'scissors';

export interface RpsRoundResult {
  round: number;
  headsChoice: RpsChoice | null;
  tailsChoice: RpsChoice | null;
  winner: 'heads' | 'tails' | 'draw';
}

export interface RpsBoardState {
  round: number;
  maxRounds: number;
  scores: { heads: number; tails: number };
  picks: { heads: RpsChoice | 'hidden' | null; tails: RpsChoice | 'hidden' | null };
  history: RpsRoundResult[];
}

export interface MiniGamePostSummary {
  id: string;
  gameKind: MiniGameKind;
  winnerUsername: string | null;
  result: 'heads' | 'tails' | 'draw';
  scoreText: string;
  headsSide: {
    username: string | null;
    gold: number;
    blue: number;
    items: TradeItemRef[];
  };
  tailsSide: {
    username: string | null;
    gold: number;
    blue: number;
    items: TradeItemRef[];
  };
  rpsHistory?: RpsRoundResult[];
  expiresAt: number;
}

export interface MiniGameTableSummary {
  tableId: string;
  gameKind: MiniGameKind;
  title: string;
  hostUsername: string;
  hasPassword: boolean;
  status: 'open' | 'playing';
  headsUsername: string | null;
  headsSkin: string | null;
  tailsUsername: string | null;
  tailsSkin: string | null;
  potGold: number;
  potBlue: number;
  potItemsCount: number;
  spectatorCount: number;
}

export interface MiniGameTableState {
  tableId: string;
  gameKind: MiniGameKind;
  title: string;
  hostUsername: string;
  hasPassword: boolean;
  status: 'open' | 'playing';
  heads: MiniGameSideState;
  tails: MiniGameSideState;
  flipping: boolean;
  animStyle: 1 | 2 | 3 | 4 | 5;
  lastResult: 'heads' | 'tails' | 'draw' | null;
  lastWinner: string | null;
  lastPotGold: number;
  lastPotBlue: number;
  lastPotItemsCount: number;
  playAgainPrompt: boolean;
  playAgainReady: {
    heads: boolean;
    tails: boolean;
  };
  starterRole?: 'heads' | 'tails';
  matchNumber?: number;
  tttBoard?: TicTacToeBoardState | null;
  dabBoard?: DotsAndBoxesBoardState | null;
  millsBoard?: MillsBoardState | null;
  rpsBoard?: RpsBoardState | null;
  postMatchSummary?: MiniGamePostSummary | null;
  spectatorCount: number;
  chat: MiniGameChatMessage[];
}

export interface MiniGameInvitePayload {
  inviteId: string;
  gameKind: MiniGameKind;
  tableId?: string;
  fromUsername: string;
  fromSkin: string;
}

export interface GameLogPlacement {
  username: string;
  rank: number;
  score: number;
}

export interface GameLogEntry {
  id: string;
  gameType: 'race' | MiniGameKind;
  roomOrTable: string;
  players: string[];
  winnerUsername: string | null;
  loserUsernames?: string[];
  placements?: GameLogPlacement[];
  stakesText?: string;
  summary: string;
  potGold?: number;
  potBlue?: number;
  potItemsCount?: number;
  ts: number;
}

export interface IpBanEntry {
  ip: string;
  reason: string;
  targetUsername?: string;
  ts: number;
}

export interface PublicAuthConfig {
  registrationEnabled: boolean;
  guestEnabled: boolean;
  maintenanceMode: boolean;
}

export type CustomLevelItemKind = 'crate' | 'glass' | 'saw' | 'jump_pad' | 'coin';

export interface CustomLevelObject {
  id: string;
  kind: CustomLevelItemKind;
  mx: number; // horizontal meters (4m grid steps)
  my: number; // vertical row index (0..6)
}

export interface CustomLevelData {
  id: string;
  slot?: number;
  author: string;
  name: string;
  description: string;
  lengthMeters: number;
  objects: CustomLevelObject[];
  verified: boolean;
  published: boolean;
  topRated?: boolean;
  hardest?: boolean;
  bestTimeMs?: number | null;
  bestTimeBy?: string | null;
  plays: number;
  likes: number;
  createdAt: number;
  updatedAt: number;
}

export interface WorldPlayerState {
  id: string;
  playerId?: number;
  username: string;
  rank: UserRank;
  trustPoints?: number;
  scamPoints?: number;
  muted?: boolean;
  avatarFrame?: AvatarFrameId;
  equippedTitle?: string;
  victoryAnim?: string;
  roomId?: OpenWorldRoomId;
  x: number;
  y: number;
  targetX: number;
  targetY: number;
  skin: string;
  equipped: EquippedOutfit;
  dog: string;
  dogName: string;
  showingItem?: TradeItemRef | null;
  sittingAt?: string | null;
  emote?: string | null;
  chatBubble?: string | null;
  drunkLevel?: number;
  drunkUpdatedAt?: number;
  drinkKind?: string | null;
  drinkingUntil?: number | null;
  height?: number;
  flying?: boolean;
}

export interface AtmLockStatus {
  occupiedBy: string | null;
  busy: boolean;
  state?: 'pin' | 'active';
  pulseTs: number;
}

export interface WorldChatMessage {
  id: string;
  playerId?: number;
  username: string;
  rank?: UserRank;
  text: string;
  channel: 'public' | 'table' | 'system';
  tableId?: string;
  isAdmin?: boolean;
  ts: number;
}

export interface AdminAuditEntry {
  id: string;
  action: string;
  actor: string;
  target?: string;
  details: string;
  ts: number;
}

export type BotItemCategoryKey = 'skin' | 'bg' | 'dog' | OutfitCategory;

export interface BotCategoryRule {
  enabled: boolean;
  minPct: number;
  maxPct: number;
}

export interface BotItemRule {
  key: string;
  allowed: boolean;
  customValueGold?: number;
}

export type MiniGameAggressionProfile = 'Conservative' | 'Aggressive' | 'Copycat';

export interface MarketBotConfig {
  enabled: boolean;
  botUsername: string;
  sectors: MarketplaceSectorId[];
  skin: string;
  autoRespondOffers: boolean;
  autoPostOffers: boolean;
  blueToGoldRate: number;
  greetingText: string;
  volatilityMultiplier: number;
  blacklist: string[];
  categories: Record<BotItemCategoryKey, BotCategoryRule>;
  itemRules: Record<string, BotItemRule>;
}

export interface MiniGameBotEntryConfig {
  gameKind: MiniGameKind;
  enabled: boolean;
  botUsername: string;
  skin: string;
  autoHostTable: boolean;
  autoAcceptInvites: boolean;
  coinUnderbidPct: number;
  maxGoldBet: number;
  maxBlueBet: number;
  aggressionProfile: MiniGameAggressionProfile;
  foldThresholdPct: number;
}

export type SmartBotPersonality = 'friendly' | 'haggler' | 'collector' | 'casual' | 'social';

export interface SmartBotConfig {
  id: string;
  username: string;
  skin: string;
  enabled: boolean;
  personality: SmartBotPersonality;
  homeSector: MarketplaceSectorId;
  currentSector: MarketplaceSectorId | 'plaza-coinflip' | 'plaza-rps' | 'plaza-tictactoe' | 'offline';
  canPostOffers: boolean;
  canJoinOffers: boolean;
  canChat: boolean;
  canRoam: boolean;
  offerJoinChance: number; // 0-100
  postOfferChance: number; // 0-100
  chatChance: number; // 0-100
  roamChance: number; // 0-100
  greetingText?: string;
}

export interface BotsSystemConfig {
  market: MarketBotConfig;
  minigames: Record<MiniGameKind, MiniGameBotEntryConfig>;
  smartFleetEnabled?: boolean;
  smartMarketTargetA?: number;
  smartBots?: SmartBotConfig[];
}

export interface BotStatusSnapshot {
  botId: string;
  name: string;
  kind: 'marketplace' | 'smart' | MiniGameKind;
  status: 'offline' | 'online' | 'in_offer' | 'in_table' | 'playing' | 'idle' | 'roaming';
  location: string;
  gold: number;
  blue: number;
  itemCount: number;
  inventory: Array<TradeItemRef & { qty: number }>;
  activeOfferId?: string | null;
  activeTableId?: string | null;
  personality?: SmartBotPersonality;
  enabled?: boolean;
  homeSector?: MarketplaceSectorId;
  currentSector?: string;
}

export interface BotLogEntry {
  id: string;
  ts: number;
  botId: string;
  botName: string;
  botType: 'marketplace' | MiniGameKind;
  status: string;
  action: string;
  location: string;
  details: string;
}

export interface BotCatalogItemSummary {
  key: string;
  kind: BotItemCategoryKey | 'pack';
  id: string;
  name: string;
  basePrice: number;
  baseCurrency: 'gold' | 'blue';
  baseGoldValue: number;
  rarity: string;
}

export interface WheelSpinBroadcast {
  username: string;
  segmentIndex: number;
  label: string;
  startedAt: number;
  durationMs: number;
  rewardText: string;
}

export interface SlotsSpinBroadcast {
  username: string;
  reels: string[];
  winBlue: number;
  winGold: number;
  wonItem: string | null;
  startedAt: number;
  durationMs: number;
}

export interface DiceRollBroadcast {
  username: string;
  die1: number;
  die2: number;
  sum: number;
  won: boolean;
  payout: number;
  currency: 'gold' | 'blue';
  startedAt: number;
  durationMs: number;
}

export interface RouletteSpinBroadcast {
  username: string;
  pocket: number;
  color: 'red' | 'black' | 'green';
  won: boolean;
  payout: number;
  startedAt: number;
  durationMs: number;
}

export type BallRaceColor = 'Red' | 'Blue' | 'Lime' | 'Gold';

export interface BallRaceBetEntry {
  username: string;
  color: BallRaceColor;
  betBlue: number;
  ready: boolean;
  won?: boolean;
  payout?: number;
}

export interface BallRaceLiveState {
  roomId: OpenWorldRoomId;
  raceId: string;
  status: 'idle' | 'lobby' | 'racing' | 'finished';
  startedAt: number;
  serverNow?: number;
  countdownMs?: number;
  durationMs: number;
  multiplier: number;
  maxPlayers: number;
  winner: BallRaceColor | null;
  lanes: Record<BallRaceColor, number[]>;
  bets: BallRaceBetEntry[];
  finishedAt?: number;
}

export interface GiveawayChallengePayload {
  id: string;
  roomKey: string;
  roomLabel: string;
  category: 'math' | 'english';
  categoryLabel: string;
  prompt: string;
  hint?: string;
  item: { kind: string; id: string; name: string };
  createdBy: string;
  createdAt: number;
  expiresAt: number;
}

export interface TradeReputationPromptPayload {
  promptId: string;
  partnerUsername: string;
  partnerSkin: string;
  partnerRank: UserRank;
  totalTrades: number;
  totalItemsTraded: number;
  expiresAt: number;
}

export interface TradeReputationReview {
  id: string;
  reporterUsername: string;
  targetUsername: string;
  vote: 'trust' | 'scam';
  reason: string;
  totalTradesBetween: number;
  totalItemsBetween: number;
  status: 'pending' | 'approved_trust' | 'approved_scam' | 'penalized_reporter' | 'rejected';
  createdAt: number;
  reviewedBy?: string;
  reviewedAt?: number;
  adminNote?: string;
  pairTrades?: TradeLogEntry[];
}

// ---------- LIVE BIDDING WARS ----------
export interface BiddingBidEntry {
  id: string;
  username: string;
  skin: string;
  rank: UserRank;
  amount: number;
  ts: number;
}

export interface BiddingChatMessage {
  id: string;
  username: string;
  rank?: UserRank;
  text: string;
  isSystem?: boolean;
  ts: number;
}

export interface BiddingHistoryEntry {
  auctionId: string;
  item: TradeItemRef;
  rarity: Rarity;
  winnerUsername: string | null;
  finalBid: number;
  endedAt: number;
}

export interface BiddingLotTemplate {
  id: string;
  item: TradeItemRef;
  rarity: Rarity;
  description: string;
  startingBid: number;
  minIncrement: number;
  durationMinutes: number;
  addedBy?: string;
  createdAt?: number;
}

export interface BiddingAdminConfig {
  mode: 'curated_only' | 'approved_pool';
  approvedPool: BiddingLotTemplate[];
  queue: BiddingLotTemplate[];
}

export interface BiddingRoomState {
  auctionId: string;
  lotNumber: number;
  status: 'active' | 'intermission' | 'waiting';
  item: TradeItemRef;
  rarity: Rarity;
  description: string;
  startingBid: number;
  currentBid: number;
  minIncrement: number;
  highestBidder: string | null;
  highestBidderSkin: string | null;
  highestBidderRank?: UserRank;
  bidCount: number;
  bids: BiddingBidEntry[];
  startedAt: number;
  endsAt: number;
  serverNow: number;
  overtimeExtendedSec: number;
  lastWinnerUsername?: string | null;
  lastWinningBid?: number;
  nextLotAt?: number;
  onlineCount: number;
  history: BiddingHistoryEntry[];
  chat: BiddingChatMessage[];
}

// ---------- RUN CREWS (CLANS & WEEKLY WARS) ----------
export type CrewRole = 'leader' | 'admin' | 'mod' | 'member';

export interface CrewMemberEntry {
  username: string;
  role: CrewRole;
  skin: string;
  level: number;
  weeklyPoints: number;
  totalPoints: number;
  joinedAt: number;
}

export interface CrewJoinRequest {
  username: string;
  skin: string;
  level: number;
  requestedAt: number;
}

export interface CrewInviteEntry {
  crewId: string;
  crewName: string;
  crewTag: string;
  crewEmblem: string;
  crewColor: string;
  fromUsername: string;
  ts: number;
}

export interface CrewBoostHistoryEntry {
  id: string;
  byUsername: string;
  amount: number;
  method: 'stripe' | 'tc' | 'admin';
  ts: number;
}

export interface RunCrew {
  id: string;
  name: string;
  tag: string;
  emblem: string;
  color: string;
  description: string;
  leaderUsername: string;
  members: CrewMemberEntry[];
  joinRequests?: CrewJoinRequest[];
  boostCount?: number;
  boostLevel?: number;
  boostHistory?: CrewBoostHistoryEntry[];
  weekKey: string;
  weeklyPoints: number;
  totalPoints: number;
  createdAt: number;
}

export interface CrewLeaderboardEntry {
  rank: number;
  id: string;
  name: string;
  tag: string;
  emblem: string;
  color: string;
  description: string;
  leaderUsername: string;
  memberCount: number;
  maxMembers?: number;
  boostCount?: number;
  boostLevel?: number;
  weeklyPoints: number;
  totalPoints: number;
  hasPendingRequest?: boolean;
  pendingRequestCount?: number;
  topMembers: Array<{ username: string; skin: string; weeklyPoints: number }>;
}

// ---------- PRANKS ("ПАКОСТИ") ----------
export type PrankEffectId =
  | 'slime'
  | 'eggs'
  | 'paint'
  | 'mud'
  | 'confetti'
  | 'glitch'
  | 'pie'
  | 'spider'
  | 'snow'
  | 'disco'
  | 'popups'
  | 'upsidedown';

export interface PrankHitPayload {
  id: string;
  effectId: PrankEffectId;
  effectName: string;
  fromUsername: string;
  fromSkin?: string;
  targetUsername: string;
  paidWith: 'bc' | 'stripe';
  durationMs: number;
  ts: number;
}

// ---------- AUTO-GIVEAWAY CHALLENGE ----------
export interface AutoGiveawayQuestion {
  id: string;
  categoryLabel: string;
  prompt: string;
  hint?: string;
  answers: string[];
}

export interface AutoGiveawayConfig {
  enabled: boolean;
  intervalMinutes: number;
  minPlayers: number;
  durationSeconds: number;
  rewardMode: 'all' | 'custom';
  rewardItems: Array<{ kind: string; id: string; name: string }>;
  useBuiltInQuestions: boolean;
  customQuestions: AutoGiveawayQuestion[];
}

// ---------- ADMIN CHAT LOG ----------
export interface AdminChatLogEntry {
  id: string;
  room: string;
  username: string;
  rank?: UserRank;
  text: string;
  isSystem?: boolean;
  isAdmin?: boolean;
  ts: number;
}

// ---------- DAILY GAME ANALYTICS ----------
export interface DailyAnalyticsVisitor {
  username: string;
  isGuest?: boolean;
  visits: number;
  firstSeen: number;
  lastSeen: number;
  gamesPlayed: number;
  tradesCompleted: number;
  lastScreen?: string;
}

export interface DailyAnalyticsRecord {
  date: string; // YYYY-MM-DD (UTC)
  totalVisits: number;
  uniqueCount: number;
  gamesPlayed: number;
  tradesCompleted: number;
  visitors: DailyAnalyticsVisitor[];
}

export interface AdminAnalyticsResponse {
  today: DailyAnalyticsRecord;
  totals: {
    totalVisits: number;
    uniquePlayers: number;
    totalGamesPlayed: number;
    totalTradesCompleted: number;
    registeredPlayers: number;
  };
  days: DailyAnalyticsRecord[];
}

export type ReferralRewardType = 'gold' | 'blue' | 'item';

export interface ReferralConfig {
  enabled: boolean;
  rewardType: ReferralRewardType;
  rewardAmount: number;
  inviterBonusAmount: number;
  rewardItemCategory?: OutfitCategory | 'skin' | 'bg' | 'dog';
  rewardItemId?: string;
  preventSameIp: boolean;
}

export interface ReferralLogEntry {
  id: string;
  ts: number;
  referralCode: string;
  referrerUsername: string;
  referredUsername: string;
  clientIp?: string;
  rewardSummary: string;
  status: 'rewarded' | 'blocked';
  reason?: string;
}

export interface ReferralMeResponse {
  enabled: boolean;
  code: string;
  inviteUrl: string;
  referralCount: number;
  referredBy?: string | null;
  rewardSummary: string;
  inviterBonusSummary: string;
  recentReferrals: Array<{
    referredUsername: string;
    rewardSummary: string;
    ts: number;
  }>;
}

export interface ReferralAdminPayload {
  config: ReferralConfig;
  logs: ReferralLogEntry[];
  stats: {
    totalRewarded: number;
    totalBlocked: number;
    uniqueReferrers: number;
  };
}

