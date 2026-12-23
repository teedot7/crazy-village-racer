// Vehicle dynamics: 7-DOF body (plan motion, heave, pitch, roll) on four sprung wheels with combined-slip tyres.
// Drop-in for physics.js: same exports, same state fields and sign conventions, plus
//  wheels [fl,fr,rl,rr] {load N, slipRatio, slipAngle rad, compression m from static (+ = squashed), spin rad/s, surface 'tarmac'|'gravel'|'grass'},
//  engineRpm, gLat (+ = cornering right), gLong (+ = accelerating).
// The terrain is a coarse bilinear grid, so its creases would launch cars like ramps: heave, pitch and roll are solved relative
// to the local ground plane and only CREASE of each change in the plane's motion reaches the springs.
// Body axes: f forward, l right, yaw clockwise +. spec.topSpeed / spec.accel only scale a car away from its table entry.
import {clamp,wrap} from './geo.js';
import {ColliderGrid,resolveCarPairs} from './physics.js';
export {ColliderGrid,resolveCarPairs};

const H=1/240,G=9.81,RHO2=0.6125,CAR_R=0.9,AXLE=1.1,REACH=AXLE+CAR_R,RIDE=0.09;
const V0=3;                      // m/s floor in the slip denominators: tyres become viscous dampers near standstill
const CREASE=.22;
const TARMAC=0,GRAVEL=1,GRASS=2,NAMES=['tarmac','gravel','grass'];
// per surface: magic formula C and B (peak at normalised slip 1), peak-slip stretch, rolling resistance, bump amplitude (m)
const mf=c=>({c,b:Math.tan(Math.PI/(2*c))});
const MF=[mf(1.42),mf(1.22),mf(1.22)],STRETCH=[1,1.9,2.1],ROLLING=[0.013,0.028,0.075],BUMP=[0,0.005,0.01];
const damp=(rate,dt)=>1-Math.exp(-rate*dt),num=(v,d)=>Number.isFinite(v)?v:d;

