#!/usr/bin/env python3
"""Split places/fuel rows of a U.S. region into one file per state, using state outlines (us-states.geojson,
U.S. Census Bureau cartographic boundaries, public domain). Points just off the outline (piers, islands) go to the
state within 2 km. Only the region's own states are written (a region file can hold slivers of its neighbours).
Usage: split_states.py us-states.geojson places.tsv.gz fuel.tsv.gz out_dir al,ga,..."""
import gzip
import json
import os
import sys

from shapely import STRtree
from shapely.geometry import Point, shape
from shapely.prepared import prep

_UNUSED = {"alabama": "al", "alaska": "ak", "arizona": "az", "arkansas": "ar", "california": "ca", "colorado": "co",
         "connecticut": "ct", "delaware": "de", "district-of-columbia": "dc", "florida": "fl", "georgia": "ga",
         "hawaii": "hi", "idaho": "id", "illinois": "il", "indiana": "in", "iowa": "ia", "kansas": "ks",
         "kentucky": "ky", "louisiana": "la", "maine": "me", "maryland": "md", "massachusetts": "ma",
         "michigan": "mi", "minnesota": "mn", "mississippi": "ms", "missouri": "mo", "montana": "mt",
         "nebraska": "ne", "nevada": "nv", "new-hampshire": "nh", "new-jersey": "nj", "new-mexico": "nm",
         "new-york": "ny", "north-carolina": "nc", "north-dakota": "nd", "ohio": "oh", "oklahoma": "ok",
         "oregon": "or", "pennsylvania": "pa", "rhode-island": "ri", "south-carolina": "sc", "south-dakota": "sd",
         "tennessee": "tn", "texas": "tx", "utah": "ut", "vermont": "vt", "virginia": "va", "washington": "wa",
         "west-virginia": "wv", "wisconsin": "wi", "wyoming": "wy"}


def main(index, places, fuel, out, keep):
    keep = set(keep.split(","))
    feats = [f for f in json.load(open(index))["features"] if f.get("geometry")]
    geoms = [shape(f["geometry"]).buffer(0) for f in feats]
    codes = [f["properties"]["STUSAB"].lower() for f in feats]
    tree = STRtree(geoms)
    prepared = [prep(g) for g in geoms]
    near = [prep(g.buffer(0.02)) for g in geoms]

    def state_of(lat, lon):
        p = Point(lon, lat)
        hits = tree.query(p.buffer(0.02))
        for i in hits:
            if prepared[i].contains(p):
                return codes[i]
        for i in hits:
            if near[i].contains(p):
                return codes[i]
        return None

    os.makedirs(out, exist_ok=True)
    for src, prefix in ((places, "places-us-"), (fuel, "fuel-us-")):
        rows = {}
        for line in gzip.open(src, "rt", encoding="utf-8", newline="\n"):
            parts = line.split("\t", 2)
            try:
                code = state_of(float(parts[0]), float(parts[1]))
            except (ValueError, IndexError):
                continue
            if code in keep:
                rows.setdefault(code, []).append(line)
        for code, lines in rows.items():
            with gzip.open(os.path.join(out, f"{prefix}{code}.tsv.gz"), "wt", encoding="utf-8") as f:
                f.writelines(lines)
            print(prefix + code, len(lines))


if __name__ == "__main__":
    main(*sys.argv[1:6])
