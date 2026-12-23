"""Adds what the map lacks but the laser scans show: missing buildings and field hedges.
Run after lidar-build.py (which leaves grid.npz in the cache) and os-read.py: python tools/lidar-extras.py CACHE_DIR [OUT_DIR] [--pics]"""
import sys,os,json,importlib.util,numpy as np,cv2
here=os.path.dirname(os.path.abspath(__file__));sp=importlib.util.spec_from_file_location('rf',os.path.join(here,'roof-find.py'));rf=importlib.util.module_from_spec(sp);sp.loader.exec_module(rf)
D=sys.argv[1];data=os.path.join(here,'../data');out=([a for a in sys.argv[2:] if not a.startswith('--')]+[data])[0]
w=json.load(open(os.path.join(data,'world.json'),encoding='utf8'));b=w['bounds'];z=np.load(D+'/grid.npz');V0,F=z['V'],z['F'];H,W=V0.shape
w['buildings']=[q for q in w['buildings'] if not q.get('source')]
P=lambda p:(np.array(p)-[b['x0'],b['z0']]).round().astype(np.int32)
def mask(ps,grow=0):
 m=np.zeros((H,W),np.uint8)
 for p in ps:cv2.fillPoly(m,[P(p)],1)
 return cv2.dilate(m,np.ones((2*grow+1,)*2,np.uint8)) if grow else m
SOFT={'footway','path','steps','cycleway','bridleway','track'}
road=np.zeros((H,W),np.uint8);anyroad=np.zeros((H,W),np.uint8)
for r in w['roads']:
 cv2.polylines(anyroad,[P(r['pts'])],False,1,1)
 if r['kind'] not in SOFT:cv2.polylines(road,[P(r['pts'])],False,1,max(1,round(r['width'])))
for c in w['circuits']:cv2.polylines(road,[P(c['pts'])],True,1,7)
known=mask([q['poly'] for q in w['buildings']]);near=cv2.dilate(known,np.ones((5,5),np.uint8))
wood=cv2.erode(mask([a['poly'] for a in w['areas'] if a['kind'] in('wood','forest')]),np.ones((9,9),np.uint8))
# ---- buildings: official outlines when os-read.py has left os.json in the cache, else roofs recognised in the scan
def cover(q,m):
 s=int(q[2]+q[3])+4;t=np.zeros((s,s),np.uint8);o=s//2;cv2.fillPoly(t,[cv2.boxPoints(((o,o),(float(q[2]),float(q[3])),float(q[4]))).round().astype(np.int32)],1)
 y,x=np.nonzero(t);return m[np.clip(y+int(q[1])-o,0,H-1),np.clip(x+int(q[0])-o,0,W-1)].mean()
def pixels(p):
 q=P(p);o=q.min(0);t=np.zeros(q.max(0)[::-1]-o[::-1]+1,np.uint8);cv2.fillPoly(t,[q-o],1);y,x=np.nonzero(t);y+=o[1];x+=o[0];k=(y>=0)&(y<H)&(x>=0)&(x<W);return y[k],x[k]
def official():
 O=json.load(open(D+'/os.json'));best=max((float(np.clip(V0,0,4)[mask([(np.array(p)+[dx,dz]).tolist() for p in O['buildings']])>0].mean()),dx,dz) for dx in(-2,-1,0,1,2) for dz in(-2,-1,0,1,2));shift=np.array(best[1:]);print('outlines moved by',shift)
 special=np.zeros((H,W),np.uint8)
 for q in O['important']:cv2.fillPoly(special,[P(np.array(q['poly'])+shift)],{'Religious Buildings':1,'Education':2}.get(q['BUILDGTHEM'],0))
 n=nothing=0
 for p in O['buildings']:
  p=(np.array(p)+shift).round(1);y,x=pixels(p)
  if len(x)<8 or known[y,x].mean()>.25 or road[y,x].mean()>.25:continue
  a=abs(cv2.contourArea(p.astype(np.float32)));v=V0[y,x];md,hi=float(np.median(v)),float(np.percentile(v,94));t=int(np.median(special[y,x]));L,B_=sorted(cv2.minAreaRect(p.astype(np.float32))[1])[::-1]
  kind={1:'church',2:'school'}.get(t) or('shed' if a<24 else 'garage' if a<46 and hi<4.6 else 'barn' if a>330 or(a>150 and L>4*B_) else 'house')
  n+=1;q={'id':-n,'source':'os','kind':kind,'name':'','height':{'shed':2.6,'garage':3,'barn':7,'church':9,'school':5}.get(kind,5.5),'poly':[*p.tolist()]}
  if md>1.6 and hi<15:q['eaves']=round(float(np.clip(2*md-hi,.45*hi,hi)),1);q['ridge']=round(hi,1);q['height']=q['ridge']
  else:nothing+=1
  w['buildings'].append(q)
 print('no usable height for',nothing);return n
