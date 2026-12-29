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
const closeTo=(a,b,eps=1e-7)=>assert.ok(Math.abs(a-b)<=eps,a+' != '+b);
function prepare(l=11,q='weak'){run(`if(replay)stopReplay();level=${l};urban=level===0;race=level===1;model=21;density=1;configure();garage(false);setPerformance('${q}',false);clearInput();reset();paused=false;mode=0;draw()`);}
function frames(){prepare(2);run(`let setupYaw=[Math.PI-.1,-Math.PI+.1,-Math.PI+.3];for(let i=0;i<3;i++){simClock=i+10;x=2*i;z=3*i;v=i*5;a=follow=setupYaw[i];car.position.set(x,.5,z);car.rotation.y=-a;gear=i+1;damage=i*20;capture(true);}crashMark=11;draw()`);}
function seek(n){const e=get('replaySeek');e.value=String(n);e.dispatchEvent(event('input',{target:e}));}
check('recorder opens through the actual V/control, refuses empty history and navigator, controls are labeled',()=>{
 prepare();click('replay');assert.ok(!run('replay'));frames();run('routeNav.open=true');click('replay');assert.ok(!run('replay'));run('routeNav.open=false');key('keydown','KeyV');
 assert.ok(run('!!replay')&&!get('replayDeck').hidden);assert.ok(body.classList.contains('replaying'));assert.ok(!get('replayMark').hidden);assert.equal(run('replay.mark'),11);assert.equal(get('replaySeek').max,2+'');assert.ok(get('replayTitle').textContent.includes('Удар'));const ids=['replayBack','replayNext','replayLoop','replayOrbit','replaySeek','replayPlay','replayExit','replayRate'];assert.ok(ids.every(id=>!!get(id).getAttribute('aria-label')));key('keydown','Escape');assert.ok(!run('replay')&&!run('menu')&&get('replayDeck').hidden);return {controls:ids.length,mark:11};
});
check('range input actually interpolates car and shortest yaw across ±π; exact boundary chooses new damage and gear',()=>{
 frames();click('replay');seek(.5);assert.ok(!run('replay.playing'));closeTo(run('x'),1);closeTo(run('car.position.x'),1);closeTo(Math.abs(run('a')),Math.PI);assert.equal(run('damage'),0);assert.equal(run('gear'),1);seek(1);assert.equal(run('damage'),20);assert.equal(run('gear'),2);assert.match(get('replayReadout').textContent,/80%/);seek(-10);assert.equal(run('replay.clock'),10);seek(999);assert.equal(run('replay.clock'),12);assert.ok(get('replayNext').disabled);click('replayExit');
});
check('frame stepping selects adjacent real samples on/off grid, pauses, and clamps at both ends',()=>{
 frames();click('replay');seek(.63);click('replayNext');assert.equal(run('replay.clock'),11);key('keydown','ArrowLeft');assert.equal(run('replay.clock'),10);assert.ok(get('replayBack').disabled);key('keydown','ArrowRight');assert.equal(run('replay.clock'),11);seek(1.4);click('replayBack');assert.equal(run('replay.clock'),11);click('replayNext');assert.equal(run('replay.clock'),12);assert.ok(!run('replay.playing'));click('replayExit');
});
check('three actual clock speeds, loop with remainder, terminal hold, restart, global simulation clock remains frozen',()=>{
 frames();click('replay');const live=run('simClock');let prev=run('replay.clock');for(const rate of [.25,.5,1]){assert.equal(run('replay.rate'),rate);run('loop(last+100)');closeTo(run('replay.clock')-prev,.1*rate,1e-6);prev=run('replay.clock');click('replayRate');}assert.equal(run('simClock'),live);
 click('replayLoop');assert.equal(get('replayLoop').getAttribute('aria-pressed'),'true');seek(1.95);click('replayPlay');run('replayAdvance(.4);replayPresent()');closeTo(run('replay.clock'),10.05);click('replayLoop');run('replayAdvance(100);replayPresent()');assert.equal(run('replay.clock'),12);assert.ok(!run('replay.playing')&&!run('menu'));click('replayPlay');assert.ok(run('replay.playing')&&run('replay.clock')===10);key('keydown','KeyP');const freeze=run('replay.clock');run('loop(last+100)');assert.equal(run('replay.clock'),freeze);assert.equal(run('simClock'),live);click('replayExit');
});
check('real collision + deformed traffic + live pedestrian routes + brakes + route + pause + lens return to their exact state in Eco+ and HD',()=>{
 const results=[];
 for(const quality of ['weak','hd']){
  prepare(11,quality);const result=read(`(()=>{const ai=ukFleet.find(o=>o.p.visible);capture(true);for(let i=0;i<60;i++){step(1/60);simClock+=1/60;capture();}const intact=history[0];
 v=24;hit(24,0,1);dentTraffic(ai,19,.9,.2);ai.broken=true;ai.speed=3.93;ai.kx=1.3;
 for(let i=0;i<45;i++){step(1/60);simClock+=1/60;capture();}capture(true);routeChooseWorld(120,-200);
 mode=4;resetCameraView();headYaw=camHeadYaw=.23;headPitch=camHeadPitch=.11;paused=true;draw();
 brakePressure=.37;rearLock=.16;brakeDirection=-1;brakeHoldTime=.24;acc=.003;
 const lens=()=>JSON.stringify(replayCameraSave()),ped=()=>JSON.stringify(streetPedSim.records.map(t=>[t.id,t.x,t.z,t.yaw,t.phase,t.progress,t.waiting,t.route?.id])),modeled=()=>JSON.stringify([x,y,z,a,v,u,pitch,follow,damage,rpm,gear,shake,trip,peak,impactCount,crushDepth,zones,frameDamage,[...axleDamage],wheels.map(w=>[w.tireWear,w.harm,w.p.position.toArray(),w.p.quaternion.toArray(),w.p.visible]),[brakePressure,rearLock,brakeDirection,brakeHoldTime],acc,simClock]),traffic=()=>JSON.stringify(ukFleet.map(o=>[o.p.position.toArray(),o.p.quaternion.toArray(),o.p.visible,o.speed,o.kx,o.kz,o.broken,o.split])),route=()=>JSON.stringify([routeNav.lastX,routeNav.lastZ,routeNav.distance,routeNav.arrived,routeNav.path.map(v=>[v.x,v.z])]);
 const pb=pieces.map(p=>p.att.array.slice()),ab=ai.skin.map(p=>p.att.array.slice()),precise=(list,saved)=>list.every((p,i)=>p.att.array.every((v,j)=>v===saved[i][j])),old=[lens(),ped(),modeled(),traffic(),route()];
 const oldDamage=damage;replayButton.onclick();replaySeek(intact.time);const oldFrame=damage<oldDamage&&!ai.broken&&streetReplayPeople!==streetPedSim.records;replayCine();replaySeek(replay.start+.32);replayStepFrame(1);stopReplay();
 return {oldFrame,carVertices:precise(pieces,pb),aiVertices:precise(ai.skin,ab),restored:[lens(),ped(),modeled(),traffic(),route()].map((v,i)=>v===old[i]),paused,menu,people:streetPedSim.records.length,released:streetReplayPeople===null&&!replay};})()`);
  assert.ok(result.oldFrame&&result.carVertices&&result.aiVertices&&result.restored.every(Boolean)&&result.paused&&!result.menu&&result.released&&result.people>0,JSON.stringify(result));results.push({quality,...result});
 }return results;
});
check('physics continues from the saved live frame, not the scrubbed ghost; cinematic drag + orbit controls never change driving camera',()=>{
 frames();const liveLens=run('JSON.stringify(replayCameraSave())');click('replay');click('replayOrbit');assert.ok(run('mode===3&&replay.cine'));let before=run('orbit');seek(1.8);assert.ok(Math.abs(run('orbit')-before)>.2);pointer(canvas,'pointerdown',3,130,330);pointer(canvas,'pointermove',3,200,355);assert.notEqual(run('orbit'),before);pointer(canvas,'pointerup',3,200,355);const n=run('orbit');click('replayOrbit');assert.equal(run('mode'),0);assert.ok(!run('replay.cine'));seek(0);click('replayExit');assert.equal(run('x'),4);assert.equal(run('JSON.stringify(replayCameraSave())'),liveLens);assert.ok(run('!replay&&!paused&&cameraPointers.size===0'));run('step(1/120)');assert.ok(run('Number.isFinite(x+v+z)'));return {manualYaw:n};
});
check('regenerated retired debris is one temporary mesh, moves between captured poses and is detached again on exit',()=>{
 prepare(2);const o=read(`(()=>{const m=new T.Mesh(new T.BoxGeometry(.1,.1,.1),new T.MeshBasicMaterial());S.add(m);flying.push({p:m,kind:'part'});simClock=1;capture(true);m.position.x=10;simClock=2;capture(true);flying.pop();S.remove(m);m.geometry.dispose();m.position.x=19;simClock=3;capture(true);replayButton.onclick();const attached=m.parent===S;replaySeek(1.5);const mid=m.position.x;replaySeek(3);const off=!m.visible;stopReplay();return {attached,mid,off,detached:m.parent===null,restored:m.position.x===19&&m.visible===true};})()`);assert.deepEqual(o,{attached:true,mid:5,off:true,detached:true,restored:true});return o;
});
check('Eco+ recorder remains bounded and shares undeformed geometry; background interruption is paused, no ghost from reset or garage',()=>{
 prepare(11,'weak');run('for(let i=0;i<180;i++){simClock+=.21;capture();}');assert.equal(run('history.length'),52);assert.equal(run('new Set(history.map(f=>f.skin)).size'),1);click('replay');assert.ok(run('replay.frames.every(f=>history.includes(f))'));document.hidden=true;document.dispatchEvent(event('visibilitychange'));assert.ok(!run('replay.playing'));const t=run('replay.clock');run('replayAdvance(2)');assert.equal(run('replay.clock'),t);document.hidden=false;click('replayExit');assert.ok(run('paused'));click('replay');click('garage');assert.ok(run('!replay&&menu')&&get('replayDeck').hidden&&!body.classList.contains('replaying'));click('close');click('replay');click('reset');assert.ok(run('!replay&&history.length===0&&!menu')&&get('replayDeck').hidden&&!body.classList.contains('replaying'));
 return {frames:52,uniqueUndamagedSkins:1};
});
console.log('QA SUMMARY',JSON.stringify({testGroups:tests,failures:failed,mock:'DOM events and GPU renderer simulated; real game JavaScript and Three.js geometry.'}));process.exitCode=failed?1:0;
