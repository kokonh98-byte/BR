import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import {
  createPgPool,
  ensurePgSchemaAndLegacyMigrate,
  getPostgresUrlFromEnv,
  getSupabaseRestConfig,
  restSyncFullSnapshot,
  restUpsertUpload,
  toProfileRow,
  toUserStreakRow,
  upsertProfileAndStreakPg,
  type ProfileRow,
  type UserStreakRow,
} from '../server/supabaseSync.ts';

const KV_KEYS = [
  'reports',
  'adminCredential',
  'stats',
  'settings',
  'customPrices',
  'customItems',
  'disabledCatalogIds',
  'notForSaleIds',
  'itemOffsets',
  'customLevels',
  'tradeLogs',
  'gameLogs',
  'lockedRooms',
  'roomBans',
] as const;

interface LocalDbFile {
  users?: Record<string, Record<string, unknown>>;
  sessions?: Record<string, { username?: string; expires?: number }>;
  [key: string]: unknown;
}

function collectUploads(uploadsDir: string): Array<{ filename: string; dataUrl: string }> {
  const result: Array<{ filename: string; dataUrl: string }> = [];
  if (!fs.existsSync(uploadsDir)) return result;
  for (const fname of fs.readdirSync(uploadsDir)) {
    const ext = path.extname(fname).toLowerCase();
    if (ext !== '.png' && ext !== '.webp' && ext !== '.jpg' && ext !== '.jpeg') continue;
    const mime = ext === '.webp' ? 'webp' : 'png';
    try {
      const b64 = fs.readFileSync(path.join(uploadsDir, fname)).toString('base64');
      result.push({ filename: fname, dataUrl: `data:image/${mime};base64,${b64}` });
    } catch {
      // skip unreadable file
    }
  }
  return result;
}

async function main() {
  const dataDir = process.env.DATA_DIR ? path.resolve(process.env.DATA_DIR) : path.resolve(process.cwd(), 'data');
  const dbPath = path.join(dataDir, 'db.json');
  const uploadsDir = path.join(dataDir, 'uploads');

  if (!fs.existsSync(dbPath)) {
    console.error(`[Migrate] Local database file not found at: ${dbPath}`);
    process.exit(1);
  }

  const parsed = JSON.parse(fs.readFileSync(dbPath, 'utf8')) as LocalDbFile;
  const usersMap = parsed.users || {};
  const now = Date.now();

  const profiles: ProfileRow[] = [];
  const streaks: UserStreakRow[] = [];

  for (const [ukey, userData] of Object.entries(usersMap)) {
    if (!userData || typeof userData !== 'object') continue;
    const cleanKey = ukey.toLowerCase();
    profiles.push(toProfileRow(cleanKey, userData));
    streaks.push(
      toUserStreakRow(cleanKey, userData, {
        currentStreak: Math.max(1, Number(userData.loginStreak) || 1),
        longestStreak: Math.max(1, Number(userData.loginStreak) || 1),
        lastLoginDate: String(userData.lastLoginDate || ''),
        lastClaimDate: String(userData.lastStreakClaimDate || ''),
        totalClaims: userData.lastStreakClaimDate ? 1 : 0,
        claimedDays: userData.lastStreakClaimDate
          ? [Math.min(7, Math.max(1, Number(userData.loginStreak) || 1))]
          : [],
      }),
    );
  }

  const sessions: Array<{ token: string; username: string; data: Record<string, unknown>; expires_at: number }> = [];
  for (const [tok, sess] of Object.entries(parsed.sessions || {})) {
    if (sess && typeof sess.expires === 'number' && sess.expires > now) {
      sessions.push({
        token: tok,
        username: String(sess.username || ''),
        data: sess as unknown as Record<string, unknown>,
        expires_at: sess.expires,
      });
    }
  }

  const kvEntries = KV_KEYS.filter(k => k in parsed).map(k => ({
    key: k,
    data: parsed[k] ?? null,
    updated_at: now,
  }));

  const uploads = collectUploads(uploadsDir);

  const pgConn = getPostgresUrlFromEnv();
  const restCfg = getSupabaseRestConfig();

  if (pgConn) {
    console.log(`[Migrate] Connecting via PostgreSQL to migrate ${profiles.length} profile(s)...`);
    const pool = createPgPool();
    if (!pool) throw new Error('Could not initialize Postgres pool.');
    try {
      await ensurePgSchemaAndLegacyMigrate(pool);
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        for (let i = 0; i < profiles.length; i += 1) {
          await upsertProfileAndStreakPg(client, profiles[i], streaks[i]);
        }
        for (const s of sessions) {
          await client.query(
            `INSERT INTO public.sessions (token, username, data, expires_at)
             VALUES ($1, $2, $3::jsonb, $4)
             ON CONFLICT (token) DO UPDATE SET username = EXCLUDED.username, data = EXCLUDED.data, expires_at = EXCLUDED.expires_at`,
            [s.token, s.username, JSON.stringify(s.data), s.expires_at],
          );
        }
        for (const kv of kvEntries) {
          await client.query(
            `INSERT INTO public.game_kv (key, data, updated_at)
             VALUES ($1, $2::jsonb, $3)
             ON CONFLICT (key) DO UPDATE SET data = EXCLUDED.data, updated_at = EXCLUDED.updated_at`,
            [kv.key, JSON.stringify(kv.data), kv.updated_at],
          );
        }
        for (const up of uploads) {
          await client.query(
            `INSERT INTO public.uploads (filename, data_url, created_at)
             VALUES ($1, $2, $3)
             ON CONFLICT (filename) DO UPDATE SET data_url = EXCLUDED.data_url`,
            [up.filename, up.dataUrl, now],
          );
        }
        await client.query('COMMIT');
      } catch (err) {
        await client.query('ROLLBACK').catch(() => {});
        throw err;
      } finally {
        client.release();
      }
      console.log(
        `[Migrate] SUCCESS (PostgreSQL): migrated ${profiles.length} profile(s), ${streaks.length} streak(s), ${sessions.length} session(s), ${kvEntries.length} state bucket(s), ${uploads.length} upload(s).`,
      );
      await pool.end();
      return;
    } catch (err) {
      console.error('[Migrate] PostgreSQL migration error:', err instanceof Error ? err.message : err);
      await pool.end().catch(() => {});
      if (!restCfg) process.exit(1);
    }
  }

  if (restCfg) {
    console.log(`[Migrate] Connecting via Supabase REST API to migrate ${profiles.length} profile(s)...`);
    await restSyncFullSnapshot(restCfg, {
      profiles,
      streaks,
      sessions,
      kvEntries,
    });
    for (const up of uploads) {
      await restUpsertUpload(restCfg, up.filename, up.dataUrl);
    }
    console.log(
      `[Migrate] SUCCESS (Supabase REST): migrated ${profiles.length} profile(s), ${streaks.length} streak(s), ${sessions.length} session(s), ${kvEntries.length} state bucket(s), ${uploads.length} upload(s).`,
    );
    return;
  }

  console.error(
    '[Migrate] Missing credentials: set either DATABASE_URL or SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY in your environment before running migration.',
  );
  process.exit(1);
}

main().catch(err => {
  console.error('[Migrate] Fatal error:', err instanceof Error ? err.message : err);
  process.exit(1);
});
