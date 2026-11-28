import type { Account, Dataset, Kind, Transaction } from './types'

export interface Filters {
  search: string
  kinds: Kind[]
  categories: string[]
  accounts: string[]
  from: string
  to: string
  minAmount: string
  maxAmount: string
}

export const defaultFilters = (): Filters => ({
  search: '',
  kinds: ['expense', 'income'],
  categories: [],
  accounts: [],
  from: '',
  to: '',
  minAmount: '',
  maxAmount: '',
})

export function filterTransactions(txns: Transaction[], f: Filters): Transaction[] {
  const search = f.search.trim().toLowerCase()
  const kinds = new Set(f.kinds)
  const cats = new Set(f.categories)
  const accts = new Set(f.accounts)
  const min = f.minAmount === '' ? null : Number(f.minAmount)
  const max = f.maxAmount === '' ? null : Number(f.maxAmount)
  return txns.filter((t) => {
    if (kinds.size && !kinds.has(t.kind)) return false
    if (f.from && t.date < f.from) return false
    if (f.to && t.date > f.to) return false
    if (cats.size && !cats.has(t.category)) return false
    if (accts.size && !accts.has(t.account ?? '') && !accts.has(t.toAccount ?? '')) return false
    if (min !== null && Number.isFinite(min) && t.amount < min) return false
    if (max !== null && Number.isFinite(max) && t.amount > max) return false
    if (search) {
      const hay = `${t.memo} ${t.category} ${t.account ?? ''} ${t.toAccount ?? ''}`.toLowerCase()
      if (!hay.includes(search)) return false
    }
    return true
  })
}

export interface Summary {
  income: number
  expense: number
  transfer: number
  net: number
  count: number
  expenseCount: number
  incomeCount: number
  dateMin: string | null
  dateMax: string | null
  /** Share of income kept (net / income); null when there is no income. */
  savingsRate: number | null
  avgExpense: number
  /** Average expense per calendar day across the covered period. */
  dailyExpense: number
}

export function daysBetween(from: string, to: string): number {
  const a = Date.UTC(+from.slice(0, 4), +from.slice(5, 7) - 1, +from.slice(8, 10))
  const b = Date.UTC(+to.slice(0, 4), +to.slice(5, 7) - 1, +to.slice(8, 10))
  return Math.round((b - a) / 86_400_000) + 1
}

export function summarize(txns: Transaction[]): Summary {
  let income = 0
  let expense = 0
  let transfer = 0
  let incomeCount = 0
  let expenseCount = 0
  let dateMin: string | null = null
  let dateMax: string | null = null
  for (const t of txns) {
    if (t.kind === 'income') {
      income += t.amount
      incomeCount++
    } else if (t.kind === 'expense') {
      expense += t.amount
      expenseCount++
    } else transfer += t.amount
    if (!dateMin || t.date < dateMin) dateMin = t.date
    if (!dateMax || t.date > dateMax) dateMax = t.date
  }
  const days = dateMin && dateMax ? daysBetween(dateMin, dateMax) : 0
  return {
    income,
    expense,
    transfer,
    net: income - expense,
    count: txns.length,
    incomeCount,
    expenseCount,
    dateMin,
    dateMax,
    savingsRate: income > 0 ? (income - expense) / income : null,
    avgExpense: expenseCount ? expense / expenseCount : 0,
    dailyExpense: days ? expense / days : 0,
  }
}

export type GroupKey = 'day' | 'week' | 'month' | 'year' | 'category' | 'account' | 'weekday'

export const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']

/** ISO week start (Monday) for a YYYY-MM-DD date. */
export function weekStart(date: string): string {
  const d = new Date(Date.UTC(+date.slice(0, 4), +date.slice(5, 7) - 1, +date.slice(8, 10)))
  const offset = (d.getUTCDay() + 6) % 7
  d.setUTCDate(d.getUTCDate() - offset)
  return d.toISOString().slice(0, 10)
}

export function weekdayIndex(date: string): number {
  const d = new Date(Date.UTC(+date.slice(0, 4), +date.slice(5, 7) - 1, +date.slice(8, 10)))
  return (d.getUTCDay() + 6) % 7
}

