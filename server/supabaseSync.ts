import path from 'node:path';
import { Pool } from 'pg';

export type DbStorageMode = 'postgres' | 'supabase-rest' | 'memory-preview';

export interface StreakMetaRecord {
  currentStreak: number;
  longestStreak: number;
  lastLoginDate: string;
  lastClaimDate: string;
  totalClaims: number;
  claimedDays: number[];
  lastRewardSummary: string;
}

export interface ProfileRow {
  username_key: string;
  username: string;
  email: string;
  rank: string;
  is_guest: boolean;
  gold: number;
  blue: number;
  level: number;
  xp: number;
  best: number;
  games_played: number;
  rounds_won: number;
  rounds_lost: number;
  boxjumps: number;
  total_distance: number;
  total_earnings: number;
  skin: string;
  bg: string;
  equipped: Record<string, string>;
  owned_skins: string[];
  owned_items: Record<string, string[]>;
  owned_bgs: string[];
  item_counts: Record<string, number>;
  powerups: Record<string, number>;
  achievements: string[];
  dog: Record<string, unknown>;
  friends: string[];
  packs: number;
  wheel_spins: number;
  hide_inventory: boolean;
  banned: boolean;
  muted: boolean;
  raw_profile: Record<string, unknown>;
  created_at?: string;
  updated_at?: string;
}

export interface UserStreakRow {
  username_key: string;
  username: string;
  current_streak: number;
  longest_streak: number;
  last_login_date: string;
  last_claim_date: string;
  total_claims: number;
  claimed_days: number[];
  last_reward_summary: string;
  updated_at?: string;
}

export const SCHEMA_DDL = `
CREATE TABLE IF NOT EXISTS public.profiles (
  username_key TEXT PRIMARY KEY,
  username TEXT NOT NULL UNIQUE,
  email TEXT NOT NULL DEFAULT '',
  rank TEXT NOT NULL DEFAULT 'player',
  is_guest BOOLEAN NOT NULL DEFAULT FALSE,
  gold INTEGER NOT NULL DEFAULT 250,
  blue INTEGER NOT NULL DEFAULT 5,
  level INTEGER NOT NULL DEFAULT 1,
  xp INTEGER NOT NULL DEFAULT 0,
  best INTEGER NOT NULL DEFAULT 0,
  games_played INTEGER NOT NULL DEFAULT 0,
  rounds_won INTEGER NOT NULL DEFAULT 0,
  rounds_lost INTEGER NOT NULL DEFAULT 0,
  boxjumps INTEGER NOT NULL DEFAULT 0,
  total_distance INTEGER NOT NULL DEFAULT 0,
  total_earnings INTEGER NOT NULL DEFAULT 0,
  skin TEXT NOT NULL DEFAULT 'ember',
  bg TEXT NOT NULL DEFAULT 'default',
  equipped JSONB NOT NULL DEFAULT '{}'::jsonb,
  owned_skins JSONB NOT NULL DEFAULT '["ember"]'::jsonb,
  owned_items JSONB NOT NULL DEFAULT '{}'::jsonb,
  owned_bgs JSONB NOT NULL DEFAULT '["default"]'::jsonb,
  item_counts JSONB NOT NULL DEFAULT '{}'::jsonb,
  powerups JSONB NOT NULL DEFAULT '{}'::jsonb,
  achievements JSONB NOT NULL DEFAULT '[]'::jsonb,
  dog JSONB NOT NULL DEFAULT '{}'::jsonb,
  friends JSONB NOT NULL DEFAULT '[]'::jsonb,
  packs INTEGER NOT NULL DEFAULT 0,
  wheel_spins INTEGER NOT NULL DEFAULT 1,
  hide_inventory BOOLEAN NOT NULL DEFAULT FALSE,
  banned BOOLEAN NOT NULL DEFAULT FALSE,
  muted BOOLEAN NOT NULL DEFAULT FALSE,
  raw_profile JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_profiles_best ON public.profiles (best DESC);
CREATE INDEX IF NOT EXISTS idx_profiles_level ON public.profiles (level DESC);

CREATE TABLE IF NOT EXISTS public.user_streaks (
  username_key TEXT PRIMARY KEY REFERENCES public.profiles (username_key) ON DELETE CASCADE,
  username TEXT NOT NULL,
  current_streak INTEGER NOT NULL DEFAULT 1,
  longest_streak INTEGER NOT NULL DEFAULT 1,
  last_login_date TEXT NOT NULL DEFAULT '',
  last_claim_date TEXT NOT NULL DEFAULT '',
  total_claims INTEGER NOT NULL DEFAULT 0,
  claimed_days JSONB NOT NULL DEFAULT '[]'::jsonb,
  last_reward_summary TEXT NOT NULL DEFAULT '',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.sessions (
  token TEXT PRIMARY KEY,
  username TEXT NOT NULL DEFAULT '',
  data JSONB NOT NULL DEFAULT '{}'::jsonb,
  expires_at BIGINT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_sessions_expires_at ON public.sessions (expires_at);

CREATE TABLE IF NOT EXISTS public.game_kv (
  key TEXT PRIMARY KEY,
  data JSONB NOT NULL DEFAULT '{}'::jsonb,
  updated_at BIGINT NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS public.uploads (
  filename TEXT PRIMARY KEY,
  data_url TEXT NOT NULL,
  created_at BIGINT NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS public.admin_access (
  id TEXT PRIMARY KEY DEFAULT 'main',
  admin_passcode TEXT NOT NULL DEFAULT '',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO public.admin_access (id, admin_passcode)
VALUES ('main', '')
ON CONFLICT (id) DO NOTHING;
`;

