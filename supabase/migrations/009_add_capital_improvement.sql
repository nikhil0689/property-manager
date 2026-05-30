-- Add capital_improvement as an expense category.
-- No schema change needed (category is free-text).
-- Recategorize the 2022 roof replacement from repairs to capital_improvement.
update transactions
set category = 'capital_improvement'
where category = 'repairs'
  and year = 2022
  and amount = 18000;
