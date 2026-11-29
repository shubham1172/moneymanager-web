import { describe, expect, it } from 'vitest'
import { importBackups } from '../importer'
import { mergeBackup } from '../merge'
import { parseBackup } from '../parser'
import { emptyDataset } from '../types'
import { buildMmbak, getSql, realisticSpec, sampleSpec } from './fixtures'

describe('mergeBackup', () => {
  it('does not duplicate transactions when the same backup is imported twice', async () => {
    const SQL = await getSql()
    const parsed = parseBackup(await buildMmbak(sampleSpec()), SQL)
    const first = mergeBackup(emptyDataset(), parsed, 1)
    expect(first.stats).toEqual({ added: 7, updated: 0, unchanged: 0, removed: 0, outdated: 0 })
    const second = mergeBackup(first.dataset, parsed, 1)
    expect(second.stats).toEqual({ added: 0, updated: 0, unchanged: 7, removed: 0, outdated: 0 })
    expect(second.dataset.transactions).toHaveLength(7)
    // Newest first.
    expect(second.dataset.transactions[0].date).toBe('2026-03-10')
  })

  it('combines overlapping backups, applies edits and soft deletes from the newer one', async () => {
    const SQL = await getSql()
    const older = parseBackup(await buildMmbak(realisticSpec()), SQL)
    const newer = parseBackup(
      await buildMmbak(
        realisticSpec([
          ['t1', '110', '2026-03-02 10:00:00', '1', '1', 'a1', null, 'groceries (edited)', 0],
          ['t2', '3000', '2026-03-01 09:00:00', '0', '2', 'a1', null, 'paycheck', 1],
          ['t3', '500', '2026-03-03 12:00:00', '3', null, 'a1', 'a2', 'move to savings', 0],
          ['t5', '20', '2026-04-01 12:00:00', '1', '1', 'a1', null, 'new coffee', 0],
        ]),
      ),
      SQL,
    )
    const a = mergeBackup(emptyDataset(), older, 1000)
    const b = mergeBackup(a.dataset, newer, 2000)
    expect(b.stats).toEqual({ added: 1, updated: 1, unchanged: 1, removed: 1, outdated: 0 })
    expect(b.dataset.transactions.map((t) => t.id)).toEqual(['u:t5', 'u:t3', 'u:t1'])
    expect(b.dataset.transactions.find((t) => t.id === 'u:t1')!.amount).toBe(110)
  })

  it('keeps the newest backup authoritative when an older one is imported afterwards', async () => {
    const SQL = await getSql()
    const older = parseBackup(await buildMmbak(realisticSpec()), SQL)
    const newer = parseBackup(
      await buildMmbak(
        realisticSpec([
          ['t1', '110', '2026-03-02 10:00:00', '1', '1', 'a1', null, 'groceries (edited)', 0],
          ['t2', '3000', '2026-03-01 09:00:00', '0', '2', 'a1', null, 'paycheck', 1],
          ['t3', '500', '2026-03-03 12:00:00', '3', null, 'a1', 'a2', 'move to savings', 0],
        ]),
      ),
      SQL,
    )
    const a = mergeBackup(emptyDataset(), newer, 2000)
    const b = mergeBackup(a.dataset, older, 1000)
    expect(b.stats).toEqual({ added: 0, updated: 0, unchanged: 1, removed: 0, outdated: 2 })
    expect(b.dataset.transactions.map((t) => t.id)).toEqual(['u:t3', 'u:t1'])
    expect(b.dataset.transactions.find((t) => t.id === 'u:t1')!.amount).toBe(110)
    // A still newer backup may bring the deleted row back.
    const c = mergeBackup(b.dataset, older, 3000)
    expect(c.stats).toMatchObject({ added: 1, updated: 1, outdated: 0 })
    expect(c.dataset.transactions.find((t) => t.id === 'u:t1')!.amount).toBe(100)
  })

  it('unions accounts, categories and currencies across different backups', async () => {
    const SQL = await getSql()
    const a = mergeBackup(emptyDataset(), parseBackup(await buildMmbak(sampleSpec()), SQL), 1)
    const b = mergeBackup(a.dataset, parseBackup(await buildMmbak(realisticSpec()), SQL), 2)
    expect(b.dataset.accounts.map((x) => x.name)).toEqual(['Bank', 'Cash', 'Checking', 'Savings'])
    expect(b.dataset.categories).toContain('Transport')
    expect(b.dataset.transactions).toHaveLength(10)
    expect(b.dataset.currencies.filter((c) => c.isMain).map((c) => c.iso)).toEqual(['USD'])
  })
})

describe('importBackups', () => {
  it('records import history, applies files oldest first and reports bad files', async () => {
    const SQL = await getSql()
    const older = await buildMmbak(realisticSpec())
    const newer = await buildMmbak(
      realisticSpec([['t1', '999', '2026-03-02 10:00:00', '1', '1', 'a1', null, 'groceries', 0]]),
    )
    const outcome = await importBackups(
      [
        { name: 'new.mmbak', size: newer.length, lastModified: 2000, bytes: newer },
        { name: 'bad.mmbak', size: 3, lastModified: 1500, bytes: new Uint8Array([1, 2, 3]) },
        { name: 'old.mmbak', size: older.length, lastModified: 1000, bytes: older },
      ],
      { dataset: emptyDataset(), imports: [] },
      SQL,
    )
    expect(outcome.errors.map((e) => e.fileName)).toEqual(['bad.mmbak'])
    expect(outcome.state.imports.map((r) => r.fileName)).toEqual(['new.mmbak', 'old.mmbak'])
    expect(outcome.state.imports[0]).toMatchObject({ added: 0, updated: 1, unchanged: 0, totalAfter: 3 })
    expect(outcome.state.imports[1]).toMatchObject({
      added: 3,
      parsed: 3,
      dateMin: '2026-03-01',
      dateMax: '2026-03-03',
    })
    expect(outcome.state.imports[0].hash).toMatch(/^[0-9a-f]{64}$/)
    expect(outcome.state.dataset.transactions.find((t) => t.id === 'u:t1')!.amount).toBe(999)
  })
})
