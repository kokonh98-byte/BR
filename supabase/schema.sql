-- Ball Run — Supabase Database Schema
-- Run this script once in Supabase Dashboard -> SQL Editor -> New Query -> Run.
-- Safe to re-run (idempotent).

-- 1. Dedicated Player Profiles Table (gold, inventory, skins, level, progress & full state)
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

-- 2. Dedicated Daily Login Streaks Table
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

-- 3. Active Auth & Admin Sessions
CREATE TABLE IF NOT EXISTS public.sessions (
  token TEXT PRIMARY KEY,
  username TEXT NOT NULL DEFAULT '',
  data JSONB NOT NULL DEFAULT '{}'::jsonb,
  expires_at BIGINT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_sessions_expires_at ON public.sessions (expires_at);

-- 4. Server Settings, Custom Catalog Items, Offsets, Custom Levels, Reports, Logs & Room Bans
CREATE TABLE IF NOT EXISTS public.game_kv (
  key TEXT PRIMARY KEY,
  data JSONB NOT NULL DEFAULT '{}'::jsonb,
  updated_at BIGINT NOT NULL DEFAULT 0
);

-- 5. Uploaded Custom Item & Skin PNG Assets
CREATE TABLE IF NOT EXISTS public.uploads (
  filename TEXT PRIMARY KEY,
  data_url TEXT NOT NULL,
  created_at BIGINT NOT NULL DEFAULT 0
);

-- 6. Dedicated Admin Panel Password Table (editable directly in Supabase Dashboard)
CREATE TABLE IF NOT EXISTS public.admin_access (
  id TEXT PRIMARY KEY DEFAULT 'main',
  admin_passcode TEXT NOT NULL DEFAULT '',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO public.admin_access (id, admin_passcode)
VALUES ('main', '')
ON CONFLICT (id) DO NOTHING;

-- Keep strict RLS enabled: server uses service_role or direct postgres connection (never exposing hashes/sessions to anon).
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_streaks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.game_kv ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.uploads ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.admin_access ENABLE ROW LEVEL SECURITY;

