"""Works out the roof wings and chimneys of every house from the laser scan: writes data/houses.json.
Run after lidar-extras.py (needs grid.npz in the cache): python tools/roof-shapes.py CACHE_DIR [--pics DIR] [--only ID,ID]
House frame as in js/ashley.js: origin c, v = towards the front, u = (vz,-vx). World = c + u*U + v*V."""
import sys,os,json,re,math,time
os.environ.setdefault('OPENBLAS_NUM_THREADS','1');os.environ.setdefault('OMP_NUM_THREADS','1')
import numpy as np,cv2
from multiprocessing import Pool
here=os.path.dirname(os.path.abspath(__file__));data=os.path.join(here,'../data')
D=sys.argv[1];opt=lambda k:sys.argv[sys.argv.index(k)+1] if k in sys.argv else None
FARM={'barn','farm','farm_auxiliary','stable','shed'};PICKY=FARM|{'school','college','industrial','warehouse','commercial','public','pavilion','roof'}
SOFT={'footway','path','steps','cycleway','bridleway','track'}
BYEYE={-781:(2.4,5.2)}                                # eaves, ridge where trees hide the roof and somebody has looked: a low boarded garage
HIP=.82                                             # a hip is a little steeper than the main slopes, as js/ashley.js builds it
w=json.load(open(os.path.join(data,'world.json'),encoding='utf8'));b=w['bounds']
V=F=None
def grid():
 global V,F
 if V is None:z=np.load(D+'/grid.npz');V=z['V'].astype(np.float32);F=z['F'].astype(np.float32)
def look(A,x,z):                                     # bilinear, cell centres at +.5
 i=np.clip(x-b['x0']-.5,0,A.shape[1]-1.01);j=np.clip(z-b['z0']-.5,0,A.shape[0]-1.01);I=i.astype(int);J=j.astype(int);i=i-I;j=j-J
 return (A[J,I]*(1-i)+A[J,I+1]*i)*(1-j)+(A[J+1,I]*(1-i)+A[J+1,I+1]*i)*j
# ---- the nearest drivable road decides which way a house faces
S=np.array([[*p,*q,1.4 if r['kind']=='service' else 1] for r in w['roads'] if r['kind'] not in SOFT for p,q in zip(r['pts'],r['pts'][1:])])
def road_dir(c):
 a=S[:,:2];d=S[:,2:4]-a;t=np.clip(((c-a)*d).sum(1)/np.maximum((d*d).sum(1),1e-6),0,1);p=a+d*t[:,None]-c;return p[np.argmin(np.hypot(*p.T)*S[:,4])]
def frame(P):
 e=np.diff(np.vstack([P,P[:1]]),axis=0);l=np.hypot(*e.T);an=np.angle((l**2*np.exp(4j*np.arctan2(e[:,1],e[:,0]))).sum())/4
 r=road_dir(P.mean(0));ax=[np.array([math.cos(an+k*math.pi/2),math.sin(an+k*math.pi/2)]) for k in range(4)];wide=lambda a:np.ptp(P@np.array([a[1],-a[0]]));r=r/max(np.hypot(*r),1e-6);v=max(ax,key=lambda a:a@r+.35*math.log(wide(a)/wide(np.array([a[1],-a[0]]))))  # houses tend to face the road with a long side
 u=np.array([v[1],-v[0]])
 q=np.c_[P@u,P@v];m=(q.min(0)+q.max(0))/2;return u*m[0]+v*m[1],u,v,(q-m)
# ---- roofs: a wing is [u0,u1,v0,v1,eaves,ridge,ax,end0,end1]
def rise(W,U,Q,soft=.6):
 """(0..1 of the way from eaves to ridge, inside) for each wing and each point"""
 W=W[:,:,None].astype(np.float32);ax=W[:,6]>0;a0,a1=np.where(ax,W[:,2],W[:,0]),np.where(ax,W[:,3],W[:,1]);c0,c1=np.where(ax,W[:,0],W[:,2]),np.where(ax,W[:,1],W[:,3])
 A=np.where(ax,Q,U);C=np.where(ax,U,Q);h=(c1-c0)/2;d=np.abs(C-(c0+c1)/2);ins=(d<=h+.25)&(A>=a0-.25)&(A<=a1+.25)
 if soft:d=np.where(d<soft,(d*d+soft*soft)/(2*soft),d)
 t=1-d/h
 for s,k in((A-a0,7),(a1-A,8)):t=np.where(W[:,k]>0,np.minimum(t,np.where(W[:,k]==1,.5,0)+s/(HIP*h)),t)
 return np.maximum(t,-.2).astype(np.float32),ins
