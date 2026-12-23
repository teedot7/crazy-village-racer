// Stylised low-poly cars. Car space: x = right, y = up, front faces -Z. "f" below = metres forward (= -z).
// Expects state.pitch + = nose up, state.roll + = right side up (leaning left), both radians; steer -1..1 (right +).
import * as THREE from 'three';

export const CAR_TYPES=[
 {id:'hatch',name:'Hot Hatch',blurb:'Zippy all-rounder. Loves a tight lane.',topSpeed:44,accel:12,grip:1.05,handling:1.1},
 {id:'rally',name:'Rally Special',blurb:'Big wing, bigger attitude.',topSpeed:47,accel:14,grip:1.2,handling:1.05},
 {id:'classic',name:'60s Roadster',blurb:'Wind in your hair, tail out on the bends.',topSpeed:50,accel:11,grip:0.85,handling:1.0},
 {id:'tractor',name:'Vintage Tractor',blurb:'Slow. Very slow. Laughs at verges.',topSpeed:26,accel:9,grip:1.2,handling:1.2},
 {id:'van',name:'Delivery Van',blurb:'Your parcel is nearly there. Probably.',topSpeed:38,accel:9.5,grip:0.9,handling:0.8},
];

// belt = top of lower body, cf = cowl, cr = back of cabin, ef = eye; all metres
const SPEC={
 hatch:{L:3.9,W:1.75,r:0.33,wf:1.22,wr:-1.22,belt:0.92,nose:0.66,cf:0.65,cr:-1.25,tail:0.95,roof:1.5,rf:0.12,rr:-1.55,ef:-0.1,eye:1.22,color:0xd8262c,plate:'LA7E 4T'},
 rally:{L:4.0,W:1.8,r:0.34,wf:1.25,wr:-1.22,belt:0.92,nose:0.64,cf:0.65,cr:-1.15,tail:0.98,roof:1.47,rf:0.08,rr:-1.3,ef:-0.1,eye:1.21,color:0x1556c0,plate:'MUD 5UP'},
 classic:{L:3.9,W:1.62,r:0.32,wf:1.25,wr:-1.15,belt:0.82,nose:0.6,cf:0.35,cr:-0.8,tail:0.78,ef:-0.4,eye:1.11,color:0x1f6b45,plate:'GR00 VY'},
 van:{L:4.6,W:1.95,r:0.36,wf:1.55,wr:-1.4,belt:1.15,nose:0.85,cf:1.35,cr:0.25,tail:1.15,roof:2.25,ef:0.62,eye:1.55,color:0xf2f0e8,plate:'L8 AGN'},
 tractor:{L:2.9,W:1.6,r:0.33,rR:0.65,wf:0.95,wr:-0.7,belt:1.08,ef:-0.62,eye:1.72,color:0xb8382a,plate:'M00 V1N'},
};
const DARK=0x17181b,TRIM=0x2b2d31,CHROME=0xc9ced6,SEAT=0x5a3a28,SKIN=0xe0a882,GAP=0x07080a;
const {clamp}=THREE.MathUtils;

// ---------- surfaces: per vertex [roughness, metalness, clearcoat, dirt] ----------
export const SURF={paint:[.34,.35,1,1],plastic:[.55,0,0,.8],rubber:[.92,0,0,.6],chrome:[.12,1,0,.35],alloy:[.28,.85,.6,0],steel:[.42,.9,0,0],fabric:[.9,0,0,0],skin:[.65,0,0,0],gap:[.8,0,0,.5]};
const surfFor=c=>c===DARK||c===TRIM?SURF.plastic:c===CHROME?SURF.chrome:c===SEAT||c===0x34495e?SURF.fabric:c===SKIN?SURF.skin:c===GAP?SURF.gap:SURF.paint;

const _col=new THREE.Color();
/** non-indexed copy of g carrying vertex colour and surface attributes */
export function tag(g,color,surf=surfFor(color)){
 const o=g.index?g.toNonIndexed():g;if(o!==g)g.dispose();
 const n=o.attributes.position.count,c=new Float32Array(n*3),s=new Float32Array(n*4);_col.set(color??0xffffff);
 for(let i=0;i<n;i++){c[i*3]=_col.r;c[i*3+1]=_col.g;c[i*3+2]=_col.b;s.set(surf,i*4)}
 o.setAttribute('color',new THREE.BufferAttribute(c,3));o.setAttribute('surf',new THREE.BufferAttribute(s,4));return o}
/** concatenates non-indexed geometries (attributes of the first one) */
export function join(list){
 const out=new THREE.BufferGeometry();if(!list.length)return out;
 for(const k of Object.keys(list[0].attributes)){let n=0;for(const g of list)n+=g.attributes[k].array.length;
  const a=new Float32Array(n);let o=0;for(const g of list){a.set(g.attributes[k].array,o);o+=g.attributes[k].array.length}
  out.setAttribute(k,new THREE.BufferAttribute(a,list[0].attributes[k].itemSize))}
 for(const g of list)g.dispose();out.computeBoundingSphere();return out}
/** smooth normals, keeping edges sharper than `deg` crisp */
export function creased(g,deg=42){
 const o=g.index?g.toNonIndexed():g;if(o!==g)g.dispose();
 const p=o.attributes.position.array,n=p.length/3,face=new Float32Array(n),map=new Map(),keys=new Array(n),cos=Math.cos(deg*Math.PI/180);
 const F=[],a=new THREE.Vector3(),b=new THREE.Vector3(),c=new THREE.Vector3();
 for(let i=0;i<n;i+=3){a.fromArray(p,i*3);b.fromArray(p,i*3+3);c.fromArray(p,i*3+6);
  const w=c.sub(b).cross(a.sub(b)).clone(),u=w.clone().normalize(),f={w,u};F.push(f);
  for(let k=0;k<3;k++){const j=(i+k)*3,key=Math.round(p[j]*2000)+','+Math.round(p[j+1]*2000)+','+Math.round(p[j+2]*2000);keys[i+k]=key;face[i+k]=F.length-1;
   let l=map.get(key);if(!l)map.set(key,l=[]);l.push(f)}}
 const N=new Float32Array(n*3);
 for(let i=0;i<n;i++){const f=F[face[i]];a.set(0,0,0);for(const q of map.get(keys[i]))if(q.u.dot(f.u)>cos)a.add(q.w);
  if(a.lengthSq()<1e-20)a.copy(f.u);a.normalize().toArray(N,i*3)}
 o.setAttribute('normal',new THREE.BufferAttribute(N,3));return o}

/** box with rounded edges (plain box when too thin to show it) */
export function rbox(w,h,d,r){
 const m=Math.min(w,h,d);r??=Math.min(m*.3,.05);
 if(m<.06||r<=0)return new THREE.BoxGeometry(w,h,d);
 const g=new THREE.BoxGeometry(w,h,d,3,3,3),p=g.attributes.position,n=g.attributes.normal,v=new THREE.Vector3(),c=new THREE.Vector3(),H=[w/2,h/2,d/2];
 for(let i=0;i<p.count;i++){v.fromBufferAttribute(p,i);
  for(let k=0;k<3;k++){const x=v.getComponent(k),e=H[k];v.setComponent(k,Math.abs(x)>e-1e-5?x:Math.sign(x)*(e-r));c.setComponent(k,clamp(v.getComponent(k),-(e-r),e-r))}
  v.sub(c).normalize();n.setXYZ(i,v.x,v.y,v.z);v.multiplyScalar(r).add(c);p.setXYZ(i,v.x,v.y,v.z)}
 return g}

