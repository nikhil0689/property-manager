# Landlio: rental property equity tracker
# Rental Property Equity Tracker

## How to work on this project
- Read this entire file before making any changes
- Never create tables, pages, or components not defined below
- Run `npm run lint` before finishing any task
- Use @supabase/ssr for all Supabase clients
- Server Components for data fetching
- Client Components only for interactive UI
- Never modify auto_generated = true transactions directly
- When mortgage terms change, delete and regenerate
  all auto_generated transactions, do not patch them

## Technical stack
- Next.js App Router
- Supabase Postgres
- Vercel hosting
- Tailwind CSS + shadcn/ui

---

## Product requirements

# Rental Property Equity Tracker

## Goal
A Next.js web app for tracking rental property financials —
income, expenses, mortgage, and equity growth across multiple
years. Replaces a manual spreadsheet with a clean dashboard.

## Tech stack
- Framework: Next.js (App Router)
- Database: Supabase (Postgres)
- Hosting: Vercel
- Styling: Tailwind CSS
- Auth: Supabase Auth
- UI components: shadcn/ui

---

## Cleanup — remove anything not listed in this prompt
Drop any tables, pages, components, or UI not explicitly
defined below. Do not keep legacy code from previous
iterations.

---

## Database schema

### properties
| column         | type      | notes                        |
|----------------|-----------|------------------------------|
| id             | uuid      | primary key                  |
| owner_uid      | uuid      | FK → auth.users (RLS)        |
| name           | text      | nickname e.g. "123 Maple St" |
| address        | text      | optional                     |
| purchase_price | numeric   |                              |
| purchase_date  | date      |                              |
| down_payment   | numeric   | equity portion only          |
| closing_costs  | numeric   | nullable                     |
| current_value  | numeric   | nullable, owner's estimate   |
| current_value_source | text | nullable, e.g. "Zillow"     |
| current_value_date | date  | nullable                     |
| building_pct   | numeric   | nullable, 1–100; default 80 for depreciation |
| created_at     | timestamp |                              |

### mortgages
| column           | type    | notes                      |
|------------------|---------|----------------------------|
| id               | uuid    | primary key                |
| property_id      | uuid    | FK → properties            |
| original_balance | numeric |                            |
| interest_rate    | numeric | e.g. 0.0325 for 3.25%     |
| term_months      | integer | 180 or 360                 |
| origination_date | date    | actual closing date        |
| start_date       | date    | first payment date         |
| actual_balance   | numeric | nullable, balance on a statement, after that month's payment |
| actual_balance_date | date | nullable, first of that month |

A property can have several mortgages rows: a refinance adds one that pays
off the one before it (closing_costs holds its closing costs, empty on the
first loan). A change of mortgage company is not a new row.
lib/loans.ts loanHistory() joins them; pass that history, not one row, to the
amortization, equity, report and sale math.

### transactions
| column          | type      | notes                          |
|-----------------|-----------|--------------------------------|
| id              | uuid      | primary key                    |
| property_id     | uuid      | FK → properties                |
| type            | text      | 'income' or 'expense'          |
| category        | text      | see enum below                 |
| amount          | numeric   |                                |
| entry_style     | text      | 'dated' or 'annual_lump'       |
| date            | date      | set if entry_style = 'dated'   |
| year            | integer   | always set                     |
| month           | integer   | set only if entry_style=dated  |
| notes           | text      | optional                       |
| paid_via_escrow | boolean   | default false                  |
| auto_generated  | boolean   | true for mortgage from schedule|
| created_at      | timestamp |                                |

Category enum:
  Income:   rental_income, escrow_refund
  Expense:  mortgage_pi, extra_principal,
            water, sewer, home_warranty,
            repairs, capital_improvement,
            cleaning, home_insurance,
            flood_insurance, pest_control,
            property_tax, pmi, other

  escrow_refund: lender refund when escrow account closes
    or is over-funded — NOT income. Escrow disbursements
    (tax, insurance) are already recorded as expenses, so the
    refund only returns the owner's own money. Shown for
    reference; lib/cashflow.ts summarizeTransactions excludes it.

  capital_improvement: value-adding work (roof, HVAC, etc.)
    - included in net CF and total cash out
    - excluded from operating CF (same as mortgage_pi/extra_principal)
    - displayed as a separate section below operating expenses
    - counted ONCE in sale math, as cash invested
    - depreciated separately from the month it was made

### yearly_mortgage_summaries
| column                 | type      | notes                      |
|------------------------|-----------|----------------------------|
| id                     | uuid      | primary key                |
| property_id            | uuid      | FK → properties            |
| year                   | integer   |                            |
| interest_paid          | numeric   | 1098 box 1                 |
| beginning_balance      | numeric   | 1098 box 2                 |
| ending_balance         | numeric   | year end balance           |
| principal_paid         | numeric   | computed: begin − end      |
| pmi_paid               | numeric   | 1098 box 5, nullable       |
| escrow_insurance       | numeric   | hazard insurance disbursed |
| escrow_taxes           | numeric   | property taxes disbursed   |
| escrow_closing_balance | numeric   | informational only         |
| interest_on_escrow     | numeric   | informational only         |
| escrow_refund          | numeric   | nullable, escrow refund    |
| source                 | text      | always '1098'              |
| entered_at             | timestamp |                            |
| mortgage_id            | uuid      | nullable FK → mortgages    |
| lender                 | text      | nullable                   |
| period_start_month     | integer   | months the form covers     |
| period_end_month       | integer   | 1–12, default all year     |

