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
report = ["# GeoRisiko G6.9.2 · Produktprüfung", "", "Geprüfter Commit " + os.environ["TEST_COMMIT"], ""]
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
        for place in load("Ortsfunktionen.json"):
            writer.writerow(["ort/"+place["id"],place["label"],"Themenwahl · Orte","Ortsauswahl","Ort aufrufen und angeschlossene Umgebung lesen",
                "Über den sichtbaren Eintrag geöffnet",place["location"]+" · "+place["title"],place["help"]])
            for i,c in enumerate(place["tools"]):
                matches=[e for e in starts if c["control"] and e.get("control")==c["control"] and e["start"]["location"]==place["location"]]
                writer.writerow([f'ort/{place["id"]}/{i}',c["label"],place["location"],"Werkzeuge · "+(c.get("group") or "geöffnet"),
                    "Ortsbezogenes Werkzeug bedienen",f"{len(matches)} sichtbare Ereignisse" if matches else "nicht einzeln bedient",
                    after.get(matches[-1]["id"],{}).get("title","") if matches else "nicht geprüft","Werkzeuge schließen"])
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
samples=list((root/"Unterwerkzeuge").rglob("Werkzeuge.jsonl"))
assert len(samples)==12
extra=[json.loads(line) for path in samples for line in path.read_text().splitlines() if line.strip()]
attempts=[row for row in extra if row["status"]=="bedient"]
gaps=[row for row in extra if row["status"] in {"nicht abschließend geprüft","Einstieg offen"}]
assert attempts
with (root/"Zusätzliche-Werkzeugprüfung.tsv").open("w") as stream:
    writer=csv.writer(stream,delimiter="\t")
    writer.writerow(["Ausgangsansicht","Kennung","Vorausgesetzte Bedienfolge","Schaltfläche","Auswahl","Status","Sichtbares Ziel","Bildänderung","Offener Befund"])
    for row in extra:
        action=row.get("action",{})
        writer.writerow([row["label"],row["key"],json.dumps(row.get("via",[]),ensure_ascii=False),action.get("label",""),action.get("choice",""),row["status"],row.get("after",{}).get("title",""),row.get("visibleImageChanged",""),row.get("error","")])
report.extend(["## Zusätzliche Offline-Werkzeugprüfung","",f"{len(attempts)} Aktionen über die sichtbare Oberfläche bedient. {len(gaps)} technische oder funktionale Prüfwege offen. Die TSV-Datei dokumentiert jede Auswahl und die vorausgesetzten Schritte. Ein geändertes Bild allein belegt keine fachliche Richtigkeit.",""])
report.extend(["## Aussagegrenzen","","Quellcode- und Logikprüfungen, UI-Protokolle, visuelle Begutachtung und fachliche Bewertung werden getrennt geführt. Die unabhängigen Soll-Kriterien und Sichtbefunde stehen unter Audit/Fremdpruefung. Der Status einer unbewerteten Kombination bleibt offen. Der Lauf auf virtualisiertem Apple Silicon belegt keine physische M1- oder Smartboard-Abnahme. Die physische Geräteprüfung wurde auf Wunsch ausgelassen. Eine vollständige Unterrichtsfreigabe setzt die Klärung aller offenen blockierenden Kriterien voraus.",""])
(root/"Prüfbericht.md").write_text("\n".join(report))
files = [p for p in root.rglob("*") if p.is_file() and p.suffix.lower() in {".json",".jsonl",".tsv",".md",".txt",".log",".jpg",".png",".mp4",".webm",".sha256"} and (p.suffix.lower() not in {".png",".jpg"} or docs in p.parents or p.name.startswith(("G69","G682-A","G682-D")))]
sha=root/"SHA256.txt"
sha.write_text("".join(f"{hashlib.sha256(p.read_bytes()).hexdigest()}  {p.relative_to(root)}\n" for p in sorted(files)))
out=Path("artifacts/GeoRisiko-G6.9.2-Langzeitpruefung.zip")
out.parent.mkdir(exist_ok=True)
with ZipFile(out,"w",ZIP_DEFLATED,compresslevel=5) as z:
    for p in [*files,sha]:
        z.write(p,p.relative_to(root))
with ZipFile(out) as z:
    assert z.testzip() is None
