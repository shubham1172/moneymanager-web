import { useRef, useState, type DragEvent } from 'react'
import { formatBytes, formatDateTime } from '../lib/format'
import type { ImportOutcome } from '../lib/importer'
import type { Dataset, ImportRecord } from '../lib/types'
import { Card, Empty, Stat } from './common'

interface Props {
  dataset: Dataset
  imports: ImportRecord[]
  busy: boolean
  lastOutcome: ImportOutcome | null
  onImport: (files: File[]) => void
  onClear: () => void
}

export function ImportPage({ dataset, imports, busy, lastOutcome, onImport, onClear }: Props) {
  const input = useRef<HTMLInputElement>(null)
  const [dragging, setDragging] = useState(false)
  const last = imports[0]
  const dates = dataset.transactions.map((t) => t.date)
  const range = dates.length ? `${dates[dates.length - 1]} → ${dates[0]}` : '—'

  const onDrop = (e: DragEvent) => {
    e.preventDefault()
    setDragging(false)
    if (!busy && e.dataTransfer.files.length) onImport([...e.dataTransfer.files])
  }

  return (
    <div className="page">
      <div className="page-toolbar">
        <h1>Import backups</h1>
      </div>

      <div
        className={`dropzone ${dragging ? 'dragging' : ''} ${busy ? 'busy' : ''}`}
        onDragOver={(e) => {
          e.preventDefault()
          setDragging(true)
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={onDrop}
        onClick={() => !busy && input.current?.click()}
        role="button"
        tabIndex={0}
        onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && !busy && input.current?.click()}
      >
        <input
          ref={input}
          type="file"
          accept=".mmbak,.sqlite,.db"
          multiple
          hidden
          data-testid="file-input"
          onChange={(e) => {
            const files = [...(e.target.files ?? [])]
            e.target.value = ''
            if (files.length) onImport(files)
          }}
        />
        <div className="dropzone-icon" aria-hidden>⤓</div>
        <strong>{busy ? 'Importing…' : 'Drop .mmbak backups here, or click to choose files'}</strong>
        <p className="muted">
          Export a backup from Money Manager (Settings → Backup → Export to file). You can import several backups at
          once or over time — they are combined automatically and duplicates are skipped. Files are processed entirely in
          your browser and stored locally (IndexedDB); nothing is uploaded.
        </p>
      </div>

      {lastOutcome && (
        <div className={`notice ${lastOutcome.errors.length ? 'error' : 'success'}`} role="status">
          {lastOutcome.records.map((r) => (
            <div key={r.id}>
              ✓ <strong>{r.fileName}</strong>: {r.parsed} transactions read — {r.added} new, {r.updated} updated, {r.unchanged} already present
              {r.removed ? `, ${r.removed} removed` : ''}
              {r.outdated ? `, ${r.outdated} skipped (a newer backup was already imported)` : ''}.
            </div>
          ))}
          {lastOutcome.errors.map((e) => (
            <div key={e.fileName}>
              ✗ <strong>{e.fileName}</strong>: {e.message}
            </div>
          ))}
        </div>
      )}

      <div className="grid two">
        <Card title="Last import">
          {last ? (
            <div className="stats compact">
              <Stat label="File" value={<span className="break">{last.fileName}</span>} hint={formatBytes(last.fileSize)} />
              <Stat label="Imported" value={formatDateTime(last.importedAt)} />
              <Stat label="Result" value={`+${last.added} new`} hint={`${last.updated} updated · ${last.unchanged} unchanged${last.removed ? ` · ${last.removed} removed` : ''}${last.outdated ? ` · ${last.outdated} outdated` : ''}`} />
              <Stat label="Covers" value={last.dateMin ? `${last.dateMin} → ${last.dateMax}` : '—'} hint={`${last.parsed} transactions in file`} />
            </div>
          ) : (
            <Empty>Nothing imported yet.</Empty>
          )}
        </Card>
        <Card
          title="Stored data"
          actions={
            dataset.transactions.length > 0 && (
              <button
                type="button"
                className="danger"
                onClick={() => {
                  if (window.confirm('Delete all imported data and import history from this browser?')) onClear()
                }}
              >
                Clear all data
              </button>
            )
          }
        >
          <div className="stats compact">
            <Stat label="Transactions" value={dataset.transactions.length.toLocaleString()} hint={range} />
            <Stat label="Accounts" value={dataset.accounts.length} />
            <Stat label="Categories" value={dataset.categories.length} />
            <Stat label="Backups imported" value={imports.length} />
          </div>
        </Card>
      </div>

      <Card title="Import history">
        {imports.length === 0 ? (
          <Empty>Your imports will be listed here.</Empty>
        ) : (
          <div className="table-scroll">
            <table className="table compact">
              <thead>
                <tr>
                  <th>Imported</th>
                  <th>File</th>
                  <th>Covers</th>
                  <th className="num">In file</th>
                  <th className="num">New</th>
                  <th className="num">Updated</th>
                  <th className="num">Unchanged</th>
                  <th className="num">Removed</th>
                  <th className="num" title="Skipped because a newer backup was already imported">Outdated</th>
                  <th className="num">Total after</th>
                </tr>
              </thead>
              <tbody>
                {imports.map((r) => (
                  <tr key={r.id}>
                    <td className="nowrap">{formatDateTime(r.importedAt)}</td>
                    <td>
                      <div className="break">{r.fileName}</div>
                      <div className="muted small" title={`SHA-256 ${r.hash}`}>
                        {formatBytes(r.fileSize)} · {r.hash.slice(0, 12)}
                        {imports.some((o) => o !== r && o.hash === r.hash) && ' · same file imported more than once'}
                      </div>
                    </td>
                    <td className="nowrap">{r.dateMin ? `${r.dateMin} → ${r.dateMax}` : '—'}</td>
                    <td className="num">{r.parsed}</td>
                    <td className="num income">{r.added}</td>
                    <td className="num">{r.updated}</td>
                    <td className="num muted">{r.unchanged}</td>
                    <td className="num">{r.removed}</td>
                    <td className="num muted">{r.outdated ?? 0}</td>
                    <td className="num">{r.totalAfter}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  )
}
