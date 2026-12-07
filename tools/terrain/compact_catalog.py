#!/usr/bin/env python3
"""Build a checked download catalog from actual compact-pack manifests."""
import argparse,json
from pathlib import Path

def catalog(folder,sources,tag):
    names={p['id']:p for p in sources};packs=[]
    for file in sorted(folder.glob('*-build.json')):
        for info in json.loads(file.read_text(encoding='utf-8')):
            province=info['province'].lower();p=names[province]
            if info['variant']=='light':
                name=p['name']+' · Light';french=p['nameFr']+' · Allégé'
            else:
                west,south,east,north=info['bounds']
                area=f'{south}–{north}°N, {abs(west)}–{abs(east)}°W'
                name=p['name']+' · '+area;french=p['nameFr']+' · '+area
            packs.append({**info,'kind':'terrain','name':name,'nameFr':french,
                'provinces':[province], 'url':f'https://github.com/DoublePerspective/Double-Perspective/releases/download/{tag}/{info["file"]}'})
    assert len({p['file'] for p in packs})==len(packs)
    assert sum(p['variant']=='light' for p in packs)==13
    return {'schemaVersion':1,'kind':'terrain','release':tag,'source':'NRCan terrain; original tile bytes retained; Nunavut uses last available published source', 'packs':packs}

if __name__=='__main__':
    p=argparse.ArgumentParser();p.add_argument('--input',type=Path,required=True);p.add_argument('--sources',type=Path,required=True);p.add_argument('--output',type=Path,required=True);p.add_argument('--tag',required=True);a=p.parse_args()
    j=catalog(a.input,json.loads(a.sources.read_text(encoding='utf-8')),a.tag)
    a.output.write_text(json.dumps(j,indent=2,ensure_ascii=False)+'\n',encoding='utf-8');print(len(j['packs']),'packs')

