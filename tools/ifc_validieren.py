"""IFC gegen das IFC2x3-Schema prüfen (IfcOpenShell-Validator: Attributtypen, Pflichtattribute, Aggregate, inverse Beziehungen).
   python3 tools/ifc_validieren.py datei.ifc …  → Anzahl Fehler je Datei, die ersten Meldungen."""
import sys, logging, ifcopenshell, ifcopenshell.validate
gesamt = 0
for p in sys.argv[1:]:
    f = ifcopenshell.open(p); log = ifcopenshell.validate.json_logger(); ifcopenshell.validate.validate(f, log, express_rules=True)
    st = log.statements; gesamt += len(st); print(p.split('/')[-1], len(st), 'Meldungen', f.schema, len(f.by_type('IfcProduct')), 'Produkte')
    seen = {}
    for s in st: k = (s.get('type'), str(s.get('attribute') or s.get('message'))[:90]); seen[k] = seen.get(k, 0) + 1
    for (t, m), n in list(seen.items())[:12]: print('   ', n, '×', t, m)
sys.exit(1 if gesamt else 0)
