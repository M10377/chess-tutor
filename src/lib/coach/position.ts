// Adapter from the app's engine results to the coach's input. The app's evals are UCI and White-relative; the coach,
// like the benchmark tasks it was measured on, wants SAN lines scored from the mover's point of view.

import { Chess } from 'chess.js'
import type { EngineEval } from '../uci'
import type { CoachInput, CoachLevel, CoachLine } from './types'

export interface PositionFacts {
  fen: string
  /** Engine lines for `fen`, best first, White-relative as the engine module returns them. */
  lines: EngineEval[]
  /** The move the learner played here, and the engine's best reply in the position after it. */
  played?: { san: string; fenAfter: string; reply: EngineEval }
  level?: CoachLevel
}

/** UCI moves to SAN, stopping at the first move that is not legal (a stale or truncated pv). */
function toSan(fen: string, pv: string[]): string[] {
  const c = new Chess(fen)
  const out: string[] = []
  for (const u of pv) {
    try {
      out.push(c.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] }).san)
    } catch {
      break
    }
  }
  return out
}

/** One engine line from the point of view of the side to move in `fen`; eval text exactly as build-tutor-tasks.mjs. */
export function coachLine(fen: string, e: EngineEval): CoachLine {
  const sign = fen.split(' ')[1] === 'b' ? -1 : 1
  const pv = e.pv.length ? e.pv : e.bestMove ? [e.bestMove] : []
  const line = toSan(fen, pv)
  if (e.mate !== undefined) {
    const mate = sign * e.mate
    return { line, eval: mate > 0 ? `mate in ${mate}` : `gets mated in ${-mate}`, evalCp: Math.sign(mate) * 10000 }
  }
  const cp = sign * (e.cp ?? 0) || 0
  return { line, eval: `${cp >= 0 ? '+' : ''}${(cp / 100).toFixed(2)} pawns`, evalCp: cp }
}

export function positionInput(facts: PositionFacts): CoachInput {
  const input: CoachInput = {
    fen: facts.fen,
    lines: facts.lines.map((e) => coachLine(facts.fen, e)),
    level: facts.level ?? 'improver',
  }
  if (facts.played) {
    const { san, fenAfter, reply } = facts.played
    // fenAfter has the opponent to move, so coachLine scores the reply from the opponent's side.
    input.proposed = { san, legal: true, fenAfter, opponentBest: coachLine(fenAfter, reply) }
  }
  return input
}

/** The coach's level from a chess.com rating string. */
export function levelFromElo(elo?: string): CoachLevel {
  const n = Number(elo)
  if (!elo || !Number.isFinite(n)) return 'improver'
  if (n < 900) return 'beginner'
  if (n >= 1700) return 'club'
  return 'improver'
}
