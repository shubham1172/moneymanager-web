import { emptyDataset, type Dataset, type ImportRecord } from './types'

/** Imported data and history stored locally in IndexedDB. Nothing is ever uploaded. */
export interface StoredState {
  dataset: Dataset
  imports: ImportRecord[]
}

export type ThemePreference = 'system' | 'light' | 'dark'

const DB_NAME = 'moneymanager-web'
const STORE = 'kv'
const DATASET_KEY = 'dataset'
const IMPORTS_KEY = 'imports'
const INCOME_COMPARISONS_KEY = 'showIncomeComparisons'
const THEME_KEY = 'moneymanager-web:theme'

export function isThemePreference(value: string): value is ThemePreference {
  return value === 'system' || value === 'light' || value === 'dark'
}

export function loadThemePreference(): ThemePreference {
  const value = localStorage.getItem(THEME_KEY)
  if (value === null) return 'system'
  if (!isThemePreference(value)) throw new Error('Invalid theme setting in browser storage.')
  return value
}

export function saveThemePreference(value: ThemePreference): void {
  localStorage.setItem(THEME_KEY, value)
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1)
    req.onupgradeneeded = () => req.result.createObjectStore(STORE)
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
  })
}

async function withStore<T>(
  mode: IDBTransactionMode,
  fn: (store: IDBObjectStore) => IDBRequest<T> | void,
): Promise<T | undefined> {
  const db = await openDb()
  try {
    return await new Promise<T | undefined>((resolve, reject) => {
      const tx = db.transaction(STORE, mode)
      const req = fn(tx.objectStore(STORE))
      tx.oncomplete = () => resolve(req ? req.result : undefined)
      tx.onerror = () => reject(tx.error)
      tx.onabort = () => reject(tx.error)
    })
  } finally {
    db.close()
  }
}

export async function loadState(): Promise<StoredState> {
  const [dataset, imports] = await Promise.all([
    withStore<Dataset>('readonly', (s) => s.get(DATASET_KEY)),
    withStore<ImportRecord[]>('readonly', (s) => s.get(IMPORTS_KEY)),
  ])
  return { dataset: dataset ?? emptyDataset(), imports: imports ?? [] }
}

export async function saveState(state: StoredState): Promise<void> {
  await withStore('readwrite', (s) => {
    s.put(state.dataset, DATASET_KEY)
    s.put(state.imports, IMPORTS_KEY)
  })
}

export async function loadIncomeComparisons(): Promise<boolean> {
  const value = await withStore<unknown>('readonly', (s) => s.get(INCOME_COMPARISONS_KEY))
  if (value === undefined) return false
  if (typeof value !== 'boolean') throw new Error('Invalid income comparison setting in browser storage.')
  return value
}

export async function saveIncomeComparisons(show: boolean): Promise<void> {
  await withStore('readwrite', (s) => {
    s.put(show, INCOME_COMPARISONS_KEY)
  })
}

export async function clearState(): Promise<void> {
  await withStore('readwrite', (s) => {
    s.delete(DATASET_KEY)
    s.delete(IMPORTS_KEY)
  })
}
