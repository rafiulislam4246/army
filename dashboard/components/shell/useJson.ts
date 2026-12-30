'use client'

import { useEffect, useState } from 'react'

// A read-only fetch for a section: re-read every `everyMs` and whenever the URL
// changes. state says which of loading / ok / failed the data is, so a section
// never shows an empty list when it really means "could not read".
export function useJson<T>(url: string | null, everyMs = 30000): { data: T | null; state: 'loading' | 'ok' | 'failed' } {
  const [data, setData] = useState<T | null>(null)
  const [state, setState] = useState<'loading' | 'ok' | 'failed'>('loading')
  useEffect(() => {
    if (!url) { setData(null); setState('loading'); return }
    let alive = true
    setState('loading')
    const load = () =>
      fetch(url)
        .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
        .then((d: T) => { if (alive) { setData(d); setState('ok') } })
        .catch(() => alive && setState('failed'))
    load()
    const t = everyMs > 0 ? setInterval(load, everyMs) : null
    return () => { alive = false; if (t) clearInterval(t) }
  }, [url, everyMs])
  return { data, state }
}
