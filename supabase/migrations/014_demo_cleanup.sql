-- Demo visitors ("Try the demo" on the home page) are anonymous users. Each
-- one gets its own copy of the sample portfolio, owned by that user, so the
-- existing row-level security keeps it apart from everyone else. No table or
-- policy changes are needed.
--
-- This function removes anonymous users older than `max_age`. Deleting a user
-- deletes their properties, and every other row follows through the existing
-- ON DELETE CASCADE foreign keys. Real accounts (is_anonymous = false) are
-- never touched.

create or replace function public.delete_expired_demo_users(max_age interval default interval '24 hours')
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  removed integer;
begin
  delete from auth.users
  where is_anonymous is true
    and created_at < now() - max_age;
  get diagnostics removed = row_count;
  return removed;
end;
$$;

-- Only the database owner (and scheduled jobs) may run it; nobody through the API.
revoke all on function public.delete_expired_demo_users(interval) from public;
revoke all on function public.delete_expired_demo_users(interval) from anon, authenticated;

-- Run it every hour, if the Cron integration (pg_cron) is enabled.
-- If it isn't, enable it (Integrations → Cron) and run the block again.
do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.unschedule('delete-expired-demo-users')
      where exists (select 1 from cron.job where jobname = 'delete-expired-demo-users');
    perform cron.schedule(
      'delete-expired-demo-users',
      '17 * * * *',
      'select public.delete_expired_demo_users()'
    );
  end if;
end;
$$;
