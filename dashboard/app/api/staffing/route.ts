import path from 'node:path'
import { NextResponse } from 'next/server'
import { refuseUnlessSameOrigin } from '@/lib/guard'
import { readJsonBody } from '@/lib/body'
import { nothingSaved } from '@/lib/postWrite'
import { RUNS, readJson } from '@/lib/state'
import { parseRoleCard } from '@/components/sections/roles/parse'
import {
  cliIdOfCard, parsePatterns, parseSaveBody, planRelPath, preparePlan,
  type RoleCardLite, type RosterAgent,
} from '@/components/staffing/model'
import {
  catalogueDepartments, cliDryRun, modelFigures, planFileFor, readRoleTexts, readSavedPlans, readText, writePlanFile,
} from '@/components/staffing/save'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const NO_STORE = { 'cache-control': 'no-store' }
const ROOT = () => path.dirname(RUNS)

function cards(root: string): RoleCardLite[] {
  return readRoleTexts(root).map(({ slug, text }) => {
    const c = parseRoleCard(text, slug)
    return {
      slug, name: c.name, department: c.department, question: c.question, accountableFor: c.accountableFor,
      deliverable: c.deliverable, reportsTo: c.reportsTo, verifiedBy: c.verifiedBy, cliId: cliIdOfCard(text),
    }
  })
}

// Read only. Everything the /staffing screen recommends from: the role cards, the org
// patterns, the departments the CLI accepts, the per-model cost figures, and any plan
// already saved. The project list itself is the live snapshot the shell already holds.
export async function GET() {
  const root = ROOT()
  const md = readText(root, 'docs/ORG-PATTERNS.md')
  return NextResponse.json({
    cards: cards(root),
    patterns: md ? parsePatterns(md) : [],
    departments: catalogueDepartments(root),
    figures: await modelFigures(root, RUNS),
    saved: readSavedPlans(root),
  }, { headers: NO_STORE })
}

// Save writes one file, staffing/<runId>.plan.json, and nothing else: no army.json,
// no event, no run. The run id is the only input that reaches the path. Before it
// writes, the real `army plan --file` runs on a throwaway copy, so the screen cannot
// write a plan the CLI would refuse.
export async function POST(request: Request) {
  const refused = refuseUnlessSameOrigin(request)
  if (refused) return nothingSaved(refused)
  const parsed = await readJsonBody(request)
  if (!parsed.ok) return nothingSaved(NextResponse.json({ error: parsed.error }, { status: parsed.status }))
  const body = parseSaveBody(parsed.body)
  if (!body.ok) return nothingSaved(NextResponse.json({ error: body.error }, { status: 400 }))

  const root = ROOT()
  const file = planFileFor(root, RUNS, body.body.runId)
  if (!file) return nothingSaved(NextResponse.json({ error: `no run ${body.body.runId}` }, { status: 404 }))
  const army = readJson<{ project?: string; phase?: string; agents?: RosterAgent[]; tasks?: { id: string; state?: string; evidence?: unknown }[] } | null>(path.join(RUNS, body.body.runId, 'army.json'), null)
  if (!army || !Array.isArray(army.agents)) return nothingSaved(NextResponse.json({ error: 'army.json is unreadable; not saved' }, { status: 500 }))
  if (body.body.basis.kind === 'roster' && !army.agents.length) {
    return nothingSaved(NextResponse.json({ error: 'basis "roster" but this run has no roster; start from a pattern' }, { status: 400 }))
  }

  const prepared = preparePlan(body.body, {
    cards: cards(root),
    departments: catalogueDepartments(root),
    roster: army.agents,
    phase: army.phase,
    tasks: Array.isArray(army.tasks) ? army.tasks : [],
    project: army.project ?? body.body.runId,
    savedAt: new Date().toISOString(),
  })
  if (!prepared.ok) return nothingSaved(NextResponse.json({ error: prepared.errors.join(' '), errors: prepared.errors, issues: prepared.issues }, { status: 422 }))

  const cli = await cliDryRun(root, RUNS, body.body.runId, prepared.plan)
  if (!cli.ok) {
    return nothingSaved(NextResponse.json({ error: `army plan --file refused it: ${cli.message || `exit ${cli.code}`}`, errors: [cli.message] }, { status: 422 }))
  }
  writePlanFile(file, prepared.plan)
  return NextResponse.json({
    file: planRelPath(body.body.runId),
    agents: prepared.plan.agents.length,
    cli: `army plan --file on a sandbox copy: exit 0, ${cli.agents} agents loaded`,
    plan: prepared.plan,
  }, { headers: NO_STORE })
}
