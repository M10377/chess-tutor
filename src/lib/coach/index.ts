// The rule-based coach's entry point: hints, explanations at three depths and a drill for one position, with no
// model. In development every text is checked against the engine facts it was built from, so a wording change that
// names an unsupported move or spoils hint 1 shows up in the console at once.

import { supportedMoves, spoilerLevel } from './check'
import { explainWithDrill } from './explain'
import { hintLadder } from './hints'
import { applyLine } from './motifs'
import type { CoachInput } from './types'
import { DRILL } from './words'

export interface CoachOutput {
  hints: [string, string, string]
  explanation: { short: string; normal: string; deep: string }
  motifs: string[]
  /** The DRILL sentence the explanations end with, after 'Next:'. */
  drill: string
}

export function coach(input: CoachInput): CoachOutput {
  const ladder = hintLadder(input)
  const normal = explainWithDrill(input, 'normal')
  const out: CoachOutput = {
    hints: ladder.hints,
    explanation: { short: explainWithDrill(input, 'short').text, normal: normal.text, deep: explainWithDrill(input, 'deep').text },
    motifs: ladder.motifs,
    drill: DRILL[normal.drill],
  }
  // Optional chaining: import.meta.env only exists under Vite, and the unit tests run this in plain Node.
  if (import.meta.env?.DEV) selfCheck(input, out)
  return out
}

/** Reports, never throws: a bad text is a content bug to fix, not a reason to show the learner nothing. */
function selfCheck(input: CoachInput, out: CoachOutput) {
  try {
    const texts = [...out.hints, out.explanation.short, out.explanation.normal, out.explanation.deep]
    for (const text of texts) {
      const { unsupportedSan } = supportedMoves(input, text)
      if (unsupportedSan.length) console.error('coach: text names moves no engine line supports', unsupportedSan, text)
    }
    const first = applyLine(input.fen, (input.solution ?? input.lines[0]?.line ?? []).slice(0, 1)).ms[0]
    if (first) {
      const level = spoilerLevel(out.hints[0], { san: first.san, from: first.from, to: first.to, piece: first.piece })
      if (level !== 'none') console.error(`coach: hint 1 gives the answer away (${level})`, out.hints[0])
    }
  } catch (e) {
    console.error('coach: self-check failed', e)
  }
}

export type { CoachInput, CoachLevel, CoachLine } from './types'
export { levelFromElo, positionInput } from './position'
