"""Bounding-box overlap check for /wall.

Usage: python3 wall-overlap.py [width height] [--page wall|chart] [--shot path] [--wait ms] [--inject-approval]

--page chart: the same wall mounted inside the sidebar shell, at
/chart?mode=radial (Org chart, Radial tab). Default --page wall (/wall).

--inject-approval: when no approval happens to be open, the harness serves the
real /api/state (and /api/stream) to this test browser only, with the run's
most recent real approval marked open, so the card can be checked against the
field. Nothing is written to the run; the output says when it was injected.
Defaults: 1920 1080. Exit 1 when any intersection is found, 2 when the page
had no data (so an empty field can never pass), 0 when clean.

Boxes, all in page coordinates:
  card   .wall-band (the open approval), if one is showing
  label  every non-empty <text> on the field: unit name/role/task/count lines,
         ring labels, the progress (arc) label
  icon   every unit body (the <g> that holds the drawn unit)
  text   every readout line beside the field: run name and its rows, the
         figures, the "Last four" activity lines, the clock and lamp
         (each .readout-label/-title/-row/-stack/-clock element)

Pairs checked: card x label, card x icon, label x icon (including a label
against its own unit), label x label (lines of different blocks only),
text x label, text x icon, text x card (any readout line over the field).
For card pairs the field box is first clipped to the visible part of the ring's
pan box (.wall-pan): on a phone the ring scrolls inside that box, and a part
scrolled out of it is not on screen to collide with anything.
Two boxes count as intersecting when they overlap by more than 1px on both
axes, so touching edges do not count and real overlaps cannot hide.
"""
import json
import sys
import urllib.request
from playwright.sync_api import sync_playwright

args = [a for a in sys.argv[1:]]
shot = None
wait = 9000
if "--shot" in args:
    i = args.index("--shot"); shot = args[i + 1]; del args[i:i + 2]
inject = False
if "--inject-approval" in args:
    inject = True; args.remove("--inject-approval")
if "--wait" in args:
    i = args.index("--wait"); wait = int(args[i + 1]); del args[i:i + 2]
page = "wall"
if "--page" in args:
    i = args.index("--page"); page = args[i + 1]; del args[i:i + 2]
W = int(args[0]) if len(args) > 0 else 1920
H = int(args[1]) if len(args) > 1 else 1080
RUN = "2026-12-28-army-command-center-complete-it"
URL = f"http://localhost:7777/wall?run={RUN}" if page == "wall" else f"http://localhost:7777/chart?mode=radial&run={RUN}"
injected = None


def patched_state():
    global injected
    with urllib.request.urlopen("http://localhost:7777/api/state", timeout=120) as r:
        snap = json.loads(r.read())
    for run in snap.get("runs", []):
        if run.get("runId") != RUN:
            continue
        aps = run.get("approvals", [])
        if any(a.get("state") == "open" for a in aps):
            injected = "none needed: a real approval is open"
            break
        if aps:
            a = dict(aps[-1]); a["state"] = "open"; a.pop("answer", None); a.pop("answeredBy", None)
            run["approvals"] = aps[:-1] + [a]
            injected = f"injected (harness only): {a.get('id')} re-marked open"
    return snap

JS = r"""
() => {
  const box = (el, kind, owner, name) => {
    const r = el.getBoundingClientRect();
    return { kind, owner, name, x0: r.left + scrollX, y0: r.top + scrollY, x1: r.right + scrollX, y1: r.bottom + scrollY };
  };
  const boxes = [];
  const card = document.querySelector('.wall-band');
  if (card) boxes.push(box(card, 'card', 'card', 'approval card'));
  document.querySelectorAll('.wall-node').forEach((node, i) => {
    // .wall-node > [rect.wall-hit, g (opacity, holds the unit), g (labels)]
    const icon = node.querySelector(':scope > g:first-of-type');
    const label = node.querySelector('text')?.textContent?.trim() || ('node' + i);
    if (icon) boxes.push(box(icon, 'icon', 'n' + i, label));
    node.querySelectorAll('text').forEach((t) => {
      const s = t.textContent.trim();
      if (s) boxes.push(box(t, 'label', 'n' + i, s.slice(0, 32)));
    });
  });
  document.querySelectorAll('.wall-ring-label, .wall-arc-label').forEach((t, i) => {
    const s = t.textContent.trim();
    if (s) boxes.push(box(t, 'label', 'ring' + i, s.slice(0, 32)));
  });
  document.querySelectorAll('.readout').forEach((ro, i) => {
    ro.querySelectorAll('.readout-label, .readout-title, .readout-row, .readout-stat, .readout-clock, .readout-note').forEach((el) => {
      const s = el.textContent.trim();
      const r = el.getBoundingClientRect();
      if (s && r.width > 0 && r.height > 0) boxes.push(box(el, 'text', 'ro' + i, s.slice(0, 32)));
    });
  });
  const pan = document.querySelector('.wall-pan');
  const clip = pan ? box(pan, 'clip', 'clip', 'pan') : null;
  return { boxes, clip, nodes: document.querySelectorAll('.wall-node').length, hasCard: !!card };
}
"""


