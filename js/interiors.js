// Procedural first-person cabins. Everything is built relative to the driver's eye: [x right, y up, f forward] in metres.
// createInterior(spec) -> {group, eye, update(state,dt,info), setNight(b), mirrors:[{mesh,kind}], dispose()}
// Static parts are merged into one mesh per surface type; colour, roughness, metalness and dial glow live in vertex data.
// Mirror planes face the driver with uv 0..1 (u left to right, v bottom to top AS SEEN); flip u in a rear camera texture for a true mirror image.
import * as THREE from 'three';

const PI=Math.PI,TAU=PI*2,{sin,cos,abs,min,max,hypot,sqrt,exp,floor,round,sign}=Math;
const clamp=(v,a,b)=>v<a?a:v>b?b:v,lerp=(a,b,t)=>a+(b-a)*t,num=(v,d)=>Number.isFinite(v)?v:d;
const smooth=(a,b,v)=>{const t=clamp((v-a)/(b-a),0,1);return t*t*(3-2*t)},bump=t=>{t=clamp(1-t*t,0,1);return t*t};
const pw=(v,e)=>sign(v)*Math.pow(abs(v),e);
const BLACK=0x16171a,CHAR=0x26282c,GREY=0x4a4d52,ALU=0xb4b8be,CHROME=0xdfe3e8,STEEL=0x7d8288,RED=0xb51a1e,CREAM=0xece2c8;

// =====================================================================================================================
// textures (made once, shared by every cabin)
// =====================================================================================================================
const TX=new Map(),memo=(k,f)=>{let v=TX.get(k);if(!v)TX.set(k,v=f());return v};
const hash=(x,y,s)=>{let h=Math.imul(x,374761393)+Math.imul(y,668265263)+Math.imul(s,1274126177)|0;h=Math.imul(h^h>>>13,1274126177);return((h^h>>>16)>>>0)/4294967296};
function vnoise(x,y,p,s){const i=floor(x),j=floor(y),f=x-i,g=y-j,u=f*f*(3-2*f),v=g*g*(3-2*g),q=(a,b)=>hash((a%p+p)%p,(b%p+p)%p,s);
 return lerp(lerp(q(i,j),q(i+1,j),u),lerp(q(i,j+1),q(i+1,j+1),u),v)}
/** distance to nearest and second nearest cell point, tiling every p cells */
const W2=[0,0];function worley(x,y,p,s){const i=floor(x),j=floor(y);let a=9,b=9;for(let k=-1;k<2;k++)for(let l=-1;l<2;l++){const m=((i+k)%p+p)%p,n=((j+l)%p+p)%p,d=hypot(i+k+hash(m,n,s)-x,j+l+hash(m,n,s+7)-y);if(d<a){b=a;a=d}else if(d<b)b=d}W2[0]=a;W2[1]=b;return W2}
const N=256;
const HEIGHT={
 leather(x,y){const w=worley(x*26/N,y*26/N,26,3),e=smooth(0,.28,w[1]-w[0]);return e*.8+vnoise(x*8/N,y*8/N,8,5)*.35+hash(x,y,9)*.06},
 grain(x,y){const w=worley(x*44/N,y*44/N,44,11),e=smooth(.05,.5,w[1]-w[0]);return e*.5+hash(x,y,2)*.1},
 fabric(x,y){const u=x*32/N*TAU/2,v=y*32/N*TAU/2,c=(floor(x*32/N)+floor(y*32/N))%2;return(c?abs(sin(u)):abs(sin(v)))*.7+hash(x,y,4)*.35},
 carbon(x,y){const k=16,i=floor(x*k/N),j=floor(y*k/N),a=((i+j)%4)<2;return a?abs(sin(x*k/N*PI))*.4:abs(sin(y*k/N*PI))*.4},
 plate(x,y){const k=6,i=floor(x*k/N),j=floor(y*k/N),u=(x*k/N-i-.5),v=(y*k/N-j-.5),s=(i+j)%2?1:-1,p=(u+v*s)*.707,q=(u-v*s)*.707;return smooth(1,.6,hypot(p/.44,q/.13))*2.2+hash(x,y,3)*.05},
 wood(x,y){return vnoise(x*4/N,y*64/N,64,3)*.12},flat(){return 0},
};
const STRENGTH={leather:1.5,grain:1.1,fabric:1.5,carbon:1.0,plate:2.4,wood:.6,flat:0};
function dataTex(d,srgb,tile){const t=new THREE.DataTexture(d,N,N,THREE.RGBAFormat);t.wrapS=t.wrapT=THREE.RepeatWrapping;t.magFilter=THREE.LinearFilter;t.minFilter=THREE.LinearMipmapLinearFilter;t.generateMipmaps=true;t.anisotropy=8;if(srgb)t.colorSpace=THREE.SRGBColorSpace;t.repeat.set(1/tile,1/tile);t.needsUpdate=true;return t}
/** normal map and a roughness map (green) from a height function; tile = metres per repeat */
const relief=(kind,tile)=>memo('n'+kind+tile,()=>{const h=new Float32Array(N*N),n=new Uint8Array(N*N*4),r=new Uint8Array(N*N*4),f=HEIGHT[kind],k=STRENGTH[kind];
 for(let y=0;y<N;y++)for(let x=0;x<N;x++)h[y*N+x]=f(x,y);
 for(let y=0;y<N;y++)for(let x=0;x<N;x++){const dx=(h[y*N+(x+1)%N]-h[y*N+(x+N-1)%N])*k,dy=(h[(y+1)%N*N+x]-h[(y+N-1)%N*N+x])*k,l=1/hypot(dx,dy,1),i=(y*N+x)*4;
  n[i]=(-dx*l*.5+.5)*255;n[i+1]=(-dy*l*.5+.5)*255;n[i+2]=(l*.5+.5)*255;n[i+3]=255;const q=clamp(1-(h[y*N+x]-.4)*.28,.6,1)*255;r[i]=r[i+1]=r[i+2]=q;r[i+3]=255}
 return{normal:dataTex(n,false,tile),rough:dataTex(r,false,tile)}});
const TARTAN={tartan:[[.13,.13,.15],[.55,.07,.08],[.75,.75,.72]],tartan2:[[.10,.14,.24],[.78,.42,.08],[.8,.78,.7]],gingham:[[.93,.92,.88],[.35,.6,.8],[.35,.6,.8]]};
/** albedo for the feature trim of a cabin */
const albedo=(kind,tile)=>memo('a'+kind,()=>{const d=new Uint8Array(N*N*4),c=[0,0,0];for(let y=0;y<N;y++)for(let x=0;x<N;x++){
  if(kind==='carbon'){const k=16,i=floor(x*k/N),j=floor(y*k/N),a=((i+j)%4)<2,s=a?.5+.5*abs(sin(x*k/N*PI)):.3+.35*abs(sin(y*k/N*PI));c[0]=c[1]=.10+.17*s;c[2]=c[0]*1.06}
  else if(kind==='wood'){const g=vnoise(x*3/N,y*7/N,21,1),l=.5+.5*sin((y/N*9+g*2.6+vnoise(x*8/N,y*24/N,24,8)*.5)*TAU),p=hash(floor(x/7),y,6)>.86?.8:1,w=(.62+.38*l)*p*(.93+.07*hash(x,y,1));c[0]=.62*w;c[1]=.33*w;c[2]=.14*w}
  else if(TARTAN[kind]){const[p,q,s]=TARTAN[kind],band=t=>{t=t/N*2%1;return t<.36?1:t>.66&&t<.70?2:0},a=band(x),b=band(y),A=a===1?q:a?s:p,B=b===1?q:b?s:p,o=(x+y)%4<2;for(let i=0;i<3;i++)c[i]=(kind==='gingham'?(A[i]+B[i])/2:lerp(A[i],B[i],o?.75:.25))*(.92+.08*hash(x,y,i))}
  else{const g=kind==='card'?.86+.1*vnoise(x*4/N,y*90/N,90,2):.86+.1*vnoise(x*2/N,y*128/N,128,2);c[0]=c[1]=c[2]=g}
  const i=(y*N+x)*4;d[i]=c[0]*255;d[i+1]=c[1]*255;d[i+2]=c[2]*255;d[i+3]=255}
 return dataTex(d,true,tile)});
const SPECIAL={carbon:['carbon',.055,1],wood:['wood',.34,1],tartan:['fabric',.16,0],tartan2:['fabric',.16,0],gingham:['fabric',.12,0],plate:['plate',.12,0],brushed:['flat',.3,0],card:['flat',.3,0]};
function canvas(w,h){const c=document.createElement('canvas');c.width=w;c.height=h;return c}
const cabinEnv=()=>memo('env',()=>{const c=canvas(256,128),g=c.getContext('2d'),s=g.createLinearGradient(0,0,0,128);
 [[0,'#5d6b7c'],[.3,'#a9bccd'],[.47,'#f3e6cc'],[.52,'#6d6a5b'],[.7,'#2a2926'],[1,'#121212']].forEach(([o,k])=>s.addColorStop(o,k));g.fillStyle=s;g.fillRect(0,0,256,128);
 g.fillStyle='#17181a';for(const x of[20,84,148,212])g.fillRect(x,20,10,50);g.fillRect(0,0,256,14);g.fillStyle='#fffaf0';g.fillRect(100,40,16,10);
 const t=new THREE.CanvasTexture(c);t.mapping=THREE.EquirectangularReflectionMapping;t.colorSpace=THREE.SRGBColorSpace;return t});

// =====================================================================================================================
// geometry helpers. Every helper returns an indexed geometry whose uv is in metres.
// =====================================================================================================================
const v3=p=>new THREE.Vector3(p[0],p[1],-p[2]);
/** parametric grid. fn(u,v)->[x,y,f]. cu/cv: closed in u/v. col(u,v)->hex gives per-vertex colour */
function surf(nu,nv,fn,{cu,cv,col}={}){const w=nu+1,h=nv+1,P=new Float32Array(w*h*3),U=new Float32Array(w*h*2),I=[],C=col&&new Float32Array(w*h*3),k=new THREE.Color();
 for(let j=0;j<h;j++)for(let i=0;i<w;i++){const p=fn(i/nu,j/nv),o=(j*w+i)*3;P[o]=p[0];P[o+1]=p[1];P[o+2]=-p[2];if(col){k.set(col(i/nu,j/nv));C[o]=k.r;C[o+1]=k.g;C[o+2]=k.b}}
 const len=(a,b)=>hypot(P[a]-P[b],P[a+1]-P[b+1],P[a+2]-P[b+2]);let s=0;
 for(let i=0;i<w;i++){if(i){let l=0;for(let j=0;j<h;j++)l+=len((j*w+i)*3,(j*w+i-1)*3);s+=l/h}for(let j=0;j<h;j++)U[(j*w+i)*2]=s}s=0;
 for(let j=0;j<h;j++){if(j){let l=0;for(let i=0;i<w;i++)l+=len((j*w+i)*3,((j-1)*w+i)*3);s+=l/w}for(let i=0;i<w;i++)U[(j*w+i)*2+1]=s}
 for(let j=0;j<nv;j++)for(let i=0;i<nu;i++){const a=j*w+i,b=a+1,c=a+w,d=c+1;I.push(a,b,d,a,d,c)}
 const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.BufferAttribute(P,3));g.setAttribute('uv',new THREE.BufferAttribute(U,2));if(C)g.setAttribute('color',new THREE.BufferAttribute(C,3));g.setIndex(I);g.computeVertexNormals();
 const n=g.attributes.normal.array,join=(a,b)=>{a*=3;b*=3;let x=n[a]+n[b],y=n[a+1]+n[b+1],z=n[a+2]+n[b+2],l=hypot(x,y,z)||1;n[a]=n[b]=x/l;n[a+1]=n[b+1]=y/l;n[a+2]=n[b+2]=z/l};
 if(cu)for(let j=0;j<h;j++)join(j*w,j*w+nu);if(cv)for(let i=0;i<w;i++)join(i,nv*w+i);return g}
/** box with rounded edges; q=3 is cheap, 5 gives extra vertices for the baked shading */
function rb(w,h,d,r=.01,q=3){const g=new THREE.BoxGeometry(w,h,d,q,q,q),p=g.attributes.position.array,n=g.attributes.normal.array,u=g.attributes.uv.array,H=[w/2,h/2,d/2],S=[w,h,d],c=[0,0,0],e=[0,0,0],f=(q+1)*(q+1);r=min(r,w/2,h/2,d/2);
 for(let i=0;i<p.length;i+=3){for(let k=0;k<3;k++){const s=round((p[i+k]/S[k]+.5)*q),I=H[k]-r;let v=s===0?-H[k]:s===q?H[k]:lerp(-I,I,(s-1)/max(1,q-2));if(abs(p[i+k])>=H[k]-1e-7)v=sign(p[i+k])*H[k];c[k]=clamp(v,-I,I);e[k]=v-c[k]}
  const l=hypot(...e)||1;for(let k=0;k<3;k++){n[i+k]=e[k]/l;p[i+k]=c[k]+e[k]/l*r}const s=floor(i/3/f),j=i/3*2;u[j]=s<2?p[i+2]:p[i];u[j+1]=s===2||s===3?p[i+2]:p[i+1]}return g}
const bx=(w,h,d)=>{const g=new THREE.BoxGeometry(w,h,d);return g};
/** round tube through points; r number or fn(u,angle); sq=[a,b] squashes the section, closed joins the ends */
function tube(pts,r,nu=16,nv=8,{closed,sq=[1,1],up=[0,1,0],col}={}){const V=pts.map(v3),cu=V.length>2?new THREE.CatmullRomCurve3(V,!!closed,'centripetal'):null,rf=typeof r==='function'?r:()=>r,at=u=>cu?cu.getPoint(closed?u%1:clamp(u,0,1)):V[0].clone().lerp(V[1],clamp(u,0,1));
 const ring=[],U=new THREE.Vector3(up[0],up[1],-up[2]);for(let i=0;i<=nu;i++){const u=i/nu,p=at(u),t=(closed?at((u+.001)%1).sub(at((u-.001+1)%1)):at(min(1,u+.001)).sub(at(max(0,u-.001)))).normalize();const n=U.clone().addScaledVector(t,-U.dot(t));if(n.lengthSq()<1e-3)n.set(1,0,0).addScaledVector(t,-t.x);n.normalize();U.copy(n);ring.push([p,n,t.clone().cross(n)])}
 const cap=closed?0:1,tot=nu+2*cap;return surf(nv,tot,(a,v)=>{const k=round(v*tot),i=clamp(k-cap,0,nu),e=cap&&(k===0||k===tot)?0:1,[p,n,b]=ring[i],A=a*TAU,R=rf(i/nu,A)*e,c=cos(A)*R*sq[0],s=sin(A)*R*sq[1];return[p.x+n.x*c+b.x*s,p.y+n.y*c+b.y*s,-(p.z+n.z*c+b.z*s)]},{cu:1,cv:closed,col})}
/** lathe about the axis that points at the driver (+z); profile [[radius,z],...] */
function lathe(pr,seg=20){const g=new THREE.LatheGeometry(pr.map(p=>new THREE.Vector2(max(p[0],1e-5),p[1])),seg);g.rotateX(PI/2);const u=g.attributes.uv.array,R=max(...pr.map(p=>p[0]));for(let i=0;i<u.length;i+=2){u[i]*=TAU*R;u[i+1]*=R*2}return g}
const ball=(r,a=10,b=8)=>{const g=new THREE.SphereGeometry(r,a,b),u=g.attributes.uv.array;for(let i=0;i<u.length;i+=2){u[i]*=r*6;u[i+1]*=r*3}return g};
const rrect=(w,h,r,S=THREE.Shape)=>{const s=new S(),x=w/2,y=h/2;r=min(r,x,y);s.moveTo(-x+r,-y);s.lineTo(x-r,-y);s.absarc(x-r,-y+r,r,-PI/2,0);s.lineTo(x,y-r);s.absarc(x-r,y-r,r,0,PI/2);s.lineTo(-x+r,y);s.absarc(-x+r,y-r,r,PI/2,PI);s.lineTo(-x,-y+r);s.absarc(-x+r,-y+r,r,PI,PI*1.5);return s};
/** bevelled plate in the xy plane, centred on z */
function ext(shape,d,bev=.003,seg=3,bs=2){const b=min(bev,d/2-1e-4),g=new THREE.ExtrudeGeometry(shape,{depth:d-2*b,bevelThickness:b,bevelSize:b,bevelOffset:-b,bevelSegments:bs,curveSegments:seg}).translate(0,0,-(d-2*b)/2);const n=g.attributes.position.count,I=new Array(n);for(let i=0;i<n;i++)I[i]=i;g.setIndex(I);g.clearGroups();return g}
const frameRing=(w,h,r,t,d)=>{const s=rrect(w,h,r);s.holes.push(rrect(w-2*t,h-2*t,max(.001,r-t),THREE.Path));const g=new THREE.ExtrudeGeometry(s,{depth:d,bevelEnabled:false,curveSegments:3}).translate(0,0,-d/2),n=g.attributes.position.count;g.setIndex([...Array(n).keys()]);g.clearGroups();return g};
/** place: rotate (x then y then z axes, YXZ order) and move */
const EU=new THREE.Euler(),QT=new THREE.Quaternion(),ONE=new THREE.Vector3(1,1,1);
const mat=(x,y,f,rx=0,ry=0,rz=0)=>new THREE.Matrix4().compose(new THREE.Vector3(x,y,-f),QT.setFromEuler(EU.set(rx,ry,rz,'YXZ')),ONE);
const put=(g,x,y,f,rx=0,ry=0,rz=0)=>g.applyMatrix4(mat(x,y,f,rx,ry,rz));
const mirrored=g=>{for(const k of['position','normal']){const a=g.attributes[k].array;for(let i=0;i<a.length;i+=3)a[i]=-a[i]}const I=g.index.array;for(let i=0;i<I.length;i+=3){const t=I[i];I[i]=I[i+1];I[i+1]=t}return g};
/** row of little thread dashes along a curve fn(t)->[x,y,f] */
function stitch(fn,n,len=.0055,w=.0011){const P=[],I=[],a=new THREE.Vector3(),b=new THREE.Vector3(),s=new THREE.Vector3(),t=new THREE.Vector3(),q=new THREE.Vector3();
 for(let i=0;i<n;i++){a.copy(v3(fn(i/n)));b.copy(v3(fn((i+.5)/n)));t.copy(b).sub(a);if(t.lengthSq()<1e-10)continue;t.setLength(len/2);q.copy(a).negate().normalize();s.crossVectors(t,q).setLength(w);const o=P.length/3;
  for(const[k,m]of[[-1,0],[0,1],[1,0],[0,-1]])P.push(a.x+t.x*k+s.x*m+q.x*w,a.y+t.y*k+s.y*m+q.y*w,a.z+t.z*k+s.z*m+q.z*w);I.push(o,o+1,o+2,o,o+2,o+3)}
 const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(P,3));g.setAttribute('uv',new THREE.Float32BufferAttribute(new Float32Array(P.length/3*2),2));g.setIndex(I);g.computeVertexNormals();return g}

