"""Bake trails: real route geometry (Overture/OSM), elevation (AWS terrain tiles), land cover + water (Overture).
Run from tools/: fetch_overture.py, then fetch_base.py x3 (see README), then bake.py [trail-id ...]"""
import sys, os, io, json, math, zlib, base64, urllib.request, numpy as np
from concurrent.futures import ThreadPoolExecutor, ProcessPoolExecutor
from PIL import Image, ImageDraw
import shapely, pyarrow.parquet as pq
from shapely import wkb
from shapely.geometry import LineString, box
from network import *
OUT='../public/data/'
# id, name, area, surface(width m), kind, name regex, mode, start hint (lon,lat), blurb
TR=[
('avenue-of-the-giants','Avenue of the Giants','Humboldt Redwoods State Park','road',6.5,'^Avenue of the Giants','line',(-123.774,40.183),'The old highway through the biggest trees on earth, and home of the marathon.'),
('newton-b-drury','Newton B. Drury Parkway','Prairie Creek Redwoods','road',6.5,'^Newton B','line',(-124.026,41.348),'Two-lane parkway rolling under old-growth redwoods, past elk meadows.'),
('scenic-drive','Scenic Drive','Trinidad','road',4.5,'^Scenic Drive','line',(-124.14,41.062),'Narrow bluff-top road above sea stacks and pocket beaches.'),
('hammond-trail','Hammond Trail','McKinleyville','paved',3,'^Hammond Trail','way',[(-124.1202,40.9344),(-124.1179,40.9563),(-124.1135,40.9925)],'Coastal path from the Mad River bridge north toward Clam Beach.'),
('humboldt-bay-trail','Humboldt Bay Trail','Arcata to Eureka','paved',3,'^Humboldt Bay Trail','line',(-124.0895,40.874),'Dead flat along the bay, with marsh on one side and tide on the other.'),
('eureka-waterfront','Eureka Waterfront Trail','Eureka','paved',3,'Waterfront Trail','line',(-124.147,40.802),'Harbor, marina and marsh along the edge of town.'),
('arcata-ridge','Arcata Ridge Trail','Arcata Community Forest','dirt',2,'^Arcata Ridge Trail','line',(-124.058,40.858),'Second-growth redwood singletrack above town.'),
('lady-bird-johnson','Lady Bird Johnson Grove','Redwood National Park','dirt',2,'^Lady Bird Grove Trail','loop',(-124.018,41.3035),'Gentle ridge-top loop through foggy old growth.'),
('trillium-falls','Trillium Falls','Redwood National Park','dirt',1.8,'^Trillium Falls','loop',(-124.045,41.3216),'A forest loop past a small waterfall near Elk Meadow.'),
('james-irvine','James Irvine Trail','Prairie Creek to Fern Canyon','dirt',1.6,'^James Irvine','line',(-124.0239,41.3654),'Old growth all the way down to Fern Canyon and the beach.'),
('prairie-creek','Karl Knapp (Prairie Creek) Trail','Prairie Creek Redwoods','dirt',1.8,'Karl Knapp','line',(-124.0234,41.3641),'Creekside path, mostly flat, under very tall trees.'),
('skunk-cabbage','Skunk Cabbage Coastal Trail','Redwood National Park','dirt',1.6,'Skunk Cabbage','line',(-124.057,41.3075),'Lush spruce forest that climbs, then drops to the ocean.'),
('elk-river','Elk River Trail','Headwaters Forest Reserve','dirt',2.4,'^Elk River Trail','line',(-124.1408,40.692),'Up the river past a vanished mill town to ancient forest.'),
('bull-creek','Bull Creek Flats Trail','Rockefeller Forest','dirt',1.6,'Bull Creek Trail North','line',(-123.9443,40.3398),'Through the largest remaining old-growth redwood forest.'),
('lost-coast','Lost Coast Trail','King Range, Mattole to Shelter Cove','beach',1.8,'^Lost Coast Trail','line',(-124.356,40.289),'Roadless black-sand coast under 4,000-foot mountains.'),
]
Z=13; tc={}
def tile(x,y):
    if (x,y) not in tc:
        f=f'cache/t_{Z}_{x}_{y}.png'
        if not os.path.exists(f):
            d=urllib.request.urlopen(f'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{Z}/{x}/{y}.png',timeout=30).read();open(f,'wb').write(d)
        a=np.asarray(Image.open(f).convert('RGB')).astype(float);tc[x,y]=a[...,0]*256+a[...,1]+a[...,2]/256-32768
    return tc[x,y]
def dem(lon,lat):
    n=256*2**Z;px=(lon+180)/360*n-.5;r=np.radians(lat);py=(1-np.log(np.tan(r)+1/np.cos(r))/math.pi)/2*n-.5
    x0=int(px.min())//256;x1=(int(px.max())+1)//256;y0=int(py.min())//256;y1=(int(py.max())+1)//256
    with ThreadPoolExecutor(12) as ex:list(ex.map(lambda t:tile(*t),[(x,y) for x in range(x0,x1+1) for y in range(y0,y1+1)]))
    M=np.block([[tile(x,y) for x in range(x0,x1+1)] for y in range(y0,y1+1)])
    px-=x0*256;py-=y0*256;ix=px.astype(int);iy=py.astype(int);u=px-ix;v=py-iy
    return (M[iy,ix]*(1-u)+M[iy,ix+1]*u)*(1-v)+(M[iy+1,ix]*(1-u)+M[iy+1,ix+1]*u)*v
