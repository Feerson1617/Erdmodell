"""Bundle the visible product run and the comparison with the tested fallback."""
from pathlib import Path
import json
from zipfile import ZipFile, ZIP_DEFLATED

root=Path(__file__).resolve().parents[2]
evidence=root/"test-results/G6921/HTML"
log=json.loads((evidence/"Bedienprotokoll.json").read_text())
assert len(log["log"])==18 and not log["issues"]
with ZipFile(root/"artifacts/GeoRisiko-G6.9.2.1-Sichtpruefung.zip","w",ZIP_DEFLATED) as z:
    for item in log["log"]:
        z.write(evidence/item["file"],"Originalbilder/"+item["file"])
    for name in ("Bedienfilm.mp4","Bedienprotokoll.json","Bestandsvergleich.json"):
        z.write(evidence/name,name)
    for img in sorted(evidence.glob("*-Globus.png")):
        z.write(img,"Bildvergleich/"+img.name)
    z.write(root/"docs/g6921-erdplatten.md","Pruefprotokoll.md")
