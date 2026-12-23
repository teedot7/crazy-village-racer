// Road graph, waypoint -> circuit builder, extra built-in tracks and custom track storage. Pure logic, no DOM.
const COST={primary:1.3,tertiary:1,tertiary_link:1,unclassified:1,residential:1,service:2.6,track:1.8,bridleway:2.2};
const SPLIT=40,SNAP=80,WIDTH=7,STEP=3,USED=12,SPUR=400,MIN_LEN=400,MAX_LEN=15000,MAX_RETRACE=.12,KEY='villageRacer.customTracks';
const hyp=Math.hypot;

export class Router{
 constructor(world){
  this.world=world;const ids=new Map(),P=this.nodes=[],E=this.edges=[],adj=this.adj=[];
  const node=(x,z)=>{const k=x+','+z;let i=ids.get(k);if(i===undefined){i=P.length;ids.set(k,i);P.push([x,z]);adj.push([])}return i};
  for(const r of world.roads){if(!(r.kind in COST))continue;
   let total=0;for(let i=1;i<r.pts.length;i++)total+=hyp(r.pts[i][0]-r.pts[i-1][0],r.pts[i][1]-r.pts[i-1][1]);
   // short unnamed/dead-end service roads are usually private drives
   const m=r.kind==='service'&&total<200?5:COST[r.kind];
   for(let i=1;i<r.pts.length;i++){const a=r.pts[i-1],b=r.pts[i],n=Math.ceil(hyp(b[0]-a[0],b[1]-a[1])/SPLIT)||1;let p=node(a[0],a[1]);
    for(let k=1;k<=n;k++){const q=k===n?node(b[0],b[1]):node(a[0]+(b[0]-a[0])*k/n,a[1]+(b[1]-a[1])*k/n);
     if(q!==p){const len=hyp(P[q][0]-P[p][0],P[q][1]-P[p][1]),id=E.length;E.push({a:p,b:q,len,cost:len*m,name:r.name});adj[p].push(q,id);adj[q].push(p,id)}p=q}}}
  // only the main connected network is snappable, so every pair of snaps has a route
  const comp=new Int32Array(P.length).fill(-1);let main=0,size=0;
  for(let s=0,c=0;s<P.length;s++){if(comp[s]>=0)continue;const st=[s];comp[s]=c;let n=0;while(st.length){const u=st.pop(),l=adj[u];n++;for(let i=0;i<l.length;i+=2)if(comp[l[i]]<0){comp[l[i]]=c;st.push(l[i])}}if(n>size){size=n;main=c}c++}
  this._live=E.filter(e=>comp[e.a]===main);
  this._dist=new Float64Array(P.length);this._prev=new Int32Array(P.length);this._via=new Int32Array(P.length);
 }
 /** nearest network node to (x,z): {node,x,z,name} or null */
 snap(x,z,maxDist=SNAP){
  let best=null,bd=maxDist,bt=0;const P=this.nodes;
  for(const e of this._live){const a=P[e.a],b=P[e.b],dx=b[0]-a[0],dz=b[1]-a[1];let t=((x-a[0])*dx+(z-a[1])*dz)/(dx*dx+dz*dz||1);t=t<0?0:t>1?1:t;
   const d=hyp(x-a[0]-dx*t,z-a[1]-dz*t);if(d<=bd){bd=d;best=e;bt=t}}
  if(!best)return null;const n=bt<.5?best.a:best.b;return{node:n,x:P[n][0],z:P[n][1],name:best.name}
 }
 /** cheapest path; edges in avoidEdges (Set of edge ids) are heavily penalised. {pts,length,names,nodes,edges} or null */
 route(a,b,avoidEdges){
  const n=this.nodes.length;if(!(a>=0&&a<n&&b>=0&&b<n))return null;
  const D=this._dist.fill(Infinity),pr=this._prev,via=this._via,hk=[0],hv=[a];D[a]=0;
  while(hv.length){
   const k=hk[0],u=hv[0],lk=hk.pop(),lv=hv.pop(),m=hv.length;
   if(m){let i=0;for(;;){let c=2*i+1;if(c>=m)break;if(c+1<m&&hk[c+1]<hk[c])c++;if(hk[c]>=lk)break;hk[i]=hk[c];hv[i]=hv[c];i=c}hk[i]=lk;hv[i]=lv}
   if(u===b)break;if(k>D[u])continue;
   const l=this.adj[u];for(let j=0;j<l.length;j+=2){const v=l[j],id=l[j+1],d=k+this.edges[id].cost*(avoidEdges&&avoidEdges.has(id)?USED:1);
    if(d<D[v]){D[v]=d;pr[v]=u;via[v]=id;let i=hv.length;while(i){const p=(i-1)>>1;if(hk[p]<=d)break;hk[i]=hk[p];hv[i]=hv[p];i=p}hk[i]=d;hv[i]=v}}
  }
  if(D[b]===Infinity)return null;
  const nodes=[b],edges=[];for(let u=b;u!==a;u=pr[u]){edges.push(via[u]);nodes.push(pr[u])}nodes.reverse();edges.reverse();
  let length=0;for(const id of edges)length+=this.edges[id].len;
  return{pts:nodes.map(i=>this.nodes[i].slice()),length,names:this._names(edges),nodes,edges}
 }
 _names(edges){const o=[];for(const id of edges){const s=this.edges[id].name;if(s&&!o.includes(s))o.push(s)}return o}
}