def nn(u,rx,h):return near(h[0],h[1],rx)
def route(rx,mode,h):
    if mode=='way':
        o=[]
        for a,b in zip(h,h[1:]):
            s,t=nn(0,rx,a),nn(0,rx,b);D,p=dij(s,rx,t);assert t in D;o+=walk(p,s,t)
        return o
    b=named(rx);w=b[3]
    if mode=='loop':
        used={id(e) for e in w};keys={(frozenset((e[4][0],e[4][-1])),round(e[1])) for e in w}
        # return leg: avoid edges already used
        s,t=b[2],b[1];D={s:0};pv={};q=[(0,s)]
        while q:
            d,u=heapq.heappop(q)
            if d>D[u]:continue
            for e in G[u]:
                c=e[1]*(1 if re.search(rx,e[2]) else 3 if e[3] in FOOT else 8)*(12 if (frozenset((e[4][0],e[4][-1])),round(e[1])) in keys else 1)
                if d+c<D.get(e[0],1e18) and d+c<60000:D[e[0]]=d+c;pv[e[0]]=(u,e);heapq.heappush(q,(d+c,e[0]))
        w=w+walk(pv,s,t)
    return w
cache={}
def layer(f):
    if f not in cache:
        cache[f]=[(r,wkb.loads(r['geometry'])) for r in pq.read_table(f'cache/{f}.parquet').to_pylist()]
    return cache[f]
