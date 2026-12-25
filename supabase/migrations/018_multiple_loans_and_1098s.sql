-- More than one 1098 in a year: after a refinance (a new loan) or when the loan
-- moves to a new mortgage company (same loan, two forms).
--
-- Safe to run more than once. It only adds columns and removes the old
-- "one 1098 per property per year" rule; no existing row is changed or deleted.
-- Run it before deploying the code that goes with it.

-- A refinance is a second row in mortgages. Its closing costs live on the loan
-- (the first loan's costs are already on properties.closing_costs).
alter table public.mortgages
  add column if not exists closing_costs numeric;

-- Which loan a 1098 belongs to, who sent it and which months it covers.
-- Existing rows keep mortgage_id empty (the app works out the loan) and cover
-- January through December.
alter table public.yearly_mortgage_summaries
  add column if not exists mortgage_id        uuid references public.mortgages(id) on delete set null,
  add column if not exists lender             text,
  add column if not exists period_start_month integer not null default 1,
  add column if not exists period_end_month   integer not null default 12;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.yearly_mortgage_summaries'::regclass
      and conname = 'yearly_mortgage_summaries_period_check'
  ) then
    alter table public.yearly_mortgage_summaries
      add constraint yearly_mortgage_summaries_period_check
      check (period_start_month between 1 and 12
         and period_end_month between period_start_month and 12);
  end if;
end;
$$;

-- Drop whatever enforces one row per (property_id, year), whatever it is named.
do $$
declare
  r record;
begin
  for r in
    select i.indexrelid::regclass as index_name, c.conname
    from pg_index i
    left join pg_constraint c on c.conindid = i.indexrelid and c.contype = 'u'
    where i.indrelid = 'public.yearly_mortgage_summaries'::regclass
      and i.indisunique
      and not i.indisprimary
      and (
        select array_agg(a.attname::text order by a.attname)
        from pg_attribute a
        where a.attrelid = i.indrelid and a.attnum = any (i.indkey)
      ) = array['property_id', 'year']
  loop
    if r.conname is not null then
      execute format('alter table public.yearly_mortgage_summaries drop constraint %I', r.conname);
    else
      execute format('drop index %s', r.index_name);
    end if;
  end loop;
end;
$$;

create index if not exists yearly_mortgage_summaries_property_year
  on public.yearly_mortgage_summaries (property_id, year);

-- Tell the Supabase API about the new columns right away.
notify pgrst, 'reload schema';
