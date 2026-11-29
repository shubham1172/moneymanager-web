import { useEffect, useRef, useState, type ReactNode } from 'react'
import { PRESETS, presetRange, type Filters, type PresetId } from '../lib/analytics'
import type { Kind } from '../lib/types'


export function Card({ title, actions, children, className = '' }: { title?: ReactNode; actions?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={`card ${className}`}>
      {(title || actions) && (
        <header className="card-header">
          {title && <h2>{title}</h2>}
          {actions && <div className="card-actions">{actions}</div>}
        </header>
      )}
      {children}
    </section>
  )
}

export function Stat({ label, value, hint, tone }: { label: string; value: ReactNode; hint?: ReactNode; tone?: 'good' | 'bad' }) {
  return (
    <div className={`stat ${tone ?? ''}`}>
      <div className="stat-label">{label}</div>
      <div className="stat-value">{value}</div>
      {hint && <div className="stat-hint">{hint}</div>}
    </div>
  )
}

export interface IncomeComparisonProps {
  showIncomeComparisons: boolean
  savingIncomeComparisons: boolean
  onIncomeComparisonsChange: (show: boolean) => void
}

export function IncomeComparisonNotice({ showIncomeComparisons, savingIncomeComparisons, onIncomeComparisonsChange }: IncomeComparisonProps) {
  return (
    <div className="income-comparison">
      <p id="income-comparison-help" className="muted small">
        {showIncomeComparisons
          ? 'Income may be incomplete. Net and savings use only recorded transactions and may not reflect your actual finances.'
          : 'Income may be incomplete. Net and savings are hidden unless you choose to show comparisons.'}
      </p>
      <label className="income-comparison-toggle">
        <input
          type="checkbox"
          checked={showIncomeComparisons}
          disabled={savingIncomeComparisons}
          onChange={(e) => onIncomeComparisonsChange(e.target.checked)}
          aria-describedby="income-comparison-help"
        />
        Show income comparisons
      </label>
    </div>
  )
}

export function KindBadge({ kind }: { kind: Kind }) {
  return <span className={`badge badge-${kind}`}>{kind}</span>
}

export function Empty({ children }: { children: ReactNode }) {
  return <p className="empty">{children}</p>
}

/** Dropdown with checkboxes; an empty selection means "all". */
export function MultiSelect({ label, options, value, onChange }: { label: string; options: string[]; value: string[]; onChange: (v: string[]) => void }) {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const onDoc = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener('mousedown', onDoc)
    return () => document.removeEventListener('mousedown', onDoc)
  }, [open])
  const selected = new Set(value)
  const shown = options.filter((o) => o.toLowerCase().includes(query.toLowerCase()))
  const toggle = (o: string) => onChange(selected.has(o) ? value.filter((v) => v !== o) : [...value, o])
  const summary = value.length === 0 ? 'All' : value.length === 1 ? value[0] : `${value.length} selected`
  return (
    <div className="multiselect" ref={ref}>
      <span className="field-label">{label}</span>
      <button type="button" className="multiselect-button" onClick={() => setOpen(!open)} aria-expanded={open}>
        <span>{summary}</span>
        <span aria-hidden>▾</span>
      </button>
      {open && (
        <div className="multiselect-menu" role="listbox" aria-label={label}>
          <input type="search" placeholder="Filter…" value={query} onChange={(e) => setQuery(e.target.value)} autoFocus />
          <div className="multiselect-actions">
            <button type="button" className="link" onClick={() => onChange([])}>
              Clear
            </button>
            <button type="button" className="link" onClick={() => onChange([...new Set([...value, ...shown])])}>
              Select shown
            </button>
          </div>
          <div className="multiselect-options">
            {shown.map((o) => (
              <label key={o}>
                <input type="checkbox" checked={selected.has(o)} onChange={() => toggle(o)} />
                {o}
              </label>
            ))}
            {shown.length === 0 && <span className="muted">No matches</span>}
          </div>
        </div>
      )}
    </div>
  )
}

export function PresetSelect({ from, to, onChange, label = 'Period' }: { from: string; to: string; onChange: (r: { from: string; to: string }) => void; label?: string }) {
  const current = PRESETS.find((p) => {
    const r = presetRange(p.id)
    return r.from === from && r.to === to
  })
  return (
    <label className="field">
      <span className="field-label">{label}</span>
      <select value={current?.id ?? 'custom'} onChange={(e) => e.target.value !== 'custom' && onChange(presetRange(e.target.value as PresetId))}>
        {PRESETS.map((p) => (
          <option key={p.id} value={p.id}>
            {p.label}
          </option>
        ))}
        {!current && <option value="custom">Custom range</option>}
      </select>
    </label>
  )
}

const ALL_KINDS: Kind[] = ['expense', 'income', 'transfer']

export function FilterBar({
  filters,
  onChange,
  categories,
  accounts,
  showAmount = true,
}: {
  filters: Filters
  onChange: (f: Filters) => void
  categories: string[]
  accounts: string[]
  showAmount?: boolean
}) {
  const set = <K extends keyof Filters>(key: K, value: Filters[K]) => onChange({ ...filters, [key]: value })
  const toggleKind = (k: Kind) => set('kinds', filters.kinds.includes(k) ? filters.kinds.filter((x) => x !== k) : [...filters.kinds, k])
  return (
    <div className="filter-bar">
      <label className="field grow">
        <span className="field-label">Search</span>
        <input type="search" placeholder="Memo, category, account…" value={filters.search} onChange={(e) => set('search', e.target.value)} />
      </label>
      <PresetSelect from={filters.from} to={filters.to} onChange={(r) => onChange({ ...filters, ...r })} />
      <label className="field">
        <span className="field-label">From</span>
        <input type="date" value={filters.from} max={filters.to || undefined} onChange={(e) => set('from', e.target.value)} />
      </label>
      <label className="field">
        <span className="field-label">To</span>
        <input type="date" value={filters.to} min={filters.from || undefined} onChange={(e) => set('to', e.target.value)} />
      </label>
      <fieldset className="field kinds">
        <legend className="field-label">Type</legend>
        {ALL_KINDS.map((k) => (
          <label key={k} className={`chip ${filters.kinds.includes(k) ? 'on' : ''}`}>
            <input type="checkbox" checked={filters.kinds.includes(k)} onChange={() => toggleKind(k)} />
            {k}
          </label>
        ))}
      </fieldset>
      <MultiSelect label="Categories" options={categories} value={filters.categories} onChange={(v) => set('categories', v)} />
      <MultiSelect label="Accounts" options={accounts} value={filters.accounts} onChange={(v) => set('accounts', v)} />
      {showAmount && (
        <>
          <label className="field small">
            <span className="field-label">Min amount</span>
            <input type="number" min="0" inputMode="decimal" value={filters.minAmount} onChange={(e) => set('minAmount', e.target.value)} />
          </label>
          <label className="field small">
            <span className="field-label">Max amount</span>
            <input type="number" min="0" inputMode="decimal" value={filters.maxAmount} onChange={(e) => set('maxAmount', e.target.value)} />
          </label>
        </>
      )}
    </div>
  )
}
