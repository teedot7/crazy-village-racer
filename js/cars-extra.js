// Extra playable cars: procedural, merged, FRONT FACES -Z, origin at ground centre, driver-right = +x.
// state.pitch + = nose up, state.roll + = right side up, state.steer -1..1 (right +).
import * as THREE from 'three';
import {SURF,tag,join,creased,rbox,loftBody,sideLine,topLine,canopy,paintMaterial,glassMaterial,lensMaterial,makeWheels} from './carmodel.js';

// ---------- physics ----------
const P=(tarmacGrip,grassGrip,grassSpeed,wetGrip,downforce,brake,drift,mass,length,width)=>({tarmacGrip,grassGrip,grassSpeed,wetGrip,downforce,brake,drift,mass,length,width});
export const PHYS={
 hatch:  P(1.1 ,.55,.5 ,.8 ,.08,20,.35,1150,3.9,1.75),
 rally:  P(1.2 ,.9 ,.82,.88,.15,22,.7 ,1250,4.0,1.8),
 classic:P(.85 ,.45,.45,.65,0  ,15,.75,900 ,3.9,1.62),
 tractor:P(1.0 ,1.2,1  ,.95,0  ,12,.1 ,3000,2.9,1.6),
 van:    P(.82 ,.45,.45,.7 ,0  ,14,.3 ,2100,4.6,1.95),
 f1:     P(2.2 ,.25,.25,.45,1  ,38,.1 ,800 ,5.0,1.96),
 wrc:    P(1.35,.95,.88,.9 ,.35,25,.75,1200,4.2,1.9),
 groupb: P(1.05,.9 ,.85,.8 ,.12,19,.9 ,1050,4.0,1.82),
 gt:     P(1.6 ,.35,.35,.65,.55,29,.25,1350,4.5,2.0),
 muscle: P(.95 ,.4 ,.45,.6 ,.03,16,.95,1700,4.9,1.95),
 buggy:  P(.95 ,1.15,1 ,.85,0  ,17,.65,700 ,3.3,1.8),
 kart:   P(1.55,.3 ,.3 ,.55,0  ,21,.3 ,180 ,1.9,1.35),
 milkfloat:P(.8,.45,.45,.7 ,0  ,10,.15,1800,3.8,1.7),
};
const T=(id,name,cls,blurb,topSpeed,accel,handling)=>({id,name,class:cls,blurb,topSpeed,accel,grip:PHYS[id].tarmacGrip,handling,phys:PHYS[id]});
export const EXTRA_CAR_TYPES=[
 T('f1','Single Seater','formula','Glued to tarmac. Allergic to grass and rain.',70,20,1.45),
 T('wrc','Rally Monster','rally','All wing and arches. Verges are optional.',50,17,1.25),
 T('groupb','Group B Brute','rally','Boxy 80s lunatic. Sideways is forwards.',51,16,1.1),
 T('gt','Supercar GT','sports','Low, wide and very quick. Keep it on the black stuff.',60,15,1.15),
 T('muscle','V8 Muscle','muscle','Rockets down the straights, wags its tail after.',54,14,.85),
 T('buggy','Dune Buggy','offroad','Hedges, fields, ditches: all fine.',42,13,1.15),
 T('kart','Go-Kart','kart','Tiny, twitchy, terrifying at 30 m/s.',30,11,1.6),
 T('milkfloat','Milk Float','joke','Electric, silent, in no hurry at all.',14,4,.9),
];

