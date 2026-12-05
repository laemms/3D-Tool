"""Speichern großer Modelle: Aufteilen in ein Dokument je Geschoss und Wiederzusammensetzen beim Laden;
   Grundriss eines Geschosses in ein leeres übernehmen (Regelgeschoss). Eigene Testdaten."""
import json, subprocess
from playwright.sync_api import sync_playwright
fx = json.loads(subprocess.check_output(['node', '/home/claude/3d-tool/tools/perf_fixture.js', 'Testhaus_D_MFH20']))
def mock(models):
    return r"""
window.__dokMax = 30000; window.__store = {}; const FX = %s, MODELS = %s;
window.claude = { use: async n => { if (n !== 'db') return null; return {
  collection: c => ({ get: async () => ({ docs: c === 'projekte' ? [{ data: () => FX.projekt }] : c === 'modell' ? MODELS.map(m => ({ data: () => m })) : [] }) }),
  doc: p => ({ set: async d => { window.__store[p] = JSON.parse(JSON.stringify(d)); }, get: async () => ({ exists: false }) }) }; } };
""" % (json.dumps(fx), json.dumps(models))
def offen(pw, models):
    b = pw.chromium.launch(); pg = b.new_page(viewport={'width': 1400, 'height': 900}); errs = []
    pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.route('https://cdnjs.cloudflare.com/ajax/libs/three.js/r128/three.min.js', lambda r: r.fulfill(path='/tmp/nm/node_modules/three/build/three.min.js', content_type='application/javascript'))
    pg.route('https://fonts.**', lambda r: r.abort()); pg.add_init_script(mock(models))
    pg.goto('file:///home/claude/3d-tool/dist/gebaeudemodell.html'); pg.wait_for_function("window.__gm && __gm.st.vw", timeout=20000)
    return b, pg, errs
stand = lambda pg: pg.evaluate("({ raeume: __gm.st.floors.reduce((s, f) => s + GM.roomsWithMeta(f.g, f.meta).length, 0), we: new Set(__gm.st.floors.flatMap(f => f.meta.map(m => m.we).filter(Boolean))).size, waende: __gm.st.floors.reduce((s, f) => s + f.g.waende.length, 0) })")
with sync_playwright() as pw:
    b, pg, errs = offen(pw, [fx['modell']]); a = stand(pg)
    pg.evaluate("__gm.st.dirty = true"); pg.click('#panel [data-tab="datei"]'); pg.click('#save'); pg.wait_for_timeout(600)
    store = pg.evaluate('window.__store'); b.close()
    teile = [k for k in store if '~' in k]; print('Gespeichert:', {k: len(json.dumps(v)) for k, v in store.items()})
    assert len(teile) == 6 and all(len(json.dumps(store[k])) < 30000 for k in store), 'Aufteilung fehlt'
    assert all('kontur' not in r for k in teile for r in store[k]['geschoss']['raeume'])
    b, pg, errs2 = offen(pw, list(store.values())); c = stand(pg); b.close()
    print('vorher', a, 'nachher', c); assert a == c and a['we'] == 20
    # Regelgeschoss: 4. OG leer, Grundriss vom 3. OG übernehmen, Wohneinheiten neu nummeriert, Rückgängig
    m = dict(fx['modell']); m['geschosse'] = [g if g['id'] != 'og4' else {**g, 'knoten': [], 'waende': [], 'oeffnungen': [], 'raeume': []} for g in m['geschosse']]
    b, pg, errs3 = offen(pw, [m]); pg.evaluate("__gm.selectFloor('og4')"); pg.click('#panel [data-tab="raeume"]'); pg.wait_for_timeout(200)
    pg.select_option('#k-von', 'og3'); pg.click('#k-ok'); pg.wait_for_timeout(300)
    k = pg.evaluate("(() => { const f = __gm.st.floors.find(x => x.id === 'og4'); return { r: GM.roomsWithMeta(f.g, f.meta).length, eigen: f.g.oeffnungen.every(o => o.eigen), we: new Set(__gm.st.floors.flatMap(x => x.meta.map(m => m.we).filter(Boolean))).size }; })()")
    print('Grundriss übernommen:', k); assert k == {'r': 21, 'eigen': True, 'we': 20}
    assert pg.locator('#k-ok').count() == 0, 'Übernehmen nur auf leeren Geschossen'
    pg.click('#undo'); pg.wait_for_timeout(200); assert pg.evaluate("__gm.st.floors.find(x => x.id === 'og4').g.waende.length") == 0; assert pg.locator('#k-ok').count() == 1
    pg.evaluate("__gm.selectFloor('og3')"); pg.wait_for_timeout(200); assert pg.locator('#k-ok').count() == 0, 'kein Überschreiben eines vorhandenen Geschosses'; b.close()
    print('Fehler:', errs + errs2 + errs3); assert not errs and not errs2 and not errs3