/** piecewise linear y(z) from [[z,y],...] sorted by z */
const sample=(pts,z)=>{if(z<=pts[0][0])return pts[0][1];for(let i=1;i<pts.length;i++)if(z<=pts[i][0]){const a=pts[i-1],b=pts[i];return a[1]+(b[1]-a[1])*(z-a[0])/(b[0]-a[0]||1)}return pts[pts.length-1][1]};
/** quads between successive rings of equal length (rings run bottom -> right -> top -> left, z increasing) */
function skin(rings,colorOf,closed,caps){
 const P=[],C=[],S=[],m=rings[0].length,col=new THREE.Color();
 const put=(v,c,s)=>{P.push(v[0],v[1],v[2]);col.set(c);C.push(col.r,col.g,col.b);S.push(...s)};
 const tri=(a,b,c,cl)=>{const s=surfFor(cl);put(a,cl,s);put(b,cl,s);put(c,cl,s)};
 for(let i=0;i<rings.length-1;i++)for(let j=0;j<(closed?m:m-1);j++){const a=rings[i][j],b=rings[i][(j+1)%m],c=rings[i+1][(j+1)%m],d=rings[i+1][j],cl=colorOf(i,j);tri(a,b,c,cl);tri(a,c,d,cl)}
 if(caps)for(const[ring,flip]of[[rings[0],true],[rings[rings.length-1],false]]){const mid=[0,0,ring[0][2]];for(const v of ring)mid[1]+=v[1]/m;
  for(let j=0;j<m;j++){const a=ring[j],b=ring[(j+1)%m];flip?tri(mid,b,a,colorOf(-1,j)):tri(mid,a,b,colorOf(-1,j))}}
 const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(P,3));g.setAttribute('color',new THREE.Float32BufferAttribute(C,3));g.setAttribute('surf',new THREE.Float32BufferAttribute(S,4));
 g.computeVertexNormals();return creased(g,50)}
const mirrorRing=half=>[...half,...half.slice(1,-1).reverse().map(v=>[-v[0],v[1],v[2]])];

/**
 * Smooth lofted body shell. Car space, front = -Z.
 * top: [[z,y]] upper line front to rear; width; yb: sill height; arches: [[z,y,radius]]; tub: {z0,z1,floor} open cabin
 * returns {geo, side(z,y) -> half width of the painted surface, top(z), hw(z)}
 */
export function loftBody({top,width,color,yb=.24,arches=[],tub=null,round=.55}){
 const z0=top[0][0],z1=top[top.length-1][0],zs=[];
 const N=56;for(let i=0;i<=N;i++)zs.push(z0+(z1-z0)*(.5-.5*Math.cos(Math.PI*i/N))*.45+(z1-z0)*i/N*.55);
 for(const[z,,R]of arches)for(let k=0;k<=8;k++){const q=z-R*Math.cos(Math.PI*k/8)*.999;if(q>z0&&q<z1)zs.push(q)}
 if(tub)zs.push(tub.z0-.012,tub.z0+.012,tub.z1-.012,tub.z1+.012);
 zs.sort((a,b)=>a-b);for(let i=zs.length-1;i>0;i--)if(zs[i]-zs[i-1]<.008)zs.splice(i,1);
 const endness=z=>{const q=1-Math.min(1,Math.min(z-z0,z1-z)/round);return 1-Math.sqrt(Math.max(0,1-q*q))};
 const hw=z=>width/2*(1-.17*endness(z));
 const topY=z=>(sample(top,z-.05)+sample(top,z)*2+sample(top,z+.05))/4-.05*endness(z);
 const botY=z=>{let y=yb+.08*endness(z);for(const[az,ay,R]of arches){const d=z-az;if(Math.abs(d)<R)y=Math.max(y,ay+Math.sqrt(R*R-d*d))}return Math.min(y,topY(z)-.1)};
 const half=z=>{const w=hw(z),b=botY(z),t=topY(z),H=t-b,p=(x,y)=>[w*x,y,z];
  const h=[p(0,b),p(.82,b),p(.955,b+H*.06),p(.99,b+H*.2),p(1,b+H*.46),p(.995,b+H*.66),p(.97,b+H*.83)];
  if(tub&&z>tub.z0&&z<tub.z1)h.push(p(.945,t-.035),p(.895,t),p(.84,t-.02),p(.82,tub.floor),p(0,tub.floor));
  else h.push(p(.925,t-H*.06),p(.855,t-.008),p(.68,t+.012),p(.36,t+.03),p(0,t+.036));
  return h};
 const rings=zs.map(z=>mirrorRing(half(z))),m=rings[0].length;
 const geo=skin(rings,(i,j)=>{const k=j<11?j:m-1-j;if(k===0)return DARK;if(k===1)return TRIM;
  if(tub&&i>=0&&k>=8){const z=(zs[i]+zs[i+1])/2;if(z>tub.z0&&z<tub.z1)return k===10?DARK:TRIM}return color},true,true);
 const side=(z,y)=>{const h=half(clamp(z,z0,z1));for(let i=2;i<8;i++)if(y<=h[i][1]){const a=h[i-1],b=h[i];return a[0]+(b[0]-a[0])*clamp((y-a[1])/(b[1]-a[1]||1),0,1)}return h[7][0]};
 return{geo,side,top:topY,hw}}

/** ribbon lying on a lofted side, both flanks: path of [z,y] points. Used for shut lines and stripes */
export function sideLine(body,path,w,color,lift=.004){
 const out=[];
 for(let s=1;s<path.length;s++){const a=path[s-1],b=path[s],n=Math.max(1,Math.ceil(Math.hypot(b[0]-a[0],b[1]-a[1])/.12));
  const dz=b[0]-a[0],dy=b[1]-a[1],L=Math.hypot(dz,dy)||1,oz=-dy/L*w/2,oy=dz/L*w/2;
  for(let i=0;i<n;i++){const q=t=>[a[0]+dz*t,a[1]+dy*t],[az,ay]=q(i/n),[bz,by]=q((i+1)/n);
   for(const k of[-1,1]){const v=(z,y)=>[k*(body.side(z,y)+lift),y,z],c=[v(az+oz,ay+oy),v(bz+oz,by+oy),v(bz-oz,by-oy),v(az-oz,ay-oy)];
    for(const t of k<0?[0,1,2,0,2,3]:[0,2,1,0,3,2])out.push(...c[t])}}}
 const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(out,3));g.computeVertexNormals();return tag(g,color)}
