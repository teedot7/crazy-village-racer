// Ties every module together: loading, sessions (race / time trial / free roam), the frame loop and menus.
import * as THREE from 'three';
import {firstTier} from './early.js';
import {openWorld,wrap,clamp} from './geo.js';
import {rest,hurry} from './pace.js';
import {dismiss} from './painting.js';
import {Router,registerTracks,saveCustom,deleteCustom} from './tracks.js';
import {createGround} from './ground.js';
import {createBuildings} from './buildings.js';
import {createNature} from './nature.js';
import {createSky} from './sky.js';
import {CAR_TYPES,createCarModel} from './carmodel.js';
import {EXTRA_CAR_TYPES,createExtraCarModel,PHYS} from './cars-extra.js';
import {ColliderGrid,createCarState,stepCar,resolveCarPairs} from './physics-sim.js';
import {createBounds} from './bounds.js';
import {createDriver} from './ai-sim.js';
import {BOT_LEVELS,rivalName} from './bots.js';
import {createRace,gridSlot,resetPose,getRecords,deleteRecords} from './race.js';
import {createInput} from './input.js';
import {createCameraRig} from './camera.js';
import {createAudio} from './audio.js';
import {createEffects} from './effects.js';
import {createUI} from './ui.js';
import {createEditor} from './editor.js';
import {createGarages,createGarageUI} from './garage.js';
import {createCareer} from './career.js';
import {createTraffic} from './traffic.js';
import {createShowoff} from './showoff.js';
import {createReplay,createPhotoMode} from './replay.js';
import {createGfx} from './gfx.js';
import {createFuel} from './fuel.js';
import {pickTier} from './quality.js';

const CARS=[...CAR_TYPES,...EXTRA_CAR_TYPES].map(c=>({...c,phys:{...PHYS[c.id],...c.phys}}));
const extraIds=new Set(EXTRA_CAR_TYPES.map(c=>c.id));
const PAINT=['#1d4e89','#f2c200','#1f5c3a','#e4701e','#6b3f8f','#f4eedc','#1b1b1b','#c4161c'];
const makeModel=o=>(extraIds.has(o.type)?createExtraCarModel:createCarModel)(o);
const $=id=>document.getElementById(id),uiRoot=$('ui'),host=$('game');
const IDLE={throttle:0,brake:0,steer:0,handbrake:false,boost:false};
const PARK={throttle:0,brake:0,steer:0,handbrake:true,boost:false};

function disposeTree(root){root.removeFromParent();root.traverse(o=>{o.geometry?.dispose();for(const m of[].concat(o.material||[])){m.map?.dispose();m.dispose()}})}

