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
const storage=new Map();
const sandbox=target({console,innerWidth:390,innerHeight:844,devicePixelRatio:2,performance:{now:()=>Date.now()},requestAnimationFrame:noop,cancelAnimationFrame:noop,setTimeout:noop,clearTimeout:noop,location:{reload:noop},localStorage:{getItem:k=>storage.get(k)??null,setItem:(k,v)=>storage.set(k,String(v))},navigator:{maxTouchPoints:5,hardwareConcurrency:8,deviceMemory:8},document,matchMedia:q=>({matches:q.includes('coarse'),addEventListener:noop,removeEventListener:noop}),getComputedStyle:e=>e.style,PointerEvent:function(t,x){return event(t,x)},KeyboardEvent:function(t,x){return event(t,x)},Event:function(t,x){return event(t,x)}});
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

function prep(m=21,l=9,surface='auto'){
 run(`if(replay)stopReplay();level=${l};urban=level===0;race=level===1;model=${m};density=0;configure();garage(false);setWeather(0);setPerformance('weak',false);trafficLimit();clearInput();surfaceMode='${surface}';x=y=v=u=vy=pitch=roll=air=yaw=a=follow=steer=0;z=${l===9?210:60};damage=0;gear=1;rpm=850;resetCarTune();`);
}
check('workshop defaults and all control IDs / persistence key',()=>{
 prep();assert.deepStrictEqual(read('tuneActive'),{profile:'stock',steering:'stock',tyres:'road',traction:'stock',brake:'stock'});
 const ids=['tuneGroup','tuneProfile','tuneSteering','tuneTyres','tuneTraction','tuneBrake','tuneReset','tuneSummary','tuneTelemetry'];for(let id of ids)assert.ok(get(id),id);
 assert.equal(run('tuneRack()'),1);assert.equal(run('tuneTyreFactor()'),1);assert.equal(run('tuneBrakeTime()'),1);
 return {ids:ids.length,defaults:read('tuneActive')};
});
check('workshop controls save independent per-car choices and restore factory options',()=>{
 prep();run('garage(true);garageTab(2)');const el=get('tuneProfile');el.value='sport';el.dispatchEvent(event('change'));assert.equal(run('tuneActive.profile'),'sport');
 run("setCarTune('tyres','winter');setCarTune('steering','sharp')");
 let saved=JSON.parse(storage.get('razlom18-car-tuning-v1'));assert.equal(saved['Hyundai Solaris 2011'].profile,'sport');
 run('model=0;configure()');assert.equal(run('tuneActive.profile'),'stock');run("setCarTune('profile','comfort')");
 run('model=21;configure()');assert.equal(run('tuneActive.tyres'),'winter');click('tuneReset');assert.deepEqual(read('tuneActive'),read('tuneStock'));
 run('model=0;configure()');assert.equal(run('tuneActive.profile'),'comfort');run('resetCarTune()');
 assert.equal(run("setCarTune('profile','invalid')"),false);
 return {stored:JSON.parse(storage.get('razlom18-car-tuning-v1'))};
});
check('comfort and sport profiles alter actual engine response and shift strategy',()=>{
 const trial=p=>{prep();run(`setCarTune('profile','${p}')`);return read(`(()=>{let t60=0,shifts=[],last=gear;keys.KeyW=1;for(let n=0;n<660;n++){step(1/60);if(n===11)var early=v;if(!t60&&v*3.6>=60)t60=(n+1)/60;if(gear!==last){shifts.push({gear,speed:v*3.6});last=gear;}}return {t60,early,shifts,speed:v*3.6,damage}})()`)};
 const stock=trial('stock'),comfort=trial('comfort'),sport=trial('sport');assert.equal(stock.damage+comfort.damage+sport.damage,0);assert.ok(sport.early>stock.early&&stock.early>comfort.early,JSON.stringify({stock,comfort,sport}));
 assert.ok(comfort.shifts[0].speed<stock.shifts[0].speed&&stock.shifts[0].speed<sport.shifts[0].speed); for(let result of [stock,comfort,sport]){assert.ok(result.t60>0&&result.speed>90);assert.ok(result.shifts.every((g,i)=>i===0||g.gear===result.shifts[i-1].gear+1),'full throttle must never hunt gears '+JSON.stringify(result.shifts));}
 return {stock,comfort,sport};
});
check('soft and sharp steering alter early actual steering-wheel movement',()=>{
 const trial=p=>{prep(21,10);run(`setCarTune('steering','${p}')`);return read(`(()=>{v=20/3.6;keys.KeyD=1;for(let i=0;i<5;i++)step(1/60);return {angle:steer,yaw,speed:v*3.6}})()`)};
 const soft=trial('soft'),stock=trial('stock'),sharp=trial('sharp');assert.ok(soft.angle<stock.angle&&stock.angle<sharp.angle,JSON.stringify({soft,stock,sharp}));
 return {soft,stock,sharp};
});
check('tyre compound physically changes ice stopping distance without free grip in incompatible conditions',()=>{
 const trial=p=>{prep(21,9,'ice');run(`setCarTune('tyres','${p}')`);return read(`(()=>{v=80/3.6;gear=3;let zz=z;keys.KeyS=1;for(let i=0;i<2500&&v>.08;i++)step(1/60);return {distance:zz-z,speed:v*3.6,damage}})()`)};
 const road=trial('road'),sport=trial('sport'),winter=trial('winter');assert.equal(road.damage+sport.damage+winter.damage,0);assert.ok(winter.distance<road.distance*.86&&sport.distance>road.distance*1.15,JSON.stringify({road,sport,winter}));return {road,sport,winter};
});
check('brake response setting alters measured pedal pressure and early braking distance',()=>{
 const trial=p=>{prep();run(`setCarTune('brake','${p}')`);return read(`(()=>{v=80/3.6;gear=3;keys.KeyS=1;for(let i=0;i<8;i++)step(1/60);return {pressure:brakePressure,speed:v*3.6}})()`)};
 const soft=trial('soft'),stock=trial('stock'),sharp=trial('sharp');assert.ok(soft.pressure<stock.pressure&&stock.pressure<sharp.pressure&&soft.speed>sharp.speed,JSON.stringify({soft,stock,sharp}));return {soft,stock,sharp};
});
check('extra traction control actually meters engine torque on ice and updates telemetry',()=>{
 const trial=p=>{prep(21,9,'ice');run(`setCarTune('traction','${p}')`);return read(`(()=>{keys.KeyW=1;let scale=1;for(let i=0;i<180;i++){step(1/60);scale=Math.min(scale,tuneDriveScale)}draw();return {scale,speed:v*3.6,telemetry:$('tuneTelemetry').textContent,damage}})()`)};
 const stock=trial('stock'),assist=trial('assist'),snow=trial('snow');assert.ok(stock.scale===1&&assist.scale<.9&&snow.scale<assist.scale&&snow.speed<stock.speed,JSON.stringify({stock,assist,snow}));assert.ok(snow.telemetry.includes('Тяга')||snow.telemetry.includes('Мокро'));
 return {stock,assist,snow};
});
check('sprung body profiles respond differently to equal lateral load and settle',()=>{
 const trial=p=>{prep();run(`setCarTune('profile','${p}')`);return read(`(()=>{resetSuspension();roll=0;suspensionLateral=5;for(let i=0;i<120;i++)suspensionStep(1/60,0,0,true);let settled=roll;suspensionLateral=0;for(let i=0;i<120;i++)suspensionStep(1/60,0,0,true);return {settled,end:roll}})()`)};
 const comfort=trial('comfort'),stock=trial('stock'),sport=trial('sport');assert.ok(comfort.settled>stock.settled&&stock.settled>sport.settled);assert.ok([comfort,stock,sport].every(p=>Math.abs(p.end)<.003));return {comfort,stock,sport};
});
check('all 24 cars accept workshop setup and factory restore without mutating spec data',()=>{
 const results=[];for(let m=0;m<24;m++){prep(m);const before=run('JSON.stringify(spec)');run("setCarTune('profile','sport');setCarTune('tyres','winter');setCarTune('traction','assist');setCarTune('brake','sharp');keys.KeyW=1;for(let n=0;n<60;n++)step(1/60);draw();");const state=read('({speed:v,steer,roll,pitch,rpm,gear})');assert.ok(Object.values(state).every(Number.isFinite),m+' '+JSON.stringify(state));assert.equal(before,run('JSON.stringify(spec)'));run('resetCarTune()');assert.deepEqual(read('tuneActive'),read('tuneStock'));results.push(state.speed);}
 return {cars:results.length,minSpeed:Math.min(...results),maxSpeed:Math.max(...results)};
});
check('comfort and sport all 24 vehicle transmissions do not hunt gears at full throttle',()=>{
 const anomalies=[];for(let m=0;m<24;m++)for(let p of ['comfort','sport']){
  prep(m);run(`setCarTune('profile','${p}')`);
  const a=read(`(()=>{let prev=gear,downs=0,ups=0;keys.KeyW=1;for(let n=0;n<1200;n++){step(1/60);if(z< -2900||damage>0)break;if(gear!==prev){if(gear<prev)downs++;else ups++;prev=gear}}return {downs,ups,v:v*3.6,damage}})()`);
  if(a.downs>0)anomalies.push({m,p,...a});
 }
 assert.deepEqual(anomalies,[]);return {trials:48,anomalies:anomalies.length};
});
console.log('TUNING QA SUMMARY',JSON.stringify({testGroups:tests,failures:failed,renderer:'mock; actual game JS, physics, Three.js and markup'}));process.exitCode=failed?1:0;
