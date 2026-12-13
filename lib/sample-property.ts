// A made-up rental used for the pictures on the public home page. It is not
// anyone's real property. sample-property.test.ts recomputes these figures with
// the app's own loan, depreciation, sale-tax and keep-vs-sell math, so the home
// page never shows numbers the app itself wouldn't produce.

export const SAMPLE = {
  name: 'Sample rental',
  purchasePrice: 360_000,
  closingCosts: 6_000,
  purchaseDate: '2020-06-15',
  buildingPct: 80,
  loan: { amount: 288_000, ratePct: 3.5, termMonths: 360, firstPayment: '2020-08-01' },
  valueToday: 455_000,
  asOfYear: 2026,

  // Selling: 5% agents + 0.11% transfer tax + $3,000 title and escrow.
  // Taxes: married filing jointly, $140,000 other taxable income, 5% state rate.
  sellToday: {
    sellingCosts: 26_251,
    loanPayoff: 248_934,
    taxes: 33_430,
    cash: 146_385,
  },

  // Keep 5 more years (value +3%/yr, rent $2,650 and costs $650 a month, both +3%/yr)
  // and sell at the end of 2031, versus selling now and investing the cash at 7%.
  keepVsSell: {
    year: 2031,
    keepTotal: 272_138,
    sellNowInvested: 205_313,
    advantage: 66_825,
  },

  // Loan balance at the end of each year.
  balanceByYear: [
    { year: 2020, balance: 285_720 },
    { year: 2021, balance: 280_112 },
    { year: 2022, balance: 274_305 },
    { year: 2023, balance: 268_291 },
    { year: 2024, balance: 262_062 },
    { year: 2025, balance: 255_613 },
    { year: 2026, balance: 248_934 },
  ],
} as const

export const SAMPLE_EQUITY = SAMPLE.valueToday - SAMPLE.sellToday.loanPayoff
export const SAMPLE_PRINCIPAL_PAID = SAMPLE.loan.amount - SAMPLE.sellToday.loanPayoff
