import { describe, it, expect } from 'vitest'
import { generateAmortizationSchedule, getYearEndBalance } from './amortization'
import { depreciableAssets, accumulatedDepreciation } from './depreciation'
import { saleTax } from './sale-tax'
import { keepPeriod, compareKeepVsSell } from './keep-vs-sell'
import { SAMPLE } from './sample-property'
import type { Mortgage, Property } from './types'

// The home page's sample figures must match what the app's own math gives.
describe('home page sample property', () => {
  const property = {
    purchase_price: SAMPLE.purchasePrice, closing_costs: SAMPLE.closingCosts,
    purchase_date: SAMPLE.purchaseDate, building_pct: SAMPLE.buildingPct,
  } as Property
  const mortgage = {
    id: '', property_id: '', original_balance: SAMPLE.loan.amount, interest_rate: SAMPLE.loan.ratePct / 100,
    term_months: SAMPLE.loan.termMonths, origination_date: SAMPLE.purchaseDate, start_date: SAMPLE.loan.firstPayment,
    actual_balance: null, actual_balance_date: null,
  } as Mortgage
  const schedule = generateAmortizationSchedule(mortgage)
  const assets = depreciableAssets(property, [])
  const basis = SAMPLE.purchasePrice + SAMPLE.closingCosts

  function sell(year: number, value: number) {
    const balance = schedule.find((e) => e.year === year && e.month === 12)!.balance
    const costs = value * 0.0511 + 3000
    const depreciation = accumulatedDepreciation(assets, year, 12)
    const tax = saleTax({
      year, status: 'MFJ', taxableIncome: 140_000, gain: value - costs - (basis - depreciation),
      depreciation, suspendedLosses: 0, stateRatePct: 5,
    }).totalTax
    return { costs, balance, tax, cash: value - costs - balance - tax }
  }

  it('sell today', () => {
    const s = sell(SAMPLE.asOfYear, SAMPLE.valueToday)
    expect(Math.round(s.costs)).toBe(SAMPLE.sellToday.sellingCosts)
    expect(Math.round(s.balance)).toBe(SAMPLE.sellToday.loanPayoff)
    expect(Math.round(s.tax)).toBe(SAMPLE.sellToday.taxes)
    expect(Math.round(s.cash)).toBe(SAMPLE.sellToday.cash)
  })

  it('keep vs sell', () => {
    const now = sell(SAMPLE.asOfYear, SAMPLE.valueToday)
    const y = SAMPLE.keepVsSell.year
    const later = sell(y, SAMPLE.valueToday * Math.pow(1.03, y - SAMPLE.asOfYear))
    const period = keepPeriod(schedule, SAMPLE.asOfYear, 12, y, {
      monthlyRent: 2650, monthlyCosts: 650, rentGrowthPct: 3, costGrowthPct: 3, investReturnPct: 7,
    })
    const c = compareKeepVsSell(now.cash, later.cash, period, 7)
    expect(Math.round(c.keepValue)).toBe(SAMPLE.keepVsSell.keepTotal)
    expect(Math.round(c.sellNowValue)).toBe(SAMPLE.keepVsSell.sellNowInvested)
    expect(Math.round(c.advantage)).toBe(SAMPLE.keepVsSell.advantage)
  })

  it('loan balance by year', () => {
    for (const { year, balance } of SAMPLE.balanceByYear) {
      expect(Math.round(getYearEndBalance(mortgage, year))).toBe(balance)
    }
  })
})
