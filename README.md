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
    duplicates. When files are imported together they are applied oldest-first (by file
    modification time); the most recently applied backup wins for edited rows, and rows
    soft-deleted in it (`IS_DEL`) are removed.
  - **Import history** with per-file stats (new / updated / unchanged / removed, date coverage,
    size, SHA-256) and a **last import** summary.
  - Clear all stored data at any time.
- **Overview**: income, expenses, net, savings rate, average monthly/daily spend, income vs expenses
  by month, expense breakdown by category, biggest expenses, income sources, account balances.
- **Transactions**: full-text search (memo, category, account), date range and presets (this month,
  last 3/6/12 months, YTD, …), type, multi-select categories and accounts, amount range, sortable
  columns, pagination and CSV export of the filtered set.
- **Analytics**: group by day / week / month / year / category / account / day of week and chart
  expenses, income, net or counts; category spending trends over time; month-vs-month category
  comparison. Click any chart bar, category or table row to drill into the matching transactions.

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
npm run preview    # serve the production build
```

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
