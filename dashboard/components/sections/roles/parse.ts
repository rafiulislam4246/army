// roles/<slug>/ROLE.md read as a card, and the cards grouped by department through
// company.json's designations index. Pure, no imports: the API route and
// test/roles-cards.test.js both run it. Read only; nothing here writes to roles/.

export interface RoleCard {
  slug: string
  name: string
  department: string | null
  floor: number | null
  aliases: string[]
  accountableFor: string | null
  deliverable: string | null
  question: string | null
  reportsTo: string | null
  verifiedBy: string | null
  scale: string | null
}

export interface Department {
  id: string
  name: string
  floor?: number | null
  designations?: { slug: string; name?: string; role?: boolean }[]
}

export interface RoleGroup {
  id: string
  name: string
  floor: number | null
  cards: RoleCard[]
  /** Designations this department lists that have no ROLE.md yet. */
  withoutCard: number
}

function cell(text: string, label: string): string | null {
  for (const line of text.split('\n')) {
    const m = /^\|\s*([^|]+?)\s*\|\s*(.+?)\s*\|\s*$/.exec(line)
    if (m && m[1] === label) return m[2].replace(/\s*\\\|\s*/g, ' | ').trim() || null
  }
  return null
}

export function parseRoleCard(text: string, slug: string): RoleCard {
  const name = /^#\s+(.+)$/m.exec(text)?.[1]?.trim() ?? slug
  const dep = /department \*\*([^*]+)\*\*(?: \(floor (\d+)\))?/.exec(text)
  const aka = /^Also answers to:\s*(.+)$/m.exec(text)?.[1] ?? ''
  return {
    slug,
    name,
    department: dep?.[1]?.trim() ?? null,
    floor: dep?.[2] ? Number(dep[2]) : null,
    aliases: [...aka.matchAll(/`([^`]+)`/g)].map((x) => x[1]),
    accountableFor: cell(text, 'Accountable for'),
    deliverable: cell(text, 'Deliverable'),
    question: cell(text, 'The one question it answers'),
    reportsTo: cell(text, 'Reports to'),
    verifiedBy: cell(text, 'Verified by'),
    scale: cell(text, 'Scale'),
  }
}

type Placeable = Pick<RoleCard, 'slug' | 'name' | 'department' | 'floor'>

/**
 * One group per company.json department, in floor order, cards in the order the
 * department lists its designations. A card the index does not list goes under the
 * department its own ROLE.md names; a card that names none it can match goes to
 * "unfiled", so no card is ever dropped.
 */
export function groupByDepartment<T extends Placeable>(cards: T[], departments: Department[]): (Omit<RoleGroup, 'cards'> & { cards: T[] })[] {
  const ordered = [...departments].sort((a, b) => (a.floor ?? 99) - (b.floor ?? 99))
  const bySlug = new Map(cards.map((c) => [c.slug, c]))
  const placed = new Set<string>()
  const groups = ordered.map((d) => {
    const list: T[] = []
    for (const des of d.designations ?? []) {
      const c = bySlug.get(des.slug)
      if (c && !placed.has(c.slug)) { list.push(c); placed.add(c.slug) }
    }
    const withoutCard = (d.designations ?? []).filter((x) => !bySlug.has(x.slug)).length
    return { id: d.id, name: d.name, floor: d.floor ?? null, cards: list, withoutCard }
  })
  const unfiled: T[] = []
  for (const c of cards) {
    if (placed.has(c.slug)) continue
    const g = groups.find((x) => c.department && x.name.toLowerCase() === c.department.toLowerCase())
    if (g) g.cards.push(c)
    else unfiled.push(c)
    placed.add(c.slug)
  }
  if (unfiled.length) groups.push({ id: 'unfiled', name: 'Not in any department', floor: null, cards: unfiled, withoutCard: 0 })
  return groups
}
