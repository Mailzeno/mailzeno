-- MailZeno email open and click tracking.
--
-- Engagement is stored on the existing emails_log row: first/last open and
-- click timestamps plus counts. Only the SHA-256 hash of the per-email
-- tracking token is stored. No IP addresses or user agents are recorded.
-- Also extends the webhooks event list with email.opened / email.clicked.

alter table public.emails_log
  add column if not exists tracking_token_hash text,
  add column if not exists tracking_enabled boolean not null default false,
  add column if not exists opened_at timestamptz,
  add column if not exists last_opened_at timestamptz,
  add column if not exists open_count integer not null default 0
    check (open_count >= 0),
  add column if not exists clicked_at timestamptz,
  add column if not exists last_clicked_at timestamptz,
  add column if not exists click_count integer not null default 0
    check (click_count >= 0);

create unique index if not exists emails_log_tracking_token_idx
  on public.emails_log (tracking_token_hash)
  where tracking_token_hash is not null;

-- Allow the new tracking events on webhooks. The constraint name is the
-- Postgres default for the inline check in 0002_webhooks.sql; drop it by
-- lookup so this also works if it was created with a different name.
do $$
declare
  constraint_name text;
begin
  select conname into constraint_name
  from pg_constraint
  where conrelid = 'public.webhooks'::regclass
    and contype = 'c'
    and pg_get_constraintdef(oid) like '%email.sent%';
  if constraint_name is not null then
    execute format(
      'alter table public.webhooks drop constraint %I', constraint_name
    );
  end if;
end $$;

alter table public.webhooks
  add constraint webhooks_events_check
  check (events <@ array[
           'email.sent', 'email.failed', 'email.opened', 'email.clicked'
         ]::text[]
         and cardinality(events) > 0);