One row per 1098, so a year can have several (refinance, or a new mortgage
company). Year interest, principal and escrow are the sum of the forms; months
with no form come from the schedule (yearInterest). Entries derived from 1098s
(escrow expenses, refund, detected extra principal) are rebuilt from all of the
year's forms after any save or delete (lib/form-1098.ts).
A refinance payoff is never principal paid by the owner: loanCash() splits the
owner's paydown, the amount added by refinancing and its closing costs.

### sale_scenarios
| column                  | type    | notes                                   |
|-------------------------|---------|-----------------------------------------|
| id                      | uuid    | primary key                             |
| property_id             | uuid    | FK → properties                         |
| name                    | text    | user label e.g. "List at $500k"         |
| sale_price              | numeric |                                         |
| listing_agent_pct       | numeric | default 3.0                             |
| buyers_agent_pct        | numeric | default 3.0                             |
| seller_pays_buyers      | boolean | default true                            |
| transfer_tax_pct        | numeric | default 0.11                            |
| title_escrow_fee        | numeric | default 2500                            |
| home_warranty           | numeric | offer to buyer, default 0               |
| buyer_credit            | numeric | concession, default 0                   |
| repair_credit           | numeric | concession, default 0                   |
| staging_cleaning        | numeric | prep cost, default 0                    |
| presale_repairs         | numeric | prep cost, default 0                    |
| other_prep              | numeric | prep cost, default 0                    |
| include_tax             | boolean | whether tax tab is enabled              |
| use_custom_rates        | boolean | custom vs estimated CG rates            |
| cg_rate                 | numeric | capital gains rate %, default 15        |
| recapture_rate          | numeric | depreciation recapture rate, default 25 |
| state_tax_rate          | numeric | state rate %, default 9.3 (CA)         |
| include_state_tax       | boolean | default false                           |
| depreciation_entry_mode | text    | 'total' or 'per_year'                   |
| depreciation_total      | numeric | total depr if mode=total                |
| depreciation_per_year   | jsonb   | {year: amount} if mode=per_year         |
| projection_prices       | jsonb   | {year: price} for future price table    |
| created_at              | timestamp |                                       |

These are the ONLY five tables. Do not create any others.

---

## Auth
- Supabase Auth, email + password
- First login → onboarding
- Subsequent logins → /dashboard
- Multiple properties → land on last viewed property

## Demo ("Try the demo" on the home page)
- One shared, view-only sample account. The demo owner
  (DEMO_OWNER_ID in lib/demo.ts) is a banned auth user nobody can sign
  in as. `npm run demo:load` (scripts/load-demo.ts, needs the project's
  secret key) creates it and loads the sample portfolio once; running it
  again changes nothing. The data is never refreshed or deleted.
- POST /demo (app/demo/route.ts) sets the demo cookie; visitors stay
  signed out. lib/viewer.ts getViewer() returns the signed-in user, or
  the demo owner for a demo visitor; pages read by viewer.ownerId.
  A signed-in user always wins over the cookie. POST /demo/exit clears it.
- Migration 015 lets the anon role SELECT the demo owner's rows only.
  No insert, update or delete for anon, so the database refuses demo
  writes. Signed-in users (authenticated) never see demo rows.
- In the UI, call useViewOnly().blockIfDemo() (components/view-only.tsx)
  at the start of any save or delete: it shows a "view only" note.
  Forms still open so visitors can see them. Demo pages skip the
  mortgage catch-up writes (ensureMortgageEntriesUpToDate).
- Sample data: lib/demo-data.ts (buildDemoPortfolio), made up, built
  relative to the load date. Three rentals: Cedar Lane House (2019,
  loan, extra principal, 1098s, statement), Riverside Condo (2021,
  cash), Oak Street Townhome (2025, loan). Loan figures come from
  lib/amortization.ts; demo-data.test.ts checks them. Keep each
  property under 1,000 transactions (API page size).

## RLS
Enable on all tables.
properties: owner_uid = auth.uid()
All other tables: accessible via property_id →
  properties → owner_uid = auth.uid()

---

## Onboarding
Triggered on first login or "Add another property."
Multi-step wizard. Progress indicator: Step 1 of 3.
Max 4 fields per step.

### Step 1 — Property details
- Property nickname (required)
- Address (optional)
- Purchase price (required)
- Purchase date (required)
- Down payment — toggle between two modes:
    Mode A: dollar amount
    Mode B: percentage of purchase price
            app computes: down_payment =
            purchase_price × (pct / 100)
            show computed amount live below field
