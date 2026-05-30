-- Split down_payment into equity portion + closing costs
alter table properties
  add column closing_costs numeric not null default 0,
  add column cash_to_close numeric generated always as (down_payment + closing_costs) stored;
