// Run: node --test dashboard/test/packages-named.test.ts   (Node 23.6+ strips the types)
//
// s-dash-guard (docs/MISTAKES.md row 33). `npm install <anything>` removes every package
// that package.json does not name. Playwright was used here and not named, so installing
// another package deleted it and broke every browser check at once. Every package this
// folder's code, scripts and tests load must be named in dashboard/package.json.
//
// The files are parsed, not searched, so a comment or a string that looks like an import
// does not count. A package name worked out at run time cannot be read, so it is reported
// too, never skipped.
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { isBuiltin } from 'node:module'
import { fileURLToPath } from 'node:url'
import ts from 'typescript'

const DASH = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')

function sourceFiles(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    if (e.name === 'node_modules' || e.name.startsWith('.')) return []
    const p = path.join(dir, e.name)
    return e.isDirectory() ? sourceFiles(p) : /\.[cm]?[jt]sx?$/.test(e.name) ? [p] : []
  })
}

/** The package a specifier loads, or null for a file of ours or one of Node's own modules. */
function packageOf(spec: string): string | null {
  if (/^(\.|\/|@\/|file:|data:|node:)/.test(spec) || isBuiltin(spec)) return null
  return spec.split('/').slice(0, spec.startsWith('@') ? 2 : 1).join('/')
}

/** Every package a file loads, and every load whose name cannot be read from the text. */
function loads(file: string, text: string): { packages: Set<string>; unreadable: string[] } {
  const src = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, /x$/.test(file) ? ts.ScriptKind.TSX : /\.[cm]?js$/.test(file) ? ts.ScriptKind.JS : ts.ScriptKind.TS)
  const packages = new Set<string>()
  const unreadable: string[] = []
  const makers = new Set(['createRequire'])   // and what it is renamed to
  const loaders = new Set(['require'])        // and what its result is called

  const add = (spec: string) => { const p = packageOf(spec); if (p) packages.add(p) }
  /** The names an argument can take: 'a', a || 'a', cond ? 'a' : 'b'. */
  const read = (e: ts.Expression, inChoice = false): void => {
    if (ts.isStringLiteralLike(e)) add(e.text)
    else if (ts.isParenthesizedExpression(e) || ts.isAsExpression(e)) read(e.expression, inChoice)
    else if (ts.isBinaryExpression(e) && [ts.SyntaxKind.BarBarToken, ts.SyntaxKind.QuestionQuestionToken].includes(e.operatorToken.kind)) { read(e.left, true); read(e.right, true) }
    else if (ts.isConditionalExpression(e)) { read(e.whenTrue, true); read(e.whenFalse, true) }
    else if (/^pathToFileURL\(.*\)(\.href)?$/s.test(e.getText(src))) return   // a file, by its path
    else if (inChoice && /^process\.env\b/.test(e.getText(src))) return       // an override; the fallback beside it is read
    else unreadable.push(e.getText(src))
  }
  const isMaker = (e: ts.Expression): boolean => ts.isCallExpression(e)
    && (ts.isIdentifier(e.expression) ? makers.has(e.expression.text) : ts.isPropertyAccessExpression(e.expression) && e.expression.name.text === 'createRequire')
  const isLoader = (e: ts.Expression): boolean => isMaker(e) || (ts.isIdentifier(e) && loaders.has(e.text))

  // Names first, so a loader is known wherever in the file it is used.
  const names = (n: ts.Node): void => {
    if (ts.isImportSpecifier(n) && n.propertyName?.text === 'createRequire') makers.add(n.name.text)
    if (ts.isVariableDeclaration(n) && ts.isIdentifier(n.name) && n.initializer && isMaker(n.initializer)) loaders.add(n.name.text)
    ts.forEachChild(n, names)
  }
  const walk = (n: ts.Node): void => {
    if ((ts.isImportDeclaration(n) || ts.isExportDeclaration(n)) && n.moduleSpecifier) read(n.moduleSpecifier)
    else if (ts.isExternalModuleReference(n)) read(n.expression)
    else if (ts.isImportTypeNode(n) && ts.isLiteralTypeNode(n.argument) && ts.isStringLiteral(n.argument.literal)) add(n.argument.literal.text)
    else if (ts.isCallExpression(n) && n.arguments.length) {
      const f = n.expression
      const resolves = ts.isPropertyAccessExpression(f) && f.name.text === 'resolve' && (isLoader(f.expression) || f.expression.getText(src) === 'import.meta')
      if (f.kind === ts.SyntaxKind.ImportKeyword || isLoader(f) || resolves) read(n.arguments[0])
    }
    ts.forEachChild(n, walk)
  }
  names(src)
  walk(src)
  for (const r of src.typeReferenceDirectives) add(r.fileName)
  return { packages, unreadable }
}

