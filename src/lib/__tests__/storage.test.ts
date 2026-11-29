import 'fake-indexeddb/auto'
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  clearState,
  loadIncomeComparisons,
  loadState,
  loadThemePreference,
  saveIncomeComparisons,
  saveState,
  saveThemePreference,
} from '../storage'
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

describe('theme preference', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('defaults to the system theme and retains a selected theme when data is cleared', async () => {
    const values = new Map<string, string>()
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => values.get(key) ?? null,
      setItem: (key: string, value: string) => values.set(key, value),
    })

    expect(loadThemePreference()).toBe('system')
    saveThemePreference('light')
    await clearState()
    expect(loadThemePreference()).toBe('light')
    saveThemePreference('dark')
    expect(loadThemePreference()).toBe('dark')
    saveThemePreference('system')
    expect(loadThemePreference()).toBe('system')
  })

  it('rejects an invalid stored theme and reports storage failures', () => {
    vi.stubGlobal('localStorage', {
      getItem: () => 'invalid',
      setItem: () => { throw new Error('Storage unavailable') },
    })

    expect(() => loadThemePreference()).toThrow('Invalid theme setting')
    expect(() => saveThemePreference('light')).toThrow('Storage unavailable')
  })
})