// ---------- car data ----------
// top/acc: menu values these figures belong to. wf front weight share, cg height, tr track, r tyre radius, lock rad.
// T Nm @nT rpm, P kW @nP rpm, red line, n gears, v1/vN m/s at the red line in first/top. fd front drive share, lsd 0..1 lock.
// cda/cla drag and downforce area, af front share of downforce. mu tarmac grip; grip [gravel, grass], wet, kp/ap peak slip ratio/angle.
// hz ride frequency, arb [front,rear] anti-roll bar vs spring. tc/abs peak-slip multiples the aids allow, esc 0..1 stability aid.
const CARS={
 hatch:    {top:44,acc:12, m:1150,L:2.5 ,wf:.61,cg:.5 ,tr:1.5 ,r:.31,lock:.62, T:290,nT:2600,P:165,nP:6000,red:6800,n:6,v1:15,vN:72, fd:1  ,lsd:.3, cda:.68,cla:.05,af:.4 ,mu:1.02,grip:[.62,.5],wet:.76,kp:.11,ap:.14, hz:1.7,arb:[.3,.9],tc:1.3,abs:1.2,esc:.6},
 rally:    {top:47,acc:14, m:1250,L:2.52,wf:.55,cg:.48,tr:1.52,r:.32,lock:.62, T:440,nT:3500,P:220,nP:5800,red:7000,n:6,v1:16,vN:64, fd:.45,lsd:.5, cda:.74,cla:.25,af:.4 ,mu:1.06,grip:[.8,.62],wet:.84,kp:.12,ap:.15, hz:1.9,arb:[.5,.7],tc:2,abs:1.3,esc:.4},
 classic:  {top:50,acc:11, m:920 ,L:2.3 ,wf:.52,cg:.46,tr:1.27,r:.31,lock:.6 , T:150,nT:3800,P:85 ,nP:5800,red:6400,n:4,v1:15,vN:57, fd:0  ,lsd:.1, cda:.76,cla:-.05,af:.5,mu:.84,grip:[.62,.52],wet:.74,kp:.14,ap:.18, hz:1.5,arb:[.7,.1],tc:2.4,abs:1.5,esc:.35},
 tractor:  {top:26,acc:9 , m:3000,L:2.1 ,wf:.42,cg:.72,tr:1.5 ,r:.55,lock:.75, T:420,nT:1500,P:75 ,nP:2200,red:2500,n:6,v1:4 ,vN:18, fd:.3 ,lsd:.8, cda:2.2,cla:0,af:.5   ,mu:.72,grip:[.95,.95],wet:.9 ,kp:.15,ap:.2 , hz:2.2,arb:[.2,.2],tc:2,abs:1.3,esc:.6},
 van:      {top:38,acc:9.5,m:2100,L:3.0 ,wf:.55,cg:.72,tr:1.7 ,r:.34,lock:.64, T:340,nT:1800,P:110,nP:3800,red:4500,n:6,v1:11,vN:50, fd:1  ,lsd:0 , cda:1.3,cla:0,af:.5   ,mu:.85,grip:[.62,.5],wet:.74,kp:.12,ap:.15, hz:1.6,arb:[.4,.8],tc:1.3,abs:1.2,esc:.8},
 f1:       {top:70,acc:20, m:800 ,L:3.5 ,wf:.45,cg:.28,tr:1.6 ,r:.36,lock:.66, T:720,nT:9000,P:735,nP:11200,red:12500,n:8,v1:30,vN:97,fd:0 ,lsd:.6, cda:1.25,cla:4.4,af:.44,mu:1.85,grip:[.32,.17],wet:.55,kp:.09,ap:.1, hz:4.4,arb:[.6,.3],tc:1.15,abs:1.1,esc:.8,Ie:.03,ks:.05,soft:.24},
 wrc:      {top:50,acc:17, m:1200,L:2.55,wf:.53,cg:.42,tr:1.62,r:.33,lock:.64, T:450,nT:4000,P:285,nP:6500,red:7800,n:6,v1:19,vN:59, fd:.48,lsd:.7, cda:.9 ,cla:.9,af:.42 ,mu:1.2 ,grip:[.84,.66],wet:.86,kp:.12,ap:.15, hz:2.1,arb:[.45,.6],tc:2,abs:1.3,esc:.4},
 groupb:   {top:51,acc:16, m:1090,L:2.4 ,wf:.54,cg:.45,tr:1.5 ,r:.32,lock:.62, T:490,nT:5000,P:345,nP:7200,red:8200,n:5,v1:19,vN:62, fd:.4 ,lsd:.6, cda:.95,cla:.5,af:.35 ,mu:1.1,grip:[.84,.64],wet:.8 ,kp:.13,ap:.17, hz:1.9,arb:[.6,.4],tc:2.8,abs:1.5,esc:.2},
 gt:       {top:60,acc:15, m:1400,L:2.65,wf:.42,cg:.42,tr:1.66,r:.34,lock:.6 , T:600,nT:5000,P:440,nP:8000,red:8800,n:7,v1:22,vN:94, fd:0  ,lsd:.5, cda:.74,cla:.7,af:.42 ,mu:1.2 ,grip:[.52,.34],wet:.7 ,kp:.1 ,ap:.12, hz:2.2,arb:[.7,.3],tc:1.3,abs:1.15,esc:.7},
 muscle:   {top:54,acc:14, m:1700,L:2.75,wf:.54,cg:.52,tr:1.58,r:.34,lock:.6 , T:570,nT:3800,P:335,nP:6200,red:6800,n:6,v1:20,vN:78, fd:0  ,lsd:.5, cda:.82,cla:0,af:.5   ,mu:.94,grip:[.6,.5],wet:.7 ,kp:.13,ap:.16, hz:1.5,arb:[.7,.1],tc:1.9,abs:1.4,esc:.22},
 buggy:    {top:42,acc:13, m:700 ,L:2.2 ,wf:.4 ,cg:.48,tr:1.55,r:.34,lock:.66, T:160,nT:4500,P:92 ,nP:7000,red:7800,n:5,v1:14,vN:46, fd:0  ,lsd:.6, cda:.95,cla:0,af:.5   ,mu:.88,grip:[.92,.82],wet:.88,kp:.15,ap:.19, hz:1.5,arb:[.5,0],tc:2.4,abs:1.5,esc:.35},
 kart:     {top:30,acc:11, m:180 ,L:1.05,wf:.43,cg:.24,tr:1.1 ,r:.14,lock:.42, T:23 ,nT:9500,P:26 ,nP:11500,red:13000,n:6,v1:15,vN:37,fd:0 ,lsd:1 , cda:.5 ,cla:0,af:.5   ,mu:1.42,grip:[.5,.3],wet:.6 ,kp:.1 ,ap:.12, hz:4.5,arb:[0,0],tc:1.6,abs:1.3,esc:.4,Ie:.002},
 milkfloat:{top:14,acc:4 , m:1800,L:2.3 ,wf:.5 ,cg:.6 ,tr:1.4 ,r:.3 ,lock:.7 , T:150,nT:900,P:14 ,nP:1300,red:3200,n:1,v1:9.4,vN:9.4,fd:0,lsd:0, cda:1.9,cla:0,af:.5   ,mu:.7 ,grip:[.65,.58],wet:.76,kp:.13,ap:.16, hz:1.8,arb:[.4,.2],tc:1.3,abs:1.3,esc:.8,ev:true},
};