/** shut line across the top of a lofted body between two [x,z] points */
export function topLine(body,a,b,w=.012,color=GAP){
 const out=[],n=Math.max(1,Math.ceil(Math.hypot(b[0]-a[0],b[1]-a[1])/.12)),dx=b[0]-a[0],dz=b[1]-a[1],L=Math.hypot(dx,dz)||1,ox=-dz/L*w/2,oz=dx/L*w/2;
 const lift=(x,z)=>{const r=Math.abs(x)/body.hw(z),t=body.top(z);return[x,t+(r<.36?.036-r*.017:r<.68?.03-(r-.36)*.056:.012-(r-.68)*.115)+.005,z]};
 for(let i=0;i<n;i++){const q=t=>[a[0]+dx*t,a[1]+dz*t],p=q(i/n),r=q((i+1)/n),c=[lift(p[0]+ox,p[1]+oz),lift(r[0]+ox,r[1]+oz),lift(r[0]-ox,r[1]-oz),lift(p[0]-ox,p[1]-oz)];
  for(const t of[0,1,2,0,2,3])out.push(...c[t])}
 const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(out,3));g.computeVertexNormals();
 if(g.attributes.normal.getY(0)<0){const p=g.attributes.position.array;for(let i=0;i<p.length;i+=9)for(let k=0;k<3;k++){const t=p[i+3+k];p[i+3+k]=p[i+6+k];p[i+6+k]=t}g.computeVertexNormals()}
 return tag(g,color)}

/**
 * Curved greenhouse: glass shell, painted roof skin and pillars.
 * cf = base of windscreen z, a = roof front z, c = roof rear z, cr = base of rear glass z
 */
export function canopy({cf,a,c,cr,belt,top,w,color}){
 const hw=w/2,ys=z=>z<a?belt+(top-belt)*Math.sin(clamp((z-cf)/(a-cf),0,1)*1.35)/Math.sin(1.35):z>c?belt+(top-belt)*Math.sin(clamp((cr-z)/(cr-c),0,1)*1.35)/Math.sin(1.35):top;
 const zs=[];const seg=(u,v,n)=>{for(let i=0;i<n;i++)zs.push(u+(v-u)*i/n)};seg(cf,a,6);seg(a,c,6);seg(c,cr,5);zs.push(cr);
 const ring=(z,lift=0)=>{const y=Math.max(ys(z),belt+.012),h=y-belt,k=clamp(h/(top-belt),0,1),p=(x,q)=>[hw*(1-(1-x)*k),q,z];
  return[p(1,belt-.02),p(.95,belt+h*.36),p(.875,belt+h*.72),p(.81,belt+h*.92+lift),p(.7,y+lift),p(.36,y+.022+lift),p(0,y+.03+lift)]};
 // open underneath: start the strip at the right sill and stop at the left sill
 const open=r=>[...r.slice(0,7),...[...r.slice(0,6)].reverse().map(v=>[-v[0],v[1],v[2]])];
 const glass=skin(zs.map(z=>open(ring(z))),()=>0x1c2b30,false,false);
 const roofZ=[];for(let i=0;i<=8;i++)roofZ.push(a-.02+(c-a+.04)*i/8);
 const roof=skin(roofZ.map(z=>{const r=ring(z,.012);return[r[3],r[4],r[5],r[6],...[r[5],r[4],r[3]].map(v=>[-v[0],v[1],v[2]])]}),()=>color,false,false);
 const posts=[],mid=(a+c)/2+.08,tube=(p,q,r,cl)=>posts.push(tag(tubeGeo(p,q,r),cl));
 for(const k of[-1,1]){const at=(z,i)=>{const v=ring(z)[i];return[k*v[0],v[1],v[2]]};
  for(const[z,r,cl]of[[cf,.032,color],[cr,.045,color],[mid,.03,TRIM]]){
   if(z===mid){for(let i=0;i<4;i++)tube(at(z,i),at(z,i+1),r,cl);continue}
   const end=z===cf?a:c;for(let i=0;i<4;i++){const u=z+(end-z)*i/4,v=z+(end-z)*(i+1)/4;tube(at(u,i<3?1:2),at(v,i<2?1:i<3?2:3),r,cl)}}
  for(let i=0;i<4;i++){const u=a+(c-a)*i/4,v=a+(c-a)*(i+1)/4;tube(at(u,3),at(v,3),.026,color)}
  // belt seal
  for(let i=0;i<6;i++){const u=cf+(cr-cf)*i/6,v=cf+(cr-cf)*(i+1)/6;tube(at(u,0),at(v,0),.018,DARK)}}
 return{glass,roof:[roof,...posts]}}

const UP_Y=new THREE.Vector3(0,1,0);
export function tubeGeo(a,b,r,seg=6){const d=new THREE.Vector3(b[0]-a[0],b[1]-a[1],b[2]-a[2]),len=d.length(),g=new THREE.CylinderGeometry(r,r,len+r*.6,seg,1,true);
 g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(UP_Y,d.multiplyScalar(1/(len||1))));return g.translate((a[0]+b[0])/2,(a[1]+b[1])/2,(a[2]+b[2])/2)}

// ---------- shared materials and textures ----------
const cache=new Map();
const cached=(key,make)=>{let m=cache.get(key);if(!m){m=make();cache.set(key,m)}return m};

/** clearcoat paint with flake and road dirt; the same material serves trim, chrome, cloth and alloy via `surf` */
function paintShader(shader){
 shader.vertexShader=shader.vertexShader.replace('#include <common>','#include <common>\nattribute vec4 surf; varying vec4 vSurf; varying vec3 vObj;')
  .replace('#include <begin_vertex>','#include <begin_vertex>\nvSurf = surf; vObj = position;');
 shader.fragmentShader=shader.fragmentShader.replace('#include <common>',`#include <common>
varying vec4 vSurf; varying vec3 vObj;
float vrHash(vec3 p){ p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float vrNoise(vec3 p){ vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
 return mix(mix(mix(vrHash(i), vrHash(i + vec3(1,0,0)), f.x), mix(vrHash(i + vec3(0,1,0)), vrHash(i + vec3(1,1,0)), f.x), f.y),
            mix(mix(vrHash(i + vec3(0,0,1)), vrHash(i + vec3(1,0,1)), f.x), mix(vrHash(i + vec3(0,1,1)), vrHash(i + vec3(1,1,1)), f.x), f.y), f.z); }`)
  .replace('#include <metalnessmap_fragment>',`#include <metalnessmap_fragment>
float vrDirt = vSurf.w * smoothstep(0.62, 0.24, vObj.y) * smoothstep(0.25, 0.85, vrNoise(vObj * 9.0) * 0.7 + vrNoise(vObj * 41.0) * 0.45);
float vrNear = clamp(1.0 - length(fwidth(vObj)) * 220.0, 0.0, 1.0);
float vrFlake = vrHash(floor(vObj * 320.0)) - 0.5;
diffuseColor.rgb *= 1.0 + vrFlake * 0.45 * vSurf.z * vrNear;
diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.15, 0.11, 0.07), vrDirt * 0.75);
roughnessFactor = mix(clamp(vSurf.x + vrFlake * 0.2 * vSurf.z * vrNear, 0.05, 1.0), 0.95, vrDirt);
metalnessFactor = vSurf.y * (1.0 - vrDirt);`)
  .replace('#include <lights_physical_fragment>','#include <lights_physical_fragment>\nmaterial.clearcoat *= vSurf.z * (1.0 - vrDirt);')
  .replace('#include <lights_fragment_maps>',`#include <lights_fragment_maps>
#if defined( USE_ENVMAP ) && defined( RE_IndirectSpecular )
 radiance *= 1.6;
 #ifdef USE_CLEARCOAT
  clearcoatRadiance *= 1.6;
 #endif
#endif`)}
export const paintMaterial=()=>cached('paint',()=>{const m=new THREE.MeshPhysicalMaterial({vertexColors:true,roughness:.35,metalness:.35,clearcoat:1,clearcoatRoughness:.05});
 m.onBeforeCompile=paintShader;m.customProgramCacheKey=()=>'vr-car';return m});
