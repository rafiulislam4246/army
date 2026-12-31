import { notSaved, type Posted, type SaveKind } from '@/lib/postWrite'

/**
 * The words for a change that did not go through, the same everywhere one is shown.
 * `reason` is the server's own sentence, shown only when it is certain nothing was saved.
 * `still` says what a control still is, so it is shown only when nothing was saved: with no
 * answer the save may have landed, and the control may have changed.
 */
export default function NotSaved({ posted, kind, runId, reason, still }: {
  posted: Posted
  kind: SaveKind
  runId: string
  reason?: string
  still?: string
}) {
  const words = notSaved(posted, kind)
  if (!words) return null
  const { why, next, page } = words
  return (
    <>
      {why}{still && posted === 'refused' ? ` ${still}` : ''} {posted === 'refused' && reason ? reason : next}
      {page ? <>{' '}<a href={`${page.href}?run=${encodeURIComponent(runId)}`} target="_blank" rel="noreferrer" className="clip-toggle">Open {page.name} in a new tab</a></> : null}
    </>
  )
}
