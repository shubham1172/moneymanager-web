// Generates synthetic Money Manager backups in samples/ for trying the app end to end.
// Two overlapping exports (June and November) exercise merging: the later one adds new months,
// edits one transaction and soft-deletes another. A corrupt file exercises per-file error reporting.
import { mkdirSync, utimesSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { zipSync } from 'fflate'
import initSqlJs from 'sql.js'

const OUT = 'samples'

const SCHEMA = `
  CREATE TABLE ZCATEGORY (uid TEXT, NAME TEXT, TYPE INTEGER, IS_DEL INTEGER);
  CREATE TABLE ASSETS (uid TEXT, NIC_NAME TEXT, IS_DEL INTEGER);
  CREATE TABLE CURRENCY (uid TEXT, ISO TEXT, SYMBOL TEXT, NAME TEXT, IS_MAIN_CURRENCY INTEGER, IS_DEL INTEGER);
  CREATE TABLE INOUTCOME (
    uid TEXT, ZDATE TEXT, WDATE TEXT, ZCONTENT TEXT, ctgUid TEXT, ZMONEY TEXT,
    DO_TYPE TEXT, assetUid TEXT, toAssetUid TEXT, IS_DEL INTEGER
  );`

const CATEGORIES = [
  ['c1', 'Food', 1], ['c2', 'Groceries', 1], ['c3', 'Transport', 1], ['c4', 'Rent', 1],
  ['c5', 'Utilities', 1], ['c6', 'Shopping', 1], ['c7', 'Entertainment', 1], ['c8', 'Health', 1],
  ['c9', 'Salary', 0], ['c10', 'Interest', 0],
]
const ACCOUNTS = [['a1', 'Cash'], ['a2', 'Bank'], ['a3', 'Credit Card'], ['a4', 'Savings']]
const CURRENCIES = [['cur1', 'INR', '₹', 'Indian Rupee', 1, 0], ['cur2', 'USD', '$', 'US Dollar', 0, 0]]

// Deterministic PRNG so every run produces identical files.
let seed = 42
const rand = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648
const pick = (list) => list[Math.floor(rand() * list.length)]
const between = (lo, hi) => Math.round(lo + rand() * (hi - lo))

const EXPENSES = [
  ['c1', 'a1', 150, 900, ['Lunch', 'Dinner out', 'Coffee', 'Snacks']],
  ['c2', 'a2', 400, 3500, ['Weekly groceries', 'Vegetables', 'Supermarket']],
  ['c3', 'a1', 60, 600, ['Metro', 'Cab', 'Fuel']],
  ['c6', 'a3', 500, 6000, ['Clothes', 'Electronics', 'Home decor']],
  ['c7', 'a3', 200, 2500, ['Movie', 'Concert', 'Streaming']],
  ['c8', 'a2', 300, 4000, ['Pharmacy', 'Doctor visit']],
]

function buildTransactions(lastMonth) {
  seed = 42
  const rows = []
  let n = 0
  const add = (date, memo, ctg, amount, type, asset, toAsset = null) => {
    const [y, m, d] = date.split('-').map(Number)
    rows.push([`t${++n}`, String(Date.UTC(y, m - 1, d, 12)), date, memo, ctg, String(amount), String(type), asset, toAsset, 0])
  }
  for (let month = 1; month <= lastMonth; month++) {
    const mm = String(month).padStart(2, '0')
    add(`2026-${mm}-01`, 'Monthly salary', 'c9', 85000, 0, 'a2')
    add(`2026-${mm}-03`, 'House rent', 'c4', 25000, 1, 'a2')
    add(`2026-${mm}-05`, 'Electricity & internet', 'c5', between(2500, 4500), 1, 'a2')
    add(`2026-${mm}-07`, 'Move to savings', null, 15000, 3, 'a2', 'a4')
    add(`2026-${mm}-20`, 'Card bill payment', null, between(5000, 12000), 3, 'a2', 'a3')
    if (month % 3 === 0) add(`2026-${mm}-28`, 'Savings interest', 'c10', between(800, 1500), 0, 'a4')
    for (let i = 0; i < 18; i++) {
      const [ctg, asset, lo, hi, memos] = pick(EXPENSES)
      add(`2026-${mm}-${String(between(1, 28)).padStart(2, '0')}`, pick(memos), ctg, between(lo, hi), 1, asset)
    }
  }
  return rows
}

function writeBackup(SQL, fileName, txns, mtime) {
  const db = new SQL.Database()
  db.exec(SCHEMA)
  const insert = (table, rows) => {
    for (const row of rows) db.run(`INSERT INTO ${table} VALUES (${row.map(() => '?').join(', ')})`, row)
  }
  insert('ZCATEGORY', CATEGORIES.map((c) => [...c, 0]))
  insert('ASSETS', ACCOUNTS.map((a) => [...a, 0]))
  insert('CURRENCY', CURRENCIES)
  insert('INOUTCOME', txns)
  const path = join(OUT, fileName)
  writeFileSync(path, zipSync({ 'money.sqlite': db.export() }))
  db.close()
  // Browsers expose the file mtime as File.lastModified, which the importer uses to order backups.
  utimesSync(path, mtime, mtime)
  return path
}

const SQL = await initSqlJs()
mkdirSync(OUT, { recursive: true })

const june = buildTransactions(6)
const november = buildTransactions(11)
// The later backup edits a June expense and soft-deletes a March one.
const isVariableExpense = (r, month) => r[2].startsWith(`2026-${month}`) && r[6] === '1' && r[4] !== 'c4'
const edited = november.find((r) => isVariableExpense(r, '06'))
edited[5] = String(Number(edited[5]) + 111)
edited[3] = `${edited[3]} (edited)`
november.find((r) => isVariableExpense(r, '03'))[9] = 1

const broken = join(OUT, 'not-a-backup.mmbak')
writeFileSync(broken, 'this is not a Money Manager backup\n')
const files = [
  writeBackup(SQL, 'MoneyManager-2026-06-30.mmbak', june, new Date('2026-06-30T20:00:00Z')),
  writeBackup(SQL, 'MoneyManager-2026-11-28.mmbak', november, new Date('2026-11-28T20:00:00Z')),
  broken,
]

console.log(`Wrote ${files.length} files to ${OUT}/:`)
for (const f of files) console.log(`  ${f}`)
console.log(`June backup: ${june.length} transactions; November backup: ${november.length} (1 edited, 1 soft-deleted).`)
