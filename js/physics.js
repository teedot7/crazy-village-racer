// Arcade rally physics. Conventions:
//  steer -1..1 (right +) · yawRate rad/s (clockwise +) · wheelSpin rad/s (signed) · gear 1..5, -1 = reverse
//  pitch + = nose up, roll + = right side up. They map straight to group.rotation.x / .z with rotation.order = 'YXZ'.
//  hit is reset by stepCar, then raised by collisions there and in resolveCarPairs (call that after stepping every car).
import {clamp,wrap} from './geo.js';

const SUB=1/120,CAR_R=0.9,AXLE=1.1,REACH=AXLE+CAR_R,RIDE=0.09,CELL=8;
const GEARS=[0,0.17,0.35,0.56,0.79,1.02];
const NOT_ROAD=new Set(['footway','path','steps','cycleway','bridleway']);
const drivable=r=>!NOT_ROAD.has(r.kind),wideRoad=r=>r.width>=5&&!NOT_ROAD.has(r.kind);
const damp=(rate,dt)=>1-Math.exp(-rate*dt);
const num=(v,d)=>Number.isFinite(v)?v:d;
const DEFAULT_SPEC={id:'hatch',topSpeed:42,accel:9,grip:1,handling:1};

/** Static circle colliders {x,z,r}, hashed by centre. */
export class ColliderGrid{
 constructor(list=[]){this.cells=new Map();this.maxR=0;this.size=0;
  for(const c of list||[]){if(!c||!(c.r>0)||!Number.isFinite(c.x+c.z))continue;this.maxR=Math.max(this.maxR,c.r);this.size++;
   const k=ColliderGrid.key(Math.floor(c.x/CELL),Math.floor(c.z/CELL)),a=this.cells.get(k);if(a)a.push(c);else this.cells.set(k,[c])}}
 static key(i,j){return(i+32768)*65536+(j+32768)}
 /** Colliders whose edge is within r of the point. Pass `out` to reuse an array. */
 near(x,z,r=0,out=[]){out.length=0;if(!this.size)return out;const R=r+this.maxR,i1=Math.floor((x+R)/CELL),j1=Math.floor((z+R)/CELL),j0=Math.floor((z-R)/CELL);
  for(let i=Math.floor((x-R)/CELL);i<=i1;i++)for(let j=j0;j<=j1;j++){const a=this.cells.get(ColliderGrid.key(i,j));if(!a)continue;
   for(const c of a){const dx=c.x-x,dz=c.z-z,q=r+c.r;if(dx*dx+dz*dz<=q*q)out.push(c)}}
  return out}
}

export function createCarState(x,z,heading=0,spec=DEFAULT_SPEC){
 return{x,y:0,z,heading:wrap(heading),vx:0,vz:0,speed:0,steer:0,yawRate:0,pitch:0,roll:0,slip:0,onRoad:true,surface:'road',wheelSpin:0,rpm:0.15,gear:1,boost:0.35,boosting:false,hit:0,spec:spec||DEFAULT_SPEC,
  _s:null,_circuit:null,_far:0,_rev:0,_drift:0,_ay:0,_ax:0}}

function updateSurface(s,env,dt){
 const c=env.circuit;let on=false;
 if(c){
  if(s._circuit!==c){s._circuit=c;s._s=null;s.speedar=0}
  s.speedar-=dt;
  // Far from the circuit the global search is limited to 4 Hz; roads decide the surface meanwhile.
  if(s._s!=null||s.speedar<=0){
   let p=c.project(s.x,s.z,s._s);
   if(p.dist>40&&s._s!=null&&s.speedar<=0)p=c.project(s.x,s.z);
   if(p.dist>40){s._s=null;s.speedar=0.25}else s._s=p.s;
   on=Math.abs(p.lateral)<=c.width/2+0.5;
  }
 }
 if(!on&&env.world){
  let r=env.world.nearestRoad(s.x,s.z,drivable);on=!!r&&r.dist<=r.road.width/2+0.7;
  // A narrow drive joining a lane can be the nearest centreline while the car is still on the lane.
  if(!on&&r&&r.road.width<5){r=env.world.nearestRoad(s.x,s.z,wideRoad);on=!!r&&r.dist<=r.road.width/2+0.7}
 }
 s.onRoad=on;s.surface=on?'road':'grass'}

