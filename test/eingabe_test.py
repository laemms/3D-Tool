"""Eingabefelder mit unsinnigen Werten (leer, Text, negativ, null, riesig, Komma/Punkt, Tausenderpunkt): kein Skriptfehler, kein NaN
oder Infinity im Modell, Werte bleiben in vernünftigen Grenzen. Wand, Öffnung, Raum, Dach, Werkzeugleisten (Beispielhaus)."""
import json
from playwright.sync_api import sync_playwright
fx = open('/home/claude/3d-tool/fixtures/beispiel.json').read()
mock = r"""window.claude={use:async n=>{ if(n!=='db') return null; return { collection:c=>({get:async()=>({docs:c==='projekte'?[{data:()=>(%s)}]:[]})}), doc:p=>({set:async()=>{}, get:async()=>({exists:false})}) };}};""" % fx
WERTE = ['', 'abc', '-5', '0', '99999', '1.000,5', '2,5', '2.5', ' 3 ', '1e9', '-0', 'NaN', '∞', '12cm']
F = []
with sync_playwright() as pw:
    b = pw.chromium.launch(); pg = b.new_page(viewport={'width': 1440, 'height': 900}); errs = []
    pg.on('pageerror', lambda e: errs.append(str(e))); pg.route('https://fonts.**', lambda r: r.abort())
    pg.route('https://cdnjs.cloudflare.com/ajax/libs/three.js/r128/three.min.js', lambda r: r.fulfill(path='/tmp/nm/node_modules/three/build/three.min.js', content_type='application/javascript'))
    pg.add_init_script(mock); pg.goto('file:///home/claude/3d-tool/dist/gebaeudemodell.html'); pg.wait_for_function('window.__gm && __gm.st.vw'); pg.wait_for_timeout(500)
    def modell_ok(wo):
        r = pg.evaluate("""(() => { const bad = []; const chk = (v, p) => { if (typeof v === 'number' && !isFinite(v)) bad.push(p); else if (v && typeof v === 'object') for (const k in v) chk(v[k], p + '.' + k); };
          __gm.st.floors.forEach(f => chk({ g: f.g, meta: f.meta }, f.name)); chk(__gm.st.dach, 'dach');
          const lim = []; __gm.st.floors.forEach(f => { f.g.knoten.forEach(n => { if (Math.abs(n.x) > 1e6 || Math.abs(n.y) > 1e6) lim.push(f.name + ' Knoten ' + n.id + ' bei ' + Math.round(n.x) + '/' + Math.round(n.y)); }); f.g.waende.forEach(w => { if (!(w.t >= 0 && w.t <= 2000)) lim.push(f.name + ' Wand ' + w.id + ' t=' + w.t); });
            f.g.oeffnungen.filter(o => !o.geloescht).forEach(o => { if (!(o.breite > 0 && o.breite < 20000 && o.hoehe > 0 && o.hoehe < 10000 && o.brh >= 0 && o.brh < 10000)) lim.push(f.name + ' Öffnung ' + o.id + ' ' + [o.breite, o.hoehe, o.brh]); });
            (f.meta || []).forEach(m => { if (m.temp != null && !(m.temp > -30 && m.temp < 60)) lim.push(f.name + ' Raum ' + m.name + ' temp=' + m.temp); }); });
          const d = __gm.st.dach || {}; if (d.neigung != null && !(d.neigung >= 0 && d.neigung <= 75)) lim.push('Dachneigung ' + d.neigung); if (d.kniestock != null && !(d.kniestock >= 0 && d.kniestock < 5000)) lim.push('Kniestock ' + d.kniestock);
          for (const k of ['ueberTraufe', 'ueberOrtgang', 'dicke']) if (d[k] != null && !(d[k] >= 0 && d[k] <= 3000)) lim.push(k + ' ' + d[k]);
          return bad.concat(lim); })()""")
        if r: F.append(wo + ': ' + ', '.join(r[:4])); print('FEHLER', wo, r[:4])
    def feld(sel, wo):
        for v in WERTE:
            if not pg.is_visible(sel) or pg.is_disabled(sel): return
            pg.fill(sel, v)  # abwechselnd Enter, Tab und Fokus weg (Klick daneben): „change“ beim Verlassen des Felds
            k = WERTE.index(v) % 3
            if k == 0: pg.press(sel, 'Enter')
            elif k == 1: pg.press(sel, 'Tab')
            else: pg.locator(sel).first.evaluate('el => el.blur()')
            pg.wait_for_timeout(60)
            modell_ok(wo + ' ' + sel + ' = ' + repr(v))
            pg.keyboard.press('Control+z'); pg.wait_for_timeout(30)
    G = lambda js: pg.evaluate(f"(() => {{ const s = __gm.st, f = s.floors.find(x => x.id === s.fid), g = f.g, N = new Map(g.knoten.map(n => [n.id, n])); {js} }})()")
    box = pg.locator('#plan').bounding_box()
    def scr(x, y): v = pg.evaluate('[__gm.st.vw.k, __gm.st.vw.ox, __gm.st.vw.oy]'); return box['x'] + x * v[0] + v[1], box['y'] + y * v[0] + v[2]
    def waehle(kind, js):
        p = G(js); pg.keyboard.press('Escape'); pg.mouse.click(*scr(*p)); pg.wait_for_timeout(120); return pg.evaluate("__gm.st.sel && __gm.st.sel.kind") == kind
    # Wand
    if waehle('wall', "const w = g.waende.find(w => w.ext && !g.oeffnungen.some(o => o.wand === w.id)) || g.waende[0], a = N.get(w.a), b = N.get(w.b); return [(a.x + b.x) / 2, (a.y + b.y) / 2];"):
        for s in ['#p-L', '#p-t', '#p-mv']: feld(s, 'Wand')
    else: F.append('Wand nicht wählbar')
    # Öffnung
    if waehle('open', "const o = g.oeffnungen.find(o => !o.geloescht), w = g.waende.find(x => x.id === o.wand), a = N.get(w.a), b = N.get(w.b), L = Math.hypot(b.x - a.x, b.y - a.y), t = (o.abstand + o.breite / 2) / L; return [a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t];"):
        for s in ['#p-b', '#p-h', '#p-brh', '#p-ab']: feld(s, 'Öffnung')
    else: F.append('Öffnung nicht wählbar')
    # Raum (eigener Raum: Wohneinheit, Temperatur gesperrt bei Bestandsaufnahme)
    if waehle('room', "const r = GM.roomsWithMeta(g, f.meta)[0]; return r.mitte;"):
        for s in ['#p-temp', '#p-we']: feld(s, 'Raum')
    # Dach
    pg.keyboard.press('Escape'); pg.click('#panel [data-tab="dach"]'); pg.wait_for_timeout(150)
    for s in ['#d-neig', '#d-knie', '#d-ut', '#d-uo', '#d-dicke']: feld(s, 'Dach')
    # Dachfenster: Maße und Lage
    if not pg.is_disabled('#df-add'):
        pg.click('#df-add'); pg.wait_for_timeout(150)
        for s in ['#dfl [data-k="breite"]', '#dfl [data-k="hoehe"]', '#dfl [data-k="unterkante"]', '#dfl [data-k="mitte"]']: feld(s, 'Dachfenster')
        r = pg.evaluate("(__gm.st.dach.fenster || []).map(w => [w.breite, w.hoehe, w.unterkante, w.mitte])"); print('Dachfenster nach Eingaben:', r)
        if any(x is not None and not (isinstance(x, (int, float)) and abs(x) < 1e7) for w in r for x in w): F.append('Dachfenster-Werte unsinnig: ' + str(r))
    # Werkzeugleisten
    pg.click('#panel [data-tab="auswahl"]'); pg.click('#t-wall'); pg.wait_for_timeout(100)
    for v in WERTE:
        pg.fill('#w-t', v); pg.dispatch_event('#w-t', 'change'); pg.wait_for_timeout(30)
    p0 = G("const xs = g.knoten.map(n => n.x), ys = g.knoten.map(n => n.y); return [Math.max(...xs) + 3000, Math.min(...ys)];")
    pg.mouse.click(*scr(*p0)); pg.wait_for_timeout(80)
    for v in ['abc', '-3', '0', '1e9', '2,5']:
        pg.keyboard.type(v); pg.keyboard.press('ArrowRight'); pg.wait_for_timeout(60); modell_ok('Wandwerkzeug Länge ' + repr(v))
    pg.keyboard.press('Escape'); pg.keyboard.press('Escape'); pg.click('#t-open'); pg.wait_for_timeout(80)
    for s in ['#o-b', '#o-h', '#o-brh']:
        pg.fill(s, 'abc'); pg.dispatch_event(s, 'change')
    w = G("const w = g.waende.find(w => w.ext), a = N.get(w.a), b = N.get(w.b); return [(a.x * 0.3 + b.x * 0.7), (a.y * 0.3 + b.y * 0.7)];"); pg.mouse.click(*scr(*w)); pg.wait_for_timeout(100); modell_ok('Öffnungswerkzeug mit Text in den Maßen')
    print('Skriptfehler:', errs)
    if errs: F.append('Skriptfehler: ' + '; '.join(errs[:3]))
print('Fehler:', F)
assert not F, F
