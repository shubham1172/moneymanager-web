import { zipSync } from 'fflate'
import initSqlJs, { type SqlJsStatic } from 'sql.js'

let sql: Promise<SqlJsStatic> | null = null
export const getSql = (): Promise<SqlJsStatic> => (sql ??= initSqlJs())

type Value = string | number | null

export interface FixtureSpec {
  schema: string
  inserts: { table: string; rows: Value[][] }[]
}

/** Build a synthetic .mmbak (ZIP-wrapped SQLite) in memory. */
export async function buildMmbak(spec: FixtureSpec, zip = true): Promise<Uint8Array> {
  const SQL = await getSql()
  const db = new SQL.Database()
  db.exec(spec.schema)
  for (const { table, rows } of spec.inserts) {
    for (const row of rows) {
      db.run(`INSERT INTO ${table} VALUES (${row.map(() => '?').join(', ')})`, row)
    }
  }
  const bytes = db.export()
  db.close()
  return zip ? zipSync({ 'money.sqlite': bytes }) : bytes
}

export const sampleSpec = (): FixtureSpec => ({
  schema: `
    CREATE TABLE ZCATEGORY (uid TEXT, C_UID TEXT, ZNAME TEXT);
    CREATE TABLE ASSETS (uid TEXT, ZNAME TEXT, ZMONEY TEXT);
    CREATE TABLE CURRENCY (uid TEXT, ISO TEXT, SYMBOL TEXT, NAME TEXT, IS_MAIN_CURRENCY INTEGER);
    CREATE TABLE INOUTCOME (
      ZMONEY TEXT, WDATE TEXT, ZDATE TEXT, DO_TYPE TEXT,
      ctgUid TEXT, CATEGORY_NAME TEXT, assetUid TEXT, ZCONTENT TEXT
    );`,
  inserts: [
    { table: 'ZCATEGORY', rows: [['1', 'c1', 'Food'], ['2', 'c2', 'Transport'], ['3', 'c3', 'Salary']] },
    { table: 'ASSETS', rows: [['a1', 'Cash', '1000'], ['a2', 'Bank', '2500']] },
    {
      table: 'CURRENCY',
      rows: [['cur1', 'INR', '₹', 'INR - India', 0], ['cur2', 'USD', '$', 'USD - US Dollar', 1]],
    },
    {
      table: 'INOUTCOME',
      rows: [
        ['120.50', '2026-03-10', '', '1', '1', null, 'a1', 'test coffee'],
        ['80', '2026-03-10', '', '1', '2', 'Transit', 'a1', 'test train'],
        ['2500', '2026-03-01', '', '0', '3', null, 'a2', 'test salary'],
        ['999', '2026-03-05', '', '3', '1', null, 'a1', 'test transfer'],
        ['300', '2026-02-10', '', '1', '1', null, 'a1', 'test groceries'],
        ['2000', '2026-02-01', '', '0', '3', null, 'a2', 'test income'],
        ['45', '2026-01-10', '', '7', '2', null, 'a1', 'test unmapped'],
      ],
    },
  ],
})

export const realisticSpec = (
  txns: Value[][] = [
    ['t1', '100', '2026-03-02 10:00:00', '1', '1', 'a1', null, 'groceries', 0],
    ['t2', '3000', '2026-03-01 09:00:00', '0', '2', 'a1', null, 'paycheck', 0],
    ['t3', '500', '2026-03-03 12:00:00', '3', null, 'a1', 'a2', 'move to savings', 0],
    ['t4', '77', '2026-03-04 08:00:00', '1', '1', 'a1', null, 'deleted expense', 1],
  ],
): FixtureSpec => ({
  schema: `
    CREATE TABLE ZCATEGORY (uid TEXT, NAME TEXT, C_IS_DEL INTEGER);
    CREATE TABLE ASSETS (uid TEXT, NIC_NAME TEXT);
    CREATE TABLE CURRENCY (uid TEXT, ISO TEXT, SYMBOL TEXT, NAME TEXT, IS_MAIN_CURRENCY INTEGER, IS_DEL INTEGER);
    CREATE TABLE INOUTCOME (
      uid TEXT, ZMONEY TEXT, WDATE TEXT, DO_TYPE TEXT, ctgUid TEXT,
      assetUid TEXT, toAssetUid TEXT, ZCONTENT TEXT, IS_DEL INTEGER
    );`,
  inserts: [
    { table: 'ZCATEGORY', rows: [['1', 'Food', 0], ['2', 'Salary', 0], ['9', 'GoneCategory', 1]] },
    { table: 'ASSETS', rows: [['a1', 'Checking'], ['a2', 'Savings']] },
    { table: 'CURRENCY', rows: [['c1', 'USD', '$', 'US Dollar', 1, 0], ['c2', 'EUR', '€', 'Euro', 0, 1]] },
    { table: 'INOUTCOME', rows: txns },
  ],
})