// =====================================================================================================================
// builder: collects parts per surface, bakes shading, merges
// =====================================================================================================================
// default [colour, roughness, metalness] per bucket
const BASE={needle:[0xff5a2a,.4,0],hard:[BLACK,.45,0],grain:[CHAR,.78,0],leather:[BLACK,.62,0],fabric:[GREY,.95,0],special:[0xffffff,.45,0],atlas:[0xffffff,.5,0],dyn:[0xffffff,.25,0],glass:[0xffffff,.06,0]};
class Kit{
 constructor(){this.parts=[];this.stack=[];this.glow=null}
 /** add geometry to a bucket: colour, roughness, metalness, alpha (glass only) */
 add(k,g,c,r,m,a=1){for(let i=this.stack.length-1;i>=0;i--)g.applyMatrix4(this.stack[i]);const b=BASE[k];this.parts.push({k,g,c:c??b[0],r:r??b[1],m:m??b[2],a});return g}
 in(x,y,f,rx,ry,rz,fn){this.stack.push(mat(x,y,f,rx,ry,rz));fn();this.stack.pop()}
 chrome(g,c=CHROME,r=.16){return this.add('hard',g,c,r,1)}
 metal(g,c=ALU,r=.38){return this.add('hard',g,c,r,.9)}
 /** matrix of the current frame */
 get M(){const m=new THREE.Matrix4();for(const s of this.stack)m.multiply(s);return m}
 shade(){ // ambient occlusion: voxelise every solid part, then march a few steps from each vertex
  const S=.03,X=80,Y=64,Z=88,ox=-1.45,oy=-1.25,oz=-1.45,vox=new Uint8Array(X*Y*Z),a=new THREE.Vector3(),b=new THREE.Vector3(),c=new THREE.Vector3();
  const cell=(x,y,z)=>{const i=floor((x-ox)/S),j=floor((y-oy)/S),k=floor((z-oz)/S);return i<0||j<0||k<0||i>=X||j>=Y||k>=Z?-1:(k*Y+j)*X+i};
  for(const p of this.parts){if(p.k==='glass')continue;const P=p.g.attributes.position,I=p.g.index.array;for(let i=0;i<I.length;i+=3){a.fromBufferAttribute(P,I[i]);b.fromBufferAttribute(P,I[i+1]).sub(a);c.fromBufferAttribute(P,I[i+2]).sub(a);
   const n=min(60,Math.ceil(max(b.length(),c.length())/(S*.7)));for(let u=0;u<=n;u++)for(let v=0;v<=n-u;v++){const s=n?u/n:0,t=n?v/n:0,q=cell(a.x+b.x*s+c.x*t,a.y+b.y*s+c.y*t,a.z+b.z*s+c.z*t);if(q>=0)vox[q]=1}}}
  const D=[];for(let x=-1;x<2;x++)for(let y=-1;y<2;y++)for(let z=-1;z<2;z++)if(x||y||z){const l=hypot(x,y,z);D.push([x/l,y/l,z/l])}
  const steps=[.05,.09,.15,.23,.34];
  for(const p of this.parts){const P=p.g.attributes.position.array,n=p.g.attributes.normal.array,A=p.ao=new Float32Array(P.length/3);if(p.k==='glass'||p.k==='dyn'){A.fill(1);continue}
   for(let i=0;i<P.length;i+=3){let nx=n[i],ny=n[i+1],nz=n[i+2];const x=P[i],y=P[i+1],z=P[i+2];if(nx*x+ny*y+nz*z>0){nx=-nx;ny=-ny;nz=-nz}let o=0,w=0;
    for(const d of D){const k=d[0]*nx+d[1]*ny+d[2]*nz;if(k<.2)continue;w+=k;for(let s=0;s<5;s++){const t=steps[s],q=cell(x+nx*.035+d[0]*t,y+ny*.035+d[1]*t,z+nz*.035+d[2]*t);if(q>=0&&vox[q]){o+=k*(1-s*.17);break}}}
    A[i/3]=clamp(1.06-.82*(w?o/w:0),.2,1)*lerp(.55,1,smooth(-1,-.35,y))}}
 }
 /** merge into meshes, one per bucket, added to parent */
 build(parent,mats){const by=new Map();for(const p of this.parts){if(!by.has(p.k))by.set(p.k,[]);by.get(p.k).push(p)}const col=new THREE.Color(),out={},G=this.glow;
  for(const[k,list]of by){let nv=0,ni=0;for(const p of list){nv+=p.g.attributes.position.count;ni+=p.g.index.count}const cs=k==='glass'?4:3,P=new Float32Array(nv*3),Nn=new Float32Array(nv*3),U=new Float32Array(nv*2),C=new Float32Array(nv*cs),R=new Float32Array(nv*3),I=new (nv>65535?Uint32Array:Uint16Array)(ni);let v=0,i=0;
   for(const p of list){const a=p.g.attributes,n=a.position.count,ix=p.g.index.array,vc=a.color&&a.color.array;P.set(a.position.array,v*3);Nn.set(a.normal.array,v*3);U.set(a.uv.array,v*2);col.set(p.c);
    for(let j=0;j<n;j++){const o=v+j,s=p.ao?p.ao[j]:1;C[o*cs]=(vc?vc[j*3]:col.r)*s;C[o*cs+1]=(vc?vc[j*3+1]:col.g)*s;C[o*cs+2]=(vc?vc[j*3+2]:col.b)*s;if(cs===4)C[o*4+3]=p.a;R[o*3]=p.r;R[o*3+1]=p.m;if(G){const d=hypot(P[o*3]-G[0],P[o*3+1]-G[1],P[o*3+2]+G[2]);R[o*3+2]=1/(1+d*d*70)}}
    for(let j=0;j<ix.length;j++)I[i+j]=ix[j]+v;v+=n;i+=ix.length;p.g.dispose()}
   const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.BufferAttribute(P,3));g.setAttribute('normal',new THREE.BufferAttribute(Nn,3));g.setAttribute('uv',new THREE.BufferAttribute(U,2));g.setAttribute('color',new THREE.BufferAttribute(C,cs));g.setAttribute('aRM',new THREE.BufferAttribute(R,3));g.setIndex(new THREE.BufferAttribute(I,1));
   const m=new THREE.Mesh(g,mats[k]);m.name=k;m.frustumCulled=false;if(k==='glass'){m.renderOrder=5;m.raycast=()=>{}}parent.add(m);out[k]=m}
  this.parts.length=0;return out}
}
/** single-geometry version for moving parts */
function part(fn,mats,k='hard'){const kit=new Kit();fn(kit);const g=new THREE.Group();return kit.build(g,mats)[k]}

// =====================================================================================================================
// materials
// =====================================================================================================================
function makeMaterials(special,uni,own){const env=cabinEnv();
 const hook=m=>{m.onBeforeCompile=s=>{s.uniforms.uGlow=uni.glow;s.uniforms.uGlowCol=uni.glowCol;
   s.vertexShader='attribute vec3 aRM;\nvarying vec3 vRM;\n'+s.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nvRM=aRM;');
   s.fragmentShader='varying vec3 vRM;\nuniform float uGlow;\nuniform vec3 uGlowCol;\n'+s.fragmentShader.replace('#include <metalnessmap_fragment>','#include <metalnessmap_fragment>\nroughnessFactor*=vRM.x;metalnessFactor*=vRM.y;').replace('#include <emissivemap_fragment>','#include <emissivemap_fragment>\ntotalEmissiveRadiance+=(diffuseColor.rgb+0.02)*uGlowCol*(uGlow*vRM.z);')};
  m.customProgramCacheKey=()=>'cabin-rm';own.push(m);return m};
 const std=(o,T=THREE.MeshStandardMaterial)=>hook(new T({vertexColors:true,roughness:1,metalness:1,envMap:env,envMapIntensity:.7,side:THREE.DoubleSide,...o}));
 const rel=(k,t,s)=>{const r=relief(k,t);return{normalMap:r.normal,roughnessMap:r.rough,normalScale:new THREE.Vector2(s,s)}},[rk,tile,coat]=SPECIAL[special];
 return{hard:std({}),grain:std(rel('grain',.075,.55)),leather:std(rel('leather',.09,.6)),fabric:std(rel('fabric',.045,.7)),
  special:std({...rel(rk,tile,coat?.35:.8),map:albedo(special,tile),...(coat?{clearcoat:1,clearcoatRoughness:.08}:{})},coat?THREE.MeshPhysicalMaterial:THREE.MeshStandardMaterial),
  glass:std({transparent:true,depthWrite:false,metalness:0,envMapIntensity:.25}),needle:std({emissive:0xff5a1c,emissiveIntensity:.25})}}

// =====================================================================================================================
// printed atlas (dials, labels) and live display canvas
// =====================================================================================================================
const AT=1024,SLOT={d0:[0,0,384,384],d1:[384,0,384,384],s0:[768,0,256,256],s1:[768,256,256,256],s2:[0,384,256,256],s3:[256,384,256,256],sticker:[512,384,256,128],radio:[512,512,512,176],buttons:[512,688,512,96],switches:[512,784,512,112],climate:[512,896,512,128],notes:[0,640,320,384],emblem:[320,640,192,192],plaque:[320,832,192,96],map:[320,928,192,96]};
const DY=512,DSLOT={main:[0,0,512,320],warn:[0,320,512,64],leds:[0,384,512,64],strip:[0,448,512,64]};
function remap(g,s,size){const u=g.attributes.uv.array,p=2;for(let i=0;i<u.length;i+=2){u[i]=(s[0]+p+u[i]*(s[2]-2*p))/size;u[i+1]=1-(s[1]+p+(1-u[i+1])*(s[3]-2*p))/size}return g}
const label=(w,h,s)=>remap(new THREE.PlaneGeometry(w,h),SLOT[s],AT),live=(w,h,s)=>remap(new THREE.PlaneGeometry(w,h),DSLOT[s],DY),face=(r,s)=>remap(new THREE.CircleGeometry(r,36),SLOT[s],AT);
const F=(px,w='bold')=>`${w} ${px}px Arial, sans-serif`;
function txt(g,s,x,y,px,c,al='center',w){g.font=F(px,w);g.textAlign=al;g.textBaseline='middle';g.fillStyle=c;g.fillText(s,x,y)}
function boxf(g,x,y,w,h,r,c,st,lw=2){g.beginPath();g.moveTo(x+r,y);g.arcTo(x+w,y,x+w,y+h,r);g.arcTo(x+w,y+h,x,y+h,r);g.arcTo(x,y+h,x,y,r);g.arcTo(x,y,x+w,y,r);g.closePath();if(c){g.fillStyle=c;g.fill()}if(st){g.strokeStyle=st;g.lineWidth=lw;g.stroke()}}
const RAD=PI/180;
function drawDial(g,slot,d,st){const[x,y,s]=SLOT[slot],R=s/2,cx=x+R,cy=y+R,{a0,a1,max:mx,step,sub=2,red,name,unit}=d,at=v=>(lerp(a0,a1,v)-90)*RAD;
 g.fillStyle=st.face;g.fillRect(x,y,s,s);g.lineCap='butt';
 g.strokeStyle=st.rim;g.lineWidth=s*.012;g.beginPath();g.arc(cx,cy,R*.955,0,TAU);g.stroke();
 if(red!=null){g.strokeStyle=st.red;g.lineWidth=s*.035;g.beginPath();g.arc(cx,cy,R*.88,at(red),at(1));g.stroke()}
 const n=round(mx/step),tk=(v,l,w,c)=>{const a=at(v),r=R*.92;g.strokeStyle=c;g.lineWidth=w;g.beginPath();g.moveTo(cx+cos(a)*r,cy+sin(a)*r);g.lineTo(cx+cos(a)*(r-l),cy+sin(a)*(r-l));g.stroke()};
 for(let i=0;i<=n*sub;i++){const v=i/(n*sub),big=i%sub===0;tk(v,R*(big?.15:.08),s*(big?.013:.007),red!=null&&v>=red-1e-6?st.red:st.ink)}
 const big=s>300;if(d.words)d.words.forEach((t,i)=>{const a=at(i/(d.words.length-1));txt(g,t,cx+cos(a)*R*.62,cy+sin(a)*R*.62,s*.13,st.ink)});
 else for(let i=0;i<=n;i++){const a=at(i/n);if(big&&n>12&&i%2)continue;txt(g,String(round(i*step*10)/10),cx+cos(a)*R*.62,cy+sin(a)*R*.62,s*(big?.075:.11),red!=null&&i/n>red+.001?st.red:st.ink)}
 txt(g,name,cx,cy+R*(big?.42:.5),s*(big?.06:.1),st.ink2);if(unit)txt(g,unit,cx,cy+R*.57,s*.04,st.ink2,'center','normal')}
const DIALS={classic:{face:'#0d0e0c',ink:'#efe6c8',ink2:'#cfc6a6',rim:'#4d4a3e',red:'#c8372a'},sport:{face:'#0b0c0f',ink:'#f4f6f8',ink2:'#aeb6c0',rim:'#33383f',red:'#ff3b2f'},white:{face:'#e9ebe8',ink:'#15171a',ink2:'#33383f',rim:'#777',red:'#d3201c'},cream:{face:'#f3ead0',ink:'#2b2a26',ink2:'#5a7f9c',rim:'#b9ab86',red:'#c23a2c'},amber:{face:'#0d0b09',ink:'#ffb44a',ink2:'#d48a2c',rim:'#3b3024',red:'#ff4a2a'}};
function icon(g,k,x,y,s,c){g.strokeStyle=g.fillStyle=c;g.lineWidth=s*.09;const L=(...p)=>{g.beginPath();g.moveTo(x+p[0]*s,y+p[1]*s);for(let i=2;i<p.length;i+=2)g.lineTo(x+p[i]*s,y+p[i+1]*s);g.stroke()},A=(cx,cy,r,a=0,b=TAU)=>{g.beginPath();g.arc(x+cx*s,y+cy*s,r*s,a,b);g.stroke()};
 if(k==='brake'){A(0,0,.3);A(0,0,.45,-.6,.6);A(0,0,.45,PI-.6,PI+.6);txt(g,'!',x,y,s*.45,c)}
 else if(k==='oil'){L(-.45,-.05,-.2,-.05,-.2,.25,.2,.25,.45,-.15);L(-.2,-.05,.15,-.05);A(.46,.12,.04)}
 else if(k==='batt'){L(-.4,-.2,.4,-.2,.4,.28,-.4,.28,-.4,-.2);L(-.25,-.2,-.25,-.32);L(.25,-.2,.25,-.32);L(-.28,.04,-.1,.04);L(.1,.04,.28,.04)}
 else if(k==='engine'){L(-.3,-.15,-.1,-.15,-.1,-.28,.12,-.28,.12,-.15,.28,-.15,.28,.25,-.3,.25,-.3,-.15);L(-.45,.05,-.3,.05)}
 else if(k==='beam'){g.beginPath();g.arc(x-.05*s,y,.3*s,PI/2,PI*1.5);g.fill();for(const i of[-.2,0,.2])L(.1,i,.45,i)}
 else if(k==='wiper'){A(0,.35,.5,-PI*.85,-PI*.15);L(0,.32,.25,-.12)}
 else if(k==='fuel'){L(-.28,.32,-.28,-.3,.1,-.3,.1,.32,-.28,.32);L(.1,-.05,.28,-.05,.28,.2);L(-.2,-.08,.02,-.08)}
 else if(k==='fan'){for(let i=0;i<3;i++)A(cos(i*2.09)*.2,sin(i*2.09)*.2,.18);}
 else if(k==='flash'){L(0,-.35,.38,.28,-.38,.28,0,-.35)}
 else txt(g,k,x,y,s*.42,c)}
function drawAtlas(g,c){const st=DIALS[c.dials];g.fillStyle='#0c0d0f';g.fillRect(0,0,AT,AT);for(const d of c.gauges)drawDial(g,d.slot,d,st);
 let[x,y,w,h]=SLOT.radio;boxf(g,x+2,y+2,w-4,h-4,14,'#101216','#2b3036',3);const old=c.radio==='old',ink=old?'#f0d9a0':'#8fd0ff';
 if(old){boxf(g,x+110,y+34,292,74,6,'#1f1a10','#a99a72',3);for(let i=0;i<13;i++){g.fillStyle=ink;g.fillRect(x+128+i*21,y+44,2,i%3?10:18)}['55','60','70','90','120','160'].forEach((t,i)=>txt(g,t,x+134+i*49,y+76,17,ink));g.fillStyle='#e2442c';g.fillRect(x+262,y+38,4,66);for(let i=0;i<5;i++)boxf(g,x+116+i*58,y+122,48,30,5,'#d8d2c0','#6b675b')}
 else{boxf(g,x+100,y+16,312,104,8,'#07131d','#1d3a4e',2);txt(g,'VILLAGE FM',x+116,y+44,26,ink,'left');txt(g,'97.4',x+398,y+44,30,ink,'right');txt(g,'Traffic: tractor, Crazies Hill',x+116,y+76,18,'#5d9cc2','left','normal');for(let i=0;i<24;i++){g.fillStyle=i<18?'#2f7fae':'#123247';g.fillRect(x+116+i*12,y+110-6-8*abs(sin(i*1.3)),8,6+8*abs(sin(i*1.3)))}for(let i=0;i<6;i++){boxf(g,x+102+i*52,y+130,46,30,5,'#23272d','#3b4149');txt(g,String(i+1),x+125+i*52,y+145,16,'#c9d2da')}}
 [x,y,w,h]=SLOT.buttons;g.fillStyle='#14161a';g.fillRect(x,y,w,h);['fan','flash','beam','AC','fuel'].forEach((k,i)=>{boxf(g,x+8+i*101,y+10,92,76,10,k==='flash'?'#7c1512':'#24282e','#3f454d',3);icon(g,k,x+54+i*101,y+46,48,k==='flash'?'#ffd9d0':'#d6dde3');g.fillStyle=i%2?'#ffb13a':'#30343a';g.fillRect(x+44+i*101,y+76,20,4)});
 [x,y,w,h]=SLOT.switches;g.fillStyle='#17191c';g.fillRect(x,y,w,h);c.switches.forEach((k,i)=>{const n=c.switches.length,X=x+(i+.5)*w/n;boxf(g,X-w/n/2+5,y+6,w/n-10,30,4,i%4===0?'#b8241c':'#ece9dd');txt(g,k,X,y+22,min(20,150/n*1.05),i%4===0?'#fff':'#16181a')});
 [x,y,w,h]=SLOT.climate;g.fillStyle='#14161a';g.fillRect(x,y,w,h);for(let k=0;k<3;k++){const X=x+88+k*168,Y=y+70;for(let i=0;i<9;i++){const a=(-220+i*32.5)*RAD;g.strokeStyle=k===0?`rgb(${60+i*22},90,${250-i*24})`:'#cfd6dc';g.lineWidth=k===1?2+i:5;g.beginPath();g.moveTo(X+cos(a)*50,Y+sin(a)*50);g.lineTo(X+cos(a)*60,Y+sin(a)*60);g.stroke()}}
 [x,y,w,h]=SLOT.notes;g.fillStyle='#f3efdf';g.fillRect(x,y,w,h);g.strokeStyle='#a9c3d6';g.lineWidth=1.5;for(let i=1;i<9;i++){g.beginPath();g.moveTo(x+8,y+i*42);g.lineTo(x+w-8,y+i*42);g.stroke()}g.fillStyle='#c33';g.fillRect(x+40,y,2,h);
 c.notes.forEach((t,i)=>txt(g,t,x+52,y+26+i*42,i?25:22,i?(i%3===0?'#b3261e':'#1b2a52'):'#333','left',i?'bold':'normal'));
 [x,y,w,h]=SLOT.emblem;g.fillStyle=c.hub||'#1b1d21';g.fillRect(x,y,w,h);g.strokeStyle='#cfd4da';g.lineWidth=8;g.beginPath();g.arc(x+96,y+96,82,0,TAU);g.stroke();g.beginPath();g.moveTo(x+42,y+70);g.lineTo(x+96,y+140);g.lineTo(x+150,y+70);g.stroke();txt(g,'VR',x+96,y+72,44,'#cfd4da');
 [x,y,w,h]=SLOT.plaque;boxf(g,x+3,y+3,w-6,h-6,8,c.plaqueBg||'#b9a25a','#5b4d22',3);txt(g,c.plaque,x+96,y+36,min(30,300/c.plaque.length),'#1d1a12');txt(g,'CRAZIES HILL WORKS',x+96,y+68,14,'#1d1a12');
 [x,y,w,h]=SLOT.map;g.fillStyle='#dfe8cf';g.fillRect(x,y,w,h);g.lineWidth=9;g.strokeStyle='#fff';g.beginPath();g.moveTo(x+10,y+90);g.lineTo(x+70,y+50);g.lineTo(x+110,y+58);g.lineTo(x+180,y+10);g.stroke();g.lineWidth=5;g.strokeStyle='#2f6fe0';g.beginPath();g.moveTo(x+40,y+70);g.lineTo(x+70,y+50);g.lineTo(x+110,y+58);g.stroke();txt(g,'200 yds',x+150,y+78,18,'#24405f');
 [x,y,w,h]=SLOT.sticker;boxf(g,x+3,y+3,w-6,h-6,12,c.sticker[1],'#111',4);txt(g,c.sticker[0],x+w/2,y+h/2,min(56,400/c.sticker[0].length),c.sticker[2])}
const mmss=t=>{t=max(0,t);const m=floor(t/60),s=floor(t%60);return m+':'+(s<10?'0':'')+s};
const gearName=g=>g<0?'R':g===0?'N':String(g);
/** redraws the live canvas. d: {gear,mph,rpm,lap,laps,pos,total,time,warn,mode} */
function drawLive(g,d){g.fillStyle='#050607';g.fillRect(0,0,DY,DY);const red=d.rpm>.86,race=d.mode==='race';
 if(race||d.mode==='f1'){g.fillStyle='#0a0f14';g.fillRect(0,0,512,320);const n=24,on=round(d.rpm*n);for(let i=0;i<n;i++){g.fillStyle=i<on?(i>20?'#ff2d2d':i>15?'#ffc62e':'#29e06a'):'#16212a';g.fillRect(10+i*20.6,10,17,i<16?26:34)}
  boxf(g,186,58,140,176,12,red?'#c81e1e':'#101a22','#33505f',4);txt(g,gearName(d.gear),256,150,168,'#fff');
  txt(g,String(d.mph),94,112,78,'#eaf6ff');txt(g,'MPH',94,164,22,'#7fa6ba');txt(g,mmss(d.time),420,100,52,'#ffe14d');txt(g,'LAP TIME',420,138,20,'#7fa6ba');
  txt(g,'L '+d.lap+'/'+d.laps,420,186,40,'#eaf6ff');txt(g,'P'+d.pos,94,212,50,'#5fe3ff');txt(g,d.clock||'',420,224,30,'#7fa6ba');
  const c=[['WATER',String(78+round(d.temp*20))],['OIL',String(88+round(d.temp*22))],['FUEL',String(round(d.fuel*100))+'%'],['BOOST',String(round(d.boost*100))]];for(let i=0;i<4;i++){boxf(g,8+i*126,246,118,66,8,'#0f1a22','#24404e',2);txt(g,c[i][0],67+i*126,262,17,'#7fa6ba');txt(g,c[i][1],67+i*126,290,32,i===3&&d.boost>.9?'#ffc62e':'#eaf6ff')}
 }else{const ink=d.mode==='amber'?'#ffab3d':d.mode==='green'?'#8dffb0':'#dcefff',bg=d.mode==='amber'?'#1c1004':d.mode==='green'?'#06180c':'#0a1420';g.fillStyle=bg;g.fillRect(0,0,512,320);txt(g,gearName(d.gear),130,140,220,red?'#ff5040':ink);txt(g,String(d.mph),370,90,110,ink);txt(g,'mph',370,158,32,ink);txt(g,d.clock||'',370,208,50,ink);g.fillStyle=ink;g.fillRect(20,236,472,3);txt(g,mmss(d.time),24,280,52,ink,'left');txt(g,'LAP '+d.lap,490,280,46,ink,'right')}
 for(let i=0;i<8;i++)icon(g,WARN[i],77+i*51,352,40,d.warn>>i&1?WCOL[i]:'#1c1e21');
 for(const s of[-1,1]){const x=256+s*230;g.fillStyle=d.warn>>(s<0?8:9)&1?'#3dff6e':'#1c2a20';g.beginPath();g.moveTo(x+s*22,352);g.lineTo(x-s*2,328);g.lineTo(x-s*2,342);g.lineTo(x-s*20,342);g.lineTo(x-s*20,362);g.lineTo(x-s*2,362);g.lineTo(x-s*2,376);g.fill()}
 const n=15,on=round(clamp((d.rpm-.35)/.55,0,1)*n);for(let i=0;i<n;i++){const l=i<on&&!(red&&d.blink),c=i<5?'#1fe05a':i<10?'#ff3030':'#6a5bff';g.fillStyle='#0a0b0d';g.beginPath();g.arc(17+i*34,416,15,0,TAU);g.fill();g.fillStyle=l?c:'#23262b';g.beginPath();g.arc(17+i*34,416,12,0,TAU);g.fill();if(l){g.fillStyle='#fff';g.beginPath();g.arc(17+i*34,414,5,0,TAU);g.fill()}}
 g.fillStyle='#07120a';g.fillRect(0,448,512,64);txt(g,'P'+d.pos+'/'+d.total,14,481,40,'#9dffb6','left');txt(g,mmss(d.time),256,481,44,'#9dffb6');txt(g,'L'+d.lap,498,481,40,'#9dffb6','right')}