export const glassMaterial=()=>cached('glass',()=>{const m=new THREE.MeshPhysicalMaterial({vertexColors:true,roughness:.03,metalness:0,ior:1.52,specularIntensity:1,transparent:true,opacity:.34,depthWrite:false});
 // reflections stay strong at glancing angles while the pane stays clear head on
 m.onBeforeCompile=s=>{s.fragmentShader=s.fragmentShader.replace('#include <opaque_fragment>',`#include <opaque_fragment>
float vrFres = pow(1.0 - saturate(dot(normal, normalize(vViewPosition))), 3.0);
gl_FragColor.a = clamp(diffuseColor.a + vrFres * 0.6 + dot(totalSpecular, vec3(0.33)) * 0.8, 0.0, 0.96);`)};
 m.customProgramCacheKey=()=>'vr-glass';return m});
/** lamp lenses; per car so brakes and headlights can be switched */
export const lensMaterial=(emissive,intensity)=>new THREE.MeshPhysicalMaterial({vertexColors:true,emissive,emissiveIntensity:intensity,roughness:.12,metalness:.45,clearcoat:1,clearcoatRoughness:.02});

function canvasTex(w,h,draw){const c=document.createElement('canvas');c.width=w;c.height=h;draw(c.getContext('2d'));const t=new THREE.CanvasTexture(c);t.colorSpace=THREE.SRGBColorSpace;t.anisotropy=4;return t}

/** normal map for the tyre lathe: u runs round the tyre, v from inner bead across the tread to outer bead */
function tyreNormals(){
 return cached('tyreN',()=>{const W=512,H=128,h=new Float32Array(W*H),d=new Uint8Array(W*H*4);
  for(let y=0;y<H;y++)for(let x=0;x<W;x++){const u=x/W,v=y/(H-1),e=Math.abs(v-.5);let q=0;
   if(e<.2){const groove=[0,.075,.15].some(g=>Math.abs(e-g)<.011),sipe=((u*56+e*14)%1)<.16&&e>.02;q=groove?-1:sipe?-.6:0}
   else{const s=e-.2;if(s>.03&&s<.05||s>.21&&s<.225)q=.6;else if(s>.09&&s<.16){const c=(u*3)%1;if(c<.42&&((c*48)%1)<.6&&((s*90)%1)<.8)q=.55}else q=.08*Math.sin(s*300)}
   h[y*W+x]=q}
  for(let y=0;y<H;y++)for(let x=0;x<W;x++){const at=(i,j)=>h[clamp(j,0,H-1)*W+(i+W)%W];let nx=(at(x-1,y)-at(x+1,y))*1.3,ny=(at(x,y-1)-at(x,y+1))*1.3;const l=Math.hypot(nx,ny,1),i=(y*W+x)*4;
   d[i]=(nx/l*.5+.5)*255;d[i+1]=(ny/l*.5+.5)*255;d[i+2]=(1/l*.5+.5)*255;d[i+3]=255}
  const t=new THREE.DataTexture(d,W,H);t.wrapS=THREE.RepeatWrapping;t.magFilter=THREE.LinearFilter;t.minFilter=THREE.LinearMipmapLinearFilter;t.generateMipmaps=true;t.anisotropy=8;t.needsUpdate=true;return t})}

// ---------- wheels (unit radius, unit width, axle on x, outer face +x) ----------
function tyreGeo(knobs,seg){
 const prof=[[.66,-.42],[.72,-.485],[.82,-.5],[.9,-.49],[.95,-.455],[.985,-.39],[1,-.3],[1,-.1],[1,.1],[1,.3],[.985,.39],[.95,.455],[.9,.49],[.82,.5],[.72,.485],[.66,.42]];
 const g=new THREE.LatheGeometry(prof.map(p=>new THREE.Vector2(p[0]*(knobs?.95:1),p[1])),seg).rotateZ(-Math.PI/2).toNonIndexed();
 if(!knobs)return g;
 const list=[g];for(let i=0;i<18;i++)for(const k of[-1,1])list.push(new THREE.BoxGeometry(.5,.09,.13).rotateY(k*.45).translate(k*.24,.96,0).rotateX((i+(k>0?.5:0))*Math.PI/9).toNonIndexed());
 return join(list)}
function rimGeo(style,hub){
 const L=[],add=(g,c,s)=>L.push(tag(g,c,s)),X=(g,x)=>g.rotateZ(-Math.PI/2).translate(x,0,0);
 const hc=hub??CHROME,hs=style==='tractor'?SURF.paint:style==='wire'?SURF.chrome:SURF.alloy;
 add(new THREE.TorusGeometry(.66,.045,6,32).rotateY(Math.PI/2).translate(.43,0,0),hc,hs);
 add(X(new THREE.CylinderGeometry(.665,.665,.86,24,1,true),0),DARK,SURF.steel);
 add(new THREE.CircleGeometry(.665,24).rotateY(Math.PI/2).translate(-.12,0,0),GAP);
 add(X(new THREE.CylinderGeometry(.5,.5,.07,28),.04),0x8a8f96,SURF.steel);           // brake disc
 add(X(new THREE.CylinderGeometry(.22,.22,.1,16),.09),0x3b3d42,SURF.steel);
 const spoke=(a,off,w,t,x0,x1,r0=.14,r1=.65)=>{const g=new THREE.BoxGeometry(t,r1-r0,w),p=g.attributes.position;
  for(let i=0;i<p.count;i++){const f=(p.getY(i)/(r1-r0))+.5;p.setXYZ(i,p.getX(i)+x0+(x1-x0)*f,p.getY(i)+(r0+r1)/2,p.getZ(i)*(1.25-.4*f)+off*f)}
  g.computeVertexNormals();add(g.rotateX(a),hc,hs)};
 if(style==='wire'){for(let i=0;i<16;i++){const a=i*Math.PI/8;spoke(a,.22,.022,.022,.46,.3);spoke(a,-.22,.022,.022,.34,.3)}}
 else if(style==='steel'||style==='tractor'){add(X(new THREE.CylinderGeometry(.62,.64,.06,28),.33),hc,hs);
  for(let i=0;i<6;i++){const a=i*Math.PI/3;add(new THREE.CircleGeometry(.1,10).rotateY(Math.PI/2).translate(.365,Math.cos(a)*.42,Math.sin(a)*.42),DARK)}}
 else if(style==='racing'){for(let i=0;i<10;i++)spoke(i*Math.PI/5,.08,.09,.05,.42,.36)}
 else for(let i=0;i<5;i++){const a=i*Math.PI*.4;spoke(a-.06,-.07,.085,.07,.45,.36);spoke(a+.06,.07,.085,.07,.45,.36)}
 add(X(new THREE.CylinderGeometry(.15,.18,.16,16),.41),hc,hs);
 add(X(new THREE.CylinderGeometry(.065,.08,.05,12),.5),CHROME);
 for(let i=0;i<5;i++){const a=i*Math.PI*.4+.3;add(X(new THREE.CylinderGeometry(.028,.028,.05,6),.5).translate(0,Math.cos(a)*.115,Math.sin(a)*.115),0x6a6f77,SURF.steel)}
 add(tubeGeo([.44,.54,.2],[.53,.6,.22],.022),DARK);                                   // valve
 return join(L)}
