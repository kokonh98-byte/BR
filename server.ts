import 'dotenv/config';
import { execFile, execFileSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import express from 'express';
import ffmpegStatic from 'ffmpeg-static';
import http from 'node:http';
import path from 'node:path';
import { Server } from 'socket.io';
import {
  BACKGROUNDS,
  DOGS,
  getEffectiveBgs,
  getEffectiveItems,
  getEffectiveMysteryPacks,
  getEffectiveSkins,
  ITEMS,
  MYSTERY_PACK_CATEGORIES,
  POWERUP_INFO,
  PRANK_EFFECTS,
  SKINS,
} from './src/data/catalog.ts';
import {
  CASINO_STATIONS,
  getRoomDimensionsForId,
  MARKET_STATIONS,
} from './src/data/worldLayout.ts';
import {
  createRaceBotRuntime,
  stepRaceBotPhysics,
  type RaceBotRuntime,
} from './src/game/raceTrack.ts';
import {
  canEnterAdminPanel,
  getRankPower,
  hasAnyCommandPermission,
  hasStaffPermission,
  isStaffRank,
  isSuperStaffRank,
  type ActiveTradeSession,
  type AdminCommandPermission,
  type BallRaceColor,
  type BallRaceLiveState,
  type CoinFlipTableState,
  type DiceRollBroadcast,
  type DotsAndBoxesBoardState,
  type GiveawayChallengePayload,
  type MarketplaceChatMessage,
  type MarketplaceOffer,
  type MarketplaceSectorId,
  type MarketplaceTrader,
  type MillsBoardState,
  type MiniGameChatMessage,
  type MiniGameInvitePayload,
  type MiniGameKind,
  type MiniGamePlazaPlayer,
  type MiniGamePostSummary,
  type MiniGameSideState,
  type MiniGameTableState,
  type MiniGameTableSummary,
  type OfferCategory,
  type OfferChatMessage,
  type OpenWorldRoomId,
  type OpenWorldStationKey,
  type OutfitCategory,
  type PowerUpKey,
  type PrankHitPayload,
  type RaceChatMessage,
  type RaceLobbyId,
  type RaceWagerState,
  type RoomCountsResponse,
  type RouletteSpinBroadcast,
  type RpsBoardState,
  type RpsChoice,
  type SlotsSpinBroadcast,
  type TicTacToeBoardState,
  type TradeItemRef,
  type TradeReputationPromptPayload,
  type UserProfile,
  type UserRank,
  type WheelSpinBroadcast,
  type WorldChatMessage,
  type WorldConfigPayload,
  type WorldPlayerState,
} from './src/types/game.ts';
import { normalizeClientIp, store, toPublicUser } from './server/db.ts';
import { createBotsEngine, isBotSocketId } from './server/botsEngine.ts';
import { executeSlashCommand, type CommandActions, type CommandContext } from './server/commands.ts';
import {
  createServerGiveawayChallenge,
  isChallengeAnswerCorrect,
  toPublicGiveawayChallenge,
  type ServerGiveawayChallenge,
} from './server/giveawayChallenges.ts';

const PORT = Number(process.env.PORT) || 3000;
const EXTRA_ALLOWED_ORIGINS = new Set(
  String(process.env.ALLOWED_ORIGINS || '')
    .split(',')
    .map(o => o.trim().replace(/\/+$/, '').toLowerCase())
    .filter(Boolean),
);

function isAllowedOrigin(origin: string | undefined): boolean {
  if (!origin) return true; // same-origin or server-to-server / curl
  const clean = origin.trim().replace(/\/+$/, '').toLowerCase();
  if (EXTRA_ALLOWED_ORIGINS.has(clean)) return true;
  try {
    const parsed = new URL(clean);
    const host = parsed.hostname.toLowerCase();
    // Allow GitHub Pages deployments (https://<user>.github.io)
    if (parsed.protocol === 'https:' && host.endsWith('.github.io')) return true;
    // Allow local development origins
    if (host === 'localhost' || host === '127.0.0.1') return true;
    // Allow same host deployments (e.g. reverse proxy / Cloud Run / VPS)
    if (process.env.APP_URL) {
      const appHost = new URL(process.env.APP_URL).hostname.toLowerCase();
      if (host === appHost) return true;
    }
    if (EXTRA_ALLOWED_ORIGINS.size === 0 && parsed.protocol === 'https:') {
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

const app = express();
app.set('trust proxy', 1);
const server = http.createServer(app);
const io = new Server(server, {
  cors: {
    origin: (origin, callback) => {
      callback(null, isAllowedOrigin(origin));
    },
    credentials: true,
    methods: ['GET', 'POST'],
  },
});

const UPLOADS_DIR = store.getUploadsDir();
fs.mkdirSync(UPLOADS_DIR, { recursive: true });

app.use((req, res, next) => {
  const origin = req.headers.origin;
  if (origin && isAllowedOrigin(origin)) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
    res.setHeader('Access-Control-Allow-Credentials', 'true');
  }
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
  if (req.method === 'OPTIONS') {
    res.sendStatus(204);
    return;
  }
  next();
});
app.use(express.json({ limit: '15mb' }));
app.use('/uploads', (_req, res, next) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.removeHeader('Access-Control-Allow-Credentials');
  res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
  next();
}, express.static(UPLOADS_DIR));
app.get('/uploads/:filename', async (req, res) => {
  try {
    const file = await store.getUploadByFilename(req.params.filename);
    if (!file) {
      res.status(404).end();
      return;
    }
    res.setHeader('Content-Type', file.contentType);
    res.setHeader('Cache-Control', 'public, max-age=86400');
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.removeHeader('Access-Control-Allow-Credentials');
    res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
    res.send(file.buffer);
  } catch {
    res.status(500).end();
  }
});

function getBearer(req: express.Request): string {
  return (req.headers.authorization || '').replace(/^Bearer\s+/i, '').trim();
}

function getClientIp(req: express.Request): string {
  const fwd = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim();
  return normalizeClientIp(fwd || req.ip || req.socket.remoteAddress || '') || 'unknown';
}

function getSocketIp(sock: { handshake?: { headers?: Record<string, unknown>; address?: string } }): string {
  const fwd = String(sock?.handshake?.headers?.['x-forwarded-for'] || '').split(',')[0].trim();
  return normalizeClientIp(fwd || sock?.handshake?.address || '') || 'unknown';
}

const adminAuthAttempts = new Map<string, { count: number; resetAt: number }>();
const ADMIN_RATE_WINDOW_MS = 15 * 60 * 1000;
const ADMIN_RATE_MAX = 5;

function checkAdminRateLimit(req: express.Request): { blocked: boolean; retryMin: number } {
  const ip = getClientIp(req);
  const now = Date.now();
  const rec = adminAuthAttempts.get(ip);
  if (!rec || rec.resetAt <= now) return { blocked: false, retryMin: 0 };
  if (rec.count >= ADMIN_RATE_MAX) {
    return { blocked: true, retryMin: Math.max(1, Math.ceil((rec.resetAt - now) / 60000)) };
  }
  return { blocked: false, retryMin: 0 };
}

function recordAdminAuthFailure(req: express.Request) {
  const ip = getClientIp(req);
  const now = Date.now();
  const rec = adminAuthAttempts.get(ip);
  if (!rec || rec.resetAt <= now) {
    adminAuthAttempts.set(ip, { count: 1, resetAt: now + ADMIN_RATE_WINDOW_MS });
  } else {
    rec.count += 1;
  }
}

function clearAdminAuthFailures(req: express.Request) {
  adminAuthAttempts.delete(getClientIp(req));
}

async function requireAuth(req: express.Request, res: express.Response, next: express.NextFunction) {
  if (store.isMaintenance()) {
    res.status(503).json({ error: 'Server is currently in maintenance mode.' });
    return;
  }
  const ipBan = store.isIpBanned(getClientIp(req));
  if (ipBan) {
    res.status(403).json({ error: `Your IP address is banned (${ipBan.reason || 'Suspended'}).` });
    return;
  }
  const user = await store.userByTokenAsync(getBearer(req));
  if (!user) {
    res.status(401).json({ error: 'Authentication required' });
    return;
  }
  (req as express.Request & { authUser: typeof user }).authUser = user;
  next();
}

interface AdminSessionContext {
  actor: string;
  rank: UserRank;
  permissions: AdminCommandPermission[];
  isMaster: boolean;
}

type AdminRequest = express.Request & {
  adminActor?: string;
  adminContext?: AdminSessionContext;
};

async function requireAdmin(req: express.Request, res: express.Response, next: express.NextFunction) {
  const tok = getBearer(req);
  const admin = await store.adminByTokenAsync(tok);
  if (admin) {
    const aReq = req as AdminRequest;
    aReq.adminActor = admin.actor || 'ADMIN';
    aReq.adminContext = {
      actor: admin.actor || 'ADMIN',
      rank: admin.rank || 'owner',
      permissions: admin.permissions || [],
      isMaster: Boolean(admin.isMaster),
    };
    next();
    return;
  }
  res.status(401).json({ error: 'Administrator session expired or invalid' });
}

function getAdminActor(req: express.Request): string {
  return (req as AdminRequest).adminActor || 'ADMIN';
}

function getAdminCtx(req: express.Request): AdminSessionContext {
  return (req as AdminRequest).adminContext || {
    actor: getAdminActor(req),
    rank: 'admin',
    permissions: [],
    isMaster: false,
  };
}

function hasAdminSessionPerm(req: express.Request, perm: AdminCommandPermission): boolean {
  const ctx = getAdminCtx(req);
  if (ctx.isMaster || isSuperStaffRank(ctx.rank)) return true;
  return ctx.permissions.includes(perm);
}

function requireAdminPerm(perm: AdminCommandPermission): express.RequestHandler {
  return (req, res, next) => {
    if (hasAdminSessionPerm(req, perm)) {
      next();
      return;
    }
    res.status(403).json({ error: `Permission denied: missing "${perm}" permission.` });
  };
}

function requireAnyAdminPerm(perms: AdminCommandPermission[]): express.RequestHandler {
  return (req, res, next) => {
    if (perms.some(p => hasAdminSessionPerm(req, p))) {
      next();
      return;
    }
    res.status(403).json({ error: 'Permission denied for this Admin Panel section.' });
  };
}

function canCtxAffectTarget(ctx: AdminSessionContext, targetRank: UserRank): boolean {
  if (ctx.isMaster || isSuperStaffRank(ctx.rank)) return true;
  return getRankPower(ctx.rank) > getRankPower(targetRank);
}

function requireSuperStaff(req: express.Request, res: express.Response, next: express.NextFunction) {
  const ctx = getAdminCtx(req);
  if (ctx.isMaster || isSuperStaffRank(ctx.rank)) {
    next();
    return;
  }
  res.status(403).json({ error: 'Only Owner or Master Admin can perform this action.' });
}

async function commitAdminMutation(res: express.Response): Promise<boolean> {
  try {
    await store.flushPendingSaveStrict();
    return true;
  } catch (err) {
    res.status(503).json({
      error: err instanceof Error ? err.message : 'Supabase sync failed — changes were not persisted remotely.',
    });
    return false;
  }
}

// ---------- HEALTH CHECK (Render / Uptime) ----------
app.get('/api/health', (_req, res) => {
  const dbStatus = store.getDbStatus();
  res.json({
    ok: true,
    status: 'healthy',
    storage: dbStatus.mode,
    connected: dbStatus.connected,
    profiles: dbStatus.counts.profiles,
    uptime: Math.floor(process.uptime()),
  });
});

// ---------- AUTH ROUTES ----------
app.get('/api/auth/config', (_req, res) => {
  res.json(store.getPublicAuthConfig());
});

app.post('/api/register', async (req, res) => {
  const ip = getClientIp(req);
  const ua = String(req.headers['user-agent'] || '');
  const refCode = typeof req.body?.referralCode === 'string' ? req.body.referralCode : undefined;
  const r = store.register(req.body?.username, req.body?.email, req.body?.password, req.body?.starterSkin, ip, ua, refCode);
  if ('error' in r) {
    res.status(String(r.error || '').includes('IP address is banned') ? 403 : 400).json(r);
    return;
  }
  await store.flushPendingSave();
  if (r.referralResult?.applied && r.referralResult.inviterUsername && r.referralResult.inviterUser) {
    pushUpdatedUserToSockets(r.referralResult.inviterUsername, r.referralResult.inviterUser);
    emitToUsername(r.referralResult.inviterUsername, 'friends:updated', {});
    emitToUsername(r.referralResult.inviterUsername, 'server:alert', {
      title: 'Referral Reward!',
      message: `${r.user.username} joined with your invite link!`,
    });
  }
  res.json({
    token: r.token,
    user: r.user,
    referralApplied: Boolean(r.referralResult?.applied),
    referralMessage: r.referralResult?.applied
      ? `Invite reward unlocked! (${r.referralResult.rewardSummary})`
      : undefined,
  });
});

// ---------- FRIEND INVITE / REFERRAL ROUTES ----------
app.get('/api/referrals/me', requireAuth, (req, res) => {
  const user = (req as express.Request & { authUser: NonNullable<ReturnType<typeof store.userByToken>> }).authUser;
  const info = store.getUserReferralInfo(user.username);
  if ('error' in info) {
    res.status(404).json(info);
    return;
  }
  res.json(info);
});

app.get('/api/admin/referrals', requireAdmin, (_req, res) => {
  res.json(store.getReferralAdminData());
});

app.put('/api/admin/referrals/config', requireAdmin, async (req, res) => {
  const body = req.body && typeof req.body === 'object' ? req.body : {};
  const next = store.updateReferralConfig({
    enabled: typeof body.enabled === 'boolean' ? body.enabled : undefined,
    rewardType: body.rewardType === 'gold' || body.rewardType === 'blue' || body.rewardType === 'item' ? body.rewardType : undefined,
    rewardAmount: typeof body.rewardAmount === 'number' || typeof body.rewardAmount === 'string' ? Number(body.rewardAmount) : undefined,
    inviterBonusAmount: typeof body.inviterBonusAmount === 'number' || typeof body.inviterBonusAmount === 'string' ? Number(body.inviterBonusAmount) : undefined,
    rewardItemCategory: typeof body.rewardItemCategory === 'string' ? (body.rewardItemCategory as NonNullable<Parameters<typeof store.updateReferralConfig>[0]['rewardItemCategory']>) : undefined,
    rewardItemId: typeof body.rewardItemId === 'string' ? body.rewardItemId : undefined,
    preventSameIp: typeof body.preventSameIp === 'boolean' ? body.preventSameIp : undefined,
  });
  await store.flushPendingSave();
  res.json({ ...store.getReferralAdminData(), config: next });
});

app.post('/api/login', (req, res) => {
  const ip = getClientIp(req);
  const ua = String(req.headers['user-agent'] || '');
  const unameInput = String(req.body?.username || '').trim();
  if (unameInput && findSocketsByUsername(unameInput).length > 0) {
    res.status(401).json({ error: 'This account is already signed in on another tab or device!' });
    return;
  }
  const r = store.login(req.body?.username, req.body?.password, ip, ua);
  if ('error' in r) {
    res.status(String(r.error || '').includes('IP address is banned') ? 403 : 401).json(r);
    return;
  }
  if (findSocketsByUsername(r.user.username).length > 0) {
    res.status(401).json({ error: 'This account is already signed in on another tab or device!' });
    return;
  }
  res.json(r);
});

app.post('/api/guest', (req, res) => {
  const ip = getClientIp(req);
  const ua = String(req.headers['user-agent'] || '');
  const r = store.createGuest(req.body?.starterSkin, ip, ua);
  if ('error' in r) {
    res.status(String(r.error || '').includes('IP address is banned') ? 403 : 400).json(r);
    return;
  }
  res.json(r);
});

app.post('/api/logout', requireAuth, (req, res) => {
  const tok = getBearer(req);
  for (const [sid, sTok] of socketSessionTokens.entries()) {
    if (sTok === tok) {
      const sock = io.sockets.sockets.get(sid);
      if (sock) sock.disconnect(true);
    }
  }
  store.logout(tok);
  res.json({ ok: true });
});

app.get('/api/me', requireAuth, (req, res) => {
  const user = (req as express.Request & { authUser: NonNullable<ReturnType<typeof store.userByToken>> }).authUser;
  store.recordUserIp(user.username, getClientIp(req));
  res.json({ user: toPublicUser(user) });
});

// ---------- GAME & SHOP ROUTES ----------
app.get('/api/leaderboard', (_req, res) => {
  res.json(store.topScores(15));
});

app.get('/api/leaderboard/global', (req, res) => {
  const categoryRaw = String(req.query.category || req.query.sortBy || 'score');
  const category: 'coins' | 'tc' | 'mpWins' | 'playtime' | 'score' | 'boxjumps' | 'wagerWins' | 'crews' =
    categoryRaw === 'tc' || categoryRaw === 'blue'
      ? 'tc'
      : categoryRaw === 'mpWins' || categoryRaw === 'wins'
        ? 'mpWins'
        : categoryRaw === 'playtime' || categoryRaw === 'time'
          ? 'playtime'
          : categoryRaw === 'score' || categoryRaw === 'best'
            ? 'score'
            : categoryRaw === 'boxjumps' || categoryRaw === 'jumps'
              ? 'boxjumps'
              : categoryRaw === 'wagerWins' || categoryRaw === 'wagers'
                ? 'wagerWins'
                : categoryRaw === 'crews' || categoryRaw === 'crew'
                  ? 'crews'
                  : 'coins';
  store.checkAndRolloverWeeklyCycle();
  const authHeader = String(req.headers.authorization || '');
  const tok = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  const authUser = tok ? store.userByToken(tok) : null;
  let myBestRank: number | null = null;
  let myBestCategoryLabel = '';
  if (authUser) {
    const cats: Array<{ key: 'coins' | 'tc' | 'mpWins' | 'playtime' | 'score' | 'boxjumps' | 'wagerWins'; label: string }> = [
      { key: 'score', label: 'Top Score' },
      { key: 'boxjumps', label: 'Most Box Jumps' },
      { key: 'wagerWins', label: 'Most Wager Wins' },
      { key: 'coins', label: 'Top 10 Coins' },
      { key: 'tc', label: 'Top 10 TC' },
      { key: 'mpWins', label: 'Top 10 MP Winners' },
      { key: 'playtime', label: 'Top 10 Time in Game' },
    ];
    for (const c of cats) {
      const board = store.getGlobalLeaderboard(c.key);
      const found = board.find(e => e.username.toLowerCase() === authUser.username.toLowerCase());
      if (found && (myBestRank === null || found.rank < myBestRank)) {
        myBestRank = found.rank;
        myBestCategoryLabel = c.label;
      }
    }
  }
  const todayUtc = new Date().toISOString().slice(0, 10);
  if (category === 'crews') {
    const crewsState = store.getCrewsState(authUser?.username);
    res.json({
      entries: [],
      crewEntries: (crewsState.crews || []).slice(0, 10),
      category,
      weeklyCycle: store.getWeeklyCycleInfo(),
      myBestRank,
      myBestCategoryLabel,
      todayUtc,
    });
    return;
  }
  res.json({
    entries: store.getGlobalLeaderboard(category),
    category,
    weeklyCycle: store.getWeeklyCycleInfo(),
    myBestRank,
    myBestCategoryLabel,
    todayUtc,
  });
});

app.post('/api/leaderboard/dismiss-reward', requireAuth, (req, res) => {
  const user = (req as express.Request & { authUser: NonNullable<ReturnType<typeof store.userByToken>> }).authUser;
  const r = store.dismissWeeklyRewardNotice(user.username);
  if ('error' in r) {
    res.status(404).json(r);
    return;
  }
  res.json(r);
});

app.post('/api/leaderboard/claim-daily', requireAuth, async (req, res) => {
  const user = (req as express.Request & { authUser: NonNullable<ReturnType<typeof store.userByToken>> }).authUser;
  const r = store.claimDailyLeaderboardReward(user.username);
  if ('error' in r) {
    res.status(400).json(r);
    return;
  }
  await store.flushPendingSave();
  pushUpdatedUserToSockets(r.user.username, r.user);
  res.json(r);
});

app.get('/api/catalog', (_req, res) => {
  res.json(store.getCatalogSync());
});

app.get('/api/shop', (_req, res) => {
  res.json({
    skins: getEffectiveSkins(),
    items: getEffectiveItems(),
    bgs: getEffectiveBgs(),
    mysteryPacks: getEffectiveMysteryPacks(false),
    dogs: DOGS,
    powerups: POWERUP_INFO,
    customPrices: store.getShopPrices(),
    catalog: store.getCatalogSync(),
  });
});

app.post('/api/frames/buy', requireAuth, async (req, res) => {
  const user = (req as express.Request & { authUser: NonNullable<ReturnType<typeof store.userByToken>> }).authUser;
  const frameId = String(req.body?.frameId || '').trim();
  const r = store.buyAvatarFrame(user.username, frameId);
  if ('error' in r) {
    res.status(400).json(r);
    return;
  }
  await store.flushPendingSave();
  pushUpdatedUserToSockets(user.username, r.user);
  syncUserIntoLiveWorld(user.username);
  res.json(r);
});

app.post('/api/equip', requireAuth, (req, res) => {
  const user = (req as express.Request & { authUser: NonNullable<ReturnType<typeof store.userByToken>> }).authUser;
  const r = store.equipItem(user.username, String(req.body?.category || ''), String(req.body?.item || ''));
  if ('error' in r) {
    res.status(400).json(r);
    return;
  }
  syncUserIntoLiveWorld(user.username);
  res.json(r);
});

app.post('/api/unequip-all', requireAuth, (req, res) => {
  const user = (req as express.Request & { authUser: NonNullable<ReturnType<typeof store.userByToken>> }).authUser;
  const r = store.unequipAll(user.username);
  if ('error' in r) {
    res.status(400).json(r);
    return;
  }
  syncUserIntoLiveWorld(user.username);
  res.json(r);
});

app.post('/api/buy', requireAuth, (req, res) => {
  const user = (req as express.Request & { authUser: NonNullable<ReturnType<typeof store.userByToken>> }).authUser;
  const r = store.buyItem(user.username, String(req.body?.category || ''), String(req.body?.item || ''));
  if ('error' in r) {
    res.status(400).json(r);
    return;
  }
  syncUserIntoLiveWorld(user.username);
  res.json(r);
});

app.post('/api/trade', requireAuth, (req, res) => {
  const user = (req as express.Request & { authUser: NonNullable<ReturnType<typeof store.userByToken>> }).authUser;
  const r = store.tradeItemsForGold(
    user.username,
    String(req.body?.category || '') as OutfitCategory,
    String(req.body?.item || ''),
  );
  if ('error' in r) {
    res.status(400).json(r);
    return;
  }
  syncUserIntoLiveWorld(user.username);
  res.json(r);
});

app.post('/api/pack/buy', requireAuth, (req, res) => {
  const user = (req as express.Request & { authUser: NonNullable<ReturnType<typeof store.userByToken>> }).authUser;
  const tier = req.body?.tier === 'premium' ? 'premium' : 'standard';
  const r = store.buyPack(user.username, tier);
  if ('error' in r) {
    res.status(400).json(r);
    return;
  }
  res.json(r);
});

app.post('/api/pack/open', requireAuth, (req, res) => {
  const user = (req as express.Request & { authUser: NonNullable<ReturnType<typeof store.userByToken>> }).authUser;
  const packId = String(req.body?.packId || '').trim() || undefined;
  const r = store.openPack(user.username, packId);
  if ('error' in r) {
    res.status(400).json(r);
    return;
  }
  pushUpdatedUserToSockets(r.user.username, r.user);
  syncUserIntoLiveWorld(r.user.username);
  res.json(r);
});

app.post('/api/powerup/buy', requireAuth, (req, res) => {
  const user = (req as express.Request & { authUser: NonNullable<ReturnType<typeof store.userByToken>> }).authUser;
  const r = store.buyPowerUp(user.username, String(req.body?.key || '') as PowerUpKey);
  if ('error' in r) {
    res.status(400).json(r);
    return;
  }
  res.json(r);
});

app.post('/api/powerup/use', requireAuth, (req, res) => {
  const user = (req as express.Request & { authUser: NonNullable<ReturnType<typeof store.userByToken>> }).authUser;
  const r = store.consumePowerUp(user.username, String(req.body?.key || '') as PowerUpKey);
  if ('error' in r) {
    res.status(400).json(r);
    return;
  }
  res.json(r);
});

app.post('/api/dog', requireAuth, (req, res) => {
  const user = (req as express.Request & { authUser: NonNullable<ReturnType<typeof store.userByToken>> }).authUser;
  const r = store.buyOrEquipDog(
    user.username,
    String(req.body?.dogId || 'none'),
    req.body?.name,
    Boolean(req.body?.buyCopy),
  );
  if ('error' in r) {
    res.status(400).json(r);
    return;
  }
  syncUserIntoLiveWorld(user.username);
  res.json(r);
});

app.post('/api/daily/claim', requireAuth, (req, res) => {
  const user = (req as express.Request & { authUser: NonNullable<ReturnType<typeof store.userByToken>> }).authUser;
  const r = store.claimDaily(user.username);
  if ('error' in r) {
    res.status(400).json(r);
    return;
  }
  res.json(r);
});

app.get('/api/streak', requireAuth, async (req, res) => {
  const user = (req as express.Request & { authUser: NonNullable<ReturnType<typeof store.userByToken>> }).authUser;
  const r = await store.getStreakStatus(user.username);
  if ('error' in r) {
    res.status(404).json(r);
    return;
  }
  res.json(r);
});

app.post('/api/streak/claim', requireAuth, async (req, res) => {
  const user = (req as express.Request & { authUser: NonNullable<ReturnType<typeof store.userByToken>> }).authUser;
  const r = await store.claimLoginStreak(user.username);
  if ('error' in r) {
    res.status(400).json(r);
    return;
  }
  await store.flushPendingSave();
  res.json(r);
});

app.post('/api/streak/claim-milestone', requireAuth, async (req, res) => {
  const user = (req as express.Request & { authUser: NonNullable<ReturnType<typeof store.userByToken>> }).authUser;
  const days = Number(req.body?.days || 0);
  const r = await store.claimStreakMilestone(user.username, days);
  if ('error' in r) {
    res.status(400).json(r);
    return;
  }
  await store.flushPendingSave();
  res.json(r);
});

function getWorldConfigPayload(): WorldConfigPayload {
  const s = store.getSettings();
  return {
    ballRaceMultiplier: Math.max(1, Number(s.ballRaceMultiplier) || 4),
    lockedStations: s.lockedStations || {},
  };
}

function broadcastWorldConfig() {
  io.emit('world:config', getWorldConfigPayload());
}

function validateWorldStationAccess(
  username: string,
  station: 'wheel' | 'slots' | 'minirace' | 'dice' | 'roulette',
  isAdmin = false,
): { wp?: WorldPlayerState; error?: string } {
  if (!isAdmin && store.isWorldStationLocked(station)) {
    return { error: 'This station is temporarily locked by an Administrator.' };
  }
  const wp = findWorldPlayerByUsername(username);
  if (!wp) return { error: 'Enter the 3D Plaza or Casino first.' };
  if (wp.sittingAt) {
    return { error: 'Stand up from your seat or table before using another station!' };
  }
  const isCasino = Boolean(wp.roomId?.startsWith('casino'));
  let coords: { x: number; y: number } | null = null;
  if (isCasino) {
    if (station === 'wheel') coords = CASINO_STATIONS.wheel;
    else if (station === 'slots') coords = CASINO_STATIONS.slots;
    else if (station === 'dice') coords = CASINO_STATIONS.dice;
    else if (station === 'roulette') coords = CASINO_STATIONS.roulette;
    else if (station === 'minirace') return { error: 'Go to Market Plaza to play Ball Race!' };
  } else {
    if (station === 'wheel') coords = MARKET_STATIONS.wheel;
    else if (station === 'slots') coords = MARKET_STATIONS.slots;
    else if (station === 'minirace') coords = MARKET_STATIONS.minirace;
    else return { error: 'Visit the Grand Casino for that game!' };
  }
  if (coords) {
    const dCur = Math.hypot(wp.x - coords.x, wp.y - coords.y);
    const dTarget = Math.hypot((wp.targetX ?? wp.x) - coords.x, (wp.targetY ?? wp.y) - coords.y);
    if (Math.min(dCur, dTarget) > 6.5) {
      return { error: 'Walk closer to the station machine before playing!' };
    }
  }
  return { wp };
}

app.get('/api/world/config', (_req, res) => {
  res.json(getWorldConfigPayload());
});

app.post('/api/world/wheel', requireAuth, (req, res) => {
  const user = (req as express.Request & { authUser: NonNullable<ReturnType<typeof store.userByToken>> }).authUser;
  const gate = validateWorldStationAccess(user.username, 'wheel', isStaffRank(user.rank));
  if (gate.error) {
    res.status(400).json({ error: gate.error });
    return;
  }
  const r = store.spinWheel(user.username);
  if ('error' in r) {
    res.status(400).json(r);
    return;
  }
  const wp = gate.wp || findWorldPlayerByUsername(user.username);
  if (wp) {
    const payload: WheelSpinBroadcast = {
      username: user.username,
      segmentIndex: r.segmentIndex,
      label: r.segment.label,
      startedAt: Date.now(),
      durationMs: 2200,
      rewardText: r.grantedItem ? `${r.segment.label}: ${r.grantedItem}` : r.segment.label,
    };
    io.to(`world:${wp.roomId}`).emit('world:wheel_spin', payload);
  }
  res.json(r);
});

app.post('/api/world/slots', requireAuth, (req, res) => {
  const user = (req as express.Request & { authUser: NonNullable<ReturnType<typeof store.userByToken>> }).authUser;
  const gate = validateWorldStationAccess(user.username, 'slots', isStaffRank(user.rank));
  if (gate.error) {
    res.status(400).json({ error: gate.error });
    return;
  }
  const r = store.playSlots(user.username, req.body?.betBlue);
  if ('error' in r) {
    res.status(400).json(r);
    return;
  }
  const wp = gate.wp || findWorldPlayerByUsername(user.username);
  if (wp) {
    const payload: SlotsSpinBroadcast = {
      username: user.username,
      reels: r.reels,
      winBlue: r.winBlue,
      winGold: r.winGold,
      wonItem: r.wonItem,
      startedAt: Date.now(),
      durationMs: 1400,
    };
    io.to(`world:${wp.roomId}`).emit('world:slots_spin', payload);
  }
  res.json(r);
});

app.post('/api/world/drink', requireAuth, (req, res) => {
  const user = (req as express.Request & { authUser: NonNullable<ReturnType<typeof store.userByToken>> }).authUser;
  if (!isStaffRank(user.rank) && store.isWorldStationLocked('bar')) {
    res.status(400).json({ error: 'The Happy Hour Bar is currently locked by an Administrator.' });
    return;
  }
  const wpCheck = findWorldPlayerByUsername(user.username);
  const seatId = wpCheck?.sittingAt || '';
  if (!wpCheck || (!seatId.startsWith('bar') && !seatId.startsWith('cbar'))) {
    res.status(400).json({ error: 'Sit on a bar stool first to order from the bartender!' });
    return;
  }
  const r = store.buyBarDrink(user.username, String(req.body?.drinkId || ''));
  if ('error' in r) {
    res.status(400).json(r);
    return;
  }
  const now = Date.now();
  const serveDurationMs = 1400;
  const drinkUntil = now + serveDurationMs + 3800;
  for (const [sid, wp] of worldPlayers.entries()) {
    if (wp.username.toLowerCase() === user.username.toLowerCase()) {
      wp.drunkLevel = r.drunkLevel;
      wp.drunkUpdatedAt = r.drunkUpdatedAt;
      wp.drinkKind = r.drink.id;
      wp.drinkingUntil = drinkUntil;
      worldPlayers.set(sid, wp);
      io.to(`world:${wp.roomId}`).emit('world:player_drink', {
        id: wp.id,
        drinkId: r.drink.id,
        drinkName: r.drink.name,
        drunkLevel: r.drunkLevel,
        drunkUpdatedAt: r.drunkUpdatedAt,
        drinkingUntil: drinkUntil,
        serveDurationMs,
        seatId: wp.sittingAt,
        x: wp.x,
        y: wp.y,
      });
      broadcastWorldState(wp.roomId);
    }
  }
  res.json(r);
});

app.post('/api/world/minirace', requireAuth, (req, res) => {
  const user = (req as express.Request & { authUser: NonNullable<ReturnType<typeof store.userByToken>> }).authUser;
  const gate = validateWorldStationAccess(user.username, 'minirace', isStaffRank(user.rank));
  if (gate.error) {
    res.status(400).json({ error: gate.error });
    return;
  }
  const wp = gate.wp!;
  const roomId: OpenWorldRoomId = wp.roomId || 'marketroom-a';
  let race = roomBallRaces.get(roomId);
  if (race && race.status === 'racing') {
    res.status(400).json({ error: 'Race already started — Spectator Mode only! Wait for the finish.' });
    return;
  }
  if (!race || race.status === 'finished' || race.status === 'idle') {
    if (race?.timer) clearTimeout(race.timer);
    race = {
      roomId,
      raceId: crypto.randomBytes(6).toString('hex'),
      status: 'lobby',
      startedAt: 0,
      durationMs: 12_500,
      multiplier: Math.max(1, Number(store.getSettings().ballRaceMultiplier) || 4),
      maxPlayers: 4,
      winner: null,
      lanes: { Red: [0], Blue: [0], Lime: [0], Gold: [0] },
      bets: [],
      timer: null,
    };
    roomBallRaces.set(roomId, race);
  }

  const existingIdx = race.bets.findIndex(b => b.username.toLowerCase() === user.username.toLowerCase());
  if (existingIdx < 0 && race.bets.length >= race.maxPlayers) {
    res.status(400).json({ error: 'Ball Race lobby is full (4/4 players max).' });
    return;
  }

  // If updating existing pre-race entry, refund previous bet atomically first
  if (existingIdx >= 0) {
    const prev = race.bets[existingIdx];
    store.refundBallRaceBet(user.username, prev.betBlue);
    race.bets.splice(existingIdx, 1);
  }

  const betAmount = req.body?.betBlue ?? req.body?.betGold;
  const betRes = store.placeBallRaceBet(user.username, betAmount, String(req.body?.pickedColor || ''));
  if ('error' in betRes) {
    const pubRace = toPublicBallRace(race);
    io.to(`world:${roomId}`).emit('world:minirace_sync', pubRace);
    res.status(400).json(betRes);
    return;
  }

  race.bets.push({
    username: user.username,
    color: betRes.color,
    betBlue: betRes.bet,
    ready: false,
  });
  race.multiplier = Math.max(1, Number(store.getSettings().ballRaceMultiplier) || 4);

  const pubRace = toPublicBallRace(race);
  io.to(`world:${roomId}`).emit('world:minirace_sync', pubRace);
  res.json({
    user: betRes.user,
    race: pubRace,
    acceptedBet: { color: betRes.color, betBlue: betRes.bet },
  });
});

app.post('/api/world/minirace/ready', requireAuth, (req, res) => {
  const user = (req as express.Request & { authUser: NonNullable<ReturnType<typeof store.userByToken>> }).authUser;
  const wp = findWorldPlayerByUsername(user.username);
  if (!wp) {
    res.status(400).json({ error: 'Enter the 3D Plaza first.' });
    return;
  }
  const roomId = wp.roomId || 'marketroom-a';
  const race = roomBallRaces.get(roomId);
  if (!race || race.status !== 'lobby') {
    res.status(400).json({ error: 'No active Ball Race lobby to ready up for.' });
    return;
  }
  const entry = race.bets.find(b => b.username.toLowerCase() === user.username.toLowerCase());
  if (!entry) {
    res.status(400).json({ error: 'Place a minimum 100 💎 stake in the lobby before readying up!' });
    return;
  }
  entry.ready = req.body?.ready !== false;

  if (race.bets.length >= 1 && race.bets.every(b => b.ready)) {
    startBallRaceSprint(roomId, race);
  } else {
    io.to(`world:${roomId}`).emit('world:minirace_sync', toPublicBallRace(race));
  }
  res.json({ race: toPublicBallRace(race) });
});

app.post('/api/world/minirace/leave', requireAuth, (req, res) => {
  const user = (req as express.Request & { authUser: NonNullable<ReturnType<typeof store.userByToken>> }).authUser;
  const wp = findWorldPlayerByUsername(user.username);
  const roomId: OpenWorldRoomId = wp?.roomId || 'marketroom-a';
  const race = roomBallRaces.get(roomId);
  if (!race || race.status !== 'lobby') {
    res.status(400).json({ error: 'Cannot leave after the race has started!' });
    return;
  }
  const idx = race.bets.findIndex(b => b.username.toLowerCase() === user.username.toLowerCase());
  if (idx < 0) {
    res.json({ race: toPublicBallRace(race), user: toPublicUser(user) });
    return;
  }
  const [removed] = race.bets.splice(idx, 1);
  const refRes = store.refundBallRaceBet(user.username, removed.betBlue);
  if (race.bets.length === 0) {
    race.status = 'idle';
  }
  const pubRace = toPublicBallRace(race);
  io.to(`world:${roomId}`).emit('world:minirace_sync', pubRace);
  res.json({ race: pubRace, user: refRes || toPublicUser(user) });
});

app.post('/api/world/dice', requireAuth, (req, res) => {
  const user = (req as express.Request & { authUser: NonNullable<ReturnType<typeof store.userByToken>> }).authUser;
  const gate = validateWorldStationAccess(user.username, 'dice', isStaffRank(user.rank));
  if (gate.error) {
    res.status(400).json({ error: gate.error });
    return;
  }
  const r = store.playCasinoDice(
    user.username,
    req.body?.currency === 'blue' ? 'blue' : 'gold',
    req.body?.bet,
    req.body?.pick,
  );
  if ('error' in r) {
    res.status(400).json(r);
    return;
  }
  const wp = gate.wp || findWorldPlayerByUsername(user.username);
  if (wp) {
    const payload: DiceRollBroadcast = {
      username: user.username,
      die1: r.die1,
      die2: r.die2,
      sum: r.sum,
      won: r.won,
      payout: r.payout,
      currency: r.currency === 'blue' ? 'blue' : 'gold',
      startedAt: Date.now(),
      durationMs: 1100,
    };
    io.to(`world:${wp.roomId}`).emit('world:dice_roll', payload);
  }
  res.json(r);
});

app.post('/api/world/roulette', requireAuth, (req, res) => {
  const user = (req as express.Request & { authUser: NonNullable<ReturnType<typeof store.userByToken>> }).authUser;
  const gate = validateWorldStationAccess(user.username, 'roulette', isStaffRank(user.rank));
  if (gate.error) {
    res.status(400).json({ error: gate.error });
    return;
  }
  const pick = req.body?.pick === 'black' ? 'black' : req.body?.pick === 'green' ? 'green' : 'red';
  const r = store.playCasinoRoulette(user.username, req.body?.betGold, pick);
  if ('error' in r) {
    res.status(400).json(r);
    return;
  }
  const wp = gate.wp || findWorldPlayerByUsername(user.username);
  if (wp) {
    const payload: RouletteSpinBroadcast = {
      username: user.username,
      pocket: r.pocket,
      color: r.color,
      won: r.won,
      payout: r.payout,
      startedAt: Date.now(),
      durationMs: 1300,
    };
    io.to(`world:${wp.roomId}`).emit('world:roulette_spin', payload);
  }
  res.json(r);
});

function verifyAtmSessionToken(username: string, atmTokenRaw: unknown): boolean {
  const tok = String(atmTokenRaw || '').trim();
  if (!tok) return false;
  const rec = atmUnlockTokens.get(tok);
  if (!rec) return false;
  if (rec.expiresAt <= Date.now()) {
    atmUnlockTokens.delete(tok);
    return false;
  }
  return rec.username.toLowerCase() === username.toLowerCase();
}

app.post('/api/bank/verify-password', requireAuth, (req, res) => {
  const user = (req as express.Request & { authUser: NonNullable<ReturnType<typeof store.userByToken>> }).authUser;
  const r = store.verifyUserPasswordForAtm(user.username, String(req.body?.password || ''));
  if ('error' in r) {
    res.status(401).json(r);
    return;
  }
  const atmToken = crypto.randomBytes(18).toString('hex');
  atmUnlockTokens.set(atmToken, { username: user.username, expiresAt: Date.now() + 15 * 60 * 1000 });
  res.json({ ...r, atmToken });
});

app.get('/api/bank/status', requireAuth, (req, res) => {
  const user = (req as express.Request & { authUser: NonNullable<ReturnType<typeof store.userByToken>> }).authUser;
  const r = store.getBankStatus(user.username);
  if ('error' in r) {
    res.status(400).json(r);
    return;
  }
  res.json(r);
});

app.post('/api/bank/open', requireAuth, (req, res) => {
  const user = (req as express.Request & { authUser: NonNullable<ReturnType<typeof store.userByToken>> }).authUser;
  if (!isStaffRank(user.rank) && store.isWorldStationLocked('bank')) {
    res.status(400).json({ error: 'The Bank ATM Vault is currently locked by an Administrator.' });
    return;
  }
  const atmTok = req.body?.atmToken || req.headers['x-atm-token'];
  if (!verifyAtmSessionToken(user.username, atmTok)) {
    res.status(401).json({ error: 'ATM password verification required.' });
    return;
  }
  const r = store.openBankAccount(user.username);
  if ('error' in r) {
    res.status(400).json(r);
    return;
  }
  res.json(r);
});

app.post('/api/bank/transfer', requireAuth, (req, res) => {
  const user = (req as express.Request & { authUser: NonNullable<ReturnType<typeof store.userByToken>> }).authUser;
  if (!isStaffRank(user.rank) && store.isWorldStationLocked('bank')) {
    res.status(400).json({ error: 'The Bank ATM Vault is currently locked by an Administrator.' });
    return;
  }
  const atmTok = req.body?.atmToken || req.headers['x-atm-token'];
  if (!verifyAtmSessionToken(user.username, atmTok)) {
    res.status(401).json({ error: 'ATM password verification required.' });
    return;
  }
  const action = req.body?.action === 'withdraw' ? 'withdraw' : 'deposit';
  const currency = req.body?.currency === 'blue' ? 'blue' : 'gold';
  const r = store.bankTransfer(user.username, action, currency, req.body?.amount);
  if ('error' in r) {
    res.status(400).json(r);
    return;
  }
  res.json(r);
});

app.post('/api/bank/lock-release', requireAuth, (req, res) => {
  const atmTok = String(req.body?.atmToken || '').trim();
  if (atmTok) atmUnlockTokens.delete(atmTok);
  res.json({ ok: true });
});

app.get('/api/friends', requireAuth, (req, res) => {
  const user = (req as express.Request & { authUser: NonNullable<ReturnType<typeof store.userByToken>> }).authUser;
  const r = store.getFriendsState(user.username, lookupLiveUserLocation);
  if ('error' in r) {
    res.status(404).json(r);
    return;
  }
  res.json(r);
});

app.post('/api/friends/request', requireAuth, (req, res) => {
  const user = (req as express.Request & { authUser: NonNullable<ReturnType<typeof store.userByToken>> }).authUser;
  const r = store.sendFriendRequest(user.username, String(req.body?.username || ''));
  if ('error' in r) {
    res.status(400).json(r);
    return;
  }
  if ('targetUsername' in r && r.targetUsername) {
    for (const sid of findSocketsByUsername(r.targetUsername)) {
      io.to(sid).emit('friends:updated');
    }
  }
  res.json(r);
});

app.post('/api/friends/respond', requireAuth, (req, res) => {
  const user = (req as express.Request & { authUser: NonNullable<ReturnType<typeof store.userByToken>> }).authUser;
  const r = store.respondFriendRequest(user.username, String(req.body?.fromUsername || ''), Boolean(req.body?.accept));
  if ('error' in r) {
    res.status(400).json(r);
    return;
  }
  if ('fromUsername' in r && r.fromUsername) {
    for (const sid of findSocketsByUsername(r.fromUsername)) {
      io.to(sid).emit('friends:updated');
    }
  }
  res.json(r);
});

app.post('/api/friends/remove', requireAuth, (req, res) => {
  const user = (req as express.Request & { authUser: NonNullable<ReturnType<typeof store.userByToken>> }).authUser;
  const target = String(req.body?.username || '');
  const r = store.removeFriend(user.username, target);
  if ('error' in r) {
    res.status(400).json(r);
    return;
  }
  for (const sid of findSocketsByUsername(target)) {
    io.to(sid).emit('friends:updated');
  }
  res.json(r);
});

app.post('/api/friends/gift', requireAuth, (req, res) => {
  const user = (req as express.Request & { authUser: NonNullable<ReturnType<typeof store.userByToken>> }).authUser;
  const target = String(req.body?.username || '').trim();
  const r = store.sendFriendCoinBasket(user.username, target);
  if ('error' in r) {
    res.status(400).json(r);
    return;
  }
  if (r.senderUser) pushUpdatedUserToSockets(user.username, r.senderUser);
  if (r.targetUser) {
    pushUpdatedUserToSockets(r.targetUser.username, r.targetUser);
    for (const sid of findSocketsByUsername(r.targetUser.username)) {
      io.to(sid).emit('friends:gift_received', {
        fromUsername: user.username,
        gold: r.giftGold,
      });
      io.to(sid).emit('friends:updated');
    }
  }
  res.json(r);
});

app.get('/api/players/online', requireAuth, (req, res) => {
  const user = (req as express.Request & { authUser: NonNullable<ReturnType<typeof store.userByToken>> }).authUser;
  const friendSet = new Set((user.friends || []).map(f => f.toLowerCase()));
  const seen = new Set<string>();
  const players: Array<{
    playerId?: number;
    username: string;
    skin: string;
    level: number;
    rank: UserRank;
    isFriend: boolean;
  }> = [];
  for (const uname of onlineUsers.values()) {
    const low = uname.toLowerCase();
    if (low === user.username.toLowerCase() || seen.has(low)) continue;
    seen.add(low);
    const u = store.userByUsername(uname);
    if (!u || u.banned) continue;
    players.push({
      playerId: u.playerId,
      username: u.username,
      skin: u.skin,
      level: u.level || 1,
      rank: u.rank || 'player',
      isFriend: friendSet.has(low),
    });
  }
  players.sort((a, b) => a.username.localeCompare(b.username));
  res.json({ players });
});

app.post('/api/player/privacy', requireAuth, (req, res) => {
  const user = (req as express.Request & { authUser: NonNullable<ReturnType<typeof store.userByToken>> }).authUser;
  const r = store.togglePrivacyLock(user.username);
  if ('error' in r) {
    res.status(400).json(r);
    return;
  }
  if ('user' in r && r.user) {
    pushUpdatedUserToSockets(user.username, r.user);
    syncUserIntoLiveWorld(user.username);
  }
  res.json(r);
});

app.get('/api/player/profile/:username', requireAuth, (req, res) => {
  const target = String(req.params.username || '').trim();
  if (!target) {
    res.status(400).json({ error: 'Username is required.' });
    return;
  }
  const isOnline = lookupLiveUserLocation(target).online;
  const profile = store.getInspectableProfile(target, isOnline);
  if (!profile) {
    res.status(404).json({ error: 'Player not found.' });
    return;
  }
  res.json({ profile });
});

app.post('/api/profile/customize', requireAuth, (req, res) => {
  const user = (req as express.Request & { authUser: NonNullable<ReturnType<typeof store.userByToken>> }).authUser;
  const r = store.updateProfileCustomization(user.username, {
    bio: typeof req.body?.bio === 'string' ? req.body.bio : undefined,
    avatarFrame: req.body?.avatarFrame,
    favoritePet: typeof req.body?.favoritePet === 'string' ? req.body.favoritePet : undefined,
    equippedTitle: typeof req.body?.equippedTitle === 'string' ? req.body.equippedTitle : undefined,
    victoryAnim: typeof req.body?.victoryAnim === 'string' ? req.body.victoryAnim : undefined,
    customColors: req.body?.customColors && typeof req.body.customColors === 'object' ? req.body.customColors : undefined,
  });
  if ('error' in r) {
    res.status(400).json(r);
    return;
  }
  if (r.user) {
    pushUpdatedUserToSockets(user.username, r.user);
    syncUserIntoLiveWorld(user.username);
  }
  res.json(r);
});

app.post('/api/profile/change-password', requireAuth, (req, res) => {
  const user = (req as express.Request & { authUser: NonNullable<ReturnType<typeof store.userByToken>> }).authUser;
  const oldPassword = String(req.body?.oldPassword || '');
  const newPassword = String(req.body?.newPassword || '');
  const r = store.changePassword(user.username, oldPassword, newPassword);
  if ('error' in r) {
    res.status(r.error === 'Current password is incorrect' ? 401 : 400).json(r);
    return;
  }
  res.json(r);
});

app.post('/api/mission/claim', requireAuth, (req, res) => {
  const user = (req as express.Request & { authUser: NonNullable<ReturnType<typeof store.userByToken>> }).authUser;
  const r = store.claimMission(user.username, String(req.body?.missionId || ''));
  if ('error' in r) {
    res.status(400).json(r);
    return;
  }
  res.json(r);
});

app.get('/api/quests', requireAuth, (req, res) => {
  const user = (req as express.Request & { authUser: NonNullable<ReturnType<typeof store.userByToken>> }).authUser;
  res.json(store.getDailyQuests(user.username));
});

app.post('/api/quests/claim', requireAuth, (req, res) => {
  const user = (req as express.Request & { authUser: NonNullable<ReturnType<typeof store.userByToken>> }).authUser;
  const r = store.claimDailyQuest(user.username, String(req.body?.questId || ''));
  if ('error' in r) {
    res.status(400).json(r);
    return;
  }
  res.json(r);
});

app.post('/api/quests/bonus', requireAuth, (req, res) => {
  const user = (req as express.Request & { authUser: NonNullable<ReturnType<typeof store.userByToken>> }).authUser;
  const r = store.claimDailyMissionsBonus(user.username);
  if ('error' in r) {
    res.status(400).json(r);
    return;
  }
  if (r.user) pushUpdatedUserToSockets(user.username, r.user);
  res.json(r);
});

app.post('/api/quests/heartbeat', requireAuth, (req, res) => {
  const user = (req as express.Request & { authUser: NonNullable<ReturnType<typeof store.userByToken>> }).authUser;
  res.json(store.tickMarketplaceTime(user.username));
});

// ---------- SINGLEPLAYER-TO-PLAYER ITEM WAGER CHALLENGES (ESCROWED) ----------
app.get('/api/challenges', requireAuth, (req, res) => {
  const user = (req as express.Request & { authUser: NonNullable<ReturnType<typeof store.userByToken>> }).authUser;
  res.json(store.listWagerChallenges(user.username));
});

app.get('/api/challenges/by-code/:code', (req, res) => {
  const ch = store.getWagerChallengeByCode(String(req.params.code || ''));
  if (!ch) {
    res.status(404).json({ error: 'Challenge code not found or expired.' });
    return;
  }
  res.json({ challenge: ch });
});

app.post('/api/challenges/create', requireAuth, (req, res) => {
  const user = (req as express.Request & { authUser: NonNullable<ReturnType<typeof store.userByToken>> }).authUser;
  const r = store.createWagerChallenge(user.username, {
    opponentUsername: typeof req.body?.opponentUsername === 'string' ? req.body.opponentUsername : undefined,
    targetType: req.body?.targetType === 'boxjumps' ? 'boxjumps' : 'score',
    targetValue: Number(req.body?.targetValue) || 0,
    itemRef: req.body?.itemRef,
  });
  if ('error' in r) {
    res.status(400).json(r);
    return;
  }
  pushUpdatedUserToSockets(user.username, r.creatorUser);
  recordPlayerEvent(user.username, `Challenged ${r.challenge.opponentUsername} (${r.challenge.itemName})`);
  for (const sid of findSocketsByUsername(r.challenge.opponentUsername)) {
    io.to(sid).emit('challenge:received', { challenge: r.challenge });
  }
  res.json(r);
});

app.post('/api/challenges/:id/respond', requireAuth, (req, res) => {
  const user = (req as express.Request & { authUser: NonNullable<ReturnType<typeof store.userByToken>> }).authUser;
  const accept = Boolean(req.body?.accept);
  const r = store.respondWagerChallenge(user.username, String(req.params.id || ''), accept);
  if ('error' in r) {
    res.status(400).json(r);
    return;
  }
  for (const [uname, pubUser] of Object.entries(r.updatedUsers)) {
    pushUpdatedUserToSockets(uname, pubUser);
  }
  recordPlayerEvent(user.username, `${accept ? 'Accepted' : 'Declined'} challenge from ${r.challenge.creatorUsername}`);
  for (const sid of findSocketsByUsername(r.challenge.creatorUsername)) {
    io.to(sid).emit('challenge:updated', { challenge: r.challenge });
  }
  for (const sid of findSocketsByUsername(r.challenge.opponentUsername)) {
    io.to(sid).emit('challenge:updated', { challenge: r.challenge });
  }
  res.json(r);
});

app.post('/api/challenges/:id/cancel', requireAuth, (req, res) => {
  const user = (req as express.Request & { authUser: NonNullable<ReturnType<typeof store.userByToken>> }).authUser;
  const r = store.cancelWagerChallenge(user.username, String(req.params.id || ''));
  if ('error' in r) {
    res.status(400).json(r);
    return;
  }
  pushUpdatedUserToSockets(user.username, r.creatorUser);
  for (const sid of findSocketsByUsername(r.challenge.opponentUsername)) {
    io.to(sid).emit('challenge:updated', { challenge: r.challenge });
  }
  res.json(r);
});

app.post('/api/challenges/:id/submit', requireAuth, (req, res) => {
  const user = (req as express.Request & { authUser: NonNullable<ReturnType<typeof store.userByToken>> }).authUser;
  const r = store.submitWagerChallengeResult(user.username, String(req.params.id || ''), Number(req.body?.achieved) || 0);
  if ('error' in r) {
    res.status(400).json(r);
    return;
  }
  for (const [uname, pubUser] of Object.entries(r.updatedUsers)) {
    pushUpdatedUserToSockets(uname, pubUser);
  }
  recordPlayerEvent(
    user.username,
    `${r.won ? 'Won' : 'Lost'} wager challenge vs ${r.challenge.creatorUsername} (${r.challenge.opponentAchieved ?? 0}/${r.challenge.targetValue})`,
  );
  for (const sid of [
    ...findSocketsByUsername(r.challenge.creatorUsername),
    ...findSocketsByUsername(r.challenge.opponentUsername),
  ]) {
    io.to(sid).emit('challenge:resolved', { challenge: r.challenge, won: r.won });
  }
  res.json(r);
});

// ---------- DEV MONITOR STAFF QUICK ACTIONS ----------
app.post('/api/dev/player/toast', async (req, res) => {
  const authHeader = String(req.headers.authorization || '');
  const tok = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  if (!tok || !(await authorizeDevToken(tok))) {
    res.status(403).json({ error: 'Staff authorization required.' });
    return;
  }
  const targetUsername = String(req.body?.username || '').trim();
  const message = String(req.body?.message || '').trim().slice(0, 220);
  if (!targetUsername || !message) {
    res.status(400).json({ error: 'Target username and message are required.' });
    return;
  }
  const actorUser = store.userByToken(tok);
  const actorAdmin = !actorUser ? await store.adminByTokenAsync(tok) : null;
  const fromName = actorUser?.username || actorAdmin?.actor || 'STAFF';
  const sids = findSocketsByUsername(targetUsername);
  for (const sid of sids) {
    io.to(sid).emit('player:toast', { from: fromName, message, ts: Date.now() });
  }
  recordPlayerEvent(targetUsername, `Staff message from ${fromName}`);
  store.recordAdminAudit('dev.toast', fromName, `Sent direct toast to ${targetUsername}: ${message}`, targetUsername);
  res.json({ ok: true, deliveredSockets: sids.length });
});

app.post('/api/dev/player/moderate', async (req, res) => {
  const authHeader = String(req.headers.authorization || '');
  const tok = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  if (!tok || !(await authorizeDevToken(tok))) {
    res.status(403).json({ error: 'Staff authorization required.' });
    return;
  }
  const targetUsername = String(req.body?.username || '').trim();
  const action = String(req.body?.action || '').trim();
  if (!targetUsername || !action) {
    res.status(400).json({ error: 'Username and action required.' });
    return;
  }
  const target = store.userByUsername(targetUsername);
  if (!target) {
    res.status(404).json({ error: 'Player not found.' });
    return;
  }
  const actorUser = store.userByToken(tok);
  const actorAdmin = !actorUser ? await store.adminByTokenAsync(tok) : null;
  const fromName = actorUser?.username || actorAdmin?.actor || 'STAFF';
  const sids = findSocketsByUsername(targetUsername);

  if (action === 'kick') {
    for (const sid of sids) {
      io.to(sid).emit('player:session_reset', { reason: `Removed from lobby/match by ${fromName}.` });
      io.to(sid).emit('player:toast', { from: fromName, message: 'You were kicked from the active lobby/match.', ts: Date.now() });
      removeFromRaceLobby(sid);
      removeFromMiniGameTable(sid);
      socketPlayerScreen.set(sid, 'menu');
    }
    recordPlayerEvent(targetUsername, `Kicked from lobby/match by ${fromName}`);
    store.recordAdminAudit('dev.kick', fromName, `Kicked ${targetUsername} from lobby/match`, targetUsername);
    broadcastDevPlayersList();
    res.json({ ok: true, action });
    return;
  }

  if (action === 'mute' || action === 'unmute') {
    const currentlyMuted = Boolean(target.muted && (!target.mutedUntil || target.mutedUntil > Date.now()));
    const wantMuted = action === 'mute';
    let r: { user?: UserProfile | ReturnType<typeof store.userByUsername>; muted?: boolean; error?: string } = { user: target, muted: currentlyMuted };
    if (currentlyMuted !== wantMuted) {
      const toggled = store.toggleMute(targetUsername);
      if ('error' in toggled) {
        res.status(400).json(toggled);
        return;
      }
      r = toggled;
    }
    if (r.user) pushUpdatedUserToSockets(targetUsername, r.user);
    for (const sid of sids) {
      io.to(sid).emit('player:toast', {
        from: fromName,
        message: wantMuted ? 'Your chat has been muted by staff.' : 'Your chat mute has been lifted.',
        ts: Date.now(),
      });
    }
    recordPlayerEvent(targetUsername, `${wantMuted ? 'Muted' : 'Unmuted'} by ${fromName}`);
    store.recordAdminAudit(`dev.${action}`, fromName, `${action} ${targetUsername}`, targetUsername);
    broadcastDevPlayersList();
    res.json({ ok: true, action, muted: wantMuted });
    return;
  }

  if (action === 'freeze' || action === 'unfreeze') {
    const durationSec = action === 'freeze' ? Math.max(10, Math.min(600, Number(req.body?.seconds) || 60)) : 0;
    const r = store.setUserFrozen(targetUsername, durationSec);
    if ('error' in r) {
      res.status(400).json(r);
      return;
    }
    if (r.user) pushUpdatedUserToSockets(targetUsername, r.user);
    for (const sid of sids) {
      io.to(sid).emit('player:frozen', { frozenUntil: r.frozenUntil, by: fromName });
    }
    recordPlayerEvent(targetUsername, `${action === 'freeze' ? `Frozen (${durationSec}s)` : 'Unfrozen'} by ${fromName}`);
    store.recordAdminAudit(`dev.${action}`, fromName, `${action} ${targetUsername}`, targetUsername);
    broadcastDevPlayersList();
    res.json({ ok: true, action, frozenUntil: r.frozenUntil });
    return;
  }

  if (action === 'reset_session') {
    for (const sid of sids) {
      removeFromRaceLobby(sid);
      removeFromMiniGameTable(sid);
      socketPlayerScreen.set(sid, 'menu');
      socketPlayerMeta.set(sid, { screen: 'menu', phase: '', score: 0, updatedAt: Date.now() });
      io.to(sid).emit('player:session_reset', { reason: `Session reset by ${fromName}. Returning to Main Menu.` });
    }
    recordPlayerEvent(targetUsername, `Session state reset by ${fromName}`);
    store.recordAdminAudit('dev.reset_session', fromName, `Reset stuck session for ${targetUsername}`, targetUsername);
    broadcastDevPlayersList();
    res.json({ ok: true, action });
    return;
  }

  res.status(400).json({ error: 'Unknown moderation action.' });
});

// ---------- RUN CREWS (CLANS & WEEKLY WARS) ----------
app.get('/api/crews', (req, res) => {
  const authHeader = String(req.headers.authorization || '');
  const tok = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  const u = tok ? store.userByToken(tok) : null;
  res.json(store.getCrewsState(u?.username));
});

app.post('/api/crews/create', requireAuth, async (req, res) => {
  const user = (req as express.Request & { authUser: NonNullable<ReturnType<typeof store.userByToken>> }).authUser;
  const r = store.createCrew(user.username, {
    name: String(req.body?.name || ''),
    tag: String(req.body?.tag || ''),
    emblem: typeof req.body?.emblem === 'string' ? req.body.emblem : undefined,
    color: typeof req.body?.color === 'string' ? req.body.color : undefined,
    description: typeof req.body?.description === 'string' ? req.body.description : undefined,
  });
  if ('error' in r) {
    res.status(400).json(r);
    return;
  }
  await store.flushPendingSave();
  if (r.user) pushUpdatedUserToSockets(user.username, r.user);
  io.emit('crews:updated');
  res.json(r);
});

app.post('/api/crews/request-join', requireAuth, async (req, res) => {
  const user = (req as express.Request & { authUser: NonNullable<ReturnType<typeof store.userByToken>> }).authUser;
  const r = store.requestJoinCrew(user.username, String(req.body?.crewId || ''));
  if ('error' in r) {
    res.status(400).json(r);
    return;
  }
  await store.flushPendingSave();
  for (const staffName of r.staffUsernames || []) {
    emitToUsername(staffName, 'crew:join_request', {
      crewId: r.crew.id,
      crewName: r.crew.name,
      crewTag: r.crew.tag,
      requesterUsername: r.requesterUsername,
    });
  }
  io.emit('crews:updated');
  res.json(r);
});

app.post('/api/crews/cancel-request', requireAuth, async (req, res) => {
  const user = (req as express.Request & { authUser: NonNullable<ReturnType<typeof store.userByToken>> }).authUser;
  const r = store.cancelJoinCrewRequest(user.username, String(req.body?.crewId || ''));
  if ('error' in r) {
    res.status(400).json(r);
    return;
  }
  await store.flushPendingSave();
  io.emit('crews:updated');
  res.json(r);
});

app.post('/api/crews/request-respond', requireAuth, async (req, res) => {
  const user = (req as express.Request & { authUser: NonNullable<ReturnType<typeof store.userByToken>> }).authUser;
  const r = store.respondJoinCrewRequest(
    user.username,
    String(req.body?.targetUsername || ''),
    Boolean(req.body?.approve),
  );
  if ('error' in r) {
    res.status(400).json(r);
    return;
  }
  await store.flushPendingSave();
  if (r.acceptedUser) {
    pushUpdatedUserToSockets(r.acceptedUser.username, r.acceptedUser);
    syncUserIntoLiveWorld(r.acceptedUser.username);
  }
  emitToUsername(r.targetUsername, 'crew:request_result', {
    approved: r.approved,
    crewId: r.crew.id,
    crewName: r.crew.name,
    crewTag: r.crew.tag,
  });
  io.emit('crews:updated');
  res.json(r);
});

app.post('/api/crews/invite', requireAuth, async (req, res) => {
  const user = (req as express.Request & { authUser: NonNullable<ReturnType<typeof store.userByToken>> }).authUser;
  const r = store.invitePlayerToCrew(user.username, String(req.body?.targetUsername || ''));
  if ('error' in r) {
    res.status(400).json(r);
    return;
  }
  await store.flushPendingSave();
  if (r.targetUser) {
    pushUpdatedUserToSockets(r.targetUser.username, r.targetUser);
    emitToUsername(r.targetUser.username, 'crew:invite_incoming', r.invite);
  }
  io.emit('crews:updated');
  res.json(r);
});

app.post('/api/crews/invite/respond', requireAuth, async (req, res) => {
  const user = (req as express.Request & { authUser: NonNullable<ReturnType<typeof store.userByToken>> }).authUser;
  const r = store.respondCrewInvite(
    user.username,
    String(req.body?.crewId || ''),
    Boolean(req.body?.accept),
  );
  if ('error' in r) {
    res.status(400).json(r);
    return;
  }
  await store.flushPendingSave();
  if (r.user) {
    pushUpdatedUserToSockets(r.user.username, r.user);
    syncUserIntoLiveWorld(r.user.username);
  }
  io.emit('crews:updated');
  res.json(r);
});

app.post('/api/crews/edit', requireAuth, async (req, res) => {
  const user = (req as express.Request & { authUser: NonNullable<ReturnType<typeof store.userByToken>> }).authUser;
  const r = store.editCrewDetails(user.username, {
    name: typeof req.body?.name === 'string' ? req.body.name : undefined,
    tag: typeof req.body?.tag === 'string' ? req.body.tag : undefined,
    emblem: typeof req.body?.emblem === 'string' ? req.body.emblem : undefined,
    color: typeof req.body?.color === 'string' ? req.body.color : undefined,
    description: typeof req.body?.description === 'string' ? req.body.description : undefined,
  });
  if ('error' in r) {
    res.status(400).json(r);
    return;
  }
  await store.flushPendingSave();
  for (const u of r.updatedUsers || []) {
    pushUpdatedUserToSockets(u.username, u);
  }
  io.emit('crews:updated');
  res.json(r);
});

app.post('/api/crews/role', requireAuth, async (req, res) => {
  const user = (req as express.Request & { authUser: NonNullable<ReturnType<typeof store.userByToken>> }).authUser;
  const role = String(req.body?.role || 'member') as 'admin' | 'mod' | 'member';
  const r = store.setCrewMemberRole(user.username, String(req.body?.targetUsername || ''), role);
  if ('error' in r) {
    res.status(400).json(r);
    return;
  }
  await store.flushPendingSave();
  io.emit('crews:updated');
  res.json(r);
});

app.post('/api/crews/transfer-leader', requireAuth, async (req, res) => {
  const user = (req as express.Request & { authUser: NonNullable<ReturnType<typeof store.userByToken>> }).authUser;
  const r = store.transferCrewLeadership(user.username, String(req.body?.newLeaderUsername || ''));
  if ('error' in r) {
    res.status(400).json(r);
    return;
  }
  await store.flushPendingSave();
  emitToUsername(r.newLeaderUsername, 'crew:request_result', {
    approved: true,
    crewId: r.crew.id,
    crewName: r.crew.name,
    crewTag: r.crew.tag,
    promotedLeader: true,
  });
  io.emit('crews:updated');
  res.json(r);
});

app.post('/api/crews/boost/tc', requireAuth, async (req, res) => {
  const user = (req as express.Request & { authUser: NonNullable<ReturnType<typeof store.userByToken>> }).authUser;
  const crewId = String(req.body?.crewId || '');
  const amount = Math.max(1, Math.min(20, Math.floor(Number(req.body?.amount) || 1)));
  const r = store.applyCrewBoost(crewId, user.username, amount, 'tc');
  if ('error' in r) {
    res.status(400).json(r);
    return;
  }
  await store.flushPendingSave();
  if (r.updatedUser) pushUpdatedUserToSockets(r.updatedUser.username, r.updatedUser);
  io.emit('crew:boosted', {
    crewId: r.crew.id,
    crewName: r.crew.name,
    crewTag: r.crew.tag,
    boostedBy: r.boostedBy,
    amount: r.amount,
    boostCount: r.crew.boostCount,
    boostLevel: r.crew.boostLevel,
  });
  io.emit('crews:updated');
  res.json(r);
});

app.post('/api/crews/boost/stripe-session', requireAuth, async (req, res) => {
  const user = (req as express.Request & { authUser: NonNullable<ReturnType<typeof store.userByToken>> }).authUser;
  const crewId = String(req.body?.crewId || '').trim();
  const amount = Number(req.body?.amount) === 5 ? 5 : 1;
  const crewsState = store.getCrewsState(user.username);
  const targetCrew = crewsState.crews.find(c => c.id === crewId);
  if (!targetCrew) {
    res.status(404).json({ error: 'Run Crew not found.' });
    return;
  }

  const cfg = store.getPublicStripeConfig();
  if (!cfg.enabled) {
    res.status(400).json({ error: 'Stripe Checkout is currently disabled by Administrator.' });
    return;
  }

  const priceUsd = amount === 5 ? 7.99 : 1.99;
  const amountStr = priceUsd.toFixed(2);
  const amountCents = Math.round(priceUsd * 100);
  const currency = (cfg.currency || 'USD').toLowerCase();
  const secretKey = String(process.env.STRIPE_SECRET_KEY || '').trim();

  const cutoff = Date.now() - 60 * 60 * 1000;
  for (const [sid, s] of pendingCrewBoostSessions.entries()) {
    if (s.createdAt < cutoff) pendingCrewBoostSessions.delete(sid);
  }

  if (secretKey) {
    try {
      const originUrl = resolveClientOriginUrl(req);
      const params = new URLSearchParams();
      params.set('mode', 'payment');
      params.set('success_url', `${originUrl}/?crew_boost_session_id={CHECKOUT_SESSION_ID}`);
      params.set('cancel_url', `${originUrl}/?crew_boost_cancelled=1`);
      params.set('line_items[0][price_data][currency]', currency);
      params.set(
        'line_items[0][price_data][product_data][name]',
        `${cfg.merchantLabel} — +${amount} Crew Boost${amount > 1 ? 's' : ''} for [${targetCrew.tag}] ${targetCrew.name}`,
      );
      params.set('line_items[0][price_data][unit_amount]', String(amountCents));
      params.set('line_items[0][quantity]', '1');
      params.set('client_reference_id', `${user.username}:${crewId}:${amount}`);
      params.set('metadata[username]', user.username);
      params.set('metadata[crewId]', crewId);
      params.set('metadata[boostAmount]', String(amount));

      const stripeRes = await fetch('https://api.stripe.com/v1/checkout/sessions', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${secretKey}`,
          'Content-Type': 'application/x-www-form-urlencoded',
        },
        body: params.toString(),
      });
      const stripeData = (await stripeRes.json().catch(() => ({}))) as {
        id?: string;
        url?: string;
        error?: { message?: string };
      };
      if (!stripeRes.ok || !stripeData.id) {
        res.status(502).json({ error: stripeData.error?.message || 'Stripe Checkout session creation failed.' });
        return;
      }
      pendingCrewBoostSessions.set(stripeData.id, {
        username: user.username,
        crewId,
        amount,
        isDemo: false,
        createdAt: Date.now(),
      });
      res.json({
        sessionId: stripeData.id,
        checkoutUrl: stripeData.url || '',
        mode: cfg.mode,
        isDemo: false,
        amountStr,
        currency: currency.toUpperCase(),
      });
      return;
    } catch (err) {
      res.status(502).json({ error: err instanceof Error ? err.message : 'Stripe API error.' });
      return;
    }
  }

  if (cfg.mode === 'live') {
    res.status(400).json({ error: 'Stripe Live mode requires server STRIPE_SECRET_KEY environment variable.' });
    return;
  }

  const demoSessionId = `CREWBOOST-TEST-${crypto.randomBytes(6).toString('hex').toUpperCase()}`;
  pendingCrewBoostSessions.set(demoSessionId, {
    username: user.username,
    crewId,
    amount,
    isDemo: true,
    createdAt: Date.now(),
  });
  res.json({
    sessionId: demoSessionId,
    checkoutUrl: '',
    mode: 'test',
    isDemo: true,
    amountStr,
    currency: currency.toUpperCase(),
  });
});

app.post('/api/crews/boost/verify-stripe', requireAuth, async (req, res) => {
  const user = (req as express.Request & { authUser: NonNullable<ReturnType<typeof store.userByToken>> }).authUser;
  const sessionId = String(req.body?.sessionId || '').trim();
  if (!sessionId) {
    res.status(400).json({ error: 'Missing Stripe sessionId.' });
    return;
  }
  if (consumedStripeSessions.has(sessionId)) {
    res.status(400).json({ error: 'This Crew Boost session has already been claimed.' });
    return;
  }

  const pending = pendingCrewBoostSessions.get(sessionId);
  let targetCrewId = '';
  let boostAmount = 1;
  let isDemo = false;

  if (pending?.isDemo) {
    if (pending.username.toLowerCase() !== user.username.toLowerCase()) {
      res.status(403).json({ error: 'Unauthorized test session.' });
      return;
    }
    const cfg = store.getPublicStripeConfig();
    if (cfg.mode !== 'test') {
      res.status(400).json({ error: 'Test checkout sessions are disabled in Live mode.' });
      return;
    }
    targetCrewId = pending.crewId;
    boostAmount = pending.amount;
    isDemo = true;
  } else {
    const secretKey = String(process.env.STRIPE_SECRET_KEY || '').trim();
    if (!secretKey) {
      res.status(400).json({ error: 'Server STRIPE_SECRET_KEY is missing or session is invalid.' });
      return;
    }
    try {
      const stripeRes = await fetch(`https://api.stripe.com/v1/checkout/sessions/${encodeURIComponent(sessionId)}`, {
        method: 'GET',
        headers: { Authorization: `Bearer ${secretKey}` },
      });
      const stripeData = (await stripeRes.json().catch(() => ({}))) as {
        id?: string;
        payment_status?: string;
        metadata?: { username?: string; crewId?: string; boostAmount?: string };
        error?: { message?: string };
      };
      if (!stripeRes.ok || !stripeData.id) {
        res.status(400).json({ error: stripeData.error?.message || 'Unable to verify Stripe session.' });
        return;
      }
      if (stripeData.payment_status !== 'paid') {
        res.status(400).json({ error: `Stripe payment not completed (${stripeData.payment_status || 'unpaid'}).` });
        return;
      }
      const ownerMeta = String(stripeData.metadata?.username || pending?.username || '').trim();
      if (!ownerMeta || ownerMeta.toLowerCase() !== user.username.toLowerCase()) {
        res.status(403).json({ error: 'This Stripe session does not belong to your account.' });
        return;
      }
      targetCrewId = String(stripeData.metadata?.crewId || pending?.crewId || '').trim();
      boostAmount = Math.max(1, Math.min(20, Number(stripeData.metadata?.boostAmount || pending?.amount || 1)));
    } catch (err) {
      res.status(502).json({ error: err instanceof Error ? err.message : 'Stripe verification failed.' });
      return;
    }
  }

  if (!targetCrewId) {
    res.status(400).json({ error: 'Missing Crew reference in Stripe session.' });
    return;
  }

  pendingCrewBoostSessions.delete(sessionId);
  consumedStripeSessions.add(sessionId);

  const r = store.applyCrewBoost(targetCrewId, user.username, boostAmount, 'stripe');
  if ('error' in r) {
    res.status(400).json(r);
    return;
  }
  await store.flushPendingSave();
  io.emit('crew:boosted', {
    crewId: r.crew.id,
    crewName: r.crew.name,
    crewTag: r.crew.tag,
    boostedBy: r.boostedBy,
    amount: r.amount,
    boostCount: r.crew.boostCount,
    boostLevel: r.crew.boostLevel,
  });
  io.emit('crews:updated');
  res.json({ ...r, isDemo });
});

app.post('/api/crews/join', requireAuth, async (req, res) => {
  const user = (req as express.Request & { authUser: NonNullable<ReturnType<typeof store.userByToken>> }).authUser;
  const r = store.requestJoinCrew(user.username, String(req.body?.crewId || ''));
  if ('error' in r) {
    res.status(400).json(r);
    return;
  }
  await store.flushPendingSave();
  for (const staffName of r.staffUsernames || []) {
    emitToUsername(staffName, 'crew:join_request', {
      crewId: r.crew.id,
      crewName: r.crew.name,
      crewTag: r.crew.tag,
      requesterUsername: r.requesterUsername,
    });
  }
  io.emit('crews:updated');
  res.json(r);
});

app.post('/api/crews/leave', requireAuth, async (req, res) => {
  const user = (req as express.Request & { authUser: NonNullable<ReturnType<typeof store.userByToken>> }).authUser;
  const r = store.leaveCrew(user.username);
  if ('error' in r) {
    res.status(400).json(r);
    return;
  }
  await store.flushPendingSave();
  if (r.user) pushUpdatedUserToSockets(user.username, r.user);
  io.emit('crews:updated');
  res.json(r);
});

app.post('/api/crews/kick', requireAuth, async (req, res) => {
  const user = (req as express.Request & { authUser: NonNullable<ReturnType<typeof store.userByToken>> }).authUser;
  const r = store.kickCrewMember(user.username, String(req.body?.username || ''));
  if ('error' in r) {
    res.status(400).json(r);
    return;
  }
  await store.flushPendingSave();
  if (r.kickedUser) {
    pushUpdatedUserToSockets(r.kickedUser.username, r.kickedUser);
    syncUserIntoLiveWorld(r.kickedUser.username);
  }
  io.emit('crews:updated');
  res.json(r);
});

// ---------- LIVE BIDDING WARS ROUTES ----------
app.get('/api/bidding', (_req, res) => {
  res.json(store.getBiddingState(biddingUsers.size));
});

app.post('/api/second-chance', requireAuth, (req, res) => {
  const user = (req as express.Request & { authUser: NonNullable<ReturnType<typeof store.userByToken>> }).authUser;
  const runId = typeof req.body?.runId === 'string' ? req.body.runId.slice(0, 80) : undefined;
  const r = store.useSecondChance(user.username, runId);
  if ('error' in r) {
    res.status(400).json(r);
    return;
  }
  pushUpdatedUserToSockets(user.username, r.user);
  res.json(r);
});

let cachedFfmpegPath: string | null | undefined;
function resolveFfmpegPath(): string | null {
  if (cachedFfmpegPath !== undefined) return cachedFfmpegPath;
  try {
    execFileSync('ffmpeg', ['-version'], { stdio: 'ignore', timeout: 3000 });
    cachedFfmpegPath = 'ffmpeg';
    return cachedFfmpegPath;
  } catch {
    // Fall through to bundled ffmpeg-static binary
  }
  const staticPath = typeof ffmpegStatic === 'string' ? ffmpegStatic : null;
  if (staticPath && fs.existsSync(staticPath)) {
    cachedFfmpegPath = staticPath;
    return cachedFfmpegPath;
  }
  cachedFfmpegPath = null;
  return null;
}

app.get('/api/replay/status', (_req, res) => {
  res.json({ mp4Transcode: Boolean(resolveFfmpegPath()) });
});

let activeMp4Conversions = 0;
function bufferLooksLikeMp4(buf: Buffer): boolean {
  return buf.length >= 12 && buf.toString('ascii', 4, 8) === 'ftyp';
}

app.post(
  '/api/replay/convert-mp4',
  requireAuth,
  express.raw({ type: ['video/*', 'application/octet-stream'], limit: '45mb' }),
  async (req, res) => {
    const ffmpegBin = resolveFfmpegPath();
    if (!ffmpegBin) {
      res.status(503).json({ error: 'MP4 transcoder is unavailable on this server.' });
      return;
    }
    const inputBuf = Buffer.isBuffer(req.body) ? req.body : null;
    if (!inputBuf || inputBuf.length < 256) {
      res.status(400).json({ error: 'Invalid or empty video payload.' });
      return;
    }
    if (activeMp4Conversions >= 2) {
      res.status(429).json({ error: 'Converter busy, please retry shortly.' });
      return;
    }
    activeMp4Conversions += 1;
    const isAlreadyMp4 = bufferLooksLikeMp4(inputBuf);
    const tmpId = `ballrun-${Date.now()}-${crypto.randomBytes(6).toString('hex')}`;
    const inPath = path.join(os.tmpdir(), `${tmpId}.${isAlreadyMp4 ? 'mp4' : 'webm'}`);
    const outPath = path.join(os.tmpdir(), `${tmpId}.out.mp4`);
    try {
      await fs.promises.writeFile(inPath, inputBuf);
      const args = isAlreadyMp4
        ? ['-y', '-i', inPath, '-c', 'copy', '-movflags', '+faststart', '-an', outPath]
        : [
            '-y',
            '-fflags',
            '+genpts+discardcorrupt',
            '-err_detect',
            'ignore_err',
            '-i',
            inPath,
            '-vf',
            'scale=trunc(iw/2)*2:trunc(ih/2)*2',
            '-r',
            '24',
            '-fps_mode',
            'cfr',
            '-c:v',
            'libx264',
            '-preset',
            'ultrafast',
            '-tune',
            'fastdecode',
            '-crf',
            '27',
            '-threads',
            '1',
            '-pix_fmt',
            'yuv420p',
            '-movflags',
            '+faststart',
            '-an',
            outPath,
          ];
      await new Promise<void>((resolve, reject) => {
        execFile(
          ffmpegBin,
          args,
          { timeout: 60_000, maxBuffer: 4 * 1024 * 1024 },
          (err, _stdout, stderr) => {
            if (err) {
              const tail = String(stderr || '').trim().split(/\r?\n/).slice(-3).join(' | ');
              reject(new Error(tail || err.message || 'FFmpeg exited with an error'));
            } else {
              resolve();
            }
          },
        );
      });
      const mp4Buf = await fs.promises.readFile(outPath);
      if (mp4Buf.length < 256) {
        res.status(500).json({ error: 'Converted MP4 was empty.' });
        return;
      }
      res.setHeader('Content-Type', 'video/mp4');
      res.setHeader('Content-Disposition', 'attachment; filename="ball-run-replay.mp4"');
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Cache-Control', 'no-store');
      res.send(mp4Buf);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      console.error('MP4 conversion failed:', msg);
      res.status(500).json({ error: `MP4 conversion failed: ${msg.slice(0, 180)}` });
    } finally {
      activeMp4Conversions = Math.max(0, activeMp4Conversions - 1);
      fs.promises.unlink(inPath).catch(() => {});
      fs.promises.unlink(outPath).catch(() => {});
    }
  },
);

// ===== SERVER-SYNCED IN-GAME REPLAY GALLERY (STAFF/DEVELOPER ACCESS) =====
interface ServerReplayClipMeta {
  id: string;
  username: string;
  mode: 'single' | 'multi';
  score: number;
  gold: number;
  blue: number;
  rank?: number;
  won?: boolean;
  label?: string;
  durationSec: number;
  format: 'mp4' | 'webm';
  mimeType: string;
  fileName: string;
  storedFile: string;
  sizeBytes: number;
  createdAt: number;
}

const REPLAYS_DIR = path.join(UPLOADS_DIR, 'replays');
const REPLAYS_INDEX_PATH = path.join(REPLAYS_DIR, 'index.json');
const MAX_REPLAYS_PER_USER = 5;
const MAX_REPLAYS_TOTAL = 40;
fs.mkdirSync(REPLAYS_DIR, { recursive: true });

function isDevMonitorRank(rank?: string | null): boolean {
  return rank === 'owner' || rank === 'developer' || rank === 'admin' || rank === 'co-admin';
}

async function authorizeDevToken(tok: string): Promise<boolean> {
  if (!tok) return false;
  const admin = await store.adminByTokenAsync(tok);
  if (admin && (admin.isMaster || isDevMonitorRank(admin.rank))) return true;
  const u = await store.userByTokenAsync(tok);
  if (u && isDevMonitorRank(u.rank)) return true;
  return false;
}

async function requireDevOrAdmin(req: express.Request, res: express.Response, next: express.NextFunction) {
  const qTok = typeof req.query.token === 'string' ? req.query.token : '';
  const tok = getBearer(req) || qTok;
  if (await authorizeDevToken(tok)) {
    next();
    return;
  }
  res.status(403).json({ error: 'Developer or Admin authorization required.' });
}

function loadReplaysIndex(): ServerReplayClipMeta[] {
  try {
    if (!fs.existsSync(REPLAYS_INDEX_PATH)) return [];
    const raw = JSON.parse(fs.readFileSync(REPLAYS_INDEX_PATH, 'utf8'));
    return Array.isArray(raw) ? raw : [];
  } catch {
    return [];
  }
}

function saveReplaysIndex(items: ServerReplayClipMeta[]) {
  try {
    fs.writeFileSync(REPLAYS_INDEX_PATH, JSON.stringify(items), 'utf8');
  } catch {
    // Ignore disk write failure
  }
}

app.post(
  '/api/replays/upload',
  requireAuth,
  express.raw({ type: ['video/*', 'application/octet-stream'], limit: '25mb' }),
  async (req, res) => {
    const user = (req as express.Request & { authUser: NonNullable<ReturnType<typeof store.userByToken>> }).authUser;
    const buf = Buffer.isBuffer(req.body) ? req.body : null;
    if (!buf || buf.length < 256) {
      res.status(400).json({ error: 'Invalid or empty replay video.' });
      return;
    }

    const isMp4 = bufferLooksLikeMp4(buf);
    const format: 'mp4' | 'webm' = isMp4 ? 'mp4' : 'webm';
    const mimeType = isMp4 ? 'video/mp4' : 'video/webm';
    const id = `rpl_${Date.now()}_${crypto.randomBytes(5).toString('hex')}`;
    const storedFile = `${id}.${format}`;
    const filePath = path.join(REPLAYS_DIR, storedFile);

    const mode = req.query.mode === 'multi' ? 'multi' : 'single';
    const score = Math.max(0, Math.floor(Number(req.query.score) || 0));
    const gold = Math.max(0, Math.floor(Number(req.query.gold) || 0));
    const blue = Math.max(0, Math.floor(Number(req.query.blue) || 0));
    const durationSec = Math.max(1, Math.min(3600, Math.floor(Number(req.query.durationSec) || 1)));
    const rankNum = Number(req.query.rank);
    const rank = Number.isFinite(rankNum) && rankNum > 0 ? Math.floor(rankNum) : undefined;
    const won = req.query.won === '1' || req.query.won === 'true';
    const label = typeof req.query.label === 'string' ? req.query.label.slice(0, 40) : undefined;
    const safeUser = user.username.replace(/[^a-z0-9_-]/gi, '_') || 'player';
    const fileName = `ball-run-${mode}-${safeUser}-${score}m.${format}`;

    try {
      await fs.promises.writeFile(filePath, buf);
      let index = loadReplaysIndex();
      // If replacing a just-uploaded webm clip with its upgraded mp4 version
      const replaceId = typeof req.query.replaceId === 'string' ? req.query.replaceId : '';
      if (replaceId) {
        const oldIdx = index.findIndex(
          c => c.id === replaceId && c.username.toLowerCase() === user.username.toLowerCase(),
        );
        if (oldIdx >= 0) {
          const old = index[oldIdx];
          fs.promises.unlink(path.join(REPLAYS_DIR, path.basename(old.storedFile))).catch(() => {});
          index.splice(oldIdx, 1);
        }
      }

      const meta: ServerReplayClipMeta = {
        id,
        username: user.username,
        mode,
        score,
        gold,
        blue,
        rank,
        won,
        label,
        durationSec,
        format,
        mimeType,
        fileName,
        storedFile,
        sizeBytes: buf.length,
        createdAt: Date.now(),
      };
      index.unshift(meta);

      // Trim per-player cap
      const userCount = new Map<string, number>();
      const kept: ServerReplayClipMeta[] = [];
      for (const item of index) {
        const k = item.username.toLowerCase();
        const c = userCount.get(k) || 0;
        if (c >= MAX_REPLAYS_PER_USER || kept.length >= MAX_REPLAYS_TOTAL) {
          fs.promises.unlink(path.join(REPLAYS_DIR, path.basename(item.storedFile))).catch(() => {});
          continue;
        }
        userCount.set(k, c + 1);
        kept.push(item);
      }
      saveReplaysIndex(kept);
      res.json({ ok: true, id: meta.id, format: meta.format });
    } catch (err) {
      fs.promises.unlink(filePath).catch(() => {});
      console.error('Replay upload failed:', err instanceof Error ? err.message : err);
      res.status(500).json({ error: 'Failed to store replay clip.' });
    }
  },
);

app.get('/api/dev/replays', requireDevOrAdmin, (req, res) => {
  const filterUser = typeof req.query.username === 'string' ? req.query.username.trim().toLowerCase() : '';
  const all = loadReplaysIndex();
  const counts: Record<string, number> = {};
  for (const c of all) {
    const k = c.username;
    counts[k] = (counts[k] || 0) + 1;
  }
  const clips = filterUser ? all.filter(c => c.username.toLowerCase() === filterUser) : all;
  res.json({
    clips: clips.map(({ storedFile: _sf, ...rest }) => rest),
    playerCounts: counts,
    totalCount: all.length,
  });
});

app.get('/api/dev/replays/file/:id', requireDevOrAdmin, (req, res) => {
  const rawId = String(req.params.id || '');
  if (!/^[a-zA-Z0-9_-]+$/.test(rawId)) {
    res.status(400).json({ error: 'Invalid replay id.' });
    return;
  }
  const meta = loadReplaysIndex().find(c => c.id === rawId);
  if (!meta) {
    res.status(404).json({ error: 'Replay not found.' });
    return;
  }
  const filePath = path.join(REPLAYS_DIR, path.basename(meta.storedFile));
  if (!fs.existsSync(filePath)) {
    res.status(404).json({ error: 'Replay file missing.' });
    return;
  }
  const stat = fs.statSync(filePath);
  const total = stat.size;
  const range = req.headers.range;
  res.setHeader('Content-Type', meta.mimeType || 'video/mp4');
  res.setHeader('Accept-Ranges', 'bytes');
  res.setHeader('Content-Disposition', `inline; filename="${meta.fileName.replace(/"/g, '')}"`);
  res.setHeader('Cache-Control', 'private, max-age=300');

  if (range) {
    const match = /bytes=(\d*)-(\d*)/.exec(range);
    const start = match && match[1] ? Number(match[1]) : 0;
    const end = match && match[2] ? Math.min(total - 1, Number(match[2])) : total - 1;
    if (start >= total || start > end || start < 0) {
      res.status(416).setHeader('Content-Range', `bytes */${total}`).end();
      return;
    }
    res.status(206);
    res.setHeader('Content-Range', `bytes ${start}-${end}/${total}`);
    res.setHeader('Content-Length', String(end - start + 1));
    fs.createReadStream(filePath, { start, end }).pipe(res);
    return;
  }
  res.setHeader('Content-Length', String(total));
  fs.createReadStream(filePath).pipe(res);
});

app.delete('/api/dev/replays/:id', requireDevOrAdmin, (req, res) => {
  const rawId = String(req.params.id || '');
  if (!/^[a-zA-Z0-9_-]+$/.test(rawId)) {
    res.status(400).json({ error: 'Invalid replay id.' });
    return;
  }
  const all = loadReplaysIndex();
  const idx = all.findIndex(c => c.id === rawId);
  if (idx < 0) {
    res.status(404).json({ error: 'Replay not found.' });
    return;
  }
  const [removed] = all.splice(idx, 1);
  saveReplaysIndex(all);
  fs.promises.unlink(path.join(REPLAYS_DIR, path.basename(removed.storedFile))).catch(() => {});
  res.json({ ok: true });
});

app.post('/api/score', requireAuth, (req, res) => {
  const user = (req as express.Request & { authUser: NonNullable<ReturnType<typeof store.userByToken>> }).authUser;
  const r = store.reportScore(user.username, req.body || {});
  if (!r) {
    res.status(400).json({ error: 'Could not save score' });
    return;
  }
  store.recordAnalyticsGame(user.username);
  io.emit('leaderboard', store.topScores(15));
  res.json(r);
});

app.post('/api/report-player', requireAuth, (req, res) => {
  const user = (req as express.Request & { authUser: NonNullable<ReturnType<typeof store.userByToken>> }).authUser;
  const r = store.fileReport(user.username, req.body?.target, req.body?.reason);
  if ('error' in r) {
    res.status(400).json(r);
    return;
  }
  res.json(r);
});

// ---------- ROOMS & CUSTOM LEVELS ROUTES ----------
app.get('/api/rooms', (_req, res) => {
  res.json(getRoomCounts());
});

app.get('/api/race/available-bots', requireAuth, (_req, res) => {
  const smart = (store.getBotsConfig().smartBots || [])
    .filter(b => b.enabled)
    .map(b => ({
      id: b.id,
      username: b.username,
      skin: b.skin,
      personality: b.personality,
      online: true,
    }));
  res.json({ bots: smart });
});

app.post('/api/analytics/visit', requireAuth, (req, res) => {
  const user = (req as express.Request & { authUser: NonNullable<ReturnType<typeof store.userByToken>> }).authUser;
  const screen = typeof req.body?.screen === 'string' ? req.body.screen.slice(0, 32) : undefined;
  const countVisit = req.body?.countVisit === true;
  store.recordAnalyticsVisit(user.username, { screen, countVisit, isGuest: user.username.toLowerCase().startsWith('guest') });
  res.json({ ok: true });
});

app.get('/api/levels', (_req, res) => {
  res.json({ levels: store.getPublishedLevels() });
});

app.get('/api/levels/my-slots', requireAuth, (req, res) => {
  const user = (req as express.Request & { authUser: NonNullable<ReturnType<typeof store.userByToken>> }).authUser;
  res.json({ slots: store.getUserEditorSlots(user.username) });
});

app.post('/api/levels/save', requireAuth, (req, res) => {
  const user = (req as express.Request & { authUser: NonNullable<ReturnType<typeof store.userByToken>> }).authUser;
  const r = store.saveEditorSlot(user.username, req.body?.slot, req.body || {});
  res.json(r);
});

app.post('/api/levels/verify', requireAuth, (req, res) => {
  const user = (req as express.Request & { authUser: NonNullable<ReturnType<typeof store.userByToken>> }).authUser;
  const r = store.verifyEditorLevel(user.username, String(req.body?.levelId || ''));
  if ('error' in r) {
    res.status(400).json(r);
    return;
  }
  res.json(r);
});

app.post('/api/levels/publish', requireAuth, (req, res) => {
  const user = (req as express.Request & { authUser: NonNullable<ReturnType<typeof store.userByToken>> }).authUser;
  const r = store.publishEditorLevel(user.username, String(req.body?.levelId || ''));
  if ('error' in r) {
    res.status(400).json(r);
    return;
  }
  res.json(r);
});

app.post('/api/levels/delete', requireAuth, (req, res) => {
  const user = (req as express.Request & { authUser: NonNullable<ReturnType<typeof store.userByToken>> }).authUser;
  const r = store.deleteEditorLevel(user.username, String(req.body?.levelId || ''));
  if ('error' in r) {
    res.status(400).json(r);
    return;
  }
  res.json(r);
});

app.post('/api/levels/play', requireAuth, (req, res) => {
  const r = store.recordLevelPlay(String(req.body?.levelId || ''), Boolean(req.body?.like));
  if ('error' in r) {
    res.status(404).json(r);
    return;
  }
  res.json(r);
});

app.post('/api/levels/clear', requireAuth, (req, res) => {
  const user = (req as express.Request & { authUser: NonNullable<ReturnType<typeof store.userByToken>> }).authUser;
  const r = store.recordCustomLevelClear(
    user.username,
    String(req.body?.levelId || ''),
    Number(req.body?.elapsedMs || 0),
  );
  if ('error' in r) {
    res.status(400).json(r);
    return;
  }
  res.json(r);
});

// ---------- ADMIN ROUTES ----------
app.get('/api/admin/status', (_req, res) => {
  res.json(store.getAdminStatus());
});

app.post('/api/admin/claim', (_req, res) => {
  res.status(403).json({ error: 'Admin password is managed directly in Supabase (public.admin_access.admin_passcode).' });
});

app.post('/api/admin/login', async (req, res) => {
  const limit = checkAdminRateLimit(req);
  if (limit.blocked) {
    res.status(429).json({ error: `Too many failed admin attempts. Try again in ${limit.retryMin} minute(s).` });
    return;
  }
  const playerTok = String(req.body?.playerToken || '').trim();
  const pu = playerTok ? await store.userByTokenAsync(playerTok) : null;
  const actorName = pu ? pu.username : 'ADMIN';
  const r = await store.adminLoginAsync(String(req.body?.passcode || ''), actorName);
  if ('error' in r) {
    recordAdminAuthFailure(req);
    res.status(401).json(r);
    return;
  }
  clearAdminAuthFailures(req);
  await store.flushPendingSave();
  res.json(r);
});

app.post('/api/admin/staff-session', async (req, res) => {
  const tok = String(req.body?.playerToken || '').trim() || getBearer(req);
  const r = store.staffAdminLogin(tok);
  if ('error' in r) {
    res.status(403).json(r);
    return;
  }
  await store.flushPendingSave();
  res.json(r);
});

app.post('/api/admin/change-passcode', requireAdmin, (_req, res) => {
  res.status(403).json({
    error: 'Admin password can only be changed directly in Supabase (public.admin_access.admin_passcode).',
  });
});

app.post('/api/admin/logout', requireAdmin, async (req, res) => {
  const actor = getAdminActor(req);
  store.recordAdminAudit('admin.logout', actor, `admin ${actor} logged out`);
  await store.logoutAdmin(getBearer(req));
  res.json({ success: true });
});

app.get('/api/admin/audit-logs', requireAdmin, requireAnyAdminPerm(['tab_dashboard', 'tab_players']), (_req, res) => {
  res.json({ logs: store.getAdminAuditLogs() });
});

app.get('/api/admin/me', requireAdmin, (req, res) => {
  const ctx = getAdminCtx(req);
  res.json({
    username: 'ADMIN',
    actor: ctx.actor,
    role: ctx.rank,
    rank: ctx.rank,
    permissions: ctx.permissions,
    isMaster: ctx.isMaster,
    idleTimeoutMs: 600000,
  });
});

app.get('/api/admin/stats', requireAdmin, requireAnyAdminPerm(['tab_dashboard', 'tab_players']), (_req, res) => {
  res.json(store.getAdminStats(onlineUsers.size));
});

app.get('/api/admin/world-state', requireAdmin, requireAnyAdminPerm(['tab_world', 'tab_dashboard', 'tab_trades']), (_req, res) => {
  const allRacePlayers: Array<RacePlayer & { roomId: RaceLobbyId }> = [];
  for (const [roomId, lobby] of raceLobbies.entries()) {
    for (const p of lobby.players.values()) {
      allRacePlayers.push({ ...p, roomId });
    }
  }
  res.json({
    online: [...onlineUsers.values()],
    worldPlayers: [...worldPlayers.values()],
    marketTraders: [...marketTraders.values()],
    marketOffers: [...marketOffers.values()].map(toPublicOffer),
    activeTrades: [...activeTrades.values()],
    racePlayers: allRacePlayers,
    roomCounts: getRoomCounts(),
    lockedRooms: store.getLockedRooms(),
    roomBans: store.getRoomBans(),
  });
});

app.get('/api/admin/trades', requireAdmin, requireAnyAdminPerm(['tab_trades', 'tab_dashboard']), (_req, res) => {
  res.json({ trades: store.getTradeLogs() });
});

app.get(
  '/api/admin/reputation-reviews',
  requireAdmin,
  requireAnyAdminPerm(['tab_trades', 'tab_dashboard', 'trust', 'scam']),
  (_req, res) => {
    res.json({ reviews: store.getTradeReputationReviews() });
  },
);

app.post(
  '/api/admin/reputation-reviews/decide',
  requireAdmin,
  requireAnyAdminPerm(['trust', 'scam']),
  async (req, res) => {
    const ctx = getAdminCtx(req);
    const reviewId = String(req.body?.reviewId || '').trim();
    const action = String(req.body?.action || '').trim() as
      | 'approve_trust'
      | 'approve_scam'
      | 'penalize_reporter'
      | 'reject';
    const adminNote = String(req.body?.adminNote || '').slice(0, 160);
    if (!['approve_trust', 'approve_scam', 'penalize_reporter', 'reject'].includes(action)) {
      res.status(400).json({ error: 'Invalid review decision action.' });
      return;
    }
    const neededPerm: AdminCommandPermission = action === 'approve_trust' ? 'trust' : 'scam';
    if (
      action !== 'reject' &&
      !ctx.isMaster &&
      !isSuperStaffRank(ctx.rank) &&
      !ctx.permissions.includes(neededPerm)
    ) {
      res.status(403).json({ error: `Permission denied: "${neededPerm}" permission required.` });
      return;
    }
    const r = store.decideTradeReputationReview(reviewId, action, ctx.actor, adminNote);
    if ('error' in r) {
      res.status(400).json(r);
      return;
    }
    if (r.affectedUser) {
      pushUpdatedUserToSockets(r.affectedUser.username, r.affectedUser);
      syncUserIntoLiveWorld(r.affectedUser.username);
    }
    store.recordAdminAudit(
      'trade.reputation_review',
      ctx.actor,
      `${action} review ${reviewId}: ${r.review.reporterUsername} -> ${r.review.targetUsername}`,
      r.review.targetUsername,
    );
    if (!(await commitAdminMutation(res))) return;
    io.to('admin:monitors').emit('admin:reputation_reviews_updated');
    res.json({ success: true, review: r.review, reviews: store.getTradeReputationReviews() });
  },
);

app.post('/api/trade/reputation-vote', requireAuth, async (req, res) => {
  const user = (req as express.Request & { authUser: NonNullable<ReturnType<typeof store.userByToken>> }).authUser;
  const promptId = String(req.body?.promptId || '').trim();
  const vote = req.body?.vote === 'scam' ? 'scam' : req.body?.vote === 'trust' ? 'trust' : null;
  const reason = String(req.body?.reason || '').trim().slice(0, 140);
  if (!promptId || !vote) {
    res.status(400).json({ error: 'Valid promptId and vote ("trust" or "scam") required.' });
    return;
  }
  const pending = pendingReputationPrompts.get(promptId);
  if (!pending || pending.expiresAt < Date.now()) {
    pendingReputationPrompts.delete(promptId);
    res.status(400).json({ error: 'This post-trade review prompt has expired or was already submitted.' });
    return;
  }
  if (pending.reporterUsername.toLowerCase() !== user.username.toLowerCase()) {
    res.status(403).json({ error: 'This review prompt belongs to another player.' });
    return;
  }
  pendingReputationPrompts.delete(promptId);

  const review = store.createTradeReputationReview({
    reporterUsername: pending.reporterUsername,
    targetUsername: pending.partnerUsername,
    vote,
    reason,
    totalTradesBetween: pending.totalTrades,
    totalItemsBetween: pending.totalItemsTraded,
  });
  await store.flushPendingSave();
  io.to('admin:monitors').emit('admin:reputation_review_new', review);
  res.json({ success: true, review });
});

app.get('/api/admin/game-logs', requireAdmin, requireAnyAdminPerm(['tab_trades', 'tab_dashboard']), (_req, res) => {
  res.json({ logs: store.getGameLogs() });
});

app.get('/api/admin/levels', requireAdmin, requireAdminPerm('tab_levels'), (_req, res) => {
  res.json({ levels: store.getAllLevelsForAdmin() });
});

app.post('/api/admin/levels/update', requireAdmin, requireAdminPerm('tab_levels'), async (req, res) => {
  const levelId = String(req.body?.levelId || '');
  const r = store.setLevelFlags(levelId, {
    topRated: typeof req.body?.topRated === 'boolean' ? req.body.topRated : undefined,
    hardest: typeof req.body?.hardest === 'boolean' ? req.body.hardest : undefined,
    published: typeof req.body?.published === 'boolean' ? req.body.published : undefined,
  });
  if ('error' in r) {
    res.status(404).json(r);
    return;
  }
  store.recordAdminAudit('level.update', getAdminActor(req), `Updated flags for level ${levelId}`, levelId);
  if (!(await commitAdminMutation(res))) return;
  res.json(r);
});

app.post('/api/admin/levels/delete', requireAdmin, requireAdminPerm('tab_levels'), async (req, res) => {
  const levelId = String(req.body?.levelId || '');
  const r = store.adminDeleteLevel(levelId);
  if ('error' in r) {
    res.status(404).json(r);
    return;
  }
  store.recordAdminAudit('level.delete', getAdminActor(req), `Deleted custom level ${levelId}`, levelId);
  if (!(await commitAdminMutation(res))) return;
  res.json(r);
});

app.get('/api/admin/rooms', requireAdmin, requireAnyAdminPerm(['tab_world', 'tab_dashboard']), (_req, res) => {
  res.json({
    roomCounts: getRoomCounts(),
    lockedRooms: store.getLockedRooms(),
    roomBans: store.getRoomBans(),
  });
});

function evictUserFromRoom(roomId: string, username: string, reason: string) {
  const low = username.toLowerCase();
  for (const [sid, trader] of marketTraders.entries()) {
    if (isBotSocketId(sid)) continue;
    if (trader.sectorId === roomId && trader.username.toLowerCase() === low) {
      io.to(sid).emit('market:error', { message: reason });
      io.to(sid).emit('room:locked_kick', { roomId });
      removeTraderFromMarketplace(sid);
    }
  }
  if ((RACE_LOBBIES as string[]).includes(roomId)) {
    const lobby = raceLobbies.get(roomId as RaceLobbyId);
    if (lobby) {
      for (const [sid, p] of lobby.players.entries()) {
        if (p.username.toLowerCase() === low) {
          io.to(sid).emit('race:error', { message: reason });
          io.to(sid).emit('room:locked_kick', { roomId });
          io.sockets.sockets.get(sid)?.leave(`race:${roomId}`);
          removeFromRaceLobby(sid);
        }
      }
    }
  }
  if (roomId.startsWith('minigame:')) {
    const kind = normalizeMiniGameKind(roomId.replace('minigame:', ''));
    for (const [sid, mp] of miniGamePlazaPlayers.entries()) {
      if (isBotSocketId(sid)) continue;
      if (mp.gameKind === kind && mp.username.toLowerCase() === low) {
        io.to(sid).emit('minigame:error', { message: reason });
        io.to(sid).emit('room:locked_kick', { roomId });
        leaveMiniGamePlaza(sid);
        removeFromMiniGameTable(sid);
      }
    }
  }
  if ((OPEN_WORLD_ROOMS as string[]).includes(roomId)) {
    for (const [sid, wp] of worldPlayers.entries()) {
      if (wp.roomId === roomId && wp.username.toLowerCase() === low) {
        io.to(sid).emit('world:error', { message: reason });
        io.to(sid).emit('room:locked_kick', { roomId });
        io.sockets.sockets.get(sid)?.leave(`world:${roomId}`);
        removeSocketFromCoinFlip(sid, wp.roomId);
        worldPlayers.delete(sid);
        broadcastWorldState(wp.roomId);
      }
    }
  }
}

app.post('/api/admin/rooms/ban-user', requireAdmin, requireAdminPerm('ban'), async (req, res) => {
  const roomId = String(req.body?.roomId || '').trim();
  const username = String(req.body?.username || '').trim();
  if (!roomId || !username) {
    res.status(400).json({ error: 'roomId and username are required' });
    return;
  }
  const r = store.banUserFromRoom(roomId, username);
  if ('error' in r) {
    res.status(400).json(r);
    return;
  }
  store.recordAdminAudit('room.ban', getAdminActor(req), `Banned ${r.targetUsername || username} from ${roomId}`, r.targetUsername || username);
  if (!(await commitAdminMutation(res))) return;
  evictUserFromRoom(roomId, r.targetUsername || username, `You have been banned from ${roomId} by an administrator.`);
  broadcastRoomCounts();
  res.json(r);
});

app.post('/api/admin/rooms/unban-user', requireAdmin, requireAdminPerm('ban'), async (req, res) => {
  const roomId = String(req.body?.roomId || '').trim();
  const username = String(req.body?.username || '').trim();
  if (!roomId || !username) {
    res.status(400).json({ error: 'roomId and username are required' });
    return;
  }
  const r = store.unbanUserFromRoom(roomId, username);
  store.recordAdminAudit('room.unban', getAdminActor(req), `Unbanned ${username} from ${roomId}`, username);
  if (!(await commitAdminMutation(res))) return;
  broadcastRoomCounts();
  res.json(r);
});

app.post('/api/admin/rooms/toggle-lock', requireAdmin, requireAdminPerm('tab_world'), async (req, res) => {
  const roomId = String(req.body?.roomId || '').trim();
  if (!roomId) {
    res.status(400).json({ error: 'roomId is required' });
    return;
  }
  const r = store.toggleRoomLock(roomId);
  store.recordAdminAudit('room.lock_toggle', getAdminActor(req), `${r.locked ? 'Locked' : 'Unlocked'} room ${roomId}`, roomId);
  if (!(await commitAdminMutation(res))) return;
  if (r.locked) {
    // Evict non-staff players currently inside that locked room
    for (const [sid, trader] of marketTraders.entries()) {
      if (isBotSocketId(sid)) continue;
      if (trader.sectorId === roomId && !isStaffRank(trader.rank)) {
        io.to(sid).emit('market:error', { message: `Marketplace ${roomId} was locked by an administrator.` });
        io.to(sid).emit('room:locked_kick', { roomId });
        removeTraderFromMarketplace(sid);
      }
    }
    if ((RACE_LOBBIES as string[]).includes(roomId)) {
      const lobby = raceLobbies.get(roomId as RaceLobbyId);
      if (lobby) {
        for (const [sid, p] of lobby.players.entries()) {
          const u = store.userByUsername(p.username);
          if (!isStaffRank(u?.rank)) {
            io.to(sid).emit('race:error', { message: `Lobby ${roomId} was locked by an administrator.` });
            io.to(sid).emit('room:locked_kick', { roomId });
            io.sockets.sockets.get(sid)?.leave(`race:${roomId}`);
            removeFromRaceLobby(sid);
          }
        }
      }
    }
    if (roomId.startsWith('minigame:')) {
      const kind = normalizeMiniGameKind(roomId.replace('minigame:', ''));
      for (const [sid, mp] of miniGamePlazaPlayers.entries()) {
        if (isBotSocketId(sid)) continue;
        if (mp.gameKind === kind && !isStaffRank(mp.rank)) {
          io.to(sid).emit('minigame:error', { message: `Mini-Game room "${MINIGAME_DISPLAY[kind]}" was locked by an administrator.` });
          io.to(sid).emit('room:locked_kick', { roomId });
          leaveMiniGamePlaza(sid);
          removeFromMiniGameTable(sid);
        }
      }
    }
    if ((OPEN_WORLD_ROOMS as string[]).includes(roomId)) {
      for (const [sid, wp] of worldPlayers.entries()) {
        if (wp.roomId === roomId && !isStaffRank(wp.rank)) {
          io.to(sid).emit('world:error', { message: `${WORLD_ROOM_DISPLAY[wp.roomId]} was locked by an administrator.` });
          io.to(sid).emit('room:locked_kick', { roomId });
          io.sockets.sockets.get(sid)?.leave(`world:${roomId}`);
          removeSocketFromCoinFlip(sid, wp.roomId);
          worldPlayers.delete(sid);
          broadcastWorldState(wp.roomId);
        }
      }
    }
  }
  broadcastRoomCounts();
  res.json(r);
});

app.get('/api/admin/market-offers', requireAdmin, requireAnyAdminPerm(['tab_trades', 'tab_world']), (_req, res) => {
  res.json({
    offers: [...marketOffers.values()].map(toPublicOffer),
    traders: [...marketTraders.values()],
  });
});

app.post('/api/admin/chat/clear', requireAdmin, requireAdminPerm('clear'), async (req, res) => {
  clearAllServerChats();
  store.recordAdminAudit('chat.clear', getAdminActor(req), 'Cleared all live marketplace & race chats.');
  await store.flushPendingSave();
  res.json({ success: true });
});

app.post('/api/admin/event/bonus-online', requireAdmin, requireAnyAdminPerm(['tab_world', 'addcoins']), async (req, res) => {
  const gold = Math.max(0, Math.floor(Number(req.body?.gold) || 0));
  const blue = Math.max(0, Math.floor(Number(req.body?.blue) || 0));
  const packs = Math.max(0, Math.floor(Number(req.body?.packs) || 0));
  const updated = store.giveOnlineBonus([...onlineUsers.values()], gold, blue, packs);
  store.recordAdminAudit(
    'event.bonus_online',
    getAdminActor(req),
    `Gifted ${Object.keys(updated).length} online player(s): +${gold}g +${blue}b +${packs}p`,
  );
  if (!(await commitAdminMutation(res))) return;
  for (const [uname, pubUser] of Object.entries(updated)) {
    pushUpdatedUserToSockets(uname, pubUser);
  }
  const summary = [gold > 0 ? `+${gold} Gold` : '', blue > 0 ? `+${blue} Blue` : '', packs > 0 ? `+${packs} Packs` : '']
    .filter(Boolean)
    .join(', ');
  if (summary) {
    io.emit('system:announcement', { text: `🎁 ADMIN SERVER GIFT FOR ONLINE PLAYERS: ${summary}!`, ts: Date.now() });
  }
  res.json({ success: true, count: Object.keys(updated).length });
});

app.get('/api/admin/players', requireAdmin, requireAdminPerm('tab_players'), (_req, res) => {
  res.json(store.getAllPlayers());
});

app.post('/api/admin/player/update', requireAdmin, requireAdminPerm('tab_players'), async (req, res) => {
  const uname = String(req.body?.username || '');
  const ctx = getAdminCtx(req);
  const existing = store.resolvePlayer(uname);
  if (existing && !canCtxAffectTarget(ctx, existing.rank)) {
    res.status(403).json({ error: 'Insufficient rank: cannot edit a player of equal or higher rank.' });
    return;
  }
  const reqRank = req.body?.rank;
  const changingRankOrPerms =
    (reqRank !== undefined && existing && reqRank !== existing.rank) ||
    req.body?.adminPermissions !== undefined;
  const safePayload: Record<string, unknown> = { ...(req.body || {}) };
  delete safePayload.adminPasscode;

  if (changingRankOrPerms) {
    if (!ctx.isMaster && !isSuperStaffRank(ctx.rank)) {
      res.status(403).json({ error: 'Only Owner or Master Admin can assign ranks or Admin permissions.' });
      return;
    }
    const limit = checkAdminRateLimit(req);
    if (limit.blocked) {
      res.status(429).json({ error: `Too many failed password attempts. Try again in ${limit.retryMin} minute(s).` });
      return;
    }
    const passcode = String(req.body?.adminPasscode || '');
    const passcodeOk = passcode ? await store.verifyAdminPasscodeAsync(passcode) : false;
    if (!passcodeOk) {
      recordAdminAuthFailure(req);
      res.status(403).json({
        error: 'Valid Master Admin Panel password is required to change ranks or permissions.',
      });
      return;
    }
    clearAdminAuthFailures(req);
  } else {
    delete safePayload.rank;
    delete safePayload.adminPermissions;
  }

  const r = store.updatePlayerFull(uname, safePayload);
  if ('error' in r) {
    res.status(400).json(r);
    return;
  }
  const actor = getAdminActor(req);
  store.recordAdminAudit('player.update', actor, `admin ${actor} updated profile fields for ${uname}`, uname);
  if (!(await commitAdminMutation(res))) return;
  pushUpdatedUserToSockets(r.user.username, r.user);
  syncUserIntoLiveWorld(r.user.username);
  res.json(r);
});

app.post('/api/admin/player/staff-permissions', requireAdmin, requireSuperStaff, async (req, res) => {
  const limit = checkAdminRateLimit(req);
  if (limit.blocked) {
    res.status(429).json({ error: `Too many failed password attempts. Try again in ${limit.retryMin} minute(s).` });
    return;
  }
  const passcode = String(req.body?.adminPasscode || '');
  const passcodeOk = passcode ? await store.verifyAdminPasscodeAsync(passcode) : false;
  if (!passcodeOk) {
    recordAdminAuthFailure(req);
    res.status(403).json({
      error: 'Invalid or missing Master Admin Panel password. Please enter the Admin Panel password to confirm.',
    });
    return;
  }
  clearAdminAuthFailures(req);

  const target = String(req.body?.username || req.body?.playerId || '').trim();
  const ctx = getAdminCtx(req);
  const existing = store.resolvePlayer(target);
  if (existing && !canCtxAffectTarget(ctx, existing.rank)) {
    res.status(403).json({ error: 'Insufficient rank: cannot edit a player of equal or higher rank.' });
    return;
  }
  const rank = req.body?.rank as UserRank | undefined;
  const permissions = Array.isArray(req.body?.adminPermissions) ? req.body.adminPermissions : undefined;
  const r = store.updateStaffAccess(target, rank, permissions);
  if ('error' in r) {
    res.status(400).json(r);
    return;
  }
  const actor = getAdminActor(req);
  store.recordAdminAudit(
    'player.staff_permissions',
    actor,
    `${actor} (password verified) set ${r.user.username} rank=${r.user.rank}, perms=${(r.user.adminPermissions || []).join(',') || 'none'}`,
    r.user.username,
  );
  if (!(await commitAdminMutation(res))) return;
  pushUpdatedUserToSockets(r.user.username, r.user);
  syncUserIntoLiveWorld(r.user.username);
  res.json(r);
});

app.post('/api/admin/command', requireAdmin, async (req, res) => {
  const commandText = String(req.body?.command || '').trim();
  if (!commandText) {
    res.status(400).json({ error: 'Command text is required.' });
    return;
  }
  const ctx = getAdminCtx(req);
  const cmdRes = executeSlashCommand(
    commandText.startsWith('/') ? commandText : `/${commandText}`,
    {
      actor: {
        username: ctx.actor,
        rank: ctx.rank,
        adminPermissions: ctx.permissions,
        isMaster: ctx.isMaster,
      },
      source: 'admin_panel',
    },
    serverCommandActions,
  );
  if (!cmdRes.handled) {
    res.status(400).json({ error: 'Unknown slash command. Try /clear, /alert-hey, /give-id-item-qty, /addcoins-id-qty, etc.' });
    return;
  }
  if (!cmdRes.ok) {
    res.status(403).json({ error: cmdRes.feedback });
    return;
  }
  await store.flushPendingSave();
  res.json({ success: true, message: cmdRes.feedback });
});

app.post('/api/world/admin/player-action', requireAuth, async (req, res) => {
  const actor = (req as express.Request & { authUser: NonNullable<ReturnType<typeof store.userByToken>> }).authUser;
  if (!isStaffRank(actor.rank) && !hasAnyCommandPermission(actor)) {
    res.status(403).json({ error: 'Staff rank or command permission required.' });
    return;
  }
  const action = String(req.body?.action || '').trim();
  const targetIdOrName = String(req.body?.target || '').trim();
  const target = store.resolvePlayer(targetIdOrName);
  if (!target) {
    res.status(404).json({ error: 'Target player not found.' });
    return;
  }
  const actorSuper = isSuperStaffRank(actor.rank);

  const permMap: Record<string, AdminCommandPermission> = {
    kick: 'kick',
    mute: 'mute',
    ban: 'ban',
    give_item: 'give',
    remove_item: 'remove',
    add_coins: 'addcoins',
    remove_coins: 'removecoins',
    add_diamonds: 'adddiamonds',
    remove_diamonds: 'removediamonds',
    give_trust: 'trust',
    remove_trust: 'trust',
    give_scam: 'scam',
    remove_scam: 'scam',
    rewipe: 'rewipe',
  };
  const neededPerm = permMap[action];
  if (!neededPerm) {
    res.status(400).json({ error: 'Unknown player action.' });
    return;
  }
  if (!hasStaffPermission(actor, neededPerm)) {
    res.status(403).json({ error: `Permission denied: you lack "${neededPerm}" permission.` });
    return;
  }
  const destructive = action !== 'give_item' && action !== 'add_coins' && action !== 'add_diamonds' && action !== 'give_trust';
  if (destructive && !actorSuper && getRankPower(actor.rank) <= getRankPower(target.rank)) {
    res.status(403).json({ error: 'Insufficient rank: cannot moderate a user of equal or higher rank.' });
    return;
  }

  let message = '';
  if (action === 'kick') {
    const reason = String(req.body?.reason || `Kicked in OpenWorld by ${actor.username}`).slice(0, 140);
    kickUsernameFromSockets(target.username, reason);
    store.recordAdminAudit('world.kick', actor.username, `Kicked ${target.username} (#${target.playerId})`, target.username);
    message = `👢 Kicked ${target.username} (#${target.playerId}).`;
  } else if (action === 'mute') {
    const r = store.toggleMute(target.username);
    if ('error' in r) { res.status(400).json(r); return; }
    pushUpdatedUserToSockets(r.user.username, r.user);
    syncUserIntoLiveWorld(r.user.username);
    store.recordAdminAudit('world.mute', actor.username, `${r.muted ? 'Muted' : 'Unmuted'} ${target.username}`, target.username);
    message = `🔇 ${target.username} is now ${r.muted ? 'MUTED' : 'UNMUTED'}.`;
  } else if (action === 'ban') {
    const r = store.toggleBan(target.username);
    if ('error' in r) { res.status(400).json(r); return; }
    if (r.banned) kickUsernameFromSockets(target.username, `Banned by ${actor.username}`);
    store.recordAdminAudit('world.ban', actor.username, `${r.banned ? 'Banned' : 'Unbanned'} ${target.username}`, target.username);
    message = `⛔ ${target.username} is now ${r.banned ? 'BANNED' : 'UNBANNED'}.`;
  } else if (action === 'give_item' || action === 'remove_item') {
    const query = String(req.body?.itemQuery || req.body?.itemId || '').trim();
    const kind = String(req.body?.kind || '').trim();
    const qty = Math.max(1, Math.min(100, Math.floor(Number(req.body?.amount) || 1)));
    const resolved = kind && query
      ? { kind, id: query, name: query }
      : store.findCatalogItemByQuery(query);
    if (!resolved) {
      res.status(400).json({ error: `Item "${query}" not found.` });
      return;
    }
    const r = action === 'give_item'
      ? store.grantItemToPlayer(target.username, resolved.kind, resolved.id, qty)
      : store.revokeItemFromPlayer(target.username, resolved.kind, resolved.id, qty);
    if ('error' in r) { res.status(400).json(r); return; }
    pushUpdatedUserToSockets(r.user.username, r.user);
    syncUserIntoLiveWorld(r.user.username);
    store.recordAdminAudit(`world.${action}`, actor.username, `${action} ${qty}x ${resolved.kind}:${resolved.id} for ${target.username}`, target.username);
    message = action === 'give_item'
      ? `🎁 Gave ${qty}× ${resolved.name} to ${target.username}.`
      : `🗑️ Removed ${qty}× ${resolved.name} from ${target.username}.`;
  } else if (action === 'add_coins' || action === 'remove_coins' || action === 'add_diamonds' || action === 'remove_diamonds') {
    const isDiamonds = action.endsWith('diamonds');
    const isRemove = action.startsWith('remove');
    const amount = Math.max(1, Math.min(isDiamonds ? 1_000_000 : 10_000_000, Math.floor(Number(req.body?.amount) || 0)));
    if (!amount) { res.status(400).json({ error: 'Enter a valid amount > 0.' }); return; }
    const delta = isRemove ? -amount : amount;
    const r = store.giveCoins(target.username, isDiamonds ? 0 : delta, isDiamonds ? delta : 0);
    if ('error' in r) { res.status(400).json(r); return; }
    pushUpdatedUserToSockets(r.user.username, r.user);
    store.recordAdminAudit(`world.${action}`, actor.username, `${isRemove ? '-' : '+'}${amount} ${isDiamonds ? 'Diamonds' : 'Coins'} for ${target.username}`, target.username);
    message = `${isDiamonds ? '💎' : '🪙'} ${isRemove ? 'Removed' : 'Added'} ${amount} ${isDiamonds ? 'Diamonds' : 'Coins'}.`;
  } else if (action === 'give_trust' || action === 'remove_trust' || action === 'give_scam' || action === 'remove_scam') {
    const isScam = action.endsWith('scam');
    const isRemove = action.startsWith('remove');
    const amount = Math.max(1, Math.min(10_000, Math.floor(Number(req.body?.amount) || 1)));
    const r = store.adjustReputation(target.username, isScam ? 'scamPoints' : 'trustPoints', isRemove ? -amount : amount);
    if ('error' in r) { res.status(400).json(r); return; }
    pushUpdatedUserToSockets(r.user.username, r.user);
    syncUserIntoLiveWorld(r.user.username);
    store.recordAdminAudit(`world.${action}`, actor.username, `${isRemove ? '-' : '+'}${amount} ${isScam ? 'Scam' : 'Trust'} for ${target.username}`, target.username);
    message = `${isScam ? '⚠️' : '🛡️'} ${target.username} now has ${r.trustPoints} Trust / ${r.scamPoints} Scam.`;
  } else if (action === 'rewipe') {
    const r = store.rewipePlayer(target.username);
    if ('error' in r) { res.status(400).json(r); return; }
    pushUpdatedUserToSockets(r.user.username, r.user);
    syncUserIntoLiveWorld(r.user.username);
    store.recordAdminAudit('world.rewipe', actor.username, `Rewiped ${target.username} (#${target.playerId})`, target.username);
    message = `♻️ Rewiped ${target.username} (#${target.playerId}).`;
  }

  await store.flushPendingSave();
  res.json({ success: true, message, targetUser: toPublicUser(target) });
});

app.post('/api/admin/player/grant-item', requireAdmin, requireAdminPerm('give'), async (req, res) => {
  const uname = String(req.body?.username || '');
  const kind = String(req.body?.kind || '');
  const itemId = String(req.body?.itemId || '');
  const qty = Math.max(1, Math.min(100, Math.floor(Number(req.body?.qty) || 1)));
  const r = store.grantItemToPlayer(uname, kind, itemId, qty);
  if ('error' in r) {
    res.status(400).json(r);
    return;
  }
  const actor = getAdminActor(req);
  store.recordAdminAudit('player.grant_item', actor, `admin ${actor} granted ${qty}x ${kind}:${itemId} to ${uname}`, uname);
  if (!(await commitAdminMutation(res))) return;
  pushUpdatedUserToSockets(r.user.username, r.user);
  res.json(r);
});

app.post('/api/admin/player/revoke-item', requireAdmin, requireAdminPerm('remove'), async (req, res) => {
  const uname = String(req.body?.username || '');
  const kind = String(req.body?.kind || '');
  const itemId = String(req.body?.itemId || '');
  const qty = Math.max(1, Math.min(100, Math.floor(Number(req.body?.qty) || 1)));
  const ctx = getAdminCtx(req);
  const target = store.resolvePlayer(uname);
  if (target && !canCtxAffectTarget(ctx, target.rank)) {
    res.status(403).json({ error: 'Insufficient rank: cannot remove items from a user of equal or higher rank.' });
    return;
  }
  const r = store.revokeItemFromPlayer(uname, kind, itemId, qty);
  if ('error' in r) {
    res.status(400).json(r);
    return;
  }
  const actor = getAdminActor(req);
  store.recordAdminAudit('player.revoke_item', actor, `admin ${actor} revoked ${r.removed}x ${kind}:${itemId} from ${uname}`, uname);
  if (!(await commitAdminMutation(res))) return;
  pushUpdatedUserToSockets(r.user.username, r.user);
  syncUserIntoLiveWorld(r.user.username);
  res.json(r);
});

app.post('/api/admin/player/give-coins', requireAdmin, async (req, res) => {
  const uname = String(req.body?.username || '');
  const g = Number(req.body?.gold) || 0;
  const b = Number(req.body?.blue) || 0;
  if (g > 0 && !hasAdminSessionPerm(req, 'addcoins')) {
    res.status(403).json({ error: 'Permission denied: missing "addcoins" permission.' });
    return;
  }
  if (g < 0 && !hasAdminSessionPerm(req, 'removecoins')) {
    res.status(403).json({ error: 'Permission denied: missing "removecoins" permission.' });
    return;
  }
  if (b > 0 && !hasAdminSessionPerm(req, 'adddiamonds')) {
    res.status(403).json({ error: 'Permission denied: missing "adddiamonds" permission.' });
    return;
  }
  if (b < 0 && !hasAdminSessionPerm(req, 'removediamonds')) {
    res.status(403).json({ error: 'Permission denied: missing "removediamonds" permission.' });
    return;
  }
  const ctx = getAdminCtx(req);
  const target = store.resolvePlayer(uname);
  if ((g < 0 || b < 0) && target && !canCtxAffectTarget(ctx, target.rank)) {
    res.status(403).json({ error: 'Insufficient rank: cannot deduct currency from a user of equal or higher rank.' });
    return;
  }
  const r = store.giveCoins(uname, g, b);
  if ('error' in r) {
    res.status(400).json(r);
    return;
  }
  const actor = getAdminActor(req);
  store.recordAdminAudit('player.give_coins', actor, `admin ${actor} adjusted ${g} gold / ${b} blue for ${uname}`, uname);
  if (!(await commitAdminMutation(res))) return;
  pushUpdatedUserToSockets(r.user.username, r.user);
  res.json(r);
});

app.post('/api/admin/player/toggle-mute', requireAdmin, requireAdminPerm('mute'), async (req, res) => {
  const uname = String(req.body?.username || '');
  const ctx = getAdminCtx(req);
  const target = store.resolvePlayer(uname);
  if (target && !canCtxAffectTarget(ctx, target.rank)) {
    res.status(403).json({ error: 'Insufficient rank: cannot mute a user of equal or higher rank.' });
    return;
  }
  const r = store.toggleMute(uname);
  if ('error' in r) {
    res.status(400).json(r);
    return;
  }
  const actor = getAdminActor(req);
  store.recordAdminAudit('player.mute', actor, `admin ${actor} ${r.muted ? 'muted' : 'unmuted'} ${uname}`, uname);
  if (!(await commitAdminMutation(res))) return;
  pushUpdatedUserToSockets(r.user.username, r.user);
  syncUserIntoLiveWorld(r.user.username);
  res.json(r);
});

app.post('/api/admin/player/toggle-ban', requireAdmin, requireAdminPerm('ban'), async (req, res) => {
  const uname = String(req.body?.username || '');
  const ctx = getAdminCtx(req);
  const target = store.resolvePlayer(uname);
  if (target && !canCtxAffectTarget(ctx, target.rank)) {
    res.status(403).json({ error: 'Insufficient rank: cannot ban a user of equal or higher rank.' });
    return;
  }
  const r = store.toggleBan(uname);
  if ('error' in r) {
    res.status(400).json(r);
    return;
  }
  const actor = getAdminActor(req);
  store.recordAdminAudit('player.ban', actor, `admin ${actor} ${r.banned ? 'banned' : 'unbanned'} ${uname}`, uname);
  if (!(await commitAdminMutation(res))) return;
  if (r.banned) {
    kickUsernameFromSockets(uname, 'Your account has been suspended by an administrator.');
  }
  res.json(r);
});

app.post('/api/admin/player/kick', requireAdmin, requireAdminPerm('kick'), (req, res) => {
  const uname = String(req.body?.username || '');
  const ctx = getAdminCtx(req);
  const target = store.resolvePlayer(uname);
  if (target && !canCtxAffectTarget(ctx, target.rank)) {
    res.status(403).json({ error: 'Insufficient rank: cannot kick a user of equal or higher rank.' });
    return;
  }
  const reason = String(req.body?.reason || 'Kicked from server by administrator.');
  const kicked = kickUsernameFromSockets(uname, reason);
  store.recordAdminAudit('player.kick', getAdminActor(req), `Kicked ${uname} (${kicked} socket(s))`, uname);
  res.json({ success: true, kicked });
});

app.post('/api/admin/player/delete', requireAdmin, requireSuperStaff, async (req, res) => {
  const uname = String(req.body?.username || '');
  const r = store.deletePlayer(uname);
  if ('error' in r) {
    res.status(400).json(r);
    return;
  }
  store.recordAdminAudit('player.delete', getAdminActor(req), `Deleted player account ${uname}`, uname);
  if (!(await commitAdminMutation(res))) return;
  kickUsernameFromSockets(uname, 'Account deleted by administrator.');
  res.json(r);
});

app.get('/api/admin/player/details/:username', requireAdmin, requireAdminPerm('tab_players'), (req, res) => {
  const uname = decodeURIComponent(String(req.params.username || ''));
  const r = store.getPlayerActivityDetails(uname);
  if ('error' in r) {
    res.status(404).json(r);
    return;
  }
  res.json(r);
});

app.get('/api/admin/banned-ips', requireAdmin, requireAdminPerm('tab_players'), (_req, res) => {
  res.json({ bannedIps: store.getBannedIps() });
});

app.post('/api/admin/player/ip-ban', requireAdmin, requireAdminPerm('ban'), async (req, res) => {
  const rawIp = String(req.body?.ip || '').trim();
  const uname = String(req.body?.username || '').trim();
  const reason = String(req.body?.reason || '').trim() || 'IP Banned by administrator.';
  const alsoBanAccount = req.body?.alsoBanAccount !== false;
  const ctx = getAdminCtx(req);
  if (uname) {
    const target = store.resolvePlayer(uname);
    if (target && !canCtxAffectTarget(ctx, target.rank)) {
      res.status(403).json({ error: 'Insufficient rank: cannot IP-ban a user of equal or higher rank.' });
      return;
    }
  }

  let targetIp = normalizeClientIp(rawIp);
  if (!targetIp && uname) {
    const found = store.getAllPlayers().find(p => p.username.toLowerCase() === uname.toLowerCase());
    if (found) {
      targetIp = normalizeClientIp(found.lastIp || found.registeredIp || '');
    }
    if (!targetIp) {
      for (const sid of findSocketsByUsername(uname)) {
        const sIp = socketIps.get(sid);
        if (sIp && sIp !== 'unknown') {
          targetIp = normalizeClientIp(sIp);
          break;
        }
      }
    }
  }
  if (!targetIp) {
    res.status(400).json({ error: 'No recorded IP address found for this player yet.' });
    return;
  }

  const r = store.banIp(targetIp, reason, uname || undefined, alsoBanAccount);
  if ('error' in r) {
    res.status(400).json(r);
    return;
  }
  store.recordAdminAudit(
    'player.ip_ban',
    getAdminActor(req),
    `IP Banned ${targetIp}${uname ? ` (${uname})` : ''}: ${reason}`,
    uname || targetIp,
  );
  if (!(await commitAdminMutation(res))) return;

  let kickedCount = 0;
  for (const [sid, sIp] of [...socketIps.entries()]) {
    if (normalizeClientIp(sIp) === targetIp) {
      const sock = io.sockets.sockets.get(sid);
      const sockUser = onlineUsers.get(sid);
      if (sock) {
        sock.emit('system:kicked', { reason: `Your IP address has been banned: ${reason}` });
        kickedCount += 1;
        if (sockUser) kickUsernameFromSockets(sockUser, `Your IP address has been banned: ${reason}`);
        else sock.disconnect(true);
      }
    }
  }
  for (const affected of r.affectedUsernames || []) {
    if (kickUsernameFromSockets(affected, `Your IP address has been banned: ${reason}`)) {
      kickedCount += 1;
    }
  }
  res.json({ success: true, bannedIp: targetIp, bannedIps: r.bannedIps, kickedCount });
});

app.post('/api/admin/player/ip-unban', requireAdmin, requireAdminPerm('ban'), async (req, res) => {
  const ip = String(req.body?.ip || '').trim();
  const r = store.unbanIp(ip);
  if ('error' in r) {
    res.status(400).json(r);
    return;
  }
  store.recordAdminAudit('player.ip_unban', getAdminActor(req), `Unbanned IP ${ip}`, ip);
  if (!(await commitAdminMutation(res))) return;
  res.json(r);
});

app.post('/api/admin/report/resolve', requireAdmin, requireAdminPerm('tab_dashboard'), async (req, res) => {
  const id = String(req.body?.id || '');
  const r = store.resolveReport(id);
  store.recordAdminAudit('report.resolve', getAdminActor(req), `Resolved player report ${id}`, id);
  if (!(await commitAdminMutation(res))) return;
  res.json(r);
});

app.post('/api/admin/item/upsert', requireAdmin, requireAdminPerm('tab_items'), async (req, res) => {
  const kind = String(req.body?.kind || '');
  const id = String(req.body?.id || '');
  const price = Number(req.body?.price || 0);
  const currency = req.body?.currency === 'blue' ? 'blue' : 'gold';
  const r = store.upsertItemPrice(kind, id, price, currency);
  if ('error' in r) {
    res.status(400).json(r);
    return;
  }
  store.recordAdminAudit('catalog.price', getAdminActor(req), `Updated price ${kind}:${id} -> ${price} ${currency}`, `${kind}:${id}`);
  if (!(await commitAdminMutation(res))) return;
  io.emit('catalog:sync', r.catalog);
  res.json(r);
});

app.post('/api/admin/upload-png', requireAdmin, requireAdminPerm('tab_items'), async (req, res) => {
  const dataUrl = String(req.body?.dataUrl || '');
  const prefixRaw = String(req.body?.prefix || 'asset')
    .toLowerCase()
    .replace(/[^a-z0-9_-]/g, '_');
  const match = dataUrl.match(/^data:image\/(png|jpeg|jpg|webp);base64,([A-Za-z0-9+/=]+)$/i);
  if (!match) {
    res.status(400).json({ error: 'Please select a valid PNG/WEBP/JPG image file.' });
    return;
  }
  const buf = Buffer.from(match[2], 'base64');
  if (buf.length > 6 * 1024 * 1024) {
    res.status(400).json({ error: 'Image file must be under 6 MB.' });
    return;
  }
  const ext = match[1].toLowerCase() === 'jpeg' || match[1].toLowerCase() === 'jpg' ? 'png' : match[1].toLowerCase();
  const filename = `${prefixRaw}_${Date.now()}_${crypto.randomBytes(4).toString('hex')}.${ext === 'webp' ? 'webp' : 'png'}`;
  try {
    await store.saveUploadFileAsync(filename, dataUrl);
    store.recordAdminAudit('catalog.upload_png', getAdminActor(req), `Uploaded asset ${filename}`, filename);
    await store.flushPendingSave();
    res.json({ url: `/uploads/${filename}` });
  } catch (err) {
    res.status(503).json({
      error: err instanceof Error ? err.message : 'Failed to upload image to Supabase cloud storage.',
    });
  }
});

app.post('/api/admin/catalog/add-item', requireAdmin, requireAdminPerm('tab_items'), async (req, res) => {
  const r = store.adminUpsertCatalogItem(req.body || {});
  if ('error' in r) {
    res.status(400).json(r);
    return;
  }
  store.recordAdminAudit(
    'catalog.upsert_item',
    getAdminActor(req),
    `Saved ${r.entry.kind}:${r.entry.id} (${r.entry.name})`,
    `${r.entry.kind}:${r.entry.id}`,
  );
  if (!(await commitAdminMutation(res))) return;
  io.emit('catalog:sync', r.catalog);
  res.json(r);
});

app.post('/api/admin/catalog/update-offset', requireAdmin, requireAdminPerm('tab_items'), async (req, res) => {
  const kind = String(req.body?.kind || '');
  const id = String(req.body?.id || '');
  const r = store.adminUpdateItemOffset(kind, id, {
    offsetX: req.body?.offsetX,
    offsetY: req.body?.offsetY,
    scale: req.body?.scale,
    scaleX: req.body?.scaleX,
    scaleY: req.body?.scaleY,
    topScale: req.body?.topScale,
    bottomScale: req.body?.bottomScale,
    flipX: req.body?.flipX,
    rotation: req.body?.rotation,
    imageUrl: req.body?.imageUrl,
  });
  if ('error' in r) {
    res.status(400).json(r);
    return;
  }
  store.recordAdminAudit('catalog.offset', getAdminActor(req), `Updated offset/warp for ${kind}:${id}`, `${kind}:${id}`);
  if (!(await commitAdminMutation(res))) return;
  io.emit('catalog:sync', r.catalog);
  res.json(r);
});

app.post('/api/admin/catalog/toggle-not-for-sale', requireAdmin, requireAdminPerm('tab_items'), async (req, res) => {
  const kind = String(req.body?.kind || '');
  const id = String(req.body?.id || '');
  const r = store.toggleItemNotForSale(kind, id);
  if ('error' in r) {
    res.status(400).json(r);
    return;
  }
  store.recordAdminAudit('catalog.exclusive', getAdminActor(req), `Marked ${kind}:${id} notForSale=${r.notForSale}`, `${kind}:${id}`);
  if (!(await commitAdminMutation(res))) return;
  io.emit('catalog:sync', r.catalog);
  res.json(r);
});

app.get('/api/admin/catalog/export', requireAdmin, requireAdminPerm('tab_items'), (_req, res) => {
  res.json(store.exportCatalogBundle());
});

app.post('/api/admin/catalog/import', requireAdmin, requireAdminPerm('tab_items'), async (req, res) => {
  const mode = req.body?.mode === 'replace' ? 'replace' : 'merge';
  const r = store.importCatalogBundle(req.body?.bundle || req.body?.data, mode);
  if ('error' in r) {
    res.status(400).json(r);
    return;
  }
  store.recordAdminAudit('catalog.import', getAdminActor(req), `Imported ${r.importedItems} catalog items (${mode}).`);
  if (!(await commitAdminMutation(res))) return;
  io.emit('catalog:sync', r.catalog);
  res.json(r);
});

app.post('/api/admin/catalog/remove-item', requireAdmin, requireAdminPerm('tab_items'), async (req, res) => {
  const kind = String(req.body?.kind || '');
  const id = String(req.body?.id || '');
  const r = store.adminRemoveCatalogItem(kind, id);
  if ('error' in r) {
    res.status(400).json(r);
    return;
  }
  store.recordAdminAudit('catalog.delete', getAdminActor(req), `Deleted ${kind}:${id} (${r.affectedUsers.length} user(s) cleaned)`, `${kind}:${id}`);
  if (!(await commitAdminMutation(res))) return;
  io.emit('catalog:sync', r.catalog);
  for (const pubUser of r.affectedUsers) {
    pushUpdatedUserToSockets(pubUser.username, pubUser);
    syncUserIntoLiveWorld(pubUser.username);
  }
  res.json({ success: true, affectedCount: r.affectedUsers.length, catalog: r.catalog });
});

app.post('/api/admin/force-reload', requireAdmin, requireAnyAdminPerm(['tab_world', 'tab_items', 'tab_settings']), (req, res) => {
  store.recordAdminAudit('system.force_reload', getAdminActor(req), `Broadcasted force reload (${io.engine.clientsCount} sockets).`);
  io.emit('catalog:sync', store.getCatalogSync());
  io.emit('system:force_reload', { ts: Date.now() });
  res.json({ success: true, notifiedSockets: io.engine.clientsCount });
});

app.post('/api/admin/announce', requireAdmin, requireAdminPerm('alert'), (req, res) => {
  const text = String(req.body?.message || '').trim().slice(0, 220);
  if (!text) {
    res.status(400).json({ error: 'Announcement message required' });
    return;
  }
  store.recordAdminAudit('system.announce', getAdminActor(req), `Announcement: ${text}`);
  broadcastAdminAnnouncement(text);
  res.json({ success: true });
});

app.get('/api/admin/settings', requireAdmin, requireAdminPerm('tab_settings'), (_req, res) => {
  res.json(store.getSettings());
});

app.post('/api/admin/settings/update', requireAdmin, requireAdminPerm('tab_settings'), async (req, res) => {
  const r = store.updateSettings(req.body || {});
  store.recordAdminAudit('settings.update', getAdminActor(req), 'Updated global server economy & access settings.');
  if (!(await commitAdminMutation(res))) return;
  broadcastWorldConfig();
  io.emit('catalog:sync', store.getCatalogSync());
  for (const [rId, br] of roomBallRaces.entries()) {
    if (br.status !== 'racing') {
      br.multiplier = Math.max(1, Number(r.settings.ballRaceMultiplier) || 4);
      io.to(`world:${rId}`).emit('world:minirace_sync', toPublicBallRace(br));
    }
  }
  res.json(r);
});

app.post('/api/admin/settings/loading-bg/upload', requireAdmin, requireAdminPerm('tab_settings'), async (req, res) => {
  const dataUrl = String(req.body?.dataUrl || '');
  const match = dataUrl.match(/^data:image\/(png|jpeg|jpg|webp);base64,([A-Za-z0-9+/=]+)$/i);
  if (!match) {
    res.status(400).json({ error: 'Please select a valid PNG, JPG, or WEBP image file.' });
    return;
  }
  const buf = Buffer.from(match[2], 'base64');
  if (buf.length > 6 * 1024 * 1024) {
    res.status(400).json({ error: 'Image file must be under 6 MB.' });
    return;
  }
  const rawExt = match[1].toLowerCase();
  const ext = rawExt === 'webp' ? 'webp' : rawExt === 'png' ? 'png' : 'jpg';
  const filename = `loading_bg_${Date.now()}_${crypto.randomBytes(4).toString('hex')}.${ext}`;
  try {
    await store.saveUploadFileAsync(filename, dataUrl);
    const url = `/uploads/${filename}`;
    const updated = store.updateSettings({ loadingBackgroundUrl: url });
    store.recordAdminAudit('settings.loading_bg', getAdminActor(req), `Uploaded loading background ${filename}`, filename);
    if (!(await commitAdminMutation(res))) return;
    io.emit('catalog:sync', store.getCatalogSync());
    res.json({ url, settings: updated.settings });
  } catch (err) {
    res.status(503).json({
      error: err instanceof Error ? err.message : 'Failed to store loading background image.',
    });
  }
});

app.post('/api/admin/world/station-lock', requireAdmin, requireAdminPerm('tab_world'), async (req, res) => {
  const station = String(req.body?.station || '').trim() as OpenWorldStationKey;
  const validKeys: OpenWorldStationKey[] = ['minirace', 'slots', 'wheel', 'dice', 'roulette', 'coinflip', 'bank', 'bar'];
  if (!validKeys.includes(station)) {
    res.status(400).json({ error: 'Invalid station key.' });
    return;
  }
  const r = store.toggleWorldStationLock(station);
  store.recordAdminAudit('world.station_lock', getAdminActor(req), `${r.locked ? 'Locked' : 'Unlocked'} OpenWorld station: ${station}`, station);
  if (!(await commitAdminMutation(res))) return;
  broadcastWorldConfig();
  res.json({ ...r, worldConfig: getWorldConfigPayload() });
});

app.get('/api/admin/db/export', requireAdmin, requireAdminPerm('tab_settings'), (_req, res) => {
  res.json(store.exportDB());
});

app.post('/api/admin/db/import', requireAdmin, requireSuperStaff, async (req, res) => {
  const r = store.importDB(req.body?.data);
  if ('error' in r) {
    res.status(400).json(r);
    return;
  }
  store.recordAdminAudit('db.import', getAdminActor(req), 'Imported JSON database snapshot.');
  if (!(await commitAdminMutation(res))) return;
  res.json(r);
});

app.post('/api/admin/db/reset', requireAdmin, requireSuperStaff, async (req, res) => {
  const r = store.resetDB();
  store.recordAdminAudit('db.reset', getAdminActor(req), 'Reset server database to clean initial state.');
  if (!(await commitAdminMutation(res))) return;
  res.json(r);
});

app.get('/api/admin/supabase/status', requireAdmin, requireAdminPerm('tab_settings'), (_req, res) => {
  res.json(store.getDbStatus());
});

app.post('/api/admin/supabase/migrate', requireAdmin, requireAdminPerm('tab_settings'), async (_req, res) => {
  const result = await store.migrateLocalToSupabase();
  if (!result.ok) {
    res.status(400).json(result);
    return;
  }
  io.emit('catalog:sync', store.getCatalogSync());
  res.json(result);
});

app.post('/api/admin/supabase/reload', requireAdmin, requireAdminPerm('tab_settings'), async (_req, res) => {
  const status = await store.reloadFromSupabase();
  io.emit('catalog:sync', store.getCatalogSync());
  res.json({ ok: status.connected, status });
});

// ---------- ADMIN BOT CONTROL & MONITORING ROUTES (SEPARATED) ----------
let botsEngine!: ReturnType<typeof createBotsEngine>;

app.get('/api/admin/bots/state', requireAdmin, requireAnyAdminPerm(['tab_bot_monitor', 'tab_market_bot', 'tab_minigame_bots']), (_req, res) => {
  res.json(botsEngine.getAdminBotsPayload());
});

app.post('/api/admin/bots/market/config', requireAdmin, requireAdminPerm('tab_market_bot'), async (req, res) => {
  store.updateMarketBotConfig(req.body || {});
  store.recordAdminAudit('bots.market_config', getAdminActor(req), 'Updated Marketplace Bot config & valuation rules.');
  if (!(await commitAdminMutation(res))) return;
  botsEngine.syncAllPresence();
  res.json(botsEngine.getAdminBotsPayload());
});

app.post('/api/admin/bots/minigames/config', requireAdmin, requireAdminPerm('tab_minigame_bots'), async (req, res) => {
  const gameKind = normalizeMiniGameKind(req.body?.gameKind);
  store.updateMiniGameBotConfig(gameKind, req.body || {});
  store.recordAdminAudit('bots.minigame_config', getAdminActor(req), `Updated ${gameKind} bot config.`, gameKind);
  if (!(await commitAdminMutation(res))) return;
  botsEngine.syncAllPresence();
  res.json(botsEngine.getAdminBotsPayload());
});

app.post('/api/admin/bots/inventory', requireAdmin, requireAnyAdminPerm(['tab_bot_monitor', 'tab_market_bot', 'tab_minigame_bots']), async (req, res) => {
  const username = String(req.body?.username || '').trim();
  const action = String(req.body?.action || '').trim();
  const target = store.userByUsername(username);
  if (!target || !target.isBot) {
    res.status(404).json({ error: 'Bot account not found.' });
    return;
  }

  let r: { success?: boolean; error?: string } = { error: 'Invalid inventory action.' };
  if (action === 'set_balance') {
    r = store.adminSetBotBalance(username, Number(req.body?.gold) || 0, Number(req.body?.blue) || 0);
  } else if (action === 'grant_item') {
    r = store.grantItemToPlayer(username, String(req.body?.kind || ''), String(req.body?.itemId || ''));
  } else if (action === 'revoke_item') {
    r = store.revokeItemFromPlayer(username, String(req.body?.kind || ''), String(req.body?.itemId || ''));
  }

  if (r.error) {
    res.status(400).json(r);
    return;
  }
  store.recordAdminAudit('bots.inventory', getAdminActor(req), `Bot ${username} (${action})`, username);
  if (!(await commitAdminMutation(res))) return;
  botsEngine.syncAllPresence();
  res.json(botsEngine.getAdminBotsPayload());
});

app.post('/api/admin/bots/command', requireAdmin, requireAnyAdminPerm(['tab_bot_monitor', 'tab_market_bot', 'tab_minigame_bots']), (req, res) => {
  const r = botsEngine.executeCommand(req.body || {});
  if (r && 'error' in r && r.error) {
    res.status(400).json(r);
    return;
  }
  store.recordAdminAudit('bots.command', getAdminActor(req), `Executed ${req.body?.scope || 'bot'} command: ${req.body?.action || ''}`);
  res.json({ ...(r || {}), state: botsEngine.getAdminBotsPayload() });
});

app.post('/api/admin/bots/logs/clear', requireAdmin, requireAnyAdminPerm(['tab_bot_monitor', 'tab_market_bot', 'tab_minigame_bots']), async (req, res) => {
  store.clearBotLogs();
  store.recordAdminAudit('bots.logs_clear', getAdminActor(req), 'Cleared Bot Monitoring logs.');
  if (!(await commitAdminMutation(res))) return;
  botsEngine.emitAdminState();
  res.json({ success: true, state: botsEngine.getAdminBotsPayload() });
});

app.post('/api/admin/bots/fleet/settings', requireAdmin, requireAnyAdminPerm(['tab_bot_monitor', 'tab_market_bot']), async (req, res) => {
  const body = req.body || {};
  store.updateSmartBotsConfig({
    ...(typeof body.smartFleetEnabled === 'boolean' ? { smartFleetEnabled: body.smartFleetEnabled } : {}),
    ...(typeof body.smartMarketTargetA === 'number' ? { smartMarketTargetA: body.smartMarketTargetA } : {}),
    ...(Array.isArray(body.smartBots) ? { smartBots: body.smartBots } : {}),
  });
  store.recordAdminAudit('bots.fleet_settings', getAdminActor(req), 'Updated Smart Bot Fleet settings.');
  if (!(await commitAdminMutation(res))) return;
  botsEngine.syncAllPresence();
  res.json(botsEngine.getAdminBotsPayload());
});

app.post('/api/admin/bots/fleet/upsert', requireAdmin, requireAnyAdminPerm(['tab_bot_monitor', 'tab_market_bot']), async (req, res) => {
  const username = String(req.body?.username || '').trim();
  if (!username || username.length < 2) {
    res.status(400).json({ error: 'Bot username must be at least 2 characters.' });
    return;
  }
  store.upsertSmartBot({ ...req.body, username });
  store.recordAdminAudit('bots.fleet_upsert', getAdminActor(req), `Saved Smart Bot ${username}`, username);
  if (!(await commitAdminMutation(res))) return;
  botsEngine.syncAllPresence();
  res.json(botsEngine.getAdminBotsPayload());
});

app.post('/api/admin/bots/fleet/delete', requireAdmin, requireAnyAdminPerm(['tab_bot_monitor', 'tab_market_bot']), async (req, res) => {
  const botId = String(req.body?.botId || '').trim();
  if (!botId) {
    res.status(400).json({ error: 'botId is required.' });
    return;
  }
  botsEngine.removeSmartBotPresence(botId);
  store.deleteSmartBot(botId);
  store.recordAdminAudit('bots.fleet_delete', getAdminActor(req), `Removed Smart Bot ${botId}`, botId);
  if (!(await commitAdminMutation(res))) return;
  botsEngine.syncAllPresence();
  res.json(botsEngine.getAdminBotsPayload());
});

app.post('/api/admin/bots/fleet/command', requireAdmin, requireAnyAdminPerm(['tab_bot_monitor', 'tab_market_bot']), (req, res) => {
  const r = botsEngine.executeSmartFleetCommand(req.body || {});
  if (r && 'error' in r && r.error) {
    res.status(400).json(r);
    return;
  }
  store.recordAdminAudit('bots.fleet_command', getAdminActor(req), `Smart fleet command: ${req.body?.action || ''} (${req.body?.botId || 'all'})`);
  res.json({ ...(r || {}), state: botsEngine.getAdminBotsPayload() });
});

app.get('/api/admin/bots/fleet/logs', requireAdmin, requireAnyAdminPerm(['tab_bot_monitor', 'tab_market_bot']), (req, res) => {
  const botId = String(req.query?.botId || '').trim();
  if (!botId) {
    res.status(400).json({ error: 'botId is required.' });
    return;
  }
  const fleet = store.getBotsConfig().smartBots || [];
  const bot = fleet.find(b => b.id === botId);
  if (!bot) {
    res.status(404).json({ error: 'Smart bot not found.' });
    return;
  }
  const details = store.getBotDetailedLogs(bot.id, bot.username);
  res.json({ ...details, bot });
});

// ---------- REAL-TIME SOCKET.IO (MULTIPLAYER RACE + OPEN WORLD + LIVE TRADING + COINFLIP) ----------
const OPEN_WORLD_ROOMS: OpenWorldRoomId[] = [
  'marketroom-a',
  'marketroom-b',
  'casino-a',
  'casino-b',
];

type PublicRaceLobbyId = 'fast-lane' | 'chill-runs' | 'run-crew' | 'speed-trials';
const RACE_LOBBIES: PublicRaceLobbyId[] = ['fast-lane', 'chill-runs', 'run-crew', 'speed-trials'];

const WORLD_ROOM_DISPLAY: Record<OpenWorldRoomId, string> = {
  'marketroom-a': 'MarketRooms A',
  'marketroom-b': 'MarketRooms B',
  'casino-a': 'Casino A',
  'casino-b': 'Casino B',
};

const RACE_LOBBY_DISPLAY: Record<PublicRaceLobbyId, string> = {
  'fast-lane': 'Fast Lane',
  'chill-runs': 'Chill Runs',
  'run-crew': 'Run Crew',
  'speed-trials': 'Speed Trials',
};

function getRaceLobbyDisplay(roomId: string, lobby?: RaceLobbyState): string {
  if ((RACE_LOBBIES as string[]).includes(roomId)) {
    return RACE_LOBBY_DISPLAY[roomId as PublicRaceLobbyId];
  }
  if (lobby?.isPrivate) {
    return lobby.hostUsername ? `Private Race (${lobby.hostUsername})` : 'Private Race';
  }
  return 'Private Race';
}

function normalizeWorldRoom(raw: unknown): OpenWorldRoomId {
  const s = String(raw || '');
  return (OPEN_WORLD_ROOMS as string[]).includes(s) ? (s as OpenWorldRoomId) : 'marketroom-a';
}

function normalizeRaceLobby(raw: unknown): RaceLobbyId {
  const s = String(raw || '');
  if ((RACE_LOBBIES as string[]).includes(s)) return s as RaceLobbyId;
  if (s.startsWith('private-') && raceLobbies.has(s as RaceLobbyId)) {
    return s as RaceLobbyId;
  }
  return 'fast-lane';
}

interface RacePlayer {
  id: string;
  username: string;
  playerId?: number;
  rank?: UserRank;
  skin: string;
  equipped: ReturnType<typeof toPublicUser>['equipped'];
  dog: string;
  ready: boolean;
  alive: boolean;
  score: number;
  roundScores: number[];
  totalScore: number;
  roundPlacements: number[];
  roundPoints: number[];
  totalPoints: number;
  y: number;
  vy: number;
  frame: number;
  flipAngle?: number;
  pxOffset?: number;
  sliding?: boolean;
}

interface RaceLobbyState {
  phase: 'lobby' | 'countdown' | 'running' | 'intermission' | 'podium';
  seed: number;
  round: number;
  maxRounds: number;
  countdownTimer: ReturnType<typeof setTimeout> | null;
  roundTimer: ReturnType<typeof setTimeout> | null;
  botSimTimer?: ReturnType<typeof setInterval> | null;
  players: Map<string, RacePlayer>;
  chat: RaceChatMessage[];
  wager: RaceWagerState | null;
  isPrivate?: boolean;
  hostUsername?: string;
  invitedUsernames?: Set<string>;
}

interface WorldPlayerRecord extends WorldPlayerState {
  roomId: OpenWorldRoomId;
}

interface PendingTradeInvite {
  tradeId: string;
  fromSocketId: string;
  fromUsername: string;
  toSocketId: string;
  toUsername: string;
  createdAt: number;
}

interface ServerTradeState extends ActiveTradeSession {
  socketA: string;
  socketB: string;
}

interface CasinoRoomCoinFlipState {
  tables: CoinFlipTableState[];
  history: Array<'H' | 'T'>;
}

const MARKET_SECTORS: MarketplaceSectorId[] = ['sector-a', 'sector-b', 'sector-c'];
const MARKET_SECTOR_DISPLAY: Record<MarketplaceSectorId, string> = {
  'sector-a': 'Marketplace Sector A',
  'sector-b': 'Marketplace Sector B',
  'sector-c': 'Marketplace Sector C',
};
const VALID_OFFER_CATEGORIES: OfferCategory[] = ['normal', 'prem', 'rare', 'event', 'ultra', 'cash'];

function normalizeMarketSector(raw: unknown): MarketplaceSectorId {
  const s = String(raw || '');
  return (MARKET_SECTORS as string[]).includes(s) ? (s as MarketplaceSectorId) : 'sector-a';
}

interface ServerMarketOffer extends MarketplaceOffer {
  makerSocketId: string;
  buyerSocketId: string | null;
}

const onlineUsers = new Map<string, string>();
const socketSessionTokens = new Map<string, string>();
const socketPlayerScreen = new Map<string, string>();
const socketPlayerMeta = new Map<
  string,
  {
    screen: string;
    phase?: string;
    score?: number;
    gold?: number;
    blue?: number;
    boxjumps?: number;
    round?: number;
    maxRounds?: number;
    opponent?: string;
    wagerText?: string;
    pingMs?: number;
    updatedAt: number;
  }
>();
const socketConnectedAt = new Map<string, number>();
const socketPingMs = new Map<string, number>();
const playerRecentEvents = new Map<string, Array<{ ts: number; text: string }>>();
const devMonitorSockets = new Set<string>();

function recordPlayerEvent(username: string, text: string) {
  const key = (username || '').trim().toLowerCase();
  if (!key || !text) return;
  const clean = String(text).trim().slice(0, 120);
  if (!clean) return;
  const list = playerRecentEvents.get(key) || [];
  if (list[0]?.text === clean && Date.now() - list[0].ts < 2500) return;
  list.unshift({ ts: Date.now(), text: clean });
  if (list.length > 10) list.length = 10;
  playerRecentEvents.set(key, list);
}

function isSocketDevMonitorAuthorized(sock: { id: string; isAdminSocket?: boolean; username?: string }): boolean {
  if (sock.isAdminSocket) return true;
  const uname = sock.username || onlineUsers.get(sock.id);
  if (!uname) return false;
  const u = store.userByUsername(uname);
  return Boolean(u && isDevMonitorRank(u.rank));
}

function buildLivePlayersSnapshot() {
  const seen = new Set<string>();
  const out: Array<{
    username: string;
    playerId?: number;
    skin: string;
    equipped: Record<string, string>;
    customColors?: { enabled?: boolean; primary: string; secondary: string; glow?: string };
    dogId?: string;
    avatarFrame?: string;
    level: number;
    rank: string;
    screen: string;
    location: string;
    activityDetail: string;
    status: 'playing' | 'lobby' | 'idle';
    phase: string;
    score: number;
    boxjumps: number;
    round?: number;
    maxRounds?: number;
    opponent?: string;
    wagerText?: string;
    pingMs?: number;
    gold: number;
    blue: number;
    totalItems: number;
    best: number;
    gamesPlayed: number;
    roundsWon: number;
    roundsLost: number;
    wagerWins: number;
    muted: boolean;
    frozenUntil: number;
    crewTag?: string;
    crewName?: string;
    crewColor?: string;
    crewRole?: string;
    bio?: string;
    roomPeers: string[];
    recentEvents: Array<{ ts: number; text: string }>;
    onlineSince: number;
    isStaff: boolean;
  }> = [];

  for (const s of io.sockets.sockets.values()) {
    const uname = (s as typeof s & { username?: string }).username || onlineUsers.get(s.id);
    if (!uname || isBotSocketId(s.id)) continue;
    const key = uname.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);

    const u = store.userByUsername(uname);
    const meta = socketPlayerMeta.get(s.id);
    const screen = socketPlayerScreen.get(s.id) || meta?.screen || 'menu';
    const mt = marketTraders.get(s.id);
    const mp = miniGamePlazaPlayers.get(s.id);
    const mg = socketMiniGameTable.get(s.id);
    const wp = worldPlayers.get(s.id);
    let raceRoom = '';
    let racePeers: string[] = [];
    for (const [rid, lobby] of raceLobbies.entries()) {
      if (lobby.players.has(s.id)) {
        raceRoom = rid;
        racePeers = [...lobby.players.values()]
          .map(p => p.username)
          .filter(n => n.toLowerCase() !== key);
        break;
      }
    }

    let location = 'Main Menu';
    let activityDetail = 'Browsing the Main Menu';
    let status: 'playing' | 'lobby' | 'idle' = 'idle';
    let roomPeers: string[] = [];

    if (screen === 'single') {
      const dist = meta?.score ? Math.floor(meta.score) : 0;
      location = dist ? `Singleplayer · ${dist}m` : 'Singleplayer Run';
      status = meta?.phase === 'playing' || meta?.phase === 'countdown' ? 'playing' : 'lobby';
      activityDetail =
        meta?.phase === 'playing'
          ? `Running solo match (${dist}m)`
          : meta?.phase === 'countdown'
            ? 'Starting singleplayer countdown'
            : meta?.phase === 'gameover'
              ? `Finished solo run (${dist}m)`
              : 'In Singleplayer screen';
    } else if (screen === 'multi' || raceRoom) {
      const label = raceRoom ? (raceRoom.startsWith('private-') ? 'Private Race' : raceRoom) : 'Race Lobby';
      const dist = meta?.score ? Math.floor(meta.score) : 0;
      location = dist && meta?.phase === 'playing' ? `${label} · ${dist}m` : label;
      status = meta?.phase === 'playing' || meta?.phase === 'countdown' ? 'playing' : 'lobby';
      roomPeers = racePeers.slice(0, 8);
      activityDetail =
        racePeers.length > 0
          ? `${status === 'playing' ? 'Racing' : 'In lobby'} with ${racePeers.slice(0, 4).join(', ')}${racePeers.length > 4 ? ` +${racePeers.length - 4}` : ''}`
          : status === 'playing'
            ? `In multiplayer race (${dist}m)`
            : 'Waiting in Multiplayer Race lobby';
    } else if (mg) {
      const tbl = miniGameTables.get(mg.tableId);
      location = tbl ? `${MINIGAME_DISPLAY[tbl.gameKind]} Table` : 'Mini-Game Table';
      status = tbl && tbl.status !== 'open' ? 'playing' : 'lobby';
      const peers = tbl
        ? [tbl.heads?.username, tbl.tails?.username]
            .filter((n): n is string => Boolean(n && n.toLowerCase() !== key))
        : [];
      roomPeers = peers;
      activityDetail = tbl
        ? `${tbl.status === 'open' ? 'Waiting at' : 'Playing'} ${MINIGAME_DISPLAY[tbl.gameKind]}${peers.length ? ` vs ${peers.join(', ')}` : ''}`
        : 'Sitting at a mini-game table';
    } else if (mp) {
      location = `${MINIGAME_DISPLAY[mp.gameKind]} Plaza`;
      status = 'lobby';
      const peers = [...miniGamePlazaPlayers.values()]
        .filter(p => p.gameKind === mp.gameKind && p.username.toLowerCase() !== key)
        .map(p => p.username);
      roomPeers = peers.slice(0, 8);
      activityDetail = `In ${MINIGAME_DISPLAY[mp.gameKind]} plaza (${peers.length + 1} here)`;
    } else if (mt) {
      location = `Market · ${MARKET_SECTOR_DISPLAY[mt.sectorId]}`;
      status = 'lobby';
      const peers = [...marketTraders.values()]
        .filter(p => p.sectorId === mt.sectorId && p.username.toLowerCase() !== key)
        .map(p => p.username);
      roomPeers = peers.slice(0, 8);
      activityDetail = `Trading in ${MARKET_SECTOR_DISPLAY[mt.sectorId]} (${peers.length + 1} traders)`;
    } else if (wp) {
      location = `Open World · ${wp.roomId}`;
      status = 'lobby';
      const peers = [...worldPlayers.values()]
        .filter(p => p.roomId === wp.roomId && p.username.toLowerCase() !== key)
        .map(p => p.username);
      roomPeers = peers.slice(0, 8);
      activityDetail = `Exploring ${wp.roomId} (${peers.length + 1} players)`;
    } else if (biddingUsers.has(s.id)) {
      location = 'Auction House';
      status = 'lobby';
      activityDetail = 'Watching / bidding in Live Auction House';
    } else if (screen === 'editor') {
      location = 'Level Editor';
      activityDetail = 'Building a custom level in Level Editor';
    } else if (screen === 'browser') {
      location = 'Custom Levels';
      activityDetail = 'Browsing community custom levels';
    } else if (screen === 'inventory') {
      location = 'Inventory';
      activityDetail = 'Customizing outfit & skins in Inventory';
    } else if (screen === 'shop' || screen === 'store') {
      location = 'Shop';
      activityDetail = 'Browsing items & skins in the Shop';
    } else if (screen === 'packs') {
      location = 'Mystery Packs';
      activityDetail = 'Opening / browsing Mystery Packs';
    } else if (screen === 'crews') {
      location = 'Run Crews';
      activityDetail = 'Viewing Run Crews';
    } else if (screen === 'admin') {
      location = 'Admin Panel';
      activityDetail = 'Managing server inside Admin Panel';
    } else if (screen && screen !== 'menu') {
      const cap = screen.charAt(0).toUpperCase() + screen.slice(1);
      location = cap;
      activityDetail = `Viewing ${cap}`;
    }

    const crewsData = u?.crewId ? store.getCrewsState(u.username).myCrew : null;
    const crewMember = crewsData?.members?.find(m => m.username.toLowerCase() === key);
    out.push({
      username: uname,
      playerId: u?.playerId,
      skin: u?.skin || 'default',
      equipped: u?.equipped ? { ...u.equipped } : {},
      customColors: u?.customColors ? { ...u.customColors } : undefined,
      dogId: u?.dog?.equipped && u.dog.equipped !== 'none' ? u.dog.equipped : undefined,
      avatarFrame: u?.avatarFrame,
      level: u?.level || 1,
      rank: u?.rank || 'player',
      screen,
      location,
      activityDetail,
      status,
      phase: meta?.phase || '',
      score: Math.floor(meta?.score || 0),
      boxjumps: Math.floor(meta?.boxjumps || 0),
      round: meta?.round,
      maxRounds: meta?.maxRounds,
      opponent: meta?.opponent || (roomPeers[0] || undefined),
      wagerText: meta?.wagerText,
      pingMs: socketPingMs.get(s.id) ?? meta?.pingMs,
      gold: Math.floor(meta?.gold || u?.gold || 0),
      blue: Math.floor(meta?.blue || u?.blue || 0),
      totalItems: store.getUserTotalItemCount(uname),
      best: Math.floor(u?.best || 0),
      gamesPlayed: Math.floor(u?.gamesPlayed || 0),
      roundsWon: Math.floor(u?.roundsWon || 0),
      roundsLost: Math.floor(u?.roundsLost || 0),
      wagerWins: Math.floor(u?.wagerWins || 0),
      muted: Boolean(u?.muted && (!u.mutedUntil || u.mutedUntil > Date.now())),
      frozenUntil: u?.frozenUntil && u.frozenUntil > Date.now() ? u.frozenUntil : 0,
      crewTag: u?.crewTag,
      crewName: u?.crewName,
      crewColor: u?.crewColor,
      crewRole: crewMember?.role,
      bio: u?.bio || '',
      roomPeers,
      recentEvents: playerRecentEvents.get(key) || [],
      onlineSince: socketConnectedAt.get(s.id) || Date.now(),
      isStaff: isDevMonitorRank(u?.rank),
    });
  }
  return out;
}

function broadcastDevPlayersList() {
  if (devMonitorSockets.size === 0) return;
  const list = buildLivePlayersSnapshot();
  for (const sid of [...devMonitorSockets]) {
    const s = io.sockets.sockets.get(sid);
    if (!s) {
      devMonitorSockets.delete(sid);
      continue;
    }
    s.emit('dev:players_list', { players: list, ts: Date.now() });
  }
}

setInterval(() => {
  if (devMonitorSockets.size > 0) {
    broadcastDevPlayersList();
  }
}, 2000);

function isPlayerBusyInGame(socketId: string): boolean {
  const screen = socketPlayerScreen.get(socketId);
  if (screen === 'single' || screen === 'multi') return true;
  for (const lobby of raceLobbies.values()) {
    if (lobby.players.has(socketId)) return true;
  }
  const mg = socketMiniGameTable.get(socketId);
  if (mg && (mg.role === 'heads' || mg.role === 'tails')) {
    const tbl = miniGameTables.get(mg.tableId);
    if (tbl && tbl.status !== 'open') return true;
  }
  return false;
}

function isUsernameBusyInGame(username: string): boolean {
  const targets = findSocketsByUsername(username);
  return targets.some(sid => isPlayerBusyInGame(sid));
}
const socketIps = new Map<string, string>();
const onlinePlaytimeSeconds = new Map<string, number>();
const onlineMinuteAccSeconds = new Map<string, number>();
const biddingUsers = new Map<string, string>();
const worldPlayers = new Map<string, WorldPlayerRecord>();
const roomAtmLocks = new Map<
  string,
  { socketId: string; username: string; state: 'pin' | 'active'; updatedAt: number; pulseTs: number }
>();
const atmUnlockTokens = new Map<string, { username: string; expiresAt: number }>();

function getAtmStatusPayload(roomId: string): {
  occupiedBy: string | null;
  busy: boolean;
  state?: 'pin' | 'active';
  pulseTs: number;
} {
  const lock = roomAtmLocks.get(roomId);
  if (!lock) {
    return { occupiedBy: null, busy: false, pulseTs: Date.now() };
  }
  const now = Date.now();
  const socketAlive = io.sockets.sockets.has(lock.socketId);
  if (!socketAlive || now - lock.updatedAt > 90_000) {
    roomAtmLocks.delete(roomId);
    return { occupiedBy: null, busy: false, pulseTs: now };
  }
  return {
    occupiedBy: lock.username,
    busy: true,
    state: lock.state,
    pulseTs: lock.pulseTs,
  };
}

function releaseAtmLockForSocket(socketId: string) {
  for (const [roomId, lock] of roomAtmLocks.entries()) {
    if (lock.socketId === socketId) {
      roomAtmLocks.delete(roomId);
      io.to(`world:${roomId}`).emit('atm:status', getAtmStatusPayload(roomId));
    }
  }
}
const pendingTradeInvites = new Map<string, PendingTradeInvite>();
const activeTrades = new Map<string, ServerTradeState>();
const socketRaceLobby = new Map<string, RaceLobbyId>();

const marketTraders = new Map<string, MarketplaceTrader>();
const marketOffers = new Map<string, ServerMarketOffer>();
const marketChatHistory = new Map<MarketplaceSectorId, MarketplaceChatMessage[]>(
  MARKET_SECTORS.map(id => [
    id,
    [
      {
        id: `welcome-${id}`,
        username: 'SYSTEM',
        text: 'Welcome to the marketplace!',
        isSystem: true,
        ts: Date.now(),
      },
    ],
  ]),
);

// Anti-spam tracker: 5+ messages in 6 seconds => 5-minute mute
const chatBurstTracker = new Map<string, number[]>();

function checkSpamAndMute(
  socket: { id: string; emit: (ev: string, data: unknown) => void },
  username: string,
): { blocked: boolean; reason?: string } {
  const u = store.userByUsername(username);
  if (!u) return { blocked: true, reason: 'User not found' };
  const muteState = store.checkUserMute(username);
  if (muteState.muted) {
    const mins = Math.ceil(muteState.remainingSec / 60);
    const reason = muteState.permanent
      ? 'You are muted by an administrator.'
      : `You are temporarily muted for spamming (${mins}m remaining).`;
    return { blocked: true, reason };
  }

  if (isStaffRank(u.rank)) return { blocked: false };

  const key = username.toLowerCase();
  const now = Date.now();
  const recent = (chatBurstTracker.get(key) || []).filter(ts => now - ts <= 6000);
  recent.push(now);
  chatBurstTracker.set(key, recent);

  if (recent.length >= 5) {
    chatBurstTracker.set(key, []);
    const synced = store.setAutoMute(username, 5 * 60 * 1000);
    if (synced) pushUpdatedUserToSockets(username, synced);
    socket.emit('chat:spam_alert', {
      message: 'Spamming is not allowed! You have been automatically muted from all chats for 5 minutes.',
      durationSec: 300,
    });
    return { blocked: true, reason: 'Auto-muted 5m for spamming.' };
  }
  return { blocked: false };
}

function clearAllServerChats() {
  for (const sId of MARKET_SECTORS) {
    const notice: MarketplaceChatMessage = {
      id: crypto.randomBytes(6).toString('hex'),
      username: 'SYSTEM',
      text: '🧹 Chat history was cleared by an Administrator.',
      isSystem: true,
      ts: Date.now(),
    };
    marketChatHistory.set(sId, [notice]);
    io.to(`market:${sId}`).emit('market:chat_history', [notice]);
  }
  for (const [rId, lobby] of raceLobbies.entries()) {
    const notice: RaceChatMessage = {
      id: crypto.randomBytes(6).toString('hex'),
      username: 'SYSTEM',
      text: '🧹 Chat cleared by Administrator.',
      isSystem: true,
      ts: Date.now(),
    };
    lobby.chat = [notice];
    io.to(`race:${rId}`).emit('race:chat_history', [notice]);
  }
  for (const kind of MINIGAME_KINDS) {
    const notice: MiniGameChatMessage = {
      id: crypto.randomBytes(5).toString('hex'),
      username: 'SYSTEM',
      text: '🧹 Chat cleared by Staff.',
      isSystem: true,
      ts: Date.now(),
    };
    miniGameRoomChats.set(kind, [notice]);
    io.to(`minigame:room:${kind}`).emit('minigame:room_chat_history', [notice]);
  }
  for (const table of miniGameTables.values()) {
    table.chat = [
      {
        id: crypto.randomBytes(5).toString('hex'),
        username: 'SYSTEM',
        text: '🧹 Table chat cleared by Staff.',
        isSystem: true,
        ts: Date.now(),
      },
    ];
    syncMiniGameTable(table.tableId);
  }
  for (const rId of OPEN_WORLD_ROOMS) {
    const notice: WorldChatMessage = {
      id: crypto.randomBytes(6).toString('hex'),
      username: 'SYSTEM',
      text: '🧹 OpenWorld chat cleared by Staff.',
      channel: 'system',
      ts: Date.now(),
    };
    worldChatHistory.set(rId, [notice]);
    io.to(`world:${rId}`).emit('world:clear_chat', { notice });
  }
}

const worldChatHistory = new Map<OpenWorldRoomId, WorldChatMessage[]>();

function wipeChatsHourly() {
  const ts = Date.now();
  const wipeText = '🧹 Hourly auto-wipe: room chat history has been cleared. (Admins can view full logs in the Admin Panel.)';
  for (const sId of MARKET_SECTORS) {
    const notice: MarketplaceChatMessage = { id: crypto.randomBytes(6).toString('hex'), username: 'SYSTEM', text: wipeText, isSystem: true, ts };
    marketChatHistory.set(sId, [notice]);
    io.to(`market:${sId}`).emit('market:chat_history', [notice]);
  }
  for (const [rId, lobby] of raceLobbies.entries()) {
    const notice: RaceChatMessage = { id: crypto.randomBytes(6).toString('hex'), username: 'SYSTEM', text: wipeText, isSystem: true, ts };
    lobby.chat = [notice];
    io.to(`race:${rId}`).emit('race:chat_history', [notice]);
  }
  for (const kind of MINIGAME_KINDS) {
    const notice: MiniGameChatMessage = { id: crypto.randomBytes(5).toString('hex'), username: 'SYSTEM', text: wipeText, isSystem: true, ts };
    miniGameRoomChats.set(kind, [notice]);
    io.to(`minigame:room:${kind}`).emit('minigame:room_chat_history', [notice]);
  }
  for (const rId of OPEN_WORLD_ROOMS) {
    const notice: WorldChatMessage = { id: crypto.randomBytes(6).toString('hex'), username: 'SYSTEM', text: wipeText, channel: 'system', ts };
    worldChatHistory.set(rId, [notice]);
    io.to(`world:${rId}`).emit('world:clear_chat', { notice });
  }
}

function getRealOnlinePlayerCount(): number {
  const names = new Set<string>();
  for (const [sid, uname] of onlineUsers.entries()) {
    if (isBotSocketId(sid)) continue;
    const u = store.userByUsername(uname);
    if (u?.isBot) continue;
    if (uname) names.add(uname.toLowerCase());
  }
  return names.size;
}

function pickAutoGiveawayRewardItem(): { kind: string; id: string; name: string } {
  const cfg = store.getAutoGiveawayConfig();
  if (cfg.rewardMode === 'custom' && cfg.rewardItems.length > 0) {
    return cfg.rewardItems[Math.floor(Math.random() * cfg.rewardItems.length)];
  }
  const pool: Array<{ kind: string; id: string; name: string }> = [];
  for (const p of getEffectiveMysteryPacks(false)) {
    pool.push({ kind: 'pack', id: p.id, name: p.name });
  }
  for (const s of getEffectiveSkins()) {
    if (s.price > 0) pool.push({ kind: 'skin', id: s.id, name: s.name });
  }
  const effItems = getEffectiveItems();
  for (const cat of Object.keys(effItems) as OutfitCategory[]) {
    for (const item of effItems[cat]) {
      pool.push({ kind: cat, id: item.id, name: item.name });
    }
  }
  for (const b of getEffectiveBgs()) {
    if (b.id !== 'default') pool.push({ kind: 'bg', id: b.id, name: b.name });
  }
  if (pool.length === 0) return { kind: 'pack', id: 'mystery_pack_normal', name: 'Normal Mystery Pack' };
  return pool[Math.floor(Math.random() * pool.length)];
}

function launchAutoGiveawayChallenge(opts?: { force?: boolean; triggeredBy?: string }): {
  triggered: boolean;
  reason?: string;
  challenge?: GiveawayChallengePayload;
  onlineCount: number;
  minPlayers: number;
} {
  const cfg = store.getAutoGiveawayConfig();
  const onlineCount = getRealOnlinePlayerCount();
  if (!opts?.force && onlineCount < cfg.minPlayers) {
    const notice = `🎁 Scheduled Auto-Challenge did NOT trigger (${onlineCount} online — requires strictly more than ${cfg.minPlayers - 1} players).`;
    broadcastAdminAnnouncement(notice);
    store.recordChatLog({ room: 'global', username: 'SYSTEM', text: notice, isSystem: true });
    return { triggered: false, reason: notice, onlineCount, minPlayers: cfg.minPlayers };
  }
  const roomKey = 'global';
  const prev = activeGiveawaysByRoom.get(roomKey);
  if (prev) {
    clearTimeout(prev.timer);
    activeGiveawaysByRoom.delete(roomKey);
    io.emit('giveaway:closed', { challengeId: prev.challenge.id, expired: true });
  }
  const item = pickAutoGiveawayRewardItem();
  const durationMs = Math.max(20, cfg.durationSeconds) * 1000;
  const challenge = createServerGiveawayChallenge({
    roomKey,
    roomLabel: 'Global Event',
    item,
    createdBy: opts?.triggeredBy || 'Auto-Event',
    durationMs,
    customQuestions: cfg.customQuestions,
    useBuiltInQuestions: cfg.useBuiltInQuestions,
  });
  const timer = setTimeout(() => {
    const cur = activeGiveawaysByRoom.get(roomKey);
    if (!cur || cur.challenge.id !== challenge.id) return;
    activeGiveawaysByRoom.delete(roomKey);
    io.emit('giveaway:closed', { challengeId: challenge.id, expired: true, itemName: item.name });
    broadcastRoomNoticeOnly(roomKey, `⌛ Auto-Challenge for "${item.name}" expired with no winner.`);
  }, durationMs);
  activeGiveawaysByRoom.set(roomKey, { challenge, timer });
  const payload = toPublicGiveawayChallenge(challenge);
  io.emit('giveaway:challenge', payload);
  io.emit('giveaway:alert_sound', { challengeId: challenge.id });
  const announce = `🎁 ${challenge.categoryLabel} Drop! Solve the popup challenge first to win "${item.name}"!`;
  broadcastRoomNoticeOnly(roomKey, announce);
  store.recordChatLog({ room: 'global', username: 'AUTO-EVENT', text: announce, isSystem: true });
  return { triggered: true, challenge: payload, onlineCount, minPlayers: cfg.minPlayers };
}

let lastAutoGiveawayRunAt = Date.now();
setInterval(() => {
  const cfg = store.getAutoGiveawayConfig();
  if (!cfg.enabled) return;
  const intervalMs = Math.max(5, cfg.intervalMinutes) * 60_000;
  if (Date.now() - lastAutoGiveawayRunAt >= intervalMs) {
    lastAutoGiveawayRunAt = Date.now();
    launchAutoGiveawayChallenge({ force: false, triggeredBy: 'Auto-Event' });
  }
}, 30_000);

setInterval(() => {
  wipeChatsHourly();
}, 60 * 60 * 1000);

function broadcastAdminAnnouncement(text: string) {
  io.emit('system:announcement', { text, ts: Date.now() });
  const wMsg: WorldChatMessage = {
    id: crypto.randomBytes(6).toString('hex'),
    username: 'SYSTEM',
    text,
    channel: 'system',
    ts: Date.now(),
  };
  for (const rId of OPEN_WORLD_ROOMS) {
    io.to(`world:${rId}`).emit('world:chat', wMsg);
  }
  for (const sId of MARKET_SECTORS) {
    const mMsg: MarketplaceChatMessage = {
      id: crypto.randomBytes(6).toString('hex'),
      username: 'ALERT',
      text,
      isSystem: true,
      isAdmin: true,
      ts: Date.now(),
    };
    const arr = marketChatHistory.get(sId) || [];
    arr.push(mMsg);
    if (arr.length > 60) arr.shift();
    marketChatHistory.set(sId, arr);
    io.to(`market:${sId}`).emit('market:chat', mMsg);
  }
  for (const kind of MINIGAME_KINDS) {
    const mgMsg: MiniGameChatMessage = {
      id: crypto.randomBytes(5).toString('hex'),
      username: 'ALERT',
      text,
      isSystem: true,
      isAdmin: true,
      ts: Date.now(),
    };
    const arr = miniGameRoomChats.get(kind) || [];
    arr.push(mgMsg);
    if (arr.length > 50) arr.shift();
    miniGameRoomChats.set(kind, arr);
    io.to(`minigame:room:${kind}`).emit('minigame:public_chat', mgMsg);
  }
}

const activeGiveawaysByRoom = new Map<
  string,
  { challenge: ServerGiveawayChallenge; timer: ReturnType<typeof setTimeout> }
>();

const pendingReputationPrompts = new Map<
  string,
  {
    promptId: string;
    reporterUsername: string;
    partnerUsername: string;
    totalTrades: number;
    totalItemsTraded: number;
    expiresAt: number;
  }
>();

function emitTradeReputationPrompts(
  userA: UserProfile,
  userB: UserProfile,
  info?: { totalTrades: number; totalItemsTraded: number },
) {
  if (!info) return;
  const now = Date.now();
  for (const [k, v] of pendingReputationPrompts.entries()) {
    if (v.expiresAt < now) pendingReputationPrompts.delete(k);
  }
  const expiresAt = now + 5 * 60 * 1000;
  const pairs: Array<{ reporter: UserProfile; partner: UserProfile }> = [
    { reporter: userA, partner: userB },
    { reporter: userB, partner: userA },
  ];
  for (const { reporter, partner } of pairs) {
    const promptId = `tprompt_${crypto.randomBytes(6).toString('hex')}`;
    pendingReputationPrompts.set(promptId, {
      promptId,
      reporterUsername: reporter.username,
      partnerUsername: partner.username,
      totalTrades: info.totalTrades,
      totalItemsTraded: info.totalItemsTraded,
      expiresAt,
    });
    const payload: TradeReputationPromptPayload = {
      promptId,
      partnerUsername: partner.username,
      partnerSkin: partner.skin,
      partnerRank: partner.rank,
      totalTrades: info.totalTrades,
      totalItemsTraded: info.totalItemsTraded,
      expiresAt,
    };
    for (const sid of findSocketsByUsername(reporter.username)) {
      io.to(sid).emit('trade:reputation_prompt', payload);
    }
  }
}

function resolveGiveawayRoomFromContext(ctx: CommandContext): { roomKey: string; roomLabel: string } {
  if (ctx.source === 'world' && ctx.worldRoomId) {
    const rId = normalizeWorldRoom(ctx.worldRoomId);
    return { roomKey: `world:${rId}`, roomLabel: WORLD_ROOM_DISPLAY[rId] || rId };
  }
  if (ctx.source === 'market' && ctx.marketSectorId) {
    const sId = normalizeMarketSector(ctx.marketSectorId);
    return { roomKey: `market:${sId}`, roomLabel: MARKET_SECTOR_DISPLAY[sId] || sId };
  }
  if (ctx.source === 'race' && ctx.raceLobbyId) {
    const lobby = raceLobbies.get(ctx.raceLobbyId as RaceLobbyId);
    return { roomKey: `race:${ctx.raceLobbyId}`, roomLabel: getRaceLobbyDisplay(ctx.raceLobbyId, lobby) };
  }
  if ((ctx.source === 'minigame_public' || ctx.source === 'minigame_table') && ctx.miniGameKind) {
    const kind = normalizeMiniGameKind(ctx.miniGameKind);
    return { roomKey: `minigame:room:${kind}`, roomLabel: MINIGAME_DISPLAY[kind] || kind };
  }
  return { roomKey: 'global', roomLabel: 'Global Broadcast' };
}

function broadcastRoomNoticeOnly(roomKey: string, text: string) {
  const ts = Date.now();
  if (roomKey === 'global') {
    broadcastAdminAnnouncement(text);
    return;
  }
  if (roomKey.startsWith('world:')) {
    const rId = roomKey.slice('world:'.length) as OpenWorldRoomId;
    io.to(`world:${rId}`).emit('world:chat', {
      id: crypto.randomBytes(6).toString('hex'),
      username: 'SYSTEM',
      text,
      channel: 'system',
      ts,
    } satisfies WorldChatMessage);
    return;
  }
  if (roomKey.startsWith('market:')) {
    const sId = roomKey.slice('market:'.length) as MarketplaceSectorId;
    const msg: MarketplaceChatMessage = {
      id: crypto.randomBytes(6).toString('hex'),
      username: 'SYSTEM',
      text,
      isSystem: true,
      ts,
    };
    const arr = marketChatHistory.get(sId) || [];
    arr.push(msg);
    if (arr.length > 60) arr.shift();
    marketChatHistory.set(sId, arr);
    io.to(`market:${sId}`).emit('market:chat', msg);
    return;
  }
  if (roomKey.startsWith('race:')) {
    const lobbyId = roomKey.slice('race:'.length) as RaceLobbyId;
    pushRaceSystemChat(lobbyId, text);
    return;
  }
  if (roomKey.startsWith('minigame:room:')) {
    const kind = normalizeMiniGameKind(roomKey.slice('minigame:room:'.length));
    const msg: MiniGameChatMessage = {
      id: crypto.randomBytes(5).toString('hex'),
      username: 'SYSTEM',
      text,
      isSystem: true,
      ts,
    };
    const arr = miniGameRoomChats.get(kind) || [];
    arr.push(msg);
    if (arr.length > 50) arr.shift();
    miniGameRoomChats.set(kind, arr);
    io.to(`minigame:room:${kind}`).emit('minigame:public_chat', msg);
  }
}

function isSocketInGiveawayRoom(socketId: string, roomKey: string): boolean {
  if (roomKey === 'global') return true;
  if (roomKey.startsWith('world:')) {
    return worldPlayers.get(socketId)?.roomId === roomKey.slice('world:'.length);
  }
  if (roomKey.startsWith('market:')) {
    return marketTraders.get(socketId)?.sectorId === roomKey.slice('market:'.length);
  }
  if (roomKey.startsWith('race:')) {
    return socketRaceLobby.get(socketId) === roomKey.slice('race:'.length);
  }
  if (roomKey.startsWith('minigame:room:')) {
    const kind = roomKey.slice('minigame:room:'.length);
    if (miniGamePlazaPlayers.get(socketId)?.gameKind === kind) return true;
    const mem = socketMiniGameTable.get(socketId);
    if (mem) {
      const tbl = miniGameTables.get(mem.tableId);
      if (tbl?.gameKind === kind) return true;
    }
    return false;
  }
  return false;
}

function emitActiveRoomGiveaway(targetSocket: { emit: (ev: string, data: unknown) => void }, roomKey: string) {
  const entry = activeGiveawaysByRoom.get(roomKey) || activeGiveawaysByRoom.get('global');
  if (!entry) return;
  if (entry.challenge.claimedBy || entry.challenge.expiresAt <= Date.now()) return;
  targetSocket.emit('giveaway:challenge', toPublicGiveawayChallenge(entry.challenge) satisfies GiveawayChallengePayload);
}

const serverCommandActions: CommandActions = {
  clearAllChats: clearAllServerChats,
  broadcastAlert: (text) => broadcastAdminAnnouncement(text),
  kickPlayer: (username, reason) => kickUsernameFromSockets(username, reason),
  pushUserSync: (username, pubUser) => pushUpdatedUserToSockets(username, pubUser),
  syncLiveWorld: (username) => syncUserIntoLiveWorld(username),
  startRoomGiveawayChallenge: (ctx: CommandContext, item: { kind: string; id: string; name: string }) => {
    const { roomKey, roomLabel } = resolveGiveawayRoomFromContext(ctx);
    const prev = activeGiveawaysByRoom.get(roomKey);
    if (prev) {
      clearTimeout(prev.timer);
      activeGiveawaysByRoom.delete(roomKey);
      const prevTarget = roomKey === 'global' ? io : io.to(roomKey);
      prevTarget.emit('giveaway:closed', { challengeId: prev.challenge.id, expired: true });
    }
    const challenge = createServerGiveawayChallenge({
      roomKey,
      roomLabel,
      item,
      createdBy: ctx.actor.username,
      durationMs: 90_000,
    });
    const timer = setTimeout(() => {
      const cur = activeGiveawaysByRoom.get(roomKey);
      if (!cur || cur.challenge.id !== challenge.id) return;
      activeGiveawaysByRoom.delete(roomKey);
      const target = roomKey === 'global' ? io : io.to(roomKey);
      target.emit('giveaway:closed', {
        challengeId: challenge.id,
        expired: true,
        itemName: item.name,
      });
      broadcastRoomNoticeOnly(roomKey, `⌛ Room challenge for "${item.name}" expired with no winner.`);
    }, 90_000);
    activeGiveawaysByRoom.set(roomKey, { challenge, timer });

    const payload = toPublicGiveawayChallenge(challenge);
    if (roomKey === 'global') {
      io.emit('giveaway:challenge', payload);
    } else {
      io.to(roomKey).emit('giveaway:challenge', payload);
    }
    broadcastRoomNoticeOnly(
      roomKey,
      `🎁 ${challenge.categoryLabel} Drop by ${ctx.actor.username} for "${item.name}"! Solve the popup challenge first to win!`,
    );
    return {
      ok: true,
      message: `🎁 Started ${challenge.categoryLabel} challenge in ${roomLabel} for "${item.name}"!`,
    };
  },
  forcePlayContext: (ctx: CommandContext) => {
    if (ctx.source === 'race' && ctx.raceLobbyId) {
      const lobby = raceLobbies.get(ctx.raceLobbyId as RaceLobbyId);
      if (!lobby) return { ok: false, message: 'Race lobby not found.' };
      if (lobby.phase !== 'lobby') return { ok: false, message: 'Race is already in progress.' };
      if (lobby.players.size < 1) return { ok: false, message: 'Need at least 1 player in the race lobby.' };
      startRaceCountdown(ctx.raceLobbyId as RaceLobbyId);
      return { ok: true, message: `🏁 Force-started race countdown in ${ctx.raceLobbyId}!` };
    }
    if (ctx.source === 'world' && ctx.worldRoomId) {
      const rId = ctx.worldRoomId as OpenWorldRoomId;
      const race = roomBallRaces.get(rId);
      if (race && race.status === 'lobby' && race.bets.length >= 1) {
        startBallRaceSprint(rId, race);
        return { ok: true, message: `🏁 Force-started Ball Race sprint in ${rId}!` };
      }
      return { ok: false, message: 'No active Ball Race lobby with bets waiting in this room.' };
    }
    if (ctx.miniGameTableId) {
      const table = miniGameTables.get(ctx.miniGameTableId);
      if (!table) return { ok: false, message: 'Table not found.' };
      if (table.status === 'playing' || table.flipping) return { ok: false, message: 'Game is already running on this table.' };
      if (!table.heads.username || !table.tails.username) {
        return { ok: false, message: 'Both seats must be filled before /play can start the table.' };
      }
      table.heads.accepted = true;
      table.tails.accepted = true;
      if (table.gameKind !== 'coinflip') {
        table.status = 'playing';
        table.flipping = false;
        initMiniGameBoard(table);
        syncMiniGameTable(table.tableId);
        botsEngine.onMiniGameTableUpdated(table.tableId);
        return { ok: true, message: `🎮 Force-started ${MINIGAME_DISPLAY[table.gameKind]} match!` };
      }
      table.status = 'playing';
      table.flipping = true;
      table.animStyle = (Math.floor(Math.random() * 5) + 1) as 1 | 2 | 3 | 4 | 5;
      syncMiniGameTable(table.tableId);
      table.flipTimer = setTimeout(() => {
        const cur = miniGameTables.get(table.tableId);
        if (!cur) return;
        cur.flipping = false;
        cur.flipTimer = null;
        if (!cur.heads.username || !cur.tails.username) return;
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
      }, 2600);
      return { ok: true, message: '🪙 Force-started CoinFlip match!' };
    }
    let startedCount = 0;
    for (const [rId, lobby] of raceLobbies.entries()) {
      if (lobby.phase === 'lobby' && lobby.players.size >= 1) {
        startRaceCountdown(rId);
        startedCount += 1;
      }
    }
    for (const [rId, race] of roomBallRaces.entries()) {
      if (race.status === 'lobby' && race.bets.length >= 1) {
        startBallRaceSprint(rId, race);
        startedCount += 1;
      }
    }
    return startedCount > 0
      ? { ok: true, message: `🏁 Force-started ${startedCount} waiting game/race lobby(s).` }
      : { ok: false, message: 'No waiting race or ball-race lobby with players found.' };
  },
};

function toPublicOffer(o: ServerMarketOffer): MarketplaceOffer {
  const makerItems = o.makerItems && o.makerItems.length > 0 ? o.makerItems : [o.makerItem];
  return {
    offerId: o.offerId,
    sectorId: o.sectorId,
    category: o.category,
    note: o.note,
    makerUsername: o.makerUsername,
    makerSkin: o.makerSkin,
    makerRank: o.makerRank,
    makerItem: makerItems[0],
    makerItems,
    makerGold: o.makerGold,
    makerBlue: o.makerBlue,
    buyerUsername: o.buyerUsername,
    buyerSkin: o.buyerSkin,
    buyerItems: o.buyerItems,
    buyerGold: o.buyerGold,
    buyerBlue: o.buyerBlue,
    buyerLocked: o.buyerLocked,
    chat: o.chat,
    createdAt: o.createdAt,
  };
}

function broadcastMarketSector(sectorId: MarketplaceSectorId) {
  const traders = [...marketTraders.values()].filter(t => t.sectorId === sectorId);
  const activeTraderIds = new Set(traders.map(t => t.socketId));
  // Automatically prune any orphaned offer whose maker left this sector (or clear departed buyers)
  for (const [offerId, o] of [...marketOffers.entries()]) {
    if (o.sectorId !== sectorId) continue;
    if (!activeTraderIds.has(o.makerSocketId)) {
      if (o.buyerSocketId && !isBotSocketId(o.buyerSocketId)) {
        io.to(o.buyerSocketId).emit('market:offer_kicked', {
          offerId,
          reason: `${o.makerUsername} left the Marketplace.`,
        });
      }
      io.to(`spectate:${offerId}`).emit('market:offer_kicked', {
        offerId,
        reason: `${o.makerUsername} left the Marketplace.`,
      });
      marketOffers.delete(offerId);
      continue;
    }
    if (o.buyerSocketId && !activeTraderIds.has(o.buyerSocketId)) {
      o.buyerSocketId = null;
      o.buyerUsername = null;
      o.buyerSkin = null;
      o.buyerItems = [];
      o.buyerGold = 0;
      o.buyerBlue = 0;
      o.buyerLocked = false;
      emitOfferSync(o);
    }
  }
  const offers = [...marketOffers.values()]
    .filter(o => o.sectorId === sectorId && activeTraderIds.has(o.makerSocketId))
    .sort((a, b) => b.createdAt - a.createdAt)
    .map(toPublicOffer);
  io.to(`market:${sectorId}`).emit('market:traders', traders);
  io.to(`market:${sectorId}`).emit('market:offers', offers);
}

function emitOfferSync(offer: ServerMarketOffer) {
  const pub = toPublicOffer(offer);
  io.to(offer.makerSocketId).emit('market:offer_sync', pub);
  if (offer.buyerSocketId) io.to(offer.buyerSocketId).emit('market:offer_sync', pub);
  io.to(`spectate:${offer.offerId}`).emit('market:offer_sync', pub);
}

function removeTraderFromMarketplace(socketId: string) {
  const trader = marketTraders.get(socketId);
  const touchedSectors = new Set<MarketplaceSectorId>();
  if (trader) {
    touchedSectors.add(trader.sectorId);
    marketTraders.delete(socketId);
    io.sockets.sockets.get(socketId)?.leave(`market:${trader.sectorId}`);
  }

  for (const [offerId, offer] of marketOffers.entries()) {
    if (offer.makerSocketId === socketId) {
      if (offer.buyerSocketId) {
        io.to(offer.buyerSocketId).emit('market:offer_kicked', {
          offerId,
          reason: `${offer.makerUsername} left the Marketplace.`,
        });
      }
      io.to(`spectate:${offerId}`).emit('market:offer_kicked', {
        offerId,
        reason: `${offer.makerUsername} closed the offer.`,
      });
      marketOffers.delete(offerId);
      touchedSectors.add(offer.sectorId);
    } else if (offer.buyerSocketId === socketId) {
      offer.buyerSocketId = null;
      offer.buyerUsername = null;
      offer.buyerSkin = null;
      offer.buyerItems = [];
      offer.buyerGold = 0;
      offer.buyerBlue = 0;
      offer.buyerLocked = false;
      emitOfferSync(offer);
      touchedSectors.add(offer.sectorId);
    }
  }

  for (const sId of touchedSectors) {
    broadcastMarketSector(sId);
  }
  broadcastRoomCounts();
}

function createEmptySide() {
  return {
    socketId: null,
    username: null,
    items: [],
    gold: 0,
    blue: 0,
    accepted: false,
  };
}

function createCasinoTables(): CoinFlipTableState[] {
  return [1, 2, 3, 4].map(n => ({
    tableId: `cf-${n}`,
    label: `CoinFlip #${n}`,
    heads: createEmptySide(),
    tails: createEmptySide(),
    flipping: false,
    lastResult: null,
    lastWinner: null,
    potGold: 0,
    potBlue: 0,
    potItemsCount: 0,
  }));
}

const casinoCoinFlipRooms = new Map<string, CasinoRoomCoinFlipState>([
  ['casino-a', { tables: createCasinoTables(), history: [] }],
  ['casino-b', { tables: createCasinoTables(), history: [] }],
]);

interface ServerBallRaceState extends BallRaceLiveState {
  timer: ReturnType<typeof setTimeout> | null;
}
const roomBallRaces = new Map<OpenWorldRoomId, ServerBallRaceState>();

function findWorldPlayerByUsername(username: string): WorldPlayerRecord | undefined {
  const lower = username.toLowerCase();
  for (const wp of worldPlayers.values()) {
    if (wp.username.toLowerCase() === lower) return wp;
  }
  return undefined;
}

function generateBallRaceKeyframes(winner: BallRaceColor): Record<BallRaceColor, number[]> {
  const colors: BallRaceColor[] = ['Red', 'Blue', 'Lime', 'Gold'];
  const lanes: Record<BallRaceColor, number[]> = { Red: [], Blue: [], Lime: [], Gold: [] };
  const steps = 21; // 0..20 => 10s (0.5s each)
  for (const c of colors) {
    const isWin = c === winner;
    const finishPct = isWin ? 100 : 76 + Math.floor(Math.random() * 17);
    const pts: number[] = [0];
    for (let i = 1; i < steps - 1; i++) {
      const t = i / (steps - 1);
      const wave = Math.sin(t * Math.PI * (2 + Math.random() * 1.4) + (isWin ? 0.25 : Math.random() * 2.2)) * 5.2;
      const base = (finishPct) * Math.pow(t, isWin ? 0.94 : 1.02);
      const val = Math.max(pts[i - 1] + 1.1, Math.min(finishPct - 2, base + wave));
      pts.push(Number(val.toFixed(2)));
    }
    pts.push(finishPct);
    lanes[c] = pts;
  }
  return lanes;
}

function toPublicBallRace(r: ServerBallRaceState): BallRaceLiveState {
  return {
    roomId: r.roomId,
    raceId: r.raceId,
    status: r.status,
    startedAt: r.startedAt,
    serverNow: Date.now(),
    countdownMs: 2500,
    durationMs: r.durationMs,
    multiplier: r.multiplier,
    maxPlayers: r.maxPlayers,
    winner: r.winner,
    lanes: r.lanes,
    bets: r.bets,
    finishedAt: r.finishedAt,
  };
}

function getOrIdleBallRace(roomId: OpenWorldRoomId): BallRaceLiveState {
  const existing = roomBallRaces.get(roomId);
  const mult = Math.max(1, Number(store.getSettings().ballRaceMultiplier) || 4);
  if (existing) {
    if (existing.status !== 'racing') existing.multiplier = mult;
    return toPublicBallRace(existing);
  }
  return {
    roomId,
    raceId: 'idle',
    status: 'idle',
    startedAt: 0,
    serverNow: Date.now(),
    countdownMs: 2500,
    durationMs: 12_500,
    multiplier: mult,
    maxPlayers: 4,
    winner: null,
    lanes: { Red: [0], Blue: [0], Lime: [0], Gold: [0] },
    bets: [],
  };
}

function startBallRaceSprint(roomId: OpenWorldRoomId, race: ServerBallRaceState) {
  if (race.timer) clearTimeout(race.timer);
  const colors: BallRaceColor[] = ['Red', 'Blue', 'Lime', 'Gold'];
  const winner = colors[Math.floor(Math.random() * colors.length)];
  const countdownMs = 2500;
  const sprintMs = 10_000;
  const durationMs = countdownMs + sprintMs;
  race.status = 'racing';
  race.startedAt = Date.now();
  race.durationMs = durationMs;
  race.multiplier = Math.max(1, Number(store.getSettings().ballRaceMultiplier) || 4);
  race.winner = winner;
  race.lanes = generateBallRaceKeyframes(winner);

  io.to(`world:${roomId}`).emit('world:minirace_sync', toPublicBallRace(race));
  io.to(`world:${roomId}`).emit('world:chat', {
    id: crypto.randomBytes(5).toString('hex'),
    username: 'SYSTEM',
    text: `🏁 Ball Race starting! (${race.bets.length} racer(s), ${race.multiplier}× win pool — 3-2-1 LAUNCH!)`,
    channel: 'system',
    ts: Date.now(),
  } satisfies WorldChatMessage);

  race.timer = setTimeout(() => {
    race.status = 'finished';
    race.finishedAt = Date.now();
    race.timer = null;

    const winningBettorsCount = Math.max(1, race.bets.filter(b => b.color === race.winner).length);
    const settledNames = new Set<string>();
    for (const b of race.bets) {
      const won = b.color === race.winner;
      const settled = store.settleBallRacePayout(b.username, b.betBlue, won, winningBettorsCount);
      b.won = won;
      b.payout = settled?.payout || 0;
      if (settled && !settledNames.has(b.username.toLowerCase())) {
        settledNames.add(b.username.toLowerCase());
        pushUpdatedUserToSockets(b.username, settled.user);
      }
    }

    const totalPot = race.bets.reduce((s, b) => s + b.betBlue, 0);
    const winnerNames = race.bets.filter(b => b.color === race.winner).map(b => b.username);
    io.to(`world:${roomId}`).emit('world:minirace_sync', toPublicBallRace(race));
    io.to(`world:${roomId}`).emit('world:chat', {
      id: crypto.randomBytes(5).toString('hex'),
      username: 'SYSTEM',
      text: `🏁 ${race.winner} Ball won! ${winnerNames.length > 0 ? `Winners (${winnerNames.join(', ')}) split ${race.multiplier}× (${winningBettorsCount} share(s))` : `No winners from ${totalPot} 💎 staked.`}`,
      channel: 'system',
      ts: Date.now(),
    } satisfies WorldChatMessage);
  }, durationMs);
}

function refundBallRacePlayerIfLobby(roomId: OpenWorldRoomId, username: string) {
  const race = roomBallRaces.get(roomId);
  if (!race || race.status !== 'lobby') return;
  const idx = race.bets.findIndex(b => b.username.toLowerCase() === username.toLowerCase());
  if (idx < 0) return;
  const [removed] = race.bets.splice(idx, 1);
  const ref = store.refundBallRaceBet(username, removed.betBlue);
  if (ref) pushUpdatedUserToSockets(username, ref);
  if (race.bets.length === 0) race.status = 'idle';
  io.to(`world:${roomId}`).emit('world:minirace_sync', toPublicBallRace(race));
}

// ---------- STANDALONE 5-ROOM MINI-GAMES ARENA + INTERACTIVE PLAZA ----------
const MINIGAME_KINDS: MiniGameKind[] = ['coinflip', 'tictactoe', 'dotsandboxes', 'mills', 'rps'];
const MINIGAME_DISPLAY: Record<MiniGameKind, string> = {
  coinflip: 'CoinFlip Arena',
  tictactoe: 'Tic-Tac-Toe 1v1',
  dotsandboxes: 'Dots & Boxes',
  mills: 'Mills (Morris)',
  rps: 'Rock-Paper-Scissors',
};

function normalizeMiniGameKind(raw: unknown): MiniGameKind {
  const s = String(raw || '').toLowerCase();
  return (MINIGAME_KINDS as string[]).includes(s) ? (s as MiniGameKind) : 'coinflip';
}

const EMPTY_EQUIPPED = {
  head: 'none',
  eyes: 'none',
  mouth: 'none',
  neck: 'none',
  hands: 'none',
  shoes: 'none',
  wings: 'none',
};

interface ServerMiniGameTable extends MiniGameTableState {
  password?: string;
  flipTimer: ReturnType<typeof setTimeout> | null;
  lastActivityAt?: number;
  flipStartedAt?: number | null;
}

const miniGameTables = new Map<string, ServerMiniGameTable>();
const socketMiniGameTable = new Map<string, { tableId: string; role: 'heads' | 'tails' | 'spectator' }>();
const miniGamePlazaPlayers = new Map<string, MiniGamePlazaPlayer>();
const miniGameRoomChats = new Map<MiniGameKind, MiniGameChatMessage[]>(
  MINIGAME_KINDS.map(kind => [
    kind,
    [
      {
        id: `mg-welcome-${kind}`,
        username: 'SYSTEM',
        text: `Welcome to ${MINIGAME_DISPLAY[kind]}! Walk around, inspect players, or create/join a 1v1 table.`,
        isSystem: true,
        ts: Date.now(),
      },
    ],
  ]),
);

function broadcastMiniGamePlaza(kind: MiniGameKind) {
  const players = [...miniGamePlazaPlayers.values()].filter(p => p.gameKind === kind);
  io.to(`minigame:room:${kind}`).emit('minigame:plaza_state', { gameKind: kind, players });
}

function leaveMiniGamePlaza(socketId: string) {
  const existing = miniGamePlazaPlayers.get(socketId);
  if (!existing) return;
  miniGamePlazaPlayers.delete(socketId);
  const sock = io.sockets.sockets.get(socketId);
  if (sock) sock.leave(`minigame:room:${existing.gameKind}`);
  broadcastMiniGamePlaza(existing.gameKind);
  broadcastRoomCounts();
}

function createEmptyMiniGameSide(): MiniGameSideState {
  return {
    socketId: null,
    username: null,
    playerId: null,
    rank: 'player',
    skin: 'ember',
    equipped: { ...EMPTY_EQUIPPED },
    dog: 'none',
    items: [],
    gold: 0,
    blue: 0,
    accepted: false,
  };
}

function toMiniGameSummary(t: ServerMiniGameTable): MiniGameTableSummary {
  return {
    tableId: t.tableId,
    gameKind: t.gameKind,
    title: t.title,
    hostUsername: t.hostUsername,
    hasPassword: t.hasPassword,
    status: t.status,
    headsUsername: t.heads.username,
    headsSkin: t.heads.username ? t.heads.skin : null,
    tailsUsername: t.tails.username,
    tailsSkin: t.tails.username ? t.tails.skin : null,
    potGold: (t.heads.gold || 0) + (t.tails.gold || 0),
    potBlue: (t.heads.blue || 0) + (t.tails.blue || 0),
    potItemsCount: (t.heads.items?.length || 0) + (t.tails.items?.length || 0),
    spectatorCount: t.spectatorCount,
  };
}

function toPublicMiniGameTable(
  t: ServerMiniGameTable,
  viewerRole?: 'heads' | 'tails' | 'spectator',
): MiniGameTableState {
  let publicRpsBoard: RpsBoardState | null = t.rpsBoard ? { ...t.rpsBoard, picks: { ...t.rpsBoard.picks } } : null;
  if (publicRpsBoard && t.status === 'playing') {
    if (viewerRole !== 'heads' && publicRpsBoard.picks.heads) {
      publicRpsBoard.picks.heads = 'hidden';
    }
    if (viewerRole !== 'tails' && publicRpsBoard.picks.tails) {
      publicRpsBoard.picks.tails = 'hidden';
    }
  }
  const activePostSummary =
    t.postMatchSummary && t.postMatchSummary.expiresAt > Date.now() ? t.postMatchSummary : null;
  return {
    tableId: t.tableId,
    gameKind: t.gameKind,
    title: t.title,
    hostUsername: t.hostUsername,
    hasPassword: t.hasPassword,
    status: t.status,
    heads: t.heads,
    tails: t.tails,
    flipping: t.flipping,
    animStyle: t.animStyle,
    lastResult: t.lastResult,
    lastWinner: t.lastWinner,
    lastPotGold: t.lastPotGold,
    lastPotBlue: t.lastPotBlue,
    lastPotItemsCount: t.lastPotItemsCount,
    playAgainPrompt: t.playAgainPrompt,
    playAgainReady: t.playAgainReady,
    starterRole: t.starterRole || 'heads',
    matchNumber: t.matchNumber || 1,
    spectatorCount: t.spectatorCount,
    chat: t.chat,
    tttBoard: t.tttBoard || null,
    dabBoard: t.dabBoard || null,
    millsBoard: t.millsBoard || null,
    rpsBoard: publicRpsBoard,
    postMatchSummary: activePostSummary,
  };
}

function broadcastMiniGameTables(kind?: MiniGameKind) {
  const kindsToEmit = kind ? [kind] : MINIGAME_KINDS;
  for (const k of kindsToEmit) {
    const summaries = [...miniGameTables.values()]
      .filter(t => t.gameKind === k)
      .map(toMiniGameSummary);
    io.to(`minigame:room:${k}`).emit('minigame:tables', summaries);
  }
}

function syncMiniGameTable(tableId: string) {
  const t = miniGameTables.get(tableId);
  if (!t) return;
  t.lastActivityAt = Date.now();
  let specCount = 0;
  const members: Array<{ socketId: string; role: 'heads' | 'tails' | 'spectator' }> = [];
  for (const [sid, entry] of [...socketMiniGameTable.entries()]) {
    if (entry.tableId === tableId) {
      if (!isBotSocketId(sid)) {
        const sock = io.sockets.sockets.get(sid);
        if (!sock || !sock.connected) {
          socketMiniGameTable.delete(sid);
          continue;
        }
      }
      members.push({ socketId: sid, role: entry.role });
      if (entry.role === 'spectator') specCount += 1;
    }
  }
  t.spectatorCount = specCount;
  if (t.gameKind === 'rps' && t.status === 'playing') {
    for (const m of members) {
      io.to(m.socketId).emit('minigame:table_sync', toPublicMiniGameTable(t, m.role));
    }
  } else {
    io.to(`minigame:table:${tableId}`).emit('minigame:table_sync', toPublicMiniGameTable(t));
  }
  broadcastMiniGameTables(t.gameKind);
}

// --- Board Game Rules (Tic-Tac-Toe, Dots & Boxes 3x3, Nine Men's Morris) ---
const TTT_LINES = [
  [0, 1, 2],
  [3, 4, 5],
  [6, 7, 8],
  [0, 3, 6],
  [1, 4, 7],
  [2, 5, 8],
  [0, 4, 8],
  [2, 4, 6],
];

const MILLS_ADJ: number[][] = [
  [1, 7], // 0
  [0, 2, 9], // 1
  [1, 3], // 2
  [2, 4, 11], // 3
  [3, 5], // 4
  [4, 6, 13], // 5
  [5, 7], // 6
  [6, 0, 15], // 7
  [9, 15], // 8
  [8, 10, 1, 17], // 9
  [9, 11], // 10
  [10, 12, 3, 19], // 11
  [11, 13], // 12
  [12, 14, 5, 21], // 13
  [13, 15], // 14
  [14, 8, 7, 23], // 15
  [17, 23], // 16
  [16, 18, 9], // 17
  [17, 19], // 18
  [18, 20, 11], // 19
  [19, 21], // 20
  [20, 22, 13], // 21
  [21, 23], // 22
  [22, 16, 15], // 23
];

const MILLS_LINES: number[][] = [
  [0, 1, 2], [2, 3, 4], [4, 5, 6], [6, 7, 0],
  [8, 9, 10], [10, 11, 12], [12, 13, 14], [14, 15, 8],
  [16, 17, 18], [18, 19, 20], [20, 21, 22], [22, 23, 16],
  [1, 9, 17], [3, 11, 19], [5, 13, 21], [7, 15, 23],
];

function isNodeInMill(nodes: Array<'heads' | 'tails' | null>, idx: number, owner: 'heads' | 'tails'): boolean {
  return MILLS_LINES.some(line => line.includes(idx) && line.every(n => nodes[n] === owner));
}

function countMillsPieces(nodes: Array<'heads' | 'tails' | null>, owner: 'heads' | 'tails'): number {
  let c = 0;
  for (const n of nodes) if (n === owner) c++;
  return c;
}

function playerHasMillsLegalMove(board: MillsBoardState, role: 'heads' | 'tails'): boolean {
  if (board.toPlace[role] > 0) return board.nodes.some(n => n === null);
  const ownedCount = countMillsPieces(board.nodes, role);
  if (ownedCount < 3) return false;
  if (ownedCount === 3) return board.nodes.some(n => n === null); // fly to any empty
  for (let i = 0; i < 24; i++) {
    if (board.nodes[i] === role && MILLS_ADJ[i].some(nb => board.nodes[nb] === null)) {
      return true;
    }
  }
  return false;
}

function initMiniGameBoard(table: ServerMiniGameTable) {
  table.tttBoard = null;
  table.dabBoard = null;
  table.millsBoard = null;
  table.rpsBoard = null;
  table.postMatchSummary = null;
  const starter: 'heads' | 'tails' = table.starterRole === 'tails' ? 'tails' : 'heads';
  const starterName = starter === 'heads' ? (table.heads.username || 'Player 1') : (table.tails.username || 'Player 2');
  if (table.gameKind === 'tictactoe') {
    table.tttBoard = {
      cells: Array(9).fill(null),
      turn: starter,
      winLine: null,
      draw: false,
      infinity: true,
      moveQueues: { heads: [], tails: [] },
    };
  } else if (table.gameKind === 'dotsandboxes') {
    table.dabBoard = {
      size: 3,
      hEdges: Array(12).fill(null),
      vEdges: Array(12).fill(null),
      boxes: Array(9).fill(null),
      scores: { heads: 0, tails: 0 },
      turn: starter,
    };
  } else if (table.gameKind === 'mills') {
    table.millsBoard = {
      nodes: Array(24).fill(null),
      phase: 'placing',
      turn: starter,
      toPlace: { heads: 9, tails: 9 },
      selectedNode: null,
      mustCapture: false,
      lastActionText: `Place Phase: ${starterName} (${starter === 'heads' ? 'Blue' : 'Pink'}) places first`,
    };
  } else if (table.gameKind === 'rps') {
    table.rpsBoard = {
      round: 1,
      maxRounds: 3,
      scores: { heads: 0, tails: 0 },
      picks: { heads: null, tails: null },
      history: [],
    };
  }
}

function finishMiniGameTable(
  cur: ServerMiniGameTable,
  outcome: 'heads' | 'tails' | 'draw',
  summaryText: string,
) {
  const hUser = cur.heads.username || 'Player 1';
  const tUser = cur.tails.username || 'Player 2';
  const potGold = cur.heads.gold + cur.tails.gold;
  const potBlue = cur.heads.blue + cur.tails.blue;
  const potItemsCount = cur.heads.items.length + cur.tails.items.length;

  const snapshotHeads = {
    username: cur.heads.username,
    gold: cur.heads.gold,
    blue: cur.heads.blue,
    items: [...(cur.heads.items || [])],
  };
  const snapshotTails = {
    username: cur.tails.username,
    gold: cur.tails.gold,
    blue: cur.tails.blue,
    items: [...(cur.tails.items || [])],
  };

  let winnerUsername: string | null = null;
  if (outcome === 'heads') winnerUsername = hUser;
  else if (outcome === 'tails') winnerUsername = tUser;

  if (winnerUsername && potGold + potBlue + potItemsCount > 0) {
    const result = store.resolveEscrowWinner(
      winnerUsername,
      [
        { username: hUser, items: cur.heads.items, gold: cur.heads.gold, blue: cur.heads.blue },
        { username: tUser, items: cur.tails.items, gold: cur.tails.gold, blue: cur.tails.blue },
      ],
      'coinflip',
      `${MINIGAME_DISPLAY[cur.gameKind]}: ${cur.title}`,
    );
    if ('error' in result) {
      if (cur.flipTimer) {
        clearTimeout(cur.flipTimer);
        cur.flipTimer = null;
      }
      cur.flipping = false;
      cur.flipStartedAt = null;
      cur.status = 'open';
      cur.tttBoard = null;
      cur.dabBoard = null;
      cur.millsBoard = null;
      cur.rpsBoard = null;
      cur.postMatchSummary = null;
      cur.playAgainPrompt = false;
      cur.playAgainReady = { heads: false, tails: false };
      cur.heads.accepted = false;
      cur.tails.accepted = false;
      cur.lastActivityAt = Date.now();
      io.to(`minigame:table:${cur.tableId}`).emit('minigame:error', { message: result.error });
      syncMiniGameTable(cur.tableId);
      if (botsEngine) {
        botsEngine.cancelTableTimers?.(cur.tableId);
        botsEngine.onMiniGameTableUpdated(cur.tableId);
      }
      return;
    }
    for (const [uname, pubUser] of Object.entries(result.updatedUsers)) {
      pushUpdatedUserToSockets(uname, pubUser);
      syncUserIntoLiveWorld(uname);
    }
  }
  if (winnerUsername) {
    const wSid = outcome === 'heads' ? cur.heads.socketId : cur.tails.socketId;
    if (wSid?.startsWith('bot:smart:')) {
      store.recordBotMpWin(winnerUsername, 0);
      store.addBotLog({
        botId: wSid.slice('bot:smart:'.length),
        botName: winnerUsername,
        botType: cur.gameKind,
        status: 'in_table',
        action: 'won minigame',
        location: MINIGAME_DISPLAY[cur.gameKind],
        details: `Beat ${outcome === 'heads' ? tUser : hUser} in ${MINIGAME_DISPLAY[cur.gameKind]}!`,
      });
    }
  }

  const stakesParts: string[] = [];
  if (potGold > 0) stakesParts.push(`${potGold} Gold`);
  if (potBlue > 0) stakesParts.push(`${potBlue} Blue`);
  if (potItemsCount > 0) stakesParts.push(`${potItemsCount} item(s)`);
  const loserUsernames =
    outcome === 'heads' ? [tUser] : outcome === 'tails' ? [hUser] : [];

  store.recordGameLog({
    gameType: cur.gameKind,
    roomOrTable: cur.title,
    players: [hUser, tUser],
    winnerUsername,
    loserUsernames,
    stakesText: stakesParts.length > 0 ? stakesParts.join(' · ') : 'Friendly (0 stake)',
    potGold,
    potBlue,
    potItemsCount,
    summary: summaryText,
  });

  let scoreText = outcome === 'draw' ? 'Draw' : `${winnerUsername} Won`;
  if (cur.gameKind === 'dotsandboxes' && cur.dabBoard) {
    scoreText = `${cur.dabBoard.scores.heads} - ${cur.dabBoard.scores.tails}`;
  } else if (cur.gameKind === 'rps' && cur.rpsBoard) {
    scoreText = `${cur.rpsBoard.scores.heads} - ${cur.rpsBoard.scores.tails} (Best of 3)`;
  } else if (cur.gameKind === 'coinflip') {
    scoreText = outcome === 'heads' ? 'Heads' : 'Tails';
  }

  const postSummary: MiniGamePostSummary = {
    id: crypto.randomBytes(6).toString('hex'),
    gameKind: cur.gameKind,
    winnerUsername,
    result: outcome,
    scoreText,
    headsSide: snapshotHeads,
    tailsSide: snapshotTails,
    rpsHistory: cur.rpsBoard ? [...cur.rpsBoard.history] : undefined,
    expiresAt: Date.now() + 15000,
  };

  if (cur.flipTimer) {
    clearTimeout(cur.flipTimer);
    cur.flipTimer = null;
  }
  cur.flipping = false;
  cur.flipStartedAt = null;
  cur.lastActivityAt = Date.now();
  cur.status = 'open';
  cur.postMatchSummary = postSummary;
  cur.lastResult = outcome;
  cur.lastWinner = winnerUsername;
  cur.lastPotGold = potGold;
  cur.lastPotBlue = potBlue;
  cur.lastPotItemsCount = potItemsCount;
  cur.playAgainPrompt = true;
  cur.playAgainReady = { heads: false, tails: false };
  cur.heads.items = [];
  cur.heads.gold = 0;
  cur.heads.blue = 0;
  cur.heads.accepted = false;
  cur.tails.items = [];
  cur.tails.gold = 0;
  cur.tails.blue = 0;
  cur.tails.accepted = false;
  cur.chat.push({
    id: crypto.randomBytes(5).toString('hex'),
    username: 'SYSTEM',
    text: summaryText,
    isSystem: true,
    ts: Date.now(),
  });
  if (cur.chat.length > 50) cur.chat.shift();
  io.to(`minigame:table:${cur.tableId}`).emit('minigame:flip_result', {
    tableId: cur.tableId,
    gameKind: cur.gameKind,
    result: outcome,
    winnerUsername,
    potGold,
    potBlue,
    potItemsCount,
    summary: summaryText,
  });
  syncMiniGameTable(cur.tableId);
  if (botsEngine) {
    botsEngine.onMiniGameTableUpdated(cur.tableId);
  }
}

function removeFromMiniGameTable(socketId: string) {
  const membership = socketMiniGameTable.get(socketId);
  if (!membership) return;
  socketMiniGameTable.delete(socketId);
  const sock = io.sockets.sockets.get(socketId);
  if (sock) sock.leave(`minigame:table:${membership.tableId}`);

  const table = miniGameTables.get(membership.tableId);
  if (!table) return;

  if (membership.role === 'spectator') {
    syncMiniGameTable(table.tableId);
    return;
  }

  if (table.flipTimer) {
    clearTimeout(table.flipTimer);
    table.flipTimer = null;
  }
  table.flipping = false;
  table.flipStartedAt = null;

  // Cancel any pending bot move/stake/rematch timers before mutating seats
  if (botsEngine) {
    botsEngine.cancelTableTimers?.(table.tableId);
  }

  // If a player forfeits mid-match while playing a board game with both seats filled, award win to remaining opponent!
  if (table.status === 'playing' && table.gameKind !== 'coinflip') {
    if (table.heads.socketId === socketId && table.tails.username) {
      finishMiniGameTable(table, 'tails', `🏆 ${table.tails.username} won because ${table.heads.username} forfeited!`);
    } else if (table.tails.socketId === socketId && table.heads.username) {
      finishMiniGameTable(table, 'heads', `🏆 ${table.heads.username} won because ${table.tails.username} forfeited!`);
    }
    if (botsEngine) {
      botsEngine.cancelTableTimers?.(table.tableId);
    }
  }

  let leftUser = '';
  if (table.heads.socketId === socketId) {
    leftUser = table.heads.username || 'Player';
    table.heads = createEmptyMiniGameSide();
  } else if (table.tails.socketId === socketId) {
    leftUser = table.tails.username || 'Player';
    table.tails = createEmptyMiniGameSide();
  }

  if (!table.heads.socketId && table.tails.socketId) {
    // Promote tails to heads so table remains playable
    table.heads = { ...table.tails, accepted: false };
    table.tails = createEmptyMiniGameSide();
    table.hostUsername = table.heads.username || table.hostUsername;
    if (table.heads.socketId) {
      socketMiniGameTable.set(table.heads.socketId, { tableId: table.tableId, role: 'heads' });
    }
  }

  const headsIsBot = Boolean(table.heads.socketId && isBotSocketId(table.heads.socketId));
  const tailsIsBot = Boolean(table.tails.socketId && isBotSocketId(table.tails.socketId));
  const headsIsSmartBot = Boolean(table.heads.socketId && table.heads.socketId.startsWith('bot:smart:'));
  const tailsIsSmartBot = Boolean(table.tails.socketId && table.tails.socketId.startsWith('bot:smart:'));
  const hasRealHuman =
    Boolean(table.heads.socketId && !headsIsBot) || Boolean(table.tails.socketId && !tailsIsBot);
  const shouldCloseTable =
    (!table.heads.socketId && !table.tails.socketId) ||
    (!hasRealHuman && (headsIsSmartBot || tailsIsSmartBot)) ||
    (headsIsBot && tailsIsBot);

  if (shouldCloseTable) {
    if (botsEngine) {
      botsEngine.cancelTableTimers?.(table.tableId);
    }
    io.to(`minigame:table:${table.tableId}`).emit('minigame:table_closed', {
      reason: leftUser ? `${leftUser} left the table — duel closed.` : 'Table closed because all players left.',
    });
    for (const [sid, entry] of [...socketMiniGameTable.entries()]) {
      if (entry.tableId === table.tableId) {
        socketMiniGameTable.delete(sid);
        io.sockets.sockets.get(sid)?.leave(`minigame:table:${table.tableId}`);
      }
    }
    miniGameTables.delete(table.tableId);
    broadcastMiniGameTables(table.gameKind);
    if (botsEngine) {
      botsEngine.emitAdminState?.();
    }
    return;
  }

  table.status = 'open';
  table.flipping = false;
  table.flipStartedAt = null;
  table.lastActivityAt = Date.now();
  table.tttBoard = null;
  table.dabBoard = null;
  table.millsBoard = null;
  table.rpsBoard = null;
  table.postMatchSummary = null;
  table.heads.accepted = false;
  table.tails.accepted = false;
  table.playAgainPrompt = false;
  table.playAgainReady = { heads: false, tails: false };
  table.starterRole = 'heads';
  table.matchNumber = 1;
  table.chat.push({
    id: crypto.randomBytes(5).toString('hex'),
    username: 'SYSTEM',
    text: `${leftUser} left the table.`,
    isSystem: true,
    ts: Date.now(),
  });
  if (table.chat.length > 50) table.chat.shift();
  syncMiniGameTable(table.tableId);
  if (botsEngine && (isBotSocketId(table.heads.socketId) || isBotSocketId(table.tails.socketId))) {
    botsEngine.onMiniGameTableUpdated(table.tableId);
  }
}

const raceLobbies = new Map<RaceLobbyId, RaceLobbyState>(
  RACE_LOBBIES.map(id => [
    id,
    {
      phase: 'lobby',
      seed: Math.floor(Math.random() * 999999),
      round: 1,
      maxRounds: 3,
      countdownTimer: null,
      roundTimer: null,
      players: new Map<string, RacePlayer>(),
      chat: [],
      wager: null,
    },
  ]),
);

function getRoomCounts(): RoomCountsResponse {
  const world: Record<OpenWorldRoomId, number> = {
    'marketroom-a': 0,
    'marketroom-b': 0,
    'casino-a': 0,
    'casino-b': 0,
  };
  for (const wp of worldPlayers.values()) {
    world[wp.roomId] = (world[wp.roomId] || 0) + 1;
  }

  const marketplace: Record<MarketplaceSectorId, number> = {
    'sector-a': 0,
    'sector-b': 0,
    'sector-c': 0,
  };
  for (const tr of marketTraders.values()) {
    marketplace[tr.sectorId] = (marketplace[tr.sectorId] || 0) + 1;
  }

  const race: Record<PublicRaceLobbyId, number> = {
    'fast-lane': 0,
    'chill-runs': 0,
    'run-crew': 0,
    'speed-trials': 0,
  };
  for (const id of RACE_LOBBIES) {
    race[id] = raceLobbies.get(id)?.players.size || 0;
  }

  const minigame: Record<MiniGameKind, number> = {
    coinflip: 0,
    tictactoe: 0,
    dotsandboxes: 0,
    mills: 0,
    rps: 0,
  };
  for (const mp of miniGamePlazaPlayers.values()) {
    minigame[mp.gameKind] = (minigame[mp.gameKind] || 0) + 1;
  }

  return {
    world,
    marketplace,
    race,
    minigame,
    bidding: biddingUsers.size,
    lockedRooms: store.getLockedRooms(),
    roomBans: store.getRoomBans(),
  };
}

function broadcastRoomCounts() {
  io.to('lobby').emit('rooms:counts', getRoomCounts());
}

function findSocketsByUsername(username: string): string[] {
  const target = (username || '').toLowerCase();
  const ids: string[] = [];
  for (const [sid, uname] of onlineUsers.entries()) {
    const sock = io.sockets.sockets.get(sid);
    if (!sock || !sock.connected) {
      onlineUsers.delete(sid);
      socketSessionTokens.delete(sid);
      socketIps.delete(sid);
      continue;
    }
    if (uname.toLowerCase() === target) ids.push(sid);
  }
  return ids;
}

function lookupLiveUserLocation(username: string): { online: boolean; location: string; roomId?: string } {
  const sids = findSocketsByUsername(username);
  if (sids.length === 0) {
    const target = (username || '').toLowerCase();
    if (!target) return { online: false, location: 'Offline' };

    for (const tr of marketTraders.values()) {
      if (tr.username.toLowerCase() === target) {
        return { online: true, location: MARKET_SECTOR_DISPLAY[tr.sectorId] || tr.sectorId, roomId: tr.sectorId };
      }
    }
    for (const mp of miniGamePlazaPlayers.values()) {
      if (mp.username.toLowerCase() === target) {
        return { online: true, location: MINIGAME_DISPLAY[mp.gameKind] || mp.gameKind, roomId: `minigame:${mp.gameKind}` };
      }
    }
    for (const [rId, lobby] of raceLobbies.entries()) {
      for (const p of lobby.players.values()) {
        if (p.username.toLowerCase() === target) {
          return { online: true, location: `Race: ${getRaceLobbyDisplay(rId, lobby)}`, roomId: rId };
        }
      }
    }

    const botsCfg = store.getBotsConfig();
    if (botsCfg.smartFleetEnabled !== false) {
      const smart = (botsCfg.smartBots || []).find(
        b => b.enabled && b.currentSector !== 'offline' && b.username.toLowerCase() === target,
      );
      if (smart) {
        const sec = smart.currentSector;
        if (sec.startsWith('plaza-')) {
          const gKind = sec.slice('plaza-'.length) as MiniGameKind;
          return { online: true, location: `${MINIGAME_DISPLAY[gKind] || gKind} Plaza`, roomId: `minigame:${gKind}` };
        }
        return { online: true, location: MARKET_SECTOR_DISPLAY[sec as MarketplaceSectorId] || 'Marketplace', roomId: sec };
      }
    }
    if (botsCfg.market.enabled && botsCfg.market.botUsername.toLowerCase() === target) {
      const sec = botsCfg.market.sectors[0] || 'sector-a';
      return { online: true, location: MARKET_SECTOR_DISPLAY[sec] || sec, roomId: sec };
    }
    for (const kind of MINIGAME_KINDS) {
      const mg = botsCfg.minigames[kind];
      if (mg && mg.enabled && mg.botUsername.toLowerCase() === target) {
        return { online: true, location: MINIGAME_DISPLAY[kind] || kind, roomId: `minigame:${kind}` };
      }
    }

    return { online: false, location: 'Offline' };
  }
  for (const sid of sids) {
    const tr = marketTraders.get(sid);
    if (tr) {
      return { online: true, location: MARKET_SECTOR_DISPLAY[tr.sectorId] || tr.sectorId, roomId: tr.sectorId };
    }
    const mp = miniGamePlazaPlayers.get(sid);
    if (mp) {
      return { online: true, location: MINIGAME_DISPLAY[mp.gameKind] || mp.gameKind, roomId: `minigame:${mp.gameKind}` };
    }
    const wp = worldPlayers.get(sid);
    if (wp) {
      return { online: true, location: WORLD_ROOM_DISPLAY[wp.roomId] || wp.roomId, roomId: wp.roomId };
    }
    const rId = socketRaceLobby.get(sid);
    if (rId) {
      const lobby = raceLobbies.get(rId);
      return { online: true, location: `Race: ${getRaceLobbyDisplay(rId, lobby)}`, roomId: rId };
    }
    if (biddingUsers.has(sid)) {
      return { online: true, location: 'Live Bidding Wars', roomId: 'bidding' };
    }
  }
  return { online: true, location: 'Main Menu' };
}

function pushUpdatedUserToSockets(username: string, pubUser?: ReturnType<typeof toPublicUser>) {
  if (!pubUser) return;
  for (const sid of findSocketsByUsername(username)) {
    io.to(sid).emit('user:sync', pubUser);
  }
}

function emitToUsername(username: string, event: string, payload: unknown) {
  for (const sid of findSocketsByUsername(username)) {
    io.to(sid).emit(event, payload);
  }
}

function syncUserIntoLiveWorld(username: string) {
  const u = store.userByUsername(username);
  if (!u) return;
  const pub = toPublicUser(u);
  const touchedRooms = new Set<OpenWorldRoomId>();
  for (const [sid, wp] of worldPlayers.entries()) {
    if (wp.username.toLowerCase() === username.toLowerCase()) {
      wp.playerId = pub.playerId;
      wp.skin = pub.skin;
      wp.equipped = pub.equipped;
      wp.dog = pub.dog.equipped;
      wp.dogName = pub.dog.name;
      wp.rank = pub.rank;
      wp.trustPoints = pub.trustPoints;
      wp.scamPoints = pub.scamPoints;
      wp.avatarFrame = pub.avatarFrame || 'classic';
      wp.drunkLevel = pub.drunkLevel || 0;
      wp.drunkUpdatedAt = pub.drunkUpdatedAt || 0;
      worldPlayers.set(sid, wp);
      touchedRooms.add(wp.roomId);
    }
  }
  for (const rId of touchedRooms) {
    broadcastWorldState(rId);
  }

  const touchedSectors = new Set<MarketplaceSectorId>();
  for (const [sid, tr] of marketTraders.entries()) {
    if (tr.username.toLowerCase() === username.toLowerCase()) {
      tr.playerId = pub.playerId;
      tr.skin = pub.skin;
      tr.equipped = pub.equipped;
      tr.dog = pub.dog.equipped;
      tr.rank = pub.rank;
      tr.level = pub.level;
      tr.hideInventory = pub.hideInventory;
      marketTraders.set(sid, tr);
      touchedSectors.add(tr.sectorId);
    }
  }
  const touchedMiniKinds = new Set<MiniGameKind>();
  for (const [sid, mp] of miniGamePlazaPlayers.entries()) {
    if (mp.username.toLowerCase() === username.toLowerCase()) {
      mp.playerId = pub.playerId;
      mp.skin = pub.skin;
      mp.equipped = pub.equipped;
      mp.dog = pub.dog.equipped;
      mp.rank = pub.rank;
      miniGamePlazaPlayers.set(sid, mp);
      touchedMiniKinds.add(mp.gameKind);
    }
  }
  for (const k of touchedMiniKinds) {
    broadcastMiniGamePlaza(k);
  }
  for (const offer of marketOffers.values()) {
    if (offer.makerUsername.toLowerCase() === username.toLowerCase()) {
      offer.makerSkin = pub.skin;
      offer.makerRank = pub.rank;
      touchedSectors.add(offer.sectorId);
    }
    if (offer.buyerUsername && offer.buyerUsername.toLowerCase() === username.toLowerCase()) {
      offer.buyerSkin = pub.skin;
      touchedSectors.add(offer.sectorId);
    }
  }
  for (const sId of touchedSectors) {
    broadcastMarketSector(sId);
  }
}

botsEngine = createBotsEngine({
  io,
  store,
  MARKET_SECTORS,
  MARKET_SECTOR_DISPLAY,
  marketTraders,
  marketOffers,
  marketChatHistory,
  broadcastMarketSector,
  emitOfferSync,
  toPublicOffer,
  MINIGAME_KINDS,
  MINIGAME_DISPLAY,
  miniGameTables,
  socketMiniGameTable,
  miniGamePlazaPlayers,
  miniGameRoomChats,
  toPublicMiniGameTable,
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
  getOnlineRealPlayers: () => {
    const out: Array<{ socketId: string; username: string; location: string; busy: boolean }> = [];
    for (const s of io.sockets.sockets.values()) {
      const uname = (s as typeof s & { username?: string }).username;
      if (!uname || isBotSocketId(s.id)) continue;
      const screen = socketPlayerScreen.get(s.id) || '';
      const busy = isPlayerBusyInGame(s.id);
      const mt = marketTraders.get(s.id);
      const mp = miniGamePlazaPlayers.get(s.id);
      const location =
        screen === 'single'
          ? 'Singleplayer Run'
          : screen === 'multi'
            ? 'Multiplayer Race'
            : mt
              ? MARKET_SECTOR_DISPLAY[mt.sectorId]
              : mp
                ? `${MINIGAME_DISPLAY[mp.gameKind]} Plaza`
                : 'Online';
      out.push({ socketId: s.id, username: uname, location, busy });
    }
    return out;
  },
  createSmartBotRaceInvite: (bot, targetUsername, roomId) => {
    const targets = findSocketsByUsername(targetUsername);
    if (targets.length === 0) return { error: `${targetUsername} is offline.` };
    if (isUsernameBusyInGame(targetUsername)) {
      return { error: `${targetUsername} is currently playing a game.` };
    }
    const inviteId = `inv_${crypto.randomBytes(4).toString('hex')}`;
    const targetRoomId = (
      roomId && raceLobbies.has(roomId as RaceLobbyId)
        ? roomId
        : `private-${crypto.randomBytes(3).toString('hex')}`
    ) as RaceLobbyId;

    if (!raceLobbies.has(targetRoomId)) {
      raceLobbies.set(targetRoomId, {
        phase: 'lobby',
        seed: Math.floor(Math.random() * 999999),
        round: 1,
        maxRounds: 3,
        countdownTimer: null,
        roundTimer: null,
        players: new Map<string, RacePlayer>(),
        chat: [
          {
            id: crypto.randomBytes(6).toString('hex'),
            username: 'SYSTEM',
            text: `🔒 Private Race Lobby hosted by ${bot.username}.`,
            isSystem: true,
            ts: Date.now(),
          },
        ],
        wager: null,
        isPrivate: true,
        hostUsername: bot.username,
        invitedUsernames: new Set([bot.username.toLowerCase(), targetUsername.toLowerCase()]),
      });
    } else {
      const existing = raceLobbies.get(targetRoomId);
      if (existing?.isPrivate) {
        if (!existing.invitedUsernames) existing.invitedUsernames = new Set();
        existing.invitedUsernames.add(targetUsername.toLowerCase());
      }
    }

    seatSmartBotInRaceLobby(bot, targetRoomId, `Hey ${targetUsername}! Waiting for you here — let's race! 🔥`);
    const fresh = store.userByUsername(bot.username);
    for (const tSid of targets) {
      io.to(tSid).emit('race:invite_incoming', {
        inviteId,
        roomId: targetRoomId,
        hostUsername: bot.username,
        hostSkin: fresh?.skin || bot.skin,
        hostLevel: fresh?.level || 4,
      });
    }
    return { ok: true };
  },
});

function broadcastCoinFlipRoom(roomId: OpenWorldRoomId) {
  const cf = casinoCoinFlipRooms.get(roomId);
  if (!cf) return;
  for (const t of cf.tables) {
    t.potGold = (t.heads.gold || 0) + (t.tails.gold || 0);
    t.potBlue = (t.heads.blue || 0) + (t.tails.blue || 0);
    t.potItemsCount = (t.heads.items?.length || 0) + (t.tails.items?.length || 0);
  }
  io.to(`world:${roomId}`).emit('coinflip:sync', {
    tables: cf.tables,
    history: cf.history,
  });
}

function removeSocketFromCoinFlip(socketId: string, roomId?: OpenWorldRoomId) {
  const roomsToCheck = roomId ? [roomId] : (['casino-a', 'casino-b'] as OpenWorldRoomId[]);
  for (const rId of roomsToCheck) {
    const cf = casinoCoinFlipRooms.get(rId);
    if (!cf) continue;
    let changed = false;
    for (const t of cf.tables) {
      if (t.flipping) continue;
      if (t.heads.socketId === socketId) {
        t.heads = createEmptySide();
        t.tails.accepted = false;
        changed = true;
      }
      if (t.tails.socketId === socketId) {
        t.tails = createEmptySide();
        t.heads.accepted = false;
        changed = true;
      }
    }
    if (changed) broadcastCoinFlipRoom(rId);
  }
}

function pushRaceSystemChat(lobbyId: RaceLobbyId, text: string) {
  const lobby = raceLobbies.get(lobbyId);
  if (!lobby) return;
  const msg: RaceChatMessage = {
    id: crypto.randomBytes(6).toString('hex'),
    username: 'SYSTEM',
    text,
    isSystem: true,
    ts: Date.now(),
  };
  lobby.chat.push(msg);
  if (lobby.chat.length > 40) lobby.chat.shift();
  io.to(`race:${lobbyId}`).emit('race:chat', msg);
}

function seatSmartBotInRaceLobby(
  bot: { id: string; username: string; skin: string },
  roomId: RaceLobbyId,
  greeting?: string,
) {
  const lobby = raceLobbies.get(roomId);
  if (!lobby) return false;
  const botSid = `bot:smart:${bot.id}`;
  const botAcc = store.ensureBotAccount(bot.username, bot.skin, 4200, 90);
  const alreadyIn = lobby.players.has(botSid);
  if (!alreadyIn) {
    if (lobby.players.size >= 4) return false;
    lobby.players.set(botSid, {
      id: botSid,
      username: botAcc.username,
      playerId: botAcc.playerId,
      rank: 'player',
      skin: botAcc.skin,
      equipped: botAcc.equipped,
      dog: botAcc.dog?.equipped || 'none',
      ready: true,
      alive: true,
      score: 0,
      roundScores: [],
      totalScore: 0,
      roundPlacements: [],
      roundPoints: [],
      totalPoints: 0,
      y: 0,
      vy: 0,
      frame: 0,
      flipAngle: 0,
      pxOffset: 0,
      sliding: false,
    });
    if (greeting) {
      lobby.chat.push({
        id: crypto.randomBytes(6).toString('hex'),
        username: botAcc.username,
        rank: 'player',
        text: greeting,
        ts: Date.now(),
      });
      if (lobby.chat.length > 40) lobby.chat.shift();
    }
    store.addBotLog({
      botId: bot.id,
      botName: bot.username,
      botType: 'marketplace',
      status: 'playing',
      action: 'joined race',
      location: getRaceLobbyDisplay(roomId, lobby),
      details: `Entered race lobby ${roomId} (ready to race)`,
    });
  } else {
    const existing = lobby.players.get(botSid);
    if (existing) existing.ready = true;
  }
  broadcastRaceState(roomId);
  broadcastRoomCounts();
  return true;
}

function stopBotRaceRoundSimulation(lobby: RaceLobbyState | undefined) {
  if (!lobby) return;
  if (lobby.botSimTimer) {
    clearInterval(lobby.botSimTimer);
    lobby.botSimTimer = null;
  }
}

function startBotRaceRoundSimulation(lobbyId: RaceLobbyId) {
  const lobby = raceLobbies.get(lobbyId);
  if (!lobby || lobby.phase !== 'running') return;
  stopBotRaceRoundSimulation(lobby);
  const targetRound = lobby.round;
  const botRunners = [...lobby.players.values()].filter(p => isBotSocketId(p.id));
  if (botRunners.length === 0) return;

  const runtimes = new Map<string, RaceBotRuntime>();
  botRunners.forEach((b, idx) => {
    // Stagger each bot's natural endurance slightly while keeping ALL bots on the exact same lobby.seed track
    runtimes.set(b.id, createRaceBotRuntime(b.id, lobby.seed, idx * 4));
  });

  // 50ms tick with 3 sub-steps of dt=1.0 -> exact 60Hz client physics with lightweight 20Hz network emit
  const simTimer = setInterval(() => {
    const cur = raceLobbies.get(lobbyId);
    if (!cur || cur.phase !== 'running' || cur.round !== targetRound) {
      clearInterval(simTimer);
      if (cur && cur.botSimTimer === simTimer) cur.botSimTimer = null;
      return;
    }
    let anyBotAlive = false;
    let anyBotDied = false;
    for (const [botId, rt] of runtimes.entries()) {
      const p = cur.players.get(botId);
      if (!p || !p.alive) continue;
      if (!rt.alive) {
        p.alive = false;
        p.sliding = false;
        anyBotDied = true;
        io.to(`race:${lobbyId}`).emit('race:runner', { ...p });
        continue;
      }
      stepRaceBotPhysics(rt, 1);
      if (rt.alive) stepRaceBotPhysics(rt, 1);
      if (rt.alive) stepRaceBotPhysics(rt, 1);

      p.score = Math.max(0, rt.score);
      p.y = rt.py;
      p.vy = rt.vy;
      p.frame = Math.floor(rt.frame);
      p.flipAngle = rt.flipAngle;
      p.pxOffset = Math.round(rt.pxOffset);
      p.sliding = rt.isSliding;
      p.alive = rt.alive;

      if (p.alive) {
        anyBotAlive = true;
        io.to(`race:${lobbyId}`).emit('race:runner', { ...p });
      } else {
        anyBotDied = true;
        io.to(`race:${lobbyId}`).emit('race:runner', { ...p });
      }
    }
    if (anyBotDied) {
      checkAndFinalizeRaceRound(lobbyId);
    }
    if (!anyBotAlive) {
      clearInterval(simTimer);
      if (cur.botSimTimer === simTimer) cur.botSimTimer = null;
    }
  }, 50);
  lobby.botSimTimer = simTimer;
}

function removeFromRaceLobby(socketId: string) {
  const lobbyId = socketRaceLobby.get(socketId);
  if (!lobbyId) return;
  socketRaceLobby.delete(socketId);
  const lobby = raceLobbies.get(lobbyId);
  if (!lobby) return;
  const leaving = lobby.players.get(socketId);
  lobby.players.delete(socketId);

  if (lobby.wager && lobby.phase === 'lobby') {
    if (lobby.wager.hostSocketId === socketId) {
      lobby.wager = null;
      pushRaceSystemChat(lobbyId, `${leaving?.username || 'Host'} left — Wager Match cancelled.`);
    } else {
      const before = lobby.wager.participants.length;
      lobby.wager.participants = lobby.wager.participants.filter(p => p.socketId !== socketId);
      if (lobby.wager.participants.length !== before) {
        pushRaceSystemChat(lobbyId, `${leaving?.username || 'Runner'} withdrew from the Wager Match.`);
      }
    }
  }

  if (lobby.players.size > 0 && [...lobby.players.values()].every(x => isBotSocketId(x.id))) {
    lobby.players.clear();
  }

  if (lobby.players.size === 0) {
    lobby.phase = 'lobby';
    lobby.round = 1;
    lobby.wager = null;
    if (lobby.countdownTimer) clearTimeout(lobby.countdownTimer);
    if (lobby.roundTimer) clearTimeout(lobby.roundTimer);
    stopBotRaceRoundSimulation(lobby);
    lobby.countdownTimer = null;
    lobby.roundTimer = null;
    if (lobby.isPrivate) {
      raceLobbies.delete(lobbyId);
      broadcastRoomCounts();
      return;
    }
  } else if (
    lobby.players.size === 1 &&
    (lobby.phase === 'countdown' || lobby.phase === 'running' || lobby.phase === 'intermission')
  ) {
    // 2-player race where 1 left -> remaining survivor wins immediately by forfeit
    if (lobby.countdownTimer) clearTimeout(lobby.countdownTimer);
    if (lobby.roundTimer) clearTimeout(lobby.roundTimer);
    stopBotRaceRoundSimulation(lobby);
    lobby.countdownTimer = null;
    lobby.roundTimer = null;

    const remaining = [...lobby.players.values()][0];
    remaining.roundScores[lobby.round - 1] = Math.floor(remaining.score);
    remaining.roundPlacements[lobby.round - 1] = 1;
    remaining.roundPoints[lobby.round - 1] = 10;
    remaining.totalScore = remaining.roundScores.reduce((acc, v) => acc + (v || 0), 0);
    remaining.totalPoints = remaining.roundPoints.reduce((acc, v) => acc + (v || 0), 0);

    const standings = [
      {
        rank: 1,
        username: remaining.username,
        score: remaining.totalScore,
        totalPoints: remaining.totalPoints,
        lastRoundScore: Math.floor(remaining.score),
        lastRoundPlacement: 1,
        lastRoundPoints: 10,
        roundScores: [...remaining.roundScores],
        roundPlacements: [...remaining.roundPlacements],
        roundPoints: [...remaining.roundPoints],
        id: remaining.id,
        skin: remaining.skin,
        equipped: remaining.equipped,
        dog: remaining.dog,
        prizeGold: 100,
      },
      ...(leaving
        ? [
            {
              rank: 2,
              username: leaving.username,
              score: Math.floor(leaving.totalScore || leaving.score),
              totalPoints: leaving.totalPoints || 0,
              lastRoundScore: Math.floor(leaving.score),
              lastRoundPlacement: 2,
              lastRoundPoints: 0,
              roundScores: [...leaving.roundScores],
              roundPlacements: [...(leaving.roundPlacements || [])],
              roundPoints: [...(leaving.roundPoints || [])],
              id: leaving.id,
              skin: leaving.skin,
              equipped: leaving.equipped,
              dog: leaving.dog,
              prizeGold: 0,
            },
          ]
        : []),
    ];

    const podiumUpdated = store.awardRacePodium(
      standings.map(s => ({ rank: s.rank, username: s.username, score: s.totalPoints || s.score })),
    );
    for (const [uname, entry] of Object.entries(podiumUpdated)) {
      pushUpdatedUserToSockets(uname, entry.user);
    }

    let wagerWinnerName: string | undefined;
    let wagerPotGold = 0;
    let wagerPotBlue = 0;
    let wagerPotItems = 0;
    if (lobby.wager && lobby.wager.participants.length >= 2) {
      wagerWinnerName = remaining.username;
      wagerPotGold = lobby.wager.participants.reduce((s, wp) => s + wp.gold, 0);
      wagerPotBlue = lobby.wager.participants.reduce((s, wp) => s + wp.blue, 0);
      wagerPotItems = lobby.wager.participants.reduce((s, wp) => s + wp.items.length, 0);
      const escrowRes = store.resolveEscrowWinner(
        wagerWinnerName,
        lobby.wager.participants.map(wp => ({
          username: wp.username,
          items: wp.items,
          gold: wp.gold,
          blue: wp.blue,
        })),
        'wager',
        getRaceLobbyDisplay(lobbyId, lobby),
      );
      if ('updatedUsers' in escrowRes && escrowRes.updatedUsers) {
        for (const [uname, pubUser] of Object.entries(escrowRes.updatedUsers)) {
          pushUpdatedUserToSockets(uname, pubUser);
        }
      }
    }
    const raceStakesParts: string[] = [];
    if (wagerPotGold > 0) raceStakesParts.push(`${wagerPotGold} Gold`);
    if (wagerPotBlue > 0) raceStakesParts.push(`${wagerPotBlue} Blue`);
    if (wagerPotItems > 0) raceStakesParts.push(`${wagerPotItems} item(s)`);
    store.recordGameLog({
      gameType: 'race',
      roomOrTable: getRaceLobbyDisplay(lobbyId, lobby),
      players: standings.map(s => s.username),
      winnerUsername: remaining.username,
      loserUsernames: standings.filter(s => s.username !== remaining.username).map(s => s.username),
      placements: standings.map(s => ({ username: s.username, rank: s.rank, score: s.totalPoints || s.score })),
      stakesText: raceStakesParts.length > 0 ? raceStakesParts.join(' · ') : 'Podium Prizes',
      potGold: wagerPotGold,
      potBlue: wagerPotBlue,
      potItemsCount: wagerPotItems,
      summary: `${remaining.username} won by opponent forfeit (${leaving?.username || 'Runner'} left)`,
    });
    pushRaceSystemChat(lobbyId, `🏆 ${remaining.username} wins by forfeit (${leaving?.username || 'opponent'} disconnected)!`);

    lobby.wager = null;
    lobby.phase = 'podium';
    io.to(`race:${lobbyId}`).emit('race:finish', {
      soloPractice: false,
      podiumDurationSec: 10,
      maxRounds: 3,
      winnerId: remaining.id,
      winnerName: remaining.username,
      wagerWinnerName,
      wagerPotGold,
      wagerPotBlue,
      wagerPotItems,
      standings,
    });
    broadcastRaceState(lobbyId);

    lobby.roundTimer = setTimeout(() => {
      const cur = raceLobbies.get(lobbyId);
      if (!cur || cur.phase !== 'podium') return;
      cur.phase = 'lobby';
      cur.round = 1;
      cur.maxRounds = 3;
      for (const pl of cur.players.values()) {
        pl.ready = false;
        pl.alive = true;
        pl.score = 0;
        pl.roundScores = [];
        pl.totalScore = 0;
        pl.roundPlacements = [];
        pl.roundPoints = [];
        pl.totalPoints = 0;
      }
      io.to(`race:${lobbyId}`).emit('race:podium_end');
      broadcastRaceState(lobbyId);
    }, 10000);
    broadcastRoomCounts();
    return;
  } else if (lobby.phase === 'running') {
    checkAndFinalizeRaceRound(lobbyId);
  }
  broadcastRaceState(lobbyId);
  broadcastRoomCounts();
}

function kickUsernameFromSockets(username: string, reason: string): boolean {
  let kicked = false;
  const touchedRooms = new Set<OpenWorldRoomId>();
  for (const sid of findSocketsByUsername(username)) {
    io.to(sid).emit('system:kicked', { reason });
    const wp = worldPlayers.get(sid);
    if (wp) {
      touchedRooms.add(wp.roomId);
      removeSocketFromCoinFlip(socketIdOrSid(sid), wp.roomId);
      worldPlayers.delete(sid);
    }
    leaveMiniGamePlaza(sid);
    removeFromMiniGameTable(sid);
    removeTraderFromMarketplace(sid);
    removeFromRaceLobby(sid);
    cancelTradesForSocket(sid, 'Trader disconnected');
    onlineUsers.delete(sid);
    socketSessionTokens.delete(sid);
    socketIps.delete(sid);
    const sock = io.sockets.sockets.get(sid);
    if (sock) sock.disconnect(true);
    kicked = true;
  }
  if (kicked) {
    for (const rId of touchedRooms) broadcastWorldState(rId);
    broadcastRoomCounts();
  }
  return kicked;
}

function socketIdOrSid(sid: string) {
  return sid;
}

function broadcastRaceState(lobbyId: RaceLobbyId) {
  const lobby = raceLobbies.get(lobbyId);
  if (!lobby) return;
  const enrichedPlayers = [...lobby.players.values()].map(p => {
    const pub = store.userByUsername(p.username);
    return {
      ...p,
      equippedTitle: pub?.equippedTitle || 'rookie',
      victoryAnim: pub?.victoryAnim || 'confetti_crown',
    };
  });
  io.to(`race:${lobbyId}`).emit('race:state', {
    roomId: lobbyId,
    phase: lobby.phase,
    seed: lobby.seed,
    round: lobby.round,
    maxRounds: 3,
    isPrivate: Boolean(lobby.isPrivate),
    hostUsername: lobby.hostUsername || undefined,
    players: enrichedPlayers,
    wager: lobby.wager,
  });
}

function broadcastWorldState(roomId: OpenWorldRoomId) {
  const inRoom = [...worldPlayers.values()].filter(p => p.roomId === roomId);
  io.to(`world:${roomId}`).emit('world:state', inRoom);
}

function getTradeForSocket(socketId: string): ServerTradeState | undefined {
  for (const t of activeTrades.values()) {
    if (t.socketA === socketId || t.socketB === socketId) return t;
  }
  return undefined;
}

function cancelTradesForSocket(socketId: string, reason: string) {
  for (const [id, inv] of pendingTradeInvites.entries()) {
    if (inv.fromSocketId === socketId || inv.toSocketId === socketId) {
      pendingTradeInvites.delete(id);
      io.to(inv.fromSocketId).emit('trade:closed', { reason });
      io.to(inv.toSocketId).emit('trade:closed', { reason });
    }
  }
  for (const [id, tr] of activeTrades.entries()) {
    if (tr.socketA === socketId || tr.socketB === socketId) {
      activeTrades.delete(id);
      io.to(tr.socketA).emit('trade:closed', { reason });
      io.to(tr.socketB).emit('trade:closed', { reason });
    }
  }
}

function emitTradeSession(tr: ServerTradeState) {
  const payload: ActiveTradeSession = {
    tradeId: tr.tradeId,
    a: tr.a,
    b: tr.b,
  };
  io.to(tr.socketA).emit('trade:state', payload);
  io.to(tr.socketB).emit('trade:state', payload);
}

const RACE_POINTS_BY_RANK = [10, 6, 4, 3, 2, 1];

function checkAndFinalizeRaceRound(lobbyId: RaceLobbyId) {
  const lobby = raceLobbies.get(lobbyId);
  if (!lobby || lobby.phase !== 'running') return;
  const aliveCount = [...lobby.players.values()].filter(x => x.alive).length;
  if (aliveCount > 0) return;

  lobby.maxRounds = 3;
  // Determine round finish placement (highest round distance wins placement #1 -> #N)
  const roundOrder = [...lobby.players.values()].sort((a, b) => Math.floor(b.score) - Math.floor(a.score));
  roundOrder.forEach((p, idx) => {
    const place = idx + 1;
    const pts = RACE_POINTS_BY_RANK[idx] ?? 1;
    p.roundScores[lobby.round - 1] = Math.floor(p.score);
    p.roundPlacements[lobby.round - 1] = place;
    p.roundPoints[lobby.round - 1] = pts;
    p.totalScore = p.roundScores.reduce((acc, v) => acc + (v || 0), 0);
    p.totalPoints = p.roundPoints.reduce((acc, v) => acc + (v || 0), 0);
  });

  // Overall 3-round standing sorted by totalPoints descending, tie-breaker totalScore meters
  const ranked = [...lobby.players.values()].sort(
    (a, b) => b.totalPoints - a.totalPoints || b.totalScore - a.totalScore || b.score - a.score,
  );
  const standings = ranked.map((r, i) => ({
    rank: i + 1,
    username: r.username,
    score: r.totalScore,
    totalPoints: r.totalPoints,
    lastRoundScore: Math.floor(r.score),
    lastRoundPlacement: r.roundPlacements[lobby.round - 1] || i + 1,
    lastRoundPoints: r.roundPoints[lobby.round - 1] || 0,
    roundScores: [...r.roundScores],
    roundPlacements: [...r.roundPlacements],
    roundPoints: [...r.roundPoints],
    id: r.id,
    skin: r.skin,
    equipped: r.equipped,
    dog: r.dog,
    prizeGold: lobby.round >= 3 ? ([100, 50, 25, 0][i] ?? 0) : 0,
  }));

  if (lobby.roundTimer) {
    clearTimeout(lobby.roundTimer);
    lobby.roundTimer = null;
  }

  if (lobby.round < 3) {
    const finishedRound = lobby.round;
    lobby.round += 1;
    lobby.phase = 'intermission';
    lobby.seed = Math.floor(Math.random() * 999999);
    io.to(`race:${lobbyId}`).emit('race:round_end', {
      finishedRound,
      nextRound: lobby.round,
      maxRounds: 3,
      countdownSec: 4,
      seed: lobby.seed,
      standings,
    });
    broadcastRaceState(lobbyId);

    lobby.roundTimer = setTimeout(() => {
      const cur = raceLobbies.get(lobbyId);
      if (!cur || cur.phase !== 'intermission' || cur.players.size === 0) return;
      cur.phase = 'countdown';
      io.to(`race:${lobbyId}`).emit('race:round_countdown', {
        round: cur.round,
        maxRounds: 3,
        seed: cur.seed,
        countdownSec: 3,
      });
      broadcastRaceState(lobbyId);

      cur.roundTimer = setTimeout(() => {
        const active = raceLobbies.get(lobbyId);
        if (!active || active.phase !== 'countdown' || active.players.size === 0) return;
        active.phase = 'running';
        for (const pl of active.players.values()) {
          pl.alive = true;
          pl.score = 0;
          pl.y = 0;
          pl.vy = 0;
          pl.flipAngle = 0;
          pl.pxOffset = 0;
          pl.sliding = false;
        }
        io.to(`race:${lobbyId}`).emit('race:round_start', {
          round: active.round,
          maxRounds: 3,
          seed: active.seed,
        });
        broadcastRaceState(lobbyId);
        startBotRaceRoundSimulation(lobbyId);
      }, 3000);
    }, 4000);
    return;
  }

  // Final round completed -> 10s podium ceremony & rewards decided by 3-Round Points!
  const podiumUpdated = store.awardRacePodium(
    standings.map(s => ({ rank: s.rank, username: s.username, score: s.totalPoints })),
    lobbyId === 'run-crew',
  );
  for (const [uname, entry] of Object.entries(podiumUpdated)) {
    pushUpdatedUserToSockets(uname, entry.user);
  }

  let wagerWinnerName: string | undefined;
  let wagerPotGold = 0;
  let wagerPotBlue = 0;
  let wagerPotItems = 0;

  if (lobby.wager && lobby.wager.participants.length >= 2) {
    const wagerUserSet = new Set(lobby.wager.participants.map(wp => wp.username.toLowerCase()));
    const topWagerRunner = standings.find(s => wagerUserSet.has(s.username.toLowerCase())) || standings[0];
    if (topWagerRunner) {
      wagerWinnerName = topWagerRunner.username;
      wagerPotGold = lobby.wager.participants.reduce((s, wp) => s + wp.gold, 0);
      wagerPotBlue = lobby.wager.participants.reduce((s, wp) => s + wp.blue, 0);
      wagerPotItems = lobby.wager.participants.reduce((s, wp) => s + wp.items.length, 0);

      const escrowRes = store.resolveEscrowWinner(
        wagerWinnerName,
        lobby.wager.participants.map(wp => ({
          username: wp.username,
          items: wp.items,
          gold: wp.gold,
          blue: wp.blue,
        })),
        'wager',
        getRaceLobbyDisplay(lobbyId, lobby),
      );
      if ('updatedUsers' in escrowRes && escrowRes.updatedUsers) {
        for (const [uname, pubUser] of Object.entries(escrowRes.updatedUsers)) {
          pushUpdatedUserToSockets(uname, pubUser);
        }
        pushRaceSystemChat(
          lobbyId,
          `🏆 ${wagerWinnerName} WON THE WAGER POT (${topWagerRunner.totalPoints} pts — ${wagerPotGold}🪙 ${wagerPotBlue}💎 ${wagerPotItems} items)!`,
        );
      }
    }
  }
  lobby.wager = null;
  lobby.phase = 'podium';

  const winner = ranked[0];
  const fullRaceStakes: string[] = [];
  if (wagerPotGold > 0) fullRaceStakes.push(`${wagerPotGold} Gold`);
  if (wagerPotBlue > 0) fullRaceStakes.push(`${wagerPotBlue} Blue`);
  if (wagerPotItems > 0) fullRaceStakes.push(`${wagerPotItems} item(s)`);
  store.recordGameLog({
    gameType: 'race',
    roomOrTable: getRaceLobbyDisplay(lobbyId, lobby),
    players: standings.map(s => s.username),
    winnerUsername: winner?.username || null,
    loserUsernames: standings.slice(1).map(s => s.username),
    placements: standings.map(s => ({ username: s.username, rank: s.rank, score: s.totalPoints })),
    stakesText: fullRaceStakes.length > 0 ? fullRaceStakes.join(' · ') : 'Podium Prizes (100/50/25g)',
    potGold: wagerPotGold,
    potBlue: wagerPotBlue,
    potItemsCount: wagerPotItems,
    summary: `3-Round Race won by ${winner?.username || 'Runner'} (${winner?.totalPoints || 0} pts / ${winner?.totalScore || 0}m)`,
  });

  io.to(`race:${lobbyId}`).emit('race:finish', {
    soloPractice: false,
    podiumDurationSec: 10,
    maxRounds: 3,
    winnerId: winner?.id,
    winnerName: winner?.username,
    wagerWinnerName,
    wagerPotGold,
    wagerPotBlue,
    wagerPotItems,
    standings,
  });
  broadcastRaceState(lobbyId);

  lobby.roundTimer = setTimeout(() => {
    const cur = raceLobbies.get(lobbyId);
    if (!cur || cur.phase !== 'podium') return;
    cur.phase = 'lobby';
    cur.round = 1;
    cur.maxRounds = 3;
    for (const pl of cur.players.values()) {
      pl.ready = isBotSocketId(pl.id);
      pl.alive = true;
      pl.score = 0;
      pl.roundScores = [];
      pl.totalScore = 0;
      pl.roundPlacements = [];
      pl.roundPoints = [];
      pl.totalPoints = 0;
    }
    io.to(`race:${lobbyId}`).emit('race:podium_end');
    broadcastRaceState(lobbyId);
  }, 10000);
}

function startRaceCountdown(lobbyId: RaceLobbyId) {
  const lobby = raceLobbies.get(lobbyId);
  if (!lobby || lobby.phase !== 'lobby') return;
  if (lobby.players.size < 2) {
    io.to(`race:${lobbyId}`).emit('race:error', {
      message: 'Multiplayer requires at least 2 runners (2–4 players) to start!',
    });
    return;
  }
  if (lobby.wager && lobby.wager.participants.length < 2) {
    io.to(`race:${lobbyId}`).emit('race:error', {
      message: 'A Wager Match requires at least 2 wagered runners to start!',
    });
    return;
  }
  if (lobby.wager) {
    lobby.wager.started = true;
  }
  if (lobby.roundTimer) {
    clearTimeout(lobby.roundTimer);
    lobby.roundTimer = null;
  }
  stopBotRaceRoundSimulation(lobby);
  lobby.phase = 'countdown';
  lobby.round = 1;
  lobby.maxRounds = 3;
  lobby.seed = Math.floor(Math.random() * 999999);
  for (const p of lobby.players.values()) {
    p.alive = true;
    p.score = 0;
    p.roundScores = [];
    p.totalScore = 0;
    p.roundPlacements = [];
    p.roundPoints = [];
    p.totalPoints = 0;
    p.y = 0;
    p.vy = 0;
    p.flipAngle = 0;
    p.pxOffset = 0;
    p.sliding = false;
  }
  broadcastRaceState(lobbyId);
  if (lobby.countdownTimer) clearTimeout(lobby.countdownTimer);
  lobby.countdownTimer = setTimeout(() => {
    lobby.countdownTimer = null;
    if (lobby.phase !== 'countdown') return;
    lobby.phase = 'running';
    broadcastRaceState(lobbyId);
    // Simulate any Smart Bot runners seated in this race lobby (Round 1; Rounds 2 & 3 also invoke this helper)
    startBotRaceRoundSimulation(lobbyId);
    checkAndFinalizeRaceRound(lobbyId);
  }, 2850);
}

// 10-minute active playtime loyalty reward (+20 Gold every 600s), 60s playtime tracking & 7-day weekly reset check
setInterval(() => {
  const seen = new Set<string>();
  for (const uname of onlineUsers.values()) {
    const low = uname.toLowerCase();
    if (seen.has(low)) continue;
    seen.add(low);

    // 1-minute playtime leaderboard counter
    const minAcc = (onlineMinuteAccSeconds.get(low) || 0) + 10;
    if (minAcc >= 60) {
      onlineMinuteAccSeconds.set(low, minAcc - 60);
      const updatedPlay = store.addPlaytimeMinute(uname);
      if (updatedPlay) pushUpdatedUserToSockets(uname, updatedPlay);
    } else {
      onlineMinuteAccSeconds.set(low, minAcc);
    }

    const nextSec = (onlinePlaytimeSeconds.get(low) || 0) + 10;
    if (nextSec >= 600) {
      onlinePlaytimeSeconds.set(low, nextSec - 600);
      const rewardedUser = store.grantPlaytimeReward(uname, 20);
      if (rewardedUser) {
        pushUpdatedUserToSockets(uname, rewardedUser);
        for (const sid of findSocketsByUsername(uname)) {
          io.to(sid).emit('playtime:reward', {
            gold: 20,
            message: '+20 Gold · 10-Min Online Reward!',
          });
        }
      }
    } else {
      onlinePlaytimeSeconds.set(low, nextSec);
    }
  }

  const rollover = store.checkAndRolloverWeeklyCycle();
  if (rollover.rolledOver) {
    for (const u of rollover.affectedUsers) {
      pushUpdatedUserToSockets(u.username, u);
    }
    io.emit('weekly:reset', rollover.cycle);
    io.emit('crews:updated');
  }
}, 10_000);

// 1-second Live Bidding Wars countdown & rollover tick
setInterval(() => {
  const tick = store.checkAndTickAuction(biddingUsers.size);
  if (tick) {
    if (tick.updatedUser) {
      pushUpdatedUserToSockets(tick.updatedUser.username, tick.updatedUser);
    }
    if (tick.event === 'ended' && tick.winnerUsername && tick.item) {
      io.to('bidding').emit('bidding:won', {
        winnerUsername: tick.winnerUsername,
        item: tick.item,
        finalBid: tick.finalBid || 0,
      });
    }
    io.to('bidding').emit('bidding:state', tick.state);
  }
}, 1000);

// 60-second stale wager challenge expiration & escrow refund sweep
setInterval(() => {
  const expired = store.expireStaleWagerChallenges();
  for (const item of expired) {
    if (item.creatorUser) {
      pushUpdatedUserToSockets(item.creatorUser.username, item.creatorUser);
    }
    for (const sid of [
      ...findSocketsByUsername(item.challenge.creatorUsername),
      ...findSocketsByUsername(item.challenge.opponentUsername),
    ]) {
      io.to(sid).emit('challenge:updated', item.challenge);
    }
  }
}, 60_000);

io.on('connection', socket => {
  socket.emit('catalog:sync', store.getCatalogSync());

  socket.on('auth', async (token: string) => {
    const clientIp = getSocketIp(socket);
    const ipBan = store.isIpBanned(clientIp);
    if (ipBan) {
      socket.emit('system:kicked', {
        reason: `Your IP address is banned (${ipBan.reason || 'Suspended'}).`,
      });
      setTimeout(() => socket.disconnect(true), 200);
      return;
    }

    const u = await store.userByTokenAsync(token);
    if (!u) return;

    // Single-session lock: allow reload with same token, block different tab/device logins
    const existingSids = findSocketsByUsername(u.username);
    for (const exSid of existingSids) {
      if (exSid === socket.id) continue;
      const exTok = socketSessionTokens.get(exSid);
      if (exTok && exTok === token) {
        // Same session token (tab reload reconnect race) — cleanly retire stale socket
        const exSock = io.sockets.sockets.get(exSid);
        onlineUsers.delete(exSid);
        socketSessionTokens.delete(exSid);
        socketIps.delete(exSid);
        if (exSock) exSock.disconnect(true);
      } else {
        // Different session — block duplicate simultaneous login
        socket.emit('system:kicked', {
          reason: 'This account is already signed in on another tab or device!',
        });
        setTimeout(() => socket.disconnect(true), 200);
        return;
      }
    }

    if (clientIp && clientIp !== 'unknown') {
      socketIps.set(socket.id, clientIp);
      store.recordUserIp(u.username, clientIp);
    }
    (socket as typeof socket & { username?: string }).username = u.username;
    socketSessionTokens.set(socket.id, token);
    socket.join('lobby');
    onlineUsers.set(socket.id, u.username);
    socketConnectedAt.set(socket.id, Date.now());
    // Automatically register authorized Owner/Developer/Admin sockets for live telemetry monitor
    if (isDevMonitorRank(u.rank)) {
      devMonitorSockets.add(socket.id);
      socket.emit('dev:players_list', { players: buildLivePlayersSnapshot(), ts: Date.now() });
    }
    broadcastDevPlayersList();
    io.to('lobby').emit('online', {
      count: onlineUsers.size,
      players: [...onlineUsers.values()],
    });
    socket.emit('catalog:sync', store.getCatalogSync());
    socket.emit('rooms:counts', getRoomCounts());
    store.recordAnalyticsVisit(u.username, {
      screen: 'menu',
      isGuest: u.username.toLowerCase().startsWith('guest'),
      countVisit: true,
    });
    for (const fName of u.friends || []) {
      for (const fSid of findSocketsByUsername(fName)) {
        io.to(fSid).emit('friends:updated');
      }
    }
  });

  // ===== ADMIN LIVE OFFER SPECTATING & CHAT =====
  socket.on('admin:auth', async (payload: { adminToken?: string }) => {
    const tok = String(payload?.adminToken || '');
    const admin = await store.adminByTokenAsync(tok);
    const u = !admin ? await store.userByTokenAsync(tok) : null;
    if (!admin && !canEnterAdminPanel(u)) {
      socket.emit('admin:auth_error', { message: 'Invalid admin token' });
      return;
    }
    const extSock = socket as typeof socket & { isAdminSocket?: boolean; adminActorName?: string };
    extSock.isAdminSocket = Boolean(admin?.isMaster || canEnterAdminPanel(admin || u));
    extSock.adminActorName = admin?.actor || u?.username || 'ADMIN';
    socket.join('admin:monitors');
    socket.emit('admin:auth_ok');
    socket.emit('admin:bots_state', botsEngine.getAdminBotsPayload());
  });

  socket.on('admin:spectate_offer', (payload: { offerId?: string }) => {
    const isAdm = (socket as typeof socket & { isAdminSocket?: boolean }).isAdminSocket;
    const uname = (socket as typeof socket & { username?: string }).username;
    const u = uname ? store.userByUsername(uname) : null;
    if (!isAdm && !canEnterAdminPanel(u)) return;
    const offerId = String(payload?.offerId || '');
    const offer = marketOffers.get(offerId);
    if (!offer) {
      socket.emit('market:error', { message: 'Offer is no longer active.' });
      return;
    }
    socket.join(`spectate:${offerId}`);
    socket.emit('market:offer_sync', toPublicOffer(offer));
  });

  socket.on('admin:leave_spectate', (payload: { offerId?: string }) => {
    const offerId = String(payload?.offerId || '');
    if (offerId) socket.leave(`spectate:${offerId}`);
  });

  // ===== OWNER / DEVELOPER / ADMIN LIVE IN-GAME MONITOR (STRICTLY STAFF ONLY) =====
  socket.on('dev:players_subscribe', async (payload?: { token?: string }) => {
    const ext = socket as typeof socket & { isAdminSocket?: boolean; username?: string };
    let allowed = isSocketDevMonitorAuthorized(ext);
    if (!allowed && payload?.token) {
      allowed = await authorizeDevToken(String(payload.token));
      if (allowed) ext.isAdminSocket = true;
    }
    if (!allowed) return;
    devMonitorSockets.add(socket.id);
    socket.emit('dev:players_list', { players: buildLivePlayersSnapshot(), ts: Date.now() });
  });

  socket.on('dev:players_unsubscribe', () => {
    devMonitorSockets.delete(socket.id);
  });

  socket.on('admin:offer_chat', (payload: { offerId?: string; text?: string }) => {
    const isAdm = (socket as typeof socket & { isAdminSocket?: boolean }).isAdminSocket;
    const uname = (socket as typeof socket & { username?: string }).username;
    const u = uname ? store.userByUsername(uname) : null;
    if (!isAdm && !canEnterAdminPanel(u)) return;

    const offerId = String(payload?.offerId || '');
    const offer = marketOffers.get(offerId);
    if (!offer) return;
    const clean = String(payload?.text || '').trim().slice(0, 180);
    if (!clean) return;

    const msg: OfferChatMessage = {
      id: crypto.randomBytes(6).toString('hex'),
      username: u?.username || (socket as typeof socket & { adminActorName?: string }).adminActorName || 'ADMIN',
      playerId: u?.playerId,
      rank: u?.rank || 'admin',
      text: clean,
      isAdmin: true,
      ts: Date.now(),
    };
    offer.chat.push(msg);
    if (offer.chat.length > 50) offer.chat.shift();
    emitOfferSync(offer);
  });

  // ===== OFFER-BASED MARKETPLACE =====
  socket.on('market:join', (payload?: { sectorId?: MarketplaceSectorId; token?: string }) => {
    let uname = (socket as typeof socket & { username?: string }).username;
    if (!uname && payload?.token) {
      const authU = store.userByToken(String(payload.token));
      if (authU) {
        uname = authU.username;
        (socket as typeof socket & { username?: string }).username = authU.username;
        socket.join('lobby');
        onlineUsers.set(socket.id, authU.username);
        io.to('lobby').emit('online', {
          count: onlineUsers.size,
          players: [...onlineUsers.values()],
        });
      }
    }
    if (!uname) return;
    const u = store.userByUsername(uname);
    if (!u) return;

    const sectorId = normalizeMarketSector(payload?.sectorId);
    if (store.isRoomLocked(sectorId) && !isStaffRank(u.rank)) {
      socket.emit('market:error', { message: `${MARKET_SECTOR_DISPLAY[sectorId]} is locked by an Administrator.` });
      socket.emit('room:locked_kick', { roomId: sectorId });
      return;
    }
    if (store.isUserBannedFromRoom(sectorId, u.username) && !isStaffRank(u.rank)) {
      socket.emit('market:error', { message: `You are banned from ${MARKET_SECTOR_DISPLAY[sectorId]}.` });
      socket.emit('room:locked_kick', { roomId: sectorId });
      return;
    }

    const prev = marketTraders.get(socket.id);
    if (prev && prev.sectorId !== sectorId) {
      removeTraderFromMarketplace(socket.id);
    }

    const pub = toPublicUser(u);
    socket.join(`market:${sectorId}`);
    marketTraders.set(socket.id, {
      socketId: socket.id,
      username: pub.username,
      playerId: pub.playerId,
      skin: pub.skin,
      equipped: pub.equipped,
      dog: pub.dog.equipped,
      rank: pub.rank,
      level: pub.level,
      hideInventory: pub.hideInventory,
      sectorId,
    });

    socket.emit('market:chat_history', isStaffRank(u.rank) ? (marketChatHistory.get(sectorId) || []) : []);
    broadcastMarketSector(sectorId);
    broadcastRoomCounts();
    emitActiveRoomGiveaway(socket, `market:${sectorId}`);
  });

  socket.on('market:admin_moderate', (payload: { targetUsername?: string; action?: 'mute' | 'kick' }) => {
    const uname = (socket as typeof socket & { username?: string }).username;
    const isAdminSock = (socket as typeof socket & { isAdminSocket?: boolean }).isAdminSocket;
    const adminUser = uname ? store.userByUsername(uname) : null;
    if (!isAdminSock && !isStaffRank(adminUser?.rank) && !hasAnyCommandPermission(adminUser)) return;

    const action = payload?.action;
    if (action !== 'mute' && action !== 'kick') return;
    if (!isAdminSock && adminUser && !hasStaffPermission(adminUser, action)) {
      socket.emit('market:error', { message: `You lack the "${action}" permission.` });
      return;
    }

    const targetRaw = String(payload?.targetUsername || '').trim();
    if (!targetRaw) return;
    const targetUser = store.resolvePlayer(targetRaw);
    if (targetUser && !isAdminSock && !isSuperStaffRank(adminUser?.rank) && getRankPower(adminUser?.rank) <= getRankPower(targetUser.rank)) {
      socket.emit('market:error', { message: 'Insufficient rank to moderate a user of equal or higher rank.' });
      return;
    }
    const targetName = targetUser?.username || targetRaw;

    if (action === 'mute') {
      const res = store.toggleMute(targetName);
      if ('user' in res && res.user) {
        pushUpdatedUserToSockets(targetName, res.user);
        socket.emit('market:error', {
          message: `${targetName} is now ${res.muted ? 'MUTED' : 'UNMUTED'}.`,
        });
      }
    } else if (action === 'kick') {
      for (const sid of findSocketsByUsername(targetName)) {
        io.to(sid).emit('market:error', { message: 'Removed from Marketplace by Staff.' });
        io.to(sid).emit('room:locked_kick', { roomId: 'marketplace' });
        removeTraderFromMarketplace(sid);
      }
    }
  });

  socket.on('market:leave', () => {
    removeTraderFromMarketplace(socket.id);
  });

  socket.on('market:chat', (payload: { text?: string }) => {
    const trader = marketTraders.get(socket.id);
    if (!trader) return;
    const u = store.userByUsername(trader.username);
    if (!u) return;
    const raw = String(payload?.text || '').trim().slice(0, 220);
    if (!raw) return;

    if (raw.startsWith('/')) {
      const cmdRes = executeSlashCommand(
        raw,
        {
          actor: { username: u.username, rank: u.rank, adminPermissions: u.adminPermissions },
          source: 'market',
          marketSectorId: trader.sectorId,
        },
        serverCommandActions,
      );
      if (cmdRes.handled) {
        if (cmdRes.feedback) {
          socket.emit('market:chat', {
            id: crypto.randomBytes(6).toString('hex'),
            username: 'SYSTEM',
            text: cmdRes.feedback,
            isSystem: true,
            ts: Date.now(),
          } satisfies MarketplaceChatMessage);
        }
        return;
      }
    }

    const spamCheck = checkSpamAndMute(socket, trader.username);
    if (spamCheck.blocked) {
      socket.emit('market:chat', {
        id: crypto.randomBytes(6).toString('hex'),
        username: 'SYSTEM',
        text: spamCheck.reason || 'Chat blocked.',
        isSystem: true,
        ts: Date.now(),
      } satisfies MarketplaceChatMessage);
      return;
    }

    const msg: MarketplaceChatMessage = {
      id: crypto.randomBytes(6).toString('hex'),
      username: trader.username,
      playerId: u.playerId,
      rank: u.rank,
      text: raw.slice(0, 160),
      isAdmin: isStaffRank(u.rank),
      ts: Date.now(),
    };
    const arr = marketChatHistory.get(trader.sectorId) || [];
    arr.push(msg);
    if (arr.length > 60) arr.shift();
    marketChatHistory.set(trader.sectorId, arr);
    store.recordChatLog({
      room: `market:${trader.sectorId}`,
      username: msg.username,
      rank: msg.rank,
      text: msg.text,
      isAdmin: msg.isAdmin,
    });
    io.to(`market:${trader.sectorId}`).emit('market:chat', msg);
    botsEngine.onMarketSectorChat(trader.sectorId, trader.username, msg.text);
  });

  socket.on(
    'market:post_offer',
    (payload: {
      category?: OfferCategory;
      note?: string;
      item?: TradeItemRef;
      items?: TradeItemRef[];
      gold?: number;
      blue?: number;
    }) => {
      const trader = marketTraders.get(socket.id);
      if (!trader) return;
      const u = store.userByUsername(trader.username);
      if (!u) return;
      const hasActive = [...marketOffers.values()].some(
        o => o.makerSocketId === socket.id || o.makerUsername.toLowerCase() === trader.username.toLowerCase(),
      );
      if (hasActive) {
        socket.emit('market:error', { message: 'You already have an active offer. Close it before posting another.' });
        return;
      }
      const rawItems = Array.isArray(payload?.items) && payload.items.length > 0
        ? payload.items
        : payload?.item
          ? [payload.item]
          : [];
      if (rawItems.length === 0 || !rawItems[0].id || !rawItems[0].kind) {
        socket.emit('market:error', { message: 'Select an owned item to offer.' });
        return;
      }
      const check = store.validateUserItemForOffer(trader.username, rawItems, payload.gold || 0, payload.blue || 0);
      if ('error' in check) {
        socket.emit('market:error', { message: check.error });
        return;
      }

      const category: OfferCategory = VALID_OFFER_CATEGORIES.includes(payload.category as OfferCategory)
        ? (payload.category as OfferCategory)
        : 'normal';

      const offerId = `off_${crypto.randomBytes(5).toString('hex')}`;
      const qtyLabel = rawItems.length > 1 ? ` ×${rawItems.length}` : '';
      const offer: ServerMarketOffer = {
        offerId,
        sectorId: trader.sectorId,
        category,
        note: String(payload.note || '').trim().slice(0, 72),
        makerSocketId: socket.id,
        makerUsername: trader.username,
        makerSkin: u.skin,
        makerRank: u.rank,
        makerItem: rawItems[0],
        makerItems: rawItems,
        makerGold: check.gold,
        makerBlue: check.blue,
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
            text: `${trader.username} posted "${rawItems[0].name}${qtyLabel}" for trade.`,
            isSystem: true,
            ts: Date.now(),
          },
        ],
        createdAt: Date.now(),
      };
      marketOffers.set(offerId, offer);
      broadcastMarketSector(trader.sectorId);
      socket.emit('market:offer_created', toPublicOffer(offer));
      botsEngine.onMarketOfferCreated(offerId);
    },
  );

  socket.on('market:cancel_offer', (payload: { offerId?: string }) => {
    const offerId = String(payload?.offerId || '');
    const offer = marketOffers.get(offerId);
    if (!offer || offer.makerSocketId !== socket.id) return;
    if (offer.buyerSocketId) {
      io.to(offer.buyerSocketId).emit('market:offer_kicked', {
        offerId,
        reason: `${offer.makerUsername} cancelled the offer.`,
      });
    }
    io.to(`spectate:${offerId}`).emit('market:offer_kicked', {
      offerId,
      reason: 'Offer was cancelled by maker.',
    });
    marketOffers.delete(offerId);
    broadcastMarketSector(offer.sectorId);
  });

  socket.on('market:enter_offer', (payload: { offerId?: string }) => {
    const trader = marketTraders.get(socket.id);
    if (!trader) return;
    const u = store.userByUsername(trader.username);
    if (!u) return;
    const offerId = String(payload?.offerId || '');
    const offer = marketOffers.get(offerId);
    if (!offer) {
      socket.emit('market:error', { message: 'This offer is no longer available.' });
      return;
    }
    if (offer.makerSocketId === socket.id) {
      socket.emit('market:offer_sync', toPublicOffer(offer));
      return;
    }
    if (offer.buyerSocketId && offer.buyerSocketId !== socket.id) {
      socket.emit('market:error', { message: `${offer.buyerUsername} is currently negotiating this offer.` });
      return;
    }

    offer.buyerSocketId = socket.id;
    offer.buyerUsername = trader.username;
    offer.buyerSkin = u.skin;
    offer.buyerItems = [];
    offer.buyerGold = 0;
    offer.buyerBlue = 0;
    offer.buyerLocked = false;
    offer.chat.push({
      id: crypto.randomBytes(5).toString('hex'),
      username: 'SYSTEM',
      text: `🤝 ${trader.username} entered the offer.`,
      isSystem: true,
      ts: Date.now(),
    });
    if (offer.chat.length > 50) offer.chat.shift();

    emitOfferSync(offer);
    broadcastMarketSector(offer.sectorId);
    botsEngine.onMarketOfferUpdated(offerId);
  });

  socket.on('market:leave_offer', (payload: { offerId?: string }) => {
    const offerId = String(payload?.offerId || '');
    const offer = marketOffers.get(offerId);
    if (!offer || offer.buyerSocketId !== socket.id) return;
    const leftName = offer.buyerUsername || 'Buyer';

    offer.buyerSocketId = null;
    offer.buyerUsername = null;
    offer.buyerSkin = null;
    offer.buyerItems = [];
    offer.buyerGold = 0;
    offer.buyerBlue = 0;
    offer.buyerLocked = false;
    offer.chat.push({
      id: crypto.randomBytes(5).toString('hex'),
      username: 'SYSTEM',
      text: `🚪 ${leftName} left the offer.`,
      isSystem: true,
      ts: Date.now(),
    });
    if (offer.chat.length > 50) offer.chat.shift();

    socket.emit('market:offer_kicked', { offerId, reason: 'You left the offer.' });
    emitOfferSync(offer);
    broadcastMarketSector(offer.sectorId);
  });

  socket.on('market:kick_buyer', (payload: { offerId?: string }) => {
    const offerId = String(payload?.offerId || '');
    const offer = marketOffers.get(offerId);
    if (!offer || offer.makerSocketId !== socket.id || !offer.buyerSocketId) return;
    const kickedSid = offer.buyerSocketId;
    const kickedName = offer.buyerUsername || 'Buyer';

    offer.buyerSocketId = null;
    offer.buyerUsername = null;
    offer.buyerSkin = null;
    offer.buyerItems = [];
    offer.buyerGold = 0;
    offer.buyerBlue = 0;
    offer.buyerLocked = false;
    offer.chat.push({
      id: crypto.randomBytes(5).toString('hex'),
      username: 'SYSTEM',
      text: `⛔ ${kickedName} was kicked from the offer by ${offer.makerUsername}.`,
      isSystem: true,
      ts: Date.now(),
    });
    if (offer.chat.length > 50) offer.chat.shift();

    io.to(kickedSid).emit('market:offer_kicked', {
      offerId,
      reason: `You were kicked from ${offer.makerUsername}'s offer.`,
    });
    emitOfferSync(offer);
    broadcastMarketSector(offer.sectorId);
  });

  socket.on(
    'market:propose',
    (payload: { offerId?: string; items?: TradeItemRef[]; gold?: number; blue?: number }) => {
      const offerId = String(payload?.offerId || '');
      const offer = marketOffers.get(offerId);
      if (!offer || offer.buyerSocketId !== socket.id || !offer.buyerUsername) return;
      if (offer.buyerLocked) {
        socket.emit('market:error', { message: 'Wait for the offer maker to UNLOCK before editing.' });
        return;
      }
      const check = store.validateEscrowStake(
        offer.buyerUsername,
        payload.items || [],
        payload.gold || 0,
        payload.blue || 0,
      );
      if ('error' in check) {
        socket.emit('market:error', { message: check.error });
        return;
      }
      offer.buyerItems = check.items;
      offer.buyerGold = check.gold;
      offer.buyerBlue = check.blue;
      emitOfferSync(offer);
      botsEngine.onMarketOfferUpdated(offerId);
    },
  );

  socket.on('market:lock', (payload: { offerId?: string }) => {
    const offerId = String(payload?.offerId || '');
    const offer = marketOffers.get(offerId);
    if (!offer || offer.buyerSocketId !== socket.id || !offer.buyerUsername) return;
    if (offer.buyerItems.length === 0 && offer.buyerGold === 0 && offer.buyerBlue === 0) {
      socket.emit('market:error', { message: 'Add at least 1 item or coin before locking!' });
      return;
    }
    offer.buyerLocked = true;
    offer.chat.push({
      id: crypto.randomBytes(5).toString('hex'),
      username: 'SYSTEM',
      text: `🔒 ${offer.buyerUsername} LOCKED their proposal! Maker can now ACCEPT, UNLOCK, or KICK.`,
      isSystem: true,
      ts: Date.now(),
    });
    if (offer.chat.length > 50) offer.chat.shift();
    emitOfferSync(offer);
    broadcastMarketSector(offer.sectorId);
    botsEngine.onMarketOfferUpdated(offerId);
  });

  socket.on('market:unlock', (payload: { offerId?: string }) => {
    const offerId = String(payload?.offerId || '');
    const offer = marketOffers.get(offerId);
    if (!offer || offer.makerSocketId !== socket.id || !offer.buyerUsername) return;
    offer.buyerLocked = false;
    offer.chat.push({
      id: crypto.randomBytes(5).toString('hex'),
      username: 'SYSTEM',
      text: `🔓 ${offer.makerUsername} unlocked ${offer.buyerUsername}'s proposal for changes.`,
      isSystem: true,
      ts: Date.now(),
    });
    if (offer.chat.length > 50) offer.chat.shift();
    emitOfferSync(offer);
    broadcastMarketSector(offer.sectorId);
  });

  socket.on('market:accept', (payload: { offerId?: string }) => {
    const offerId = String(payload?.offerId || '');
    const offer = marketOffers.get(offerId);
    if (!offer || offer.makerSocketId !== socket.id) return;
    if (!offer.buyerSocketId || !offer.buyerUsername || !offer.buyerLocked) {
      socket.emit('market:error', { message: 'The buyer must LOCK their proposal first!' });
      return;
    }

    const makerList = offer.makerItems && offer.makerItems.length > 0 ? offer.makerItems : [offer.makerItem];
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

    if ('error' in result) {
      socket.emit('market:error', { message: result.error });
      return;
    }

    marketOffers.delete(offerId);
    pushUpdatedUserToSockets(result.userA.username, result.userA);
    pushUpdatedUserToSockets(result.userB.username, result.userB);
    syncUserIntoLiveWorld(result.userA.username);
    syncUserIntoLiveWorld(result.userB.username);

    io.to(offer.makerSocketId).emit('market:offer_completed', {
      offerId,
      withUsername: result.userB.username,
      itemName: offer.makerItem.name,
    });
    io.to(offer.buyerSocketId).emit('market:offer_completed', {
      offerId,
      withUsername: result.userA.username,
      itemName: offer.makerItem.name,
    });
    io.to(`spectate:${offerId}`).emit('market:offer_completed', {
      offerId,
      withUsername: `${result.userA.username} ↔ ${result.userB.username}`,
      itemName: offer.makerItem.name,
    });
    broadcastMarketSector(offer.sectorId);
    botsEngine.onMarketOfferCompleted(offerId, result.userB.username);
    emitTradeReputationPrompts(result.userA, result.userB, result.promptReputation);
  });

  socket.on('market:offer_chat', (payload: { offerId?: string; text?: string }) => {
    const offerId = String(payload?.offerId || '');
    const offer = marketOffers.get(offerId);
    if (!offer) return;
    const uname = (socket as typeof socket & { username?: string }).username;
    const isAdminSock = (socket as typeof socket & { isAdminSocket?: boolean }).isAdminSocket;
    const u = uname ? store.userByUsername(uname) : null;

    const isMaker = offer.makerSocketId === socket.id;
    const isBuyer = offer.buyerSocketId === socket.id;
    const isAdm = isAdminSock || isStaffRank(u?.rank);
    if (!isMaker && !isBuyer && !isAdm) return;

    const senderName = isAdminSock && !uname ? 'ADMIN' : uname || 'Trader';
    if (!isAdm) {
      const spam = checkSpamAndMute(socket, senderName);
      if (spam.blocked) {
        socket.emit('market:error', { message: spam.reason || 'Chat blocked.' });
        return;
      }
    }

    const clean = String(payload?.text || '').trim().slice(0, 180);
    if (!clean) return;

    const msg: OfferChatMessage = {
      id: crypto.randomBytes(5).toString('hex'),
      username: senderName,
      playerId: u?.playerId,
      rank: u?.rank || (isAdminSock ? 'admin' : 'player'),
      text: clean,
      isAdmin: isAdm,
      ts: Date.now(),
    };
    offer.chat.push(msg);
    if (offer.chat.length > 50) offer.chat.shift();
    emitOfferSync(offer);
    botsEngine.onMarketOfferChat(offerId, senderName, clean);
  });

  // ===== OPEN WORLD TRADING ROOMS =====
  socket.on('world:join', (payload?: { roomId?: OpenWorldRoomId }) => {
    const uname = (socket as typeof socket & { username?: string }).username;
    if (!uname) return;
    const u = store.userByUsername(uname);
    if (!u) return;

    const prev = worldPlayers.get(socket.id);
    if (prev) {
      socket.leave(`world:${prev.roomId}`);
      removeSocketFromCoinFlip(socket.id, prev.roomId);
      releaseAtmLockForSocket(socket.id);
      refundBallRacePlayerIfLobby(prev.roomId, prev.username);
      worldPlayers.delete(socket.id);
      broadcastWorldState(prev.roomId);
    }

    const roomId = normalizeWorldRoom(payload?.roomId);
    if (!isStaffRank(u.rank)) {
      if (store.isRoomLocked(roomId)) {
        socket.emit('world:error', { message: `${WORLD_ROOM_DISPLAY[roomId]} is currently locked by an administrator.` });
        socket.emit('room:locked_kick', { roomId });
        return;
      }
      if (store.isUserBannedFromRoom(roomId, u.username)) {
        socket.emit('world:error', { message: `You are banned from entering ${WORLD_ROOM_DISPLAY[roomId]}.` });
        socket.emit('room:locked_kick', { roomId });
        return;
      }
    }
    const pub = toPublicUser(u);
    socket.join(`world:${roomId}`);

    const spawnX = roomId.startsWith('casino') ? CASINO_STATIONS.spawn.x : MARKET_STATIONS.spawn.x;
    const spawnY = roomId.startsWith('casino') ? CASINO_STATIONS.spawn.y : MARKET_STATIONS.spawn.y;
    const jitterX = Number((spawnX + (Math.random() - 0.5) * 2.0).toFixed(2));
    const jitterY = Number((spawnY + (Math.random() - 0.5) * 1.8).toFixed(2));

    worldPlayers.set(socket.id, {
      id: socket.id,
      username: pub.username,
      playerId: pub.playerId,
      rank: pub.rank,
      trustPoints: pub.trustPoints,
      scamPoints: pub.scamPoints,
      avatarFrame: pub.avatarFrame || 'classic',
      roomId,
      x: jitterX,
      y: jitterY,
      targetX: jitterX,
      targetY: jitterY,
      skin: pub.skin,
      equipped: pub.equipped,
      dog: pub.dog.equipped,
      dogName: pub.dog.name,
      showingItem: null,
      sittingAt: null,
      emote: null,
      chatBubble: null,
      drunkLevel: pub.drunkLevel || 0,
      drunkUpdatedAt: pub.drunkUpdatedAt || 0,
      drinkKind: null,
      drinkingUntil: null,
    });
    broadcastWorldState(roomId);
    broadcastRoomCounts();
    socket.emit('world:config', getWorldConfigPayload());
    socket.emit('atm:status', getAtmStatusPayload(roomId));
    socket.emit('world:minirace_sync', getOrIdleBallRace(roomId));
    if (roomId === 'casino-a' || roomId === 'casino-b') {
      const cf = casinoCoinFlipRooms.get(roomId);
      if (cf) {
        socket.emit('coinflip:sync', { tables: cf.tables, history: cf.history });
      }
    }
    if (isStaffRank(u.rank)) {
      const hist = worldChatHistory.get(roomId) || [];
      if (hist.length > 0) {
        socket.emit('world:chat_history', hist);
      }
    }
    emitActiveRoomGiveaway(socket, `world:${roomId}`);
  });

  socket.on('atm:acquire', () => {
    const wp = worldPlayers.get(socket.id);
    if (!wp) return;
    const u = store.userByUsername(wp.username);
    if (!isStaffRank(u?.rank) && store.isWorldStationLocked('bank')) {
      socket.emit('world:error', { message: 'The Bank ATM Vault is temporarily locked by an Administrator.' });
      return;
    }
    if (wp.sittingAt) {
      socket.emit('world:error', { message: 'Stand up from your seat or table before using the ATM!' });
      return;
    }
    const cur = getAtmStatusPayload(wp.roomId);
    const lock = roomAtmLocks.get(wp.roomId);
    if (cur.busy && lock && lock.socketId !== socket.id) {
      socket.emit('atm:acquired', { ok: false, occupiedBy: lock.username });
      return;
    }
    const now = Date.now();
    roomAtmLocks.set(wp.roomId, {
      socketId: socket.id,
      username: wp.username,
      state: 'pin',
      updatedAt: now,
      pulseTs: now,
    });
    socket.emit('atm:acquired', { ok: true });
    io.to(`world:${wp.roomId}`).emit('atm:status', getAtmStatusPayload(wp.roomId));
  });

  socket.on('atm:pulse', (payload?: { state?: 'pin' | 'active' }) => {
    const wp = worldPlayers.get(socket.id);
    if (!wp) return;
    const lock = roomAtmLocks.get(wp.roomId);
    if (!lock || lock.socketId !== socket.id) return;
    const now = Date.now();
    lock.updatedAt = now;
    lock.pulseTs = now;
    if (payload?.state === 'pin' || payload?.state === 'active') {
      lock.state = payload.state;
    }
    roomAtmLocks.set(wp.roomId, lock);
    io.to(`world:${wp.roomId}`).emit('atm:status', getAtmStatusPayload(wp.roomId));
  });

  socket.on('atm:release', () => {
    releaseAtmLockForSocket(socket.id);
  });

  socket.on('world:leave', () => {
    const wp = worldPlayers.get(socket.id);
    if (!wp) return;
    socket.leave(`world:${wp.roomId}`);
    removeSocketFromCoinFlip(socket.id, wp.roomId);
    releaseAtmLockForSocket(socket.id);
    refundBallRacePlayerIfLobby(wp.roomId, wp.username);
    worldPlayers.delete(socket.id);
    cancelTradesForSocket(socket.id, 'Player left the room.');
    broadcastWorldState(wp.roomId);
    broadcastRoomCounts();
  });

  socket.on('world:move', (pos: { x: number; y: number; targetX?: number; targetY?: number; height?: number; flying?: boolean }) => {
    const wp = worldPlayers.get(socket.id);
    if (!wp) return;
    const dims = getRoomDimensionsForId(wp.roomId);
    const maxCols = dims.cols - 0.4;
    const maxRows = dims.rows - 0.4;
    wp.x = Math.max(0.4, Math.min(maxCols, Number(pos?.x) || wp.x));
    wp.y = Math.max(0.4, Math.min(maxRows, Number(pos?.y) || wp.y));
    wp.targetX = Math.max(0.4, Math.min(maxCols, Number(pos?.targetX ?? wp.x)));
    wp.targetY = Math.max(0.4, Math.min(maxRows, Number(pos?.targetY ?? wp.y)));
    const u = store.userByUsername(wp.username);
    if (isStaffRank(u?.rank)) {
      wp.flying = Boolean(pos?.flying);
      wp.height = wp.flying ? Math.max(0, Math.min(18, Number(pos?.height) || 0)) : 0;
    } else {
      wp.flying = false;
      wp.height = 0;
    }
    wp.sittingAt = null;
    removeSocketFromCoinFlip(socket.id, wp.roomId);
    socket.to(`world:${wp.roomId}`).emit('world:player_moved', {
      id: wp.id,
      x: wp.x,
      y: wp.y,
      targetX: wp.targetX,
      targetY: wp.targetY,
      sittingAt: null,
      flying: wp.flying,
      height: wp.height,
    });
  });

  socket.on('world:sit', (seat: { seatId: string | null; x: number; y: number }) => {
    const wp = worldPlayers.get(socket.id);
    if (!wp) return;
    const requestedSeatId = seat?.seatId ? String(seat.seatId).trim() : null;
    if (requestedSeatId) {
      if (requestedSeatId.startsWith('bar') || requestedSeatId.startsWith('cbar')) {
        const u = store.userByUsername(wp.username);
        if (!isStaffRank(u?.rank) && store.isWorldStationLocked('bar')) {
          socket.emit('world:error', { message: 'The Happy Hour Bar is currently locked by an Administrator.' });
          return;
        }
      }
      for (const [otherSid, other] of worldPlayers.entries()) {
        if (otherSid !== socket.id && other.roomId === wp.roomId && other.sittingAt === requestedSeatId) {
          socket.emit('world:error', { message: `That seat is already occupied by ${other.username}!` });
          return;
        }
      }
      removeSocketFromCoinFlip(socket.id, wp.roomId);
    }
    const dims = getRoomDimensionsForId(wp.roomId);
    const maxCols = dims.cols - 0.4;
    const maxRows = dims.rows - 0.4;
    wp.sittingAt = requestedSeatId;
    if (requestedSeatId) {
      wp.x = Math.max(0.4, Math.min(maxCols, Number(seat.x) || wp.x));
      wp.y = Math.max(0.4, Math.min(maxRows, Number(seat.y) || wp.y));
      wp.targetX = wp.x;
      wp.targetY = wp.y;
    }
    broadcastWorldState(wp.roomId);
  });

  socket.on('world:show_item', (item: TradeItemRef | null) => {
    const wp = worldPlayers.get(socket.id);
    if (!wp) return;
    wp.showingItem = item && item.id ? item : null;
    broadcastWorldState(wp.roomId);
  });

  socket.on('world:emote', (emoji: string) => {
    const wp = worldPlayers.get(socket.id);
    if (!wp) return;
    wp.emote = String(emoji || '').slice(0, 6);
    io.to(`world:${wp.roomId}`).emit('world:player_emote', { id: wp.id, emote: wp.emote });
  });

  socket.on('world:chat', (msg: { text: string; channel?: 'public' | 'table'; tableId?: string }) => {
    const wp = worldPlayers.get(socket.id);
    if (!wp) return;
    const u = store.userByUsername(wp.username);
    if (!u) return;
    const raw = String(msg?.text || '').trim().slice(0, 220);
    if (!raw) return;

    if (raw.startsWith('/')) {
      const cmdRes = executeSlashCommand(
        raw,
        {
          actor: { username: u.username, rank: u.rank, adminPermissions: u.adminPermissions },
          source: 'world',
          worldRoomId: wp.roomId,
        },
        serverCommandActions,
      );
      if (cmdRes.handled) {
        if (cmdRes.feedback) {
          socket.emit('world:chat', {
            id: crypto.randomBytes(6).toString('hex'),
            username: 'SYSTEM',
            text: cmdRes.feedback,
            channel: 'system',
            ts: Date.now(),
          } satisfies WorldChatMessage);
        }
        return;
      }
    }

    const spamCheck = checkSpamAndMute(socket, wp.username);
    if (spamCheck.blocked) {
      socket.emit('world:chat', {
        id: crypto.randomBytes(6).toString('hex'),
        username: 'SYSTEM',
        text: spamCheck.reason || 'You are muted.',
        channel: 'system',
        ts: Date.now(),
      } satisfies WorldChatMessage);
      return;
    }

    const chatPayload: WorldChatMessage = {
      id: crypto.randomBytes(6).toString('hex'),
      username: wp.username,
      playerId: u.playerId,
      rank: u.rank,
      text: raw.slice(0, 140),
      channel: msg?.channel === 'table' ? 'table' : 'public',
      tableId: msg?.tableId,
      ts: Date.now(),
    };
    const wArr = worldChatHistory.get(wp.roomId) || [];
    wArr.push(chatPayload);
    if (wArr.length > 60) wArr.shift();
    worldChatHistory.set(wp.roomId, wArr);
    store.recordChatLog({
      room: `world:${wp.roomId}`,
      username: chatPayload.username,
      rank: chatPayload.rank,
      text: chatPayload.text,
      isAdmin: isStaffRank(u.rank),
    });
    io.to(`world:${wp.roomId}`).emit('world:chat', chatPayload);
  });

  // ===== CASINO 2-PLAYER COINFLIP TABLES =====
  socket.on('coinflip:sit', (payload: { tableId: string; side: 'heads' | 'tails'; x: number; y: number }) => {
    const wp = worldPlayers.get(socket.id);
    if (!wp || (!wp.roomId.startsWith('casino'))) return;
    const u = store.userByUsername(wp.username);
    if (!isStaffRank(u?.rank) && store.isWorldStationLocked('coinflip')) {
      socket.emit('coinflip:error', { message: 'Casino CoinFlip Tables are locked by an Administrator.' });
      return;
    }
    const cf = casinoCoinFlipRooms.get(wp.roomId);
    if (!cf) return;
    const table = cf.tables.find(t => t.tableId === payload?.tableId);
    if (!table || table.flipping) return;

    const sideKey = payload.side === 'tails' ? 'tails' : 'heads';
    if (table[sideKey].socketId && table[sideKey].socketId !== socket.id) {
      socket.emit('coinflip:error', { message: 'That stool is already occupied!' });
      return;
    }

    removeSocketFromCoinFlip(socket.id, wp.roomId);

    table[sideKey] = {
      socketId: socket.id,
      username: wp.username,
      items: [],
      gold: 0,
      blue: 0,
      accepted: false,
    };
    wp.sittingAt = `${table.tableId}:${sideKey}`;
    wp.x = Number(payload.x) || wp.x;
    wp.y = Number(payload.y) || wp.y;
    wp.targetX = wp.x;
    wp.targetY = wp.y;
    broadcastWorldState(wp.roomId);
    broadcastCoinFlipRoom(wp.roomId);
  });

  socket.on('coinflip:spectate', (payload: { tableId?: string }) => {
    const wp = worldPlayers.get(socket.id);
    if (!wp || !wp.roomId.startsWith('casino')) return;
    const u = store.userByUsername(wp.username);
    if (!u || !isStaffRank(u.rank)) {
      socket.emit('coinflip:error', { message: 'Only staff members can spectate CoinFlip tables.' });
      return;
    }
    const cf = casinoCoinFlipRooms.get(wp.roomId);
    const table = cf?.tables.find(t => t.tableId === payload?.tableId);
    if (!table) {
      socket.emit('coinflip:error', { message: 'Table not found.' });
      return;
    }
    socket.emit('coinflip:spectating', { tableId: table.tableId });
  });

  socket.on('coinflip:leave', () => {
    const wp = worldPlayers.get(socket.id);
    if (!wp) return;
    wp.sittingAt = null;
    removeSocketFromCoinFlip(socket.id, wp.roomId);
    broadcastWorldState(wp.roomId);
  });

  socket.on(
    'coinflip:update',
    (payload: { tableId: string; items: TradeItemRef[]; gold: number; blue: number }) => {
      const wp = worldPlayers.get(socket.id);
      if (!wp) return;
      const cf = casinoCoinFlipRooms.get(wp.roomId);
      if (!cf) return;
      const table = cf.tables.find(t => t.tableId === payload?.tableId);
      if (!table || table.flipping) return;

      const side =
        table.heads.socketId === socket.id
          ? table.heads
          : table.tails.socketId === socket.id
            ? table.tails
            : null;
      if (!side || !side.username) return;

      const check = store.validateEscrowStake(side.username, payload.items, payload.gold, payload.blue);
      if ('error' in check) {
        socket.emit('coinflip:error', { message: check.error });
        return;
      }

      side.items = check.items;
      side.gold = check.gold;
      side.blue = check.blue;
      table.heads.accepted = false;
      table.tails.accepted = false;
      broadcastCoinFlipRoom(wp.roomId);
    },
  );

  socket.on('coinflip:accept', (payload: { tableId: string }) => {
    const wp = worldPlayers.get(socket.id);
    if (!wp) return;
    const cf = casinoCoinFlipRooms.get(wp.roomId);
    if (!cf) return;
    const table = cf.tables.find(t => t.tableId === payload?.tableId);
    if (!table || table.flipping) return;
    if (!table.heads.username || !table.tails.username) {
      socket.emit('coinflip:error', { message: 'Wait for another player to sit on the other stool!' });
      return;
    }

    const totalPot =
      table.heads.gold +
      table.tails.gold +
      table.heads.blue +
      table.tails.blue +
      table.heads.items.length +
      table.tails.items.length;
    if (totalPot <= 0) {
      socket.emit('coinflip:error', { message: 'Add at least 1 Coin or Item to the table first!' });
      return;
    }

    if (table.heads.socketId === socket.id) table.heads.accepted = true;
    else if (table.tails.socketId === socket.id) table.tails.accepted = true;
    else return;

    if (table.heads.accepted && table.tails.accepted) {
      table.flipping = true;
      const roomId = wp.roomId;
      broadcastCoinFlipRoom(roomId);

      setTimeout(() => {
        const currentCf = casinoCoinFlipRooms.get(roomId);
        const curTable = currentCf?.tables.find(t => t.tableId === table.tableId);
        if (!curTable) return;

        curTable.flipping = false;
        if (!curTable.heads.username || !curTable.tails.username) {
          curTable.heads.accepted = false;
          curTable.tails.accepted = false;
          broadcastCoinFlipRoom(roomId);
          return;
        }

        const flipSide: 'heads' | 'tails' = Math.random() < 0.5 ? 'heads' : 'tails';
        const winnerUsername = flipSide === 'heads' ? curTable.heads.username : curTable.tails.username;
        const result = store.resolveEscrowWinner(
          winnerUsername,
          [
            {
              username: curTable.heads.username,
              items: curTable.heads.items,
              gold: curTable.heads.gold,
              blue: curTable.heads.blue,
            },
            {
              username: curTable.tails.username,
              items: curTable.tails.items,
              gold: curTable.tails.gold,
              blue: curTable.tails.blue,
            },
          ],
          'coinflip',
          WORLD_ROOM_DISPLAY[roomId] || roomId,
        );

        if ('error' in result) {
          if (curTable.heads.socketId) io.to(curTable.heads.socketId).emit('coinflip:error', { message: result.error });
          if (curTable.tails.socketId) io.to(curTable.tails.socketId).emit('coinflip:error', { message: result.error });
        } else {
          for (const [uname, pubUser] of Object.entries(result.updatedUsers)) {
            pushUpdatedUserToSockets(uname, pubUser);
            syncUserIntoLiveWorld(uname);
          }
          curTable.lastResult = flipSide;
          curTable.lastWinner = winnerUsername;
          currentCf!.history.unshift(flipSide === 'heads' ? 'H' : 'T');
          if (currentCf!.history.length > 20) currentCf!.history.length = 20;

          const eventPayload = {
            tableId: curTable.tableId,
            result: flipSide,
            winnerUsername,
            potGold: curTable.heads.gold + curTable.tails.gold,
            potBlue: curTable.heads.blue + curTable.tails.blue,
            potItemsCount: curTable.heads.items.length + curTable.tails.items.length,
          };
          io.to(`world:${roomId}`).emit('coinflip:result', eventPayload);
        }

        // Clear table stakes while keeping players seated for another round
        curTable.heads = { ...createEmptySide(), socketId: curTable.heads.socketId, username: curTable.heads.username };
        curTable.tails = { ...createEmptySide(), socketId: curTable.tails.socketId, username: curTable.tails.username };
        broadcastCoinFlipRoom(roomId);
      }, 2200);
    } else {
      broadcastCoinFlipRoom(wp.roomId);
    }
  });

  // ===== REAL-TIME PLAYER-TO-PLAYER TRADING =====
  socket.on('trade:request', (payload: { targetSocketId: string }) => {
    const requester = worldPlayers.get(socket.id);
    const target = worldPlayers.get(payload?.targetSocketId);
    if (!requester || !target || requester.id === target.id || requester.roomId !== target.roomId) return;

    if (getTradeForSocket(socket.id)) {
      socket.emit('trade:error', { message: 'Finish your current trade first.' });
      return;
    }
    if (getTradeForSocket(target.id)) {
      socket.emit('trade:error', { message: `${target.username} is currently busy in another trade.` });
      return;
    }

    const tradeId = crypto.randomBytes(8).toString('hex');
    pendingTradeInvites.set(tradeId, {
      tradeId,
      fromSocketId: requester.id,
      fromUsername: requester.username,
      toSocketId: target.id,
      toUsername: target.username,
      createdAt: Date.now(),
    });

    io.to(target.id).emit('trade:incoming', {
      tradeId,
      fromUsername: requester.username,
      fromSkin: requester.skin,
    });
    socket.emit('trade:sent', { tradeId, toUsername: target.username });
  });

  socket.on('trade:invite_friend', (payload: { targetUsername: string }) => {
    const fromUname = (socket as typeof socket & { username?: string }).username;
    if (!fromUname) return;
    const fromUser = store.userByUsername(fromUname);
    if (!fromUser) return;
    const targetName = String(payload?.targetUsername || '').trim();
    const targetSockets = findSocketsByUsername(targetName);
    if (targetSockets.length === 0) {
      socket.emit('trade:error', { message: `${targetName || 'Friend'} is currently offline.` });
      return;
    }
    const targetSid = targetSockets[0];
    if (targetSid === socket.id) return;
    if (getTradeForSocket(socket.id)) {
      socket.emit('trade:error', { message: 'Finish your current trade first.' });
      return;
    }
    if (getTradeForSocket(targetSid)) {
      socket.emit('trade:error', { message: `${targetName} is currently busy in another trade.` });
      return;
    }

    const tradeId = crypto.randomBytes(8).toString('hex');
    pendingTradeInvites.set(tradeId, {
      tradeId,
      fromSocketId: socket.id,
      fromUsername: fromUser.username,
      toSocketId: targetSid,
      toUsername: onlineUsers.get(targetSid) || targetName,
      createdAt: Date.now(),
    });
    io.to(targetSid).emit('trade:incoming', {
      tradeId,
      fromUsername: fromUser.username,
      fromSkin: fromUser.skin,
    });
    socket.emit('trade:sent', { tradeId, toUsername: targetName });
  });

  socket.on('trade:respond', (payload: { tradeId: string; accept: boolean }) => {
    const invite = pendingTradeInvites.get(payload?.tradeId);
    if (!invite || invite.toSocketId !== socket.id) return;
    pendingTradeInvites.delete(invite.tradeId);

    if (!payload.accept) {
      io.to(invite.fromSocketId).emit('trade:closed', { reason: `${invite.toUsername} declined the trade.` });
      return;
    }

    if (getTradeForSocket(invite.fromSocketId) || getTradeForSocket(invite.toSocketId)) {
      io.to(invite.fromSocketId).emit('trade:closed', { reason: 'One of the players is already in a trade.' });
      io.to(invite.toSocketId).emit('trade:closed', { reason: 'One of the players is already in a trade.' });
      return;
    }

    const userA = store.userByUsername(invite.fromUsername);
    const userB = store.userByUsername(invite.toUsername);
    const tr: ServerTradeState = {
      tradeId: invite.tradeId,
      socketA: invite.fromSocketId,
      socketB: invite.toSocketId,
      a: {
        username: invite.fromUsername,
        rank: userA?.rank || 'player',
        items: [],
        gold: 0,
        blue: 0,
        locked: false,
        accepted: false,
      },
      b: {
        username: invite.toUsername,
        rank: userB?.rank || 'player',
        items: [],
        gold: 0,
        blue: 0,
        locked: false,
        accepted: false,
      },
    };
    activeTrades.set(tr.tradeId, tr);
    emitTradeSession(tr);
  });

  socket.on(
    'trade:update',
    (payload: { tradeId: string; items: TradeItemRef[]; gold: number; blue: number }) => {
      const tr = activeTrades.get(payload?.tradeId);
      if (!tr) return;
      const side = tr.socketA === socket.id ? tr.a : tr.socketB === socket.id ? tr.b : null;
      if (!side) return;

      const u = store.userByUsername(side.username);
      if (!u) return;

      const rawItems = Array.isArray(payload.items) ? payload.items.slice(0, 6) : [];
      const safeGold = Math.max(0, Math.min(u.gold, Math.floor(Number(payload.gold) || 0)));
      const safeBlue = Math.max(0, Math.min(u.blue, Math.floor(Number(payload.blue) || 0)));
      const stakeCheck = store.validateEscrowStake(side.username, rawItems, safeGold, safeBlue);
      if ('error' in stakeCheck) {
        socket.emit('trade:error', { message: stakeCheck.error });
        return;
      }

      side.items = stakeCheck.items;
      side.gold = stakeCheck.gold;
      side.blue = stakeCheck.blue;

      tr.a.locked = false;
      tr.a.accepted = false;
      tr.b.locked = false;
      tr.b.accepted = false;

      emitTradeSession(tr);
    },
  );

  socket.on('trade:lock', (payload: { tradeId: string; locked: boolean }) => {
    const tr = activeTrades.get(payload?.tradeId);
    if (!tr) return;
    const side = tr.socketA === socket.id ? tr.a : tr.socketB === socket.id ? tr.b : null;
    if (!side) return;
    side.locked = Boolean(payload.locked);
    if (!side.locked) {
      tr.a.accepted = false;
      tr.b.accepted = false;
    }
    emitTradeSession(tr);
  });

  socket.on('trade:accept', (payload: { tradeId: string }) => {
    const tr = activeTrades.get(payload?.tradeId);
    if (!tr) return;
    if (!tr.a.locked || !tr.b.locked) {
      socket.emit('trade:error', { message: 'Both players must lock the trade first!' });
      return;
    }
    const side = tr.socketA === socket.id ? tr.a : tr.socketB === socket.id ? tr.b : null;
    if (!side) return;
    side.accepted = true;

    if (tr.a.accepted && tr.b.accepted) {
      const result = store.executeAtomicTrade(tr.a, tr.b);
      activeTrades.delete(tr.tradeId);
      if ('error' in result) {
        io.to(tr.socketA).emit('trade:closed', { reason: `Trade failed: ${result.error}` });
        io.to(tr.socketB).emit('trade:closed', { reason: `Trade failed: ${result.error}` });
        return;
      }
      io.to(tr.socketA).emit('user:sync', result.userA);
      io.to(tr.socketB).emit('user:sync', result.userB);
      syncUserIntoLiveWorld(result.userA.username);
      syncUserIntoLiveWorld(result.userB.username);
      io.to(tr.socketA).emit('trade:completed', { withUsername: result.userB.username });
      io.to(tr.socketB).emit('trade:completed', { withUsername: result.userA.username });
      emitTradeReputationPrompts(result.userA, result.userB, result.promptReputation);
    } else {
      emitTradeSession(tr);
    }
  });

  socket.on('trade:cancel', (payload: { tradeId?: string }) => {
    if (payload?.tradeId && activeTrades.has(payload.tradeId)) {
      const tr = activeTrades.get(payload.tradeId)!;
      if (tr.socketA === socket.id || tr.socketB === socket.id) {
        activeTrades.delete(tr.tradeId);
        const uname = tr.socketA === socket.id ? tr.a.username : tr.b.username;
        io.to(tr.socketA).emit('trade:closed', { reason: `${uname} cancelled the trade.` });
        io.to(tr.socketB).emit('trade:closed', { reason: `${uname} cancelled the trade.` });
      }
    } else {
      cancelTradesForSocket(socket.id, 'Trade cancelled.');
    }
  });

  // ===== PRIVATE RACE LOBBY INVITES =====
  socket.on('race:private_create', () => {
    const uname = (socket as typeof socket & { username?: string }).username;
    if (!uname) return;
    const roomId = `private-${crypto.randomBytes(3).toString('hex')}` as RaceLobbyId;
    raceLobbies.set(roomId, {
      phase: 'lobby',
      seed: Math.floor(Math.random() * 999999),
      round: 1,
      maxRounds: 3,
      countdownTimer: null,
      roundTimer: null,
      players: new Map<string, RacePlayer>(),
      chat: [
        {
          id: crypto.randomBytes(6).toString('hex'),
          username: 'SYSTEM',
          text: `🔒 Private Race Lobby created by ${uname}. Invite up to 3 friends!`,
          isSystem: true,
          ts: Date.now(),
        },
      ],
      wager: null,
      isPrivate: true,
      hostUsername: uname,
      invitedUsernames: new Set([uname.toLowerCase()]),
    });
    socket.emit('race:private_created', { roomId });
  });

  socket.on('race:private_invite', (payload: { targetUsername: string; roomId?: RaceLobbyId }) => {
    const uname = (socket as typeof socket & { username?: string }).username;
    if (!uname) return;
    const u = store.userByUsername(uname);
    if (!u) return;

    const targetRaw = String(payload?.targetUsername || '').trim();
    const targetUser = store.userByUsername(targetRaw);
    if (!targetUser || targetUser.banned) {
      socket.emit('race:error', { message: `Player "${targetRaw}" not found.` });
      return;
    }
    if (targetUser.username.toLowerCase() === uname.toLowerCase()) {
      socket.emit('race:error', { message: 'You cannot invite yourself.' });
      return;
    }

    const smartBotTarget = (store.getBotsConfig().smartBots || []).find(
      b => b.enabled && b.username.toLowerCase() === targetUser.username.toLowerCase(),
    );
    const targetSockets = findSocketsByUsername(targetUser.username);
    if (targetSockets.length === 0 && !smartBotTarget) {
      socket.emit('race:error', { message: `${targetUser.username} is currently offline.` });
      return;
    }

    const currentLobbyId = socketRaceLobby.get(socket.id);
    // Allow inviting bots directly into the player's current lobby (public OR private) so players can invite multiple bots!
    const requestedLobbyId =
      payload?.roomId && raceLobbies.has(payload.roomId) ? payload.roomId : undefined;
    let roomId: RaceLobbyId | undefined =
      smartBotTarget && requestedLobbyId
        ? requestedLobbyId
        : smartBotTarget && currentLobbyId && raceLobbies.has(currentLobbyId)
          ? currentLobbyId
          : payload?.roomId && String(payload.roomId).startsWith('private-') && raceLobbies.has(payload.roomId)
            ? payload.roomId
            : currentLobbyId && String(currentLobbyId).startsWith('private-') && raceLobbies.has(currentLobbyId)
              ? currentLobbyId
              : undefined;

    let createdNew = false;
    if (!roomId) {
      roomId = `private-${crypto.randomBytes(3).toString('hex')}` as RaceLobbyId;
      raceLobbies.set(roomId, {
        phase: 'lobby',
        seed: Math.floor(Math.random() * 999999),
        round: 1,
        maxRounds: 3,
        countdownTimer: null,
        roundTimer: null,
        players: new Map<string, RacePlayer>(),
        chat: [
          {
            id: crypto.randomBytes(6).toString('hex'),
            username: 'SYSTEM',
            text: `🔒 Private Race Lobby hosted by ${uname}.`,
            isSystem: true,
            ts: Date.now(),
          },
        ],
        wager: null,
        isPrivate: true,
        hostUsername: uname,
        invitedUsernames: new Set([uname.toLowerCase()]),
      });
      createdNew = true;
    }

    const lobby = raceLobbies.get(roomId);
    if (!lobby) return;

    if (smartBotTarget) {
      const botSid = `bot:smart:${smartBotTarget.id}`;
      if (lobby.players.has(botSid)) {
        socket.emit('race:error', { message: `${smartBotTarget.username} is already in this race lobby!` });
        return;
      }
      if (lobby.players.size >= 4) {
        socket.emit('race:error', { message: 'Race lobby is already full (4/4 runners max).' });
        return;
      }
      if (lobby.phase !== 'lobby') {
        socket.emit('race:error', { message: 'Cannot invite a bot while a race is already running.' });
        return;
      }
      if (!lobby.invitedUsernames) lobby.invitedUsernames = new Set([uname.toLowerCase()]);
      lobby.invitedUsernames.add(targetUser.username.toLowerCase());
      lobby.invitedUsernames.add(uname.toLowerCase());
      const botAcc = store.ensureBotAccount(smartBotTarget.username, smartBotTarget.skin, 4200, 90);
      lobby.players.set(botSid, {
        id: botSid,
        username: botAcc.username,
        playerId: botAcc.playerId,
        rank: 'player',
        skin: botAcc.skin,
        equipped: botAcc.equipped,
        dog: botAcc.dog?.equipped || 'none',
        ready: true,
        alive: true,
        score: 0,
        roundScores: [],
        totalScore: 0,
        roundPlacements: [],
        roundPoints: [],
        totalPoints: 0,
        y: 0,
        vy: 0,
        frame: 0,
        flipAngle: 0,
        pxOffset: 0,
        sliding: false,
      });
      pushRaceSystemChat(roomId, `📩 ${uname} invited ${botAcc.username} to the race.`);
      lobby.chat.push({
        id: crypto.randomBytes(6).toString('hex'),
        username: botAcc.username,
        rank: 'player',
        text: `Hey ${uname}! I'm in & ready — let's race! (${lobby.players.size}/4) 🔥`,
        ts: Date.now(),
      });
      if (lobby.chat.length > 40) lobby.chat.shift();
      store.addBotLog({
        botId: smartBotTarget.id,
        botName: smartBotTarget.username,
        botType: 'marketplace',
        status: 'playing',
        action: 'accepted race',
        location: getRaceLobbyDisplay(roomId, lobby),
        details: `Accepted race invite from ${uname} in ${roomId}`,
      });
      broadcastRaceState(roomId);
      broadcastRoomCounts();
      if (currentLobbyId === roomId) {
        socket.emit('race:bot_joined', { byUsername: smartBotTarget.username, roomId, count: lobby.players.size });
      } else {
        socket.emit('race:invite_accepted', { byUsername: smartBotTarget.username, roomId });
      }
      return;
    }

    if (lobby.players.size >= 4) {
      socket.emit('race:error', { message: 'Private race lobby is already full (4/4).' });
      return;
    }

    if (!lobby.invitedUsernames) lobby.invitedUsernames = new Set([uname.toLowerCase()]);
    lobby.invitedUsernames.add(targetUser.username.toLowerCase());
    pushRaceSystemChat(roomId, `📩 ${uname} invited ${targetUser.username} to the private race.`);

    const inviteId = crypto.randomBytes(6).toString('hex');
    for (const tSid of targetSockets) {
      io.to(tSid).emit('race:invite_incoming', {
        inviteId,
        roomId,
        hostUsername: uname,
        hostSkin: u.skin,
        hostLevel: u.level || 1,
      });
    }

    if (createdNew || currentLobbyId !== roomId) {
      // Do NOT force-navigate the inviter! Wait until the invitee accepts.
      socket.emit('race:invite_sent', { targetUsername: targetUser.username, roomId });
    } else {
      socket.emit('race:invite_sent', { targetUsername: targetUser.username, roomId });
    }
  });

  socket.on('race:invite_accept', (payload: { roomId?: string; hostUsername?: string }) => {
    const uname = (socket as typeof socket & { username?: string }).username;
    if (!uname) return;
    let roomId = String(payload?.roomId || '') as RaceLobbyId;
    const host = String(payload?.hostUsername || '');
    const smartBotHost = (store.getBotsConfig().smartBots || []).find(
      b => b.username.toLowerCase() === host.toLowerCase(),
    );

    if (!roomId || !raceLobbies.has(roomId)) {
      if (smartBotHost && raceLobbies.has('fast-lane')) {
        roomId = 'fast-lane';
        seatSmartBotInRaceLobby(smartBotHost, roomId, `Hey ${uname}! I'm here & ready — let's race! 🔥`);
        pushRaceSystemChat(roomId, `✅ ${uname} accepted ${smartBotHost.username}'s Fast Lane challenge!`);
        socket.emit('race:invite_accepted', { byUsername: smartBotHost.username, roomId });
        return;
      }
      socket.emit('race:error', { message: 'This race invite has expired or was cancelled.' });
      return;
    }

    const lobby = raceLobbies.get(roomId);
    if (lobby?.isPrivate) {
      if (!lobby.invitedUsernames) lobby.invitedUsernames = new Set();
      lobby.invitedUsernames.add(uname.toLowerCase());
    }
    if (smartBotHost) {
      seatSmartBotInRaceLobby(smartBotHost, roomId, `Hey ${uname}! I'm in & ready — let's go! 🔥`);
    }

    pushRaceSystemChat(roomId, `✅ ${uname} accepted the ${smartBotHost ? 'race' : '1v1 race'} invite!`);
    if (host) {
      for (const hSid of findSocketsByUsername(host)) {
        io.to(hSid).emit('race:invite_accepted', { byUsername: uname, roomId });
      }
    }
    socket.emit('race:invite_accepted', { byUsername: host || uname, roomId });
  });

  socket.on('race:invite_cancel', (payload: { roomId?: string; targetUsername?: string }) => {
    const uname = (socket as typeof socket & { username?: string }).username;
    if (!uname) return;
    const roomId = String(payload?.roomId || '') as RaceLobbyId;
    const target = String(payload?.targetUsername || '');
    if (roomId && roomId.startsWith('private-') && raceLobbies.has(roomId)) {
      const lobby = raceLobbies.get(roomId);
      if (lobby && lobby.players.size === 0) {
        raceLobbies.delete(roomId);
      }
    }
    if (target) {
      for (const tSid of findSocketsByUsername(target)) {
        io.to(tSid).emit('race:invite_cancelled', { byUsername: uname, roomId });
      }
    }
  });

  socket.on('race:invite_decline', (payload: { roomId?: string; hostUsername?: string }) => {
    const uname = (socket as typeof socket & { username?: string }).username;
    if (!uname) return;
    const host = String(payload?.hostUsername || '');
    const roomId = String(payload?.roomId || '') as RaceLobbyId;
    if (roomId && raceLobbies.has(roomId)) {
      const lobby = raceLobbies.get(roomId);
      pushRaceSystemChat(roomId, `${uname} declined the race invite.`);
      if (lobby && lobby.isPrivate && lobby.players.size === 0) {
        raceLobbies.delete(roomId);
      }
    }
    if (host) {
      for (const hSid of findSocketsByUsername(host)) {
        io.to(hSid).emit('race:invite_declined', { byUsername: uname, roomId });
      }
    }
  });

  // ===== MULTIPLAYER RUNNING LOBBIES (MAX 4 PLAYERS + CHATROOM + WAGER HOSTING) =====
  socket.on('race:join', (payload?: { roomId?: RaceLobbyId }) => {
    const uname = (socket as typeof socket & { username?: string }).username;
    if (!uname) return;
    const u = store.userByUsername(uname);
    const pub = u ? toPublicUser(u) : null;

    const rawRoom = String(payload?.roomId || '');
    if (rawRoom.startsWith('private-') && !raceLobbies.has(rawRoom as RaceLobbyId)) {
      socket.emit('race:error', { message: 'This private race lobby has closed or expired.' });
      return;
    }

    const roomId = normalizeRaceLobby(payload?.roomId);
    if (store.isRoomLocked(roomId) && !isStaffRank(u?.rank)) {
      socket.emit('race:error', { message: `${getRaceLobbyDisplay(roomId)} is locked by an Administrator.` });
      socket.emit('room:locked_kick', { roomId });
      return;
    }
    if (store.isUserBannedFromRoom(roomId, uname) && !isStaffRank(u?.rank)) {
      socket.emit('race:error', { message: `You are banned from ${getRaceLobbyDisplay(roomId)}.` });
      socket.emit('room:locked_kick', { roomId });
      return;
    }

    const lobby = raceLobbies.get(roomId)!;
    if (lobby.isPrivate) {
      const allowed =
        lobby.hostUsername?.toLowerCase() === uname.toLowerCase() ||
        lobby.invitedUsernames?.has(uname.toLowerCase()) ||
        isStaffRank(u?.rank);
      if (!allowed) {
        socket.emit('race:error', { message: 'This is a Private Race Lobby. Ask the host for an invite!' });
        return;
      }
    }

    const prevLobbyId = socketRaceLobby.get(socket.id);
    if (prevLobbyId && prevLobbyId !== roomId) {
      socket.leave(`race:${prevLobbyId}`);
      removeFromRaceLobby(socket.id);
    }

    if (lobby.players.size >= 4 && !lobby.players.has(socket.id)) {
      socket.emit('race:error', { message: `${getRaceLobbyDisplay(roomId, lobby)} is full (4/4 runners max).` });
      return;
    }

    socket.join(`race:${roomId}`);
    socketRaceLobby.set(socket.id, roomId);
    lobby.players.set(socket.id, {
      id: socket.id,
      username: uname,
      playerId: pub?.playerId,
      rank: pub?.rank || 'player',
      skin: pub?.skin || 'ember',
      equipped: pub?.equipped || {
        head: 'none',
        eyes: 'none',
        mouth: 'none',
        neck: 'none',
        hands: 'none',
        shoes: 'none',
        wings: 'none',
      },
      dog: pub?.dog.equipped || 'none',
      ready: false,
      alive: true,
      score: 0,
      roundScores: [],
      totalScore: 0,
      roundPlacements: [],
      roundPoints: [],
      totalPoints: 0,
      y: 0,
      vy: 0,
      frame: 0,
      flipAngle: 0,
      pxOffset: 0,
      sliding: false,
    });
    socket.emit('race:chat_history', u && isStaffRank(u.rank) ? lobby.chat : []);
    broadcastRaceState(roomId);
    broadcastRoomCounts();
    emitActiveRoomGiveaway(socket, `race:${roomId}`);
  });

  socket.on('race:leave', () => {
    const lobbyId = socketRaceLobby.get(socket.id);
    if (lobbyId) socket.leave(`race:${lobbyId}`);
    removeFromRaceLobby(socket.id);
  });

  socket.on('race:chat', (payload: { text: string }) => {
    const lobbyId = socketRaceLobby.get(socket.id);
    if (!lobbyId) return;
    const lobby = raceLobbies.get(lobbyId);
    if (!lobby) return;
    const p = lobby.players.get(socket.id);
    if (!p) return;
    const u = store.userByUsername(p.username);
    if (!u) return;

    const clean = String(payload?.text || '').trim().slice(0, 220);
    if (!clean) return;

    if (clean.startsWith('/')) {
      const cmdRes = executeSlashCommand(
        clean,
        {
          actor: { username: u.username, rank: u.rank, adminPermissions: u.adminPermissions },
          source: 'race',
          raceLobbyId: lobbyId,
        },
        serverCommandActions,
      );
      if (cmdRes.handled) {
        if (cmdRes.feedback) {
          socket.emit('race:chat', {
            id: crypto.randomBytes(6).toString('hex'),
            username: 'SYSTEM',
            text: cmdRes.feedback,
            ts: Date.now(),
          } satisfies RaceChatMessage);
        }
        return;
      }
    }

    const spam = checkSpamAndMute(socket, p.username);
    if (spam.blocked) {
      socket.emit('race:error', { message: spam.reason || 'You are muted.' });
      return;
    }

    const msg: RaceChatMessage = {
      id: crypto.randomBytes(6).toString('hex'),
      username: p.username,
      playerId: u.playerId,
      rank: u.rank,
      isAdmin: isStaffRank(u.rank),
      text: clean.slice(0, 140),
      ts: Date.now(),
    };
    lobby.chat.push(msg);
    if (lobby.chat.length > 40) lobby.chat.shift();
    store.recordChatLog({
      room: `race:${lobbyId}`,
      username: msg.username,
      rank: msg.rank,
      text: msg.text,
      isAdmin: msg.isAdmin,
    });
    io.to(`race:${lobbyId}`).emit('race:chat', msg);
  });

  socket.on('race:wager_host', (payload: { gold: number; blue: number; items: TradeItemRef[] }) => {
    const lobbyId = socketRaceLobby.get(socket.id);
    if (!lobbyId) return;
    const lobby = raceLobbies.get(lobbyId);
    const p = lobby?.players.get(socket.id);
    if (!lobby || !p || lobby.phase !== 'lobby') return;
    if (lobby.wager) {
      socket.emit('race:error', { message: 'A Wager Match is already hosted in this lobby.' });
      return;
    }

    const check = store.validateEscrowStake(p.username, payload?.items || [], payload?.gold || 0, payload?.blue || 0);
    if ('error' in check) {
      socket.emit('race:error', { message: check.error });
      return;
    }
    if (check.gold + check.blue + check.items.length <= 0) {
      socket.emit('race:error', { message: 'Stake at least 1 Coin or Item to host a Wager Match.' });
      return;
    }

    lobby.wager = {
      wagerId: crypto.randomBytes(6).toString('hex'),
      hostUsername: p.username,
      hostSocketId: socket.id,
      started: false,
      participants: [
        {
          socketId: socket.id,
          username: p.username,
          items: check.items,
          gold: check.gold,
          blue: check.blue,
          locked: true,
        },
      ],
    };
    pushRaceSystemChat(
      lobbyId,
      `🎲 ${p.username} hosted a Wager Match (${check.gold}🪙 ${check.blue}💎 ${check.items.length} items)!`,
    );
    broadcastRaceState(lobbyId);
  });

  socket.on('race:wager_join', (payload: { gold: number; blue: number; items: TradeItemRef[] }) => {
    const lobbyId = socketRaceLobby.get(socket.id);
    if (!lobbyId) return;
    const lobby = raceLobbies.get(lobbyId);
    const p = lobby?.players.get(socket.id);
    if (!lobby || !p || lobby.phase !== 'lobby' || !lobby.wager) return;

    const check = store.validateEscrowStake(p.username, payload?.items || [], payload?.gold || 0, payload?.blue || 0);
    if ('error' in check) {
      socket.emit('race:error', { message: check.error });
      return;
    }
    if (check.gold + check.blue + check.items.length <= 0) {
      socket.emit('race:error', { message: 'Stake at least 1 Coin or Item to join the Wager Match.' });
      return;
    }

    const existing = lobby.wager.participants.find(x => x.socketId === socket.id);
    if (existing) {
      existing.items = check.items;
      existing.gold = check.gold;
      existing.blue = check.blue;
      existing.locked = true;
    } else {
      lobby.wager.participants.push({
        socketId: socket.id,
        username: p.username,
        items: check.items,
        gold: check.gold,
        blue: check.blue,
        locked: true,
      });
    }
    pushRaceSystemChat(
      lobbyId,
      `🤝 ${p.username} joined the Wager Match (${check.gold}🪙 ${check.blue}💎 ${check.items.length} items)!`,
    );
    broadcastRaceState(lobbyId);
  });

  socket.on('race:wager_cancel', () => {
    const lobbyId = socketRaceLobby.get(socket.id);
    if (!lobbyId) return;
    const lobby = raceLobbies.get(lobbyId);
    const p = lobby?.players.get(socket.id);
    if (!lobby || !lobby.wager || lobby.phase !== 'lobby') return;

    if (lobby.wager.hostSocketId === socket.id) {
      lobby.wager = null;
      pushRaceSystemChat(lobbyId, `${p?.username || 'Host'} cancelled the Wager Match.`);
    } else {
      lobby.wager.participants = lobby.wager.participants.filter(x => x.socketId !== socket.id);
      pushRaceSystemChat(lobbyId, `${p?.username || 'Runner'} left the Wager Match.`);
    }
    broadcastRaceState(lobbyId);
  });

  socket.on('race:ready', (ready: boolean) => {
    const lobbyId = socketRaceLobby.get(socket.id);
    if (!lobbyId) return;
    const lobby = raceLobbies.get(lobbyId);
    if (!lobby) return;
    const p = lobby.players.get(socket.id);
    if (!p) return;
    p.ready = Boolean(ready);
    broadcastRaceState(lobbyId);
    const allReady = lobby.players.size >= 2 && [...lobby.players.values()].every(x => x.ready);
    if (allReady && lobby.phase === 'lobby') {
      if (lobby.wager && lobby.wager.participants.length < 2) return;
      startRaceCountdown(lobbyId);
    }
  });

  socket.on('race:start_now', () => {
    const lobbyId = socketRaceLobby.get(socket.id);
    if (!lobbyId) return;
    const lobby = raceLobbies.get(lobbyId);
    if (lobby && lobby.phase === 'lobby' && lobby.players.has(socket.id)) {
      startRaceCountdown(lobbyId);
    }
  });

  socket.on(
    'race:pos',
    (d: {
      y: number;
      vy: number;
      score: number;
      alive: boolean;
      frame: number;
      flipAngle?: number;
      pxOffset?: number;
      sliding?: boolean;
    }) => {
      const lobbyId = socketRaceLobby.get(socket.id);
      if (!lobbyId) return;
      const lobby = raceLobbies.get(lobbyId);
      if (!lobby) return;
      const p = lobby.players.get(socket.id);
      if (!p) return;
      p.y = Number(d.y) || 0;
      p.vy = Number(d.vy) || 0;
      p.score = Math.max(0, Number(d.score) || 0);
      p.alive = Boolean(d.alive);
      p.frame = Number(d.frame) || 0;
      p.flipAngle = Number(d.flipAngle) || 0;
      p.pxOffset = Math.max(-400, Math.min(900, Number(d.pxOffset) || 0));
      p.sliding = Boolean(d.sliding);
      if (p.alive) {
        socket.to(`race:${lobbyId}`).emit('race:runner', { ...p });
      } else {
        socket.to(`race:${lobbyId}`).emit('race:runner', { ...p });
        if (lobby.phase === 'running') {
          checkAndFinalizeRaceRound(lobbyId);
        }
      }
    },
  );

  // ===== 4-ROOM MINI-GAMES ARENA + INTERACTIVE PLAZA =====
  socket.on('minigame:join_room', (payload?: { gameKind?: MiniGameKind }) => {
    const uname = (socket as typeof socket & { username?: string }).username;
    if (!uname) return;
    const u = store.userByUsername(uname);
    if (!u) return;

    const gameKind = normalizeMiniGameKind(payload?.gameKind);
    const lockRoomId = `minigame:${gameKind}`;
    if (store.isRoomLocked(lockRoomId) && !isStaffRank(u.rank)) {
      socket.emit('minigame:error', { message: `${MINIGAME_DISPLAY[gameKind]} is locked by an Administrator.` });
      socket.emit('room:locked_kick', { roomId: lockRoomId });
      return;
    }
    if (store.isUserBannedFromRoom(lockRoomId, u.username) && !isStaffRank(u.rank)) {
      socket.emit('minigame:error', { message: `You are banned from ${MINIGAME_DISPLAY[gameKind]}.` });
      socket.emit('room:locked_kick', { roomId: lockRoomId });
      return;
    }

    const prevPlaza = miniGamePlazaPlayers.get(socket.id);
    if (prevPlaza && prevPlaza.gameKind !== gameKind) {
      leaveMiniGamePlaza(socket.id);
      removeFromMiniGameTable(socket.id);
    }

    const pub = toPublicUser(u);
    socket.join(`minigame:room:${gameKind}`);
    miniGamePlazaPlayers.set(socket.id, {
      socketId: socket.id,
      username: pub.username,
      playerId: pub.playerId,
      rank: pub.rank,
      skin: pub.skin,
      equipped: pub.equipped,
      dog: pub.dog.equipped,
      x: 160 + Math.round(Math.random() * 440),
      y: 0,
      vy: 0,
      dir: 1,
      jumping: false,
      flying: false,
      gameKind,
    });

    socket.emit(
      'minigame:tables',
      [...miniGameTables.values()].filter(t => t.gameKind === gameKind).map(toMiniGameSummary),
    );
    socket.emit('minigame:room_chat_history', isStaffRank(u.rank) ? (miniGameRoomChats.get(gameKind) || []).slice(-50) : []);
    broadcastMiniGamePlaza(gameKind);
    broadcastRoomCounts();
    emitActiveRoomGiveaway(socket, `minigame:room:${gameKind}`);
  });

  socket.on('minigame:leave_room', () => {
    leaveMiniGamePlaza(socket.id);
    removeFromMiniGameTable(socket.id);
  });

  socket.on(
    'minigame:plaza_move',
    (payload: { x?: number; y?: number; vy?: number; dir?: 1 | -1; jumping?: boolean; flying?: boolean; flipAngle?: number }) => {
      const mp = miniGamePlazaPlayers.get(socket.id);
      if (!mp) return;
      const u = store.userByUsername(mp.username);
      if (!u) return;

      const isFlyingAdmin = isStaffRank(u.rank) && Boolean(payload?.flying);
      mp.flying = isFlyingAdmin;
      mp.x = isFlyingAdmin
        ? Math.max(-700, Math.min(2600, Number(payload?.x) ?? mp.x))
        : Math.max(24, Math.min(896, Number(payload?.x) || mp.x));
      mp.y = isFlyingAdmin
        ? Math.max(-600, Math.min(900, Number(payload?.y) ?? mp.y))
        : Math.max(0, Math.min(240, Number(payload?.y) || 0));
      mp.vy = Number(payload?.vy) || 0;
      mp.dir = payload?.dir === -1 ? -1 : 1;
      mp.jumping = Boolean(payload?.jumping);
      mp.flipAngle = Number(payload?.flipAngle) || 0;
      miniGamePlazaPlayers.set(socket.id, mp);
      broadcastMiniGamePlaza(mp.gameKind);
    },
  );

  socket.on('minigame:invite', (payload: { targetUsername?: string; gameKind?: MiniGameKind; tableId?: string }) => {
    const uname = (socket as typeof socket & { username?: string }).username;
    if (!uname) return;
    const u = store.userByUsername(uname);
    if (!u) return;
    const targetName = String(payload?.targetUsername || '').trim();
    if (!targetName || targetName.toLowerCase() === uname.toLowerCase()) return;
    const gameKind = normalizeMiniGameKind(payload?.gameKind);

    const botInvite = botsEngine.tryHandleMiniGameInvite(u.username, targetName, gameKind, payload?.tableId);
    if (botInvite.handled) {
      if (botInvite.error) {
        socket.emit('minigame:error', { message: botInvite.error });
      } else {
        if (botInvite.message) {
          socket.emit('minigame:public_chat', {
            id: crypto.randomBytes(5).toString('hex'),
            username: 'SYSTEM',
            text: botInvite.message,
            isSystem: true,
            ts: Date.now(),
          });
        }
        // Auto-enter the inviter into the mini-game room & bot's table!
        socket.emit('minigame:invite_accepted', {
          byUsername: targetName,
          gameKind,
          tableId: botInvite.tableId,
        });
      }
      return;
    }

    const sids = findSocketsByUsername(targetName);
    if (sids.length === 0) {
      socket.emit('minigame:error', { message: `${targetName} is currently offline.` });
      return;
    }
    const invitePayload: MiniGameInvitePayload = {
      inviteId: crypto.randomBytes(5).toString('hex'),
      fromUsername: u.username,
      fromSkin: u.skin,
      gameKind,
      tableId: payload?.tableId,
    };
    for (const sid of sids) {
      io.to(sid).emit('minigame:invite_incoming', invitePayload);
    }
    socket.emit('minigame:invite_sent', {
      targetUsername: targetName,
      gameKind,
      inviteId: invitePayload.inviteId,
      tableId: payload?.tableId,
    });
  });

  socket.on('minigame:invite_accept', (payload: { fromUsername?: string; gameKind?: MiniGameKind; tableId?: string }) => {
    const uname = (socket as typeof socket & { username?: string }).username;
    if (!uname) return;
    const fromName = String(payload?.fromUsername || '').trim();
    const gameKind = normalizeMiniGameKind(payload?.gameKind);
    if (fromName) {
      for (const fSid of findSocketsByUsername(fromName)) {
        io.to(fSid).emit('minigame:invite_accepted', { byUsername: uname, gameKind, tableId: payload?.tableId });
      }
    }
  });

  socket.on('minigame:invite_decline', (payload: { fromUsername?: string; gameKind?: MiniGameKind }) => {
    const uname = (socket as typeof socket & { username?: string }).username;
    if (!uname) return;
    const fromName = String(payload?.fromUsername || '').trim();
    const gameKind = normalizeMiniGameKind(payload?.gameKind);
    if (fromName) {
      for (const fSid of findSocketsByUsername(fromName)) {
        io.to(fSid).emit('minigame:invite_declined', { byUsername: uname, gameKind });
      }
    }
  });

  socket.on('minigame:invite_cancel', (payload: { targetUsername?: string; inviteId?: string }) => {
    const uname = (socket as typeof socket & { username?: string }).username;
    if (!uname) return;
    const targetName = String(payload?.targetUsername || '').trim();
    if (targetName) {
      for (const tSid of findSocketsByUsername(targetName)) {
        io.to(tSid).emit('minigame:invite_cancelled', { byUsername: uname, inviteId: payload?.inviteId });
      }
    }
  });

  socket.on('minigame:create_table', (payload?: { title?: string; password?: string; gameKind?: MiniGameKind }) => {
    const uname = (socket as typeof socket & { username?: string }).username;
    if (!uname) return;
    const u = store.userByUsername(uname);
    if (!u) return;
    const plazaP = miniGamePlazaPlayers.get(socket.id);
    const gameKind = normalizeMiniGameKind(payload?.gameKind || plazaP?.gameKind);
    const lockRoomId = `minigame:${gameKind}`;
    if ((store.isRoomLocked(lockRoomId) || store.isUserBannedFromRoom(lockRoomId, u.username)) && !isStaffRank(u.rank)) {
      socket.emit('minigame:error', { message: `Cannot create tables inside ${MINIGAME_DISPLAY[gameKind]}.` });
      return;
    }

    removeFromMiniGameTable(socket.id);

    const pub = toPublicUser(u);
    const tableId = `mg_${crypto.randomBytes(4).toString('hex')}`;
    const rawPass = String(payload?.password || '').trim().slice(0, 24);
    const title = String(payload?.title || '').trim().slice(0, 28) || `${pub.username}'s Table`;
    const table: ServerMiniGameTable = {
      tableId,
      gameKind,
      title,
      hostUsername: pub.username,
      hasPassword: rawPass.length > 0,
      password: rawPass || undefined,
      status: 'open',
      heads: {
        socketId: socket.id,
        username: pub.username,
        playerId: pub.playerId,
        rank: pub.rank,
        skin: pub.skin,
        equipped: pub.equipped,
        dog: pub.dog.equipped,
        items: [],
        gold: 0,
        blue: 0,
        accepted: false,
      },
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
          text: `${pub.username} opened a ${MINIGAME_DISPLAY[gameKind]} table${rawPass ? ' (Password Protected)' : ''}.`,
          isSystem: true,
          ts: Date.now(),
        },
      ],
    };
    miniGameTables.set(tableId, table);
    socket.join(`minigame:table:${tableId}`);
    socketMiniGameTable.set(socket.id, { tableId, role: 'heads' });
    socket.emit('minigame:table_sync', toPublicMiniGameTable(table));
    broadcastMiniGameTables(gameKind);
  });

  socket.on('minigame:join_table', (payload: { tableId?: string; password?: string }) => {
    const uname = (socket as typeof socket & { username?: string }).username;
    if (!uname) return;
    const u = store.userByUsername(uname);
    if (!u) return;
    const table = miniGameTables.get(String(payload?.tableId || ''));
    if (!table) {
      socket.emit('minigame:error', { message: 'Table not found or already closed.' });
      return;
    }
    const lockRoomId = `minigame:${table.gameKind}`;
    if ((store.isRoomLocked(lockRoomId) || store.isUserBannedFromRoom(lockRoomId, u.username)) && !isStaffRank(u.rank)) {
      socket.emit('minigame:error', { message: `Access denied for ${MINIGAME_DISPLAY[table.gameKind]}.` });
      return;
    }
    if (table.status === 'playing' || table.flipping) {
      socket.emit('minigame:error', { message: 'This table already has a game in progress.' });
      return;
    }
    if (table.tails.socketId && table.tails.socketId !== socket.id) {
      socket.emit('minigame:error', { message: 'This table is already full (2/2 players).' });
      return;
    }
    if (table.hasPassword && table.password && String(payload?.password || '').trim() !== table.password && !isStaffRank(u.rank)) {
      socket.emit('minigame:error', { message: 'Incorrect table password.' });
      return;
    }

    removeFromMiniGameTable(socket.id);
    const pub = toPublicUser(u);
    table.tails = {
      socketId: socket.id,
      username: pub.username,
      playerId: pub.playerId,
      rank: pub.rank,
      skin: pub.skin,
      equipped: pub.equipped,
      dog: pub.dog.equipped,
      items: [],
      gold: 0,
      blue: 0,
      accepted: false,
    };
    table.heads.accepted = false;
    table.playAgainPrompt = false;
    table.playAgainReady = { heads: false, tails: false };
    table.chat.push({
      id: crypto.randomBytes(5).toString('hex'),
      username: 'SYSTEM',
      text: `${pub.username} joined the table on Player 2!`,
      isSystem: true,
      ts: Date.now(),
    });
    if (table.chat.length > 50) table.chat.shift();
    socket.join(`minigame:table:${table.tableId}`);
    socketMiniGameTable.set(socket.id, { tableId: table.tableId, role: 'tails' });
    syncMiniGameTable(table.tableId);
    botsEngine.onMiniGameTableUpdated(table.tableId);
  });

  socket.on('minigame:spectate_table', (payload: { tableId?: string }) => {
    const uname = (socket as typeof socket & { username?: string }).username;
    const u = uname ? store.userByUsername(uname) : null;
    if (!u || !isStaffRank(u.rank)) {
      socket.emit('minigame:error', { message: 'Only Staff can spectate active tables.' });
      return;
    }
    const table = miniGameTables.get(String(payload?.tableId || ''));
    if (!table) {
      socket.emit('minigame:error', { message: 'Table not found.' });
      return;
    }
    removeFromMiniGameTable(socket.id);
    socket.join(`minigame:table:${table.tableId}`);
    socketMiniGameTable.set(socket.id, { tableId: table.tableId, role: 'spectator' });
    syncMiniGameTable(table.tableId);
  });

  socket.on('minigame:leave_table', () => {
    removeFromMiniGameTable(socket.id);
  });

  socket.on('minigame:public_chat', (payload: { text?: string; gameKind?: MiniGameKind }) => {
    const uname = (socket as typeof socket & { username?: string }).username;
    if (!uname) return;
    const u = store.userByUsername(uname);
    if (!u) return;
    const raw = String(payload?.text || '').trim().slice(0, 220);
    if (!raw) return;

    const plazaP = miniGamePlazaPlayers.get(socket.id);
    const gameKind = normalizeMiniGameKind(payload?.gameKind || plazaP?.gameKind);

    if (raw.startsWith('/')) {
      const cmdRes = executeSlashCommand(
        raw,
        {
          actor: { username: u.username, rank: u.rank, adminPermissions: u.adminPermissions },
          source: 'minigame_public',
          miniGameKind: gameKind,
        },
        serverCommandActions,
      );
      if (cmdRes.handled) {
        if (cmdRes.feedback) {
          socket.emit('minigame:public_chat', {
            id: crypto.randomBytes(5).toString('hex'),
            username: 'SYSTEM',
            isSystem: true,
            text: cmdRes.feedback,
            ts: Date.now(),
          } satisfies MiniGameChatMessage);
        }
        return;
      }
    }

    const membership = socketMiniGameTable.get(socket.id);
    if (membership) {
      const tbl = miniGameTables.get(membership.tableId);
      if (tbl && tbl.heads.username && tbl.tails.username && membership.role !== 'spectator') {
        socket.emit('minigame:error', { message: 'You are in a 2-player match — use Table Chat!' });
        return;
      }
    }

    const spam = checkSpamAndMute(socket, u.username);
    if (spam.blocked) {
      socket.emit('minigame:error', { message: spam.reason || 'Chat blocked.' });
      return;
    }

    const msg: MiniGameChatMessage = {
      id: crypto.randomBytes(5).toString('hex'),
      username: u.username,
      playerId: u.playerId,
      rank: u.rank,
      isAdmin: isStaffRank(u.rank),
      text: raw.slice(0, 160),
      ts: Date.now(),
    };
    const arr = miniGameRoomChats.get(gameKind) || [];
    arr.push(msg);
    if (arr.length > 50) arr.shift();
    miniGameRoomChats.set(gameKind, arr);
    store.recordChatLog({
      room: `minigame:${gameKind}`,
      username: msg.username,
      rank: msg.rank,
      text: msg.text,
      isAdmin: msg.isAdmin,
    });
    io.to(`minigame:room:${gameKind}`).emit('minigame:public_chat', msg);
    botsEngine.onMiniGameRoomChat(gameKind, msg.username, msg.text);
  });

  socket.on('minigame:table_chat', (payload: { tableId?: string; text?: string }) => {
    const uname = (socket as typeof socket & { username?: string }).username;
    if (!uname) return;
    const u = store.userByUsername(uname);
    if (!u) return;
    const table = miniGameTables.get(String(payload?.tableId || ''));
    if (!table) return;
    const membership = socketMiniGameTable.get(socket.id);
    if (!membership || membership.tableId !== table.tableId) return;

    const raw = String(payload?.text || '').trim().slice(0, 220);
    if (!raw) return;

    if (raw.startsWith('/')) {
      const cmdRes = executeSlashCommand(
        raw,
        {
          actor: { username: u.username, rank: u.rank, adminPermissions: u.adminPermissions },
          source: 'minigame_table',
          miniGameTableId: table.tableId,
          miniGameKind: table.gameKind,
        },
        serverCommandActions,
      );
      if (cmdRes.handled) {
        if (cmdRes.feedback) {
          socket.emit('minigame:error', { message: cmdRes.feedback });
        }
        return;
      }
    }

    const spam = checkSpamAndMute(socket, u.username);
    if (spam.blocked) {
      socket.emit('minigame:error', { message: spam.reason || 'Chat blocked.' });
      return;
    }

    const msg: MiniGameChatMessage = {
      id: crypto.randomBytes(5).toString('hex'),
      username: u.username,
      playerId: u.playerId,
      rank: u.rank,
      isAdmin: isStaffRank(u.rank),
      text: raw.slice(0, 160),
      ts: Date.now(),
    };
    table.chat.push(msg);
    if (table.chat.length > 50) table.chat.shift();
    syncMiniGameTable(table.tableId);
  });

  socket.on(
    'minigame:update_stake',
    (payload: { tableId?: string; items?: TradeItemRef[]; gold?: number; blue?: number }) => {
      const table = miniGameTables.get(String(payload?.tableId || ''));
      if (!table || table.flipping || table.status === 'playing' || table.playAgainPrompt) return;

      const side =
        table.heads.socketId === socket.id
          ? table.heads
          : table.tails.socketId === socket.id
            ? table.tails
            : null;
      if (!side || !side.username) return;

      const check = store.validateEscrowStake(side.username, payload.items || [], payload.gold || 0, payload.blue || 0);
      if ('error' in check) {
        socket.emit('minigame:error', { message: check.error });
        return;
      }

      side.items = check.items;
      side.gold = check.gold;
      side.blue = check.blue;
      table.heads.accepted = false;
      table.tails.accepted = false;
      syncMiniGameTable(table.tableId);
      botsEngine.onMiniGameTableUpdated(table.tableId);
    },
  );

  socket.on('minigame:ready', (payload: { tableId?: string; ready?: boolean }) => {
    const table = miniGameTables.get(String(payload?.tableId || ''));
    if (!table || table.flipping || table.playAgainPrompt) return;
    if (!table.heads.username || !table.tails.username) {
      socket.emit('minigame:error', { message: 'Wait for a second player to join the table!' });
      return;
    }

    const totalPot =
      table.heads.gold +
      table.tails.gold +
      table.heads.blue +
      table.tails.blue +
      table.heads.items.length +
      table.tails.items.length;
    if (table.gameKind === 'coinflip' && totalPot <= 0) {
      socket.emit('minigame:error', { message: 'CoinFlip requires at least 1 Coin or Item staked before starting!' });
      return;
    }

    if (table.heads.socketId === socket.id) table.heads.accepted = Boolean(payload.ready);
    else if (table.tails.socketId === socket.id) table.tails.accepted = Boolean(payload.ready);
    else return;

    if (table.heads.accepted && table.tails.accepted) {
      table.status = 'playing';
      table.lastResult = null;
      table.lastWinner = null;

      if (table.gameKind !== 'coinflip') {
        initMiniGameBoard(table);
        table.flipping = false;
        syncMiniGameTable(table.tableId);
        botsEngine.onMiniGameTableUpdated(table.tableId);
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
        botsEngine.onMiniGameTableUpdated(cur.tableId);
      }, 2600);
    } else {
      syncMiniGameTable(table.tableId);
      botsEngine.onMiniGameTableUpdated(table.tableId);
    }
  });

  socket.on(
    'minigame:move',
    (payload: {
      tableId?: string;
      index?: number;
      edgeType?: 'h' | 'v';
      action?: 'place' | 'select' | 'move' | 'capture';
      node?: number;
      from?: number;
      rpsChoice?: RpsChoice;
      choice?: RpsChoice;
    }) => {
      const table = miniGameTables.get(String(payload?.tableId || ''));
      if (!table || table.status !== 'playing' || table.playAgainPrompt) return;
      const myRole: 'heads' | 'tails' | null =
        table.heads.socketId === socket.id ? 'heads' : table.tails.socketId === socket.id ? 'tails' : null;
      if (!myRole) return;
      const oppRole: 'heads' | 'tails' = myRole === 'heads' ? 'tails' : 'heads';

      // --- 1) INFINITY TIC-TAC-TOE (max 3 marks per player, FIFO removal) ---
      if (table.gameKind === 'tictactoe' && table.tttBoard) {
        const b = table.tttBoard;
        if (b.turn !== myRole) return;
        const idx = Math.floor(Number(payload?.index));
        if (idx < 0 || idx > 8 || b.cells[idx] !== null) return;
        if (!b.moveQueues) {
          b.moveQueues = { heads: [], tails: [] };
        }
        b.infinity = true;
        const q = b.moveQueues[myRole];
        if (q.length >= 3) {
          const removedIdx = q.shift();
          if (typeof removedIdx === 'number' && removedIdx >= 0 && removedIdx <= 8 && b.cells[removedIdx] === myRole) {
            b.cells[removedIdx] = null;
          }
        }
        q.push(idx);
        b.cells[idx] = myRole;
        const wonLine = TTT_LINES.find(line => line.every(i => b.cells[i] === myRole)) || null;
        if (wonLine) {
          b.winLine = wonLine;
          const winnerName = table[myRole].username || 'Winner';
          finishMiniGameTable(table, myRole, `∞⭕❌ ${winnerName} won Infinity Tic-Tac-Toe!`);
          return;
        }
        b.turn = oppRole;
        syncMiniGameTable(table.tableId);
        botsEngine.onMiniGameTableUpdated(table.tableId);
        return;
      }

      // --- 2) DOTS & BOXES (3x3 boxes) ---
      if (table.gameKind === 'dotsandboxes' && table.dabBoard) {
        const b = table.dabBoard;
        if (b.turn !== myRole) return;
        const idx = Math.floor(Number(payload?.index));
        if (idx < 0 || idx > 11) return;
        if (payload?.edgeType === 'h') {
          if (b.hEdges[idx] !== null) return;
          b.hEdges[idx] = myRole;
        } else if (payload?.edgeType === 'v') {
          if (b.vEdges[idx] !== null) return;
          b.vEdges[idx] = myRole;
        } else {
          return;
        }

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
          return;
        }

        if (!claimedAny) {
          b.turn = oppRole;
        }
        syncMiniGameTable(table.tableId);
        botsEngine.onMiniGameTableUpdated(table.tableId);
        return;
      }

      // --- 3) NINE MEN'S MORRIS (MILLS) ---
      if (table.gameKind === 'mills' && table.millsBoard) {
        const b = table.millsBoard;
        if (b.turn !== myRole) return;
        const node = Math.floor(Number(payload?.node));
        if (node < 0 || node > 23) return;

        if (b.mustCapture) {
          if (b.nodes[node] !== oppRole) return;
          const oppInMill = isNodeInMill(b.nodes, node, oppRole);
          const oppHasNonMill = b.nodes.some((n, i) => n === oppRole && !isNodeInMill(b.nodes, i, oppRole));
          if (oppInMill && oppHasNonMill) {
            socket.emit('minigame:error', { message: 'Remove an opponent piece that is NOT inside a Mill first!' });
            return;
          }
          b.nodes[node] = null;
          b.mustCapture = false;
          b.selectedNode = null;
          if (b.toPlace.heads === 0 && b.toPlace.tails === 0) {
            b.phase = 'moving';
          }
          b.lastActionText = `${table[myRole].username} captured a piece!`;

          const oppCount = countMillsPieces(b.nodes, oppRole);
          if ((b.toPlace[oppRole] === 0 && oppCount < 3) || !playerHasMillsLegalMove(b, oppRole)) {
            finishMiniGameTable(table, myRole, `♟️ ${table[myRole].username} won Mills!`);
            return;
          }
          b.turn = oppRole;
          syncMiniGameTable(table.tableId);
          botsEngine.onMiniGameTableUpdated(table.tableId);
          return;
        }

        if (b.toPlace[myRole] > 0) {
          if (b.nodes[node] !== null) return;
          b.nodes[node] = myRole;
          b.toPlace[myRole] -= 1;
          if (b.toPlace.heads === 0 && b.toPlace.tails === 0) {
            b.phase = 'moving';
          }
          if (isNodeInMill(b.nodes, node, myRole)) {
            b.mustCapture = true;
            b.lastActionText = `MILL formed by ${table[myRole].username}! Pick an opponent piece to remove.`;
            syncMiniGameTable(table.tableId);
            botsEngine.onMiniGameTableUpdated(table.tableId);
            return;
          }
          b.lastActionText = `${table[myRole].username} placed at #${node + 1}`;
          if (!playerHasMillsLegalMove(b, oppRole)) {
            finishMiniGameTable(table, myRole, `♟️ ${table[myRole].username} won Mills (no legal moves left)!`);
            return;
          }
          b.turn = oppRole;
          syncMiniGameTable(table.tableId);
          botsEngine.onMiniGameTableUpdated(table.tableId);
          return;
        }

        // Moving phase
        if (payload?.action === 'select' || (b.nodes[node] === myRole && payload?.from === undefined)) {
          if (b.nodes[node] !== myRole) return;
          b.selectedNode = b.selectedNode === node ? null : node;
          syncMiniGameTable(table.tableId);
          return;
        }

        const fromNode = typeof payload?.from === 'number' ? Math.floor(payload.from) : b.selectedNode;
        if (fromNode === null || fromNode < 0 || fromNode > 23) return;
        if (b.nodes[fromNode] !== myRole || b.nodes[node] !== null) return;
        const myPieces = countMillsPieces(b.nodes, myRole);
        const canFly = myPieces <= 3;
        if (!canFly && !MILLS_ADJ[fromNode].includes(node)) {
          socket.emit('minigame:error', { message: 'Move to an adjacent connected dot!' });
          return;
        }
        b.nodes[fromNode] = null;
        b.nodes[node] = myRole;
        b.selectedNode = null;
        if (isNodeInMill(b.nodes, node, myRole)) {
          b.mustCapture = true;
          b.lastActionText = `MILL formed by ${table[myRole].username}! Remove an opponent piece.`;
          syncMiniGameTable(table.tableId);
          botsEngine.onMiniGameTableUpdated(table.tableId);
          return;
        }
        b.lastActionText = `${table[myRole].username} moved #${fromNode + 1} → #${node + 1}`;
        if (!playerHasMillsLegalMove(b, oppRole)) {
          finishMiniGameTable(table, myRole, `♟️ ${table[myRole].username} won Mills (opponent blocked)!`);
          return;
        }
        b.turn = oppRole;
        syncMiniGameTable(table.tableId);
        botsEngine.onMiniGameTableUpdated(table.tableId);
        return;
      }

      // --- 4) ROCK-PAPER-SCISSORS (Best of 3 / First to 2 Wins) ---
      if (table.gameKind === 'rps' && table.rpsBoard) {
        const b = table.rpsBoard;
        const choice = payload?.choice || payload?.rpsChoice;
        if (choice !== 'rock' && choice !== 'paper' && choice !== 'scissors') return;
        if (b.picks[myRole] !== null) return; // already locked for this round
        b.picks[myRole] = choice;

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
            finishMiniGameTable(
              table,
              'heads',
              `✊✋✌️ ${table.heads.username} won Rock-Paper-Scissors (${b.scores.heads}-${b.scores.tails})!`,
            );
            return;
          }
          if (b.scores.tails >= 2) {
            finishMiniGameTable(
              table,
              'tails',
              `✊✋✌️ ${table.tails.username} won Rock-Paper-Scissors (${b.scores.tails}-${b.scores.heads})!`,
            );
            return;
          }
          if (roundWinner !== 'draw') {
            b.round += 1;
          }
        }
        syncMiniGameTable(table.tableId);
        botsEngine.onMiniGameTableUpdated(table.tableId);
      }
    },
  );

  socket.on('minigame:play_again', (payload: { tableId?: string; choice?: 'again' | 'leave' }) => {
    const table = miniGameTables.get(String(payload?.tableId || ''));
    if (!table) return;
    if (payload?.choice === 'leave') {
      removeFromMiniGameTable(socket.id);
      return;
    }
    if (table.heads.socketId === socket.id) table.playAgainReady.heads = true;
    else if (table.tails.socketId === socket.id) table.playAgainReady.tails = true;
    else return;

    if (table.playAgainReady.heads && table.playAgainReady.tails) {
      table.status = 'open';
      table.tttBoard = null;
      table.dabBoard = null;
      table.millsBoard = null;
      table.rpsBoard = null;
      table.postMatchSummary = null;
      table.playAgainPrompt = false;
      table.playAgainReady = { heads: false, tails: false };
      table.starterRole = table.starterRole === 'tails' ? 'heads' : 'tails';
      table.matchNumber = (table.matchNumber || 1) + 1;
      table.heads.accepted = false;
      table.tails.accepted = false;
      const nextStarterName =
        table.starterRole === 'heads' ? table.heads.username || 'Host' : table.tails.username || 'Player 2';
      table.chat.push({
        id: crypto.randomBytes(5).toString('hex'),
        username: 'SYSTEM',
        text: `Both players agreed to Play Again! Match #${table.matchNumber} (${nextStarterName} goes first) — ready up to start.`,
        isSystem: true,
        ts: Date.now(),
      });
      if (table.chat.length > 50) table.chat.shift();
    }
    syncMiniGameTable(table.tableId);
    botsEngine.onMiniGameTableUpdated(table.tableId);
  });

  // ===== ROOM-SCOPED /GC CHALLENGE ANSWER SUBMISSION =====
  socket.on('giveaway:submit_answer', async (payload?: { challengeId?: string; answer?: string }) => {
    const uname = (socket as typeof socket & { username?: string }).username;
    if (!uname) return;
    const u = store.userByUsername(uname);
    if (!u || u.banned) return;
    const challengeId = String(payload?.challengeId || '').trim();
    const answer = String(payload?.answer || '').trim().slice(0, 64);
    if (!challengeId || !answer) return;

    let foundRoomKey: string | null = null;
    let foundEntry: { challenge: ServerGiveawayChallenge; timer: ReturnType<typeof setTimeout> } | null = null;
    for (const [rKey, entry] of activeGiveawaysByRoom.entries()) {
      if (entry.challenge.id === challengeId) {
        foundRoomKey = rKey;
        foundEntry = entry;
        break;
      }
    }
    if (!foundRoomKey || !foundEntry) {
      socket.emit('giveaway:wrong', { challengeId, message: 'This challenge has already been claimed or expired.' });
      return;
    }

    const { challenge, timer } = foundEntry;
    if (challenge.claimedBy || challenge.expiresAt < Date.now()) {
      clearTimeout(timer);
      activeGiveawaysByRoom.delete(foundRoomKey);
      socket.emit('giveaway:closed', { challengeId, expired: true, itemName: challenge.item.name });
      return;
    }
    if (!isSocketInGiveawayRoom(socket.id, challenge.roomKey)) {
      socket.emit('giveaway:wrong', { challengeId, message: 'Only players currently inside that room can answer!' });
      return;
    }
    if (!isChallengeAnswerCorrect(challenge, answer)) {
      socket.emit('giveaway:wrong', { challengeId, message: 'Incorrect answer — try again!' });
      return;
    }

    challenge.claimedBy = uname;
    clearTimeout(timer);
    activeGiveawaysByRoom.delete(foundRoomKey);

    const granted = store.grantItemToPlayer(uname, challenge.item.kind, challenge.item.id, 1);
    if ('error' in granted) {
      socket.emit('giveaway:wrong', { challengeId, message: granted.error || 'Could not grant reward.' });
      return;
    }
    await store.flushPendingSave();
    pushUpdatedUserToSockets(granted.user.username, granted.user);
    syncUserIntoLiveWorld(granted.user.username);

    const target = foundRoomKey === 'global' ? io : io.to(foundRoomKey);
    target.emit('giveaway:closed', {
      challengeId: challenge.id,
      winnerUsername: granted.user.username,
      itemName: challenge.item.name,
      expired: false,
    });
    broadcastRoomNoticeOnly(
      foundRoomKey,
      `🎉 ${granted.user.username} solved the ${challenge.categoryLabel} and won "${challenge.item.name}"!`,
    );
  });

  // ---------- LIVE BIDDING WARS SOCKET HANDLERS ----------
  socket.on('bidding:join', () => {
    const uname = onlineUsers.get(socket.id);
    if (!uname) return;
    biddingUsers.set(socket.id, uname);
    socket.join('bidding');
    const u = store.userByUsername(uname);
    const st = store.getBiddingState(biddingUsers.size);
    if (isStaffRank(u?.rank)) {
      socket.emit('bidding:state', st);
    } else {
      socket.emit('bidding:state', {
        ...st,
        chat: st.chat.filter(m => m.isSystem).slice(-1),
      });
    }
    socket.to('bidding').emit('bidding:state', st);
    broadcastRoomCounts();
    for (const fName of u?.friends || []) {
      for (const fSid of findSocketsByUsername(fName)) {
        io.to(fSid).emit('friends:updated');
      }
    }
  });

  socket.on('bidding:leave', () => {
    if (biddingUsers.has(socket.id)) {
      biddingUsers.delete(socket.id);
      socket.leave('bidding');
      io.to('bidding').emit('bidding:state', store.getBiddingState(biddingUsers.size));
      broadcastRoomCounts();
    }
  });

  socket.on('bidding:bid', async (payload: { amount?: number }) => {
    const uname = onlineUsers.get(socket.id);
    if (!uname) {
      socket.emit('bidding:error', { message: 'Sign in required to bid.' });
      return;
    }
    const r = store.placeAuctionBid(uname, Number(payload?.amount || 0), biddingUsers.size);
    if ('error' in r) {
      socket.emit('bidding:error', { message: r.error });
      return;
    }
    await store.flushPendingSave();
    for (const [uName, pub] of Object.entries(r.updatedUsers)) {
      pushUpdatedUserToSockets(uName, pub);
    }
    if (r.outbidUsername && r.outbidUsername.toLowerCase() !== uname.toLowerCase()) {
      for (const sid of findSocketsByUsername(r.outbidUsername)) {
        io.to(sid).emit('bidding:outbid', {
          byUsername: uname,
          newBid: r.state.currentBid,
          itemName: r.state.item.name,
        });
      }
    }
    if (r.overtimeExtended) {
      io.to('bidding').emit('bidding:overtime', { endsAt: r.state.endsAt });
    }
    io.to('bidding').emit('bidding:state', r.state);
  });

  socket.on('bidding:chat', (payload: { text?: string }) => {
    const uname = onlineUsers.get(socket.id);
    if (!uname) return;
    const muteStatus = store.checkUserMute(uname);
    if (muteStatus.muted) {
      socket.emit('bidding:error', { message: 'You are muted.' });
      return;
    }
    const r = store.addAuctionChatMessage(uname, String(payload?.text || ''), biddingUsers.size);
    if ('error' in r) return;
    const sender = store.userByUsername(uname);
    store.recordChatLog({
      room: 'bidding',
      username: uname,
      rank: sender?.rank,
      text: String(payload?.text || '').trim().slice(0, 200),
      isAdmin: isStaffRank(sender?.rank),
    });
    io.to('bidding').emit('bidding:state', r.state);
  });

  socket.on(
    'player:activity',
    (payload: {
      screen?: string;
      phase?: string;
      score?: number;
      boxjumps?: number;
      gold?: number;
      blue?: number;
      round?: number;
      maxRounds?: number;
      opponent?: string;
      wagerText?: string;
      pingMs?: number;
    }) => {
      const screen = String(payload?.screen || '').trim().toLowerCase().slice(0, 32);
      if (screen) socketPlayerScreen.set(socket.id, screen);
      else socketPlayerScreen.delete(socket.id);
      const prev = socketPlayerMeta.get(socket.id);
      const uname = onlineUsers.get(socket.id);
      const pingVal = Number.isFinite(Number(payload?.pingMs))
        ? Math.max(0, Math.min(9999, Math.round(Number(payload?.pingMs))))
        : prev?.pingMs ?? socketPingMs.get(socket.id);
      if (Number.isFinite(Number(payload?.pingMs))) {
        socketPingMs.set(socket.id, pingVal as number);
      }
      const nextPhase = typeof payload?.phase === 'string' ? payload.phase.slice(0, 24) : prev?.phase;
      socketPlayerMeta.set(socket.id, {
        screen: screen || prev?.screen || 'menu',
        phase: nextPhase,
        score: Number.isFinite(Number(payload?.score)) ? Math.floor(Number(payload.score)) : prev?.score,
        boxjumps: Number.isFinite(Number(payload?.boxjumps)) ? Math.floor(Number(payload.boxjumps)) : prev?.boxjumps,
        gold: Number.isFinite(Number(payload?.gold)) ? Math.floor(Number(payload.gold)) : prev?.gold,
        blue: Number.isFinite(Number(payload?.blue)) ? Math.floor(Number(payload.blue)) : prev?.blue,
        round: Number.isFinite(Number(payload?.round)) ? Math.floor(Number(payload.round)) : prev?.round,
        maxRounds: Number.isFinite(Number(payload?.maxRounds)) ? Math.floor(Number(payload.maxRounds)) : prev?.maxRounds,
        opponent: typeof payload?.opponent === 'string' ? payload.opponent.slice(0, 40) : prev?.opponent,
        wagerText: typeof payload?.wagerText === 'string' ? payload.wagerText.slice(0, 80) : prev?.wagerText,
        pingMs: pingVal,
        updatedAt: Date.now(),
      });
      if (uname && screen && screen !== prev?.screen) {
        const pretty: Record<string, string> = {
          menu: 'Returned to Main Menu',
          single: 'Entered Singleplayer',
          multi: 'Entered Multiplayer',
          inventory: 'Opened Inventory',
          marketplace: 'Visited Marketplace',
          shop: 'Visited Shop',
          world: 'Entered Open World',
          crews: 'Opened Run Crews',
          casino: 'Visited Casino',
          leaderboard: 'Viewed Leaderboards',
          missions: 'Checked Daily Missions',
          replay: 'Watching Replays',
        };
        recordPlayerEvent(uname, pretty[screen] || `Switched to ${screen}`);
      }
      if (screen && (screen !== prev?.screen || nextPhase !== prev?.phase)) {
        broadcastDevPlayersList();
      }
    },
  );

  socket.on('player:event', (payload: { text?: string }) => {
    const uname = onlineUsers.get(socket.id);
    if (!uname) return;
    const text = String(payload?.text || '').trim().slice(0, 120);
    if (!text) return;
    recordPlayerEvent(uname, text);
    broadcastDevPlayersList();
  });

  socket.on('player:ping', (sentAt?: number, ack?: (serverTime: number) => void) => {
    if (typeof ack === 'function') {
      ack(Date.now());
    }
    if (typeof sentAt === 'number' && Number.isFinite(sentAt)) {
      const approx = Math.max(0, Math.min(9999, Math.round(Date.now() - sentAt)));
      if (approx < 5000) socketPingMs.set(socket.id, approx);
    }
  });

  socket.on('disconnect', () => {
    const leavingUsername = onlineUsers.get(socket.id);
    onlineUsers.delete(socket.id);
    socketConnectedAt.delete(socket.id);
    socketSessionTokens.delete(socket.id);
    socketPlayerScreen.delete(socket.id);
    socketPlayerMeta.delete(socket.id);
    socketPingMs.delete(socket.id);
    devMonitorSockets.delete(socket.id);
    broadcastDevPlayersList();
    socketIps.delete(socket.id);
    if (biddingUsers.delete(socket.id)) {
      io.to('bidding').emit('bidding:state', store.getBiddingState(biddingUsers.size));
    }
    if (leavingUsername) {
      if (findSocketsByUsername(leavingUsername).length === 0) {
        onlinePlaytimeSeconds.delete(leavingUsername.toLowerCase());
        onlineMinuteAccSeconds.delete(leavingUsername.toLowerCase());
      }
      const lu = store.userByUsername(leavingUsername);
      for (const fName of lu?.friends || []) {
        for (const fSid of findSocketsByUsername(fName)) {
          io.to(fSid).emit('friends:updated');
        }
      }
    }
    const wp = worldPlayers.get(socket.id);
    releaseAtmLockForSocket(socket.id);
    if (wp) {
      refundBallRacePlayerIfLobby(wp.roomId, wp.username);
      removeSocketFromCoinFlip(socket.id, wp.roomId);
      worldPlayers.delete(socket.id);
      broadcastWorldState(wp.roomId);
    } else {
      removeSocketFromCoinFlip(socket.id);
    }
    leaveMiniGamePlaza(socket.id);
    removeFromMiniGameTable(socket.id);
    removeTraderFromMarketplace(socket.id);
    cancelTradesForSocket(socket.id, 'Player disconnected.');
    removeFromRaceLobby(socket.id);
    io.to('lobby').emit('online', {
      count: onlineUsers.size,
      players: [...onlineUsers.values()],
    });
    broadcastRoomCounts();
  });
});

// ---------- PREM SHOP, STRIPE CHECKOUT, LUCKY SPIN, MYSTERY PACKS & BLACKLIST ROUTES ----------
const pendingStripeSessions = new Map<
  string,
  { username: string; itemId: string; amountCents: number; currency: string; mode: 'test' | 'live'; isDemo: boolean; createdAt: number }
>();
const pendingCrewBoostSessions = new Map<
  string,
  { username: string; crewId: string; amount: number; isDemo: boolean; createdAt: number }
>();
const pendingPrankSessions = new Map<
  string,
  { username: string; targetUsername: string; effectId?: string; isDemo: boolean; createdAt: number }
>();
const consumedStripeSessions = new Set<string>();

function resolveClientOriginUrl(req: express.Request): string {
  const candidates = [
    String(req.headers.origin || '').trim(),
    String(process.env.APP_URL || '').trim(),
    `${req.protocol}://${req.get('host') || 'localhost:3000'}`,
  ];
  for (const cand of candidates) {
    if (!cand) continue;
    try {
      const parsed = new URL(cand);
      if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
        return `${parsed.protocol}//${parsed.host}`;
      }
    } catch {
      // skip invalid URL candidate
    }
  }
  return 'http://localhost:3000';
}

function renameLiveUsername(oldUsername: string, newUsername: string) {
  const oldLower = oldUsername.toLowerCase();
  for (const [sid, uname] of onlineUsers.entries()) {
    if (uname.toLowerCase() === oldLower) onlineUsers.set(sid, newUsername);
  }
  for (const [sid, wp] of worldPlayers.entries()) {
    if (wp.username.toLowerCase() === oldLower) {
      wp.username = newUsername;
      worldPlayers.set(sid, wp);
    }
  }
  for (const [sid, tr] of marketTraders.entries()) {
    if (tr.username.toLowerCase() === oldLower) {
      tr.username = newUsername;
      marketTraders.set(sid, tr);
    }
  }
  for (const [sid, mp] of miniGamePlazaPlayers.entries()) {
    if (mp.username.toLowerCase() === oldLower) {
      mp.username = newUsername;
      miniGamePlazaPlayers.set(sid, mp);
    }
  }
}

app.get('/api/prem/items', (_req, res) => {
  res.json({ items: store.getPremShopItems() });
});

app.get('/api/prem/config', (_req, res) => {
  res.json({ config: store.getPublicStripeConfig() });
});

app.post('/api/admin/stripe/config', requireAdmin, requireAdminPerm('tab_settings'), async (req, res) => {
  const actor = getAdminActor(req);
  const r = store.saveStripeConfig(actor, req.body || {});
  if ('error' in r) {
    res.status(400).json(r);
    return;
  }
  store.recordAdminAudit(
    'stripe.config',
    actor,
    `Updated Stripe Prem Shop settings (mode=${r.config.mode}, enabled=${r.config.enabled}, currency=${r.config.currency})`,
  );
  await commitAdminMutation(res);
  if (!res.headersSent) res.json(r);
});

app.post('/api/admin/prem/items', requireAdmin, requireAdminPerm('tab_settings'), async (req, res) => {
  const actor = getAdminActor(req);
  const r = store.savePremShopItem(actor, req.body);
  if ('error' in r) {
    res.status(400).json(r);
    return;
  }
  store.recordAdminAudit('prem.save_item', actor, `Saved Prem Shop item "${req.body?.name || req.body?.id || ''}"`);
  await commitAdminMutation(res);
  if (!res.headersSent) res.json(r);
});

app.delete('/api/admin/prem/items/:id', requireAdmin, requireAdminPerm('tab_settings'), async (req, res) => {
  const actor = getAdminActor(req);
  const r = store.deletePremShopItem(actor, req.params.id);
  if ('error' in r) {
    res.status(400).json(r);
    return;
  }
  store.recordAdminAudit('prem.delete_item', actor, `Deleted Prem Shop item "${req.params.id}"`);
  await commitAdminMutation(res);
  if (!res.headersSent) res.json(r);
});

app.post('/api/prem/stripe/create-session', requireAuth, async (req, res) => {
  const authUser = (req as express.Request & { authUser: UserProfile }).authUser;
  const itemId = String(req.body?.itemId || '').trim();
  const prem = store.getPremShopItemById(itemId);
  if (!prem) {
    res.status(404).json({ error: 'Prem shop bundle not found.' });
    return;
  }
  const cfg = store.getPublicStripeConfig();
  if (!cfg.enabled) {
    res.status(400).json({ error: 'Stripe Prem Shop checkout is currently disabled by Administrator.' });
    return;
  }

  const amountNum = Math.max(0.5, Number(prem.priceUsd || 1.99));
  const amountStr = amountNum.toFixed(2);
  const amountCents = Math.max(50, Math.round(amountNum * 100));
  const currency = (cfg.currency || 'USD').toLowerCase();
  const secretKey = String(process.env.STRIPE_SECRET_KEY || '').trim();

  // Prune stale pending checkout sessions (> 60 min)
  const cutoff = Date.now() - 60 * 60 * 1000;
  for (const [sid, s] of pendingStripeSessions.entries()) {
    if (s.createdAt < cutoff) pendingStripeSessions.delete(sid);
  }

  if (secretKey) {
    try {
      const originUrl = resolveClientOriginUrl(req);
      const params = new URLSearchParams();
      params.set('mode', 'payment');
      params.set('success_url', `${originUrl}/?stripe_session_id={CHECKOUT_SESSION_ID}&prem_item=${encodeURIComponent(prem.id)}`);
      params.set('cancel_url', `${originUrl}/?stripe_cancelled=1`);
      params.set('line_items[0][price_data][currency]', currency);
      params.set('line_items[0][price_data][product_data][name]', `${cfg.merchantLabel} — ${prem.name}`);
      if (prem.description) {
        params.set('line_items[0][price_data][product_data][description]', prem.description.slice(0, 200));
      }
      params.set('line_items[0][price_data][unit_amount]', String(amountCents));
      params.set('line_items[0][quantity]', '1');
      params.set('client_reference_id', `${authUser.username}:${prem.id}`);
      params.set('metadata[username]', authUser.username);
      params.set('metadata[itemId]', prem.id);

      const stripeRes = await fetch('https://api.stripe.com/v1/checkout/sessions', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${secretKey}`,
          'Content-Type': 'application/x-www-form-urlencoded',
        },
        body: params.toString(),
      });
      const stripeData = (await stripeRes.json().catch(() => ({}))) as {
        id?: string;
        url?: string;
        error?: { message?: string };
      };
      if (!stripeRes.ok || !stripeData.id) {
        res.status(502).json({ error: stripeData.error?.message || 'Stripe Checkout session creation failed.' });
        return;
      }
      pendingStripeSessions.set(stripeData.id, {
        username: authUser.username,
        itemId: prem.id,
        amountCents,
        currency: currency.toUpperCase(),
        mode: cfg.mode,
        isDemo: false,
        createdAt: Date.now(),
      });
      res.json({
        sessionId: stripeData.id,
        checkoutUrl: stripeData.url || '',
        mode: cfg.mode,
        isDemo: false,
        amountStr,
        currency: currency.toUpperCase(),
      });
      return;
    } catch (err) {
      res.status(502).json({ error: err instanceof Error ? err.message : 'Stripe API error.' });
      return;
    }
  }

  if (cfg.mode === 'live') {
    res.status(400).json({ error: 'Stripe Live mode requires server STRIPE_SECRET_KEY environment variable.' });
    return;
  }

  const demoSessionId = `STRIPE-TEST-${crypto.randomBytes(6).toString('hex').toUpperCase()}`;
  pendingStripeSessions.set(demoSessionId, {
    username: authUser.username,
    itemId: prem.id,
    amountCents,
    currency: currency.toUpperCase(),
    mode: 'test',
    isDemo: true,
    createdAt: Date.now(),
  });
  res.json({
    sessionId: demoSessionId,
    checkoutUrl: '',
    mode: 'test',
    isDemo: true,
    amountStr,
    currency: currency.toUpperCase(),
  });
});

app.post('/api/prem/stripe/verify-session', requireAuth, async (req, res) => {
  const authUser = (req as express.Request & { authUser: UserProfile }).authUser;
  const sessionId = String(req.body?.sessionId || '').trim();
  if (!sessionId) {
    res.status(400).json({ error: 'Missing Stripe sessionId.' });
    return;
  }
  if (consumedStripeSessions.has(sessionId)) {
    res.status(400).json({ error: 'This Stripe Checkout session has already been claimed.' });
    return;
  }

  const pending = pendingStripeSessions.get(sessionId);
  let targetItemId = '';
  let isDemo = false;

  if (pending?.isDemo) {
    if (pending.username.toLowerCase() !== authUser.username.toLowerCase()) {
      res.status(403).json({ error: 'Unauthorized Stripe test session.' });
      return;
    }
    const cfg = store.getPublicStripeConfig();
    if (cfg.mode !== 'test') {
      res.status(400).json({ error: 'Test checkout sessions are disabled in Live mode.' });
      return;
    }
    targetItemId = pending.itemId;
    isDemo = true;
  } else {
    const secretKey = String(process.env.STRIPE_SECRET_KEY || '').trim();
    if (!secretKey) {
      res.status(400).json({ error: 'Server STRIPE_SECRET_KEY is missing or session is invalid.' });
      return;
    }
    try {
      const stripeRes = await fetch(`https://api.stripe.com/v1/checkout/sessions/${encodeURIComponent(sessionId)}`, {
        method: 'GET',
        headers: {
          Authorization: `Bearer ${secretKey}`,
        },
      });
      const stripeData = (await stripeRes.json().catch(() => ({}))) as {
        id?: string;
        payment_status?: string;
        status?: string;
        amount_total?: number;
        metadata?: { username?: string; itemId?: string };
        error?: { message?: string };
      };
      if (!stripeRes.ok || !stripeData.id) {
        res.status(400).json({ error: stripeData.error?.message || 'Unable to verify Stripe session.' });
        return;
      }
      if (stripeData.payment_status !== 'paid') {
        res.status(400).json({
          error: `Stripe payment not completed yet (status: ${stripeData.payment_status || stripeData.status || 'unpaid'}).`,
        });
        return;
      }
      const ownerMeta = String(stripeData.metadata?.username || pending?.username || '').trim();
      if (!ownerMeta || ownerMeta.toLowerCase() !== authUser.username.toLowerCase()) {
        res.status(403).json({ error: 'This Stripe session does not belong to your account.' });
        return;
      }
      targetItemId = String(stripeData.metadata?.itemId || pending?.itemId || '').trim();
    } catch (err) {
      res.status(502).json({ error: err instanceof Error ? err.message : 'Stripe verification failed.' });
      return;
    }
  }

  if (!targetItemId) {
    res.status(400).json({ error: 'Missing Prem bundle reference in Stripe session.' });
    return;
  }

  pendingStripeSessions.delete(sessionId);
  consumedStripeSessions.add(sessionId);

  const r = store.purchasePremItem(authUser.username, targetItemId);
  if ('error' in r) {
    res.status(400).json(r);
    return;
  }
  await store.flushPendingSave();
  pushUpdatedUserToSockets(r.user.username, r.user);
  syncUserIntoLiveWorld(r.user.username);
  res.json({ ...r, sessionId, isDemo });
});

app.post('/api/prem/purchase', requireAuth, async (req, res) => {
  const authUser = (req as express.Request & { authUser: UserProfile }).authUser;
  const cfg = store.getPublicStripeConfig();
  const secretKey = String(process.env.STRIPE_SECRET_KEY || '').trim();
  if (!cfg.enabled) {
    res.status(400).json({ error: 'Prem Shop checkout is currently disabled.' });
    return;
  }
  if (cfg.mode === 'live' || secretKey) {
    res.status(400).json({ error: 'Use Stripe Checkout to complete this purchase.' });
    return;
  }
  const itemId = String(req.body?.itemId || '');
  const r = store.purchasePremItem(authUser.username, itemId);
  if ('error' in r) {
    res.status(400).json(r);
    return;
  }
  await store.flushPendingSave();
  pushUpdatedUserToSockets(r.user.username, r.user);
  syncUserIntoLiveWorld(r.user.username);
  res.json(r);
});

app.post('/api/spin-wheel', requireAuth, async (req, res) => {
  const authUser = (req as express.Request & { authUser: UserProfile }).authUser;
  const r = store.spinLuckyWheel(authUser.username);
  if ('error' in r) {
    res.status(400).json(r);
    return;
  }
  await store.flushPendingSave();
  pushUpdatedUserToSockets(r.user.username, r.user);
  syncUserIntoLiveWorld(r.user.username);
  res.json(r);
});

app.get('/api/admin/lucky-spin/config', requireAdmin, requireAnyAdminPerm(['tab_settings', 'tab_items']), (_req, res) => {
  res.json({ segments: store.getWheelSegmentsConfig() });
});

app.post('/api/admin/lucky-spin/config', requireAdmin, requireAnyAdminPerm(['tab_settings', 'tab_items']), async (req, res) => {
  const actor = getAdminActor(req);
  const r = store.saveWheelSegmentsConfig(req.body?.segments);
  if ('error' in r) {
    res.status(400).json(r);
    return;
  }
  store.recordAdminAudit('lucky_spin.config', actor, `Updated Daily Lucky Spin wheel (${r.segments.length} slices)`);
  io.emit('catalog:sync', r.catalog);
  await commitAdminMutation(res);
  if (!res.headersSent) res.json(r);
});

app.get('/api/admin/analytics', requireAdmin, (req, res) => {
  const days = Math.max(7, Math.min(90, Number(req.query.days) || 30));
  res.json(store.getAdminAnalytics(days));
});

app.get('/api/admin/mystery-pack/pool', requireAdmin, requireAnyAdminPerm(['tab_settings', 'tab_items']), (_req, res) => {
  res.json({ pool: store.getMysteryPackPoolConfig() });
});

app.post('/api/admin/mystery-pack/pool', requireAdmin, requireAnyAdminPerm(['tab_settings', 'tab_items']), async (req, res) => {
  const actor = getAdminActor(req);
  const r = store.saveMysteryPackPoolConfig(req.body?.pool || req.body);
  if ('error' in r) {
    res.status(400).json(r);
    return;
  }
  store.recordAdminAudit(
    'mystery_pack.pool',
    actor,
    `Updated Mystery Pack drop pool (mode=${r.pool.mode}, entries=${r.pool.entries.length})`,
  );
  io.emit('catalog:sync', r.catalog);
  await commitAdminMutation(res);
  if (!res.headersSent) res.json(r);
});

app.get('/api/admin/mystery-packs', requireAdmin, requireAnyAdminPerm(['tab_settings', 'tab_items']), (_req, res) => {
  res.json({ packs: store.getMysteryPacksConfig(), categories: MYSTERY_PACK_CATEGORIES });
});

app.post('/api/admin/mystery-packs', requireAdmin, requireAnyAdminPerm(['tab_settings', 'tab_items']), async (req, res) => {
  const actor = getAdminActor(req);
  const r = store.saveMysteryPackDef(actor, req.body?.pack || req.body);
  if ('error' in r) {
    res.status(400).json(r);
    return;
  }
  store.recordAdminAudit(
    'mystery_pack.save',
    actor,
    `Saved Mystery Pack "${r.pack.name}" (${r.pack.category}, mode=${r.pack.poolMode}, entries=${r.pack.entries.length})`,
  );
  io.emit('catalog:sync', r.catalog);
  await commitAdminMutation(res);
  if (!res.headersSent) res.json(r);
});

app.delete('/api/admin/mystery-packs/:id', requireAdmin, requireAnyAdminPerm(['tab_settings', 'tab_items']), async (req, res) => {
  const actor = getAdminActor(req);
  const r = store.deleteMysteryPackDef(actor, req.params.id);
  if ('error' in r) {
    res.status(400).json(r);
    return;
  }
  store.recordAdminAudit('mystery_pack.delete', actor, `Deleted Mystery Pack "${req.params.id}"`);
  io.emit('catalog:sync', r.catalog);
  await commitAdminMutation(res);
  if (!res.headersSent) res.json(r);
});

app.get('/api/admin/blacklist', requireAdmin, requireAnyAdminPerm(['tab_settings', 'tab_items']), (_req, res) => {
  res.json({ blacklistedTradeIds: store.getBlacklistedTradeIds() });
});

app.post('/api/admin/blacklist', requireAdmin, requireAnyAdminPerm(['tab_settings', 'tab_items']), async (req, res) => {
  const actor = getAdminActor(req);
  const r = Array.isArray(req.body?.blacklistedTradeIds)
    ? store.setBlacklistedTradeIds(req.body.blacklistedTradeIds)
    : store.toggleBlacklistedTradeId(String(req.body?.kind || ''), String(req.body?.id || ''), req.body?.blacklisted);
  if ('error' in r) {
    res.status(400).json(r);
    return;
  }
  store.recordAdminAudit(
    'blacklist.update',
    actor,
    `Updated Trade Blacklist (${r.blacklistedTradeIds.length} blocked items)`,
  );
  io.emit('catalog:sync', r.catalog);
  await commitAdminMutation(res);
  if (!res.headersSent) res.json(r);
});

app.post('/api/admin/players/:username/update', requireAdmin, requireAdminPerm('tab_players'), async (req, res) => {
  const ctx = getAdminCtx(req);
  const target = req.params.username;
  const existing = store.resolvePlayer(target);
  if (existing && !canCtxAffectTarget(ctx, existing.rank)) {
    res.status(403).json({ error: 'Insufficient rank: cannot edit a player of equal or higher rank.' });
    return;
  }

  const reqRank = req.body?.rank;
  const changingRankOrPerms =
    (reqRank !== undefined && existing && reqRank !== existing.rank) ||
    req.body?.adminPermissions !== undefined;
  const safePayload: Record<string, unknown> = { ...(req.body || {}) };
  delete safePayload.adminPasscode;

  if (changingRankOrPerms) {
    if (!ctx.isMaster && !isSuperStaffRank(ctx.rank)) {
      res.status(403).json({ error: 'Only Owner or Master Admin can assign ranks or Admin permissions.' });
      return;
    }
    const limit = checkAdminRateLimit(req);
    if (limit.blocked) {
      res.status(429).json({ error: `Too many failed password attempts. Try again in ${limit.retryMin} minute(s).` });
      return;
    }
    const passcode = String(req.body?.adminPasscode || '');
    const passcodeOk = passcode ? await store.verifyAdminPasscodeAsync(passcode) : false;
    if (!passcodeOk) {
      recordAdminAuthFailure(req);
      res.status(403).json({
        error: 'Valid Master Admin Panel password is required to change ranks or permissions.',
      });
      return;
    }
    clearAdminAuthFailures(req);
  } else {
    delete safePayload.rank;
    delete safePayload.adminPermissions;
  }

  const actor = getAdminActor(req);
  const r = store.adminUpdatePlayerProfile(actor, target, safePayload);
  if ('error' in r) {
    res.status(400).json(r);
    return;
  }
  if (r.renamed && r.oldUsername) {
    renameLiveUsername(r.oldUsername, r.user.username);
  }
  store.recordAdminAudit('player.update_full', actor, `Admin ${actor} updated full profile for ${r.user.username}`, r.user.username);
  await commitAdminMutation(res);
  if (!res.headersSent) {
    pushUpdatedUserToSockets(r.user.username, r.user);
    syncUserIntoLiveWorld(r.user.username);
    res.json(r);
  }
});

// ---------- ADMIN RUN CREWS & BIDDING WARS ROUTES ----------
app.get('/api/admin/crews', requireAdmin, requireAdminPerm('tab_crews'), (_req, res) => {
  res.json(store.adminListCrews());
});

app.post('/api/admin/crews/update', requireAdmin, requireAdminPerm('tab_crews'), async (req, res) => {
  const actor = getAdminActor(req);
  const crewId = String(req.body?.crewId || '');
  const r = store.adminUpdateCrew(crewId, req.body?.patch || {});
  if ('error' in r) {
    res.status(400).json(r);
    return;
  }
  store.recordAdminAudit('crew.update', actor, `Updated Run Crew ${crewId}`);
  await commitAdminMutation(res);
  if (!res.headersSent) {
    for (const u of r.updatedUsers || []) {
      pushUpdatedUserToSockets(u.username, u);
    }
    io.emit('crews:updated');
    res.json(r);
  }
});

app.post('/api/admin/crews/boost', requireAdmin, requireAdminPerm('tab_crews'), async (req, res) => {
  const actor = getAdminActor(req);
  const crewId = String(req.body?.crewId || '');
  const r = store.adminBoostCrew(crewId, actor, {
    addBoosts: typeof req.body?.addBoosts === 'number' ? req.body.addBoosts : undefined,
    exactBoostCount: typeof req.body?.exactBoostCount === 'number' ? req.body.exactBoostCount : undefined,
  });
  if ('error' in r) {
    res.status(400).json(r);
    return;
  }
  store.recordAdminAudit('crew.boost', actor, `Adjusted boosts for Crew ${crewId}`);
  await commitAdminMutation(res);
  if (!res.headersSent) {
    io.emit('crews:updated');
    res.json(r);
  }
});

app.post('/api/admin/crews/delete', requireAdmin, requireAdminPerm('tab_crews'), async (req, res) => {
  const actor = getAdminActor(req);
  const crewId = String(req.body?.crewId || '');
  const r = store.adminDeleteCrew(crewId);
  if ('error' in r) {
    res.status(400).json(r);
    return;
  }
  store.recordAdminAudit('crew.delete', actor, `Deleted Run Crew ${crewId}`);
  await commitAdminMutation(res);
  if (!res.headersSent) {
    for (const u of r.updatedUsers || []) {
      pushUpdatedUserToSockets(u.username, u);
    }
    io.emit('crews:updated');
    res.json(r);
  }
});

app.get('/api/admin/bidding', requireAdmin, requireAdminPerm('tab_bidding'), (_req, res) => {
  res.json(store.adminGetBiddingDashboard(biddingUsers.size));
});

app.post('/api/admin/bidding/config', requireAdmin, requireAdminPerm('tab_bidding'), async (req, res) => {
  const actor = getAdminActor(req);
  const r = store.adminSaveBiddingConfig(actor, req.body || {});
  if ('error' in r) {
    res.status(400).json(r);
    return;
  }
  store.recordAdminAudit('bidding.config', actor, `Updated Live Bidding approved pool & mode (${r.config.mode})`);
  await commitAdminMutation(res);
  if (!res.headersSent) {
    io.to('bidding').emit('bidding:state', r.state);
    res.json(r);
  }
});

app.post('/api/admin/bidding/queue', requireAdmin, requireAdminPerm('tab_bidding'), async (req, res) => {
  const actor = getAdminActor(req);
  const launchNow = Boolean(req.body?.launchNow);
  const r = store.adminQueueOrLaunchBiddingLot(
    actor,
    {
      kind: req.body?.kind,
      itemId: req.body?.itemId,
      startingBid: req.body?.startingBid,
      minIncrement: req.body?.minIncrement,
      durationMinutes: req.body?.durationMinutes,
      description: req.body?.description,
    },
    launchNow,
    biddingUsers.size,
  );
  if ('error' in r) {
    res.status(400).json(r);
    return;
  }
  store.recordAdminAudit(
    launchNow ? 'bidding.launch' : 'bidding.queue',
    actor,
    `${launchNow ? 'Launched immediate' : 'Queued'} auction lot ${req.body?.kind}:${req.body?.itemId}`,
  );
  await commitAdminMutation(res);
  if (!res.headersSent) {
    if (r.refundedUser) {
      pushUpdatedUserToSockets(r.refundedUser.username, r.refundedUser);
    }
    io.to('bidding').emit('bidding:state', r.state);
    res.json(r);
  }
});

app.post('/api/admin/bidding/action', requireAdmin, requireAdminPerm('tab_bidding'), async (req, res) => {
  const actor = getAdminActor(req);
  const action = String(req.body?.action || '') as 'award_now' | 'cancel_refund' | 'remove_queue';
  const targetId = typeof req.body?.targetId === 'string' ? req.body.targetId : undefined;
  const r = store.adminControlAuction(action, targetId, biddingUsers.size);
  store.recordAdminAudit('bidding.action', actor, `Admin Bidding action: ${action}`);
  await commitAdminMutation(res);
  if (!res.headersSent) {
    if (r.updatedUser) {
      pushUpdatedUserToSockets(r.updatedUser.username, r.updatedUser);
    }
    if (r.endedResult?.winnerUsername) {
      io.to('bidding').emit('bidding:won', {
        winnerUsername: r.endedResult.winnerUsername,
        finalBid: r.endedResult.finalBid,
        itemName: r.endedResult.item?.name || 'Auction Lot',
      });
    }
    io.to('bidding').emit('bidding:state', r.state);
    res.json(r);
  }
});

// ---------- PRANKS ("ПАКОСТИ") ROUTES ----------
function dispatchPrankHit(
  fromUsername: string,
  targetUsername: string,
  paidWith: 'bc' | 'stripe',
  requestedEffectId?: string,
): PrankHitPayload {
  const fromUser = store.userByUsername(fromUsername);
  const picked = requestedEffectId ? PRANK_EFFECTS.find(e => e.id === requestedEffectId) : undefined;
  const eff = picked || PRANK_EFFECTS[Math.floor(Math.random() * PRANK_EFFECTS.length)];
  const payload: PrankHitPayload = {
    id: `prank_${crypto.randomBytes(5).toString('hex')}`,
    effectId: eff.id,
    effectName: eff.name,
    fromUsername,
    fromSkin: fromUser?.skin,
    targetUsername,
    paidWith,
    durationMs: 13_500,
    ts: Date.now(),
  };
  const targets = findSocketsByUsername(targetUsername);
  for (const sid of targets) {
    io.to(sid).emit('prank:hit', payload);
  }
  store.recordChatLog({
    room: 'global',
    username: 'PRANK',
    text: `${fromUsername} pranked ${targetUsername} with ${eff.name}!`,
    isSystem: true,
  });
  return payload;
}

app.post('/api/prank/send', requireAuth, async (req, res) => {
  const user = (req as express.Request & { authUser: NonNullable<ReturnType<typeof store.userByToken>> }).authUser;
  const targetUsername = String(req.body?.targetUsername || '').trim();
  const effectId = req.body?.effectId ? String(req.body.effectId).trim() : undefined;
  if (!targetUsername) {
    res.status(400).json({ error: 'Target player is required.' });
    return;
  }
  if (targetUsername.toLowerCase() === user.username.toLowerCase()) {
    res.status(400).json({ error: 'You cannot prank yourself!' });
    return;
  }
  const targetUser = store.userByUsername(targetUsername);
  if (!targetUser) {
    res.status(404).json({ error: 'Target player not found.' });
    return;
  }
  if (findSocketsByUsername(targetUser.username).length === 0) {
    res.status(400).json({ error: `${targetUser.username} is currently offline. Pranks work on online players!` });
    return;
  }
  const charge = store.chargePrankBlueCoins(user.username, 1000);
  if ('error' in charge) {
    res.status(400).json(charge);
    return;
  }
  await store.flushPendingSave();
  pushUpdatedUserToSockets(user.username, charge.user);
  const prank = dispatchPrankHit(user.username, targetUser.username, 'bc', effectId);
  res.json({ success: true, user: charge.user, prank });
});

app.post('/api/prank/stripe-session', requireAuth, async (req, res) => {
  const user = (req as express.Request & { authUser: NonNullable<ReturnType<typeof store.userByToken>> }).authUser;
  const targetUsername = String(req.body?.targetUsername || '').trim();
  const effectId = req.body?.effectId ? String(req.body.effectId).trim() : undefined;
  if (!targetUsername || targetUsername.toLowerCase() === user.username.toLowerCase()) {
    res.status(400).json({ error: 'Choose another online player to prank.' });
    return;
  }
  const targetUser = store.userByUsername(targetUsername);
  if (!targetUser) {
    res.status(404).json({ error: 'Target player not found.' });
    return;
  }
  if (findSocketsByUsername(targetUser.username).length === 0) {
    res.status(400).json({ error: `${targetUser.username} is currently offline.` });
    return;
  }
  const cfg = store.getPublicStripeConfig();
  if (!cfg.enabled) {
    res.status(400).json({ error: 'Stripe Checkout is currently disabled by Administrator.' });
    return;
  }
  const amountCents = 100; // $1.00 USD
  const amountStr = '1.00';
  const currency = (cfg.currency || 'USD').toLowerCase();
  const secretKey = String(process.env.STRIPE_SECRET_KEY || '').trim();

  const cutoff = Date.now() - 60 * 60 * 1000;
  for (const [sid, s] of pendingPrankSessions.entries()) {
    if (s.createdAt < cutoff) pendingPrankSessions.delete(sid);
  }

  if (secretKey) {
    try {
      const originUrl = resolveClientOriginUrl(req);
      const params = new URLSearchParams();
      params.set('mode', 'payment');
      params.set('success_url', `${originUrl}/?prank_session_id={CHECKOUT_SESSION_ID}`);
      params.set('cancel_url', `${originUrl}/?prank_cancelled=1`);
      params.set('line_items[0][price_data][currency]', currency);
      params.set('line_items[0][price_data][product_data][name]', `Prank ${targetUser.username}`);
      params.set('line_items[0][price_data][unit_amount]', String(amountCents));
      params.set('line_items[0][quantity]', '1');
      params.set('client_reference_id', `prank:${user.username}:${targetUser.username}`);
      params.set('metadata[username]', user.username);
      params.set('metadata[targetUsername]', targetUser.username);
      if (effectId) params.set('metadata[effectId]', effectId);
      const stripeRes = await fetch('https://api.stripe.com/v1/checkout/sessions', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${secretKey}`,
          'Content-Type': 'application/x-www-form-urlencoded',
        },
        body: params.toString(),
      });
      const stripeData = (await stripeRes.json().catch(() => ({}))) as {
        id?: string;
        url?: string;
        error?: { message?: string };
      };
      if (!stripeRes.ok || !stripeData.id) {
        res.status(502).json({ error: stripeData.error?.message || 'Stripe Checkout session creation failed.' });
        return;
      }
      pendingPrankSessions.set(stripeData.id, {
        username: user.username,
        targetUsername: targetUser.username,
        effectId,
        isDemo: false,
        createdAt: Date.now(),
      });
      res.json({ sessionId: stripeData.id, checkoutUrl: stripeData.url || '', mode: cfg.mode, isDemo: false, amountStr, currency: currency.toUpperCase() });
      return;
    } catch (err) {
      res.status(502).json({ error: err instanceof Error ? err.message : 'Stripe API error.' });
      return;
    }
  }

  if (cfg.mode === 'live') {
    res.status(400).json({ error: 'Stripe Live mode requires server STRIPE_SECRET_KEY environment variable.' });
    return;
  }

  const demoSessionId = `PRANK-TEST-${crypto.randomBytes(6).toString('hex').toUpperCase()}`;
  pendingPrankSessions.set(demoSessionId, {
    username: user.username,
    targetUsername: targetUser.username,
    effectId,
    isDemo: true,
    createdAt: Date.now(),
  });
  res.json({ sessionId: demoSessionId, checkoutUrl: '', mode: 'test', isDemo: true, amountStr, currency: currency.toUpperCase() });
});

app.post('/api/prank/verify-stripe', requireAuth, async (req, res) => {
  const user = (req as express.Request & { authUser: NonNullable<ReturnType<typeof store.userByToken>> }).authUser;
  const sessionId = String(req.body?.sessionId || '').trim();
  const reqEffectId = req.body?.effectId ? String(req.body.effectId).trim() : undefined;
  if (!sessionId) {
    res.status(400).json({ error: 'Missing Stripe sessionId.' });
    return;
  }
  if (consumedStripeSessions.has(sessionId)) {
    res.status(400).json({ error: 'This prank session has already been used.' });
    return;
  }
  const pending = pendingPrankSessions.get(sessionId);
  let targetUsername = '';
  let effectId = reqEffectId || pending?.effectId;

  if (pending?.isDemo) {
    if (pending.username.toLowerCase() !== user.username.toLowerCase()) {
      res.status(403).json({ error: 'Unauthorized test session.' });
      return;
    }
    const cfg = store.getPublicStripeConfig();
    if (cfg.mode !== 'test') {
      res.status(400).json({ error: 'Test sessions disabled in Live mode.' });
      return;
    }
    targetUsername = pending.targetUsername;
  } else {
    const secretKey = String(process.env.STRIPE_SECRET_KEY || '').trim();
    if (!secretKey) {
      res.status(400).json({ error: 'Server STRIPE_SECRET_KEY is missing or session is invalid.' });
      return;
    }
    try {
      const stripeRes = await fetch(`https://api.stripe.com/v1/checkout/sessions/${encodeURIComponent(sessionId)}`, {
        method: 'GET',
        headers: { Authorization: `Bearer ${secretKey}` },
      });
      const stripeData = (await stripeRes.json().catch(() => ({}))) as {
        id?: string;
        payment_status?: string;
        metadata?: { username?: string; targetUsername?: string; effectId?: string };
        error?: { message?: string };
      };
      if (!stripeRes.ok || !stripeData.id) {
        res.status(400).json({ error: stripeData.error?.message || 'Unable to verify Stripe session.' });
        return;
      }
      if (stripeData.payment_status !== 'paid') {
        res.status(400).json({ error: `Stripe payment not completed (${stripeData.payment_status || 'unpaid'}).` });
        return;
      }
      const ownerMeta = String(stripeData.metadata?.username || pending?.username || '').trim();
      if (!ownerMeta || ownerMeta.toLowerCase() !== user.username.toLowerCase()) {
        res.status(403).json({ error: 'This Stripe session does not belong to your account.' });
        return;
      }
      targetUsername = String(stripeData.metadata?.targetUsername || pending?.targetUsername || '').trim();
      if (!effectId && stripeData.metadata?.effectId) effectId = String(stripeData.metadata.effectId).trim();
    } catch (err) {
      res.status(502).json({ error: err instanceof Error ? err.message : 'Stripe verification failed.' });
      return;
    }
  }
  if (!targetUsername) {
    res.status(400).json({ error: 'Target player missing from session.' });
    return;
  }
  consumedStripeSessions.add(sessionId);
  pendingPrankSessions.delete(sessionId);
  const prank = dispatchPrankHit(user.username, targetUsername, 'stripe', effectId);
  res.json({ success: true, prank });
});

// ---------- ADMIN AUTO-GIVEAWAY, CHAT LOGS & AVATAR FRAMES ----------
app.get('/api/admin/auto-giveaway', requireAdmin, (_req, res) => {
  res.json({
    config: store.getAutoGiveawayConfig(),
    onlineCount: getRealOnlinePlayerCount(),
  });
});

app.post('/api/admin/auto-giveaway', requireAdmin, async (req, res) => {
  const r = store.saveAutoGiveawayConfig(req.body || {});
  await store.flushPendingSave();
  res.json(r);
});

app.post('/api/admin/auto-giveaway/trigger', requireAdmin, (req, res) => {
  const force = Boolean(req.body?.force);
  const result = launchAutoGiveawayChallenge({ force, triggeredBy: getAdminActor(req) || 'Admin Event' });
  res.json(result);
});

app.get('/api/admin/chat-logs', requireAdmin, (req, res) => {
  const room = String(req.query?.room || '');
  const search = String(req.query?.search || '');
  const limit = Number(req.query?.limit || 250);
  res.json({ logs: store.getAdminChatLogs({ room, search, limit }) });
});

app.delete('/api/admin/chat-logs', requireAdmin, async (_req, res) => {
  const r = store.clearAdminChatLogs();
  await store.flushPendingSave();
  res.json(r);
});

app.get('/api/admin/avatar-frames', requireAdmin, (_req, res) => {
  res.json({ avatarFrames: store.adminGetAvatarFrames() });
});

app.post('/api/admin/avatar-frames', requireAdmin, async (req, res) => {
  const r = store.adminSaveAvatarFrame(req.body || {});
  if ('error' in r) {
    res.status(400).json(r);
    return;
  }
  await store.flushPendingSave();
  io.emit('catalog:sync', r.catalog);
  res.json(r);
});

app.delete('/api/admin/avatar-frames/:id', requireAdmin, async (req, res) => {
  const r = store.adminDeleteAvatarFrame(String(req.params?.id || ''));
  if ('error' in r) {
    res.status(400).json(r);
    return;
  }
  await store.flushPendingSave();
  io.emit('catalog:sync', r.catalog);
  res.json(r);
});

// ---------- STATIC / VITE MIDDLEWARE ----------
async function boot() {
  await store.init();
  botsEngine.start();

  if (process.env.NODE_ENV === 'production') {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.use((_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    if (process.env.DISABLE_HMR !== 'false') {
      process.env.DISABLE_HMR = 'true';
    }
    const hmrDisabled = process.env.DISABLE_HMR === 'true';
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: hmrDisabled ? false : undefined,
        ws: hmrDisabled ? false : undefined,
      },
      plugins: hmrDisabled
        ? [
            {
              name: 'disable-vite-hmr-client-ws',
              enforce: 'post',
              transform(code, id) {
                const normalizedId = id.replace(/\\/g, '/');
                if (normalizedId.endsWith('/vite/dist/client/client.mjs')) {
                  return {
                    code: code.replace(
                      'transport.connect(createHMRHandler(handleMessage));',
                      '/* HMR disabled: skipped WebSocket connect */'
                    ),
                    map: null,
                  };
                }
              },
            },
          ]
        : [],
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`Ball Run server listening on http://localhost:${PORT} (storage: ${store.getStorageMode()})`);
  });
}

const shutdown = async () => {
  await store.flushPendingSave();
  process.exit(0);
};
process.on('SIGTERM', () => {
  void shutdown();
});
process.on('SIGINT', () => {
  void shutdown();
});

boot();
