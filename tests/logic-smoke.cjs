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
const Renderer=class{constructor(){if(process.env.NO_WEBGL)throw Error('test WebGL unavailable');this.domElement=element('canvas');this.shadowMap={};}setPixelRatio(){}setSize(){}render(s,c){s.updateMatrixWorld(true);c.updateMatrixWorld(true);if(process.env.PERF){const T=sandbox.THREE,f=new T.Frustum().setFromProjectionMatrix(new T.Matrix4().multiplyMatrices(c.projectionMatrix,c.matrixWorldInverse));let calls=0,triangles=0,instances=0;s.traverseVisible(o=>{if(!o.isMesh&&!o.isLineSegments)return;if(o.frustumCulled&&!f.intersectsObject(o))return;const n=o.isInstancedMesh?o.count:1;if(n<=0)return;calls++;instances+=n;triangles+=n*((o.geometry.index?.count||o.geometry.attributes.position.count)/3);});this.stats={calls,triangles:Math.round(triangles),instances};}}};sandbox.THREE.WebGLRenderer=Renderer;
const tested=scripts[1].replace(/}\s*$/, 'globalThis.__testRun=source=>eval(source);\n}');
try{vm.runInContext(tested,context,{timeout:120000});}catch(e){console.error(e.stack);process.exit(2);}
const run=s=>sandbox.__testRun(s);
if(process.env.NO_WEBGL){assert.equal(typeof sandbox.__testRun,'undefined');assert.ok(all.some(e=>e.textContent.includes('WebGL')));console.log('WebGL fallback: PASS');process.exit(0);}
if(process.env.PERF){
 const out=[];
 for(let l of [0,1,2,9,11]) {
  let metrics=run(`setPerformance('weak',false);level=${l};urban=level===0;race=level===1;model=21;density=3;configure();garage(false);draw();R.stats`);
  let start=performance.now();
  run(`keys.KeyW=1;for(let i=0;i<180;i++)step(1/60);`);
  let ms=performance.now()-start;
  out.push({map:l,...metrics,cpuStepMs:Math.round(ms)});
 }
 console.log('PERF',JSON.stringify(out));process.exit(0);
}
if(process.env.AUTO_WEAK){assert.ok(run("qualityMode==='weak'&&C.far===180"));console.log('automatic weak startup PASS');}
assert.equal(run('density'),1);assert.equal(run('level'),15);assert.equal(run('highwayTraffic.filter(o=>o.p.visible&&o.p.parent===endlessRoot).length'),4);console.log('default traffic: 4 PASS');
console.log('initialized',run('[level,model,cars.length,tracks.length,menu]'));
let errors=[];
for(let l=0;l<run("tracks.length");l++){try{run(`level=${l};urban=level===0;race=level===1;model=21;configure();garage(false);keys.KeyW=1;for(let i=0;i<100;i++)step(1/120);if(![x,y,z,v,u,rpm].every(Number.isFinite))throw Error("nonfinite");draw();`);console.log('map',l,'ok',run('[x,z,v]'));}catch(e){errors.push('map '+l+' '+e.stack);}}
for(let m=0;m<24;m++){try{run(`model=${m};level=15;urban=race=false;configure();garage(false);keys.KeyW=1;for(let i=0;i<20;i++)step(1/120);if(![x,y,z,v,u,rpm].every(Number.isFinite))throw Error("nonfinite");draw();`);}catch(e){errors.push('model '+m+' '+e.stack);}}
console.log('model checks',24-errors.filter(x=>x.startsWith('model')).length,'/24');
for(let m of [21,22,23]){try{
  const passed=run(`model=${m};level=2;urban=race=false;configure();garage(false);v=15;hit(14,0,1);for(let i=0;i<30;i++)step(1/120);let damaged=damage>0&&[x,y,z,v,u,damage].every(Number.isFinite);reset();damaged&&damage===0&&impactCount===0&&!replay`);
  assert.ok(passed);console.log('impact and reset',m,'PASS');
}catch(e){errors.push('impact '+m+' '+e.stack);}}

