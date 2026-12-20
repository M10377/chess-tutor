// The explanation card and the coaching settings (T-6): after a reveal or a solve the card shows the coach's
// explanation at the chosen depth and lets the learner step through the engine's main line on the board; the gear
// panel sets the depth and the hint mode, which persist in localStorage. G1's lines come from the real engine (see
// review.spec.ts for why they are stable). Every test starts in a fresh browser context.
import { readFileSync } from 'node:fs'
import type { Page } from '@playwright/test'
import { expect, test } from './fixtures.ts'

const fixtures = JSON.parse(
  readFileSync(new URL('../docs/benchmark/fixtures/fixtures.json', import.meta.url), 'utf8'),
) as { games: { id: string; pgn: string }[] }
const G1_PGN = fixtures.games.find((g) => g.id === 'G1')?.pgn
if (!G1_PGN) throw new Error('docs/benchmark/fixtures/fixtures.json has no game G1')

/** Paste G1 and open it; analyse it unless the review is already cached. */
async function openG1(page: Page, analyse: boolean) {
  await page.goto('/')
  await page.getByText('Or paste a PGN').click()
  await page.locator('.paste textarea').fill(G1_PGN!)
  await page.getByRole('button', { name: 'Open game' }).click()
  if (analyse) await page.getByRole('button', { name: 'Analyze with Stockfish' }).click()
  await expect(page.locator('table.summary')).toBeVisible({ timeout: analyse ? 60_000 : 5_000 })
}

async function noOverflow(page: Page) {
  const { scrollWidth, clientWidth } = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    clientWidth: document.documentElement.clientWidth,
  }))
  expect(scrollWidth, 'page is wider than the screen').toBeLessThanOrEqual(clientWidth)
}

/** Open the gear panel if it is closed. */
async function openSettings(page: Page) {
  const gear = page.getByRole('button', { name: 'Settings' })
  if ((await gear.getAttribute('aria-expanded')) !== 'true') await gear.click()
  await expect(page.locator('.settings-panel')).toBeVisible()
}

/** The panel floats over the page: close it before using what it may cover. */
async function closeSettings(page: Page) {
  await page.keyboard.press('Escape')
  await expect(page.locator('.settings-panel')).toHaveCount(0)
}

async function bxd1Puzzle(page: Page) {
  return page.evaluate(() => {
    const list = JSON.parse(localStorage.getItem('chess-tutor:puzzles') ?? '[]') as { id: string; attempts: number }[]
    return list.find((p) => p.id.endsWith(':10')) ?? null
  })
}

const card = (page: Page) => page.locator('.explain-card')
const cardText = (page: Page) => page.locator('.explain-card .explain-text')
const pawnOn = (page: Page, sq: string) => page.locator(`[data-square="${sq}"] [data-piece="bP"]`)

