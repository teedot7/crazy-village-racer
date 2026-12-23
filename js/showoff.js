// Drift scoring (always), plus speed traps and golden conkers (free roam only).
import * as THREE from 'three';
import {clamp,rng} from './geo.js';

const KEY_TRAPS='vr-showoff-traps',KEY_TOKENS='vr-showoff-conkers',KEY_DRIFT='vr-showoff-drift';
const N_TRAPS=6,N_TOKENS=30,BANK_AFTER=1.2,HARD_HIT=0.3,SLIP_MIN=0.2,SPEED_MIN=6,MPH=2.23694;
const FAST=['primary','tertiary','unclassified'];
const TOKEN_KINDS=['primary','tertiary','unclassified','residential','service','track','bridleway'];
const load=(k,d)=>{try{const v=JSON.parse(globalThis.localStorage.getItem(k));return v??d}catch{return d}};
const save=(k,v)=>{try{globalThis.localStorage.setItem(k,JSON.stringify(v))}catch{}};
const CSS=`.vr-so{position:absolute;left:14px;top:34%;pointer-events:none;font:600 13px system-ui,sans-serif;color:#fff;text-shadow:0 1px 3px #000;z-index:6;max-width:190px}
.vr-so div{display:none;background:rgba(20,24,16,.55);border-radius:8px;padding:4px 9px;margin-bottom:5px;width:max-content}
.vr-so div.on{display:block}.vr-so b{color:#ffd34d;font-size:19px}.vr-so .lost b{color:#ff7a5c}
body.touch .vr-so{left:calc(10px + env(safe-area-inset-left));top:calc(300px + env(safe-area-inset-top))}
@media (max-width:700px),(max-height:500px){body.touch .vr-so{top:calc(166px + env(safe-area-inset-top));font-size:12px}body.touch .vr-so b{font-size:15px}body.touch .vr-so div{margin-bottom:3px;padding:3px 8px}}
@media (orientation:portrait) and (max-width:600px){body.touch .vr-so{top:calc(228px + env(safe-area-inset-top))}}`;

function segments(world,kinds){const out=[];for(const r of world.roads){if(!kinds.includes(r.kind))continue;for(let i=1;i<r.pts.length;i++){const a=r.pts[i-1],b=r.pts[i],len=Math.hypot(b[0]-a[0],b[1]-a[1]);if(len>0.5)out.push({r,a,b,len,tx:(b[0]-a[0])/len,tz:(b[1]-a[1])/len})}}return out}

/** true if (x,z) is more than road.width/2+1 from every road and clear of every circuit */
function clearSpot(world,x,z){
 for(const r of world.roads){const m=r.width/2+1;for(let i=1;i<r.pts.length;i++){const a=r.pts[i-1],b=r.pts[i],dx=b[0]-a[0],dz=b[1]-a[1],t=clamp(((x-a[0])*dx+(z-a[1])*dz)/(dx*dx+dz*dz||1),0,1);if(Math.hypot(x-a[0]-dx*t,z-a[1]-dz*t)<=m)return false}}
 for(const c of world.circuits)if(c.project(x,z).dist<=c.width/2+1.5)return false;
 return true}

export function placeTraps(world){
 const segs=segments(world,FAST).filter(s=>s.len>=8).sort((p,q)=>q.len-p.len),out=[];
 for(let spacing=450;spacing>=50&&out.length<N_TRAPS;spacing*=0.7)
  for(const s of segs){if(out.length>=N_TRAPS)break;
   const px=(s.a[0]+s.b[0])/2,pz=(s.a[1]+s.b[1])/2;
   if(out.some(o=>Math.hypot(o.px-px,o.pz-pz)<spacing))continue;
   const off=s.r.width/2+1.7;
   for(const side of[-1,1]){const x=px-s.tz*off*side,z=pz+s.tx*off*side;
    if(!clearSpot(world,x,z))continue;
    out.push({id:'trap'+out.length,name:s.r.name||'Country lane',x,z,px,pz,tx:s.tx,tz:s.tz,half:s.r.width/2+1,side});break}}
 return out}

