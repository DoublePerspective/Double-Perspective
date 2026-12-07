#!/usr/bin/env python3
"""Create compact PMTiles terrain variants without changing elevation/road data.

Copies existing encoded tiles verbatim. Light omits only the highest zoom;
regional packs retain full detail for a 4 degree cell plus shared low-zoom context.
Uses standard library only. Outputs new files; never modifies source archives.
"""
import argparse, concurrent.futures, gzip, hashlib, json, math, struct, urllib.request
from pathlib import Path


def varint(n):
    out=bytearray()
    while n>=128: out.append((n&127)|128); n>>=7
    out.append(n); return out


def decode(data):
    data=iter(gzip.decompress(data))
    def read():
        n=shift=0
        while True:
            b=next(data);n|=(b&127)<<shift
            if b<128:return n
            shift+=7
            if shift>63:raise ValueError('Invalid integer')
    count=read();assert count<=1000000
    ids=[];last=0
    for _ in range(count):last+=read();ids.append(last)
    runs=[read() for _ in ids];lengths=[read() for _ in ids];offsets=[]
    for i in range(count):
        value=read();offsets.append(offsets[-1]+lengths[i-1] if value==0 and i else value-1)
    return list(zip(ids,runs,lengths,offsets))


def encode(entries):
    raw=varint(len(entries));last=0
    for tile,run,length,offset in entries:raw+=varint(tile-last);last=tile
    for entry in entries:raw+=varint(entry[1])
    for entry in entries:raw+=varint(entry[2])
    for i,entry in enumerate(entries):raw+=varint(0 if i and entry[3]==entries[i-1][3]+entries[i-1][2] else entry[3]+1)
    return gzip.compress(raw,mtime=0)


