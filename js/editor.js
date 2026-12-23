// Map track editor: an OS-style 2D map of the village; click lanes to lay out a loop.
import {clamp} from './geo.js';
import {buildCircuit} from './tracks.js';

// ---- view transforms (pure). view = {cx,cz: world point at screen centre, s: px per metre, w,h: CSS px}. North is up.
export const toScreen=(v,x,z)=>[(x-v.cx)*v.s+v.w/2,(z-v.cz)*v.s+v.h/2];
export const toWorld=(v,px,py)=>[(px-v.w/2)/v.s+v.cx,(py-v.h/2)/v.s+v.cz];
export const MIN_S=.08,MAX_S=8;
/** zoom by factor k keeping the world point under (px,py) fixed */
export function zoomAt(v,px,py,k){const [x,z]=toWorld(v,px,py),s=clamp(v.s*k,MIN_S,MAX_S);return{...v,s,cx:x-(px-v.w/2)/s,cz:z-(py-v.h/2)/s}}
export function fitView(pts,w,h,pad=60){let a=1e9,b=-1e9,c=1e9,d=-1e9;for(const [x,z] of pts){a=Math.min(a,x);b=Math.max(b,x);c=Math.min(c,z);d=Math.max(d,z)}
 return{cx:(a+b)/2,cz:(c+d)/2,s:clamp(Math.min((w-2*pad)/(b-a||1),(h-2*pad)/(d-c||1)),MIN_S,MAX_S),w,h}}

const AREA={forest:'#bcd6a4',wood:'#bcd6a4',scrub:'#cfddae',meadow:'#dfe8bd',grass:'#dbe9b6',grassland:'#dbe9b6',farmland:'#f1e9c6',farmyard:'#e4d3ab',residential:'#e9e1d3',commercial:'#e7d9d6',school:'#f0e2c0',grave_yard:'#c8d8b8',parking:'#e2ded5',brownfield:'#ddd0b8',quarry:'#d6d0c4',water:'#a9cfe4',fountain:'#a9cfe4'};
// kind: [width px at s=1, fill, casing (null = dashed path), dash]
const ROAD={primary:[11,'#e9807a','#9c4a45'],tertiary:[9,'#f4b45c','#9a7030'],tertiary_link:[7,'#f4b45c','#9a7030'],unclassified:[8,'#fbe27a','#8f7f3c'],residential:[7,'#ffffff','#8c877a'],service:[4,'#ffffff','#a29d90'],
 track:[2.2,'#8a6a42',null,[9,5]],bridleway:[2,'#3f8a4f',null,[8,5]],cycleway:[2,'#4a6fb0',null,[6,4]],footway:[1.3,'#7d6b5a',null,[3,4]],path:[1.3,'#7d6b5a',null,[3,4]],steps:[2,'#7d6b5a',null,[2,2]]};
const ORDER=Object.keys(ROAD).reverse();
const NODRIVE=/^(footway|path|steps|cycleway)$/;
const PUB=/\b(inn|arms|pub|horns|bell|royal oak|crown|queen|bird in hand|dew drop|hare|plough|chequers)\b/i;

function el(tag,cls,text){const e=document.createElement(tag);if(cls)e.className=cls;if(text!=null)e.textContent=text;return e}

/** contour segments every `step` metres of height, in world coords (marching squares) */
export function contours(world,step=10,cell=40){const t=world.terrain,out=[];if(!t)return out;const nx=Math.ceil((t.x1-t.x0)/cell),nz=Math.ceil((t.z1-t.z0)/cell),dx=(t.x1-t.x0)/nx,dz=(t.z1-t.z0)/nz,h=[];
 for(let j=0;j<=nz;j++)for(let i=0;i<=nx;i++)h.push(world.heightAt(t.x0+i*dx,t.z0+j*dz));
 for(let j=0;j<nz;j++)for(let i=0;i<nx;i++){const k=j*(nx+1)+i,v=[h[k],h[k+1],h[k+nx+2],h[k+nx+1]],x=t.x0+i*dx,z=t.z0+j*dz,c=[[x,z],[x+dx,z],[x+dx,z+dz],[x,z+dz]];
  for(let l=Math.floor(Math.min(...v)/step)*step+step;l<=Math.max(...v);l+=step){const cut=[];for(let e=0;e<4;e++){const a=v[e],b=v[(e+1)%4];if((a<l)!==(b<l)){const f=(l-a)/(b-a),p=c[e],q=c[(e+1)%4];cut.push([p[0]+(q[0]-p[0])*f,p[1]+(q[1]-p[1])*f])}}
   for(let n=0;n+1<cut.length;n+=2)out.push([cut[n],cut[n+1],l%50===0])}}
 return out}

