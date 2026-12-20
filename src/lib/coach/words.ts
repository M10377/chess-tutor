// Fixed wording shared by the coach's texts, copied verbatim from rule-tutor.mjs: changing a word changes the
// benchmark output.

import type { PieceSymbol } from 'chess.js'
import type { Motif, Target } from './motifs'

export const NAME: Record<PieceSymbol, string> = { k: 'king', q: 'queen', r: 'rook', b: 'bishop', n: 'knight', p: 'pawn' }

/** One-sentence definitions of the patterns, for beginners. */
export const DEF: Partial<Record<Motif | 'loose piece', string>> = {
  fork: 'A fork is one piece attacking two things at once.',
  'double attack': 'A double attack hits two targets with one move, so your opponent can only save one.',
  'back-rank mate': 'A back-rank mate happens when a king is stuck behind its own pawns and a rook or queen checks along the last row.',
  'smothered mate': 'A smothered mate is a knight checkmate against a king boxed in by its own pieces.',
  sacrifice: 'A sacrifice gives up material on purpose to get something bigger.',
  skewer: 'A skewer attacks a valuable piece that must move, exposing a piece behind it.',
  'loose piece': 'A loose piece is one that nothing defends.',
  pin: 'A pin is when a piece cannot move without exposing a more valuable piece behind it.',
}

export type Drill = Motif | 'loose piece' | 'endgame' | 'opening' | 'choice'

/** What to practise next, by pattern. */
export const DRILL: Record<Drill, string> = {
  pin: 'Do 10 "pin" puzzles.',
  fork: 'Do 10 "fork" puzzles.',
  'double attack': 'Do 10 "double attack" puzzles and, before each move, list everything your opponent\'s last move attacks.',
  'back-rank mate': 'Do 10 "back-rank mate" puzzles and check your own back rank before every rook move.',
  'smothered mate': 'Do 5 "smothered mate" puzzles.',
  sacrifice: 'Do 10 "sacrifice" puzzles.',
  skewer: 'Do 10 "skewer" puzzles.',
  'loose piece': 'Before each move this week, ask: which of my pieces is undefended, and can it be attacked with check?',
  checkmate: 'Do 10 "mate in 2" puzzles.',
  endgame: 'Play this position against the engine until you win (or hold) it twice in a row.',
  opening: 'Replay your repertoire line 3 times from memory.',
  choice: 'Pick one of these moves and play the first 5 moves of its plan against the engine.',
}

export const listTargets = (ts: Target[]) => ts.map((t) => `the ${NAME[t.type]} on ${t.square}`).join(' and ')