- Closing costs (optional)
  Helper: "Found on your Closing Disclosure. Includes
  lender fees, title insurance, escrow setup, prepaid
  interest. You can add this later."
  "Skip for now" → saves null

### Step 2 — Loan details
- Original loan amount (required)
- Annual interest rate % (required)
- Origination date — full date, actual closing date
  (required)
- First payment date — month + year picker (required)
- Loan term — selector: 15 years / 30 years (required)

App computes and displays live:
  Monthly P+I: $X,XXX.XX
  (standard amortization formula:
   M = P × [r(1+r)^n] / [(1+r)^n − 1])

### Step 3 — Review and confirm
Clean summary of all entered values.
"Edit" link next to each section to go back.
"Confirm and go to dashboard" button.
On confirm → redirect to /dashboard.

---

## Multi-property support
- User can own multiple properties
- Property switcher in top nav
- "Add another property" always visible
- Each property uses the same onboarding flow
- Dashboard always shows selected property data

---

## Amortization utility
Pure function, no side effects, not stored in database:
  generateAmortizationSchedule(mortgage) → monthly entries[]

  monthly_rate = interest_rate / 12
  monthly_pi = P × [r(1+r)^n] / [(1+r)^n − 1]
  Each entry: { month, year, principal, interest, balance }

  For origination year only — compute prepaid interest:
    days = days_in_origination_month − origination_day
    prepaid = original_balance × (rate/12)
              × (days / days_in_origination_month)
  Add prepaid to first year interest total.
  Do not add it as a schedule entry.

Always use start_date as first schedule entry.
Memoize per mortgage record — called frequently.

Loan inputs (lib/amortization.ts buildLoanInputs):
  generateAmortizationSchedule(mortgage, inputs) also applies
  - extra principal transactions (lump sums with no month go in December)
  - balance anchors: a 1098 ending balance (December of that year)
    and the statement balance in mortgages.actual_balance.
    The balance resets to the anchor and the difference is recorded
    as `adjustment`. A statement beats a 1098 for the same month.
  Always pass inputs when showing a balance, principal or interest.
  The balance source of truth: statement > 1098 > schedule.

Sale and report math (lib/report.ts, sell calculator):
  Principal paid (regular + extra) is cash the owner put in. Count it
  once, as money in; the smaller payoff at sale returns it. Never add
  it as gain. Capital improvements are also counted once.
  Depreciation: lib/depreciation.ts (27.5 yrs, mid-month, building
  share of price + closing costs, plus each improvement).
  Tax figures by year (lib/tax.ts — update each fall): ordinary brackets,
  standard deduction, and the 0% and 15% capital gains ceilings.
  Sale tax (lib/sale-tax.ts, saleTax): with taxable income entered,
    released losses come off ordinary income first; depreciation
    recapture is taxed at the owner's bracket, capped at 25%; the rest
    of the gain stacks into 0% / 15% / 20%; 3.8% NIIT applies to the
    gain above the MAGI threshold ($200k single, $250k MFJ; MAGI is
    approximated as taxable income + standard deduction). Without
    income, or with custom rates: 25% / 15% (or the custom rates), no
    NIIT, and released losses reduce the gain (recapture first).
    State tax is the state rate on (gain − released losses).
  Suspended passive losses (Form 8582 carryover) are an input on the
  tax card, default 0. Not saved with scenarios.
  Rent counts in profit: break-even and $50K prices, the value range
  profit and every future-year profit include the rent kept so far
  (rent − costs − interest, the report's operating CF). Future years
  add rent − costs − interest from next month through December of the
  sale year (keepPeriod). Principal stays in money put in.
  Break-even: (loan + invested − rent kept + fixed costs + target)
  ÷ (1 − percentage selling costs), so the extra $50K also covers its
  own selling costs.
  The sale month counts half a month of depreciation (mid-month
  convention): accumulatedDepreciation(assets, year, month − 0.5).
  Report equity (reportEquity): purchase price − loan balance, and
  the owner's estimate (properties.current_value) − loan balance,
  with the difference as appreciation. No selling costs or tax on the
  report; those belong on Sell Now. The report saves the estimate
  with today's date in current_value_date (same field the dashboard
  uses), so no extra table or column.

getYearScheduleTotals(mortgage, year, upToMonth?)
  Returns { interest, principal, endingBalance } for year.
  Optional upToMonth (1–12) caps results to a partial year.
  Used by dashboard to get YTD interest for the current
  year without including future schedule months.

---

## Auto-generated mortgage transactions
On property creation and whenever mortgage terms change:
  Generate mortgage_pi transactions for every month
  from start_date to current month.
  Mark auto_generated = true.
  User cannot edit or delete these.
  Show lock icon with tooltip: "Auto-generated from
  mortgage schedule. Edit in Settings to change."

When mortgage terms are edited → delete all
auto_generated = true transactions and regenerate.

---

## Year and month auto-generation
From purchase_date to current month, auto-generate
year and month slots. User never creates these manually.

