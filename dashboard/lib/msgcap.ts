/**
 * Rafiul's messages are stored up to MSG_CAP characters. When more were sent, the
 * stored text says so at the end, so a cut order never reads as complete
 * (his order of 28 Dec was cut at 2,000 characters mid-sentence with no sign).
 */
export const MSG_CAP = 20000

export function capMessage(input: unknown): { text: string; truncated: boolean; sentLength: number } {
  const full = String(input ?? '').trim()
  if (full.length <= MSG_CAP) return { text: full, truncated: false, sentLength: full.length }
  return {
    text: `${full.slice(0, MSG_CAP)} [TRUNCATED: ${full.length - MSG_CAP} more characters were sent and not stored]`,
    truncated: true,
    sentLength: full.length,
  }
}
