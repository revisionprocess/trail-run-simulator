import pyarrow.parquet as pq, math, heapq, collections, re
from shapely import wkb
T=pq.read_table('cache/seg.parquet').to_pylist()
def hav(a,b):
    k=math.pi/180;dy=(b[1]-a[1])*k;dx=(b[0]-a[0])*k*math.cos((a[1]+b[1])/2*k);return 6371000*math.hypot(dx,dy)
G=collections.defaultdict(list);P={}
for r in T:
    if r['subtype']!='road': continue
    g=wkb.loads(r['geometry']);c=list(g.coords)
    cum=[0]
    for a,b in zip(c,c[1:]):cum.append(cum[-1]+hav(a,b))
    tot=cum[-1] or 1
    n=(r['names'] or {}).get('primary') or ''
    cs=sorted((x['at'],x['connector_id']) for x in (r['connectors'] or []))
    def at(f):
        d=f*tot
        for i in range(1,len(c)):
            if cum[i]>=d-1e-6:
                s=cum[i]-cum[i-1] or 1;u=max(0,min(1,(d-cum[i-1])/s));return (c[i-1][0]+u*(c[i][0]-c[i-1][0]),c[i-1][1]+u*(c[i][1]-c[i-1][1]))
        return c[-1]
    for (f0,a),(f1,b) in zip(cs,cs[1:]):
        if f1<=f0: continue
        pts=[at(f0)]+[c[i] for i in range(len(c)) if f0*tot+.01<cum[i]<f1*tot-.01]+[at(f1)]
        L=(f1-f0)*tot;P[a]=pts[0];P[b]=pts[-1]
        G[a].append((b,L,n,r['class'],pts));G[b].append((a,L,n,r['class'],pts[::-1]))
FOOT={'path','footway','cycleway','track','bridleway','pedestrian','steps'}
def dij(src,rx,dst=None,pen=5):
    D={src:0};prev={};q=[(0,src)]
    while q:
        d,u=heapq.heappop(q)
        if d>D[u]:continue
        if u==dst:break
        if d>90000:break
        for e in G[u]:
            v,L,n,cl,p=e
            w=L*(1 if rx and re.search(rx,n) else (pen if cl in FOOT else pen*2))
            if d+w<D.get(v,1e18):D[v]=d+w;prev[v]=(u,e);heapq.heappush(q,(d+w,v))
    return D,prev
def walk(prev,s,t):
    o=[]
    while t!=s:u,e=prev[t];o.append(e);t=u
    return o[::-1]
def near(lon,lat,rx=None):
    return min((k for k in P if abs(P[k][1]-lat)<.03 and abs(P[k][0]-lon)<.03 and (not rx or any(re.search(rx,e[2]) for e in G[k]))),key=lambda k:hav(P[k],(lon,lat)))
def named(rx):
    N=[k for k in G if any(re.search(rx,e[2]) for e in G[k])]
    best=(0,)
    cand=N if len(N)<60 else N[::max(1,len(N)//60)]
    s=cand[0]
    for s0 in cand:
        D,pv=dij(s0,rx)
        for k in N:
            if k in D and D[k]<1e17:
                w=walk(pv,s0,k);L=sum(e[1] for e in w);nl=sum(e[1] for e in w if re.search(rx,e[2]))
                sc=nl-2*(L-nl)
                if sc>best[0]:best=(sc,s0,k,w,L,nl)
    return best