Rules:
- Years: purchase year to current year
- Months before purchase_date → locked
- Months after current month → locked
- Purchase month → open for expenses, locked for income
  if rent started the following month
- All other past months → open

---

## Two mortgage entry paths

### Path A — Real-time monthly logging
User logs mortgage payment as it happens.
  category: mortgage_pi
  entry_style: dated
  amount: full payment amount
  date: exact payment date
Optional — user can skip and use Path B only.

### Path B — 1098 annual entry
User enters 1098 form data once a year.
Saved to yearly_mortgage_summaries.
This is the more accurate path.

Fields collected from 1098 form:
- Tax year
- Mortgage interest paid (box 1)
- Outstanding principal at start of year (box 2)
- Remaining balance at end of year
- PMI paid (box 5) — optional
- Hazard / home insurance disbursed via escrow
- Property taxes disbursed via escrow
- Escrow closing balance (informational only)
- Interest on escrow (informational only)

After saving, app auto-computes:
  principal_paid = beginning_balance − ending_balance
  scheduled_principal = sum from amortization for year
  extra_principal = principal_paid − scheduled_principal

If extra_principal > $50:
  Show: "It looks like you paid $X in extra principal
  in [year]. This has been recorded automatically."
  Auto-create extra_principal transaction:
    entry_style: annual_lump
    year: tax year
    notes: "Detected from 1098 data"

If extra_principal < −$50:
  Show warning: "Your 1098 shows less principal paid
  than expected. Your interest rate or start date may
  need adjustment. Check Settings."

### Escrow disbursements → auto-create expenses
When user enters 1098 escrow disbursements:

  escrow_insurance > 0 →
    Auto-create transaction:
      category: home_insurance
      amount: escrow_insurance
      entry_style: annual_lump
      year: tax year
      paid_via_escrow: true
      notes: "From 1098 escrow disbursement"

  escrow_taxes > 0 →
    Auto-create transaction:
      category: property_tax
      amount: escrow_taxes
      entry_style: annual_lump
      year: tax year
      paid_via_escrow: true
      notes: "From 1098 escrow disbursement"

  pmi_paid > 0 →
    Auto-create transaction:
      category: pmi
      amount: pmi_paid
      entry_style: annual_lump
      year: tax year
      paid_via_escrow: true
      notes: "From 1098 PMI"

### Double-count detection
After auto-creating escrow-sourced entries, check for
existing manual entries in same category and year.

If duplicates found → show warning:
  "You already have $X in [category] entries for [year].
  Your 1098 shows $Y was paid via escrow. These may be
  the same payment. Please review."
  Show both entries side by side with delete buttons.

---

## Loan balance source of truth
Priority order:
1. yearly_mortgage_summaries.ending_balance (highest trust)
2. Amortization schedule (fallback)

When 1098 data exists for a year, use ending_balance as
the base. Then add amortization-computed months on top
for the current partial year.

Example:
  2024 1098 ending_balance = $318,657
  Today = May 2026 → add 17 months of amortization
  Result is more accurate than pure schedule from 2022.

---

## Transaction entry — two entry styles

### Style 1 — Dated entry
User pays something today → logs it today.
  entry_style: dated
  date: today (default, changeable)
  year + month: derived from date

### Style 2 — Annual lump sum
User knows yearly total, not monthly breakdown.
  entry_style: annual_lump
  year: selected
  month: null
  date: null

Both styles can coexist for same category and year.
When both exist, show warning:
  "You have both monthly entries ($X) and an annual
  total ($Y) for [category] in [year]. The annual
  total may overlap with your monthly entries.
  Please review."
Never auto-combine. Let user resolve.

---

## Property tax
Paid twice a year — no special handling needed.
User logs two separate dated entries in the months paid.
e.g. April: $2,869 and October: $2,870
Both use category: property_tax

---

## Pages and routes

### /dashboard
Default view. Shows selected property data.

Property selector dropdown at top.
"+ Add property" in dropdown.

Year tabs: 2022  2023  2024  2025  2026
  Gray dot  = no data
  Amber dot = partial data
  Green dot = data present
Default: current year tab.

Metric cards (6):
  1. Current equity
     = current_property_value − current_loan_balance
     current_property_value: purchase_price by default;
     user can override with a current estimate via the
     "Update →" modal in the equity breakdown card
     current_loan_balance from priority order above

  2. Loan balance
     Show label: "Verified · [year] 1098" if snapshot
     exists, else "Estimated · based on schedule"

  3. Principal paid
     = original_balance − current_loan_balance

  4. Rental income YTD (selected year)
     If escrow_refund income exists for the year, label
     becomes "Total Income [year]" and the sub-line
     shows rent + escrow refund breakdown.

  5. Operating cash flow YTD
     = total_income
       − all expense transactions excl. mortgage_pi,
         extra_principal, and capital_improvement
       − interest from schedule (YTD months only for
         current partial year; full year for past years)
     For the current year, interest is capped to the
     current month so it matches the months covered by
     auto-generated mortgage_pi transactions.

  6. Net cash flow YTD
     = total_income − all expense transactions
       (mortgage_pi IS included)

