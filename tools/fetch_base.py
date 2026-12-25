import pyarrow.fs as fs, pyarrow.dataset as ds, pyarrow.compute as pc, pyarrow.parquet as pq, sys, os
s3=fs.S3FileSystem(anonymous=True,region='us-west-2',proxy_options=os.environ.get('HTTPS_PROXY') or None)
W,S,E,N=-124.60,39.90,-123.40,41.60
typ,out=sys.argv[1:3]
d=ds.dataset('overturemaps-us-west-2/release/2026-12-16.0/'+typ,filesystem=s3,format='parquet')
f=(pc.field('bbox','xmin')<E)&(pc.field('bbox','xmax')>W)&(pc.field('bbox','ymin')<N)&(pc.field('bbox','ymax')>S)
if 'division' in typ: f=f&(pc.field('subtype')=='county')
print(typ,d.schema.names)
cols=[c for c in ['geometry','subtype','class','names','cartography','is_land','is_salt'] if c in d.schema.names]
t=d.to_table(filter=f,columns=cols);pq.write_table(t,out);print(typ,t.num_rows)
