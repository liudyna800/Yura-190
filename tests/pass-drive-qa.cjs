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


const result=read(`(()=>{level=13;urban=race=false;model=21;configure();garage(false);paused=false;reset();const original=driveCommands;let n=0,peakErr=0,maxDamage=0,maxAir=0,firstZ=z,minimum=z,offTicks=0,peakSpeed=0,route=[];driveCommands=function(speed){const look=Math.max(12,Math.abs(speed)*1.05),zt=Math.max(passZ0+16,z-look),xt=passRoadCenter(zt)+2.2,angle=Math.atan2(xt-x,z-zt),err=Math.atan2(Math.sin(angle-a),Math.cos(angle-a)),turn=clamp(err*1.8-yaw*.18,-1,1),tgt=16.5,throttle=v<tgt-.25?1:v>tgt+.9?-1:0;return {throttle,brake:throttle*v<-.1,hand:false,turn};};try{for(n=0;n<220*120&&z>-1760;n++){step(1/120);peakErr=Math.max(peakErr,Math.abs(x-passRoadCenter(z)-2.2));maxDamage=Math.max(maxDamage,damage);maxAir=Math.max(maxAir,air);minimum=Math.min(minimum,z);if(off)offTicks++;peakSpeed=Math.max(peakSpeed,v*3.6);if(n%2400===0)route.push([n/120,Math.round(z),Math.round((x-passRoadCenter(z))*100)/100,Math.round(v*3.6),damage]);if(damage>=100||splitDone)break;}}finally{driveCommands=original;}return {seconds:n/120,firstZ,z,minimum,peakErr,maxDamage,maxAir,offTicks,peakSpeed,route};})()`);
assert.ok(result.z<=-1760&&result.seconds<220,'full route not completed');assert.equal(result.maxDamage,0);assert.equal(result.offTicks,0);assert.ok(result.maxAir<.001&&result.peakErr<4&&result.peakSpeed>=55&&result.peakSpeed<=75);console.log('PASS full mountain drive',JSON.stringify(result)); 

