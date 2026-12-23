// Google Street View backdrop. Official Maps JavaScript API only; nothing is stored beyond this page's memory.
//
// Lead integration notes
//  - `container` sits BEHIND a transparent three.js canvas that has `pointer-events:none`. Keep the bottom `attributionInset`
//    pixels free of canvas and HUD (e.g. canvas clip-path: inset(0 0 28px 0)): the Google logo, copyright and report link live there.
//  - Google's terms forbid showing Street View and a non-Google map on the same screen: hide the OSM minimap in this mode.
//  - Each start-up creates TWO StreetViewPanorama objects (2 billable events) on the first start(); they are reused until dispose().
//  - Keep calling update() while `covered` is false, even after show(false): that is how it notices imagery has resumed.
//  - Overlay camera, every frame: position (hint.x, hint.y, hint.z), rotation.y = -hint.heading, camera.fov = hint.fov (vertical, degrees).
import {wrap,clamp,lerp} from './geo.js';

const STATION=10;          // metres between coverage look-ups
const MAX_OFF=15;          // ignore panoramas further than this from the route
const LOOKUPS=4;           // concurrent look-ups
const BACK=6;              // aim the camera this far behind the car
const FADE=0.28;           // cross-fade seconds
const SETTLE=0.25;         // grace for tiles to draw: the API has no "tiles loaded" event
const LOAD_LIMIT=5;        // give up on a panorama after this long
const SCENE=30;            // metres to the scenery the zoom easing is tuned for
const HFOV=90;             // horizontal field of view at rest (zoom 1)
const HEIGHT=2.5, RAD=Math.PI/180;
const LOAD_TIMEOUT=12000;
const MSG={
 key:'No Google Maps key found. Copy config.example.js to config.local.js and put your key in it.',
 auth:'Google rejected the Maps key. Check that the Maps JavaScript API is enabled, billing is on and the key allows this address, then reload the page.',
 offline:'Could not reach Google Maps. Check your internet connection and any ad blocker, then try again.',
 timeout:'Google Maps took too long to respond. Try again, or race in 3D.',
 disposed:'Street View was closed.'};

// ---- one script tag and one auth hook per page ----
let scriptPromise=null, authFailed=false, hooked=false;
const authListeners=new Set();
function hookAuth(){
 if(hooked)return;hooked=true;
 const prev=window.gm_authFailure;
 window.gm_authFailure=()=>{authFailed=true;for(const f of [...authListeners])f();if(typeof prev==='function')prev()};
}
function loadScript(key){
 if(window.google?.maps?.importLibrary)return Promise.resolve();
 if(scriptPromise)return scriptPromise;
 return scriptPromise=new Promise((res,rej)=>{
  const cb='__villageRacerMaps',el=document.createElement('script');
  window[cb]=()=>{delete window[cb];res()};
  el.async=true;
  el.onerror=()=>{el.remove();scriptPromise=null;rej(Error('offline'))};
  el.src='https://maps.googleapis.com/maps/api/js?key='+encodeURIComponent(key)+'&v=weekly&loading=async&libraries=streetView&callback='+cb;
  document.head.appendChild(el);
 });
}
const codeOf=e=>String(e?.code||'')+' '+String(e?.message||'');

