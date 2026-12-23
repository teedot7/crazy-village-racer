"""Laser scans -> data/terrain.bin, data/canopy.bin and tree/roof heights in world.json.
Run after build-world.mjs and lidar-fetch.py, then run lidar-extras.py for missing houses and field hedges: python tools/lidar-build.py CACHE_DIR [OUT_DIR]"""
import sys,os,json,math
import numpy as np
from PIL import Image,ImageDraw
here=os.path.dirname(os.path.abspath(__file__));sys.path.insert(0,here)
from osgb import to_osgb
cache=sys.argv[1];data=os.path.join(here,'../data');out=([a for a in sys.argv[2:] if not a.startswith('--')]+[data])[0];os.makedirs(out,exist_ok=True)
w=json.load(open(os.path.join(data,'world.json'),encoding='utf8'));ix=json.load(open(os.path.join(cache,'index.json')))
b,o,m=w['bounds'],w['origin'],w['metersPerDeg'];e0,e1,n0,n1,S=[ix[k] for k in('e0','e1','n0','n1','S')]
def mosaic(k):
 A=np.full((math.ceil((n1-n0)/S)*S,math.ceil((e1-e0)/S)*S),np.nan,np.float32)
 for e in range(e0,e1,S):
  for n in range(n0,n1,S):
   t=np.array(Image.open(os.path.join(cache,f'{k}_{e}_{n}.tif')))[::-1];A[n-n0:n-n0+t.shape[0],e-e0:e-e0+t.shape[1]]=t
 A[(A<-50)|(A>1000)]=np.nan;return A   # row = metres north of n0
D,F=mosaic('dtm'),mosaic('dsm')
print('gaps: ground %.3f%%, surface %.3f%%'%(np.isnan(D).mean()*100,np.isnan(F).mean()*100))
# game metres -> grid metres is almost affine; fit it with quadratic terms
gx,gz=np.meshgrid(np.linspace(b['x0']-20,b['x1']+20,40),np.linspace(b['z0']-20,b['z1']+20,40))
B=lambda x,z:np.stack([np.ones_like(x),x/1e3,z/1e3,x*z/1e6,x*x/1e6,z*z/1e6],-1)
E,N=to_osgb(o['lat']-gz/m['lat'],o['lon']+gx/m['lon']);A=B(gx.ravel(),gz.ravel())
cE,cN=np.linalg.lstsq(A,E.ravel(),rcond=None)[0],np.linalg.lstsq(A,N.ravel(),rcond=None)[0]
print('fit error m',np.abs(A@cE-E.ravel()).max(),np.abs(A@cN-N.ravel()).max())
W,H=int(b['x1']-b['x0'])+1,int(b['z1']-b['z0'])+1
X,Z=np.meshgrid(b['x0']+np.arange(W),b['z0']+np.arange(H));GE,GN=B(X,Z)@cE-e0-.5,B(X,Z)@cN-n0-.5
def sample(A,dx=0,dz=0,at=...):
 u,v=np.clip(GE[at]+dx,0,A.shape[1]-1.01),np.clip(GN[at]-dz,0,A.shape[0]-1.01);i,j=u.astype(int),v.astype(int);f,g=u-i,v-j
 return((A[j,i]*(1-f)+A[j,i+1]*f)*(1-g)+(A[j+1,i]*(1-f)+A[j+1,i+1]*f)*g).astype(np.float32)
def fill(A):
 for _ in range(400):
  k=np.isnan(A)
  if not k.any():break
  P=np.pad(A,1,mode='edge');n=np.stack([P[:-2,1:-1],P[2:,1:-1],P[1:-1,:-2],P[1:-1,2:]]);c=(~np.isnan(n)).sum(0)
  A=np.where(k&(c>0),np.nansum(n,0)/np.maximum(c,1),A)
 return A
D=fill(D);F=np.where(np.isnan(F),D,F)
def poly(ps,grow=0):
 im=Image.new('L',(W,H));d=ImageDraw.Draw(im)
 for p in ps:
  q=[(x-b['x0'],z-b['z0']) for x,z in p];d.polygon(q,fill=1)
  if grow:d.line(q+[q[0]],fill=1,width=2*grow+1)
 return np.array(im,bool)
