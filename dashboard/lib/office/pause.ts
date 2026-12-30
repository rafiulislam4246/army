// Who owns Pause motion in the Office view (WCAG 2.2.2). Pure.
//
// The shell (staff-drill) has one "Pause motion" button for every view. When it passes
// `paused` to OfficeView, that value drives the office's single motion queue and the
// view hides its own button, so there is exactly one. With no prop the view keeps its
// own button and state (the standalone /office proof route). test/office-pause.test.js.

export function pauseControl(prop: boolean | undefined, own: boolean): { paused: boolean; ownButton: boolean } {
  return prop === undefined ? { paused: own, ownButton: true } : { paused: prop, ownButton: false }
}
