-- Phase 1 cleanup: remove all tables not needed for equity tracker
drop table if exists income_entries cascade;
drop table if exists expense_entries cascade;
drop table if exists loan_balance_snapshots cascade;
drop table if exists escrow_balance_snapshots cascade;
drop table if exists property_valuations cascade;

-- Remove stored payment/escrow columns — Phase 1 computes these from loan params
alter table mortgages
  drop column if exists monthly_pi_payment,
  drop column if exists monthly_escrow,
  drop column if exists monthly_total_payment;

-- Drop expense enum (no longer used)
drop type if exists expense_category cascade;
