create table if not exists public.sale_scenarios (
  id                uuid default gen_random_uuid() primary key,
  property_id       uuid references public.properties(id) on delete cascade not null,
  name              text not null,
  sale_price        numeric not null,
  listing_agent_pct numeric not null default 2.5,
  buyers_agent_pct  numeric not null default 2.5,
  seller_pays_buyers boolean not null default true,
  transfer_tax_pct  numeric not null default 0.11,
  title_escrow_fee  numeric not null default 2500,
  home_warranty     numeric not null default 0,
  buyer_credit      numeric not null default 0,
  repair_credit     numeric not null default 0,
  staging_cleaning  numeric not null default 0,
  presale_repairs   numeric not null default 0,
  other_prep        numeric not null default 0,
  include_tax       boolean not null default false,
  use_custom_rates  boolean not null default false,
  cg_rate           numeric not null default 15,
  recapture_rate    numeric not null default 25,
  state_tax_rate    numeric not null default 0,
  include_state_tax        boolean not null default false,
  depreciation_entry_mode  text,
  depreciation_total       numeric,
  depreciation_per_year    jsonb,
  created_at               timestamp with time zone default now() not null
);

alter table public.sale_scenarios enable row level security;

create policy "Users can manage their own sale scenarios"
  on public.sale_scenarios
  for all
  using (
    property_id in (
      select id from public.properties where owner_uid = auth.uid()
    )
  )
  with check (
    property_id in (
      select id from public.properties where owner_uid = auth.uid()
    )
  );