for (const [name, viewport] of [
  ['desktop, 1280x800', { width: 1280, height: 800 }],
  ['phone, 390x844', { width: 390, height: 844 }],
] as const) {
  const phone = viewport.width === 390

  test.describe(name, () => {
    test.use({ viewport })

    test('depth changes the card at once, the main line steps on the board, and settings survive a reload', async ({
      page,
      guard,
    }) => {
      await openG1(page, true)
      await page.locator('.key-moments button.key-moment').nth(0).click()
      const panel = page.locator('.retry')
      await expect(panel).toContainText('Find something better')
      await expect(panel).not.toContainText('Analyzing this position', { timeout: 30_000 })
      await expect(card(page)).toHaveCount(0)
      await panel.getByRole('button', { name: 'Show answer' }).click()

      // Normal is the default depth.
      await expect(cardText(page)).toContainText('Better is dxe5')
      await openSettings(page)
      await expect(page.getByRole('radio', { name: 'Normal' })).toBeChecked()
      await expect(page.getByRole('radio', { name: 'Hints first' })).toBeChecked()

      await page.getByRole('radio', { name: 'Short' }).check()
      await expect(cardText(page)).not.toContainText('Better is dxe5')
      const short = await cardText(page).innerText()
      expect(short).toContain('Bxd1 is a serious mistake')
      await page.getByRole('radio', { name: 'Deep' }).check()
      await expect(cardText(page)).not.toHaveText(short)
      const deep = await cardText(page).innerText()
      expect(deep).toContain('Better is dxe5')
      if (phone) await noOverflow(page)
      await closeSettings(page)

      // The main line: the board starts in the position before the move, and each step plays the next move.
      const line = page.locator('.explain-line .line-move')
      await expect(line.nth(0)).toHaveText('dxe5')
      await expect(pawnOn(page, 'd6')).toHaveCount(1)
      await expect(page.locator('.explain-line .line-move.active')).toHaveCount(0)
      await page.getByRole('button', { name: 'Step forward in the line' }).click()
      await expect(pawnOn(page, 'e5')).toHaveCount(1)
      await expect(pawnOn(page, 'd6')).toHaveCount(0)
      await expect(page.locator('.explain-line .line-move.active')).toHaveText('dxe5')
      await page.getByRole('button', { name: 'Step forward in the line' }).click()
      await expect(page.locator('.explain-line .line-move.active')).toHaveText(await line.nth(1).innerText())
      await page.getByRole('button', { name: 'Step back in the line' }).click()
      await page.getByRole('button', { name: 'Step back in the line' }).click()
      await expect(pawnOn(page, 'd6')).toHaveCount(1)
      // Clicking a move of the line jumps there.
      await line.nth(0).click()
      await expect(pawnOn(page, 'e5')).toHaveCount(1)

      // Leaving the card puts the game's own position back: Black's bishop on g4 before 5...Bxd1.
      await panel.getByRole('button', { name: 'Back to review' }).click()
      await expect(card(page)).toHaveCount(0)
      await expect(page.locator('[data-square="g4"] [data-piece="bB"]')).toHaveCount(1)
      await expect(pawnOn(page, 'd6')).toHaveCount(1)

      // 'Show answer right away': a card goes straight to the answer and the explanation.
      await openSettings(page)
      await page.getByRole('radio', { name: 'Show answer right away' }).check()
      await closeSettings(page)
      await page.locator('.key-moments button.key-moment').nth(1).click()
      await expect(card(page)).toBeVisible({ timeout: 30_000 })
      await expect(page.locator('.retry')).not.toContainText('Find something better')
      await expect(page.locator('.retry').getByRole('button', { name: 'Show answer' })).toHaveCount(0)
      await expect(page.locator('.retry').getByRole('button', { name: 'Hint', exact: true })).toHaveCount(0)
      expect((await cardText(page).innerText()).length).toBeGreaterThan(20)
      if (phone) await noOverflow(page)

      // After a reload the saved choices are back, and the cached review opens without analysis.
      await page.reload()
      await openG1(page, false)
      await expect(page.getByRole('button', { name: 'Analyze with Stockfish' })).toHaveCount(0)
      await openSettings(page)
      await expect(page.getByRole('radio', { name: 'Deep' })).toBeChecked()
      await expect(page.getByRole('radio', { name: 'Show answer right away' })).toBeChecked()
      await closeSettings(page)
      await page.locator('.key-moments button.key-moment').nth(0).click()
      await expect(card(page)).toBeVisible({ timeout: 30_000 })
      await expect(cardText(page)).toHaveText(deep)
      await expect(page.locator('.retry')).not.toContainText('Find something better')

      expect(guard.aborted, 'requests to outside hosts').toEqual([])
      expect(await page.evaluate(() => window.__opened), 'windows the app tried to open').toEqual([])
    })
  })
}

test.describe('desktop, 1280x800', () => {
  test.use({ viewport: { width: 1280, height: 800 } })

  test("'Show answer right away' records nothing, and 'No hints' removes the Hint button", async ({ page, guard }) => {
    await openG1(page, true)
    await openSettings(page)
    await page.getByRole('radio', { name: 'Show answer right away' }).check()
    await closeSettings(page)
    const before = await bxd1Puzzle(page)
    expect(before, 'G1 has a puzzle for 5...Bxd1').not.toBeNull()
    await page.locator('.key-moments button.key-moment').nth(0).click()
    await expect(card(page)).toBeVisible({ timeout: 30_000 })
    await expect(cardText(page)).toContainText('Better is dxe5')
    // The answer arrow and the position before the move are on the board.
    await expect(page.locator('[data-square="g4"] [data-piece="bB"]')).toHaveCount(1)
    expect(await bxd1Puzzle(page), 'the puzzle is unchanged').toEqual(before)

    await openSettings(page)
    await page.getByRole('radio', { name: 'No hints' }).check()
    await closeSettings(page)
    await page.locator('.key-moments button.key-moment').nth(0).click()
    const panel = page.locator('.retry')
    await expect(panel).toContainText('Find something better')
    await expect(card(page)).toHaveCount(0)
    await expect(panel.getByRole('button', { name: 'Show answer' })).toBeVisible()
    await expect(panel.getByRole('button', { name: 'Hint', exact: true })).toHaveCount(0)
    // A wrong move: 'Try again' is offered, still with no Hint.
    await page.locator('[data-square="g4"]').click()
    await page.locator('[data-square="d1"]').click()
    await expect(panel.getByRole('button', { name: 'Try again' })).toBeVisible()
    await expect(panel.getByRole('button', { name: 'Hint', exact: true })).toHaveCount(0)
    // Switching back to 'Hints first' brings the button back in the same retry.
    await panel.getByRole('button', { name: 'Try again' }).click()
    await openSettings(page)
    await page.getByRole('radio', { name: 'Hints first' }).check()
    await expect(panel.getByRole('button', { name: 'Hint', exact: true })).toBeVisible()

    expect(guard.aborted, 'requests to outside hosts').toEqual([])
  })
})