const found=[];
function collide(s,list){
 for(let pass=0;pass<2;pass++){let touched=false;
  for(let e=1;e>=-1;e-=2)for(let i=0;i<list.length;i++){const c=list[i],ox=Math.sin(s.heading)*AXLE*e,oz=-Math.cos(s.heading)*AXLE*e;
   let nx=s.x+ox-c.x,nz=s.z+oz-c.z,d=Math.hypot(nx,nz);const pen=CAR_R+c.r-d;if(pen<=0)continue;touched=true;
   if(d>1e-4){nx/=d;nz/=d}else{const v=Math.hypot(s.vx,s.vz);nx=v>0.01?-s.vx/v:Math.cos(s.heading);nz=v>0.01?-s.vz/v:Math.sin(s.heading)}
   s.x+=nx*pen;s.z+=nz*pen;
   const vn=s.vx*nx+s.vz*nz;if(vn>=0)continue;
   s.vx-=nx*vn;s.vz-=nz*vn;s.hit=Math.max(s.hit,clamp(-vn/15,0,1));
   // Swing the touched end away from the obstacle so a scrape lines the car up with the hedge.
   s.yawRate=clamp(s.yawRate+(ox*nz-oz*nx)*-vn*0.12,-3,3);
  }
  if(!touched)break}}

