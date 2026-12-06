"""Explosionszeichnung in der 3D-Ansicht: Knopf und Taste E ziehen alle Bauteile auseinander und setzen sie wieder zusammen.
   Prüft: Knopf nur in 3D/Haus, jedes Bauteil der Szene hat einen Versatz, Geschosse gestaffelt, Außenwände nach außen, Fenster vor
   ihrer Wand, Decke über den Wänden, Dach über der obersten Decke; nach dem Zusammensetzen steht jedes Teil wieder genau an seinem
   Platz; Neuaufbau (Änderung, Geschosswechsel) behält den Zustand; reduzierte Bewegung ohne Animation; keine Seitenfehler.
   python3 test/explosion_test.py [Testhaus_A_Mehrgeschoss]   (Bilder: /tmp/explosion_*.png)"""
import json, subprocess, sys
from playwright.sync_api import sync_playwright
name = sys.argv[1] if len(sys.argv) > 1 else 'Testhaus_A_Mehrgeschoss'
fx = json.loads(subprocess.check_output(['node', '/home/claude/3d-tool/tools/perf_fixture.js', name]))
mock = r"""const FX=%s; window.claude={use:async n=>{ if(n!=='db') return null; return { collection:c=>({get:async()=>({docs:c==='projekte'?[{data:()=>FX.projekt}]:c==='modell'&&FX.modell?[{data:()=>FX.modell}]:[]})}), doc:p=>({set:async()=>{}, get:async()=>({exists:false})}) };}};""" % json.dumps(fx)
LAGE = """(() => { const t = __gm.st.t3; return t.teile.map(({ o }) => { o.updateMatrixWorld(true); const e = o.matrixWorld.elements; return [e[12], e[13], e[14]]; }); })()"""
def lauf(reduziert):
    with sync_playwright() as pw:
        b = pw.chromium.launch(args=['--use-gl=swiftshader', '--enable-unsafe-swiftshader']); errs = []
        pg = b.new_page(viewport={'width': 1440, 'height': 900}, reduced_motion='reduce' if reduziert else 'no-preference'); pg.on('pageerror', lambda e: errs.append(str(e)))
        pg.route('https://cdnjs.cloudflare.com/ajax/libs/three.js/r128/three.min.js', lambda r: r.fulfill(path='/tmp/nm/node_modules/three/build/three.min.js', content_type='application/javascript'))
        pg.route('https://fonts.**', lambda r: r.abort()); pg.add_init_script(mock); pg.goto('file:///home/claude/3d-tool/dist/gebaeudemodell.html')
        pg.wait_for_function('window.__gm && __gm.st.vw', timeout=20000); pg.wait_for_timeout(300)
        assert pg.locator('#explobox').is_hidden(), 'Knopf im Grundriss sichtbar'
        pg.evaluate("__gm.setView('haus')"); pg.wait_for_function('__gm.st.t3 && __gm.st.t3.teile && __gm.st.t3.teile.length > 0', timeout=20000); pg.wait_for_timeout(400)
        assert pg.locator('#explobox').is_visible(), 'Knopf in der Hausansicht fehlt'
        info = pg.evaluate("""(() => { const t = __gm.st.t3, reg = new Set(t.teile.map(x => x.o)); let alle = 0, ohne = 0; t.grp.traverse(o => { if (o.isMesh) { alle++; if (!reg.has(o)) ohne++; } }); return { alle, ohne, n: t.teile.length }; })()""")
        print(('reduziert: ' if reduziert else '') + 'Bauteile', info)
        assert info['ohne'] == 0 and info['alle'] == info['n'], 'Bauteile ohne Versatz: %s' % info
        vorher = pg.evaluate(LAGE); pg.screenshot(path='/tmp/explosion_zu.png')
        pg.click('#explode'); pg.wait_for_timeout(60 if reduziert else 1000)
        assert pg.evaluate('__gm.st.exploK') == 1, pg.evaluate('__gm.st.exploK')
        assert pg.get_attribute('#explode', 'aria-pressed') == 'true' and 'Zusammensetzen' in pg.inner_text('#explode')
        nachher = pg.evaluate(LAGE); pg.screenshot(path='/tmp/explosion_auf.png')
        # Lage der Teile: Geschosse gestaffelt, Fenster vor ihrer Wand, Decken über den Wänden, Dach über allem
        k = pg.evaluate("""(() => { const t = __gm.st.t3, r = {}; t.teile.forEach(({ o, v }) => { const m = o.material, oben = o.parent === t.grp, art = oben ? (m.opacity < 0.5 ? 'dachfenster' : m.side === 2 ? 'dach' : 'giebel') : m.opacity < 0.5 ? 'fenster' : m.opacity < 1 ? 'decke' : m.side === 2 ? 'boden' : 'wand';
          (r[art] = r[art] || []).push(v); }); const out = {}; for (const a in r) { const h = r[a].map(v => v[1]), w = r[a].map(v => Math.hypot(v[0], v[2])); out[a] = { n: r[a].length, hoch: [Math.min(...h), Math.max(...h)], seit: Math.max(...w) }; } return out; })()""")
        print('  Versätze je Bauteilart:', json.dumps(k))
        assert k['wand']['hoch'][0] > k['boden']['hoch'][0], 'Wände nicht über der Bodenfläche'
        if 'decke' in k: assert k['decke']['hoch'][0] > k['wand']['hoch'][0], 'Decke nicht über den Wänden'
        for a in ('dach', 'giebel', 'dachfenster'):
            if a in k: assert k[a]['hoch'][0] > max(k['wand']['hoch'][1], k.get('decke', k['wand'])['hoch'][1]), a + ' nicht über der obersten Decke'
        if 'fenster' in k: assert k['fenster']['seit'] > k['wand']['seit'] * 0.99, 'Fenster nicht vor ihrer Wand'
        vs = pg.evaluate('__gm.st.t3.teile.map(x => x.v)')  # jedes Teil steht genau um seinen Versatz verschoben (Geschossgruppen verschieben nur)
        abw = max(max(abs(c[i] - a[i] - v[i]) for i in range(3)) for a, c, v in zip(vorher, nachher, vs)); ruhig = sum(1 for v in vs if max(map(abs, v)) < 1)
        print('  bewegt: %d von %d (in Ruhe: Bodenfläche des untersten Geschosses %d), Abweichung vom Versatz %.4f mm' % (len(vs) - ruhig, len(vs), ruhig, abw))
        assert abw < 0.01, 'Teile nicht um ihren Versatz verschoben'
        # Neuaufbau im explodierten Zustand (z. B. nach einer Änderung) bleibt explodiert
        pg.evaluate('__gm.draw3d()'); pg.wait_for_timeout(300); assert pg.evaluate('__gm.st.exploK') == 1
        nach2 = pg.evaluate(LAGE); assert max(max(abs(a[i] - c[i]) for i in range(3)) for a, c in zip(nachher, nach2)) < 0.5, 'Neuaufbau ändert die Explosion'
        # Taste E setzt zusammen; danach steht jedes Teil wieder an seinem Platz
        pg.locator('#c3d').click(position={'x': 300, 'y': 300}); pg.keyboard.press('e'); pg.wait_for_timeout(60 if reduziert else 1000)
        assert pg.evaluate('__gm.st.exploK') == 0 and pg.get_attribute('#explode', 'aria-pressed') == 'false'
        zurueck = pg.evaluate(LAGE); d = max(max(abs(a[i] - c[i]) for i in range(3)) for a, c in zip(vorher, zurueck)); print('  nach dem Zusammensetzen größte Abweichung %.6f mm' % d)
        assert d < 1e-6, 'Teile nicht wieder an ihrem Platz'
        # schnelles Umschalten während der Animation endet sauber
        pg.click('#explode'); pg.wait_for_timeout(200); pg.click('#explode'); pg.wait_for_timeout(1100); assert pg.evaluate('__gm.st.exploK') == 0
        zurueck2 = pg.evaluate(LAGE); assert max(max(abs(a[i] - c[i]) for i in range(3)) for a, c in zip(vorher, zurueck2)) < 1e-6
        # 3D eines Geschosses: ebenfalls, Grundriss: Knopf weg
        pg.evaluate("__gm.setView('3d')"); pg.wait_for_timeout(400); pg.click('#explode'); pg.wait_for_timeout(60 if reduziert else 1000); pg.screenshot(path='/tmp/explosion_geschoss.png')
        assert pg.evaluate('__gm.st.exploK') == 1; pg.click('#explode'); pg.wait_for_timeout(60 if reduziert else 1000)
        pg.evaluate("__gm.setView('2d')"); pg.wait_for_timeout(200); assert pg.locator('#explobox').is_hidden()
        print('  Fehler:', errs); assert not errs; b.close()
lauf(False); lauf(True)
print('ok  Explosionszeichnung: auseinander, zusammen, Taste E, Neuaufbau, reduzierte Bewegung')
