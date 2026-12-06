/* Zufällige rechtwinklige Grundrisse aus Rasterzellen (für Dachtests) */
// Umriss aus zusammenhängenden Rasterzellen ohne Loch (Rand gegen den Uhrzeigersinn verfolgt)
function umriss(seed) { let s = seed * 7919 + 13; const rnd = () => { s = (s * 1103515245 + 12345) % 2147483648; return s / 2147483648; };
  const n = 3 + Math.floor(rnd() * 3), X = [0], Y = [0]; for (let i = 0; i < n; i++) { X.push(X[i] + [600, 1200, 2500, 4000, 5500][Math.floor(rnd() * 5)]); Y.push(Y[i] + [600, 1200, 2500, 4000, 5500][Math.floor(rnd() * 5)]); }
  for (let v = 0; v < 40; v++) { const on = new Set(), k = (i, j) => i + ',' + j, ziel = 2 + Math.floor(rnd() * (n * n - 2)); let i0 = Math.floor(rnd() * n), j0 = Math.floor(rnd() * n); on.add(k(i0, j0));
    for (let g = 0; on.size < ziel && g < 500; g++) { const [a, b] = [...on][Math.floor(rnd() * on.size)].split(',').map(Number), [di, dj] = [[1, 0], [-1, 0], [0, 1], [0, -1]][Math.floor(rnd() * 4)], i = a + di, j = b + dj; if (i >= 0 && j >= 0 && i < n && j < n) on.add(k(i, j)); }
    const E = new Map(); for (const c of on) { const [i, j] = c.split(',').map(Number), P = [[X[i], Y[j]], [X[i + 1], Y[j]], [X[i + 1], Y[j + 1]], [X[i], Y[j + 1]]];
      for (let m = 0; m < 4; m++) { const a = P[m], b = P[(m + 1) % 4], kk = a + '>' + b, rk = b + '>' + a; if (E.has(rk)) E.delete(rk); else E.set(kk, [a, b]); } }
    const next = new Map(); let ok = true; for (const [a, b] of E.values()) { if (next.has(a + '')) ok = false; next.set(a + '', b); } if (!ok) continue;
    const start = [...E.values()][0][0], loop = [start]; let cur = next.get(start + ''), g = 0; while (cur + '' !== start + '' && g++ < 1000) { loop.push(cur); cur = next.get(cur + ''); if (!cur) { ok = false; break; } }
    if (!ok || loop.length !== E.size) continue; // Loch oder getrennt
    const p = loop.filter((q, i) => { const a = loop[(i + loop.length - 1) % loop.length], b = loop[(i + 1) % loop.length]; return (q[0] - a[0]) * (b[1] - q[1]) - (q[1] - a[1]) * (b[0] - q[0]) !== 0; });
    return { p, zellen: on.size, n }; }
  return null; }
function haus(pts) { let g = { knoten: [], waende: [], oeffnungen: [] }; pts.forEach((p, i) => { g = GM.edit.addWall(g, p, pts[(i + 1) % pts.length], { t: 300, ts: 0, ext: true }); }); return g; }
module.exports = { umriss, haus };
