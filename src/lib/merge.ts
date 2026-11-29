import type { Account, Currency, Dataset, ParsedBackup, Transaction } from './types'

export interface MergeStats {
  added: number
  updated: number
  unchanged: number
  removed: number
  /** Rows or deletions ignored because a newer backup already set them. */
  outdated: number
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
 * so importing overlapping backups never duplicates transactions. `backupTime` (the file's modification
 * time) decides which version of a row wins: the newest backup always wins, whatever order files are
 * imported in, and a row soft-deleted in a newer backup is never resurrected by an older one.
 */
export function mergeBackup(
  current: Dataset,
  parsed: ParsedBackup,
  backupTime: number,
): { dataset: Dataset; stats: MergeStats } {
  const stats: MergeStats = { added: 0, updated: 0, unchanged: 0, removed: 0, outdated: 0 }
  const byId = new Map(current.transactions.map((t) => [t.id, t]))
  const versions = { ...current.versions }
  const tombstones = { ...current.tombstones }
  const newer = (time: number | undefined): boolean => time !== undefined && time > backupTime

  for (const txn of parsed.transactions) {
    const existing = byId.get(txn.id)
    if (newer(tombstones[txn.id]) || newer(versions[txn.id])) {
      if (existing && sameTxn(existing, txn)) stats.unchanged++
      else stats.outdated++
      continue
    }
    if (!existing) stats.added++
    else if (sameTxn(existing, txn)) stats.unchanged++
    else stats.updated++
    byId.set(txn.id, txn)
    versions[txn.id] = backupTime
    delete tombstones[txn.id]
  }
  const incoming = new Set(parsed.transactions.map((t) => t.id))
  for (const id of parsed.deletedIds) {
    if (incoming.has(id) || newer(tombstones[id])) continue
    if (newer(versions[id])) {
      if (byId.has(id)) stats.outdated++
      continue
    }
    if (byId.delete(id)) stats.removed++
    delete versions[id]
    tombstones[id] = backupTime
  }

  const isLatest = backupTime >= (current.latestBackup ?? -Infinity)
  const accounts = new Map<string, Account>(current.accounts.map((a) => [a.name, a]))
  for (const account of parsed.accounts) {
    if (isLatest || !accounts.has(account.name)) accounts.set(account.name, account)
  }

  const currencies = new Map<string, Currency>(current.currencies.map((c) => [currencyKey(c), c]))
  const incomingMain = isLatest ? parsed.currencies.find((c) => c.isMain) : undefined
  for (const c of parsed.currencies) {
    if (isLatest || !currencies.has(currencyKey(c))) currencies.set(currencyKey(c), { ...c, isMain: false })
  }
  const currentMain = current.currencies.find((c) => c.isMain)
  const mainKey = incomingMain ? currencyKey(incomingMain) : currentMain && currencyKey(currentMain)
  const mergedCurrencies = [...currencies.values()].map((c) => ({ ...c, isMain: currencyKey(c) === mainKey }))

  const categories = new Set([...current.categories, ...parsed.categories])

  return {
    dataset: {
      transactions: [...byId.values()].sort(compareTxns),
      accounts: [...accounts.values()].sort((a, b) => a.name.localeCompare(b.name)),
      categories: [...categories].sort((a, b) => a.localeCompare(b)),
      currencies: mergedCurrencies,
      versions,
      tombstones,
      latestBackup: Math.max(backupTime, current.latestBackup ?? -Infinity),
    },
    stats,
  }
}