test('the reader sees every way a file can load a package', () => {
  const cases: [string, string[]][] = [
    [`import 'a'`, ['a']],
    [`import x, { y } from 'a/b/c'`, ['a']],
    [`import type { T } from '@s/a/b'`, ['@s/a']],
    [`export * from 'a'; export { z } from 'b'`, ['a', 'b']],
    [`const x = await import('a')`, ['a']],
    [`type T = import('a').T`, ['a']],
    [`import a = require('a')`, ['a']],
    [`const a = require('a'); require.resolve('b/package.json')`, ['a', 'b']],
    [`import.meta.resolve('a')`, ['a']],
    [`createRequire(import.meta.url)('a')`, ['a']],
    [`createRequire(import.meta.url)(process.env.A || 'a')`, ['a']],
    [`const load = createRequire(import.meta.url); load('a'); load.resolve('b')`, ['a', 'b']],
    [`function f() { load('a') }\nconst load = createRequire(import.meta.url)`, ['a']],
    [`import { createRequire as make } from 'node:module'; make(import.meta.url)('a')`, ['a']],
    [`import m from 'node:module'; m.createRequire(import.meta.url)('a')`, ['a']],
    [`load(cond ? 'a' : 'b'); const load = createRequire(import.meta.url)`, ['a', 'b']],
    [`import 'node:fs'; import 'path'; import './a'; import '../a'; import '@/lib/a'`, []],
    [`// import 'a'\nconst s = "require('a')"; await import(pathToFileURL(file).href)`, []],
  ]
  for (const [text, want] of cases) {
    const got = loads('x.mts', text)
    assert.deepEqual([[...got.packages].sort(), got.unreadable], [want, []], text)
  }
  assert.deepEqual([...loads('x.tsx', `import A from 'a'; const B = () => <A b="import 'c'" />`).packages], ['a'])
  for (const text of [`await import(name)`, `require('a' + b)`, 'await import(`${a}/b`)', `require(process.env.A)`]) {
    assert.equal(loads('x.mts', text).unreadable.length, 1, text)
  }
})

test('every package dashboard/ loads is named in dashboard/package.json', () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(DASH, 'package.json'), 'utf8'))
  const named = new Set(Object.keys({ ...pkg.dependencies, ...pkg.devDependencies }))
  const usedBy = new Map<string, string[]>()
  const unreadable: string[] = []
  const files = sourceFiles(DASH)
  for (const f of files) {
    const rel = path.relative(DASH, f)
    const got = loads(f, fs.readFileSync(f, 'utf8'))
    for (const p of got.packages) usedBy.set(p, [...(usedBy.get(p) ?? []), rel])
    unreadable.push(...got.unreadable.map((u) => `${rel}: ${u}`))
  }
  // Not blind: the folder is there, and the packages it is certain to load were seen.
  for (const [p, where] of [['react', 'components'], ['next', 'app'], ['playwright-core', 'test']]) {
    assert.ok(usedBy.get(p)?.some((f) => f.startsWith(where)), `${p} was not seen in ${where}/, so this check reads nothing`)
  }
  const unnamed = [...usedBy].filter(([p]) => !named.has(p)).map(([p, by]) => `${p}, loaded by ${by.join(', ')}`)
  assert.deepEqual(unnamed, [], 'loaded here but not named in dashboard/package.json, so an npm install can delete it')
  assert.deepEqual(unreadable, [], 'the package name is worked out at run time; write it as a plain string')
})