// Extra tyre grip over the realistic figures above: tarmac multiplier, and how much of the loose and wet losses to forgive.
const GRIP_MU=1.25,GRIP_LOOSE=.2,GRIP_WET=.4;
/** Derived constants for one spec. */
function build(spec){
 const known=!!CARS[spec.id],c={...(CARS[spec.id]||CARS.hatch)};
 c.mu*=GRIP_MU;c.grip=c.grip.map(g=>g+(1-g)*GRIP_LOOSE);c.wet+=(1-c.wet)*GRIP_WET;
 let sA=1,sV=1;
 if(known){sA=clamp(num(spec.accel,c.acc)/c.acc,.3,2);sV=clamp(num(spec.topSpeed,c.top)/c.top,.3,1.6)}
 else{sV=clamp(num(spec.topSpeed,44)/44,.2,2);sA=clamp((spec.accel>2.5?spec.accel:num(spec.accel,1)*12)/12,.2,2)}
 const m=known?c.m:num(spec.phys?.mass,c.m),b=c.L*c.wf,a=c.L-b,k=m*(2*Math.PI*c.hz)**2/4,ht=c.tr/2;
 const w0=[m*G*c.wf/2,m*G*c.wf/2,m*G*(1-c.wf)/2,m*G*(1-c.wf)/2];
 const spring=w0.map(w=>k*w/(m*G/4)),ratios=[];
 for(let i=0;i<c.n;i++){const v=c.n===1?c.vN:c.v1*Math.pow(c.vN/c.v1,Math.pow(i/(c.n-1),.88));ratios.push(c.red*Math.PI/30*c.r/(v*sV))}
 const Iw=.012*m*c.r*c.r,Ie=num(c.Ie,.11*m/1150);
 return{...c,id:spec.id,m,a,b,ht,ks:num(c.ks,.1),
  wx:[a,a,-b,-b],wt:[-ht,ht,-ht,ht],w0,spring,c0:w0.map((w,i)=>w/spring[i]),damper:spring.map((s,i)=>2*.38*Math.sqrt(s*w0[i]/G)),
  Iz:m*c.L*c.L*.24,Ip:m*c.L*c.L*.2,Ir:m*c.tr*c.tr*.2,Iw,Ie,ratios,rev:ratios[0]*1.05,idle:c.ev?0:c.red*.13,
  T:c.T*sA*sV,Pw:c.P*1000*sA*sV,cda:c.cda*sA/(sV*sV),down:RHO2*c.cla/m,
  bias:clamp(c.wf+c.mu*.85*c.cg/c.L+.03,.45,.85),brakeF:c.mu*1.2,muS:[1,c.grip[0],c.grip[1]],
  vMax:Math.min(c.vN*sV,Math.cbrt(c.P*1000*sA*sV*.9/(RHO2*c.cda*sA/(sV*sV)))),
  _spec:spec,_top:spec.topSpeed,_acc:spec.accel}}
function carOf(s){const q=s.spec,c=s._car;if(c&&c._spec===q&&c._top===q.topSpeed&&c._acc===q.accel)return c;s._wake=true;s._gear=1;return s._car=build(q)}

function torque(c,rpm){ // flat-ish up to nT, then easing into the power peak, then falling away
 const Tp=c.Pw/(c.nP*Math.PI/30);
 if(c.ev)return rpm<c.nT?c.T:Math.min(c.T,c.Pw/(rpm*Math.PI/30));
 if(rpm<=c.nT){const q=1-rpm/c.nT;return c.T*(1-.55*q*q)}
 if(rpm<=c.nP){const q=(rpm-c.nT)/(c.nP-c.nT);return c.T+(Tp-c.T)*q*q}
 return Tp*Math.max(0,1-1.6*(rpm-c.nP)/c.nP)}

