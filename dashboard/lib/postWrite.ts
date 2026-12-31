// Sending one of Rafiul's changes from the browser, and saying truthfully how it went.
//
// fetch() does not throw on a refusal, so a caller that never reads the reply shows
// nothing when a save is refused. Four outcomes, because they need different words:
//
//   saved    the server said yes
//   refused  the server said no, and said that it wrote nothing
//   maybe    the server said no, and nothing says whether it wrote: it lost the run's lock
//            while saving, it crashed, or it is an older reply without the mark
//   unknown  no answer came back at all
//
// The server tells "refused" from "maybe" with the x-army-saved header, never with the
// words of its error. This file holds both ends, the mark and the reading of it.

export const SAVED_HEADER = 'x-army-saved'

/** Server: marks a refusal made before anything was written. Never mark a reply that is not sure. */
export function nothingSaved<R extends Response>(refusal: R): R {
  refusal.headers.set(SAVED_HEADER, 'no')
  return refusal
}

export type Posted = 'saved' | 'refused' | 'maybe' | 'unknown'

/** The outcome, and the reply's JSON when it had any. */
export async function postForReply(url: string, body: unknown): Promise<{ posted: Posted; reply: unknown }> {
  let r: Response
  try {
    r = await fetch(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    })
  } catch {
    return { posted: 'unknown', reply: null }
  }
  const reply: unknown = await r.json().catch(() => null)
  return { posted: r.ok ? 'saved' : r.headers.get(SAVED_HEADER) === 'no' ? 'refused' : 'maybe', reply }
}

export async function postWrite(url: string, body: unknown): Promise<Posted> {
  return (await postForReply(url, body)).posted
}

/** What he was saving. Each is looked for in a different place. */
export type SaveKind = 'message' | 'control' | 'answer' | 'plan' | 'turn' | 'conversation'

const LOOK: Record<SaveKind, string> = {
  message: 'Look for it under Sent on the Orders page before you send it again.',
  control: 'The control here shows what the run has now. Give it a few seconds and look before you change it again.',
  answer: 'If it was saved, this question leaves the list in a few seconds. Look for that before you answer again.',
  plan: 'Look at the plan that is saved on the Staffing page before you save again.',
  turn: 'Look at the conversation above before you send it again. Sending the same words again adds no second turn.',
  conversation: 'Give it a few seconds, and look whether it is open or closed here before you press again.',
}

/** The page to look on, when it is not the one he is on. It opens in a new tab, so what he typed stays. */
const PAGE: Partial<Record<SaveKind, { name: string; href: string }>> = {
  message: { name: 'Orders', href: '/orders' },
  plan: { name: 'Staffing', href: '/staffing' },
}

export interface NotSavedWords { why: string; next: string; page: { name: string; href: string } | null }

/** What to tell Rafiul after a change that did not go through; null when it saved. */
export function notSaved(posted: Posted, kind: SaveKind): NotSavedWords | null {
  if (posted === 'saved') return null
  const again = { next: 'Try again in a moment.', page: null }
  const look = { next: LOOK[kind], page: PAGE[kind] ?? null }
  const sent = kind === 'message' || kind === 'turn'
  if (posted === 'refused') return { why: sent ? 'Not sent. Nothing was saved.' : 'Nothing was saved.', ...again }
  if (posted === 'maybe') return { why: `This may have been ${sent ? 'sent' : 'saved'}.`, ...look }
  // A second message or plan is not harmless, so those say where to look here too. A turn says that it is.
  return { why: 'The dashboard did not answer, so this may not have been saved.', ...(PAGE[kind] || kind === 'turn' ? look : again) }
}
