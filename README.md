# Gebäudemodell (cL-energiePlan)

Internes Werkzeug für cL-energiePlan: wandbasiertes Gebäudemodell (Wände, Räume, 3D, IFC).
Ergänzt das Bestandsaufnahme-Tool und läuft als zweite Seite in dessen Claude-Artefakt
(`gebaeudemodell.html`), mit gemeinsamer Datenbank.

Architekturplan (führend): Claude-Doc „BIM-Energieberater-Plattform – Architekturplan v1.0“.

## Stand

- Phase 0 (Technik-Probe) abgenommen am 24.11.2026: gemeinsame Datenbank, Geometrie-Kern,
  2D/3D, Speichern in `modell/{projektId}`.
- Phase A (in Arbeit): Wandausrichtung ohne Versatzstücke, Wandstöße, Editor
  (Wände zeichnen, Öffnungen, Rückgängig, Speichern), IFC-2x3-Export aus dem Wandgraph.
  Offen: Import-Test der IFC in Raumtool 3D.
- Referenzgebäude: Beispiel-EFH 1978 (`fixtures/beispiel.json`).

## Aufbau

| Pfad | Inhalt |
| --- | --- |
| `src/core.js` | Geometrie-Kern: Wandgraph (mm), Raumerkennung, Innenkontur, Umrechnung raumbasierter Grundrisse |
| `src/ifc.js` | IFC-2x3-Export: Wände mit Achse und Schichtdicke, Wandstöße ohne Lücken/Überschneidung, Öffnungen, Räume, stabile GUIDs |
| `src/page.html` | Seite „Gebäudemodell“ (Editor 2D, 3D mit Three.js r128, Speichern, IFC-Übergabe) |
| `build.js` | baut `dist/gebaeudemodell.html` (Kern wird eingebettet) |
| `test/core.test.js` | Kern-Tests inkl. Flächen-Rundlauf am Referenzgebäude und Bearbeiten |
| `test/ifc.test.js` | IFC: keine Überschneidungen/Lücken der Wandkörper, Datei mit web-ifc lesbar (braucht `polygon-clipping`, `web-ifc` unter `/tmp/nm`) |
| `test/page_test.py` | Browser-Test der Seite mit simulierter Datenbank (Playwright) |
| `fixtures/` | Referenzdaten |

## Regeln

- Das Gebäudemodell schreibt nur in die Sammlung `modell`, nie in `projekte`
  (das Bestandsaufnahme-Tool speichert Projekte als ganzes Dokument).
- Abgeleitete Daten (Raumkontur, Fläche, Begrenzungen) erzeugt nur der Kern.
- Jede Änderung: `node test/core.test.js`, `node test/ifc.test.js`, `node build.js`, `python3 test/page_test.py`.
- Wände: Achse a→b, Dicke `t` (mm), `ts` = Dickenanteil auf der S-Seite (rechts der Laufrichtung im Bildschirm).
- Höhen kommen aus dem Höhenmodell der Bestandsaufnahme (`GM.hoehen`, wie Raumtool 3D): Geschossniveau (OKFF) als
  Elevation, Raumhöhe je Raum als IfcSpace-Höhe, Rohdecke als IfcSlab über jedem Geschoss, Bodenplatte nur wenn erfasst.
  Raumtool 3D übernimmt Niveau und Raumhöhen, die Rohdecke aber nicht aus der IfcSlab (setzt 25 cm; Test 25.11.2026).
- Abgleich beim Laden (`GM.syncFromBA`): Fenster und Türen kommen immer aus der Bestandsaufnahme (Kennung `quelle`),
  im Editor geänderte gelten als Ersatz (`ersetzt`), eigene als `eigen`. Raumdaten werden nachgeführt.
  Geänderte Räume (`GM.geoKey`) zeigen einen Hinweis „Wände neu übernehmen“; Wände werden nie stillschweigend ersetzt.
- Geschosse übereinander (`GM.stapeln`, wie `floorAlign` der Bestandsaufnahme): gleiche Außenmaße (12 cm bzw. 1,5 %)
  werden mittig auf das EG gestellt, abweichende und „Lage frei“ bleiben wie gezeichnet. Der Export meldet das Ergebnis.
- Dach v1 (`GM.dach`): Sattel-, Pult- oder Flachdach über dem Außenumriss des obersten Geschosses als Rechteck,
  Kniestock, Überstände, Dachaufbau; „kalter Dachraum“ mit Giebel- und Kniestockwänden auf der obersten Geschossdecke.
  Einstellungen im Gebäudemodell (gespeichert im Modell), Neigung vorbelegt aus der Bestandsaufnahme. Ansicht „Haus“.
  Raumtool 3D (Test 25.11.2026): Satteldach als ein extrudierter Körper, Giebel/Kniestock als IfcBuildingElementProxy,
  Extrusion immer in +Z – getrennte Dachflächen, negative Extrusion und frei geformte IfcWall übernimmt es nur teilweise.
- Prüfdaten: Der Export legt `…_Gebaeudemodell.json` neben die IFC; `node tools/regen.js <json> <ifc>` baut sie nach.
- Raumzonen (IfcZone) nach Beheizung: „Unbeheizt“, „Beheizt 20 °C“ … Raumtool 3D übernimmt sie als Raum-Zone.
  Die Konditionierung (beheizt/unbeheizt) übernimmt Raumtool aus der IFC nicht (getestet: Zone, ObjectType,
  Pset_SpaceThermalRequirements); U-Werte setzt Chris in der Heizlast (H73), deshalb keine U-Werte im IFC.
- Decke als eine Platte (Wunsch 25.11.2026): je Geschoss genau eine Rohdecke über dem ganzen Grundriss. Haben alle Räume dieselbe Höhe
  (Raumhöhe aus der Bestandsaufnahme), ist das die lichte Höhe, die Rohdecke liegt direkt darauf: Rohdecke = Geschosshöhe − Fußboden −
  lichte Höhe − Abhängung (Formel wie Raumtool 3D und Bestandsaufnahme). Unterschiedliche Raumhöhen: Geschosswerte, Prüfung meldet es;
  Rohdecke unter 10 cm: Warnung. Unterkante der Platte = OKFF + lichte Höhe + Abhängung.
- Mehrere Außenumrisse (`GM.umrisse`): hängt ein Gebäudeteil nur an einer Ecke am Rest (Bad im Beispiel-EFH), bekommt es eigene
  Decke, Bodenplatte und eigenes Dachteil. Maße im Grundriss: Außenmaße oben/links, Länge der gewählten Wand außen (Taste M).
- Desktop first: Arbeit überwiegend am PC. Tastenkürzel V/W/O (Werkzeuge), 1/2/3 (Ansicht), F (ganzer Plan), Bild↑/↓ (Geschoss),
  S (Seitenleiste), Entf, Strg+Z/Y; Texte für Maus. Tablet bleibt nutzbar, wird aber nachrangig behandelt.
- Wand zeichnen am PC: nach dem ersten Klick Länge einfach tippen (Ziffern landen im Längenfeld), Enter = Mausrichtung,
  Pfeiltasten = Richtung; Rücktaste nimmt den letzten Punkt zurück, Enter/Esc beendet. Fangen in dieser Reihenfolge:
  Ecken und Anfangspunkt (Quadrat), Wandmitten (Dreieck), Fluchtlinien zu vorhandenen Ecken (gepunktete Linie),
  Wandachse (Kreuz; im 90°-Modus als Schnitt der Zeichenlinie mit der Achse), sonst 1-cm-Raster. Schräge Wände zeigen den Winkel.
