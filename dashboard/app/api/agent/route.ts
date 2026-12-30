import fs from 'node:fs'
import path from 'node:path'
import { NextResponse } from 'next/server'
import { RUNS, readJson, safeRun } from '@/lib/state'
import { readRoleText, readSkillDescription, resolveSkillFile, tildePath } from '@/lib/skills'
import type { Agent, ArmyEvent } from '@/lib/types'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

// Read only. Everything the agent detail panel needs that the snapshot does not
// carry: the agent's whole event history (the snapshot keeps the last 200 run-wide),
// where each assigned skill resolves on disk and the plain `description:` from its
// frontmatter, what it was taught, and a short plain-English summary of its role
// read from the role's own ROLE.md. The pure parts live in lib/skills.ts so the
// dashboard test suite can load them without pulling in next/server.

function slug(s: string): string {
  return String(s).toLowerCase().trim().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '')
}

export function GET(request: Request) {
  const url = new URL(request.url)
  const runId = url.searchParams.get('run')
  const agentId = url.searchParams.get('agent')
  const dir = safeRun(runId)
  if (!dir || !runId || !agentId) return NextResponse.json({ error: 'bad run or agent' }, { status: 400 })

  const army = readJson<{ agents?: Agent[] }>(path.join(dir, 'army.json'), {})
  const agent = (army.agents ?? []).find((a) => a.id === agentId)
  if (!agent) return NextResponse.json({ error: 'no such agent' }, { status: 404 })

  const events: ArmyEvent[] = []
  try {
    for (const line of fs.readFileSync(path.join(dir, 'events.ndjson'), 'utf8').split('\n')) {
      if (!line) continue
      try {
        const e = JSON.parse(line) as ArmyEvent
        if (e.agent === agentId) events.push(e)
      } catch { /* partial line */ }
    }
  } catch { /* no events yet */ }

  const skills = (agent.skills ?? []).map((name) => {
    const abs = resolveSkillFile(name)
    return {
      name,
      resolvedFrom: abs ? tildePath(abs) : null,
      description: readSkillDescription(abs),
    }
  })

  const root = path.dirname(RUNS)
  const training: { file: string; text: string }[] = []
  for (const key of [agent.designation, agent.role, agent.id]) {
    if (!key) continue
    const rel = path.join('roles', slug(key), 'TRAINING.md')
    if (training.some((t) => t.file === rel)) continue
    try {
      training.push({ file: rel, text: fs.readFileSync(path.join(root, rel), 'utf8').slice(0, 6000) })
    } catch { /* not trained */ }
  }

  const roleText = readRoleText(root, agent.designation)

  return NextResponse.json(
    { events, skills, training, roleDocs: agent.roleDocs ?? null, roleText },
    { headers: { 'cache-control': 'no-store' } },
  )
}
