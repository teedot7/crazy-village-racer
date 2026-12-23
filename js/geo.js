import {addDrives} from './ashley.js';
import {gunzip,readLand} from './pack.js';
export {rng} from './rng.js';
// Shared world maths. x = metres east, z = metres SOUTH, y = up. heading 0 = facing -z (north), increases clockwise (east = +PI/2).
const get=async(u,opts)=>{const r=await fetch(u,opts);if(!r.ok)throw Error(u+' '+r.status);return r};
/** {world, land}: roads, houses and circuits are ready at once; heights, trees and hedges are filled in when `land` resolves. */
export async function openWorld(dir='data/'){
 if(!globalThis.DecompressionStream){const world=await loadWorld(dir+'world.json');return{world,land:Promise.resolve()}} // older browsers read the plain files
 const packed=get(dir+'land.pack',{priority:'low'}).then(gunzip);packed.catch(()=>{}); // reported through `land`
 const d=JSON.parse(new TextDecoder().decode(await gunzip(await get(dir+'core.pack')))),T=d.terrain;
 T.h=new Float32Array(T.nx*T.nz).fill(T.base);addDrives(d); // level ground until the heights arrive
 const world=new World(d);
 return{world,land:packed.then(b=>{const l=readLand(b);unpack(world,l.terrain.buffer,l.canopy.buffer);world.trees=l.trees;world.hedges=l.hedges})}}
export async function loadWorld(url='data/world.json'){const d=await(await get(url)).json(),dir=url.replace(/[^/]*$/,'');
 // heights and vegetation from laser scans sit in binary files beside world.json
 const extra=async n=>{try{return await(await get(dir+n)).json()}catch{return null}};
 const[t,c,shapes,looks]=await Promise.all([...[d.terrain,d.canopy].map(async q=>q?.file?(await get(dir+q.file)).arrayBuffer():null),extra('houses.json'),extra('looks.json')]);
 d.shapes=shapes?.houses||{};d.looks=looks||{};
 addDrives(d);return new World(unpack(d,t,c))}
