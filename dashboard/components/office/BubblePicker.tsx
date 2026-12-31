'use client'

// "Show names for": Everyone, Working only, Nobody. Sits at the right of the 3D office.
//
// OfficeView renders it inside its own <section>, the element passed to
// requestFullscreen, so it is drawn and clickable in full screen. It is outside
// .ofc-stage on purpose: that element is role="img", which hides its children from a
// screen reader. Buttons, not radio inputs, so the `f` and `a` keys keep working after a
// click (isFullscreenKey ignores a key pressed inside an INPUT).

import { useCallback, useLayoutEffect, useState } from 'react'
import { Check } from 'lucide-react'
import { BUBBLE_CHOICES, readShown, saveShown, type BubblesShown } from '@/lib/office/bubbles'

const store = () => window.localStorage

/** The choice, kept in this browser. Read before the first paint, so no bubble flashes. */
export function useBubblesShown(): [BubblesShown, (next: BubblesShown) => void] {
  const [shown, setShown] = useState<BubblesShown>('everyone')
  useLayoutEffect(() => { setShown(readShown(store)) }, [])
  const choose = useCallback((next: BubblesShown) => {
    setShown(next)
    saveShown(store, next)
  }, [])
  return [shown, choose]
}

export default function BubblePicker({ shown, onChoose }: { shown: BubblesShown; onChoose: (next: BubblesShown) => void }) {
  return (
    <div className="ofc-names" role="group" aria-labelledby="ofc-names-h" data-bubbles={shown}>
      <span className="ofc-names-h" id="ofc-names-h">Show names for</span>
      {BUBBLE_CHOICES.map((c) => (
        <button key={c.id} type="button" className="ofc-names-btn" data-bubbles-choice={c.id} aria-pressed={shown === c.id} onClick={() => onChoose(c.id)}>
          <span className="ofc-names-tick" aria-hidden>{shown === c.id ? <Check size={14} strokeWidth={3} /> : null}</span>
          {c.label}
        </button>
      ))}
    </div>
  )
}
