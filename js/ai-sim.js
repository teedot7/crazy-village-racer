// Computer drivers for physics-sim.js: pure pursuit along a cached racing line, with a speed profile worked out
// from each car's real grip, downforce, brakes and the surface under the line (state._car, state._wet, state._dmax).
import {clamp,lerp,wrap,headingOf,rng} from './geo.js';

const G=9.81;
const cache=new WeakMap();     // circuit -> {off,k,loose,profiles}

const LOOSE=new Set(['track','bridleway']),FOOT=new Set(['footway','path','steps','cycleway']);
/** 1 where the line runs on gravel or dirt */
function looseAt(world,x,z){
 if(!world||!world.nearestRoad)return 0;
 const hard=world.nearestRoad(x,z,r=>!LOOSE.has(r.kind)&&!FOOT.has(r.kind));
 if(hard&&hard.dist<=hard.road.width/2+0.7)return 0;
 const soft=world.nearestRoad(x,z,r=>LOOSE.has(r.kind));
 return soft&&(!hard||soft.dist-soft.road.width/2<hard.dist-hard.road.width/2)?1:0;
}

function lineData(circuit){
 let d=cache.get(circuit);if(d)return d;
 const n=circuit.n,step=circuit.step,max=Math.max(0,circuit.width/2-1.3);
 // minimum-curvature line inside the lane: out, in, out (coordinate descent on the squared second difference)
 const off=new Float64Array(n),cx=new Float64Array(n),cz=new Float64Array(n),nx=new Float64Array(n),nz=new Float64Array(n),px=new Float64Array(n),pz=new Float64Array(n);
 for(let i=0;i<n;i++){const p=circuit.at(i*step);px[i]=cx[i]=p.x;pz[i]=cz[i]=p.z;nx[i]=Math.cos(p.heading);nz[i]=Math.sin(p.heading)}
 for(let pass=0;pass<250;pass++)for(let i=0;i<n;i++){const a=(i+n-2)%n,b=(i+n-1)%n,c=(i+1)%n,d=(i+2)%n;
  const x=(4*(px[b]+px[c])-px[a]-px[d])/6-cx[i],z=(4*(pz[b]+pz[c])-pz[a]-pz[d])/6-cz[i];
  const o=off[i]=clamp(x*nx[i]+z*nz[i],-max,max);px[i]=cx[i]+nx[i]*o;pz[i]=cz[i]+nz[i]*o}
 const m=Math.max(1,Math.round(4/step)),k0=new Float64Array(n);
 for(let i=0;i<n;i++){const a=(i-m+n)%n,b=(i+m)%n;
  const h0=headingOf(px[i]-px[a],pz[i]-pz[a]),h1=headingOf(px[b]-px[i],pz[b]-pz[i]);
  k0[i]=Math.abs(wrap(h1-h0))/(m*step)}
 const loose=new Uint8Array(n);for(let i=0;i<n;i++)loose[i]=looseAt(circuit.world,px[i],pz[i]);
 d={off,loose,k:k0.map((k,i)=>Math.max(k,.7*k0[(i+1)%n],.7*k0[(i+n-1)%n])),profiles:new Map(),max};
 cache.set(circuit,d);return d;
}

/** Fastest speed at each point that the tyres can hold and the brakes can reach. push = share of the real grip used. */
function speedProfile(circuit,car,push,wet){
 const d=lineData(circuit),key=[car.id,push.toFixed(2),car.vMax.toFixed(1),wet.toFixed(2)].join('/');
 let v=d.profiles.get(key);if(v)return v;
 const n=circuit.n,step=circuit.step,wetMu=1-(1-car.wet)*wet,wetSoft=1-(1-car.wet)*.8*wet,mu=new Float64Array(n);v=new Float64Array(n);
 for(let i=0;i<n;i++){mu[i]=push*(car.fd>=.2?1:car.tc>1.5?.88:.93)*car.mu*(d.loose[i]?.85*car.muS[1]*wetSoft:wetMu)*(1-4*clamp(d.k[i]-.07,0,.15));   // hairpins need big steering angles, which waste grip
  const spare=Math.max(d.k[i],1e-4)-mu[i]*car.down;v[i]=spare>0?Math.min(car.vMax,Math.sqrt(mu[i]*G/spare)):car.vMax}
 // backward pass: braking shares the friction circle with cornering
 for(let j=2*n-1;j>=0;j--){const i=j%n,nx=(i+1)%n,u=v[nx],a=mu[i]*(G+car.down*u*u),side=Math.min(1,u*u*d.k[i]/a);
  v[i]=Math.min(v[i],Math.sqrt(u*u+2*step*a*.8*Math.sqrt(Math.max(.04,1-side*side))))}
 d.profiles.set(key,v);return v;
}