// ---------- surfaces ----------
const NOT_ROAD=new Set(['footway','path','steps','cycleway','bridleway']),LOOSE=new Set(['track','bridleway']);
const CELL=.5,caches=new WeakMap();
/** Surface at a point, cached on a lazy half-metre grid per circuit (or per world without one). */
function surfaceAt(x,z,world,circuit,hint){
 const own=circuit||world;if(!own)return TARMAC;
 let map=caches.get(own);if(!map)caches.set(own,map=new Map());else if(map.size>400000)map.clear();
 const i=Math.floor(x/CELL),j=Math.floor(z/CELL),key=(i+131072)*262144+j+131072,had=map.get(key);
 if(had!==undefined)return had;
 x=(i+.5)*CELL;z=(j+.5)*CELL;
 const lane=!!circuit&&hint!=null&&circuit.project(x,z,hint).dist<=circuit.width/2+.5;
 let out=GRASS,near=1e9,nearLoose=false;
 if(world&&world._grid){const gx=Math.floor(x/40),gz=Math.floor(z/40);
  for(let p=-1;p<2;p++)for(let q=-1;q<2;q++){const list=world._grid.get((gx+p)*65536+gz+q);if(!list)continue;
   for(const s of list){const kind=s.r.kind,foot=NOT_ROAD.has(kind);if(foot&&!(lane&&kind==='bridleway'))continue;
    const dx=s.b[0]-s.a[0],dz=s.b[1]-s.a[1],t=clamp(((x-s.a[0])*dx+(z-s.a[1])*dz)/(dx*dx+dz*dz||1),0,1),d=Math.hypot(x-s.a[0]-dx*t,z-s.a[1]-dz*t)-s.r.width/2,loose=LOOSE.has(kind);
    if(d<=.7)out=Math.min(out,loose?GRAVEL:TARMAC);
    if(d<near){near=d;nearLoose=loose}}}}
 if(lane&&out===GRASS)out=nearLoose?GRAVEL:TARMAC;
 map.set(key,out);return out}
function track(s,c,dt){ // follow the circuit; far away the global search is limited to 4 Hz
 if(!c){s._s=null;return}
 if(s._circuit!==c){s._circuit=c;s._s=null;s._far=0}
 s._far-=dt;if(s._s==null&&s._far>0)return;
 let p=c.project(s.x,s.z,s._s);if(p.dist>40&&s._s!=null)p=c.project(s.x,s.z);
 if(p.dist>40){s._s=null;s._far=.25}else s._s=p.s}
const rough=(x,z,k)=>BUMP[k]*(Math.sin(x*1.9+z*.7)+Math.sin(z*2.3-x*1.1));

export function createCarState(x,z,heading=0,spec=null){
 const s={x,y:0,z,heading:wrap(heading),vx:0,vz:0,speed:0,steer:0,yawRate:0,pitch:0,roll:0,slip:0,onRoad:true,surface:'road',wheelSpin:0,rpm:.15,gear:1,boost:.35,boosting:false,hit:0,
  spec:spec||{id:'hatch',topSpeed:44,accel:12,grip:1,handling:1},engineRpm:0,gLat:0,gLong:0,
  wheels:[0,1,2,3].map(()=>({load:0,slipRatio:0,slipAngle:0,compression:0,spin:0,surface:'tarmac'})),
  _car:null,_s:null,_circuit:null,_far:0,_rev:0,_gear:1,_shift:0,_wake:true,_px:x,_pz:z,_ph:heading,_pv:0,_wet:0,_lat:0,_dmax:.6,
  _z:0,_th:0,_ro:0,_vz:0,_vp:0,_vr:0,_F:new Float64Array(6),_ff:0,_fl:0,_b:new Float64Array(4),_c:new Float64Array(4),_w:new Float64Array(4),_k:new Uint8Array(4),_g:new Float64Array(4),_n:new Float64Array(4)};
 carOf(s);return s}

/** Settle the suspension on the ground below: first step, resets, teleports and car swaps. */
function settle(s,c,world){
 const sn=Math.sin(s.heading),cs=Math.cos(s.heading);let g=0,gp=0,gr=0;s._F.fill(0);
 for(let i=0;i<4;i++){const a=c.wx[i],t=c.wt[i],h=world?world.heightAt(s.x+sn*a+cs*t,s.z-cs*a+sn*t):0;s._g[i]=h;g+=h*(i<2?c.b:c.a)/c.L/2;gp+=(i<2?h:-h)/2;gr+=(i&1?h:-h)/2;
  s._c[i]=c.c0[i];s._n[i]=c.w0[i]}
 s._F[0]=g;s._F[1]=gp/c.L;s._F[2]=gr/c.tr;s._F[3]=NaN;s.pitch=Math.atan(gp/c.L);s.roll=Math.atan(gr/c.tr);s._z=s._th=s._ro=s._vz=s._vp=s._vr=s._ff=s._fl=0;
 const f=s.vx*sn-s.vz*cs;for(let i=0;i<4;i++)s._w[i]=f/c.r;
 s._shift=0;s._wake=false;if(Math.abs(f)<1)s._gear=1}

