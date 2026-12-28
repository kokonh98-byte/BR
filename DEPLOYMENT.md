# Ball Run — GitHub Pages + Standalone Socket.IO Server Setup

All Render-specific configuration (`render.yaml`) has been removed. The app now connects via a single `SERVER_URL` setting, keeps active rooms/matches/chat/positions in server RAM over **Socket.IO**, and uses **Supabase** strictly for persistent data (profiles, stats, inventory, leaderboards, and final match results).

> **Note:** The root Vite/React files remain at the repository root so live preview and builds continue working cleanly without broken paths, while `/server` provides the standalone `node server.js` launcher and `.github/workflows/deploy-pages.yml` automatically publishes the frontend to GitHub Pages.

## 1. Repository Layout

- `/` (client source): `index.html`, `vite.config.ts`, `src/`, `public/` (including `public/config.js`)
- `/server`: `package.json`, `server.js` (launcher that loads `.env` and runs `../server.ts`), plus `db.ts`, `supabaseSync.ts`, `botsEngine.ts`, `commands.ts`, `giveawayChallenges.ts`
- `/.github/workflows/deploy-pages.yml`: builds & deploys `./dist` to **GitHub Pages**
- `/.env.example`: environment template (never commit real `.env` secrets!)

## 2. Configure the Server URL (Client)

You can set the backend URL in **either** place (one single variable):

1. **Runtime (no rebuild needed):** edit `public/config.js`:
   ```js
   window.__BALLRUN_CONFIG__ = {
     SERVER_URL: 'https://your-server-domain.com', // leave '' for local same-origin
   };
   ```
2. **GitHub Actions variable:** go to **GitHub Repo → Settings → Secrets and variables → Actions → Variables** and create:
   - `VITE_SERVER_URL` = `https://your-server-domain.com`

## 3. Push to GitHub & Enable GitHub Pages

```bash
git add .
git commit -m "Remove Render config and add GitHub Pages + standalone server setup"
git push origin main
```

1. Open your GitHub repository → **Settings → Pages**.
2. Under **Build and deployment → Source**, select **GitHub Actions**.
3. Every push to `main` automatically runs `.github/workflows/deploy-pages.yml` and publishes your client to `https://<username>.github.io/<repo>/`.

## 4. Run the Standalone Socket.IO + Express Server

Requires **Node.js 22.18.0+**.

```bash
# Install root dependencies once (if running ../server.ts directly from the repo)
npm install --legacy-peer-deps

# Copy env template and fill in your Supabase credentials & GitHub Pages origin
cp .env.example .env

# Start the server via /server
cd server
npm install
npm start
```

Set these values in `.env` (kept strictly server-side, never committed):

```env
PORT=3000
ALLOWED_ORIGINS=https://<username>.github.io,http://localhost:5173,http://localhost:3000
SUPABASE_URL=https://YOUR_PROJECT.supabase.co
SUPABASE_SERVICE_ROLE_KEY=YOUR_SERVICE_ROLE_KEY
DATABASE_URL=postgresql://...
```

> **Tip:** Active multiplayer rooms, lobbies, movement positions, chat, and WebRTC live-monitor signaling run in server RAM with zero per-frame database writes. Supabase is queried only for persistent accounts, stats, inventories, leaderboards, and saving match results.
