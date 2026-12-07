/* Gebäudemodell – IFC-2x3-Export aus dem Wandgraph (Phase A)
   Koordinaten: Wandgraph in mm mit y nach unten → IFC in Metern mit y nach oben (y wird gespiegelt).
   Wandstöße: an L-Ecken läuft eine Wand durch (Außenwand bzw. längere), die andere stößt stumpf an deren Fläche;
   an T-Stößen läuft die gerade Wand durch, die abzweigende endet an deren naher Fläche. So gibt es weder Lücken
   noch Überschneidungen, und Raumtool 3D bekommt geschlossene Wandflächen. */
(function (root) {
  'use strict';
  const GM = root.GM || (typeof require !== 'undefined' ? require('./core.js') : null);

  /* stabile IFC-GUIDs (22 Zeichen) aus Projekt-, Geschoss- und Element-Kennung */
  const GC = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz_$';
  function guid(key) {
    let h1 = 0x811c9dc5, h2 = 0x01000193, h3 = 0x9e3779b9, h4 = 0x85ebca6b;
    for (let i = 0; i < key.length; i++) { const c = key.charCodeAt(i); h1 = Math.imul(h1 ^ c, 16777619); h2 = Math.imul(h2 + c, 2654435761); h3 = Math.imul(h3 ^ (c << 3), 2246822507); h4 = Math.imul(h4 + (c * 31), 3266489909); }
    const bits = [h1, h2, h3, h4].map(x => (x >>> 0).toString(2).padStart(32, '0')).join('').slice(0, 128);
    let s = GC[parseInt(bits.slice(0, 2), 2)]; for (let i = 2; i < 128; i += 6) s += GC[parseInt(bits.slice(i, i + 6), 2)];
    return "'" + s + "'";
  }

  /* Verlängerung (+) bzw. Kürzung (−) jedes Wandendes in mm */
  function wallEnds(g) {
    const N = new Map(g.knoten.map(n => [n.id, n])), ext = new Map();
    const P = id => { const n = N.get(id); return [n.x, n.y]; };
    const dirFrom = (w, id) => { const n = N.get(id), o = N.get(w.a === id ? w.b : w.a), d = [o.x - n.x, o.y - n.y], L = Math.hypot(d[0], d[1]) || 1; return [d[0] / L, d[1] / L]; };
    // Eckpunkte des Wandkörpers am eigenen Knoten, absolut
    const corners = (w, id) => { const c = P(id), u = dirFrom(w, id), S = [-u[1], u[0]], ts0 = w.ts == null ? w.t / 2 : w.ts, ts = w.a === id ? ts0 : w.t - ts0; return [[c[0] + S[0] * ts, c[1] + S[1] * ts], [c[0] - S[0] * (w.t - ts), c[1] - S[1] * (w.t - ts)]]; };
    // Lage der Körperecken einer anderen Wand jenseits des Wandendes (positiv = über das Ende hinaus)
    const proj = (j, k) => { const u = dirFrom(j.w, j.at), out = [-u[0], -u[1]], c = P(j.at); return corners(k.w, k.at).map(q => (q[0] - c[0]) * out[0] + (q[1] - c[1]) * out[1]); };
    const set = (j, v) => { ext.get(j.w.id)[j.w.a === j.at ? 'a' : 'b'] = v; };
    const col = (p, q) => { const a = dirFrom(p.w, p.at), b = dirFrom(q.w, q.at); return a[0] * b[0] + a[1] * b[1] < -0.999; };
    const len_ = j => Math.hypot(...['x', 'y'].map(k => N.get(j.w.a)[k] - N.get(j.w.b)[k]));
    const run = links => { g.waende.forEach(w => ext.set(w.id, { a: 0, b: 0 })); for (const js of GM.junctions(g, links)) {
      if (js.length < 2) continue;
      if (js.length === 2) {
        const [p, q] = js; if (col(p, q)) continue;
        const run = (p.w.ext !== q.w.ext ? (p.w.ext ? p : q) : (len_(p) >= len_(q) ? p : q)), stop = run === p ? q : p;
        set(run, Math.max(0, ...proj(run, stop))); set(stop, Math.min(0, ...proj(stop, run)));
        continue;
      }
      // drei und mehr: das dickste durchlaufende Paar läuft durch; alle anderen Wände (auch ein zweites Paar bei
      // Kreuzungen) enden an dessen naher Fläche
      const pairs = []; js.forEach((p, i) => js.forEach((q, k) => { if (k > i && col(p, q)) pairs.push([p, q]); }));
      if (!pairs.length) continue;
      // seitlicher Versatz zweier Achsen (bei Hilfskanten-Stößen) – ein Paar ohne Versatz geht vor
      const offs = pr => { const a = P(pr[0].at), u = dirFrom(pr[0].w, pr[0].at), b = P(pr[1].at); return Math.abs((b[0] - a[0]) * -u[1] + (b[1] - a[1]) * u[0]); };
      const score = pr => Math.max(pr[0].w.t, pr[1].w.t) * 1e6 - offs(pr) * 1e3 + len_(pr[0]) + len_(pr[1]);
      const mainPair = pairs.reduce((a, b) => (score(b) > score(a) ? b : a)), main = mainPair[0].w.t >= mainPair[1].w.t ? mainPair[0] : mainPair[1];
      js.filter(j => !mainPair.includes(j)).forEach(j => set(j, Math.min(0, ...proj(j, main))));
    } };
    // Wandstücke, die nach dem Kürzen keine Länge behalten, liegen ganz in anderen Wänden: als Verbindung behandeln und neu rechnen
    const links = new Set();
    for (let k = 0; k < 4; k++) { run(links); const more = g.waende.filter(w => !GM.isHilf(w) && !links.has(w.id) && len_({ w }) + ext.get(w.id).a + ext.get(w.id).b < -5); if (!more.length) break; more.forEach(w => links.add(w.id)); }
    ext.links = links;
    return ext;
  }

  function exportIFC(model, opts = {}) {
    const L = []; let n = 0; const E = s => { L.push('#' + (++n) + '=' + s + ';'); return '#' + n; };
    const R = v => { const x = Math.round((v || 0) * 1e6) / 1e6, s = String(x); return /[.e]/.test(s) ? s : s + '.'; };
    const M = v => R(v / 1000); // mm → m
    const CM = mm => String(Math.round(mm) / 10).replace('.', ','); // Beschriftung in cm, z. B. 36,5
    const S = t => "'" + String(t == null ? '' : t).replace(/\\/g, '\\\\').replace(/'/g, "''").replace(/[^\x20-\x7e]/g, c => '\\X2\\' + c.charCodeAt(0).toString(16).toUpperCase().padStart(4, '0') + '\\X0\\') + "'";
    const pid = model.id || 'projekt', G = k => guid(pid + '|' + k);
    const P2 = (x, y) => E(`IFCCARTESIANPOINT((${R(x)},${R(y)}))`), P3 = (x, y, z) => E(`IFCCARTESIANPOINT((${R(x)},${R(y)},${R(z)}))`), D3 = (x, y, z) => E(`IFCDIRECTION((${R(x)},${R(y)},${R(z)}))`);
    const org = E(`IFCORGANIZATION($,${S(opts.organisation || 'cL-energiePlan')},$,$,$)`), per = E(`IFCPERSON($,${S(opts.bearbeiter || '')},$,$,$,$,$,$)`), po = E(`IFCPERSONANDORGANIZATION(${per},${org},$)`);
    const app = E(`IFCAPPLICATION(${org},'__BUILD__','Gebaeudemodell','GM')`), oh = E(`IFCOWNERHISTORY(${po},${app},$,.ADDED.,$,$,$,${Math.floor((opts.zeit || Date.now()) / 1000)})`);
    const un = E(`IFCUNITASSIGNMENT((${[['LENGTHUNIT', 'METRE'], ['AREAUNIT', 'SQUARE_METRE'], ['VOLUMEUNIT', 'CUBIC_METRE'], ['PLANEANGLEUNIT', 'RADIAN'], ['THERMODYNAMICTEMPERATUREUNIT', 'DEGREE_CELSIUS']].map(u => E(`IFCSIUNIT(*,.${u[0]}.,$,.${u[1]}.)`)).join(',')}))`);
    const zd = D3(0, 0, 1), xd = D3(1, 0, 0), na = (Number(opts.nord) || 0) * Math.PI / 180;
    const ctx = E(`IFCGEOMETRICREPRESENTATIONCONTEXT($,'Model',3,1.E-05,${E(`IFCAXIS2PLACEMENT3D(${P3(0, 0, 0)},${zd},${xd})`)},${E(`IFCDIRECTION((${R(Math.sin(na))},${R(Math.cos(na))}))`)})`);
    const LP = (rel, x, y, z, dx, dy) => E(`IFCLOCALPLACEMENT(${rel || '$'},${E(`IFCAXIS2PLACEMENT3D(${P3(x, y, z)},${zd},${dx == null ? xd : D3(dx, dy, 0)})`)})`);
    const poly2 = q => { const pl = q.map(c => P2(c[0], c[1])); pl.push(pl[0]); return E(`IFCPOLYLINE((${pl.join(',')}))`); };
    const EX = (q, h, z0) => E(`IFCEXTRUDEDAREASOLID(${E(`IFCARBITRARYCLOSEDPROFILEDEF(.AREA.,$,${poly2(begradigen(q, 0.003))})`)},${E(`IFCAXIS2PLACEMENT3D(${P3(0, 0, z0 || 0)},${zd},${xd})`)},${zd},${R(h)})`);
    const SH = (body, axis, typ) => E(`IFCPRODUCTDEFINITIONSHAPE($,$,(${(axis ? axis + ',' : '') + E(`IFCSHAPEREPRESENTATION(${ctx},'Body',${S(typ || 'SweptSolid')},(${body}))`)}))`);
    const PS = (obj, name, props, key) => { const ps = props.filter(x => x[2] != null).map(x => E(`IFCPROPERTYSINGLEVALUE(${S(x[0])},$,${x[1]}(${x[2]}),$)`)); if (ps.length) E(`IFCRELDEFINESBYPROPERTIES(${G('rd|' + key)},${oh},$,$,(${obj}),${E(`IFCPROPERTYSET(${G('ps|' + key)},${oh},${S(name)},$,(${ps.join(',')}))`)})`); };
    const B = v => (v ? '.T.' : '.F.'), AG = (par, ch, key) => { if (ch.length) E(`IFCRELAGGREGATES(${G('ag|' + key)},${oh},$,$,${par},(${ch.join(',')}))`); };
    let OFF = [0, 0]; const ccw = q => (GM.signedArea(q) < 0 ? q.slice().reverse() : q), W = c => [(c[0] + OFF[0]) / 1000, -(c[1] + OFF[1]) / 1000];

    const proj = E(`IFCPROJECT(${G('projekt')},${oh},${S(model.projektName || pid)},$,$,$,$,(${ctx}),${un})`), lp0 = LP(null, 0, 0, 0);
    const site = E(`IFCSITE(${G('site')},${oh},${S('Grundstück')},$,$,${lp0},$,$,.ELEMENT.,$,$,$,$,$)`), lpB = LP(lp0, 0, 0, 0), bld = E(`IFCBUILDING(${G('building')},${oh},${S(model.projektName || pid)},$,$,${lpB},$,$,.ELEMENT.,$,$,$)`);
    AG(proj, [site], 'p'); AG(site, [bld], 's');

    // Geschosshöhen: Bezug Erdgeschoss = 0, darunter negativ
    const fs = model.geschosse || [], iEG = Math.max(0, fs.findIndex(f => /^(eg|erd)/i.test(f.name || ''))), elev = []; let z = 0;
    for (let i = iEG; i < fs.length; i++) { elev[i] = z; z += fs[i].geschossHoehe_mm || 2800; }
    z = 0; for (let i = iEG - 1; i >= 0; i--) { z -= fs[i].geschossHoehe_mm || 2800; elev[i] = z; }
    fs.forEach((f, i) => { if (f.niveau_mm != null) elev[i] = f.niveau_mm; }); // Höhenmodell der Bestandsaufnahme (OKFF)
    const storeys = [], mat = {}, matOf = (t, sense, off) => { const k = t + '|' + sense + '|' + off; if (!mat[k]) mat[k] = E(`IFCMATERIALLAYERSETUSAGE(${E(`IFCMATERIALLAYERSET((${E(`IFCMATERIALLAYER(${E(`IFCMATERIAL(${S('Wand ' + CM(t) + ' cm')})`)},${M(t)},$)`)}),${S('Wand ' + CM(t) + ' cm')})`)},.AXIS2.,.${sense}.,${M(off)})`); return mat[k]; }, matRel = new Map();
    let raumNr = 0; const ZON = {}, WEZ = {};
    // Geschosse übereinander stellen (wie die Bestandsaufnahme beim IFC- und DXF-Export)
    const stp = opts.stapeln === false ? {} : GM.stapeln(fs.map(f => ({ id: f.id, name: f.name, lageFrei: f.lageFrei, g: { knoten: f.knoten || [], waende: f.waende || [] } })));
    const DA = model.dach ? GM.dach(model, model.dach) : null;
    // ebener Körper aus einem 3D-Polygon (IFC-Koordinaten, m): Profil in der Ebene (X, Y = Z × X), extrudiert entlang −Z um depth
    const add3 = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]], sub3 = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], dot3 = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], crs = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], nrm = a => { const l = Math.hypot(...a) || 1; return a.map(v => v / l); };
    // ebener Körper: Profil in der Ebene (X, Y = Z × X), immer in +Z extrudiert (Raumtool 3D verwirft negative Extrusionsrichtungen teilweise);
    // back = true: Körper liegt hinter der Ebene (Profil um depth zurückversetzt), z. B. Dachfläche unter ihrer Oberseite
    const PLATE = (rel, q, X, Z, depth, back) => { const O0 = q[0], O = back ? sub3(O0, Z.map(v => v * depth)) : O0, Y = crs(Z, X), pr = q.map(c => { const d = sub3(c, O0); return [dot3(d, X), dot3(d, Y)]; });
      const pl = E(`IFCLOCALPLACEMENT(${rel},${E(`IFCAXIS2PLACEMENT3D(${P3(O[0], O[1], O[2])},${D3(...Z)},${D3(...X)})`)})`);
      const body = E(`IFCEXTRUDEDAREASOLID(${E(`IFCARBITRARYCLOSEDPROFILEDEF(.AREA.,$,${poly2(ccw(pr))})`)},${E(`IFCAXIS2PLACEMENT3D(${P3(0, 0, 0)},${zd},${xd})`)},${zd},${R(depth)})`);
      return [pl, SH(body), { O, X, Y, Z }]; };
    /* Ausgebautes Dach: Wände und Räume des obersten Geschosses an der Dachunterseite abschneiden (IfcBooleanClippingResult mit
       IfcHalfSpaceSolid, wie Revit und ArchiCAD). body im lokalen System (Ursprung o, Richtung u, IFC-Geschosskoordinaten in m),
       pts = Grundrisspunkte (mm, Modell, schon verschoben), ztop = Oberkante über ±0 (mm). Ergebnis: [Körper, Darstellungstyp] */
    const CLIP = (body, fi, o, u, pts, ztop, ebenen, immer) => {
      if (!DA || DA.bezug !== 'boden' || opts.dachSchnitt === false || DA.geschoss !== fs[fi].id || (!ebenen && DA.teile && DA.teile.length > 1)) return [body]; /* mehrteiliges Dach: CLIPM */
      /* nur Ebenen, die über dem Profil irgendwo die Unterseite bilden: Schnitte ohne Wirkung machen Booleschen Kernen Ärger (IfcOpenShell verlor
         dabei einen vorigen Schnitt). immer: mindestens ein Schnitt (wirkungslose Ebene 1 m über der Oberkante), damit alle Teile eines Körpers gleichartig sind (WR24) */
      let use = noetigeEbenen(pts, ebenen || DA.ebenen, ztop); if (!use.length) { if (!immer) return [body]; use = [{ a: 0, b: 0, c: ztop + 1000, dz: 0 }]; }
      const X = [u[0], u[1], 0], Y = [-u[1], u[0], 0], loc = v => [dot3(v, X), dot3(v, Y), v[2]]; let r = body;
      for (const e of use) { const [x, y] = pts[0], q = [x / 1000 - o[0], -y / 1000 - o[1], (e.a * x + e.b * y + e.c - e.dz - elev[fi]) / 1000], nn = nrm([-e.a, e.b, 1]);
        const ln = loc(nn), rd = Math.abs(ln[2]) < 0.9 ? nrm([-ln[1], ln[0], 0]) : nrm([ln[2], 0, -ln[0]]), pl = E(`IFCPLANE(${E(`IFCAXIS2PLACEMENT3D(${P3(...loc(q))},${D3(...ln)},${D3(...rd)})`)})`); // Achse und Bezugsrichtung (WR5), Bezugsrichtung senkrecht zur Normalen
        r = E(`IFCBOOLEANCLIPPINGRESULT(.DIFFERENCE.,${r},${E(`IFCHALFSPACESOLID(${pl},.F.)`)})`); }
      return [r, 'Clipping']; };
    /* Mehrteiliges Dach (L-, T-, U-Grundriss mit Kehlen): die Dachunterseite ist dort das Maximum der Teile (Kehle), also nicht konvex.
       Profil (lokal, m) in Zellen zerlegen, in denen genau ein Dachteil die Unterseite bildet (Grenzen: Grundrisse der Teile und die
       Schnittlinien der Dachebenen verschiedener Teile); jede Zelle wird mit den Ebenen ihres Teils abgeschnitten. Die Zellen überlappen
       sich nicht, das Volumen stimmt. Liegt alles unter einem Teil, bleibt es ein Körper. Ergebnis: [Körper (mehrere durch Komma), Typ, leer] */
    const CLIPM = (prof, h, fi, o, u, ztop) => {
      if (!DA || DA.bezug !== 'boden' || opts.dachSchnitt === false || DA.geschoss !== fs[fi].id) return [EX(prof, h, 0), undefined, false];
      const plan = l => [1000 * (o[0] + l[0] * u[0] - l[1] * u[1]), -1000 * (o[1] + l[0] * u[1] + l[1] * u[0])], boden = ztop - h * 1000;
      const lin = ([A, Bc, C]) => { const f = l => { const q = plan(l); return A * q[0] + Bc * q[1] + C; }, c0 = f([0, 0]); return [f([1, 0]) - c0, f([0, 1]) - c0, c0]; };
      const zellen0 = zerlegen(prof, dachLinien(DA).map(lin), 1e-6), zellen = zellen0.length ? zellen0 : [prof]; // in jeder Zelle ist die Unterseite eine Ebene: Maximum an den Ecken (ohne Zellen: das Profil selbst, sonst galt es als leer)
      if (zellen.flatMap(Q => eckenUndMitte(Q, 0.002)).every(l => { const q = plan(l); return GM.dachUnten(DA, q[0], q[1]) - boden <= 5; })) return [null, null, true]; // ganz über der Dachunterseite (Traufe ohne Kniestock)
      const grob = DA.teile && DA.teile.length > 1 ? zerlegen(prof, teilLinien(DA).map(lin), 1e-4, true) : null; // Zellen je Dachteil (Profil nur an den Teilgrenzen geteilt; Splitter unter 1 cm² fallen weg)
      if (!DA.teile || DA.teile.length < 2) { const [b, t] = CLIP(EX(prof, h, 0), fi, o, u, prof.map(plan), ztop); return [b, t, false]; }
      const teilVon = Q => { const c = Q.reduce((s2, q) => [s2[0] + q[0] / Q.length, s2[1] + q[1] / Q.length], [0, 0]), [x, y] = plan(c), [xz, yz] = DA.dreh ? [x * DA.dreh[0] + y * DA.dreh[1], -x * DA.dreh[1] + y * DA.dreh[0]] : [x, y]; let best = null, bz = -Infinity;
        DA.teile.forEach((T, i) => { if (!(T.zonen || [T.fp]).some(Q => xz >= Q[0] - 1 && xz <= Q[2] + 1 && yz >= Q[1] - 1 && yz <= Q[3] + 1)) return; const z = Math.min(...T.ebenen.map(e => e.a * x + e.b * y + e.c - e.dz)); if (z > bz) { bz = z; best = i; } }); return best; };
      let tz = grob.map(teilVon);
      { const V = vereinen(grob, tz); grob.splice(0, grob.length, ...V.zellen.map(Q => Q.filter((c, i) => { const d = Q[(i + 1) % Q.length]; return Math.abs(c[0] - d[0]) > 1e-7 || Math.abs(c[1] - d[1]) > 1e-7; }))); tz = V.teil; } // Nachbarzellen desselben Teils zusammenfassen: weniger Teilkörper; doppelte Punkte weg
      if (tz.every(t => t != null && t === tz[0])) { const [b, t] = CLIP(EX(prof, h, 0), fi, o, u, prof.map(plan), ztop, DA.teile[tz[0]].ebenen); return [b, t, false]; }
      /* Zellen ganz unter der Dachunterseite (Traufe ohne Kniestock) weglassen: ein leerer Schnitt wurde in IfcOpenShell zum ganzen Körper.
         Prüfung je Zelle an den Ecken ihrer Teilzellen (dort ist die Unterseite eben) */
      const leer = Q => { const Zs = zerlegen(Q, dachLinien(DA).map(lin), 1e-4); return (Zs.length ? Zs : [Q]) /* Splitter unter 1 cm² zählen nicht: ihre Ecken liegen im Toleranzband des Nachbardachs */.flatMap(Z => eckenUndMitte(Z, 0.002)).every(l => { const q = plan(l); return GM.dachUnten(DA, q[0], q[1]) - boden <= 5; }); };
      /* je Teilkörper nur ein Schnitt: bilden mehrere Ebenen des Teils über der Zelle die Unterseite, wird sie an deren Schnittlinien weiter
         geteilt (konvexe Stücke derselben Ebene vereint). Mehrere Schnitte an einem Körper verlor IfcOpenShell, wenn sich drei Ebenen fast in
         einem Punkt auf einer Körperkante trafen (Raum ungeschnitten, 18 % zu groß; Zufallsumriss 413, Walmdach im Dachgeschoss) */
      const zEb = (e, q) => e.a * q[0] + e.b * q[1] + e.c - e.dz, ohneDoppelte = S => S.filter((c, i) => { const d = S[(i + 1) % S.length]; return Math.abs(c[0] - d[0]) > 1e-7 || Math.abs(c[1] - d[1]) > 1e-7; });
      const items = grob.flatMap((Q, k) => { if (tz[k] == null) return [CLIP(EX(ccw(Q), h, 0), fi, o, u, Q.map(plan), ztop, [], true)[0]]; if (leer(Q)) return [];
        const Eb = noetigeEbenen(Q.map(plan), DA.teile[tz[k]].ebenen, ztop); if (Eb.length < 2) return [CLIP(EX(ccw(Q), h, 0), fi, o, u, Q.map(plan), ztop, DA.teile[tz[k]].ebenen, true)[0]];
        const L = []; for (let i = 0; i < Eb.length; i++) for (let j = i + 1; j < Eb.length; j++) { const a = Eb[i].a - Eb[j].a, b = Eb[i].b - Eb[j].b; if (Math.abs(a) + Math.abs(b) > 1e-9) L.push(lin([a, b, (Eb[i].c - Eb[i].dz) - (Eb[j].c - Eb[j].dz)])); }
        const sub = zerlegen(Q, L, 1e-4, true), ix = sub.map(S => { const c = plan(S.reduce((s2, q) => [s2[0] + q[0] / S.length, s2[1] + q[1] / S.length], [0, 0])); let bi = 0; Eb.forEach((e, i) => { if (zEb(e, c) < zEb(Eb[bi], c)) bi = i; }); return bi; }), V = vereinen(sub, ix);
        return V.zellen.map((S0, m) => { const S = ohneDoppelte(S0), e = Eb[V.teil[m]]; if (S.length < 3 || eckenUndMitte(S, 0.002).every(l => zEb(e, plan(l)) - boden <= 5)) return null; // Stück ganz unter der Dachunterseite: weglassen (leerer Schnitt kam als ganzer Körper zurück)
          return CLIP(EX(ccw(S), h, 0), fi, o, u, S.map(plan), ztop, [e], true)[0]; }); }).filter(Boolean);
      if (!items.length) return [null, null, true];
      return [items.join(','), 'Clipping', false]; };
    fs.forEach((f, fi) => {
      OFF = stp[f.id] ? [stp[f.id].dx, stp[f.id].dy] : [0, 0];
      const g = { knoten: f.knoten || [], waende: f.waende || [], oeffnungen: f.oeffnungen || [] }, N = new Map(g.knoten.map(k => [k.id, k])), H = f.geschossHoehe_mm || 2800, lichte = f.lichteHoehe_mm || H - 300;
      const lpS = LP(lpB, 0, 0, elev[fi] / 1000), st = E(`IFCBUILDINGSTOREY(${G('st|' + f.id)},${oh},${S(f.name || 'Geschoss')},$,$,${lpS},$,$,.ELEMENT.,${M(elev[fi])})`); storeys.push(st);
      const els = [], sp = [], ends = wallEnds(g);
      for (const w of g.waende) {
        const a = N.get(w.a), b = N.get(w.b); if (!a || !b || GM.isHilf(w)) continue; // Hilfskanten haben keinen Wandkörper
        const ea = ends.get(w.id).a, eb = ends.get(w.id).b, A = W([a.x, a.y]), Bp = W([b.x, b.y]), dx = Bp[0] - A[0], dy = Bp[1] - A[1], Lm = Math.hypot(dx, dy); if (Lm < 0.01) continue;
        const ux = dx / Lm, uy = dy / Lm, ts = (w.ts == null ? w.t / 2 : w.ts), x0 = -ea / 1000, x1 = Lm + eb / 1000;
        if (x1 - x0 < 0.005 || ends.links.has(w.id)) continue; // kurzes Stück zwischen zwei Stößen liegt ganz in den durchlaufenden Wänden
        // im Bildschirm liegt die S-Seite rechts der Laufrichtung; nach dem Spiegeln von y ist das lokal −Y
        const yS = -ts / 1000, yO = (w.t - ts) / 1000;
        const [wb0, wt, weg] = CLIPM([[x0, yS], [x1, yS], [x1, yO], [x0, yO]], H / 1000, fi, A, [ux, uy], elev[fi] + H); if (weg) continue; // ganz über der Dachunterseite (Traufe ohne Kniestock): keine Wand
        const lp = LP(lpS, A[0], A[1], 0, ux, uy), axis = E(`IFCSHAPEREPRESENTATION(${ctx},'Axis','Curve2D',(${E(`IFCPOLYLINE((${P2(0, 0)},${P2(Lm, 0)}))`)}))`);
        const wall = E(`IFCWALLSTANDARDCASE(${G('w|' + f.id + '|' + w.id)},${oh},${S((w.ext ? 'Außenwand ' : 'Innenwand ') + CM(w.t) + ' cm')},$,$,${lp},${SH(wb0, axis, wt)},$)`);
        els.push(wall);
        const mu = matOf(w.t, 'POSITIVE', -ts); if (!matRel.has(mu)) matRel.set(mu, []); matRel.get(mu).push(wall);
        PS(wall, 'Pset_WallCommon', [['IsExternal', 'IFCBOOLEAN', B(w.ext)], ['LoadBearing', 'IFCBOOLEAN', B(w.ext)]], 'wc|' + f.id + '|' + w.id);
        if (w.ext) PS(wall, 'Gebaeudemodell', [['Angrenzung', 'IFCLABEL', S(GRENZ[w.grenzt || 'aussen'])]], 'wg|' + f.id + '|' + w.id); // Außenluft, Erdreich, Nachbargebäude, unbeheizt
        for (const o of g.oeffnungen.filter(x => x.wand === w.id)) {
          const tuer = o.typ === 'innentuer' || o.typ === 'aussentuer' || o.typ === 'wohnungstuer' /* Fenstertür als Fenster: Raumtool 3D führt sie dann als Fenster */, wb = Math.min(o.breite / 1000, Math.max(0.2, x1 - x0 - 0.02)), xa = Math.max(x0 + 0.01, Math.min(x1 - wb - 0.01, o.abstand / 1000)) /* im Wandkörper halten: Wandenden sind an Stößen gekürzt */, zbm = Math.max(0, Math.min(o.brh || 0, H - 110)), zb = zbm / 1000, hh = Math.max(100, Math.min(o.hoehe, H - 10 - zbm)) / 1000, key = f.id + '|' + o.id; // nicht über die Wand hinaus (die Prüfung meldet es)
          const op = E(`IFCOPENINGELEMENT(${G('op|' + key)},${oh},${S('Öffnung')},$,$,${LP(lp, 0, 0, 0)},${SH(EX([[xa, yS - 0.01], [xa + wb, yS - 0.01], [xa + wb, yO + 0.01], [xa, yO + 0.01]], hh, zb))},$)`);
          E(`IFCRELVOIDSELEMENT(${G('rv|' + key)},${oh},$,$,${wall},${op})`);
          const name = { fenster: 'Fenster', fenstertuer: 'Fenstertür', innentuer: 'Innentür', aussentuer: 'Außentür', wohnungstuer: 'Wohnungstür' }[o.typ] || 'Öffnung';
          const fp = LP(lp, xa, yS + (w.t / 2000), zb), fill = tuer
            ? E(`IFCDOOR(${G('fi|' + key)},${oh},${S(name)},$,$,${fp},${SH(EX([[0, -0.03], [wb, -0.03], [wb, 0.03], [0, 0.03]], hh, 0))},$,${R(hh)},${R(wb)})`)
            : E(`IFCWINDOW(${G('fi|' + key)},${oh},${S(name)},$,$,${fp},${SH(EX([[0, -0.03], [wb, -0.03], [wb, 0.03], [0, 0.03]], hh, 0))},$,${R(hh)},${R(wb)})`);
          E(`IFCRELFILLSELEMENT(${G('rf|' + key)},${oh},$,$,${op},${fill})`); els.push(fill);
          PS(fill, tuer ? 'Pset_DoorCommon' : 'Pset_WindowCommon', [['IsExternal', 'IFCBOOLEAN', B(o.typ !== 'innentuer' && o.typ !== 'wohnungstuer')]], 'fc|' + key);
        }
      }
      const mt = f.raeume || [], rms = GM.roomsWithMeta(g, mt).map(r => { const m = mt.find(x => x.bestandsaufnahmeId && x.bestandsaufnahmeId === r.bestandsaufnahmeId) || mt.find(x => x.name === r.name) || {}; return { ...r, hoehe_mm: m.hoehe_mm || null }; });
      // Raumtrennung ohne Wand (offener Übergang): Raumtool 3D trennt Räume nur an Wänden (IfcVirtualElement wird ignoriert,
      // Wände < 2 cm ebenso). Standard daher: 2-cm-Trennwand, 6 cm in die Nachbarwände verlängert (kostet je Raum ~0,04 m²).
      if (opts.trennung !== 'aus') for (const w of g.waende) {
        const a = N.get(w.a), b = N.get(w.b); if (!a || !b || !GM.isHilf(w)) continue;
        const L0 = Math.hypot(b.x - a.x, b.y - a.y); if (L0 < 300) continue;
        const nx = -(b.y - a.y) / L0, ny = (b.x - a.x) / L0, mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
        const side = s => rms.findIndex(r => GM.inPoly([mx + nx * s, my + ny * s], r.kontur));
        const r1 = side(40), r2 = side(-40); if (r1 < 0 || r2 < 0 || r1 === r2) continue;
        const A = W([a.x, a.y]), Bp = W([b.x, b.y]), Lm = L0 / 1000, ux = (Bp[0] - A[0]) / Lm, uy = (Bp[1] - A[1]) / Lm;
        const td = (opts.trennDicke || 20) / 1000, tu = (opts.trennUeberstand == null ? 60 : opts.trennUeberstand) / 1000, tr = opts.trennung !== 'virtuell' ? CLIPM([[-tu, -td / 2], [Lm + tu, -td / 2], [Lm + tu, td / 2], [-tu, td / 2]], H / 1000, fi, A, [ux, uy], elev[fi] + H) : null; if (tr && tr[2]) continue;
        const lp = LP(lpS, A[0], A[1], 0, ux, uy), axis = E(`IFCSHAPEREPRESENTATION(${ctx},'Axis','Curve2D',(${E(`IFCPOLYLINE((${P2(0, 0)},${P2(Lm, 0)}))`)}))`);
        const nm = S('Raumtrennung ' + rms[r1].name + ' / ' + rms[r2].name);
        if (opts.trennung !== 'virtuell') {
          const d = (opts.trennDicke || 20) / 1000, u = (opts.trennUeberstand == null ? 60 : opts.trennUeberstand) / 1000, ex = [a, b].map((k, i) => [k.x + OFF[0] + (i ? 1 : -1) * (b.x - a.x) / L0 * 100, k.y + OFF[1] + (i ? 1 : -1) * (b.y - a.y) / L0 * 100]);
          const [tb, tt] = tr, el = E(`IFCWALLSTANDARDCASE(${G('vt|' + f.id + '|' + w.id)},${oh},${nm},$,${S('Virtuelle Wand')},${lp},${SH(tb, axis, tt)},$)`);
          els.push(el); const mu = matOf(Math.round(d * 1000), 'POSITIVE', -d * 500); if (!matRel.has(mu)) matRel.set(mu, []); matRel.get(mu).push(el);
          PS(el, 'Pset_WallCommon', [['IsExternal', 'IFCBOOLEAN', B(false)], ['LoadBearing', 'IFCBOOLEAN', B(false)]], 'vc|' + f.id + '|' + w.id);
        } else {
          els.push(E(`IFCVIRTUALELEMENT(${G('vt|' + f.id + '|' + w.id)},${oh},${nm},$,$,${lp},${E(`IFCPRODUCTDEFINITIONSHAPE($,$,(${axis}))`)},$)`));
        }
      }
      for (const r of rms) {
        raumNr++; const q = ccw(r.kontur.map(W)), key = f.id + '|' + raumNr, [rb0, rt, rweg] = CLIPM(q, (r.hoehe_mm || lichte) / 1000, fi, [0, 0], [1, 0], elev[fi] + (r.hoehe_mm || lichte)), rb = rweg ? EX(q, (r.hoehe_mm || lichte) / 1000, 0) : rb0; // Raum ganz in der Dachschräge: ungekürzt, die Prüfung meldet ihn
        const s = E(`IFCSPACE(${G('sp|' + f.id + '|' + (r.bestandsaufnahmeId || r.mitte.join(',')))},${oh},${S(String(raumNr).padStart(2, '0'))},${S(r.nutzung || '')},$,${LP(lpS, 0, 0, 0)},${SH(rb, null, rt)},${S(r.name + (r.beheizt === 'nein' ? ' (unbeheizt)' : r.temp != null ? ' (' + String(r.temp).replace('.', ',') + ' °C)' : ''))},.ELEMENT.,.INTERNAL.,$)`);
        if (r.we) { (WEZ[r.we] ||= []).push(s); PS(s, 'Gebaeudemodell', [['Wohneinheit', 'IFCLABEL', S(r.we)]], 'we|' + key); }
        sp.push(s); if (!r.we) (ZON[r.beheizt === 'nein' ? 'Unbeheizt' : r.temp != null ? 'Beheizt ' + String(r.temp).replace('.', ',') + ' °C' : 'Beheizt'] ||= []).push(s); // Raumtool 3D übernimmt je Raum nur eine Zone (Test 30.11.2026): Räume mit Wohneinheit nur in deren Zone
        PS(s, 'Pset_SpaceThermalDesign', [['HeatingDryBulb', 'IFCTHERMODYNAMICTEMPERATUREMEASURE', r.beheizt === 'nein' || r.temp == null ? null : R(r.temp)]], 'td|' + key);
        PS(s, 'Gebaeudemodell', [['Raumnummer', 'IFCINTEGER', raumNr], ['Flaeche', 'IFCAREAMEASURE', R(Math.round(r.flaeche_m2 * 100) / 100)], ['LichteHoehe', 'IFCLENGTHMEASURE', M(r.hoehe_mm || lichte)], ['Beheizt', 'IFCBOOLEAN', B(r.beheizt !== 'nein')]], 'gm|' + key);
      }
      // Rohdecke über dem Geschoss (bzw. oberste Geschossdecke) und Bodenplatte unter dem untersten Geschoss
      const UMS = f.umriss ? [f.umriss] : GM.umrisse(g), um = UMS[0] || [], rd = f.rohdecke_mm;
      if (um.length >= 3 && rd > 20) UMS.forEach((um, ui) => {
        /* Kehlbalkenlage im ausgebauten Dach: nur der Teil, über dem die Dachunterseite höher als die Decke liegt (Grundriss mit den
           Dachebenen beschnitten – Raumtool 3D übernimmt IfcBooleanClippingResult bei Decken nicht, Test 25.11.2026) */
        const cut = (poly, a, b, c) => { const out = []; poly.forEach((p0, i) => { const p1 = poly[(i + 1) % poly.length], v0 = a * p0[0] + b * p0[1] + c, v1 = a * p1[0] + b * p1[1] + c; if (v0 >= 0) out.push(p0); if ((v0 >= 0) !== (v1 >= 0)) { const t = v0 / (v0 - v1); out.push([p0[0] + (p1[0] - p0[0]) * t, p0[1] + (p1[1] - p0[1]) * t]); } }); return out; };
        let polys = [um];
        if (DA && DA.bezug === 'boden' && DA.geschoss === f.id && opts.dachSchnitt !== false) {
          if (!(DA.teile && DA.teile.length > 1) || !DA.stuecke) polys = [DA.ebenen.reduce((q, e) => (q.length >= 3 ? cut(q, e.a, e.b, e.a * OFF[0] + e.b * OFF[1] + e.c - e.dz - elev[fi] - H) : q), um)];
          else { /* mehrteilig: je sichtbares Stück des Dachs (konvex, eine Ebene) der Umriss im Stück, wo dessen Unterseite über der Decke liegt; dann vereint
                    (vorher je Teilrechteck mit dessen Ebenen: in Kehlen fehlte die Decke unter dem höheren Anbaudach) */
            const st = DA.stuecke.flatMap(({ q: P, e }) => { const pp = P.map(c => [c[0] - OFF[0], c[1] - OFF[1]]), sg = pp.reduce((s2, c, i) => { const d = pp[(i + 1) % pp.length]; return s2 + c[0] * d[1] - d[0] * c[1]; }, 0) > 0 ? 1 : -1;
              let q = um; pp.forEach((a, i) => { const b = pp[(i + 1) % pp.length]; if (q.length >= 3) q = cut(q, -sg * (b[1] - a[1]), sg * (b[0] - a[0]), sg * ((b[1] - a[1]) * a[0] - (b[0] - a[0]) * a[1])); });
              if (q.length >= 3) q = cut(q, e.a, e.b, e.a * OFF[0] + e.b * OFF[1] + e.c - e.dz - elev[fi] - H);
              return q.length >= 3 && Math.abs(q.reduce((s2, c, i) => { const d = q[(i + 1) % q.length]; return s2 + c[0] * d[1] - d[0] * c[1]; }, 0)) > 2e3 ? [q] : []; });
            polys = GM.verschmelzen(st, 2); } }
        polys.forEach((umK, pi) => {
        const kA = umK.length >= 3 ? Math.abs(umK.reduce((s2, c, i) => { const d = umK[(i + 1) % umK.length]; return s2 + c[0] * d[1] - d[0] * c[1]; }, 0)) / 2e6 : 0;
        if (kA <= 0.5) return; const sk = pi ? '|' + pi : '';
        const q = ccw(umK.map(W)), db = EX(q, rd / 1000, (H - (f.fussboden_mm || 0) - rd) / 1000), dt = null; /* Unterkante = lichte Höhe + Abhängung über OKFF */
        const sl = E(`IFCSLAB(${G('sl|' + f.id + (ui ? '|u' + ui : '') + sk)},${oh},${S((fi === fs.length - 1 ? 'Oberste Geschossdecke ' : 'Decke über ' + (f.name || 'Geschoss') + ' ') + CM(rd) + ' cm')},$,$,${LP(lpS, 0, 0, 0)},${SH(db, null, dt)},$,.FLOOR.)`);
        els.push(sl); PS(sl, 'Pset_SlabCommon', [['IsExternal', 'IFCBOOLEAN', B(fi === fs.length - 1)], ['LoadBearing', 'IFCBOOLEAN', B(true)]], 'slc|' + f.id + (ui ? '|u' + ui : '') + sk);
        });
      });
      if (fi === 0 && um.length >= 3 && model.bodenplatte_mm > 0) UMS.forEach((um, ui) => { const k = f.id + (ui ? '|u' + ui : '');
        const q = ccw(um.map(W)), bp = model.bodenplatte_mm, fb = f.fussboden_mm || 0, sl = E(`IFCSLAB(${G('bp|' + k)},${oh},${S('Bodenplatte ' + CM(bp) + ' cm')},$,$,${LP(lpS, 0, 0, 0)},${SH(EX(q, bp / 1000, -(fb + bp) / 1000))},$,.BASESLAB.)`);
        els.push(sl); PS(sl, 'Pset_SlabCommon', [['IsExternal', 'IFCBOOLEAN', B(true)], ['LoadBearing', 'IFCBOOLEAN', B(true)]], 'bpc|' + k); });
      // Dach mit Giebel- und Kniestockwänden auf dem obersten Geschoss
      if (DA && DA.geschoss === f.id) {
        const toI = c => [c[0] / 1000, -c[1] / 1000, (c[2] - elev[fi]) / 1000], parts = [];
        const prism = DA.form === 'sattel' && DA.flaechen.length === 2 && opts.dachPrisma === true; /* Standard: Einzelflächen – nur die übernimmt Raumtool 3D als Dach, das die Räume begrenzt (Test 25.11.2026) */
        /* Raumtool 3D liest die Plattendicke als „Dicke der Eindeckung“ und legt seine „Dicke der Konstruktion“ (Vorgabe 15 cm) darunter
           (Test 25.11.2026): exportiert wird die Gesamtdicke minus 15 cm, damit die Dachunterseite und die Raumvolumen stimmen */
        const dEx = Math.max(20, DA.dicke - (opts.rtKonstruktion == null ? 150 : opts.rtKonstruktion));
        if (!prism) DA.flaechen.forEach((q0, k) => { const q = q0.map(toI), qm = q.map(c => sub3(c, q[0])), eb = DA.ebenen && DA.ebenen[k]; /* Normale aus der Dachebene (die Punkte sind auf mm gerundet: aus drei Punkten kippte eine schmale Fläche), sonst nach Newell */
          let Z = nrm(eb ? [-eb.a, eb.b, 1] : qm.reduce((n, c, i) => { const d = qm[(i + 1) % qm.length]; return [n[0] + (c[1] - d[1]) * (c[2] + d[2]), n[1] + (c[2] - d[2]) * (c[0] + d[0]), n[2] + (c[0] - d[0]) * (c[1] + d[1])]; }, [0, 0, 0])); if (Z[2] < 0) Z = Z.map(v => -v);
          // Profil immer von der Traufe zum First (lokal +Y = bergauf), Ursprung an der linken Traufecke: so liest Raumtool 3D beide Dachseiten gleich
          const up = Math.abs(Z[2]) > 0.9999 ? [0, 1, 0] : nrm(sub3([0, 0, 1], Z.map(v => v * Z[2]))), X = crs(up, Z), /* Flachdach: keine Bergauf-Richtung, Profil nach Plan-y */ o = q.reduce((m, c) => { const d = sub3(c, q[0]); return Math.min(m, dot3(d, X)); }, 0), lo = q.reduce((m, c) => Math.min(m, c[2]), 1e9);
          const O = q.filter(c => Math.abs(c[2] - lo) < 1e-6).reduce((b, c) => (dot3(sub3(c, q[0]), X) < dot3(sub3(b, q[0]), X) ? c : b));
          const [pl, sh, fr] = PLATE(lpS, [...q.slice(q.indexOf(O)), ...q.slice(0, q.indexOf(O))] /* Reihenfolge rotieren, nicht umsortieren: sonst Schleife im Profil */, X, Z, dEx / 1000, true), sl = E(`IFCSLAB(${G('df|' + f.id + '|' + k)},${oh},${S('Dachfläche ' + (k + 1))},$,$,${pl},${sh},$,.ROOF.)`); parts.push(sl);
          PS(sl, 'Pset_SlabCommon', [['IsExternal', 'IFCBOOLEAN', B(true)], ['PitchAngle', 'IFCPLANEANGLEMEASURE', R(Math.acos(Math.min(1, Z[2])))]], 'dfc|' + f.id + '|' + k);
          PS(sl, 'Gebaeudemodell', [['Dachdicke gesamt (mm)', 'IFCREAL', R(DA.dicke)], ['Davon exportiert (mm)', 'IFCREAL', R(dEx)]], 'dfg|' + f.id + '|' + k);
          // Dachflächenfenster: Öffnung durch die Dachplatte (senkrecht zur Fläche), Fenster in der Plattenmitte
          // nur Fenster ganz auf der Fläche (sonst Meldung in der Prüfung)
          (DA.fenster || []).filter(w => w.flaeche === k && w.passt !== false).forEach(w => { const key = f.id + '|' + w.id, c0 = toI(w.ecken[0]), eI = nrm([w.e[0], -w.e[1], 0]), nI = nrm([w.n[0], -w.n[1], w.n[2]]), uI = nrm([w.u[0], -w.u[1], w.u[2]]);
            const Zd = nI.map(v => -v), Yl = crs(Zd, eI), sg = dot3(Yl, uI) >= 0 ? 1 : -1, b = w.breite / 1000, h = w.hoehe / 1000, rect = [[0, 0], [b, 0], [b, sg * h], [0, sg * h]], th = dEx / 1000;
            /* Platzierung relativ zur Dachplatte (wie Öffnungen in Wänden) */
            const loc = v => [dot3(v, fr.X), dot3(v, fr.Y), dot3(v, fr.Z)], place = off => E(`IFCLOCALPLACEMENT(${pl},${E(`IFCAXIS2PLACEMENT3D(${P3(...loc(sub3(add3(c0, nI.map(v => v * off)), fr.O)))},${D3(...loc(Zd))},${D3(...loc(eI))})`)})`);
            const body = (pr, d) => SH(E(`IFCEXTRUDEDAREASOLID(${E(`IFCARBITRARYCLOSEDPROFILEDEF(.AREA.,$,${poly2(ccw(pr))})`)},${E(`IFCAXIS2PLACEMENT3D(${P3(0, 0, 0)},${zd},${xd})`)},${zd},${R(d)})`));
            const op = E(`IFCOPENINGELEMENT(${G('dop|' + key)},${oh},${S('Öffnung Dachfenster')},$,$,${place(0.05)},${body(rect, th + 0.1)},$)`); E(`IFCRELVOIDSELEMENT(${G('drv|' + key)},${oh},$,$,${sl},${op})`);
            const win = E(`IFCWINDOW(${G('dfi|' + key)},${oh},${S('Dachfenster')},$,$,${place(-th / 2 + 0.03)},${body(rect, 0.06)},$,${R(h)},${R(b)})`);
            E(`IFCRELFILLSELEMENT(${G('drf|' + key)},${oh},$,$,${op},${win})`); els.push(win); PS(win, 'Pset_WindowCommon', [['IsExternal', 'IFCBOOLEAN', B(true)]], 'dfc|' + key); }); });
        // Satteldach als ein Körper: Querschnitt (Giebelebene) entlang des Firsts extrudiert – Raumtool 3D übernimmt getrennte Dachflächen nur teilweise
        if (prism) {
          const [f1, f2] = DA.flaechen.map(q => q.map(toI)), dz = DA.dicke / 1000 / Math.cos(Math.atan2(f1[2][2] - f1[0][2], Math.hypot(f1[2][0] - f1[1][0], f1[2][1] - f1[1][1])));
          const a0 = f1[0], a1 = f1[1], ridge0 = f1[3], e2 = f2[0], L = Math.hypot(a1[0] - a0[0], a1[1] - a0[1], a1[2] - a0[2]), Xr = nrm(sub3(a1, a0)), up = [0, 0, 1], Yh = nrm(sub3(e2, a0)), Zx = crs(Xr, up);
          // Profil in der Ebene durch a0 senkrecht zum First: lokale Achsen X = quer (Yh), Y = oben, extrudiert entlang des Firsts
          // lokale Achsen: Z = First (Extrusion), X = quer, Y = Z × X muss nach oben zeigen – sonst X umdrehen (Dach stünde kopf)
          const Xq = dot3(crs(Xr, Yh), up) >= 0 ? Yh : Yh.map(v => -v);
          const loc = c => { const d = sub3(c, a0); return [dot3(d, Xq), d[2]]; }, pe1 = loc(a0), pr = loc(ridge0), pe2 = loc(e2);
          const prof = [pe1, pr, pe2, [pe2[0], pe2[1] - dz], [pr[0], pr[1] - dz], [pe1[0], pe1[1] - dz]];
          const pl = E(`IFCLOCALPLACEMENT(${lpS},${E(`IFCAXIS2PLACEMENT3D(${P3(...a0)},${D3(...Xr)},${D3(...Xq)})`)})`);
          const body = E(`IFCEXTRUDEDAREASOLID(${E(`IFCARBITRARYCLOSEDPROFILEDEF(.AREA.,$,${poly2(ccw(prof))})`)},${E(`IFCAXIS2PLACEMENT3D(${P3(0, 0, 0)},${zd},${xd})`)},${zd},${R(L)})`);
          const sl = E(`IFCSLAB(${G('df|' + f.id + '|s')},${oh},${S('Satteldach')},$,$,${pl},${SH(body)},$,.ROOF.)`); parts.push(sl);
          PS(sl, 'Pset_SlabCommon', [['IsExternal', 'IFCBOOLEAN', B(true)]], 'dfc|' + f.id + '|s');
        }
        const RT = { sattel: 'GABLE_ROOF', pult: 'SHED_ROOF', flach: 'FLAT_ROOF', walm: 'HIP_ROOF', zelt: 'PAVILION_ROOF' }[DA.form] || 'NOTDEFINED';
        if (opts.dachJeFlaeche) parts.forEach((sl, k) => { const r = E(`IFCROOF(${G('roof|' + f.id + '|' + k)},${oh},${S('Dach ' + (k + 1))},$,$,${LP(lpS, 0, 0, 0)},$,$,.${RT}.)`); AG(r, [sl], 'roof|' + f.id + '|' + k); els.push(r); });
        else { const roof = E(`IFCROOF(${G('roof|' + f.id)},${oh},${S('Dach')},$,$,${LP(lpS, 0, 0, 0)},$,$,.${RT}.)`); AG(roof, parts, 'roof|' + f.id); els.push(roof); }
        const allp = DA.waende.flatMap(w => w.pts), mid = allp.reduce((a, c) => [a[0] + c[0], a[1] + c[1]], [0, 0]).map(v => v / Math.max(1, allp.length));
        DA.waende.forEach((dw, k) => { const q = dw.pts.map(toI), up = [0, 0, 1], e = nrm(sub3(q[1], q[0])), c = toI([mid[0], mid[1], 0]); let n = nrm([-e[1], e[0], 0]); if (dw.innen ? n[0] * dw.innen[0] - n[1] * dw.innen[1] < 0 : dot3(n, sub3(c, q[0])) < 0) n = n.map(v => -v); // Dicke nach innen (Angabe der Dachwand; Schwerpunkt aller Dachwände lag bei mehrteiligen Dächern oft auf der falschen Seite)
          const X = crs(up, n), [pl, sh] = PLATE(lpS, q, X, n, DA.wanddicke / 1000); // Profil in der Außenfläche, Dicke nach innen (+Z = innen)
          // als IfcBuildingElementProxy: Raumtool 3D übernimmt frei geformte IfcWall nur teilweise, Proxys vollständig (Test 25.11.2026)
          const wl = E(`IFCBUILDINGELEMENTPROXY(${G('dw|' + f.id + '|' + k)},${oh},${S(dw.name)},$,${S('Wand')},${pl},${sh},$,$)`); els.push(wl);
          PS(wl, 'Gebaeudemodell', [['IsExternal', 'IFCBOOLEAN', B(true)], ['Bauteil', 'IFCLABEL', S(dw.name)]], 'dwc|' + f.id + '|' + k); });
      }
      AG(st, sp, 'sp|' + f.id);
      if (els.length) E(`IFCRELCONTAINEDINSPATIALSTRUCTURE(${G('cs|' + f.id)},${oh},$,$,(${els.join(',')}),${st})`);
    });
    AG(bld, storeys, 'b');
    // Raumgruppen nach Beheizung (IfcZone): für Programme, die Zonen übernehmen
    if (opts.zonen !== false) Object.entries(ZON).forEach(([nm, ss]) => { const z = E(`IFCZONE(${G('zone|' + nm)},${oh},${S(nm)},$,$)`); E(`IFCRELASSIGNSTOGROUP(${G('zg|' + nm)},${oh},$,$,(${ss.join(',')}),$,${z})`); });
    // Wohneinheiten (IfcZone je WE): Räume einer Wohnung, für die Heizlast je Nutzungseinheit
    if (opts.zonen !== false) Object.keys(WEZ).sort((a, b) => a.localeCompare(b, 'de', { numeric: true })).forEach(nm => { const z = E(`IFCZONE(${G('wez|' + nm)},${oh},${S(nm)},${S('Wohneinheit')},${S('Wohneinheit')})`); E(`IFCRELASSIGNSTOGROUP(${G('wezg|' + nm)},${oh},$,$,(${WEZ[nm].join(',')}),$,${z})`); });
    let mi = 0; for (const [mu, ws] of matRel) E(`IFCRELASSOCIATESMATERIAL(${G('am|' + (++mi))},${oh},$,$,(${ws.join(',')}),${mu})`);
    const now = new Date(opts.zeit || Date.now()).toISOString().slice(0, 19);
    return ['ISO-10303-21;', 'HEADER;', "FILE_DESCRIPTION(('ViewDefinition [CoordinationView]'),'2;1');", `FILE_NAME(${S((model.projektName || pid) + '.ifc')},'${now}',(${S(opts.bearbeiter || '')}),(${S(opts.organisation || 'cL-energiePlan')}),'Gebaeudemodell','Gebaeudemodell','');`, "FILE_SCHEMA(('IFC2X3'));", 'ENDSEC;', 'DATA;', ...L, 'ENDSEC;', 'END-ISO-10303-21;', ''].join('\r\n');
  }

  /* ---- Prüfung des Modells vor dem Export (gleiche Regeln wie tools/ifc_check.py) ----
     doc wie für exportIFC; Ergebnis: [{ lv: 'warn' | 'info', geschoss, text, sel: { kind, id } }] */
  function pruefen(doc) {
    const out = [], fs = doc.geschosse || [], cm = v => String(Math.round(v / 10)).replace('.', ',');
    // konvexes Polygon a mit konvexem Polygon b schneiden (Sutherland–Hodgman), Fläche in mm²
    const clip = (a, b) => { let o = a; for (let i = 0; i < b.length && o.length; i++) { const p = b[i], q = b[(i + 1) % b.length], inside = c => (q[0] - p[0]) * (c[1] - p[1]) - (q[1] - p[1]) * (c[0] - p[0]) >= 0, inp = o; o = [];
        for (let k = 0; k < inp.length; k++) { const c = inp[k], d = inp[(k + 1) % inp.length], ci = inside(c), di = inside(d);
          if (ci) o.push(c); if (ci !== di) { const t = ((p[0] - c[0]) * (q[1] - p[1]) - (p[1] - c[1]) * (q[0] - p[0])) / ((d[0] - c[0]) * (q[1] - p[1]) - (d[1] - c[1]) * (q[0] - p[0])); o.push([c[0] + (d[0] - c[0]) * t, c[1] + (d[1] - c[1]) * t]); } } }
      return Math.abs(GM.signedArea(o)); };
    const ccwq = q => (GM.signedArea(q) < 0 ? q.slice().reverse() : q);
    const stp0 = GM.stapeln(fs.map(f => ({ id: f.id, name: f.name, lageFrei: f.lageFrei, g: f }))), DA = doc.dach ? GM.dach(doc, doc.dach) : null;
    for (const f of fs) {
      const g = { knoten: f.knoten || [], waende: f.waende || [], oeffnungen: f.oeffnungen || [] }, N = new Map(g.knoten.map(n => [n.id, n])), E = wallEnds(g), add = (lv, text, sel) => out.push({ lv, geschoss: f.id, gname: f.name, text, sel });
      const body = {}, len = {};
      for (const w of g.waende) { if (GM.isHilf(w) || E.links.has(w.id)) continue; const a = N.get(w.a), b = N.get(w.b), L = Math.hypot(b.x - a.x, b.y - a.y); if (L < 1) continue;
        const u = [(b.x - a.x) / L, (b.y - a.y) / L], S = [-u[1], u[0]], ts = w.ts == null ? w.t / 2 : w.ts, e = E.get(w.id), A = [a.x - u[0] * e.a, a.y - u[1] * e.a], Bp = [b.x + u[0] * e.b, b.y + u[1] * e.b];
        body[w.id] = ccwq([[A[0] + S[0] * ts, A[1] + S[1] * ts], [Bp[0] + S[0] * ts, Bp[1] + S[1] * ts], [Bp[0] - S[0] * (w.t - ts), Bp[1] - S[1] * (w.t - ts)], [A[0] - S[0] * (w.t - ts), A[1] - S[1] * (w.t - ts)]]); len[w.id] = [-e.a, L + e.b]; }
      // Wandkörper überschneiden sich
      const ids = Object.keys(body);
      // schräge Ecke zweier Wände (kein rechter Winkel): rechtwinklig abgeschnittene Wandenden überlappen zwangsläufig ein wenig
      const schraeg = (w1, w2) => { const k = [w1.a, w1.b].find(x => x === w2.a || x === w2.b); if (!k) return false; const d = w => { const p = N.get(w.a === k ? w.a : w.b), q = N.get(w.a === k ? w.b : w.a), L = Math.hypot(q.x - p.x, q.y - p.y); return [(q.x - p.x) / L, (q.y - p.y) / L]; };
        const c = Math.abs(d(w1)[0] * d(w2)[0] + d(w1)[1] * d(w2)[1]); return c > 0.05 && c < 0.995 && g.waende.filter(w => !GM.isHilf(w) && (w.a === k || w.b === k)).length === 2; };
      const W = new Map(g.waende.map(w => [w.id, w]));
      // zwei nicht verbundene Außenwände, deren Enden dicht beieinander liegen (Räume über Eck, Abstand kleiner als die Wanddicke)
      const eckeDicht = (w1, w2) => { if (!w1.ext || !w2.ext || [w1.a, w1.b].some(x => x === w2.a || x === w2.b)) return false; const T = 1.5 * Math.max(w1.t, w2.t);
        return [w1.a, w1.b].some(x => [w2.a, w2.b].some(y => { const p = N.get(x), q = N.get(y); return Math.hypot(p.x - q.x, p.y - q.y) < T; })); };
      for (let i = 0; i < ids.length; i++) for (let k = i + 1; k < ids.length; k++) { const A = clip(body[ids[i]], body[ids[k]]); if (A <= 20000) continue;
        if (schraeg(W.get(ids[i]), W.get(ids[k])) && A < 0.5 * Math.max(W.get(ids[i]).t, W.get(ids[k]).t) ** 2) add('info', 'Schräge Ecke: Wandenden überlappen ' + (A / 1e6).toFixed(2).replace('.', ',') + ' m² (rechtwinklige Wandenden, für Raumtool unkritisch)', { kind: 'wall', id: ids[i] });
        else if (eckeDicht(W.get(ids[i]), W.get(ids[k])) && A <= 1.1 * Math.max(W.get(ids[i]).t, W.get(ids[k]).t) ** 2) add('info', 'Außenwände zweier Räume überlappen an einer Ecke (' + (A / 1e6).toFixed(2).replace('.', ',') + ' m²): an einspringenden Ecken normal und für Raumtool unkritisch, sonst Aufmaß prüfen', { kind: 'wall', id: ids[i] }) // einspringende Ecke: beide Wände decken den Eckblock t × t;
        else add('warn', 'Wände überschneiden sich (' + (A / 1e6).toFixed(2).replace('.', ',') + ' m²)', { kind: 'wall', id: ids[i] }); }
      // Öffnungen der Bestandsaufnahme, deren Wand beim Bearbeiten weggefallen ist (gelöscht, verschoben, gekürzt): fehlen im Modell
      { const v = g.oeffnungen.filter(o => o.verloren).length; if (v) add('warn', (v === 1 ? 'Ein Fenster oder eine Tür' : v + ' Fenster oder Türen') + ' aus der Bestandsaufnahme ' + (v === 1 ? 'ist' : 'sind') + ' beim Bearbeiten mit der Wand weggefallen: bei Bedarf neu setzen', null); }
      // Öffnung reicht über die lichte Höhe (Brüstung + Höhe): sitzt in der Decke, in der IFC auf die Wand gekürzt
      const lhMax = Math.max(f.lichteHoehe_mm || 0, ...(f.raeume || []).map(r => r.hoehe_mm || 0)) || (f.geschossHoehe_mm || 2800) - 300;
      for (const o of g.oeffnungen) if (!o.geloescht && (o.brh || 0) + (o.hoehe || 0) > lhMax + 50) add('warn', (/tuer/.test(o.typ || '') && o.typ !== 'fenstertuer' ? 'Tür' : 'Fenster') + ' reicht über die lichte Höhe (Brüstung ' + String(Math.round((o.brh || 0) / 10) / 100).replace('.', ',') + ' + Höhe ' + String(Math.round(o.hoehe / 10) / 100).replace('.', ',') + ' m > ' + String(Math.round(lhMax / 10) / 100).replace('.', ',') + ' m)', { kind: 'open', id: o.id });
      // Öffnungen außerhalb der Wand oder übereinander
      const byW = {};
      for (const o of g.oeffnungen) { if (!o.wand) continue; const r = len[o.wand]; if (!r) { if (!g.waende.some(w => w.id === o.wand && !GM.isHilf(w))) continue; add('warn', 'Öffnung liegt in einem Wandstück ohne Körper', { kind: 'open', id: o.id }); continue; }
        if (o.abstand < r[0] - 1 || o.abstand + o.breite > r[1] + 1) add('warn', 'Öffnung ragt ' + cm(Math.max(r[0] - o.abstand, o.abstand + o.breite - r[1])) + ' cm über die Wand (wird beim Export eingerückt)', { kind: 'open', id: o.id });
        (byW[o.wand] ||= []).push(o); }
      // ausgebautes Dach: Fenster und Türen, die über die Dachunterseite reichen
      if (DA && DA.bezug === 'boden' && DA.geschoss === f.id) { const off = stp0[f.id] || { dx: 0, dy: 0 };
        for (const o of g.oeffnungen) { const w = o.wand && g.waende.find(x => x.id === o.wand); if (!w || !body[w.id]) continue; const a = N.get(w.a), b = N.get(w.b), L = Math.hypot(b.x - a.x, b.y - a.y), u = [(b.x - a.x) / L, (b.y - a.y) / L], S = [-u[1], u[0]];
          const zTop = (f.niveau_mm || 0) + (o.brh || 0) + (o.hoehe || 0), lo = Math.min(...[o.abstand, o.abstand + o.breite].flatMap(t => [-w.t, w.t].map(sv => GM.dachUnten(DA, a.x + u[0] * t + S[0] * sv + off.dx, a.y + u[1] * t + S[1] * sv + off.dy))));
          if (zTop > lo + 20) { const tuer = /tuer/.test(o.typ || ''); add('warn', (tuer ? 'Tür' : 'Fenster') + ' reicht ' + cm(zTop - lo) + ' cm in die Dachschräge' + (tuer ? ' (Kniestock und Dach prüfen)' : ' (im Raumtool als Dachfenster anlegen)'), { kind: 'open', id: o.id }); } } }
      for (const os of Object.values(byW)) { os.sort((a, b) => a.abstand - b.abstand); for (let i = 1; i < os.length; i++) if (os[i - 1].abstand + os[i - 1].breite > os[i].abstand + 1) add('warn', 'Öffnungen überlappen sich', { kind: 'open', id: os[i].id }); }
      // Engstelle: die Wände schließen eine schmale Lücke, die Achsfläche ist in mehrere Räume geteilt
      { const eng = GM.roomsWithMeta(g, f.raeume || []).filter(r => r.engstelle); if (eng.length) add('info', 'Die Wände schließen eine schmale Lücke: ' + eng.map(r => '„' + r.name + '“').join(', ') + ' als getrennte Räume gerechnet (Lücke schließen oder breiter ziehen)', { kind: 'room', mitte: eng[0].mitte }); }
      // Räume gegen die Bestandsaufnahme
      const rs = GM.roomsWithMeta(g, f.raeume || []);
      for (const m of (f.raeume || [])) { if (!m.bestandsaufnahmeId) continue; const r = rs.find(x => x.bestandsaufnahmeId === m.bestandsaufnahmeId); const soll = m.soll ?? m.flaeche_m2;
        if (!r) { add('warn', 'Raum „' + m.name + '“ aus der Bestandsaufnahme fehlt im Modell', null); continue; }
        if (m.soll != null && Math.abs(r.flaeche_m2 - m.soll) > Math.max(0.1, 0.01 * m.soll)) add('warn', '„' + m.name + '“: ' + r.flaeche_m2.toFixed(2).replace('.', ',') + ' m² statt ' + Number(soll).toFixed(2).replace('.', ',') + ' m²', { kind: 'room', mitte: r.mitte }); }
      for (const r of rs) if (!r.bestandsaufnahmeId) add('info', 'Raum „' + r.name + '“ ist nur im Modell (' + r.flaeche_m2.toFixed(2).replace('.', ',') + ' m²)', { kind: 'room', mitte: r.mitte });
    }
    const stp = GM.stapeln(fs.map(f => ({ id: f.id, name: f.name, lageFrei: f.lageFrei, g: f })));
    for (const f of fs) if (stp[f.id] && stp[f.id].st === 'abw') out.push({ lv: 'info', geschoss: f.id, gname: f.name, text: 'Andere Außenmaße als das Bezugsgeschoss: bleibt wie gezeichnet stehen', sel: null });
    // Höhen: Räume unterschiedlich hoch, Rohdecke rechnerisch zu dünn (Geschosshöhe = Fußboden + lichte Höhe + Abhängung + Rohdecke)
    const mz = v => String(Math.round(v / 10) / 100).replace('.', ',');
    for (const f of fs) { const rs = (f.raeume || []).map(r => r.hoehe_mm || f.lichteHoehe_mm).filter(v => v > 0), uniq = [...new Set(rs.map(v => Math.round(v / 10) * 10))].sort((a, b) => a - b);
      if (uniq.length > 1) out.push({ lv: 'info', geschoss: f.id, gname: f.name, text: 'Räume unterschiedlich hoch (' + uniq.map(mz).join(' / ') + ' m): die Decke liegt auf der lichten Höhe des Geschosses (' + mz(f.lichteHoehe_mm || 0) + ' m), höhere Räume reichen in die Decke', sel: null });
      if (f.rohdecke_mm != null && f.geschossHoehe_mm && f.rohdecke_mm < 100) out.push({ lv: 'warn', geschoss: f.id, gname: f.name, text: 'Rohdecke rechnerisch nur ' + Math.round(f.rohdecke_mm / 10) + ' cm (Geschosshöhe ' + mz(f.geschossHoehe_mm) + ' m − Fußboden − lichte Höhe ' + mz(f.lichteHoehe_mm || 0) + ' m − Abhängung): Höhen in der Bestandsaufnahme prüfen', sel: null }); }
    // Teile eines Geschosses ohne Geschoss darüber (Staffelgeschoss, eingeschossiger Anbau): dort liegt kein Dach aus dem Modell
    const mit = fs.filter(f => (f.waende || []).some(w => !GM.isHilf(w)));
    mit.slice(0, -1).forEach((f, i) => { const o = mit[i + 1], so = stp[o.id] || { dx: 0, dy: 0 }, sf = stp[f.id] || { dx: 0, dy: 0 }, uf = GM.umriss(f).map(q => [q[0] + sf.dx, q[1] + sf.dy]), uo = GM.umriss(o).map(q => [q[0] + so.dx, q[1] + so.dy]);
      if (uf.length < 3 || uo.length < 3) return; const xs = uf.map(q => q[0]), ys = uf.map(q => q[1]), s = 200; let frei = 0;
      for (let x = Math.min(...xs) + s / 2; x < Math.max(...xs); x += s) for (let y = Math.min(...ys) + s / 2; y < Math.max(...ys); y += s) if (GM.inPoly([x, y], uf) && !GM.inPoly([x, y], uo)) frei += s * s;
      if (frei > 2e6) out.push({ lv: 'info', geschoss: f.id, gname: f.name, text: 'Rund ' + Math.round(frei / 1e6) + ' m² ohne ' + (o.name || 'Geschoss') + ' darüber: dort grenzt die Decke an Außenluft (Flachdach oder Terrasse in Raumtool anlegen)', sel: null }); });
    // Außenwand mit Räumen auf beiden Seiten (z. B. Innenwand mit dem Wandtyp „Außenwand“ gezeichnet): zählt sonst als Außenfläche
    for (const f of mit) { const rs = GM.roomsWithMeta(f, f.raeume || []), n = new Map(); rs.forEach(r => r.waende.forEach(w => n.set(w, (n.get(w) || 0) + 1)));
      const innen = f.waende.filter(w => w.ext && !GM.isHilf(w) && n.get(w.id) >= 2);
      if (innen.length) out.push({ lv: 'warn', geschoss: f.id, gname: f.name, text: (innen.length === 1 ? 'Eine Außenwand liegt' : innen.length + ' Außenwände liegen') + ' zwischen zwei Räumen: Wandtyp auf Innenwand stellen (Auswahl), sonst zählt sie als Außenfläche', sel: { kind: 'wall', id: innen[0].id } }); }
    // ausgebautes Dach: Räume ohne Stehhöhe unter der Dachfläche (z. B. Flachdach oder flaches Dach ohne Kniestock „ab Boden“)
    if (doc.dach && doc.dach.bezug === 'boden') { const DAx = GM.dach(doc, doc.dach); if (DAx) { const ft = fs.find(f => f.id === DAx.geschoss), o = stp[DAx.geschoss] || { dx: 0, dy: 0 };
      if (ft) for (const r of GM.roomsWithMeta(ft, ft.raeume || [])) { let mx = -Infinity; // größte Höhe exakt: die Unterseite ist je Zelle eben, das Maximum liegt an einer Ecke
        for (const Q of zerlegen(r.kontur.map(q => [q[0] + o.dx, q[1] + o.dy]), dachLinien(DAx), 1)) for (const [x, y] of eckenUndMitte(Q)) mx = Math.max(mx, GM.dachUnten(DAx, x, y) - (ft.niveau_mm || 0));
        if (mx < 1500) out.push({ lv: 'warn', geschoss: ft.id, gname: ft.name, text: '„' + r.name + (mx <= 5 ? '“ hat unter dem Dach keine Raumhöhe (im IFC mit voller lichter Höhe)' : '“ hat unter dem Dach höchstens ' + String(Math.round(mx / 10) / 100).replace('.', ',') + ' m Höhe') + ': Kniestock, Neigung oder Dachbezug prüfen', sel: { kind: 'room', mitte: r.mitte } }); }
      const wi = ft ? wandImDach(doc, DAx) : new Set(); if (wi.size) out.push({ lv: 'info', geschoss: ft.id, gname: ft.name, text: (wi.size === 1 ? 'Eine Wand liegt' : wi.size + ' Wände liegen') + ' ganz im Dachaufbau (Traufe ohne Kniestock): in der IFC ohne Wand, das Dach liegt dort auf dem Boden auf', sel: { kind: 'wall', id: [...wi][0] } }); } }
    // Dachflächenfenster: ganz auf der Dachfläche, Fläche vorhanden
    if (doc.dach && (doc.dach.fenster || []).length && doc.dach.form !== 'kein') { const DAf = GM.dach(doc, doc.dach); if (DAf) { const ft = fs.find(f => f.id === DAf.geschoss) || {}, da = new Set((DAf.fenster || []).map(w => w.nr));
      if (DAf.form === 'flach') out.push({ lv: 'warn', geschoss: ft.id, gname: ft.name, text: 'Dachflächenfenster auf dem Flachdach werden nicht übernommen (Dachform ändern oder Fenster entfernen)', sel: null });
      else doc.dach.fenster.forEach((w, i) => { const f = (DAf.fenster || []).find(x => x.nr === i + 1);
        if (!da.has(i + 1)) out.push({ lv: 'warn', geschoss: ft.id, gname: ft.name, text: 'Dachfenster ' + (i + 1) + ': die gewählte Dachfläche gibt es nicht mehr (Dach geändert) – unter Dach eine Fläche wählen', sel: null });
        else if (!f.passt) out.push({ lv: 'warn', geschoss: ft.id, gname: ft.name, text: 'Dachfenster ' + (i + 1) + ' liegt nicht ganz auf seiner Dachfläche (zu groß, zu hoch oder am Rand): Unterkante, Mitte oder Fläche ändern – in der IFC ohne dieses Fenster', sel: null });
        else if (f.ueberlappt) out.push({ lv: 'warn', geschoss: ft.id, gname: ft.name, text: 'Dachfenster ' + (i + 1) + ' überschneidet ein anderes Dachfenster derselben Fläche: Mitte oder Unterkante ändern', sel: null }); }); } }
    // Doppelhaushälfte / Reihenhaus ohne Wand zum Nachbargebäude: Raumtool rechnete die Haustrennwand gegen Außenluft
    { const typ = String((doc.objekt || {}).typ || ''); if (/doppelhaus|reihen/i.test(typ) && fs.some(f => (f.waende || []).some(w => w.ext)) && !fs.some(f => (f.waende || []).some(w => w.ext && w.grenzt === 'nachbar')))
      out.push({ lv: 'warn', geschoss: null, gname: '', text: typ + ' ohne Wand zum Nachbargebäude: Haustrennwand wählen und „Angrenzung: Nachbargebäude“ setzen (sonst rechnet Raumtool gegen Außenluft)', sel: null }); }
    // Wohneinheiten gegen die Anzahl laut Bestandsaufnahme
    const soll = doc.objekt && doc.objekt.we, alle = mit.map(f => ({ f, rs: GM.roomsWithMeta(f, f.raeume || []) })), weS = new Set(alle.flatMap(x => x.rs.map(r => r.we).filter(Boolean)));
    if (mit.length && (soll > 1 || weS.size)) { const f0 = mit[0];
      if (!weS.size) out.push({ lv: 'warn', geschoss: f0.id, gname: '', text: 'Noch keine Wohneinheiten zugeordnet (laut Bestandsaufnahme ' + soll + '). Unter Räume: Wohneinheiten erkennen', sel: null, tab: 'raeume' });
      else { if (soll && weS.size !== soll) out.push({ lv: 'warn', geschoss: f0.id, gname: '', text: weS.size + ' Wohneinheiten zugeordnet, laut Bestandsaufnahme ' + soll, sel: null });
        for (const { f, rs } of alle) { const ohne = rs.filter(r => !r.we && !GM.istAllgemein(r)); if (ohne.length) out.push({ lv: 'info', geschoss: f.id, gname: f.name, text: (ohne.length === 1 ? 'Raum ' : ohne.length + ' Räume ') + 'ohne Wohneinheit: ' + ohne.slice(0, 6).map(r => r.name).join(', ') + (ohne.length > 6 ? ' …' : ''), sel: ohne.length === 1 ? { kind: 'room', mitte: ohne[0].mitte } : null }); } } }
    return out;
  }

  /* Öffnungen in den tatsächlichen Wandkörper rücken (Wandenden sind an Stößen gekürzt) */
  function einruecken(g) {
    const E = wallEnds(g), N = new Map(g.knoten.map(n => [n.id, n])); let ch = false;
    const os = (g.oeffnungen || []).map(o => { const w = o.wand && g.waende.find(x => x.id === o.wand); if (!w || GM.isHilf(w) || E.links.has(w.id)) return o; const a = N.get(w.a), b = N.get(w.b), L = Math.hypot(b.x - a.x, b.y - a.y), e = E.get(w.id), x0 = -e.a, x1 = L + e.b;
      if (x1 - x0 < 220 && !o.geloescht) { ch = true; return o.quelle || o.ersetzt ? { id: o.id, ersetzt: o.quelle || o.ersetzt, geloescht: true, verloren: true, wand: null } : null; } // Wandstück zu kurz für eine Öffnung (z. B. nach dem Kürzen einer Wand); aus der Bestandsaufnahme: bleibt ausgeblendet (Prüfung)
      const br = Math.round(Math.min(o.breite, Math.max(200, x1 - x0 - 20))), ab = Math.round(Math.max(x0 + 10, Math.min(x1 - br - 10, o.abstand)));
      if (br === o.breite && ab === o.abstand) return o; ch = true; return { ...o, breite: br, abstand: ab }; });
    return ch ? { ...g, oeffnungen: os.filter(Boolean) } : g;
  }

  /* Was nach dem IFC-Import in Raumtool 3D noch von Hand zu tun ist (Raumtool übernimmt diese Angaben nicht aus der IFC,
     Tests vom 25.11.2026). Liefert Abschnitte [{ titel, punkte: [text] }]; leere Abschnitte fallen weg. */
  function nacharbeit(doc, opts = {}) {
    const fs = (doc.geschosse || []).filter(f => (f.waende || []).some(w => !GM.isHilf(w))), out = [], m = v => String(Math.round(v) / 1000).replace('.', ','), cm = v => String(Math.round(v / 10 * 10) / 10).replace('.', ',');
    const DA = doc.dach ? GM.dach(doc, doc.dach) : null;
    // Raumtool 3D übernimmt Niveau und Geschosshöhe, setzt im Geschossdialog aber Rohdecke 25 cm (Test 30.11.2026); die Deckenplatten kommen aus der IFC
    out.push({ titel: 'Geschosse: Rohdecke im Geschossdialog eintragen (Raumtool setzt 25 cm vor; Niveau und Geschosshöhe kommen aus der IFC)', punkte: fs.map((f, i) => { const rd = f.rohdecke_mm, nx = fs[i + 1];
      return (f.name || f.id) + ': Rohdecke ' + (rd ? cm(rd) + ' cm' : 'nicht erfasst') + (rd && Math.abs(rd - 250) < 5 ? ' (wie Raumtool-Vorgabe, nichts zu tun)' : '') + ', lichte Höhe ' + cm(f.lichteHoehe_mm || 2500) + ' cm (Niveau ' + m(f.niveau_mm || 0) + ' m, Geschosshöhe ' + m(nx && nx.niveau_mm != null && f.niveau_mm != null ? nx.niveau_mm - f.niveau_mm : f.geschossHoehe_mm || 2800) + ' m)'; }) });
    const rp = []; fs.forEach(f => { const rs = GM.roomsWithMeta(f, f.raeume || []), grp = new Map(); rs.forEach(r => { const k = r.beheizt === 'nein' ? 'unbeheizt' : r.temp != null && Number(r.temp) !== 20 ? String(r.temp).replace('.', ',') + ' °C' : null; if (!k) return; if (!grp.has(k)) grp.set(k, []); if (!grp.get(k).includes(r.name)) grp.get(k).push(r.name); });
      for (const [k, ns] of grp) rp.push((f.name || '') + ': ' + ns.join(', ') + ': ' + k); });
    if (rp.length) out.push({ titel: 'Räume: Konditionierung prüfen (Raum-Zonen sind angelegt)', punkte: rp });
    const ag = []; fs.forEach(f => { const N = new Map(f.knoten.map(n => [n.id, n])), grp = new Map(); f.waende.filter(w => w.ext && w.grenzt && w.grenzt !== 'aussen' && !GM.isHilf(w)).forEach(w => { const a = N.get(w.a), b = N.get(w.b); if (!a || !b) return; const k = { erdreich: 'Erdreich', nachbar: 'Nachbargebäude', unbeheizt: 'unbeheizten Bereich' }[w.grenzt]; grp.set(k, (grp.get(k) || 0) + Math.hypot(b.x - a.x, b.y - a.y)); });
      for (const [k, L] of grp) ag.push((f.name || f.id) + ': Außenwand an ' + k + ', zusammen ' + m(L) + ' m Wandlänge'); });
    if (ag.length) out.push({ titel: 'Angrenzung der Außenwände setzen (in der IFC als Eigenschaft „Angrenzung“, Raumtool rechnet sonst gegen Außenluft)', punkte: ag });
    const wl = GM.weListe(doc); if (wl.length) out.push({ titel: 'Wohneinheiten prüfen (' + wl.length + ' WE, kommen als Raum-Zonen in Raumtool an)', punkte: wl.map(w => { const gs = [...new Set(w.raeume.map(r => r.geschoss))]; return w.we + ' (' + w.flaeche_m2.toFixed(2).replace('.', ',') + ' m², ' + gs.join(' + ') + '): ' + w.raeume.map(r => r.name).join(', '); }) });
    if (DA) { const dp = []; if (DA.bezug === 'boden') dp.push('Ausgebautes Dach: „Dicke der Konstruktion“ bei 15 cm lassen, sonst stimmen Dachunterseite und Raumvolumen nicht.');
      const liste = GM.dachFlaechenListe(DA, opts.nord); (DA.fenster || []).forEach(w => { const fl = liste.find(x => x.k === w.flaeche); dp.push('Dachfenster ' + w.nr + ': ' + cm(w.breite) + ' × ' + cm(w.hoehe) + ' cm, Unterkante ' + cm(w.unterkante) + ' cm über ' + (DA.bezug === 'boden' ? 'Rohfußboden Dachgeschoss' : 'Oberkante oberster Decke') + ', Mitte ' + String(Math.round(w.mitte / 10) / 100).replace('.', ',') + ' m von der Traufecke, ' + (fl ? 'Dachfläche ' + fl.nr + ' (fällt nach ' + fl.richtung + ', ' + fl.neigung + '°)' : 'Dachfläche ' + (w.flaeche + 1)) + (w.passt ? '' : ' – passt nicht auf die Fläche, erst im Gebäudemodell korrigieren')); });
      if (dp.length) out.push({ titel: 'Dach', punkte: dp }); }
    const pr = pruefen(doc).filter(x => x.lv === 'warn' || /ohne .* darüber/.test(x.text)); if (pr.length) out.push({ titel: 'Aus der Prüfung', punkte: pr.map(x => (x.gname ? x.gname + ': ' : '') + x.text) });
    return out; }
  function nacharbeitText(doc, opts = {}) { return ['Nacharbeit in Raumtool 3D – ' + (opts.titel || doc.projektName || doc.name || doc.id || 'Projekt'), ''].concat(...nacharbeit(doc, opts).map(a => [a.titel, ...a.punkte.map(p => '  – ' + p), ''])).join('\r\n'); }
  /* Flächenliste je Raum (Innenmaße): Fläche, lichte Höhe, Volumen (unter dem Dach über der Dachunterseite begrenzt),
     Außenwand und Fenster/Türen nach Himmelsrichtung (8 Richtungen, Bezug Nord aus der Bestandsaufnahme). Außenwand brutto =
     Länge der Raumseite an einer Außenwand × lichte Höhe; netto = brutto − Öffnungen. Zum Gegenprüfen mit Raumtool/H73. */
  const RICHT = ['N', 'NO', 'O', 'SO', 'S', 'SW', 'W', 'NW'];
  const GRENZ = { aussen: 'Außenluft', erdreich: 'Erdreich', nachbar: 'Nachbargebäude', unbeheizt: 'unbeheizter Bereich' };
  /* Schnittfläche zweier einfacher Polygone (Räume, Umrisse; beliebig geformt): in Dreiecke zerlegen (Ohrenschneiden), Dreieckspaare
     mit Sutherland-Hodgman schneiden. Genau, für Räume mit bis zu einigen Dutzend Ecken schnell genug. */
  const flA = P => { let s = 0; for (let i = 0; i < P.length; i++) { const a = P[i], b = P[(i + 1) % P.length]; s += a[0] * b[1] - b[0] * a[1]; } return s / 2; };
  const kr = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
  function dreiecke(P0) { const P = flA(P0) < 0 ? P0.slice().reverse() : P0.slice(), out = []; let g = 0;
    while (P.length > 3 && g++ < 2000) { let ok = false;
      for (let i = 0; i < P.length; i++) { const a = P[(i + P.length - 1) % P.length], b = P[i], c = P[(i + 1) % P.length]; if (kr(a, b, c) <= 1e-9) continue;
        if (P.some(q => q !== a && q !== b && q !== c && kr(a, b, q) >= 0 && kr(b, c, q) >= 0 && kr(c, a, q) >= 0)) continue; out.push([a, b, c]); P.splice(i, 1); ok = true; break; }
      if (!ok) { P.splice(1, 1); } } // entartet (Nadel, doppelte Punkte): Punkt verwerfen
    if (P.length === 3 && Math.abs(flA(P)) > 1e-6) out.push(P); return out; }
  function konvexSchnitt(S, C) { let o = S; for (let i = 0; i < C.length && o.length; i++) { const a = C[i], b = C[(i + 1) % C.length], inp = o; o = [];
      for (let j = 0; j < inp.length; j++) { const P = inp[j], Q = inp[(j + 1) % inp.length], sp = kr(a, b, P), sq = kr(a, b, Q); if (sp >= 0) o.push(P); if ((sp >= 0) !== (sq >= 0)) { const t = sp / (sp - sq); o.push([P[0] + (Q[0] - P[0]) * t, P[1] + (Q[1] - P[1]) * t]); } } }
    return o; }
  const box = P => { const xs = P.map(q => q[0]), ys = P.map(q => q[1]); return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)]; };
  function schnittFlaeche(A, B) { if (A.b[0] > B.b[2] || B.b[0] > A.b[2] || A.b[1] > B.b[3] || B.b[1] > A.b[3]) return 0; let s = 0; for (const t of A.t) for (const u of B.t) { const q = konvexSchnitt(t, u); if (q.length > 2) s += Math.abs(flA(q)); } return s; }
  const flaechenObjekt = P => ({ P, b: box(P), t: dreiecke(P), A: Math.abs(flA(P)) });
  /* Dachunterseite stückweise eben: Linien (a·x + b·y + c = 0, Plan in mm), an denen die Unterseite knickt oder springt –
     gleiche Höhe zweier Dachebenen (First, Grat, Kehle), Grundrisskanten der Dachteile, optional Höhenlinien (Ebene = z).
     In jeder Zelle einer Zerlegung entlang dieser Linien ist die Unterseite eine Ebene: Integral und Maximum werden exakt. */
  function dachLinien(DA, hoehen = []) { const E = DA.teile && DA.teile.length > 1 ? DA.teile.flatMap(T => T.ebenen) : DA.ebenen, L = [];
    for (let i = 0; i < E.length; i++) for (let k = i + 1; k < E.length; k++) { const a = E[i].a - E[k].a, b = E[i].b - E[k].b; if (Math.abs(a) + Math.abs(b) > 1e-9) L.push([a, b, (E[i].c - E[i].dz) - (E[k].c - E[k].dz)]); }
    if (DA.teile && DA.teile.length > 1) L.push(...zonenLinien(DA));
    for (const z of hoehen) for (const e of E) if (Math.abs(e.a) + Math.abs(e.b) > 1e-12) L.push([e.a, e.b, e.c - e.dz - z]);
    return L; }
  /* Grenzen zwischen Dachteilen: Grundrisse der Teile und Schnittlinien von Ebenen verschiedener Teile (innerhalb einer Zelle bildet
     immer derselbe Teil die Unterseite) */
  function teilLinien(DA) { const L = [];
    DA.teile.forEach((T, i) => DA.teile.forEach((U, k) => { if (k <= i) return; for (const e of T.ebenen) for (const f of U.ebenen) { const a = e.a - f.a, b = e.b - f.b; if (Math.abs(a) + Math.abs(b) > 1e-9) L.push([a, b, (e.c - e.dz) - (f.c - f.dz)]); } }));
    L.push(...zonenLinien(DA)); return L; }
  // Kanten der Dachzonen (Kerne, Verlängerungen, Überstände) als Linien, ohne Doppelte
  function zonenLinien(DA) { const xs = new Set(), ys = new Set(); DA.teile.forEach(T => (T.zonen || [T.fp]).forEach(Q => { xs.add(Q[0]); xs.add(Q[2]); ys.add(Q[1]); ys.add(Q[3]); }));
    const [c, s] = DA.dreh || [1, 0]; return [...[...xs].map(x => [c, s, -x]), ...[...ys].map(y => [-s, c, -y])]; } // gedrehtes System: x' = x·c + y·s, y' = −x·s + y·c
  /* Ecken und Mitte einer Zelle (Mitte: ohne Dachteil darüber ist die Unterseite unendlich hoch, das zeigen die Ecken auf dem Rand nicht) */
  /* Ecken leicht nach innen (d: 2 mm in den Einheiten der Zelle), damit eine Ecke auf der Grenze zweier Dachzonen sicher zur Zelle gehört
     (dachUnten nimmt auf der Grenze das Maximum beider Zonen: eine Wand ganz unter dem niedrigeren Dach galt sonst als teils frei) */
  const eckenUndMitte = (Q, d = 2) => { const c = Q.reduce((s2, q) => [s2[0] + q[0] / Q.length, s2[1] + q[1] / Q.length], [0, 0]);
    // je Ecke entlang der Winkelhalbierenden, bis sie von beiden anliegenden Kanten d entfernt ist (zur Mitte hin genügte nicht: Ecke blieb im Toleranzband einer Kante)
    return [...Q.map((q, i) => { const a = Q[(i + Q.length - 1) % Q.length], b = Q[(i + 1) % Q.length], la = Math.hypot(a[0] - q[0], a[1] - q[1]), lb = Math.hypot(b[0] - q[0], b[1] - q[1]);
      if (la < 1e-12 || lb < 1e-12) return q; const e1 = [(a[0] - q[0]) / la, (a[1] - q[1]) / la], e2 = [(b[0] - q[0]) / lb, (b[1] - q[1]) / lb], h = [e1[0] + e2[0], e1[1] + e2[1]], lh = Math.hypot(...h);
      if (lh < 1e-9) return q; const bi = [h[0] / lh, h[1] / lh], sn = Math.abs(e1[0] * bi[1] - e1[1] * bi[0]), s0 = Math.min(sn > 1e-6 ? d / sn : d, 0.25 * Math.min(la, lb));
      const p = [q[0] + bi[0] * s0, q[1] + bi[1] * s0]; return (p[0] - c[0]) * (q[0] - c[0]) + (p[1] - c[1]) * (q[1] - c[1]) <= (q[0] - c[0]) ** 2 + (q[1] - c[1]) ** 2 ? p : [q[0] + (c[0] - q[0]) * 0.1, q[1] + (c[1] - q[1]) * 0.1]; }), c]; };
  /* Zellen mit gleichem Dachteil, die eine ganze Kante teilen, zu einem Polygon vereinen (nur wenn es einfach bleibt) */
  function vereinen(zellen, teil) { const Z = zellen.map((Q, k) => ({ Q, t: teil[k] })), gl = (a, b) => Math.abs(a[0] - b[0]) < 1e-7 && Math.abs(a[1] - b[1]) < 1e-7;
    const einfach = M => { for (let i = 0; i < M.length; i++) for (let j = i + 1; j < M.length; j++) if (gl(M[i], M[j])) return false;
      for (let i = 0; i < M.length; i++) for (let j = i + 2; j < M.length; j++) { if (i === 0 && j === M.length - 1) continue; const [a, b, c, d] = [M[i], M[i + 1], M[j], M[(j + 1) % M.length]], r = [b[0] - a[0], b[1] - a[1]], sv = [d[0] - c[0], d[1] - c[1]], den = r[0] * sv[1] - r[1] * sv[0]; if (Math.abs(den) < 1e-15) continue;
        const w = [c[0] - a[0], c[1] - a[1]], t = (w[0] * sv[1] - w[1] * sv[0]) / den, uu = (w[0] * r[1] - w[1] * r[0]) / den; if (t > 1e-9 && t < 1 - 1e-9 && uu > 1e-9 && uu < 1 - 1e-9) return false; } return true; };
    // Punkte auf einer Geraden entfernen (aus dem Zusammenfassen): Boolesche Kerne stolpern sonst über geteilte Kanten
    const glatt = Q => { let P = Q.slice(), ch2 = true; while (ch2 && P.length > 3) { ch2 = false; for (let i = 0; i < P.length; i++) { const a = P[(i + P.length - 1) % P.length], b = P[i], c = P[(i + 1) % P.length];
      if (Math.abs((b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0])) < 1e-9 && (b[0] - a[0]) * (c[0] - b[0]) + (b[1] - a[1]) * (c[1] - b[1]) >= 0) { P.splice(i, 1); ch2 = true; break; } } } return P; };
    let ch = true; while (ch) { ch = false;
      suche: for (let i = 0; i < Z.length; i++) for (let j = i + 1; j < Z.length; j++) { if (Z[i].t !== Z[j].t) continue; const A = Z[i].Q, B = Z[j].Q;
        for (let a = 0; a < A.length; a++) for (let b = 0; b < B.length; b++) { if (!gl(A[a], B[(b + 1) % B.length]) || !gl(A[(a + 1) % A.length], B[b])) continue;
          const M = [...A.slice(0, a + 1)]; for (let k = 0; k < B.length - 2; k++) M.push(B[(b + 2 + k) % B.length]); M.push(...A.slice(a + 1));
          const Mg = glatt(M); if (!einfach(Mg) || !konvex(Mg)) continue; Z[i] = { Q: Mg, t: Z[i].t }; Z.splice(j, 1); ch = true; break suche; } } } // nur konvex: nicht konvexe Teilkörper schnitt IfcOpenShell falsch
    return { zellen: Z.map(z => z.Q), teil: Z.map(z => z.t) }; }

  /* Ebenen eines Dachteils, die über dem Profil (Plan, mm) irgendwo die Unterseite bilden und unter ztop liegen */
  function noetigeEbenen(pts, E, ztop) { const z = (e, x, y) => e.a * x + e.b * y + e.c - e.dz, tief = e => pts.some(([x, y]) => z(e, x, y) < ztop - 5);
    if (E.length < 2) return E.filter(tief); const L = [], ja = new Set();
    for (let i = 0; i < E.length; i++) for (let k = i + 1; k < E.length; k++) { const a = E[i].a - E[k].a, b = E[i].b - E[k].b; if (Math.abs(a) + Math.abs(b) > 1e-9) L.push([a, b, (E[i].c - E[i].dz) - (E[k].c - E[k].dz)]); }
    for (const Q of zerlegen(pts, L, 1, true)) { const c = Q.reduce((s2, q) => [s2[0] + q[0] / Q.length, s2[1] + q[1] / Q.length], [0, 0]); let bi = 0;
      E.forEach((e, i) => { if (z(e, c[0], c[1]) < z(E[bi], c[0], c[1])) bi = i; }); if (Q.some(([x, y]) => z(E[bi], x, y) < ztop - 5)) ja.add(bi); }
    return E.filter((e, i) => ja.has(i)); }
  const halbEbene = (P, [a, b, c], sg) => { const o = []; for (let i = 0; i < P.length; i++) { const p = P[i], q = P[(i + 1) % P.length], vp = sg * (a * p[0] + b * p[1] + c), vq = sg * (a * q[0] + b * q[1] + c); if (vp >= 0) o.push(p); if ((vp >= 0) !== (vq >= 0)) { const t = vp / (vp - vq); o.push([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]); } } return o; };
  const konvex = P => { let sg = 0; for (let i = 0; i < P.length; i++) { const k = kr(P[i], P[(i + 1) % P.length], P[(i + 2) % P.length]); if (Math.abs(k) < 1e-12) continue; if (sg && Math.sign(k) !== sg) return false; sg = Math.sign(k); } return true; };
  /* Profilpunkte, die kaum von der Geraden durch ihre Nachbarn abweichen (≤ tol, in Profileinheiten), und doppelte Punkte weglassen:
     IfcOpenShell schnitt ein Raumprofil mit 1 mm Knick auf 3 m Länge gar nicht (Volumen fünffach) */
  const begradigen = (Q, tol) => { let P = Q.slice(), ch = true; while (ch && P.length > 3) { ch = false; for (let i = 0; i < P.length; i++) { const a = P[(i + P.length - 1) % P.length], b = P[i], c = P[(i + 1) % P.length], d = [c[0] - a[0], c[1] - a[1]], L = Math.hypot(d[0], d[1]);
      if (Math.hypot(b[0] - a[0], b[1] - a[1]) < tol * 0.1 || L < 1e-12) { P.splice(i, 1); ch = true; break; }
      const t = ((b[0] - a[0]) * d[0] + (b[1] - a[1]) * d[1]) / (L * L); if (t > 0 && t < 1 && Math.abs((b[0] - a[0]) * d[1] - (b[1] - a[1]) * d[0]) / L < tol) { P.splice(i, 1); ch = true; break; } } } return P; };
  /* ganz: ein konvexes Profil nicht erst in Dreiecke teilen (weniger Teilkörper) */
  function zerlegen(poly0, linien, minA, ganz) { const poly = poly0.filter((c, i) => { const d = poly0[(i + 1) % poly0.length]; return Math.abs(c[0] - d[0]) > 1e-9 || Math.abs(c[1] - d[1]) > 1e-9; }); // doppelte Punkte: Dreiecke fielen sonst weg
    if (poly.length < 3) return []; let Z = ganz && konvex(poly) ? [poly] : dreiecke(poly); if (!Z.length && Math.abs(flA(poly)) > minA) Z = [poly]; for (const L of linien) Z = Z.flatMap(P => { const bb = box(P), w = Math.max(bb[2] - bb[0], bb[3] - bb[1]); const v = P.map(p => L[0] * p[0] + L[1] * p[1] + L[2]); if (v.every(x => x >= 0) || v.every(x => x <= 0)) return [P]; return [halbEbene(P, L, 1), halbEbene(P, L, -1)].filter(Q => Q.length > 2 && Math.abs(flA(Q)) > minA); }); return Z; }
  /* Volumen eines Raums unter der Dachunterseite (Plan in mm, Höhen über ±0): ∫ min(h, max(0, Unterseite − Boden)) exakt über Zellen */
  function volumenUnterDach(kontur, DA, boden, h) { const Z = zerlegen(kontur, dachLinien(DA, [boden, boden + h]), 1); let v = 0;
    for (const Q of Z) { const c = GM.centroid(Q), A = Math.abs(flA(Q)); v += A * Math.max(0, Math.min(h, GM.dachUnten(DA, c[0], c[1]) - boden)); }
    return v; } // mm³ (in jeder Zelle linear: Mittelwert = Wert im Flächenschwerpunkt, nicht im Mittel der Ecken)

  /* Wände des ausgebauten Dachgeschosses, die ganz über der Dachunterseite liegen (Traufe ohne Kniestock): ohne Körper, fehlen in der IFC.
     Ergebnis: Set der Wandkennungen im Dachgeschoss (wie exportIFC) */
  function wandImDach(doc, DA) { const out = new Set(); if (!DA || DA.bezug !== 'boden') return out; const fs = doc.geschosse || [], f = fs.find(x => x.id === DA.geschoss); if (!f) return out;
    const iEG = Math.max(0, fs.findIndex(x => /^(eg|erd)/i.test(x.name || ''))), fi = fs.indexOf(f); let boden = f.niveau_mm;
    if (boden == null) { boden = 0; if (fi >= iEG) for (let i = iEG; i < fi; i++) boden += fs[i].geschossHoehe_mm || 2800; else for (let i = iEG - 1; i >= fi; i--) boden -= fs[i].geschossHoehe_mm || 2800; }
    const o = GM.stapeln(fs.map(x => ({ id: x.id, name: x.name, lageFrei: x.lageFrei, g: x })))[f.id] || { dx: 0, dy: 0 }, g = { knoten: f.knoten || [], waende: f.waende || [], oeffnungen: [] }, E = wallEnds(g), N = new Map(g.knoten.map(n => [n.id, n])), L0 = dachLinien(DA);
    for (const w of g.waende) { const a = N.get(w.a), b = N.get(w.b), e = E.get(w.id); if (!a || !b || !e || GM.isHilf(w) || E.links.has(w.id)) continue; const L = Math.hypot(b.x - a.x, b.y - a.y); if (L < 10) continue;
      const u = [(b.x - a.x) / L, (b.y - a.y) / L], sv = [-u[1], u[0]], ts = w.ts == null ? w.t / 2 : w.ts, P = (k, q, d) => [k.x + o.dx + u[0] * q + sv[0] * d, k.y + o.dy + u[1] * q + sv[1] * d]; // S-Seite: rechts der Laufrichtung (Plan, y nach unten)
      const Zw = zerlegen([P(a, -e.a, ts), P(b, e.b, ts), P(b, e.b, ts - w.t), P(a, -e.a, ts - w.t)], L0, 1); if (Zw.length && Zw.every(Q => eckenUndMitte(Q).every(([x, y]) => GM.dachUnten(DA, x, y) - boden <= 5))) out.add(w.id); }
    return out; }

  function flaechenListe(doc, opts = {}) {
    const nord = opts.nord || 0, out = [], DA = doc.dach ? GM.dach(doc, doc.dach) : null, fs = doc.geschosse || [];
    const stp = GM.stapeln(fs.map(f => ({ id: f.id, name: f.name, lageFrei: f.lageFrei, g: f })));
    const richtung = (nx, ny) => { const az = ((Math.atan2(nx, -ny) * 180 / Math.PI + nord) % 360 + 360) % 360; return RICHT[Math.round(az / 45) % 8]; }; // Plan: y nach unten, Norden oben
    // Boden und Decke: Geschosse mit Wänden von unten nach oben, Räume und Umriss übereinander gestellt
    const mit = fs.filter(f => (f.waende || []).some(w => !GM.isHilf(w))), lage = new Map(mit.map((f, k) => { const o = stp[f.id] || { dx: 0, dy: 0 }, sh = P => P.map(c => [c[0] + o.dx, c[1] + o.dy]), U = GM.umriss(f);
      return [f.id, { k, raeume: GM.roomsWithMeta(f, f.raeume || []).map(r => ({ ...flaechenObjekt(sh(r.kontur)), warm: r.beheizt !== 'nein' })), umriss: U.length >= 3 ? flaechenObjekt(sh(U)) : null }]; }));
    // Fläche eines Raums gegen das Geschoss darunter/darüber: über/unter beheizten und unbeheizten Räumen, über Wänden anteilig, außerhalb des Umrisses „rest“
    const gegen = (R, nb) => { let w = 0, u = 0; for (const x of nb.raeume) { const a = schnittFlaeche(R, x); if (x.warm) w += a; else u += a; }
      const innen = Math.max(w + u, nb.umriss ? Math.min(R.A, schnittFlaeche(R, nb.umriss)) : w + u), wand = innen - w - u; let rest = Math.max(0, R.A - innen); // über Wänden: anteilig, an der Außenwand also zum Rest
      if (w + u + rest > 0) { const k = wand / (w + u + rest); w += w * k; u += u * k; rest += rest * k; } else rest = wand;
      return { raum: w, unbeheizt: u, rest }; };
    const DACH_UEBER = DA ? (DA.form === 'flach' || DA.bezug === 'boden' ? 'aussen' : 'unbeheizt') : 'aussen'; // Satteldach u. a. auf der Decke: unbeheizter Dachraum
    for (const f of fs) { const g = f, N = new Map(g.knoten.map(n => [n.id, n])), rs = GM.roomsWithMeta(g, f.raeume || []), lh = f.lichteHoehe_mm || 2500, o = stp[f.id] || { dx: 0, dy: 0 };
      const ws = g.waende.filter(w => !GM.isHilf(w)).map(w => { const a = N.get(w.a), b = N.get(w.b), L = Math.hypot(b.x - a.x, b.y - a.y) || 1; return { w, a, b, L, u: [(b.x - a.x) / L, (b.y - a.y) / L] }; });
      const zweiseitig = new Map(); rs.forEach(r => r.waende.forEach(w => zweiseitig.set(w, (zweiseitig.get(w) || 0) + 1)));
      for (const r of rs) { const k = r.kontur, aw = {}, fe = {}, sonst = { erdreich: 0, nachbar: 0, unbeheizt: 0, oeff: 0 }; RICHT.forEach(x => { aw[x] = 0; fe[x] = 0; });
        const m2 = r.meta_hoehe || null, h = (f.raeume || []).find(x => x.bestandsaufnahmeId && x.bestandsaufnahmeId === r.bestandsaufnahmeId && x.hoehe_mm) ? (f.raeume.find(x => x.bestandsaufnahmeId === r.bestandsaufnahmeId).hoehe_mm) : lh;
        /* unter dem ausgebauten Dach: Wand nur bis zur Dachunterseite (Kniestock, Giebeldreieck), Höhe je 20 mm entlang der Wand gemittelt */
        const unterD = DA && DA.bezug === 'boden' && DA.geschoss === f.id, niv0 = f.niveau_mm || 0;
        const wandUnterDach = (p, q) => { const L = Math.hypot(q[0] - p[0], q[1] - p[1]), n = Math.max(2, Math.ceil(L / 20)); let s2 = 0;
          for (let j = 0; j < n; j++) { const t = (j + 0.5) / n; s2 += Math.max(0, Math.min(h, GM.dachUnten(DA, p[0] + (q[0] - p[0]) * t + o.dx, p[1] + (q[1] - p[1]) * t + o.dy) - niv0)); } return s2 / n * L; };
        for (let i = 0; i < k.length; i++) { const p = k[i], q = k[(i + 1) % k.length], L = Math.hypot(q[0] - p[0], q[1] - p[1]); if (L < 50) continue; const d = [(q[0] - p[0]) / L, (q[1] - p[1]) / L], m = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2];
          let n = [-d[1], d[0]]; if (GM.inPoly([m[0] + n[0] * 60, m[1] + n[1] * 60], k)) n = [-n[0], -n[1]]; // Normale nach außen
          const hit = ws.find(x => Math.abs(x.u[0] * d[1] - x.u[1] * d[0]) < 0.02 && (() => { const pr = GM.segProj(m, [x.a.x, x.a.y], [x.b.x, x.b.y]); return pr.t > -0.01 && pr.t < 1.01 && pr.d <= x.w.t + 30; })());
          if (!hit || !hit.w.ext || (zweiseitig.get(hit.w.id) || 0) >= 2) continue; /* Wand zwischen zwei Räumen ist keine Außenfläche */ const R = richtung(n[0], n[1]);
          let fo = 0; for (const op of g.oeffnungen.filter(x => x.wand === hit.w.id)) { const cc = op.abstand + op.breite / 2, pm = [hit.a.x + hit.u[0] * cc, hit.a.y + hit.u[1] * cc], pr = GM.segProj(pm, p, q);
            if (pr.t >= 0 && pr.t <= 1 && pr.d <= hit.w.t + 60) fo += op.breite * op.hoehe / 1e6; }
          if (hit.w.grenzt && hit.w.grenzt !== 'aussen') { sonst[hit.w.grenzt] += Math.max(0, (unterD ? wandUnterDach(p, q) : L * h) / 1e6 - fo); // Erdreich, Nachbargebäude, unbeheizt: eigene Spalten, nicht nach Richtung
            if (hit.w.grenzt === 'erdreich') fe[R] += fo; else sonst.oeff += fo; continue; } // Kellerfenster (Lichtschacht) gehen an Außenluft, Türen zum Treppenhaus/Nachbarn extra
          aw[R] += (unterD ? wandUnterDach(p, q) : L * h) / 1e6; fe[R] += fo; }
        // Volumen: Raster 100 mm, Höhe bis Decke bzw. Dachunterseite
        // Volumen: Fläche × lichte Höhe; unter einem ausgebauten Dach (Bezug Boden) exakt bis zur Dachunterseite (Dach „ab Decke“ liegt über der Decke)
        const unter = DA && DA.bezug === 'boden' && DA.geschoss === f.id, kz = unter ? k.map(c => [c[0] + o.dx, c[1] + o.dy]) : null, vd = unter ? volumenUnterDach(kz, DA, f.niveau_mm || 0, h) : 0, ak = unter ? Math.abs(flA(kz)) : 0;
        const A = r.flaeche_m2, Vr = unter ? A * (ak ? vd / ak : h) / 1000 : A * h / 1000; // genaue Fläche × mittlere Höhe
        const mr = (f.raeume || []).find(x => x.bestandsaufnahmeId && x.bestandsaufnahmeId === r.bestandsaufnahmeId) || {}; // Angabe der Bestandsaufnahme: Boden/Decke grenzt an
        const L0 = lage.get(f.id), boden = { erdreich: 0, unbeheizt: 0, aussen: 0, raum: 0 }, decke = { unbeheizt: 0, aussen: 0, raum: 0 }, dach = Object.fromEntries(RICHT.map(x => [x, 0])), qm = v => v / 1e6;
        if (L0) { const R = flaechenObjekt(k.map(c => [c[0] + o.dx, c[1] + o.dy])), unten = mit[L0.k - 1] && lage.get(mit[L0.k - 1].id), oben = mit[L0.k + 1] && lage.get(mit[L0.k + 1].id), bodenRest = (f.niveau_mm || 0) <= 1000 ? 'erdreich' : 'aussen';
          if (mr.boden && mr.boden in boden) boden[mr.boden] = A; else if (!unten) boden.erdreich = A; else { const x = gegen(R, unten), s = A / (qm(x.raum + x.unbeheizt + x.rest) || 1); boden.raum = qm(x.raum) * s; boden.unbeheizt = qm(x.unbeheizt) * s; boden[bodenRest] += qm(x.rest) * s; }
          if (unterD && !oben && (!mr.decke || mr.decke === 'aussen')) { /* Dach im Dachgeschoss: je sichtbarem Dachstück der Raum, wo die Unterseite unter der Raumhöhe liegt → geneigte Fläche nach Richtung;
              der Rest ist die ebene Decke (Kehlbalkenlage) gegen den Spitzboden */ const cut = (P, a, b, c) => { const out2 = []; P.forEach((p0, i) => { const p1 = P[(i + 1) % P.length], v0 = a * p0[0] + b * p0[1] + c, v1 = a * p1[0] + b * p1[1] + c; if (v0 >= 0) out2.push(p0); if ((v0 >= 0) !== (v1 >= 0)) { const t = v0 / (v0 - v1); out2.push([p0[0] + (p1[0] - p0[0]) * t, p0[1] + (p1[1] - p0[1]) * t]); } }); return out2; };
            const kz2 = k.map(c => [c[0] + o.dx, c[1] + o.dy]); let schraeg = 0;
            for (const { q: P, e } of (DA.stuecke || DA.flaechen.map((q, j) => ({ q, e: DA.ebenen[j] })))) { const sg = flA(P) > 0 ? 1 : -1; let Q = kz2;
              P.forEach((a, i) => { const b = P[(i + 1) % P.length]; if (Q.length >= 3) Q = cut(Q, -sg * (b[1] - a[1]), sg * (b[0] - a[0]), sg * ((b[1] - a[1]) * a[0] - (b[0] - a[0]) * a[1])); });
              if (Q.length >= 3) Q = cut(Q, -e.a, -e.b, -(e.c - e.dz) + niv0 + h); const ap = Q.length >= 3 ? Math.abs(flA(Q)) / 1e6 : 0; if (ap < 1e-4) continue;
              const sl = Math.hypot(e.a, e.b); schraeg += ap; decke.aussen += ap; if (sl >= 0.02) dach[richtung(-e.a / sl, -e.b / sl)] += ap * Math.hypot(1, sl); } // Decke an Dach: Grundrissfläche; geneigt: wahre Fläche nach Richtung
            const eben = A - schraeg; if (eben > 0.01) decke[mr.decke && mr.decke !== 'aussen' ? mr.decke : 'unbeheizt'] += eben; }
          else if (mr.decke && mr.decke in decke) decke[mr.decke] = A; else if (!oben) decke[DA && DA.geschoss === f.id ? DACH_UEBER : 'aussen'] = A; else { const x = gegen(R, oben), s = A / (qm(x.raum + x.unbeheizt + x.rest) || 1); decke.raum = qm(x.raum) * s; decke.unbeheizt = qm(x.unbeheizt) * s; decke.aussen += qm(x.rest) * s; } }
        out.push({ geschoss: f.name, raum: r.name, baId: r.bestandsaufnahmeId || null, we: r.we || '', nutzung: r.nutzung || '', beheizt: r.beheizt === 'nein' ? 'nein' : 'ja', temp: r.temp, flaeche_m2: A, hoehe_m: h / 1000, volumen_m3: Vr,
          aussenwand: Object.fromEntries(RICHT.map(x => [x, Math.max(0, aw[x] - fe[x])])), oeffnungen: fe, erdreich_m2: sonst.erdreich, nachbar_m2: sonst.nachbar, unbeheizt_m2: sonst.unbeheizt, oeffnungen_innen_m2: sonst.oeff, boden, decke, dach }); } }
    return out; }
  function flaechenCSV(doc, opts = {}) { const z = v => v == null || v === '' ? '' : typeof v === 'number' ? v.toFixed(2).replace('.', ',') : '"' + String(v).replace(/"/g, '""') + '"';
    const rows = flaechenListe(doc, opts), kopf = ['Geschoss', 'Raum', 'WE', 'Nutzung', 'beheizt', 'Soll °C', 'Fläche m²', 'lichte Höhe m', 'Volumen m³', ...RICHT.map(x => 'AW netto ' + x + ' m²'), ...RICHT.map(x => 'Fenster/Türen ' + x + ' m²'), 'Wand an Erdreich m²', 'Wand an Nachbargebäude m²', 'Wand an unbeheizt m²', 'Türen/Fenster zu Nachbar/unbeheizt m²', 'Boden an Erdreich m²', 'Boden über unbeheizt m²', 'Boden über Außenluft m²', 'Decke unter unbeheizt m²', 'Decke an Außenluft/Dach m²', ...RICHT.map(x => 'Dach geneigt ' + x + ' m²')];
    const sum = k => rows.reduce((s, r) => s + r[k], 0);
    return '\ufeff' + [kopf.map(z).join(';'), ...rows.map(r => [r.geschoss, r.raum, r.we, r.nutzung, r.beheizt, r.temp, r.flaeche_m2, r.hoehe_m, r.volumen_m3, ...RICHT.map(x => r.aussenwand[x]), ...RICHT.map(x => r.oeffnungen[x]), r.erdreich_m2, r.nachbar_m2, r.unbeheizt_m2, r.oeffnungen_innen_m2, r.boden.erdreich, r.boden.unbeheizt, r.boden.aussen, r.decke.unbeheizt, r.decke.aussen, ...RICHT.map(x => (r.dach || {})[x] || 0)].map(z).join(';')),
      ['Summe', '', '', '', '', '', sum('flaeche_m2'), '', sum('volumen_m3'), ...RICHT.map(x => rows.reduce((s, r) => s + r.aussenwand[x], 0)), ...RICHT.map(x => rows.reduce((s, r) => s + r.oeffnungen[x], 0)), sum('erdreich_m2'), sum('nachbar_m2'), sum('unbeheizt_m2'), sum('oeffnungen_innen_m2'), ...['erdreich', 'unbeheizt', 'aussen'].map(x => rows.reduce((s, r) => s + r.boden[x], 0)), ...['unbeheizt', 'aussen'].map(x => rows.reduce((s, r) => s + r.decke[x], 0)), ...RICHT.map(x => rows.reduce((s, r) => s + ((r.dach || {})[x] || 0), 0))].map(z).join(';')].join('\r\n') + '\r\n'; }
  const api = { flaechenListe, flaechenCSV, einruecken, pruefen, nacharbeit, nacharbeitText, exportIFC, wallEnds, guid, dachLinien, _intern: { dreiecke, zerlegen, dachLinien, volumenUnterDach, schnittFlaeche, flaechenObjekt, wandImDach } };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.GMIFC = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
