/* Bestandsaufnahme-Projekt + gespeichertes Modell aus einem Testhaus, für den Leistungstest der Seite: node tools/perf_fixture.js Testhaus_D_MFH20 */
global.GM = require('../src/core.js'); const { haeuser } = require('./testhaeuser.js');
const name = process.argv[2] || 'Testhaus_D_MFH20';
if (/^BA_MFH/.test(name)) { const { baMfh } = require('./ba_mfh.js'), [b, o] = name === 'BA_MFH24_lang' ? [2, 2] : [1, 4]; process.stdout.write(JSON.stringify({ projekt: baMfh(b, o), modell: null })); process.exit(0); }
const d = haeuser[name]();
const projekt = { id: d.id, name: d.name, objekt: { ...d.objekt, kunde: 'Test', ort: 'Test' }, bauteile: [], geaendert: 1,
  geschosse: d.geschosse.map(f => ({ id: f.id, name: f.name, geschossHoehe: f.geschossHoehe_mm / 1000, hoehe: f.lichteHoehe_mm / 1000, fb: (f.fussboden_mm || 0) / 10, okff: f.niveau_mm / 1000, nivFix: f.name === 'KG', raeume: [] })) };
const modell = { id: d.id, version: 4, geaendert: 1, dach: { ...d.dach, gesetzt: true },
  geschosse: d.geschosse.map(f => ({ id: f.id, name: f.name, knoten: f.knoten, waende: f.waende, oeffnungen: f.oeffnungen.map(o => ({ ...o, eigen: true })),
    raeume: GM.roomsWithMeta(f, f.raeume).map(r => ({ name: r.name, nutzung: r.nutzung, beheizt: r.beheizt ?? null, temp: r.temp ?? null, we: process.env.OHNE_WE ? '' : r.we, mitte: r.mitte })) })) };
process.stdout.write(JSON.stringify({ projekt, modell }));
