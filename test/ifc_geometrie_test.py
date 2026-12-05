"""Unabhängige Gegenprüfung der IFC-Geometrie mit IfcOpenShell (nicht mit dem eigenen Kern):
   1. Raumvolumen der IfcSpace = Volumen der Flächenliste (< 1 %),
   2. Räume eines Geschosses überlappen sich nicht (Grundflächen aus den Dreiecken, shapely),
   3. jedes Fenster und jede Tür liegt im Körper ihrer Wand (Hüllquader, 30 mm Toleranz),
   4. Raumunterkante liegt auf der Geschosshöhe (OKFF).
   python3 test/ifc_geometrie_test.py [eigene.json …]  (gespeicherte Modelle/Prüfdaten zusätzlich prüfen, z. B. Kundendaten lokal)"""
import json, subprocess, sys, os, ifcopenshell, ifcopenshell.geom, ifcopenshell.util.shape as us, ifcopenshell.util.element as ue
from shapely.geometry import Polygon
from shapely.ops import unary_union
os.makedirs('/tmp/ifcg', exist_ok=True)
extra = sys.argv[1:]
subprocess.run(['node', '-e', r"""
global.GM = require('/home/claude/3d-tool/src/core.js'); const I = require('/home/claude/3d-tool/src/ifc.js'), fs = require('fs'), { haeuser } = require('/home/claude/3d-tool/tools/testhaeuser.js'), { baMfh } = require('/home/claude/3d-tool/tools/ba_mfh.js');
const out = (n, d) => { fs.writeFileSync('/tmp/ifcg/' + n + '.ifc', I.exportIFC(d, { zeit: 0 })); fs.writeFileSync('/tmp/ifcg/' + n + '.json', JSON.stringify(I.flaechenListe(d, {}))); fs.writeFileSync('/tmp/ifcg/' + n + '.pruef', JSON.stringify(I.pruefen(d).map(x => x.text))); };
for (const k in haeuser) out(k, haeuser[k]());
for (const [form, bezug] of [['sattel', 'boden'], ['walm', 'boden'], ['pult', 'boden'], ['zelt', 'decke']]) { const d = haeuser.Testhaus_A_Mehrgeschoss(); d.dach = { ...d.dach, form, bezug }; out('A_' + form + '_' + bezug, d); }
{ const p = require('/home/claude/3d-tool/fixtures/beispiel.json'), fl = GM.floorsFromBA(p); fl.forEach(f => { f.g = I.einruecken(f.g); }); out('Beispielhaus', GM.modelDoc(p, fl, 4, GM.dachStandard(p))); }
{ const p = baMfh(1, 4), fl = GM.floorsFromBA(p); out('BA_MFH20', GM.modelDoc(p, fl, 4, GM.dachStandard(p))); }
for (const f of JSON.parse(process.argv[1])) { const d = JSON.parse(fs.readFileSync(f, 'utf8')), p = d.projekt; if (!p) continue;
  const fl = (d.gespeichert && d.gespeichert.version >= 4 ? GM.floorsFromSaved(p, d.gespeichert) : GM.floorsFromBA(p)).map(x => ({ ...x, g: I.einruecken(x.g) })), md = (d.gespeichert && d.gespeichert.dach) || null;
  out('eigen_' + require('path').basename(f, '.json').slice(0, 30), GM.modelDoc(p, fl, 4, md && md.gesetzt ? { ...GM.dachStandard(p), ...md } : GM.dachStandard(p))); }
""", json.dumps(extra)], check=True)
gs = ifcopenshell.geom.settings(); gs.set('use-world-coords', True)
def shape(el):
    try: return ifcopenshell.geom.create_shape(gs, el).geometry
    except Exception: return None
def bbox(g): v = g.verts; return [min(v[0::3]), min(v[1::3]), min(v[2::3]), max(v[0::3]), max(v[1::3]), max(v[2::3])]
def grund(g):
    v, f = g.verts, g.faces; tris = []
    for i in range(0, len(f), 3):
        p = [(v[3 * f[i + j]], v[3 * f[i + j] + 1]) for j in range(3)]; t = Polygon(p)
        if t.area > 1e-8: tris.append(t)
    return unary_union(tris)
