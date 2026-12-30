import fs from 'node:fs'
import path from 'node:path'
import { NextResponse } from 'next/server'
import { RUNS, readJson } from '@/lib/state'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

// Read only. capabilities.json (M2) is written by staff-matrix, never by the dashboard.
// The shape is passed through untouched; the Permissions tab renders what is there.
export function GET() {
  const root = path.dirname(RUNS)
  const file = ['capabilities.json', 'capability-matrix.json']
    .map((f) => path.join(root, f))
    .find((f) => fs.existsSync(f))
  if (!file) {
    return NextResponse.json({ present: false, file: null, matrix: null }, { headers: { 'cache-control': 'no-store' } })
  }
  const matrix = readJson<unknown>(file, null)
  return NextResponse.json(
    { present: matrix !== null, file: path.basename(file), matrix },
    { headers: { 'cache-control': 'no-store' } },
  )
}