export function unpack(d,t,c){if(t){const q=new Uint16Array(t),T=d.terrain,h=T.h?.length===q.length?T.h:T.h=new Float32Array(q.length);for(let i=0;i<q.length;i++)h[i]=T.base+q[i]*T.scale}if(c)d.canopy.v=new Uint8Array(c);return d}
export const fwd=h=>({x:Math.sin(h),z:-Math.cos(h)});
export const headingOf=(dx,dz)=>Math.atan2(dx,-dz);
export const wrap=a=>Math.atan2(Math.sin(a),Math.cos(a));
export const clamp=(v,a,b)=>v<a?a:v>b?b:v;
export const lerp=(a,b,t)=>a+(b-a)*t;
export function pointInPoly(x,z,p){let c=false;for(let i=0,j=p.length-1;i<p.length;j=i++){const a=p[i],b=p[j];if((a[1]>z)!==(b[1]>z)&&x<(b[0]-a[0])*(z-a[1])/(b[1]-a[1])+a[0])c=!c}return c}
export class World{
 constructor(d){Object.assign(this,d);this.circuits=d.circuits.map(c=>new Circuit(c,this));this._grid=new Map();
  for(const r of this.roads)for(let i=1;i<r.pts.length;i++){const a=r.pts[i-1],b=r.pts[i],s={a,b,r},n=Math.ceil(Math.hypot(b[0]-a[0],b[1]-a[1])/20)||1,done=new Set();
   for(let k=0;k<=n;k++){const key=Math.floor(lerp(a[0],b[0],k/n)/40)*65536+Math.floor(lerp(a[1],b[1],k/n)/40);if(!done.has(key)){done.add(key);if(!this._grid.has(key))this._grid.set(key,[]);this._grid.get(key).push(s)}}}}
 /** add a circuit at runtime. def: {id,name,laps,width,length,pts:[[x,z]] evenly spaced ~3m closed loop, first point = start line, custom?} */
 addCircuit(def){const c=new Circuit(def,this);const i=this.circuits.findIndex(o=>o.id===def.id);if(i<0)this.circuits.push(c);else this.circuits[i]=c;return c}
 removeCircuit(id){this.circuits=this.circuits.filter(c=>c.id!==id)}
 /** terrain height in metres (bilinear, clamped at edges) */
 heightAt(x,z){const t=this.terrain,u=clamp((x-t.x0)/(t.x1-t.x0)*(t.nx-1),0,t.nx-1.001),v=clamp((z-t.z0)/(t.z1-t.z0)*(t.nz-1),0,t.nz-1.001),i=u|0,j=v|0,f=u-i,g=v-j,h=t.h,n=t.nx,k=j*n+i;return lerp(lerp(h[k],h[k+1],f),lerp(h[k+n],h[k+n+1],f),g)}
 /** tallest scanned vegetation within r metres (0 = open ground), or null without scan data */
 canopyAt(x,z,r=2){const c=this.canopy;if(!c?.v)return null;const o=this.bounds,q=c.cell;let m=0;for(let j=Math.max(0,Math.floor((z-r-o.z0)/q)),j1=Math.min(c.nz-1,Math.floor((z+r-o.z0)/q));j<=j1;j++)for(let i=Math.max(0,Math.floor((x-r-o.x0)/q)),i1=Math.min(c.nx-1,Math.floor((x+r-o.x0)/q));i<=i1;i++){const v=c.v[j*c.nx+i];if(v>m)m=v}return m*c.scale}
 toLatLng(x,z){return{lat:this.origin.lat-z/this.metersPerDeg.lat,lng:this.origin.lon+x/this.metersPerDeg.lon}}
 fromLatLng(lat,lng){return{x:(lng-this.origin.lon)*this.metersPerDeg.lon,z:-(lat-this.origin.lat)*this.metersPerDeg.lat}}
 /** nearest road within ~40m: {road,dist,x,z} or null. dist is to the centreline. */
 nearestRoad(x,z,filter){let best=null,bd=Infinity,bx=0,bz=0;const gx=Math.floor(x/40),gz=Math.floor(z/40);for(let i=-1;i<2;i++)for(let j=-1;j<2;j++)for(const s of this._grid.get((gx+i)*65536+gz+j)||[]){if(filter&&!filter(s.r))continue;const dx=s.b[0]-s.a[0],dz=s.b[1]-s.a[1],t=clamp(((x-s.a[0])*dx+(z-s.a[1])*dz)/(dx*dx+dz*dz||1),0,1),px=s.a[0]+dx*t,pz=s.a[1]+dz*t,d=(x-px)**2+(z-pz)**2;if(d<bd){bd=d;best=s;bx=px;bz=pz}}return best&&{road:best.r,dist:Math.sqrt(bd),x:bx,z:bz}}
}
export class Circuit{
 constructor(c,w){Object.assign(this,c);this.world=w;this.n=c.pts.length;let L=0;for(let i=0;i<this.n;i++){const a=c.pts[i],b=c.pts[(i+1)%this.n];L+=Math.hypot(b[0]-a[0],b[1]-a[1])}this.length=L;this.step=L/this.n}
 /** pose at distance s along the lap (wraps); lateral = metres to the RIGHT of travel */
 at(s,lateral=0){const n=this.n,u=((s/this.step)%n+n)%n,i=u|0,f=u-i,p=this.pts,a=p[i%n],b=p[(i+1)%n],c=p[(i+2)%n],o=p[(i+n-1)%n];const h0=headingOf(b[0]-o[0],b[1]-o[1]),h1=headingOf(c[0]-a[0],c[1]-a[1]),heading=h0+wrap(h1-h0)*f;const x=lerp(a[0],b[0],f)+Math.cos(heading)*lateral,z=lerp(a[1],b[1],f)+Math.sin(heading)*lateral;return{x,z,y:this.world.heightAt(x,z),heading}}
 /** signed curvature (rad/m, + = right-hand bend) at s */
 curvature(s,span=9){return wrap(this.at(s+span/2).heading-this.at(s-span/2).heading)/span}
 /** project a point: {s,lateral,dist}. Pass hintS (last s) to search only nearby - needed for lap tracking. */
 project(x,z,hintS=null){let best=1e18,bi=0,n=this.n;const test=i=>{const p=this.pts[i],d=(p[0]-x)**2+(p[1]-z)**2;if(d<best){best=d;bi=i}};if(hintS==null)for(let i=0;i<n;i++)test(i);else{const c=Math.round(hintS/this.step);for(let k=-25;k<=25;k++)test(((c+k)%n+n)%n)}
  let r=null;for(const i of[(bi+n-1)%n,bi]){const a=this.pts[i],b=this.pts[(i+1)%n],dx=b[0]-a[0],dz=b[1]-a[1],t=clamp(((x-a[0])*dx+(z-a[1])*dz)/(dx*dx+dz*dz),0,1),ex=x-a[0]-dx*t,ez=z-a[1]-dz*t,d=Math.hypot(ex,ez);if(!r||d<r.dist)r={s:(i+t)*this.step%this.length,dist:d,lateral:(dx*ez-dz*ex)>=0?d:-d}}return r}
}
