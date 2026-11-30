/* Randfälle: leere Projekte, Sonderzeichen, Mini- und Schrägräume, unvollständige Daten aus der Bestandsaufnahme,
   alle Dachformen × Bezug, große Koordinaten. Nichts darf abstürzen, IFC/CSV ohne NaN, Texte richtig maskiert. */
const assert = require('assert'); global.GM = require('../src/core.js'); const GMIFC = require('../src/ifc.js'), { haeuser } = require('../tools/testhaeuser.js');
const NAN = /[,(=;]-?(NaN|undefined|Infinity)[,);\r]/;
function alles(p, dachP, wo) { const fl = GM.floorsFromBA(p); fl.forEach(f => { f.g = GMIFC.einruecken(f.g); });
  const doc = GM.modelDoc(p, fl, 4, dachP === undefined ? GM.dachStandard(p) : dachP), ifc = GMIFC.exportIFC(doc, { zeit: 0 }), csv = GMIFC.flaechenCSV(doc, {}), nt = GMIFC.nacharbeitText(doc, {});
  GMIFC.pruefen(doc); GM.wohneinheiten(fl, (p.objekt || {}).we || 0); GM.dach(doc, doc.dach); fl.forEach(f => { GM.nodeCaps(f.g); GM.umrisse(f.g); });
  assert.ok(!NAN.test(ifc), wo + ': IFC mit NaN/undefined'); assert.ok(!NAN.test(csv) && !/NaN|undefined/.test(nt), wo + ': CSV/Nacharbeit mit NaN'); return { fl, doc, ifc, csv }; }
const R = (id, name, x, y, segs, extra = {}) => ({ id, name, x, y, segs: segs.map(([dir, len, grenzt, oeffnungen]) => ({ dir, len, grenzt: grenzt || 'aussen', oeffnungen: oeffnungen || [] })), beheizt: 'ja', ...extra });
const rechteck = (id, name, x, y, w, h, extra) => R(id, name, x, y, [[0, w], [90, h], [180, w], [270, h]], extra);
const P = (gs, extra = {}) => ({ id: 'rand', name: 'Randfall', objekt: { we: 1, nord: 0 }, bauteile: [], geschosse: gs, ...extra });
const G = (id, name, raeume, extra = {}) => ({ id, name, geschossHoehe: 2.8, hoehe: 2.5, raeume, ...extra });
// 1. leer
alles(P([]), null, 'ohne Geschosse'); alles(P([G('eg', 'EG', [])]), undefined, 'Geschoss ohne Räume'); alles(P([G('kg', 'KG', []), G('eg', 'EG', [rechteck('r1', 'Wohnen', 0, 0, 5, 4)]), G('og', 'OG', [])]), undefined, 'leeres OG über EG');
// 2. Sonderzeichen in Namen: IFC-Zeichenketten, CSV-Anführungszeichen
{ const n = 'Bad "Gäste" & <WC>; \'Ü\'\\ Küche'; const { ifc, csv } = alles(P([G('eg', 'EG ½', [rechteck('r1', n, 0, 0, 3, 2, { nutzung: 'Bad; WC' }), rechteck('r2', 'Wohnen', 3.115, 0, 4, 2)])], { name: 'Projekt "Ä" & Co' }), undefined, 'Sonderzeichen');
  assert.ok(!/'Bad "G/.test(ifc) || /\\X2\\/.test(ifc), 'IFC: Umlaute kodiert'); assert.ok(ifc.split('\n').every(l => (l.match(/'/g) || []).length % 2 === 0), 'IFC: Apostrophe verdoppelt');
  assert.ok(csv.includes('"Bad ""Gäste"" & <WC>; \'Ü\'\\ Küche"') && csv.includes('"Bad; WC"'), 'CSV: Anführungszeichen und Semikolon maskiert'); }
