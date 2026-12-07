/* Eigene Testhäuser: Prüfung ohne unerwartete Warnungen, Sollvolumen wie in Raumtool 3D gemessen (Test 25.11.2026) */
const assert = require('assert'); global.GM = require('../src/core.js'); const GMIFC = require('../src/ifc.js'), { haeuser, sollVolumen } = require('../tools/testhaeuser.js');
const raumtool = { // Raumtool 3D, Volumen in m³ (Raumtool rechnet mit der Raumfläche aus dem IFC, das Modell hier mit 5-cm-Raster)
  Testhaus_A_Mehrgeschoss: { 'EG Küche': 48.71, 'EG Bad': 48.71, 'DG Schlafen': 84.37, 'DG Kind': 84.37 },
  Testhaus_B_Erker_Schraeg: { 'EG Arbeiten': 66.21, 'EG Wohnen': 179.89 } };
const erlaubt = { Testhaus_A_Mehrgeschoss: [/Dachschräge/], Testhaus_B_Erker_Schraeg: [], Testhaus_C_Staffel: [], Testhaus_D_MFH20: [], Testhaus_E_MFH24_lang: [] };
for (const [name, mk] of Object.entries(haeuser)) { const doc = mk(), pr = GMIFC.pruefen(doc), ifc = GMIFC.exportIFC(doc);
  pr.filter(x => x.lv === 'warn').forEach(x => assert.ok(erlaubt[name].some(re => re.test(x.text)), name + ': unerwartet „' + x.text + '“'));
  assert.ok(/IFCROOF\(/.test(ifc), name + ': kein Dach');
  const vol = sollVolumen(doc); for (const [k, v] of Object.entries(raumtool[name] || {})) { const r = vol.find(x => x.geschoss + ' ' + x.raum === k); assert.ok(r, name + ': ' + k + ' fehlt');
    assert.ok(Math.abs(r.volumen_m3 - v) / v < 0.006, name + ' ' + k + ': Modell ' + r.volumen_m3 + ' m³, Raumtool ' + v + ' m³'); }
  console.log('ok  ' + name); }
assert.ok(GMIFC.pruefen(haeuser.Testhaus_C_Staffel()).some(x => /ohne OG darüber/.test(x.text)), 'Staffelgeschoss: Hinweis auf freie Decke');
// Nacharbeit in Raumtool: Rohdecke je Geschoss, Dachfenster mit Richtung, Hinweise aus der Prüfung
{ const d = haeuser.Testhaus_A_Mehrgeschoss(), l = GM.dachFlaechenListe(GM.dach(d, d.dach), 0);
  assert.deepStrictEqual(l.map(x => x.richtung), ['Nord', 'Süd'], 'Himmelsrichtungen der Dachflächen'); assert.deepStrictEqual(GM.dachFlaechenListe(GM.dach(d, d.dach), 90).map(x => x.richtung), ['Ost', 'West'], 'Nordpfeil gedreht');
  d.dach.fenster = [{ flaeche: l[1].k, breite: 780, hoehe: 1180, unterkante: 1000 }]; const t = GMIFC.nacharbeitText(d);
  ['KG: Rohdecke 25 cm (wie Raumtool-Vorgabe, nichts zu tun), lichte Höhe 230 cm', 'EG: Rohdecke 22 cm, lichte Höhe 250 cm (Niveau 0 m, Geschosshöhe 2,75 m)', 'Dachfenster 1: 78 × 118 cm', 'fällt nach Süd', 'Dicke der Konstruktion', 'Dachschräge'].forEach(x => assert.ok(t.includes(x), 'Nacharbeit fehlt: ' + x));
  const L = GM.dachFlaechenListe(GM.dach(haeuser.Testhaus_B_Erker_Schraeg(), haeuser.Testhaus_B_Erker_Schraeg().dach), 0); assert.ok(L.length >= 4 && new Set(L.map(x => x.nr)).size === L.length, 'Walmdach mit Anbauten: Flächen zusammengefasst und nummeriert');
  console.log('ok  Nacharbeit-Liste für Raumtool'); }
// Mehrfamilienhaus: Wohneinheiten erkennen, als Zonen exportieren, gegen die Anzahl laut Bestandsaufnahme prüfen
{ const d = haeuser.Testhaus_D_MFH20(), fl = d.geschosse.map(f => ({ id: f.id, g: f, meta: f.raeume.map(r => ({ ...r, we: '' })) })), lab = GM.wohneinheiten(fl, 20);
  const we = new Set(lab.flat().filter(Boolean)); assert.strictEqual(we.size, 20, 'MFH: 20 Wohneinheiten erkannt');
  lab.forEach((l, i) => { const rs = GM.roomsWithMeta(fl[i].g, fl[i].meta); rs.forEach((r, k) => assert.strictEqual(!!l[k], !/Treppenhaus|Keller|Technik/.test(r.name), d.geschosse[i].name + ' ' + r.name + ': Zuordnung')); });
  const byWE = {}; lab.forEach((l, i) => GM.roomsWithMeta(fl[i].g, fl[i].meta).forEach((r, k) => { if (l[k]) (byWE[l[k]] ||= []).push(r.name); }));
  Object.values(byWE).forEach(ns => assert.deepStrictEqual(ns.slice().sort(), ['Bad', 'Flur', 'Kind', 'Schlafen', 'Wohnen'], 'jede WE: eine Wohnung'));
  const ifc = GMIFC.exportIFC(d); assert.strictEqual((ifc.match(/IFCZONE\([^;]*'Wohneinheit'/g) || []).length, 20, 'IFC: 20 WE-Zonen');
  { const z = ifc.match(/IFCZONE\([^;]*/g).map(x => x.split(',')[2]); assert.ok(!z.some(n => /^'Beheizt/.test(n)) && z.filter(n => /^'WE /.test(n)).length === 20, 'Raumtool nimmt je Raum eine Zone: Wohnräume nur in WE-Zonen (' + z.join(' ') + ')'); }
  assert.ok(ifc.includes("'Wohnungst\\X2\\00FC\\X0\\r'") && /IFCDOOR\([^;]*'Wohnungst\\X2/.test(ifc), 'Wohnungstür als IfcDoor');
  const leer = haeuser.Testhaus_D_MFH20(); leer.geschosse.forEach(f => f.raeume.forEach(r => { r.we = ''; }));
  assert.ok(GMIFC.pruefen(leer).some(x => x.lv === 'warn' && /keine Wohneinheiten/.test(x.text)), 'Warnung: keine WE');
  const halb = haeuser.Testhaus_D_MFH20(); halb.geschosse[5].raeume.forEach(r => { r.we = ''; }); const ph = GMIFC.pruefen(halb);
  assert.ok(ph.some(x => /16 Wohneinheiten zugeordnet, laut Bestandsaufnahme 20/.test(x.text)) && ph.some(x => /Räume ohne Wohneinheit/.test(x.text)), 'Warnung: WE-Anzahl');
  assert.ok(/WE 20 \(56,09 m², 4\. OG\)/.test(GMIFC.nacharbeitText(d)), 'Nacharbeit: Wohneinheiten');
  const a = haeuser.Testhaus_A_Mehrgeschoss(), la = GM.wohneinheiten(a.geschosse.map(f => ({ id: f.id, g: f, meta: f.raeume })), 1);
  assert.deepStrictEqual(la.map(l => l.join(',')), [',', 'WE 01,WE 01,WE 01', 'WE 01,WE 01'], 'EFH: alle Wohnräume in WE 01, Keller allgemein');
  console.log('ok  Mehrfamilienhaus: Wohneinheiten'); }
// Mehrfamilienhaus aus der Bestandsaufnahme (Räume mit Innenmaßen): Übernahme ohne Warnungen, Flächen wie erfasst, 20 WE
{ const { baMfh } = require('../tools/ba_mfh.js'), p = baMfh(1, 4), t0 = Date.now(), fl = GM.floorsFromBA(p), ms = Date.now() - t0;
  assert.deepStrictEqual(fl.map(f => GM.roomsWithMeta(f.g, f.meta).length), [5, 21, 21, 21, 21, 21], 'BA-MFH: Räume');
  const doc = GM.modelDoc(p, fl, 4, GM.dachStandard(p)); assert.deepStrictEqual(GMIFC.pruefen(doc).filter(x => x.lv === 'warn' && !/Wohneinheiten/.test(x.text)).map(x => x.text), [], 'BA-MFH: keine Warnungen (Flächen wie erfasst)');
  const lab = GM.wohneinheiten(fl, 20), by = {}; lab.forEach((l, i) => GM.roomsWithMeta(fl[i].g, fl[i].meta).forEach((r, k) => { if (l[k]) (by[l[k]] ||= []).push(r.name); }));
  assert.strictEqual(Object.keys(by).length, 20, 'BA-MFH: 20 WE'); Object.values(by).forEach(ns => assert.deepStrictEqual(ns.sort(), ['Bad', 'Flur', 'Kind', 'Schlafen', 'Wohnen']));
  assert.ok(ms < 1500, 'BA-MFH Übernahme ' + ms + ' ms'); console.log('ok  Mehrfamilienhaus aus der Bestandsaufnahme (' + ms + ' ms)'); }
// Prüfung: Außenwände über Eck dicht beieinander → Hinweis; echte Überschneidung paralleler Wände bleibt Warnung
{ const bsp = require('../fixtures/beispiel.json'), fl = GM.floorsFromBA(bsp); fl.forEach(f => { f.g = GMIFC.einruecken(f.g); }); const pr = GMIFC.pruefen(GM.modelDoc(bsp, fl, 4, GM.dachStandard(bsp)));
  assert.ok(!pr.some(x => x.lv === 'warn') && pr.filter(x => /über Eck|an einer Ecke/.test(x.text)).length === 3, 'Beispiel: Ecken als Hinweis');
  let g = { knoten: [], waende: [], oeffnungen: [] }; const AW = { t: 365, ts: 0, ext: true }; [[[0, 0], [6000, 0]], [[6000, 0], [6000, 4000]], [[6000, 4000], [0, 4000]], [[0, 4000], [0, 0]], [[1000, 150], [4000, 150]]].forEach(([a, b]) => { g = GM.edit.addWall(g, a, b, AW); });
  assert.ok(GMIFC.pruefen({ geschosse: [{ id: 'eg', name: 'EG', ...g, raeume: [] }] }).some(x => x.lv === 'warn' && /überschneiden/.test(x.text)), 'parallele Überschneidung bleibt Warnung');
  console.log('ok  Prüfung: Ecken und Überschneidungen'); }
// Flächenliste: Volumen wie in Raumtool 3D gemessen (< 0,6 %), Außenwand und Fenster nach Himmelsrichtung, CSV für Excel
for (const [name, soll] of Object.entries(raumtool)) { const l = GMIFC.flaechenListe(haeuser[name](), { nord: 0 });
  for (const [k, v] of Object.entries(soll)) { const r = l.find(x => x.geschoss + ' ' + x.raum === k); assert.ok(Math.abs(r.volumen_m3 - v) / v < 0.006, 'Flächenliste ' + k + ': ' + r.volumen_m3.toFixed(2) + ' statt ' + v); } }
{ const d = haeuser.Testhaus_A_Mehrgeschoss(), l = GMIFC.flaechenListe(d, { nord: 0 }), w = l.find(x => x.geschoss === 'EG' && x.raum === 'Wohnen');
  assert.ok(Math.abs(w.oeffnungen.N - 1.95) < 0.01 && Math.abs(w.oeffnungen.S - 4.2) < 0.01 && w.aussenwand.W > 19.9 && !w.aussenwand.O, 'Wohnen: Fenster N/S, Außenwand W');
  const l90 = GMIFC.flaechenListe(d, { nord: 90 }), w90 = l90.find(x => x.geschoss === 'EG' && x.raum === 'Wohnen'); assert.ok(Math.abs(w90.oeffnungen.O - 1.95) < 0.01, 'Nord gedreht: Fenster nach Osten');
  const csv = GMIFC.flaechenCSV(d, {}); assert.ok(csv.startsWith('\ufeff"Geschoss";') && /"EG";"Wohnen";.*;39,54;2,50;98,8\d;/.test(csv) && /"Summe"/.test(csv), 'CSV');
  console.log('ok  Flächenliste je Raum'); }
// Räume unter dem ausgebauten Dach: Wände nur bis unter das Dach, Decke = geneigte Dachflächen (nach Richtung) + ebener Rest
{ for (const form of ['sattel', 'walm', 'pult', 'zelt']) { const d = haeuser.Testhaus_A_Mehrgeschoss(); d.dach = { ...d.dach, form, bezug: 'boden', kniestock: 900, neigung: 40 };
    const top = GM.dach(d, d.dach).geschoss, voll = haeuser.Testhaus_A_Mehrgeschoss(); voll.dach = { ...voll.dach, form: 'kein' };
    const L = GMIFC.flaechenListe(d, {}).filter(r => r.geschoss === d.geschosse.find(f => f.id === top).name), V = GMIFC.flaechenListe(voll, {}).filter(r => L.some(x => x.raum === r.raum && x.geschoss === r.geschoss));
    assert.ok(L.length, form + ': keine Räume unter dem Dach');
    for (const r of L) { const v = V.find(x => x.raum === r.raum), cosA = Math.cos(40 * Math.PI / 180), proj = Object.values(r.dach).reduce((a, b) => a + b, 0) * cosA, eben = r.decke.unbeheizt + r.decke.raum;
      assert.ok(form === 'zelt' || Math.abs(r.decke.aussen - proj) < 0.02 * r.flaeche_m2 + 0.02, form + ' ' + r.raum + ': Decke an Dach (Grundriss) ' + r.decke.aussen.toFixed(2) + ' ≠ geneigte Flächen × cos ' + proj.toFixed(2));
      assert.ok(form === 'zelt' || Math.abs(proj + eben - r.flaeche_m2) < 0.02 * r.flaeche_m2 + 0.02, /* Zeltdach: Flächen verschieden steil */ form + ' ' + r.raum + ': Dach ' + proj.toFixed(2) + ' + eben ' + eben.toFixed(2) + ' ≠ ' + r.flaeche_m2.toFixed(2));
      const aw = Object.values(r.aussenwand).reduce((a, b) => a + b, 0) + Object.values(r.oeffnungen).reduce((a, b) => a + b, 0), aw0 = Object.values(v.aussenwand).reduce((a, b) => a + b, 0) + Object.values(v.oeffnungen).reduce((a, b) => a + b, 0);
      assert.ok(aw <= aw0 + 0.01 && (aw0 < 0.1 || aw < aw0), form + ' ' + r.raum + ': Außenwand unter dem Dach nicht gekürzt (' + aw.toFixed(2) + ' von ' + aw0.toFixed(2) + ')'); } }
  console.log('ok  Flächenliste unter dem ausgebauten Dach: Wände gekürzt, Dachflächen nach Richtung'); }
// Leistung (Node): großes MFH in Millisekunden, Grenzwerte großzügig für langsame Rechner
{ const t = f => { const a = Date.now(); f(); return Date.now() - a; }, d = haeuser.Testhaus_E_MFH24_lang();
  const ms = { pruefen: t(() => GMIFC.pruefen(d)), ifc: t(() => GMIFC.exportIFC(d)), dach: t(() => GM.dach(d, d.dach)) };
  assert.ok(ms.pruefen < 400 && ms.ifc < 1500 && ms.dach < 200, 'Leistung MFH: ' + JSON.stringify(ms)); console.log('ok  Leistung MFH 24 WE ' + JSON.stringify(ms)); }
console.log('Testhäuser geprüft');
