export type Kind = 'income' | 'expense' | 'transfer'

export interface Transaction {
  /** Stable merge key: backup row uid when present, otherwise a content fingerprint. */
  id: string
  /** ISO date, YYYY-MM-DD (local time). */
  date: string
  amount: number
  kind: Kind
  category: string
  memo: string
  account: string | null
  toAccount: string | null
}

export interface Account {
  name: string
  /** Balance as stored in the backup, or null when it must be derived from transactions. */
  balance: number | null
}

export interface Currency {
  iso: string
  symbol: string
  name: string
  isMain: boolean
}

/** Result of parsing a single .mmbak file. */
export interface ParsedBackup {
  transactions: Transaction[]
  /** Ids of rows soft-deleted in this backup (only for uid-keyed rows). */
  deletedIds: string[]
  accounts: Account[]
  categories: string[]
  currencies: Currency[]
}

export interface Dataset {
  transactions: Transaction[]
  accounts: Account[]
  categories: string[]
  currencies: Currency[]
  /** Transaction id → time of the backup that last set it, so an older backup can't overwrite newer data. */
  versions?: Record<string, number>
  /** Deleted transaction id → time of the backup that deleted it, so an older backup can't resurrect it. */
  tombstones?: Record<string, number>
  /** Time of the newest backup imported; only a backup at least this new may replace accounts and the main currency. */
  latestBackup?: number
}

export interface ImportRecord {
  id: string
  fileName: string
  fileSize: number
  /** SHA-256 of the file contents (hex). */
  hash: string
  importedAt: string
  /** Transactions found in the file (non-deleted). */
  parsed: number
  added: number
  updated: number
  unchanged: number
  removed: number
  /** Rows (or deletions) skipped because a newer backup was already imported. Absent on older records. */
  outdated?: number
  dateMin: string | null
  dateMax: string | null
  /** Total transactions stored after this import. */
  totalAfter: number
}

export const emptyDataset = (): Dataset => ({
  transactions: [],
  accounts: [],
  categories: [],
  currencies: [],
})