const WARN=['brake','oil','batt','engine','beam','wiper','fuel','flash'],WCOL=['#ff3a2a','#ff3a2a','#ff3a2a','#ffb02a','#3fa0ff','#4be07a','#ffb02a','#ffb02a'];

// =====================================================================================================================
// parts
// =====================================================================================================================
/** air vent facing the driver, centred on the current frame */
function vent(k,w,h,trim=CHAR,round_=false){if(round_){const r=w/2;k.add('hard',lathe([[r,-.012],[r+.004,.002],[r+.001,.007],[r-.006,.007],[r-.009,-.004]],24),trim,.25,trim===CHROME?1:0);k.add('hard',new THREE.CircleGeometry(r-.004,20).translate(0,0,-.012),0x050506,.9);for(const y of[-.45,0,.45])k.add('hard',put(bx(2*r*sqrt(1-y*y)*.86,.0022,.012),0,y*r,.003,-.35),CHAR,.5);k.add('hard',lathe([[0,.007],[.005,.006],[.006,0]],10),trim,.3,trim===CHROME?1:0);return}
 k.add('hard',frameRing(w,h,.009,.0055,.014),trim,.4,trim===CHROME?1:0);k.add('hard',bx(w-.008,h-.008,.002).translate(0,0,-.012),0x040405,.95);const n=max(3,round(h/.012));for(let i=0;i<n;i++)k.add('hard',put(bx(w-.011,.0018,.011),0,(i+.5-n/2)*(h-.011)/n,.002,-.45),0x1d1f22,.5);for(const x of[-.25,.25])k.add('hard',bx(.0018,h-.011,.006).translate(x*w,0,-.007),0x141517,.5);k.add('hard',rb(.012,.008,.009,.003).translate(0,0,.004),GREY,.4)}
/** knob pointing at the driver */
function knob(k,r,d,c=BLACK,cap=ALU){k.add('hard',lathe([[r*1.12,0],[r*1.12,.002],[r,.003],[r*.94,d*.85],[r*.86,d],[0,d]],18),c,.5);for(let i=0;i<8;i++){const a=i/8*TAU;if(r>.015)k.add('hard',put(bx(.0014,.0022,d*.75),cos(a)*r*.99,sin(a)*r*.99,-d*.45,0,0,a),0x0c0d0e,.6)}k.metal(rb(.0022,r*.8,.0015,.0007).translate(0,r*.42,d+.0004),cap)}
/** bat-handled toggle with a nut; on tips it up */
function toggle(k,on,guard){k.metal(lathe([[.0065,0],[.0065,.003],[.004,.004],[.004,.007]],6),STEEL);k.chrome(tube([[0,0,-.004],[0,on?.008:-.008,-.022]],u=>.0017+.0016*u,3,6));if(guard)k.add('hard',put(rb(.017,.02,.006,.002),0,.014,-.016,-.7),RED,.35)}
/** bezel, printed face and centre boss for a gauge at x,y of the current frame; returns its frame for the needle */
function gauge(k,g,trim){const{x,y,r,slot}=g;let M;k.in(x,y,0,0,0,0,()=>{k.add('atlas',face(r,slot));const ch=trim==='chrome';k.add('hard',lathe([[r-.001,.0008],[r+.002,.0085],[r+.005,.007],[r+.006,-.006]],24),ch?CHROME:trim==='alu'?ALU:0x0d0e10,ch?.14:.35,ch||trim==='alu'?1:0);M=k.M});return{...g,M:M.multiply(new THREE.Matrix4().makeTranslation(0,0,.003))}}

/** hands: gripping a bar that runs along +y, back of the hand towards +x, wrist towards +z (the driver) */
function handGeo(k,o){const{glove:c,back=c,r=.016,knuckle}=o,K='leather',R=r+.0095;
 for(let i=0;i<4;i++){const y=.034-i*.0215,l=[.95,1,.97,.86][i],fr=[.0098,.0102,.0098,.0088][i];
  k.add(K,tube([.0,.18,.36,.52,.68,.84,1].map(t=>{const a=lerp(.35,-3.55*l,t),q=lerp(.047,R,smooth(0,.55,t));return[cos(a)*q,y+.004*sin(t*3)-(i-1.5)*.001,-sin(a)*q+.004]}).map(p=>[p[0],p[1],p[2]]),(u)=>fr*(1+.1*bump((u-.3)/.12)+.08*bump((u-.62)/.12))*(u>.93?.75:1),10,7),c,.7);
  if(knuckle)k.add('leather',put(bx(.010,.016,.02),.05,y,.002,0,.3),knuckle,.5)}
 k.add(K,surf(12,8,(u,v)=>{const a=u*TAU,s=sin(clamp(v,.0,1)*PI),w=lerp(.046,.030,v);return[.032+cos(a)*.0175*Math.pow(s,.4)+.004,sin(a)*w*Math.pow(s,.4)-.002-.012*v,-lerp(-.022,.078,v)]},{cu:1}),back,.7);
 k.add(K,tube([[.026,.004,-.052],[.016,.026,-.040],[.004,.046,-.028],[-.003,.066,-.020]],u=>lerp(.0165,.0095,u)*(1+.08*bump((u-.65)/.15))*(u>.95?.75:1),12,8),c,.7);
 k.add(K,tube([[.030,-.012,-.066],[.027,-.018,-.092],[.026,-.021,-.110]],u=>lerp(.0235,.030,u)+.0015*sin(u*18),10,12,{sq:[1,.82],up:[0,1,0]}),o.cuff??c,.75);
 k.add(K,rb(.004,.03,.022,.002).translate(.0545,-.014,.078),o.strap??0x2a2c30,.6);
 for(const y of[.022,-.002,-.024])k.add(K,stitch(t=>[.0555-.004*t,y-.006*t,.004-.055*t],7,.005,.0009),o.thread??0xd8d8d8,.8)}
const WRIST=[.026,-.021,.104];
/** forearm of unit length from the wrist (origin) along +z */
const armGeo=(k,c,band)=>{k.add('fabric',surf(12,11,(u,v)=>{const a=u*TAU,r=(lerp(.029,.050,smooth(0,.8,v))+.0022*sin(v*26+sin(a)*1.4)*(1-v*.6))*(v===0||v===1?.0:1);return[cos(a)*r,sin(a)*r*.92,-(v<.02?0:v>.98?1:v)]},{cu:1}),c,.95);if(band!=null)k.add('fabric',surf(14,2,(u,v)=>[cos(u*TAU)*.0345,sin(u*TAU)*.032,-(.05+v*.07)],{cu:1}),band,.8)};

// ---- steering wheels -------------------------------------------------------------------------------------------------
/** rim with optional flat bottom, thumb swells and stitching. mk = bucket */
function rim(k,mk,r,t,c,{flat=0,swell=.12,thread,rough,mark,sx=1,seg=46}={}){const rad=a=>{const s=-sin(a);return s>0&&flat?min(r,r*(1-flat)/max(s,1e-3)):r};const path=a=>{const q=rad(a);return[q*cos(a)*sx,q*sin(a)]};
 const T=a=>t*(1+swell*(bump((abs(wrapA(a-.75))-0)/.42)+bump((abs(wrapA(a-PI+.75)))/.42)));
 k.add(mk,surf(10,seg,(u,v)=>{const a=v*TAU,b=u*TAU,[x,y]=path(a),l=hypot(x,y)||1,q=T(a),n=cos(b)*q*.92;return[x+x/l*n,y+y/l*n,-sin(b)*q*1.05]},{cu:1,cv:1,col:mark?(u,v)=>abs(wrapA(v*TAU-PI/2))<.07?mark:c:undefined}),c,rough);
 if(thread!=null)k.add('hard',stitch(v=>{const a=v*TAU,[x,y]=path(a),l=hypot(x,y),q=T(a)*.98;return[x-x/l*q*.72,y-y/l*q*.72,-q*.75]},90,.006,.0009),thread,.8);
 for(const a of[.02,PI-.02])k.add('hard',surf(10,2,(u,v)=>{const A=a+(v-.5)*.02-.32,b=u*TAU,[x,y]=path(A),l=hypot(x,y),q=T(A)*1.02;return[x+x/l*cos(b)*q*.92,y+y/l*cos(b)*q*.92,-sin(b)*q*1.05]},{cu:1}),0x0a0a0b,.6)}
const wrapA=a=>Math.atan2(sin(a),cos(a));
/** flat rounded spoke between two points in the wheel plane */
const spoke=(k,mk,a,b,w0,w1,z0,z1,c,r,m,th=.0045)=>k.add(mk,surf(10,6,(u,v)=>{const e=v===0||v===1?.75:1,t=clamp((v-.05)/.9,0,1),dx=b[0]-a[0],dy=b[1]-a[1],l=hypot(dx,dy),q=u*TAU,w=(lerp(w0,w1,t)-.18*w0*bump((t-.5)/.5))*e,X=pw(cos(q),.55)*w,Z=pw(sin(q),.55)*th*e;return[lerp(a[0],b[0],t)-dy/l*X,lerp(a[1],b[1],t)+dx/l*X,-(lerp(z0,z1,smooth(0,1,t))+Z)]},{cu:1}),c,r,m);
const WHEELS={
 sport(k,c){const r=.18;rim(k,'leather',r,.0165,0x17181a,{flat:.1,thread:c.accent});k.add('grain',ext(rrect(.118,.092,.036),.034,.012,5,2).translate(0,-.004,.010),0x1b1d20);k.add('atlas',face(.021,'emblem').translate(0,.002,.0278));k.chrome(lathe([[.021,.026],[.0235,.029],[.0245,.026]],24).translate(0,.002,0));
  for(const s of[-1,1]){spoke(k,'grain',[s*.05,0],[s*.168,.004],.023,.018,.006,0,0x1e2023);k.metal(ext(rrect(.066,.008,.003),.004,.0015).translate(s*.1,-.021,.008));for(let i=0;i<4;i++)k.add('hard',rb(.013,.011,.006,.003,2).translate(s*(.083+(i%2)*.02),.008-floor(i/2)*.014,.011),0x33363b,.35);k.add('hard',rb(.04,.026,.006,.003).translate(s*.093,.001,.0085),0x101113,.3)}
  for(const s of[-1,1])spoke(k,'hard',[s*.012,-.04],[s*.026,-.156],.009,.011,.004,0,ALU,.35,.9)},
 rally(k,c){rim(k,'fabric',.172,.0165,0x202124,{flat:0,swell:.05,thread:c.accent,mark:c.accent});for(const a of[0,PI,-PI/2]){spoke(k,'hard',[cos(a)*.03,sin(a)*.03],[cos(a)*.162,sin(a)*.162],.021,.016,-.016,0,0x141518,.42,.5);for(const q of[.075,.105,.132])k.add('hard',lathe([[.0085-q*.02,0],[.0085-q*.02,.0012],[.0062-q*.02,.0012]],14).translate(cos(a)*q,sin(a)*q,-.006+q*.02),0x3b3e43,.3,.8)}
  k.add('hard',lathe([[.046,-.022],[.046,-.012],[.040,-.008],[.026,-.006],[.026,.008],[.022,.012],[0,.012]],28),0x1a1b1e,.35,.6);k.add('atlas',face(.021,'emblem').translate(0,0,.0128));for(let i=0;i<6;i++){const a=i/6*TAU+.5;k.metal(lathe([[.0036,-.008],[.0036,-.004],[0,-.0035]],6).translate(cos(a)*.034,sin(a)*.034,0),STEEL)}
  [[-.055,.036,0xd22d24],[.055,.036,0x2a6bd6],[-.066,-.034,0xe6b422],[.066,-.034,0x2ba84a]].forEach(([x,y,q])=>{k.add('hard',lathe([[.012,-.012],[.012,.001],[.0095,.003]],14).translate(x,y,0),0x111214,.4);k.add('hard',lathe([[.0085,0],[.0085,.007],[.006,.0085],[0,.0085]],14).translate(x,y,0),q,.3)})},
 classic(k){rim(k,'special',.19,.0125,0xffffff,{swell:0,rough:.35});k.metal(surf(6,56,(u,v)=>{const a=v*TAU,b=u*TAU;return[cos(a)*(.19+cos(b)*.0045),sin(a)*(.19+cos(b)*.0045),.0+sin(b)*.0142]},{cu:1,cv:1}));for(let i=0;i<24;i++){const a=(i+.5)/24*TAU;k.metal(lathe([[.0022,.0125],[.0016,.0139],[0,.0141]],7).translate(cos(a)*.19,sin(a)*.19,0),CHROME,.2)}
  for(const a of[0,PI,-PI/2]){spoke(k,'hard',[cos(a)*.03,sin(a)*.03],[cos(a)*.182,sin(a)*.182],.019,.013,-.018,0,CHROME,.22,1,.0022);for(const q of[.068,.098,.126,.15])k.add('hard',new THREE.CircleGeometry(.0088-q*.03,14).translate(cos(a)*q,sin(a)*q,-.0125+q*.045),0x0c0c0c,.8)}
  k.chrome(lathe([[.04,-.024],[.04,-.014],[.034,-.010],[.029,-.004],[.028,.004],[.022,.010],[0,.012]],28));k.add('atlas',face(.018,'emblem').translate(0,0,.0122))},
 tractor(k){rim(k,'hard',.2,.0125,0x141414,{swell:0,rough:.5});for(const a of[PI/2,PI/2+TAU/3,PI/2-TAU/3])k.add('hard',tube([[cos(a)*.02,sin(a)*.02,.03],[cos(a)*.10,sin(a)*.10,.022],[cos(a)*.195,sin(a)*.195,0]],.0062,8,8),0x1b1b1b,.45,.4);k.add('hard',lathe([[.034,-.05],[.034,-.026],[.028,-.018],[.012,-.012],[0,-.011]],22),0x1b1b1b,.4);k.add('hard',lathe([[.02,-.018],[.018,-.009],[0,-.007]],18),0xc4372a,.35);
  k.metal(tube([[-.12,.158,-.004],[-.12,.158,-.03]],.005,3,8),STEEL);k.add('hard',ball(.0185,14,10).translate(-.12,.158,.042),0x0e0e0e,.2)},
 van(k){rim(k,'grain',.2,.0155,0x1a1c1f,{swell:.05,rough:.6});k.add('grain',ext(rrect(.15,.10,.03),.03,.012,5,3).translate(0,-.012,.006),0x202226);k.add('atlas',face(.021,'emblem').translate(0,-.008,.0222));for(const s of[-1,1]){spoke(k,'grain',[s*.055,-.012],[s*.188,-.02],.032,.022,.002,0,0x202226);k.add('hard',rb(.03,.018,.006,.004).translate(s*.098,-.012,.009),0x3a3d42,.4)}},
 groupb(k,c){rim(k,'fabric',.176,.0165,0x1c1c1f,{flat:.04,swell:.06,thread:c.accent});for(const a of[.32,PI-.32,-.62,PI+.62])spoke(k,'hard',[cos(a)*.03,sin(a)*.03],[cos(a)*.166,sin(a)*.166],.014,.012,-.012,0,0x17181a,.5,.3);k.add('leather',ext(rrect(.10,.078,.014),.034,.008,3,2).translate(0,0,.002),0x1a1a1d);k.add('atlas',label(.052,.026,'sticker').translate(0,.0,.0196));for(const s of[-1,1])k.add('hard',lathe([[.009,0],[.009,.012],[.006,.014],[0,.014]],14).translate(s*.068,.03,-.006),s>0?0xd82c22:0xe8b820,.3)},
 muscle(k){rim(k,'leather',.186,.0145,0x111112,{swell:0,rough:.45});for(const a of[.02,PI-.02,-PI/2]){spoke(k,'hard',[cos(a)*.03,sin(a)*.03],[cos(a)*.175,sin(a)*.175],.024,.017,-.03,0,CHROME,.2,1);for(const q of[.075,.105,.133])k.add('hard',lathe([[.0115-q*.03,0],[.0115-q*.03,.001],[.0088-q*.03,-.0005],[0,-.001]],14).translate(cos(a)*q,sin(a)*q,-.021+q*.13),0x0b0b0b,.6)}k.add('hard',lathe([[.05,-.04],[.05,-.026],[.043,-.018],[.03,-.012],[0,-.008]],28),0x101011,.25);k.add('atlas',face(.022,'emblem').translate(0,0,-.0085+.0012));k.chrome(lathe([[.05,-.028],[.052,-.025],[.049,-.022]],28))},
 float(k){rim(k,'hard',.2,.0115,CREAM,{swell:0,rough:.3});for(const a of[.35,PI-.35,-PI/2])k.chrome(tube([[cos(a)*.03,sin(a)*.03,.012],[cos(a)*.11,sin(a)*.11,.008],[cos(a)*.194,sin(a)*.194,0]],.0055,6,8));k.add('hard',lathe([[.045,-.022],[.045,-.012],[.036,-.004],[.02,.002],[0,.003]],24),0x5aa6cf,.3);k.add('hard',lathe([[.02,0],[.018,.006],[0,.008]],18),CREAM,.3)},
 gt(k,c){const L=(s,z,g)=>g.translate(s,0,z);k.add('special',ext(rrect(.20,.125,.03),.024,.008,5,3),0xffffff,.35);
  for(const s of[-1,1])k.add('fabric',tube([[s*.075,.076,0],[s*.125,.082,0],[s*.160,.05,0],[s*.168,.0,0],[s*.158,-.05,0],[s*.125,-.084,0],[s*.075,-.078,0]],u=>.0165*(1+.12*bump((u-.45)/.3)),22,10),0x1f2023,.95),k.add('hard',stitch(t=>{const a=lerp(.75,-.75,t);return[s*(.152*cos(a)*1.0),.115*sin(a),-.0115]},20,.006,.001),c.accent,.8);
  k.add('dyn',live(.092,.0575,'main').translate(0,.014,.0127));k.add('hard',frameRing(.1,.0655,.006,.004,.004).translate(0,.014,.013),0x0b0c0d,.4);k.add('dyn',live(.1,.0125,'leds').translate(0,.0545,.0127));
  [[-.078,.04,0xd22d24],[.078,.04,0x2ba84a],[-.078,.012,0xe6b422],[.078,.012,0x2a6bd6],[-.078,-.016,0xf1f1ee],[.078,-.016,0xe0662a],[-.042,-.044,0x7a3fc4],[.042,-.044,0x26b3b8]].forEach(([x,y,q])=>button(k,x,y,.0125,q));k.in(0,-.042,-.0125,0,0,0,()=>knob(k,.012,.011))},
 f1(k,c){const sh=new THREE.Shape();sh.moveTo(-.095,.072);sh.quadraticCurveTo(0,.088,.095,.072);sh.quadraticCurveTo(.118,.068,.120,.045);sh.lineTo(.108,-.03);sh.quadraticCurveTo(.095,-.075,.05,-.082);sh.quadraticCurveTo(0,-.09,-.05,-.082);sh.quadraticCurveTo(-.095,-.075,-.108,-.03);sh.lineTo(-.120,.045);sh.quadraticCurveTo(-.118,.068,-.095,.072);k.add('special',ext(sh,.03,.007,6,3),0xffffff,.35);
  for(const s of[-1,1]){k.add('fabric',tube([[s*.108,.07,0],[s*.136,.062,-.002],[s*.144,.02,-.004],[s*.138,-.03,-.004],[s*.118,-.068,0],[s*.10,-.066,0]],u=>.0165*(1+.15*bump((u-.45)/.25)),20,10),0x222327,.95);k.add('hard',stitch(t=>[s*(.1275+.004*sin(t*PI)),.045-.09*t,-.0145],14,.0055,.001),c.accent,.8)}
  k.add('dyn',live(.104,.065,'main').translate(0,.018,.0157));k.add('hard',frameRing(.112,.073,.006,.004,.004).translate(0,.018,.016),0x08090a,.35);k.add('dyn',live(.13,.0145,'leds').translate(0,.0635,.0157));
  [[-.074,.05,0xd22d24],[.074,.05,0x2ba84a],[-.083,.026,0xe6b422],[.083,.026,0x2a6bd6],[-.080,.002,0xf1f1ee],[.080,.002,0xe0662a],[-.074,-.022,0x7a3fc4],[.074,-.022,0xf07bb0],[-.022,-.032,0x26b3b8],[.022,-.032,0xd22d24]].forEach(([x,y,q])=>button(k,x,y,.0098,q,.0155));
  [[-.05,-.052,0xe6b422],[0,-.058,0xd22d24],[.05,-.052,0x2a6bd6]].forEach(([x,y,q])=>{k.in(x,y,-.0155,0,0,0,()=>{for(let i=0;i<9;i++){const a=(-210+i*30)*-RAD;k.add('hard',put(bx(.0035,.0012,.0008),cos(a)*.0155,sin(a)*.0155,-.0002,0,0,a),0xeeeeee,.5)}knob(k,.0105,.011,0x15161a,q)})})},
 kart(k,c){rim(k,'fabric',.145,.0145,0x1d1e21,{flat:.18,swell:.08,thread:c.accent,mark:c.accent});for(const a of[.08,PI-.08,-PI/2])spoke(k,'hard',[cos(a)*.024,sin(a)*.024],[cos(a)*(a<-1?.112:.135),sin(a)*(a<-1?.112:.135)],.018,.013,-.012,0,c.accent,.3,.7);k.add('hard',ext(rrect(.105,.066,.01),.02,.004).translate(0,.022,.004),0x141518,.4);k.add('dyn',live(.088,.055,'main').translate(0,.022,.0146))},
};
function button(k,x,y,r,c,z=.012){k.add('hard',lathe([[r,0],[r,.003],[r*.8,.0036]],14).translate(x,y,z-.0005),0x0c0d0f,.35);k.add('hard',lathe([[r*.74,0],[r*.72,.0052],[r*.55,.0066],[0,.0066]],14).translate(x,y,z),c,.3)}

