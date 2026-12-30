# r3-avatar render check: a typing card and a stuck card must render different pictures,
# and the cards must hold no WebGL context of their own (one shared renderer).
#
#   python3 dashboard/test/avatar-render.py <base-url> <path> [<screenshot.png>]
#   e.g. python3 dashboard/test/avatar-render.py http://127.0.0.1:7792 /avatar-proof shots/cards-two.png
#
# Works on any page that renders <DeskAvatar>: it finds the first avatar posed `typing`
# and the first posed `stuck` (data-avatar-pose), decodes both images and diffs pixels.
# Headless Chromium with SwiftShader; never touches Rafiul's browser. Exit 0 = pass.
import sys, time, json, base64, io
from playwright.sync_api import sync_playwright
from PIL import Image, ImageChops

BASE, PATH = sys.argv[1], sys.argv[2]
SHOT = sys.argv[3] if len(sys.argv) > 3 else None

COUNT_GL = """
(() => {
  window.__glContexts = 0
  const orig = HTMLCanvasElement.prototype.getContext
  HTMLCanvasElement.prototype.getContext = function (type, ...rest) {
    const ctx = orig.call(this, type, ...rest)
    if (ctx && /webgl/.test(type) && !this.__counted) { this.__counted = true; window.__glContexts++ }
    return ctx
  }
})()
"""

def decode(url):
    return Image.open(io.BytesIO(base64.b64decode(url.split(',', 1)[1]))).convert('RGBA')

with sync_playwright() as p:
    b = p.chromium.launch(headless=True, args=['--use-gl=swiftshader', '--enable-unsafe-swiftshader'])
    try:
        pg = b.new_page(viewport={'width': 1920, 'height': 1080}, device_scale_factor=2)
        pg.add_init_script(COUNT_GL)
        errors = []
        pg.on('pageerror', lambda e: errors.append(str(e)))
        pg.goto(BASE + PATH, wait_until='load', timeout=180000)
        pg.wait_for_function("""() => {
          const a = [...document.querySelectorAll('[data-avatar-pose]')]
          return a.length > 0 && a.every(e => e.dataset.avatarReady === 'true')
        }""", timeout=180000)
        time.sleep(0.5)
        cards = pg.evaluate("""() => [...document.querySelectorAll('[data-avatar-pose]')].map(e => ({
          pose: e.dataset.avatarPose, key: e.dataset.avatarKey, label: e.getAttribute('aria-label'),
          src: e.querySelector('img')?.src || '' }))""")
        gl = pg.evaluate('window.__glContexts')
        canvases_in_cards = pg.evaluate("document.querySelectorAll('[data-avatar-pose] canvas').length")
        if SHOT:
            two = pg.locator('#two')
            (two if two.count() else pg).screenshot(path=SHOT)
        typing = next((c for c in cards if c['pose'] == 'typing'), None)
        stuck = next((c for c in cards if c['pose'] == 'stuck'), None)
        assert typing and stuck, f'need a typing and a stuck avatar on the page, got poses {sorted(set(c["pose"] for c in cards))}'
        A, B = decode(typing['src']), decode(stuck['src'])
        diff = ImageChops.difference(A, B).convert('L').point(lambda v: 255 if v > 24 else 0)
        changed = sum(1 for v in diff.getdata() if v)
        frac = changed / (A.width * A.height)
        out = {
            'avatars': len(cards), 'distinctImages': len(set(c['src'] for c in cards)),
            'webglContextsOnPage': gl, 'canvasesInsideCards': canvases_in_cards,
            'typing': typing['label'], 'stuck': stuck['label'],
            'imageSize': [A.width, A.height], 'changedPixels': changed, 'changedFraction': round(frac, 4),
            'pageErrors': errors[:3],
        }
        print(json.dumps(out, indent=1))
        assert typing['src'] != stuck['src'], 'typing and stuck share one image'
        assert frac > 0.01, f'typing and stuck differ in only {frac:.4f} of pixels'
        assert canvases_in_cards == 0, 'a card holds its own canvas'
        assert gl <= 2, f'{gl} WebGL contexts: cards must share one renderer'
        assert not errors, f'page errors: {errors[:3]}'
        print('PASS')
    finally:
        b.close()