function cleanNum(v: unknown, fallback = 0): number {
  const n = Number(v);
  return Number.isFinite(n) ? Math.floor(n) : fallback;
}

export function toProfileRow(ukey: string, u: Record<string, unknown>): ProfileRow {
  const nowIso = new Date().toISOString();
  const createdMs = Number(u.created) || Date.now();
  return {
    username_key: ukey.toLowerCase(),
    username: String(u.username || ukey),
    email: String(u.email || ''),
    rank: String(u.rank || 'player'),
    is_guest: Boolean(u.isGuest),
    gold: Math.max(0, cleanNum(u.gold, 250)),
    blue: Math.max(0, cleanNum(u.blue, 5)),
    level: Math.max(1, cleanNum(u.level, 1)),
    xp: Math.max(0, cleanNum(u.xp, 0)),
    best: Math.max(0, cleanNum(u.best, 0)),
    games_played: Math.max(0, cleanNum(u.gamesPlayed, 0)),
    rounds_won: Math.max(0, cleanNum(u.roundsWon, 0)),
    rounds_lost: Math.max(0, cleanNum(u.roundsLost, 0)),
    boxjumps: Math.max(0, cleanNum(u.boxjumps, 0)),
    total_distance: Math.max(0, cleanNum(u.totalDistance, 0)),
    total_earnings: Math.max(0, cleanNum(u.totalEarnings, 0)),
    skin: String(u.skin || 'ember'),
    bg: String(u.bg || 'default'),
    equipped: (u.equipped as Record<string, string>) || {},
    owned_skins: Array.isArray(u.ownedSkins) ? (u.ownedSkins as string[]) : ['ember'],
    owned_items: (u.ownedItems as Record<string, string[]>) || {},
    owned_bgs: Array.isArray(u.ownedBgs) ? (u.ownedBgs as string[]) : ['default'],
    item_counts: (u.itemCounts as Record<string, number>) || {},
    powerups: (u.powerups as Record<string, number>) || {},
    achievements: Array.isArray(u.achievements) ? (u.achievements as string[]) : [],
    dog: (u.dog as Record<string, unknown>) || { owned: [], equipped: 'none', name: 'Buddy', level: 1 },
    friends: Array.isArray(u.friends) ? (u.friends as string[]) : [],
    packs: Math.max(0, cleanNum(u.packs, 0)),
    wheel_spins: Math.max(0, cleanNum(u.wheelSpins, 1)),
    hide_inventory: Boolean(u.hideInventory),
    banned: Boolean(u.banned),
    muted: Boolean(u.muted),
    raw_profile: u,
    created_at: new Date(createdMs).toISOString(),
    updated_at: nowIso,
  };
}

