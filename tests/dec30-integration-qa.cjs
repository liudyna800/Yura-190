const fs=require('fs'),vm=require('vm'),assert=require('node:assert/strict'),path=require('path');
const input=process.argv[2]||path.join(__dirname,'..','index.html'),html=fs.readFileSync(input,'utf8');
const scripts=[...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(x=>x[1]);
const markup=html.slice(html.lastIndexOf('</style>')+8,html.indexOf('<script>'));
const noop=()=>{},all=[],captured=new Map();let failed=0,tests=0,captureFail=false;
function check(name,fn){if(process.env.QA_MATCH&&!name.includes(process.env.QA_MATCH))return;tests++;try{const a=fn();console.log('PASS',name,a===undefined?'':JSON.stringify(a));}catch(e){failed++;console.error('FAIL',name,e.stack||e.message||e);}}
function event(type,extra={}){
 const o={type,bubbles:true,cancelable:true,defaultPrevented:false,propagationStopped:false,immediateStopped:false,timeStamp:Date.now(),preventDefault(){if(this.cancelable)this.defaultPrevented=true;},stopPropagation(){this.propagationStopped=true;},stopImmediatePropagation(){this.immediateStopped=true;this.stopPropagation();},...extra};
 return o;
}
function target(obj={}){
 const handlers=new Map();return Object.assign(obj,{
 addEventListener(t,fn,opts){if(!handlers.has(t))handlers.set(t,[]);handlers.get(t).push({fn,once:opts?.once});},
 removeEventListener(t,fn){if(handlers.has(t))handlers.set(t,handlers.get(t).filter(r=>r.fn!==fn));},
 dispatchEvent(e){if(!e.target)e.target=this;e.currentTarget=this;const prop=this['on'+e.type];if(typeof prop==='function')prop.call(this,e);for(let r of [...(handlers.get(e.type)||[])]){if(e.immediateStopped)break;r.fn.call(this,e);if(r.once)this.removeEventListener(e.type,r.fn);}if(e.bubbles&&!e.propagationStopped){const p=this.parentNode||this._eventParent;if(p&&p!==this&&p.dispatchEvent)p.dispatchEvent(e);}return !e.defaultPrevented;},
 });
}
function selectorMatch(e,q){
 q=q.trim();if(q.includes(','))return q.split(',').some(s=>selectorMatch(e,s));
 if(q==='*')return true;
 if(q.startsWith('#'))return e.id===q.slice(1);
 const m=q.match(/^([\w-]+)?\[([\w-]+)(?:=['"]?([^'"]]+)['"]?)?\]$/);
 if(m){if(m[1]&&e.tagName!==m[1].toUpperCase())return false;const value=e.getAttribute(m[2]);return value!==null&&(m[3]===undefined||value===m[3]);}
 if(q.startsWith('.'))return q.slice(1).split('.').every(x=>e.classList.contains(x));
 if(q.includes(' ')){const a=q.split(/\s+/),last=a.pop();return selectorMatch(e,last)&&!!e.parentNode?.closest(a.join(' '));}
 return q.toUpperCase()===e.tagName;
}
function element(tag='div',id=''){
 const cl=new Set(),attr=new Map(),style={setProperty(k,v){this[k]=String(v);},removeProperty(k){delete this[k]},getPropertyValue(k){return this[k]||'';}};
 const e=target({tagName:tag.toUpperCase(),id,children:[],parentNode:null,dataset:{},hidden:false,disabled:false,textContent:'',innerHTML:'',style,scrollTop:0,scrollLeft:0,clientWidth:100,clientHeight:100,
 classList:{add(...xs){xs.forEach(x=>cl.add(x))},remove(...xs){xs.forEach(x=>cl.delete(x))},contains:x=>cl.has(x),toggle(x,on){on??=!cl.has(x);on?cl.add(x):cl.delete(x);return on;}},
 setAttribute(k,v){v=String(v);attr.set(k,v);if(k==='id')this.id=v;if(k==='width'||k==='height')this[k]=Number(v);if(k==='class'){cl.clear();for(let x of v.split(/\s+/))if(x)cl.add(x);}if(k==='hidden')this.hidden=true;if(k.startsWith('data-'))this.dataset[k.slice(5).replace(/-([a-z])/g,(_,a)=>a.toUpperCase())]=v;},
 getAttribute(k){if(k==='id')return this.id||null;if(k.startsWith('data-'))return this.dataset[k.slice(5).replace(/-([a-z])/g,(_,a)=>a.toUpperCase())]??null;return attr.get(k)??null;},
 removeAttribute(k){attr.delete(k);if(k==='hidden')this.hidden=false;},
 append(...xs){for(let x of xs){if(typeof x==='string')continue;x.parentNode=this;this.children.push(x);}},
 appendChild(x){this.append(x);return x;},contains(x){return x===this||this.children.some(c=>c.contains(x));},
 remove(){if(this.parentNode)this.parentNode.children=this.parentNode.children.filter(c=>c!==this);this.parentNode=null;},
 replaceChildren(...xs){for(let c of this.children)c.parentNode=null;this.children=[];this.append(...xs);},
 matches(q){return selectorMatch(this,q);},closest(q){return this.matches(q)?this:this.parentNode?.closest(q)||null;},
 querySelectorAll(q){return all.filter(x=>x!==this&&this.contains(x)&&selectorMatch(x,q));},querySelector(q){return this.querySelectorAll(q)[0]||null;},
 getBoundingClientRect(){const r=this._rect||{left:0,top:0,width:this.clientWidth,height:this.clientHeight};return{...r,x:r.left,y:r.top,right:r.left+r.width,bottom:r.top+r.height};},
 setPointerCapture(pid){if(captureFail)throw Error('capture unavailable (simulated)');captured.set(pid,this);},
 releasePointerCapture(pid){if(captured.get(pid)===this){captured.delete(pid);this.dispatchEvent(event('lostpointercapture',{pointerId:pid,pointerType:'touch'}));}},
 hasPointerCapture(pid){return captured.get(pid)===this;},
 click(){if(!this.disabled)this.dispatchEvent(event('click',{pointerId:-1,button:0}));},focus(){document.activeElement=this;},blur(){if(document.activeElement===this)document.activeElement=body;},
 getContext(){return new Proxy({createImageData:(w,h)=>({data:new Uint8ClampedArray(w*h*4)}),createLinearGradient:()=>({addColorStop:noop}),createRadialGradient:()=>({addColorStop:noop}),measureText:x=>({width:String(x).length*8})},{get:(o,k)=>o[k]??noop});}
 });
 Object.defineProperty(e,'className',{get:()=>[...cl].join(' '),set:v=>e.setAttribute('class',v)});
 all.push(e);return e;
}
const body=element('body'),stack=[body],voidTags=new Set(['br','img','hr','input','meta','link','source','wbr']);
for(let token of markup.matchAll(/<!--[\s\S]*?-->|<\/?[a-z][^>]*>|[^<]+/gi)){
 const t=token[0];if(t.startsWith('<!--'))continue;
 if(t.startsWith('</')){if(stack.length>1)stack.pop();continue;}
 if(!t.startsWith('<')){if(stack.length>1)stack.at(-1).textContent+=t.trim();continue;}
 const m=t.match(/^<([\w-]+)([\s\S]*?)\/? >$/i)||t.match(/^<([\w-]+)([\s\S]*?)\/?\s*>$/i);if(!m)continue;
 const elem=element(m[1]);for(let a of m[2].matchAll(/([\w:-]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+)))?/g))elem.setAttribute(a[1],a[2]??a[3]??a[4]??'');
 stack.at(-1).append(elem);if(!voidTags.has(m[1].toLowerCase())&&!t.endsWith('/>'))stack.push(elem);
}
const document=target({body,hidden:false,visibilityState:'visible',activeElement:body,
 getElementById:id=>all.find(e=>e.id===id)||null,createElement:element,
 querySelectorAll:q=>all.filter(e=>body.contains(e)&&selectorMatch(e,q)),querySelector:q=>document.querySelectorAll(q)[0]||null,
 documentElement:element('html'),elementFromPoint:()=>null});
