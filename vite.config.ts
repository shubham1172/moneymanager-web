import { readFileSync } from 'node:fs'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

/**
 * Read the site-wide headers from netlify.toml so `vite preview` serves the production
 * Content-Security-Policy. Only the simple `key = "value"` lines of the `for = "/*"` block are needed.
 */
function netlifyHeaders(): Record<string, string> {
  const toml = readFileSync(new URL('./netlify.toml', import.meta.url), 'utf8')
  const block = toml.split('[[headers]]').find((b) => /^\s*for\s*=\s*"\/\*"/m.test(b))
  const values = block?.split('[headers.values]')[1] ?? ''
  return Object.fromEntries([...values.matchAll(/^\s*([\w-]+)\s*=\s*"([^"]*)"/gm)].map((m) => [m[1], m[2]]))
}

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  preview: { headers: netlifyHeaders() },
})
