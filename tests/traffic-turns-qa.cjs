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
check('all 20 authored turns keep the full moving car footprint inside paved roadway',()=>{
 configureMap(11,'weak');const r=read(`(()=>{
  let bad=0,samples=0,maxGap=0,axes=0;
  for(let i=0;i<ukCross.length;i++)for(let dir of [-1,1])for(let axis of [0,1]){
   const turn=ukTurnPath(axis,dir,i),center=ukCross[i];let prev=null;axes++;
   for(let n=0;n<=120;n++){
    let p=ukTurnPose(turn,n*ukTurnLength/120);
    if(prev)maxGap=max(maxGap,hypot(p.x-prev.x,p.z-prev.z));prev=p;
    for(let h of [-2.22,0,2.22])for(let w of [-.96,0,.96]){
     const X=p.x+h*p.fx+w*p.fz,Z=p.z+h*p.fz-w*p.fx;
     if(abs(X)>12.5+.0001&&abs(Z-center)>8.5+.0001)bad++;
     samples++;
    }
   }
  }
  return {bad,samples,maxGap,axes};
 })()`);
 assert.equal(r.axes,20);assert.equal(r.bad,0);assert.ok(r.maxGap<.099);return r;
});
check('UK signal phases provide both all-red clearances and no simultaneous permissive approaches',()=>{
 configureMap(11,'weak');
 const p=read(`(()=>{let double=0,red=0,amber=0;for(let t=0;t<24;t+=.125){
  const a=ukSignalAt(0,t),b=ukSignalAt(1,t);if(a!=='red'&&b!=='red')double++;if(a==='red'&&b==='red')red+=.125;if(a==='amber'||b==='amber')amber+=.125;
 }return {double,red,amber};})()`);
 assert.deepEqual(p,{double:0,red:2.5,amber:3});return p;
});
const turnTrial=`(axis,dir,mode,quality)=>{
 const o=ukFleet[14],turn=ukTurnPath(axis,dir,2),start=axis?turn.startX:turn.startZ;
 for(let p of ukFleet)p.p.visible=p===o;for(let p of streetPedSim.records)p.visible=false;
 Object.assign(o,{axis,dir,lane:axis?turn.startZ:turn.startX,ukTurn:turn,ukTurnD:-1,ukTurns:0,broken:false,split:false,speed:14,aiAccel:0});
 ukLocate(o,start-dir*55);x=260;z=460;y=0;v=u=0;a=0;
 const ped=streetPedSim.records[0];
 if(mode==='ped')Object.assign(ped,{visible:true,crossing:true,edgeKind:'cross',x:axis?3:-dir*15.3,z:axis?dir*12:4,progress:7,route:{meta:{axis:axis?'x':'z',paintX:axis?0:-dir*15.3,paintZ:axis?dir*12:0,half:axis?12.5:8.5}}});
 if(mode==='block'){
  const dest=ukTurnPose(turn,ukTurnLength+1.5);
  x=dest.x;z=dest.z;a=-dest.rot;
 }
 // Keep the chosen phase during a single controlled turn.
 const dt=quality==='weak'?1/60:1/120,n=Math.round(13/dt);
 const tick=mode==='red'?axis?4:16:axis?16:4;
 let wait=0,curve=0,topCurve=0,maxHop=0,contact=0,firstPhase=-1,maxYaw=0,seen=0;
 const old={x:o.p.position.x,z:o.p.position.z,rot:o.p.rotation.y};
 function sample(){
  ukClock=(24+tick-2*3)%24;ukTick(dt);
  const q=o.p.position;maxHop=max(maxHop,hypot(q.x-old.x,q.z-old.z));maxYaw=max(maxYaw,abs(angleWrap(o.p.rotation.y-old.rot)));
  if(o.ukTurnD>=0){curve++;topCurve=max(topCurve,o.speed);if(firstPhase<0)firstPhase=o.ukTurnD;}
  if(o.speed<.1)wait++;
  if(ukContact(ukShape(o),playerShape()))contact++;
  if(abs(q.x)>12.5&&abs(q.z)>8.5)seen++;
  old.x=q.x;old.z=q.z;old.rot=o.p.rotation.y;
 }
 for(let j=0;j<n;j++)sample();
 const before={turns:o.ukTurns,front:dir*((axis?o.p.position.x:o.p.position.z)+dir*o.l),speed:o.speed,wait};
 if(mode==='ped'||mode==='block'){ped.visible=false;x=260;z=460;for(let j=0;j<n;j++)sample();}
 return {before,turns:o.ukTurns,axis:o.axis,dir:o.dir,lane:o.lane,curve,topCurve,maxHop,contact,firstPhase,maxYaw,seen,broken:o.broken};
}`;
check('all four directional turn movements steer smoothly and reach the correct lane',()=>{
 configureMap(11,'hd');const r=read(`(()=>{const run=${turnTrial},out=[];for(let axis of [0,1])for(let dir of [-1,1])out.push({initialAxis:axis,initialDir:dir,...run(axis,dir,'free','hd')});return out;})()`);
 for(const p of r){
  assert.equal(p.turns,1,JSON.stringify(p));
  assert.equal(p.axis,1-p.initialAxis);
  assert.equal(p.dir,p.initialAxis?p.initialDir:-p.initialDir);
  assert.equal(p.broken,false);
  assert.equal(p.contact,0);
  assert.ok(p.curve>150);
  assert.ok(p.maxHop<.14&&p.maxYaw<.012,JSON.stringify(p));
  assert.ok(p.topCurve<6.25,JSON.stringify(p));
 }
 return r;
});
check('turns wait before their painted line on red and before pedestrian-occupied outgoing zebra',()=>{
 configureMap(11,'weak');const r=read(`(()=>{const run=${turnTrial};return [run(0,-1,'red','weak'),run(1,1,'red','weak'),run(0,-1,'ped','weak'),run(1,1,'ped','weak')];})()`);
 for(const [i,p] of r.entries()){
  assert.equal(p.before.turns,0,JSON.stringify(p));assert.ok(p.before.speed<.12);assert.ok(p.before.wait>100);
  assert.ok(Math.abs(p.before.front+(i%2?18.43:15.53))<.09,JSON.stringify(p));
  assert.equal(p.turns,i<2?0:1,JSON.stringify(p));
 }
 return r;
});
check('blocked exits are not entered, then the queue releases after the player clears',()=>{
 configureMap(11,'weak');const r=read(`(${turnTrial})(0,-1,'block','weak')`);
 assert.equal(r.before.turns,0);assert.ok(r.before.wait>200);assert.equal(r.turns,1);assert.equal(r.contact,0);return r;
});
check('default four cars actually make the new turns and keep exact count after reset',()=>{
 const results=[];
 for(const q of ['weak','hd']){
  configureMap(11,q);
  const r=read(`(()=>{const t=weakMode?1/60:1/120,n=Math.round(260/t),o=ukFleet[14];let finite=true,nmax=0,nmin=99,arcT=0,collision=0,nearestLifted=0; x=45;z=450;for(let j=0;j<n;j++){
    ukTick(t);if(j%Math.round(1/t)===0){let active=ukFleet.filter(p=>p.p.visible);nmax=max(active.length,nmax);nmin=min(active.length,nmin);finite&&=active.every(p=>Number.isFinite(p.speed+p.p.position.x+p.p.position.z));}
    if(o.ukTurnD>=0)arcT+=t;if(o.broken)collision++;
   }
   const count=o.ukTurns;resetUk();return {count,nmax,nmin,finite,arcT,collision,reset:o.ukTurns===0&&o.axis===o.ukHome[0]&&o.dir===o.ukHome[1]&&o.lane===o.ukHome[2],resetCount:ukFleet.filter(p=>p.p.visible).length};})()`);
  assert.equal(r.nmax,4);assert.equal(r.nmin,4);assert.equal(r.resetCount,4);assert.equal(r.finite,true);assert.equal(r.reset,true);
  assert.ok(r.count>=2&&r.arcT>3,JSON.stringify(r));assert.equal(r.collision,0,JSON.stringify(r));results.push({q,...r});
 }
 return results;
});
check('recorded turn interpolates and resumes its saved arc without a jump',()=>{
 configureMap(11,'hd');const r=read(`(()=>{
  const o=ukFleet[14],turn=ukTurnPath(0,-1,2);for(let a of ukFleet)a.p.visible=a===o;for(let p of streetPedSim.records)p.visible=false;
  x=262;z=460;y=v=u=0;Object.assign(o,{axis:0,dir:-1,lane:8.2,ukTurn:turn,ukTurnD:0,ukTurns:0,broken:false,speed:5.4,aiAccel:0});
  ukTurnSetPose(o,0);clearReplay();capture(true);
  for(let i=0;i<160;i++){ukClock=22;ukTick(1/120);simClock+=1/120;capture();}
  const state=()=>JSON.stringify([o.axis,o.dir,o.lane,o.ukTurnD,o.ukTurns,o.p.position.toArray(),o.p.quaternion.toArray(),o.speed,o.kx,o.kz,o.aiAccel]);const before=state(),cur=o.p.position.clone(),savedD=o.ukTurnD;
  replayButton.onclick();replaySeek(replay.start+.19);const moved=o.p.position.distanceTo(cur);
  stopReplay(false);const exact=state()===before;let restMax=0,prev=o.p.position.clone();
  for(let i=0;i<170;i++){ukTick(1/120);restMax=max(restMax,o.p.position.distanceTo(prev));prev.copy(o.p.position);}
  return {moved,savedD,exact,restMax,turns:o.ukTurns,unbroken:!o.broken};
 })()`);
 assert.ok(r.savedD>6&&r.savedD<9&&r.moved>4,JSON.stringify(r));assert.equal(r.exact,true);assert.ok(r.restMax<.13);assert.equal(r.turns,1);assert.equal(r.unbroken,true);return r;
});
check('actual UK pedestrian simulation and default cars coexist at the same junction',()=>{
 configureMap(11,'weak');const r=read(`(()=>{
  x=18.8;z=185;y=0;v=u=0;streetPedReset();const o=ukFleet[14];let state=0,crossings=0,touch=0,active=0,nearTurns=0;
  for(let i=0;i<90*60;i++){
    step(1/60);if(o.ukTurnD>=0)nearTurns++;
    for(let p of streetPedSim.records)if(p.visible&&p.crossing){
      crossings++;for(let car of ukFleet)if(car.p.visible&&ukContact(ukShape(car),{x:p.x,z:p.z,w:.16,l:.16,rot:0}))touch++;
    }
    if(i%60===0)active=max(active,streetPedSim.records.filter(p=>p.visible).length);
  }
  return {crossings,touch,active,nearTurns,turns:o.ukTurns,broken:o.broken};
 })()`);
 assert.ok(r.crossings>500);assert.equal(r.active,10);assert.equal(r.touch,0,JSON.stringify(r));assert.ok(r.turns>=1);assert.equal(r.broken,false);return r;
});
console.log('Traffic turn checks',tests,'failures',failed);if(failed)process.exit(1);
