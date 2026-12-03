"""Bundle the actual two product runs and the separately recorded outside-in review."""
import csv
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
    events = [json.loads(line) for line in (folder/"Bedienhandlungen.jsonl").read_text().splitlines() if line]
    starts = [event for event in events if "start" in event]
    after = {e["id"]:e["after"] for e in events if "after" in e}
    matrix = folder/"Funktionsverzeichnis.tsv"
    titles = {v["id"]: v for v in geo["views"]}
    with matrix.open("w") as stream:
        writer=csv.writer(stream,delimiter="\t")
        writer.writerow(["Kennung","Sichtbare Bezeichnung","Ausgangsansicht","Verfügbarkeit","Zweck / Erwartung","Tatsächliche Bedienung","Ziel / Beobachtung","Anschluss / Rückweg"])
        for subject in geo["terms"]:
            view=titles[subject["id"]]
            for i,control in enumerate(subject["tools"]):
                matches=[e for e in starts if e.get("control") and e["control"]==control["control"] and e["start"]["title"]==view["title"]]
                context="Werkzeuge · "+(control.get("group") or "geöffnet")+" · "+("aktiv" if control["enabled"] else "deaktiviert")
                output=after.get(matches[-1]["id"],{}) if matches else {}
                writer.writerow([f'{subject["id"]}/werkzeug/{i}',control["label"],view["title"],context,
                    "Angebotene Einstellung bzw. Auswahl bedienen: "+", ".join(control.get("options") or []),
                    f"{len(matches)} sichtbare Ereignisse" if matches else "nicht einzeln bedient",
                    output.get("dialog") or output.get("title") or "nicht geprüft", "Werkzeuge schließen"])
            for i,term in enumerate(subject["tested"]):
                writer.writerow([f'{subject["id"]}/begriff/{i}',term["title"],view["title"],"Fachbegriffe · sichtbarer Anker","Zugehörige Erklärung öffnen",
                    "Anker angeklickt, Überschrift und Erklärung gelesen",term["detail"],"Schließen führt zur Ansicht zurück"])
        for i,edge in enumerate(edges):
            writer.writerow([f"darstellung/{i}",edge["label"],edge["origin"],"Darstellungen","Beschriftetes fachliches Ziel öffnen",
                "Über sichtbare Auswahl bedient",edge["result"],"Vergleich bleibt geöffnet" if edge["value"].startswith("compare:") else "Zurück geprüft"])
    report.append(f"Das Funktionsverzeichnis für {label} ordnet die realen Bedienereignisse der jeweiligen Ansicht zu. Fachliche Interpretation und ausdrücklich offene Einträge stehen daneben.")
    report.extend([f"## {label}", "", f"{len(geo['views'])} aufgerufene Hilfen, {len(edges)} bediente Darstellungswechsel. Dauerlauf {soak['minutes']:.1f} Minuten. Sechs Fenstergrößen im Bestandslauf. Geräteumgebung {meta['platform']} / {meta['arch']}.", "",
                   "Nach Prozessneustart mit anschließendem fachlichem Bedienweg", ""])
    report.extend(f"- {entry['label']} → {entry['action']} → {entry['result']}" for entry in restart["geographicFavorites"])
    report.append("")
report.extend(["## Aussagegrenzen","","Quellcode- und Logikprüfungen, UI-Protokolle, visuelle Begutachtung und fachliche Bewertung werden getrennt geführt. Die unabhängigen Soll-Kriterien und Sichtbefunde stehen unter Audit/Fremdpruefung. Der Status einer unbewerteten Kombination bleibt offen. Der Lauf auf virtualisiertem Apple Silicon belegt keine physische M1- oder Smartboard-Abnahme. Die physische Geräteprüfung wurde auf Wunsch ausgelassen. Eine vollständige Unterrichtsfreigabe setzt die Klärung aller offenen blockierenden Kriterien voraus.",""])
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