- Nacharbeit in Raumtool (`GMIFC.nacharbeit`, `nacharbeitText`): Rohdecke je Geschoss, unbeheizte/abweichend temperierte Räume,
  Hinweis zur Raumtool-Konstruktionsdicke beim ausgebauten Dach, Dachfenster mit Maß, Unterkante und Dachfläche (Himmelsrichtung über
  `GM.dachFlaechenListe`, Stücke einer Ebene zusammengefasst), Warnungen der Prüfung. Im Register Datei sichtbar, beim Export als
  `<Projekt>_Raumtool_Nacharbeit.txt` neben die IFC gelegt. Dachfenster werden im Register Dach erfasst (2D gestrichelt, 3D blau).
- Oberfläche (25.11.2026): Planblatt über den ganzen Bildschirm, schwebende Leisten, Seitenleiste mit Registern; Deploy ins Artefakt
  immer als `gebaeudemodell.html` (index.html ist dort das Bestandsaufnahme-Tool).
- Eigene Testhäuser (`tools/testhaeuser.js`, Test `test/testhaeuser.test.js`, keine Kundendaten): A = KG/EG/ausgebautes DG mit
  Satteldach, B = Erker und 45°-Ecke mit Walmdach, C = Staffelgeschoss mit Pultdach. `node tools/testhaeuser.js <ordner>` schreibt IFC
  und Prüfdaten. Raumtool 3D (25.11.2026): alle drei 0 Fehler, Geschosse aufeinander, Volumen wie Modell (< 0,6 %).
  Erkenntnisse: schräge Ecken überlappen an den rechtwinkligen Wandenden (Raumtool unkritisch, Prüfung nur Info); Erker und schmale
  Vorbauten bekommen beim kalten Dach ein flaches Pultdach auf Deckenhöhe, beim ausgebauten Dach ein Schleppdach (Abseite);
  Geschossteile ohne Geschoss darüber (Staffel, Anbau) haben kein Dach aus dem Modell – Prüfung weist darauf hin.
- Dach v3 – L-, T-, U-Grundrisse (`teileModus: 'auto'`, Standard): `GM.dachTeile` zerlegt den Umriss in Rechtecke (Versätze < 50 cm
  gebündelt, Reste < 1,5 m Breite oder < 4 m² ohne eigenes Dach). Hauptteil = größtes Rechteck; Anbauten mit First senkrecht zur
  gemeinsamen Kante, inneres Ende so weit in den Nachbarn verlängert, bis der Giebel unter dessen Dach verschwindet. Sichtbare Flächen =
  oberste Fläche (konvexe Differenz), dadurch Kehlen. Schmale Streifen: Schleppdach an der Traufseite, Pultdach an der Giebelseite.
  Giebel und Kniestock nur außen. Bei mehreren Teilen kein Halbraum-Schnitt an Wänden; Kehlbalkenlage je Teil.
  Raumtool-Test 25.11.2026 (eigenes Testhaus L 12×8 + 5×5 m, ausgebaut): Walmdach Raum 1/2/3 = 93,67/95,02/43,26 m³ (Modell
  93,84/95,12/43,30), Satteldach 101,88/103,23/46,97 m³ (Modell 102,04/103,40/47,05), Kehlen korrekt, 0 Fehler.
- Dach v2: Walm- und Zeltdach (First immer längs, Überstand Traufe ringsum; Dachflächen als einzelne IfcSlab .ROOF. im IfcRoof
  HIP_ROOF/PAVILION_ROOF). Ausgebautes Dach („Dach sitzt auf dem obersten Geschoss“): Wände, Räume und Kehlbalkenlage des obersten
  Geschosses werden an der Dachunterseite abgeschnitten (IfcBooleanClippingResult .DIFFERENCE. mit IfcHalfSpaceSolid, Darstellung
  'Clipping'); `dachSchnitt: false` schaltet das ab. Dachunterseite = Minimum der Dachebenen (`GM.dachUnten`).
- Raumtool 3D, Test 25.11.2026 (Beispiel-EFH mit Walm-/Satteldach, kalt und ausgebaut):
  - Jede IfcSlab .ROOF. wird ein eigenes Raumtool-Dach; nur solche Dächer begrenzen die Raumvolumen. Das Satteldach geht deshalb
    als zwei Flächen raus (`dachPrisma: true` = alter Einzelkörper, begrenzt keine Räume).
  - Dachflächen-Profil muss eine einfache Schleife sein (Fehler bis 7a39aec: Punkte umsortiert → Fläche lag flach). Test prüft alle Profile.
  - Raumtool übernimmt Dachneigung, Traufe und First exakt. Die Plattendicke wird „Dicke der Eindeckung“, darunter legt Raumtool seine
    „Dicke der Konstruktion“ (Vorgabe 15 cm). Exportiert wird deshalb Gesamtdicke − 15 cm (`rtKonstruktion`), Pset 'Gebaeudemodell'
    nennt beide Werte. Damit rechnet Raumtool die Raumvolumen unter der Schräge wie das Gebäudemodell (Walmdach ausgebaut: Wohnen
    51,52/51,53 m³, Bad 7,47/7,44 m³, Flur 16,45/16,43 m³). Ohne Schräge identisch.
  - IfcBooleanClippingResult wird bei Wänden und Decken ignoriert: Wände kommen voll hoch an, Raumtool schneidet sie im Volumen selbst.
    Die Kehlbalkenlage wird deshalb als beschnittener Grundriss exportiert. Raumtool legt je Geschoss zusätzlich eine eigene
    Decke (25 cm) an; im ausgebauten Dach ragt sie in der 3D-Ansicht durchs Dach.
  - Prüfung meldet Fenster/Türen, die in die Dachschräge reichen (im Raumtool als Dachfenster anlegen).
  - Dachflächenfenster (`dach.fenster`: Fläche, Mitte, Unterkante, Breite, Höhe) gehen IFC-konform als IfcOpeningElement in der
    Dachplatte + IfcWindow raus. Raumtool 3D übernimmt sie nicht als Dachfenster („Fehlgeschlagen mit Ersatz“ → 3D-Objekt), auch
    nicht mit Platzierung relativ zur Dachplatte. Dachfenster und Gauben deshalb in Raumtool von Hand anlegen; kein Editor dafür.
- Prüfung im Gebäudemodell (`GMIFC.pruefen`): Wandüberschneidungen, Öffnungen über der Wand oder übereinander,
  Räume gegen die Bestandsaufnahme, Geschosse mit anderen Außenmaßen. Eintrag antippen wählt das Bauteil.
  Öffnungen werden beim Laden in den Wandkörper gerückt (`GMIFC.einruecken`). Zwei Finger zoomen (2D und 3D).
- Raumtrennung ohne Wand (offener Übergang) geht als 2-cm-Wand „Virtuelle Wand“ ins IFC: Raumtool 3D (K12) trennt
  Räume nur an Wänden, ignoriert `IfcVirtualElement` und Wände unter 2 cm (Test 25.11.2026). Kostet je Raum ~0,04 m².

