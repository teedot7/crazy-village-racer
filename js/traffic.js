// Ambient village traffic: kinematic vehicles on a graph of the real lanes, keeping LEFT.
// A vehicle sits on a centreline point of its path, offset left of its smoothed heading, so it stays on the road.
import * as THREE from 'three';
import {clamp,wrap,rng,headingOf} from './geo.js';
import {createCarState} from './physics.js';

const MAX=14,N=96,RIDE=0.09,PUBLIC=/^(primary|secondary|tertiary|unclassified|residential|living_street)(_link)?$/;
const DARK=0x15171a,GLASS=0x2b3f4c,WHITE=0xffffff;
// boxes [w,h,l,x,y,z,colour]; wheels [radius,width,x,z]; front faces -z
const car=(w,l)=>({len:l,wid:w});
const KINDS={
 car:{...car(1.7,4),cruise:12,tint:true,lamp:[.55,.68,-2,2],
  boxes:[[1.7,.55,4,0,.62,0,WHITE],[1.56,.52,2.1,0,1.15,.3,GLASS],[1.6,.09,1.7,0,1.45,.38,WHITE]],wheels:[[.33,.22,.8,-1.3],[.33,.22,.8,1.3]]},
 tractor:{...car(2,3.6),cruise:6.5,rear:5.4,lamp:[.4,1.25,-1.85,1.8],
  boxes:[[1,.7,2,0,1.1,-.8,0x3d7a2e],[1.6,.3,3,0,.75,0,0x2c3a26],[1.5,1.25,1.4,0,1.9,.7,GLASS],[1.65,.12,1.55,0,2.58,.7,0x3d7a2e],[.14,.9,.14,.38,1.9,-1,DARK]],wheels:[[.45,.3,.85,-1.2],[.85,.45,1,.8]]},
 post:{...car(1.95,4.8),cruise:11,lamp:[.65,.75,-2.4,2.4],
  boxes:[[1.95,1.6,3.4,0,1.25,.7,0xc4121c],[1.9,.75,1.4,0,.82,-1.7,0xc4121c],[1.8,.6,.7,0,1.48,-1.35,GLASS],[1.98,.16,1.2,0,1.25,.6,0xf2c230]],wheels:[[.36,.25,.9,-1.6],[.36,.25,.9,1.5]]},
 delivery:{...car(2,5.4),cruise:11.5,lamp:[.68,.75,-2.7,2.7],
  boxes:[[2,1.9,3.9,0,1.45,.75,0xe9e6dc],[1.95,.8,1.5,0,.85,-1.95,0xe9e6dc],[1.85,.7,.7,0,1.6,-1.55,GLASS],[2.03,.3,2.6,0,1.35,.8,0x2f6fb0]],wheels:[[.38,.26,.92,-1.85],[.38,.26,.92,1.7]]},
 horsebox:{...car(2.2,6),cruise:9,lamp:[.75,.8,-3,3],
  boxes:[[2.2,2.1,4,0,1.75,.95,0x2f5d50],[2.15,1.3,1.8,0,1.15,-2.05,0xd8c9a3],[2.05,.6,.1,0,1.45,-2.98,GLASS],[2.2,.7,1.4,0,2.45,-1.75,0x2f5d50],[2.23,.18,4,0,1.5,.95,0xd8c9a3]],wheels:[[.45,.3,1,-2],[.45,.3,1,1.9]]},
 trailer:{boxes:[[2,.25,3.2,0,.85,2.1,0x8a3b24],[.1,.6,3.2,.95,1.25,2.1,0x8a3b24],[.1,.6,3.2,-.95,1.25,2.1,0x8a3b24],[2,.6,.1,0,1.25,.55,0x8a3b24],[2,.6,.1,0,1.25,3.65,0x8a3b24],[1.75,.5,2.9,0,1.3,2.1,0xc9a44c],[.12,.12,1,0,.75,0,DARK]],wheels:[[.5,.3,1.05,2.5]]}
};
const MIX=['car','car','tractor','car','post','car','delivery','car','horsebox','car','car','car','car','car'];
const PAINT=[0xb8323a,0x2e5f9e,0xd9d9d4,0x3b3f45,0x2f7a5a,0xe0b23c,0x8c9aa6,0x6b2f4f,0x9fc3d8,0xf0efe8];