Equity breakdown card:
  Property value:   $XXX,XXX   [Update → link]
  Loan balance:     $XXX,XXX
  ─────────────────────────
  Down payment:     $XX,XXX
  Principal paid:   $XX,XXX
  Appreciation:     — (or +$X if user entered value)
  ─────────────────────────
  Total equity:     $XX,XXX
  Data source shown next to each figure (estimated /
  verified + year)

  "Update →" link opens a modal to enter a current
  property value estimate (Zillow / Redfin / Appraisal /
  Other) with a month picker. Stored in client state only
  (not persisted to database). Updates equity card and
  appreciation row live.

Income vs expense bar (selected year):
  Income:   ████  $XX,XXX
  Expenses: ████  $XX,XXX

Monthly income grid (selected year):
  12 cells. Green = entry exists. Gray = no entry.
  Locked = before purchase or future month.
  Click cell → quick add pre-filled with that month
  and rental_income category.

Year completeness indicator:
  All of rental_income, mortgage_pi, water, sewer,
  property_tax, home_insurance have entries → green
  Some missing → amber with "X categories missing"
  None → gray

### /transactions
All entries for selected property.
Filter by: year, category, type, entry_style.

Grouped by year then month:
  2023
    December
      Dec 5  · Water          · $58.00      [edit][delete]
      Dec 5  · Rent           · $2,439.00   [edit][delete]
    November
      Nov 18 · Pest Control   · $58.00      [edit][delete]
    Annual totals
      Home Insurance (annual) · $652.00     [edit][delete]
  1098 entered ✓ · 2023

Auto-generated mortgage entries:
  Show with lock icon. Not editable or deletable.

### /transactions/[year]
Year summary page.

1098 section at top:
  If not entered: "Have your [year] 1098?
  Enter it for exact numbers." [Enter 1098] button
  If entered: green "1098 entered ✓" badge
  Show: interest $XX,XXX · principal $XX,XXX · [Edit]

Reconciliation card (shown after 1098 entered):
  SCHEDULE VS ACTUAL — [year]
  ─────────────────────────────────────
  Interest (computed):    $XX,XXX
  Interest (1098):        $XX,XXX
  Difference:             $XXX  ✓ or ⚠
  ─────────────────────────────────────
  Principal (computed):   $XX,XXX
  Principal (1098):       $XX,XXX
  Extra principal:        $XXX
  ─────────────────────────────────────
  Balance (computed):     $XXX,XXX
  Balance (1098):         $XXX,XXX
  Using 1098 balance ✓

Year P&L summary:
  INCOME
    Rental income:        $XX,XXX
  OPERATING EXPENSES
    Mortgage P+I:         $XX,XXX  (auto)
    Water:                $XX,XXX
    Sewer:                $XX,XXX
    Property tax:         $XX,XXX
    Home insurance:       $XX,XXX
    Flood insurance:      $XX,XXX
    Home warranty:        $XX,XXX
    Repairs:              $XX,XXX
    Cleaning:             $XX,XXX
    Pest control:         $XX,XXX
    PMI:                  $XX,XXX
    Extra principal:      $XX,XXX
    ────────────────────────────
    Total expenses:       $XX,XXX
  ────────────────────────────────
  Operating cash flow:    $XX,XXX
  Net cash flow:          $XX,XXX

Show "Partial year" badge on purchase year and
current year.

### /settings
Property details section:
  Edit all Step 1 onboarding fields.
  Closing costs — add/edit if not entered at onboarding.
  Show nudge if closing_costs is null:
    "Add closing costs for more accurate ROI."

Loan details section:
  Edit all Step 2 onboarding fields.
  Any change → recompute amortization and regenerate
  auto-generated mortgage transactions.

Danger zone:
  Delete property (with confirmation dialog).
  Deletes property and all associated records.

### /sell/[property_id]
Sell Now calculator — full net proceeds + tax analysis.
Accessible via "Sell Now" button in dashboard top bar.

#### Inputs — Selling costs
  Sale price (required, number field with live calc)
  Listing agent %     (default 3.0%)
  Buyer's agent %     (default 3.0%)
  Seller pays buyer's commission toggle (default on)
  Transfer tax %      (default 0.11%)
  Title & escrow fee  (default $2,500 flat)
  Home warranty offer (default $0)

#### Inputs — Concessions
  Buyer credit
  Repair credit

#### Inputs — Prep & staging
  Cleaning, Staging, Pre-sale repairs, Photography,
  Landscaping, Other prep

#### Results panel (live, updates on every keystroke)
  Selling costs subtotal
  Concessions subtotal
  Prep subtotal
  ──────────────────
  Total costs
  Net sale proceeds  = sale_price − total_costs
  Loan payoff        = current loan balance
  ──────────────────
  Gross proceeds     = net_sale_proceeds − loan_payoff
  Total invested     = down_payment + closing_costs
                       + capital_improvements (from txns)
  Net profit         = gross_proceeds − total_invested
  Total return %
  Annualized return %

  Break-even prices (three tiers):
    Just cover the loan
    Recover total investment (less rent kept so far)
    Recover investment + $50k (less rent kept so far)
  The after-tax "recover total investment" price is also shown at the top,
  in the Sale Price card.