def hit(a, b, tol=1.0):
    return min(a["x1"], b["x1"]) - max(a["x0"], b["x0"]) > tol and \
           min(a["y1"], b["y1"]) - max(a["y0"], b["y0"]) > tol


with sync_playwright() as p:
    br = p.chromium.launch()
    pg = br.new_page(viewport={"width": W, "height": H})
    if inject:
        body = json.dumps(patched_state())
        pg.route("**/api/state", lambda route: route.fulfill(status=200, content_type="application/json", body=body))
        pg.route("**/api/stream", lambda route: route.fulfill(status=200, content_type="text/event-stream", body=f"data: {body}\n\n"))
    pg.goto(URL, wait_until="load", timeout=180000)
    # The dev server can take a while to open the live feed: wait for units to
    # be drawn (up to 3 min), then the settle time, so a slow feed is not read
    # as an empty field.
    try:
        pg.wait_for_function("document.querySelectorAll('.wall-node').length >= 3", timeout=180000)
    except Exception:
        pass
    pg.wait_for_timeout(wait)
    data = pg.evaluate(JS)
    if shot:
        pg.screenshot(path=shot, full_page=W < 861)
    br.close()

boxes = data["boxes"]
clip = data.get("clip")


def clipped(b):
    if not clip:
        return b
    c = dict(b)
    c["x0"] = max(b["x0"], clip["x0"]); c["y0"] = max(b["y0"], clip["y0"])
    c["x1"] = min(b["x1"], clip["x1"]); c["y1"] = min(b["y1"], clip["y1"])
    return c


found = []
for i, a in enumerate(boxes):
    for b in boxes[i + 1:]:
        kinds = {a["kind"], b["kind"]}
        if kinds == {"icon"}:
            continue  # unit spacing is the layout's own job; not in scope here
        if a["kind"] == "label" and b["kind"] == "label" and a["owner"] == b["owner"]:
            continue  # lines of one block are stacked by design
        if kinds == {"text"} and a["owner"] == b["owner"]:
            continue  # rows of one readout block stack by design; rows of two
                      # different blocks (a tall log growing into the run block) count
        if "card" in kinds or "text" in kinds:
            # The field part (label/icon) is clipped to the visible pan box; a
            # card x text pair is compared as is.
            fixed_kinds = ("card", "text")
            card = a if a["kind"] in fixed_kinds else b
            other = b if card is a else a
            if other["kind"] in fixed_kinds:
                if hit(card, other):
                    found.append(f'{a["kind"]}:{a["name"]!r} x {b["kind"]}:{b["name"]!r}')
                continue
            if hit(card, clipped(other)):
                found.append(f'{a["kind"]}:{a["name"]!r} x {b["kind"]}:{b["name"]!r}')
            continue
        if hit(a, b):
            found.append(f'{a["kind"]}:{a["name"]!r} x {b["kind"]}:{b["name"]!r}')

print(json.dumps({"page": URL.split("7777")[1], "viewport": f"{W}x{H}", "nodes": data["nodes"], "approvalCard": data["hasCard"], "approvalSource": injected or "live data",
                  "boxes": len(boxes), "intersections": len(found)}))
for f in found:
    print("  " + f)
if data["nodes"] < 3:
    print("NO DATA: fewer than 3 units on the field; nothing was checked")
    sys.exit(2)
sys.exit(1 if found else 0)
