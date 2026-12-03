"""Bundle the actual two product runs and the separately recorded outside-in review."""
import hashlib
import json
import os
import shutil
from pathlib import Path
from zipfile import ZipFile, ZIP_DEFLATED

root = Path("test-results/Abnahme")
docs = root / "Audit"
shutil.copytree("docs/g691", docs, dirs_exist_ok=True)
report = ["# GeoRisiko G6.9.1 · Produktprüfung", "", "Geprüfter Commit " + os.environ["TEST_COMMIT"], ""]
for label, folder in [("Installierte ARM64-App", root/"Nativ/G65/App"), ("Offline-HTML",root/"HTML")]:
    def load(name):
        return json.loads((folder/name).read_text())
    meta, soak, restart = load("Produkt.json"), load("Dauerlauf.json"), load("Neustart.json")
    assert meta["commit"] == os.environ["TEST_COMMIT"] and not meta["network"]
    assert soak["minutes"] >= 45 and len(restart["geographicFavorites"]) == 4
    edges, geo = load("Navigationswege.json"), load("G69.json")
    actual_sizes = {(s["w"],s["h"]) for s in load("G682.json")["windows"]}
    assert len(actual_sizes) == 6 and len(edges)>100
    report.extend([f"## {label}", "", f"{len(geo['views'])} aufgerufene Hilfen, {len(edges)} bediente Darstellungswechsel. Dauerlauf {soak['minutes']:.1f} Minuten. Sechs Fenstergrößen im Bestandslauf. Geräteumgebung {meta['platform']} / {meta['arch']}.", "",
                   "Nach Prozessneustart mit anschließendem fachlichem Bedienweg", ""])
    report.extend(f"- {entry['label']} → {entry['action']} → {entry['result']}" for entry in restart["geographicFavorites"])
    report.append("")
report.extend(["## Aussagegrenzen","","Quellcode- und Logikprüfungen, UI-Protokolle, visuelle Begutachtung und fachliche Bewertung werden getrennt geführt. Die unabhängigen Soll-Kriterien und Sichtbefunde stehen unter Audit/Fremdpruefung. Der Status einer unbewerteten Kombination bleibt offen. Der Lauf auf virtualisiertem Apple Silicon belegt keine physische M1- oder Smartboard-Abnahme. Eine vollständige Unterrichtsfreigabe setzt die Klärung aller offenen blockierenden Kriterien voraus.",""])
(root/"Prüfbericht.md").write_text("\n".join(report))
files = [p for p in root.rglob("*") if p.is_file() and p.suffix.lower() in {".json",".jsonl",".tsv",".md",".txt",".log",".jpg",".png",".mp4",".webm"} and (p.suffix.lower() not in {".png",".jpg"} or docs in p.parents or p.name.startswith(("G69","G682-A","G682-D")))]
sha=root/"SHA256.txt"
sha.write_text("".join(f"{hashlib.sha256(p.read_bytes()).hexdigest()}  {p.relative_to(root)}\n" for p in sorted(files)))
out=Path("artifacts/GeoRisiko-G6.9.1-Sichtpruefung.zip")
out.parent.mkdir(exist_ok=True)
with ZipFile(out,"w",ZIP_DEFLATED,compresslevel=5) as z:
    for p in [*files,sha]:
        z.write(p,p.relative_to(root))
with ZipFile(out) as z:
    assert z.testzip() is None
