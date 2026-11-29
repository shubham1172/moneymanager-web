import type { Currency } from './types'

export function makeMoneyFormatter(currency: Currency | null): (value: number) => string {
  const iso = currency?.iso && /^[A-Z]{3}$/.test(currency.iso) ? currency.iso : null
  if (iso) {
    try {
      const fmt = new Intl.NumberFormat(undefined, { style: 'currency', currency: iso, maximumFractionDigits: 2 })
      return (value) => fmt.format(value)
    } catch {
      // Fall through to symbol formatting for codes Intl does not know.
    }
  }
  const fmt = new Intl.NumberFormat(undefined, { minimumFractionDigits: 0, maximumFractionDigits: 2 })
  const symbol = currency?.symbol ?? ''
  return (value) => `${value < 0 ? '-' : ''}${symbol}${fmt.format(Math.abs(value))}`
}

const compactFmt = new Intl.NumberFormat(undefined, { notation: 'compact', maximumFractionDigits: 1 })
export const compact = (value: number): string => compactFmt.format(value)

export const percent = (value: number | null): string => (value === null ? '—' : `${(value * 100).toFixed(1)}%`)

export const transactionCount = (count: number): string =>
  `${count.toLocaleString()} ${count === 1 ? 'transaction' : 'transactions'}`

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`
}

export const formatDateTime = (iso: string): string => new Date(iso).toLocaleString()

export function formatMonth(key: string): string {
  const [y, m] = key.split('-').map(Number)
  if (!y || !m) return key
  return new Date(y, m - 1, 1).toLocaleDateString(undefined, { month: 'short', year: 'numeric' })
}