- Bearbeiten am PC: Wand ziehen = parallel verschieben (Vorschau mit Maß; `edit.moveWall`, Öffnungen wandern mit), Feld
  „Parallel verschieben cm“, Achslänge änderbar (Wandende wandert). Rechtsklick-Menü: Wand hier/in der Mitte teilen
  (`edit.splitWall`), bis zur nächsten Wand verlängern (`edit.extendWall`), Öffnung hier einsetzen, Außen/Innen, Seite, löschen;
  am Knoten Wände zusammenführen (`edit.mergeNode`, nur fluchtend und gleich dick). Mehrfachauswahl: Umschalt/Strg + Klick,
  Umschalt + Ziehen (Rahmen: Wände ganz innen, Öffnungen mit Mitte innen), Strg + A; gemeinsam Dicke und Typ ändern, löschen
  (`edit.deleteMany`, verwaiste Hilfskanten fallen mit weg). Mittlere Maustaste verschiebt den Plan immer. Test: `test/bedienung_test.py`.

- Planunterlage (Datei-Tab): Bild oder PDF (erste Seite, pdf.js 3.11 von cdnjs, bis 5000 px) unter den Grundriss, je Projekt
  und Geschoss in IndexedDB `gm-unterlage` (nur dieses Gerät, nicht im Modell). Lage: Bildpixel (u,v) → (x + u·s, y + v·s) mm.
  „Maßstab setzen“: zwei Punkte + wirkliches Maß (erster Punkt bleibt fest); „Lage setzen“: Planpunkt → Zielpunkt (fängt an
  Wandecken); PDF: Planmaßstab 1:n (Vorgabe 1:100, 1 pt = 25,4/72 mm). Deckkraft, Taste U blendet aus; Raumflächen werden
  durchscheinend (`--roomfill`). Bild als `<img>` unter dem SVG (nicht im SVG, sonst kostet jedes Neuzeichnen MB). Test: `test/unterlage_test.py`.

- Pläne drucken (Datei-Tab): je Geschoss ein Blatt mit Raumnamen, Flächen, WE, Außenmaßen, Maßstabsleiste und Nordpfeil
  (`objekt.nord`); Maßstab automatisch 1:100 A4 → 1:100 A3 → 1:200 A4/A3 → 1:500, oder fest 1:50/100/200. `@media print` mit
  benannter Seite `a3`; im Druckdialog als PDF speichern. Test: `test/druck_test.py`.
- Grundriss übernehmen (Räume-Tab): Wände, Öffnungen (als `eigen`) und Raumnamen eines anderen Geschosses (Regelgeschoss); WE
  werden neu nummeriert, Rückgängig möglich. Test in `test/speicher_test.py`.

- Flächenliste je Raum (`GMIFC.flaechenListe/flaechenCSV`, beim Export `<Projekt>_Flaechen.csv`, Excel: `;`, Dezimalkomma, BOM):
  Fläche, lichte Höhe (Raumhöhe aus der Bestandsaufnahme, sonst Geschoss), Volumen = genaue Fläche × mittlere Höhe (unter dem
  Dach 100-mm-Raster bis Dachunterseite; trifft die Raumtool-Volumen der Testhäuser auf < 0,1 %), Außenwand netto und
  Fenster/Türen nach 8 Himmelsrichtungen (Innenmaße: Länge der Raumseite an einer Außenwand × lichte Höhe). Grundlage für die
  spätere eigene Heizlast und zum Gegenprüfen mit H73.
  Boden und Decke je Raum (seit 05.12.2026): Geschosse übereinander gestellt, Schnittflächen exakt (Dreiecke, Sutherland-Hodgman):
  über/unter beheizten und unbeheizten Räumen, über Wänden anteilig, außerhalb des Umrisses darunter Erdreich (Geschoss bis
  1 m über ±0) bzw. Außenluft, unterstes Geschoss Erdreich; oben: Satteldach u. a. „ab Decke“ → unbeheizter Dachraum, ausgebaut
  oder Flachdach → Außenluft, Teile ohne Geschoss darüber → Außenluft. „Boden/Decke grenzt an“ aus der Bestandsaufnahme geht vor
  (`modelDoc` übernimmt es je Raum). CSV-Spalten Boden an Erdreich / über unbeheizt / über Außenluft, Decke unter unbeheizt /
  an Außenluft/Dach; Kellerfenster an Erdreich zählen als Fenster der Richtung, Türen zu Nachbar/unbeheizt in eigener Spalte.
- Prüfung: zwei nicht verbundene Außenwände, die sich über Eck um höchstens 1,1 · t² überlappen (einspringende Ecke: beide Wände decken den Eckblock; oder Räume dichter als die Wanddicke),
  sind ein Hinweis statt einer Warnung (Beispielhaus 1978: Bad/Wohnen).

### Mehrfamilienhaus (bis 20 WE und mehr)

- Wohneinheiten: Raumfeld `we` („WE 03“). `GM.wohneinheiten(floors, anzahl)` erkennt sie: allgemeine Räume (unbeheizt, Treppenhaus,
  Keller, Technik …, `GM.istAllgemein`) gehören zu keiner Wohnung; sonst hängen Räume über Innentüren und Raumtrennungen ohne Wand
  zusammen, außerdem über leichte Trennwände bis 15 cm (Wohnungstrennwände sind dicker; so reicht es, wenn in der
  Bestandsaufnahme nicht jede Tür erfasst ist). Jede Wandkante grenzt an höchstens zwei Räume. Wohnungs- und Außentüren trennen. Nummern: Geschosse von unten, im
  Geschoss von links nach rechts. Bei 1 WE laut Bestandsaufnahme (`objekt.we`) alle Wohnräume in WE 01. Zuordnung im Raum von Hand
  änderbar („3“ wird „WE 03“), Räume-Tab: „Erkennen“, Tabelle nach WE sortiert, Grundriss je WE getönt.
- Öffnungstyp `wohnungstuer` (IfcDoor, nicht außen). IFC: je WE eine IfcZone (Beschreibung „Wohneinheit“) und Pset
  `Gebaeudemodell.Wohneinheit` am Raum. Prüfung: WE-Anzahl gegen `objekt.we`, Wohnräume ohne WE. Nacharbeit: Liste der WE mit Räumen.
- Leistung: abgeleitete Daten (Modell, Dach, Prüfung, Nacharbeit) werden je Revision (`st.rev`, steigt mit `st.dirty = true`)
  zwischengespeichert; Seitenleiste wird eine Aufgabe nach dem Zeichnen aufgebaut. Raumbeschriftung je nach Platz am Bildschirm.
  Prüfliste zeigt Warnungen und 12 Hinweise, Rest auf Klick.
- Speichern: ohne Raumkonturen; über 230 kB je Geschoss ein Dokument `modell/<Projekt>~<Geschoss>`, Hauptdokument verweist (`teil`).
- Bestandsaufnahme-Format: `tools/ba_mfh.js [bloecke] [og]` erzeugt ein MFH aus Räumen mit Innenmaßen (36,5/24/11,5 cm);
  Übernahme 20 WE ≈ 40–80 ms, ohne Warnungen, IFC ohne Überschneidungen. `perf_test.py BA_MFH20 | BA_MFH24_lang`.
