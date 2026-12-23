"""Finds buildings the map lacks, from the laser scans. Roofs are smooth planes facing at right angles to each other;
tree tops are not. A small random forest learns the difference from this map's known buildings and its woods."""
import numpy as np,cv2
def planes(F):
 """per pixel: RMS distance of its 3x3 patch from the best plane, and that plane's slope"""
 F=(F-F.mean()).astype(np.float64);x=np.array([[-1,0,1]]*3,float);f=lambda A,k:cv2.filter2D(A,-1,k,borderType=cv2.BORDER_REFLECT)
 one=np.ones((3,3));m=f(F,one)/9;gx=f(F,x)/6;gy=f(F,x.T)/6
 return np.sqrt(np.maximum(0,f(F*F,one)/9-m*m-(gx*gx+gy*gy)*6/9)).astype(np.float32),gx.astype(np.float32),gy.astype(np.float32)
K3=cv2.getStructuringElement(cv2.MORPH_CROSS,(3,3));O=np.ones((3,3),np.uint8)
def candidates(V,F,lims=(.12,.17,.23,.3)):
 R,gx,gy=planes(F);G=np.hypot(gx,gy);tall=(V>1.9).astype(np.uint8);out=[]
 a4=4*np.arctan2(gy,gx);C4,S4=G*np.cos(a4),G*np.sin(a4)
 for lim in lims:
  for open_ in(0,1):
   ok=((R<lim)&(G<1.7)&(tall>0)).astype(np.uint8);core=cv2.morphologyEx(cv2.dilate(ok,O)&tall if open_ else ok,cv2.MORPH_OPEN,O)
   if open_:core=cv2.morphologyEx(core,cv2.MORPH_OPEN,np.ones((4,4),np.uint8))
   n,lab,st,_=cv2.connectedComponentsWithStats(core,connectivity=4)
   for i in np.nonzero((st[:,4]>=14)&(st[:,2]<90)&(st[:,3]<90))[0]:
    if i==0:continue
    x,y,w,h,_a=st[i];p=6;x0,y0=max(0,x-p),max(0,y-p);s=np.s_[y0:y+h+p,x0:x+w+p]
    m=lab[s]==i;m=(cv2.dilate(m.astype(np.uint8),K3)&tall[s])>0;ys,xs=np.nonzero(m);A=len(xs)
    if A<20:continue
    (cx,cy),(L,W),ang=cv2.minAreaRect(np.stack([xs,ys],1).astype(np.float32));L+=1;W+=1
    if L<W:L,W,ang=W,L,ang+90
    if W<3.4 or L/W>7 or A/(L*W)<.55:continue
    v=np.sort(V[s][m]);md,hi=v[A//2],v[int(A*.94)]
    if hi>13:continue
    box=np.zeros(m.shape,np.uint8);cv2.fillPoly(box,[cv2.boxPoints(((cx,cy),(L,W),ang)).round().astype(np.int32)],1)
    r1=(cv2.dilate(box,O,iterations=2)>0)&(box==0);r2=(cv2.dilate(box,O,iterations=5)>0)&(box==0)
    g=G[s][m];sg=g.sum()+1e-6;c4,s4=C4[s][m].sum()/sg,S4[s][m].sum()/sg;t=np.radians(4*ang)
    q=R[s][m]
    out.append((x0+cx,y0+cy,L,W,ang,md,hi,  A,A/(L*W),W,L/W,md,hi,v[A//10],q.mean(),np.median(q),(q<.12).mean(),(q<.2).mean(),
      np.hypot(c4,s4),c4*np.cos(t)+s4*np.sin(t),g.mean(),g.std(),V[s][r1].mean()/md,V[s][r2].mean()/md,(V[s][r2]<.5).mean(),(V[s][r1]>1.5).mean(),v.std()/md))
 return np.array(out,np.float32)
def forest(X,y,seed=1):
 f=cv2.ml.RTrees_create();f.setMaxDepth(12);f.setMinSampleCount(4);f.setTermCriteria((cv2.TERM_CRITERIA_MAX_ITER,120,0));cv2.setRNGSeed(seed)
 pr=np.array([1,max(1.,(y==0).sum()/max(1,(y==1).sum()))**.5 if 0 else 1.]);f.setPriors(pr)
 f.train(X,cv2.ml.ROW_SAMPLE,y.astype(np.int32));return f
def score(f,X):
 v=f.getVotes(X,0);v=v[1:].astype(float);return v[:,1]/v.sum(1)
def nms(c,sc,th):
 """best-scoring, largest rectangles first; drop any that overlap one already kept"""
 keep=[];o=np.argsort(-(sc+.0004*np.minimum(c[:,7],250)))
 for i in o:
  if sc[i]<th:break
  a=((float(c[i,0]),float(c[i,1])),(float(c[i,2]),float(c[i,3])),float(c[i,4]));bad=False
  for j in keep:
   if abs(c[j,0]-c[i,0])+abs(c[j,1]-c[i,1])>90:continue
   if cv2.rotatedRectangleIntersection(a,((float(c[j,0]),float(c[j,1])),(float(c[j,2]),float(c[j,3])),float(c[j,4])))[0]:bad=True;break
  if not bad:keep.append(i)
 return keep
