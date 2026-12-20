// Runs Stockfish (WASM, single-threaded "lite" build) in a Web Worker and speaks UCI to it.
// Single-threaded so it works on static hosts like GitHub Pages without special headers.

import { collectLines, type EngineEval, type LineCollector } from './uci'

export type { EngineEval }

const ENGINE_URL = `${import.meta.env.BASE_URL}stockfish/stockfish-19-lite-single.js`

export class Engine {
  private worker: Worker
  private ready: Promise<void>
  private listeners = new Set<(line: string) => void>()
  private queue: Promise<unknown> = Promise.resolve()
  // Rejects whatever is waiting on the worker. Without it a worker that fails to load or crashes leaves every search
  // waiting for ever.
  private failures = new Set<(e: Error) => void>()
  /** True once the worker has reported an error: its searches fail, and getEngine() starts a new engine. */
  broken = false

  constructor(url = ENGINE_URL) {
    this.worker = new Worker(url)
    this.worker.onmessage = (e: MessageEvent) => {
      const line = String(e.data)
      for (const l of this.listeners) l(line)
    }
    this.worker.onerror = (e: ErrorEvent) => {
      e.preventDefault()
      this.broken = true
      const err = new Error(`The engine stopped: ${e.message || 'worker error'}`)
      for (const fail of this.failures) fail(err)
      this.failures.clear()
      this.listeners.clear()
    }
    this.ready = this.waitFor('uciok', () => this.send('uci'))
      .then(() => this.send('setoption name Hash value 32'))
      .then(() => this.waitFor('readyok', () => this.send('isready')))
      .then(() => undefined)
  }

  private send(cmd: string) {
    this.worker.postMessage(cmd)
  }

  private waitFor(token: string, start: () => void, onLine?: (line: string) => void): Promise<string> {
    return new Promise((resolve, reject) => {
      if (this.broken) {
        reject(new Error('The engine stopped.'))
        return
      }
      const l = (line: string) => {
        onLine?.(line)
        if (line.startsWith(token)) {
          this.listeners.delete(l)
          this.failures.delete(reject)
          resolve(line)
        }
      }
      this.listeners.add(l)
      this.failures.add(reject)
      start()
    })
  }

  /**
   * One search of `fen` to `depth` with `multipv` lines. Calls are queued, one search at a time. MultiPV is set before
   * every search because the option sticks in the engine: a 3-line search must not leak into the next 1-line one.
   */
  private search(fen: string, depth: number, multipv: number): Promise<LineCollector> {
    const run = async (): Promise<LineCollector> => {
      await this.ready
      const lines = collectLines(fen)
      await this.waitFor(
        'bestmove',
        () => {
          this.send(`setoption name MultiPV value ${multipv}`)
          this.send(`position fen ${fen}`)
          this.send(`go depth ${depth}`)
        },
        (line) => lines.push(line),
      )
      return lines
    }
    const p = this.queue.then(run, run)
    this.queue = p.catch(() => undefined)
    return p
  }

  /** Evaluate a position (FEN) to the given depth: the engine's best line. */
  async evaluate(fen: string, depth: number): Promise<EngineEval> {
    return (await this.search(fen, depth, 1)).main()
  }

  /** The engine's `multipv` best lines for a position, best first. Empty when the game is over. */
  async evaluateLines(fen: string, depth: number, multipv: number): Promise<EngineEval[]> {
    return (await this.search(fen, depth, multipv)).lines()
  }

  terminate() {
    this.worker.terminate()
    this.listeners.clear()
  }
}
