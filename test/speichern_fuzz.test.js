/* Speichern und Laden mit zufälligen Bearbeitungen (wie auf der Seite): Zufallsprojekte aus der Bestandsaufnahme (tools/ba_zufall.js),
   dann Wände ziehen, teilen, verlängern, einziehen, löschen, Angrenzung und Dicke ändern, Öffnungen setzen, ändern und löschen,
   Raumdaten und Wohneinheiten eintragen, Dach einstellen. Danach speichern (kompakt ohne Konturen, JSON) und laden:
   1. Wände und Knoten unverändert, 2. keine Öffnung geht verloren oder wandert, 3. Räume mit Namen, Nutzung, Temperatur, WE und Fläche gleich,
   4. Flächenliste und IFC gleich, 5. ein zweites Speichern und Laden ändert nichts mehr.
   Danach die Bestandsaufnahme ändern (Fenstermaß, Raumname, neues Fenster, gelöschtes Fenster, Raumgeometrie): Öffnungen und Raumdaten
   folgen, eigene Wände bleiben, nur das Geschoss mit geänderter Geometrie wird gemeldet (geoAlt).
   node test/speichern_fuzz.test.js [projekte] [startwert] [schritte] */
const assert = require('assert'); global.GM = require('../src/core.js'); const GMIFC = require('../src/ifc.js'), { baZufall } = require('../tools/ba_zufall.js');
const ANZ = +(process.argv[2] || 60), START = +(process.argv[3] || 1), SCHRITTE = +(process.argv[4] || 12), MODEL_VERSION = 4;
let seed = 1; const rnd = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; }, pick = a => a[Math.floor(rnd() * a.length)], ri = (a, b) => Math.round(a + rnd() * (b - a));
const J = x => JSON.stringify(x), kompakt = doc => ({ ...doc, geschosse: doc.geschosse.map(f => ({ ...f, raeume: f.raeume.map(({ kontur, ...r }) => r) })) });
const NUTZ = [['Wohnen', 20], ['Schlafen', 20], ['Kind', 20], ['Bad', 24], ['Flur', 15], ['Abstellraum', null]];

// wie die Seite: Änderung → Öffnungen in den Wandkörper, Raumdaten den neuen Räumen zuordnen
function aendern(f, fn) { const g2 = fn(f.g); if (!g2 || g2 === f.g) return false; f.g = GMIFC.einruecken(g2); f.meta = GM.roomsWithMeta(f.g, f.meta).map(r => GM.metaOf(r, f.meta)); return true; }
function raumdaten(f) { const rs = GM.roomsWithMeta(f.g, f.meta).map(r => GM.metaOf(r, f.meta)); if (!rs.length) return; const r = pick(rs);
  if (r.bestandsaufnahmeId) r.we = pick(['WE 1', 'WE 2', '']); // Name, Nutzung, Temperatur kommen aus der Bestandsaufnahme (auf der Seite gesperrt)
  else { const [n, t] = pick(NUTZ); Object.assign(r, pick([{ name: n + ' ' + ri(1, 9) }, { nutzung: n, temp: t }, { beheizt: pick(['ja', 'nein']) }, { we: pick(['WE 1', 'WE 2', '']) }, { temp: ri(15, 24) }])); }
  f.meta = rs; }
function schritt(f) { const g = f.g, ws = g.waende.filter(w => !GM.isHilf(w)), N = new Map(g.knoten.map(n => [n.id, n])); if (!ws.length) return 'leer';
  const w = pick(ws), L = Math.hypot(N.get(w.b).x - N.get(w.a).x, N.get(w.b).y - N.get(w.a).y), innen = ws.filter(x => !x.ext), oe = g.oeffnungen.filter(o => !o.geloescht);
  const ops = [
    ['Wand ziehen klein', () => GM.edit.moveWall(g, w.id, ri(-150, 150))], ['Wand ziehen groß', () => GM.edit.moveWall(g, w.id, pick([-1, 1]) * ri(300, 1200))],
    ['Knoten ziehen', () => { const n = pick(g.knoten); return GM.edit.moveNode(g, n.id, n.x + ri(-400, 400), n.y + ri(-400, 400)); }],
    ['Innenwand einziehen', () => { const a = N.get(w.a), b = N.get(w.b), t = 0.3 + rnd() * 0.4, p = [a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t], nx = -(b.y - a.y) / L, ny = (b.x - a.x) / L, s = pick([-1, 1]) * ri(1500, 4000);
      return GM.edit.addWall(g, p.map(Math.round), [Math.round(p[0] + nx * s), Math.round(p[1] + ny * s)], { t: 115, ts: 57.5, ext: false }); }],
    ['Innenwand löschen', () => innen.length ? GM.edit.deleteWall(g, pick(innen).id) : g], ['Wand teilen', () => GM.edit.splitWall(g, w.id, ri(100, L - 100))],
    ['Knoten zusammenführen', () => GM.edit.mergeNode(g, pick(g.knoten).id)], ['Wand verlängern', () => GM.edit.extendWall(g, w.id, pick([w.a, w.b]))],
    ['Angrenzung', () => GM.edit.setWall(g, w.id, { grenzt: pick(['erdreich', 'nachbar', 'unbeheizt', undefined]) })], ['Dicke', () => GM.edit.setWall(g, w.id, { t: pick([115, 175, 240, 365, 425]) })],
    ['Wandseite', () => GM.edit.flipWall(g, w.id)], ['Wandtyp', () => GM.edit.setWall(g, w.id, { ext: !w.ext })],
    ['Öffnung setzen', () => GM.edit.addOpening(g, w.id, ri(300, L - 300), { typ: pick(['fenster', 'innentuer', 'fenstertuer']), breite: ri(600, 1500), hoehe: ri(1000, 2100), brh: ri(0, 900) })],
    ['Öffnung ändern', () => oe.length ? GM.edit.setOpening(g, pick(oe).id, pick([{ breite: ri(500, 2000) }, { abstand: ri(0, 3000) }, { hoehe: ri(800, 2200) }, { brh: ri(0, 1000) }])) : g],
    ['Öffnung löschen', () => oe.length ? GM.edit.deleteOpening(g, pick(oe).id) : g]];
  const [name, fn] = pick(ops); aendern(f, fn); if (rnd() < 0.4) raumdaten(f); return name; }

