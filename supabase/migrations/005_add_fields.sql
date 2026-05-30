-- Actual closing date, separate from start_date (first payment date)
alter table mortgages
  add column if not exists origination_date date;

-- Track whether an expense was disbursed via escrow (prevents double-counting)
alter table expense_entries
  add column if not exists paid_via_escrow boolean not null default false;

-- Capital improvements category (value-adding work: roof, HVAC, remodel, etc.)
alter type expense_category add value if not exists 'capital_improvement';
