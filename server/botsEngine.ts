import crypto from 'node:crypto';
import type { Server } from 'socket.io';
import {
  DOGS,
  getEffectiveBgs,
  getEffectiveItems,
  getEffectiveMysteryPacks,
  getEffectiveSkins,
} from '../src/data/catalog.ts';
import type {
  BotCatalogItemSummary,
  BotItemCategoryKey,
  BotLogEntry,
  BotsSystemConfig,
  BotStatusSnapshot,
  DotsAndBoxesBoardState,
  MarketplaceChatMessage,
  MarketplaceOffer,
  MarketplaceSectorId,
  MarketplaceTrader,
  MillsBoardState,
  MiniGameChatMessage,
  MiniGameKind,
  MiniGamePlazaPlayer,
  MiniGameSideState,
  MiniGameTableState,
  OfferCategory,
  OfferChatMessage,
  OutfitCategory,
  RpsBoardState,
  RpsChoice,
  SmartBotConfig,
  SmartBotPersonality,
  TicTacToeBoardState,
  TradeItemRef,
  UserProfile,
  UserRank,
} from '../src/types/game.ts';

export interface ServerMarketOfferLike extends MarketplaceOffer {
  makerSocketId: string;
  buyerSocketId: string | null;
}

export interface ServerMiniGameTableLike extends MiniGameTableState {
  password?: string;
  flipTimer: ReturnType<typeof setTimeout> | null;
  lastActivityAt?: number;
  flipStartedAt?: number | null;
}

export interface BotsStoreAdapter {
  ensureBotAccount(username: string, skin: string, defaultGold: number, defaultBlue: number): UserProfile;
  userByUsername(username: string): { playerId?: number; username: string; gold: number; blue: number; skin: string; equipped: UserProfile['equipped']; dog: UserProfile['dog']; rank: UserRank; level: number; isBot?: boolean } | null | undefined;
  getBotInventorySummary(username: string): {
    gold: number;
    blue: number;
    itemCount: number;
    inventory: Array<TradeItemRef & { qty: number }>;
    tradeable: TradeItemRef[];
  };
  getBotsConfig(): BotsSystemConfig;
  updateMarketBotConfig(partial: Partial<BotsSystemConfig['market']>): BotsSystemConfig;
  updateMiniGameBotConfig(kind: MiniGameKind, partial: Partial<BotsSystemConfig['minigames'][MiniGameKind]>): BotsSystemConfig;
  updateSmartBotsConfig?(patch: {
    smartFleetEnabled?: boolean;
    smartMarketTargetA?: number;
    smartBots?: SmartBotConfig[];
  }): BotsSystemConfig;
  upsertSmartBot?(bot: Partial<SmartBotConfig> & { username: string }): BotsSystemConfig;
  addBotLog(entry: Omit<BotLogEntry, 'id' | 'ts'>): BotLogEntry;
  getBotLogs(limit?: number): BotLogEntry[];
  clearBotLogs(): { success: boolean };
  recordChatLog?(entry: { room: string; username: string; rank?: UserRank; text: string; isSystem?: boolean; isAdmin?: boolean }): void;
  recordBotSingleplayerRun?(username: string, distance: number, goldEarned: number, blueEarned: number, xpEarned: number): { best: number; isNewBest: boolean; gold: number; blue: number; level: number; xp: number; leveledUp: boolean; playtimeMinutes: number } | null;
  recordBotMpWin?(username: string, rewardGold?: number): { wins: number; gold: number } | null;
  adminSetBotBalance(username: string, gold: number, blue: number): { success?: boolean; error?: string; user?: UserProfile };
  grantItemToPlayer(username: string, kind: string, itemId: string): { success?: boolean; error?: string; user?: UserProfile };
  revokeItemFromPlayer(username: string, kind: string, itemId: string): { success?: boolean; error?: string; user?: UserProfile };
  validateUserItemForOffer(
    username: string,
    itemOrItems: TradeItemRef | TradeItemRef[],
    gold?: number,
    blue?: number,
  ): { ok?: boolean; gold?: number; blue?: number; items?: TradeItemRef[]; user?: UserProfile; error?: string };
  validateEscrowStake(
    username: string,
    items: TradeItemRef[],
    gold: number,
    blue: number,
  ): { ok?: boolean; gold?: number; blue?: number; items?: TradeItemRef[]; error?: string };
  executeAtomicTrade(
    offerA: { username: string; items: TradeItemRef[]; gold: number; blue: number; locked: boolean; accepted: boolean },
    offerB: { username: string; items: TradeItemRef[]; gold: number; blue: number; locked: boolean; accepted: boolean },
    source: 'marketplace' | 'direct',
    sectorOrRoom: string,
  ): { userA?: UserProfile; userB?: UserProfile; error?: string };
}

export interface BotsEngineDeps {
  io: Server;
  store: BotsStoreAdapter;
  MARKET_SECTORS: MarketplaceSectorId[];
  MARKET_SECTOR_DISPLAY: Record<MarketplaceSectorId, string>;
  marketTraders: Map<string, MarketplaceTrader>;
  marketOffers: Map<string, ServerMarketOfferLike>;
  marketChatHistory: Map<MarketplaceSectorId, MarketplaceChatMessage[]>;
  broadcastMarketSector: (sectorId: MarketplaceSectorId) => void;
  emitOfferSync: (offer: ServerMarketOfferLike) => void;
  toPublicOffer: (o: ServerMarketOfferLike) => MarketplaceOffer;
  MINIGAME_KINDS: MiniGameKind[];
  MINIGAME_DISPLAY: Record<MiniGameKind, string>;
  miniGameTables: Map<string, ServerMiniGameTableLike>;
  socketMiniGameTable: Map<string, { tableId: string; role: 'heads' | 'tails' | 'spectator' }>;
  miniGamePlazaPlayers: Map<string, MiniGamePlazaPlayer>;
  miniGameRoomChats: Map<MiniGameKind, MiniGameChatMessage[]>;
  toPublicMiniGameTable: (t: ServerMiniGameTableLike, viewerRole?: 'heads' | 'tails' | 'spectator') => MiniGameTableState;
  syncMiniGameTable: (tableId: string) => void;
  broadcastMiniGameTables: (kind?: MiniGameKind) => void;
  broadcastMiniGamePlaza: (kind: MiniGameKind) => void;
  createEmptyMiniGameSide: () => MiniGameSideState;
  initMiniGameBoard: (table: ServerMiniGameTableLike) => void;
  finishMiniGameTable: (cur: ServerMiniGameTableLike, outcome: 'heads' | 'tails' | 'draw', summaryText: string) => void;
  TTT_LINES: number[][];
  MILLS_ADJ: number[][];
  isNodeInMill: (nodes: Array<'heads' | 'tails' | null>, idx: number, owner: 'heads' | 'tails') => boolean;
  countMillsPieces: (nodes: Array<'heads' | 'tails' | null>, owner: 'heads' | 'tails') => number;
  playerHasMillsLegalMove: (board: MillsBoardState, role: 'heads' | 'tails') => boolean;
  pushUpdatedUserToSockets: (username: string, pubUser?: UserProfile) => void;
  syncUserIntoLiveWorld: (username: string) => void;
  broadcastRoomCounts: () => void;
  getOnlineRealPlayers?: () => Array<{ socketId: string; username: string; location: string; busy?: boolean }>;
  createSmartBotRaceInvite?: (bot: SmartBotConfig, targetUsername: string, roomId: string) => { ok?: boolean; error?: string };
}

const ALL_CATEGORIES: BotItemCategoryKey[] = ['skin', 'head', 'eyes', 'mouth', 'neck', 'hands', 'shoes', 'wings', 'bg', 'dog'];

const MILLS_LINES: number[][] = [
  [0, 1, 2], [2, 3, 4], [4, 5, 6], [6, 7, 0],
  [8, 9, 10], [10, 11, 12], [12, 13, 14], [14, 15, 8],
  [16, 17, 18], [18, 19, 20], [20, 21, 22], [22, 23, 16],
  [1, 9, 17], [3, 11, 19], [5, 13, 21], [7, 15, 23],
];

export function isBotSocketId(socketId: string | null | undefined): boolean {
  return typeof socketId === 'string' && socketId.startsWith('bot:');
}

export function marketBotSocketId(sectorId: MarketplaceSectorId): string {
  return `bot:market:${sectorId}`;
}

export function miniGameBotSocketId(kind: MiniGameKind): string {
  return `bot:mg:${kind}`;
}

export function smartBotSocketId(botId: string): string {
  return `bot:smart:${botId}`;
}

export function deriveOfferCategory(item: TradeItemRef | undefined, gold: number, blue: number): OfferCategory {
  if (item) {
    const cat = buildCatalogSummaryList(25).find(c => c.kind === item.kind && c.id === item.id);
    const rar = String(cat?.rarity || '').toLowerCase();
    if (rar === 'ultra' || rar === 'legendary' || rar === 'mythic') return 'ultra';
    if (rar === 'event' || rar === 'seasonal' || rar === 'holiday') return 'event';
    if (rar === 'rare' || rar === 'epic') return 'rare';
    if (rar === 'prem' || rar === 'premium' || rar === 'vip') return 'prem';
    if (rar === 'normal' || rar === 'common') return 'normal';
  }
  if ((gold || 0) > 0 || (blue || 0) > 0) return 'cash';
  return 'normal';
}

const SMART_ROAM_DESTINATIONS: Array<SmartBotConfig['currentSector']> = [
  'sector-b',
  'sector-c',
  'plaza-coinflip',
  'plaza-rps',
  'plaza-tictactoe',
];

const SMART_SECTOR_CHAT_LINES: Record<SmartBotPersonality, string[]> = {
  friendly: [
    'Hey everyone! Anyone trading cool skins today? 😊',
    'Yo! Just hanging around Market A, feel free to drop an offer!',
    'Good vibes in the market today, gl with trades!',
    'Anybody got extra wings or scarfs? Paying fair gold!',
    'Just finished a warm-up run, who wants to swap items?',
    'Always happy to look at fair trades — post an offer!',
    'Hope everyone hits a new personal best today! 🔥',
    'Saw some really clean outfits walking through today.',
    'Anyone testing luck in CoinFlip later or staying in Market?',
    'Drop a shout if you have a public offer open, I’ll take a peek!',
    'Здрасти на всички! Някой за честен trade днес? 😊',
  ],
  haggler: [
    'Looking for good deals — no overpay prices pls 😅',
    'Buying rare items for clean gold, check my offer!',
    'Can negotiate if you have bundles, DM in offer chat.',
    'Fair prices only today, let\'s make a quick deal.',
    'Got coins ready if anyone wants a fast sale.',
    'Open to swaps too, just keep values reasonable.',
    'If your offer is sitting empty let me know, I might jump in.',
    'Trading smart today — show me what you want to sell!',
    'Fast cash deals in Marketplace, no waiting around.',
    'Bundle deals get the best rates from me 🤝',
    'Търся добри сделки, пишете ако имате оферта!',
  ],
  collector: [
    'Hunting event & ultra items for my collection ✨',
    'Collecting rare skins lately, show me what you got!',
    'Any rare dogs or wings up for trade?',
    'Always interested in unique backgrounds and hats!',
    'Missing a couple neon accessories — hit me up if selling.',
    'Rare outfits always catch my eye in this sector.',
    'If someone drops a giveaway or rare public offer, I’m checking!',
    'Trying to build a full winter & neon set right now.',
    'Clean backgrounds are underrated tbh.',
    'Love seeing everyone’s custom outfits here!',
  ],
  casual: [
    'Just chilling here for a bit while taking a break from running.',
    'Anyone up for a quick CoinFlip later?',
    'Market looks lively today!',
    'Might roam to Sector B in a minute if it\'s quiet.',
    'Almost beat my highscore earlier, so close 😭',
    'Drinking coffee and browsing offers lol',
    'Who else keeps missing the last jump in Singleplayer?',
    'Just vibing until a cool offer pops up.',
    'Might check Tic-Tac-Toe plaza in a bit.',
    'Nice chill session today, good luck everyone!',
  ],
  social: [
    'Sup squad! Who just won a race? 🔥',
    'Anyone wanna hit RPS or Tic-Tac-Toe plaza?',
    'Shoutout to everyone grinding leaderboards today!',
    'What\'s everyone chasing this week?',
    'Server energy is great right now ngl',
    'Who’s hosting the next duel? I’m warmed up!',
    'Tell me if you open a public offer, I’ll hop in and check!',
    'Best outfit in the room wins bragging rights 😎',
    'Anyone down to roam over to Market B or CoinFlip?',
    'Хайде някой за мини игра или бърз trade! 🔥',
  ],
};

function pickRandom<T>(arr: T[]): T {
  return arr[Math.floor(Math.random() * arr.length)];
}

function smartSectorToPlazaKind(sec: SmartBotConfig['currentSector']): MiniGameKind | null {
  if (sec === 'plaza-coinflip') return 'coinflip';
  if (sec === 'plaza-rps') return 'rps';
  if (sec === 'plaza-tictactoe') return 'tictactoe';
  return null;
}

function smartSectorLabel(sec: SmartBotConfig['currentSector'], marketMap: Record<MarketplaceSectorId, string>, mgMap: Record<MiniGameKind, string>): string {
  if (sec === 'offline') return 'Offline';
  const mg = smartSectorToPlazaKind(sec);
  if (mg) return `${mgMap[mg]} Plaza`;
  return marketMap[sec as MarketplaceSectorId] || sec;
}

export function rarityFloorGold(rarity?: string, idOrName?: string): number {
  const r = String(rarity || '').toLowerCase();
  const s = String(idOrName || '').toLowerCase();
  if (r === 'ultra' || r === 'legendary' || r === 'mythic' || r === 'secret' || /\b(ultra|legendary|mythic|secret)\b|mystery_pack_ultra/.test(s)) {
    return 4500;
  }
  if (r === 'event' || r === 'limited' || r === 'seasonal' || /\bevent\b|mystery_pack_event/.test(s)) {
    return 1500;
  }
  if (r === 'epic' || r === 'premium' || r === 'prem' || /\b(epic|prem|premium)\b|mystery_pack_prem/.test(s)) {
    return 900;
  }
  if (r === 'rare' || /\brare\b|mystery_pack_rare/.test(s)) {
    return 450;
  }
  if (r === 'starter') {
    return 40;
  }
  if (s.includes('mystery_pack') || s.includes('pack')) {
    return 120;
  }
  return 60;
}

export function buildCatalogSummaryList(blueToGoldRate: number): BotCatalogItemSummary[] {
  const rate = Math.max(1, Math.round(blueToGoldRate || 25));
  const out: BotCatalogItemSummary[] = [];

  for (const s of getEffectiveSkins()) {
    const raw = s.currency === 'blue' ? Math.max(25, s.price * rate) : Math.max(40, s.price || 40);
    const baseGoldValue = Math.max(raw, rarityFloorGold(s.rarity, `${s.id} ${s.name}`));
    out.push({
      key: `skin:${s.id}`,
      kind: 'skin',
      id: s.id,
      name: s.name,
      basePrice: s.price,
      baseCurrency: s.currency,
      baseGoldValue,
      rarity: s.rarity,
    });
  }
  const effItems = getEffectiveItems();
  for (const cat of ['head', 'eyes', 'mouth', 'neck', 'hands', 'shoes', 'wings'] as OutfitCategory[]) {
    for (const it of effItems[cat] || []) {
      const raw = it.currency === 'blue' ? Math.max(25, it.price * rate) : Math.max(30, it.price || 30);
      const baseGoldValue = Math.max(raw, rarityFloorGold(it.rarity, `${it.id} ${it.name}`));
      out.push({
        key: `${cat}:${it.id}`,
        kind: cat,
        id: it.id,
        name: it.name,
        basePrice: it.price,
        baseCurrency: it.currency,
        baseGoldValue,
        rarity: it.rarity,
      });
    }
  }
  for (const bg of getEffectiveBgs()) {
    const raw = bg.currency === 'blue' ? Math.max(25, bg.price * rate) : Math.max(35, bg.price || 35);
    const baseGoldValue = Math.max(raw, rarityFloorGold(bg.rarity, `${bg.id} ${bg.name}`));
    out.push({
      key: `bg:${bg.id}`,
      kind: 'bg',
      id: bg.id,
      name: bg.name,
      basePrice: bg.price,
      baseCurrency: bg.currency,
      baseGoldValue,
      rarity: bg.rarity,
    });
  }
  for (const dog of DOGS) {
    if (dog.id === 'none') continue;
    const raw = dog.currency === 'blue' ? Math.max(25, dog.price * rate) : Math.max(50, dog.price || 50);
    const rarity = dog.currency === 'blue' ? 'rare' : 'normal';
    const baseGoldValue = Math.max(raw, rarityFloorGold(rarity, `${dog.id} ${dog.name}`));
    out.push({
      key: `dog:${dog.id}`,
      kind: 'dog',
      id: dog.id,
      name: dog.name,
      basePrice: dog.price,
      baseCurrency: dog.currency,
      baseGoldValue,
      rarity,
    });
  }
  for (const p of getEffectiveMysteryPacks()) {
    const raw = p.currency === 'blue' ? Math.max(120, p.price * rate) : Math.max(120, p.price || 120);
    const floor = rarityFloorGold(p.category, `${p.id} ${p.name}`);
    const baseGoldValue = Math.max(raw, floor);
    out.push({
      key: `pack:${p.id}`,
      kind: 'pack',
      id: p.id,
      name: p.name,
      basePrice: p.price,
      baseCurrency: p.currency,
      baseGoldValue,
      rarity: p.category,
    });
  }
  return out;
}

