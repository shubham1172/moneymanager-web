import { useMemo, useState } from 'react'
import { filterTransactions, summarize, toCsv, type Filters } from '../lib/analytics'
import { transactionCount } from '../lib/format'
import type { Dataset, Transaction } from '../lib/types'
import { Empty, FilterBar, IncomeComparisonNotice, KindBadge, Stat, type IncomeComparisonProps } from './common'

type SortKey = 'date' | 'amount' | 'category' | 'account' | 'memo'
const PAGE_SIZES = [25, 50, 100, 250]

interface Props extends IncomeComparisonProps {
  dataset: Dataset
  fmt: (v: number) => string
  filters: Filters
  onFiltersChange: (f: Filters) => void
  onReset: () => void
}

function compare(a: Transaction, b: Transaction, key: SortKey): number {
  switch (key) {
    case 'amount':
      return a.amount - b.amount
    case 'date':
      return a.date.localeCompare(b.date)
    case 'account':
      return (a.account ?? '').localeCompare(b.account ?? '')
    default:
      return a[key].localeCompare(b[key])
  }
}

export function Transactions({ dataset, fmt, filters, onFiltersChange, onReset, showIncomeComparisons, savingIncomeComparisons, onIncomeComparisonsChange }: Props) {
  const [sort, setSort] = useState<{ key: SortKey; dir: 1 | -1 }>({ key: 'date', dir: -1 })
  const [pageSize, setPageSize] = useState(50)
  const [page, setPage] = useState(0)
  const accounts = useMemo(() => dataset.accounts.map((a) => a.name), [dataset.accounts])
  const matches = useMemo(() => filterTransactions(dataset.transactions, filters), [dataset.transactions, filters])
  const sorted = useMemo(
    () => [...matches].sort((a, b) => compare(a, b, sort.key) * sort.dir || compare(a, b, 'date') * -1),
    [matches, sort],
  )
  const summary = useMemo(() => summarize(matches), [matches])
  const pages = Math.max(1, Math.ceil(sorted.length / pageSize))
  const current = Math.min(page, pages - 1)
  const rows = sorted.slice(current * pageSize, (current + 1) * pageSize)

  const update = (f: Filters) => {
    setPage(0)
    onFiltersChange(f)
  }
  const sortBy = (key: SortKey) =>
    setSort((s) => (s.key === key ? { key, dir: s.dir === 1 ? -1 : 1 } : { key, dir: key === 'date' || key === 'amount' ? -1 : 1 }))
  const header = (key: SortKey, label: string, className = '') => (
    <th className={className} aria-sort={sort.key === key ? (sort.dir === 1 ? 'ascending' : 'descending') : 'none'}>
      <button type="button" className="sort" onClick={() => sortBy(key)}>
        {label} {sort.key === key ? (sort.dir === 1 ? '▲' : '▼') : ''}
      </button>
    </th>
  )
  const exportCsv = () => {
    const blob = new Blob([toCsv(sorted)], { type: 'text/csv;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `transactions-${new Date().toISOString().slice(0, 10)}.csv`
    a.click()
    URL.revokeObjectURL(url)
  }

  return (
    <div className="page">
      <div className="page-toolbar">
        <h1>Transactions</h1>
        <div className="toolbar-actions">
          <button type="button" className="secondary" onClick={() => { setPage(0); onReset() }}>
            Reset filters
          </button>
          <button type="button" className="secondary" onClick={exportCsv} disabled={sorted.length === 0}>
            Export CSV
          </button>
        </div>
      </div>
      <IncomeComparisonNotice
        showIncomeComparisons={showIncomeComparisons}
        savingIncomeComparisons={savingIncomeComparisons}
        onIncomeComparisonsChange={onIncomeComparisonsChange}
      />
      <FilterBar filters={filters} onChange={update} categories={dataset.categories} accounts={accounts} />

      <div className="stats">
        <Stat label="Matching" value={summary.count.toLocaleString()} hint={summary.dateMin ? `${summary.dateMin} → ${summary.dateMax}` : undefined} />
        <Stat label="Expenses" value={fmt(summary.expense)} tone="bad" hint={`${summary.expenseCount} · avg ${fmt(summary.avgExpense)}`} />
        <Stat label="Recorded income" value={summary.incomeCount ? fmt(summary.income) : '—'} tone="good" hint={summary.incomeCount ? transactionCount(summary.incomeCount) : 'No income recorded'} />
        {showIncomeComparisons && <Stat label="Recorded net" value={summary.incomeCount ? fmt(summary.net) : '—'} hint={summary.incomeCount ? 'Based on matching transactions' : 'No income recorded in matching transactions'} />}
        {summary.transfer !== 0 && <Stat label="Transfers" value={fmt(summary.transfer)} hint="Excluded from income and expenses" />}
      </div>

      <section className="card">
        {sorted.length === 0 ? (
          <Empty>No transactions match these filters.</Empty>
        ) : (
          <>
            <div className="table-scroll">
              <table className="table">
                <thead>
                  <tr>
                    {header('date', 'Date')}
                    <th>Type</th>
                    {header('category', 'Category')}
                    {header('account', 'Account')}
                    {header('memo', 'Memo')}
                    {header('amount', 'Amount', 'num')}
                  </tr>
                </thead>
                <tbody>
                  {rows.map((t) => (
                    <tr key={t.id}>
                      <td className="nowrap">{t.date}</td>
                      <td><KindBadge kind={t.kind} /></td>
                      <td>
                        <button type="button" className="link" onClick={() => update({ ...filters, categories: [t.category] })}>
                          {t.category}
                        </button>
                      </td>
                      <td className="nowrap">
                        {t.account ?? <span className="muted">—</span>}
                        {t.toAccount && <span className="muted"> → {t.toAccount}</span>}
                      </td>
                      <td className="memo">{t.memo}</td>
                      <td className={`num nowrap ${t.kind}`}>
                        {t.kind === 'expense' ? '−' : t.kind === 'income' ? '+' : ''}
                        {fmt(t.amount)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="pager">
              <span className="muted">
                {(current * pageSize + 1).toLocaleString()}–{Math.min((current + 1) * pageSize, sorted.length).toLocaleString()} of{' '}
                {sorted.length.toLocaleString()}
              </span>
              <label className="inline">
                Rows
                <select value={pageSize} onChange={(e) => { setPageSize(Number(e.target.value)); setPage(0) }}>
                  {PAGE_SIZES.map((n) => <option key={n}>{n}</option>)}
                </select>
              </label>
              <button type="button" className="secondary" disabled={current === 0} onClick={() => setPage(0)}>«</button>
              <button type="button" className="secondary" disabled={current === 0} onClick={() => setPage(current - 1)}>‹ Prev</button>
              <span>Page {current + 1} / {pages}</span>
              <button type="button" className="secondary" disabled={current >= pages - 1} onClick={() => setPage(current + 1)}>Next ›</button>
              <button type="button" className="secondary" disabled={current >= pages - 1} onClick={() => setPage(pages - 1)}>»</button>
            </div>
          </>
        )}
      </section>
    </div>
  )
}
