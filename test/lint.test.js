/* Einfache Code-Prüfung: Zeilenkommentare, die Code verschlucken (Code nach „// …;“ in derselben Zeile), und Syntax des Seitenskripts.
   Der Fehler ist dreimal vorgekommen, als ein Kommentar mitten in eine Zeile eingefügt wurde. */
const assert = require('assert'), fs = require('fs'), vm = require('vm');
const dateien = ['src/core.js', 'src/ifc.js', 'src/page.html', 'tools/testhaeuser.js', 'tools/ba_mfh.js'], funde = [];
const CODE = /;\s*(const|let|var|if|for|return|await|[A-Za-z_$][\w$.]*\s*\(|[A-Za-z_$][\w$.\[\]'"]*\s*(=|\+=|-=)[^=])/;
for (const d of dateien) { const zeilen = fs.readFileSync(__dirname + '/../' + d, 'utf8').split('\n');
  zeilen.forEach((z, i) => { const m = z.match(/^(.*?\S.*?)\s\/\/\s(.*)$/); if (!m) return; const vor = m[1], kom = m[2];
    if ((vor.match(/'/g) || []).length % 2 || (vor.match(/`/g) || []).length % 2 || (vor.match(/"/g) || []).length % 2 || /https?:$/.test(vor)) return; // „//“ in einer Zeichenkette
    if (CODE.test(kom)) funde.push(d + ':' + (i + 1) + '  // ' + kom.slice(0, 90)); }); }
assert.deepStrictEqual(funde, [], 'Kommentar verschluckt Code:\n' + funde.join('\n'));
// Seitenskript muss sich übersetzen lassen
const html = fs.readFileSync(__dirname + '/../dist/gebaeudemodell.html', 'utf8'), skripte = [...html.matchAll(/<script(?![^>]*src=)[^>]*>([\s\S]*?)<\/script>/g)].map(m => m[1]);
skripte.forEach((s, i) => { try { new vm.Script(s, { filename: 'skript' + i }); } catch (e) { assert.fail('Seitenskript ' + i + ': ' + e.message); } });
console.log('ok  Code-Prüfung: keine verschluckten Zeilen, ' + skripte.length + ' Skripte übersetzbar');
