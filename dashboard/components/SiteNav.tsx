'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'

// The one site navigation. Every page reaches every other page from here.
// /office and /rooms are being built in this run; the links are real routes,
// not placeholders, and resolve as soon as those pages land.
const LINKS: { href: string; label: string }[] = [
  { href: '/', label: 'Command room' },
  { href: '/board', label: 'Board' },
  { href: '/wall', label: 'Wall' },
  { href: '/office', label: 'Office' },
  { href: '/rooms', label: 'Rooms' },
]

function isCurrent(pathname: string, href: string) {
  if (href === '/') return pathname === '/'
  return pathname === href || pathname.startsWith(`${href}/`)
}

export default function SiteNav() {
  const pathname = usePathname() ?? '/'

  // The wall is a full-screen display with its own Close (and Esc) back to the
  // command room. A bar across the top would cost it the height it is laid out for.
  if (pathname === '/wall' || pathname.startsWith('/wall/')) return null

  return (
    <header className="sitenav">
      <Link className="sitenav-brand" href="/" aria-label="Army, by Nexxorex: command room">
        <span className="brand-mark" aria-hidden="true" />
        <span className="brand-name">Army</span>
        <span className="sitenav-by">Nexxorex</span>
      </Link>
      <nav className="sitenav-links" aria-label="Site">
        {LINKS.map((l) => {
          const current = isCurrent(pathname, l.href)
          return (
            <Link
              key={l.href}
              href={l.href}
              className="sitenav-link"
              aria-current={current ? 'page' : undefined}
            >
              {l.label}
            </Link>
          )
        })}
      </nav>
    </header>
  )
}
