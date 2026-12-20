// The side-column half of retry mode (T-5). Its state and the board options come from lib/useRetry.ts.

import type { KeyMoment } from '../lib/keyMoments'
import { isSolving, type RetryController } from '../lib/useRetry'

interface PanelProps {
  retry: RetryController
  /** The moment after this one in the key moments list, if any. */
  next?: KeyMoment
  onNext: (m: KeyMoment) => void
  onBack: () => void
}

/** The side-column half of retry mode: prompt, verdict, hints and buttons. */
export function RetryPanel({ retry, next, onNext, onBack }: PanelProps) {
  const { moment, state, ready, coached } = retry
  if (!moment) return null
  const solving = isSolving(state)
  const done = state.status === 'correct' || state.status === 'revealed'
  const side = moment.color === 'w' ? 'White' : 'Black'

  return (
    <section className="retry">
      <h3>
        Retry {Math.ceil(moment.ply / 2)}{moment.color === 'w' ? '.' : '...'} ({side} to move)
      </h3>
      <p>You played <b>{moment.san}</b> here. Find something better.</p>
      {!ready ? (
        <p className="muted">Analyzing this position...</p>
      ) : (
        <>
          {state.message && <p className={`puzzle-msg ${state.status}`}>{state.message}</p>}
          {state.status === 'correct' && coached && <p>{coached.explanation.short}</p>}
          {state.status === 'revealed' && coached && <p>{coached.explanation.normal}</p>}
          {state.hintLevel > 0 && coached && (
            <ol className="retry-hints">
              {coached.hints.slice(0, state.hintLevel).map((h) => (
                <li key={h}>{h}</li>
              ))}
            </ol>
          )}
          <div className="row">
            {state.status === 'wrong' && <button onClick={retry.tryAgain}>Try again</button>}
            {solving && state.status !== 'checking' && (
              <>
                <button onClick={retry.hint} disabled={state.hintLevel >= 3 || !coached}>Hint</button>
                <button onClick={retry.reveal}>Show answer</button>
              </>
            )}
            {done && (
              <>
                <button onClick={onBack}>Back to review</button>
                {next && (
                  <button className="primary" onClick={() => onNext(next)}>Next key moment</button>
                )}
              </>
            )}
          </div>
          {solving && <p className="muted small">Drag a piece, or tap it and then tap where it should go.</p>}
        </>
      )}
    </section>
  )
}
