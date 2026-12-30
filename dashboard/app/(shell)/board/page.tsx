import { redirect } from 'next/navigation'

// The board lives in the Departments section. Old links to /board (with
// ?fixture=, ?agent=, ?tab=) keep working and land there.
export default async function BoardRedirect({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams
  const q = new URLSearchParams()
  for (const [k, v] of Object.entries(sp)) {
    if (typeof v === 'string') q.set(k, v)
  }
  const s = q.toString()
  redirect(s ? `/departments?${s}` : '/departments')
}
