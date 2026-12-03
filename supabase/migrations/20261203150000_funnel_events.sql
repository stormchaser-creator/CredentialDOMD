-- 2026-12-03: keep the sign-up funnel steps past the 7-day error prune.
--
-- The funnel steps (src/utils/funnelEvents.js, "Funnel: ..." rows of kind
-- 'info' in client_errors) were deleted with every other client report after
-- 7 days (prune_client_errors, pg_cron job 4), so no signup review could look
-- back further than a week. client_errors rows also carry the account ids,
-- the page address, the user agent and an address hash, which should not be
-- kept for long. So the steps are copied, ID-free, into funnel_events: the
-- time, the step text, the whitelisted step details (step, offer, phase,
-- payFirst, code, pageSeconds) and whether it was a phone. The prune copies
-- before it deletes; the copy is idempotent (source_id). Kept 400 days.
--
-- Readable by the read-only reporting role (supabase_read_only_user) and by
-- admins; nobody else. No personal data is in a row.
-- Rollback: drop the table and restore the previous prune_client_errors body
-- (delete from public.client_errors where created_at < now() - interval '7 days').

create table if not exists public.funnel_events (
  id bigint generated always as identity primary key,
  source_id uuid unique not null,
  created_at timestamptz not null,
  message text not null,
  details jsonb not null default '{}'::jsonb,
  mobile boolean
);
create index if not exists funnel_events_created on public.funnel_events (created_at);
alter table public.funnel_events enable row level security;
revoke all on public.funnel_events from public, anon, authenticated;
grant select on public.funnel_events to supabase_read_only_user;
drop policy if exists funnel_events_reporting_read on public.funnel_events;
create policy funnel_events_reporting_read on public.funnel_events for select to supabase_read_only_user using (true);
grant select on public.funnel_events to authenticated;
drop policy if exists funnel_events_admin_read on public.funnel_events;
create policy funnel_events_admin_read on public.funnel_events for select to authenticated using (is_admin(current_profile_id()));

create or replace function public.copy_funnel_events()
returns integer language plpgsql security definer set search_path to 'public' as $$
declare n integer := 0;
begin
  insert into public.funnel_events (source_id, created_at, message, details, mobile)
  -- Only the app's own step texts (src/utils/funnelEvents.js FUNNEL_STEPS;
  -- report-error is open to anyone), and only known values in the details.
  select e.id, e.created_at, e.message,
         coalesce((select jsonb_object_agg(k, v) from jsonb_each(coalesce(e.extra, '{}'::jsonb)) as j(k, v)
                   where (k = 'step' and v #>> '{}' ~ '^[a-z_]{1,40}$')
                      or (k = 'offer' and v #>> '{}' in ('core', 'core_locum'))
                      or (k = 'phase' and v #>> '{}' in ('founding', 'earlybird', 'standard'))
                      or (k = 'code' and v #>> '{}' in ('terms', 'disabled', 'full', 'unavailable', 'busy'))
                      or (k = 'payFirst' and jsonb_typeof(v) = 'boolean')
                      or (k = 'pageSeconds' and jsonb_typeof(v) = 'number')), '{}'::jsonb),
         case when e.user_agent is null then null else e.user_agent ~* '(iphone|ipad|android|mobile)' end
    from public.client_errors e
   where e.kind = 'info' and e.message in (
         'Funnel: membership page shown',
         'Funnel: price shown',
         'Funnel: Continue tapped before the box was ticked',
         'Funnel: sent to Stripe Checkout',
         'Funnel: back from Checkout, completed',
         'Funnel: back from Checkout, canceled',
         'Funnel: sign-up page shown',
         'Funnel: sign-up Terms ticked',
         'Funnel: Sign up tapped before the box was ticked',
         'Funnel: Sign up did not open Checkout',
         'Funnel: sign-up sent to Stripe Checkout')
  on conflict (source_id) do nothing;
  get diagnostics n = row_count;
  return n;
end $$;
revoke all on function public.copy_funnel_events() from public, anon, authenticated;

create or replace function public.prune_client_errors()
returns integer language plpgsql security definer set search_path to 'public' as $$
declare n integer := 0;
begin
  perform public.copy_funnel_events();
  delete from public.client_errors where created_at < now() - interval '7 days';
  get diagnostics n = row_count;
  delete from public.funnel_events where created_at < now() - interval '400 days';
  return n;
end $$;

-- Copy hourly as well, so a review today sees today's steps.
select cron.unschedule(jobid) from cron.job where jobname = 'copy-funnel-events';
select cron.schedule('copy-funnel-events', '7 * * * *', $$ select public.copy_funnel_events(); $$);
