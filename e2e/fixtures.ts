// Shared setup for every browser test: import `test` and `expect` from here, never from @playwright/test.
// It keeps the tests on this machine (nothing reaches chess.com, claude.ai or any other host) and fails a test
// when the page logs an error.
import { test as base, expect } from '@playwright/test'

declare global {
  interface Window {
    /** URLs the app asked to open in a new window, recorded by the window.open stub below. */
    __opened: string[]
  }
}

export interface Guard {
  /** URLs of requests to any host other than 127.0.0.1 and api.chess.com. Each was aborted, none was sent. */
  aborted: string[]
  /** URLs of api.chess.com requests, each answered here with an empty archive list. */
  chessCom: string[]
  /** Console errors and uncaught exceptions from the page and its workers. */
  errors: string[]
}

/** Schemes that never leave the browser, so they are not treated as outside requests. */
const IN_BROWSER = new Set(['data:', 'blob:', 'about:'])

export const test = base.extend<{ guard: Guard }>({
  guard: [
    async ({ context }, use) => {
      const guard: Guard = { aborted: [], chessCom: [], errors: [] }

      // On the context, not the page, so a popup or new tab is covered too.
      await context.route('**/*', async (route) => {
        const url = new URL(route.request().url())
        if (url.hostname === '127.0.0.1' || IN_BROWSER.has(url.protocol)) {
          await route.continue()
        } else if (url.hostname === 'api.chess.com') {
          // The app asks chess.com for the default username's games as soon as it loads.
          guard.chessCom.push(url.href)
          await route.fulfill({
            status: 200,
            contentType: 'application/json',
            headers: { 'access-control-allow-origin': '*' },
            body: JSON.stringify({ archives: [] }),
          })
        } else {
          guard.aborted.push(url.href)
          await route.abort()
        }
      })

      // "Ask Claude" opens claude.ai in a new tab: record the URL instead, so tests can check it.
      await context.addInitScript(() => {
        window.__opened = []
        window.open = (url) => {
          window.__opened.push(String(url ?? ''))
          return null
        }
      })

      context.on('console', (message) => {
        if (message.type() === 'error') guard.errors.push(`console: ${message.text()}`)
      })
      context.on('weberror', (webError) => {
        guard.errors.push(`uncaught: ${webError.error().message}`)
      })

      await use(guard)

      // Checked for every test, so a spec cannot forget to. An aborted request made by a worker logs no console
      // error, so the errors check alone would let it pass.
      expect.soft(guard.aborted, 'requests to outside hosts (aborted, none was sent)').toEqual([])
      expect(guard.errors, 'the page logged errors').toEqual([])
    },
    { auto: true },
  ],
})

export { expect }
