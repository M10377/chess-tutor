// The gear on the review page (T-6): explanation depth and hint mode. A change is saved and applied at once.

import { useId, useState } from 'react'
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
  return (
    <div className="settings">
      <button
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
        <div className="settings-panel" id={id}>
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
