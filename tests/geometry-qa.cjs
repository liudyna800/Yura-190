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
const MIN_TERRAIN=-.05;
check('clear Eco+ no distant peach-white silhouettes',()=>{
 const stats=[];
 for(let q of ['hd','eco','weak'])for(let m=0;m<13;m++){
  configureMap(m,q);
  const v=read(`(()=>({near:C.near,far:C.far,fog:S.fog.density,color:S.fog.color.getHex(),visibilityAt100:Math.exp(-Math.pow(100*S.fog.density,2)),skyRadius:sky.geometry.parameters.radius*sky.scale.x}))()`);
  assert.ok(v.far>v.near&&v.near>0,'camera '+q+' '+m);
  assert.ok(v.skyRadius>v.near);
  stats.push({q,m,...v});
 }
 const city=stats.filter(s=>s.q==='weak'&&[0,11,12].includes(s.m));
 console.log('CLEAR ECO+ CITY', JSON.stringify(city));
 for(let v of city){
  assert.ok(v.visibilityAt100>=.48,'too much fog at 100m '+JSON.stringify(v));
  assert.ok(v.color!==0xf8d9b8,'unnatural peach fog '+JSON.stringify(v));
  assert.ok(v.far>=180,'clipping too short '+JSON.stringify(v));
 }
 return {maps:13,qualities:3,city};
});
check('camera projections remain finite and sky cannot occlude world geometry',()=>{
 const rows=[];
 for(let quality of ['hd','weak'])for(let m of [0,9,11,12]){
  configureMap(m,quality);
  const list=read(`(()=>{const rows=[];for(mode of [0,1,2,3,4]){draw();rows.push({mode,near:C.near,far:C.far,depthWrite:sky.material.depthWrite,finite:[...C.projectionMatrix.elements,...C.matrixWorld.elements,...C.matrixWorldInverse.elements].every(Number.isFinite)});}return rows;})()`);
  for(let r of list){assert.ok(r.finite);assert.ok(r.far>r.near);assert.equal(r.depthWrite,false,'sky writes depth '+quality+' '+m+' '+r.mode);assert.ok([2,4].includes(r.mode)?r.near<=.1:r.near>=.12,'near plane not adjusted for scene '+JSON.stringify(r));}
  rows.push({quality,m,checks:list.length});
 }
 return rows;
});
check('road markings rest above actual asphalt; no white paint on grass',()=>{
 const stats=read(`(()=>{
  const rows=[];
  for(let m of [0,9,11,12]){
   level=m;urban=m===0;race=false;configure();garage(false);
   const root=m===0?town:m===9?highway:m===11?ukCity:eastCity;
   const roads=roadSurfaceState.asphaltMeshes.filter(o=>{for(let p=o.parent;p;p=p.parent)if(p===root)return true;return false;});
   const paints=roadSurfaceState.markingMeshes.filter(o=>{for(let p=o.parent;p;p=p.parent)if(p===root)return true;return false;});
   if(m===12){for(let ch of eastChunks){if(!ch.root.parent)eastCity.add(ch.root);ch.root.visible=true;}roads.splice(0,roads.length,...roadSurfaceState.asphaltMeshes.filter(o=>eastChunks.some(c=>o.parent===c.root)));paints.splice(0,paints.length,...roadSurfaceState.markingMeshes.filter(o=>eastChunks.some(c=>o.parent===c.root)));}
   root.updateMatrixWorld(true);
   const rr=new T.Raycaster(), down=new T.Vector3(0,-1,0),p=new T.Vector3();
   let count=0,quads=0,off=0,buried=0,high=0,minGap=Infinity,maxGap=0,worst=[],depthBiased=true;
   for(let paint of paints){
    const attr=paint.geometry.attributes.position;depthBiased=depthBiased&&paint.material.polygonOffset&&paint.material.polygonOffsetFactor<0&&paint.material.polygonOffsetUnits<0&&paint.material.depthTest;
    for(let i=0;i+3<attr.count;i+=4){
     // Centre and near both diagonal corners of each actual quad, not metadata.
     quads++;
     for(let t of [.005,.50,.995]){
      p.set(attr.getX(i)*(1-t)+attr.getX(i+2)*t,attr.getY(i)*(1-t)+attr.getY(i+2)*t,attr.getZ(i)*(1-t)+attr.getZ(i+2)*t).applyMatrix4(paint.matrixWorld);
      rr.set(new T.Vector3(p.x,2,p.z),down);
      const hits=rr.intersectObjects(roads,false);
      count++;
      if(!hits.length){off++;if(worst.length<6)worst.push({kind:'off',x:p.x,z:p.z,y:p.y});continue;}
      let gap=p.y-hits[0].point.y;minGap=Math.min(gap,minGap);maxGap=Math.max(maxGap,gap);
      if(gap<-.001||(gap<.002&&!paint.material.polygonOffset)){buried++;if(worst.length<6)worst.push({kind:'buried',x:p.x,z:p.z,gap});}else if(gap>.04){high++;if(worst.length<6)worst.push({kind:'high',x:p.x,z:p.z,gap});}
     }
    }
   }
   rows.push({map:m,roads:roads.length,paints:paints.length,quads,count,off,buried,high,minGap,maxGap,depthBiased,worst});
  }return rows;})()`);
 console.log('ROAD DIAGNOSTICS', JSON.stringify(stats));
 for(let s of stats){assert.ok(s.count>0&&s.roads>0,'missing geometry '+s.map);assert.equal(s.off,0,'paint off asphalt '+JSON.stringify(s));assert.equal(s.buried,0,'paint buried '+JSON.stringify(s));assert.equal(s.high,0,'paint elevated '+JSON.stringify(s));assert.ok(s.depthBiased,'paint missing negative depth bias '+s.map);}
 return stats;
});
check('solid raised sidewalks and exact road-to-sidewalk car contact',()=>{
 configureMap(11,'weak',21);
 let stats=read(`(()=>{
  const r=new T.Raycaster(),down=new T.Vector3(0,-1,0),up=new T.Vector3(0,1,0);
  const points=[[0,250],[15.2,250],[15.2,398],[15.2,310],[120.25,-240],[35,10.45],[15.2,321],[13.6,250]];
  function heights(px,pz){ukCity.updateMatrixWorld(true);r.set(new T.Vector3(px,3,pz),down);let h=r.intersectObject(ukCity,true).filter(o=>o.point.y<.45);return h.slice(0,8).map(o=>({y:o.point.y,object:o.object.name||o.object.type,instance:o.instanceId}));}
  let vals=[];
  trafficLimit();
  for(let [px,pz] of points){
   x=px;z=pz;v=u=vy=pitch=roll=0;air=0;a=0;for(let n=0;n<20;n++)step(1/60);draw();
   const wb=wheels.filter(w=>!w.trailer&&w.p.visible).map(w=>{let c=w.p.getWorldPosition(new V());return {x:c.x,z:c.z,y:c.y-spec.r};});
   let g=heights(px,pz);
   vals.push({px,pz,y,ground:g[0]?.y,heights:g,wheels:wb.map(w=>({x:w.x,z:w.z,bottom:w.y,surface:heights(w.x,w.z)[0]?.y}))});
  }
  return vals;
 })()`);
 console.log('SIDEWALK DIAGNOSTICS',JSON.stringify(stats));
 const p=stats.filter(s=>Number.isFinite(s.ground)&&s.ground>.07);
 assert.ok(p.length>1,'No raised sidewalk sampling');
 for(let s of p){const max=Math.max(...s.wheels.filter(w=>Number.isFinite(w.surface)).map(w=>w.surface-w.bottom));assert.ok(max<.085,'wheel sinks in physical surface '+JSON.stringify(s));const min=Math.min(...s.wheels.filter(w=>Number.isFinite(w.surface)).map(w=>w.surface-w.bottom));assert.ok(min>-.12,'wheel floats above surface '+JSON.stringify(s));}
 return stats.map(s=>({x:s.px,z:s.pz,ground:s.ground,car:s.y,wheelMaxPenetration:Math.max(...s.wheels.filter(w=>Number.isFinite(w.surface)).map(w=>w.surface-w.bottom))}));
});
check('driving continuously from asphalt onto a curb keeps all wheel contacts finite',()=>{
 configureMap(11,'weak',21);
 const result=read(`(()=>{
  clearInput();x=8.8;z=398;v=2.5;u=vy=yaw=pitch=roll=0;a=Math.PI/2;air=0;keys.KeyW=1;
  let highest=0,lowest=1,maxPenetration=0,maxFloat=0,groundFloat=0,airFloat=0,invalid=0,samples=0,curbSamples=0;
  for(let n=0;n<150&&x<16;n++){
   step(1/60);let oldX=x;highest=Math.max(highest,y);lowest=Math.min(lowest,y);
   for(let w of wheels){if(w.trailer||!w.p.visible)continue;const c=w.p.getWorldPosition(new V());const support=streetSupportHeight(level,c.x,c.z),bottom=c.y-spec.r;let gap=support-bottom;samples++;if(support>.11)curbSamples++;
    if(![c.x,c.y,c.z,support,bottom,x,y,z].every(Number.isFinite))invalid++;
    maxPenetration=Math.max(maxPenetration,gap);maxFloat=Math.max(maxFloat,-gap);if(air>0)airFloat=Math.max(airFloat,-gap);else groundFloat=Math.max(groundFloat,-gap);
   }
  }
  clearInput();return {x,y,z,highest,lowest,maxPenetration,maxFloat,groundFloat,airFloat,invalid,samples,curbSamples};
 })()`);
 assert.ok(result.x>=14.8&&result.highest>=.16&&result.curbSamples>0,'car never drove onto curb '+JSON.stringify(result));
 assert.equal(result.invalid,0);assert.ok(result.maxPenetration<.085&&result.groundFloat<.12&&result.airFloat<.30,'bad dynamic curb contact '+JSON.stringify(result));return result;
});
check('highway support preserves asphalt, shoulder and terrain contacts',()=>{
 configureMap(9,'weak',21);
 let result=read(`(()=>{
  const ray=new T.Raycaster(),dir=new V(0,-1,0);
  highway.updateMatrixWorld(true);
  function actual(x,z){ray.set(new V(x,1,z),dir);return ray.intersectObject(highway,true).find(h=>h.point.y<.2)?.point.y;}
  let rows=[];
  for(let [px,pz] of [[0,140],[3.4,140],[8,140],[12,140]]){
   clearInput();x=px;z=pz;v=u=vy=yaw=pitch=roll=a=0;air=0;y=0;
   for(let n=0;n<30;n++)step(1/60);draw();
   let items=wheels.filter(w=>!w.trailer&&w.p.visible).map(w=>{let p=w.p.getWorldPosition(new V());return {bottom:p.y-spec.r,surface:actual(p.x,p.z)};});
   rows.push({px,pz,y,items,maxGap:Math.max(...items.map(w=>Math.abs(w.surface-w.bottom)))});
  }return rows;
 })()`);
 for(let r of result){assert.ok(Number.isFinite(r.y)&&r.maxGap<.08,'bad highway contact '+JSON.stringify(r));}
 return result.map(r=>({x:r.px,z:r.pz,y:r.y,maxGap:r.maxGap}));
});
check('continuous sidewalk tops and solid curb retaining faces reach actual terrain',()=>{
 configureMap(11,'hd',21);
 const stats=read(`(()=>{
  ukCity.updateMatrixWorld(true);
  const r=new T.Raycaster(),d=new T.Vector3(0,-1,0);
  const tops=[],sides=[];
  ukCity.traverse(o=>{if(o.userData.sidewalkSurface){if(/retaining/i.test(o.name))sides.push(o);else tops.push(o);}});
  const points=[[15.2,398],[15.2,310],[120.25,-240],[35,10.45],[15.2,321],[15.2,250]];
  const support=points.map(([x,z])=>{r.set(new T.Vector3(x,3,z),d);let hit=r.intersectObjects(tops,false)[0];return {x,z,y:hit?.point.y,sampled:streetSupportHeight(11,x,z)};});
  let bottom=0,sideInvalid=0,sideVertices=0;
  for(let side of sides){const a=side.geometry.attributes.position;for(let i=0;i<a.count;i++){sideVertices++;const y=a.getY(i);if(Math.abs(y+.045)<.001)bottom++;if(y<-.046||y>.25||!Number.isFinite(y))sideInvalid++;}}
  // Rays at terrain elevation and above it must find the curb instead of
  // passing through a visible floating gap under the pavement.
  const edges=[];
  for(let z of [250,310,398])for(let y of [-.02,.10]){
   r.set(new V(11.8,y,z),new V(1,0,0));let hit=r.intersectObjects(sides,false)[0];edges.push({z,y,x:hit?.point.x});
  }
  return {tops:tops.length,sides:sides.length,bottom,sideInvalid,sideVertices,support,edges};
 })()`);
 console.log('SOLID SIDEWALK DIAGNOSTICS',JSON.stringify(stats));
 assert.ok(stats.tops>0&&stats.sides>0&&stats.bottom>0&&stats.sideVertices>0);assert.equal(stats.sideInvalid,0);
 for(let p of stats.support){assert.ok(Number.isFinite(p.y)&&Math.abs(p.y-p.sampled)<.005,'ground query disagrees with actual top '+JSON.stringify(p));}
 for(let p of stats.edges){assert.ok(Math.abs(p.x-12.5)<.01,'visible curb side absent '+JSON.stringify(p));}
 return stats;
});
check('shared ground support matches pedestrian feet and lamp bases',()=>{
 let stats=[];
 for(let map of [0,11,12]){
  configureMap(map,'hd');
  let result=read(`(()=>{
   const sim=createStreetPeopleSimulation();sim.reset(level,x,z,false);
   const reports={map:level,people:0,lamps:0,footError:0,lampError:0,worstLamp:null};
   for(let n=0;n<600;n++){sim.step(.1,level,x,z,[],false);for(let p of sim.records)if(p.visible){reports.people++;reports.footError=Math.max(reports.footError,Math.abs(p.y-streetSupportHeight(level,p.x,p.z)));}}
   for(let p of streetLampData)if(p.map===level){reports.lamps++;let error=Math.abs(p.poleBase.y-streetSupportHeight(level,p.x,p.z));if(error>reports.lampError){reports.lampError=error;reports.worstLamp={x:p.x,z:p.z,y:p.poleBase.y,support:streetSupportHeight(level,p.x,p.z)};}}
   return reports;
  })()`);
  stats.push(result);
 }
 console.log('GROUND SUPPORT DIAGNOSTICS',JSON.stringify(stats));
 for(let p of stats){assert.ok(p.people>100&&p.lamps>0);assert.ok(p.footError<=.005,'feet not grounded '+JSON.stringify(p));assert.ok(p.lampError<=.045,'lamp detached '+JSON.stringify(p));}
 return stats;
});
check('stop lines are upstream of corresponding zebra crossings',()=>{
 let result=read(`(()=>{
  return [0,11,12].map(map=>{const lines=roadStopLines[map],bad=[];
   for(let l of lines){
    const matching=roadCrosswalks[map].filter(c=>c.axis!==l.axis&&Math.abs(c.signalX-l.signalX)<.1&&Math.abs(c.signalZ-l.signalZ)<.1);
    const q=matching.find(c=>l.approach*(l.axis==='z'?c.z-l.signalZ:c.x-l.signalX)>0);
    if(!q){if(bad.length<6)bad.push({l,error:'no matching zebra'});continue;}
    const offset=l.approach*(l.axis==='z'?l.z-q.z:l.x-q.x),gap=offset-(q.paintDepth||q.width)/2-(l.axis==='z'?l.d:l.w)/2;
    if(gap<.10&&bad.length<6)bad.push({l,gap});
   }
   return {map,count:lines.length,bad};});
 })()`);
 for(let r of result){assert.ok(r.count>0);assert.equal(r.bad.length,0,JSON.stringify(r));}
 return result;
});
check('traffic signals face approaches, have connected geometry and mutually safe phases',()=>{
 configureMap(11,'hd');
 const r=read(`(()=>{
  let invalid=[],counts={},phases=0,mutualGreen=0;
  for(let l of streetSignalData){
   counts[l.map]=(counts[l.map]||0)+1;
   const {poleBase:b,poleTop:t,head:h,face:f,armStart:p,armEnd:q}=l;
   const finite=[b,t,h,p,q].every(a=>[a.x,a.y,a.z].every(Number.isFinite));
   const facing=Math.abs((l.axis===0?f.z:f.x)-l.approach)<.001;
   const upright=Math.hypot(t.x-b.x,t.z-b.z)<.001&&t.y>b.y+2;
   const arm=l.overhead?Math.hypot(p.x-t.x,p.y-t.y,p.z-t.z)<.18&&Math.hypot(q.x-h.x,q.z-h.z)<.001&&Math.abs(q.y-h.y)<.6:Math.hypot(h.x-t.x,h.z-t.z)<.001&&Math.abs(h.y-t.y)<.6;
   const gap=b.y-streetSupportHeight(l.map,b.x,b.z);
   const inRoad=l.map===0?axes.some(a=>Math.abs(b.x-a)<8.4||Math.abs(b.z-a)<8.4):Math.abs(b.x)<12.0||ukCross.some(a=>Math.abs(b.z-a)<8.0);
   if(!finite||!facing||!upright||!arm||gap>.045||inRoad)invalid.push({map:l.map,axis:l.axis,b,gap,finite,facing,upright,arm,inRoad});
  }
  for(let f=0;f<96;f++){ukClock=f/4;updateUkSignalPhases();for(let l of ukSignals){phases++;if(l.main.phase==='green'&&l.cross.phase==='green')mutualGreen++;}}
  return {counts,invalid,phases,mutualGreen};
 })()`);
 assert.ok(r.counts[0]>0&&r.counts[11]>0&&r.phases>0);assert.equal(r.invalid.length,0,JSON.stringify(r.invalid.slice(0,8)));assert.equal(r.mutualGreen,0);return r;
});
console.log('QA SUMMARY',JSON.stringify({testGroups:tests,failures:failed,renderer:'mock using actual bundled Three.js/physics'}));process.exitCode=failed?1:0;
