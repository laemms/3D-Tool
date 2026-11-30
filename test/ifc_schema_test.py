"""IFC2x3-Schemaprüfung mit IfcOpenShell (Attributtypen, Pflichtangaben, WHERE-Regeln) für viele Varianten:
   alle Testhäuser, alle Dachformen × Bezug, Dachfenster, Raumtrennung virtuell/Wand, Mehrfamilienhaus aus der Bestandsaufnahme."""
import subprocess, glob, os, ifcopenshell, ifcopenshell.validate, ifcopenshell.geom
os.makedirs('/tmp/ifcv', exist_ok=True); [os.remove(p) for p in glob.glob('/tmp/ifcv/*.ifc')]
subprocess.run(['node', '-e', r"""
global.GM = require('/home/claude/3d-tool/src/core.js'); const I = require('/home/claude/3d-tool/src/ifc.js'), fs = require('fs'), { haeuser } = require('/home/claude/3d-tool/tools/testhaeuser.js'), { baMfh } = require('/home/claude/3d-tool/tools/ba_mfh.js');
const out = (n, d, o) => fs.writeFileSync('/tmp/ifcv/' + n + '.ifc', I.exportIFC(d, { zeit: 0, ...(o || {}) }));
for (const k in haeuser) out(k, haeuser[k]());
for (const h of ['Testhaus_A_Mehrgeschoss', 'Testhaus_B_Erker_Schraeg']) for (const form of ['sattel', 'pult', 'walm', 'zelt', 'flach']) for (const bezug of ['decke', 'boden']) { if (form === 'flach' && bezug === 'boden') continue; /* ohne Stehhöhe: Prüfung warnt (randfaelle) */ const d = haeuser[h](); d.dach = { ...d.dach, form, bezug, neigung: form === 'flach' ? 3 : 35 }; out(h.slice(9, 10) + '_' + form + '_' + bezug, d); }
{ const d = haeuser.Testhaus_A_Mehrgeschoss(), l = GM.dachFlaechenListe(GM.dach(d, d.dach), 0); d.dach.fenster = [{ flaeche: l[1].k, breite: 780, hoehe: 1180, unterkante: 1000 }]; out('A_dachfenster', d); }
{ const p = require('/home/claude/3d-tool/fixtures/beispiel.json'), fl = GM.floorsFromBA(p); const doc = GM.modelDoc(p, fl, 4, GM.dachStandard(p)); out('Beispiel_wand', doc); out('Beispiel_virtuell', doc, { trennung: 'virtuell' }); out('Beispiel_prisma', doc, { dachPrisma: true }); out('Beispiel_ohneZonen', doc, { zonen: false }); }
{ const p = baMfh(1, 4), fl = GM.floorsFromBA(p), lab = GM.wohneinheiten(fl, 20); fl.forEach((f, i) => { f.meta = GM.roomsWithMeta(f.g, f.meta).map((r, k) => ({ ...r, we: lab[i][k] })); }); out('BA_MFH20_WE', GM.modelDoc(p, fl, 4, GM.dachStandard(p))); }
"""], check=True)
fehler = 0; dateien = sorted(glob.glob('/tmp/ifcv/*.ifc'))
for p in dateien:
    f = ifcopenshell.open(p); log = ifcopenshell.validate.json_logger(); ifcopenshell.validate.validate(f, log, express_rules=True)
    if log.statements: fehler += len(log.statements); print(os.path.basename(p), len(log.statements), 'Meldungen:', log.statements[0].get('attribute'), str(log.statements[0].get('instance'))[:120])
    # Geometrie: jedes Bauteil und jeder Raum ergibt einen Körper mit Ausdehnung in allen drei Richtungen (ohne Raumtool-Ersatzobjekte)
    gs = ifcopenshell.geom.settings(); gs.set('use-world-coords', True); flach = []
    for el in f.by_type('IfcWall') + f.by_type('IfcSlab') + f.by_type('IfcSpace') + f.by_type('IfcWindow') + f.by_type('IfcDoor') + f.by_type('IfcBuildingElementProxy'):
        try: v = ifcopenshell.geom.create_shape(gs, el).geometry.verts
        except Exception as e: flach.append((el.is_a(), el.Name, 'keine Geometrie')); continue
        ext = [max(v[i::3]) - min(v[i::3]) for i in range(3)] if v else [0, 0, 0]
        if min(ext) < 0.005: flach.append((el.is_a(), el.Name, ['%.3f' % x for x in ext]))
    if flach: fehler += len(flach); print(os.path.basename(p), len(flach), 'Körper ohne Ausdehnung:', flach[:3])
print('IFC-Schema und Geometrie: %d Dateien geprüft, %d Meldungen' % (len(dateien), fehler)); assert fehler == 0
print('Fehler: []')
