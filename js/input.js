// Keyboard, gamepad and touch input. See CONTRACT.md.
const KEYS={ArrowUp:'up',KeyW:'up',ArrowDown:'down',KeyS:'down',ArrowLeft:'left',KeyA:'left',ArrowRight:'right',KeyD:'right',Space:'hand',ShiftLeft:'boostL',ShiftRight:'boostR'};
const EVENTS={Escape:'pause',KeyP:'pause',KeyR:'reset',KeyC:'camera',KeyH:'horn',KeyM:'mute',KeyV:'mode',KeyQ:'left',KeyE:'right',KeyX:'hazard'};
const PREVENT=new Set(['ArrowUp','ArrowDown','ArrowLeft','ArrowRight','Space']);
const PAD_EVENTS=[[9,'pause'],[3,'camera'],[1,'reset']];
const DEAD=0.12;
const CSS=`
.vr-touch{position:fixed;inset:0;pointer-events:none;z-index:20;user-select:none;-webkit-user-select:none;-webkit-touch-callout:none}
.vr-touch div{position:absolute;display:flex;gap:10px}
.vr-touch button{pointer-events:auto;touch-action:none;min-width:56px;min-height:56px;border-radius:16px;border:2px solid rgba(255,255,255,.55);background:rgba(20,24,20,.45);color:#fff;font:700 15px system-ui,sans-serif;padding:0 8px}
.vr-touch button.on{background:rgba(255,190,80,.75)}
.vr-steer{left:calc(14px + env(safe-area-inset-left));bottom:calc(34px + env(safe-area-inset-bottom))}
.vr-touch .vr-steer button{width:76px;height:76px;font-size:28px}
.vr-pedals{right:calc(14px + env(safe-area-inset-right));bottom:calc(34px + env(safe-area-inset-bottom));display:grid!important;grid-template-columns:72px 80px}
.vr-pedals button{height:66px}
.vr-top{right:calc(12px + env(safe-area-inset-right));top:40%;flex-direction:column}
`;

export function createInput(el){
 const out={throttle:0,brake:0,steer:0,handbrake:false,boost:false};
 const held=new Set(),handlers={},offs=[],prev=[],touchHeld={left:0,right:0,go:0,brake:0,drift:0,boost:0};
 const hasWin=typeof window!=='undefined',hasDoc=typeof document!=='undefined';
 const touch=!!(hasWin&&window.matchMedia&&window.matchMedia('(pointer:coarse)').matches);
 let active=false,steer=0,last=now(),raf=0,root=null,style=null,buttons=[];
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
 function releaseTouch(){for(const b of buttons){b.ids.clear();b.node.classList.remove('on')}for(const k in touchHeld)touchHeld[k]=0}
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
  const p=getPad();
  if(p){
   throttle=Math.max(throttle,value(p,7));brake=Math.max(brake,value(p,6));
   const x=p.axes[0]||0;
   if(!target&&Math.abs(x)>DEAD){target=Math.sign(x)*Math.min(1,(Math.abs(x)-DEAD)/(1-DEAD));analog=true}
   hand=hand||down(p,0);boost=boost||down(p,2);
  }
  const rate=analog?14:(!target||target*steer<0)?11:6;
  const d=target-steer,m=rate*dt;
  steer=Math.abs(d)<=m?target:steer+Math.sign(d)*m;
  out.throttle=throttle;out.brake=brake;out.steer=steer;out.handbrake=hand;out.boost=boost;
  return out;
 }

 function buildTouch(){
  style=document.createElement('style');style.textContent=CSS;document.head.appendChild(style);
  root=document.createElement('div');root.className='vr-touch';root.style.display='none';
  const group=cls=>{const g=document.createElement('div');g.className=cls;root.appendChild(g);return g};
  const button=(parent,label,aria,key,event)=>{
   const node=document.createElement('button');node.type='button';node.textContent=label;node.setAttribute('aria-label',aria);parent.appendChild(node);
   const ids=new Set();if(key)buttons.push({node,ids});
   const up=e=>{if(!key||!ids.delete(e.pointerId))return;touchHeld[key]=ids.size;if(!ids.size)node.classList.remove('on')};
   listen(node,'pointerdown',e=>{e.preventDefault();if(event){emit(event);return}try{node.setPointerCapture(e.pointerId)}catch{}ids.add(e.pointerId);touchHeld[key]=ids.size;node.classList.add('on')});
   for(const type of['pointerup','pointercancel','lostpointercapture'])listen(node,type,up);
   listen(node,'contextmenu',e=>e.preventDefault());
  };
  const s=group('vr-steer');button(s,'\u25C0','Steer left','left');button(s,'\u25B6','Steer right','right');
  const g=group('vr-pedals');button(g,'DRIFT','Handbrake','drift');button(g,'BOOST','Boost','boost');button(g,'BRAKE','Brake','brake');button(g,'GO','Accelerate','go');
  const top=group('vr-top');button(top,'II','Pause',null,'pause');button(top,'CAM','Change camera',null,'camera');
  const host=el&&el.appendChild&&el.tagName!=='CANVAS'?el:document.body;
  host.appendChild(root);
 }

 if(hasWin){
  listen(window,'keydown',keydown);listen(window,'keyup',keyup);listen(window,'blur',clear);
  listen(window,'gamepadconnected',startLoop);
  if(getPad())startLoop();
 }
 if(hasDoc){
  listen(document,'visibilitychange',clear);
  if(touch)buildTouch();
 }

 return{
  read,touch,
  get active(){return active},
  set active(v){v=!!v;if(v===active)return;active=v;steer=0;last=now();if(!v)releaseTouch();if(root)root.style.display=v?'':'none'},
  on(type,fn){(handlers[type]||(handlers[type]=[])).push(fn)},
  dispose(){for(const off of offs)off();offs.length=0;if(raf)cancelAnimationFrame(raf);raf=0;clear();if(root)root.remove();if(style)style.remove()}
 };
}
