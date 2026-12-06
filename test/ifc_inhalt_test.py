"""Inhalt der IFC unabhängig gegengeprüft (IfcOpenShell liest die Datei, Erwartung kommt aus dem Modell):
   Geschosse (Name, Höhe), Wände (Außen/Innen, Angrenzung, Dicke), Fenster/Türen (Klasse, Maße, außen/innen, in welcher Wand),
   Räume (Nutzung, Bezeichnung mit Temperatur, Solltemperatur, Wohneinheit, genau eine Zone, im richtigen Geschoss).
   Häuser: Testhäuser A–E, Beispielhaus, MFH aus der Bestandsaufnahme, Zufallsprojekte (Doppelhaushälfte, Keller an Erdreich, Wohnung).
   python3 test/ifc_inhalt_test.py"""
import json, subprocess, os, sys, ifcopenshell, ifcopenshell.util.element as ue
os.makedirs('/tmp/ifci', exist_ok=True)
subprocess.run(['node', '-e', r"""
global.GM = require('/home/claude/3d-tool/src/core.js'); const I = require('/home/claude/3d-tool/src/ifc.js'), fs = require('fs'), { haeuser } = require('/home/claude/3d-tool/tools/testhaeuser.js'), { baMfh } = require('/home/claude/3d-tool/tools/ba_mfh.js'), { baZufall } = require('/home/claude/3d-tool/tools/ba_zufall.js');
const GR = { aussen: 'Außenluft', erdreich: 'Erdreich', nachbar: 'Nachbargebäude', unbeheizt: 'unbeheizter Bereich' };
function erwartung(d) { const pid = d.id || 'projekt', G = k => I.guid(pid + '|' + k).replace(/'/g, ''), st = [], walls = [], ops = [], sp = [], imDach = [];
  const DA = d.dach ? GM.dach(d, d.dach) : null, weg = I._intern.wandImDach(d, DA); // ganz im Dachaufbau (Prüfung meldet sie): nicht in der IFC
  const nf = v => String(v).replace('.', ',');
  for (const f of d.geschosse) { const g = { knoten: f.knoten, waende: f.waende, oeffnungen: f.oeffnungen }; if (!g.waende.some(w => !GM.isHilf(w))) continue;
    st.push({ guid: G('st|' + f.id), name: f.name, elev: (f.niveau_mm || 0) / 1000 }); const E = I.wallEnds(g), N = new Map(g.knoten.map(n => [n.id, n]));
    for (const w of g.waende) { if (GM.isHilf(w) || E.links.has(w.id)) continue; if (DA && f.id === DA.geschoss && weg.has(w.id)) { imDach.push(G('w|' + f.id + '|' + w.id)); continue; } const L = Math.hypot(N.get(w.b).x - N.get(w.a).x, N.get(w.b).y - N.get(w.a).y);
      walls.push({ guid: G('w|' + f.id + '|' + w.id), ext: !!w.ext, grenzt: w.ext ? GR[w.grenzt || 'aussen'] : null, t: w.t / 1000, L, st: G('st|' + f.id) });
      for (const o of g.oeffnungen.filter(x => x.wand === w.id && !x.geloescht)) { const tuer = ['innentuer', 'aussentuer', 'wohnungstuer'].includes(o.typ);
        ops.push({ guid: G('fi|' + f.id + '|' + o.id), cls: tuer ? 'IfcDoor' : 'IfcWindow', breite: o.breite / 1000, hoehe: o.hoehe / 1000, aussen: o.typ !== 'innentuer' && o.typ !== 'wohnungstuer', wand: G('w|' + f.id + '|' + w.id) }); } }
    for (const r of GM.roomsWithMeta(g, f.raeume || [])) { const zone = r.we ? r.we : r.beheizt === 'nein' ? 'Unbeheizt' : r.temp != null ? 'Beheizt ' + nf(r.temp) + ' °C' : 'Beheizt';
      sp.push({ guid: G('sp|' + f.id + '|' + (r.bestandsaufnahmeId || r.mitte.join(','))), nutzung: r.nutzung || '', lang: r.name + (r.beheizt === 'nein' ? ' (unbeheizt)' : r.temp != null ? ' (' + nf(r.temp) + ' °C)' : ''),
        temp: r.beheizt === 'nein' || r.temp == null ? null : Number(r.temp), we: r.we || null, zone, st: G('st|' + f.id) }); } }
  return { st, walls, ops, sp, imDach }; }
const out = (n, d) => { fs.writeFileSync('/tmp/ifci/' + n + '.ifc', I.exportIFC(d, { zeit: 0 })); fs.writeFileSync('/tmp/ifci/' + n + '.json', JSON.stringify(erwartung(d))); };
for (const k in haeuser) out(k, haeuser[k]());
const ausBA = (n, p) => { const fl = GM.floorsFromBA(p); fl.forEach(f => { f.g = I.einruecken(f.g); }); out(n, GM.modelDoc(p, fl, 4, GM.dachStandard(p))); };
ausBA('Beispielhaus', require('/home/claude/3d-tool/fixtures/beispiel.json')); ausBA('BA_MFH20', baMfh(1, 4));
for (const s of [1, 2, 3, 4, 13, 46, 138, 254, 2140]) { const { p, info } = baZufall(s); ausBA('Zufall_' + s + '_' + info.typ, p); }
"""], check=True)
fehler, n = [], 0
def pset(el, ps, k):
    return (ue.get_psets(el).get(ps) or {}).get(k)