export function toUserStreakRow(
  ukey: string,
  u: Record<string, unknown>,
  meta?: Partial<StreakMetaRecord>,
): UserStreakRow {
  const cur = Math.max(1, cleanNum(meta?.currentStreak ?? u.loginStreak, 1));
  const longest = Math.max(cur, cleanNum(meta?.longestStreak, cur));
  return {
    username_key: ukey.toLowerCase(),
    username: String(u.username || ukey),
    current_streak: cur,
    longest_streak: longest,
    last_login_date: String(meta?.lastLoginDate ?? u.lastLoginDate ?? ''),
    last_claim_date: String(meta?.lastClaimDate ?? u.lastStreakClaimDate ?? ''),
    total_claims: Math.max(0, cleanNum(meta?.totalClaims, 0)),
    claimed_days: Array.isArray(meta?.claimedDays) ? meta!.claimedDays : [],
    last_reward_summary: String(meta?.lastRewardSummary || ''),
    updated_at: new Date().toISOString(),
  };
}

export function hydrateUserFromRows<T extends object>(
  row: ProfileRow,
  streakRow?: UserStreakRow | null,
): { user: T; streakMeta: StreakMetaRecord } {
  const base = (row.raw_profile && typeof row.raw_profile === 'object' ? { ...row.raw_profile } : {}) as Record<
    string,
    unknown
  >;

  const merged: Record<string, unknown> = {
    ...base,
    username: row.username || base.username || row.username_key,
    email: typeof row.email === 'string' ? row.email : base.email || '',
    rank: row.rank || base.rank || 'player',
    isGuest: typeof row.is_guest === 'boolean' ? row.is_guest : Boolean(base.isGuest),
    gold: cleanNum(row.gold, cleanNum(base.gold, 250)),
    blue: cleanNum(row.blue, cleanNum(base.blue, 5)),
    level: Math.max(1, cleanNum(row.level, cleanNum(base.level, 1))),
    xp: Math.max(0, cleanNum(row.xp, cleanNum(base.xp, 0))),
    best: Math.max(0, cleanNum(row.best, cleanNum(base.best, 0))),
    gamesPlayed: Math.max(0, cleanNum(row.games_played, cleanNum(base.gamesPlayed, 0))),
    roundsWon: Math.max(0, cleanNum(row.rounds_won, cleanNum(base.roundsWon, 0))),
    roundsLost: Math.max(0, cleanNum(row.rounds_lost, cleanNum(base.roundsLost, 0))),
    boxjumps: Math.max(0, cleanNum(row.boxjumps, cleanNum(base.boxjumps, 0))),
    totalDistance: Math.max(0, cleanNum(row.total_distance, cleanNum(base.totalDistance, 0))),
    totalEarnings: Math.max(0, cleanNum(row.total_earnings, cleanNum(base.totalEarnings, 0))),
    skin: row.skin || (base.skin as string) || 'ember',
    bg: row.bg || (base.bg as string) || 'default',
    equipped: row.equipped && Object.keys(row.equipped).length > 0 ? row.equipped : base.equipped,
    ownedSkins: Array.isArray(row.owned_skins) && row.owned_skins.length > 0 ? row.owned_skins : base.ownedSkins,
    ownedItems: row.owned_items && Object.keys(row.owned_items).length > 0 ? row.owned_items : base.ownedItems,
    ownedBgs: Array.isArray(row.owned_bgs) && row.owned_bgs.length > 0 ? row.owned_bgs : base.ownedBgs,
    itemCounts: row.item_counts && Object.keys(row.item_counts).length > 0 ? row.item_counts : base.itemCounts,
    powerups: row.powerups && Object.keys(row.powerups).length > 0 ? row.powerups : base.powerups,
    achievements: Array.isArray(row.achievements) ? row.achievements : base.achievements || [],
    dog: row.dog && Object.keys(row.dog).length > 0 ? row.dog : base.dog,
    friends: Array.isArray(row.friends) ? row.friends : base.friends || [],
    packs: Math.max(0, cleanNum(row.packs, cleanNum(base.packs, 0))),
    wheelSpins: Math.max(0, cleanNum(row.wheel_spins, cleanNum(base.wheelSpins, 1))),
    hideInventory: typeof row.hide_inventory === 'boolean' ? row.hide_inventory : Boolean(base.hideInventory),
    banned: typeof row.banned === 'boolean' ? row.banned : Boolean(base.banned),
    muted: typeof row.muted === 'boolean' ? row.muted : Boolean(base.muted),
  };

  if (streakRow) {
    merged.loginStreak = Math.max(1, cleanNum(streakRow.current_streak, 1));
    merged.lastLoginDate = streakRow.last_login_date || (base.lastLoginDate as string) || '';
    merged.lastStreakClaimDate = streakRow.last_claim_date || (base.lastStreakClaimDate as string) || '';
  }

  const streakMeta: StreakMetaRecord = {
    currentStreak: Math.max(1, cleanNum(streakRow?.current_streak ?? merged.loginStreak, 1)),
    longestStreak: Math.max(
      Math.max(1, cleanNum(streakRow?.current_streak ?? merged.loginStreak, 1)),
      cleanNum(streakRow?.longest_streak, 1),
    ),
    lastLoginDate: String(streakRow?.last_login_date ?? merged.lastLoginDate ?? ''),
    lastClaimDate: String(streakRow?.last_claim_date ?? merged.lastStreakClaimDate ?? ''),
    totalClaims: Math.max(0, cleanNum(streakRow?.total_claims, merged.lastStreakClaimDate ? 1 : 0)),
    claimedDays: Array.isArray(streakRow?.claimed_days) ? streakRow!.claimed_days : [],
    lastRewardSummary: String(streakRow?.last_reward_summary || ''),
  };

  return { user: merged as T, streakMeta };
}

