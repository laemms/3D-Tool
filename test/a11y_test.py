"""Barrierefreiheit (axe-core): Hauptansicht, alle Reiter, Auswahl Wand/Öffnung, 3D, Tastenhilfe. Gemeldet werden Verstöße
   der Stufen „serious“ und „critical“ (WCAG 2.1 A/AA); Farbkontrast wird mitgeprüft. axe-core liegt in /tmp/nm (npm i axe-core)."""
import json, sys
from playwright.sync_api import sync_playwright
AXE = '/tmp/nm/node_modules/axe-core/axe.min.js'
fx = open('/home/claude/3d-tool/fixtures/beispiel.json').read()
mock = r"""window.claude={use:async n=>{ if(n!=='db') return null; return { collection:c=>({get:async()=>({docs:c==='projekte'?[{data:()=>(%s)}]:[]})}), doc:p=>({set:async()=>{}, get:async()=>({exists:false})}) };}};""" % fx
fund = {}
def pruef(pg, wo):
    pg.add_script_tag(path=AXE) if not pg.evaluate('!!window.axe') else None
    r = pg.evaluate("""async () => { const r = await axe.run(document, { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] }, resultTypes: ['violations'] });
      return r.violations.filter(v => v.impact === 'serious' || v.impact === 'critical').map(v => ({ id: v.id, impact: v.impact, n: v.nodes.length, ziel: v.nodes.slice(0, 4).map(x => x.target.join(' ')), msg: v.nodes[0].failureSummary.split('\\n').slice(0, 3).join(' ') })); }""")
    for v in r: fund.setdefault(v['id'], []).append((wo, v))
    print(wo + ':', 'ok' if not r else ', '.join(v['id'] + '×' + str(v['n']) for v in r))
with sync_playwright() as pw:
    b = pw.chromium.launch(); errs = []; pg = b.new_page(viewport={'width': 1400, 'height': 900}, color_scheme='dark' if '--dunkel' in sys.argv else 'light')
    pg.on('pageerror', lambda e: errs.append(str(e))); pg.route('https://fonts.**', lambda r: r.abort())
    pg.route('https://cdnjs.cloudflare.com/ajax/libs/three.js/r128/three.min.js', lambda r: r.fulfill(path='/tmp/nm/node_modules/three/build/three.min.js', content_type='application/javascript'))
    pg.add_init_script(mock); pg.goto('file:///home/claude/3d-tool/dist/gebaeudemodell.html'); pg.wait_for_function('window.__gm && __gm.st.vw'); pg.wait_for_timeout(400)
    pruef(pg, 'Grundriss')
    for tab in ['raeume', 'pruefung', 'dach', 'datei']:
        pg.click(f'#panel [data-tab="{tab}"]'); pg.wait_for_timeout(200); pruef(pg, 'Reiter ' + tab)
    pg.click('#panel [data-tab="auswahl"]'); pg.wait_for_timeout(100)
    for kind in ['wall', 'open']:
        pg.evaluate(f"""(() => {{ const s = __gm.st, g = s.floors.find(x => x.id === s.fid).g; const o = '{kind}' === 'wall' ? g.waende.find(w => w.ext) : g.oeffnungen[0]; s.sel = {{ kind: '{kind}', id: o.id }}; __gm.refresh(); }})()"""); pg.wait_for_timeout(150); pruef(pg, 'Auswahl ' + kind)
    pg.keyboard.press('Escape'); pg.evaluate("__gm.setView('3d')"); pg.wait_for_timeout(500); pruef(pg, '3D')
    pg.evaluate("__gm.setView('2d')"); pg.wait_for_timeout(200); pg.keyboard.press('?'); pg.wait_for_timeout(200); pruef(pg, 'Tastenhilfe'); pg.keyboard.press('Escape')
    leer = mock.replace('[{data:()=>(' + fx + ')}]', '[]'); p2 = b.new_page(viewport={'width': 1400, 'height': 900}); p2.on('pageerror', lambda e: errs.append(str(e))); p2.route('https://fonts.**', lambda r: r.abort())
    p2.add_init_script(leer); p2.goto('file:///home/claude/3d-tool/dist/gebaeudemodell.html'); p2.wait_for_timeout(1200); pruef(p2, 'ohne Projekte')
    b.close()
print('Fehler:', errs)
for k, l in fund.items(): print(k, l[0][1]['impact'], '|', l[0][1]['msg'][:200], '|', l[0][1]['ziel'], '| in', sorted(set(x[0] for x in l)))
if errs or (fund and '--streng' in sys.argv): sys.exit(1)
