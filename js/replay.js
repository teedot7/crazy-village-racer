// Replay recorder/player (20Hz, 8 cars, 3 minutes) and photo mode.
import * as THREE from 'three';
import {fwd,wrap,clamp,lerp} from './geo.js';

const HZ=20,STEP=1/HZ,CARS=8,FRAMES=180*HZ,F=10;
// per car: x,z,y,heading,pitch,roll,steer,speed,slip,flags
const ON_ROAD=1,BOOST=2,GRASS=4,HIT=8;

export function createReplay(){
 const buf=new Float32Array(FRAMES*CARS*F),times=new Float64Array(FRAMES),counts=new Uint8Array(FRAMES);
 let head=0,size=0,nextT=0,lastT=-1,playing=false,play=0,states_=null,camera_=null,fov0=0;
 let shot=-1,shotT=0,shotDur=0,side=1;
 const cam={x:0,y:0,z:0},pose={x:0,y:0,z:0,heading:0};

 const slot=i=>(head-size+i+FRAMES)%FRAMES; // i = 0 oldest
 const first=()=>times[slot(0)],last=()=>times[slot(size-1)];
 function clear(){stop();head=size=0;lastT=-1;nextT=0}
 function record(t,states){
  if(playing)return;
  if(t<lastT)clear();
  if(size&&t<nextT-1e-4)return;
  nextT=size&&t-nextT<STEP?nextT+STEP:t+STEP;lastT=t;
  const n=Math.min(states.length,CARS);times[head]=t;counts[head]=n;
  for(let c=0;c<n;c++){const s=states[c],o=(head*CARS+c)*F;
   buf[o]=s.x;buf[o+1]=s.z;buf[o+2]=s.y;buf[o+3]=s.heading;buf[o+4]=s.pitch;buf[o+5]=s.roll;buf[o+6]=s.steer;buf[o+7]=s.speed;buf[o+8]=s.slip;
   buf[o+9]=(s.onRoad?ON_ROAD:0)|(s.boosting?BOOST:0)|(s.surface==='grass'?GRASS:0)|(s.hit>0.2?HIT:0)}
  head=(head+1)%FRAMES;if(size<FRAMES)size++}

 // bracketing frames for time t, found by binary search
 let ia=0,ib=0,frac=0;
 function seek(t){let lo=0,hi=size-1;while(hi-lo>1){const m=(lo+hi)>>1;if(times[slot(m)]<=t)lo=m;else hi=m}
  ia=slot(lo);ib=slot(hi);const d=times[ib]-times[ia];frac=d>0?clamp((t-times[ia])/d,0,1):0}
 function apply(t,states){
  seek(t);const n=Math.min(states.length,counts[ia]);
  for(let c=0;c<n;c++){const a=(ia*CARS+c)*F,b=c<counts[ib]?(ib*CARS+c)*F:a,s=states[c];
   // no interpolation across a teleport (reset / respawn)
   const f=Math.abs(buf[b]-buf[a])+Math.abs(buf[b+1]-buf[a+1])>15?0:frac;
   s.x=lerp(buf[a],buf[b],f);s.z=lerp(buf[a+1],buf[b+1],f);s.y=lerp(buf[a+2],buf[b+2],f);
   s.heading=wrap(buf[a+3]+wrap(buf[b+3]-buf[a+3])*f);
   s.pitch=lerp(buf[a+4],buf[b+4],f);s.roll=lerp(buf[a+5],buf[b+5],f);s.steer=lerp(buf[a+6],buf[b+6],f);
   s.speed=lerp(buf[a+7],buf[b+7],f);s.slip=lerp(buf[a+8],buf[b+8],f);
   const g=buf[a+9];s.onRoad=!!(g&ON_ROAD);s.boosting=!!(g&BOOST);s.surface=g&GRASS?'grass':'road';s.hit=0;
   s.vx=Math.sin(s.heading)*s.speed;s.vz=-Math.cos(s.heading)*s.speed}}

 function peek(t){seek(t);const a=ia*CARS*F,b=ib*CARS*F;pose.x=lerp(buf[a],buf[b],frac);pose.z=lerp(buf[a+1],buf[b+1],frac);pose.y=lerp(buf[a+2],buf[b+2],frac);pose.heading=buf[a+3]}
 function lens(camera,v){if(Math.abs(camera.fov-v)>0.05){camera.fov=v;camera.updateProjectionMatrix()}}
 function newShot(car){
  shot=(shot+1)%3;shotT=0;shotDur=3.5+Math.random()*3;side=Math.random()<0.5?-1:1;
  const f=fwd(car.heading);
  if(shot===0){ // trackside: stand beside where the car will be in two seconds
   peek(Math.min(last(),play+2));const g=fwd(pose.heading);cam.x=pose.x-g.z*7*side;cam.z=pose.z+g.x*7*side;cam.y=pose.y+1.6+Math.random()*2}
  else if(shot===1){cam.x=car.x-f.x*8;cam.z=car.z-f.z*8;cam.y=car.y+2.6}
  else{cam.x=car.x+f.x*35-f.z*14*side;cam.z=car.z+f.z*35+f.x*14*side;cam.y=car.y+14}}
 function direct(dt,car,camera,world){
  shotT+=dt;
  if(shot<0||shotT>shotDur||Math.hypot(car.x-cam.x,car.z-cam.z)>110)newShot(car);
  const f=fwd(car.heading);
  if(shot===1){const k=1-Math.exp(-4*dt),x=car.x-f.x*7-f.z*2.5*side,z=car.z-f.z*7+f.x*2.5*side;
   cam.x+=(x-cam.x)*k;cam.z+=(z-cam.z)*k;cam.y+=(car.y+2.4-cam.y)*k}
  else if(shot===2){cam.x+=f.x*4*dt;cam.z+=f.z*4*dt;cam.y-=dt*1.2}
  cam.y=Math.max(cam.y,world.heightAt(cam.x,cam.z)+1);
  camera.position.set(cam.x,cam.y,cam.z);camera.lookAt(car.x,car.y+0.8,car.z);
  const d=Math.hypot(car.x-cam.x,car.z-cam.z,car.y-cam.y);
  lens(camera,shot===0?clamp(700/(d+4),22,60):shot===1?62:45)}

 function start(){if(size<2)return false;playing=true;play=first();shot=-1;states_=camera_=null;return true}
 function stop(){
  if(!playing)return;playing=false;
  if(states_&&size)apply(last(),states_); // put cars back where recording ended
  if(camera_)lens(camera_,fov0);
  states_=camera_=null}
 function update(dt,states,camera,world){
  if(!playing)return false;
  if(!camera_){camera_=camera;fov0=camera.fov}
  states_=states;
  play+=dt;if(play>last()){play=first();shot=-1}
  apply(play,states);
  if(states.length)direct(dt,states[0],camera,world);
  return true}

 return{record,clear,start,stop,update,get playing(){return playing},get length(){return size>1?last()-first():0},get time(){return size>1&&playing?play-first():0}};
}

