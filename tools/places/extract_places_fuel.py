#!/usr/bin/env python3
"""Places to sleep, eat and shop, and gas stations, from one OpenStreetMap extract (a U.S. state), for
Gravel & Pavement Scout (© OpenStreetMap contributors, ODbL 1.0).

places.tsv.gz columns: lat, lon (5 decimals), kind letter, name, opening_hours. Kind letters are the app's:
  sleep: c campground, m motel, h hotel, g guest house / B&B / hostel, k cabin or hut;
  food and shops: r restaurant, e cafe, f fast food, p pub/bar, s grocery, v convenience, b motorcycle shop,
  o any other named store or pharmacy.
fuel.tsv.gz columns: lat, lon, name (or brand), brand, opening_hours, flags (d = diesel, 24 = open 24/7).
Unnamed food and shops are left out (they can't be searched for); unnamed campgrounds are kept as "Campground".
Usage: extract_places_fuel.py source.osm.pbf places.tsv.gz fuel.tsv.gz
"""
import gzip
import sys

import osmium

AMENITY = {"restaurant": "r", "cafe": "e", "fast_food": "f", "pub": "p", "bar": "p"}
SHOP = {"supermarket": "s", "convenience": "v", "motorcycle": "b", "motorcycle_repair": "b"}
SLEEP = {"camp_site": "c", "caravan_site": "c", "motel": "m", "hotel": "h", "guest_house": "g", "hostel": "g",
         "chalet": "k", "alpine_hut": "k", "wilderness_hut": "k"}


def clean(value):
    # Any line break (\r, \u2028…) would split a row in the app's reader.
    return " ".join((value or "").replace("\t", " ").split())


class Handler(osmium.SimpleHandler):
    def __init__(self):
        super().__init__()
        self.places = {}
        self.fuel = {}

    def add(self, key, lat, lon, tags):
        if tags.get("disused") or tags.get("abandoned") or tags.get("disused:shop") and not tags.get("shop"):
            return
        lat, lon = round(lat, 5), round(lon, 5)
        hours = clean(tags.get("opening_hours"))
        if hours == "unknown":
            hours = ""
        if tags.get("amenity") == "fuel":
            name = clean(tags.get("name") or tags.get("brand") or tags.get("operator"))
            flags = []
            if tags.get("fuel:diesel") == "yes":
                flags.append("d")
            if hours == "24/7":
                flags.append("24")
            self.fuel[key] = (lat, lon, name, clean(tags.get("brand")), hours, ",".join(flags))
            return
        name = clean(tags.get("name") or tags.get("brand"))
        kind = SLEEP.get(tags.get("tourism", ""))
        if kind:
            if tags.get("access") in ("private", "no") or tags.get("backcountry") == "yes" and kind == "c" and not name:
                return
            if not name:
                if kind != "c":
                    return
                name = "Campground"
            self.places[key] = (lat, lon, kind, name, hours)
            return
        kind = AMENITY.get(tags.get("amenity", "")) or SHOP.get(tags.get("shop", ""))
        if not kind and tags.get("shop") not in (None, "", "no", "vacant", "yes") or tags.get("amenity") == "pharmacy":
            kind = kind or "o"
        if not kind and tags.get("craft") == "motorcycle_repair":
            kind = "b"
        if not kind or not name:
            return
        self.places[key] = (lat, lon, kind, name, hours)

    def node(self, n):
        if n.location.valid():
            self.add(("n", n.id), n.location.lat, n.location.lon, dict(n.tags))

    def way(self, w):
        points = [(nd.lat, nd.lon) for nd in w.nodes if nd.location.valid()]
        if points:
            self.add(("w", w.id), sum(p[0] for p in points) / len(points), sum(p[1] for p in points) / len(points), dict(w.tags))


def write(rows, target):
    with gzip.open(target, "wt", encoding="utf-8") as out:
        for row in sorted(rows):
            out.write("\t".join(str(v) for v in row) + "\n")


def main(source, places, fuel):
    h = Handler()
    h.apply_file(source, locations=True)
    write(h.places.values(), places)
    write(h.fuel.values(), fuel)
    kinds = {}
    for r in h.places.values():
        kinds[r[2]] = kinds.get(r[2], 0) + 1
    print(f"{len(h.places)} places {dict(sorted(kinds.items()))}, {len(h.fuel)} gas stations")


if __name__ == "__main__":
    main(*sys.argv[1:4])