for f in sorted(x for x in os.listdir('/tmp/ifci') if x.endswith('.ifc')):
    name = f[:-4]; m = ifcopenshell.open('/tmp/ifci/' + f); e = json.load(open('/tmp/ifci/' + name + '.json')); F = []
    by = lambda g: m.by_guid(g) if g in guids else None
    guids = {x.GlobalId for x in m.by_type('IfcRoot')}
    # Geschosse
    sts = {x.GlobalId: x for x in m.by_type('IfcBuildingStorey')}
    if len(sts) != len(e['st']): F.append('Geschosse %d statt %d' % (len(sts), len(e['st'])))
    for s in e['st']:
        x = sts.get(s['guid'])
        if not x: F.append('Geschoss %s fehlt' % s['name']); continue
        if x.Name != s['name'] or abs((x.Elevation or 0) - s['elev']) > 0.0005: F.append('Geschoss %s: %s / %.3f statt %.3f' % (s['name'], x.Name, x.Elevation or 0, s['elev']))
    cont = lambda el: (ue.get_container(el) or ue.get_aggregate(el))
    # Wände
    ws = {x.GlobalId: x for x in m.by_type('IfcWall')}
    exp_w = {w['guid']: w for w in e['walls']}
    for g in ws:
        if g not in exp_w and ws[g].Name and not ws[g].Name.startswith('Trennwand'): F.append('Wand %s nicht im Modell (%s)' % (g, ws[g].Name))
    fehlen = [w for w in e['walls'] if w['guid'] not in ws]
    if any(g in ws for g in e.get('imDach', [])): F.append('Wand ganz im Dachaufbau trotzdem in der IFC')
    if any(w['L'] > 60 for w in fehlen): F.append('%d Wände fehlen in der IFC (längste %.0f mm)' % (len(fehlen), max(w['L'] for w in fehlen)))
    for w in e['walls']:
        x = ws.get(w['guid'])
        if not x: continue
        if pset(x, 'Pset_WallCommon', 'IsExternal') is not w['ext']: F.append('Wand %s: IsExternal %s' % (x.Name, pset(x, 'Pset_WallCommon', 'IsExternal')))
        if w['ext'] and pset(x, 'Gebaeudemodell', 'Angrenzung') != w['grenzt']: F.append('Wand %s: Angrenzung %s statt %s' % (x.Name, pset(x, 'Gebaeudemodell', 'Angrenzung'), w['grenzt']))
        if not w['ext'] and pset(x, 'Gebaeudemodell', 'Angrenzung') is not None: F.append('Innenwand %s mit Angrenzung' % x.Name)
        mat = ue.get_material(x); dicke = sum(l.LayerThickness for l in mat.ForLayerSet.MaterialLayers) if mat and mat.is_a('IfcMaterialLayerSetUsage') else None
        if dicke is None or abs(dicke - w['t']) > 0.0006: F.append('Wand %s: Schichtdicke %s statt %.3f' % (x.Name, dicke, w['t']))
        if cont(x) is None or cont(x).GlobalId != w['st']: F.append('Wand %s im falschen Geschoss' % x.Name)
    # Fenster und Türen
    fills = {r.RelatedBuildingElement.GlobalId: r.RelatingOpeningElement for r in m.by_type('IfcRelFillsElement')}
    voids = {r.RelatedOpeningElement.GlobalId: r.RelatingBuildingElement for r in m.by_type('IfcRelVoidsElement')}
    for o in e['ops']:
        if o['wand'] not in ws: continue
        x = by(o['guid'])
        if not x: F.append('Öffnung %s fehlt' % o['guid']); continue
        if not x.is_a(o['cls']): F.append('%s ist %s statt %s' % (x.Name, x.is_a(), o['cls']))
        if abs(x.OverallWidth - o['breite']) > 0.021 or abs(x.OverallHeight - o['hoehe']) > 0.0006: F.append('%s: %.3f × %.3f statt %.3f × %.3f' % (x.Name, x.OverallWidth, x.OverallHeight, o['breite'], o['hoehe']))
        ps = 'Pset_DoorCommon' if x.is_a('IfcDoor') else 'Pset_WindowCommon'
        if pset(x, ps, 'IsExternal') is not o['aussen']: F.append('%s: IsExternal %s' % (x.Name, pset(x, ps, 'IsExternal')))
        op = fills.get(x.GlobalId)
        if not op or op.GlobalId not in voids or voids[op.GlobalId].GlobalId != o['wand']: F.append('%s sitzt nicht in seiner Wand' % x.Name)
    nfill = len(m.by_type('IfcDoor')) + len(m.by_type('IfcWindow'))
    # Räume
    zonen = {}
    for z in m.by_type('IfcZone'):
        for r in z.IsGroupedBy:
            for s in r.RelatedObjects: zonen.setdefault(s.GlobalId, []).append(z.Name)
    sps = {x.GlobalId: x for x in m.by_type('IfcSpace')}
    if len(sps) != len(e['sp']): F.append('Räume %d statt %d' % (len(sps), len(e['sp'])))
    for s in e['sp']:
        x = sps.get(s['guid'])
        if not x: F.append('Raum %s fehlt' % s['lang']); continue
        if (x.Description or '') != s['nutzung'] or x.LongName != s['lang']: F.append('Raum %s: %s / %s' % (s['lang'], x.LongName, x.Description))
        t = pset(x, 'Pset_SpaceThermalDesign', 'HeatingDryBulb')
        if (t is None) != (s['temp'] is None) or (t is not None and abs(t - s['temp']) > 0.01): F.append('Raum %s: Solltemperatur %s statt %s' % (s['lang'], t, s['temp']))
        if pset(x, 'Gebaeudemodell', 'Wohneinheit') != s['we']: F.append('Raum %s: Wohneinheit %s statt %s' % (s['lang'], pset(x, 'Gebaeudemodell', 'Wohneinheit'), s['we']))
        if zonen.get(x.GlobalId) != [s['zone']]: F.append('Raum %s: Zonen %s statt [%s] (Raumtool übernimmt nur eine)' % (s['lang'], zonen.get(x.GlobalId), s['zone']))
        if cont(x) is None or cont(x).GlobalId != s['st']: F.append('Raum %s im falschen Geschoss' % s['lang'])
    n += 1
    print('%-34s %2d Geschosse, %3d Wände, %3d Fenster/Türen, %3d Räume, %2d Zonen%s' % (name, len(sts), len(ws), nfill, len(sps), len(m.by_type('IfcZone')), '' if not F else '  ✗ ' + str(len(F))))
    fehler += [name + ': ' + x for x in F[:12]]
for x in fehler: print('  ✗', x)
print('ok  IFC-Inhalt: %d Dateien gegen das Modell geprüft' % n if not fehler else '%d Abweichungen' % len(fehler))
sys.exit(1 if fehler else 0)