CL={'forest':1,'shrub':2,'grass':3,'crop':3,'wetland':4,'urban':5,'barren':6}
def bake(t):
    id,name,area,surf,width,rx,mode,hint,blurb=t
    w=route(rx,mode,hint);pts=[]
    for e in w:
        for p in e[4]:
            if not pts or hav(pts[-1],p)>.3:pts.append(p)
    if mode=='line' and hav(pts[0],hint)>hav(pts[-1],hint):pts.reverse()
    lon0=sum(p[0] for p in pts)/len(pts);lat0=sum(p[1] for p in pts)/len(pts)
    kx=111320*math.cos(math.radians(lat0));ky=110950
    xy=np.array([((p[0]-lon0)*kx,(p[1]-lat0)*ky) for p in pts])
    line=LineString(xy).simplify(.8);L=line.length;c=np.array(line.coords)
    step=10;n=int(L//step)+1;S=np.linspace(0,L,n+1);sp=np.array([line.interpolate(s).coords[0] for s in S])
    ele=dem(sp[:,0]/kx+lon0,sp[:,1]/ky+lat0)
    # Beaches under bluffs: the source bleeds cliff height onto the sand, so near the ocean take the lowest ground close by.
    sea=shapely.union_all([g.intersection(box(lon0-.4,lat0-.4,lon0+.4,lat0+.4)) for r,g in layer('water') if r['class']=='ocean'])
    near_sea=shapely.distance(sea,shapely.points(sp[:,0]/kx+lon0,sp[:,1]/ky+lat0))*kx<45
    if near_sea.any():
        ring=[dem((sp[:,0]+r0*math.cos(a))/kx+lon0,(sp[:,1]+r0*math.sin(a))/ky+lat0) for r0 in(12,25) for a in np.arange(8)*math.pi/4]
        ele=np.where(near_sea,np.maximum(np.minimum.reduce(ring+[ele]),2),ele)
    if surf=='beach':
        dsea=shapely.distance(sea,shapely.points(sp[:,0]/kx+lon0,sp[:,1]/ky+lat0))*kx
        ele=np.where(dsea<90,np.minimum(ele,2+dsea*.12),ele)
    # No trail here is steeper than ~30% for long: shave spikes the source leaves on cliff edges.
    for _ in range(2):
        for i in range(1,len(ele)):ele[i]=min(ele[i],ele[i-1]+3)
        for i in range(len(ele)-2,-1,-1):ele[i]=min(ele[i],ele[i+1]+3)
    k=np.exp(-.5*(np.arange(-12,13)/4.5)**2);k/=k.sum();ele=np.convolve(np.pad(ele,12,mode='edge'),k,'valid');ele=np.maximum(ele,1.2)
    gain=0;ref=ele[0];loss=0
    for e in ele:
        if e-ref>3:gain+=e-ref;ref=e
        elif ref-e>3:loss+=ref-e;ref=e
    m=1600;x0,y0=c.min(0)-m;x1,y1=c.max(0)+m
    cell=max(18,math.sqrt((x1-x0)*(y1-y0)/(700000 if surf=='beach' else 330000)));W=int((x1-x0)/cell)+1;H=int((y1-y0)/cell)+1
    gx=x0+np.arange(W)*cell;gy=y0+np.arange(H)*cell;X,Y=np.meshgrid(gx,gy)
    h=dem(X.ravel()/kx+lon0,Y.ravel()/ky+lat0).reshape(H,W)
    im=Image.new('L',(W,H),0);d=ImageDraw.Draw(im);bb=box(x0/kx+lon0,y0/ky+lat0,x1/kx+lon0,y1/ky+lat0)
    def draw(g,v):
        g=g.intersection(bb) if g.is_valid else g.buffer(0).intersection(bb)
        for q in getattr(g,'geoms',[g]):
            if q.geom_type!='Polygon' or q.is_empty:continue
            f=lambda r:[(((a[0]-lon0)*kx-x0)/cell,((a[1]-lat0)*ky-y0)/cell) for a in r.coords]
            tmp=Image.new('L',(W,H),0);dd=ImageDraw.Draw(tmp);dd.polygon(f(q.exterior),fill=1)
            for r in q.interiors:dd.polygon(f(r),fill=0)
            im.paste(v,(0,0),tmp.point(lambda z:z*255))
    for r,g in sorted(((r,g) for r,g in layer('lc') if r['cartography']['min_zoom']==8 and g.intersects(bb)),key=lambda q:q[0]['cartography']['sort_key']):draw(g,CL[r['subtype']])
    for r,g in layer('water'):
        if g.geom_type in('Polygon','MultiPolygon') and r['class'] not in('bay','cape','shoal','swimming_pool','sewage','wastewater') and g.intersects(bb):draw(g,7)
    cls=np.asarray(im).copy()
    # The source has phantom hills offshore where two surveys meet; the mapped coastline is right, so flatten the sea.
    im=Image.new('L',(W,H),0)
    for q in getattr(sea,'geoms',[sea]):
        if q.geom_type=='Polygon' and q.intersects(bb):draw(q,1)
    h=np.where(np.asarray(im)==1,np.clip(h,-20,-1.5),h)
    if surf=='beach': # the same phantom hills spill onto the sand: cap height close to the shoreline
        ocean=np.asarray(im)==1;close=ocean.copy()
        for _ in range(4):
            c2=close.copy();c2[1:]|=close[:-1];c2[:-1]|=close[1:];c2[:,1:]|=close[:,:-1];c2[:,:-1]|=close[:,1:];close=c2
        k0=close&~ocean;ds=shapely.distance(sea,shapely.points(X[k0]/kx+lon0,Y[k0]/ky+lat0))*kx
        h[k0]=np.where(ds<90,np.minimum(h[k0],2+ds*.25),h[k0]);cls[k0]=np.where((ds<45)&(cls[k0]!=7),6,cls[k0])
    e16=np.clip(np.round(h*10),-3000,32000).astype(np.int16);dl=np.diff(e16,axis=1,prepend=0).astype('<i2')
    b=dl.view(np.uint8).reshape(-1);raw=b[0::2].tobytes()+b[1::2].tobytes()+cls.tobytes()
    meta=dict(id=id,name=name,area=area,surface=surf,width=width,blurb=blurb,loop=mode=='loop',length=round(L),gain=round(gain),loss=round(loss),lo=round(float(ele.min())),hi=round(float(ele.max())))
    full=dict(meta,lon0=lon0,lat0=lat0,kx=kx,ky=ky,pts=[round(float(v),1) for v in c.ravel()],ele=[round(float(v),1) for v in ele],
      grid=dict(x0=round(float(x0),1),y0=round(float(y0),1),cell=cell,w=W,h=H,z=base64.b64encode(zlib.compress(raw,9)).decode()))
    json.dump(full,open(OUT+id+'.json','w'),separators=(',',':'))
    s=LineString([(p[0],p[1]) for p in pts]).simplify(.0006);meta['map']=[[round(a,4),round(b,4)] for a,b in s.coords]
    e=ele[np.linspace(0,len(ele)-1,48).astype(int)];meta['prof']=[round(float(v)) for v in e]
    cnt=np.bincount(cls.ravel(),minlength=8)
    print(id,round(L),'gain',round(gain),'ends',[round(v,4) for v in pts[0]],[round(v,4) for v in pts[-1]],'max gap',round(max(hav(a,b) for a,b in zip(pts,pts[1:]))),'offname',round(sum(e[1] for e in w if not re.search(rx,e[2]))),W,H,round(cell),cnt,os.path.getsize(OUT+id+'.json')//1024,'KB',flush=True)
    return meta
if __name__=='__main__':
    sel=sys.argv[1:]
    todo=[t for t in TR if not sel or t[0] in sel]
    with ProcessPoolExecutor(min(4,os.cpu_count())) as ex:ms=list(ex.map(bake,todo))
    if not sel:
        for r,g in layer('div'):
            if (r['names'] or {}).get('primary')=='Humboldt County' and r['class']=='land':
                ps=[p for p in getattr(g,'geoms',[g]) if p.area>.001];co=[[[round(a,4),round(b,4)] for a,b in p.simplify(.002).exterior.coords] for p in ps]
        json.dump(dict(county=co,trails=ms),open(OUT+'index.json','w'),separators=(',',':'));print('county',sum(map(len,co)))