function caliperGeo(color){
 const s=new THREE.Shape();s.absarc(0,0,.57,-.62,.62,false);s.absarc(0,0,.34,.62,-.62,true);
 const g=new THREE.ExtrudeGeometry(s,{depth:.15,bevelEnabled:false,curveSegments:8});
 // shape x = up, shape y = along the car, extrusion = along the axle
 g.applyMatrix4(new THREE.Matrix4().makeBasis(new THREE.Vector3(0,.82,.57),new THREE.Vector3(0,-.57,.82),new THREE.Vector3(1,0,0)).setPosition(.05,0,0));
 return tag(creased(g),color,SURF.alloy)}

const _m=new THREE.Matrix4(),_q=new THREE.Quaternion(),_e=new THREE.Euler(0,0,0,'YXZ'),_p=new THREE.Vector3(),_s=new THREE.Vector3();
/**
 * All four wheels in two or three instanced draws.
 * list: [{x,y,z,r,w,front}] in the parent's space; returns {update(dt,speed,steer)}
 */
export function makeWheels(parent,list,{style='alloy',hub,knobs=false,knobRear=false,caliper=0xc4161c,seg=40}={}){
 const sets=[];
 const inst=(geo,mat,items,name,turns)=>{const m=new THREE.InstancedMesh(geo,mat,items.length);m.name=name;m.castShadow=name!=='caliper';m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  geo.addEventListener('dispose',()=>m.dispose());parent.add(m);sets.push({m,items,turns});return m};
 const tyreMat=new THREE.MeshStandardMaterial({color:0x17181a,roughness:.88,metalness:0,normalMap:tyreNormals(),normalScale:new THREE.Vector2(.9,.9)});
 const knob=knobs?list:knobRear?list.filter(w=>!w.front):[],plain=list.filter(w=>!knob.includes(w));
 if(plain.length)inst(tyreGeo(false,seg),tyreMat,plain,'wheel',true);
 if(knob.length)inst(tyreGeo(true,seg),tyreMat,knob,'wheel',true);
 inst(rimGeo(style,hub),paintMaterial(),list,'wheel',true);
 if(caliper!=null&&knob!==list&&!knobRear)inst(caliperGeo(caliper),paintMaterial(),list,'caliper',false);
 const place=steer=>{for(const{m,items,turns}of sets){for(let i=0;i<items.length;i++){const w=items[i],k=w.x<0?-1:1;
    _e.set(turns?w.a*k:0,(k<0?Math.PI:0)+(w.front?-steer:0),0);
    m.setMatrixAt(i,_m.compose(_p.set(w.x,w.y,w.z),_q.setFromEuler(_e),_s.set(w.w,w.r,w.r)))}
   m.instanceMatrix.needsUpdate=true}};
 for(const w of list)w.a=0;
 place(0);for(const{m}of sets){m.computeBoundingSphere();m.boundingSphere.radius+=.3}
 return{update(dt,speed,steer){for(const w of list)w.a=(w.a-speed/w.r*dt)%(Math.PI*2);place(steer)}}}

// ---------- car builder ----------
const box=(w,h,d,x,y,f,rx=0)=>{const g=rbox(w,h,d);if(rx)g.rotateX(rx);return g.translate(x,y,-f)};
const cyl=(r0,r1,h,x,y,f,seg=18)=>new THREE.CylinderGeometry(r0,r1,h,seg).translate(x,y,-f);
/** square bar between two car-space points given as [x,y,f] */
function beam(a,b,tx,ty=tx){const A=new THREE.Vector3(a[0],a[1],-a[2]),B=new THREE.Vector3(b[0],b[1],-b[2]),d=B.clone().sub(A),g=rbox(tx,ty,d.length());
 g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0,0,1),d.normalize()));A.add(B).multiplyScalar(0.5);return g.translate(A.x,A.y,A.z)}
/** side profile (f,y) extruded across width w, bevelled without growing the outline */
function extrude(shape,w,x=0,bev=0.05){const g=new THREE.ExtrudeGeometry(shape,{depth:w-2*bev,bevelThickness:bev,bevelSize:bev,bevelOffset:-bev,bevelSegments:3,curveSegments:16});
 return creased(g.rotateY(Math.PI/2).translate(x-(w-2*bev)/2,0,0))}
const poly=pts=>{const s=new THREE.Shape();pts.forEach((p,i)=>i?s.lineTo(p[0],p[1]):s.moveTo(p[0],p[1]));return s};
/** merges [geometry, colour, surf] entries */
function merge(list,uv=false){const out=list.map(([g,c,surf])=>{const o=g.attributes.surf?g:tag(g,c,surf);if(!uv)o.deleteAttribute('uv');return o});return join(out)}
function mesh(list,mat,parent,name,uv){if(!list.length)return null;const m=new THREE.Mesh(merge(list,uv),mat);m.name=name;m.castShadow=!mat.transparent;m.receiveShadow=!mat.transparent;parent.add(m);return m}

const plateMat=text=>cached('p'+text,()=>new THREE.MeshStandardMaterial({roughness:0.35,metalness:.1,map:canvasTex(512,64,g=>{
 [['#f4f4ee',0],['#f7c915',256]].forEach(([bg,x])=>{g.fillStyle=bg;g.fillRect(x,0,256,64);g.fillStyle='#111';g.font='bold 46px Arial, sans-serif';g.textAlign='center';g.textBaseline='middle';g.fillText(text,x+128,35,236)})})}));
const roundelMat=num=>cached('n'+num,()=>new THREE.MeshStandardMaterial({roughness:0.35,alphaTest:0.5,polygonOffset:true,polygonOffsetFactor:-2,map:canvasTex(128,128,g=>{
 g.clearRect(0,0,128,128);g.fillStyle='#fff';g.beginPath();g.arc(64,64,62,0,Math.PI*2);g.fill();g.fillStyle='#111';g.font='bold 76px Arial, sans-serif';g.textAlign='center';g.textBaseline='middle';g.fillText(String(num),64,70,100)})}));

