"""Planunterlage: Bild laden, Maßstab an bekannter Strecke, Lage auf Wandecke, bleibt nach Neuladen; PDF mit Planmaßstab 1:100.
   Testplan (eigene Daten): 700 × 560 px, Rechteck 500 × 400 px, Maßlinie über 500 px = 10,00 m."""
import os
from PIL import Image, ImageDraw
from playwright.sync_api import sync_playwright
im = Image.new('RGB', (700, 560), 'white'); d = ImageDraw.Draw(im); d.rectangle((100, 100, 600, 500), outline='black', width=9); d.line((100, 60, 600, 60), fill='black', width=2)
im.save('/tmp/testplan.png'); im.save('/tmp/testplan.pdf', resolution=72)  # PDF: 1 px = 1 pt
fx = open('/home/claude/3d-tool/fixtures/beispiel.json').read()
mock = r"""window.claude={use:async n=>{ if(n!=='db') return null; return { collection:c=>({get:async()=>({docs:c==='projekte'?[{data:()=>(%s)}]:[]})}), doc:p=>({set:async()=>{}, get:async()=>({exists:false})}) };}};""" % fx
NM = '/tmp/nm/node_modules'
with sync_playwright() as pw:
    b = pw.chromium.launch(); ctx = b.new_context(viewport={'width': 1400, 'height': 900}); errs = []
    ctx.route('https://fonts.**', lambda r: r.abort())
    ctx.route('https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js', lambda r: r.fulfill(path=NM + '/pdfjs-dist/build/pdf.min.js', content_type='application/javascript'))
    ctx.route('https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js', lambda r: r.fulfill(path=NM + '/pdfjs-dist/build/pdf.worker.min.js', content_type='application/javascript'))
    ctx.add_init_script(mock)
    def oeffnen():
        pg = ctx.new_page(); pg.on('pageerror', lambda e: errs.append(str(e))); pg.goto('file:///home/claude/3d-tool/dist/gebaeudemodell.html'); pg.wait_for_function('window.__gm && __gm.st.vw'); pg.wait_for_timeout(300); return pg
    pg = oeffnen(); box = pg.locator('#plan').bounding_box()
    U = lambda: pg.evaluate('__gm.st.unter && { x: __gm.st.unter.x, y: __gm.st.unter.y, s: __gm.st.unter.s, w: __gm.st.unter.w, k: __gm.st.vw.k, ox: __gm.st.vw.ox, oy: __gm.st.vw.oy, kal: __gm.st.unter.kalibriert }')
    def bild(u, v): q = U(); return box['x'] + q['ox'] + (q['x'] + u * q['s']) * q['k'], box['y'] + q['oy'] + (q['y'] + v * q['s']) * q['k']
    pg.click('#panel [data-tab="datei"]'); pg.set_input_files('#u-datei', '/tmp/testplan.png'); pg.wait_for_function('__gm.st.unter && !document.querySelector("#unter").hidden')
    print('geladen:', pg.inner_text('#u-info'))
    pg.click('#u-mass'); pg.mouse.click(*bild(100, 60)); pg.mouse.click(*bild(600, 60)); pg.fill('#u-L', '10'); pg.click('#u-ok'); pg.wait_for_timeout(100)
    q = U(); print('Maßstab:', round(q['s'], 2), 'mm/px'); assert abs(q['s'] - 20) < 0.3 and q['kal']
    n = pg.evaluate("(() => { const f = __gm.st.floors.find(x => x.id === __gm.st.fid); const n = f.g.knoten.reduce((a, b) => (a.x + a.y < b.x + b.y ? a : b)); return [n.x, n.y]; })()")
    pg.click('#u-lage'); pg.mouse.click(*bild(100, 100)); q = U(); pg.mouse.click(box['x'] + q['ox'] + n[0] * q['k'] + 3, box['y'] + q['oy'] + n[1] * q['k'] + 2); pg.wait_for_timeout(100)
    q = U(); ecke = [q['x'] + 100 * q['s'], q['y'] + 100 * q['s']]; print('Planecke', ecke, 'Wandecke', n); assert abs(ecke[0] - n[0]) < 2 and abs(ecke[1] - n[1]) < 2
    pg.fill('#u-deck', '80'); pg.dispatch_event('#u-deck', 'input'); pg.keyboard.press('Escape'); pg.wait_for_timeout(500)
    assert pg.evaluate("getComputedStyle(document.querySelector('#unter')).opacity") == '0.8'
    pg.screenshot(path='/tmp/unterlage.png'); pg.keyboard.press('u'); pg.wait_for_timeout(100); assert pg.is_hidden('#unter'); pg.keyboard.press('u')
    pg.click('#v3d'); pg.wait_for_timeout(200); assert pg.is_hidden('#unter'); pg.click('#v2d'); pg.close()
    pg = oeffnen(); q = U(); print('nach Neuladen:', q and round(q['s'], 2)); assert q and abs(q['s'] - 20) < 0.3 and pg.is_visible('#unter')
    # PDF in einem anderen Geschoss: 1 pt bei 1:100 = 35,28 mm
    pg.click('button[data-f="mwdsh1tb46rqy"]'); pg.wait_for_timeout(200); pg.click('#panel [data-tab="datei"]'); assert not pg.evaluate('!!__gm.st.unter'), 'Unterlage je Geschoss'
    pg.set_input_files('#u-datei', '/tmp/testplan.pdf'); pg.wait_for_function('__gm.st.unter && !document.querySelector("#unter").hidden', timeout=20000)
    q = U(); print('PDF:', q['w'], 'px, Maßstab', round(q['s'], 2), 'mm/px, Feld 1:', pg.input_value('#u-mst')); assert pg.input_value('#u-mst') == '100' and abs(q['s'] * q['w'] / 700 - 35.28) < 0.05
    pg.fill('#u-mst', '50'); pg.press('#u-mst', 'Enter'); pg.wait_for_timeout(100); assert abs(U()['s'] * U()['w'] / 700 - 17.64) < 0.05
    print('Fehler:', errs); assert not errs; b.close()
