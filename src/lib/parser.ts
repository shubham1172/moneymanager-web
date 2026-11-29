/**
 * Browser port of https://github.com/shubham1172/moneymanager-parser.
 *
 * A `.mmbak` export is a ZIP-wrapped SQLite database. The archive is unzipped in memory and the
 * database opened read-only with sql.js (SQLite compiled to WebAssembly). Nothing leaves the browser.
 */
import { unzipSync } from 'fflate'
import type { Database, SqlJsStatic, SqlValue } from 'sql.js'
import type { Account, Currency, Kind, ParsedBackup, Transaction } from './types'

export const TXN_TABLE_CANDIDATES = ['INOUTCOME', 'ZINOUTCOME', 'inoutcome']
export const CATEGORY_TABLE_CANDIDATES = ['ZCATEGORY', 'CATEGORY', 'category']
export const ASSET_TABLE_CANDIDATES = ['ASSETS', 'ZASSETS', 'ASSET', 'assets']
export const CURRENCY_TABLE_CANDIDATES = ['CURRENCY', 'ZCURRENCY', 'currency']

const AMOUNT_COLS = ['ZMONEY', 'AMOUNT', 'amount', 'money', 'ZAMOUNT']
const DATE_COLS = ['WDATE', 'wdate', 'ZDATE', 'DATE', 'date', 'ZTIME']
const TYPE_COLS = ['DO_TYPE', 'type', 'TYPE', 'ZTYPE', 'inoutType']
const CATFK_COLS = ['ctgUid', 'CTGUID', 'ZCATEGORY', 'category_id', 'categoryUid', 'ctg_uid']
const CATNAME_COLS = ['CATEGORY_NAME', 'category_name', 'ZCTGNAME', 'ctgName']
const ASSETFK_COLS = ['assetUid', 'ASSETUID', 'ASSETS', 'account_id', 'asset_uid']
const ASSETTOFK_COLS = ['toAssetUid', 'TOASSETUID', 'to_asset_id', 'toAssetUID', 'to_asset_uid']
const MEMO_COLS = ['ZCONTENT', 'MEMO', 'memo', 'content', 'ZCOMMENT', 'comment']

const NAME_COLS = ['ZNAME', 'NAME', 'name', 'title', 'ZTITLE']
const ASSET_NAME_COLS = ['NIC_NAME', 'nic_name', 'ZNICNAME', ...NAME_COLS]
const UID_COLS = ['uid', 'UID', 'C_UID', '_id', 'id', 'ID', 'ZUID']
const BALANCE_COLS = ['ZMONEY', 'AMOUNT', 'amount', 'balance', 'ZAMOUNT']
const IS_DEL_COLS = ['IS_DEL', 'is_del', 'C_IS_DEL', 'c_is_del', 'isDel', 'ZISDEL', 'ZISDELETED']

const CURRENCY_ISO_COLS = ['ISO', 'iso', 'CODE', 'code', 'ZISO']
const CURRENCY_SYMBOL_COLS = ['SYMBOL', 'symbol', 'ZSYMBOL']
const CURRENCY_MAIN_COLS = ['IS_MAIN_CURRENCY', 'is_main_currency', 'IS_MAIN', 'ZISMAIN']

export const DEFAULT_TYPE_MAP: Record<number, Kind> = {
  0: 'income',
  1: 'expense',
  2: 'transfer',
  3: 'transfer',
  4: 'transfer',
}
const STRING_TYPE_MAP: Record<string, Kind> = {
  income: 'income',
  in: 'income',
  expense: 'expense',
  out: 'expense',
  transfer: 'transfer',
  trans: 'transfer',
}

/** Hard cap on the extracted SQLite member, to guard against decompression bombs. */
export const MAX_DB_BYTES = 512 * 1024 * 1024

const q = (identifier: string): string => `"${identifier.replace(/"/g, '""')}"`

export function isDeleted(value: unknown): boolean {
  if (value === null || value === undefined || value === false) return false
  if (value === true) return true
  if (typeof value === 'number') return value !== 0
  const text = String(value).trim().toLowerCase()
  if (['', '0', 'false', 'f', 'no', 'n'].includes(text)) return false
  if (['1', 'true', 't', 'yes', 'y'].includes(text)) return true
  const num = Number(text)
  return Number.isFinite(num) && num !== 0
}

