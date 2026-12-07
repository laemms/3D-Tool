/* Gebäudemodell – Geometrie-Kern (Phase 0)
   Einheiten im Wandgraph: Millimeter, ganzzahlig. Koordinaten wie im Bestandsaufnahme-Tool:
   x nach rechts, y nach unten (Bildschirm), Richtung 0° = +x, 90° = +y. */
(function (root) {
  'use strict';
  const TOL = 30; // mm Fangradius
  const HILF = 1; // mm: Hilfskante, schließt nur die Topologie (Achsversatz), hat keinen Wandkörper
  const MIN_RAUM = 0.3; // m²: kleinere Flächen ohne Raumzuordnung sind Reste aus Achsversätzen
  const isHilf = w => w.t < 20;

  /* ---------- kleine Geometrie ---------- */
  const sub = (a, b) => [a[0] - b[0], a[1] - b[1]];
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1];
  const cross = (a, b) => a[0] * b[1] - a[1] * b[0];
  const len = a => Math.hypot(a[0], a[1]);
  const signedArea = q => { let s = 0; for (let i = 0; i < q.length; i++) { const a = q[i], b = q[(i + 1) % q.length]; s += a[0] * b[1] - b[0] * a[1]; } return s / 2; };
  const centroid = q => { let A = 0, cx = 0, cy = 0; for (let i = 0; i < q.length; i++) { const a = q[i], b = q[(i + 1) % q.length], c = a[0] * b[1] - b[0] * a[1]; A += c; cx += (a[0] + b[0]) * c; cy += (a[1] + b[1]) * c; } A /= 2; return Math.abs(A) < 1e-9 ? q[0] : [cx / (6 * A), cy / (6 * A)]; };
  const inPoly = (p, q) => { let c = false; for (let i = 0, j = q.length - 1; i < q.length; j = i++) { const a = q[i], b = q[j]; if ((a[1] > p[1]) !== (b[1] > p[1]) && p[0] < (b[0] - a[0]) * (p[1] - a[1]) / (b[1] - a[1]) + a[0]) c = !c; } return c; };
  /* Punkt sicher im Polygon (Raumkennung, Beschriftung): der Schwerpunkt, wenn er innen liegt und Abstand zum Rand hat, sonst die
     Mitte des breitesten Abschnitts auf Suchlinien. Bei L- und U-förmigen Räumen liegt der Schwerpunkt oft außerhalb oder im
     Nachbarraum; dann fand die Zuordnung zur Bestandsaufnahme den Raum nicht. rand in Einheiten des Polygons. */
  const segDist = (p, a, b) => { const d = [b[0] - a[0], b[1] - a[1]], L2 = d[0] * d[0] + d[1] * d[1] || 1, t = Math.max(0, Math.min(1, ((p[0] - a[0]) * d[0] + (p[1] - a[1]) * d[1]) / L2)); return Math.hypot(p[0] - a[0] - d[0] * t, p[1] - a[1] - d[1] * t); };
  const randAbst = (p, q) => { let m = Infinity; for (let i = 0; i < q.length; i++) m = Math.min(m, segDist(p, q[i], q[(i + 1) % q.length])); return m; };
  const innen = (q, rand = 150) => { const c = centroid(q); if (q.length < 3) return c; const cIn = inPoly(c, q), dc = cIn ? randAbst(c, q) : -1; if (dc >= rand) return c;
    let best = cIn ? c : null, bd = dc; const xs = q.map(p => p[0]), ys = q.map(p => p[1]), B = [[Math.min(...xs), Math.max(...xs)], [Math.min(...ys), Math.max(...ys)]];
    for (const ax of [1, 0]) for (let k = 1; k < 24; k++) { const v = B[ax][0] + (B[ax][1] - B[ax][0]) * k / 24, cut = [];
      for (let i = 0; i < q.length; i++) { const a = q[i], b = q[(i + 1) % q.length]; if ((a[ax] > v) !== (b[ax] > v)) cut.push(a[1 - ax] + (b[1 - ax] - a[1 - ax]) * (v - a[ax]) / (b[ax] - a[ax])); }
      cut.sort((u, w) => u - w); for (let j = 0; j + 1 < cut.length; j += 2) { const m = (cut[j] + cut[j + 1]) / 2, p = ax ? [m, v] : [v, m]; if (!inPoly(p, q)) continue; const d = randAbst(p, q); if (d > bd) { bd = d; best = p; } } }
    return best || c; };
  /* Schnittpunkt zweier Geraden (Punkt + Richtung); null bei parallel */
  const lineX = (p, d, q, e) => { const den = cross(d, e); if (Math.abs(den) < 1e-9) return null; const t = cross(sub(q, p), e) / den; return [p[0] + d[0] * t, p[1] + d[1] * t]; };
  /* Abstand Punkt–Strecke und Parameter t */
  const segProj = (p, a, b) => { const d = sub(b, a), L2 = dot(d, d) || 1, t = dot(sub(p, a), d) / L2, c = [a[0] + d[0] * t, a[1] + d[1] * t]; return { t, d: len(sub(p, c)) }; };

  /* ---------- Wandgraph aufbauen: fangen, teilen, doppelte zusammenführen ----------
     Eine Wand ist eine Achse a→b mit Dicke t. ts ist der Teil der Dicke auf der S-Seite der Achse,
     S = [-d.y, d.x] für d = b - a (im Bildschirm rechts der Laufrichtung). ts = t/2: Achse in Wandmitte;
     ts = 0 oder t: Achse auf einer Wandfläche (so liegen Außenwände mit der Achse auf der Rauminnenseite). */
  function buildGraph(segs, tol = TOL) {
    // 1. Endpunkte fangen, jeweils am nächstgelegenen Punkt im Fangradius (nicht am ersten gefundenen). Versätze bis zum Fangradius
    //    (z. B. 11,5 neben 17,5 cm = 30 mm Achsversatz) werden zusammengezogen: die Wände verschieben sich um höchstens 15 mm.
    const pts = [];
    const snap = p => { let q = null, bd = Infinity; for (const x of pts) { const d = len(sub(p, x.p)); if (d <= tol && d < bd) { bd = d; q = x; } }
      if (q) { q.n++; q.p = [q.p[0] + (p[0] - q.p[0]) / q.n, q.p[1] + (p[1] - q.p[1]) / q.n]; return q; } q = { p: p.slice(), n: 1 }; pts.push(q); return q; };
    let S = segs.filter(s => len(sub(s.b, s.a)) > tol).map(s => ({ ...s, A: snap(s.a), B: snap(s.b) }));
    S.forEach(s => { s.a = s.A.p; s.b = s.B.p; });
    // Endpunkte endgültig setzen (Mittelwert des Clusters)
    S = S.map(s => ({ ...s, a: s.A.p, b: s.B.p })).filter(s => s.A !== s.B);
    // 2. echte Kreuzungen als zusätzliche Knoten
    for (let i = 0; i < S.length; i++) for (let j = i + 1; j < S.length; j++) {
      const s = S[i], u = S[j], d = sub(s.b, s.a), e = sub(u.b, u.a), den = cross(d, e);
      if (Math.abs(den) < 1e-9) continue;
      const t = cross(sub(u.a, s.a), e) / den, w = cross(sub(u.a, s.a), d) / den;
      const ls = len(d), lu = len(e);
      if (t * ls > tol && (1 - t) * ls > tol && w * lu > tol && (1 - w) * lu > tol) snap([s.a[0] + d[0] * t, s.a[1] + d[1] * t]);
    }
    // 3. an allen Knoten auf einer Strecke teilen
    const nodes = pts.map((q, i) => ({ id: 'n' + (i + 1), x: Math.round(q.p[0]), y: Math.round(q.p[1]) }));
    const P = n => [n.x, n.y];
    const nodeOf = q => nodes[pts.indexOf(q)];
    const edges = new Map();
    for (const s of S) {
      const a = P(nodeOf(s.A)), b = P(nodeOf(s.B)), on = [{ n: nodeOf(s.A), t: 0 }, { n: nodeOf(s.B), t: 1 }];
      // ein Knoten genau auf der Achse teilt die Wand auch nahe am Ende (knapp außerhalb des Fangradius), sonst überlappen zwei Wandstücke
      for (const n of nodes) { if (n === on[0].n || n === on[1].n) continue; const pr = segProj(P(n), a, b), L = len(sub(b, a)), m = pr.d <= 2 ? 2 : tol; if (pr.d <= tol && pr.t * L > m && (1 - pr.t) * L > m) on.push({ n, t: pr.t }); } // ein Knoten genau auf der Wand teilt sie immer, sonst überlappen zwei Wandstücke
      on.sort((x, y) => x.t - y.t);
      for (let k = 0; k + 1 < on.length; k++) {
        const n1 = on[k].n, n2 = on[k + 1].n; if (n1 === n2) continue;
        const key = n1.id < n2.id ? n1.id + '|' + n2.id : n2.id + '|' + n1.id;
        const old = edges.get(key);
        const ts = s.ts == null ? s.t / 2 : s.ts;
        if (!old) edges.set(key, { a: n1.id, b: n2.id, t: s.t, ts, ext: !!s.ext, grenzt: s.ext ? s.grenzt : undefined, src: [s.src] });
        else { if (s.t > old.t + 1) { old.t = s.t; old.ts = old.a === n1.id ? ts : s.t - ts; } old.ext = old.ext && !!s.ext; old.grenzt = old.ext ? old.grenzt || s.grenzt : undefined; old.src.push(s.src); }
      }
    }
    const used = new Set(); for (const e of edges.values()) { used.add(e.a); used.add(e.b); }
    const walls = [...edges.values()].map((e, i) => Object.assign({ id: 'w' + (i + 1), a: e.a, b: e.b, t: Math.round(e.t), ts: Math.round(e.ts * 2) / 2, ext: e.ext, src: e.src }, e.ext && e.grenzt ? { grenzt: e.grenzt } : {}));
    return { knoten: nodes.filter(n => used.has(n.id)), waende: walls, oeffnungen: [] };
  }

  /* ---------- Räume = Flächen des planaren Graphen ---------- */
  function faces(g, all) {
    const N = new Map(g.knoten.map(n => [n.id, n]));
    // lose Enden entfernen
    let W = g.waende.slice(), changed = true;
    while (changed) { changed = false; const deg = new Map(); W.forEach(w => { deg.set(w.a, (deg.get(w.a) || 0) + 1); deg.set(w.b, (deg.get(w.b) || 0) + 1); }); const k = W.filter(w => deg.get(w.a) > 1 && deg.get(w.b) > 1); if (k.length !== W.length) { W = k; changed = true; } }
    const out = new Map(); // Knoten -> ausgehende Halbkanten, nach Winkel sortiert
    const HE = [];
    for (const w of W) for (const [u, v] of [[w.a, w.b], [w.b, w.a]]) { const h = { u, v, w, ang: Math.atan2(N.get(v).y - N.get(u).y, N.get(v).x - N.get(u).x), seen: false }; HE.push(h); if (!out.has(u)) out.set(u, []); out.get(u).push(h); }
    out.forEach(l => l.sort((a, b) => a.ang - b.ang));
    const next = h => { const l = out.get(h.v), i = l.findIndex(x => x.v === h.u); return l[(i - 1 + l.length) % l.length]; };
    const res = [];
    for (const h0 of HE) {
      if (h0.seen) continue; const loop = []; let h = h0, guard = 0;
      while (!h.seen && guard++ < 10000) { h.seen = true; loop.push(h); h = next(h); }
      const poly = loop.map(x => [N.get(x.u).x, N.get(x.u).y]);
      res.push({ halbkanten: loop, poly, A: signedArea(poly) });
    }
    // Innenflächen haben bei dieser Nachfolgeregel positive Fläche (y nach unten); Außenränder negativ
    if (all) return res;
    return res.filter(f => f.A > 1e3);
  }

  /* Innenkontur eines Raums: jede Wandachse um halbe Wanddicke nach innen versetzen */
  function innerContour(face, g) {
    const N = new Map(g.knoten.map(n => [n.id, n]));
    let L = face.halbkanten.map(h => { const a = [N.get(h.u).x, N.get(h.u).y], b = [N.get(h.v).x, N.get(h.v).y], d = sub(b, a), l = len(d) || 1, dir = [d[0] / l, d[1] / l];
      // Innenseite: bei positiver Fläche (y unten) liegt der Raum rechts der Halbkante im Bildschirm
      const nIn = [-dir[1], dir[0]], ts = h.w.ts == null ? h.w.t / 2 : h.w.ts, o = h.u === h.w.a ? ts : h.w.t - ts; return { p: [a[0] + nIn[0] * o, a[1] + nIn[1] * o], d: dir, a, b, nIn, o }; });
    /* Kante, deren versetzte Strecke sich umdreht (kurze Wand, ganz im Körper der Nachbarwände): weglassen und die Nachbarn direkt
       schneiden – sonst ragt eine Spitze in den Nachbarraum. Nur bei echten Schnittpunkten (nicht parallel, nicht weit, s. u.) */
    const echterX = (A, B) => { if (Math.abs(cross(A.d, B.d)) <= 1e-3) return null; const x = lineX(A.p, A.d, B.p, B.d); return x && len(sub(x, B.a)) <= 8 * Math.max(A.o, B.o, 50) ? x : null; };
    for (let k = 0; k < 64 && L.length > 3; k++) { let weg = -1;
      for (let i = 0; i < L.length && weg < 0; i++) { const A = L[(i - 1 + L.length) % L.length], B = L[i], C = L[(i + 1) % L.length], x0 = echterX(A, B), x1 = echterX(B, C);
        if (x0 && x1 && dot(sub(x1, x0), B.d) < -0.5 && echterX(A, C)) weg = i; } // Nachbarn müssen sich schneiden (sonst füllen die Wände die Fläche ganz aus)
      if (weg < 0) break; L.splice(weg, 1); }
    const q = [];
    for (let i = 0; i < L.length; i++) {
      const A = L[(i - 1 + L.length) % L.length], B = L[i];
      // fast parallele Kanten mit verschiedenem Versatz schneiden sich weit entfernt (Spitze aus dem Raum heraus): dann abgeschrägt wie parallel
      const x = lineX(A.p, A.d, B.p, B.d), weit = !!x && len(sub(x, B.a)) > 8 * Math.max(A.o, B.o, 50);
      if (x && Math.abs(cross(A.d, B.d)) > 1e-3 && !weit) q.push(x);
      else if (Math.abs(A.o - B.o) > 1 || weit) { q.push([B.a[0] + A.nIn[0] * A.o, B.a[1] + A.nIn[1] * A.o]); q.push([B.a[0] + B.nIn[0] * B.o, B.a[1] + B.nIn[1] * B.o]); }
    }
    // Nadeln entfernen: eine kurze Kante, die ganz im Wandkörper der Nachbarwand liegt (zwei Stoßstellen dichter als die halbe
    // Wanddicke), ergibt nach dem Versatz eine Spitze ohne Fläche; doppelte Punkte ebenso
    // ebenso Fahnen und Zacken unter 6 mm Breite (Stoßstellen mit Versatz von wenigen Millimetern)
    let ch = true; while (ch && q.length > 3) { ch = false; for (let i = 0; i < q.length; i++) { const a = q[(i + q.length - 1) % q.length], b = q[i], c = q[(i + 1) % q.length], u = sub(b, a), v = sub(c, b), lu = len(u), lv = len(v), cr = Math.abs(cross(u, v));
      if (lu < 0.5 || lv < 0.5 || (dot(u, v) < 0 && cr <= 10 * Math.max(lu, lv)) || (cr < 1200 && segDist(b, a, c) < 6)) { q.splice(i, 1); ch = true; break; } } }
    return q;
  }

  /* Innenkontur mit Engstelle (die Wände schließen eine schmale Lücke der Achsfläche, z. B. Wandenden 14 cm auseinander): Schnittpunkte
     auflösen und in einfache Schleifen teilen. Es bleiben die Schleifen mit dem Umlaufsinn des Raums; das verdrehte Zwischenstück fällt weg. */
  const kreuzung = (a, b, c, d) => { const r = sub(b, a), s = sub(d, c), den = r[0] * s[1] - r[1] * s[0]; if (Math.abs(den) < 1e-9) return null; const w = sub(c, a), t = (w[0] * s[1] - w[1] * s[0]) / den, u = (w[0] * r[1] - w[1] * r[0]) / den;
    return t > 1e-6 && t < 1 - 1e-6 && u > 1e-6 && u < 1 - 1e-6 ? [a[0] + r[0] * t, a[1] + r[1] * t] : null; };
  function schleifen(P, tief = 0) { const n = P.length; if (n < 4 || tief > 30) return [P];
    for (let i = 0; i < n; i++) for (let j = i + 2; j < n; j++) { if (i === 0 && j === n - 1) continue; const X = kreuzung(P[i], P[i + 1], P[j], P[(j + 1) % n]); if (!X) continue;
      return [...schleifen([...P.slice(0, i + 1), X, ...P.slice(j + 1)], tief + 1), ...schleifen([X, ...P.slice(i + 1, j + 1)], tief + 1)]; }
    return [P]; }
  const randAbstand = (p, Q) => { let m = Infinity; for (let i = 0; i < Q.length; i++) { const a = Q[i], b = Q[(i + 1) % Q.length], d = sub(b, a), L2 = dot(d, d) || 1, t = Math.max(0, Math.min(1, dot(sub(p, a), d) / L2)); m = Math.min(m, len(sub(p, [a[0] + d[0] * t, a[1] + d[1] * t]))); } return m; };
  function rooms(g) { const out = [], N = nodeMap(g), rund = Q => Q.map(p => [Math.round(p[0] * 2) / 2, Math.round(p[1] * 2) / 2]);
    faces(g).forEach((f, i) => { const q = innerContour(f, g), alle = [...new Set(f.halbkanten.map(h => h.w.id))], L = schleifen(q), sg = Math.sign(signedArea(f.poly));
      /* die Wände füllen die Fläche ganz aus (schmaler Streifen oder kleines Dreieck zwischen dicken Wänden): die versetzte Kontur kippt
         (umgekehrter Umlaufsinn) oder liegt außerhalb der Achsfläche – dort ist kein Raum */
      const echt = Q => !(sg && Math.sign(signedArea(Q)) === -sg) && Math.abs(signedArea(Q)) <= Math.abs(signedArea(f.poly)) + 1e3 && inPoly(innen(Q), f.poly);
      if (L.length === 1) { if (!echt(q)) return; out.push({ id: 'f' + (i + 1), achse: f.poly, kontur: rund(q), flaeche_m2: Math.abs(signedArea(q)) / 1e6, waende: alle }); return; }
      const teile = L.filter(Q => Math.sign(signedArea(Q)) === (sg || 1) && Math.abs(signedArea(Q)) >= 5e4 && echt(Q)).sort((x, y) => Math.abs(signedArea(y)) - Math.abs(signedArea(x)));
      if (!teile.length) return; if (teile.length === 1) { out.push({ id: 'f' + (i + 1), achse: f.poly, kontur: rund(teile[0]), flaeche_m2: Math.abs(signedArea(teile[0])) / 1e6, waende: alle }); return; }
      // jede Wand gehört zu dem Teil, dessen Rand ihrer Innenseite am nächsten liegt (für Außen-/Innenseiten in der Flächenliste)
      const zu = teile.map(() => new Set()); for (const h of f.halbkanten) { const a = [N.get(h.u).x, N.get(h.u).y], b = [N.get(h.v).x, N.get(h.v).y], d = sub(b, a), l = len(d) || 1, nIn = [-d[1] / l, d[0] / l], ts = h.w.ts == null ? h.w.t / 2 : h.w.ts, o = (h.u === h.w.a ? ts : h.w.t - ts) + 5, m = [(a[0] + b[0]) / 2 + nIn[0] * o, (a[1] + b[1]) / 2 + nIn[1] * o];
        let k = 0; teile.forEach((Q, j) => { if (randAbstand(m, Q) < randAbstand(m, teile[k])) k = j; }); zu[k].add(h.w.id); }
      teile.forEach((Q, k) => out.push({ id: 'f' + (i + 1) + (k ? '-' + k : ''), achse: f.poly, kontur: rund(Q), flaeche_m2: Math.abs(signedArea(Q)) / 1e6, waende: [...zu[k]], engstelle: true })); });
    return out;
  }

  /* ---------- Umrechnung: raumbasierter Grundriss (Bestandsaufnahme-Tool) → Wandgraph ---------- */
  const ptsOf = r => { let x = r.x || 0, y = r.y || 0; const o = [[x, y]]; for (const s of r.segs) { const a = (s.dir || 0) * Math.PI / 180; x += Math.cos(a) * (s.len || 0); y += Math.sin(a) * (s.len || 0); o.push([x, y]); } return o; };
  const dickeB = b => b ? (b.dicke || (b.schichten || []).reduce((s, x) => s + (x.d || 0), 0) || null) : null;

  function fromBestandsaufnahme(p, f) {
    const ext = s => s.grenzt === 'aussen' || s.grenzt === 'erdreich';
    const bt = id => (p.bauteile || []).find(b => b.id === id);
    const extTh = s => (s.dicke > 0 ? s.dicke : (dickeB(bt(s.bauteilId)) || dickeB((p.bauteile || []).find(b => b.kat === 'AW')) || 24)) / 100;
    const iwDef = () => (f.wd > 0 ? f.wd : (dickeB((p.bauteile || []).find(b => b.kat === 'IW')) || 11.5)) / 100;
    const R = f.raeume.map(r => { const q = ptsOf(r), sa = signedArea(q.slice(0, -1)); return { r, q, sa }; });
    // nach außen zeigende Normale je Segment
    const outN = (o, i) => { const a = o.q[i], b = o.q[i + 1], d = sub(b, a), l = len(d) || 1; const n = o.sa > 0 ? [d[1] / l, -d[0] / l] : [-d[1] / l, d[0] / l]; return { n, dir: [d[0] / l, d[1] / l], L: l, a }; };
    // gegenüberliegende Nachbarwände (wie wallHits im Bestandsaufnahme-Tool)
    const hits = (o, i) => { const S = outN(o, i), res = []; for (const u of R) { if (u === o) continue; u.r.segs.forEach((x, xi) => { const T = outN(u, xi); if (dot(T.n, S.n) > -0.9) return; const d0 = dot(sub(T.a, S.a), S.n); if (d0 < -0.005 || d0 > 0.8) return; const b0 = dot(sub(u.q[xi], S.a), S.dir), b1 = dot(sub(u.q[xi + 1], S.a), S.dir), von = Math.max(0, Math.min(b0, b1)), bis = Math.min(S.L, Math.max(b0, b1)); if (bis - von > 0.05) res.push({ von, bis, d: Math.max(0, d0), nb: u.r.id, xi }); }); } return res.sort((a, b) => a.von - b.von); };
    const segs = [], openings = [], roomRefs = [];
    // 1. Durchgang: Abschnitte je Raumseite (ohne gegenüberliegenden Raum = Außenwand, wie wallParts im Bestandsaufnahme-Tool)
    const PARTS = new Map();
    for (const o of R) o.r.segs.forEach((s, i) => {
      const S = outN(o, i), H = hits(o, i), parts = []; let c = 0;
      const rand = s.grenzt === 'nachbar' || s.grenzt === 'unbeheizt', gz = ['erdreich', 'nachbar', 'unbeheizt'].includes(s.grenzt) ? s.grenzt : undefined;
      const own = H.length || ext(s) || rand ? { t: extTh(s), ext: true, grenzt: gz } : { t: s.dicke > 0 ? s.dicke / 100 : iwDef(), ext: false }; // Angrenzung der Außenseite: Erdreich, Nachbargebäude, unbeheizt (sonst Außenluft)
      // wie wallParts: kleine Lücken zwischen zwei Nachbarräumen (Kreuzung einer Querwand) gehören zur Innenwand
      for (const h of H) { const gp = h.von - c, pv = parts[parts.length - 1];
        if (gp > 0.05) { if (pv && pv.nb && gp <= 0.6) { c = pv.bis = c + gp / 2; } else if (!pv && gp <= 0.3) { /* Anfang: Nachbarabschnitt beginnt am Wandanfang */ } else { parts.push({ von: c, bis: h.von, ...own }); c = h.von; } }
        if (h.bis > c + 0.01) { parts.push({ von: c, bis: h.bis, t: h.d, ext: false, nb: h.nb, xi: h.xi }); c = h.bis; } }
      if (S.L - c > 0.3 || !parts.length) parts.push({ von: c, bis: S.L, ...own });
      else parts[parts.length - 1].bis = S.L;
      PARTS.set(o.r.id + ':' + i, parts);
    });
    // Rücksprung am Wandende: kurze Raumseite (≤ 0,5 m) ohne Raum gegenüber, die an beiden Enden an Innenwände anschließt
    // (L-Raum um ein Wandende, Nische). Dort steht keine eigene Wand, sondern das Ende der Nachbarwand: Hilfskante statt
    // eines Wandstummels, der in die Nachbarwände ragt. Bei „beheizter Raum“ ohne Gegenüber genügt die Kürze.
    // Von Hand als Außenwand festgelegte Seiten (auto: false) bleiben.
    for (const o of R) o.r.segs.forEach((s, i) => { const parts = PARTS.get(o.r.id + ':' + i), n = o.r.segs.length; if (parts.length !== 1 || parts[0].nb) return;
      const L = outN(o, i).L, innen = s.grenzt === 'raum' || !s.grenzt; if (L > 0.5 || s.grenzt === 'nachbar' || s.grenzt === 'unbeheizt' || (!innen && s.auto === false)) return;
      const vor = PARTS.get(o.r.id + ':' + ((i + n - 1) % n)), nach = PARTS.get(o.r.id + ':' + ((i + 1) % n)), eingeschlossen = vor && nach && vor[vor.length - 1].nb && nach[0].nb;
      if (eingeschlossen || (innen && s.grenzt === 'raum')) parts[0] = { von: parts[0].von, bis: parts[0].bis, t: 0, ext: false }; });
    // Achslage: Außenwand mit der Achse auf der Rauminnenseite (Dicke nach außen); Innenwand in der Mitte des Spalts.
    // Die Mitte ist von beiden Seiten gleich, so wird eine Innenwand nie doppelt erzeugt. Wo eine Raumseite von
    // Außen- auf Innenwand wechselt, verbindet eine Hilfskante ohne Wandkörper die beiden Achsen.
    const axOf = (o, i, pt) => (pt.nb ? pt.t / 2 : 0);
    // 2. Durchgang: Achsstücke
    for (const o of R) {
      const pieces = [];
      o.r.segs.forEach((s, i) => {
        const S = outN(o, i), parts = PARTS.get(o.r.id + ':' + i), sv = [-S.dir[1], S.dir[0]], roomOnS = dot(sv, S.n) < 0;
        // Raumtrennung ohne Wand (Räume liegen direkt aneinander, z. B. offener Übergang): Hilfskante auf der Raumseite
        for (const pt0 of parts) { const pt = pt0.t <= 0.001 ? Object.assign(pt0, { t: HILF / 1000, offen: true }) : pt0; const ax = pt.offen ? 0 : axOf(o, i, pt); pt.ax = ax; const a = [S.a[0] + S.dir[0] * pt.von + S.n[0] * ax, S.a[1] + S.dir[1] * pt.von + S.n[1] * ax], b = [S.a[0] + S.dir[0] * pt.bis + S.n[0] * ax, S.a[1] + S.dir[1] * pt.bis + S.n[1] * ax]; pieces.push({ a, b, d: S.dir, t: pt.t, ts: roomOnS ? ax : pt.t - ax, ax, ext: pt.ext, grenzt: pt.ext ? pt.grenzt : undefined, src: o.r.id + ':' + i }); }
        // Öffnungen: Lage auf der Raumseite → Punkt auf der Wandachse
        const list = []; for (const op of s.oeffnungen || []) { const k = Math.max(1, Math.round(op.anz || 1)); for (let j = 0; j < k; j++) list.push(k > 1 ? { ...op, id: op.id + '#' + (j + 1) } : op); }
        // automatisch platzierte Öffnungen: in den längsten passenden Abschnitt (Innentür → Abschnitt mit Nachbar, sonst Außenabschnitt)
        // gleichmäßig mit gleichen Abständen verteilen (die Bestandsaufnahme setzt nur die Mitten auf L·k/(n+1), dabei überlappen breite Fenster)
        const spread = (von, bis, xs) => { const tot = xs.reduce((a, x) => a + x.bw, 0), gap = Math.max(0, (bis - von - tot) / (xs.length + 1)); let c = von; xs.forEach(x => { c += gap; x.cc = c + x.bw / 2; c += x.bw; }); };
        const grp = new Map(), pos = list.map(op => { let bw = op.b || 0.9; if (S.L > 0.3) bw = Math.min(bw, S.L - 0.1); return { op, bw, cc: (op.abst != null && (op.anz || 1) <= 1) ? op.abst + bw / 2 : null }; });
        spread(0, S.L, pos.filter(x => x.cc == null));
        if (parts.length > 1) for (const x of pos) { if (x.op.abst != null && (x.op.anz || 1) <= 1) continue; const inn = x.op.typ === 'innentuer' || (x.op.typ === 'wohnungstuer' && parts.some(q => q.nb)); let cand = parts.filter(q => inn ? q.nb : !q.nb); if (!cand.length) continue; if (inn && s.nachbarId && cand.some(q => q.nb === s.nachbarId)) cand = cand.filter(q => q.nb === s.nachbarId); /* Tür zum angegebenen Nachbarraum */ const q = cand.reduce((u, v) => v.bis - v.von > u.bis - u.von ? v : u); if (!grp.has(q)) grp.set(q, []); grp.get(q).push(x); }
        for (const [q, xs] of grp) { xs.forEach(x => { x.bw = Math.min(x.bw, q.bis - q.von - 0.1); }); spread(q.von, q.bis, xs); }
        pos.forEach(({ op, bw, cc }) => { if (!(bw > 0.2)) return; const part = parts.find(q => cc >= q.von - 1e-6 && cc <= q.bis + 1e-6) || { ax: 0, t: extTh(s) }; const ax = part.ax || 0, m = [S.a[0] + S.dir[0] * cc + S.n[0] * ax, S.a[1] + S.dir[1] * cc + S.n[1] * ax]; openings.push({ m: [m[0] * 1000, m[1] * 1000], typ: op.typ, breite: Math.round(bw * 1000), brh: Math.round((op.bruest || 0) * 1000), hoehe: Math.round((op.h || 1) * 1000), quelle: op.id }); });
      });
      // Stücke zu einer geschlossenen Achsenkontur verbinden
      const n = pieces.length;
      for (let k = 0; k < n; k++) {
        const A = pieces[k], B = pieces[(k + 1) % n];
        if (Math.abs(cross(A.d, B.d)) > 1e-3) { const x = lineX(A.a, A.d, B.a, B.d); if (x) { A.b = x; B.a = x; } }
        else if (len(sub(A.b, B.a)) > 0.005) segs.push({ a: A.b.map(v => v * 1000), b: B.a.map(v => v * 1000), t: HILF, ts: HILF / 2, ext: false, src: 'stoss' }); // Achsversatz ohne Wandkörper: beide Wandstücke stoßen dort bündig aneinander
      }
      pieces.forEach(pc => segs.push({ a: pc.a.map(v => v * 1000), b: pc.b.map(v => v * 1000), t: pc.t * 1000, ts: pc.ts * 1000, ext: pc.ext, grenzt: pc.grenzt, src: pc.src }));
      const qi = o.q.slice(0, -1); roomRefs.push({ id: o.r.id, name: o.r.name, nutzung: o.r.nutzung, beheizt: o.r.beheizt, temp: o.r.temp, mitte: innen(qi, 0.15).map(v => v * 1000), flaeche_m2: Math.abs(o.sa) });
    }
    const g = buildGraph(segs);
    // Öffnungen der nächstgelegenen Wand zuordnen, doppelte entfernen
    const N = new Map(g.knoten.map(nn => [nn.id, nn]));
    for (const op of openings) {
      let best = null; for (const w of g.waende) { if (isHilf(w)) continue; const a = [N.get(w.a).x, N.get(w.a).y], b = [N.get(w.b).x, N.get(w.b).y], pr = segProj(op.m, a, b); if (pr.t >= 0 && pr.t <= 1 && (!best || pr.d < best.d)) best = { w, d: pr.d, t: pr.t, L: len(sub(b, a)) }; }
      if (!best || best.d > 200) continue;
      // innerhalb der Wand halten (Abschnitte der Bestandsaufnahme können über einen Wandstoß hinausreichen)
      const breite = Math.round(Math.min(op.breite, Math.max(200, best.L - 20))), abstand = Math.round(Math.max(10, Math.min(best.L - breite - 10, best.t * best.L - breite / 2)));
      if (g.oeffnungen.some(x => x.wand === best.w.id && Math.abs(x.abstand - abstand) < 50)) continue;
      g.oeffnungen.push({ id: 'o' + (g.oeffnungen.length + 1), wand: best.w.id, typ: op.typ, abstand, breite, brh: op.brh, hoehe: op.hoehe, quelle: op.quelle, ba: Math.round(op.m[0]) + ',' + Math.round(op.m[1]) + '|' + [op.breite, op.hoehe, op.brh, op.typ].join('|') }); // ba: Lage und Maße in der Bestandsaufnahme (Abgleich beim Laden)
    }
    // Räume des Graphen den Räumen der Bestandsaufnahme zuordnen
    const all = rooms(g).map(fr => { const ref = roomRefs.find(r => inPoly(r.mitte, fr.achse)); return { ...fr, bestandsaufnahme: ref || null }; });
    // kleine Flächen ohne Raum entstehen, wo sich Wände im Altdatensatz überlappen: als Restfläche melden
    const rs = all.filter(r => r.bestandsaufnahme || r.flaeche_m2 >= MIN_RAUM), rest = all.filter(r => !r.bestandsaufnahme && r.flaeche_m2 < MIN_RAUM);
    return { graph: g, raeume: rs, restflaechen: rest, quellraeume: roomRefs };
  }


  /* ---------- Bearbeiten: jede Änderung baut den Graphen neu auf (fangen, teilen, zusammenführen) ---------- */
  const clone = g => JSON.parse(JSON.stringify(g));
  const nodeMap = g => new Map(g.knoten.map(n => [n.id, n]));
  const wallEnds = (g, w, N = nodeMap(g)) => { const a = N.get(w.a), b = N.get(w.b); return [[a.x, a.y], [b.x, b.y]]; };
  function toSegs(g) { const N = nodeMap(g); return g.waende.map(w => { const [a, b] = wallEnds(g, w, N); return { a, b, t: w.t, ts: w.ts == null ? w.t / 2 : w.ts, ext: !!w.ext, grenzt: w.grenzt, src: w.id }; }); }
  // Öffnungen als absolute Punkte (Mitte auf der Achse) sichern und nach dem Neuaufbau wieder an Wände hängen
  function openingPoints(g) { const N = nodeMap(g); return (g.oeffnungen || []).map(o => { const w = g.waende.find(x => x.id === o.wand); if (!w) return null; const [a, b] = wallEnds(g, w, N), d = sub(b, a), L = len(d) || 1, c = o.abstand + o.breite / 2; return { o, m: [a[0] + d[0] / L * c, a[1] + d[1] / L * c], dir: [d[0] / L, d[1] / L] }; }).filter(Boolean); }
  const weggefallen = o => ({ id: o.id, ersetzt: o.quelle || o.ersetzt, geloescht: true, verloren: true, wand: null });
  const ohneWand = (g, weg) => ({ ...g, oeffnungen: (g.oeffnungen || []).map(o => !o.geloescht && weg(o) && (o.quelle || o.ersetzt) ? weggefallen(o) : o) });
  function attachOpenings(g, pts, vonWand) {
    const N = nodeMap(g); g.oeffnungen = [];
    for (const { o, m, dir } of pts) {
      /* beim Bearbeiten: die Öffnung bleibt in ihrer Wand (bzw. deren Teilen nach dem Teilen), auch wenn die Wand gedreht oder gekürzt wurde;
         Lage = Projektion der bisherigen Mitte, in die Wand geschoben */
      const kand = vonWand && o.wand != null ? (vonWand.get(o.wand) || []).filter(w => !isHilf(w)) : [];
      if (kand.length) { let bk = null; for (const w of kand) { const [a, b] = wallEnds(g, w, N), d = sub(b, a), L = len(d) || 1, t = Math.max(0, Math.min(1, segProj(m, a, b).t)), q = [a[0] + d[0] * t, a[1] + d[1] * t], dd = len(sub(m, q)); if (!bk || dd < bk.dd) bk = { w, t, L, dd }; }
        const breite = Math.round(Math.min(o.breite, bk.L - 20)); if (breite >= 200) { g.oeffnungen.push({ ...o, wand: bk.w.id, breite, abstand: Math.round(Math.max(10, Math.min(bk.L - breite - 10, bk.t * bk.L - breite / 2))) }); continue; } }
      const lage = p => { let best = null; for (const w of g.waende) { if (isHilf(w)) continue; const [a, b] = wallEnds(g, w, N), pr = segProj(p, a, b), d = sub(b, a), L = len(d) || 1; if (pr.t >= 0 && pr.t <= 1 && Math.abs(dot([d[0] / L, d[1] / L], dir)) > 0.95 && (!best || pr.d < best.d)) best = { w, d: pr.d, t: pr.t, L }; }
        if (!best || best.d > 200) return null; const breite = Math.round(Math.min(o.breite, best.L - 20)); return breite < 200 ? null : { ...o, wand: best.w.id, breite, abstand: Math.round(Math.max(10, Math.min(best.L - breite - 10, best.t * best.L - breite / 2))) }; };
      // nächste Wand an der bisherigen Mitte, sonst (Öffnung der Bestandsaufnahme, Wand beim Bearbeiten weggefallen) an ihrer Lage dort – wie beim Laden
      const x = lage(m) || (vonWand && o.ba ? lage(o.ba.split('|')[0].split(',').map(Number)) : null); if (x) g.oeffnungen.push(x);
      else if (vonWand && (o.quelle || o.ersetzt)) g.oeffnungen.push(weggefallen(o)); // keine Wand mehr: bleibt ausgeblendet, beim Laden nicht wieder da (Prüfung meldet es)
    }
    return g;
  }
  function rebuild(g, segs, pts) { const g2 = buildGraph(segs.map(s => ({ ...s }))), vonWand = new Map();
    g2.waende.forEach(w => { (w.src || []).forEach(s => { if (s != null) { if (!vonWand.has(s)) vonWand.set(s, []); vonWand.get(s).push(w); } }); delete w.src; });
    const h = attachOpenings(g2, pts || openingPoints(g), vonWand);
    h.oeffnungen.push(...(g.oeffnungen || []).filter(o => o.geloescht).map(o => ({ ...o }))); return h; } // gelöschte Öffnungen der Bestandsaufnahme bleiben ausgeblendet
  const edit = {
    addWall: (g, a, b, props) => rebuild(g, [...toSegs(g), { a, b, t: props.t, ts: props.ts == null ? props.t / 2 : props.ts, ext: !!props.ext }]),
    deleteWall: (g, id) => rebuild(ohneWand(g, o => o.wand === id), toSegs(g).filter(s => s.src !== id), openingPoints({ ...g, oeffnungen: (g.oeffnungen || []).filter(o => o.wand !== id) })),
    moveNode: (g, id, x, y) => { const h = clone(g), pts = openingPoints(g), n = h.knoten.find(k => k.id === id); if (!n) return g; n.x = Math.round(x); n.y = Math.round(y); return rebuild(h, toSegs(h), pts); },
    setWall: (g, id, patch) => { const h = clone(g), w = h.waende.find(x => x.id === id); if (!w) return g; const t0 = w.t, side = (w.ts == null ? t0 / 2 : w.ts) / (t0 || 1); Object.assign(w, patch); if (!w.ext || !['erdreich', 'nachbar', 'unbeheizt'].includes(w.grenzt)) delete w.grenzt; /* Angrenzung nur bei Außenwänden */ if (patch.t != null && patch.ts == null) w.ts = Math.round(patch.t * side * 2) / 2; return h; },
    flipWall: (g, id) => { const h = clone(g), w = h.waende.find(x => x.id === id); if (w) w.ts = w.t - (w.ts == null ? w.t / 2 : w.ts); return h; },
    addOpening: (g, wallId, center, props) => { const h = clone(g), w = h.waende.find(x => x.id === wallId); if (!w) return g; const [a, b] = wallEnds(h, w), L = len(sub(b, a)), breite = Math.round(Math.min(props.breite, L - 20)); if (breite < 200) return g; const id = 'o' + (1 + Math.max(0, ...h.oeffnungen.map(o => +String(o.id).slice(1) || 0))); h.oeffnungen.push({ id, eigen: true, wand: wallId, typ: props.typ, breite, hoehe: props.hoehe, brh: props.brh, abstand: Math.round(Math.max(10, Math.min(L - breite - 10, center - breite / 2))) }); return h; },
    // Wand an der Stelle s (mm ab Wandanfang) teilen: neuer Knoten, beide Teile behalten Dicke, Seite und Öffnungen
    splitWall: (g, id, s) => { const w = g.waende.find(x => x.id === id); if (!w) return g; const [a, b] = wallEnds(g, w), L = len(sub(b, a)); if (s < 60 || s > L - 60) return g;
      const p = [Math.round(a[0] + (b[0] - a[0]) * s / L), Math.round(a[1] + (b[1] - a[1]) * s / L)];
      return rebuild(g, toSegs(g).flatMap(x => x.src !== id ? [x] : [{ ...x, b: p }, { ...x, a: p }])); },
    // Knoten mit genau zwei fluchtenden, gleich dicken Wänden entfernen (Wände zusammenführen)
    mergeNode: (g, nid) => { const ws = g.waende.filter(w => w.a === nid || w.b === nid); if (ws.length !== 2) return g; const N = nodeMap(g), P = id => [N.get(id).x, N.get(id).y];
      const [w1, w2] = ws, o1 = w1.a === nid ? w1.b : w1.a, o2 = w2.a === nid ? w2.b : w2.a, d1 = sub(P(nid), P(o1)), d2 = sub(P(o2), P(nid));
      if (Math.abs(cross(d1, d2)) > 1e-3 * len(d1) * len(d2) || dot(d1, d2) <= 0 || w1.t !== w2.t || !!w1.ext !== !!w2.ext || (w1.grenzt || '') !== (w2.grenzt || '')) return g;
      const ts1 = w1.ts == null ? w1.t / 2 : w1.ts, ts = w1.b === nid ? ts1 : w1.t - ts1;
      return rebuild(g, [...toSegs(g).filter(x => x.src !== w1.id && x.src !== w2.id), { a: P(o1), b: P(o2), t: w1.t, ts, ext: !!w1.ext, grenzt: w1.grenzt }]); },
    // Wandende bis zur nächsten Wandachse in Wandrichtung verlängern (freies Ende: Knoten wandert, sonst neues Wandstück)
    extendWall: (g, id, nid) => { const w = g.waende.find(x => x.id === id); if (!w || (w.a !== nid && w.b !== nid)) return g; const N = nodeMap(g), P = k => [N.get(k).x, N.get(k).y];
      const e = P(nid), o = P(w.a === nid ? w.b : w.a), d = sub(e, o), L = len(d), u = [d[0] / L, d[1] / L]; let best = null;
      for (const v of g.waende) { if (v.id === id || v.a === nid || v.b === nid || isHilf(v)) continue; const a = P(v.a), b = P(v.b), f = sub(b, a), den = cross(u, f); if (Math.abs(den) < 1e-9) continue;
        const t = cross(sub(a, e), f) / den, r = cross(sub(a, e), u) / den; if (t > 1 && r >= -1e-6 && r <= 1 + 1e-6 && (!best || t < best)) best = t; }
      if (!best || best > 30000) return g; const q = [Math.round(e[0] + u[0] * best), Math.round(e[1] + u[1] * best)];
      const grad = g.waende.filter(x => x.a === nid || x.b === nid).length;
      if (grad === 1) { const h = clone(g); const n = h.knoten.find(k => k.id === nid); n.x = q[0]; n.y = q[1]; return rebuild(h, toSegs(h), openingPoints(g)); }
      const ts = w.ts == null ? w.t / 2 : w.ts, gleich = w.b === nid; return rebuild(g, [...toSegs(g), { a: e, b: q, t: w.t, ts: gleich ? ts : w.t - ts, ext: !!w.ext, grenzt: w.grenzt }]); },
    // Wand parallel verschieben (d mm in Richtung der S-Seite-Normalen); angeschlossene Wände ziehen mit, Öffnungen der Wand wandern mit
    moveWall: (g, id, d) => { const w = g.waende.find(x => x.id === id); if (!w || !d) return g; const [a, b] = wallEnds(g, w), u = sub(b, a), L = len(u), n = [-u[1] / L, u[0] / L];
      const h = clone(g); [w.a, w.b].forEach(k => { const m = h.knoten.find(x => x.id === k); m.x = Math.round(m.x + n[0] * d); m.y = Math.round(m.y + n[1] * d); });
      const pts = openingPoints(g).map(pt => pt.o.wand === id ? { ...pt, m: [pt.m[0] + n[0] * d, pt.m[1] + n[1] * d] } : pt); return rebuild(h, toSegs(h), pts); },
    // mehrere Wände und Öffnungen auf einmal löschen
    deleteMany: (g, wallIds, openIds) => { const W = new Set(wallIds), O = new Set(openIds); let h = g;
      for (const oid of O) h = edit.deleteOpening(h, oid); if (!W.size) return h; let rest = toSegs(h).filter(x => !W.has(x.src)); const key = p => p[0] + ',' + p[1], echt = new Set(rest.filter(x => x.t >= 20).flatMap(x => [key(x.a), key(x.b)]));
      rest = rest.filter(x => x.t >= 20 || (echt.has(key(x.a)) && echt.has(key(x.b)))); // verwaiste Hilfskanten mit entfernen
      return rebuild(ohneWand(h, o => W.has(o.wand)), rest, openingPoints({ ...h, oeffnungen: h.oeffnungen.filter(o => !W.has(o.wand)) })); },
    // Öffnungen aus der Bestandsaufnahme (quelle) bleiben dort führend; eine Änderung im Editor ersetzt sie dauerhaft, Löschen blendet sie aus
    setOpening: (g, id, patch) => { const h = clone(g), o = h.oeffnungen.find(x => x.id === id); if (o) { Object.assign(o, patch); if (o.quelle) { o.ersetzt = o.quelle; delete o.quelle; delete o.ba; }
      const w = h.waende.find(x => x.id === o.wand); if (w) { const [a, b] = wallEnds(h, w), L = len(sub(b, a)); o.breite = Math.round(Math.max(200, Math.min(o.breite || 0, L - 20))); o.abstand = Math.round(Math.max(10, Math.min(L - o.breite - 10, o.abstand || 0))); } // in der Wand halten
      o.hoehe = Math.max(100, o.hoehe || 0); o.brh = Math.max(0, o.brh || 0); } return h; },
    deleteOpening: (g, id) => { const h = clone(g), o = h.oeffnungen.find(x => x.id === id); h.oeffnungen = h.oeffnungen.filter(x => x.id !== id); if (o && (o.quelle || o.ersetzt)) h.oeffnungen.push({ id: o.id, ersetzt: o.quelle || o.ersetzt, geloescht: true, wand: null }); return h; }
  };
  // Räume mit Namen: neue Flächen erben Name und Nutzung des alten Raums, dessen Mittelpunkt in ihnen liegt
  function roomsWithMeta(g, meta) {
    const used = new Set(), names = new Set((meta || []).map(x => x.name)); let k = 0;
    const fresh = () => { do k++; while (names.has('Raum ' + k)); names.add('Raum ' + k); return 'Raum ' + k; };
    const rs = rooms(g), M = meta || [], wahl = poly => x => !used.has(x) && x.mitte && inPoly(x.mitte, poly);
    // zuerst Mitte in der Innenkontur (eindeutig), dann in der Achsfläche (z. B. Mitte nach dem Verschieben einer Wand im Wandkörper)
    const hit = rs.map(r => { const m = M.find(wahl(r.kontur)); if (m) used.add(m); return m; });
    rs.forEach((r, i) => { if (hit[i]) return; const m = M.find(wahl(r.achse)); if (m) { used.add(m); hit[i] = m; } });
    return rs.map((r, i) => { const m = hit[i]; if (!m && r.flaeche_m2 < MIN_RAUM) return null; const c = innen(r.kontur); return { ...r, name: m ? m.name : fresh(), nutzung: m ? m.nutzung || '' : '', temp: m ? m.temp : null, beheizt: m ? m.beheizt : null, bestandsaufnahmeId: m ? m.bestandsaufnahmeId || null : null, we: m ? m.we || '' : '', mitte: [Math.round(c[0]), Math.round(c[1])] }; }).filter(Boolean);
  }



  /* Stoßstellen: über Hilfskanten verbundene Knoten bilden eine gemeinsame Stoßstelle (Achsversatz) */
  function junctions(g, links) {
    const par = new Map(g.knoten.map(n => [n.id, n.id])), find = x => { while (par.get(x) !== x) { par.set(x, par.get(par.get(x))); x = par.get(x); } return x; };
    const isLink = w => isHilf(w) || (links && links.has(w.id)); // Hilfskanten und ganz verdeckte Wandstücke verbinden Knoten
    g.waende.filter(isLink).forEach(w => { const a = find(w.a), b = find(w.b); if (a !== b) par.set(a, b); });
    const J = new Map(); g.waende.filter(w => !isLink(w)).forEach(w => { for (const id of [w.a, w.b]) { const r = find(id); if (!J.has(r)) J.set(r, []); J.get(r).push({ w, at: id }); } });
    return [...J.values()];
  }

  /* Wandstöße: an jedem Knoten die Fläche zwischen den Wandkanten schließen (konvexe Hülle der Kantenschnitte) */
  function hull(P) { const q = P.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]), cr = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]), lo = [], up = [];
    for (const p of q) { while (lo.length > 1 && cr(lo[lo.length - 2], lo[lo.length - 1], p) <= 0) lo.pop(); lo.push(p); }
    for (const p of q.reverse()) { while (up.length > 1 && cr(up[up.length - 2], up[up.length - 1], p) <= 0) up.pop(); up.push(p); }
    return lo.slice(0, -1).concat(up.slice(0, -1)); }
  function nodeCaps(g) {
    const N = nodeMap(g), caps = [];
    for (const js of junctions(g)) { if (js.length < 2) continue; const lines = [], pts = [], tmax = Math.max(...js.map(j => j.w.t)); let cx = 0, cy = 0;
      for (const { w, at } of js) { const n = N.get(at), c = [n.x, n.y], o = N.get(w.a === at ? w.b : w.a), d = sub([o.x, o.y], c), L = len(d) || 1, u = [d[0] / L, d[1] / L], S0 = [-u[1], u[0]], ts0 = w.ts == null ? w.t / 2 : w.ts, ts = w.a === at ? ts0 : w.t - ts0; cx += c[0] / js.length; cy += c[1] / js.length;
        const A = [c[0] + S0[0] * ts, c[1] + S0[1] * ts], B = [c[0] - S0[0] * (w.t - ts), c[1] - S0[1] * (w.t - ts)]; pts.push(A, B); lines.push({ p: A, d: u, w }, { p: B, d: u, w }); }
      for (let i = 0; i < lines.length; i++) for (let j = i + 1; j < lines.length; j++) { if (lines[i].w === lines[j].w) continue; const x = lineX(lines[i].p, lines[i].d, lines[j].p, lines[j].d); if (x && len(sub(x, [cx, cy])) <= tmax * 1.5) pts.push(x); }
      const h = hull(pts); if (h.length >= 3) caps.push({ knoten: js[0].at, poly: h.map(p => [Math.round(p[0]), Math.round(p[1])]), ext: js.some(j => j.w.ext) }); }
    return caps;
  }

  /* Außenumriss eines Geschosses: äußerer Rand des Wandgraphen, um die Außenwanddicke nach außen versetzt (mm) */
  /* versetzte Außenkontur ohne Selbstüberschneidung: kurze Wandstücke mit anderem Versatz (z. B. 1 mm dünner Anschluss zwischen zwei
     um wenige cm versetzten Außenwänden) ergeben sonst eine Schleife, die die Kontur kreuzt (ungültiges Deckenprofil im IFC) –
     es bleibt die größte Schleife im Umlaufsinn der Fläche */
  function aussenKontur(f, g) { const q = innerContour(f, g), L = schleifen(q); if (L.length < 2) return q; const sg = Math.sign(signedArea(f.poly)) || 1;
    const gut = L.filter(Q => Math.sign(signedArea(Q)) === sg).sort((x, y) => Math.abs(signedArea(y)) - Math.abs(signedArea(x))); return gut.length ? gut[0] : q; }
  function umriss(g) {
    const out = faces(g, true).filter(f => f.A < -1e3).sort((a, b) => a.A - b.A);
    return out.length ? aussenKontur(out[0], g).map(p => [Math.round(p[0]), Math.round(p[1])]) : [];
  }
  /* alle Außenumrisse (mehrere, wenn Gebäudeteile nur an einer Ecke zusammenhängen, z. B. ein angesetztes Bad); größter zuerst */
  function umrisse(g) {
    return faces(g, true).filter(f => f.A < -1e6).sort((a, b) => a.A - b.A).map(f => aussenKontur(f, g).map(p => [Math.round(p[0]), Math.round(p[1])])).filter(u => u.length >= 3);
  }

  /* Höhenmodell wie Bestandsaufnahme und Raumtool 3D (Werte in m):
     Geschosshöhe = Fußboden + lichte Höhe + Abhängung + Rohdecke; Niveau = OKFF bezogen auf ±0,00 (EG) */
  function hoehen(p) {
    const fs = p.geschosse || [], n = fs.length, eg = f => /^(eg|erd)/i.test(f.name || '');
    const L = fs.map(f => { const fb = (f.fb || 0) / 100, abh = (f.abh || 0) / 100, lh = f.hoehe || 2.5, rd = f.deckeD > 0 ? f.deckeD / 100 : (f.geschossHoehe > 0 ? Math.max(0, f.geschossHoehe - lh - fb - abh) : 0.2); return { id: f.id, fb, abh, lh, rd, G: fb + lh + abh + rd }; });
    if (!n) return L;
    let a = fs.findIndex(f => f.nivFix && f.okff != null); if (a < 0) { a = fs.findIndex(eg); if (a < 0) a = 0; }
    L[a].niv = (fs[a].nivFix || eg(fs[a])) && fs[a].okff != null ? fs[a].okff : (eg(fs[a]) ? 0 : fs[a].okff ?? 0);
    for (let i = a + 1; i < n; i++) L[i].niv = fs[i].nivFix && fs[i].okff != null ? fs[i].okff : L[i - 1].niv + L[i - 1].G;
    for (let i = a - 1; i >= 0; i--) L[i].niv = fs[i].nivFix && fs[i].okff != null ? fs[i].okff : L[i + 1].niv - L[i].G;
    L.forEach((x, i) => { x.Ge = i < n - 1 ? L[i + 1].niv - x.niv : x.G; x.rde = x.Ge - x.fb - x.lh - x.abh; });
    return L;
  }

  /* Öffnungen in ihre Wand legen und überlappende gleichmäßig verteilen (Reihenfolge bleibt), z. B. aus älteren Modellen.
     nur: Wände, auf denen verteilt werden darf (sonst alle); Überlappungen, die so gespeichert wurden, meldet die Prüfung */
  function fixOpenings(g, nur) {
    const N = nodeMap(g); let changed = false; const os = (g.oeffnungen || []).map(o => ({ ...o }));
    for (const w of g.waende) {
      const xs = os.filter(o => o.wand === w.id).sort((a, b) => a.abstand - b.abstand); if (!xs.length) continue;
      const [a, b] = wallEnds(g, w, N), L = len(sub(b, a));
      for (const o of xs) { const br = Math.min(o.breite, Math.round(Math.max(200, L - 20))), ab = Math.round(Math.max(10, Math.min(L - br - 10, o.abstand))); if (br !== o.breite || ab !== o.abstand) { o.breite = br; o.abstand = ab; changed = true; } }
      if ((nur && !nur.has(w.id)) || !xs.some((o, i) => i && xs[i - 1].abstand + xs[i - 1].breite > o.abstand)) continue;
      const tot = xs.reduce((s, o) => s + o.breite, 0), gap = Math.max(0, (L - tot) / (xs.length + 1)); let c = 0;
      xs.forEach(o => { c += gap; o.abstand = Math.round(c); c += o.breite; }); changed = true;
    }
    return changed ? { ...g, oeffnungen: os } : g;
  }

  /* Abgleich mit der Bestandsaufnahme beim Laden eines gespeicherten Modells:
     Öffnungen kommen immer aus der Bestandsaufnahme (neu, geändert, gelöscht), eigene und im Editor ersetzte bleiben.
     Raumdaten (Name, Nutzung, Temperatur, beheizt, Sollfläche) werden nachgeführt. Wände bleiben, wie sie gespeichert sind. */
  function syncFromBA(p, f, g, meta) {
    const fresh = fromBestandsaufnahme(p, f), own = (g.oeffnungen || []).filter(o => o.eigen || o.ersetzt), ersetzt = new Set(own.map(o => o.ersetzt).filter(Boolean));
    const pts = openingPoints(fresh.graph).filter(x => !ersetzt.has(x.o.quelle)), NH = nodeMap(g), res = pts.map(() => null);
    const alt = new Map((g.oeffnungen || []).filter(o => o.quelle != null && !o.geloescht).map(o => [o.quelle, o]));
    const wandVon = t => { const w = t && g.waende.find(x => x.id === t.wand); return w && !isHilf(w) ? w : null; };
    pts.forEach(({ o }, i) => { const t = alt.get(o.quelle), w = wandVon(t); if (!w || !t.ba || !o.ba) return;
      if (t.ba === o.ba) { res[i] = { ...o, wand: w.id, abstand: t.abstand, breite: t.breite }; return; } // in der Bestandsaufnahme unverändert: bleibt wie gespeichert
      if (t.ba.split('|')[0] !== o.ba.split('|')[0]) return; // dort verschoben: neu zuordnen (unten)
      const [a, b] = wallEnds(g, w, NH), L = len(sub(b, a)), breite = Math.round(Math.min(o.breite, L - 20)), c = t.abstand + t.breite / 2; if (breite < 200) return; // nur Maße oder Art geändert: Mitte bleibt
      res[i] = { ...o, wand: w.id, breite, abstand: Math.round(Math.max(10, Math.min(L - breite - 10, c - breite / 2))) }; });
    /* neu oder in der Bestandsaufnahme verschoben (oder Modell ohne Lagekennung): nach der Lage der nächsten Wand zuordnen. Findet sie dort
       keine Wand mehr (im Editor verschobene Wand), bleibt sie in ihrer gespeicherten Wand (Lage längs der Wand aus der Bestandsaufnahme) */
    pts.forEach((pt, i) => { if (res[i]) return; const x = attachOpenings({ ...g, oeffnungen: [] }, [pt]).oeffnungen[0]; if (x) { res[i] = { ...x, _neu: 1 }; return; }
      const { o, m } = pt, t = alt.get(o.quelle), w = wandVon(t); if (!w) return;
      const [a, b] = wallEnds(g, w, NH), L = len(sub(b, a)), pr = segProj(m, a, b), c = pr.t >= 0 && pr.t <= 1 ? pr.t * L : t.abstand + t.breite / 2, breite = Math.round(Math.min(o.breite, L - 20)); if (breite < 200) return;
      res[i] = { ...o, wand: w.id, breite, abstand: Math.round(Math.max(10, Math.min(L - breite - 10, c - breite / 2))), _neu: 1 }; });
    const h = { ...g, oeffnungen: res.map((o, i) => o && { ...o, id: (alt.get(pts[i].o.quelle) || {}).id || null }).filter(Boolean) }; let k = 0; const used = new Set(own.map(o => o.id));
    h.oeffnungen.forEach(o => { if (o.id && !used.has(o.id)) used.add(o.id); else o.id = null; }); // Kennung wie gespeichert (Auswahl und IFC-GUID bleiben)
    h.oeffnungen.forEach(o => { if (o.id) return; do k++; while (used.has('b' + k)); o.id = 'b' + k; used.add(o.id); });
    const pos = new Map((g.oeffnungen || []).map((o, i) => [o.id, i])), rang = o => pos.has(o.id) ? pos.get(o.id) : Infinity;
    h.oeffnungen = [...own, ...h.oeffnungen].map((o, i) => [o, i]).sort((x, y) => rang(x[0]) - rang(y[0]) || x[1] - y[1]).map(x => x[0]); // Reihenfolge wie gespeichert, neue dahinter
    const byId = new Map(fresh.raeume.filter(r => r.bestandsaufnahme).map(r => [r.bestandsaufnahme.id, r.bestandsaufnahme]));
    const src = new Map((f.raeume || []).map(r => [r.id, r]));
    const m2 = (meta || []).map(m => { const q = m.bestandsaufnahmeId && src.get(m.bestandsaufnahmeId); if (!q) return m; const b = byId.get(q.id);
      return { ...m, name: q.name || m.name, nutzung: q.nutzung || '', temp: q.temp ?? null, beheizt: q.beheizt ?? null, soll: b ? b.flaeche_m2 : m.soll }; });
    return { g: h, meta: m2 };
  }
  /* Kennung der Geometrie einer Etage in der Bestandsaufnahme (Lage, Wandlängen, -richtungen, -dicken, Nachbarn), ohne Öffnungen */
  function geoKey(f) {
    const s = JSON.stringify((f.raeume || []).map(r => [r.id, r.x, r.y, (r.segs || []).map(q => [q.dir, q.len, q.dicke, q.grenzt, q.nachbarId, q.bauteilId])]).concat([f.wd]));
    let h = 0; for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0; return (h >>> 0).toString(36);
  }

  /* Geschosse übereinander stellen wie die Bestandsaufnahme (floorAlign): Geschosse mit gleichen Außenmaßen
     (Toleranz 12 cm bzw. 1,5 %) werden mittig auf das Bezugsgeschoss (EG) geschoben; abweichende und „Lage frei“ bleiben.
     Eingabe: [{ id, name, g, lageFrei }], Ergebnis: { id: { dx, dy, st } } in mm. */
  function stapeln(fs) {
    const env = new Map(fs.map(f => { const u = umriss(f.g || { knoten: [], waende: [] }); if (u.length < 3) return [f.id, null]; const xs = u.map(p => p[0]), ys = u.map(p => p[1]), x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys); return [f.id, { w: x1 - x0, h: y1 - y0, cx: (x0 + x1) / 2, cy: (y0 + y1) / 2 }]; }));
    const out = {}; fs.forEach(f => { out[f.id] = { dx: 0, dy: 0, st: env.get(f.id) ? '' : 'leer' }; });
    const ref = fs.find(f => /^(eg|erd)/i.test(f.name || '') && env.get(f.id)) || fs.find(f => env.get(f.id)); if (!ref) return out;
    const R = env.get(ref.id), tol = (a, b) => Math.abs(a - b) <= Math.max(120, 0.015 * Math.max(a, b)); out[ref.id].st = 'bezug';
    for (const f of fs) { if (f === ref) continue; const e = env.get(f.id); if (!e) continue; if (f.lageFrei === 'ja') { out[f.id].st = 'frei'; continue; }
      out[f.id] = tol(e.w, R.w) && tol(e.h, R.h) ? { dx: Math.round(R.cx - e.cx), dy: Math.round(R.cy - e.cy), st: 'gleich' } : { dx: 0, dy: 0, st: 'abw' }; }
    return out;
  }

  /* ---- Modell aus Bestandsaufnahme und gespeichertem Stand (gemeinsam für Seite und Werkzeuge) ---- */
  function floorsFromBA(p) {
    return p.geschosse.map(f => { const r = fromBestandsaufnahme(p, f), g = r.graph; g.waende.forEach(w => delete w.src);
      const meta = r.raeume.map(x => { const q = x.bestandsaufnahme; return { name: q ? q.name : 'Raum', nutzung: q ? q.nutzung || '' : '', temp: q ? q.temp : null, beheizt: q ? q.beheizt : null, bestandsaufnahmeId: q ? q.id : null, mitte: innen(x.kontur).map(Math.round), soll: q ? q.flaeche_m2 : null }; });
      return { id: f.id, name: f.name || 'Geschoss', h: Math.round((f.geschossHoehe || 2.8) * 1000), g, meta }; });
  }
  /* Modelle vor Dez. 2026 kennen die Angrenzung nicht: an Außenwände, die in der frisch erzeugten Fassung an Erdreich,
     Nachbargebäude oder unbeheizt grenzen, wird sie einmalig nachgetragen (Geometrie bleibt). Innenwände bleiben, die Prüfung meldet sie. */
  function grenztNachtragen(g, h) {
    const N = new Map(g.knoten.map(n => [n.id, n])), M = new Map(h.knoten.map(n => [n.id, n]));
    const fr = h.waende.filter(w => w.ext && w.grenzt).map(w => { const a = M.get(w.a), b = M.get(w.b), L = Math.hypot(b.x - a.x, b.y - a.y) || 1; return { w, a, b, u: [(b.x - a.x) / L, (b.y - a.y) / L] }; });
    if (!fr.length) return g; let ch = false;
    const waende = g.waende.map(w => { if (!w.ext || w.grenzt || isHilf(w)) return w; const a = N.get(w.a), b = N.get(w.b); if (!a || !b) return w;
      const L = Math.hypot(b.x - a.x, b.y - a.y) || 1, u = [(b.x - a.x) / L, (b.y - a.y) / L], m = [(a.x + b.x) / 2, (a.y + b.y) / 2];
      const hit = fr.find(x => Math.abs(x.u[0] * u[1] - x.u[1] * u[0]) < 0.02 && (() => { const pr = segProj(m, [x.a.x, x.a.y], [x.b.x, x.b.y]); return pr.t > -0.01 && pr.t < 1.01 && pr.d <= (x.w.t + w.t) / 2 + 30; })());
      if (!hit) return w; ch = true; return { ...w, grenzt: hit.w.grenzt }; });
    return ch ? { ...g, waende } : g; }
  function floorsFromSaved(p, m) { let frisch = null; const RAND = ['erdreich', 'nachbar', 'unbeheizt'];
    return p.geschosse.map(f => { const x = (m.geschosse || []).find(y => y.id === f.id) || { knoten: [], waende: [], oeffnungen: [], raeume: [] };
      const r = syncFromBA(p, f, { knoten: x.knoten || [], waende: x.waende || [], oeffnungen: x.oeffnungen || [] }, x.raeume || []), geoAlt = !!(x.baGeo && x.baGeo !== geoKey(f));
      let g = fixOpenings(r.g, new Set(r.g.oeffnungen.filter(o => o._neu).map(o => o.wand))); g = { ...g, oeffnungen: g.oeffnungen.map(({ _neu, ...o }) => o) }; // verteilt wird nur, wo neu zugeordnete Öffnungen liegen
      if (!x.angrenzung && !geoAlt && g.waende.length && (f.raeume || []).some(q => (q.segs || []).some(s => RAND.includes(s.grenzt)))) try { frisch = frisch || floorsFromBA(p); const h = frisch.find(y => y.id === f.id); if (h) g = grenztNachtragen(g, h.g); } catch (e) { /* alte Daten: ohne Angrenzung weiter */ }
      return { id: f.id, name: f.name || 'Geschoss', h: x.geschossHoehe_mm || Math.round((f.geschossHoehe || 2.8) * 1000), g, meta: r.meta, geoAlt }; });
  }
  const metaOf = (r, meta) => ({ name: r.name, nutzung: r.nutzung, temp: r.temp, beheizt: r.beheizt, bestandsaufnahmeId: r.bestandsaufnahmeId, we: r.we || '', mitte: r.mitte, soll: ((meta || []).find(m => m.bestandsaufnahmeId && m.bestandsaufnahmeId === r.bestandsaufnahmeId) || {}).soll ?? null });
  /* Exportdokument: Höhen immer aus der Bestandsaufnahme (Höhenmodell wie Raumtool 3D), Raumhöhe je Raum, sonst lichte Höhe des Geschosses */
  function modelDoc(p, floors, version, dachP) {
    const hz = hoehen(p), mm = v => (v == null ? null : Math.round(v * 1000)), f0 = p.geschosse[0] || {};
    return { id: p.id, projektName: p.name || '', version, quelle: 'Gebäudemodell', objekt: { we: (p.objekt || {}).we ?? null, typ: (p.objekt || {}).typ || '' }, geaendert: Date.now(), bodenplatte_mm: f0.bodenD > 0 ? Math.round(f0.bodenD * 10) : null, dach: dachP || null,
      geschosse: floors.map(f => { const rs = roomsWithMeta(f.g, f.meta), bf = p.geschosse.find(x => x.id === f.id) || {}, h = hz.find(x => x.id === f.id);
        const raeume = rs.map(r => { const q = (bf.raeume || []).find(x => x.id === r.bestandsaufnahmeId); return { ...metaOf(r, f.meta), hoehe_mm: q && q.hoehe > 0 ? mm(q.hoehe) : null, ...(q && q.boden && q.boden.grenzt ? { boden: q.boden.grenzt } : {}), ...(q && q.decke && q.decke.grenzt ? { decke: q.decke.grenzt } : {}), flaeche_m2: Math.round(r.flaeche_m2 * 100) / 100, kontur: r.kontur }; });
        /* Decke als eine Platte über allen Räumen: haben alle Räume dieselbe Höhe, liegt die Rohdecke direkt darauf
           (lichte Höhe = Raumhöhe, Rohdecke = Geschosshöhe − Fußboden − lichte Höhe − Abhängung, wie im Raumtool 3D) */
        let lh = h ? mm(h.lh) : bf.hoehe ? mm(bf.hoehe) : null, rd = h ? mm(h.rde) : null, quelle = 'geschoss';
        const hs = raeume.map(r => r.hoehe_mm || lh).filter(v => v > 0);
        if (h && hs.length && hs.every(v => Math.abs(v - hs[0]) <= 5) && Math.abs(hs[0] - lh) > 5) { lh = hs[0]; rd = mm(h.Ge) - mm(h.fb) - lh - mm(h.abh); quelle = 'raeume'; }
        return { id: f.id, name: f.name, lageFrei: bf.lageFrei || null, baGeo: geoKey(bf), angrenzung: 1, geschossHoehe_mm: h ? mm(h.Ge) : f.h, lichteHoehe_mm: lh, lichteQuelle: quelle, niveau_mm: h ? mm(h.niv) : null, rohdecke_mm: rd, fussboden_mm: h ? mm(h.fb) : null, abhaengung_mm: h ? mm(h.abh) : null,
          knoten: f.g.knoten, waende: f.g.waende, oeffnungen: f.g.oeffnungen, raeume }; }) };
  }

  /* ---- Dach (v1): rechteckiger Grundriss = Außenumriss des obersten Geschosses (nach dem Übereinanderstellen) ----
     Parameter: form sattel|pult|flach, neigung (Grad), first lang|quer, kniestock, ueberTraufe, ueberOrtgang, dicke (mm),
     bezug decke (kalter Dachraum über der obersten Geschossdecke) | boden (ausgebautes Dachgeschoss ab OKFF).
     Ergebnis in mm, Modellkoordinaten (x rechts, y unten im Plan, z nach oben ab ±0): Dachflächen (Oberseite) und Giebel-/Kniestockwände. */
  function dachStandard(p) { const top = (p.geschosse || []).slice().reverse().find(f => (f.raeume || []).length) || {};
    const dg = (top.raeume || []).some(r => r.decke && r.decke.grenzt === 'aussen') || /^(dg|dach)/i.test(top.name || '');
    // über allen Räumen liegt laut Bestandsaufnahme ein beheizter Raum (z. B. Wohnung im Mehrfamilienhaus): kein Dach im Modell
    const oben = (top.raeume || []).length && (top.raeume || []).every(r => r.decke && r.decke.grenzt === 'raum');
    return { form: oben ? 'kein' : 'sattel', neigung: Number((p.objekt || {}).dachneigung) || 35, first: 'lang', kniestock: 0, ueberTraufe: 400, ueberOrtgang: 300, dicke: 250, bezug: dg ? 'boden' : 'decke' }; }
  /* Grundriss in Rechtecke zerlegen (für Dächer auf L-, T- oder U-Grundrissen): Koordinaten mit kleinen Versätzen (< tol) bündeln,
     Rasterzellen im Umriss sammeln, dann wiederholt das größte freie Rechteck nehmen. Kleine Reste (Erker, Nischen) bleiben ohne Dachteil. */
  function dachTeile(u, tol = 500) {
    if (!u || u.length < 3) return [];
    /* nahe Koordinaten (Versprünge bis tol) bündeln: außen die äußerste, innen die Koordinate, an der der Umriss am längsten verläuft
       (vorher die Mitte: bei kleinen Versprüngen lag die Traufe bis 9 cm innerhalb der Außenwand, die Wand stach durchs Dach) */
    const bund = (vs, k) => { const s = [...new Set(vs.map(v => Math.round(v)))].sort((p, q) => p - q), g = [[s[0]]]; s.slice(1).forEach(v => (v - g[g.length - 1][g[g.length - 1].length - 1] <= tol ? g[g.length - 1].push(v) : g.push([v])));
      const gew = new Map(), dazu = (c, L) => gew.set(c, (gew.get(c) || 0) + L);
      u.forEach((q, i) => { const r = u[(i + 1) % u.length], L = Math.abs(q[1 - k] - r[1 - k]); if (Math.abs(q[k] - r[k]) <= Math.max(1, 0.03 * L)) { dazu(Math.round(q[k]), L / 2); dazu(Math.round(r[k]), L / 2); } }); // auch fast achsparallele Kanten (Aufmaß)
      return g.map((x, i) => (i === 0 ? x[0] : i === g.length - 1 ? x[x.length - 1] : x.reduce((m, v) => (gew.get(v) || 0) > (gew.get(m) || 0) ? v : m, x[0]))); };
    const X = bund(u.map(q => q[0]), 0), Y = bund(u.map(q => q[1]), 1), nx = X.length - 1, ny = Y.length - 1;
    const inPoly = (x, y) => { let c = false; for (let i = 0, j = u.length - 1; i < u.length; j = i++) { const [a, b] = u[i], [e, f] = u[j]; if ((b > y) !== (f > y) && x < (e - a) * (y - b) / (f - b) + a) c = !c; } return c; };
    // Zelle gehört zum Haus, wenn ihre Mitte drin liegt oder mindestens 30 % ihrer Fläche (schräge Ecke: vorher dort kein Dach über der Wand)
    const anteil = (i, j) => { let P = u.map(q => [q[0], q[1]]); P = halbebene(P, 1, 0, -X[i]); P = halbebene(P, -1, 0, X[i + 1]); P = halbebene(P, 0, 1, -Y[j]); P = halbebene(P, 0, -1, Y[j + 1]);
      let A = 0; for (let k = 0; k < P.length; k++) { const p1 = P[k], p2 = P[(k + 1) % P.length]; A += p1[0] * p2[1] - p2[0] * p1[1]; } return Math.abs(A / 2) / Math.max(1, (X[i + 1] - X[i]) * (Y[j + 1] - Y[j])); };
    const cell = []; for (let i = 0; i < nx; i++) { cell.push([]); for (let j = 0; j < ny; j++) cell[i].push(inPoly((X[i] + X[i + 1]) / 2, (Y[j] + Y[j + 1]) / 2) || anteil(i, j) >= 0.3 ? 1 : 0); }
    const teile = [];
    for (let n = 0; n < 12; n++) { let best = null;
      for (let i0 = 0; i0 < nx; i0++) for (let j0 = 0; j0 < ny; j0++) for (let i1 = i0; i1 < nx; i1++) { if (!cell[i1][j0]) break; for (let j1 = j0; j1 < ny; j1++) {
        let ok = true; for (let i = i0; i <= i1 && ok; i++) if (cell[i][j1] !== 1) ok = false; if (!ok) break;
        let full = true; for (let i = i0; i <= i1 && full; i++) for (let j = j0; j <= j1; j++) if (cell[i][j] !== 1) { full = false; break; } if (!full) break;
        const w = X[i1 + 1] - X[i0], h = Y[j1 + 1] - Y[j0]; if (!best || w * h > best.A) best = { A: w * h, i0, i1, j0, j1, w, h }; } }
      // Hauptteil ab 1,5 m Breite und 4 m²; danach jede übrige Zelle (Vorbauten, Erker, kleine Vorsprünge: Pult-, Schlepp- oder eigenes Dach), sonst Haus ohne Dach
      if (!best || (teile.length === 0 ? Math.min(best.w, best.h) < 1500 || best.A < 4e6 : best.A < 1e5)) break;
      for (let i = best.i0; i <= best.i1; i++) for (let j = best.j0; j <= best.j1; j++) cell[i][j] = 2;
      teile.push({ x0: X[best.i0], y0: Y[best.j0], x1: X[best.i1 + 1], y1: Y[best.j1 + 1] }); }
    return teile;
  }

  // konvexes Polygon (2D-Punkte [x,y,...]) an der Halbebene a·x + b·y + c ≥ 0 abschneiden; z wird linear mitgeführt
  function halbebene(poly, a, b, c) { const out = []; poly.forEach((p, i) => { const q = poly[(i + 1) % poly.length], vp = a * p[0] + b * p[1] + c, vq = a * q[0] + b * q[1] + c;
    if (vp >= 0) out.push(p); if ((vp >= 0) !== (vq >= 0)) { const t = vp / (vp - vq); out.push(p.map((v, k) => v + (q[k] - v) * t)); } }); return out; }
  /* konvexe Stücke derselben Ebene (Grundriss) zu Polygonen vereinen: gemeinsame Kanten fallen weg, T-Stöße werden vorher geteilt.
     Bleibt ein Loch oder passt etwas nicht zusammen, kommen die Stücke unverändert zurück. */
  function verschmelzen(qs, tol = 2) {
    if (qs.length < 2) return qs;
    const V = [], grid = new Map(), id = (x, y) => { const kx = Math.round(x / tol), ky = Math.round(y / tol);
      for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) for (const i of grid.get((kx + dx) + ',' + (ky + dy)) || []) if (Math.abs(V[i][0] - x) <= tol && Math.abs(V[i][1] - y) <= tol) return i;
      V.push([x, y]); const k = kx + ',' + ky; if (!grid.has(k)) grid.set(k, []); grid.get(k).push(V.length - 1); return V.length - 1; };
    const fl = l => l.reduce((s, u, i) => { const v = l[(i + 1) % l.length]; return s + V[u][0] * V[v][1] - V[v][0] * V[u][1]; }, 0) / 2;
    let ringe = qs.map(q => { const r = q.map(p => id(p[0], p[1])).filter((v, i, a) => v !== a[(i + 1) % a.length]); if (r.length >= 3 && fl(r) < 0) r.reverse(); return r; }).filter(r => r.length >= 3);
    ringe = ringe.map(r => r.flatMap((u, i) => { const v = r[(i + 1) % r.length], [ax, ay] = V[u], dx = V[v][0] - ax, dy = V[v][1] - ay, L2 = dx * dx + dy * dy; if (L2 < 1e-9) return [u];
      const ins = []; V.forEach(([x, y], w) => { if (w === u || w === v) return; const s = ((x - ax) * dx + (y - ay) * dy) / L2; if (s <= 1e-9 || s >= 1 - 1e-9) return; const px = ax + s * dx - x, py = ay + s * dy - y; if (px * px + py * py <= tol * tol) ins.push([s, w]); });
      return [u, ...ins.sort((p, q) => p[0] - q[0]).map(p => p[1])]; }));
    const kanten = new Map(); ringe.forEach(r => r.forEach((u, i) => { const v = r[(i + 1) % r.length]; if (u === v) return; const k = u + '>' + v, rk = v + '>' + u;
      if (kanten.has(rk)) { const n = kanten.get(rk) - 1; if (n) kanten.set(rk, n); else kanten.delete(rk); } else kanten.set(k, (kanten.get(k) || 0) + 1); }));
    const aus = new Map(); for (const [k, n] of kanten) { if (n !== 1) return qs; const [u, v] = k.split('>').map(Number); if (!aus.has(u)) aus.set(u, []); aus.get(u).push(v); }
    const loops = [];
    for (;;) { const start = [...aus.keys()].find(u => aus.get(u).length); if (start == null) break;
      const loop = [start]; let prev = start, cur = aus.get(start).pop(), n = 0;
      while (cur !== start) { if (++n > 1e5) return qs; loop.push(cur); const c = aus.get(cur); if (!c || !c.length) return qs; let pick = 0;
        if (c.length > 1) { const back = Math.atan2(V[prev][1] - V[cur][1], V[prev][0] - V[cur][0]); let best = Infinity; // an Berührpunkten: engste Drehung (Schleifen bleiben einfach)
          c.forEach((w, j) => { let cw = back - Math.atan2(V[w][1] - V[cur][1], V[w][0] - V[cur][0]); while (cw <= 1e-12) cw += 2 * Math.PI; while (cw > 2 * Math.PI) cw -= 2 * Math.PI; if (cw < best) { best = cw; pick = j; } }); }
        prev = cur; cur = c.splice(pick, 1)[0]; }
      loops.push(loop); }
    const echt = loops.filter(l => Math.abs(fl(l)) > 50); if (echt.some(l => fl(l) < 0)) return qs; // Loch: Stücke behalten
    return echt.map(l => ecke(glatt(l.map(u => [V[u][0], V[u][1]])))).filter(p => p.length >= 3); }
  /* Polygon (Grundriss) bereinigen: doppelte Punkte, Punkte auf einer Geraden (bis 1 mm) und Stacheln (hin und zurück) entfernen */
  function glatt(p) { p = p.slice();
    for (let ch = true; ch && p.length >= 3;) { ch = false;
      for (let i = 0; i < p.length && p.length >= 3; i++) { const a = p[(i + p.length - 1) % p.length], b = p[i], c = p[(i + 1) % p.length], L = Math.hypot(c[0] - a[0], c[1] - a[1]), ab = Math.hypot(b[0] - a[0], b[1] - a[1]), bc = Math.hypot(c[0] - b[0], c[1] - b[1]);
        const dist = L > 1e-9 ? Math.abs((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])) / L : Math.min(ab, bc);
        const zurueck = (b[0] - a[0]) * (c[0] - b[0]) + (b[1] - a[1]) * (c[1] - b[1]) < 0 && Math.abs((b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0])) <= 1 * Math.max(ab, bc);
        if (ab < 0.5 || dist < 0.2 || zurueck) { p.splice(i, 1); ch = true; i--; } } }
    return p; }
  // Startecke mit gut bestimmter Ebene (Winkel nahe 90°, lange Kanten): die ersten Punkte bestimmen in IFC und Ansicht die Normale
  function ecke(p) { if (p.length < 4) return p; let best = 0, bw = -1;
    const sin = (o, a, b) => { const u = [a[0] - o[0], a[1] - o[1]], v = [b[0] - o[0], b[1] - o[1]], lu = Math.hypot(...u), lv = Math.hypot(...v); return Math.abs(u[0] * v[1] - u[1] * v[0]) / Math.max(1e-9, lu * lv) * Math.min(lu, lv); }; // Sinus × kürzere Kante: gerundete Punkte bestimmen die Ebene genau
    p.forEach((b, i) => { const n = p.length, w = Math.min(sin(b, p[(i + 1) % n], p[(i + n - 1) % n]), sin(b, p[(i + 1) % n], p[(i + 2) % n])); if (w > bw) { bw = w; best = i; } }); // (P0, P1, letzter) und (P0, P1, P2)
    return [...p.slice(best), ...p.slice(0, best)]; }
  const flaecheXY = q => Math.abs(q.reduce((s, p, i) => { const r = q[(i + 1) % q.length]; return s + p[0] * r[1] - r[0] * p[1]; }, 0)) / 2;
  const sauber = q => { let r = q.filter((p, i) => Math.hypot(p[0] - q[(i + 1) % q.length][0], p[1] - q[(i + 1) % q.length][1], p[2] - q[(i + 1) % q.length][2]) > 2);
    r = r.filter((p, i) => { const a = r[(i + r.length - 1) % r.length], b = r[(i + 1) % r.length], cx = (p[1] - a[1]) * (b[2] - a[2]) - (p[2] - a[2]) * (b[1] - a[1]), cy = (p[2] - a[2]) * (b[0] - a[0]) - (p[0] - a[0]) * (b[2] - a[2]), cz = (p[0] - a[0]) * (b[1] - a[1]) - (p[1] - a[1]) * (b[0] - a[0]);
      return Math.hypot(cx, cy, cz) > 1e3 * Math.max(1, Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2])) * 1e-3 * 2; }); return r; };
  const ebeneVon = (f, dk) => { const [p0, p1] = f, p2 = f.find((q, i) => i > 1 && Math.abs((p1[0] - p0[0]) * (q[1] - p0[1]) - (p1[1] - p0[1]) * (q[0] - p0[0])) > 1) || f[2];
    const det = (p1[0] - p0[0]) * (p2[1] - p0[1]) - (p1[1] - p0[1]) * (p2[0] - p0[0]), a = ((p1[2] - p0[2]) * (p2[1] - p0[1]) - (p1[1] - p0[1]) * (p2[2] - p0[2])) / det, b = ((p1[0] - p0[0]) * (p2[2] - p0[2]) - (p1[2] - p0[2]) * (p2[0] - p0[0])) / det;
    return { a, b, c: p0[2] - a * p0[0] - b * p0[1], dz: dk * Math.hypot(1, a, b) }; };

  function dach(doc, d) {
    if (!d || d.form === 'kein') return null;
    const fs = (doc.geschosse || []).filter(f => (f.waende || []).some(w => !isHilf(w))); if (!fs.length) return null;
    const top = fs[fs.length - 1], stp = stapeln((doc.geschosse || []).map(f => ({ id: f.id, name: f.name, lageFrei: f.lageFrei, g: f })))[top.id] || { dx: 0, dy: 0 };
    const U = umrisse(top); if (!U.length) return null;
    const UW = U.map(u => u.map(q => [q[0] + stp.dx, q[1] + stp.dy]));
    /* Haus schräg im Plan gezeichnet: Dach im gedrehten System rechnen (Richtung, in der die meisten Außenwände liegen, mind. die Hälfte des Umfangs),
       Ergebnis zurückdrehen; Teile und Zonen bleiben im gedrehten System (dreh: [cos, sin], Plan → System x' = x·cos + y·sin, y' = −x·sin + y·cos) */
    const drehW = (() => { const ws = []; let sum = 0; UW.forEach(u => u.forEach((p, i) => { const q = u[(i + 1) % u.length], L = Math.hypot(q[0] - p[0], q[1] - p[1]); if (L < 1) return; let a = Math.atan2(q[1] - p[1], q[0] - p[0]) % (Math.PI / 2); if (a < 0) a += Math.PI / 2; ws.push([a, L]); sum += L; }));
      const nah = (a, b) => { const d0 = Math.abs(a - b) % (Math.PI / 2); return Math.min(d0, Math.PI / 2 - d0) < 0.0175; }; let best = 0, bl = 0;
      ws.forEach(([a]) => { const l = ws.reduce((s2, [b, L]) => s2 + (nah(a, b) ? L : 0), 0); if (l > bl) { bl = l; best = a; } });
      if (bl < 0.5 * sum) return 0; let m = 0, mw = 0; ws.forEach(([b, L]) => { if (!nah(best, b)) return; let d0 = b - best; if (d0 > Math.PI / 4) d0 -= Math.PI / 2; if (d0 < -Math.PI / 4) d0 += Math.PI / 2; m += d0 * L; mw += L; }); best += m / mw;
      if (best > Math.PI / 4) best -= Math.PI / 2; if (best < -Math.PI / 4) best += Math.PI / 2; return Math.abs(best) < 0.0087 ? 0 : best; })(), dc = Math.cos(drehW), ds = Math.sin(drehW);
    const UU = drehW ? UW.map(u => u.map(([x, y]) => [x * dc + y * ds, -x * ds + y * dc])) : UW, us = UU[0], xs = UU.flat().map(q => q[0]), ys = UU.flat().map(q => q[1]);
    const H = top.geschossHoehe_mm || 2800, niv = top.niveau_mm || 0, zb = d.bezug === 'boden' ? niv : niv + H, ze = zb + (Number(d.kniestock) || 0);
    const t = Math.tan(Math.max(0, Math.min(75, Number(d.neigung) || 0)) * Math.PI / 180), ut = Number(d.ueberTraufe) || 0, uo = Number(d.ueberOrtgang) || 0;
    const tw = Math.max(...top.waende.filter(w => w.ext && !isHilf(w)).map(w => w.t), 240), dk = Number(d.dicke) || 250;
    const walm = d.form === 'walm' || d.form === 'zelt';
    // Dachteile: ein Rechteck über alles (wie bisher) oder Zerlegung des Umrisses (L-, T-, U-Grundriss)
    let rects = d.teileModus === 'rechteck' ? [] : UU.flatMap(u => dachTeile(u));
    if (rects.length < 2 || d.form === 'flach') rects = [{ x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys) }];
    const teile = [], E = 50;
    rects.forEach((r, i) => { const lx = r.x1 - r.x0, ly = r.y1 - r.y0; let alongX, innen = null, nb = null;
      if (i === 0) alongX = walm ? lx >= ly : (d.first === 'quer') !== (lx >= ly);
      else { // Anbau: First senkrecht zur längsten gemeinsamen Kante mit einem schon gesetzten Teil
        let bestL = 0; teile.forEach(q => { const R = q.r, ox = Math.min(r.x1, R.x1) - Math.max(r.x0, R.x0), oy = Math.min(r.y1, R.y1) - Math.max(r.y0, R.y0);
          if (oy > bestL && Math.abs(r.x0 - R.x1) < E) { bestL = oy; innen = 'x0'; nb = q; } if (oy > bestL && Math.abs(r.x1 - R.x0) < E) { bestL = oy; innen = 'x1'; nb = q; }
          if (ox > bestL && Math.abs(r.y0 - R.y1) < E) { bestL = ox; innen = 'y0'; nb = q; } if (ox > bestL && Math.abs(r.y1 - R.y0) < E) { bestL = ox; innen = 'y1'; nb = q; } });
        alongX = innen ? innen[0] === 'x' : lx >= ly;
        // schmaler Streifen am Nachbarn (Vorbau, Abseite): an Traufe oder Walm des Nachbarn Schlepp- oder Flachdach, an dessen Giebel ein eigener Giebel (beim Bauen entschieden)
        if (innen && d.form !== 'flach') { const proj = innen[0] === 'x' ? lx : ly, along = innen[0] === 'x' ? ly : lx;
          if (proj < 2500 || proj < 0.4 * along) {
            const R = nb.r, inw = { x0: [-1, 0], x1: [1, 0], y0: [0, -1], y1: [0, 1] }[innen], mx = innen[0] === 'x' ? [innen === 'x0' ? r.x0 - 100 : r.x1 + 100, (Math.max(r.y0, R.y0) + Math.min(r.y1, R.y1)) / 2] : [(Math.max(r.x0, R.x0) + Math.min(r.x1, R.x1)) / 2, innen === 'y0' ? r.y0 - 100 : r.y1 + 100];
            teile.push({ r, alongX: innen[0] === 'y', kontakt: innen, nb, typ: 'streifen', hoch: innen[1] === '0' ? 'b0' : 'b1', ext: 0, mx, inw }); return; } } }
      teile.push({ r, alongX, innen, nb, ext: 0 }); });
    /* Dach aus Teilen (Rechtecke des Umrisses). Jeder Teil hat Flächen über seinem Rechteck samt Überständen; sichtbar ist je Punkt der höchste
       Teil, dessen Zone den Punkt enthält. Zonen: das Rechteck (Kern), die Verlängerung eines Anbaus in den Nachbarn und Überstände nur an
       Außenseiten – kein Überstand ragt über ein anderes Dach, keine Lücke über dem Haus. Sprünge zwischen Teilen schließen Wände. */
    const zEb = (eb, x, y) => Math.min(...eb.map(e => e.a * x + e.b * y + e.c));
    const inR = (Q, x, y, tol = 1) => x >= Q[0] - tol && x <= Q[2] + tol && y >= Q[1] - tol && y <= Q[3] + tol;
    const rh = Q => [[1, 0, -Q[0]], [-1, 0, Q[2]], [0, 1, -Q[1]], [0, -1, Q[3]]]; // Halbebenen eines Rechtecks [x0, y0, x1, y1]
    const mitZ = (q, e) => q.map(p => [p[0], p[1], e.a * p[0] + e.b * p[1] + e.c]);
    const bauen = T => { const r = T.r;
      if (T.typ === 'streifen') { const N = T.nb, pl = N.eb.reduce((m, e) => (e.a * T.mx[0] + e.b * T.mx[1] + e.c < m.a * T.mx[0] + m.b * T.mx[1] + m.c ? e : m)), steigt = pl.a * T.inw[0] + pl.b * T.inw[1] > 0.05;
        // am Giebel des Nachbarn: eigener Giebel, First senkrecht zur Kontaktkante (liegt nie über dem Nachbardach); sonst Schleppdach (ausgebaut) oder Flach-/Pultdach bis unter das Nachbardach
        const R = N.r, ax = T.kontakt[0] === 'y', innerhalb = ax ? r.x0 >= R.x0 - E && r.x1 <= R.x1 + E : r.y0 >= R.y0 - E && r.y1 <= R.y1 + E; // ragt der Streifen seitlich über den Nachbarn, läge ein eigener Giebel höher
        if (!steigt && !N.typ && innerhalb) { T.typ = null; T.innen = T.kontakt; T.alongX = T.kontakt[0] === 'x'; }
        else { T.typ = 'pult'; if (steigt && d.bezug === 'boden') { // Schleppdach nur, solange es an der Außenwand des Streifens noch 1 m über dem Boden liegt (sonst flacheres Pultdach)
          const proj = T.kontakt[0] === 'x' ? r.x1 - r.x0 : r.y1 - r.y0, sl = Math.hypot(pl.a, pl.b); if (zb + 1000 <= zEb(N.eb, T.mx[0] - T.inw[0] * 100, T.mx[1] - T.inw[1] * 100) - proj * sl) T.typ = 'schlepp'; } } }
      const alongX = T.alongX, P = (a, b, z) => (alongX ? [a, b, z] : [b, a, z]);
      const A0 = alongX ? r.x0 : r.y0, A1 = alongX ? r.x1 : r.y1, B0 = alongX ? r.y0 : r.x0, B1 = alongX ? r.y1 : r.x1, bm = (B0 + B1) / 2;
      const k0 = T.innen === (alongX ? 'x0' : 'y0'), k1 = T.innen === (alongX ? 'x1' : 'y1'), a0e = k0 ? A0 - T.ext : A0, a1e = k1 ? A1 + T.ext : A1, in0 = k0 && !T.durch, in1 = k1 && !T.durch;
      const oA = walm && !T.typ ? ut : uo, fl = [], box = (zAt) => [[a0e - oA, B0 - ut], [a1e + oA, B0 - ut], [a1e + oA, B1 + ut], [a0e - oA, B1 + ut]].map(([a, b]) => P(a, b, zAt(a, b)));
      if (T.typ === 'schlepp') { // Flächen des Nachbardachs verlängert (auch dessen Walm): je Ebene das Gebiet, in dem sie die tiefste ist
        const eb = T.nb.eb; eb.forEach((e, k) => { let q = mitZ(box(() => 0), e); eb.forEach((g, m) => { if (m !== k && q.length >= 3) q = halbebene(q, g.a - e.a, g.b - e.b, g.c - e.c + (m < k ? -1e-6 : 0)); }); if (q.length >= 3 && flaecheXY(q) > 1) fl.push(q); }); }
      else if (T.typ === 'pult') { // Hochkante nirgends über dem Nachbardach (an dessen Traufe also flach auf Traufhöhe)
        const hb0 = T.hoch === 'b0', N = T.nb.r, bk = hb0 ? B0 : B1, c0 = Math.max(A0, alongX ? N.x0 : N.y0), c1 = Math.min(A1, alongX ? N.x1 : N.y1); let zH = Infinity;
        for (let s = 0; s <= 20; s++) { const a = c0 + (c1 - c0) * s / 20, [x, y] = alongX ? [a, bk] : [bk, a]; zH = Math.min(zH, zEb(T.nb.eb, x, y)); }
        /* im Dachgeschoss: Außenwand mindestens 1 m hoch, soweit das Nachbardach reicht; reicht es nicht einmal 1 m über den Boden (Traufe ohne
           Kniestock), ein Flachdach in Geschosshöhe (Anbau): sonst hätte der Raum darunter keine Höhe */
        const flachDG = d.bezug === 'boden' && zH < zb + 1000, zLo = flachDG ? zb + H : d.bezug === 'boden' ? Math.min(zH, Math.max(zH - (B1 - B0) * t, zb + 1000)) : Math.min(ze, zH), sp = flachDG ? 0 : Math.max(0, Math.min(t, (zH - zLo) / Math.max(B1 - B0, 1)));
        fl.push(box((a, b) => zLo + (hb0 ? B1 - b : b - B0) * sp)); }
      else if (d.form === 'flach') fl.push(box(() => ze));
      else if (d.form === 'pult') fl.push(box((a, b) => ze + (b - B0) * t));
      else if (walm) { /* Walm- und Zeltdach: Traufe ringsum gleich hoch, Überstand Traufe auf allen Seiten; am Kontaktende kein Walm */
        const a0 = a0e - ut, a1 = a1e + ut, b0 = B0 - ut, b1 = B1 + ut, hb = (b1 - b0) / 2;
        let r0 = in0 ? a0 : a0 + hb, r1 = in1 ? a1 : a1 - hb; const spitze = !in0 && !in1 && (d.form === 'zelt' || r1 - r0 < 10);
        /* Spitze über einem Rechteck: die Flächen der langen Seite sind flacher; die Traufe so hoch, dass auch diese an der Außenwand die
           Traufhöhe erreichen (vorher lag die Dachhaut dort bis 7 cm unter der Wandkrone, die Wand stach durchs Dach) */
        const ha = (a1 - a0) / 2, tFlach = spitze ? t * Math.min(hb, ha) / Math.max(hb, ha, 1) : t, zt = ze - ut * tFlach, zr = zt + hb * t;
        if (spitze) r0 = r1 = (a0 + a1) / 2; if (r1 < r0) r0 = r1 = in0 ? Math.max(a0, r1) : Math.min(a1, r0);
        const zp = r1 - r0 < 10 && !in0 && !in1 ? zt + Math.min(hb, (a1 - a0) / 2) * t : zr;
        const L1 = [P(a0, b0, zt), P(a1, b0, zt), P(r1, bm, zp)], L2 = [P(a1, b1, zt), P(a0, b1, zt), P(r0, bm, zp)];
        if (r1 > r0 + 1) { L1.push(P(r0, bm, zp)); L2.push(P(r1, bm, zp)); }
        fl.push(L1, L2); if (!in0) fl.push([P(a0, b1, zt), P(a0, b0, zt), P(r0, bm, zp)]); if (!in1) fl.push([P(a1, b0, zt), P(a1, b1, zt), P(r1, bm, zp)]);
      } else { // Satteldach
        const zr = ze + (bm - B0) * t, zt = ze - ut * t;
        fl.push([P(a0e - oA, B0 - ut, zt), P(a1e + oA, B0 - ut, zt), P(a1e + oA, bm, zr), P(a0e - oA, bm, zr)]);
        fl.push([P(a0e - oA, B1 + ut, zt), P(a1e + oA, B1 + ut, zt), P(a1e + oA, bm, zr), P(a0e - oA, bm, zr)]);
      }
      T.fl = fl; T.eb = fl.map(f => ebeneVon(f, dk)); T.A = [A0, A1, B0, B1]; };
    // Kern je Teil; ein Anbau läuft so weit in den Nachbarn, bis sein Dach unter dessen Dach verschwindet (sonst ganz hindurch, Giebel am anderen Ende)
    teile.forEach((T, i) => { bauen(T); T.kern = [[T.r.x0, T.r.y0, T.r.x1, T.r.y1]];
      if (!T.innen || !T.nb || T.typ) return;
      const N = T.nb.r, ax = T.alongX, k0 = T.innen === (ax ? 'x0' : 'y0'), depth = ax ? N.x1 - N.x0 : N.y1 - N.y0;
      const lat = ax ? [Math.max(T.r.y0, N.y0), Math.min(T.r.y1, N.y1)] : [Math.max(T.r.x0, N.x0), Math.min(T.r.x1, N.x1)]; if (lat[1] - lat[0] < 10) return;
      const zK = (x, y) => teile.slice(0, i).reduce((m, Q) => (Q.kern.some(K => inR(K, x, y)) ? Math.max(m, zEb(Q.eb, x, y)) : m), -Infinity), stufen = [];
      for (let e = 0; e < depth; e += 100) stufen.push(e); stufen.push(depth);
      let verdeckt = false;
      for (const ext of stufen) { T.ext = ext; bauen(T); const a = k0 ? T.A[0] - ext : T.A[1] + ext; verdeckt = true;
        for (let s = 0; s <= 20 && verdeckt; s++) { const b = lat[0] + (lat[1] - lat[0]) * s / 20, [x, y] = ax ? [a, b] : [b, a], zo = zK(x, y); if (zo > -Infinity && zEb(T.eb, x, y) > zo + 1) verdeckt = false; }
        if (verdeckt) break; }
      if (!verdeckt) { T.durch = true; T.ext = depth; bauen(T); }
      if (T.ext > 0) { const a = k0 ? T.A[0] - T.ext : T.A[1] + T.ext, [p, q] = k0 ? [a, T.A[0]] : [T.A[1], a]; T.kern.push(ax ? [p, lat[0], q, lat[1]] : [lat[0], p, lat[1], q]); } });
    // Außenabschnitte einer Kernseite: dahinter liegt kein Kern (auch keines anderen Teils)
    const kerne = teile.flatMap(T => T.kern), SI = { x0: 0, y0: 1, x1: 2, y1: 3 };
    const aussen = (K, s) => { const sax = s[0] === 'x', p = K[SI[s]] + (s[1] === '0' ? -3 : 3); let frei = [[sax ? K[1] : K[0], sax ? K[3] : K[2]]];
      kerne.forEach(Q => { if (Q === K) return; const [q0, q1, c0, c1] = sax ? [Q[1], Q[3], Q[0], Q[2]] : [Q[0], Q[2], Q[1], Q[3]]; if (p <= c0 || p >= c1) return;
        frei = frei.flatMap(([u, v]) => [[u, Math.min(v, q0)], [Math.max(u, q1), v]].filter(([a, b]) => b - a > 1)); });
      return frei; };
    const minus = (Q, K) => { if (K[0] >= Q[2] || K[2] <= Q[0] || K[1] >= Q[3] || K[3] <= Q[1]) return [Q]; const out = [], y0 = Math.max(Q[1], K[1]), y1 = Math.min(Q[3], K[3]);
      if (K[1] > Q[1]) out.push([Q[0], Q[1], Q[2], K[1]]); if (K[3] < Q[3]) out.push([Q[0], K[3], Q[2], Q[3]]); if (K[0] > Q[0]) out.push([Q[0], y0, K[0], y1]); if (K[2] < Q[2]) out.push([K[2], y0, Q[2], y1]);
      return out.filter(S => S[2] - S[0] > 1 && S[3] - S[1] > 1); };
    teile.forEach(T => { const ax = T.alongX, oA = walm && !T.typ ? ut : uo, st = [];
      const seiten = K => (ax ? [['y0', ut, 1], ['y1', ut, 1], ['x0', oA, 0], ['x1', oA, 0]] : [['x0', ut, 1], ['x1', ut, 1], ['y0', oA, 0], ['y1', oA, 0]]);
      T.kern.forEach((K, ki) => { const frei = {}; seiten(K).forEach(([s]) => { frei[s] = aussen(K, s); });
        seiten(K).forEach(([s, o, lang]) => { if (o < 1) return; const sax = s[0] === 'x', c = K[SI[s]], dir = s[1] === '0' ? -1 : 1, lo = sax ? K[1] : K[0], hi = sax ? K[3] : K[2];
          if (ki > 0 && (lang || !T.durch || s !== T.innen)) return; // Verlängerung: Überstand nur am freien Ende (ganz hindurch)
          frei[s].forEach(([u0, u1]) => { let v0 = u0, v1 = u1;
            if (lang) { const [e0, e1] = sax ? ['y0', 'y1'] : ['x0', 'x1'], fr = (e, pos) => frei[e].some(([a, b]) => pos >= a - 1 && pos <= b + 1); // Traufseite: an äußeren Ecken um den Überstand der Stirnseite weiter
              if (Math.abs(u0 - lo) < 1 && fr(e0, c)) v0 = lo - oA; if (Math.abs(u1 - hi) < 1 && fr(e1, c)) v1 = hi + oA; }
            const w0 = Math.min(c, c + dir * o), w1 = Math.max(c, c + dir * o); st.push(sax ? [w0, v0, w1, v1] : [v0, w0, v1, w1]); }); }); });
      // Überstände: nicht in Kerne hinein, untereinander ohne Überlappung (sonst doppelte Stücke)
      let Z = []; st.forEach(S => { let pz = [S]; kerne.forEach(K => { pz = pz.flatMap(Q => minus(Q, K)); }); Z.forEach(Y => { pz = pz.flatMap(Q => minus(Q, Y)); }); Z.push(...pz); });
      T.zonen = [...T.kern, ...Z]; });
    // sichtbare Teile der Flächen: je Fläche die Zonen ihres Teils, ohne was unter dem Dach eines anderen Teils liegt (konvexe Differenz); gleiche Ebenen werden vereint
    const roh = [], bbox = q => { let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity; q.forEach(p => { x0 = Math.min(x0, p[0]); y0 = Math.min(y0, p[1]); x1 = Math.max(x1, p[0]); y1 = Math.max(y1, p[1]); }); return [x0, y0, x1, y1]; };
    teile.forEach((T, i) => T.fl.forEach((f, k) => { const e = T.eb[k]; let st = [];
      if (teile.length === 1) st = [f];
      else T.zonen.forEach(Z => { let q = f; for (const h of rh(Z)) { if (q.length < 3) break; q = halbebene(q, ...h); } if (q.length >= 3 && flaecheXY(q) > 1) st.push(q); });
      teile.forEach((Q, j) => { if (j === i) return; const eps = j < i ? 0.01 : -0.01;
        Q.zonen.forEach(Z => { if (!st.length) return; const hs = [...rh(Z), ...Q.eb.map(g => [g.a - e.a, g.b - e.b, g.c - e.c + eps])];
          st = st.flatMap(p => { const b = bbox(p); if (b[0] >= Z[2] || b[2] <= Z[0] || b[1] >= Z[3] || b[3] <= Z[1]) return [p];
            const neu = []; let rest = p; for (const [a, bb, c] of hs) { const aus = halbebene(rest, -a, -bb, -c); if (aus.length >= 3 && flaecheXY(aus) > 1) neu.push(aus); rest = halbebene(rest, a, bb, c); if (rest.length < 3) break; } return neu; }); }); });
      st.forEach(q => roh.push({ e, q })); }));
    const gruppen = []; roh.forEach(({ e, q }) => { let G = gruppen.find(H => Math.abs(H.e.a - e.a) < 1e-7 && Math.abs(H.e.b - e.b) < 1e-7 && Math.abs(H.e.c - e.c) < 0.5); if (!G) gruppen.push(G = { e, qs: [] }); G.qs.push(q); });
    const flaechen = [], ebenen = [];
    gruppen.forEach(G => verschmelzen(G.qs).forEach(q => { const p = G.qs.length === 1 ? q : mitZ(ecke(glatt(q)), G.e); if (p.length >= 3 && flaecheXY(p) > 100) { flaechen.push(p); ebenen.push(G.e); } }));
    /* Wände im kalten Dachraum (Dach auf der Decke): an Außenseiten der Kerne von der Decke bis unter das Dach (Giebel, Kniestock, Hochseite),
       an Grenzen zwischen Teilen, wo das Dach springt (Giebel über einem niedrigeren Anbau) */
    const waende = [], dg = d.bezug === 'boden'; // im Dachgeschoss nur Wände an Stufen zwischen Dachteilen (vom unteren Dach bis unter das obere), Außenwände kommen aus dem Grundriss
    {
      const deckt = (T, x, y) => T.zonen.some(Z => inR(Z, x, y, 0.01)), alleEb = teile.flatMap(T => T.eb), belegt = new Map(); // belegt: Wandlinie → schon erzeugte Abschnitte
      const oben = (x, y) => teile.reduce((m, T) => (deckt(T, x, y) ? Math.max(m, zEb(T.eb, x, y)) : m), -Infinity);
      const unten = (x, y) => teile.reduce((m, T) => (deckt(T, x, y) ? Math.max(m, Math.min(...T.eb.map(e => e.a * x + e.b * y + e.c - e.dz))) : m), -Infinity);
      teile.forEach(T => { const reihe = T.alongX ? ['y0', 'y1', 'x0', 'x1'] : ['x0', 'x1', 'y0', 'y1'];
        T.kern.forEach(K => reihe.forEach(s => { const sax = s[0] === 'x', c = K[SI[s]], dir = s[1] === '0' ? -1 : 1, lo = sax ? K[1] : K[0], hi = sax ? K[3] : K[2], pt = (u, off) => (sax ? [c + dir * off, u] : [u, c + dir * off]);
          const frei = aussen(K, s), istAussen = u => frei.some(([p, q]) => u > p - 1 && u < q + 1), /* ±1 mm: die Wand läuft ohne Spalt in den Giebel über einem Nachbarteil weiter */ us = new Set([lo + 0.5, hi - 0.5]);
          frei.forEach(([p, q]) => [p, q].forEach(u => { us.add(u - 0.5); us.add(u + 0.5); }));
          for (let p = 0; p < alleEb.length; p++) for (let q = p + 1; q < alleEb.length; q++) { const F = alleEb[p], G = alleEb[q];
            for (const dc of [F.c - G.c, (F.c - F.dz) - (G.c - G.dz), F.c - F.dz - G.c, F.c - G.c + G.dz]) { const da = F.a - G.a, db = F.b - G.b, u = sax ? (Math.abs(db) > 1e-12 ? -(da * c + dc) / db : NaN) : (Math.abs(da) > 1e-12 ? -(db * c + dc) / da : NaN); if (u > lo && u < hi) us.add(u); } }
          teile.forEach(Q => Q.zonen.forEach(Z => [sax ? Z[1] : Z[0], sax ? Z[3] : Z[2]].forEach(u => { if (u > lo + 1 && u < hi - 1) { us.add(u - 0.5); us.add(u + 0.5); } })));
          // je Abschnitt zwischen Stützstellen linear: außen ganz, innen nur, wo die Unterseite dieses Teils über dem Dach dahinter liegt; nur über der Decke
          const prof = [...us].filter(u => u >= lo && u <= hi).sort((p, q) => p - q).map(u => { const [xi, yi] = pt(u, -2), [xo, yo] = pt(u, 2), un = unten(xi, yi), ob = oben(xo, yo); return { u, un, ob: dg ? Math.max(zb, ob) : zb, g: Math.max(-1e6, Math.min(1e6, un - ob)) }; }), stk = []; // außen ohne Dach dahinter: g begrenzt (sonst ∞/∞)
          for (let k = 1; k < prof.length; k++) { const p = prof[k - 1], q = prof[k], L = q.u - p.u; if (L < 1e-6 || p.un === -Infinity || q.un === -Infinity) continue;
            const ab = (f0, f1) => (f0 > 0 && f1 > 0 ? [0, 1] : f0 <= 0 && f1 <= 0 ? null : f0 > 0 ? [0, f0 / (f0 - f1)] : [f0 / (f0 - f1), 1]);
            const au = istAussen((p.u + q.u) / 2); if (dg && au) continue; let w = au ? [0, 1] : ab(p.g, q.g); if (!w) continue; // Dachgeschoss: Außenseiten trägt der Grundriss
            const v = ab(p.un - zb, q.un - zb); if (!v) continue; w = [Math.max(w[0], v[0]), Math.min(w[1], v[1])]; if (w[1] - w[0] < 1e-9) continue;
            stk.push(w.map(f => [p.u + L * f, p.un + (q.un - p.un) * f, p.ob + (q.ob - p.ob) * f])); }
          /* schon belegte Abschnitte derselben Wandlinie (gleiche Seite) weglassen: ein Teil mit zweitem Kern im Nachbarteil (Durchgang) liefert
             sonst dieselbe Wand noch einmal (Höhen aus der Hüllfläche, also auf der Überlappung gleich) – doppelte Wandfläche im IFC */
          const bKey = (sax ? 'x' : 'y') + '|' + Math.round(c) + '|' + dir, bel = belegt.get(bKey) || [], stk2 = [];
          stk.forEach(([A, B]) => { let segs = [[A[0], B[0]]]; bel.forEach(([b0, b1]) => { segs = segs.flatMap(([s0, s1]) => (b1 <= s0 + 1e-6 || b0 >= s1 - 1e-6 ? [[s0, s1]] : [[s0, Math.min(s1, b0)], [Math.max(s0, b1), s1]].filter(([x, y]) => y - x > 1e-6))); });
            const at = u => { const f = B[0] - A[0] > 1e-9 ? (u - A[0]) / (B[0] - A[0]) : 0; return [u, A[1] + (B[1] - A[1]) * f, A[2] + (B[2] - A[2]) * f]; }; segs.forEach(([s0, s1]) => stk2.push([at(s0), at(s1)])); });
          stk.forEach(([A, B]) => bel.push([A[0], B[0]])); belegt.set(bKey, bel);
          const runs = []; stk2.forEach(([A, B]) => { const r = runs[runs.length - 1]; if (r && Math.abs(r[r.length - 1][0] - A[0]) < 1e-6) r.push(B); else runs.push([A, B]); });
          runs.forEach(run => { const top = []; // Punkte auf einer Geraden weglassen (Abstand zur Geraden durch die behaltenen Nachbarn unter 0,5 mm)
            run.forEach(q => { while (top.length >= 2) { const a = top[top.length - 2], b = top[top.length - 1], L = Math.hypot(q[0] - a[0], q[1] - a[1]); if (L > 1e-9 && Math.abs((b[0] - a[0]) * (q[1] - a[1]) - (b[1] - a[1]) * (q[0] - a[0])) / L >= 0.5) break; top.pop(); } top.push(q); });
            if (top[top.length - 1][0] - top[0][0] < 10) return; const zs = top.map(q => q[1]); if (Math.max(...zs) <= zb + 10) return;
            const unt = []; run.forEach(q => { const r = [q[0], q[2]]; while (unt.length >= 2) { const a = unt[unt.length - 2], b = unt[unt.length - 1], L = Math.hypot(r[0] - a[0], r[1] - a[1]); if (L > 1e-9 && Math.abs((b[0] - a[0]) * (r[1] - a[1]) - (b[1] - a[1]) * (r[0] - a[0])) / L >= 0.5) break; unt.pop(); } unt.push(r); });
            const pts = [...unt.map(([u, z]) => [...pt(u, 0), z]), ...top.slice().reverse().map(([u, z]) => [...pt(u, 0), z])]
              .filter((q, i, a) => { const r = a[(i + 1) % a.length]; return Math.hypot(q[0] - r[0], q[1] - r[1], q[2] - r[2]) > 1; });
            if (pts.length >= 3) waende.push({ name: Math.max(...zs) - Math.min(...zs) >= 5 ? 'Giebelwand' : Math.max(...zs) < ze ? 'Kniestock' : 'Außenwand Hochseite', pts, innen: sax ? [-dir, 0] : [0, -dir] }); }); })); }); } // innen: Richtung der Wanddicke (in den Kern des Teils)
    const R = q => q.map(v => Math.round(v));
    const wl = waende;
    if (drehW) { const zuPlan = p => [p[0] * dc - p[1] * ds, p[0] * ds + p[1] * dc, ...p.slice(2)]; // Ergebnis zurück in den Plan
      new Set(teile.flatMap(T => T.eb)).forEach(e => { const a = e.a * dc - e.b * ds, b = e.a * ds + e.b * dc; e.a = a; e.b = b; });
      flaechen.forEach((q, k) => { flaechen[k] = q.map(zuPlan); }); waende.forEach(w => { w.pts = w.pts.map(zuPlan); w.innen = zuPlan(w.innen); }); roh.forEach(r => { r.q = r.q.map(zuPlan); }); }
    /* Dachflächenfenster: auf Fläche k, Mitte längs der Traufe (ab erster Traufecke), Unterkante über Rohfußboden des obersten
       Geschosses (an der Dachunterseite gemessen), Breite × Höhe (Höhe entlang der Schräge) */
    /* Dachflächenfenster: Bezug ist die Traufkante (tiefste waagrechte Kante der Fläche, „Mitte“ = Abstand von deren Ecke), sonst die
       Höhenlinie durch den tiefsten Punkt. Unterkante über dem Boden des Dachraums. Ohne „Mitte“ sitzt das Fenster mittig im größten Bereich,
       in den es passt; passt = ganz auf der Fläche (sonst meldet die Prüfung es, und die IFC lässt es weg). */
    const belegt = new Map(); // je Fläche schon gesetzte Fenster [s0, s1, t0, t1]
    const fenster = d.form === 'flach' ? [] : (d.fenster || []).map((w, i) => { const k = w.flaeche | 0, q = flaechen[k], Eb = ebenen[k]; if (!q || !Eb) return null;
      const g = Math.hypot(Eb.a, Eb.b); if (g < 0.02) return null; let hd = [Eb.a / g, Eb.b / g], e, p0, L;
      let ei = -1, ez = Infinity; q.forEach((c, j) => { const n2 = q[(j + 1) % q.length]; if (Math.abs(c[2] - n2[2]) < 2 && Math.hypot(n2[0] - c[0], n2[1] - c[1]) > 300 && (c[2] + n2[2]) / 2 < ez) { ez = (c[2] + n2[2]) / 2; ei = j; } });
      if (ei >= 0) { const a0 = q[ei], a1 = q[(ei + 1) % q.length]; L = Math.hypot(a1[0] - a0[0], a1[1] - a0[1]); p0 = a0; e = [(a1[0] - a0[0]) / L, (a1[1] - a0[1]) / L, 0]; hd = [-e[1], e[0]]; if (Eb.a * hd[0] + Eb.b * hd[1] < 0) hd = [-hd[0], -hd[1]]; }
      else { e = [-hd[1], hd[0], 0]; const lo = q.reduce((m, c) => (c[2] < m[2] ? c : m)), ss = q.map(c => (c[0] - lo[0]) * e[0] + (c[1] - lo[1]) * e[1]), s0 = Math.min(...ss); p0 = [lo[0] + e[0] * s0, lo[1] + e[1] * s0, lo[2]]; L = Math.max(...ss) - s0; }
      if (L < 1) return null;
      const sl = Eb.a * hd[0] + Eb.b * hd[1]; if (sl < 0.02) return null; const ca = 1 / Math.hypot(1, sl), uu = [hd[0] * ca, hd[1] * ca, sl * ca];
      const lim = (v, lo, hi, def) => (Number.isFinite(Number(v)) && v !== null && v !== '' ? Math.max(lo, Math.min(hi, Number(v))) : def), B = lim(w.breite, 100, 5000, 780) || 780, Hh = lim(w.hoehe, 100, 5000, 1180) || 1180, zTop = zb + lim(w.unterkante, 0, 20000, 1000) + Eb.dz, z00 = Eb.a * p0[0] + Eb.b * p0[1] + Eb.c, t0 = (zTop - z00) / uu[2];
      // Fläche in Fensterkoordinaten (s entlang der Traufe, t die Fläche hinauf)
      const st = q.map(c => [(c[0] - p0[0]) * e[0] + (c[1] - p0[1]) * e[1], ((c[0] - p0[0]) * hd[0] + (c[1] - p0[1]) * hd[1]) / ca]);
      const drin = (x, y) => { let c = false; for (let a = 0, b = st.length - 1; a < st.length; b = a++) { const [x1, y1] = st[a], [x2, y2] = st[b]; if ((y1 > y) !== (y2 > y) && x < (x2 - x1) * (y - y1) / (y2 - y1) + x1) c = !c; } return c; };
      const passtBei = (m, rand = 0) => { const s0 = m - B / 2 - rand, s1 = m + B / 2 + rand, u0 = t0 - rand, u1 = t0 + Hh + rand;
        if (![[s0, u0], [s1, u0], [s1, u1], [s0, u1]].every(([x, y]) => drin(x, y))) return false;
        return !st.some(([x, y]) => x > s0 + 0.5 && x < s1 - 0.5 && y > u0 + 0.5 && y < u1 - 0.5) && !st.some(([x1, y1], j) => { const [x2, y2] = st[(j + 1) % st.length]; // Kante quer durchs Fenster
          for (const y of [u0, u1]) if ((y1 - y) * (y2 - y) < 0) { const x = x1 + (x2 - x1) * (y - y1) / (y2 - y1); if (x > s0 + 0.5 && x < s1 - 0.5) return true; }
          for (const x of [s0, s1]) if ((x1 - x) * (x2 - x) < 0) { const y = y1 + (y2 - y1) * (x - x1) / (x2 - x1); if (y > u0 + 0.5 && y < u1 - 0.5) return true; } return false; }); };
      const vor = belegt.get(k) || [], frei = (m, rand = 0) => !vor.some(([a0, a1, b0, b1]) => m - B / 2 - rand < a1 && m + B / 2 + rand > a0 && t0 - rand < b1 && t0 + Hh + rand > b0);
      const frei0 = w.mitte == null || !Number.isFinite(Number(w.mitte)); let m = frei0 ? L / 2 : Number(w.mitte);
      if (frei0 && !(passtBei(m, 100) && frei(m, 100))) { // freie Lage: Mittelpunkte, an denen das Fenster mit 10 cm Rand passt, mittig im größten Bereich
        const xs = st.map(c => c[0]), lo = Math.min(...xs), hi = Math.max(...xs), N = 200, ok = []; for (let j = 0; j <= N; j++) { const mm = lo + (hi - lo) * j / N; if (passtBei(mm, 100) && frei(mm, 100)) ok.push(j); }
        let best = null; for (let j = 0; j < ok.length;) { let k2 = j; while (k2 + 1 < ok.length && ok[k2 + 1] === ok[k2] + 1) k2++; if (!best || k2 - j > best[1] - best[0]) best = [ok[j], ok[k2]]; j = k2 + 1; }
        if (best) m = lo + (hi - lo) * (best[0] + best[1]) / 2 / N; }
      const at = (sx, tx) => [p0[0] + e[0] * sx + uu[0] * tx, p0[1] + e[1] * sx + uu[1] * tx, z00 + uu[2] * tx];
      let n = [e[1] * uu[2] - e[2] * uu[1], e[2] * uu[0] - e[0] * uu[2], e[0] * uu[1] - e[1] * uu[0]]; if (n[2] < 0) n = n.map(v => -v);
      const ueberlappt = !frei(m); vor.push([m - B / 2, m + B / 2, t0, t0 + Hh]); belegt.set(k, vor);
      return { id: w.id || 'df' + (i + 1), nr: i + 1, flaeche: k, breite: B, hoehe: Hh, unterkante: lim(w.unterkante, 0, 20000, 1000), e, u: uu, n, mitte: Math.round(m), passt: passtBei(m), ueberlappt, ecken: [at(m - B / 2, t0), at(m + B / 2, t0), at(m + B / 2, t0 + Hh), at(m - B / 2, t0 + Hh)], laenge: L }; }).filter(Boolean);
    return { form: d.form, bezug: d.bezug === 'boden' ? 'boden' : 'decke', ebenen, fenster, geschoss: top.id, dicke: dk, wanddicke: tw, flaechen: flaechen.map(f => f.map(R)), waende: wl.map(w => ({ name: w.name, pts: w.pts.map(R), innen: w.innen.map(v => Math.round(v * 1e6) / 1e6) })),
      teile: teile.map(T => { const zonen = T.zonen.map(Z => Z.map(Math.round)); return { rect: [T.r.x0, T.r.y0, T.r.x1, T.r.y1].map(Math.round), fp: [0, 1, 2, 3].map(k => (k < 2 ? Math.min : Math.max)(...zonen.map(Z => Z[k]))), zonen, kern: T.kern.map(Z => Z.map(Math.round)), first: T.alongX ? 'x' : 'y', innen: T.innen, typ: T.typ || null, ebenen: T.eb }; }),
      stuecke: roh.map(({ e, q }) => ({ q: q.map(c => [c[0], c[1]]), e })), dreh: drehW ? [dc, ds] : null, // sichtbare konvexe Stücke mit Ebene (Kehlbalkenlage)
      firsthoehe: Math.round(Math.max(...flaechen.flat().map(q => q[2]))), traufhoehe: Math.round(ze) };
  }

  /* Dachflächen für die Auswahl (Dachfenster): geneigte Flächen ab 1 m², mit Himmelsrichtung, in die sie fallen (nord = Drehung des Nordpfeils in Grad) */
  function dachFlaechenListe(DA, nord) { if (!DA) return []; const R = ['Nord', 'Nordost', 'Ost', 'Südost', 'Süd', 'Südwest', 'West', 'Nordwest'];
    // Stücke derselben Ebene (bei Kehlen beschnitten) zusammenfassen; Fenster sitzen auf dem größten Stück
    const gr = new Map(); DA.flaechen.forEach((q, k) => { const e = DA.ebenen[k], A = Math.abs(q.reduce((s2, c, i) => { const d = q[(i + 1) % q.length]; return s2 + c[0] * d[1] - d[0] * c[1]; }, 0)) / 2e6, sl = Math.hypot(e.a, e.b);
      if (sl < 0.05) return; const key = [e.a.toFixed(3), e.b.toFixed(3), Math.round(e.c / 5)].join('|'), g = gr.get(key);
      if (!g) gr.set(key, { k, A, Asum: A, e, sl }); else { g.Asum += A; if (A > g.A) { g.A = A; g.k = k; } } });
    return [...gr.values()].filter(g => g.Asum >= 1).sort((p, q) => p.k - q.k).map((g, i) => { const brg = ((Math.atan2(-g.e.a, g.e.b) * 180 / Math.PI + (Number(nord) || 0)) % 360 + 360) % 360;
      return { k: g.k, nr: i + 1, richtung: R[Math.round(brg / 45) % 8], neigung: Math.round(Math.atan(g.sl) * 180 / Math.PI), flaeche_m2: Math.round(g.Asum * 10) / 10 }; }); }

  /* Höhe der Dachunterseite über ±0 an einem Punkt (mm, Modellkoordinaten); Infinity ohne Dach */
  function dachUnten(DA, x, y) {
    if (!DA || !DA.ebenen || !DA.ebenen.length) return Infinity;
    if (!DA.teile || DA.teile.length < 2) return Math.min(...DA.ebenen.map(e => e.a * x + e.b * y + e.c - e.dz));
    // mehrere Dachteile: höchste Unterseite der Teile, die den Punkt überdecken (Kehlen = Maximum)
    const [xz, yz] = DA.dreh ? [x * DA.dreh[0] + y * DA.dreh[1], -x * DA.dreh[1] + y * DA.dreh[0]] : [x, y]; // Zonen im gedrehten System
    const z = DA.teile.filter(T => (T.zonen || [T.fp]).some(Q => xz >= Q[0] - 1 && xz <= Q[2] + 1 && yz >= Q[1] - 1 && yz <= Q[3] + 1)).map(T => Math.min(...T.ebenen.map(e => e.a * x + e.b * y + e.c - e.dz)));
    return z.length ? Math.max(...z) : Infinity; }
  /* ---- Wohneinheiten (Mehrfamilienhaus) ----
     Allgemeine Räume (unbeheizt, Treppenhaus, Keller, Technik …) gehören zu keiner Wohnung. Die übrigen Räume eines Geschosses hängen
     zusammen, wenn eine Innentür, eine leichte Trennwand (bis 15 cm) oder eine Raumtrennung ohne Wand zwischen ihnen liegt (jede Wandkante grenzt an höchstens zwei Räume).
     Wohnungstüren und Außentüren trennen. Zusammenhängende Gruppen mit Wohnraum oder ab 20 m² werden zu WE 01, WE 02 … (Geschosse von unten,
     im Geschoss von links nach rechts, dann von oben nach unten). Bei einer Wohneinheit laut Bestandsaufnahme: alle Wohnräume in WE 01. */
  const ALLG = /treppen|keller|technik|heiz(ungs)?raum|hausflur|hauseingang|waschk|trocken|garage|aufzug|müll|fahrrad|kinderwagen|hausanschluss|lager|dachboden|spitzboden/i;
  const LEICHT = 150; // mm: leichte Trennwand innerhalb einer Wohnung (Wohnungstrennwände sind dicker, ≥ 17,5 cm)
  const istAllgemein = r => r.beheizt === 'nein' || ALLG.test((r.name || '') + ' ' + (r.nutzung || ''));
  function wohneinheiten(floors, anzahl) { // floors: [{ id, g, meta }] von unten nach oben; Ergebnis je Geschoss: WE-Bezeichnung je Raum (Reihenfolge wie roomsWithMeta)
    const out = [], gruppen = [];
    floors.forEach((f, fi) => { const rs = roomsWithMeta(f.g, f.meta), lab = rs.map(() => ''); out.push(lab); if (!rs.length) return;
      if (anzahl === 1) { rs.forEach((r, i) => { if (!istAllgemein(r)) gruppen.push({ fi, idx: [i], eins: true }); }); return; }
      const par = rs.map((_, i) => i), find = i => par[i] === i ? i : (par[i] = find(par[i])), uni = (a, b) => { par[find(a)] = find(b); };
      const anWand = new Map(); rs.forEach((r, i) => r.waende.forEach(w => { if (!anWand.has(w)) anWand.set(w, []); anWand.get(w).push(i); }));
      const tueren = new Set((f.g.oeffnungen || []).filter(o => o.typ === 'innentuer').map(o => o.wand));
      for (const w of f.g.waende) { const ii = anWand.get(w.id); if (!ii || ii.length !== 2 || istAllgemein(rs[ii[0]]) || istAllgemein(rs[ii[1]])) continue; if (isHilf(w) || tueren.has(w.id) || w.t <= LEICHT) uni(ii[0], ii[1]); }
      const comp = new Map(); rs.forEach((r, i) => { if (istAllgemein(r)) return; const k = find(i); if (!comp.has(k)) comp.set(k, []); comp.get(k).push(i); });
      for (const idx of comp.values()) { const A = idx.reduce((s, i) => s + rs[i].flaeche_m2, 0), wohn = idx.some(i => /wohn|schlaf|kind|küche|kueche|essen|zimmer/i.test(rs[i].name + ' ' + rs[i].nutzung));
        if (!wohn && A < 20) continue; const c = idx.reduce((s, i) => [s[0] + rs[i].mitte[0] * rs[i].flaeche_m2, s[1] + rs[i].mitte[1] * rs[i].flaeche_m2], [0, 0]).map(v => v / A); gruppen.push({ fi, idx, c }); } });
    if (anzahl === 1) { gruppen.forEach(g => g.idx.forEach(i => { out[g.fi][i] = 'WE 01'; })); return out; }
    gruppen.sort((a, b) => a.fi - b.fi || (Math.abs(a.c[0] - b.c[0]) > 1500 ? a.c[0] - b.c[0] : a.c[1] - b.c[1]));
    gruppen.forEach((g, k) => g.idx.forEach(i => { out[g.fi][i] = 'WE ' + String(k + 1).padStart(2, '0'); }));
    return out;
  }
  // Liste der Wohneinheiten aus einem Exportdokument: [{ we, raeume: [{ geschoss, name, flaeche_m2 }], flaeche_m2 }]
  function weListe(doc) { const m = new Map();
    for (const f of doc.geschosse || []) for (const r of roomsWithMeta(f, f.raeume)) { if (!r.we) continue; if (!m.has(r.we)) m.set(r.we, { we: r.we, raeume: [], flaeche_m2: 0 }); const e = m.get(r.we); e.raeume.push({ geschoss: f.name, name: r.name, flaeche_m2: r.flaeche_m2 }); e.flaeche_m2 += r.flaeche_m2; }
    return [...m.values()].sort((a, b) => a.we.localeCompare(b.we, 'de', { numeric: true })); }

  const api = { verschmelzen, wohneinheiten, weListe, istAllgemein, umrisse, dachFlaechenListe, dachTeile, dachUnten, dachStandard, dach, floorsFromBA, floorsFromSaved, grenztNachtragen, modelDoc, metaOf, stapeln, syncFromBA, geoKey, fixOpenings, hoehen, umriss, junctions, isHilf, MIN_RAUM, nodeCaps, hull, toSegs, rebuild, edit, roomsWithMeta, openingPoints, segProj, buildGraph, faces, innerContour, rooms, fromBestandsaufnahme, signedArea, centroid, innen, inPoly, ptsOf };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.GM = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
