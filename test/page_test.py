"""Browser-Test der Seite Gebäudemodell mit simulierter Datenbank (Playwright)."""
import json, re
from playwright.sync_api import sync_playwright
fx = open('/home/claude/3d-tool/fixtures/beispiel.json').read()
mock = r"""
window.__saved=[];
const FX=%s;
window.__files=[];
window.claude={use:async n=>{ if(n==='mcp') return {callTool:async(srv,tool,args)=>{ if(tool==='list_allowed_directories') return {content:[{type:'text',text:'Allowed directories:\nC:\\Users\\Chris\\Documents\\Bestandsaufnahme-Export'}]}; window.__files.push([srv,tool,args.path,args.content.length,args.content.slice(0,40)]); return {}; }};
  if(n!=='db') return null; return {
  collection:c=>({get:async()=>({docs:c==='projekte'?[{data:()=>FX}]:[]})}),
  doc:p=>({set:async d=>{window.__saved.push([p,JSON.parse(JSON.stringify(d))]);}, get:async()=>({exists:false})})
};}};
""" % fx
def rooms(pg): return pg.inner_text('#rooms')
with sync_playwright() as pw:
    b = pw.chromium.launch(); errs = []
    pg = b.new_page(viewport={'width':1280,'height':900})
    pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.route('https://cdnjs.cloudflare.com/ajax/libs/three.js/r128/three.min.js', lambda r: r.fulfill(path='/tmp/nm/node_modules/three/build/three.min.js', content_type='application/javascript'))
    pg.route('https://fonts.**', lambda r: r.abort())
    pg.add_init_script(mock)
    pg.goto('file:///home/claude/3d-tool/dist/gebaeudemodell.html'); pg.wait_for_timeout(2200)
    print('EG geladen:\n' + rooms(pg))
    assert 'Wohnen / Essen' in rooms(pg) and '25,06' in rooms(pg)
    print('Autosave nach Übernahme:', [s[0] for s in pg.evaluate('window.__saved')])
    pg.screenshot(path='/tmp/gm_eg.png')
    # KG: neuen Raum 3,00 x 2,00 m (Maße innen) zeichnen
    pg.click('button[data-f="mwdsh1tb46rqy"]'); pg.wait_for_timeout(200)
    for _ in range(3): pg.click('#z-out')
    pg.click('#t-wall'); box = pg.locator('#plan').bounding_box(); sx, sy = box['x'] + 80, box['y'] + 200
    pg.mouse.click(sx, sy)
    for L, d in [('3', '0'), ('2', '90'), ('3', '180')]:
        pg.fill('#w-len', L); pg.click(f'#wallbar [data-dir="{d}"]'); pg.wait_for_timeout(100)
    pg.mouse.click(sx + 2, sy + 1); pg.wait_for_timeout(300)
    r = rooms(pg); print('KG nach Zeichnen:\n' + r)
    pg.screenshot(path='/tmp/gm_kg.png')
    assert '6,00' in r, 'neuer Raum 6,00 m² fehlt'
    pg.screenshot(path='/tmp/gm_kg.png')
    # Auswahl: Wand antippen, Dicke ändern, löschen, rückgängig
    pg.click('#t-sel'); n_before = len(re.findall(r'\n', r))
    pg.mouse.click(sx + 30, sy - 1); pg.wait_for_timeout(150); print('Auswahl:', pg.inner_text('#props').split('\n')[0])
    assert pg.inner_text('#props').startswith('Außenwand')
    pg.click('#p-del'); pg.wait_for_timeout(150); assert '6,00' not in rooms(pg); pg.click('#undo'); pg.wait_for_timeout(150); assert '6,00' in rooms(pg); print('Löschen + Rückgängig ok')
    # Öffnung setzen
    pg.click('#t-open'); pg.mouse.click(sx + 30, sy - 1); pg.wait_for_timeout(150); print('Öffnung:', pg.inner_text('#props').split('\n')[0])
    assert pg.inner_text('#props').startswith('Öffnung')
    # Raum umbenennen
    pg.click('#t-sel'); k = pg.evaluate('__gm.st.vw.k'); pg.mouse.click(sx + 1500 * k, sy + 1000 * k); pg.wait_for_timeout(150); pg.fill('#p-n', 'Lager'); pg.press('#p-n', 'Enter'); pg.wait_for_timeout(150)
    assert 'Lager' in rooms(pg); print('Umbenennen ok')
    # Wand per Tastatur: Länge tippen, Pfeiltaste; falsche Wand mit Rücktaste zurücknehmen
    pg.click('#t-wall'); pg.mouse.click(sx + 6000 * k, sy); pg.wait_for_timeout(100)
    for keys, arrow in [('2', 'ArrowRight'), ('1,5', 'ArrowDown'), ('9', 'ArrowLeft')]:
        pg.keyboard.type(keys); pg.keyboard.press(arrow); pg.wait_for_timeout(80)
    pg.keyboard.press('Backspace'); pg.wait_for_timeout(120)
    assert len(pg.evaluate('__gm.st.chain.pts')) == 3, pg.evaluate('__gm.st.chain')
    P1 = pg.evaluate('__gm.st.chain.pts[1]')
    for keys, arrow in [('2', 'ArrowLeft'), ('1,5', 'ArrowUp')]:
        pg.keyboard.type(keys); pg.keyboard.press(arrow); pg.wait_for_timeout(80)
    pg.wait_for_timeout(200); r = rooms(pg); assert pg.evaluate('__gm.st.chain') is None and '3,00' in r, r; print('Tastatur-Wand ok')
    # Fangen: Ecke und Fluchtlinie
    pg.mouse.click(sx + 6000 * k + 3, sy + 2); f = pg.evaluate('__gm.st.snapInfo'); print('Fang Ecke:', f['kind'])
    pg.keyboard.press('Escape'); c = P1 + pg.evaluate('[__gm.st.vw.k, __gm.st.vw.ox, __gm.st.vw.oy]')
    pg.mouse.move(box['x'] + c[0] * c[2] + c[3] + 3, box['y'] + (c[1] + 3500) * c[2] + c[4]); pg.wait_for_timeout(60); f = pg.evaluate('__gm.st.snapInfo'); h = pg.evaluate('__gm.st.hover'); print('Fang Flucht:', f['kind'], h, c[:2]); pg.screenshot(path='/tmp/gm_fang.png', clip={'x': box['x'] + c[0]*c[2] + c[3] - 260, 'y': box['y'] + c[1]*c[2] + c[4] - 120, 'width': 420, 'height': 300})
    assert f['kind'] == 'Flucht' and h[0] == c[0]; pg.keyboard.press('Escape'); pg.click('#t-sel')
    pg.wait_for_timeout(1800); saved = pg.evaluate('window.__saved'); last = saved[-1][1]
    kg = [g for g in last['geschosse'] if g['name'] == 'KG'][0]
    print('Gespeichert:', saved[-1][0], 'Version', last['version'], 'KG Räume', [(x['name'], x['flaeche_m2']) for x in kg['raeume']], 'Öffnungen', len(kg['oeffnungen']))
    # Dach-Reiter: Traufe/First berechnet, Dachfenster-Liste mit Dachflächen (Zwischenspeicher liefert das Dachergebnis, nicht die Eingaben)
    pg.click('#panel [data-tab="dach"]'); pg.wait_for_timeout(150); di = pg.inner_text('#d-info'); print('Dach:', di[:80]); assert re.search(r'Traufe \d+,\d+ m, First \d+,\d+ m', di), di
    assert not pg.is_disabled('#df-add'), 'Dachfenster: keine Dachflächen'
    # Dachfenster hinzufügen: landet auf einer Fläche, auf die es passt (keine Warnung); zu hohe Unterkante meldet „Passt nicht“, Prüfung ebenso
    pg.click('#df-add'); pg.wait_for_timeout(200); assert pg.locator('#dfl .df').count() == 1 and pg.locator('#dfl .dfw').count() == 0, pg.inner_text('#dfl')
    pg.fill('#dfl [data-k="unterkante"]', '900'); pg.dispatch_event('#dfl [data-k="unterkante"]', 'change'); pg.wait_for_timeout(250)
    assert 'Passt nicht' in pg.inner_text('#dfl .dfw'), pg.inner_text('#dfl'); assert any('Dachfenster 1 liegt nicht ganz' in t for t in pg.evaluate('__gm.pruefC().map(x => x.text)')), 'Prüfung ohne Dachfenster-Meldung'
    pg.click('#dfl .del'); pg.wait_for_timeout(200); assert pg.locator('#dfl .df').count() == 0; print('Dachfenster: Platz, Warnung, Prüfung ok')
    pg.click('#ifc'); pg.wait_for_timeout(500); print('IFC:', pg.inner_text('#saveinfo'), pg.evaluate('window.__files'))
    assert pg.evaluate('window.__files.length') == 4 and pg.evaluate('window.__files[3][2]').endswith('_Flaechen.csv') and pg.evaluate('window.__files[1][2]').endswith('_Gebaeudemodell.json') and pg.evaluate('window.__files[2][2]').endswith('_Raumtool_Nacharbeit.txt')
    pg.click('#panel [data-tab="pruefung"]'); pg.wait_for_timeout(200); ab = pg.inner_text('#ablauf'); print('Ablauf:', ab.replace('\n', ' | ')[:300]); assert 'Aktuell' in ab and 'Bestandsaufnahme übernommen' in ab, ab
    pg.click('#v3d'); pg.wait_for_timeout(1000); pg.screenshot(path='/tmp/gm_3d.png')
    pg.set_viewport_size({'width':390,'height':844}); pg.click('#v2d'); pg.wait_for_timeout(300); pg.screenshot(path='/tmp/gm_phone.png', full_page=True)
    print('Fehler:', errs); b.close()