function firstPresent(options: string[], available: string[]): string | null {
  const set = new Set(available)
  for (const option of options) if (set.has(option)) return option
  const lower = new Map(available.map((item) => [item.toLowerCase(), item]))
  for (const option of options) {
    const found = lower.get(option.toLowerCase())
    if (found !== undefined) return found
  }
  return null
}

const pad = (n: number, width = 2): string => String(n).padStart(width, '0')

function isoDate(year: number, month: number, day: number): string | null {
  const d = new Date(year, month - 1, day)
  if (d.getFullYear() !== year || d.getMonth() !== month - 1 || d.getDate() !== day) return null
  return `${pad(year, 4)}-${pad(month)}-${pad(day)}`
}

function fromEpoch(value: number): string | null {
  let ms: number
  if (value >= 1e12) ms = value
  else if (value >= 1e9) ms = value * 1000
  else return null
  const d = new Date(ms)
  if (Number.isNaN(d.getTime())) return null
  const year = d.getFullYear()
  if (year < 1970 || year > 2100) return null
  return isoDate(year, d.getMonth() + 1, d.getDate())
}

/** Parse the heterogeneous date encodings used across Money Manager versions into YYYY-MM-DD. */
export function parseDate(value: unknown): string | null {
  if (value === null || value === undefined || typeof value === 'boolean') return null
  if (typeof value === 'number') return fromEpoch(value)
  const text = String(value).trim()
  if (!text) return null
  const match = /^(\d{4})[-/](\d{1,2})[-/](\d{1,2})(?:[ T]\d{1,2}:\d{2}(?::\d{2}(?:\.\d+)?)?)?$/.exec(text)
  if (match) return isoDate(Number(match[1]), Number(match[2]), Number(match[3]))
  if (/^-?\d+$/.test(text)) {
    const digits = text.replace(/^-/, '')
    if (digits.length === 8) {
      return isoDate(Number(digits.slice(0, 4)), Number(digits.slice(4, 6)), Number(digits.slice(6, 8)))
    }
    return fromEpoch(Number(text))
  }
  return null
}

function toNumber(value: unknown): number {
  if (value === null || value === undefined || value === '') return 0
  const num = Number(value)
  return Number.isFinite(num) ? num : 0
}

function optionalBalance(value: SqlValue): number | null {
  if (typeof value !== 'string' && typeof value !== 'number') return null
  if (typeof value === 'string' && value.trim() === '') return null
  const num = Number(value)
  return Number.isFinite(num) ? num : null
}

export function toKind(value: unknown, typeMap: Record<number, Kind> = DEFAULT_TYPE_MAP): Kind {
  if (value === null || value === undefined) return 'expense'
  if (typeof value === 'string') {
    const text = value.trim()
    if (/^-?\d+$/.test(text)) return typeMap[Number(text)] ?? 'expense'
    return STRING_TYPE_MAP[text.toLowerCase()] ?? 'expense'
  }
  const num = Number(value)
  return Number.isInteger(num) ? (typeMap[num] ?? 'expense') : 'expense'
}

const isZip = (data: Uint8Array): boolean =>
  data.length >= 4 && data[0] === 0x50 && data[1] === 0x4b && data[2] === 0x03 && data[3] === 0x04

const SQLITE_MAGIC = 'SQLite format 3\u0000'
const isSqlite = (data: Uint8Array): boolean =>
  data.length >= 16 && String.fromCharCode(...data.subarray(0, 16)) === SQLITE_MAGIC

/** Extract the SQLite database bytes from a .mmbak (ZIP) payload, or return raw SQLite bytes as-is. */
export function extractDatabase(data: Uint8Array): Uint8Array {
  if (!isZip(data)) {
    if (isSqlite(data)) return data
    throw new Error('Not a Money Manager backup: expected a ZIP (.mmbak) or SQLite file.')
  }
  const members: { name: string; size: number }[] = []
  unzipSync(data, {
    filter: (file) => {
      if (!file.name.endsWith('/')) members.push({ name: file.name, size: file.originalSize })
      return false
    },
  })
  if (members.length === 0) throw new Error('Empty .mmbak archive.')
  const member =
    members.find((m) => /\.(sqlite|db|mmbak)$/i.test(m.name)) ??
    members.reduce((best, m) => (m.size > best.size ? m : best))
  if (member.size > MAX_DB_BYTES) {
    throw new Error(`Refusing to extract oversized backup member (${member.size} bytes).`)
  }
  const out = unzipSync(data, { filter: (file) => file.name === member.name })
  const db = out[member.name]
  if (!db || db.length > MAX_DB_BYTES) throw new Error('Could not extract the backup database.')
  return db
}

