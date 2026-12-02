-- Mänguserveri andmed: mängud ja mängijad (edetabel).
-- Server kirjutab neid salajase võtmega (SUPABASE_SECRET_KEY), mis möödub RLS-ist.
-- RLS on sees ja reegleid pole: äpi avaliku võtmega neid tabeleid otse ei loe ega muuda.

create table if not exists public.checkers_games (
  id text primary key check (id ~ '^[A-Za-z0-9_-]{1,64}$'),
  started_at timestamptz not null,
  ended_at timestamptz,
  status text not null check (status in ('ongoing', 'win', 'draw')),
  -- Nimekirja kokkuvõte (GameSummary) ja kogu salvestis (GameRecord).
  summary jsonb not null,
  record jsonb not null,
  updated_at timestamptz not null default now()
);

create index if not exists checkers_games_started_at_idx on public.checkers_games (started_at desc);

create table if not exists public.checkers_players (
  id text primary key,
  name text not null check (char_length(name) between 1 and 24),
  rating integer not null,
  created_at timestamptz not null default now(),
  -- Kogu mängija (statistika, reitingu ajalugu).
  data jsonb not null,
  updated_at timestamptz not null default now()
);

create index if not exists checkers_players_name_idx on public.checkers_players (lower(name));
create index if not exists checkers_players_rating_idx on public.checkers_players (rating desc);

alter table public.checkers_games enable row level security;
alter table public.checkers_players enable row level security;

-- Avalikud rollid ei pääse ligi isegi siis, kui keegi kogemata reegli lisab.
revoke all on public.checkers_games from anon, authenticated;
revoke all on public.checkers_players from anon, authenticated;
