import fs from 'fs';const d=JSON.parse(fs.readFileSync('osm-raw.json'));
const ok=new Set(['unclassified','residential','tertiary','primary','tertiary_link']);const adj=new Map(),pos=new Map();
const L0=51.5215,O0=-0.832,mx=111320*Math.cos(L0*Math.PI/180);
for(const w of d.elements)if(w.type==='way'&&ok.has(w.tags?.highway))for(let i=0;i<w.nodes.length;i++){const g=w.geometry[i];pos.set(w.nodes[i],[(g.lon-O0)*mx,-(g.lat-L0)*111320]);if(i){const a=w.nodes[i-1],b=w.nodes[i],p=pos.get(a),q=pos.get(b),l=Math.hypot(p[0]-q[0],p[1]-q[1]);for(const[s,t]of[[a,b],[b,a]]){if(!adj.has(s))adj.set(s,[]);adj.get(s).push({t,l,n:w.tags.name||'?',h:w.tags.highway})}}}
const J=[...adj].filter(([k,v])=>v.length!==2).map(x=>x[0]);const js=new Set(J);const E=[];
for(const j of J)for(const e of adj.get(j)){let prev=j,c=e.t,l=e.l,ns=new Set([e.n]),h=new Set([e.h]);while(!js.has(c)){const o=adj.get(c).find(x=>x.t!==prev)||adj.get(c)[0];prev=c;c=o.t;l+=o.l;ns.add(o.n);h.add(o.h)}E.push({a:j,b:c,l,ns:[...ns],h:[...h],f:e.t})}
const out=new Map();for(const e of E){if(!out.has(e.a))out.set(e.a,[]);out.get(e.a).push(e)}
const seen=new Set();const res=[];
for(const s of J){(function go(n,path,vis,l){if(l>9000||path.length>16)return;for(const e of out.get(n)||[]){if(e.h.includes('primary'))continue;if(e.b===s&&path.length>1){const p=[...path,e];const key=p.map(x=>[x.a,x.b].sort().join()).sort().join('|');if(!seen.has(key)){seen.add(key);res.push({l:Math.round(l+e.l),r:p.map(x=>`${x.a}>${x.b} ${x.ns.join('/')} ${Math.round(x.l)}`)})}}else if(!vis.has(e.b)&&e.b>s)go(e.b,[...path,e],new Set([...vis,e.b]),l+e.l)}})(s,[],new Set([s]),0)}
res.sort((a,b)=>a.l-b.l);console.log(res.length);for(const r of res.filter(r=>r.l>900).slice(0,25))console.log(r.l,r.r.join(' ; '));