fehler = []; zusammen = []
for name in sorted(n[:-4] for n in os.listdir('/tmp/ifcg') if n.endswith('.ifc')):
    f = ifcopenshell.open('/tmp/ifcg/%s.ifc' % name); liste = json.load(open('/tmp/ifcg/%s.json' % name)); maxdv = 0; n_oe = 0; n_dach = 0
    schraege = any('Dachschräge' in t for t in json.load(open('/tmp/ifcg/%s.pruef' % name)))  # Prüfung meldet Fenster in der Dachschräge
    st_of = lambda el: (ue.get_container(el) or el).Name
    # 1 + 4: Räume
    raeume = {}
    for sp in f.by_type('IfcSpace'):
        g = shape(sp)
        if g is None: fehler.append('%s: Raum %s ohne Geometrie' % (name, sp.LongName)); continue
        V = us.get_volume(g); st = ue.get_container(sp) or ue.get_aggregate(sp); raeume.setdefault(st.Name, []).append((sp.LongName, V, grund(g), bbox(g)))
        okff = st.Elevation / 1000 if abs(st.Elevation) > 50 else st.Elevation  # mm oder m
        if abs(bbox(g)[2] - okff) > 0.02: fehler.append('%s %s %s: Unterkante %.3f m statt OKFF %.3f m' % (name, st.Name, sp.LongName, bbox(g)[2], okff))
    for st, rs in raeume.items():
        soll = [r for r in liste if r['geschoss'] == st]; frei = list(soll)
        for (lname, V, poly, bb) in rs:
            kand = [r for r in frei if r['raum'] == lname] or frei
            r = min(kand, key=lambda r: abs(r['volumen_m3'] - V)); frei.remove(r); dv = abs(V - r['volumen_m3']) / max(r['volumen_m3'], 0.01); maxdv = max(maxdv, dv)
            if dv > 0.01: fehler.append('%s %s %s: IFC %.2f m³, Flächenliste %.2f m³ (%.1f %%)' % (name, st, lname, V, r['volumen_m3'], dv * 100))
        # 2: Überlappung
        for i in range(len(rs)):
            for j in range(i + 1, len(rs)):
                a = rs[i][2].intersection(rs[j][2]).area
                if a > 0.01: fehler.append('%s %s: %s und %s überlappen %.3f m²' % (name, st, rs[i][0], rs[j][0], a))
    # 3: Öffnungen im Wandkörper
    for rel in f.by_type('IfcRelFillsElement'):
        oe, el = rel.RelatingOpeningElement, rel.RelatedBuildingElement; wand = oe.VoidsElements[0].RelatingBuildingElement if oe.VoidsElements else None
        if not wand or not wand.is_a('IfcWall'): continue
        a, b = shape(el), shape(wand)
        if a is None or b is None: continue
        A, B = bbox(a), bbox(b); n_oe += 1
        nur_oben = all(A[k] >= B[k] - 0.03 for k in range(3)) and all(A[k] <= B[k] + 0.03 for k in range(3, 5))
        if nur_oben and A[5] > B[5] + 0.03 and schraege: n_dach += 1; continue  # oberhalb der vom Dach gekürzten Wand: von der Prüfung gemeldet
        if any(A[k] < B[k] - 0.03 for k in range(3)) or any(A[k] > B[k] + 0.03 for k in range(3, 6)): fehler.append('%s: %s „%s“ ragt aus der Wand (%s / %s)' % (name, el.is_a(), el.Name, [round(x, 2) for x in A], [round(x, 2) for x in B]))
    zusammen.append('%s: %d Räume (max. %.2f %%), %d Öffnungen%s' % (name, sum(len(r) for r in raeume.values()), maxdv * 100, n_oe, ', davon %d in der Dachschräge (Prüfung warnt)' % n_dach if n_dach else ''))
print('\n'.join(zusammen))
print('Abweichungen:', len(fehler)); [print('  ' + x) for x in fehler[:40]]
assert not fehler
print('Fehler: []')
