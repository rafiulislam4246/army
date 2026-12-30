// r2-office-fs: the full-screen decisions, pure. OfficeView wires them to the DOM.
//
// Three modes: 'off', 'native' (the Fullscreen API on the office element) and 'layer'
// (a fixed full-viewport layer, used when the browser refuses requestFullscreen, and
// when the browser itself left native full screen while the drawer was open).
//
// Escape order: the drawer first, full screen second, never both at once. Chrome eats
// Escape in native full screen and exits on its own; onNativeExit turns that into
// "close the drawer, stay full screen as a layer", so the order holds there too.
//
// Erasable TypeScript only: test/office-fullscreen.test.js imports this file directly.

export type FsMode = 'off' | 'native' | 'layer'

export function onEscape(s: { mode: FsMode; drawerOpen: boolean; handled: boolean }): 'close-drawer' | 'leave' | 'none' {
  if (s.handled) return 'none'
  if (s.drawerOpen) return 'close-drawer'
  return s.mode === 'off' ? 'none' : 'leave'
}

export function onNativeExit(s: { mode: FsMode; drawerOpen: boolean }): { mode: FsMode; closeDrawer: boolean } {
  if (s.mode !== 'native') return { mode: s.mode, closeDrawer: false }
  return s.drawerOpen ? { mode: 'layer', closeDrawer: true } : { mode: 'off', closeDrawer: false }
}

const FIELDS = new Set(['INPUT', 'TEXTAREA', 'SELECT'])

export function isFullscreenKey(k: { key: string; tag: string; editable: boolean; mod: boolean }): boolean {
  if (k.mod || k.editable || FIELDS.has(k.tag.toUpperCase())) return false
  return k.key === 'f' || k.key === 'F'
}