- Tests: Testhaus D (20 WE, EG + 4 OG) und E (24 WE, 46 m, 3 Geschosse); `test/perf_test.py [Testhaus]` mit Budgets
  (Laden < 1,5 s, Neuzeichnen < 40 ms, Maus < 16 ms, Haus < 400 ms, IFC < 1,5 s), `test/speicher_test.py` (Aufteilen/Zusammensetzen).
  Gemessen 30.11.2026 (Chromium headless, Software-GL): Neuzeichnen 5–18 ms, Maus 5–7 ms, Haus 60–90 ms, IFC 60–80 ms (≈ 1 MB).
  Wohneinheiten erkennen wird seit 05.12. in der Seite gemessen (Bestätigen bis Anzeige): 20–100 ms; vorher mit den Umläufen des
  Testwerkzeugs 300–570 ms je nach Last, was knapp am Budget von 400 ms lag.

### Raumtool-Test 30.11.2026 (Raumtool 3D V13)

- Bogner (T14): 0 Fehler; EG/OG-Räume mit 2,59 m (aus den Raumhöhen abgeleitete lichte Höhe, eine Deckenplatte, Rohdecke 21 cm),
  KG 2,50 m. Volumen in „Flächen/Volumina“ = Flächenliste (z. B. Küche 24,36, Kind 1 36,46 m³; Wohnen 66,67 statt 66,75 m³).
- MFH 20 WE (T15/T17, 834 kB, 110 Räume): 0 Fehler, Import ≈ 30 s. Raumtool übernimmt je Raum nur **eine** IfcZone: mit
  Beheizt- und WE-Zone gewann „Beheizt“. Seit T17 liegen Räume mit Wohneinheit nur in ihrer WE-Zone, allgemeine Räume in
  Beheizt/Unbeheizt → in „Flächen/Volumina“ mit Ordnung „Raum-Zonen“ erscheinen WE 01 … WE 20 mit ihren Räumen.
- Flachdach (T16, Testhaus A): 0 Fehler, Dachplatte wird als Dach übernommen (vorher degeneriertes Profil).
- Geschossdialog nach dem Import: Niveau und Geschosshöhe aus der IFC, „Keine autom. Deckenplatten“ angehakt (die IFC-Decken
  liegen auf dem Layer Deckenplatten), Rohdecke aber 25 cm Vorgabe und lichte Höhe daraus (EG 255 statt 259 cm) → Nacharbeit nennt
  je Geschoss Rohdecke und lichte Höhe.
- Ablauf im Prüfung-Reiter: Bestandsaufnahme, Dach, Wohneinheiten (MFH), Prüfung, Export (Stand je Projekt in localStorage
  `gm.export.<id>` als Inhaltssignatur ohne Zeitstempel: „aktuell“ oder „seitdem geändert“), Raumtool-Import.

### Abgleich mit der Bestandsaufnahme

- Die Bestandsaufnahme ist führend für Name, Nutzung, Temperatur und Beheizung der Räume (`syncFromBA` bei jedem Laden); im
  Gebäudemodell sind diese Felder bei verknüpften Räumen gesperrt (vorher ließ sich umbenennen, beim nächsten Laden war es weg).
  Eigene Räume (ohne Bestandsaufnahme-Kennung) bleiben frei benennbar. Wände, Öffnungsänderungen und Wohneinheiten bleiben im Modell.
- Prüfung (Seite, `baAbgleich`): Räume, die in der Bestandsaufnahme erfasst sind, aber im Modell fehlen, und Geschosse mit
  geänderter Raumgeometrie (`geoAlt`). „Wände neu übernehmen“ erzeugt nur diese Geschosse neu. Test: `test/abgleich_test.py`.
- Abwärtskompatibilität: `fixtures/alt/beispiel_<stand>.json` sind gespeicherte Modelle früherer Stände (ab ade166f), erzeugt mit
  dem jeweiligen Kern; `test/kompat.test.js` lädt sie mit dem aktuellen Stand (eigene Wand bleibt, Dach bleibt, IFC läuft).

### Angrenzung der Außenwände (Dez. 2026)

- Wandsegmente der Bestandsaufnahme mit „Nachbargebäude / fremde Wohnung“ (`grenzt: 'nachbar'`) oder „unbeheizt“ ohne
  erfassten Nachbarraum wurden bis Dez. 2026 als 11,5-cm-Innenwand übernommen. Jetzt: Außenwand mit Außenwanddicke und
  `grenzt` (`erdreich`, `nachbar`, `unbeheizt`; Außenluft ohne Feld). Wand-Eigenschaften: Auswahl „Angrenzung“, im Grundriss
  schraffiert; `setWall` löscht die Angrenzung bei Innenwänden, `mergeNode` verbindet keine Wände verschiedener Angrenzung.
- IFC: `Pset_WallCommon.IsExternal` bleibt wahr, zusätzlich `Gebaeudemodell.Angrenzung` (Außenluft, Erdreich, Nachbargebäude,
  unbeheizter Bereich). Raumtool liest das nicht → Nacharbeit-Abschnitt „Angrenzung der Außenwände setzen“ je Geschoss mit Wandlänge.
- Flächenliste/CSV: Außenwand und Fenster nach Richtung nur für Außenluft; eigene Spalten „Wand an Erdreich / Nachbargebäude /
  unbeheizt m²“ (netto, ohne Öffnungen).
- Ältere gespeicherte Modelle: beim Laden wird die Angrenzung einmalig an Außenwänden nachgetragen, die in der frisch
  erzeugten Fassung angrenzen (`grenztNachtragen`, Geometrie bleibt; Marker `angrenzung: 1` je Geschoss). Ist eine solche Wand
  im Modell Innenwand, meldet die Prüfung sie („älterer Stand“). Bauerstraße: 3 Wände an unbeheizt nachgetragen.
- „Grundriss übernehmen“ (Regelgeschoss) nur noch auf leeren Geschossen.

### Explosionszeichnung (06.12.2026)

- 3D und Haus: Knopf „Explosion“ unten links (Taste E) zieht alle Bauteile auseinander, „Zusammensetzen“ stellt sie wieder genau
  an ihren Platz (Animation 0,75 s, bei reduzierter Bewegung sofort; Blick dabei etwas flacher, danach zurück).
- Jedes Bauteil hat einen Versatz (`draw3d` → `t.teile`, `exploSetzen(k)` schiebt um k · Versatz): Geschosse um 3,2 m gestaffelt,
  je Geschoss Bodenfläche, darüber die Wände (+0,6 m), darüber die Decke (+1,9 m); Außenwände 1,3 m nach außen (Seite ohne Raum),
  Innenwände leicht vom Geschossmittelpunkt weg, Fenster 0,8 m vor ihrer Wand, Wandstöße wandern mit ihren Wänden, Dach über die
  oberste Decke gehoben und je Dachfläche zur Seite aufgeklappt, Dachfenster heraus, Giebel nach außen.
- Neuaufbau (Änderung, Geschosswechsel) behält den Zustand. Test: `test/explosion_test.py [Testhaus]` (jedes Teil der Szene hat
  einen Versatz, Reihenfolge der Schichten, nach dem Zusammensetzen 0 mm Abweichung, Taste, schnelles Umschalten, 3D eines Geschosses).

### Ausgebautes Dach im IFC (06.12.2026)