#### Home value range
  Low and high prices next to the likely (main) sale price. They follow the
  likely price at −5% / +5% until the user types one (Reset goes back).
  A card above the report runs the same sale at all three prices: sale
  price, tax, cash at closing and profit over everything put in.
  Not saved with scenarios.

#### Tax tab (optional, toggled on/off)
Two sub-tabs: Estimate (auto rates) vs Custom (manual).

  Both modes:
    Filing status: Married / Single selector
    Estimated taxable income: used to determine 0% CG room
    State picker (lib/state-tax.ts: all 50 states + DC) and a state rate %.
      Picking a state fills its flat rate, or its top rate where rates are
      graduated, or 0% where it has no income tax; the user can edit the rate.
      The state is guessed from the property address. The rate applies to the
      whole taxable gain (states have no separate recapture rate). 0% = none.
      Saved scenarios keep the rate (state_tax_rate, include_state_tax = rate > 0),
      not the state. Older estimate-tab scenarios load at their saved 9.3%.

    Past rental losses you couldn't deduct (Form 8582), default 0

  Custom mode adds:
    Capital gains rate %
    Depreciation recapture rate %
    (no 3.8% NIIT in custom mode)

  Depreciation section:
    Toggle: "Total" or "Per Year" entry
    Per-year mode: editable grid of annual depr amounts
    Total mode: single number field
    Auto-populated from IRS straight-line formula:
      (purchase_price × 0.80) / 27.5 per year
      Partial first and last years pro-rated by month

  Tax results:
    Adjusted cost basis
    Taxable gain
    Depreciation recapture tax
    Depreciation recapture at the owner's bracket, up to 25%
    Capital gains tax (with 0% / 15% / 20% bracket breakdown)
    3.8% net investment income tax
    Released rental losses (a saving)
    State tax (if enabled)
    Total tax
    Net cash after tax

  After-tax break-even shown alongside pre-tax break-even.

#### Future projection table
  User can enter custom prices for future years
  (e.g. sell in 2027 for $520k, 2028 for $540k…)
  Each row computes: sale year, price, loan balance at
  year-end, net before tax, accumulated depreciation,
  tax (federal + state), net after tax, gain on investment.
  Gain = net after tax − money put in + rent kept so far + rent until
  the sale (the rent inputs above the projections, always shown).
  Rows are saved to sale_scenarios.projection_prices (jsonb).

#### Keep renting vs sell now (lib/keep-vs-sell.ts)
  Rent inputs always show above the projections (they feed every year's profit);
  the toggle adds the keep-vs-sell columns. Inputs: rent per month, costs per month (not
  the mortgage), rent and cost growth per year, and what the cash from selling
  now could earn per year. Rent and costs start from the last full year of
  transactions (income and operating expenses ÷ 12).
  For each projected sale year (end of December):
    Cash while kept = rent − costs − mortgage interest − principal paid,
                      for the months after this one (interest and principal
                      from the amortization schedule)
    Keep, then sell = after-tax cash from that year's sale + cash while kept
    Sell now        = today's after-tax sale cash × (1 + return)^(months/12)
    Keep vs sell    = Keep, then sell − Sell now
  In market-scenario mode, "now" is the scenario's current-year row.
  Monthly cash earns nothing, and tax on rent or investment returns is ignored.

#### Saved scenarios
  User can save a named scenario (name + all form state).
  Saved to sale_scenarios table.
  Scenario list shown below calculator.
  Click scenario → restores full form state.
  Delete button on each scenario.

---

## Quick add — floating + button
Always visible on dashboard and transactions pages.
Opens a simple form:
  - Type: Income / Expense (toggle, default Expense)
  - Category: dropdown filtered by type
  - Amount: number field
  - Entry style toggle: "Exact date" / "Full year total"
    Exact date → show date picker (default today)
    Full year total → show year selector
  - Notes: optional

One tap to save. No navigation away from current page.

---

## Implementation notes

### Supabase
- @supabase/ssr for server and browser clients
- Server Components for all data fetching
- Client Components only for forms, wizards,
  quick add, inline edits

### Currency
toLocaleString('en-US', { style: 'currency',
currency: 'USD' })

### Colors
Positive / income / equity = green
Negative / expense = red or amber
Neutral = default text color

### Design
- Tailwind CSS, dark mode via dark: classes
- shadcn/ui for dialogs, dropdowns, tables, forms
- Desktop-first, mobile responsive
- Clean minimal aesthetic — no decorative elements

### Cash flow formulas

  operating_expenses =
    all expense transactions
    WHERE category NOT IN
    ('mortgage_pi', 'extra_principal', 'capital_improvement')

  interest_ytd =
    IF 1098 exists for year → use interest_paid from summary
    ELSE → getYearScheduleTotals(mortgage, year, upToMonth)
    where upToMonth = current month for current partial year,
    undefined (full year) for past completed years.
    This ensures interest matches the months covered by
    auto-generated mortgage_pi transactions.

  operating_cf = total_income − operating_expenses − interest_ytd
  net_cf       = total_income − all_expense_transactions

  Invariant: operating_cf > net_cf always.
  (Net CF includes full P+I; operating CF replaces P+I
  with interest-only from the schedule.)

### No features beyond this prompt
Do not build anything not explicitly described above.
No reports page, no charts, no export. Those come in
future phases.

## UI Design System

### Overall aesthetic
Warm, approachable, and premium. Dark mode first.
Think Notion meets a high-end finance dashboard.
Numbers are the hero — every key metric should
be immediately readable and visually prominent.
No cold grays or harsh blacks. Everything feels
intentional and crafted, not generic.

### Color palette

Background layers (dark mode):
  --bg-base:        #0F0E0D  (page background — warm near-black)
  --bg-surface:     #1A1916  (cards, panels)
  --bg-elevated:    #242220  (hover states, nested cards)
  --bg-input:       #2A2825  (form inputs, dropdowns)

Text:
  --text-primary:   #F5F0E8  (headings, key numbers — warm white)
  --text-secondary: #A09880  (labels, descriptions)
  --text-muted:     #6B6456  (placeholders, hints)

Accent — warm amber (primary brand color):
  --accent:         #E8A830  (primary buttons, active states,
                              highlighted numbers)
  --accent-soft:    #2A2210  (accent background tint)
  --accent-border:  #5C4418  (accent card borders)