// ---- seat ------------------------------------------------------------------------------------------------------------
const SEATP=new THREE.CatmullRomCurve3([[.24,-.86],[.33,-.78],[.34,-.705],[.27,-.665],[.10,-.69],[-.04,-.715],[-.115,-.66],[-.15,-.50],[-.185,-.28],[-.215,-.08],[-.245,-.035],[-.30,-.06],[-.31,-.25],[-.26,-.80]].map(p=>new THREE.Vector3(p[0],p[1],0)),false,'centripetal');
/** surface point of a seat: s across -1..1, v along the profile */
function seatPt(o,s,v,off=0){const p=SEATP.getPoint(v),q=SEATP.getPoint(min(1,v+.01)),r=SEATP.getPoint(max(0,v-.01));let tx=q.x-r.x,ty=q.y-r.y;const l=hypot(tx,ty)||1;tx/=l;ty/=l;const front=v<.80,back=smooth(.42,.6,v),a=abs(s),wd=lerp(.255,lerp(.265,.20,smooth(.6,.82,v)),back)*(o.wide||1);
 const bol=(front?(o.bolster||.05)*(smooth(.52,.82,a)-1.9*smooth(.88,1,a))*(v>.08?1:.2):-.03*smooth(.7,1,a)),pl=o.pleat&&front&&a<.56&&v>.14?.0045*abs(sin((o.pleat==='x'?s*9.5:v*58)))-.003:0,n=bol+pl+off;return[o.x+pw(s,.9)*wd,(p.y-tx*n)*o.ys,p.x+ty*n+(o.f||0)]}
function seat(k,o){const race=o.race;k.add(o.mat||'leather',surf(o.low?12:18,o.low?22:34,(u,v)=>seatPt(o,u*2-1,v),{col:(u,v)=>{const a=abs(u*2-1);return a>.56||v>.8?o.c:o.insert??o.c}}),o.c,o.rough);
 if(o.trim)k.add('special',surf(8,o.low?16:26,(u,v)=>seatPt(o,(u*2-1)*.55,lerp(.13,.77,v),.013)),o.trim,.9);
 for(const s of[-.57,.57])k.add('hard',stitch(t=>seatPt(o,s,lerp(.12,.78,t),.0025),60,.007,.0011),o.thread??0xd8d2c4,.85);
 if(race){for(const s of[-1,1])k.add(o.mat||'leather',put(rb(.034,.19,.15,.016),o.x+s*.165,.02*o.ys,-.205+(o.f||0),0,s*.22),o.c,.9);k.add('hard',surf(16,10,(u,v)=>{const a=(u-.5)*2;return[o.x+a*.265,(lerp(.13,-.8,v))*o.ys,-.335+.16*a*a+.05*v+(o.f||0)]}),0x111214,.3);k.add(o.mat||'leather',rb(.22,.13,.05,.022,5).translate(o.x,.02*o.ys,.265-(o.f||0)),o.c)}
 else if(o.head!==false){k.add(o.mat||'leather',rb(.25,.155,.085,.036,5).translate(o.x,.045*o.ys,.285-(o.f||0)),o.c,o.rough);for(const s of[-.05,.05])k.chrome(tube([[o.x+s,-.12,-.265+(o.f||0)],[o.x+s,.0,-.28+(o.f||0)]],.005,3,6))}
 for(const s of[-1,1])k.metal(bx(.035,.03,.44).translate(o.x+s*.19,-.86*o.ys,-.1-(o.f||0)),STEEL)}
/** five-point harness lying on a seat */
function harness(k,o,c){const strap=(fn)=>{k.add('fabric',surf(2,11,fn),c,.85)};for(const s of[-1,1]){strap((u,v)=>{const w=lerp(.80,.50,v),p=seatPt(o,s*(.38-.16*v)+(u-.5)*.17,w,.012);return p});strap((u,v)=>{const p=seatPt(o,s*lerp(.98,.12,v),.42+(u-.5)*.035,.014+.02*sin(v*PI));return p});k.metal(put(rb(.05,.032,.008,.003),...seatPt(o,s*.3,.60,.02)),STEEL)}
 const b=seatPt(o,0,.45,.03);k.metal(put(lathe([[.03,-.008],[.03,.004],[.022,.010],[0,.010]],20),b[0],b[1],b[2],-.7),STEEL);k.add('hard',put(rb(.03,.012,.008,.003),b[0],b[1]+.006,b[2]-.006,-.7),RED,.3)}

/** driver's (or passenger's) body: thighs, shins, torso, upper arms */
function body(k,o){const{x=0,ys=1,legs=0x23262d,top=0x2c3038,shoe=0x141416,foot=[[.10,.74],[-.02,.74]],fy=-.9,knee=.45}=o;
 for(const[i,s]of[[0,1],[1,-1]]){const[fx,ff]=foot[i];k.add('fabric',tube([[x+s*.09,-.64*ys,.02],[x+s*.12,-.625*ys,.24],[x+s*.13,-.615*ys,knee],[x+lerp(s*.12,fx,.4),lerp(-.62*ys,fy,.45),lerp(knee,ff,.5)],[x+fx,fy+.10,ff-.06]],u=>lerp(.083,.046,u)*(1+.05*sin(u*31)),11,8),legs,.95);
  k.add('leather',tube([[x+fx,fy+.06,ff-.10],[x+fx,fy+.045,ff-.02],[x+fx,fy+.05,ff+.10]],u=>.040*(u>.9?.8:1),6,8,{sq:[.8,1]}),shoe,.6)}
 k.add('fabric',surf(16,8,(u,v)=>{const a=u*TAU,w=lerp(.185,.155,v)*(v===0?.45:1),d=.105*(v===0?.5:1);return[x+pw(cos(a),.8)*w,lerp(-.235,-.62,v)*ys,-.085+pw(sin(a),.8)*d]},{cu:1}),top,.95)}
const upperArm=(k,s,c,e)=>k.add('fabric',tube([[s*.175,-.27,-.06],[s*.23,-.38,.0],[s*e[0],e[1],e[2]]],u=>lerp(.062,.053,u)*(1+.04*sin(u*20)),6,9),c,.95);

/** co-driver with helmet and pace notes, sitting at o.x */
function codriver(k,o){const{x,ys,suit=0x24488f,helmet=0xe9ebee,band=0xd22d24}=o;body(k,{x,ys,legs:suit,top:suit,shoe:0x18181a,foot:[[.1,.7],[-.1,.7]],fy:o.fy});
 const hx=x+.0,hy=-.02,hf=-.045;k.add('hard',ball(1,16,11).scale(.128,.142,.150).translate(hx,hy+.01,-hf),helmet,.18);k.add('hard',surf(20,3,(u,v)=>{const a=(u-.5)*2.5;return[hx+sin(a)*.1305,hy+.042-.062*v,hf+cos(a)*.1525*(1-.03*v)]}),0x0b0d12,.08,.3);k.add('hard',surf(24,2,(u,v)=>{const a=u*TAU,t=.62+v*.16;return[hx+cos(a)*.1295*sin(t),hy+.01+.1435*cos(t),hf+sin(a)*.1515*sin(t)]},{cu:1}),band,.2);
 k.add('hard',surf(16,4,(u,v)=>{const a=(u-.5)*2.2;return[hx+sin(a)*(.128+.012*sin(v*PI)),hy-.03-.075*v,hf+cos(a)*(.148+.014*sin(v*PI))]}),helmet,.2);k.add('hard',tube([[hx+.12,hy-.04,hf+.03],[hx+.135,hy-.07,hf+.10],[hx+.06,hy-.075,hf+.165]],.005,8,6),0x151515,.5);k.add('fabric',lathe([[.06,0],[.075,.03],[.06,.055]],14).rotateX(-PI/2).translate(hx,-.215,.06),0x1a1b1e,.9);
 for(const s of[-1,1]){const h=[x+s*.115,-.345,.27];k.add('fabric',tube([[x+s*.18,-.27,-.06],[x+s*.245,-.44,.02],[x+s*.235,-.47,.08],[x+s*.17,-.39,.19],[h[0]+s*.012,h[1]-.01,h[2]-.03]],u=>lerp(.058,.032,u),9,7),suit,.95);k.add('leather',ball(1,10,8).scale(.024,.032,.042).translate(h[0]+s*.008,h[1],-h[2]),0x17181b,.7);k.add('leather',tube([[h[0],h[1]+.01,h[2]],[h[0]-s*.03,h[1]+.032,h[2]+.015]],.0095,5,7),0x17181b,.7)}
 k.in(x,-.325,.30,-.75,-.12,0,()=>{for(const s of[-1,1]){k.add('atlas',put(label(.115,.15,'notes'),s*.0585,.0,-.0035,0,s*-.16));k.add('hard',put(rb(.12,.155,.006,.002),s*.0585,0,.002,0,s*-.16),0x20242b,.7)}for(let i=0;i<9;i++)k.metal(put(new THREE.TorusGeometry(.007,.0011,5,10),0,-.066+i*.0165,-.004,PI/2))})}

