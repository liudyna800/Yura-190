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

function configureMap(m){run(`level=${m};urban=level===0;race=level===1;configure();garage(false);paused=false;draw();true`);}

check('quarry GPS is a closed graph on actual track and mission has 12 ordered gates',()=>{
 const result=read(`(()=>{level=14;urban=race=false;configure();garage(false);paused=false;const g=routeGraph(14),line=quarryRoutePoints(),a=quarryPoint(.05),b=quarryPoint(.95),r=routeSolve(g,routeSnap(g,a.x,a.z),routeSnap(g,b.x,b.z));const m=missionFind('quarry-rally');return{nodes:g.nodes.length,edges:g.edges.length,routeLength:line.slice(1).reduce((s,p,i)=>s+hypot(p.x-line[i].x,p.z-line[i].z),0),nearpoints:r.distance,finite:r.path.every(p=>Number.isFinite(p.x)&&Number.isFinite(p.z)),mission:m.points.length,map:m.map,penalty:m.offRoadPenalty,goals:[m.gold,m.silver,m.bronze]};})()`);
 assert.ok(result.nodes>20&&result.edges>=result.nodes&&result.nearpoints<result.routeLength*.24&&result.finite);assert.equal(result.mission,12);assert.equal(result.map,14);assert.ok(result.penalty>0&&result.goals[0]<result.goals[1]&&result.goals[1]<result.goals[2]);return result;
});
check('quarry rally starts from real spawn; skipping gates is rejected; off-track incurs penalty',()=>{
 const result=read(`(()=>{missionStart('quarry-rally');const q=mission.def.points,spawn=[x,z],initial=mission.index;let far=quarryPoint(.5,45);const before=mission.penalty;x=far.x;z=far.z;missionTick(.5,x,z);const prohibited=mission.index===initial,penalty=mission.penalty-before;missionClear();return {spawn,prohibited,penalty,map:level};})()`);
 assert.equal(result.map,14);assert.equal(result.prohibited,true);assert.ok(result.penalty>0,'offroad penalty missing');return result;
});
check('navigator routes to closest real service only when realism mode enabled',()=>{
 configureMap(13);run('serviceEnabled=false');assert.equal(run('routeAvailableServices().length'),0);
 run('serviceEnabled=true');assert.ok(run('routeAvailableServices().length>=1'));click('map');assert.equal(get('routeService').hidden,false);click('routeService');
 const result=read(`({label:routeNav.label,distance:routeNav.distance,finite:routeNav.path.every(p=>Number.isFinite(p.x)&&Number.isFinite(p.z)),sites:routeAvailableServices().length})`);
 assert.ok(result.label&&result.distance>=0&&result.finite&&result.sites>=1);click('routeConfirm');assert.equal(run('routeNav.open||paused'),false);run('serviceEnabled=false');return result;
});
check('service GPS includes the final forecourt and only arrives inside its real radius/height',()=>{
 configureMap(14);run('serviceEnabled=true');const r=read(`(()=>{routeNearestService();const site=routeNav.serviceTarget,from={distance:routeNav.distance,arrived:routeNav.arrived,pathEnd:routeNav.path.at(-1),site};x=site.x;z=site.z;y=site.y+3;routeRefresh(true);const falseAbove=routeNav.arrived;y=site.y;routeRefresh();const correct=routeNav.arrived&&routeNav.distance===0;x+=site.radius+2;routeRefresh();const left=!routeNav.arrived;serviceEnabled=false;routeRefresh(true);return {from,falseAbove,correct,left,cleared:routeNav.target===null};})()`);
 assert.ok(!r.from.arrived&&r.from.distance>=r.from.site.radius&&Math.abs(r.from.pathEnd.x-r.from.site.x)<.01&&Math.abs(r.from.pathEnd.z-r.from.site.z)<.01);assert.equal(r.falseAbove,false);assert.equal(r.correct,true);assert.equal(r.left,true);assert.equal(r.cleared,true);return {initialDistance:r.from.distance,site:r.from.site.label,arrived:r.correct};
});
check('full live rally challenge earns a real saved gold medal without teleporting',()=>{
 const r=read(`(()=>{serviceEnabled=false;slow=false;setWeather(0);level=14;model=21;urban=race=false;missionStart('quarry-rally');const orig=driveCommands;let peak=0,offTicks=0,largest=0,highestDamage=0,n=0,lastGate=0;
 driveCommands=function(speed){let frac=((Math.atan2(x/quarrySx,z)/quarryTAU+1)%1),p0=quarryPoint(frac),p1=quarryPoint(frac+.001),m=hypot(p1.x-p0.x,p1.z-p0.z)*1000,look=clamp(7.5+Math.abs(speed)*.33,8,16),p=quarryPoint(frac+look/m),target=Math.atan2(p.x-x,z-p.z),e=Math.atan2(sin(target-a),cos(target-a)),curv=2*sin(e)/max(4,hypot(p.x-x,p.z-z)),limit=chassisSteeringAngle(spec,abs(speed),roadGrip()*tuneTyreFactor(),1),turn=clamp(1.11*Math.atan(chassisWheelbase(spec)*curv)/limit+.14*(speed*curv-yaw),-1,1),ahead=quarryRoadHeading(frac+look*1.4/m),here=quarryRoadHeading(frac),k=abs(Math.atan2(sin(ahead-here),cos(ahead-here)))/(look*1.4),vstar=clamp(Math.sqrt(3.8/(k+.0003)),9.3,15.4),throttle=v<vstar-.3?1:v>vstar+.65?-1:0;return {throttle,brake:throttle*v<-.1,hand:false,turn};};
 try{for(;n<210*120&&mission;n++){let px=x,pz=z;step(1/120);peak=max(peak,v*3.6);if(off)offTicks++;largest=max(largest,hypot(x-px,z-pz));highestDamage=max(highestDamage,damage);lastGate=max(lastGate,mission?.index||0);if(highestDamage>5||splitDone)break;}}finally{driveCommands=orig;}
 return {result:missionResult,record:missionRecords['quarry-rally'],peak,offTicks,largest,highestDamage,lastGate,seconds:n/120};})()`);
 assert.ok(r.result?.success&&r.result.ranked&&r.result.medal===3,JSON.stringify(r));assert.ok(r.record?.medal===3&&r.offTicks===0&&r.highestDamage===0&&r.lastGate>=11&&r.largest<.2);return r;
});
console.log('ASTRA CAREER/NAVI SUMMARY',JSON.stringify({groups:tests,failures:failed,renderer:'mock; actual bundled game JS and Three.js'}));process.exitCode=failed?1:0;