const found=[];
/** Two circles against static circles: rigid-body impulse at the contact, with softened spin so a scrape lines the car up. */
function collide(s,c,list){
 const inv=1/(c.L*c.L*.24);
 for(let pass=0;pass<2;pass++){let touched=false;
  for(let e=1;e>=-1;e-=2)for(let i=0;i<list.length;i++){const o=list[i],ox=Math.sin(s.heading)*AXLE*e,oz=-Math.cos(s.heading)*AXLE*e;
   let nx=s.x+ox-o.x,nz=s.z+oz-o.z,d=Math.hypot(nx,nz);const pen=CAR_R+o.r-d;if(pen<=0)continue;touched=true;
   if(d>1e-4){nx/=d;nz/=d}else{const v=Math.hypot(s.vx,s.vz);nx=v>.01?-s.vx/v:Math.cos(s.heading);nz=v>.01?-s.vz/v:Math.sin(s.heading)}
   s.x+=nx*pen;s.z+=nz*pen;
   const arm=ox*nz-oz*nx,vn=(s.vx-s.yawRate*oz)*nx+(s.vz+s.yawRate*ox)*nz;if(vn>=0)continue;
   const J=-vn*1.05/(1+arm*arm*inv);
   s.vx+=nx*J;s.vz+=nz*J;s.yawRate=clamp(s.yawRate+arm*inv*J*.7,-3,3);
   s.hit=Math.max(s.hit,clamp(-vn/15,0,1))}
  if(!touched)break}}

