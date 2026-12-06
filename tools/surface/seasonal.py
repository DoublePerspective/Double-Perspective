#!/usr/bin/env python3
"""Seasonal roads for Gravel & Pavement Scout: highway ways tagged seasonal (not "no") or not maintained in winter
(winter_service=no, snowplowing=no, maintenance=no_winter), as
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
        t = w.tags
        season = t.get("seasonal")
        # Ice and winter roads only exist in winter: never riding roads, so leave them out.
        if season == "winter" or t.get("ice_road") == "yes" or t.get("winter_road") == "yes" or t.get("highway") == "winter_road":
            return
        if season in (None, "no"):
            # Also roads signed or tagged as not ploughed / not maintained in winter.
            if t.get("winter_service") == "no" or t.get("snowplowing") == "no" or t.get("maintenance") == "no_winter":
                season = "summer"  # open in riding season, just not ploughed
            else:
                season = None
        if "highway" not in t or season is None:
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