type Row = Record<string, SqlValue>

function* rows(db: Database, sql: string): Generator<Row> {
  const stmt = db.prepare(sql)
  try {
    while (stmt.step()) yield stmt.getAsObject() as Row
  } finally {
    stmt.free()
  }
}

const listTables = (db: Database): string[] =>
  [...rows(db, "SELECT name FROM sqlite_master WHERE type='table'")].map((r) => String(r.name))

const tableColumns = (db: Database, table: string): string[] =>
  [...rows(db, `PRAGMA table_info(${q(table)})`)].map((r) => String(r.name))

function nameMap(db: Database, table: string | null, nameCols: string[]): Map<string, string> {
  const out = new Map<string, string>()
  if (!table) return out
  const cols = tableColumns(db, table)
  const nameCol = firstPresent(nameCols, cols)
  const idCols = UID_COLS.filter((c) => cols.includes(c))
  if (!nameCol || idCols.length === 0) return out
  const delCol = firstPresent(IS_DEL_COLS, cols)
  const select = idCols.map((c, i) => `${q(c)} AS k${i}`).join(', ')
  const delSelect = delCol ? `, ${q(delCol)} AS d` : ''
  for (const row of rows(db, `SELECT ${select}, ${q(nameCol)} AS n${delSelect} FROM ${q(table)}`)) {
    if (delCol && isDeleted(row.d)) continue
    idCols.forEach((_, i) => {
      const key = row[`k${i}`]
      if (key !== null && key !== '' && !out.has(String(key))) out.set(String(key), String(row.n ?? ''))
    })
  }
  return out
}

function readAccounts(db: Database, table: string | null): Account[] {
  if (!table) return []
  const cols = tableColumns(db, table)
  const nameCol = firstPresent(ASSET_NAME_COLS, cols)
  if (!nameCol) return []
  const balanceCol = firstPresent(BALANCE_COLS, cols)
  const delCol = firstPresent(IS_DEL_COLS, cols)
  const select = [
    `${q(nameCol)} AS n`,
    balanceCol ? `${q(balanceCol)} AS b` : 'NULL AS b',
    delCol ? `${q(delCol)} AS d` : 'NULL AS d',
  ]
  const out: Account[] = []
  for (const row of rows(db, `SELECT ${select.join(', ')} FROM ${q(table)}`)) {
    if (delCol && isDeleted(row.d)) continue
    out.push({ name: String(row.n ?? ''), balance: optionalBalance(row.b) })
  }
  return out
}

function readCurrencies(db: Database, table: string | null): Currency[] {
  if (!table) return []
  const cols = tableColumns(db, table)
  const isoCol = firstPresent(CURRENCY_ISO_COLS, cols)
  const symbolCol = firstPresent(CURRENCY_SYMBOL_COLS, cols)
  if (!isoCol && !symbolCol) return []
  const nameCol = firstPresent(NAME_COLS, cols)
  const mainCol = firstPresent(CURRENCY_MAIN_COLS, cols)
  const delCol = firstPresent(IS_DEL_COLS, cols)
  const select = [
    isoCol ? `${q(isoCol)} AS iso` : "'' AS iso",
    symbolCol ? `${q(symbolCol)} AS sym` : "'' AS sym",
    nameCol ? `${q(nameCol)} AS nm` : "'' AS nm",
    mainCol ? `${q(mainCol)} AS mn` : '0 AS mn',
    delCol ? `${q(delCol)} AS d` : 'NULL AS d',
  ]
  const out: Currency[] = []
  for (const row of rows(db, `SELECT ${select.join(', ')} FROM ${q(table)}`)) {
    if (delCol && isDeleted(row.d)) continue
    out.push({
      iso: String(row.iso ?? ''),
      symbol: String(row.sym ?? ''),
      name: String(row.nm ?? ''),
      isMain: toNumber(row.mn) !== 0,
    })
  }
  return out
}

/** Pick the main currency (flagged as main, else the first one). */
export function mainCurrency(currencies: Currency[]): Currency | null {
  return currencies.find((c) => c.isMain) ?? currencies[0] ?? null
}

