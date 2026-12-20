// The phone layout of the review and retry screens, and the settings popover. On a 390x844 screen: the tabs fit on
// one line, key moments come before the accuracy table, the board sticks to the top during a retry so it is on screen
// with the buttons that act on it, every control there is at least 44x44, and the coordinates are drawn small. The
// settings panel floats over the page on every screen size. G1's lines come from the real engine (see review.spec.ts).
import { readFileSync } from 'node:fs'
import type { Locator, Page } from '@playwright/test'
import { expect, test } from './fixtures.ts'

const fixtures = JSON.parse(
  readFileSync(new URL('../docs/benchmark/fixtures/fixtures.json', import.meta.url), 'utf8'),
) as { games: { id: string; pgn: string }[] }
const G1_PGN = fixtures.games.find((g) => g.id === 'G1')?.pgn
if (!G1_PGN) throw new Error('docs/benchmark/fixtures/fixtures.json has no game G1')

async function analyseG1(page: Page) {
  await page.goto('/')
  await page.getByText('Or paste a PGN').click()
  await page.locator('.paste textarea').fill(G1_PGN!)
  await page.getByRole('button', { name: 'Open game' }).click()
  await page.getByRole('button', { name: 'Analyze with Stockfish' }).click()
  await expect(page.locator('table.summary')).toBeVisible({ timeout: 60_000 })
}

/** The element's box, which must be wholly inside the viewport as the page is scrolled now. */
async function inView(page: Page, locator: Locator, what: string) {
  const box = await locator.boundingBox()
  expect(box, `${what} is not rendered`).not.toBeNull()
  const height = page.viewportSize()!.height
  expect(box!.y, `${what} starts above the screen`).toBeGreaterThanOrEqual(0)
  expect(box!.y + box!.height, `${what} ends below the screen`).toBeLessThanOrEqual(height)
}

/** Every visible element the locator matches is at least 44x44 CSS px. */
async function touchSized(locator: Locator) {
  const sizes = await locator.evaluateAll((els) =>
    els
      .map((el) => {
        const r = el.getBoundingClientRect()
        return { text: (el.textContent ?? '').trim().slice(0, 24), w: r.width, h: r.height }
      })
      .filter((s) => s.w > 0),
  )
  expect(sizes.length).toBeGreaterThan(0)
  const small = sizes.filter((s) => s.w < 44 || s.h < 44)
  expect(small, 'controls smaller than 44x44').toEqual([])
}

const top = (l: Locator) => l.evaluate((el) => el.getBoundingClientRect().top + window.scrollY)

