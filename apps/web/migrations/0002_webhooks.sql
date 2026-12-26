-- MailZeno webhooks.
--
-- Ownership is enforced in application code on every query, matching
-- 0001_init.sql. Signing secrets are stored encrypted (AES-256-GCM via
-- ENCRYPTION_KEY), never in plain text.

create extension if not exists pgcrypto;

create table if not exists public.webhooks (
  id               uuid primary key default gen_random_uuid(),
  user_id          text not null references auth."user"(id) on delete cascade,
  url              text not null,
  secret_encrypted text not null,
  events           text[] not null default '{email.sent,email.failed}'
                   check (events <@ array['email.sent', 'email.failed']::text[]
                          and cardinality(events) > 0),
  enabled          boolean not null default true,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);
create index if not exists webhooks_user_idx
  on public.webhooks (user_id, created_at desc);
create index if not exists webhooks_user_enabled_idx
  on public.webhooks (user_id) where enabled;

create table if not exists public.webhook_deliveries (
  id              uuid primary key default gen_random_uuid(),
  webhook_id      uuid not null references public.webhooks(id) on delete cascade,
  user_id         text not null references auth."user"(id) on delete cascade,
  event           text not null,
  payload         jsonb not null default '{}'::jsonb,
  status          text not null default 'pending'
                  check (status in ('pending', 'succeeded', 'failed')),
  response_status integer,
  attempts        integer not null default 0 check (attempts >= 0),
  error           text,
  created_at      timestamptz not null default now()
);
create index if not exists webhook_deliveries_webhook_idx
  on public.webhook_deliveries (webhook_id, created_at desc);
create index if not exists webhook_deliveries_user_idx
  on public.webhook_deliveries (user_id, created_at desc);
