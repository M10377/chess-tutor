// Reads Stockfish's UCI output. Pure (no browser or Vite globals), so the app's Web Worker engine, the benchmark
// tools and the unit tests all parse engine output the same way.

export interface EngineEval {
  /** Centipawns from White's point of view (undefined when a mate is found). */
  cp?: number
  /** Moves to mate from White's point of view: positive = White mates. */
  mate?: number
  /** Best move in UCI form, e.g. "e2e4". Empty when the game is over. */
  bestMove: string
  /** Principal variation in UCI moves. */
  pv: string[]
  depth: number
}

export interface InfoLine {
  /** 1 = the engine's best line, 2 = the second best, ... */
  multipv: number
  depth: number
  /** From White's point of view, like EngineEval. */
  cp?: number
  mate?: number
  pv: string[]
}

/**
 * One UCI "info" line, scores turned to White's point of view. Null for lines without a score and for
 * lowerbound/upperbound lines: those are aspiration-window guesses, not results.
 */
export function parseInfo(line: string, whiteToMove: boolean): InfoLine | null {
  if (!line.startsWith('info') || !line.includes(' score ')) return null
  if (/ (lower|upper)bound/.test(line)) return null
  const sign = whiteToMove ? 1 : -1
  const cp = line.match(/ score cp (-?\d+)/)
  const mate = line.match(/ score mate (-?\d+)/)
  // `|| 0` so Black's "mate 0" (game over) is 0, not -0.
  return {
    multipv: Number(line.match(/ multipv (\d+)/)?.[1] ?? 1),
    depth: Number(line.match(/ depth (\d+)/)?.[1] ?? 0),
    cp: cp ? sign * Number(cp[1]) || 0 : undefined,
    mate: mate ? sign * Number(mate[1]) || 0 : undefined,
    pv: line.match(/ pv (.+)$/)?.[1].trim().split(/\s+/) ?? [],
  }
}

export interface LineCollector {
  /** Feed one line of engine output. */
  push(line: string): void
  /** The engine's final move from its "bestmove" line; empty when there is none (game over) or none came yet. */
  bestMove(): string
  /** The latest line for each multipv index, best first. Empty when the game is over. */
  lines(): EngineEval[]
  /** The best line, with the engine's final move: what a single-line search returns. */
  main(): EngineEval
}

/** Collects one search's output for the position `fen`. */
export function collectLines(fen: string): LineCollector {
  const whiteToMove = fen.split(' ')[1] === 'w'
  const latest = new Map<number, InfoLine>()
  let best: string | null = null
  const toEval = (l: InfoLine): EngineEval => ({ cp: l.cp, mate: l.mate, bestMove: l.pv[0] ?? '', pv: l.pv, depth: l.depth })
  const bestMove = () => (best && best !== '(none)' ? best : '')
  return {
    push(line) {
      if (line.startsWith('bestmove')) {
        best = line.split(/\s+/)[1] ?? ''
        return
      }
      const info = parseInfo(line, whiteToMove)
      if (info) latest.set(info.multipv, info)
    },
    bestMove,
    lines() {
      // Game over: the engine still prints "score mate 0" (or "cp 0"), but there is no line to play.
      if (best === '(none)') return []
      return [...latest.entries()].sort((a, b) => a[0] - b[0]).map(([, l]) => toEval(l))
    },
    main() {
      const first = latest.get(1)
      if (!first) return { bestMove: '', pv: [], depth: 0 }
      return { ...toEval(first), bestMove: bestMove() }
    },
  }
}
