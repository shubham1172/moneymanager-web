import { lazy, Suspense, useCallback, useEffect, useLayoutEffect, useMemo, useState } from 'react'
import { ImportPage } from './components/ImportPage'
import { Transactions } from './components/Transactions'
import { defaultFilters, type Filters } from './lib/analytics'
import { makeMoneyFormatter } from './lib/format'
import { importBackups, type ImportOutcome } from './lib/importer'
import { mainCurrency } from './lib/parser'
import { loadSql } from './lib/sql'
import {
  clearState,
  isThemePreference,
  loadIncomeComparisons,
  loadState,
  loadThemePreference,
  saveIncomeComparisons,
  saveState,
  saveThemePreference,
  type StoredState,
  type ThemePreference,
} from './lib/storage'
import { emptyDataset } from './lib/types'

// Chart pages pull in recharts, so load them on demand to keep the initial bundle small.
const Dashboard = lazy(() => import('./components/Dashboard').then((m) => ({ default: m.Dashboard })))
const Analytics = lazy(() => import('./components/Analytics').then((m) => ({ default: m.Analytics })))

type Tab = 'overview' | 'transactions' | 'analytics' | 'import'
const TABS: { id: Tab; label: string }[] = [
  { id: 'overview', label: 'Overview' },
  { id: 'transactions', label: 'Transactions' },
  { id: 'analytics', label: 'Analytics' },
  { id: 'import', label: 'Import' },
]

const tabFromHash = (): Tab => {
  const id = window.location.hash.replace('#/', '').replace('#', '')
  return TABS.some((t) => t.id === id) ? (id as Tab) : 'overview'
}

