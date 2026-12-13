-- For owners who lived in the home before renting it out:
--   * rental_start_date: the day it became a rental. Rent, expenses, cash flow and
--     depreciation count from here instead of the purchase date.
--   * value_at_conversion: its fair market value on that day. Depreciation starts
--     from the lower of this and the cost (price + closing costs + improvements).
-- Both stay empty for a home bought as a rental, which keeps every calculation as before.

alter table properties
  add column if not exists rental_start_date   date,
  add column if not exists value_at_conversion numeric
    check (value_at_conversion is null or value_at_conversion > 0);
