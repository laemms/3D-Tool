"""Oberflächen-Monkey-Test: zufällige Klicks, Tasten, Ziehen und Rechtsklicks in allen Werkzeugen, Ansichten und Reitern
   (fester Startwert, wiederholbar). Keine Seitenfehler; danach alles Rückgängig → Ausgangsmodell; Modell bleibt gültig.
   python3 test/monkey_test.py [schritte] [startwert] [Beispiel|BA_MFH20|Zufall<n>]"""
import json, random, subprocess, sys
from playwright.sync_api import sync_playwright
N = int(sys.argv[1]) if len(sys.argv) > 1 else 300; SEED = int(sys.argv[2]) if len(sys.argv) > 2 else 1; FALL = sys.argv[3] if len(sys.argv) > 3 else 'Beispiel'
rnd = random.Random(SEED)
proj = json.load(open('/home/claude/3d-tool/fixtures/beispiel.json')) if FALL == 'Beispiel' else \
    json.loads(subprocess.check_output(['node', '-e', "process.stdout.write(JSON.stringify(require('/home/claude/3d-tool/tools/ba_zufall.js').baZufall(+process.argv[1]).p))", FALL[6:]])) if FALL.startswith('Zufall') else \
    json.loads(subprocess.check_output(['node', '/home/claude/3d-tool/tools/perf_fixture.js', FALL]))['projekt']
mock = r"""window.claude={use:async n=>{ if(n==='mcp') return {callTool:async(s,t,a)=>t==='list_allowed_directories'?{content:[{type:'text',text:'Allowed directories:\nC:\\x'}]}:{}}; if(n!=='db') return null; return { collection:c=>({get:async()=>({docs:c==='projekte'?[{data:()=>(%s)}]:[]})}), doc:p=>({set:async()=>{}, get:async()=>({exists:false})}) };}};
window.print=()=>{}; HTMLDialogElement.prototype.showModal=function(){ this.setAttribute('open',''); };""" % json.dumps(proj)
GUELTIG = """(() => { const fehler = []; for (const f of __gm.st.floors) { const g = f.g, N = new Map(g.knoten.map(n => [n.id, n])), W = new Map(g.waende.map(w => [w.id, w]));
  for (const w of g.waende) { const a = N.get(w.a), b = N.get(w.b); if (!a || !b) fehler.push(f.name + ': Wand ohne Knoten'); else if (Math.hypot(b.x - a.x, b.y - a.y) < 1) fehler.push(f.name + ': Wand ohne Länge'); }
  for (const o of g.oeffnungen) if (!o.geloescht && !W.has(o.wand)) fehler.push(f.name + ': Öffnung ohne Wand'); } return fehler; })()"""
