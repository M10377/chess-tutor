// A measurement, not a check: how long from pressing "Analyze with Stockfish" on G1 until the first in-app "why"
// (the explanation card for 5...Bxd1) is on screen, taking the shortest default path: the top key-moment card, then
// "Show answer". Used for docs/benchmark/results/after-first-slice.md. Skipped unless asked for, because five full
// reviews add about half a minute to every e2e run:
//
//   MEASURE_FIRST_WHY=1 npx playwright test e2e/first-why.spec.ts
//
// Each run is a fresh browser context, so nothing is cached between runs. Times include Playwright's own overhead.
import { readFileSync } from 'node:fs'
import { expect, test } from './fixtures.ts'

const fixtures = JSON.parse(
  readFileSync(new URL('../docs/benchmark/fixtures/fixtures.json', import.meta.url), 'utf8'),
) as { games: { id: string; pgn: string }[] }
const G1_PGN = fixtures.games.find((g) => g.id === 'G1')?.pgn
if (!G1_PGN) throw new Error('docs/benchmark/fixtures/fixtures.json has no game G1')

const RUNS = 5

test.describe('time to the first in-app why on G1', () => {
  test.skip(!process.env.MEASURE_FIRST_WHY, 'set MEASURE_FIRST_WHY=1 to measure')
  test.use({ viewport: { width: 1280, height: 800 } })

  for (let run = 1; run <= RUNS; run++) {
    test(`run ${run} of ${RUNS}`, async ({ page }) => {
      await page.goto('/')
      await page.getByText('Or paste a PGN').click()
      await page.locator('.paste textarea').fill(G1_PGN!)
      await page.getByRole('button', { name: 'Open game' }).click()

      const t0 = Date.now()
      await page.getByRole('button', { name: 'Analyze with Stockfish' }).click()
      await expect(page.locator('table.summary')).toBeVisible({ timeout: 60_000 })
      const analysed = Date.now()

      // One click from the finished review to retrying the top key moment.
      await page.locator('.key-moments button.key-moment').nth(0).click()
      const panel = page.locator('.retry')
      await expect(panel).toContainText('You played Bxd1 here. Find something better.')
      await expect(panel).not.toContainText('Analyzing this position', { timeout: 30_000 })
      await panel.getByRole('button', { name: 'Show answer' }).click()
      await expect(page.locator('.explain-card .explain-text')).toContainText('Bxd1 is a serious mistake')
      const why = Date.now()

      console.log(`FIRST_WHY run ${run}: analysis ${analysed - t0} ms, first why ${why - t0} ms`)
    })
  }
})