Semantic colors:
  --positive:       #4CAF7D  (income, equity gains, positive CF)
  --positive-soft:  #0F2A1A  (positive value backgrounds)
  --negative:       #E05C4B  (expenses, negative cash flow)
  --negative-soft:  #2A100E  (negative value backgrounds)
  --neutral:        #8B9BB4  (estimated values, pending)

Borders:
  --border:         #2E2B27  (default card borders)
  --border-subtle:  #1F1D1A  (dividers within cards)

### Typography
Font: Inter (already in most Next.js projects)
  or system-ui as fallback

Hero numbers (metric cards):
  font-size: 2rem (32px)
  font-weight: 700
  color: --text-primary
  letter-spacing: -0.02em

Section headings:
  font-size: 0.75rem (12px)
  font-weight: 600
  color: --text-secondary
  letter-spacing: 0.08em
  text-transform: uppercase

Body / labels:
  font-size: 0.875rem (14px)
  font-weight: 400
  color: --text-secondary

Card titles:
  font-size: 1rem (16px)
  font-weight: 500
  color: --text-primary

### Metric cards
The most important UI element. Make numbers pop.

  Background: --bg-surface
  Border: 1px solid --border
  Border radius: 12px
  Padding: 24px

  Label (top):
    font-size: 11px
    font-weight: 600
    letter-spacing: 0.08em
    text-transform: uppercase
    color: --text-secondary

  Value (middle):
    font-size: 2rem
    font-weight: 700
    color: --text-primary
    margin: 8px 0 4px

  Subtext (bottom):
    font-size: 12px
    color: --text-secondary

  Positive value → color: --positive
  Negative value → color: --negative
  Estimated value → color: --neutral
    + small "estimated" badge next to it

  On hover: border-color → --border-subtle brightened
             background → --bg-elevated

  Active/featured card (e.g. Total Equity):
    border-color: --accent-border
    background: linear gradient from --bg-surface
    to a very subtle --accent-soft
    Value color: --accent

### Cards and panels
  Background: --bg-surface
  Border: 1px solid --border
  Border radius: 12px
  Padding: 20px 24px

  Card header:
    display: flex
    justify-content: space-between
    align-items: center
    padding-bottom: 16px
    border-bottom: 1px solid --border-subtle
    margin-bottom: 16px

  Inner dividers: 1px solid --border-subtle

### Sidebar navigation
  Background: --bg-surface
  Border-right: 1px solid --border
  Width: 220px

  App logo/name:
    font-size: 15px
    font-weight: 600
    color: --text-primary
    padding: 20px 16px
    border-bottom: 1px solid --border

  Nav items:
    padding: 8px 12px
    border-radius: 8px
    font-size: 14px
    color: --text-secondary
    display: flex
    align-items: center
    gap: 10px

  Active nav item:
    background: --accent-soft
    color: --accent
    font-weight: 500
    border: 1px solid --accent-border

  Hover:
    background: --bg-elevated
    color: --text-primary

### Buttons
  Primary button:
    background: --accent
    color: #0F0E0D
    font-weight: 600
    font-size: 14px
    padding: 10px 20px
    border-radius: 8px
    border: none
    hover: brightness(1.1)

  Secondary button:
    background: transparent
    color: --text-primary
    border: 1px solid --border
    padding: 10px 20px
    border-radius: 8px
    hover: background --bg-elevated

  Destructive button:
    background: --negative-soft
    color: --negative
    border: 1px solid --negative (at 30% opacity)