export function getSupabaseRestConfig(): { url: string; serviceKey: string } | null {
  const rawUrl = (process.env.SUPABASE_URL || '').trim().replace(/\/+$/, '');
  const serviceKey = (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
  if (!rawUrl || !serviceKey) return null;
  if (!/^https?:\/\//i.test(rawUrl)) return null;
  return { url: rawUrl, serviceKey };
}

export function getPostgresUrlFromEnv(): string {
  return (process.env.DATABASE_URL || process.env.SUPABASE_DB_URL || '').trim();
}

export function createPgPool(): Pool | null {
  const conn = getPostgresUrlFromEnv();
  if (!conn) return null;
  const isLocal = conn.includes('localhost') || conn.includes('127.0.0.1');
  return new Pool({
    connectionString: conn,
    ssl: isLocal ? false : { rejectUnauthorized: false },
    max: 10,
    idleTimeoutMillis: 30000,
    connectionTimeoutMillis: 12000,
  });
}

export async function ensurePgSchemaAndLegacyMigrate(pool: Pool): Promise<void> {
  await pool.query(SCHEMA_DDL);

  // If upgrading from earlier ballrun_* tables and profiles is still empty, migrate them seamlessly
  const countRes = await pool.query<{ cnt: string }>('SELECT COUNT(*)::text AS cnt FROM public.profiles');
  const existingProfiles = Number(countRes.rows[0]?.cnt || '0');
  if (existingProfiles > 0) return;

  const legacyUsersCheck = await pool.query<{ exists: string | null }>(
    `SELECT to_regclass('public.ballrun_users')::text AS exists`,
  );
  if (!legacyUsersCheck.rows[0]?.exists) return;

  const oldUsers = await pool.query<{ username_key: string; data: Record<string, unknown> }>(
    'SELECT username_key, data FROM public.ballrun_users',
  );
  for (const r of oldUsers.rows) {
    if (!r.username_key || !r.data) continue;
    const pRow = toProfileRow(r.username_key, r.data);
    const sRow = toUserStreakRow(r.username_key, r.data);
    await upsertProfileAndStreakPg(pool, pRow, sRow);
  }

  const oldKvCheck = await pool.query<{ exists: string | null }>(
    `SELECT to_regclass('public.ballrun_kv')::text AS exists`,
  );
  if (oldKvCheck.rows[0]?.exists) {
    await pool.query(`
      INSERT INTO public.game_kv (key, data, updated_at)
      SELECT key, data, updated_at FROM public.ballrun_kv
      ON CONFLICT (key) DO NOTHING
    `);
  }

  const oldUploadsCheck = await pool.query<{ exists: string | null }>(
    `SELECT to_regclass('public.ballrun_uploads')::text AS exists`,
  );
  if (oldUploadsCheck.rows[0]?.exists) {
    await pool.query(`
      INSERT INTO public.uploads (filename, data_url, created_at)
      SELECT filename, data_url, created_at FROM public.ballrun_uploads
      ON CONFLICT (filename) DO NOTHING
    `);
  }
}

export async function upsertProfileAndStreakPg(
  pool: { query: Pool['query'] },
  p: ProfileRow,
  s: UserStreakRow,
): Promise<void> {
  await pool.query(
    `INSERT INTO public.profiles (
      username_key, username, email, rank, is_guest,
      gold, blue, level, xp, best,
      games_played, rounds_won, rounds_lost, boxjumps, total_distance, total_earnings,
      skin, bg, equipped, owned_skins, owned_items, owned_bgs, item_counts,
      powerups, achievements, dog, friends, packs, wheel_spins, hide_inventory,
      banned, muted, raw_profile, created_at, updated_at
    ) VALUES (
      $1, $2, $3, $4, $5,
      $6, $7, $8, $9, $10,
      $11, $12, $13, $14, $15, $16,
      $17, $18, $19::jsonb, $20::jsonb, $21::jsonb, $22::jsonb, $23::jsonb,
      $24::jsonb, $25::jsonb, $26::jsonb, $27::jsonb, $28, $29, $30,
      $31, $32, $33::jsonb, $34::timestamptz, NOW()
    )
    ON CONFLICT (username_key) DO UPDATE SET
      username = EXCLUDED.username,
      email = EXCLUDED.email,
      rank = EXCLUDED.rank,
      is_guest = EXCLUDED.is_guest,
      gold = EXCLUDED.gold,
      blue = EXCLUDED.blue,
      level = EXCLUDED.level,
      xp = EXCLUDED.xp,
      best = EXCLUDED.best,
      games_played = EXCLUDED.games_played,
      rounds_won = EXCLUDED.rounds_won,
      rounds_lost = EXCLUDED.rounds_lost,
      boxjumps = EXCLUDED.boxjumps,
      total_distance = EXCLUDED.total_distance,
      total_earnings = EXCLUDED.total_earnings,
      skin = EXCLUDED.skin,
      bg = EXCLUDED.bg,
      equipped = EXCLUDED.equipped,
      owned_skins = EXCLUDED.owned_skins,
      owned_items = EXCLUDED.owned_items,
      owned_bgs = EXCLUDED.owned_bgs,
      item_counts = EXCLUDED.item_counts,
      powerups = EXCLUDED.powerups,
      achievements = EXCLUDED.achievements,
      dog = EXCLUDED.dog,
      friends = EXCLUDED.friends,
      packs = EXCLUDED.packs,
      wheel_spins = EXCLUDED.wheel_spins,
      hide_inventory = EXCLUDED.hide_inventory,
      banned = EXCLUDED.banned,
      muted = EXCLUDED.muted,
      raw_profile = EXCLUDED.raw_profile,
      updated_at = NOW()`,
    [
      p.username_key,
      p.username,
      p.email,
      p.rank,
      p.is_guest,
      p.gold,
      p.blue,
      p.level,
      p.xp,
      p.best,
      p.games_played,
      p.rounds_won,
      p.rounds_lost,
      p.boxjumps,
      p.total_distance,
      p.total_earnings,
      p.skin,
      p.bg,
      JSON.stringify(p.equipped),
      JSON.stringify(p.owned_skins),
      JSON.stringify(p.owned_items),
      JSON.stringify(p.owned_bgs),
      JSON.stringify(p.item_counts),
      JSON.stringify(p.powerups),
      JSON.stringify(p.achievements),
      JSON.stringify(p.dog),
      JSON.stringify(p.friends),
      p.packs,
      p.wheel_spins,
      p.hide_inventory,
      p.banned,
      p.muted,
      JSON.stringify(p.raw_profile),
      p.created_at || new Date().toISOString(),
    ],
  );

  await pool.query(
    `INSERT INTO public.user_streaks (
      username_key, username, current_streak, longest_streak,
      last_login_date, last_claim_date, total_claims, claimed_days, last_reward_summary, updated_at
    ) VALUES (
      $1, $2, $3, $4,
      $5, $6, $7, $8::jsonb, $9, NOW()
    )
    ON CONFLICT (username_key) DO UPDATE SET
      username = EXCLUDED.username,
      current_streak = EXCLUDED.current_streak,
      longest_streak = GREATEST(public.user_streaks.longest_streak, EXCLUDED.longest_streak),
      last_login_date = EXCLUDED.last_login_date,
      last_claim_date = EXCLUDED.last_claim_date,
      total_claims = GREATEST(public.user_streaks.total_claims, EXCLUDED.total_claims),
      claimed_days = EXCLUDED.claimed_days,
      last_reward_summary = CASE
        WHEN EXCLUDED.last_reward_summary <> '' THEN EXCLUDED.last_reward_summary
        ELSE public.user_streaks.last_reward_summary
      END,
      updated_at = NOW()`,
    [
      s.username_key,
      s.username,
      s.current_streak,
      s.longest_streak,
      s.last_login_date,
      s.last_claim_date,
      s.total_claims,
      JSON.stringify(s.claimed_days),
      s.last_reward_summary,
    ],
  );
}

// ========== SUPABASE POSTGREST HTTPS HELPERS ==========
async function restRequest<T>(
  cfg: { url: string; serviceKey: string },
  pathAndQuery: string,
  init: RequestInit = {},
): Promise<T> {
  const res = await fetch(`${cfg.url}/rest/v1/${pathAndQuery}`, {
    ...init,
    headers: {
      apikey: cfg.serviceKey,
      Authorization: `Bearer ${cfg.serviceKey}`,
      'Content-Type': 'application/json',
      ...(init.headers || {}),
    },
  });
  if (!res.ok) {
    const bodyText = await res.text().catch(() => '');
    throw new Error(`Supabase HTTP ${res.status}: ${bodyText.slice(0, 260)}`);
  }
  if (res.status === 204) return undefined as T;
  const txt = await res.text();
  if (!txt) return undefined as T;
  return JSON.parse(txt) as T;
}

export async function restSelectAll(cfg: { url: string; serviceKey: string }) {
  const [profiles, streaks, sessions, gameKv, uploads] = await Promise.all([
    restRequest<ProfileRow[]>(cfg, 'profiles?select=*'),
    restRequest<UserStreakRow[]>(cfg, 'user_streaks?select=*'),
    restRequest<Array<{ token: string; username: string; data: Record<string, unknown>; expires_at: number }>>(
      cfg,
      `sessions?select=*&expires_at=gt.${Date.now()}`,
    ),
    restRequest<Array<{ key: string; data: unknown }>>(cfg, 'game_kv?select=key,data'),
    restRequest<Array<{ filename: string; data_url: string }>>(cfg, 'uploads?select=filename,data_url'),
  ]);
  return { profiles, streaks, sessions, gameKv, uploads };
}

export async function restFetchSingleStreak(
  cfg: { url: string; serviceKey: string },
  ukey: string,
): Promise<UserStreakRow | null> {
  const safeKey = encodeURIComponent(ukey.toLowerCase());
  const rows = await restRequest<UserStreakRow[]>(cfg, `user_streaks?username_key=eq.${safeKey}&limit=1`);
  return rows[0] || null;
}

export async function restUpsertProfilesAndStreaks(
  cfg: { url: string; serviceKey: string },
  profiles: ProfileRow[],
  streaks: UserStreakRow[],
) {
  if (profiles.length > 0) {
    await restRequest(cfg, 'profiles?on_conflict=username_key', {
      method: 'POST',
      headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
      body: JSON.stringify(profiles),
    });
  }
  if (streaks.length > 0) {
    await restRequest(cfg, 'user_streaks?on_conflict=username_key', {
      method: 'POST',
      headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
      body: JSON.stringify(streaks),
    });
  }
}

export async function restSyncFullSnapshot(
  cfg: { url: string; serviceKey: string },
  payload: {
    profiles: ProfileRow[];
    streaks: UserStreakRow[];
    sessions: Array<{ token: string; username: string; data: Record<string, unknown>; expires_at: number }>;
    kvEntries: Array<{ key: string; data: unknown; updated_at: number }>;
  },
) {
  await restUpsertProfilesAndStreaks(cfg, payload.profiles, payload.streaks);

  // Remove deleted users from Supabase profiles (cascades to user_streaks)
  const existingKeys = await restRequest<Array<{ username_key: string }>>(cfg, 'profiles?select=username_key');
  const keepSet = new Set(payload.profiles.map(p => p.username_key));
  for (const row of existingKeys) {
    if (!keepSet.has(row.username_key)) {
      await restRequest(cfg, `profiles?username_key=eq.${encodeURIComponent(row.username_key)}`, {
        method: 'DELETE',
      });
    }
  }

  if (payload.sessions.length > 0) {
    await restRequest(cfg, 'sessions?on_conflict=token', {
      method: 'POST',
      headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
      body: JSON.stringify(payload.sessions),
    });
  }
  await restRequest(cfg, `sessions?expires_at=lt.${Date.now()}`, { method: 'DELETE' });

  if (payload.kvEntries.length > 0) {
    await restRequest(cfg, 'game_kv?on_conflict=key', {
      method: 'POST',
      headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
      body: JSON.stringify(payload.kvEntries),
    });
  }
}

export async function restUpsertUpload(
  cfg: { url: string; serviceKey: string },
  filename: string,
  dataUrl: string,
) {
  const safeName = path.basename(String(filename || '')).replace(/[^a-zA-Z0-9._-]/g, '');
  if (!safeName || !dataUrl) return;
  await restRequest(cfg, 'uploads?on_conflict=filename', {
    method: 'POST',
    headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
    body: JSON.stringify([{ filename: safeName, data_url: dataUrl, created_at: Date.now() }]),
  });
}

export async function restFetchSingleUpload(
  cfg: { url: string; serviceKey: string },
  filename: string,
): Promise<{ filename: string; data_url: string } | null> {
  const safeName = path.basename(String(filename || '')).replace(/[^a-zA-Z0-9._-]/g, '');
  if (!safeName) return null;
  const rows = await restRequest<Array<{ filename: string; data_url: string }>>(
    cfg,
    `uploads?filename=eq.${encodeURIComponent(safeName)}&select=filename,data_url&limit=1`,
  );
  return rows[0] || null;
}

export async function restFetchSession(
  cfg: { url: string; serviceKey: string },
  token: string,
): Promise<{ token: string; username: string; data: Record<string, unknown>; expires_at: number } | null> {
  if (!token) return null;
  const rows = await restRequest<
    Array<{ token: string; username: string; data: Record<string, unknown>; expires_at: number }>
  >(cfg, `sessions?token=eq.${encodeURIComponent(token)}&expires_at=gt.${Date.now()}&limit=1`);
  return rows[0] || null;
}

export async function restDeleteSession(cfg: { url: string; serviceKey: string }, token: string) {
  if (!token) return;
  await restRequest(cfg, `sessions?token=eq.${encodeURIComponent(token)}`, { method: 'DELETE' });
}

export async function restFetchAdminAccess(cfg: { url: string; serviceKey: string }): Promise<string | null> {
  try {
    const rows = await restRequest<Array<{ id: string; admin_passcode: string }>>(
      cfg,
      `admin_access?id=eq.main&select=id,admin_passcode&limit=1`,
    );
    if (rows.length > 0 && typeof rows[0].admin_passcode === 'string') {
      return rows[0].admin_passcode;
    }
    return null;
  } catch {
    return null;
  }
}