test.describe('phone, 390x844', () => {
  test.use({ viewport: { width: 390, height: 844 } })

  test('the review fits the phone: one-line tabs, key moments first, small coordinates, big buttons', async ({
    page,
  }) => {
    await analyseG1(page)
    // The title and the three tabs are on one line.
    const mids = await page
      .locator('.tabs > *')
      .evaluateAll((els) => els.map((el) => el.getBoundingClientRect()).map((r) => r.top + r.height / 2))
    expect(Math.max(...mids) - Math.min(...mids), 'the tabs wrap').toBeLessThan(10)
    // Key moments straight after the title and result, before the accuracy table.
    expect(await top(page.locator('.key-moments'))).toBeLessThan(await top(page.locator('table.summary')))
    expect(await top(page.locator('.key-moments'))).toBeGreaterThan(await top(page.locator('.side-col h2')))
    // The coordinates are drawn small, in the top corners of the edge squares.
    const notation = page.locator('[data-square="a8"] span span')
    await expect(notation.first()).toHaveCSS('font-size', '9px')
    await touchSized(page.locator('.gear, .key-moment, .controls button'))
  })

  test('during a retry the board stays on screen with the hint buttons, then with the line steps', async ({
    page,
  }) => {
    await analyseG1(page)
    await page.locator('.key-moments button.key-moment').nth(0).click()
    const panel = page.locator('.retry')
    await expect(panel).not.toContainText('Analyzing this position', { timeout: 30_000 })
    await expect(page.locator('[data-square="g4"] [data-piece="bB"]')).toHaveCount(1)

    const board = page.locator('.board')
    const hint = panel.getByRole('button', { name: 'Hint', exact: true })
    await inView(page, board, 'the board')
    await inView(page, hint, 'Hint')
    await inView(page, panel.getByRole('button', { name: 'Show answer' }), 'Show answer')
    await touchSized(panel.locator('button'))

    await hint.click()
    await expect(panel.locator('.retry-hints li')).toHaveCount(1)
    await inView(page, board, 'the board after a hint')

    // Tap-to-move on the sticky board: dxe5 solves it and opens the explanation card.
    await page.locator('[data-square="d6"]').click()
    await page.locator('[data-square="e5"]').click()
    await expect(panel.locator('.puzzle-msg.correct')).toBeVisible()
    const forward = page.getByRole('button', { name: 'Step forward in the line' })
    await inView(page, board, 'the board with the explanation')
    await inView(page, forward, 'Step forward')
    await inView(page, page.getByRole('button', { name: 'Step back in the line' }), 'Step back')
    await touchSized(page.locator('.retry button, .explain-card button'))
    await forward.click()
    await expect(page.locator('[data-square="e5"] [data-piece="bP"]')).toHaveCount(1)
    await inView(page, board, 'the board after a step')
  })
})

test.describe('desktop, 1280x800', () => {
  test.use({ viewport: { width: 1280, height: 800 } })

  test('the coordinates and the buttons keep their desktop size', async ({ page }) => {
    await analyseG1(page)
    await expect(page.locator('[data-square="a8"] span span').first()).toHaveCSS('font-size', '13px')
    const gear = await page.getByRole('button', { name: 'Settings' }).boundingBox()
    expect(gear!.height).toBeLessThan(44)
  })
})

for (const [name, viewport] of [
  ['desktop, 1280x800', { width: 1280, height: 800 }],
  ['phone, 390x844', { width: 390, height: 844 }],
] as const) {
  test.describe(name, () => {
    test.use({ viewport })

    test('settings open over the page, close on Escape or a click elsewhere, and give focus back to the gear', async ({
      page,
    }) => {
      await analyseG1(page)
      const gear = page.getByRole('button', { name: 'Settings' })
      const title = page.locator('.side-col h2')
      const back = page.getByRole('button', { name: /Back to games/ })
      const before = { title: await top(title), back: (await back.boundingBox())!.height }

      await gear.click()
      const settings = page.locator('.settings-panel')
      await expect(settings).toBeVisible()
      await expect(page.getByRole('radio', { name: 'Normal' })).toBeChecked()
      // Nothing moves: the title stays put and 'Back to games' stays on one line.
      expect(await top(title)).toBe(before.title)
      expect((await back.boundingBox())!.height).toBe(before.back)

      await page.keyboard.press('Escape')
      await expect(settings).toHaveCount(0)
      await expect(gear).toBeFocused()
      await expect(gear).toHaveAttribute('aria-expanded', 'false')

      // A change is kept, and a click on plain page text (a player's name, clear of the panel) closes the panel.
      await gear.click()
      await page.getByRole('radio', { name: 'Deep' }).check()
      await page.locator('.player').first().click()
      await expect(settings).toHaveCount(0)
      await expect(gear).toBeFocused()
      await gear.click()
      await expect(page.getByRole('radio', { name: 'Deep' })).toBeChecked()

      // A click on another control (one the panel does not cover on a phone) closes the panel and still does its job.
      await page.getByRole('button', { name: 'Next move' }).click()
      await expect(settings).toHaveCount(0)
      await expect(page.locator('.moves button.move.active')).toHaveText(/^e4/)
      await expect(page.getByRole('button', { name: 'Next move' })).toBeFocused()
    })
  })
}