ps=[c['poly'] for c in w['buildings']];hit=poly(ps);ring=poly(ps,5)&~poly(ps,1)
nd=np.clip(F-D,0,4);con=lambda dx,dz:float(sample(nd,dx,dz,hit).mean()-sample(nd,dx,dz,ring).mean())   # only the points at buildings
best=max((con(dx,dz),dx,dz) for dx in range(-6,7,2) for dz in range(-6,7,2))
best=max((con(best[1]+a,best[2]+c),best[1]+a,best[2]+c) for a in(-1.5,-1,-.5,0,.5,1,1.5) for c in(-1.5,-1,-.5,0,.5,1,1.5))
print('roof contrast %.2f m at shift east %.1f south %.1f (unshifted %.2f)'%(*best,con(0,0)))
G,V=sample(D,*best[1:]),sample(F,*best[1:])-sample(D,*best[1:])
np.savez(os.path.join(cache,'grid.npz'),G=G,V=V,F=sample(F,*best[1:]),osm=hit)   # for lidar-extras.py
def blur(A,r):
 k=np.exp(-np.arange(-2*r,2*r+1)**2/(2*r*r));k/=k.sum();P=np.pad(A,2*r,mode='edge')
 P=sum(c*P[i:i+A.shape[0]] for i,c in enumerate(k));return sum(c*P[:,i:i+A.shape[1]] for i,c in enumerate(k)).astype(np.float32)
# ---- ground: 6 m grid, lanes levelled across from their own scanned centre height
nx,nz=round((b['x1']-b['x0'])/6)+1,round((b['z1']-b['z0'])/6)+1;sx,sz=(b['x1']-b['x0'])/(nx-1),(b['z1']-b['z0'])/(nz-1)
at=lambda A,x,z:A[np.clip(np.round(z-b['z0']).astype(int),0,H-1),np.clip(np.round(x-b['x0']).astype(int),0,W-1)]
TX,TZ=np.meshgrid(b['x0']+np.arange(nx)*sx,b['z0']+np.arange(nz)*sz);T=at(blur(G,2),TX,TZ).astype(np.float64);raw=T.copy()
num,den,near=np.zeros_like(T),np.zeros_like(T),np.full_like(T,1e9)
def stations(pts,st=2.):
 p=np.array(pts,float);l=np.hypot(*np.diff(p,axis=0).T);s=np.concatenate([[0],np.cumsum(l)]);q=np.linspace(0,s[-1],max(2,int(s[-1]/st)+1))
 x,z=np.interp(q,s,p[:,0]),np.interp(q,s,p[:,1]);dx,dz=np.gradient(x),np.gradient(z);n=np.hypot(dx,dz)+1e-9;return x,z,dx/n,dz/n
roads=[r for r in w['roads'] if r['kind'] not in('footway','path','steps','cycleway')]
for pts,width in [(r['pts'],r['width']) for r in roads]+[(c['pts']+c['pts'][:1],7) for c in w['circuits']]:
 x,z,ux,uz=stations(pts);h=np.median([at(G,x-uz*k,z+ux*k) for k in(-1.5,-.75,0,.75,1.5)],0)
 k=np.exp(-np.arange(-10,11)**2/(2*3.5**2));k/=k.sum();h=np.convolve(np.pad(h,10,mode='edge'),k,'valid')
 for X0,Z0,h0 in zip(x,z,h):
  i,j=int((X0-b['x0'])/sx),int((Z0-b['z0'])/sz);s=np.s_[max(0,j-3):j+5,max(0,i-3):i+5];d=np.hypot(TX[s]-X0,TZ[s]-Z0)
  if d.size==0:continue
  c=np.exp(-d*d/18);num[s]+=c*h0;den[s]+=c;near[s]=np.minimum(near[s],np.maximum(0,d-width/2))