- Mehrteiliges Dach (L-, T-, U-Grundriss mit Kehlen, „ab Boden“): Wände, Räume und Raumtrennungen werden in Zellen geteilt, in
  denen genau ein Dachteil die Unterseite bildet (`CLIPM`, Grenzen: Grundrisse der Teile und Schnittlinien von Ebenen
  verschiedener Teile, konvexe Profile ungeteilt); jede Zelle wird mit den Ebenen ihres Teils abgeschnitten. Alle Teilkörper sind
  `IfcBooleanClippingResult` (Regel WR24; eine Zelle ohne Schnitt bekommt einen wirkungslosen Schnitt 1 m über der Oberkante).
- Geschnitten wird nur mit Ebenen, die über dem Profil irgendwo die Unterseite bilden (`noetigeEbenen`): ein wirkungsloser dritter
  Schnitt ließ IfcOpenShell einen vorigen verlieren (Flur 9,6 % zu groß).
- Wände ganz im Dachaufbau (Traufe ohne Kniestock) fehlen in der IFC (`wandImDach`, Prüfung: Hinweis mit Anzahl); Räume ganz in der
  Dachschräge gehen ungekürzt hinaus (sonst Raum ohne Körper), die Prüfung warnt („keine Raumhöhe“, exakt statt 20-cm-Raster).
- Volumen in der Flächenliste exakt unter der Dachunterseite (`volumenUnterDach`, nur Bezug Boden); Öffnungen über der lichten
  Höhe werden im IFC auf die Wand gekürzt und gemeldet; 3D-Wände enden an der Unterseite des höchsten Dachteils.
- Test: `test/ifc_zufall_test.py [anzahl] [startwert]` (in `test:ifc` mit 24): Zufallsprojekte × alle Dachformen × Bezug ×
  Kniestock, mit IfcOpenShell: Schema, jeder Körper mit Ausdehnung, Raumvolumen = Flächenliste (≤ 1 %), keine Überlappung,
  Unterkante auf OKFF, Öffnungen in der Wand. Lauf 06.12.: 144 Häuser fehlerfrei (davor 6 mit Befund, alle behoben).

### Speichern und Laden (06.12.2026)

- Öffnungen aus der Bestandsaufnahme tragen `ba` (Lage und Maße dort). Beim Laden: dort unverändert → bleibt genau wie
  gespeichert; nur Maße/Art geändert → Mitte bleibt; dort verschoben oder neu → nach Lage zuordnen; findet sie keine Wand
  (im Editor verschobene Wand) → in ihrer gespeicherten Wand. Kennungen (Auswahl, IFC-GUID) und Reihenfolge bleiben; verteilt
  wird nur auf Wänden mit neu zugeordneten Öffnungen (gespeicherte Überlappungen meldet die Prüfung).
- Beim Bearbeiten bleibt eine Öffnung in ihrer Wand (auch gedreht, gekürzt, geteilt: `rebuild` kennt die Herkunft der Wände),
  sonst an der nächsten Wand bzw. an ihrer Lage in der Bestandsaufnahme. Fällt ihre Wand weg, wird sie als „weggefallen“
  ausgeblendet (kommt beim Laden nicht zurück; Prüfung: „mit der Wand weggefallen“). Gelöschte Öffnungen bleiben nach weiteren
  Wandänderungen ausgeblendet (vorher kamen sie beim nächsten Laden zurück).
- Raumdaten: Zuordnung zuerst über die Innenkontur, dann über die Achsfläche (vorher wechselte ein kleiner Raum mit Wand-Material
  außen bei jedem Speichern den Namen).
- Test: `test/speichern_fuzz.test.js [projekte] [startwert] [schritte]` (in `npm test` mit 120 × 15): Zufallsprojekte, zufällige
  Bearbeitungen und Raumdaten, speichern (kompakt, JSON) und laden → Wände, Öffnungen, Räume, Flächenliste und IFC gleich; zweites
  Speichern ändert nichts; geänderte Bestandsaufnahme (Raumname, Fenstermaß, gelöschtes Fenster, Geometrie) wird richtig
  übernommen bzw. gemeldet. Lauf 06.12.: 760 Projekte mit 12–30 Bearbeitungen fehlerfrei.

### Räume an Engstellen und Restflächen (06.12.2026)

- Schließen die Wände eine schmale Lücke der Achsfläche (z. B. Wandenden 14 cm auseinander), schnitt sich die Innenkontur selbst:
  IfcOpenShell las den Raum mit falschem Volumen (−44 %), Räume überlappten. Jetzt teilt `rooms()` die Kontur an den
  Schnittpunkten (`schleifen`): jedes Teil ist ein eigener Raum (`engstelle`), Wände werden dem nächstliegenden Teil zugeordnet,
  das verdrehte Zwischenstück fällt weg; Prüfung: „schmale Lücke … als getrennte Räume gerechnet“.
- Flächen, die die Wände ganz ausfüllen (schmaler Streifen oder kleines Dreieck zwischen dicken Wänden), sind kein Raum mehr
  (versetzte Kontur kippt oder liegt außerhalb der Achsfläche; vorher Phantomräume bis 4 m², die Nachbarräume überlappten).
- Prüfung: Doppelhaushälfte/Reihenhaus ohne Wand mit „Angrenzung: Nachbargebäude“ wird gemeldet (Bogner: Haustrennwand ist in der
  Bestandsaufnahme als Außenwand erfasst).
- Innenkontur: eine Kante, deren versetzte Strecke sich umdreht (fast parallele Nachbarwand mit anderer Dicke), fällt weg und die
  Nachbarn werden direkt geschnitten (vorher Spitze bis 1,8 m in den Nachbarraum).
- IFC, robuster gegen IfcOpenShell (vermutlich auch andere Boolesche Kerne): Profilpunkte mit ≤ 3 mm Abweichung von der Geraden
  werden begradigt (1 mm Knick auf 3 m: kein Schnitt, Volumen fünffach); Dachzellen ganz unter der Dachunterseite fallen weg (leerer
  Schnitt kam als ganzer Körper zurück); Zellen desselben Dachteils werden nur zu konvexen Teilkörpern vereint (nicht konvexe
  schnitt IfcOpenShell falsch); Bereiche ohne Dachteil darüber haben volle Höhe wie in der Flächenliste (Prüfung an Ecken und Mitte).
- Test: `test/ifc_zufall_test.py [anzahl] [startwert] [schritte]` mit Bearbeitungen (`tools/zufall_bearbeiten.js`, gemeinsam mit
  `speichern_fuzz`; in `test:ifc` mit 12 × 20). Lauf 06.12.: 150 Häuser × 25 Bearbeitungen → 13 Befunde, 150 × 40 → 4, nach den
  Korrekturen 600 bearbeitete Häuser (20–40 Bearbeitungen) und 144 unbearbeitete fehlerfrei; Speichern/Laden 700 weitere Projekte
  mit 20–35 Bearbeitungen (gefunden: Öffnungsbreite beim Laden 331,98 statt 332 mm).

### Bedienung (06.12.2026 abends)

- Ohne Projekt: Karte in der Mitte erklärt, woher Projekte kommen (Bestandsaufnahme, Auftrag nach Plänen), IFC und Ansichten
  sind gedimmt. Vorher leere Fläche.
- Speichern: automatisch ohne Meldung (Stand oben in der Kopfzeile); die Lademeldung bleibt stehen. „Jetzt speichern“ meldet kurz
  „Gespeichert, 19:50 Uhr.“ statt „Gespeichert unter modell/…“.
- Ohne Auswahl: Geschoss-Übersicht (Räume, Fläche, offene Punkte als Link zur Prüfung) und die Bedienung als kurze Liste mit Tasten;
  im Wand- und Öffnungswerkzeug deren Bedienung.
