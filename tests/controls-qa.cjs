const fs=require('fs'),vm=require('vm'),assert=require('node:assert/strict'),path=require('path');
const input=process.argv[2]||path.join(__dirname,'..','index.html'),html=fs.readFileSync(input,'utf8');
const scripts=[...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(x=>x[1]);
const markup=html.slice(html.lastIndexOf('</style>')+8,html.indexOf('<script>'));
const noop=()=>{},all=[],captured=new Map();let failed=0,tests=0,captureFail=false;
function check(name,fn){tests++;try{const a=fn();console.log('PASS',name,a===undefined?'':JSON.stringify(a));}catch(e){failed++;console.error('FAIL',name,e.stack||e.message||e);}}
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
 setAttribute(k,v){v=String(v);attr.set(k,v);if(k==='id')this.id=v;if(k==='class'){cl.clear();for(let x of v.split(/\s+/))if(x)cl.add(x);}if(k==='hidden')this.hidden=true;if(k.startsWith('data-'))this.dataset[k.slice(5).replace(/-([a-z])/g,(_,a)=>a.toUpperCase())]=v;},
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
const sandbox=target({console,innerWidth:390,innerHeight:844,devicePixelRatio:2,performance:{now:()=>Date.now()},requestAnimationFrame:noop,cancelAnimationFrame:noop,setTimeout:noop,clearTimeout:noop,location:{reload:noop},localStorage:{getItem:()=>null,setItem:noop},navigator:{maxTouchPoints:5,hardwareConcurrency:8,deviceMemory:8},document,matchMedia:q=>({matches:q.includes('coarse'),addEventListener:noop,removeEventListener:noop}),getComputedStyle:e=>e.style,PointerEvent:function(t,x){return event(t,x)},KeyboardEvent:function(t,x){return event(t,x)},Event:function(t,x){return event(t,x)}});
document._eventParent=sandbox;sandbox.window=sandbox;
const ctx=vm.createContext(sandbox);vm.runInContext(scripts[0],ctx);
const Renderer=class{constructor(){this.domElement=element('canvas');this.domElement._rect={left:0,top:0,width:390,height:844};this.shadowMap={};}setPixelRatio(){}setSize(){}render(s,c){s.updateMatrixWorld(true);c.updateMatrixWorld(true);this.frames=(this.frames||0)+1;}};
sandbox.THREE.WebGLRenderer=Renderer;
try{vm.runInContext(scripts[1].replace(/}\s*$/,'globalThis.__testRun=source=>eval(source);\n}'),ctx,{timeout:120000});}catch(e){console.error(e.stack);process.exit(2);}
const run=s=>sandbox.__testRun(s),read=s=>JSON.parse(run('JSON.stringify(('+s+'))')),get=id=>document.getElementById(id),data=k=>document.querySelectorAll('[data-k]').find(e=>e.dataset.k===k);
const canvas=run('R.domElement');
const keys=(...actions)=>read('['+actions.map(k=>'!!keys.'+k).join(',')+']');
const held=k=>run('!!keys.'+k);
const key=(type,code,extra={})=>sandbox.dispatchEvent(event(type,{code,key:code,repeat:false,...extra}));
function pointer(el,type,id,x=50,y=50,extra={}){assert.ok(el,'pointer target absent');const dst=(type==='pointermove'||type==='pointerup'||type==='pointercancel')&&captured.get(id)||el;const e=event(type,{pointerId:id,pointerType:'touch',button:0,buttons:type==='pointerup'||type==='pointercancel'?0:1,clientX:x,clientY:y,isPrimary:id===1,...extra});dst.dispatchEvent(e);if(type==='pointerup'||type==='pointercancel'){if(captured.get(id))captured.get(id).releasePointerCapture(id);}return e;}
function start(){captured.clear();run('if(replay)stopReplay();garage(false);paused=false;clearInput();reset();draw()');}
function click(id){assert.ok(get(id),'missing '+id);get(id).click();}
check('all existing HTML control and HUD IDs resolve; no dynamic duplicate IDs',()=>{
 const required=[...new Set([...scripts[1].matchAll(/\$\('([^']+)'\)/g)].map(x=>x[1]))].filter(x=>x!=='graphicsError');
 const missing=required.filter(id=>!get(id));
 const ids=all.filter(e=>e.id).map(e=>e.id),duplicates=[...new Set(ids.filter((x,i)=>ids.indexOf(x)!==i))];
 assert.deepEqual(missing,[]);assert.deepEqual(duplicates,[]);
 return {required:required.length,ids:ids.length};
});
check('keyboard driving, key aliases, camera and pause controls',()=>{
 start();key('keydown','KeyW');key('keydown','KeyD');assert.deepEqual(keys('KeyW','KeyD'),[true,true]);run('for(let i=0;i<30;i++)step(1/60)');assert.ok(run('v>0&&steer!==0'));
 key('keyup','KeyW');assert.deepEqual(keys('KeyW','KeyD'),[false,true]);key('keyup','KeyD');key('keydown','ArrowUp');assert.ok(held('ArrowUp'));key('keyup','ArrowUp');
 const m=run('mode');key('keydown','KeyC');assert.equal(run('mode'),(m+1)%5);key('keydown','KeyC',{repeat:true});assert.equal(run('mode'),(m+1)%5);
 key('keydown','KeyP');assert.ok(run('paused'));key('keydown','KeyW');assert.ok(!held('KeyW'));key('keydown','KeyP');assert.ok(!run('paused'));
 return {speed:run('v'),camera:run('mode')};
});
check('multi-touch gas + brake/handbrake actions remain independently held',()=>{
 start();const gas=data('KeyW'),brake=data('KeyS'),hand=data('Space');
 pointer(gas,'pointerdown',1);pointer(hand,'pointerdown',2);assert.deepEqual(keys('KeyW','Space'),[true,true]);
 pointer(hand,'pointerup',2);assert.deepEqual(keys('KeyW','Space'),[true,false]);
 pointer(brake,'pointerdown',3);assert.deepEqual(keys('KeyW','KeyS'),[true,true]);
 pointer(gas,'pointerup',1);assert.deepEqual(keys('KeyW','KeyS'),[false,true]);pointer(brake,'pointercancel',3);assert.ok(!held('KeyS'));
});
check('two fingers holding same button release only their own input',()=>{
 start();const gas=data('KeyW');pointer(gas,'pointerdown',1);pointer(gas,'pointerdown',2);assert.ok(held('KeyW'));pointer(gas,'pointerup',1);assert.ok(held('KeyW'),'second finger still holds gas');pointer(gas,'pointerup',2);assert.ok(!held('KeyW'));
});
check('keyboard and touch input union on same action',()=>{
 start();const gas=data('KeyW');key('keydown','KeyW');pointer(gas,'pointerdown',8);pointer(gas,'pointerup',8);assert.ok(held('KeyW'),'keyboard gas still held');key('keyup','KeyW');assert.ok(!held('KeyW'));
 pointer(gas,'pointerdown',9);key('keydown','KeyW');key('keyup','KeyW');assert.ok(held('KeyW'),'touch gas still held');pointer(gas,'pointerup',9);assert.ok(!held('KeyW'));
});
check('pointer capture failure releases gas on global pointerup',()=>{
 start();const gas=data('KeyW');captureFail=true;try{pointer(gas,'pointerdown',17);assert.ok(held('KeyW'));pointer(document,'pointerup',17);assert.ok(!held('KeyW'),'lost capture stranded driving input');}finally{captureFail=false;}
});
check('pointer cancel, capture loss, blur and visibility interruption release actions',()=>{
 start();const gas=data('KeyW');pointer(gas,'pointerdown',1);pointer(gas,'pointercancel',1);assert.ok(!held('KeyW'));
 pointer(gas,'pointerdown',2);gas.releasePointerCapture(2);assert.ok(!held('KeyW'));
 pointer(gas,'pointerdown',3);sandbox.dispatchEvent(event('blur'));assert.ok(!held('KeyW')&&run('paused'));pointer(gas,'pointermove',3,80,80);assert.ok(!held('KeyW'));
 start();pointer(gas,'pointerdown',4);document.hidden=true;document.visibilityState='hidden';document.dispatchEvent(event('visibilitychange'));assert.ok(!held('KeyW')&&run('paused'));document.hidden=false;document.visibilityState='visible';
});
check('garage/pause/reset clear all actions; returning does not revive stale touches',()=>{
 start();const gas=data('KeyW');pointer(gas,'pointerdown',1);click('garage');assert.ok(run('menu')&&!held('KeyW'));click('close');assert.ok(!run('menu'));pointer(gas,'pointermove',1);assert.ok(!held('KeyW'));
 pointer(gas,'pointerdown',2);click('pause');assert.ok(run('paused')&&!held('KeyW'));click('pause');pointer(gas,'pointermove',2);assert.ok(!held('KeyW'));
 pointer(gas,'pointerdown',3);click('reset');assert.ok(!held('KeyW'));pointer(gas,'pointermove',3);assert.ok(!held('KeyW'));
});
check('replay entry/exit releases gas and accepts no driving input during playback',()=>{
 start();run('capture(true);for(let n=0;n<20;n++){step(1/60);simClock+=1/60;capture();}');const gas=data('KeyW');pointer(gas,'pointerdown',4);click('replay');assert.ok(run('!!replay')&&!held('KeyW'));
 key('keydown','KeyW');pointer(gas,'pointerdown',5);assert.ok(!held('KeyW'));click('replay');assert.ok(!run('replay')&&!held('KeyW'));pointer(gas,'pointermove',5);assert.ok(!held('KeyW'));
});
check('camera drag responds only to active canvas pointer, ignores after release',()=>{
 start();run('mode=0;orbit=0;draw()');pointer(canvas,'pointerdown',10,120,220);pointer(canvas,'pointermove',10,170,230);assert.equal(run('mode'),0);const before=run('orbit');assert.ok(Math.abs(before)>.1);
 pointer(canvas,'pointermove',11,210,230);assert.equal(run('orbit'),before,'unrelated pointer hijacked orbit');
 pointer(canvas,'pointerup',10,170,230);const last=run('orbit');pointer(canvas,'pointermove',10,300,230);assert.equal(run('orbit'),last,'camera continues after release');
});
check('analog wheel and gas multi-touch: proportional steering and spring return',()=>{
 start();const wheel=get('steerWheel'),gas=data('KeyW');assert.ok(wheel&&gas);wheel._rect={left:12,top:650,width:140,height:140};
 run("setSteeringMode('wheel',false)");
 pointer(gas,'pointerdown',1,340,730);pointer(wheel,'pointerdown',2,82,720);
 pointer(wheel,'pointermove',2,112,720);const right=run('wheelTarget');assert.ok(right>.4&&right<.8,'unexpected analog target '+right);
 assert.ok(held('KeyW')&&run('driveCommands(v).turn')===right);
 run('for(let i=0;i<30;i++)step(1/60)');assert.ok(run('steer>0&&v>0'));
 pointer(wheel,'pointermove',2,12,720);assert.ok(run('wheelTarget')<-.8);
 pointer(wheel,'pointerup',2,12,720);assert.equal(run('wheelTarget'),0);assert.ok(held('KeyW'));assert.ok(!wheel.classList.contains('pressed'));
 pointer(gas,'pointerup',1);assert.ok(!held('KeyW'));return {right,center:run('wheelTarget'),steer:run('steer'),speed:run('v')};
});
check('wheel/arrows mode selector and wheel capture cleanup',()=>{
 start();const wheel=get('steerWheel'),arrows=get('steerArrows'),choice=get('steerMode');assert.ok(wheel&&arrows&&choice);
 run("setSteeringMode('wheel',false)");pointer(wheel,'pointerdown',7,50,50);pointer(wheel,'pointermove',7,85,50);assert.ok(run('wheelTarget')>.5);
 choice.value='arrows';choice.dispatchEvent(event('change'));assert.equal(run('steeringMode'),'arrows');assert.ok(wheel.hidden&&!arrows.hidden);assert.ok(!run('wheelPointer')&&run('wheelTarget')===0);
 let left=data('KeyA'),right=data('KeyD');pointer(left,'pointerdown',21);pointer(right,'pointerdown',22);assert.equal(run('driveCommands(v).turn'),0);pointer(right,'pointerup',22);assert.equal(run('driveCommands(v).turn'),-1);pointer(left,'pointerup',21);
 choice.value='wheel';choice.dispatchEvent(event('change'));assert.equal(run('steeringMode'),'wheel');assert.ok(arrows.hidden&&!wheel.hidden);
 pointer(wheel,'pointerdown',23,50,50);pointer(wheel,'pointermove',23,98,50);assert.ok(run('wheelTarget')>0);sandbox.dispatchEvent(event('pagehide'));assert.ok(!run('wheelPointer')&&run('wheelTarget')===0);
});
check('gas and brake conflict safely stops throttle; keyboard modifier ignored',()=>{
 start();const gas=data('KeyW'),brake=data('KeyS');pointer(gas,'pointerdown',1);pointer(brake,'pointerdown',2);assert.deepEqual(read('driveCommands(0)'),{throttle:0,brake:true,hand:false,turn:0});run('for(let n=0;n<30;n++)step(1/60)');assert.equal(run('v'),0);
 pointer(gas,'pointerup',1);assert.equal(run('driveCommands(0).throttle'),-1);pointer(brake,'pointerup',2);
 key('keydown','KeyW',{ctrlKey:true});assert.ok(!held('KeyW'));key('keydown','KeyW',{repeat:true});assert.ok(!held('KeyW'),'stale keyboard repeat reactivates input');
});
check('camera tap dead zone, vertical drag and pinch zoom with pointer cleanup',()=>{
 start();run('mode=0;resetCameraView();draw()');pointer(canvas,'pointerdown',1,150,230);pointer(canvas,'pointermove',1,154,232);assert.equal(run('mode'),0);pointer(canvas,'pointerup',1,154,232);
 pointer(canvas,'pointerdown',2,160,230);pointer(canvas,'pointermove',2,160,290);assert.equal(run('mode'),0);assert.ok(run('orbitTilt')<.321);pointer(canvas,'pointerup',2,160,290);
 let zoom=run('orbitZoom');pointer(canvas,'pointerdown',3,100,260);pointer(canvas,'pointerdown',4,200,260);pointer(canvas,'pointermove',4,260,260);assert.ok(run('orbitZoom')<zoom);assert.ok(run('orbitZoom')>=3.8);
 pointer(canvas,'pointerup',4,260,260);pointer(canvas,'pointercancel',3,100,260);assert.equal(run('cameraPointers.size'),0);
 let before=run('orbitZoom');canvas.dispatchEvent(event('wheel',{deltaY:100,deltaMode:0}));assert.ok(run('orbitZoom')>before);
 return {before,after:run('orbitZoom'),tilt:run('orbitTilt')};
});
check('hood and cockpit remain first-person during look gesture; reset and blur clear camera pointers',()=>{
 start();
 for(let m of [2,4]){
  run('mode='+m+';resetCameraView();draw()');pointer(canvas,'pointerdown',10,180,300);pointer(canvas,'pointermove',10,280,360);
  assert.equal(run('mode'),m);assert.ok(Math.abs(run('headYaw'))>.1&&Math.abs(run('headPitch'))>.1);
  pointer(canvas,'pointerup',10,280,360);assert.equal(run('cameraPointers.size'),0);
  pointer(canvas,'pointerdown',11,180,300);click('reset');assert.ok(run('cameraPointers.size===0&&headYaw===0&&headPitch===0'));
 }
 run('mode=0;resetCameraView();draw()');pointer(canvas,'pointerdown',12,180,300);sandbox.dispatchEvent(event('blur'));assert.equal(run('cameraPointers.size'),0);
});
check('mobile control markup accessible with selectable steering and safe-area CSS',()=>{
 const names=['steerWheel','steerMode','steerArrows','gasPedal','brakePedal','steerModeMenu'];assert.ok(names.every(id=>get(id)),names.filter(id=>!get(id)).join(','));
 const css=html.slice(html.indexOf('<style>')+7,html.lastIndexOf('</style>'));
 assert.ok(/safe-area-inset-bottom/.test(css)&&/safe-area-inset-(left|right)/.test(css));
 assert.ok(/@media.*(?:max-width|orientation)/.test(css));
 assert.ok(get('steerWheel').getAttribute('aria-label')&&get('gasPedal').getAttribute('aria-label')&&get('brakePedal').getAttribute('aria-label'));
 return {steeringOptions:true,safeAreaRules:true,actualLayout:false};
});
check('camera capture failure releases on document pointerup and pagehide',()=>{
 start();run('mode=0;resetCameraView();draw()');captureFail=true;try{
  pointer(canvas,'pointerdown',80,160,230);pointer(canvas,'pointermove',80,220,230);assert.equal(run('cameraPointers.size'),1);pointer(document,'pointerup',80,220,230);assert.equal(run('cameraPointers.size'),0,'camera pointer stranded by capture failure');
 }finally{captureFail=false;}
 pointer(canvas,'pointerdown',81,160,230);sandbox.dispatchEvent(event('pagehide'));assert.equal(run('cameraPointers.size'),0);
});
check('minimal menu tabs, car pagination, map selection and settings remain functional',()=>{
 start();click('garage');assert.ok(run('menu')&&!get('panel').hidden);
 click('carsTab');assert.equal(run('tab'),0);assert.ok(!get('choices').hidden&&get('maps').hidden&&get('settingsPane').hidden);
 assert.equal(get('choices').children.length,24);assert.equal(get('choices').children.filter(x=>!x.hidden).length,6);
 click('prev');assert.equal(get('choices').children.filter(x=>!x.hidden).length,9);const c=get('choices').children.find(x=>!x.hidden);c.click();assert.ok(run('model')>=9&&run('model')<18);
 click('mapsTab');assert.equal(run('tab'),1);assert.ok(!get('maps').hidden&&get('choices').hidden&&get('settingsPane').hidden);assert.equal(get('maps').children.length,15);get('maps').children[11].click();assert.equal(run('level'),11);
 click('settingsTab');assert.equal(run('tab'),2);assert.ok(!get('settingsPane').hidden&&get('maps').hidden&&get('choices').hidden);assert.ok(!get('trafficRow').hidden&&!get('pedMenu').hidden);
 click('qWeak');assert.ok(run('weakMode'));click('qHigh');assert.ok(run('highQuality'));
 document.querySelectorAll('[data-weather]').find(e=>e.dataset.weather==='2').click();assert.equal(run('weather'),2);
 document.querySelectorAll('[data-surface]').find(e=>e.dataset.surface==='ice').click();assert.equal(run('surfaceMode'),'ice');
 click('dummyNo');assert.ok(!run('dummiesEnabled'));click('dummyYes');assert.ok(run('dummiesEnabled'));
 const ped=run('streetPedEnabled');click('pedToggle');assert.equal(run('streetPedEnabled'),!ped);click('pedToggle');assert.equal(run('streetPedEnabled'),ped);
 const steerModeMenu=get('steerModeMenu');steerModeMenu.value='arrows';steerModeMenu.dispatchEvent(event('change'));assert.equal(run('steeringMode'),'arrows');assert.equal(get('steerMode').value,'arrows');
 steerModeMenu.value='wheel';steerModeMenu.dispatchEvent(event('change'));assert.equal(run('steeringMode'),'wheel');
 assert.ok(get('density').children.length>=2);get('density').children[0].click();assert.equal(run('density'),0);get('density').children[1].click();assert.equal(run('density'),1);assert.equal(run('trafficCap(level,density)'),4);
 click('go');assert.ok(!run('menu')&&get('panel').hidden);return {cars:24,maps:15,settings:9};
});
check('compact HUD retains telemetry and all top-button actions',()=>{
 start();const hud=document.querySelector('aside');
 assert.ok(hud&&hud.contains(get('speed'))&&hud.contains(get('gear'))&&hud.contains(get('health')));
 let details=hud.querySelector('details');assert.ok(details&&details.querySelector('summary')&&!details.getAttribute('open')&&details.contains(get('damageGrid'))&&details.contains(get('runningGear')));
 const slow=run('slow');click('slow');assert.equal(run('slow'),!slow);click('slow');
 const muted=run('muted');click('sound');assert.equal(run('muted'),!muted);click('sound');
 run("setPerformance('hd',false)");click('weakQuick');assert.ok(run('weakMode'));click('weakQuick');assert.ok(!run('weakMode'));
 const old=run('mode');click('cam');assert.equal(run('mode'),(old+1)%5);
 click('pause');assert.ok(run('paused'));click('pause');assert.ok(!run('paused'));
 return {detailsCollapsed:true,buttons:5};
});
console.log('QA SUMMARY',JSON.stringify({testGroups:tests,failures:failed,mock:'DOM events, pointer capture and renderer simulated; actual game JS and Three.js'}));process.exitCode=failed?1:0;