export function stepCar(s,input,dt,env){
 dt=clamp(num(dt,0),0,0.1);s.hit=0;if(dt===0)return s;
 input=input||{};env=env||{};
 const sp=s.spec||DEFAULT_SPEC,world=env.world,wet=clamp(num(env.wet,0),0,1),tractor=sp.id==='tractor';
 const inThr=clamp(num(input.throttle,0),0,1),brake=clamp(num(input.brake,0),0,1),inSteer=clamp(num(input.steer,0),-1,1),hb=!!input.handbrake;
 updateSurface(s,env,dt);
 const grass=!s.onRoad,handling=clamp(num(sp.handling,1),0.5,1.5);
 const grip=(0.3+0.7*clamp(num(sp.grip,1),0.5,1.5))*(1-0.28*wet)*(grass?(tractor?0.95:0.68):1);
 const accel=sp.accel>2.5?sp.accel:num(sp.accel,1)*9; // m/s² or a multiplier
 const baseTop=num(sp.topSpeed,42);
 s.boosting=!!input.boost&&s.boost>(s.boosting?0:0.06)&&s.speed>-1;
 const top=baseTop*(grass?(tractor?0.95:0.55):1)*(s.boosting?1.25:1);
 const thr=s.boosting?Math.max(inThr,brake>0?0:1):inThr;
 const n=Math.max(1,Math.ceil(dt/SUB-1e-6)),h=dt/n;
 // Height gradient across the car (the terrain is smooth, so once per frame is enough).
 let gF=0,gR=0;
 if(world){const sx=Math.sin(s.heading),cz=Math.cos(s.heading);
  gF=(world.heightAt(s.x+sx*1.3,s.z-cz*1.3)-world.heightAt(s.x-sx*1.3,s.z+cz*1.3))/2.6;
  gR=(world.heightAt(s.x+cz*0.8,s.z+sx*0.8)-world.heightAt(s.x-cz*0.8,s.z-sx*0.8))/1.6}
 const cols=env.colliders&&env.colliders.near?env.colliders.near(s.x,s.z,REACH+Math.hypot(s.vx,s.vz)*dt+1,found):null;
 const f0=s.speed;
 for(let k=0;k<n;k++){
  let sx=Math.sin(s.heading),cz=Math.cos(s.heading);
  let f=s.vx*sx-s.vz*cz,l=s.vx*cz+s.vz*sx; // forward, lateral (right +)
  const v=Math.abs(f);
  // --- longitudinal
  let braking=0,a=0;
  if(brake>0.02){
   if(f>0.3){braking=brake;s._rev=0}
   else{s._rev+=h;if(s._rev>0.12)a-=6*brake*clamp(1+f/9,0,1)}
  }else{s._rev=0;
   if(f<-0.3&&thr>0.02)braking=thr;
   else if(thr>0){const t=v/top;a+=accel*thr*(s.boosting?1.6:1)*Math.max(0,1-t*t*(0.55+0.45*t))}
  }
  if(hb)a*=0.45;
  a-=9.81*0.35*gF;
  f+=a*h;
  let res=(1-thr)*(1+0.03*v)+(hb?5.5:0)+braking*21*(0.45+0.55*grip)+(grass&&!tractor?1.2+0.03*v:0);
  if(v>top)res+=(v-top)*(grass?1.5:0.9)+0.5;
  if(brake>0.02&&f<=0.3)res=0;
  f=f>0?Math.max(0,f-res*h):Math.min(0,f+res*h);
  // --- steering: turning circle opens with v², limited by available grip
  s.steer+=(inSteer-s.steer)*damp(12,h);
  const latA=(14.5+0.2*v)*grip,R=Math.hypot(4.2/handling,v*v/(latA*(0.85+0.15*handling)));
  const beta=v>2?Math.atan2(l,v):0,ab=Math.abs(beta); // + = sliding right
  const want=hb&&v>5?1:clamp((ab-0.16)/0.2,0,1)*(inThr>0.2||hb?0.75:0.2);
  s._drift+=(want-s._drift)*damp(want>s._drift?14:4,h);
  const dr=s._drift;
  let yaw=s.steer*f/R*(1+0.75*dr);
  if(dr>0.05&&f>3){
   // Countersteer assistance: past a comfortable angle the nose is led back toward the direction of travel.
   yaw+=Math.sign(beta)*Math.max(0,ab-0.42)*6*dr;
   if(!hb&&s.steer*beta>=0)yaw+=beta*1.6*dr;
  }
  s.yawRate+=(yaw-s.yawRate)*damp(dr>0.3?7:11,h);
  // --- lateral grip
  const l0=l,rate=(10-7.2*dr)*(0.4+0.6*grip),maxA=latA*1.3*(1-0.5*dr);
  l-=Math.sign(l)*Math.min(Math.abs(l)*damp(rate,h),maxA*h);
  // Tyres turn most of the lost sideways speed back into forward speed, so corners and drifts flow.
  if(v>1)f=Math.sign(f||1)*Math.sqrt(f*f+(0.9-0.35*dr)*Math.max(0,l0*l0-l*l));
  const scrub=(1.6*Math.abs(s.steer)*Math.min(1,v/12))*h;f=f>0?Math.max(0,f-scrub):Math.min(0,f+scrub);
  // Park properly on slopes.
  if(v<0.4&&thr<0.02&&brake<0.02){f=0;l*=0.8}
  s.vx=f*sx+l*cz;s.vz=-f*cz+l*sx;
  s.heading+=s.yawRate*h;s.x+=s.vx*h;s.z+=s.vz*h;
  if(cols&&cols.length)collide(s,cols);
  if(world&&world.bounds){const b=world.bounds,m=REACH;
   if(s.x<b.x0+m){s.x=b.x0+m;if(s.vx<0)s.vx=0}else if(s.x>b.x1-m){s.x=b.x1-m;if(s.vx>0)s.vx=0}
   if(s.z<b.z0+m){s.z=b.z0+m;if(s.vz<0)s.vz=0}else if(s.z>b.z1-m){s.z=b.z1-m;if(s.vz>0)s.vz=0}}
  // --- slip and boost
  const al=Math.abs(l),slip=clamp((al-1.8)/6,0,1);s.slip+=(slip-s.slip)*damp(18,h);
  if(s.boosting){s.boost=Math.max(0,s.boost-h*0.4)}
  else if(s.slip>0.12&&v>7&&dr>0.2)s.boost=Math.min(1,s.boost+h*(0.12+0.3*s.slip));
 }
 if(s.boost<=0)s.boosting=false;
 s.heading=wrap(s.heading);
 const sx=Math.sin(s.heading),cz=Math.cos(s.heading),f=s.vx*sx-s.vz*cz;
 s.speed=f;
 // --- body attitude
 s._ax+=(clamp((f-f0)/dt,-25,15)-s._ax)*damp(9,dt);
 s._ay+=(clamp(f*s.yawRate,-22,22)-s._ay)*damp(9,dt);
 const e=damp(12,dt);
 s.pitch+=(Math.atan(gF)+s._ax*0.0045-s.pitch)*e;
 s.roll+=(Math.atan(gR)+s._ay*0.0045-s.roll)*e;
 s.y=(world?world.heightAt(s.x,s.z):0)+RIDE;
 // --- drivetrain show
 const locked=hb&&Math.abs(f)>1;s.wheelSpin=locked?0:f/0.32;
 const q=Math.abs(f)/baseTop;
 if(f<-0.5)s.gear=-1;else{if(s.gear<1)s.gear=1;while(s.gear<5&&q>GEARS[s.gear])s.gear++;while(s.gear>1&&q<GEARS[s.gear-1]*0.88)s.gear--}
 const g=Math.max(1,s.gear),within=f<-0.5?-f/9:q/GEARS[g];
 const rpm=clamp(0.14+0.78*within+0.12*s.slip*thr+(Math.abs(f)<2?0.25*inThr:0),0.1,1);
 s.rpm+=(rpm-s.rpm)*damp(14,dt);
 return s}