export function groupKeyOf(t: Transaction, key: GroupKey): string {
  switch (key) {
    case 'day':
      return t.date
    case 'week':
      return weekStart(t.date)
    case 'month':
      return t.date.slice(0, 7)
    case 'year':
      return t.date.slice(0, 4)
    case 'category':
      return t.category
    case 'account':
      return t.account ?? 'Unspecified'
    case 'weekday':
      return WEEKDAYS[weekdayIndex(t.date)]
  }
}

export interface Group {
  key: string
  income: number
  expense: number
  transfer: number
  net: number
  count: number
}

const isTimeKey = (key: GroupKey): boolean => ['day', 'week', 'month', 'year'].includes(key)

/** Aggregate transactions; time keys are sorted chronologically, weekdays Mon→Sun, others by expense desc. */
export function groupTransactions(txns: Transaction[], key: GroupKey): Group[] {
  const groups = new Map<string, Group>()
  for (const t of txns) {
    const k = groupKeyOf(t, key)
    let g = groups.get(k)
    if (!g) {
      g = { key: k, income: 0, expense: 0, transfer: 0, net: 0, count: 0 }
      groups.set(k, g)
    }
    g[t.kind] += t.amount
    g.count++
  }
  const out = [...groups.values()].map((g) => ({ ...g, net: g.income - g.expense }))
  if (isTimeKey(key)) return out.sort((a, b) => a.key.localeCompare(b.key))
  if (key === 'weekday') return out.sort((a, b) => WEEKDAYS.indexOf(a.key) - WEEKDAYS.indexOf(b.key))
  return out.sort((a, b) => b.expense + b.income - (a.expense + a.income))
}

/** Fill gaps so that every month between the first and last group is present. */
export function fillMonths(groups: Group[]): Group[] {
  if (groups.length === 0) return groups
  const byKey = new Map(groups.map((g) => [g.key, g]))
  const out: Group[] = []
  let [y, m] = groups[0].key.split('-').map(Number)
  const last = groups[groups.length - 1].key
  for (;;) {
    const key = `${y}-${String(m).padStart(2, '0')}`
    out.push(byKey.get(key) ?? { key, income: 0, expense: 0, transfer: 0, net: 0, count: 0 })
    if (key >= last) break
    m++
    if (m > 12) {
      m = 1
      y++
    }
  }
  return out
}

/** Totals per category, for a single kind, sorted descending. */
export function categoryTotals(txns: Transaction[], kind: Kind = 'expense'): { name: string; value: number; count: number }[] {
  const totals = new Map<string, { value: number; count: number }>()
  for (const t of txns) {
    if (t.kind !== kind) continue
    const cur = totals.get(t.category) ?? { value: 0, count: 0 }
    cur.value += t.amount
    cur.count++
    totals.set(t.category, cur)
  }
  return [...totals.entries()].map(([name, v]) => ({ name, ...v })).sort((a, b) => b.value - a.value)
}

/**
 * Month × category expense matrix for the `limit` biggest categories (the rest roll into "Other").
 * Returns rows shaped for stacked charts: `{ key: 'YYYY-MM', [category]: amount }`.
 */
export function categoryByMonth(
  txns: Transaction[],
  limit = 6,
  kind: Kind = 'expense',
): { categories: string[]; rows: Record<string, string | number>[] } {
  const top = categoryTotals(txns, kind).slice(0, limit).map((c) => c.name)
  const topSet = new Set(top)
  const hasOther = categoryTotals(txns, kind).length > limit
  const categories = hasOther ? [...top, 'Other'] : top
  const months = fillMonths(groupTransactions(txns.filter((t) => t.kind === kind), 'month'))
  const rows = new Map<string, Record<string, string | number>>(
    months.map((g) => [g.key, Object.fromEntries([['key', g.key], ...categories.map((c) => [c, 0])])]),
  )
  for (const t of txns) {
    if (t.kind !== kind) continue
    const row = rows.get(t.date.slice(0, 7))
    if (!row) continue
    const cat = topSet.has(t.category) ? t.category : 'Other'
    row[cat] = (row[cat] as number) + t.amount
  }
  return { categories, rows: [...rows.values()] }
}

