import {BOT_LEVELS} from './bots.js';
// Menu, HUD, pause and results overlays. DOM only; user-supplied names go through textContent.
const KEY='villageRacer.ui';
const COLOURS=['#c4161c','#1f5c3a','#1d4e89','#f2c200','#f4eedc','#1b1b1b','#e4701e','#6b3f8f'];
const CHOICES={rivals:[0,1,2,3,4,5,6,7].map(n=>[n,String(n)]),level:BOT_LEVELS.map(b=>[b.id,b.name]),
 laps:[1,2,3,4,5,6,8,10].map(n=>[n,String(n)]),mode:[['race','Race'],['time','Time trial'],['free','Free drive']],view:[['3d','3D village'],['streetview','Street View']],
 time:[['day','Day'],['sunset','Sunset'],['night','Night']],weather:[['clear','Clear'],['rain','Rain'],['fog','Fog']],
 quality:[['auto','Auto'],['fast','Fast'],['pretty','Pretty']],steer:[['slide','Slide pad'],['buttons','Buttons']],autoGo:[[false,'Hold'],[true,'Automatic']]};
const LABELS={rivals:'Rivals',level:'Rival drivers',laps:'Laps',mode:'Event',view:'View',time:'Time of day',weather:'Weather',quality:'Graphics',steer:'Steering',autoGo:'Go pedal'};
const SETTINGS=['quality','steer','autoGo'],TOUCH_ONLY=['steer','autoGo'];
// messages from the game that name keys a phone does not have
const TOUCH_WORDS=[['Press Esc to jump','Tap II to jump'],['Press R to go back','Tap \u21BA to go back'],['press Esc to stop','tap Stop to finish']];

function h(tag,cls,text,parent){const e=document.createElement(tag);if(cls)e.className=cls;if(text!=null)e.textContent=text;if(parent)parent.appendChild(e);return e}
function btn(cls,text,parent,fn){const b=h('button',cls,text,parent);b.type='button';b.addEventListener('click',fn);return b}
function fmt(t){if(!(t>0)||!isFinite(t))return'–:––.––';const c=Math.round(t*100),m=c/6000|0,s=(c%6000)/100;return m+':'+(s<10?'0':'')+s.toFixed(2)}
function store(v){try{if(v)localStorage.setItem(KEY,JSON.stringify(v));else return JSON.parse(localStorage.getItem(KEY))||{}}catch{}return{}}

