/* Fuzz der Übernahme aus der Bestandsaufnahme: zufällige, plausible Projekte (tools/ba_zufall.js) → floorsFromBA → Modell.
   Saubere Daten: jeder Raum genau einmal und mit seiner Kennung, Kontur höchstens 31 mm (Fangradius) neben den Innenmaßen,
   Fläche passend, Wanddicken wie aufgenommen, alle Öffnungen in der richtigen Wandart und im Wandkörper, Angrenzungen an den
   Wänden, Geschosse übereinander gestellt, Prüfung ohne Warnung, Flächenliste mit den Außenseiten, IFC mit web-ifc lesbar.
   Mit Aufmaß-Rauschen (±15 mm): keine Ausnahme, jeder Raum genau einmal, Fläche auf 3 % genau, IFC ohne NaN.
   node test/ba_fuzz.test.js [anzahl] [startwert] [rauschen-anzahl] */
const assert = require('assert'); global.GM = require('../src/core.js'); const GMIFC = require('../src/ifc.js'), { baZufall } = require('../tools/ba_zufall.js');
const ANZ = +(process.argv[2] || 120), START = +(process.argv[3] || 1), RAUSCH = +(process.argv[4] ?? Math.round(ANZ / 3));
const NAN = /[,(=;]-?(NaN|undefined|Infinity)[,);\r]/;
const sd = (p, a, b) => { const d = [b[0] - a[0], b[1] - a[1]], L2 = d[0] * d[0] + d[1] * d[1] || 1, t = Math.max(0, Math.min(1, ((p[0] - a[0]) * d[0] + (p[1] - a[1]) * d[1]) / L2)); return Math.hypot(p[0] - a[0] - d[0] * t, p[1] - a[1] - d[1] * t); };
const rand = (p, q) => Math.min(...q.map((a, i) => sd(p, a, q[(i + 1) % q.length])));
const flaeche = P => { let s = 0; for (let i = 0; i < P.length; i++) { const a = P[i], b = P[(i + 1) % P.length]; s += a[0] * b[1] - b[0] * a[1]; } return Math.abs(s) / 2e6; };
const umfang = P => P.reduce((s, a, i) => s + Math.hypot(P[(i + 1) % P.length][0] - a[0], P[(i + 1) % P.length][1] - a[1]), 0) / 1000;
const RICHTUNG = { o: 'N', r: 'O', u: 'S', l: 'W' };
function graphGueltig(g, wo) { const N = new Map(g.knoten.map(n => [n.id, n])), kanten = new Set(); assert.strictEqual(N.size, g.knoten.length, wo + ': doppelte Knoten');
  for (const w of g.waende) { const a = N.get(w.a), b = N.get(w.b); assert.ok(a && b && w.a !== w.b, wo + ': Wand ' + w.id + ' ohne Knoten'); assert.ok(Number.isFinite(a.x + a.y + b.x + b.y), wo + ': Lage');
    assert.ok(Math.hypot(b.x - a.x, b.y - a.y) > 1, wo + ': Wand ohne Länge'); const k = [w.a, w.b].sort().join('|'); assert.ok(!kanten.has(k), wo + ': doppelte Wand ' + k); kanten.add(k);
    assert.ok(w.grenzt === undefined || (w.ext && ['erdreich', 'nachbar', 'unbeheizt'].includes(w.grenzt)), wo + ': Angrenzung an Innenwand'); } }