def roof(W,U,Q,soft=.6):
 t,i=rise(W,U,Q,soft);return np.where(i,W[:,4,None]+(W[:,5]-W[:,4])[:,None]*t,0).astype(np.float32)
class House:
 def __init__(s,q,blind=False):
  P=np.array(q['poly'],float);P=P[:-1] if (P[0]==P[-1]).all() else P;s.c,s.u,s.v,s.p=frame(P);s.q=q;s.kind=q['kind'];s.blind=blind
  s.area=abs(cv2.contourArea(s.p.astype(np.float32)));lo,hi=s.p.min(0)-1,s.p.max(0)+1;st=max(.55,math.sqrt((hi-lo).prod()/900))
  g=np.meshgrid(np.arange(lo[0]+st/2,hi[0],st),np.arange(lo[1]+st/2,hi[1],st));U,Q=g[0].ravel(),g[1].ravel()
  ct=(s.p*64).round().astype(np.int32).reshape(-1,1,2);d=np.array([cv2.pointPolygonTest(ct,(float(x*64),float(y*64)),True)/64 for x,y in zip(U,Q)]);s.gu,s.gq=(a.astype(np.float32) for a in(g[0][0],g[1][:,0]))
  s.U,s.Q,s.d=(a.astype(np.float32) for a in(U,Q,d));s.st=st;X=s.c[0]+s.u[0]*s.U+s.v[0]*s.Q;Z=s.c[1]+s.u[1]*s.U+s.v[1]*s.Q
  # outlines sit up to a metre or so off the scan: slide the scan, not the house, until the walls line up
  inn=s.d>0;a,c=np.nonzero(s.d>.2)[0],np.nonzero((s.d<-.3)&(s.d>-1.2))[0];edge=a[s.d[a]<1.4];best=(-9,0,0);G=np.arange(-2.5,2.6,.5)
  if not blind:
   lift=lambda k,x,z:np.minimum(look(V,X[k]+x,Z[k]+z),2.5).mean();best=max((lift(edge,x,z)-lift(c,x,z)-.08*math.hypot(x,z),x,z) for x in G for z in G)
  s.seen=0;s.shift=best[1:];X,Z=X+best[1],Z+best[2];top=look(F,X,Z);s.H=(top-np.median((top-look(V,X,Z))[inn])).astype(np.float32)   # height over one level floor, not over the sloping ground
  s.w=np.where(inn,np.clip(s.d,.15,1),0).astype(np.float32);s.tot=s.w.sum();s.house=s.kind not in PICKY and s.area<700;s.inside,s.outside=(s.d>.45).astype(np.float32),(s.d<-.45).astype(np.float32);s.unit=st*st/s.tot
  s.maxr=11.5 if s.house else 16
 def rise(s,W):
  """as rise() above but on this house's own grid, a side at a time: much quicker"""
  W=W.astype(np.float32);ax=W[:,6]>0;out=[]
  for k,G in((0,s.gu),(2,s.gq)):
   a,c=W[:,k,None],W[:,k+1,None];along=(ax if k else ~ax)[:,None];o=(W[:,1:2]-W[:,:1]) if k else (W[:,3:4]-W[:,2:3])
   d=np.abs(G-(a+c)/2);d=np.where(d<.6,(d*d+.36)/1.2,d);t=1-d/((c-a)/2);z=np.float32(9)
   for q,j in((G-a,7),(c-G,8)):e=W[:,j,None];z=np.where(e>0,np.minimum(z,np.where(e==1,.5,0)+q/(HIP/2*o)),z)
   out.append(np.where((G<a-.25)|(G>c+.25),-99,np.maximum(np.where(along,z,t),-.2)).astype(np.float32))
  return np.minimum(out[0][:,None,:],out[1][:,:,None]).reshape(len(W),-1)
 def roof(s,W):
  t=s.rise(W);e=W[:,4:5].astype(np.float32);return np.where(t>-50,e+(W[:,5:6].astype(np.float32)-e)*t,np.float32(0))
 def shape_cost(s,W):
  """what a sensible builder would not do, per wing"""
  lu,lv=W[:,1]-W[:,0],W[:,3]-W[:,2];ax=W[:,6]>0;wd,ln=np.where(ax,lu,lv),np.where(ax,lv,lu);e,r=W[:,4],W[:,5];flat=r-e<.05;pt=np.degrees(np.arctan2(r-e,wd/2))
  lo,hi=(27,52) if s.house else (12,50);c=np.where(flat,.03,.012*np.maximum(lo-pt,0)+.012*np.maximum(pt-hi,0))+.008*((W[:,7]>0)*1.+(W[:,8]>0))+.02*(ln<wd*.75)+.25*np.maximum(.5-ln/wd,0)+.06*np.maximum(e-1.5*np.minimum(lu,lv),0)
  bad=(np.minimum(lu,lv)<2.3)|(e<2.1)|(e>(6.5 if s.house else 9))|(r>s.maxr)|(r<e)|(~flat&((pt<lo-3)|(pt>56)))|(wd>(13 if s.house else 28))
  if s.house:bad|=flat&(e>3.4);c=c+.02*((e>3.3)&(e<4.1))
  hipped=(W[:,7]*.5*(W[:,7]>0)+W[:,8]*.5*(W[:,8]>0))*wd/2*HIP;bad|=hipped>ln+.01
  return np.where(bad,9,c)
 def cost(s,R,P=None):
  """robust misfit of roofs R (one per row): things above the roof (trees, stacks) count for less than missing height"""
  c=0
  if not s.blind:c=np.abs(np.clip(s.H-R,-1.4,.9))@s.w/s.tot
  on=(R>0).astype(np.float32);i,o=s.inside,s.outside;return c+((i.sum()-on@i)*(1.2 if s.blind else .5)+on@o*(.9 if s.blind else .6))/s.tot
 def options(s):
  """rectangles inside the outline whose sides lie on its corners, or part way along long sides"""
  def cuts(x):
   x=np.sort(x);o=[x[0]]
   for y in x[1:]:
    if y-o[-1]>.6:o.append(y)
   if x[-1]-o[-1]>.1:o[-1]=x[-1]
   key=list(o);n=max(2,round((x[-1]-x[0])/max(1.5,(x[-1]-x[0])/12)))
   for y in np.linspace(x[0],x[-1],n+1):
    if min(abs(y-k) for k in o)>.7:o.append(y)
   return np.array(sorted(o)),key
  (cu,_),(cv_,_)=cuts(s.p[:,0]),cuts(s.p[:,1]);pr=lambda c:np.array([(p,q) for i,p in enumerate(c) for q in c[i+1:] if q-p>=2.4]or[(c[0],c[-1])])
  a,c=pr(cu),pr(cv_);inn=(s.d>-.3);iu=np.array([(s.U>=p)&(s.U<=q) for p,q in a],np.float32);iv=np.array([(s.Q>=p)&(s.Q<=q) for p,q in c],np.float32)
  n=iu@iv.T;k=(iu*inn)@iv.T;i,j=np.nonzero((k>=.93*n)&(n*s.st**2>5));B=np.c_[a[i],c[j]];n=n[i,j]
  if len(B)>700:o=np.argsort(-n);B=B[np.r_[o[:250],np.random.default_rng(1).choice(o[250:],450,replace=False)]]
  return B
 def seeds(s,cur):
  """best single wings to add to the present roof: heights come from a robust straight-line fit"""
  B=s.B;K=len(B);W=np.zeros((2*K,9));W[:,:4]=np.vstack([B,B]);W[K:,6]=1;wd=np.where(W[:,6]>0,W[:,1]-W[:,0],W[:,3]-W[:,2]);k=wd<=(13.5 if s.house else 28);W,wd=W[k],wd[k]
  if s.blind:
   e=s.q.get('eaves') or (4.8 if s.area>75 else 2.5);e=min(max(e,2.2),5.2);e=2.5 if s.kind=='garage' else min(e,2.7) if s.area<70 else e;W[:,4]=e;W[:,5]=np.minimum(e+wd/2*(.84 if s.area<200 else .7),s.maxr)
   lo=wd/2*math.tan(math.radians(28));W[:,5]=np.maximum(W[:,5],np.minimum(e+lo,s.maxr))
  else:
   t=s.rise(W);ins=t>-50;need=np.abs(s.H-cur)>.35;w0=(ins*s.w*(.15+need)).astype(np.float32);ww=w0
   for _ in range(4):
    a,m,c=ww.sum(1)+1e-3,(ww*t).sum(1),(ww*t*t).sum(1);y,ty=(ww*s.H).sum(1),(ww*t*s.H).sum(1);k=np.maximum(a*c-m*m,1e-3);g=(a*ty-m*y)/k
    lo,hi=(wd/2*math.tan(math.radians(q)) for q in((28,50) if s.house else (12,48)));g=np.clip(g,lo,hi);e=np.clip((y-g*m)/a,2.1,6.4 if s.house else 9);ww=w0/(1+((s.H-e[:,None]-g[:,None]*t)/.4)**2)
   W[:,4],W[:,5]=e,np.minimum(e+g,s.maxr)
   f=W[np.argsort(-(ins*s.w).sum(1))[:300]].copy();f[:,4]=f[:,5]=np.clip(f[:,4],2.2,3.3 if s.house else 9);W=np.vstack([W,f])
  c=s.cost(np.maximum(cur,s.roof(W)))+s.shape_cost(W);o=np.argsort(c);pick=[]
  for i in o[:150]:
   if all(np.abs(W[i,:4]-p[:4]).max()>1.2 or W[i,6]!=p[6] for p in pick):pick.append(W[i])
   if len(pick)==3:break
  return pick
 MOVES=[]
 def polish(s,Ws,rounds=22):
  Ws=[x.copy() for x in Ws];R=[s.roof(x[None])[0] for x in Ws];sh=[s.shape_cost(x[None])[0] for x in Ws];best=s.cost(np.max(R,0)[None])[0]+sum(sh);idle=0
  for it in range(rounds*len(Ws)):
   i=it%len(Ws);rest=np.max([r for k,r in enumerate(R) if k!=i],0) if len(Ws)>1 else 0
   X=Ws[i]+MOVES;X[:,7:]=np.where(FIX[:,7:]>=0,FIX[:,7:],X[:,7:]);X[-1,6]=1-X[-1,6]
   if s.blind:X=X[KEEP]
   sc=s.shape_cost(X);X,sc=X[sc<5],sc[sc<5]
   if not len(X):idle+=1;continue
   r=s.roof(X);c=s.cost(np.maximum(r,rest))+sc+sum(sh)-sh[i];j=np.argmin(c)
   if c[j]<best-1e-4:Ws[i],R[i],sh[i],best,idle=X[j],r[j],sc[j],c[j],0
   else:
    idle+=1
    if idle>=len(Ws):break
  return best,Ws
 def doubled(s,Ws):
  """two roofs lying the same way one inside the other are nearly always a misreading"""
  c=0
  for i,x in enumerate(Ws):
   for y in Ws[:i]:
    if x[6]==y[6]:o=max(0,min(x[1],y[1])-max(x[0],y[0]))*max(0,min(x[3],y[3])-max(x[2],y[2]));c+=.05*(o>.4*min((q[1]-q[0])*(q[3]-q[2]) for q in(x,y)))
  return c
 def fit(s):
  s.B=s.options();W=[];best=9;most=5 if s.area>350 else 4;fee=5/max(s.area,60)
  while len(W)<most:
   cur=np.max([s.roof(x[None])[0] for x in W],0) if W else np.zeros(len(s.U),np.float32)
   tr=[s.polish(W+[x],10) for x in s.seeds(cur)];
   if not tr:break
   c,X=min(tr,key=lambda q:q[0]+s.doubled(q[1]));c,X=s.polish(X);c+=s.doubled(X)
   if W and c>best-max(fee,.05*best):break
   best,W=c,X
  i=0
  while len(W)>1 and i<len(W):                       # a wing that later ones made pointless
   c,X=s.polish(W[:i]+W[i+1:]);c+=s.doubled(X)
   if c<best+fee*.7:best,W,i=c,X,0
   else:i+=1
  # sides that nearly meet the outline sit on it
  for x in W:
   for k in range(4):
    e=s.p[:,k//2];y=e[np.argmin(np.abs(e-x[k]))];o=x[k]
    if abs(y-o)<.4:
     x[k]=y
     if s.shape_cost(x[None])[0]>5:x[k]=o
  W.sort(key=lambda x:-(x[1]-x[0])*(x[3]-x[2])*x[5]);s.W=W;R=np.max([s.roof(x[None])[0] for x in W],0);k=(s.d>.6)&(R>0)
  s.R=R;s.err=float(np.median(np.abs(s.H-R)[k])) if k.any() else 9;s.miss=float((np.abs(s.H-R)[s.d>.6]>1).mean()) if (s.d>.6).any() else 1
  s.cover=float(((R>0)&(s.d>0)).sum()/max(1,(s.d>0).sum()));return s
 def ridge(s,x):
  """ridge line ends in the frame"""
  h=((x[1]-x[0]) if x[6] else (x[3]-x[2]))/2;f=[{0:0,1:.5,2:1}[int(x[k])]*h*HIP for k in(7,8)];m=(x[0]+x[1])/2,(x[2]+x[3])/2
  return ((m[0],x[2]+f[0]),(m[0],x[3]-f[1])) if x[6] else ((x[0]+f[0],m[1]),(x[1]-f[1],m[1]))
 def stacks(s):
  o=[];W=[x for x in s.W if x[5]-x[4]>1];s.seen=0
  if s.kind in PICKY|{'garage'} or not W or s.area<48 or s.area>1500 or(s.area<75 and max(x[4] for x in s.W)<3.4):return o
  if not s.blind:
   e=s.H-s.R;e=np.where(s.d>-.2,e,0)
   for i in np.argsort(-e):
    if e[i]<.65 or len(o)==4:break
    p=np.array([s.U[i],s.Q[i]]);r=np.hypot(s.U-p[0],s.Q-p[1]);ring=(r>1.9)&(r<2.9)&(s.d>.2);x=max(W,key=lambda x:roof(x[None],p[:1],p[1:],0)[0,0])
    if ring.sum()<4 or np.median(e[ring])>.3 or (e[ring]>.6).mean()>.12 or e[i]>3:continue       # wide bumps are trees or dormers
    a,c=map(np.array,s.ridge(x));t=np.clip((p-a)@(c-a)/max((c-a)@(c-a),1e-6),0,1);n=a+(c-a)*t;dist=np.hypot(*(p-n))
    if dist>1.6 or s.H[i]<max(x[5]-.2,max(y[5] for y in W)-1) or any(math.hypot(p[0]-q[0],p[1]-q[1])<2.2 for q in o):continue
    if dist<.7:p=n
    o.append([*p,min(max(s.H[i]+.5,x[5]+.7),x[5]+1.9)])
   s.seen=len(o)
  if not o:                                          # none seen: where a builder would put them
   x=W[0];a,c=map(np.array,s.ridge(x));L=np.hypot(*(c-a));d=(c-a)/max(L,1e-6);h=x[5]+1.1;q=min(.7,L/2)
   if L>20:o=[[*(a+d*y),h] for y in np.linspace(q+2,L-q-2,int(min(4,max(2,round(L/9)))))]
   elif s.area>130 and L>6:o=[[*(a+d*q),h],[*(c-d*q),h]]
   else:o=[[*((a+d*q) if int(abs(s.q['id']))%2 else (c-d*q)),h]]
  return o
D9=lambda i,v:[v if k==i else 0 for k in range(9)]
MOVES=[D9(0,0)]+[D9(k,g*v) for k in range(4) for g in(-1,1) for v in(.25,.5,1,2)]
for k in(0,2):
 for v in(-1,-.5,-.25,.25,.5,1):m=D9(k,v);m[k+1]=v;MOVES.append(m)
KEEP=len(MOVES)
MOVES+=[D9(k,g*v) for k in(4,5) for g in(-1,1) for v in(.1,.3,.8)]
for v in(-1,-.4,-.15,.15,.4,1):m=D9(4,v);m[5]=v;MOVES.append(m)
n=len(MOVES);MOVES+=[D9(0,0)]*10;FIX=np.full((len(MOVES),9),-1.)
for i in range(9):FIX[n+i,7:]=i//3,i%3
MOVES=np.array(MOVES,float);KEEP=np.r_[np.arange(KEEP),np.arange(n,len(MOVES))]
def work(q):
 t=time.time();r=shape(q);return *r,time.time()-t
def shape(q):
 grid();cv2.setNumThreads(1);h=House(q);ins=h.H[h.d>.5];seen=len(ins)>12 and np.median(ins)>1.9;ok=False
 if q['id'] in BYEYE:seen=False;q={**q,'eaves':BYEYE[q['id']][0],'ridge':BYEYE[q['id']][1]}
 if seen:
  h.fit();ok=h.err<.6 and h.miss<.36 and h.cover>.75
  if q['kind'] in PICKY:ok=h.err<.25 and h.miss<.12 and h.cover>.88
  if q['kind'] in FARM:ok=ok and len(h.W)<=2 and h.err<.35
 err=h.err if seen else None
 if not ok:
  if q['kind'] in PICKY:return q['id'],None,('skipped',err,q['kind'],h.area)
  h=House(q,True).fit()
 if q['id'] in BYEYE:
  for x in h.W:x[4:6]=BYEYE[q['id']]
 st=h.stacks() if q['id'] not in BYEYE else [];r=lambda x:round(float(x),1)+0.
 o={'c':[r(h.c[0]),r(h.c[1])],'v':[round(float(x),4) for x in h.v],'w':[[*map(r,x[:6]),*(int(y) for y in x[6:])] for x in h.W]}
 if st:o['s']=[[*map(r,x)] for x in st]
 # leaves all round and a rough fit: the scan may have measured a tree
 a=np.linspace(0,2*np.pi,48);R_=np.array(q['poly']);m=(R_.min(0)+R_.max(0))/2;hull=cv2.convexHull(((R_-m)*100).astype(np.float32))[:,0]/100
 far=np.array([max(0,(hull@np.array([math.cos(t),math.sin(t)])).max())+2 for t in a]);tree=(look(V,m[0]+far*np.cos(a),m[1]+far*np.sin(a))>3).mean()
 return q['id'],o,('fit' if ok else 'fallback',err,q['kind'],h.area,h.seen,float(tree))
def picture(q,o,tag):
 grid();c=np.array(o['c']);v=np.array(o['v']);u=np.array([v[1],-v[0]]);N=30;g=np.arange(-N/2,N/2,.1);x,z=np.meshgrid(c[0]+g,c[1]+g);dx,dz=x-c[0],z-c[1];sx,sz=House(q).shift;U,Q=(dx*u[0]+dz*u[1]).ravel(),(dx*v[0]+dz*v[1]).ravel()
 H=look(F,x+sx,z+sz);P=np.array(q['poly']);px=lambda p:((np.array(p)-c+N/2)*10).round().astype(np.int32);m=np.zeros(x.shape,np.uint8);cv2.fillPoly(m,[px(P)],1);H=H-np.median((H-look(V,x+sx,z+sz))[m>0])
 R=np.max([roof(np.array(k,float)[None],U,Q,0)[0] for k in o['w']],0).reshape(x.shape)
 def shade(A):gz,gx=np.gradient(A,.1);return cv2.applyColorMap(np.clip(A*22,0,255).astype(np.uint8),cv2.COLORMAP_VIRIDIS)*np.clip(.75+.35*(gx-gz),.25,1.3)[...,None]
 im=[]
 for A in(H,R):
  I=np.clip(shade(A),0,255).astype(np.uint8).copy();cv2.polylines(I,[px(P)],True,(255,255,255),1)
  for a in o['w']:cv2.polylines(I,[px([c+u*i+v*j for i,j in((a[0],a[2]),(a[1],a[2]),(a[1],a[3]),(a[0],a[3]))])],True,(60,60,255),1)
  for s in o.get('s',[]):cv2.circle(I,tuple(map(int,px(c+u*s[0]+v*s[1]))),4,(0,140,255),-1)
  im.append(I)
 cv2.arrowedLine(im[1],(150,150),tuple(map(int,px(c+v*6))),(255,255,255),1);I=np.hstack(im);cv2.putText(I,f"{q['id']} {q['kind']} {tag[0]} {tag[1] or 0:.2f}",(4,14),0,.45,(255,255,255),1);return I
def main():
 t0=time.time();js=open(os.path.join(here,'../js/ashley.js'),encoding='utf8').read();js=js[js.index('const HOUSES'):js.index('export const houseFor')]
 made=np.array([[float(a),float(c)] for a,c in re.findall(r'(?:c: |garage\()\[(-[\d.]+), (-[\d.]+)\]',js)]);todo=[];only=opt('--only')
 for q in w['buildings']:
  P=np.array(q['poly'],np.float32);a=abs(cv2.contourArea(P))
  if only:
   if str(q['id']) in only.split(','):todo.append(q)
   continue
  if a<=35 or q['kind'] in('church','chimney') or(len(P)>11 and a>.93*math.pi*cv2.minEnclosingCircle(P)[1]**2) or any(cv2.pointPolygonTest(P.reshape(-1,1,2),(float(x),float(z)),True)>-2 for x,z in made):continue
  todo.append(q)
 with Pool(6) as p:res=list(p.imap(work,todo,chunksize=3))
 out={str(i):o for i,o,*_ in res if o}
 if not only:json.dump({'houses':out},open(os.path.join(data,'houses.json'),'w'),separators=(',',':'))
 T=[r[2] for r in res];e=[t[1] for t in T if t[0]=='fit']
 print({k:sum(t[0]==k for t in T) for k in('fit','fallback','skipped')},'median height error %.2f m, 90%% under %.2f'%(np.median(e),np.percentile(e,90)),'wings per house %.2f'%np.mean([len(o['w']) for o in out.values()]),'houses with chimneys seen',sum(t[0]!='skipped' and t[4]>0 for t in T),'%.0f s'%(time.time()-t0))
 print('doubtful, no usable scan:',[r[0] for r in res if r[2][0]=='fallback']);print('doubtful, under trees or rough fit:',[r[0] for r in res if r[2][0]=='fit' and (r[2][1]>.4 or r[2][5]>.6 and r[2][1]>.2)])
 if '--times' in sys.argv:print(sorted(((round(r[3],1),r[0],round(r[2][3])) for r in res),reverse=True)[:12],sum(r[3] for r in res))
 if opt('--pics'):
  d=opt('--pics');os.makedirs(d,exist_ok=True);A=[(q,o,t) for q,(_,o,t,_s) in zip(todo,res) if o];fb=[a for a in A if a[2][0]=='fallback'];ft=[a for a in A if a[2][0]=='fit'];r=np.random.default_rng(3)
  for name,L in(('fit',ft),('fallback',fb),('big',sorted((a for a in ft if a[2][3]<260 and a[0]['kind'] not in PICKY),key=lambda a:-a[2][3])[:60])):
   L=[L[i] for i in r.permutation(len(L))[:12]]
   if not L:continue
   I=[picture(*a) for a in L];I+=[I[0]*0]*(-len(I)%3);cv2.imwrite(os.path.join(d,name+'.png'),np.vstack([np.hstack(I[i:i+3]) for i in range(0,len(I),3)]))
 return out
if __name__=='__main__':main()
