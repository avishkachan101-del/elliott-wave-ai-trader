-- Supabase starter schema. Review and test in a development project before production.
create extension if not exists pgcrypto;

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text,
  created_at timestamptz not null default now()
);

create table if not exists public.subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  plan text not null check (plan in ('monthly','yearly','lifetime')),
  status text not null default 'pending' check (status in ('pending','active','past_due','cancelled','expired')),
  provider text,
  provider_customer_id text,
  provider_subscription_id text,
  current_period_end timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists public.device_sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  device_fingerprint_hash text not null,
  device_label text,
  last_seen_at timestamptz not null default now(),
  revoked_at timestamptz,
  created_at timestamptz not null default now(),
  unique(user_id, device_fingerprint_hash)
);

create table if not exists public.analysis_runs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id) on delete set null,
  symbol text not null,
  timeframe text not null,
  market_data_source text,
  data_as_of timestamptz,
  primary_count jsonb not null default '{}'::jsonb,
  alternate_counts jsonb not null default '[]'::jsonb,
  invalidation_price numeric,
  scenario_targets jsonb not null default '[]'::jsonb,
  engine_version text not null,
  created_at timestamptz not null default now()
);

create table if not exists public.signals (
  id uuid primary key default gen_random_uuid(),
  analysis_id uuid references public.analysis_runs(id) on delete set null,
  symbol text not null,
  timeframe text not null,
  direction text not null check (direction in ('long','short','neutral')),
  entry_zone jsonb,
  stop_loss numeric,
  take_profit_levels jsonb,
  status text not null default 'watch' check (status in ('watch','triggered','invalidated','expired')),
  is_paper boolean not null default true,
  created_at timestamptz not null default now(),
  expires_at timestamptz
);

alter table public.profiles enable row level security;
alter table public.subscriptions enable row level security;
alter table public.device_sessions enable row level security;
alter table public.analysis_runs enable row level security;
alter table public.signals enable row level security;

create policy "Users read own profile" on public.profiles for select to authenticated using (auth.uid() = id);
create policy "Users update own profile" on public.profiles for update to authenticated using (auth.uid() = id) with check (auth.uid() = id);
create policy "Users read own subscriptions" on public.subscriptions for select to authenticated using (auth.uid() = user_id);
create policy "Users read own devices" on public.device_sessions for select to authenticated using (auth.uid() = user_id);
create policy "Users read own analyses" on public.analysis_runs for select to authenticated using (auth.uid() = user_id);
create policy "Users read signals" on public.signals for select to authenticated using (true);

-- IMPORTANT:
-- Do not allow clients to insert/update subscription status or device sessions directly.
-- Create them through trusted server-side functions after verifying payment-provider webhooks.
-- Enforce the two-device limit transactionally on the server, not with a client-side check.
