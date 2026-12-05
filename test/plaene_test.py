"""Ablauf „aus Plänen“ (ohne Aufmaß vor Ort): Projekt aus der Bestandsaufnahme nur mit Geschossen, Grundriss im Gebäudemodell
   über eine Planunterlage gezeichnet, Nutzung wählen (Temperatur und Beheizung folgen), exportieren. Eigene Testdaten."""
import json, re
from PIL import Image, ImageDraw
from playwright.sync_api import sync_playwright
im = Image.new('RGB', (800, 600), 'white'); d = ImageDraw.Draw(im); d.rectangle((100, 100, 700, 500), outline='black', width=8); d.line((400, 100, 400, 500), fill='black', width=4); im.save('/tmp/plan_eg.png')
proj = {'id': 'plan1', 'name': 'Plan-Test', 'objekt': {'we': 1, 'nord': 0, 'typ': 'Einfamilienhaus'}, 'bauteile': [], 'geaendert': 1,
        'geschosse': [{'id': 'kg', 'name': 'KG', 'hoehe': 2.3, 'geschossHoehe': 2.6, 'okff': -2.6, 'nivFix': True, 'raeume': []}, {'id': 'eg', 'name': 'EG', 'hoehe': 2.5, 'geschossHoehe': 2.8, 'raeume': []}]}
mock = r"""window.__files=[];window.claude={use:async n=>{ if(n==='mcp') return {callTool:async(s,t,a)=>{ if(t==='list_allowed_directories') return {content:[{type:'text',text:'Allowed directories:\nC:\\x'}]}; window.__files.push([t,a.path,a.content]); return {content:[{type:'text',text:'ok'}]}; }};
 if(n!=='db') return null; return { collection:c=>({get:async()=>({docs:c==='projekte'?[{data:()=>(%s)}]:[]})}), doc:p=>({set:async()=>{}, get:async()=>({exists:false})}) };}};""" % json.dumps(proj)
