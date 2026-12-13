-- Lets a signed-in user delete their own account from Settings.
--
-- Deleting the auth.users row removes everything they own: properties are
-- `on delete cascade` from auth.users, and every other table cascades from
-- properties. The function runs with the owner's rights because ordinary
-- users can't touch auth.users, so it only ever deletes the caller's own row.

create or replace function public.delete_my_account()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
begin
  if uid is null then
    raise exception 'Not signed in';
  end if;
  -- The shared demo owner (lib/demo.ts) is never deleted this way.
  if uid = 'de300000-0000-4000-8000-000000000001'::uuid then
    raise exception 'The demo account cannot be deleted';
  end if;
  delete from auth.users where id = uid;
end;
$$;

revoke all on function public.delete_my_account() from public, anon;
grant execute on function public.delete_my_account() to authenticated;
