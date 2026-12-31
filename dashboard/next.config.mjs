// distDir and tsconfigPath come from the environment so a scratch dashboard can run
// from this folder without sharing the live server's build folder (MISTAKES.md row 37).
// Unset, both are Next's defaults: `.next` and `tsconfig.json`. Only
// scripts/scratch-dev.mjs sets them; see docs/SCRATCH-DASHBOARD.md.

import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

// The live server sets none of these, so nothing below runs for it. A server with any of
// them is a test one, and it needs its own of both: a shared `.next` is emptied when it
// starts, and Next rewrites a shared tsconfig.json, which restarts the live server.
const { ARMY_RUNS, ARMY_DIST_DIR, ARMY_TSCONFIG } = process.env
if (ARMY_RUNS || ARMY_DIST_DIR || ARMY_TSCONFIG) {
  const shared = [touchesLiveBuild(ARMY_DIST_DIR) ? '.next' : '', isLiveTsconfig(ARMY_TSCONFIG) ? 'tsconfig.json' : ''].filter(Boolean)
  if (shared.length) {
    throw new Error(
      `This test dashboard would share ${shared.join(' and ')} with the live dashboard and break it. ARMY_DIST_DIR is ${JSON.stringify(ARMY_DIST_DIR ?? null)}, ARMY_TSCONFIG is ${JSON.stringify(ARMY_TSCONFIG ?? null)}. `
      + 'Start it with: node scripts/scratch-dev.mjs --port 7799 --runs <dir>',
    )
  }
}

/** True when a build folder is `.next`, inside it, or a folder that holds it, however it is spelled. */
function touchesLiveBuild(distDir) {
  const live = canonical(fromHere('.next')[0])
  return !distDir?.trim() || fromHere(distDir.trim()).map(canonical)
    .some((dir) => dir === live || dir.startsWith(live + path.sep) || live.startsWith(dir + path.sep))
}

/** True when a tsconfig path is this folder's tsconfig.json, however it is spelled. */
function isLiveTsconfig(file) {
  return !file?.trim() || fromHere(file.trim()).map(canonical).includes(canonical(fromHere('tsconfig.json')[0]))
}

/** Next joins these values to this folder; an absolute path is also read as it was meant. */
function fromHere(p) {
  const here = path.dirname(fileURLToPath(import.meta.url))
  return [path.join(here, p), path.resolve(here, p)]
}

/** Links resolved as far as the path exists, in lower case: the macOS disk ignores case. */
function canonical(p) {
  for (let head = p, tail = ''; ; tail = path.join(path.basename(head), tail), head = path.dirname(head)) {
    try { return path.join(fs.realpathSync(head), tail).replace(/\/$/, '').toLowerCase() } catch { if (path.dirname(head) === head) return p.toLowerCase() }
  }
}

/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  eslint: { ignoreDuringBuilds: true },
  devIndicators: false,
  distDir: process.env.ARMY_DIST_DIR || '.next',
  ...(process.env.ARMY_TSCONFIG ? { typescript: { tsconfigPath: process.env.ARMY_TSCONFIG } } : {}),
}

export default nextConfig