const fingerprint = (t: Omit<Transaction, 'id'>): string =>
  [t.date, t.kind, t.amount, t.category, t.account ?? '', t.toAccount ?? '', t.memo].join('|')

/** Parse an opened Money Manager SQLite database. */
export function parseDatabase(db: Database, typeMap: Record<number, Kind> = DEFAULT_TYPE_MAP): ParsedBackup {
  const tables = listTables(db)
  const txnTable = firstPresent(TXN_TABLE_CANDIDATES, tables)
  if (!txnTable) throw new Error(`No transaction table found (tables: ${tables.join(', ') || 'none'}).`)
  const cols = tableColumns(db, txnTable)
  const amount = firstPresent(AMOUNT_COLS, cols)
  const dateCol = firstPresent(DATE_COLS, cols)
  if (!amount || !dateCol) throw new Error(`Missing amount/date columns in ${txnTable}.`)
  const pick = (options: string[], alias: string): string => {
    const col = firstPresent(options, cols)
    return col ? `${q(col)} AS ${alias}` : `NULL AS ${alias}`
  }
  const uidCol = firstPresent(UID_COLS, cols)
  const select = [
    `${q(amount)} AS amt`,
    `${q(dateCol)} AS dt`,
    pick(TYPE_COLS, 'ty'),
    pick(CATFK_COLS, 'cat'),
    pick(CATNAME_COLS, 'catname'),
    pick(ASSETFK_COLS, 'asset'),
    pick(ASSETTOFK_COLS, 'toasset'),
    pick(MEMO_COLS, 'memo'),
    pick(IS_DEL_COLS, 'isdel'),
    uidCol ? `${q(uidCol)} AS uid` : 'NULL AS uid',
  ]
  const categoryTable = firstPresent(CATEGORY_TABLE_CANDIDATES, tables)
  const assetTable = firstPresent(ASSET_TABLE_CANDIDATES, tables)
  const currencyTable = firstPresent(CURRENCY_TABLE_CANDIDATES, tables)
  const categories = nameMap(db, categoryTable, NAME_COLS)
  const accountNames = nameMap(db, assetTable, ASSET_NAME_COLS)

  const transactions: Transaction[] = []
  const deletedIds: string[] = []
  const seen = new Map<string, number>()
  for (const row of rows(db, `SELECT ${select.join(', ')} FROM ${q(txnTable)}`)) {
    const uid = row.uid !== null && row.uid !== '' ? String(row.uid) : null
    if (isDeleted(row.isdel)) {
      if (uid) deletedIds.push(`u:${uid}`)
      continue
    }
    const date = parseDate(row.dt)
    if (!date) continue
    const category =
      (row.catname ? String(row.catname) : null) ??
      (row.cat !== null ? categories.get(String(row.cat)) : undefined) ??
      'Uncategorized'
    const base = {
      date,
      amount: Math.abs(toNumber(row.amt)),
      kind: toKind(row.ty, typeMap),
      category: category || 'Uncategorized',
      memo: row.memo === null ? '' : String(row.memo),
      account: row.asset !== null ? (accountNames.get(String(row.asset)) ?? null) : null,
      toAccount: row.toasset !== null ? (accountNames.get(String(row.toasset)) ?? null) : null,
    }
    let id: string
    if (uid) {
      id = `u:${uid}`
    } else {
      // Occurrence index keeps genuine same-day duplicates distinct while still matching across backups.
      const fp = fingerprint(base)
      const n = seen.get(fp) ?? 0
      seen.set(fp, n + 1)
      id = `f:${fp}#${n}`
    }
    transactions.push({ id, ...base })
  }

  const categoryNames = new Set([...categories.values()].filter(Boolean))
  for (const t of transactions) categoryNames.add(t.category)

  return {
    transactions,
    deletedIds,
    accounts: readAccounts(db, assetTable),
    categories: [...categoryNames].sort((a, b) => a.localeCompare(b)),
    currencies: readCurrencies(db, currencyTable),
  }
}

/** Parse a .mmbak (or raw SQLite) file payload. */
export function parseBackup(data: Uint8Array, SQL: SqlJsStatic): ParsedBackup {
  const db = new SQL.Database(extractDatabase(data))
  try {
    db.exec('PRAGMA query_only=ON')
    return parseDatabase(db)
  } finally {
    db.close()
  }
}
