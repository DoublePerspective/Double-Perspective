"""Supplement provincial NRN ranges with exact OSM address nodes, using the same Canada snapshot as the map.

No geocoding service or API key. Input: Geofabrik Canada PBF. Output: gzip TSV in the app's address schema.
Nodes only: building-way centroids are deliberately not presented as surveyed address points.
Licence: OpenStreetMap contributors, ODbL. Preserve attribution and the source snapshot in the manifest.
"""
import argparse
import gzip
import hashlib
import json
import re
import time
import unicodedata
from pathlib import Path
import osmium


def normalize(value):
    value = ''.join(c for c in unicodedata.normalize('NFD', value.lower()) if unicodedata.category(c) != 'Mn')
    return re.sub('[^a-z0-9]+', ' ', value).strip()


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('source', type=Path)
    parser.add_argument('output', type=Path)
    args = parser.parse_args()
    rows = set()
    started = time.monotonic()
    processor = osmium.FileProcessor(str(args.source)).with_filter(osmium.filter.EntityFilter(osmium.osm.NODE))
    processor.with_filter(osmium.filter.KeyFilter('addr:housenumber'))
    for node in processor:
        number = node.tags.get('addr:housenumber', '')
        street = node.tags.get('addr:street', '')
        if not re.fullmatch(r'[1-9]\d{0,5}', number) or not street or not node.location.valid():
            continue
        city = node.tags.get('addr:city', '')
        if any('\t' in x or '\n' in x for x in [street, city]):
            continue
        lat, lon = node.location.lat, node.location.lon
        point = f'{lat:.6f},{lon:.6f}'
        # Ninth field identifies a sourced point, as distinct from interpolated NRN address ranges.
        rows.add((normalize(street), street, city, number, number, '0', '0', point + ';' + point, 'point'))
        if len(rows) % 25000 == 0:
            print(f'{len(rows)} address points; {time.monotonic() - started:.0f}s', flush=True)
    if not rows:
        raise RuntimeError('No address points extracted; refuse to publish an empty index')
    args.output.parent.mkdir(parents=True, exist_ok=True)
    with gzip.open(args.output, 'wt', encoding='utf-8', compresslevel=9) as out:
        for row in sorted(rows):
            out.write('\t'.join(row) + '\n')
    manifest = {'source': args.source.name, 'snapshotFileModified': args.source.stat().st_mtime,
                'licence': 'ODbL 1.0', 'attribution': '© OpenStreetMap contributors', 'kind': 'address nodes',
                'count': len(rows), 'bytes': args.output.stat().st_size,
                'sha256': hashlib.sha256(args.output.read_bytes()).hexdigest()}
    args.output.with_suffix('.manifest.json').write_text(json.dumps(manifest, indent=2), encoding='utf-8')
    print(json.dumps(manifest), flush=True)


if __name__ == '__main__':
    main()
