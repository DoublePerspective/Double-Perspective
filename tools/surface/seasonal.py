#!/usr/bin/env python3
"""Seasonal roads for Gravel & Pavement Scout: highway ways tagged seasonal (not "no"), as
`season<TAB>Google encoded polyline` lines. Usage: seasonal.py in.osm.pbf out.tsv
OpenStreetMap data © OpenStreetMap contributors, ODbL 1.0."""
import sys
import osmium


def encode(points):
    out, last = [], (0, 0)
    for lat, lon in points:
        cur = (round(lat * 1e5), round(lon * 1e5))
        for d in (cur[0] - last[0], cur[1] - last[1]):
            v = ~(d << 1) if d < 0 else d << 1
            while v >= 0x20:
                out.append(chr((0x20 | (v & 0x1f)) + 63)); v >>= 5
            out.append(chr(v + 63))
        last = cur
    return "".join(out)


class Ways(osmium.SimpleHandler):
    def __init__(self, out):
        super().__init__()
        self.out, self.n = out, 0

    def way(self, w):
        season = w.tags.get("seasonal")
        if "highway" not in w.tags or season in (None, "no"):
            return
        try:
            pts = [(n.lat, n.lon) for n in w.nodes]
        except osmium.InvalidLocationError:
            return
        if len(pts) >= 2:
            self.out.write(season.replace("\t", " ")[:30] + "\t" + encode(pts) + "\n")
            self.n += 1


with open(sys.argv[2], "w") as out:
    h = Ways(out)
    h.apply_file(sys.argv[1], locations=True)
print(h.n, "seasonal ways")
