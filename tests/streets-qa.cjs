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
const cityMaps=[0,11,12];
check('startup and map roster remains intact',()=>{
 assert.equal(run('model'),21);assert.equal(run('cars.length'),24);assert.equal(run('tracks.length'),16);assert.equal(run('density'),1);return read('{maps:tracks.length,cars:cars.length,defaultMap:level}');
});
check('all 16 maps drive and render, both HD and Eco+',()=>{
 let metrics=[];
 for(let q of ['hd','weak'])for(let l=0;l<16;l++){
  configureMap(l,q);
  assert.ok(run(`keys.KeyW=1;for(let i=0;i<60;i++)step(1/60);draw();[x,y,z,v,u,rpm,damage].every(Number.isFinite)&&R.stats.calls>0&&R.stats.triangles>0`),q+' level '+l);
  metrics.push({quality:q,map:l,...read('R.stats')});
 }
 return {checks:metrics.length,cityScene:metrics.filter(m=>cityMaps.includes(m.map))};
});
check('all 24 cars remain selectable and move in both qualities',()=>{
 for(let q of ['hd','weak'])for(let m=0;m<24;m++){
  configureMap(11,q,m);
  assert.ok(run(`keys.KeyW=1;for(let i=0;i<25;i++)step(1/60);draw();[x,y,z,v,u,rpm,damage].every(Number.isFinite)&&R.stats.calls>0`),q+' car '+m);
 }
 return {cars:24,qualities:2};
});
check('exactly four traffic cars across all traffic maps and quality settings',()=>{
 for(let q of ['hd','weak'])for(let l of [0,9,11,12]){
  configureMap(l,q);assert.equal(run('(level===0?fleet:level===9?highwayTraffic:level===11?ukFleet:eastFleet).filter(o=>o.p.visible&&o.p.parent).length'),4);
  run('reset();draw()');assert.equal(run('(level===0?fleet:level===9?highwayTraffic:level===11?ukFleet:eastFleet).filter(o=>o.p.visible&&o.p.parent).length'),4);
 }
 return {maps:4,qualities:2};
});
check('Solaris actual damage, replay and repair survive street additions',()=>{
 configureMap(2,'weak',21);let a=read(`(()=>{capture(true);v=22;hit(22,0,1);for(let i=0;i<40;i++){step(1/60);simClock+=1/60;capture();}let saved=pieces.map(p=>p.att.array.slice()),changed=pieces.filter(p=>p.att.array.some((x,i)=>x!==p.orig[i])).length,finite=pieces.every(p=>p.att.array.every(Number.isFinite));replayButton.click();if(replay){applyFrame(replay.frames[0]);stopReplay();}let exact=pieces.every((p,i)=>p.att.array.every((v,j)=>v===saved[i][j]));reset();return {changed,finite,exact,repaired:damage===0&&pieces.every(p=>p.att.array.every((v,i)=>v===p.orig[i]))};})()`);assert.ok(a.changed>0&&a.finite&&a.exact&&a.repaired);return a;
});
check('Crosswalk metadata connects sidewalks on every urban map',()=>{
 let a=read(`(()=>{return [0,11,12].map(map=>({map,data:roadCrosswalks[map]}));})()`);
 for(let {map,data} of a){
  assert.ok(Array.isArray(data)&&data.length>0,'No crosswalks on '+map);
  let keys=new Set();
  for(let c of data){
   assert.ok([c.x,c.z,c.startX,c.startZ,c.endX,c.endZ,c.width,c.length].every(Number.isFinite),'Invalid zebra coordinates '+map);
   assert.ok(c.axis==='x'||c.axis==='z');assert.ok(c.width>1&&c.length>2);
   const along=c.axis==='x'?Math.abs(c.endX-c.startX):Math.abs(c.endZ-c.startZ);
   const across=c.axis==='x'?Math.abs(c.endZ-c.startZ):Math.abs(c.endX-c.startX);
   assert.ok(along>c.width&&across<.05,'Zebra endpoints wrong axis: '+JSON.stringify(c));
   assert.ok(along>=c.length-.05&&along<=c.length+10,'Zebra length disagrees with endpoints: '+JSON.stringify(c));
   assert.ok(Math.hypot(c.x-(c.startX+c.endX)/2,c.z-(c.startZ+c.endZ)/2)<1.1,'Zebra center disagrees with endpoints');
   const key=[c.x.toFixed(3),c.z.toFixed(3),c.axis].join(':');assert.ok(!keys.has(key),'Duplicate zebra '+key);keys.add(key);
  }
 }
 return a.map(({map,data})=>({map,crosswalks:data.length}));
});
check('Pedestrian records actually move, are bounded and avoid buildings and road lanes',()=>{
 const reports=[];
 for(let q of ['hd','weak'])for(let l of cityMaps){
  configureMap(l,q);let a=read(`(()=>{const sim=createStreetPeopleSimulation();sim.reset(level,x,z,weakMode);const initial=new Map(),moved=new Set();let maxCount=0,samples=0,crossed=0,invalid=0,buildingOverlap=0,laneViolation=0,badFoot=0,outsideZebra=0;const walls=level===0?buildings:level===11?ukWalls:eastWalls;
   function isRoadInterior(px,pz){if(level===0)return Math.abs(px)<=365&&Math.abs(pz)<=365&&axes.some(a=>Math.abs(px-a)<8.1||Math.abs(pz-a)<8.1);
    if(level===11)return (Math.abs(px)<11.9&&pz>-1119&&pz<519)||(Math.abs(px)<330&&ukCross.some(a=>Math.abs(pz-a)<7.9))||(Math.abs(pz)<360&&[-224,-112,112,224].some(a=>Math.abs(px-a)<5.9));
    if(level===12)return eastChunks.some(c=>px>c.minX+.5&&px<c.maxX-.5&&pz>c.minZ+.5&&pz<c.maxZ-.5&&(Math.abs(px-c.cx)<7.3||Math.abs(pz-c.cz)<6.3||Math.abs(Math.abs(px-c.cx)-96)<3.3||Math.abs(Math.abs(pz-c.cz)-96)<3.3));return false;}
   let worst=null;
   for(let n=0;n<1800;n++){
    sim.step(.10,level,x,z,[],weakMode);
    let records=sim.records.filter(r=>r.visible!==false);maxCount=Math.max(maxCount,records.length);
    for(let p of records){samples++;if(![p.id,p.x,p.y,p.z,p.yaw,p.phase,p.speed].every(Number.isFinite)){invalid++;continue;}
     if(!initial.has(p.id))initial.set(p.id,[p.x,p.z]);
     let [ix,iz]=initial.get(p.id);if(Math.hypot(p.x-ix,p.z-iz)>.4)moved.add(p.id);
     if(p.y<-.15||p.y>.65)badFoot++;
     if(walls.some(w=>w.w>1.5&&w.d>1.5&&w.h>1.5&&Math.abs(p.x-w.x)<w.w/2-.05&&Math.abs(p.z-w.z)<w.d/2-.05))buildingOverlap++;
     if(p.crossing){crossed++;if(!roadCrosswalks[level].some(c=>c.axis==='x'?Math.abs(p.x-c.x)<(c.paintSpan||c.length)/2+.9&&Math.abs(p.z-c.z)<c.width/2+.6:Math.abs(p.z-c.z)<(c.paintSpan||c.length)/2+.9&&Math.abs(p.x-c.x)<c.width/2+.6))outsideZebra++;}
     if(isRoadInterior(p.x,p.z)&&!p.crossing){laneViolation++;if(!worst)worst={id:p.id,x:p.x,z:p.z};}
    }
   }
   return {maxCount,samples,moved:moved.size,crossed,invalid,buildingOverlap,laneViolation,badFoot,outsideZebra,worst};})()`);
  assert.ok(a.maxCount>0&&a.maxCount<=24&&a.moved>0&&a.samples>600,q+' map '+l+': '+JSON.stringify(a));
  assert.equal(a.invalid,0,q+' map '+l);assert.equal(a.badFoot,0,q+' map '+l);assert.equal(a.buildingOverlap,0,q+' map '+l);
  assert.equal(a.laneViolation,0,q+' map '+l+' '+JSON.stringify(a.worst));assert.equal(a.outsideZebra,0,q+' map '+l+' crossed outside zebra');
  reports.push({quality:q,map:l,...a});
 }
 return reports;
});
check('Integrated pedestrian renderer toggles, is detached on non-city maps, and uses real records',()=>{
 configureMap(11,'hd');let a=read(`(()=>{let before=streetPedSim.records.filter(r=>r.visible!==false).map(r=>({id:r.id,x:r.x,z:r.z}));for(let n=0;n<180;n++)step(1/60);draw();let after=streetPedSim.records.filter(r=>r.visible!==false);const moved=before.some(p=>after.some(q=>p.id===q.id&&Math.hypot(p.x-q.x,p.z-q.z)>.2));let meshCount=0;streetPedRenderer.root.traverseVisible(o=>{if(o.isMesh)meshCount++});let active=streetPedRenderer.root.parent===S&&streetPedRenderer.root.visible;const hud=$('pedCount').textContent;
 $('pedToggle').click();let disabled=!streetPedEnabled&&streetPedRenderer.root.parent!==S;$('pedToggle').click();let enabled=streetPedEnabled&&streetPedRenderer.root.parent===S;
 return {moved,meshCount,active,disabled,enabled,hud};})()`);
 assert.ok(a.moved&&a.meshCount>0&&a.active&&a.disabled&&a.enabled);assert.ok(/Пешеходы/.test(a.hud));
 configureMap(2,'weak');assert.ok(run('streetPedRenderer.root.parent!==S&&streetPedRenderer.root.visible===false'));return a;
});
check('Replay tracks pedestrian records and does not mutate live simulation',()=>{
 configureMap(11,'weak');let a=read(`(()=>{capture(true);for(let i=0;i<120;i++){step(1/60);simClock+=1/60;capture();}let snapshot=()=>JSON.stringify(streetPedSim.records.map(r=>({id:r.id,x:r.x,y:r.y,z:r.z,yaw:r.yaw,phase:r.phase,speed:r.speed,appearance:r.appearance,visible:r.visible,route:r.route?.id,progress:r.progress,waiting:r.waiting})));let live=snapshot();replayButton.click();let entered=!!replay,recorded=history.some(f=>Array.isArray(f.people)&&f.people.length>0);if(replay){applyFrame(replay.frames[0]);draw();}let copied=Array.isArray(streetReplayPeople)&&streetReplayPeople.length>0;stopReplay();return {entered,recorded,copied,livePreserved:live===snapshot(),released:streetReplayPeople===null};})()`);
 assert.ok(Object.values(a).every(Boolean),JSON.stringify(a));return a;
});
check('Grounded, connected lamp shafts/arms/heads, real instanced geometry',()=>{
 let a=read(`(()=>{let out=[],m=new T.Matrix4(),v=new V();for(let [map,data] of streetLightingState.maps){let invalid=0,lamps=0,disconnected=0,ground=0;for(let p of data.lamps){lamps++;let items=[p.poleBase,p.poleTop,p.armRoot,p.armEnd,p.head];if(items.some(o=>![o.x,o.y,o.z].every(Number.isFinite)))invalid++;
 const d=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y,a.z-b.z);
 if(d(p.poleTop,p.armRoot)>.45||d(p.armEnd,p.head)>.60||p.poleTop.y-p.poleBase.y<5)disconnected++;
 if(p.poleBase.y<-.10||p.poleBase.y>.26)ground++;
 }let instanceCount=0,meshGroups=0;for(let c of data.chunks){const meshes=[c.pole,c.lens,c.pool];if(meshes.some(o=>!o?.isInstancedMesh||o.count!==c.items.length||!o.instanceMatrix.array.every(Number.isFinite)))invalid++;
 if(meshes.some(o=>o.parent!==c.root))disconnected++;
 c.pole.geometry.computeBoundingBox();if(Math.abs(c.pole.geometry.boundingBox.min.y)>.02)ground++;
 for(let i=0;i<c.items.length;i++){c.pole.getMatrixAt(i,m);v.setFromMatrixPosition(m);let p=c.items[i];if(Math.hypot(v.x-p.poleBase.x,v.y-p.poleBase.y,v.z-p.poleBase.z)>.001)ground++;}
 instanceCount+=c.pole.count;meshGroups+=meshes.length;
 }out.push({map,lamps,instanceCount,meshGroups,invalid,disconnected,ground});}
 return out;})()`);
 assert.deepEqual(a.map(x=>x.map).sort((a,b)=>a-b),[0,9,11,12]);for(let n of a){assert.ok(n.lamps>0&&n.instanceCount===n.lamps);assert.equal(n.invalid,0);assert.equal(n.disconnected,0);assert.equal(n.ground,0);}
 return a;
});
check('Day-night street-light pool bounded; no floating emissive lights in day or non-city maps',()=>{
 let a=[];
 for(let quality of ['hd','weak'])for(let l of [0,9,11,12]){
  configureMap(l,quality);
  const data=read(`(()=>{function attached(o){while(o){if(o===S)return true;o=o.parent;}return false;}let lamp=streetLampData.find(r=>r.map===level&&attached(r.parent));if(!lamp)return {missing:true};
   let pos=new V(lamp.x,0,lamp.z);
   updateStreetLighting(level,0,pos,weakMode);let day=streetLightingState.nearLights.filter(x=>x.visible&&x.intensity>0).length;
   updateStreetLighting(level,1,pos,weakMode);let night=streetLightingState.nearLights.filter(x=>x.visible&&x.intensity>0).length;
   let nearestCorrect=streetLightingState.nearLights.filter(o=>o.visible).every(o=>streetLampData.some(r=>r.map===level&&Math.hypot(o.position.x-r.head.x,o.position.y-r.head.y,o.position.z-r.head.z)<.3)&&![o.position.x,o.position.z,o.intensity].some(x=>!Number.isFinite(x)));
   let visiblePool=streetLightingState.maps.get(level).chunks.some(c=>c.root.visible&&c.pool.visible);
   updateStreetLighting(level,2,pos,weakMode);let rain=streetLightingState.nearLights.filter(x=>x.visible&&x.intensity>0).length;
   return {day,night,rain,nearestCorrect,visiblePool};})()`);
  assert.ok(!data.missing&&data.day===0&&data.night>0&&data.night<=(quality==='weak'?2:4)&&data.rain===0&&data.nearestCorrect&&data.visiblePool,quality+' map '+l+' '+JSON.stringify(data));
  a.push({quality,map:l,...data});
 }
 configureMap(2,'hd',21,1);assert.equal(run('streetLightingState.nearLights.filter(x=>x.visible&&x.intensity>0).length'),0);
 return a;
});
check('Walking 3D renderer has finite matrices, bounded instances, and moving limbs',()=>{
 const data=read(`(()=>{let r=createStreetPeopleRenderer(24),cam=new V(0,2,0);let person={id:1,x:0,y:.14,z:0,yaw:0,phase:0,speed:1.2,appearance:3,visible:true};r.update([person],cam,false);
  let meshes=[];r.root.traverse(o=>{if(o.isInstancedMesh)meshes.push(o)});
  const first=meshes.map(m=>Array.from(m.instanceMatrix.array.slice(0,m.count*16)));let counts=meshes.map(m=>m.count);person.phase=1.1;r.update([person],cam,false);let changed=meshes.some((m,i)=>Array.from(m.instanceMatrix.array.slice(0,m.count*16)).some((v,j)=>Math.abs(v-first[i][j])>1e-5));
  let finite=meshes.every(m=>m.instanceMatrix.array.every(Number.isFinite)&&m.count>=0&&m.count<=m.instanceMatrix.count);
  let records=Array.from({length:24},(_,i)=>({...person,id:i,x:i*2,z:10,phase:i*.4}));
  r.update(records,cam,true);let weak=meshes.map(m=>m.count),before=weak.reduce((a,b)=>a+b,0);r.update(records,new V(1000,1,1000),true);let far=meshes.reduce((a,b)=>a+b.count,0);r.update([],cam,true);let empty=meshes.every(m=>m.count===0)||!r.root.visible;
  return {meshCount:meshes.length,counts,weak,changed,finite,before,far,empty};})()`);
 assert.ok(data.meshCount>0&&data.meshCount<=10&&data.counts.some(x=>x>0)&&data.changed&&data.finite&&data.before>0&&data.far===0&&data.empty,JSON.stringify(data));return data;
});
check('Road meshes have correct UVs, paint height separation and nonoverlapping Ukrainian junction planes',()=>{
 const a=read(`(()=>{let roads=roadSurfaceState.asphaltMeshes,markings=roadSurfaceState.markingMeshes,invalid=0,badHeight=0,overlap=0;let paintByMap={};for(let m of roads){let p=m.geometry.attributes.position,uv=m.geometry.attributes.uv;if(!m.userData.asphaltSurface||!p?.count||!uv||uv.count!==p.count||!p.array.every(Number.isFinite)||!uv.array.every(Number.isFinite))invalid++;}
 for(let m of markings){let p=m.geometry.attributes.position,map=Number(m.name.match(/markings (\\d+)/)?.[1]),base={0:0,9:.052,11:.025,12:.0445}[map];if(!m.userData.roadMarkings||!p?.count||!p.array.every(Number.isFinite))invalid++;
 let minY=Infinity,maxY=-Infinity;for(let i=0;i<p.count;i++){minY=Math.min(minY,p.getY(i));maxY=Math.max(maxY,p.getY(i));}
 if(!(minY-base>.005&&maxY-base<.025&&maxY-minY<.0001))badHeight++;paintByMap[map]=(paintByMap[map]||0)+1;
 }
 const uk=roads.filter(m=>m.parent===ukCity),boxes=uk.map(m=>{m.updateWorldMatrix(true,false);return new T.Box3().setFromObject(m);});
 for(let i=0;i<boxes.length;i++)for(let j=i+1;j<boxes.length;j++){let a=boxes[i],b=boxes[j];if(Math.abs(a.min.y-b.min.y)<.0005&&Math.min(a.max.x,b.max.x)-Math.max(a.min.x,b.min.x)>.0005&&Math.min(a.max.z,b.max.z)-Math.max(a.min.z,b.min.z)>.0005)overlap++;}
 return {roads:roads.length,markings:markings.length,triangles:roadSurfaceState.triangles,rectangles:roadSurfaceState.rectangles,crosswalks:roadSurfaceState.crosswalks,paintByMap,invalid,badHeight,ukJunctionOverlaps:overlap};})()`);
 assert.ok(a.roads>10&&a.markings>0&&a.triangles>0&&a.crosswalks>0);assert.equal(a.invalid,0);assert.equal(a.badHeight,0);assert.equal(a.ukJunctionOverlaps,0);assert.deepEqual(Object.keys(a.paintByMap).map(Number).sort((a,b)=>a-b),[0,9,11,12]);return a;
});
check('Street signs, original banners, and furniture belong to map chunks and avoid driving lanes',()=>{
 const a=read(`(()=>{let stats={},invalid=0,badChunk=0,blocked=[],missingLabel=0;function road(map,x,z){if(map===0)return axes.some(a=>Math.abs(x-a)<8.4||Math.abs(z-a)<8.4)&&Math.abs(x)<365&&Math.abs(z)<365;if(map===9)return Math.abs(x)<7.4&&z>-3040&&z<250;if(map===11)return (Math.abs(x)<12.0&&z>-1119&&z<519)||(Math.abs(x)<330&&ukCross.some(a=>Math.abs(z-a)<8.0))||(Math.abs(z)<360&&[-224,-112,112,224].some(a=>Math.abs(x-a)<6.0));if(map===12)return eastChunks.some(c=>x>c.minX+.25&&x<c.maxX-.25&&z>c.minZ+.25&&z<c.maxZ-.25&&(Math.abs(x-c.cx)<7.3||Math.abs(z-c.cz)<6.3||Math.abs(Math.abs(x-c.cx)-96)<3.3||Math.abs(Math.abs(z-c.cz)-96)<3.3));return false;}
 for(let p of streetFurniture){let q=stats[p.map]||(stats[p.map]={});q[p.kind]=(q[p.kind]||0)+1;if(![p.x,p.z,p.rot,p.w,p.d,p.h,p.y,p.bounds.minX,p.bounds.maxX,p.bounds.minZ,p.bounds.maxZ].every(Number.isFinite)||p.w<=0||p.d<0)invalid++;
 if(p.map===12&&!eastChunks.some(c=>c.id===p.chunkId&&c.root.id===p.parentId))badChunk++;
 if(p.kind==='sign'||p.kind==='billboard'){if(!p.label)missingLabel++;let corners=[[p.x,p.z],[p.bounds.minX,p.bounds.minZ],[p.bounds.minX,p.bounds.maxZ],[p.bounds.maxX,p.bounds.minZ],[p.bounds.maxX,p.bounds.maxZ]];if(corners.some(q=>road(p.map,q[0],q[1])))blocked.push({map:p.map,kind:p.kind,x:p.x,z:p.z,label:p.label});}
 }
 return {stats,invalid,badChunk,missingLabel,blocked};})()`);
 assert.equal(a.invalid,0);assert.equal(a.badChunk,0);assert.equal(a.missingLabel,0);assert.equal(a.blocked.length,0,JSON.stringify(a.blocked.slice(0,8)));for(let map of [0,9,11,12])assert.ok(a.stats[map]?.sign>0&&a.stats[map]?.billboard>0,map);return a;
});
check('Pedestrian waits at a zebra for traffic and resumes once obstruction clears',()=>{
 let reports=[];
 for(let l of cityMaps){
  configureMap(l,'hd');
  const a=read(`(()=>{const sim=createStreetPeopleSimulation();sim.reset(level,x,z,false);let p=null;
   for(let n=0;n<1800&&!p;n++){sim.step(.1,level,x,z,[],false);p=sim.records.find(o=>o.visible&&o.edgeKind==='cross'&&!o.crossing&&o.progress>0.1&&o.route?.meta);}
   if(!p)return {found:false};let cross=p.route.meta,cx=(cross.p.x+cross.q.x)/2,cz=(cross.p.z+cross.q.z)/2;
   let fake={p:{visible:true,position:new V(cx,0,cz),rotation:{y:cross.axis==='x'?0:Math.PI/2}},kx:0,kz:0,w:1.5,l:3.2,broken:true};
   let still=0,entering=false;
   for(let i=0;i<45;i++){let xx=p.x,zz=p.z;sim.step(.1,level,x,z,[fake],false);if(p.waiting&&p.speed<.001&&Math.hypot(p.x-xx,p.z-zz)<.001)still++;if(p.crossing)entering=true;}
   let stopX=p.x,stopZ=p.z;for(let i=0;i<180;i++){sim.step(.1,level,x,z,[],false);if(Math.hypot(p.x-stopX,p.z-stopZ)>2)break;}
   return {found:true,still,entering,afterDistance:Math.hypot(p.x-stopX,p.z-stopZ)};})()`);
  assert.ok(a.found&&a.still>=8&&!a.entering&&a.afterDistance>1,l+': '+JSON.stringify(a));reports.push({map:l,...a});
 }
 return reports;
});
console.log('QA SUMMARY',JSON.stringify({testGroups:tests,failures:failed,renderer:'mock; actual Three.js geometry and physics'}));process.exitCode=failed?1:0;