export default function App() {
  const [state, setState] = useState<StoredState | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [tab, setTab] = useState<Tab>(tabFromHash)
  const [filters, setFilters] = useState<Filters>(defaultFilters)
  const [busy, setBusy] = useState(false)
  const [lastOutcome, setLastOutcome] = useState<ImportOutcome | null>(null)
  const [showIncomeComparisons, setShowIncomeComparisons] = useState(false)
  const [savingIncomeComparisons, setSavingIncomeComparisons] = useState(false)
  const [incomeComparisonError, setIncomeComparisonError] = useState<string | null>(null)
  const [themeSetting, setThemeSetting] = useState<{ value: ThemePreference; error: string | null }>(() => {
    try {
      return { value: loadThemePreference(), error: null }
    } catch (err) {
      return {
        value: 'system',
        error: `Could not load the theme preference: ${err instanceof Error ? err.message : String(err)} Using the system theme.`,
      }
    }
  })

  useLayoutEffect(() => {
    if (themeSetting.value === 'system') document.documentElement.removeAttribute('data-theme')
    else document.documentElement.setAttribute('data-theme', themeSetting.value)
  }, [themeSetting.value])

  useEffect(() => {
    let active = true
    const preference = loadIncomeComparisons().catch((err: unknown) => {
      if (active) setIncomeComparisonError(`Could not load the income comparison setting: ${err instanceof Error ? err.message : String(err)} Income comparisons are hidden.`)
      return false
    })
    Promise.all([loadState(), preference])
      .then(([stored, show]) => {
        if (!active) return
        setShowIncomeComparisons(show)
        setState(stored)
      })
      .catch((err: unknown) => {
        if (!active) return
        setLoadError(err instanceof Error ? err.message : String(err))
        setState({ dataset: emptyDataset(), imports: [] })
      })
    const onHash = () => setTab(tabFromHash())
    window.addEventListener('hashchange', onHash)
    return () => {
      active = false
      window.removeEventListener('hashchange', onHash)
    }
  }, [])

  const go = useCallback((next: Tab) => {
    window.location.hash = `/${next}`
    setTab(next)
  }, [])

  const fmt = useMemo(() => makeMoneyFormatter(mainCurrency(state?.dataset.currencies ?? [])), [state?.dataset.currencies])

  const explore = useCallback(
    (patch: Partial<Filters>) => {
      setFilters({ ...defaultFilters(), ...patch })
      go('transactions')
    },
    [go],
  )

  const onImport = async (files: File[]) => {
    if (!state) return
    setBusy(true)
    setLastOutcome(null)
    try {
      const [SQL, inputs] = await Promise.all([
        loadSql(),
        Promise.all(
          files.map(async (f) => ({ name: f.name, size: f.size, lastModified: f.lastModified, bytes: new Uint8Array(await f.arrayBuffer()) })),
        ),
      ])
      const outcome = await importBackups(inputs, state, SQL)
      if (outcome.records.length) await saveState(outcome.state)
      setState(outcome.state)
      setLastOutcome(outcome)
      go('import')
    } catch (err) {
      setLastOutcome({
        state,
        records: [],
        errors: [{ fileName: files.map((f) => f.name).join(', '), message: err instanceof Error ? err.message : String(err) }],
      })
    } finally {
      setBusy(false)
    }
  }

  const onClear = async () => {
    await clearState()
    setState({ dataset: emptyDataset(), imports: [] })
    setFilters(defaultFilters())
    setLastOutcome(null)
  }

  const onIncomeComparisonsChange = async (show: boolean) => {
    setSavingIncomeComparisons(true)
    setIncomeComparisonError(null)
    try {
      await saveIncomeComparisons(show)
      setShowIncomeComparisons(show)
    } catch (err) {
      setIncomeComparisonError(`Could not save the income comparison setting: ${err instanceof Error ? err.message : String(err)}`)
    } finally {
      setSavingIncomeComparisons(false)
    }
  }

  const onThemeChange = (value: string) => {
    if (!isThemePreference(value)) {
      setThemeSetting((current) => ({ ...current, error: 'Could not set an unknown theme.' }))
      return
    }
    try {
      saveThemePreference(value)
      setThemeSetting({ value, error: null })
    } catch (err) {
      setThemeSetting({
        value,
        error: `Could not save the theme preference: ${err instanceof Error ? err.message : String(err)} This choice will reset on reload.`,
      })
    }
  }
  const incomeComparisonProps = { showIncomeComparisons, savingIncomeComparisons, onIncomeComparisonsChange }

  const hasData = !!state && state.dataset.transactions.length > 0
  const activeTab = hasData ? tab : 'import'

  return (
    <div className="app">
      <header className="topbar">
        <div className="brand">
          <span className="logo" aria-hidden>MM</span>
          <span>Money Manager Web</span>
        </div>
        <nav aria-label="Main">
          {TABS.map((t) => (
            <a
              key={t.id}
              href={`#/${t.id}`}
              className={activeTab === t.id ? 'active' : ''}
              aria-current={activeTab === t.id ? 'page' : undefined}
              aria-disabled={!hasData && t.id !== 'import'}
              onClick={(e) => {
                e.preventDefault()
                if (hasData || t.id === 'import') go(t.id)
              }}
            >
              {t.label}
            </a>
          ))}
        </nav>
        <div className="topbar-actions">
          {state?.imports[0] && (
            <div className="topbar-meta muted small" title="Last import">
              Last import: {new Date(state.imports[0].importedAt).toLocaleDateString()}
            </div>
          )}
          <a
            className="project-link small"
            href="https://github.com/shubham1172/moneymanager-web"
            target="_blank"
            rel="noopener noreferrer"
            aria-label="View project on GitHub (opens in a new tab)"
          >
            GitHub <span aria-hidden>↗</span>
          </a>
          <label className="theme-picker small">
            <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
              <circle cx="12" cy="12" r="4" />
              <path d="M12 2v2m0 16v2M4.93 4.93l1.42 1.42m11.3 11.3 1.42 1.42M2 12h2m16 0h2M4.93 19.07l1.42-1.42m11.3-11.3 1.42-1.42" />
            </svg>
            <span className="theme-picker-label">Theme</span>
            <select aria-label="Color theme" value={themeSetting.value} onChange={(e) => onThemeChange(e.target.value)}>
              <option value="system">System</option>
              <option value="light">Light</option>
              <option value="dark">Dark</option>
            </select>
          </label>
        </div>
      </header>
      <div className="privacy-note small">
        <svg aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
          <rect x="5" y="10" width="14" height="11" rx="2" />
          <path d="M8 10V7a4 4 0 0 1 8 0v3" />
        </svg>
        <span>All data is local and never leaves the browser.</span>
      </div>
      <main>
        {loadError && <div className="notice error">Could not open browser storage: {loadError}. Imports will not persist.</div>}
        {incomeComparisonError && <div className="notice error" role="alert">{incomeComparisonError}</div>}
        {themeSetting.error && <div className="notice error" role="alert">{themeSetting.error}</div>}
        <Suspense fallback={<p className="empty">Loading…</p>}>
        {!state ? (
          <p className="empty">Loading…</p>
        ) : activeTab === 'import' ? (
          <ImportPage dataset={state.dataset} imports={state.imports} busy={busy} lastOutcome={lastOutcome} onImport={onImport} onClear={onClear} />
        ) : activeTab === 'transactions' ? (
          <Transactions dataset={state.dataset} fmt={fmt} filters={filters} onFiltersChange={setFilters} onReset={() => setFilters(defaultFilters())} {...incomeComparisonProps} />
        ) : activeTab === 'analytics' ? (
          <Analytics dataset={state.dataset} fmt={fmt} filters={filters} onFiltersChange={setFilters} onExplore={(p) => explore({ ...filters, ...p })} {...incomeComparisonProps} />
        ) : (
          <Dashboard dataset={state.dataset} fmt={fmt} onExplore={explore} {...incomeComparisonProps} />
        )}
        </Suspense>
      </main>
      <footer className="footer muted small">
        Made with <span className="footer-heart" role="img" aria-label="love">♥</span> by shubham1172
      </footer>
    </div>
  )
}
