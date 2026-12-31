// r2-matrix — the /roles section reads roles/<slug>/ROLE.md as written and groups the
// cards by department through company.json's designations index. Read only: these
// tests also prove the parser never needs to write anything.
//
// Run: node --test test/roles-cards.test.js

import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import { parseRoleCard, groupByDepartment } from '../dashboard/components/sections/roles/parse.ts'

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const ROLES = path.join(REPO, 'roles')
const company = JSON.parse(fs.readFileSync(path.join(REPO, 'company.json'), 'utf8'))
const slugs = fs.readdirSync(ROLES).filter((s) => fs.existsSync(path.join(ROLES, s, 'ROLE.md'))).sort()
const read = (s) => fs.readFileSync(path.join(ROLES, s, 'ROLE.md'), 'utf8')

test('every real ROLE.md parses with all five card fields', () => {
  // r5-docs-folders: every catalogue designation but the human Owner has a ROLE.md (was 42).
  const catalogue = JSON.parse(fs.readFileSync(path.join(REPO, 'bin', 'catalogue.json'), 'utf8'))
  assert.equal(slugs.length, catalogue.designations.filter((d) => !d.human).length)
  assert.equal(slugs.length, 96)
  for (const s of slugs) {
    const c = parseRoleCard(read(s), s)
    assert.equal(c.slug, s)
    for (const k of ['name', 'department', 'accountableFor', 'deliverable', 'question', 'reportsTo', 'verifiedBy']) {
      assert.ok(typeof c[k] === 'string' && c[k].length > 2, `${s}.${k} = ${JSON.stringify(c[k])}`)
    }
    assert.ok(Number.isInteger(c.floor), `${s}.floor`)
  }
})

test('fields are the table cells, verbatim', () => {
  const c = parseRoleCard(read('account-executive'), 'account-executive')
  assert.equal(c.name, 'Account Executive / Deal Closer')
  assert.equal(c.department, 'Sales')
  assert.equal(c.floor, 3)
  assert.equal(c.accountableFor, 'Moving one named opportunity to a signature')
  assert.equal(c.deliverable, 'Proposal, negotiated terms, signed agreement')
  assert.equal(c.question, 'Will this specific deal close, and on what terms?')
  assert.equal(c.reportsTo, 'Sales Manager')
  assert.match(c.verifiedBy, /^Legal review, then Owner signs/)
  assert.deepEqual(c.aliases, ['deal-closer'])
})

test('a missing field is null, not invented', () => {
  const c = parseRoleCard('# Lone Role\n\nDesignation `lone` · department **Sales** (floor 3)\n', 'lone')
  assert.equal(c.name, 'Lone Role')
  assert.equal(c.accountableFor, null)
  assert.equal(c.reportsTo, null)
})

test('cards group by company.json department, in floor order, every card placed once', () => {
  const cards = slugs.map((s) => parseRoleCard(read(s), s))
  const groups = groupByDepartment(cards, company.departments)
  const placed = groups.flatMap((g) => g.cards.map((c) => c.slug)).sort()
  assert.deepEqual(placed, slugs)
  const floors = groups.filter((g) => g.floor !== null).map((g) => g.floor)
  assert.deepEqual(floors, [...floors].sort((a, b) => a - b))
  // The index and the card agree: every card sits in the department whose
  // designations list its slug.
  for (const g of groups) {
    const dept = company.departments.find((d) => d.id === g.id)
    assert.ok(dept, `group ${g.id} is a company.json department`)
    for (const c of g.cards) assert.ok(dept.designations.some((d) => d.slug === c.slug), `${c.slug} in ${g.id}`)
  }
  // Departments with no role card yet are kept, with zero cards, so the page can say so.
  const empty = groups.filter((g) => g.cards.length === 0).map((g) => g.id)
  for (const id of empty) assert.ok(!company.departments.find((d) => d.id === id).designations.some((x) => x.role))
})

test('a card whose slug is in no department falls back to its own department name, else "unfiled"', () => {
  const cards = [
    { slug: 'x-one', name: 'X', department: 'Sales', floor: 3 },
    { slug: 'x-two', name: 'Y', department: 'Nowhere', floor: null },
  ]
  const groups = groupByDepartment(cards, company.departments)
  assert.ok(groups.find((g) => g.id === 'sales').cards.some((c) => c.slug === 'x-one'))
  const unfiled = groups.find((g) => g.id === 'unfiled')
  assert.ok(unfiled && unfiled.cards[0].slug === 'x-two')
})
