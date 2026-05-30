-- Add escrow_refund to yearly_mortgage_summaries
alter table yearly_mortgage_summaries
  add column if not exists escrow_refund numeric;