// =====================================================================================================================
// saloon-style cabins: hatch, rally, wrc, groupb, gt, classic, muscle, van, buggy, milk float
// =====================================================================================================================
const PROFILE={
 soft:[[1.12,-.300],[.95,-.272],[.80,-.246],[.70,-.226],[.652,-.236],[.640,-.270],[.655,-.320],[.650,-.42],[.66,-.52],[.82,-.60]],
 boxy:[[1.12,-.300],[.95,-.270],[.78,-.240],[.665,-.219],[.622,-.223],[.618,-.250],[.628,-.310],[.632,-.42],[.65,-.51],[.82,-.56]],
 metal:[[1.12,-.300],[1.0,-.278],[.88,-.256],[.76,-.234],[.705,-.230],[.682,-.252],[.680,-.300],[.690,-.38],[.705,-.43],[.76,-.445]],
};
const catmull=(P,v,o)=>{const n=P.length-1,t=clamp(v,0,1)*n,i=min(n-1,floor(t)),f=t-i,a=P[max(0,i-1)][o],b=P[i][o],c=P[i+1][o],d=P[min(n,i+2)][o];return.5*(2*b+(c-a)*f+(2*a-5*b+4*c-d)*f*f+(3*b-a-3*c+d)*f*f*f)};
function saloon(k,c,R){const{hw,cx,dy,fl,ys}=c,P=PROFILE[c.profile],open=c.open,L=cx-hw,Rr=cx+hw;
 const S=x=>(x-cx)/hw,screenF=s=>1.12-.27*s*s;
 /** point on the dashboard skin; v = control point index / 9 */
 const dash=(x,v,off=0)=>{const s=S(x);let f=catmull(P,v,0),y=catmull(P,v,1);const e=.004,nf=catmull(P,min(1,v+e),0)-catmull(P,max(0,v-e),0),ny=catmull(P,min(1,v+e),1)-catmull(P,max(0,v-e),1),l=hypot(nf,ny)||1;
  const fr=1-smooth(.0,.36,v),fa=smooth(.36,.48,v)*(1-smooth(.85,1,v));f-=.27*s*s*fr+.055*s*s*s*s*(1-fr);f+=fa*(c.recess??.075)*bump(x/.235)-fa*(c.bulge??.03)*bump((x-cx)/.19);y+=dy+.012*(1-fr)*0;return[x,y+(nf/l)*off*-1,f+(ny/l)*off]};
 const patch=(b,x0,x1,v0,v1,off,col,r,m,nu=16)=>k.add(b,surf(nu,5,(u,v)=>{const e=min(u,1-u,v*.6,(1-v)*.6);return dash(lerp(x0,x1,u),lerp(v0,v1,v),off*smooth(0,.05,e+.004))}),col,r,m);
 k.add(c.dashMat||'grain',surf(34,22,(u,v)=>dash(lerp(L,Rr,u),v),{col:(u,v)=>v*9<(c.split??5.4)?c.dash:c.lower}),c.dash,c.dashRough);
 if(c.thread!=null)k.add('hard',stitch(t=>dash(lerp(L+.03,Rr-.03,t),4.35/9,.0012),120,.0065,.0011),c.thread,.8);
 // passenger side: trim strip, glovebox with seam and latch
 const gx0=L+.09,gx1=cx-.17;if(c.strip){patch(c.strip,L+.02,cx-.135,5.7/9,6.35/9,.0045,c.stripCol??0xffffff,.35,c.stripMetal);patch(c.strip,.215,Rr-.02,5.7/9,6.35/9,.0045,c.stripCol??0xffffff,.35,c.stripMetal,8)}
 if(!c.noGlove){patch(c.dashMat||'grain',gx0,gx1,6.6/9,7.9/9,.009,c.lower);const p=dash((gx0+gx1)/2,6.85/9,.012);k.add('hard',rb(.07,.014,.012,.004).translate(p[0],p[1],-p[2]),c.chrome?CHROME:CHAR,.3,c.chrome?1:0);const q=dash(gx0+.07,5.25/9,.006);k.add('atlas',put(label(.075,.037,c.stickerDash?'sticker':'plaque'),q[0],q[1]-.03,q[2]-.012,-.1))}
 // demister slot along the screen
 k.add('hard',surf(24,2,(u,v)=>dash(lerp(L+.12,Rr-.12,u),lerp(.75,.95,v)/9,.0025)),0x08090a,.9);
 // binnacle hood
 const co=c.cowl;if(co!==false){const w=(co&&co.w)||.185,h=(co&&co.h)||.172,yb=-.163-h+dy,sq=(co&&co.sq)||.55,Q=[[.86,.80,.70],[.76,.95,.86],[.645,1,1],[.612,1,1],[.604,.985,.985],[.606,.955,.955],[.62,.94,.94],[.72,.90,.92]];
  k.add(c.dashMat||'grain',surf(22,12,(u,v)=>{const a=PI*(1-u),f=catmull(Q,v,0),x=catmull(Q,v,1),y=catmull(Q,v,2),yy=pw(sin(a),sq)*h*y;return[pw(cos(a),sq)*w*x,yb+yy-.05*smooth(.62,.86,f),f+.02*(1-pw(max(0,sin(a)),.5))]}),c.dash,c.dashRough);if(c.thread!=null)k.add('hard',stitch(t=>{const a=PI*(1-t);return[pw(cos(a),sq)*w*1.003,yb+pw(sin(a),sq)*h*1.004,.625]},46,.0065,.0011),c.thread,.8)}
 // instruments
 k.in(0,-.272+dy,.655,-.2,0,0,()=>{const cl=c.cluster;if(cl.plate!==false)k.add(cl.mat||'hard',ext(rrect(cl.w||.335,cl.h||.135,.035),.012,.004,4,1).translate(0,-.012,-.009),cl.c??0x101114,cl.r??.55,cl.m??0);
  for(const g of c.gauges)if(!g.off)R.needles.push(gauge(k,g,c.bezel));if(cl.lcd)k.add('dyn',live(cl.lcd[2],cl.lcd[2]/1.6,'main').translate(cl.lcd[0],cl.lcd[1],.0005)),k.add('hard',frameRing(cl.lcd[2]+.008,cl.lcd[2]/1.6+.008,.006,.0042,.006).translate(cl.lcd[0],cl.lcd[1],.001),0x08090a,.4);
  if(cl.warn)k.add('dyn',live(cl.warn[2],cl.warn[2]/8,'warn').translate(cl.warn[0],cl.warn[1],.0008));if(cl.leds)k.add('dyn',live(cl.leds[2],cl.leds[2]/8,'leds').translate(cl.leds[0],cl.leds[1],.002))});
 for(const g of c.gauges)if(g.off)k.in(g.off[0],g.off[1]+dy,g.off[2],-.25,g.off[0]<0?.35:-.2,0,()=>{k.add('hard',lathe([[g.r+.009,-.045],[g.r+.010,-.01],[g.r+.0085,.012],[g.r+.004,.013]],26),c.pod??BLACK,.45);R.needles.push(gauge(k,{...g,x:0,y:0},c.bezel))});
 // side vents
 const vy=5.95/9;for(const x of[Rr-.085,L+.085]){const p=dash(x,vy,.013);k.in(p[0],p[1]+(c.strip?.0:0),p[2],-.1,x>0?-.18:.18,0,()=>c.roundVents?vent(k,.075,.075,c.ventTrim,true):vent(k,.1,.055,c.ventTrim))}
 // centre stack
 const st=c.stack;if(st){k.in(cx,-.405+dy,st.f??(c.profile==='soft'?.580:c.profile==='boxy'?.548:.63),-.16,st.turn??.1,0,()=>{k.add(st.mat||'hard',ext(rrect(.262,.33,.026),.05,.012,4,2).translate(0,-.012,-.026),st.c??0x141518,st.r??.35);
  if(st.vents!==false)for(const s of[-1,1])k.in(s*.064,.116,0,0,0,0,()=>c.roundVents?vent(k,.064,.064,c.ventTrim,true):vent(k,.115,.05,c.ventTrim));
  if(st.radio){k.add('hard',ext(rrect(.236,.084,.008),.01,.003).translate(0,.040,.002),0x0a0b0d,.25);k.add('atlas',label(.226,.0777,'radio').translate(0,.040,.0073));for(const s of[-1,1])k.in(s*.094,.043,-.0075,0,0,0,()=>knob(k,.0125,.014,c.chrome?CHROME:0x1b1d20))}
  if(st.screen){k.add('hard',ext(rrect(.236,.108,.01),.012,.004).translate(0,.028,.004),0x08090b,.12);k.add('atlas',label(.19,.095,'map').translate(0,.028,.0103))}
  if(st.buttons)k.add('atlas',label(.232,.0435,'buttons').translate(0,-.032,.0004)),k.add('hard',frameRing(.24,.05,.006,.004,.008).translate(0,-.032,.001),0x0c0d0f,.4);
  if(st.climate){k.add('atlas',label(.24,.06,'climate').translate(0,-.09,.0004));for(const s of[-1,0,1])k.in(s*.0788,-.0935,-.0006,0,0,0,()=>knob(k,.0195,.02))}
  if(st.switches){k.add(st.swMat||'hard',ext(rrect(.246,.135,.008),.006,.002).translate(0,st.swY??-.03,.001),st.swCol??0xffffff,.4);const n=c.switches.length,row=(y,q)=>{for(let i=0;i<n;i++)k.in((i+.5-n/2)*.23/n,y,-.004,0,0,0,()=>toggle(k,(i*7+q)%3>0,q===0&&i%4===0))};const Y=st.swY??-.03;k.add('atlas',label(.23,.050,'switches').translate(0,Y+.032,.0046));row(Y+.020,0);row(Y-.040,1);for(let i=0;i<5;i++)k.add('hard',lathe([[.0085,0],[.0085,.003],[.006,.004],[.006,.009],[0,.0095]],12).translate((i-2)*.045,Y-.066,.004),[0xd22d24,0xe6b422,0x2ba84a,0xf1f1ee,0x2a6bd6][i],.3)}})}
 // steering column shroud and stalks
 const W=c.wheel;k.add('grain',surf(16,8,(u,v)=>{const a=u*TAU,r=lerp(.045,.066,v);return[pw(cos(a),.7)*r*1.02,W.y-.045-.012*v+pw(sin(a),.7)*r*.62,lerp(W.f+.045,.72,v)]},{cu:1}),c.race?0x141518:c.lower);k.metal(put(lathe([[.018,-.06],[.018,0]],12),0,W.y,W.f,-W.tilt),STEEL);
 if(c.stalks!==false)for(const s of[-1,1]){k.add('hard',tube([[s*.03,W.y-.03,W.f+.08],[s*.09,W.y+.004,W.f+.075],[s*.150,W.y+.022,W.f+.065]],u=>.0048+.0035*smooth(.6,.9,u),10,8,{sq:[1,.75]}),c.chrome?CHROME:0x17181b,c.chrome?.2:.4,c.chrome?1:0);k.add('hard',ball(.0082,8,6).translate(s*.152,W.y+.0225,-(W.f+.065)),c.chrome?0x111111:0x2b2e33,.4)}
 k.in(.066,W.y-.055,W.f+.15,0,.9,0,()=>{k.metal(lathe([[.012,0],[.012,.006],[.005,.007]],14));k.chrome(rb(.004,.022,.03,.002).translate(0,0,.018));k.add('leather',rb(.022,.05,.008,.004).translate(0,-.04,.02),c.accent,.6)});
 // floor, tunnel, firewall, sills
 k.add('fabric',surf(16,10,(u,v)=>{const x=lerp(L,Rr,u);return[x,fl+.17*bump((x-cx)/.15)*(c.flat?0:1)+.04*smooth(.93,1,abs(S(x))),lerp(.98,-.85,v)]}),c.carpet??0x1b1c1f,1);k.add('fabric',surf(14,8,(u,v)=>[lerp(L,Rr,u),lerp(-.50,fl,v)+0,lerp(1.02,.92,v)-.1*S(lerp(L,Rr,u))**2]),c.carpet??0x1b1c1f,1);
 k.add('hard',surf(8,6,(u,v)=>[lerp(-.21,.17,u),fl+.012+.004*abs(sin(v*30)),lerp(.62,.1,v)]),0x0e0f10,.9);
 // console between the seats
 if(c.console){const cy=c.console===2?-.47:-.60*ys;k.add(c.dashMat||'grain',surf(14,14,(u,v)=>{const a=PI*(1-u),h=cy-(fl+.1);return[cx+pw(cos(a),.35)*.105,fl+.1+pw(max(0,sin(a)),.35)*(h+.05*smooth(.5,0,v))*(v===1?.7:1),lerp(.64,-.32,v)]}),c.lower);k.add('leather',rb(.17,.045,.27,.02,5).translate(cx,cy+.02,.16),c.seatC??BLACK);k.add('hard',stitch(t=>[cx-.082,cy+.034,lerp(-.03,-.29,t)],26,.0065,.0011),c.thread??0xcfcfcf,.8);
  if(!c.race)for(const f of[.18,.09])k.add('hard',put(lathe([[.041,-.002],[.044,.004],[.040,.007],[.036,.003],[.034,-.05],[0,-.05]],20),cx-.045,cy+.004,f,-PI/2),c.chrome?CHROME:0x2a2c30,.35,c.chrome?1:0)}
 // seats
 const so={ys,c:c.seatC??BLACK,insert:c.seatIn,mat:c.seatMat,thread:c.seatThread??c.thread,bolster:c.bolster,pleat:c.pleat,race:c.race,trim:c.seatTrim,head:c.headrest};
 if(c.bench){k.add(c.seatMat||'leather',surf(30,42,(u,v)=>{const p=seatPt({...so,x:0,bolster:.0},u*2-1,v);return[lerp(L+.07,Rr-.07,u),p[1],p[2]]},{col:(u)=>abs((u*7)%1-.5)>.46?(c.seatPipe??c.seatC):c.seatC}),c.seatC,.5);if(c.seatTrim)k.add('special',surf(10,20,(u,v)=>{const q=seatPt({...so,x:0,bolster:0},0,lerp(.12,.44,v),.006+.002*sin(v*30));return[2*cx-.2+.42*u,q[1],q[2]]}),c.seatTrim,.95)}
 else{seat(k,{...so,x:0,low:1});seat(k,{...so,x:2*cx,low:c.codriver});if(c.race){harness(k,{...so,x:0},c.belt??RED);if(!c.codriver)harness(k,{...so,x:2*cx},c.belt??RED)}}
 if(!c.race&&!open&&!c.bench){k.add(c.seatMat||'leather',rb(hw*1.5,.42,.16,.05,5).translate(cx,-.42*ys,.82),c.seatC);k.add(c.seatMat||'leather',rb(hw*1.5,.14,.3,.05,5).translate(cx,-.66*ys,.68),c.seatC)}
 k.add('grain',surf(12,6,(u,v)=>[lerp(L,Rr,u),lerp(open?-.16:-.18,fl,v),-.9+.05*sin(v*PI)]),c.lower);
 if(!c.race){const sb=[[.24,.12,-.30],[.12,-.12,-.13],[.0,-.36,.03],[-.14,-.60*ys,.05]];k.add('fabric',tube(sb,.024,18,4,{sq:[.08,1]}),0x17181a,.8);k.add('hard',rb(.03,.05,.018,.006).translate(-.16,-.6*ys,-.05),0x1a1b1d,.4);k.add('hard',rb(.018,.012,.02,.003).translate(-.16,-.575*ys,-.05),RED,.3)}
 // doors
 if(c.doors!==false)for(const s of[-1,1]){const X=cx+s*hw,top=(open?-.27:-.25)+dy,dp=(u,v,o=0)=>{const f=lerp(.80,-.5,u),y=lerp(top-.09*smooth(.74,.86,f),fl+.02,v),arm=bump((v-.33)/.13)*smooth(.62,.45,f)*(c.plainDoor?.015:.055)+.028*bump(v/.12)+.02*bump((v-.85)/.25);return[X-s*(arm+o+.004),y,f]};
  k.add(c.doorMat||'leather',surf(15,16,(u,v)=>dp(lerp(-.13,1.29,u),v),{col:(u,v)=>v>.13&&v<.62&&!c.plainDoor?c.doorIn??c.seatC??CHAR:c.door??c.lower}),c.lower);if(c.strip)k.add(c.strip,surf(14,3,(u,v)=>dp(lerp(.06,.72,u),lerp(.125,.175,v),.003)),c.stripCol??0xffffff,.35,c.stripMetal);if(c.thread!=null)k.add('hard',stitch(t=>dp(lerp(.03,.97,t),.625,.002),70,.0065,.0011),c.thread,.8);
  const hd=dp(.36,.235,.012);k.add('hard',rb(.012,.03,.085,.005).translate(hd[0],hd[1],-hd[2]),0x141518,.4);k.chrome(tube([[hd[0]-s*.006,hd[1],hd[2]+.03],[hd[0]-s*.026,hd[1]+.004,hd[2]],[hd[0]-s*.02,hd[1],hd[2]-.035]],.0055,8,8),c.chrome?CHROME:ALU,c.chrome?.15:.35);
  const a=dp(.42,.33,.02),b=dp(.62,.33,.02);if(c.plainDoor)k.add('leather',tube([[a[0],a[1],a[2]],[a[0]-s*.03,a[1]-.01,(a[2]+b[2])/2],[b[0],b[1],b[2]]],.012,8,6,{sq:[.35,1]}),c.accent,.7);else{k.add(c.doorMat||'leather',tube([a,[a[0]-s*.035,a[1]+.012,a[2]-.03],[b[0]-s*.035,b[1]+.012,b[2]+.03],b],.013,14,8),BLACK,.5);if(c.crank){const w=dp(.55,.52,.014);k.chrome(put(lathe([[.017,0],[.015,.012],[0,.014]],14),w[0],w[1],w[2],0,-s*PI/2));k.chrome(tube([[w[0]-s*.014,w[1],w[2]],[w[0]-s*.02,w[1]+.05,w[2]+.045]],.005,4,8));k.add('hard',ball(.011,10,8).translate(w[0]-s*.034,w[1]+.052,-(w[2]+.047)),0x111111,.3)}else for(let i=0;i<3;i++){const w=dp(.40+i*.045,.30,.004);k.add('hard',rb(.022,.009,.03,.003,2).translate(w[0]-s*.012,w[1]+.012,-w[2]),0x2c2f34,.35)}}
  if(!c.plainDoor){const q=dp(.20,.72,.004);k.in(q[0],q[1],q[2],0,-s*PI/2,0,()=>{k.add('hard',lathe([[.078,-.004],[.078,.004],[.070,.006],[.066,.001],[.03,.006],[0,.010]],26),0x141518,.6);for(const r of[.05,.034,.018])k.add('hard',lathe([[r,.004],[r+.002,.007],[r+.004,.004]],22),0x2c2f33,.5)})}
 }
 // windscreen frame, pillars, roof
 const topF=.45,topY=(open?.225:.27),tx=.13,fc=c.frame??c.lining,edge=(s)=>[cx+s*hw,-.275+dy,screenF(s)],head=s=>[cx+s*(hw-tx),topY-.02*s*s,topF-.05*s*s];R.edge=edge;R.head=head;
 if(c.screen!==false){k.add('hard',tube([-1,-.66,-.33,0,.33,.66,1].map(s=>{const e=edge(s);return[e[0],e[1]-.032,e[2]]}),.011,28,6),0x0b0b0c,.8);
  const glassPt=(u,v)=>{const s=u*2-1,a=edge(s),b=head(s);return[lerp(a[0],b[0],v),lerp(a[1]-.03,b[1],v),lerp(a[2],b[2],v)+.03*sin(v*PI)]};R.screen=glassPt;k.add('glass',surf(16,8,glassPt),0xdff0ea,.05,0,.045);k.add('glass',surf(16,2,(u,v)=>{const p=glassPt(u,lerp(.90,1,v));return[p[0],p[1],p[2]-.004]}),c.sunstrip??0x24424a,.2,0,open?.0:.35)}
 if(open){k.chrome(tube([edge(-1),lerpP(edge(-1),head(-1),.5),lerpP(edge(-1),head(-1),.88),head(-.93),head(-.8),head(-.4),head(0),head(.4),head(.8),head(.93),lerpP(edge(1),head(1),.88),lerpP(edge(1),head(1),.5),edge(1)],.0105,56,8))}
 else{const pil=c.tubeFrame?null:c.lining;if(pil!=null)for(const s of[-1,1]){const a=edge(s),b=head(s);k.add(c.pillarMat||'fabric',tube([[a[0],a[1]-.03,a[2]],lerpP(a,b,.5),[b[0],b[1],b[2]],[cx+s*(hw-tx-.005),.285,.05],[cx+s*(hw-tx),.27,-.55]],u=>lerp(.032,.036,u),18,8,{sq:[.8,1]}),pil,.95);k.add(c.pillarMat||'fabric',tube([[cx+s*(hw-.14),.27,-.36],[cx+s*(hw-.06),0,-.36],[cx+s*(hw-.01),-.28,-.33]],.042,10,8,{sq:[1,.6]}),pil,.95)}
  k.add(c.roofMat||'fabric',surf(14,9,(u,v)=>{const s=u*2-1,h=head(s);return[lerp(h[0],cx+s*(hw-tx),v),h[1]+.045*sin(min(1,v*2.2)*PI/2)*(1-.6*s*s)-.014*bump(v/.06),lerp(h[2]+.015,-.9,v)]}),c.lining,.95);
  if(!c.race){for(const s of[-1,1]){const X=cx+s*(hw*.46);k.add('fabric',put(rb(.33,.018,.135,.008,5),X,topY+.008,topF-.10,.16),c.visor??c.lining);k.metal(tube([[X-s*.17,topY+.012,topF-.045],[X+s*.17,topY+.012,topF-.045]],.004,3,6),STEEL)}
   k.add('hard',rb(.12,.016,.07,.007).translate(cx,topY+.022,-(topF-.12)),0xd9d5c8,.4);k.add('hard',rb(.07,.01,.04,.004).translate(cx,topY+.012,-(topF-.12)),0xf5efdc,.25);k.add('grain',tube([[L+tx+.02,.255,.12],[L+tx+.05,.225,.09],[L+tx+.05,.225,-.05],[L+tx+.02,.255,-.08]],.009,12,8),c.lining)}}
 // cage
 if(c.cage){const cc=c.cageCol,T=(p,r=.0195,n=7)=>k.add('hard',tube(p,r,n,7),cc,.38,.15);for(const s of[-1,1]){const a=edge(s),b=head(s),X=q=>cx+s*(hw-q);T([[X(.05),fl,a[2]-.05],[X(.05),-.33,a[2]-.05],[a[0]-s*.035,a[1]+.02,a[2]-.05],[b[0]-s*.03,b[1]-.012,b[2]-.045],[X(tx+.04),.245,-.3]],.0195,18);T([[X(.05),fl,-.36],[X(.06),-.25,-.36],[X(tx+.03),.2,-.36],[X(tx+.12),.255,-.36]]);T([[X(.06),-.42,.62],[X(.06),-.72*ys,-.36]]);T([[X(.06),-.78*ys,.62],[X(.06),-.36,-.36]]);
   k.add('fabric',tube([lerpP([a[0]-s*.035,a[1]+.02,a[2]-.05],[b[0]-s*.03,b[1]-.012,b[2]-.045],.45),[b[0]-s*.03,b[1]-.012,b[2]-.045]],.026,6,9),c.pad??0x17181a,.95)}
  const a=head(-1),b=head(1);T([[a[0]+.03,a[1]-.012,a[2]-.045],[b[0]-.03,b[1]-.012,b[2]-.045]]);T([[a[0]+.03,.245,-.34],[b[0]-.03,.25,.36]]);T([[b[0]-.03,.245,-.34],[a[0]+.03,.25,.36]]);T([[L+.06,-.23,-.40],[Rr-.06,-.23,-.40]]);T([[L+.17,.25,-.36],[Rr-.17,.25,-.36]]);T([[L+.08,-.75*ys,-.42],[Rr-.18,.2,-.38]])}
 // mirrors
 const mx=cx+(c.mirrorX||0),my=open?.115:.178,mf=topF+.015;R.mirror(k,'centre',mx,my,mf,c.mirrorW||.19,c.mirrorH||.05,.02,Math.atan2(-mx,mf)*.6,c.chrome?CHROME:0x101113);k.add('hard',tube([[mx,my+.02,mf+.02],[mx,topY-.01,topF+.02]],.006,4,6),c.chrome?CHROME:0x101113,.3,c.chrome?1:0);
 for(const s of[-1,1]){const X=cx+s*(hw+.095);R.mirror(k,s>0?'right':'left',X,-.175+dy,s>0?.66:.76,c.dm?.[0]||.15,c.dm?.[1]||.095,.03,s>0?-.42:.5,c.mirrorCol??BLACK,c.roundMirror);k.add('hard',tube([[X-s*.03,-.2+dy,(s>0?.66:.76)+.02],[cx+s*hw,-.26+dy,.70]],.012,5,8),c.mirrorCol??BLACK,.35)}
 R.dash=dash;R.so=so;
}
const lerpP=(a,b,t)=>[lerp(a[0],b[0],t),lerp(a[1],b[1],t),lerp(a[2],b[2],t)];

// =====================================================================================================================
// single seaters and tractor
// =====================================================================================================================
function f1(k,c,R){const w=f=>f>.55?lerp(.265,.13,smooth(.55,1.9,f)):lerp(.31,.265,smooth(-.3,.55,f)),rimY=f=>f>.55?lerp(-.168,-.34,smooth(.55,1.9,f)):lerp(-.075,-.168,smooth(-.15,.5,f));
 // tub walls, floor and nose top
 k.add('special',surf(26,24,(u,v)=>{const f=lerp(1.0,-.5,v),a=PI*(1+u),W=w(f);return[pw(cos(a),.5)*W,rimY(f)+pw(sin(a),.55)*(.60),f]}),0xffffff,.4);
 k.add('special',surf(18,20,(u,v)=>{const f=lerp(.70,1.95,v),a=PI*(1-u),W=w(f)+.035;return[pw(cos(a),.6)*W,rimY(f)-.05+pw(max(0,sin(a)),.7)*.05-(v===0?.012:0),f]}),0xffffff,.35);
 k.add('hard',surf(4,16,(u,v)=>{const f=lerp(.76,1.93,v);return[(u-.5)*.10*lerp(1,.5,v),rimY(f)+.0035-.0004,f]}),c.accent,.25);k.add('hard',surf(4,16,(u,v)=>{const f=lerp(.76,1.93,v);return[(u-.5)*.022*lerp(1,.5,v),rimY(f)+.0055,f]}),0xf2f2f0,.25);
 // padded cockpit rim and headrest
 const lip=[];for(const s of[1,-1]){const q=[-.42,-.2,.05,.3,.5,.62].map(f=>[s*(w(f)+.004),rimY(f)+.004,f]);if(s>0)lip.push(...q);else lip.push(...q.reverse())}lip.splice(6,0,[.13,-.163,.705],[-.13,-.163,.705]);k.add('hard',tube(lip,.0175,60,10),0x121316,.45);
 for(const s of[-1,1]){k.add('leather',surf(12,14,(u,v)=>{const f=lerp(.14,-.40,v),t=u*PI;return[s*(.262-.055*sin(t)*smooth(0,.25,v)),lerp(.055,-.20,u)*smooth(-.05,.3,v+.1)-(1-smooth(0,.3,v))*.07,f]}),0x24262b,.7);k.add('hard',stitch(t=>[s*(.207),-.07,lerp(.02,-.36,t)],30,.007,.0011),c.accent,.8)}k.add('leather',rb(.36,.24,.10,.04,5).translate(0,-.03,.34),0x24262b);
 // small deflector, dash bulkhead with switches, plaque
 k.add('glass',surf(20,4,(u,v)=>{const a=(u-.5)*2;return[a*.19*(1-.05*v),-.163+.018*v*(1-a*a*.6),.735-.10*a*a-.012*v]}),0xbfd6e0,.1,0,.16);
 k.in(0,-.265,.63,-.2,0,0,()=>{k.add('special',ext(rrect(.42,.15,.05),.012,.004,5),0xffffff,.35);for(const s of[-1,1])for(let i=0;i<3;i++)k.in(s*(.155+(i%2)*.03),.035-i*.033,-.006,0,0,0,()=>i===1?toggle(k,s>0,true):knob(k,.0085,.009,0x15161a,0xe6b422));k.add('atlas',label(.075,.037,'plaque').translate(0,.045,.0066))});
 k.metal(put(lathe([[.02,-.2],[.02,-.02],[.029,-.018],[.029,-.004],[.02,0]],18),0,c.wheel.y,c.wheel.f,-c.wheel.tilt),STEEL);
 // halo: hoop above the sight line; the centre strut is ghosted, as binocular vision sees it
 k.add('special',tube([[.40,-.13,-.52],[.385,.06,-.30],[.36,.128,.02],[.30,.143,.36],[.17,.136,.64],[0,.132,.74],[-.17,.136,.64],[-.30,.143,.36],[-.36,.128,.02],[-.385,.06,-.30],[-.40,-.13,-.52]],.0255,60,12,{sq:[.85,1.15]}),0xffffff,.35);k.add('glass',tube([[0,.115,.745],[0,-.04,.80],[0,-.215,.90]],u=>.013+.008*bump((u-1)/.5),14,10,{sq:[1.6,.7],up:[0,0,1]}),0x14161a,.35,0,.20);k.add('hard',tube([[.24,.166,.50],[.12,.157,.685],[0,.155,.745],[-.12,.157,.685],[-.24,.166,.50]],.0035,24,5),c.accent,.3);
 // mirrors on stalks, radio lead, drinks tube
 for(const s of[-1,1]){R.mirror(k,s>0?'right':'left',s*.50,-.115,.74,.15,.052,.035,-s*.5,c.accent);k.add('special',tube([[s*.46,-.145,.76],[s*.36,-.19,.78],[s*.25,-.2,.76]],.009,8,6,{sq:[.5,1.4]}),0xffffff,.35)}
 R.mirror(k,'centre',0,.092,.70,.13,.022,.012,0,0x101113);
 body(k,{ys:.72,legs:c.suit,top:c.suit,fy:-.62,foot:[[.07,1.0],[-.07,1.0]],knee:.46});for(const s of[-1,1])k.add('fabric',surf(3,12,(u,v)=>[s*(.10-.03*v)+(u-.5)*.055,lerp(-.17,-.42,v),lerp(-.03,.045,smooth(0,.3,v))]),c.accent,.8)
}
function kart(k,c,R){const T=(p,r=.0145,n=18)=>k.add('hard',tube(p,r,n,9),c.cageCol,.25,.7);
 // chassis rails, floor tray, bumpers
 for(const s of[-1,1]){T([[s*.16,-.80,1.0],[s*.20,-.80,.6],[s*.30,-.80,.1],[s*.27,-.79,-.55]]);T([[s*.30,-.78,.35],[s*.56,-.76,.32],[s*.58,-.75,-.12],[s*.30,-.78,-.15]],.011);k.add('hard',surf(10,14,(u,v)=>{const a=u*PI;return[s*(.40+.17*sin(a)),-.70+.095*cos(a),lerp(.42,-.28,v)*(1-.05*cos(a))]}),c.accent,.25)}
 k.add('special',surf(8,10,(u,v)=>[lerp(-.21,.21,u)*lerp(.75,1,v),-.785,lerp(1.02,.1,v)]),0xffffff,.4);T([[-.16,-.72,1.1],[-.13,-.70,1.17],[.13,-.70,1.17],[.16,-.72,1.1]],.012);
 // nose cone and steering fairing
 k.add('hard',surf(20,8,(u,v)=>{const s=u*2-1;return[s*.46,-.60-.17*v-.05*s*s,1.12-.24*s*s+.12*sin(v*PI)-.25*(1-v)*(1-v)*.2]}),c.accent,.22);
 k.add('hard',surf(18,16,(u,v)=>{const s=u*2-1,e=1-.25*v;return[s*.125*e*(1+.1*sin(v*PI)),lerp(-.215,-.60,v)-.02*s*s,lerp(.60,.80,v)+.03-.045*s*s]}),0xf2f2ee,.25);k.in(0,-.345,.632,.48-PI*.0,0,0,()=>k.add('atlas',label(.15,.075,'sticker').translate(0,.0,.010)));
 // column, tank, engine, seat
 k.metal(tube([[0,c.wheel.y,c.wheel.f],[0,-.56,.62],[0,-.76,.76]],.0095,10,8),STEEL);k.add('hard',rb(.2,.17,.2,.035,5).translate(0,-.69,-.40),0xd9d6c4,.35);k.add('hard',lathe([[.028,0],[.028,.018],[0,.02]],14).rotateX(-PI/2).translate(.04,-.605,-.40),RED,.4);
 k.in(.37,-.60,-.16,0,0,0,()=>{for(let i=0;i<9;i++)k.metal(rb(.16,.0055,.17,.002).translate(0,.02+i*.0135,0),0x9ba0a6,.5);k.metal(rb(.17,.17,.19,.03).translate(0,-.08,0),0x70757b,.5);k.add('hard',rb(.06,.045,.07,.012).translate(0,.16,0),RED,.4);k.add('hard',tube([[0,.155,.0],[.06,.17,-.09],[.09,.05,-.13]],.0045,10,6),0x111111,.6);k.metal(tube([[-.03,-.02,-.10],[-.03,-.04,-.28],[-.25,-.03,-.34],[-.55,-.05,-.33]],u=>.02+.022*bump((u-.75)/.25),20,10),0x8a7f74,.4);k.add('hard',lathe([[.05,0],[.055,.03],[.045,.055],[0,.06]],18).translate(0,-.05,.10),0x1a1a1c,.5)});
 k.add('hard',surf(22,18,(u,v)=>{const a=(u-.5)*PI,s=seatPt({x:0,ys:.86,bolster:.0},0,lerp(.16,.66,v));return[sin(a)*.225,s[1]+(1-cos(a))*.12*(1-v)-(1-cos(a))*.10*v,s[2]-.03+(1-cos(a))*.13*v]}),0x17181b,.25);k.add('leather',surf(10,14,(u,v)=>{const s=seatPt({x:0,ys:.86,bolster:0},0,lerp(.2,.7,v),.012);return[(u-.5)*.26,s[1],s[2]]}),0x2a2c31);
 k.metal(tube([[-.5,-.75,-.5],[.5,-.75,-.5]],.016,2,10),STEEL);body(k,{ys:.86,legs:c.suit,top:c.suit,fy:-.72,foot:[[.13,.86],[-.13,.86]],knee:.42});
 R.mirror(k,'centre',-.115,-.205,.60,.062,.034,.012,.2,0x141518);k.add('hard',tube([[-.115,-.22,.61],[-.09,-.26,.64]],.004,3,6),0x141518,.4)}