// ---------- geometry helpers ----------
const DARK=0x17181b,METAL=0x9aa0a8,WHITE=0xf0eee6,SEAT=0x262a30;
const _c=new THREE.Color(),_m=new THREE.Matrix4(),_q=new THREE.Quaternion(),_e=new THREE.Euler(),_v=new THREE.Vector3(),_s=new THREE.Vector3(1,1,1),UP=new THREE.Vector3(0,1,0);
const GAP=0x07080a;
const surfOf=c=>c===DARK?SURF.plastic:c===METAL?SURF.alloy:c===SEAT?SURF.fabric:c===GAP?SURF.gap:SURF.paint;
function place(g,color,x,y,z,rx=0,ry=0,rz=0){g.applyMatrix4(_m.compose(_v.set(x,y,z),_q.setFromEuler(_e.set(rx,ry,rz)),_s));return tag(g,color,surfOf(color))}
class Bag{
 constructor(){this.l=[]}
 /** ready-made tagged geometry */
 geo(g){g.deleteAttribute("uv");this.l.push(g);return this}
 box(c,w,h,d,x,y,z,rx,ry,rz){return this.geo(place(rbox(w,h,d),c,x,y,z,rx,ry,rz))}
 cyl(c,r,len,x,y,z,rx,ry,rz,seg,r2=r){return this.geo(place(new THREE.CylinderGeometry(r,r2,len,seg??(r<.06?10:20)),c,x,y,z,rx,ry,rz))}
 ball(c,r,x,y,z){return this.geo(place(new THREE.SphereGeometry(r,20,14),c,x,y,z))}
 tube(c,r,a,b){const d=new THREE.Vector3(b[0]-a[0],b[1]-a[1],b[2]-a[2]),g=new THREE.CylinderGeometry(r,r,d.length(),8);g.applyQuaternion(_q.setFromUnitVectors(UP,d.normalize()));g.translate((a[0]+b[0])/2,(a[1]+b[1])/2,(a[2]+b[2])/2);return this.geo(tag(g,c,surfOf(c)))}
 /** side profile [[z,y]...] extruded across width w, centred on x, with rounded edges */
 prism(c,w,pts,x=0){const s=new THREE.Shape(pts.map(p=>new THREE.Vector2(-p[0],p[1]))),b=Math.min(.05,w*.12),
  g=new THREE.ExtrudeGeometry(s,{depth:w-2*b,bevelThickness:b,bevelSize:b*.8,bevelOffset:-b*.8,bevelSegments:3});g.rotateY(Math.PI/2);g.translate(x-w/2+b,0,0);return this.geo(tag(creased(g),c,surfOf(c)))}
 /** wheel arch over a wheel at (x,z), radius r */
 arch(c,x,r,z,w,t=.07){const R=r+.08,s=new THREE.Shape();s.absarc(0,0,R+t/2,.08*Math.PI,.92*Math.PI,false);s.absarc(0,0,R-t/2,.92*Math.PI,.08*Math.PI,true);
  const b=Math.min(.02,t*.3),g=new THREE.ExtrudeGeometry(s,{depth:w-2*b,bevelThickness:b,bevelSize:b,bevelOffset:-b,bevelSegments:2,curveSegments:14});g.translate(0,0,b-w/2);g.rotateY(Math.PI/2);g.translate(x,r,z);return this.geo(tag(creased(g),c,surfOf(c)))}
 build(){const out=join(this.l);this.l=[];return out}
}

// ---------- shared body pieces ----------
/** curved greenhouse. cf=windscreen base z, a=roof front z, c=roof rear z, cr=rear glass base z */
function cabin(roof,glass,col,w,belt,top,cf,a,c,cr){
 const g=canopy({cf,a,c,cr,belt,top,w,color:col});glass.geo(g.glass);for(const q of g.roof)roof.geo(q);
 for(const k of[-1,1])roof.tube(DARK,.009,[k*.04,belt+.035,cf+.03],[k*w*.33,belt+.1,cf+.16]);              // wipers
}
/** lofted hull with shut lines, handles and grille slats */
function hull(k,c,o){
 const b=loftBody({color:c,width:o.w,yb:o.yb,top:o.top,arches:o.arches,tub:o.tub});k.body.geo(b.geo);
 const[d0,d1]=o.door,y=o.handle;
 k.body.geo(sideLine(b,[[d0,y+.06],[d0,o.sill+.1],[d0+.1,o.sill],[d1-.08,o.sill],[d1,o.sill+.1],[d1,y+.06]],.012,GAP));
 for(const s of[-1,1]){k.body.box(METAL,.022,.032,.16,s*(b.side(d1-.18,y)+.008),y,d1-.18).box(GAP,.008,.05,.19,s*(b.side(d1-.18,y)+.001),y-.004,d1-.18);
  k.body.geo(topLine(b,[s*o.w*.33,o.top[0][0]+.2],[s*o.w*.38,o.cowl]))}
 k.body.geo(topLine(b,[-o.w*.33,o.top[0][0]+.2],[o.w*.33,o.top[0][0]+.2])).geo(topLine(b,[-o.w*.4,o.cowl],[o.w*.4,o.cowl],.05,DARK));
 return b}