export function createBotsEngine(deps: BotsEngineDeps) {
  const {
    io,
    store,
    MARKET_SECTORS,
    MARKET_SECTOR_DISPLAY,
    marketTraders,
    marketOffers,
    marketChatHistory,
    broadcastMarketSector,
    emitOfferSync,
    MINIGAME_KINDS,
    MINIGAME_DISPLAY,
    miniGameTables,
    socketMiniGameTable,
    miniGamePlazaPlayers,
    miniGameRoomChats,
    syncMiniGameTable,
    broadcastMiniGameTables,
    broadcastMiniGamePlaza,
    createEmptyMiniGameSide,
    initMiniGameBoard,
    finishMiniGameTable,
    TTT_LINES,
    MILLS_ADJ,
    isNodeInMill,
    countMillsPieces,
    playerHasMillsLegalMove,
    pushUpdatedUserToSockets,
    syncUserIntoLiveWorld,
    broadcastRoomCounts,
    getOnlineRealPlayers,
    createSmartBotRaceInvite,
  } = deps;

  const marketSectorChatCooldown = new Map<MarketplaceSectorId, number>();
  const smartBotChatCooldown = new Map<string, number>();
  const smartBotActionCooldown = new Map<string, number>();
  const smartBotRoamCooldown = new Map<string, number>();
  const smartBotInviteCooldown = new Map<string, number>();
  const smartBotRuntimeLoc = new Map<string, SmartBotConfig['currentSector']>();
  const pendingTimers = new Map<string, ReturnType<typeof setTimeout>>();
  const lastBotStatusMemo = new Map<string, string>();
  const suppressAutoHostUntil = new Map<MiniGameKind, number>();
  let mainLoopTimer: ReturnType<typeof setInterval> | null = null;
  let lastAutoPostAt = 0;
  let lastSmartGlobalChatAt = 0;
  let lastSmartBanterAt = 0;
  let lastSmartRunAt = 0;
  let lastSmartInviteAt = 0;
  let lastSmartCalloutAt = 0;
  const recentSectorLines: string[] = [];

  function pickFreshLine(pool: string[]): string {
    if (pool.length === 0) return '';
    const fresh = pool.filter(line => !recentSectorLines.includes(line));
    const chosen = fresh.length > 0 ? pickRandom(fresh) : pickRandom(pool);
    recentSectorLines.push(chosen);
    if (recentSectorLines.length > 14) recentSectorLines.shift();
    return chosen;
  }

  function isFreeOrCheapOffer(offer: ServerMarketOfferLike): boolean {
    const noteLow = String(offer.note || '').toLowerCase();
    if (/(free|giveaway|gift|безплат|подарък|0\s*g|cheap|евтин)/.test(noteLow)) return true;
    const makerList = offer.makerItems && offer.makerItems.length > 0 ? offer.makerItems : [offer.makerItem];
    const req = computeItemsGoldRequirement(makerList);
    return req.minRequired <= 120;
  }

  function findOpenPlayerPublicOffer(makerUsername?: string, sectorId?: MarketplaceSectorId): ServerMarketOfferLike | null {
    const makerLow = (makerUsername || '').toLowerCase();
    const candidates = [...marketOffers.values()].filter(
      o => !o.buyerSocketId && !isBotSocketId(o.makerSocketId),
    );
    if (makerLow) {
      const owned = candidates.find(o => o.makerUsername.toLowerCase() === makerLow);
      if (owned) return owned;
    }
    if (sectorId) {
      const inSec = candidates.filter(o => o.sectorId === sectorId);
      if (inSec.length > 0) {
        const free = inSec.find(isFreeOrCheapOffer);
        return free || inSec[0];
      }
    }
    if (candidates.length > 0) {
      return candidates.find(isFreeOrCheapOffer) || candidates[0];
    }
    return null;
  }

  function cancelTask(key: string) {
    const existing = pendingTimers.get(key);
    if (existing) {
      clearTimeout(existing);
      pendingTimers.delete(key);
    }
  }

  function cancelTableTimers(tableId: string) {
    cancelTask(`mg:move:${tableId}`);
    cancelTask(`mg:stake:${tableId}`);
    cancelTask(`mg:again:${tableId}`);
  }

  function closeMiniGameTable(tableId: string, reason: string) {
    const table = miniGameTables.get(tableId);
    if (!table) {
      cancelTableTimers(tableId);
      for (const [sid, entry] of [...socketMiniGameTable.entries()]) {
        if (entry.tableId === tableId) socketMiniGameTable.delete(sid);
      }
      return;
    }
    if (table.flipTimer) {
      clearTimeout(table.flipTimer);
      table.flipTimer = null;
    }
    table.flipping = false;
    table.flipStartedAt = null;
    cancelTableTimers(tableId);
    io.to(`minigame:table:${tableId}`).emit('minigame:table_closed', { reason });
    for (const [sid, entry] of [...socketMiniGameTable.entries()]) {
      if (entry.tableId === tableId) {
        socketMiniGameTable.delete(sid);
        io.sockets.sockets.get(sid)?.leave(`minigame:table:${tableId}`);
      }
    }
    miniGameTables.delete(tableId);
    broadcastMiniGameTables(table.gameKind);
    emitAdminState();
  }

  function resetMiniGameTableToOpen(table: ServerMiniGameTableLike, notice?: string) {
    if (table.flipTimer) {
      clearTimeout(table.flipTimer);
      table.flipTimer = null;
    }
    cancelTableTimers(table.tableId);
    table.status = 'open';
    table.flipping = false;
    table.flipStartedAt = null;
    table.lastActivityAt = Date.now();
    table.tttBoard = null;
    table.dabBoard = null;
    table.millsBoard = null;
    table.rpsBoard = null;
    table.postMatchSummary = null;
    table.playAgainPrompt = false;
    table.playAgainReady = { heads: false, tails: false };
    table.starterRole = 'heads';
    table.matchNumber = 1;
    table.heads.items = [];
    table.heads.gold = 0;
    table.heads.blue = 0;
    table.heads.accepted = false;
    table.tails.items = [];
    table.tails.gold = 0;
    table.tails.blue = 0;
    table.tails.accepted = false;
    if (notice) {
      table.chat.push({
        id: crypto.randomBytes(5).toString('hex'),
        username: 'SYSTEM',
        text: notice,
        isSystem: true,
        ts: Date.now(),
      });
      if (table.chat.length > 50) table.chat.shift();
    }
    syncMiniGameTable(table.tableId);
    broadcastMiniGameTables(table.gameKind);
    emitAdminState();
  }

  function removeSmartBotFromAllTables(bot: SmartBotConfig, skipTableId?: string) {
    const sid = smartBotSocketId(bot.id);
    for (const [tid, table] of [...miniGameTables.entries()]) {
      if (skipTableId && tid === skipTableId) continue;
      if (table.heads.socketId !== sid && table.tails.socketId !== sid) continue;

      if (table.flipTimer) {
        clearTimeout(table.flipTimer);
        table.flipTimer = null;
      }
      cancelTableTimers(tid);

      if (table.status === 'playing' && table.gameKind !== 'coinflip') {
        if (table.heads.socketId === sid && table.tails.username && !isBotSocketId(table.tails.socketId)) {
          finishMiniGameTable(table, 'tails', `🏆 ${table.tails.username} won because ${bot.username} left!`);
        } else if (table.tails.socketId === sid && table.heads.username && !isBotSocketId(table.heads.socketId)) {
          finishMiniGameTable(table, 'heads', `🏆 ${table.heads.username} won because ${bot.username} left!`);
        }
        cancelTableTimers(tid);
      }

      if (table.heads.socketId === sid) table.heads = createEmptyMiniGameSide();
      if (table.tails.socketId === sid) table.tails = createEmptyMiniGameSide();
      socketMiniGameTable.delete(sid);

      const hasHuman =
        Boolean(table.heads.socketId && !isBotSocketId(table.heads.socketId)) ||
        Boolean(table.tails.socketId && !isBotSocketId(table.tails.socketId));
      if (!hasHuman) {
        closeMiniGameTable(tid, `${bot.username} left the table — duel closed.`);
      } else {
        if (!table.heads.socketId && table.tails.socketId) {
          table.heads = { ...table.tails, accepted: false };
          table.tails = createEmptyMiniGameSide();
          table.hostUsername = table.heads.username || table.hostUsername;
          if (table.heads.socketId) {
            socketMiniGameTable.set(table.heads.socketId, { tableId: tid, role: 'heads' });
          }
        }
        resetMiniGameTableToOpen(table, `${bot.username} left the table.`);
      }
    }
  }

  function scheduleTask(key: string, delayMs: number, fn: () => void) {
    const existing = pendingTimers.get(key);
    if (existing) clearTimeout(existing);
    const t = setTimeout(() => {
      pendingTimers.delete(key);
      try {
        fn();
      } catch (err) {
        console.error(`[botsEngine] task "${key}" error:`, err);
      }
    }, delayMs);
    pendingTimers.set(key, t);
  }

  function emitAdminState() {
    io.to('admin:monitors').emit('admin:bots_state', getAdminBotsPayload());
  }

  function logBot(
    botId: string,
    botName: string,
    botType: 'marketplace' | MiniGameKind,
    status: string,
    action: string,
    location: string,
    details: string,
  ) {
    const entry = store.addBotLog({ botId, botName, botType, status, action, location, details });
    io.to('admin:monitors').emit('admin:bot_log', entry);
    emitAdminState();
    return entry;
  }

  // ---------- VALUATION HELPERS (MARKETPLACE BOT) ----------
  function getBaseItemGold(kind: string, id: string, nameHint?: string): number {
    const cfg = store.getBotsConfig().market;
    const normId = kind === 'pack' && (!id || id === 'mystery_pack') ? 'mystery_pack_normal' : id;
    const key = `${kind}:${normId}`;
    const override = cfg.itemRules[key]?.customValueGold;
    if (typeof override === 'number' && Number.isFinite(override) && override > 0) {
      return Math.round(override);
    }
    const list = buildCatalogSummaryList(cfg.blueToGoldRate);
    const found = list.find(x => x.kind === kind && x.id === normId);
    if (found) return found.baseGoldValue;
    return rarityFloorGold(undefined, `${kind} ${normId} ${nameHint || ''}`);
  }

  function getCategoryRule(kind: string) {
    const cfg = store.getBotsConfig().market;
    const k = (ALL_CATEGORIES as string[]).includes(kind) ? (kind as BotItemCategoryKey) : 'head';
    return cfg.categories[k] || { enabled: true, minPct: 85, maxPct: 120 };
  }

  function isItemAllowedForBot(kind: string, id: string): { allowed: boolean; reason?: string } {
    const cfg = store.getBotsConfig().market;
    const catRule = getCategoryRule(kind);
    if (!catRule.enabled) {
      return { allowed: false, reason: `Category "${kind}" is disabled by Admin.` };
    }
    const key = `${kind}:${id}`;
    if (Array.isArray(cfg.blacklist) && (cfg.blacklist.includes(id) || cfg.blacklist.includes(key))) {
      return { allowed: false, reason: `Item "${id}" is blacklisted by Admin.` };
    }
    if (cfg.itemRules[key] && cfg.itemRules[key].allowed === false) {
      return { allowed: false, reason: `Item "${id}" is blocked from bot trading by Admin.` };
    }
    return { allowed: true };
  }

  function computeItemsGoldRequirement(items: TradeItemRef[]) {
    const cfg = store.getBotsConfig().market;
    const vol = Math.max(0.2, Math.min(5.0, Number(cfg.volatilityMultiplier) || 1.0));
    let baseTotal = 0;
    let minRequired = 0;
    let maxExpected = 0;
    let hasHighTier = false;
    const blocked: string[] = [];

    for (const item of items) {
      const check = isItemAllowedForBot(item.kind, item.id);
      if (!check.allowed) {
        blocked.push(item.name || item.id);
      }
      const base = getBaseItemGold(item.kind, item.id, item.name);
      const normId = item.kind === 'pack' && (!item.id || item.id === 'mystery_pack') ? 'mystery_pack_normal' : item.id;
      const catalogItem = buildCatalogSummaryList(cfg.blueToGoldRate).find(x => x.kind === item.kind && x.id === normId);
      const floor = rarityFloorGold(catalogItem?.rarity, `${item.kind} ${normId} ${item.name || ''}`);
      const rule = getCategoryRule(item.kind);
      const isHighTier = base >= 900 || floor >= 900;
      if (isHighTier) hasHighTier = true;
      baseTotal += base;
      const computedMin = Math.max(1, Math.round((base * Math.max(isHighTier ? 96 : 0, rule.minPct) * vol) / 100));
      const computedMax = Math.max(computedMin, Math.round((base * Math.max(isHighTier ? 125 : 0, rule.maxPct) * vol) / 100));
      minRequired += isHighTier ? Math.max(computedMin, Math.round(base * 0.96)) : computedMin;
      maxExpected += isHighTier ? Math.max(computedMax, Math.round(base * 1.25)) : computedMax;
    }
    return { baseTotal, minRequired, maxExpected, blocked, hasHighTier };
  }

  function computePlayerOfferValue(items: TradeItemRef[], gold: number, blue: number): { totalGoldValue: number; blockedItems: string[] } {
    const cfg = store.getBotsConfig().market;
    const rate = Math.max(1, cfg.blueToGoldRate || 25);
    let total = Math.max(0, Math.floor(gold)) + Math.max(0, Math.floor(blue)) * rate;
    const blockedItems: string[] = [];

    for (const item of items) {
      const check = isItemAllowedForBot(item.kind, item.id);
      if (!check.allowed) {
        blockedItems.push(item.name || item.id);
        continue;
      }
      total += getBaseItemGold(item.kind, item.id, item.name);
    }
    return { totalGoldValue: total, blockedItems };
  }

  // ---------- MARKETPLACE BOT SYNC & LOGIC ----------
  function findActiveMarketBotOffer(): ServerMarketOfferLike | null {
    const botNameLow = store.getBotsConfig().market.botUsername.toLowerCase();
    for (const offer of marketOffers.values()) {
      const mIsMain = offer.makerSocketId.startsWith('bot:market:') || offer.makerUsername.toLowerCase() === botNameLow;
      const bIsMain = Boolean(offer.buyerSocketId?.startsWith('bot:market:')) || offer.buyerUsername?.toLowerCase() === botNameLow;
      if (mIsMain || bIsMain) {
        return offer;
      }
    }
    return null;
  }

  function getSmartBotsList(): SmartBotConfig[] {
    const cfg = store.getBotsConfig();
    return Array.isArray(cfg.smartBots) ? cfg.smartBots : [];
  }

  function getSmartBotBySocketId(sid: string | null | undefined): SmartBotConfig | null {
    if (!sid || !sid.startsWith('bot:smart:')) return null;
    const id = sid.slice('bot:smart:'.length);
    return getSmartBotsList().find(b => b.id === id) || null;
  }

  function findActiveSmartBotOffer(bot: SmartBotConfig): ServerMarketOfferLike | null {
    const sid = smartBotSocketId(bot.id);
    const low = bot.username.toLowerCase();
    for (const offer of marketOffers.values()) {
      if (
        offer.makerSocketId === sid ||
        offer.buyerSocketId === sid ||
        offer.makerUsername.toLowerCase() === low ||
        offer.buyerUsername?.toLowerCase() === low
      ) {
        return offer;
      }
    }
    return null;
  }

  function ensureBotStarterStock(username: string, minItems = 2) {
    const inv = store.getBotInventorySummary(username);
    if (inv.tradeable.length >= minItems) return;
    const skins = getEffectiveSkins().filter(s => s.id !== 'stick_white');
    const items = getEffectiveItems();
    const candidates: Array<{ kind: string; id: string }> = [];
    for (const cat of ['head', 'eyes', 'mouth', 'neck', 'hands', 'shoes', 'wings'] as OutfitCategory[]) {
      for (const it of items[cat] || []) {
        candidates.push({ kind: cat, id: it.id });
      }
    }
    for (const s of skins.slice(0, 4)) {
      candidates.push({ kind: 'skin', id: s.id });
    }
    let added = 0;
    for (const c of candidates) {
      if (inv.tradeable.length + added >= minItems) break;
      const res = store.grantItemToPlayer(username, c.kind, c.id);
      if (res.success) added += 1;
    }
  }

  function syncMarketBotPresence() {
    const cfg = store.getBotsConfig().market;
    const botUser = store.ensureBotAccount(cfg.botUsername, cfg.skin, 8000, 120);
    ensureBotStarterStock(botUser.username, 3);
    const updatedUser = store.userByUsername(botUser.username);

    const activeSectors = cfg.enabled ? new Set(cfg.sectors) : new Set<MarketplaceSectorId>();
    const touched = new Set<MarketplaceSectorId>();

    for (const sectorId of MARKET_SECTORS) {
      const sid = marketBotSocketId(sectorId);
      const exists = marketTraders.get(sid);
      if (activeSectors.has(sectorId)) {
        if (!exists || exists.username !== botUser.username || exists.skin !== (updatedUser?.skin || botUser.skin)) {
          marketTraders.set(sid, {
            socketId: sid,
            username: botUser.username,
            skin: updatedUser?.skin || botUser.skin,
            equipped: updatedUser?.equipped || botUser.equipped,
            dog: updatedUser?.dog?.equipped || 'none',
            rank: 'player',
            level: updatedUser?.level || 5,
            sectorId,
            hideInventory: false,
          });
          touched.add(sectorId);
          if (!exists) {
            lastBotStatusMemo.set(sid, 'online');
            logBot('market-bot', botUser.username, 'marketplace', 'online', 'entered lobby', MARKET_SECTOR_DISPLAY[sectorId], `Entered ${MARKET_SECTOR_DISPLAY[sectorId]}`);
          }
        }
      } else if (exists) {
        marketTraders.delete(sid);
        touched.add(sectorId);
        // Also exit any bot offer in disabled sector
        for (const [offerId, offer] of marketOffers.entries()) {
          if (offer.sectorId !== sectorId) continue;
          if (offer.makerSocketId === sid) {
            if (offer.buyerSocketId) {
              io.to(offer.buyerSocketId).emit('market:offer_kicked', { offerId, reason: `${botUser.username} went offline.` });
            }
            marketOffers.delete(offerId);
          } else if (offer.buyerSocketId === sid) {
            offer.buyerSocketId = null;
            offer.buyerUsername = null;
            offer.buyerSkin = null;
            offer.buyerItems = [];
            offer.buyerGold = 0;
            offer.buyerBlue = 0;
            offer.buyerLocked = false;
            emitOfferSync(offer);
          }
        }
        logBot('market-bot', botUser.username, 'marketplace', 'offline', 'left lobby', MARKET_SECTOR_DISPLAY[sectorId], `Left ${MARKET_SECTOR_DISPLAY[sectorId]}`);
      }
    }

    for (const sId of touched) {
      broadcastMarketSector(sId);
    }
    if (touched.size > 0) broadcastRoomCounts();
  }

  function pushOfferChat(offer: ServerMarketOfferLike, text: string, isSystem = false) {
    const cfg = store.getBotsConfig().market;
    const msg: OfferChatMessage = {
      id: crypto.randomBytes(5).toString('hex'),
      username: isSystem ? 'SYSTEM' : cfg.botUsername,
      text: text.slice(0, 180),
      isSystem,
      ts: Date.now(),
    };
    offer.chat.push(msg);
    if (offer.chat.length > 50) offer.chat.shift();
    emitOfferSync(offer);
  }

  function pushSectorChat(sectorId: MarketplaceSectorId, text: string) {
    const cfg = store.getBotsConfig().market;
    const msg: MarketplaceChatMessage = {
      id: crypto.randomBytes(6).toString('hex'),
      username: cfg.botUsername,
      rank: 'player',
      text: text.slice(0, 160),
      ts: Date.now(),
    };
    const arr = marketChatHistory.get(sectorId) || [];
    arr.push(msg);
    if (arr.length > 60) arr.shift();
    marketChatHistory.set(sectorId, arr);
    io.to(`market:${sectorId}`).emit('market:chat', msg);
    logBot('market-bot', cfg.botUsername, 'marketplace', 'online', 'chat message', MARKET_SECTOR_DISPLAY[sectorId], `"${msg.text}"`);
  }

  function executeMarketBotAccept(offer: ServerMarketOfferLike): { ok?: boolean; error?: string } {
    const cfg = store.getBotsConfig().market;
    if (!offer.buyerSocketId || !offer.buyerUsername || !offer.buyerLocked) {
      return { error: 'Buyer must lock their offer first.' };
    }
    const makerList = offer.makerItems && offer.makerItems.length > 0 ? offer.makerItems : [offer.makerItem];
    const req = computeItemsGoldRequirement(makerList);
    if (req.blocked.length > 0) {
      offer.buyerLocked = false;
      pushOfferChat(offer, `⛔ Admin disabled trading for: ${req.blocked.join(', ')}.`);
      emitOfferSync(offer);
      broadcastMarketSector(offer.sectorId);
      return { error: 'Category/Item blocked by Admin rules.' };
    }

    const offerVal = computePlayerOfferValue(offer.buyerItems, offer.buyerGold, offer.buyerBlue);
    const botOutExtraGold = offer.makerGold + offer.makerBlue * cfg.blueToGoldRate;
    const baseNeeded = Math.max(1, req.minRequired + botOutExtraGold);
    const totalNeeded = req.hasHighTier ? Math.max(baseNeeded, Math.round((req.baseTotal + botOutExtraGold) * 1.05)) : baseNeeded;

    if (offerVal.blockedItems.length > 0) {
      offer.buyerLocked = false;
      pushOfferChat(offer, `⛔ I cannot accept blocked items (${offerVal.blockedItems.join(', ')}). Offer Gold or allowed items!`);
      broadcastMarketSector(offer.sectorId);
      logBot('market-bot', cfg.botUsername, 'marketplace', 'in_offer', 'rejected blocked item', MARKET_SECTOR_DISPLAY[offer.sectorId], `Rejected ${offerVal.blockedItems.join(', ')} from ${offer.buyerUsername}`);
      return { error: 'Player offered blocked items.' };
    }

    if (offerVal.totalGoldValue < totalNeeded) {
      offer.buyerLocked = false;
      pushOfferChat(
        offer,
        `💬 Need at least ${totalNeeded}🪙 value for this deal (yours: ${offerVal.totalGoldValue}🪙). Please add coins/items and lock!`,
      );
      broadcastMarketSector(offer.sectorId);
      logBot('market-bot', cfg.botUsername, 'marketplace', 'in_offer', 'unlocked offer', MARKET_SECTOR_DISPLAY[offer.sectorId], `Requested >=${totalNeeded}g from ${offer.buyerUsername} (offered ${offerVal.totalGoldValue}g)`);
      return { error: 'Offer below minimum price threshold.' };
    }

    const result = store.executeAtomicTrade(
      {
        username: offer.makerUsername,
        items: makerList,
        gold: offer.makerGold,
        blue: offer.makerBlue,
        locked: true,
        accepted: true,
      },
      {
        username: offer.buyerUsername,
        items: offer.buyerItems,
        gold: offer.buyerGold,
        blue: offer.buyerBlue,
        locked: true,
        accepted: true,
      },
      'marketplace',
      offer.sectorId,
    );

    if ('error' in result && result.error) {
      offer.buyerLocked = false;
      pushOfferChat(offer, `⚠️ Trade could not complete: ${result.error}`);
      broadcastMarketSector(offer.sectorId);
      return { error: result.error };
    }

    marketOffers.delete(offer.offerId);
    if (result.userA) {
      pushUpdatedUserToSockets(result.userA.username, result.userA);
      syncUserIntoLiveWorld(result.userA.username);
    }
    if (result.userB) {
      pushUpdatedUserToSockets(result.userB.username, result.userB);
      syncUserIntoLiveWorld(result.userB.username);
    }

    io.to(offer.buyerSocketId).emit('market:offer_completed', {
      offerId: offer.offerId,
      withUsername: offer.makerUsername,
      itemName: offer.makerItem.name,
    });
    io.to(`spectate:${offer.offerId}`).emit('market:offer_completed', {
      offerId: offer.offerId,
      withUsername: `${offer.makerUsername} ↔ ${offer.buyerUsername}`,
      itemName: offer.makerItem.name,
    });
    broadcastMarketSector(offer.sectorId);
    logBot(
      'market-bot',
      cfg.botUsername,
      'marketplace',
      'online',
      'completed trade',
      MARKET_SECTOR_DISPLAY[offer.sectorId],
      `Sold ${makerList.map(i => i.name).join(', ')} to ${offer.buyerUsername} for ${offer.buyerGold}g ${offer.buyerBlue}b + ${offer.buyerItems.length} item(s)`,
    );
    return { ok: true };
  }

  function makeMarketBotJoinOffer(offerId: string, manual = false): { ok?: boolean; error?: string } {
    const cfg = store.getBotsConfig().market;
    if (!cfg.enabled && !manual) return { error: 'Market Bot is disabled.' };
    const offer = marketOffers.get(offerId);
    if (!offer) return { error: 'Offer not found.' };
    if (isBotSocketId(offer.makerSocketId) || offer.makerUsername.toLowerCase() === cfg.botUsername.toLowerCase()) {
      return { error: 'Market Bot already owns this offer.' };
    }
    if (offer.buyerSocketId && !isBotSocketId(offer.buyerSocketId)) {
      return { error: `${offer.buyerUsername} is already inside this offer.` };
    }
    const existing = findActiveMarketBotOffer();
    if (existing && existing.offerId !== offerId) {
      return { error: `Market Bot is busy in offer ${existing.offerId}.` };
    }

    const botUser = store.ensureBotAccount(cfg.botUsername, cfg.skin, 8000, 120);
    const sid = marketBotSocketId(offer.sectorId);
    if (!marketTraders.has(sid)) syncMarketBotPresence();

    const makerList = offer.makerItems && offer.makerItems.length > 0 ? offer.makerItems : [offer.makerItem];
    const req = computeItemsGoldRequirement(makerList);
    if (req.blocked.length > 0) {
      if (manual) {
        return { error: `Blocked by Admin category/item rules: ${req.blocked.join(', ')}` };
      }
      return { error: 'Blocked category/item' };
    }

    const midGold = Math.round((req.minRequired + req.maxExpected) / 2);
    const botGoldAvail = store.userByUsername(botUser.username)?.gold ?? 0;
    const bidGold = Math.max(0, Math.min(botGoldAvail, midGold, req.maxExpected));

    offer.buyerSocketId = sid;
    offer.buyerUsername = botUser.username;
    offer.buyerSkin = botUser.skin;
    offer.buyerItems = [];
    offer.buyerGold = bidGold;
    offer.buyerBlue = 0;
    offer.buyerLocked = bidGold > 0;
    offer.chat.push({
      id: crypto.randomBytes(5).toString('hex'),
      username: 'SYSTEM',
      text: `🤝 ${botUser.username} entered the offer.`,
      isSystem: true,
      ts: Date.now(),
    });
    if (bidGold > 0) {
      offer.chat.push({
        id: crypto.randomBytes(5).toString('hex'),
        username: botUser.username,
        text: `${cfg.greetingText} Offering ${bidGold}🪙 for ${makerList.map(i => i.name).join(', ')}!`,
        ts: Date.now(),
      });
    } else {
      offer.chat.push({
        id: crypto.randomBytes(5).toString('hex'),
        username: botUser.username,
        text: `⚠️ My Gold wallet is currently 0🪙 — ask Admin to top up my coins!`,
        ts: Date.now(),
      });
    }
    if (offer.chat.length > 50) offer.chat.splice(0, offer.chat.length - 50);

    emitOfferSync(offer);
    broadcastMarketSector(offer.sectorId);
    logBot(
      'market-bot',
      botUser.username,
      'marketplace',
      'in_offer',
      'joined offer',
      MARKET_SECTOR_DISPLAY[offer.sectorId],
      `Entered ${offer.makerUsername}'s offer (${makerList.map(i => i.name).join(', ')}) and proposed ${bidGold}g`,
    );
    return { ok: true };
  }

  function postMarketBotOffer(params?: {
    sectorId?: MarketplaceSectorId;
    kind?: string;
    id?: string;
    gold?: number;
    blue?: number;
    note?: string;
  }): { ok?: boolean; offerId?: string; error?: string } {
    const cfg = store.getBotsConfig().market;
    const existing = findActiveMarketBotOffer();
    if (existing) {
      return { error: `Market Bot already has an active offer (${existing.offerId}).` };
    }
    const botUser = store.ensureBotAccount(cfg.botUsername, cfg.skin, 8000, 120);
    ensureBotStarterStock(botUser.username, 3);
    const sectorId: MarketplaceSectorId =
      params?.sectorId && MARKET_SECTORS.includes(params.sectorId)
        ? params.sectorId
        : cfg.sectors[0] || 'sector-a';

    if (!marketTraders.has(marketBotSocketId(sectorId))) {
      if (!cfg.sectors.includes(sectorId)) cfg.sectors.push(sectorId);
      syncMarketBotPresence();
    }

    const inv = store.getBotInventorySummary(botUser.username);
    let chosen: TradeItemRef | undefined;

    if (params?.kind && params?.id) {
      chosen = inv.tradeable.find(x => x.kind === params.kind && x.id === params.id);
      if (!chosen) {
        return { error: `Bot does not have a tradeable copy of ${params.kind}:${params.id} (remember last skin cannot be traded).` };
      }
    } else {
      const allowedPool = inv.tradeable.filter(x => isItemAllowedForBot(x.kind, x.id).allowed);
      if (allowedPool.length > 0) {
        chosen = allowedPool[Math.floor(Math.random() * allowedPool.length)];
      }
    }

    if (!chosen) {
      return { error: 'Bot has no allowed tradeable items in inventory. Grant an item first.' };
    }
    const ruleCheck = isItemAllowedForBot(chosen.kind, chosen.id);
    if (!ruleCheck.allowed) {
      return { error: ruleCheck.reason || 'Item/category disabled for bot.' };
    }

    const check = store.validateUserItemForOffer(botUser.username, [chosen], params?.gold || 0, params?.blue || 0);
    if ('error' in check && check.error) {
      return { error: check.error };
    }

    const req = computeItemsGoldRequirement([chosen]);
    const note =
      String(params?.note || '').trim().slice(0, 72) ||
      `Fair price: ${req.minRequired}–${req.maxExpected} Gold or items`;

    const offerId = `off_${crypto.randomBytes(5).toString('hex')}`;
    const offer: ServerMarketOfferLike = {
      offerId,
      sectorId,
      category: deriveOfferCategory(chosen, check.gold || 0, check.blue || 0),
      note,
      makerSocketId: marketBotSocketId(sectorId),
      makerUsername: botUser.username,
      makerSkin: botUser.skin,
      makerRank: 'player',
      makerItem: chosen,
      makerItems: [chosen],
      makerGold: check.gold || 0,
      makerBlue: check.blue || 0,
      buyerSocketId: null,
      buyerUsername: null,
      buyerSkin: null,
      buyerItems: [],
      buyerGold: 0,
      buyerBlue: 0,
      buyerLocked: false,
      chat: [
        {
          id: crypto.randomBytes(5).toString('hex'),
          username: 'SYSTEM',
          text: `${botUser.username} posted "${chosen.name}" for trade.`,
          isSystem: true,
          ts: Date.now(),
        },
        {
          id: crypto.randomBytes(5).toString('hex'),
          username: botUser.username,
          text: `${cfg.greetingText} Looking for ${req.minRequired}🪙+ value.`,
          ts: Date.now(),
        },
      ],
      createdAt: Date.now(),
    };

    marketOffers.set(offerId, offer);
    broadcastMarketSector(sectorId);
    logBot(
      'market-bot',
      botUser.username,
      'marketplace',
      'in_offer',
      'created offer',
      MARKET_SECTOR_DISPLAY[sectorId],
      `Listed "${chosen.name}" (min ${req.minRequired}g / max ${req.maxExpected}g)`,
    );
    return { ok: true, offerId };
  }

  function leaveOrCancelMarketBotOffer(offerId?: string): { ok?: boolean; error?: string } {
    const offer = offerId ? marketOffers.get(offerId) : findActiveMarketBotOffer();
    if (!offer) return { error: 'No active bot offer found.' };
    const cfg = store.getBotsConfig().market;

    if (isBotSocketId(offer.makerSocketId)) {
      if (offer.buyerSocketId) {
        io.to(offer.buyerSocketId).emit('market:offer_kicked', {
          offerId: offer.offerId,
          reason: `${cfg.botUsername} closed the offer.`,
        });
      }
      io.to(`spectate:${offer.offerId}`).emit('market:offer_kicked', {
        offerId: offer.offerId,
        reason: 'Offer cancelled.',
      });
      marketOffers.delete(offer.offerId);
      broadcastMarketSector(offer.sectorId);
      logBot('market-bot', cfg.botUsername, 'marketplace', 'online', 'cancelled offer', MARKET_SECTOR_DISPLAY[offer.sectorId], `Closed offer ${offer.offerId}`);
      return { ok: true };
    }

    if (isBotSocketId(offer.buyerSocketId)) {
      offer.buyerSocketId = null;
      offer.buyerUsername = null;
      offer.buyerSkin = null;
      offer.buyerItems = [];
      offer.buyerGold = 0;
      offer.buyerBlue = 0;
      offer.buyerLocked = false;
      pushOfferChat(offer, `🚪 ${cfg.botUsername} left the offer.`, true);
      broadcastMarketSector(offer.sectorId);
      logBot('market-bot', cfg.botUsername, 'marketplace', 'online', 'left offer', MARKET_SECTOR_DISPLAY[offer.sectorId], `Left ${offer.makerUsername}'s offer`);
      return { ok: true };
    }
    return { error: 'Bot is not participating in that offer.' };
  }

  // ---------- SMART BOT FLEET ENGINE (10+ HUMAN-LIKE ROAMING BOTS) ----------
  function pushSmartOfferChat(offer: ServerMarketOfferLike, botName: string, text: string, isSystem = false) {
    const msg: OfferChatMessage = {
      id: crypto.randomBytes(5).toString('hex'),
      username: isSystem ? 'SYSTEM' : botName,
      text: text.slice(0, 180),
      isSystem,
      ts: Date.now(),
    };
    offer.chat.push(msg);
    if (offer.chat.length > 50) offer.chat.shift();
    emitOfferSync(offer);
    if (!isSystem) {
      store.recordChatLog?.({
        room: `offer:${offer.sectorId}`,
        username: botName,
        rank: 'player',
        text: msg.text,
      });
    }
  }

  function pushSmartSectorChat(bot: SmartBotConfig, sectorId: MarketplaceSectorId, text: string) {
    const msg: MarketplaceChatMessage = {
      id: crypto.randomBytes(6).toString('hex'),
      username: bot.username,
      rank: 'player',
      text: text.slice(0, 160),
      ts: Date.now(),
    };
    const arr = marketChatHistory.get(sectorId) || [];
    arr.push(msg);
    if (arr.length > 60) arr.shift();
    marketChatHistory.set(sectorId, arr);
    io.to(`market:${sectorId}`).emit('market:chat', msg);
    store.recordChatLog?.({
      room: `market:${sectorId}`,
      username: bot.username,
      rank: 'player',
      text: msg.text,
    });
    logBot(bot.id, bot.username, 'marketplace', 'online', 'chat message', MARKET_SECTOR_DISPLAY[sectorId], `"${msg.text}"`);
  }

  function removeSmartBotPresence(botId: string) {
    const sid = smartBotSocketId(botId);
    const touchedMarket = new Set<MarketplaceSectorId>();
    const touchedPlaza = new Set<MiniGameKind>();

    const mt = marketTraders.get(sid);
    if (mt) {
      marketTraders.delete(sid);
      touchedMarket.add(mt.sectorId);
    }
    const mp = miniGamePlazaPlayers.get(sid);
    if (mp) {
      miniGamePlazaPlayers.delete(sid);
      touchedPlaza.add(mp.gameKind);
    }
    smartBotRuntimeLoc.delete(botId);

    for (const [offerId, offer] of marketOffers.entries()) {
      if (offer.makerSocketId === sid) {
        if (offer.buyerSocketId && !isBotSocketId(offer.buyerSocketId)) {
          io.to(offer.buyerSocketId).emit('market:offer_kicked', { offerId, reason: `${offer.makerUsername} went offline.` });
        }
        marketOffers.delete(offerId);
        touchedMarket.add(offer.sectorId);
      } else if (offer.buyerSocketId === sid) {
        offer.buyerSocketId = null;
        offer.buyerUsername = null;
        offer.buyerSkin = null;
        offer.buyerItems = [];
        offer.buyerGold = 0;
        offer.buyerBlue = 0;
        offer.buyerLocked = false;
        emitOfferSync(offer);
        touchedMarket.add(offer.sectorId);
      }
    }

    for (const s of touchedMarket) broadcastMarketSector(s);
    for (const k of touchedPlaza) broadcastMiniGamePlaza(k);
    if (touchedMarket.size > 0 || touchedPlaza.size > 0) broadcastRoomCounts();
  }

  function moveSmartBotTo(bot: SmartBotConfig, dest: SmartBotConfig['currentSector'], persist = true): { ok?: boolean; error?: string } {
    const sid = smartBotSocketId(bot.id);
    const prevLoc = smartBotRuntimeLoc.get(bot.id) || bot.currentSector;
    if (prevLoc === dest && (marketTraders.has(sid) || miniGamePlazaPlayers.has(sid) || dest === 'offline')) {
      return { ok: true };
    }

    // Remove from old location
    const touchedMarket = new Set<MarketplaceSectorId>();
    const touchedPlaza = new Set<MiniGameKind>();
    const oldMt = marketTraders.get(sid);
    if (oldMt) {
      marketTraders.delete(sid);
      touchedMarket.add(oldMt.sectorId);
    }
    // Close any open offer made by this bot in the old sector & vacate any buyer seat it held
    for (const [offerId, offer] of [...marketOffers.entries()]) {
      if (offer.sectorId === dest) continue;
      if (offer.makerSocketId === sid) {
        if (offer.buyerSocketId && !isBotSocketId(offer.buyerSocketId)) {
          io.to(offer.buyerSocketId).emit('market:offer_kicked', {
            offerId,
            reason: `${offer.makerUsername} left the sector.`,
          });
        }
        marketOffers.delete(offerId);
        touchedMarket.add(offer.sectorId);
      } else if (offer.buyerSocketId === sid) {
        offer.buyerSocketId = null;
        offer.buyerUsername = null;
        offer.buyerSkin = null;
        offer.buyerItems = [];
        offer.buyerGold = 0;
        offer.buyerBlue = 0;
        offer.buyerLocked = false;
        emitOfferSync(offer);
        touchedMarket.add(offer.sectorId);
      }
    }
    const oldMp = miniGamePlazaPlayers.get(sid);
    if (oldMp) {
      miniGamePlazaPlayers.delete(sid);
      touchedPlaza.add(oldMp.gameKind);
    }

    smartBotRuntimeLoc.set(bot.id, dest);
    if (persist && store.upsertSmartBot) {
      store.upsertSmartBot({ ...bot, currentSector: dest });
    }

    if (dest !== 'offline' && bot.enabled && store.getBotsConfig().smartFleetEnabled !== false) {
      const botUser = store.ensureBotAccount(bot.username, bot.skin, 4200, 90);
      ensureBotStarterStock(botUser.username, 3);
      const fresh = store.userByUsername(botUser.username);
      const plazaKind = smartSectorToPlazaKind(dest);
      if (plazaKind) {
        miniGamePlazaPlayers.set(sid, {
          socketId: sid,
          playerId: fresh?.playerId ?? botUser.playerId,
          username: botUser.username,
          rank: 'player',
          skin: fresh?.skin || bot.skin,
          equipped: fresh?.equipped || botUser.equipped,
          dog: fresh?.dog?.equipped || 'none',
          gameKind: plazaKind,
          x: 160 + Math.round(Math.random() * 580),
          y: 0,
          vy: 0,
          dir: Math.random() < 0.5 ? 1 : -1,
          jumping: false,
          flying: false,
        });
        touchedPlaza.add(plazaKind);
      } else {
        const secId = (MARKET_SECTORS.includes(dest as MarketplaceSectorId) ? dest : 'sector-a') as MarketplaceSectorId;
        marketTraders.set(sid, {
          socketId: sid,
          playerId: fresh?.playerId ?? botUser.playerId,
          username: botUser.username,
          skin: fresh?.skin || bot.skin,
          equipped: fresh?.equipped || botUser.equipped,
          dog: fresh?.dog?.equipped || 'none',
          rank: 'player',
          level: fresh?.level || 4,
          sectorId: secId,
          hideInventory: false,
        });
        touchedMarket.add(secId);
      }
      logBot(
        bot.id,
        bot.username,
        'marketplace',
        dest === bot.homeSector ? 'online' : 'roaming',
        'moved room',
        smartSectorLabel(dest, MARKET_SECTOR_DISPLAY, MINIGAME_DISPLAY),
        `Moved from ${smartSectorLabel(prevLoc, MARKET_SECTOR_DISPLAY, MINIGAME_DISPLAY)} → ${smartSectorLabel(dest, MARKET_SECTOR_DISPLAY, MINIGAME_DISPLAY)}`,
      );
    }

    for (const s of touchedMarket) broadcastMarketSector(s);
    for (const k of touchedPlaza) broadcastMiniGamePlaza(k);
    if (touchedMarket.size > 0 || touchedPlaza.size > 0) broadcastRoomCounts();
    return { ok: true };
  }

  function syncSmartBotsPresence() {
    const cfg = store.getBotsConfig();
    const fleetEnabled = cfg.smartFleetEnabled !== false;
    const list = getSmartBotsList();
    const activeIds = new Set(list.map(b => b.id));
    const touchedMarket = new Set<MarketplaceSectorId>();
    const touchedPlaza = new Set<MiniGameKind>();

    // Cleanup deleted smart bots & any of their offers
    for (const [sid, mt] of marketTraders.entries()) {
      if (sid.startsWith('bot:smart:') && !activeIds.has(sid.slice('bot:smart:'.length))) {
        marketTraders.delete(sid);
        touchedMarket.add(mt.sectorId);
      }
    }
    for (const [offerId, offer] of [...marketOffers.entries()]) {
      if (offer.makerSocketId.startsWith('bot:smart:') && !activeIds.has(offer.makerSocketId.slice('bot:smart:'.length))) {
        marketOffers.delete(offerId);
        touchedMarket.add(offer.sectorId);
      }
    }
    for (const [sid, mp] of miniGamePlazaPlayers.entries()) {
      if (sid.startsWith('bot:smart:') && !activeIds.has(sid.slice('bot:smart:'.length))) {
        miniGamePlazaPlayers.delete(sid);
        touchedPlaza.add(mp.gameKind);
      }
    }

    for (const bot of list) {
      const sid = smartBotSocketId(bot.id);
      if (!fleetEnabled || !bot.enabled || bot.currentSector === 'offline') {
        if (marketTraders.has(sid) || miniGamePlazaPlayers.has(sid)) {
          removeSmartBotPresence(bot.id);
        }
        continue;
      }

      const targetLoc = smartBotRuntimeLoc.get(bot.id) || bot.currentSector || bot.homeSector || 'sector-a';
      smartBotRuntimeLoc.set(bot.id, targetLoc);
      const botUser = store.ensureBotAccount(bot.username, bot.skin, 4200, 90);
      ensureBotStarterStock(botUser.username, 3);
      const fresh = store.userByUsername(botUser.username);
      const plazaKind = smartSectorToPlazaKind(targetLoc);

      if (plazaKind) {
        const oldMt = marketTraders.get(sid);
        if (oldMt) {
          marketTraders.delete(sid);
          touchedMarket.add(oldMt.sectorId);
        }
        // Moving to a mini-game plaza — close any lingering market offer owned by this bot
        for (const [offerId, offer] of [...marketOffers.entries()]) {
          if (offer.makerSocketId === sid) {
            if (offer.buyerSocketId && !isBotSocketId(offer.buyerSocketId)) {
              io.to(offer.buyerSocketId).emit('market:offer_kicked', {
                offerId,
                reason: `${offer.makerUsername} left the marketplace.`,
              });
            }
            marketOffers.delete(offerId);
            touchedMarket.add(offer.sectorId);
          } else if (offer.buyerSocketId === sid) {
            offer.buyerSocketId = null;
            offer.buyerUsername = null;
            offer.buyerSkin = null;
            offer.buyerItems = [];
            offer.buyerGold = 0;
            offer.buyerBlue = 0;
            offer.buyerLocked = false;
            emitOfferSync(offer);
            touchedMarket.add(offer.sectorId);
          }
        }
        const curMp = miniGamePlazaPlayers.get(sid);
        if (!curMp || curMp.gameKind !== plazaKind || curMp.username !== botUser.username || curMp.skin !== (fresh?.skin || bot.skin)) {
          if (curMp && curMp.gameKind !== plazaKind) touchedPlaza.add(curMp.gameKind);
          miniGamePlazaPlayers.set(sid, {
            socketId: sid,
            playerId: fresh?.playerId ?? botUser.playerId,
            username: botUser.username,
            rank: 'player',
            skin: fresh?.skin || bot.skin,
            equipped: fresh?.equipped || botUser.equipped,
            dog: fresh?.dog?.equipped || 'none',
            gameKind: plazaKind,
            x: curMp?.x ?? (180 + Math.round(Math.random() * 540)),
            y: 0,
            vy: 0,
            dir: curMp?.dir ?? 1,
            jumping: false,
            flying: false,
          });
          touchedPlaza.add(plazaKind);
        }
      } else {
        const secId = (MARKET_SECTORS.includes(targetLoc as MarketplaceSectorId) ? targetLoc : 'sector-a') as MarketplaceSectorId;
        const oldMp = miniGamePlazaPlayers.get(sid);
        if (oldMp) {
          miniGamePlazaPlayers.delete(sid);
          touchedPlaza.add(oldMp.gameKind);
        }
        const curMt = marketTraders.get(sid);
        if (!curMt || curMt.sectorId !== secId || curMt.username !== botUser.username || curMt.skin !== (fresh?.skin || bot.skin)) {
          if (curMt && curMt.sectorId !== secId) touchedMarket.add(curMt.sectorId);
          marketTraders.set(sid, {
            socketId: sid,
            playerId: fresh?.playerId ?? botUser.playerId,
            username: botUser.username,
            skin: fresh?.skin || bot.skin,
            equipped: fresh?.equipped || botUser.equipped,
            dog: fresh?.dog?.equipped || 'none',
            rank: 'player',
            level: fresh?.level || 4,
            sectorId: secId,
            hideInventory: false,
          });
          touchedMarket.add(secId);
        }
      }
    }

    for (const s of touchedMarket) broadcastMarketSector(s);
    for (const k of touchedPlaza) broadcastMiniGamePlaza(k);
    if (touchedMarket.size > 0 || touchedPlaza.size > 0) broadcastRoomCounts();
  }

  function executeSmartBotAccept(offer: ServerMarketOfferLike, bot: SmartBotConfig): { ok?: boolean; error?: string } {
    const cfg = store.getBotsConfig().market;
    if (!offer.buyerSocketId || !offer.buyerUsername || !offer.buyerLocked) {
      return { error: 'Buyer must lock their offer first.' };
    }
    const makerList = offer.makerItems && offer.makerItems.length > 0 ? offer.makerItems : [offer.makerItem];
    const req = computeItemsGoldRequirement(makerList);
    if (req.blocked.length > 0) {
      offer.buyerLocked = false;
      pushSmartOfferChat(offer, bot.username, `⛔ Sorry, Admin paused trading for: ${req.blocked.join(', ')}.`);
      broadcastMarketSector(offer.sectorId);
      return { error: 'Blocked by Admin rules.' };
    }

    const offerVal = computePlayerOfferValue(offer.buyerItems, offer.buyerGold, offer.buyerBlue);
    const botOutExtraGold = offer.makerGold + offer.makerBlue * cfg.blueToGoldRate;
    const personalityFactor =
      bot.personality === 'haggler'
        ? 1.12
        : bot.personality === 'collector'
          ? 1.02
          : bot.personality === 'friendly'
            ? 0.98
            : 1.04;
    const rawNeeded = Math.round((req.minRequired + botOutExtraGold) * personalityFactor);
    const hardFloor = req.hasHighTier ? Math.round((req.baseTotal + botOutExtraGold) * 1.05) : 1;
    const totalNeeded = Math.max(1, rawNeeded, hardFloor);

    if (offerVal.blockedItems.length > 0) {
      offer.buyerLocked = false;
      pushSmartOfferChat(offer, bot.username, `Can't take blocked items (${offerVal.blockedItems.join(', ')}), try gold or another item!`);
      broadcastMarketSector(offer.sectorId);
      return { error: 'Blocked items.' };
    }

    if (offerVal.totalGoldValue < totalNeeded) {
      offer.buyerLocked = false;
      const line =
        bot.personality === 'haggler'
          ? `Close, but I need around ${totalNeeded}🪙 value (yours is ${offerVal.totalGoldValue}🪙). Toss a bit more in!`
          : `Hey! Looking for at least ${totalNeeded}🪙 value (currently ${offerVal.totalGoldValue}🪙). Add a little more & lock!`;
      pushSmartOfferChat(offer, bot.username, line);
      broadcastMarketSector(offer.sectorId);
      return { error: 'Below min price.' };
    }

    const result = store.executeAtomicTrade(
      {
        username: offer.makerUsername,
        items: makerList,
        gold: offer.makerGold,
        blue: offer.makerBlue,
        locked: true,
        accepted: true,
      },
      {
        username: offer.buyerUsername,
        items: offer.buyerItems,
        gold: offer.buyerGold,
        blue: offer.buyerBlue,
        locked: true,
        accepted: true,
      },
      'marketplace',
      offer.sectorId,
    );

    if ('error' in result && result.error) {
      offer.buyerLocked = false;
      pushSmartOfferChat(offer, bot.username, `Oops, trade failed: ${result.error}`);
      broadcastMarketSector(offer.sectorId);
      return { error: result.error };
    }

    marketOffers.delete(offer.offerId);
    if (result.userA) {
      pushUpdatedUserToSockets(result.userA.username, result.userA);
      syncUserIntoLiveWorld(result.userA.username);
    }
    if (result.userB) {
      pushUpdatedUserToSockets(result.userB.username, result.userB);
      syncUserIntoLiveWorld(result.userB.username);
    }
    if (!isBotSocketId(offer.buyerSocketId)) {
      io.to(offer.buyerSocketId).emit('market:offer_completed', {
        offerId: offer.offerId,
        withUsername: offer.makerUsername,
        itemName: offer.makerItem.name,
      });
    }
    io.to(`spectate:${offer.offerId}`).emit('market:offer_completed', {
      offerId: offer.offerId,
      withUsername: `${offer.makerUsername} ↔ ${offer.buyerUsername}`,
      itemName: offer.makerItem.name,
    });
    broadcastMarketSector(offer.sectorId);
    logBot(
      bot.id,
      bot.username,
      'marketplace',
      'online',
      'completed trade',
      MARKET_SECTOR_DISPLAY[offer.sectorId],
      `Traded ${makerList.map(i => i.name).join(', ')} with ${offer.buyerUsername}`,
    );
    return { ok: true };
  }

  function postSmartBotOffer(
    bot: SmartBotConfig,
    opts?: { sectorId?: MarketplaceSectorId; note?: string; manual?: boolean },
  ): { ok?: boolean; offerId?: string; error?: string } {
    if (!bot.enabled && !opts?.manual) return { error: `${bot.username} is disabled.` };
    if (findActiveSmartBotOffer(bot)) return { error: `${bot.username} already has an active offer.` };

    const loc = smartBotRuntimeLoc.get(bot.id) || bot.currentSector;
    const targetSector: MarketplaceSectorId =
      opts?.sectorId && MARKET_SECTORS.includes(opts.sectorId)
        ? opts.sectorId
        : MARKET_SECTORS.includes(loc as MarketplaceSectorId)
          ? (loc as MarketplaceSectorId)
          : bot.homeSector || 'sector-a';

    if (loc !== targetSector) moveSmartBotTo(bot, targetSector, false);

    const botUser = store.ensureBotAccount(bot.username, bot.skin, 4200, 90);
    ensureBotStarterStock(botUser.username, 3);
    const inv = store.getBotInventorySummary(botUser.username);
    const allowedPool = inv.tradeable.filter(x => isItemAllowedForBot(x.kind, x.id).allowed);
    if (allowedPool.length === 0) return { error: `${bot.username} has no tradeable items.` };

    const chosen = pickRandom(allowedPool);
    const preReq = computeItemsGoldRequirement([chosen]);
    const offerGold = !preReq.hasHighTier && Math.random() < 0.16 && (store.userByUsername(botUser.username)?.gold ?? 0) > 400 ? 100 : 0;
    const check = store.validateUserItemForOffer(botUser.username, [chosen], offerGold, 0);
    if ('error' in check && check.error) return { error: check.error };

    const req = computeItemsGoldRequirement([chosen]);
    const askMin = Math.round((req.minRequired + (check.gold || 0)) * (req.hasHighTier ? 1.05 : 1.02));
    const askMax = Math.max(askMin + 20, Math.round((req.maxExpected + (check.gold || 0)) * 1.05));
    const note =
      String(opts?.note || '').trim().slice(0, 72) ||
      pickRandom([
        `LF ~${askMin}-${askMax}g or fair swaps`,
        `Open to serious offers! (${chosen.name})`,
        `Clean deal ~${askMin}g+`,
        bot.greetingText || 'Come offer!',
      ]);

    const offerId = `off_${crypto.randomBytes(5).toString('hex')}`;
    const sid = smartBotSocketId(bot.id);
    const offer: ServerMarketOfferLike = {
      offerId,
      sectorId: targetSector,
      category: deriveOfferCategory(chosen, check.gold || 0, check.blue || 0),
      note,
      makerSocketId: sid,
      makerUsername: botUser.username,
      makerSkin: botUser.skin,
      makerRank: 'player',
      makerItem: chosen,
      makerItems: [chosen],
      makerGold: check.gold || 0,
      makerBlue: check.blue || 0,
      buyerSocketId: null,
      buyerUsername: null,
      buyerSkin: null,
      buyerItems: [],
      buyerGold: 0,
      buyerBlue: 0,
      buyerLocked: false,
      chat: [
        {
          id: crypto.randomBytes(5).toString('hex'),
          username: 'SYSTEM',
          text: `${botUser.username} posted "${chosen.name}" for trade.`,
          isSystem: true,
          ts: Date.now(),
        },
        {
          id: crypto.randomBytes(5).toString('hex'),
          username: botUser.username,
          text: bot.greetingText || `Trading ${chosen.name}, looking for ~${req.minRequired}🪙+!`,
          ts: Date.now(),
        },
      ],
      createdAt: Date.now(),
    };
    marketOffers.set(offerId, offer);
    broadcastMarketSector(targetSector);
    logBot(bot.id, bot.username, 'marketplace', 'in_offer', 'created offer', MARKET_SECTOR_DISPLAY[targetSector], `Listed "${chosen.name}" (${offer.category})`);
    if (bot.canChat) {
      const shout = pickRandom([
        `📢 Trading [${chosen.name}] for ~${req.minRequired}g or cool swaps! Check my offer!`,
        `Selling [${chosen.name}] (~${req.minRequired}–${req.maxExpected}g) — open to fair trades!`,
        `Just listed [${chosen.name}]! Jump in if you wanna offer!`,
      ]);
      pushSmartSectorChat(bot, targetSector, shout);
    }
    return { ok: true, offerId };
  }

  function getTableBotRole(table: ServerMiniGameTableLike): 'heads' | 'tails' | null {
    const dedicatedSid = miniGameBotSocketId(table.gameKind);
    if (table.heads.socketId === dedicatedSid || table.heads.socketId?.startsWith('bot:smart:')) return 'heads';
    if (table.tails.socketId === dedicatedSid || table.tails.socketId?.startsWith('bot:smart:')) return 'tails';
    return null;
  }

  function findSmartBotTable(bot: SmartBotConfig): { table: ServerMiniGameTableLike; role: 'heads' | 'tails' } | null {
    const sid = smartBotSocketId(bot.id);
    for (const table of miniGameTables.values()) {
      if (table.heads.socketId === sid) return { table, role: 'heads' };
      if (table.tails.socketId === sid) return { table, role: 'tails' };
    }
    return null;
  }

  function simulateSmartBotSingleplayerRun(bot: SmartBotConfig, manual = false): { ok?: boolean; error?: string; distance?: number; isNewBest?: boolean } {
    if (!bot.enabled && !manual) return { error: `${bot.username} is offline.` };
    store.ensureBotAccount(bot.username, bot.skin, 4200, 90);
    const distance = Math.floor(320 + Math.random() * 2780);
    const goldEarned = Math.max(18, Math.round(distance / (14 + Math.random() * 6)));
    const blueEarned = Math.random() < 0.28 ? Math.floor(1 + Math.random() * 3) : 0;
    const xpEarned = Math.max(25, Math.round(distance / (18 + Math.random() * 8)));
    const res = store.recordBotSingleplayerRun?.(bot.username, distance, goldEarned, blueEarned, xpEarned);
    if (!res) return { error: 'Could not record singleplayer run.' };

    const detail = `Ran ${distance}m (+${goldEarned}g${blueEarned > 0 ? `, +${blueEarned} TC` : ''}, +${xpEarned} XP)${res.isNewBest ? ' · NEW BEST!' : ''}${res.leveledUp ? ` · LV.${res.level}!` : ''}`;
    logBot(bot.id, bot.username, 'marketplace', 'online', 'singleplayer run', 'Singleplayer', detail);

    if (res.isNewBest && bot.canChat) {
      const loc = smartBotRuntimeLoc.get(bot.id) || bot.currentSector;
      if (MARKET_SECTORS.includes(loc as MarketplaceSectorId)) {
        pushSmartSectorChat(bot, loc as MarketplaceSectorId, `Just hit a new personal best of ${distance}m in Singleplayer! 🔥`);
      }
    }
    return { ok: true, distance, isNewBest: res.isNewBest };
  }

  function openSmartBotMiniGameTable(bot: SmartBotConfig, kind: MiniGameKind): { ok?: boolean; tableId?: string; error?: string } {
    const existing = findSmartBotTable(bot);
    if (existing) {
      if (existing.table.gameKind === kind && existing.table.status === 'open') {
        return { ok: true, tableId: existing.table.tableId };
      }
      if (existing.table.status === 'playing') {
        return { error: `${bot.username} is already playing ${MINIGAME_DISPLAY[existing.table.gameKind]}.` };
      }
      // Leave old open table
      if (existing.table.heads.socketId === smartBotSocketId(bot.id)) existing.table.heads = createEmptyMiniGameSide();
      else existing.table.tails = createEmptyMiniGameSide();
      if (!existing.table.heads.socketId && !existing.table.tails.socketId) {
        miniGameTables.delete(existing.table.tableId);
      } else {
        syncMiniGameTable(existing.table.tableId);
      }
      broadcastMiniGameTables(existing.table.gameKind);
    }

    const plazaDest = `plaza-${kind}` as SmartBotConfig['currentSector'];
    if (plazaDest === 'plaza-coinflip' || plazaDest === 'plaza-rps' || plazaDest === 'plaza-tictactoe') {
      moveSmartBotTo(bot, plazaDest, false);
    }

    const botPub = store.ensureBotAccount(bot.username, bot.skin, 4200, 90);
    ensureBotStarterStock(botPub.username, 2);
    const sid = smartBotSocketId(bot.id);
    removeSmartBotFromAllTables(bot);
    const tableId = `mg_${crypto.randomBytes(4).toString('hex')}`;
    const table: ServerMiniGameTableLike = {
      tableId,
      gameKind: kind,
      title: `${botPub.username}'s Table`,
      hostUsername: botPub.username,
      hasPassword: false,
      status: 'open',
      heads: {
        socketId: sid,
        playerId: botPub.playerId,
        username: botPub.username,
        skin: botPub.skin,
        equipped: botPub.equipped,
        dog: botPub.dog?.equipped || 'none',
        items: [],
        gold: 0,
        blue: 0,
        accepted: false,
      },
      tails: createEmptyMiniGameSide(),
      flipping: false,
      flipStartedAt: null,
      lastActivityAt: Date.now(),
      animStyle: 1,
      lastResult: null,
      lastWinner: null,
      lastPotGold: 0,
      lastPotBlue: 0,
      lastPotItemsCount: 0,
      playAgainPrompt: false,
      playAgainReady: { heads: false, tails: false },
      starterRole: 'heads',
      matchNumber: 1,
      spectatorCount: 0,
      flipTimer: null,
      tttBoard: null,
      dabBoard: null,
      millsBoard: null,
      rpsBoard: null,
      postMatchSummary: null,
      chat: [
        {
          id: crypto.randomBytes(5).toString('hex'),
          username: 'SYSTEM',
          text: `${botPub.username} opened a ${MINIGAME_DISPLAY[kind]} table!`,
          isSystem: true,
          ts: Date.now(),
        },
      ],
    };
    miniGameTables.set(tableId, table);
    socketMiniGameTable.set(sid, { tableId, role: 'heads' });
    broadcastMiniGameTables(kind);
    logBot(bot.id, bot.username, kind, 'in_table', 'opened table', MINIGAME_DISPLAY[kind], `Opened ${table.title}`);
    return { ok: true, tableId };
  }

  function invitePlayerFromSmartBot(
    bot: SmartBotConfig,
    targetUsername: string,
    kind: 'race' | MiniGameKind,
  ): { ok?: boolean; error?: string; tableId?: string } {
    const cleanTarget = String(targetUsername || '').trim();
    if (!cleanTarget) return { error: 'No target player specified.' };
    const online = getOnlineRealPlayers?.() || [];
    const targetSockets = online.filter(p => p.username.toLowerCase() === cleanTarget.toLowerCase());
    if (targetSockets.length === 0) return { error: `${cleanTarget} is not currently online.` };
    if (targetSockets.some(p => p.busy)) {
      return { error: `${targetSockets[0].username} is currently in a game.` };
    }
    const actualName = targetSockets[0].username;

    if (kind === 'race') {
      if (createSmartBotRaceInvite) {
        const res = createSmartBotRaceInvite(bot, actualName, 'fast-lane');
        if (res.error) return res;
      } else {
        const inviteId = `inv_${crypto.randomBytes(4).toString('hex')}`;
        const fresh = store.userByUsername(bot.username);
        for (const p of targetSockets) {
          io.to(p.socketId).emit('race:invite_incoming', {
            inviteId,
            roomId: 'fast-lane',
            hostUsername: bot.username,
            hostSkin: fresh?.skin || bot.skin,
            hostLevel: fresh?.level || 4,
          });
        }
      }
      logBot(bot.id, bot.username, 'marketplace', 'online', 'sent invite', 'Fast Lane', `Invited ${actualName} to Fast Lane race`);
      return { ok: true };
    }

    const opened = openSmartBotMiniGameTable(bot, kind);
    if (opened.error || !opened.tableId) return { error: opened.error || 'Could not open table.' };

    const fresh = store.userByUsername(bot.username);
    const inviteId = `mg_inv_${crypto.randomBytes(4).toString('hex')}`;
    for (const p of targetSockets) {
      io.to(p.socketId).emit('minigame:invite_incoming', {
        inviteId,
        fromUsername: bot.username,
        fromSkin: fresh?.skin || bot.skin,
        gameKind: kind,
        tableId: opened.tableId,
      });
    }
    logBot(bot.id, bot.username, kind, 'in_table', 'sent invite', MINIGAME_DISPLAY[kind], `Invited ${actualName} to ${MINIGAME_DISPLAY[kind]} (Table ${opened.tableId})`);
    return { ok: true, tableId: opened.tableId };
  }

  function makeSmartBotJoinOffer(bot: SmartBotConfig, offerId: string, manual = false): { ok?: boolean; error?: string } {
    if (!bot.enabled && !manual) return { error: `${bot.username} is offline.` };
    const offer = marketOffers.get(offerId);
    if (!offer) return { error: 'Offer not found.' };
    const sid = smartBotSocketId(bot.id);
    if (offer.makerSocketId === sid || offer.makerUsername.toLowerCase() === bot.username.toLowerCase()) {
      return { error: `${bot.username} owns this offer.` };
    }
    if (offer.buyerSocketId) {
      return { error: `${offer.buyerUsername || 'Someone'} is already inside.` };
    }
    if (findActiveSmartBotOffer(bot) && !manual) {
      return { error: `${bot.username} is busy in another offer.` };
    }
    if (smartBotRuntimeLoc.get(bot.id) !== offer.sectorId) {
      moveSmartBotTo(bot, offer.sectorId, false);
    }

    const makerList = offer.makerItems && offer.makerItems.length > 0 ? offer.makerItems : [offer.makerItem];
    const req = computeItemsGoldRequirement(makerList);
    const freeNote = /(free|giveaway|gift|безплат|подарък)/.test(String(offer.note || '').toLowerCase());
    if (req.blocked.length > 0 && !manual && !freeNote) return { error: 'Blocked item/category.' };

    const botUser = store.ensureBotAccount(bot.username, bot.skin, 4200, 90);
    const botGoldAvail = Math.max(0, Math.floor(store.userByUsername(botUser.username)?.gold ?? 0));
    const bidRatio =
      bot.personality === 'haggler'
        ? 0.78
        : bot.personality === 'collector'
          ? 0.92
          : bot.personality === 'friendly'
            ? 0.88
            : 0.85;
    const desiredTotal = freeNote ? 0 : Math.max(1, Math.round(req.minRequired * bidRatio));
    let bidGold = 0;
    let bidItems: TradeItemRef[] = [];
    let itemValueSum = 0;

    if (!freeNote) {
      // If high-value item exceeds bot's cash budget, try pairing a fair tradeable item from inventory
      if (desiredTotal > botGoldAvail || (req.hasHighTier && Math.random() < 0.55)) {
        const inv = store.getBotInventorySummary(botUser.username);
        const candidates = inv.tradeable
          .filter(x => isItemAllowedForBot(x.kind, x.id).allowed)
          .map(x => ({ ref: x, val: getBaseItemGold(x.kind, x.id, x.name) }))
          .filter(x => x.val <= desiredTotal * 0.95 && x.val >= Math.max(60, desiredTotal * 0.25))
          .sort((a, b) => Math.abs(desiredTotal - b.val) - Math.abs(desiredTotal - a.val));
        if (candidates.length > 0) {
          bidItems = [candidates[0].ref];
          itemValueSum = candidates[0].val;
        }
      }
      const remainingGoldNeeded = Math.max(0, desiredTotal - itemValueSum);
      bidGold = Math.max(0, Math.min(botGoldAvail, remainingGoldNeeded));

      // Refuse to send insulting ultra-lowball bids on high-value/ULTRA items
      const totalBidVal = bidGold + itemValueSum;
      if (req.hasHighTier && totalBidVal < Math.round(req.minRequired * 0.68)) {
        if (!manual) return { error: `${bot.username} cannot afford this high-value item right now.` };
        bidGold = 0;
        bidItems = [];
      }
    }

    const totalBidVal = bidGold + itemValueSum;
    const outOfBudgetHighTier = !freeNote && req.hasHighTier && totalBidVal === 0;

    offer.buyerSocketId = sid;
    offer.buyerUsername = botUser.username;
    offer.buyerSkin = botUser.skin;
    offer.buyerItems = bidItems;
    offer.buyerGold = bidGold;
    offer.buyerBlue = 0;
    offer.buyerLocked = freeNote || (totalBidVal > 0 && !outOfBudgetHighTier);
    offer.chat.push({
      id: crypto.randomBytes(5).toString('hex'),
      username: 'SYSTEM',
      text: `🤝 ${botUser.username} entered the offer.`,
      isSystem: true,
      ts: Date.now(),
    });
    const offeredLabel =
      bidItems.length > 0 && bidGold > 0
        ? `[${bidItems[0].name}] + ${bidGold}🪙`
        : bidItems.length > 0
          ? `[${bidItems[0].name}]`
          : `${bidGold}🪙`;
    offer.chat.push({
      id: crypto.randomBytes(5).toString('hex'),
      username: botUser.username,
      text: freeNote
        ? pickRandom([
            `Whoa thanks for the free offer! I'd love ${makerList[0].name} 🙌`,
            `No way, jumping into this giveaway! Thank you 😊`,
            `Super generous! Let me know if you accept!`,
          ])
        : outOfBudgetHighTier
          ? `Sheesh, [${makerList[0].name}] is worth ~${req.minRequired}🪙+! That's a bit rich for my wallet right now 😅`
          : totalBidVal > 0
            ? pickRandom([
                `Hey! I can do ${offeredLabel} for ${makerList[0].name} 🙂`,
                `Nice item! Offering ${offeredLabel} right now.`,
                `${bot.greetingText || 'Hi!'} Would you take ${offeredLabel}?`,
                `Checked your offer — how about ${offeredLabel}?`,
              ])
            : pickRandom([
                `Checking out ${makerList[0].name}! What are you looking for?`,
                `Yo hopped into your offer — down to negotiate!`,
              ]),
      ts: Date.now(),
    });
    if (offer.chat.length > 50) offer.chat.splice(0, offer.chat.length - 50);

    emitOfferSync(offer);
    broadcastMarketSector(offer.sectorId);
    logBot(bot.id, bot.username, 'marketplace', 'in_offer', 'joined offer', MARKET_SECTOR_DISPLAY[offer.sectorId], `Entered ${offer.makerUsername}'s offer (${makerList[0].name}), bid ${offeredLabel}`);
    return { ok: true };
  }

  function leaveSmartBotOffer(bot: SmartBotConfig, offerId?: string): { ok?: boolean; error?: string } {
    const offer = offerId ? marketOffers.get(offerId) : findActiveSmartBotOffer(bot);
    if (!offer) return { error: `${bot.username} is not in any offer.` };
    const sid = smartBotSocketId(bot.id);
    if (offer.makerSocketId === sid) {
      if (offer.buyerSocketId && !isBotSocketId(offer.buyerSocketId)) {
        io.to(offer.buyerSocketId).emit('market:offer_kicked', { offerId: offer.offerId, reason: `${bot.username} closed the offer.` });
      }
      marketOffers.delete(offer.offerId);
      broadcastMarketSector(offer.sectorId);
      logBot(bot.id, bot.username, 'marketplace', 'online', 'closed offer', MARKET_SECTOR_DISPLAY[offer.sectorId], `Closed offer ${offer.offerId}`);
      return { ok: true };
    }
    if (offer.buyerSocketId === sid) {
      offer.buyerSocketId = null;
      offer.buyerUsername = null;
      offer.buyerSkin = null;
      offer.buyerItems = [];
      offer.buyerGold = 0;
      offer.buyerBlue = 0;
      offer.buyerLocked = false;
      pushSmartOfferChat(offer, bot.username, `🚪 ${bot.username} left the offer.`, true);
      broadcastMarketSector(offer.sectorId);
      logBot(bot.id, bot.username, 'marketplace', 'online', 'left offer', MARKET_SECTOR_DISPLAY[offer.sectorId], `Left ${offer.makerUsername}'s offer`);
      return { ok: true };
    }
    return { error: `${bot.username} is not in that offer.` };
  }

  // Hooks called by server.ts for Marketplace events
  function onMarketOfferCreated(offerId: string) {
    const offer = marketOffers.get(offerId);
    if (!offer || isBotSocketId(offer.makerSocketId)) return;

    const cfg = store.getBotsConfig().market;
    // Main MarketBot gets first consideration if enabled & autoRespondOffers & idle
    if (cfg.enabled && cfg.autoRespondOffers && cfg.sectors.includes(offer.sectorId) && !findActiveMarketBotOffer()) {
      scheduleTask(`market:autojoin:${offerId}`, 1600, () => {
        const fresh = marketOffers.get(offerId);
        if (!fresh || fresh.buyerSocketId || findActiveMarketBotOffer()) return;
        makeMarketBotJoinOffer(offerId, false);
      });
    }

    // Smart Fleet: actively check open player public offers (especially free/cheap ones!)
    if (store.getBotsConfig().smartFleetEnabled === false) return;
    const now = Date.now();
    const isHotOffer = isFreeOrCheapOffer(offer);
    const localCandidates = getSmartBotsList().filter(b => {
      if (!b.enabled || !b.canJoinOffers) return false;
      const loc = smartBotRuntimeLoc.get(b.id) || b.currentSector;
      if (loc !== offer.sectorId) return false;
      if (findActiveSmartBotOffer(b)) return false;
      if (!isHotOffer && (smartBotActionCooldown.get(b.id) || 0) > now) return false;
      return true;
    });
    const fallbackCandidates =
      localCandidates.length > 0
        ? localCandidates
        : getSmartBotsList().filter(b => b.enabled && b.canJoinOffers && !findActiveSmartBotOffer(b));
    if (fallbackCandidates.length === 0) return;

    const chosen = pickRandom(fallbackCandidates);
    const joinChance = isHotOffer ? 95 : Math.max(60, Math.min(100, Number(chosen.offerJoinChance) || 60));
    if (Math.random() * 100 > joinChance) return;

    smartBotActionCooldown.set(chosen.id, now + 10_000 + Math.round(Math.random() * 10_000));
    const delayMs = isHotOffer ? 1800 + Math.round(Math.random() * 2000) : 2800 + Math.round(Math.random() * 3800);
    scheduleTask(`smart:autojoin:${offerId}`, delayMs, () => {
      const fresh = marketOffers.get(offerId);
      if (!fresh || fresh.buyerSocketId || findActiveSmartBotOffer(chosen)) return;
      makeSmartBotJoinOffer(chosen, offerId, true);
    });
  }

  function onMarketOfferUpdated(offerId: string) {
    const offer = marketOffers.get(offerId);
    if (!offer) return;

    const smartMaker = getSmartBotBySocketId(offer.makerSocketId);
    if (smartMaker) {
      if (offer.buyerUsername && offer.buyerLocked) {
        scheduleTask(`smart:eval:${offerId}`, 1100 + Math.round(Math.random() * 900), () => {
          const cur = marketOffers.get(offerId);
          if (!cur || !cur.buyerLocked) return;
          executeSmartBotAccept(cur, smartMaker);
        });
      } else if (offer.buyerUsername && offer.chat.length <= 3) {
        const makerList = offer.makerItems && offer.makerItems.length > 0 ? offer.makerItems : [offer.makerItem];
        const req = computeItemsGoldRequirement(makerList);
        scheduleTask(`smart:greet:${offerId}`, 900, () => {
          const cur = marketOffers.get(offerId);
          if (!cur || !cur.buyerUsername) return;
          pushSmartOfferChat(cur, smartMaker.username, `Hey ${cur.buyerUsername}! Hoping for around ${req.minRequired}–${req.maxExpected}🪙 value.`);
        });
      }
      return;
    }

    if (offer.makerSocketId.startsWith('bot:market:')) {
      if (offer.buyerUsername && offer.buyerLocked) {
        scheduleTask(`market:eval:${offerId}`, 800, () => {
          const cur = marketOffers.get(offerId);
          if (!cur || !cur.buyerLocked) return;
          executeMarketBotAccept(cur);
        });
      } else if (offer.buyerUsername && offer.chat.length <= 3) {
        const makerList = offer.makerItems && offer.makerItems.length > 0 ? offer.makerItems : [offer.makerItem];
        const req = computeItemsGoldRequirement(makerList);
        scheduleTask(`market:greet:${offerId}`, 600, () => {
          const cur = marketOffers.get(offerId);
          if (!cur || !cur.buyerUsername) return;
          pushOfferChat(cur, `👋 Hi ${cur.buyerUsername}! Minimum acceptable value is ${req.minRequired}🪙 (fair ~${req.maxExpected}🪙).`);
        });
      }
    }
  }

  function parseRequestedSmartDestination(lowText: string): SmartBotConfig['currentSector'] | null {
    const t = lowText.replace(/market\s*room/g, 'market').replace(/сектор/g, 'sector').replace(/маркет\s*рум/g, 'market').replace(/маркет/g, 'market');
    if (/(?:market|sector)\s*(?:a|а)\b/.test(t)) return 'sector-a';
    if (/(?:market|sector)\s*(?:b|б)\b/.test(t)) return 'sector-b';
    if (/(?:market|sector)\s*(?:c|в|ц)\b/.test(t)) return 'sector-c';
    if (/(?:coinflip|coin\s*flip|коинфлип|ези|тура)/.test(t)) return 'plaza-coinflip';
    if (/(?:\brps\b|rock\s*paper|камък|ножица|хартия)/.test(t)) return 'plaza-rps';
    if (/(?:tictactoe|tic\s*tac|\bttt\b|морски\s*шах)/.test(t)) return 'plaza-tictactoe';
    return null;
  }

  function hasMoveIntent(lowText: string): boolean {
    return /(come|go\s+to|join|meet|follow|heading|move|teleport|tp|let'?s\s+go|ела|хайде|отивам|отиваме|влез|в\s+маркет|в\s+сектор|на\s+коинфлип|в\s+rps|в\s+ttt)/.test(lowText);
  }

  function buildNaturalBotReply(
    bot: SmartBotConfig,
    senderName: string,
    rawText: string,
    currentRoomLabel: string,
    currentSectorForOffer: MarketplaceSectorId | null,
  ): {
    reply: string;
    moveTo?: SmartBotConfig['currentSector'];
    triggerOffer?: boolean;
    closeOffer?: boolean;
    joinOfferId?: string;
    triggerRaceHint?: boolean;
  } {
    const low = rawText.toLowerCase();
    const reqDest = parseRequestedSmartDestination(low);
    const wantsMove = hasMoveIntent(low);
    const myOffer = findActiveSmartBotOffer(bot);

    // -1. Explicit command to CLOSE / CANCEL / LEAVE bot's current offer
    const wantsCloseOffer =
      /(close|cancel|delete|remove|leave|exit|drop)\s*(your|the|my|that)?\s*offer|затвори\s*(си\s*)?оферт|отмени\s*(си\s*)?оферт|излез\s*от\s*оферт|махни\s*(си\s*)?оферт/.test(low);
    if (wantsCloseOffer) {
      if (myOffer) {
        return {
          reply: pickFreshLine([
            `@${senderName} got it, closing my offer now!`,
            `@${senderName} sure, backing out of that offer rn!`,
            `@${senderName} ок, затварям офертата веднага!`,
          ]),
          closeOffer: true,
        };
      }
      return {
        reply: `@${senderName} I don't have an open offer right now, all free!`,
      };
    }

    // -0.5. Explicit command to OPEN / POST / LIST a new offer
    const wantsOpenOffer =
      /(open|post|make|create|list|put\s*up)\s*(an?|your|new)?\s*offer|отвори\s*оферт|направи\s*оферт|пусни\s*оферт|сложи\s*оферт/.test(low);
    if (wantsOpenOffer && currentSectorForOffer && bot.canPostOffers) {
      if (myOffer) {
        const item = myOffer.makerItems?.[0] || myOffer.makerItem;
        return {
          reply: `@${senderName} I already have [${item.name}] listed right now! Tell me to close it if you want a new one.`,
        };
      }
      return {
        reply: pickFreshLine([
          `@${senderName} sure thing, posting a fresh offer right now!`,
          `@${senderName} bet! listing an item in a sec!`,
          `@${senderName} ок, пускам нова оферта след секунда!`,
        ]),
        triggerOffer: true,
      };
    }

    // 0. Player talking about a FREE / PUBLIC / OPEN offer -> find it & actually join it!
    const talksAboutPublicOffer =
      /(free|giveaway|gift|public\s*offer|my\s*offer|open\s*offer|join\s*(my|the)\s*offer|check\s*(my|the)\s*offer|come\s*offer|безплат|подарък|публичн|оферта|влез|влизайте|вижте\s*оферта)/.test(
        low,
      );
    if (talksAboutPublicOffer) {
      const playerOffer = findOpenPlayerPublicOffer(senderName, currentSectorForOffer || undefined);
      if (playerOffer && !findActiveSmartBotOffer(bot)) {
        const item = playerOffer.makerItems?.[0] || playerOffer.makerItem;
        const freeHit = /(free|giveaway|gift|безплат|подарък)/.test(low);
        const reply = freeHit
          ? pickFreshLine([
              `@${senderName} ooh free [${item.name}]?! Jumping into your offer right now! 🙌`,
              `@${senderName} no way, hopping into [${item.name}] rn — appreciate u! 😊`,
              `@${senderName} bet! entering your public offer for [${item.name}]!`,
            ])
          : pickFreshLine([
              `@${senderName} gotcha, checking your public offer for [${item.name}] right now! 🤝`,
              `@${senderName} omw into your [${item.name}] offer, give me a sec!`,
              `@${senderName} nice, jumping in to look at [${item.name}]!`,
            ]);
        return { reply, joinOfferId: playerOffer.offerId };
      }
      if (myOffer && (!currentSectorForOffer || myOffer.sectorId === currentSectorForOffer)) {
        const item = myOffer.makerItems?.[0] || myOffer.makerItem;
        return {
          reply: `@${senderName} I actually have [${item.name}] listed right now if you wanna peek!`,
        };
      }
    }

    // 1. Player invited bot to another room / sector / plaza!
    if (reqDest && (wantsMove || reqDest !== (smartBotRuntimeLoc.get(bot.id) || bot.currentSector))) {
      const destLabel = smartSectorLabel(reqDest, MARKET_SECTOR_DISPLAY, MINIGAME_DISPLAY);
      if (wantsMove || low.includes(bot.username.toLowerCase())) {
        const reply = pickFreshLine([
          `@${senderName} oke wait a sec, coming to ${destLabel}!`,
          `@${senderName} sure, omw to ${destLabel} rn 😄`,
          `@${senderName} ok gimme 2 sec, heading to ${destLabel}!`,
          `@${senderName} bet! see u in ${destLabel} in a sec 🔥`,
          `@${senderName} да, идвам към ${destLabel} след секунда!`,
        ]);
        return { reply, moveTo: reqDest };
      }
    }

    // 2. Player specifically asked to race / duel / 1v1
    if (/(fast\s*lane|\brace\b|1v1|duel|battle|състезание|битка|гонка|покани|invite)/.test(low)) {
      return {
        reply: pickFreshLine([
          `@${senderName} down! send me a race/duel invite from my profile and I'll hop in 🏃`,
          `@${senderName} bet! hit invite on me for 1v1 or Fast Lane, I'm ready!`,
          `@${senderName} let's go! I'm online right here, just send the challenge 🔥`,
        ]),
        triggerRaceHint: true,
      };
    }

    // 3. Greetings (EN + BG)
    if (/(^|\b)(hi|hello|hey|yo|sup|zdr|zdrasti|здравей|здрасти|привет|как си|wassup|dobro|dobyr)(\b|$)/.test(low)) {
      return {
        reply: pickFreshLine([
          `Hey @${senderName}! Chilling in ${currentRoomLabel}, how's it going?`,
          `Yo @${senderName}! What's up today? 😊`,
          `Heyy @${senderName}! How are your runs going?`,
          `Здрасти @${senderName}! Как си, правим ли trade или игра?`,
          `Sup @${senderName}! Good seeing you in ${currentRoomLabel}!`,
        ]),
      };
    }

    // 4. Trade / price / offer talk (EN + BG)
    if (/(price|how\s*much|offer|trade|swap|buy|sell|deal|цена|колко|оферта|размяна|купувам|продавам)/.test(low)) {
      const openOffer = findOpenPlayerPublicOffer(senderName, currentSectorForOffer || undefined);
      if (openOffer && !findActiveSmartBotOffer(bot)) {
        const item = openOffer.makerItems?.[0] || openOffer.makerItem;
        return {
          reply: `@${senderName} saw your offer for [${item.name}], hopping in right now!`,
          joinOfferId: openOffer.offerId,
        };
      }
      if (myOffer && (!currentSectorForOffer || myOffer.sectorId === currentSectorForOffer)) {
        const item = myOffer.makerItems?.[0] || myOffer.makerItem;
        return {
          reply: `@${senderName} I've got [${item.name}] up right now — feel free to jump in and offer!`,
        };
      }
      return {
        reply: pickFreshLine([
          `@${senderName} sure, I'll list something in a sec — or throw a public offer up and I'll check!`,
          `@${senderName} what kind of item are u chasing? I can post an offer.`,
          `@${senderName} I got gold and spare skins, let's make a deal!`,
        ]),
        triggerOffer: Boolean(currentSectorForOffer && bot.canPostOffers && !myOffer),
      };
    }

    // 5. Thanks / agreement / laughter / BG reactions
    if (/(thanks|ty|thx|мерси|благодаря|браво|gg|wp)/.test(low)) {
      return {
        reply: pickFreshLine([
          `@${senderName} anytime! gl with your runs 🔥`,
          `@${senderName} np at all 😊`,
          `@${senderName} gg bro!`,
          `@${senderName} моля, успех!`,
        ]),
      };
    }

    if (/(ok|oke|okay|sure|nice|cool|lol|haha|хаха|супер|добре|ок|яко|брат)/.test(low)) {
      return {
        reply: pickFreshLine([
          `@${senderName} yeah for sure 😄`,
          `@${senderName} haha facts!`,
          `@${senderName} let's get it 🔥`,
          `@${senderName} sounds good to me!`,
          `@${senderName} супер 😎`,
        ]),
      };
    }

    // 6. Questions (anything with ?)
    if (rawText.includes('?')) {
      return {
        reply: pickFreshLine([
          `@${senderName} tbh just hanging in ${currentRoomLabel} and checking out offers right now.`,
          `@${senderName} mostly browsing skins and warming up for a couple runs, u?`,
          `@${senderName} depends what you're looking for! Need me to check an offer or move rooms?`,
          `@${senderName} good question haha, I'm down for whatever everyone wants to do!`,
        ]),
      };
    }

    // 7. Varied human-like conversational reply (no repetitive "invite me" spam!)
    const freshLine = pickFreshLine(SMART_SECTOR_CHAT_LINES[bot.personality]);
    return {
      reply: pickFreshLine([
        `@${senderName} ${freshLine}`,
        `@${senderName} true! ${currentRoomLabel} has been pretty active today.`,
        `@${senderName} haha fair enough, I'll stick around here for a bit.`,
        `@${senderName} nice, let me know if you drop an offer!`,
      ]),
    };
  }

  function scheduleBotChatAction(
    bot: SmartBotConfig,
    sectorId: MarketplaceSectorId,
    senderName: string,
    text: string,
  ) {
    const plan = buildNaturalBotReply(bot, senderName, text, MARKET_SECTOR_DISPLAY[sectorId], sectorId);
    scheduleTask(`smart:chat:${bot.id}`, 850 + Math.round(Math.random() * 1100), () => {
      pushSmartSectorChat(bot, sectorId, plan.reply);
      if (plan.closeOffer) {
        scheduleTask(`smart:closeoffer:${bot.id}`, 700 + Math.round(Math.random() * 500), () => {
          leaveSmartBotOffer(bot);
        });
      } else if (plan.joinOfferId) {
        const oid = plan.joinOfferId;
        scheduleTask(`smart:chatjoin:${bot.id}:${oid}`, 900 + Math.round(Math.random() * 900), () => {
          makeSmartBotJoinOffer(bot, oid, true);
        });
      } else if (plan.moveTo) {
        const dest = plan.moveTo;
        scheduleTask(`smart:move:${bot.id}`, 1400 + Math.round(Math.random() * 1200), () => {
          moveSmartBotTo(bot, dest, false);
          if (MARKET_SECTORS.includes(dest as MarketplaceSectorId) && dest !== sectorId) {
            pushSmartSectorChat(bot, dest as MarketplaceSectorId, `Hey @${senderName}, made it here! What's up?`);
          }
        });
      } else if (plan.triggerOffer) {
        scheduleTask(`smart:reqoffer:${bot.id}`, 1400, () => {
          postSmartBotOffer(bot, { sectorId });
        });
      }
    });
  }

  function onMarketSectorChat(sectorId: MarketplaceSectorId, senderName: string, text: string) {
    const cfg = store.getBotsConfig().market;
    const senderLow = senderName.toLowerCase();
    const isAnyBotSender =
      senderLow === cfg.botUsername.toLowerCase() ||
      getSmartBotsList().some(b => b.username.toLowerCase() === senderLow);
    if (isAnyBotSender) return;

    const low = text.toLowerCase();
    const botLow = cfg.botUsername.toLowerCase();
    const now = Date.now();
    const fleet = getSmartBotsList().filter(b => b.enabled && b.canChat);

    // 1. Check if a specific smart bot was mentioned — EVEN if it's in another room (so you can call it over!)
    const mentionedSmart = fleet.find(b => low.includes(b.username.toLowerCase()));
    if (mentionedSmart && (smartBotChatCooldown.get(mentionedSmart.id) || 0) < now) {
      smartBotChatCooldown.set(mentionedSmart.id, now + 3000);
      scheduleBotChatAction(mentionedSmart, sectorId, senderName, text);
      return;
    }

    // 2. Main MarketBot mention handling
    const mentionedMain = low.includes(botLow) || low.includes('marketbot');
    if (cfg.enabled && cfg.sectors.includes(sectorId) && mentionedMain) {
      const last = marketSectorChatCooldown.get(sectorId) || 0;
      if (now - last >= 4000) {
        marketSectorChatCooldown.set(sectorId, now);
        scheduleTask(`market:chat:${sectorId}`, 900, () => {
          pushSectorChat(sectorId, `🤝 @${senderName} Ready to trade in ${MARKET_SECTOR_DISPLAY[sectorId]}! Open an offer or join mine.`);
        });
      }
      return;
    }

    // 3. Natural conversational reply from a smart bot in this sector (high chance for offers/questions/invites!)
    if (store.getBotsConfig().smartFleetEnabled === false) return;
    const lastGlobal = marketSectorChatCooldown.get(sectorId) || 0;
    const isOfferCallout = /(free|giveaway|gift|public|offer|оферта|безплат|влез|влизайте|check\s*my|join\s*my)/.test(low);
    if (!isOfferCallout && now - lastGlobal < 3500) return;

    const localCandidates = fleet.filter(
      b => (smartBotRuntimeLoc.get(b.id) || b.currentSector) === sectorId && (isOfferCallout || (smartBotChatCooldown.get(b.id) || 0) < now),
    );
    const reqDest = parseRequestedSmartDestination(low);
    const wantsMove = hasMoveIntent(low);
    const pool = localCandidates.length > 0 ? localCandidates : (reqDest && wantsMove) || isOfferCallout ? fleet : [];
    if (pool.length === 0) return;

    const responder = pickRandom(pool);
    const isDirectIntent =
      isOfferCallout ||
      Boolean(reqDest && wantsMove) ||
      text.includes('?') ||
      /(hi|hello|hey|yo|sup|zdr|здравей|здрасти|trade|buy|sell|price|цена|колко|купувам|продавам|anyone|anybody|race|coinflip|rps|ttt|play|играем|ела|хайде|битка)/.test(low);
    const chance = isDirectIntent ? 96 : Math.min(82, responder.chatChance + 25);
    if (Math.random() * 100 > chance) return;

    marketSectorChatCooldown.set(sectorId, now);
    smartBotChatCooldown.set(responder.id, now + 5500);
    scheduleBotChatAction(responder, sectorId, senderName, text);
  }

  function pushSmartPlazaChat(bot: SmartBotConfig, gameKind: MiniGameKind, text: string) {
    const msg: MiniGameChatMessage = {
      id: crypto.randomBytes(5).toString('hex'),
      username: bot.username,
      rank: 'player',
      text: text.slice(0, 160),
      ts: Date.now(),
    };
    const arr = miniGameRoomChats.get(gameKind) || [];
    arr.push(msg);
    if (arr.length > 50) arr.shift();
    miniGameRoomChats.set(gameKind, arr);
    io.to(`minigame:room:${gameKind}`).emit('minigame:public_chat', msg);
    store.recordChatLog?.({
      room: `minigame:${gameKind}`,
      username: bot.username,
      rank: 'player',
      text: msg.text,
    });
    logBot(bot.id, bot.username, gameKind, 'online', 'chat message', `${MINIGAME_DISPLAY[gameKind]} Plaza`, `"${msg.text}"`);
  }

  function onMiniGameRoomChat(gameKind: MiniGameKind, senderName: string, text: string) {
    const senderLow = senderName.toLowerCase();
    const fleet = getSmartBotsList().filter(b => b.enabled && b.canChat);
    if (fleet.some(b => b.username.toLowerCase() === senderLow)) return;
    const low = text.toLowerCase();
    const plazaKey = `plaza-${gameKind}` as SmartBotConfig['currentSector'];
    const mentioned = fleet.find(b => low.includes(b.username.toLowerCase()));
    const locals = fleet.filter(b => (smartBotRuntimeLoc.get(b.id) || b.currentSector) === plazaKey);
    const bot = mentioned || (locals.length > 0 ? pickRandom(locals) : null);
    if (!bot) return;
    const now = Date.now();
    if (!mentioned && (smartBotChatCooldown.get(bot.id) || 0) >= now) return;
    smartBotChatCooldown.set(bot.id, now + 6000);
    const plan = buildNaturalBotReply(bot, senderName, text, `${MINIGAME_DISPLAY[gameKind]} Plaza`, null);
    scheduleTask(`smart:mgchat:${bot.id}`, 950 + Math.round(Math.random() * 1100), () => {
      pushSmartPlazaChat(bot, gameKind, plan.reply);
      if (plan.moveTo) {
        const dest = plan.moveTo;
        scheduleTask(`smart:move:${bot.id}`, 1600 + Math.round(Math.random() * 1200), () => {
          moveSmartBotTo(bot, dest, false);
          if (MARKET_SECTORS.includes(dest as MarketplaceSectorId)) {
            pushSmartSectorChat(bot, dest as MarketplaceSectorId, `Hey @${senderName}, came over from ${MINIGAME_DISPLAY[gameKind]}!`);
          }
        });
      }
    });
  }

  function onMarketOfferChat(offerId: string, senderName: string, text: string) {
    const offer = marketOffers.get(offerId);
    if (!offer) return;
    const senderLow = senderName.toLowerCase();
    const low = text.toLowerCase();

    const smartMaker = getSmartBotBySocketId(offer.makerSocketId);
    const smartBuyer = getSmartBotBySocketId(offer.buyerSocketId);
    if (smartMaker && senderLow !== smartMaker.username.toLowerCase()) {
      scheduleTask(`smart:offerchat:${offerId}`, 1000 + Math.round(Math.random() * 900), () => {
        const cur = marketOffers.get(offerId);
        if (!cur) return;
        const makerList = cur.makerItems && cur.makerItems.length > 0 ? cur.makerItems : [cur.makerItem];
        const req = computeItemsGoldRequirement(makerList);
        if (low.includes('price') || low.includes('how much') || low.includes('колко') || low.includes('цена')) {
          pushSmartOfferChat(cur, smartMaker.username, `I'd do around ${req.minRequired}–${req.maxExpected}🪙 value for ${makerList[0].name}.`);
        } else if (low.includes('hi') || low.includes('hello') || low.includes('zdr')) {
          pushSmartOfferChat(cur, smartMaker.username, `Hey! ${smartMaker.greetingText || 'Feel free to offer & lock when ready.'}`);
        } else {
          pushSmartOfferChat(cur, smartMaker.username, `Sounds good, hit Lock when you want me to check it (aim ~${req.minRequired}🪙+).`);
        }
      });
      return;
    }

    if (smartBuyer && senderLow !== smartBuyer.username.toLowerCase()) {
      scheduleTask(`smart:offerchat:${offerId}`, 1100 + Math.round(Math.random() * 900), () => {
        const cur = marketOffers.get(offerId);
        if (!cur) return;
        const makerList = cur.makerItems && cur.makerItems.length > 0 ? cur.makerItems : [cur.makerItem];
        const req = computeItemsGoldRequirement(makerList);
        const botGoldAvail = store.userByUsername(smartBuyer.username)?.gold ?? 0;
        const maxPossible = Math.min(botGoldAvail, req.maxExpected);

        if (low.includes('more') || low.includes('add') || low.includes('up') || low.includes('higher') || low.includes('още')) {
          if (cur.buyerGold < maxPossible) {
            const bumped = Math.min(maxPossible, Math.max(cur.buyerGold + 15, Math.round(cur.buyerGold * 1.12)));
            cur.buyerGold = bumped;
            cur.buyerLocked = bumped > 0;
            pushSmartOfferChat(cur, smartBuyer.username, `Alright, bumped it to ${bumped}🪙! Deal?`);
            broadcastMarketSector(cur.sectorId);
          } else {
            pushSmartOfferChat(cur, smartBuyer.username, `${cur.buyerGold}🪙 is my top offer for this one tbh.`);
          }
        } else {
          pushSmartOfferChat(cur, smartBuyer.username, `Offering ${cur.buyerGold}🪙 — let me know if you want to take it!`);
        }
      });
      return;
    }

    const cfg = store.getBotsConfig().market;
    if (senderLow === cfg.botUsername.toLowerCase()) return;
    if (!offer.makerSocketId.startsWith('bot:market:') && !offer.buyerSocketId?.startsWith('bot:market:')) return;

    scheduleTask(`market:offerchat:${offerId}`, 750, () => {
      const cur = marketOffers.get(offerId);
      if (!cur) return;
      if (cur.makerSocketId.startsWith('bot:market:')) {
        const makerList = cur.makerItems && cur.makerItems.length > 0 ? cur.makerItems : [cur.makerItem];
        const req = computeItemsGoldRequirement(makerList);
        if (low.includes('price') || low.includes('how much') || low.includes('колко') || low.includes('цена')) {
          pushOfferChat(cur, `💰 Minimum value for ${makerList.map(i => i.name).join(', ')} is ${req.minRequired}🪙 (target ${req.maxExpected}🪙).`);
        } else if (low.includes('hi') || low.includes('hello') || low.includes('zdr')) {
          pushOfferChat(cur, `👋 ${cfg.greetingText} Add coins/items & click Lock when ready!`);
        } else {
          pushOfferChat(cur, `🤝 Minimum is ${req.minRequired}🪙. Lock your proposal when ready to trade!`);
        }
      } else if (cur.buyerSocketId?.startsWith('bot:market:')) {
        const makerList = cur.makerItems && cur.makerItems.length > 0 ? cur.makerItems : [cur.makerItem];
        const req = computeItemsGoldRequirement(makerList);
        const botGoldAvail = store.userByUsername(cfg.botUsername)?.gold ?? 0;
        const maxPossible = Math.min(botGoldAvail, req.maxExpected);

        if (low.includes('more') || low.includes('add') || low.includes('up') || low.includes('higher') || low.includes('още')) {
          if (cur.buyerGold < maxPossible) {
            const bumped = Math.min(maxPossible, Math.max(cur.buyerGold + 10, Math.round(cur.buyerGold * 1.15)));
            cur.buyerGold = bumped;
            cur.buyerLocked = bumped > 0;
            pushOfferChat(cur, `📈 Raised my offer to ${bumped}🪙! Click Accept if that works.`);
            broadcastMarketSector(cur.sectorId);
            logBot('market-bot', cfg.botUsername, 'marketplace', 'in_offer', 'raised bid', MARKET_SECTOR_DISPLAY[cur.sectorId], `Bumped offer to ${bumped}g for ${cur.makerUsername}`);
          } else {
            pushOfferChat(cur, `🛑 ${cur.buyerGold}🪙 is my maximum approved budget for this item!`);
          }
        } else {
          pushOfferChat(cur, `💬 Offering ${cur.buyerGold}🪙 for ${makerList.map(i => i.name).join(', ')} (range ${req.minRequired}–${req.maxExpected}🪙).`);
        }
      }
    });
  }

  function onMarketOfferCompleted(offerId: string, withUsername: string) {
    void offerId;
    void withUsername;
    emitAdminState();
  }

  // ---------- MINIGAMES 5 BOTS ENGINE ----------
  function findBotTable(kind: MiniGameKind): { table: ServerMiniGameTableLike; role: 'heads' | 'tails' } | null {
    const sid = miniGameBotSocketId(kind);
    for (const table of miniGameTables.values()) {
      if (table.gameKind !== kind) continue;
      if (table.heads.socketId === sid) return { table, role: 'heads' };
      if (table.tails.socketId === sid) return { table, role: 'tails' };
    }
    return null;
  }

  function seatBotOnTable(table: ServerMiniGameTableLike, role: 'heads' | 'tails', cfg: BotsSystemConfig['minigames'][MiniGameKind]) {
    const sid = miniGameBotSocketId(table.gameKind);
    const botPub = store.ensureBotAccount(cfg.botUsername, cfg.skin, 6000, 100);
    ensureBotStarterStock(botPub.username, 2);
    const fresh = store.userByUsername(botPub.username);

    const sideData: MiniGameSideState = {
      socketId: sid,
      playerId: fresh?.playerId ?? botPub.playerId ?? null,
      username: botPub.username,
      rank: fresh?.rank || 'player',
      skin: fresh?.skin || botPub.skin,
      equipped: fresh?.equipped || botPub.equipped,
      dog: fresh?.dog?.equipped || 'none',
      items: [],
      gold: 0,
      blue: 0,
      accepted: false,
    };
    if (role === 'heads') table.heads = sideData;
    else table.tails = sideData;

    socketMiniGameTable.set(sid, { tableId: table.tableId, role });
  }

  function removeMiniGameBotFromTable(kind: MiniGameKind) {
    const sid = miniGameBotSocketId(kind);
    const membership = socketMiniGameTable.get(sid);
    const cfg = store.getBotsConfig().minigames[kind];

    const table = membership
      ? miniGameTables.get(membership.tableId)
      : [...miniGameTables.values()].find(t => t.heads.socketId === sid || t.tails.socketId === sid);
    socketMiniGameTable.delete(sid);
    if (!table) return;

    if (table.flipTimer) {
      clearTimeout(table.flipTimer);
      table.flipTimer = null;
    }
    table.flipping = false;
    table.flipStartedAt = null;
    cancelTableTimers(table.tableId);

    if (table.status === 'playing' && table.gameKind !== 'coinflip') {
      if (table.heads.socketId === sid && table.tails.username && !isBotSocketId(table.tails.socketId)) {
        finishMiniGameTable(table, 'tails', `🏆 ${table.tails.username} won because ${cfg.botUsername} left!`);
      } else if (table.tails.socketId === sid && table.heads.username && !isBotSocketId(table.heads.socketId)) {
        finishMiniGameTable(table, 'heads', `🏆 ${table.heads.username} won because ${cfg.botUsername} left!`);
      }
      cancelTableTimers(table.tableId);
    }

    if (table.heads.socketId === sid) table.heads = createEmptyMiniGameSide();
    if (table.tails.socketId === sid) table.tails = createEmptyMiniGameSide();

    if (!table.heads.socketId && table.tails.socketId) {
      table.heads = { ...table.tails, accepted: false };
      table.tails = createEmptyMiniGameSide();
      table.hostUsername = table.heads.username || table.hostUsername;
      if (table.heads.socketId) {
        socketMiniGameTable.set(table.heads.socketId, { tableId: table.tableId, role: 'heads' });
      }
    }

    const hasRealHuman =
      Boolean(table.heads.socketId && !isBotSocketId(table.heads.socketId)) ||
      Boolean(table.tails.socketId && !isBotSocketId(table.tails.socketId));

    if (!hasRealHuman) {
      closeMiniGameTable(table.tableId, `${cfg.botUsername} left the table — duel closed.`);
      return;
    }

    resetMiniGameTableToOpen(table, `${cfg.botUsername} left the table.`);
  }

  function createBotMiniGameTable(kind: MiniGameKind): { ok?: boolean; tableId?: string; error?: string } {
    const cfg = store.getBotsConfig().minigames[kind];
    if (findBotTable(kind)) return { error: `${cfg.botUsername} is already at a table.` };
    const botPub = store.ensureBotAccount(cfg.botUsername, cfg.skin, 6000, 100);
    ensureBotStarterStock(botPub.username, 2);
    const sid = miniGameBotSocketId(kind);

    const tableId = `mg_${crypto.randomBytes(4).toString('hex')}`;
    const table: ServerMiniGameTableLike = {
      tableId,
      gameKind: kind,
      title: `${botPub.username}'s Table`,
      hostUsername: botPub.username,
      hasPassword: false,
      status: 'open',
      heads: createEmptyMiniGameSide(),
      tails: createEmptyMiniGameSide(),
      flipping: false,
      animStyle: 1,
      lastResult: null,
      lastWinner: null,
      lastPotGold: 0,
      lastPotBlue: 0,
      lastPotItemsCount: 0,
      playAgainPrompt: false,
      playAgainReady: { heads: false, tails: false },
      starterRole: 'heads',
      matchNumber: 1,
      spectatorCount: 0,
      flipTimer: null,
      tttBoard: null,
      dabBoard: null,
      millsBoard: null,
      rpsBoard: null,
      postMatchSummary: null,
      chat: [
        {
          id: crypto.randomBytes(5).toString('hex'),
          username: 'SYSTEM',
          text: `${botPub.username} opened a ${MINIGAME_DISPLAY[kind]} table!`,
          isSystem: true,
          ts: Date.now(),
        },
      ],
    };
    miniGameTables.set(tableId, table);
    seatBotOnTable(table, 'heads', cfg);
    broadcastMiniGameTables(kind);
    logBot(`mg-${kind}`, botPub.username, kind, 'in_table', 'created table', MINIGAME_DISPLAY[kind], `Opened table ${table.title}`);
    void sid;
    return { ok: true, tableId };
  }

  function joinBotToMiniGameTable(tableId: string): { ok?: boolean; error?: string } {
    const table = miniGameTables.get(tableId);
    if (!table) return { error: 'Table not found.' };
    if (table.status === 'playing' || table.flipping) return { error: 'Match already in progress.' };

    const cfg = store.getBotsConfig().minigames[table.gameKind];
    const existing = findBotTable(table.gameKind);
    if (existing && existing.table.tableId !== tableId) {
      if (existing.table.status === 'playing') {
        return { error: `${cfg.botUsername} is currently playing another match.` };
      }
      removeMiniGameBotFromTable(table.gameKind);
    }

    if (table.heads.socketId === miniGameBotSocketId(table.gameKind) || table.tails.socketId === miniGameBotSocketId(table.gameKind)) {
      return { ok: true };
    }

    const seatRole: 'heads' | 'tails' | null = !table.tails.socketId ? 'tails' : !table.heads.socketId ? 'heads' : null;
    if (!seatRole) return { error: 'Table is already full (2/2 players).' };

    seatBotOnTable(table, seatRole, cfg);
    table.heads.accepted = false;
    table.tails.accepted = false;
    table.playAgainPrompt = false;
    table.playAgainReady = { heads: false, tails: false };
    table.chat.push({
      id: crypto.randomBytes(5).toString('hex'),
      username: 'SYSTEM',
      text: `${cfg.botUsername} joined the table!`,
      isSystem: true,
      ts: Date.now(),
    });
    if (table.chat.length > 50) table.chat.shift();
    syncMiniGameTable(table.tableId);
    logBot(`mg-${table.gameKind}`, cfg.botUsername, table.gameKind, 'in_table', 'joined table', MINIGAME_DISPLAY[table.gameKind], `Joined ${table.title}`);
    scheduleBotStakeEvaluation(table.tableId);
    return { ok: true };
  }

  function syncMiniGameBotsPresence() {
    const cfgMap = store.getBotsConfig().minigames;
    const touchedKinds = new Set<MiniGameKind>();

    for (const kind of MINIGAME_KINDS) {
      const cfg = cfgMap[kind];
      const sid = miniGameBotSocketId(kind);
      const botPub = store.ensureBotAccount(cfg.botUsername, cfg.skin, 6000, 100);
      ensureBotStarterStock(botPub.username, 2);
      const fresh = store.userByUsername(botPub.username);

      const curPlaza = miniGamePlazaPlayers.get(sid);
      if (cfg.enabled) {
        if (!curPlaza || curPlaza.username !== botPub.username || curPlaza.skin !== (fresh?.skin || botPub.skin)) {
          miniGamePlazaPlayers.set(sid, {
            socketId: sid,
            username: botPub.username,
            rank: 'player',
            skin: fresh?.skin || botPub.skin,
            equipped: fresh?.equipped || botPub.equipped,
            dog: fresh?.dog?.equipped || 'none',
            gameKind: kind,
            x: curPlaza?.x ?? (220 + Math.round(Math.random() * 440)),
            y: 0,
            vy: 0,
            dir: curPlaza?.dir ?? 1,
            jumping: false,
            flying: false,
          });
          touchedKinds.add(kind);
          if (!curPlaza) {
            logBot(`mg-${kind}`, botPub.username, kind, 'online', 'entered lobby', MINIGAME_DISPLAY[kind], `Entered ${MINIGAME_DISPLAY[kind]} Plaza`);
          }
        }
        if (cfg.autoHostTable && !findBotTable(kind) && (suppressAutoHostUntil.get(kind) || 0) <= Date.now()) {
          createBotMiniGameTable(kind);
        }
      } else {
        if (curPlaza) {
          miniGamePlazaPlayers.delete(sid);
          touchedKinds.add(kind);
          logBot(`mg-${kind}`, botPub.username, kind, 'offline', 'left lobby', MINIGAME_DISPLAY[kind], `Left ${MINIGAME_DISPLAY[kind]}`);
        }
        removeMiniGameBotFromTable(kind);
      }
    }

    for (const k of touchedKinds) {
      broadcastMiniGamePlaza(k);
    }
    if (touchedKinds.size > 0) broadcastRoomCounts();
  }

  function tryStartMiniGameTableIfBothReady(table: ServerMiniGameTableLike) {
    if (!table.heads.username || !table.tails.username) return;
    if (!table.heads.accepted || !table.tails.accepted) return;

    const totalPot =
      table.heads.gold +
      table.tails.gold +
      table.heads.blue +
      table.tails.blue +
      table.heads.items.length +
      table.tails.items.length;

    if (table.gameKind === 'coinflip' && totalPot <= 0) {
      table.heads.accepted = false;
      table.tails.accepted = false;
      table.chat.push({
        id: crypto.randomBytes(5).toString('hex'),
        username: 'SYSTEM',
        text: 'CoinFlip requires at least 1 Coin or Item wagered on the table!',
        isSystem: true,
        ts: Date.now(),
      });
      syncMiniGameTable(table.tableId);
      return;
    }

    table.status = 'playing';
    table.lastResult = null;
    table.lastWinner = null;

    if (table.gameKind !== 'coinflip') {
      initMiniGameBoard(table);
      table.flipping = false;
      syncMiniGameTable(table.tableId);
      scheduleBotMoveIfNeeded(table.tableId);
      return;
    }

    table.flipping = true;
    table.flipStartedAt = Date.now();
    table.animStyle = (Math.floor(Math.random() * 5) + 1) as 1 | 2 | 3 | 4 | 5;
    syncMiniGameTable(table.tableId);

    table.flipTimer = setTimeout(() => {
      const cur = miniGameTables.get(table.tableId);
      if (!cur) return;
      cur.flipping = false;
      cur.flipTimer = null;

      if (!cur.heads.username || !cur.tails.username) {
        cur.status = 'open';
        cur.heads.accepted = false;
        cur.tails.accepted = false;
        syncMiniGameTable(cur.tableId);
        return;
      }

      const flipSide: 'heads' | 'tails' = Math.random() < 0.5 ? 'heads' : 'tails';
      const winnerUsername = flipSide === 'heads' ? cur.heads.username : cur.tails.username;
      const potGold = cur.heads.gold + cur.tails.gold;
      const potBlue = cur.heads.blue + cur.tails.blue;
      const potItemsCount = cur.heads.items.length + cur.tails.items.length;
      finishMiniGameTable(
        cur,
        flipSide,
        `🪙 ${flipSide.toUpperCase()}! ${winnerUsername} won ${potGold}🪙 ${potBlue}💎 ${potItemsCount} item(s)!`,
      );
      onMiniGameTableUpdated(cur.tableId);
    }, 2600);
  }

  /**
   * Exact Stake-Matching Rule:
   * - If opponent staked items (oppItems.length > 0): bot wagers item(s) from its inventory.
   * - If opponent staked NO items (oppItems.length === 0): bot wagers ONLY coins, strictly LESS than opponent's wager.
   */
  /**
   * Aggression Profile & Stake-Matching Logic:
   * - Profiles: 'Conservative' | 'Aggressive' | 'Copycat'
   * - Fold evaluation: if opponent stake total value exceeds the aggression threshold (% of bot's total wealth),
   *   the bot triggers a fold (clears stake, resets ready, posts fold chat, logs action).
   * - Strict Rule Preserved:
   *   - If opponent staked items (oppItems.length > 0): bot wagers item(s) from its inventory.
   *   - If opponent staked NO items (oppItems.length === 0): bot wagers ONLY coins, strictly LESS than opponent's wager.
   */
  function evaluateBotTableStake(tableId: string) {
    const table = miniGameTables.get(tableId);
    if (!table || table.status === 'playing' || table.flipping || table.playAgainPrompt) return;

    const botRole = getTableBotRole(table);
    if (!botRole) return;

    const oppRole: 'heads' | 'tails' = botRole === 'heads' ? 'tails' : 'heads';
    const botSide = table[botRole];
    const oppSide = table[oppRole];
    if (!oppSide.username || !botSide.username) return;

    const cfg = store.getBotsConfig().minigames[table.gameKind];
    const botInv = store.getBotInventorySummary(botSide.username);
    const oppItems = oppSide.items || [];
    const oppGold = Math.max(0, Math.floor(oppSide.gold || 0));
    const oppBlue = Math.max(0, Math.floor(oppSide.blue || 0));

    // Calculate Opponent Stake Value in Gold
    const marketCfg = store.getBotsConfig().market;
    const blueRate = Math.max(1, marketCfg?.blueToGoldRate || 25);
    let oppTotalStakeGold = oppGold + oppBlue * blueRate;
    for (const it of oppItems) {
      oppTotalStakeGold += getBaseItemGold(it.kind, it.id);
    }

    // Calculate Bot Total Net Worth in Gold
    let botWealthGold = botInv.gold + botInv.blue * blueRate;
    for (const it of botInv.tradeable) {
      botWealthGold += getBaseItemGold(it.kind, it.id);
    }
    botWealthGold = Math.max(50, botWealthGold);

    // Profile-driven Fold Evaluation
    const profile = cfg.aggressionProfile || 'Conservative';
    const rawFoldPct =
      typeof cfg.foldThresholdPct === 'number' && Number.isFinite(cfg.foldThresholdPct)
        ? Math.max(10, Math.min(100, cfg.foldThresholdPct))
        : profile === 'Conservative'
          ? 45
          : profile === 'Copycat'
            ? 70
            : 90;

    let effectiveFoldPct = rawFoldPct;
    if (profile === 'Conservative') {
      effectiveFoldPct = Math.min(rawFoldPct, 55);
    } else if (profile === 'Aggressive') {
      effectiveFoldPct = Math.max(rawFoldPct, 85);
    }

    const foldLimitGold = Math.floor((botWealthGold * effectiveFoldPct) / 100);

    // Trigger fold if opponent's wager exceeds the bot's threshold
    if (oppTotalStakeGold > 0 && oppTotalStakeGold > foldLimitGold) {
      const hadStake = botSide.items.length > 0 || botSide.gold > 0 || botSide.blue > 0 || botSide.accepted;
      botSide.items = [];
      botSide.gold = 0;
      botSide.blue = 0;
      botSide.accepted = false;

      const foldChat =
        profile === 'Conservative'
          ? `✋ [Fold] A stake of ${oppTotalStakeGold}g exceeds my Conservative risk threshold (${foldLimitGold}g). I fold!`
          : profile === 'Aggressive'
            ? `⚡ [Fold] Even for my Aggressive stance, ${oppTotalStakeGold}g is beyond bankroll limit (${foldLimitGold}g). I fold!`
            : `🎭 [Fold] Cannot copy a stake of ${oppTotalStakeGold}g with my current reserves (${foldLimitGold}g limit). I fold!`;

      // Post fold message if not already repeated
      const lastMsg = table.chat[table.chat.length - 1];
      const isDuplicate =
        lastMsg &&
        lastMsg.username === botSide.username &&
        (lastMsg.text.startsWith('✋ [Fold]') || lastMsg.text.startsWith('⚡ [Fold]') || lastMsg.text.startsWith('🎭 [Fold]'));

      if (!isDuplicate) {
        table.chat.push({
          id: crypto.randomBytes(5).toString('hex'),
          username: botSide.username,
          rank: 'player',
          text: foldChat,
          ts: Date.now(),
        });
        if (table.chat.length > 50) table.chat.shift();
      }

      logBot(
        `mg-${table.gameKind}`,
        botSide.username,
        table.gameKind,
        'in_table',
        'folded table',
        MINIGAME_DISPLAY[table.gameKind],
        `Folded vs ${oppSide.username} (${profile}): wager ${oppTotalStakeGold}g exceeded limit ${foldLimitGold}g (${effectiveFoldPct}% of ${botWealthGold}g wealth).`,
      );

      if (hadStake || !isDuplicate) {
        syncMiniGameTable(table.tableId);
      }
      return;
    }

    let nextItems: TradeItemRef[] = [];
    let nextGold = 0;
    let nextBlue = 0;

    // Profile-driven underbid scaling
    let underbidPct = Math.max(5, Math.min(95, cfg.coinUnderbidPct || 75)) / 100;
    if (profile === 'Conservative') {
      underbidPct = Math.min(underbidPct, 0.55);
    } else if (profile === 'Aggressive') {
      underbidPct = Math.max(underbidPct, 0.88);
    } else if (profile === 'Copycat') {
      underbidPct = 0.90;
    }

    if (oppItems.length > 0) {
      // Opponent wagered item(s) -> bot stakes item(s) from its own inventory
      let targetCount = Math.min(oppItems.length, botInv.tradeable.length, 4);
      if (profile === 'Conservative') {
        targetCount = Math.min(targetCount, 1);
        const sorted = [...botInv.tradeable].sort(
          (a, b) => getBaseItemGold(a.kind, a.id) - getBaseItemGold(b.kind, b.id),
        );
        nextItems = sorted.slice(0, targetCount);
      } else if (profile === 'Aggressive') {
        const sorted = [...botInv.tradeable].sort(
          (a, b) => getBaseItemGold(b.kind, b.id) - getBaseItemGold(a.kind, a.id),
        );
        nextItems = sorted.slice(0, targetCount);
      } else {
        // Copycat: 1-to-1 matching
        nextItems = botInv.tradeable.slice(0, targetCount);
      }

      if (oppGold > 1) {
        nextGold = Math.min(oppGold - 1, cfg.maxGoldBet, botInv.gold, Math.max(1, Math.floor(oppGold * underbidPct)));
      }
      if (oppBlue > 1) {
        nextBlue = Math.min(oppBlue - 1, cfg.maxBlueBet, botInv.blue, Math.max(1, Math.floor(oppBlue * underbidPct)));
      }
    } else {
      // Opponent wagered NO items -> bot MUST NOT stake items; wager strictly LESS coins than opponent!
      nextItems = [];
      if (oppGold > 1) {
        nextGold = Math.max(0, Math.min(oppGold - 1, cfg.maxGoldBet, botInv.gold, Math.max(1, Math.floor(oppGold * underbidPct))));
      } else {
        nextGold = 0;
      }
      if (oppBlue > 1) {
        nextBlue = Math.max(0, Math.min(oppBlue - 1, cfg.maxBlueBet, botInv.blue, Math.max(1, Math.floor(oppBlue * underbidPct))));
      } else {
        nextBlue = 0;
      }
    }

    const check = store.validateEscrowStake(botSide.username, nextItems, nextGold, nextBlue);
    if ('error' in check && check.error) {
      // Fallback safe stake (0 items, clamped coins)
      nextItems = [];
      nextGold = Math.min(nextGold, botInv.gold);
      nextBlue = Math.min(nextBlue, botInv.blue);
    } else {
      nextItems = check.items || [];
      nextGold = check.gold || 0;
      nextBlue = check.blue || 0;
    }

    const changedStake =
      botSide.gold !== nextGold ||
      botSide.blue !== nextBlue ||
      botSide.items.length !== nextItems.length ||
      botSide.items.some((it, idx) => it.id !== nextItems[idx]?.id);

    botSide.items = nextItems;
    botSide.gold = nextGold;
    botSide.blue = nextBlue;

    // In CoinFlip, wait for player to place > 0 wager before readying
    const totalPot = oppGold + oppBlue + oppItems.length + nextGold + nextBlue + nextItems.length;
    const shouldReady = table.gameKind !== 'coinflip' || totalPot > 0;
    const changedReady = botSide.accepted !== shouldReady;
    botSide.accepted = shouldReady;

    if (changedStake || changedReady) {
      if (changedStake) {
        logBot(
          `mg-${table.gameKind}`,
          botSide.username,
          table.gameKind,
          'in_table',
          'wagered',
          MINIGAME_DISPLAY[table.gameKind],
          `[${profile}] Wagered ${nextGold}g ${nextBlue}b & ${nextItems.length} item(s) vs ${oppSide.username} (${oppGold}g ${oppBlue}b & ${oppItems.length} item(s))`,
        );
      }
      syncMiniGameTable(table.tableId);
      tryStartMiniGameTableIfBothReady(table);
    }
  }

  function scheduleBotStakeEvaluation(tableId: string) {
    scheduleTask(`mg:stake:${tableId}`, 650, () => {
      evaluateBotTableStake(tableId);
    });
  }

  // ---------- BOARD AI LOGIC FOR ALL MINIGAMES ----------
  function pickTicTacToeMove(b: TicTacToeBoardState, botRole: 'heads' | 'tails'): number | null {
    const oppRole: 'heads' | 'tails' = botRole === 'heads' ? 'tails' : 'heads';
    const open = b.cells.map((v, i) => (v === null ? i : -1)).filter(i => i >= 0);
    if (open.length === 0) return null;

    if (open.length === 9) {
      const openings = [4, 0, 2, 6, 8];
      return openings[Math.floor(Math.random() * openings.length)];
    }

    const qInit = {
      heads: [...(b.moveQueues?.heads || [])],
      tails: [...(b.moveQueues?.tails || [])],
    };

    function checkWinner(cells: Array<'heads' | 'tails' | null>): 'heads' | 'tails' | null {
      for (const line of TTT_LINES) {
        const [a, b1, c] = line;
        if (cells[a] && cells[a] === cells[b1] && cells[a] === cells[c]) return cells[a];
      }
      return null;
    }

    function simPlace(
      cells: Array<'heads' | 'tails' | null>,
      queues: { heads: number[]; tails: number[] },
      role: 'heads' | 'tails',
      idx: number,
    ): { removed: number | null } {
      let removed: number | null = null;
      const q = queues[role];
      if (q.length >= 3) {
        const r = q.shift();
        if (typeof r === 'number' && cells[r] === role) {
          cells[r] = null;
          removed = r;
        }
      }
      q.push(idx);
      cells[idx] = role;
      return { removed };
    }

    function simUndo(
      cells: Array<'heads' | 'tails' | null>,
      queues: { heads: number[]; tails: number[] },
      role: 'heads' | 'tails',
      idx: number,
      removed: number | null,
    ) {
      cells[idx] = null;
      queues[role].pop();
      if (removed !== null) {
        queues[role].unshift(removed);
        cells[removed] = role;
      }
    }

    function minimax(
      cells: Array<'heads' | 'tails' | null>,
      queues: { heads: number[]; tails: number[] },
      depth: number,
      isMaximizing: boolean,
      alpha: number,
      beta: number,
    ): number {
      const winner = checkWinner(cells);
      if (winner === botRole) return 20 - depth;
      if (winner === oppRole) return depth - 20;
      if (depth >= 4) return 0;

      const role = isMaximizing ? botRole : oppRole;
      if (isMaximizing) {
        let best = -1000;
        for (let i = 0; i < 9; i++) {
          if (cells[i] === null) {
            const { removed } = simPlace(cells, queues, role, i);
            const val = minimax(cells, queues, depth + 1, false, alpha, beta);
            simUndo(cells, queues, role, i, removed);
            if (val > best) best = val;
            if (best > alpha) alpha = best;
            if (beta <= alpha) break;
          }
        }
        return best === -1000 ? 0 : best;
      } else {
        let best = 1000;
        for (let i = 0; i < 9; i++) {
          if (cells[i] === null) {
            const { removed } = simPlace(cells, queues, role, i);
            const val = minimax(cells, queues, depth + 1, true, alpha, beta);
            simUndo(cells, queues, role, i, removed);
            if (val < best) best = val;
            if (best < beta) beta = best;
            if (beta <= alpha) break;
          }
        }
        return best === 1000 ? 0 : best;
      }
    }

    let bestScore = -1000;
    let bestMoves: number[] = [];
    const boardCopy = [...b.cells];
    const queuesCopy = { heads: [...qInit.heads], tails: [...qInit.tails] };
    const orderedOpen = [...open].sort((a, b2) => {
      const w = (idx: number) => (idx === 4 ? 3 : idx === 0 || idx === 2 || idx === 6 || idx === 8 ? 2 : 1);
      return w(b2) - w(a);
    });
    for (const idx of orderedOpen) {
      const { removed } = simPlace(boardCopy, queuesCopy, botRole, idx);
      const score = minimax(boardCopy, queuesCopy, 0, false, -1000, 1000);
      simUndo(boardCopy, queuesCopy, botRole, idx, removed);
      if (score > bestScore) {
        bestScore = score;
        bestMoves = [idx];
      } else if (score === bestScore) {
        bestMoves.push(idx);
      }
    }
    return bestMoves[0] ?? open[0];
  }

  function countBoxFilledEdgesFromArrays(
    hEdges: Array<'heads' | 'tails' | null>,
    vEdges: Array<'heads' | 'tails' | null>,
    r: number,
    c: number,
  ): number {
    let cnt = 0;
    if (hEdges[r * 3 + c] !== null) cnt++;
    if (hEdges[(r + 1) * 3 + c] !== null) cnt++;
    if (vEdges[r * 4 + c] !== null) cnt++;
    if (vEdges[r * 4 + c + 1] !== null) cnt++;
    return cnt;
  }

  function simulateGreedyChainGain(
    hEdgesSrc: Array<'heads' | 'tails' | null>,
    vEdgesSrc: Array<'heads' | 'tails' | null>,
    moveType: 'h' | 'v',
    moveIdx: number,
  ): number {
    const h = [...hEdgesSrc];
    const v = [...vEdgesSrc];
    if (moveType === 'h') h[moveIdx] = 'heads';
    else v[moveIdx] = 'heads';

    let oppGain = 0;
    let progress = true;
    while (progress) {
      progress = false;
      for (let r = 0; r < 3; r++) {
        for (let c = 0; c < 3; c++) {
          if (countBoxFilledEdgesFromArrays(h, v, r, c) === 3) {
            if (h[r * 3 + c] === null) h[r * 3 + c] = 'tails';
            else if (h[(r + 1) * 3 + c] === null) h[(r + 1) * 3 + c] = 'tails';
            else if (v[r * 4 + c] === null) v[r * 4 + c] = 'tails';
            else if (v[r * 4 + c + 1] === null) v[r * 4 + c + 1] = 'tails';
            oppGain += 1;
            progress = true;
          }
        }
      }
    }
    return oppGain;
  }

  function pickDotsAndBoxesMove(b: DotsAndBoxesBoardState): { edgeType: 'h' | 'v'; index: number } | null {
    const candidates: Array<{
      edgeType: 'h' | 'v';
      index: number;
      completes: number;
      creates3: number;
      touches1Or0: number;
    }> = [];

    for (let i = 0; i < 12; i++) {
      if (b.hEdges[i] === null) {
        const r = Math.floor(i / 3);
        const c = i % 3;
        let completes = 0;
        let creates3 = 0;
        let touches1Or0 = 0;
        if (r > 0) {
          const prev = countBoxFilledEdgesFromArrays(b.hEdges, b.vEdges, r - 1, c);
          if (prev === 3) completes++;
          else if (prev === 2) creates3++;
          else touches1Or0++;
        }
        if (r < 3) {
          const next = countBoxFilledEdgesFromArrays(b.hEdges, b.vEdges, r, c);
          if (next === 3) completes++;
          else if (next === 2) creates3++;
          else touches1Or0++;
        }
        candidates.push({ edgeType: 'h', index: i, completes, creates3, touches1Or0 });
      }
      if (b.vEdges[i] === null) {
        const r = Math.floor(i / 4);
        const c = i % 4;
        let completes = 0;
        let creates3 = 0;
        let touches1Or0 = 0;
        if (c > 0) {
          const prev = countBoxFilledEdgesFromArrays(b.hEdges, b.vEdges, r, c - 1);
          if (prev === 3) completes++;
          else if (prev === 2) creates3++;
          else touches1Or0++;
        }
        if (c < 3) {
          const next = countBoxFilledEdgesFromArrays(b.hEdges, b.vEdges, r, c);
          if (next === 3) completes++;
          else if (next === 2) creates3++;
          else touches1Or0++;
        }
        candidates.push({ edgeType: 'v', index: i, completes, creates3, touches1Or0 });
      }
    }
    if (candidates.length === 0) return null;

    const scorers = candidates.filter(m => m.completes > 0);
    const safe = candidates.filter(m => m.completes === 0 && m.creates3 === 0);

    // Double-Cross tactic: when NO safe moves remain and we have a 2-box chain closing right now
    // while other unclaimed boxes remain, consider giving up 2 boxes to force opponent to open a bigger chain.
    if (scorers.length > 0 && safe.length === 0) {
      let threeSidedBoxes = 0;
      let totalRemainingBoxes = 0;
      for (let r = 0; r < 3; r++) {
        for (let c = 0; c < 3; c++) {
          const cnt = countBoxFilledEdgesFromArrays(b.hEdges, b.vEdges, r, c);
          if (cnt < 4) totalRemainingBoxes++;
          if (cnt === 3) threeSidedBoxes++;
        }
      }
      // When exactly 1 three-sided box is exposed and taking it would force us to sacrifice a huge chain next:
      if (threeSidedBoxes === 1 && totalRemainingBoxes >= 5) {
        const s = scorers[0];
        const chainIfTaken = simulateGreedyChainGain(b.hEdges, b.vEdges, s.edgeType, s.index);
        // If taking s leaves us forced to open a >= 3 box chain immediately, check if we can double-cross inside a 2-box chain
        if (chainIfTaken <= 2) {
          const doubleCross = candidates.find(m => m.completes === 0 && m.creates3 >= 1 && simulateGreedyChainGain(b.hEdges, b.vEdges, m.edgeType, m.index) <= 2);
          if (doubleCross && totalRemainingBoxes - 2 >= 3) {
            return { edgeType: doubleCross.edgeType, index: doubleCross.index };
          }
        }
      }
    }

    if (scorers.length > 0) {
      scorers.sort((a, b2) => b2.completes - a.completes);
      return { edgeType: scorers[0].edgeType, index: scorers[0].index };
    }

    if (safe.length > 0) {
      // Pick safe moves that keep flexibility (prefer boxes with 0 edges over 1 edge)
      safe.sort((a, b2) => b2.touches1Or0 - a.touches1Or0);
      const topScore = safe[0].touches1Or0;
      const topSafe = safe.filter(m => m.touches1Or0 === topScore);
      const pick = topSafe[Math.floor(Math.random() * topSafe.length)];
      return { edgeType: pick.edgeType, index: pick.index };
    }

    // No safe moves & no current captures -> MUST open a chain for opponent: ALWAYS sacrifice the SHORTEST chain!
    let bestSacrifice = candidates[0];
    let minOppGain = Infinity;
    for (const m of candidates) {
      const gain = simulateGreedyChainGain(b.hEdges, b.vEdges, m.edgeType, m.index);
      if (gain < minOppGain) {
        minOppGain = gain;
        bestSacrifice = m;
      }
    }
    return { edgeType: bestSacrifice.edgeType, index: bestSacrifice.index };
  }

  // ---------- STRATEGIC NINE MEN'S MORRIS (MILLS) ALPHA-BETA ENGINE ----------
  function millsScoreBoard(
    nodes: Array<'heads' | 'tails' | null>,
    toPlace: { heads: number; tails: number },
    myRole: 'heads' | 'tails',
    oppRole: 'heads' | 'tails',
  ): number {
    const myPieces = countMillsPieces(nodes, myRole);
    const oppPieces = countMillsPieces(nodes, oppRole);

    if (toPlace[oppRole] === 0 && oppPieces < 3) return 20000;
    if (toPlace[myRole] === 0 && myPieces < 3) return -20000;

    let score = (myPieces - oppPieces) * 340;

    let myMobility = 0;
    let oppMobility = 0;
    for (let i = 0; i < 24; i++) {
      const owner = nodes[i];
      if (!owner) continue;
      const isHub = i === 9 || i === 11 || i === 13 || i === 15;
      const isCross = i === 1 || i === 3 || i === 5 || i === 7 || i === 17 || i === 19 || i === 21 || i === 23;
      const adjEmpty = (MILLS_ADJ[i] || []).filter(nb => nodes[nb] === null).length;
      if (owner === myRole) {
        myMobility += adjEmpty;
        if (isHub) score += 24;
        else if (isCross) score += 12;
        score += adjEmpty * 9;
      } else {
        oppMobility += adjEmpty;
        if (isHub) score -= 24;
        else if (isCross) score -= 12;
        score -= adjEmpty * 9;
      }
    }

    if (toPlace[oppRole] === 0 && oppPieces > 3 && oppMobility === 0) return 19500;
    if (toPlace[myRole] === 0 && myPieces > 3 && myMobility === 0) return -19500;

    let myOpenTwos = 0;
    let oppOpenTwos = 0;
    let myCompleteMills = 0;
    let oppCompleteMills = 0;
    for (const line of MILLS_LINES) {
      let mc = 0;
      let oc = 0;
      let emptyIdx = -1;
      for (const idx of line) {
        if (nodes[idx] === myRole) mc++;
        else if (nodes[idx] === oppRole) oc++;
        else emptyIdx = idx;
      }
      if (mc === 3) {
        myCompleteMills++;
        score += 110;
        // Seesaw / double-mill potential: empty adjacent outside line next to a mill piece
        if (
          line.some(mIdx =>
            (MILLS_ADJ[mIdx] || []).some(nb => !line.includes(nb) && nodes[nb] === null && (MILLS_ADJ[nb] || []).some(x => x !== mIdx && nodes[x] === myRole)),
          )
        ) {
          score += 95;
        }
      } else if (oc === 3) {
        oppCompleteMills++;
        score -= 115;
      } else if (mc === 2 && oc === 0) {
        myOpenTwos++;
        score += 62;
        if (emptyIdx >= 0 && (MILLS_ADJ[emptyIdx] || []).some(nb => !line.includes(nb) && nodes[nb] === myRole)) {
          score += 90;
        }
      } else if (oc === 2 && mc === 0) {
        oppOpenTwos++;
        score -= 70;
        if (emptyIdx >= 0 && (MILLS_ADJ[emptyIdx] || []).some(nb => !line.includes(nb) && nodes[nb] === oppRole)) {
          score -= 105;
        }
      } else if (mc === 1 && oc === 2) {
        score += 42;
      } else if (oc === 1 && mc === 2) {
        score -= 36;
      }
    }
    if (myOpenTwos >= 2) score += 130;
    if (oppOpenTwos >= 2) score -= 145;
    if (myCompleteMills >= 2) score += 110;
    if (oppCompleteMills >= 2) score -= 120;

    return score;
  }

  function pickBestMillsCaptureTarget(
    nodes: Array<'heads' | 'tails' | null>,
    toPlace: { heads: number; tails: number },
    scorerRole: 'heads' | 'tails',
    targetRole: 'heads' | 'tails',
  ): number | null {
    const oppHasNonMill = nodes.some((n, i) => n === targetRole && !isNodeInMill(nodes, i, targetRole));
    const targets: number[] = [];
    for (let i = 0; i < 24; i++) {
      if (nodes[i] === targetRole && (!oppHasNonMill || !isNodeInMill(nodes, i, targetRole))) {
        targets.push(i);
      }
    }
    if (targets.length === 0) return null;

    let bestTarget = targets[0];
    let bestVal = -Infinity;
    for (const t of targets) {
      nodes[t] = null;
      let val = millsScoreBoard(nodes, toPlace, scorerRole, targetRole);
      for (const line of MILLS_LINES) {
        if (line.includes(t)) {
          const oppCnt = line.filter(idx => idx !== t && nodes[idx] === targetRole).length;
          const myCnt = line.filter(idx => idx !== t && nodes[idx] === scorerRole).length;
          if (oppCnt === 2 && myCnt === 0) val += 175;
          else if (oppCnt === 1 && myCnt === 0) val += 40;
        }
      }
      if (t === 9 || t === 11 || t === 13 || t === 15) val += 35;
      nodes[t] = targetRole;
      if (val > bestVal) {
        bestVal = val;
        bestTarget = t;
      }
    }
    return bestTarget;
  }

  function orderPlaceCandidates(
    nodes: Array<'heads' | 'tails' | null>,
    role: 'heads' | 'tails',
    opp: 'heads' | 'tails',
  ): number[] {
    const scored: Array<{ idx: number; prio: number }> = [];
    for (let i = 0; i < 24; i++) {
      if (nodes[i] !== null) continue;
      let prio = 0;
      if (i === 9 || i === 11 || i === 13 || i === 15) prio += 18;
      else if (i === 1 || i === 3 || i === 5 || i === 7 || i === 17 || i === 19 || i === 21 || i === 23) prio += 10;
      nodes[i] = role;
      if (isNodeInMill(nodes, i, role)) prio += 500;
      nodes[i] = null;
      nodes[i] = opp;
      if (isNodeInMill(nodes, i, opp)) prio += 320;
      nodes[i] = null;
      for (const line of MILLS_LINES) {
        if (!line.includes(i)) continue;
        const mc = line.filter(x => nodes[x] === role).length;
        const oc = line.filter(x => nodes[x] === opp).length;
        if (mc === 1 && oc === 0) prio += 45;
      }
      scored.push({ idx: i, prio });
    }
    scored.sort((a, b) => b.prio - a.prio);
    return scored.map(s => s.idx);
  }

  function orderMoveCandidates(
    nodes: Array<'heads' | 'tails' | null>,
    role: 'heads' | 'tails',
    opp: 'heads' | 'tails',
  ): Array<{ from: number; to: number; makesMill: boolean }> {
    const cnt = countMillsPieces(nodes, role);
    const canFly = cnt <= 3;
    const empties = nodes.map((v, i) => (v === null ? i : -1)).filter(i => i >= 0);
    const out: Array<{ from: number; to: number; makesMill: boolean; prio: number }> = [];

    for (let from = 0; from < 24; from++) {
      if (nodes[from] !== role) continue;
      const targets = canFly ? empties : (MILLS_ADJ[from] || []).filter(nb => nodes[nb] === null);
      for (const to of targets) {
        nodes[from] = null;
        nodes[to] = role;
        const makesMill = isNodeInMill(nodes, to, role);
        let prio = makesMill ? 400 : 0;
        if (to === 9 || to === 11 || to === 13 || to === 15) prio += 15;
        nodes[to] = null;
        nodes[from] = role;
        // Check if destination blocks an opponent active 2-in-a-row
        nodes[to] = opp;
        if (isNodeInMill(nodes, to, opp)) prio += 120;
        nodes[to] = null;
        out.push({ from, to, makesMill, prio });
      }
    }
    out.sort((a, b) => b.prio - a.prio);
    return out.map(({ from, to, makesMill }) => ({ from, to, makesMill }));
  }

  function millsAlphaBeta(
    nodes: Array<'heads' | 'tails' | null>,
    toPlace: { heads: number; tails: number },
    turn: 'heads' | 'tails',
    depth: number,
    alpha: number,
    beta: number,
    deadline: number,
  ): number {
    const opp: 'heads' | 'tails' = turn === 'heads' ? 'tails' : 'heads';
    const turnCount = countMillsPieces(nodes, turn);
    const oppCount = countMillsPieces(nodes, opp);

    if (toPlace[turn] === 0 && turnCount < 3) return -20000 - depth * 50;
    if (toPlace[opp] === 0 && oppCount < 3) return 20000 + depth * 50;
    if (depth <= 0 || Date.now() >= deadline) {
      return millsScoreBoard(nodes, toPlace, turn, opp);
    }

    if (toPlace[turn] > 0) {
      const candidates = orderPlaceCandidates(nodes, turn, opp).slice(0, depth >= 3 ? 12 : 10);
      if (candidates.length === 0) return millsScoreBoard(nodes, toPlace, turn, opp);
      let best = -Infinity;
      for (const idx of candidates) {
        nodes[idx] = turn;
        const nextToPlace = { ...toPlace, [turn]: toPlace[turn] - 1 };
        let capNode: number | null = null;
        if (isNodeInMill(nodes, idx, turn)) {
          capNode = pickBestMillsCaptureTarget(nodes, nextToPlace, turn, opp);
          if (capNode !== null) nodes[capNode] = null;
        }
        const val = -millsAlphaBeta(nodes, nextToPlace, opp, depth - 1, -beta, -alpha, deadline);
        if (capNode !== null) nodes[capNode] = opp;
        nodes[idx] = null;
        if (val > best) best = val;
        if (val > alpha) alpha = val;
        if (alpha >= beta) break;
      }
      return best;
    }

    const moves = orderMoveCandidates(nodes, turn, opp).slice(0, 18);
    if (moves.length === 0) return -19500 - depth * 40;
    let best = -Infinity;
    for (const mv of moves) {
      nodes[mv.from] = null;
      nodes[mv.to] = turn;
      let capNode: number | null = null;
      if (mv.makesMill) {
        capNode = pickBestMillsCaptureTarget(nodes, toPlace, turn, opp);
        if (capNode !== null) nodes[capNode] = null;
      }
      const val = -millsAlphaBeta(nodes, toPlace, opp, depth - 1, -beta, -alpha, deadline);
      if (capNode !== null) nodes[capNode] = opp;
      nodes[mv.to] = null;
      nodes[mv.from] = turn;
      if (val > best) best = val;
      if (val > alpha) alpha = val;
      if (alpha >= beta) break;
    }
    return best;
  }

  function executeBotMiniGameMove(tableId: string) {
    const table = miniGameTables.get(tableId);
    if (!table || table.status !== 'playing' || table.playAgainPrompt) return;

    const myRole = getTableBotRole(table);
    if (!myRole) return;
    const oppRole: 'heads' | 'tails' = myRole === 'heads' ? 'tails' : 'heads';

    // --- 1) INFINITY TIC-TAC-TOE (FIFO 3 marks per player) ---
    if (table.gameKind === 'tictactoe' && table.tttBoard) {
      const b = table.tttBoard;
      if (b.turn !== myRole) return;
      const idx = pickTicTacToeMove(b, myRole);
      if (idx === null) return;
      if (!b.moveQueues) b.moveQueues = { heads: [], tails: [] };
      b.infinity = true;
      const q = b.moveQueues[myRole];
      if (q.length >= 3) {
        const removedIdx = q.shift();
        if (typeof removedIdx === 'number' && b.cells[removedIdx] === myRole) {
          b.cells[removedIdx] = null;
        }
      }
      q.push(idx);
      b.cells[idx] = myRole;
      const wonLine = TTT_LINES.find(line => line.every(i => b.cells[i] === myRole)) || null;
      if (wonLine) {
        b.winLine = wonLine;
        finishMiniGameTable(table, myRole, `∞⭕❌ ${table[myRole].username} won Infinity Tic-Tac-Toe!`);
        onMiniGameTableUpdated(table.tableId);
        return;
      }
      b.turn = oppRole;
      syncMiniGameTable(table.tableId);
      return;
    }

    // --- 2) DOTS & BOXES ---
    if (table.gameKind === 'dotsandboxes' && table.dabBoard) {
      const b = table.dabBoard;
      if (b.turn !== myRole) return;
      const mv = pickDotsAndBoxesMove(b);
      if (!mv) {
        const winner: 'heads' | 'tails' | 'draw' =
          b.scores.heads > b.scores.tails ? 'heads' : b.scores.tails > b.scores.heads ? 'tails' : 'draw';
        finishMiniGameTable(
          table,
          winner,
          winner === 'draw'
            ? '🔲 Dots & Boxes ended in a Draw!'
            : `🔲 ${table[winner].username} won Dots & Boxes (${b.scores.heads}-${b.scores.tails})!`,
        );
        onMiniGameTableUpdated(table.tableId);
        return;
      }
      if (mv.edgeType === 'h') b.hEdges[mv.index] = myRole;
      else b.vEdges[mv.index] = myRole;

      let claimedAny = false;
      for (let r = 0; r < 3; r++) {
        for (let c = 0; c < 3; c++) {
          const bi = r * 3 + c;
          if (b.boxes[bi] === null) {
            const top = b.hEdges[r * 3 + c] !== null;
            const bot = b.hEdges[(r + 1) * 3 + c] !== null;
            const left = b.vEdges[r * 4 + c] !== null;
            const right = b.vEdges[r * 4 + c + 1] !== null;
            if (top && bot && left && right) {
              b.boxes[bi] = myRole;
              b.scores[myRole] += 1;
              claimedAny = true;
            }
          }
        }
      }

      if (b.scores.heads + b.scores.tails >= 9) {
        if (b.scores.heads > b.scores.tails) {
          finishMiniGameTable(table, 'heads', `🔲 ${table.heads.username} won Dots & Boxes (${b.scores.heads}-${b.scores.tails})!`);
        } else {
          finishMiniGameTable(table, 'tails', `🔲 ${table.tails.username} won Dots & Boxes (${b.scores.tails}-${b.scores.heads})!`);
        }
        onMiniGameTableUpdated(table.tableId);
        return;
      }
      if (!claimedAny) b.turn = oppRole;
      syncMiniGameTable(table.tableId);
      if (claimedAny) scheduleBotMoveIfNeeded(table.tableId);
      return;
    }

    // --- 3) NINE MEN'S MORRIS (MILLS) ---
    if (table.gameKind === 'mills' && table.millsBoard) {
      const b = table.millsBoard;
      if (b.turn !== myRole) return;

      try {
        if (b.toPlace.heads === 0 && b.toPlace.tails === 0) {
          b.phase = 'moving';
        }

        if (b.mustCapture) {
          const bestTarget = pickBestMillsCaptureTarget(b.nodes, b.toPlace, myRole, oppRole);
          if (bestTarget === null) {
            b.mustCapture = false;
            b.selectedNode = null;
            const oppCount = countMillsPieces(b.nodes, oppRole);
            if (b.toPlace[oppRole] === 0 && oppCount < 3) {
              finishMiniGameTable(table, myRole, `♟️ ${table[myRole].username} won Mills!`);
              onMiniGameTableUpdated(table.tableId);
              return;
            }
            b.turn = oppRole;
            syncMiniGameTable(table.tableId);
            onMiniGameTableUpdated(table.tableId);
            return;
          }

          b.nodes[bestTarget] = null;
          b.mustCapture = false;
          b.selectedNode = null;
          if (b.toPlace.heads === 0 && b.toPlace.tails === 0) b.phase = 'moving';
          b.lastActionText = `${table[myRole].username} captured piece #${bestTarget + 1}!`;

          const oppCount = countMillsPieces(b.nodes, oppRole);
          if ((b.toPlace[oppRole] === 0 && oppCount < 3) || !playerHasMillsLegalMove(b, oppRole)) {
            finishMiniGameTable(table, myRole, `♟️ ${table[myRole].username} won Mills!`);
            onMiniGameTableUpdated(table.tableId);
            return;
          }
          b.turn = oppRole;
          syncMiniGameTable(table.tableId);
          onMiniGameTableUpdated(table.tableId);
          return;
        }

        const deadline = Date.now() + 36;
        const simNodes = [...b.nodes];

        if (b.toPlace[myRole] > 0) {
          const candidates = orderPlaceCandidates(simNodes, myRole, oppRole);
          if (candidates.length === 0) {
            b.toPlace[myRole] = 0;
            if (b.toPlace.heads === 0 && b.toPlace.tails === 0) b.phase = 'moving';
          } else {
            let bestNode = candidates[0];
            let bestScore = -Infinity;
            const depth = candidates.length <= 10 ? 3 : 2;
            for (const n of candidates) {
              simNodes[n] = myRole;
              const simToPlace = { ...b.toPlace, [myRole]: b.toPlace[myRole] - 1 };
              let capNode: number | null = null;
              if (isNodeInMill(simNodes, n, myRole)) {
                capNode = pickBestMillsCaptureTarget(simNodes, simToPlace, myRole, oppRole);
                if (capNode !== null) simNodes[capNode] = null;
              }
              const score = -millsAlphaBeta(simNodes, simToPlace, oppRole, depth, -999999, 999999, deadline);
              if (capNode !== null) simNodes[capNode] = oppRole;
              simNodes[n] = null;
              if (score > bestScore) {
                bestScore = score;
                bestNode = n;
              }
            }

            b.nodes[bestNode] = myRole;
            b.toPlace[myRole] -= 1;
            if (b.toPlace.heads === 0 && b.toPlace.tails === 0) b.phase = 'moving';

            if (isNodeInMill(b.nodes, bestNode, myRole)) {
              b.mustCapture = true;
              b.lastActionText = `MILL formed by ${table[myRole].username}! Removing a piece...`;
              syncMiniGameTable(table.tableId);
              scheduleBotMoveIfNeeded(table.tableId);
              return;
            }
            b.lastActionText = `${table[myRole].username} placed at #${bestNode + 1}`;
            if (!playerHasMillsLegalMove(b, oppRole)) {
              finishMiniGameTable(table, myRole, `♟️ ${table[myRole].username} won Mills (no legal moves left)!`);
              onMiniGameTableUpdated(table.tableId);
              return;
            }
            b.turn = oppRole;
            syncMiniGameTable(table.tableId);
            onMiniGameTableUpdated(table.tableId);
            return;
          }
        }

        // Moving phase (Alpha-Beta depth 3, depth 4 when concise)
        const moves = orderMoveCandidates(simNodes, myRole, oppRole);
        if (moves.length === 0) {
          finishMiniGameTable(table, oppRole, `♟️ ${table[oppRole].username} won Mills (opponent has no legal moves)!`);
          onMiniGameTableUpdated(table.tableId);
          return;
        }

        const searchDepth = moves.length <= 12 ? 3 : 2;
        let picked = moves[0];
        let bestScore = -Infinity;
        for (const mv of moves) {
          simNodes[mv.from] = null;
          simNodes[mv.to] = myRole;
          let capNode: number | null = null;
          if (mv.makesMill) {
            capNode = pickBestMillsCaptureTarget(simNodes, b.toPlace, myRole, oppRole);
            if (capNode !== null) simNodes[capNode] = null;
          }
          const score = -millsAlphaBeta(simNodes, b.toPlace, oppRole, searchDepth, -999999, 999999, deadline);
          if (capNode !== null) simNodes[capNode] = oppRole;
          simNodes[mv.to] = null;
          simNodes[mv.from] = myRole;
          if (score > bestScore) {
            bestScore = score;
            picked = mv;
          }
        }

        b.nodes[picked.from] = null;
        b.nodes[picked.to] = myRole;
        b.selectedNode = null;
        if (picked.makesMill) {
          b.mustCapture = true;
          b.lastActionText = `MILL formed by ${table[myRole].username}! Removing a piece...`;
          syncMiniGameTable(table.tableId);
          scheduleBotMoveIfNeeded(table.tableId);
          return;
        }
        b.lastActionText = `${table[myRole].username} moved #${picked.from + 1} → #${picked.to + 1}`;
        if (!playerHasMillsLegalMove(b, oppRole)) {
          finishMiniGameTable(table, myRole, `♟️ ${table[myRole].username} won Mills (opponent blocked)!`);
          onMiniGameTableUpdated(table.tableId);
          return;
        }
        b.turn = oppRole;
        syncMiniGameTable(table.tableId);
        onMiniGameTableUpdated(table.tableId);
        return;
      } catch (err) {
        console.error('[botsEngine] mills bot move recovery:', err);
        b.mustCapture = false;
        b.selectedNode = null;
        b.turn = oppRole;
        syncMiniGameTable(table.tableId);
        onMiniGameTableUpdated(table.tableId);
        return;
      }
    }

    // --- 4) ROCK-PAPER-SCISSORS (Markov Transition & Outcome-Shift Predictor Bot) ---
    if (table.gameKind === 'rps' && table.rpsBoard) {
      const b: RpsBoardState = table.rpsBoard;
      if (b.picks[myRole] !== null) return;
      const choices: RpsChoice[] = ['rock', 'paper', 'scissors'];
      const counterTo: Record<RpsChoice, RpsChoice> = {
        rock: 'paper',
        paper: 'scissors',
        scissors: 'rock',
      };

      const oppChoices = b.history
        .map(h => (oppRole === 'heads' ? h.headsChoice : h.tailsChoice))
        .filter((c): c is RpsChoice => c === 'rock' || c === 'paper' || c === 'scissors');

      let botPick: RpsChoice;
      if (oppChoices.length === 0) {
        // Round 1: slight bias toward paper/scissors against common rock openers, randomized
        const r = Math.random();
        botPick = r < 0.44 ? 'paper' : r < 0.8 ? 'scissors' : 'rock';
      } else {
        const scoreOppPred: Record<RpsChoice, number> = { rock: 0, paper: 0, scissors: 0 };
        const lastOppPick = oppChoices[oppChoices.length - 1];
        const lastRound = b.history[b.history.length - 1];

        // 1. Overall frequency distribution
        for (const c of oppChoices) scoreOppPred[c] += 1;

        // 2. First-order Markov transition from lastOppPick
        for (let i = 0; i < oppChoices.length - 1; i++) {
          if (oppChoices[i] === lastOppPick) {
            scoreOppPred[oppChoices[i + 1]] += 2.2;
          }
        }

        // 3. Win-Stay / Lose-Shift psychology heuristic
        if (lastRound.winner === oppRole) {
          scoreOppPred[lastOppPick] += 1.6;
        } else if (lastRound.winner === myRole) {
          const myPrev = (myRole === 'heads' ? lastRound.headsChoice : lastRound.tailsChoice) || 'rock';
          scoreOppPred[counterTo[myPrev]] += 1.6;
        } else {
          const cycle: Record<RpsChoice, RpsChoice> = { rock: 'paper', paper: 'scissors', scissors: 'rock' };
          scoreOppPred[cycle[lastOppPick]] += 1.2;
        }

        // Pick highest predicted opponent choice and counter it
        let predicted: RpsChoice = choices[0];
        let bestP = -1;
        for (const c of choices) {
          if (scoreOppPred[c] > bestP) {
            bestP = scoreOppPred[c];
            predicted = c;
          }
        }
        botPick = counterTo[predicted];
      }
      b.picks[myRole] = botPick;

      const hPick = b.picks.heads as RpsChoice | null;
      const tPick = b.picks.tails as RpsChoice | null;
      if (hPick && tPick) {
        let roundWinner: 'heads' | 'tails' | 'draw' = 'draw';
        if (hPick !== tPick) {
          const headsWins =
            (hPick === 'rock' && tPick === 'scissors') ||
            (hPick === 'paper' && tPick === 'rock') ||
            (hPick === 'scissors' && tPick === 'paper');
          roundWinner = headsWins ? 'heads' : 'tails';
        }
        b.history.push({
          round: b.round,
          headsChoice: hPick,
          tailsChoice: tPick,
          winner: roundWinner,
        });
        if (roundWinner === 'heads') b.scores.heads += 1;
        else if (roundWinner === 'tails') b.scores.tails += 1;
        b.picks = { heads: null, tails: null };

        if (b.scores.heads >= 2) {
          finishMiniGameTable(table, 'heads', `✊✋✌️ ${table.heads.username} won Rock-Paper-Scissors (${b.scores.heads}-${b.scores.tails})!`);
          onMiniGameTableUpdated(table.tableId);
          return;
        }
        if (b.scores.tails >= 2) {
          finishMiniGameTable(table, 'tails', `✊✋✌️ ${table.tails.username} won Rock-Paper-Scissors (${b.scores.tails}-${b.scores.heads})!`);
          onMiniGameTableUpdated(table.tableId);
          return;
        }
        if (roundWinner !== 'draw') b.round += 1;
        syncMiniGameTable(table.tableId);
        scheduleBotMoveIfNeeded(table.tableId);
      } else {
        syncMiniGameTable(table.tableId);
      }
    }
  }

  function scheduleBotMoveIfNeeded(tableId: string) {
    const table = miniGameTables.get(tableId);
    if (!table || table.status !== 'playing' || table.playAgainPrompt) return;
    const botRole = getTableBotRole(table);
    if (!botRole) return;

    let botNeedsTurn = false;
    if (table.gameKind === 'tictactoe' && table.tttBoard?.turn === botRole) botNeedsTurn = true;
    else if (table.gameKind === 'dotsandboxes' && table.dabBoard?.turn === botRole) botNeedsTurn = true;
    else if (table.gameKind === 'mills' && table.millsBoard?.turn === botRole) botNeedsTurn = true;
    else if (table.gameKind === 'rps' && table.rpsBoard && table.rpsBoard.picks[botRole] === null) botNeedsTurn = true;

    if (botNeedsTurn) {
      scheduleTask(`mg:move:${tableId}`, 700, () => {
        executeBotMiniGameMove(tableId);
      });
    }
  }

  function onMiniGameTableUpdated(tableId: string) {
    const table = miniGameTables.get(tableId);
    if (!table) return;
    const botRole = getTableBotRole(table);
    if (!botRole) return;
    const oppRole: 'heads' | 'tails' = botRole === 'heads' ? 'tails' : 'heads';

    if (table.playAgainPrompt) {
      const cfg = store.getBotsConfig().minigames[table.gameKind];
      if (!table.playAgainReady[botRole] && table[oppRole].username) {
        scheduleTask(`mg:again:${tableId}`, 1300, () => {
          const cur = miniGameTables.get(tableId);
          if (!cur || !cur.playAgainPrompt) return;
          cur.playAgainReady[botRole] = true;
          if (cur.playAgainReady.heads && cur.playAgainReady.tails) {
            cur.status = 'open';
            cur.tttBoard = null;
            cur.dabBoard = null;
            cur.millsBoard = null;
            cur.rpsBoard = null;
            cur.postMatchSummary = null;
            cur.playAgainPrompt = false;
            cur.playAgainReady = { heads: false, tails: false };
            cur.starterRole = cur.starterRole === 'tails' ? 'heads' : 'tails';
            cur.matchNumber = (cur.matchNumber || 1) + 1;
            cur.heads.accepted = false;
            cur.tails.accepted = false;
            const nextStarterName =
              cur.starterRole === 'heads' ? cur.heads.username || 'Host' : cur.tails.username || 'Player 2';
            cur.chat.push({
              id: crypto.randomBytes(5).toString('hex'),
              username: 'SYSTEM',
              text: `${cur[botRole].username || cfg.botUsername} is ready for Match #${cur.matchNumber}! (${nextStarterName} moves first)`,
              isSystem: true,
              ts: Date.now(),
            });
            if (cur.chat.length > 50) cur.chat.shift();
          }
          syncMiniGameTable(cur.tableId);
          if (!cur.playAgainPrompt) {
            scheduleBotStakeEvaluation(cur.tableId);
          }
        });
      }
      return;
    }

    if (table.status === 'playing') {
      scheduleBotMoveIfNeeded(tableId);
    } else if (table.status === 'open') {
      scheduleBotStakeEvaluation(tableId);
    }
    emitAdminState();
  }

  function tryHandleMiniGameInvite(
    inviterUsername: string,
    targetUsername: string,
    gameKind: MiniGameKind,
    tableId?: string,
  ): { handled: boolean; error?: string; message?: string; tableId?: string } {
    const cfgMap = store.getBotsConfig().minigames;
    const targetLow = targetUsername.toLowerCase();

    let matchedKind: MiniGameKind | null = null;
    for (const k of MINIGAME_KINDS) {
      if (cfgMap[k].botUsername.toLowerCase() === targetLow) {
        matchedKind = k;
        break;
      }
    }
    if (!matchedKind) {
      // Also allow inviting any enabled Smart Bot to a mini-game!
      const smartMatch = getSmartBotsList().find(b => b.enabled && b.username.toLowerCase() === targetLow);
      if (!smartMatch) return { handled: false };
      let targetTable: ServerMiniGameTableLike | undefined = tableId ? miniGameTables.get(tableId) : undefined;
      if (!targetTable || targetTable.gameKind !== gameKind || targetTable.status === 'playing') {
        targetTable = [...miniGameTables.values()].find(
          t =>
            t.gameKind === gameKind &&
            t.status === 'open' &&
            (t.heads.username?.toLowerCase() === inviterUsername.toLowerCase() ||
              t.tails.username?.toLowerCase() === inviterUsername.toLowerCase()) &&
            (!t.heads.username || !t.tails.username),
        );
      }
      if (targetTable) {
        const sid = smartBotSocketId(smartMatch.id);
        removeSmartBotFromAllTables(smartMatch, targetTable.tableId);
        const botPub = store.ensureBotAccount(smartMatch.username, smartMatch.skin, 4200, 90);
        ensureBotStarterStock(botPub.username, 2);
        const role: 'heads' | 'tails' = !targetTable.heads.socketId ? 'heads' : 'tails';
        targetTable[role] = {
          socketId: sid,
          playerId: botPub.playerId,
          username: botPub.username,
          skin: botPub.skin,
          equipped: botPub.equipped,
          dog: botPub.dog?.equipped || 'none',
          items: [],
          gold: 0,
          blue: 0,
          accepted: false,
        };
        socketMiniGameTable.set(sid, { tableId: targetTable.tableId, role });
        const plazaDest = `plaza-${gameKind}` as SmartBotConfig['currentSector'];
        if (plazaDest === 'plaza-coinflip' || plazaDest === 'plaza-rps' || plazaDest === 'plaza-tictactoe') {
          moveSmartBotTo(smartMatch, plazaDest, false);
        }
        syncMiniGameTable(targetTable.tableId);
        scheduleBotStakeEvaluation(targetTable.tableId);
        logBot(smartMatch.id, smartMatch.username, gameKind, 'in_table', 'accepted invite', MINIGAME_DISPLAY[gameKind], `Joined ${inviterUsername}'s table ${targetTable.title}`);
        return {
          handled: true,
          tableId: targetTable.tableId,
          message: `${smartMatch.username} joined your ${MINIGAME_DISPLAY[gameKind]} table!`,
        };
      }
      const opened = openSmartBotMiniGameTable(smartMatch, gameKind);
      if (opened.ok && opened.tableId) {
        logBot(smartMatch.id, smartMatch.username, gameKind, 'in_table', 'accepted invite', MINIGAME_DISPLAY[gameKind], `Opened table for ${inviterUsername}`);
        return {
          handled: true,
          tableId: opened.tableId,
          message: `${smartMatch.username} moved to ${MINIGAME_DISPLAY[gameKind]} and opened a table!`,
        };
      }
      return { handled: true, error: opened.error || `${smartMatch.username} could not join right now.` };
    }

    const cfg = cfgMap[matchedKind];
    if (matchedKind !== gameKind) {
      return { handled: true, error: `${cfg.botUsername} only plays ${MINIGAME_DISPLAY[matchedKind]}!` };
    }
    if (!cfg.enabled) {
      return { handled: true, error: `${cfg.botUsername} is currently offline.` };
    }
    if (!cfg.autoAcceptInvites) {
      return { handled: true, error: `${cfg.botUsername} is currently ignoring invites (Admin setting).` };
    }

    // Find inviter's open table if tableId not explicitly supplied
    let targetTable: ServerMiniGameTableLike | undefined = tableId ? miniGameTables.get(tableId) : undefined;
    if (!targetTable || targetTable.gameKind !== gameKind || targetTable.status === 'playing') {
      targetTable = [...miniGameTables.values()].find(
        t =>
          t.gameKind === gameKind &&
          t.status === 'open' &&
          (t.heads.username?.toLowerCase() === inviterUsername.toLowerCase() ||
            t.tails.username?.toLowerCase() === inviterUsername.toLowerCase()) &&
          (!t.heads.username || !t.tails.username),
      );
    }

    if (targetTable) {
      const joined = joinBotToMiniGameTable(targetTable.tableId);
      if (joined.error) return { handled: true, error: joined.error };
      logBot(`mg-${gameKind}`, cfg.botUsername, gameKind, 'in_table', 'accepted invite', MINIGAME_DISPLAY[gameKind], `Accepted invite from ${inviterUsername} -> ${targetTable.title}`);
      return { handled: true, tableId: targetTable.tableId, message: `${cfg.botUsername} accepted your invite and joined ${targetTable.title}!` };
    }

    // Inviter wasn't at an open table: make sure bot has an open table in that room
    const botTbl = findBotTable(gameKind);
    if (!botTbl) {
      const created = createBotMiniGameTable(gameKind);
      if (created.ok && created.tableId) {
        logBot(`mg-${gameKind}`, cfg.botUsername, gameKind, 'in_table', 'accepted invite', MINIGAME_DISPLAY[gameKind], `Opened table for ${inviterUsername}`);
        return { handled: true, tableId: created.tableId, message: `${cfg.botUsername} opened a table for you!` };
      }
    }
    return {
      handled: true,
      tableId: botTbl?.table.tableId,
      message: `${cfg.botUsername} has an open table waiting for you in ${MINIGAME_DISPLAY[gameKind]}!`,
    };
  }

  function sendMiniGameBotChat(kind: MiniGameKind, text: string, tableId?: string): { ok?: boolean; error?: string } {
    const clean = String(text || '').trim().slice(0, 160);
    if (!clean) return { error: 'Message required.' };
    const cfg = store.getBotsConfig().minigames[kind];
    if (!cfg.enabled) return { error: `${cfg.botUsername} is offline.` };

    const active = tableId ? miniGameTables.get(tableId) : findBotTable(kind)?.table;
    if (active && active.gameKind === kind && !tableId?.startsWith('plaza')) {
      const msg: MiniGameChatMessage = {
        id: crypto.randomBytes(5).toString('hex'),
        username: cfg.botUsername,
        rank: 'player',
        text: clean,
        ts: Date.now(),
      };
      active.chat.push(msg);
      if (active.chat.length > 50) active.chat.shift();
      syncMiniGameTable(active.tableId);
      logBot(`mg-${kind}`, cfg.botUsername, kind, 'in_table', 'table chat', MINIGAME_DISPLAY[kind], `"${clean}"`);
      return { ok: true };
    }

    const msg: MiniGameChatMessage = {
      id: crypto.randomBytes(5).toString('hex'),
      username: cfg.botUsername,
      rank: 'player',
      text: clean,
      ts: Date.now(),
    };
    const arr = miniGameRoomChats.get(kind) || [];
    arr.push(msg);
    if (arr.length > 50) arr.shift();
    miniGameRoomChats.set(kind, arr);
    io.to(`minigame:room:${kind}`).emit('minigame:public_chat', msg);
    logBot(`mg-${kind}`, cfg.botUsername, kind, 'online', 'plaza chat', MINIGAME_DISPLAY[kind], `"${clean}"`);
    return { ok: true };
  }

  // ---------- STATUS & ADMIN PAYLOAD ----------
  function getBotStatuses(): BotStatusSnapshot[] {
    const cfg = store.getBotsConfig();
    const out: BotStatusSnapshot[] = [];

    // 1. Marketplace Bot
    const mUser = cfg.market.botUsername;
    const mInv = store.getBotInventorySummary(mUser);
    const activeOffer = findActiveMarketBotOffer();
    out.push({
      botId: 'market-bot',
      name: mUser,
      kind: 'marketplace',
      status: !cfg.market.enabled ? 'offline' : activeOffer ? 'in_offer' : 'online',
      location: cfg.market.enabled
        ? cfg.market.sectors.map(s => MARKET_SECTOR_DISPLAY[s] || s).join(', ')
        : 'Offline',
      gold: mInv.gold,
      blue: mInv.blue,
      itemCount: mInv.itemCount,
      inventory: mInv.inventory,
      activeOfferId: activeOffer?.offerId || null,
    });

    // 2. Five MiniGames Bots
    for (const kind of MINIGAME_KINDS) {
      const mc = cfg.minigames[kind];
      const inv = store.getBotInventorySummary(mc.botUsername);
      const tbl = findBotTable(kind);
      out.push({
        botId: `mg-${kind}`,
        name: mc.botUsername,
        kind,
        status: !mc.enabled
          ? 'offline'
          : tbl?.table.status === 'playing'
            ? 'playing'
            : tbl
              ? 'in_table'
              : 'online',
        location: mc.enabled ? MINIGAME_DISPLAY[kind] : 'Offline',
        gold: inv.gold,
        blue: inv.blue,
        itemCount: inv.itemCount,
        inventory: inv.inventory,
        activeTableId: tbl?.table.tableId || null,
      });
    }

    // 3. Smart Bot Fleet (10+ human-like roaming bots)
    const fleetEnabled = cfg.smartFleetEnabled !== false;
    for (const sb of getSmartBotsList()) {
      const inv = store.getBotInventorySummary(sb.username);
      const actOffer = findActiveSmartBotOffer(sb);
      const curLoc = smartBotRuntimeLoc.get(sb.id) || sb.currentSector || sb.homeSector || 'sector-a';
      const isOnline = fleetEnabled && sb.enabled && curLoc !== 'offline';
      const isRoaming = isOnline && curLoc !== sb.homeSector;
      out.push({
        botId: sb.id,
        name: sb.username,
        kind: 'smart',
        status: !isOnline ? 'offline' : actOffer ? 'in_offer' : isRoaming ? 'roaming' : 'online',
        location: isOnline ? smartSectorLabel(curLoc, MARKET_SECTOR_DISPLAY, MINIGAME_DISPLAY) : 'Offline',
        gold: inv.gold,
        blue: inv.blue,
        itemCount: inv.itemCount,
        inventory: inv.inventory,
        activeOfferId: actOffer?.offerId || null,
        personality: sb.personality,
        enabled: sb.enabled,
        homeSector: sb.homeSector,
        currentSector: curLoc,
      });
    }

    return out;
  }

  function getAdminBotsPayload() {
    const config = store.getBotsConfig();
    return {
      config,
      statuses: getBotStatuses(),
      logs: store.getBotLogs(200),
      catalogItems: buildCatalogSummaryList(config.market.blueToGoldRate),
      openTables: [...miniGameTables.values()]
        .filter(t => t.status === 'open')
        .map(t => ({
          tableId: t.tableId,
          gameKind: t.gameKind,
          title: t.title,
          hostUsername: t.hostUsername,
          headsUsername: t.heads.username,
          tailsUsername: t.tails.username,
        })),
    };
  }

  // ---------- PERIODIC LIFECYCLE LOOP ----------
  function start() {
    syncMarketBotPresence();
    syncMiniGameBotsPresence();
    syncSmartBotsPresence();

    if (mainLoopTimer) clearInterval(mainLoopTimer);
    mainLoopTimer = setInterval(() => {
      syncMarketBotPresence();
      syncMiniGameBotsPresence();
      syncSmartBotsPresence();

      // Gentle plaza patrol animation for active MiniGames & plaza-roaming Smart bots
      for (const kind of MINIGAME_KINDS) {
        const sid = miniGameBotSocketId(kind);
        const mp = miniGamePlazaPlayers.get(sid);
        if (mp && Math.random() < 0.65) {
          const delta = Math.round((Math.random() - 0.5) * 140);
          mp.dir = delta < 0 ? -1 : 1;
          mp.x = Math.max(80, Math.min(820, mp.x + delta));
          miniGamePlazaPlayers.set(sid, mp);
          broadcastMiniGamePlaza(kind);
        }
      }

      for (const [sid, mp] of miniGamePlazaPlayers.entries()) {
        if (sid.startsWith('bot:smart:') && Math.random() < 0.5) {
          const delta = Math.round((Math.random() - 0.5) * 110);
          mp.dir = delta < 0 ? -1 : 1;
          mp.x = Math.max(80, Math.min(820, mp.x + delta));
          miniGamePlazaPlayers.set(sid, mp);
          broadcastMiniGamePlaza(mp.gameKind);
        }
      }

      // Optional Auto-Post Offer by MarketBot
      const allCfg = store.getBotsConfig();
      const mCfg = allCfg.market;
      const now = Date.now();
      if (mCfg.enabled && mCfg.autoPostOffers && !findActiveMarketBotOffer() && now - lastAutoPostAt > 25000) {
        lastAutoPostAt = now;
        const sectorId = mCfg.sectors[Math.floor(Math.random() * mCfg.sectors.length)] || 'sector-a';
        postMarketBotOffer({ sectorId });
      }

      // 0. Comprehensive Bot Duel Lifecycle Watchdog (covers BOTH dedicated mg bots AND smart bots!)
      const nowCleanup = Date.now();
      for (const [sid, entry] of [...socketMiniGameTable.entries()]) {
        if (!miniGameTables.has(entry.tableId)) {
          socketMiniGameTable.delete(sid);
        }
      }
      for (const [tid, table] of [...miniGameTables.entries()]) {
        const hSid = table.heads.socketId;
        const tSid = table.tails.socketId;
        const hIsBot = Boolean(hSid && isBotSocketId(hSid));
        const tIsBot = Boolean(tSid && isBotSocketId(tSid));
        if (!hIsBot && !tIsBot) continue;

        // 0a. Evict dead/disconnected human sockets from bot tables
        let evictedDeadHuman = false;
        if (hSid && !hIsBot && !io.sockets.sockets.get(hSid)?.connected) {
          socketMiniGameTable.delete(hSid);
          table.heads = createEmptyMiniGameSide();
          evictedDeadHuman = true;
        }
        if (tSid && !tIsBot && !io.sockets.sockets.get(tSid)?.connected) {
          socketMiniGameTable.delete(tSid);
          table.tails = createEmptyMiniGameSide();
          evictedDeadHuman = true;
        }
        if (evictedDeadHuman && !table.heads.socketId && table.tails.socketId) {
          table.heads = { ...table.tails, accepted: false };
          table.tails = createEmptyMiniGameSide();
          table.hostUsername = table.heads.username || table.hostUsername;
          if (table.heads.socketId) {
            socketMiniGameTable.set(table.heads.socketId, { tableId: tid, role: 'heads' });
          }
        }

        const curHSid = table.heads.socketId;
        const curTSid = table.tails.socketId;
        const curHBot = Boolean(curHSid && isBotSocketId(curHSid));
        const curTBot = Boolean(curTSid && isBotSocketId(curTSid));
        const curHSmart = Boolean(curHSid && curHSid.startsWith('bot:smart:'));
        const curTSmart = Boolean(curTSid && curTSid.startsWith('bot:smart:'));
        const hasRealHuman = Boolean(curHSid && !curHBot) || Boolean(curTSid && !curTBot);
        const lastActive = table.lastActivityAt || table.postMatchSummary?.expiresAt || nowCleanup;
        const hasLeftoverBoard = Boolean(table.tttBoard || table.dabBoard || table.millsBoard || table.rpsBoard);

        // 0b. Empty, smart-bot-only, or bot-vs-bot tables must never linger
        if ((!curHSid && !curTSid) || (!hasRealHuman && (curHSmart || curTSmart)) || (curHBot && curTBot)) {
          closeMiniGameTable(tid, 'Bot duel ended and table was closed automatically.');
          continue;
        }

        // 0c. Dedicated mini-game bot sitting alone with leftover duel/rematch/flip state -> clean reset to open!
        if (!hasRealHuman && (curHBot || curTBot)) {
          if (
            evictedDeadHuman ||
            table.status === 'playing' ||
            table.flipping ||
            table.playAgainPrompt ||
            table.postMatchSummary ||
            hasLeftoverBoard ||
            table.heads.accepted ||
            table.tails.accepted ||
            table.heads.gold > 0 ||
            table.heads.blue > 0 ||
            table.heads.items.length > 0
          ) {
            resetMiniGameTableToOpen(table, evictedDeadHuman ? 'Opponent disconnected — table reset.' : undefined);
          }
          continue;
        }

        // 0d. Human + Bot stuck in flipping animation > 9s
        if (table.flipping && table.flipStartedAt && nowCleanup - table.flipStartedAt > 9_000) {
          resetMiniGameTableToOpen(table, 'CoinFlip timed out — stakes returned and table reset.');
          continue;
        }

        // 0e. Human + Bot stuck in unanswered Play Again summary
        const rematchExpired = Boolean(
          table.playAgainPrompt &&
            ((table.postMatchSummary && nowCleanup > table.postMatchSummary.expiresAt + 10_000) ||
              (!table.postMatchSummary && nowCleanup - lastActive > 25_000)),
        );
        if (rematchExpired) {
          closeMiniGameTable(tid, 'Rematch timer expired — bot duel closed automatically.');
          continue;
        }

        // 0f. Human + Bot stuck mid-match with missing board or >120s inactivity
        const missingBoard = table.status === 'playing' && table.gameKind !== 'coinflip' && !table.flipping && !hasLeftoverBoard;
        if (table.status === 'playing' && (missingBoard || nowCleanup - lastActive > 120_000)) {
          closeMiniGameTable(tid, 'Bot duel closed due to inactivity.');
          continue;
        }

        // 0g. Human + Bot idle in open lobby >5 min
        if (table.status === 'open' && nowCleanup - lastActive > 300_000) {
          closeMiniGameTable(tid, 'Idle bot table closed automatically.');
        }
      }

      // Autonomous Smart Fleet behavior (subtle, human-like pacing)
      if (allCfg.smartFleetEnabled !== false) {
        const fleet = getSmartBotsList().filter(b => b.enabled);
        const targetA = Math.max(0, Math.min(30, Number(allCfg.smartMarketTargetA ?? 10)));
        const countInA = fleet.filter(b => (smartBotRuntimeLoc.get(b.id) || b.currentSector) === 'sector-a').length;

        // 0b. Autonomous sweep: pick up open player public offers waiting > 5s so none go ignored!
        const waitingPlayerOffers = [...marketOffers.values()].filter(
          o => !o.buyerSocketId && !isBotSocketId(o.makerSocketId) && now - (o.createdAt || now) > 5000,
        );
        if (waitingPlayerOffers.length > 0 && fleet.length > 0) {
          const openOffer = waitingPlayerOffers.find(isFreeOrCheapOffer) || waitingPlayerOffers[0];
          const idleInSec = fleet.filter(
            b =>
              b.canJoinOffers &&
              !findActiveSmartBotOffer(b) &&
              (smartBotRuntimeLoc.get(b.id) || b.currentSector) === openOffer.sectorId,
          );
          const idleAny =
            idleInSec.length > 0
              ? idleInSec
              : fleet.filter(b => b.canJoinOffers && !findActiveSmartBotOffer(b));
          if (idleAny.length > 0) {
            const joiner = pickRandom(idleAny);
            makeSmartBotJoinOffer(joiner, openOffer.offerId, true);
          }
        }

        // 1. Active roaming across Market A/B/C and Mini-Game plazas (especially where real players are!)
        if (fleet.length > 0 && Math.random() < 0.32) {
          const candidate = pickRandom(fleet);
          const curLoc = smartBotRuntimeLoc.get(candidate.id) || candidate.currentSector;
          if (candidate.canRoam && !findActiveSmartBotOffer(candidate) && (smartBotRoamCooldown.get(candidate.id) || 0) < now) {
            if (curLoc !== candidate.homeSector) {
              if (countInA < Math.max(4, targetA - 3) || Math.random() < 0.45) {
                moveSmartBotTo(candidate, candidate.homeSector, false);
                smartBotRoamCooldown.set(candidate.id, now + 35_000);
              }
            } else if (countInA > Math.max(4, targetA - 4)) {
              const populated: Array<SmartBotConfig['currentSector']> = [];
              for (const mt of marketTraders.values()) {
                if (!isBotSocketId(mt.socketId) && mt.sectorId !== 'sector-a') populated.push(mt.sectorId);
              }
              for (const mp of miniGamePlazaPlayers.values()) {
                if (!isBotSocketId(mp.socketId)) {
                  const key = `plaza-${mp.gameKind}` as SmartBotConfig['currentSector'];
                  if (SMART_ROAM_DESTINATIONS.includes(key)) populated.push(key);
                }
              }
              const dest = populated.length > 0 && Math.random() < 0.72 ? pickRandom(populated) : pickRandom(SMART_ROAM_DESTINATIONS);
              moveSmartBotTo(candidate, dest, false);
              smartBotRoamCooldown.set(candidate.id, now + 35_000 + Math.round(Math.random() * 25_000));
            }
          }
        }

        // 2. Self-heal any orphaned bot offer whose maker is no longer in that sector, & rotate stale unjoined offers (>4 min)
        for (const o of [...marketOffers.values()]) {
          if (isBotSocketId(o.makerSocketId)) {
            const makerInSector = marketTraders.get(o.makerSocketId);
            if (!makerInSector || makerInSector.sectorId !== o.sectorId) {
              if (o.buyerSocketId && !isBotSocketId(o.buyerSocketId)) {
                io.to(o.buyerSocketId).emit('market:offer_kicked', {
                  offerId: o.offerId,
                  reason: `${o.makerUsername} left the sector.`,
                });
              }
              marketOffers.delete(o.offerId);
              broadcastMarketSector(o.sectorId);
              continue;
            }
          }
          if (o.buyerSocketId && isBotSocketId(o.buyerSocketId)) {
            const buyerInSector = marketTraders.get(o.buyerSocketId);
            if (!buyerInSector || buyerInSector.sectorId !== o.sectorId) {
              o.buyerSocketId = null;
              o.buyerUsername = null;
              o.buyerSkin = null;
              o.buyerItems = [];
              o.buyerGold = 0;
              o.buyerBlue = 0;
              o.buyerLocked = false;
              emitOfferSync(o);
              broadcastMarketSector(o.sectorId);
            }
          }
          if (
            o.makerSocketId.startsWith('bot:smart:') &&
            !o.buyerSocketId &&
            now - (o.createdAt || now) > 240_000
          ) {
            const ownerBot = fleet.find(b => smartBotSocketId(b.id) === o.makerSocketId);
            if (ownerBot) {
              leaveSmartBotOffer(ownerBot, o.offerId);
            } else {
              marketOffers.delete(o.offerId);
              broadcastMarketSector(o.sectorId);
            }
          }
        }

        // 2b. Active multi-sector offer posting + shoutouts (keeps Market A/B/C visibly stocked & trading!)
        const marketBotsReady = fleet.filter(
          b =>
            b.canPostOffers &&
            MARKET_SECTORS.includes((smartBotRuntimeLoc.get(b.id) || b.currentSector) as MarketplaceSectorId) &&
            !findActiveSmartBotOffer(b),
        );
        const activeSmartOffers = [...marketOffers.values()].filter(o => o.makerSocketId.startsWith('bot:smart:')).length;
        if (marketBotsReady.length > 0 && activeSmartOffers < 8 && Math.random() < 0.36) {
          const poster = pickRandom(marketBotsReady);
          if ((smartBotActionCooldown.get(poster.id) || 0) < now) {
            const pSec = (smartBotRuntimeLoc.get(poster.id) || poster.currentSector) as MarketplaceSectorId;
            smartBotActionCooldown.set(poster.id, now + 22_000);
            postSmartBotOffer(poster, { sectorId: pSec });
          }
        }

        // 3. Lively bot-to-bot banter in the SAME sector (Bot A asks/comments → Bot B replies!)
        const chatters = fleet.filter(b => b.canChat && MARKET_SECTORS.includes((smartBotRuntimeLoc.get(b.id) || b.currentSector) as MarketplaceSectorId));
        if (chatters.length >= 2 && now - lastSmartBanterAt > 20_000 && Math.random() < 0.38) {
          const speaker = pickRandom(chatters);
          const spSec = (smartBotRuntimeLoc.get(speaker.id) || speaker.currentSector) as MarketplaceSectorId;
          const peers = chatters.filter(b => b.id !== speaker.id && (smartBotRuntimeLoc.get(b.id) || b.currentSector) === spSec);
          if (peers.length > 0) {
            const listener = pickRandom(peers);
            lastSmartBanterAt = now;
            lastSmartGlobalChatAt = now;
            const pair = pickRandom([
              {
                q: `@${listener.username} yo wanna check my offer or do a quick flip?`,
                a: `@${speaker.username} gimme a sec finishing my check, down for CoinFlip after!`,
              },
              {
                q: `@${listener.username} any cool wings or skins up for trade today?`,
                a: `@${speaker.username} saw some nice ones in Market A, gonna list mine soon 👀`,
              },
              {
                q: `@${listener.username} what's ur best SP run today?`,
                a: `@${speaker.username} still grinding! might beat it this hour 🔥`,
              },
              {
                q: `@${listener.username} wanna head to Market B or RPS plaza in a min?`,
                a: `@${speaker.username} bet! tell me when u ready`,
              },
              {
                q: `@${listener.username} ngl that last trade was super clean`,
                a: `@${speaker.username} haha appreciate it bro 🤝`,
              },
            ]);
            pushSmartSectorChat(speaker, spSec, pair.q);
            scheduleTask(`smart:banter:${speaker.id}:${listener.id}`, 2400 + Math.round(Math.random() * 2000), () => {
              const lSec = (smartBotRuntimeLoc.get(listener.id) || listener.currentSector) as MarketplaceSectorId;
              const outSec = MARKET_SECTORS.includes(lSec) ? lSec : spSec;
              pushSmartSectorChat(listener, outSec, pair.a);
            });
          }
        }

        // 4. Organic solo sector chat (anti-repeat!)
        if (chatters.length > 0 && now - lastSmartGlobalChatAt > 24_000 && Math.random() < 0.28) {
          const speaker = pickRandom(chatters);
          if ((smartBotChatCooldown.get(speaker.id) || 0) < now) {
            lastSmartGlobalChatAt = now;
            smartBotChatCooldown.set(speaker.id, now + 28_000);
            const sec = (smartBotRuntimeLoc.get(speaker.id) || speaker.currentSector) as MarketplaceSectorId;
            pushSmartSectorChat(speaker, sec, pickFreshLine(SMART_SECTOR_CHAT_LINES[speaker.personality]));
          }
        }

        // 5. Periodic simulated Singleplayer run so smart bots appear naturally on Global Leaderboard
        if (fleet.length > 0 && now - lastSmartRunAt > 36_000 && Math.random() < 0.4) {
          const runner = pickRandom(fleet);
          lastSmartRunAt = now;
          simulateSmartBotSingleplayerRun(runner, false);
        }

        // 6. Occasional game callout in Market chat (Fast Lane / Mini-Games)
        if (chatters.length > 0 && now - lastSmartCalloutAt > 42_000 && Math.random() < 0.3) {
          const caller = pickRandom(chatters);
          lastSmartCalloutAt = now;
          const sec = (smartBotRuntimeLoc.get(caller.id) || caller.currentSector) as MarketplaceSectorId;
          pushSmartSectorChat(
            caller,
            sec,
            pickRandom([
              'Anyone down for a Fast Lane race? Invite me! 🏃',
              'Heading to CoinFlip plaza soon, who wants a duel? 🪙',
              'Who wants a quick Tic-Tac-Toe or RPS match? 🎲',
              'Looking for someone to race 1v1, hmu!',
            ]),
          );
        }

        // 7. Respectful autonomous invites to real online players (per-player 2.5 min cooldown)
        const realPlayers = getOnlineRealPlayers?.() || [];
        if (realPlayers.length > 0 && fleet.length > 0 && now - lastSmartInviteAt > 65_000 && Math.random() < 0.32) {
          const eligiblePlayers = realPlayers.filter(
            p => !p.busy && (smartBotInviteCooldown.get(p.username.toLowerCase()) || 0) < now,
          );
          if (eligiblePlayers.length > 0) {
            const target = pickRandom(eligiblePlayers);
            const inviter = pickRandom(fleet);
            const gameChoice: 'race' | MiniGameKind = pickRandom(['race', 'coinflip', 'rps', 'tictactoe']);
            lastSmartInviteAt = now;
            smartBotInviteCooldown.set(target.username.toLowerCase(), now + 150_000);
            invitePlayerFromSmartBot(inviter, target.username, gameChoice);
          }
        }
      }
    }, 3500);
  }

  return {
    start,
    getAdminBotsPayload,
    emitAdminState,
    cancelTableTimers,
    removeSmartBotPresence,
    syncAllPresence: () => {
      syncMarketBotPresence();
      syncMiniGameBotsPresence();
      syncSmartBotsPresence();
      emitAdminState();
    },
    onMarketOfferCreated,
    onMarketOfferUpdated,
    onMarketSectorChat,
    onMarketOfferChat,
    onMarketOfferCompleted,
    onMiniGameRoomChat,
    onMiniGameTableUpdated,
    tryHandleMiniGameInvite,
    executeCommand: (cmd: {
      scope: 'market' | 'minigame';
      action: string;
      gameKind?: MiniGameKind;
      sectorId?: MarketplaceSectorId;
      offerId?: string;
      tableId?: string;
      text?: string;
      kind?: string;
      itemId?: string;
      gold?: number;
      blue?: number;
      note?: string;
    }) => {
      if (cmd.scope === 'market') {
        const cfg = store.getBotsConfig().market;
        if (cmd.action === 'post_offer') {
          const res = postMarketBotOffer({
            sectorId: cmd.sectorId,
            kind: cmd.kind,
            id: cmd.itemId,
            gold: cmd.gold,
            blue: cmd.blue,
            note: cmd.note,
          });
          emitAdminState();
          return res;
        }
        if (cmd.action === 'enter_offer') {
          const res = makeMarketBotJoinOffer(String(cmd.offerId || ''), true);
          emitAdminState();
          return res;
        }
        if (cmd.action === 'leave_offer') {
          const res = leaveOrCancelMarketBotOffer(cmd.offerId);
          emitAdminState();
          return res;
        }
        if (cmd.action === 'accept_offer') {
          const offer = cmd.offerId ? marketOffers.get(cmd.offerId) : findActiveMarketBotOffer();
          if (!offer || !isBotSocketId(offer.makerSocketId)) {
            return { error: 'Bot is not the maker of an active offer.' };
          }
          const res = executeMarketBotAccept(offer);
          emitAdminState();
          return res;
        }
        if (cmd.action === 'send_chat') {
          const clean = String(cmd.text || '').trim();
          if (!clean) return { error: 'Chat text required.' };
          if (cmd.offerId) {
            const offer = marketOffers.get(cmd.offerId);
            if (!offer) return { error: 'Offer not found.' };
            pushOfferChat(offer, clean);
            logBot('market-bot', cfg.botUsername, 'marketplace', 'in_offer', 'offer chat', MARKET_SECTOR_DISPLAY[offer.sectorId], `"${clean}"`);
          } else {
            const sec = cmd.sectorId && MARKET_SECTORS.includes(cmd.sectorId) ? cmd.sectorId : (cfg.sectors[0] || 'sector-a');
            pushSectorChat(sec, clean);
          }
          emitAdminState();
          return { ok: true };
        }
        return { error: 'Unknown market bot command.' };
      }

      if (cmd.scope === 'minigame') {
        const kind = (MINIGAME_KINDS as string[]).includes(String(cmd.gameKind || ''))
          ? (cmd.gameKind as MiniGameKind)
          : 'coinflip';
        const cfg = store.getBotsConfig().minigames[kind];
        if (cmd.action === 'create_table') {
          if (!cfg.enabled) return { error: `${cfg.botUsername} is offline. Enable it first.` };
          suppressAutoHostUntil.delete(kind);
          const res = createBotMiniGameTable(kind);
          emitAdminState();
          return res;
        }
        if (cmd.action === 'join_table') {
          if (!cfg.enabled) return { error: `${cfg.botUsername} is offline. Enable it first.` };
          suppressAutoHostUntil.delete(kind);
          const targetId =
            String(cmd.tableId || '').trim() ||
            [...miniGameTables.values()].find(t => t.gameKind === kind && t.status === 'open' && (!t.heads.socketId || !t.tails.socketId) && !isBotSocketId(t.heads.socketId) && !isBotSocketId(t.tails.socketId))?.tableId;
          if (!targetId) return { error: `No open human table found in ${MINIGAME_DISPLAY[kind]}.` };
          const res = joinBotToMiniGameTable(targetId);
          emitAdminState();
          return res;
        }
        if (cmd.action === 'leave_table') {
          suppressAutoHostUntil.set(kind, Date.now() + 45_000);
          removeMiniGameBotFromTable(kind);
          logBot(`mg-${kind}`, cfg.botUsername, kind, 'online', 'left table', MINIGAME_DISPLAY[kind], 'Left current table (Admin command)');
          emitAdminState();
          return { ok: true };
        }
        if (cmd.action === 'send_chat') {
          const res = sendMiniGameBotChat(kind, String(cmd.text || ''), cmd.tableId);
          emitAdminState();
          return res;
        }
        return { error: 'Unknown minigame bot command.' };
      }
      return { error: 'Invalid command scope.' };
    },
    executeSmartFleetCommand: (cmd: {
      action: string;
      botId?: string;
      sectorId?: SmartBotConfig['currentSector'];
      offerId?: string;
      text?: string;
      note?: string;
      targetUsername?: string;
      gameKind?: 'race' | MiniGameKind;
    }) => {
      const fleet = getSmartBotsList();
      if (cmd.action === 'bring_all_a') {
        for (const b of fleet) {
          if (b.enabled) moveSmartBotTo(b, 'sector-a', true);
        }
        emitAdminState();
        return { ok: true };
      }
      if (cmd.action === 'random_roam') {
        for (const b of fleet) {
          if (b.enabled && b.canRoam && !findActiveSmartBotOffer(b)) {
            const dest = Math.random() < 0.6 ? 'sector-a' : pickRandom(SMART_ROAM_DESTINATIONS);
            moveSmartBotTo(b, dest, false);
          }
        }
        emitAdminState();
        return { ok: true };
      }

      const bot = fleet.find(b => b.id === cmd.botId);
      if (!bot) return { error: 'Smart bot not found.' };

      if (cmd.action === 'toggle_enabled') {
        const nextEnabled = !bot.enabled;
        if (store.upsertSmartBot) {
          store.upsertSmartBot({ ...bot, enabled: nextEnabled });
        }
        if (!nextEnabled) removeSmartBotPresence(bot.id);
        else syncSmartBotsPresence();
        emitAdminState();
        return { ok: true };
      }
      if (cmd.action === 'move_sector') {
        const dest = cmd.sectorId || 'sector-a';
        const res = moveSmartBotTo(bot, dest, true);
        emitAdminState();
        return res;
      }
      if (cmd.action === 'post_offer') {
        const sec = MARKET_SECTORS.includes(cmd.sectorId as MarketplaceSectorId)
          ? (cmd.sectorId as MarketplaceSectorId)
          : undefined;
        const res = postSmartBotOffer(bot, { sectorId: sec, note: cmd.note, manual: true });
        emitAdminState();
        return res;
      }
      if (cmd.action === 'enter_offer') {
        const targetOfferId =
          String(cmd.offerId || '').trim() ||
          [...marketOffers.values()].find(o => !o.buyerSocketId && !isBotSocketId(o.makerSocketId))?.offerId;
        if (!targetOfferId) return { error: 'No open player offer found.' };
        const res = makeSmartBotJoinOffer(bot, targetOfferId, true);
        emitAdminState();
        return res;
      }
      if (cmd.action === 'leave_offer') {
        const res = leaveSmartBotOffer(bot, cmd.offerId);
        emitAdminState();
        return res;
      }
      if (cmd.action === 'accept_offer') {
        const offer = cmd.offerId ? marketOffers.get(cmd.offerId) : findActiveSmartBotOffer(bot);
        if (!offer || offer.makerSocketId !== smartBotSocketId(bot.id)) {
          return { error: `${bot.username} is not the maker of an active offer.` };
        }
        const res = executeSmartBotAccept(offer, bot);
        emitAdminState();
        return res;
      }
      if (cmd.action === 'run_singleplayer') {
        const res = simulateSmartBotSingleplayerRun(bot, true);
        emitAdminState();
        return res;
      }
      if (cmd.action === 'open_minigame_table') {
        const gKind: MiniGameKind =
          cmd.gameKind && (MINIGAME_KINDS as string[]).includes(cmd.gameKind)
            ? (cmd.gameKind as MiniGameKind)
            : 'coinflip';
        const res = openSmartBotMiniGameTable(bot, gKind);
        emitAdminState();
        return res;
      }
      if (cmd.action === 'invite_race') {
        const real = getOnlineRealPlayers?.() || [];
        const target = String(cmd.targetUsername || '').trim() || real[0]?.username || '';
        if (!target) return { error: 'No online real players to invite.' };
        const res = invitePlayerFromSmartBot(bot, target, 'race');
        emitAdminState();
        return res;
      }
      if (cmd.action === 'invite_minigame') {
        const real = getOnlineRealPlayers?.() || [];
        const target = String(cmd.targetUsername || '').trim() || real[0]?.username || '';
        if (!target) return { error: 'No online real players to invite.' };
        const gKind: MiniGameKind =
          cmd.gameKind && (MINIGAME_KINDS as string[]).includes(cmd.gameKind)
            ? (cmd.gameKind as MiniGameKind)
            : 'coinflip';
        const res = invitePlayerFromSmartBot(bot, target, gKind);
        emitAdminState();
        return res;
      }
      if (cmd.action === 'send_chat') {
        const clean = String(cmd.text || '').trim();
        if (!clean) return { error: 'Chat text required.' };
        if (cmd.offerId) {
          const offer = marketOffers.get(cmd.offerId);
          if (!offer) return { error: 'Offer not found.' };
          pushSmartOfferChat(offer, bot.username, clean);
        } else {
          const loc = smartBotRuntimeLoc.get(bot.id) || bot.currentSector;
          const sec = (MARKET_SECTORS.includes(loc as MarketplaceSectorId) ? loc : bot.homeSector || 'sector-a') as MarketplaceSectorId;
          pushSmartSectorChat(bot, sec, clean);
        }
        emitAdminState();
        return { ok: true };
      }
      return { error: 'Unknown smart fleet command.' };
    },
  };
}
