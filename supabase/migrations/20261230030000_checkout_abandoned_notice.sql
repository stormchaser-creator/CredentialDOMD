-- Tell the owner when someone opens Checkout and leaves without paying.
-- File: supabase/migrations/20261230030000_checkout_abandoned_notice.sql
-- Rollback: docs/rollback/20261230030000_checkout_abandoned_notice.rollback.sql
--
-- WHY. A pay-first visitor (20261120190000) has no account, so their Checkout
-- never made a CHECKOUT STARTED row: two were abandoned in December 2026 and
-- no owner email mentioned either.
--
-- WHAT. owner_notify_rows gains 'CHECKOUT ABANDONED', and
-- owner_notify_email_kinds() claims it: one row for a hold whose Checkout was
-- opened and is now 'expired' (release_pay_first_hold, after a fresh read from
-- Stripe says expired, unpaid and with no subscription; about 2 hours after it
-- opened). No row when the same address opened another Checkout within a day
-- after it: that later one is reported if it is abandoned too, and a visitor
-- who came back and paid is not reported at all. A hold is marked expired
-- once, so each is emailed once. There is no name or email to give: the hold
-- records an email only from a paid Checkout. Nothing is sent to the visitor.
--
-- ORDER. Deploy owner-notify first (its headline knows the new kind), then
-- this file. Idempotent. No top-level transaction.

do $$ declare body text; tail constant text:='  ) as r(kind, name, email, extra, created_at, key)';
 added constant text:=$add$    -- Abandoned pay-first Checkout (20261230030000).
    union all select 'CHECKOUT ABANDONED', 'Visitor with no account', '',
      'Core, ' || s.price_phase || ', opened ' || to_char(s.created_at at time zone 'UTC', 'YYYY-MM-DD HH24:MI') || ' UTC, left without paying' || (case when s.livemode then '' else ' (test mode)' end),
      s.updated_at, 'payfirst:' || s.signup_id::text || ':abandoned'
      from pay_first_signups s where s.state = 'expired' and s.session_id is not null and s.updated_at > now() - interval '7 days'
        and not exists (select 1 from pay_first_signups n where n.ip_hash = s.ip_hash and n.livemode = s.livemode and n.session_id is not null
          and n.created_at > s.created_at and n.created_at < s.created_at + interval '1 day')
$add$;
begin
 if to_regclass('public.pay_first_signups') is null then raise exception 'apply 20261120190000_pay_first_signup first'; end if;
 select pg_get_functiondef('public.owner_notify_rows(timestamptz)'::regprocedure) into body;
 if position('Abandoned pay-first Checkout (20261230030000)' in body)>0 then return; end if;
 if position(tail in body)=0 then raise exception 'review the abandoned Checkout row against a changed owner_notify_rows'; end if;
 body:=replace(body,tail,added||tail);
 execute body;
end $$;

create or replace function public.owner_notify_email_kinds()
returns text[] language sql immutable set search_path = public, pg_temp as $$
  select array['waitlist', 'guide only', 'renewal reminder', 'founding', 'app profile', 'BETA JOINED', 'CHECKOUT STARTED', 'PAID',
               'LIFETIME GIFT CLAIMED', 'REFUND NEEDS SUPPORT', 'REFUND UNFINISHED',
               'PAID, NO LOGIN YET', 'SIGN-UP NEEDS YOU', 'DISPUTE OPENED', 'CHECKOUT ABANDONED', 'FIXED', 'FIXED BY ITSELF']
$$;

revoke all on function public.owner_notify_rows(timestamptz) from public, anon, authenticated, service_role;
revoke all on function public.owner_notify_email_kinds() from public, anon, authenticated;

notify pgrst, 'reload schema';