with sync_playwright() as pw:
    b = pw.chromium.launch(); pg = b.new_page(viewport={'width': 1440, 'height': 900}); errs = []; pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.route('https://fonts.**', lambda r: r.abort()); pg.add_init_script(mock); pg.goto('file:///home/claude/3d-tool/dist/gebaeudemodell.html'); pg.wait_for_function('window.__gm && __gm.st.vw')
    pg.evaluate("__gm.selectFloor('eg')"); pg.click('#panel [data-tab="pruefung"]'); pg.wait_for_timeout(150); assert 'Noch keine Räume' in pg.inner_text('#ablauf')
    # Planunterlage: 600 px = 12 m
    pg.click('#panel [data-tab="datei"]'); pg.set_input_files('#u-datei', '/tmp/plan_eg.png'); pg.wait_for_function('__gm.st.unter && !document.querySelector("#unter").hidden')
    box = pg.locator('#plan').bounding_box()
    def bild(u, v): q = pg.evaluate('({ x: __gm.st.unter.x, y: __gm.st.unter.y, s: __gm.st.unter.s, k: __gm.st.vw.k, ox: __gm.st.vw.ox, oy: __gm.st.vw.oy })'); return box['x'] + q['ox'] + (q['x'] + u * q['s']) * q['k'], box['y'] + q['oy'] + (q['y'] + v * q['s']) * q['k']
    pg.click('#u-mass'); pg.mouse.click(*bild(100, 100)); pg.mouse.click(*bild(700, 100)); pg.fill('#u-L', '12'); pg.click('#u-ok'); pg.wait_for_timeout(100)
    pg.keyboard.press('f'); pg.wait_for_timeout(100)
    # Außenkontur 12 × 8 m und Innenwand per Tastatur, Start an der Planecke
    pg.click('#t-wall'); pg.mouse.click(*bild(100, 100)); pg.wait_for_timeout(50)
    for keys, arrow in [('12', 'ArrowRight'), ('8', 'ArrowDown'), ('12', 'ArrowLeft'), ('8', 'ArrowUp')]: pg.keyboard.type(keys); pg.keyboard.press(arrow); pg.wait_for_timeout(60)
    pg.keyboard.press('Escape'); pg.mouse.click(*bild(400, 100)); pg.keyboard.type('8'); pg.keyboard.press('ArrowDown'); pg.keyboard.press('Escape'); pg.wait_for_timeout(150)
    rs = pg.evaluate("GM.roomsWithMeta(__gm.st.floors.find(f => f.id === 'eg').g, __gm.st.floors.find(f => f.id === 'eg').meta).map(r => [r.name, +r.flaeche_m2.toFixed(2), r.mitte])"); print('Räume:', rs); assert len(rs) == 2
    # Nutzung wählen: Wohnen (20 °C) und Keller → unbeheizt, 10 °C; Name folgt der Nutzung
    pg.click('#t-sel'); k = pg.evaluate('[__gm.st.vw.k, __gm.st.vw.ox, __gm.st.vw.oy]')
    for (n, a, m), nu in zip(rs, ['Wohnen', 'Keller']):
        pg.mouse.click(box['x'] + k[1] + m[0] * k[0], box['y'] + k[2] + m[1] * k[0]); pg.wait_for_timeout(100); pg.fill('#p-u', nu); pg.press('#p-u', 'Enter'); pg.wait_for_timeout(100)
    meta = pg.evaluate("__gm.st.floors.find(f => f.id === 'eg').meta.map(m => [m.name, m.nutzung, m.temp, m.beheizt])"); print('Raumdaten:', meta)
    assert sorted(meta) == [['Keller', 'Keller', 10, 'nein'], ['Wohnen', 'Wohnen', 20, None]], meta
    pg.mouse.click(box['x'] + k[1] + rs[0][2][0] * k[0], box['y'] + k[2] + rs[0][2][1] * k[0]); pg.wait_for_timeout(100); pg.select_option('#p-bh', 'nein'); pg.wait_for_timeout(100)
    assert pg.evaluate("__gm.st.floors.find(f => f.id === 'eg').meta.filter(m => m.beheizt === 'nein').length") == 2; pg.click('#undo'); pg.wait_for_timeout(100)
    pg.click('#ifc'); pg.wait_for_function('window.__files.length >= 4', timeout=15000)
    ifc = [f for f in pg.evaluate('window.__files') if f[1].endswith('.ifc')][0][2]; csv = [f for f in pg.evaluate('window.__files') if f[1].endswith('.csv')][0][2]
    assert len(re.findall(r'IFCSPACE\(', ifc)) == 2 and 'HeatingDryBulb' in ifc, 'IFC-Räume'; z = csv.split('\r\n'); print(z[1:3]); assert z[1].startswith('"EG";"Wohnen";;"Wohnen";"ja";20,00;46,54;2,50;116,35;14,54;0,00;0,00;0,00;14,54;0,00;20,00;') or z[1].startswith('"EG";"Wohnen";;"Wohnen";"ja";20,00;46,54;2,50;116,35;14,54;0,00;20,00;0,00;14,54;0,00;0,00;'), 'Innenwand zählt nicht als Außenfläche'; assert '"Keller";;"Keller";"nein";10,00;' in csv
    # die Innenwand wurde mit dem Wandtyp „Außenwand“ gezeichnet: Prüfung warnt, nach Umstellen auf Innenwand nicht mehr
    pg.click('#panel [data-tab="pruefung"]'); pg.wait_for_timeout(200); assert 'zwischen zwei Räumen' in pg.inner_text('#pruef')
    pg.click('#pruef .pr.warn:has-text("zwischen zwei Räumen")'); pg.wait_for_timeout(150); pg.select_option('#p-ext', '0'); pg.wait_for_timeout(200)
    pg.click('#panel [data-tab="pruefung"]'); pg.wait_for_timeout(200); assert 'zwischen zwei Räumen' not in pg.inner_text('#pruef'); print('Warnung Außenwand zwischen Räumen: ok')
    pg.click('#ifc'); pg.wait_for_timeout(1500)
    pg.click('#panel [data-tab="pruefung"]'); pg.wait_for_timeout(200); ab = pg.inner_text('#ablauf'); print(ab.replace('\n', ' | ')[:240]); assert 'Aktuell' in ab
    print('Fehler:', errs); assert not errs; b.close()
