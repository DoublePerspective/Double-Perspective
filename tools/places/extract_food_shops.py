#!/usr/bin/env python3
"""Restaurants, cafés, fast food, pubs and rider-useful shops from an OpenStreetMap extract, with opening hours,
for Gravel & Pavement Scout (© OpenStreetMap contributors, ODbL 1.0).

Output columns (tab separated): lat, lon (5 decimals), kind letter, name, opening_hours.
Kinds (letters match the app's place list; c, g, m, h and k are taken by places to sleep): r restaurant, e cafe,
f fast food, p pub/bar, s grocery (supermarket), v convenience store (dépanneur), b motorcycle shop or repair,
o any other named store or pharmacy. Unnamed places are left out: they can't be searched for or recognised on the road.
Places drawn as areas are reduced to the centre of their outline.
"""
import gzip
import sys

import osmium

AMENITY = {"restaurant": "r", "cafe": "e", "fast_food": "f", "pub": "p", "bar": "p"}
SHOP = {"supermarket": "s", "convenience": "v", "motorcycle": "b", "motorcycle_repair": "b"}


def clean(value):
    return " ".join((value or "").replace("\t", " ").split())  # no line break of any kind


class Places(osmium.SimpleHandler):
    def __init__(self):
        super().__init__()
        self.rows = {}

    def add(self, key, lat, lon, tags):
        if tags.get("disused") or tags.get("abandoned"):
            return
        kind = AMENITY.get(tags.get("amenity", "")) or SHOP.get(tags.get("shop", ""))
        if not kind and tags.get("shop") not in (None, "", "no", "vacant", "yes") or tags.get("amenity") == "pharmacy":
            kind = "o"  # any other named store: hardware (Rona, Home Hardware), pharmacy, outdoor, auto parts…
        if not kind and tags.get("craft") == "motorcycle_repair":
            kind = "b"
        if not kind:
            return
        name = clean(tags.get("name") or tags.get("brand"))
        if not name:
            return
        hours = clean(tags.get("opening_hours"))
        if hours == "unknown":
            hours = ""
        self.rows[key] = (round(lat, 5), round(lon, 5), kind, name, hours)

    def node(self, n):
        if n.location.valid():
            self.add(("n", n.id), n.location.lat, n.location.lon, dict(n.tags))

    def way(self, w):
        points = [(nd.lat, nd.lon) for nd in w.nodes if nd.location.valid()]
        if points:
            self.add(("w", w.id), sum(p[0] for p in points) / len(points), sum(p[1] for p in points) / len(points), dict(w.tags))


def main(source, target):
    handler = Places()
    handler.apply_file(source, locations=True)
    rows = sorted(handler.rows.values())
    with gzip.open(target, "wt", encoding="utf-8") as out:
        for row in rows:
            out.write("\t".join(str(v) for v in row) + "\n")
    by_kind = {}
    for r in rows:
        by_kind.setdefault(r[2], [0, 0])
        by_kind[r[2]][0] += 1
        by_kind[r[2]][1] += 1 if r[4] else 0
    print(f"{len(rows)} places → {target}")
    for k, (n, h) in sorted(by_kind.items()):
        print(f"  {k}: {n} places, {h} with hours ({100 * h // max(n, 1)}%)")


if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2])