def recognised():
 c=rf.candidates(V0,F);X=c[:,7:]
 fr=np.array([cover(q,known) for q in c]);i,j=c[:,0].astype(int),c[:,1].astype(int);pos=fr>.6;neg=(wood[j,i]>0)&(near[j,i]==0);use=pos|neg
 sc=rf.score(rf.forest(X[use],pos[use]),X);keep=[q for q in rf.nms(c,sc,.58) if fr[q]<=.05 and cover(c[q],road)<.02 and wood[j[q],i[q]]==0]
 xy=np.array([[c[q,0],c[q,1]] for q in keep]);A=np.array([c[q,2]*c[q,3] for q in keep]);s_=sc[keep]
 homes=np.array([P(q['poly']).mean(0) for q in w['buildings']]);solid=np.concatenate([homes,xy[(s_>.75)&(A>50)]]);n=0
 for q,p,a,s in zip(keep,xy,A,s_):
  d=np.hypot(*(solid-p).T);company=((d>.5)&(d<45)).sum()
  if company==0 and not(s>.88 and a>60):continue     # a lone find in a field hedge is usually just hedge
  if a<45 and (company==0 or s<.66):continue
  k=c[q];box=cv2.boxPoints(((float(k[0]),float(k[1])),(float(k[2]),float(k[3])),float(k[4])))
  md,hi=float(k[5]),float(k[6]);n+=1
  w['buildings'].append({'id':-n,'source':'scan','kind':'shed' if a<24 else 'garage' if a<46 and hi<4.6 else 'barn' if a>330 else 'house','name':'','height':round(hi,1),
   'poly':[[round(float(x+b['x0']),1),round(float(y+b['z0']),1)] for x,y in [*box,box[0]]],'eaves':round(float(np.clip(2*md-hi,.45*hi,hi)),1),'ridge':round(hi,1)})
 return n
