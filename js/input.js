// Keyboard, gamepad and touch input. See CONTRACT.md.
const KEYS={ArrowUp:'up',KeyW:'up',ArrowDown:'down',KeyS:'down',ArrowLeft:'left',KeyA:'left',ArrowRight:'right',KeyD:'right',Space:'hand',ShiftLeft:'boostL',ShiftRight:'boostR'};
const EVENTS={Escape:'pause',KeyP:'pause',KeyR:'reset',KeyC:'camera',KeyH:'horn',KeyM:'mute',KeyV:'mode',KeyQ:'left',KeyE:'right',KeyX:'hazard'};
const PREVENT=new Set(['ArrowUp','ArrowDown','ArrowLeft','ArrowRight','Space']);
const PAD_EVENTS=[[9,'pause'],[3,'camera'],[1,'reset']];
const DEAD=0.12;
const CSS=`
.vr-touch{--k:1;--edge:14px;--lift:14px;position:fixed;inset:0;pointer-events:none;z-index:20}
.vr-touch,.vr-stop{user-select:none;-webkit-user-select:none;-webkit-touch-callout:none;-webkit-tap-highlight-color:transparent}
.vr-touch button,.vr-pad,.vr-stop{box-sizing:border-box;pointer-events:auto;touch-action:none;margin:0;padding:0;border-radius:16px;border:2px solid rgba(255,255,255,.55);background:rgba(20,24,20,.45);color:#fff;font:700 calc(15px*var(--k,1)) system-ui,sans-serif}
.vr-touch button{position:absolute}
.vr-touch button.on,.vr-pad.on{border-color:#ffbe50}
.vr-touch button.on{background:rgba(255,190,80,.75)}
.vr-pad,.vr-steer,.vr-pedals{position:absolute;bottom:calc(var(--lift) + env(safe-area-inset-bottom))}
.vr-pad,.vr-steer{left:calc(var(--edge) + env(safe-area-inset-left))}
.vr-pad{width:calc(170px*var(--k));height:calc(90px*var(--k));border-radius:99px}
.vr-pad::before,.vr-pad::after{content:'\\25C0';position:absolute;top:50%;transform:translateY(-50%);left:10px;font-size:13px;opacity:.6}
.vr-pad::after{content:'\\25B6';left:auto;right:10px}
.vr-pad i{position:absolute;left:50%;top:50%;width:calc(58px*var(--k));height:calc(58px*var(--k));margin:calc(-29px*var(--k)) 0 0 calc(-29px*var(--k));border-radius:50%;background:rgba(255,255,255,.6);z-index:1}
.vr-pad.on i{background:rgba(255,190,80,.9)}
.vr-steer{display:none;width:calc(160px*var(--k));height:calc(76px*var(--k))}
.vr-touch .vr-steer button{width:calc(76px*var(--k));height:calc(76px*var(--k));bottom:0;font-size:calc(28px*var(--k))}
.vr-steer .l{left:0}.vr-steer .r{right:0}
.vr-touch.buttons .vr-steer{display:block}
.vr-touch.buttons .vr-pad{display:none}
.vr-pedals{right:calc(var(--edge) + env(safe-area-inset-right));width:calc(162px*var(--k));height:calc(144px*var(--k))}
.vr-pedals .go{right:0;bottom:0;width:calc(84px*var(--k));height:calc(84px*var(--k))}
.vr-pedals .brake{left:0;bottom:0;width:calc(70px*var(--k));height:calc(66px*var(--k))}
.vr-pedals .drift{right:0;top:0;width:calc(84px*var(--k));height:calc(52px*var(--k))}
.vr-pedals .boost{left:0;bottom:calc(74px*var(--k));width:calc(70px*var(--k));height:calc(62px*var(--k))}
.vr-touch.auto .go{opacity:.35}
body.vr-atpump .vr-touch.auto .go{opacity:1}
.vr-top{position:absolute;left:50%;transform:translateX(-50%);top:calc(48px + env(safe-area-inset-top));display:flex;gap:10px}
.vr-touch .vr-top button{position:static;width:48px;height:46px;border-radius:12px;font-size:11px}
.vr-touch .vr-top .reset{font-size:22px}
.vr-stop{position:fixed;z-index:30;top:calc(10px + env(safe-area-inset-top));right:calc(10px + env(safe-area-inset-right));min-width:80px;min-height:46px}
@media (max-height:500px),(max-width:420px){.vr-touch{--k:.88;--edge:10px}.vr-top{top:calc(40px + env(safe-area-inset-top))}}
@media (min-width:700px) and (min-height:600px){.vr-touch{--k:1.25;--edge:24px;--lift:24px}}
@media (orientation:portrait) and (max-width:600px){.vr-top{top:calc(174px + env(safe-area-inset-top));gap:8px}}
body.street .vr-touch{--lift:34px}
`;

