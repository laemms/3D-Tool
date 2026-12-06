/* Zufällige, plausible Projekte im Format der Bestandsaufnahme (eigene Testdaten, wiederholbar über den Startwert).
   Grundriss: Rechteck W × T (Innenmaße), rekursiv geteilt (Innenwände 11,5/17,5/24 cm als Spalt zwischen den Räumen),
   wahlweise Eckraum entfernt (L-förmiges Haus), Ecke abgeschrägt (45°), zwei Räume zu einem L-Raum zusammengelegt (Wand entfällt).
   Außenseiten: Außenluft, im Keller Erdreich, bei Doppelhaushälfte eine Seite Nachbargebäude, bei Wohnung im MFH Seiten an
   Nachbarwohnung / unbeheiztes Treppenhaus. Fenster, Fenstertüren, Haustür, Innentüren (je Wand einmal), Geschosse
   gegeneinander verschoben (die Bestandsaufnahme legt jedes Geschoss frei an). Mit { rauschen: true } liegen Räume und Maße bis
   ±15 mm daneben (echtes Aufmaß). Rückgabe { p, info } – info beschreibt den Aufbau für die Prüfungen in test/ba_fuzz.test.js.
   node tools/ba_zufall.js [startwert] > projekt.json */
function rng(seed) { let a = (seed * 2654435761) >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const NAMEN = [['Wohnen', 'Wohnen', 20], ['Schlafen', 'Schlafen', 20], ['Kind', 'Kinderzimmer', 20], ['Bad', 'Bad', 24], ['WC', 'WC', 20], ['Flur', 'Flur', 15], ['Küche', 'Küche', 20], ['Arbeiten', 'Büro', 20], ['Abstellraum', 'Abstellraum', 15], ['Gast', 'Gästezimmer', 20], ['Ankleide', 'Ankleide', 20], ['Diele', 'Flur', 15]];
const KELLER = [['Keller', 'Keller', null, 'nein'], ['Heizraum', 'Heizraum', null, 'nein'], ['Waschküche', 'Waschküche', null, 'nein'], ['Vorrat', 'Keller', null, 'nein'], ['Hobby', 'Hobbyraum', 18, 'ja']];

// doppelte und auf einer Geraden liegende Eckpunkte entfernen (wiederholt, bis nichts mehr wegfällt)
function bereinigen(poly) { let P = poly.slice(), ch = true;
  while (ch && P.length > 3) { ch = false; for (let i = 0; i < P.length; i++) { const a = P[(i + P.length - 1) % P.length], q = P[i], b = P[(i + 1) % P.length];
    if ((q[0] === a[0] && q[1] === a[1]) || (q[0] - a[0]) * (b[1] - q[1]) - (q[1] - a[1]) * (b[0] - q[0]) === 0) { P.splice(i, 1); ch = true; break; } } }
  return P; }
function baZufall(seed, opt = {}) {
  const R = rng(seed), rnd = () => R(), ri = (a, b, s = 10) => Math.round((a + rnd() * (b - a)) / s) * s, pick = a => a[Math.floor(rnd() * a.length)], chance = q => rnd() < q;
  const typ = opt.typ || pick(['efh', 'efh', 'efh', 'dhh', 'dhh', 'wohnung']), MIN = 1000;
  const W = ri(5000, 15000), T = ri(5000, 12000), AW = pick([240, 300, 365, 365, 425, 490]), nord = chance(0.5) ? 0 : ri(0, 359, 1);
  const info = { typ, W, T, AW, nord, geschosse: {}, iw: new Set(), awSeg: new Set([AW]), seed };
  const nachbarSeite = typ === 'dhh' ? pick(['l', 'r']) : null; // Doppelhaushälfte: ganze Seite an Nachbargebäude
  const wohnungSeiten = typ === 'wohnung' ? { nachbar: pick(['l', 'r', 'o']), unbeheizt: pick(['u']) } : null;
  const gs = typ === 'wohnung' ? ['eg'] : [...(chance(0.5) ? ['kg'] : []), 'eg', ...(chance(0.6) ? ['og1'] : []), ...(chance(0.25) ? ['og2'] : [])];
  if (!gs.includes('og1')) { const i = gs.indexOf('og2'); if (i >= 0) gs.splice(i, 1); }
  const staffel = gs.length > 1 && gs[gs.length - 1].startsWith('og') && chance(0.15) ? gs[gs.length - 1] : null;
  let rid = 0; const uid = () => 'z' + seed + '_' + (++rid);
  const geschosse = gs.map(gid => {
    // Umriss dieses Geschosses (Staffelgeschoss kleiner, am Bezug ausgerichtet; die Bestandsaufnahme richtet nur gleich große aus)
    let X0 = 0, Y0 = 0, X1 = W, Y1 = T; if (gid === staffel) { X0 = ri(800, Math.max(800, W / 4)); Y0 = 0; X1 = W; Y1 = T - ri(800, Math.max(800, T / 4)); }
    const nZiel = gid === 'kg' ? ri(2, 6, 1) : ri(3, 13, 1); let rooms = [{ x0: X0, y0: Y0, x1: X1, y1: Y1 }];
    for (let k = 0; k < 60 && rooms.length < nZiel; k++) {
      const cs = rooms.filter(r => r.x1 - r.x0 >= 2 * MIN + 240 || r.y1 - r.y0 >= 2 * MIN + 240); if (!cs.length) break;
      const tot = cs.reduce((s, r) => s + (r.x1 - r.x0) * (r.y1 - r.y0), 0); let z = rnd() * tot, r = cs[0]; for (const c of cs) { z -= (c.x1 - c.x0) * (c.y1 - c.y0); if (z <= 0) { r = c; break; } }
      const w = r.x1 - r.x0, h = r.y1 - r.y0, t = pick([115, 115, 115, 115, 175, 240]), vOk = w >= 2 * MIN + t, hOk = h >= 2 * MIN + t; if (!vOk && !hOk) continue;
      const senk = vOk && (!hOk || (w > h ? chance(0.75) : chance(0.25))); info.iw.add(t);
      const [A, B] = senk ? (c => [{ ...r, x1: c }, { ...r, x0: c + t }])(r.x0 + ri(MIN, w - MIN - t)) : (c => [{ ...r, y1: c }, { ...r, y0: c + t }])(r.y0 + ri(MIN, h - MIN - t));
      rooms.splice(rooms.indexOf(r), 1, A, B); }
    rooms = rooms.map(r => ({ ...r, poly: [[r.x0, r.y0], [r.x1, r.y0], [r.x1, r.y1], [r.x0, r.y1]], rechteck: true }));
    const aussen = r => [r.y0 === Y0, r.x1 === X1, r.y1 === Y1, r.x0 === X0]; // o, r, u, l auf dem Umriss
    // Eckraum entfernen → L-förmiges Haus (Wände zum entfernten Raum werden Außenwände)
    let entfernt = null; if (rooms.length >= 3 && gid !== 'kg' && typ !== 'wohnung' && chance(0.3)) { const ecken = rooms.filter(r => { const a = aussen(r); return (a[0] || a[2]) && (a[1] || a[3]) && !(a[0] && a[2]) && !(a[1] && a[3]); });
      if (ecken.length) { entfernt = pick(ecken); rooms = rooms.filter(r => r !== entfernt); } }
    // Ecke abschrägen (45°, Erker-/Schrägwand)
    let schraeg = 0; if (chance(0.25)) { const ecken = rooms.filter(r => { const a = aussen(r); return ((a[0] || a[2]) && (a[1] || a[3])) && Math.min(r.x1 - r.x0, r.y1 - r.y0) >= 1700; });
      if (ecken.length) { const r = pick(ecken), a = aussen(r), c = ri(400, Math.min(1100, Math.min(r.x1 - r.x0, r.y1 - r.y0) - 1200)); schraeg = c;
        const P = r.poly, ix = a[0] ? (a[3] ? 0 : 1) : (a[1] ? 2 : 3); // Ecke: 0 = oben links, 1 = oben rechts, 2 = unten rechts, 3 = unten links
        const p = P[ix], prev = P[(ix + 3) % 4], next = P[(ix + 1) % 4], to = (q, d) => { const L = Math.hypot(q[0] - p[0], q[1] - p[1]); return [p[0] + (q[0] - p[0]) / L * d, p[1] + (q[1] - p[1]) / L * d]; };
        r.poly = [...P.slice(0, ix), to(prev, c), to(next, c), ...P.slice(ix + 1)]; r.rechteck = false; r.schraeg = c; } }
    // zwei Räume zum L-Raum zusammenlegen (Wand dazwischen entfällt): B liegt mit einer ganzen Seite an einem Teil der Seite von A
    let lRaum = 0; if (chance(0.3)) for (let k = 0; k < 2; k++) { const ps = [];
      for (const A of rooms) for (const B of rooms) { if (A === B || !A.rechteck || !B.rechteck) continue;
        const gx = B.x0 - A.x1, gy = B.y0 - A.y1;
        if (gx > 0 && gx <= 240 && B.y0 >= A.y0 && B.y1 <= A.y1 && (B.y0 > A.y0 || B.y1 < A.y1)) ps.push([A, B, 'x', gx]);
        if (gy > 0 && gy <= 240 && B.x0 >= A.x0 && B.x1 <= A.x1 && (B.x0 > A.x0 || B.x1 < A.x1)) ps.push([A, B, 'y', gy]); }
      if (!ps.length) break; const [A, B, ax] = pick(ps);
      const poly = ax === 'x' ? [[A.x0, A.y0], [A.x1, A.y0], [A.x1, B.y0], [B.x1, B.y0], [B.x1, B.y1], [A.x1, B.y1], [A.x1, A.y1], [A.x0, A.y1]]
        : [[A.x0, A.y0], [A.x1, A.y0], [A.x1, A.y1], [B.x1, A.y1], [B.x1, B.y1], [B.x0, B.y1], [B.x0, A.y1], [A.x0, A.y1]];
      const clean = bereinigen(poly);
      rooms = rooms.filter(r => r !== A && r !== B); rooms.push({ x0: Math.min(A.x0, B.x0), y0: Math.min(A.y0, B.y0), x1: Math.max(A.x1, B.x1), y1: Math.max(A.y1, B.y1), poly: clean, rechteck: false, lRaum: true }); lRaum++; }
    // Räume im Format der Bestandsaufnahme
    const versatz = gid === 'eg' || gid === staffel ? [0, 0] : [ri(-20000, 20000), ri(-20000, 20000)]; // jedes Geschoss frei gelegt
    const raeume = rooms.map((r, i) => {
      const P = r.poly, n = P.length, [nm, nu, tp, bh] = gid === 'kg' ? pick(KELLER) : [...pick(NAMEN), 'ja'];
      const name = (i === 0 && gid === 'eg' ? 'Diele' : nm) + (rooms.filter((x, k) => k < i).length && chance(0.3) ? ' ' + (i + 1) : '');
      const segs = P.map((a, k) => { const b = P[(k + 1) % n], L = Math.hypot(b[0] - a[0], b[1] - a[1]), dir = ((Math.round(Math.atan2(b[1] - a[1], b[0] - a[0]) * 180 / Math.PI) % 360) + 360) % 360;
        // liegt die Seite auf dem Umriss des Geschosses (oder ist sie die Schräge)? sonst Nachbar oder entfernter Raum
        const seite = a[1] === Y0 && b[1] === Y0 ? 'o' : a[0] === X1 && b[0] === X1 ? 'r' : a[1] === Y1 && b[1] === Y1 ? 'u' : a[0] === X0 && b[0] === X0 ? 'l' : dir % 90 ? 's' : null;
        let ov = null; const nb = seite ? null : rooms.find(o => o !== r && o.poly.some((q, j) => { const q2 = o.poly[(j + 1) % o.poly.length]; const par = (b[0] - a[0]) * (q2[1] - q[1]) - (b[1] - a[1]) * (q2[0] - q[0]) === 0; if (!par) return false;
          const d = a[0] === b[0] ? Math.abs(q[0] - a[0]) : Math.abs(q[1] - a[1]); if (!(d > 0 && d <= 240)) return false; const [u0, u1] = a[0] === b[0] ? [Math.min(a[1], b[1]), Math.max(a[1], b[1])] : [Math.min(a[0], b[0]), Math.max(a[0], b[0])], [v0, v1] = a[0] === b[0] ? [Math.min(q[1], q2[1]), Math.max(q[1], q2[1])] : [Math.min(q[0], q2[0]), Math.max(q[0], q2[0])];
          if (Math.min(u1, v1) - Math.max(u0, v0) <= 100) return false; const k0 = a[0] === b[0] ? a[1] : a[0], sg = (a[0] === b[0] ? b[1] - a[1] : b[0] - a[0]) > 0 ? 1 : -1, e0 = (Math.max(u0, v0) - k0) * sg, e1 = (Math.min(u1, v1) - k0) * sg; ov = [Math.min(e0, e1) / 1000, Math.max(e0, e1) / 1000]; return true; }));
        // Seite ohne Nachbar und nicht auf dem Umriss: zum entfernten Eckraum hin außen, sonst Rücksprung eines L-Raums an einem
        // Wandende (innen; die Bestandsaufnahme setzt dort „Außenluft“ vor, der Nutzer stellt auf „beheizter Raum“)
        const no = [(b[1] - a[1]) / (L || 1), -(b[0] - a[0]) / (L || 1)], pm = [(a[0] + b[0]) / 2 + no[0] * 300, (a[1] + b[1]) / 2 + no[1] * 300];
        const zumEntfernten = entfernt && pm[0] > entfernt.x0 - 250 && pm[0] < entfernt.x1 + 250 && pm[1] > entfernt.y0 - 250 && pm[1] < entfernt.y1 + 250;
        let grenzt = nb ? 'raum' : seite || zumEntfernten ? 'aussen' : 'raum'; if (seite && gid === 'kg' && chance(0.85)) grenzt = 'erdreich';
        if (seite && seite === nachbarSeite && gid !== staffel) grenzt = 'nachbar'; if (wohnungSeiten && seite === wohnungSeiten.nachbar) grenzt = 'nachbar'; if (wohnungSeiten && seite === wohnungSeiten.unbeheizt) grenzt = 'unbeheizt';
        const s = { dir, len: L / 1000, grenzt, nachbarId: '', bauteilId: '', auto: true, oeffnungen: [], _seite: seite, _nb: nb, _ov: ov };
        if (seite && grenzt === 'aussen' && chance(0.08)) { s.dicke = pick([24, 30, 36.5, 49]); info.awSeg.add(s.dicke * 10); }
        return s; });
      return { id: uid(), name, nutzung: nu, temp: tp, beheizt: bh, heizart: '', hoehe: chance(0.1) ? (ri(2300, 2700) / 1000) : null, x: (P[0][0] + versatz[0]) / 1000, y: (P[0][1] + versatz[1]) / 1000,
        segs, boden: { grenzt: '', bauteilId: '' }, decke: { grenzt: '', bauteilId: '' }, hk: [], fbh: {}, fotos: [], notiz: '', _r: r }; });
    // Nachbar-Kennungen und Öffnungen
    raeume.forEach(q => q.segs.forEach(s => { if (s._nb) { const o = raeume.find(x => x._r === s._nb); s.nachbarId = o ? o.id : ''; } }));
    // Höhen aus eigener Zahlenfolge (die Grundrisse früherer Startwerte bleiben gleich, an ihnen gefundene Fehler wiederholbar)
    const R2 = rng(seed * 7919 + gs.indexOf(gid) + 1), gh = Math.round((gid === 'kg' ? 2400 + R2() * 300 : 2650 + R2() * 450) / 10) / 100, lh = Math.round((gh - 0.2 - R2() * 0.1) * 100) / 100; // lichte Höhe ≥ 2,10 m (Keller)
    const tueren = new Set(); let haustuer = gid !== 'eg';
    raeume.forEach(q => q.segs.forEach((s, k) => { const L = s.len;
      if (!s._nb && (s.grenzt === 'aussen' || s.grenzt === 'erdreich') && L >= 0.9 && !(gid === 'kg' && s.grenzt === 'erdreich' && chance(0.6))) {
        if (!haustuer && /Diele|Flur/.test(q.name) && L >= 1.4) { s.oeffnungen.push({ id: uid(), typ: 'aussentuer', b: 1.01, h: 2.135, bruest: 0, anz: 1, abst: null, bauteilId: '' }); haustuer = true; }
        const n = Math.min(3, Math.floor(L / 1.6)); for (let j = 0; j < n; j++) { if (!chance(0.6)) continue; const ft = q.nutzung === 'Wohnen' && chance(0.4) && gid !== 'kg', b = ft ? pick([0.885, 1.01, 1.76]) : pick([0.6, 0.885, 1.01, 1.26, 1.51]);
          const anz = !ft && chance(0.15) ? 2 : 1, frei = L - s.oeffnungen.reduce((a, o) => a + o.b * (o.anz || 1) + 0.2, 0) - 0.2 - (s._seite ? 0 : AW / 1000); if (b * anz > frei) continue; // an der einspringenden Ecke steht die Außenwand des Nachbarraums
          const hf = ft ? 2.135 : gid === 'kg' ? pick([0.5, 0.625, 0.75]) : pick([1.01, 1.26, 1.385, 1.51]), bf = ft ? 0 : gid === 'kg' ? Math.round((lh - 0.15 - hf) * 100) / 100 : Math.max(0.3, Math.min(pick([0.5, 0.75, 0.9, 1.0]), Math.round((lh - 0.1 - hf) * 100) / 100)); // Oberkante unter der Decke
          s.oeffnungen.push({ id: uid(), typ: ft ? 'fenstertuer' : 'fenster', b, h: hf, bruest: bf, anz, abst: null, bauteilId: '' }); } }
      if (s._nb && L >= 1.0) { const o = raeume.find(x => x._r === s._nb), key = [q.id, o.id].sort().join('|'); if (!tueren.has(key) && chance(0.7)) { tueren.add(key);
        const b = pick([0.76, 0.76, 0.885, 1.01]), ov = s._ov || [0, L], fest = ov[1] - ov[0] >= b + 0.3 && chance(0.3); // fester Abstand nur im Abschnitt am Nachbarraum
        if (b + 0.2 <= ov[1] - ov[0]) s.oeffnungen.push({ id: uid(), typ: 'innentuer', b, h: Math.min(2.01, lh - 0.05), bruest: 0, anz: 1, abst: fest ? Math.round((ov[0] + 0.1 + rnd() * (ov[1] - ov[0] - b - 0.2)) * 100) / 100 : null, bauteilId: '' }); } } }));
    // Aufmaß-Rauschen: Lage und Maße der Räume bis ±15 mm, Räume bleiben geschlossen (Rechtecke: Breite/Höhe je Seitenpaar)
    if (opt.rauschen) raeume.forEach(q => { q.x = Math.round((q.x + (rnd() - 0.5) * 0.03) * 1000) / 1000; q.y = Math.round((q.y + (rnd() - 0.5) * 0.03) * 1000) / 1000;
      if (q.segs.length === 4 && q.segs.every(s => s.dir % 90 === 0)) { const dw = Math.round((rnd() - 0.5) * 20) / 1000, dh = Math.round((rnd() - 0.5) * 20) / 1000; q.segs[0].len += dw; q.segs[2].len += dw; q.segs[1].len += dh; q.segs[3].len += dh; } });
    ri(2300, 2700); ri(200, 350); // Platzhalter: hier lagen früher die Höhen in der Hauptfolge
    info.geschosse[gid] = { umriss: [X0, Y0, X1, Y1], versatz, entfernt: !!entfernt, schraeg, lRaum, raeume: raeume.map(q => ({ id: q.id, poly: q._r.poly, segs: q.segs.map(s => ({ seite: s._seite, nb: !!s._nb, grenzt: s.grenzt, len: s.len, dicke: s.dicke })), hoehe: q.hoehe })), lh };
    raeume.forEach(q => { delete q._r; q.segs.forEach(s => { delete s._seite; delete s._nb; delete s._ov; }); });
    return { id: gid, name: { kg: 'KG', eg: 'EG', og1: 'OG', og2: 'DG' }[gid], geschossHoehe: gh, hoehe: lh, raeume };
  });
  const p = { id: 'zufall-' + seed, name: 'Zufallshaus ' + seed + ' (' + typ + ')', objekt: { typ: { efh: 'Einfamilienhaus', dhh: 'Doppelhaushälfte', wohnung: 'Wohnung' }[typ], we: 1, nord, kunde: 'Test', ort: 'Test' },
    bauteile: [{ id: 'aw', kat: 'AW', name: 'Außenwand', dicke: AW / 10, schichten: [] }, { id: 'iw', kat: 'IW', name: 'Innenwand', dicke: 11.5, schichten: [] }], geschosse, geaendert: 1 };
  return { p, info };
}
if (require.main === module) process.stdout.write(JSON.stringify(baZufall(+(process.argv[2] || 1), { rauschen: process.argv.includes('--rauschen') }).p));
module.exports = { baZufall };
