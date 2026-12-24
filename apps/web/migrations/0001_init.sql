-- MailZeno application schema.
--
-- Managed PostgreSQL deployment: the auth schema and auth."user" table are
-- provided by the managed authentication service; application tables below
-- reference it. Self-hosted deployments create the same auth tables through
-- the authentication library migrations before applying this file.
--
-- Ownership is enforced in application code on every query. Row level
-- security policies for direct data API access are added in a follow-up
-- migration once the data API identity mapping is enabled.

create extension if not exists pgcrypto;

create table if not exists public.profiles (
  id             text primary key references auth."user"(id) on delete cascade,
  full_name      text,
  plan           text not null default 'free' check (plan in ('free', 'pro')),
  pro_expires_at timestamptz,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);

create table if not exists public.api_keys (
  id           uuid primary key default gen_random_uuid(),
  user_id      text not null references auth."user"(id) on delete cascade,
  key_hash     text not null unique,
  prefix       text not null,
  is_active    boolean not null default true,
  last_used_at timestamptz,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);
create unique index if not exists api_keys_one_active_per_user
  on public.api_keys (user_id) where is_active;
create index if not exists api_keys_user_idx
  on public.api_keys (user_id, created_at desc);

create table if not exists public.smtp_accounts (
  id                 uuid primary key default gen_random_uuid(),
  user_id            text not null references auth."user"(id) on delete cascade,
  name               text not null,
  host               text not null,
  port               integer not null check (port between 1 and 65535),
  username           text not null,
  password_encrypted text not null,
  from_email         text not null,
  from_name          text,
  secure             boolean not null default true,
  is_active          boolean not null default true,
  is_default         boolean not null default false,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now()
);
create unique index if not exists smtp_one_default_per_user
  on public.smtp_accounts (user_id) where is_default;
create index if not exists smtp_user_idx
  on public.smtp_accounts (user_id, created_at desc);

create table if not exists public.templates (
  id           uuid primary key default gen_random_uuid(),
  user_id      text not null references auth."user"(id) on delete cascade,
  name         text not null,
  slug         text,
  template_key text,
  subject      text not null,
  body         text not null,
  variables    text[] not null default '{}',
  category     text,
  usage_count  integer not null default 0,
  is_active    boolean not null default true,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);
create index if not exists templates_user_slug_idx
  on public.templates (user_id, slug) where slug is not null;
create index if not exists templates_user_idx
  on public.templates (user_id, is_active, created_at desc);

create table if not exists public.emails_log (
  id                   uuid primary key default gen_random_uuid(),
  user_id              text not null references auth."user"(id) on delete cascade,
  smtp_id              uuid references public.smtp_accounts(id) on delete set null,
  to_email             text not null,
  subject              text not null,
  html                 text,
  html_size            integer not null default 0,
  status               text not null default 'sent'
                       check (status in ('sent', 'failed', 'pending')),
  error                text,
  message_id           text,
  retention_expires_at timestamptz,
  created_at           timestamptz not null default now()
);
create index if not exists emails_log_user_created_idx
  on public.emails_log (user_id, created_at desc);
create index if not exists emails_log_user_status_created_idx
  on public.emails_log (user_id, status, created_at desc);
create index if not exists emails_log_retention_idx
  on public.emails_log (retention_expires_at)
  where retention_expires_at is not null;
create index if not exists emails_log_smtp_idx
  on public.emails_log (smtp_id);

create table if not exists public.forms (
  id         uuid primary key default gen_random_uuid(),
  user_id    text not null references auth."user"(id) on delete cascade,
  name       text not null,
  slug       text not null unique,
  schema     jsonb not null default '{"fields":[]}'::jsonb,
  settings   jsonb not null default '{}'::jsonb,
  is_active  boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists forms_user_idx
  on public.forms (user_id, created_at desc);
create index if not exists forms_settings_gin_idx
  on public.forms using gin (settings jsonb_path_ops);
create unique index if not exists forms_short_code_key
  on public.forms ((settings->>'short_code'))
  where settings->>'short_code' is not null;
create unique index if not exists forms_public_api_key_key
  on public.forms ((settings->>'public_api_key'))
  where settings->>'public_api_key' is not null;

create table if not exists public.form_submissions (
  id         uuid primary key default gen_random_uuid(),
  form_id    uuid not null references public.forms(id) on delete cascade,
  data       jsonb not null default '{}'::jsonb,
  ip         text,
  user_agent text,
  created_at timestamptz not null default now()
);
create index if not exists form_submissions_form_created_idx
  on public.form_submissions (form_id, created_at desc);

create table if not exists public.testimonials (
  id          uuid primary key default gen_random_uuid(),
  title       text not null,
  description text not null,
  author      text not null,
  company     text not null,
  is_active   boolean not null default true,
  created_at  timestamptz not null default now()
);

create table if not exists public.daily_usage (
  user_id    text not null references auth."user"(id) on delete cascade,
  usage_date date not null default ((now() at time zone 'utc')::date),
  count      integer not null default 0 check (count >= 0),
  updated_at timestamptz not null default now(),
  primary key (user_id, usage_date)
);

-- Atomic daily-limit check and increment. Returns false when the limit for
-- the current UTC day has been reached. The increment happens before the
-- send attempt, matching the existing product behaviour.
create or replace function public.increment_daily_usage_if_allowed(
  p_user_id text, p_daily_limit integer
) returns boolean
language plpgsql security definer set search_path = public
as $$
declare v_count integer;
begin
  if p_daily_limit is null or p_daily_limit <= 0 then
    return false;
  end if;
  insert into public.daily_usage (user_id, usage_date, count)
  values (p_user_id, (now() at time zone 'utc')::date, 1)
  on conflict (user_id, usage_date) do update
    set count = daily_usage.count + 1, updated_at = now()
    where daily_usage.count < p_daily_limit
  returning count into v_count;
  return v_count is not null;
end $$;

-- Per-day email counts for the dashboard analytics chart.
create or replace function public.get_email_stats(
  p_user_id text, days integer
) returns table (day date, "count" bigint)
language sql stable security definer set search_path = public
as $$
  select (e.created_at at time zone 'utc')::date as day, count(*) as "count"
  from public.emails_log e
  where e.user_id = p_user_id
    and e.created_at >= (((now() at time zone 'utc')::date
                          - (greatest(days, 1) - 1))::timestamp at time zone 'utc')
  group by 1
  order by 1;
$$;
