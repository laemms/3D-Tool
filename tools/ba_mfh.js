/* Mehrfamilienhaus im Format der Bestandsaufnahme (Räume mit Innenmaßen, eigene Testdaten): node tools/ba_mfh.js [bloecke] [og] > projekt.json
   Gleiches Raster wie Testhaus D/E: je Block zwei Wohnungen links/rechts vom Treppenhaus, Nord- und Südzeile. Wände: außen 36,5,
   Wohnungstrennwand 24, innen 11,5 cm. Fenster ohne Abstand (Bestandsaufnahme verteilt sie), Türen je Wand einmal erfasst. */
function baMfh(bloecke = 1, og = 4) {
  const BW = 23000, T = 12000, AW = 365, WT = 240, IW = 115, L = bloecke * BW;
  // Achsen → Innenmaße: Außenwand liegt außen vor der Achse (Achse = Innenkante), sonst halbe Dicke abziehen
  const raumAus = (id, name, nutzung, x0, x1, y0, y1, t, extra = {}) => { const xa = x0 + (x0 === 0 ? 0 : t.l / 2), xb = x1 - (x1 === L ? 0 : t.r / 2), ya = y0 + (y0 === 0 ? 0 : t.o / 2), yb = y1 - (y1 === T ? 0 : t.u / 2);
    const g = s => (s ? 'aussen' : 'raum'), w = (xb - xa) / 1000, h = (yb - ya) / 1000;
    const segs = [{ dir: 0, len: w, grenzt: g(y0 === 0), oeffnungen: [] }, { dir: 90, len: h, grenzt: g(x1 === L), oeffnungen: [] }, { dir: 180, len: w, grenzt: g(y1 === T), oeffnungen: [] }, { dir: 270, len: h, grenzt: g(x0 === 0), oeffnungen: [] }];
    return { id, name, nutzung, x: xa / 1000, y: ya / 1000, segs, beheizt: extra.beheizt || 'ja', temp: extra.temp ?? null, hk: [], fotos: [] }; };
  const seite = { o: 0, r: 1, u: 2, l: 3 }, oe = (r, s, typ, b, h, brh, abst) => r.segs[seite[s]].oeffnungen.push({ id: r.id + s + r.segs[seite[s]].oeffnungen.length, typ, b, h, bruest: brh, anz: 1, abst: abst ?? null });
  const geschoss = (gid, name, typ) => { const rs = [];
    for (let b = 0; b < bloecke; b++) { const x0 = b * BW, tl = b ? WT : AW;
      const th = raumAus(gid + 'th' + b, 'Treppenhaus', 'Treppenhaus', x0 + 10000, x0 + 13000, 0, T, { l: WT, r: WT, o: AW, u: AW }, { beheizt: 'nein' }); rs.push(th);
      if (typ === 'eg') oe(th, 'u', 'aussentuer', 1.25, 2.25, 0);
      if (typ === 'kg') { [[0, 10000, 0, 6000, 'Technik', 'Heizraum'], [0, 10000, 6000, T, 'Keller ' + (b * 4 + 2), 'Keller'], [13000, BW, 0, 6000, 'Keller ' + (b * 4 + 3), 'Keller'], [13000, BW, 6000, T, 'Keller ' + (b * 4 + 4), 'Keller']]
        .forEach(([a, c, d, e, n, u], i) => rs.push(raumAus(gid + 'k' + b + i, n, u, x0 + a, x0 + c, d, e, { l: a ? WT : tl, r: c === BW ? (b === bloecke - 1 ? AW : WT) : WT, o: d ? WT : AW, u: e === T ? AW : WT }, { beheizt: 'nein' }))); continue; }
      for (const sy of [1, -1]) for (const sx of [1, -1]) { const k = rs.length;
        // Wohnung im lokalen Raster (Fassade y = 0, Mittelwand y = 6000; Treppenhaus bei x = 10000), gespiegelt nach sx/sy
        const R = (n, u, a, c, d, e, t) => { let X0 = sx > 0 ? x0 + a : x0 + BW - c, X1 = sx > 0 ? x0 + c : x0 + BW - a, Y0 = sy > 0 ? d : T - e, Y1 = sy > 0 ? e : T - d; const tt = { l: sx > 0 ? t.l : t.r, r: sx > 0 ? t.r : t.l, o: sy > 0 ? t.o : t.u, u: sy > 0 ? t.u : t.o };
          return raumAus(gid + 'r' + b + (sy > 0 ? 'n' : 's') + (sx > 0 ? 'l' : 'r') + n, n, u, X0, X1, Y0, Y1, tt); };
        const aussenL = sx > 0 ? tl : (b === bloecke - 1 ? AW : WT);
        const wo = R('Wohnen', 'Wohnen', 0, 4000, 0, 6000, { l: aussenL, r: IW, o: AW, u: WT }), sc = R('Schlafen', 'Schlafen', 4000, 7000, 0, 3500, { l: IW, r: IW, o: AW, u: IW }),
          ki = R('Kind', 'Kind', 7000, 10000, 0, 3500, { l: IW, r: WT, o: AW, u: IW }), ba = R('Bad', 'Bad', 4000, 6500, 3500, 6000, { l: IW, r: IW, o: IW, u: WT }), fl = R('Flur', 'Flur', 6500, 10000, 3500, 6000, { l: IW, r: WT, o: IW, u: WT });
        rs.push(wo, sc, ki, ba, fl);
        const S = (s) => sy > 0 ? s : { o: 'u', u: 'o', l: 'l', r: 'r' }[s], X = s => sx > 0 ? s : { l: 'r', r: 'l', o: 'o', u: 'u' }[s], Q = s => X(S(s));
        oe(wo, Q('o'), 'fenstertuer', 2.0, 2.2, 0); oe(sc, Q('o'), 'fenster', 1.2, 1.35, 0.9); oe(ki, Q('o'), 'fenster', 1.2, 1.35, 0.9);
        oe(fl, Q('r'), 'innentuer', 1.01, 2.135, 0); oe(fl, Q('l'), 'innentuer', 0.76, 2.01, 0); oe(ki, Q('u'), 'innentuer', 0.885, 2.01, 0); oe(wo, Q('r'), 'innentuer', 0.885, 2.01, 0); }
    }
    return { id: gid, name, geschossHoehe: typ === 'kg' ? 2.7 : 2.85, hoehe: typ === 'kg' ? 2.3 : 2.5, fb: typ === 'kg' ? 0 : 12, raeume: rs }; };
  const gs = [geschoss('kg', 'KG', 'kg'), geschoss('eg', 'EG', 'eg')]; for (let i = 1; i <= og; i++) gs.push(geschoss('og' + i, i + '. OG', 'og'));
  return { id: 'ba-mfh-' + bloecke + '-' + og, name: 'BA-Test MFH ' + bloecke * 4 * (og + 1) + ' WE', objekt: { typ: 'Mehrfamilienhaus', we: bloecke * 4 * (og + 1), nord: 0, kunde: 'Test', ort: 'Test' },
    bauteile: [{ id: 'aw', kat: 'AW', name: 'Außenwand', dicke: 36.5, schichten: [] }, { id: 'iw', kat: 'IW', name: 'Innenwand', dicke: 11.5, schichten: [] }], geschosse: gs, geaendert: 1 }; }
if (require.main === module) process.stdout.write(JSON.stringify(baMfh(+(process.argv[2] || 1), +(process.argv[3] || 4))));
module.exports = { baMfh };
