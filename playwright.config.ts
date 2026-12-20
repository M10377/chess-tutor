import { defineConfig } from '@playwright/test'

// Browser tests drive the production build, served by vite preview on this machine only.
// Set E2E_PORT if 47317 is taken: --strictPort makes a clash fail loudly instead of testing whatever is there.
const PORT = Number(process.env.E2E_PORT ?? 47317)
const baseURL = `http://127.0.0.1:${PORT}`

export default defineConfig({
  testDir: 'e2e',
  reporter: [['list']],
  // One at a time: each test runs Stockfish searches, which would only slow each other down in parallel.
  workers: 1,
  retries: 0,
  forbidOnly: true,
  // Room for a full game review (specs wait up to 60 s for it) on a slow machine.
  timeout: 90_000,
  use: { headless: true, baseURL },
  projects: [{ name: 'chromium', use: { browserName: 'chromium' } }],
  webServer: {
    command: `npm run build && npx vite preview --host 127.0.0.1 --port ${PORT} --strictPort`,
    url: baseURL,
    reuseExistingServer: false,
    timeout: 180_000,
  },
})
