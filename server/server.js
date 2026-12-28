// Standalone launcher for the Ball Run Express + Socket.IO server.
// Runs directly on Node.js >= 22.18.0 with native TypeScript execution (no Render required).
// Load .env from /server/.env first, falling back to repo root .env.
import 'dotenv/config';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, '.env') });
dotenv.config({ path: path.resolve(__dirname, '..', '.env') });

const port = Number(process.env.PORT) || 3000;
const origins = (process.env.ALLOWED_ORIGINS || '').trim() || 'localhost + *.github.io';
const dbMode = process.env.DATABASE_URL
  ? 'PostgreSQL (DATABASE_URL)'
  : process.env.SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY
    ? 'Supabase HTTPS (SUPABASE_URL)'
    : 'In-memory preview mode (configure .env for Supabase persistence)';

console.log(`[Ball Run Server] Booting on port ${port}`);
console.log(`[Ball Run Server] Allowed CORS origins: ${origins}`);
console.log(`[Ball Run Server] Persistence mode: ${dbMode}`);

await import('../server.ts');
