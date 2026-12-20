// Inputs of the rule-based coach, a typed port of the benchmark prototype docs/benchmark/tools/rule-tutor.mjs.
// Pure data: no browser or Vite globals, so the coach runs and is tested in Node.

import type { PieceSymbol, Square } from 'chess.js'

/** One engine line from the mover's point of view. */
export interface CoachLine {
  /** SAN moves, starting with the mover's move. */
  line: string[]
  /** As build-tutor-tasks.mjs formats it: 'mate in 2', 'gets mated in 3', '+1.26 pawns'. */
  eval: string
  /** Centipawns; +/-10000 for mates. */
  evalCp: number
}

export interface ProposedMove {
  san: string
  legal: boolean
  fenAfter?: string
  /** The opponent's best reply line after the proposed move, from the opponent's point of view. */
  opponentBest?: CoachLine
}

export interface TablebaseFacts {
  result: string
  bestMoves: string[]
  dtm?: number | null
}

/** An opening repertoire move and the words that say why it beats the move played. */
export interface RepertoireNote {
  /** The repertoire move in SAN. */
  move: string
  /** What the repertoire move does, e.g. 'prepares d4 so that a pawn can recapture in the centre'. */
  idea: string
  /** What the move played does instead, e.g. 'at once lets Black open the position early'. */
  contrast: string
}

export type CoachLevel = 'beginner' | 'improver' | 'club'

export interface CoachInput {
  fen: string
  /** Engine lines, best first. */
  lines: CoachLine[]
  /** A known solution line (puzzles); the hint ladder prefers it over lines[0]. */
  solution?: string[]
  proposed?: ProposedMove
  level?: CoachLevel
  question?: string
  tablebase?: TablebaseFacts | null
  /** Authored endgame plan text. */
  plan?: string
  repertoire?: RepertoireNote
}

/** The first move of the solution, used to judge whether a text gives the answer away. */
export interface SolutionFirst {
  san: string
  from: Square
  to: Square
  piece: PieceSymbol
}
