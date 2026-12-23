import fs from 'fs';const d=JSON.parse(fs.readFileSync(process.argv[2]));const c={},n={};
for(const e of d.elements){const t=e.tags||{};for(const k of['highway','building','landuse','natural','waterway','amenity','place'])if(t[k]){const q=k+'='+t[k];c[q]=(c[q]||0)+1}
if(t.place)console.log(t.place,t.name,e.lat,e.lon);if(t.amenity&&t.name)console.log(t.amenity,t.name);
if(t.highway&&t.name)(n[t.name+'|'+t.highway]??=[]).push([e.nodes[0],e.nodes.at(-1),e.nodes.length])}
console.log(c);console.log(JSON.stringify(n))
