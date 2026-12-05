"""Zusammenspiel mit dem echten Bestandsaufnahme-Tool (index.html von Chris' PC, liegt NICHT im Repository):
   beide Dateien im selben Ordner, lokaler Modus (gemeinsamer Browser-Speicher ba.v1). Projekte im Format der Bestandsaufnahme
   (Beispielhaus und Zufallsprojekte) einspielen → das Tool lädt und zeigt sie ohne Fehler → Gebäudemodell liest sie, baut die
   Wände, speichert unter ba.v1.modell → die Daten der Bestandsaufnahme bleiben unverändert → das Tool läuft danach weiter.
   python3 test/ba_tool_test.py /pfad/zu/index.html   (ohne Pfad: übersprungen)"""
import json, os, shutil, subprocess, sys
from playwright.sync_api import sync_playwright
quelle = sys.argv[1] if len(sys.argv) > 1 else os.environ.get('BA_TOOL', '')
if not quelle or not os.path.exists(quelle): print('übersprungen: Bestandsaufnahme-Tool nicht angegeben'); sys.exit(0)
D = '/tmp/ba_tool_test'; shutil.rmtree(D, ignore_errors=True); os.makedirs(D)
shutil.copy(quelle, D + '/index.html'); shutil.copy('/home/claude/3d-tool/dist/gebaeudemodell.html', D + '/gebaeudemodell.html')
projekte = json.loads(subprocess.check_output(['node', '-e', r"""
const { baZufall } = require('/home/claude/3d-tool/tools/ba_zufall.js'), p0 = JSON.parse(JSON.stringify(require('/home/claude/3d-tool/fixtures/beispiel.json')));
const out = {}; out[p0.id] = p0; for (const s of [1, 2, 4]) { const { p } = baZufall(s); out[p.id] = p; } process.stdout.write(JSON.stringify(out));"""]))
fehler = []
with sync_playwright() as pw:
    b = pw.chromium.launch(); ctx = b.new_context(viewport={'width': 1400, 'height': 900}); pg = ctx.new_page(); errs = []
    pg.on('pageerror', lambda e: errs.append(str(e))); ctx.route('https://fonts.**', lambda r: r.abort())
    ctx.route('https://cdnjs.cloudflare.com/ajax/libs/three.js/r128/three.min.js', lambda r: r.fulfill(path='/tmp/nm/node_modules/three/build/three.min.js', content_type='application/javascript'))
    # 1. Tool starten, Projekte in den Browser-Speicher legen, neu laden
    pg.goto('file://' + D + '/index.html'); pg.wait_for_timeout(1500); e0 = list(errs)
    pg.evaluate('p => localStorage.setItem("ba.v1", JSON.stringify(p))', projekte); pg.reload(); pg.wait_for_timeout(1500)
    # Projekte der Bestandsaufnahme heißen im Tool seit Dez. 2026 „Module“ (je Dienstleistung)
    modul = lambda: (pg.get_by_role('button', name='Module', exact=True).click(), pg.wait_for_timeout(700))
    modul(); karten = pg.locator('text=/\\d+ Geschosse · \\d+ Räume/'); n = karten.count()
    print('Bestandsaufnahme-Tool: Fehler beim Start', e0, '| Projekte unter „Module“:', n, 'von', len(projekte))
    if n != len(projekte): fehler.append('Tool zeigt %d von %d Projekten' % (n, len(projekte)))
    # jedes Projekt im Tool öffnen und durch seine Reiter gehen (Räume, Grundriss, Berechnungen des Tools über die eingespielten Daten)
    for i in range(n):
        modul(); k = pg.locator('text=/\\d+ Geschosse · \\d+ Räume/').nth(i); info = k.inner_text()
        try:
            k.click(timeout=3000); pg.wait_for_timeout(800); schritte = pg.locator('button').filter(has_text=__import__('re').compile(r'^[1-9]\s*[A-ZÄÖÜ]')); m = schritte.count(); e1 = len(errs)
            for j in range(m): schritte.nth(j).click(timeout=3000); pg.wait_for_timeout(400) # Objekt, Gebäude & Klima, U-Werte, Grundriss, Räume, Verbrauch, Prüfen & Export
            print('  Projekt %d (%s): %d Schritte durchgeklickt, Fehler %d' % (i + 1, info.replace(chr(10), ' '), m, len(errs) - e1))
            pg.get_by_role('button', name='‹ Übersicht').click(timeout=3000); pg.wait_for_timeout(500)
        except Exception as ex: fehler.append('Projekt %d im Tool: %s' % (i + 1, str(ex)[:100])); pg.goto('file://' + D + '/index.html'); pg.wait_for_timeout(700)
    ba_vorher = pg.evaluate('localStorage.getItem("ba.v1")')
    if errs: fehler.append('Seitenfehler im Bestandsaufnahme-Tool: ' + ' | '.join(errs[:3]))
    link = pg.locator('a[href="gebaeudemodell.html"]'); print('Link zum Gebäudemodell im Tool:', link.count() > 0, (link.first.inner_text() if link.count() else ''))
    # 2. Gebäudemodell im selben Ordner: liest ba.v1, baut Wände, speichert ba.v1.modell
    errs.clear(); pg.goto('file://' + D + '/gebaeudemodell.html'); pg.wait_for_function('window.__gm && __gm.st && Object.keys(__gm.st.projects || {}).length > 0', timeout=15000); pg.wait_for_timeout(500)
    ids = pg.evaluate('Object.keys(__gm.st.projects)'); print('Gebäudemodell sieht', len(ids), 'Projekte')
    if sorted(ids) != sorted(projekte.keys()): fehler.append('Gebäudemodell sieht andere Projekte: %s' % ids)
    for pid, p in projekte.items():
        pg.select_option('#proj', pid); pg.wait_for_timeout(700)
        st = pg.evaluate("""() => { const s = __gm.st; return { fl: s.floors.length, raeume: s.floors.reduce((a, f) => a + GM.roomsWithMeta(f.g, f.meta).filter(r => r.bestandsaufnahmeId).length, 0), waende: s.floors.reduce((a, f) => a + f.g.waende.length, 0) }; }""")
        soll = sum(len(g['raeume']) for g in p['geschosse'])
        print('  %-44s %d Geschosse, %3d Wände, Räume %d/%d' % (p['name'][:44], st['fl'], st['waende'], st['raeume'], soll))
        if st['raeume'] != soll: fehler.append('%s: %d von %d Räumen im Modell' % (p['name'], st['raeume'], soll))
        pg.click('#panel [data-tab="datei"]'); pg.wait_for_timeout(150)
        if pg.locator('#save').count(): pg.click('#save'); pg.wait_for_timeout(500)
    mod = pg.evaluate('JSON.parse(localStorage.getItem("ba.v1.modell") || "{}")')
    gespeichert = [k for k in mod if k.split('~')[0] in projekte]; print('ba.v1.modell:', len(gespeichert), 'Einträge')
    if len({k.split('~')[0] for k in gespeichert}) != len(projekte): fehler.append('nicht alle Modelle gespeichert: %s' % gespeichert)
    if pg.evaluate('localStorage.getItem("ba.v1")') != ba_vorher: fehler.append('Gebäudemodell hat die Daten der Bestandsaufnahme verändert')
    if errs: fehler.append('Seitenfehler im Gebäudemodell: ' + ' | '.join(errs[:3]))
    # 3. zurück ins Tool: läuft weiter, Daten unverändert
    errs.clear(); pg.goto('file://' + D + '/index.html'); pg.wait_for_timeout(1500)
    if errs: fehler.append('Tool nach dem Gebäudemodell mit Seitenfehler: ' + ' | '.join(errs[:3]))
    if pg.evaluate('localStorage.getItem("ba.v1")') != ba_vorher: fehler.append('Daten der Bestandsaufnahme nach Rückkehr anders')
    pg.screenshot(path='/tmp/ba_tool_test/tool.png'); b.close()
for x in fehler: print('  ✗', x)
print('ok  Zusammenspiel mit dem Bestandsaufnahme-Tool' if not fehler else '%d Befunde' % len(fehler)); sys.exit(1 if fehler else 0)
