create table yearly_mortgage_summaries (
  id                     uuid        primary key default gen_random_uuid(),
  property_id            uuid        not null references properties(id) on delete cascade,
  year                   integer     not null,
  interest_paid          numeric     not null,
  beginning_balance      numeric     not null,
  ending_balance         numeric     not null,
  principal_paid         numeric     not null,
  pmi_paid               numeric,
  escrow_insurance       numeric,
  escrow_taxes           numeric,
  escrow_closing_balance numeric,
  interest_on_escrow     numeric,
  source                 text        not null default '1098',
  entered_at             timestamptz not null default now(),
  unique (property_id, year)
);

alter table yearly_mortgage_summaries enable row level security;

create policy "owner_all" on yearly_mortgage_summaries
  for all using (
    exists (select 1 from properties p where p.id = property_id and p.owner_uid = auth.uid())
  );

alter table transactions add column if not exists paid_via_escrow boolean not null default false;