/** lower shell: lofted body with wheel arches and an open cabin tub */
function shell(s,color){const{L,W,r,wf,wr,belt,nose,cf,cr,tail}=s,h=L/2,R=r+0.07;
 const tubF=Math.min(cf-0.08,wf-R-0.02),tubR=Math.max(cr,wr+R+0.02);
 return loftBody({width:W,color,arches:[[-wf,r,R],[-wr,r,R]],tub:{z0:-tubF,z1:-tubR,floor:0.46},
  top:[[-h,nose],[-h+.12,nose+.06],[-h+.3,nose+.11],[-h+.6,nose+.155],[-cf,belt],[-cr,belt],[Math.max(-cr+.1,h-.6),tail],[h-.14,tail],[h,tail-.1]]})}

/** bonnet, door and boot shut lines, handles, filler cap */
function panelDetail(s,body,add,color){const{L,W,belt,cf,cr}=s,h=L/2,van=s.roof>2;
 const front=-cf+.1,rear=van?-cr:Math.min(front+1.15,-cr+.3),sill=.42;
 add(sideLine(body,[[front,belt-.03],[front-.02,sill+.12],[front+.1,sill],[rear-.08,sill],[rear,sill+.1],[rear,belt-.03]],.012,GAP));
 for(const k of[-1,1]){
  add(box(.022,.035,.16,k*(body.side(rear-.18,belt-.12)+.008),belt-.12,-(rear-.18)),CHROME);
  add(box(.008,.05,.19,k*(body.side(rear-.18,belt-.12)+.001),belt-.125,-(rear-.18)),GAP);
  add(topLine(body,[k*W*.34,-h+.16],[k*W*.37,-cf-.03]));
  add(box(.09,.05,.09,k*(body.side(-s.wf-.55,s.nose-.02)+.004),s.nose-.02,s.wf+.55),0xf0a020)}   // side repeater
 add(topLine(body,[-W*.34,-h+.16],[W*.34,-h+.16]));
 add(topLine(body,[-W*.4,-cf-.03],[W*.4,-cf-.03],.05,DARK));                                         // scuttle vent
 add(cyl(.075,.075,.012,0,0,0,16).rotateZ(Math.PI/2).translate(body.side(h-.7,belt-.16)+.002,belt-.16,h-.7),color);
 add(new THREE.TorusGeometry(.078,.006,4,16).rotateY(Math.PI/2).translate(body.side(h-.7,belt-.16)+.008,belt-.16,h-.7),GAP)}

function driver(x,eye,ef,hide,helmet){const y=eye;
 hide(box(0.38,0.46,0.24,x,y-0.42,ef-0.1,0.12),0x34495e);
 hide(new THREE.IcosahedronGeometry(0.128,2).translate(x,y-0.03,-(ef-0.07)),SKIN,SURF.skin);
 hide(new THREE.SphereGeometry(helmet?0.165:0.142,18,10,0,Math.PI*2,0,helmet?Math.PI*0.62:Math.PI*0.45).translate(x,y-0.01,-(ef-0.08)),helmet||0x4a3222,helmet?SURF.paint:SURF.fabric);
 for(const k of[-1,1])hide(beam([x+k*0.2,y-0.26,ef-0.08],[x+k*0.14,y-0.38,ef+0.3],0.08),0x34495e)}