n=official() if os.path.exists(D+'/os.json') else recognised()
print('buildings added',n,'now',len(w['buildings']))
allb=mask([q['poly'] for q in w['buildings']],2);V=np.where(allb>0,0,V0)
# trees the first pass saw on what are really roofs
t=np.array(w['trees']).reshape(-1,4);ok=allb[np.clip(t[:,1]-int(b['z0']),0,H-1),np.clip(t[:,0]-int(b['x0']),0,W-1)]==0;print('false trees removed',(~ok).sum());w['trees']=t[ok].ravel().tolist()
V3=np.where(V<.3,0,V);C=V3[:H//3*3,:W//3*3].reshape(H//3,3,W//3,3).max((1,3));np.clip(np.round(C*5),0,255).astype(np.uint8).tofile(os.path.join(out,'canopy.bin'))
# ---- hedges: long thin strips of anything over half a metre
E=lambda k:cv2.getStructuringElement(cv2.MORPH_ELLIPSE,(k,k))
m=(cv2.GaussianBlur(V,(0,0),.7)>.45).astype(np.uint8);m=cv2.morphologyEx(m,cv2.MORPH_CLOSE,E(3));strip=m&~cv2.dilate(cv2.morphologyEx(m,cv2.MORPH_OPEN,E(13)),E(3))
def thin(I):
 I=np.pad(I,1).astype(np.uint8)
 for _ in range(12):
  ch=0
  for step in(0,1):
   ys,xs=np.nonzero(I);N=[I[ys-1,xs],I[ys-1,xs+1],I[ys,xs+1],I[ys+1,xs+1],I[ys+1,xs],I[ys+1,xs-1],I[ys,xs-1],I[ys-1,xs-1]]
   B=sum(a.astype(int) for a in N);T=sum(((N[k]==0)&(N[(k+1)%8]==1)).astype(int) for k in range(8));a,cc,e,g=N[0],N[2],N[4],N[6]
   r=(B>=2)&(B<=6)&(T==1)&((a*cc*e==0)&(cc*e*g==0) if step==0 else (a*cc*g==0)&(a*e*g==0));I[ys[r],xs[r]]=0;ch+=r.sum()
  if not ch:break
 return I[1:-1,1:-1]
sk=thin(strip);k,lab,st,_=cv2.connectedComponentsWithStats(sk,connectivity=8);good=st[:,4]>=14;good[0]=False;sk=good[lab]
ys,xs=np.nonzero(sk);f=sk.astype(np.float32);R=4;yy,xx=np.mgrid[-R:R+1,-R:R+1].astype(np.float32);disk=((xx*xx+yy*yy)<=R*R+1).astype(np.float32)
g=lambda k:cv2.filter2D(f,-1,k*disk,borderType=cv2.BORDER_CONSTANT)[ys,xs]
o=np.ones_like(xx);cn=g(o);mx,my=g(xx)/cn,g(yy)/cn;sxx,syy,sxy=g(xx*xx)/cn-mx*mx,g(yy*yy)/cn-my*my,g(xx*yy)/cn-mx*my
ang=.5*np.arctan2(2*sxy,sxx-syy);lin=np.hypot(sxx-syy,2*sxy)/(sxx+syy+1e-6)
top=cv2.dilate(V,E(3))[ys,xs];taken=np.zeros((H+8,W+8),bool);hed=[]
sel=(lin>.72)&(cn>=5);d2=(yy**2+xx**2)<=2.6**2;off=np.argwhere(d2)-R
for x,y,a,h in zip(xs[sel],ys[sel],ang[sel],top[sel]):
 if taken[y+4,x+4]:continue
 taken[y+4+off[:,0],x+4+off[:,1]]=True;hed+=[round(float(x+b['x0'])),round(float(y+b['z0'])),int(round(np.degrees(a)))%180,int(round(min(float(h),25)*10))]
w['hedges']=hed;h=np.array(hed).reshape(-1,4);print('hedge pieces',len(h),'= %.0f km'%(len(h)*3.1/1000),'under 4 m',(h[:,3]<40).mean())
w['attribution']='© OpenStreetMap contributors (ODbL). Contains Environment Agency information © Environment Agency and/or database right (LIDAR Composite, OGL v3). Contains OS data © Crown copyright and database right 2026 (OS OpenMap Local, OGL v3)'
json.dump(w,open(os.path.join(out,'world.json'),'w',encoding='utf8'),separators=(',',':'),ensure_ascii=False)
if '--pics' in sys.argv:
 gy,gx=np.gradient(F);im=cv2.merge([np.clip(120+90*(gx-gy),0,255).astype(np.uint8)]*3)
 for a in w['roads']:cv2.polylines(im,[P(a['pts'])],False,(200,160,0),1)
 for a in w['buildings']:cv2.polylines(im,[P(a['poly'])],True,(0,0,255) if a.get('source') else (0,255,255),1)
 for x,y,a,hh in h:
  dx,dy=1.5*np.cos(np.radians(a)),1.5*np.sin(np.radians(a));p=P([[x-dx,y-dy],[x+dx,y+dy]]);cv2.line(im,tuple(map(int,p[0])),tuple(map(int,p[1])),(0,255,0) if hh<40 else (0,140,0),1)
 cv2.imwrite(D+'/x_all.png',cv2.resize(im,None,fx=.35,fy=.35,interpolation=cv2.INTER_AREA));x,y=P([-1000,100]);cv2.imwrite(D+'/x_crazies.png',cv2.resize(im[y-300:y+300,x-400:x+400],None,fx=1.6,fy=1.6))
