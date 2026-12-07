/* Dach auf beliebigen rechtwinkligen Grundrissen: keine Überschneidung, keine Lücke, keine offene Stufe.
   Zufällige Umrisse aus Rasterzellen (L, T, U, Z, Kreuz, Treppen, versetzte Anbauten, schmale Streifen) und die Zufallshäuser,
   alle Dachformen, Dach auf der Decke und im Dachgeschoss. Geprüft wird
   1. jeder Grundrisspunkt unter dem Dach liegt unter genau einer Dachfläche (keine Doppellage, keine Durchdringung),
   2. die sichtbare Fläche ist dort die höchste der Dachteile, deren Zone den Punkt enthält (Hüllfläche),
   3. jeder Punkt im Haus hat Dach über sich, keine Lücke innerhalb der Zonen,
   4. kein Überstand eines Teils liegt über dem Haus eines anderen (Überstände nur außen),
   5. jede Stufe im Dach über dem Haus, die höher ist als die Dachdicke, schließt eine Wand (kalter Dachraum: ab Decke, Dachgeschoss: ab unterem Dach),
   6. Flächen sind eben, einfach (ohne Selbstschnitt), die Ebene aus allen Punkten (Newell) trifft sie,
   7. Dachfenster (zwei je Fläche, freie Lage): als passend gemeldete liegen ganz auf der Fläche und in der Dachebene,
   8. Dachwände haben die Wanddicke nach innen (in den Grundriss), 9. keine zwei Dachwände überlappen sich.
   node test/dachform_test.js [umrisse] [startwert] */
