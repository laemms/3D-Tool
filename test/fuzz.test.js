/* Fuzz-Test des Kerns: zufällige Bearbeitungsfolgen auf allen Testhäusern und dem Beispielhaus (feste Startwerte, wiederholbar).
   Nach jedem Schritt: gültiger Graph (Knoten vorhanden, keine Nulllängen, keine doppelten Kanten), Öffnungen in ihrer Wand,
   Räume, Prüfung, Flächenliste, Dach und IFC ohne Ausnahme, Außenumriss ohne Selbstschnitt; IFC stichprobenweise mit web-ifc gelesen.
   node test/fuzz.test.js [schritte] [startwert] */
const assert = require('assert'); global.GM = require('../src/core.js'); const GMIFC = require('../src/ifc.js'), { haeuser } = require('../tools/testhaeuser.js');
const SCHRITTE = +(process.argv[2] || 400), SEED0 = +(process.argv[3] || 1);
let seed = SEED0; const rnd = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; }, pick = a => a[Math.floor(rnd() * a.length)], ri = (a, b) => Math.round(a + rnd() * (b - a));
// Außenumriss (Deckenprofil im IFC, Dachgrundriss) ohne echte Kreuzung zweier nicht benachbarter Kanten
const selbstschnitt = u => { const cr = (o, p, q) => (p[0] - o[0]) * (q[1] - o[1]) - (p[1] - o[1]) * (q[0] - o[0]); for (let i = 0; i < u.length; i++) for (let j = i + 2; j < u.length; j++) { if (i === 0 && j === u.length - 1) continue; const a = u[i], b = u[(i + 1) % u.length], c = u[j], d = u[(j + 1) % u.length]; if (cr(c, d, a) * cr(c, d, b) < 0 && cr(a, b, c) * cr(a, b, d) < 0) return i + '/' + j; } return null; };
function pruefeGraph(g, wo, koerper) { const E = koerper ? GMIFC.wallEnds(g) : null; // nach einruecken: Öffnungen im Wandkörper (an Stößen gekürzt oder über den Knoten hinaus)
  const N = new Map(g.knoten.map(n => [n.id, n])), kanten = new Set();
  assert.strictEqual(N.size, g.knoten.length, wo + ': doppelte Knoten-IDs');
  for (const n of g.knoten) assert.ok(Number.isFinite(n.x) && Number.isFinite(n.y), wo + ': Knoten ohne Lage');
  for (const w of g.waende) { const a = N.get(w.a), b = N.get(w.b); assert.ok(a && b, wo + ': Wand ' + w.id + ' ohne Knoten'); assert.ok(w.a !== w.b, wo + ': Wand mit gleichem Anfang und Ende');
    assert.ok(Math.hypot(b.x - a.x, b.y - a.y) > 1, wo + ': Wand ohne Länge'); assert.ok(w.grenzt === undefined || (w.ext && ['erdreich', 'nachbar', 'unbeheizt'].includes(w.grenzt)), wo + ': Angrenzung ' + w.grenzt + ' an ' + (w.ext ? 'Außen' : 'Innen') + 'wand'); assert.ok(w.t > 0 && Number.isFinite(w.ts), wo + ': Wanddicke'); const k = [w.a, w.b].sort().join('|'); assert.ok(!kanten.has(k), wo + ': doppelte Wand'); kanten.add(k); }
  const W = new Map(g.waende.map(w => [w.id, w]));
  for (const o of g.oeffnungen) { if (o.geloescht) continue; const w = W.get(o.wand); assert.ok(w, wo + ': Öffnung ' + o.id + ' ohne Wand'); const a = N.get(w.a), b = N.get(w.b), L = Math.hypot(b.x - a.x, b.y - a.y);
    if (!E) { assert.ok(o.breite > 0 && Number.isInteger(o.breite), wo + ': Öffnungsbreite ' + o.breite); continue; } const e = E.get(w.id), x0 = e && !E.links.has(w.id) ? -e.a : 0, x1 = e && !E.links.has(w.id) ? L + e.b : L; assert.ok(o.breite > 0 && Number.isInteger(o.breite) && o.abstand >= x0 - 1 && o.abstand + o.breite <= x1 + 1, wo + ': Öffnung ' + o.id + ' ragt aus dem Wandkörper (' + o.abstand + '+' + o.breite + ' außerhalb ' + Math.round(x0) + '…' + Math.round(x1) + ')'); }
}
function schritt(g) { // eine zufällige Bearbeitung
  const ws = g.waende.filter(w => !GM.isHilf(w)), N = new Map(g.knoten.map(n => [n.id, n])), xs = g.knoten.map(n => n.x), ys = g.knoten.map(n => n.y);
  const x0 = xs.length ? Math.min(...xs) : 0, x1 = xs.length ? Math.max(...xs) : 8000, y0 = ys.length ? Math.min(...ys) : 0, y1 = ys.length ? Math.max(...ys) : 6000, P = () => [ri(x0 - 1000, x1 + 1000), ri(y0 - 1000, y1 + 1000)];
  const w = ws.length ? pick(ws) : null, L = w ? Math.hypot(N.get(w.b).x - N.get(w.a).x, N.get(w.b).y - N.get(w.a).y) : 0, op = [
    ['addWall', () => { const a = P(), b = rnd() < 0.6 ? (rnd() < 0.5 ? [a[0] + ri(-5000, 5000), a[1]] : [a[0], a[1] + ri(-5000, 5000)]) : P(); return GM.edit.addWall(g, a, b, rnd() < 0.5 ? { t: 365, ts: 0, ext: true } : { t: 115, ts: 57, ext: false }); }],
    ['deleteWall', () => w ? GM.edit.deleteWall(g, w.id) : g], ['moveNode', () => { if (!g.knoten.length) return g; const n = pick(g.knoten); return GM.edit.moveNode(g, n.id, n.x + ri(-800, 800), n.y + ri(-800, 800)); }],
    ['setWall', () => w ? GM.edit.setWall(g, w.id, pick([{ t: ri(50, 500) }, { ext: !w.ext }, { ts: 0 }, { grenzt: pick(['erdreich', 'nachbar', 'unbeheizt', undefined, 'falsch']) }])) : g], ['flipWall', () => w ? GM.edit.flipWall(g, w.id) : g],
    ['addOpening', () => w ? GM.edit.addOpening(g, w.id, ri(0, L), { typ: pick(['fenster', 'innentuer', 'aussentuer', 'fenstertuer', 'wohnungstuer']), breite: ri(300, 3000), hoehe: ri(500, 2300), brh: ri(0, 1200) }) : g],
    ['setOpening', () => { const o = g.oeffnungen.filter(x => !x.geloescht); if (!o.length) return g; const x = pick(o); return GM.edit.setOpening(g, x.id, pick([{ abstand: ri(-500, 8000) }, { breite: ri(100, 6000) }, { typ: 'fenster' }])); }],
    ['deleteOpening', () => { const o = g.oeffnungen.filter(x => !x.geloescht); return o.length ? GM.edit.deleteOpening(g, pick(o).id) : g; }],
    ['splitWall', () => w ? GM.edit.splitWall(g, w.id, ri(-100, L + 100)) : g], ['mergeNode', () => g.knoten.length ? GM.edit.mergeNode(g, pick(g.knoten).id) : g],
    ['extendWall', () => w ? GM.edit.extendWall(g, w.id, pick([w.a, w.b])) : g], ['moveWall', () => w ? GM.edit.moveWall(g, w.id, ri(-1500, 1500)) : g],
    ['deleteMany', () => GM.edit.deleteMany(g, ws.filter(() => rnd() < 0.15).map(x => x.id), g.oeffnungen.filter(() => rnd() < 0.2).map(x => x.id))]];
  const [name, fn] = pick(op); return [name, fn()];
}
let n = 0, ifcGeprueft = 0; const start = Date.now(), ifcs = [];
const faelle = Object.entries(haeuser).map(([k, mk]) => [k, mk()]); { const p = require('../fixtures/beispiel.json'), fl = GM.floorsFromBA(p); faelle.push(['Beispielhaus', { ...GM.modelDoc(p, fl, 4, GM.dachStandard(p)) }]); }
// zusätzlich Zufallsprojekte aus der Bestandsaufnahme (L-Räume, Schrägecke, Doppelhaushälfte mit Nachbarwand, L-förmiges Haus)
for (const z of [7, 138, 2140]) { const { p } = require('../tools/ba_zufall.js').baZufall(z), fl = GM.floorsFromBA(p); fl.forEach(f => { f.g = GMIFC.einruecken(f.g); }); faelle.push(['Zufall ' + z, GM.modelDoc(p, fl, 4, GM.dachStandard(p))]); }
for (const [name, doc0] of faelle) {
  const doc = JSON.parse(JSON.stringify(doc0)), fi = doc.geschosse.findIndex(f => f.waende.length > 4), f = doc.geschosse[fi];
  let g = { knoten: f.knoten, waende: f.waende, oeffnungen: f.oeffnungen }, meta = f.raeume; const verlauf = [];
  for (let i = 0; i < SCHRITTE / faelle.length; i++) { const [op, g2] = schritt(g); verlauf.push(op); const wo = name + ' Schritt ' + i + ' (' + op + ', Startwert ' + SEED0 + ')';
    try { assert.ok(g2 && Array.isArray(g2.waende), wo + ': kein Graph'); pruefeGraph(g2, wo); g = g2; meta = GM.roomsWithMeta(g, meta).map(r => ({ name: r.name, nutzung: r.nutzung, beheizt: r.beheizt, temp: r.temp, we: r.we, mitte: r.mitte }));
      g = GMIFC.einruecken(g); pruefeGraph(g, wo + ' nach einruecken', true);
      doc.geschosse[fi] = { ...f, knoten: g.knoten, waende: g.waende, oeffnungen: g.oeffnungen, raeume: meta };
      GMIFC.pruefen(doc); GMIFC.flaechenListe(doc, {}); GM.dach(doc, doc.dach || { form: 'sattel', neigung: 35 }); GM.nodeCaps(g); GM.umrisse(g).forEach(u => { const X = selbstschnitt(u); assert.ok(!X, wo + ': Außenumriss schneidet sich selbst (Kanten ' + X + ')'); });
      if (i % 25 === 24) { const t = GMIFC.exportIFC(doc, { zeit: 0 }); assert.ok(t.startsWith('ISO-10303-21;') && !/[,(=]-?(NaN|undefined|Infinity)[,)]/.test(t), wo + ': IFC enthält NaN/undefined'); if (process.env.FUZZ_IFC_DIR) require('fs').writeFileSync(process.env.FUZZ_IFC_DIR + '/f' + SEED0 + '_' + n + '.ifc', t); ifcs.push([wo, t, doc.geschosse.reduce((a, x) => a + x.waende.filter(w => !GM.isHilf(w)).length, 0)]); }
      n++; } catch (e) { console.error('FEHLER ' + wo + '\n  letzte Schritte: ' + verlauf.slice(-6).join(', ')); throw e; } } }
(async () => { const WebIFC = require('/tmp/nm/node_modules/web-ifc/web-ifc-api-node.js'), api = new WebIFC.IfcAPI(); await api.Init();
  for (const [wo, t, nw] of ifcs) { const id = api.OpenModel(new Uint8Array(Buffer.from(t))); let m = 0; api.StreamAllMeshes(id, () => { m++; }); assert.ok(m > 0 || nw === 0, wo + ': IFC ohne Geometrie (' + nw + ' Wände)'); api.CloseModel(id); ifcGeprueft++; }
  console.log('ok  Fuzz: ' + n + ' Bearbeitungen auf ' + faelle.length + ' Häusern, ' + ifcGeprueft + ' IFC mit web-ifc gelesen, ' + ((Date.now() - start) / 1000).toFixed(1) + ' s'); })().catch(e => { console.error(e); process.exit(1); });
