import { describe, expect, it } from 'vitest'
import {
  accountBalances,
  categoryByMonth,
  categoryTotals,
  defaultFilters,
  fillMonths,
  filterTransactions,
  groupTransactions,
  presetRange,
  summarize,
  toCsv,
  topTransactions,
  weekStart,
} from '../analytics'
import type { Dataset, Transaction } from '../types'

const t = (over: Partial<Transaction>): Transaction => ({
  id: Math.random().toString(),
  date: '2026-03-01',
  amount: 10,
  kind: 'expense',
  category: 'Food',
  memo: '',
  account: 'Cash',
  toAccount: null,
  ...over,
})

const txns: Transaction[] = [
  t({ date: '2026-01-05', amount: 100, category: 'Food', memo: 'Pizza night' }),
  t({ date: '2026-01-20', amount: 3000, kind: 'income', category: 'Salary', account: 'Bank' }),
  t({ date: '2026-03-02', amount: 50, category: 'Transport', memo: 'Uber' }),
  t({ date: '2026-03-03', amount: 200, kind: 'transfer', category: 'Transfer', account: 'Bank', toAccount: 'Cash' }),
  t({ date: '2026-03-09', amount: 400, category: 'Rent', account: 'Bank' }),
]

describe('filterTransactions', () => {
  it('filters by search, kind, category, account, date and amount', () => {
    const f = defaultFilters()
    expect(filterTransactions(txns, f)).toHaveLength(4)
    expect(filterTransactions(txns, { ...f, search: 'uber' }).map((x) => x.memo)).toEqual(['Uber'])
    expect(filterTransactions(txns, { ...f, kinds: ['transfer'] })).toHaveLength(1)
    expect(filterTransactions(txns, { ...f, kinds: [] })).toHaveLength(5)
    expect(filterTransactions(txns, { ...f, categories: ['Rent', 'Food'] })).toHaveLength(2)
    expect(filterTransactions(txns, { ...f, accounts: ['Bank'] })).toHaveLength(2)
    expect(filterTransactions(txns, { ...f, kinds: [], accounts: ['Cash'] })).toHaveLength(3)
    expect(filterTransactions(txns, { ...f, from: '2026-03-01', to: '2026-03-05' })).toHaveLength(1)
    expect(filterTransactions(txns, { ...f, minAmount: '100', maxAmount: '500' })).toHaveLength(2)
  })
})

describe('summaries and grouping', () => {
  it('summarizes income, expense, savings rate and daily spend', () => {
    const s = summarize(txns)
    expect(s.income).toBe(3000)
    expect(s.expense).toBe(550)
    expect(s.transfer).toBe(200)
    expect(s.net).toBe(2450)
    expect(s.savingsRate).toBeCloseTo(2450 / 3000)
    expect(s.dateMin).toBe('2026-01-05')
    expect(s.dateMax).toBe('2026-03-09')
    expect(s.dailyExpense).toBeCloseTo(550 / 64)
    expect(summarize([]).savingsRate).toBeNull()
  })

  it('groups by month, weekday and category', () => {
    const months = groupTransactions(txns, 'month')
    expect(months.map((g) => g.key)).toEqual(['2026-01', '2026-03'])
    expect(fillMonths(months).map((g) => g.key)).toEqual(['2026-01', '2026-02', '2026-03'])
    expect(months[0]).toMatchObject({ income: 3000, incomeCount: 1, expense: 100, net: 2900, count: 2 })
    expect(months[1].incomeCount).toBe(0)
    expect(fillMonths(months)[1].incomeCount).toBe(0)
    expect(groupTransactions(txns, 'weekday').map((g) => g.key)).toEqual(['Mon', 'Tue'])
    expect(groupTransactions(txns, 'category')[0].key).toBe('Salary')
    expect(weekStart('2026-03-08')).toBe('2026-03-02')
    expect(categoryTotals(txns).map((c) => c.name)).toEqual(['Rent', 'Food', 'Transport'])
    expect(topTransactions(txns, 1)[0].amount).toBe(400)
  })

  it('builds a month x category matrix with an "Other" bucket', () => {
    const { categories, rows } = categoryByMonth(txns, 2)
    expect(categories).toEqual(['Rent', 'Food', 'Other'])
    expect(rows).toEqual([
      { key: '2026-01', Rent: 0, Food: 100, Other: 0 },
      { key: '2026-02', Rent: 0, Food: 0, Other: 0 },
      { key: '2026-03', Rent: 400, Food: 0, Other: 50 },
    ])
  })
})

describe('accountBalances', () => {
  it('uses only explicit backup balances and never infers balances from transactions', () => {
    const ds: Dataset = {
      transactions: txns,
      accounts: [
        { name: 'Bank', balance: null },
        { name: 'Cash', balance: 5 },
      ],
      categories: [],
      currencies: [],
    }
    expect(accountBalances(ds)).toEqual([
      { name: 'Bank', balance: null },
      { name: 'Cash', balance: 5 },
    ])
  })

  it('finds account names from transactions when the backup has no account table', () => {
    expect(accountBalances({ transactions: txns, accounts: [], categories: [], currencies: [] })).toEqual([
      { name: 'Bank', balance: null },
      { name: 'Cash', balance: null },
    ])
  })
})

describe('presetRange', () => {
  it('computes calendar ranges', () => {
    const today = new Date(2026, 2, 15)
    expect(presetRange('thisMonth', today)).toEqual({ from: '2026-03-01', to: '2026-03-31' })
    expect(presetRange('lastMonth', today)).toEqual({ from: '2026-02-01', to: '2026-02-28' })
    expect(presetRange('last3', today)).toEqual({ from: '2026-01-01', to: '2026-03-31' })
    expect(presetRange('ytd', today)).toEqual({ from: '2026-01-01', to: '2026-03-15' })
    expect(presetRange('lastYear', today)).toEqual({ from: '2025-01-01', to: '2025-12-31' })
  })
})

describe('toCsv', () => {
  it('escapes values and neutralises formulas', () => {
    const csv = toCsv([t({ memo: 'a, "b"' }), t({ memo: '=HYPERLINK("x")' })])
    const lines = csv.split('\n')
    expect(lines[0]).toBe('date,kind,amount,category,account,to_account,memo')
    expect(lines[1]).toBe('2026-03-01,expense,10,Food,Cash,,"a, ""b"""')
    expect(lines[2]).toBe(`2026-03-01,expense,10,Food,Cash,,"'=HYPERLINK(""x"")"`)
  })
})
