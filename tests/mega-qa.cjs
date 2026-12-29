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
const store=new Map();const sandbox=target({console,innerWidth:390,innerHeight:844,devicePixelRatio:2,performance:{now:()=>Date.now()},requestAnimationFrame:noop,cancelAnimationFrame:noop,setTimeout:noop,clearTimeout:noop,location:{reload:noop},localStorage:{getItem:k=>store.get(k)??null,setItem:(k,v)=>store.set(k,String(v)),removeItem:k=>store.delete(k)},navigator:{maxTouchPoints:5,hardwareConcurrency:8,deviceMemory:8},document,matchMedia:q=>({matches:q.includes('coarse'),addEventListener:noop,removeEventListener:noop}),getComputedStyle:e=>e.style,PointerEvent:function(t,x){return event(t,x)},KeyboardEvent:function(t,x){return event(t,x)},Event:function(t,x){return event(t,x)}});
document._eventParent=sandbox;sandbox.window=sandbox;
const ctx=vm.createContext(sandbox);vm.runInContext(scripts[0],ctx);
const Renderer=class{constructor(){this.domElement=element('canvas');this.domElement._rect={left:0,top:0,width:390,height:844};this.shadowMap={};}setPixelRatio(){}setSize(){}render(s,c){s.updateMatrixWorld(true);c.updateMatrixWorld(true);this.frames=(this.frames||0)+1;const T=sandbox.THREE,f=new T.Frustum().setFromProjectionMatrix(new T.Matrix4().multiplyMatrices(c.projectionMatrix,c.matrixWorldInverse));let calls=0,triangles=0,instances=0;s.traverseVisible(o=>{if(!o.isMesh&&!o.isLineSegments)return;if(o.frustumCulled&&!f.intersectsObject(o))return;const n=o.isInstancedMesh?o.count:1;if(n<=0)return;calls++;instances+=n;triangles+=n*((o.geometry.index?.count||o.geometry.attributes.position.count)/3)});this.stats={calls,triangles:Math.round(triangles),instances};}};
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