/** builds one car; returns {group, update(state,dt), setBrake, setHeadlights, setFirstPerson, eye} */
export function createCarModel({type='hatch',color,number=1,player=false}={}){
 if(!SPEC[type])type='hatch';
 const s=SPEC[type],col=color??s.color,{L,W,belt,eye:ey,ef}=s,h=L/2,tractor=type==='tractor';
 const solid=[],hidden=[],glassL=[],heads=[],brakes=[],plates=[],rounds=[];
 const add=(g,c,sf)=>solid.push([g,c,sf]),hide=(g,c,sf)=>hidden.push([g,c,sf]),glass=g=>glassL.push([g,0x1c2b30]);
 const ex=tractor?0.14:W*0.21;

 const plate=(y,f,rear)=>{const g=new THREE.PlaneGeometry(0.52,0.13),u=g.attributes.uv;for(let i=0;i<u.count;i++)u.setX(i,u.getX(i)/2+(rear?0.5:0));if(!rear)g.rotateY(Math.PI);plates.push([g.translate(0,y,-f)])};
 const roundel=(x,y,f,d)=>{for(const k of[-1,1])rounds.push([new THREE.PlaneGeometry(d,d).rotateY(k*Math.PI/2).translate(k*x,y,-f)])};
 const lamp3=(x,y,f,r)=>{add(new THREE.TorusGeometry(r*1.08,r*.16,8,22).translate(x,y,-f),CHROME);heads.push([new THREE.SphereGeometry(r,18,8,0,Math.PI*2,0,Math.PI/2).scale(1,.45,1).rotateX(-Math.PI/2).translate(x,y,-f),0xf4f1df])};

 if(tractor){
  const red=col;
  add(extrude(poly([[-0.05,0.55],[1.38,0.55],[1.4,1.0],[1.3,1.1],[-0.05,1.16]]),0.56),red);      // bonnet
  add(box(0.4,0.32,1.9,0,0.5,0.15),TRIM);add(box(0.5,0.4,0.55,0,0.6,-0.55),TRIM);                 // chassis, gearbox
  for(let i=0;i<6;i++)add(box(0.52,0.025,0.5,0,0.5+i*0.045,0.35),0x3a3530,SURF.steel);            // engine fins
  add(box(1.0,0.09,0.12,0,0.34,s.wf),TRIM);add(box(1.1,0.14,0.14,0,s.rR,s.wr),TRIM);             // axles
  add(box(0.46,0.42,0.03,0,0.83,1.4),DARK);for(let i=0;i<7;i++)add(box(0.44,0.018,0.02,0,0.65+i*0.058,1.42),CHROME);
  add(cyl(0.045,0.045,0.75,-0.18,1.5,0.6),DARK);add(cyl(0.07,0.07,0.22,-0.18,1.56,0.6),0x3a3530,SURF.steel); // exhaust
  for(const k of[-1,1]){                                                                          // mudguards, footplates
   const m=new THREE.Shape(),f=s.wr,y=s.rR;m.absarc(f,y,s.rR+0.14,0.2,Math.PI-0.35,false);m.absarc(f,y,s.rR+0.07,Math.PI-0.35,0.2,true);
   add(extrude(m,0.36,k*0.62,0.02),red);add(box(0.3,0.05,0.7,k*0.42,0.52,-0.05),TRIM);
   add(topStrip(k*0.281,0.86,-1.25,-0.05),GAP);for(let i=0;i<5;i++)add(box(0.006,0.035,0.34,k*0.281,0.68+i*0.07,0.95),GAP)}
  add(box(0.34,0.07,0.32,ex,ey-0.72,ef-0.1),SEAT);add(box(0.34,0.25,0.06,ex,ey-0.56,ef-0.28),SEAT);add(beam([0,0.7,ef-0.1],[ex,ey-0.75,ef-0.1],0.08),TRIM);
  add(box(0.5,0.2,0.08,0,1.12,-0.04),TRIM);add(cyl(0.05,0.05,0.02,ex,1.23,-0.04),CHROME);        // dash
  add(beam([ex,0.95,0.05],[ex,ey-0.45,ef+0.4],0.05),DARK);
  for(const k of[-1,1]){add(cyl(0.09,0.06,0.11,0,0,0).rotateX(-Math.PI/2).translate(k*0.37,1.02,-1.03),red);lamp3(k*0.37,1.02,1.085,0.078);add(beam([k*0.26,1.0,1.0],[k*0.37,1.02,1.02],0.04),TRIM);
   brakes.push([box(0.1,0.08,0.04,k*0.62,s.rR*2+0.02,s.wr-0.42),0xa01010])}
  plate(0.6,1.425,false);plate(0.95,-1.33,true);add(box(0.56,0.17,0.02,0,0.95,-1.315),TRIM);add(beam([0,0.65,-0.75],[0,0.95,-1.3],0.06),TRIM);
  roundel(0.29,0.9,0.55,0.34);
 }else{
  const body=shell(s,col),van=type==='van',classic=type==='classic';
  add(body.geo);panelDetail(s,body,add,col);
  add(box(W-0.5,0.26,s.wf-s.wr-2*s.r-0.2,0,0.3,(s.wf+s.wr)/2),DARK);
  for(const f of[s.wf,s.wr])add(box(W-0.62,0.3,0.3,0,s.r+0.02,f),GAP);                                  // wheel wells
  const bump=type==='hatch'||van?TRIM:classic?CHROME:col;
  add(box(W*0.84,0.12,0.14,0,0.33,h-0.04),bump);add(box(W*0.84,0.13,0.14,0,0.37,-h+0.04),bump);
  const greenhouse=o=>{const c=canopy({belt,w:W-0.1,color:col,...o});glass(c.glass);for(const g of c.roof)hide(g);
   for(const k of[-1,1])hide(beam([k*0.04,belt+0.03,s.cf-0.02],[k*0.5,belt+0.09,s.cf-0.13],0.016),DARK);            // wipers
   hide(box(0.012,0.09,0.012,-0.3,o.top+0.08,-o.c+0.1),DARK)};
  if(van){
   greenhouse({cf:-s.cf,a:-0.98,c:-s.cr-0.12,cr:-s.cr,top:2.0});
   hide(box(W-0.1,0.24,1.0-s.cr+0.1,0,2.12,(s.cr+0.9)/2,0.1),col);
   hide(box(W,s.roof-s.tail+0.2,h+s.cr,0,(s.roof+s.tail-0.2)/2,(s.cr-h)/2,0.12),col);
   for(const k of[-1,1]){const x=k*(W/2+0.003);hide(box(0.012,0.22,1.7,x,1.55,-1.15),0xd9822b);
    for(const f of[s.cr-0.12,-0.75])hide(box(0.006,s.roof-s.tail-0.12,0.012,x,1.62,f),GAP);
    hide(box(0.02,0.03,h+s.cr-0.5,x,1.2,(s.cr-h)/2),DARK);hide(box(0.025,0.04,0.16,x,1.34,-0.6),DARK)}
   add(box(0.012,1.0,0.012,0,1.6,-h),GAP);for(const k of[-1,1])add(box(0.03,0.16,0.03,k*0.1,1.35,-h-0.008),DARK);
  }else if(classic){
   const x=W/2-0.14,y=belt+0.27,f=s.cf-0.14;
   glass(beam([0,belt,s.cf],[0,y,f],W-0.3,0.012));hide(beam([-x,y,f],[x,y,f],0.035),CHROME);
   for(const k of[-1,1])hide(beam([k*x,belt-0.02,s.cf],[k*x,y,f],0.035),CHROME);
   add(box(W-0.3,0.08,0.3,0,belt-0.02,-1.0),TRIM);add(box(0.12,0.015,1.1,0,s.tail+0.04,-1.35),0xf1ead8);
   add(topStrip(0,s.nose+0.19,-h+0.6,-s.cf,0.12),0xf1ead8);
   for(const k of[-1,1])add(cyl(0.02,0.02,h*1.0,0,0,0,10).rotateX(Math.PI/2).translate(k*(W/2+0.005),0.34,0),CHROME);
  }else{
   greenhouse({cf:-s.cf,a:-s.rf,c:type==='rally'?1.05:1.2,cr:type==='rally'?1.5:1.7,top:s.roof-0.03});
   add(box(W-0.4,0.03,0.2,0,s.tail+0.035,-h+0.3),TRIM);
  }
  if(type==='rally'){const stripe=0xf5f2ea,accent=0xf0b020;
   add(sideLine(body,[[-h+0.5,0.71],[h-0.35,0.71]],0.12,stripe,0.006));add(sideLine(body,[[-h+0.7,0.6],[h-0.35,0.6]],0.05,accent,0.007));
   for(const k of[-1,1]){add(topLine(body,[k*0.2,-h+0.55],[k*0.2,-s.cf],0.13,stripe));
    add(beam([k*0.55,s.tail-0.05,-h+0.2],[k*0.55,1.25,-h+0.1],0.06,0.14),TRIM);add(box(0.04,0.2,0.4,k*0.84,1.28,-h+0.12),accent);
    for(const f of[s.wf,s.wr])add(box(0.03,0.2,0.03,k*(W/2-0.06),0.24,f-s.r-0.08),0xc4161c)}                  // mud flaps
   add(box(1.68,0.05,0.34,0,1.27,-h+0.13,0.1),accent);
   add(box(0.5,0.07,0.34,0,belt+0.0,1.0),TRIM);for(let i=0;i<4;i++)add(box(0.44,0.012,0.025,0,belt+0.04,0.9+i*0.07),GAP);
   for(const k of[-0.45,-0.16,0.16,0.45]){add(cyl(0.105,0.085,0.09,0,0,0).rotateX(-Math.PI/2).translate(k,0.54,-(h+0.02)),TRIM);lamp3(k,0.54,h+0.068,0.082)}
  }
  // grille, lights, plates, mirrors, exhaust
  const gy=van?0.62:0.47,gw=classic?0.6:0.66;
  add(box(gw+0.06,0.22,0.03,0,gy,h-0.01),classic?CHROME:TRIM);add(box(gw,0.17,0.03,0,gy,h),GAP);
  for(let i=0;i<4;i++)add(box(gw-0.03,0.012,0.02,0,gy-0.06+i*0.04,h+0.017),CHROME);
  for(let i=1;i<9;i++)add(box(0.008,0.16,0.012,-gw/2+i*gw/9,gy,h+0.012),TRIM);
  const hy=van?0.74:classic?0.56:0.555;
  for(const k of[-1,1]){const x=k*(W/2-0.33);
   if(classic){add(cyl(0.13,0.11,0.1,0,0,0).rotateX(-Math.PI/2).translate(x,hy,-(h-0.02)),col);lamp3(x,hy,h+0.035,0.105)}
   else{add(box(0.34,0.15,0.04,x,hy,h-0.012),GAP);add(box(0.31,0.012,0.02,x,hy+0.075,h+0.012),CHROME);
    heads.push([box(0.3,0.115,0.05,x,hy,h+0.005,0),0xdfe6ea]);lamp3(x-k*0.06,hy,h+0.028,0.038);add(box(0.07,0.045,0.02,x+k*0.1,hy-0.02,h+0.028),0xf0a020)}
   const bw=van?0.14:0.26,bh=van?0.36:0.12,bx=k*(W/2-(van?0.18:0.34)),by=van?0.95:s.tail-0.24;
   add(box(bw+0.04,bh+0.035,0.03,bx,by,-h+0.005),GAP);brakes.push([box(bw,bh,0.045,bx,by,-h-0.008),0xa01010]);
   brakes.push([box(bw*0.8,0.012,0.012,bx,by+bh*0.22,-h-0.032),0xff6050]);
   // door mirrors on stalks, with a glass face
   const mx=k*(W/2+0.1),mf=s.cf-0.1;
   add(box(0.18,0.12,0.11,mx,belt+0.1,mf,0.05),col);add(box(0.15,0.09,0.006,mx,belt+0.1,mf-0.059),0xdde4ea,SURF.chrome);add(beam([k*(W/2-0.08),belt+0.02,mf],[mx,belt+0.07,mf],0.035,0.05),DARK)}
  for(const k of classic||type==='rally'?[-1,1]:[-1]){add(cyl(0.055,0.055,0.2,0,0,0,16).rotateX(Math.PI/2).translate(k*W*0.28,0.28,h),CHROME);add(new THREE.CircleGeometry(0.04,16).translate(k*W*0.28,0.28,h+0.101),GAP)}
  plate(0.34,h+0.035,false);plate(van?0.72:0.54,-h-0.012,true);
  roundel(body.side(type==='rally'?-0.05:-ef+0.05,type==='rally'?0.66:belt-0.24)+0.009,type==='rally'?0.66:belt-0.24,type==='rally'?0.05:ef-0.05,0.4);
  // interior seen through the glass: seats, dashboard, binnacle with dials
  for(const k of[-1,1]){add(box(0.44,0.1,0.42,k*ex,ey-0.7,ef-0.02),SEAT);add(box(0.44,0.55,0.11,k*ex,ey-0.46,ef-0.28,0.14),SEAT);add(box(0.2,0.14,0.08,k*ex,ey-0.11,ef-0.34,0.14),SEAT)}
  add(box(W-0.3,0.16,0.24,0,belt-0.1,s.cf-0.18),TRIM);add(box(0.34,0.09,0.14,ex,belt,s.cf-0.2),DARK);
  for(const k of[-1,1])add(new THREE.CircleGeometry(0.038,16).translate(ex+k*0.075,belt,-(s.cf-0.272)),0xe8e4d8);
  add(box(0.2,0.1,0.02,0,belt-0.1,s.cf-0.31),0x39566b);
 }
 driver(ex,ey,ef,hide,type==='rally'?0xf0b020:type==='classic'?0xefe6d2:0);

 const group=new THREE.Group();group.name='car-'+type;
 const pivot=tractor?0.7:0.5,body=new THREE.Group(),inner=new THREE.Group();body.position.y=pivot;inner.position.y=-pivot;body.add(inner);group.add(body);
 const paint=paintMaterial();
 const headMat=lensMaterial(0xffedbb,0.12),brakeMat=lensMaterial(0xff1a10,0.2);
 mesh(solid,paint,inner,'body');const roofM=mesh(hidden,paint,inner,'roof'),glassM=mesh(glassL,glassMaterial(),inner,'glass');
 mesh(heads,headMat,inner,'headlights');mesh(brakes,brakeMat,inner,'brakelights');mesh(plates,plateMat(s.plate),inner,'plate',true);mesh(rounds,roundelMat(number),inner,'roundel',true);

 // steering wheel: column tilted, rim spins about its own axis
 const column=new THREE.Group();column.position.set(ex,tractor?ey-0.44:belt-0.03,-(ef+0.42));column.rotation.x=tractor?-0.85:-0.35;inner.add(column);
 const sw=[[new THREE.TorusGeometry(0.17,0.022,8,32),DARK],[rbox(0.32,0.035,0.02),TRIM],[rbox(0.035,0.16,0.02).translate(0,-0.08,0),TRIM],[cyl(0.04,0.04,0.035,0,0,0,14).rotateX(Math.PI/2),DARK],[rbox(0.03,0.035,0.048).translate(0,0.17,0),0xf0b020]];
 const steering=mesh(sw,paint,column,'steering');

 // wheels stay on the ground while the body moves; front ones steer
 const list=[];
 for(const[f,r,front]of[[s.wf,s.r,true],[s.wr,s.rR??s.r,false]])for(const k of[-1,1]){
  const tw=tractor?(front?0.16:0.34):type==='van'?0.25:0.23,x=tractor?k*(front?0.55:0.63):k*(W/2-tw/2+0.005);
  list.push({x,y:r,z:-f,r,w:tw,front})}
 const wheels=makeWheels(group,list,tractor?{style:'tractor',hub:0xe8c33a,knobRear:true,caliper:null}:
  type==='classic'?{style:'wire'}:type==='van'?{style:'steel',hub:0x9aa0a8}:type==='rally'?{style:'alloy',hub:0xd9b25a}:{style:'alloy'});

 let lamp=null;
 if(player){lamp=new THREE.SpotLight(0xfff1cf,0,70,0.62,0.55,1.2);lamp.castShadow=false;lamp.position.set(0,tractor?1.15:0.8,-h-0.15);lamp.target.position.set(0,0,-h-16);group.add(lamp,lamp.target)}

 let t=0,roll=0,pitch=0;
 const eye={x:ex,y:ey,z:-ef};
 return{group,eye,
  update(st,dt){const v=st.speed||0,steer=THREE.MathUtils.clamp(st.steer||0,-1,1),k=Math.min(1,dt*10);t+=dt;
   wheels.update(dt,v,steer*0.5);
   steering.rotation.z=-steer*2;
   roll+=(THREE.MathUtils.clamp(st.roll||0,-0.12,0.12)-roll)*k;pitch+=(THREE.MathUtils.clamp(st.pitch||0,-0.2,0.2)-pitch)*k;
   body.rotation.z=roll;body.rotation.x=pitch;
   const a=Math.min(Math.abs(v)/25,1)*(st.onRoad===false?0.022:0.007);body.position.y=pivot+a*(Math.sin(t*17)+0.5*Math.sin(t*29))+(tractor?0.004*Math.sin(t*43):0)},
  setBrake(on){brakeMat.emissiveIntensity=on?2.8:0.2},
  setHeadlights(on){headMat.emissiveIntensity=on?2.4:0.12;if(lamp)lamp.intensity=on?220:0},
  setFirstPerson(on){if(roofM)roofM.visible=!on;if(glassM)glassM.visible=!on},
 };
}
/** flat stripe running fore-aft at height y between two z values */
function topStrip(x,y,z0,z1,w=.006){return rbox(w,.006,z1-z0).translate(x,y,(z0+z1)/2)}
