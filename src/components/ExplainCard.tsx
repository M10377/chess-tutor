// The explanation card (T-6): shown once a retry is solved or its answer is shown. The coach's words at the depth the
// learner chose, and the engine's main line, which the board steps through.

import type { ReactNode } from 'react'
import type { LineMove } from '../lib/useRetry'

interface Props {
  text: string
  line: LineMove[]
  /** Moves of the line the board shows; 0 is the position before the move. */
  step: number
  onStep: (step: number) => void
  /** Shown at the foot of the card: the chat handoff buttons. */
  children?: ReactNode
}

export function ExplainCard({ text, line, step, onStep, children }: Props) {
  return (
    <section className="explain-card">
      <p className="explain-text">{text}</p>
      {line.length > 0 && (
        <>
          <div className="explain-line">
            <span className="muted small">Main line:</span>
            {line.map((m, i) => (
              <button
                key={i}
                className={`line-move ${i + 1 === step ? 'active' : ''}`}
                aria-current={i + 1 === step ? 'step' : undefined}
                onClick={() => onStep(i + 1)}
              >
                {m.san}
              </button>
            ))}
          </div>
          <div className="row explain-steps">
            <button onClick={() => onStep(step - 1)} disabled={step === 0} aria-label="Step back in the line">
              ◀
            </button>
            <button onClick={() => onStep(step + 1)} disabled={step >= line.length} aria-label="Step forward in the line">
              ▶
            </button>
            <span className="muted small explain-step">
              {step === 0 ? 'Green arrow: the next move of the line.' : `${step} of ${line.length}`}
            </span>
          </div>
        </>
      )}
      {children && <div className="row">{children}</div>}
    </section>
  )
}