function mergeParts(def){
 const pos=[],nor=[],col=[],c=new THREE.Color();
 const add=(g,hex)=>{const n=g.index?g.toNonIndexed():g;c.set(hex);
  for(const v of n.attributes.position.array)pos.push(v);for(const v of n.attributes.normal.array)nor.push(v);
  for(let i=0;i<n.attributes.position.count;i++)col.push(c.r,c.g,c.b)};
 for(const [w,h,l,x,y,z,hex] of def.boxes)add(new THREE.BoxGeometry(w,h,l).translate(x,y,z),hex);
 for(const [r,w,x,z] of def.wheels)for(const s of[-1,1])add(new THREE.CylinderGeometry(r,r,w,10).rotateZ(Math.PI/2).translate(x*s,r,z),DARK);
 const g=new THREE.BufferGeometry();
 g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
 g.setAttribute('normal',new THREE.Float32BufferAttribute(nor,3));
 g.setAttribute('color',new THREE.Float32BufferAttribute(col,3));
 return g}

function buildGraph(world){
 const x=[],z=[],adj=[],ids=new Map(),edges=[];
 const node=p=>{const k=p[0]+','+p[1];let i=ids.get(k);if(i===undefined){i=x.length;ids.set(k,i);x.push(p[0]);z.push(p[1]);adj.push([])}return i};
 let roads=world.roads.filter(r=>PUBLIC.test(r.kind));
 if(!roads.length)roads=world.roads.filter(r=>r.width>=3);
 for(const r of roads)for(let i=1;i<r.pts.length;i++){
  const a=node(r.pts[i-1]),b=node(r.pts[i]);if(a===b||adj[a].some(e=>e.to===b))continue;
  const len=Math.hypot(x[b]-x[a],z[b]-z[a]);
  adj[a].push({to:b,w:r.width});adj[b].push({to:a,w:r.width});edges.push({a,b,w:r.width,len,mx:(x[a]+x[b])/2,mz:(z[a]+z[b])/2})}
 return{x,z,adj,edges}}

