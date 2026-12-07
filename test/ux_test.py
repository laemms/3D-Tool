"""Bedienbarkeit: leerer Start mit Erklärung, Speichern ohne Dauermeldung, gesperrte Felder sichtbar, Prüfung fasst gleichartige
Hinweise zusammen, Ablauf-Schritte führen zum Reiter, Dach-Auswahl ohne abgeschnittenen Text (Beispielhaus, simulierte Datenbank)."""
from playwright.sync_api import sync_playwright
fx = open('/home/claude/3d-tool/fixtures/beispiel.json').read()
F = []
def pruef(ok, text):
    print(('ok ' if ok else 'FEHLER ') + text)
    if not ok: F.append(text)
def seite(pw, leer, daten=None):
    mock = r"""window.__sets=[];window.claude={use:async n=>{ if(n!=='db') return null; return { collection:c=>({get:async()=>({docs:c==='projekte'?[%s]:[]})}), doc:p=>({set:async()=>{window.__sets.push(p)}, get:async()=>({exists:false})}) };}};""" % ('' if leer else '{data:()=>(%s)}' % (daten or fx))
    b = pw.chromium.launch(); pg = b.new_page(viewport={'width': 1440, 'height': 900}); errs = []
    pg.on('pageerror', lambda e: errs.append(str(e))); pg.route('https://fonts.**', lambda r: r.abort())
    pg.route('https://cdnjs.cloudflare.com/ajax/libs/three.js/r128/three.min.js', lambda r: r.fulfill(path='/tmp/nm/node_modules/three/build/three.min.js', content_type='application/javascript'))
    pg.add_init_script(mock); pg.goto('file:///home/claude/3d-tool/dist/gebaeudemodell.html'); pg.wait_for_timeout(2200); return b, pg, errs
