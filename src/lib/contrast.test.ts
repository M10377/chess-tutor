// WCAG contrast of the colours that carry meaning as text, read from the CSS variables in src/index.css for both
// colour schemes. A colour tweak that makes a label or the primary button hard to read fails here, not on a phone.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'

const css = readFileSync(new URL('../index.css', import.meta.url), 'utf8')

/** The `--name: #hex` declarations of the first `:root { ... }` block found in `text`. */
function rootVars(text: string): Record<string, string> {
  const block = text.match(/:root\s*\{([^}]*)\}/)
  assert.ok(block, 'no :root block')
  return Object.fromEntries([...block[1].matchAll(/(--[\w-]+)\s*:\s*(#[0-9a-fA-F]{6})\b/g)].map((m) => [m[1], m[2]]))
}

const light = rootVars(css)
const darkBlock = css.slice(css.indexOf('@media (prefers-color-scheme: dark)'))
assert.ok(darkBlock.length < css.length, 'no prefers-color-scheme: dark block')
// Dark mode overrides some variables; the rest carry over from the light block.
const dark = { ...light, ...rootVars(darkBlock) }

function luminance(hex: string): number {
  const n = parseInt(hex.slice(1), 16)
  const [r, g, b] = [n >> 16, (n >> 8) & 255, n & 255].map((v) => {
    const c = v / 255
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x)
  return (hi + 0.05) / (lo + 0.05)
}

/** Text colour, and the backgrounds it is drawn on: cards and the move list sit on --panel, the rest on --bg. */
const PAIRS: [string, string[]][] = [
  ['--inaccuracy', ['--bg', '--panel']],
  ['--mistake', ['--bg', '--panel']],
  ['--miss', ['--bg', '--panel']],
  ['--blunder', ['--bg', '--panel']],
  ['--best', ['--bg', '--panel']],
  ['--on-accent', ['--accent']],
  ['--text', ['--bg', '--panel', '--active']],
  ['--eval-label-on-white', ['--eval-white']],
  ['--eval-label-on-black', ['--eval-black']],
]

test('contrast() matches known WCAG ratios', () => {
  assert.equal(contrast('#000000', '#ffffff').toFixed(2), '21.00')
  // The ratio measured before this check existed: white on the dark-mode accent.
  assert.equal(contrast('#ffffff', '#7fb26a').toFixed(2), '2.48')
})

for (const [scheme, vars] of [['light', light], ['dark', dark]] as const) {
  test(`${scheme} scheme: label colours and button text reach 4.5:1`, () => {
    for (const [fg, bgs] of PAIRS) {
      for (const bg of bgs) {
        assert.ok(vars[fg], `${fg} is not set in the ${scheme} scheme`)
        assert.ok(vars[bg], `${bg} is not set in the ${scheme} scheme`)
        const ratio = contrast(vars[fg], vars[bg])
        assert.ok(ratio >= 4.5, `${scheme}: ${fg} ${vars[fg]} on ${bg} ${vars[bg]} is ${ratio.toFixed(2)}:1, below 4.5:1`)
      }
    }
  })
}
