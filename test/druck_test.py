"""Pläne drucken: je Geschoss ein Blatt, Maßstab automatisch (1:100 auf A4, sonst A3/1:200), PDF über den Druck (eigene Testdaten)."""
import json, subprocess
from playwright.sync_api import sync_playwright
from pdf2image import convert_from_path
for name, soll in [('BA_MFH20', ['A4 1:100'] * 6), ('BA_MFH24_lang', ['A4 1:200'] * 4)]:
    fx = json.loads(subprocess.check_output(['node', '/home/claude/3d-tool/tools/perf_fixture.js', name]))
    mock = r"""window.claude={use:async n=>{ if(n!=='db') return null; return { collection:c=>({get:async()=>({docs:c==='projekte'?[{data:()=>(%s)}]:[]})}), doc:p=>({set:async()=>{}, get:async()=>({exists:false})}) };}};window.print=()=>{window.__druck=(window.__druck||0)+1};""" % json.dumps(fx['projekt'])
    with sync_playwright() as pw:
        b = pw.chromium.launch(); pg = b.new_page(); errs = []; pg.on('pageerror', lambda e: errs.append(str(e)))
        pg.route('https://fonts.**', lambda r: r.abort()); pg.add_init_script(mock); pg.goto('file:///home/claude/3d-tool/dist/gebaeudemodell.html'); pg.wait_for_function('window.__gm && __gm.st.vw')
        pg.click('#panel [data-tab="datei"]'); pg.click('#dr-ok'); pg.wait_for_timeout(300)
        bl = pg.evaluate("[...document.querySelectorAll('#druck .blatt')].map(x => (x.classList.contains('a3') ? 'A3 ' : 'A4 ') + x.querySelector('header').innerText.match(/1:\\d+/)[0])")
        print(name, bl); assert pg.evaluate('window.__druck') == 1 and bl == soll, bl
        pg.emulate_media(media='print'); pg.pdf(path='/tmp/druck_test.pdf', prefer_css_page_size=True); b.close()
    ps = convert_from_path('/tmp/druck_test.pdf', dpi=30); print('  PDF-Seiten', len(ps), ps[0].size); assert len(ps) == len(soll)
    assert not errs, errs
print('Fehler: []')
