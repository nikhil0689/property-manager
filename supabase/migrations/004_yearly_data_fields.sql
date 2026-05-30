-- Extend loan_balance_snapshots with 1098 fields and per-year payment info
alter table loan_balance_snapshots
  add column if not exists interest_paid            numeric,
  add column if not exists pmi_paid                 numeric,
  add column if not exists hazard_insurance_disbursed numeric,
  add column if not exists property_tax_disbursed   numeric,
  add column if not exists monthly_total_payment    numeric,
  add column if not exists monthly_escrow           numeric;