def location(tile):
    z=0
    while tile >= (4**(z+1)-1)//3:z+=1
    d=tile-(4**z-1)//3;x=y=0;s=1
    while s<2**z:
        rx=(d//2)&1;ry=(d^rx)&1
        if ry==0:
            if rx==1:x=s-1-x;y=s-1-y
            x,y=y,x
        x+=s*rx;y+=s*ry;d//=4;s*=2
    lon=(x+.5)/2**z*360-180
    lat=math.degrees(math.atan(math.sinh(math.pi*(1-2*(y+.5)/2**z))))
    return z,x,y,lon,lat


class Archive:
    def __init__(self, source):
        self.source=source
        self.header=self.read(0,127)
        assert self.header[:8]==b'PMTiles\x03'
        assert self.header[97:100]==bytes([2,1,4]),'Expected gzip directories and WebP terrain'
        self.data_offset=struct.unpack_from('<Q',self.header,56)[0]
        self.leaf_offset=struct.unpack_from('<Q',self.header,40)[0]
        self.entries=[]
        def directory(offset,length,depth=0):
            assert depth<=4
            for tile,run,size,relative in decode(self.read(offset,length)):
                if not run:directory(self.leaf_offset+relative,size,depth+1)
                else:
                    assert run<=1000000
                    self.entries.extend((tile+i,size,relative) for i in range(run))
        directory(*struct.unpack_from('<QQ',self.header,8))
        self.entries.sort()
    def read(self,offset,length):
        if not self.source.startswith('https://'):
            with open(self.source,'rb') as f:f.seek(offset);data=f.read(length)
        else:
            request=urllib.request.Request(self.source,headers={'Range':f'bytes={offset}-{offset+length-1}','User-Agent':'GravelPavementScout-terrain-builder/1'})
            with urllib.request.urlopen(request,timeout=120) as response:
                assert response.status==206,'Server did not honor byte ranges'
                assert response.headers.get('Content-Range','').startswith(f'bytes {offset}-')
                data=response.read()
        assert len(data)==length
        return data
    def payloads(self,entries):
        spans=sorted(set((offset,size) for _,size,offset in entries))
        groups=[]
        for offset,size in spans:
            if groups and offset<=groups[-1][1]+65536 and offset+size-groups[-1][0]<=16*1024*1024:
                groups[-1][1]=max(groups[-1][1],offset+size)
            else:groups.append([offset,offset+size])
        out={}
        def fetch(span):
            a,b=span;return a,b,self.read(self.data_offset+a,b-a)
        with concurrent.futures.ThreadPoolExecutor(max_workers=6) as pool:
            chunks=list(pool.map(fetch,groups))
        for offset,size in spans:
            a,b,data=next(c for c in chunks if c[0]<=offset and offset+size<=c[1])
            out[(offset,size)]=data[offset-a:offset-a+size]
        return out


def write_pack(archive,entries,output,payloads,bounds=None):
    assert entries
    # Tile bytes are copied unchanged; retain a single copy for repeated content.
    encoded=[];seen={};payload=bytearray()
    for tile,size,offset in entries:
        key=(offset,size)
        if key not in seen:seen[key]=len(payload);payload+=payloads[key]
        encoded.append((tile,1,size,seen[key]))
    leaves=bytearray();root=encode(encoded)
    if len(root)>16257:
        roots=[]
        for begin in range(0,len(encoded),4096):
            part=encoded[begin:begin+4096];data=encode(part)
            roots.append((part[0][0],0,len(data),len(leaves)));leaves+=data
        root=encode(roots)
    assert len(root)<=16257
    metadata=gzip.compress(json.dumps({'name':output.stem,'attribution':'Elevation © Natural Resources Canada, OGL-Canada','description':'Source tiles copied unchanged; road data is separate'}).encode(),mtime=0)
    header=bytearray(archive.header)
    struct.pack_into('<QQQQQQQQQQQ',header,8,127,len(root),16384+len(payload),len(metadata),16384+len(payload)+len(metadata),len(leaves),16384,len(payload),len(entries),len(entries),len(seen))
    header[96]=0 # offsets may reference repeated tiles
    zooms=[location(t)[0] for t,_,_ in entries];header[100]=min(zooms);header[101]=max(zooms)
    if bounds:struct.pack_into('<iiii',header,102,*[round(n*1e7) for n in bounds])
    output.parent.mkdir(parents=True,exist_ok=True)
    with output.open('wb') as f:
        f.write(header);f.write(root);f.write(bytes(16384-f.tell()));f.write(payload);f.write(metadata);f.write(leaves)
    return {'file':output.name,'bytes':output.stat().st_size,'sha256':hashlib.sha256(output.read_bytes()).hexdigest(),'tiles':len(entries),'maxzoom':max(zooms)}


def main():
    parser=argparse.ArgumentParser();parser.add_argument('--source',required=True);parser.add_argument('--province',required=True);parser.add_argument('--output',type=Path,required=True);parser.add_argument('--regions',action='store_true');args=parser.parse_args()
    archive=Archive(args.source);maximum=archive.header[101];light=[e for e in archive.entries if location(e[0])[0]<maximum]
    needed=archive.entries if args.regions else light
    print(f'{args.province}: reading {len(needed)} source tiles',flush=True);data=archive.payloads(needed);results=[]
    info=write_pack(archive,light,args.output/f'terrain-{args.province}-light.pmtiles',data);info.update(id=f'{args.province}-light',variant='light',province=args.province.upper());results.append(info)
    if args.regions:
        groups={};context=[e for e in archive.entries if location(e[0])[0]<8]
        for entry in archive.entries:
            z,x,y,lon,lat=location(entry[0])
            if z<8:continue
            cell=(math.floor(lon/4)*4,math.floor(lat/4)*4);groups.setdefault(cell,[]).append(entry)
        for (west,south),entries in sorted(groups.items()):
            bounds=(west,south,west+4,south+4)
            # Include all intersecting tile footprints near the boundary, not only centers.
            region=[]
            for entry in archive.entries:
                z,x,y,lon,lat=location(entry[0])
                if z<8:continue
                tilewest=x/2**z*360-180;tileeast=(x+1)/2**z*360-180
                tilenorth=math.degrees(math.atan(math.sinh(math.pi*(1-2*y/2**z))))
                tilesouth=math.degrees(math.atan(math.sinh(math.pi*(1-2*(y+1)/2**z))))
                if tilewest<west+4 and tileeast>west and tilesouth<south+4 and tilenorth>south:region.append(entry)
            slug=f'{args.province}-w{abs(west)}-n{south}'
            info=write_pack(archive,sorted(context+region),args.output/f'terrain-{slug}.pmtiles',data,bounds);info.update(id=slug,variant='region',province=args.province.upper(),bounds=bounds);results.append(info)
    (args.output/f'{args.province}-build.json').write_text(json.dumps(results,indent=2)+'\n',encoding='utf-8')
    print(json.dumps(results),flush=True)
if __name__=='__main__':main()

