"""Sichtprüfung: hell/dunkel, Breiten 1440/1024/390, alle Reiter und Ansichten. Prüft, dass nichts waagrecht überläuft,
   die Kopfzeile nicht umbricht und Bedienelemente erreichbar sind; legt Bildschirmfotos unter /tmp/ansicht_* ab."""
import json, subprocess
from playwright.sync_api import sync_playwright
proj = json.loads(subprocess.check_output(['node', '/home/claude/3d-tool/tools/perf_fixture.js', 'BA_MFH20']))['projekt']
mock = r"""window.claude={use:async n=>{ if(n!=='db') return null; return { collection:c=>({get:async()=>({docs:c==='projekte'?[{data:()=>(%s)}]:[]})}), doc:p=>({set:async()=>{}, get:async()=>({exists:false})}) };}};""" % json.dumps(proj)
UEBER = """(() => { const r = []; document.querySelectorAll('#panel .pane:not([hidden]), header.float.top, nav.float.rail').forEach(e => { if (e.scrollWidth > e.clientWidth + 2) r.push((e.id || e.className) + ' ' + e.scrollWidth + '>' + e.clientWidth); });
  const h = document.querySelector('header.float.top').getBoundingClientRect(); if (h.height > (innerWidth > 860 ? 80 : 160)) r.push('Kopfzeile ' + Math.round(h.height) + ' px hoch'); return r; })()"""
probleme = []
with sync_playwright() as pw:
    b = pw.chromium.launch(args=['--use-gl=swiftshader', '--enable-unsafe-swiftshader'])
    for schema in ['light', 'dark']:
        for w, h in [(1440, 900), (1024, 768), (390, 844)]:
            pg = b.new_page(viewport={'width': w, 'height': h}, color_scheme=schema); errs = []; pg.on('pageerror', lambda e: errs.append(str(e)))
            pg.route('https://fonts.**', lambda r: r.abort()); pg.route('https://cdnjs.cloudflare.com/ajax/libs/three.js/r128/three.min.js', lambda r: r.fulfill(path='/tmp/nm/node_modules/three/build/three.min.js', content_type='application/javascript'))
            pg.add_init_script(mock); pg.goto('file:///home/claude/3d-tool/dist/gebaeudemodell.html'); pg.wait_for_function('window.__gm && __gm.st.vw'); pg.wait_for_timeout(300)
            if w <= 860 and pg.is_hidden('#panel'): pg.click('#panel-t')
            for tab in ['auswahl', 'raeume', 'pruefung', 'dach', 'datei']:
                if pg.is_visible('#panel [data-tab="%s"]' % tab): pg.click('#panel [data-tab="%s"]' % tab); pg.wait_for_timeout(80)
                u = pg.evaluate(UEBER); probleme += ['%s %d %s: %s' % (schema, w, tab, x) for x in u]
                if tab in ('raeume', 'datei'): pg.screenshot(path='/tmp/ansicht_%s_%d_%s.png' % (schema, w, tab))
            for v in ['#v3d', '#vhaus']: pg.click(v); pg.wait_for_timeout(500); pg.screenshot(path='/tmp/ansicht_%s_%d_%s.png' % (schema, w, v[1:]))
            if errs: probleme.append('%s %d: Fehler %s' % (schema, w, errs[:2]))
            pg.close()
    b.close()
print('Probleme:', probleme or 'keine'); assert not probleme
print('Fehler: []')