const loopLength=p=>{let L=0;for(let i=0;i<p.length;i++){const a=p[i],b=p[(i+1)%p.length];L+=hyp(b[0]-a[0],b[1]-a[1])}return L};
function resample(p,st){
 const n=p.length,seg=p.map((a,i)=>{const b=p[(i+1)%n];return hyp(b[0]-a[0],b[1]-a[1])}),L=seg.reduce((s,v)=>s+v,0),c=Math.max(3,Math.round(L/st)),s=L/c,o=[];
 for(let i=0,k=0,acc=0;i<c;i++){const t=i*s;while(k<n-1&&acc+seg[k]<t)acc+=seg[k++];const f=seg[k]?(t-acc)/seg[k]:0,a=p[k],b=p[(k+1)%n];o.push([a[0]+(b[0]-a[0])*f,a[1]+(b[1]-a[1])*f])}
 return o
}
const relax=(p,i)=>{const n=p.length,a=p[(i+n-1)%n],q=p[i],b=p[(i+1)%n];return[(a[0]+2*q[0]+b[0])/4,(a[1]+2*q[1]+b[1])/4]};
function radius(p,i){const n=p.length,a=p[(i+n-1)%n],b=p[i],c=p[(i+1)%n],ux=b[0]-a[0],uz=b[1]-a[1],vx=c[0]-b[0],vz=c[1]-b[1],cr=Math.abs(ux*vz-uz*vx),
 A=hyp(ux,uz),B=hyp(vx,vz),C=hyp(c[0]-a[0],c[1]-a[1]);if(cr<1e-9)return ux*vx+uz*vz<0?0:1e9;return A*B*C/(2*cr)}