export function stepCar(s,input,dt,env){
 dt=clamp(num(dt,0),0,.1);s.hit=0;if(dt===0)return s;
 input=input||{};env=env||{};
 const c=carOf(s),world=env.world,wet=s._wet=clamp(num(env.wet,0),0,1);
 const inThr=clamp(num(input.throttle,0),0,1),pedal=clamp(num(input.brake,0),0,1),inSteer=clamp(num(input.steer,0),-1,1),hb=!!input.handbrake;
 const dry=typeof s.fuel==='number'&&s.fuel<=0;
 if(Math.abs(s.x-s._px)+Math.abs(s.z-s._pz)>2||Math.abs(wrap(s.heading-s._ph))>.6||(s.vx===0&&s.vz===0&&s._pv>.5))s._wake=true;
 track(s,env.circuit,dt);
 if(s._wake)settle(s,c,world);
 s.boosting=!!input.boost&&!dry&&s.boost>(s.boosting?0:.06)&&s.speed>-1;
 const thr=s.boosting?Math.max(inThr,pedal>0?0:1):inThr,push=(s.boosting?1.22:1)*(dry?.15:1);
 const wetMu=1-(1-c.wet)*wet,wetSoft=1-(1-c.wet)*.8*wet;
 const cols=env.colliders&&env.colliders.near?env.colliders.near(s.x,s.z,REACH+Math.hypot(s.vx,s.vz)*dt+1,found):null;
 const n=Math.max(1,Math.ceil(dt/H-1e-6)),h=dt/n,W=s._w,C=s._c,N=s._n,K=s._k,GH=s._g;
 const f0=s.vx*Math.sin(s.heading)-s.vz*Math.cos(s.heading),drivenN=(c.fd>0?2:0)+(c.fd<1?2:0);
 let rpm=s.engineRpm,slide=0,latSum=0;
 for(let step=0;step<n;step++){
  const sn=Math.sin(s.heading),cs=Math.cos(s.heading);
  let f=s.vx*sn-s.vz*cs,l=s.vx*cs+s.vz*sn;const yaw=s.yawRate,v=Math.abs(f),spd=Math.hypot(f,l);
  // --- pedals: brake becomes reverse once stopped, throttle brakes while rolling back
  let drive=0,brake=0,reverse=false;
  if(pedal>.02){if(f>.3&&s._rev<=.12){brake=pedal;s._rev=0}else{s._rev+=h;if(s._rev>.12){reverse=true;drive=pedal;if(f>.3)s._rev=0}else brake=pedal}}
  else{s._rev=0;if(f<-.3&&thr>.02)brake=thr;else drive=thr}
  if(reverse&&f<-8)drive*=clamp(1+(f+8)/1.5,0,1);
  // --- ground and suspension
  let gF=0,gR=0,Fz=0,Mp=0,Mr=0,mu=0,ap=0;
  const down=c.down*c.m*f*spd,P=s._F;
  for(let i=0;i<4;i++){const a=c.wx[i],t=c.wt[i],x=s.x+sn*a+cs*t,z=s.z-cs*a+sn*t,k=K[i]=surfaceAt(x,z,world,env.circuit,s._s);
   const g=GH[i]=world?world.heightAt(x,z):0;gF+=i<2?g:-g;gR+=i&1?g:-g;s._b[i]=k?rough(x,z,k):0;mu+=c.muS[k]/4;ap+=STRETCH[k]/4}
  gF/=2*c.L;gR/=2*c.tr;
  const flat=((GH[0]+GH[1])*c.b+(GH[2]+GH[3])*c.a)/(2*c.L),rz=(flat-P[0])/h,rp=(gF-P[1])/h,rr=(gR-P[2])/h;
  if(P[3]===P[3]){s._vz-=CREASE*clamp(rz-P[3],-9,9);s._vp-=CREASE*clamp(rp-P[4],-4,4);s._vr-=CREASE*clamp(rr-P[5],-4,4)}
  P[0]=flat;P[1]=gF;P[2]=gR;P[3]=rz;P[4]=rp;P[5]=rr;
  for(let i=0;i<4;i++){const a=c.wx[i],t=c.wt[i];
   const cc=c.c0[i]+GH[i]-flat-a*gF-t*gR+s._b[i]-s._z-a*s._th-t*s._ro,cd=clamp((cc-C[i])/h,-4,4);C[i]=cc;
   let load=c.spring[i]*cc+c.damper[i]*cd*(cd<0?1.25:.8);const stop=cc-c.c0[i]-.09;if(stop>0)load+=c.spring[i]*4*stop;
   N[i]=cc>0?Math.max(0,load):0}
  const rollF=c.arb[0]*c.spring[0]*(C[1]-C[0]),rollB=c.arb[1]*c.spring[2]*(C[3]-C[2]);
  N[0]=Math.max(0,N[0]-rollF);N[1]=N[1]>0?Math.max(0,N[1]+rollF):0;N[2]=Math.max(0,N[2]-rollB);N[3]=N[3]>0?Math.max(0,N[3]+rollB):0;
  for(let i=0;i<4;i++){Fz+=N[i];Mp+=N[i]*c.wx[i];Mr+=N[i]*c.wt[i]}
  // --- steering: full lock asks for just past peak front slip at any speed; past a slide the wheels caster into it
  s.steer+=(inSteer-s.steer)*damp(13,h);
  const muNow=c.mu*mu*wetMu,room=c.L*muNow*(G+c.down*f*f)/Math.max(1,f*f);
  const dmax=s._dmax=Math.min(c.lock,Math.atan(room)+c.ap*.6);
  let delta=s.steer*dmax,rear=0;
  if(f>2.5){rear=Math.atan2(l-yaw*c.b,f);const slideW=clamp((Math.abs(rear)-c.ap*ap*.7)/(.16*ap),0,1)*.85;
   if(slideW>0)delta=clamp(delta+slideW*Math.atan2(l+yaw*c.a,f),-c.lock,c.lock)}
  const sd=Math.sin(delta),cd=Math.cos(delta);
  // --- engine, clutch, gearbox
  const wf=(W[0]+W[1])/2,wr=(W[2]+W[3])/2,axle=c.fd>=1?wf:c.fd<=0||hb?wr:(wf+wr)/2;
  if(reverse||f<-.5&&s._gear<0)s._gear=-1;else if(s._gear<0){s._gear=1;s._shift=.15}
  const ratio=s._gear<0?-c.rev:c.ratios[s._gear-1],raw=axle*ratio*30/Math.PI,launch=c.ev?0:c.idle+drive*Math.max(0,c.nT*.85-c.idle);
  rpm=Math.max(raw,launch);
  let Te=0;const open=s._shift>0||hb;
  if(s._shift>0)s._shift-=h;
  if(!open){Te=drive*torque(c,rpm)*push-(1-drive)*.17*c.T*clamp((raw-c.idle)/(c.red*.6),0,1);if(raw>c.red*1.01)Te=Math.min(Te,0)}
  if(s._gear>0&&s._shift<=0&&c.n>1){const now=v/c.r*30/Math.PI,up=c.red*(.55+.41*drive),r0=c.ratios[s._gear-1];
   if(now*r0>up&&s._gear<c.n){s._gear++;s._shift=c.id==='f1'?.03:c.id==='gt'||c.id==='wrc'?.08:.2}
   else if(s._gear>1&&now*c.ratios[s._gear-2]<up*.8){s._gear--;s._shift=.08}}
  const Tax=Te*ratio*.9,Iq=open||raw<launch?0:c.Ie*ratio*ratio/drivenN;
  // --- wheels
  let Ff=0,Fl=0,Mz=0,rolling=0;const totalBrake=brake*c.brakeF*Math.max(Fz,c.m*G*.5)*c.r;
  slide=0;
  for(let i=0;i<4;i++){const front=i<2,a=c.wx[i],t=c.wt[i],k=K[i],share=front?c.fd:1-c.fd,mate=i^1,fric=MF[k],kp=c.kp*STRETCH[k],aq=c.ap*STRETCH[k];
   const vf=f-yaw*t,vl=l+yaw*a,vx=front?vf*cd+vl*sd:vf,vy=front?vl*cd-vf*sd:vl,vd=Math.max(Math.abs(vx),V0);
   const load=Math.min(N[i],c.w0[i]*4),grip=c.mu*c.muS[k]*(k===TARMAC?wetMu:wetSoft)*clamp(1-c.ks*(load/c.w0[i]-1),.55,1.12)*load;
   const I=c.Iw+(share>0?Iq:0),Ih=I/h,sy=vy/(vd*aq);
   let T=Tax*share/2;
   if(share>0){const lim=(c.lsd*Math.abs(Tax*share)*.5+c.lsd*c.m*.05*c.r*G);T-=clamp((W[i]-W[mate])*.2*Ih,-lim,lim);
    if(c.fd>0&&c.fd<1&&!hb){const lc=c.lsd*(Math.abs(Tax)*.4+c.m*.05*c.r*G);T-=clamp((front?wf-wr:wr-wf)*.12*Ih,-lc,lc)}}
   const lockUp=hb&&!front;
   let Tb=totalBrake*(front?c.bias:1-c.bias)/2+ROLLING[k]*load*c.r;if(lockUp)Tb+=grip*c.r*3+c.m*c.r;
   // implicit wheel spin against the secant tyre stiffness, two passes
   let w=W[i],q=0,rho=0;
   for(let p=0;p<2;p++){const sx=(w*c.r-vx)/(vd*kp);rho=Math.hypot(sx,sy);q=rho<1e-3?fric.b*fric.c:Math.sin(fric.c*Math.atan(fric.b*rho))/rho;
    const kx=grip*q/(vd*kp),D=Ih+c.r*c.r*kx,free=(Ih*W[i]+T+c.r*kx*vx)/D,dw=Tb/D;
    w=Math.abs(free)<=dw?0:free-Math.sign(free)*dw}
   const side=Math.min(1,Math.abs(sy)),used=1-.55*side;
   if(brake>0&&!lockUp&&vx>2)w=Math.max(w,vx*(1-Math.min(.9,c.abs*kp*used))/c.r);
   if(drive>0&&share>0&&!hb){const lim=c.tc*kp*(1-(.55+.35*c.esc)*side*clamp((spd-7)/9,0,1))*vd;w=reverse?Math.max(w,(vx-lim)/c.r):vx>-1?Math.min(w,(vx+lim)/c.r):w}
   if(!Number.isFinite(w))w=0;W[i]=w;
   const sx=(w*c.r-vx)/(vd*kp);rho=Math.hypot(sx,sy);q=rho<1e-3?fric.b*fric.c:Math.sin(fric.c*Math.atan(fric.b*rho))/rho;
   const X=grip*q*sx,Y=-grip*q*sy,wf_=front?X*cd-Y*sd:X,wl=front?X*sd+Y*cd:Y;
   Ff+=wf_;Fl+=wl;Mz+=a*wl-t*wf_;
   if(rho>1&&load>0)slide+=Math.hypot(w*c.r-vx,vy)*(front?.15:.35);
   const o=s.wheels[i];o.load=N[i];o.slipRatio=(w*c.r-vx)/vd;o.slipAngle=Math.atan2(vy,vd);o.compression=C[i]-c.c0[i];o.spin=w}
  // --- stability aid: gently pushes the tail back in line
  if(!hb&&f>5){const over=Math.abs(rear)-c.ap*ap;if(over>0)Mz+=Math.sign(rear)*Math.min(over,.5)*c.esc*c.Iz*9}
  // --- plan motion
  const drag=RHO2*c.cda*spd;
  const parked=spd<.3&&Math.abs(yaw)<.4&&Fz>c.m*2&&(hb||(drive<.02&&!reverse&&brake<.02)||(brake>0&&!reverse&&thr<.02));
  if(parked){s.vx=s.vz=s.yawRate=0;Ff=c.m*G*gF;Fl=c.m*G*gR;W.fill(0)}
  else{const af=(Ff-drag*f-Fz*gF)/c.m,al=(Fl-drag*l*1.5-Fz*gR)/c.m;
   s.vx+=(af*sn+al*cs)*h;s.vz+=(-af*cs+al*sn)*h;s.yawRate=clamp(yaw+Mz/c.Iz*h,-4,4)}
  s._ff=Ff;s._fl=Fl;latSum+=Fl;
  // --- heave, pitch, roll
  s._vz+=((Fz-down)/c.m-G)*h;s._vp+=(Mp+Ff*c.cg-down*(c.af*c.L-c.b))/c.Ip*h;s._vr+=(Mr+Fl*c.cg)/c.Ir*h;
  s._vz=clamp(s._vz,-6,6);s._vp=clamp(s._vp,-3,3);s._vr=clamp(s._vr,-3,3);
  s._z+=s._vz*h;s._th+=s._vp*h;s._ro+=s._vr*h;
  if(s._z<-.16){s._z=-.16;if(s._vz<0)s._vz=0}
  if(Math.abs(s._th)>.2){s._th=clamp(s._th,-.2,.2);s._vp*=.5}
  if(Math.abs(s._ro)>.22){s._ro=clamp(s._ro,-.22,.22);s._vr*=.5}
  s.heading+=s.yawRate*h;s.x+=s.vx*h;s.z+=s.vz*h;
  if(cols&&cols.length)collide(s,c,cols);
  if(world&&world.bounds){const b=world.bounds,m=REACH;
   if(s.x<b.x0+m){s.x=b.x0+m;if(s.vx<0)s.vx=0}else if(s.x>b.x1-m){s.x=b.x1-m;if(s.vx>0)s.vx=0}
   if(s.z<b.z0+m){s.z=b.z0+m;if(s.vz<0)s.vz=0}else if(s.z>b.z1-m){s.z=b.z1-m;if(s.vz>0)s.vz=0}}
  // --- tyre noise and boost
  s.slip+=(clamp((slide-.9)/5.5,0,1)-s.slip)*damp(16,h);
  if(s.boosting)s.boost=Math.max(0,s.boost-h*.3);
  else if(s.slip>.1&&v>7&&Math.abs(rear)>.12)s.boost=Math.min(1,s.boost+h*(.14+.3*s.slip));
  else if(v>5&&!dry)s.boost=Math.min(1,s.boost+h*.012);
 }
 if(s.boost<=0)s.boosting=false;
 s.heading=wrap(s.heading);
 const sn=Math.sin(s.heading),cs=Math.cos(s.heading),f=s.vx*sn-s.vz*cs;
 s.speed=f;s.pitch=Math.atan(s._F[1])+s._th;s.roll=Math.atan(s._F[2])+s._ro;s.y=(world?world.heightAt(s.x,s.z):0)+s._z+RIDE;
 const here=surfaceAt(s.x,s.z,world,env.circuit,s._s);s.onRoad=here!==GRASS;s.surface=s.onRoad?'road':'grass';
 for(let i=0;i<4;i++)s.wheels[i].surface=NAMES[K[i]];
 const e=damp(12,dt);
 s.gLong+=(clamp((f-f0)/dt/G,-6,6)-s.gLong)*e;s.gLat+=(clamp(latSum/n/c.m/G,-6,6)-s.gLat)*e;
 s.wheelSpin=c.fd>=1&&!hb?(W[0]+W[1])/2:(W[2]+W[3])/2;
 s.gear=s._gear;
 s.engineRpm+=(clamp(rpm,c.idle,c.red*1.02)-s.engineRpm)*damp(18,dt);s.rpm=clamp(s.engineRpm/c.red,c.ev?0:.1,1);
 s._px=s.x;s._pz=s.z;s._ph=s.heading;s._pv=Math.hypot(s.vx,s.vz);
 return s}
