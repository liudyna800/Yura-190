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
const storage=new Map();const sandbox={console,innerWidth:390,innerHeight:844,devicePixelRatio:2,performance:{now:()=>0},requestAnimationFrame:noop,setTimeout:noop,clearTimeout:noop,addEventListener:(id,fn)=>{listeners[id]=fn;},location:{reload:noop},localStorage:{getItem:key=>storage.get(key)||null,setItem:(key,value)=>storage.set(key,value)},document:{body,hidden:false,visibilityState:'visible',getElementById:get,createElement:element,querySelector:q=>q==='nav'?nav:null,querySelectorAll:q=>q==='[data-k]'?all.filter(x=>x.dataset.k):q==='[data-weather]'?all.filter(x=>x.dataset.weather):[],addEventListener:(id,fn)=>{listeners[id]=fn;}}};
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

check('career tab, independent challenge selection, real marker and free-drive default',()=>{
 const r=read(`(()=>{const defaultFree=mission===null&&missionResult===null&&$('missionHUD').hidden;garage(true);$('missionsTab').onclick();const active=tab===3&&!$('missionPane').hidden&&$('settingsPane').hidden&&$('maps').hidden&&$('choices').hidden;
 missionButtons.get('highway-run').onclick();$('go').onclick();return {defaultFree,active,selected:missionSelected,id:mission.def.id,map:level,index:mission.index,visible:missionMarker.root.visible,point:[missionMarker.root.position.x,missionMarker.root.position.z],count:missionDefs.length};})()`);
 assert.ok(r.defaultFree&&r.active&&r.visible);assert.equal(r.id,'highway-run');assert.equal(r.map,9);assert.equal(r.index,0);assert.ok(r.count>=5);assert.deepEqual(r.point,[3.4,-100]);return r;
});
check('M06 challenge completes by actual live physics, records medal and stores career',()=>{
 const r=read(`(()=>{density=0;missionStart('highway-run');setWeather(0);mission.startWeather=weather;surfaceMode='auto';mission.startSurface=surfaceMode;keys.KeyW=1;let steps=0,progress=0;while(mission&&steps<13000){step(1/120);steps++;if(mission)progress=Math.max(progress,mission.index);}clearInput();return{steps,progress,result:missionResult,record:missionRecords['highway-run'],points:missionPoints(),damage,routeFinalZ:z,valid:[x,y,z,v].every(Number.isFinite)};})()`);
 assert.ok(r.valid&&r.result?.success&&r.record?.medal>0&&r.points>0);assert.ok(r.routeFinalZ< -2693&&r.damage<=0.001&&r.progress>=6);
 assert.ok(JSON.parse(storage.get('razlom-career-v1'))['highway-run'].medal>0);return r;
});
check('delivery speed penalties and unranked external settings change',()=>{
 const r=read(`(()=>{missionStart('highway-courier');v=40;for(let i=0;i<60;i++)missionTick(1/60,x,z);const penalty=mission.penalty,ranked=mission.ranked;surfaceMode='ice';missionTick(1/60,x,z);return{penalty,ranked,becameUnranked:!mission.ranked};})()`);
 assert.ok(r.penalty>1&&r.ranked&&r.becameUnranked);return r;
});
check('sequential gates, minimum speed, stop zone dwell, success and medal',()=>{
 const r=read(`(()=>{surfaceMode='auto';missionStart('air-stop');x=0;z=-99;v=0;missionTick(.1,x,z);const noSkip=mission.index===0;x=0;z=55;missionTick(.1,x,z);const first=mission.index===1;z=-25;v=10;missionTick(.1,x,z);const slowRejected=mission.index===1;v=22;missionTick(.1,x,z);const second=mission.index===2;z=-99;v=.1;for(let i=0;i<7;i++)missionTick(.1,x,z);const early=!!mission;for(let i=0;i<3;i++)missionTick(.1,x,z);return{noSkip,first,slowRejected,second,early,result:missionResult,medal:missionRecords['air-stop']?.medal};})()`);
 assert.ok(r.noSkip&&r.first&&r.slowRejected&&r.second&&r.early&&r.result.success&&r.medal===3);return r;
});
check('pause, garage and replay cannot advance timer; reset, cancel, timeout and damage robust',()=>{
 const r=read(`(()=>{missionStart('air-slalom');const t0=mission.elapsed;paused=true;missionTick(.5,x,z);paused=false;garage(true);missionTick(.5,x,z);garage(false);const pausedOK=mission.elapsed===t0;capture(true);simClock+=.3;capture(true);replayButton.onclick();const replayOpen=!!replay;missionTick(.5,x,z);const replayOK=replayOpen&&mission.elapsed===t0;stopReplay();mission.elapsed=mission.def.limit+.1;missionTick(.1,x,z);const timeout=missionResult?.reason==='Время вышло';missionStart('air-slalom');damage=40;missionTick(.1,x,z);const damageFail=missionResult?.reason==='Машина повреждена';missionStart('air-slalom');reset();const resetFree=mission===null&&missionResult===null&&!missionMarker.root.visible;missionStart('air-slalom');$('missionCancel').onclick();const cancelFree=!mission&&!missionResult&&$('missionHUD').hidden;return {pausedOK,replayOK,timeout,damageFail,resetFree,cancelFree};})()`);
 assert.ok(Object.values(r).every(Boolean));return r;
});
check('mountain route mission uses the exact generated asphalt elevations if present',()=>{
 const r=read(`(()=>{if(tracks.length<=13)return {skipped:true};const d=missionFind('pass-tour');if(!d)return {missing:true};missionStart(d.id);const p=d.points[0],error=Math.abs((missionMarker.root.position.y-.045)-streetSupportHeight(13,p[0],p[1]));return {count:d.points.length,error,visible:missionMarker.root.visible,map:level};})()`);
 if(r.skipped)return r;
 assert.ok(r.count>=3&&r.error<.12&&r.visible&&r.map===13,JSON.stringify(r));return r;
});
check('best record is monotonic and safe slow-motion run cannot earn points',()=>{
 const r=read(`(()=>{const d=missionFind('air-stop'),before=missionRecords[d.id].time;missionSave(d,before+500,1);const monotonic=missionRecords[d.id].time===before;slow=true;missionStart('air-slalom');const unranked=!mission.ranked;const points=missionPoints();missionFinish(true,'test');slow=false;return {monotonic,unranked,pointsUnchanged:missionPoints()===points};})()`);
 assert.ok(Object.values(r).every(Boolean));return r;
});
console.log('MISSION QA SUMMARY',JSON.stringify({testGroups:tests,failures:failed,simulation:'actual game physics; mocked DOM and renderer; local storage map'}));process.exitCode=failed?1:0;