async function boot(){
 const plainInterior=()=>({group:new THREE.Group(),eye:{x:.35,y:1.15,z:.1},update(){},setNight(){},mirrors:[],dispose(){}});
 let createInterior=plainInterior;
 const{world,land}=await openWorld(),router=new Router(world);
 registerTracks(world,router);
 const mapsKey=(window.VILLAGE_RACER?.googleMapsApiKey||'').trim();
 // The first time a key is present, make real Street View the default view.
 try{if(mapsKey&&!localStorage.getItem('villageRacer.streetDefault')){const s=JSON.parse(localStorage.getItem('villageRacer.ui'))||{};s.view='streetview';localStorage.setItem('villageRacer.ui',JSON.stringify(s));localStorage.setItem('villageRacer.streetDefault','1')}}catch{}
 const ui=createUI(uiRoot,{world,carTypes:CARS,getRecords});
 const audio=createAudio(),input=createInput(document.body);input.active=false;ui.setTouch?.(input.touch);
 addEventListener('pointerdown',()=>{audio.resume();if(!start.music){start.music=true;let on=true;try{const s=JSON.parse(localStorage.getItem('villageRacer.ui'));if(s){on=s.music!==false;audio.setMuted(!!s.muted)}}catch{}audio.music(on)}},{once:true});
 // The menu comes first and the village is built behind it. A button that needs the village is remembered, and pressed again once it stands.
 let ready=false,held=null,progress=0,doing='';
 const menu=()=>ui.showMenu({circuits:world.circuits,cars:CARS,settings:{},hasMapsKey:!!mapsKey});
 for(const type of['start','career','editor','editTrack','deleteTrack'])ui.on(type,v=>{if(ready)return;if(type==='start')immersive();held=[type,v];hurry(true);ui.setBuild(1);ui.setLoading(progress,doing)});
 const step=async(p,t)=>{progress=p;doing=t;if(held)ui.setLoading(p,t);else ui.setBuild(p);await rest()};
 menu();document.getElementById('splash')?.remove();
 const cabins=import('./interiors.js').then(m=>{createInterior=m.createInterior},e=>console.warn('No detailed interiors',e));
 await new Promise(ok=>{requestAnimationFrame(()=>setTimeout(ok));setTimeout(ok,300)}); // let the menu be drawn
 await step(.05,'Unrolling the map');await land;await step(.1,'Unrolling the map');
 const renderer=new THREE.WebGLRenderer({antialias:true,alpha:true,powerPreference:'high-performance'});
 renderer.debug.checkShaderErrors=/^(localhost|127\.0\.0\.1)$/.test(location.hostname); // reading shader logs stalls phones
 host.appendChild(renderer.domElement);
 const scene=new THREE.Scene(),camera=new THREE.PerspectiveCamera(62,1,.3,3500);
 camera.rotation.order='YXZ';scene.add(camera);
 const gfx=createGfx(renderer,scene,camera);
 const sky=createSky(scene,renderer),rainMesh=scene.getObjectByName('rain');
 const scenery=new THREE.Group();scene.add(scenery);
 // the ground waits for its textures to be painted, so the houses go up in the meantime
 const laying=createGround(world,world.circuits[0]);laying.catch(()=>{}); // awaited below
 await step(.15,'Opening garages');const garages=createGarages(world);world._garageList=garages.list; // houses and hedges keep clear of these
 await step(.2,'Building cottages');const buildings=await createBuildings(world,{skip:firstTier.wallSkip});scenery.add(buildings.group,garages.group);
 await step(.5,'Filling the pumps');
 const fuel=createFuel(uiRoot,world,garages);scenery.add(fuel.group);world._pumps=fuel.pumps; // plants keep clear of these
 await step(.55,'Growing hedges');const nature=await createNature(world,world.circuits[0]);scenery.add(nature.group);
 await step(.8,'Laying tarmac');const ground=await laying;scenery.add(ground.group);dismiss();
 await step(.85,'Waking the neighbours');
 let fHeld=false;addEventListener('keydown',e=>{if(e.code==='KeyF'&&!/^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName))fHeld=true});addEventListener('keyup',e=>{if(e.code==='KeyF')fHeld=false});addEventListener('blur',()=>{fHeld=false});
 const traffic=createTraffic(world);scenery.add(traffic.group);
 const effects=createEffects(scene,world);await rest();
 const rig=createCameraRig(camera,renderer.domElement,world);
 const editor=createEditor(uiRoot,{world,router}),garageUI=createGarageUI(uiRoot,{carTypes:CARS});
 const career=createCareer(uiRoot,{world,carTypes:CARS,botLevels:BOT_LEVELS});
 await rest();
 const showoff=createShowoff(uiRoot,scenery,world),replay=createReplay(),photo=createPhotoMode(camera,renderer.domElement,renderer);
 await rest();
 const bounds=createBounds(world,[...garages.list,...fuel.pumps]);
 let sv=null;
 const allColliders=[...buildings.colliders,...nature.colliders];
 let street=false,tier=null,ratio=1,sharpest=1,ceiling=1,sized='';
 // An upright phone would see only a slit of road: widen the lens as the matrix is built, leaving camera.fov to whoever set it.
 const project=camera.updateProjectionMatrix.bind(camera);
 camera.updateProjectionMatrix=()=>{const fov=camera.fov;if(input.touch&&!street&&camera.aspect<1)camera.fov=2*Math.atan(Math.tan(fov*Math.PI/360)*Math.min(1.6,camera.aspect**-.6))*180/Math.PI;project();camera.fov=fov};

 let S=null,paused=false,phase='menu',acc=0,garageLatch=false,lastCfg=null,menuT=0,frame=0,distance=0,visited=new Set();
 const mirrorRT=new THREE.WebGLRenderTarget(512,170),mirrorCam=new THREE.PerspectiveCamera(28,3,.5,600);
 mirrorRT.texture.wrapS=THREE.RepeatWrapping;mirrorRT.texture.repeat.x=-1;mirrorRT.texture.offset.x=1;
 const mirrorMat=new THREE.MeshBasicMaterial({map:mirrorRT.texture,toneMapped:false});

 // Sizes come from the page, not innerWidth, which iOS reports late after a rotation.
 function resize(){const w=host.clientWidth||innerWidth,h=host.clientHeight||innerHeight,pr=renderer.getPixelRatio(),size=w+' '+h+' '+pr;if(size===sized)return;sized=size;
  renderer.setSize(w,h,false);camera.aspect=w/h;camera.updateProjectionMatrix();gfx.resize(w,h,pr)}
 addEventListener('resize',resize);visualViewport?.addEventListener('resize',resize);addEventListener('orientationchange',()=>{for(const ms of[100,500])setTimeout(resize,ms)});
 if(window.ResizeObserver)new ResizeObserver(resize).observe(host);

 function applyTier(t){if(t===tier)return;tier=t;ratio=sharpest=ceiling=Math.min(devicePixelRatio,t.maxRatio);
  gfx.setQuality(t.post);sky.setQuality(t);ground.setQuality(t);nature.setQuality(t);buildings.setQuality?.(t);effects.setDensity(t.particles);
  // drawn directly, nothing tone maps the mirror's picture later, so its material has to
  mirrorRT.setSize(t.mirrorW,t.mirrorH);mirrorMat.toneMapped=t.post==='low';mirrorMat.needsUpdate=true;
  camera.far=t.far;camera.updateProjectionMatrix();renderer.setPixelRatio(ratio);resize()}
 function savedOptions(){if(ui.options)return ui.options;try{return JSON.parse(localStorage.getItem('villageRacer.ui'))||{}}catch{return{}}}
 function applyOptions(){const o=savedOptions();input.setOptions?.({steer:o.steer,autoGo:o.autoGo});applyTier(pickTier(o.quality))}
 applyOptions();
 function touched(){ui.setTouch?.(input.touch);camera.updateProjectionMatrix()}
 input.on('touch',touched);touched();

 /** Phones: fill the screen and turn it sideways. Must run inside the tap that starts a drive; iPhone Safari allows neither. */
 function immersive(){if(!input.touch)return;try{const d=document.documentElement,full=d.requestFullscreen||d.webkitRequestFullscreen;
   const turn=()=>{try{screen.orientation?.lock?.('landscape')?.catch(()=>{})}catch{}};
   if(document.fullscreenElement||document.webkitFullscreenElement||!full)return turn();
   const p=full.call(d,{navigationUI:'hide'});p?.then?p.then(turn,()=>{}):turn()}catch{}}
 // Keep the screen on while driving. The browser drops the lock when the page is hidden, so it is asked for again here.
 let wake=null,waking=false;
 async function keepAwake(){const want=input.touch&&!document.hidden&&(phase==='drive'&&!paused||phase==='replay');
  if(waking||want===!!wake||!navigator.wakeLock)return;waking=true;
  try{if(want){const w=await navigator.wakeLock.request('screen');w.addEventListener('release',()=>{if(wake===w)wake=null});wake=w}else{const w=wake;wake=null;await w.release()}}catch{}
  waking=false}

 function gridFor(circuit){
  // Keep the racing corridor and garage entrances clear, including on custom tracks along bridleways.
  const cell=12,near=new Map(),k=(x,z)=>Math.floor(x/cell)+','+Math.floor(z/cell);
  for(const p of circuit.pts)for(let i=-1;i<2;i++)for(let j=-1;j<2;j++){const q=k(p[0]+i*cell,p[1]+j*cell);let a=near.get(q);if(!a)near.set(q,a=[]);a.push(p)}
  return new ColliderGrid(allColliders.filter(c=>{const m=circuit.width/2+.7+c.r,a=near.get(k(c.x,c.z));
   if(a)for(const p of a)if((p[0]-c.x)**2+(p[1]-c.z)**2<m*m)return false;
   for(const g of garages.list)if(Math.hypot(g.x-c.x,g.z-c.z)<g.r+4)return false;
   for(const g of fuel.clearance)if(Math.hypot(g.x-c.x,g.z-c.z)<g.r+c.r)return false;return true}))}
 const typeOf=id=>CARS.find(c=>c.id===id)||CARS[0];

 function addCar(c){c.model=makeModel({type:c.type,color:c.color,number:c.number,player:c.isPlayer});c.model.group.rotation.order='YXZ';scene.add(c.model.group);return c}
 function fitInterior(){if(S.interior){S.interior.group.removeFromParent();S.interior.dispose()}
  const p=S.player;try{S.interior=createInterior(p.state.spec)}catch(e){console.error('Interior failed',e);S.interior=plainInterior()}p.state.spec.eye=S.interior.eye;S.cabin=new THREE.Vector2();scene.add(S.interior.group);S.interior.group.rotation.order='YXZ';
  for(const m of S.interior.mirrors)m.mesh.material=mirrorMat}
 function endSession(){if(!S)return;for(const c of S.cars)disposeTree(c.model.group);if(S.ghost)disposeTree(S.ghost.group);if(S.interior){S.interior.group.removeFromParent();S.interior.dispose()}
  replay.stop();replay.clear();input.showStop?.(false);effects.clear();traffic.reset();showoff.reset();showoff.setActive(false);S=null}

 async function start(cfg){
  immersive();audio.resume();endSession();lastCfg=cfg;
  const circuit=world.circuits.find(c=>c.id===cfg.circuitId)||world.circuits[0];
  ground.setCircuit(circuit);bounds.setCircuit(circuit);sky.setTime(cfg.time||'sunset');sky.setWeather(cfg.weather||'clear');
  const night=cfg.time==='night';buildings.setNight?.(night);garages.setNight?.(night);fuel.setNight(night);traffic.setNight?.(night);
  const level=BOT_LEVELS.find(b=>b.id===cfg.levelId)||BOT_LEVELS[2],me=typeOf(cfg.carId),cars=[];
  const free=cfg.mode==='free',rivals=cfg.mode==='race'?clamp(cfg.rivals|0,0,7):0;
  const pool=CARS.filter(c=>c.topSpeed>me.topSpeed*.8&&c.topSpeed<me.topSpeed*1.2);
  for(let i=0;i<=rivals;i++){const isPlayer=i===rivals,t=isPlayer?me:pool[(i*5+3)%pool.length],pose=gridSlot(circuit,i);
   const spec=isPlayer?{...t}:{...t,topSpeed:me.topSpeed*.5*level.topSpeedMul+t.topSpeed*.5*level.topSpeedMul,accel:t.accel*level.accelMul};
   const state=createCarState(pose.x,pose.z,pose.heading,spec);
   cars.push(addCar({id:'c'+i,name:isPlayer?'You':rivalName(i),type:t.id,color:isPlayer?cfg.color:PAINT[i%PAINT.length],number:isPlayer?1:i+2,isPlayer,state,
    driver:isPlayer?null:createDriver(state,circuit,{skill:level.skill,lane:i%2?1.6:-1.6,seed:i*31+7})}))}
  S={cfg,circuit,level,cars,player:cars[rivals],free,race:null,env:{world,circuit,colliders:gridFor(circuit),wet:0,others:cars.map(c=>c.state)},states:cars.map(c=>c.state),t:0,done:false,ai:{cars:null,playerS:0,raceTime:0,rubber:level.rubber}};
  S.ai.cars=S.states;
  for(const c of cars){c.model.setHeadlights(night||cfg.weather==='fog');stepCar(c.state,PARK,.001,S.env)}
  if(!free){const r=S.race=createRace({circuit,laps:cfg.laps,cars,mode:cfg.mode});
   r.on('count',n=>{ui.showCount(n);audio.play(n?'count':'go')});
   r.on('lap',(e,t)=>{if(e.isPlayer){audio.play('lap');ui.toast('Lap '+fmt(t))}});
   r.on('cut',e=>{if(e.isPlayer)ui.toast(input.touch?'You cut the course. Pause and reset the car to go back.':'You cut the course. Press R to go back.')});
   r.on('position',(e,old)=>{if(e.isPlayer&&r.phase==='racing'&&e.position<old)ui.toast('Up to P'+e.position)});
   r.on('end',finish)}
  if(cfg.mode==='time'){const g=makeModel({type:me.id,color:'#ffffff',number:0});g.group.traverse(o=>{if(o.isMesh){o.material=new THREE.MeshBasicMaterial({color:0xbfe8ff,transparent:true,opacity:.28,depthWrite:false});o.castShadow=false}});g.group.visible=false;scene.add(g.group);S.ghost=g}
  ui.setPlaces(free?garages.list.map(g=>g.name):null);if(free)putAt(garages.list[0]);
  effects.setLight(cfg.time==='night'?.13:cfg.time==='sunset'?.6:1);fitInterior();showoff.reset();showoff.setActive(true);traffic.setCount(free?12:0);
  ui.hideMenu();ui.showHUD(true);ui.setMode(cfg.view);setPaused(false);phase='drive';garageLatch=false;distance=0;visited=new Set();rig.snap(S.player.state);
  if(free)ui.toast('Free drive: go anywhere. '+(input.touch?'Pause':'Press Esc')+' to jump to a place.');
  if(cfg.view==='streetview')await openStreet();else closeStreet()}

 const fmt=t=>{const m=Math.floor(t/60),s=t-m*60;return m+':'+(s<10?'0':'')+s.toFixed(2)};

 async function openStreet(){
  if(!sv){const m=await import('./streetview.js');sv||=m.createStreetView($('sv'),{world,apiKey:mapsKey})}
  if(!sv.ready){const r=await sv.load();if(!r.ok){ui.toast(r.reason);S&&(S.cfg.view='3d');ui.setMode('3d');return}}
  if(!S)return;S.cfg.view='streetview';ui.setMode('streetview');sv.start(S.circuit)}
 function closeStreet(){sv?.show(false);if(S)S.cfg.view='3d';ui.setMode('3d');setStreet(false)}
 const skyBits=scene.children.filter(o=>!o.isLight&&o!==scenery&&o!==camera&&o.isMesh);
 function setStreet(on){if(on===street)return;street=on;document.body.classList.toggle('street',on);scenery.visible=!on;for(const m of skyBits)m.visible=!on;scene.background=null;renderer.setClearColor(0,on?0:1);camera.updateProjectionMatrix();sv?.show(on)}
 renderer.setClearColor(0,1);

 function setPaused(on){paused=on;input.active=rig.active=!on}
 function toMenu(){setStreet(false);sv?.show(false);if(photo.active)photo.exit();document.body.classList.remove('photo');endSession();phase='menu';paused=false;input.active=rig.active=false;ui.showHUD(false);ui.showPause(false);
  menu()}

 function finish(){if(!S||S.done)return;S.done=true;const r=S.race,p=r.standings.find(e=>e.isPlayer);audio.play('finish');
  const cfg=S.cfg,out=career.raceFinished({circuitId:S.circuit.id,mode:cfg.mode,position:p.position,total:S.cars.length,time:p.finishTime,bestLap:p.bestLap,carId:S.player.type,levelId:S.level.id,eventId:cfg.eventId})||{};
  if(out.coins)ui.toast('+'+out.coins+' coins');for(const a of out.achievements||[])ui.toast('Achievement: '+(a.name||a));
  const rec=getRecords(S.circuit.id)?.[cfg.mode]?.bestLap,ses=S;
  setTimeout(()=>{if(S!==ses)return;input.active=rig.active=false;phase='results';ui.showResults({mode:cfg.mode,rows:r.standings.map(e=>({position:e.position,name:e.name,time:e.finishTime,bestLap:e.bestLap,isPlayer:e.isPlayer})),bestLap:p.bestLap,record:p.bestLap&&rec&&p.bestLap<=rec+1e-6})},1800)}

 /** Puts the car on the road beside a garage, pointing along it. */
 function putAt(g){const st=S.player.state,n=world.nearestRoad(g.x,g.z,r=>r.width>=3&&!/way$|path|steps/.test(r.kind)||r.kind==='service')||g,q=n.road?.pts;let h=0,best=1e9;
  if(q)for(let i=1;i<q.length;i++){const a=q[i-1],b=q[i],d=Math.abs(Math.hypot(n.x-a[0],n.z-a[1])+Math.hypot(n.x-b[0],n.z-b[1])-Math.hypot(b[0]-a[0],b[1]-a[1]));if(d<best){best=d;h=Math.atan2(b[0]-a[0],a[1]-b[1])}}
  Object.assign(st,{x:n.x,z:n.z,y:world.heightAt(n.x,n.z)+.09,heading:h,vx:0,vz:0,speed:0,yawRate:0,slip:0});garageLatch=true}
 ui.on('goto',i=>{if(S?.free&&garages.list[i]){putAt(garages.list[i]);rig.snap(S.player.state)}});
 function resetPlayer(){if(!S||phase!=='drive'||S.race?.phase==='countdown')return;const st=S.player.state;
  if(S.race)resetPose(S.race.entry(S.player.id),S.circuit);
  else{const n=world.nearestRoad(st.x,st.z,r=>r.width>=3),c=S.circuit.project(st.x,st.z);let x,z,h=st.heading;
   if(n){x=n.x;z=n.z}else{const p=S.circuit.at(c.s);x=p.x;z=p.z;h=p.heading}
   Object.assign(st,{x,z,y:world.heightAt(x,z)+.09,heading:h,vx:0,vz:0,speed:0,yawRate:0,slip:0})}
  audio.play('reset');rig.snap(st)}

 function swapCar({carId,color}){const p=S.player,st=p.state,t=typeOf(carId);disposeTree(p.model.group);p.type=t.id;p.color=color;S.cfg.carId=t.id;S.cfg.color=color;
  st.spec={...t};st.fuel=1;st.vx=st.vz=st.speed=0;addCar(p);p.model.setHeadlights(S.cfg.time==='night');fitInterior();rig.snap(st);ui.toast('You are now driving the '+t.name)}

 /* ---------- events ---------- */
 ui.on('start',start);ui.on('resume',()=>setPaused(false));ui.on('restart',()=>start(lastCfg));ui.on('quit',toMenu);ui.on('reset',resetPlayer);
 ui.on('career',()=>{ui.hideMenu();career.open()});career.on('close',()=>{if(phase==='menu')toMenu()});
 career.on('startEvent',e=>{career.close();const saved=lastCfg||{};start({carId:'hatch',color:'#c4161c',view:'3d',...uiChoice(),...saved,...e,mode:'race'})});
 function uiChoice(){try{const s=JSON.parse(localStorage.getItem('villageRacer.ui'))||{};return{carId:s.carId,color:s.color,view:s.view}}catch{return{}}}
 ui.on('editor',()=>{ui.hideMenu();phase='editor';editor.open()});
 ui.on('editTrack',id=>{const c=world.circuits.find(c=>c.id===id);if(!c)return;ui.hideMenu();phase='editor';editor.open(plain(c))});
 ui.on('deleteTrack',id=>{deleteCustom(id);deleteRecords(id);world.removeCircuit(id);toMenu()});
 const plain=c=>{const{world:_,n,step,...d}=c;return d};
 function keep(def){def={...def,custom:true};const ok=saveCustom(def);if(world.circuits.some(c=>c.id===def.id))deleteRecords(def.id);world.addCircuit(def);career.note('track',1);return ok}
 editor.on('save',def=>ui.toast(keep(def)===false?'Could not save: browser storage is full or blocked':'Track saved'));
 editor.on('test',def=>{keep(def);start({carId:'hatch',color:'#c4161c',time:'day',weather:'clear',...uiChoice(),...lastCfg,circuitId:def.id,mode:'time',rivals:0,laps:def.laps,view:'3d',eventId:undefined})});
 editor.on('close',toMenu);
 ui.on('setting',({key,value})=>{if(key==='steer'||key==='autoGo'||key==='quality')applyOptions();if(key==='paused')setPaused(value);if(key==='muted')audio.setMuted(value);if(key==='music')audio.music(value)});
 ui.on('photo',()=>{setPaused(true);phase='photo';document.body.classList.add('photo');photo.enter(S.player.state);career.note('photo',1)});
 ui.on('replay',()=>{phase='replay';replay.start();input.showStop?.(true);ui.showHUD(false);ui.toast(input.touch?'Replay: tap stop to end':'Replay: press Esc to stop')});
 garageUI.on('pick',swapCar);garageUI.on('close',()=>setPaused(false));
 fuel.on('low',()=>ui.toast('Low fuel: find a pump, The Horns has one'));fuel.on('empty',()=>ui.toast('Out of fuel: limping along'));fuel.on('filled',()=>{audio.play('lap');ui.toast('Tank full')});
 showoff.on('score',v=>{if(v.type==='bank')career.note('drift',v.points)});showoff.on('trap',v=>career.note('speed',v.mph/2.23694));showoff.on('token',v=>career.note('token',v.count));
 const photoDone=()=>{document.body.classList.remove('photo');if(phase!=='photo')return;phase='drive';setPaused(true);ui.showPause(true)};photo.on('exit',photoDone);
 input.on('pause',()=>{if(garageUI.isOpen)return;
  if(phase==='photo'){if(photo.active)photo.exit()}
  else if(phase==='replay'){replay.stop();input.showStop?.(false);toMenu()}
  else if(phase==='drive'){setPaused(!paused);ui.showPause(paused)}});
 for(const[n,v]of[['left',-1],['right',1],['hazard',2]])input.on(n,()=>{if(S&&phase==='drive'&&!paused){S.ind=S.ind===v?0:v;S.indT=0;S.indTurn=false}});
 input.on('reset',()=>{if(!paused)resetPlayer()});input.on('camera',()=>{if(phase==='drive'&&!paused)rig.cycle()});
 input.on('horn',()=>{if(phase==='drive'&&!paused)audio.play('horn')});input.on('mute',()=>audio.setMuted(!audio.muted));
 input.on('mode',()=>{if(phase!=='drive'||paused)return;S.cfg.view==='streetview'?closeStreet():openStreet()});
 document.addEventListener('visibilitychange',()=>{if(document.hidden&&phase==='drive'&&!paused&&!garageUI.isOpen){setPaused(true);ui.showPause(true)}});

 // A phone can take the graphics context away. three rebuilds its own state; if it never comes back, offer a reload.
 let lost=null,lostTimer=0;
 renderer.domElement.addEventListener('webglcontextlost',e=>{e.preventDefault();if(phase==='drive'&&!paused&&!garageUI.isOpen){setPaused(true);ui.showPause(true)}
  lostTimer=setTimeout(()=>{lost=document.createElement('button');lost.textContent='The graphics stopped. Tap to reload.';lost.style.cssText='position:fixed;inset:0;width:100%;z-index:99;border:0;background:rgba(20,24,20,.85);color:#fff;font:18px system-ui';lost.onclick=()=>location.reload();document.body.appendChild(lost)},4000)});
 renderer.domElement.addEventListener('webglcontextrestored',()=>{clearTimeout(lostTimer);lost?.remove();lost=null;sky.restore();renderer.setClearColor(0,street?0:1)});

 /* ---------- frame ---------- */
 const hud={cars:[],speed:0},rivalsNear=[],fxCars=[],road=[],fogSave=new THREE.Color(),_v=new THREE.Vector3(),camE=new THREE.Euler(0,0,0,'YXZ');
 // A bot that has made no headway for 7 seconds is put back on the road, once nobody is in the way.
 function rescueBots(dt){for(const c of S.cars){if(!c.driver||c.isPlayer)continue;const e=S.race.entry(c.id);if(e.finished)continue;
   if(c.mark==null||e.progress>c.mark+6){c.mark=e.progress;c.stuck=0;continue}
   if((c.stuck+=dt)<7)continue;const q=S.circuit.at(e.validS??e.s);if(S.cars.some(o=>o!==c&&Math.hypot(o.state.x-q.x,o.state.z-q.z)<6))continue;resetPose(e,S.circuit);c.stuck=0;S.rescues=(S.rescues||0)+1}}
 function simulate(dt){
  const p=S.player,st=p.state,env=S.env;env.wet=sky.state.wet;S.t+=dt;
  const wait=S.race&&S.race.phase==='countdown',user=input.read();
  S.ai.playerS=S.race?S.race.entry(p.id).s:0;S.ai.raceTime=S.race?S.race.time:0;
  for(const c of S.cars){let i=wait?PARK:c.driver?c.driver.think(dt,S.ai):S.done?PARK:user;
   c.model.setBrake(i.brake>0.1&&c.state.speed>0.5||i.handbrake);stepCar(c.state,i,dt,env);c.thr=i.throttle;c.str=i.steer;c.brk=i.brake;c.hnd=i.handbrake}
  if(S.free){traffic.update(dt,{player:st,active:true,circuit:S.circuit});if(traffic.states.length){road.length=0;road.push(st);for(const t of traffic.states)road.push(t);resolveCarPairs(road)}}
  else if(S.cars.length>1)resolveCarPairs(S.states);
  for(const c of S.cars){bounds.keep(c.state);if(!wait)bounds.unwedge(c.state,c.thr,c.str,dt)}
  if(wait)st.rpm=.15+.75*user.throttle;
  S.race?.update(dt);if(S.race?.phase==='racing')rescueBots(dt);if(!S.done)replay.record(S.t,S.states);
  fuel.update(dt,st,{mode:S.cfg.mode,active:!paused,interact:fHeld});
  showoff.update(dt,st,S.cfg.mode);distance+=Math.abs(st.speed)*dt;if(distance>100){career.note('distance',distance);distance=0}
  if(st.hit>.15)audio.play('hit');
  if(S.free){const g=garages.nearest(st.x,st.z),inside=g&&g.dist<g.garage.r;
   if(!inside)garageLatch=false;else if(!garageLatch&&Math.abs(st.speed)<4){garageLatch=true;if(!visited.has(g.garage.id)){visited.add(g.garage.id);career.note('garage',g.garage.id)}setPaused(true);garageUI.open({garage:g.garage,currentId:p.type,color:p.color})}}
  audio.update({rpm:st.rpm,throttle:user.throttle,speed:st.speed,slip:st.slip,surface:st.surface,boosting:st.boosting,wet:env.wet},dt);
  rivalsNear.length=0;for(const c of S.cars)if(c!==p){const d=Math.hypot(c.state.x-st.x,c.state.z-st.z);if(d<80)rivalsNear.push({dist:d,rpm:c.state.rpm})}audio.rivals(rivalsNear)}

 function poseCars(dt){for(const c of S.cars){const s=c.state,g=c.model.group;g.position.set(s.x,s.y,s.z);g.rotation.y=-s.heading;c.model.update(s,dt)}
  if(S.ghost){const e=S.race.entry(S.player.id),g=S.race.phase==='racing'&&S.race.ghostAt(S.race.time-e.lapStart);S.ghost.group.visible=!!g&&!street;if(g){S.ghost.group.position.set(g.x,g.y,g.z);S.ghost.group.rotation.y=-g.heading}}}

 /** Indicators: flash at 1.5 Hz with a relay tick, and cancel themselves once the wheel comes back after a turn. */
 function signal(p,s,dt){const k=S.ind||0;if(!k){S.info.left=S.info.right=false;return}
  const was=S.indT%.66<.33;S.indT+=dt;const on=S.indT%.66<.33;if(on!==was)audio.play(on?'tick':'tock');
  S.info.left=on&&(k<0||k===2);S.info.right=on&&k>0;
  if(k!==2){if(s.steer*k>.45)S.indTurn=true;else if(S.indTurn&&Math.abs(s.steer)<.1)S.ind=0}}
 /** Hides the car's meshes but not its headlamps, which have to go on lighting the road. */
 function hideBody(m,on){if(m.bodyHidden===on)return;m.bodyHidden=on;m.group.visible=true;m.group.traverse(o=>{if(o.isMesh||o.isSprite||o.isPoints)o.layers.set(on?1:0)})}
 function cockpit(dt,on){const p=S.player,s=p.state,I=S.interior;I.group.visible=on;p.model.setFirstPerson(on||rig.mode==='bonnet');hideBody(p.model,on);
  const k=1-Math.exp(-10*dt);S.cabin.x+=((s.pitch||0)-S.cabin.x)*k;S.cabin.y+=((s.roll||0)-S.cabin.y)*k;if(!on)return;
  I.group.position.set(s.x,s.y,s.z);I.group.rotation.set(S.cabin.x,-s.heading,S.cabin.y);
  const e=S.race?.entry(p.id);S.info||={};Object.assign(S.info,{lap:e?.lap||0,laps:S.cfg.laps,position:e?.position||0,total:S.cars.length,time:S.race?.time||0,name:p.name,wet:sky.state.wet});
  signal(p,s,dt);S.info.input=S.pedals||={throttle:0,brake:0,handbrake:false};S.pedals.throttle=p.thr||0;S.pedals.brake=p.brk||0;S.pedals.handbrake=!!p.hnd;I.update(s,dt,S.info);I.setNight(S.cfg.time==='night');
  if(frame%tier.mirrorEvery===0&&I.mirrors.length){_v.set(0,1.35,1.9).applyEuler(I.group.rotation).add(I.group.position);mirrorCam.position.copy(_v);mirrorCam.rotation.set(0,Math.PI-s.heading,0,'YXZ');
   I.group.visible=false;const drops=rainMesh,dv=drops?.visible;if(drops)drops.visible=false;const hdr=tier.post==='low'&&scene.fog?.hdr;if(hdr){fogSave.copy(scene.fog.color);scene.fog.color.copy(hdr)}const sm=renderer.shadowMap.autoUpdate;renderer.shadowMap.autoUpdate=false;renderer.setRenderTarget(mirrorRT);renderer.render(scene,mirrorCam);renderer.setRenderTarget(null);renderer.shadowMap.autoUpdate=sm;if(hdr)scene.fog.color.copy(fogSave);I.group.visible=true;if(drops)drops.visible=dv}}

 let roadT=0,roadName='';
 function drawHUD(dt){const p=S.player,s=p.state,r=S.race,e=r?.entry(p.id);
  if((roadT-=dt)<=0){roadT=.4;roadName=world.nearestRoad(s.x,s.z,q=>!!q.name)?.road.name||''}
  while(hud.cars.length<S.cars.length)hud.cars.push({});hud.cars.length=S.cars.length;
  S.cars.forEach((c,i)=>{const h=hud.cars[i];h.x=c.state.x;h.z=c.state.z;h.heading=c.state.heading;h.isPlayer=c.isPlayer;h.color=c.color});
  if(S.free){const g=garages.nearest(s.x,s.z);hud.near=g?g.garage.name+' '+(g.dist<1000?Math.round(g.dist/10)*10+' m':(g.dist/1609).toFixed(1)+' miles'):''}
  Object.assign(hud,{speed:s.speed,gear:s.gear,rpm:s.rpm,boost:s.boost,position:e?.position,total:S.cars.length,lap:e?.lap||1,laps:r?r.laps:1,time:r?.time||S.t,lapTime:e&&r.phase==='racing'?r.time-e.lapStart:0,bestLap:e?.bestLap,wrongWay:e?.wrongWay,circuit:S.circuit,mode:S.cfg.mode,roadName,camera:rig.mode});ui.updateHUD(hud)}

 let last=performance.now(),slow=0,fastest=1,trial=false;
 function tick(now){requestAnimationFrame(tick);const raw=(now-last)/1000;last=now;const dt=clamp(raw,0.001,.05);frame++;advance(dt);if(frame%60===0)keepAwake();
  // Trade resolution for smoothness on slower machines.
  if(!document.hidden&&phase==='drive'&&!paused){slow=slow*.98+Math.min(raw,.1)*.02;fastest=Math.min(fastest,raw);
   // busy graphics card: soften the picture a little, and sharpen it again once there is time to spare
   // A steady 30 (iOS low power mode) is a capped screen, not a slow one: try sharpening, and if that costs frames, stop there.
   if(frame%150===0){const fast=tier.post==='low',capped=fast&&fastest>.029&&slow<.0345;fastest=1;
    const r=slow>.036?Math.max(tier.minRatio,ratio-.12):slow<.019||capped?Math.min(ceiling,ratio+.12):ratio;
    if(r!==ratio){if(r>ratio)trial=capped;else if(trial){ceiling=r;trial=false}
     ratio=r;gfx.setQuality(fast?'low':ratio>=sharpest?'high':'medium');renderer.setPixelRatio(ratio);resize()}}}}
 function advance(dt){
  if(phase==='editor')return;
  if(S){
   const run=phase==='drive'&&!paused||phase==='results';
   if(phase==='replay'){if(!replay.update(dt,S.states,camera,world))replay.start();poseCars(dt);S.interior.group.visible=false;hideBody(S.player.model,false);S.player.model.setFirstPerson(false)}
   else{if(run){simulate(dt);poseCars(dt)}
    if(phase==='photo'){photo.update(dt);S.interior.group.visible=false;hideBody(S.player.model,false);S.player.model.setFirstPerson(false)}
    else{if(run)rig.update(S.player.state,dt);
     const wantStreet=S.cfg.view==='streetview'&&!!sv?.ready;let on=false;
     if(wantStreet&&run){const s=S.player.state,pr=S.circuit.project(s.x,s.z,S.svS??null);S.svS=pr.s;sv.update({x:s.x,z:s.z,heading:s.heading,speed:s.speed,s:pr.s},dt);on=sv.covered!==false&&pr.dist<25;setStreet(on)}
     const cab=rig.mode==='cockpit'&&!street;if(run)cockpit(dt,cab);
     if(street&&sv.cameraHint){const h=sv.cameraHint;camera.position.set(h.x,world.heightAt(h.x,h.z)+(h.height||2.5),h.z);camera.rotation.set(0,-h.heading,0,'YXZ');if(camera.fov!==h.fov){camera.fov=h.fov;camera.updateProjectionMatrix()}}}
    if(run&&(tier.post!=='low'||frame&1))drawHUD(dt)}
   if(run||phase==='replay'){fxCars.length=0;for(const c of S.cars)fxCars.push(c);effects.update(dt,fxCars,camera,sky.state.wet)}
  }else{ // menu fly-over
   menuT+=dt;const c=world.circuits[0],p=c.at(menuT*9),q=c.at(menuT*9+30);camera.position.set(p.x,p.y+9+3*Math.sin(menuT*.15),p.z);camera.lookAt(q.x,q.y+2,q.z);if(camera.fov!==58){camera.fov=58;camera.near=.3;camera.updateProjectionMatrix()}}
  sky.update(dt,camera.position);ground.setWet?.(sky.state.wet);if(!street){ground.update(camera.position);nature.update(dt,now0+=dt,camera.position);garages.update(dt,now0)}
  gfx.enabled=!street;gfx.render(dt,{speed:S?.player.state.speed||0,cockpit:!!S&&rig.mode==='cockpit'})}
 let now0=0;
 await cabins;
 await step(.92,'Mixing the paint');sky.update(.001,camera.position);
 // a browser that never reports back must not keep the player waiting: the first frame builds whatever is missing
 await Promise.race([gfx.compile().catch(e=>console.warn('Shaders not ready early',e)),new Promise(ok=>setTimeout(ok,10000))]);
 ready=true;hurry(false);ui.setBuild(1);toMenu();ui.setLoading(1);requestAnimationFrame(tick);
 if(held)ui.fire(...held);
 // Handles for local testing from the console.
 window.__vr={gfx,world,router,renderer,scene,camera,rig,input,sky,get S(){return S},get phase(){return phase},get paused(){return paused},start,advance,toMenu,setPaused,garages,fuel,bounds,traffic,career,editor,garageUI,CARS,BOT_LEVELS,showoff,replay};
}
boot().catch(e=>{console.error(e);document.getElementById('splash')?.remove();const d=document.createElement('p');d.style.cssText='position:fixed;inset:40% 10%;z-index:99;font:18px system-ui;text-align:center';d.textContent='The game could not start: '+e.message;document.body.appendChild(d)});
