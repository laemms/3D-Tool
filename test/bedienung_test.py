"""Bedienung am PC: Mehrfachauswahl, Rahmen, Wand ziehen, Kontextmenü (Beispielhaus, simulierte Datenbank)."""
import json
from playwright.sync_api import sync_playwright
fx = open('/home/claude/3d-tool/fixtures/beispiel.json').read()
mock = r"""window.claude={use:async n=>{ if(n!=='db') return null; return { collection:c=>({get:async()=>({docs:c==='projekte'?[{data:()=>(%s)}]:[]})}), doc:p=>({set:async()=>{}, get:async()=>({exists:false})}) };}};""" % fx
with sync_playwright() as pw:
    b = pw.chromium.launch(); errs = []; pg = b.new_page(viewport={'width': 1400, 'height': 900})
    pg.on('pageerror', lambda e: errs.append(str(e))); pg.route('https://fonts.**', lambda r: r.abort())
    pg.route('https://cdnjs.cloudflare.com/ajax/libs/three.js/r128/three.min.js', lambda r: r.fulfill(path='/tmp/nm/node_modules/three/build/three.min.js', content_type='application/javascript'))
    pg.add_init_script(mock); pg.goto('file:///home/claude/3d-tool/dist/gebaeudemodell.html'); pg.wait_for_timeout(2000); print(errs, pg.evaluate('!!window.__gm && !!__gm.st.vw')); pg.wait_for_function('window.__gm && __gm.st.vw', timeout=5000)
    box = pg.locator('#plan').bounding_box()
    G = lambda js: pg.evaluate(f"(() => {{ const s = __gm.st, f = s.floors.find(x => x.id === s.fid), g = f.g, N = new Map(g.knoten.map(n => [n.id, n])); {js} }})()")
    def scr(x, y): v = pg.evaluate('[__gm.st.vw.k, __gm.st.vw.ox, __gm.st.vw.oy]'); return box['x'] + x * v[0] + v[1], box['y'] + y * v[0] + v[2]
    # zwei Innenwände (Mitte) holen
    ws = G("return g.waende.filter(w => w.t >= 100 && !g.oeffnungen.some(o => o.wand === w.id)).slice(0, 2).map(w => { const a = N.get(w.a), b = N.get(w.b); return [w.id, (a.x + b.x) / 2, (a.y + b.y) / 2]; })")
    n0 = G('return g.waende.length')
    pg.mouse.click(*scr(ws[0][1], ws[0][2])); pg.keyboard.down('Shift'); pg.mouse.click(*scr(ws[1][1], ws[1][2])); pg.keyboard.up('Shift'); pg.wait_for_timeout(150)
    h = pg.inner_text('#props').split('\n')[0]; print('Mehrfachauswahl:', h); assert h.startswith('2 Wände'), h
    pg.fill('#m-t', '24'); pg.press('#m-t', 'Enter'); pg.wait_for_timeout(150)
    t = G(f"return [{json.dumps(ws[0][0])}, {json.dumps(ws[1][0])}].map(id => g.waende.find(w => w.id === id).t)"); print('Dicke:', t); assert t == [240, 240]
    pg.click('#undo'); pg.wait_for_timeout(100)
    # Rahmen über den ganzen Plan mit Umschalt: Strg+A-gleich, dann Entf, dann Strg+Z
    pg.keyboard.press('Escape'); x0, y0 = box['x'] + 40, box['y'] + 30
    pg.keyboard.down('Shift'); bb = G('const xs = g.knoten.map(n => n.x), ys = g.knoten.map(n => n.y); return [Math.min(...xs) - 600, Math.min(...ys) - 600, Math.max(...xs) + 600, Math.max(...ys) + 600]'); pg.mouse.move(*scr(bb[0], bb[1])); pg.mouse.down(); pg.mouse.move(*scr(bb[2], bb[3]), steps=4); pg.mouse.up(); pg.keyboard.up('Shift'); pg.wait_for_timeout(150)
    k = pg.evaluate("__gm.st.sel && __gm.st.sel.kind === 'multi' ? __gm.st.sel.items.length : 0"); print('Rahmen wählt:', k); assert k > 10
    pg.keyboard.press('Delete'); pg.wait_for_timeout(150); left = G('return g.waende.map(w => w.t)'); print('nach Löschen:', left); assert left == []
    pg.keyboard.press('Control+z'); pg.wait_for_timeout(150); assert G('return g.waende.length') == n0; print('Löschen + Rückgängig ok')
    # Wand ziehen: Raumfläche ändert sich
    A0 = pg.evaluate("__gm.st.floors.find(x => x.id === __gm.st.fid).g.waende.length")
    w = G("const w = g.waende.find(w => !w.ext && w.t >= 100 && !g.oeffnungen.some(o => o.wand === w.id)), a = N.get(w.a), b = N.get(w.b), L = Math.hypot(b.x - a.x, b.y - a.y); return [w.id, (a.x + b.x) / 2, (a.y + b.y) / 2, -(b.y - a.y) / L, (b.x - a.x) / L]")
    r0 = pg.inner_text('#rooms') if pg.is_visible('#rooms') else ''
    s0 = G("return JSON.stringify(GM.roomsWithMeta(g, f.meta).map(r => r.flaeche_m2.toFixed(2)).sort())")
    pg.mouse.move(*scr(w[1], w[2])); pg.mouse.down(); pg.mouse.move(*scr(w[1] + w[3] * 300, w[2] + w[4] * 300), steps=5); pg.mouse.up(); pg.wait_for_timeout(150)
    s1 = G("return JSON.stringify(GM.roomsWithMeta(g, f.meta).map(r => r.flaeche_m2.toFixed(2)).sort())"); print('Wand gezogen:', s0 != s1, pg.inner_text('#props').split('\n')[0]); assert s0 != s1
    assert pg.evaluate("__gm.st.sel && __gm.st.sel.kind") == 'wall', 'Wand bleibt gewählt'
    pg.keyboard.press('Control+z'); pg.wait_for_timeout(100)
    # Kontextmenü: Wand teilen, Knoten zusammenführen
    pg.mouse.click(*scr(w[1] + 200 * w[4], w[2] - 200 * w[3]), button='right'); pg.wait_for_timeout(100)
    print('Menü:', pg.inner_text('#ctx').replace('\n', ' | ')); pg.click('#ctx button:has-text("In der Mitte teilen")'); pg.wait_for_timeout(150)
    assert G('return g.waende.length') == n0 + 1
    pg.mouse.click(*scr(w[1], w[2]), button='right'); pg.wait_for_timeout(100); pg.click('#ctx button:has-text("zusammenführen")'); pg.wait_for_timeout(150)
    assert G('return g.waende.length') == n0; print('Teilen + Zusammenführen ok')
    # Parallel verschieben per Eingabe
    pg.mouse.click(*scr(w[1], w[2])); pg.fill('#p-mv', '10'); pg.press('#p-mv', 'Enter'); pg.wait_for_timeout(150)
    s2 = G("return JSON.stringify(GM.roomsWithMeta(g, f.meta).map(r => r.flaeche_m2.toFixed(2)).sort())"); assert s2 != s0; print('Verschieben per Eingabe ok')
    pg.keyboard.press('Control+z'); pg.wait_for_timeout(100)
    # Angrenzung einer Außenwand: Auswahl im Eigenschaftenfeld, Schraffur im Plan, Innenwand hat keine Auswahl
    e = G("const w = g.waende.find(w => w.ext && !GM.isHilf(w) && !g.oeffnungen.some(o => o.wand === w.id)), a = N.get(w.a), b = N.get(w.b); return [w.id, (a.x + b.x) / 2, (a.y + b.y) / 2]")
    pg.keyboard.press('Escape'); pg.mouse.click(*scr(e[1], e[2])); pg.wait_for_timeout(150)
    assert pg.evaluate("__gm.st.sel && __gm.st.sel.id") == e[0], pg.evaluate("JSON.stringify(__gm.st.sel)")
    assert pg.locator('#p-gz').count() == 1, 'Angrenzung-Auswahl fehlt'; pg.select_option('#p-gz', 'nachbar'); pg.wait_for_timeout(150)
    assert G(f"return g.waende.find(w => w.id === {json.dumps(e[0])}).grenzt") == 'nachbar'
    assert pg.locator('#plan polygon.gz').count() == 1; h = pg.inner_text('#props').split('\n')[0]; print('Angrenzung:', h); assert 'Nachbargebäude' in h
    pg.select_option('#p-ext', '0'); pg.wait_for_timeout(150); assert pg.locator('#p-gz').count() == 0 and pg.locator('#plan polygon.gz').count() == 0
    assert G(f"return 'grenzt' in g.waende.find(w => w.id === {json.dumps(e[0])})") is False
    pg.keyboard.press('Control+z'); pg.wait_for_timeout(150); assert G(f"return g.waende.find(w => w.id === {json.dumps(e[0])}).grenzt") == 'nachbar', 'Rückgängig stellt Angrenzung wieder her'
    pg.keyboard.press('Control+z'); pg.wait_for_timeout(150); print('Angrenzung ok')
    pg.screenshot(path='/tmp/bedienung.png'); print('Fehler:', errs); assert not errs; b.close()