/** recessed lamps with a lens standing proud */
function lights(k,hx,hy,hz,bx,by,bz,w=.3,h=.11){for(const s of[-1,1]){
 k.body.box(GAP,w+.05,h+.04,.04,s*hx,hy,hz+.012).box(GAP,w+.05,h+.04,.04,s*bx,by,bz-.012);
 k.head.box(WHITE,w,h,.055,s*hx,hy,hz-.004);k.head.geo(place(new THREE.SphereGeometry(h*.32,14,8),WHITE,s*(hx-w*.18),hy,hz-.028));
 k.brake.box(0xa01010,w,h,.055,s*bx,by,bz+.004).box(0xff6050,w*.8,.012,.012,s*bx,by+h*.22,bz+.033)}}
function mirrors(k,c,x,y,z){for(const s of[-1,1])k.body.box(c,.18,.11,.11,s*(x+.11),y,z).box(METAL,.15,.085,.006,s*(x+.11),y,z+.058).tube(DARK,.018,[s*(x-.08),y-.08,z],[s*(x+.08),y-.02,z])}
function grille(k,w,h,y,z){k.body.box(GAP,w,h,.04,0,y,z);for(let i=1;i<5;i++)k.body.box(METAL,w-.04,.01,.015,0,y-h/2+i*h/5,z-.022);for(let i=1;i<10;i++)k.body.box(DARK,.008,h-.02,.012,-w/2+i*w/10,y,z-.018)}
function exhaust(k,x,y,z){k.body.cyl(METAL,.06,.22,x,y,z,Math.PI/2).geo(place(new THREE.CircleGeometry(.045,16),GAP,x,y,z+.111))}
function interior(k,ex,ey,ez,w){
 k.body.box(DARK,w,.1,.3,0,ey-.36,ez-.62).box(0x30343a,.3,.09,.08,ex,ey-.3,ez-.52).box(SEAT,.45,.55,.1,ex,ey-.45,ez+.3,.15).box(SEAT,.45,.55,.1,-ex,ey-.45,ez+.3,.15);
}

