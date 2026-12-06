"""IFC von Zufallsprojekten (tools/ba_zufall.js: L-Haus, Schrägecke, L-Räume, Doppelhaushälfte, Wohnung, Staffelgeschoss) mit allen
   Dachformen × Bezug × Kniestock, unabhängig mit IfcOpenShell geprüft:
   1. IFC2x3-Schema und WHERE-Regeln, 2. jedes Bauteil und jeder Raum ergibt einen Körper mit Ausdehnung,
   3. Raumvolumen = Flächenliste (≤ 1 %; Räume ganz in der Dachschräge meldet die Prüfung), 4. Räume eines Geschosses überlappen sich nicht, 5. Raumunterkante auf OKFF,
   6. Fenster und Türen im Körper ihrer Wand (außer in der Dachschräge, die die Prüfung meldet).
   Mit [schritte] > 0 vorher zufällige Bearbeitungen wie auf der Seite (tools/zufall_bearbeiten.js).
   python3 test/ifc_zufall_test.py [anzahl] [startwert] [schritte]"""
import json, subprocess, sys, os, glob, ifcopenshell, ifcopenshell.validate, ifcopenshell.geom, ifcopenshell.util.shape as us, ifcopenshell.util.element as ue
from shapely.geometry import Polygon
from shapely.ops import unary_union
ANZ = int(sys.argv[1]) if len(sys.argv) > 1 else 24; START = int(sys.argv[2]) if len(sys.argv) > 2 else 1; SCHRITTE = int(sys.argv[3]) if len(sys.argv) > 3 else 0
D = '/tmp/ifcz'; os.makedirs(D, exist_ok=True); [os.remove(p) for p in glob.glob(D + '/*')]
subprocess.run(['node', '-e', r"""
global.GM = require('/home/claude/3d-tool/src/core.js'); const I = require('/home/claude/3d-tool/src/ifc.js'), fs = require('fs'), { baZufall } = require('/home/claude/3d-tool/tools/ba_zufall.js');
const [anz, start, schritte] = JSON.parse(process.argv[1]), formen = ['sattel', 'walm', 'pult', 'zelt', 'flach', 'kein'];
for (let s = start; s < start + anz; s++) { const { p, info } = baZufall(s); const fl = GM.floorsFromBA(p); fl.forEach(f => { f.g = I.einruecken(f.g); });
  if (schritte) { let sd = s * 13 + 5; const rnd = () => { sd = (sd * 1103515245 + 12345) % 2147483648; return sd / 2147483648; }, B = require('/home/claude/3d-tool/tools/zufall_bearbeiten.js').bearbeiter(rnd), voll = fl.filter(f => f.g.waende.length);
    for (let i = 0; i < schritte && voll.length; i++) B.schritt(voll[Math.floor(rnd() * voll.length)]); }
  const form = formen[s % formen.length], bezug = form === 'flach' || form === 'kein' ? 'decke' : (s % 4 < 2 ? 'decke' : 'boden'), dach = form === 'kein' ? null : { ...GM.dachStandard(p), form, bezug, neigung: form === 'flach' ? 3 : [25, 35, 45][s % 3], kniestock: bezug === 'boden' ? [0, 600, 1000][s % 3] : 0, gesetzt: true };
  const doc = GM.modelDoc(p, fl, 4, dach), n = 'z' + s + '_' + info.typ + '_' + form + (dach ? '_' + bezug : '') + (schritte ? '_b' + schritte : '');
  fs.writeFileSync('/tmp/ifcz/' + n + '.ifc', I.exportIFC(doc, { zeit: 0 })); fs.writeFileSync('/tmp/ifcz/' + n + '.json', JSON.stringify(I.flaechenListe(doc, {})));
  const pr = I.pruefen(doc); fs.writeFileSync('/tmp/ifcz/' + n + '.pruef', JSON.stringify({ texte: pr.map(x => x.text), schraege: pr.filter(x => /Dachschräge|lichte Höhe/.test(x.text) && x.sel && x.sel.kind === 'open').map(x => I.guid(doc.id + '|fi|' + x.geschoss + '|' + x.sel.id).replace(/'/g, '')), nieder: pr.filter(x => /unter dem Dach keine Raumhöhe/.test(x.text)).map(x => x.text.split('“')[0].slice(1)) })); }
""", json.dumps([ANZ, START, SCHRITTE])], check=True)
gs = ifcopenshell.geom.settings(); gs.set('use-world-coords', True)
def shape(el):
    try: return ifcopenshell.geom.create_shape(gs, el).geometry
    except Exception: return None
def bbox(g): v = g.verts; return [min(v[0::3]), min(v[1::3]), min(v[2::3]), max(v[0::3]), max(v[1::3]), max(v[2::3])]
def grund(g):
    v, f = g.verts, g.faces; tris = []
    for i in range(0, len(f), 3):
        t = Polygon([(v[3 * f[i + j]], v[3 * f[i + j] + 1]) for j in range(3)])
        if t.area > 1e-8: tris.append(t)
    return unary_union(tris)
