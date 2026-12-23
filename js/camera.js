// Chase, far, cockpit and bonnet cameras with mouse look. See CONTRACT.md.
import * as THREE from 'three';
import {clamp,wrap,lerp,headingOf} from './geo.js';

const MODES=['chase','far','cockpit','bonnet'];
const BOOM={chase:{dist:6.2,height:2.5,look:1.1,ahead:2.5,fov:62},far:{dist:11,height:4.8,look:1,ahead:3,fov:58}};
const YAW_MAX=150*Math.PI/180,PITCH_MAX=35*Math.PI/180,SENS=0.0035;
const SEAT={x:0.35,y:1.15,z:0.1},BONNET={x:0,y:1.12,z:-0.75};

export function createCameraRig(camera,domElement,world){
 const hasWin=typeof window!=='undefined',hasDoc=typeof document!=='undefined';
 const calm=hasWin&&window.matchMedia?window.matchMedia('(prefers-reduced-motion: reduce)'):null;
 const offs=[],listen=(t,type,fn,cap)=>{if(!t||!t.addEventListener)return;t.addEventListener(type,fn,cap);offs.push(()=>t.removeEventListener(type,fn,cap))};
 const coarse=hasWin&&window.matchMedia?window.matchMedia('(pointer:coarse)'):null;
 let touched=false;
 if(hasWin)listen(window,'pointerdown',e=>{touched=e.pointerType==='touch'},true);
 const eye=new THREE.Vector3(),target=new THREE.Vector3(),carQ=new THREE.Quaternion(),lookQ=new THREE.Quaternion(),euler=new THREE.Euler(0,0,0,'YXZ');
 // critically damped springs: value and velocity
 const yaw={x:0,v:0},height={x:0,v:0},dist={x:0,v:0};
 const look={yaw:0,pitch:0,idle:9};
 let mode='chase',active=false,fresh=true,pitch=0,roll=0,shake=0,time=0,last=null,drag=null,px=0,py=0;

 function spring(s,goal,w,dt){
  const x=s.x-goal,e=Math.exp(-w*dt),t=(s.v+w*x)*dt;
  s.v=(s.v-w*t)*e;s.x=goal+(x+t)*e;
 }
 const locked=()=>hasDoc&&!!domElement&&document.pointerLockElement===domElement;
 const unlock=()=>{if(locked())document.exitPointerLock()};
 function turn(dx,dy){
  if(!dx&&!dy)return;
  look.yaw=clamp(look.yaw+dx*SENS,-YAW_MAX,YAW_MAX);
  look.pitch=clamp(look.pitch-dy*SENS,-PITCH_MAX,PITCH_MAX);
  look.idle=0;
 }
 // Desktop: a click locks the mouse to the middle; the view turns only while the right button is held. Touch: drag to look.
 let right=false;
 const lock=()=>{if(locked()||!domElement.requestPointerLock)return;try{const r=domElement.requestPointerLock();if(r&&r.catch)r.catch(()=>{})}catch{}};
 listen(domElement,'pointerdown',e=>{if(!active)return;
  if(e.pointerType==='touch'){drag=e.pointerId;px=e.clientX;py=e.clientY;return}
  if(e.button===2){right=true;px=e.clientX;py=e.clientY}
  lock()});
 listen(hasWin?window:domElement,'pointermove',e=>{
  if(!active)return;
  if(e.pointerType==='touch'){if(e.pointerId!==drag)return}else{
   if(right&&e.buttons!==undefined&&!(e.buttons&2))right=false;
   if(!right)return;
   if(locked()){turn(e.movementX||0,e.movementY||0);return}}
  const dx=e.clientX-px,dy=e.clientY-py;px=e.clientX;py=e.clientY;turn(dx,dy);
 });
 // mousedown/up cover pressing right while left is already held, which fires no new pointerdown
 listen(domElement,'mousedown',e=>{if(active&&e.button===2)right=true});
 listen(hasWin?window:domElement,'mouseup',e=>{if(e.button===2)right=false});
 const end=e=>{if(e.pointerId===drag)drag=null};
 listen(hasWin?window:domElement,'pointerup',end);
 listen(hasWin?window:domElement,'pointercancel',end);
 if(hasWin)listen(window,'blur',()=>{right=false;drag=null});
 listen(hasWin?window:domElement,'contextmenu',e=>{if(active)e.preventDefault()});
 if(hasWin)listen(window,'keydown',e=>{if(e.code==='Escape')unlock()});
 let oldTouchAction='';
 if(domElement&&domElement.style){oldTouchAction=domElement.style.touchAction;domElement.style.touchAction='none'}

 function lens(fov,near,dt){
  const f=fresh?fov:lerp(camera.fov,fov,1-Math.exp(-5*dt));
  if(Math.abs(f-camera.fov)>0.01||camera.near!==near){camera.fov=f;camera.near=near;camera.updateProjectionMatrix()}
 }

 function update(state,dt){
  last=state;
  dt=clamp(dt||0,0,0.1);time+=dt;look.idle+=dt;
  const speed=state.speed||0,v=Math.abs(speed),h=state.heading;
  const ground=world.heightAt(state.x,state.z),y=state.y||ground+0.09; // 0 until the first physics step
  if(!right&&drag===null){const k=Math.exp(-9*dt);look.yaw*=k;look.pitch*=k}
  if(state.hit>0&&!(calm&&calm.matches))shake=Math.min(1,Math.max(shake,0.2+state.hit));
  shake*=Math.exp(-7*dt);if(shake<0.005||(calm&&calm.matches))shake=0;
  const fast=clamp(v/45,0,1),boost=state.boosting?5:0;
  const boom=BOOM[mode];
  if(boom){
   // swing part of the way towards the direction of travel, so drifts show
   let goal=h;
   if(speed>4&&(state.vx||state.vz))goal=h+clamp(wrap(headingOf(state.vx,state.vz)-h),-1,1)*0.45;
   const back=boom.dist+fast*0.9;
   if(fresh){yaw.x=goal;height.x=y;dist.x=back;yaw.v=height.v=dist.v=0}
   else{spring(yaw,yaw.x+wrap(goal-yaw.x),7,dt);spring(height,y,14,dt);spring(dist,back,4,dt)}
   const a=yaw.x+look.yaw,fx=Math.sin(a),fz=-Math.cos(a);
   const ahead=boom.ahead*Math.max(0,Math.cos(look.yaw));
   const rise=boom.height-boom.look,len=Math.hypot(dist.x,rise),el=clamp(Math.atan2(rise,dist.x)-look.pitch,-0.15,1.2);
   const flat=Math.cos(el)*len;
   eye.set(state.x-fx*flat,height.x+boom.look+Math.sin(el)*len,state.z-fz*flat);
   target.set(state.x+fx*ahead,height.x+boom.look,state.z+fz*ahead);
  }else{
   const k=fresh?1:1-Math.exp(-10*dt);
   pitch+=((state.pitch||0)-pitch)*k;roll+=((state.roll||0)-roll)*k;
   carQ.setFromEuler(euler.set(pitch,-h,roll,'YXZ'));
   const seat=mode==='cockpit'?(state.spec&&state.spec.eye)||SEAT:BONNET;
   eye.set(seat.x,seat.y,seat.z).applyQuaternion(carQ);
   eye.x+=state.x;eye.y+=y;eye.z+=state.z;
  }
  if(shake){
   eye.x+=Math.sin(time*71)*shake*0.07;eye.y+=Math.sin(time*93+1)*shake*0.09;eye.z+=Math.sin(time*83+2)*shake*0.07;
  }
  eye.y=Math.max(eye.y,world.heightAt(eye.x,eye.z)+0.6);
  camera.position.copy(eye);
  if(boom){
   camera.lookAt(target);
   lens(boom.fov+fast*16+boost,0.3,dt);
  }else{
   lookQ.setFromEuler(euler.set(look.pitch,-look.yaw,0,'YXZ'));
   camera.quaternion.copy(carQ).multiply(lookQ);
   lens((mode==='cockpit'?72:70)+fast*10+boost,0.08,dt);
  }
  fresh=false;
 }

 const rig={
  update,
  get mode(){return mode},
  setMode(m){if(!MODES.includes(m)||m===mode)return;mode=m;fresh=true;look.yaw=look.pitch=0;if(last)update(last,0)},
  cycle(){rig.setMode(MODES[(MODES.indexOf(mode)+1)%MODES.length]);return mode},
  get active(){return active},
  set active(v){active=!!v;if(!active){drag=null;right=false;unlock()}else if(domElement&&!touched&&!coarse?.matches)lock()},
  snap(state){fresh=true;look.yaw=look.pitch=0;look.idle=9;shake=0;update(state,0)},
  dispose(){unlock();for(const off of offs)off();offs.length=0;if(domElement&&domElement.style)domElement.style.touchAction=oldTouchAction}
 };
 return rig;
}