- Prüfung: gleichartige Hinweise als eine Zeile („3 Stellen: …“), aufklappbar; Ablauf-Schritte führen zum Reiter (Dach, Räume,
  Datei) bzw. starten den Export.
- Felder aus der Bestandsaufnahme (Raumname, Nutzung, Temperatur) sehen gesperrt aus; Dach-Auswahl mit kurzen Texten
  („Dachraum: kalt / ausgebaut“).
- Grenzen: Dachneigung ≤ 75°, Kniestock ≤ 3 m, Überstände ≤ 2 m, Dachaufbau ≤ 1 m, Wandlänge ≤ 200 m, Parallelverschiebung ≤ 50 m;
  zu große Werte werden begrenzt bzw. abgewiesen und gemeldet (vorher Kniestock 1 km, Wand 100 km möglich).
- Export: Ist weder der Übergabeordner noch der Download der Claude-App erreichbar, bietet der Browser die IFC direkt an.
- Tests: `test/ux_test.py` (Leer-Start, Speichermeldung, gesperrte Felder, Prüfungsgruppen, Ablauf, Dach-Texte passen) und
  `test/eingabe_test.py` (alle Eingabefelder mit Text, negativ, null, riesig, Komma/Punkt: kein NaN, Werte in Grenzen), beide in `test:ui`.

### Dach über den Wänden (06.12.2026 abends)

- In der Ansicht Haus stachen Außenwände als helle Streifen durch das Dach. Ursachen und Abhilfe:
  - Zeltdach über einem Rechteck: die Flächen der langen Seite sind flacher, die Dachhaut lag an der Wand bis 7 cm unter der
    Wandkrone → Traufe so hoch, dass auch die flacheren Flächen an der Außenwand die Traufhöhe erreichen.
  - Kleine Versprünge im Umriss (Aufmaß): die Dachteile lagen auf der Mitte der Versprünge, die Traufe bis 9 cm innerhalb der
    Außenwand → Koordinate, an der der Umriss am längsten verläuft (auch fast achsparallele Kanten).
  - Schräge Ecken: halb bedeckte Rasterzellen zählten nicht zum Haus, dort fehlte das Dach → ab 40 % Flächenanteil (jetzt 30 %).
- Test `test/dach_test.js` (in `npm test`): Beispielhaus ohne Befund, 400 Zufallsdächer höchstens 2 % mit Befund (vorher 353 von
  800; jetzt 6 von 400, Restfälle: schräge Ecke ohne eigenes Dachteil, Kleinstnische).

### Dachwände, Außenumriss, Ansicht (07.12.2026 abends)

- Dachwände (Giebel, Kniestock, Hochseite, Stufen) hatten ihre Dicke zum Schwerpunkt aller Dachwände hin – bei mehrteiligen Dächern
  lag der oft auf der falschen Seite (127 von 981 Wänden in Zufallshäusern): im IFC stand die Wand um ihre Dicke außerhalb des Hauses,
  in der Ansicht klaffte ein Spalt unter dem Dach. Jetzt trägt jede Dachwand ihre Innenrichtung (`innen`, in den Kern des Dachteils),
  Ansicht und IFC nehmen sie.
- Doppelte Dachwände: ein Dachteil mit zweitem Kern im Nachbarteil (Durchgang) erzeugte dieselbe Wand noch einmal oder einen Teil davon
  (145 überlappende Paare in 1 280 Dächern) – doppelte Wandfläche im IFC. Schon belegte Abschnitte einer Wandlinie werden übersprungen.
- Außenumriss (Deckenprofil im IFC, Dachgrundriss) schnitt sich bei 18 % der Zufallsgeschosse selbst: ein kurzes Wandstück mit anderem
  Versatz (z. B. 1 mm dünner Anschluss zwischen zwei um wenige cm versetzten Außenwänden) ergab eine Schleife. Es bleibt die größte
  Schleife im Umlaufsinn der Fläche.
- IFC, mehrteiliges Dach im Dachgeschoss: eine Raumzelle wurde mit mehreren Dachebenen nacheinander geschnitten; trafen sich drei
  Ebenen fast in einem Punkt auf einer Körperkante, verlor IfcOpenShell alle Schnitte (Raum 18 % zu groß, 2 von 240 Zufalls-IFC).
  Jetzt wird die Zelle an den Schnittlinien weiter geteilt, jeder Teilkörper hat genau einen Schnitt (Anzahl der Schnitte gleich).
- Prüfung: der Hinweis „Noch keine Wohneinheiten zugeordnet“ führt per Klick zum Reiter Räume (Knopf „Wohneinheiten erkennen“).
- Ansicht: Explosion mehrteiliger Dächer zieht jedes Dachteil vom Dachmittelpunkt weg (vorher kreuzten sich die aufgeklappten
  Flächen an Kehlen); Rand der Rohdecke ohne Flimmerstreifen auf der Außenwand.
- Tests: `dachform_test` prüft Innenrichtung und Überlappung der Dachwände, `ifc_umriss_test` die Dachwände im IFC gegen den Grundriss
  (IfcOpenShell), `fuzz` den Außenumriss nach jedem Schritt; `dach_test` misst neben Gratlinien und duldet keinen Befund mehr
  (vorher 2 %, alles Messpunkte genau auf einer 45°-Gratlinie).

### IFC-Zellen, Anbau im Dachgeschoss (07.12.2026 nachmittags)

- Große Zufallsläufe mit neuen Startwerten (500 Bestandsaufnahmen, 300 × 15 Bearbeitungen, 1 500 Fuzz-Schritte, 190 IFC mit bis zu
  40 Bearbeitungen) fanden zwei IFC-Fehler bei mehrteiligem Dach im Dachgeschoss:
  - Ein Teilstück eines Raums mit doppeltem Eckpunkt zerfiel beim Zerlegen in nichts und galt dadurch als „leer“ (über dem Dach)
    → Raum zu klein (1,0 statt 1,65 m³). Zerlegen entfernt doppelte Punkte, ohne Teile gilt das Stück selbst; die Leer-Prüfungen
    (auch „Wand ganz im Dach“) gelten nie für eine leere Liste.
  - Prüfpunkte an Zellecken wurden zur Zellmitte verschoben – bei flachen Winkeln blieb ein Punkt im 1-mm-Toleranzband der
    Nachbarzone und nahm deren höheres Dach → Raum ungeschnitten (17,5 statt 0,12 m³). Jetzt entlang der Winkelhalbierenden
    mindestens 2 mm von beiden Kanten.
- Schmaler Anbau im Dachgeschoss, an dem das Nachbardach nicht einmal 1 m über den Boden reicht (Traufe ohne Kniestock): flaches Dach
  in Geschosshöhe statt eines Dachs auf Fußbodenhöhe (Raum ohne Höhe).
- Stufen zwischen Dachteilen auch im Dachgeschoss mit Dachwänden geschlossen (vom unteren Dach bis unter das obere; Außenseiten
  trägt weiter der Grundriss); `dachform_test` prüft offene Stufen jetzt in beiden Dachräumen.
