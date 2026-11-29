# moneymanager-web

Web app for your Realbyte Money Manager `.mmbak` backups.

A private, read-only viewer and analytics dashboard that runs entirely in your browser. It is a
browser port of [moneymanager-parser](https://github.com/shubham1172/moneymanager-parser): a `.mmbak`
export is a ZIP-wrapped SQLite database, which is unzipped in memory and read with
[sql.js](https://github.com/sql-js/sql.js) (SQLite compiled to WebAssembly). **Nothing is uploaded** —
parsed data is stored locally in IndexedDB.

## Features

- **Import** one or many `.mmbak` (or raw SQLite) backups via drag-and-drop or file picker.
  - Backups are **combined automatically**: rows are matched by the backup's transaction `uid`
    (or a content fingerprint for schemas without one), so overlapping backups never create
    duplicates. The newest backup (by file modification time) always wins for edited rows and
    soft-deleted rows (`IS_DEL`), whatever order files are imported in — re-importing an older
    backup never reverts an edit or brings back a deleted transaction.
  - **Import history** with per-file stats (new / updated / unchanged / removed / outdated, date coverage,
    size, SHA-256) and a **last import** summary.
  - Clear imported data and history at any time; the display preference is kept.
- **Overview**: recorded expenses and income, average monthly/daily spend, monthly spending,
  expense breakdown by category, biggest expenses, recorded income sources, and account expenses.
  Account balances are shown only when provided by the backup; they may still omit unrecorded income.
  Re-import older backups if missing balances were previously displayed as zero.
- **Transactions**: full-text search (memo, category, account), date range and presets (this month,
  last 3/6/12 months, YTD, …), type, multi-select categories and accounts, amount range, sortable
  columns, pagination and CSV export of the filtered set.
- **Analytics**: group by day / week / month / year / category / account / day of week and chart
  expenses, recorded income or counts; category spending trends over time; month-vs-month category
  comparison. Click any chart bar, category or table row to drill into the matching transactions.
- **Appearance**: choose light, dark or system theme. The preference stays on this browser, including
  when imported data and history are cleared.

Income does not have to be recorded consistently. Net, savings rate and income-vs-expense
comparisons are hidden by default. **Show income comparisons** makes them available across the
app, but they use only recorded transactions and are not necessarily actual savings or balances.
Periods without any recorded income show `—` rather than assuming income was zero. The choice is
stored locally in the browser.

Parsing mirrors moneymanager-parser: schema aliases across app versions, soft-deleted rows excluded,
account names from `NIC_NAME`, transfers via `toAssetUid`, main currency from the `CURRENCY` table
(amounts are not converted between currencies), and decompression-bomb guards on the archive.

## Development

Requires Node.js 22+.

```bash
npm install
npm run dev        # start the dev server
npm test           # unit tests (vitest)
npm run lint       # oxlint
npm run build      # type-check and build to dist/
npm run preview    # serve the production build with the same security headers as Netlify
npm run samples    # write synthetic .mmbak backups to samples/
```

### Testing end to end locally

```bash
npm run samples                    # generates samples/*.mmbak
npm run build && npm run preview   # http://localhost:4173, production build + Netlify CSP
```

Then, in the browser:

1. **Import** `samples/MoneyManager-2026-06-30.mmbak` → 140 new transactions (Jan–Jun 2026).
2. Import `MoneyManager-2026-11-28.mmbak` and `not-a-backup.mmbak` together → 116 new, 1 updated,
   138 unchanged, 1 removed (255 stored); the broken file is reported without stopping the batch.
3. Re-import the June backup → nothing changes (2 rows reported as outdated); the history flags it
   as the same file imported more than once.
4. Reload the page: data persists (IndexedDB). Explore **Overview**, **Transactions** (search
   "edited" finds the edited row) and **Analytics**; click chart bars to drill down.
5. **Clear all data** on the Import page resets everything.

Then try your own export from Money Manager (Settings → Backup → Export to file).
Common backup, database, CSV export and `.env` files are ignored by Git to reduce accidental
publication. This does not protect files that are already tracked or use different extensions.

## Deploying to Netlify (free)

The repository includes a [`netlify.toml`](netlify.toml) that builds the app (`npm ci && npm test &&
npm run build`), publishes `dist/`, adds an SPA fallback and strict security headers (CSP allowing
only same-origin resources plus `wasm-unsafe-eval` for SQLite/WebAssembly).

1. Sign in to [Netlify](https://app.netlify.com/) and choose **Add new site → Import an existing project**.
2. Pick GitHub and select this repository. Build settings are read from `netlify.toml` — no changes needed.
3. Click **Deploy**. Every push to the default branch redeploys, and pull requests get deploy previews.

Alternatively, with the [Netlify CLI](https://docs.netlify.com/cli/get-started/):

```bash
npx netlify-cli deploy --build          # draft deploy
npx netlify-cli deploy --build --prod   # production deploy
```

## License

MIT