export function createEditor(root,{world,router}){
 if(!document.querySelector('link[data-editor-css]')){const l=el('link');l.rel='stylesheet';l.href=new URL('./editor.css',import.meta.url).href;l.dataset.editorCss='';document.head.append(l)}
 const handlers={},on=(t,fn)=>(handlers[t]||=[]).push(fn),emit=(t,a)=>(handlers[t]||[]).forEach(f=>f(a));

 const box=el('div','ed');box.hidden=true;box.setAttribute('role','dialog');box.setAttribute('aria-label','Track editor');
 const cv=el('canvas','ed-map');cv.tabIndex=0;cv.setAttribute('aria-label','Map. Arrow keys pan, plus and minus zoom, Enter drops a point at the centre, Delete removes one.');
 const hint=el('div','ed-hint','Click a lane to drop your first point'),panel=el('div','ed-panel');
 const nameIn=el('input');nameIn.maxLength=40;nameIn.placeholder='My village loop';
 const lapsIn=el('input');lapsIn.type='number';lapsIn.min=1;lapsIn.max=20;
 const field=(t,i)=>{const l=el('label');l.append(el('span',null,t),i);return l};
 const btn=(t,fn,cls,title)=>{const b=el('button',cls,t);b.type='button';b.addEventListener('click',fn);if(title)b.title=title;return b};
 const bUndo=btn('Undo',()=>undo(),null,'Ctrl+Z'),bRedo=btn('Redo',()=>redo(),null,'Ctrl+Y'),bRev=btn('Reverse',()=>commit([wps[0],...wps.slice(1).reverse()])),bClear=btn('Clear',()=>commit([]));
 const bSave=btn('Save',()=>save(),'ed-primary'),bTest=btn('Test drive',()=>test()),bClose=btn('Close',()=>userClose());
 const status=el('div','ed-status'),profile=el('canvas','ed-profile'),lanes=el('ol','ed-lanes');status.setAttribute('aria-live','polite');
 const row=(...c)=>{const d=el('div','ed-row');d.append(...c);return d};
 panel.append(el('h2',null,'Track editor'),field('Name',nameIn),field('Laps',lapsIn),row(bUndo,bRedo,bRev,bClear),row(bSave,bTest,bClose),status,profile,lanes);
 box.append(cv,hint,panel);root.append(box);

 const g=cv.getContext('2d'),base=el('canvas'),bg=base.getContext('2d');
 let view={cx:0,cz:0,s:1,w:800,h:600},baseView=null,dpr=1,raf=0,timer=0,ac=null,ro=null,isOpen=false;
 let wps=[],past=[],future=[],result=null,hover=null,sel=-1,editId=null,contourCache=null,dirty=false;
 const pointers=new Map();let gesture=null;

 // ---- track state
 function commit(next){past.push(wps);if(past.length>100)past.shift();future=[];wps=next;sel=-1;rebuild()}
 function undo(){if(!past.length)return;future.push(wps);wps=past.pop();sel=-1;rebuild()}
 function redo(){if(!future.length)return;past.push(wps);wps=future.pop();sel=-1;rebuild()}
 const laps=()=>clamp(Math.round(+lapsIn.value)||3,1,20);
 const trackName=()=>nameIn.value.trim()||'My village loop';
 function build(){if(wps.length<2)return null;
  try{return buildCircuit(world,router,{name:trackName(),laps:laps(),waypoints:wps.map(p=>[p[0],p[1]]),...(editId?{id:editId}:{})})}
  catch(e){console.error(e);return{ok:false,reason:'Sorry, that route could not be worked out. Try moving a point.'}}}
 function rebuild(){dirty=false;result=build();refresh();draw()}
 function refresh(){const ok=!!result?.ok;
  hint.hidden=wps.length>0;bUndo.disabled=!past.length;bRedo.disabled=!future.length;bRev.disabled=wps.length<2;bClear.disabled=!wps.length;bSave.disabled=bTest.disabled=!ok;
  status.classList.toggle('bad',!!result&&!ok);
  status.textContent=!wps.length?'No points yet.':!result?'Add at least one more point to make a loop.':ok?`Loop: ${result.length<1000?Math.round(result.length)+' m':(result.length/1000).toFixed(2)+' km'}, ${wps.length} points`:result.reason||'That route does not work.';
  lanes.replaceChildren(...(ok?[...new Set(result.names||[])].filter(Boolean):[]).map(n=>el('li',null,n)));
  profile.hidden=!ok;if(ok)drawProfile()}
 function drawProfile(){const pts=result.preview||result.def.pts,w=profile.clientWidth||264,h=profile.clientHeight||70,c=profile.getContext('2d');profile.width=w*dpr;profile.height=h*dpr;c.setTransform(dpr,0,0,dpr,0,0);
  const d=[0],y=[];for(let i=0;i<pts.length;i++){if(i)d.push(d[i-1]+Math.hypot(pts[i][0]-pts[i-1][0],pts[i][1]-pts[i-1][1]));y.push(world.heightAt(pts[i][0],pts[i][1]))}
  const lo=Math.min(...y),hi=Math.max(...y),span=Math.max(hi-lo,10),L=d[d.length-1]||1,Y=v=>h-4-(v-lo)/span*(h-18);
  c.beginPath();c.moveTo(0,h);y.forEach((v,i)=>c.lineTo(d[i]/L*w,Y(v)));c.lineTo(w,h);c.closePath();c.fillStyle='#cfdcae';c.fill();c.strokeStyle='#5c7a3a';c.stroke();
  c.fillStyle='#33372e';c.font='11px system-ui,sans-serif';c.fillText(`Height ${Math.round(lo)} to ${Math.round(hi)} m`,4,11)}
 function output(){const def=result.def;def.name=trackName();def.laps=laps();def.waypoints=wps.map(p=>[p[0],p[1]]);def.custom=true;editId=def.id;return def}
 function save(){if(dirty)rebuild();if(!result?.ok)return;emit('save',output());status.textContent='Saved.'}
 function test(){if(dirty)rebuild();if(!result?.ok)return;const def=output();close();emit('test',def)}

 // ---- snapping
 function snapAt(px,py,touch){const [x,z]=toWorld(view,px,py),n=router.snap(x,z,clamp((touch?30:20)/view.s,8,150));if(!n)return null;
  const r=world.nearestRoad(n.x,n.z,r=>!NODRIVE.test(r.kind));return{x:n.x,z:n.z,name:n.name||r?.road.name||'Unnamed lane',road:r?.road}}
 const hitPoint=(px,py,touch)=>{for(let i=wps.length-1;i>=0;i--){const [x,y]=toScreen(view,wps[i][0],wps[i][1]);if(Math.hypot(x-px,y-py)<(touch?24:14))return i}return-1};
 function addAt(px,py,touch){const n=snapAt(px,py,touch);if(!n){status.textContent='No lane there. Click closer to a road.';status.classList.add('bad');return}
  const last=wps[wps.length-1];if(last&&Math.hypot(last[0]-n.x,last[1]-n.z)<1)return;commit([...wps,[n.x,n.z]])}
 const remove=i=>commit(wps.filter((_,k)=>k!==i));

 // ---- base map (cached offscreen, with a margin so panning only blits)
 const MARGIN=.35;
 function path(c,v,pts){for(let i=0;i<pts.length;i++){const x=(pts[i][0]-v.cx)*v.s+v.w/2,y=(pts[i][1]-v.cz)*v.s+v.h/2;i?c.lineTo(x,y):c.moveTo(x,y)}}
 function renderBase(){clearTimeout(timer);timer=0;
  const v={...view,w:view.w*(1+2*MARGIN),h:view.h*(1+2*MARGIN)},c=bg;baseView=v;base.width=Math.round(v.w*dpr);base.height=Math.round(v.h*dpr);
  c.setTransform(dpr,0,0,dpr,0,0);c.fillStyle='#f3eedd';c.fillRect(0,0,v.w,v.h);c.lineJoin=c.lineCap='round';
  const poly=(pts,fill,stroke)=>{c.beginPath();path(c,v,pts);c.closePath();if(fill){c.fillStyle=fill;c.fill()}if(stroke){c.strokeStyle=stroke;c.lineWidth=1;c.stroke()}};
  for(const a of world.areas)if(a.kind!=='water'&&a.kind!=='fountain'&&AREA[a.kind])poly(a.poly,AREA[a.kind]);
  if(v.s>.6){c.fillStyle='#6f9457';for(const a of world.areas)if(a.kind==='wood'||a.kind==='forest'){c.save();c.beginPath();path(c,v,a.poly);c.clip();
     let x0=1e9,x1=-1e9,z0=1e9,z1=-1e9;for(const [x,z] of a.poly){x0=Math.min(x0,x);x1=Math.max(x1,x);z0=Math.min(z0,z);z1=Math.max(z1,z)}
     const [a0,b0]=toWorld(v,0,0),[a1,b1]=toWorld(v,v.w,v.h),st=22;
     for(let z=Math.floor(Math.max(z0,b0)/st)*st;z<Math.min(z1,b1);z+=st)for(let x=Math.floor(Math.max(x0,a0)/st)*st+((z/st)&1)*st/2;x<Math.min(x1,a1);x+=st){const [px,py]=toScreen(v,x,z);c.beginPath();c.arc(px,py,Math.min(3.5,v.s*2),0,7);c.fill()}
     c.restore()}}
  contourCache||=contours(world);
  for(const major of[false,true]){c.beginPath();for(const [a,b,m] of contourCache)if(m===major)path(c,v,[a,b]);c.strokeStyle=major?'#b4793a99':'#b4793a55';c.lineWidth=major?1.3:.8;c.stroke()}
  for(const a of world.areas)if(a.kind==='water'||a.kind==='fountain')poly(a.poly,AREA.water,'#4f8fb5');
  for(const l of world.lines){c.beginPath();path(c,v,l.pts);c.strokeStyle=l.kind==='stream'?'#5b9fc8':l.kind==='cliff'?'#8a7a66':'#7ea365';c.lineWidth=l.kind==='stream'?2:3;c.setLineDash(l.kind==='tree_row'?[1,7]:[]);c.stroke()}
  const k=clamp(Math.pow(v.s,.6),.5,3.2),roads=[...world.roads].sort((a,b)=>ORDER.indexOf(a.kind)-ORDER.indexOf(b.kind));
  for(const casing of[true,false])for(const r of roads){const st=ROAD[r.kind]||ROAD.service;if(casing&&!st[2])continue;c.beginPath();path(c,v,r.pts);c.setLineDash(!casing&&st[3]?st[3]:[]);c.strokeStyle=casing?st[2]:st[1];c.lineWidth=st[0]*k*(st[2]?1:.9)+(casing?2:0);c.stroke()}
  c.setLineDash([]);
  if(v.s>.25)for(const b of world.buildings)poly(b.poly,b.kind==='church'?'#8d6f66':PUB.test(b.name||'')?'#c0714f':'#c4a993','#8a725f');
  labels(c,v)}
 function labels(c,v){const taken=[];
  const free=(x,y,w,h)=>{if(taken.some(t=>x<t[0]+t[2]&&x+w>t[0]&&y<t[1]+t[3]&&y+h>t[1]))return false;taken.push([x,y,w,h]);return true};
  const text=(s,x,y,font,col)=>{c.font=font;const w=c.measureText(s).width;if(!free(x-w/2,y-9,w,18))return;c.textAlign='center';c.textBaseline='middle';c.lineWidth=3.5;c.strokeStyle='#fbf8eccc';c.strokeText(s,x,y);c.fillStyle=col;c.fillText(s,x,y)};
  const seen=new Set();
  for(const p of world.pois)if(p.name&&(p.kind==='village'||p.kind==='hamlet')){const [x,y]=toScreen(v,p.p[0],p.p[1]);seen.add(p.name);text(p.name.toUpperCase(),x,y,'bold 15px Georgia,serif','#3b3428')}
  const named=[...world.pois.map(p=>[p.name,p.p,p.kind]),...world.buildings.map(b=>[b.name,b.poly[0],b.kind])].filter(n=>n[0]).sort((a,b)=>PUB.test(b[0])-PUB.test(a[0]));
  for(const [name,p,kind] of named){if(seen.has(name))continue;const pub=kind==='pub'||PUB.test(name);if(v.s<(pub?.25:.9))continue;seen.add(name);const [x,y]=toScreen(v,p[0],p[1]);
   text(pub?'🍺 '+name:name,x,y-9,pub?'bold 12px Georgia,serif':'italic 11px Georgia,serif',pub?'#8a3215':'#4a4438')}
  // lane names, letter by letter along the road
  const placed={};
  for(const r of world.roads){if(!r.name||v.s<(r.kind==='primary'?.12:.3))continue;const p=r.pts.map(q=>toScreen(v,q[0],q[1]));let len=0;const d=[0];for(let i=1;i<p.length;i++)d.push(len+=Math.hypot(p[i][0]-p[i-1][0],p[i][1]-p[i-1][1]));
   c.font='italic 12px Georgia,serif';const tw=c.measureText(r.name).width;if(len<tw+8)continue;
   const at=s=>{let i=1;while(i<d.length-1&&d[i]<s)i++;const f=(s-d[i-1])/(d[i]-d[i-1]||1);return[p[i-1][0]+(p[i][0]-p[i-1][0])*f,p[i-1][1]+(p[i][1]-p[i-1][1])*f]};
   const [mx,my]=at(len/2);if(mx<0||my<0||mx>v.w||my>v.h||(placed[r.name]||[]).some(q=>Math.hypot(q[0]-mx,q[1]-my)<350)||!free(mx-tw/2,my-8,tw,16))continue;(placed[r.name]||=[]).push([mx,my]);
   const flip=at((len+tw)/2)[0]<at((len-tw)/2)[0];let s=(len-tw)/2;c.textAlign='center';c.textBaseline='middle';
   for(const ch of r.name){const w=c.measureText(ch).width,m=flip?len-s-w/2:s+w/2,a=at(clamp(m-3,0,len)),b=at(clamp(m+3,0,len)),q=at(m);
    c.save();c.translate(q[0],q[1]);c.rotate(Math.atan2(b[1]-a[1],b[0]-a[0])+(flip?Math.PI:0));c.lineWidth=3;c.strokeStyle='#fffbe9';c.strokeText(ch,0,0);c.fillStyle='#2f2b22';c.fillText(ch,0,0);c.restore();s+=w}}}

 // ---- frame
 function draw(){if(isOpen&&!raf)raf=requestAnimationFrame(frame)}
 function frame(){raf=0;if(!isOpen)return;if(dirty){dirty=false;result=build();refresh()}
  let stale=!baseView;
  if(baseView){const bx=Math.abs(view.cx-baseView.cx)*view.s,by=Math.abs(view.cz-baseView.cz)*view.s;
   if(view.s!==baseView.s||bx>view.w*MARGIN||by>view.h*MARGIN){if(!timer)timer=setTimeout(()=>{timer=0;renderBase();draw()},90)}}
  if(stale)renderBase();
  g.setTransform(dpr,0,0,dpr,0,0);g.fillStyle='#efe9da';g.fillRect(0,0,view.w,view.h);
  const [ox,oy]=toWorld(baseView,0,0),[tx,ty]=toScreen(view,ox,oy),k=view.s/baseView.s;g.drawImage(base,tx,ty,baseView.w*k,baseView.h*k);
  g.lineJoin=g.lineCap='round';
  if(hover?.road){g.beginPath();path(g,view,hover.road.pts);g.strokeStyle='#8a4fd088';g.lineWidth=10;g.stroke()}
  drawRoute();
  wps.forEach((p,i)=>{const [x,y]=toScreen(view,p[0],p[1]);g.beginPath();g.arc(x,y,i===sel?14:11,0,7);g.fillStyle=i?'#5b3aa0':'#2f7d3f';g.fill();g.lineWidth=2;g.strokeStyle='#fff';g.stroke();g.fillStyle='#fff';g.font='bold 12px system-ui,sans-serif';g.textAlign='center';g.textBaseline='middle';g.fillText(String(i+1),x,y)});
  if(hover){const [x,y]=toScreen(view,hover.x,hover.z);g.beginPath();g.arc(x,y,6,0,7);g.strokeStyle='#5b3aa0';g.lineWidth=2.5;g.stroke();
   g.font='bold 13px Georgia,serif';g.textAlign='left';g.textBaseline='middle';const w=g.measureText(hover.name).width;g.fillStyle='#fffdf2ee';g.fillRect(x+12,y-26,w+12,20);g.fillStyle='#33372e';g.fillText(hover.name,x+18,y-16)}
  if(document.activeElement===cv){const x=view.w/2,y=view.h/2;g.beginPath();g.moveTo(x-8,y);g.lineTo(x+8,y);g.moveTo(x,y-8);g.lineTo(x,y+8);g.strokeStyle='#33372e';g.lineWidth=1;g.stroke()}
  furniture()}
 function drawRoute(){const ok=result?.ok,pts=result?.preview||result?.def?.pts;if(!pts||pts.length<2)return;
  g.beginPath();path(g,view,pts);if(ok)g.closePath();g.setLineDash(ok?[]:[8,8]);g.strokeStyle=ok?'#ffffffcc':'#c23a22';g.lineWidth=ok?9:4;g.stroke();if(ok){g.strokeStyle='#7b3fc4';g.lineWidth=5;g.stroke()}g.setLineDash([]);
  if(!ok)return;let run=40;g.strokeStyle='#fff';g.lineWidth=2;
  for(let i=1;i<pts.length;i++){const a=toScreen(view,pts[i-1][0],pts[i-1][1]),b=toScreen(view,pts[i][0],pts[i][1]);run+=Math.hypot(b[0]-a[0],b[1]-a[1]);if(run<70)continue;run=0;
   g.save();g.translate(b[0],b[1]);g.rotate(Math.atan2(b[1]-a[1],b[0]-a[0]));g.beginPath();g.moveTo(-3,-4);g.lineTo(2,0);g.lineTo(-3,4);g.stroke();g.restore()}
  const d=result.def?.pts||pts,a=toScreen(view,d[0][0],d[0][1]),b=toScreen(view,d[1][0],d[1][1]);g.save();g.translate(a[0],a[1]);g.rotate(Math.atan2(b[1]-a[1],b[0]-a[0]));
  for(let i=0;i<8;i++)for(let j=0;j<2;j++){g.fillStyle=(i+j)&1?'#111':'#fff';g.fillRect(j*4-4,i*4-16,4,4)}
  g.fillStyle='#111';g.beginPath();g.moveTo(8,-6);g.lineTo(18,0);g.lineTo(8,6);g.fill();g.restore()}
 function furniture(){const H=view.h;
  g.fillStyle='#fffdf2dd';g.beginPath();g.arc(32,36,20,0,7);g.fill();g.fillStyle='#33372e';g.beginPath();g.moveTo(32,19);g.lineTo(38,38);g.lineTo(32,33);g.lineTo(26,38);g.fill();g.font='bold 12px Georgia,serif';g.textAlign='center';g.textBaseline='middle';g.fillText('N',32,47);
  const m=[10,20,50,100,200,500,1000,2000].filter(m=>m*view.s<=140).pop()||10,w=m*view.s,y=H-30;
  g.fillStyle='#fffdf2dd';g.fillRect(8,y-20,w+24,44);for(let i=0;i<4;i++){g.fillStyle=i&1?'#fff':'#33372e';g.fillRect(16+i*w/4,y,w/4,6)}g.strokeStyle='#33372e';g.lineWidth=1;g.strokeRect(16,y,w,6);
  g.fillStyle='#33372e';g.font='11px system-ui,sans-serif';g.textAlign='left';g.fillText(m<1000?m+' m':m/1000+' km',16,y-9);g.fillText('© OpenStreetMap contributors',16,y+16)}
 function setView(v){view=v;draw()}
 function resize(){dpr=window.devicePixelRatio||1;view={...view,w:box.clientWidth||window.innerWidth,h:box.clientHeight||window.innerHeight};cv.width=Math.round(view.w*dpr);cv.height=Math.round(view.h*dpr);baseView=null;draw()}

 // ---- input
 const local=e=>{const r=cv.getBoundingClientRect();return[e.clientX-r.left,e.clientY-r.top]};
 const endPress=()=>{if(gesture?.press)clearTimeout(gesture.press)};
 function down(e){if(e.button>1)return;e.preventDefault();cv.focus?.({preventScroll:true});cv.setPointerCapture?.(e.pointerId);const p=local(e);pointers.set(e.pointerId,p);
  if(pointers.size>1){endPress();if(gesture?.type==='point'&&gesture.moved){wps=gesture.before;dirty=true}const [a,b]=[...pointers.values()];gesture={type:'pinch',d:Math.hypot(a[0]-b[0],a[1]-b[1]),m:[(a[0]+b[0])/2,(a[1]+b[1])/2]};hover=null;draw();return}
  const touch=e.pointerType==='touch',i=e.button===0?hitPoint(p[0],p[1],touch):-1;
  gesture={type:i>=0?'point':'pan',i,start:p,last:p,moved:false,touch,before:wps,add:e.button===0};
  if(i>=0){sel=i;if(touch){const me=gesture;me.press=setTimeout(()=>{if(gesture===me&&!me.moved){gesture={type:'done'};remove(i)}},550)}}
  draw()}
 function move(e){const p=local(e);
  if(!pointers.has(e.pointerId)){if(e.pointerType!=='touch'){hover=hitPoint(p[0],p[1])>=0?null:snapAt(p[0],p[1]);draw()}return}
  pointers.set(e.pointerId,p);if(!gesture)return;
  if(gesture.type==='pinch'){if(pointers.size<2)return;const [a,b]=[...pointers.values()],d=Math.hypot(a[0]-b[0],a[1]-b[1]),m=[(a[0]+b[0])/2,(a[1]+b[1])/2],v=zoomAt(view,gesture.m[0],gesture.m[1],d/(gesture.d||d));
   v.cx-=(m[0]-gesture.m[0])/v.s;v.cz-=(m[1]-gesture.m[1])/v.s;gesture.d=d;gesture.m=m;setView(v);return}
  if(!gesture.start)return;
  if(!gesture.moved&&Math.hypot(p[0]-gesture.start[0],p[1]-gesture.start[1])<(gesture.touch?10:4))return;
  gesture.moved=true;endPress();
  if(gesture.type==='pan'){hover=null;setView({...view,cx:view.cx-(p[0]-gesture.last[0])/view.s,cz:view.cz-(p[1]-gesture.last[1])/view.s})}
  else{const n=snapAt(p[0],p[1],gesture.touch);if(n){hover=n;wps=gesture.before.map((w,k)=>k===gesture.i?[n.x,n.z]:w);dirty=true;draw()}}
  gesture.last=p}
 function up(e){if(!pointers.delete(e.pointerId))return;endPress();const G=gesture;
  if(G?.type==='pinch'){gesture=pointers.size?{type:'done'}:null;return}
  gesture=null;if(!G)return;
  if(G.type==='point'&&G.moved){const next=wps;wps=G.before;if(e.type==='pointercancel')rebuild();else{commit(next);sel=G.i}}
  else if(G.type==='pan'&&!G.moved&&G.add&&e.type==='pointerup')addAt(G.start[0],G.start[1],G.touch);
  draw()}
 function context(e){e.preventDefault();const p=local(e),i=hitPoint(p[0],p[1]);if(i>=0&&!pointers.size)remove(i);else if(i>=0&&gesture&&!gesture.touch){endPress();gesture={type:'done'};remove(i)}}
 function wheel(e){e.preventDefault();const p=local(e),d=e.deltaY*(e.deltaMode===1?16:1);setView(zoomAt(view,p[0],p[1],Math.exp(-clamp(d,-200,200)*(e.ctrlKey?.01:.0018))))}
 function key(e){e.stopPropagation();const k=e.key,typing=e.target===nameIn||e.target===lapsIn;
  if(k==='Escape'){e.preventDefault();userClose();return}
  if(typing)return;
  if(e.ctrlKey||e.metaKey){const l=k.toLowerCase();if(l==='z'){e.preventDefault();e.shiftKey?redo():undo()}else if(l==='y'){e.preventDefault();redo()}return}
  const pan={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]}[k];
  if(pan){e.preventDefault();setView({...view,cx:view.cx+pan[0]*60/view.s,cz:view.cz+pan[1]*60/view.s});if(e.target===cv)hover=snapAt(view.w/2,view.h/2)}
  else if(k==='+'||k==='=')setView(zoomAt(view,view.w/2,view.h/2,1.25));
  else if(k==='-')setView(zoomAt(view,view.w/2,view.h/2,.8));
  else if((k==='Enter'||k===' ')&&e.target===cv){e.preventDefault();addAt(view.w/2,view.h/2)}
  else if((k==='Delete'||k==='Backspace')&&wps.length){e.preventDefault();remove(sel>=0?sel:wps.length-1)}}

 function open(def){if(isOpen)close();isOpen=true;box.hidden=false;
  past=[];future=[];sel=-1;hover=null;gesture=null;pointers.clear();editId=def?.custom?def.id:null;
  wps=(def?.waypoints||[]).map(p=>[p[0],p[1]]);nameIn.value=def?.name||'';lapsIn.value=def?.laps||3;
  ac=new AbortController();const o={signal:ac.signal};
  cv.addEventListener('pointerdown',down,o);cv.addEventListener('pointermove',move,o);cv.addEventListener('pointerup',up,o);cv.addEventListener('pointercancel',up,o);
  cv.addEventListener('pointerleave',()=>{if(!pointers.size){hover=null;draw()}},o);cv.addEventListener('contextmenu',context,o);cv.addEventListener('wheel',wheel,{...o,passive:false});
  cv.addEventListener('focus',draw,o);cv.addEventListener('blur',draw,o);
  nameIn.addEventListener('change',rebuild,o);lapsIn.addEventListener('change',rebuild,o);
  window.addEventListener('keydown',key,{...o,capture:true});window.addEventListener('resize',resize,o);
  dpr=window.devicePixelRatio||1;view.w=box.clientWidth||window.innerWidth;view.h=box.clientHeight||window.innerHeight;
  hint.textContent=document.body.classList?.contains('touch')?'Tap a lane to drop a point. Hold a point to remove it':'Click a lane to drop your first point';
  const home=world.pois.find(p=>p.name==='Crazies Hill');
  view=wps.length>1?fitView(def.pts||wps,view.w,view.h,view.w>700?180:40):{...view,cx:home?.p[0]??0,cz:home?.p[1]??0,s:clamp(view.w/1400,.4,1.2)};
  resize();rebuild();cv.focus?.({preventScroll:true})}
 function close(){if(!isOpen)return;isOpen=false;box.hidden=true;ac.abort();ac=null;endPress();gesture=null;pointers.clear();clearTimeout(timer);timer=0;cancelAnimationFrame(raf);raf=0;baseView=null;base.width=base.height=0}
 function userClose(){close();emit('close')}
 return{open,close,on}
}
