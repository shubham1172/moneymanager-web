import type { SqlJsStatic } from 'sql.js'
import wasmUrl from 'sql.js/dist/sql-wasm-browser.wasm?url'

let sqlPromise: Promise<SqlJsStatic> | null = null

/** Lazily load SQLite (WebAssembly), served from this site — no third-party CDN. */
export function loadSql(): Promise<SqlJsStatic> {
  sqlPromise ??= import('sql.js')
    .then(({ default: initSqlJs }) => initSqlJs({ locateFile: () => wasmUrl }))
    .catch((err: unknown) => {
      sqlPromise = null
      throw err
    })
  return sqlPromise
}