// ---------- the cars ----------
// each returns dims: {r,rR,tw,twR,xf,xr,wf,wr,hub,knobs,eye:[x,y,z],sw:[x,y,z,radius],driver:bool,helmet,plate:[z front,y],[z rear,y]}
const CARS={
 f1(k,c){const{body,head,brake,roof}=k;
  body.box(DARK,1.5,.06,2.6,0,.12,.35)                                   // floor
   .prism(c,.46,[[-2.45,.2],[-2.45,.3],[-.75,.62],[-.5,.62],[-.5,.2]])   // nose
   .box(c,.14,.38,1.3,-.33,.4,.15).box(c,.14,.38,1.3,.33,.4,.15)          // cockpit sides
   .prism(c,.5,[[.55,.2],[.55,.92],[.85,1.02],[2.1,.45],[2.1,.2]])        // engine cover
   .box(DARK,.22,.14,.08,0,.86,.56).box(SEAT,.5,.4,.14,0,.45,.45,.2);
  for(const s of[-1,1]){body.prism(c,.42,[[-.25,.18],[-.25,.52],[.1,.56],[1.5,.32],[1.5,.18]],s*.6).box(DARK,.34,.22,.05,s*.6,.38,-.27);
   body.box(WHITE,.04,.24,.5,s*.96,.22,-2.32).box(c,.05,.6,.55,s*.55,.82,2.22);
   for(const z of[-1.7,1.6])for(const y of[.28,.48])body.tube(DARK,.022,[s*.18,y,z-.2],[s*.8,.34,z]).tube(DARK,.022,[s*.18,y,z+.2],[s*.8,.34,z]);
   body.tube(DARK,.02,[s*.34,.6,-.45],[s*.56,.72,-.55]).box(c,.16,.08,.07,s*.6,.73,-.56)}
  body.box(DARK,1.9,.04,.42,0,.13,-2.34).box(c,1.9,.03,.18,0,.2,-2.2,-.25)
   .box(DARK,1.05,.05,.36,0,1.02,2.22,-.1).box(c,1.05,.04,.18,0,1.12,2.3,-.45).box(DARK,.08,.55,.2,0,.55,2.15);
  roof.tube(DARK,.035,[0,.6,-.55],[0,.93,-.35]);                          // halo
  for(const s of[-1,1])roof.tube(DARK,.04,[0,.93,-.35],[s*.3,.93,.1]).tube(DARK,.04,[s*.3,.93,.1],[s*.33,.6,.5]);
  head.box(WHITE,.12,.05,.04,-.13,.27,-2.46).box(WHITE,.12,.05,.04,.13,.27,-2.46);
  brake.box(0xff2a1c,.18,.12,.05,0,.3,2.16);
  body.cyl(METAL,.035,.5,.16,.5,2.3,Math.PI/2).geo(place(new THREE.TorusGeometry(.3,.03,8,24,Math.PI),DARK,0,.56,-.3,Math.PI/2.4));
  for(const s of[-1,1]){for(let i=0;i<4;i++)body.box(GAP,.3,.008,.06,s*.6,.53+i*.0,.2+i*.14);body.box(DARK,.03,.1,.18,s*.6,.72,-.62)}
  for(let i=0;i<3;i++)body.box(DARK,1.9,.012,.09,0,.19+i*.06,-2.42+i*.11,-.2-i*.1);
  return{r:.34,rR:.36,tw:.34,twR:.42,xf:.82,xr:.79,wf:1.7,wr:-1.6,hub:METAL,eye:[0,.9,.12],sw:[0,.62,-.28,.14],driver:[0,.5,.25],plate:[[-2.47,.2],[2.2,.55]]}},

 wrc(k,c){const{body,roof,glass,head,brake}=k;
  hull(k,c,{w:1.66,yb:.26,top:[[-2.08,.66],[-1.8,.76],[-.75,.9],[.4,.93],[1.95,.98],[2.06,.86]],arches:[[-1.3,.35,.43],[1.28,.35,.43]],door:[-.62,.72],sill:.42,handle:.8,cowl:-.74});
  grille(k,.9,.18,.47,-2.075);mirrors(k,c,.8,1.02,-.6);exhaust(k,-.45,.3,2.0);
  body.box(DARK,1.7,.1,.3,0,.27,-2.02).box(DARK,1.6,.14,.2,0,.3,2)
   .box(DARK,.4,.04,.3,-.35,.84,-1.2,.18);
  for(const s of[-1,1]){for(const z of[-1.3,1.28])body.arch(c,s*.83,.35,z,.3,.1);
   body.box(DARK,.14,.14,1.5,s*.84,.34,0).box(0xd7261e,.3,.3,.04,s*.8,.24,1.78).box(0xd7261e,.3,.3,.04,s*.8,.24,-.82)
    .box(DARK,.07,.5,.3,s*.6,1.2,1.85).box(WHITE,.05,.22,.5,s*.87,1.45,1.95)}
  body.box(c,1.74,.07,.45,0,1.46,1.96,-.14).box(DARK,1.74,.05,.12,0,1.52,2.17,-.4);
  cabin(roof,glass,c,1.56,.93,1.5,-.72,-.12,1.05,1.65);
  roof.box(DARK,.42,.14,.35,0,1.6,.05).box(c,.46,.05,.4,0,1.69,.07);
  for(const x of[-.62,-.3,.3,.62])head.cyl(WHITE,.1,.06,x,.66,-2.08,Math.PI/2);
  lights(k,.56,.58,-2.075,.56,.75,2.06,.26,.1);
  interior(k,.38,1.24,.15,1.45);
  return{r:.35,tw:.3,xf:.86,wf:1.3,wr:-1.28,hub:0xd9a520,eye:[.38,1.24,.15],sw:[.38,.94,-.28,.17],driver:[.38,.75,.3],plate:[[-2.18,.35],[2.11,.55]]}},

 groupb(k,c){const{body,roof,glass,head,brake}=k;
  hull(k,c,{w:1.62,yb:.32,top:[[-1.97,.86],[-1.8,.9],[-.72,.93],[1.2,.92],[1.93,.9],[1.97,.84]],arches:[[-1.25,.33,.4],[1.2,.33,.4]],door:[-.58,.68],sill:.44,handle:.78,cowl:-.74});
  grille(k,.72,.16,.6,-1.975);mirrors(k,c,.78,.98,-.62);exhaust(k,-.5,.3,1.95);
  body.box(DARK,1.68,.18,.14,0,.38,-1.98).box(DARK,1.68,.18,.14,0,.38,1.98)
   ;
  for(const z of[-1.5,-1.3,-1.1])body.box(DARK,.9,.02,.07,0,.95,z);
  for(const s of[-1,1]){for(const z of[-1.25,1.2]){body.box(c,.2,.14,.95,s*.84,.77,z).box(c,.2,.3,.16,s*.84,.58,z-.46,.35).box(c,.2,.3,.16,s*.84,.58,z+.46,-.35)}
   body.box(DARK,.3,.34,.04,s*.78,.24,1.75).box(DARK,.05,.5,.55,s*.74,1.2,1.75).box(DARK,.3,.28,.3,s*.7,.98,.95)}
  body.box(c,1.6,.08,.5,0,1.45,1.85,-.2);
  cabin(roof,glass,c,1.54,.88,1.44,-.72,-.32,.95,1.2);
  roof.box(DARK,.5,.11,.35,0,1.53,-.05);
  for(const x of[-.54,-.24,.24,.54])head.cyl(0xfff2a8,.12,.08,x,.93,-1.93,Math.PI/2,0,0,8);
  lights(k,.56,.69,-1.975,.56,.72,1.97,.26,.14);
  k.body.geo(sideLine({side:()=>.81},[[-.72,.66],[.72,.66]],.07,WHITE));
  interior(k,.37,1.2,.12,1.42);
  return{r:.33,tw:.28,xf:.83,wf:1.25,wr:-1.2,hub:WHITE,eye:[.37,1.2,.12],sw:[.37,.9,-.3,.17],driver:[.37,.72,.27],plate:[[-2.06,.38],[2.06,.38]]}},

 gt(k,c){const{body,roof,glass,head,brake}=k;
  hull(k,c,{w:1.82,yb:.17,top:[[-2.28,.43],[-1.9,.56],[-1.3,.7],[-.65,.78],[1.0,.82],[2.15,.86],[2.27,.76]],arches:[[-1.42,.35,.43],[1.38,.37,.45]],door:[-.55,.62],sill:.3,handle:.68,cowl:-.72});
  mirrors(k,c,.9,.92,-.5);
  body.box(DARK,1.95,.05,.35,0,.17,-2.12).box(DARK,1.8,.16,.25,0,.26,2.15).box(DARK,1.1,.14,.05,0,.3,-2.26);
  for(const s of[-1,1]){for(const z of[-1.42,1.38])body.arch(c,s*.86,.35,z,.28,.09);
   body.box(c,.14,.2,1.3,s*.86,.31,0).box(GAP,.04,.2,.55,s*.91,.52,.62).box(DARK,.06,.28,.12,s*.55,.96,1.98)}
  exhaust(k,-.35,.35,2.24);exhaust(k,.35,.35,2.24);grille(k,.8,.12,.3,-2.285);
  body.box(DARK,1.8,.05,.36,0,1.1,2.03,-.08);
  for(const z of[.95,1.15,1.35])body.box(DARK,.9,.03,.1,0,.835,z);
  cabin(roof,glass,c,1.46,.78,1.18,-.72,.02,.62,1.45);
  lights(k,.56,.4,-2.28,.52,.66,2.27,.34,.07);
  interior(k,.36,1.03,.22,1.35);
  return{r:.35,rR:.37,tw:.3,twR:.36,xf:.87,xr:.85,wf:1.42,wr:-1.38,hub:METAL,eye:[.36,1.03,.22],sw:[.36,.76,-.2,.15],driver:[.36,.57,.37],plate:[[-2.3,.32],[2.29,.55]]}},

 muscle(k,c){const{body,roof,glass,head,brake}=k;
  const b=hull(k,c,{w:1.9,yb:.3,top:[[-2.47,.82],[-2.3,.86],[-.7,.95],[1.35,.95],[2.45,.9],[2.47,.82]],arches:[[-1.55,.36,.44],[1.45,.4,.48]],door:[-.45,.82],sill:.45,handle:.82,cowl:-.62});
  mirrors(k,c,.9,1.04,-.55);exhaust(k,-.55,.34,2.46);exhaust(k,.55,.34,2.46);
  body.box(DARK,1.6,.26,.05,0,.6,-2.46).box(METAL,1.9,.11,.16,0,.38,-2.46).box(METAL,1.9,.11,.16,0,.38,2.46)
   
   .box(DARK,.4,.1,.5,0,.93,-1.25).box(METAL,.3,.06,.3,0,1.0,-1.25).box(c,1.7,.09,.25,0,1.03,2.3,-.3);
  for(const s of[-1,1])k.body.geo(topLine(b,[s*.2,-2.42],[s*.2,-.72],.22,WHITE)).geo(topLine(b,[s*.2,1.45],[s*.2,2.4],.22,WHITE));
  for(let i=-3;i<4;i++)body.box(METAL,.05,.22,.03,i*.2,.6,-2.49);
  for(const s of[-1,1]){body.arch(c,s*.88,.36,-1.55,.14).arch(c,s*.88,.4,1.45,.14);body.cyl(METAL,.07,2.0,s*.95,.28,0,Math.PI/2).cyl(DARK,.075,.1,s*.95,.28,1.05,Math.PI/2)}
  cabin(roof,glass,c,1.6,.95,1.4,-.5,.02,.9,1.7);
  lights(k,.66,.65,-2.485,.58,.68,2.475,.22,.18);
  interior(k,.4,1.21,.32,1.5);
  return{r:.36,rR:.4,tw:.28,twR:.38,xf:.88,wf:1.55,wr:-1.45,hub:METAL,eye:[.4,1.21,.32],sw:[.4,.93,-.1,.18],driver:[.4,.74,.47],plate:[[-2.55,.38],[2.55,.38]]}},

 buggy(k,c){const{body,roof,head,brake}=k;
  body.box(DARK,1.1,.12,2.4,0,.44,0).prism(c,.95,[[-1.6,.45],[-1.6,.58],[-.55,.88],[-.45,.45]])
   .box(METAL,.8,.4,.55,0,.68,1.2).box(DARK,.5,.12,.4,0,.94,1.2).box(c,1.3,.22,.5,0,.62,.7)
   .box(SEAT,.45,.6,.12,.3,.82,.42,.2).box(SEAT,.45,.6,.12,-.3,.82,.42,.2).box(DARK,1.0,.08,.2,0,.84,-.55);
  for(const s of[-1,1]){body.box(c,.14,.26,1.3,s*.62,.6,0).arch(c,s*.82,.4,-1.2,.36,.05).arch(c,s*.82,.46,1.15,.4,.05)
    .tube(DARK,.05,[s*.3,.5,-1.2],[s*.75,.4,-1.2]).tube(DARK,.05,[s*.35,.55,1.15],[s*.75,.46,1.15]).tube(0xd7261e,.06,[s*.5,.9,1.05],[s*.72,.46,1.15])
    .cyl(METAL,.07,.5,s*.25,.85,1.62,Math.PI/2.4).tube(METAL,.04,[s*.55,.4,-1.65],[s*.55,.66,-1.65])
    .tube(c,.05,[s*.66,.72,-.55],[s*.66,.72,.6]);
   roof.tube(c,.045,[s*.66,.72,-.55],[s*.56,1.72,-.1]).tube(c,.045,[s*.56,1.72,-.1],[s*.56,1.72,.65]).tube(c,.045,[s*.56,1.72,.65],[s*.66,.55,.75]).tube(c,.045,[s*.56,1.72,.65],[s*.45,.75,1.5])}
  body.tube(METAL,.045,[-.6,.66,-1.65],[.6,.66,-1.65]).tube(METAL,.045,[-.6,.4,-1.65],[.6,.4,-1.65]);
  roof.tube(c,.045,[-.56,1.72,-.1],[.56,1.72,-.1]).tube(c,.045,[-.56,1.72,.65],[.56,1.72,.65]).box(DARK,1.0,.06,.5,0,1.76,.35);
  for(const x of[-.36,-.12,.12,.36])roof.cyl(0xffd84a,.08,.09,x,1.83,-.08,Math.PI/2);
  lights(k,.32,.6,-1.62,.5,.72,1.5,.18,.14);
  return{r:.4,rR:.46,tw:.34,twR:.42,xf:.86,xr:.88,wf:1.2,wr:-1.15,hub:METAL,knobs:true,eye:[.3,1.32,.2],sw:[.3,.98,-.24,.17],driver:[.3,.84,.35],plate:[[-1.72,.53],[1.52,.55]]}},

 kart(k,c){const{body,head,brake}=k;
  body.box(DARK,.85,.05,1.55,0,.11,0).prism(c,.6,[[-1.0,.1],[-1.0,.18],[-.6,.34],[-.5,.14]]).box(c,1.15,.09,.14,0,.14,-.95)
   .box(c,.2,.18,.75,-.52,.2,.02).box(c,.2,.18,.75,.52,.2,.02).box(c,1.2,.14,.1,0,.2,.9)
   .box(SEAT,.42,.45,.1,0,.42,.4,.3).box(SEAT,.42,.07,.35,0,.17,.2).box(METAL,.3,.26,.34,.35,.28,.55).cyl(METAL,.05,.5,.45,.3,.85,Math.PI/2)
   .tube(METAL,.025,[0,.14,-.42],[0,.48,-.2]).box(c,.3,.26,.05,0,.36,-.55,-.45);
  for(const s of[-1,1])body.tube(METAL,.025,[s*.1,.12,-.65],[s*.55,.14,-.65]).tube(METAL,.03,[s*.1,.14,.65],[s*.55,.15,.65]);
  head.box(WHITE,.1,.06,.03,-.2,.19,-1.02).box(WHITE,.1,.06,.03,.2,.19,-1.02);
  brake.box(0xff2a1c,.16,.08,.04,0,.22,.96);
  return{r:.13,rR:.15,tw:.14,twR:.22,xf:.55,xr:.56,wf:.65,wr:-.65,hub:METAL,eye:[0,.9,.18],sw:[0,.5,-.18,.13],driver:[0,.36,.24],plate:[[-1.03,.14],[.96,.2]]}},

 milkfloat(k,c){const{body,roof,glass,head,brake}=k;
  body.box(c,1.6,.5,1.15,0,.62,-1.3).box(DARK,1.55,.14,3.7,0,.34,0).box(c,1.7,.12,2.3,0,.76,.65).box(DARK,1.66,.1,.12,0,.42,-1.92)
   .box(0x2f6fb0,1.62,.12,1.16,0,.6,-1.3).box(c,1.6,.9,.08,0,1.3,-.5);
  for(const s of[-1,1]){body.arch(c,s*.74,.3,-1.3,.2).box(0x2f6fb0,.05,.18,2.3,s*.85,.88,.65);
   for(const z of[-.42,.65,1.75])body.tube(METAL,.035,[s*.8,.82,z],[s*.8,1.85,z])}
  body.box(c,1.74,.1,2.4,0,1.9,.65).box(0x2f6fb0,1.76,.14,.06,0,1.9,-.56);
  for(let i=0;i<3;i++)for(let j=0;j<4;j++){const x=-.5+i*.5,z=-.05+j*.45;body.box(0x3b6ea8,.42,.2,.38,x,.92,z);
   for(const dx of[-.1,.1])for(const dz of[-.09,.09])body.cyl(WHITE,.05,.2,x+dx,1.08,z+dz,0,0,0,6).cyl(0xd7261e,.028,.05,x+dx,1.2,z+dz,0,0,0,6)}
  glass.prism(0x9fc4d8,1.52,[[-1.86,.88],[-1.74,1.78],[-1.7,1.78],[-1.82,.88]]);
  roof.box(c,1.68,.11,1.35,0,1.9,-1.16);
  for(const s of[-1,1])roof.tube(c,.045,[s*.77,.85,-1.85],[s*.77,1.88,-1.72]).tube(c,.045,[s*.77,.85,-.55],[s*.77,1.88,-.55]);
  roof.box(0xffa21a,.16,.11,.16,0,2.02,-1.2);
  mirrors(k,c,.82,1.35,-1.7);lights(k,.55,.66,-1.9,.6,.62,1.87,.18,.14);
  interior(k,.38,1.45,-.95,1.45);
  return{r:.3,tw:.22,xf:.74,wf:1.3,wr:-1.2,hub:WHITE,eye:[.38,1.45,-.95],sw:[.38,1.12,-1.4,.2],driver:[.38,.95,-.8],plate:[[-1.99,.42],[1.87,.5]]}},
};
const COLOURS={f1:0xe8641b,wrc:0x1e58c8,groupb:0xc62a22,gt:0xf2c200,muscle:0x6a2c91,buggy:0x2fa66a,kart:0xd8262c,milkfloat:0xf0ead8};

