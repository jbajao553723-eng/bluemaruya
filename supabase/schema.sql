-- blue maruya — Supabase PostgreSQL Schema
-- Safe to run on a fresh database OR re-run to upgrade an existing database.
-- Run in Supabase: SQL Editor -> New query -> Run.

create table if not exists public.members (
  username text primary key,
  display_name text not null check (char_length(trim(display_name)) between 1 and 40),
  salt text not null check (salt ~ '^[a-f0-9]{48}$'),
  hash text not null check (hash ~ '^[a-f0-9]{128}$'),
  version text not null default '0',
  avatar_data text,
  updated_at timestamptz not null default now()
);

alter table public.members
  add column if not exists avatar_data text;

create table if not exists public.watchlist (
  username text not null references public.members(username) on delete cascade,
  media_type text not null check (media_type in ('movie', 'tv')),
  media_id integer not null check (media_id > 0),
  payload jsonb not null,
  added_at timestamptz not null default now(),
  primary key (username, media_type, media_id)
);

create index if not exists idx_watchlist_user_added
  on public.watchlist (username, added_at desc);

create table if not exists public.watch_history (
  username text not null references public.members(username) on delete cascade,
  media_type text not null check (media_type in ('movie', 'tv')),
  media_id integer not null check (media_id > 0),
  payload jsonb not null,
  watched_at bigint not null default 0,
  playback_time double precision not null default 0,
  duration double precision not null default 0,
  completed boolean not null default false,
  season integer not null default 1,
  episode integer not null default 1,
  updated_at timestamptz not null default now(),
  primary key (username, media_type, media_id)
);

create index if not exists idx_watch_history_user_recent
  on public.watch_history (username, watched_at desc);

create table if not exists public.member_preferences (
  username text primary key references public.members(username) on delete cascade,
  quality text not null default '480' check (quality in ('auto', '480', '720', '1080')),
  motion boolean not null default true,
  server text not null default '',
  theme text not null default 'light' check (theme in ('light', 'dark')),
  ui_theme text not null default 'crimson',
  recent_searches jsonb not null default '[]'::jsonb,
  updated_at timestamptz not null default now()
);

alter table public.member_preferences
  add column if not exists recent_searches jsonb not null default '[]'::jsonb;

create table if not exists public.member_collections (
  username text not null references public.members(username) on delete cascade,
  id text not null check (char_length(trim(id)) between 1 and 64),
  name text not null check (char_length(trim(name)) between 1 and 40),
  items jsonb not null default '[]'::jsonb,
  updated_at timestamptz not null default now(),
  primary key (username, id)
);

create index if not exists idx_member_collections_user
  on public.member_collections (username, updated_at desc);

create table if not exists public.login_attempts (
  throttle_key text primary key,
  attempt_count integer not null default 0,
  until_ms bigint not null default 0
);

-- Enable Row-Level Security on all tables.
-- No public/anon policies are created: only the server-side SUPABASE_SERVICE_ROLE_KEY
-- used by Vercel API routes can read/write these tables.
alter table public.members enable row level security;
alter table public.watchlist enable row level security;
alter table public.watch_history enable row level security;
alter table public.member_preferences enable row level security;
alter table public.member_collections enable row level security;
alter table public.login_attempts enable row level security;

-- Seed default club accounts (safe to re-run; preserves existing passwords/names/avatars).
insert into public.members (username, display_name, salt, hash, version)
values
  ('wakengwapo', 'waken', '58bc4ded99a2fd8ebcfff8b5ec1e866ab85bb48dc1426a27', '14cdbd44f5f50b6eae7f667745d215340452dda57e96263fe0f299d3735cdea26db7f7d39b761b326c71cfb3755eee636334942736d6902f483b044749a6c942', '0'),
  ('kdumangas', 'kristine', '8a7e54af4ab849f0b47c32bfaf78121528dff9afe1485caa', 'a3b74789030503b204bb0547381fce04ee2c0c6c6fd2ae1ae7873e03318a1aea7898d9798578206055f9d48d24d2b9fc139680b2085c04bd17ed0fb088329ed9', '0'),
  ('cheshe', 'cheshe', 'b48a77f58e49ff7576e11de34eb5125ed23fd15ef6572dbd', 'b8beef9a3babe93c1d7b5e645866680f828b9366958de51a2abd8bed06b51ca8e3d5d9888572a0a360962cb644aacbaa019d1a1c589d559e1c9feff6bb0d5565', '0'),
  ('joemme', 'joemme', '74d7b22e22533b349350a8348f7dae95fdb0d32794b6144e', '38a2d095dcdd83d20dc7e1fd79e139e33e218609f58a432c0005eeeb139f1e6a7be9b9db2e0e3f6bfde79cdd728d8be2e73382e10bd26ad03843ef7a3290ce6c', '0'),
  ('guest', 'guest', '511de4c896c7d074f7554fef99ee6b30abfc5a02bc6e4086', 'afcf19a1957ae34e228b18fae23a01f82dfb1dd965179c12dd3bb3a62d4b3c83fae973563a11dc65c09c89e78bbfeae7ac8b4a6db348b1666a9375e83f0d18d8', '0')
on conflict (username) do nothing;
