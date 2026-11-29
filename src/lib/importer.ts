import { mergeBackup } from './merge'
import { parseBackup } from './parser'
import type { StoredState } from './storage'
import type { SqlJsStatic } from 'sql.js'
import type { ImportRecord } from './types'

export interface ImportInput {
  name: string
  size: number
  lastModified: number
  bytes: Uint8Array
}

export interface ImportOutcome {
  state: StoredState
  records: ImportRecord[]
  errors: { fileName: string; message: string }[]
}

async function sha256(bytes: Uint8Array): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', bytes as Uint8Array<ArrayBuffer>)
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('')
}

const newId = (): string =>
  typeof crypto.randomUUID === 'function' ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`

/**
 * Import one or more backups into the stored state. A backup's modification time decides which version
 * of a transaction wins, so the newest backup wins even if it was imported before an older one.
 */
export async function importBackups(
  inputs: ImportInput[],
  state: StoredState,
  SQL: SqlJsStatic,
  now: () => Date = () => new Date(),
): Promise<ImportOutcome> {
  let { dataset } = state
  const records: ImportRecord[] = []
  const errors: ImportOutcome['errors'] = []
  for (const input of [...inputs].sort((a, b) => a.lastModified - b.lastModified)) {
    try {
      const parsed = parseBackup(input.bytes, SQL)
      const merged = mergeBackup(dataset, parsed, input.lastModified)
      dataset = merged.dataset
      const dates = parsed.transactions.map((t) => t.date).sort()
      records.push({
        id: newId(),
        fileName: input.name,
        fileSize: input.size,
        hash: await sha256(input.bytes),
        importedAt: now().toISOString(),
        parsed: parsed.transactions.length,
        ...merged.stats,
        dateMin: dates[0] ?? null,
        dateMax: dates[dates.length - 1] ?? null,
        totalAfter: dataset.transactions.length,
      })
    } catch (err) {
      errors.push({ fileName: input.name, message: err instanceof Error ? err.message : String(err) })
    }
  }
  // History is kept most recent first.
  const newest = [...records].reverse()
  return { state: { dataset, imports: [...newest, ...state.imports] }, records: newest, errors }
}
