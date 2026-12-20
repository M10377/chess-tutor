// A retry waits for the engine's three best lines in its position. When that search fails the panel must say so and
// offer to ask again, not stay on "Analyzing this position..." for ever. The failure is made here: a wrapper around
// the page's Worker turns every 3-line search into a worker error while window.__failLines is set.
import { readFileSync } from 'node:fs'
import { expect, test } from './fixtures.ts'

declare global {
  interface Window {
    __failLines: boolean
  }
}

const fixtures = JSON.parse(
  readFileSync(new URL('../docs/benchmark/fixtures/fixtures.json', import.meta.url), 'utf8'),
) as { games: { id: string; pgn: string }[] }
const G1_PGN = fixtures.games.find((g) => g.id === 'G1')?.pgn
if (!G1_PGN) throw new Error('docs/benchmark/fixtures/fixtures.json has no game G1')

test('a failed search for the lines shows an error and Try again asks again', async ({ page, guard }) => {
  // The full review runs first, and the review pass shares the page with other work on a busy machine.
  test.setTimeout(180_000)
  await page.addInitScript(() => {
    window.__failLines = true
    const Real = window.Worker
    window.Worker = class extends Real {
      private multipv = '1'
      postMessage(message: unknown, ...rest: [StructuredSerializeOptions?]) {
        if (typeof message === 'string') {
          const set = message.match(/^setoption name MultiPV value (\d+)/)
          if (set) this.multipv = set[1]
          if (message.startsWith('go ') && this.multipv === '3' && window.__failLines) {
            // As a crashed engine would: an error event and no bestmove.
            setTimeout(() => this.dispatchEvent(new ErrorEvent('error', { message: 'test: search failed' })))
            return
          }
        }
        super.postMessage(message, ...(rest as [StructuredSerializeOptions]))
      }
    }
  })

  await page.goto('/')
  await page.getByText('Or paste a PGN').click()
  await page.locator('.paste textarea').fill(G1_PGN!)
  await page.getByRole('button', { name: 'Open game' }).click()
  await page.getByRole('button', { name: 'Analyze with Stockfish' }).click()
  await expect(page.locator('table.summary')).toBeVisible({ timeout: 120_000 })

  const card = page.locator('.key-moments button.key-moment').nth(0)
  await card.click()
  await expect(card).toHaveAttribute('aria-current', 'true')
  const panel = page.locator('.retry')
  await expect(panel).toContainText('You played Bxd1 here. Find something better.')
  await expect(panel.getByRole('alert')).toHaveText('The engine could not analyze this position.', { timeout: 30_000 })
  await expect(panel).not.toContainText('Analyzing this position')

  await page.evaluate(() => {
    window.__failLines = false
  })
  await panel.getByRole('button', { name: 'Try again' }).click()
  await expect(panel.getByRole('alert')).toHaveCount(0)
  await expect(panel.getByRole('button', { name: 'Hint', exact: true })).toBeVisible({ timeout: 30_000 })
  await expect(panel).not.toContainText('Analyzing this position')

  expect(guard.aborted, 'requests to outside hosts').toEqual([])
})
