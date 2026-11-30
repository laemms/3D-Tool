/* Abwärtskompatibilität: gespeicherte Modelle früherer Programmstände (fixtures/alt/beispiel_<stand>.json, erzeugt mit dem
   jeweiligen Kern aus dem Beispielhaus plus Innenwand und umbenanntem Raum, Dach 40°) laden mit dem aktuellen Stand wie die Seite:
   Nutzeränderungen bleiben erhalten, Räume, Dach, Prüfung, Flächenliste und IFC laufen. */
const assert = require('assert'), fs = require('fs'); global.GM = require('../src/core.js'); const GMIFC = require('../src/ifc.js');
const p = require('../fixtures/beispiel.json'), dir = __dirname + '/../fixtures/alt/', dateien = fs.readdirSync(dir).filter(f => f.endsWith('.json')).sort();
assert.ok(dateien.length >= 5, 'alte Modelle fehlen');
for (const d of dateien) { const alt = JSON.parse(fs.readFileSync(dir + d, 'utf8')), wo = d.replace('.json', '');
  const fl = GM.floorsFromSaved(p, alt).map(f => ({ ...f, g: GMIFC.einruecken(f.g) })), eg = fl.find(f => f.name === 'EG'), N = new Map(eg.g.knoten.map(n => [n.id, n]));
  assert.ok(eg.g.waende.some(w => { const a = N.get(w.a), b = N.get(w.b); return a.x === 2000 && b.x === 2000 && w.t === 115; }), wo + ': eigene Innenwand fehlt');
  const rs = fl.flatMap(f => GM.roomsWithMeta(f.g, f.meta)); assert.ok(!rs.some(r => / neu$/.test(r.name)) && rs.some(r => r.name === 'Wohnen / Essen'), wo + ': Raumname aus der Bestandsaufnahme ist führend'); // Umbenennen von BA-Räumen ist seit 30.11. gesperrt
  assert.ok(rs.length >= 5, wo + ': Räume ' + rs.length);
  const dach = alt.dach && alt.dach.gesetzt ? { ...GM.dachStandard(p), ...alt.dach } : GM.dachStandard(p); if (alt.dach) assert.strictEqual(dach.neigung, 40, wo + ': Dachneigung');
  const doc = GM.modelDoc(p, fl, 4, dach); GMIFC.pruefen(doc); GMIFC.flaechenListe(doc, {}); GMIFC.nacharbeit(doc, {});
  const ifc = GMIFC.exportIFC(doc, { zeit: 0 }); assert.ok(ifc.includes('IFCWALLSTANDARDCASE') && !/[,(=]-?(NaN|undefined|Infinity)[,)]/.test(ifc), wo + ': IFC');
  // erneut speichern (kompakt, ohne Konturen) und laden: gleiche Räume
  const neu = JSON.parse(JSON.stringify({ ...doc, geschosse: doc.geschosse.map(f => ({ ...f, raeume: f.raeume.map(({ kontur, ...r }) => r) })) })), fl2 = GM.floorsFromSaved(p, neu);
  assert.deepStrictEqual(fl2.flatMap(f => GM.roomsWithMeta(f.g, f.meta).map(r => r.name + ' ' + r.flaeche_m2.toFixed(2))).sort(), rs.map(r => r.name + ' ' + r.flaeche_m2.toFixed(2)).sort(), wo + ': Speichern und Laden ändert Räume'); }
console.log('ok  Abwärtskompatibilität: ' + dateien.length + ' gespeicherte Modelle früherer Stände (' + dateien.map(d => d.slice(9, 16)).join(', ') + ')');
