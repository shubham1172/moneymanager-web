import 'fake-indexeddb/auto'
import { describe, expect, it } from 'vitest'
import { clearState, loadState, saveState } from '../storage'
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
})
