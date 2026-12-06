#!/usr/bin/env python3
"""Marks National Road Network segments as paved where OpenStreetMap says the same road is paved.

The rule for Gravel & Pavement Scout: if any source says a road is paved, it is paved. NRN sometimes calls
town streets "Unpaved"; drawn as dirt they clutter the map and mislead riders.

Usage: osm_paved.py paved.osm.pbf surface.geojsons out.geojsons
A segment becomes paved when at least 60 % of its length lies within 15 m of OSM roads tagged with a
paved surface. OpenStreetMap data © OpenStreetMap contributors, ODbL 1.0.
"""
import json, math, sys
import osmium
from shapely.geometry import LineString, shape
from shapely.strtree import STRtree
import numpy as np
import shapely
from shapely.ops import unary_union

PAVED = {"paved", "asphalt", "concrete", "concrete:plates", "concrete:lanes", "paving_stones", "sett", "chipseal"}
BUFFER_M, SHARE = 15.0, 0.6


class Paved(osmium.SimpleHandler):
    def __init__(self):
        super().__init__()
        self.lines = []

    def way(self, w):
        if "highway" not in w.tags or w.tags.get("surface") not in PAVED:
            return
        try:
            pts = [(n.lon, n.lat) for n in w.nodes]
        except osmium.InvalidLocationError:
            return
        if len(pts) >= 2:
            self.lines.append(pts)


def main(pbf, src, dst):
    h = Paved()
    h.apply_file(pbf, locations=True)
    if not h.lines:
        print("no OSM paved roads; copying"); open(dst, "w").write(open(src).read()); return
    lat0 = sum(p[1] for l in h.lines[:2000] for p in l) / max(1, sum(len(l) for l in h.lines[:2000]))
    kx, ky = 111_320 * math.cos(math.radians(lat0)), 110_540
    scale = np.array([kx, ky])
    to_m = lambda geom: shapely.transform(geom, lambda xy: xy * scale)
    buffers = [to_m(LineString(l)).buffer(BUFFER_M, cap_style=2) for l in h.lines]
    tree = STRtree(buffers)
    print(len(buffers), "OSM paved ways")
    changed = total = 0
    with open(dst, "w") as out:
        for line in open(src):
            f = json.loads(line)
            if f["properties"].get("s") == "unpaved" and f.get("geometry"):
                total += 1
                g = to_m(shape(f["geometry"]))
                near = [buffers[i] for i in tree.query(g)]
                if near and g.length > 0 and g.intersection(unary_union(near)).length / g.length >= SHARE:
                    f["properties"]["s"] = "paved"
                    changed += 1
            out.write(json.dumps(f, separators=(",", ":")) + "\n")
    print(f"{changed} of {total} NRN unpaved segments are paved in OpenStreetMap")


if __name__ == "__main__":
    main(*sys.argv[1:4])
