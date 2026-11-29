import { useMemo, useState } from 'react'
import { Bar, BarChart, CartesianGrid, Cell, Legend, Line, ComposedChart, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { accountBalances, categoryTotals, fillMonths, groupTransactions, monthRange, summarize, topTransactions, type Filters } from '../lib/analytics'
import { compact, formatMonth, percent, transactionCount } from '../lib/format'
import type { Dataset } from '../lib/types'
import { COLORS, KIND_COLORS } from './colors'
import { Card, Empty, IncomeComparisonNotice, PresetSelect, Stat, type IncomeComparisonProps } from './common'

interface Props extends IncomeComparisonProps {
  dataset: Dataset
  fmt: (v: number) => string
  onExplore: (patch: Partial<Filters>) => void
}

export function Dashboard({ dataset, fmt, onExplore, showIncomeComparisons, savingIncomeComparisons, onIncomeComparisonsChange }: Props) {
  const [range, setRange] = useState({ from: '', to: '' })
  const txns = useMemo(
    () => dataset.transactions.filter((t) => (!range.from || t.date >= range.from) && (!range.to || t.date <= range.to)),
    [dataset.transactions, range],
  )
  const summary = useMemo(() => summarize(txns), [txns])
  const months = useMemo(() => fillMonths(groupTransactions(txns.filter((t) => t.kind !== 'transfer'), 'month')).slice(-24), [txns])
  const cats = useMemo(() => categoryTotals(txns), [txns])
  const incomeCats = useMemo(() => categoryTotals(txns, 'income'), [txns])
  const top = useMemo(() => topTransactions(txns, 8), [txns])
  const balances = useMemo(() => accountBalances(dataset), [dataset])
  const accountExpenses = useMemo(
    () => new Map<string, number>(
      groupTransactions(dataset.transactions.filter((t) => t.kind === 'expense' && t.account !== null), 'account')
        .map((g) => [g.key, g.expense]),
    ),
    [dataset.transactions],
  )
  const monthCount = months.filter((m) => m.count > 0).length || 1
  const pieData = cats.slice(0, 8).concat(
    cats.length > 8 ? [{ name: 'Other', value: cats.slice(8).reduce((s, c) => s + c.value, 0), count: 0 }] : [],
  )

  return (
    <div className="page">
      <div className="page-toolbar">
        <h1>Overview</h1>
        <PresetSelect from={range.from} to={range.to} onChange={setRange} />
      </div>

      <IncomeComparisonNotice
        showIncomeComparisons={showIncomeComparisons}
        savingIncomeComparisons={savingIncomeComparisons}
        onIncomeComparisonsChange={onIncomeComparisonsChange}
      />

      <div className="stats">
        <Stat label="Expenses" value={fmt(summary.expense)} hint={transactionCount(summary.expenseCount)} tone="bad" />
        <Stat label="Avg monthly spend" value={fmt(summary.expense / monthCount)} hint={`${fmt(summary.dailyExpense)} / day`} />
        <Stat label="Avg expense" value={fmt(summary.avgExpense)} hint="per transaction" />
        <Stat label="Recorded income" value={summary.incomeCount ? fmt(summary.income) : '—'} hint={summary.incomeCount ? transactionCount(summary.incomeCount) : 'No income recorded'} tone="good" />
        {showIncomeComparisons && (
          <Stat label="Recorded net" value={summary.incomeCount ? fmt(summary.net) : '—'} hint={summary.incomeCount ? `Recorded savings rate ${percent(summary.savingsRate)}` : 'No income recorded for comparison'} />
        )}
        <Stat label="Period" value={summary.dateMin ? `${summary.dateMin} → ${summary.dateMax}` : '—'} hint={transactionCount(summary.count)} />
      </div>

      <div className="grid two">
        <Card title={showIncomeComparisons ? 'Recorded income vs expenses by month' : 'Expenses by month'} className="span-2">
          {months.length === 0 || (!showIncomeComparisons && summary.expenseCount === 0) ? (
            <Empty>{showIncomeComparisons ? 'No income or expenses recorded in this period.' : 'No expenses recorded in this period.'}</Empty>
          ) : (
            <ResponsiveContainer width="100%" height={300}>
              <ComposedChart data={showIncomeComparisons
                ? months.map((m) => ({ ...m, income: m.incomeCount ? m.income : null, net: m.incomeCount ? m.net : null }))
                : months} onClick={(s) => {
                const key = s?.activeLabel
                if (typeof key === 'string') onExplore({ ...monthRange(key), ...(showIncomeComparisons ? {} : { kinds: ['expense'] }) })
              }}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} />
                <XAxis dataKey="key" tickFormatter={formatMonth} minTickGap={20} />
                <YAxis tickFormatter={compact} width={60} />
                <Tooltip formatter={(v) => fmt(Number(v))} labelFormatter={(l) => formatMonth(String(l))} />
                {showIncomeComparisons && <Legend />}
                {showIncomeComparisons && <Bar dataKey="income" name="Recorded income" fill={KIND_COLORS.income} radius={[3, 3, 0, 0]} />}
                <Bar dataKey="expense" name="Expenses" fill={KIND_COLORS.expense} radius={[3, 3, 0, 0]} />
                {showIncomeComparisons && <Line dataKey="net" name="Recorded net" stroke="#6366f1" dot={false} strokeWidth={2} />}
              </ComposedChart>
            </ResponsiveContainer>
          )}
        </Card>

        <Card title="Where your money went">
          {cats.length === 0 ? (
            <Empty>No expenses in this period.</Empty>
          ) : (
            <div className="pie-wrap">
              <ResponsiveContainer width="100%" height={260}>
                <PieChart>
                  <Pie data={pieData} dataKey="value" nameKey="name" innerRadius={60} outerRadius={100} paddingAngle={1}
                    onClick={(d) => d.name && d.name !== 'Other' && onExplore({ categories: [String(d.name)], kinds: ['expense'], ...range })}>
                    {pieData.map((_, i) => (
                      <Cell key={i} fill={COLORS[i % COLORS.length]} cursor="pointer" />
                    ))}
                  </Pie>
                  <Tooltip formatter={(v) => fmt(Number(v))} />
                </PieChart>
              </ResponsiveContainer>
              <ul className="legend-list">
                {cats.slice(0, 10).map((c, i) => (
                  <li key={c.name}>
                    <button type="button" className="link" onClick={() => onExplore({ categories: [c.name], kinds: ['expense'], ...range })}>
                      <span className="swatch" style={{ background: i < 8 ? COLORS[i % COLORS.length] : '#94a3b8' }} />
                      {c.name}
                    </button>
                    <span className="num">{fmt(c.value)}</span>
                    <span className="muted num">{percent(summary.expense ? c.value / summary.expense : null)}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </Card>

        <Card title="Biggest expenses">
          {top.length === 0 ? (
            <Empty>No expenses in this period.</Empty>
          ) : (
            <div className="table-scroll">
              <table className="table compact">
                <tbody>
                  {top.map((t) => (
                    <tr key={t.id}>
                      <td className="nowrap muted">{t.date}</td>
                      <td>
                        <div>{t.memo || <span className="muted">(no memo)</span>}</div>
                        <div className="muted small">{t.category}{t.account ? ` · ${t.account}` : ''}</div>
                      </td>
                      <td className="num expense">{fmt(t.amount)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>

        <Card title="Recorded income sources">
          {incomeCats.length === 0 ? (
            <Empty>No income recorded in this period.</Empty>
          ) : (
            <ResponsiveContainer width="100%" height={Math.max(120, incomeCats.slice(0, 8).length * 36)}>
              <BarChart data={incomeCats.slice(0, 8)} layout="vertical" margin={{ left: 20 }}>
                <XAxis type="number" tickFormatter={compact} />
                <YAxis type="category" dataKey="name" width={110} />
                <Tooltip formatter={(v) => fmt(Number(v))} />
                <Bar dataKey="value" name="Recorded income" fill={KIND_COLORS.income} radius={[0, 3, 3, 0]} maxBarSize={28} />
              </BarChart>
            </ResponsiveContainer>
          )}
        </Card>

        <Card title="Accounts" actions={<span className="muted small">All time</span>}>
          {balances.length === 0 ? (
            <Empty>No accounts found.</Empty>
          ) : (
            <div className="table-scroll">
              <table className="table compact">
                <thead>
                  <tr>
                    <th>Account</th>
                    <th className="num">Recorded expenses</th>
                    <th className="num">Balance in backup</th>
                  </tr>
                </thead>
                <tbody>
                  {balances.map((b) => (
                    <tr key={b.name}>
                      <td>
                        <button type="button" className="link" onClick={() => onExplore({ accounts: [b.name], kinds: [] })}>
                          {b.name}
                        </button>
                      </td>
                      <td className="num">{fmt(accountExpenses.get(b.name) ?? 0)}</td>
                      <td className={`num ${b.balance !== null && b.balance < 0 ? 'expense' : ''}`}>
                        {b.balance === null ? <span className="muted" aria-label="Not in backup">—</span> : fmt(b.balance)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {balances.length > 0 && (
            <p className="muted small">
              Balances come from the backup and may not reflect unrecorded income.
              {balances.some((b) => b.balance === null) && ' A dash means no balance was provided; it cannot be reliably inferred from incomplete transactions.'}
              {' '}Amounts are not converted between currencies.
            </p>
          )}
        </Card>
      </div>
    </div>
  )
}