export function createInput(el){
 const out={throttle:0,brake:0,steer:0,handbrake:false,boost:false};
 const held=new Set(),handlers={},offs=[],prev=[],touchHeld={left:0,right:0,go:0,brake:0,drift:0,boost:0};
 const hasWin=typeof window!=='undefined',hasDoc=typeof document!=='undefined';
 let touch=!!(hasWin&&window.matchMedia&&window.matchMedia('(pointer:coarse)').matches);
 const opts={steer:'slide',autoGo:false},pointers=new Map(),buttons=[];
 let active=false,steer=0,last=now(),raf=0,root=null,style=null,pad=null,knob=null,padId=null,padValue=0,stopNode=null,wantStop=false;
 function now(){return typeof performance!=='undefined'?performance.now():Date.now()}
 const emit=name=>{for(const f of handlers[name]||[])f()};
 const listen=(t,type,fn,opt)=>{t.addEventListener(type,fn,opt);offs.push(()=>t.removeEventListener(type,fn,opt))};
 const inField=t=>!!t&&(t.isContentEditable||/^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName));

 function keydown(e){
  if(inField(e.target)||e.ctrlKey||e.metaKey||e.altKey)return;
  const k=KEYS[e.code];
  if(k)held.add(k);
  if(active&&PREVENT.has(e.code))e.preventDefault();
  if(!e.repeat&&EVENTS[e.code])emit(EVENTS[e.code]);
 }
 const keyup=e=>{const k=KEYS[e.code];if(k)held.delete(k)};
 function sync(){
  const before=touchHeld.drift+touchHeld.boost;
  for(const k in touchHeld)touchHeld[k]=0;
  for(const p of pointers.values())for(const k of p.keys)touchHeld[k]++;
  for(const b of buttons)b.node.classList.toggle('on',!!touchHeld[b.key]);
  if(touchHeld.drift+touchHeld.boost>before)try{navigator.vibrate?.(8)}catch{}
 }
 // a thumb that was on GO keeps it while it is on DRIFT or BOOST
 function press(p,key){
  if(key===p.key)return;p.key=key;
  if(key==='go')p.go=true;else if(key==='brake')p.go=false;
  p.keys=p.go&&(key==='drift'||key==='boost')?['go',key]:[key];sync();
 }
 function padEnd(){padId=null;padValue=0;if(!pad)return;pad.classList.remove('on');knob.style.transform=''}
 function padMove(e){
  const r=pad.getBoundingClientRect(),x=Math.max(-1,Math.min(1,(e.clientX-r.left-r.width/2)/(r.width*0.38))),a=Math.abs(x);
  padValue=a<0.08?0:Math.sign(x)*((a-0.08)/0.92)**1.5;
  knob.style.transform=`translateX(${x*(r.width-knob.offsetWidth-8)/2}px)`;
 }
 function releaseTouch(){pointers.clear();sync();padEnd()}
 function clear(){held.clear();releaseTouch()}

 function getPad(){
  if(typeof navigator==='undefined'||!navigator.getGamepads)return null;
  const list=navigator.getGamepads();
  for(let i=0;i<list.length;i++){const p=list[i];if(p&&p.connected&&p.mapping==='standard')return p}
  return null;
 }
 const down=(p,i)=>!!p.buttons[i]&&p.buttons[i].pressed;
 const value=(p,i)=>p.buttons[i]?p.buttons[i].value:0;
 function pollEvents(p){
  for(let j=0;j<PAD_EVENTS.length;j++){const i=PAD_EVENTS[j][0],d=down(p,i);if(d&&!prev[i])emit(PAD_EVENTS[j][1]);prev[i]=d}
 }
 // runs apart from read() so that Start still unpauses
 function loop(){const p=getPad();if(p){pollEvents(p);raf=requestAnimationFrame(loop)}else raf=0}
 const startLoop=()=>{if(!raf&&typeof requestAnimationFrame==='function')raf=requestAnimationFrame(loop)};

 function read(){
  const t=now(),dt=Math.min(0.1,Math.max(0,(t-last)/1000));last=t;
  if(!active){steer=0;out.throttle=out.brake=out.steer=0;out.handbrake=out.boost=false;return out}
  let throttle=held.has('up')||touchHeld.go?1:0,brake=held.has('down')||touchHeld.brake?1:0;
  let target=(held.has('right')||touchHeld.right?1:0)-(held.has('left')||touchHeld.left?1:0);
  let hand=held.has('hand')||touchHeld.drift>0,boost=held.has('boostL')||held.has('boostR')||touchHeld.boost>0;
  let analog=false;
  if(!target&&padValue&&opts.steer==='slide'){target=padValue;analog=true}
  const p=getPad();
  if(p){
   throttle=Math.max(throttle,value(p,7));brake=Math.max(brake,value(p,6));
   const x=p.axes[0]||0;
   if(!target&&Math.abs(x)>DEAD){target=Math.sign(x)*Math.min(1,(Math.abs(x)-DEAD)/(1-DEAD));analog=true}
   hand=hand||down(p,0);boost=boost||down(p,2);
  }
  // not while the fill-up prompt is showing, or the car could never stand at a pump
  if(touch&&opts.autoGo&&!(hasDoc&&document.body?.classList?.contains('vr-atpump')))throttle=brake>0.05?0:1;
  const rate=analog?14:(!target||target*steer<0)?11:6;
  const d=target-steer,m=rate*dt;
  steer=Math.abs(d)<=m?target:steer+Math.sign(d)*m;
  out.throttle=throttle;out.brake=brake;out.steer=steer;out.handbrake=hand;out.boost=boost;
  return out;
 }

 function apply(){
  if(!root)return;
  root.className='vr-touch'+(opts.steer==='buttons'?' buttons':'')+(opts.autoGo?' auto':'');
  root.style.display=active?'':'none';stopNode.style.display=wantStop?'':'none';
 }
 // swallowing the touch events stops long-press menus, double-tap zoom and ghost clicks on whatever opens underneath
 const swallow=node=>{for(const type of['touchstart','touchend'])listen(node,type,e=>e.preventDefault(),{passive:false});listen(node,'contextmenu',e=>e.preventDefault())};
 const capture=(node,id)=>{try{node.setPointerCapture(id)}catch{}};
 const ENDS=['pointerup','pointercancel','lostpointercapture'];

 function buildTouch(){
  style=document.createElement('style');style.textContent=CSS;document.head.appendChild(style);
  root=document.createElement('div');
  const add=(tag,cls,parent)=>{const n=document.createElement(tag);n.className=cls;parent.appendChild(n);return n};
  const button=(parent,cls,label,aria)=>{const n=add('button',cls,parent);n.type='button';n.textContent=label;n.setAttribute('aria-label',aria);return n};
  // held buttons: one thumb may slide from one to another within its group
  const group=(cls,list)=>{
   const g=add('div',cls,root),own=list.map(([key,label,aria,c])=>{const b={key,node:button(g,c||key,label,aria),g};buttons.push(b);return b});
   const hit=e=>own.find(b=>{const r=b.node.getBoundingClientRect();return e.clientX>=r.left&&e.clientX<=r.right&&e.clientY>=r.top&&e.clientY<=r.bottom});
   for(const b of own)listen(b.node,'pointerdown',e=>{e.preventDefault();capture(b.node,e.pointerId);const p={g,keys:[],key:null,go:false};pointers.set(e.pointerId,p);press(p,b.key)});
   listen(g,'pointermove',e=>{const p=pointers.get(e.pointerId);if(!p||p.g!==g)return;const b=hit(e);if(b)press(p,b.key)});
   for(const type of ENDS)listen(g,type,e=>{if(pointers.get(e.pointerId)?.g===g){pointers.delete(e.pointerId);sync()}});
  };
  pad=add('div','vr-pad',root);knob=add('i','',pad);pad.setAttribute('aria-label','Steering pad');
  listen(pad,'pointerdown',e=>{e.preventDefault();if(padId!==null)return;padId=e.pointerId;capture(pad,padId);pad.classList.add('on');padMove(e)});
  listen(pad,'pointermove',e=>{if(e.pointerId===padId)padMove(e)});
  for(const type of ENDS)listen(pad,type,e=>{if(e.pointerId===padId)padEnd()});
  group('vr-steer',[['left','\u25C0','Steer left','l'],['right','\u25B6','Steer right','r']]);
  group('vr-pedals',[['drift','DRIFT','Handbrake'],['boost','BOOST','Boost'],['brake','BRAKE','Brake'],['go','GO','Accelerate']]);
  const top=add('div','vr-top',root);
  // pause and stop act on release, so the screen they open is not under a finger that is still down
  const tap=(n,event,type)=>listen(n,type,e=>{e.preventDefault();emit(event)});
  tap(button(top,'pause','II','Pause'),'pause','pointerup');
  tap(button(top,'camera','CAM','Change camera'),'camera','pointerdown');
  tap(button(top,'reset','\u21BA','Reset car to road'),'reset','pointerdown');
  tap(button(top,'horn','HORN','Horn'),'horn','pointerdown');
  const host=el&&el.appendChild&&el.tagName!=='CANVAS'?el:document.body;
  host.appendChild(root);
  stopNode=button(host,'vr-stop','Stop','Stop replay');tap(stopNode,'pause','pointerup');
  swallow(root);swallow(stopNode);apply();
 }

 if(hasWin){
  listen(window,'keydown',keydown);listen(window,'keyup',keyup);listen(window,'blur',clear);
  listen(window,'gamepadconnected',startLoop);
  listen(window,'pointerdown',e=>{if(touch||!hasDoc||e.pointerType!=='touch')return;touch=true;buildTouch();emit('touch')},true);
  if(getPad())startLoop();
 }
 if(hasDoc){
  listen(document,'visibilitychange',clear);
  listen(document,'gesturestart',e=>{if(touch)e.preventDefault()},{passive:false});
  if(touch)buildTouch();
 }

 return{
  read,
  get touch(){return touch},
  setOptions(o={}){
   if(o.steer&&o.steer!==opts.steer){opts.steer=o.steer==='buttons'?'buttons':'slide';releaseTouch()}
   if(o.autoGo!=null)opts.autoGo=!!o.autoGo;
   apply()},
  showStop(b){wantStop=!!b;apply()},
  get active(){return active},
  set active(v){v=!!v;if(v===active)return;active=v;steer=0;last=now();if(!v)releaseTouch();apply()},
  on(type,fn){(handlers[type]||(handlers[type]=[])).push(fn)},
  dispose(){for(const off of offs)off();offs.length=0;if(raf)cancelAnimationFrame(raf);raf=0;clear();if(root)root.remove();stopNode?.remove();if(style)style.remove()}
 };
}
