const fs=require('fs'), vm=require('vm'), assert=require('node:assert/strict');
const input=process.argv[2]||require('path').join(__dirname,'..','index.html'), s=fs.readFileSync(input,'utf8'), scripts=[...s.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(x=>x[1]);
// CPU-only logic smoke test. Three.js math and geometry are real; DOM, audio, and GPU renderer are mocked.
const noop=()=>{}, els=new Map(), all=[];
function element(tag='div',id=''){
 const c=new Set(), e={tagName:tag.toUpperCase(),id,children:[],dataset:{},hidden:false,textContent:'',style:{setProperty:noop},classList:{add:x=>c.add(x),remove:x=>c.delete(x),contains:x=>c.has(x),toggle(x,on){on??=!c.has(x);on?c.add(x):c.delete(x);return on;}},append(...xs){for(let x of xs){this.children.push(x);if(x.id)els.set(x.id,x);}},appendChild(x){this.append(x);return x},remove(){},addEventListener:noop,setAttribute:noop,setPointerCapture:noop,releasePointerCapture:noop,hasPointerCapture:()=>false,click(){this.onclick?.({})},getContext(){return new Proxy({createImageData:(w,h)=>({data:new Uint8ClampedArray(w*h*4)}),createLinearGradient:()=>({addColorStop:noop}),createRadialGradient:()=>({addColorStop:noop})},{get:(o,k)=>o[k]??noop});}};
 if(id)els.set(id,e);all.push(e);return e;
}
for(let m of s.split('<script>')[0].matchAll(/<([a-z]+)[^>]*\bid="([^"]+)"[^>]*>/gi))element(m[1],m[2]);
const get=id=>els.get(id)??element('div',id);
for(let m of s.split('<script>')[0].matchAll(/<button[^>]*data-(k|weather)="([^"]+)"[^>]*>/g)){let b=element('button');b.dataset[m[1]]=m[2];}
for(let id of ['carsTab','mapsTab'])get('tabs').append(get(id));
const body=element('body'), nav=element('nav'), listeners={};
const sandbox={console,innerWidth:390,innerHeight:844,devicePixelRatio:2,performance:{now:()=>0},requestAnimationFrame:noop,setTimeout:noop,clearTimeout:noop,addEventListener:(id,fn)=>{listeners[id]=fn;},location:{reload:noop},localStorage:{getItem:()=>null,setItem:noop},document:{body,hidden:false,visibilityState:'visible',getElementById:get,createElement:element,querySelector:q=>q==='nav'?nav:null,querySelectorAll:q=>q==='[data-k]'?all.filter(x=>x.dataset.k):q==='[data-weather]'?all.filter(x=>x.dataset.weather):[],addEventListener:(id,fn)=>{listeners[id]=fn;}}};
if(process.env.AUTO_WEAK)sandbox.navigator={hardwareConcurrency:4,deviceMemory:4};
sandbox.window=sandbox;const context=vm.createContext(sandbox);vm.runInContext(scripts[0],context);
const Renderer=class{constructor(){if(process.env.NO_WEBGL)throw Error('test WebGL unavailable');this.domElement=element('canvas');this.shadowMap={};}setPixelRatio(){}setSize(){}render(s,c){s.updateMatrixWorld(true);c.updateMatrixWorld(true);if(true){const T=sandbox.THREE,f=new T.Frustum().setFromProjectionMatrix(new T.Matrix4().multiplyMatrices(c.projectionMatrix,c.matrixWorldInverse));let calls=0,triangles=0,instances=0;s.traverseVisible(o=>{if(!o.isMesh&&!o.isLineSegments)return;if(o.frustumCulled&&!f.intersectsObject(o))return;const n=o.isInstancedMesh?o.count:1;if(n<=0)return;calls++;instances+=n;triangles+=n*((o.geometry.index?.count||o.geometry.attributes.position.count)/3);});this.stats={calls,triangles:Math.round(triangles),instances};}}};sandbox.THREE.WebGLRenderer=Renderer;
const tested=scripts[1].replace(/}\s*$/, 'globalThis.__testRun=source=>eval(source);\n}');
try{vm.runInContext(tested,context,{timeout:120000});}catch(e){console.error(e.stack);process.exit(2);}
const run=s=>sandbox.__testRun(s);
// Actual embedded Three.js geometry, scene transforms and game logic; mock renderer only.
// No real GPU rendering, screenshots, FPS, or mobile-device measurements are implied.
let tests=0,failed=0;
function check(name,fn){tests++;try{let r=fn();console.log('PASS',name,r===undefined?'':JSON.stringify(r));}catch(e){failed++;console.error('FAIL',name,e.stack||e.message||e);}}
const read=expr=>JSON.parse(run('JSON.stringify(('+expr+'))'));
function configureMap(l,quality='hd',m=21,w=0){
 return run(`setPerformance('${quality}',false);level=${l};urban=level===0;race=level===1;model=${m};density=1;configure();garage(false);setWeather(${w});draw();true`);
}
check('default four traffic roots remain active after map reset in both qualities',()=>{
 const r=[];
 for(const q of ['weak','hd'])for(const map of [0,9,11,12]){
  configureMap(map,q);
  let n=run('(level===0?fleet:level===9?highwayTraffic:level===11?ukFleet:eastFleet).filter(o=>o.p.visible&&o.p.parent).length');
  assert.equal(n,4);r.push({map,q,n});
 }
 return r;
});
check('M06 traffic brakes for stationary player without entering contact envelope',()=>{
 configureMap(9,'weak');const r=read(`(()=>{let o=highwayTraffic.find(o=>!o.truck&&o.dir===-1);highwayTraffic.forEach(q=>q.p.visible=q===o);x=3.4;y=.02;z=-80;v=u=0;a=0;o.p.position.set(3.4,0,0);o.p.rotation.y=0;o.speed=20;o.aiAccel=0;o.broken=false;o.kx=0;o.kz=-20;let closest=1e9,contact=false;for(let i=0;i<2400;i++){highwayMoveTraffic([o],1/120);let p=aiPose(9,o),h=playerShape();closest=Math.min(closest,p.z-h.z-p.l-h.l);contact ||= !!ukContact(p,h);}return {speed:o.speed,closest,contact,z:o.p.position.z};})()`);
 assert.equal(r.contact,false);assert.ok(r.closest>.7,JSON.stringify(r));assert.ok(r.speed<.15);return r;
});
check('following distance and stop target do not depend on list iteration order',()=>{
 configureMap(9,'weak');const r=read(`(()=>{let cars=highwayTraffic.filter(o=>!o.truck&&o.dir===-1).slice(0,2),[lead,follow]=cars;let trials=[];x=-90;z=-1000;v=u=0;
  for(let reverse of [false,true]){highwayTraffic.forEach(q=>q.p.visible=cars.includes(q));for(let [i,o] of cars.entries()){o.p.position.set(3.4,0,i*36);o.p.rotation.y=0;o.broken=false;o.speed=i?22:11;o.top=i?22:11;o.aiAccel=0;o.kx=0;o.kz=-o.speed;}
   let near=1e9;for(let i=0;i<1800;i++){highwayMoveTraffic(reverse?[follow,lead]:cars,1/120);near=min(near,follow.p.position.z-lead.p.position.z-follow.l-lead.l);}
   trials.push({near,pos:follow.p.position.z,speed:follow.speed,lead:lead.p.position.z});}return trials;})()`);
 assert.ok(r[0].near>1);assert.ok(Math.abs(r[0].pos-r[1].pos)<1e-6);assert.ok(Math.abs(r[0].speed-11)<.5);return r;
});
check('town traffic faces direction of motion, stops at occupied zebra and resumes when clear',()=>{
 configureMap(0,'weak');const r=read(`(()=>{let o=fleet.find(o=>o.axis===0&&o.s===1&&o.lane===0),h=fleet.find(o=>o.axis===1&&o.s===1&&o.lane===0);for(let q of fleet)q.p.visible=q===o;o.broken=false;o.pos=-65;o.speed=14;o.wait=0;o.aiAccel=0;locate(o);locate(h);x=250;z=250;v=u=0;const person=streetPedSim.records[0];for(let r of streetPedSim.records)r.visible=false;Object.assign(person,{visible:true,crossing:true,edgeKind:'cross',route:{meta:{axis:'x',paintX:0,paintZ:11,half:9}},x:-5,z:11});let minFront=Infinity;
  for(let i=0;i<1800;i++){clock=0;traffic(1/120);minFront=min(minFront,o.p.position.z-o.l);}const stop={front:o.p.position.z-o.l,speed:o.speed,reason:o.aiReason,minFront};person.visible=false;for(let i=0;i<960;i++){clock=0;traffic(1/120);}return {stop,after:o.pos,visual:h.p.rotation.y};})()`);
 assert.ok(r.stop.front>=13.45&&r.stop.front<14.3,JSON.stringify(r));assert.ok(r.stop.speed<.2,JSON.stringify(r));assert.ok(r.after>15);assert.ok(Math.abs(r.visual+Math.PI/2)<1e-7);return r;
});
check('wrapping driver queues if player is at far spawn, then safely recycles',()=>{
 configureMap(9,'weak');const r=read(`(()=>{let o=highwayTraffic.find(o=>!o.truck&&o.dir===-1);highwayTraffic.forEach(q=>q.p.visible=q===o);o.p.position.set(3.4,0,-3036);o.speed=8;o.aiAccel=0;o.broken=false;o.kx=0;o.kz=-8;x=3.4;z=238;y=.02;v=u=0;for(let i=0;i<240;i++)highwayMoveTraffic([o],1/120);const blocked={z:o.p.position.z,speed:o.speed};x=-80;z=-1400;for(let i=0;i<240;i++)highwayMoveTraffic([o],1/120);return {blocked,recycled:o.p.position.z};})()`);
 assert.ok(r.blocked.z<-3000&&r.blocked.speed<.15,JSON.stringify(r));assert.ok(r.recycled>180,JSON.stringify(r));return r;
});
check('weather widens desired headway and slows the same approaching driver',()=>{
 configureMap(9,'weak');const r=read(`(()=>{let o=highwayTraffic.find(o=>!o.truck&&o.dir===-1);o.p.position.set(3.4,0,0);o.speed=16;const lead={id:'player',x:3.4,z:-38,w:.95,l:2.2,rot:0,vx:0,vz:0};const p=[aiPose(9,o),lead];surfaceMode='auto';weather=0;let dry=aiDriverPlan(9,o,p,22);weather=2;let wet=aiDriverPlan(9,o,p,22);weather=0;surfaceMode='ice';let ice=aiDriverPlan(9,o,p,22);surfaceMode='auto';return {dry:dry.target,wet:wet.target,ice:ice.target,emergency:[dry.lim.emergency,wet.lim.emergency,ice.lim.emergency]};})()`);
 assert.ok(r.dry>r.wet&&r.wet>r.ice);assert.deepEqual(r.emergency,[7,5,2.2]);return r;
});
check('four road maps simulate continuously without NaN or spontaneous nearby recycling',()=>{
 const out=[];
 for(let map of [0,9,11,12]){
  configureMap(map,'weak');let r=read(`(()=>{let arr=level===0?fleet:level===9?highwayTraffic:level===11?ukFleet:eastFleet,prev=new Map(),jump=0,invalid=0,minutes=0;for(let i=0;i<2400;i++){step(1/120);for(let o of arr)if(o.p.visible){let q=o.p.position,old=prev.get(o);if(!Number.isFinite(q.x+q.y+q.z+(o.speed||0)))invalid++;if(old&&hypot(old.x-q.x,old.z-q.z)>22&&hypot(q.x-x,q.z-z)<59)jump++;prev.set(o,{x:q.x,z:q.z});}}return {invalid,jump,visible:arr.filter(o=>o.p.visible).length};})()`);assert.equal(r.invalid,0);assert.equal(r.jump,0);out.push({map,...r});
 }
 return out;
});
console.log('Traffic checks',tests,'failures',failed);if(failed)process.exit(1);
