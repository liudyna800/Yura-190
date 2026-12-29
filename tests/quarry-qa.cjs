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



check('lazy map and stable prior track indexes',()=>{assert.equal(run('quarryBuilt'),false);assert.equal(run('quarryRoot.children.length'),0);assert.equal(run('tracks.length'),15);assert.equal(run('tracks[13][0]'),'Северный перевал');assert.equal(run('cars.length'),24);});
check('indexed terrain, real wheel contact, open service and complete marked loop',()=>{
const r=read(`(()=>{level=14;urban=race=false;model=21;configure();garage(false);paused=false;reset();draw();quarryRoot.updateMatrixWorld(true);
const ray=new T.Raycaster(),dn=new V(0,-1,0),from=new V(),path=quarryRoutePoints(),terrain=quarryTerrainMeshes,sp=quarryServicePoint();
let err=0,n=0,missing=0,minY=999,maxY=-999,minGr=3,maxGr=-3,margin=999,blocked=0,under=[];
for(let j=0;j<320;j++){
 const t=(j*.71828182845)%1,q=[-42,-19,-10,-8.06,-3.14,-.43,1.25,4.38,7.79,10.2,18.31,32.16,81,160][j%14],p=quarryPoint(t,q);
 ray.set(from.set(p.x,320,p.z),dn);let h=ray.intersectObjects(terrain,false)[0];if(h){err=max(err,abs(h.point.y-p.y));n++;}else missing++;
}
for(let j=0;j<quarryN;j++){const p=path[j],n=path[j+1],ds=hypot(p.x-n.x,p.z-n.z),gr=(n.y-p.y)/ds;minGr=min(minGr,gr);maxGr=max(maxGr,gr);minY=min(minY,p.y);maxY=max(maxY,p.y);
 const sh={x:p.x,z:p.z,w:1.03,l:2.58,rot:-quarryRoadHeading(j/quarryN)};
 for(const w of nearbyWalls(p.x,p.z,7)){if(ukContact(sh,{x:w.x,z:w.z,w:w.ow/2,l:w.od/2,rot:w.rot}))blocked++;}
}
let serviceColl=false;const serv={x:sp.x,z:sp.z,w:1.25,l:5.9,rot:-quarryRoadHeading(0)};
for(const w of nearbyWalls(sp.x,sp.z,11)){if(ukContact(serv,{x:w.x,z:w.z,w:w.ow/2,l:w.od/2,rot:w.rot}))serviceColl=true;}
let tr=0,inst=0,instances=0;quarryRoot.traverse(m=>{if(!m.isMesh)return;tr+=((m.geometry.index?.count||m.geometry.attributes.position.count)/3)*(m.isInstancedMesh?m.count:1);if(m.isInstancedMesh){inst++;instances+=m.count;}});
return {n,missing,err,minY,maxY,minGr,maxGr,route3D:quarryRoot.userData.routeLength,blocked,serviceColl,serviceXY:[sp.x,sp.z],serviceOff:quarryOffRoad(sp.x,sp.z),scope:[quarryInside(0,0),quarryInside(2000,2000)],terrain:terrain.length,triangles:tr,instBatches:inst,instances,colliders:quarryWalls.length,spawn:[x,z],mainDetached:!passRoot.parent&&!road.visible,closed:JSON.stringify(path[0])===JSON.stringify(path[path.length-1]),missionCount:quarryMissionRoute().length};})()`);
assert.equal(r.n,320);assert.equal(r.missing,0);assert.ok(r.err<.00013,JSON.stringify(r));assert.ok(r.route3D>1000&&r.route3D<2200);assert.ok(r.maxY-r.minY>24);assert.ok(r.minGr<-.06&&r.maxGr>.06&&r.maxGr<.22&&r.minGr>-.22,JSON.stringify(r));assert.ok(!r.blocked&&!r.serviceColl&&!r.serviceOff&&r.mainDetached&&r.closed);assert.equal(r.missionCount,12);assert.deepEqual(r.scope,[true,false]);assert.deepEqual(r.spawn,[0,212]);assert.ok(r.terrain<=30&&r.instances>200&&r.triangles<70000);return r;
});
check('one non-teleported lap through the real controller, dry gravel',()=>{
const r=read(`(()=>{level=14;urban=race=false;model=21;configure();garage(false);paused=false;reset();const orig=driveCommands,origr=reset;let resets=0;reset=function(){resets++;return origr.apply(this,arguments);};
let total=0,last=0,peakSpeed=0,offTicks=0,peakErr=0,maxY=0,minY=1e3,peakAir=0,wheelError=0,highestDamage=0,largestTick=0,points=[];const time=1/120;
driveCommands=function(speed){let frac=((Math.atan2(x/quarrySx,z)/quarryTAU+1)%1);
const now=quarryPoint(frac),f=quarryPoint(frac+.001);const metersPerFraction=hypot(f.x-now.x,f.z-now.z)*1000;
const look=clamp(7.5+Math.abs(speed)*.33,8,16),p=quarryPoint(frac+look/metersPerFraction),target=Math.atan2(p.x-x,z-p.z),e=Math.atan2(sin(target-a),cos(target-a)),curvature=2*sin(e)/max(4,hypot(p.x-x,p.z-z)),limit=chassisSteeringAngle(spec,abs(speed),roadGrip()*tuneTyreFactor(),1),turn=clamp(1.11*Math.atan(chassisWheelbase(spec)*curvature)/limit+.14*(speed*curvature-yaw),-1,1),ahead=quarryRoadHeading(frac+look*1.4/metersPerFraction),here=quarryRoadHeading(frac),k=abs(Math.atan2(sin(ahead-here),cos(ahead-here)))/(look*1.4),vstar=clamp(Math.sqrt(3.8/(k+.0003)),9.3,15.4),throttle=v<vstar-.3?1:v>vstar+.65?-1:0;
return {throttle,brake:throttle*v<-.1,hand:false,turn};};
let n=0;try{for(;n<230*120&&total<1.001&&!splitDone;n++){let px=x,pz=z;step(time);let t=(Math.atan2(x/quarrySx,z)/quarryTAU+1)%1,dt=t-last;if(dt<-.5)dt++;if(dt>.5)dt--;total+=dt;last=t;peakErr=max(peakErr,abs(quarrySampleXZ(x,z,1)));peakSpeed=max(peakSpeed,v*3.6);if(off)offTicks++;peakAir=max(peakAir,air);minY=min(minY,y);maxY=max(maxY,y);highestDamage=max(highestDamage,damage);largestTick=max(largestTick,hypot(x-px,z-pz));if(n%1200===0)points.push([n/120,Math.round(total*100),Math.round(v*3.6),Math.round(y)]);
if(n%61===0){car.updateMatrixWorld(true);for(const w of wheels)if(!w.trailer&&w.p.visible){let pos=w.p.getWorldPosition(new V()),surface=quarryRoadHeight(pos.x,pos.z);wheelError=max(wheelError,abs(pos.y-spec.r-surface));}}if(resets||damage>1)break;}}finally{driveCommands=orig;reset=origr;}
return {n,seconds:n*time,loop:total,peakErr,peakSpeed,peakAir,highestDamage,offTicks,wheelError,resets,largestTick,minY,maxY,points};})()`);
assert.ok(r.loop>=1.0&&r.seconds<210,JSON.stringify(r));assert.equal(r.resets,0);assert.equal(r.highestDamage,0);assert.equal(r.offTicks,0);assert.ok(r.peakErr<5.2&&r.peakSpeed>47&&r.peakAir<.001&&r.wheelError<.0015&&r.largestTick<.19,JSON.stringify(r));return r;});
check('wet lap with an attached semi and an actual service-bay stop',()=>{
 const r=read(`(()=>{
  level=14;urban=race=false;model=cars.findIndex(q=>q.heavy==='truck');configure();garage(false);paused=false;reset();setWeather(2);
  const old=driveCommands,pad=quarryServicePoint(),stepTime=1/120;
  let fprev=0,total=0,dmin=1e3,damageMax=0,stopped=false,n=0;
  // Follow the real centreline, then peel off into the garage in the last 65m.
  const lineQ=f=>f<.953?0:18*quarrySmooth((f-.953)/.046);
  driveCommands=function(speed){let f=(Math.atan2(x/quarrySx,z)/quarryTAU+1)%1,s=total-f<-.5?f-1:total-f>.5?f+1:f;
   let now=quarryPoint(f,lineQ(s)),next=quarryPoint(f+.001,lineQ(s+.001)),metric=hypot(next.x-now.x,next.z-now.z)*1000;
   let look=clamp(6+speed*.44,6.6,13),p=quarryPoint(f+look/metric,lineQ(s+look/metric)),aim=Math.atan2(p.x-x,z-p.z),e=Math.atan2(sin(aim-a),cos(aim-a));
   let curv=2*sin(e)/max(4,hypot(p.x-x,p.z-z)),lim=chassisSteeringAngle(spec,abs(speed),roadGrip()*tuneTyreFactor(),1),turn=clamp(1.18*Math.atan(chassisWheelbase(spec)*curv)/lim+.16*(speed*curv-yaw),-1,1);
   let bend=quarryRoadHeading(f+.008)-quarryRoadHeading(f),k=abs(Math.atan2(sin(bend),cos(bend)))/(metric*.008),dp=hypot(x-pad.x,z-pad.z);
   let goal=s>.974?clamp(Math.sqrt(3.2*max(0,dp-.35)),0,5):clamp(Math.sqrt(1.7/(k+.0003)),5.2,10);
   if(s>.98&&dp<1.1)stopped=true;
   let throttle=stopped?(v>.1?-1:0):(v<goal-.1?1:v>goal+.19?-1:0);return {throttle,brake:throttle*v<-.05,hand:stopped&&v<.25,turn};
  };
  try{for(;n<240*120;n++){step(stepTime);let f=(Math.atan2(x/quarrySx,z)/quarryTAU+1)%1,d=f-fprev;if(d<-.5)d++;if(d>.5)d--;fprev=f;total+=d;damageMax=max(damageMax,damage);if(total>.96)dmin=min(dmin,hypot(x-pad.x,z-pad.z));if((stopped&&v<.12)||damage>5||splitDone)break;}}
  finally{driveCommands=old;setWeather(0);}
  return {truck:spec.name,turns:total,seconds:n*stepTime,stopped,damage:damageMax,impacts:impactCount,parkingError:dmin,attached:trailerAttached};
 })()`);assert.ok(r.turns>.99&&r.seconds<180&&r.stopped&&r.attached&&r.parkingError<1.1,JSON.stringify(r));assert.equal(r.damage,0);assert.equal(r.impacts,0);return r;
});
check('inactive roots detach; switching reuses GPU batches',()=>{const r=read(`(()=>{let count=quarryRoot.children.length;level=3;configure();let away=!quarryRoot.parent;level=14;configure();return {away,back:quarryRoot.parent===S,same:count===quarryRoot.children.length,walls:quarryWalls.length};})()`);assert.ok(r.away&&r.back&&r.same);return r;});
if(failed)process.exitCode=1;