/** Equal-mass car-to-car contacts. Call once per frame after stepping every car. */
export function resolveCarPairs(states){
 for(let i=0;i<states.length;i++)for(let j=i+1;j<states.length;j++){const a=states[i],b=states[j];
  if((a.x-b.x)**2+(a.z-b.z)**2>4*REACH*REACH)continue;
  let pen=0,nx=0,nz=0,ea=0,eb=0;
  for(let p=1;p>=-1;p-=2)for(let q=1;q>=-1;q-=2){
   const dx=b.x+Math.sin(b.heading)*AXLE*q-a.x-Math.sin(a.heading)*AXLE*p,dz=b.z-Math.cos(b.heading)*AXLE*q-a.z+Math.cos(a.heading)*AXLE*p,d=Math.hypot(dx,dz),o=2*CAR_R-d;
   if(o>pen){pen=o;ea=p;eb=q;if(d>1e-4){nx=dx/d;nz=dz/d}else{nx=Math.cos(a.heading);nz=Math.sin(a.heading)}}}
  if(pen<=0)continue;
  a.x-=nx*pen/2;a.z-=nz*pen/2;b.x+=nx*pen/2;b.z+=nz*pen/2;
  const vn=(b.vx-a.vx)*nx+(b.vz-a.vz)*nz;if(vn>=0)continue;
  const J=-vn*(1+0.25)/2;
  a.vx-=nx*J;a.vz-=nz*J;b.vx+=nx*J;b.vz+=nz*J;
  a.yawRate=clamp(a.yawRate-ea*(Math.sin(a.heading)*nz+Math.cos(a.heading)*nx)*J*0.12,-3,3);
  b.yawRate=clamp(b.yawRate+eb*(Math.sin(b.heading)*nz+Math.cos(b.heading)*nx)*J*0.12,-3,3);
  const hit=clamp(-vn/15,0,1);a.hit=Math.max(a.hit,hit);b.hit=Math.max(b.hit,hit)}}
