-- Expense categories enum
create type expense_category as enum (
  'mortgage_pi',
  'property_tax',
  'home_insurance',
  'flood_insurance',
  'utilities',
  'home_warranty',
  'maintenance',
  'extra_principal',
  'pmi',
  'other'
);

-- Properties
create table properties (
  id uuid primary key default gen_random_uuid(),
  owner_uid uuid not null references auth.users(id) on delete cascade,
  name text not null,
  address text,
  purchase_price numeric not null,
  purchase_date date not null,
  down_payment numeric not null,
  created_at timestamptz not null default now()
);

-- Mortgages
create table mortgages (
  id uuid primary key default gen_random_uuid(),
  property_id uuid not null references properties(id) on delete cascade,
  original_balance numeric not null,
  interest_rate numeric not null,
  term_months integer not null,
  start_date date not null,
  monthly_pi_payment numeric not null,
  monthly_escrow numeric not null default 0,
  monthly_total_payment numeric not null
);

-- Loan balance snapshots (from 1098 or statements)
create table loan_balance_snapshots (
  id uuid primary key default gen_random_uuid(),
  property_id uuid not null references properties(id) on delete cascade,
  year integer not null,
  start_balance numeric not null,
  end_balance numeric not null,
  source text,
  unique(property_id, year)
);

-- Income entries
create table income_entries (
  id uuid primary key default gen_random_uuid(),
  property_id uuid not null references properties(id) on delete cascade,
  year integer not null,
  month integer not null check (month between 1 and 12),
  amount numeric not null,
  notes text
);

-- Expense entries
create table expense_entries (
  id uuid primary key default gen_random_uuid(),
  property_id uuid not null references properties(id) on delete cascade,
  year integer not null,
  month integer not null check (month between 1 and 12),
  category expense_category not null,
  amount numeric not null,
  notes text
);

-- Property valuations
create table property_valuations (
  id uuid primary key default gen_random_uuid(),
  property_id uuid not null references properties(id) on delete cascade,
  year integer not null,
  estimated_value numeric not null,
  source text,
  unique(property_id, year)
);

-- Escrow balance snapshots (informational only, never used in equity)
create table escrow_balance_snapshots (
  id uuid primary key default gen_random_uuid(),
  property_id uuid not null references properties(id) on delete cascade,
  year integer not null,
  closing_balance numeric not null,
  unique(property_id, year)
);

-- RLS
alter table properties enable row level security;
alter table mortgages enable row level security;
alter table loan_balance_snapshots enable row level security;
alter table income_entries enable row level security;
alter table expense_entries enable row level security;
alter table property_valuations enable row level security;
alter table escrow_balance_snapshots enable row level security;

-- Properties: owner can do everything
create policy "owner_all" on properties
  for all using (owner_uid = auth.uid());

-- Child tables: access via property ownership
create policy "owner_all" on mortgages
  for all using (
    exists (select 1 from properties p where p.id = property_id and p.owner_uid = auth.uid())
  );

create policy "owner_all" on loan_balance_snapshots
  for all using (
    exists (select 1 from properties p where p.id = property_id and p.owner_uid = auth.uid())
  );

create policy "owner_all" on income_entries
  for all using (
    exists (select 1 from properties p where p.id = property_id and p.owner_uid = auth.uid())
  );

create policy "owner_all" on expense_entries
  for all using (
    exists (select 1 from properties p where p.id = property_id and p.owner_uid = auth.uid())
  );

create policy "owner_all" on property_valuations
  for all using (
    exists (select 1 from properties p where p.id = property_id and p.owner_uid = auth.uid())
  );

create policy "owner_all" on escrow_balance_snapshots
  for all using (
    exists (select 1 from properties p where p.id = property_id and p.owner_uid = auth.uid())
  );