for(let test of [
 ['blur before audio',`garage(false);keys.KeyW=1;onblur();paused&&!keys.KeyW`,true],
 ['reset during replay',`garage(false);capture();simClock+=.2;capture();replayButton.click();$('reset').click();replay===null&&replayButton.textContent==='Повтор'`,true],
 ['replay return exact current world',`garage(false);capture();simClock+=.2;capture();x+=.37;let actualX=x;replayButton.click();applyFrame(replay.frames[0]);stopReplay();actualX===x`,true],
 ['cancel touch input',`garage(false);let b=document.querySelectorAll('[data-k]')[0];b.onpointerdown({pointerId:1});let down=keys[b.dataset.k]===1;b.onpointercancel({pointerId:1});down&&!keys[b.dataset.k]`,true],
 ['muted first click',`muted=false;ctx=undefined;$('sound').click();muted`,true],
 ['quality switches',`setPerformance('weak');setPerformance('eco');setPerformance('hd');qualityMode`,'hd'],
 ['pause clears throttle',`garage(false);keys.KeyW=1;$('pause').click();paused&&!keys.KeyW`,true],
 ['pause rejects movement input',`onkeydown({code:'KeyW',repeat:false,preventDefault:()=>{}});!keys.KeyW`,true],
 ['touch release after resume',`garage(false);let b=document.querySelectorAll('[data-k]')[4];b.onpointerdown({pointerId:1});let down=keys[b.dataset.k]===1;b.onpointerup({pointerId:1});down&&!keys[b.dataset.k]`,true]
])try{let actual=run(test[1]);assert.equal(actual,test[2]);console.log(test[0],'PASS')}catch(e){errors.push(test[0]+' '+e.stack)}
if(process.env.WEAK_TEST){
 for(let l=0;l<run("tracks.length");l++){try{
  assert.ok(run(`setPerformance('weak',false);level=${l};urban=level===0;race=level===1;model=21;configure();garage(false);keys.KeyW=1;for(let i=0;i<90;i++)step(1/60);draw();[x,y,z,v,u,rpm].every(Number.isFinite)&&C.far===180`));console.log('weak map',l,'PASS');
 }catch(e){errors.push('weak map '+l+' '+e.stack);}}
 for(let m=0;m<24;m++){try{assert.ok(run(`setPerformance('weak',false);level=11;urban=race=false;model=${m};configure();garage(false);keys.KeyW=1;for(let i=0;i<30;i++)step(1/60);draw();[x,y,z,v,u,rpm].every(Number.isFinite)`));}catch(e){errors.push('weak model '+m+' '+e.stack);}}console.log('weak models',24-errors.filter(x=>x.startsWith('weak model')).length,'/24');
 for(let t of [
 ['track grid matches linear scan',`level=1;let ok=true;for(let i=0;i<N;i+=37){let p=path[i],a=closestTrackPoint(p.x+5,p.z-8,true),b=closestTrackPoint(p.x+5,p.z-8,false);if(a.index!==b.index||a.dist!==b.dist)ok=false;}ok`],
 ['wall grid no lost nearby candidates',`let ok=true;for(let l=0;l<tracks.length;l++){level=l;urban=l===0;race=l===1;for(let xx of [-100,0,100])for(let zz of [-300,0,130]){let full=boundaries().filter(w=>abs(xx-w.x)<=w.w/2+7&&abs(zz-w.z)<=w.d/2+7),near=nearbyWalls(xx,zz,7);if(full.some(w=>!near.includes(w)))ok=false;}}ok`],
 ['traffic LOD restores all actual visibility',`level=11;urban=race=false;configure();garage(false);let a=ukFleet.map(o=>o.p.visible).join(',');draw();a===ukFleet.map(o=>o.p.visible).join(',')&&!trafficProxy.root.visible`],
 ['weak replay bound',`garage(false);for(let i=0;i<80;i++){simClock+=.21;capture();}history.length===52`],
 ['smaller resolution responds to load',`weakScale=1;perfWindow=0;tuneWeak(1500,.06,40);weakScale<1&&weakScale>=.85`],
 ['yard batching keeps original collision geometry',`level=2;urban=race=false;configure();garage(false);draw();weakYard.source.every(o=>o.visible)&&!weakYard.root.visible&&weakYard.source.length>20`],
 ['inactive maps detached and reattach',`setPerformance('weak',false);level=11;urban=race=false;configure();let ukActive=ukCity.parent===S&&town.parent===null&&yard.parent===null;level=0;urban=true;configure();ukActive&&town.parent===S&&ukCity.parent===null`],
 ['render batches not visible outside draw',`level=11;urban=race=false;model=21;configure();garage(false);let visibleBefore=0;car.traverseVisible(o=>{if(o.isMesh)visibleBefore++});draw();let visibleAfter=0;car.traverseVisible(o=>{if(o.isMesh)visibleAfter++});visibleBefore===visibleAfter&&playerBatches.size>20&&!playerBatchRoot.visible`],
 ['precise conservative bounds and normals',`let g=new T.BoxGeometry(2,1,3,4,4,4);let p=g.attributes.position;p.setXYZ(0,-2,1.2,3);let reference=g.clone();reference.computeVertexNormals();fastNormals(g);fastBounds(g);let n=g.attributes.normal.array,r=reference.attributes.normal.array,ok=n.every((v,i)=>abs(v-r[i])<.00001);for(let i=0;i<p.count;i++){let q=new V().fromBufferAttribute(p,i);if(q.distanceTo(g.boundingSphere.center)>g.boundingSphere.radius+1e-6||!g.boundingBox.containsPoint(q))ok=false;}ok`],
 ['restore unchanged parts and replay share',`model=21;level=2;configure();garage(false);let p=pieces[0],version=p.att.version,c1=capturePart(p);restore(pieces);let c2=capturePart(p);c1===c2&&p.att.version===version`],
 ['damaged geometry survives replay and resets exactly',`model=21;level=2;urban=race=false;configure();garage(false);capture(true);v=22;hit(22,0,1);for(let i=0;i<40;i++){step(1/60);simClock+=1/60;capture();}let before=pieces.map(p=>p.att.array.slice());replayButton.click();applyFrame(replay.frames[0]);stopReplay();let exact=pieces.every((p,i)=>p.att.array.every((v,j)=>v===before[i][j]));reset();exact&&pieces.every(p=>p.att.array.every((v,i)=>v===p.orig[i]))&&damage===0`],
 ['comfortable adaptive resolution floor',`weakScale=.85;perfWindow=0;tuneWeak(1500,.08,70);weakScale===.85`],
 ['exact four traffic cars on each road map in all qualities',`(()=>{for(let q of ['weak','eco','hd'])for(let l of [0,9,11,12]){setPerformance(q,false);level=l;urban=l===0;race=false;density=1;configure();let a=l===0?fleet:l===9?highwayTraffic:l===11?ukFleet:eastFleet,root=l===0?town:l===9?highway:l===11?ukCity:eastCity;if(a.filter(o=>o.p.visible).length!==4||a.filter(o=>o.p.parent===root).length!==4)return false;reset();if(a.filter(o=>o.p.visible).length!==4)return false;garage(false);for(let i=0;i<60;i++)step(1/60);if(a.filter(o=>o.p.visible).length!==4)return false;}return true;})()`],
 ['traffic density options detach unused models',`(()=>{for(let q of ['weak','hd'])for(let l of [0,9,11,12]){setPerformance(q,false);level=l;urban=l===0;race=false;for(let n of [0,1,2,3]){density=n;configure();let a=l===0?fleet:l===9?highwayTraffic:l===11?ukFleet:eastFleet,root=l===0?town:l===9?highway:l===11?ukCity:eastCity,expected=trafficCap(l,n);if(a.filter(o=>o.p.visible).length!==expected||a.filter(o=>o.p.parent===root).length!==expected)return false;}}density=1;configure();return true;})()`],
 ['restores HD settings',`setPerformance('hd',false);C.far===850&&!weakMode&&staticBatches.every(b=>b.mesh.material===b.original)`]
 ])try{assert.equal(run(t[1]),true);console.log(t[0],'PASS');}catch(e){errors.push(t[0]+' '+e.stack);}
}
console.log('errors',errors);if(errors.length)process.exitCode=1;
