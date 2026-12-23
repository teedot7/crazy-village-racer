"""Downloads Environment Agency LIDAR Composite tiles (1 m, Open Government Licence v3) covering the map.
Usage: python tools/lidar-fetch.py CACHE_DIR"""
import sys,os,json,math,time,urllib.request,concurrent.futures as cf
import numpy as np
from PIL import Image
sys.path.insert(0,os.path.dirname(__file__))
from osgb import to_osgb
cache=sys.argv[1];os.makedirs(cache,exist_ok=True)
w=json.load(open(os.path.join(os.path.dirname(__file__),'../data/world.json'),encoding='utf8'))
b,o,m=w['bounds'],w['origin'],w['metersPerDeg']
xs=np.linspace(b['x0'],b['x1'],50);zs=np.linspace(b['z0'],b['z1'],50);X,Z=np.meshgrid(xs,zs)
E,N=to_osgb(o['lat']-Z/m['lat'],o['lon']+X/m['lon'])
e0,e1=int(E.min()//500*500)-0,int(E.max()//500*500)+500;n0,n1=int(N.min()//500*500),int(N.max()//500*500)+500
SETS={'dtm':('lidar-composite-digital-terrain-model-dtm-1m','13787b9a-26a4-4775-8523-806d13af58fc__Lidar_Composite_Elevation_DTM_1m'),
 'dsm':('lidar-composite-digital-surface-model-first-return-dsm-1m','df4e3ec3-315e-48aa-aaaf-b5ae74d7b2bb__Lidar_Composite_Elevation_FZ_DSM_1m')}
S=1000
def get(j):
 k,e,n=j;p=os.path.join(cache,f'{k}_{e}_{n}.tif')
 if not os.path.exists(p):
  u=f'https://environment.data.gov.uk/spatialdata/{SETS[k][0]}/wcs?service=WCS&version=2.0.1&request=GetCoverage&coverageId={SETS[k][1]}&format=image/tiff&subset=E({e},{e+S})&subset=N({n},{n+S})'
  for t in range(7):
   try:
    d=urllib.request.urlopen(u,timeout=120).read()
    if d[:2] not in(b'II',b'MM'):raise IOError(d[:300])
    
    with open(p+'.part','wb') as f:f.write(d)
    os.replace(p+'.part',p);time.sleep(2);break
   except Exception as x:
    err=x;ra=getattr(x,'headers',None) and x.headers.get('Retry-After');time.sleep(max(int(ra) if ra and ra.isdigit() else 0,min(120,8*2**t)))
  else:return j,'FAILED '+repr(err)[:300]
 a=np.array(Image.open(p));return j,(a.shape,str(a.dtype),float(np.nanmin(a)),float(np.nanmax(a)),os.path.getsize(p))
jobs=[(k,e,n) for k in SETS for e in range(e0,e1,S) for n in range(n0,n1,S)]
if '--test' in sys.argv:jobs=[('dtm',e0+2000,n0+1000),('dsm',e0+2000,n0+1000)]
print('range',e0,e1,n0,n1,'jobs',len(jobs))
with cf.ThreadPoolExecutor(1) as ex:
 bad=0
 for j,r in ex.map(get,jobs):
  if isinstance(r,str):bad+=1
  print(j,r,flush=True)
json.dump({'e0':e0,'n0':n0,'S':S,'e1':e1,'n1':n1},open(os.path.join(cache,'index.json'),'w'));print('failed',bad)
sys.exit(bad>0)