/** smooth, then keep easing any corner tighter than 4m. Returns null if it cannot be made driveable. */
function smooth(raw){
 let p=resample(raw,STEP);for(let k=0;k<2;k++)p=p.map((_,i)=>relax(p,i));p=resample(p,STEP);
 for(let it=0;it<60;it++){
  const bad=[];for(let i=0;i<p.length;i++)if(radius(p,i)<3.7)bad.push(i);
  if(!bad.length)return p;
  const n=p.length;for(let pass=0;pass<3;pass++)for(const i of bad)for(let j=-2;j<=2;j++){const k=(i+j+n)%n;p[k]=relax(p,k)}
  p=resample(p,STEP)
 }
 return null
}
function startOnStraight(p){
 const N=p.length;let best=0,bs=1e9;
 for(let i=0;i<N;i++){let c=0;for(let j=-25;j<15;j++){const a=p[(i+j+N*9)%N],b=p[(i+j+1+N*9)%N],d=p[(i+j+2+N*9)%N];c+=Math.abs(Math.atan2((b[0]-a[0])*(d[1]-b[1])-(b[1]-a[1])*(d[0]-b[0]),(b[0]-a[0])*(d[0]-b[0])+(b[1]-a[1])*(d[1]-b[1])))}if(c<bs){bs=c;best=i}}
 return[...p.slice(best),...p.slice(0,best)]
}
/** drop out-and-back excursions (cyclic node list); returns the length of the longest one (metres) */
function trimSpurs(seq,P){
 let worst=0;const run=new Map(); // spur length hanging off each node
 for(let again=true;again;){again=false;
  for(let i=0;i<seq.length&&seq.length>2;i++){const n=seq.length,l=(i+n-1)%n,r=(i+1)%n,u=seq[l],t=seq[i];
   if(u!==seq[r])continue;
   const d=(run.get(t)||0)+hyp(P[t][0]-P[u][0],P[t][1]-P[u][1]);run.set(u,Math.max(run.get(u)||0,d));if(d>worst)worst=d;
   if(r>i)seq.splice(i,2);else{seq.splice(i,1);seq.splice(r,1)}
   again=true;i=Math.max(-1,i-3)}}
 return worst
}

/** {name,laps,waypoints:[[x,z]],id?} -> {ok,def,reason,preview,length,names}. Never throws. */
export function buildCircuit(world,router,opts){
 let preview=[],length=0,names=[];
 const fail=reason=>({ok:false,def:null,reason,preview,length:Math.round(length),names});
 try{
  const{name,laps,waypoints,id}=opts||{};
  if(!Array.isArray(waypoints)||waypoints.length<2)return fail('Place at least two points on the map.');
  const stops=[];
  for(let i=0;i<waypoints.length;i++){const w=waypoints[i],s=w&&Number.isFinite(w[0])&&Number.isFinite(w[1])?router.snap(w[0],w[1]):null;
   if(!s)return fail('Point '+(i+1)+' is not near a road or track.');if(stops.at(-1)!==s.node)stops.push(s.node)}
  if(stops.length>1&&stops[0]===stops.at(-1))stops.pop();
  if(stops.length<2)return fail('The points are too close together.');
  const used=new Set(),seq=[];
  for(let i=0;i<stops.length;i++){const r=router.route(stops[i],stops[(i+1)%stops.length],used);
   if(!r)return fail('There is no way through between two of those points.');
   for(const e of r.edges)used.add(e);for(let k=0;k<r.nodes.length-1;k++)seq.push(r.nodes[k])}
  const P=router.nodes,full=seq.map(i=>P[i].slice());
  const spur=trimSpurs(seq,P);
  preview=seq.length>2?seq.map(i=>P[i].slice()):full;length=loopLength(preview);
  if(seq.length<3||length<MIN_LEN)return fail(spur>SPUR?'That only goes there and back - add a point that makes a loop.':'Too short - a lap needs to be at least 400m.');
  if(spur>SPUR)return fail('The route doubles back on itself up a dead end - move that point onto a through road.');
  const seen=new Set(),edges=[];let again=0;
  for(let i=0;i<seq.length;i++){const u=seq[i],v=seq[(i+1)%seq.length],l=router.adj[u];
   for(let j=0;j<l.length;j+=2)if(l[j]===v){const e=l[j+1];edges.push(e);if(seen.has(e))again+=router.edges[e].len;seen.add(e);break}}
  names=router._names(edges);
  if(length>MAX_LEN)return fail('Too long - keep a lap under 15km.');
  if(again/length>MAX_RETRACE)return fail('Too much of the route is driven twice - spread the points out to make a proper loop.');
  let p=smooth(preview);
  if(!p)return fail('There is a hairpin too tight to drive - move a point so the route takes another turning.');
  p=startOnStraight(p).map(q=>[Math.round(q[0]*100)/100,Math.round(q[1]*100)/100]);
  const t=world.terrain;
  if(p.some(q=>q[0]<t.x0+10||q[0]>t.x1-10||q[1]<t.z0+10||q[1]>t.z1-10))return fail('The route leaves the edge of the map.');
  preview=p;length=loopLength(p);
  if(length<MIN_LEN)return fail('Too short - a lap needs to be at least 400m.');
  const def={id:id||'custom-'+Date.now().toString(36)+Math.floor(Math.random()*1e4),name:name||names.slice(0,2).join(' & ')||'My Track',
   laps:Math.max(1,Math.min(20,Math.round(laps)||3)),width:WIDTH,length:Math.round(length),pts:p,waypoints:waypoints.map(w=>[w[0],w[1]]),custom:true};
  return{ok:true,def,reason:'',preview:p,length:def.length,names}
 }catch(e){return fail('Could not build that track.')}
}