export function createUI(root,{world,carTypes,getRecords}){
 const link=document.createElement('link');link.rel='stylesheet';link.href=new URL('./ui.css',import.meta.url).href;document.head.appendChild(link);
 const ui=h('div','vr',null,root),handlers={};
 const emit=(type,v)=>(handlers[type]||[]).forEach(f=>f(v));
 const sel={circuitId:null,carId:null,color:COLOURS[0],laps:null,rivals:3,level:BOT_LEVELS[2].id,mode:'race',view:'3d',time:'sunset',weather:'clear',quality:'auto',steer:'slide',autoGo:false,muted:false,music:true,...store()};
 let circuits=[],cars=carTypes||[],mapCircuit=null,view=sel.view,isTouch=false;

 /* ---------- menu ---------- */
 const menu=h('section','vr-menu vr-hidden',null,ui);menu.setAttribute('aria-label','Main menu');
 const head=h('header','vr-head',null,menu);h('h1',null,'Crazy Village Racer',head);h('p','vr-sub','Crazies Hill & Cockpole Green Grand Fête',head);
 const tracksBox=h('div','vr-panel vr-tracks',null,menu);h('h2',null,'Choose your circuit',tracksBox);const trackList=h('div','vr-tracklist',null,tracksBox);
 const carBox=h('div','vr-panel vr-cars',null,menu);h('h2',null,'Your motor',carBox);
 const carList=h('div','vr-carlist',null,carBox),blurb=h('p','vr-blurb',null,carBox),stats=h('div','vr-stats',null,carBox),swatches=h('div','vr-swatches',null,carBox);
 const optBox=h('div','vr-panel vr-opts',null,menu);h('h2',null,'Race card',optBox);const selects={};
 const settingSelects=[];
 function makeSelect(k,parent){const l=h('label',TOUCH_ONLY.includes(k)?'vr-touchonly':null,null,parent);h('span',null,LABELS[k],l);const s=h('select',null,null,l);
  for(const[v,t]of CHOICES[k]){const o=h('option',null,t,s);o.value=String(v)}
  if(SETTINGS.includes(k))settingSelects.push([k,s]);
  s.addEventListener('change',()=>{const v=s.value;sel[k]=k==='autoGo'?v==='true':['rivals','laps'].includes(k)?+v:v;if(k==='mode')syncMode();save();
   if(SETTINGS.includes(k)){syncSettings();emit('setting',{key:k,value:sel[k]})}});
  return s}
 const syncSettings=()=>{for(const[k,s]of settingSelects)s.value=String(sel[k])};
 for(const k in CHOICES)selects[k]=makeSelect(k,optBox);
 const keyNote=h('p','vr-blurb','Real Street View photos need your own Google Maps key in the file village-racer/config.local.js. Until then the race runs in 3D.',optBox);
 const foot=h('footer','vr-foot',null,menu);
 const help=h('details','vr-help',null,foot);h('summary',null,'Controls',help);
 const dl=h('dl','vr-keys',null,help),taps=h('dl','vr-touchonly',null,help);
 for(const[k,v]of[['Slide pad / arrows','Steer'],['GO','Accelerate'],['BRAKE','Brake, then reverse'],['DRIFT','Handbrake drift: slide up from GO'],['BOOST','Boost'],['II','Pause'],['CAM','Change camera'],['\u21BA','Reset car to road'],['HORN','Horn'],['Drag the view','Look around'],['Gamepad','Works too']]){h('dt',null,k,taps);h('dd',null,v,taps)}
 for(const[k,v]of[['↑ / W','Accelerate'],['↓ / S','Brake, then reverse'],['← → / A D','Steer'],['Space','Handbrake drift'],['Shift','Boost'],['C','Change camera: outside, far, inside, bonnet'],['Hold right click','Look around'],['F','Fill up at a fuel pump'],['V','3D / Street View'],['R','Reset car'],['H','Horn'],['Q / E / X','Left, right, hazard lights'],['M','Mute'],['Esc / P','Pause'],['Touch & gamepad','On-screen buttons or pad']]){h('dt',null,k,dl);h('dd',null,v,dl)}
 const go=mode=>{if(!sel.circuitId)return;save();view=sel.view;applyView();
  emit('start',{circuitId:sel.circuitId,carId:sel.carId,color:sel.color,laps:sel.laps,rivals:mode==='race'?sel.rivals:0,levelId:sel.level,mode,view:sel.view,time:sel.time,weather:sel.weather})};
 const built=h('div','vr-built vr-hidden',null,foot);
 const goRow=h('div','vr-go',null,foot);
 btn('vr-start','Start your engines',goRow,()=>go(sel.mode));
 btn('vr-start vr-free','Free drive',goRow,()=>go('free')).title='No race and no clock: explore the whole village';
 btn('vr-btn','Championship and shop',goRow,()=>emit('career'));
 h('small','vr-attrib','© OpenStreetMap contributors. Contains Environment Agency information © Environment Agency and/or database right. Contains OS data © Crown copyright and database right 2026',foot);

 const save=()=>store(sel);
 function syncMode(){selects.rivals.disabled=selects.level.disabled=sel.mode!=='race';selects.laps.disabled=sel.mode!=='race'}
 function bestOf(id){try{const r=getRecords?.(id);if(!r)return 0;if(typeof r==='number')return r;const list=Array.isArray(r)?r:[r];let b=Infinity;for(const e of list){const v=typeof e==='number'?e:e?.bestLap??e?.lap;if(v>0&&v<b)b=v}return isFinite(b)?b:0}catch{return 0}}
 function drawShape(cv,pts){const g=cv.getContext('2d');let a=1e9,b=-1e9,c=1e9,d=-1e9;for(const[x,z]of pts){a=Math.min(a,x);b=Math.max(b,x);c=Math.min(c,z);d=Math.max(d,z)}
  const k=Math.min((cv.width-16)/(b-a||1),(cv.height-16)/(d-c||1)),ox=(cv.width-(b-a)*k)/2,oz=(cv.height-(d-c)*k)/2;
  g.beginPath();pts.forEach(([x,z],i)=>g[i?'lineTo':'moveTo'](ox+(x-a)*k,oz+(z-c)*k));g.closePath();g.lineJoin='round';
  g.strokeStyle='#14402a';g.lineWidth=7;g.stroke();g.strokeStyle='#f4eedc';g.lineWidth=2.5;g.stroke();
  g.fillStyle='#c4161c';g.beginPath();g.arc(ox+(pts[0][0]-a)*k,oz+(pts[0][1]-c)*k,5,0,7);g.fill()}
 function pickTrack(c,userPicked){sel.circuitId=c.id;if(userPicked||sel.laps==null){sel.laps=c.laps||3;save()}selects.laps.value=sel.laps;
  for(const e of trackList.children)if(e.dataset.id!==undefined){const on=e.dataset.id===String(c.id);e.classList.toggle('on',on);e.firstChild.setAttribute('aria-pressed',on)}}
 function renderTracks(){trackList.textContent='';
  for(const c of circuits){const card=h('div','vr-card',null,trackList);card.dataset.id=c.id;
   const main=btn('vr-pick','',card,()=>pickTrack(c,true));
   const cv=h('canvas',null,null,main);cv.width=150;cv.height=96;if(c.pts?.length)drawShape(cv,c.pts);
   h('strong',null,c.name,main);const len=c.length||0,best=bestOf(c.id);
   h('span',null,(len/1609.34).toFixed(2)+' miles',main);h('span',null,'Best lap '+(best?fmt(best):'none yet'),main);
   if(c.custom){const row=h('div','vr-cardbtns',null,card);btn('vr-mini','Edit',row,()=>emit('editTrack',c.id));
    let armed=0;const del=btn('vr-mini vr-danger','Delete',row,()=>{if(!armed){del.textContent='Really delete?';armed=setTimeout(()=>{armed=0;del.textContent='Delete'},3000);return}clearTimeout(armed);emit('deleteTrack',c.id)})}}
  const make=btn('vr-make','',trackList,()=>emit('editor'));h('b',null,'+',make);h('strong',null,'Make your own track',make);h('span',null,'Draw a route on the village map',make)}
 function renderCars(){carList.textContent='';swatches.textContent='';
  for(const c of cars){const b=btn('vr-chip',c.name,carList,()=>{sel.carId=c.id;save();syncCar()});b.dataset.id=c.id}
  COLOURS.forEach((col,i)=>{const b=btn('vr-swatch','',swatches,()=>{sel.color=col;save();syncCar()});b.style.background=col;b.dataset.c=col;b.setAttribute('aria-label',['Red','Green','Blue','Yellow','Cream','Black','Orange','Purple'][i]+' paint')});
  syncCar()}
 function syncCar(){const car=cars.find(c=>c.id===sel.carId)||cars[0];if(!car)return;sel.carId=car.id;
  for(const b of carList.children){const on=b.dataset.id===String(car.id);b.classList.toggle('on',on);b.setAttribute('aria-pressed',on)}
  for(const b of swatches.children){const on=b.dataset.c===sel.color;b.classList.toggle('on',on);b.setAttribute('aria-pressed',on)}
  blurb.textContent=car.blurb||'';stats.textContent='';
  for(const[k,label]of[['topSpeed','Top speed'],['accel','Acceleration'],['grip','Grip'],['handling','Handling']]){
   const max=Math.max(...cars.map(c=>+c[k]||0))||1,row=h('div','vr-stat',null,stats);h('span',null,label,row);h('i',null,null,h('div',null,null,row)).style.width=Math.round((+car[k]||0)/max*100)+'%'}}

 /* ---------- HUD ---------- */
 const hud=h('section','vr-hud vr-hidden',null,ui);
 const tl=h('div','vr-sign vr-pos',null,hud),posEl=h('b',null,'',tl),lapEl=h('span',null,'',tl);
 const times=h('div','vr-sign vr-times',null,hud);
 const timeRow=n=>{const r=h('div',null,null,times);h('span',null,n,r);return h('b',null,'',r)};
 const tEl=timeRow('Time'),ltEl=timeRow('This lap'),blEl=timeRow('Best');
 const road=h('div','vr-road',null,hud),camEl=h('div','vr-cam',null,hud),wrong=h('div','vr-wrong vr-hidden','Wrong way!',hud);wrong.setAttribute('role','alert');
 const speedo=h('div','vr-speedo',null,hud),dial=h('canvas',null,null,speedo);dial.width=dial.height=220;
 const spd=h('b',null,'0',speedo);h('small',null,'mph',speedo);const gearEl=h('span','vr-gear','',speedo);
 const boostBar=h('i',null,null,h('div','vr-boost',null,speedo));
 const map=h('canvas','vr-map',null,hud);map.width=map.height=300;
 const top=h('div','vr-toggles',null,hud);
 const toggles=[];
 function addToggles(parent){const m=btn('vr-mini','',parent,()=>flip('muted')),u=btn('vr-mini','',parent,()=>flip('music'));toggles.push([m,u])}
 function syncToggles(){for(const[m,u]of toggles){m.textContent=sel.muted?'Sound off':'Sound on';m.setAttribute('aria-pressed',sel.muted);u.textContent=sel.music?'Music on':'Music off';u.setAttribute('aria-pressed',sel.music)}}
 function flip(key){sel[key]=!sel[key];save();syncToggles();emit('setting',{key,value:sel[key]})}
 addToggles(top);btn('vr-mini','Pause',top,()=>{showPause(true);emit('setting',{key:'paused',value:true})});
 const rotate=h('div','vr-rotate',null,hud);h('span',null,'Turn your phone sideways for a better view',rotate);
 btn('vr-mini','OK',rotate,()=>rotate.classList.add('vr-hidden')).setAttribute('aria-label','Dismiss');
 const count=h('div','vr-count vr-hidden',null,ui),toastBox=h('div','vr-toasts',null,ui);toastBox.setAttribute('aria-live','polite');

 const last={};
 const set=(el,key,v)=>{if(last[key]!==v){last[key]=v;el.textContent=v}};
 const ord=n=>n+(n%100>10&&n%100<14?'th':['th','st','nd','rd'][n%10]||'th');

 /* dial: redrawn only when the needle step changes */
 function drawDial(rev){const g=dial.getContext('2d');g.clearRect(0,0,220,220);g.lineCap='round';
  const a=Math.PI*.75,span=Math.PI*1.5;g.lineWidth=14;g.strokeStyle='#14402a33';g.beginPath();g.arc(110,110,94,a,a+span);g.stroke();
  if(rev>0){g.strokeStyle=rev>.85?'#c4161c':'#14402a';g.beginPath();g.arc(110,110,94,a,a+span*rev);g.stroke()}}

 /* minimap: roads bucketed into 250m tiles, each a cached Path2D */
 const TILE=250;let tiles=null,circuitPath=null,mapAt=0;
 function buildTiles(){tiles=new Map();for(const r of world?.roads||[])for(let i=1;i<r.pts.length;i++){const a=r.pts[i-1],b=r.pts[i],key=Math.floor((a[0]+b[0])/2/TILE)+','+Math.floor((a[1]+b[1])/2/TILE);let p=tiles.get(key);if(!p)tiles.set(key,p=new Path2D());p.moveTo(a[0],a[1]);p.lineTo(b[0],b[1])}}
 function setCircuitPath(c){mapCircuit=c;circuitPath=null;if(!c?.pts?.length)return;circuitPath=new Path2D();c.pts.forEach(([x,z],i)=>circuitPath[i?'lineTo':'moveTo'](x,z));circuitPath.closePath()}
 function drawMap(list){const g=map.getContext('2d'),me=list.find(c=>c.isPlayer)||list[0];if(!me)return;if(!tiles)buildTiles();
  const k=.75;g.setTransform(1,0,0,1,0,0);g.fillStyle='#f4eedc';g.fillRect(0,0,300,300);
  g.translate(150,180);g.rotate(-me.heading);g.scale(k,k);g.translate(-me.x,-me.z);g.lineCap=g.lineJoin='round';
  g.strokeStyle='#8a9a80';g.lineWidth=6;const tx=Math.floor(me.x/TILE),tz=Math.floor(me.z/TILE);
  for(let i=-1;i<2;i++)for(let j=-1;j<2;j++){const p=tiles.get((tx+i)+','+(tz+j));if(p)g.stroke(p)}
  if(circuitPath){g.strokeStyle='#14402a';g.lineWidth=11;g.stroke(circuitPath);const s=mapCircuit.pts[0];g.fillStyle='#c4161c';g.fillRect(s[0]-8,s[1]-8,16,16)}
  for(const c of list){if(c===me)continue;g.fillStyle=c.color||'#1d4e89';g.beginPath();g.arc(c.x,c.z,8,0,7);g.fill();g.lineWidth=2.5;g.strokeStyle='#111';g.stroke()}
  g.setTransform(1,0,0,1,150,180);g.fillStyle='#c4161c';g.strokeStyle='#fff';g.lineWidth=3;g.beginPath();g.moveTo(0,-14);g.lineTo(10,11);g.lineTo(0,5);g.lineTo(-10,11);g.closePath();g.stroke();g.fill()}

 function updateHUD(d){
  const mph=Math.round(Math.abs(d.speed||0)*2.23694);set(spd,'mph',String(mph));
  set(gearEl,'gear',d.speed<-.5?'R':String(d.gear??''));
  const rev=Math.round(Math.min(1,Math.max(0,d.rpm||0))*40);if(last.rev!==rev){last.rev=rev;drawDial(rev/40)}
  const boost=Math.round(Math.min(1,Math.max(0,d.boost||0))*100);if(last.boost!==boost){last.boost=boost;boostBar.style.width=boost+'%'}
  set(posEl,'pos',d.mode==='free'?'Free drive':d.mode==='time'?'Time trial':d.position?ord(d.position)+' / '+d.total:'');
  set(lapEl,'lap',d.mode==='free'?d.near||'Explore the village':d.laps===Infinity?'Lap '+d.lap:'Lap '+Math.min(d.lap||1,d.laps||1)+' of '+(d.laps||1));
  if(last.free!==(d.mode==='free')){last.free=d.mode==='free';times.classList.toggle('vr-hidden',last.free)}
  set(tEl,'t',fmt(d.time));set(ltEl,'lt',fmt(d.lapTime));set(blEl,'bl',fmt(d.bestLap));
  set(road,'road',d.roadName||'');set(camEl,'cam',d.camera?String(d.camera)+' camera':'');
  const w=!!d.wrongWay;if(last.wrong!==w){last.wrong=w;wrong.classList.toggle('vr-hidden',!w)}
  if(d.circuit!==mapCircuit)setCircuitPath(d.circuit);
  const now=performance.now();if(d.cars&&now-mapAt>=50){mapAt=now;drawMap(d.cars)}}

 /* ---------- overlays ---------- */
 function overlay(label){const o=h('section','vr-overlay vr-hidden',null,ui);o.setAttribute('role','dialog');o.setAttribute('aria-label',label);return[o,h('div','vr-panel vr-box',null,o)]}
 const[pause,pbox]=overlay('Paused');pbox.classList.add('vr-pausebox');h('h2',null,'Tea break',pbox);
 const resumeBtn=btn('vr-start','Resume',pbox,()=>{showPause(false);emit('resume')});
 const goBox=h('div','vr-places vr-hidden',null,pbox);
 /** free drive only: buttons that take the car straight to a place. null hides them */
 function setPlaces(names){goBox.textContent='';goBox.classList.toggle('vr-hidden',!names);restartBtn.textContent=names?'Start again':'Restart race';if(!names)return;h('strong',null,'Take me to',goBox);
  names.forEach((n,i)=>btn('vr-chip',n,goBox,()=>{showPause(false);emit('goto',i);emit('resume')}))}
 const restartBtn=btn('vr-btn','Restart race',pbox,()=>{showPause(false);emit('restart')});
 btn('vr-btn','Reset car to road',pbox,()=>{showPause(false);emit('reset');emit('resume')});
 btn('vr-btn','Photo mode',pbox,()=>{showPause(false);emit('photo')});
 btn('vr-btn','Quit to menu',pbox,()=>{showPause(false);emit('quit')});
 const touchBox=h('div','vr-touchonly vr-padset',null,pbox);for(const k of TOUCH_ONLY)makeSelect(k,touchBox);
 addToggles(h('div','vr-row',null,pbox));
 function showPause(on){pause.classList.toggle('vr-hidden',!on);if(on)resumeBtn.focus()}

 const[res,rbox]=overlay('Results');const rtitle=h('h2',null,'',rbox),rsub=h('p','vr-blurb','',rbox),table=h('table',null,null,rbox),rrow=h('div','vr-row',null,rbox);
 const again=btn('vr-start','Race again',rrow,()=>{res.classList.add('vr-hidden');emit('restart')});
 btn('vr-btn','Watch replay',rrow,()=>{res.classList.add('vr-hidden');emit('replay')});
 btn('vr-btn','Back to menu',rrow,()=>{res.classList.add('vr-hidden');emit('quit')});
 function showResults(d){const rows=d.rows||[],me=rows.find(r=>r.isPlayer);
  rtitle.textContent=d.mode==='time'?'Time trial complete':me?.position===1?'First prize!':me?'You finished '+ord(me.position):'Results';
  rsub.textContent=(d.record?'New village record! ':'')+'Best lap '+fmt(d.bestLap);rsub.classList.toggle('vr-record',!!d.record);
  table.textContent='';const hr=h('tr',null,null,table);for(const t of['Pos','Driver','Time','Best lap'])h('th',null,t,hr);
  for(const r of rows){const tr=h('tr',r.isPlayer?'me':null,null,table);for(const t of[r.position,r.name,r.time>0?fmt(r.time):'Still out',fmt(r.bestLap)])h('td',null,t,tr)}
  res.classList.remove('vr-hidden');again.focus()}

 const[load,lbox]=overlay('Loading');load.style.zIndex=3; /* over the menu's sticky buttons */const ltext=h('p',null,'Loading',lbox),lbar=h('i',null,null,h('div','vr-progress',null,lbox));

 let countTimer=0;
 function showCount(n){clearTimeout(countTimer);count.textContent=n>0?n:'GO!';count.classList.toggle('go',!(n>0));count.classList.remove('vr-hidden');count.style.animation='none';void count.offsetWidth;count.style.animation='';
  countTimer=setTimeout(()=>count.classList.add('vr-hidden'),900)}
 function toast(text){if(isTouch)for(const[a,b]of TOUCH_WORDS)text=String(text).replace(a,b);const t=h('div','vr-toast',text,toastBox);while(toastBox.children.length>3)toastBox.firstChild.remove();setTimeout(()=>t.remove(),3000)}
 function applyView(){ui.classList.toggle('vr-street',view==='streetview')}

 syncToggles();syncSettings();
 return{setPlaces,
  get options(){return{steer:sel.steer==='buttons'?'buttons':'slide',autoGo:sel.autoGo===true,quality:sel.quality==='fast'||sel.quality==='pretty'?sel.quality:'auto'}},
  setTouch(on){isTouch=!!on;document.body.classList.toggle('touch',isTouch)},
  showMenu(opts={}){circuits=opts.circuits||world?.circuits||[];cars=opts.cars||carTypes||[];
   const s=opts.settings||{};for(const k in s)if(k in sel&&s[k]!=null&&store()[k]===undefined)sel[k]=s[k];
   for(const k in CHOICES)if(k!=='laps'){selects[k].value=String(sel[k]);if(selects[k].selectedIndex<0){selects[k].selectedIndex=0;sel[k]=CHOICES[k][0][0]}}
   syncSettings();
   keyNote.classList.toggle('vr-hidden',!!opts.hasMapsKey);renderTracks();renderCars();syncMode();syncToggles();
   const c=circuits.find(c=>c.id===sel.circuitId)||circuits[0];
   if(c){const changed=c.id!==sel.circuitId;pickTrack(c,changed)}else sel.circuitId=null;
   for(const o of[pause,res,count])o.classList.add('vr-hidden');hud.classList.add('vr-hidden');menu.classList.remove('vr-hidden')},
  hideMenu(){menu.classList.add('vr-hidden')},
  showHUD(on){hud.classList.toggle('vr-hidden',!on);if(on){for(const k in last)delete last[k];mapAt=0;res.classList.add('vr-hidden')}},
  updateHUD,showCount,toast,showPause,showResults,
  on(type,fn){(handlers[type]||=[]).push(fn)},
  /** sends an event as if its button had been pressed */
  fire:emit,
  /** 0..1: how much of the village is up, shown under the menu until it is all there */
  setBuild(p){built.classList.toggle('vr-hidden',p>=1);built.textContent='Building the village: '+Math.round(p*100)+'%';built.style.setProperty('--p',p*100+'%')},
  setLoading(p,text){const done=p==null||p>=1;load.classList.toggle('vr-hidden',done);if(done)return;ltext.textContent=text||'Loading';lbar.style.width=Math.round(p*100)+'%'},
  setMode(mode){if(mode==='streetview'||mode==='3d'){view=mode;applyView()}}
 };
}
