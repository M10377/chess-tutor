// Touch screens: on a 390x844 phone with touch (hasTouch, isMobile) a tapped key-moment card does not keep a hover
// border, the chat buttons, the back link and the settings rows are 44px tall, and the main line's 44px moves sit in
// rows with no gap between them. On a 1280x800 desktop those controls keep their smaller size.
// The move-list rows stay 24px on purpose: 44px rows would double the list's height.
import { readFileSync } from 'node:fs'
import type { Locator, Page } from '@playwright/test'
import { expect, test } from './fixtures.ts'

const fixtures = JSON.parse(
  readFileSync(new URL('../docs/benchmark/fixtures/fixtures.json', import.meta.url), 'utf8'),
) as { games: { id: string; pgn: string }[] }
const G1_PGN = fixtures.games.find((g) => g.id === 'G1')?.pgn
if (!G1_PGN) throw new Error('docs/benchmark/fixtures/fixtures.json has no game G1')

const PHONE = { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true }
const DESKTOP = { viewport: { width: 1280, height: 800 } }

/** Open G1 and analyse it, pressing "Analyze with Stockfish" with a tap on a touch screen. */
async function analyseG1(page: Page, touch: boolean) {
  await page.goto('/')
  await page.getByText('Or paste a PGN').click()
  await page.locator('.paste textarea').fill(G1_PGN!)
  await page.getByRole('button', { name: 'Open game' }).click()
  const analyse = page.getByRole('button', { name: 'Analyze with Stockfish' })
  if (touch) await analyse.tap()
  else await analyse.click()
  await expect(page.locator('table.summary')).toBeVisible({ timeout: 60_000 })
}

/** The colour var(--accent) resolves to, as getComputedStyle writes colours. */
const accent = (page: Page) =>
  page.evaluate(() => {
    const probe = document.createElement('span')
    probe.style.color = 'var(--accent)'
    document.body.append(probe)
    const colour = getComputedStyle(probe).color
    probe.remove()
    return colour
  })

/** Each key-moment card's top border colour and whether it is the active (retried) card. */
const cards = (page: Page) =>
  page.locator('.key-moments button.key-moment').evaluateAll((els) =>
    els.map((el) => ({
      text: (el.textContent ?? '').trim().slice(0, 16),
      border: getComputedStyle(el).borderTopColor,
      active: el.getAttribute('aria-current') === 'true',
    })),
  )

/** Height in CSS px of every element the locator matches, with its text. */
const heights = (locator: Locator) =>
  locator.evaluateAll((els) =>
    els.map((el) => ({ text: (el.textContent ?? '').trim().slice(0, 32), h: el.getBoundingClientRect().height })),
  )

/** The four chat buttons, the back link and every settings row (opens the settings panel). */
async function smallControls(page: Page) {
  const ask = page.getByRole('button', { name: /^Ask (Claude|ChatGPT) (about this move|to coach this game)$/ })
  await expect(ask).toHaveCount(4)
  const back = page.getByRole('button', { name: /Back to games/ })
  await page.getByRole('button', { name: 'Settings' }).click()
  const rows = page.locator('.settings-panel label')
  await expect(rows).toHaveCount(6)
  return [...(await heights(ask)), ...(await heights(back)), ...(await heights(rows))]
}

test.describe('phone with touch, 390x844', () => {
  test.use(PHONE)

  test('a key-moment card under the last touch keeps no hover border; only the active card is outlined', async ({
    page,
  }) => {
    await analyseG1(page, true)
    const colour = await accent(page)
    const list = page.locator('.key-moments button.key-moment')
    // A touch browser keeps :hover on the element under the last tap. Chromium's emulated taps move it again when the
    // page shifts, so the pointer is put on the card and left there, which gives the card :hover the same way.
    await list.nth(0).hover()
    expect(await list.nth(0).evaluate((el) => el.matches(':hover')), 'no hover to check').toBe(true)
    for (const card of await cards(page)) expect(card.border, `${card.text} looks selected`).not.toBe(colour)

    // A tap on the second card opens its retry; with the pointer back on the first card, only the second is outlined.
    await list.nth(1).tap()
    await expect(list.nth(1)).toHaveAttribute('aria-current', 'true')
    await list.nth(0).hover()
    expect(await list.nth(0).evaluate((el) => el.matches(':hover')), 'no hover to check').toBe(true)
    const after = await cards(page)
    expect(after.map((c) => c.active)).toEqual([false, true])
    expect(after[0].border, `${after[0].text} looks selected`).not.toBe(colour)
    expect(after[1].border).toBe(colour)
    await expect(list.nth(1)).toHaveCSS('box-shadow', /inset/)
    await expect(list.nth(1)).toContainText('Open above')
  })

  test('the chat buttons, the back link and the settings rows are at least 44px tall', async ({ page }) => {
    await analyseG1(page, true)
    // Select 5... Bxd1, a reviewed move, so the "about this move" buttons show too.
    await page.locator('.moves button.move', { hasText: 'Bxd1' }).tap()
    const small = (await smallControls(page)).filter((c) => c.h < 44)
    expect(small, 'controls under 44px tall').toEqual([])
  })

  test("the main line's 44px moves sit in rows with no gap between them", async ({ page }) => {
    await analyseG1(page, true)
    await page.locator('.key-moments button.key-moment').nth(0).tap()
    const panel = page.locator('.retry')
    await expect(panel).not.toContainText('Analyzing this position', { timeout: 30_000 })
    await page.locator('[data-square="d6"]').tap()
    await page.locator('[data-square="e5"]').tap()
    await expect(panel.locator('.puzzle-msg.correct')).toBeVisible()

    const line = page.locator('.explain-line')
    await expect(line).toHaveCSS('row-gap', '0px')
    const moves = await line.locator('button.line-move').evaluateAll((els) =>
      els.map((el) => {
        const r = el.getBoundingClientRect()
        const s = getComputedStyle(el)
        return { top: r.top, h: r.height, margins: s.marginTop + ' ' + s.marginBottom }
      }),
    )
    expect(moves.length).toBeGreaterThan(8)
    for (const m of moves) {
      expect(m.h).toBeGreaterThanOrEqual(44)
      expect(m.margins).toBe('0px 0px')
    }
    // The rows' tops: each row starts where the one above it ends.
    const tops = [...new Set(moves.map((m) => Math.round(m.top)))].sort((a, b) => a - b)
    expect(tops.length, 'the main line fits on one row: nothing to check').toBeGreaterThan(1)
    const rowHeight = Math.max(...moves.map((m) => m.h))
    for (let i = 1; i < tops.length; i++) expect(tops[i] - tops[i - 1]).toBeLessThanOrEqual(Math.ceil(rowHeight))
  })
})

test.describe('desktop, 1280x800', () => {
  test.use(DESKTOP)

  test('the chat buttons, the back link and the settings rows keep their desktop size', async ({ page }) => {
    await analyseG1(page, false)
    await page.locator('.moves button.move', { hasText: 'Bxd1' }).click()
    const sizes = await smallControls(page)
    // Measured before the touch fixes: 32px buttons, an 18px link and 18px rows (the text's line height).
    for (const c of sizes.slice(0, 4)) expect(c.h, c.text).toBeCloseTo(32, 0)
    for (const c of sizes.slice(4)) expect(c.h, c.text).toBeCloseTo(18, 0)
  })

  test('a key-moment card still shows the hover border under a mouse', async ({ page }) => {
    await analyseG1(page, false)
    const card = page.locator('.key-moments button.key-moment').nth(0)
    await card.hover()
    await expect(card).toHaveCSS('border-top-color', await accent(page))
  })
})
