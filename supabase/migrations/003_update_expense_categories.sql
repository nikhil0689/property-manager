-- Add new enum values
alter type expense_category add value if not exists 'water';
alter type expense_category add value if not exists 'sewer';
alter type expense_category add value if not exists 'repairs';
alter type expense_category add value if not exists 'cleaning';
alter type expense_category add value if not exists 'pest_control';

