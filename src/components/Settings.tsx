// The gear on the review page (T-6): explanation depth and hint mode. A change is saved and applied at once.
// The panel floats over the page, anchored to the gear, so opening it moves nothing on the page.

import { useEffect, useId, useRef, useState } from 'react'
import type { Depth, HintMode, Settings } from '../lib/settings'

const DEPTH_LABEL: Record<Depth, string> = { short: 'Short', normal: 'Normal', deep: 'Deep' }
const HINT_LABEL: Record<HintMode, string> = {
  first: 'Hints first',
  answer: 'Show answer right away',
  none: 'No hints',
}

interface Props {
  settings: Settings
  onChange: (s: Settings) => void
}

export function SettingsButton({ settings, onChange }: Props) {
  const [open, setOpen] = useState(false)
  const id = useId()
  const box = useRef<HTMLDivElement | null>(null)
  const gear = useRef<HTMLButtonElement | null>(null)

  useEffect(() => {
    if (!open) return
    // preventScroll: on a phone the gear may sit under the sticky board, and closing must not jump the page.
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      setOpen(false)
      gear.current?.focus({ preventScroll: true })
    }
    // A click or tap elsewhere closes the panel and still does what it was meant to. On click, not pointerdown, so
    // focus has already moved: when it went to a control it stays there, otherwise it comes back to the gear.
    const onClick = (e: MouseEvent) => {
      if (box.current?.contains(e.target as Node)) return
      setOpen(false)
      const focused = document.activeElement
      if (!focused || focused === document.body) gear.current?.focus({ preventScroll: true })
    }
    document.addEventListener('keydown', onKey)
    document.addEventListener('click', onClick)
    return () => {
      document.removeEventListener('keydown', onKey)
      document.removeEventListener('click', onClick)
    }
  }, [open])

  return (
    <div className="settings" ref={box}>
      <button
        ref={gear}
        className="gear"
        aria-label="Settings"
        aria-expanded={open}
        aria-controls={id}
        title="Settings"
        onClick={() => setOpen((o) => !o)}
      >
        ⚙
      </button>
      {open && (
        <div className="settings-panel" id={id} role="group" aria-label="Settings">
          <fieldset>
            <legend>Explanation depth</legend>
            {(Object.keys(DEPTH_LABEL) as Depth[]).map((d) => (
              <label key={d}>
                <input
                  type="radio"
                  name={`${id}-depth`}
                  checked={settings.depth === d}
                  onChange={() => onChange({ ...settings, depth: d })}
                />
                {DEPTH_LABEL[d]}
              </label>
            ))}
          </fieldset>
          <fieldset>
            <legend>Hints</legend>
            {(Object.keys(HINT_LABEL) as HintMode[]).map((h) => (
              <label key={h}>
                <input
                  type="radio"
                  name={`${id}-hints`}
                  checked={settings.hints === h}
                  onChange={() => onChange({ ...settings, hints: h })}
                />
                {HINT_LABEL[h]}
              </label>
            ))}
          </fieldset>
        </div>
      )}
    </div>
  )
}
