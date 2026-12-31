// Run: node --test dashboard/test/next-config.test.ts   (Node 23.6+ strips the types)
//
// s-distdir (docs/MISTAKES.md row 37). A test dashboard started by hand from dashboard/
// with ARMY_RUNS set built into .next, the live server's folder, and took Rafiul's
// dashboard down. s-dash-guard: one with its own build folder but the live tsconfig.json
// had Next rewrite that file, and the live server restarts when it changes. The config
// now refuses to load for both. No server is started here: each case loads the config
// file in a child process, from a copy in a temp folder.
import test, { after } from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import net from 'node:net'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const DASH = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const TMP = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'army-next-config-')))
after(() => fs.rmSync(TMP, { recursive: true, force: true }))

/** A dashboard folder holding the real config, and a live build folder when asked. */
function dashboard(name: string, { built }: { built: boolean }): string {
  const dir = path.join(TMP, name, 'dashboard')
  fs.mkdirSync(path.join(dir, 'scripts'), { recursive: true })
  fs.copyFileSync(path.join(DASH, 'next.config.mjs'), path.join(dir, 'next.config.mjs'))
  fs.writeFileSync(path.join(dir, 'tsconfig.json'), '{}')
  if (built) fs.mkdirSync(path.join(dir, '.next', 'cache'), { recursive: true })
  return dir
}

/** This process's environment with only the given ARMY_ variables. */
const envWith = (army: Record<string, string>) => ({
  ...Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith('ARMY_'))), ...army,
})

function load(dir: string, army: Record<string, string>) {
  const url = pathToFileURL(path.join(dir, 'next.config.mjs')).href
  const r = spawnSync(process.execPath, ['--input-type=module', '-e', `console.log(JSON.stringify((await import(${JSON.stringify(url)})).default))`], {
    cwd: dir, encoding: 'utf8', env: envWith(army),
  })
  return { ok: r.status === 0, config: r.status === 0 ? JSON.parse(r.stdout) : null, err: r.stderr }
}

const LIVE = { reactStrictMode: true, eslint: { ignoreDuringBuilds: true }, devIndicators: false, distDir: '.next' }
const RUNS = path.join(TMP, 'fixture-runs')

test('the live server, with no variable set, gets exactly the config it had', () => {
  for (const built of [true, false]) {
    assert.deepEqual(load(dashboard(`live-${built}`, { built }), {}).config, LIVE)
  }
  assert.deepEqual(load(DASH, {}).config, LIVE)
  assert.deepEqual(load(dashboard('empty', { built: true }), { ARMY_RUNS: '', ARMY_DIST_DIR: '', ARMY_TSCONFIG: '' }).config, LIVE)
})

test('a test dashboard with its own build folder and its own tsconfig still loads', () => {
  const dir = dashboard('own', { built: true })
  for (const dist of ['.next-scratch-7799', '.next-mine', '.nextish', 'build/.next-a']) {
    for (const tsconfig of ['.tsconfig.scratch-7799.json', 'tsconfig.json.mine', 'build/tsconfig.json']) {
      const r = load(dir, { ARMY_RUNS: RUNS, ARMY_DIST_DIR: dist, ARMY_TSCONFIG: tsconfig })
      assert.deepEqual(r.config, { ...LIVE, distDir: dist, typescript: { tsconfigPath: tsconfig } }, `${dist}, ${tsconfig}: ${r.err}`)
    }
  }
})

const freePort = () => new Promise<string>((resolve) => {
  const s = net.createServer()
  s.listen(0, '127.0.0.1', () => { const { port } = s.address() as net.AddressInfo; s.close(() => resolve(String(port))) })
})

