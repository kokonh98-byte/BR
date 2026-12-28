# Ball Run — GitHub Pages + Railway + Supabase Setup

All Render references have been removed. The frontend builds for **GitHub Pages** (`https://kokonh98-byte.github.io/BR/`), the Express + Socket.IO backend runs on **Railway**, and **Supabase** handles persistent data and uploaded assets.

## 1. Repository Layout

- `/` (client source): `index.html`, `vite.config.ts`, `src/`, `public/` (including `public/config.js`)
- `/server`: `package.json`, `server.js` (launcher loading `.env` and `../server.ts`), `db.ts`, `supabaseSync.ts`, `botsEngine.ts`, `commands.ts`, `giveawayChallenges.ts`
- `/.github/workflows/deploy-pages.yml`: builds & deploys `./dist` to **GitHub Pages** (`https://kokonh98-byte.github.io/BR/`)
- `/.env.example`: environment template (never commit real secrets!)

## 2. Configure the Railway Backend URL (Client)

Set your Railway backend URL in **either** place:

1. **Runtime (no rebuild needed):** edit `public/config.js`:
   ```js
   window.__BALLRUN_CONFIG__ = {
     SERVER_URL: 'https://your-service.up.railway.app', // leave '' for local same-origin
   };
   ```
2. **GitHub Actions variable:** go to **GitHub Repo → Settings → Secrets and variables → Actions → Variables** and set:
   - `VITE_SERVER_URL` = `https://your-service.up.railway.app`

## 3. Railway Backend Environment Variables

On your Railway service, configure:

```env
ALLOWED_ORIGINS=https://kokonh98-byte.github.io,http://localhost:5173,http://localhost:3000
APP_URL=https://your-service.up.railway.app
DATABASE_URL=postgresql://...
SUPABASE_URL=https://YOUR_PROJECT.supabase.co
SUPABASE_SERVICE_ROLE_KEY=YOUR_SERVICE_ROLE_KEY
ADMIN_PASSCODE=your-strong-passcode
```

Railway provides `PORT` automatically. Active multiplayer rooms, lobbies, movement positions, chat, and live Dev telemetry run in server RAM for low latency. Supabase stores persistent accounts, crews, referrals, inventories, stats, leaderboards, and match results.

## 4. GitHub Pages Deployment

1. Open your GitHub repository → **Settings → Pages**.
2. Under **Build and deployment → Source**, select **GitHub Actions**.
3. Every push to `main` builds and publishes to `https://kokonh98-byte.github.io/BR/`.

## 5. Run Locally

```bash
npm install --legacy-peer-deps
cp .env.example .env
cd server
npm install
npm start
```
