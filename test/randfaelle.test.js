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
{ const d = haeuser.Testhaus_B_Erker_Schraeg(); d.dach = { ...d.dach, form: 'flach', bezug: 'boden', neigung: 3, kniestock: 0 }; assert.ok(GMIFC.pruefen(d).some(x => x.lv === 'warn' && /unter dem Dach (höchstens|keine)/.test(x.text)), 'Flachdach ab Boden ohne Kniestock: Warnung'); }
// 7. Extremwerte im Dach: Neigung 0/89°, Überstand 0, Dicke 0
for (const [k, v] of [['neigung', 0], ['neigung', 89], ['ueberTraufe', 0], ['dicke', 0], ['kniestock', 4000]]) { const d = haeuser.Testhaus_A_Mehrgeschoss(); d.dach = { ...d.dach, [k]: v }; const t = GMIFC.exportIFC(d, { zeit: 0 }); assert.ok(!NAN.test(t), 'Dach ' + k + '=' + v + ': NaN'); GMIFC.pruefen(d); GMIFC.flaechenListe(d, {}); }
// 8. Modell gespeichert, Bestandsaufnahme danach geändert (Raum gelöscht, Geschoss gelöscht)
{ const p = require('../fixtures/beispiel.json'), fl = GM.floorsFromBA(p), m = GM.modelDoc(p, fl, 4, null), p2 = JSON.parse(JSON.stringify(p)); p2.geschosse[1].raeume.pop(); p2.geschosse.splice(0, 1);
  const f2 = GM.floorsFromSaved(p2, m); assert.strictEqual(f2.length, 1); GMIFC.pruefen(GM.modelDoc(p2, f2, 4, null)); }