function tractor(k,c,R){const paint=c.dash,y0=c.dy;
 // sheet-metal cowl, pressed instrument panel
 k.add('hard',surf(22,12,(u,v)=>{const a=PI*(1-u),f=lerp(1.15,.70,v);return[pw(cos(a),.6)*.225,-.62+y0+pw(max(0,sin(a)),.6)*lerp(.225,.245,v),f]}),paint,.32,.1);k.add('hard',tube([[-.23,-.62+y0,.70],[-.215,-.43+y0,.70],[-.12,-.372+y0,.70],[.12,-.372+y0,.70],[.215,-.43+y0,.70],[.23,-.62+y0,.70]],.009,30,8),paint,.32,.1);
 k.in(0,-.485+y0,.705,-.42,0,0,()=>{k.add('hard',ext(rrect(.40,.215,.05),.012,.004,5).translate(0,0,-.0075),0x22262a,.5,.2);for(const g of c.gauges)R.needles.push(gauge(k,g,'chrome'));k.add('dyn',live(.075,.0094,'warn').translate(0,-.083,.007));k.add('atlas',label(.07,.035,'plaque').translate(-.145,-.078,.0066));k.in(.15,-.075,-.006,0,0,0,()=>{k.metal(lathe([[.013,0],[.013,.004],[.005,.005]],14));k.chrome(rb(.003,.014,.022,.001).translate(0,0,.014))});k.in(.115,-.078,-.006,0,0,0,()=>toggle(k,true));k.in(.182,-.078,-.006,0,0,0,()=>button(k,0,0,.011,RED,0))});
 // steering column, gearbox hump, footplates, mudguards
 k.add('hard',tube([[0,c.wheel.y,c.wheel.f+.01],[0,-.62+y0,.62],[0,-.80,.72]],u=>lerp(.017,.030,u),10,10),0x2a2d30,.45,.3);k.add('hard',surf(16,12,(u,v)=>{const a=PI*(1-u);return[pw(cos(a),.6)*.15,-1.18+pw(max(0,sin(a)),.6)*lerp(.33,.38,v),lerp(.80,-.35,v)]}),0x6d7276,.55,.5);for(let i=0;i<8;i++)k.metal(lathe([[.009,0],[.009,.007],[0,.008]],6).rotateX(-PI/2).translate((i%2?1:-1)*.10,-.835,-(.55-floor(i/2)*.17)),0x53585c);
 for(const s of[-1,1]){k.add('special',surf(8,10,(u,v)=>[s*lerp(.15,.50,u),-1.10,lerp(.70,.02,v)]),0x8b9094,.6,.6);k.add('hard',surf(8,22,(u,v)=>{const a=lerp(-.15,2.5,v);return[s*lerp(.44,.76,u)-.14*0,-1.0+sin(a)*.60-.012*bump((u-.5)/.5)*0-.03*smooth(.85,1,u),-.12+cos(a)*.60]}),paint,.32,.1);k.add('hard',surf(4,16,(u,v)=>{const a=lerp(.15,2.5,v),r=lerp(.60,.35,u);return[s*.44,-1.0+sin(a)*r,-.12+cos(a)*r]}),paint,.35,.1);k.chrome(tube([[s*.50,-.41,.02],[s*.50,-.35,-.04],[s*.50,-.35,-.22],[s*.50,-.42,-.28]],.010,14,8))}
 // pan seat on a sprung bar
 k.add('hard',surf(20,14,(u,v)=>{const a=u*TAU,r=v*.235;return[cos(a)*r,-.70+.09*v*v+(sin(a)>.2?.13*smooth(.55,1,v)*smooth(.2,.8,sin(a)):0),-.10-sin(a)*r*.86]},{cu:1}),0xd9b23a,.35,.1);k.add('leather',surf(18,8,(u,v)=>{const a=u*TAU,r=v*.185;return[cos(a)*r,-.665+.05*v*v-.02*smooth(.9,1,v),-.09-sin(a)*r*.8]},{cu:1}),0x2a221c);k.metal(tube([[0,-.72,-.12],[0,-.86,-.3],[0,-.95,.0]],.018,10,8,{sq:[.4,1.4]}),STEEL);
 // hydraulic quadrant and hand levers with coloured knobs
 const lev=(x,f,y,tx,ty,tf,q,r=.017)=>{k.metal(tube([[x,y,f],[lerp(x,tx,.5)+.01,lerp(y,ty,.5),lerp(f,tf,.45)],[tx,ty,tf]],u=>lerp(.0085,.006,u),10,8),STEEL);k.add('hard',ball(r,14,10).scale(1,1.15,1).translate(tx,ty+.008,-tf),q,.22)};
 k.metal(surf(8,14,(u,v)=>{const a=lerp(.3,2.8,v),r=lerp(.13,.10,u);return[.315,-.80+sin(a)*r,.20+cos(a)*r]}),0x9a9fa4);lev(.33,.20,-.80,.34,-.505,.33,RED);lev(.365,.20,-.80,.375,-.52,.24,0xe0b020);lev(.40,.20,-.80,.41,-.53,.15,0x2f6fc0);lev(-.10,.56,-.80,-.29,-.50,.50,0xf0efe8,.015);lev(.06,.70,-.62,.185,-.405+y0,.55,0xe2702a,.012);k.metal(tube([[.24,-.88,.45],[.27,-.70,.36],[.28,-.60,.30]],.009,8,8),STEEL);k.add('hard',tube([[.275,-.65,.33],[.285,-.57,.285]],.014,5,8),0x101010,.6);
 // exhaust stack beyond the bonnet edge, lamps, mirrors on arms
 k.add('hard',tube([[-.30,-.62,1.30],[-.30,-.32,1.30]],.022,4,10),0x3a3431,.7,.4);body(k,{ys:1.05,legs:0x35506f,top:0x7a3b32,shoe:0x2f4a2b,fy:-1.10,foot:[[.24,.50],[-.24,.50]],knee:.40});
 for(const s of[-1,1]){const x=s*.58;k.add('hard',tube([[s*.46,-.44,.25],[x-s*.04,-.30,.46],[x,-.17,.60]],.007,12,8),0x1a1a1a,.4);R.mirror(k,s>0?'right':'left',x,-.12,.60,.13,.13,.016,s>0?-.45:.45,0x1a1a1a,true)}
 k.add('hard',tube([[-.21,-.40+y0,.72],[-.37,-.29,.70],[-.40,-.20,.68]],.005,10,6),0x1a1a1a,.4);R.mirror(k,'centre',-.40,-.165,.67,.10,.055,.012,.3,0x1a1a1a)}

// =====================================================================================================================
// cabin recipes
// =====================================================================================================================
const big=(slot,kind,x,y,r,o={})=>({slot,kind,x,y,r,a0:-128,a1:128,...o}),tiny=(slot,kind,x,y,r,words,o={})=>({slot,kind,x,y,r,a0:-55,a1:55,max:4,step:2,sub:2,words,name:kind==='fuel'?'FUEL':'TEMP',...o});
const speedo=(slot,x,y,r,mx,o)=>big(slot,'speed',x,y,r,{max:mx,step:mx>120?20:10,sub:mx>120?4:2,name:'mph',...o}),tacho=(slot,x,y,r,mx,o)=>big(slot,'rpm',x,y,r,{max:mx,step:1,sub:2,red:.86,name:'x1000',unit:'r/min',...o});
const four=(mx,rv,o={})=>[speedo('d0',.088,0,.05,mx,o),tacho('d1',-.088,0,.05,rv,o),tiny('s0','fuel',-.0215,.028,.0195,['E','½','F'],{red:null}),tiny('s1','temp',.0215,.028,.0195,['C','','H'],{red:.85})];
const NOTES=[['Cockpole Green 1','120 L3 > crest','R4 tightens','!! CAUTION gate','80 R2 dont cut','L6 / hedge','200 flat','HP left, pub'],['Crazies Hill SS2','R5 100','!! L3 ice','into R4 long','60 K left ford','L2 slippy','150 crest','finish']];
const SW=['IGN','FUEL','FAN','LAMP','WIPE','DEMIST'],GL={glove:0x16171a,thread:0xb8bcc2},W0={y:-.312,f:.44,tilt:.38,max:1.6,r:.18,t:.0165,grip:.14};
const CABINS={
 hatch:{eye:[.3675,1.22,.10],hw:.80,run:saloon,special:'tartan',profile:'soft',dash:0x2d3036,lower:0x202226,lining:0xb9b6ad,accent:0xc4242a,thread:0xc4242a,seatC:0x1c1d20,seatMat:'fabric',seatTrim:0xffffff,bolster:.055,doorIn:0x2a2c31,strip:'hard',stripCol:0x8f959c,stripMetal:.8,ventTrim:0x3a3d42,bezel:'alu',dials:'sport',gauges:four(160,8),cluster:{lcd:[0,-.022,.052],warn:[0,-.0605,.15]},stack:{radio:1,buttons:1,climate:1},console:1,wheelKind:'sport',shifter:'H',lever:[-.335,-.50,.42],live:'road',hand:{glove:0x1b1c1f,thread:0xc4242a},sleeve:0x343b49,legs:0x2a3550,extra:'hatch'},
 rally:{eye:[.378,1.21,.10],hw:.80,run:saloon,special:'carbon',profile:'soft',dash:0x26272a,lower:0x18191b,lining:0xd9dcde,frame:0xd9dcde,accent:0xf0b020,race:1,cage:1,cageCol:0xe8eaec,seatC:0x1b1c20,seatIn:0x22252c,seatMat:'fabric',bolster:.075,belt:0x1d56c8,plainDoor:1,door:0x1c1d20,strip:'special',ventTrim:0x2b2d31,bezel:'black',dials:'white',gauges:[speedo('d0',.088,0,.05,160),tacho('d1',-.088,0,.05,8),tiny('s0','fuel',-.0215,.028,.0195,['E','½','F'],{red:null}),tiny('s1','temp',.0215,.028,.0195,['C','','H'],{red:.85})],cluster:{lcd:[0,-.022,.052],warn:[0,-.0605,.15]},stack:{vents:false,switches:1,swY:.06,swMat:'special',mat:'grain',c:0x1c1d20},wheelKind:'rally',shifter:'seq',lever:[-.245,-.335,.42],live:'amber',codriver:1,hand:{glove:0x1b1c20,back:0x1d56c8,cuff:0x1d56c8,strap:0xf0b020,knuckle:0x26282d},sleeve:0x1d3f94,band:0xf0b020,legs:0x1d3f94,suit:0x1d3f94,extra:'rally',notes:0,sticker:['CREW 44','#f0b020','#15171a'],stickerDash:1},
 wrc:{eye:[.37,1.2,-.12],hw:.82,run:saloon,special:'carbon',profile:'boxy',dashMat:'fabric',dash:0x2b2d31,lower:0x202226,dashRough:1,lining:0x24262a,roofMat:'special',accent:0xe23b2e,race:1,cage:1,cageCol:0x3b3f45,pad:0xe23b2e,seatC:0x202227,seatIn:0x2c2f36,seatMat:'fabric',bolster:.085,belt:0xd8261d,plainDoor:1,doorMat:'special',door:0xffffff,strip:'special',noGlove:1,ventTrim:0x2b2d31,cowl:false,recess:.02,dials:'sport',gauges:[],cluster:{plate:false},stack:{vents:false,switches:1,swY:.05,swMat:'special',mat:'special',c:0xffffff,turn:.22},pod:0x141518,wheelKind:'rally',shifter:'seq',lever:[-.225,-.285,.45],tallbrake:1,live:'race',stalks:false,codriver:1,hand:{glove:0x24262b,back:0xe8e9ea,cuff:0xe23b2e,strap:0xe23b2e,knuckle:0xe23b2e},sleeve:0xe8e9ea,band:0xe23b2e,legs:0x23262d,suit:0xe4e6e8,extra:'wrc',notes:1,sticker:['STAGE 7','#e23b2e','#fff']},
 groupb:{eye:[.38,1.24,-.15],hw:.81,run:saloon,special:'tartan2',profile:'boxy',dash:0x3a2f27,lower:0x2a2320,lining:0xcfc4ac,accent:0xe07a1f,race:1,cage:1,cageCol:0xf2efe6,pad:0x2a2320,seatC:0x23201f,seatMat:'fabric',seatTrim:0xffffff,bolster:.055,belt:0x1b1b1d,plainDoor:1,door:0x3a2f27,strip:'hard',stripCol:0x9a9ea3,stripMetal:.8,ventTrim:0x1b1b1d,cowl:{w:.215,h:.172,sq:.2},bezel:'black',dials:'amber',gauges:[speedo('s2',.135,.012,.036,160),tacho('d1',0,.004,.052,9),big('s3','boost',-.135,.012,.036,{max:2,step:.5,sub:5,name:'bar',red:.8}),tiny('s0','fuel',.083,-.046,.0165,['E','½','F']),tiny('s1','temp',-.083,-.046,.0165,['C','','H'],{red:.85})],cluster:{w:.39,h:.145,mat:'hard',c:0x8b8f94,r:.45,m:.8,warn:[0,-.0615,.09]},stack:{vents:true,switches:1,swY:.0,mat:'hard',c:0x8b8f94,r:.5,swCol:0x26231f},wheelKind:'groupb',shifter:'H',lever:[-.33,-.43,.42],live:'amber',codriver:1,hand:{glove:0xc99a5b,back:0x2a2320,cuff:0xc99a5b,thread:0x2a2320},sleeve:0xe9e2d0,band:0xe07a1f,legs:0xe9e2d0,suit:0xe9e2d0,extra:'groupb',notes:0,sticker:['TURBO','#e07a1f','#1b1512'],stickerDash:1},
 gt:{eye:[.36,1.03,-.22],hw:.80,run:saloon,special:'carbon',profile:'soft',dashMat:'fabric',dash:0x232428,lower:0x1b1c1f,dashRough:1,lining:0x1d1e21,accent:0x18b4a6,thread:0x18b4a6,race:1,cage:1,cageCol:0x55595f,seatC:0x1d1e22,seatIn:0x2b2e33,seatMat:'fabric',bolster:.085,belt:0x18b4a6,doorMat:'fabric',door:0x1b1c1f,doorIn:0x232428,strip:'special',roundVents:1,ventTrim:0x4a4d52,bezel:'alu',dials:'sport',gauges:[tacho('d1',0,-.002,.056,9),tiny('s0','fuel',-.105,.0,.028,['E','½','F']),tiny('s1','temp',.105,.0,.028,['C','','H'],{red:.85})],cluster:{mat:'special',c:0xffffff,r:.35,warn:[0,-.0665,.10]},stack:{switches:1,swY:-.0,swMat:'special',mat:'special',c:0xffffff,turn:.18},console:2,wheelKind:'gt',wheel:{max:1.35,r:.166,t:.017,grip:.12},shifter:'paddle',live:'race',stalks:false,hand:{glove:0x1b1c20,back:0x18b4a6,cuff:0x1b1c20,strap:0x18b4a6,knuckle:0x2a2c31},sleeve:0xdfe3e6,band:0x18b4a6,legs:0xdfe3e6,sticker:['GT 27','#18b4a6','#0c0d0f']},
 classic:{eye:[.34,1.11,.40],hw:.73,run:saloon,special:'wood',profile:'metal',open:1,dashMat:'leather',dash:0x4b2a1c,lower:0x3c2217,lining:0x20201f,accent:0x7a1f1c,seatC:0x7a3f22,seatMat:'leather',pleat:'x',seatThread:0xe8d6b0,bolster:.03,headrest:false,crank:1,chrome:1,door:0x4b2a1c,doorIn:0x7a3f22,carpet:0x4a1f1c,cowl:false,recess:0,bulge:0,split:4.6,roundVents:1,ventTrim:CHROME,bezel:'chrome',dials:'classic',gauges:[speedo('d0',.088,.0,.052,140),tacho('d1',-.088,.0,.052,7),tiny('s0','fuel',0,.030,.021,['E','½','F']),tiny('s1','temp',0,-.022,.021,['C','','H'],{red:.88})],cluster:{plate:false,warn:[0,-.0545,.05]},noGlove:0,wheelKind:'classic',wheel:{r:.19,t:.0125,y:-.318,max:1.7},shifter:'H',lever:[-.27,-.50,.40],live:'classic',roundMirror:1,dm:[.11,.11],mirrorCol:CHROME,mirrorW:.17,radio:'old',hand:{glove:0xb98349,back:0xd9b98a,cuff:0xb98349,strap:0x6b4324,thread:0x6b4324},sleeve:0x5a6b4c,legs:0x6d6248,shoe:0x5a3520,extra:'classic',plaque:'ROADSTER',hub:'#16361f'},
 muscle:{eye:[.4,1.21,-.32],hw:.84,run:saloon,special:'wood',profile:'boxy',dash:0x141416,lower:0x101011,lining:0x1c1c1e,accent:0xd0402a,seatC:0x121214,seatIn:0x18181b,seatMat:'leather',pleat:'v',seatThread:0x38383c,bolster:.025,crank:1,chrome:1,door:0x141416,doorIn:0x1a1a1d,strip:'special',cowl:{w:.215,h:.17,sq:.28},roundVents:1,ventTrim:CHROME,bezel:'chrome',dials:'classic',gauges:[speedo('d0',.092,.0,.054,160),tacho('d1',-.092,.0,.054,7),tiny('s0','fuel',0,.03,.021,['E','½','F']),tiny('s1','temp',0,-.021,.021,['C','','H'],{red:.88}),big('s3','boost',0,0,.034,{off:[-.225,-.20,.62],max:3,step:1,sub:4,name:'shift'})],cluster:{w:.40,h:.145,mat:'special',c:0xffffff,r:.3,warn:[0,-.0555,.05]},stack:{radio:1,climate:1,mat:'special',c:0xffffff,r:.3},console:1,wheelKind:'muscle',wheel:{r:.186,t:.0145,max:1.7},shifter:'H',lever:[-.36,-.47,.42],knob:'T',live:'classic',mirrorCol:CHROME,dm:[.14,.085],mirrorW:.22,radio:'old',hand:{glove:0x2a1c14,back:0x3a271b,cuff:0x2a1c14,thread:0xcaa06a},sleeve:0x2d4a78,legs:0x34486b,extra:'muscle',plaque:'V8 POWER'},
 van:{eye:[.4095,1.55,-.62],hw:.86,run:saloon,special:'card',profile:'boxy',dash:0x3a3e44,lower:0x2b2e33,lining:0xc9c8c2,accent:0xe8872a,seatC:0x2d333d,seatIn:0x46536a,seatMat:'fabric',bolster:.035,carpet:0x141516,flat:1,ventTrim:0x1b1d20,bezel:'black',dials:'sport',gauges:four(110,6),cluster:{lcd:[0,-.022,.052],warn:[0,-.0605,.15]},stack:{radio:1,buttons:1,climate:1,mat:'grain',c:0x2b2e33,r:.8},wheelKind:'van',wheel:{r:.2,t:.0155,tilt:.55,y:-.325,max:1.7},shifter:'H',lever:[-.27,-.40,.50],live:'green',dm:[.15,.21],hand:{glove:0x3b3f46,back:0xe8872a,cuff:0x3b3f46,thread:0x23262b},sleeve:0x24508c,band:0xf2e94a,legs:0x2a2d33,extra:'van',plaque:'PARCELS',plaqueBg:'#c9ccd0'},
 buggy:{eye:[.3,1.32,-.2],hw:.72,run:saloon,special:'brushed',profile:'metal',dashMat:'special',dash:0xa9aeb4,lower:0x8c9197,dashRough:.42,lining:0x2a2c2f,tubeFrame:1,roofMat:'hard',accent:0x35b34a,race:1,cage:1,cageCol:0x35b34a,pad:0x17181a,seatC:0x1c1d20,seatIn:0x2d3036,seatMat:'leather',bolster:.075,belt:0x35b34a,doors:false,screen:false,carpet:0x3a342c,flat:1,noGlove:1,cowl:false,recess:0,bulge:0,bezel:'alu',dials:'white',gauges:[tacho('d1',.0,.004,.048,8),speedo('s2',.105,.0,.036,100,{step:20,sub:4}),tiny('s0','fuel',-.088,.022,.021,['E','½','F']),tiny('s1','temp',-.088,-.028,.021,['C','','H'],{red:.85})],cluster:{w:.33,h:.14,c:0x15171a,warn:[.03,-.058,.07]},stack:{vents:false,switches:1,swY:.05,mat:'special',c:0x8f959b,r:.42,swCol:0x1a1c1f},ventTrim:0x2b2d31,wheelKind:'rally',stalks:false,shifter:'seq',lever:[-.245,-.36,.42],live:'green',mirrorW:.26,dm:[.13,.08],hand:{glove:0x2a2c30,back:0x35b34a,cuff:0x35b34a,knuckle:0x17181a,strap:0x17181a},sleeve:0xc9b48c,band:0x35b34a,legs:0xc9b48c,shoe:0x4a3a28,extra:'buggy',sticker:['MUD PIE','#35b34a','#0f1510']},
 milkfloat:{eye:[.38,1.45,.95],hw:.80,run:saloon,special:'gingham',profile:'boxy',dashMat:'hard',dash:0x7fbcdc,lower:0xf1e8d0,dashRough:.3,split:5.3,lining:0xf4ecd8,roofMat:'hard',pillarMat:'hard',accent:0x5aa6cf,seatC:0x5f9fc4,seatPipe:0xf4ecd8,seatMat:'leather',seatTrim:0xffffff,bench:1,plainDoor:1,doorMat:'hard',door:0xf1e8d0,carpet:0x59605f,flat:1,noGlove:1,cowl:{w:.115,h:.095,sq:.8},ventTrim:0xf1e8d0,roundVents:1,bezel:'chrome',dials:'cream',gauges:[speedo('d0',.0,.004,.056,40,{step:5,sub:5}),tiny('s0','fuel',0,0,.034,['0','½','1'],{off:[.185,-.255,.60],name:'BATTERY'}),tiny('s1','temp',0,0,.034,['C','','H'],{off:[-.185,-.255,.60],red:.85})],pod:0xf1e8d0,cluster:{w:.17,h:.14,c:0xf1e8d0,r:.35,warn:[0,-.064,.06]},wheelKind:'float',wheel:{r:.2,t:.0115,tilt:.6,y:-.325,max:1.7},shifter:'FR',lever:[-.285,-.40,.53],live:'green',dm:[.12,.16],mirrorCol:0xf1e8d0,hand:{glove:0xf2efe6,back:0xf7f4ec,cuff:0xf2efe6,strap:0x5aa6cf,thread:0x9fb7c4},sleeve:0xf4f2ea,band:0x5aa6cf,legs:0x2f3e52,extra:'milkfloat',plaque:'FRESH MILK',plaqueBg:'#f4ecd8',hub:'#5aa6cf'},
 tractor:{eye:[.14,1.72,.62],hw:.62,run:tractor,special:'plate',dash:0xb8382a,lower:0x2a2d30,accent:0xb8382a,bezel:'chrome',dials:'classic',gauges:[tacho('d1',0,.018,.056,3,{step:.5,sub:5}),speedo('d0',.115,.02,.044,60),tiny('s0','fuel',-.095,.045,.028,['E','½','F']),tiny('s1','temp',-.095,-.02,.028,['C','','H'],{red:.88}),],wheelKind:'tractor',wheel:{r:.2,t:.0125,tilt:.92,y:-.40,f:.50,max:1.8,grip:-.05},shifter:'H',lever:[-.13,-.56,.42],knob:'ball',live:'classic',hand:{glove:0xb98d55,back:0xc9a26a,cuff:0x8a5a34,strap:0x6b4324,thread:0x6b4324},sleeve:0x7a3b32,band:0x5d2a24,noWipers:1,plaque:'FIELD KING',legsDone:1},
 f1:{eye:[0,.9,-.12],hw:.4,run:f1,special:'carbon',lower:0x17181a,accent:0xe2331f,suit:0xe6e8ea,gauges:[],dials:'sport',wheelKind:'f1',wheel:{r:.142,t:.0165,tilt:.30,y:-.262,f:.42,max:1.35,grip:.05},shifter:'paddle',live:'f1',hand:{glove:0xe2331f,back:0xf0f1f2,cuff:0xe2331f,strap:0x17181a,knuckle:0x17181a,thread:0xffffff},sleeve:0xe6e8ea,band:0xe2331f,noWipers:1,legsDone:1,elbow:[.235,-.42,.04],plaque:'CHASSIS 01',plaqueBg:'#c9ccd0'},
 kart:{eye:[0,.9,-.18],hw:.5,run:kart,special:'carbon',lower:0x17181a,accent:0xf0c419,cageCol:0x2a2d31,suit:0x1c2a55,gauges:[],dials:'sport',wheelKind:'kart',wheel:{r:.145,t:.0145,tilt:.55,y:-.315,f:.42,max:1.3,grip:.1},shifter:'none',live:'race',hand:{glove:0x1c2a55,back:0xf0c419,cuff:0x1c2a55,strap:0xf0c419,knuckle:0x15171c},sleeve:0x1c2a55,band:0xf0c419,noWipers:1,legsDone:1,elbow:[.26,-.48,.06],sticker:['44','#f7f6f0','#15171a']},
};
export const INTERIOR_IDS=Object.keys(CABINS);

