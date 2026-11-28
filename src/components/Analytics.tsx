import { useMemo, useState } from 'react'
import { Bar, BarChart, CartesianGrid, Legend, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import {
  categoryByMonth,
  categoryTotals,
  fillMonths,
  filterTransactions,
  groupTransactions,
  monthRange,
  summarize,
  weekStart,
  type Filters,
  type Group,
  type GroupKey,
} from '../lib/analytics'
import { compact, formatMonth, percent } from '../lib/format'
import type { Dataset } from '../lib/types'
import { COLORS, KIND_COLORS } from './colors'
import { Card, Empty, FilterBar } from './common'

type Metric = 'expense' | 'income' | 'net' | 'count'

const GROUPS: { id: GroupKey; label: string }[] = [
  { id: 'month', label: 'Month' },
  { id: 'week', label: 'Week' },
  { id: 'day', label: 'Day' },
  { id: 'year', label: 'Year' },
  { id: 'category', label: 'Category' },
  { id: 'account', label: 'Account' },
  { id: 'weekday', label: 'Day of week' },
]
const METRICS: { id: Metric; label: string }[] = [
  { id: 'expense', label: 'Expenses' },
  { id: 'income', label: 'Income' },
  { id: 'net', label: 'Net (income − expenses)' },
  { id: 'count', label: 'Number of transactions' },
]

interface Props {
  dataset: Dataset
  fmt: (v: number) => string
  filters: Filters
  onFiltersChange: (f: Filters) => void
  onExplore: (patch: Partial<Filters>) => void
}

function addDays(date: string, days: number): string {
  const d = new Date(Date.UTC(+date.slice(0, 4), +date.slice(5, 7) - 1, +date.slice(8, 10) + days))
  return d.toISOString().slice(0, 10)
}

export function Analytics({ dataset, fmt, filters, onFiltersChange, onExplore }: Props) {
  const [groupKey, setGroupKey] = useState<GroupKey>('month')
  const [metric, setMetric] = useState<Metric>('expense')
  const accounts = useMemo(() => dataset.accounts.map((a) => a.name), [dataset.accounts])
  const matches = useMemo(() => filterTransactions(dataset.transactions, filters), [dataset.transactions, filters])
  const summary = useMemo(() => summarize(matches), [matches])
  const groups = useMemo(() => {
    const g = groupTransactions(matches, groupKey)
    if (groupKey === 'month') return fillMonths(g)
    if (groupKey === 'category' || groupKey === 'account') {
      return [...g].sort((a, b) => (metric === 'count' ? b.count - a.count : b[metric] - a[metric]))
    }
    return g
  }, [matches, groupKey, metric])
  const value = (g: Group) => (metric === 'count' ? g.count : g[metric])
  const avg = groups.length ? groups.reduce((s, g) => s + value(g), 0) / groups.length : 0
  const fmtValue = (v: number) => (metric === 'count' ? v.toLocaleString() : fmt(v))
  const label = (key: string) => (groupKey === 'month' ? formatMonth(key) : key)
  const totalForShare = groups.reduce((s, g) => s + Math.abs(value(g)), 0)

  const trend = useMemo(() => categoryByMonth(matches, 7), [matches])

  const monthsWithData = useMemo(
    () => [...new Set(matches.filter((t) => t.kind === 'expense').map((t) => t.date.slice(0, 7)))].sort().reverse(),
    [matches],
  )
  const [cmpA, setCmpA] = useState('')
  const [cmpB, setCmpB] = useState('')
  const monthA = monthsWithData.includes(cmpA) ? cmpA : (monthsWithData[1] ?? '')
  const monthB = monthsWithData.includes(cmpB) ? cmpB : (monthsWithData[0] ?? '')
  const comparison = useMemo(() => {
    const a = new Map(categoryTotals(matches.filter((t) => t.date.startsWith(monthA))).map((c) => [c.name, c.value]))
    const b = new Map(categoryTotals(matches.filter((t) => t.date.startsWith(monthB))).map((c) => [c.name, c.value]))
    const names = [...new Set([...a.keys(), ...b.keys()])]
    return names
      .map((name) => ({ name, a: a.get(name) ?? 0, b: b.get(name) ?? 0 }))
      .map((r) => ({ ...r, diff: r.b - r.a }))
      .sort((x, y) => Math.abs(y.diff) - Math.abs(x.diff))
  }, [matches, monthA, monthB])

  const drill = (key: string) => {
    switch (groupKey) {
      case 'month':
        return onExplore(monthRange(key))
      case 'day':
        return onExplore({ from: key, to: key })
      case 'week':
        return onExplore({ from: weekStart(key), to: addDays(weekStart(key), 6) })
      case 'year':
        return onExplore({ from: `${key}-01-01`, to: `${key}-12-31` })
      case 'category':
        return onExplore({ categories: [key] })
      case 'account':
        return key === 'Unspecified' ? undefined : onExplore({ accounts: [key] })
      default:
        return onExplore({})
    }
  }

  return (
    <div className="page">
      <div className="page-toolbar">
        <h1>Analytics</h1>
      </div>
      <FilterBar filters={filters} onChange={onFiltersChange} categories={dataset.categories} accounts={accounts} />

      <Card
        title="Breakdown"
        actions={
          <>
            <label className="inline">
              Group by
              <select value={groupKey} onChange={(e) => setGroupKey(e.target.value as GroupKey)}>
                {GROUPS.map((g) => <option key={g.id} value={g.id}>{g.label}</option>)}
              </select>
            </label>
            <label className="inline">
              Show
              <select value={metric} onChange={(e) => setMetric(e.target.value as Metric)}>
                {METRICS.map((m) => <option key={m.id} value={m.id}>{m.label}</option>)}
              </select>
            </label>
          </>
        }
      >
        {groups.length === 0 ? (
          <Empty>No transactions match these filters.</Empty>
        ) : (
          <>
            <p className="muted small">
              {summary.count.toLocaleString()} transactions · average {fmtValue(avg)} per {GROUPS.find((g) => g.id === groupKey)!.label.toLowerCase()} · click a bar or row to see the transactions
            </p>
            <ResponsiveContainer width="100%" height={320}>
              <BarChart data={groups.slice(0, 200).map((g) => ({ key: g.key, value: value(g) }))} onClick={(s) => typeof s?.activeLabel === 'string' && drill(s.activeLabel)}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} />
                <XAxis dataKey="key" tickFormatter={label} minTickGap={16} />
                <YAxis tickFormatter={(v) => (metric === 'count' ? String(v) : compact(Number(v)))} width={60} />
                <Tooltip formatter={(v) => fmtValue(Number(v))} labelFormatter={(l) => label(String(l))} />
                <ReferenceLine y={avg} stroke="#94a3b8" strokeDasharray="4 4" label={{ value: 'avg', position: 'right', fill: '#94a3b8' }} />
                <Bar dataKey="value" name={METRICS.find((m) => m.id === metric)!.label} cursor="pointer"
                  fill={metric === 'income' ? KIND_COLORS.income : metric === 'expense' ? KIND_COLORS.expense : '#6366f1'} radius={[3, 3, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
            <div className="table-scroll short">
              <table className="table compact">
                <thead>
                  <tr>
                    <th>{GROUPS.find((g) => g.id === groupKey)!.label}</th>
                    <th className="num">Income</th>
                    <th className="num">Expenses</th>
                    <th className="num">Net</th>
                    <th className="num">Count</th>
                    <th className="num">Share</th>
                  </tr>
                </thead>
                <tbody>
                  {groups.map((g) => (
                    <tr key={g.key} className="clickable" onClick={() => drill(g.key)}>
                      <td>{label(g.key)}</td>
                      <td className="num income">{fmt(g.income)}</td>
                      <td className="num expense">{fmt(g.expense)}</td>
                      <td className={`num ${g.net < 0 ? 'expense' : ''}`}>{fmt(g.net)}</td>
                      <td className="num">{g.count}</td>
                      <td className="num muted">{percent(totalForShare ? Math.abs(value(g)) / totalForShare : null)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </Card>

      <div className="grid two">
        <Card title="Spending trend by category" className="span-2">
          {trend.rows.length === 0 ? (
            <Empty>No expenses match these filters.</Empty>
          ) : (
            <ResponsiveContainer width="100%" height={320}>
              <BarChart data={trend.rows}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} />
                <XAxis dataKey="key" tickFormatter={formatMonth} minTickGap={16} />
                <YAxis tickFormatter={compact} width={60} />
                <Tooltip formatter={(v) => fmt(Number(v))} labelFormatter={(l) => formatMonth(String(l))} />
                <Legend />
                {trend.categories.map((c, i) => (
                  <Bar key={c} dataKey={c} stackId="a" fill={c === 'Other' ? '#94a3b8' : COLORS[i % COLORS.length]} />
                ))}
              </BarChart>
            </ResponsiveContainer>
          )}
        </Card>

        <Card
          title="Compare months"
          className="span-2"
          actions={
            monthsWithData.length > 0 && (
              <>
                <select aria-label="First month" value={monthA} onChange={(e) => setCmpA(e.target.value)}>
                  {monthsWithData.map((m) => <option key={m} value={m}>{formatMonth(m)}</option>)}
                </select>
                <span className="muted">vs</span>
                <select aria-label="Second month" value={monthB} onChange={(e) => setCmpB(e.target.value)}>
                  {monthsWithData.map((m) => <option key={m} value={m}>{formatMonth(m)}</option>)}
                </select>
              </>
            )
          }
        >
          {comparison.length === 0 ? (
            <Empty>Not enough expense data to compare.</Empty>
          ) : (
            <div className="table-scroll short">
              <table className="table compact">
                <thead>
                  <tr>
                    <th>Category</th>
                    <th className="num">{formatMonth(monthA)}</th>
                    <th className="num">{formatMonth(monthB)}</th>
                    <th className="num">Change</th>
                    <th className="num">%</th>
                  </tr>
                </thead>
                <tbody>
                  {comparison.map((r) => (
                    <tr key={r.name}>
                      <td>{r.name}</td>
                      <td className="num">{fmt(r.a)}</td>
                      <td className="num">{fmt(r.b)}</td>
                      <td className={`num ${r.diff > 0 ? 'expense' : r.diff < 0 ? 'income' : ''}`}>
                        {r.diff > 0 ? '+' : ''}
                        {fmt(r.diff)}
                      </td>
                      <td className="num muted">{r.a ? `${r.diff > 0 ? '+' : ''}${percent(r.diff / r.a)}` : 'new'}</td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr>
                    <th>Total</th>
                    <th className="num">{fmt(comparison.reduce((s, r) => s + r.a, 0))}</th>
                    <th className="num">{fmt(comparison.reduce((s, r) => s + r.b, 0))}</th>
                    <th className="num">{fmt(comparison.reduce((s, r) => s + r.diff, 0))}</th>
                    <th />
                  </tr>
                </tfoot>
              </table>
            </div>
          )}
        </Card>
      </div>
    </div>
  )
}