test('what scripts/scratch-dev.mjs really sets still loads', async () => {
  // The real script, with a stand-in for Next that loads the config and prints it, and a
  // stand-in for ps so that servers on this machine do not count towards its cap.
  const dir = dashboard('script', { built: true })
  fs.copyFileSync(path.join(DASH, 'scripts', 'scratch-dev.mjs'), path.join(dir, 'scripts', 'scratch-dev.mjs'))
  fs.copyFileSync(path.join(DASH, 'tsconfig.json'), path.join(dir, 'tsconfig.json'))
  fs.mkdirSync(path.join(dir, 'node_modules', 'next', 'dist', 'bin'), { recursive: true })
  fs.writeFileSync(path.join(dir, 'node_modules', 'next', 'dist', 'bin', 'next'),
    `import(${JSON.stringify(pathToFileURL(path.join(dir, 'next.config.mjs')).href)}).then((m) => console.log('CONFIG ' + JSON.stringify(m.default) + ' RUNS ' + process.env.ARMY_RUNS))\n`)
  const bin = path.join(TMP, 'bin')
  fs.mkdirSync(bin)
  fs.writeFileSync(path.join(bin, 'ps'), '#!/bin/sh\n', { mode: 0o755 })
  fs.mkdirSync(RUNS)
  const port = await freePort()
  for (const [args, distDir] of [[[], `.next-scratch-${port}`], [['--dist-dir', '.next-mine'], '.next-mine']] as [string[], string][]) {
    const r = spawnSync(process.execPath, ['scripts/scratch-dev.mjs', '--port', port, '--runs', RUNS, ...args], {
      cwd: dir, encoding: 'utf8', timeout: 20000, env: { ...envWith({}), PATH: `${bin}:${process.env.PATH}` },
    })
    const said = /CONFIG (.+) RUNS (.+)/.exec(r.stdout)
    assert.ok(said, `no config was loaded: ${r.stdout}${r.stderr}`)
    assert.deepEqual(JSON.parse(said[1]), { ...LIVE, distDir, typescript: { tsconfigPath: `.tsconfig.scratch-${port}.json` } })
    assert.equal(said[2], RUNS)
  }
})

test('a test dashboard that would build into the live folder is refused, in every spelling', () => {
  const built = dashboard('refused', { built: true })
  fs.symlinkSync('.next', path.join(built, '.next-link'))
  fs.symlinkSync('.', path.join(built, 'here'))
  const fresh = dashboard('refused-fresh', { built: false })   // .next not built yet
  const both = [undefined, '', '.next', './.next', '.next/', '.next/.', './/.next', 'scripts/../.next', '.NEXT', ' .next ', '../dashboard/.next', '.next/cache', '.', '..']
  const cases: [string, string | undefined][] = [
    ...[built, fresh].flatMap((dir) => [...both, path.join(dir, '.next')].map((d): [string, string | undefined] => [dir, d])),
    [built, '.next-link'], [built, 'here/.next'],
  ]
  for (const [dir, dist] of cases) {
    const r = load(dir, { ARMY_RUNS: RUNS, ARMY_TSCONFIG: '.tsconfig.mine.json', ...(dist === undefined ? {} : { ARMY_DIST_DIR: dist }) })
    const which = `ARMY_DIST_DIR ${JSON.stringify(dist)}, .next ${dir === built ? 'built' : 'not built'}`
    assert.equal(r.ok, false, `loaded with ${which}`)
    assert.match(r.err, /Error: .*would share \.next with.*scripts\/scratch-dev\.mjs/, which)
  }
})

test('a test dashboard that would use the live tsconfig.json is refused, in every spelling, with ARMY_RUNS or without', () => {
  const dir = dashboard('tsconfig', { built: true })
  fs.symlinkSync('tsconfig.json', path.join(dir, '.tsconfig.link.json'))
  fs.symlinkSync('.', path.join(dir, 'here'))
  const spellings = [undefined, '', ' ', 'tsconfig.json', './tsconfig.json', './/tsconfig.json', 'scripts/../tsconfig.json', '../dashboard/tsconfig.json',
    'TSCONFIG.JSON', ' tsconfig.json ', path.join(dir, 'tsconfig.json'), '.tsconfig.link.json', 'here/tsconfig.json']
  for (const runs of [{}, { ARMY_RUNS: RUNS }] as Record<string, string>[]) {
    for (const tsconfig of spellings) {
      const r = load(dir, { ...runs, ARMY_DIST_DIR: '.next-mine', ...(tsconfig === undefined ? {} : { ARMY_TSCONFIG: tsconfig }) })
      const which = `ARMY_TSCONFIG ${JSON.stringify(tsconfig)}, ARMY_RUNS ${runs.ARMY_RUNS ? 'set' : 'not set'}`
      assert.equal(r.ok, false, `loaded with ${which}`)
      assert.match(r.err, /Error: .*would share tsconfig\.json with.*scripts\/scratch-dev\.mjs/, which)
    }
  }
})

test('any one of the three variables marks a test dashboard, so one alone is refused', () => {
  const dir = dashboard('alone', { built: true })
  for (const army of [{ ARMY_RUNS: RUNS }, { ARMY_DIST_DIR: '.next-mine' }, { ARMY_TSCONFIG: '.tsconfig.mine.json' }, { ARMY_DIST_DIR: '.next', ARMY_TSCONFIG: '.tsconfig.mine.json' }] as Record<string, string>[]) {
    assert.match(load(dir, army).err, /scripts\/scratch-dev\.mjs/, `loaded with ${JSON.stringify(army)}`)
  }
})
