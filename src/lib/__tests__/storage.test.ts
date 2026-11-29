import 'fake-indexeddb/auto'
import { describe, expect, it } from 'vitest'
import { clearState, loadIncomeComparisons, loadState, saveIncomeComparisons, saveState } from '../storage'
import { emptyDataset } from '../types'

describe('storage', () => {
  it('persists and clears state in IndexedDB', async () => {
    expect(await loadState()).toEqual({ dataset: emptyDataset(), imports: [] })
    const dataset = { ...emptyDataset(), categories: ['Food'] }
    await saveState({ dataset, imports: [] })
    expect((await loadState()).dataset.categories).toEqual(['Food'])
    await clearState()
    expect((await loadState()).dataset.categories).toEqual([])
  })

  it('keeps the comparison preference when imports are saved or cleared', async () => {
    expect(await loadIncomeComparisons()).toBe(false)
    await saveIncomeComparisons(true)
    await saveState({ dataset: emptyDataset(), imports: [] })
    expect(await loadIncomeComparisons()).toBe(true)
    await clearState()
    expect(await loadIncomeComparisons()).toBe(true)
    await saveIncomeComparisons(false)
    expect(await loadIncomeComparisons()).toBe(false)
  })
})
