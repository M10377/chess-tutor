// Retrying a key moment: judging the learner's move, saying what goes wrong after a bad one, and the state of one
// attempt. Pure (no browser or Vite globals), so it is tested in Node; the Puzzles tab shares the judging rules.

import { coachLine } from './coach/position'
import type { EngineEval } from './uci'
import { whiteCp, winPercent } from './review'
import { schedule, type Puzzle } from './store'

/** A move is accepted if it's the engine's choice or keeps nearly the same winning chances. */
export const TOLERANCE = 4
export const CHECK_DEPTH = 14

type Color = 'w' | 'b'
const sideName = (c: Color) => (c === 'w' ? 'White' : 'Black')
const other = (c: Color): Color => (c === 'w' ? 'b' : 'w')

/** The mover's winning chances (0-100) from a White-relative eval. */
const moverWin = (e: EngineEval, mover: Color) => winPercent((mover === 'w' ? 1 : -1) * whiteCp(e))

export type KnownVerdict = 'best' | 'tolerated' | 'played' | 'unknown'

export interface KnownFacts {
  bestUci: string
  /** The move from the game. */
  playedUci: string
  /** Cached MultiPV lines for the position, White-relative, best first. */
  lines: EngineEval[]
  moverColor: Color
  /** Mover's winning chances with the best move. */
  bestWin: number
}

/**
 * What can be said about a move without asking the engine. 'unknown' means the caller has to evaluate it.
 * The tolerance check comes before 'played' so a game move that the engine rates nearly as good is not called wrong.
 */
export function judgeKnown(uci: string, f: KnownFacts): KnownVerdict {
  if (uci === f.bestUci) return 'best'
  const line = f.lines.find((l) => (l.pv[0] ?? l.bestMove) === uci)
  if (line && moverWin(line, f.moverColor) >= f.bestWin - TOLERANCE) return 'tolerated'
  if (uci === f.playedUci) return 'played'
  return 'unknown'
}

/** Whether a move is good enough, from the engine's eval of the position after it (as the Puzzles tab judges). */
export function judgeEval(
  evalAfter: EngineEval,
  moverColor: Color,
  bestWin: number,
  { finished, mateDelivered }: { finished: boolean; mateDelivered: boolean },
): boolean {
  const win = mateDelivered ? 100 : finished ? 50 : moverWin(evalAfter, moverColor)
  return win >= bestWin - TOLERANCE
}

export interface RefutationFacts {
  san: string
  fenAfter: string
  /** The engine's eval of the position after the move, White-relative. */
  reply: EngineEval
  moverColor: Color
}

/** Moves of a normal refutation to show: enough to see the point, few enough to read at a glance. */
const REPLY_MOVES = 4

/** Below this many centipawns either way the position is called level. */
const LEVEL_CP = 30

/**
 * What the opponent does after a bad move. Every move named comes from the engine's pv, and the consequence comes
 * only from the eval, so the text never claims more than the engine said.
 */
export function refutationText({ san, fenAfter, reply, moverColor }: RefutationFacts): string {
  const opp = other(moverColor)
  const line = coachLine(fenAfter, reply).line
  if (!line.length) return `After ${san}, the game is over`
  const head = `After ${san}, ${sideName(opp)} has`
  if (reply.mate !== undefined && reply.mate !== 0) {
    const oppMates = (reply.mate > 0) === (opp === 'w')
    // The whole mating line: it is short, and the mate is the point.
    if (oppMates) return `${head} ${line.join(' ')}: a forced mate`
    return `${head} ${line.slice(0, REPLY_MOVES).join(' ')}: ${sideName(moverColor)} still has a forced mate`
  }
  const cp = reply.cp ?? 0
  const consequence =
    Math.abs(cp) < LEVEL_CP
      ? 'that leaves the position about level'
      : `that leaves ${cp > 0 ? 'White' : 'Black'} about ${(Math.abs(cp) / 100).toFixed(1)} pawns ahead`
  return `${head} ${line.slice(0, REPLY_MOVES).join(' ')}: ${consequence}`
}

// ---- One retry attempt -------------------------------------------------------

export type RetryStatus = 'solving' | 'checking' | 'wrong' | 'correct' | 'revealed'

export interface RetryState {
  status: RetryStatus
  hintLevel: 0 | 1 | 2 | 3
  /** Moves judged so far. */
  attempts: number
  message: string
}

export type RetryAction =
  | { type: 'checking'; message?: string }
  | { type: 'judged'; correct: boolean; message: string }
  | { type: 'tryAgain' }
  | { type: 'hint' }
  | { type: 'reveal'; message: string }

export const initialRetry: RetryState = { status: 'solving', hintLevel: 0, attempts: 0, message: '' }

/** Solved and revealed are final: later moves must not turn a helped attempt into a clean one. */
const done = (s: RetryState) => s.status === 'correct' || s.status === 'revealed'

export function retryReducer(s: RetryState, a: RetryAction): RetryState {
  switch (a.type) {
    case 'checking':
      return s.status === 'solving' ? { ...s, status: 'checking', message: a.message ?? '' } : s
    case 'judged':
      if (done(s)) return s
      return { ...s, status: a.correct ? 'correct' : 'wrong', attempts: s.attempts + 1, message: a.message }
    case 'tryAgain':
      return s.status === 'wrong' ? { ...s, status: 'solving', message: '' } : s
    case 'hint':
      if (done(s)) return s
      return { ...s, hintLevel: Math.min(3, s.hintLevel + 1) as RetryState['hintLevel'] }
    case 'reveal':
      return done(s) ? s : { ...s, status: 'revealed', message: a.message }
  }
}

export type RetryOutcome = 'clean' | 'helped'

/** Clean only for a first-try solve with no hint and no reveal; anything else (including unfinished) is helped. */
export function outcome(s: RetryState): RetryOutcome {
  return s.status === 'correct' && s.attempts === 1 && s.hintLevel === 0 ? 'clean' : 'helped'
}

/**
 * Feed a retry into the puzzle's spaced repetition. Key moments without a puzzle (inaccuracies, games without a
 * known user, hopeless positions) leave the list as it is.
 */
export function recordOutcome(puzzles: Puzzle[], puzzleId: string, result: RetryOutcome, now: number): Puzzle[] {
  if (!puzzles.some((p) => p.id === puzzleId)) return puzzles
  return puzzles.map((p) => (p.id === puzzleId ? schedule(p, result === 'clean', now) : p))
}
