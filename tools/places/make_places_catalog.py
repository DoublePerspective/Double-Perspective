#!/usr/bin/env python3
"""gps/places.json: one places pack per U.S. state (sleep, food, shops) and the national U.S. gas-station file.
Apps that predate these packs never read this catalog. Usage: make_places_catalog.py tag dir out.json"""
import glob
import hashlib
import json
import os
import sys

NAMES = {"al": "Alabama", "ak": "Alaska", "az": "Arizona", "ar": "Arkansas", "ca": "California", "co": "Colorado",
         "ct": "Connecticut", "de": "Delaware", "dc": "District of Columbia", "fl": "Florida", "ga": "Georgia",
         "hi": "Hawaii", "id": "Idaho", "il": "Illinois", "in": "Indiana", "ia": "Iowa", "ks": "Kansas",
         "ky": "Kentucky", "la": "Louisiana", "me": "Maine", "md": "Maryland", "ma": "Massachusetts",
         "mi": "Michigan", "mn": "Minnesota", "ms": "Mississippi", "mo": "Missouri", "mt": "Montana",
         "ne": "Nebraska", "nv": "Nevada", "nh": "New Hampshire", "nj": "New Jersey", "nm": "New Mexico",
         "ny": "New York", "nc": "North Carolina", "nd": "North Dakota", "oh": "Ohio", "ok": "Oklahoma",
         "or": "Oregon", "pa": "Pennsylvania", "ri": "Rhode Island", "sc": "South Carolina", "sd": "South Dakota",
         "tn": "Tennessee", "tx": "Texas", "ut": "Utah", "vt": "Vermont", "va": "Virginia", "wa": "Washington",
         "wv": "West Virginia", "wi": "Wisconsin", "wy": "Wyoming"}
tag, folder, out = sys.argv[1:4]
base = f"https://github.com/DoublePerspective/Double-Perspective/releases/download/{tag}/"


def entry(path, **fields):
    data = open(path, "rb").read()
    name = os.path.basename(path)
    return dict(fields, file=name, bytes=len(data), sha256=hashlib.sha256(data).hexdigest(), url=base + name)


packs = []
for path in sorted(glob.glob(os.path.join(folder, "places-us-*.tsv.gz"))):
    code = os.path.basename(path)[len("places-us-"):-len(".tsv.gz")]
    state = NAMES.get(code, code.upper())
    packs.append(entry(path, id=f"us-{code}", kind="places", country="US", name=f"Places, {state}",
                       nameFr=f"Lieux, {state}", provinces=[f"us-{code}"]))
packs.append(entry(os.path.join(folder, "fuel-us.tsv.gz"), id="us", kind="fuel", country="US",
                   name="U.S. gas stations", nameFr="Stations-service des États-Unis",
                   provinces=[p["provinces"][0] for p in packs]))
json.dump({"schemaVersion": 1, "kind": "places", "release": tag,
           "source": "OpenStreetMap (© OpenStreetMap contributors, ODbL 1.0)", "packs": packs},
          open(out, "w"), indent=1, ensure_ascii=False)
print(len(packs), "packs in", out)
