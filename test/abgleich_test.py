"""Abgleich mit der Bestandsaufnahme: nach dem Speichern dort ergänzter Raum erscheint in der Prüfung, „Wände neu übernehmen“
   erzeugt nur das geänderte Geschoss neu (eigene Innenwand im KG bleibt). Eigene Testdaten."""
import json, copy, subprocess
from playwright.sync_api import sync_playwright
p = json.load(open('/home/claude/3d-tool/fixtures/beispiel.json')); alt = json.load(open('/home/claude/3d-tool/fixtures/alt/beispiel_93beca6.json'))
p2 = copy.deepcopy(p); eg = [g for g in p2['geschosse'] if g['name'] == 'EG'][0]
kg = [g for g in alt['geschosse'] if g['name'] == 'KG'][0]; kg['knoten'] += [{'id': 'tA', 'x': 1000, 'y': 1000}, {'id': 'tB', 'x': 1000, 'y': 2000}]; kg['waende'].append({'id': 'tW', 'a': 'tA', 'b': 'tB', 't': 115, 'ts': 57, 'ext': False})  # eigene Wand im KG
eg['raeume'].append({'id': 'neu1', 'name': 'Anbau', 'x': 20, 'y': 0, 'segs': [{'dir': d, 'len': 3, 'grenzt': 'aussen', 'oeffnungen': []} for d in (0, 90, 180, 270)]})
mock = r"""window.claude={use:async n=>{ if(n!=='db') return null; return { collection:c=>({get:async()=>({docs:c==='projekte'?[{data:()=>(%s)}]:c==='modell'?[{data:()=>(%s)}]:[]})}), doc:p=>({set:async()=>{}, get:async()=>({exists:false})}) };}};"""
mock0 = mock; mock = mock0 % (json.dumps(p2), json.dumps(alt))
with sync_playwright() as pw:
    b = pw.chromium.launch(); pg = b.new_page(viewport={'width': 1400, 'height': 900}); errs = []; pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.route('https://fonts.**', lambda r: r.abort()); pg.add_init_script(mock); pg.goto('file:///home/claude/3d-tool/dist/gebaeudemodell.html'); pg.wait_for_function('window.__gm && __gm.st.vw')
    pg.wait_for_timeout(300); print('Hinweis:', pg.inner_text('#saveinfo')[:200]); pg.click('#panel [data-tab="pruefung"]'); pg.wait_for_timeout(200); t = pg.inner_text('#pruef'); print(t[:500])
    assert 'Anbau' in t and 'geändert' in t
    pg.evaluate("__gm.selectFloor(__gm.st.floors.find(f => f.name === 'EG').id)"); pg.wait_for_timeout(100); pg.click('#panel [data-tab="raeume"]')
    kgv = pg.evaluate("JSON.stringify(__gm.st.floors.find(f => f.name === 'KG').g)")
    pg.click('#reba'); pg.click('#reba'); pg.wait_for_timeout(300)
    n2 = pg.evaluate("GM.roomsWithMeta(__gm.st.floors.find(f => f.name === 'EG').g, __gm.st.floors.find(f => f.name === 'EG').meta).map(r => r.name)"); print('nachher', n2)
    assert pg.evaluate("__gm.st.floors.find(f => f.name === 'KG').g.waende.some(w => w.t === 115)"), 'eigene KG-Wand weg'; assert 'Anbau' in n2 and pg.evaluate("JSON.stringify(__gm.st.floors.find(f => f.name === 'KG').g)") == kgv, 'KG darf sich nicht ändern'; pg.click('#panel [data-tab="pruefung"]'); pg.wait_for_timeout(200); assert 'Anbau' not in pg.inner_text('#pruef'); print('Fehler', errs); assert not errs

# Wand an Nachbargebäude im älteren Modellstand als Innenwand gespeichert: Prüfung meldet sie, nach Typ Außenwand + Angrenzung ist die Meldung weg
d = json.loads(subprocess.check_output(['node', '/home/claude/3d-tool/test/abgleich_rand.js']))
with sync_playwright() as pw:
    b = pw.chromium.launch(); pg = b.new_page(viewport={'width': 1400, 'height': 900}); errs = []; pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.route('https://fonts.**', lambda r: r.abort()); pg.add_init_script(mock0 % (json.dumps(d['p']), json.dumps(d['m']))); pg.goto('file:///home/claude/3d-tool/dist/gebaeudemodell.html'); pg.wait_for_function('window.__gm && __gm.st.vw')
    pg.wait_for_timeout(300); pg.click('#panel [data-tab="pruefung"]'); pg.wait_for_timeout(200); t = pg.inner_text('#pruef'); print(t[:400])
    assert 'Nachbargebäude laut Bestandsaufnahme ist im Modell Innenwand' in t, t
    pg.click('#pruef >> text=Nachbargebäude laut Bestandsaufnahme'); pg.wait_for_timeout(200); assert pg.evaluate("__gm.st.sel && __gm.st.sel.id") == d['wand']
    pg.click('#panel [data-tab="auswahl"]'); pg.wait_for_timeout(100); pg.select_option('#p-ext', '1'); pg.wait_for_timeout(150); pg.select_option('#p-gz', 'nachbar'); pg.wait_for_timeout(150)
    pg.click('#panel [data-tab="pruefung"]'); pg.wait_for_timeout(200); t = pg.inner_text('#pruef'); assert 'Innenwand (älterer Stand)' not in t, t
    print('Angrenzung älterer Stand ok; Fehler:', errs); assert not errs; b.close()
