"""Partition the generated national address TSV by first significant street-name prefix.
Each record is stored once. ZIP central directory provides on-device random access without a database server.
"""
import collections
import gzip
from pathlib import Path
import sys
import zipfile

STOP = set('rue chemin road street avenue boulevard route drive lane de du des d la le les of the ch chem rd av ave boul blvd rte dr'.split())
source, destination, scratch = map(Path, sys.argv[1:])
scratch.mkdir(parents=True, exist_ok=True)
handles = collections.OrderedDict()
counts = collections.Counter()
try:
    with gzip.open(source, 'rt', encoding='utf-8') as data:
        for line in data:
            words = line.split('\t', 1)[0].split()
            if not words:
                continue
            significant = next((word for word in words if word not in STOP), words[0])
            prefix = significant[:3]
            if prefix not in handles:
                if len(handles) >= 64:
                    handles.popitem(last=False)[1].close()
                handles[prefix] = (scratch / (prefix + '.tsv')).open('a' if prefix in counts else 'w', encoding='utf-8', newline='')
            handles.move_to_end(prefix)
            handles[prefix].write(line)
            counts[prefix] += 1
finally:
    for handle in handles.values(): handle.close()
destination.parent.mkdir(parents=True, exist_ok=True)
with zipfile.ZipFile(destination, 'w', compression=zipfile.ZIP_DEFLATED, compresslevel=9) as out:
    for prefix in sorted(counts):
        out.write(scratch / (prefix + '.tsv'), prefix + '.tsv')
print({'records': sum(counts.values()), 'sections': len(counts), 'bytes': destination.stat().st_size}, flush=True)
