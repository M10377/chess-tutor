// Three-step hint ladder, ported from rule-tutor.mjs hints(): level 1 says what to look at and never names the piece
// or square, level 2 names the piece, level 3 gives the move and line.

import { motifs, type Motif } from './motifs'
import type { CoachInput } from './types'
import { NAME } from './words'

export interface HintLadder {
  hints: [string, string, string]
  motifs: Motif[]
}

export function hintLadder(input: CoachInput): HintLadder {
  const sol = input.solution ?? input.lines[0]?.line ?? []
  const mo = motifs(input.fen, sol)
  const m = mo.first
  if (!m) throw new Error(`hintLadder: no legal first move in ${JSON.stringify(sol)} for ${input.fen}`)
  let first: string
  if (mo.mated) {
    first = `There is a forced checkmate in ${mo.mateIn}. Look at the enemy king: which squares can it escape to, and what blocks them?`
  } else if (mo.list.includes('fork') || mo.list.includes('double attack')) {
    first = 'Look for a move that attacks two things at once, ideally with check.'
  } else if (mo.list.includes('skewer')) {
    first = 'Two enemy pieces stand on the same line. Can you attack the front one so that it has to move?'
  } else if (mo.list.includes('pin')) {
    first = 'Look for an enemy piece that cannot move without exposing something more valuable behind it.'
  } else if (m.san.includes('+')) {
    first = 'Start with a forcing move: a check. After the reply, look at what is left undefended.'
  } else if (m.captured) {
    first = "Something of your opponent's is loose. Count attackers and defenders."
  } else {
    first = "Look for your opponent's most dangerous threat first, then for a move that improves your worst-placed piece."
  }
  const second = `Use your ${NAME[m.piece]}.`
  const third = `The move is ${m.san}${sol.length > 1 ? `, and the main line is ${sol.slice(0, 5).join(' ')}` : ''}.`
  return { hints: [first, second, third], motifs: mo.list }
}
