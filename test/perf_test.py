"""Leistungstest der Seite mit einem Mehrfamilienhaus (eigene Testdaten): python3 test/perf_test.py [Testhaus_D_MFH20]
   Budgets (Desktop, Chromium headless): Laden < 1500 ms, Neuzeichnen 2D < 40 ms, Maus über dem Plan < 16 ms, Ansicht Haus < 400 ms, IFC < 1500 ms."""
import json, subprocess, sys
from playwright.sync_api import sync_playwright
name = sys.argv[1] if len(sys.argv) > 1 else 'Testhaus_D_MFH20'
fx = json.loads(subprocess.check_output(['node', '/home/claude/3d-tool/tools/perf_fixture.js', name]))
mock = r"""
window.__saved=[]; const FX=%s;
window.claude={use:async n=>{ if(n==='mcp') return {callTool:async()=>({content:[{type:'text',text:'Allowed directories:\nC:\\x'}]})};
  if(n!=='db') return null; return {
  collection:c=>({get:async()=>({docs:c==='projekte'?[{data:()=>FX.projekt}]:c==='modell'&&FX.modell?[{data:()=>FX.modell}]:[]})}),
  doc:p=>({set:async d=>{window.__saved.push([p,JSON.stringify(d).length]);}, get:async()=>({exists:false})})
};}};
""" % json.dumps(fx)
B = {'laden': 1500, 'refresh2d': 40, 'draw2d': 25, 'hover': 16, 'geschoss': 60, 'haus': 400, 'bild3d': 33, 'ifc': 1500, 'modelDoc': 60, 'weErkennen': 400}
with sync_playwright() as pw:
    b = pw.chromium.launch(args=['--use-gl=swiftshader', '--enable-unsafe-swiftshader']); errs = []
    pg = b.new_page(viewport={'width': 1600, 'height': 950})
    pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.route('https://cdnjs.cloudflare.com/ajax/libs/three.js/r128/three.min.js', lambda r: r.fulfill(path='/tmp/nm/node_modules/three/build/three.min.js', content_type='application/javascript'))
    pg.route('https://fonts.**', lambda r: r.abort())
    pg.add_init_script(mock)
    pg.add_init_script("window.__t0 = performance.now();")
    pg.goto('file:///home/claude/3d-tool/dist/gebaeudemodell.html')
    pg.wait_for_function("window.__gm && __gm.st.vw && document.querySelector('#rooms').innerText.includes('Wohnen')", timeout=20000)
    R = {'laden': pg.evaluate('performance.now() - __t0')}
    def avg(js, n=8): return pg.evaluate(f"(() => {{ {js}; const t = performance.now(); for (let i = 0; i < {n}; i++) {{ {js}; }} return (performance.now() - t) / {n}; }})()")
    fid = pg.evaluate("__gm.st.floors.find(f => f.name === '1. OG').id"); pg.evaluate(f"__gm.selectFloor('{fid}')")
    R['refresh2d'] = avg('__gm.refresh()'); R['draw2d'] = avg('__gm.draw2d()')
    R['hover'] = pg.evaluate("""(() => { const s = document.querySelector('#plan'), r = s.getBoundingClientRect(); document.querySelector('#t-wall').click(); let t = performance.now();
      for (let i = 0; i < 30; i++) s.dispatchEvent(new PointerEvent('pointermove', { clientX: r.left + 300 + i * 13, clientY: r.top + 250 + i * 7, bubbles: true }));
      const v = (performance.now() - t) / 30; document.querySelector('#t-sel').click(); return v; })()""")
    R['geschoss'] = pg.evaluate("""(() => { const fs = __gm.st.floors; let t = performance.now(); for (const f of fs) __gm.selectFloor(f.id); return (performance.now() - t) / fs.length; })()""")
    R['modelDoc'] = avg('__gm.modelDoc()', 5)
    R['haus'] = pg.evaluate("(async () => { __gm.setView('haus'); await __gm.draw3d(); const t = performance.now(); await __gm.draw3d(); return performance.now() - t; })()")
    R['bild3d'] = avg('__gm.frame()', 10)
    pg.evaluate("__gm.setView('2d')")
    R['ifc'] = pg.evaluate("(() => { const t = performance.now(); const s = GMIFC.exportIFC(__gm.modelDoc(), {}); window.__ifcLen = s.length; return performance.now() - t; })()")
    # Wohneinheiten erkennen (ersetzt die Zuordnung aus den Testdaten) und Prüfung
    pg.click('#panel [data-tab="raeume"]'); pg.wait_for_timeout(100)
    # gemessen in der Seite: Bestätigen bis neu gezeichnete Anzeige (ohne Umläufe des Testwerkzeugs, die unter Last schwanken)
    R['weErkennen'] = pg.evaluate("""() => new Promise(res => { const box = document.querySelector('#webar'); let t1 = performance.now();
      const ob = new MutationObserver(() => { ob.disconnect(); res(performance.now() - t1); }); ob.observe(box, { childList: true });
      document.querySelector('#we-auto').click(); const d = document.querySelector('#dlg'); if (d && d.open) { t1 = performance.now(); document.querySelector('#dlg-yes').click(); } })""")
    pg.wait_for_function("document.querySelector('#webar').innerText.includes('zugeordnet')"); we = pg.inner_text('#webar'); print('WE:', we.replace('\n', ' '))
    assert 'prüfen' not in we, we
    pg.screenshot(path='/tmp/perf_we_' + name + '.png')
    info = pg.evaluate("({ raeume: __gm.st.floors.reduce((s, f) => s + GM.roomsWithMeta(f.g, f.meta).length, 0), waende: __gm.st.floors.reduce((s, f) => s + f.g.waende.length, 0), ifc: __ifcLen, pruef: document.querySelector('#pruef').children.length })")
    pg.screenshot(path='/tmp/perf_' + name + '.png')
    print(name, info)
    bad = []
    for k, v in R.items():
        ok = v <= B[k]; bad += [] if ok else [k]; print(f'  {k:10s} {v:8.1f} ms   Budget {B[k]:5d}  {"ok" if ok else "ZU LANGSAM"}')
    print('Fehler:', errs); b.close()
    if errs or bad: sys.exit(1)