check('graded rail mesh is real, matching native colliders and leaving lanes open',()=>{
 const r=read(`(()=>{
  passRoot.updateMatrixWorld(true);
  const rails=passWalls.filter(q=>q.kind==='guardrail');
  const byChunk=new Map(passRoot.children.filter(q=>q.name.startsWith('Pass graded W-beam ')).map(q=>[+q.name.split(' ').at(-1),q]));
  const ray=new T.Raycaster(),rayX=new V(),rayD=new V();let found=0,blocked=0,wheels=0,faces=0,tooLow=0,maxGap=0;
  for(const w of rails){
   const middle=passRoadCenter(w.z),i=(Math.round((w.z-passZ0-4)/8)>>4),lane=passRoadHeight(w.x,w.z),rr=byChunk.get(i),sg=sign(w.x-middle),c=cos(w.rot)*sg,s=-sin(w.rot)*sg;
   const wanted=(w.h-lane>.75?.65:.57);
   // Horizontal probe from the driving lane, through the middle of the corrugated steel.
   ray.set(rayX.set(w.x-c*1.2,lane+wanted,w.z-s*1.2),rayD.set(c,0,s));
   ray.far=1.6;
   const hit=ray.intersectObject(rr)[0];
   if(hit){found++;maxGap=max(maxGap,abs(hit.distance-1.2));}
   else if(w.h-lane<.94){ // The slope differs at terminal and ordinary central beams.
    ray.ray.origin.y=lane+.44;
    const h=ray.intersectObject(rr)[0];if(h){found++;maxGap=max(maxGap,abs(h.distance-1.2));}
   }
   // Broadphase and oriented narrowphase see the same centre line as the rails.
   const sh={x:w.x,z:w.z,w:1.18,l:2.55,rot:w.rot};
   if(nearbyWalls(w.x,w.z,4).includes(w)&&ukContact(sh,{x:w.x,z:w.z,w:w.ow/2,l:w.od/2,rot:w.rot}))faces++;
   if(w.h<lane+.56)tooLow++;
  }
  for(let z=440;z>=-1848;z-=4)for(const q of [-2.36,0,2.36]){
   const x=passRoadCenter(z)+q,rotation=-passRoadHeading(z),sh={x,z,w:1.28,l:4.25,rot:rotation};
   for(const w of nearbyWalls(x,z,9))if(ukContact(sh,{x:w.x,z:w.z,w:w.ow/2,l:w.od/2,rot:w.rot}))blocked++;
   wheels++;
  }
  return {rails:rails.length,found,faces,maxGap,blocked,wheels,tooLow};
 })()`);
 assert.ok(r.rails>=390&&r.found===r.rails&&r.faces===r.rails&&r.blocked===0&&r.tooLow===0&&r.maxGap<.18,JSON.stringify(r));return r;
});
check('workshop, chalet and lookout preserve all three approach lanes and bay coordinates',()=>{
 const r=read(`(()=>{
  let count=0,hits=0,serviceCollisions=0;
  const markers=serviceSitesForMap(13).map((p,i)=>{
   const q=passServices[i],local=z=>q.side*mix(2.15,15.5,passSmooth((q.z+45-z)/31)),localX=z=>passRoadCenter(z)+local(z);
   const coll=(x,z,rot,hw,hl)=>nearbyWalls(x,z,11).filter(w=>ukContact({x,z,w:hw,l:hl,rot},{x:w.x,z:w.z,w:w.ow/2,l:w.od/2,rot:w.rot})).length;
   for(let z=q.z+50;z>=q.z+4;z-=.5){
    const x=localX(z),rot=-Math.atan2(localX(z-.5)-localX(z+.5),1);
    hits+=coll(x,z,rot,1.24,3.38);count++;
   }
   serviceCollisions+=coll(p.x,p.z,-passRoadHeading(p.z),1.26,4.35);
   return {label:p.label,z:p.z,q:p.x-passRoadCenter(p.z),h:p.y,heightDiff:abs(p.y-passRoadHeight(p.x,p.z)),off:passOffRoad(p.x,p.z)};
  });
  return {markers,count,hits,serviceCollisions,landmarks:passWalls.filter(w=>['chalet','service workshop','lookout'].includes(w.kind)).map(w=>w.kind)};
 })()`);
 assert.equal(r.count,279);assert.equal(r.hits,0);assert.equal(r.serviceCollisions,0);
 assert.deepEqual(r.landmarks,['service workshop','chalet','lookout']);
 assert.deepEqual(r.markers.map(p=>p.z),[220,-656,-1500]);assert.ok(r.markers.every(p=>!p.off&&p.heightDiff<1e-6));return r;
});
check('pass content remains lazy and cheaper in static geometry/batches',()=>{
 const r=read(`(()=>{
  let meshes=0,tris=0,instances=0;passRoot.traverse(m=>{
   if(!m.isMesh)return;meshes++;const count=m.isInstancedMesh?m.count:1;tris+=(m.geometry.index?.count||m.geometry.attributes.position.count)*count/3;
   if(m.isInstancedMesh)instances+=count;
  });
  const tex=passRoadMaterial.map,d=passRoot.userData.passDetails;
  return {meshes,tris,instances,route:passRoot.userData.routeLength,terrain:passTerrainMeshes.length,asphalt:[tex.image.width,tex.image.height],details:d};
 })()`);
 assert.ok(r.meshes<281&&r.tris<99360&&r.instances<4061,JSON.stringify(r));assert.equal(r.terrain,36);assert.deepEqual(r.asphalt,[256,256]);assert.ok(absClose(r.route,2425.5506667)&&r.details.chevrons>=18&&r.details.reflectors>100&&r.details.railTerminals>18&&r.details.paintedBays>=18);return r;
});
function absClose(a,b){return Math.abs(a-b)<.001;}
if(failed)process.exitCode=1;
