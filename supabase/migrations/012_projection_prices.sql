alter table public.sale_scenarios
  add column if not exists projection_prices jsonb;
