import { describe, expect, it } from 'vitest'
import { zipSync } from 'fflate'
import { extractDatabase, mainCurrency, parseBackup, parseDate, toKind } from '../parser'
import { buildMmbak, getSql, realisticSpec, sampleSpec } from './fixtures'

describe('parseDate', () => {
  it('handles the date encodings used by Money Manager', () => {
    expect(parseDate('2026-01-03')).toBe('2026-01-03')
    expect(parseDate('2026/01/03 10:11:12')).toBe('2026-01-03')
    expect(parseDate('20260103')).toBe('2026-01-03')
    const ms = new Date(2026, 0, 3, 12).getTime()
    expect(parseDate(ms)).toBe('2026-01-03')
    expect(parseDate(String(Math.floor(ms / 1000)))).toBe('2026-01-03')
    expect(parseDate('')).toBeNull()
    expect(parseDate('nope')).toBeNull()
    expect(parseDate('2026-02-30')).toBeNull()
    expect(parseDate(42)).toBeNull()
  })
})

describe('toKind', () => {
  it('maps numeric and string transaction types', () => {
    expect(toKind('0')).toBe('income')
    expect(toKind(1)).toBe('expense')
    expect(toKind('3')).toBe('transfer')
    expect(toKind('7')).toBe('expense')
    expect(toKind('Income')).toBe('income')
    expect(toKind(null)).toBe('expense')
  })
})

describe('parseBackup', () => {
  it('parses a zipped backup with category names, accounts and currencies', async () => {
    const SQL = await getSql()
    const parsed = parseBackup(await buildMmbak(sampleSpec()), SQL)
    expect(parsed.transactions).toHaveLength(7)
    const coffee = parsed.transactions.find((t) => t.memo === 'test coffee')!
    expect(coffee).toMatchObject({ amount: 120.5, kind: 'expense', category: 'Food', account: 'Cash', date: '2026-03-10' })
    expect(parsed.transactions.find((t) => t.memo === 'test train')!.category).toBe('Transit')
    expect(parsed.transactions.find((t) => t.memo === 'test salary')!.kind).toBe('income')
    expect(parsed.transactions.find((t) => t.memo === 'test transfer')!.kind).toBe('transfer')
    expect(parsed.categories).toEqual(['Food', 'Salary', 'Transit', 'Transport'])
    expect(parsed.accounts).toEqual([
      { name: 'Cash', balance: 1000 },
      { name: 'Bank', balance: 2500 },
    ])
    expect(mainCurrency(parsed.currencies)?.iso).toBe('USD')
    expect(parsed.transactions.every((t) => t.id.startsWith('f:'))).toBe(true)
  })

  it('handles realistic schema: uids, soft deletes, NIC_NAME accounts, transfers', async () => {
    const SQL = await getSql()
    const parsed = parseBackup(await buildMmbak(realisticSpec()), SQL)
    expect(parsed.transactions.map((t) => t.id).sort()).toEqual(['u:t1', 'u:t2', 'u:t3'])
    expect(parsed.deletedIds).toEqual(['u:t4'])
    expect(parsed.accounts).toEqual([
      { name: 'Checking', balance: null },
      { name: 'Savings', balance: null },
    ])
    expect(parsed.transactions.find((t) => t.id === 'u:t3')).toMatchObject({
      kind: 'transfer',
      account: 'Checking',
      toAccount: 'Savings',
    })
    expect(parsed.categories).not.toContain('GoneCategory')
    expect(parsed.currencies.map((c) => c.iso)).toEqual(['USD'])
  })

  it('distinguishes missing account balances from an explicit zero', async () => {
    const SQL = await getSql()
    const spec = sampleSpec()
    spec.inserts[1].rows = [
      ['a1', 'Missing', null],
      ['a2', 'Blank', '  '],
      ['a3', 'Invalid', 'not a number'],
      ['a4', 'Zero', '0'],
      ['a5', 'Known', '12.5'],
    ]
    const parsed = parseBackup(await buildMmbak(spec), SQL)
    expect(parsed.accounts).toEqual([
      { name: 'Missing', balance: null },
      { name: 'Blank', balance: null },
      { name: 'Invalid', balance: null },
      { name: 'Zero', balance: 0 },
      { name: 'Known', balance: 12.5 },
    ])
  })

  it('accepts raw SQLite files and alternate lowercase schemas', async () => {
    const SQL = await getSql()
    const raw = await buildMmbak(
      {
        schema: `
          CREATE TABLE category (id TEXT, name TEXT);
          CREATE TABLE assets (id TEXT, name TEXT, balance TEXT);
          CREATE TABLE inoutcome (amount TEXT, date TEXT, type TEXT, category_id TEXT, account_id TEXT, memo TEXT);`,
        inserts: [
          { table: 'category', rows: [['10', 'Food']] },
          { table: 'assets', rows: [['20', 'Wallet', '42']] },
          { table: 'inoutcome', rows: [['12', '20260103', 'expense', '10', '20', 'test snack']] },
        ],
      },
      false,
    )
    const parsed = parseBackup(raw, SQL)
    expect(parsed.transactions[0]).toMatchObject({ amount: 12, date: '2026-01-03', category: 'Food', account: 'Wallet' })
    expect(parsed.accounts).toEqual([{ name: 'Wallet', balance: 42 }])
  })

  it('keeps genuine duplicate rows distinct', async () => {
    const SQL = await getSql()
    const spec = sampleSpec()
    spec.inserts[3].rows.push(['120.50', '2026-03-10', '', '1', '1', null, 'a1', 'test coffee'])
    const parsed = parseBackup(await buildMmbak(spec), SQL)
    const ids = parsed.transactions.filter((t) => t.memo === 'test coffee').map((t) => t.id)
    expect(ids).toHaveLength(2)
    expect(new Set(ids).size).toBe(2)
  })

  it('rejects non-backup files', async () => {
    const SQL = await getSql()
    expect(() => parseBackup(new TextEncoder().encode('hello world, not a backup'), SQL)).toThrow(/Not a Money Manager backup/)
    expect(() => extractDatabase(zipSync({}))).toThrow()
    const noTxn = await buildMmbak({ schema: 'CREATE TABLE foo (a TEXT);', inserts: [] })
    expect(() => parseBackup(noTxn, SQL)).toThrow(/No transaction table/)
  })
})
