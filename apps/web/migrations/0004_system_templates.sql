-- MailZeno system templates and account email triggers.
--
-- Starter template content and system email copy (welcome, password
-- reset, usage alerts, ...) live in the database so they can be
-- maintained and redesigned without a code change. Rows are seeded
-- and edited by the platform team directly in the database; this
-- migration only creates the schema.
--
-- Both tables have row level security enabled with no public policies:
-- they are only reachable through the service-role client in server
-- code, matching how the application enforces ownership elsewhere.

create extension if not exists pgcrypto;

create table if not exists public.system_templates (
  id          uuid primary key default gen_random_uuid(),
  slug        text not null unique,
  name        text not null,
  subject     text not null,
  body        text not null,
  category    text not null default 'transactional'
              check (category in ('onboarding', 'security', 'marketing', 'business', 'transactional')),
  variables   text[] not null default '{}',
  is_active   boolean not null default true,
  sort_order  integer not null default 0,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create index if not exists system_templates_active_idx
  on public.system_templates (is_active, sort_order, created_at);

create table if not exists public.email_trigger_log (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid,
  event       text not null,
  recipient   text not null,
  dedupe_key  text unique,
  status      text not null default 'pending'
              check (status in ('pending', 'sent', 'failed')),
  created_at  timestamptz not null default now()
);
create index if not exists email_trigger_log_event_idx
  on public.email_trigger_log (event, created_at desc);

alter table public.system_templates enable row level security;
alter table public.email_trigger_log enable row level security;