global.GM = require('../src/core.js'); const GMIFC = require('../src/ifc.js'), assert = require('assert'), fs = require('fs'), { baZufall } = require('../tools/ba_zufall.js'), { umriss, haus } = require('../tools/umriss_zufall.js');
const ANZ = +(process.argv[2] || 150), START = +(process.argv[3] || 1), t0 = Date.now();
const inP = (q, x, y) => { let c = false; for (let i = 0, j = q.length - 1; i < q.length; j = i++) { const [a, b] = q[i], [e, f] = q[j]; if ((b > y) !== (f > y) && x < (e - a) * (y - b) / (f - b) + a) c = !c; } return c; };
const zE = (e, x, y) => e.a * x + e.b * y + e.c;
// Abstand eines Punkts zum Rand eines Polygons (Koordinaten sind auf mm gerundet: Treffer näher als 1 mm am Rand zählen nicht)
const randAbst = (q, x, y) => Math.min(...q.map((a, i) => { const b = q[(i + 1) % q.length], dx = b[0] - a[0], dy = b[1] - a[1], L2 = dx * dx + dy * dy, s = L2 ? Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / L2)) : 0; return Math.hypot(a[0] + s * dx - x, a[1] + s * dy - y); }));
function pruef(doc, d, wo, U) { const DA = GM.dach(doc, d); if (!DA) return [wo + ': kein Dach']; const top = doc.geschosse.find(f => f.id === DA.geschoss), zDecke = (top.niveau_mm || 0) + (d.bezug === 'boden' ? 0 : top.geschossHoehe_mm || 2800); // Dachgeschoss: Stufen über dem unteren Dach schließen Dachwände
  const out = [], F = DA.flaechen, Z = DA.teile.flatMap(T => T.zonen), kern = DA.teile.flatMap(T => T.kern || [T.rect]), [c0, s0] = DA.dreh || [1, 0], ecken = Z.flatMap(z => [[z[0], z[1]], [z[2], z[1]], [z[2], z[3]], [z[0], z[3]]].map(([x, y]) => [x * c0 - y * s0, x * s0 + y * c0])), xs = ecken.map(q => q[0]), ys = ecken.map(q => q[1]), st = 113;
  const [dc, ds] = DA.dreh || [1, 0], imZ = (z, x, y) => { const xz = x * dc + y * ds, yz = -x * ds + y * dc; return xz > z[0] && xz < z[2] && yz > z[1] && yz < z[3]; }, // Zonen im gedrehten System
    env = (x, y) => DA.teile.reduce((m, T) => (T.zonen.some(z => imZ(z, x, y)) ? Math.max(m, Math.min(...T.ebenen.map(e => zE(e, x, y)))) : m), -Infinity);
  F.forEach((q, k) => { const e = DA.ebenen[k], fehl = Math.max(...q.map(c => Math.abs(zE(e, c[0], c[1]) - c[2]))); if (fehl > 2) out.push(wo + ': Fläche ' + k + ' nicht eben (' + Math.round(fehl) + ' mm)');
    // Punkte (auf mm gerundet) passen zur Ebene aus allen Punkten (Newell; IFC und Ansicht nehmen die Dachebene selbst)
    { const qm = q.map(c => [c[0] - q[0][0], c[1] - q[0][1], c[2] - q[0][2]]), n = qm.reduce((m, c, i) => { const d = qm[(i + 1) % qm.length]; return [m[0] + (c[1] - d[1]) * (c[2] + d[2]), m[1] + (c[2] - d[2]) * (c[0] + d[0]), m[2] + (c[0] - d[0]) * (c[1] + d[1])]; }, [0, 0, 0]), m = q.reduce((s2, c) => s2.map((v, j) => v + c[j] / q.length), [0, 0, 0]);
      const dev = Math.abs(n[2]) < 1e-9 ? Infinity : Math.max(...q.map(r => Math.abs(m[2] - (n[0] * (r[0] - m[0]) + n[1] * (r[1] - m[1])) / n[2] - r[2]))); if (dev > 12) out.push(wo + ': Fläche ' + k + ' Newell-Ebene weicht ' + (dev === Infinity ? '∞' : Math.round(dev)) + ' mm ab'); }
    for (let i = 0; i < q.length; i++) for (let j = i + 2; j < q.length; j++) { if (i === 0 && j === q.length - 1) continue; const p1 = q[i], p2 = q[i + 1], p3 = q[j], p4 = q[(j + 1) % q.length], d = (p2[0] - p1[0]) * (p4[1] - p3[1]) - (p2[1] - p1[1]) * (p4[0] - p3[0]); if (Math.abs(d) < 1e-9) continue;
      const s = ((p3[0] - p1[0]) * (p4[1] - p3[1]) - (p3[1] - p1[1]) * (p4[0] - p3[0])) / d, t = ((p3[0] - p1[0]) * (p2[1] - p1[1]) - (p3[1] - p1[1]) * (p2[0] - p1[0])) / d; if (s > 1e-6 && s < 1 - 1e-6 && t > 1e-6 && t < 1 - 1e-6) out.push(wo + ': Fläche ' + k + ' schneidet sich selbst'); } });
  let doppelt = 0, luecke = 0, ohne = 0, falsch = 0, ueber = 0, wo2 = '';
  for (let x = Math.min(...xs) + 17.3; x < Math.max(...xs); x += st) for (let y = Math.min(...ys) + 23.9; y < Math.max(...ys); y += st) {
    if (F.some(q => randAbst(q, x, y) < 1)) continue; const hits = F.map((q, k) => (inP(q, x, y) ? k : -1)).filter(k => k >= 0), ev = env(x, y), drin = U.some(u => inP(u, x, y));
    if (hits.length > 1) { doppelt++; if (!wo2) wo2 = ' (' + Math.round(x) + '/' + Math.round(y) + ' Flächen ' + hits.join(',') + ')'; } if (drin && !hits.length) ohne++; if (ev > -Infinity && !hits.length) luecke++;
    if (hits.length === 1 && ev > -Infinity && Math.abs(zE(DA.ebenen[hits[0]], x, y) - ev) > 2) falsch++;
    // Überstand (Zone außerhalb aller Kerne) über einem Kern eines anderen Teils? Zonen außer Kernen dürfen keinen Kern überdecken
    if (DA.teile.some(T => T.zonen.some(z => imZ(z, x, y) && !(T.kern || [T.rect]).some(K => K === z || (K[0] === z[0] && K[1] === z[1] && K[2] === z[2] && K[3] === z[3]))) && kern.some(K => imZ(K, x, y)))) ueber++; }
  if (doppelt) out.push(wo + ': ' + doppelt + ' Punkte unter zwei Flächen' + wo2); if (ohne) out.push(wo + ': ' + ohne + ' Punkte im Haus ohne Dach'); if (luecke) out.push(wo + ': ' + luecke + ' Punkte Lücke im Dach');
  if (falsch) out.push(wo + ': ' + falsch + ' Punkte nicht die höchste Fläche'); if (ueber) out.push(wo + ': ' + ueber + ' Punkte Überstand über dem Haus');
  { // offene Stufen über dem Haus (beide Dachräume)
    const vis = (x, y) => { for (let k = 0; k < F.length; k++) if (inP(F[k], x, y)) return zE(DA.ebenen[k], x, y); return null; };
    const wand = (x, y, z) => DA.waende.some(w => { const P = w.pts, a = P[0], b = P.reduce((m, q) => (Math.hypot(q[0] - a[0], q[1] - a[1]) > Math.hypot(m[0] - a[0], m[1] - a[1]) ? q : m), a); if (Math.hypot(b[0] - a[0], b[1] - a[1]) < 10) return false; const L = Math.hypot(b[0] - a[0], b[1] - a[1]), u = [(b[0] - a[0]) / L, (b[1] - a[1]) / L];
      if (Math.abs((x - a[0]) * u[1] - (y - a[1]) * u[0]) > 30) return false; return inP(P.map(q => [(q[0] - a[0]) * u[0] + (q[1] - a[1]) * u[1], q[2]]), (x - a[0]) * u[0] + (y - a[1]) * u[1], z); });
    let offen = 0, ort = ''; F.forEach((q, k) => q.forEach((A, i) => { const B = q[(i + 1) % q.length], L = Math.hypot(B[0] - A[0], B[1] - A[1]); if (L < 60) return; const nx = (B[1] - A[1]) / L, ny = -(B[0] - A[0]) / L, T = DA.teile.find(T => T.ebenen.includes(DA.ebenen[k]));
      for (let s = 30; s < L - 30; s += 150) { const x = A[0] + (B[0] - A[0]) * s / L, y = A[1] + (B[1] - A[1]) * s / L, z1 = zE(DA.ebenen[k], x, y), dz = z1 - Math.min(...T.ebenen.map(e => zE(e, x, y) - e.dz)); // Unterseite des Teils (konvex: tiefste versetzte Ebene)
        for (const sg of [1, -1]) { const xo = x + nx * sg * 6, yo = y + ny * sg * 6, xi = x - nx * sg * 6, yi = y - ny * sg * 6; if (inP(q, xo, yo)) continue; const z2 = vis(xo, yo); if (z2 == null || z1 - dz <= Math.max(z2, zDecke) + 10) continue; // darunter schließt die Außenwand des Geschosses
          if (!kern.some(K => imZ(K, xi, yi))) continue; if (d.bezug === 'boden' && U.some(u => randAbst(u, x, y) < 400)) continue; // Dachgeschoss: an der Außenwand schließt die Wand des Grundrisses bis unter das Dach
          if (!wand(x, y, (z1 - dz + Math.max(z2, zDecke)) / 2)) { offen++; if (!ort) ort = ' (' + Math.round(x) + '/' + Math.round(y) + ' z ' + Math.round(z2) + '…' + Math.round(z1) + ')'; } } } }));
    if (offen) out.push(wo + ': ' + offen + ' offene Stufen im Dach' + ort); }
  // 8. Dachwände: Wanddicke nach innen (Angabe innen senkrecht zur Wand, zeigt in den Grundriss; vorher Schwerpunkt aller Dachwände, bei mehrteiligen Dächern oft falsch)
  DA.waende.forEach((w, i) => { if (!w.innen) { out.push(wo + ': Dachwand ' + i + ' ohne Innenrichtung'); return; } const P = w.pts, a = P[0], b = P.reduce((m, q) => (Math.hypot(q[0] - a[0], q[1] - a[1]) > Math.hypot(m[0] - a[0], m[1] - a[1]) ? q : m), a), L = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (L > 10 && Math.abs((b[0] - a[0]) * w.innen[0] + (b[1] - a[1]) * w.innen[1]) / L > Math.max(1e-3, 2 / L)) /* Punkte auf mm gerundet */ out.push(wo + ': Dachwand ' + i + ' Innenrichtung nicht senkrecht zur Wand');
    const m = P.reduce((s2, q) => [s2[0] + q[0] / P.length, s2[1] + q[1] / P.length], [0, 0]), drin = (x, y) => U.some(u => inP(u, x, y)) || kern.some(K => imZ(K, x, y));
    if (!drin(m[0] + w.innen[0] * 100, m[1] + w.innen[1] * 100) && drin(m[0] - w.innen[0] * 100, m[1] - w.innen[1] * 100)) out.push(wo + ': Dachwand ' + i + ' (' + w.name + ') Dicke nach außen'); });
  // 9. keine doppelte Wandfläche: zwei Dachwände in derselben Ebene (gleiche Innenrichtung) überlappen sich nicht (Rasterprobe in der Wandebene)
  { const W = DA.waende.filter(w => w.innen).map(w => { const u = [-w.innen[1], w.innen[0]]; return { w, d: w.pts[0][0] * w.innen[0] + w.pts[0][1] * w.innen[1], q: w.pts.map(p => [p[0] * u[0] + p[1] * u[1], p[2]]) }; });
    for (let i = 0; i < W.length; i++) for (let j = i + 1; j < W.length; j++) { const A = W[i], B = W[j]; if (Math.abs(A.w.innen[0] - B.w.innen[0]) > 1e-4 || Math.abs(A.w.innen[1] - B.w.innen[1]) > 1e-4 || Math.abs(A.d - B.d) > 2) continue;
      const us = A.q.map(p => p[0]), zs = A.q.map(p => p[1]); let hit = 0; for (let x = Math.min(...us) + 13; x < Math.max(...us); x += 50) for (let z = Math.min(...zs) + 7; z < Math.max(...zs); z += 50) if (inP(A.q, x, z) && inP(B.q, x, z)) hit++;
      if (hit > 2) out.push(wo + ': Dachwände ' + i + ' und ' + j + ' überlappen (' + A.w.name + ')'); } }
  // Dachfenster auf jeder geneigten Fläche (freie Lage): passt eines, liegt es ganz auf der Fläche und überschneidet kein anderes
  const L = GM.dachFlaechenListe(DA, 0); if (L.length) { const DF = GM.dach(doc, { ...d, fenster: [...L, ...L].map(x => ({ flaeche: x.k, breite: 780, hoehe: 1180, unterkante: d.bezug === 'boden' ? 900 : 300, mitte: null })) });
    DF.fenster.filter(w => w.passt).forEach(w => { const q = DF.flaechen[w.flaeche], e = DF.ebenen[w.flaeche];
      if (!w.ecken.every(c => inP(q, c[0], c[1]))) out.push(wo + ': Dachfenster ' + w.nr + ' als passend gemeldet, liegt aber nicht auf Fläche ' + w.flaeche);
      if (w.ecken.some(c => Math.abs(zE(e, c[0], c[1]) - c[2]) > 2)) out.push(wo + ': Dachfenster ' + w.nr + ' nicht in der Dachebene');
      // Überschneidung (Trennachsen im Grundriss), nicht gemeldet
      const sep = (A, B) => [A, B].some(P => P.some((p, i) => { const r = P[(i + 1) % 4], nx = r[1] - p[1], ny = p[0] - r[0], pa = A.map(c => c[0] * nx + c[1] * ny), pb = B.map(c => c[0] * nx + c[1] * ny); return Math.max(...pa) <= Math.min(...pb) + 1 || Math.max(...pb) <= Math.min(...pa) + 1; }));
      if (!w.ueberlappt && DF.fenster.some(v => v.nr < w.nr && v.flaeche === w.flaeche && v.passt && !sep(v.ecken, w.ecken))) out.push(wo + ': Dachfenster ' + w.nr + ' überschneidet ein anderes (nicht gemeldet)'); }); }
  return out; }