body._eventParent=document;
let clock=0,rafID=0;const pending=new Map();
const sandbox=target({console,innerWidth:390,innerHeight:844,devicePixelRatio:2,performance:{now:()=>clock},requestAnimationFrame:fn=>{pending.set(++rafID,fn);return rafID;},cancelAnimationFrame:id=>pending.delete(id),setTimeout:noop,clearTimeout:noop,location:{reload:noop},localStorage:{getItem:()=>null,setItem:noop},navigator:{maxTouchPoints:5,hardwareConcurrency:8,deviceMemory:8},document,matchMedia:q=>({matches:q.includes('coarse'),addEventListener:noop,removeEventListener:noop}),getComputedStyle:e=>e.style,PointerEvent:function(t,x){return event(t,x)},KeyboardEvent:function(t,x){return event(t,x)},Event:function(t,x){return event(t,x)}});
document._eventParent=sandbox;sandbox.window=sandbox;
const ctx=vm.createContext(sandbox);
vm.runInContext('let qaSeed=324885911; Math.random=()=>((qaSeed=Math.imul(qaSeed,1664525)+1013904223|0)>>>0)/4294967296;',ctx);
vm.runInContext(scripts[0],ctx);
const Renderer=class{constructor(){this.domElement=element('canvas');this.domElement._rect={left:0,top:0,width:390,height:844};this.shadowMap={};}setPixelRatio(){}setSize(){}render(s,c){s.updateMatrixWorld(true);c.updateMatrixWorld(true);this.frames=(this.frames||0)+1;}};
sandbox.THREE.WebGLRenderer=Renderer;
try{vm.runInContext(scripts[1].replace(/}\s*$/,'globalThis.__testRun=source=>eval(source);\n}'),ctx,{timeout:120000});}catch(e){console.error(e.stack);process.exit(2);}
const run=s=>sandbox.__testRun(s),read=s=>JSON.parse(run('JSON.stringify(('+s+'))')),get=id=>document.getElementById(id),data=k=>document.querySelectorAll('[data-k]').find(e=>e.dataset.k===k);
const canvas=run('R.domElement');
const keys=(...actions)=>read('['+actions.map(k=>'!!keys.'+k).join(',')+']');
const held=k=>run('!!keys.'+k);
const key=(type,code,extra={})=>(document.activeElement||document.body).dispatchEvent(event(type,{code,key:code,repeat:false,...extra}));
function pointer(el,type,id,x=50,y=50,extra={}){assert.ok(el,'pointer target absent');const dst=(type==='pointermove'||type==='pointerup'||type==='pointercancel')&&captured.get(id)||el;const e=event(type,{pointerId:id,pointerType:'touch',button:0,buttons:type==='pointerup'||type==='pointercancel'?0:1,clientX:x,clientY:y,isPrimary:id===1,...extra});dst.dispatchEvent(e);if(type==='pointerup'||type==='pointercancel'){if(captured.get(id))captured.get(id).releasePointerCapture(id);}return e;}
function start(){captured.clear();run('if(replay)stopReplay();garage(false);paused=false;clearInput();reset();draw()');}
function click(id){assert.ok(get(id),'missing '+id);get(id).click();}

