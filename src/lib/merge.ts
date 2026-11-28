import type { Account, Currency, Dataset, ParsedBackup, Transaction } from './types'

export interface MergeStats {
  added: number
  updated: number
  unchanged: number
  removed: number
}

const sameTxn = (a: Transaction, b: Transaction): boolean =>
  a.date === b.date &&
  a.amount === b.amount &&
  a.kind === b.kind &&
  a.category === b.category &&
  a.memo === b.memo &&
  a.account === b.account &&
  a.toAccount === b.toAccount

const currencyKey = (c: Currency): string => c.iso || c.symbol

/** Sort newest first, then by id for a stable order. */
export const compareTxns = (a: Transaction, b: Transaction): number =>
  a.date < b.date ? 1 : a.date > b.date ? -1 : a.id.localeCompare(b.id)

/**
 * Combine a freshly parsed backup into the stored dataset.
 *
 * Rows are matched by their backup uid (or a content fingerprint when the backup has no uid column),
 * so importing overlapping backups never duplicates transactions. The most recently imported backup
 * wins for rows present in both, and rows soft-deleted in it are removed.
 */
export function mergeBackup(current: Dataset, parsed: ParsedBackup): { dataset: Dataset; stats: MergeStats } {
  const stats: MergeStats = { added: 0, updated: 0, unchanged: 0, removed: 0 }
  const byId = new Map(current.transactions.map((t) => [t.id, t]))

  for (const txn of parsed.transactions) {
    const existing = byId.get(txn.id)
    if (!existing) stats.added++
    else if (sameTxn(existing, txn)) stats.unchanged++
    else stats.updated++
    byId.set(txn.id, txn)
  }
  const incoming = new Set(parsed.transactions.map((t) => t.id))
  for (const id of parsed.deletedIds) {
    if (!incoming.has(id) && byId.delete(id)) stats.removed++
  }

  const accounts = new Map<string, Account>(current.accounts.map((a) => [a.name, a]))
  for (const account of parsed.accounts) accounts.set(account.name, account)

  const currencies = new Map<string, Currency>(current.currencies.map((c) => [currencyKey(c), c]))
  const incomingMain = parsed.currencies.find((c) => c.isMain)
  for (const c of parsed.currencies) currencies.set(currencyKey(c), c)
  const mergedCurrencies = [...currencies.values()].map((c) =>
    incomingMain ? { ...c, isMain: currencyKey(c) === currencyKey(incomingMain) } : c,
  )

  const categories = new Set([...current.categories, ...parsed.categories])

  return {
    dataset: {
      transactions: [...byId.values()].sort(compareTxns),
      accounts: [...accounts.values()].sort((a, b) => a.name.localeCompare(b.name)),
      categories: [...categories].sort((a, b) => a.localeCompare(b)),
      currencies: mergedCurrencies,
    },
    stats,
  }
}