export function createDriver(state,circuit,{skill=0.5,lane=0,seed=1}={}){
 skill=clamp(skill,0,1);
 const random=rng(seed*7919+17),len=circuit.length,step=circuit.step;
 const line=lineData(circuit),max=line.max;
 const push=lerp(.56,.74,skill);
 let profile=null,car=null,wetKey=-1;
 const input={throttle:0,brake:0,steer:0,handbrake:false,boost:false};
 const at=s=>{const i=Math.floor(s/step)%circuit.n;return i<0?i+circuit.n:i};
 let s=null,time=0,slowFor=0,reversing=0,tries=0,reverseSteer=0;
 let passLat=0,passFor=0,passBlend=0;
 let mistakeIn=5+random()*15,mistakeFor=0,mistakeType=0,mistakeDir=1;
 const startLat=clamp(lane,-max,max);

 function think(dt,ctx={}){
  const raceTime=ctx.raceTime??time,wet=Math.round((state._wet||0)*4)/4;
  if(car!==state._car||wet!==wetKey){car=state._car;wetKey=wet;profile=speedProfile(circuit,car,push,wet)}
  let pr=circuit.project(state.x,state.z,s);
  if(pr.dist>30)pr=circuit.project(state.x,state.z);
  s=pr.s;
  const speed=state.speed,v=Math.abs(speed),h=state.heading,fx=Math.sin(h),fz=-Math.cos(h);
  const racing=raceTime>0;
  if(racing)time+=dt;

  // occasional human-like mistakes
  if(racing){
   if(mistakeFor>0)mistakeFor-=dt;
   else if((mistakeIn-=dt)<=0){
    mistakeFor=0.4+random()*0.7;mistakeType=random()<0.5?0:1;mistakeDir=random()<0.5?-1:1;
    mistakeIn=(8+random()*14)*(0.6+skill);
   }
  }

  // overtaking: shift sideways when closing on a car just ahead
  let follow=Infinity;
  const cars=ctx.cars;
  if(cars)for(let i=0;i<cars.length;i++){
   const o=cars[i];if(o===state)continue;
   const dx=o.x-state.x,dz=o.z-state.z,ahead=dx*fx+dz*fz;
   if(ahead<=0||ahead>25)continue;
   const side=-dx*fz+dz*fx,closing=speed-o.speed;
   if(Math.abs(side)>2.4||ahead>6+Math.max(0,closing)*1.4||closing<-0.5)continue;
   if(passFor<=0){
    const ol=circuit.project(o.x,o.z,s).lateral;
    const dir=ol>0.3?-1:ol<-0.3?1:(pr.lateral>=ol?1:-1);
    passLat=clamp(ol+dir*2.8,-max,max);
   }
   passFor=1.1;
   if(ahead<6&&Math.abs(side)<1.7)follow=Math.min(follow,Math.max(3,o.speed+(ahead-4)*1.5));
  }
  passFor-=dt;
  passBlend=clamp(passBlend+(passFor>0?dt*3:-dt*1.5),0,1);

  // steering: pure pursuit, lookahead grows with speed
  const loose=state.wheels[0].surface==='tarmac'?0:1;
  const look=3.2+car.L*.5+v*(loose?.5:0.3),ts=s+look;
  let lat=line.off[at(ts)];
  if(time<6)lat=lerp(startLat,lat,clamp((time-2)/4,0,1));
  lat=lerp(lat,passLat,passBlend);
  if(mistakeFor>0&&mistakeType===1)lat+=mistakeDir*1.1;
  lat=clamp(lat,-max,max);
  const t=circuit.at(ts,lat),bearing=headingOf(t.x-state.x,t.z-state.z),alpha=wrap(bearing-h);
  const drift=v>5&&speed>0?wrap(headingOf(state.vx,state.vz)-h):0;   // + = sliding right
  // road-wheel angle for the arc to the target, plus a yaw-rate correction, as a share of the lock the car allows now
  const arc=2*Math.sin(alpha)/look,lag=v>4?clamp(arc-state.yawRate/v,-.12,.12):0;
  let steer=Math.abs(alpha)>1.5?Math.sign(alpha):clamp((Math.atan(car.L*arc)*1.08+car.L*lag*(loose?3:.6))/(state._dmax||.6),-1,1);
  const wide=Math.abs(steer)>=1;   // out of lock: running wide
  if(v>8)steer=clamp(steer,-.85,.85);

  // speed: profile, gently rubber-banded towards the player
  let band=1;
  if(ctx.playerS!=null){
   let gap=(s-ctx.playerS)%len;                 // + = we are ahead of the player
   if(gap>len/2)gap-=len;else if(gap<-len/2)gap+=len;
   const rb=(ctx.rubber??0.3)/0.3;band=clamp(1-gap*0.0007*rb,1-0.07*rb,1+0.06*rb);
  }
  let target=profile[at(s+v*0.18)]*band*(0.93+0.07*skill);
  if(mistakeFor>0&&mistakeType===0)target*=1.07;   // brakes late
  if(passBlend>0&&line.k[at(s+v*.4)]>.015)target*=1-.12*passBlend;   // off line in a bend
  if(wide)target=Math.min(target,Math.max(4,speed*.85));
  if(Math.abs(alpha)>0.7)target=Math.min(target,9);
  if(Math.abs(pr.lateral)>max+1.2)target=Math.min(target,Math.max(Math.sqrt(car.mu*car.muS[2]*80),speed*.8));   // off the lane: gather it up
  target=Math.min(target,follow);
  const err=target-speed;
  input.throttle=clamp(err*0.6+0.25,0,1);
  input.brake=err<-1.2?clamp((-err-1.2)*0.35,0,1):0;
  // feather the throttle as the driven wheels start to spin
  let spin=0;for(let i=0;i<4;i++){const q=state.wheels[i],k=q.slipRatio/(car.kp*(q.surface==='tarmac'?1:2));if(k>spin)spin=k}
  const fine=loose&&car.fd<.2?.2:car.fd<.2&&car.tc>1.5?.4:.65;if(v>4&&spin>fine)input.throttle*=clamp(1-(spin-fine)*(loose?2:1.3),.1,1);
  if(Math.abs(drift)>.1)input.throttle=Math.min(input.throttle,clamp(1.4-Math.abs(drift)*4,.25,1));
  if(input.brake>0)input.throttle=0;
  if(speed<1&&input.brake>0){input.brake=0;input.throttle=0.5}
  input.handbrake=false;

  // boost on straights
  let boost=(state.boost||0)>(state.boosting?0.02:0.3)&&Math.abs(steer)<0.25&&speed>10&&follow===Infinity;
  if(boost)for(let dist=0;dist<=60;dist+=6)if(profile[at(s+dist)]<speed+4){boost=false;break}
  input.boost=boost;
  if(Math.abs(drift)>.1)input.boost=boost=false;
  if(boost){input.throttle=1;input.brake=0}

  // unstick: reverse with opposite lock
  if(reversing>0){
   reversing-=dt;
   input.throttle=0;input.brake=1;input.boost=false;steer=reverseSteer;
   if(reversing<=0||speed<-5)reversing=0;
  }else if(racing&&time>2.5){
   if(v>8)tries=0;
   slowFor=v<1.5?slowFor+dt:0;
   if(slowFor>1.5){slowFor=0;reversing=1.4+.7*Math.min(3,tries++);reverseSteer=alpha>=0?-1:1}
  }
  input.steer=steer;
  return input;
 }
 return{think};
}
