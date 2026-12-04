"""Resolve Müller et al. (2019), anchor 0, on the same 5 Ma grid as G5."""
from pathlib import Path
import sys
import pygplates as pg
from PIL import Image, ImageDraw

source = Path(sys.argv[1])
out = Path(__file__).resolve().parents[2] / "public/data/g6921"
out.mkdir(exist_ok=True, parents=True)
rotation = pg.RotationModel(next(source.rglob("*CombinedRotations.rot")))
topology = pg.FeatureCollection(next(source.rglob("*DeformingNetworks.gpmlz")))
wrap = pg.DateLineWrapper()
w, h = 3072, 1536

def pixels(points):
    return [((p.get_longitude()+180)*w/360, (90-p.get_latitude())*h/180) for p in points]

for age in range(0, 251, 5):
    plates, sections = [], []
    pg.resolve_topologies(topology, rotation, plates, age, sections, anchor_plate_id=0,
                          resolve_topology_types=pg.ResolveTopologyType.boundary | pg.ResolveTopologyType.network)
    ids, lines, zones = [Image.new("L", (w,h)) for _ in range(3)]
    fill, edge, deform = map(ImageDraw.Draw, (ids, lines, zones))
    for plate in plates:
        network = isinstance(plate, pg.ResolvedTopologicalNetwork)
        pid = plate.get_feature().get_reconstruction_plate_id()
        for part in wrap.wrap(plate.get_resolved_boundary(), .30):
            ring = pixels(part.get_exterior_points())
            if len(ring) < 3:
                continue
            # IDs encode stable display colours only, not a modern plate classification.
            brush, value = (deform,255) if network else (fill,1+(pid*17)%19)
            brush.polygon(ring, fill=value)
            for i in range(part.get_number_of_interior_rings()):
                hole=pixels(part.get_interior_points(i))
                if len(hole)>2: brush.polygon(hole,fill=0)
    for section in sections:
        for seg in section.get_shared_sub_segments():
            for part in wrap.wrap(seg.get_resolved_geometry(), .30):
                path=pixels(part.get_points())
                if len(path)>1: edge.line(path,fill=255,width=3)
    Image.merge("RGB",(ids,lines,zones)).save(out/f"plates-{age}.webp",lossless=True,method=3)
    print(age,len(plates),len(sections),flush=True)
