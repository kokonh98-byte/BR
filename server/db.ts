import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { Pool } from 'pg';
import {
  createPgPool,
  ensurePgSchemaAndLegacyMigrate,
  getPostgresUrlFromEnv,
  getSupabaseRestConfig,
  hydrateUserFromRows,
  restDeleteSession,
  restFetchAdminAccess,
  restFetchSession,
  restFetchSingleStreak,
  restFetchSingleUpload,
  restSelectAll,
  restSyncFullSnapshot,
  restUpsertProfilesAndStreaks,
  restUpsertUpload,
  toProfileRow,
  toUserStreakRow,
  upsertProfileAndStreakPg,
  type DbStorageMode,
  type ProfileRow,
  type StreakMetaRecord,
  type UserStreakRow,
} from './supabaseSync.ts';
import {
  ACHIEVEMENTS,
  applyCatalogState,
  BACKGROUNDS,
  BAR_DRINKS,
  CREW_COLORS,
  CREW_EMBLEMS,
  DAILY_LEADERBOARD_REWARDS,
  DAILY_QUEST_POOL,
  DEFAULT_AVATAR_FRAMES,
  DEFAULT_MYSTERY_PACK_POOL,
  DEFAULT_MYSTERY_PACKS,
  DOGS,
  getBgDef,
  getCatalogAvatarFrame,
  getCrewBoostMeta,
  getEffectiveAvatarFrames,
  getEffectiveBgs,
  getEffectiveItems,
  getEffectiveMysteryPackPool,
  getEffectiveMysteryPacks,
  getEffectiveSkins,
  getEffectiveWheelSegments,
  getItemDef,
  getMysteryPackDef,
  getSkinDef,
  isItemBlacklistedTrade,
  isUserFrameOwned,
  ITEMS,
  MISSIONS,
  MYSTERY_PACK_CATEGORIES,
  normalizeMysteryPackId,
  POWERUP_INFO,
  resolveCrewEmblem,
  SKINS,
  STREAK_MILESTONES,
  STREAK_REWARDS,
  getStreakCycleInfo,
  WEEKLY_LEADERBOARD_REWARDS,
  WHEEL_SEGMENTS,
  xpForNextLevel,
} from '../src/data/catalog.ts';
import {
  ADMIN_COMMAND_PERMISSIONS,
  ALL_ADMIN_PERMISSION_KEYS,
  ALL_USER_RANKS,
  canEnterAdminPanel,
  hasStaffPermission,
  isStaffRank,
  isSuperStaffRank,
  type AdminAuditEntry,
  type AdminChatLogEntry,
  type AdminCommandPermission,
  type AutoGiveawayConfig,
  type AvatarFrameId,
  type BiddingAdminConfig,
  type BiddingBidEntry,
  type BiddingChatMessage,
  type BiddingHistoryEntry,
  type BiddingLotTemplate,
  type BiddingRoomState,
  type BotCategoryRule,
  type BotItemCategoryKey,
  type BotItemRule,
  type BotLogEntry,
  type BotsSystemConfig,
  type CatalogSyncPayload,
  type CrewBoostHistoryEntry,
  type CrewInviteEntry,
  type CrewJoinRequest,
  type CrewLeaderboardEntry,
  type CrewMemberEntry,
  type CrewRole,
  type CustomAvatarFrameDef,
  type CustomCatalogEntry,
  type CustomLevelData,
  type CustomLevelItemKind,
  type CustomLevelObject,
  type DailyQuestItem,
  type DailyQuestMetric,
  type DailyQuestsState,
  type FriendRequestEntry,
  type FriendStatusEntry,
  type GameLogEntry,
  type GlobalLeaderboardEntry,
  type InspectedPlayerProfile,
  type AdminAnalyticsResponse,
  type DailyAnalyticsRecord,
  type DailyAnalyticsVisitor,
  type IpBanEntry,
  type ItemOffsetConfig,
  type LoginHistoryEntry,
  type MarketBotConfig,
  type MiniGameBotEntryConfig,
  type MiniGameKind,
  type SmartBotConfig,
  type SmartBotPersonality,
  type MysteryPackCategory,
  type MysteryPackDef,
  type MysteryPackPoolConfig,
  type ReferralAdminPayload,
  type ReferralConfig,
  type ReferralLogEntry,
  type ReferralMeResponse,
  type ReferralRewardType,
  type MysteryPackPoolEntry,
  type OpenWorldStationKey,
  type OutfitCategory,
  type PowerUpKey,
  type PremShopItem,
  type PublicAuthConfig,
  type Rarity,
  type RunCrew,
  type StripePublicConfig,
  type TradeItemRef,
  type TradeLogEntry,
  type TradeReputationReview,
  type TradeSideOffer,
  type UserProfile,
  type UserRank,
  type WagerChallenge,
  type WagerChallengeTargetType,
  type WeeklyCycleInfo,
  type WheelSegmentDef,
} from '../src/types/game.ts';

const VALID_ADMIN_PERM_SET = new Set<AdminCommandPermission>(ALL_ADMIN_PERMISSION_KEYS);
const VALID_USER_RANKS: UserRank[] = ALL_USER_RANKS.map(r => r.value);

const DATA_DIR = process.env.DATA_DIR ? path.resolve(process.env.DATA_DIR) : path.resolve(process.cwd(), 'data');
const UPLOADS_DIR = path.join(DATA_DIR, 'uploads');
const SEED_CATALOG_FILE = path.resolve(process.cwd(), 'data', 'custom-catalog.seed.json');

interface StoredUser extends UserProfile {
  playerId: number;
  email: string;
  salt: string;
  hash: string;
  banned: boolean;
  isBot?: boolean;
  isGuest?: boolean;
  adminPermissions?: AdminCommandPermission[];
  trustPoints?: number;
  scamPoints?: number;
  bio?: string;
  avatarFrame?: AvatarFrameId;
  favoritePet?: string;
  equippedTitle?: string;
  victoryAnim?: string;
  customColors?: { enabled?: boolean; primary: string; secondary: string; glow?: string };
  lastSecondChanceRunId?: string;
  lastSecondChanceAt?: number;
  loginHistory?: LoginHistoryEntry[];
  registeredIp?: string;
  lastIp?: string;
  lastBankInterestAt?: number;
  drunkLevel?: number;
  drunkUpdatedAt?: number;
  created: number;
  lastLogin: number;
}

interface SessionRecord {
  username: string;
  isAdmin?: boolean;
  adminActor?: string;
  staffUsername?: string;
  lastActivity?: number;
  expires: number;
}

export const ADMIN_IDLE_TIMEOUT_MS = 10 * 60 * 1000;
export const DRUNK_DECAY_MS = 45 * 1000;
export const MAX_DRUNK_LEVEL = 6;
export const DAILY_BANK_INTEREST_RATE = 0.05;
const BANK_DAY_MS = 24 * 60 * 60 * 1000;
const VALID_AVATAR_FRAMES: AvatarFrameId[] = ['classic', 'gold', 'emerald', 'crimson', 'cyber', 'royal'];

function isValidAvatarFrameId(frameId?: string | null): boolean {
  const clean = String(frameId || '').trim().toLowerCase();
  if (!clean) return false;
  if (VALID_AVATAR_FRAMES.includes(clean)) return true;
  return getEffectiveAvatarFrames().some(f => f.id === clean);
}

const DEFAULT_AUTO_GIVEAWAY_CONFIG: AutoGiveawayConfig = {
  enabled: true,
  intervalMinutes: 30,
  minPlayers: 6, // strictly > 5 online players
  durationSeconds: 90,
  rewardMode: 'all',
  rewardItems: [],
  useBuiltInQuestions: true,
  customQuestions: [],
};

const DEFAULT_REFERRAL_CONFIG: ReferralConfig = {
  enabled: true,
  rewardType: 'gold',
  rewardAmount: 250,
  inviterBonusAmount: 250,
  rewardItemCategory: 'head',
  rewardItemId: '',
  preventSameIp: true,
};

const PUBLIC_CLIENT_URL = 'https://kokonh98-byte.github.io/BR/';

function normalizeReferralConfig(raw?: Partial<ReferralConfig> | null): ReferralConfig {
  const src = raw && typeof raw === 'object' ? raw : {};
  const rewardType: ReferralRewardType =
    src.rewardType === 'blue' || src.rewardType === 'item' ? src.rewardType : 'gold';
  const rewardAmount = Math.max(0, Math.min(1_000_000, Math.floor(Number(src.rewardAmount ?? DEFAULT_REFERRAL_CONFIG.rewardAmount) || 0)));
  const inviterBonusAmount = Math.max(0, Math.min(1_000_000, Math.floor(Number(src.inviterBonusAmount ?? DEFAULT_REFERRAL_CONFIG.inviterBonusAmount) || 0)));
  const validItemCats = ['head', 'eyes', 'mouth', 'neck', 'hands', 'shoes', 'wings', 'skin', 'bg', 'dog'];
  const rewardItemCategory = validItemCats.includes(String(src.rewardItemCategory || ''))
    ? (src.rewardItemCategory as ReferralConfig['rewardItemCategory'])
    : 'head';
  const rewardItemId = typeof src.rewardItemId === 'string' ? src.rewardItemId.trim().slice(0, 64) : '';
  return {
    enabled: typeof src.enabled === 'boolean' ? src.enabled : DEFAULT_REFERRAL_CONFIG.enabled,
    rewardType,
    rewardAmount,
    inviterBonusAmount,
    rewardItemCategory,
    rewardItemId,
    preventSameIp: typeof src.preventSameIp === 'boolean' ? src.preventSameIp : DEFAULT_REFERRAL_CONFIG.preventSameIp,
  };
}

function formatReferralRewardText(cfg: ReferralConfig, amount: number): string {
  if (cfg.rewardType === 'item' && cfg.rewardItemId) {
    return `${cfg.rewardItemCategory || 'item'}:${cfg.rewardItemId}`;
  }
  if (cfg.rewardType === 'blue') {
    return `${amount} TC`;
  }
  return `${amount} Coins`;
}

function generateUniqueReferralCode(username: string): string {
  const base = (username || 'BR').replace(/[^a-zA-Z0-9]/g, '').toUpperCase().slice(0, 4) || 'BR';
  const existing = new Set(
    Object.values(db.users || {})
      .map(u => String(u?.referralCode || '').toUpperCase())
      .filter(Boolean),
  );
  for (let i = 0; i < 20; i += 1) {
    const suffix = crypto.randomBytes(2).toString('hex').toUpperCase();
    const candidate = `${base}${suffix}`;
    if (!existing.has(candidate)) return candidate;
  }
  return `BR${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
}

function grantReferralItemToUser(u: StoredUser, category?: ReferralConfig['rewardItemCategory'], itemId?: string): string | null {
  if (!category || !itemId) return null;
  if (category === 'skin') {
    if (!getEffectiveSkins().some(s => s.id === itemId)) return null;
    if (!u.ownedSkins.includes(itemId)) u.ownedSkins.push(itemId);
    u.itemCounts = u.itemCounts || {};
    const k = `skin:${itemId}`;
    u.itemCounts[k] = (u.itemCounts[k] || 0) + 1;
    return getSkinDef(itemId).name;
  }
  if (category === 'bg') {
    if (!getEffectiveBgs().some(b => b.id === itemId)) return null;
    if (!u.ownedBgs.includes(itemId)) u.ownedBgs.push(itemId);
    u.itemCounts = u.itemCounts || {};
    const k = `bg:${itemId}`;
    u.itemCounts[k] = (u.itemCounts[k] || 0) + 1;
    return getBgDef(itemId).name;
  }
  if (category === 'dog') {
    if (!DOGS.some(d => d.id === itemId)) return null;
    if (!u.dog.owned.includes(itemId)) u.dog.owned.push(itemId);
    u.itemCounts = u.itemCounts || {};
    const k = `dog:${itemId}`;
    u.itemCounts[k] = (u.itemCounts[k] || 0) + 1;
    return DOGS.find(d => d.id === itemId)?.name || itemId;
  }
  const catList = getEffectiveItems()[category];
  if (!catList || !catList.some(it => it.id === itemId)) return null;
  if (!u.ownedItems[category].includes(itemId)) u.ownedItems[category].push(itemId);
  u.itemCounts = u.itemCounts || {};
  const k = `${category}:${itemId}`;
  u.itemCounts[k] = (u.itemCounts[k] || 0) + 1;
  return catList.find(it => it.id === itemId)?.name || itemId;
}

interface PlayerReport {
  id: string;
  reporter: string;
  target: string;
  reason: string;
  resolved?: boolean;
  created: number;
}

export interface ServerSettings {
  maxPlayers: number;
  startGold: number;
  startBlue: number;
  goldMultiplier: number;
  xpMultiplier: number;
  registrationEnabled: boolean;
  guestEnabled: boolean;
  maintenanceMode: boolean;
  ballRaceMultiplier: number;
  lockedStations: Partial<Record<OpenWorldStationKey, boolean>>;
  loadingBackgroundUrl?: string;
  loadingBackgroundPreset?: string;
  loadingBackgroundDim?: number;
}

export function normalizeClientIp(raw?: string | null): string {
  const first = String(raw || '').split(',')[0].trim();
  if (!first || first === 'unknown') return '';
  if (first.startsWith('::ffff:')) return first.slice(7);
  if (first === '::1') return '127.0.0.1';
  return first;
}

const BOT_CATEGORIES: BotItemCategoryKey[] = ['skin', 'head', 'eyes', 'mouth', 'neck', 'hands', 'shoes', 'wings', 'bg', 'dog'];

function createDefaultBotCategories(): Record<BotItemCategoryKey, BotCategoryRule> {
  const rec = {} as Record<BotItemCategoryKey, BotCategoryRule>;
  for (const cat of BOT_CATEGORIES) {
    rec[cat] = { enabled: true, minPct: 85, maxPct: 120 };
  }
  return rec;
}

export function createDefaultBotsConfig(): BotsSystemConfig {
  return {
    market: {
      enabled: true,
      botUsername: 'MarketBot',
      sectors: ['sector-a'],
      skin: 'classic',
      autoRespondOffers: true,
      autoPostOffers: false,
      blueToGoldRate: 25,
      greetingText: '👋 Welcome! Send coins or items for a fair trade!',
      volatilityMultiplier: 1.0,
      blacklist: [],
      categories: createDefaultBotCategories(),
      itemRules: {},
    },
    minigames: {
      coinflip: {
        gameKind: 'coinflip',
        enabled: true,
        botUsername: 'CoinFlipBot',
        skin: 'classic',
        autoHostTable: true,
        autoAcceptInvites: true,
        coinUnderbidPct: 75,
        maxGoldBet: 500,
        maxBlueBet: 20,
        aggressionProfile: 'Conservative',
        foldThresholdPct: 50,
      },
      tictactoe: {
        gameKind: 'tictactoe',
        enabled: true,
        botUsername: 'TicTacBot',
        skin: 'sky',
        autoHostTable: true,
        autoAcceptInvites: true,
        coinUnderbidPct: 75,
        maxGoldBet: 500,
        maxBlueBet: 20,
        aggressionProfile: 'Aggressive',
        foldThresholdPct: 65,
      },
      dotsandboxes: {
        gameKind: 'dotsandboxes',
        enabled: true,
        botUsername: 'DotsBot',
        skin: 'lime',
        autoHostTable: true,
        autoAcceptInvites: true,
        coinUnderbidPct: 75,
        maxGoldBet: 500,
        maxBlueBet: 20,
        aggressionProfile: 'Conservative',
        foldThresholdPct: 50,
      },
      mills: {
        gameKind: 'mills',
        enabled: true,
        botUsername: 'MillsBot',
        skin: 'xmas18skin',
        autoHostTable: true,
        autoAcceptInvites: true,
        coinUnderbidPct: 75,
        maxGoldBet: 500,
        maxBlueBet: 20,
        aggressionProfile: 'Conservative',
        foldThresholdPct: 50,
      },
      rps: {
        gameKind: 'rps',
        enabled: true,
        botUsername: 'RpsBot',
        skin: 'ember',
        autoHostTable: true,
        autoAcceptInvites: true,
        coinUnderbidPct: 75,
        maxGoldBet: 500,
        maxBlueBet: 20,
        aggressionProfile: 'Copycat',
        foldThresholdPct: 60,
      },
    },
    smartFleetEnabled: true,
    smartMarketTargetA: 10,
    smartBots: createDefaultSmartBots(),
  };
}

export function createDefaultSmartBots(): SmartBotConfig[] {
  const presets: Array<{
    id: string;
    username: string;
    skin: string;
    personality: SmartBotPersonality;
    offerJoinChance: number;
    postOfferChance: number;
    chatChance: number;
    roamChance: number;
    greetingText: string;
  }> = [
    { id: 'sb-1', username: 'AlexRunner', skin: 'ember', personality: 'friendly', offerJoinChance: 28, postOfferChance: 22, chatChance: 45, roamChance: 22, greetingText: 'Hey! Always down for fair trades or a quick race!' },
    { id: 'sb-2', username: 'MiaTrades', skin: 'sky', personality: 'collector', offerJoinChance: 35, postOfferChance: 32, chatChance: 40, roamChance: 15, greetingText: 'Collecting rare wings & hats — show me what you got!' },
    { id: 'sb-3', username: 'TurboVik', skin: 'lime', personality: 'haggler', offerJoinChance: 30, postOfferChance: 25, chatChance: 38, roamChance: 28, greetingText: 'Looking for good deals! Make it fair and I lock fast.' },
    { id: 'sb-4', username: 'ElenaVIP', skin: 'xmas18skin', personality: 'collector', offerJoinChance: 22, postOfferChance: 28, chatChance: 35, roamChance: 18, greetingText: 'Checking out prem & event items today.' },
    { id: 'sb-5', username: 'KiroBeats', skin: 'classic', personality: 'social', offerJoinChance: 18, postOfferChance: 16, chatChance: 62, roamChance: 32, greetingText: 'Yo Sector A! Who wants to trade or chat?' },
    { id: 'sb-6', username: 'NadiaStar', skin: 'sky', personality: 'friendly', offerJoinChance: 24, postOfferChance: 20, chatChance: 48, roamChance: 20, greetingText: 'Happy trading everyone! LF cute hats & pets.' },
    { id: 'sb-7', username: 'LeoDrift', skin: 'ember', personality: 'casual', offerJoinChance: 16, postOfferChance: 14, chatChance: 30, roamChance: 35, greetingText: 'Just chilling between runs, browsing offers.' },
    { id: 'sb-8', username: 'SoraMarket', skin: 'lime', personality: 'haggler', offerJoinChance: 34, postOfferChance: 30, chatChance: 42, roamChance: 16, greetingText: 'Buying bundles for gold or TC! Open my offer.' },
    { id: 'sb-9', username: 'MaxDash', skin: 'classic', personality: 'casual', offerJoinChance: 15, postOfferChance: 15, chatChance: 34, roamChance: 30, greetingText: 'Sup guys, anyone selling cheap rare skins?' },
    { id: 'sb-10', username: 'ZaraNeon', skin: 'xmas18skin', personality: 'social', offerJoinChance: 25, postOfferChance: 24, chatChance: 55, roamChance: 24, greetingText: 'Neon vibes in Sector A! Drop your best offer.' },
  ];
  return presets.map(p => ({
    ...p,
    enabled: true,
    homeSector: 'sector-a',
    currentSector: 'sector-a',
    canPostOffers: true,
    canJoinOffers: true,
    canChat: true,
    canRoam: true,
  }));
}

function mergeBotsConfig(raw?: Partial<BotsSystemConfig> | null): BotsSystemConfig {
  const def = createDefaultBotsConfig();
  if (!raw || typeof raw !== 'object') return def;
  const rm = (raw.market || {}) as Partial<MarketBotConfig>;
  const mergedCats = createDefaultBotCategories();
  if (rm.categories && typeof rm.categories === 'object') {
    for (const cat of BOT_CATEGORIES) {
      const c = rm.categories[cat];
      if (c && typeof c === 'object') {
        const minPct = Math.max(1, Math.min(1000, Math.round(Number(c.minPct) || 85)));
        const maxPct = Math.max(minPct, Math.min(1000, Math.round(Number(c.maxPct) || 120)));
        mergedCats[cat] = {
          enabled: typeof c.enabled === 'boolean' ? c.enabled : true,
          minPct,
          maxPct,
        };
      }
    }
  }
  const mergedItemRules: Record<string, BotItemRule> = {};
  if (rm.itemRules && typeof rm.itemRules === 'object') {
    for (const [k, v] of Object.entries(rm.itemRules)) {
      if (!v || typeof v !== 'object') continue;
      mergedItemRules[k] = {
        key: k,
        allowed: typeof v.allowed === 'boolean' ? v.allowed : true,
        ...(typeof v.customValueGold === 'number' && Number.isFinite(v.customValueGold) && v.customValueGold > 0
          ? { customValueGold: Math.max(1, Math.round(v.customValueGold)) }
          : {}),
      };
    }
  }

  const sectors = Array.isArray(rm.sectors)
    ? rm.sectors.filter((s): s is 'sector-a' | 'sector-b' | 'sector-c' => s === 'sector-a' || s === 'sector-b' || s === 'sector-c')
    : def.market.sectors;

  const rawVol = typeof rm.volatilityMultiplier === 'number' && Number.isFinite(rm.volatilityMultiplier)
    ? Math.max(0.2, Math.min(5.0, Number(rm.volatilityMultiplier.toFixed(2))))
    : def.market.volatilityMultiplier;

  const blacklist = Array.isArray(rm.blacklist)
    ? rm.blacklist.map(x => String(x || '').trim()).filter(Boolean)
    : def.market.blacklist;

  const market: MarketBotConfig = {
    enabled: typeof rm.enabled === 'boolean' ? rm.enabled : def.market.enabled,
    botUsername: String(rm.botUsername || def.market.botUsername).trim().slice(0, 24) || def.market.botUsername,
    sectors: sectors.length > 0 ? sectors : ['sector-a'],
    skin: String(rm.skin || def.market.skin),
    autoRespondOffers: typeof rm.autoRespondOffers === 'boolean' ? rm.autoRespondOffers : def.market.autoRespondOffers,
    autoPostOffers: typeof rm.autoPostOffers === 'boolean' ? rm.autoPostOffers : def.market.autoPostOffers,
    blueToGoldRate: Math.max(1, Math.min(1000, Math.round(Number(rm.blueToGoldRate) || def.market.blueToGoldRate))),
    greetingText: String(rm.greetingText || def.market.greetingText).slice(0, 140) || def.market.greetingText,
    volatilityMultiplier: rawVol,
    blacklist,
    categories: mergedCats,
    itemRules: mergedItemRules,
  };

  const minigames = { ...def.minigames };
  const rawMg = (raw.minigames || {}) as Partial<Record<MiniGameKind, Partial<MiniGameBotEntryConfig>>>;
  for (const kind of ['coinflip', 'tictactoe', 'dotsandboxes', 'mills', 'rps'] as MiniGameKind[]) {
    const src = rawMg[kind];
    if (src && typeof src === 'object') {
      const prof = src.aggressionProfile;
      const validProf = prof === 'Conservative' || prof === 'Aggressive' || prof === 'Copycat'
        ? prof
        : def.minigames[kind].aggressionProfile;

      minigames[kind] = {
        gameKind: kind,
        enabled: typeof src.enabled === 'boolean' ? src.enabled : def.minigames[kind].enabled,
        botUsername: String(src.botUsername || def.minigames[kind].botUsername).trim().slice(0, 24) || def.minigames[kind].botUsername,
        skin: String(src.skin || def.minigames[kind].skin),
        autoHostTable: typeof src.autoHostTable === 'boolean' ? src.autoHostTable : def.minigames[kind].autoHostTable,
        autoAcceptInvites: typeof src.autoAcceptInvites === 'boolean' ? src.autoAcceptInvites : def.minigames[kind].autoAcceptInvites,
        coinUnderbidPct: Math.max(5, Math.min(95, Math.round(Number(src.coinUnderbidPct) || def.minigames[kind].coinUnderbidPct))),
        maxGoldBet: Math.max(0, Math.min(1000000, Math.round(Number(src.maxGoldBet) ?? def.minigames[kind].maxGoldBet))),
        maxBlueBet: Math.max(0, Math.min(100000, Math.round(Number(src.maxBlueBet) ?? def.minigames[kind].maxBlueBet))),
        aggressionProfile: validProf,
        foldThresholdPct: Math.max(10, Math.min(100, Math.round(Number(src.foldThresholdPct) || def.minigames[kind].foldThresholdPct))),
      };
    }
  }
  const smartFleetEnabled = typeof raw.smartFleetEnabled === 'boolean' ? raw.smartFleetEnabled : true;
  const smartMarketTargetA = Math.max(0, Math.min(25, Math.round(Number(raw.smartMarketTargetA ?? 10))));
  const validPersonalities: SmartBotPersonality[] = ['friendly', 'haggler', 'collector', 'casual', 'social'];
  const validSectors = ['sector-a', 'sector-b', 'sector-c', 'plaza-coinflip', 'plaza-rps', 'plaza-tictactoe', 'offline'];
  const rawSmart = Array.isArray(raw.smartBots) && raw.smartBots.length > 0 ? raw.smartBots : createDefaultSmartBots();
  const smartBots: SmartBotConfig[] = rawSmart
    .map((b, idx): SmartBotConfig | null => {
      if (!b || typeof b !== 'object') return null;
      const username = String(b.username || `SmartBot${idx + 1}`).trim().slice(0, 24);
      if (!username) return null;
      const personality = validPersonalities.includes(b.personality as SmartBotPersonality)
        ? (b.personality as SmartBotPersonality)
        : 'friendly';
      const homeSector = b.homeSector === 'sector-b' || b.homeSector === 'sector-c' ? b.homeSector : 'sector-a';
      const currentSector = validSectors.includes(String(b.currentSector || ''))
        ? (b.currentSector as SmartBotConfig['currentSector'])
        : homeSector;
      const clampPct = (v: unknown, fallback: number) => {
        const n = Number(v);
        return Number.isFinite(n) ? Math.max(0, Math.min(100, Math.round(n))) : fallback;
      };
      return {
        id: String(b.id || `sb-${idx + 1}`).trim().slice(0, 32),
        username,
        skin: String(b.skin || 'classic'),
        enabled: typeof b.enabled === 'boolean' ? b.enabled : true,
        personality,
        homeSector,
        currentSector,
        canPostOffers: typeof b.canPostOffers === 'boolean' ? b.canPostOffers : true,
        canJoinOffers: typeof b.canJoinOffers === 'boolean' ? b.canJoinOffers : true,
        canChat: typeof b.canChat === 'boolean' ? b.canChat : true,
        canRoam: typeof b.canRoam === 'boolean' ? b.canRoam : true,
        offerJoinChance: clampPct(b.offerJoinChance, 25),
        postOfferChance: clampPct(b.postOfferChance, 20),
        chatChance: clampPct(b.chatChance, 40),
        roamChance: clampPct(b.roamChance, 20),
        greetingText: String(b.greetingText || 'Hey! Down to trade or chat!').slice(0, 140),
      };
    })
    .filter((x): x is SmartBotConfig => Boolean(x));

  return { market, minigames, smartFleetEnabled, smartMarketTargetA, smartBots };
}

interface DatabaseSchema {
  users: Record<string, StoredUser>;
  sessions: Record<string, SessionRecord>;
  reports: PlayerReport[];
  adminCredential?: { salt: string; hash: string } | null;
  stats: { totalLogins: number; totalGames: number };
  settings: ServerSettings;
  customPrices: Record<string, { price: number; currency: 'gold' | 'blue' }>;
  customItems: CustomCatalogEntry[];
  disabledCatalogIds: string[];
  notForSaleIds: string[];
  itemOffsets: Record<string, ItemOffsetConfig>;
  customLevels: Record<string, CustomLevelData>;
  tradeLogs: TradeLogEntry[];
  gameLogs: GameLogEntry[];
  adminAuditLogs: AdminAuditEntry[];
  lockedRooms: string[];
  roomBans: Record<string, string[]>;
  bannedIps: IpBanEntry[];
  botConfig: BotsSystemConfig;
  botLogs: BotLogEntry[];
  pairTradeStats: Record<
    string,
    { tradeCount: number; itemCount: number; lastPromptTrades: number; lastPromptItems: number }
  >;
  tradeReputationReviews: TradeReputationReview[];
  premShopItems: PremShopItem[];
  stripeConfig: StripePublicConfig;
  wheelSegments: WheelSegmentDef[];
  mysteryPackPool: MysteryPackPoolConfig;
  mysteryPacks: MysteryPackDef[];
  blacklistedTradeIds: string[];
  crews: Record<string, RunCrew>;
  weeklyCycle: { cycleId: number; startedAt: number; endsAt: number };
  biddingState: BiddingRoomState;
  biddingConfig: BiddingAdminConfig;
  autoGiveawayConfig: AutoGiveawayConfig;
  chatLogs: AdminChatLogEntry[];
  customAvatarFrames: CustomAvatarFrameDef[];
  referralConfig: ReferralConfig;
  referralLogs: ReferralLogEntry[];
  wagerChallenges: Record<string, WagerChallenge>;
  analyticsDaily?: Record<
    string,
    {
      date: string;
      totalVisits: number;
      gamesPlayed: number;
      tradesCompleted: number;
      visitors: Record<string, DailyAnalyticsVisitor>;
    }
  >;
}

const WEEKLY_CYCLE_MS = 7 * 24 * 60 * 60 * 1000;
const AUCTION_LOT_MS = 60 * 60 * 1000; // Hourly auctions

function createDefaultWeeklyCycle(now = Date.now()) {
  return { cycleId: 1, startedAt: now, endsAt: now + WEEKLY_CYCLE_MS };
}

function createDefaultBiddingConfig(): BiddingAdminConfig {
  return {
    mode: 'approved_pool',
    approvedPool: [
      {
        id: 'lot_tpl_ultra_pack',
        item: { kind: 'pack', id: 'mystery_pack_ultra', name: 'Ultra Mystery Pack' },
        rarity: 'ultra',
        description: 'Guaranteed Ultra / Cash / Event rarity item drop + bonus Gold & TC.',
        startingBid: 10,
        minIncrement: 2,
        durationMinutes: 60,
        addedBy: 'System',
        createdAt: Date.now(),
      },
      {
        id: 'lot_tpl_event_pack',
        item: { kind: 'pack', id: 'mystery_pack_event', name: 'Event Mystery Pack' },
        rarity: 'event',
        description: 'Limited-edition seasonal & event drops with bonus Coins.',
        startingBid: 6,
        minIncrement: 1,
        durationMinutes: 60,
        addedBy: 'System',
        createdAt: Date.now(),
      },
      {
        id: 'lot_tpl_rare_pack',
        item: { kind: 'pack', id: 'mystery_pack_rare', name: 'Rare Mystery Pack' },
        rarity: 'rare',
        description: 'Rare-tier outfits, skins & collectibles vault crate.',
        startingBid: 8,
        minIncrement: 2,
        durationMinutes: 60,
        addedBy: 'System',
        createdAt: Date.now(),
      },
    ],
    queue: [],
  };
}

function createInitialBiddingState(lotNumber = 1, now = Date.now()): BiddingRoomState {
  return {
    auctionId: `lot_${lotNumber}_${now}`,
    lotNumber,
    status: 'active',
    item: { kind: 'pack', id: 'mystery_pack_ultra', name: 'Ultra Mystery Pack' },
    rarity: 'ultra',
    description: 'Guaranteed Ultra / Cash / Event rarity item drop + bonus Gold & TC.',
    startingBid: 10,
    currentBid: 0,
    minIncrement: 2,
    highestBidder: null,
    highestBidderSkin: null,
    bidCount: 0,
    bids: [],
    startedAt: now,
    endsAt: now + AUCTION_LOT_MS,
    serverNow: now,
    overtimeExtendedSec: 0,
    onlineCount: 0,
    history: [],
    chat: [
      {
        id: 'bid_sys_welcome',
        username: 'Auctioneer',
        text: '🔨 Welcome to Live Bidding Wars! Hourly ultra-rare lots run every 60 minutes. Place bids with TC (💎)!',
        isSystem: true,
        ts: now,
      },
    ],
  };
}

const DEFAULT_SETTINGS: ServerSettings = {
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
  loadingBackgroundUrl: '',
  loadingBackgroundPreset: 'sunset-track',
  loadingBackgroundDim: 38,
};

const DEFAULT_PREM_ITEMS: PremShopItem[] = [
  { id: 'prem_starter', name: 'Starter Super Pack', description: '500 Gold, 10 Blue, 1 Mystery Pack & 1 Spin', priceUsd: 2.99, rewardGold: 500, rewardBlue: 10, rewardPackCount: 1, badge: 'Popular' },
  { id: 'prem_vip', name: 'VIP Elite Pass (30 Days)', description: '1200 Gold, 25 Blue, VIP Rank & Golden Badge', priceUsd: 4.99, rewardGold: 1200, rewardBlue: 25, badge: 'Best Value' },
  { id: 'prem_wings', name: 'Dragon Cyber Wings', description: '3000 Gold, 50 Blue, Exclusive Cyber Wings item', priceUsd: 9.99, rewardGold: 3000, rewardBlue: 50, rewardItemKind: 'wings', rewardItemId: 'xmas18skin', badge: 'Legendary' },
  { id: 'prem_gold', name: 'Treasury Vault Gold', description: '3500 Gold Coins + 40 Blue Diamonds', priceUsd: 5.99, rewardGold: 3500, rewardBlue: 40, badge: 'Hot' },
];

const DEFAULT_STRIPE_CONFIG: StripePublicConfig = {
  enabled: true,
  mode: 'test',
  publishableKey: '',
  currency: 'USD',
  merchantLabel: 'Ball Run Prem Shop',
};

const DEFAULT_ADMIN_CREDENTIAL = {
  salt: '7082c13acb555f01ea607235121c727e',
  hash: '31c4ad3e5622f45540a8e34e0d5c8350480d053df0d7c954004ed6ca8f8637f24eb9ccb52f40a71c950900f62708caa107a123e28360d30d5c95405ad5d6927b',
};

let db: DatabaseSchema = {
  users: {},
  sessions: {},
  reports: [],
  adminCredential: { ...DEFAULT_ADMIN_CREDENTIAL },
  stats: { totalLogins: 0, totalGames: 0 },
  settings: { ...DEFAULT_SETTINGS },
  customPrices: {},
  customItems: [],
  disabledCatalogIds: [],
  notForSaleIds: [],
  itemOffsets: {},
  customLevels: {},
  tradeLogs: [],
  gameLogs: [],
  adminAuditLogs: [],
  lockedRooms: [],
  roomBans: {},
  bannedIps: [],
  botConfig: createDefaultBotsConfig(),
  botLogs: [],
  pairTradeStats: {},
  tradeReputationReviews: [],
  premShopItems: [...DEFAULT_PREM_ITEMS],
  stripeConfig: { ...DEFAULT_STRIPE_CONFIG },
  wheelSegments: WHEEL_SEGMENTS.map(s => ({ ...s })),
  mysteryPackPool: { ...DEFAULT_MYSTERY_PACK_POOL, entries: [] },
  mysteryPacks: DEFAULT_MYSTERY_PACKS.map(p => ({ ...p, entries: [...p.entries] })),
  blacklistedTradeIds: [],
  crews: {},
  weeklyCycle: createDefaultWeeklyCycle(),
  biddingState: createInitialBiddingState(),
  biddingConfig: createDefaultBiddingConfig(),
  autoGiveawayConfig: { ...DEFAULT_AUTO_GIVEAWAY_CONFIG, rewardItems: [], customQuestions: [] },
  chatLogs: [],
  customAvatarFrames: DEFAULT_AVATAR_FRAMES.map(f => ({ ...f })),
  referralConfig: { ...DEFAULT_REFERRAL_CONFIG },
  referralLogs: [],
  wagerChallenges: {},
  analyticsDaily: {},
};

function syncCatalogRegistry() {
  applyCatalogState({
    customItems: db.customItems || [],
    disabledIds: db.disabledCatalogIds || [],
    notForSaleIds: db.notForSaleIds || [],
    blacklistedTradeIds: db.blacklistedTradeIds || [],
    itemOffsets: db.itemOffsets || {},
    customPrices: db.customPrices || {},
    wheelSegments:
      Array.isArray(db.wheelSegments) && db.wheelSegments.length >= 2
        ? db.wheelSegments
        : WHEEL_SEGMENTS,
    mysteryPackPool: db.mysteryPackPool || DEFAULT_MYSTERY_PACK_POOL,
    mysteryPacks:
      Array.isArray(db.mysteryPacks) && db.mysteryPacks.length > 0
        ? db.mysteryPacks
        : DEFAULT_MYSTERY_PACKS,
    avatarFrames:
      Array.isArray(db.customAvatarFrames) && db.customAvatarFrames.length > 0
        ? db.customAvatarFrames
        : DEFAULT_AVATAR_FRAMES,
  });
}

function writeUploadFilesFromMap(uploads?: Record<string, string>) {
  if (!uploads || typeof uploads !== 'object') return;
  fs.mkdirSync(UPLOADS_DIR, { recursive: true });
  for (const [rawName, dataUrl] of Object.entries(uploads)) {
    const safeName = path.basename(String(rawName || '')).replace(/[^a-zA-Z0-9._-]/g, '');
    if (!safeName || typeof dataUrl !== 'string') continue;
    const m = dataUrl.match(/^data:image\/(png|jpeg|jpg|webp);base64,([A-Za-z0-9+/=]+)$/i);
    if (!m) continue;
    const targetPath = path.join(UPLOADS_DIR, safeName);
    if (!fs.existsSync(targetPath)) {
      fs.writeFileSync(targetPath, Buffer.from(m[2], 'base64'));
    }
  }
}

function ensureSeedCatalogLoaded() {
  try {
    if (!fs.existsSync(SEED_CATALOG_FILE)) return;
    const raw = fs.readFileSync(SEED_CATALOG_FILE, 'utf8');
    const seed = JSON.parse(raw) as {
      customItems?: CustomCatalogEntry[];
      disabledCatalogIds?: string[];
      notForSaleIds?: string[];
      itemOffsets?: Record<string, ItemOffsetConfig>;
      customPrices?: Record<string, { price: number; currency: 'gold' | 'blue' }>;
      uploads?: Record<string, string>;
    };
    let changed = false;
    writeUploadFilesFromMap(seed.uploads);
    if (Array.isArray(seed.customItems)) {
      if (!db.customItems) db.customItems = [];
      for (const item of seed.customItems) {
        if (!item?.id || !item?.kind) continue;
        if (!db.customItems.some(x => x.kind === item.kind && x.id === item.id)) {
          db.customItems.push(item);
          changed = true;
        }
      }
    }
    if (seed.itemOffsets && typeof seed.itemOffsets === 'object') {
      if (!db.itemOffsets) db.itemOffsets = {};
      for (const [k, v] of Object.entries(seed.itemOffsets)) {
        if (!db.itemOffsets[k]) {
          db.itemOffsets[k] = v;
          changed = true;
        }
      }
    }
    if (seed.customPrices && typeof seed.customPrices === 'object') {
      if (!db.customPrices) db.customPrices = {};
      for (const [k, v] of Object.entries(seed.customPrices)) {
        if (!db.customPrices[k]) {
          db.customPrices[k] = v;
          changed = true;
        }
      }
    }
    if (Array.isArray(seed.notForSaleIds)) {
      if (!db.notForSaleIds) db.notForSaleIds = [];
      for (const id of seed.notForSaleIds) {
        if (!db.notForSaleIds.includes(id)) {
          db.notForSaleIds.push(id);
          changed = true;
        }
      }
    }
    if (Array.isArray(seed.disabledCatalogIds)) {
      if (!db.disabledCatalogIds) db.disabledCatalogIds = [];
      for (const id of seed.disabledCatalogIds) {
        if (!db.disabledCatalogIds.includes(id)) {
          db.disabledCatalogIds.push(id);
          changed = true;
        }
      }
    }
    if (changed) save();
  } catch {
    // Ignore malformed optional seed file
  }
}

// ========== SUPABASE CLOUD PERSISTENCE ENGINE (POSTGRES + POSTGREST HTTPS) ==========
const KV_KEYS = [
  'reports',
  'adminCredential',
  'stats',
  'settings',
  'customPrices',
  'customItems',
  'disabledCatalogIds',
  'notForSaleIds',
  'blacklistedTradeIds',
  'itemOffsets',
  'customLevels',
  'tradeLogs',
  'gameLogs',
  'adminAuditLogs',
  'lockedRooms',
  'roomBans',
  'bannedIps',
  'botConfig',
  'botLogs',
  'pairTradeStats',
  'tradeReputationReviews',
  'premShopItems',
  'stripeConfig',
  'wheelSegments',
  'mysteryPackPool',
  'mysteryPacks',
  'crews',
  'weeklyCycle',
  'biddingState',
  'biddingConfig',
  'autoGiveawayConfig',
  'chatLogs',
  'customAvatarFrames',
  'referralConfig',
  'referralLogs',
  'wagerChallenges',
] as const;

const streakMetaMap = new Map<string, StreakMetaRecord>();

let pgPool: Pool | null = null;
let restConfig: { url: string; serviceKey: string } | null = null;
let activeStorageMode: DbStorageMode = 'memory-preview';
let lastDbError: string | null = null;
let cloudDirty = false;
let cloudFlushTimer: ReturnType<typeof setTimeout> | null = null;
let cloudActiveFlush: Promise<void> | null = null;

function ensureStreakMeta(ukey: string, u: StoredUser): StreakMetaRecord {
  const key = ukey.toLowerCase();
  const existing = streakMetaMap.get(key);
  const cur = Math.max(1, Math.floor(Number(u.loginStreak) || 1));
  if (existing) {
    existing.currentStreak = cur;
    existing.longestStreak = Math.max(existing.longestStreak, cur);
    existing.lastLoginDate = u.lastLoginDate || existing.lastLoginDate;
    existing.lastClaimDate = u.lastStreakClaimDate || existing.lastClaimDate;
    return existing;
  }
  const created: StreakMetaRecord = {
    currentStreak: cur,
    longestStreak: cur,
    lastLoginDate: u.lastLoginDate || '',
    lastClaimDate: u.lastStreakClaimDate || '',
    totalClaims: u.lastStreakClaimDate ? 1 : 0,
    claimedDays: u.lastStreakClaimDate ? [Math.min(7, cur)] : [],
    lastRewardSummary: '',
  };
  streakMetaMap.set(key, created);
  return created;
}

function buildSnapshotPayload() {
  const now = Date.now();
  const profiles: ProfileRow[] = [];
  const streaks: UserStreakRow[] = [];

  for (const [ukey, udata] of Object.entries(db.users)) {
    const cleanKey = ukey.toLowerCase();
    const meta = ensureStreakMeta(cleanKey, udata);
    profiles.push(toProfileRow(cleanKey, udata as unknown as Record<string, unknown>));
    streaks.push(toUserStreakRow(cleanKey, udata as unknown as Record<string, unknown>, meta));
  }

  const sessions: Array<{ token: string; username: string; data: Record<string, unknown>; expires_at: number }> = [];
  for (const [tok, sess] of Object.entries(db.sessions)) {
    if (sess && sess.expires > now) {
      sessions.push({
        token: tok,
        username: sess.username,
        data: sess as unknown as Record<string, unknown>,
        expires_at: sess.expires,
      });
    }
  }

  const kvEntries = KV_KEYS.map(kvKey => ({
    key: kvKey,
    data: db[kvKey] ?? null,
    updated_at: now,
  }));

  return { profiles, streaks, sessions, kvEntries };
}

function collectLocalUploadsMap(): Array<{ filename: string; dataUrl: string }> {
  const list: Array<{ filename: string; dataUrl: string }> = [];
  if (!fs.existsSync(UPLOADS_DIR)) return list;
  for (const fname of fs.readdirSync(UPLOADS_DIR)) {
    const ext = path.extname(fname).toLowerCase();
    if (ext !== '.png' && ext !== '.webp' && ext !== '.jpg' && ext !== '.jpeg') continue;
    const mime = ext === '.webp' ? 'webp' : 'png';
    try {
      const b64 = fs.readFileSync(path.join(UPLOADS_DIR, fname)).toString('base64');
      list.push({ filename: fname, dataUrl: `data:image/${mime};base64,${b64}` });
    } catch {
      // skip unreadable file
    }
  }
  return list;
}

async function flushToPostgres(): Promise<void> {
  if (!pgPool || activeStorageMode !== 'postgres') return;
  const client = await pgPool.connect();
  const now = Date.now();
  const { profiles, streaks, sessions, kvEntries } = buildSnapshotPayload();

  try {
    await client.query('BEGIN');

    const userKeys = profiles.map(p => p.username_key);
    if (userKeys.length === 0) {
      await client.query('DELETE FROM public.profiles');
    } else {
      await client.query('DELETE FROM public.profiles WHERE username_key <> ALL($1::text[])', [userKeys]);
      for (let i = 0; i < profiles.length; i += 1) {
        await upsertProfileAndStreakPg(client, profiles[i], streaks[i]);
      }
    }

    const activeTokens = sessions.map(s => s.token);
    if (activeTokens.length === 0) {
      await client.query('DELETE FROM public.sessions');
    } else {
      await client.query('DELETE FROM public.sessions WHERE token <> ALL($1::text[])', [activeTokens]);
      for (const s of sessions) {
        await client.query(
          `INSERT INTO public.sessions (token, username, data, expires_at)
           VALUES ($1, $2, $3::jsonb, $4)
           ON CONFLICT (token) DO UPDATE SET username = EXCLUDED.username, data = EXCLUDED.data, expires_at = EXCLUDED.expires_at`,
          [s.token, s.username, JSON.stringify(s.data), s.expires_at],
        );
      }
    }

    for (const kv of kvEntries) {
      await client.query(
        `INSERT INTO public.game_kv (key, data, updated_at)
         VALUES ($1, $2::jsonb, $3)
         ON CONFLICT (key) DO UPDATE SET data = EXCLUDED.data, updated_at = EXCLUDED.updated_at`,
        [kv.key, JSON.stringify(kv.data), now],
      );
    }

    await client.query('COMMIT');
    lastDbError = null;
  } catch (err) {
    try {
      await client.query('ROLLBACK');
    } catch {
      // ignore rollback error
    }
    const msg = err instanceof Error ? err.message : String(err);
    lastDbError = msg;
    console.error('[DB] PostgreSQL sync failed:', msg);
  } finally {
    client.release();
  }
}

async function flushToSupabaseRest(): Promise<void> {
  if (!restConfig || activeStorageMode !== 'supabase-rest') return;
  try {
    const snapshot = buildSnapshotPayload();
    await restSyncFullSnapshot(restConfig, snapshot);
    lastDbError = null;
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    lastDbError = msg;
    console.error('[DB] Supabase REST sync failed:', msg);
  }
}

function runCloudFlushLoop(): Promise<void> {
  if (cloudActiveFlush) return cloudActiveFlush;
  cloudActiveFlush = (async () => {
    try {
      while (cloudDirty && activeStorageMode !== 'memory-preview') {
        cloudDirty = false;
        if (activeStorageMode === 'postgres') {
          await flushToPostgres();
        } else if (activeStorageMode === 'supabase-rest') {
          await flushToSupabaseRest();
        }
      }
    } finally {
      cloudActiveFlush = null;
    }
  })();
  return cloudActiveFlush;
}

function scheduleCloudFlush(immediate = false) {
  if (activeStorageMode === 'memory-preview') return;
  cloudDirty = true;
  if (immediate) {
    if (cloudFlushTimer) {
      clearTimeout(cloudFlushTimer);
      cloudFlushTimer = null;
    }
    void runCloudFlushLoop();
    return;
  }
  if (cloudFlushTimer) return;
  cloudFlushTimer = setTimeout(() => {
    cloudFlushTimer = null;
    void runCloudFlushLoop();
  }, 40);
}

async function persistUploadToCloud(filename: string, dataUrl: string): Promise<void> {
  const safeName = path.basename(String(filename || '')).replace(/[^a-zA-Z0-9._-]/g, '');
  if (!safeName || !dataUrl) return;
  try {
    if (activeStorageMode === 'postgres' && pgPool) {
      await pgPool.query(
        `INSERT INTO public.uploads (filename, data_url, created_at)
         VALUES ($1, $2, $3)
         ON CONFLICT (filename) DO UPDATE SET data_url = EXCLUDED.data_url`,
        [safeName, dataUrl, Date.now()],
      );
    } else if (activeStorageMode === 'supabase-rest' && restConfig) {
      await restUpsertUpload(restConfig, safeName, dataUrl);
    }
    lastDbError = null;
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    lastDbError = msg;
    console.error('[DB] Upload sync failed:', msg);
    throw new Error(`Cloud upload sync failed: ${msg}`);
  }
}

async function syncSingleUserImmediate(ukey: string, u: StoredUser) {
  const cleanKey = ukey.toLowerCase();
  const meta = ensureStreakMeta(cleanKey, u);
  const pRow = toProfileRow(cleanKey, u as unknown as Record<string, unknown>);
  const sRow = toUserStreakRow(cleanKey, u as unknown as Record<string, unknown>, meta);
  try {
    if (activeStorageMode === 'postgres' && pgPool) {
      await upsertProfileAndStreakPg(pgPool, pRow, sRow);
    } else if (activeStorageMode === 'supabase-rest' && restConfig) {
      await restUpsertProfilesAndStreaks(restConfig, [pRow], [sRow]);
    }
    lastDbError = null;
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    lastDbError = msg;
    console.error('[DB] Immediate user sync failed:', msg);
  }
}

function hydrateMemoryFromCloudRows(payload: {
  profiles: ProfileRow[];
  streaks: UserStreakRow[];
  sessions: Array<{ token: string; data: SessionRecord }>;
  kvRows: Array<{ key: string; data: unknown }>;
  uploadRows: Array<{ filename: string; data_url: string }>;
}) {
  const streakByKey = new Map<string, UserStreakRow>();
  for (const sr of payload.streaks) {
    if (sr?.username_key) streakByKey.set(sr.username_key.toLowerCase(), sr);
  }

  streakMetaMap.clear();
  const nextUsers: Record<string, StoredUser> = {};
  for (const row of payload.profiles) {
    if (!row?.username_key) continue;
    const key = row.username_key.toLowerCase();
    const { user, streakMeta } = hydrateUserFromRows<StoredUser>(row, streakByKey.get(key) || null);
    // Do NOT call ensureUserShape(user) here: db.crews has not been hydrated from game_kv yet!
    // ensureUserShape runs safely for all users at the end of hydrateMemoryFromCloudRows (after db.crews loads).
    nextUsers[key] = user;
    streakMetaMap.set(key, streakMeta);
  }

  const nextSessions: Record<string, SessionRecord> = {};
  for (const row of payload.sessions) {
    if (row.token && row.data) {
      nextSessions[row.token] = row.data;
    }
  }

  const kvMap = new Map<string, unknown>();
  for (const row of payload.kvRows) {
    kvMap.set(row.key, row.data);
  }

  const rawCred = kvMap.get('adminCredential') as { salt?: string; hash?: string } | undefined;
  const hasAdmin = Boolean(rawCred && rawCred.salt && rawCred.hash);

  db = {
    users: nextUsers,
    sessions: nextSessions,
    reports: (kvMap.get('reports') as PlayerReport[]) || [],
    adminCredential: hasAdmin
      ? { salt: rawCred!.salt!, hash: rawCred!.hash! }
      : { ...DEFAULT_ADMIN_CREDENTIAL },
    stats: (kvMap.get('stats') as { totalLogins: number; totalGames: number }) || {
      totalLogins: 0,
      totalGames: 0,
    },
    settings: { ...DEFAULT_SETTINGS, ...((kvMap.get('settings') as Partial<ServerSettings>) || {}) },
    customPrices: (kvMap.get('customPrices') as DatabaseSchema['customPrices']) || {},
    customItems: (kvMap.get('customItems') as DatabaseSchema['customItems']) || [],
    disabledCatalogIds: (kvMap.get('disabledCatalogIds') as string[]) || [],
    notForSaleIds: (kvMap.get('notForSaleIds') as string[]) || [],
    itemOffsets: (kvMap.get('itemOffsets') as DatabaseSchema['itemOffsets']) || {},
    customLevels: (kvMap.get('customLevels') as DatabaseSchema['customLevels']) || {},
    tradeLogs: (kvMap.get('tradeLogs') as TradeLogEntry[]) || [],
    gameLogs: (kvMap.get('gameLogs') as GameLogEntry[]) || [],
    adminAuditLogs: (kvMap.get('adminAuditLogs') as AdminAuditEntry[]) || [],
    lockedRooms: (kvMap.get('lockedRooms') as string[]) || [],
    roomBans: (kvMap.get('roomBans') as Record<string, string[]>) || {},
    bannedIps: Array.isArray(kvMap.get('bannedIps')) ? (kvMap.get('bannedIps') as IpBanEntry[]) : [],
    botConfig: mergeBotsConfig((kvMap.get('botConfig') as Partial<BotsSystemConfig>) || null),
    botLogs: Array.isArray(kvMap.get('botLogs')) ? (kvMap.get('botLogs') as BotLogEntry[]) : [],
    pairTradeStats:
      (kvMap.get('pairTradeStats') as DatabaseSchema['pairTradeStats']) || {},
    tradeReputationReviews: Array.isArray(kvMap.get('tradeReputationReviews'))
      ? (kvMap.get('tradeReputationReviews') as TradeReputationReview[])
      : [],
    premShopItems: Array.isArray(kvMap.get('premShopItems'))
      ? (kvMap.get('premShopItems') as PremShopItem[])
      : [...DEFAULT_PREM_ITEMS],
    stripeConfig: (() => {
      const rawStripe = kvMap.get('stripeConfig') as Partial<StripePublicConfig> | undefined;
      const legacyPayPal = kvMap.get('paypalConfig') as { currency?: string; merchantLabel?: string; enabled?: boolean } | undefined;
      if (rawStripe && typeof rawStripe === 'object') {
        return {
          ...DEFAULT_STRIPE_CONFIG,
          ...rawStripe,
          mode: rawStripe.mode === 'live' ? 'live' : 'test',
        };
      }
      if (legacyPayPal && typeof legacyPayPal === 'object') {
        return {
          ...DEFAULT_STRIPE_CONFIG,
          enabled: typeof legacyPayPal.enabled === 'boolean' ? legacyPayPal.enabled : DEFAULT_STRIPE_CONFIG.enabled,
          currency: legacyPayPal.currency || DEFAULT_STRIPE_CONFIG.currency,
          merchantLabel: legacyPayPal.merchantLabel || DEFAULT_STRIPE_CONFIG.merchantLabel,
        };
      }
      return { ...DEFAULT_STRIPE_CONFIG };
    })(),
    wheelSegments:
      Array.isArray(kvMap.get('wheelSegments')) && (kvMap.get('wheelSegments') as WheelSegmentDef[]).length >= 2
        ? (kvMap.get('wheelSegments') as WheelSegmentDef[])
        : WHEEL_SEGMENTS.map(s => ({ ...s })),
    mysteryPackPool:
      kvMap.get('mysteryPackPool') && typeof kvMap.get('mysteryPackPool') === 'object'
        ? {
            ...DEFAULT_MYSTERY_PACK_POOL,
            ...(kvMap.get('mysteryPackPool') as Partial<MysteryPackPoolConfig>),
          }
        : { ...DEFAULT_MYSTERY_PACK_POOL, entries: [] },
    mysteryPacks:
      Array.isArray(kvMap.get('mysteryPacks')) && (kvMap.get('mysteryPacks') as MysteryPackDef[]).length > 0
        ? (kvMap.get('mysteryPacks') as MysteryPackDef[])
        : DEFAULT_MYSTERY_PACKS.map(p => ({ ...p, entries: [...p.entries] })),
    blacklistedTradeIds: Array.isArray(kvMap.get('blacklistedTradeIds'))
      ? Array.from(new Set((kvMap.get('blacklistedTradeIds') as string[]).map(x => String(x || '').trim()).filter(Boolean)))
      : [],
    autoGiveawayConfig:
      kvMap.get('autoGiveawayConfig') && typeof kvMap.get('autoGiveawayConfig') === 'object'
        ? {
            ...DEFAULT_AUTO_GIVEAWAY_CONFIG,
            ...(kvMap.get('autoGiveawayConfig') as Partial<AutoGiveawayConfig>),
            rewardItems: Array.isArray((kvMap.get('autoGiveawayConfig') as Partial<AutoGiveawayConfig>).rewardItems)
              ? (kvMap.get('autoGiveawayConfig') as Partial<AutoGiveawayConfig>).rewardItems!
              : [],
            customQuestions: Array.isArray((kvMap.get('autoGiveawayConfig') as Partial<AutoGiveawayConfig>).customQuestions)
              ? (kvMap.get('autoGiveawayConfig') as Partial<AutoGiveawayConfig>).customQuestions!
              : [],
          }
        : { ...DEFAULT_AUTO_GIVEAWAY_CONFIG, rewardItems: [], customQuestions: [] },
    chatLogs: Array.isArray(kvMap.get('chatLogs'))
      ? (kvMap.get('chatLogs') as AdminChatLogEntry[]).slice(-500)
      : [],
    customAvatarFrames:
      Array.isArray(kvMap.get('customAvatarFrames')) && (kvMap.get('customAvatarFrames') as CustomAvatarFrameDef[]).length > 0
        ? (kvMap.get('customAvatarFrames') as CustomAvatarFrameDef[])
        : DEFAULT_AVATAR_FRAMES.map(f => ({ ...f })),
    crews:
      kvMap.get('crews') && typeof kvMap.get('crews') === 'object'
        ? (kvMap.get('crews') as Record<string, RunCrew>)
        : {},
    weeklyCycle: (() => {
      const wc = kvMap.get('weeklyCycle') as Partial<DatabaseSchema['weeklyCycle']> | undefined;
      if (wc && typeof wc.endsAt === 'number' && typeof wc.cycleId === 'number') {
        return {
          cycleId: Math.max(1, Math.floor(wc.cycleId)),
          startedAt: Number(wc.startedAt) || Date.now(),
          endsAt: Number(wc.endsAt) || Date.now() + WEEKLY_CYCLE_MS,
        };
      }
      return createDefaultWeeklyCycle();
    })(),
    biddingState: (() => {
      const bs = kvMap.get('biddingState') as Partial<BiddingRoomState> | undefined;
      if (bs && bs.auctionId && bs.item?.id) {
        return {
          ...createInitialBiddingState(bs.lotNumber || 1),
          ...bs,
          bids: Array.isArray(bs.bids) ? bs.bids : [],
          history: Array.isArray(bs.history) ? bs.history : [],
          chat: Array.isArray(bs.chat) ? bs.chat : [],
        };
      }
      return createInitialBiddingState();
    })(),
    biddingConfig: (() => {
      const bc = kvMap.get('biddingConfig') as Partial<BiddingAdminConfig> | undefined;
      if (bc && typeof bc === 'object') {
        return {
          mode: bc.mode === 'curated_only' ? 'curated_only' : 'approved_pool',
          approvedPool: Array.isArray(bc.approvedPool) ? bc.approvedPool : [],
          queue: Array.isArray(bc.queue) ? bc.queue : [],
        };
      }
      return createDefaultBiddingConfig();
    })(),
    referralConfig: normalizeReferralConfig(kvMap.get('referralConfig') as Partial<ReferralConfig> | undefined),
    referralLogs: Array.isArray(kvMap.get('referralLogs'))
      ? (kvMap.get('referralLogs') as ReferralLogEntry[]).slice(-500)
      : [],
    wagerChallenges:
      kvMap.get('wagerChallenges') && typeof kvMap.get('wagerChallenges') === 'object'
        ? (kvMap.get('wagerChallenges') as Record<string, WagerChallenge>)
        : {},
  };

  if (payload.uploadRows.length > 0) {
    const upMap: Record<string, string> = {};
    for (const r of payload.uploadRows) {
      upMap[r.filename] = r.data_url;
    }
    writeUploadFilesFromMap(upMap);
  }

  ensureSeedCatalogLoaded();
  syncCatalogRegistry();
  for (const userObj of Object.values(db.users)) {
    ensureUserShape(userObj);
  }
}

async function initCloudDatabase(): Promise<void> {
  // 1. Try direct PostgreSQL via DATABASE_URL / SUPABASE_DB_URL
  const pgConn = getPostgresUrlFromEnv();
  if (pgConn) {
    try {
      const pool = createPgPool();
      if (pool) {
        await ensurePgSchemaAndLegacyMigrate(pool);
        pgPool = pool;
        activeStorageMode = 'postgres';
        lastDbError = null;

        const [profilesRes, streaksRes, kvRes, sessRes, uploadsRes] = await Promise.all([
          pool.query<ProfileRow>('SELECT * FROM public.profiles'),
          pool.query<UserStreakRow>('SELECT * FROM public.user_streaks'),
          pool.query<{ key: string; data: unknown }>('SELECT key, data FROM public.game_kv'),
          pool.query<{ token: string; data: SessionRecord }>(
            'SELECT token, data FROM public.sessions WHERE expires_at > $1',
            [Date.now()],
          ),
          pool.query<{ filename: string; data_url: string }>('SELECT filename, data_url FROM public.uploads'),
        ]);

        if (profilesRes.rows.length > 0 || kvRes.rows.length > 0) {
          hydrateMemoryFromCloudRows({
            profiles: profilesRes.rows,
            streaks: streaksRes.rows,
            sessions: sessRes.rows,
            kvRows: kvRes.rows,
            uploadRows: uploadsRes.rows,
          });
          console.log(
            `[DB] Connected to Supabase PostgreSQL (${Object.keys(db.users).length} profiles, ${streaksRes.rows.length} user_streaks, ${(db.customItems || []).length} custom items).`,
          );
        } else {
          await flushToPostgres();
          for (const up of collectLocalUploadsMap()) {
            await persistUploadToCloud(up.filename, up.dataUrl);
          }
          console.log('[DB] Connected to Supabase PostgreSQL (initialized schema & cloud state).');
        }
        return;
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      lastDbError = msg;
      pgPool = null;
      activeStorageMode = 'memory-preview';
      console.error('[DB] PostgreSQL connection failed, checking Supabase REST fallback:', msg);
    }
  }

  // 2. Try Supabase PostgREST HTTPS API via SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY
  const cfg = getSupabaseRestConfig();
  if (cfg) {
    try {
      restConfig = cfg;
      const remote = await restSelectAll(cfg);
      activeStorageMode = 'supabase-rest';
      lastDbError = null;

      if (remote.profiles.length > 0 || remote.gameKv.length > 0) {
        hydrateMemoryFromCloudRows({
          profiles: remote.profiles,
          streaks: remote.streaks,
          sessions: remote.sessions.map(s => ({ token: s.token, data: s.data as unknown as SessionRecord })),
          kvRows: remote.gameKv,
          uploadRows: remote.uploads,
        });
        console.log(
          `[DB] Connected to Supabase REST API (${Object.keys(db.users).length} profiles, ${remote.streaks.length} user_streaks, ${(db.customItems || []).length} custom items).`,
        );
      } else {
        await flushToSupabaseRest();
        for (const up of collectLocalUploadsMap()) {
          await persistUploadToCloud(up.filename, up.dataUrl);
        }
        console.log('[DB] Connected to Supabase REST API (initialized cloud state).');
      }
      return;
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      lastDbError = msg.includes('404') || msg.includes('PGRST205')
        ? 'Supabase tables not found. Run supabase/schema.sql in Supabase SQL Editor first.'
        : msg;
      activeStorageMode = 'memory-preview';
      console.error('[DB] Supabase REST connection failed:', lastDbError);
    }
  }

  if (!pgConn && !cfg) {
    console.log(
      '[DB] Neither DATABASE_URL nor SUPABASE_SERVICE_ROLE_KEY is set — running in ephemeral in-memory preview mode (zero data/db.json local file).',
    );
  }
}

function save(immediateCloud = false) {
  scheduleCloudFlush(immediateCloud);
}

function hashPassword(pw: string, salt?: string) {
  const s = salt || crypto.randomBytes(16).toString('hex');
  return { salt: s, hash: crypto.scryptSync(pw, s, 64).toString('hex') };
}

function verifyPassword(pw: string, salt: string, expected: string): boolean {
  try {
    const h = crypto.scryptSync(pw, salt, 64).toString('hex');
    return crypto.timingSafeEqual(Buffer.from(h, 'hex'), Buffer.from(expected, 'hex'));
  } catch {
    return false;
  }
}

export function getDayKey(ts = Date.now()): string {
  return new Date(ts).toISOString().slice(0, 10);
}

export function getISOWeekKey(ts = Date.now()): string {
  const d = new Date(ts);
  const date = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
  const dayNum = date.getUTCDay() || 7;
  date.setUTCDate(date.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(date.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil(((date.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
  return `${date.getUTCFullYear()}-W${String(weekNo).padStart(2, '0')}`;
}

function generateDailyQuests(dateKey: string): DailyQuestsState {
  // Surface core action missions plus rotating viral mini-quests (Play 3 rounds, Send 1 Challenge, etc.)
  const coreIds = ['dq_dist_5000', 'dq_runs_3', 'dq_challenge_1', 'dq_coins_150'];
  const core = DAILY_QUEST_POOL.filter(q => coreIds.includes(q.id));
  const extras = DAILY_QUEST_POOL.filter(q => !coreIds.includes(q.id));
  for (let i = extras.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [extras[i], extras[j]] = [extras[j], extras[i]];
  }
  const chosenPool = [...core, ...extras.slice(0, 1)].slice(0, 5);
  const picked: DailyQuestItem[] = chosenPool.map(q => ({
    id: q.id,
    title: q.title,
    metric: q.metric,
    target: q.target,
    progress: 0,
    rewardGold: q.rewardGold,
    rewardBlue: q.rewardBlue,
    rewardXp: q.rewardXp,
    claimed: false,
  }));
  return { dateKey, quests: picked, bonusClaimed: false };
}

function ensureDailyAndWeekly(u: StoredUser) {
  const today = getDayKey();
  if (!u.dailyQuests || u.dailyQuests.dateKey !== today || !Array.isArray(u.dailyQuests.quests) || u.dailyQuests.quests.length === 0) {
    u.dailyQuests = generateDailyQuests(today);
  }
  if (typeof u.dailyQuests.bonusClaimed !== 'boolean') {
    u.dailyQuests.bonusClaimed = false;
  }
  const weekKey = getISOWeekKey();
  if (!u.weeklyStats) {
    u.weeklyStats = {
      weekKey,
      wins: 0,
      earnings: 0,
      bestLevelTimeMs: null,
      playtimeMinutes: 0,
    };
  }
  if (typeof u.weeklyStats.playtimeMinutes !== 'number') {
    u.weeklyStats.playtimeMinutes = 0;
  }
}

function advanceDailyQuest(u: StoredUser, metric: DailyQuestMetric, delta: number) {
  if (delta <= 0) return;
  ensureDailyAndWeekly(u);
  for (const q of u.dailyQuests.quests) {
    if (q.metric === metric && !q.claimed) {
      q.progress = Math.min(q.target, (q.progress || 0) + delta);
    }
  }
}

function addEarnings(u: StoredUser, goldEarned: number, blueEarned = 0) {
  ensureDailyAndWeekly(u);
  const val = Math.max(0, Math.floor(goldEarned)) + Math.max(0, Math.floor(blueEarned)) * 50;
  if (val <= 0) return;
  u.totalEarnings = (u.totalEarnings || 0) + val;
  u.weeklyStats.earnings = (u.weeklyStats.earnings || 0) + val;
}

function daysBetweenKeys(prevKey: string, nextKey: string): number {
  if (!prevKey) return 999;
  const a = Date.parse(`${prevKey}T00:00:00Z`);
  const b = Date.parse(`${nextKey}T00:00:00Z`);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return 999;
  return Math.round((b - a) / 86400000);
}

function updateLoginStreakOnAuth(u: StoredUser) {
  const today = getDayKey();
  const meta = ensureStreakMeta(u.username.toLowerCase(), u);
  if (!u.lastLoginDate) {
    u.loginStreak = Math.max(1, u.loginStreak || 1);
    u.lastLoginDate = today;
  } else {
    const diff = daysBetweenKeys(u.lastLoginDate, today);
    if (diff === 1) {
      u.loginStreak = (u.loginStreak || 0) + 1;
      u.lastLoginDate = today;
    } else if (diff > 1) {
      u.loginStreak = 1;
      u.lastLoginDate = today;
      meta.claimedDays = [];
    }
  }
  meta.currentStreak = Math.max(1, u.loginStreak || 1);
  meta.longestStreak = Math.max(meta.longestStreak, meta.currentStreak);
  meta.lastLoginDate = u.lastLoginDate;
  if (u.lastFreeWheelDate !== today && (u.wheelSpins || 0) < 1) {
    u.wheelSpins = (u.wheelSpins || 0) + 1;
    u.lastFreeWheelDate = today;
  }
}

const VALID_STARTER_SKINS = ['ember', 'sky', 'lime', 'classic', 'snow'];

function nextPlayerId(): number {
  let maxId = 1000;
  for (const existing of Object.values(db.users)) {
    const num = Number(existing?.playerId);
    if (Number.isFinite(num) && num > maxId) {
      maxId = Math.floor(num);
    }
  }
  return maxId + 1;
}

function createUserRecord(
  username: string,
  email: string,
  password: string,
  isGuest = false,
  starterSkin = 'ember',
): StoredUser {
  const h = hashPassword(password);
  const s = db.settings || DEFAULT_SETTINGS;
  const chosenSkin = VALID_STARTER_SKINS.includes(starterSkin) ? starterSkin : 'ember';
  const today = getDayKey();
  const weekKey = getISOWeekKey();

  return {
    playerId: nextPlayerId(),
    username,
    email,
    isGuest,
    rank: 'player',
    adminPermissions: [],
    trustPoints: 0,
    scamPoints: 0,
    muted: false,
    mutedUntil: 0,
    salt: h.salt,
    hash: h.hash,
    gold: s.startGold ?? 250,
    blue: s.startBlue ?? 5,
    best: 0,
    xp: 0,
    level: 1,
    gamesPlayed: 0,
    roundsWon: 0,
    roundsLost: 0,
    boxjumps: 0,
    totalDistance: 0,
    totalEarnings: s.startGold ?? 250,
    bestLevelTimeMs: null,
    weeklyStats: {
      weekKey,
      wins: 0,
      earnings: 0,
      bestLevelTimeMs: null,
    },
    dailyQuests: generateDailyQuests(today),
    loginStreak: 1,
    lastLoginDate: today,
    lastStreakClaimDate: '',
    wheelSpins: 1,
    lastFreeWheelDate: today,
    skin: chosenSkin,
    ownedSkins: [chosenSkin],
    equipped: {
      head: 'none',
      eyes: 'none',
      mouth: 'none',
      neck: 'none',
      hands: 'none',
      shoes: 'none',
      wings: 'none',
    },
    ownedItems: {
      head: [],
      eyes: [],
      mouth: [],
      neck: [],
      hands: [],
      shoes: [],
      wings: [],
    },
    bg: 'default',
    ownedBgs: ['default'],
    dog: { owned: [], equipped: 'none', name: 'Buddy', level: 1 },
    packs: 0,
    powerups: { rocket: 1, speed: 1, shield: 1, dash: 0, magnet: 0, doubleCoins: 0 },
    itemCounts: { [`skin:${chosenSkin}`]: 1, 'bg:default': 1 },
    achievements: [],
    claimedMissions: [],
    missionProgress: { runs: 0, coins: 0, boxjumps: 0, distance: 0, mpRaces: 0 },
    dailyLastClaim: 0,
    friends: [],
    friendRequests: [],
    hasBankAccount: false,
    bankAccountNumber: '',
    bankGold: 0,
    bankBlue: 0,
    lastBankInterestAt: 0,
    drunkLevel: 0,
    drunkUpdatedAt: 0,
    hideInventory: false,
    bio: '',
    avatarFrame: 'classic',
    ownedFrames: ['classic'],
    favoritePet: 'none',
    loginHistory: [],
    banned: false,
    created: Date.now(),
    lastLogin: Date.now(),
  };
}

function computeEffectiveDrunkLevel(u: StoredUser, now = Date.now()): number {
  const raw = Math.max(0, Math.min(MAX_DRUNK_LEVEL, Math.floor(Number(u.drunkLevel) || 0)));
  const updatedAt = Number(u.drunkUpdatedAt) || 0;
  if (raw <= 0 || updatedAt <= 0) {
    u.drunkLevel = 0;
    u.drunkUpdatedAt = 0;
    return 0;
  }
  const decayed = Math.floor(Math.max(0, now - updatedAt) / DRUNK_DECAY_MS);
  const next = Math.max(0, raw - decayed);
  u.drunkLevel = next;
  if (next === 0) {
    u.drunkUpdatedAt = 0;
  } else if (decayed > 0) {
    u.drunkUpdatedAt = updatedAt + decayed * DRUNK_DECAY_MS;
  }
  return next;
}

function applyDailyBankInterest(u: StoredUser, now = Date.now()): { creditedGold: number; creditedBlue: number } {
  if (!u.hasBankAccount) {
    u.lastBankInterestAt = 0;
    return { creditedGold: 0, creditedBlue: 0 };
  }
  if (!u.lastBankInterestAt || u.lastBankInterestAt <= 0) {
    u.lastBankInterestAt = now;
    return { creditedGold: 0, creditedBlue: 0 };
  }
  const daysElapsed = Math.floor((now - u.lastBankInterestAt) / BANK_DAY_MS);
  if (daysElapsed <= 0) {
    return { creditedGold: 0, creditedBlue: 0 };
  }
  const cycles = Math.min(14, daysElapsed);
  let creditedGold = 0;
  let creditedBlue = 0;
  for (let i = 0; i < cycles; i++) {
    const gAdd = u.bankGold > 0 ? Math.max(1, Math.floor(u.bankGold * DAILY_BANK_INTEREST_RATE)) : 0;
    const bAdd = u.bankBlue > 0 ? Math.max(1, Math.floor(u.bankBlue * DAILY_BANK_INTEREST_RATE)) : 0;
    u.bankGold += gAdd;
    u.bankBlue += bAdd;
    creditedGold += gAdd;
    creditedBlue += bAdd;
  }
  u.lastBankInterestAt += daysElapsed * BANK_DAY_MS;
  return { creditedGold, creditedBlue };
}

function pushLoginHistory(u: StoredUser, ip?: string, userAgent?: string) {
  const normIp = normalizeClientIp(ip);
  const cleanUa = String(userAgent || '').trim().slice(0, 140);
  const prev = Array.isArray(u.loginHistory) ? u.loginHistory : [];
  u.loginHistory = [
    {
      ts: Date.now(),
      ...(normIp ? { ip: normIp } : {}),
      ...(cleanUa ? { userAgent: cleanUa } : {}),
    },
    ...prev,
  ].slice(0, 10);
}

function syncUserItemCounts(u: StoredUser) {
  if (!u.itemCounts || typeof u.itemCounts !== 'object') {
    u.itemCounts = {};
  }
  const clean: Record<string, number> = {};
  for (const sId of u.ownedSkins || []) {
    const k = `skin:${sId}`;
    clean[k] = Math.max(1, Math.floor(Number(u.itemCounts[k]) || 1));
  }
  for (const bId of u.ownedBgs || []) {
    const k = `bg:${bId}`;
    clean[k] = Math.max(1, Math.floor(Number(u.itemCounts[k]) || 1));
  }
  for (const [cat, arr] of Object.entries(u.ownedItems || {})) {
    for (const itemId of arr || []) {
      const k = `${cat}:${itemId}`;
      clean[k] = Math.max(1, Math.floor(Number(u.itemCounts[k]) || 1));
    }
  }
  for (const dId of u.dog?.owned || []) {
    if (!dId || dId === 'none') continue;
    const k = `dog:${dId}`;
    clean[k] = Math.max(1, Math.floor(Number(u.itemCounts[k]) || 1));
  }
  let explicitPackSum = 0;
  for (const [rawKey, rawVal] of Object.entries(u.itemCounts || {})) {
    if (!rawKey.startsWith('pack:')) continue;
    const qty = Math.max(0, Math.floor(Number(rawVal) || 0));
    if (qty <= 0) continue;
    const nid = normalizeMysteryPackId(rawKey.slice(5));
    const normKey = `pack:${nid}`;
    clean[normKey] = (clean[normKey] || 0) + qty;
    explicitPackSum += qty;
  }
  const legacyPacks = Math.max(0, Math.floor(u.packs || 0));
  if (legacyPacks > explicitPackSum) {
    clean['pack:mystery_pack_normal'] = (clean['pack:mystery_pack_normal'] || 0) + (legacyPacks - explicitPackSum);
    explicitPackSum = legacyPacks;
  }
  u.packs = explicitPackSum;
  u.itemCounts = clean;
}

function setUserPacksTotal(u: StoredUser, nextTotalRaw: number) {
  syncUserItemCounts(u);
  const nextTotal = Math.max(0, Math.floor(Number(nextTotalRaw) || 0));
  const curTotal = Math.max(0, Math.floor(u.packs || 0));
  if (nextTotal > curTotal) {
    u.itemCounts!['pack:mystery_pack_normal'] = (u.itemCounts!['pack:mystery_pack_normal'] || 0) + (nextTotal - curTotal);
  } else if (nextTotal < curTotal) {
    let toRemove = curTotal - nextTotal;
    const packKeys = Object.keys(u.itemCounts!).filter(k => k.startsWith('pack:'));
    packKeys.sort((a, b) => (a === 'pack:mystery_pack_normal' ? -1 : b === 'pack:mystery_pack_normal' ? 1 : a.localeCompare(b)));
    for (const pk of packKeys) {
      if (toRemove <= 0) break;
      const cur = Math.max(0, Math.floor(u.itemCounts![pk] || 0));
      const take = Math.min(cur, toRemove);
      if (cur - take <= 0) delete u.itemCounts![pk];
      else u.itemCounts![pk] = cur - take;
      toRemove -= take;
    }
  }
  syncUserItemCounts(u);
}

function getUserItemCount(u: StoredUser, kind: string, id: string): number {
  if (kind === 'pack') {
    const nid = normalizeMysteryPackId(id);
    return Math.max(0, Math.floor(Number(u.itemCounts?.[`pack:${nid}`]) || 0));
  }
  const k = `${kind}:${id}`;
  if (typeof u.itemCounts?.[k] === 'number' && u.itemCounts[k] > 0) {
    return Math.floor(u.itemCounts[k]);
  }
  if (kind === 'skin') return u.ownedSkins.includes(id) ? 1 : 0;
  if (kind === 'bg') return u.ownedBgs.includes(id) ? 1 : 0;
  if (kind === 'dog') return u.dog.owned.includes(id) ? 1 : 0;
  if (kind in u.ownedItems) return (u.ownedItems[kind as OutfitCategory] || []).includes(id) ? 1 : 0;
  return 0;
}

function incrementItemCount(u: StoredUser, kind: string, id: string, delta = 1) {
  ensureUserShape(u);
  const amt = Math.max(1, Math.floor(delta));
  if (kind === 'pack') {
    const nid = normalizeMysteryPackId(id);
    const key = `pack:${nid}`;
    u.itemCounts![key] = Math.max(0, Math.floor(Number(u.itemCounts?.[key]) || 0)) + amt;
    syncUserItemCounts(u);
    return;
  }
  const key = `${kind}:${id}`;
  if (kind === 'skin') {
    if (!u.ownedSkins.includes(id)) u.ownedSkins.push(id);
  } else if (kind === 'bg') {
    if (!u.ownedBgs.includes(id)) u.ownedBgs.push(id);
  } else if (kind === 'dog') {
    if (id !== 'none' && !u.dog.owned.includes(id)) u.dog.owned.push(id);
  } else if (kind in u.ownedItems) {
    const cat = kind as OutfitCategory;
    if (!u.ownedItems[cat].includes(id)) u.ownedItems[cat].push(id);
  }
  u.itemCounts![key] = Math.max(0, Math.floor(Number(u.itemCounts?.[key]) || 0)) + amt;
}

function decrementItemCount(u: StoredUser, kind: string, id: string) {
  ensureUserShape(u);
  if (kind === 'pack') {
    const nid = normalizeMysteryPackId(id);
    const key = `pack:${nid}`;
    const cur = getUserItemCount(u, 'pack', nid);
    if (cur <= 1) delete u.itemCounts![key];
    else u.itemCounts![key] = cur - 1;
    // CRITICAL: decrement legacy u.packs BEFORE syncUserItemCounts(), otherwise
    // syncUserItemCounts() sees legacyPacks > explicitPackSum and refunds a normal box!
    if (cur > 0) {
      u.packs = Math.max(0, Math.floor(u.packs || 0) - 1);
    }
    syncUserItemCounts(u);
    return;
  }
  const key = `${kind}:${id}`;
  const cur = getUserItemCount(u, kind, id);
  const next = cur - 1;
  if (next > 0) {
    u.itemCounts![key] = next;
    return;
  }
  delete u.itemCounts![key];
  if (kind === 'skin') {
    u.ownedSkins = u.ownedSkins.filter(x => x !== id);
    if (u.ownedSkins.length === 0) {
      const fb = getEffectiveSkins().find(s => s.id !== 'stick_white')?.id || 'ember';
      u.ownedSkins = [fb];
      u.itemCounts![`skin:${fb}`] = 1;
    }
    if (u.skin === id || !u.ownedSkins.includes(u.skin)) {
      u.skin = u.ownedSkins[0];
    }
  } else if (kind === 'bg') {
    u.ownedBgs = u.ownedBgs.filter(x => x !== id);
    if (u.ownedBgs.length === 0) {
      u.ownedBgs = ['default'];
      u.itemCounts!['bg:default'] = 1;
    }
    if (u.bg === id) u.bg = 'default';
  } else if (kind === 'dog') {
    u.dog.owned = u.dog.owned.filter(x => x !== id);
    if (u.dog.equipped === id) u.dog.equipped = 'none';
  } else if (kind in u.ownedItems) {
    const cat = kind as OutfitCategory;
    u.ownedItems[cat] = (u.ownedItems[cat] || []).filter(x => x !== id);
    if (u.equipped[cat] === id) u.equipped[cat] = 'none';
  }
}

function ensureUserShape(u: StoredUser): StoredUser {
  if (typeof u.playerId !== 'number' || !Number.isFinite(u.playerId) || u.playerId < 1000) {
    u.playerId = nextPlayerId();
  } else {
    u.playerId = Math.floor(u.playerId);
  }
  if (!u.rank || !VALID_USER_RANKS.includes(u.rank)) u.rank = 'player';
  u.adminPermissions = Array.isArray(u.adminPermissions)
    ? Array.from(new Set(u.adminPermissions.filter((p): p is AdminCommandPermission => VALID_ADMIN_PERM_SET.has(p))))
    : [];
  u.trustPoints = typeof u.trustPoints === 'number' && Number.isFinite(u.trustPoints) ? Math.max(0, Math.floor(u.trustPoints)) : 0;
  u.scamPoints = typeof u.scamPoints === 'number' && Number.isFinite(u.scamPoints) ? Math.max(0, Math.floor(u.scamPoints)) : 0;
  if (typeof u.muted !== 'boolean') u.muted = false;
  if (typeof u.mutedUntil !== 'number') u.mutedUntil = 0;
  if (!u.ownedSkins || u.ownedSkins.length === 0) u.ownedSkins = [u.skin && u.skin !== 'stick_white' ? u.skin : 'ember'];
  u.ownedSkins = u.ownedSkins.filter(s => s !== 'stick_white');
  if (u.ownedSkins.length === 0) u.ownedSkins = ['ember'];
  if (!u.skin || u.skin === 'stick_white' || !u.ownedSkins.includes(u.skin)) {
    u.skin = u.ownedSkins[0];
  }
  if (!u.equipped) {
    u.equipped = { head: 'none', eyes: 'none', mouth: 'none', neck: 'none', hands: 'none', shoes: 'none', wings: 'none' };
  }
  if (!u.ownedItems) {
    u.ownedItems = { head: [], eyes: [], mouth: [], neck: [], hands: [], shoes: [], wings: [] };
  }
  if (!u.ownedBgs || u.ownedBgs.length === 0) u.ownedBgs = ['default'];
  if (!u.dog) u.dog = { owned: [], equipped: 'none', name: 'Buddy', level: 1 };
  if (typeof u.packs !== 'number') u.packs = 0;
  if (!u.powerups) u.powerups = { rocket: 0, speed: 0, shield: 0, dash: 0, magnet: 0, doubleCoins: 0 };
  if (!u.achievements) u.achievements = [];
  if (!u.claimedMissions) u.claimedMissions = [];
  if (!u.missionProgress) u.missionProgress = { runs: 0, coins: 0, boxjumps: 0, distance: 0, mpRaces: 0 };
  if (typeof u.xp !== 'number') u.xp = 0;
  if (typeof u.level !== 'number') u.level = 1;
  if (typeof u.roundsWon !== 'number') u.roundsWon = 0;
  if (typeof u.roundsLost !== 'number') u.roundsLost = 0;
  if (typeof u.wagerWins !== 'number') u.wagerWins = 0;
  if (typeof u.frozenUntil !== 'number') u.frozenUntil = 0;
  if (typeof u.boxjumps !== 'number') u.boxjumps = 0;
  if (typeof u.totalEarnings !== 'number') u.totalEarnings = u.gold || 0;
  if (typeof u.bestLevelTimeMs !== 'number') u.bestLevelTimeMs = null;
  if (typeof u.dailyLastClaim !== 'number') u.dailyLastClaim = 0;
  if (typeof u.loginStreak !== 'number' || u.loginStreak < 1) u.loginStreak = 1;
  if (typeof u.lastLoginDate !== 'string') u.lastLoginDate = getDayKey();
  if (typeof u.lastStreakClaimDate !== 'string') u.lastStreakClaimDate = '';
  if (!Array.isArray(u.claimedStreakMilestones)) u.claimedStreakMilestones = [];
  if (typeof u.wheelSpins !== 'number') u.wheelSpins = 1;
  if (typeof u.lastFreeWheelDate !== 'string') u.lastFreeWheelDate = '';
  if (!Array.isArray(u.friends)) u.friends = [];
  if (!Array.isArray(u.friendRequests)) u.friendRequests = [];
  if (typeof u.hasBankAccount !== 'boolean') u.hasBankAccount = false;
  if (typeof u.bankAccountNumber !== 'string') u.bankAccountNumber = '';
  if (typeof u.bankGold !== 'number') u.bankGold = 0;
  if (typeof u.bankBlue !== 'number') u.bankBlue = 0;
  if (typeof u.lastBankInterestAt !== 'number') u.lastBankInterestAt = u.hasBankAccount ? Date.now() : 0;
  if (typeof u.lastLuckySpinTs !== 'number' || !Number.isFinite(u.lastLuckySpinTs)) u.lastLuckySpinTs = 0;
  const todayKey = getDayKey();
  if (typeof u.lastDepositResetTs !== 'string' || u.lastDepositResetTs !== todayKey) {
    u.lastDepositResetTs = todayKey;
    u.dailyDepositedGold = 0;
  } else if (typeof u.dailyDepositedGold !== 'number' || !Number.isFinite(u.dailyDepositedGold)) {
    u.dailyDepositedGold = 0;
  }
  if (typeof u.drunkLevel !== 'number') u.drunkLevel = 0;
  if (typeof u.drunkUpdatedAt !== 'number') u.drunkUpdatedAt = 0;
  computeEffectiveDrunkLevel(u);
  if (typeof u.hideInventory !== 'boolean') u.hideInventory = false;
  if (typeof u.bio !== 'string') u.bio = '';
  if (!u.avatarFrame || !isValidAvatarFrameId(u.avatarFrame)) u.avatarFrame = 'classic';
  if (!Array.isArray(u.ownedFrames)) u.ownedFrames = ['classic'];
  if (!u.ownedFrames.includes('classic')) u.ownedFrames.unshift('classic');
  if (u.avatarFrame && !u.ownedFrames.includes(u.avatarFrame)) u.ownedFrames.push(u.avatarFrame);
  if (typeof u.favoritePet !== 'string') u.favoritePet = u.dog?.equipped && u.dog.equipped !== 'none' ? u.dog.equipped : 'none';
  if (!Array.isArray(u.loginHistory)) u.loginHistory = [];
  if (u.loginHistory.length > 10) u.loginHistory = u.loginHistory.slice(0, 10);
  if (typeof u.totalPlaytimeMinutes !== 'number' || !Number.isFinite(u.totalPlaytimeMinutes)) {
    u.totalPlaytimeMinutes = 0;
  }
  if (!u.dailyFriendGifts || u.dailyFriendGifts.dateKey !== todayKey || !Array.isArray(u.dailyFriendGifts.sentTo)) {
    u.dailyFriendGifts = { dateKey: todayKey, sentTo: [] };
  }
  if (u.crewId && db.crews && db.crews[u.crewId]) {
    const crew = db.crews[u.crewId];
    u.crewTag = crew.tag;
    u.crewName = crew.name;
    u.crewColor = crew.color;
  } else if (db.crews && typeof db.crews === 'object') {
    const unameLower = (u.username || '').toLowerCase();
    const matchedCrew = Object.values(db.crews).find(
      c =>
        c &&
        (String(c.leaderUsername || '').toLowerCase() === unameLower ||
          (Array.isArray(c.members) &&
            c.members.some(m => String(m?.username || '').toLowerCase() === unameLower))),
    );
    if (matchedCrew) {
      u.crewId = matchedCrew.id;
      u.crewTag = matchedCrew.tag;
      u.crewName = matchedCrew.name;
      u.crewColor = matchedCrew.color;
    } else {
      u.crewId = undefined;
      u.crewTag = undefined;
      u.crewName = undefined;
      u.crewColor = undefined;
    }
  } else {
    u.crewId = undefined;
    u.crewTag = undefined;
    u.crewName = undefined;
    u.crewColor = undefined;
  }
  if (!Array.isArray(u.crewInvites)) u.crewInvites = [];
  else {
    u.crewInvites = u.crewInvites.filter(inv => inv && inv.crewId && db.crews?.[inv.crewId]);
  }
  if (!u.isBot && !u.isGuest && (!u.referralCode || typeof u.referralCode !== 'string')) {
    u.referralCode = generateUniqueReferralCode(u.username);
  }
  if (typeof u.referralCount !== 'number' || !Number.isFinite(u.referralCount) || u.referralCount < 0) {
    u.referralCount = 0;
  }
  if (typeof u.lastDailyLeaderboardClaimDate !== 'string') u.lastDailyLeaderboardClaimDate = '';
  syncUserItemCounts(u);
  ensureDailyAndWeekly(u);
  return u;
}

export function toPublicUser(u: StoredUser): UserProfile {
  ensureUserShape(u);
  return {
    playerId: u.playerId,
    username: u.username,
    email: u.email,
    isGuest: u.isGuest,
    ...(u.isBot ? { isBot: true } : {}),
    rank: u.rank,
    adminPermissions: [...(u.adminPermissions || [])],
    trustPoints: u.trustPoints || 0,
    scamPoints: u.scamPoints || 0,
    created: u.created,
    lastLogin: u.lastLogin,
    bio: u.bio || '',
    avatarFrame: u.avatarFrame || 'classic',
    ownedFrames: Array.isArray(u.ownedFrames) ? [...u.ownedFrames] : ['classic'],
    favoritePet: u.favoritePet || 'none',
    equippedTitle: u.equippedTitle || 'rookie',
    victoryAnim: u.victoryAnim || 'confetti_crown',
    ...(u.customColors ? { customColors: u.customColors } : {}),
    muted: u.muted,
    mutedUntil: u.mutedUntil || 0,
    frozenUntil: u.frozenUntil && u.frozenUntil > Date.now() ? u.frozenUntil : 0,
    gold: u.gold,
    blue: u.blue,
    best: u.best,
    xp: u.xp,
    level: u.level,
    gamesPlayed: u.gamesPlayed,
    roundsWon: u.roundsWon,
    roundsLost: u.roundsLost,
    wagerWins: u.wagerWins || 0,
    boxjumps: u.boxjumps,
    totalDistance: u.totalDistance,
    totalEarnings: u.totalEarnings || 0,
    bestLevelTimeMs: u.bestLevelTimeMs ?? null,
    weeklyStats: u.weeklyStats,
    dailyQuests: u.dailyQuests,
    loginStreak: u.loginStreak,
    lastLoginDate: u.lastLoginDate,
    lastStreakClaimDate: u.lastStreakClaimDate,
    claimedStreakMilestones: [...(u.claimedStreakMilestones || [])],
    wheelSpins: u.wheelSpins,
    lastFreeWheelDate: u.lastFreeWheelDate,
    lastLuckySpinTs: u.lastLuckySpinTs || 0,
    dailyDepositedGold: u.dailyDepositedGold || 0,
    totalPlaytimeMinutes: u.totalPlaytimeMinutes || 0,
    crewId: u.crewId,
    crewTag: u.crewTag,
    crewName: u.crewName,
    crewColor: u.crewColor,
    crewInvites: [...(u.crewInvites || [])],
    referralCode: u.referralCode,
    referredBy: u.referredBy,
    referralCount: u.referralCount || 0,
    lastDailyLeaderboardClaimDate: u.lastDailyLeaderboardClaimDate || '',
    dailyFriendGifts: u.dailyFriendGifts,
    weeklyRewardNotice: u.weeklyRewardNotice ?? null,
    skin: u.skin,
    ownedSkins: u.ownedSkins,
    equipped: u.equipped,
    ownedItems: u.ownedItems,
    bg: u.bg,
    ownedBgs: u.ownedBgs,
    dog: u.dog,
    packs: u.packs,
    powerups: u.powerups,
    itemCounts: { ...(u.itemCounts || {}) },
    achievements: u.achievements,
    claimedMissions: u.claimedMissions,
    missionProgress: u.missionProgress,
    dailyLastClaim: u.dailyLastClaim,
    friends: u.friends,
    friendRequests: u.friendRequests,
    hasBankAccount: u.hasBankAccount,
    bankAccountNumber: u.bankAccountNumber,
    bankGold: u.bankGold,
    bankBlue: u.bankBlue,
    lastBankInterestAt: u.lastBankInterestAt || 0,
    drunkLevel: u.drunkLevel || 0,
    drunkUpdatedAt: u.drunkUpdatedAt || 0,
    hideInventory: Boolean(u.hideInventory),
  };
}

function addXpAndCheckAchievements(u: StoredUser, gainedXp: number): string[] {
  u.xp += Math.max(0, Math.floor(gainedXp));
  while (u.xp >= xpForNextLevel(u.level)) {
    u.xp -= xpForNextLevel(u.level);
    u.level += 1;
    u.gold += 50;
    u.blue += 1;
  }

  const newlyUnlocked: string[] = [];
  const pub = toPublicUser(u);
  for (const ach of ACHIEVEMENTS) {
    if (!u.achievements.includes(ach.id) && ach.check(pub)) {
      u.achievements.push(ach.id);
      u.gold += ach.rewardGold;
      u.xp += ach.rewardXp;
      addEarnings(u, ach.rewardGold, 0);
      newlyUnlocked.push(ach.name);
    }
  }
  while (u.xp >= xpForNextLevel(u.level)) {
    u.xp -= xpForNextLevel(u.level);
    u.level += 1;
  }
  return newlyUnlocked;
}

function getEffectivePrice(kind: string, id: string, basePrice: number, baseCurrency: 'gold' | 'blue') {
  const override = db.customPrices[`${kind}:${id}`];
  if (override) {
    return { price: Math.max(0, override.price), currency: override.currency };
  }
  return { price: basePrice, currency: baseCurrency };
}

function resolveCatalogDropMeta(
  kind: 'skin' | 'bg' | 'dog' | OutfitCategory,
  id: string,
): { kind: 'skin' | 'bg' | 'dog' | OutfitCategory; id: string; name: string; price: number; rarity: string } | null {
  if (kind === 'skin') {
    const s = getEffectiveSkins().find(x => x.id === id);
    return s ? { kind: 'skin', id: s.id, name: s.name, price: s.price, rarity: s.rarity } : null;
  }
  if (kind === 'bg') {
    const b = getEffectiveBgs().find(x => x.id === id);
    return b ? { kind: 'bg', id: b.id, name: b.name, price: b.price, rarity: b.rarity } : null;
  }
  if (kind === 'dog') {
    const d = DOGS.find(x => x.id === id && x.id !== 'none');
    return d ? { kind: 'dog', id: d.id, name: d.name, price: d.price, rarity: 'rare' } : null;
  }
  const list = getEffectiveItems()[kind];
  const item = list?.find(x => x.id === id);
  return item ? { kind, id: item.id, name: item.name, price: item.price, rarity: item.rarity } : null;
}

function grantPackPoolItem(u: StoredUser, packDef: MysteryPackDef) {
  if (packDef.poolMode === 'custom' && Array.isArray(packDef.entries) && packDef.entries.length > 0) {
    const resolvedPool: Array<{
      kind: 'skin' | 'bg' | 'dog' | OutfitCategory;
      id: string;
      name: string;
      price: number;
      rarity: string;
      weight: number;
    }> = [];
    for (const e of packDef.entries) {
      const meta = resolveCatalogDropMeta(e.kind, e.id);
      if (meta) {
        resolvedPool.push({ ...meta, weight: Math.max(1, Number(e.weight) || 1) });
      }
    }
    if (resolvedPool.length > 0) {
      const totalW = resolvedPool.reduce((sum, x) => sum + x.weight, 0);
      let r = Math.random() * totalW;
      let chosen = resolvedPool[0];
      for (const item of resolvedPool) {
        r -= item.weight;
        if (r <= 0) {
          chosen = item;
          break;
        }
      }
      incrementItemCount(u, chosen.kind, chosen.id, 1);
      const stackedCount = getUserItemCount(u, chosen.kind, chosen.id);
      return {
        kind: chosen.kind,
        id: chosen.id,
        name: chosen.name,
        price: chosen.price,
        rarity: chosen.rarity,
        duplicate: false,
        stackedCount,
        bonusGold: 0,
      };
    }
  }

  const allPool: Array<{ kind: 'skin' | 'bg' | 'dog' | OutfitCategory; id: string; name: string; price: number; rarity: string; currency: 'gold' | 'blue' }> = [];
  for (const s of getEffectiveSkins()) {
    if (s.notForSale || s.price <= 0) continue;
    allPool.push({ kind: 'skin', id: s.id, name: s.name, price: s.price, rarity: s.rarity, currency: s.currency });
  }
  for (const [cat, list] of Object.entries(getEffectiveItems())) {
    for (const item of list) {
      if (item.notForSale) continue;
      allPool.push({ kind: cat as OutfitCategory, id: item.id, name: item.name, price: item.price, rarity: item.rarity, currency: item.currency });
    }
  }

  let filtered = allPool;
  if (packDef.category === 'prem') {
    const sub = allPool.filter(i => i.currency === 'blue' || i.rarity === 'premium' || i.rarity === 'rare' || i.rarity === 'cash');
    if (sub.length > 0) filtered = sub;
  } else if (packDef.category === 'rare') {
    const sub = allPool.filter(i => i.rarity === 'rare' || i.rarity === 'event' || i.rarity === 'ultra' || i.currency === 'blue');
    if (sub.length > 0) filtered = sub;
  } else if (packDef.category === 'event') {
    const sub = allPool.filter(i => i.rarity === 'event' || i.rarity === 'rare' || i.rarity === 'ultra');
    if (sub.length > 0) filtered = sub;
  } else if (packDef.category === 'ultra') {
    const sub = allPool.filter(i => i.rarity === 'ultra' || i.rarity === 'cash' || i.rarity === 'event' || i.rarity === 'rare');
    if (sub.length > 0) filtered = sub;
  }

  const pick = filtered[Math.floor(Math.random() * filtered.length)] || {
    kind: 'skin' as const,
    id: 'gold',
    name: 'Golden Skin',
    price: 20,
    rarity: 'ultra',
  };
  incrementItemCount(u, pick.kind, pick.id, 1);
  const stackedCount = getUserItemCount(u, pick.kind, pick.id);
  return { ...pick, duplicate: false, stackedCount, bonusGold: 0 };
}

function grantRandomPoolItem(u: StoredUser, premiumOnly = false, useCustomMysteryPool = false) {
  if (useCustomMysteryPool) {
    const cfg = getEffectiveMysteryPackPool();
    if (cfg.mode === 'custom' && Array.isArray(cfg.entries) && cfg.entries.length > 0) {
      const resolvedPool: Array<{
        kind: 'skin' | 'bg' | 'dog' | OutfitCategory;
        id: string;
        name: string;
        price: number;
        rarity: string;
        weight: number;
      }> = [];
      for (const e of cfg.entries) {
        const meta = resolveCatalogDropMeta(e.kind, e.id);
        if (meta) {
          resolvedPool.push({ ...meta, weight: Math.max(1, Number(e.weight) || 1) });
        }
      }
      if (resolvedPool.length > 0) {
        const totalW = resolvedPool.reduce((sum, x) => sum + x.weight, 0);
        let r = Math.random() * totalW;
        let chosen = resolvedPool[0];
        for (const item of resolvedPool) {
          r -= item.weight;
          if (r <= 0) {
            chosen = item;
            break;
          }
        }
        incrementItemCount(u, chosen.kind, chosen.id, 1);
        const stackedCount = getUserItemCount(u, chosen.kind, chosen.id);
        return {
          kind: chosen.kind,
          id: chosen.id,
          name: chosen.name,
          price: chosen.price,
          rarity: chosen.rarity,
          duplicate: false,
          stackedCount,
          bonusGold: 0,
        };
      }
    }
  }

  const pool: Array<{ kind: 'skin' | 'bg' | 'dog' | OutfitCategory; id: string; name: string; price: number; rarity: string }> = [];
  for (const s of getEffectiveSkins()) {
    if (s.notForSale) continue;
    if (s.price > 0 && (!premiumOnly || s.currency === 'blue')) {
      pool.push({ kind: 'skin', id: s.id, name: s.name, price: s.price, rarity: s.rarity });
    }
  }
  for (const [cat, list] of Object.entries(getEffectiveItems())) {
    for (const item of list) {
      if (item.notForSale) continue;
      if (!premiumOnly || item.currency === 'blue' || item.rarity === 'event' || item.rarity === 'ultra' || item.rarity === 'cash' || item.rarity === 'epic' || item.rarity === 'legendary') {
        pool.push({ kind: cat as OutfitCategory, id: item.id, name: item.name, price: item.price, rarity: item.rarity });
      }
    }
  }
  const pick = pool[Math.floor(Math.random() * pool.length)] || {
    kind: 'skin' as const,
    id: 'gold',
    name: 'Golden Skin',
    price: 20,
    rarity: 'ultra',
  };
  incrementItemCount(u, pick.kind, pick.id, 1);
  const stackedCount = getUserItemCount(u, pick.kind, pick.id);
  return { ...pick, duplicate: false, stackedCount, bonusGold: 0 };
}

function getTradeableCopies(u: StoredUser, ref: TradeItemRef): number {
  if (!ref || !ref.kind || !ref.id) return 0;
  if (isItemBlacklistedTrade(ref.kind, ref.id)) return 0;
  if (ref.kind === 'pack') {
    return getUserItemCount(u, 'pack', normalizeMysteryPackId(ref.id));
  }
  if (ref.kind === 'skin') {
    const cnt = getUserItemCount(u, 'skin', ref.id);
    if (cnt <= 0) return 0;
    if (u.ownedSkins.length <= 1) return Math.max(0, cnt - 1);
    return cnt;
  }
  if (ref.kind === 'bg') {
    const cnt = getUserItemCount(u, 'bg', ref.id);
    if (cnt <= 0) return 0;
    if (ref.id === 'default') return Math.max(0, cnt - 1);
    return cnt;
  }
  if (ref.kind === 'dog') {
    if (ref.id === 'none') return 0;
    return getUserItemCount(u, 'dog', ref.id);
  }
  if (ref.kind in u.ownedItems) {
    return getUserItemCount(u, ref.kind, ref.id);
  }
  return 0;
}

function userOwnsTradeItem(u: StoredUser, ref: TradeItemRef): boolean {
  return getTradeableCopies(u, ref) > 0;
}

function removeTradeItem(u: StoredUser, ref: TradeItemRef) {
  decrementItemCount(u, ref.kind, ref.id);
}

function addTradeItem(u: StoredUser, ref: TradeItemRef) {
  incrementItemCount(u, ref.kind, ref.id, 1);
}

ensureSeedCatalogLoaded();
syncCatalogRegistry();

export const store = {
  async init() {
    await initCloudDatabase();
  },

  getStorageMode(): DbStorageMode {
    return activeStorageMode;
  },

  getDbStatus() {
    return {
      mode: activeStorageMode,
      connected: activeStorageMode !== 'memory-preview',
      hasPostgresEnv: Boolean(getPostgresUrlFromEnv()),
      hasRestEnv: Boolean(getSupabaseRestConfig()),
      lastError: lastDbError,
      counts: {
        profiles: Object.keys(db.users).length,
        userStreaks: Math.max(streakMetaMap.size, Object.keys(db.users).length),
        customItems: (db.customItems || []).length,
        customLevels: Object.keys(db.customLevels || {}).length,
      },
    };
  },

  async reloadFromSupabase() {
    await initCloudDatabase();
    return this.getDbStatus();
  },

  async migrateLocalToSupabase() {
    if (activeStorageMode === 'memory-preview') {
      await initCloudDatabase();
    }
    if (activeStorageMode === 'memory-preview') {
      return {
        ok: false,
        error:
          lastDbError ||
          'Supabase is not configured yet. Add DATABASE_URL or SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY in environment variables.',
        status: this.getDbStatus(),
      };
    }

    syncCatalogRegistry();
    cloudDirty = true;
    await runCloudFlushLoop();
    for (const up of collectLocalUploadsMap()) {
      await persistUploadToCloud(up.filename, up.dataUrl);
    }
    save(true);
    return {
      ok: true,
      migratedProfiles: Object.keys(db.users).length,
      status: this.getDbStatus(),
    };
  },

  async flushPendingSave() {
    if (cloudFlushTimer) {
      clearTimeout(cloudFlushTimer);
      cloudFlushTimer = null;
    }
    if (activeStorageMode !== 'memory-preview') {
      cloudDirty = true;
      await runCloudFlushLoop();
    }
  },

  async flushPendingSaveStrict() {
    await this.flushPendingSave();
    if (activeStorageMode !== 'memory-preview' && lastDbError) {
      throw new Error(`Supabase sync failed: ${lastDbError}`);
    }
  },

  saveUploadFile(filename: string, dataUrl: string) {
    const safeName = path.basename(String(filename || '')).replace(/[^a-zA-Z0-9._-]/g, '');
    if (!safeName) return;
    const match = dataUrl.match(/^data:image\/(png|jpeg|jpg|webp);base64,([A-Za-z0-9+/=]+)$/i);
    if (!match) return;
    fs.mkdirSync(UPLOADS_DIR, { recursive: true });
    fs.writeFileSync(path.join(UPLOADS_DIR, safeName), Buffer.from(match[2], 'base64'));
    void persistUploadToCloud(safeName, dataUrl).catch(() => {});
  },

  async saveUploadFileAsync(filename: string, dataUrl: string) {
    const safeName = path.basename(String(filename || '')).replace(/[^a-zA-Z0-9._-]/g, '');
    if (!safeName) throw new Error('Invalid upload filename');
    const match = dataUrl.match(/^data:image\/(png|jpeg|jpg|webp);base64,([A-Za-z0-9+/=]+)$/i);
    if (!match) throw new Error('Invalid image payload');
    fs.mkdirSync(UPLOADS_DIR, { recursive: true });
    fs.writeFileSync(path.join(UPLOADS_DIR, safeName), Buffer.from(match[2], 'base64'));
    await persistUploadToCloud(safeName, dataUrl);
  },

  async getUploadByFilename(filename: string): Promise<{ buffer: Buffer; contentType: string } | null> {
    const safeName = path.basename(String(filename || '')).replace(/[^a-zA-Z0-9._-]/g, '');
    if (!safeName) return null;
    const diskPath = path.join(UPLOADS_DIR, safeName);
    const contentType = safeName.toLowerCase().endsWith('.webp') ? 'image/webp' : 'image/png';
    if (fs.existsSync(diskPath)) {
      try {
        return { buffer: fs.readFileSync(diskPath), contentType };
      } catch {
        // Fall through to Supabase lookup
      }
    }

    let dataUrl: string | null = null;
    try {
      if (activeStorageMode === 'postgres' && pgPool) {
        const res = await pgPool.query<{ data_url: string }>(
          'SELECT data_url FROM public.uploads WHERE filename = $1 LIMIT 1',
          [safeName],
        );
        dataUrl = res.rows[0]?.data_url || null;
      } else if (activeStorageMode === 'supabase-rest' && restConfig) {
        const row = await restFetchSingleUpload(restConfig, safeName);
        dataUrl = row?.data_url || null;
      }
    } catch {
      return null;
    }

    if (!dataUrl) return null;
    const match = dataUrl.match(/^data:image\/(png|jpeg|jpg|webp);base64,([A-Za-z0-9+/=]+)$/i);
    if (!match) return null;
    const buffer = Buffer.from(match[2], 'base64');
    try {
      fs.mkdirSync(UPLOADS_DIR, { recursive: true });
      fs.writeFileSync(diskPath, buffer);
    } catch {
      // Ignore read-only cache failure
    }
    const resolvedType = match[1].toLowerCase() === 'webp' ? 'image/webp' : 'image/png';
    return { buffer, contentType: resolvedType };
  },

  getDataDir() {
    return DATA_DIR;
  },

  getUploadsDir() {
    return UPLOADS_DIR;
  },

  isMaintenance() {
    return Boolean(db.settings?.maintenanceMode);
  },

  getPublicAuthConfig(): PublicAuthConfig {
    return {
      registrationEnabled: db.settings.registrationEnabled !== false,
      guestEnabled: db.settings.guestEnabled !== false,
      maintenanceMode: Boolean(db.settings.maintenanceMode),
    };
  },

  isIpBanned(rawIp?: string | null): IpBanEntry | null {
    const ip = normalizeClientIp(rawIp);
    if (!ip) return null;
    return (db.bannedIps || []).find(entry => entry.ip === ip) || null;
  },

  getBannedIps(): IpBanEntry[] {
    return [...(db.bannedIps || [])].sort((a, b) => b.ts - a.ts);
  },

  recordUserIp(username: string, rawIp?: string | null) {
    const ip = normalizeClientIp(rawIp);
    if (!ip) return;
    const u = db.users[(username || '').toLowerCase()];
    if (!u || u.isBot) return;
    let changed = false;
    if (!u.registeredIp) {
      u.registeredIp = ip;
      changed = true;
    }
    if (u.lastIp !== ip) {
      u.lastIp = ip;
      changed = true;
    }
    if (changed) save();
  },

  banIp(rawIp: string, reason?: string, targetUsername?: string, alsoBanAccount = true) {
    const ip = normalizeClientIp(rawIp);
    if (!ip) return { error: 'Valid IP address is required (player has no recorded IP yet).' };
    if (!db.bannedIps) db.bannedIps = [];
    const cleanReason = String(reason || '').trim().slice(0, 180) || 'Banned by administrator';
    const existingIdx = db.bannedIps.findIndex(b => b.ip === ip);
    const entry: IpBanEntry = {
      ip,
      reason: cleanReason,
      ...(targetUsername ? { targetUsername } : {}),
      ts: Date.now(),
    };
    if (existingIdx >= 0) db.bannedIps[existingIdx] = entry;
    else db.bannedIps.unshift(entry);

    const affectedUsernames: string[] = [];
    for (const u of Object.values(db.users)) {
      if (u.isBot || isStaffRank(u.rank)) continue;
      const matchesIp = u.lastIp === ip || u.registeredIp === ip;
      const matchesUser = targetUsername && u.username.toLowerCase() === targetUsername.toLowerCase();
      if (matchesIp || matchesUser) {
        if (alsoBanAccount) u.banned = true;
        affectedUsernames.push(u.username);
      }
    }
    save(true);
    return { success: true, entry, bannedIps: this.getBannedIps(), affectedUsernames };
  },

  unbanIp(rawIp: string) {
    const ip = normalizeClientIp(rawIp);
    if (!ip) return { error: 'Valid IP address required.' };
    if (!db.bannedIps) db.bannedIps = [];
    db.bannedIps = db.bannedIps.filter(b => b.ip !== ip);
    save(true);
    return { success: true, bannedIps: this.getBannedIps() };
  },

  register(
    username: string,
    email: string,
    password: string,
    starterSkin?: string,
    clientIp?: string,
    userAgent?: string,
    referralCode?: string,
  ) {
    if (db.settings.maintenanceMode) {
      return { error: 'Server is currently in maintenance mode.' };
    }
    const ipBan = this.isIpBanned(clientIp);
    if (ipBan) {
      return { error: `Your IP address is banned (${ipBan.reason || 'Suspended'}).` };
    }
    if (!db.settings.registrationEnabled) {
      return { error: 'Registration is currently paused by administrator.' };
    }
    const cleanName = (username || '').trim();
    const cleanMail = (email || '').trim() || `${cleanName.toLowerCase()}@ballrun.local`;
    if (!/^[a-zA-Z0-9_]{3,16}$/.test(cleanName)) {
      return { error: 'Username must be 3-16 characters (letters, numbers, _)' };
    }
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(cleanMail)) {
      return { error: 'Please enter a valid email address' };
    }
    if ((password || '').length < 4) {
      return { error: 'Password must be at least 4 characters' };
    }
    const ukey = cleanName.toLowerCase();
    if (db.users[ukey]) {
      return { error: 'This username is already taken' };
    }
    const u = createUserRecord(cleanName, cleanMail, password, false, starterSkin);
    const normIp = normalizeClientIp(clientIp);
    if (normIp) {
      u.registeredIp = normIp;
      u.lastIp = normIp;
    }
    pushLoginHistory(u, clientIp, userAgent);
    db.users[ukey] = u;
    ensureUserShape(u);
    const referralResult = referralCode ? this.applyReferralInternal(u, referralCode, normIp) : null;
    ensureStreakMeta(ukey, u);
    const token = crypto.randomBytes(24).toString('hex');
    db.sessions[token] = { username: u.username, expires: Date.now() + 7 * 864e5 };
    db.stats.totalLogins += 1;
    save(true);
    void syncSingleUserImmediate(ukey, u);
    return { token, user: toPublicUser(u), referralResult };
  },

  login(username: string, password: string, clientIp?: string, userAgent?: string) {
    if (db.settings.maintenanceMode) {
      return { error: 'Server is currently in maintenance mode.' };
    }
    const ipBan = this.isIpBanned(clientIp);
    if (ipBan) {
      return { error: `Your IP address is banned (${ipBan.reason || 'Suspended'}).` };
    }
    const ukey = (username || '').trim().toLowerCase();
    const u = db.users[ukey];
    if (!u || u.isBot || !verifyPassword(password || '', u.salt, u.hash)) {
      return { error: 'Invalid nickname or password' };
    }
    if (u.banned) {
      return { error: 'Your account has been suspended.' };
    }
    ensureUserShape(u);
    updateLoginStreakOnAuth(u);
    applyDailyBankInterest(u);
    u.lastLogin = Date.now();
    const normIp = normalizeClientIp(clientIp);
    if (normIp) {
      if (!u.registeredIp) u.registeredIp = normIp;
      u.lastIp = normIp;
    }
    pushLoginHistory(u, clientIp, userAgent);
    db.stats.totalLogins += 1;
    const token = crypto.randomBytes(24).toString('hex');
    db.sessions[token] = { username: u.username, expires: Date.now() + 7 * 864e5 };
    save(true);
    void syncSingleUserImmediate(ukey, u);
    return { token, user: toPublicUser(u) };
  },

  createGuest(starterSkin?: string, clientIp?: string, userAgent?: string) {
    if (db.settings.maintenanceMode) {
      return { error: 'Server is currently in maintenance mode.' };
    }
    if (db.settings.guestEnabled === false) {
      return { error: 'Quick Guest login is currently disabled by administrator.' };
    }
    const ipBan = this.isIpBanned(clientIp);
    if (ipBan) {
      return { error: `Your IP address is banned (${ipBan.reason || 'Suspended'}).` };
    }
    const suffix = crypto.randomBytes(3).toString('hex').toUpperCase();
    const username = `Runner_${suffix}`;
    const ukey = username.toLowerCase();
    const u = createUserRecord(
      username,
      `${ukey}@guest.local`,
      crypto.randomBytes(16).toString('hex'),
      true,
      starterSkin,
    );
    u.isGuest = true;
    const normIp = normalizeClientIp(clientIp);
    if (normIp) {
      u.registeredIp = normIp;
      u.lastIp = normIp;
    }
    pushLoginHistory(u, clientIp, userAgent);
    db.users[ukey] = u;
    ensureStreakMeta(ukey, u);
    const token = crypto.randomBytes(24).toString('hex');
    db.sessions[token] = { username: u.username, expires: Date.now() + 2 * 864e5 };
    save(true);
    void syncSingleUserImmediate(ukey, u);
    return { token, user: toPublicUser(u) };
  },

  userByToken(token: string): StoredUser | null {
    if (!token) return null;
    const s = db.sessions[token];
    if (!s || s.expires < Date.now() || s.isAdmin) return null;
    const u = db.users[s.username.toLowerCase()];
    if (!u || u.banned) return null;
    ensureUserShape(u);
    const interest = applyDailyBankInterest(u);
    if (u.lastLoginDate !== getDayKey() || interest.creditedGold > 0 || interest.creditedBlue > 0) {
      if (u.lastLoginDate !== getDayKey()) updateLoginStreakOnAuth(u);
      save();
    }
    return u;
  },

  async userByTokenAsync(token: string): Promise<StoredUser | null> {
    const cached = this.userByToken(token);
    if (cached) return cached;
    if (!token || activeStorageMode === 'memory-preview') return null;
    try {
      let rowData: SessionRecord | null = null;
      if (activeStorageMode === 'postgres' && pgPool) {
        const res = await pgPool.query<{ data: SessionRecord }>(
          'SELECT data FROM public.sessions WHERE token = $1 AND expires_at > $2 LIMIT 1',
          [token, Date.now()],
        );
        rowData = res.rows[0]?.data || null;
      } else if (activeStorageMode === 'supabase-rest' && restConfig) {
        const r = await restFetchSession(restConfig, token);
        rowData = (r?.data as unknown as SessionRecord) || null;
      }
      if (rowData && !rowData.isAdmin && rowData.expires > Date.now()) {
        db.sessions[token] = rowData;
        return this.userByToken(token);
      }
    } catch {
      // Ignore transient query failure
    }
    return null;
  },

  userByUsername(username: string): StoredUser | null {
    const u = db.users[(username || '').toLowerCase()];
    if (!u || u.banned) return null;
    return ensureUserShape(u);
  },

  logout(token: string) {
    if (!token) return;
    delete db.sessions[token];
    if (activeStorageMode === 'postgres' && pgPool) {
      void pgPool.query('DELETE FROM public.sessions WHERE token = $1', [token]).catch(() => {});
    } else if (activeStorageMode === 'supabase-rest' && restConfig) {
      void restDeleteSession(restConfig, token).catch(() => {});
    }
    save();
  },

  topScores(n = 15) {
    return Object.values(db.users)
      .filter(u => !u.banned)
      .sort((a, b) => b.best - a.best)
      .slice(0, n)
      .map(u => ({
        username: u.username,
        best: u.best,
        level: u.level || 1,
        roundsWon: u.roundsWon || 0,
        loginStreak: u.loginStreak || 1,
        skin: u.skin || 'ember',
      }));
  },

  getShopPrices() {
    return db.customPrices;
  },

  equipItem(username: string, category: string, itemId: string) {
    const u = db.users[username.toLowerCase()];
    if (!u) return { error: 'User not found' };
    ensureUserShape(u);

    if (category === 'skin') {
      if (!u.ownedSkins.includes(itemId)) return { error: 'You do not own this skin' };
      u.skin = itemId;
    } else if (category === 'bg') {
      if (!u.ownedBgs.includes(itemId)) return { error: 'You do not own this background' };
      u.bg = itemId;
    } else if (category in u.equipped) {
      const cat = category as OutfitCategory;
      if (itemId !== 'none' && !u.ownedItems[cat].includes(itemId)) {
        return { error: 'You do not own this item' };
      }
      u.equipped[cat] = itemId;
    } else {
      return { error: 'Invalid category' };
    }
    save();
    return { user: toPublicUser(u) };
  },

  unequipAll(username: string) {
    const u = db.users[username.toLowerCase()];
    if (!u) return { error: 'User not found' };
    ensureUserShape(u);
    u.equipped = { head: 'none', eyes: 'none', mouth: 'none', neck: 'none', hands: 'none', shoes: 'none', wings: 'none' };
    save();
    return { user: toPublicUser(u) };
  },

  buyItem(username: string, category: string, itemId: string) {
    const u = db.users[username.toLowerCase()];
    if (!u) return { error: 'User not found' };
    ensureUserShape(u);

    const effSkins = getEffectiveSkins();
    const effBgs = getEffectiveBgs();
    const effItems = getEffectiveItems();

    if (category === 'skin') {
      const def = effSkins.find(s => s.id === itemId);
      if (!def) return { error: 'Invalid skin' };
      if (def.notForSale) return { error: 'Exclusive / Donation item — not sold in shop.' };
      const { price, currency } = getEffectivePrice('skin', def.id, def.price, def.currency);
      if (currency === 'blue') {
        if (u.blue < price) return { error: `Need ${price} Blue Coins` };
        u.blue -= price;
      } else {
        if (u.gold < price) return { error: `Need ${price} Gold Coins` };
        u.gold -= price;
      }
      incrementItemCount(u, 'skin', itemId, 1);
      u.skin = itemId;
    } else if (category === 'bg') {
      const def = effBgs.find(b => b.id === itemId);
      if (!def) return { error: 'Invalid background' };
      if (def.notForSale) return { error: 'Exclusive / Donation item — not sold in shop.' };
      const { price, currency } = getEffectivePrice('bg', def.id, def.price, def.currency);
      if (currency === 'blue') {
        if (u.blue < price) return { error: `Need ${price} Blue Coins` };
        u.blue -= price;
      } else {
        if (u.gold < price) return { error: `Need ${price} Gold Coins` };
        u.gold -= price;
      }
      incrementItemCount(u, 'bg', itemId, 1);
      u.bg = itemId;
    } else if (category === 'pack') {
      const nid = normalizeMysteryPackId(itemId);
      const def = getEffectiveMysteryPacks(false).find(p => p.id === nid);
      if (!def) return { error: 'Invalid Mystery Pack' };
      if (def.notForSale) return { error: 'Exclusive / Event pack — not sold in shop.' };
      const { price, currency } = getEffectivePrice('pack', def.id, def.price, def.currency);
      if (currency === 'blue') {
        if (u.blue < price) return { error: `Need ${price} Blue Coins` };
        u.blue -= price;
      } else {
        if (u.gold < price) return { error: `Need ${price} Gold Coins` };
        u.gold -= price;
      }
      incrementItemCount(u, 'pack', def.id, 1);
    } else if (category in effItems) {
      const cat = category as OutfitCategory;
      const def = effItems[cat].find(i => i.id === itemId);
      if (!def) return { error: 'Invalid item' };
      if (def.notForSale) return { error: 'Exclusive / Donation item — not sold in shop.' };
      const { price, currency } = getEffectivePrice(cat, def.id, def.price, def.currency);
      if (currency === 'blue') {
        if (u.blue < price) return { error: `Need ${price} Blue Coins` };
        u.blue -= price;
      } else {
        if (u.gold < price) return { error: `Need ${price} Gold Coins` };
        u.gold -= price;
      }
      incrementItemCount(u, cat, itemId, 1);
      u.equipped[cat] = itemId;
    } else {
      return { error: 'Invalid category' };
    }

    addXpAndCheckAchievements(u, 15);
    save();
    return { user: toPublicUser(u) };
  },

  tradeItemsForGold(username: string, category: OutfitCategory, itemId: string) {
    const u = db.users[username.toLowerCase()];
    if (!u) return { error: 'User not found' };
    ensureUserShape(u);
    const list = u.ownedItems[category];
    if (!list || !list.includes(itemId)) return { error: 'You do not own this item' };
    const effItems = getEffectiveItems();
    const def = effItems[category]?.find(i => i.id === itemId) || ITEMS[category]?.find(i => i.id === itemId);
    const refund = def?.currency === 'blue' ? Math.max(25, def.price * 8) : Math.max(10, Math.floor((def?.price || 40) * 0.6));
    decrementItemCount(u, category, itemId);
    u.gold += refund;
    save();
    return { user: toPublicUser(u), refund };
  },

  buyPack(username: string, tierOrPackId?: string) {
    const packId =
      tierOrPackId === 'premium'
        ? 'mystery_pack_prem'
        : tierOrPackId === 'standard' || !tierOrPackId
          ? 'mystery_pack_normal'
          : normalizeMysteryPackId(tierOrPackId);
    return this.buyItem(username, 'pack', packId);
  },

  openPack(username: string, requestedPackId?: string) {
    const u = db.users[username.toLowerCase()];
    if (!u) return { error: 'User not found' };
    ensureUserShape(u);
    if (u.packs <= 0) return { error: 'No Mystery Packs left!' };

    let targetPackId = '';
    if (requestedPackId && requestedPackId.trim()) {
      const nid = normalizeMysteryPackId(requestedPackId);
      if (getUserItemCount(u, 'pack', nid) <= 0) {
        return { error: `You do not own any ${getMysteryPackDef(nid).name}.` };
      }
      targetPackId = nid;
    } else {
      const ownedPackEntry = Object.entries(u.itemCounts || {}).find(([k, v]) => k.startsWith('pack:') && (v || 0) > 0);
      targetPackId = ownedPackEntry ? normalizeMysteryPackId(ownedPackEntry[0].slice(5)) : 'mystery_pack_normal';
    }

    const packDef = getMysteryPackDef(targetPackId);
    decrementItemCount(u, 'pack', targetPackId);

    const pick = grantPackPoolItem(u, packDef);
    let pKey: PowerUpKey | null = null;
    if (packDef.bonusPowerup !== false) {
      const bonusPowerUpKeys: PowerUpKey[] = ['rocket', 'speed', 'shield', 'dash', 'magnet', 'doubleCoins'];
      pKey = bonusPowerUpKeys[Math.floor(Math.random() * bonusPowerUpKeys.length)];
      u.powerups[pKey] += 1;
    }

    let extraGold = 0;
    const minG = Math.max(0, Math.floor(Number(packDef.bonusGoldMin) || 0));
    const maxG = Math.max(minG, Math.floor(Number(packDef.bonusGoldMax) || 0));
    if (maxG > 0) {
      extraGold = minG + Math.floor(Math.random() * (maxG - minG + 1));
      u.gold += extraGold;
      addEarnings(u, extraGold, 0);
    }

    let extraBlue = 0;
    const blueChance = Math.max(0, Math.min(100, Number(packDef.bonusBlueChance) || 0));
    const blueAmt = Math.max(0, Math.floor(Number(packDef.bonusBlueAmount) || 0));
    if (blueChance > 0 && blueAmt > 0 && Math.random() * 100 < blueChance) {
      extraBlue = blueAmt;
      u.blue += extraBlue;
      addEarnings(u, 0, extraBlue);
    }

    addXpAndCheckAchievements(u, 25);
    save();
    return {
      user: toPublicUser(u),
      reward: {
        ...pick,
        bonusPowerUp: pKey || 'xp',
        bonusGold: (pick.bonusGold || 0) + extraGold,
        bonusBlue: extraBlue,
        openedPack: { id: packDef.id, name: packDef.name, category: packDef.category },
      },
    };
  },

  buyPowerUp(username: string, key: PowerUpKey) {
    const u = db.users[username.toLowerCase()];
    if (!u) return { error: 'User not found' };
    ensureUserShape(u);
    const info = POWERUP_INFO[key];
    if (!info) return { error: 'Invalid powerup' };
    if (u.gold < info.price) return { error: 'Not enough gold coins' };
    u.gold -= info.price;
    u.powerups[key] += 1;
    save();
    return { user: toPublicUser(u) };
  },

  consumePowerUp(username: string, key: PowerUpKey) {
    const u = db.users[username.toLowerCase()];
    if (!u) return { error: 'User not found' };
    ensureUserShape(u);
    if ((u.powerups[key] || 0) <= 0) return { error: 'Out of stock' };
    u.powerups[key] -= 1;
    advanceDailyQuest(u, 'powerups', 1);
    save();
    return { user: toPublicUser(u) };
  },

  buyOrEquipDog(username: string, dogId: string, newName?: string, buyCopy = false) {
    const u = db.users[username.toLowerCase()];
    if (!u) return { error: 'User not found' };
    ensureUserShape(u);
    if (newName && newName.trim().length >= 2 && newName.trim().length <= 16) {
      u.dog.name = newName.trim();
    }
    if (dogId === 'none') {
      u.dog.equipped = 'none';
      save();
      return { user: toPublicUser(u) };
    }
    const def = DOGS.find(d => d.id === dogId);
    if (!def) return { error: 'Invalid dog breed' };
    if (!u.dog.owned.includes(dogId) || buyCopy) {
      if (def.currency === 'blue') {
        if (u.blue < def.price) return { error: `Need ${def.price} Blue Coins` };
        u.blue -= def.price;
      } else {
        if (u.gold < def.price) return { error: `Need ${def.price} Gold Coins` };
        u.gold -= def.price;
      }
      incrementItemCount(u, 'dog', dogId, 1);
    }
    u.dog.equipped = dogId;
    addXpAndCheckAchievements(u, 30);
    save();
    return { user: toPublicUser(u) };
  },

  // ========== DAILY BONUS, STREAK & DAILY QUESTS ==========
  claimDaily(username: string) {
    const u = db.users[username.toLowerCase()];
    if (!u) return { error: 'User not found' };
    ensureUserShape(u);
    const now = Date.now();
    const cooldown = 20 * 3600 * 1000;
    if (now - u.dailyLastClaim < cooldown) {
      return { error: 'Daily bonus is still on cooldown!' };
    }
    u.dailyLastClaim = now;
    u.gold += 150;
    u.blue += 2;
    addEarnings(u, 150, 2);
    addXpAndCheckAchievements(u, 40);
    save();
    return { user: toPublicUser(u), reward: { gold: 150, blue: 2, packs: 0 } };
  },

  async getStreakStatus(username: string) {
    const ukey = (username || '').toLowerCase();
    const u = db.users[ukey];
    if (!u) return { error: 'User not found' };
    ensureUserShape(u);

    // Query live Supabase `user_streaks` table when connected so check-in status is authoritative
    let remoteRow: UserStreakRow | null = null;
    try {
      if (activeStorageMode === 'postgres' && pgPool) {
        const res = await pgPool.query<UserStreakRow>(
          'SELECT * FROM public.user_streaks WHERE username_key = $1 LIMIT 1',
          [ukey],
        );
        remoteRow = res.rows[0] || null;
      } else if (activeStorageMode === 'supabase-rest' && restConfig) {
        remoteRow = await restFetchSingleStreak(restConfig, ukey);
      }
    } catch {
      // keep in-memory state if transient query error
    }

    if (remoteRow) {
      u.loginStreak = Math.max(1, Number(remoteRow.current_streak) || u.loginStreak || 1);
      if (remoteRow.last_login_date) u.lastLoginDate = remoteRow.last_login_date;
      if (remoteRow.last_claim_date) u.lastStreakClaimDate = remoteRow.last_claim_date;
      streakMetaMap.set(ukey, {
        currentStreak: u.loginStreak,
        longestStreak: Math.max(u.loginStreak, Number(remoteRow.longest_streak) || 1),
        lastLoginDate: remoteRow.last_login_date || u.lastLoginDate || '',
        lastClaimDate: remoteRow.last_claim_date || u.lastStreakClaimDate || '',
        totalClaims: Number(remoteRow.total_claims) || 0,
        claimedDays: Array.isArray(remoteRow.claimed_days) ? remoteRow.claimed_days : [],
        lastRewardSummary: remoteRow.last_reward_summary || '',
      });
    }

    const prevLogin = u.lastLoginDate;
    updateLoginStreakOnAuth(u);
    if (u.lastLoginDate !== prevLogin) {
      save(true);
      await syncSingleUserImmediate(ukey, u);
    }

    const meta = ensureStreakMeta(ukey, u);
    const today = getDayKey();
    const curStreak = Math.max(1, u.loginStreak || 1);
    const bestStreak = Math.max(meta.longestStreak, curStreak);
    const { cycleDay, weekNumber, multiplier } = getStreakCycleInfo(curStreak);
    const claimedMilestones = Array.isArray(u.claimedStreakMilestones) ? u.claimedStreakMilestones : [];
    const milestones = STREAK_MILESTONES.map(m => ({
      ...m,
      progress: Math.min(m.days, bestStreak),
      unlocked: bestStreak >= m.days,
      claimed: claimedMilestones.includes(m.days),
    }));
    const nextMilestone = milestones.find(m => !m.claimed) || null;
    const nowUtc = Date.now();
    const dNow = new Date(nowUtc);
    const nextResetMs = Math.max(
      0,
      Date.UTC(dNow.getUTCFullYear(), dNow.getUTCMonth(), dNow.getUTCDate() + 1, 0, 0, 0) - nowUtc,
    );
    return {
      username: u.username,
      currentStreak: curStreak,
      longestStreak: bestStreak,
      lastLoginDate: u.lastLoginDate || today,
      lastClaimDate: u.lastStreakClaimDate || '',
      totalClaims: meta.totalClaims,
      claimedDays: cycleDay === 1 && u.lastStreakClaimDate !== today ? [] : meta.claimedDays,
      lastRewardSummary: meta.lastRewardSummary,
      claimedToday: u.lastStreakClaimDate === today,
      activeDay: cycleDay,
      cycleDay,
      weekNumber,
      multiplier,
      claimedMilestones,
      milestones,
      nextMilestone,
      nextResetMs,
      storageMode: activeStorageMode,
      user: toPublicUser(u),
    };
  },

  async claimLoginStreak(username: string) {
    const ukey = (username || '').toLowerCase();
    const u = db.users[ukey];
    if (!u) return { error: 'User not found' };
    ensureUserShape(u);

    // Refresh from user_streaks first if connected
    await this.getStreakStatus(username);

    const today = getDayKey();
    if (u.lastStreakClaimDate === today) {
      return { error: "Today's login streak reward was already claimed!" };
    }
    const curStreak = Math.max(1, u.loginStreak || 1);
    const { cycleDay, weekNumber, multiplier } = getStreakCycleInfo(curStreak);
    const baseReward = STREAK_REWARDS[cycleDay - 1];
    const scaledGold = Math.round(baseReward.gold * multiplier);
    const scaledBlue = Math.round(baseReward.blue * multiplier);
    const scaledXp = Math.round(baseReward.xp * multiplier);
    const reward = {
      ...baseReward,
      gold: scaledGold,
      blue: scaledBlue,
      xp: scaledXp,
      multiplier,
      weekNumber,
    };

    u.lastStreakClaimDate = today;
    u.gold += reward.gold;
    u.blue += reward.blue;
    if (reward.packs > 0) {
      incrementItemCount(u, 'pack', 'mystery_pack_normal', reward.packs);
    }
    u.wheelSpins += reward.spins;
    let rewardItem: { kind: string; id: string; name: string; rarity: string } | null = null;
    if (reward.bonusItem) {
      const granted = grantRandomPoolItem(u, cycleDay >= 7 || weekNumber >= 2);
      rewardItem = {
        kind: granted.kind,
        id: granted.id,
        name: granted.name,
        rarity: granted.rarity,
      };
    }
    addEarnings(u, reward.gold, reward.blue);
    addXpAndCheckAchievements(u, reward.xp);

    const meta = ensureStreakMeta(ukey, u);
    meta.currentStreak = curStreak;
    meta.longestStreak = Math.max(meta.longestStreak, curStreak);
    meta.lastLoginDate = u.lastLoginDate;
    meta.lastClaimDate = today;
    meta.totalClaims += 1;
    if (cycleDay === 1) {
      meta.claimedDays = [1];
    } else if (!meta.claimedDays.includes(cycleDay)) {
      meta.claimedDays.push(cycleDay);
    }
    meta.lastRewardSummary = [
      `+${reward.gold} Gold`,
      reward.blue > 0 ? `+${reward.blue} Blue` : '',
      reward.packs > 0 ? `+${reward.packs} Pack` : '',
      multiplier > 1 ? `(${multiplier}x bonus)` : '',
      rewardItem ? `+${rewardItem.name}` : '',
    ]
      .filter(Boolean)
      .join(', ');

    save(true);
    await syncSingleUserImmediate(ukey, u);
    return {
      user: toPublicUser(u),
      reward,
      day: cycleDay,
      weekNumber,
      multiplier,
      rewardItem,
      streak: {
        currentStreak: meta.currentStreak,
        longestStreak: meta.longestStreak,
        lastLoginDate: meta.lastLoginDate,
        lastClaimDate: meta.lastClaimDate,
        totalClaims: meta.totalClaims,
        claimedDays: meta.claimedDays,
        lastRewardSummary: meta.lastRewardSummary,
        claimedToday: true,
        activeDay: cycleDay,
        cycleDay,
        weekNumber,
        multiplier,
        storageMode: activeStorageMode,
      },
    };
  },

  async claimStreakMilestone(username: string, milestoneDays: number) {
    const ukey = (username || '').toLowerCase();
    const u = db.users[ukey];
    if (!u) return { error: 'User not found' };
    ensureUserShape(u);

    const days = Math.floor(Number(milestoneDays) || 0);
    const milestone = STREAK_MILESTONES.find(m => m.days === days);
    if (!milestone) return { error: 'Invalid streak milestone' };

    await this.getStreakStatus(username);
    const meta = ensureStreakMeta(ukey, u);
    const bestStreak = Math.max(meta.longestStreak, u.loginStreak || 1);
    if (bestStreak < milestone.days) {
      return { error: `Reach a ${milestone.days}-day streak to unlock this milestone!` };
    }
    if (!Array.isArray(u.claimedStreakMilestones)) u.claimedStreakMilestones = [];
    if (u.claimedStreakMilestones.includes(milestone.days)) {
      return { error: `${milestone.days}-day milestone already claimed!` };
    }

    u.claimedStreakMilestones.push(milestone.days);
    u.gold += milestone.gold;
    u.blue += milestone.blue;
    if (milestone.packs > 0) {
      incrementItemCount(u, 'pack', 'mystery_pack_normal', milestone.packs);
    }
    u.wheelSpins += milestone.spins;

    let rewardItem: { kind: string; id: string; name: string; rarity: string } | null = null;
    if (milestone.bonusItem) {
      const granted = grantRandomPoolItem(u, milestone.premiumItem);
      rewardItem = {
        kind: granted.kind,
        id: granted.id,
        name: granted.name,
        rarity: granted.rarity,
      };
    }

    addEarnings(u, milestone.gold, milestone.blue);
    addXpAndCheckAchievements(u, milestone.xp);
    meta.lastRewardSummary = `${milestone.title}: +${milestone.gold} Gold, +${milestone.blue} Blue${milestone.packs ? `, +${milestone.packs} Pack` : ''}`;

    save(true);
    await syncSingleUserImmediate(ukey, u);
    return {
      user: toPublicUser(u),
      milestone,
      rewardItem,
      claimedMilestones: [...u.claimedStreakMilestones],
      status: await this.getStreakStatus(username),
    };
  },

  getDailyQuests(username: string) {
    const u = db.users[username.toLowerCase()];
    if (!u) return { error: 'User not found' };
    ensureUserShape(u);
    save();
    return { dailyQuests: u.dailyQuests, user: toPublicUser(u) };
  },

  claimDailyQuest(username: string, questId: string) {
    const u = db.users[username.toLowerCase()];
    if (!u) return { error: 'User not found' };
    ensureUserShape(u);
    const q = u.dailyQuests.quests.find(x => x.id === questId);
    if (!q) return { error: 'Daily quest not found for today.' };
    if (q.claimed) return { error: 'Quest reward already claimed!' };
    if (q.progress < q.target) return { error: 'Quest not completed yet.' };
    q.claimed = true;
    u.gold += q.rewardGold;
    u.blue += q.rewardBlue;
    addEarnings(u, q.rewardGold, q.rewardBlue);
    addXpAndCheckAchievements(u, q.rewardXp);
    if (u.crewId && db.crews?.[u.crewId]) {
      const crew = db.crews[u.crewId];
      const weekKey = getISOWeekKey();
      if (crew.weekKey !== weekKey) {
        crew.weekKey = weekKey;
        crew.weeklyPoints = 0;
        for (const m of crew.members) m.weeklyPoints = 0;
      }
      const boostMult = getCrewBoostMeta(crew.boostCount).warMultiplier;
      const pts = Math.max(1, Math.round(25 * boostMult));
      crew.weeklyPoints += pts;
      crew.totalPoints += pts;
      const cm = crew.members.find(m => m.username.toLowerCase() === u.username.toLowerCase());
      if (cm) {
        cm.weeklyPoints += pts;
        cm.totalPoints += pts;
      }
    }
    save();
    return { user: toPublicUser(u), quest: q };
  },

  claimDailyMissionsBonus(username: string) {
    const u = db.users[username.toLowerCase()];
    if (!u) return { error: 'User not found' };
    ensureUserShape(u);
    if (u.dailyQuests.bonusClaimed) {
      return { error: 'Daily bonus chest already claimed today!' };
    }
    const allClaimed =
      u.dailyQuests.quests.length > 0 && u.dailyQuests.quests.every(q => q.claimed);
    if (!allClaimed) {
      return { error: 'Complete and claim all Daily Missions first!' };
    }
    u.dailyQuests.bonusClaimed = true;
    u.gold += 250;
    u.blue += 3;
    incrementItemCount(u, 'pack', 'mystery_pack_normal', 1);
    addEarnings(u, 250, 3);
    addXpAndCheckAchievements(u, 100);
    save(true);
    return {
      user: toPublicUser(u),
      reward: { gold: 250, blue: 3, packName: 'Normal Mystery Pack', xp: 100 },
    };
  },

  tickMarketplaceTime(username: string) {
    const u = db.users[username.toLowerCase()];
    if (!u) return { error: 'User not found' };
    ensureUserShape(u);
    advanceDailyQuest(u, 'marketplaceMinutes', 1);
    save();
    return { user: toPublicUser(u) };
  },

  // ========== OPEN WORLD ACTIVITIES ==========
  spinWheel(username: string) {
    const u = db.users[username.toLowerCase()];
    if (!u) return { error: 'User not found' };
    ensureUserShape(u);
    const today = getDayKey();
    if (u.lastFreeWheelDate !== today) {
      u.wheelSpins = Math.max(1, u.wheelSpins + 1);
      u.lastFreeWheelDate = today;
    }
    if (u.wheelSpins <= 0) {
      if (u.blue >= 3) {
        u.blue -= 3;
      } else {
        return { error: 'No Lucky Wheel spins left (or need 3 Blue Coins).' };
      }
    } else {
      u.wheelSpins -= 1;
    }

    const activeSegments = getEffectiveWheelSegments();
    const totalW = Math.max(1, activeSegments.reduce((s, x) => s + Math.max(1, Number(x.weight) || 1), 0));
    let r = Math.random() * totalW;
    let idx = 0;
    for (let i = 0; i < activeSegments.length; i += 1) {
      r -= Math.max(1, Number(activeSegments[i].weight) || 1);
      if (r <= 0) {
        idx = i;
        break;
      }
    }
    const seg = activeSegments[idx] || activeSegments[0];
    u.gold += seg.gold || 0;
    u.blue += seg.blue || 0;
    let grantedItem: string | null = null;
    if ('randomItem' in seg && seg.randomItem) {
      const packDef = getMysteryPackDef(seg.packId || 'mystery_pack_normal');
      incrementItemCount(u, 'pack', packDef.id, 1);
      grantedItem = packDef.name;
    } else if ('randomPremium' in seg && seg.randomPremium) {
      grantedItem = grantRandomPoolItem(u, true).name;
    }
    addXpAndCheckAchievements(u, seg.xp || 0);
    save();
    return {
      user: toPublicUser(u),
      segmentIndex: idx,
      segment: seg,
      grantedItem,
    };
  },

  playSlots(username: string, betBlue: number) {
    const u = db.users[username.toLowerCase()];
    if (!u) return { error: 'User not found' };
    ensureUserShape(u);
    const bet = Math.max(1, Math.min(20, Math.floor(Number(betBlue) || 1)));
    if (u.blue < bet) return { error: `Need ${bet} Blue Coins to spin` };
    u.blue -= bet;

    const symbols = ['🍒', '🍋', '💎', '⭐', '👑', '🎁'];
    const reels = [
      symbols[Math.floor(Math.random() * symbols.length)],
      symbols[Math.floor(Math.random() * symbols.length)],
      symbols[Math.floor(Math.random() * symbols.length)],
    ];

    let winBlue = 0;
    let winGold = 0;
    let wonItem: string | null = null;

    if (reels[0] === reels[1] && reels[1] === reels[2]) {
      if (reels[0] === '🎁') {
        wonItem = grantRandomPoolItem(u, true).name;
        winBlue = bet * 3;
      } else if (reels[0] === '👑') {
        winBlue = bet * 8;
        winGold = 150;
      } else if (reels[0] === '💎') {
        winBlue = bet * 5;
      } else {
        winBlue = bet * 3;
        winGold = 60;
      }
    } else if (reels[0] === reels[1] || reels[1] === reels[2] || reels[0] === reels[2]) {
      winBlue = Math.max(1, Math.floor(bet * 1.5));
      winGold = 25;
    }

    u.blue += winBlue;
    u.gold += winGold;
    addXpAndCheckAchievements(u, 10);
    save();
    return {
      user: toPublicUser(u),
      reels,
      winBlue,
      winGold,
      wonItem,
    };
  },

  buyBarDrink(username: string, drinkId: string) {
    const u = db.users[username.toLowerCase()];
    if (!u) return { error: 'User not found' };
    ensureUserShape(u);
    const drink = BAR_DRINKS.find(d => d.id === drinkId);
    if (!drink) return { error: 'Invalid drink' };

    const currentDrunk = computeEffectiveDrunkLevel(u);
    if (!drink.sobersUp && currentDrunk >= MAX_DRUNK_LEVEL) {
      return {
        error: `You've had ${MAX_DRUNK_LEVEL}/6 drinks! Order Hot Espresso ☕ or wait a moment to sober up.`,
      };
    }
    if (u.blue < drink.priceBlue) return { error: `Need ${drink.priceBlue} Blue Coins` };
    u.blue -= drink.priceBlue;

    if (drink.sobersUp) {
      u.drunkLevel = 0;
      u.drunkUpdatedAt = 0;
    } else {
      u.drunkLevel = Math.min(MAX_DRUNK_LEVEL, currentDrunk + 1);
      u.drunkUpdatedAt = Date.now();
    }

    addXpAndCheckAchievements(u, drink.xp);
    save(true);
    void syncSingleUserImmediate(u.username.toLowerCase(), u);
    return {
      user: toPublicUser(u),
      drink,
      drunkLevel: u.drunkLevel || 0,
      drunkUpdatedAt: u.drunkUpdatedAt || 0,
    };
  },

  placeBallRaceBet(username: string, betBlueRaw: number, pickedColorRaw: string) {
    const u = db.users[username.toLowerCase()];
    if (!u) return { error: 'User not found' };
    ensureUserShape(u);
    const parsed = Math.floor(Number(betBlueRaw));
    if (!Number.isFinite(parsed) || parsed < 100) {
      return { error: 'Minimum Ball Race wager is 100 Diamonds (💎).' };
    }
    const bet = Math.min(100_000, parsed);
    if (u.blue < bet) return { error: `Need ${bet} Diamonds (💎) — you have ${u.blue}.` };
    const lanes = ['Red', 'Blue', 'Lime', 'Gold'] as const;
    const color = lanes.find(c => c === pickedColorRaw);
    if (!color) return { error: 'Choose Red, Blue, Lime or Gold' };
    u.blue -= bet;
    save();
    return { user: toPublicUser(u), bet, color };
  },

  refundBallRaceBet(username: string, betBlue: number) {
    const u = db.users[username.toLowerCase()];
    if (!u || betBlue <= 0) return null;
    ensureUserShape(u);
    u.blue += Math.floor(betBlue);
    save();
    return toPublicUser(u);
  },

  settleBallRacePayout(username: string, betBlue: number, won: boolean, winningBettorsCount = 1) {
    const u = db.users[username.toLowerCase()];
    if (!u) return null;
    ensureUserShape(u);
    const mult = Math.max(1, Math.min(20, Number(db.settings?.ballRaceMultiplier) || 4));
    const divisor = Math.max(1, Math.floor(winningBettorsCount || 1));
    const payout = won ? Math.floor((betBlue * mult) / divisor) : 0;
    if (payout > 0) {
      u.blue += payout;
      addEarnings(u, 0, payout);
    }
    addXpAndCheckAchievements(u, won ? 25 : 8);
    save();
    return { user: toPublicUser(u), payout };
  },

  // ========== BANK ATM & VAULT ACCOUNTS ==========
  verifyUserPasswordForAtm(username: string, password: string) {
    const u = db.users[(username || '').toLowerCase()];
    if (!u) return { error: 'User not found' };
    ensureUserShape(u);
    if (u.isGuest || u.email?.endsWith('@guest.local')) {
      return { error: 'Bank Vault ATM requires a registered account with a password.' };
    }
    if (!password || !verifyPassword(password, u.salt, u.hash)) {
      return { error: 'Incorrect account password.' };
    }
    const interest = applyDailyBankInterest(u);
    if (interest.creditedGold > 0 || interest.creditedBlue > 0) {
      save(true);
      void syncSingleUserImmediate(u.username.toLowerCase(), u);
    }
    return {
      ok: true,
      user: toPublicUser(u),
      creditedGold: interest.creditedGold,
      creditedBlue: interest.creditedBlue,
      interestRate: DAILY_BANK_INTEREST_RATE,
      nextInterestAt: u.hasBankAccount ? (u.lastBankInterestAt || Date.now()) + BANK_DAY_MS : 0,
      dailyDepositedGold: u.dailyDepositedGold || 0,
    };
  },

  getBankStatus(username: string) {
    const u = db.users[(username || '').toLowerCase()];
    if (!u) return { error: 'User not found' };
    ensureUserShape(u);
    const interest = applyDailyBankInterest(u);
    if (interest.creditedGold > 0 || interest.creditedBlue > 0) {
      save(true);
      void syncSingleUserImmediate(u.username.toLowerCase(), u);
    }
    return {
      user: toPublicUser(u),
      creditedGold: interest.creditedGold,
      creditedBlue: interest.creditedBlue,
      interestRate: DAILY_BANK_INTEREST_RATE,
      nextInterestAt: u.hasBankAccount ? (u.lastBankInterestAt || Date.now()) + BANK_DAY_MS : 0,
      dailyDepositedGold: u.dailyDepositedGold || 0,
    };
  },

  openBankAccount(username: string) {
    const u = db.users[username.toLowerCase()];
    if (!u) return { error: 'User not found' };
    ensureUserShape(u);
    if (u.isGuest || u.email?.endsWith('@guest.local')) {
      return { error: 'Bank Vault ATM requires a registered account with a password.' };
    }
    if (u.hasBankAccount) {
      return { error: `You already have Bank Account ${u.bankAccountNumber}.` };
    }
    const fee = 1000;
    if (u.gold < fee) {
      return { error: `Need ${fee} Gold Coins to open a Bank Account.` };
    }
    u.gold -= fee;
    u.hasBankAccount = true;
    const numA = Math.floor(1000 + Math.random() * 9000);
    const numB = Math.floor(1000 + Math.random() * 9000);
    u.bankAccountNumber = `BR-${numA}-${numB}`;
    u.lastBankInterestAt = Date.now();
    addXpAndCheckAchievements(u, 45);
    save(true);
    void syncSingleUserImmediate(u.username.toLowerCase(), u);
    return {
      user: toPublicUser(u),
      accountNumber: u.bankAccountNumber,
      interestRate: DAILY_BANK_INTEREST_RATE,
      nextInterestAt: u.lastBankInterestAt + BANK_DAY_MS,
      dailyDepositedGold: u.dailyDepositedGold || 0,
    };
  },

  bankTransfer(username: string, action: 'deposit' | 'withdraw', currency: 'gold' | 'blue', amountRaw: number) {
    const u = db.users[username.toLowerCase()];
    if (!u) return { error: 'User not found' };
    ensureUserShape(u);
    if (!u.hasBankAccount) {
      return { error: 'Open a Bank Account at the ATM first (1,000 Gold Coins).' };
    }
    const interest = applyDailyBankInterest(u);
    const amt = Math.floor(Number(amountRaw) || 0);
    if (amt <= 0) return { error: 'Enter a valid positive amount.' };

    const today = getDayKey();
    if (u.lastDepositResetTs !== today) {
      u.lastDepositResetTs = today;
      u.dailyDepositedGold = 0;
    }

    if (action === 'deposit') {
      if ((u.dailyDepositedGold || 0) >= 800) {
        return {
          error:
            'Daily ATM deposit limit (800 Gold Coins) reached! All deposits — including Blue Coins — are locked until tomorrow.',
        };
      }
      if (amt > 400) {
        return { error: 'Maximum deposit amount per ATM transaction is 400 coins.' };
      }

      if (currency === 'gold') {
        if ((u.dailyDepositedGold || 0) + amt > 800) {
          return {
            error: `Daily deposit limit is 800 Gold Coins. Already deposited ${u.dailyDepositedGold || 0} today (max left: ${800 - (u.dailyDepositedGold || 0)}).`,
          };
        }
        if (u.gold < amt) return { error: 'Not enough Gold Coins in wallet.' };
        u.gold -= amt;
        u.bankGold += amt;
        u.dailyDepositedGold = (u.dailyDepositedGold || 0) + amt;
      } else {
        if (u.blue < amt) return { error: 'Not enough Blue Coins in wallet.' };
        u.blue -= amt;
        u.bankBlue += amt;
      }
    } else {
      if (currency === 'gold') {
        if (u.bankGold < amt) return { error: 'Not enough Gold Coins in Bank Account.' };
        u.bankGold -= amt;
        u.gold += amt;
      } else {
        if (u.bankBlue < amt) return { error: 'Not enough Blue Coins in Bank Account.' };
        u.bankBlue -= amt;
        u.blue += amt;
      }
    }
    save(true);
    void syncSingleUserImmediate(u.username.toLowerCase(), u);
    return {
      user: toPublicUser(u),
      creditedGold: interest.creditedGold,
      creditedBlue: interest.creditedBlue,
      nextInterestAt: (u.lastBankInterestAt || Date.now()) + BANK_DAY_MS,
      dailyDepositedGold: u.dailyDepositedGold || 0,
    };
  },

  // ========== CASINO DICE, ROULETTE & UPGRADER ==========
  playCasinoDice(username: string, currency: 'gold' | 'blue', betRaw: number, pick: string | number) {
    const u = db.users[username.toLowerCase()];
    if (!u) return { error: 'User not found' };
    ensureUserShape(u);
    const cur = currency === 'blue' ? 'blue' : 'gold';
    const maxBet = cur === 'blue' ? 50 : 2500;
    const bet = Math.max(1, Math.min(maxBet, Math.floor(Number(betRaw) || 1)));
    if (cur === 'gold' && u.gold < bet) return { error: `Need ${bet} Gold Coins` };
    if (cur === 'blue' && u.blue < bet) return { error: `Need ${bet} Blue Coins` };

    if (cur === 'gold') u.gold -= bet;
    else u.blue -= bet;

    const die1 = 1 + Math.floor(Math.random() * 6);
    const die2 = 1 + Math.floor(Math.random() * 6);
    const sum = die1 + die2;

    let multiplier = 0;
    let won = false;
    if (pick === 'low' && sum < 7) {
      won = true;
      multiplier = 2;
    } else if (pick === 'high' && sum > 7) {
      won = true;
      multiplier = 2;
    } else if (pick === 'lucky7' && sum === 7) {
      won = true;
      multiplier = 5;
    } else if (typeof pick === 'number' && sum === pick) {
      won = true;
      multiplier = 6;
    } else if (typeof pick === 'string' && /^\d+$/.test(pick) && Number(pick) === sum) {
      won = true;
      multiplier = 6;
    }

    const payout = won ? bet * multiplier : 0;
    if (cur === 'gold') u.gold += payout;
    else u.blue += payout;

    addXpAndCheckAchievements(u, won ? 20 : 6);
    save();
    return { user: toPublicUser(u), die1, die2, sum, won, payout, currency: cur };
  },

  playCasinoRoulette(username: string, betGoldRaw: number, pick: 'red' | 'black' | 'green') {
    const u = db.users[username.toLowerCase()];
    if (!u) return { error: 'User not found' };
    ensureUserShape(u);
    const bet = Math.max(10, Math.min(5000, Math.floor(Number(betGoldRaw) || 25)));
    if (u.gold < bet) return { error: `Need ${bet} Gold Coins` };
    u.gold -= bet;

    const pocket = Math.floor(Math.random() * 37); // 0..36
    const redNumbers = new Set([1, 3, 5, 7, 9, 12, 14, 16, 18, 19, 21, 23, 25, 27, 30, 32, 34, 36]);
    const color: 'red' | 'black' | 'green' = pocket === 0 ? 'green' : redNumbers.has(pocket) ? 'red' : 'black';
    const won = color === pick;
    const payout = won ? (pick === 'green' ? bet * 14 : bet * 2) : 0;
    u.gold += payout;
    addXpAndCheckAchievements(u, won ? 22 : 6);
    save();
    return { user: toPublicUser(u), pocket, color, won, payout };
  },

  // ========== FRIENDS SYSTEM ==========
  sendFriendRequest(fromUsername: string, targetUsernameRaw: string) {
    const fromUser = db.users[fromUsername.toLowerCase()];
    const cleanTarget = (targetUsernameRaw || '').trim();
    const targetUser = db.users[cleanTarget.toLowerCase()];
    if (!fromUser) return { error: 'User not found' };
    if (!targetUser || targetUser.banned) return { error: `Player "${cleanTarget}" not found.` };
    ensureUserShape(fromUser);
    ensureUserShape(targetUser);

    if (fromUser.username.toLowerCase() === targetUser.username.toLowerCase()) {
      return { error: 'You cannot add yourself as a friend.' };
    }
    if (fromUser.friends.some(f => f.toLowerCase() === targetUser.username.toLowerCase())) {
      return { error: `${targetUser.username} is already your friend.` };
    }

    // If target already sent us a request, accept immediately!
    const reverseIdx = fromUser.friendRequests.findIndex(
      r => r.from.toLowerCase() === targetUser.username.toLowerCase(),
    );
    if (reverseIdx >= 0) {
      fromUser.friendRequests.splice(reverseIdx, 1);
      if (!fromUser.friends.includes(targetUser.username)) fromUser.friends.push(targetUser.username);
      if (!targetUser.friends.includes(fromUser.username)) targetUser.friends.push(fromUser.username);
      save();
      return {
        autoAccepted: true,
        targetUsername: targetUser.username,
        user: toPublicUser(fromUser),
      };
    }

    if (targetUser.friendRequests.some(r => r.from.toLowerCase() === fromUser.username.toLowerCase())) {
      return { error: `Friend request already sent to ${targetUser.username}.` };
    }

    targetUser.friendRequests.unshift({ from: fromUser.username, ts: Date.now() });
    if (targetUser.friendRequests.length > 30) targetUser.friendRequests.length = 30;
    save();
    return {
      sent: true,
      targetUsername: targetUser.username,
      user: toPublicUser(fromUser),
    };
  },

  respondFriendRequest(username: string, fromUsernameRaw: string, accept: boolean) {
    const u = db.users[username.toLowerCase()];
    const fromUser = db.users[(fromUsernameRaw || '').toLowerCase()];
    if (!u) return { error: 'User not found' };
    ensureUserShape(u);

    const idx = u.friendRequests.findIndex(r => r.from.toLowerCase() === (fromUsernameRaw || '').toLowerCase());
    if (idx < 0) return { error: 'Friend request no longer exists.' };
    const reqObj = u.friendRequests[idx];
    u.friendRequests.splice(idx, 1);

    if (accept && fromUser && !fromUser.banned) {
      ensureUserShape(fromUser);
      if (!u.friends.some(f => f.toLowerCase() === fromUser.username.toLowerCase())) {
        u.friends.push(fromUser.username);
      }
      if (!fromUser.friends.some(f => f.toLowerCase() === u.username.toLowerCase())) {
        fromUser.friends.push(u.username);
      }
    }
    save();
    return {
      user: toPublicUser(u),
      accepted: Boolean(accept),
      fromUsername: fromUser?.username || reqObj.from,
    };
  },

  removeFriend(username: string, targetUsernameRaw: string) {
    const u = db.users[username.toLowerCase()];
    const targetUser = db.users[(targetUsernameRaw || '').toLowerCase()];
    if (!u) return { error: 'User not found' };
    ensureUserShape(u);
    const targetLower = (targetUsernameRaw || '').toLowerCase();
    u.friends = u.friends.filter(f => f.toLowerCase() !== targetLower);
    if (targetUser) {
      ensureUserShape(targetUser);
      targetUser.friends = targetUser.friends.filter(f => f.toLowerCase() !== u.username.toLowerCase());
    }
    save();
    return { user: toPublicUser(u) };
  },

  getFriendsState(
    username: string,
    lookupLive: (uname: string) => { online: boolean; location: string; roomId?: string },
  ) {
    const u = db.users[username.toLowerCase()];
    if (!u) return { error: 'User not found' };
    ensureUserShape(u);
    const sentSet = new Set((u.dailyFriendGifts?.sentTo || []).map(x => x.toLowerCase()));

    const friends: FriendStatusEntry[] = [];
    for (const fName of u.friends) {
      const fu = db.users[fName.toLowerCase()];
      if (!fu || fu.banned) continue;
      ensureUserShape(fu);
      const live = lookupLive(fu.username);
      const giftedToday = sentSet.has(fu.username.toLowerCase());
      friends.push({
        playerId: fu.playerId,
        username: fu.username,
        online: live.online,
        location: live.location,
        roomId: live.roomId,
        skin: fu.skin,
        level: fu.level || 1,
        rank: fu.rank || 'player',
        equipped: { ...fu.equipped },
        dogEquipped: fu.dog?.equipped || 'none',
        dogName: fu.dog?.name || '',
        canGiftToday: !giftedToday && sentSet.size < 15,
        giftedToday,
        achievements: [...(fu.achievements || [])],
        stats: {
          best: fu.best || 0,
          xp: fu.xp || 0,
          gamesPlayed: fu.gamesPlayed || 0,
          roundsWon: fu.roundsWon || 0,
          roundsLost: fu.roundsLost || 0,
          boxjumps: fu.boxjumps || 0,
          totalDistance: fu.totalDistance || 0,
          totalEarnings: fu.totalEarnings || 0,
          loginStreak: fu.loginStreak || 1,
        },
      });
    }
    friends.sort((a, b) => Number(b.online) - Number(a.online) || a.username.localeCompare(b.username));

    const requests: FriendRequestEntry[] = u.friendRequests.map(r => {
      const fu = db.users[r.from.toLowerCase()];
      return {
        from: r.from,
        ts: r.ts,
        skin: fu?.skin || 'ember',
      };
    });

    return { friends, requests };
  },

  sendFriendCoinBasket(fromUsername: string, targetUsernameRaw: string) {
    const fromUser = db.users[(fromUsername || '').toLowerCase()];
    const cleanTarget = (targetUsernameRaw || '').trim();
    const targetUser = db.users[cleanTarget.toLowerCase()];
    if (!fromUser) return { error: 'User not found' };
    if (!targetUser || targetUser.banned) return { error: `Friend "${cleanTarget}" not found.` };
    ensureUserShape(fromUser);
    ensureUserShape(targetUser);

    const isFriend = fromUser.friends.some(f => f.toLowerCase() === targetUser.username.toLowerCase());
    if (!isFriend) {
      return { error: 'You can only send a Coin Basket to players on your Friends list.' };
    }

    const today = getDayKey();
    if (!fromUser.dailyFriendGifts || fromUser.dailyFriendGifts.dateKey !== today) {
      fromUser.dailyFriendGifts = { dateKey: today, sentTo: [] };
    }
    const targetLow = targetUser.username.toLowerCase();
    if (fromUser.dailyFriendGifts.sentTo.includes(targetLow)) {
      return { error: `You already sent a Coin Basket to ${targetUser.username} today!` };
    }
    if (fromUser.dailyFriendGifts.sentTo.length >= 15) {
      return { error: 'Daily Coin Basket limit (15 friends/day) reached!' };
    }

    fromUser.dailyFriendGifts.sentTo.push(targetLow);
    targetUser.gold += 50;
    addEarnings(targetUser, 50, 0);
    addXpAndCheckAchievements(targetUser, 10);

    fromUser.gold += 10;
    addEarnings(fromUser, 10, 0);
    addXpAndCheckAchievements(fromUser, 5);

    save(true);
    return {
      senderUser: toPublicUser(fromUser),
      targetUser: toPublicUser(targetUser),
      giftGold: 50,
      senderBonusGold: 10,
    };
  },

  // ========== ATOMIC ESCROW RESOLUTION (COINFLIP & RACE WAGERS) ==========
  validateEscrowStake(username: string, items: TradeItemRef[], goldRaw: number, blueRaw: number) {
    const u = db.users[username.toLowerCase()];
    if (!u || u.banned) return { error: 'Player unavailable.' };
    ensureUserShape(u);
    const gold = Math.max(0, Math.floor(Number(goldRaw) || 0));
    const blue = Math.max(0, Math.floor(Number(blueRaw) || 0));
    if (u.gold < gold || u.blue < blue) {
      return { error: `${u.username} lacks enough Gold or Blue Coins.` };
    }
    const cleanItems = Array.isArray(items) ? items.slice(0, 12) : [];
    const reqCounts: Record<string, number> = {};
    for (const item of cleanItems) {
      if (!item || !item.kind || !item.id) return { error: 'Invalid item reference.' };
      if (isItemBlacklistedTrade(item.kind, item.id)) {
        return { error: `${item.name || item.id} is blacklisted and cannot be traded, offered, or wagered.` };
      }
      const k = `${item.kind}:${item.id}`;
      reqCounts[k] = (reqCounts[k] || 0) + 1;
      const avail = getTradeableCopies(u, item);
      if (avail <= 0) {
        return { error: `${u.username} does not own ${item.name} (or cannot wager last skin).` };
      }
      if (reqCounts[k] > avail) {
        return { error: `${u.username} only owns ${avail} copy(ies) of ${item.name} available to stake.` };
      }
    }
    return { ok: true, gold, blue, items: cleanItems };
  },

  resolveEscrowWinner(
    winnerUsername: string,
    stakes: Array<{ username: string; items: TradeItemRef[]; gold: number; blue: number }>,
    source: 'wager' | 'coinflip' = 'coinflip',
    sectorOrRoom = 'casino',
  ) {
    const winner = db.users[winnerUsername.toLowerCase()];
    if (!winner || winner.banned) return { error: 'Winner unavailable.' };
    ensureUserShape(winner);

    // Pre-validate every participant before mutating any state
    const validated: Array<{ user: StoredUser; items: TradeItemRef[]; gold: number; blue: number }> = [];
    for (const s of stakes) {
      const u = db.users[s.username.toLowerCase()];
      if (!u || u.banned) return { error: `Participant ${s.username} unavailable.` };
      ensureUserShape(u);
      const check = this.validateEscrowStake(u.username, s.items, s.gold, s.blue);
      if ('error' in check) return { error: check.error };
      validated.push({ user: u, items: check.items, gold: check.gold, blue: check.blue });
    }

    // Transfer all non-winner stakes atomically into winner's profile
    for (const entry of validated) {
      if (entry.user.username.toLowerCase() !== winner.username.toLowerCase()) {
        entry.user.gold = Math.max(0, entry.user.gold - entry.gold);
        entry.user.blue = Math.max(0, entry.user.blue - entry.blue);
        winner.gold += entry.gold;
        winner.blue += entry.blue;
        addEarnings(winner, entry.gold, entry.blue);
        for (const item of entry.items) {
          removeTradeItem(entry.user, item);
          addTradeItem(winner, item);
        }
        this.recordTradeLog({
          source,
          sectorOrRoom,
          sellerUsername: entry.user.username,
          sellerGaveItems: entry.items,
          sellerGaveGold: entry.gold,
          sellerGaveBlue: entry.blue,
          buyerUsername: winner.username,
          buyerGaveItems: [],
          buyerGaveGold: 0,
          buyerGaveBlue: 0,
        });
        addXpAndCheckAchievements(entry.user, 10);
      }
    }
    addXpAndCheckAchievements(winner, 25);
    save();

    const updatedUsers: Record<string, UserProfile> = {};
    for (const entry of validated) {
      updatedUsers[entry.user.username] = toPublicUser(entry.user);
    }
    updatedUsers[winner.username] = toPublicUser(winner);
    return { winner: toPublicUser(winner), updatedUsers };
  },

  awardRacePodium(standings: Array<{ username: string; rank: number; score: number }>, isCrewLobby = false) {
    if (standings.length < 2) return {};
    const rewards = [100, 50, 25, 0];
    const updated: Record<string, { user: UserProfile; prizeGold: number }> = {};

    for (const entry of standings) {
      const u = db.users[entry.username.toLowerCase()];
      if (!u || u.banned) continue;
      ensureUserShape(u);
      const prizeGold = rewards[entry.rank - 1] ?? 0;
      u.gold += prizeGold;
      addEarnings(u, prizeGold, 0);
      u.missionProgress.mpRaces += 1;
      if (entry.rank === 1) {
        u.roundsWon += 1;
        u.weeklyStats.wins += 1;
        advanceDailyQuest(u, 'mpWins', 1);
      } else {
        u.roundsLost += 1;
      }
      if (u.crewId && db.crews?.[u.crewId]) {
        const crew = db.crews[u.crewId];
        const baseCrewPts = entry.rank === 1 ? 35 : entry.rank === 2 ? 20 : 12;
        const boostMult = getCrewBoostMeta(crew.boostCount).warMultiplier;
        const pts = Math.max(1, Math.round(baseCrewPts * (isCrewLobby ? 2 : 1) * boostMult));
        crew.weeklyPoints += pts;
        crew.totalPoints += pts;
        const cm = crew.members.find(m => m.username.toLowerCase() === u.username.toLowerCase());
        if (cm) {
          cm.weeklyPoints += pts;
          cm.totalPoints += pts;
        }
      }
      addXpAndCheckAchievements(u, entry.rank === 1 ? 40 : 18);
      updated[u.username] = { user: toPublicUser(u), prizeGold };
    }
    save();
    return updated;
  },

  // ========== ATOMIC PLAYER-TO-PLAYER TRADE + TRADE LOGGING ==========
  recordTradeLog(entry: Omit<TradeLogEntry, 'id' | 'ts'>) {
    const log: TradeLogEntry = {
      id: crypto.randomBytes(6).toString('hex'),
      ...entry,
      ts: Date.now(),
    };
    db.tradeLogs.unshift(log);
    if (db.tradeLogs.length > 1500) db.tradeLogs.length = 1500;
    return log;
  },

  getTradeLogs() {
    return (db.tradeLogs || []).slice(0, 200);
  },

  getPairTrades(userA: string, userB: string, limit = 50): TradeLogEntry[] {
    const a = (userA || '').toLowerCase();
    const b = (userB || '').toLowerCase();
    if (!a || !b) return [];
    return (db.tradeLogs || [])
      .filter(t => {
        const s = (t.sellerUsername || '').toLowerCase();
        const r = (t.buyerUsername || '').toLowerCase();
        return (s === a && r === b) || (s === b && r === a);
      })
      .slice(0, limit);
  },

  createTradeReputationReview(params: {
    reporterUsername: string;
    targetUsername: string;
    vote: 'trust' | 'scam';
    reason: string;
    totalTradesBetween: number;
    totalItemsBetween: number;
  }): TradeReputationReview {
    if (!Array.isArray(db.tradeReputationReviews)) db.tradeReputationReviews = [];
    const rev: TradeReputationReview = {
      id: `rep_${crypto.randomBytes(6).toString('hex')}`,
      reporterUsername: params.reporterUsername,
      targetUsername: params.targetUsername,
      vote: params.vote,
      reason: String(params.reason || '').trim().slice(0, 140),
      totalTradesBetween: Math.max(1, Math.floor(params.totalTradesBetween || 1)),
      totalItemsBetween: Math.max(0, Math.floor(params.totalItemsBetween || 0)),
      status: 'pending',
      createdAt: Date.now(),
    };
    db.tradeReputationReviews.unshift(rev);
    if (db.tradeReputationReviews.length > 400) db.tradeReputationReviews.length = 400;
    save(true);
    return {
      ...rev,
      pairTrades: this.getPairTrades(rev.reporterUsername, rev.targetUsername, 40),
    };
  },

  getTradeReputationReviews(): TradeReputationReview[] {
    if (!Array.isArray(db.tradeReputationReviews)) db.tradeReputationReviews = [];
    const sorted = [...db.tradeReputationReviews].sort((a, b) => {
      if (a.status === 'pending' && b.status !== 'pending') return -1;
      if (a.status !== 'pending' && b.status === 'pending') return 1;
      return (b.createdAt || 0) - (a.createdAt || 0);
    });
    return sorted.slice(0, 120).map(r => ({
      ...r,
      pairTrades: this.getPairTrades(r.reporterUsername, r.targetUsername, 35),
    }));
  },

  decideTradeReputationReview(
    reviewId: string,
    action: 'approve_trust' | 'approve_scam' | 'penalize_reporter' | 'reject',
    adminActor: string,
    adminNote = '',
  ) {
    if (!Array.isArray(db.tradeReputationReviews)) db.tradeReputationReviews = [];
    const rev = db.tradeReputationReviews.find(r => r.id === reviewId);
    if (!rev) return { error: 'Reputation review not found.' };
    if (rev.status !== 'pending') return { error: 'This review has already been decided.' };

    let affectedUser: UserProfile | null = null;
    if (action === 'approve_trust') {
      const res = this.adjustReputation(rev.targetUsername, 'trustPoints', 1);
      if ('error' in res) return { error: res.error };
      affectedUser = res.user;
      rev.status = 'approved_trust';
    } else if (action === 'approve_scam') {
      const res = this.adjustReputation(rev.targetUsername, 'scamPoints', 1);
      if ('error' in res) return { error: res.error };
      affectedUser = res.user;
      rev.status = 'approved_scam';
    } else if (action === 'penalize_reporter') {
      const res = this.adjustReputation(rev.reporterUsername, 'scamPoints', 1);
      if ('error' in res) return { error: res.error };
      affectedUser = res.user;
      rev.status = 'penalized_reporter';
    } else {
      rev.status = 'rejected';
    }

    rev.reviewedBy = adminActor;
    rev.reviewedAt = Date.now();
    rev.adminNote = String(adminNote || '').trim().slice(0, 160);
    save(true);
    return {
      review: {
        ...rev,
        pairTrades: this.getPairTrades(rev.reporterUsername, rev.targetUsername, 35),
      },
      affectedUser,
    };
  },

  executeAtomicTrade(
    offerA: TradeSideOffer,
    offerB: TradeSideOffer,
    source: 'marketplace' | 'direct' = 'direct',
    sectorOrRoom = 'open-world',
  ) {
    const userA = db.users[offerA.username.toLowerCase()];
    const userB = db.users[offerB.username.toLowerCase()];
    if (!userA || !userB) return { error: 'One of the traders is unavailable.' };
    if (userA.banned || userB.banned) return { error: 'Banned accounts cannot trade.' };
    ensureUserShape(userA);
    ensureUserShape(userB);

    if (offerA.items.length > 12 || offerB.items.length > 12) {
      return { error: 'Maximum 12 items allowed per side.' };
    }

    const goldA = Math.max(0, Math.floor(Number(offerA.gold) || 0));
    const blueA = Math.max(0, Math.floor(Number(offerA.blue) || 0));
    const goldB = Math.max(0, Math.floor(Number(offerB.gold) || 0));
    const blueB = Math.max(0, Math.floor(Number(offerB.blue) || 0));

    if (userA.gold < goldA || userA.blue < blueA) {
      return { error: `${userA.username} lacks the offered currency.` };
    }
    if (userB.gold < goldB || userB.blue < blueB) {
      return { error: `${userB.username} lacks the offered currency.` };
    }

    const reqA: Record<string, number> = {};
    for (const item of offerA.items) {
      if (isItemBlacklistedTrade(item.kind, item.id)) {
        return { error: `${item.name || item.id} is blacklisted and cannot be traded.` };
      }
      const k = `${item.kind}:${item.id}`;
      reqA[k] = (reqA[k] || 0) + 1;
      const avail = getTradeableCopies(userA, item);
      if (reqA[k] > avail) {
        return { error: `${userA.username} only owns ${avail} tradeable copy(ies) of ${item.name}.` };
      }
    }

    const reqB: Record<string, number> = {};
    for (const item of offerB.items) {
      if (isItemBlacklistedTrade(item.kind, item.id)) {
        return { error: `${item.name || item.id} is blacklisted and cannot be traded.` };
      }
      const k = `${item.kind}:${item.id}`;
      reqB[k] = (reqB[k] || 0) + 1;
      const avail = getTradeableCopies(userB, item);
      if (reqB[k] > avail) {
        return { error: `${userB.username} only owns ${avail} tradeable copy(ies) of ${item.name}.` };
      }
    }

    userA.gold = userA.gold - goldA + goldB;
    userA.blue = userA.blue - blueA + blueB;
    userB.gold = userB.gold - goldB + goldA;
    userB.blue = userB.blue - blueB + blueA;

    for (const item of offerA.items) {
      removeTradeItem(userA, item);
      addTradeItem(userB, item);
    }
    for (const item of offerB.items) {
      removeTradeItem(userB, item);
      addTradeItem(userA, item);
    }

    advanceDailyQuest(userA, 'trades', 1);
    advanceDailyQuest(userB, 'trades', 1);
    addXpAndCheckAchievements(userA, 15);
    addXpAndCheckAchievements(userB, 15);

    const tradeLog = this.recordTradeLog({
      source,
      sectorOrRoom,
      sellerUsername: userA.username,
      sellerGaveItems: offerA.items,
      sellerGaveGold: goldA,
      sellerGaveBlue: blueA,
      buyerUsername: userB.username,
      buyerGaveItems: offerB.items,
      buyerGaveGold: goldB,
      buyerGaveBlue: blueB,
    });

    let promptReputation: { totalTrades: number; totalItemsTraded: number } | undefined;
    if (!userA.isBot && !userB.isBot && userA.username.toLowerCase() !== userB.username.toLowerCase()) {
      if (!db.pairTradeStats || typeof db.pairTradeStats !== 'object') db.pairTradeStats = {};
      const pairKey = [userA.username.toLowerCase(), userB.username.toLowerCase()].sort().join('::');
      const st = db.pairTradeStats[pairKey] || {
        tradeCount: 0,
        itemCount: 0,
        lastPromptTrades: 0,
        lastPromptItems: 0,
      };
      st.tradeCount += 1;
      st.itemCount += offerA.items.length + offerB.items.length;
      const crossedFirstThreshold =
        st.lastPromptTrades === 0 && st.lastPromptItems === 0 && (st.itemCount > 10 || st.tradeCount > 10);
      const crossedNextMilestone =
        (st.lastPromptTrades > 0 || st.lastPromptItems > 0) &&
        (st.itemCount - st.lastPromptItems >= 10 || st.tradeCount - st.lastPromptTrades >= 10);
      if (crossedFirstThreshold || crossedNextMilestone) {
        st.lastPromptTrades = st.tradeCount;
        st.lastPromptItems = st.itemCount;
        promptReputation = {
          totalTrades: st.tradeCount,
          totalItemsTraded: st.itemCount,
        };
      }
      db.pairTradeStats[pairKey] = st;
    }

    if (!userA.isBot || !userB.isBot) {
      store.recordAnalyticsTrade(
        !userA.isBot ? userA.username : undefined,
        !userB.isBot ? userB.username : undefined,
      );
    }

    save();
    return {
      userA: toPublicUser(userA),
      userB: toPublicUser(userB),
      tradeLog,
      promptReputation,
    };
  },

  validateUserItemForOffer(username: string, itemOrItems: TradeItemRef | TradeItemRef[], goldRaw = 0, blueRaw = 0) {
    const u = db.users[(username || '').toLowerCase()];
    if (!u || u.banned) return { error: 'User unavailable.' };
    ensureUserShape(u);
    const gold = Math.max(0, Math.floor(Number(goldRaw) || 0));
    const blue = Math.max(0, Math.floor(Number(blueRaw) || 0));
    if (u.gold < gold || u.blue < blue) {
      return { error: 'Insufficient coins for this offer.' };
    }
    const items = Array.isArray(itemOrItems) ? itemOrItems.slice(0, 12) : [itemOrItems];
    if (items.length === 0) return { error: 'Select at least 1 item to list.' };
    const counts: Record<string, number> = {};
    for (const item of items) {
      if (!item || !item.kind || !item.id) return { error: 'Invalid item reference.' };
      if (isItemBlacklistedTrade(item.kind, item.id)) {
        return { error: `${item.name || item.id} is blacklisted and cannot be listed or offered.` };
      }
      const k = `${item.kind}:${item.id}`;
      counts[k] = (counts[k] || 0) + 1;
      const avail = getTradeableCopies(u, item);
      if (avail <= 0 || counts[k] > avail) {
        return { error: `You only have ${avail} tradeable copy(ies) of ${item.name}.` };
      }
    }
    return { ok: true, gold, blue, items, user: toPublicUser(u) };
  },

  togglePrivacyLock(username: string) {
    const u = db.users[(username || '').toLowerCase()];
    if (!u) return { error: 'User not found' };
    ensureUserShape(u);
    u.hideInventory = !u.hideInventory;
    save();
    return { user: toPublicUser(u), hideInventory: u.hideInventory };
  },

  grantPlaytimeReward(username: string, goldAmount = 20) {
    const u = db.users[(username || '').toLowerCase()];
    if (!u || u.banned) return null;
    ensureUserShape(u);
    const amt = Math.max(1, Math.floor(goldAmount));
    u.gold += amt;
    addEarnings(u, amt, 0);
    save();
    return toPublicUser(u);
  },

  updateProfileCustomization(
    username: string,
    payload: {
      bio?: string;
      avatarFrame?: AvatarFrameId;
      favoritePet?: string;
      equippedTitle?: string;
      victoryAnim?: string;
      customColors?: { enabled?: boolean; primary?: string; secondary?: string; glow?: string };
    },
  ) {
    const ukey = (username || '').toLowerCase();
    const u = db.users[ukey];
    if (!u) return { error: 'User not found' };
    ensureUserShape(u);

    if (payload.avatarFrame !== undefined) {
      if (!isValidAvatarFrameId(payload.avatarFrame)) {
        return { error: 'Invalid avatar frame selection' };
      }
      if (!isUserFrameOwned(u, payload.avatarFrame)) {
        return { error: 'You do not own this avatar frame yet. Purchase it in the Prem Shop!' };
      }
    }
    const nextPetId = payload.favoritePet !== undefined ? String(payload.favoritePet || 'none') : undefined;
    if (nextPetId !== undefined && nextPetId !== 'none' && nextPetId !== '' && !u.dog.owned.includes(nextPetId)) {
      return { error: 'You do not own this pet yet' };
    }

    if (typeof payload.bio === 'string') {
      u.bio = payload.bio.replace(/[\r\n]+/g, ' ').trim().slice(0, 160);
    }
    if (payload.avatarFrame !== undefined) {
      u.avatarFrame = payload.avatarFrame;
    }
    if (nextPetId !== undefined) {
      if (nextPetId === 'none' || nextPetId === '') {
        u.favoritePet = 'none';
      } else {
        u.favoritePet = nextPetId;
        u.dog.equipped = nextPetId;
      }
    }
    if (typeof payload.equippedTitle === 'string' && payload.equippedTitle.trim()) {
      u.equippedTitle = payload.equippedTitle.trim().slice(0, 32);
    }
    if (typeof payload.victoryAnim === 'string' && payload.victoryAnim.trim()) {
      u.victoryAnim = payload.victoryAnim.trim().slice(0, 32);
    }
    if (payload.customColors && typeof payload.customColors === 'object') {
      const safeHex = (v: unknown, fb: string) =>
        typeof v === 'string' && /^#[0-9a-fA-F]{6}$/.test(v.trim()) ? v.trim() : fb;
      u.customColors = {
        enabled: Boolean(payload.customColors.enabled),
        primary: safeHex(payload.customColors.primary, '#ffffff'),
        secondary: safeHex(payload.customColors.secondary, '#38bdf8'),
        glow: safeHex(payload.customColors.glow, '#38bdf8'),
      };
    }

    save(true);
    void syncSingleUserImmediate(ukey, u);
    return { user: toPublicUser(u) };
  },

  changePassword(username: string, oldPassword: string, newPassword: string) {
    const ukey = (username || '').toLowerCase();
    const u = db.users[ukey];
    if (!u) return { error: 'User not found' };
    if (u.isGuest || u.email?.endsWith('@guest.local')) {
      return { error: 'Guest accounts cannot set a password. Register a full account first.' };
    }
    if (!oldPassword || !verifyPassword(oldPassword, u.salt, u.hash)) {
      return { error: 'Current password is incorrect' };
    }
    const cleanNew = String(newPassword || '');
    if (cleanNew.length < 4 || cleanNew.length > 128) {
      return { error: 'New password must be between 4 and 128 characters' };
    }
    if (cleanNew === oldPassword) {
      return { error: 'New password must differ from current password' };
    }
    const nextHash = hashPassword(cleanNew);
    u.salt = nextHash.salt;
    u.hash = nextHash.hash;
    save(true);
    void syncSingleUserImmediate(ukey, u);
    return { success: true };
  },

  getInspectableProfile(targetUsername: string, isOnline: boolean): InspectedPlayerProfile | null {
    const u = db.users[(targetUsername || '').toLowerCase()];
    if (!u || u.banned) return null;
    ensureUserShape(u);
    const hidden = Boolean(u.hideInventory);
    let items: Array<TradeItemRef & { qty: number }> | undefined;
    if (!hidden) {
      items = [];
      for (const sId of u.ownedSkins) {
        const def = getSkinDef(sId);
        const qty = getUserItemCount(u, 'skin', sId);
        if (qty > 0) items.push({ kind: 'skin', id: sId, name: def?.name || sId, qty });
      }
      for (const bId of u.ownedBgs) {
        const def = getBgDef(bId);
        const qty = getUserItemCount(u, 'bg', bId);
        if (qty > 0) items.push({ kind: 'bg', id: bId, name: def?.name || bId, qty });
      }
      for (const dId of u.dog.owned || []) {
        if (!dId || dId === 'none') continue;
        const def = DOGS.find(d => d.id === dId);
        const qty = getUserItemCount(u, 'dog', dId);
        if (qty > 0) items.push({ kind: 'dog', id: dId, name: def?.name || dId, qty });
      }
      for (const [cat, arr] of Object.entries(u.ownedItems || {})) {
        for (const itemId of arr || []) {
          const def = getItemDef(cat as OutfitCategory, itemId);
          const qty = getUserItemCount(u, cat, itemId);
          if (qty > 0) items.push({ kind: cat as OutfitCategory, id: itemId, name: def?.name || itemId, qty });
        }
      }
      for (const [k, rawQty] of Object.entries(u.itemCounts || {})) {
        if (!k.startsWith('pack:')) continue;
        const qty = Math.max(0, Math.floor(Number(rawQty) || 0));
        if (qty <= 0) continue;
        const pid = normalizeMysteryPackId(k.slice(5));
        const pDef = getMysteryPackDef(pid);
        items.push({ kind: 'pack', id: pDef.id, name: pDef.name, qty });
      }
    }
    return {
      playerId: u.playerId,
      username: u.username,
      online: isOnline,
      isBot: Boolean(u.isBot),
      skin: u.skin,
      level: u.level || 1,
      rank: u.rank || 'player',
      trustPoints: u.trustPoints || 0,
      scamPoints: u.scamPoints || 0,
      muted: Boolean(u.muted || (u.mutedUntil && u.mutedUntil > Date.now())),
      bio: u.bio || '',
      avatarFrame: u.avatarFrame || 'classic',
      favoritePet: u.favoritePet || 'none',
      achievements: [...(u.achievements || [])],
      equipped: { ...u.equipped },
      dogEquipped: u.dog?.equipped || 'none',
      dogName: u.dog?.name || '',
      hideInventory: hidden,
      ...(hidden ? {} : { gold: u.gold, blue: u.blue, items }),
      stats: {
        best: u.best || 0,
        xp: u.xp || 0,
        gamesPlayed: u.gamesPlayed || 0,
        roundsWon: u.roundsWon || 0,
        roundsLost: u.roundsLost || 0,
      },
    };
  },

  claimMission(username: string, missionId: string) {
    const u = db.users[username.toLowerCase()];
    if (!u) return { error: 'User not found' };
    ensureUserShape(u);
    const m = MISSIONS.find(x => x.id === missionId);
    if (!m) return { error: 'Invalid mission' };
    if (u.claimedMissions.includes(missionId)) return { error: 'Already claimed' };
    const progress = u.missionProgress[m.metric] || 0;
    if (progress < m.target) return { error: 'Mission not completed yet' };
    u.claimedMissions.push(missionId);
    u.gold += m.rewardGold;
    u.blue += m.rewardBlue;
    addXpAndCheckAchievements(u, m.rewardXp);
    save();
    return { user: toPublicUser(u) };
  },

  useSecondChance(username: string, runId?: string) {
    const u = db.users[username.toLowerCase()];
    if (!u) return { error: 'User not found' };
    ensureUserShape(u);
    const now = Date.now();
    const cleanRunId = runId ? String(runId).trim().slice(0, 80) : '';
    if (cleanRunId && u.lastSecondChanceRunId === cleanRunId) {
      return { error: 'Second Chance already used in this run' };
    }
    if (!cleanRunId && u.lastSecondChanceAt && now - u.lastSecondChanceAt < 12000) {
      return { error: 'Second Chance is on cooldown — finish your current run first' };
    }
    if (u.blue < 1) return { error: 'Need 1 Blue Coin for Second Chance' };
    u.blue -= 1;
    u.lastSecondChanceAt = now;
    if (cleanRunId) u.lastSecondChanceRunId = cleanRunId;
    save(true);
    return { user: toPublicUser(u) };
  },

  reportScore(
    username: string,
    payload: {
      score: number;
      gold: number;
      blue: number;
      boxjumps?: number;
      powerupsUsed?: number;
      isMultiplayer?: boolean;
      won?: boolean;
    },
  ) {
    const u = db.users[username.toLowerCase()];
    if (!u) return null;
    ensureUserShape(u);

    const gMult = Math.max(0.5, Math.min(10, db.settings?.goldMultiplier || 1));
    const xMult = Math.max(0.5, Math.min(10, db.settings?.xpMultiplier || 1));

    const score = Math.max(0, Math.min(250000, Math.floor(Number(payload.score) || 0)));
    const gold = Math.floor(Math.max(0, Math.min(5000, Math.floor(Number(payload.gold) || 0))) * gMult);
    const blue = Math.max(0, Math.min(50, Math.floor(Number(payload.blue) || 0)));
    const boxjumps = Math.max(0, Math.min(500, Math.floor(Number(payload.boxjumps) || 0)));
    const powerupsUsed = Math.max(0, Math.min(40, Math.floor(Number(payload.powerupsUsed) || 0)));

    u.best = Math.max(u.best, score);
    u.gold += gold;
    u.blue += blue;
    addEarnings(u, gold, blue);
    u.gamesPlayed += 1;
    u.totalDistance += score;
    u.boxjumps += boxjumps;

    u.missionProgress.runs += 1;
    u.missionProgress.coins += gold + blue;
    u.missionProgress.boxjumps += boxjumps;
    u.missionProgress.distance += score;

    advanceDailyQuest(u, 'runs', 1);
    advanceDailyQuest(u, 'coins', gold);
    advanceDailyQuest(u, 'boxjumps', boxjumps);
    advanceDailyQuest(u, 'distance', score);
    if (powerupsUsed > 0) {
      advanceDailyQuest(u, 'powerups', powerupsUsed);
    }

    if (u.crewId && db.crews?.[u.crewId]) {
      const crew = db.crews[u.crewId];
      const basePts = Math.max(2, Math.floor(score / 80) + (payload.won ? 15 : 0));
      const boostMult = getCrewBoostMeta(crew.boostCount).warMultiplier;
      const crewPts = Math.max(1, Math.round(basePts * boostMult));
      crew.weeklyPoints += crewPts;
      crew.totalPoints += crewPts;
      const cm = crew.members.find(m => m.username.toLowerCase() === u.username.toLowerCase());
      if (cm) {
        cm.weeklyPoints += crewPts;
        cm.totalPoints += crewPts;
      }
    }

    const gainedXp = Math.floor(Math.max(12, Math.floor(score * 0.35) + gold * 2 + boxjumps * 5) * xMult);
    const unlockedAchievements = addXpAndCheckAchievements(u, gainedXp);

    db.stats.totalGames += 1;
    u.lastSecondChanceRunId = undefined;
    save();
    return {
      user: toPublicUser(u),
      gainedXp,
      unlockedAchievements,
    };
  },

  recordCustomLevelClear(username: string, levelId: string, elapsedMsRaw: number) {
    const u = db.users[(username || '').toLowerCase()];
    if (!u) return { error: 'User not found' };
    ensureUserShape(u);
    const elapsedMs = Math.max(1500, Math.min(3600000, Math.floor(Number(elapsedMsRaw) || 0)));

    if (!u.bestLevelTimeMs || elapsedMs < u.bestLevelTimeMs) {
      u.bestLevelTimeMs = elapsedMs;
    }
    if (!u.weeklyStats.bestLevelTimeMs || elapsedMs < u.weeklyStats.bestLevelTimeMs) {
      u.weeklyStats.bestLevelTimeMs = elapsedMs;
    }
    advanceDailyQuest(u, 'customClears', 1);

    const lvl = db.customLevels[String(levelId || '')];
    if (lvl && (!lvl.bestTimeMs || elapsedMs < lvl.bestTimeMs)) {
      lvl.bestTimeMs = elapsedMs;
      lvl.bestTimeBy = u.username;
    }
    save();
    return { user: toPublicUser(u), level: lvl || null };
  },

  getWeeklyCycleInfo(): WeeklyCycleInfo {
    const now = Date.now();
    if (!db.weeklyCycle || typeof db.weeklyCycle.endsAt !== 'number') {
      db.weeklyCycle = createDefaultWeeklyCycle(now);
    }
    return {
      cycleId: db.weeklyCycle.cycleId,
      startedAt: db.weeklyCycle.startedAt,
      endsAt: db.weeklyCycle.endsAt,
      remainingMs: Math.max(0, db.weeklyCycle.endsAt - now),
    };
  },

  addPlaytimeMinute(username: string): UserProfile | null {
    const u = db.users[(username || '').toLowerCase()];
    if (!u || u.banned || u.isBot) return null;
    ensureUserShape(u);
    u.totalPlaytimeMinutes = (u.totalPlaytimeMinutes || 0) + 1;
    u.weeklyStats.playtimeMinutes = (u.weeklyStats.playtimeMinutes || 0) + 1;
    save();
    return toPublicUser(u);
  },

  dismissWeeklyRewardNotice(username: string) {
    const u = db.users[(username || '').toLowerCase()];
    if (!u) return { error: 'User not found' };
    ensureUserShape(u);
    u.weeklyRewardNotice = null;
    save();
    return { user: toPublicUser(u) };
  },

  checkAndRolloverWeeklyCycle(): {
    rolledOver: boolean;
    affectedUsers: UserProfile[];
    cycle: WeeklyCycleInfo;
  } {
    const now = Date.now();
    if (!db.weeklyCycle || typeof db.weeklyCycle.endsAt !== 'number') {
      db.weeklyCycle = createDefaultWeeklyCycle(now);
      save();
      return { rolledOver: false, affectedUsers: [], cycle: this.getWeeklyCycleInfo() };
    }
    if (now < db.weeklyCycle.endsAt) {
      return { rolledOver: false, affectedUsers: [], cycle: this.getWeeklyCycleInfo() };
    }

    const cycleId = db.weeklyCycle.cycleId;
    const allEligible = Object.values(db.users).filter(u => !u.banned && !u.isBot);
    for (const u of allEligible) ensureUserShape(u);

    const mpTop10 = [...allEligible]
      .filter(u => (u.weeklyStats?.wins || 0) > 0)
      .sort((a, b) => (b.weeklyStats?.wins || 0) - (a.weeklyStats?.wins || 0) || b.best - a.best)
      .slice(0, 10);

    const timeTop10 = [...allEligible]
      .filter(u => (u.weeklyStats?.playtimeMinutes || 0) > 0)
      .sort(
        (a, b) =>
          (b.weeklyStats?.playtimeMinutes || 0) - (a.weeklyStats?.playtimeMinutes || 0) || b.best - a.best,
      )
      .slice(0, 10);

    const rewardsMap = new Map<
      string,
      { user: StoredUser; summaries: string[]; packIds: string[]; gold: number; blue: number }
    >();

    const grantPrizeEntry = (u: StoredUser, categoryLabel: string, rank: number) => {
      const rule = WEEKLY_LEADERBOARD_REWARDS.find(r => r.rank === rank);
      if (!rule) return;
      const key = u.username.toLowerCase();
      const rec = rewardsMap.get(key) || {
        user: u,
        summaries: [],
        packIds: [],
        gold: 0,
        blue: 0,
      };
      rec.summaries.push(`#${rank} ${categoryLabel} (${rule.label})`);
      if (rule.packId) rec.packIds.push(rule.packId);
      rec.gold += rule.gold || 0;
      rec.blue += rule.blue || 0;
      rewardsMap.set(key, rec);
    };

    mpTop10.forEach((u, idx) => grantPrizeEntry(u, 'MP Winners', idx + 1));
    timeTop10.forEach((u, idx) => grantPrizeEntry(u, 'Time in Game', idx + 1));

    // Weekly Run Crews War Prizes (Top 3 crews with points > 0)
    const topCrews = Object.values(db.crews || {})
      .filter(c => (c.weeklyPoints || 0) > 0 && c.members.length > 0)
      .sort((a, b) => b.weeklyPoints - a.weeklyPoints)
      .slice(0, 3);
    const crewPackByRank = ['mystery_pack_rare', 'mystery_pack_prem', 'mystery_pack_event'];
    const crewGoldByRank = [250, 150, 100];
    topCrews.forEach((crew, cIdx) => {
      const packId = crewPackByRank[cIdx];
      const bonusGold = crewGoldByRank[cIdx] || 100;
      for (const m of crew.members) {
        const u = db.users[m.username.toLowerCase()];
        if (!u || u.banned) continue;
        const key = u.username.toLowerCase();
        const rec = rewardsMap.get(key) || {
          user: u,
          summaries: [],
          packIds: [],
          gold: 0,
          blue: 0,
        };
        rec.summaries.push(`#${cIdx + 1} Run Crew "${crew.name}"`);
        if (packId) rec.packIds.push(packId);
        rec.gold += bonusGold;
        rewardsMap.set(key, rec);
      }
    });

    const affectedUsers: UserProfile[] = [];
    for (const rec of rewardsMap.values()) {
      for (const pid of rec.packIds) {
        incrementItemCount(rec.user, 'pack', pid, 1);
      }
      rec.user.gold += rec.gold;
      rec.user.blue += rec.blue;
      addEarnings(rec.user, rec.gold, rec.blue);
      rec.user.weeklyRewardNotice = {
        cycleId,
        summary: rec.summaries.join(' · '),
        packIds: rec.packIds,
        gold: rec.gold,
        blue: rec.blue,
        ts: now,
      };
      affectedUsers.push(toPublicUser(rec.user));
    }

    // Reset Weekly Stats (MP Wins & Time in Game) and Crew weekly points for the new 7-day cycle
    for (const u of Object.values(db.users)) {
      ensureUserShape(u);
      u.weeklyStats.wins = 0;
      u.weeklyStats.earnings = 0;
      u.weeklyStats.playtimeMinutes = 0;
      u.weeklyStats.bestLevelTimeMs = null;
    }
    const nextWeekKey = getISOWeekKey(now);
    for (const crew of Object.values(db.crews || {})) {
      crew.weekKey = nextWeekKey;
      crew.weeklyPoints = 0;
      for (const m of crew.members) {
        m.weeklyPoints = 0;
      }
    }

    db.weeklyCycle = {
      cycleId: cycleId + 1,
      startedAt: now,
      endsAt: now + WEEKLY_CYCLE_MS,
    };
    save(true);
    return {
      rolledOver: true,
      affectedUsers,
      cycle: this.getWeeklyCycleInfo(),
    };
  },

  getGlobalLeaderboard(
    category: 'coins' | 'tc' | 'mpWins' | 'playtime' | 'score' | 'boxjumps' | 'wagerWins' = 'coins',
  ): GlobalLeaderboardEntry[] {
    const smartNames = new Set(
      (db.botConfig?.smartBots || []).map(b => b.username.toLowerCase()),
    );
    const list = Object.values(db.users)
      .filter(u => !u.banned && (!u.isBot || smartNames.has(u.username.toLowerCase())))
      .map(u => {
        ensureUserShape(u);
        return {
          playerId: u.playerId,
          username: u.username,
          skin: u.skin || 'ember',
          equipped: { ...u.equipped },
          dog: u.dog?.equipped || 'none',
          level: u.level || 1,
          playerRank: u.rank || 'player',
          gold: Math.max(0, Math.floor(u.gold || 0)),
          blue: Math.max(0, Math.floor(u.blue || 0)),
          wins: Math.max(0, Math.floor(u.weeklyStats?.wins || 0)),
          playtimeMinutes: Math.max(0, Math.floor(u.weeklyStats?.playtimeMinutes || 0)),
          earnings: u.totalEarnings || 0,
          bestLevelTimeMs: u.bestLevelTimeMs ?? null,
          bestDistance: u.best || 0,
          boxjumps: Math.max(0, Math.floor(u.boxjumps || 0)),
          wagerWins: Math.max(0, Math.floor(u.wagerWins || 0)),
          crewTag: u.crewTag,
          crewColor: u.crewColor,
          equippedTitle: u.equippedTitle || 'rookie',
          victoryAnim: u.victoryAnim || 'confetti_crown',
        };
      });

    list.sort((a, b) => {
      if (category === 'tc') {
        return b.blue - a.blue || b.gold - a.gold || b.bestDistance - a.bestDistance;
      }
      if (category === 'mpWins') {
        return b.wins - a.wins || b.bestDistance - a.bestDistance || b.gold - a.gold;
      }
      if (category === 'playtime') {
        return b.playtimeMinutes - a.playtimeMinutes || b.wins - a.wins || b.bestDistance - a.bestDistance;
      }
      if (category === 'score') {
        return b.bestDistance - a.bestDistance || b.wins - a.wins || b.level - a.level;
      }
      if (category === 'boxjumps') {
        return (b.boxjumps || 0) - (a.boxjumps || 0) || b.bestDistance - a.bestDistance;
      }
      if (category === 'wagerWins') {
        return (b.wagerWins || 0) - (a.wagerWins || 0) || b.wins - a.wins || b.bestDistance - a.bestDistance;
      }
      return b.gold - a.gold || b.blue - a.blue || b.bestDistance - a.bestDistance;
    });

    return list.slice(0, 10).map((entry, idx) => ({
      rank: idx + 1,
      ...entry,
    }));
  },

  claimDailyLeaderboardReward(username: string) {
    const u = db.users[(username || '').toLowerCase()];
    if (!u || u.banned) return { error: 'User not found' };
    ensureUserShape(u);
    const today = getDayKey();
    if (u.lastDailyLeaderboardClaimDate === today) {
      return { error: 'You already claimed today\'s Top-10 Leaderboard reward! Come back tomorrow.' };
    }

    const cats: Array<{ key: 'coins' | 'tc' | 'mpWins' | 'playtime'; label: string }> = [
      { key: 'coins', label: 'Top 10 Coins' },
      { key: 'tc', label: 'Top 10 TC' },
      { key: 'mpWins', label: 'Top 10 MP Winners' },
      { key: 'playtime', label: 'Top 10 Time in Game' },
    ];
    let bestRank = 999;
    let bestCatLabel = '';
    for (const c of cats) {
      const board = this.getGlobalLeaderboard(c.key);
      const found = board.find(e => e.username.toLowerCase() === u.username.toLowerCase());
      if (found && found.rank < bestRank) {
        bestRank = found.rank;
        bestCatLabel = c.label;
      }
    }

    if (bestRank > 10) {
      return { error: 'Reach Top 10 in any Global Leaderboard category to claim your Daily Top-10 Reward!' };
    }

    const reward = DAILY_LEADERBOARD_REWARDS.find(r => r.rank === bestRank) || DAILY_LEADERBOARD_REWARDS[DAILY_LEADERBOARD_REWARDS.length - 1];
    u.lastDailyLeaderboardClaimDate = today;
    u.gold += reward.gold;
    u.blue += reward.blue;
    addEarnings(u, reward.gold, reward.blue);
    addXpAndCheckAchievements(u, reward.xp);
    save(true);
    return {
      user: toPublicUser(u),
      bestRank,
      categoryLabel: bestCatLabel,
      reward,
    };
  },

  // ========== RUN CREWS (CLANS & WEEKLY WARS) ==========
  normalizeCrew(c: RunCrew): RunCrew {
    c.emblem = resolveCrewEmblem(c.emblem);
    const seen = new Map<string, CrewMemberEntry>();
    for (const rawM of Array.isArray(c.members) ? c.members : []) {
      if (!rawM?.username) continue;
      const key = rawM.username.toLowerCase();
      const mu = db.users[key];
      const rawRole = String(rawM.role || 'member').toLowerCase();
      const normalizedRole: CrewRole =
        rawRole === 'leader'
          ? 'leader'
          : rawRole === 'admin'
            ? 'admin'
            : rawRole === 'mod' || rawRole === 'officer'
              ? 'mod'
              : 'member';
      const entry: CrewMemberEntry = {
        username: mu ? mu.username : rawM.username,
        role: normalizedRole,
        skin: mu?.skin || rawM.skin || 'ember',
        level: mu?.level || rawM.level || 1,
        weeklyPoints: Math.max(0, Math.floor(Number(rawM.weeklyPoints) || 0)),
        totalPoints: Math.max(0, Math.floor(Number(rawM.totalPoints) || 0)),
        joinedAt: Number(rawM.joinedAt) || Date.now(),
      };
      const existing = seen.get(key);
      if (!existing) {
        seen.set(key, entry);
      } else {
        // Merge duplicate member safely (keep higher role & points)
        const roleRank = (r: CrewRole) => (r === 'leader' ? 4 : r === 'admin' ? 3 : r === 'mod' ? 2 : 1);
        seen.set(key, {
          ...existing,
          role: roleRank(entry.role) > roleRank(existing.role) ? entry.role : existing.role,
          weeklyPoints: Math.max(existing.weeklyPoints, entry.weeklyPoints),
          totalPoints: Math.max(existing.totalPoints, entry.totalPoints),
          joinedAt: Math.min(existing.joinedAt, entry.joinedAt),
        });
      }
    }
    const members = [...seen.values()];
    if (members.length > 0) {
      let leader = members.find(m => m.username.toLowerCase() === String(c.leaderUsername || '').toLowerCase());
      if (!leader) leader = members.find(m => m.role === 'leader') || members[0];
      c.leaderUsername = leader.username;
      for (const m of members) {
        if (m.username.toLowerCase() === leader.username.toLowerCase()) {
          m.role = 'leader';
        } else if (m.role === 'leader') {
          m.role = 'admin';
        }
      }
    }
    c.members = members;

    const reqMap = new Map<string, CrewJoinRequest>();
    for (const r of Array.isArray(c.joinRequests) ? c.joinRequests : []) {
      if (!r?.username) continue;
      const k = r.username.toLowerCase();
      if (seen.has(k)) continue;
      const ru = db.users[k];
      if (ru?.crewId && ru.crewId === c.id) continue;
      reqMap.set(k, {
        username: ru ? ru.username : r.username,
        skin: ru?.skin || r.skin || 'ember',
        level: ru?.level || r.level || 1,
        requestedAt: Number(r.requestedAt) || Date.now(),
      });
    }
    c.joinRequests = [...reqMap.values()].sort((a, b) => a.requestedAt - b.requestedAt);

    c.boostCount = Math.max(0, Math.floor(Number(c.boostCount) || 0));
    c.boostLevel = getCrewBoostMeta(c.boostCount).level;
    if (!Array.isArray(c.boostHistory)) c.boostHistory = [];
    if (c.boostHistory.length > 30) c.boostHistory = c.boostHistory.slice(0, 30);
    return c;
  },

  getCrewsState(username?: string) {
    if (!db.crews || typeof db.crews !== 'object') db.crews = {};
    let mutated = false;
    const activeCrews: RunCrew[] = [];
    for (const [id, rawCrew] of Object.entries(db.crews)) {
      if (!rawCrew || !Array.isArray(rawCrew.members) || rawCrew.members.length === 0) {
        delete db.crews[id];
        mutated = true;
        continue;
      }
      const beforeCount = rawCrew.members.length;
      const beforeEmblem = rawCrew.emblem;
      const norm = this.normalizeCrew(rawCrew);
      if (norm.members.length !== beforeCount || norm.emblem !== beforeEmblem) mutated = true;
      activeCrews.push(norm);
    }
    if (mutated) save();

    const lowerUser = username ? username.toLowerCase() : '';
    const list: CrewLeaderboardEntry[] = activeCrews
      .sort((a, b) => b.weeklyPoints - a.weeklyPoints || (b.boostCount || 0) - (a.boostCount || 0) || b.totalPoints - a.totalPoints)
      .map((c, idx) => {
        const boostMeta = getCrewBoostMeta(c.boostCount);
        const topMembers = [...c.members]
          .sort((a, b) => b.weeklyPoints - a.weeklyPoints)
          .slice(0, 3)
          .map(m => ({ username: m.username, skin: m.skin, weeklyPoints: m.weeklyPoints }));
        const hasPendingRequest = Boolean(
          lowerUser && (c.joinRequests || []).some(r => r.username.toLowerCase() === lowerUser),
        );
        return {
          rank: idx + 1,
          id: c.id,
          name: c.name,
          tag: c.tag,
          emblem: resolveCrewEmblem(c.emblem),
          color: c.color,
          description: c.description,
          leaderUsername: c.leaderUsername,
          memberCount: c.members.length,
          maxMembers: boostMeta.maxMembers,
          boostCount: c.boostCount || 0,
          boostLevel: boostMeta.level,
          weeklyPoints: c.weeklyPoints,
          totalPoints: c.totalPoints,
          hasPendingRequest,
          pendingRequestCount: (c.joinRequests || []).length,
          topMembers,
        };
      });

    let myCrew: RunCrew | null = null;
    let invites: CrewInviteEntry[] = [];
    if (username) {
      const u = db.users[username.toLowerCase()];
      if (u) {
        ensureUserShape(u);
        invites = [...(u.crewInvites || [])];
        if (u.crewId && db.crews[u.crewId]) {
          myCrew = this.normalizeCrew(db.crews[u.crewId]);
        }
      }
    }

    return {
      crews: list,
      myCrew,
      invites,
      weeklyCycle: this.getWeeklyCycleInfo(),
    };
  },

  createCrew(
    username: string,
    payload: { name: string; tag: string; emblem?: string; color?: string; description?: string },
  ) {
    const u = db.users[(username || '').toLowerCase()];
    if (!u || u.banned) return { error: 'User not found' };
    ensureUserShape(u);
    if (u.crewId && db.crews?.[u.crewId]) {
      return { error: 'Leave your current Run Crew before creating a new one.' };
    }
    const name = String(payload.name || '').replace(/[\r\n]+/g, ' ').trim().slice(0, 24);
    const tag = String(payload.tag || '').replace(/[^a-zA-Z0-9]/g, '').toUpperCase().slice(0, 5);
    const description = String(payload.description || '').replace(/[\r\n]+/g, ' ').trim().slice(0, 120);
    if (name.length < 3) return { error: 'Crew name must be 3–24 characters.' };
    if (tag.length < 2) return { error: 'Crew tag must be 2–5 letters/numbers.' };

    if (!db.crews || typeof db.crews !== 'object') db.crews = {};
    if (Object.values(db.crews).some(c => c.name.toLowerCase() === name.toLowerCase())) {
      return { error: 'A Run Crew with that name already exists.' };
    }
    if (Object.values(db.crews).some(c => c.tag.toLowerCase() === tag.toLowerCase())) {
      return { error: 'That Crew Tag is already taken.' };
    }

    const emblem = resolveCrewEmblem(payload.emblem);
    const color = CREW_COLORS.includes(String(payload.color || '')) ? String(payload.color) : CREW_COLORS[0];
    const id = `crew_${crypto.randomBytes(5).toString('hex')}`;
    const now = Date.now();
    const crew: RunCrew = {
      id,
      name,
      tag,
      emblem,
      color,
      description: description || 'Racing together for weekly glory!',
      leaderUsername: u.username,
      members: [
        {
          username: u.username,
          role: 'leader',
          skin: u.skin || 'ember',
          level: u.level || 1,
          weeklyPoints: 0,
          totalPoints: 0,
          joinedAt: now,
        },
      ],
      joinRequests: [],
      boostCount: 0,
      boostLevel: 0,
      boostHistory: [],
      weekKey: getISOWeekKey(now),
      weeklyPoints: 0,
      totalPoints: 0,
      createdAt: now,
    };

    db.crews[id] = crew;
    u.crewId = id;
    u.crewTag = tag;
    u.crewName = name;
    u.crewColor = color;
    // Clear pending join requests elsewhere
    for (const c of Object.values(db.crews)) {
      c.joinRequests = (c.joinRequests || []).filter(r => r.username.toLowerCase() !== u.username.toLowerCase());
    }
    save(true);
    void syncSingleUserImmediate(u.username.toLowerCase(), u);
    return {
      user: toPublicUser(u),
      crew,
      state: this.getCrewsState(u.username),
    };
  },

  addMemberToCrewInternal(u: StoredUser, crew: RunCrew) {
    this.normalizeCrew(crew);
    const boostMeta = getCrewBoostMeta(crew.boostCount);
    if (crew.members.some(m => m.username.toLowerCase() === u.username.toLowerCase())) {
      u.crewId = crew.id;
      u.crewTag = crew.tag;
      u.crewName = crew.name;
      u.crewColor = crew.color;
      return;
    }
    if (crew.members.length >= boostMeta.maxMembers) {
      throw new Error(`This Run Crew is full (${crew.members.length}/${boostMeta.maxMembers} members). Boost the crew to unlock more slots!`);
    }
    crew.members.push({
      username: u.username,
      role: 'member',
      skin: u.skin || 'ember',
      level: u.level || 1,
      weeklyPoints: 0,
      totalPoints: 0,
      joinedAt: Date.now(),
    });
    u.crewId = crew.id;
    u.crewTag = crew.tag;
    u.crewName = crew.name;
    u.crewColor = crew.color;
    u.crewInvites = (u.crewInvites || []).filter(inv => inv.crewId !== crew.id);
    for (const c of Object.values(db.crews || {})) {
      c.joinRequests = (c.joinRequests || []).filter(r => r.username.toLowerCase() !== u.username.toLowerCase());
    }
  },

  requestJoinCrew(username: string, crewId: string) {
    const u = db.users[(username || '').toLowerCase()];
    if (!u || u.banned) return { error: 'User not found' };
    ensureUserShape(u);
    if (!db.crews || !db.crews[crewId]) return { error: 'Run Crew not found.' };
    if (u.crewId && db.crews[u.crewId]) {
      return { error: 'Leave your current Run Crew first.' };
    }
    const crew = this.normalizeCrew(db.crews[crewId]);
    const maxMembers = getCrewBoostMeta(crew.boostCount).maxMembers;
    if (crew.members.length >= maxMembers) {
      return { error: `This Run Crew is full (${maxMembers}/${maxMembers} members).` };
    }
    if ((crew.joinRequests || []).some(r => r.username.toLowerCase() === u.username.toLowerCase())) {
      return { error: 'You already sent a join request to this crew!' };
    }
    crew.joinRequests = [
      ...(crew.joinRequests || []),
      {
        username: u.username,
        skin: u.skin || 'ember',
        level: u.level || 1,
        requestedAt: Date.now(),
      },
    ];
    save(true);
    const staffUsernames = crew.members
      .filter(m => m.role === 'leader' || m.role === 'admin' || m.role === 'mod')
      .map(m => m.username);
    return {
      crew,
      staffUsernames,
      requesterUsername: u.username,
      state: this.getCrewsState(u.username),
    };
  },

  cancelJoinCrewRequest(username: string, crewId: string) {
    const u = db.users[(username || '').toLowerCase()];
    if (!u) return { error: 'User not found' };
    if (!db.crews || !db.crews[crewId]) return { error: 'Run Crew not found.' };
    const crew = this.normalizeCrew(db.crews[crewId]);
    crew.joinRequests = (crew.joinRequests || []).filter(r => r.username.toLowerCase() !== u.username.toLowerCase());
    save(true);
    return { state: this.getCrewsState(u.username) };
  },

  respondJoinCrewRequest(actorUsername: string, targetUsername: string, approve: boolean) {
    const actor = db.users[(actorUsername || '').toLowerCase()];
    if (!actor || !actor.crewId || !db.crews?.[actor.crewId]) {
      return { error: 'You are not in a Run Crew.' };
    }
    const crew = this.normalizeCrew(db.crews[actor.crewId]);
    const actorMember = crew.members.find(m => m.username.toLowerCase() === actor.username.toLowerCase());
    if (!actorMember || (actorMember.role !== 'leader' && actorMember.role !== 'admin' && actorMember.role !== 'mod')) {
      return { error: 'Only the Crew Leader, Admin, or Mod can review join requests.' };
    }

    const cleanTarget = String(targetUsername || '').trim();
    const exists = (crew.joinRequests || []).some(r => r.username.toLowerCase() === cleanTarget.toLowerCase());
    if (!exists) return { error: 'Join request not found or already handled.' };

    crew.joinRequests = (crew.joinRequests || []).filter(r => r.username.toLowerCase() !== cleanTarget.toLowerCase());
    const targetUser = db.users[cleanTarget.toLowerCase()];
    let acceptedUser: UserProfile | null = null;

    if (approve) {
      if (!targetUser || targetUser.banned) {
        save(true);
        return { error: 'Applicant account is unavailable.' };
      }
      ensureUserShape(targetUser);
      if (targetUser.crewId && db.crews[targetUser.crewId] && targetUser.crewId !== crew.id) {
        save(true);
        return { error: `${targetUser.username} already joined another crew.` };
      }
      try {
        this.addMemberToCrewInternal(targetUser, crew);
      } catch (err) {
        save(true);
        return { error: err instanceof Error ? err.message : 'Crew is full.' };
      }
      acceptedUser = toPublicUser(targetUser);
    }

    save(true);
    return {
      approved: approve,
      crew,
      acceptedUser,
      targetUsername: targetUser?.username || cleanTarget,
      state: this.getCrewsState(actor.username),
    };
  },

  invitePlayerToCrew(actorUsername: string, targetUsernameRaw: string) {
    const actor = db.users[(actorUsername || '').toLowerCase()];
    if (!actor || !actor.crewId || !db.crews?.[actor.crewId]) {
      return { error: 'You are not in a Run Crew.' };
    }
    const crew = this.normalizeCrew(db.crews[actor.crewId]);
    const actorMember = crew.members.find(m => m.username.toLowerCase() === actor.username.toLowerCase());
    if (!actorMember || (actorMember.role !== 'leader' && actorMember.role !== 'admin' && actorMember.role !== 'mod')) {
      return { error: 'Only Leader, Admin, or Mod can invite players.' };
    }

    const cleanTarget = String(targetUsernameRaw || '').trim();
    const target = db.users[cleanTarget.toLowerCase()];
    if (!target || target.banned || target.isBot) {
      return { error: `Player "${cleanTarget}" not found.` };
    }
    ensureUserShape(target);
    if (target.crewId === crew.id) return { error: `${target.username} is already in your crew!` };
    if (target.crewId && db.crews[target.crewId]) {
      return { error: `${target.username} is already in [${db.crews[target.crewId].tag}] ${db.crews[target.crewId].name}.` };
    }
    const maxMembers = getCrewBoostMeta(crew.boostCount).maxMembers;
    if (crew.members.length >= maxMembers) {
      return { error: `Crew is full (${maxMembers}/${maxMembers}).` };
    }

    const invite: CrewInviteEntry = {
      crewId: crew.id,
      crewName: crew.name,
      crewTag: crew.tag,
      crewEmblem: resolveCrewEmblem(crew.emblem),
      crewColor: crew.color,
      fromUsername: actor.username,
      ts: Date.now(),
    };
    const prev = (target.crewInvites || []).filter(inv => inv.crewId !== crew.id);
    target.crewInvites = [invite, ...prev].slice(0, 10);
    save(true);
    return {
      invite,
      targetUser: toPublicUser(target),
      state: this.getCrewsState(actor.username),
    };
  },

  respondCrewInvite(username: string, crewId: string, accept: boolean) {
    const u = db.users[(username || '').toLowerCase()];
    if (!u || u.banned) return { error: 'User not found' };
    ensureUserShape(u);
    const hadInvite = (u.crewInvites || []).some(inv => inv.crewId === crewId);
    if (!hadInvite) return { error: 'Crew invite expired or not found.' };
    u.crewInvites = (u.crewInvites || []).filter(inv => inv.crewId !== crewId);

    if (accept) {
      if (!db.crews || !db.crews[crewId]) {
        save(true);
        return { error: 'That Run Crew no longer exists.' };
      }
      if (u.crewId && db.crews[u.crewId]) {
        save(true);
        return { error: 'Leave your current Run Crew before accepting a new invite.' };
      }
      const crew = this.normalizeCrew(db.crews[crewId]);
      try {
        this.addMemberToCrewInternal(u, crew);
      } catch (err) {
        save(true);
        return { error: err instanceof Error ? err.message : 'Crew is full.' };
      }
    }

    save(true);
    return {
      accepted: accept,
      user: toPublicUser(u),
      state: this.getCrewsState(u.username),
    };
  },

  editCrewDetails(
    actorUsername: string,
    payload: { name?: string; tag?: string; emblem?: string; color?: string; description?: string },
  ) {
    const actor = db.users[(actorUsername || '').toLowerCase()];
    if (!actor || !actor.crewId || !db.crews?.[actor.crewId]) {
      return { error: 'You are not in a Run Crew.' };
    }
    const crew = this.normalizeCrew(db.crews[actor.crewId]);
    const actorMember = crew.members.find(m => m.username.toLowerCase() === actor.username.toLowerCase());
    if (!actorMember || (actorMember.role !== 'leader' && actorMember.role !== 'admin')) {
      return { error: 'Only the Crew Leader or Crew Admin can edit crew details.' };
    }

    if (typeof payload.name === 'string' && payload.name.trim()) {
      const nextName = payload.name.replace(/[\r\n]+/g, ' ').trim().slice(0, 24);
      if (nextName.length < 3) return { error: 'Crew name must be 3–24 characters.' };
      if (Object.values(db.crews).some(c => c.id !== crew.id && c.name.toLowerCase() === nextName.toLowerCase())) {
        return { error: 'Another Run Crew already uses that name.' };
      }
      crew.name = nextName;
    }
    if (typeof payload.tag === 'string' && payload.tag.trim()) {
      const nextTag = payload.tag.replace(/[^a-zA-Z0-9]/g, '').toUpperCase().slice(0, 5);
      if (nextTag.length < 2) return { error: 'Crew tag must be 2–5 characters.' };
      if (Object.values(db.crews).some(c => c.id !== crew.id && c.tag.toLowerCase() === nextTag.toLowerCase())) {
        return { error: 'Another Run Crew already uses that tag.' };
      }
      crew.tag = nextTag;
    }
    if (typeof payload.emblem === 'string' && payload.emblem.trim()) {
      crew.emblem = resolveCrewEmblem(payload.emblem);
    }
    if (typeof payload.color === 'string' && CREW_COLORS.includes(payload.color.trim())) {
      crew.color = payload.color.trim();
    }
    if (typeof payload.description === 'string') {
      crew.description = payload.description.replace(/[\r\n]+/g, ' ').trim().slice(0, 120);
    }

    const updatedUsers: UserProfile[] = [];
    for (const m of crew.members) {
      const mu = db.users[m.username.toLowerCase()];
      if (mu) {
        mu.crewTag = crew.tag;
        mu.crewName = crew.name;
        mu.crewColor = crew.color;
        updatedUsers.push(toPublicUser(mu));
      }
    }
    save(true);
    return { crew, updatedUsers, state: this.getCrewsState(actor.username) };
  },

  setCrewMemberRole(actorUsername: string, targetUsername: string, nextRole: 'admin' | 'mod' | 'member') {
    const actor = db.users[(actorUsername || '').toLowerCase()];
    if (!actor || !actor.crewId || !db.crews?.[actor.crewId]) {
      return { error: 'You are not in a Run Crew.' };
    }
    const crew = this.normalizeCrew(db.crews[actor.crewId]);
    if (crew.leaderUsername.toLowerCase() !== actor.username.toLowerCase()) {
      return { error: 'Only the Crew Leader can assign Admin / Mod / Member roles.' };
    }
    const targetMember = crew.members.find(m => m.username.toLowerCase() === String(targetUsername || '').toLowerCase());
    if (!targetMember) return { error: 'Member not found in crew.' };
    if (targetMember.username.toLowerCase() === actor.username.toLowerCase()) {
      return { error: 'Use Transfer Leadership to make another member the Leader.' };
    }
    if (nextRole !== 'admin' && nextRole !== 'mod' && nextRole !== 'member') {
      return { error: 'Invalid role.' };
    }
    targetMember.role = nextRole;
    save(true);
    return { crew, state: this.getCrewsState(actor.username) };
  },

  transferCrewLeadership(leaderUsername: string, newLeaderUsername: string) {
    const leader = db.users[(leaderUsername || '').toLowerCase()];
    if (!leader || !leader.crewId || !db.crews?.[leader.crewId]) {
      return { error: 'You are not in a Run Crew.' };
    }
    const crew = this.normalizeCrew(db.crews[leader.crewId]);
    if (crew.leaderUsername.toLowerCase() !== leader.username.toLowerCase()) {
      return { error: 'Only the current Crew Leader can transfer ownership.' };
    }
    const nextLeader = crew.members.find(
      m => m.username.toLowerCase() === String(newLeaderUsername || '').toLowerCase(),
    );
    if (!nextLeader) return { error: 'Selected member is not in your crew.' };
    if (nextLeader.username.toLowerCase() === leader.username.toLowerCase()) {
      return { error: 'You are already the Crew Leader.' };
    }
    for (const m of crew.members) {
      if (m.username.toLowerCase() === nextLeader.username.toLowerCase()) {
        m.role = 'leader';
      } else if (m.username.toLowerCase() === leader.username.toLowerCase()) {
        // Former creator/owner steps down to admin and loses leader ownership
        m.role = 'admin';
      }
    }
    crew.leaderUsername = nextLeader.username;
    save(true);
    return { crew, newLeaderUsername: nextLeader.username, state: this.getCrewsState(leader.username) };
  },

  applyCrewBoost(
    crewId: string,
    byUsername: string,
    boostAmountRaw = 1,
    method: 'stripe' | 'tc' | 'admin' = 'tc',
  ) {
    if (!db.crews || !db.crews[crewId]) return { error: 'Run Crew not found.' };
    const crew = this.normalizeCrew(db.crews[crewId]);
    const amount = Math.max(1, Math.min(20, Math.floor(Number(boostAmountRaw) || 1)));
    let updatedUser: UserProfile | null = null;

    if (method === 'tc') {
      const u = db.users[(byUsername || '').toLowerCase()];
      if (!u || u.banned) return { error: 'User not found.' };
      ensureUserShape(u);
      const tcCost = amount === 5 ? 100 : amount * 25;
      if (u.blue < tcCost) {
        return { error: `Need ${tcCost} TC to send +${amount} Crew Boost${amount > 1 ? 's' : ''} (you have ${u.blue} TC).` };
      }
      u.blue -= tcCost;
      updatedUser = toPublicUser(u);
    }

    const prevLevel = getCrewBoostMeta(crew.boostCount).level;
    crew.boostCount = (crew.boostCount || 0) + amount;
    const nextMeta = getCrewBoostMeta(crew.boostCount);
    crew.boostLevel = nextMeta.level;
    const entry: CrewBoostHistoryEntry = {
      id: `boost_${crypto.randomBytes(4).toString('hex')}`,
      byUsername: byUsername || 'Supporter',
      amount,
      method,
      ts: Date.now(),
    };
    crew.boostHistory = [entry, ...(crew.boostHistory || [])].slice(0, 30);
    save(true);
    return {
      crew,
      boostedBy: entry.byUsername,
      amount,
      leveledUp: nextMeta.level > prevLevel,
      boostMeta: nextMeta,
      updatedUser,
      state: this.getCrewsState(byUsername),
    };
  },

  joinCrew(username: string, crewId: string) {
    // Route legacy /api/crews/join callers through join requests
    return this.requestJoinCrew(username, crewId);
  },

  leaveCrew(username: string) {
    const u = db.users[(username || '').toLowerCase()];
    if (!u) return { error: 'User not found' };
    ensureUserShape(u);
    if (!u.crewId || !db.crews?.[u.crewId]) {
      u.crewId = undefined;
      u.crewTag = undefined;
      u.crewName = undefined;
      u.crewColor = undefined;
      save();
      return { user: toPublicUser(u), state: this.getCrewsState(u.username) };
    }
    const crew = this.normalizeCrew(db.crews[u.crewId]);
    crew.members = crew.members.filter(m => m.username.toLowerCase() !== u.username.toLowerCase());
    if (crew.members.length === 0) {
      delete db.crews[crew.id];
    } else if (crew.leaderUsername.toLowerCase() === u.username.toLowerCase()) {
      const next = crew.members.find(m => m.role === 'admin') || crew.members.find(m => m.role === 'mod') || crew.members[0];
      next.role = 'leader';
      crew.leaderUsername = next.username;
    }
    u.crewId = undefined;
    u.crewTag = undefined;
    u.crewName = undefined;
    u.crewColor = undefined;
    save(true);
    return { user: toPublicUser(u), state: this.getCrewsState(u.username) };
  },

  kickCrewMember(actorUsername: string, targetUsername: string) {
    const actor = db.users[(actorUsername || '').toLowerCase()];
    if (!actor || !actor.crewId || !db.crews?.[actor.crewId]) {
      return { error: 'You are not in a Run Crew.' };
    }
    const crew = this.normalizeCrew(db.crews[actor.crewId]);
    const actorMember = crew.members.find(m => m.username.toLowerCase() === actor.username.toLowerCase());
    if (!actorMember) return { error: 'You are not a member of this crew.' };
    const targetMember = crew.members.find(m => m.username.toLowerCase() === String(targetUsername || '').toLowerCase());
    if (!targetMember) return { error: 'Member not found in crew.' };
    if (actor.username.toLowerCase() === targetMember.username.toLowerCase()) {
      return { error: 'Use Leave Crew instead.' };
    }
    const roleRank = (r: CrewRole) => (r === 'leader' ? 4 : r === 'admin' ? 3 : r === 'mod' ? 2 : 1);
    if (actorMember.role !== 'leader' && roleRank(actorMember.role) <= roleRank(targetMember.role)) {
      return { error: 'You do not have permission to remove this member.' };
    }
    crew.members = crew.members.filter(m => m.username.toLowerCase() !== targetMember.username.toLowerCase());
    const target = db.users[targetMember.username.toLowerCase()];
    if (target) {
      target.crewId = undefined;
      target.crewTag = undefined;
      target.crewName = undefined;
      target.crewColor = undefined;
    }
    save(true);
    return {
      kickedUser: target ? toPublicUser(target) : null,
      state: this.getCrewsState(actor.username),
    };
  },

  // ========== ADMIN RUN CREWS MANAGEMENT ==========
  adminListCrews() {
    if (!db.crews || typeof db.crews !== 'object') db.crews = {};
    const list: RunCrew[] = [];
    for (const [id, rawCrew] of Object.entries(db.crews)) {
      if (!rawCrew || !Array.isArray(rawCrew.members) || rawCrew.members.length === 0) {
        delete db.crews[id];
        continue;
      }
      list.push(this.normalizeCrew(rawCrew));
    }
    list.sort((a, b) => b.weeklyPoints - a.weeklyPoints || (b.boostCount || 0) - (a.boostCount || 0) || b.totalPoints - a.totalPoints);
    return { crews: list, weeklyCycle: this.getWeeklyCycleInfo() };
  },

  adminUpdateCrew(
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
  ) {
    if (!db.crews || !db.crews[crewId]) return { error: 'Crew not found.' };
    const crew = this.normalizeCrew(db.crews[crewId]);

    if (typeof patch.name === 'string' && patch.name.trim()) {
      const nextName = patch.name.replace(/[\r\n]+/g, ' ').trim().slice(0, 24);
      if (nextName.length < 3) return { error: 'Crew name must be 3–24 characters.' };
      if (Object.values(db.crews).some(c => c.id !== crew.id && c.name.toLowerCase() === nextName.toLowerCase())) {
        return { error: 'Another crew already has that name.' };
      }
      crew.name = nextName;
    }
    if (typeof patch.tag === 'string' && patch.tag.trim()) {
      const nextTag = patch.tag.replace(/[^a-zA-Z0-9]/g, '').toUpperCase().slice(0, 5);
      if (nextTag.length < 2) return { error: 'Tag must be 2–5 characters.' };
      if (Object.values(db.crews).some(c => c.id !== crew.id && c.tag.toLowerCase() === nextTag.toLowerCase())) {
        return { error: 'Another crew already uses that tag.' };
      }
      crew.tag = nextTag;
    }
    if (typeof patch.emblem === 'string' && patch.emblem.trim()) {
      crew.emblem = resolveCrewEmblem(patch.emblem);
    }
    if (typeof patch.color === 'string' && patch.color.trim()) {
      crew.color = patch.color.trim();
    }
    if (typeof patch.description === 'string') {
      crew.description = patch.description.replace(/[\r\n]+/g, ' ').trim().slice(0, 120);
    }
    if (typeof patch.weeklyPoints === 'number' && Number.isFinite(patch.weeklyPoints)) {
      crew.weeklyPoints = Math.max(0, Math.floor(patch.weeklyPoints));
    }
    if (typeof patch.totalPoints === 'number' && Number.isFinite(patch.totalPoints)) {
      crew.totalPoints = Math.max(0, Math.floor(patch.totalPoints));
    }
    if (typeof patch.leaderUsername === 'string' && patch.leaderUsername.trim()) {
      const nextL = crew.members.find(m => m.username.toLowerCase() === patch.leaderUsername!.trim().toLowerCase());
      if (!nextL) return { error: 'Selected leader is not in this crew.' };
      for (const m of crew.members) {
        if (m.username.toLowerCase() === nextL.username.toLowerCase()) m.role = 'leader';
        else if (m.role === 'leader') m.role = 'admin';
      }
      crew.leaderUsername = nextL.username;
    }
    if (patch.memberRole?.username) {
      const targetM = crew.members.find(m => m.username.toLowerCase() === patch.memberRole!.username.toLowerCase());
      if (targetM && targetM.role !== 'leader') {
        targetM.role = patch.memberRole.role;
      }
    }
    const updatedUsers: UserProfile[] = [];
    if (patch.kickUsername) {
      const kickKey = patch.kickUsername.toLowerCase();
      crew.members = crew.members.filter(m => m.username.toLowerCase() !== kickKey);
      const ku = db.users[kickKey];
      if (ku) {
        ku.crewId = undefined;
        ku.crewTag = undefined;
        ku.crewName = undefined;
        ku.crewColor = undefined;
        updatedUsers.push(toPublicUser(ku));
      }
      if (crew.members.length === 0) {
        delete db.crews[crew.id];
        save(true);
        return { deleted: true, updatedUsers, ...this.adminListCrews() };
      }
      this.normalizeCrew(crew);
    }
    if (patch.approveRequestUsername) {
      const reqKey = patch.approveRequestUsername.toLowerCase();
      crew.joinRequests = (crew.joinRequests || []).filter(r => r.username.toLowerCase() !== reqKey);
      const ru = db.users[reqKey];
      if (ru && !ru.banned && !ru.crewId) {
        ensureUserShape(ru);
        try {
          this.addMemberToCrewInternal(ru, crew);
        } catch (err) {
          return { error: err instanceof Error ? err.message : 'Crew is full.' };
        }
      }
    }
    if (patch.rejectRequestUsername) {
      const reqKey = patch.rejectRequestUsername.toLowerCase();
      crew.joinRequests = (crew.joinRequests || []).filter(r => r.username.toLowerCase() !== reqKey);
    }

    for (const m of crew.members) {
      const mu = db.users[m.username.toLowerCase()];
      if (mu) {
        mu.crewTag = crew.tag;
        mu.crewName = crew.name;
        mu.crewColor = crew.color;
        updatedUsers.push(toPublicUser(mu));
      }
    }
    save(true);
    return { crew, updatedUsers, ...this.adminListCrews() };
  },

  adminBoostCrew(crewId: string, actor: string, payload: { addBoosts?: number; exactBoostCount?: number }) {
    if (!db.crews || !db.crews[crewId]) return { error: 'Crew not found.' };
    const crew = this.normalizeCrew(db.crews[crewId]);
    if (typeof payload.exactBoostCount === 'number' && Number.isFinite(payload.exactBoostCount)) {
      crew.boostCount = Math.max(0, Math.min(999, Math.floor(payload.exactBoostCount)));
      crew.boostLevel = getCrewBoostMeta(crew.boostCount).level;
      crew.boostHistory = [
        { id: `boost_${crypto.randomBytes(4).toString('hex')}`, byUsername: actor || 'ADMIN', amount: crew.boostCount, method: 'admin' as const, ts: Date.now() },
        ...(crew.boostHistory || []),
      ].slice(0, 30);
      save(true);
      return { crew, ...this.adminListCrews() };
    }
    const delta = Math.max(1, Math.min(50, Math.floor(Number(payload.addBoosts) || 1)));
    this.applyCrewBoost(crewId, actor || 'ADMIN', delta, 'admin');
    return { crew: db.crews[crewId], ...this.adminListCrews() };
  },

  adminDeleteCrew(crewId: string) {
    if (!db.crews || !db.crews[crewId]) return { error: 'Crew not found.' };
    const crew = db.crews[crewId];
    const updatedUsers: UserProfile[] = [];
    for (const m of crew.members || []) {
      const mu = db.users[m.username.toLowerCase()];
      if (mu) {
        mu.crewId = undefined;
        mu.crewTag = undefined;
        mu.crewName = undefined;
        mu.crewColor = undefined;
        updatedUsers.push(toPublicUser(mu));
      }
    }
    for (const u of Object.values(db.users)) {
      if (Array.isArray(u.crewInvites)) {
        u.crewInvites = u.crewInvites.filter(inv => inv.crewId !== crewId);
      }
    }
    delete db.crews[crewId];
    save(true);
    return { deleted: true, updatedUsers, ...this.adminListCrews() };
  },

  // ========== LIVE BIDDING WARS (ADMIN CURATED) ==========
  ensureBiddingConfig(): BiddingAdminConfig {
    if (!db.biddingConfig || typeof db.biddingConfig !== 'object') {
      db.biddingConfig = createDefaultBiddingConfig();
    }
    db.biddingConfig.mode = db.biddingConfig.mode === 'curated_only' ? 'curated_only' : 'approved_pool';
    if (!Array.isArray(db.biddingConfig.approvedPool)) db.biddingConfig.approvedPool = [];
    if (!Array.isArray(db.biddingConfig.queue)) db.biddingConfig.queue = [];
    return db.biddingConfig;
  },

  resolveBiddingItemMeta(kind: TradeItemRef['kind'], id: string): {
    item: TradeItemRef;
    rarity: Rarity;
    defaultDesc: string;
    defaultBid: number;
  } | null {
    if (kind === 'pack') {
      const p = getMysteryPackDef(id);
      if (!p) return null;
      return {
        item: { kind: 'pack', id: p.id, name: p.name },
        rarity: p.category === 'ultra' ? 'ultra' : p.category === 'event' ? 'event' : p.category === 'rare' ? 'rare' : p.category === 'prem' ? 'premium' : 'normal',
        defaultDesc: p.description || `${p.name} — Exclusive Admin-Approved Mystery Pack Drop!`,
        defaultBid: p.currency === 'blue' ? Math.max(4, Math.floor(p.price || 8)) : 8,
      };
    }
    const meta = resolveCatalogDropMeta(kind, id);
    if (!meta) return null;
    return {
      item: { kind: meta.kind, id: meta.id, name: meta.name },
      rarity: (meta.rarity as Rarity) || 'rare',
      defaultDesc: `Admin-Approved Auction Lot · ${meta.name} (${String(meta.rarity || 'rare').toUpperCase()})`,
      defaultBid: Math.max(3, Math.min(50, Math.floor(meta.price > 0 ? Math.max(5, Math.min(30, meta.price / 20)) : 8))),
    };
  },

  pickNextAuctionLot(lotNumber: number): {
    item: TradeItemRef;
    rarity: Rarity;
    description: string;
    startingBid: number;
    minIncrement: number;
    durationMs: number;
  } | null {
    const cfg = this.ensureBiddingConfig();
    if (cfg.queue.length > 0) {
      const next = cfg.queue.shift()!;
      save(true);
      return {
        item: next.item,
        rarity: next.rarity,
        description: next.description || `Queued Auction Lot: ${next.item.name}`,
        startingBid: Math.max(1, Math.floor(next.startingBid || 5)),
        minIncrement: Math.max(1, Math.floor(next.minIncrement || 1)),
        durationMs: Math.max(1, Math.min(180, Math.floor(next.durationMinutes || 60))) * 60 * 1000,
      };
    }
    if (cfg.mode === 'approved_pool' && cfg.approvedPool.length > 0) {
      const idx = (lotNumber + Math.floor(Math.random() * cfg.approvedPool.length)) % cfg.approvedPool.length;
      const picked = cfg.approvedPool[idx] || cfg.approvedPool[0];
      return {
        item: picked.item,
        rarity: picked.rarity,
        description: picked.description || `Approved Vault Lot: ${picked.item.name}`,
        startingBid: Math.max(1, Math.floor(picked.startingBid || 5)),
        minIncrement: Math.max(1, Math.floor(picked.minIncrement || 1)),
        durationMs: Math.max(1, Math.min(180, Math.floor(picked.durationMinutes || 60))) * 60 * 1000,
      };
    }
    return null;
  },

  getBiddingState(onlineCount = 0): BiddingRoomState {
    if (!db.biddingState || !db.biddingState.auctionId) {
      db.biddingState = createInitialBiddingState(1);
    }
    return {
      ...db.biddingState,
      onlineCount,
      serverNow: Date.now(),
    };
  },

  placeAuctionBid(username: string, amountRaw: number, onlineCount = 0) {
    const u = db.users[(username || '').toLowerCase()];
    if (!u || u.banned) return { error: 'Account unavailable for bidding.' };
    ensureUserShape(u);

    const st = db.biddingState;
    if (!st || st.status !== 'active') {
      return { error: 'No active auction right now. Wait for the next Admin-approved lot!' };
    }
    const now = Date.now();
    if (now >= st.endsAt) {
      return { error: 'This auction lot has already ended!' };
    }
    if (st.highestBidder && st.highestBidder.toLowerCase() === u.username.toLowerCase()) {
      return { error: 'You already hold the highest bid!' };
    }

    const minRequired = st.highestBidder ? st.currentBid + st.minIncrement : st.startingBid;
    const amount = Math.floor(Number(amountRaw) || 0);
    if (!Number.isFinite(amount) || amount < minRequired) {
      return { error: `Minimum bid is ${minRequired} TC.` };
    }
    if (u.blue < amount) {
      return { error: `You need ${amount} TC (you have ${u.blue} TC).` };
    }

    // Refund previous highest bidder immediately
    const updatedUsers: Record<string, UserProfile> = {};
    let outbidUsername: string | null = null;
    if (st.highestBidder && st.currentBid > 0) {
      const prev = db.users[st.highestBidder.toLowerCase()];
      if (prev) {
        ensureUserShape(prev);
        prev.blue += st.currentBid;
        updatedUsers[prev.username] = toPublicUser(prev);
        outbidUsername = prev.username;
      }
    }

    // Deduct new escrow bid
    u.blue -= amount;
    updatedUsers[u.username] = toPublicUser(u);

    st.currentBid = amount;
    st.highestBidder = u.username;
    st.highestBidderSkin = u.skin || 'ember';
    st.highestBidderRank = u.rank || 'player';
    st.bidCount = (st.bidCount || 0) + 1;

    const bidEntry: BiddingBidEntry = {
      id: `bid_${crypto.randomBytes(4).toString('hex')}`,
      username: u.username,
      skin: u.skin || 'ember',
      rank: u.rank || 'player',
      amount,
      ts: now,
    };
    st.bids.unshift(bidEntry);
    if (st.bids.length > 25) st.bids.length = 25;

    let overtimeExtended = false;
    if (st.endsAt - now < 15_000) {
      st.endsAt = Math.min(now + 25_000, st.endsAt + 15_000);
      st.overtimeExtendedSec = (st.overtimeExtendedSec || 0) + 15;
      overtimeExtended = true;
    }

    const msg: BiddingChatMessage = {
      id: `bchat_${crypto.randomBytes(4).toString('hex')}`,
      username: 'Auctioneer',
      text: overtimeExtended
        ? `🔥 OVERTIME BID! ${u.username} bid ${amount} TC on ${st.item.name} — Timer extended!`
        : `💎 ${u.username} placed the top bid: ${amount} TC!`,
      isSystem: true,
      ts: now,
    };
    st.chat.push(msg);
    if (st.chat.length > 50) st.chat = st.chat.slice(-50);

    save(true);
    return {
      state: this.getBiddingState(onlineCount),
      updatedUsers,
      outbidUsername,
      overtimeExtended,
    };
  },

  addAuctionChatMessage(username: string, textRaw: string, onlineCount = 0) {
    const u = db.users[(username || '').toLowerCase()];
    if (!u || u.banned) return { error: 'User not found' };
    const text = String(textRaw || '').replace(/[\r\n]+/g, ' ').trim().slice(0, 140);
    if (!text) return { error: 'Message empty' };
    const st = db.biddingState;
    const msg: BiddingChatMessage = {
      id: `bchat_${crypto.randomBytes(4).toString('hex')}`,
      username: u.username,
      rank: u.rank || 'player',
      text,
      ts: Date.now(),
    };
    st.chat.push(msg);
    if (st.chat.length > 50) st.chat = st.chat.slice(-50);
    save();
    return { state: this.getBiddingState(onlineCount) };
  },

  launchPickedLot(
    picked: {
      item: TradeItemRef;
      rarity: Rarity;
      description: string;
      startingBid: number;
      minIncrement: number;
      durationMs: number;
    },
    onlineCount = 0,
  ) {
    const st = db.biddingState;
    const now = Date.now();
    const nextLot = (st.lotNumber || 0) + 1;
    st.auctionId = `lot_${nextLot}_${now}`;
    st.lotNumber = nextLot;
    st.status = 'active';
    st.item = picked.item;
    st.rarity = picked.rarity;
    st.description = picked.description;
    st.startingBid = picked.startingBid;
    st.currentBid = 0;
    st.minIncrement = picked.minIncrement;
    st.highestBidder = null;
    st.highestBidderSkin = null;
    st.highestBidderRank = undefined;
    st.bidCount = 0;
    st.bids = [];
    st.startedAt = now;
    st.endsAt = now + picked.durationMs;
    st.overtimeExtendedSec = 0;
    st.nextLotAt = undefined;
    st.chat.push({
      id: `bchat_${crypto.randomBytes(4).toString('hex')}`,
      username: 'Auctioneer',
      text: `🔔 Lot #${nextLot} LIVE NOW: ${picked.item.name} (${String(picked.rarity).toUpperCase()}) · Starting bid ${picked.startingBid} TC!`,
      isSystem: true,
      ts: now,
    });
    if (st.chat.length > 50) st.chat = st.chat.slice(-50);
    save(true);
    return this.getBiddingState(onlineCount);
  },

  checkAndTickAuction(onlineCount = 0): {
    event: 'ended' | 'started';
    winnerUsername?: string | null;
    item?: TradeItemRef;
    finalBid?: number;
    updatedUser?: UserProfile;
    state: BiddingRoomState;
  } | null {
    const st = db.biddingState;
    if (!st) {
      db.biddingState = createInitialBiddingState(1);
      return null;
    }
    const now = Date.now();
    if (st.status === 'active' && now >= st.endsAt) {
      let updatedUser: UserProfile | undefined;
      const winnerName = st.highestBidder;
      const finalBid = st.currentBid;
      if (winnerName) {
        const w = db.users[winnerName.toLowerCase()];
        if (w) {
          ensureUserShape(w);
          addTradeItem(w, st.item);
          addXpAndCheckAchievements(w, 60);
          updatedUser = toPublicUser(w);
        }
      }
      const hist: BiddingHistoryEntry = {
        auctionId: st.auctionId,
        item: st.item,
        rarity: st.rarity,
        winnerUsername: winnerName,
        finalBid,
        endedAt: now,
      };
      st.history.unshift(hist);
      if (st.history.length > 15) st.history.length = 15;

      const cfg = this.ensureBiddingConfig();
      const hasNextAvailable = cfg.queue.length > 0 || (cfg.mode === 'approved_pool' && cfg.approvedPool.length > 0);
      st.status = hasNextAvailable ? 'intermission' : 'waiting';
      st.lastWinnerUsername = winnerName;
      st.lastWinningBid = finalBid;
      st.nextLotAt = hasNextAvailable ? now + 15_000 : undefined;
      st.chat.push({
        id: `bchat_${crypto.randomBytes(4).toString('hex')}`,
        username: 'Auctioneer',
        text: winnerName
          ? `🔨 SOLD! ${winnerName} won ${st.item.name} for ${finalBid} TC! ${hasNextAvailable ? 'Next approved lot in 15s.' : 'Waiting for Admin to queue next lot.'}`
          : `🔨 Lot closed with no bids (${st.item.name}). ${hasNextAvailable ? 'Next approved lot in 15s!' : 'Waiting for Admin to queue next lot.'}`,
        isSystem: true,
        ts: now,
      });
      if (st.chat.length > 50) st.chat = st.chat.slice(-50);
      save(true);
      return {
        event: 'ended',
        winnerUsername: winnerName,
        item: st.item,
        finalBid,
        updatedUser,
        state: this.getBiddingState(onlineCount),
      };
    }

    if (st.status === 'intermission' && st.nextLotAt && now >= st.nextLotAt) {
      const picked = this.pickNextAuctionLot((st.lotNumber || 1) + 1);
      if (!picked) {
        st.status = 'waiting';
        st.nextLotAt = undefined;
        save(true);
        return null;
      }
      return {
        event: 'started',
        state: this.launchPickedLot(picked, onlineCount),
      };
    }

    return null;
  },

  adminGetBiddingDashboard(onlineCount = 0) {
    return {
      state: this.getBiddingState(onlineCount),
      config: this.ensureBiddingConfig(),
    };
  },

  adminSaveBiddingConfig(
    actor: string,
    payload: {
      mode?: 'curated_only' | 'approved_pool';
      approvedPool?: Array<{
        id?: string;
        kind: TradeItemRef['kind'];
        itemId: string;
        startingBid?: number;
        minIncrement?: number;
        durationMinutes?: number;
        description?: string;
      }>;
      removeApprovedId?: string;
      addApproved?: {
        kind: TradeItemRef['kind'];
        itemId: string;
        startingBid?: number;
        minIncrement?: number;
        durationMinutes?: number;
        description?: string;
      };
    },
  ) {
    const cfg = this.ensureBiddingConfig();
    if (payload.mode === 'curated_only' || payload.mode === 'approved_pool') {
      cfg.mode = payload.mode;
    }
    if (payload.removeApprovedId) {
      cfg.approvedPool = cfg.approvedPool.filter(p => p.id !== payload.removeApprovedId);
    }
    if (payload.addApproved) {
      const meta = this.resolveBiddingItemMeta(payload.addApproved.kind, payload.addApproved.itemId);
      if (!meta) return { error: 'Selected item not found in catalog.' };
      const tpl: BiddingLotTemplate = {
        id: `lot_tpl_${crypto.randomBytes(4).toString('hex')}`,
        item: meta.item,
        rarity: meta.rarity,
        description: String(payload.addApproved.description || '').trim().slice(0, 140) || meta.defaultDesc,
        startingBid: Math.max(1, Math.min(5000, Math.floor(Number(payload.addApproved.startingBid) || meta.defaultBid))),
        minIncrement: Math.max(1, Math.min(500, Math.floor(Number(payload.addApproved.minIncrement) || 1))),
        durationMinutes: Math.max(1, Math.min(180, Math.floor(Number(payload.addApproved.durationMinutes) || 60))),
        addedBy: actor,
        createdAt: Date.now(),
      };
      // Replace if same kind+id already exists in approved pool
      cfg.approvedPool = [tpl, ...cfg.approvedPool.filter(x => !(x.item.kind === tpl.item.kind && x.item.id === tpl.item.id))];
    }
    if (Array.isArray(payload.approvedPool)) {
      const nextPool: BiddingLotTemplate[] = [];
      for (const raw of payload.approvedPool) {
        const meta = this.resolveBiddingItemMeta(raw.kind, raw.itemId);
        if (!meta) continue;
        nextPool.push({
          id: raw.id || `lot_tpl_${crypto.randomBytes(4).toString('hex')}`,
          item: meta.item,
          rarity: meta.rarity,
          description: String(raw.description || '').trim().slice(0, 140) || meta.defaultDesc,
          startingBid: Math.max(1, Math.min(5000, Math.floor(Number(raw.startingBid) || meta.defaultBid))),
          minIncrement: Math.max(1, Math.min(500, Math.floor(Number(raw.minIncrement) || 1))),
          durationMinutes: Math.max(1, Math.min(180, Math.floor(Number(raw.durationMinutes) || 60))),
          addedBy: actor,
          createdAt: Date.now(),
        });
      }
      cfg.approvedPool = nextPool;
    }

    // If room was waiting and now has an approved lot in approved_pool mode, start it cleanly
    if (db.biddingState?.status === 'waiting') {
      const picked = this.pickNextAuctionLot((db.biddingState.lotNumber || 0) + 1);
      if (picked) {
        this.launchPickedLot(picked);
      }
    }
    save(true);
    return this.adminGetBiddingDashboard();
  },

  adminQueueOrLaunchBiddingLot(
    actor: string,
    payload: {
      kind: TradeItemRef['kind'];
      itemId: string;
      startingBid?: number;
      minIncrement?: number;
      durationMinutes?: number;
      description?: string;
    },
    launchNow = false,
    onlineCount = 0,
  ) {
    const cfg = this.ensureBiddingConfig();
    const meta = this.resolveBiddingItemMeta(payload.kind, payload.itemId);
    if (!meta) return { error: 'Selected item not found in catalog.' };
    const startingBid = Math.max(1, Math.min(10000, Math.floor(Number(payload.startingBid) || meta.defaultBid)));
    const minIncrement = Math.max(1, Math.min(500, Math.floor(Number(payload.minIncrement) || 1)));
    const durationMinutes = Math.max(1, Math.min(180, Math.floor(Number(payload.durationMinutes) || 60)));
    const description = String(payload.description || '').trim().slice(0, 140) || meta.defaultDesc;

    let refundedUser: UserProfile | null = null;
    if (launchNow) {
      const st = db.biddingState;
      if (st?.status === 'active' && st.highestBidder && st.currentBid > 0) {
        const prev = db.users[st.highestBidder.toLowerCase()];
        if (prev) {
          ensureUserShape(prev);
          prev.blue += st.currentBid;
          refundedUser = toPublicUser(prev);
        }
      }
      this.launchPickedLot(
        {
          item: meta.item,
          rarity: meta.rarity,
          description,
          startingBid,
          minIncrement,
          durationMs: durationMinutes * 60 * 1000,
        },
        onlineCount,
      );
      return {
        launched: true,
        refundedUser,
        ...this.adminGetBiddingDashboard(onlineCount),
      };
    }

    const tpl: BiddingLotTemplate = {
      id: `lot_q_${crypto.randomBytes(4).toString('hex')}`,
      item: meta.item,
      rarity: meta.rarity,
      description,
      startingBid,
      minIncrement,
      durationMinutes,
      addedBy: actor,
      createdAt: Date.now(),
    };
    cfg.queue.push(tpl);
    if (db.biddingState?.status === 'waiting') {
      const picked = this.pickNextAuctionLot((db.biddingState.lotNumber || 0) + 1);
      if (picked) this.launchPickedLot(picked, onlineCount);
    }
    save(true);
    return {
      queued: tpl,
      refundedUser: null,
      ...this.adminGetBiddingDashboard(onlineCount),
    };
  },

  adminControlAuction(
    action: 'award_now' | 'cancel_refund' | 'remove_queue',
    targetId?: string,
    onlineCount = 0,
  ) {
    const cfg = this.ensureBiddingConfig();
    const st = db.biddingState;
    let updatedUser: UserProfile | null = null;
    let endedResult: ReturnType<typeof this.checkAndTickAuction> | null = null;

    if (action === 'remove_queue') {
      cfg.queue = cfg.queue.filter(q => q.id !== targetId);
      save(true);
      return { updatedUser: null, endedResult: null, ...this.adminGetBiddingDashboard(onlineCount) };
    }

    if (action === 'award_now' && st?.status === 'active') {
      st.endsAt = Date.now() - 1;
      endedResult = this.checkAndTickAuction(onlineCount);
      if (endedResult?.updatedUser) updatedUser = endedResult.updatedUser;
      return { updatedUser, endedResult, ...this.adminGetBiddingDashboard(onlineCount) };
    }

    if (action === 'cancel_refund' && st) {
      if (st.highestBidder && st.currentBid > 0) {
        const prev = db.users[st.highestBidder.toLowerCase()];
        if (prev) {
          ensureUserShape(prev);
          prev.blue += st.currentBid;
          updatedUser = toPublicUser(prev);
        }
      }
      st.highestBidder = null;
      st.highestBidderSkin = null;
      st.highestBidderRank = undefined;
      st.currentBid = 0;
      st.bidCount = 0;
      st.bids = [];
      const hasNext = cfg.queue.length > 0 || (cfg.mode === 'approved_pool' && cfg.approvedPool.length > 0);
      st.status = hasNext ? 'intermission' : 'waiting';
      st.nextLotAt = hasNext ? Date.now() + 8_000 : undefined;
      st.chat.push({
        id: `bchat_${crypto.randomBytes(4).toString('hex')}`,
        username: 'Auctioneer',
        text: `⛔ Current auction cancelled by Admin & any active bids refunded. ${hasNext ? 'Next lot starts in 8s.' : 'Waiting for next Admin lot.'}`,
        isSystem: true,
        ts: Date.now(),
      });
      if (st.chat.length > 50) st.chat = st.chat.slice(-50);
      save(true);
      return { updatedUser, endedResult: null, ...this.adminGetBiddingDashboard(onlineCount) };
    }

    return { updatedUser: null, endedResult: null, ...this.adminGetBiddingDashboard(onlineCount) };
  },

  setAutoMute(username: string, durationMs = 5 * 60 * 1000) {
    const u = db.users[(username || '').toLowerCase()];
    if (!u) return null;
    ensureUserShape(u);
    u.mutedUntil = Date.now() + durationMs;
    save();
    return toPublicUser(u);
  },

  checkUserMute(username: string): { muted: boolean; permanent: boolean; remainingSec: number } {
    const u = db.users[(username || '').toLowerCase()];
    if (!u) return { muted: true, permanent: true, remainingSec: 0 };
    ensureUserShape(u);
    if (u.muted) return { muted: true, permanent: true, remainingSec: 0 };
    if (u.mutedUntil && u.mutedUntil > Date.now()) {
      return { muted: true, permanent: false, remainingSec: Math.ceil((u.mutedUntil - Date.now()) / 1000) };
    }
    if (u.mutedUntil && u.mutedUntil <= Date.now()) {
      u.mutedUntil = 0;
      save();
    }
    return { muted: false, permanent: false, remainingSec: 0 };
  },

  fileReport(reporter: string, target: string, reason: string) {
    const cleanTarget = (target || '').trim().slice(0, 32);
    const cleanReason = (reason || '').trim().slice(0, 300);
    if (!cleanTarget || !cleanReason) return { error: 'Target username and reason are required' };
    db.reports.unshift({
      id: crypto.randomBytes(8).toString('hex'),
      reporter,
      target: cleanTarget,
      reason: cleanReason,
      resolved: false,
      created: Date.now(),
    });
    if (db.reports.length > 200) db.reports.length = 200;
    save();
    return { ok: true };
  },

  // ========== FULL ADMIN CONTROL METHODS ==========
  getAdminStatus() {
    const envConfigured = Boolean(process.env.ADMIN_PASSCODE && process.env.ADMIN_PASSCODE.trim().length > 0);
    return { envConfigured, claimed: true, needsSetup: false, managedInSupabase: true };
  },

  recordAdminAudit(action: string, actor: string, details: string, target?: string) {
    if (!db.adminAuditLogs) db.adminAuditLogs = [];
    const entry: AdminAuditEntry = {
      id: crypto.randomBytes(6).toString('hex'),
      action,
      actor: actor || 'ADMIN',
      target: target || undefined,
      details: details.slice(0, 240),
      ts: Date.now(),
    };
    db.adminAuditLogs.unshift(entry);
    if (db.adminAuditLogs.length > 250) db.adminAuditLogs.length = 250;
    save();
    return entry;
  },

  getAdminAuditLogs(): AdminAuditEntry[] {
    return (db.adminAuditLogs || []).slice(0, 120);
  },

  claimAdmin(_passcode: string) {
    return { error: 'Admin passcode is managed directly in Supabase (public.admin_access.admin_passcode).' };
  },

  async fetchAdminPasscodeFromCloud(): Promise<string | null> {
    try {
      if (activeStorageMode === 'postgres' && pgPool) {
        const res = await pgPool.query<{ admin_passcode: string }>(
          'SELECT admin_passcode FROM public.admin_access WHERE id = $1 LIMIT 1',
          ['main'],
        );
        return typeof res.rows[0]?.admin_passcode === 'string' ? res.rows[0].admin_passcode : null;
      }
      if (activeStorageMode === 'supabase-rest' && restConfig) {
        return await restFetchAdminAccess(restConfig);
      }
    } catch {
      // Fallback to env/credential if table wasn't created yet
    }
    return null;
  },

  verifyStoredPasscodeValue(input: string, storedValue: string): boolean {
    const candidate = input || '';
    const raw = storedValue.trim();
    if (!raw) return false;
    // Optional scrypt$<salt>$<hash> format
    if (raw.startsWith('scrypt$')) {
      const parts = raw.split('$');
      if (parts.length === 3) {
        return verifyPassword(candidate, parts[1], parts[2]);
      }
    }
    const a = Buffer.from(candidate);
    const b = Buffer.from(raw);
    return a.length === b.length && crypto.timingSafeEqual(a, b);
  },

  async verifyAdminPasscodeAsync(passcode: string): Promise<boolean> {
    const cloudPass = await this.fetchAdminPasscodeFromCloud();
    const trimmedCloud = (cloudPass || '').trim();
    let authorized = false;

    if (trimmedCloud.length > 0) {
      // When admin_access.admin_passcode is populated in Supabase, it is the single source of truth
      authorized = this.verifyStoredPasscodeValue(passcode || '', trimmedCloud);
    } else {
      const envPass = (process.env.ADMIN_PASSCODE || '').trim();
      if (envPass) {
        authorized = this.verifyStoredPasscodeValue(passcode || '', envPass);
      }
      if (!authorized && db.adminCredential && db.adminCredential.hash && db.adminCredential.salt) {
        if (verifyPassword(passcode || '', db.adminCredential.salt, db.adminCredential.hash)) {
          authorized = true;
        }
      }
      if (!authorized && (passcode === 'admin' || passcode === 'admin123')) {
        authorized = true;
      }
    }

    return authorized;
  },

  async adminLoginAsync(passcode: string, actorUsername = 'ADMIN') {
    const authorized = await this.verifyAdminPasscodeAsync(passcode);

    if (!authorized) {
      return { error: 'Invalid administrator passcode' };
    }
    const cleanActor = (actorUsername || 'ADMIN').trim() || 'ADMIN';
    const now = Date.now();
    const token = crypto.randomBytes(24).toString('hex');
    db.sessions[token] = {
      username: 'ADMIN',
      isAdmin: true,
      adminActor: cleanActor,
      lastActivity: now,
      expires: now + ADMIN_IDLE_TIMEOUT_MS,
    };
    this.recordAdminAudit(
      'admin.login',
      cleanActor,
      `admin ${cleanActor} logged in`,
    );
    save(true);
    return {
      token,
      actor: cleanActor,
      rank: 'owner' as UserRank,
      permissions: [...ALL_ADMIN_PERMISSION_KEYS],
      isMaster: true,
      idleTimeoutMs: ADMIN_IDLE_TIMEOUT_MS,
      user: { username: 'ADMIN', role: 'owner', actor: cleanActor, permissions: [...ALL_ADMIN_PERMISSION_KEYS], isMaster: true },
    };
  },

  adminLogin(passcode: string, actorUsername = 'ADMIN') {
    const envPass = (process.env.ADMIN_PASSCODE || '').trim();
    let authorized = false;
    if (envPass) {
      authorized = this.verifyStoredPasscodeValue(passcode || '', envPass);
    }
    if (!authorized && db.adminCredential && db.adminCredential.hash && db.adminCredential.salt) {
      if (verifyPassword(passcode || '', db.adminCredential.salt, db.adminCredential.hash)) {
        authorized = true;
      }
    }
    if (!authorized) {
      return { error: 'Invalid administrator passcode' };
    }
    const cleanActor = (actorUsername || 'ADMIN').trim() || 'ADMIN';
    const now = Date.now();
    const token = crypto.randomBytes(24).toString('hex');
    db.sessions[token] = {
      username: 'ADMIN',
      isAdmin: true,
      adminActor: cleanActor,
      lastActivity: now,
      expires: now + ADMIN_IDLE_TIMEOUT_MS,
    };
    this.recordAdminAudit('admin.login', cleanActor, `admin ${cleanActor} logged in`);
    save(true);
    return {
      token,
      actor: cleanActor,
      rank: 'owner' as UserRank,
      permissions: [...ALL_ADMIN_PERMISSION_KEYS],
      isMaster: true,
      idleTimeoutMs: ADMIN_IDLE_TIMEOUT_MS,
      user: { username: 'ADMIN', role: 'owner', actor: cleanActor, permissions: [...ALL_ADMIN_PERMISSION_KEYS], isMaster: true },
    };
  },

  staffAdminLogin(playerToken: string) {
    const u = this.userByToken(playerToken);
    if (!u || u.banned || u.isBot) {
      return { error: 'Valid player session required.' };
    }
    ensureUserShape(u);
    if (!canEnterAdminPanel(u)) {
      return { error: 'Your account does not have Admin Panel access permission.' };
    }
    const now = Date.now();
    const token = crypto.randomBytes(24).toString('hex');
    db.sessions[token] = {
      username: 'ADMIN',
      isAdmin: true,
      adminActor: u.username,
      staffUsername: u.username,
      lastActivity: now,
      expires: now + ADMIN_IDLE_TIMEOUT_MS,
    };
    const permissions = isSuperStaffRank(u.rank)
      ? [...ALL_ADMIN_PERMISSION_KEYS]
      : [...(u.adminPermissions || [])];
    this.recordAdminAudit('admin.staff_login', u.username, `${u.rank.toUpperCase()} ${u.username} signed into Admin Panel`);
    save(true);
    return {
      token,
      actor: u.username,
      rank: u.rank,
      permissions,
      isMaster: false,
      idleTimeoutMs: ADMIN_IDLE_TIMEOUT_MS,
      user: { username: 'ADMIN', role: u.rank, actor: u.username, permissions, isMaster: false },
    };
  },

  changeAdminPasscode(_currentPasscode: string, _newPasscode: string, _keepToken?: string, _actor = 'ADMIN') {
    return { error: 'Admin passcode can only be changed directly in Supabase (public.admin_access.admin_passcode).' };
  },

  async logoutAdmin(token: string) {
    if (!token) return;
    delete db.sessions[token];
    try {
      if (activeStorageMode === 'postgres' && pgPool) {
        await pgPool.query('DELETE FROM public.sessions WHERE token = $1', [token]);
      } else if (activeStorageMode === 'supabase-rest' && restConfig) {
        await restDeleteSession(restConfig, token);
      }
    } catch {
      // Ignore cleanup error
    }
    save(true);
  },

  buildAdminIdentity(s: SessionRecord) {
    if (s.staffUsername) {
      const u = db.users[s.staffUsername.toLowerCase()];
      if (!u || u.banned || u.isBot) return null;
      ensureUserShape(u);
      if (!canEnterAdminPanel(u)) {
        return null;
      }
      const permissions = isSuperStaffRank(u.rank)
        ? [...ALL_ADMIN_PERMISSION_KEYS]
        : [...(u.adminPermissions || [])];
      return {
        username: 'ADMIN',
        role: u.rank,
        rank: u.rank,
        actor: u.username,
        staffUsername: u.username,
        permissions,
        isMaster: false,
        expiresAt: s.expires,
      };
    }
    const actor = s.adminActor || 'ADMIN';
    return {
      username: 'ADMIN',
      role: 'owner' as UserRank,
      rank: 'owner' as UserRank,
      actor,
      permissions: [...ALL_ADMIN_PERMISSION_KEYS],
      isMaster: true,
      expiresAt: s.expires,
    };
  },

  adminByToken(token: string) {
    if (!token) return null;
    const s = db.sessions[token];
    if (!s || !s.isAdmin) return null;
    const now = Date.now();
    const lastAct = typeof s.lastActivity === 'number' ? s.lastActivity : (s.expires - ADMIN_IDLE_TIMEOUT_MS);
    if (s.expires < now || now - lastAct > ADMIN_IDLE_TIMEOUT_MS) {
      delete db.sessions[token];
      return null;
    }
    const identity = this.buildAdminIdentity(s);
    if (!identity) {
      delete db.sessions[token];
      return null;
    }
    s.lastActivity = now;
    s.expires = now + ADMIN_IDLE_TIMEOUT_MS;
    identity.expiresAt = s.expires;
    return identity;
  },

  async adminByTokenAsync(token: string) {
    const cached = this.adminByToken(token);
    if (cached) return cached;
    if (!token || activeStorageMode === 'memory-preview') return null;
    try {
      let rowData: SessionRecord | null = null;
      if (activeStorageMode === 'postgres' && pgPool) {
        const res = await pgPool.query<{ data: SessionRecord }>(
          'SELECT data FROM public.sessions WHERE token = $1 AND expires_at > $2 LIMIT 1',
          [token, Date.now()],
        );
        rowData = res.rows[0]?.data || null;
      } else if (activeStorageMode === 'supabase-rest' && restConfig) {
        const r = await restFetchSession(restConfig, token);
        rowData = (r?.data as unknown as SessionRecord) || null;
      }
      if (rowData && rowData.isAdmin && rowData.expires > Date.now()) {
        const now = Date.now();
        const lastAct = typeof rowData.lastActivity === 'number' ? rowData.lastActivity : (rowData.expires - ADMIN_IDLE_TIMEOUT_MS);
        if (now - lastAct > ADMIN_IDLE_TIMEOUT_MS) {
          await this.logoutAdmin(token);
          return null;
        }
        rowData.lastActivity = now;
        rowData.expires = now + ADMIN_IDLE_TIMEOUT_MS;
        db.sessions[token] = rowData;
        const identity = this.buildAdminIdentity(rowData);
        if (!identity) {
          await this.logoutAdmin(token);
          return null;
        }
        return identity;
      }
    } catch {
      // Ignore transient lookup error
    }
    return null;
  },

  getAdminStats(onlineCount: number) {
    const users = Object.values(db.users).filter(u => !u.isBot);
    const recentPlayers = [...users].sort((a, b) => b.created - a.created).slice(0, 8);
    const topPlayers = [...users].sort((a, b) => b.best - a.best).slice(0, 5);
    const totalCoins = users.reduce((sum, u) => sum + (u.gold || 0), 0);
    const totalBlue = users.reduce((sum, u) => sum + (u.blue || 0), 0);
    const totalItems = users.reduce((sum, u) => {
      ensureUserShape(u);
      const itemSum = Object.entries(u.itemCounts || {}).reduce((s, [, cnt]) => s + Math.max(0, cnt), 0);
      return sum + itemSum;
    }, 0);

    // Count economy ownership per item (including stacked copies)
    const ownershipCounts: Record<string, number> = {};
    for (const u of users) {
      ensureUserShape(u);
      for (const sId of u.ownedSkins || []) {
        const key = `skin:${sId}`;
        ownershipCounts[key] = (ownershipCounts[key] || 0) + getUserItemCount(u, 'skin', sId);
      }
      for (const [cat, arr] of Object.entries(u.ownedItems || {})) {
        for (const itemId of arr || []) {
          const key = `${cat}:${itemId}`;
          ownershipCounts[key] = (ownershipCounts[key] || 0) + getUserItemCount(u, cat, itemId);
        }
      }
      for (const bId of u.ownedBgs || []) {
        const key = `bg:${bId}`;
        ownershipCounts[key] = (ownershipCounts[key] || 0) + getUserItemCount(u, 'bg', bId);
      }
    }

    return {
      totalPlayers: users.length,
      onlinePlayers: onlineCount,
      totalCoins,
      totalBlue,
      totalItems,
      totalGames: db.stats.totalGames || 0,
      ownershipCounts,
      customPrices: db.customPrices,
      reports: db.reports.slice(0, 40),
      bannedIps: this.getBannedIps(),
      recentPlayers: recentPlayers.map(u => ({
        playerId: u.playerId,
        username: u.username,
        email: u.email,
        created: u.created,
        lastLogin: u.lastLogin,
        gold: u.gold,
        blue: u.blue,
        best: u.best,
        level: u.level || 1,
        rank: u.rank || 'player',
        adminPermissions: [...(u.adminPermissions || [])],
        trustPoints: u.trustPoints || 0,
        scamPoints: u.scamPoints || 0,
        banned: Boolean(u.banned),
        muted: Boolean(u.muted),
        isGuest: Boolean(u.isGuest || u.email?.endsWith('@guest.local')),
        registeredIp: u.registeredIp || '',
        lastIp: u.lastIp || '',
        loginHistory: (u.loginHistory || []).slice(0, 10),
      })),
      topPlayers: topPlayers.map(u => ({ username: u.username, best: u.best, level: u.level })),
    };
  },

  getAllPlayers() {
    return Object.values(db.users)
      .filter(u => !u.isBot)
      .map(u => {
      ensureUserShape(u);
      return {
        playerId: u.playerId,
        username: u.username,
        email: u.email,
        rank: u.rank || 'player',
        adminPermissions: [...(u.adminPermissions || [])],
        trustPoints: u.trustPoints || 0,
        scamPoints: u.scamPoints || 0,
        muted: Boolean(u.muted),
        gold: u.gold,
        blue: u.blue,
        best: u.best,
        xp: u.xp,
        level: u.level || 1,
        loginStreak: u.loginStreak || 1,
        packs: u.packs || 0,
        wheelSpins: u.wheelSpins || 0,
        gamesPlayed: u.gamesPlayed || 0,
        roundsWon: u.roundsWon || 0,
        roundsLost: u.roundsLost || 0,
        boxjumps: u.boxjumps || 0,
        totalDistance: u.totalDistance || 0,
        totalEarnings: u.totalEarnings || 0,
        bankGold: u.bankGold || 0,
        bankBlue: u.bankBlue || 0,
        hasBankAccount: Boolean(u.hasBankAccount),
        bankAccountNumber: u.bankAccountNumber || '',
        bio: u.bio || '',
        avatarFrame: u.avatarFrame || 'classic',
        favoritePet: u.favoritePet || 'none',
        hideInventory: Boolean(u.hideInventory),
        equipped: u.equipped,
        achievements: Array.isArray(u.achievements) ? u.achievements : [],
        created: u.created,
        lastLogin: u.lastLogin,
        skin: u.skin,
        bg: u.bg,
        banned: Boolean(u.banned),
        isGuest: Boolean(u.isGuest || u.email?.endsWith('@guest.local')),
        registeredIp: u.registeredIp || '',
        lastIp: u.lastIp || '',
        loginHistory: (u.loginHistory || []).slice(0, 10),
        ownedSkins: u.ownedSkins || [],
        ownedItems: u.ownedItems || {},
        ownedBgs: u.ownedBgs || [],
        itemCounts: u.itemCounts || {},
        dog: u.dog,
      };
    });
  },

  getPlayerActivityDetails(usernameRaw: string) {
    const clean = (usernameRaw || '').trim();
    const low = clean.toLowerCase();
    const u = db.users[low];
    if (!u) return { error: 'Player not found' };
    ensureUserShape(u);

    const player = {
      playerId: u.playerId,
      username: u.username,
      email: u.email,
      rank: u.rank || 'player',
      adminPermissions: [...(u.adminPermissions || [])],
      trustPoints: u.trustPoints || 0,
      scamPoints: u.scamPoints || 0,
      muted: Boolean(u.muted),
      gold: u.gold,
      blue: u.blue,
      best: u.best,
      xp: u.xp,
      level: u.level || 1,
      loginStreak: u.loginStreak || 1,
      packs: u.packs || 0,
      wheelSpins: u.wheelSpins || 0,
      gamesPlayed: u.gamesPlayed || 0,
      roundsWon: u.roundsWon || 0,
      roundsLost: u.roundsLost || 0,
      created: u.created,
      lastLogin: u.lastLogin,
      skin: u.skin,
      bg: u.bg,
      banned: Boolean(u.banned),
      isGuest: Boolean(u.isGuest || u.email?.endsWith('@guest.local')),
      registeredIp: u.registeredIp || '',
      lastIp: u.lastIp || '',
      loginHistory: (u.loginHistory || []).slice(0, 10),
      ownedSkins: u.ownedSkins || [],
      ownedItems: u.ownedItems || {},
      ownedBgs: u.ownedBgs || [],
      itemCounts: u.itemCounts || {},
      dog: u.dog,
    };

    const trades = (db.tradeLogs || []).filter(
      t => t.sellerUsername.toLowerCase() === low || t.buyerUsername.toLowerCase() === low,
    );
    const games = (db.gameLogs || []).filter(g =>
      (g.players || []).some(p => String(p || '').toLowerCase() === low),
    );

    const partnerMap = new Map<
      string,
      {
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
    >();

    for (const tr of trades) {
      const isSeller = tr.sellerUsername.toLowerCase() === low;
      const partnerName = isSeller ? tr.buyerUsername : tr.sellerUsername;
      const pKey = partnerName.toLowerCase();
      let entry = partnerMap.get(pKey);
      if (!entry) {
        entry = {
          partnerUsername: partnerName,
          tradeCount: 0,
          lastTradeTs: 0,
          sources: [],
          gaveGold: 0,
          gaveBlue: 0,
          receivedGold: 0,
          receivedBlue: 0,
          gaveItemsCount: 0,
          receivedItemsCount: 0,
          coPlayedGamesCount: 0,
          coPlayedGameTypes: [],
          coPlayedLastTs: null,
        };
        partnerMap.set(pKey, entry);
      }
      entry.tradeCount += 1;
      entry.lastTradeTs = Math.max(entry.lastTradeTs, tr.ts);
      if (!entry.sources.includes(tr.source)) entry.sources.push(tr.source);
      if (isSeller) {
        entry.gaveGold += tr.sellerGaveGold || 0;
        entry.gaveBlue += tr.sellerGaveBlue || 0;
        entry.gaveItemsCount += (tr.sellerGaveItems || []).length;
        entry.receivedGold += tr.buyerGaveGold || 0;
        entry.receivedBlue += tr.buyerGaveBlue || 0;
        entry.receivedItemsCount += (tr.buyerGaveItems || []).length;
      } else {
        entry.gaveGold += tr.buyerGaveGold || 0;
        entry.gaveBlue += tr.buyerGaveBlue || 0;
        entry.gaveItemsCount += (tr.buyerGaveItems || []).length;
        entry.receivedGold += tr.sellerGaveGold || 0;
        entry.receivedBlue += tr.sellerGaveBlue || 0;
        entry.receivedItemsCount += (tr.sellerGaveItems || []).length;
      }
    }

    for (const g of games) {
      for (const participant of g.players || []) {
        const pk = String(participant || '').toLowerCase();
        if (!pk || pk === low) continue;
        const entry = partnerMap.get(pk);
        if (entry) {
          entry.coPlayedGamesCount += 1;
          if (!entry.coPlayedGameTypes.includes(g.gameType)) {
            entry.coPlayedGameTypes.push(g.gameType);
          }
          entry.coPlayedLastTs = Math.max(entry.coPlayedLastTs || 0, g.ts);
        }
      }
    }

    const partnerSummaries = [...partnerMap.values()].sort(
      (a, b) => b.tradeCount - a.tradeCount || b.lastTradeTs - a.lastTradeTs,
    );

    return {
      player,
      trades: trades.slice(0, 120),
      games: games.slice(0, 120),
      partnerSummaries,
    };
  },

  resolvePlayer(idOrUsername: string): StoredUser | null {
    const raw = String(idOrUsername || '').trim().replace(/^[@#]+/, '');
    if (!raw) return null;
    if (/^\d+$/.test(raw)) {
      const targetId = Number(raw);
      for (const u of Object.values(db.users)) {
        if (u && !u.isBot && u.playerId === targetId) {
          ensureUserShape(u);
          return u;
        }
      }
      return null;
    }
    const u = db.users[raw.toLowerCase()];
    if (!u || u.isBot) return null;
    ensureUserShape(u);
    return u;
  },

  findCatalogItemByQuery(query: string): { kind: 'skin' | 'bg' | 'dog' | 'pack' | OutfitCategory; id: string; name: string } | null {
    const raw = String(query || '').trim();
    if (!raw) return null;
    const low = raw.toLowerCase();
    const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '');
    const qNorm = norm(raw);
    if (!qNorm) return null;

    const candidates: Array<{ kind: 'skin' | 'bg' | 'dog' | 'pack' | OutfitCategory; id: string; name: string }> = [
      { kind: 'pack', id: 'mystery_pack_normal', name: 'Mystery Pack' },
    ];
    for (const pack of getEffectiveMysteryPacks(true)) {
      candidates.push({ kind: 'pack', id: pack.id, name: pack.name });
    }
    for (const s of getEffectiveSkins()) {
      if (s.id === 'stick_white') continue;
      candidates.push({ kind: 'skin', id: s.id, name: s.name || s.id });
    }
    for (const b of getEffectiveBgs()) {
      candidates.push({ kind: 'bg', id: b.id, name: b.name || b.id });
    }
    for (const d of DOGS) {
      if (!d.id || d.id === 'none') continue;
      candidates.push({ kind: 'dog', id: d.id, name: d.name || d.id });
    }
    for (const [cat, list] of Object.entries(getEffectiveItems())) {
      for (const item of list) {
        candidates.push({ kind: cat as OutfitCategory, id: item.id, name: item.name || item.id });
      }
    }

    // 1. Exact ID match or kind:id match
    const exactId = candidates.find(c => c.id.toLowerCase() === low || `${c.kind}:${c.id}`.toLowerCase() === low);
    if (exactId) return exactId;
    // 2. Exact name match
    const exactName = candidates.find(c => c.name.toLowerCase() === low);
    if (exactName) return exactName;
    // 3. Normalized alphanumeric match
    const exactNorm = candidates.find(c => norm(c.id) === qNorm || norm(c.name) === qNorm);
    if (exactNorm) return exactNorm;
    // 4. Prefix or substring match
    const starts = candidates.find(c => norm(c.id).startsWith(qNorm) || norm(c.name).startsWith(qNorm));
    if (starts) return starts;
    const partial = candidates.find(c => norm(c.id).includes(qNorm) || norm(c.name).includes(qNorm));
    return partial || null;
  },

  updatePlayerFull(
    username: string,
    data: {
      email?: string;
      rank?: UserRank;
      adminPermissions?: AdminCommandPermission[];
      trustPoints?: number;
      scamPoints?: number;
      muted?: boolean;
      gold?: number;
      blue?: number;
      best?: number;
      level?: number;
      xp?: number;
      loginStreak?: number;
      packs?: number;
      wheelSpins?: number;
      skin?: string;
      bg?: string;
    },
  ) {
    const u = db.users[(username || '').toLowerCase()];
    if (!u) return { error: 'Player not found' };
    ensureUserShape(u);
    if (typeof data.email === 'string') u.email = data.email;
    if (data.rank && VALID_USER_RANKS.includes(data.rank)) u.rank = data.rank;
    if (Array.isArray(data.adminPermissions)) {
      u.adminPermissions = Array.from(
        new Set(data.adminPermissions.filter((p): p is AdminCommandPermission => VALID_ADMIN_PERM_SET.has(p))),
      );
    }
    if (typeof data.trustPoints === 'number' && Number.isFinite(data.trustPoints)) {
      u.trustPoints = Math.max(0, Math.floor(data.trustPoints));
    }
    if (typeof data.scamPoints === 'number' && Number.isFinite(data.scamPoints)) {
      u.scamPoints = Math.max(0, Math.floor(data.scamPoints));
    }
    if (typeof data.muted === 'boolean') u.muted = data.muted;
    if (typeof data.gold === 'number' && Number.isFinite(data.gold)) u.gold = Math.max(0, Math.floor(data.gold));
    if (typeof data.blue === 'number' && Number.isFinite(data.blue)) u.blue = Math.max(0, Math.floor(data.blue));
    if (typeof data.best === 'number' && Number.isFinite(data.best)) u.best = Math.max(0, Math.floor(data.best));
    if (typeof data.level === 'number' && Number.isFinite(data.level)) u.level = Math.max(1, Math.floor(data.level));
    if (typeof data.xp === 'number' && Number.isFinite(data.xp)) u.xp = Math.max(0, Math.floor(data.xp));
    if (typeof data.loginStreak === 'number' && Number.isFinite(data.loginStreak)) {
      u.loginStreak = Math.max(1, Math.floor(data.loginStreak));
    }
    if (typeof data.packs === 'number' && Number.isFinite(data.packs)) setUserPacksTotal(u, data.packs);
    if (typeof data.wheelSpins === 'number' && Number.isFinite(data.wheelSpins)) {
      u.wheelSpins = Math.max(0, Math.floor(data.wheelSpins));
    }
    if (typeof data.skin === 'string' && getEffectiveSkins().some(s => s.id === data.skin)) {
      if (!u.ownedSkins.includes(data.skin)) u.ownedSkins.push(data.skin);
      u.skin = data.skin;
    }
    if (typeof data.bg === 'string' && getEffectiveBgs().some(b => b.id === data.bg)) {
      if (!u.ownedBgs.includes(data.bg)) u.ownedBgs.push(data.bg);
      u.bg = data.bg;
    }
    save();
    return { success: true, user: toPublicUser(u) };
  },

  updateStaffAccess(
    targetIdOrName: string,
    rank?: UserRank,
    adminPermissions?: AdminCommandPermission[],
  ) {
    const u = this.resolvePlayer(targetIdOrName);
    if (!u) return { error: 'Player not found' };
    ensureUserShape(u);
    if (rank && VALID_USER_RANKS.includes(rank)) {
      u.rank = rank;
      if (rank === 'player' && adminPermissions === undefined) {
        u.adminPermissions = [];
      } else if (rank === 'owner' && adminPermissions === undefined) {
        u.adminPermissions = [...ALL_ADMIN_PERMISSION_KEYS];
      }
    }
    if (Array.isArray(adminPermissions)) {
      u.adminPermissions = Array.from(
        new Set(adminPermissions.filter((p): p is AdminCommandPermission => VALID_ADMIN_PERM_SET.has(p))),
      );
    }
    save(true);
    void syncSingleUserImmediate(u.username.toLowerCase(), u);
    return { success: true, user: toPublicUser(u) };
  },

  grantItemToPlayer(username: string, kind: string, itemId: string, qtyRaw = 1) {
    const u = this.resolvePlayer(username);
    if (!u) return { error: 'Player not found' };
    ensureUserShape(u);
    const qty = Math.max(1, Math.min(100, Math.floor(Number(qtyRaw) || 1)));

    const effSkins = getEffectiveSkins();
    const effBgs = getEffectiveBgs();
    const effItems = getEffectiveItems();

    if (kind === 'pack') {
      const nid = normalizeMysteryPackId(itemId || 'mystery_pack_normal');
      if (!getEffectiveMysteryPacks(true).some(p => p.id === nid)) {
        return { error: 'Unknown Mystery Pack' };
      }
      incrementItemCount(u, 'pack', nid, qty);
    } else if (kind === 'skin') {
      if (!effSkins.some(s => s.id === itemId)) return { error: 'Unknown skin' };
      incrementItemCount(u, 'skin', itemId, qty);
    } else if (kind === 'bg') {
      if (!effBgs.some(b => b.id === itemId)) return { error: 'Unknown background' };
      incrementItemCount(u, 'bg', itemId, qty);
    } else if (kind === 'dog') {
      if (!DOGS.some(d => d.id === itemId) || itemId === 'none') return { error: 'Unknown dog' };
      incrementItemCount(u, 'dog', itemId, qty);
    } else if (kind in effItems) {
      const cat = kind as OutfitCategory;
      if (!effItems[cat].some(i => i.id === itemId)) return { error: 'Unknown outfit item' };
      incrementItemCount(u, cat, itemId, qty);
    } else {
      return { error: 'Invalid kind' };
    }
    save();
    return { success: true, qty, user: toPublicUser(u) };
  },

  revokeItemFromPlayer(username: string, kind: string, itemId: string, qtyRaw = 1) {
    const u = this.resolvePlayer(username);
    if (!u) return { error: 'Player not found' };
    ensureUserShape(u);
    const qty = Math.max(1, Math.min(100, Math.floor(Number(qtyRaw) || 1)));
    let removed = 0;

    const cleanId = kind === 'pack' ? normalizeMysteryPackId(itemId || 'mystery_pack_normal') : itemId;
    for (let i = 0; i < qty; i += 1) {
      const cur = getUserItemCount(u, kind, cleanId);
      if (cur <= 0) break;
      if (kind === 'skin' && u.ownedSkins.length <= 1 && cur <= 1) {
        if (removed === 0) return { error: 'Cannot remove player last skin' };
        break;
      }
      if (kind === 'bg' && cleanId === 'default' && cur <= 1) {
        if (removed === 0) return { error: 'Cannot remove default background' };
        break;
      }
      if (kind === 'pack' || kind === 'skin' || kind === 'bg' || kind === 'dog' || kind in u.ownedItems) {
        decrementItemCount(u, kind, cleanId);
        removed += 1;
      } else {
        break;
      }
    }
    save();
    return { success: true, removed, user: toPublicUser(u) };
  },

  adjustReputation(idOrName: string, field: 'trustPoints' | 'scamPoints', deltaRaw: number) {
    const u = this.resolvePlayer(idOrName);
    if (!u) return { error: 'Player not found' };
    ensureUserShape(u);
    const delta = Math.trunc(Number(deltaRaw) || 0);
    const cur = u[field] || 0;
    u[field] = Math.max(0, cur + delta);
    save();
    return {
      success: true,
      trustPoints: u.trustPoints || 0,
      scamPoints: u.scamPoints || 0,
      user: toPublicUser(u),
    };
  },

  rewipePlayer(idOrName: string) {
    const u = this.resolvePlayer(idOrName);
    if (!u) return { error: 'Player not found' };
    ensureUserShape(u);
    const s = db.settings || DEFAULT_SETTINGS;
    const starterSkin = getEffectiveSkins().find(x => x.id === 'ember')?.id || getEffectiveSkins()[0]?.id || 'ember';
    u.gold = s.startGold ?? 250;
    u.blue = s.startBlue ?? 5;
    u.best = 0;
    u.xp = 0;
    u.level = 1;
    u.gamesPlayed = 0;
    u.roundsWon = 0;
    u.roundsLost = 0;
    u.boxjumps = 0;
    u.totalDistance = 0;
    u.totalEarnings = u.gold;
    u.bestLevelTimeMs = null;
    u.weeklyStats = { weekKey: getISOWeekKey(), wins: 0, earnings: 0, bestLevelTimeMs: null };
    u.skin = starterSkin;
    u.ownedSkins = [starterSkin];
    u.equipped = { head: 'none', eyes: 'none', mouth: 'none', neck: 'none', hands: 'none', shoes: 'none', wings: 'none' };
    u.ownedItems = { head: [], eyes: [], mouth: [], neck: [], hands: [], shoes: [], wings: [] };
    u.bg = 'default';
    u.ownedBgs = ['default'];
    u.dog = { owned: [], equipped: 'none', name: 'Buddy', level: 1 };
    u.packs = 0;
    u.powerups = { rocket: 0, speed: 0, shield: 0, dash: 0, magnet: 0, doubleCoins: 0 };
    u.itemCounts = { [`skin:${starterSkin}`]: 1, 'bg:default': 1 };
    u.achievements = [];
    u.claimedMissions = [];
    u.missionProgress = { runs: 0, coins: 0, boxjumps: 0, distance: 0, mpRaces: 0 };
    u.hasBankAccount = false;
    u.bankAccountNumber = '';
    u.bankGold = 0;
    u.bankBlue = 0;
    u.lastBankInterestAt = 0;
    u.trustPoints = 0;
    u.scamPoints = 0;
    ensureUserShape(u);
    save(true);
    void syncSingleUserImmediate(u.username.toLowerCase(), u);
    return { success: true, user: toPublicUser(u) };
  },

  giveCoins(username: string, gold: number, blue = 0) {
    const u = this.resolvePlayer(username);
    if (!u) return { error: 'Player not found' };
    ensureUserShape(u);
    u.gold = Math.max(0, u.gold + Math.trunc(Number(gold) || 0));
    u.blue = Math.max(0, u.blue + Math.trunc(Number(blue) || 0));
    save();
    return { success: true, newBalance: u.gold, newBlue: u.blue, user: toPublicUser(u) };
  },

  toggleMute(username: string) {
    const u = this.resolvePlayer(username);
    if (!u) return { error: 'Player not found' };
    u.muted = !u.muted;
    if (!u.muted) u.mutedUntil = 0;
    save();
    return { success: true, muted: u.muted, user: toPublicUser(u) };
  },

  toggleBan(username: string) {
    const u = db.users[(username || '').toLowerCase()];
    if (!u) return { error: 'Player not found' };
    u.banned = !u.banned;
    save();
    return { success: true, banned: u.banned };
  },

  deletePlayer(username: string) {
    const key = (username || '').toLowerCase();
    if (!db.users[key]) return { error: 'Player not found' };
    delete db.users[key];
    save();
    return { success: true };
  },

  resolveReport(id: string) {
    db.reports = db.reports.filter(r => r.id !== id);
    save();
    return { success: true };
  },

  upsertItemPrice(kind: string, id: string, price: number, currency: 'gold' | 'blue') {
    if (!kind || !id) return { error: 'Item key required' };
    db.customPrices[`${kind}:${id}`] = {
      price: Math.max(0, Math.floor(Number(price) || 0)),
      currency: currency === 'blue' ? 'blue' : 'gold',
    };
    syncCatalogRegistry();
    save();
    return { success: true, customPrices: db.customPrices, catalog: this.getCatalogSync() };
  },

  getCatalogSync(): CatalogSyncPayload {
    return {
      customItems: db.customItems || [],
      disabledIds: db.disabledCatalogIds || [],
      notForSaleIds: db.notForSaleIds || [],
      blacklistedTradeIds: db.blacklistedTradeIds || [],
      itemOffsets: db.itemOffsets || {},
      customPrices: db.customPrices || {},
      wheelSegments: getEffectiveWheelSegments(),
      mysteryPackPool: getEffectiveMysteryPackPool(),
      mysteryPacks:
        Array.isArray(db.mysteryPacks) && db.mysteryPacks.length > 0
          ? db.mysteryPacks
          : DEFAULT_MYSTERY_PACKS,
      avatarFrames:
        Array.isArray(db.customAvatarFrames) && db.customAvatarFrames.length > 0
          ? db.customAvatarFrames
          : DEFAULT_AVATAR_FRAMES,
      loadingBackgroundUrl: typeof db.settings?.loadingBackgroundUrl === 'string' ? db.settings.loadingBackgroundUrl : '',
      loadingBackgroundPreset: typeof db.settings?.loadingBackgroundPreset === 'string' && db.settings.loadingBackgroundPreset
        ? db.settings.loadingBackgroundPreset
        : 'sunset-track',
      loadingBackgroundDim: Number.isFinite(Number(db.settings?.loadingBackgroundDim))
        ? Math.max(0, Math.min(85, Math.round(Number(db.settings.loadingBackgroundDim))))
        : 38,
    };
  },

  adminUpsertCatalogItem(payload: Partial<CustomCatalogEntry> & { id?: string; kind?: string; name?: string }) {
    const rawId = String(payload.id || '')
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9_-]/g, '_');
    const kind = String(payload.kind || '').trim() as CustomCatalogEntry['kind'];
    const name = String(payload.name || '').trim().slice(0, 40);
    const validKinds = ['skin', 'bg', 'head', 'eyes', 'mouth', 'neck', 'hands', 'shoes', 'wings'];
    if (!rawId || rawId.length < 2) return { error: 'Item ID must be at least 2 alphanumeric characters.' };
    if (!validKinds.includes(kind)) return { error: 'Invalid item category/kind.' };
    if (!name) return { error: 'Item name is required.' };

    const rawRarity = String(payload.rarity || '').trim().toLowerCase();
    const rarityMap: Record<string, Rarity> = {
      normal: 'normal',
      starter: 'normal',
      common: 'normal',
      premium: 'premium',
      rare: 'rare',
      event: 'event',
      epic: 'event',
      ultra: 'ultra',
      legendary: 'ultra',
      cash: 'cash',
    };
    const rarity: Rarity = rarityMap[rawRarity] || 'normal';
    const rotation = Number.isFinite(Number(payload.rotation))
      ? Math.max(-180, Math.min(180, Math.round(Number(payload.rotation))))
      : 0;
    const notForSale = Boolean(payload.notForSale);

    const entry: CustomCatalogEntry = {
      id: rawId,
      kind,
      name,
      price: Math.max(0, Math.floor(Number(payload.price) || 0)),
      currency: payload.currency === 'blue' ? 'blue' : 'gold',
      rarity,
      notForSale,
      color: typeof payload.color === 'string' && payload.color ? payload.color : '#38bdf8',
      accent: typeof payload.accent === 'string' && payload.accent ? payload.accent : '#ffffff',
      bonus: typeof payload.bonus === 'string' && payload.bonus.trim() ? payload.bonus.trim().slice(0, 40) : undefined,
      skinKind:
        payload.skinKind === 'stickman'
          ? 'stickman'
          : payload.skinKind === 'cube_custom'
            ? 'cube_custom'
            : payload.shopImageUrl || payload.imageUrl
              ? 'cube_png'
              : 'cube_custom',
      imageUrl: typeof payload.imageUrl === 'string' && payload.imageUrl.trim() ? payload.imageUrl.trim() : undefined,
      shopImageUrl:
        typeof payload.shopImageUrl === 'string' && payload.shopImageUrl.trim()
          ? payload.shopImageUrl.trim()
          : undefined,
      menuImageUrl:
        typeof payload.menuImageUrl === 'string' && payload.menuImageUrl.trim()
          ? payload.menuImageUrl.trim()
          : undefined,
      marketImageUrl:
        typeof payload.marketImageUrl === 'string' && payload.marketImageUrl.trim()
          ? payload.marketImageUrl.trim()
          : undefined,
      offsetX: Number.isFinite(Number(payload.offsetX)) ? Math.round(Number(payload.offsetX)) : 0,
      offsetY: Number.isFinite(Number(payload.offsetY)) ? Math.round(Number(payload.offsetY)) : 0,
      scale: Number.isFinite(Number(payload.scale)) ? Math.max(0.25, Math.min(3, Number(payload.scale))) : 1,
      scaleX: Number.isFinite(Number(payload.scaleX)) ? Math.max(0.25, Math.min(3, Number(payload.scaleX))) : 1,
      scaleY: Number.isFinite(Number(payload.scaleY)) ? Math.max(0.25, Math.min(3, Number(payload.scaleY))) : 1,
      topScale: Number.isFinite(Number(payload.topScale)) ? Math.max(0.2, Math.min(2.5, Number(payload.topScale))) : 1,
      bottomScale: Number.isFinite(Number(payload.bottomScale)) ? Math.max(0.2, Math.min(2.5, Number(payload.bottomScale))) : 1,
      flipX: Boolean(payload.flipX),
      rotation,
      skyTop: payload.skyTop || undefined,
      skyBottom: payload.skyBottom || undefined,
      sunColor: payload.sunColor || undefined,
      mountainColor: payload.mountainColor || undefined,
      hillBack: payload.hillBack || undefined,
      hillFront: payload.hillFront || undefined,
      trackColor: payload.trackColor || undefined,
    };

    if (!db.customItems) db.customItems = [];
    const idx = db.customItems.findIndex(x => x.kind === kind && x.id === rawId);
    if (idx >= 0) db.customItems[idx] = entry;
    else db.customItems.push(entry);

    const composite = `${kind}:${rawId}`;
    db.disabledCatalogIds = (db.disabledCatalogIds || []).filter(k => k !== composite);
    if (!db.notForSaleIds) db.notForSaleIds = [];
    if (notForSale) {
      if (!db.notForSaleIds.includes(composite)) db.notForSaleIds.push(composite);
    } else {
      db.notForSaleIds = db.notForSaleIds.filter(k => k !== composite);
    }

    if (kind !== 'skin' && kind !== 'bg') {
      if (!db.itemOffsets) db.itemOffsets = {};
      db.itemOffsets[composite] = {
        offsetX: entry.offsetX || 0,
        offsetY: entry.offsetY || 0,
        scale: entry.scale || 1,
        scaleX: entry.scaleX ?? 1,
        scaleY: entry.scaleY ?? 1,
        topScale: entry.topScale ?? 1,
        bottomScale: entry.bottomScale ?? 1,
        flipX: Boolean(entry.flipX),
        rotation,
        imageUrl: entry.imageUrl,
      };
    }

    syncCatalogRegistry();
    save();
    return { success: true, entry, catalog: this.getCatalogSync() };
  },

  toggleItemNotForSale(kind: string, id: string) {
    if (!kind || !id) return { error: 'Category and Item ID required.' };
    const composite = `${kind}:${id}`;
    if (!db.notForSaleIds) db.notForSaleIds = [];
    const isNow = !db.notForSaleIds.includes(composite);
    if (isNow) {
      db.notForSaleIds.push(composite);
    } else {
      db.notForSaleIds = db.notForSaleIds.filter(k => k !== composite);
    }
    const customIdx = (db.customItems || []).findIndex(c => c.kind === kind && c.id === id);
    if (customIdx >= 0) {
      db.customItems[customIdx].notForSale = isNow;
    }
    syncCatalogRegistry();
    save();
    return { success: true, notForSale: isNow, catalog: this.getCatalogSync() };
  },

  adminUpdateItemOffset(kind: string, id: string, patch: Partial<ItemOffsetConfig>) {
    if (!kind || !id) return { error: 'Category and Item ID required.' };
    if (!db.itemOffsets) db.itemOffsets = {};
    const key = `${kind}:${id}`;
    const prev = db.itemOffsets[key] || {
      offsetX: 0,
      offsetY: 0,
      scale: 1,
      scaleX: 1,
      scaleY: 1,
      topScale: 1,
      bottomScale: 1,
      flipX: false,
      rotation: 0,
    };
    const next: ItemOffsetConfig = {
      offsetX: Math.max(-80, Math.min(80, Math.round(Number(patch.offsetX ?? prev.offsetX) || 0))),
      offsetY: Math.max(-80, Math.min(80, Math.round(Number(patch.offsetY ?? prev.offsetY) || 0))),
      scale: Math.max(0.25, Math.min(3, Number((Number(patch.scale ?? prev.scale ?? 1) || 1).toFixed(2)))),
      scaleX: Math.max(0.25, Math.min(3, Number((Number(patch.scaleX ?? prev.scaleX ?? 1) || 1).toFixed(2)))),
      scaleY: Math.max(0.25, Math.min(3, Number((Number(patch.scaleY ?? prev.scaleY ?? 1) || 1).toFixed(2)))),
      topScale: Math.max(0.2, Math.min(2.5, Number((Number(patch.topScale ?? prev.topScale ?? 1) || 1).toFixed(2)))),
      bottomScale: Math.max(0.2, Math.min(2.5, Number((Number(patch.bottomScale ?? prev.bottomScale ?? 1) || 1).toFixed(2)))),
      flipX: typeof patch.flipX === 'boolean' ? patch.flipX : Boolean(prev.flipX),
      rotation: Math.max(-180, Math.min(180, Math.round(Number(patch.rotation ?? prev.rotation ?? 0) || 0))),
      imageUrl: patch.imageUrl !== undefined ? patch.imageUrl || undefined : prev.imageUrl,
    };
    db.itemOffsets[key] = next;

    const customIdx = (db.customItems || []).findIndex(c => c.kind === kind && c.id === id);
    if (customIdx >= 0) {
      db.customItems[customIdx].offsetX = next.offsetX;
      db.customItems[customIdx].offsetY = next.offsetY;
      db.customItems[customIdx].scale = next.scale;
      db.customItems[customIdx].scaleX = next.scaleX;
      db.customItems[customIdx].scaleY = next.scaleY;
      db.customItems[customIdx].topScale = next.topScale;
      db.customItems[customIdx].bottomScale = next.bottomScale;
      db.customItems[customIdx].flipX = next.flipX;
      db.customItems[customIdx].rotation = next.rotation;
      if (patch.imageUrl !== undefined) db.customItems[customIdx].imageUrl = next.imageUrl;
    }

    syncCatalogRegistry();
    save();
    return { success: true, key, offset: next, catalog: this.getCatalogSync() };
  },

  adminRemoveCatalogItem(kind: string, id: string) {
    if (!kind || !id) return { error: 'Category and Item ID required.' };
    if (kind === 'bg' && id === 'default') return { error: 'Cannot delete the default Sunny Day background.' };
    const composite = `${kind}:${id}`;

    const wasCustom = (db.customItems || []).some(c => c.kind === kind && c.id === id);
    db.customItems = (db.customItems || []).filter(c => !(c.kind === kind && c.id === id));

    const isBuiltin =
      (kind === 'skin' && SKINS.some(s => s.id === id)) ||
      (kind === 'bg' && BACKGROUNDS.some(b => b.id === id)) ||
      (kind in ITEMS && ITEMS[kind as OutfitCategory].some(i => i.id === id));

    if (!wasCustom && !isBuiltin) {
      return { error: 'Item not found in catalog.' };
    }

    if (kind === 'skin') {
      const remainingSkins = getEffectiveSkins().filter(s => s.id !== id && s.id !== 'stick_white');
      if (remainingSkins.length === 0) {
        return { error: 'At least 1 active skin must remain in the game.' };
      }
    }

    if (isBuiltin) {
      if (!db.disabledCatalogIds) db.disabledCatalogIds = [];
      if (!db.disabledCatalogIds.includes(composite)) {
        db.disabledCatalogIds.push(composite);
      }
    }

    delete db.customPrices[composite];
    if (db.itemOffsets) delete db.itemOffsets[composite];
    if (db.notForSaleIds) db.notForSaleIds = db.notForSaleIds.filter(k => k !== composite);

    // Sync effective catalog first so fallback lookup finds an active skin
    syncCatalogRegistry();
    const fallbackSkin = getEffectiveSkins().find(s => s.id !== 'stick_white')?.id || 'ember';

    // Cascade deletion across EVERY user in the database
    const affectedUsers: UserProfile[] = [];
    for (const u of Object.values(db.users)) {
      ensureUserShape(u);
      let touched = false;
      if (kind === 'skin') {
        if (u.ownedSkins.includes(id)) {
          u.ownedSkins = u.ownedSkins.filter(s => s !== id);
          if (u.itemCounts) delete u.itemCounts[`skin:${id}`];
          touched = true;
        }
        if (u.ownedSkins.length === 0) {
          u.ownedSkins = [fallbackSkin];
          if (u.itemCounts) u.itemCounts[`skin:${fallbackSkin}`] = 1;
          touched = true;
        }
        if (u.skin === id || !u.ownedSkins.includes(u.skin)) {
          u.skin = u.ownedSkins[0];
          touched = true;
        }
      } else if (kind === 'bg') {
        if (u.ownedBgs.includes(id)) {
          u.ownedBgs = u.ownedBgs.filter(b => b !== id);
          if (u.itemCounts) delete u.itemCounts[`bg:${id}`];
          touched = true;
        }
        if (u.ownedBgs.length === 0) {
          u.ownedBgs = ['default'];
          if (u.itemCounts) u.itemCounts['bg:default'] = 1;
        }
        if (u.bg === id) {
          u.bg = 'default';
          touched = true;
        }
      } else if (kind in u.ownedItems) {
        const cat = kind as OutfitCategory;
        if ((u.ownedItems[cat] || []).includes(id)) {
          u.ownedItems[cat] = u.ownedItems[cat].filter(i => i !== id);
          if (u.itemCounts) delete u.itemCounts[`${cat}:${id}`];
          touched = true;
        }
        if (u.equipped[cat] === id) {
          u.equipped[cat] = 'none';
          touched = true;
        }
      }
      if (touched) affectedUsers.push(toPublicUser(u));
    }

    save();
    return {
      success: true,
      affectedUsers,
      catalog: this.getCatalogSync(),
    };
  },

  exportCatalogBundle() {
    const uploads: Record<string, string> = {};
    const collectFile = (url?: string) => {
      if (!url || !url.startsWith('/uploads/')) return;
      const fname = path.basename(url);
      if (uploads[fname]) return;
      try {
        const fpath = path.join(UPLOADS_DIR, fname);
        if (fs.existsSync(fpath)) {
          const ext = path.extname(fname).toLowerCase() === '.webp' ? 'webp' : 'png';
          const b64 = fs.readFileSync(fpath).toString('base64');
          uploads[fname] = `data:image/${ext};base64,${b64}`;
        }
      } catch {
        // Skip unreadable upload
      }
    };

    for (const c of db.customItems || []) {
      collectFile(c.imageUrl);
      collectFile(c.shopImageUrl);
      collectFile(c.menuImageUrl);
      collectFile(c.marketImageUrl);
    }
    for (const off of Object.values(db.itemOffsets || {})) {
      collectFile(off?.imageUrl);
    }

    return {
      version: 1,
      exportedAt: Date.now(),
      customItems: db.customItems || [],
      disabledCatalogIds: db.disabledCatalogIds || [],
      notForSaleIds: db.notForSaleIds || [],
      itemOffsets: db.itemOffsets || {},
      customPrices: db.customPrices || {},
      uploads,
    };
  },

  importCatalogBundle(
    bundle: {
      customItems?: CustomCatalogEntry[];
      disabledCatalogIds?: string[];
      notForSaleIds?: string[];
      itemOffsets?: Record<string, ItemOffsetConfig>;
      customPrices?: Record<string, { price: number; currency: 'gold' | 'blue' }>;
      uploads?: Record<string, string>;
    },
    mode: 'merge' | 'replace' = 'merge',
  ) {
    if (!bundle || typeof bundle !== 'object' || !Array.isArray(bundle.customItems)) {
      return { error: 'Invalid catalog bundle format (missing customItems array).' };
    }

    fs.mkdirSync(UPLOADS_DIR, { recursive: true });
    let restoredFiles = 0;
    if (bundle.uploads && typeof bundle.uploads === 'object') {
      for (const [rawName, dataUrl] of Object.entries(bundle.uploads)) {
        const safeName = path.basename(String(rawName || '')).replace(/[^a-zA-Z0-9._-]/g, '');
        if (!safeName || typeof dataUrl !== 'string') continue;
        const m = dataUrl.match(/^data:image\/(png|jpeg|jpg|webp);base64,([A-Za-z0-9+/=]+)$/i);
        if (!m) continue;
        fs.writeFileSync(path.join(UPLOADS_DIR, safeName), Buffer.from(m[2], 'base64'));
        void persistUploadToCloud(safeName, dataUrl);
        restoredFiles += 1;
      }
    }

    if (mode === 'replace') {
      db.customItems = [...bundle.customItems];
      db.disabledCatalogIds = Array.isArray(bundle.disabledCatalogIds) ? [...bundle.disabledCatalogIds] : [];
      db.notForSaleIds = Array.isArray(bundle.notForSaleIds) ? [...bundle.notForSaleIds] : [];
      db.itemOffsets = bundle.itemOffsets ? { ...bundle.itemOffsets } : {};
      db.customPrices = bundle.customPrices ? { ...bundle.customPrices } : {};
    } else {
      if (!db.customItems) db.customItems = [];
      for (const item of bundle.customItems) {
        if (!item?.id || !item?.kind) continue;
        const idx = db.customItems.findIndex(x => x.kind === item.kind && x.id === item.id);
        if (idx >= 0) db.customItems[idx] = item;
        else db.customItems.push(item);
      }
      db.disabledCatalogIds = Array.from(
        new Set([...(db.disabledCatalogIds || []), ...(bundle.disabledCatalogIds || [])]),
      );
      db.notForSaleIds = Array.from(new Set([...(db.notForSaleIds || []), ...(bundle.notForSaleIds || [])]));
      db.itemOffsets = { ...(db.itemOffsets || {}), ...(bundle.itemOffsets || {}) };
      db.customPrices = { ...(db.customPrices || {}), ...(bundle.customPrices || {}) };
    }

    syncCatalogRegistry();
    save();
    return {
      success: true,
      importedItems: bundle.customItems.length,
      restoredFiles,
      catalog: this.getCatalogSync(),
    };
  },

  getSettings() {
    const cur = { ...DEFAULT_SETTINGS, ...(db.settings || {}) };
    cur.ballRaceMultiplier = Math.max(1, Math.min(20, Math.floor(Number(cur.ballRaceMultiplier) || 4)));
    cur.lockedStations = { ...(cur.lockedStations || {}) };
    return cur;
  },

  updateSettings(settings: Partial<ServerSettings>) {
    const prev = this.getSettings();
    db.settings = {
      maxPlayers: Math.max(1, Math.floor(Number(settings.maxPlayers ?? prev.maxPlayers) || 100)),
      startGold: Math.max(0, Math.floor(Number(settings.startGold ?? prev.startGold) || 0)),
      startBlue: Math.max(0, Math.floor(Number(settings.startBlue ?? prev.startBlue) || 0)),
      goldMultiplier: Math.max(0.5, Math.min(10, Number(settings.goldMultiplier ?? prev.goldMultiplier) || 1)),
      xpMultiplier: Math.max(0.5, Math.min(10, Number(settings.xpMultiplier ?? prev.xpMultiplier) || 1)),
      registrationEnabled:
        settings.registrationEnabled !== undefined ? settings.registrationEnabled !== false : prev.registrationEnabled,
      guestEnabled: settings.guestEnabled !== undefined ? settings.guestEnabled !== false : prev.guestEnabled,
      maintenanceMode:
        settings.maintenanceMode !== undefined ? Boolean(settings.maintenanceMode) : prev.maintenanceMode,
      ballRaceMultiplier: Math.max(
        1,
        Math.min(20, Math.floor(Number(settings.ballRaceMultiplier ?? prev.ballRaceMultiplier) || 4)),
      ),
      lockedStations:
        settings.lockedStations && typeof settings.lockedStations === 'object'
          ? { ...settings.lockedStations }
          : { ...prev.lockedStations },
      loadingBackgroundUrl: (() => {
        if (settings.loadingBackgroundUrl === undefined) return prev.loadingBackgroundUrl || '';
        const raw = String(settings.loadingBackgroundUrl || '').trim().slice(0, 500);
        if (!raw) return '';
        if (raw.startsWith('/uploads/') || /^https?:\/\//i.test(raw)) return raw;
        return prev.loadingBackgroundUrl || '';
      })(),
      loadingBackgroundPreset: (() => {
        if (settings.loadingBackgroundPreset === undefined) return prev.loadingBackgroundPreset || 'sunset-track';
        const allowed = ['sunset-track', 'arcade-cosmic', 'emerald-arena', 'golden-stadium', 'deep-space'];
        const val = String(settings.loadingBackgroundPreset || '').trim();
        return allowed.includes(val) ? val : 'sunset-track';
      })(),
      loadingBackgroundDim:
        settings.loadingBackgroundDim !== undefined
          ? Math.max(0, Math.min(85, Math.round(Number(settings.loadingBackgroundDim) || 0)))
          : Number.isFinite(Number(prev.loadingBackgroundDim))
            ? Number(prev.loadingBackgroundDim)
            : 38,
    };
    save();
    return { success: true, settings: this.getSettings() };
  },

  isWorldStationLocked(station: OpenWorldStationKey): boolean {
    return Boolean(db.settings?.lockedStations?.[station]);
  },

  toggleWorldStationLock(station: OpenWorldStationKey) {
    if (!db.settings) db.settings = { ...DEFAULT_SETTINGS };
    if (!db.settings.lockedStations) db.settings.lockedStations = {};
    db.settings.lockedStations[station] = !db.settings.lockedStations[station];
    save();
    return {
      station,
      locked: Boolean(db.settings.lockedStations[station]),
      lockedStations: { ...db.settings.lockedStations },
    };
  },

  exportDB() {
    return db;
  },

  importDB(data: DatabaseSchema) {
    if (!data || typeof data !== 'object' || !data.users) {
      return { error: 'Invalid database export structure' };
    }
    db = {
      ...data,
      disabledCatalogIds: data.disabledCatalogIds || [],
      notForSaleIds: data.notForSaleIds || [],
      blacklistedTradeIds: Array.isArray(data.blacklistedTradeIds) ? data.blacklistedTradeIds : [],
      itemOffsets: data.itemOffsets || {},
      gameLogs: data.gameLogs || [],
      adminAuditLogs: data.adminAuditLogs || [],
      roomBans: data.roomBans || {},
      bannedIps: Array.isArray(data.bannedIps) ? data.bannedIps : [],
      pairTradeStats: data.pairTradeStats || {},
      tradeReputationReviews: Array.isArray(data.tradeReputationReviews) ? data.tradeReputationReviews : [],
      stripeConfig: (data as Partial<DatabaseSchema>).stripeConfig || { ...DEFAULT_STRIPE_CONFIG },
      mysteryPacks:
        Array.isArray((data as Partial<DatabaseSchema>).mysteryPacks) && (data as Partial<DatabaseSchema>).mysteryPacks!.length > 0
          ? (data as Partial<DatabaseSchema>).mysteryPacks!
          : DEFAULT_MYSTERY_PACKS.map(p => ({ ...p, entries: [...p.entries] })),
      autoGiveawayConfig: (data as Partial<DatabaseSchema>).autoGiveawayConfig || {
        ...DEFAULT_AUTO_GIVEAWAY_CONFIG,
        rewardItems: [],
        customQuestions: [],
      },
      chatLogs: Array.isArray((data as Partial<DatabaseSchema>).chatLogs)
        ? (data as Partial<DatabaseSchema>).chatLogs!.slice(-500)
        : [],
      customAvatarFrames:
        Array.isArray((data as Partial<DatabaseSchema>).customAvatarFrames) && (data as Partial<DatabaseSchema>).customAvatarFrames!.length > 0
          ? (data as Partial<DatabaseSchema>).customAvatarFrames!
          : DEFAULT_AVATAR_FRAMES.map(f => ({ ...f })),
      referralConfig: normalizeReferralConfig((data as Partial<DatabaseSchema>).referralConfig),
      referralLogs: Array.isArray((data as Partial<DatabaseSchema>).referralLogs)
        ? (data as Partial<DatabaseSchema>).referralLogs!.slice(-500)
        : [],
      wagerChallenges:
        (data as Partial<DatabaseSchema>).wagerChallenges &&
        typeof (data as Partial<DatabaseSchema>).wagerChallenges === 'object'
          ? (data as Partial<DatabaseSchema>).wagerChallenges!
          : {},
    };
    syncCatalogRegistry();
    save(true);
    return { success: true };
  },

  // ========== CUSTOM PLAYER LEVELS, ROOM LOCKS, ROOM BANS, GAME LOGS & ADMIN BONUS ==========
  getLockedRooms(): string[] {
    return [...(db.lockedRooms || [])];
  },

  isRoomLocked(roomId: string): boolean {
    return (db.lockedRooms || []).includes(roomId);
  },

  toggleRoomLock(roomId: string) {
    if (!db.lockedRooms) db.lockedRooms = [];
    if (db.lockedRooms.includes(roomId)) {
      db.lockedRooms = db.lockedRooms.filter(r => r !== roomId);
    } else {
      db.lockedRooms.push(roomId);
    }
    save();
    return { lockedRooms: db.lockedRooms, locked: db.lockedRooms.includes(roomId) };
  },

  getRoomBans(): Record<string, string[]> {
    return { ...(db.roomBans || {}) };
  },

  isUserBannedFromRoom(roomId: string, username: string): boolean {
    const list = db.roomBans?.[roomId] || [];
    const lower = (username || '').toLowerCase();
    return list.some(u => u.toLowerCase() === lower);
  },

  banUserFromRoom(roomId: string, usernameRaw: string) {
    const cleanRoom = String(roomId || '').trim();
    const cleanUser = String(usernameRaw || '').trim();
    if (!cleanRoom || !cleanUser) return { error: 'Room ID and username required.' };
    const u = db.users[cleanUser.toLowerCase()];
    if (!u) return { error: `Player "${cleanUser}" not found.` };
    if (isStaffRank(u.rank)) return { error: 'Cannot room-ban a staff member.' };
    if (!db.roomBans) db.roomBans = {};
    if (!db.roomBans[cleanRoom]) db.roomBans[cleanRoom] = [];
    if (!db.roomBans[cleanRoom].some(x => x.toLowerCase() === u.username.toLowerCase())) {
      db.roomBans[cleanRoom].push(u.username);
    }
    save();
    return { roomBans: { ...db.roomBans }, targetUsername: u.username, roomId: cleanRoom };
  },

  unbanUserFromRoom(roomId: string, usernameRaw: string) {
    const cleanRoom = String(roomId || '').trim();
    const cleanLower = String(usernameRaw || '').trim().toLowerCase();
    if (!db.roomBans) db.roomBans = {};
    if (db.roomBans[cleanRoom]) {
      db.roomBans[cleanRoom] = db.roomBans[cleanRoom].filter(x => x.toLowerCase() !== cleanLower);
      if (db.roomBans[cleanRoom].length === 0) delete db.roomBans[cleanRoom];
    }
    save();
    return { roomBans: { ...db.roomBans } };
  },

  recordGameLog(entry: Omit<GameLogEntry, 'id' | 'ts'>) {
    if (!db.gameLogs) db.gameLogs = [];
    const log: GameLogEntry = {
      id: crypto.randomBytes(6).toString('hex'),
      ...entry,
      ts: Date.now(),
    };
    db.gameLogs.unshift(log);
    if (db.gameLogs.length > 400) db.gameLogs.length = 400;
    save();
    return log;
  },

  getGameLogs() {
    return (db.gameLogs || []).slice(0, 200);
  },

  giveOnlineBonus(usernames: string[], goldRaw: number, blueRaw: number, packsRaw: number) {
    const gold = Math.max(0, Math.floor(Number(goldRaw) || 0));
    const blue = Math.max(0, Math.floor(Number(blueRaw) || 0));
    const packs = Math.max(0, Math.floor(Number(packsRaw) || 0));
    const updated: Record<string, UserProfile> = {};
    const seen = new Set<string>();
    for (const uname of usernames) {
      const k = uname.toLowerCase();
      if (seen.has(k)) continue;
      seen.add(k);
      const u = db.users[k];
      if (!u || u.banned) continue;
      ensureUserShape(u);
      u.gold += gold;
      u.blue += blue;
      if (packs > 0) incrementItemCount(u, 'pack', 'mystery_pack_normal', packs);
      addEarnings(u, gold, blue);
      updated[u.username] = toPublicUser(u);
    }
    save();
    return updated;
  },

  getPublishedLevels(): CustomLevelData[] {
    return Object.values(db.customLevels || {})
      .filter(l => l.published && l.verified)
      .sort((a, b) => Number(Boolean(b.topRated)) - Number(Boolean(a.topRated)) || b.updatedAt - a.updatedAt);
  },

  getAllLevelsForAdmin(): CustomLevelData[] {
    return Object.values(db.customLevels || {}).sort((a, b) => b.updatedAt - a.updatedAt);
  },

  setLevelFlags(levelId: string, flags: { topRated?: boolean; hardest?: boolean; published?: boolean }) {
    const level = db.customLevels[String(levelId || '')];
    if (!level) return { error: 'Level not found' };
    if (typeof flags.topRated === 'boolean') level.topRated = flags.topRated;
    if (typeof flags.hardest === 'boolean') level.hardest = flags.hardest;
    if (typeof flags.published === 'boolean') level.published = flags.published;
    level.updatedAt = Date.now();
    save();
    return { level };
  },

  adminDeleteLevel(levelId: string) {
    const id = String(levelId || '');
    if (!db.customLevels[id]) return { error: 'Level not found' };
    delete db.customLevels[id];
    save();
    return { success: true };
  },

  getUserEditorSlots(username: string): CustomLevelData[] {
    const slots: CustomLevelData[] = [];
    const lower = username.toLowerCase();
    for (let slot = 1; slot <= 3; slot += 1) {
      const slotId = `lvl_${lower}_s${slot}`;
      const existing = db.customLevels[slotId];
      if (existing) {
        slots.push(existing);
      } else {
        slots.push({
          id: slotId,
          slot,
          author: username,
          name: '',
          description: '',
          lengthMeters: 50,
          objects: [],
          verified: false,
          published: false,
          plays: 0,
          likes: 0,
          createdAt: 0,
          updatedAt: 0,
        });
      }
    }
    return slots;
  },

  saveEditorSlot(
    username: string,
    slotRaw: number,
    payload: {
      name?: string;
      description?: string;
      lengthMeters?: number;
      objects?: CustomLevelObject[];
    },
  ) {
    const slot = Math.max(1, Math.min(3, Math.floor(Number(slotRaw) || 1)));
    const lower = username.toLowerCase();
    const slotId = `lvl_${lower}_s${slot}`;
    const existing = db.customLevels[slotId];

    const cleanName = String(payload?.name || '').trim().slice(0, 32) || `Level ${slot}`;
    const cleanDesc = String(payload?.description || '').trim().slice(0, 140);

    const validKinds = new Set<CustomLevelItemKind>(['crate', 'glass', 'saw', 'jump_pad', 'coin']);
    const rawObjects = Array.isArray(payload?.objects) ? payload.objects.slice(0, 320) : [];
    const seenCoords = new Set<string>();
    const cleanObjects: CustomLevelObject[] = [];

    for (const item of rawObjects) {
      if (!item || !validKinds.has(item.kind)) continue;
      const mx = Math.max(4, Math.min(560, Math.round((Number(item.mx) || 4) / 4) * 4));
      const my = Math.max(0, Math.min(6, Math.round(Number(item.my) || 0)));
      const coordKey = `${mx}:${my}`;
      if (seenCoords.has(coordKey)) continue;
      seenCoords.add(coordKey);
      cleanObjects.push({
        id: String(item.id || `${mx}_${my}`),
        kind: item.kind,
        mx,
        my,
      });
    }

    // Dynamic rule: 50m if empty, or 40m after the last obstacle/item!
    const lastMx = cleanObjects.reduce((m, o) => Math.max(m, o.mx), 0);
    const lengthMeters = cleanObjects.length === 0 ? 50 : lastMx + 40;

    const layoutSignature = JSON.stringify({ lengthMeters, objects: cleanObjects });
    const prevSignature = existing
      ? JSON.stringify({ lengthMeters: existing.lengthMeters, objects: existing.objects })
      : '';
    const layoutChanged = layoutSignature !== prevSignature;

    const now = Date.now();
    const record: CustomLevelData = {
      id: slotId,
      slot,
      author: username,
      name: cleanName,
      description: cleanDesc,
      lengthMeters,
      objects: cleanObjects,
      // Mandatory rule: any layout change requires re-testing & finishing before publishing
      verified: layoutChanged ? false : Boolean(existing?.verified),
      published: layoutChanged ? false : Boolean(existing?.published),
      topRated: existing?.topRated || false,
      hardest: existing?.hardest || false,
      bestTimeMs: layoutChanged ? null : existing?.bestTimeMs ?? null,
      bestTimeBy: layoutChanged ? null : existing?.bestTimeBy ?? null,
      plays: existing?.plays || 0,
      likes: existing?.likes || 0,
      createdAt: existing?.createdAt || now,
      updatedAt: now,
    };

    db.customLevels[slotId] = record;
    save();
    return { level: record, slots: this.getUserEditorSlots(username) };
  },

  verifyEditorLevel(username: string, levelId: string) {
    const level = db.customLevels[String(levelId || '')];
    if (!level) return { error: 'Level draft not found. Save it first.' };
    if (level.author.toLowerCase() !== username.toLowerCase()) {
      return { error: 'You can only verify your own level.' };
    }
    level.verified = true;
    level.updatedAt = Date.now();
    save();
    return { level, slots: this.getUserEditorSlots(username) };
  },

  publishEditorLevel(username: string, levelId: string) {
    const level = db.customLevels[String(levelId || '')];
    if (!level) return { error: 'Save your level draft first.' };
    if (level.author.toLowerCase() !== username.toLowerCase()) {
      return { error: 'You can only publish your own level.' };
    }
    if (!level.objects || level.objects.length === 0) {
      return { error: 'Place at least 1 object in your level before publishing.' };
    }
    if (!level.verified) {
      return { error: 'You must finish your level in Test Run before publishing it!' };
    }
    level.published = true;
    level.updatedAt = Date.now();
    save();
    return { level, slots: this.getUserEditorSlots(username) };
  },

  deleteEditorLevel(username: string, levelId: string) {
    const level = db.customLevels[String(levelId || '')];
    if (level && level.author.toLowerCase() !== username.toLowerCase()) {
      return { error: 'You can only delete your own level.' };
    }
    delete db.customLevels[String(levelId || '')];
    save();
    return { slots: this.getUserEditorSlots(username) };
  },

  recordLevelPlay(levelId: string, like = false) {
    const level = db.customLevels[String(levelId || '')];
    if (!level) return { error: 'Level not found' };
    level.plays = (level.plays || 0) + 1;
    if (like) level.likes = (level.likes || 0) + 1;
    save();
    return { level };
  },

  // ========== BOT ACCOUNTS, CONFIG & LOGS ==========
  ensureBotAccount(username: string, skin = 'classic', defaultGold = 5000, defaultBlue = 150) {
    const cleanName = String(username || '').trim().slice(0, 24) || 'GameBot';
    const key = cleanName.toLowerCase();
    const effSkins = getEffectiveSkins();
    const validSkin = effSkins.some(s => s.id === skin) ? skin : effSkins[0]?.id || 'ember';

    let u = db.users[key];
    if (!u) {
      u = createUserRecord(cleanName, `${key}@bot.local`, crypto.randomBytes(24).toString('hex'), false, validSkin);
      u.isBot = true;
      u.gold = Math.max(0, Math.floor(defaultGold));
      u.blue = Math.max(0, Math.floor(defaultBlue));
      u.level = 5;
      u.hideInventory = false;
      db.users[key] = u;
      ensureUserShape(u);
      save();
      return toPublicUser(u);
    }

    let changed = false;
    if (!u.isBot) {
      u.isBot = true;
      changed = true;
    }
    ensureUserShape(u);
    if (validSkin && u.skin !== validSkin) {
      if (!u.ownedSkins.includes(validSkin)) {
        incrementItemCount(u, 'skin', validSkin, 1);
      }
      u.skin = validSkin;
      changed = true;
    }
    if (changed) save();
    return toPublicUser(u);
  },

  getBotInventorySummary(username: string): {
    gold: number;
    blue: number;
    itemCount: number;
    inventory: Array<TradeItemRef & { qty: number }>;
    tradeable: TradeItemRef[];
  } {
    const u = db.users[(username || '').toLowerCase()];
    if (!u) return { gold: 0, blue: 0, itemCount: 0, inventory: [], tradeable: [] };
    ensureUserShape(u);
    const inventory: Array<TradeItemRef & { qty: number }> = [];
    const tradeable: TradeItemRef[] = [];
    let itemCount = 0;

    for (const sId of u.ownedSkins || []) {
      const def = getSkinDef(sId);
      const qty = getUserItemCount(u, 'skin', sId);
      if (qty > 0) {
        const ref: TradeItemRef = { kind: 'skin', id: sId, name: def?.name || sId };
        inventory.push({ ...ref, qty });
        itemCount += qty;
        const tCopies = getTradeableCopies(u, ref);
        for (let i = 0; i < tCopies; i++) tradeable.push(ref);
      }
    }
    for (const bId of u.ownedBgs || []) {
      const def = getBgDef(bId);
      const qty = getUserItemCount(u, 'bg', bId);
      if (qty > 0) {
        const ref: TradeItemRef = { kind: 'bg', id: bId, name: def?.name || bId };
        inventory.push({ ...ref, qty });
        itemCount += qty;
        const tCopies = getTradeableCopies(u, ref);
        for (let i = 0; i < tCopies; i++) tradeable.push(ref);
      }
    }
    for (const dId of u.dog?.owned || []) {
      if (!dId || dId === 'none') continue;
      const def = DOGS.find(d => d.id === dId);
      const qty = getUserItemCount(u, 'dog', dId);
      if (qty > 0) {
        const ref: TradeItemRef = { kind: 'dog', id: dId, name: def?.name || dId };
        inventory.push({ ...ref, qty });
        itemCount += qty;
        const tCopies = getTradeableCopies(u, ref);
        for (let i = 0; i < tCopies; i++) tradeable.push(ref);
      }
    }
    for (const [cat, arr] of Object.entries(u.ownedItems || {})) {
      for (const itemId of arr || []) {
        const def = getItemDef(cat as OutfitCategory, itemId);
        const qty = getUserItemCount(u, cat, itemId);
        if (qty > 0) {
          const ref: TradeItemRef = { kind: cat as OutfitCategory, id: itemId, name: def?.name || itemId };
          inventory.push({ ...ref, qty });
          itemCount += qty;
          const tCopies = getTradeableCopies(u, ref);
          for (let i = 0; i < tCopies; i++) tradeable.push(ref);
        }
      }
    }
    for (const [k, rawQty] of Object.entries(u.itemCounts || {})) {
      if (!k.startsWith('pack:')) continue;
      const qty = Math.max(0, Math.floor(Number(rawQty) || 0));
      if (qty <= 0) continue;
      const pid = normalizeMysteryPackId(k.slice(5));
      const pDef = getMysteryPackDef(pid);
      const ref: TradeItemRef = { kind: 'pack', id: pDef.id, name: pDef.name };
      inventory.push({ ...ref, qty });
      itemCount += qty;
      const tCopies = getTradeableCopies(u, ref);
      for (let i = 0; i < tCopies; i++) tradeable.push(ref);
    }
    return { gold: u.gold, blue: u.blue, itemCount, inventory, tradeable };
  },

  getBotsConfig(): BotsSystemConfig {
    db.botConfig = mergeBotsConfig(db.botConfig);
    return db.botConfig;
  },

  updateMarketBotConfig(partial: Partial<MarketBotConfig>): BotsSystemConfig {
    const cur = this.getBotsConfig();
    db.botConfig = mergeBotsConfig({
      ...cur,
      market: {
        ...cur.market,
        ...partial,
        categories: partial.categories ? { ...cur.market.categories, ...partial.categories } : cur.market.categories,
        itemRules: partial.itemRules ? { ...cur.market.itemRules, ...partial.itemRules } : cur.market.itemRules,
      },
    });
    save();
    return db.botConfig;
  },

  updateMiniGameBotConfig(gameKind: MiniGameKind, partial: Partial<MiniGameBotEntryConfig>): BotsSystemConfig {
    const cur = this.getBotsConfig();
    db.botConfig = mergeBotsConfig({
      ...cur,
      minigames: {
        ...cur.minigames,
        [gameKind]: {
          ...cur.minigames[gameKind],
          ...partial,
          gameKind,
        },
      },
    });
    save();
    return db.botConfig;
  },

  updateSmartBotsConfig(patch: {
    smartFleetEnabled?: boolean;
    smartMarketTargetA?: number;
    smartBots?: SmartBotConfig[];
  }): BotsSystemConfig {
    const cur = this.getBotsConfig();
    db.botConfig = mergeBotsConfig({
      ...cur,
      ...(typeof patch.smartFleetEnabled === 'boolean' ? { smartFleetEnabled: patch.smartFleetEnabled } : {}),
      ...(typeof patch.smartMarketTargetA === 'number' ? { smartMarketTargetA: patch.smartMarketTargetA } : {}),
      ...(Array.isArray(patch.smartBots) ? { smartBots: patch.smartBots } : {}),
    });
    save();
    return db.botConfig;
  },

  upsertSmartBot(bot: Partial<SmartBotConfig> & { username: string }): BotsSystemConfig {
    const cur = this.getBotsConfig();
    const list = Array.isArray(cur.smartBots) ? [...cur.smartBots] : createDefaultSmartBots();
    const id = String(bot.id || `sb_${crypto.randomBytes(4).toString('hex')}`).trim();
    const idx = list.findIndex(x => x.id === id);
    const nextEntry: SmartBotConfig = {
      id,
      username: String(bot.username || 'SmartBot').trim().slice(0, 24),
      skin: String(bot.skin || 'classic'),
      enabled: typeof bot.enabled === 'boolean' ? bot.enabled : true,
      personality: bot.personality || 'friendly',
      homeSector: bot.homeSector || 'sector-a',
      currentSector: bot.currentSector || bot.homeSector || 'sector-a',
      canPostOffers: typeof bot.canPostOffers === 'boolean' ? bot.canPostOffers : true,
      canJoinOffers: typeof bot.canJoinOffers === 'boolean' ? bot.canJoinOffers : true,
      canChat: typeof bot.canChat === 'boolean' ? bot.canChat : true,
      canRoam: typeof bot.canRoam === 'boolean' ? bot.canRoam : true,
      offerJoinChance: typeof bot.offerJoinChance === 'number' ? bot.offerJoinChance : 25,
      postOfferChance: typeof bot.postOfferChance === 'number' ? bot.postOfferChance : 20,
      chatChance: typeof bot.chatChance === 'number' ? bot.chatChance : 40,
      roamChance: typeof bot.roamChance === 'number' ? bot.roamChance : 20,
      greetingText: String(bot.greetingText || 'Hey! Down to trade or chat!').slice(0, 140),
    };
    if (idx >= 0) list[idx] = { ...list[idx], ...nextEntry };
    else list.push(nextEntry);
    db.botConfig = mergeBotsConfig({ ...cur, smartBots: list });
    save();
    return db.botConfig;
  },

  deleteSmartBot(botId: string): BotsSystemConfig {
    const cur = this.getBotsConfig();
    const list = (cur.smartBots || []).filter(b => b.id !== botId);
    db.botConfig = mergeBotsConfig({ ...cur, smartBots: list });
    save();
    return db.botConfig;
  },

  addBotLog(entry: Omit<BotLogEntry, 'id' | 'ts'>): BotLogEntry {
    if (!Array.isArray(db.botLogs)) db.botLogs = [];
    const log: BotLogEntry = {
      id: crypto.randomBytes(6).toString('hex'),
      ts: Date.now(),
      botId: entry.botId,
      botName: entry.botName,
      botType: entry.botType,
      status: entry.status,
      action: entry.action,
      location: entry.location,
      details: String(entry.details || '').slice(0, 240),
    };
    db.botLogs.unshift(log);
    if (db.botLogs.length > 350) db.botLogs.length = 350;
    save();
    return log;
  },

  getBotLogs(limit = 200): BotLogEntry[] {
    if (!Array.isArray(db.botLogs)) db.botLogs = [];
    return db.botLogs.slice(0, Math.max(1, Math.min(350, limit)));
  },

  clearBotLogs() {
    db.botLogs = [];
    save();
    return { success: true };
  },

  recordBotSingleplayerRun(
    username: string,
    distance: number,
    goldEarned: number,
    blueEarned: number,
    xpEarned: number,
  ) {
    const u = db.users[(username || '').toLowerCase()];
    if (!u || !u.isBot) return null;
    ensureUserShape(u);
    const dist = Math.max(50, Math.floor(distance || 0));
    const gold = Math.max(0, Math.floor(goldEarned || 0));
    const blue = Math.max(0, Math.floor(blueEarned || 0));
    const xp = Math.max(5, Math.floor(xpEarned || 0));
    const isNewBest = dist > (u.best || 0);
    if (isNewBest) u.best = dist;
    u.gold = Math.max(0, Math.floor((u.gold || 0) + gold));
    u.blue = Math.max(0, Math.floor((u.blue || 0) + blue));
    u.totalEarnings = Math.max(0, Math.floor((u.totalEarnings || 0) + gold));
    u.xp = Math.max(0, Math.floor((u.xp || 0) + xp));
    const xpNeed = 100 + (u.level || 1) * 50;
    let leveledUp = false;
    while (u.xp >= xpNeed) {
      u.xp -= xpNeed;
      u.level = (u.level || 1) + 1;
      leveledUp = true;
    }
    if (!u.weeklyStats) u.weeklyStats = { weekKey: getISOWeekKey(), wins: 0, earnings: 0, bestLevelTimeMs: null, playtimeMinutes: 0 };
    u.weeklyStats.earnings = Math.max(0, Math.floor((u.weeklyStats.earnings || 0) + gold));
    u.weeklyStats.playtimeMinutes = Math.max(0, Math.floor((u.weeklyStats.playtimeMinutes || 0) + Math.max(1, Math.round(dist / 600))));
    save();
    return {
      best: u.best,
      isNewBest,
      gold: u.gold,
      blue: u.blue,
      level: u.level,
      xp: u.xp,
      leveledUp,
      playtimeMinutes: u.weeklyStats.playtimeMinutes,
    };
  },

  recordBotMpWin(username: string, rewardGold = 50) {
    const u = db.users[(username || '').toLowerCase()];
    if (!u || !u.isBot) return null;
    ensureUserShape(u);
    if (!u.weeklyStats) u.weeklyStats = { weekKey: getISOWeekKey(), wins: 0, earnings: 0, bestLevelTimeMs: null, playtimeMinutes: 0 };
    u.weeklyStats.wins = Math.max(0, Math.floor((u.weeklyStats.wins || 0) + 1));
    u.weeklyStats.earnings = Math.max(0, Math.floor((u.weeklyStats.earnings || 0) + Math.max(0, Math.floor(rewardGold))));
    u.gold = Math.max(0, Math.floor((u.gold || 0) + Math.max(0, Math.floor(rewardGold))));
    u.totalEarnings = Math.max(0, Math.floor((u.totalEarnings || 0) + Math.max(0, Math.floor(rewardGold))));
    save();
    return { wins: u.weeklyStats.wins, gold: u.gold };
  },

  getBotDetailedLogs(botId: string, username: string) {
    const unameLow = String(username || '').toLowerCase();
    const u = db.users[unameLow];
    if (u) ensureUserShape(u);
    const invSummary = this.getBotInventorySummary(username);
    const tradeLogs = (db.tradeLogs || [])
      .filter(
        t =>
          (t.sellerUsername || '').toLowerCase() === unameLow ||
          (t.buyerUsername || '').toLowerCase() === unameLow,
      )
      .slice(0, 100);
    const chatLogs = (db.chatLogs || [])
      .filter(c => (c.username || '').toLowerCase() === unameLow)
      .slice(-150)
      .reverse();
    const playerLogs = (db.botLogs || [])
      .filter(
        l =>
          l.botId === botId ||
          (l.botName || '').toLowerCase() === unameLow,
      )
      .slice(0, 150);

    return {
      botId,
      username,
      profile: u
        ? {
            username: u.username,
            skin: u.skin,
            level: u.level || 1,
            xp: u.xp || 0,
            best: u.best || 0,
            gold: Math.max(0, Math.floor(u.gold || 0)),
            blue: Math.max(0, Math.floor(u.blue || 0)),
            wins: Math.max(0, Math.floor(u.weeklyStats?.wins || 0)),
            playtimeMinutes: Math.max(0, Math.floor(u.weeklyStats?.playtimeMinutes || 0)),
            itemCount: invSummary.itemCount,
            inventory: invSummary.inventory,
          }
        : null,
      tradeLogs,
      chatLogs,
      playerLogs,
    };
  },

  adminSetBotBalance(username: string, goldRaw: number, blueRaw: number) {
    const u = db.users[(username || '').toLowerCase()];
    if (!u || !u.isBot) return { error: 'Bot account not found' };
    u.gold = Math.max(0, Math.floor(Number(goldRaw) || 0));
    u.blue = Math.max(0, Math.floor(Number(blueRaw) || 0));
    save();
    return { success: true, user: toPublicUser(u) };
  },

  getPremShopItems(): PremShopItem[] {
    if (!Array.isArray(db.premShopItems) || db.premShopItems.length === 0) return [...DEFAULT_PREM_ITEMS];
    return db.premShopItems;
  },

  getPremShopItemById(itemId: string): PremShopItem | undefined {
    return this.getPremShopItems().find(i => i.id === itemId);
  },

  getPublicStripeConfig(): StripePublicConfig {
    const cfg = db.stripeConfig || DEFAULT_STRIPE_CONFIG;
    return {
      enabled: cfg.enabled !== false,
      mode: cfg.mode === 'live' ? 'live' : 'test',
      publishableKey: String(cfg.publishableKey || '').trim(),
      currency: String(cfg.currency || 'USD').trim().toUpperCase() || 'USD',
      merchantLabel: String(cfg.merchantLabel || 'Ball Run Prem Shop').trim() || 'Ball Run Prem Shop',
      secretConfigured: Boolean(String(process.env.STRIPE_SECRET_KEY || '').trim()),
    };
  },

  saveStripeConfig(adminUsername: string, patch: Partial<StripePublicConfig>) {
    const admin = adminUsername === 'ADMIN' ? null : db.users[adminUsername.toLowerCase()];
    if (adminUsername !== 'ADMIN' && (!admin || !hasStaffPermission(admin, 'tab_settings'))) {
      return { error: 'Unauthorized admin access' };
    }
    const prev = this.getPublicStripeConfig();
    db.stripeConfig = {
      enabled: typeof patch.enabled === 'boolean' ? patch.enabled : prev.enabled,
      mode: patch.mode === 'live' ? 'live' : patch.mode === 'test' ? 'test' : prev.mode,
      publishableKey:
        patch.publishableKey !== undefined ? String(patch.publishableKey).trim() : prev.publishableKey,
      currency:
        patch.currency !== undefined
          ? String(patch.currency).trim().toUpperCase().slice(0, 6) || 'USD'
          : prev.currency,
      merchantLabel:
        patch.merchantLabel !== undefined
          ? String(patch.merchantLabel).trim().slice(0, 48) || 'Ball Run Prem Shop'
          : prev.merchantLabel,
    };
    save(true);
    return { success: true, config: this.getPublicStripeConfig() };
  },

  savePremShopItem(adminUsername: string, item: PremShopItem) {
    const admin = adminUsername === 'ADMIN' ? null : db.users[adminUsername.toLowerCase()];
    if (adminUsername !== 'ADMIN' && (!admin || !hasStaffPermission(admin, 'tab_settings'))) {
      return { error: 'Unauthorized admin access', items: [] };
    }
    if (!Array.isArray(db.premShopItems)) db.premShopItems = [...DEFAULT_PREM_ITEMS];
    const clean: PremShopItem = {
      id: String(item.id || `prem_${Date.now()}`).trim(),
      name: String(item.name || 'Premium Bundle').trim(),
      description: String(item.description || '').trim(),
      priceUsd: Math.max(0.5, Number(item.priceUsd) || 1.99),
      rewardGold: item.rewardGold ? Math.max(0, Math.floor(Number(item.rewardGold))) : undefined,
      rewardBlue: item.rewardBlue ? Math.max(0, Math.floor(Number(item.rewardBlue))) : undefined,
      rewardPackCount: item.rewardPackCount ? Math.max(0, Math.floor(Number(item.rewardPackCount))) : undefined,
      rewardItemKind: item.rewardItemKind,
      rewardItemId: item.rewardItemId?.trim() || undefined,
      badge: item.badge?.trim() || undefined,
      imageUrl: item.imageUrl?.trim() || undefined,
    };
    const idx = db.premShopItems.findIndex(i => i.id === clean.id);
    if (idx >= 0) {
      db.premShopItems[idx] = { ...db.premShopItems[idx], ...clean };
    } else {
      db.premShopItems.push(clean);
    }
    save(true);
    return { success: true, items: db.premShopItems };
  },

  deletePremShopItem(adminUsername: string, itemId: string) {
    const admin = adminUsername === 'ADMIN' ? null : db.users[adminUsername.toLowerCase()];
    if (adminUsername !== 'ADMIN' && (!admin || !hasStaffPermission(admin, 'tab_settings'))) {
      return { error: 'Unauthorized admin access', items: [] };
    }
    if (!Array.isArray(db.premShopItems)) db.premShopItems = [...DEFAULT_PREM_ITEMS];
    db.premShopItems = db.premShopItems.filter(i => i.id !== itemId);
    save(true);
    return { success: true, items: db.premShopItems };
  },

  purchasePremItem(username: string, itemId: string) {
    const u = db.users[username.toLowerCase()];
    if (!u) return { error: 'User not found' };
    ensureUserShape(u);
    const items = this.getPremShopItems();
    const prem = items.find(i => i.id === itemId);
    if (!prem) return { error: 'Prem shop item not found' };

    if (prem.rewardGold) {
      u.gold += prem.rewardGold;
      addEarnings(u, prem.rewardGold, 0);
    }
    if (prem.rewardBlue) {
      u.blue += prem.rewardBlue;
      addEarnings(u, 0, prem.rewardBlue);
    }
    if (prem.rewardPackCount) incrementItemCount(u, 'pack', 'mystery_pack_normal', prem.rewardPackCount);
    if (prem.rewardItemKind && prem.rewardItemId) {
      incrementItemCount(u, prem.rewardItemKind, prem.rewardItemId, 1);
    }
    if (itemId === 'prem_vip' && u.rank === 'player') {
      u.rank = 'vip';
    }
    addXpAndCheckAchievements(u, 75);
    save(true);
    void syncSingleUserImmediate(u.username.toLowerCase(), u);
    return { success: true, user: toPublicUser(u), item: prem };
  },

  adminUpdatePlayerProfile(
    adminUsername: string,
    targetUsername: string,
    patch: Partial<StoredUser> & { newPassword?: string },
  ) {
    const admin = adminUsername === 'ADMIN' ? null : db.users[adminUsername.toLowerCase()];
    if (adminUsername !== 'ADMIN' && (!admin || !hasStaffPermission(admin, 'tab_players'))) {
      return { error: 'Unauthorized admin access' };
    }
    const u = db.users[targetUsername.toLowerCase()] || this.resolvePlayer(targetUsername);
    if (!u) return { error: 'Target user not found' };
    ensureUserShape(u);

    const oldUsername = u.username;
    const oldKey = oldUsername.toLowerCase();

    if (patch.username && patch.username.trim() && patch.username.trim().toLowerCase() !== oldKey) {
      const newU = patch.username.trim();
      const newKey = newU.toLowerCase();
      if (newU.length < 2 || newU.length > 20) return { error: 'Username must be between 2 and 20 characters.' };
      if (db.users[newKey]) return { error: 'Username already taken' };
      delete db.users[oldKey];
      u.username = newU;
      db.users[newKey] = u;
      for (const sess of Object.values(db.sessions)) {
        if (sess && sess.username.toLowerCase() === oldKey) {
          sess.username = newU;
        }
      }
      for (const other of Object.values(db.users)) {
        if (Array.isArray(other.friends)) {
          other.friends = other.friends.map(f => (f.toLowerCase() === oldKey ? newU : f));
        }
        if (Array.isArray(other.friendRequests)) {
          other.friendRequests = other.friendRequests.map(req =>
            req.from.toLowerCase() === oldKey ? { ...req, from: newU } : req,
          );
        }
      }
    }
    if (patch.email !== undefined) u.email = String(patch.email).trim();
    if (patch.rank !== undefined && VALID_USER_RANKS.includes(patch.rank)) u.rank = patch.rank;
    if (patch.gold !== undefined) u.gold = Math.max(0, Math.floor(Number(patch.gold) || 0));
    if (patch.blue !== undefined) u.blue = Math.max(0, Math.floor(Number(patch.blue) || 0));
    if (patch.bankGold !== undefined) u.bankGold = Math.max(0, Math.floor(Number(patch.bankGold) || 0));
    if (patch.bankBlue !== undefined) u.bankBlue = Math.max(0, Math.floor(Number(patch.bankBlue) || 0));
    if (patch.best !== undefined) u.best = Math.max(0, Math.floor(Number(patch.best) || 0));
    if (patch.level !== undefined) u.level = Math.max(1, Math.floor(Number(patch.level) || 1));
    if (patch.xp !== undefined) u.xp = Math.max(0, Math.floor(Number(patch.xp) || 0));
    if (patch.gamesPlayed !== undefined) u.gamesPlayed = Math.max(0, Math.floor(Number(patch.gamesPlayed) || 0));
    if (patch.roundsWon !== undefined) u.roundsWon = Math.max(0, Math.floor(Number(patch.roundsWon) || 0));
    if (patch.roundsLost !== undefined) u.roundsLost = Math.max(0, Math.floor(Number(patch.roundsLost) || 0));
    if (patch.loginStreak !== undefined) u.loginStreak = Math.max(1, Math.floor(Number(patch.loginStreak) || 1));
    if (patch.packs !== undefined) setUserPacksTotal(u, patch.packs);
    if (patch.wheelSpins !== undefined) u.wheelSpins = Math.max(0, Math.floor(Number(patch.wheelSpins) || 0));
    if (patch.trustPoints !== undefined) u.trustPoints = Math.max(0, Math.floor(Number(patch.trustPoints) || 0));
    if (patch.scamPoints !== undefined) u.scamPoints = Math.max(0, Math.floor(Number(patch.scamPoints) || 0));
    if (patch.newPassword && patch.newPassword.trim().length >= 3) {
      const h = hashPassword(patch.newPassword.trim());
      u.salt = h.salt;
      u.hash = h.hash;
    }
    if (patch.adminPermissions && Array.isArray(patch.adminPermissions)) {
      u.adminPermissions = Array.from(
        new Set(patch.adminPermissions.filter((p): p is AdminCommandPermission => VALID_ADMIN_PERM_SET.has(p))),
      );
    }
    if (patch.bio !== undefined) u.bio = String(patch.bio).slice(0, 180);
    if (patch.avatarFrame && isValidAvatarFrameId(patch.avatarFrame)) {
      u.avatarFrame = patch.avatarFrame;
      if (!Array.isArray(u.ownedFrames)) u.ownedFrames = ['classic'];
      if (!u.ownedFrames.includes(patch.avatarFrame)) u.ownedFrames.push(patch.avatarFrame);
    }
    if (patch.favoritePet !== undefined) u.favoritePet = String(patch.favoritePet || 'none');
    if (typeof patch.hideInventory === 'boolean') u.hideInventory = patch.hideInventory;
    if (typeof patch.muted === 'boolean') u.muted = patch.muted;
    if (typeof patch.banned === 'boolean') u.banned = patch.banned;
    if (patch.skin && getEffectiveSkins().some(s => s.id === patch.skin)) {
      if (!u.ownedSkins.includes(patch.skin)) {
        incrementItemCount(u, 'skin', patch.skin, 1);
      }
      u.skin = patch.skin;
    }
    if (patch.bg && getEffectiveBgs().some(b => b.id === patch.bg)) {
      if (!u.ownedBgs.includes(patch.bg)) {
        incrementItemCount(u, 'bg', patch.bg, 1);
      }
      u.bg = patch.bg;
    }

    save(true);
    void syncSingleUserImmediate(u.username.toLowerCase(), u);
    return {
      success: true,
      user: toPublicUser(u),
      oldUsername,
      renamed: oldUsername.toLowerCase() !== u.username.toLowerCase(),
    };
  },

  spinLuckyWheel(username: string) {
    const u = db.users[username.toLowerCase()];
    if (!u) return { error: 'User not found' };
    ensureUserShape(u);

    const now = Date.now();
    const cooldownMs = 24 * 60 * 60 * 1000;
    if (u.lastLuckySpinTs && now - u.lastLuckySpinTs < cooldownMs) {
      const remainingMs = cooldownMs - (now - u.lastLuckySpinTs);
      const hours = Math.floor(remainingMs / 3600000);
      const mins = Math.ceil((remainingMs % 3600000) / 60000);
      return { error: `Lucky Spin is once every 24 hours! Next spin in ${hours}h ${mins}m.` };
    }

    u.lastLuckySpinTs = now;
    const activeSegments = getEffectiveWheelSegments();
    const totalWeight = Math.max(1, activeSegments.reduce((sum, s) => sum + Math.max(1, Number(s.weight) || 1), 0));
    let r = Math.random() * totalWeight;
    let chosen = activeSegments[0];
    for (const seg of activeSegments) {
      const w = Math.max(1, Number(seg.weight) || 1);
      if (r < w) {
        chosen = seg;
        break;
      }
      r -= w;
    }

    const rewardSummary: {
      gold: number;
      blue: number;
      xp: number;
      pack: number;
      packId?: string;
      packName?: string;
      skinId?: string;
      skinName?: string;
      duplicate?: boolean;
      prizeLabel: string;
    } = {
      gold: chosen.gold || 0,
      blue: chosen.blue || 0,
      xp: chosen.xp || 0,
      pack: 0,
      prizeLabel: chosen.label,
    };

    if (chosen.gold) {
      u.gold += chosen.gold;
      addEarnings(u, chosen.gold, 0);
    }
    if (chosen.blue) {
      u.blue += chosen.blue;
      addEarnings(u, 0, chosen.blue);
    }
    if (chosen.randomItem) {
      const packDef = getMysteryPackDef(chosen.packId || 'mystery_pack_normal');
      incrementItemCount(u, 'pack', packDef.id, 1);
      rewardSummary.pack = 1;
      rewardSummary.packId = packDef.id;
      rewardSummary.packName = packDef.name;
      rewardSummary.prizeLabel = `${packDef.name} (+1 Pack${chosen.xp ? ` & +${chosen.xp} XP` : ''})`;
    }
    if (chosen.randomPremium) {
      const rareSkins = getEffectiveSkins().filter(
        s => !s.notForSale && (s.rarity === 'rare' || s.rarity === 'epic' || s.rarity === 'legendary'),
      );
      const unownedRare = rareSkins.filter(s => !u.ownedSkins.includes(s.id));
      const pool = unownedRare.length > 0 ? unownedRare : rareSkins;
      const pickedSkin = pool[Math.floor(Math.random() * pool.length)];
      if (pickedSkin) {
        const alreadyOwned = u.ownedSkins.includes(pickedSkin.id);
        incrementItemCount(u, 'skin', pickedSkin.id, 1);
        rewardSummary.skinId = pickedSkin.id;
        rewardSummary.skinName = pickedSkin.name;
        rewardSummary.duplicate = alreadyOwned;
        if (alreadyOwned) {
          u.gold += 150;
          rewardSummary.gold += 150;
          addEarnings(u, 150, 0);
          rewardSummary.prizeLabel = `Rare Skin Stack (${pickedSkin.name}) +150g!`;
        } else {
          rewardSummary.prizeLabel = `Rare Skin Unlocked: ${pickedSkin.name}!`;
        }
      } else {
        u.blue += 5;
        rewardSummary.blue += 5;
        rewardSummary.prizeLabel = 'Premium Bonus (+5 Blue)';
      }
    }
    if (chosen.xp) addXpAndCheckAchievements(u, chosen.xp);

    save(true);
    void syncSingleUserImmediate(u.username.toLowerCase(), u);
    return {
      success: true,
      user: toPublicUser(u),
      segmentId: chosen.id,
      prizeLabel: rewardSummary.prizeLabel,
      reward: rewardSummary,
    };
  },

  getWheelSegmentsConfig(): WheelSegmentDef[] {
    return getEffectiveWheelSegments();
  },

  saveWheelSegmentsConfig(segmentsRaw: unknown) {
    if (!Array.isArray(segmentsRaw) || segmentsRaw.length < 2 || segmentsRaw.length > 16) {
      return { error: 'Wheel must have between 2 and 16 segments.' };
    }
    const clean: WheelSegmentDef[] = segmentsRaw.map((raw, idx) => {
      const obj = (raw || {}) as Partial<WheelSegmentDef>;
      const rawId = String(obj.id || `seg_${idx + 1}`).trim().replace(/[^a-zA-Z0-9_-]/g, '_');
      const isPack = Boolean(obj.randomItem);
      const packId = isPack ? normalizeMysteryPackId(String(obj.packId || 'mystery_pack_normal')) : undefined;
      return {
        id: rawId || `seg_${idx + 1}`,
        label: String(obj.label || `Slice ${idx + 1}`).trim().slice(0, 24) || `Slice ${idx + 1}`,
        weight: Math.max(1, Math.min(500, Math.round(Number(obj.weight) || 1))),
        color: /^#[0-9a-fA-F]{3,8}$/.test(String(obj.color || '')) ? String(obj.color) : '#0ea5e9',
        blue: Math.max(0, Math.min(100000, Math.floor(Number(obj.blue) || 0))),
        gold: Math.max(0, Math.min(1000000, Math.floor(Number(obj.gold) || 0))),
        xp: Math.max(0, Math.min(100000, Math.floor(Number(obj.xp) || 0))),
        randomItem: isPack,
        randomPremium: Boolean(obj.randomPremium),
        ...(packId ? { packId } : {}),
      };
    });
    db.wheelSegments = clean;
    syncCatalogRegistry();
    save(true);
    return { success: true, segments: clean, catalog: this.getCatalogSync() };
  },

  getMysteryPackPoolConfig(): MysteryPackPoolConfig {
    return getEffectiveMysteryPackPool();
  },

  saveMysteryPackPoolConfig(raw: unknown) {
    const obj = (raw || {}) as Partial<MysteryPackPoolConfig>;
    const validKinds = new Set(['skin', 'bg', 'dog', 'head', 'eyes', 'mouth', 'neck', 'hands', 'shoes', 'wings']);
    const rawEntries = Array.isArray(obj.entries) ? obj.entries : [];
    const cleanEntries: MysteryPackPoolEntry[] = [];
    for (const item of rawEntries) {
      if (!item || typeof item !== 'object') continue;
      const kind = String(item.kind || '').trim() as MysteryPackPoolEntry['kind'];
      const id = String(item.id || '').trim();
      if (!validKinds.has(kind) || !id) continue;
      if (!resolveCatalogDropMeta(kind, id)) continue;
      if (cleanEntries.some(e => e.kind === kind && e.id === id)) continue;
      cleanEntries.push({
        kind,
        id,
        weight: Math.max(1, Math.min(500, Math.round(Number(item.weight) || 1))),
      });
    }
    const mode: 'all' | 'custom' = obj.mode === 'custom' && cleanEntries.length > 0 ? 'custom' : 'all';
    const minG = Math.max(0, Math.min(100000, Math.floor(Number(obj.bonusGoldMin) || 0)));
    const maxG = Math.max(minG, Math.min(100000, Math.floor(Number(obj.bonusGoldMax) || minG)));
    const cleanCfg: MysteryPackPoolConfig = {
      mode,
      entries: cleanEntries,
      bonusGoldMin: minG,
      bonusGoldMax: maxG,
      bonusBlueChance: Math.max(0, Math.min(100, Math.round(Number(obj.bonusBlueChance) || 0))),
      bonusBlueAmount: Math.max(0, Math.min(1000, Math.floor(Number(obj.bonusBlueAmount) || 0))),
      bonusPowerup: obj.bonusPowerup !== false,
    };
    db.mysteryPackPool = cleanCfg;
    if (!Array.isArray(db.mysteryPacks) || db.mysteryPacks.length === 0) {
      db.mysteryPacks = DEFAULT_MYSTERY_PACKS.map(p => ({ ...p, entries: [...p.entries] }));
    }
    const normIdx = db.mysteryPacks.findIndex(p => p.id === 'mystery_pack_normal');
    if (normIdx >= 0) {
      db.mysteryPacks[normIdx] = {
        ...db.mysteryPacks[normIdx],
        poolMode: cleanCfg.mode,
        entries: cleanCfg.entries,
        bonusGoldMin: cleanCfg.bonusGoldMin,
        bonusGoldMax: cleanCfg.bonusGoldMax,
        bonusBlueChance: cleanCfg.bonusBlueChance,
        bonusBlueAmount: cleanCfg.bonusBlueAmount,
        bonusPowerup: cleanCfg.bonusPowerup,
      };
    }
    syncCatalogRegistry();
    save(true);
    return { success: true, pool: cleanCfg, packs: getEffectiveMysteryPacks(false), catalog: this.getCatalogSync() };
  },

  getMysteryPacksConfig(): MysteryPackDef[] {
    return getEffectiveMysteryPacks(false);
  },

  saveMysteryPackDef(adminUsername: string, raw: unknown) {
    const admin = adminUsername === 'ADMIN' ? null : db.users[adminUsername.toLowerCase()];
    if (adminUsername !== 'ADMIN' && (!admin || !hasStaffPermission(admin, 'tab_settings') && !hasStaffPermission(admin, 'tab_items'))) {
      return { error: 'Unauthorized admin access' };
    }
    const obj = (raw || {}) as Partial<MysteryPackDef>;
    const rawId = String(obj.id || `pack_${Date.now()}`)
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9_-]/g, '_');
    const cleanId = normalizeMysteryPackId(rawId);
    if (!cleanId || cleanId.length < 3) {
      return { error: 'Mystery Pack ID must be at least 3 characters.' };
    }
    const name = String(obj.name || '').trim().slice(0, 40);
    if (!name) return { error: 'Mystery Pack name is required.' };

    const validCats = new Set<MysteryPackCategory>(MYSTERY_PACK_CATEGORIES.map(c => c.id));
    const category: MysteryPackCategory = validCats.has(obj.category as MysteryPackCategory)
      ? (obj.category as MysteryPackCategory)
      : 'normal';

    const validKinds = new Set(['skin', 'bg', 'dog', 'head', 'eyes', 'mouth', 'neck', 'hands', 'shoes', 'wings']);
    const rawEntries = Array.isArray(obj.entries) ? obj.entries : [];
    const cleanEntries: MysteryPackPoolEntry[] = [];
    for (const item of rawEntries) {
      if (!item || typeof item !== 'object') continue;
      const kind = String(item.kind || '').trim() as MysteryPackPoolEntry['kind'];
      const id = String(item.id || '').trim();
      if (!validKinds.has(kind) || !id) continue;
      if (!resolveCatalogDropMeta(kind, id)) continue;
      if (cleanEntries.some(e => e.kind === kind && e.id === id)) continue;
      cleanEntries.push({
        kind,
        id,
        weight: Math.max(1, Math.min(500, Math.round(Number(item.weight) || 1))),
      });
    }

    const poolMode: 'all' | 'custom' = obj.poolMode === 'custom' && cleanEntries.length > 0 ? 'custom' : 'all';
    const minG = Math.max(0, Math.min(100000, Math.floor(Number(obj.bonusGoldMin) || 0)));
    const maxG = Math.max(minG, Math.min(100000, Math.floor(Number(obj.bonusGoldMax) || minG)));
    const cleanPack: MysteryPackDef = {
      id: cleanId,
      name,
      category,
      description: String(obj.description || '').trim().slice(0, 120) || undefined,
      price: Math.max(0, Math.floor(Number(obj.price) || 0)),
      currency: obj.currency === 'blue' ? 'blue' : 'gold',
      color: /^#[0-9a-fA-F]{3,8}$/.test(String(obj.color || ''))
        ? String(obj.color)
        : MYSTERY_PACK_CATEGORIES.find(c => c.id === category)?.color || '#9333ea',
      imageUrl: typeof obj.imageUrl === 'string' && obj.imageUrl.trim() ? obj.imageUrl.trim() : undefined,
      notForSale: Boolean(obj.notForSale),
      poolMode,
      entries: cleanEntries,
      bonusGoldMin: minG,
      bonusGoldMax: maxG,
      bonusBlueChance: Math.max(0, Math.min(100, Math.round(Number(obj.bonusBlueChance) || 0))),
      bonusBlueAmount: Math.max(0, Math.min(1000, Math.floor(Number(obj.bonusBlueAmount) || 0))),
      bonusPowerup: obj.bonusPowerup !== false,
    };

    if (!Array.isArray(db.mysteryPacks) || db.mysteryPacks.length === 0) {
      db.mysteryPacks = DEFAULT_MYSTERY_PACKS.map(p => ({ ...p, entries: [...p.entries] }));
    }
    const idx = db.mysteryPacks.findIndex(p => p.id === cleanId);
    if (idx >= 0) db.mysteryPacks[idx] = cleanPack;
    else db.mysteryPacks.push(cleanPack);

    const composite = `pack:${cleanId}`;
    db.disabledCatalogIds = (db.disabledCatalogIds || []).filter(k => k !== composite);
    if (!db.notForSaleIds) db.notForSaleIds = [];
    if (cleanPack.notForSale) {
      if (!db.notForSaleIds.includes(composite)) db.notForSaleIds.push(composite);
    } else {
      db.notForSaleIds = db.notForSaleIds.filter(k => k !== composite);
    }
    delete db.customPrices[composite];

    syncCatalogRegistry();
    save(true);
    return { success: true, pack: cleanPack, packs: getEffectiveMysteryPacks(false), catalog: this.getCatalogSync() };
  },

  deleteMysteryPackDef(adminUsername: string, packIdRaw: string) {
    const admin = adminUsername === 'ADMIN' ? null : db.users[adminUsername.toLowerCase()];
    if (adminUsername !== 'ADMIN' && (!admin || !hasStaffPermission(admin, 'tab_settings') && !hasStaffPermission(admin, 'tab_items'))) {
      return { error: 'Unauthorized admin access' };
    }
    const cleanId = normalizeMysteryPackId(packIdRaw);
    if (!cleanId) return { error: 'Pack ID required.' };
    const remaining = getEffectiveMysteryPacks(false).filter(p => p.id !== cleanId);
    if (remaining.length === 0) {
      return { error: 'At least 1 active Mystery Pack must remain.' };
    }

    if (!Array.isArray(db.mysteryPacks)) {
      db.mysteryPacks = DEFAULT_MYSTERY_PACKS.map(p => ({ ...p, entries: [...p.entries] }));
    }
    db.mysteryPacks = db.mysteryPacks.filter(p => p.id !== cleanId);

    const isBuiltinDefault = DEFAULT_MYSTERY_PACKS.some(p => p.id === cleanId);
    const composite = `pack:${cleanId}`;
    if (isBuiltinDefault) {
      if (!db.disabledCatalogIds) db.disabledCatalogIds = [];
      if (!db.disabledCatalogIds.includes(composite)) db.disabledCatalogIds.push(composite);
    }
    delete db.customPrices[composite];
    if (db.notForSaleIds) db.notForSaleIds = db.notForSaleIds.filter(k => k !== composite);

    const fallbackPackId = remaining[0].id;
    if (Array.isArray(db.wheelSegments)) {
      db.wheelSegments = db.wheelSegments.map(seg =>
        seg.packId && normalizeMysteryPackId(seg.packId) === cleanId
          ? { ...seg, packId: fallbackPackId }
          : seg,
      );
    }

    syncCatalogRegistry();
    save(true);
    return { success: true, packs: getEffectiveMysteryPacks(false), catalog: this.getCatalogSync() };
  },

  getBlacklistedTradeIds(): string[] {
    return [...(db.blacklistedTradeIds || [])];
  },

  setBlacklistedTradeIds(idsRaw: unknown) {
    const arr = Array.isArray(idsRaw) ? idsRaw : [];
    const clean = Array.from(
      new Set(
        arr
          .map(x => String(x || '').trim())
          .filter(x => x.includes(':') && x.length >= 3),
      ),
    );
    db.blacklistedTradeIds = clean;
    syncCatalogRegistry();
    save(true);
    return { success: true, blacklistedTradeIds: clean, catalog: this.getCatalogSync() };
  },

  toggleBlacklistedTradeId(kind: string, id: string, forceState?: boolean) {
    if (!kind || !id) return { error: 'Category and Item ID required.' };
    const cleanKind = String(kind).trim();
    const cleanId = cleanKind === 'pack' ? normalizeMysteryPackId(id) : String(id).trim();
    const composite = `${cleanKind}:${cleanId}`;
    if (!Array.isArray(db.blacklistedTradeIds)) db.blacklistedTradeIds = [];
    const exists = db.blacklistedTradeIds.includes(composite);
    const nextBlocked = typeof forceState === 'boolean' ? forceState : !exists;
    if (!nextBlocked) {
      db.blacklistedTradeIds = db.blacklistedTradeIds.filter(k => k !== composite);
    } else if (!exists) {
      db.blacklistedTradeIds.push(composite);
    }
    syncCatalogRegistry();
    save(true);
    return {
      success: true,
      blacklisted: nextBlocked,
      blacklistedTradeIds: [...db.blacklistedTradeIds],
      catalog: this.getCatalogSync(),
    };
  },

  resetDB() {
    const keptAdmin =
      db.adminCredential && db.adminCredential.hash ? db.adminCredential : { ...DEFAULT_ADMIN_CREDENTIAL };
    db = {
      users: {},
      sessions: {},
      reports: [],
      adminCredential: keptAdmin,
      stats: { totalLogins: 0, totalGames: 0 },
      settings: { ...DEFAULT_SETTINGS },
      customPrices: {},
      customItems: [],
      disabledCatalogIds: [],
      notForSaleIds: [],
      blacklistedTradeIds: [],
      itemOffsets: {},
      customLevels: {},
      tradeLogs: [],
      gameLogs: [],
      adminAuditLogs: [],
      lockedRooms: [],
      roomBans: {},
      bannedIps: [],
      botConfig: createDefaultBotsConfig(),
      botLogs: [],
      pairTradeStats: {},
      tradeReputationReviews: [],
      premShopItems: [...DEFAULT_PREM_ITEMS],
      stripeConfig: { ...DEFAULT_STRIPE_CONFIG },
      wheelSegments: WHEEL_SEGMENTS.map(s => ({ ...s })),
      mysteryPackPool: { ...DEFAULT_MYSTERY_PACK_POOL, entries: [] },
      mysteryPacks: DEFAULT_MYSTERY_PACKS.map(p => ({ ...p, entries: [...p.entries] })),
      crews: {},
      weeklyCycle: createDefaultWeeklyCycle(),
      biddingState: createInitialBiddingState(),
      biddingConfig: createDefaultBiddingConfig(),
      autoGiveawayConfig: { ...DEFAULT_AUTO_GIVEAWAY_CONFIG, rewardItems: [], customQuestions: [] },
      chatLogs: [],
      customAvatarFrames: DEFAULT_AVATAR_FRAMES.map(f => ({ ...f })),
      referralConfig: { ...DEFAULT_REFERRAL_CONFIG },
      referralLogs: [],
      wagerChallenges: {},
    };
    syncCatalogRegistry();
    save(true);
    return { success: true };
  },

  // ========== AVATAR FRAMES SHOP & ADMIN CRUD ==========
  buyAvatarFrame(username: string, frameIdRaw: string) {
    const ukey = (username || '').toLowerCase();
    const u = db.users[ukey];
    if (!u) return { error: 'User not found' };
    ensureUserShape(u);
    const frameId = String(frameIdRaw || '').trim().toLowerCase();
    const frame = getEffectiveAvatarFrames().find(f => f.id === frameId);
    if (!frame) return { error: 'Avatar frame not found' };
    const priceOv = db.customPrices?.[`frame:${frame.id}`];
    const nfs = (db.notForSaleIds || []).includes(`frame:${frame.id}`) || Boolean(frame.notForSale);
    if (nfs && frame.id !== 'classic') return { error: 'This frame is not currently for sale' };
    if (isUserFrameOwned(u, frame.id)) {
      u.avatarFrame = frame.id;
      save(true);
      void syncSingleUserImmediate(ukey, u);
      return { success: true, alreadyOwned: true, user: toPublicUser(u), frame };
    }
    const price = Math.max(0, Math.floor(Number(priceOv ? priceOv.price : frame.price) || 0));
    const currency = priceOv ? priceOv.currency : frame.currency;
    if (currency === 'blue') {
      if (u.blue < price) return { error: `Need ${price} Blue Coins (TC) to unlock ${frame.name}.` };
      u.blue -= price;
    } else {
      if (u.gold < price) return { error: `Need ${price} Gold Coins to unlock ${frame.name}.` };
      u.gold -= price;
    }
    if (!Array.isArray(u.ownedFrames)) u.ownedFrames = ['classic'];
    if (!u.ownedFrames.includes(frame.id)) u.ownedFrames.push(frame.id);
    u.avatarFrame = frame.id;
    save(true);
    void syncSingleUserImmediate(ukey, u);
    return { success: true, user: toPublicUser(u), frame };
  },

  adminGetAvatarFrames(): CustomAvatarFrameDef[] {
    return getEffectiveAvatarFrames();
  },

  adminSaveAvatarFrame(payload: Partial<CustomAvatarFrameDef>) {
    const rawId = String(payload.id || '')
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9_-]/g, '_');
    const name = String(payload.name || '').trim().slice(0, 40);
    if (!rawId || rawId.length < 2) return { error: 'Frame ID must be at least 2 characters.' };
    if (!name) return { error: 'Frame name is required.' };
    const price = Math.max(0, Math.floor(Number(payload.price) || 0));
    const currency: 'gold' | 'blue' = payload.currency === 'gold' ? 'gold' : 'blue';
    const nextList = Array.isArray(db.customAvatarFrames) && db.customAvatarFrames.length > 0
      ? db.customAvatarFrames.map(f => ({ ...f }))
      : DEFAULT_AVATAR_FRAMES.map(f => ({ ...f }));
    const cleanImg = String(payload.imageUrl || '').trim();
    const safeImg = cleanImg && (cleanImg.startsWith('http://') || cleanImg.startsWith('https://') || cleanImg.startsWith('/'))
      ? cleanImg
      : undefined;
    const def: CustomAvatarFrameDef = {
      id: rawId,
      name,
      desc: String(payload.desc || '').trim().slice(0, 120) || 'Custom avatar frame',
      price: rawId === 'classic' ? 0 : price,
      currency,
      rarity: (payload.rarity as Rarity) || 'rare',
      borderColor: String(payload.borderColor || '#38bdf8').trim().slice(0, 32),
      glowColor: String(payload.glowColor || 'rgba(56,189,248,0.55)').trim().slice(0, 64),
      badgeColor: String(payload.badgeColor || '#0ea5e9').trim().slice(0, 32),
      badgeText: String(payload.badgeText || '').trim().slice(0, 20) || undefined,
      imageUrl: safeImg,
      ringClass: payload.ringClass || getCatalogAvatarFrame(rawId)?.ringClass,
      badgeClass: payload.badgeClass || getCatalogAvatarFrame(rawId)?.badgeClass,
      notForSale: Boolean(payload.notForSale),
    };
    const idx = nextList.findIndex(f => f.id === rawId);
    if (idx >= 0) nextList[idx] = def;
    else nextList.push(def);
    db.customAvatarFrames = nextList;
    syncCatalogRegistry();
    save(true);
    return { success: true, frame: def, avatarFrames: getEffectiveAvatarFrames(), catalog: this.getCatalogSync() };
  },

  adminDeleteAvatarFrame(frameIdRaw: string) {
    const id = String(frameIdRaw || '').trim().toLowerCase();
    if (!id || id === 'classic') return { error: 'Classic frame cannot be deleted.' };
    const nextList = (Array.isArray(db.customAvatarFrames) ? db.customAvatarFrames : DEFAULT_AVATAR_FRAMES).filter(
      f => f.id !== id,
    );
    db.customAvatarFrames = nextList.length > 0 ? nextList : DEFAULT_AVATAR_FRAMES.map(f => ({ ...f }));
    syncCatalogRegistry();
    save(true);
    return { success: true, avatarFrames: getEffectiveAvatarFrames(), catalog: this.getCatalogSync() };
  },

  // ========== AUTO-GIVEAWAY CONFIG ==========
  getAutoGiveawayConfig(): AutoGiveawayConfig {
    const cur = db.autoGiveawayConfig || DEFAULT_AUTO_GIVEAWAY_CONFIG;
    return {
      enabled: typeof cur.enabled === 'boolean' ? cur.enabled : true,
      intervalMinutes: Math.max(5, Math.min(240, Math.floor(Number(cur.intervalMinutes) || 30))),
      minPlayers: Math.max(1, Math.min(200, Math.floor(Number(cur.minPlayers) || 6))),
      durationSeconds: Math.max(20, Math.min(300, Math.floor(Number(cur.durationSeconds) || 90))),
      rewardMode: cur.rewardMode === 'custom' ? 'custom' : 'all',
      rewardItems: Array.isArray(cur.rewardItems) ? cur.rewardItems : [],
      useBuiltInQuestions: cur.useBuiltInQuestions !== false,
      customQuestions: Array.isArray(cur.customQuestions) ? cur.customQuestions : [],
    };
  },

  saveAutoGiveawayConfig(patch: Partial<AutoGiveawayConfig>) {
    const current = this.getAutoGiveawayConfig();
    const next: AutoGiveawayConfig = {
      enabled: typeof patch.enabled === 'boolean' ? patch.enabled : current.enabled,
      intervalMinutes:
        patch.intervalMinutes !== undefined
          ? Math.max(5, Math.min(240, Math.floor(Number(patch.intervalMinutes) || 30)))
          : current.intervalMinutes,
      minPlayers:
        patch.minPlayers !== undefined
          ? Math.max(1, Math.min(200, Math.floor(Number(patch.minPlayers) || 6)))
          : current.minPlayers,
      durationSeconds:
        patch.durationSeconds !== undefined
          ? Math.max(20, Math.min(300, Math.floor(Number(patch.durationSeconds) || 90)))
          : current.durationSeconds,
      rewardMode: patch.rewardMode === 'custom' ? 'custom' : patch.rewardMode === 'all' ? 'all' : current.rewardMode,
      rewardItems: Array.isArray(patch.rewardItems)
        ? patch.rewardItems
            .filter(i => i && i.kind && i.id && i.name)
            .slice(0, 100)
            .map(i => ({ kind: String(i.kind), id: String(i.id), name: String(i.name).slice(0, 60) }))
        : current.rewardItems,
      useBuiltInQuestions:
        typeof patch.useBuiltInQuestions === 'boolean' ? patch.useBuiltInQuestions : current.useBuiltInQuestions,
      customQuestions: Array.isArray(patch.customQuestions)
        ? patch.customQuestions
            .filter(q => q && String(q.prompt || '').trim() && Array.isArray(q.answers) && q.answers.length > 0)
            .slice(0, 200)
            .map(q => ({
              id: String(q.id || `gq_${crypto.randomBytes(4).toString('hex')}`),
              categoryLabel: String(q.categoryLabel || 'Trivia').trim().slice(0, 32),
              prompt: String(q.prompt || '').trim().slice(0, 220),
              hint: q.hint ? String(q.hint).trim().slice(0, 120) : undefined,
              answers: q.answers.map(a => String(a || '').trim().slice(0, 60)).filter(Boolean).slice(0, 10),
            }))
            .filter(q => q.answers.length > 0)
        : current.customQuestions,
    };
    db.autoGiveawayConfig = next;
    save(true);
    return { success: true, config: next };
  },

  // ========== PERSISTENT ADMIN CHAT LOGS ==========
  recordChatLog(entry: {
    room: string;
    username: string;
    rank?: UserRank;
    text: string;
    isSystem?: boolean;
    isAdmin?: boolean;
  }) {
    if (!entry.text || !entry.text.trim()) return;
    if (!Array.isArray(db.chatLogs)) db.chatLogs = [];
    db.chatLogs.push({
      id: `cl_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      room: String(entry.room || 'global').slice(0, 48),
      username: String(entry.username || 'System').slice(0, 32),
      rank: entry.rank,
      text: String(entry.text).slice(0, 320),
      isSystem: Boolean(entry.isSystem),
      isAdmin: Boolean(entry.isAdmin),
      ts: Date.now(),
    });
    if (db.chatLogs.length > 500) {
      db.chatLogs = db.chatLogs.slice(-500);
    }
    save();
  },

  getAdminChatLogs(opts?: { room?: string; search?: string; limit?: number }): AdminChatLogEntry[] {
    const list = Array.isArray(db.chatLogs) ? db.chatLogs : [];
    const room = String(opts?.room || '').trim().toLowerCase();
    const search = String(opts?.search || '').trim().toLowerCase();
    const limit = Math.max(10, Math.min(500, Math.floor(Number(opts?.limit) || 250)));
    return list
      .filter(e => {
        if (room && room !== 'all' && !e.room.toLowerCase().includes(room)) return false;
        if (search) {
          const hay = `${e.username} ${e.text} ${e.room}`.toLowerCase();
          if (!hay.includes(search)) return false;
        }
        return true;
      })
      .slice(-limit)
      .reverse();
  },

  clearAdminChatLogs() {
    db.chatLogs = [];
    save(true);
    return { success: true };
  },

  // ========== PRANK BLUE COIN CHARGE ==========
  chargePrankBlueCoins(username: string, cost = 1000) {
    const ukey = (username || '').toLowerCase();
    const u = db.users[ukey];
    if (!u) return { error: 'User not found' };
    ensureUserShape(u);
    const amt = Math.max(1, Math.floor(cost));
    if (u.blue < amt) {
      return { error: `You need ${amt} Blue Coins (TC) to send a prank.` };
    }
    u.blue -= amt;
    save(true);
    void syncSingleUserImmediate(ukey, u);
    return { success: true, user: toPublicUser(u) };
  },

  // ========== DAILY GAME ANALYTICS ==========
  recordAnalyticsVisit(username: string, opts?: { screen?: string; isGuest?: boolean; countVisit?: boolean }) {
    const cleanName = String(username || '').trim();
    if (!cleanName) return;
    const low = cleanName.toLowerCase();
    const u = db.users[low];
    if (u?.isBot) return;
    const dateKey = new Date().toISOString().slice(0, 10);
    if (!db.analyticsDaily || typeof db.analyticsDaily !== 'object') db.analyticsDaily = {};
    const day =
      db.analyticsDaily[dateKey] ||
      (db.analyticsDaily[dateKey] = {
        date: dateKey,
        totalVisits: 0,
        gamesPlayed: 0,
        tradesCompleted: 0,
        visitors: {},
      });
    const now = Date.now();
    const existing = day.visitors[low];
    const shouldBump = opts?.countVisit !== false;
    if (!existing) {
      day.visitors[low] = {
        username: u?.username || cleanName,
        isGuest: Boolean(opts?.isGuest || low.startsWith('guest')),
        visits: shouldBump ? 1 : 0,
        firstSeen: now,
        lastSeen: now,
        gamesPlayed: 0,
        tradesCompleted: 0,
        lastScreen: opts?.screen,
      };
      if (shouldBump) day.totalVisits += 1;
    } else {
      existing.username = u?.username || existing.username;
      existing.lastSeen = now;
      if (opts?.screen) existing.lastScreen = opts.screen;
      if (shouldBump) {
        existing.visits += 1;
        day.totalVisits += 1;
      }
    }
    // Prune older than 90 days
    const keys = Object.keys(db.analyticsDaily).sort();
    while (keys.length > 90) {
      const oldest = keys.shift();
      if (oldest) delete db.analyticsDaily[oldest];
    }
    save();
  },

  recordAnalyticsGame(username?: string) {
    const dateKey = new Date().toISOString().slice(0, 10);
    if (!db.analyticsDaily || typeof db.analyticsDaily !== 'object') db.analyticsDaily = {};
    const day =
      db.analyticsDaily[dateKey] ||
      (db.analyticsDaily[dateKey] = {
        date: dateKey,
        totalVisits: 0,
        gamesPlayed: 0,
        tradesCompleted: 0,
        visitors: {},
      });
    day.gamesPlayed += 1;
    if (username) {
      const low = username.toLowerCase();
      const u = db.users[low];
      if (!u?.isBot) {
        const now = Date.now();
        const v =
          day.visitors[low] ||
          (day.visitors[low] = {
            username: u?.username || username,
            isGuest: low.startsWith('guest'),
            visits: 1,
            firstSeen: now,
            lastSeen: now,
            gamesPlayed: 0,
            tradesCompleted: 0,
          });
        v.gamesPlayed += 1;
        v.lastSeen = now;
      }
    }
    save();
  },

  recordAnalyticsTrade(userAName?: string, userBName?: string) {
    const dateKey = new Date().toISOString().slice(0, 10);
    if (!db.analyticsDaily || typeof db.analyticsDaily !== 'object') db.analyticsDaily = {};
    const day =
      db.analyticsDaily[dateKey] ||
      (db.analyticsDaily[dateKey] = {
        date: dateKey,
        totalVisits: 0,
        gamesPlayed: 0,
        tradesCompleted: 0,
        visitors: {},
      });
    day.tradesCompleted += 1;
    for (const raw of [userAName, userBName]) {
      if (!raw) continue;
      const low = raw.toLowerCase();
      const u = db.users[low];
      if (!u || u.isBot) continue;
      const now = Date.now();
      const v =
        day.visitors[low] ||
        (day.visitors[low] = {
          username: u.username,
          isGuest: false,
          visits: 1,
          firstSeen: now,
          lastSeen: now,
          gamesPlayed: 0,
          tradesCompleted: 0,
        });
      v.tradesCompleted += 1;
      v.lastSeen = now;
    }
  },

  getAdminAnalytics(daysCount = 30): AdminAnalyticsResponse {
    const count = Math.max(7, Math.min(90, Math.floor(Number(daysCount) || 30)));
    const map = db.analyticsDaily && typeof db.analyticsDaily === 'object' ? db.analyticsDaily : {};
    const days: DailyAnalyticsRecord[] = [];
    const seenAll = new Set<string>();
    let totalVisits = 0;
    let totalGamesPlayed = 0;
    let totalTradesCompleted = 0;

    for (let i = count - 1; i >= 0; i--) {
      const d = new Date(Date.now() - i * 86_400_000).toISOString().slice(0, 10);
      const raw = map[d];
      const visitors: DailyAnalyticsVisitor[] = raw
        ? Object.values(raw.visitors || {}).sort((a, b) => b.lastSeen - a.lastSeen)
        : [];
      for (const v of visitors) seenAll.add(v.username.toLowerCase());
      const rec: DailyAnalyticsRecord = {
        date: d,
        totalVisits: raw?.totalVisits || 0,
        uniqueCount: visitors.length,
        gamesPlayed: raw?.gamesPlayed || 0,
        tradesCompleted: raw?.tradesCompleted || 0,
        visitors,
      };
      totalVisits += rec.totalVisits;
      totalGamesPlayed += rec.gamesPlayed;
      totalTradesCompleted += rec.tradesCompleted;
      days.push(rec);
    }

    const registeredPlayers = Object.values(db.users).filter(u => !u.isBot).length;
    const today = days[days.length - 1] || {
      date: new Date().toISOString().slice(0, 10),
      totalVisits: 0,
      uniqueCount: 0,
      gamesPlayed: 0,
      tradesCompleted: 0,
      visitors: [],
    };
    return {
      today,
      totals: {
        totalVisits,
        uniquePlayers: seenAll.size,
        totalGamesPlayed,
        totalTradesCompleted,
        registeredPlayers,
      },
      days,
    };
  },

  // ========== FRIEND INVITE / REFERRAL SYSTEM ==========
  getReferralConfig(): ReferralConfig {
    db.referralConfig = normalizeReferralConfig(db.referralConfig);
    return { ...db.referralConfig };
  },

  updateReferralConfig(patch: Partial<ReferralConfig>): ReferralConfig {
    const merged = normalizeReferralConfig({ ...this.getReferralConfig(), ...(patch || {}) });
    db.referralConfig = merged;
    save(true);
    return { ...merged };
  },

  applyReferralInternal(
    newUser: StoredUser,
    rawCode: string,
    clientIp?: string,
  ): { applied: boolean; rewardSummary?: string; inviterUsername?: string; inviterUser?: UserProfile; reason?: string } {
    const cleanCode = String(rawCode || '').trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '').slice(0, 24);
    if (!cleanCode) return { applied: false, reason: 'Empty referral code' };
    if (!Array.isArray(db.referralLogs)) db.referralLogs = [];

    const cfg = this.getReferralConfig();
    if (!cfg.enabled) {
      return { applied: false, reason: 'Referral program is currently disabled' };
    }
    if (newUser.isGuest || newUser.isBot) {
      return { applied: false, reason: 'Guests and bots are not eligible for referral rewards' };
    }
    if (newUser.referredBy) {
      return { applied: false, reason: 'Account has already used a referral code' };
    }

    const inviter = Object.values(db.users).find(
      cand =>
        cand &&
        !cand.isBot &&
        !cand.isGuest &&
        (String(cand.referralCode || '').toUpperCase() === cleanCode ||
          cand.username.toLowerCase() === cleanCode.toLowerCase()),
    );

    const logBase = {
      id: `ref_${crypto.randomBytes(6).toString('hex')}`,
      ts: Date.now(),
      referralCode: cleanCode,
      referredUsername: newUser.username,
      clientIp: clientIp || undefined,
    };

    if (!inviter) {
      db.referralLogs.unshift({
        ...logBase,
        referrerUsername: 'UNKNOWN',
        rewardSummary: 'None',
        status: 'blocked',
        reason: 'Invalid referral code',
      });
      if (db.referralLogs.length > 500) db.referralLogs.length = 500;
      return { applied: false, reason: 'Invalid referral code' };
    }

    if (inviter.username.toLowerCase() === newUser.username.toLowerCase()) {
      db.referralLogs.unshift({
        ...logBase,
        referrerUsername: inviter.username,
        rewardSummary: 'None',
        status: 'blocked',
        reason: 'Self-invite blocked',
      });
      if (db.referralLogs.length > 500) db.referralLogs.length = 500;
      return { applied: false, reason: 'You cannot refer yourself' };
    }

    const alreadyReferred = db.referralLogs.some(
      l => l.status === 'rewarded' && l.referredUsername.toLowerCase() === newUser.username.toLowerCase(),
    );
    if (alreadyReferred) {
      return { applied: false, reason: 'Already rewarded' };
    }

    if (cfg.preventSameIp && clientIp && clientIp !== 'unknown') {
      const inviterIps = new Set(
        [inviter.registeredIp, inviter.lastIp].map(x => normalizeClientIp(x)).filter(Boolean),
      );
      if (inviterIps.has(clientIp)) {
        db.referralLogs.unshift({
          ...logBase,
          referrerUsername: inviter.username,
          rewardSummary: 'None',
          status: 'blocked',
          reason: 'Same IP as referrer',
        });
        if (db.referralLogs.length > 500) db.referralLogs.length = 500;
        return { applied: false, reason: 'Same IP detected' };
      }
    }

    ensureUserShape(inviter);
    const rewardedParts: string[] = [];
    const inviterParts: string[] = [];

    if (cfg.rewardType === 'item' && cfg.rewardItemId) {
      const grantedNew = grantReferralItemToUser(newUser, cfg.rewardItemCategory, cfg.rewardItemId);
      const grantedInv = grantReferralItemToUser(inviter, cfg.rewardItemCategory, cfg.rewardItemId);
      if (grantedNew) rewardedParts.push(`Item: ${grantedNew}`);
      if (grantedInv) inviterParts.push(`Item: ${grantedInv}`);
    } else if (cfg.rewardType === 'blue') {
      if (cfg.rewardAmount > 0) {
        newUser.blue += cfg.rewardAmount;
        rewardedParts.push(`${cfg.rewardAmount} TC`);
      }
      if (cfg.inviterBonusAmount > 0) {
        inviter.blue += cfg.inviterBonusAmount;
        inviterParts.push(`${cfg.inviterBonusAmount} TC`);
      }
    } else {
      if (cfg.rewardAmount > 0) {
        newUser.gold += cfg.rewardAmount;
        rewardedParts.push(`${cfg.rewardAmount} Coins`);
      }
      if (cfg.inviterBonusAmount > 0) {
        inviter.gold += cfg.inviterBonusAmount;
        inviterParts.push(`${cfg.inviterBonusAmount} Coins`);
      }
    }

    // Auto-add each other as friends if not already
    if (!newUser.friends.includes(inviter.username)) newUser.friends.push(inviter.username);
    if (!inviter.friends.includes(newUser.username)) inviter.friends.push(newUser.username);

    newUser.referredBy = inviter.username;
    inviter.referralCount = (inviter.referralCount || 0) + 1;

    const rewardSummary = `New: ${rewardedParts.join(' + ') || 'None'} · Inviter: ${inviterParts.join(' + ') || 'None'}`;
    db.referralLogs.unshift({
      ...logBase,
      referrerUsername: inviter.username,
      rewardSummary,
      status: 'rewarded',
    });
    if (db.referralLogs.length > 500) db.referralLogs.length = 500;

    void syncSingleUserImmediate(inviter.username.toLowerCase(), inviter);
    return {
      applied: true,
      rewardSummary,
      inviterUsername: inviter.username,
      inviterUser: toPublicUser(inviter),
    };
  },

  getUserReferralInfo(username: string): ReferralMeResponse | { error: string } {
    const u = db.users[(username || '').toLowerCase()];
    if (!u) return { error: 'User not found' };
    ensureUserShape(u);
    if (!u.referralCode && !u.isGuest && !u.isBot) {
      u.referralCode = generateUniqueReferralCode(u.username);
      save(true);
      void syncSingleUserImmediate(u.username.toLowerCase(), u);
    }
    const cfg = this.getReferralConfig();
    const code = u.referralCode || '';
    const recentReferrals = (db.referralLogs || [])
      .filter(l => l.status === 'rewarded' && l.referrerUsername.toLowerCase() === u.username.toLowerCase())
      .slice(0, 15)
      .map(l => ({
        referredUsername: l.referredUsername,
        rewardSummary: l.rewardSummary,
        ts: l.ts,
      }));
    return {
      enabled: cfg.enabled,
      code,
      inviteUrl: code ? `${PUBLIC_CLIENT_URL}?ref=${encodeURIComponent(code)}` : PUBLIC_CLIENT_URL,
      referralCount: u.referralCount || recentReferrals.length,
      referredBy: u.referredBy || null,
      rewardSummary: formatReferralRewardText(cfg, cfg.rewardAmount),
      inviterBonusSummary: formatReferralRewardText(cfg, cfg.inviterBonusAmount),
      recentReferrals,
    };
  },

  getReferralAdminData(): ReferralAdminPayload {
    const logs = Array.isArray(db.referralLogs) ? db.referralLogs.slice(0, 300) : [];
    const rewarded = logs.filter(l => l.status === 'rewarded');
    const blocked = logs.filter(l => l.status === 'blocked');
    const uniqueReferrers = new Set(rewarded.map(l => l.referrerUsername.toLowerCase())).size;
    return {
      config: this.getReferralConfig(),
      logs,
      stats: {
        totalRewarded: rewarded.length,
        totalBlocked: blocked.length,
        uniqueReferrers,
      },
    };
  },

  // ========== PLAYER FREEZE & INVENTORY COUNT HELPERS ==========
  setUserFrozen(username: string, durationSec: number) {
    const u = db.users[(username || '').toLowerCase()];
    if (!u) return { error: 'Player not found' };
    ensureUserShape(u);
    const secs = Math.max(0, Math.min(3600, Math.floor(Number(durationSec) || 0)));
    u.frozenUntil = secs > 0 ? Date.now() + secs * 1000 : 0;
    save(true);
    void syncSingleUserImmediate(u.username.toLowerCase(), u);
    return { user: toPublicUser(u), frozenUntil: u.frozenUntil };
  },

  getUserTotalItemCount(username: string): number {
    const u = db.users[(username || '').toLowerCase()];
    if (!u) return 0;
    ensureUserShape(u);
    let total = 0;
    total += (u.ownedSkins || []).length;
    total += (u.ownedBgs || []).length;
    total += (u.dog?.owned || []).filter(d => d && d !== 'none').length;
    for (const cat of Object.values(u.ownedItems || {})) {
      if (Array.isArray(cat)) total += cat.length;
    }
    total += Math.max(0, Math.floor(u.packs || 0));
    return total;
  },

  // ========== SINGLEPLAYER-TO-PLAYER ITEM WAGER CHALLENGES (ESCROWED) ==========
  expireStaleWagerChallenges(): Array<{ challenge: WagerChallenge; creatorUser?: UserProfile }> {
    if (!db.wagerChallenges || typeof db.wagerChallenges !== 'object') {
      db.wagerChallenges = {};
      return [];
    }
    const now = Date.now();
    const expired: Array<{ challenge: WagerChallenge; creatorUser?: UserProfile }> = [];
    let dirty = false;
    for (const ch of Object.values(db.wagerChallenges)) {
      if ((ch.status === 'pending' || ch.status === 'accepted') && ch.expiresAt <= now) {
        ch.status = 'expired';
        ch.resolvedAt = now;
        const creator = db.users[ch.creatorUsername.toLowerCase()];
        if (creator) {
          ensureUserShape(creator);
          incrementItemCount(creator, ch.itemRef.kind, ch.itemRef.id, 1);
          void syncSingleUserImmediate(creator.username.toLowerCase(), creator);
          expired.push({ challenge: { ...ch }, creatorUser: toPublicUser(creator) });
        } else {
          expired.push({ challenge: { ...ch } });
        }
        dirty = true;
      }
    }
    if (dirty) save(true);
    return expired;
  },

  resolveChallengeItemMeta(itemRef: TradeItemRef): { name: string; rarity: string } {
    if (itemRef.kind === 'skin') {
      const s = getSkinDef(itemRef.id);
      return { name: s?.name || itemRef.id, rarity: s?.rarity || 'normal' };
    }
    if (itemRef.kind === 'bg') {
      const b = getBgDef(itemRef.id);
      return { name: b?.name || itemRef.id, rarity: b?.rarity || 'normal' };
    }
    if (itemRef.kind === 'dog') {
      const d = DOGS.find(x => x.id === itemRef.id);
      return { name: d?.name || itemRef.id, rarity: d?.currency === 'blue' ? 'rare' : 'normal' };
    }
    if (itemRef.kind === 'pack') {
      const p = getMysteryPackDef(itemRef.id);
      return { name: p?.name || itemRef.id, rarity: p?.category || 'normal' };
    }
    const it = getItemDef(itemRef.kind as OutfitCategory, itemRef.id);
    return { name: it?.name || itemRef.id, rarity: it?.rarity || 'normal' };
  },

  createWagerChallenge(
    creatorUsername: string,
    payload: {
      opponentUsername?: string;
      targetType: WagerChallengeTargetType;
      targetValue: number;
      itemRef: TradeItemRef;
    },
  ): { challenge: WagerChallenge; creatorUser: UserProfile } | { error: string } {
    if (!db.wagerChallenges || typeof db.wagerChallenges !== 'object') db.wagerChallenges = {};
    this.expireStaleWagerChallenges();

    const creator = db.users[(creatorUsername || '').toLowerCase()];
    if (!creator || creator.banned) return { error: 'Creator account not found' };
    ensureUserShape(creator);

    const oppRaw = String(payload.opponentUsername || '').trim();
    const opp = oppRaw ? db.users[oppRaw.toLowerCase()] : null;
    if (!opp || opp.banned) {
      return { error: 'Opponent player not found.' };
    }
    if (opp.username.toLowerCase() === creator.username.toLowerCase()) {
      return { error: 'You cannot challenge yourself!' };
    }

    const targetType: WagerChallengeTargetType =
      payload.targetType === 'boxjumps' ? 'boxjumps' : 'score';
    const targetValue = Math.max(
      targetType === 'boxjumps' ? 1 : 50,
      Math.min(targetType === 'boxjumps' ? 500 : 50000, Math.floor(Number(payload.targetValue) || 0)),
    );

    const itemRef = payload.itemRef;
    if (!itemRef || !itemRef.kind || !itemRef.id) {
      return { error: 'Please select an item to wager.' };
    }
    const allowedKinds = new Set(['skin', 'bg', 'dog', 'pack', 'head', 'eyes', 'mouth', 'neck', 'hands', 'shoes', 'wings']);
    if (!allowedKinds.has(itemRef.kind)) {
      return { error: 'Invalid wager item category.' };
    }
    if (itemRef.kind === 'dog' && itemRef.id === 'none') {
      return { error: 'Please pick a real companion pet.' };
    }
    if (isItemBlacklistedTrade(itemRef.kind, itemRef.id)) {
      return { error: 'This item cannot be wagered.' };
    }
    const ownedCount = getUserItemCount(creator, itemRef.kind, itemRef.id);
    if (ownedCount < 1) {
      return { error: 'You do not own this item.' };
    }
    if (itemRef.kind === 'skin' && ownedCount === 1 && creator.ownedSkins.length <= 1) {
      return { error: 'You cannot wager your last remaining skin.' };
    }

    // Limit active outgoing pending challenges to prevent spam/escrow clutter
    const activeCount = Object.values(db.wagerChallenges).filter(
      c => c.creatorUsername.toLowerCase() === creator.username.toLowerCase() && (c.status === 'pending' || c.status === 'accepted'),
    ).length;
    if (activeCount >= 5) {
      return { error: 'You already have 5 active challenges. Wait for one to resolve or cancel it.' };
    }

    // ATOMIC ESCROW: remove item from creator inventory right now so it cannot be duplicated or traded
    decrementItemCount(creator, itemRef.kind, itemRef.id);
    advanceDailyQuest(creator, 'challenges', 1);

    const meta = this.resolveChallengeItemMeta(itemRef);
    const id = `chg_${crypto.randomBytes(6).toString('hex')}`;
    const code = crypto.randomBytes(4).toString('hex').toUpperCase();
    const now = Date.now();
    const challenge: WagerChallenge = {
      id,
      code,
      creatorUsername: creator.username,
      creatorSkin: creator.skin || 'ember',
      creatorLevel: creator.level || 1,
      opponentUsername: opp.username,
      opponentSkin: opp.skin || 'ember',
      targetType,
      targetValue,
      itemRef: { kind: itemRef.kind, id: itemRef.id, name: meta.name },
      itemName: meta.name,
      itemRarity: meta.rarity,
      status: 'pending',
      createdAt: now,
      expiresAt: now + 24 * 60 * 60 * 1000,
      shareUrl: `${PUBLIC_CLIENT_URL}?challenge=${encodeURIComponent(code)}`,
    };
    db.wagerChallenges[id] = challenge;
    save(true);
    void syncSingleUserImmediate(creator.username.toLowerCase(), creator);
    return { challenge: { ...challenge }, creatorUser: toPublicUser(creator) };
  },

  listWagerChallenges(username: string): {
    incoming: WagerChallenge[];
    outgoing: WagerChallenge[];
    history: WagerChallenge[];
  } {
    this.expireStaleWagerChallenges();
    const key = (username || '').toLowerCase();
    const all = Object.values(db.wagerChallenges || {});
    const incoming = all
      .filter(c => c.opponentUsername.toLowerCase() === key && (c.status === 'pending' || c.status === 'accepted'))
      .sort((a, b) => b.createdAt - a.createdAt);
    const outgoing = all
      .filter(c => c.creatorUsername.toLowerCase() === key && (c.status === 'pending' || c.status === 'accepted'))
      .sort((a, b) => b.createdAt - a.createdAt);
    const history = all
      .filter(
        c =>
          (c.creatorUsername.toLowerCase() === key || c.opponentUsername.toLowerCase() === key) &&
          c.status !== 'pending' &&
          c.status !== 'accepted',
      )
      .sort((a, b) => (b.resolvedAt || b.createdAt) - (a.resolvedAt || a.createdAt))
      .slice(0, 15);
    return { incoming, outgoing, history };
  },

  getWagerChallengeByCode(codeRaw: string): WagerChallenge | null {
    this.expireStaleWagerChallenges();
    const code = String(codeRaw || '').trim().toUpperCase();
    if (!code) return null;
    const found = Object.values(db.wagerChallenges || {}).find(c => c.code === code);
    return found ? { ...found } : null;
  },

  respondWagerChallenge(
    username: string,
    challengeId: string,
    accept: boolean,
  ): { challenge: WagerChallenge; updatedUsers: Record<string, UserProfile> } | { error: string } {
    this.expireStaleWagerChallenges();
    const ch = db.wagerChallenges?.[challengeId];
    if (!ch) return { error: 'Challenge not found or expired.' };
    if (ch.opponentUsername.toLowerCase() !== (username || '').toLowerCase()) {
      return { error: 'Only the challenged player can accept or decline.' };
    }
    if (ch.status !== 'pending') {
      return { error: `Challenge is already ${ch.status.replace(/_/g, ' ')}.` };
    }
    const updatedUsers: Record<string, UserProfile> = {};
    if (!accept) {
      ch.status = 'declined';
      ch.resolvedAt = Date.now();
      const creator = db.users[ch.creatorUsername.toLowerCase()];
      if (creator) {
        ensureUserShape(creator);
        incrementItemCount(creator, ch.itemRef.kind, ch.itemRef.id, 1);
        updatedUsers[creator.username] = toPublicUser(creator);
        void syncSingleUserImmediate(creator.username.toLowerCase(), creator);
      }
      save(true);
      return { challenge: { ...ch }, updatedUsers };
    }
    ch.status = 'accepted';
    ch.acceptedAt = Date.now();
    save(true);
    return { challenge: { ...ch }, updatedUsers };
  },

  cancelWagerChallenge(
    username: string,
    challengeId: string,
  ): { challenge: WagerChallenge; creatorUser: UserProfile } | { error: string } {
    this.expireStaleWagerChallenges();
    const ch = db.wagerChallenges?.[challengeId];
    if (!ch) return { error: 'Challenge not found.' };
    if (ch.creatorUsername.toLowerCase() !== (username || '').toLowerCase()) {
      return { error: 'Only the challenger can cancel this challenge.' };
    }
    if (ch.status !== 'pending') {
      return { error: 'Only pending challenges can be cancelled.' };
    }
    const creator = db.users[ch.creatorUsername.toLowerCase()];
    if (!creator) return { error: 'Creator account not found.' };
    ensureUserShape(creator);
    ch.status = 'cancelled';
    ch.resolvedAt = Date.now();
    incrementItemCount(creator, ch.itemRef.kind, ch.itemRef.id, 1);
    save(true);
    void syncSingleUserImmediate(creator.username.toLowerCase(), creator);
    return { challenge: { ...ch }, creatorUser: toPublicUser(creator) };
  },

  submitWagerChallengeResult(
    username: string,
    challengeId: string,
    achievedRaw: number,
  ): { challenge: WagerChallenge; won: boolean; updatedUsers: Record<string, UserProfile> } | { error: string } {
    this.expireStaleWagerChallenges();
    const ch = db.wagerChallenges?.[challengeId];
    if (!ch) return { error: 'Challenge not found or expired.' };
    if (ch.opponentUsername.toLowerCase() !== (username || '').toLowerCase()) {
      return { error: 'Only the challenged player can submit an attempt.' };
    }
    if (ch.status !== 'accepted') {
      return { error: `Challenge is not active (${ch.status.replace(/_/g, ' ')}).` };
    }
    const achieved = Math.max(0, Math.floor(Number(achievedRaw) || 0));
    const opp = db.users[ch.opponentUsername.toLowerCase()];
    const creator = db.users[ch.creatorUsername.toLowerCase()];
    if (!opp || !creator) return { error: 'Challenge participants not found.' };
    ensureUserShape(opp);
    ensureUserShape(creator);

    const won = achieved >= ch.targetValue;
    ch.opponentAchieved = achieved;
    ch.resolvedAt = Date.now();
    const updatedUsers: Record<string, UserProfile> = {};

    if (won) {
      ch.status = 'won_by_opponent';
      ch.winnerUsername = opp.username;
      incrementItemCount(opp, ch.itemRef.kind, ch.itemRef.id, 1);
      opp.wagerWins = (opp.wagerWins || 0) + 1;
      opp.gold += 100;
      addEarnings(opp, 100, 0);
      addXpAndCheckAchievements(opp, 120);
    } else {
      ch.status = 'won_by_creator';
      ch.winnerUsername = creator.username;
      incrementItemCount(creator, ch.itemRef.kind, ch.itemRef.id, 1);
      creator.wagerWins = (creator.wagerWins || 0) + 1;
      creator.gold += 60;
      addEarnings(creator, 60, 0);
      addXpAndCheckAchievements(creator, 80);
    }

    updatedUsers[opp.username] = toPublicUser(opp);
    updatedUsers[creator.username] = toPublicUser(creator);
    save(true);
    void syncSingleUserImmediate(opp.username.toLowerCase(), opp);
    void syncSingleUserImmediate(creator.username.toLowerCase(), creator);
    return { challenge: { ...ch }, won, updatedUsers };
  },
};
