/* Zufällige Bearbeitungen wie auf der Seite (für Fuzz-Tests): Wände ziehen, teilen, verlängern, einziehen, löschen, Angrenzung,
   Dicke, Seite und Art ändern, Öffnungen setzen, ändern und löschen, Raumdaten und Wohneinheiten eintragen.
   const { schritt, aendern, raumdaten } = require('./zufall_bearbeiten.js').bearbeiter(rnd); schritt(floor) → Name der Bearbeitung
   (floor = { g, meta } wie auf der Seite; braucht global.GM) */
const GMIFC = require('../src/ifc.js');
function bearbeiter(rnd) {
  const pick = a => a[Math.floor(rnd() * a.length)], ri = (a, b) => Math.round(a + rnd() * (b - a));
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
  return { schritt, aendern, raumdaten };
}
module.exports = { bearbeiter };
