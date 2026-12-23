"""OS OpenMap Local (ESRI Shapefile, 100 km tile) -> outer building outlines inside the map, in game metres.
python tools/os-read.py SHAPE_DIR CACHE_DIR   (SHAPE_DIR holds SU_Building.shp/.shx and SU_ImportantBuilding.*)"""
import sys,os,json,struct,numpy as np
here=os.path.dirname(os.path.abspath(__file__));sys.path.insert(0,here)
from osgb import to_osgb
D,cache=sys.argv[1:3];w=json.load(open(os.path.join(here,'../data/world.json'),encoding='utf8'));b,o,m=w['bounds'],w['origin'],w['metersPerDeg']
gx,gz=[a.ravel() for a in np.meshgrid(np.linspace(b['x0']-50,b['x1']+50,40),np.linspace(b['z0']-50,b['z1']+50,40))]
E,N=to_osgb(o['lat']-gz/m['lat'],o['lon']+gx/m['lon']);e0,n0=E.mean(),N.mean()
B=lambda e,n:np.stack([np.ones_like(e),e/1e3,n/1e3,e*n/1e6,e*e/1e6,n*n/1e6],-1);A=B(E-e0,N-n0)
cx,cz=np.linalg.lstsq(A,gx,rcond=None)[0],np.linalg.lstsq(A,gz,rcond=None)[0];print('fit error m',np.abs(A@cx-gx).max(),np.abs(A@cz-gz).max())
def read(name):
 shp=open(f'{D}/{name}.shp','rb').read();ix=np.frombuffer(open(f'{D}/{name}.shx','rb').read()[100:],'>i4').reshape(-1,2);out=[]
 off=ix[:,0].astype(np.int64)*2+8;box=np.frombuffer(shp,np.uint8)[off[:,None]+np.arange(4,36)].copy().view('<f8')
 for i in np.nonzero((box[:,2]>E.min())&(box[:,0]<E.max())&(box[:,3]>N.min())&(box[:,1]<N.max()))[0]:
  p=int(off[i]);np_,nt=struct.unpack_from('<2i',shp,p+36);parts=[*struct.unpack_from(f'<{np_}i',shp,p+44),nt];P=np.frombuffer(shp,'<f8',nt*2,p+44+4*np_).reshape(-1,2)
  for a,c in zip(parts,parts[1:]):
   q=P[a:c];d=q-q[0];x,y=d.T
   if (x[:-1]*y[1:]-x[1:]*y[:-1]).sum()>=0:continue      # outer rings run clockwise; skip courtyards
   k=B(q[:,0]-e0,q[:,1]-n0);X,Z=k@cx,k@cz
   if (X>b['x0']+2).all() and (X<b['x1']-2).all() and (Z>b['z0']+2).all() and (Z<b['z1']-2).all():out.append((int(i),np.stack([X,Z],1).round(2).tolist()))
 return out
def names():
 d=open(f'{D}/SU_ImportantBuilding.dbf','rb').read();n,h,r=struct.unpack_from('<IHH',d,4);f=[];p=32;at=1
 while d[p]!=13:f.append((d[p:p+11].split(b'\0')[0].decode(),at,d[p+16]));at+=d[p+16];p+=32
 return [{k:d[h+i*r+a:h+i*r+a+l].decode('utf8','replace').strip() for k,a,l in f} for i in range(n)]
B_=[q for _,q in read('SU_Building')];nm=names();I=[{'poly':q,**nm[i]} for i,q in read('SU_ImportantBuilding')]
json.dump({'buildings':B_,'important':I},open(cache+'/os.json','w'));print(len(B_),'outlines',len(I),'important');print([{k:v for k,v in q.items() if k!='poly'} for q in I])