function laden(p, txt) { const m = JSON.parse(txt), dach = m.dach && m.dach.gesetzt ? { ...GM.dachStandard(p), ...m.dach } : GM.dachStandard(p), fl = GM.floorsFromSaved(p, m); fl.forEach(f => { f.g = GMIFC.einruecken(f.g); }); return { fl, dach }; }
const speichern = (p, fl, dach) => J(kompakt(GM.modelDoc(p, fl, MODEL_VERSION, dach)));
const oeKey = g => (g.oeffnungen || []).map(o => o.geloescht ? 'x ' + o.ersetzt : [o.quelle ? 'q' + o.quelle : o.ersetzt ? 'r' + o.ersetzt : 'e' + o.id, o.wand, o.typ, o.abstand, o.breite, o.hoehe, o.brh].join(' ')).sort();
const raumKey = f => GM.roomsWithMeta(f.g, f.meta).map(r => [r.name, r.nutzung || '', r.temp ?? '', r.beheizt ?? '', r.we || '', r.bestandsaufnahmeId || '', r.flaeche_m2.toFixed(3)].join('|')).sort();
const ohneZeit = doc => ({ ...doc, geaendert: 0 });

let n = 0, ops = {}, gemeldet = 0; const t0 = Date.now();
for (let s = START; s < START + ANZ; s++) { seed = s * 7 + 3; const { p, info } = baZufall(s), wo0 = 'Zufall ' + s + ' (' + info.typ + ')';
  const fl = GM.floorsFromBA(p); fl.forEach(f => { f.g = GMIFC.einruecken(f.g); }); const voll = fl.filter(f => f.g.waende.length); if (!voll.length) continue;
  let dach = rnd() < 0.7 ? { ...GM.dachStandard(p), form: pick(['sattel', 'walm', 'pult', 'zelt', 'flach']), neigung: pick([25, 35, 45]), bezug: pick(['boden', 'decke']), kniestock: pick([0, 600, 1000]), gesetzt: true } : GM.dachStandard(p);
  const verlauf = []; for (let i = 0; i < SCHRITTE; i++) verlauf.push(schritt(pick(voll))); verlauf.forEach(o => { ops[o] = (ops[o] || 0) + 1; });
  const wo = wo0 + ' nach ' + verlauf.join(', ');
  // 1.–4. speichern und laden
  const txt = speichern(p, fl, dach), { fl: fl2, dach: dach2 } = laden(p, txt);
  assert.deepStrictEqual(dach2, dach, wo + ': Dach');
  for (const f of fl) { const h = fl2.find(x => x.id === f.id), w2 = wo + ', ' + f.name;
    assert.ok(!h.geoAlt, w2 + ': nach dem Laden als geändert gemeldet');
    assert.strictEqual(J(h.g.knoten), J(f.g.knoten), w2 + ': Knoten'); assert.strictEqual(J(h.g.waende), J(f.g.waende), w2 + ': Wände');
    assert.deepStrictEqual(oeKey(h.g), oeKey(f.g), w2 + ': Öffnungen'); assert.deepStrictEqual(raumKey(h), raumKey(f), w2 + ': Räume und Raumdaten'); }
  const d1 = ohneZeit(GM.modelDoc(p, fl, MODEL_VERSION, dach)), d2 = ohneZeit(GM.modelDoc(p, fl2, MODEL_VERSION, dach2));
  assert.strictEqual(J(GMIFC.flaechenListe(d2, {})), J(GMIFC.flaechenListe(d1, {})), wo + ': Flächenliste');
  const ifcN = d => GMIFC.exportIFC(d, { zeit: 0 }).replace(/'\d{4}-\d\d-\d\dT[\d:]+'/, "''").replace(/(IFCOWNERHISTORY\([^;]*,)\d+\);/, '$1 0);'); // ohne Zeitstempel
  assert.strictEqual(ifcN(d2), ifcN(d1), wo + ': IFC');
  // 5. zweites Speichern und Laden: nichts ändert sich mehr
  const txt2 = speichern(p, fl2, dach2), { fl: fl3 } = laden(p, txt2);
  assert.strictEqual(J(fl3.map(f => [f.g, f.meta])), J(fl2.map(f => [f.g, f.meta])), wo + ': zweites Speichern und Laden ändert das Modell');
  // Bestandsaufnahme ändern: Öffnungen und Raumdaten folgen, Wände bleiben, Geometrieänderung wird gemeldet
  const p2 = JSON.parse(J(p)), fz = p2.geschosse.filter(g => fl.find(f => f.id === g.id && f.g.waende.length) && g.raeume.length); if (!fz.length) { n++; continue; }
  const bf = pick(fz), r0 = pick(bf.raeume), segO = bf.raeume.flatMap(r => r.segs.flatMap(q => q.oeffnungen.map(o => ({ r, q, o }))));
  const ersetzt = new Set(fl.flatMap(f => f.g.oeffnungen.filter(o => o.ersetzt).map(o => o.ersetzt)));
  r0.name = 'Umbenannt ' + s; const fx = segO.find(x => x.o.typ === 'fenster' && !ersetzt.has(x.o.id)); if (fx) fx.o.b = Math.round((fx.o.b - 0.1) * 1000) / 1000;
  const weg = segO.find(x => x !== fx && !ersetzt.has(x.o.id)); if (weg) weg.q.oeffnungen = weg.q.oeffnungen.filter(o => o !== weg.o);
  const { fl: fl4 } = laden(p2, txt), h4 = fl4.find(f => f.id === bf.id), f1 = fl.find(f => f.id === bf.id);
  assert.ok(fl4.every(f => !f.geoAlt), wo + ': Bestandsaufnahme ohne Geometrieänderung als geändert gemeldet');
  for (const f of fl) { const h = fl4.find(x => x.id === f.id); assert.strictEqual(J(h.g.waende), J(f.g.waende), wo + ', ' + f.name + ': Wände nach Abgleich'); }
  if (GM.roomsWithMeta(f1.g, f1.meta).some(r => r.bestandsaufnahmeId === r0.id)) assert.ok(GM.roomsWithMeta(h4.g, h4.meta).some(r => r.name === 'Umbenannt ' + s), wo + ': neuer Raumname aus der Bestandsaufnahme');
  if (weg) assert.ok(!h4.g.oeffnungen.some(o => o.quelle === weg.o.id), wo + ': in der Bestandsaufnahme gelöschte Öffnung bleibt');
  if (fx) { const a = f1.g.oeffnungen.find(o => o.quelle === fx.o.id), b = h4.g.oeffnungen.find(o => o.quelle === fx.o.id);
    if (a) { assert.ok(b, wo + ': Fenster ' + fx.o.id + ' nach geändertem Maß verloren'); if (a.breite >= Math.round(fx.o.b * 1000) + 100 - 1) assert.ok(Math.abs(b.breite - Math.round(fx.o.b * 1000)) <= 1, wo + ': Fensterbreite ' + b.breite + ' statt ' + Math.round(fx.o.b * 1000)); } }
  for (const f of fl) if (f.id !== bf.id) assert.deepStrictEqual(oeKey(fl4.find(x => x.id === f.id).g), oeKey(f.g), wo + ', ' + f.name + ': Öffnungen anderer Geschosse');
  // Geometrie in der Bestandsaufnahme geändert: nur dieses Geschoss wird gemeldet, Wände bleiben bis „Wände neu übernehmen“
  const seg = pick(r0.segs); seg.len = Math.round((seg.len + 0.2) * 100) / 100; const { fl: fl5 } = laden(p2, txt);
  assert.ok(fl5.find(f => f.id === bf.id).geoAlt, wo + ': geänderte Geometrie nicht gemeldet'); assert.ok(fl5.filter(f => f.id !== bf.id).every(f => !f.geoAlt), wo + ': falsches Geschoss gemeldet'); gemeldet++;
  for (const f of fl) assert.strictEqual(J(fl5.find(x => x.id === f.id).g.waende), J(f.g.waende), wo + ': Wände ohne „Wände neu übernehmen“ geändert');
  n++; }
console.log('ok  Speichern/Laden: ' + n + ' Zufallsprojekte mit je ' + SCHRITTE + ' Bearbeitungen (' + Object.keys(ops).length + ' Arten), Abgleich mit geänderter Bestandsaufnahme, ' + gemeldet + '× Geometrieänderung gemeldet (' + ((Date.now() - t0) / 1000).toFixed(1) + ' s)');