STAND = "JSON.stringify(__gm.st.floors.map(f => ({ id: f.id, g: f.g, meta: f.meta.map(m => ({ name: m.name, we: m.we || '' })) })))"
with sync_playwright() as pw:
    b = pw.chromium.launch(args=['--use-gl=swiftshader', '--enable-unsafe-swiftshader']); pg = b.new_page(viewport={'width': 1440, 'height': 900}); pg.set_default_timeout(2500); errs = []
    pg.on('pageerror', lambda e: errs.append(str(e) + ' | ' + (getattr(e, 'stack', '') or '')[:600])); pg.on('console', lambda m: errs.append('console: ' + m.text) if m.type == 'error' and 'favicon' not in m.text and 'Failed to load resource' not in m.text else None)
    pg.route('https://fonts.**', lambda r: r.abort())
    pg.route('https://cdnjs.cloudflare.com/ajax/libs/three.js/r128/three.min.js', lambda r: r.fulfill(path='/tmp/nm/node_modules/three/build/three.min.js', content_type='application/javascript'))
    pg.add_init_script(mock); pg.goto('file:///home/claude/3d-tool/dist/gebaeudemodell.html'); pg.wait_for_function('window.__gm && __gm.st.vw', timeout=30000); pg.wait_for_timeout(500)
    pg.evaluate('__gm.st.undo.length = 0'); start = pg.evaluate(STAND); box = pg.locator('#plan').bounding_box()
    def punkt():
        if rnd.random() < 0.7:  # meist auf Bauteile zielen
            q = pg.evaluate("(() => { const s = __gm.st, f = s.floors.find(x => x.id === s.fid), g = f.g; if (!g.knoten.length || !s.vw) return null; const n = g.knoten[Math.floor(Math.random() * g.knoten.length)]; return [n.x * s.vw.k + s.vw.ox, n.y * s.vw.k + s.vw.oy]; })()")
            if q: return box['x'] + q[0] + rnd.uniform(-40, 40), box['y'] + q[1] + rnd.uniform(-40, 40)
        return box['x'] + rnd.uniform(120, box['width'] - 420), box['y'] + rnd.uniform(90, box['height'] - 60)
    aktionen = []
    def tu(name, fn): aktionen.append(name); fn()
    for i in range(N):
        a = rnd.random()
        try:
            if a < 0.22: tu('klick', lambda: pg.mouse.click(*punkt()))
            elif a < 0.32: tu('ziehen', lambda: (pg.mouse.move(*punkt()), pg.mouse.down(), pg.mouse.move(*punkt(), steps=3), pg.mouse.up()))
            elif a < 0.37: tu('umschalt-ziehen', lambda: (pg.keyboard.down('Shift'), pg.mouse.move(*punkt()), pg.mouse.down(), pg.mouse.move(*punkt(), steps=3), pg.mouse.up(), pg.keyboard.up('Shift')))
            elif a < 0.45:
                def rk():
                    pg.mouse.click(*punkt(), button='right'); pg.wait_for_timeout(30)
                    bs = pg.locator('#ctx:not([hidden]) button:not([disabled])'); n = bs.count()
                    if n and rnd.random() < 0.8: bs.nth(rnd.randrange(n)).click()
                    else: pg.keyboard.press('Escape')
                tu('rechtsklick', rk)
            elif a < 0.62: tu('taste', lambda: pg.keyboard.press(rnd.choice(['v', 'w', 'o', '1', '3', 'f', 'm', 'u', 'Escape', 'Delete', 'Backspace', 'Enter', 'Control+z', 'Control+y', 'Control+a', 'PageUp', 'PageDown', '2', '4', ',', '5', 'ArrowRight', 'ArrowDown', 'ArrowLeft', 'ArrowUp'])))
            elif a < 0.70: tu('wand', lambda: (pg.keyboard.press('w'), pg.mouse.click(*punkt()), pg.keyboard.type(str(rnd.choice([1, 2.5, 3.65, 0.3]))), pg.keyboard.press(rnd.choice(['ArrowRight', 'ArrowDown', 'Enter'])), pg.mouse.click(*punkt()), pg.keyboard.press('Escape')))
            elif a < 0.78:
                def reiter():
                    pg.click('#panel [data-tab="%s"]' % rnd.choice(['auswahl', 'raeume', 'pruefung', 'dach', 'datei']))
                    ins = pg.locator('#panel .pane:not([hidden]) input:not([type=range]):not([type=file]):not([type=checkbox]):not([disabled]), #panel .pane:not([hidden]) select:not([disabled])'); n = ins.count()
                    if n:
                        el = ins.nth(rnd.randrange(n)); tag = el.evaluate('e => e.tagName')
                        if tag == 'SELECT':
                            opts = el.evaluate('e => [...e.options].map(o => o.value)'); el.select_option(rnd.choice(opts))
                        else: el.fill(rnd.choice(['0', '1,2', '-5', '36,5', 'abc', '', '99999', '12', 'WE 3'])); el.press('Enter')
                tu('feld', reiter)
            elif a < 0.84:
                def knopf():
                    bs = pg.locator('#panel .pane:not([hidden]) button:not([disabled]):not(#u-laden):not(#ifc)'); n = bs.count()
                    if n: bs.nth(rnd.randrange(n)).click(); pg.wait_for_timeout(40)
                    if pg.is_visible('#dlg'): pg.click(rnd.choice(['#dlg-yes', '#dlg-no']))
                    if pg.is_visible('#keys'): pg.click('#keys-zu')
                tu('knopf', knopf)
            elif a < 0.88: tu('ansicht', lambda: pg.click(rnd.choice(['#v2d', '#v3d', '#vhaus', '#v2d', '#explode'] if pg.is_visible('#explode') else ['#v2d', '#v3d', '#vhaus', '#v2d'])))  # mit Explosionszeichnung
            elif a < 0.92: tu('geschoss', lambda: pg.locator('#floors button').nth(rnd.randrange(pg.locator('#floors button').count())).click())
            elif a < 0.96: tu('zoom', lambda: (pg.mouse.move(*punkt()), pg.mouse.wheel(0, rnd.choice([-300, 300]))))
            else: tu('werkzeug', lambda: pg.click(rnd.choice(['#t-sel', '#t-wall', '#t-open', '#undo', '#redo'])))
        except Exception as e:
            if 'Timeout' not in str(e) and 'not visible' not in str(e) and 'detached' not in str(e): raise
        if errs: print('Seitenfehler nach Schritt', i, aktionen[-8:], errs[:3]); sys.exit(1)
        if i % 50 == 49:
            f = pg.evaluate(GUELTIG); assert not f, ('Modell ungültig nach Schritt %d: %s, letzte Aktionen %s' % (i, f[:3], aktionen[-8:]))
    pg.keyboard.press('Escape'); pg.click('#v2d'); pg.click('#t-sel')
    n_undo = pg.evaluate('__gm.st.undo.length'); k = 0
    while pg.evaluate('__gm.st.undo.length') and k < 400: pg.evaluate("document.dispatchEvent(new KeyboardEvent('keydown', { key: 'z', ctrlKey: true }))"); k += 1
    ende = pg.evaluate(STAND)
    hinweis = '' if n_undo < 200 else ' (Rückgängig-Speicher voll: nur letzte 200 Schritte)'
    print('Monkey %s: %d Aktionen, %d Änderungen, Rückgängig bis Anfang %s%s' % (FALL, N, n_undo, 'gleich' if ende == start else 'ABWEICHEND', hinweis))
    assert n_undo >= 200 or ende == start, 'Rückgängig führt nicht zum Ausgangsmodell'
    print('Fehler:', errs); assert not errs; b.close()
