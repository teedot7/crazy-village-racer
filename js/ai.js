// Computer drivers: pure pursuit along a cached racing line with a per-circuit speed profile.
import {clamp,lerp,wrap,headingOf,rng} from './geo.js';

const BRAKE_DECEL=9;           // m/s^2 assumed by the backward braking pass
const cache=new WeakMap();     // circuit -> {off,k,profiles}

function smooth(a,w,passes){
 const n=a.length;let src=a;
 for(let p=0;p<passes;p++){const out=new Float64Array(n);let sum=0;
  for(let k=-w;k<=w;k++)sum+=src[((k%n)+n)%n];
  for(let i=0;i<n;i++){out[i]=sum/(2*w+1);sum+=src[(i+w+1)%n]-src[((i-w)%n+n)%n]}
  src=out}
 return src;
}

function lineData(circuit){
 let d=cache.get(circuit);if(d)return d;
 const n=circuit.n,step=circuit.step,max=Math.max(0,circuit.width/2-1.2);
 const raw=new Float64Array(n);
 for(let i=0;i<n;i++)raw[i]=max*Math.tanh(circuit.curvature(i*step,18)/0.015);   // hug the inside
 const off=smooth(raw,Math.max(1,Math.round(6/step)),3);
 const px=new Float64Array(n),pz=new Float64Array(n);
 for(let i=0;i<n;i++){const p=circuit.at(i*step,off[i]);px[i]=p.x;pz[i]=p.z}
 const m=Math.max(1,Math.round(5/step)),k0=new Float64Array(n);
 for(let i=0;i<n;i++){const a=(i-m+n)%n,b=(i+m)%n;
  const h0=headingOf(px[i]-px[a],pz[i]-pz[a]),h1=headingOf(px[b]-px[i],pz[b]-pz[i]);
  k0[i]=Math.abs(wrap(h1-h0))/(m*step)}
 d={off,k:smooth(k0,Math.max(1,Math.round(3/step)),1),profiles:new Map(),max};
 cache.set(circuit,d);return d;
}

function speedProfile(circuit,aLat,top){
 const d=lineData(circuit),key=aLat.toFixed(2)+'/'+top.toFixed(1);
 let v=d.profiles.get(key);if(v)return v;
 const n=circuit.n,step=circuit.step;v=new Float64Array(n);
 for(let i=0;i<n;i++)v[i]=Math.min(top,Math.sqrt(aLat/Math.max(d.k[i],1e-4)));
 for(let j=2*n-1;j>=0;j--){const i=j%n,nx=(i+1)%n;v[i]=Math.min(v[i],Math.sqrt(v[nx]*v[nx]+2*BRAKE_DECEL*step))}
 d.profiles.set(key,v);return v;
}

export function createDriver(state,circuit,{skill=0.5,lane=0,seed=1}={}){
 skill=clamp(skill,0,1);
 const random=rng(seed*7919+17),spec=state.spec||{},top=spec.topSpeed||40,len=circuit.length,step=circuit.step;
 const line=lineData(circuit),max=line.max;
 const profile=speedProfile(circuit,lerp(9,12,skill)*clamp(spec.grip||1,0.85,1.1),top);
 const input={throttle:0,brake:0,steer:0,handbrake:false,boost:false};
 const at=s=>{const i=Math.floor(s/step)%circuit.n;return i<0?i+circuit.n:i};
 let s=null,time=0,slowFor=0,reversing=0,reverseSteer=0;
 let passLat=0,passFor=0,passBlend=0;
 let mistakeIn=5+random()*15,mistakeFor=0,mistakeType=0,mistakeDir=1;
 const startLat=clamp(lane,-max,max);

 function think(dt,ctx={}){
  const raceTime=ctx.raceTime??time;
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
  const look=4.5+v*0.32,ts=s+look;
  let lat=line.off[at(ts)];
  if(time<6)lat=lerp(startLat,lat,clamp((time-2)/4,0,1));
  lat=lerp(lat,passLat,passBlend);
  if(mistakeFor>0&&mistakeType===1)lat+=mistakeDir*1.1;
  lat=clamp(lat,-max,max);
  const t=circuit.at(ts,lat),alpha=wrap(headingOf(t.x-state.x,t.z-state.z)-h);
  // curvature needed to reach the target, times the car's turning radius at this speed (see physics.js)
  const handling=spec.handling||1,radius=3.6/handling+v*v/((14.5+0.2*v)*(spec.grip||1)*(state.onRoad===false?0.68:1)*(0.85+0.15*handling));
  let steer=Math.abs(alpha)>1.5?Math.sign(alpha):clamp(2*Math.sin(alpha)/look*radius*1.05,-1,1);

  // speed: profile, gently rubber-banded towards the player
  let band=1;
  if(ctx.playerS!=null){
   let gap=(s-ctx.playerS)%len;                 // + = we are ahead of the player
   if(gap>len/2)gap-=len;else if(gap<-len/2)gap+=len;
   const rb=(ctx.rubber??0.3)/0.3;band=clamp(1-gap*0.0007*rb,1-0.07*rb,1+0.06*rb);
  }
  let target=profile[at(s+v*0.18)]*band*(0.93+0.07*skill);
  if(mistakeFor>0&&mistakeType===0)target*=1.12;   // brakes late
  if(Math.abs(alpha)>0.7)target=Math.min(target,9);
  target=Math.min(target,follow);
  const err=target-speed;
  input.throttle=clamp(err*0.6+0.25,0,1);
  input.brake=err<-1.2?clamp((-err-1.2)*0.35,0,1):0;
  if(input.brake>0)input.throttle=0;
  if(speed<1&&input.brake>0){input.brake=0;input.throttle=0.5}
  input.handbrake=false;

  // boost on straights
  let boost=(state.boost||0)>(state.boosting?0.02:0.3)&&Math.abs(steer)<0.25&&speed>10&&follow===Infinity;
  if(boost)for(let dist=0;dist<=60;dist+=6)if(profile[at(s+dist)]<speed+4){boost=false;break}
  input.boost=boost;
  if(boost){input.throttle=1;input.brake=0}

  // unstick: reverse with opposite lock
  if(reversing>0){
   reversing-=dt;
   input.throttle=0;input.brake=1;input.boost=false;steer=reverseSteer;
   if(reversing<=0||speed<-7)reversing=0;
  }else if(racing&&time>2.5){
   slowFor=v<1.5?slowFor+dt:0;
   if(slowFor>1.5){slowFor=0;reversing=1.4;reverseSteer=alpha>=0?-1:1}
  }
  input.steer=steer;
  return input;
 }
 return{think};
}