export function createStreetView(container,{world,apiKey}={}){
 let lib=null,service=null,apiOK=false,disposed=false,shown=false,failure=null,loading=null;
 let circuit=null,gen=0,stations=[],route=[],active=0,pauseUntil=0,strikes=0,denied=false;
 let clock=0,loadAvg=0.8,panes=null,front=null,back=null,job=null,fade=-1,covered=false,aspect=16/9,wasFar=false,okSince=0,hold=1.5,shownAt=0,hintS=null;
 const bad=new Set();
 const hint={x:0,y:HEIGHT,z:0,heading:0,pitch:0,fov:60,height:HEIGHT};
 const stats={lookups:0,panoLoads:0,panoramasCreated:0};

 const wrapEl=document.createElement('div');
 wrapEl.className='streetview-layer';
 wrapEl.style.cssText='position:absolute;inset:0;overflow:hidden;visibility:hidden;background:#9fb3bf';
 // swallows mouse and touch over the picture, but leaves the attribution strip clickable
 const shield=document.createElement('div');
 shield.style.cssText='position:absolute;left:0;right:0;top:0;bottom:28px;z-index:5;touch-action:none';
 wrapEl.appendChild(shield);
 container.appendChild(wrapEl);
 // The panorama only reacts to keys while focused. Keep focus out, except on its attribution links.
 const isLink=t=>!!t?.closest?.('a,button');
 const onFocus=e=>{if(!isLink(e.target))e.target.blur?.()};
 const onKey=e=>{if(/^(Arrow|Key[WASD]|Page|Home|End|Equal|Minus)/.test(e.code||''))e.target.blur?.()};
 wrapEl.addEventListener('focusin',onFocus);
 wrapEl.addEventListener('keydown',onKey,true);
 const measure=()=>{const w=container.clientWidth,h=container.clientHeight;if(w>0&&h>0)aspect=w/h};
 measure();
 const ro=typeof ResizeObserver!=='undefined'?new ResizeObserver(measure):null;
 ro?.observe(container);

 const onAuth=()=>{failure=MSG.auth;apiOK=false;covered=false;denied=true};
 authListeners.add(onAuth);

 // ---- loading ----
 async function doLoad(){
  const key=String(apiKey||'').trim();
  if(!key||/^(your|paste|xxx)/i.test(key))return{ok:false,reason:MSG.key};
  if(authFailed)return{ok:false,reason:MSG.auth};
  if(typeof navigator!=='undefined'&&navigator.onLine===false)return{ok:false,reason:MSG.offline};
  hookAuth();
  let timer,authCb;
  const guard=new Promise((_,rej)=>{timer=setTimeout(()=>rej(Error('timeout')),LOAD_TIMEOUT);authCb=()=>rej(Error('auth'));authListeners.add(authCb)});
  const work=(async()=>{
   await loadScript(key);
   const L=await window.google.maps.importLibrary('streetView');
   const S=new L.StreetViewService();
   // free look-up that proves the key and connection work before any billable panorama exists
   try{await S.getPanorama({location:world.toLatLng(0,0),radius:50})}
   catch(e){const c=codeOf(e);if(/DENIED|ApiNotActivated|InvalidKey|not authorized/i.test(c))throw Error('auth');if(!/ZERO_RESULTS/.test(c))throw Error('offline')}
   return[L,S];
  })();
  work.catch(()=>{});
  try{
   const[L,S]=await Promise.race([work,guard]);
   if(disposed)return{ok:false,reason:MSG.disposed};
   if(authFailed)throw Error('auth');
   lib=L;service=S;apiOK=true;failure=null;denied=false;
   return{ok:true,reason:''};
  }catch(e){return{ok:false,reason:failure=MSG[e.message]||MSG.offline}}
  finally{clearTimeout(timer);authListeners.delete(authCb)}
 }
 function load(){
  if(disposed)return Promise.resolve({ok:false,reason:MSG.disposed});
  if(apiOK)return Promise.resolve({ok:true,reason:''});
  return loading||(loading=doLoad().finally(()=>{loading=null}));
 }

 // ---- panoramas: exactly two, created once ----
 function makePane(){
  const el=document.createElement('div');
  el.style.cssText='position:absolute;inset:0;opacity:0;pointer-events:none';
  wrapEl.insertBefore(el,shield);
  const p={el,entry:null,want:null,status:null,heading:1e9,zoom:-1,pov:{heading:0,pitch:0}};
  p.pano=new lib.StreetViewPanorama(el,{visible:true,pov:p.pov,zoom:1,disableDefaultUI:true,addressControl:false,linksControl:false,panControl:false,
   zoomControl:false,fullscreenControl:false,enableCloseButton:false,motionTracking:false,motionTrackingControl:false,clickToGo:false,scrollwheel:false,
   disableDoubleClickZoom:true,showRoadLabels:false});
  stats.panoramasCreated++;
  p.listener=p.pano.addListener('status_changed',()=>{if(p.want)p.status=p.pano.getStatus()});
  return p;
 }
 function layer(p,z,opacity,live){const s=p.el.style;s.zIndex=z;s.opacity=opacity;s.pointerEvents=live?'auto':'none'}

 // ---- coverage look-ups ----
 const signed=(a,b)=>{const L=circuit.length;let d=(a-b)%L;if(d>L/2)d-=L;else if(d<-L/2)d+=L;return d};
 function addPano(loc,s0){
  const ll=loc?.latLng,id=loc?.pano;if(!ll||!id||bad.has(id))return false;
  const p=world.fromLatLng(typeof ll.lat==='function'?ll.lat():ll.lat,typeof ll.lng==='function'?ll.lng():ll.lng);
  const r=circuit.project(p.x,p.z,s0);
  if(!r||r.dist>MAX_OFF)return false;
  if(route.some(e=>e.id===id&&Math.abs(signed(e.s,r.s))<40))return true;
  route.push({id,x:p.x,z:p.z,s:r.s});return true;
 }
 function lookup(st){
  const g=gen,c=circuit,p=c.at(st.s),S=lib.StreetViewSource,P=lib.StreetViewPreference;
  st.state=1;active++;stats.lookups++;
  // GOOGLE + OUTDOOR is an intersection: official outdoor imagery, so no user photospheres needing extra credit
  let q;try{q=Promise.resolve(service.getPanorama({location:world.toLatLng(p.x,p.z),radius:MAX_OFF,preference:P?.NEAREST??'nearest',sources:[S?.GOOGLE??'google',S?.OUTDOOR??'outdoor']}))}catch(e){q=Promise.reject(e)}
  q.then(r=>{if(g!==gen)return;strikes=0;st.state=2;addPano(r?.data?.location,st.s)},e=>{
   if(g!==gen)return;const code=codeOf(e);
   if(/ZERO_RESULTS/.test(code)){strikes=0;st.state=2;return}
   if(/DENIED/.test(code)){denied=true;failure=MSG.auth;return}
   strikes++;pauseUntil=clock+Math.min(20,0.5*2**strikes);st.state=++st.tries<4?0:2;
  }).finally(()=>{if(g===gen)active--});
 }
 function pump(s,speed){
  if(denied||clock<pauseUntil||active>=LOOKUPS)return;
  const n=stations.length,step=circuit.length/n,ahead=Math.min(n-1,Math.ceil(Math.max(120,speed*8)/step));
  const stride=speed>30?2:1,i0=Math.floor(s/step)-1;
  for(let k=0;k<=ahead&&active<LOOKUPS;k++){const i=((i0+k)%n+n)%n;if(i%stride===0&&stations[i].state===0)lookup(stations[i])}
 }

 function start(c){
  if(disposed||!apiOK||!c)return false;
  if(!panes){try{panes=[makePane(),makePane()]}catch(e){failure=MSG.offline;apiOK=false;return false}}
  if(c!==circuit){
   gen++;circuit=c;route=[];active=0;strikes=0;pauseUntil=0;bad.clear();
   const n=Math.max(1,Math.round(c.length/STATION));
   stations=Array.from({length:n},(_,i)=>({s:i*c.length/n,state:0,tries:0}));
  }
  for(const p of panes){layer(p,0,0,false);p.want=null}
  front=null;back=panes[0];job=null;fade=-1;covered=false;wasFar=false;hold=1.5;hintS=null;
  pump(0,0);
  return true;
 }

 // ---- choosing and stepping ----
 const stepTime=()=>Math.max(0.55,loadAvg+FADE);
 function choose(target,speed){
  const cur=front?.entry,reach=speed*stepTime();
  const d=cur?signed(target,cur.s):1e9;
  let best=null,bd=1e9;
  if(!cur||d<-12||d>Math.max(60,speed*3)){ // first picture, reset, reversing, or after a gap: nearest wins
   const want=Math.min(reach,speed*loadAvg);
   for(const e of route){const q=Math.abs(signed(e.s,target)-want);if(q<bd){bd=q;best=e}}
   if(best&&(bd>45||best===cur))best=null;
   return best&&{e:best,jump:true};
  }
  // the first one we can have loaded by the time we get there; that skips the ones in between at speed
  let next=null,nd=1e9;
  for(const e of route){
   const f=signed(e.s,cur.s);if(f<4||e.id===cur.id)continue;
   const q=signed(e.s,target);
   if(q>=reach*0.85){if(q<nd&&q<reach+45){nd=q;next=e}}
   else if(best===null||f>bd){bd=f;best=e}
  }
  if(next&&(!best||nd<reach+15))best=next;
  return best&&{e:best,jump:false};
 }
 function begin(pick){
  const p=back;
  job={e:pick.e,jump:pick.jump,t0:clock,readyAt:-1};
  if(p.entry&&p.entry.id===pick.e.id&&p.loaded){p.entry=pick.e;job.readyAt=clock;return}
  p.entry=pick.e;p.loaded=false;p.status=null;p.want=pick.e.id;stats.panoLoads++;
  p.pano.setPano(pick.e.id);
 }
 function pollJob(){
  if(job.readyAt>=0)return;
  const p=back,age=clock-job.t0;
  const st=p.status||(age>1.5&&p.pano.getPano?.()===job.e.id?p.pano.getStatus():null);
  if(st==='OK'){job.readyAt=clock+SETTLE;p.want=null;p.loaded=true;loadAvg=lerp(loadAvg,clamp(age+SETTLE,0.3,2.5),0.25)}
  else if(st||age>LOAD_LIMIT){ // broken or too slow: forget it and move on
   if(st)bad.add(job.e.id);
   else loadAvg=2.5;
   const id=job.e.id;route=route.filter(e=>e.id!==id);p.entry=null;p.want=null;job=null;
  }
 }
 /** horizontal field of view for a panorama `d` metres behind the target: narrowing it looks like driving forward */
 function hfovFor(d){
  const rest=Math.min(Math.tan(HFOV/2*RAD),Math.tan(37.5*RAD)*aspect); // tall screens: cap the vertical view at 75 degrees
  const m=SCENE/(SCENE-clamp(d,-6,12));
  return 2*Math.atan(rest/m)/RAD;
 }
 function aim(p,deg,target){
  const h=hfovFor(signed(target,p.entry.s)),zoom=Math.log2(180/h); // documented: field of view = 180 / 2^zoom
  p.h=h;
  if(Math.abs(wrap((deg-p.heading)*RAD))>0.0008){p.heading=deg;p.pov.heading=deg;p.pano.setPov(p.pov)}
  if(Math.abs(zoom-p.zoom)>0.004){p.zoom=zoom;p.pano.setZoom(zoom)}
 }
 const vfov=h=>2*Math.atan(Math.tan(h/2*RAD)/aspect)/RAD;

 function update(car,dt){
  if(disposed||!apiOK||!circuit||!panes)return;
  clock+=clamp(dt||0,0,0.25);
  let s=car.s;
  if(!Number.isFinite(s))s=circuit.project(car.x,car.z,hintS).s;
  hintS=s;
  const speed=Math.max(0,car.speed||0),target=s-BACK,deg=((car.heading/RAD)%360+360)%360;
  pump(s,speed);
  if(job)pollJob();
  if(!job){const pick=choose(target,speed);if(pick)begin(pick)}
  if(fade<0&&job&&job.readyAt>=0&&clock>=job.readyAt&&(job.jump||signed(target,job.e.s)>=-speed*FADE/2)){
   fade=0;layer(back,2,front?0:1,false);if(!front)fade=1;
  }
  if(fade>=0){
   fade=Math.min(1,fade+(dt||0)/FADE);back.el.style.opacity=fade;
   if(fade>=1){
    const old=front;front=back;back=old||panes[front===panes[0]?1:0];
    layer(front,1,1,true);layer(back,0,front&&old?1:0,false); // the hidden one keeps painting underneath
    fade=-1;job=null;
   }
  }
  if(front)aim(front,deg,target);
  if(job&&back.entry)aim(back,deg,target);
  // overlay camera
  hint.heading=car.heading;
  if(front){
   const a=front.entry,b=fade>=0?back.entry:null,k=b?fade:0;
   hint.x=b?lerp(a.x,b.x,k):a.x;hint.z=b?lerp(a.z,b.z,k):a.z;
   hint.fov=vfov(b?lerp(front.h,back.h,k):front.h);
  }else{const p=circuit.at(target);hint.x=p.x;hint.z=p.z;hint.fov=vfov(hfovFor(0))}
  hint.y=world.heightAt(hint.x,hint.z)+HEIGHT;
  // coverage, with a little hysteresis so the view does not flicker
  if(!front)covered=false;
  else{
   const d=signed(target,front.entry.s),lane=circuit.at(s),off=Math.hypot(car.x-lane.x,car.z-lane.z),lim=Math.max(90,speed*5);
   if(d>lim||d<-60||off>MAX_OFF*1.6){
    if(!wasFar){hold=clock-shownAt<8?Math.min(15,hold*2):1.5;wasFar=true}
    okSince=clock}
   else if(wasFar&&clock-okSince>hold){wasFar=false;shownAt=clock} // must stay good for a while, longer each time it fails quickly
   covered=!wasFar;
  }
 }

 function show(on){shown=!!on&&!disposed;wrapEl.style.visibility=shown?'visible':'hidden'}

 function dispose(){
  if(disposed)return;disposed=true;gen++;apiOK=false;covered=false;show(false);
  authListeners.delete(onAuth);ro?.disconnect();
  if(panes)for(const p of panes){p.listener?.remove?.();p.pano.setVisible(false)}
  panes=front=back=job=null;route=[];stations=[];
  wrapEl.removeEventListener('focusin',onFocus);wrapEl.removeEventListener('keydown',onKey,true);wrapEl.remove();
 }

 return{load,start,update,show,dispose,cameraHint:hint,stats,attributionInset:28,
  /** API loaded and key accepted. Turns false if Google rejects the key later; see `reason`. */
  get ready(){return apiOK&&!disposed},
  /** imagery for the car's current position is on display. False: use the 3D world. */
  get covered(){return covered},
  get reason(){return failure||''},
  get visible(){return shown}};
}
