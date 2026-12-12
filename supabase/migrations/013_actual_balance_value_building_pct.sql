-- Let any owner keep the app in step with reality without a 1098:
--   * the balance shown on a recent mortgage statement (after that month's payment)
--   * the home's current market value and where it came from
--   * the share of the purchase price that is the building (for depreciation)

alter table mortgages
  add column if not exists actual_balance      numeric,
  add column if not exists actual_balance_date date;

alter table properties
  add column if not exists current_value        numeric,
  add column if not exists current_value_source text,
  add column if not exists current_value_date   date,
  add column if not exists building_pct         numeric
    check (building_pct is null or (building_pct > 0 and building_pct <= 100));
