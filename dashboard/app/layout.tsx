import type { Metadata, Viewport } from 'next'
import './globals.css'

export const metadata: Metadata = {
  title: 'Army · command room',
  description: 'Who is working, what they are doing, and what is waiting on you',
}

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  // --nx-paper. Browser chrome cannot read a CSS variable; a keyword keeps
  // every hex inside globals.css.
  themeColor: 'white',
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  )
}
