/* Dach über den Wänden: an keiner Außenwand des obersten Geschosses liegt die Dachhaut unter der Wandkrone und jede Außenwand hat Dach
   über sich (kalter Dachraum, alle Formen). Vorher stachen Wände durch das Dach: Zeltdach über Rechteck (flachere Seiten, bis 7 cm),
   kleine Versprünge im Umriss (Traufe auf der Mitte der Versprünge, bis 9 cm), schräge Ecken ohne Dach (353 von 800 Dächern).
   node test/dach_test.js [häuser] */
global.GM = require('../src/core.js'); const GMIFC = require('../src/ifc.js'), assert = require('assert'), fs = require('fs'), { baZufall } = require('../tools/ba_zufall.js');
const ANZ = +(process.argv[2] || 100);
const zAuf = (Q, x, y) => { if (!GM.inPoly([x, y], Q.map(q => [q[0], q[1]]))) return null; const [a, b, c] = Q, u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]], n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
  return Math.abs(n[2]) < 1e-9 ? null : a[2] - (n[0] * (x - a[0]) + n[1] * (y - a[1])) / n[2]; };
function befunde(p, fl, form) { const d = { ...GM.dachStandard(p), form, bezug: 'decke', neigung: 35, kniestock: 0, gesetzt: true }, doc = GM.modelDoc(p, fl, 4, d), DA = GM.dach(doc, d); if (!DA) return null;
  const f = doc.geschosse.find(x => x.id === DA.geschoss), o = GM.stapeln(doc.geschosse.map(x => ({ id: x.id, name: x.name, lageFrei: x.lageFrei, g: x })))[f.id], N = new Map(f.knoten.map(n => [n.id, n])), H = (f.niveau_mm || 0) + (f.geschossHoehe_mm || 2800), out = [];
  const haut = (x, y) => DA.flaechen.reduce((m, Q) => { const z = zAuf(Q, x, y); return z != null && (m == null || z > m) ? z : m; }, null);
  for (const w of f.waende.filter(w => w.ext && !GM.isHilf(w))) { const a = N.get(w.a), b = N.get(w.b), L = Math.hypot(b.x - a.x, b.y - a.y); if (L < 300) continue; const u = [(b.x - a.x) / L, (b.y - a.y) / L], sv = [-u[1], u[0]], ts = w.ts == null ? w.t / 2 : w.ts;
    for (const t of [0.15, 0.5, 0.85]) for (const off of [ts, ts - w.t]) { const x = a.x + u[0] * L * t + sv[0] * off + o.dx, y = a.y + u[1] * L * t + sv[1] * off + o.dy, z = haut(x, y) ?? haut(x + 1.3, y + 0.7) ?? haut(x - 0.9, y - 1.1); // Punkt genau auf einer Grat- oder Kehllinie (z. B. 45°-Ecke): daneben messen
      if (z == null) out.push(w.id + ' ohne Dach'); else if (H > z + 5) out.push(w.id + ' ' + Math.round(H - z) + ' mm durchs Dach'); } }
  return out; }
// Beispielhaus (kleine Versprünge, Anbauten): kein Befund
{ const p = JSON.parse(fs.readFileSync(__dirname + '/../fixtures/beispiel.json', 'utf8')), fl = GM.floorsFromBA(p); fl.forEach(f => { f.g = GMIFC.einruecken(f.g); });
  for (const form of ['sattel', 'walm', 'pult', 'zelt']) { const b = befunde(p, fl, form); assert.deepStrictEqual(b, [], 'Beispielhaus ' + form + ': ' + (b || []).slice(0, 3).join(', ')); } }
let n = 0, mit = 0; const bsp = [];
for (let s = 1; s <= ANZ; s++) { const { p, info } = baZufall(s), fl = GM.floorsFromBA(p); fl.forEach(f => { f.g = GMIFC.einruecken(f.g); });
  for (const form of ['sattel', 'walm', 'pult', 'zelt']) { const b = befunde(p, fl, form); if (!b) continue; n++; if (b.length) { mit++; if (bsp.length < 15) bsp.push('Zufall ' + s + ' ' + info.typ + ' ' + form + ': ' + b.slice(0, 2).join(', ')); } } }
console.log((!mit ? 'ok  ' : 'FEHLER ') + 'Dach über den Wänden: Beispielhaus ohne Befund, ' + n + ' Zufallsdächer, ' + mit + ' mit Befund' + (bsp.length ? '\n  ' + bsp.join('\n  ') : ''));
assert.strictEqual(mit, 0, 'Dächer mit Wänden durchs Dach oder ohne Dach: ' + mit + ' von ' + n); // früher bis 2 % geduldet (Messpunkte auf Gratlinien)