if (require.main !== module) module.exports = { pruef }; else {
const formen = ['sattel', 'walm', 'pult', 'zelt'], befunde = []; let n = 0, mehr = 0;
for (let s = START; s < START + ANZ; s++) { const u = umriss(s); if (!u) continue; const wk = s % 4 === 3 ? ((s * 37) % 89 + 1) * Math.PI / 180 : 0; // jeder vierte Umriss schräg im Plan
  const g = haus(wk ? u.p.map(([x, y]) => [Math.round(x * Math.cos(wk) - y * Math.sin(wk)), Math.round(x * Math.sin(wk) + y * Math.cos(wk))]) : u.p);
  const doc = { geschosse: [{ id: 'eg', name: 'EG', ...g, niveau_mm: 0, geschossHoehe_mm: 2800 }] }, U = GM.umrisse(doc.geschosse[0]);
  for (const form of formen) for (const bezug of ['decke', 'boden']) { const d = { form, neigung: [25, 38, 45][s % 3], first: s % 2 ? 'lang' : 'quer', kniestock: bezug === 'boden' ? 600 : (s % 5 ? 0 : 400), ueberTraufe: [0, 400, 600][s % 3], ueberOrtgang: [0, 300][s % 2], dicke: 280, bezug };
    const DA = GM.dach(doc, d); n++; if (DA && DA.teile.length > 1) mehr++; befunde.push(...pruef(doc, d, 'Umriss ' + s + ' (' + u.p.length + ' Ecken) ' + form + '/' + bezug, U)); } }
// Zufallshäuser (Bestandsaufnahme) und Beispielhaus
const bsp = JSON.parse(fs.readFileSync(__dirname + '/../fixtures/beispiel.json', 'utf8'));
for (let s = 0; s <= Math.ceil(ANZ / 3); s++) { const p = s ? baZufall(s).p : bsp, fl = GM.floorsFromBA(p); fl.forEach(f => { f.g = GMIFC.einruecken(f.g); });
  for (const form of formen) for (const bezug of ['decke', 'boden']) { const d = { ...GM.dachStandard(p), form, bezug, neigung: 35, kniestock: bezug === 'boden' ? 700 : 0, gesetzt: true }, doc = GM.modelDoc(p, fl, 4, d), DA = GM.dach(doc, d); if (!DA) continue;
    const f = doc.geschosse.find(x => x.id === DA.geschoss), o = GM.stapeln(doc.geschosse.map(x => ({ id: x.id, name: x.name, lageFrei: x.lageFrei, g: x })))[f.id], U = GM.umrisse(f).map(q => q.map(c => [c[0] + o.dx, c[1] + o.dy]));
    n++; if (DA.teile.length > 1) mehr++; befunde.push(...pruef(doc, d, (s ? 'Zufall ' + s : 'Beispielhaus') + ' ' + form + '/' + bezug, U)); } }
console.log((befunde.length ? 'FEHLER ' : 'ok  ') + 'Dachformen: ' + n + ' Dächer (' + mehr + ' mehrteilig) ohne Überschneidung, Lücke, offene Stufe (' + ((Date.now() - t0) / 1000).toFixed(1) + ' s)' + (befunde.length ? '\n  ' + befunde.slice(0, +(process.env.N || 15)).join('\n  ') + (befunde.length > 15 ? '\n  … ' + befunde.length + ' Befunde' : '') : ''));
assert.strictEqual(befunde.length, 0);
}