/** finishing touches that make each saloon its own */
const EXTRA={
 hatch(k,c,R){const x=c.cx+.03;k.add('hard',tube([[x,.15,.455],[x,.095,.452]],.0009,2,4),0xe8e8e8,.8);k.add('hard',put(ext(treeShape(),.003,.001),x,.045,.452,0,.35),0x2f8f4a,.8)},
 rally(k,c,R){trip(k,c);extinguisher(k,c);lampStalk(k,c)},wrc(k,c,R){k.in(0,-.232+c.dy,.60,-.24,0,0,()=>{k.add('special',ext(rrect(.18,.124,.014),.022,.006,4).translate(0,-.004,-.013),0xffffff,.35);k.add('dyn',live(.15,.09375,'main').translate(0,-.008,.0005));k.add('dyn',live(.15,.0145,'leds').translate(0,.0475,.0005))});
  k.in(.215,-.30+c.dy,.60,-.2,-.25,0,()=>{k.add('special',ext(rrect(.12,.10,.012),.012,.004),0xffffff,.35);[[0,0xd22d24],[1,0x2ba84a],[2,0xe6b422],[3,0x2a6bd6],[4,0xf1f1ee],[5,0xe0662a]].forEach(([i,q])=>button(k,(i%3-1)*.035,.02-floor(i/3)*.04,.0125,q,.0058))});trip(k,c);extinguisher(k,c);k.add('hard',tube([[c.cx-.05,.235,.1],[c.cx-.05,.19,.02],[c.cx-.05,.2,-.2]],.032,10,10),0x1b1c1f,.5)},
 groupb(k,c,R){trip(k,c);extinguisher(k,c);lampStalk(k,c);k.in(2*c.cx+.02,-.275+c.dy,.615,-.12,.1,0,()=>{k.add('hard',ext(rrect(.2,.075,.008),.012,.003),0x8b8f94,.45,.8);for(let i=0;i<12;i++)k.add('hard',bx(.011,.019,.009).translate(-.075+(i%6)*.03,.017-floor(i/6)*.034,.008),[0xd22d24,0x2a6bd6,0xe6b422,0x2ba84a][i%4],.35)})},
 classic(k,c,R){k.add('special',surf(40,6,(u,v)=>{const e=min(u,1-u,v*.3,(1-v)*.3);return R.dash(lerp(c.cx-c.hw+.02,c.cx+c.hw-.02,u),lerp(4.75,7.2,v)/9,.005*smooth(0,.012,e))}),0xffffff,.3);for(const v of[4.7,7.25])k.chrome(tube([...Array(9)].map((_,i)=>R.dash(lerp(c.cx-c.hw+.02,c.cx+c.hw-.02,i/8),v/9,.004)),.0028,40,6));
  k.in(c.cx,-.335+c.dy,.672,-.12,.08,0,()=>{k.add('hard',ext(rrect(.2,.076,.008),.01,.003),0x141311,.3);k.add('atlas',label(.19,.0653,'radio').translate(0,.0,.0054));for(const s of[-1,1])k.in(s*.079,.0,-.0055,0,0,0,()=>knob(k,.0115,.014,CREAM))});for(let i=0;i<4;i++)k.in(c.cx-.075+i*.05,-.392+c.dy,.683,0,0,0,()=>{k.chrome(lathe([[.009,0],[.009,.003],[.004,.004],[.004,.012]],12));k.add('hard',ball(.0075,10,8).translate(0,0,.018),[0x111111,0x111111,0xf0e8d0,0x7a1f1c][i],.25)});
  k.add('hard',tube([[c.cx-c.hw+.12,-.33,.655],[c.cx-c.hw+.14,-.31,.61],[c.cx-.25,-.31,.61],[c.cx-.23,-.33,.655]],.0095,16,8),0x111111,.4);k.add('leather',tube([[c.cx-c.hw+.02,-.25,-.42],[c.cx-c.hw*.6,-.20,-.62],[c.cx+c.hw*.6,-.20,-.62],[c.cx+c.hw-.02,-.25,-.42]],u=>.05+.012*sin(u*40),36,10),0x1d1c1a,.8)},
 muscle(k,c,R){const x=c.cx+.045;for(const[i,a]of[[0,.3],[1,-.2]]){const X=x+i*.05,Y=.062-i*.022;k.add('hard',tube([[x+.01,.155,.455],[X,Y+.024,.455]],.0009,3,4),0xeeeeee,.8);k.in(X,Y,.455,a,.5+a,a,()=>{k.add('fabric',rb(.042,.042,.042,.008,5),0xf3f1ea,1);for(const[p,q]of[[0,0],[.010,.010],[-.010,-.010],[.010,-.010],[-.010,.010]]){k.add('hard',new THREE.CircleGeometry(.0036,8).translate(p,q,.0216),0x111111,.9);k.add('hard',new THREE.CircleGeometry(.0036,8).rotateY(PI/2).translate(.0216,p,q),0x111111,.9)}})}},
 van(k,c,R){const p=2*c.cx;k.in(p,-.50,.10,0,.2,0,()=>{k.add('special',rb(.36,.24,.28,.004),0xb58a58,.9);k.add('hard',rb(.05,.2415,.2815,.002),0xd9c79a,.4);k.add('atlas',label(.12,.06,'plaque').translate(.09,.03,.1415))});k.in(p-.03,-.33,.12,0,-.25,0,()=>{k.add('special',rb(.24,.10,.18,.004),0xa87c4c,.9);k.add('hard',rb(.2415,.1015,.03,.002),0x3f7fc4,.4)});
  k.in(c.cx-.36,-.232+c.dy,.80,-1.22,.25,0,()=>{k.add('hard',rb(.2,.27,.006,.003),0x7a5230,.7);k.add('atlas',label(.17,.215,'notes').translate(0,-.012,.0042));k.metal(rb(.07,.025,.014,.004).translate(0,.118,.008))});k.in(c.cx+.115,-.205+c.dy,.63,-.2,.35,0,()=>{k.add('hard',ext(rrect(.125,.078,.01),.014,.004).translate(0,.0,0),0x0c0d0f,.2);k.add('atlas',label(.112,.062,'map').translate(0,0,.0073));k.add('hard',tube([[0,-.03,.01],[0,-.06,.03]],.006,3,6),0x101113,.5)});
  k.in(c.cx-.02,-.61,.36,-PI/2,0,0,()=>{k.add('hard',lathe([[0,0],[.030,0],[.038,.10],[.040,.104],[.036,.108],[.034,.112],[0,.112]],18),0xf3f0e8,.6);k.add('hard',lathe([[.0325,.03],[.0365,.075],[.0355,.075]],18),0x8a5a34,.9)})},
 buggy(k,c,R){extinguisher(k,c);for(const s of[-1,1]){const X=c.cx+s*(c.hw-.05);for(let i=0;i<7;i++){k.add('fabric',tube([[X,-.08-i*.055,.42],[X+s*.015,-.09-i*.055,.0],[X,-.08-i*.055,-.34]],.008,6,4,{sq:[1,.3]}),0x141518,.9);k.add('fabric',tube([[X,-.06,.40-i*.115],[X+s*.014,-.25,.40-i*.115],[X,-.44,.40-i*.115]],.008,5,4,{sq:[.3,1]}),0x141518,.9)}}
  k.in(c.cx-.33,-.335,.66,-.1,.1,0,()=>{k.add('atlas',label(.16,.08,'sticker'))});for(const s of[-1,1])k.add('hard',tube([[c.cx+s*.3,-.32,.95],[c.cx+s*.26,-.42,1.12],[c.cx+s*.22,-.62,1.2]],.018,10,8),c.cageCol,.38,.15)},
 milkfloat(k,c,R){const p=2*c.cx;k.in(p+.02,-.545,.08,0,.12,0,()=>{for(const y of[0,.06,.12])k.add('hard',frameRing(.34,.25,.012,.008,.012).rotateX(PI/2).translate(0,y-.07,0),0x5aa6cf,.35);for(const x of[-.16,.16])for(const z of[-.115,.115])k.add('hard',rb(.012,.14,.012,.003).translate(x,-.01,z),0x5aa6cf,.35);
   for(let i=0;i<4;i++)for(let j=0;j<3;j++){const g=lathe([[0,0],[.033,0],[.035,.01],[.035,.10],[.028,.135],[.017,.16],[.0165,.185],[.019,.19]],14).rotateX(-PI/2).translate(-.12+i*.08,-.08,-.08+j*.08);k.add('hard',g,0xf8f6ee,.12);k.metal(lathe([[.0195,0],[.0195,.009],[.012,.011],[0,.011]],12).rotateX(-PI/2).translate(-.12+i*.08,.106,-.08+j*.08),[0xc8352c,0xc9ced6,0x3f7fc4][(i+j)%3],.3)}});
  const q=[0xd8452f,0xf2c230,0x4aa35a,0x3f7fc4,0xf4f0e4],a=R.head(-.92),b=R.head(.92),y=t=>lerp(a[1],b[1],t)-.012-.02*sin(((t*3)%1)*PI);k.add('hard',tube([...Array(25)].map((_,i)=>{const t=i/24;return[lerp(a[0],b[0],t),y(t),.425]}),.0014,48,4),0xf4f0e4,.8);for(let i=0;i<17;i++){const t=(i+.5)/17,sh=new THREE.Shape();sh.moveTo(-.017,0);sh.lineTo(.017,0);sh.lineTo(0,-.034);sh.lineTo(-.017,0);k.add('hard',ext(sh,.0016,.0003,1,1).translate(lerp(a[0],b[0],t),y(t),-.424),q[i%5],.8)}
  k.in(c.cx-.14,-.232+c.dy,.70,-PI/2,0,0,()=>{k.add('hard',lathe([[0,0],[.02,0],[.026,.03],[.018,.055],[.021,.066]],16),0xf4f0e4,.2)});for(const[dx,dyy,df,qq]of[[-.018,.12,0,0xf2c230],[.016,.112,.012,0xe87ba0],[.004,.10,-.02,0xffffff]]){const X=c.cx-.14+dx,Y=-.232+c.dy+dyy-.035,FF=.70+df;k.add('hard',tube([[c.cx-.14,-.19+c.dy,.70],[X,Y,FF]],.0016,4,4),0x3f8a45,.7);k.in(X,Y,FF,-.5,0,0,()=>{for(let i=0;i<7;i++){const an=i/7*TAU;k.add('hard',ball(.0072,7,5).scale(1.2,.8,.4).rotateZ(an).translate(cos(an)*.0115,sin(an)*.0115,0),qq,.7)}k.add('hard',ball(.0062,8,6).translate(0,0,.002),0xe0962a,.7)})}
  k.in(c.cx-.27,-.315+c.dy,.606,-.05,0,0,()=>{k.add('atlas',label(.15,.075,'plaque'));k.chrome(frameRing(.158,.083,.008,.004,.005))})},
};
function treeShape(){const s=new THREE.Shape(),p=[[-.005,-.045],[-.005,-.032],[-.026,-.032],[-.013,-.012],[-.021,-.012],[-.009,.008],[-.015,.008],[0,.04]];s.moveTo(...p[0]);for(const q of p.slice(1))s.lineTo(...q);for(const q of p.slice(0,-1).reverse())s.lineTo(-q[0],q[1]);s.lineTo(...p[0]);return s}
/** co-driver's trip meter and stopwatch */
function trip(k,c){k.in(2*c.cx+.10,-.262+c.dy,.585,-.2,.12,0,()=>{k.add('hard',ext(rrect(.17,.06,.008),.03,.005).translate(0,0,-.016),0x15161a,.4);k.add('dyn',live(.13,.01625,'strip').translate(-.012,.008,.0003));for(let i=0;i<4;i++)k.add('hard',bx(.018,.009,.006).translate(-.054+i*.028,-.014,.001),i?0x4a4d52:RED,.4);k.in(.067,.004,-.0005,0,0,0,()=>knob(k,.009,.011))})}
function extinguisher(k,c){const x=2*c.cx+.0,y=c.fl+.12,f=.50;k.add('hard',tube([[x-.17,y,f],[x+.15,y,f]],u=>.055*(u<.06||u>.94?.8:1),10,14),0xc9201c,.25);k.metal(tube([[x+.15,y,f],[x+.21,y+.01,f]],.013,3,8),0xc0a050);for(const s of[-.1,.08])k.metal(put(lathe([[.058,-.012],[.058,.012]],18),x+s,y,f,0,PI/2),STEEL)}
function lampStalk(k,c){const x=2*c.cx+.30;k.add('hard',tube([[x,-.24+c.dy,.70],[x+.01,-.12,.64],[x-.03,-.05,.54],[x-.07,-.09,.46]],.0045,20,6),0x17181a,.5);k.add('hard',put(lathe([[.007,-.03],[.012,-.01],[.02,.012],[.018,.012]],14),x-.075,-.10,.45,.9),0x17181a,.4)}