fehler = []; zeilen = []
for p in sorted(glob.glob(D + '/*.ifc')):
    name = os.path.basename(p)[:-4]; f = ifcopenshell.open(p); liste = json.load(open(p[:-4] + '.json')); pruef = json.load(open(p[:-4] + '.pruef'))
    gemeldet = set(pruef['schraege']); F = []  # Öffnungen in der Dachschräge oder über der lichten Höhe meldet die Prüfung
    log = ifcopenshell.validate.json_logger(); ifcopenshell.validate.validate(f, log, express_rules=True)
    F += ['Schema: %s %s' % (x.get('attribute'), str(x.get('instance'))[:90]) for x in log.statements[:3]]
    for el in f.by_type('IfcWall') + f.by_type('IfcSlab') + f.by_type('IfcWindow') + f.by_type('IfcDoor') + f.by_type('IfcRoof') + f.by_type('IfcBuildingElementProxy'):
        if el.is_a('IfcRoof') and not el.Representation: continue  # IfcRoof fasst die Dachplatten zusammen
        g = shape(el)
        if g is None or not g.verts: F.append('%s „%s“ ohne Geometrie' % (el.is_a(), el.Name)); continue
        b = bbox(g)
        if min(b[3] - b[0], b[4] - b[1], b[5] - b[2]) < 0.005: F.append('%s „%s“ ohne Ausdehnung' % (el.is_a(), el.Name))
    raeume, maxdv = {}, 0
    for sp in f.by_type('IfcSpace'):
        g = shape(sp)
        if g is None: F.append('Raum %s ohne Geometrie' % sp.LongName); continue
        st = ue.get_container(sp) or ue.get_aggregate(sp); raeume.setdefault(st.Name, []).append((sp.LongName, us.get_volume(g), grund(g)))
        if abs(bbox(g)[2] - st.Elevation) > 0.02: F.append('%s %s: Unterkante %.3f statt OKFF %.3f' % (st.Name, sp.LongName, bbox(g)[2], st.Elevation))
    for st, rs in raeume.items():
        frei = [r for r in liste if r['geschoss'] == st]
        for (ln, V, poly) in rs:
            kand = [r for r in frei if ln.startswith(r['raum'])] or frei
            if not kand: F.append('%s %s: nicht in der Flächenliste' % (st, ln)); continue
            r = min(kand, key=lambda r: abs(r['volumen_m3'] - V)); frei.remove(r)
            if r['raum'] in pruef.get('nieder', []) and r['volumen_m3'] < 0.05: continue  # ganz in der Dachschräge: im IFC ungekürzt, die Prüfung meldet ihn
            dv = abs(V - r['volumen_m3']) / max(r['volumen_m3'], 0.01); maxdv = max(maxdv, dv)
            if dv > 0.01 and abs(V - r['volumen_m3']) > 0.03: F.append('%s %s: IFC %.2f m³, Flächenliste %.2f m³' % (st, ln, V, r['volumen_m3']))
        for i in range(len(rs)):
            for j in range(i + 1, len(rs)):
                a = rs[i][2].intersection(rs[j][2]).area
                if a > 0.01: F.append('%s: %s und %s überlappen %.3f m²' % (st, rs[i][0], rs[j][0], a))
    n_oe = n_dach = 0
    for rel in f.by_type('IfcRelFillsElement'):
        oe, el = rel.RelatingOpeningElement, rel.RelatedBuildingElement; wand = oe.VoidsElements[0].RelatingBuildingElement if oe.VoidsElements else None
        if not wand or not wand.is_a('IfcWall'): continue
        a, b = shape(el), shape(wand)
        if a is None or b is None or not a.verts or not b.verts: continue
        A, B = bbox(a), bbox(b); n_oe += 1
        if el.GlobalId in gemeldet: n_dach += 1; continue
        if any(A[k] < B[k] - 0.03 for k in range(3)) or any(A[k] > B[k] + 0.03 for k in range(3, 6)): F.append('%s „%s“ ragt aus der Wand' % (el.is_a(), el.Name))
    zeilen.append('%-30s %3d Räume (max. %.2f %%), %3d Öffnungen%s%s' % (name, sum(len(r) for r in raeume.values()), maxdv * 100, n_oe, ' (%d in der Dachschräge, gemeldet)' % n_dach if n_dach else '', '  ✗ %d' % len(F) if F else ''))
    fehler += [name + ': ' + x for x in F[:6]]
print('\n'.join(zeilen)); [print('  ✗', x) for x in fehler]
print('ok  IFC von %d Zufallsprojekten mit IfcOpenShell geprüft' % len(zeilen) if not fehler else '%d Befunde' % len(fehler)); sys.exit(1 if fehler else 0)
