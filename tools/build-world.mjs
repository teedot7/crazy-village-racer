// Turns tools/osm-raw.json + tools/elevation.json into data/world.json. Run: node tools/build-world.mjs
import fs from 'fs';
const dir=new URL('.',import.meta.url),rd=f=>JSON.parse(fs.readFileSync(new URL(f,dir)));
const d=rd('osm-raw.json'),el=rd('elevation.json');
const O={lat:51.5215,lon:-0.832},MZ=111320,MX=111320*Math.cos(O.lat*Math.PI/180);
const r1=v=>Math.round(v*10)/10,P=g=>[r1((g.lon-O.lon)*MX),r1(-(g.lat-O.lat)*MZ)];
const X0=(el.west-O.lon)*MX,X1=(el.east-O.lon)*MX,Z0=-(el.north-O.lat)*MZ,Z1=-(el.south-O.lat)*MZ;
const inside=p=>p[0]>=X0&&p[0]<=X1&&p[1]>=Z0&&p[1]<=Z1;
const W={primary:9,tertiary:6.5,tertiary_link:6,unclassified:5.5,residential:5.5,service:3.5,track:3,bridleway:2,footway:1.5,path:1.5,cycleway:2,steps:1.5};
const w={attribution:'© OpenStreetMap contributors (ODbL); heights EU-DEM',origin:O,metersPerDeg:{lat:MZ,lon:MX},bounds:{x0:X0,x1:X1,z0:Z0,z1:Z1},roads:[],buildings:[],areas:[],lines:[],pois:[],circuits:[]};
const adj=new Map(),pos=new Map();
for(const e of d.elements){const t=e.tags||{};
 if(e.type==='node'){const p=P(e);if(inside(p)&&(t.place||t.amenity))w.pois.push({kind:t.place||t.amenity,name:t.name||'',p});continue}
 if(!e.geometry)continue;const pts=e.geometry.map(P);if(!pts.some(inside))continue;const id=e.id;
 if(t.highway){if(t.area==='yes')continue;w.roads.push({id,name:t.name||'',kind:t.highway,width:W[t.highway]||4,pts});
  if(['unclassified','residential'].includes(t.highway))e.nodes.forEach((n,i)=>{pos.set(n,pts[i]);if(i){const a=e.nodes[i-1],l=Math.hypot(pts[i][0]-pts[i-1][0],pts[i][1]-pts[i-1][1]);for(const[s,q]of[[a,n],[n,a]]){if(!adj.has(s))adj.set(s,[]);adj.get(s).push([q,l])}}})}
 else if(t.building){const k=t.building;w.buildings.push({id,kind:k,name:t.name||'',height:parseFloat(t.height)||(+t['building:levels']||0)*3||({church:9,barn:7,garage:3,shed:2.6,stable:3.5,school:5,industrial:8,warehouse:8,chimney:20}[k]||5.5),poly:pts})}
 else if(t.landuse||t.natural||t.amenity){const k=t.natural||t.landuse||t.amenity,c=Math.hypot(pts[0][0]-pts.at(-1)[0],pts[0][1]-pts.at(-1)[1])<.5;
  if(c&&pts.length>3)w.areas.push({kind:k,name:t.name||'',poly:pts});else w.lines.push({kind:k,pts});
  if(t.amenity&&t.name)w.pois.push({kind:t.amenity,name:t.name,p:pts[0]})}
 else if(t.waterway)w.lines.push({kind:t.waterway,pts})}
for(const b of w.buildings)if(b.name)w.pois.push({kind:'building:'+b.kind,name:b.name,p:b.poly[0]});
// terrain rows run north->south (z ascending)
const h=[];for(let j=el.ny-1;j>=0;j--)for(let i=0;i<el.nx;i++)h.push(r1(el.h[j*el.nx+i]));
w.terrain={x0:X0,z0:Z0,x1:X1,z1:Z1,nx:el.nx,nz:el.ny,h};
function path(a,b,ban=new Set()){const D=new Map([[a,0]]),pr=new Map(),Q=new Set([a]);while(Q.size){let u,m=1e9;for(const q of Q)if(D.get(q)<m){m=D.get(q);u=q}Q.delete(u);if(u===b)break;for(const[v,l]of adj.get(u)||[]){if(ban.has(v)&&v!==b)continue;if(m+l<(D.get(v)??1e9)){D.set(v,m+l);pr.set(v,u);Q.add(v)}}}const o=[b];while(o[0]!==a){const p=pr.get(o[0]);if(p===undefined)throw Error('no path '+a+' '+b);o.unshift(p)}return o}
function circuit(id,name,laps,via){let n=[],ban=new Set();for(let i=0;i<via.length;i++){const s=path(via[i],via[(i+1)%via.length],ban);s.slice(0,-1).forEach(x=>{n.push(x);ban.add(x)})}
 let p=n.map(k=>pos.get(k)).filter((q,i,a)=>{const r=a[(i+a.length-1)%a.length];return Math.hypot(q[0]-r[0],q[1]-r[1])>1});
 const rs=(p,st)=>{const o=[];let L=0,seg=p.map((a,i)=>{const b=p[(i+1)%p.length],l=Math.hypot(b[0]-a[0],b[1]-a[1]);L+=l;return l});const c=Math.round(L/st),s=L/c;let k=0,acc=0;for(let i=0;i<c;i++){const t=i*s;while(acc+seg[k]<t){acc+=seg[k++]}const f=(t-acc)/seg[k],a=p[k],b=p[(k+1)%p.length];o.push([a[0]+(b[0]-a[0])*f,a[1]+(b[1]-a[1])*f])}return[o,L]};
 [p]=rs(p,3);for(let k=0;k<12;k++)p=p.map((q,i)=>{const a=p[(i+p.length-1)%p.length],b=p[(i+1)%p.length];return[(a[0]+2*q[0]+b[0])/4,(a[1]+2*q[1]+b[1])/4]});
 let L;[p,L]=rs(p,3);
 // start on the straightest 120m stretch
 let best=0,bs=1e9;const N=p.length;for(let i=0;i<N;i++){let c=0;for(let j=-25;j<15;j++){const a=p[(i+j+N)%N],b=p[(i+j+1+N)%N],d=p[(i+j+2+N)%N];c+=Math.abs(Math.atan2((b[0]-a[0])*(d[1]-b[1])-(b[1]-a[1])*(d[0]-b[0]),(b[0]-a[0])*(d[0]-b[0])+(b[1]-a[1])*(d[1]-b[1])))}if(c<bs){bs=c;best=i}}
 p=[...p.slice(best),...p.slice(0,best)];
 w.circuits.push({id,name,laps,length:Math.round(L),width:7,pts:p.map(q=>q.map(v=>Math.round(v*100)/100))});console.log(id,Math.round(L),N)}
circuit('block','Around the Block',3,[8090967,8090966,293612039,10649105923,10649105924,8090953]);
circuit('tour','Crazies Hill Grand Tour',1,[8090967,8090966,293612039,10649105923,10649105927,298863569,8090911,1606813327,8090953]);
fs.mkdirSync(new URL('../data/',dir),{recursive:true});fs.writeFileSync(new URL('../data/world.json',dir),JSON.stringify(w));
console.log(Object.entries(w).filter(([,v])=>Array.isArray(v)).map(([k,v])=>k+':'+v.length).join(' '));