export const topTransactions = (txns: Transaction[], n = 10, kind: Kind = 'expense'): Transaction[] =>
  txns
    .filter((t) => t.kind === kind)
    .sort((a, b) => b.amount - a.amount)
    .slice(0, n)

/**
 * Account balances: explicit backup balances when available, otherwise derived from transactions
 * (income adds, expense subtracts, transfers move money to the destination account).
 */
export function accountBalances(dataset: Dataset): { name: string; balance: number; derived: boolean }[] {
  const derived = new Map<string, number>()
  const add = (name: string | null, delta: number) => {
    if (name !== null) derived.set(name, (derived.get(name) ?? 0) + delta)
  }
  for (const t of dataset.transactions) {
    if (t.kind === 'income') add(t.account, t.amount)
    else if (t.kind === 'expense') add(t.account, -t.amount)
    else if (t.toAccount !== null) {
      add(t.account, -t.amount)
      add(t.toAccount, t.amount)
    }
  }
  const accounts: Account[] = dataset.accounts.length
    ? dataset.accounts
    : [...derived.keys()].map((name) => ({ name, balance: null }))
  return accounts.map((a) => ({
    name: a.name,
    balance: a.balance ?? derived.get(a.name) ?? 0,
    derived: a.balance === null,
  }))
}

const pad = (n: number) => String(n).padStart(2, '0')
const iso = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`

export type PresetId = 'all' | 'thisMonth' | 'lastMonth' | 'last3' | 'last6' | 'last12' | 'ytd' | 'lastYear'

export const PRESETS: { id: PresetId; label: string }[] = [
  { id: 'all', label: 'All time' },
  { id: 'thisMonth', label: 'This month' },
  { id: 'lastMonth', label: 'Last month' },
  { id: 'last3', label: 'Last 3 months' },
  { id: 'last6', label: 'Last 6 months' },
  { id: 'last12', label: 'Last 12 months' },
  { id: 'ytd', label: 'Year to date' },
  { id: 'lastYear', label: 'Last year' },
]

/** Resolve a preset into an inclusive [from, to] date range relative to `today`. */
export function presetRange(id: PresetId, today = new Date()): { from: string; to: string } {
  const y = today.getFullYear()
  const m = today.getMonth()
  switch (id) {
    case 'all':
      return { from: '', to: '' }
    case 'thisMonth':
      return { from: iso(new Date(y, m, 1)), to: iso(new Date(y, m + 1, 0)) }
    case 'lastMonth':
      return { from: iso(new Date(y, m - 1, 1)), to: iso(new Date(y, m, 0)) }
    case 'last3':
      return { from: iso(new Date(y, m - 2, 1)), to: iso(new Date(y, m + 1, 0)) }
    case 'last6':
      return { from: iso(new Date(y, m - 5, 1)), to: iso(new Date(y, m + 1, 0)) }
    case 'last12':
      return { from: iso(new Date(y, m - 11, 1)), to: iso(new Date(y, m + 1, 0)) }
    case 'ytd':
      return { from: iso(new Date(y, 0, 1)), to: iso(today) }
    case 'lastYear':
      return { from: iso(new Date(y - 1, 0, 1)), to: iso(new Date(y - 1, 11, 31)) }
  }
}

const csvCell = (value: string | number | null): string => {
  let text = value === null ? '' : String(value)
  // Neutralise spreadsheet formula injection.
  if (/^[=+\-@\t\r]/.test(text) && typeof value === 'string') text = `'${text}`
  return /[",\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text
}

export function toCsv(txns: Transaction[]): string {
  const header = ['date', 'kind', 'amount', 'category', 'account', 'to_account', 'memo']
  const lines = txns.map((t) =>
    [t.date, t.kind, t.amount, t.category, t.account, t.toAccount, t.memo].map(csvCell).join(','),
  )
  return [header.join(','), ...lines].join('\n')
}

/** Inclusive date range covering a YYYY-MM month key. */
export function monthRange(key: string): { from: string; to: string } {
  const [y, m] = key.split('-').map(Number)
  return { from: `${key}-01`, to: iso(new Date(y, m, 0)) }
}