// Cross-feature integration QA using the complete bundled game, not duplicate physics models.
function configMap(m,q='hd',carNo=21){return run(`if(replay)stopReplay();level=${m};urban=level===0;race=level===1;model=${carNo};density=1;configure();garage(false);setPerformance('${q}',false);clearInput();draw()`)}
check('mountain meshes are genuinely lazy and do not burden startup',()=>{
 const r=read("({built:passBuilt,root:arenas[13].g.parent!==null,children:arenas[13].g.children.length,map:level})");
 assert.equal(r.built,false);assert.equal(r.root,false);assert.equal(r.children,0);assert.notEqual(r.map,13);return r;
});
check('new map has real road geometry, nonflat terrain and valid pass route',()=>{
 const r=read(`(()=>{level=13;urban=race=false;model=21;configure();garage(false);let rt=passMissionRoute(),samples=[];for(let Z=400;Z>=-1800;Z-=25){let X=passRoadCenter(Z),Y=passRoadHeight(X,Z),A=passRoadHeading(Z);samples.push({X,Y,A,delta:streetSupportHeight(13,X,Z)-Y});}return {name:tracks[13][0],rt,samples,spawn:[x,y,z],roads:arenas[13].g.children.length}})()`);
 assert.equal(run('tracks.length'),15);assert.ok(r.name.length>3&&r.roads>1);
 assert.ok(r.rt.length>=4&&r.rt.every(p=>[p.x,p.y,p.z].every(Number.isFinite)));
 assert.ok(r.samples.every(p=>[p.X,p.Y,p.A,p.delta].every(Number.isFinite)&&Math.abs(p.delta)<.0001));
 assert.ok(Math.max(...r.samples.map(p=>p.Y))-Math.min(...r.samples.map(p=>p.Y))>8);
 assert.ok(Math.max(...r.samples.map(p=>p.X))-Math.min(...r.samples.map(p=>p.X))>80);
 assert.ok(Math.abs(r.spawn[2]-410)<5&&r.spawn.every(Number.isFinite));
 return {name:r.name,route:r.rt.length,verticalRelief:Math.max(...r.samples.map(p=>p.Y))-Math.min(...r.samples.map(p=>p.Y)),spawn:r.spawn,meshChildren:r.roads};
});
check('mountain map drive in HD and Eco+ with real wheel contact and finite camera',()=>{
 let results=[];
 for(let quality of ['hd','weak']){
  configMap(13,quality);
  const r=read(`(()=>{let z0=z;keys.KeyW=1;for(let i=0;i<300;i++)step(1/60);clearInput();draw();return {quality:'${quality}',speed:Math.hypot(v,u)*3.6,z0,z,y,x,air,damage,finite:[...C.matrixWorld.elements,...C.projectionMatrix.elements,v,u,a,x,y,z,rpm].every(Number.isFinite),support:streetSupportHeight(level,x,z),stats:R.stats,active:arenas[13].g.parent===S}})()`);
  assert.ok(r.active&&r.finite&&r.stats.calls>0&&r.stats.triangles>0);
  assert.ok(r.air<.1&&Math.abs(r.y-r.support)<.5,'wheel-ground gap '+JSON.stringify(r));
  assert.ok(Math.abs(r.z-r.z0)>15,'vehicle did not drive '+JSON.stringify(r));results.push(r);
 }
 return results;
});
check('new terrain map detaches and resets cleanly',()=>{
 configMap(13,'weak');assert.equal(run('arenas[13].g.parent===S'),true);
 configMap(9,'weak');assert.equal(run('arenas[13].g.parent===null'),true);
 configMap(13,'weak');assert.equal(run('arenas[13].g.parent===S'),true);
 run('reset();draw()');assert.ok(run('damage===0&&abs(z-410)<5&&[x,y,z,v,rpm].every(Number.isFinite)'));
 return read('{x,y,z,v,rpm}');
});
check('mountain asphalt raycasts agree with support height and grade',()=>{
 configMap(13,'hd');
 const r=read(`(()=>{S.updateMatrixWorld(true);const roads=[];arenas[13].g.traverse(m=>{if(m.isMesh&&m.name.startsWith('Pass asphalt '))roads.push(m)});let samples=[],maxErr=0,missing=0,maxGrade=0;for(let Z=400;Z>=-1800;Z-=40){let X=passRoadCenter(Z);for(let ofst of [-2.2,0,2.2]){const h=passRoadHeight(X+ofst,Z),ray=new T.Raycaster(new T.Vector3(X+ofst,h+100,Z),new T.Vector3(0,-1,0));let hits=ray.intersectObjects(roads,false);if(!hits.length)missing++;else{let e=Math.abs(hits[0].point.y-h);maxErr=Math.max(maxErr,e);samples.push(e);}}const hz=passRoadHeight(passRoadCenter(Z-1),Z-1);maxGrade=Math.max(maxGrade,Math.abs(hz-passRoadHeight(X,Z)));}return {roadMeshes:roads.length,samples:samples.length,maxErr,missing,maxGrade,guards:passWalls.filter(w=>w.kind==='guardrail').length}})()`);
 assert.ok(r.roadMeshes>3&&r.samples>=150&&r.missing===0&&r.maxErr<.025,'physical terrain mismatch '+JSON.stringify(r));
 assert.ok(r.maxGrade>.005&&r.maxGrade<.18&&r.guards>10);
 return r;
});
check('high-elevation rain is located around camera rather than buried under mountain',()=>{
 configMap(13,'weak');
 const r=read(`(()=>{let best={h:-1e9,z:0,x:0};for(let Z=400;Z>=-1800;Z-=25){const X=passRoadCenter(Z),h=passRoadHeight(X,Z);if(h>best.h)best={x:X,h,z:Z};}x=best.x;z=best.z;y=best.h;v=0;step(1/120);setWeather(2);draw();weatherFrame(1/60);let ys=[];for(let i=0;i<60;i++)ys.push(rainArray[i*6+1]);const result={camera:C.position.y,min:Math.min(...ys),max:Math.max(...ys),terrain:best.h};setWeather(0);reset();return result;})()`);
 assert.ok(r.camera>30&&r.min>=r.camera-5.01&&r.max>r.camera,'rain under mountain '+JSON.stringify(r));
 return r;
});
check('vehicle setup independent per car, persisted and resettable to safe defaults',()=>{
 configMap(9,'weak',21);
 const stock=read('tuneActive');
 assert.equal(stock.profile,'stock');assert.equal(stock.steering,'stock');assert.equal(stock.tyres,'road');assert.equal(stock.traction,'stock');assert.equal(stock.brake,'stock');
 run("setCarTune('profile','sport');setCarTune('steering','sharp');setCarTune('tyres','winter');setCarTune('traction','snow');setCarTune('brake','soft')");
 const tuned=read('tuneActive');
 assert.equal(tuned.profile,'sport');assert.equal(tuned.tyres,'winter');assert.equal(tuned.traction,'snow');assert.equal(tuned.brake,'soft');
 assert.ok(store.has('razlom18-car-tuning-v1'));
 run('reset();draw()');assert.deepEqual(read('tuneActive'),tuned);
 configMap(9,'weak',20);assert.deepEqual(read('tuneActive'),stock);
 configMap(9,'weak',21);assert.deepEqual(read('tuneActive'),tuned);
 run('resetCarTune()');assert.deepEqual(read('tuneActive'),stock);
 return {stock,tuned,stored:JSON.parse(store.get('razlom18-car-tuning-v1'))};
});
check('career UI exposes an actual mountain mission; free-drive default remains clear',()=>{
 run('missionClear();garage(true)');click('missionsTab');assert.equal(run('tab'),3);assert.ok(!get('missionPane').hidden);
 const definitions=read('missionDefs.map(d=>({id:d.id,map:d.map,points:d.points.length,type:d.type}))');
 assert.ok(definitions.length>=6&&definitions.some(d=>d.map===13&&d.points>=4));
 assert.equal(get('missionList').children.length,definitions.length);
 click('carsTab');assert.ok(get('missionPane').hidden);run('garage(false)');
 assert.equal(run('mission'),null);
 return definitions;
});
check('actual airfield braking exam can be driven start-to-gold, with durable medal',()=>{
 run("missionClear();slow=false;weather=0;surfaceMode='auto';density=1;model=21;missionStart('air-stop')");
 const r=read(`(()=>{let t=0,gateSpeed=0;keys.KeyW=1;while(mission&&t<30){if(mission.index===2&&z<-58){keys.KeyW=0;keys.KeyS=v>.1?1:0;}const old=mission?.index;step(1/60);t+=1/60;if(old===1&&mission?.index===2)gateSpeed=v*3.6;}clearInput();return{result:missionResult,ended:[x,z,v],gateSpeed,damage,record:missionRecords['air-stop'],points:missionPoints()}})()`);
 assert.ok(r.result?.success&&r.result.ranked&&r.result.medal===3,'exam not playable '+JSON.stringify(r));
 assert.ok(r.gateSpeed>=75&&r.ended[2]<.9&&Math.abs(r.ended[1]+99)<14&&r.damage===0);
 assert.ok(r.points>=300&&JSON.parse(store.get('razlom-career-v1'))['air-stop'].medal===3);
 run('missionClear();reset();draw()');
 return r;
});
check('career checkpoints prohibit out-of-order gates, enforce time/damage and slow mode integrity',()=>{
 configMap(10,'weak');run("slow=false;missionStart('air-slalom')");
 let r=read(`(()=>{const second=mission.def.points[1];x=second[0];z=second[1];missionTick(1/60,x,z);let wrongGate=mission.index;slow=true;missionTick(1/60,x,z);let ranked=mission.ranked;slow=false;damage=mission.startDamage+mission.def.maxDamage+1;missionTick(1/60,x,z);return{wrongGate,ranked,result:missionResult}})()`);
 assert.equal(r.wrongGate,0);assert.equal(r.ranked,false);assert.equal(r.result.success,false);assert.equal(r.result.medal,0);
 run('missionClear();reset()');
 return r;
});
console.log('MEGA QA SUMMARY',JSON.stringify({testGroups:tests,failures:failed,renderer:'mock; actual bundled Three.js and simulation, no hardware GPU or FPS claims'}));process.exitCode=failed?1:0;