// 9. Angrenzung: Doppelhaushälfte (Wand an Nachbargebäude), Kellerwand an Erdreich, Wand an unbeheizten Bereich ohne Nachbarraum
{ const fen = [{ id: 'f1', typ: 'fenster', b: 1.2, h: 1.3, bruest: 0.9 }];
  const eg = G('eg', 'EG', [R('r1', 'Wohnen', 0, 0, [[0, 6, 'aussen', fen], [90, 5, 'nachbar'], [180, 6, 'aussen'], [270, 5, 'unbeheizt']])]);
  const kg = G('kg', 'KG', [R('k1', 'Hobby', 0, 0, [[0, 6, 'erdreich'], [90, 5, 'erdreich'], [180, 6, 'erdreich'], [270, 5, 'erdreich']], { temp: 20 })], { okff: -2.6 });
  const p = P([kg, eg], { bauteile: [] }), { fl, doc, ifc, csv } = alles(p, null, 'Angrenzung');
  const w = fl.find(f => f.id === 'eg').g.waende.filter(x => !GM.isHilf(x));
  assert.strictEqual(w.length, 4, 'Angrenzung: vier Wände'); assert.ok(w.every(x => x.ext), 'Angrenzung: Wand an Nachbargebäude/unbeheizt ist Außenwand (nicht 11,5 cm Innenwand)');
  assert.deepStrictEqual(w.map(x => x.grenzt || 'aussen').sort(), ['aussen', 'aussen', 'nachbar', 'unbeheizt'], 'Angrenzung bleibt an der Wand');
  assert.ok(w.every(x => x.t > 200), 'Angrenzung: Wanddicke wie Außenwand');
  const kw = fl.find(f => f.id === 'kg').g.waende.filter(x => !GM.isHilf(x)); assert.ok(kw.every(x => x.ext && x.grenzt === 'erdreich'), 'Kellerwände an Erdreich');
  // IFC: IsExternal bleibt wahr, Angrenzung als Eigenschaft
  assert.ok(/'Angrenzung',\$,IFCLABEL\('Nachbargeb\\X2\\00E4\\X0\\ude'\)/.test(ifc), 'IFC: Angrenzung Nachbargebäude'); assert.ok(/IFCLABEL\('Erdreich'\)/.test(ifc) && /IFCLABEL\('Au\\X2\\00DF\\X0\\enluft'\)/.test(ifc), 'IFC: Erdreich/Außenluft');
  // Flächenliste: nur Außenluft nach Richtung, Rest in eigenen Spalten
  const l = GMIFC.flaechenListe(doc, {}), wo = l.find(r => r.raum === 'Wohnen'), hb = l.find(r => r.raum === 'Hobby'), sumAW = r => Object.values(r.aussenwand).reduce((a, b) => a + b, 0) + Object.values(r.oeffnungen).reduce((a, b) => a + b, 0);
  assert.ok(wo.nachbar_m2 > 10 && wo.unbeheizt_m2 > 10 && wo.erdreich_m2 === 0, 'Flächenliste: Nachbar/unbeheizt ' + wo.nachbar_m2 + '/' + wo.unbeheizt_m2);
  assert.ok(Math.abs(wo.nachbar_m2 - wo.unbeheizt_m2) < 0.01, 'Flächenliste: gleich lange Wände gleich groß');
  assert.ok(hb.erdreich_m2 > 40 && sumAW(hb) === 0, 'Flächenliste: Kellerwände nur unter Erdreich, nicht nach Richtung');
  assert.ok(Object.values(wo.oeffnungen).reduce((a, b) => a + b, 0) > 1.5, 'Flächenliste: Fenster in der Außenluft-Wand');
  const kopf = csv.split('\r\n')[0]; assert.ok(/Wand an Erdreich m²";"Wand an Nachbargebäude m²";"Wand an unbeheizt m²"/.test(kopf), 'CSV: Spalten Angrenzung');
  const n = GMIFC.nacharbeit(doc, {}).find(a => /Angrenzung/.test(a.titel)); assert.ok(n && n.punkte.some(x => /Nachbargebäude/.test(x)) && n.punkte.some(x => /Erdreich/.test(x)), 'Nacharbeit: Angrenzung');
  // Bearbeiten: Angrenzung ändern, zur Innenwand machen löscht sie
  const g = fl.find(f => f.id === 'eg').g, wn = g.waende.find(x => x.grenzt === 'nachbar');
  let h = GM.edit.setWall(g, wn.id, { grenzt: 'erdreich' }); assert.strictEqual(h.waende.find(x => x.id === wn.id).grenzt, 'erdreich');
  h = GM.edit.setWall(h, wn.id, { grenzt: undefined }); assert.ok(!('grenzt' in h.waende.find(x => x.id === wn.id)), 'Außenluft: keine Angrenzung');
  h = GM.edit.setWall(GM.edit.setWall(g, wn.id, { ext: false }), wn.id, {}); assert.ok(!h.waende.find(x => x.id === wn.id).grenzt, 'Innenwand ohne Angrenzung');
  assert.ok(!/'Angrenzung'/.test(GMIFC.exportIFC(GM.modelDoc(p, [{ ...fl[1], g: GM.edit.setWall(g, wn.id, { ext: false }) }], 4, null), { zeit: 0 }).split('\n').filter(x => /Nachbargeb/.test(x)).join('')), 'Innenwand: keine Angrenzung in IFC');
  // Speichern/Laden erhält die Angrenzung
  const m = GM.modelDoc(p, fl, 4, null), f2 = GM.floorsFromSaved(p, JSON.parse(JSON.stringify(m))); assert.ok(f2.find(f => f.id === 'eg').g.waende.some(x => x.grenzt === 'nachbar'), 'Laden: Angrenzung erhalten');
  // älterer Stand ohne Angrenzung: wird beim Laden an Außenwänden nachgetragen, Innenwände bleiben; nach dem Speichern nicht noch einmal
  const alt = JSON.parse(JSON.stringify(m)); alt.geschosse.forEach(g => { delete g.angrenzung; g.waende.forEach(w => delete w.grenzt); });
  const f3 = GM.floorsFromSaved(p, alt); assert.deepStrictEqual(f3.flatMap(f => f.g.waende.map(w => w.grenzt || '')), f2.flatMap(f => f.g.waende.map(w => w.grenzt || '')), 'Angrenzung nachgetragen');
  const alt2 = JSON.parse(JSON.stringify(alt)), ew = alt2.geschosse.find(g => g.id === 'eg').waende.find(w => w.id === wn.id); ew.ext = false; ew.t = 115;
  assert.ok(!GM.floorsFromSaved(p, alt2).find(f => f.id === 'eg').g.waende.find(w => w.id === wn.id).grenzt, 'Innenwand bekommt keine Angrenzung');
  const neu = JSON.parse(JSON.stringify(m)); neu.geschosse.find(g => g.id === 'eg').waende.find(w => w.id === wn.id).grenzt = undefined;
  assert.ok(!GM.floorsFromSaved(p, JSON.parse(JSON.stringify(neu))).find(f => f.id === 'eg').g.waende.find(w => w.id === wn.id).grenzt, 'bewusst auf Außenluft gestellt bleibt Außenluft'); }
// 10. Boden und Decke nach Angrenzung: Keller unter einem Raum, Obergeschoss nur über diesem Raum, Satteldach auf der OG-Decke
{ const kg = G('kg', 'KG', [rechteck('k1', 'Keller', 0, 0, 4, 5, { beheizt: 'nein' })], { geschossHoehe: 2.5, hoehe: 2.2 }), eg = G('eg', 'EG', [rechteck('e1', 'Wohnen', 0, 0, 4, 5, { temp: 20 }), rechteck('e2', 'Küche', 4.115, 0, 3.885, 5, { temp: 20 })]),
    og = G('og', 'OG', [rechteck('o1', 'Kind', 0, 0, 4, 5, { temp: 20 })]), p = P([kg, eg, og]), fl = GM.floorsFromBA(p), da = { ...GM.dachStandard(p), form: 'sattel', bezug: 'decke' };
  const l = GMIFC.flaechenListe(GM.modelDoc(p, fl, 4, da), {}), R = n => l.find(r => r.raum === n), nah = (a, b, wo) => assert.ok(Math.abs(a - b) < 0.02, wo + ': ' + a.toFixed(3) + ' statt ' + b);
  nah(R('Keller').boden.erdreich, 20, 'Keller auf Erdreich'); nah(R('Keller').decke.raum, 20, 'Keller unter Wohnen');
  nah(R('Wohnen').boden.unbeheizt, 20, 'Wohnen über Keller'); nah(R('Wohnen').decke.raum, 20, 'Wohnen unter Kind');
  nah(R('Küche').boden.erdreich, R('Küche').flaeche_m2, 'Küche auf Erdreich (nicht unterkellert, auch der Streifen über der Kellerwand)'); nah(R('Küche').decke.aussen, R('Küche').flaeche_m2, 'Küche unter Flachdach (kein OG darüber)');
  nah(R('Kind').boden.raum, 20, 'Kind über Wohnen'); nah(R('Kind').decke.unbeheizt, 20, 'Kind unter unbeheiztem Dachraum');
  const l2 = GMIFC.flaechenListe(GM.modelDoc(p, fl, 4, { ...da, bezug: 'boden' }), {}); nah(l2.find(r => r.raum === 'Kind').decke.aussen, 20, 'ausgebautes Dach: Decke ist Dach');
  for (const r of l) { nah(Object.values(r.boden).reduce((a, b) => a + b, 0), r.flaeche_m2, r.raum + ' Boden vollständig'); nah(Object.values(r.decke).reduce((a, b) => a + b, 0), r.flaeche_m2, r.raum + ' Decke vollständig'); }
  // Angabe der Bestandsaufnahme geht vor (Boden über Durchfahrt, Decke zu beheiztem Dachraum)
  const p3 = JSON.parse(JSON.stringify(p)); p3.geschosse[1].raeume[1].boden = { grenzt: 'aussen', bauteilId: '' }; p3.geschosse[2].raeume[0].decke = { grenzt: 'raum', bauteilId: '' };
  const l3 = GMIFC.flaechenListe(GM.modelDoc(p3, GM.floorsFromBA(p3), 4, da), {}); nah(l3.find(r => r.raum === 'Küche').boden.aussen, l3.find(r => r.raum === 'Küche').flaeche_m2, 'Boden laut Bestandsaufnahme Außenluft'); nah(l3.find(r => r.raum === 'Kind').decke.raum, 20, 'Decke laut Bestandsaufnahme beheizt');
  const csv = GMIFC.flaechenCSV(GM.modelDoc(p, fl, 4, da), {}); assert.ok(/"Boden an Erdreich m²";"Boden über unbeheizt m²";"Boden über Außenluft m²";"Decke unter unbeheizt m²";"Decke an Außenluft\/Dach m²"/.test(csv.split('\r\n')[0]), 'CSV: Boden/Decke'); }
// Engstelle: zwei Wandenden 14 cm auseinander, die 24er/11,5er Wände schließen die Lücke → zwei Räume mit einfacher Kontur, Prüfung sagt es;
// schmaler Streifen und kleines Dreieck zwischen dicken Wänden → kein Raum (vorher Kontur außerhalb der Achsfläche, Räume überlappten im IFC)
{ const W = (a, b, t, ext) => ({ a, b, t, ts: t / 2, ext: !!ext }), einfach = Q => { for (let i = 0; i < Q.length; i++) for (let j = i + 2; j < Q.length; j++) { if (i === 0 && j === Q.length - 1) continue; const [a, b, c, d] = [Q[i], Q[i + 1], Q[j], Q[(j + 1) % Q.length]], den = (b[0] - a[0]) * (d[1] - c[1]) - (b[1] - a[1]) * (d[0] - c[0]); if (!den) continue; const t = ((c[0] - a[0]) * (d[1] - c[1]) - (c[1] - a[1]) * (d[0] - c[0])) / den, u = ((c[0] - a[0]) * (b[1] - a[1]) - (c[1] - a[1]) * (b[0] - a[0])) / den; if (t > 1e-6 && t < 1 - 1e-6 && u > 1e-6 && u < 1 - 1e-6) return false; } return true; };
  const g = GM.buildGraph([W([0, 0], [6000, 0], 365, 1), W([6000, 0], [6000, 4000], 365, 1), W([6000, 4000], [0, 4000], 365, 1), W([0, 4000], [0, 0], 365, 1), W([3000, 0], [3000, 1930], 240), W([3000, 2070], [3000, 4000], 240), W([0, 1930], [3000, 1930], 240), W([3000, 2070], [6000, 2070], 240)]);
  const rs = GM.rooms(g); assert.ok(rs.every(r => einfach(r.kontur)), 'Engstelle: Kontur schneidet sich selbst'); const eng = rs.filter(r => r.engstelle); assert.strictEqual(eng.length, 2, 'Engstelle: zwei getrennte Räume statt ' + eng.length);
  const summe = rs.reduce((x, r) => x + r.flaeche_m2, 0); assert.ok(Math.abs(summe - (6 - 0.365) * (4 - 0.365) + 0.24 * (3 + 1.93 + 2 + 1.93) / 1) < 1.5, 'Engstelle: Gesamtfläche ' + summe);
  const doc = GM.modelDoc(P([]), [{ id: 'eg', name: 'EG', g, meta: [] }], 4, null); assert.ok(GMIFC.pruefen(doc).some(x => /schmale Lücke/.test(x.text)), 'Engstelle: Prüfung meldet die Lücke nicht');
  const g2 = GM.buildGraph([W([0, 0], [5000, 0], 365, 1), W([5000, 0], [5000, 3000], 365, 1), W([5000, 3000], [0, 3000], 365, 1), W([0, 3000], [0, 0], 365, 1), W([0, 1500], [5000, 1500], 240), W([0, 1700], [5000, 1700], 240)]);
  assert.strictEqual(GM.rooms(g2).length, 2, 'Streifen zwischen dicken Wänden als Raum gezählt'); }
console.log('ok  Randfälle: leer, Sonderzeichen, Mini-/Schrägräume, Engstelle, unvollständige Daten, ' + 3 * 6 * 2 * 2 * 2 + ' Dachvarianten, Extremwerte, geänderte Bestandsaufnahme, Angrenzung, Boden/Decke');