const STYLE={f1:{style:'racing',hub:0x3b3d42,caliper:null},wrc:{style:'alloy'},groupb:{style:'alloy'},gt:{style:'alloy',caliper:0xf2c200},muscle:{style:'steel'},
 buggy:{style:'steel',caliper:null},kart:{style:'steel',caliper:null,seg:28},milkfloat:{style:'steel',caliper:null}};
function driverMesh(d){const b=new Bag(),[x,y,z]=d;b.box(0x2d4a7a,.34,.34,.22,x,y,z,.15).box(GAP,.05,.34,.01,x-.08,y,z-.115,.15).box(GAP,.05,.34,.01,x+.08,y,z-.115,.15).ball(0xf2f2f2,.14,x,y+.31,z).box(DARK,.22,.07,.05,x,y+.32,z-.125);
 for(const s of[-1,1])b.tube(0x2d4a7a,.045,[x+s*.17,y+.1,z],[x+s*.13,y,z-.32]);return b.build()}
function plateTexture(n){const cv=document.createElement('canvas');cv.width=128;cv.height=64;const g=cv.getContext('2d');g.fillStyle='#f4f1e8';g.fillRect(0,0,128,64);g.fillStyle='#111';g.font='bold 46px sans-serif';g.textAlign='center';g.textBaseline='middle';g.fillText(String(n),64,35);const t=new THREE.CanvasTexture(cv);t.colorSpace=THREE.SRGBColorSpace;return t}