export function createTraffic(world){
 const R=rng(9173),G=buildGraph(world),group=new THREE.Group();group.name='traffic';group.visible=false;
 const mat=new THREE.MeshLambertMaterial({vertexColors:true});
 const meshes={};
 const inst=(geo,m,n)=>{const o=new THREE.InstancedMesh(geo,m,n);o.frustumCulled=false;o.instanceMatrix.setUsage(THREE.DynamicDrawUsage);group.add(o);return o};
 for(const k in KINDS){const n=k==='trailer'?MIX.filter(t=>t==='tractor').length:MIX.filter(t=>t===k).length;
  meshes[k]=inst(mergeParts(KINDS[k]),mat,n);meshes[k].castShadow=true}
 const lamps=inst(new THREE.BoxGeometry(.24,.16,.08),new THREE.MeshBasicMaterial({toneMapped:false}),MAX*4);
 lamps.visible=false;

 const colour=new THREE.Color(),used={};
 const cars=MIX.map((kind,i)=>{
  const K=KINDS[kind],slot=used[kind]=(used[kind]??-1)+1;
  if(K.tint)meshes[kind].setColorAt(slot,colour.set(PAINT[slot%PAINT.length]));
  for(let j=0;j<4;j++)lamps.setColorAt(i*4+j,colour.set(j<2?0xfff1c4:0xff2a20));
  const state=createCarState(0,0,0,{id:'traffic-'+kind,topSpeed:K.cruise,accel:2.5,grip:1,handling:1,length:K.len,width:K.wid});
  state.honk=false;
  return{kind,K,slot,state,placed:false,px:new Float64Array(N),pz:new Float64Array(N),pw:new Float64Array(N),d:new Float64Array(N),
   n:0,s:0,prev:0,node:0,v:0,h:0,off:1,x:0,z:0,ox:0,oz:0,oh:0,kvx:0,kvz:0,kyaw:0,knock:0,th:0,lx:0,lz:0,lh:0,lvx:0,lvz:0,lyaw:0,wait:0,ghost:0,held:0,
   pace:0.9+R()*0.2}});

 let count=MAX,active=false,night=false;
 const states=[];

 function push(c,node,w){const i=c.n++;c.px[i]=G.x[node];c.pz[i]=G.z[node];c.pw[i]=w;
  c.d[i]=i?c.d[i-1]+Math.hypot(c.px[i]-c.px[i-1],c.pz[i]-c.pz[i-1]):0}
 function extend(c){
  // drop points well behind, then add random exits until there is enough road ahead
  let drop=0;while(drop<c.n-2&&c.d[drop+1]<c.s-8)drop++;
  if(drop){c.px.copyWithin(0,drop,c.n);c.pz.copyWithin(0,drop,c.n);c.pw.copyWithin(0,drop,c.n);c.d.copyWithin(0,drop,c.n);c.n-=drop}
  while(c.n<N&&c.d[c.n-1]<c.s+45){
   const list=G.adj[c.node];let choices=0;for(const e of list)if(e.to!==c.prev)choices++;
   let pick=choices?Math.floor(R()*choices):0,next=list[0];
   for(const e of list){if(choices&&e.to===c.prev)continue;next=e;if(pick--<=0)break}
   c.prev=c.node;c.node=next.to;push(c,next.to,next.w)}}

 // sample the path at distance s into P
 const P={x:0,z:0,w:5};
 function sample(c,s){let i=1;while(i<c.n-1&&c.d[i]<s)i++;const L=c.d[i]-c.d[i-1]||1,t=clamp((s-c.d[i-1])/L,0,1);
  P.x=c.px[i-1]+(c.px[i]-c.px[i-1])*t;P.z=c.pz[i-1]+(c.pz[i]-c.pz[i-1])*t;P.w=c.pw[i];return P}
 function pathHeading(c,a,b,fallback){sample(c,a);const ax=P.x,az=P.z;sample(c,b);const dx=P.x-ax,dz=P.z-az;
  return dx*dx+dz*dz>0.3?headingOf(dx,dz):fallback}

 function spawn(c,player,min,max){
  const px=player?player.x:0,pz=player?player.z:0;let chosen=null,seen=0,far=null,fd=150;
  for(const e of G.edges){const d=Math.hypot(e.mx-px,e.mz-pz);if(d<155||e.len<1)continue;
   let clear=true;for(const o of cars)if(o!==c&&o.placed&&(o.x-e.mx)**2+(o.z-e.mz)**2<400){clear=false;break}
   if(!clear)continue;
   if(d>fd&&d<500){fd=d;far=e}
   if(d>=min&&d<=max&&R()*++seen<1)chosen=e}
  const e=chosen||far;if(!e){c.placed=false;return}
  const flip=R()<0.5,a=flip?e.b:e.a,b=flip?e.a:e.b;
  c.n=0;push(c,a,e.w);push(c,b,e.w);c.prev=a;c.node=b;c.s=e.len/2;extend(c);
  c.h=headingOf(G.x[b]-G.x[a],G.z[b]-G.z[a]);c.th=c.h;c.off=Math.min(e.w/4,1.6);
  c.v=c.K.cruise*0.7;c.ox=c.oz=c.oh=c.kvx=c.kvz=c.kyaw=c.knock=c.wait=c.ghost=c.held=0;c.placed=true;
  sample(c,c.s);c.x=P.x-Math.cos(c.h)*c.off;c.z=P.z-Math.sin(c.h)*c.off;
  const st=c.state;st.x=c.x;st.z=c.z;st.heading=c.h;st.vx=c.lvx=Math.sin(c.h)*c.v;st.vz=c.lvz=-Math.cos(c.h)*c.v;
  st.yawRate=c.lyaw=0;c.lx=c.x;c.lz=c.z;c.lh=c.h;st.honk=false}

 // anything the physics did to the state since we last wrote it becomes a knock
 function absorb(c){const s=c.state,dx=s.x-c.lx,dz=s.z-c.lz,dvx=s.vx-c.lvx,dvz=s.vz-c.lvz,dy=s.yawRate-c.lyaw,dh=wrap(s.heading-c.lh);
  if(Math.abs(dx)+Math.abs(dz)+Math.abs(dvx)+Math.abs(dvz)+Math.abs(dy)+Math.abs(dh)>1e-6&&Number.isFinite(dx+dz+dvx+dvz+dy+dh)){
   c.ox+=dx;c.oz+=dz;c.oh+=dh;c.kvx+=dvx*0.6;c.kvz+=dvz*0.6;c.kyaw+=dy;c.knock=1;c.v*=0.5}
  s.hit=0}

 let blockerIsPlayer=false;
 function gapAhead(c,i,player){
  const fx=Math.sin(c.h),fz=-Math.cos(c.h),half=c.K.len/2;let best=1e9;blockerIsPlayer=false;
  if(c.ghost<=0)for(let j=0;j<count;j++){const o=cars[j];if(j===i||!o.placed)continue;
   const dx=o.x-c.x,dz=o.z-c.z;if(dx*dx+dz*dz>900)continue;
   const f=dx*fx+dz*fz,l=Math.abs(dz*fx-dx*fz),dir=Math.cos(o.h-c.h);
   if(f<=0||l>2||dir<-0.4)continue;
   // crossing at a junction: if each sees the other, the lower index goes first
   if(dir<0.7&&i<j&&(-dx*Math.sin(o.h)+dz*Math.cos(o.h))>0)continue;
   const g=f-half-(o.K.rear||o.K.len/2);if(g<best)best=g}
  if(player){const dx=player.x-c.x,dz=player.z-c.z,f=dx*fx+dz*fz,l=Math.abs(dz*fx-dx*fz);
   if(f>0&&f<30&&l<c.K.wid/2+1){const g=f-half-2;if(g<best){best=g;blockerIsPlayer=true}}}
  return best}

 function drive(c,i,dt,player){
  if(c.ghost>0)c.state.hit=0;else absorb(c);
  if(player&&(c.x-player.x)**2+(c.z-player.z)**2>500*500){spawn(c,player,200,400);if(!c.placed)return}
  extend(c);
  // slow for bends and dead ends
  const here=pathHeading(c,c.s,c.s+3,c.h);let bend=0;
  for(let a=4;a<=20;a+=4){const k=Math.abs(wrap(pathHeading(c,c.s+a,c.s+a+3,here)-here));if(k>bend)bend=k}
  let target=Math.max(2.5,c.K.cruise*c.pace/(1+bend*1.4));
  const gap=gapAhead(c,i,player);
  if(gap<28)target=Math.min(target,Math.max(0,(gap-2.5)*0.7));
  const stopped=c.v<0.4&&gap<5;
  c.held=stopped&&blockerIsPlayer?c.held+dt:0;c.state.honk=c.held>1.5;
  // gridlock breaker: held up by other traffic (not the player) for too long
  const near2=player?(c.x-player.x)**2+(c.z-player.z)**2:1e12;
  if(c.v<1&&!blockerIsPlayer)c.wait+=dt;else c.wait=Math.max(0,c.wait-dt*0.5);
  if(c.wait>7&&near2>15*15){c.wait=0;if(near2>160*160){spawn(c,player,200,400);return}c.ghost=5;c.knock=0}
  c.ghost-=dt;
  if(c.knock>0){c.knock-=dt;target=0}
  c.v+=clamp(target-c.v,-7*dt,2.2*dt);if(c.v<0)c.v=0;
  c.s+=c.v*dt;
  // smoothed heading; near-reversals always swing clockwise (a right-hand U-turn from the left lane)
  let dh=wrap(pathHeading(c,c.s-1.2,c.s+2.2,pathHeading(c,c.s,c.s+3,c.h))-c.h);
  if(dh<-2.6)dh+=Math.PI*2;
  const turn=clamp(dh*6,-2.6,2.6)*Math.min(1,c.v/2.5)*dt;
  const yaw=Math.abs(turn)>Math.abs(dh)?dh:turn;c.h=wrap(c.h+yaw);
  sample(c,c.s);c.off+=(Math.min(P.w/4,1.6)-c.off)*Math.min(1,dt*2);
  c.x=P.x-Math.cos(c.h)*c.off;c.z=P.z-Math.sin(c.h)*c.off;
  // knock offset: coasts, then eases back after a second
  const decay=Math.exp(-4*dt);
  c.ox+=c.kvx*dt;c.oz+=c.kvz*dt;c.oh+=c.kyaw*dt;c.kvx*=decay;c.kvz*=decay;c.kyaw*=decay;
  if(c.knock<=0){const e=Math.exp(-1.8*dt);c.ox*=e;c.oz*=e;c.oh=wrap(c.oh)*e}
  const m=Math.hypot(c.ox,c.oz);if(m>8){c.ox*=8/m;c.oz*=8/m}
  const s=c.state,h=wrap(c.h+c.oh),nx=c.x+c.ox,nz=c.z+c.oz;
  c.x=nx;c.z=nz;
  s.x=c.lx=nx;s.z=c.lz=nz;s.heading=c.lh=h;
  s.vx=c.lvx=Math.sin(h)*c.v+c.kvx;s.vz=c.lvz=-Math.cos(h)*c.v+c.kvz;
  s.speed=c.v;s.yawRate=c.lyaw=(dt>0?yaw/dt:0)+c.kyaw;s.steer=clamp(dh*2,-1,1);
  s.wheelSpin=c.v/0.34;s.rpm=0.15+0.5*c.v/c.K.cruise;
  const sx=Math.sin(h),cz=Math.cos(h);
  s.y=world.heightAt(nx,nz)+RIDE;
  s.pitch=Math.atan((world.heightAt(nx+sx*1.3,nz-cz*1.3)-world.heightAt(nx-sx*1.3,nz+cz*1.3))/2.6);
  if(c.kind==='tractor')c.th=wrap(c.th+Math.sin(h-c.th)*c.v/2.5*dt)}

 const M=new THREE.Matrix4(),L=new THREE.Matrix4(),E=new THREE.Euler(0,0,0,'YXZ'),Q=new THREE.Quaternion(),V=new THREE.Vector3(),ONE=new THREE.Vector3(1,1,1),ZERO=new THREE.Matrix4().makeScale(0,0,0);
 function draw(){
  for(let i=0;i<MAX;i++){const c=cars[i],s=c.state,on=i<count&&c.placed,mesh=meshes[c.kind];
   if(on){E.set(s.pitch,-s.heading,0);M.compose(V.set(s.x,s.y-RIDE+0.05,s.z),Q.setFromEuler(E),ONE)}
   mesh.setMatrixAt(c.slot,on?M:ZERO);
   const [lx,ly,front,back]=c.K.lamp;
   for(let j=0;j<4;j++){if(on){L.makeTranslation(j&1?lx:-lx,ly,j<2?front-.03:back+.03);L.premultiply(M)}lamps.setMatrixAt(i*4+j,on?L:ZERO)}
   if(c.kind==='tractor'){
    if(on){const hx=s.x-Math.sin(s.heading)*2.1,hz=s.z+Math.cos(s.heading)*2.1;E.set(s.pitch,-c.th,0);M.compose(V.set(hx,s.y-RIDE+0.05,hz),Q.setFromEuler(E),ONE)}
    meshes.trailer.setMatrixAt(c.slot,on?M:ZERO)}}
  for(const k in meshes)meshes[k].instanceMatrix.needsUpdate=true;
  lamps.instanceMatrix.needsUpdate=true}

 function hide(){active=false;group.visible=false;states.length=0}
 function reset(){for(const c of cars){c.placed=false;c.state.honk=false}states.length=0}

 function update(dt,{player=null,active:on=true}={}){
  if(!on){if(active)hide();return}
  active=true;group.visible=true;
  dt=Number.isFinite(dt)?clamp(dt,0,0.1):0;
  let n=0;
  for(let i=0;i<count;i++){const c=cars[i];
   if(!c.placed)spawn(c,player,170,420);
   else if(dt>0)drive(c,i,dt,player);
   // a ghosting vehicle drops out of collisions until it has cleared the jam
   if(c.placed&&c.ghost<=0)states[n++]=c.state}
  states.length=n;
  draw()}

 return{group,states,update,reset,
  setCount(n){count=clamp(Math.round(n)||0,0,MAX);for(let i=count;i<MAX;i++)cars[i].placed=false;if(states.length>count)states.length=count;if(active)draw()},
  setNight(b){night=!!b;lamps.visible=night}};
}