### Form inputs
  Background: --bg-input
  Border: 1px solid --border
  Border radius: 8px
  Padding: 10px 14px
  Font size: 14px
  Color: --text-primary

  Placeholder: --text-muted

  Focus:
    border-color: --accent
    outline: none
    box-shadow: 0 0 0 3px (--accent at 15% opacity)

  Label above input:
    font-size: 12px
    font-weight: 500
    color: --text-secondary
    margin-bottom: 6px

### Year tabs
  Container:
    background: --bg-elevated
    border-radius: 10px
    padding: 4px
    display: inline-flex
    gap: 2px

  Tab:
    padding: 6px 16px
    border-radius: 7px
    font-size: 13px
    font-weight: 500
    color: --text-secondary
    cursor: pointer

  Active tab:
    background: --bg-surface
    color: --text-primary
    border: 1px solid --border

  Status dot (3px circle, right of year label):
    Gray  = #3A3835
    Amber = --accent
    Green = --positive

### Transaction list rows
  Padding: 12px 16px
  Border-bottom: 1px solid --border-subtle

  Left: category icon in a small rounded square
    (12x12 icon inside 32x32 container)
    Each category has a distinct warm color:
      rental_income   → amber bg, amber icon
      mortgage_pi     → neutral blue bg
      water/sewer     → teal bg
      insurance       → purple bg
      repairs         → orange bg
      property_tax    → red bg
      other expenses  → gray bg

  Middle: category name + date/year label below
  Right: amount, colored positive/negative

  Locked/auto-generated rows:
    opacity: 0.6
    lock icon (12px) next to amount

### Monthly income grid
  12 cells in a 6x2 grid
  Cell size: equal width, ~60px tall
  Border-radius: 8px
  Gap: 6px

  Empty cell:
    background: --bg-elevated
    border: 1px solid --border-subtle
    color: --text-muted

  Filled cell:
    background: --positive-soft
    border: 1px solid (--positive at 30% opacity)
    color: --positive
    font-weight: 600

  Locked cell:
    background: --bg-base
    border: 1px dashed --border-subtle
    color: --text-muted
    opacity: 0.4
    cursor: not-allowed

  Month label: 10px, uppercase, --text-muted
  Amount: 13px, font-weight 600

### Equity breakdown rows
  Each row:
    display: flex
    justify-content: space-between
    padding: 10px 0
    border-bottom: 1px solid --border-subtle

  Label: --text-secondary, 14px
  Value: --text-primary, 14px, font-weight 500

  Total equity row:
    font-size: 16px
    font-weight: 700
    color: --accent
    border-top: 1px solid --border
    padding-top: 14px
    margin-top: 4px

### 1098 reconciliation card
  Border: 1px solid --accent-border
  Background: --accent-soft
  Border-radius: 12px
  Padding: 20px 24px

  Verified rows: --positive with checkmark icon
  Warning rows: --accent with warning icon
  Values: font-weight 600, slightly larger (15px)

### Quick add floating button
  Position: fixed bottom-right
  Width/height: 52px circle
  Background: --accent
  Color: #0F0E0D
  Font-size: 24px (the + icon)
  Box-shadow: 0 4px 24px (--accent at 30% opacity)
  hover: scale(1.05)
  active: scale(0.97)

### Onboarding wizard
  Full page centered layout
  Max-width: 480px
  Background: --bg-surface card
  Border: 1px solid --border
  Border-radius: 16px
  Padding: 40px

  Progress bar:
    Full width at top of card
    Height: 3px
    Background: --bg-elevated
    Fill: --accent
    Border-radius: 99px
    Animate fill on step change

  Step label:
    "Step X of 3"
    font-size: 12px
    color: --text-muted
    margin-bottom: 8px

  Step title:
    font-size: 20px
    font-weight: 600
    color: --text-primary
    margin-bottom: 24px

### Spacing scale
  4px, 8px, 12px, 16px, 20px, 24px, 32px, 40px, 48px
  Use these values only. No arbitrary spacing.

### Animation
  All transitions: 150ms ease
  Hover state changes: 150ms
  Page transitions: 200ms fade
  Number changes: animate with countUp effect
    (use a simple countUp on metric card values
     when the page loads or year tab changes)

### Light mode
  Even though dark mode is primary, support light mode
  via Tailwind's dark: classes.
  Light mode bg-base: #FAFAF8 (warm white)
  Light mode surfaces: #FFFFFF
  Light mode text: #1A1916
  All other tokens invert naturally.

### Implementation
  Define all tokens as CSS variables in globals.css
  under :root (light) and .dark (dark mode).
  Apply dark class to <html> by default.
  Use Tailwind's arbitrary value syntax where needed:
    e.g. bg-[var(--bg-surface)]
  Or extend tailwind.config.js with these tokens
  as custom colors for cleaner class names.