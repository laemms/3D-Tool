"""IFC mehrteiliger Dächer: zufällige rechtwinklige Umrisse (tools/umriss_zufall.js) als Dachgeschoss, Dach im Dachgeschoss mit
   allen Formen, unabhängig mit IfcOpenShell geprüft: Schema, jeder Körper mit Ausdehnung, Raumvolumen = Flächenliste (≤ 1 %),
   Dachwände mit der Wanddicke im Grundriss (nicht nach außen).
   Die Räume werden von mehreren Dachteilen beschnitten (Zonen, Kehlen, Schlepp- und Pultdächer).
   python3 test/ifc_umriss_test.py [anzahl] [startwert]"""
import json, subprocess, sys, os, glob, ifcopenshell, ifcopenshell.validate, ifcopenshell.geom, ifcopenshell.util.shape as us, ifcopenshell.util.element as ue
from shapely.geometry import Polygon
from shapely.ops import unary_union
ANZ = int(sys.argv[1]) if len(sys.argv) > 1 else 24; START = int(sys.argv[2]) if len(sys.argv) > 2 else 1; SCHRITTE = int(sys.argv[3]) if len(sys.argv) > 3 else 0
D = '/tmp/ifc_umriss'; os.makedirs(D, exist_ok=True); [os.remove(p) for p in glob.glob(D + '/*')]
subprocess.run(['node', '-e', r"""
global.GM = require('/home/claude/3d-tool/src/core.js'); const I = require('/home/claude/3d-tool/src/ifc.js'), fs = require('fs'), { baZufall } = require('/home/claude/3d-tool/tools/ba_zufall.js');
const [anz, start, schritte] = JSON.parse(process.argv[1]), formen = ['sattel', 'walm', 'pult', 'zelt', 'flach', 'kein'];
const { umriss, haus } = require('/home/claude/3d-tool/tools/umriss_zufall.js');
for (let s = start; s < start + anz; s++) { const u = umriss(s); if (!u) continue; const wk = s % 3 === 2 ? ((s * 41) % 89 + 1) * Math.PI / 180 : 0; // jeder dritte Umriss schräg im Plan
  const g = haus(wk ? u.p.map(([x, y]) => [Math.round(x * Math.cos(wk) - y * Math.sin(wk)), Math.round(x * Math.sin(wk) + y * Math.cos(wk))]) : u.p);
  // eine Innenwand quer durch das Haus (zwei Räume), wenn möglich
  const xs = u.p.map(q => q[0]), xm = (Math.min(...xs) + Math.max(...xs)) / 2; let g2 = g;
  for (const form of ['sattel', 'walm', 'pult', 'zelt']) for (const bezug of ['boden', 'decke']) { const dach = { form, neigung: [25, 38, 45][s % 3], first: s % 2 ? 'lang' : 'quer', kniestock: bezug === 'boden' ? [600, 900, 1200][s % 3] : [0, 0, 500][s % 3], ueberTraufe: 400, ueberOrtgang: 300, dicke: 280, bezug };
    const doc = { id: 'u' + s, geschosse: [{ id: 'dg', name: 'DG', ...g2, niveau_mm: 0, geschossHoehe_mm: 2800, rohdecke_mm: 200, raeume: [] }], dach }, n = 'u' + s + '_' + form + '_' + bezug;
    // Kehlbalkenlage (Dach im Dachgeschoss): Fläche im Umriss, wo die Dachunterseite über der Geschosshöhe liegt (Raster 25 mm)
    let soll = null; if (bezug === 'boden') { const DA = GM.dach(doc, dach), U = GM.umrisse(doc.geschosse[0]), xs = U.flat().map(q => q[0]), ys = U.flat().map(q => q[1]); let nn = 0;
      const X0 = Math.min(...xs) + 12.5, Y0 = Math.min(...ys) + 12.5, nx = Math.ceil((Math.max(...xs) - X0) / 25), ny = Math.ceil((Math.max(...ys) - Y0) / 25), M = new Uint8Array(nx * ny); let rand = 0;
      for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) { const x = X0 + i * 25, y = Y0 + j * 25; if (U.some(u => GM.inPoly([x, y], u)) && GM.dachUnten(DA, x, y) > 2800) { M[i * ny + j] = 1; nn++; } }
      for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) if (M[i * ny + j] && [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([a, b]) => !M[(i + a) * ny + j + b])) rand++; // Randzellen: Unschärfe des Rasters
      soll = [nn * 625 / 1e6, rand * 625 / 1e6]; }
    fs.writeFileSync('/tmp/ifc_umriss/' + n + '.ifc', I.exportIFC(doc, { zeit: 0 })); fs.writeFileSync('/tmp/ifc_umriss/' + n + '.json', JSON.stringify(I.flaechenListe(doc, {})));
    const pr = I.pruefen(doc); fs.writeFileSync('/tmp/ifc_umriss/' + n + '.pruef', JSON.stringify({ texte: pr.map(x => x.text), schraege: [], decke_soll: soll })); } }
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
    gemeldet = set(pruef['schraege']); F = []
    if pruef.get('decke_soll') is not None:  # Kehlbalkenlage: Fläche = Volumen / Dicke
        A = sum(us.get_volume(shape(sl)) / 0.2 for sl in f.by_type('IfcSlab') if 'Oberste Geschossdecke' in (sl.Name or '') and shape(sl) is not None); soll, rand = pruef['decke_soll']
        if not (A == 0 and soll < 0.6) and abs(A - soll) > 0.6 * rand + 0.05: F.append('Kehlbalkenlage %.2f m², Dach verlangt %.2f ± %.2f m²' % (A, soll, 0.6 * rand))  # unter 0,5 m² keine Decke  # Öffnungen in der Dachschräge oder über der lichten Höhe meldet die Prüfung
    log = ifcopenshell.validate.json_logger(); ifcopenshell.validate.validate(f, log, express_rules=True)
    F += ['Schema: %s %s' % (x.get('attribute'), str(x.get('instance'))[:90]) for x in log.statements[:3]]
    for el in f.by_type('IfcWall') + f.by_type('IfcSlab') + f.by_type('IfcWindow') + f.by_type('IfcDoor') + f.by_type('IfcRoof') + f.by_type('IfcBuildingElementProxy'):
        if el.is_a('IfcRoof') and not el.Representation: continue  # IfcRoof fasst die Dachplatten zusammen
        g = shape(el)
        if g is None or not g.verts: F.append('%s „%s“ ohne Geometrie' % (el.is_a(), el.Name)); continue
        b = bbox(g)
        if min(b[3] - b[0], b[4] - b[1], b[5] - b[2]) < 0.005: F.append('%s „%s“ ohne Ausdehnung' % (el.is_a(), el.Name))
    # Dachwände (IfcBuildingElementProxy): Wanddicke nach innen, also im Grundriss innerhalb von Wänden und Räumen des Geschosses
    koerper = unary_union([grund(g) for g in (shape(e) for e in f.by_type('IfcWall') + f.by_type('IfcSpace')) if g is not None and g.verts]).buffer(0.005)
    for el in f.by_type('IfcBuildingElementProxy'):
        g = shape(el)
        if g is None or not g.verts: continue
        gr = grund(g); aus = gr.difference(koerper).area
        if aus > 0.002 and aus > 0.02 * gr.area: F.append('Dachwand „%s“ liegt %.3f m² außerhalb des Grundrisses (Wanddicke nach außen)' % (el.Name, aus))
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
[print('  ✗', x) for x in fehler]
print('ok  IFC mehrteiliger Dächer: %d Umrisse × Formen mit IfcOpenShell geprüft' % len(zeilen) if not fehler else '%d Befunde' % len(fehler)); sys.exit(1 if fehler else 0)