with sync_playwright() as pw:
    # leerer Start
    b, pg, errs = seite(pw, True)
    pruef(pg.is_visible('#leerkarte') and 'Bestandsaufnahme' in pg.inner_text('#leerkarte'), 'ohne Projekt: Karte erklärt, woher Projekte kommen')
    pruef(float(pg.evaluate("getComputedStyle(document.getElementById('ifc')).opacity")) < 0.5, 'ohne Projekt: IFC-Knopf gedimmt')
    pruef(not errs, 'ohne Projekt: keine Skriptfehler ' + str(errs)); b.close()
    # mit Projekt
    b, pg, errs = seite(pw, False)
    pruef(not pg.is_visible('#leerkarte'), 'mit Projekt: keine Leer-Karte')
    pruef(pg.locator('#props dl.hilfe').count() == 1 and 'Räume mit' in pg.inner_text('#props'), 'ohne Auswahl: Übersicht des Geschosses und Bedienung als Liste')
    m0 = pg.inner_text('#saveinfo'); pg.wait_for_timeout(2000)
    pruef(pg.evaluate('window.__sets.length') >= 1, 'erstes Speichern nach dem Übernehmen')
    pruef(pg.inner_text('#saveinfo') == m0 and 'übernommen' in m0, 'Lademeldung bleibt, automatisches Speichern überschreibt sie nicht: ' + m0)
    pruef('Gespeichert' in pg.inner_text('#sync'), 'Speicherstand oben in der Kopfzeile')
    pg.click('#panel [data-tab="datei"]'); pg.click('#save'); pg.wait_for_timeout(300)
    t = pg.inner_text('#saveinfo'); pruef(t.startswith('Gespeichert, ') and 'modell/' not in t, 'Knopf „Jetzt speichern“ meldet kurz und ohne Technik: ' + t)
    # gesperrte Felder (Raum aus der Bestandsaufnahme)
    pg.click('#panel [data-tab="auswahl"]'); box = pg.locator('#plan').bounding_box(); pg.mouse.click(box['x'] + box['width'] * 0.45, box['y'] + box['height'] * 0.5); pg.wait_for_timeout(300)
    if pg.is_visible('#p-n'):
        dis = pg.evaluate("document.getElementById('p-n').disabled"); bg = pg.evaluate("getComputedStyle(document.getElementById('p-n')).backgroundColor"); bg2 = pg.evaluate("getComputedStyle(document.getElementById('p-we') || document.body).backgroundColor")
        pruef(dis and bg != 'rgb(255, 255, 255)', 'Raumname aus der Bestandsaufnahme gesperrt und sichtbar grau (%s)' % bg)
    else: pruef(False, 'Raum wählen für gesperrte Felder')
    pg.keyboard.press('Escape')
    # Prüfung: gleichartige Hinweise als eine Zeile
    pg.click('#tab-pruef'); pg.wait_for_timeout(300)
    g = pg.locator('#pruef button.gruppe'); n = g.count(); pruef(n >= 1, 'Prüfung fasst gleichartige Hinweise zusammen (%d Gruppen)' % n)
    if n:
        t0 = g.first.inner_text(); g.first.click(); pg.wait_for_timeout(200); k = pg.locator('#pruef button.teil').count()
        pruef(k >= 2 and 'zuklappen' in pg.locator('#pruef button.gruppe').first.inner_text(), 'Gruppe klappt auf (%d Stellen): %s' % (k, t0.replace('\n', ' ')[:90]))
        pg.locator('#pruef button.teil').first.click(); pg.wait_for_timeout(200); pruef(pg.evaluate("!!__gm.st.sel"), 'Stelle anklicken wählt das Bauteil')
        pg.click('#tab-pruef'); pg.locator('#pruef button.gruppe').first.click(); pg.wait_for_timeout(200); pruef(pg.locator('#pruef button.teil').count() == 0, 'Gruppe klappt zu')
    # Ablauf führt zum Reiter
    for titel, tab in [('Dach eingestellt', 'dach'), ('In Raumtool 3D importieren', 'datei'), ('Bestandsaufnahme übernommen', None)]:
        pg.click('#tab-pruef'); pg.wait_for_timeout(150); li = pg.locator('#ablauf li', has_text=titel)
        if tab: li.click(); pg.wait_for_timeout(150); pruef(pg.evaluate("__gm.st.tab") == tab, 'Ablauf „%s“ führt zum Reiter %s' % (titel, tab))
    # Dach-Auswahl: gewählter Text passt in das Feld
    pg.click('#panel [data-tab="dach"]'); pg.wait_for_timeout(200)
    for sid in ['d-bezug', 'd-teile', 'd-form', 'd-first']:
        if pg.evaluate("document.getElementById('%s').disabled" % sid): continue
        for v in pg.evaluate("[...document.getElementById('%s').options].map(o => o.value)" % sid):
            pg.select_option('#' + sid, v); pg.wait_for_timeout(50)
            w = pg.evaluate("""(() => { const s = document.getElementById('%s'), c = document.createElement('canvas').getContext('2d'), cs = getComputedStyle(s); c.font = cs.fontSize + ' ' + cs.fontFamily; return [c.measureText(s.options[s.selectedIndex].text).width, s.clientWidth - 44]; })()""" % sid)
            if w[0] > w[1]: pruef(False, 'Dach-Auswahl %s: Text „%s“ abgeschnitten (%d > %d px)' % (sid, v, w[0], w[1]))
    pg.keyboard.press('Control+z'); pg.wait_for_timeout(100)
    pruef(not errs, 'keine Skriptfehler ' + str(errs)); b.close()
    # Hinweis „Noch keine Wohneinheiten zugeordnet“ (Haus mit 2 WE laut Bestandsaufnahme): Klick führt zum Reiter Räume mit „Wohneinheiten erkennen“
    import json as _json
    p2 = _json.loads(fx); p2.setdefault('objekt', {})['we'] = 2
    b, pg, errs = seite(pw, False, _json.dumps(p2)); pg.click('#tab-pruef'); pg.wait_for_timeout(300)
    h = pg.locator('#pruef button.pr', has_text='Wohneinheiten'); pruef(h.count() == 1, 'Prüfung meldet fehlende Wohneinheiten')
    if h.count(): h.first.click(); pg.wait_for_timeout(200); pruef(pg.evaluate('__gm.st.tab') == 'raeume' and pg.is_visible('#we-auto'), 'Hinweis Wohneinheiten führt zum Reiter Räume (Knopf „Wohneinheiten erkennen“ sichtbar)')
    pruef(not errs, 'keine Skriptfehler (2 WE) ' + str(errs)); b.close()
print('Fehler:', F)
assert not F, F