export function placeTokens(world){
 const R=rng(3017),pool=[];
 for(const s of segments(world,TOKEN_KINDS))for(let d=4;d<s.len;d+=12){
  const off=(R()*2-1)*s.r.width*0.4,x=s.a[0]+s.tx*d-s.tz*off,z=s.a[1]+s.tz*d+s.tx*off;pool.push([x,z])}
 for(let i=pool.length-1;i>0;i--){const j=R()*(i+1)|0,t=pool[i];pool[i]=pool[j];pool[j]=t}
 const out=[];
 for(let spacing=320;spacing>4&&out.length<N_TOKENS;spacing*=0.8)
  for(const p of pool){if(out.length>=N_TOKENS)break;if(!out.some(o=>Math.hypot(o[0]-p[0],o[1]-p[1])<spacing))out.push(p)}
 return out}

export function createShowoff(root,scene,world){
 const doc=globalThis.document,subs={score:[],trap:[],token:[]};
 const emit=(n,d)=>{for(const f of subs[n])f(d)};
 const group=new THREE.Group();group.name='showoff';group.visible=false;

 // speed camera posts: two instanced meshes
 const traps=placeTraps(world),best=load(KEY_TRAPS,{}),dummy=new THREE.Object3D();
 const poles=new THREE.InstancedMesh(new THREE.CylinderGeometry(0.09,0.12,2.6,6).translate(0,1.3,0),new THREE.MeshLambertMaterial({color:0x777c80}),traps.length);
 const heads=new THREE.InstancedMesh(new THREE.BoxGeometry(0.5,0.55,0.75).translate(0,2.75,0),new THREE.MeshLambertMaterial({color:0xf2c21a}),traps.length);
 traps.forEach((t,i)=>{dummy.position.set(t.x,world.heightAt(t.x,t.z),t.z);dummy.rotation.set(0,Math.atan2(t.tx,t.tz),0);dummy.updateMatrix();poles.setMatrixAt(i,dummy.matrix);heads.setMatrixAt(i,dummy.matrix);t.prev=0;t.cool=0});
 poles.frustumCulled=heads.frustumCulled=false;group.add(poles,heads);

 // golden conkers
 const spots=placeTokens(world),got=new Set(load(KEY_TOKENS,[]).filter(i=>i>=0&&i<spots.length));
 const conkers=new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.45,0),new THREE.MeshStandardMaterial({color:0xffc52e,emissive:0x8a5200,metalness:0.55,roughness:0.3,flatShading:true}),spots.length);
 const ys=spots.map(p=>world.heightAt(p[0],p[1])+1);
 conkers.frustumCulled=false;group.add(conkers);scene?.add(group);
 let spin=0;
 function placeConkers(){for(let i=0;i<spots.length;i++){const p=spots[i];dummy.position.set(p[0],ys[i]+Math.sin(spin*1.3+i)*0.15,p[1]);dummy.rotation.set(0.35,spin+i,0);dummy.scale.setScalar(got.has(i)?0:1);dummy.updateMatrix();conkers.setMatrixAt(i,dummy.matrix)}dummy.scale.setScalar(1);conkers.instanceMatrix.needsUpdate=true}
 placeConkers();

 // popup
 let box=null,elDrift,elMsg,elCount;
 if(doc&&root){
  if(!doc.getElementById('vr-so-css')){const s=doc.createElement('style');s.id='vr-so-css';s.textContent=CSS;doc.head.appendChild(s)}
  box=doc.createElement('div');box.className='vr-so';
  elDrift=doc.createElement('div');elMsg=doc.createElement('div');elCount=doc.createElement('div');
  box.append(elDrift,elMsg,elCount);root.appendChild(box)}
 const show=(el,html,cls='')=>{if(!el)return;if(el._h!==html){el._h=html;el.innerHTML=html}const c=html?'on '+cls:'';if(el.className!==c)el.className=c};

 let active=true,score=0,mult=1,drifting=0,idle=0,msgT=0,shownScore=-1,shownMult=0,shownCount=-1,total=load(KEY_DRIFT,0),lx=null,lz=0;
 const message=(html,cls)=>{show(elMsg,html,cls);msgT=2.2};
 const clearCombo=()=>{score=0;mult=1;drifting=0;idle=0;shownScore=-1;show(elDrift,'')};
 function drift(dt,s){
  const v=Math.abs(s.speed||0),slip=s.slip||0;
  if(score>0&&s.hit>HARD_HIT){const lost=Math.round(score);clearCombo();message(`Combo lost <b>${lost}</b>`,'lost');emit('score',{type:'lost',points:lost,total});return}
  if(slip>SLIP_MIN&&v>SPEED_MIN){idle=0;drifting+=dt;mult=Math.min(5,1+(drifting/2|0));score+=slip*v*mult*dt*5}
  else if(score>0){idle+=dt;if(idle>=BANK_AFTER){const points=Math.round(score),m=mult;clearCombo();
   if(points>0){total+=points;save(KEY_DRIFT,total);message(`Banked <b>${points}</b>`);emit('score',{type:'bank',points,mult:m,total})}}}
  const n=Math.round(score);
  if(n>0&&(n!==shownScore||mult!==shownMult)){shownScore=n;shownMult=mult;show(elDrift,`Drift <b>${n}</b> ×${mult}`)}}
 function speedTraps(dt,s){
  for(let i=0;i<traps.length;i++){const t=traps[i],dx=s.x-t.px,dz=s.z-t.pz,along=dx*t.tx+dz*t.tz,lat=Math.abs(dz*t.tx-dx*t.tz),prev=t.prev;
   const near=lat<=t.half&&Math.abs(along)<8;t.prev=near?along:0;if(t.cool>0)t.cool-=dt;
   if(!near||t.cool>0||prev===0||(prev<0)===(along<0))continue;
   const mph=Math.round(Math.abs(s.speed||0)*MPH);if(mph<5)continue;
   t.cool=3;const record=mph>(best[t.id]||0);if(record){best[t.id]=mph;save(KEY_TRAPS,best)}
   message(`${record?'New record':'Speed trap'} <b>${mph}</b> mph`);emit('trap',{id:t.id,name:t.name,mph,best:best[t.id],record})}}
 function tokens(s){
  for(let i=0;i<spots.length;i++){if(got.has(i))continue;const dx=s.x-spots[i][0],dz=s.z-spots[i][1];if(dx*dx+dz*dz>9)continue;
   got.add(i);save(KEY_TOKENS,[...got]);message(`Golden conker! <b>${got.size}/${spots.length}</b>`);emit('token',{index:i,count:got.size,total:spots.length})}}

 return{
  group,traps,tokens:spots,
  get count(){return got.size},get best(){return best},get driftTotal(){return total},
  update(dt,state,mode){
   const free=mode==='free';group.visible=active&&free;
   if(!active||!state)return;
   if(msgT>0&&(msgT-=dt)<=0)show(elMsg,'');
   // a jump (reset, garage, restart) must not trigger a trap
   if(lx!==null&&Math.hypot(state.x-lx,state.z-lz)>20)for(let i=0;i<traps.length;i++)traps[i].prev=0;
   lx=state.x;lz=state.z;
   drift(dt,state);
   if(free){spin+=dt*2;speedTraps(dt,state);tokens(state);placeConkers()}
   const c=free?got.size:-1;
   if(c!==shownCount){shownCount=c;show(elCount,free?`Conkers <b>${c}</b> / ${spots.length}`:'')}},
  /** drop the unbanked combo; saved records and conkers stay */
  reset(){clearCombo();show(elMsg,'');msgT=0;lx=null;for(const t of traps){t.prev=0;t.cool=0}},
  on(type,fn){subs[type]?.push(fn)},
  setActive(b){active=!!b;if(box)box.style.display=active?'':'none';if(!active){group.visible=false;clearCombo()}}
 };
}