const store=()=>{try{return globalThis.localStorage||null}catch{return null}};
const valid=d=>d&&typeof d.id==='string'&&Array.isArray(d.pts)&&d.pts.length>20&&d.pts.every(p=>Array.isArray(p)&&Number.isFinite(p[0])&&Number.isFinite(p[1]));
export function loadCustom(){try{const a=JSON.parse(store().getItem(KEY));return Array.isArray(a)?a.filter(valid):[]}catch{return[]}}
function write(list){try{store().setItem(KEY,JSON.stringify(list));return true}catch{return false}}
export function saveCustom(def){if(!valid(def))return false;const a=loadCustom(),i=a.findIndex(d=>d.id===def.id),d={...def,custom:true};if(i<0)a.push(d);else a[i]=d;return write(a)}
export function deleteCustom(id){return write(loadCustom().filter(d=>d.id!==id))}

export const BUILTIN=[
 {"id":"warren-row","name":"Warren Row Sprint","laps":4,"difficulty":1,"blurb":"A quick blast up and down the bends of Warren Row Road.","waypoints":[[-614,226],[-800,252],[-474,11]]},
 {"id":"block-rev","name":"Around the Block (Reversed)","laps":3,"difficulty":1,"blurb":"The home loop, the other way round.","waypoints":[[-969,41],[-1117,-165],[-1195,-306],[-957,-232],[-711,-194],[-797,33]]},
 {"id":"knowl-hill","name":"Knowl Hill: Star Lane & the Common","laps":3,"difficulty":2,"blurb":"Round the Common, down Star Lane and along the Bath Road.","waypoints":[[1211,1818],[1091,1514],[1188,1316]]},
 {"id":"ashley","name":"Rose Lane & BR 14 Woods","laps":2,"difficulty":3,"blurb":"Wooded climb up Rose Lane towards Ashley Hill, with a dirt cut on bridleway BR 14.","waypoints":[[-758,-739],[-1047,-383],[-1208,-254]]},
 {"id":"honey-lane","name":"Honey Lane Loop","laps":2,"difficulty":2,"blurb":"The long fast one: Honey Lane, Burchett's Green Road and the Bath Road.","waypoints":[[2106,458],[2129,539],[988,-223]]},
 {"id":"bridleway-rally","name":"Hodgedale Bridleway Rally","laps":1,"difficulty":3,"blurb":"Mud, ruts and lanes: Hodgedale Lane, the Knowl Hill Bridleway and Star Lane.","waypoints":[[306,-130],[95,990],[491,51]]}
];

export function registerTracks(world,router){
 for(const t of BUILTIN){const r=buildCircuit(world,router,t);if(r.ok){const{custom,...def}=r.def;world.addCircuit({...def,blurb:t.blurb,difficulty:t.difficulty})}}
 for(const d of loadCustom())if(!BUILTIN.some(t=>t.id===d.id)&&d.id!=='block'&&d.id!=='tour')world.addCircuit({...d,custom:true})
}