// 3. Mini-Raum, Dreieck, schräge Wand, offener (nicht geschlossener) Raum, Segment ohne Länge
alles(P([G('eg', 'EG', [rechteck('r1', 'Schacht', 0, 0, 0.4, 0.4), rechteck('r2', 'Wohnen', 0.515, 0, 4, 3)])]), undefined, 'Mini-Raum');
alles(P([G('eg', 'EG', [R('r1', 'Dreieck', 0, 0, [[0, 4], [135, 5.657], [270, 4]])])]), undefined, 'Dreieck');
alles(P([G('eg', 'EG', [R('r1', 'Erker', 0, 0, [[0, 4], [45, 1.414], [90, 2], [180, 5], [270, 3]])])]), undefined, 'schräge Ecke');
alles(P([G('eg', 'EG', [R('r1', 'Offen', 0, 0, [[0, 4], [90, 3], [180, 4]])])]), undefined, 'nicht geschlossener Raum');
alles(P([G('eg', 'EG', [R('r1', 'Null', 0, 0, [[0, 4], [90, 0], [90, 3], [180, 4], [270, 3]])])]), undefined, 'Segment ohne Länge');
alles(P([G('eg', 'EG', [{ id: 'r1', name: 'Kaputt', x: 0, y: 0, segs: [{ len: 3 }, { dir: 90 }, { dir: 180, len: 3 }, { dir: 270, len: 2 }] }])]), undefined, 'fehlende Segmentangaben');
// 4. Öffnungen: breiter als die Wand, mehrfach (anz), ohne Maße
alles(P([G('eg', 'EG', [rechteck('r1', 'Wohnen', 0, 0, 3, 3, {})].map(r => { r.segs[0].oeffnungen = [{ id: 'o1', typ: 'fenster', b: 9, h: 1.3, bruest: 0.9 }, { id: 'o2', typ: 'fenster', b: 0.8, h: 1, anz: 4 }, { id: 'o3', typ: 'innentuer' }]; return r; }))]), undefined, 'Öffnungen zu breit/mehrfach/ohne Maße');
// 5. große Koordinaten (Lageplan-Bezug) und negatives Niveau
{ const { doc } = alles(P([G('eg', 'EG', [rechteck('r1', 'Wohnen', 4000, -2500, 6, 5)], { okff: -0.5, nivFix: true })]), undefined, 'große Koordinaten'); assert.ok(GMIFC.flaechenListe(doc, {})[0].flaeche_m2 > 29.9); }
// 6. alle Dachformen × Bezug × Kniestock auf Testhaus A (Rechteck), B (Schräge/Erker) und D (MFH)
for (const name of ['Testhaus_A_Mehrgeschoss', 'Testhaus_B_Erker_Schraeg', 'Testhaus_D_MFH20']) for (const form of ['sattel', 'pult', 'walm', 'zelt', 'flach', 'kein']) for (const bezug of ['decke', 'boden']) for (const kn of [0, 1000]) for (const first of ['lang', 'quer']) {
  const d = haeuser[name](); d.dach = { ...d.dach, form, bezug, kniestock: kn, first, neigung: form === 'flach' ? 3 : 38 }; const wo = name + ' ' + form + '/' + bezug + '/' + kn + '/' + first;
  const t = GMIFC.exportIFC(d, { zeit: 0 }); assert.ok(!NAN.test(t), wo + ': IFC mit NaN'); GMIFC.pruefen(d); const l = GMIFC.flaechenListe(d, {}); assert.ok(l.every(r => Number.isFinite(r.volumen_m3) && r.volumen_m3 >= 0), wo + ': Volumen'); GMIFC.nacharbeit(d, {}); }
{ const d = haeuser.Testhaus_B_Erker_Schraeg(); d.dach = { ...d.dach, form: 'flach', bezug: 'boden', neigung: 3, kniestock: 0 }; assert.ok(GMIFC.pruefen(d).some(x => x.lv === 'warn' && /unter dem Dach höchstens/.test(x.text)), 'Flachdach ab Boden ohne Kniestock: Warnung'); }
// 7. Extremwerte im Dach: Neigung 0/89°, Überstand 0, Dicke 0
for (const [k, v] of [['neigung', 0], ['neigung', 89], ['ueberTraufe', 0], ['dicke', 0], ['kniestock', 4000]]) { const d = haeuser.Testhaus_A_Mehrgeschoss(); d.dach = { ...d.dach, [k]: v }; const t = GMIFC.exportIFC(d, { zeit: 0 }); assert.ok(!NAN.test(t), 'Dach ' + k + '=' + v + ': NaN'); GMIFC.pruefen(d); GMIFC.flaechenListe(d, {}); }
// 8. Modell gespeichert, Bestandsaufnahme danach geändert (Raum gelöscht, Geschoss gelöscht)
{ const p = require('../fixtures/beispiel.json'), fl = GM.floorsFromBA(p), m = GM.modelDoc(p, fl, 4, null), p2 = JSON.parse(JSON.stringify(p)); p2.geschosse[1].raeume.pop(); p2.geschosse.splice(0, 1);
  const f2 = GM.floorsFromSaved(p2, m); assert.strictEqual(f2.length, 1); GMIFC.pruefen(GM.modelDoc(p2, f2, 4, null)); }
console.log('ok  Randfälle: leer, Sonderzeichen, Mini-/Schrägräume, unvollständige Daten, ' + 3 * 6 * 2 * 2 * 2 + ' Dachvarianten, Extremwerte, geänderte Bestandsaufnahme');
