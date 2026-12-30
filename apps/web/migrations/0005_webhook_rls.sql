-- Row level security for webhook tables.
--
-- Webhook records belong to a single account. With row level security
-- enabled, authenticated dashboard sessions can only read and manage
-- their own webhooks and delivery history. Server-side delivery writes
-- use the service role and are unaffected.

alter table public.webhooks enable row level security;
alter table public.webhook_deliveries enable row level security;

drop policy if exists "Users manage own webhooks" on public.webhooks;
create policy "Users manage own webhooks"
  on public.webhooks
  for all
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "Users manage own webhook deliveries" on public.webhook_deliveries;
create policy "Users manage own webhook deliveries"
  on public.webhook_deliveries
  for all
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);
