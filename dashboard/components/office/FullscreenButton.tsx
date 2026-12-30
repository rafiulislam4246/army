'use client'

// The Office section's "Full screen" control, for the shell to render in the server
// HTML (r2-office-fs check 1), before the run and the 3D floor have loaded.
//
// It does not own full screen. A click sends OFFICE_FS_EVENT; the mounted OfficeView
// enters full screen on its own element, in the same click, so the browser still counts
// it as the user's gesture. A click before the office has mounted is remembered and
// honoured when it mounts (the fixed layer if the browser no longer allows the API).
// With this button on the page, mount OfficeView with fullscreenButton={false}, so there
// is one control, not two. The `f` key works either way.

import { Maximize2 } from 'lucide-react'
import './office.css'

export const OFFICE_FS_EVENT = 'army:office-fullscreen'

let pending = false
/** OfficeView calls this once on mount: true if a click came before it was there. */
export function takePendingFullscreen(): boolean {
  const p = pending
  pending = false
  return p
}

export function requestOfficeFullscreen(): void {
  const handled = !window.dispatchEvent(new CustomEvent(OFFICE_FS_EVENT, { cancelable: true }))
  if (!handled) pending = true
}

export default function OfficeFullscreenButton() {
  return (
    <button type="button" className="ofc-fsenter" data-office-fs onClick={requestOfficeFullscreen} title="Full screen (f)" aria-keyshortcuts="f">
      <Maximize2 size={14} aria-hidden />
      Full screen
    </button>
  )
}
