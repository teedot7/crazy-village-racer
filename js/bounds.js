// Keeps cars on the road network: a soft wall just past the verge of the circuit and every road.
// Turning onto any other lane, track or drive is allowed; so are garage and fuel bays (`bays`: [{x,z,r}]).
import {clamp,wrap} from './geo.js';
const CELL=40,AXLE=1.1,SOFT=new Set(['footway','path','steps','cycleway']);
const VERGE=.45,NARROW=1.7; // centre-line limits: half the width plus VERGE, never tighter than NARROW

export function createBounds(world,bays=[]){
 const base=new Map();
 const put=(grid,ax,az,bx,bz,lim)=>{const s={ax,az,h:Math.atan2(bx-ax,-(bz-az)),dx:bx-ax,dz:bz-az,l2:(bx-ax)**2+(bz-az)**2||1e-9,lim};
  const i1=Math.floor((Math.max(ax,bx)+lim+4)/CELL),j1=Math.floor((Math.max(az,bz)+lim+4)/CELL),j0=Math.floor((Math.min(az,bz)-lim-4)/CELL);
  for(let i=Math.floor((Math.min(ax,bx)-lim-4)/CELL);i<=i1;i++)for(let j=j0;j<=j1;j++){const k=i*100003+j;let a=grid.get(k);if(!a)grid.set(k,a=[]);a.push(s)}};
 for(const r of world.roads){if(SOFT.has(r.kind))continue;const lim=Math.max(NARROW,r.width/2+VERGE);for(let i=1;i<r.pts.length;i++)put(base,...r.pts[i-1],...r.pts[i],lim)}
 for(const b of bays){const n=world.nearestRoad(b.x,b.z,r=>!SOFT.has(r.kind));put(base,b.x,b.z,b.x,b.z,b.r+2);if(n)put(base,b.x,b.z,n.x,n.z,3.2)}
 let track=new Map();
 const hit={h:0,slack:0,x:0,z:0,lim:0,d:0};
 function scan(list,x,z){if(!list)return;for(let i=0;i<list.length;i++){const s=list[i],t=clamp(((x-s.ax)*s.dx+(z-s.az)*s.dz)/s.l2,0,1),px=s.ax+s.dx*t,pz=s.az+s.dz*t,d=Math.hypot(x-px,z-pz);
  if(d-s.lim<hit.slack){hit.slack=d-s.lim;hit.x=px;hit.z=pz;hit.h=s.h;hit.lim=s.lim;hit.d=d}}}
 /** metres beyond the nearest allowed edge (negative = inside) */
 function slack(x,z){hit.slack=Infinity;const k=Math.floor(x/CELL)*100003+Math.floor(z/CELL);scan(track.get(k),x,z);scan(base.get(k),x,z);return hit.slack}
 return{slack,
  setCircuit(c){track=new Map();for(let i=0;i<c.n;i++)put(track,...c.pts[i],...c.pts[(i+1)%c.n],c.width/2+VERGE)},
  /** Nose in the hedge at low speed with the throttle down: ease the car round to follow the road. */
  unwedge(s,throttle,steer,dt){if(throttle<.3||Math.abs(s.speed)>4.5)return;
   const nx=s.x+Math.sin(s.heading)*AXLE*1.3,nz=s.z-Math.cos(s.heading)*AXLE*1.3;if(!(slack(nx,nz)>-.95)||hit.slack===Infinity)return;
   let a=wrap(hit.h-s.heading);if(Math.abs(a)>Math.PI/2)a=wrap(a+Math.PI);if(Math.abs(a)<.06)return;
   if(Math.abs(steer)>.3)a=Math.sign(steer)*Math.PI; // the driver's own choice of way out wins
   s.heading=wrap(s.heading+clamp(a,-1.4*dt,1.4*dt));if(s.yawRate*a<0)s.yawRate=0},
  /** call after stepCar; returns true if the car was held back */
  keep(s){let held=false;const lift=s.y-world.heightAt(s.x,s.z);
   for(let pass=0;pass<2;pass++)for(let e=1;e>=-1;e-=2){
    const ox=Math.sin(s.heading)*AXLE*e,oz=-Math.cos(s.heading)*AXLE*e,over=slack(s.x+ox,s.z+oz);
    if(!(over>0)||over===Infinity||hit.d<1e-6)continue;held=true;
    const nx=(hit.x-s.x-ox)/hit.d,nz=(hit.z-s.z-oz)/hit.d; // points back to the road
    s.x+=nx*over;s.z+=nz*over;
    const vn=s.vx*nx+s.vz*nz;if(vn>=0)continue;
    s.vx-=nx*vn;s.vz-=nz*vn;s.hit=Math.max(s.hit,clamp(-vn/20,0,1));
    s.yawRate=clamp(s.yawRate+(ox*nz-oz*nx)*-vn*.12,-3,3)}
   if(held){s.speed=s.vx*Math.sin(s.heading)-s.vz*Math.cos(s.heading);s.y=world.heightAt(s.x,s.z)+lift}
   return held}};
}
