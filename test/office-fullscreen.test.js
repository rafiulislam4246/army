// r2-office-fs: the Escape order and the full-screen fallback, as pure decisions.
// Written before dashboard/lib/office/fullscreen.ts existed and watched fail.
//
//   - Escape closes the drawer first and full screen second, never both at once.
//   - Escape the drawer already handled (defaultPrevented) does nothing more.
//   - Chrome swallows Escape in native full screen and leaves it; if the drawer was
//     open, the office drops to the fixed full-viewport layer (still full screen to the
//     eye) and closes the drawer, so the first Escape still only closes the drawer.
//   - `f` enters and leaves, but never while typing in a field or with a modifier.
//
// Run: node --test test/office-fullscreen.test.js

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { onEscape, onNativeExit, isFullscreenKey } from '../dashboard/lib/office/fullscreen.ts'

test('Escape: drawer open closes only the drawer, in every mode', () => {
  for (const mode of ['off', 'native', 'layer']) {
    assert.equal(onEscape({ mode, drawerOpen: true, handled: false }), 'close-drawer', mode)
  }
})

test('Escape: drawer closed leaves full screen; outside full screen it does nothing', () => {
  assert.equal(onEscape({ mode: 'native', drawerOpen: false, handled: false }), 'leave')
  assert.equal(onEscape({ mode: 'layer', drawerOpen: false, handled: false }), 'leave')
  assert.equal(onEscape({ mode: 'off', drawerOpen: false, handled: false }), 'none')
})

test('Escape the drawer already handled is not a second Escape', () => {
  assert.equal(onEscape({ mode: 'native', drawerOpen: false, handled: true }), 'none')
  assert.equal(onEscape({ mode: 'layer', drawerOpen: true, handled: true }), 'none')
})

test('the browser left native full screen: with the drawer open, keep full screen as a layer and close the drawer', () => {
  assert.deepEqual(onNativeExit({ mode: 'native', drawerOpen: true }), { mode: 'layer', closeDrawer: true })
  assert.deepEqual(onNativeExit({ mode: 'native', drawerOpen: false }), { mode: 'off', closeDrawer: false })
  // not ours: a layer or off is not changed by a native exit
  assert.deepEqual(onNativeExit({ mode: 'layer', drawerOpen: false }), { mode: 'layer', closeDrawer: false })
  assert.deepEqual(onNativeExit({ mode: 'off', drawerOpen: true }), { mode: 'off', closeDrawer: false })
})

test('`f` toggles full screen, but not while typing or with a modifier', () => {
  assert.equal(isFullscreenKey({ key: 'f', tag: 'DIV', editable: false, mod: false }), true)
  assert.equal(isFullscreenKey({ key: 'F', tag: 'BODY', editable: false, mod: false }), true)
  assert.equal(isFullscreenKey({ key: 'f', tag: 'INPUT', editable: false, mod: false }), false)
  assert.equal(isFullscreenKey({ key: 'f', tag: 'TEXTAREA', editable: false, mod: false }), false)
  assert.equal(isFullscreenKey({ key: 'f', tag: 'SELECT', editable: false, mod: false }), false)
  assert.equal(isFullscreenKey({ key: 'f', tag: 'DIV', editable: true, mod: false }), false)
  assert.equal(isFullscreenKey({ key: 'f', tag: 'DIV', editable: false, mod: true }), false)
  assert.equal(isFullscreenKey({ key: 'a', tag: 'DIV', editable: false, mod: false }), false)
})