let n = 0, raeume = 0, oeff = 0, ifcs = []; const t0 = Date.now(), funde = {};
function fall(seed, rauschen) {
  const { p, info } = baZufall(seed, { rauschen }), wo0 = 'Startwert ' + seed + (rauschen ? ' mit Rauschen' : '') + ' (' + info.typ + ')';
  const fl = GM.floorsFromBA(p); fl.forEach(f => { f.g = GMIFC.einruecken(f.g); });
  for (const f of fl) { const wo = wo0 + ' ' + f.name, bf = p.geschosse.find(x => x.id === f.id), gi = info.geschosse[f.id], rs = GM.roomsWithMeta(f.g, f.meta); graphGueltig(f.g, wo);
    for (const q of bf.raeume) { const m = rs.filter(r => r.bestandsaufnahmeId === q.id); assert.strictEqual(m.length, 1, wo + ': „' + q.name + '“ ' + m.length + '× im Modell'); raeume++;
      const ba = GM.ptsOf(q).slice(0, -1).map(c => c.map(v => v * 1000)), soll = flaeche(ba), d = m[0].flaeche_m2 - soll;
      assert.strictEqual(m[0].name, q.name, wo + ': Name'); assert.strictEqual(m[0].beheizt, q.beheizt, wo + ': beheizt');
      if (rauschen) { assert.ok(Math.abs(d) <= Math.max(0.1, 0.03 * soll), wo + ': „' + q.name + '“ ' + m[0].flaeche_m2.toFixed(3) + ' statt ' + soll.toFixed(3) + ' m²'); continue; }
      const hd = Math.max(...m[0].kontur.map(c => rand(c, ba)), ...ba.map(c => rand(c, m[0].kontur)));
      assert.ok(hd <= 31, wo + ': Kontur von „' + q.name + '“ bis ' + hd.toFixed(1) + ' mm neben den Innenmaßen'); // Fangradius 30 mm: kleinere Versätze werden zusammengezogen
      assert.ok(Math.abs(d) <= umfang(ba) * 0.004 + 0.002, wo + ': „' + q.name + '“ ' + m[0].flaeche_m2.toFixed(3) + ' statt ' + soll.toFixed(3) + ' m²'); }
    assert.strictEqual(rs.filter(r => !r.bestandsaufnahmeId).length, 0, wo + ': Räume ohne Bestandsaufnahme');
    const N = new Map(f.g.knoten.map(x => [x.id, x])), E = GMIFC.wallEnds(f.g);
    if (!rauschen) for (const w of f.g.waende.filter(x => !GM.isHilf(x))) { const ok = w.ext ? [...info.awSeg].some(t => Math.abs(t - w.t) <= 1) : [...info.iw].some(t => Math.abs(t - w.t) <= 1); assert.ok(ok, wo + ': ' + (w.ext ? 'Außen' : 'Innen') + 'wand ' + w.t + ' mm'); }
    const nOe = bf.raeume.reduce((a, q) => a + q.segs.reduce((b, s) => b + s.oeffnungen.reduce((c, o) => c + Math.max(1, o.anz || 1), 0), 0), 0), os = f.g.oeffnungen.filter(o => !o.geloescht);
    assert.strictEqual(os.length, nOe, wo + ': Öffnungen ' + os.length + ' statt ' + nOe); oeff += nOe;
    for (const o of os) { const w = f.g.waende.find(x => x.id === o.wand); assert.ok(w && !GM.isHilf(w), wo + ': Öffnung ohne Wand'); assert.ok((o.typ === 'innentuer') === !w.ext, wo + ': ' + o.typ + ' in ' + (w.ext ? 'Außen' : 'Innen') + 'wand');
      const L = Math.hypot(N.get(w.b).x - N.get(w.a).x, N.get(w.b).y - N.get(w.a).y), e = E.get(w.id), x0 = e && !E.links.has(w.id) ? -e.a : 0, x1 = e && !E.links.has(w.id) ? L + e.b : L;
      assert.ok(o.abstand >= x0 - 1 && o.abstand + o.breite <= x1 + 1 && Number.isInteger(o.breite), wo + ': Öffnung außerhalb des Wandkörpers'); }
    // Angrenzung: Umrissseiten an Nachbargebäude / Erdreich / unbeheizt finden sich an den Wänden wieder
    for (const gz of ['nachbar', 'erdreich', 'unbeheizt']) if (gi.raeume.some(r => r.segs.some(s => s.seite && s.grenzt === gz))) assert.ok(f.g.waende.some(w => w.grenzt === gz), wo + ': keine Wand mit Angrenzung ' + gz); }
  // Geschosse gleicher Größe stehen übereinander (Bezug EG); jedes Geschoss liegt in der Bestandsaufnahme an anderer Stelle
  const st = GM.stapeln(fl.map(f => ({ id: f.id, name: f.name, g: f.g }))), box = f => { const xs = f.g.knoten.map(k => k.x + (st[f.id] || { dx: 0 }).dx), ys = f.g.knoten.map(k => k.y + (st[f.id] || { dy: 0 }).dy); return [(Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2]; };
  const abw = id => info.geschosse[id].raeume.some(r => r.segs.some(s => s.dicke)); // eigene Dicke einer Außenseite verschiebt den Umriss (die Bestandsaufnahme mittet ebenso nach außen)
  const eg = fl.find(f => f.id === 'eg'); if (!rauschen && eg && !abw('eg')) for (const f of fl) { const gi = info.geschosse[f.id]; if (gi.umriss.join() !== info.geschosse.eg.umriss.join() || abw(f.id)) continue; const a = box(eg), b = box(f);
    assert.ok(Math.hypot(a[0] - b[0], a[1] - b[1]) <= 2, wo0 + ' ' + f.name + ': nicht über dem EG (' + Math.round(a[0] - b[0]) + ', ' + Math.round(a[1] - b[1]) + ' mm)'); }
  // Prüfung, Flächenliste, Nacharbeit, IFC
  // kleine Überschneidungen (< 0,03 m²) an einspringenden Ecken mit Rücksprung: Wände um höchstens 15 mm zusammengezogen, selten (1 von 1500)
  const doc = GM.modelDoc(p, fl, 4, null), pr = GMIFC.pruefen(doc), warn = pr.filter(x => x.lv === 'warn' && !/^Wände überschneiden sich \(0,0[0-2]/.test(x.text));
  pr.forEach(x => { const k = x.lv + ': ' + x.text.replace(/[\d,.]+ m²/g, 'x m²').replace(/„[^“]*“/g, '„…“').slice(0, 80); funde[k] = (funde[k] || 0) + 1; });
  if (!rauschen) assert.deepStrictEqual(warn.map(x => (x.gname || '') + ': ' + x.text), [], wo0 + ': Prüfung warnt');
  const fl2 = GMIFC.flaechenListe(doc, {}); if (!rauschen) for (const f of fl) { const gi = info.geschosse[f.id];
    for (const gr of gi.raeume) { const row = fl2.find(r => r.baId === gr.id); assert.ok(row, wo0 + ': Raum fehlt in der Flächenliste');
      const sB = Object.values(row.boden).reduce((a, b) => a + b, 0), sD = Object.values(row.decke).reduce((a, b) => a + b, 0), fi = fl.indexOf(f);
      assert.ok(Math.abs(sB - row.flaeche_m2) < 0.02 && Math.abs(sD - row.flaeche_m2) < 0.02, wo0 + ' ' + f.name + ' ' + row.raum + ': Boden/Decke ' + sB.toFixed(2) + '/' + sD.toFixed(2) + ' statt ' + row.flaeche_m2.toFixed(2));
      if (fi === 0) assert.ok(Math.abs(row.boden.erdreich - row.flaeche_m2) < 0.02, wo0 + ' ' + row.raum + ': unterstes Geschoss nicht auf Erdreich');
      if (fi === fl.length - 1) assert.ok(Math.abs(row.decke.aussen - row.flaeche_m2) < 0.02, wo0 + ' ' + row.raum + ': oberstes Geschoss ohne Dach nicht unter Außenluft');
      const h = row.hoehe_m, summe = Object.values(row.aussenwand).reduce((a, b) => a + b, 0) + Object.values(row.oeffnungen).reduce((a, b) => a + b, 0) + row.erdreich_m2 + row.nachbar_m2 + row.unbeheizt_m2 + row.oeffnungen_innen_m2;
      const umr = gr.segs.filter(s => s.seite).reduce((a, s) => a + s.len, 0), um = gr.segs.reduce((a, s) => a + s.len, 0), wo = wo0 + ' ' + f.name + ' ' + row.raum;
      assert.ok(summe >= umr * h - 0.05 && summe <= um * h + 0.05, wo + ': Außenfläche ' + summe.toFixed(2) + ' (Umriss ' + (umr * h).toFixed(2) + ', Umfang ' + (um * h).toFixed(2) + ')');
      const bq = p.geschosse.find(x => x.id === f.id).raeume.find(x => x.id === gr.id), oeA = i => bq.segs[i].oeffnungen.reduce((a, o) => a + o.b * o.h * Math.max(1, o.anz || 1), 0);
      for (const gz of ['nachbar', 'erdreich', 'unbeheizt']) { const ii = gr.segs.map((s, i) => i).filter(i => gr.segs[i].seite && gr.segs[i].grenzt === gz), soll = ii.reduce((a, i) => a + gr.segs[i].len * h - oeA(i), 0);
        assert.ok(row[gz + '_m2'] >= soll - 0.05, wo + ': ' + gz + ' ' + row[gz + '_m2'].toFixed(2) + ' statt ' + soll.toFixed(2)); }
      if (info.nord === 0) for (const s of gr.segs.filter(x => x.seite && x.seite !== 's' && x.grenzt === 'aussen')) { const R = RICHTUNG[s.seite]; const L = gr.segs.filter(x => x.seite === s.seite && x.grenzt === 'aussen').reduce((a, x) => a + x.len, 0);
        assert.ok(row.aussenwand[R] + row.oeffnungen[R] >= L * h - 0.05, wo + ': Richtung ' + R + ' ' + (row.aussenwand[R] + row.oeffnungen[R]).toFixed(2) + ' statt ≥ ' + (L * h).toFixed(2)); } } }
  const nt = GMIFC.nacharbeitText(doc, {}), csv = GMIFC.flaechenCSV(doc, {}); assert.ok(!/NaN|undefined/.test(nt + csv), wo0 + ': NaN in Nacharbeit/CSV');
  for (const dach of [null, GM.dachStandard(p)]) { const t = GMIFC.exportIFC({ ...doc, dach }, { zeit: 0 }); assert.ok(!NAN.test(t), wo0 + ': IFC mit NaN'); if (seed % 4 === 0 && dach) ifcs.push([wo0, t]); }
  n++; }
// Startwerte, an denen am 05.12.2026 Fehler gefunden und behoben wurden (laufen immer mit): L-Raum ohne Zuordnung (3), Tür am
// falschen Nachbarn (17), Spitze in der Raumkontur (138), überlappende Wandstücke bei 30 mm Versatz (2140, 1345, 2006),
// Rücksprung am Wandende (1489, 2456, 1460, 1551), einspringende Ecke (1159, 1228), mit Rauschen zusammengefallene Räume (1054, 1077)
const REGRESSION = [[3, false], [17, false], [138, false], [2140, false], [1345, false], [2006, false], [1489, false], [2456, false], [1460, false], [1551, false], [1159, false], [1228, false], [1054, true], [1077, true]];
const SAMMELN = process.argv.includes('--sammeln'), fehler = []; // --sammeln: alle Startwerte durchlaufen, Befunde auflisten
const lauf = (s, r) => { if (!SAMMELN) return fall(s, r); try { fall(s, r); } catch (e) { fehler.push(e.message.split('\n')[0]); } };
for (let s = START; s < START + ANZ; s++) lauf(s, false);
for (let s = START; s < START + RAUSCH; s++) lauf(s, true);
for (const [s, r] of REGRESSION) if (!(s >= START && s < START + (r ? RAUSCH : ANZ))) lauf(s, r);
if (SAMMELN) { fehler.forEach(x => console.log('  ✗ ' + x)); console.log(fehler.length + ' Befunde'); if (fehler.length) process.exitCode = 1; }
(async () => { const WebIFC = require('/tmp/nm/node_modules/web-ifc/web-ifc-api-node.js'), api = new WebIFC.IfcAPI(); await api.Init();
  for (const [wo, t] of ifcs) { const id = api.OpenModel(new Uint8Array(Buffer.from(t))); let m = 0; api.StreamAllMeshes(id, () => { m++; }); assert.ok(m > 0, wo + ': IFC ohne Geometrie'); api.CloseModel(id); }
  console.log('ok  Bestandsaufnahme-Fuzz: ' + n + ' Projekte (' + ANZ + ' sauber, ' + RAUSCH + ' mit Aufmaß-Rauschen), ' + raeume + ' Räume, ' + oeff + ' Öffnungen, ' + ifcs.length + ' IFC mit web-ifc gelesen, ' + ((Date.now() - t0) / 1000).toFixed(1) + ' s');
  if (process.argv.includes('--funde')) console.log(funde); })().catch(e => { console.error(e); process.exit(1); });
