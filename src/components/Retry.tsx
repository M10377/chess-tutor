// The side-column half of retry mode (T-5). Its state and the board options come from lib/useRetry.ts.

import type { Ref } from 'react'
import type { KeyMoment } from '../lib/keyMoments'
import type { Settings } from '../lib/settings'
import { isSolving, type RetryController } from '../lib/useRetry'
import { AskClaude } from './AskClaude'
import { ExplainCard } from './ExplainCard'

interface PanelProps {
  retry: RetryController
  /** The moment after this one in the key moments list, if any. */
  next?: KeyMoment
  onNext: (m: KeyMoment) => void
  onBack: () => void
  settings: Settings
  /** The chat handoff for this moment: 'hint' while it is being solved, 'explain' on the explanation card. */
  ask: (mode: 'explain' | 'hint') => string
  /** The panel's section, for scrolling it into view. */
  ref?: Ref<HTMLElement>
}

/** The side-column half of retry mode: prompt, verdict, hints and buttons. */
export function RetryPanel({ retry, next, onNext, onBack, settings, ask, ref }: PanelProps) {
  const { moment, state, ready, coached, skipped } = retry
  if (!moment) return null
  const solving = isSolving(state)
  const done = state.status === 'correct' || state.status === 'revealed'
  const side = moment.color === 'w' ? 'White' : 'Black'

  return (
    <section className="retry" ref={ref}>
      <h3>
        {skipped ? 'Key moment' : 'Retry'} {Math.ceil(moment.ply / 2)}{moment.color === 'w' ? '.' : '...'} ({side} to move)
      </h3>
      <p>
        You played <b>{moment.san}</b> here.{!skipped && ' Find something better.'}
      </p>
      {!ready && retry.linesFailed ? (
        <>
          <p className="line-error" role="alert">The engine could not analyze this position.</p>
          <div className="row">
            <button onClick={retry.retryLines}>Try again</button>
            <button onClick={onBack}>Back to review</button>
          </div>
        </>
      ) : !ready ? (
        <p className="muted">Analyzing this position...</p>
      ) : (
        <>
          {/* Hints first, in the order they were revealed: they came before any verdict or answer below them. */}
          {state.hintLevel > 0 && coached && (
            <ol className="retry-hints">
              {coached.hints.slice(0, state.hintLevel).map((h) => (
                <li key={h}>{h}</li>
              ))}
            </ol>
          )}
          {state.message && <p className={`puzzle-msg ${state.status}`}>{state.message}</p>}
          {done && coached && (
            <ExplainCard
              text={coached.explanation[settings.depth]}
              line={retry.mainLine}
              step={retry.lineStep}
              onStep={retry.setLineStep}
            >
              <AskClaude prompt={() => ask('explain')} />
            </ExplainCard>
          )}
          <div className="row">
            {state.status === 'wrong' && <button onClick={retry.tryAgain}>Try again</button>}
            {solving && state.status !== 'checking' && (
              <>
                {settings.hints !== 'none' && (
                  <button onClick={retry.hint} disabled={state.hintLevel >= 3 || !coached}>Hint</button>
                )}
                <button onClick={retry.reveal}>Show answer</button>
              </>
            )}
          </div>
          {/* 'No hints' means no hints from a chat either. */}
          {solving && state.status !== 'checking' && settings.hints !== 'none' && (
            <div className="row">
              <AskClaude context="for a hint" prompt={() => ask('hint')} />
            </div>
          )}
          {done && (
            <div className="row">
              <button onClick={onBack}>Back to review</button>
              {next && (
                <button className="primary" onClick={() => onNext(next)}>Next key moment</button>
              )}
            </div>
          )}
          {solving && <p className="muted small">Drag a piece, or tap it and then tap where it should go.</p>}
        </>
      )}
    </section>
  )
}
