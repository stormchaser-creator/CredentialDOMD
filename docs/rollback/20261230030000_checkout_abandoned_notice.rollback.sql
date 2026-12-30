-- docs/rollback/20261230030000_checkout_abandoned_notice.rollback.sql
-- Rollback for 20261230030000_checkout_abandoned_notice.sql. Run as postgres.
-- Idempotent. To only stop the emails, the second statement alone is enough.

-- The owner row the migration added, taken out of the body as text.
do $$ declare body text; s integer; e integer;
 head constant text:='    -- Abandoned pay-first Checkout (20261230030000).';
 finish constant text:=$end$interval '1 day')
$end$;
begin
 select pg_get_functiondef('public.owner_notify_rows(timestamptz)'::regprocedure) into body;
 s:=position(head in body);
 if s=0 then return; end if;
 e:=position(finish in substr(body,s));
 if e=0 then raise exception 'review owner_notify_rows by hand: the abandoned Checkout row is not as the migration wrote it'; end if;
 body:=left(body,s-1)||substr(body,s+e-1+length(finish));
 execute body;
end $$;

-- As 20261120190000.
create or replace function public.owner_notify_email_kinds()
returns text[] language sql immutable set search_path = public, pg_temp as $$
  select array['waitlist', 'guide only', 'renewal reminder', 'founding', 'app profile', 'BETA JOINED', 'CHECKOUT STARTED', 'PAID',
               'LIFETIME GIFT CLAIMED', 'REFUND NEEDS SUPPORT', 'REFUND UNFINISHED',
               'PAID, NO LOGIN YET', 'SIGN-UP NEEDS YOU', 'DISPUTE OPENED', 'FIXED', 'FIXED BY ITSELF']
$$;

revoke all on function public.owner_notify_rows(timestamptz) from public, anon, authenticated, service_role;
revoke all on function public.owner_notify_email_kinds() from public, anon, authenticated;

notify pgrst, 'reload schema';