- Haus schräg im Plan gezeichnet (z. B. 30° gedreht): vorher Treppen aus Rasterzellen, mehrere Dachteile, Dach nicht parallel zu
  den Wänden. Jetzt wird das Dach in der Richtung gerechnet, in der die meisten Außenwände liegen (mind. die Hälfte des Umfangs),
  und zurückgedreht; Teile und Zonen im gedrehten System (`dreh`), Dachunterseite, IFC-Zellen und Zonenlinien drehen mit.
  `dachform_test` (jeder vierte Umriss gedreht) und `ifc_umriss_test` (jeder dritte) prüfen das mit.

### Dachfenster, Kehlbalkenlage, Schleppdach (07.12.2026)

- Dachflächenfenster: Unterkante bezog sich beim kalten Dachraum auf den Boden des obersten Geschosses (Fenster lag unter der
  Traufe) → Bezug ist der Boden des Dachraums. Ohne „Mitte“ sitzt das Fenster mittig im größten Bereich, in den es mit 10 cm Rand
  passt (auch neben anderen Fenstern derselben Fläche); Flächen ohne waagrechte Traufkante gehen über die Höhenlinie. Jedes Fenster
  meldet, ob es ganz auf seiner Fläche liegt: sonst Hinweis im Dach-Reiter und in der Prüfung, die IFC lässt es weg. Ebenso gemeldet:
  Fläche gibt es nicht mehr (Dach geändert), Fenster überschneiden sich, Fenster auf Flachdach. „Dachfenster hinzufügen“ wählt eine
  Fläche, auf die es passt (Süden zuerst, sonst die größte; nötigenfalls tiefere Unterkante). Eingaben begrenzt (Breite/Höhe
  30–300 cm, Unterkante bis 10 m, Mitte bis 100 m); Neuzeichnen beim Verlassen eines Felds ohne Skriptfehler.
- Kehlbalkenlage (oberste Decke im ausgebauten Dach) bei mehrteiligem Dach: vorher je Teilrechteck mit dessen Ebenen beschnitten –
  in Kehlen und unter Pultdächern fehlte die Decke (Umriss 3: 1,5 statt 14,6 m²). Jetzt je sichtbarem Dachstück, dann vereint.
- Schleppdach im Dachgeschoss nur, solange es an der Außenwand des Streifens noch 1 m über dem Boden liegt; sonst flacheres
  Pultdach (vorher lag das Dach eines 4 m tiefen Streifens unter dem Fußboden, Raumvolumen IFC ≠ Flächenliste).
- Giebel über einem niedrigeren Anbau ohne Spalt in einem Stück.
- Flächenliste (CSV) für Räume unter dem ausgebauten Dach: Außenwände nur bis unter das Dach (Kniestock, Giebeldreieck; vorher
  volle Raumhöhe, z. B. 14,5 statt 5,1 m²), „Decke an Außenluft/Dach“ = Grundrissfläche unter dem Dach, ebener Rest
  (Kehlbalkenlage) als „Decke unter unbeheizt“ (Spitzboden), neue Spalten „Dach geneigt N … NW“ mit der wahren Dachfläche nach
  Himmelsrichtung. Test in `testhaeuser.test.js` (alle Formen: Summen stimmen, Wände gekürzt).
- Nacharbeit-Liste: Dachfenster mit der eingestellten Unterkante (vorher immer 100 cm), Bezug (Rohfußboden Dachgeschoss bzw.
  Oberkante oberster Decke), Mitte ab Traufecke und Nummer wie im Dach-Reiter; nicht passende Fenster als solche markiert.
- Neu `test/ifc_umriss_test.py [anzahl] [startwert]` (in `npm run test:ifc` mit 16): Rasterumrisse als Dachgeschoss, alle Formen,
  Dachgeschoss und kalter Dachraum, IfcOpenShell: Schema, Körper, Raumvolumen = Flächenliste, Kehlbalkenlage = Fläche mit
  Dachunterseite über Geschosshöhe. Lauf: 400 IFC fehlerfrei. `dachform_test` prüft zusätzlich Dachfenster (zwei je Fläche).

### Mehrteilige Dächer ohne Überschneidung (06.12.2026 nachts)

- Auf den Bildern lagen Dachteile übereinander: Überstände ragten über das Nachbardach, ein Streifen (Pultdach) stand am Giebel des
  Nachbarn über dessen Dachkante (Hochkante waagrecht in Giebelmitte), Lücken über dem Haus, Splitter (51 Flächenstücke im
  Beispielhaus). Neu aufgebaut:
  - Jeder Dachteil hat Zonen: sein Rechteck (Kern), die Verlängerung eines Anbaus in den Nachbarn (bis sein Dach darunter
    verschwindet, sonst ganz hindurch mit Giebel am anderen Ende) und Überstände nur an Außenseiten. Sichtbar ist je Punkt der
    höchste Teil, dessen Zone ihn enthält (Hüllfläche, Kehlen und Grate entstehen von selbst).
  - Schmaler Streifen am Giebel des Nachbarn: eigener Giebel (liegt nie über dem Nachbardach); an Traufe oder Walm:
    Schleppdach (Dach im Dachgeschoss, auch über dessen Walm weiter) oder flaches Dach auf Traufhöhe (kalter Dachraum).
    Ragt ein Streifen seitlich über den Nachbarn, bleibt er flach.
  - Jede Zelle des Umrisses bekommt ein Dachteil (auch kleine Vorsprünge, bis 12 Teile; schräge Ecken ab 30 % Anteil).
  - Gleiche Ebenen werden zu einer Fläche vereint (Beispielhaus: 8 statt 51), Stacheln und Punkte auf einer Geraden entfallen,
    die Startecke ist gut bestimmt; IFC und Ansicht nehmen die Normale aus allen Punkten (Newell).
  - Wände im kalten Dachraum allgemein: an Außenseiten von der Decke bis unter das Dach (Giebel, Kniestock, Hochseite), an
    Grenzen zwischen Teilen, wo das Dach springt (Giebel über einem niedrigeren Anbau).
  - Ansicht: Flachdach vor der gleich hohen Deckenplatte (kein Flimmern). IFC: Wand ganz unter einem niedrigeren Dachteil gilt
    als ganz im Dach (Ecken auf Zonengrenzen gehören zur Zelle).
- Test `test/dachform_test.js [umrisse] [startwert]` (in `npm test` mit 100): zufällige rechtwinklige Umrisse aus Rasterzellen
  (`tools/umriss_zufall.js`: L, T, U, Z, Treppen, versetzte Anbauten, schmale Streifen) plus Zufallshäuser und Beispielhaus, alle
  Formen, Decke und Dachgeschoss: keine Doppellage, sichtbar immer die höchste Fläche, kein Haus ohne Dach, keine Lücke, kein
  Überstand über dem Haus, jede Stufe über der Dachdicke von einer Wand geschlossen, Flächen eben und einfach. Lauf 06.12.:
  800 Umrisse (8 560 Dächer) fehlerfrei; `test/dach_test.js` jetzt 1 von 400 (Punkt genau auf einer Gratlinie).

### Tests (Stand 05.12.2026)