const CSS=`body.hide-ui *{visibility:hidden!important}
body.hide-ui .vr-photo-canvas,body.hide-ui .vr-photo,body.hide-ui .vr-photo *{visibility:visible!important}
.vr-photo{position:fixed;top:10px;right:10px;z-index:50;display:flex;gap:6px;align-items:center;font:600 13px system-ui,sans-serif;color:#fff;text-shadow:0 1px 3px #000}
.vr-photo button{font:inherit;color:#fff;background:rgba(20,24,16,.65);border:1px solid rgba(255,255,255,.35);border-radius:8px;padding:8px 14px;cursor:pointer}
body.touch .vr-photo{top:calc(10px + env(safe-area-inset-top));right:calc(10px + env(safe-area-inset-right));left:calc(10px + env(safe-area-inset-left));justify-content:flex-end;flex-wrap:wrap;pointer-events:none;-webkit-user-select:none;user-select:none}
body.touch .vr-photo button{pointer-events:auto;min-width:64px;min-height:44px;touch-action:manipulation}`;
const MOVE=['KeyW','KeyA','KeyS','KeyD','KeyQ','KeyE','ShiftLeft','ShiftRight','ArrowUp','ArrowDown','ArrowLeft','ArrowRight'];

export function createPhotoMode(camera,dom,renderer){
 const keys=new Set(),ptr=new Map(),off=[],subs={exit:[]};
 const pos0=new THREE.Vector3(),quat0=new THREE.Quaternion(),v=new THREE.Vector3(),euler=new THREE.Euler(0,0,0,'YXZ');
 let active=false,fov0=0,bar=null,scene=null,render0=null,hook=null,touch0='';
 const listen=(t,n,f,o)=>{t.addEventListener(n,f,o);off.push(()=>t.removeEventListener(n,f,o))};
 const setFov=f=>{camera.fov=clamp(f,12,100);camera.updateProjectionMatrix()};
 const look=()=>camera.quaternion.setFromEuler(euler);
 const dolly=(x,y,z)=>{v.set(x,y,z).applyQuaternion(camera.quaternion);camera.position.add(v)};
 function down(e){ptr.set(e.pointerId,{x:e.clientX,y:e.clientY});dom.setPointerCapture?.(e.pointerId)}
 function up(e){ptr.delete(e.pointerId)}
 function move(e){
  const p=ptr.get(e.pointerId);if(!p)return;
  const dx=e.clientX-p.x,dy=e.clientY-p.y;
  if(ptr.size===1){const k=0.004*camera.fov/60;euler.y+=dx*k;euler.x=clamp(euler.x+dy*k,-1.5,1.5);look()}
  else{let q=null;for(const [id,o] of ptr)if(id!==e.pointerId){q=o;break}
   const pinch=Math.hypot(e.clientX-q.x,e.clientY-q.y)-Math.hypot(p.x-q.x,p.y-q.y);
   dolly(-dx*0.01,dy*0.01,-pinch*0.04)}
  p.x=e.clientX;p.y=e.clientY}
 function keydown(e){
  if(MOVE.includes(e.code)){keys.add(e.code);e.preventDefault?.()}
  else if(!e.repeat&&(e.code==='Enter'||e.code==='Space'||e.code==='KeyF')){e.preventDefault?.();snap()}}

 /** optional sceneArg; otherwise the scene last rendered with this camera is used */
 function enter(state,sceneArg){
  if(active)return;active=true;scene=sceneArg||scene;
  pos0.copy(camera.position);quat0.copy(camera.quaternion);fov0=camera.fov;
  if(state){const f=fwd(state.heading);camera.position.set(state.x-f.x*6-f.z*3,(state.y||0)+2.2,state.z-f.z*6+f.x*3);camera.lookAt(state.x,(state.y||0)+0.8,state.z)}
  euler.setFromQuaternion(camera.quaternion,'YXZ');euler.z=0;look();
  if(renderer?.render){render0=renderer.render;hook=function(s,c){if(c===camera)scene=s;return render0.call(this,s,c)};renderer.render=hook}
  const doc=globalThis.document;
  if(doc){
   if(!doc.getElementById('vr-photo-css')){const s=doc.createElement('style');s.id='vr-photo-css';s.textContent=CSS;doc.head.appendChild(s)}
   bar=doc.createElement('div');bar.className='vr-photo';
   const label=doc.createElement('span');label.textContent=doc.body.classList.contains('touch')?'Drag to look, two fingers to move':'Drag to look · WASD QE to fly · wheel zoom';
   const shoot=doc.createElement('button');shoot.textContent='Snap';shoot.onclick=()=>snap();
   const quit=doc.createElement('button');quit.textContent='Done';quit.onclick=()=>exit();
   bar.append(label,shoot,quit);doc.body.appendChild(bar);
   doc.body.classList.add('hide-ui');renderer?.domElement?.classList.add('vr-photo-canvas')}
  if(dom.style){touch0=dom.style.touchAction;dom.style.touchAction='none'}
  const win=globalThis.window||globalThis;
  listen(dom,'pointerdown',down);listen(dom,'pointermove',move);listen(dom,'pointerup',up);listen(dom,'pointercancel',up);
  listen(dom,'wheel',e=>{e.preventDefault();setFov(camera.fov+Math.sign(e.deltaY)*3)},{passive:false});
  if(win.addEventListener){listen(win,'keydown',keydown);listen(win,'keyup',e=>keys.delete(e.code));listen(win,'blur',()=>{keys.clear();ptr.clear()})}}
 function exit(){
  if(!active)return;active=false;
  for(const f of off)f();off.length=0;keys.clear();ptr.clear();
  if(render0){if(renderer.render===hook)renderer.render=render0;render0=hook=null}
  bar?.remove();bar=null;
  globalThis.document?.body.classList.remove('hide-ui');renderer?.domElement?.classList.remove('vr-photo-canvas');
  if(dom.style)dom.style.touchAction=touch0;
  camera.position.copy(pos0);camera.quaternion.copy(quat0);setFov(fov0);
  for(const f of subs.exit)f()}
 function update(dt){
  if(!active)return;
  const sp=(keys.has('ShiftLeft')||keys.has('ShiftRight')?24:7)*dt,k=(a,b)=>keys.has(a)||keys.has(b)?1:0;
  const x=k('KeyD','ArrowRight')-k('KeyA','ArrowLeft'),z=k('KeyS','ArrowDown')-k('KeyW','ArrowUp'),y=k('KeyE')-k('KeyQ');
  if(x||z)dolly(x*sp,0,z*sp);
  camera.position.y+=y*sp}
 /** render one frame and download it; call from a key press or button */
 function snap(){
  const canvas=renderer?.domElement;if(!canvas)return false;
  if(scene)renderer.render(scene,camera);
  canvas.toBlob(blob=>{if(!blob)return;const url=URL.createObjectURL(blob),a=globalThis.document.createElement('a');
   a.href=url;a.download=`crazy-village-racer-${new Date().toISOString().slice(0,19).replace(/:/g,'-')}.png`;a.click();setTimeout(()=>URL.revokeObjectURL(url),2000)},'image/png');
  return true}

 return{enter,exit,update,snap,on(type,fn){subs[type]?.push(fn)},get active(){return active}};
}
