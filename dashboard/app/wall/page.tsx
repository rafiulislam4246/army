import { redirect } from 'next/navigation'

// /wall was the radial chain-of-command wall. It was removed in run 3 (the brief:
// "Radial is deleted, not fixed"). The URL stays as a redirect to the Org chart so a
// second-monitor bookmark lands on the same people instead of a 404. The query
// (?run=) is kept, so the chart opens on the run the bookmark named.
export default async function Wall({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams
  const q = new URLSearchParams()
  for (const [k, v] of Object.entries(sp)) if (typeof v === 'string') q.set(k, v)
  const s = q.toString()
  redirect(`/chart${s ? `?${s}` : ''}`)
}
