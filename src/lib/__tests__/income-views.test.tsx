import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { Analytics } from '../../components/Analytics'
import { Dashboard } from '../../components/Dashboard'
import { Transactions } from '../../components/Transactions'
import { defaultFilters } from '../analytics'
import type { Dataset, Transaction } from '../types'

const transaction = (overrides: Partial<Transaction>): Transaction => ({
  id: 'expense',
  date: '2026-01-15',
  amount: 120,
  kind: 'expense',
  category: 'Food',
  memo: '',
  account: 'Checking',
  toAccount: null,
  ...overrides,
})

const dataset: Dataset = {
  transactions: [
    transaction({}),
    transaction({ id: 'rent', date: '2026-02-15', amount: 50, category: 'Rent', account: 'Savings' }),
    transaction({ id: 'salary', date: '2026-01-01', amount: 20, kind: 'income', category: 'Salary' }),
    transaction({ id: 'transfer', amount: 10, kind: 'transfer', toAccount: 'Savings' }),
  ],
  accounts: [
    { name: 'Checking', balance: null },
    { name: 'Savings', balance: 42 },
  ],
  categories: ['Food', 'Rent', 'Salary'],
  currencies: [],
}
const fmt = (value: number) => `$${value}`
const comparisonOff = {
  showIncomeComparisons: false,
  savingIncomeComparisons: false,
  onIncomeComparisonsChange: () => {},
}
const comparisonOn = { ...comparisonOff, showIncomeComparisons: true }
const filters = defaultFilters()
const onChange = () => {}

describe('views with incomplete income', () => {
  it('prioritizes expenses, keeps recorded income visible, and does not present calculated account balances', () => {
    const html = renderToStaticMarkup(<Dashboard dataset={dataset} fmt={fmt} onExplore={onChange} {...comparisonOff} />)

    expect(html).toContain('Expenses by month')
    expect(html).toContain('Recorded income')
    expect(html).not.toContain('>Recorded net<')
    expect(html).not.toContain('Recorded savings rate')
    expect(html).toContain('Recorded expenses')
    expect(html).toContain('Balance in backup')
    expect(html).toContain('aria-label="Not in backup"')
    expect(html).toContain('>$42</td>')
    expect(html).not.toContain('>$-110</td>')
  })

  it('does not imply missing income is a real zero or a loss', () => {
    const withoutIncome = { ...dataset, transactions: dataset.transactions.filter((t) => t.kind !== 'income') }
    const html = renderToStaticMarkup(<Dashboard dataset={withoutIncome} fmt={fmt} onExplore={onChange} {...comparisonOff} />)

    expect(html).toContain('No income recorded')
    expect(html).toContain('>Recorded income</div><div class="stat-value">—</div>')
    expect(html).not.toContain('>Recorded net<')
    expect(html).not.toContain('Recorded savings rate')
    const withComparisons = renderToStaticMarkup(<Dashboard dataset={withoutIncome} fmt={fmt} onExplore={onChange} {...comparisonOn} />)
    expect(withComparisons).toContain('>Recorded net</div><div class="stat-value">—</div>')
    const analytics = renderToStaticMarkup(
      <Analytics dataset={withoutIncome} fmt={fmt} filters={filters} onFiltersChange={onChange} onExplore={onChange} {...comparisonOn} />,
    )
    expect(analytics).toContain('aria-label="No income recorded">—</span>')
  })

  it('gates recorded net consistently across overview, transactions and analytics', () => {
    const renderViews = (props: typeof comparisonOff) => [
      renderToStaticMarkup(<Dashboard dataset={dataset} fmt={fmt} onExplore={onChange} {...props} />),
      renderToStaticMarkup(
        <Transactions dataset={dataset} fmt={fmt} filters={filters} onFiltersChange={onChange} onReset={onChange} {...props} />,
      ),
      renderToStaticMarkup(
        <Analytics dataset={dataset} fmt={fmt} filters={filters} onFiltersChange={onChange} onExplore={onChange} {...props} />,
      ),
    ]

    for (const html of renderViews(comparisonOff)) expect(html).not.toContain('>Recorded net<')
    const [overview, transactions, analytics] = renderViews(comparisonOn)
    expect(overview).toContain('>Recorded net<')
    expect(overview).toContain('Recorded savings rate -750.0%')
    expect(overview).toContain('Recorded income vs expenses by month')
    expect(transactions).toContain('>Recorded net<')
    expect(analytics).toContain('>Recorded net<')
    expect(analytics).toContain('Recorded net (income')
  })
})
