create table transactions (
  id            uuid        primary key default gen_random_uuid(),
  property_id   uuid        not null references properties(id) on delete cascade,
  type          text        not null check (type in ('income', 'expense')),
  category      text        not null,
  amount        numeric     not null,
  entry_style   text        not null check (entry_style in ('dated', 'annual_lump')),
  date          date,
  year          integer     not null,
  month         integer     check (month between 1 and 12),
  notes         text,
  auto_generated boolean    not null default false,
  created_at    timestamptz not null default now()
);

alter table transactions enable row level security;

create policy "owner_all" on transactions
  for all using (
    exists (select 1 from properties p where p.id = property_id and p.owner_uid = auth.uid())
  );

create index transactions_property_year on transactions (property_id, year);
create index transactions_auto_gen      on transactions (property_id, category, auto_generated);