function configureMap(m){run(`level=${m};urban=level===0;race=level===1;configure();garage(false);paused=false;draw();true`);}

// Mock DOM/RAF/GPU; all actual map, car, input, physics, and replay code runs from released HTML.
function raf(count,ms=1000/60){
 for(let i=0;i<count;i++){
  const batch=[...pending.values()];pending.clear();clock+=ms;
  for(const cb of batch)cb(clock);
 }
}
function prepare(map,car=21){
 run(`if(replay)stopReplay();if(routeNav.open)routeClose();serviceSet(false);setWeather(0);level=${map};model=${car};urban=level===0;race=level===1;density=1;configure();garage(false);clearInput()`);
}
// Optional map shards retain identical per-car driving and render assertions.
const matrixStart=Number(process.env.QA_MAP_START||0),matrixEnd=Number(process.env.QA_MAP_END||100000);
if(!Number.isInteger(matrixStart)||!Number.isInteger(matrixEnd)||matrixStart<0||matrixEnd<=matrixStart)throw Error('invalid matrix shard');
if(process.env.QA_SKIP_MATRIX!=='1')check('all car-map combinations: Eco+ and HD; accelerate, steer, brake, render',()=>{
 const r=read(`(()=>{
  const initial=[tracks.length,cars.length], bad=[],driven={weak:0,hd:0},stationary=[],frames=R.frames||0;
  for(const q of ['weak','hd']){
   setPerformance(q,false,false);
   for(let l=${matrixStart};l<Math.min(tracks.length,${matrixEnd});l++)for(let m=0;m<cars.length;m++){
    level=l;model=m;urban=l===0;race=l===1;density=1;configure();garage(false);
    const sx=x,sz=z,t=q==='weak'?1/60:1/120,count=Math.round(2/t);
    for(let i=0;i<count;i++){
     // Existing, realistic digital controls: launch straight, steer gently,
     // run out of throttle, then apply service brake.
     keys.KeyW=i*t<1.5;keys.KeyD=i*t>=.75&&i*t<.88;keys.KeyS=i*t>=1.65;
     step(t);simClock+=t;
     if(![x,y,z,v,u,vy,steer,yaw,rpm,damage,trip].every(Number.isFinite)||wheels.some(w=>!w.p.position.toArray().every(Number.isFinite))){
      bad.push([q,l,m,i,'nonfinite']);break;
     }
    }
    draw();
    if(!C.position.toArray().every(Number.isFinite)||!C.projectionMatrix.elements.every(Number.isFinite))bad.push([q,l,m,'camera']);
    if(hypot(x-sx,z-sz)<.03)stationary.push([q,l,m]);
    driven[q]++;
   }
  }
  return {initial,driven,bad,stationary,frames:(R.frames||0)-frames};
 })()`);
 assert.equal(r.initial[0]>=15,true);assert.equal(r.initial[1]>=24,true);
 assert.equal(r.driven.weak,(Math.min(r.initial[0],matrixEnd)-matrixStart)*r.initial[1]);assert.equal(r.driven.hd,r.driven.weak);
 assert.deepEqual(r.bad,[]);
 assert.ok(r.stationary.length===0,JSON.stringify(r.stationary));
 assert.ok(r.frames>=r.driven.weak+r.driven.hd);return r;
});
check('real GPS modal isolates keyboard and touch and restores drive mode',()=>{
 prepare(11);setMobile();
 pointer(get('gasPedal'),'pointerdown',1);assert.equal(held('KeyW'),true);
 click('map');assert.equal(run("routeNav.open&&paused&&$('routeOverlay').hidden===false&&!keys.KeyW"),true);
 const before=read('({simClock,x,z,v,mode})');
 // Through the game event chain, not by mutating pause or movement directly.
 key('keydown','KeyP');key('keyup','KeyP');key('keydown','KeyW');
 key('keydown','KeyC');pointer(get('gasPedal'),'pointerdown',2);
 raf(20);
 const after=read('({simClock,x,z,v,mode,paused,gassing:!!keys.KeyW})');
 pointer(get('gasPedal'),'pointercancel',1);pointer(get('gasPedal'),'pointercancel',2);key('keyup','KeyW');
 key('keydown','Escape');assert.equal(run('routeNav.open'),false);
 const resumed=!run('paused');pointer(get('gasPedal'),'pointerdown',3);const accepts=held('KeyW');pointer(get('gasPedal'),'pointercancel',3);
 assert.equal(resumed,true);assert.equal(accepts,true);assert.equal(held('KeyW'),false);
 assert.deepEqual(after,{...before,paused:true,gassing:false});
 click('pause');click('map');click('routeConfirm');assert.equal(run('paused'),true,'original pause lost after closing navigator');
 click('pause');
 return {pausedWhileOpen:after.paused,unchangedSim:after.simClock===before.simClock,touchRestored:accepts,restoredOriginalPause:true};
});
function setMobile(){
 sandbox.innerWidth=390;sandbox.innerHeight=844;sandbox.devicePixelRatio=2;
 run("setPerformance('weak',false,false);setSteeringMode('wheel',false);resize();clearInput()");
 get('steerWheel')._rect={left:9,top:700,width:134,height:134};
}
check('gas + wheel gestures, pointer loss, rotation and blur do not stick',()=>{
 prepare(11);setMobile();
 const gas=get('gasPedal'),wheel=get('steerWheel');
 pointer(gas,'pointerdown',1,340,780);
 pointer(wheel,'pointerdown',2,76,700);
 pointer(wheel,'pointermove',2,122,720);
 assert.ok(run('keys.KeyW&&wheelPointer?.id===2&&abs(wheelTarget)>.05'));
 raf(20);
 assert.ok(run('v>0&&[x,y,z,steer].every(Number.isFinite)'));
 pointer(wheel,'pointercancel',2,122,720);
 assert.ok(!run('wheelPointer')&&held('KeyW'));
 sandbox.innerWidth=844;sandbox.innerHeight=390;sandbox.dispatchEvent(event('resize'));raf(3);
 sandbox.dispatchEvent(event('blur'));raf(3);
 assert.ok(run('paused&&!keys.KeyW&&!wheelPointer&&drivingPointers.size===0'));
 const stopped=read('[x,z,simClock]');raf(20);assert.deepEqual(read('[x,z,simClock]'),stopped);
 click('pause');key('keydown','KeyW',{repeat:true});assert.equal(held('KeyW'),false,'held key auto-repeat resurrected after blur');
 key('keyup','KeyW');return {screens:['390×844','844×390'],pausedOnBlur:true,multiTouch:true,mockDOM:true};
});
check('replay and service toggles cannot mutate ranked results or running race state',()=>{
 run("serviceSet(false);astraEnv.mode='classic';slow=false;missionStart('air-slalom')");
 assert.equal(run('mission.ranked'),true);setMobile();
 const gas=get('gasPedal');pointer(gas,'pointerdown',1,339,779);raf(40);pointer(gas,'pointerup',1);
 assert.ok(run('history.length>=2&&mission.elapsed>0'));
 const before=read('({x,z,v,simClock,index:mission.index,elapsed:mission.elapsed,ranked:mission.ranked})');
 click('replay');assert.ok(run('!!replay'));click('replayBack');click('replayNext');raf(10);
 assert.equal(run('mission.elapsed'),before.elapsed);click('replayExit');
 const after=read('({x,z,v,simClock,index:mission.index,elapsed:mission.elapsed,ranked:mission.ranked})');assert.deepEqual(after,before);
 click('garage');click('settingsTab');click('serviceToggle');assert.equal(run('serviceEnabled'),true);assert.equal(run('mission.ranked'),false);click('serviceToggle');assert.equal(run('serviceEnabled'),false);click('close');
 assert.equal(run('mission.ranked'),false);click('reset');assert.equal(run('mission'),null);assert.equal(run('replay'),null);assert.equal(run('history.length'),0);
 return {liveReplayRestored:true,serviceToggleUnranked:true,resetClearedHistory:true,events:'RAF and real input listeners'};
});
console.log('DEC30 INTEGRATION QA SUMMARY',JSON.stringify({groups:tests,failures:failed,renderer:'mock; delivered HTML, actual Three.js maths, actual game logic'}));
process.exitCode=failed?1:0;