- `npm test` (Node): Kern, IFC, Testhäuser, Randfälle (`test/randfaelle.test.js`: leer, Sonderzeichen, Mini-/Schrägräume,
  unvollständige Bestandsaufnahme, 144 Dachvarianten, Extremwerte, Angrenzung mit Nachtragen), Lint (`test/lint.test.js`:
  Zeilenkommentare, die Code verschlucken) und Fuzz (`test/fuzz.test.js [schritte] [startwert]`: zufällige
  Folgen aller `edit`-Operationen auf allen Testhäusern; Invarianten: gültiger Graph, Öffnungen im Wandkörper, ganzzahlige Breiten,
  Räume/Prüfung/Flächenliste/Dach/IFC ohne Ausnahme und ohne NaN, IFC mit web-ifc lesbar; `FUZZ_IFC_DIR` schreibt die IFC mit).
  Lauf 30.11.: Startwerte 1–60 mit 600–900 Schritten fehlerfrei.
- `npm run test:ui` (Playwright): Seite, lokal, Bedienung, Speichern, Planunterlage, Drucken, Ansichten (hell/dunkel,
  1440/1024/390 px, kein Überlauf), Leistung, Monkey (`test/monkey_test.py [aktionen] [startwert] [Beispiel|BA_MFH20|Zufall<n>]`, auch Explosion:
  zufällige Klicks, Tasten, Ziehen, Rechtsklick-Befehle, Felder und Knöpfe in allen Reitern; keine Seitenfehler, Modell gültig,
  Rückgängig bis zum Anfang ergibt das Ausgangsmodell; Rückgängig-Speicher 200 Schritte).
  Barrierefreiheit (`test/a11y_test.py [--dunkel]`, axe-core 4 in `/tmp/nm`: WCAG 2.1 A/AA, Stufen serious/critical, alle
  Reiter, Auswahl, 3D, Tastenhilfe, ohne Projekte; 05.12. gefunden: Kontrast Akzentgrün und Grauschrift → #077650 / #5f6b66).
  Firefox/WebKit: Browser hier nicht installierbar (Netz), geprüft wird Chromium (Claude-App, Edge, Chrome).
- `test/ba_fuzz.test.js [anzahl] [startwert] [rauschen] [--sammeln]` (in `npm test` mit 150 + 50): zufällige, plausible
  Projekte im Format der Bestandsaufnahme (`tools/ba_zufall.js`: Rechteckteilung mit 11,5/17,5/24 cm, L-förmiges Haus, Schrägecke,
  L-Räume mit Rücksprung, Doppelhaushälfte, Wohnung im MFH mit Nachbarwohnung/Treppenhaus, Keller an Erdreich, Fenster, Türen,
  Geschosse frei gelegt; mit Rauschen ±15 mm wie echtes Aufmaß). Prüft: jeder Raum genau einmal mit Name/Beheizung, Kontur
  ≤ 31 mm (Fangradius) neben den Innenmaßen, Fläche, Wanddicken, alle Öffnungen in der richtigen Wandart und im Wandkörper,
  Angrenzungen, Geschosse übereinander, Prüfung ohne Warnung, Flächenliste (Außenseiten, Richtungen, Boden/Decke), IFC lesbar.
  Lauf 05.12.: 3 800 Projekte (51 553 Räume, 117 144 Öffnungen) fehlerfrei, nachdem gefunden und behoben:
  Türen ohne Abstand landeten im längsten Nachbarabschnitt statt beim angegebenen Nachbarraum und fielen dort als „doppelt“ weg;
  L-Räume, deren Schwerpunkt außerhalb liegt, wurden keinem Raum der Bestandsaufnahme zugeordnet (Name, Temperatur fehlten;
  jetzt `GM.innen`: Punkt sicher im Raum, auch für Auswahl und Beschriftung); fast parallele Wandachsen mit verschiedener Dicke
  erzeugten eine Spitze aus der Raumkontur (jetzt abgeschrägt, Nadeln und Fahnen unter 6 mm entfernt); zwei Wandstücke auf
  derselben Achse überlappten bei knapp über 30 mm Versatz (Knoten genau auf der Achse teilt die Wand jetzt immer, sonst flossen
  zwei Räume zusammen); kurzer Rücksprung eines L-Raums an einem Wandende (≤ 0,5 m, ohne Gegenüber) wurde ein Wandstummel
  (jetzt Hilfskante); Fangen am nächstgelegenen statt am ersten Punkt.
- `test/ifc_inhalt_test.py` (in `test:ifc`): IFC-Inhalt mit IfcOpenShell gegen das Modell: Geschosse (Name, Höhe), Wände
  (IsExternal, Angrenzung, Schichtdicke, Geschoss), Fenster/Türen (Klasse, Maße, IsExternal, in ihrer Wand), Räume (Nutzung,
  Bezeichnung mit Temperatur, Solltemperatur, Wohneinheit, genau eine Zone, Geschoss) für 16 Häuser; erkennt absichtlich
  eingebaute Fehler (Gegenprobe 70 Abweichungen).
- `test/ba_tool_test.py /pfad/index.html`: Zusammenspiel mit dem echten Bestandsaufnahme-Tool (nicht im Repository, nur lokal):
  Projekte in `ba.v1`, das Tool zeigt sie unter „Module“ und läuft durch alle 7 Schritte ohne Fehler, das Gebäudemodell im selben
  Ordner liest sie, speichert `ba.v1.modell` und lässt `ba.v1` unverändert. Lauf 05.12. mit dem Stand vom 01.12. fehlerfrei.
- `test/ifc_schema_test.py`: IFC2x3-Schema und WHERE-Regeln mit IfcOpenShell 0.9 (`pip install ifcopenshell`) für 29 Varianten
  plus Geometrie (jeder Körper mit Ausdehnung). `tools/ifc_validieren.py datei.ifc …` für einzelne Dateien.
  `test/ifc_geometrie_test.py [eigene.json …]`: Raumvolumen aus der IFC-Geometrie gegen die Flächenliste (≤ 0,5 %), keine
  Überschneidungen von Räumen, Öffnungen im Wandkörper (Ausnahme: Fenster im Kniestock, die Prüfung warnt).
- Dabei gefunden und behoben: Zwischenspeicher lieferte für das Dach die Eingaben statt des Ergebnisses (Dach-Info, Dachfenster);
  Öffnungen konnten nach Ändern breiter als die Wand werden oder in die Nachbarwand ragen (jetzt nach jeder Änderung in den
  Wandkörper gerückt, Breiten ganzzahlig); Flachdach-Platte ohne Profilrichtung (degeneriert); Halbraum-Ebenen ohne
  Bezugsrichtung (IFC-Regel WR5); Räume ohne Stehhöhe unter einem Dach „ab Boden“ werden gemeldet.

## Betrieb

- **Lokal (Standard bei Chris):** `gebaeudemodell.html` liegt neben `index.html` des Bestandsaufnahme-Tools im Ordner
  `Desktop\Claude Cowork\Energieberatung\Tool Bestandsaufnahme\Bestandsaufnahme Energieberatung` und wird im Browser
  geöffnet. Die Seite liest die Projekte aus dem Browser-Speicher des Tools (`localStorage` `ba.v1`), speichert das Modell
  unter `ba.v1.modell` und schreibt die IFC in den Übergabeordner, den das Tool gewählt hat (IndexedDB `ba-fotos`, Schlüssel `scdir`).
- **Artefakt:** mit gemeinsamer Datenbank (`projekte`, eigenes `modell`).

## Veröffentlichen

`dist/gebaeudemodell.html` per `publish_files` (mode `patch`) in das Artefakt
„Bestandsaufnahme Energieberatung“ (slug `c6ab9e55-2971-4f07-9747-bd16fe857baa`) laden.
`index.html` des Artefakts nur gezielt ändern.
