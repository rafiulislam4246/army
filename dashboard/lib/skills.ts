// Pure helpers the agent API route uses: how a skill name resolves to a SKILL.md
// on disk, what plain-English description that file carries in its frontmatter,
// and the plain text in a role's ROLE.md. Kept out of the API route so the tests
// can load them without pulling in next/server. Skill resolution mirrors
// resolveSkill() in bin/army.mjs; the frontmatter reader handles a single-line
// value, a quoted value, and the `description: |` block form.

import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const HOME = os.homedir()
const SKILL_ROOTS = [path.join(HOME, '.claude', 'skills-library'), path.join(HOME, '.claude', 'skills')]
let pluginCache: { at: number; map: Map<string, string> } | null = null

function pluginSkills(): Map<string, string> {
  if (pluginCache && Date.now() - pluginCache.at < 60000) return pluginCache.map
  const map = new Map<string, string>()
  const walk = (dir: string, depth: number) => {
    if (depth > 6) return
    let ents: fs.Dirent[] = []
    try { ents = fs.readdirSync(dir, { withFileTypes: true }) } catch { return }
    for (const e of ents) {
      if (!e.isDirectory()) continue
      const full = path.join(dir, e.name)
      if (e.name === 'skills') {
        try {
          for (const s of fs.readdirSync(full, { withFileTypes: true })) {
            if (s.isDirectory() && !map.has(s.name)) map.set(s.name, path.join(full, s.name))
          }
        } catch { /* unreadable */ }
      } else walk(full, depth + 1)
    }
  }
  walk(path.join(HOME, '.claude', 'plugins'), 0)
  pluginCache = { at: Date.now(), map }
  return map
}

/** Absolute path of the SKILL.md on disk, or null if no folder on this laptop holds the skill. */
export function resolveSkillFile(name: string): string | null {
  const bare = name.includes(':') ? name.slice(name.indexOf(':') + 1) : name
  for (const root of SKILL_ROOTS) {
    const p = path.join(root, bare, 'SKILL.md')
    if (fs.existsSync(p)) return p
  }
  const hit = pluginSkills().get(bare)
  if (!hit) return null
  const p = path.join(hit, 'SKILL.md')
  return fs.existsSync(p) ? p : null
}

export function tildePath(abs: string): string {
  return abs.startsWith(HOME) ? '~' + abs.slice(HOME.length) : abs
}

function oneLine(s: string): string {
  return s.replace(/\s+/g, ' ').trim()
}

/**
 * Read `description:` out of a SKILL.md frontmatter block. Supports a single-line
 * value, a quoted value (single or double), and the block form `description: |`
 * (or `>`). Returns one line of plain English, or null when the file is missing
 * a description or a frontmatter block at all.
 */
export function readSkillDescription(absFile: string | null): string | null {
  if (!absFile) return null
  let raw: string
  try { raw = fs.readFileSync(absFile, 'utf8') } catch { return null }
  const fm = /^---\s*\r?\n([\s\S]*?)\r?\n---\s*\r?\n?/.exec(raw)
  if (!fm) return null
  const body = fm[1]
  const block = /^description\s*:\s*[|>][-+]?\s*\r?\n((?:[ \t]+[^\r\n]*\r?\n?)+)/m.exec(body)
  if (block) {
    const lines = block[1].split(/\r?\n/).map((l) => l.replace(/^[ \t]+/, '').trim()).filter(Boolean)
    return oneLine(lines.join(' ')) || null
  }
  const inline = /^description\s*:\s*(.+)$/m.exec(body)
  if (!inline) return null
  let v = inline[1].trim()
  if (v.startsWith('"') || v.startsWith("'")) {
    const q = v[0]
    v = v.slice(1)
    if (!v.endsWith(q)) {
      const after = body.slice(body.indexOf(inline[0]) + inline[0].length).split(/\r?\n/).slice(0, 10)
      for (const line of after) {
        v += ' ' + line.trim()
        if (line.trim().endsWith(q)) break
      }
    }
    v = v.replace(/[\s]*["'][\s]*$/, '')
  }
  const out = oneLine(v)
  return out || null
}

/** Plain-English summary of a role, read from `<armyRoot>/roles/<slug>/ROLE.md`. */
export function readRoleText(armyRoot: string, designation: string | null | undefined): {
  title: string
  accountable: string
  question: string
} | null {
  if (!designation) return null
  const file = path.join(armyRoot, 'roles', slug(designation), 'ROLE.md')
  let raw: string
  try { raw = fs.readFileSync(file, 'utf8') } catch { return null }
  const title = /^#\s+(.+)$/m.exec(raw)?.[1].trim() ?? ''
  const row = (key: string) => {
    const re = new RegExp(`\\|\\s*${key}\\s*\\|\\s*([^|]+?)\\s*\\|`, 'i')
    const m = re.exec(raw)
    return m ? m[1].trim() : ''
  }
  const accountable = row('Accountable for')
  const question = row('The one question it answers')
  if (!title && !accountable && !question) return null
  return { title, accountable, question }
}

function slug(s: string): string {
  return String(s).toLowerCase().trim().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '')
}
