-- Shared, view-only demo ("Try the demo" on the home page).
--
-- One made-up owner (id de300000-0000-4000-8000-000000000001, see lib/demo.ts)
-- holds the sample portfolio, loaded with `npm run demo:load`. Visitors don't
-- sign in, so their requests use the `anon` role. These policies let `anon`
-- read that one owner's rows and nothing else. There are no insert, update or
-- delete policies for `anon`, so visitors can't change the demo, and signed-in
-- users (`authenticated`) never see it.

create policy "demo_read" on public.properties
  for select to anon
  using (owner_uid = 'de300000-0000-4000-8000-000000000001'::uuid);

create policy "demo_read" on public.mortgages
  for select to anon
  using (exists (
    select 1 from public.properties p
    where p.id = property_id and p.owner_uid = 'de300000-0000-4000-8000-000000000001'::uuid
  ));

create policy "demo_read" on public.transactions
  for select to anon
  using (exists (
    select 1 from public.properties p
    where p.id = property_id and p.owner_uid = 'de300000-0000-4000-8000-000000000001'::uuid
  ));

create policy "demo_read" on public.yearly_mortgage_summaries
  for select to anon
  using (exists (
    select 1 from public.properties p
    where p.id = property_id and p.owner_uid = 'de300000-0000-4000-8000-000000000001'::uuid
  ));

create policy "demo_read" on public.sale_scenarios
  for select to anon
  using (exists (
    select 1 from public.properties p
    where p.id = property_id and p.owner_uid = 'de300000-0000-4000-8000-000000000001'::uuid
  ));

-- The earlier per-visitor demo (migration 014) is replaced by this one, so its
-- hourly clean-up job and function are no longer needed.
do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.unschedule('delete-expired-demo-users')
      where exists (select 1 from cron.job where jobname = 'delete-expired-demo-users');
  end if;
end;
$$;

drop function if exists public.delete_expired_demo_users(interval);