t=np.clip((near-4)/6,0,1);t=t*t*(3-2*t);T=np.where(den>1e-9,T*t+num/np.maximum(den,1e-9)*(1-t),T)
print('ground %.1f..%.1f m, lanes moved it by %.2f m on average, %.2f at most'%(T.min(),T.max(),np.abs(T-raw)[near<4].mean(),np.abs(T-raw).max()))
base=math.floor(T.min());np.round((T-base)*100).astype('<u2').tofile(os.path.join(out,'terrain.bin'))
w['terrain']={**{k:b[k] for k in('x0','z0','x1','z1')},'nx':nx,'nz':nz,'file':'terrain.bin','base':base,'scale':.01}
# ---- roofs
got=0
for c in w['buildings']:
 c.pop('eaves',None);c.pop('ridge',None);p=np.array(c['poly']);x0,z0=p.min(0)-1;x1,z1=p.max(0)+1
 i0,j0,i1,j1=[int(max(0,q)) for q in(x0-b['x0'],z0-b['z0'],x1-b['x0'],z1-b['z0'])]
 im=Image.new('L',(max(1,i1-i0+1),max(1,j1-j0+1)));ImageDraw.Draw(im).polygon([(x-b['x0']-i0,z-b['z0']-j0) for x,z in c['poly']],fill=1)
 v=V[j0:j1+1,i0:i1+1];k=np.array(im,bool)[:v.shape[0],:v.shape[1]];v=v[k]
 if v.size<12:continue
 md,hi=np.median(v),np.percentile(v,94)
 if md<1.6 or hi>(30 if c['kind'] in('church','chimney') else 15):continue
 c['eaves']=round(float(np.clip(2*md-hi,.45*hi,hi)),1);c['ridge']=round(float(hi),1);got+=1
print('roofs measured',got,'of',len(w['buildings']))
# ---- vegetation
V=np.where(poly(ps,2)|(V<.3),0,V);P=V[:H//3*3,:W//3*3].reshape(H//3,3,W//3,3).max((1,3))
np.clip(np.round(P*5),0,255).astype(np.uint8).tofile(os.path.join(out,'canopy.bin'));w['canopy']={'nx':W//3,'nz':H//3,'cell':3,'scale':.2,'file':'canopy.bin'}
C=blur(V,1)
def slide(A,r,ax):
 o=A.copy()
 for k in range(1,r+1):o=np.maximum(o,np.maximum(np.roll(A,k,ax),np.roll(A,-k,ax)))
 return o
mx=slide(slide(C,2,0),2,1);solid=blur((V>2).astype(np.float32),2)
J,I=np.nonzero((C>=mx)&(V>2.5)&(solid>.35));J,I=J[(J>12)&(J<H-13)&(I>12)&(I<W-13)],I[(J>12)&(J<H-13)&(I>12)&(I<W-13)]
top=slide(slide(V,1,0),1,1)[J,I];order=np.argsort(-top);taken=np.zeros((H//2+2,W//2+2),bool);tr=[]
yy,xx=np.mgrid[-9:10,-9:10];rr=np.hypot(xx,yy)
for q in order:
 j,i,h=J[q],I[q],float(top[q])
 if h>42 or taken[j//2,i//2]:continue
 # crown radius: how far the canopy stays above half the tree's height
 v=V[max(0,j-9):j+10,max(0,i-9):i+10]
 r=9.
 for k in range(1,10):
  a=(rr>=k-.5)&(rr<k+.5)
  if v.shape==(19,19) and (v[a]>h*.5).mean()<.5:r=k-.5;break
 r=float(np.clip(min(r,.32*h+1),1.2,7));g=max(1,int(r*.75/2));taken[max(0,j//2-g):j//2+g+1,max(0,i//2-g):i//2+g+1]=True
 tr.append((round(float(b['x0']+i)),round(float(b['z0']+j)),round(h*10),round(r*10)))
w['trees']=[v for t in tr for v in t];hs=np.array([t[2]/10 for t in tr]);print('trees',len(tr),'median %.1f m, tallest %.1f'%(np.median(hs),hs.max()))
w['attribution']='© OpenStreetMap contributors (ODbL). Contains Environment Agency information © Environment Agency and/or database right (LIDAR Composite, OGL v3)'
json.dump(w,open(os.path.join(out,'world.json'),'w',encoding='utf8'),separators=(',',':'),ensure_ascii=False)
if '--pics' in sys.argv:
 gy,gx=np.gradient(T);s=np.clip(150+400*(gx/sx-gy/sz)*.7,0,255).astype(np.uint8);Image.fromarray(s).save(os.path.join(cache,'hill.png'))
 Image.fromarray(np.clip(V*9,0,255).astype(np.uint8)).save(os.path.join(cache,'veg.png'))
