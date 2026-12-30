import { redirect } from 'next/navigation'

// "/" is the Overview. This page sits outside the (shell) group so a redirect never
// server-renders the shell first (a server/client difference, qa-r2 CE1).
// Old links keep working: the view switch of the previous shell
// (?view=wall, ?view=office) and the board's ?agent=<runId>:<agentId> panel.
// ?view=wall opened the wall, which was removed in run 3; it lands on the Org chart.
export default async function Home({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams
  const q = new URLSearchParams()
  for (const [k, v] of Object.entries(sp)) if (typeof v === 'string' && k !== 'view') q.set(k, v)
  const s = q.toString()
  if (sp.view === 'wall') redirect(`/chart${s ? `?${s}` : ''}`)
  if (sp.view === 'office') redirect(`/office${s ? `?${s}` : ''}`)
  if (typeof sp.agent === 'string' && sp.agent.includes(':')) redirect(`/departments?${s}`)
  redirect(`/overview${s ? `?${s}` : ''}`)
}