export function createExtraCarModel({type='f1',color,number,player=false}={}){
 const make=CARS[type]||CARS.f1,id=CARS[type]?type:'f1';
 const k={body:new Bag(),roof:new Bag(),glass:new Bag(),head:new Bag(),brake:new Bag()};
 const d=make(k,color??COLOURS[id]);
 const group=new THREE.Group(),chassis=new THREE.Group();group.name='car-'+id;group.add(chassis);
 const add=(geo,mat,parent=chassis,name='',shadow=true)=>{const m=new THREE.Mesh(geo,mat);m.name=name;m.castShadow=shadow;m.receiveShadow=!mat.transparent;parent.add(m);return m};
 const SOLID=paintMaterial();
 add(k.body.build(),SOLID,chassis,'body');
 const roof=k.roof.l.length?add(k.roof.build(),SOLID,chassis,'roof'):null;
 const glass=k.glass.l.length?add(k.glass.build(),glassMaterial(),chassis,'glass',false):null;
 const headMat=lensMaterial(0xffedbb,.12),brakeMat=lensMaterial(0xff1a10,.2);
 add(k.head.build(),headMat,chassis,'headlights',false);add(k.brake.build(),brakeMat,chassis,'brakelights',false);
 const driver=add(driverMesh(d.driver),SOLID,chassis,'driver');
 // steering wheel: tilted column, inner mesh turns
 const [sx,sy,sz,sr]=d.sw,col=new THREE.Group();col.position.set(sx,sy,sz);col.rotation.x=-.35;chassis.add(col);
 const sb=new Bag();sb.geo(place(new THREE.TorusGeometry(sr,.022,8,32),DARK,0,0,0));sb.box(DARK,sr*2,.03,.02,0,0,0).box(DARK,.03,sr,.02,0,-sr/2,0).box(0xf2c200,.03,.05,.03,0,sr,0);
 const steering=add(sb.build(),SOLID,col,'steering',false);
 // optional number plates (one draw call)
 if(number!=null&&number!==''){const a=new THREE.PlaneGeometry(.36,.18),b=a.clone();a.rotateY(Math.PI);a.translate(0,d.plate[0][1],d.plate[0][0]);b.translate(0,d.plate[1][1],d.plate[1][0]);
  const g=new THREE.BufferGeometry();for(const key of['position','normal','uv']){const n=a.attributes[key].itemSize,p=a.toNonIndexed().attributes[key].array,q=b.toNonIndexed().attributes[key].array,arr=new Float32Array(p.length+q.length);arr.set(p);arr.set(q,p.length);g.setAttribute(key,new THREE.BufferAttribute(arr,n))}
  add(g,new THREE.MeshBasicMaterial({map:plateTexture(number)}),chassis,'plate',false)}
 // wheels
 const rR=d.rR??d.r,twR=d.twR??d.tw,xr=d.xr??d.xf,list=[];
 for(const front of[true,false])for(const s of[-1,1]){const r=front?d.r:rR;list.push({x:s*(front?d.xf:xr),y:r,z:front?-d.wf:-d.wr,r,w:front?d.tw:twR,front})}
 const wheels=makeWheels(group,list,{hub:d.hub,knobs:d.knobs,...STYLE[id]});
 let lamp=null;
 if(player){lamp=new THREE.SpotLight(0xfff1cf,0,70,.62,.55,1.2);lamp.castShadow=false;lamp.position.set(0,Math.max(.6,d.eye[1]*.6),-d.wf-.4);lamp.target.position.set(0,0,-d.wf-18);group.add(lamp,lamp.target)}
 let steer=0;
 const model={group,eye:{x:d.eye[0],y:d.eye[1],z:d.eye[2]},
  update(state,dt){const t=Math.min(1,dt*14);steer+=((state.steer||0)-steer)*t;const v=state.speed||0;
   wheels.update(dt,v,steer*.48);
   steering.rotation.z=-steer*1.9;chassis.rotation.x=state.pitch||0;chassis.rotation.z=state.roll||0},
  setBrake(on){brakeMat.emissiveIntensity=on?2.8:.2},
  setHeadlights(on){headMat.emissiveIntensity=on?2.4:.12;if(lamp)lamp.intensity=on?90:0},
  setFirstPerson(on){driver.visible=!on;if(roof)roof.visible=!on;if(glass)glass.visible=!on},
 };
 return model;
}
