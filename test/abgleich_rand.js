/* Testdaten für abgleich_test.py: Beispielhaus, im EG grenzt eine Außenwand an ein Nachbargebäude; Modell im Stand vor Dez. 2026
   (diese Wand als 11,5-cm-Innenwand gespeichert). Gibt { p, m } als JSON aus. */
global.GM = require('../src/core.js'); const p = JSON.parse(JSON.stringify(require('../fixtures/beispiel.json')));
const eg = p.geschosse.find(g => g.name === 'EG'), r = eg.raeume.find(x => (x.segs || []).some(s => s.grenzt === 'aussen' && !(s.oeffnungen || []).length));
r.segs.find(s => s.grenzt === 'aussen' && !(s.oeffnungen || []).length).grenzt = 'nachbar';
const fl = GM.floorsFromBA(p), m = GM.modelDoc(p, fl, 4, null), g = m.geschosse.find(x => x.id === eg.id), w = g.waende.find(x => x.grenzt === 'nachbar');
if (!w) throw new Error('keine Wand an Nachbargebäude'); w.ext = false; w.t = 115; w.ts = 57.5; delete w.grenzt;
process.stdout.write(JSON.stringify({ p, m, wand: w.id }));