// =====================================================================================================================
// assembly
// =====================================================================================================================
const NUL={},WARM=new THREE.Color(1,.62,.28);
export function createInterior(spec){
 spec=typeof spec==='string'?{id:spec}:spec||{};const id=CABINS[spec.id]?spec.id:CABINS[spec.type]?spec.type:'hatch',base=CABINS[id],se=spec.eye;
 const eye=se&&[se.x,se.y,se.z].every(Number.isFinite)?{x:se.x,y:se.y,z:se.z}:{x:base.eye[0],y:base.eye[1],z:base.eye[2]};
 const slope=(eye.y+.09)/6; // sight line to the road 6m ahead; tall cabins drop the dashboard to stay below it
 const c={switches:SW,plaque:'No. 27',sticker:['44','#f7f6f0','#15171a'],...base,notes:NOTES[base.notes||0],cx:-eye.x,dy:base.run===saloon?-max(0,(slope+.03)*1.12-.30):0,fl:-clamp(eye.y-.22,.80,1.08)};
 c.ys=clamp(-c.fl/.97,.84,1.08);c.wheel={...W0,...base.wheel};c.wheel.y+=c.dy;
 const topMph=max(num(spec.topSpeed,45)*2.237*1.08,20);c.gauges=c.gauges.map(g=>g.kind==='speed'?{...g,max:max(g.max,Math.ceil(topMph/20)*20)}:{...g});for(const g of c.gauges)if(g.kind==='speed'&&g.max>120&&g.step<20){g.step=20;g.sub=4}
 const own=[],uni={glow:{value:0},glowCol:{value:WARM}},mats=makeMaterials(c.special,uni,own);
 const ac=canvas(AT,AT);drawAtlas(ac.getContext('2d'),c);const atlasT=new THREE.CanvasTexture(ac);atlasT.colorSpace=THREE.SRGBColorSpace;atlasT.anisotropy=8;
 const dc=canvas(DY,DY),dg=dc.getContext('2d'),dynT=new THREE.CanvasTexture(dc);dynT.colorSpace=THREE.SRGBColorSpace;dynT.generateMipmaps=false;dynT.minFilter=THREE.LinearFilter;
 mats.atlas=new THREE.MeshStandardMaterial({map:atlasT,emissiveMap:atlasT,emissive:0xffffff,emissiveIntensity:.10,roughness:.55,metalness:0,envMap:cabinEnv(),envMapIntensity:.4,vertexColors:true});mats.dyn=new THREE.MeshStandardMaterial({color:0x111111,emissiveMap:dynT,emissive:0xffffff,emissiveIntensity:1,roughness:.25,metalness:0,envMap:cabinEnv(),envMapIntensity:.3});own.push(mats.atlas,mats.dyn);
 const group=new THREE.Group(),cab=new THREE.Group();group.name='interior-'+id;cab.position.set(eye.x,eye.y,eye.z);group.add(cab);

 // ---- static cabin
 const k=new Kit(),mirrors=[],mirrorMats=[];k.glow=[0,-.27+c.dy,.60];
 const R={needles:[],mirror(kit,kind,x,y,f,w,h,d,ry,col,round_){const sh=round_?null:rrect(w,h,min(w,h)*.32),chrome=col===CHROME;kit.in(x,y,f,-Math.atan2(y,hypot(x,f))*-.5,ry,0,()=>{
   if(round_)kit.add('hard',lathe([[w/2+.004,.001],[w/2+.006,-.004],[w/2,-d],[w*.2,-d*1.6],[0,-d*1.7]],26),col,chrome?.15:.35,chrome?1:0);else{kit.add('hard',ext(rrect(w+.012,h+.012,min(w,h)*.36),d,min(.008,d*.4),3,1).translate(0,0,-d/2-.0008),col,chrome?.15:.35,chrome?1:0);kit.add('hard',frameRing(w+.012,h+.012,min(w,h)*.36,.0055,.004).translate(0,0,.0006),col,chrome?.15:.35,chrome?1:0)}
   const g=round_?new THREE.CircleGeometry(w/2,28):new THREE.ShapeGeometry(sh,5),p=g.attributes.position.array,u=g.attributes.uv.array;for(let i=0;i<u.length/2;i++){u[i*2]=p[i*3]/w+.5;u[i*2+1]=p[i*3+1]/h+.5}g.translate(0,0,.0012);const m=new THREE.MeshStandardMaterial({color:0xcfd8dd,roughness:.04,metalness:1,envMap:cabinEnv(),envMapIntensity:1,side:THREE.DoubleSide}),q=new THREE.Mesh(g,m);q.name='mirror-'+kind;q.applyMatrix4(kit.M);cab.add(q);mirrors.push({mesh:q,kind});mirrorMats.push(m)})}};
 c.run(k,c,R);if(c.extra)EXTRA[c.extra](k,c,R);if(c.codriver)codriver(k,{x:2*c.cx,ys:c.ys,fy:c.fl+.03,suit:c.suit,helmet:0xf0f1f2,band:c.accent});
 const el=c.elbow||[.255,-.50,.07];if(!c.legsDone)body(k,{ys:c.ys,legs:c.legs??c.sleeve,top:c.sleeve,shoe:c.shoe??0x161618,fy:c.fl+.03,foot:[[.11,.70],[-.13,.68]],knee:.43});for(const s of[-1,1])upperArm(k,s,c.sleeve,el);
 // pedal box, lever base and gaiter
 const L=c.lever&&{x:c.lever[0],y:c.lever[1],f:c.lever[2]},handled=L&&c.shifter!=='none';let pivotY=0;
 if(handled){const FR=c.shifter==='FR',len=FR?.09:clamp(L.y-(c.fl+.18),.13,.30);pivotY=L.y-len;if(!FR){if(c.shifter==='seq'){k.metal(rb(.09,.04,.14,.008).translate(L.x,pivotY-.01,-L.f),0x8d9298,.45);k.add('hard',rb(.05,pivotY-c.fl,.09,.006).translate(L.x,(pivotY+c.fl)/2,-L.f),0x1b1c1f,.5)}else{k.add('leather',surf(14,13,(u,v)=>{const a=u*TAU,r=lerp(.062,.014,smooth(0,1,v))*(1+.10*sin(v*38));return[L.x+pw(cos(a),.8)*r,pivotY+lerp(-.005,.10,v),L.f+pw(sin(a),.8)*r]},{cu:1}),c.seatC&&c.chrome?c.seatC:0x17181a,.7);k.add('hard',put(lathe([[.075,-.002],[.076,.004],[.068,.008],[.06,.004]],22),L.x,pivotY,L.f,-PI/2),c.chrome?CHROME:0x9a9fa5,.25,1);if(pivotY-c.fl>.12)k.add('grain',rb(.17,pivotY-c.fl,.2,.02,5).translate(L.x,(pivotY+c.fl)/2-.004,-L.f),c.lower)}}
  else{k.chrome(put(lathe([[.03,0],[.028,.012],[.012,.018]],18),L.x,pivotY,L.f,-.6));k.add('hard',rb(.05,.05,.05,.012).translate(L.x,pivotY-.02,-(L.f+.02)),c.accent,.35)}}
 k.shade();const stat=k.build(cab,mats);

 // rain on the glass, only drawn when wet
 let rain=null;if(R.screen){const t=memo('drops',()=>{const d=new Uint8Array(N*N*4);for(let y=0;y<N;y++)for(let x=0;x<N;x++){const w=worley(x*11/N,y*11/N,11,21),b=worley(x*27/N,y*27/N,27,22)[0],a=max(smooth(.17,.09,worley(x*11/N,y*11/N,11,21)[0]),smooth(.13,.07,b)*.45),i=(y*N+x)*4,q=w?200+40*(y%13)/13:220;d[i]=q;d[i+1]=q+6;d[i+2]=q+12;d[i+3]=a*255}return dataTex(d,true,.22)});const m=new THREE.MeshBasicMaterial({map:t,transparent:true,opacity:0,depthWrite:false,side:THREE.DoubleSide,toneMapped:true});own.push(m);rain=new THREE.Mesh(surf(14,8,(u,v)=>{const p=R.screen(u,v);return[p[0],p[1],p[2]+.006]}),m);rain.name='rain';rain.visible=false;rain.renderOrder=4;rain.frustumCulled=false;rain.raycast=()=>{};cab.add(rain)}

 // ---- steering wheel
 const W=c.wheel,column=new THREE.Group(),spin=new THREE.Group();column.position.set(0,W.y,-W.f);column.rotation.x=-W.tilt;column.add(spin);cab.add(column);{const w=new Kit();w.glow=null;WHEELS[c.wheelKind](w,c);w.build(spin,mats)}
 // paddles move with the wheel
 let paddles=null;const M=new THREE.Matrix4(),M2=new THREE.Matrix4(),Q=new THREE.Quaternion(),Q2=new THREE.Quaternion(),A=new THREE.Vector3(),B=new THREE.Vector3(),C=new THREE.Vector3(),Zed=new THREE.Vector3(0,0,1),E=new THREE.Euler();
 const inst=(mesh,n)=>{const m=new THREE.InstancedMesh(mesh.geometry,mesh.material,n);m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);m.frustumCulled=false;return m};
 if(c.shifter==='paddle'){const p=part(q=>q.metal(ext(rrect(.056,.082,.014),.004,.0015,4).translate(.09,.012,-.024),0x9a9fa6,.3),mats);paddles=inst(p,2);paddles.name='paddles';spin.add(paddles)}
 // ---- gear lever
 const lever=handled&&c.lever?new THREE.Group():null;if(lever){const H=L.y-pivotY;lever.position.set(L.x,pivotY,-L.f);const m=part(q=>{if(c.shifter==='seq'){q.metal(tube([[0,0,0],[0,H*.55,.004],[0,H-.02,0]],u=>lerp(.010,.0075,u),8,10),0xaab0b6);q.add('hard',tube([[0,H-.055,0],[0,H+.02,0],[0,H+.045,0]],u=>.0155*(u>.93?.75:1)*(1+.04*sin(u*44)),14,12),0x17181b,.5);q.add('hard',lathe([[.017,0],[.017,.007]],14).rotateX(-PI/2).translate(0,H-.06,0),c.accent,.3)}
   else if(c.shifter==='FR'){q.chrome(tube([[0,0,0],[0,H-.01,0]],.0055,3,8));q.add('hard',ball(.017,14,10).translate(0,H,0),0xc8352c,.22)}
   else{q.chrome(tube([[0,.02,0],[0,H*.6,-.006],[0,H-.012,0]],.0062,8,8),c.chrome?CHROME:0xaab0b6);if(c.knob==='T'){q.chrome(tube([[-.036,H,0],[0,H+.006,0],[.036,H,0]],u=>.0125*(1-.25*bump((u-.5)/.3)),12,10));q.chrome(tube([[0,H-.03,0],[0,H,0]],.009,3,8))}else{q.add(c.special==='wood'?'hard':'hard',ball(.0225,16,12).scale(1,1.08,1).translate(0,H,0),c.special==='wood'?0x6b3a1c:c.knob==='ball'?0x0f0f10:0x1a1b1e,.22);q.chrome(lathe([[.0125,0],[.014,.004],[.011,.012]],14).rotateX(-PI/2).translate(0,H-.028,0));q.add('hard',new THREE.CircleGeometry(.0105,14).rotateX(-PI/2).translate(0,H+.0246,0),c.accent,.3)}}},mats);m.name='lever';lever.add(m);cab.add(lever)}
 // ---- handbrake
 const hb=new THREE.Group();let hbTall=false;if(c.run===saloon&&!c.bench){hbTall=!!(c.tallbrake||c.shifter==='seq');const x=hbTall?L.x-.075:c.cx+.085,y=hbTall?L.y-.30:max(c.fl+.20,-.66*c.ys),f=hbTall?L.f-.02:.16;hb.position.set(x,y,-f);const m=part(q=>{if(hbTall){q.metal(tube([[0,0,0],[0,.18,.0],[0,.25,-.01]],.0085,6,10),0xaab0b6);q.add('hard',tube([[0,.17,0],[0,.29,-.014]],u=>.0145*(u>.9?.8:1),8,10),c.accent,.45)}else{q.add('hard',tube([[0,0,0],[0,.045,-.10],[0,.055,-.17]],.0085,8,8),STEEL,.4,.8);q.add('hard',tube([[0,.045,-.10],[0,.058,-.20],[0,.060,-.235]],u=>.0165*(u>.92?.75:1),10,12),c.chrome?0x111111:0x1b1c1f,.5);q.chrome(lathe([[.007,0],[.007,.01],[0,.012]],10).translate(0,.060,.236))}},mats);m.name='handbrake';hb.add(m);cab.add(hb)}
 // ---- pedals: accelerator, brake, clutch share one mesh
 const pedN=c.shifter==='H'||c.shifter==='seq'?3:2,pedals=inst(part(q=>{q.metal(ext(rrect(.055,.085,.008),.008,.003),0xa2a7ad,.4);for(const y of[-.028,-.014,0,.014,.028])q.add('hard',bx(.046,.0055,.005).translate(0,y,.005),0x101113,.8);q.metal(tube([[0,.02,.004],[0,.12,.03],[0,.26,.05]],.007,6,6),STEEL)},mats),pedN);pedals.name='pedals';cab.add(pedals);
 const pf=c.run===f1?1.09:c.run===kart?.95:c.run===tractor?.60:.82,py=c.run===f1?-.55:c.run===kart?-.64:c.fl+.13,px=c.run===tractor?[.25,.19,-.25]:c.run===kart?[.13,-.13]:c.run===f1?[.075,-.075]:[.115,.01,-.105];
 // ---- needles share one mesh, scaled to each gauge
 const nd=R.needles;let needles=null;if(nd.length){needles=inst(part(q=>{q.add('needle',ext((()=>{const s=new THREE.Shape();s.moveTo(-.030,-.2);s.lineTo(.030,-.2);s.lineTo(.011,.82);s.lineTo(-.011,.82);s.lineTo(-.030,-.2);return s})(),.03,.006,1,1).translate(0,0,.03),c.dials==='white'||c.dials==='cream'?0xd3201c:0xff5a2a,.4);q.add('needle',lathe([[.12,.0],[.12,.05],[.085,.075],[0,.08]],18),0x0c0d0f,.35)},mats,'needle'),nd.length);needles.name='needles';cab.add(needles)}
 const nv=new Float32Array(nd.length);
 // ---- wipers
 let wipers=null;const wb=[];if(R.screen&&!c.noWipers){wipers=inst(part(q=>{q.add('hard',tube([[0,0,0],[0,.24,.012],[0,.36,.006]],u=>lerp(.0075,.004,u),8,6),0x101113,.5);q.add('hard',rb(.007,.46,.008,.002).translate(0,.31,-.004),0x0b0b0c,.7);q.add('hard',bx(.002,.46,.008).translate(0,.31,.003),0x060606,.9);q.metal(lathe([[.012,-.008],[.012,.006],[0,.01]],12),0x2a2c30)},mats),2);wipers.name='wipers';cab.add(wipers);
  for(const u of[.62,.24]){const a=v3(R.screen(u,.0)),b=v3(R.screen(u,.8)),y=b.clone().sub(a).normalize(),x=new THREE.Vector3(1,0,0).addScaledVector(y,-y.x).normalize(),z=x.clone().cross(y),m=new THREE.Matrix4().makeBasis(x,y,z);a.addScaledVector(z,-.022);a.y-=.006;m.setPosition(a);wb.push(m)}}
 // ---- hands and forearms
 const hr=part(q=>handGeo(q,{...c.hand,r:W.t}),mats,'leather'),hl=new THREE.Mesh(mirrored(hr.geometry.clone()),mats.leather),ar=part(q=>armGeo(q,c.sleeve,c.band),mats,'fabric'),al=new THREE.Mesh(ar.geometry,mats.fabric);
 for(const[m,n]of[[hr,'hand-right'],[hl,'hand-left'],[ar,'arm-right'],[al,'arm-left']]){m.name=n;m.frustumCulled=false;cab.add(m)}
 const Wq=new THREE.Quaternion().setFromEuler(new THREE.Euler(-W.tilt,0,0)),Wp=column.position,rimFlat=c.wheelKind==='gt'?.166:W.r,elR=new THREE.Vector3(el[0],el[1],-el[2]),elL=new THREE.Vector3(-el[0],el[1],-el[2]);
 const leverQ=new THREE.Quaternion().setFromEuler(new THREE.Euler(0,.75,0));if(c.shifter!=='seq'){const m=new THREE.Matrix4().makeBasis(new THREE.Vector3(0,-1,0),new THREE.Vector3(0,0,-1),new THREE.Vector3(1,0,0));leverQ.setFromEuler(new THREE.Euler(0,-.55,0)).multiply(new THREE.Quaternion().setFromRotationMatrix(m))}

 // ---- state
 let night=false,steer=0,gear=1,lastGear=1,shiftT=9,shiftDir=1,gx=0,gz=0,thr=0,brk=0,clu=0,hbA=0,wipeT=0,wipe=0,spd=0,acc=0,first=true,drawT=1,tick=0,fault=0,fuel=.9,temp=.15;
 const live_={gear:1,mph:0,rpm:0,lap:1,laps:3,pos:1,total:1,time:0,warn:0,mode:c.live,temp:0,fuel:.9,boost:0,blink:false},key=new Float64Array(12).fill(-9);
 const NV={speed:0,rpm:0,fuel:0,temp:0,boost:0};
 const place=(mesh,arm,elbow,s)=>{A.set(WRIST[0]*s,WRIST[1],WRIST[2]).applyQuaternion(mesh.quaternion).add(mesh.position);B.copy(elbow).sub(A);const d=B.length()||1;arm.position.copy(A);arm.quaternion.setFromUnitVectors(Zed,B.divideScalar(d));arm.scale.set(1,1,d)};
 function draw(force){const d=live_,v=key;let same=!force;const chk=(i,x)=>{if(v[i]!==x){v[i]=x;same=false}};chk(0,d.gear);chk(1,d.mph);chk(2,round(d.rpm*30));chk(3,d.lap);chk(4,d.pos);chk(5,floor(d.time));chk(6,d.warn);chk(7,round(d.fuel*50));chk(8,round(d.boost*20));chk(9,d.blink&&d.rpm>.86?1:0);chk(10,d.total*100+d.laps);chk(11,round(d.temp*20));chk(12,d.clock);if(same)return;drawLive(dg,d);dynT.needsUpdate=true}

 function update(state,dt,info){state=state||NUL;info=info||NUL;dt=clamp(num(dt,0),0,.1);const K=r=>first?1:1-exp(-r*dt);tick+=dt;
  const st=clamp(num(state.steer,0),-1,1),sp=num(state.speed,0),rpm=clamp(num(state.rpm,.12),0,1),wet=clamp(num(info.wet,0),0,1);
  steer+=(st-steer)*K(18);const ang=-steer*W.max;spin.rotation.z=ang;
  // no pedal inputs in the state, so read them from the acceleration unless they are supplied
  if(!first&&dt>0)acc+=((sp-spd)/dt-acc)*K(9);spd=sp;const inp=state.input||info.input||NUL,back=sp<-.4,ac=back?-acc:acc;
  const tT=Number.isFinite(inp.throttle)?inp.throttle:clamp(ac/4+(abs(sp)>8&&ac>-1.5?.35:0),0,1),bT=Number.isFinite(inp.brake)?inp.brake:clamp((-ac-2.5)/6,0,1);thr+=(clamp(tT,0,1)-thr)*K(12);brk+=(clamp(bT,0,1)-brk)*K(14);
  // gears
  gear=round(num(state.gear,1));if(gear!==lastGear){if(!first){shiftT=0;shiftDir=gear>lastGear?1:-1}lastGear=gear}shiftT+=dt;const act=shiftT<.46?sin(shiftT/.46*PI):0;clu+=((shiftT<.34?1:0)-clu)*K(16);
  if(lever){let tx=0,tz=0;if(c.shifter==='H'){const g=gear<0?6:clamp(gear,1,6);tx=(floor((g-1)/2)-1)*.17;tz=(g%2?1:-1)*.2;if(shiftT<.16)tz*=.1;gx+=(tx-gx)*K(20);gz+=(tz-gz)*K(20)}else if(c.shifter==='FR'){gz+=((gear<0?-.45:.35)-gz)*K(10)}else gz+=((shiftT>.10&&shiftT<.26?-shiftDir*.24:0)-gz)*K(32);lever.rotation.set(-gz,0,-gx)}
  if(paddles)for(let i=0;i<2;i++){const s=i?-1:1,p=shiftT<.2&&(shiftDir>0)===(i===0)?sin(shiftT/.2*PI):0;M.makeRotationY(-s*.16*p);M2.makeScale(s,1,1);M.multiply(M2);M.setPosition(0,0,.012*p);paddles.setMatrixAt(i,M);paddles.instanceMatrix.needsUpdate=true}
  // hands feed the rim (less than its angle, so they never climb into the sight line); the left one visits the lever
  for(let i=0;i<2;i++){const s=i?-1:1,a=W.grip*s,m=i?hl:hr,ha=ang*.42;A.set(s*rimFlat*cos(W.grip),rimFlat*sin(W.grip),0).applyAxisAngle(Zed,ha).applyQuaternion(Wq).add(Wp);Q.setFromAxisAngle(Zed,ha+a).premultiply(Wq);
   if(i&&lever){const t=smooth(0,1,shiftT<.46?(shiftT<.12?shiftT/.12:shiftT>.32?(.46-shiftT)/.14:1):0);if(t>0){B.set(0,L.y-pivotY-(c.shifter==='seq'?.01:-.006),0).applyEuler(lever.rotation).add(lever.position);A.lerp(B,t);A.z+=.03*sin(t*PI);Q.slerp(leverQ,t)}}
   m.position.copy(A);m.quaternion.copy(Q);place(m,i?al:ar,i?elL:elR,s)}
  // pedals
  for(let i=0;i<pedN;i++){const v=i===0?thr:i===1?brk:clu;E.set(-.55-v*.28,0,0);Q.setFromEuler(E);A.set(px[i],py-.012*v,-(pf+.045*v));B.set(i===0?.85:1.15,i===0?1.35:.8,1);M.compose(A,Q,B);pedals.setMatrixAt(i,M)}pedals.instanceMatrix.needsUpdate=true;
  // handbrake: pulled when asked for, or when the car is sliding with the wheel turned
  const pull=(state.handbrake??inp.handbrake)?1:num(state.slip,0)>.6&&abs(sp)>4&&abs(st)>.4?1:0;hbA+=(pull-hbA)*K(14);hb.rotation.x=hbTall?hbA*.38:hbA*.5;
  // wipers: a full sweep at a speed set by the rain, then park
  if(wipers){if(wet>.05||wipe>.002){wipeT+=dt*(wet>.55?5.2:3.4);const q=.5-.5*cos(wipeT);if(wet<=.05&&q<wipe&&q<.02){wipe=0;wipeT=0}else wipe=q}for(let i=0;i<2;i++){M.copy(wb[i]).multiply(M2.makeRotationZ(lerp(1.50,-.06,wipe)));wipers.setMatrixAt(i,M)}wipers.instanceMatrix.needsUpdate=true}
  if(rain){const o=wet>.05?(night?.09:.2)*wet*(1-.5*wipe):0;rain.visible=o>.01;rain.material.opacity=o}
  // gauges
  const time=max(0,num(info.time,0));fuel+=(clamp(num(state.fuel,.92-time*.0007),0,1)-fuel)*K(3);temp+=((.42+.22*rpm)-temp)*(first?.4:1-exp(-dt*.12));const mph=abs(sp)*2.23694,boost=clamp(num(state.boost,0),0,1);NV.speed=mph;NV.rpm=rpm;NV.fuel=fuel;NV.temp=temp;NV.boost=boost;
  if(needles){for(let i=0;i<nd.length;i++){const g=nd[i],t=clamp(g.kind==='speed'?mph/g.max:NV[g.kind],0,1.02);nv[i]+=(t-nv[i])*K(g.kind==='rpm'?22:12);M.makeRotationZ(-lerp(g.a0,g.a1,nv[i])*RAD);M2.makeScale(g.r,g.r,g.r);M.multiply(M2);M2.copy(g.M).multiply(M);needles.setMatrixAt(i,M2)}needles.instanceMatrix.needsUpdate=true}
  // displays, at most 15 times a second
  if(num(state.hit,0)>.15)fault=2.5;fault=max(0,fault-dt);drawT+=dt;if(drawT>=1/15||first){drawT=0;const d=live_;d.gear=gear;d.mph=round(mph);d.rpm=rpm;d.lap=max(1,floor(num(info.lap,1)));d.laps=max(1,floor(num(info.laps,1)));d.pos=max(1,floor(num(info.position,1)));d.total=max(1,floor(num(info.total,1)));d.time=time;d.temp=temp;d.fuel=fuel;d.boost=boost;d.blink=tick*12%2<1;d.warn=(pull?1:0)|(rpm>.97?2:0)|(fault>0?8:0)|(night?16:0)|(wet>.05?32:0)|(fuel<.18?64:0)|(state.boosting?128:0)|(info.left?256:0)|(info.right?512:0);{const n=new Date(),q=n.getMinutes();d.clock=n.getHours()+(q<10?':0':':')+q}draw(first)}
  first=false}

 function setNight(b){night=!!b;uni.glow.value=night?.55:0;for(const n of['hard','grain','leather','fabric','special'])mats[n].envMapIntensity=night?.05:.7;mats.glass.envMapIntensity=night?.02:.25;mats.atlas.envMapIntensity=night?.03:.4;mats.atlas.emissive.copy(night?WARM:WHITE);mats.atlas.emissiveIntensity=night?.85:.10;mats.dyn.emissiveIntensity=night?.75:1;mats.needle.emissiveIntensity=night?1.1:.25;mats.needle.envMapIntensity=night?.05:.55;for(const m of mirrorMats)m.envMapIntensity=night?.08:1}
 function dispose(){group.removeFromParent();group.traverse(o=>{if(o.geometry)o.geometry.dispose();if(o.isInstancedMesh)o.dispose()});for(const m of own)m.dispose();for(const m of mirrorMats)m.dispose();atlasT.dispose();dynT.dispose()}
 setNight(false);update(null,0,null);first=true;
 return{group,eye,update,setNight,mirrors,dispose,id}
}
const WHITE=new THREE.Color(1,1,1);
