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
// CPU integration tests for the selected Solaris model. This harness executes embedded
// Three.js (real meshes, matrices, frustum, skin and damage math) but substitutes the
// WebGL renderer, canvas and audio. It cannot claim actual device FPS or visual fidelity.
let failed=0, tests=0;
const baseline=process.env.BASELINE==='1';
function check(name,fn){tests++;try {const info=fn();if(info!==undefined)console.log('PASS',name,JSON.stringify(info));else console.log('PASS',name);}catch(e){failed++;console.error('FAIL',name,e.stack||e.message||e);}}
function config(model=21,quality='hd',level=11){
 return run(`setPerformance('${quality}',false);level=${level};urban=level===0;race=level===1;density=1;model=${model};configure();garage(false);draw();true`);
}
function geometryAudit(expr){return JSON.parse(run(`JSON.stringify((()=>{
 const root=(${expr}), stats={meshes:0,verts:0,triangles:0,indexed:0,boxes:0,cuboids:0,invalid:0,zeroNormals:0,degenerate:0,materials:0}, materials=new Set;
 root.updateMatrixWorld(true);
 root.traverseVisible(m=>{
  if(!m.isMesh)return;
  const g=m.geometry, p=g?.attributes?.position,n=g?.attributes?.normal,idx=g?.index?.array;
  stats.meshes++;materials.add(m.material?.uuid||m.material?.type||'unknown');
  if(!p||p.itemSize!==3||!p.count||!n||n.count!==p.count||n.itemSize!==3||!p.array.every(Number.isFinite)||!n.array.every(Number.isFinite)||!m.matrixWorld.elements.every(Number.isFinite)){stats.invalid++;return;}
  stats.verts+=p.count;stats.triangles+=(idx?idx.length:p.count)/3;stats.indexed+=!!idx;stats.boxes+=g.type==='BoxGeometry';if(g.type==='BoxGeometry'){let axis=0;for(let i=0;i<n.count;i++)if(Math.max(Math.abs(n.getX(i)),Math.abs(n.getY(i)),Math.abs(n.getZ(i)))>.999)axis++;if(axis/n.count>.99)stats.cuboids++;}
  if(idx&&Array.from(idx).some(i=>i<0||i>=p.count||!Number.isInteger(i)))stats.invalid++;
  for(let i=0;i<n.count;i++){let a=n.getX(i),b=n.getY(i),c=n.getZ(i),len=Math.hypot(a,b,c);if(len<1e-6)stats.zeroNormals++;else if(len<.85||len>1.15)stats.invalid++;}
  for(let i=0;i<(idx?idx.length:p.count);i+=3){let a=idx?idx[i]:i,b=idx?idx[i+1]:i+1,c=idx?idx[i+2]:i+2;
   let ax=p.getX(a),ay=p.getY(a),az=p.getZ(a),bx=p.getX(b)-ax,by=p.getY(b)-ay,bz=p.getZ(b)-az,cx=p.getX(c)-ax,cy=p.getY(c)-ay,cz=p.getZ(c)-az;if(Math.hypot(by*cz-bz*cy,bz*cx-bx*cz,bx*cy-by*cx)<1e-10)stats.degenerate++;}
 });
 stats.materials=materials.size;return stats;
})())`));}
check('default 4 traffic cars and default Solaris',()=>{assert.equal(run('model'),21);assert.equal(run('density'),1);assert.equal(run(baseline?'ukFleet.filter(o=>o.p.visible&&o.p.parent===ukCity).length':'highwayTraffic.filter(o=>o.p.visible&&o.p.parent===endlessRoot).length'),4);assert.equal(run('cars.length'),24);if(!baseline)assert.equal(run('tracks.length'),16);});
check('Solaris exterior indexed geometry and normals',()=>{
 config();let a=geometryAudit('solaris');assert.ok(a.meshes>4);assert.equal(a.invalid,0);assert.ok(a.triangles>200);assert.ok(a.triangles<=55000,'Exterior cost exceeded 55k triangles');assert.ok(a.zeroNormals<=Math.ceil(a.verts*.12),'Too many zero normals');assert.ok(a.degenerate<=Math.ceil(a.triangles*.15),'Too many degenerate triangles');if(!baseline)assert.ok(a.indexed>0&&a.cuboids===0,'New exterior contains visible unrounded cuboids');return a;
});
check('Dedicated model does not show legacy body/cabin over the curved body',()=>{
 if(baseline)return;
 config(21);assert.ok(run('!visibleUnder(shell,body)&&!visibleUnder(cabin,body)'),'Legacy body or cabin visible with new sedan');
 run('reset();draw()');assert.ok(run('!visibleUnder(shell,body)&&!visibleUnder(cabin,body)'),'Legacy body/cabin leaked after repair/reset');
 config(0);assert.ok(run('fleetActive?.id===0&&visibleUnder(fleetActive.root,body)&&!visibleUnder(shell,body)&&!visibleUnder(cabin,body)&&!solaris.visible'),'The newly selected coachwork must replace, not overlap, the shell, generic cabin, and Solaris');
});
check('All dedicated Solaris assemblies present and skin weights integrated',()=>{
 if(baseline)return;
 config(21);let assemblies={};for(let name of ['solarisBodyRoot','solarisCabinRoot','solarisFasciaRoot','solarisInteriorRoot','solarisDetailRoot']){
  const a=geometryAudit(name);assert.ok(a.meshes>0,`Missing ${name}`);assert.equal(a.invalid,0,`Invalid ${name}`);assemblies[name]={meshes:a.meshes,verts:a.verts,triangles:a.triangles,cuboids:a.cuboids};
 }
 assert.ok(run('pieces===solarisPieces&&solarisPieces.length>0&&solarisPieces.every(p=>p.bindIds.length===p.att.count*8&&p.bindWeights.length===p.att.count*8&&p.rootRest.length===p.att.count*3)'));
 return assemblies;
});
check('Dedicated hood, four doors and two bumpers stay detachable/repairable',()=>{
 if(baseline)return;config(21);
 const data=JSON.parse(run(`JSON.stringify((()=>{let pp=panels.filter(p=>isInside(p.p,solaris)),hood=pp.find(p=>p.kind==='hood'),doors=pp.filter(p=>p.kind==='door'),bumpers=pp.filter(p=>p.kind==='bumper');let released=0;for(let p of pp){if(!p.p.visible)continue;release(p.p,p.kind,0,1,24,p.s);if(!p.p.visible)released++;}reset();return {hood:!!hood,doors:doors.length,bumpers:bumpers.length,released,repaired:pp.every(p=>p.p.visible)};})())`));
 assert.ok(data.hood&&data.doors===4&&data.bumpers===2&&data.released>=7&&data.repaired,JSON.stringify(data));return data;
});
check('Dedicated wheel set isolates legacy wheels across switches',()=>{
 if(baseline)return;config(21);assert.ok(run('wheels.every(w=>w.solarisVisual?.parent===w.wheel&&w.legacyVisual?.parent!==w.wheel)'));config(0);assert.ok(run('wheels.every(w=>w.fleetVisual?.parent===w.wheel&&w.legacyVisual?.parent!==w.wheel&&w.solarisVisual?.parent!==w.wheel)'));
});
check('Solaris model bounds relative to sedan chassis',()=>{
 config();let a=JSON.parse(run(`JSON.stringify((()=>{solaris.updateWorldMatrix(true,true);let inv=solaris.matrixWorld.clone().invert(),lo=new V(Infinity,Infinity,Infinity),hi=new V(-Infinity,-Infinity,-Infinity);solaris.traverseVisible(m=>{if(!m.isMesh)return;let q=m.geometry.attributes.position,mat=inv.clone().multiply(m.matrixWorld);for(let i=0;i<q.count;i++){let p=new V().fromBufferAttribute(q,i).applyMatrix4(mat);lo.min(p);hi.max(p)}});return [lo.toArray(),hi.toArray()];})())`));
 assert.ok(a[0][0]>=-1.4&&a[1][0]<=1.4&&a[0][1]>=-.15&&a[1][1]<=1.65&&a[0][2]>=-2.55&&a[1][2]<=2.55,JSON.stringify(a));if(!baseline)assert.ok(a[0][2]<-1.9&&a[1][2]>1.9&&a[1][1]>1.25,'Model does not cover entire sedan');return a;
});
check('all four wheels stay finite and bounded',()=>{
 config();assert.equal(run('wheels.length'),4);let a=[];for(let i=0;i<4;i++){let x=geometryAudit(`wheels[${i}].wheel`);assert.equal(x.invalid,0);assert.ok(x.verts>50&&x.triangles<12000);if(!baseline)assert.equal(x.cuboids,0,'Wheel still has visible cuboids');a.push(x);}return a.map(({verts,triangles,meshes,boxes,cuboids})=>({verts,triangles,meshes,boxes,cuboids}));
});
check('Solaris cabin panes participate in shattering',()=>{
 config();const m=JSON.parse(run(`JSON.stringify((()=>{let count=0,vis=0,registered=0;solaris.traverse(m=>{if(!m.isMesh)return;if(panes.includes(m)){count++;if(m.visible)vis++;registered++;}});return {count,vis,registered};})())`));if(!baseline){assert.ok(m.count>=4,'Missing Solaris windows in panes list');assert.ok(m.vis>=4);assert.ok(run('shatter();panes.filter(m=>isInside(m,solaris)).every(m=>!m.visible)'));run('reset()');assert.ok(run('panes.filter(m=>isInside(m,solaris)).every(m=>m.visible)'));}return m;
});
check('First-person driver forward view is not obstructed by the body/interior',()=>{
 if(baseline)return;config(21,'hd');const hits=JSON.parse(run(`JSON.stringify((()=>{mode=4;draw();car.updateMatrixWorld(true);C.updateMatrixWorld(true);const meshes=[];solaris.traverseVisible(m=>{if(m.isMesh&&!panes.includes(m)&&!m.material?.transparent)meshes.push(m)});const origin=C.position.clone(),direction=C.getWorldDirection(new V()),ray=new T.Raycaster(origin,direction,.065,3);return ray.intersectObjects(meshes,false).map(hit=>({name:hit.object.name||hit.object.parent.name,distance:hit.distance}));})())`));assert.equal(hits.length,0,JSON.stringify(hits.slice(0,6)));return {opaqueHits:hits.length};
});
for(let quality of ['hd','weak']){
 check(`all 24 selectable models drive in ${quality}`,()=>{
  let count=0;for(let m=0;m<24;m++){config(m,quality);assert.ok(run(`keys.KeyW=1;for(let i=0;i<25;i++)step(1/60);draw();[x,y,z,v,u,rpm,damage].every(Number.isFinite)`),`car ${m}`);assert.ok(run(`model===21?solaris.visible:!solaris.visible`),`Solaris leaks into other model ${m}`);count++;}return {count};
 });
 check(`all five camera modes incl. interior: ${quality}`,()=>{
  config(21,quality);let result=[];for(let m of [0,1,2,3,4]){assert.ok(run(`mode=${m};draw();[...C.position.toArray(),...C.quaternion.toArray()].every(Number.isFinite)`));let p=run('R.stats');assert.ok(p.calls>0&&p.triangles>1000);result.push({mode:m,...p});}return result;
 });
 check(`Solaris damage vertices, replay, exact reset: ${quality}`,()=>{
  config(21,quality,2);
  let damage=JSON.parse(run(`JSON.stringify((()=>{
    capture(true);v=22;hit(22,0,1);for(let i=0;i<40;i++){step(1/60);simClock+=1/60;capture();}
    let target=pieces.filter(p=>isInside(p.m,solaris)),changed=target.filter(p=>p.att.array.some((x,i)=>x!==p.orig[i])),before=pieces.map(p=>p.att.array.slice()),finite=pieces.every(p=>p.att.array.every(Number.isFinite));
    const stats={damage,impactCount,changed:changed.length,skins:target.length,finite};
    replayButton.click();if(replay){applyFrame(replay.frames[0]);stopReplay();}
    stats.replayExact=pieces.every((p,i)=>p.att.array.every((x,k)=>x===before[i][k]))&&replay===null;
    reset();stats.resetExact=pieces.every(p=>p.att.array.every((x,i)=>x===p.orig[i]))&&damage===0&&impactCount===0;
    return stats;
  })())`));assert.ok(damage.damage>0&&damage.impactCount>0&&damage.changed>0&&damage.finite);assert.ok(damage.replayExact&&damage.resetExact);return damage;
 });
}
check('Damage/replay exact through HD/Eco+ transitions',()=>{
 if(baseline)return;config(21,'hd',2);
 let data=JSON.parse(run(`JSON.stringify((()=>{capture(true);v=22;hit(22,0,1);for(let n=0;n<40;n++){step(1/60);simClock+=1/60;capture();}let before=solarisPieces.map(p=>p.att.array.slice());let exact=()=>solarisPieces.every((p,i)=>p.att.array.every((x,k)=>x===before[i][k]));const result={};setPerformance('weak',false);draw();result.weak=exact();replayButton.click();if(replay){applyFrame(replay.frames[0]);stopReplay();}result.replay=exact();setPerformance('hd',false);draw();result.hd=exact();reset();result.repair=solarisPieces.every(p=>p.att.array.every((x,i)=>x===p.orig[i]));return result;})())`));
 assert.ok(Object.values(data).every(Boolean),JSON.stringify(data));return data;
});
check('All available maps drive and render with the new sedan in both qualities',()=>{
 let count=run('tracks.length');assert.equal(count,baseline?12:16);
 for(let quality of ['hd','weak'])for(let l=0;l<count;l++){config(21,quality,l);assert.ok(run(`keys.KeyW=1;for(let i=0;i<60;i++)step(1/60);draw();[x,y,z,v,u,rpm].every(Number.isFinite)&&R.stats.calls>0`),`Map ${l} ${quality}`);}
 return {maps:count,qualities:2};
});
check('Traffic and map attachments retain exact defaults after model changes',()=>{
 for(let quality of ['hd','weak'])for(let l of baseline?[0,9,11]:[0,9,11,12]){config(21,quality,l);assert.equal(run(`(level===0?fleet:level===9?highwayTraffic:level===11?ukFleet:eastFleet).filter(o=>o.p.visible&&o.p.parent).length`),4);run('reset()');assert.equal(run(`(level===0?fleet:level===9?highwayTraffic:level===11?ukFleet:eastFleet).filter(o=>o.p.visible&&o.p.parent).length`),4);}
});
check('Solaris tyre clearance and lateral fit within the four wheel wells',()=>{
 if(baseline)return;config(21,'weak',2);run('reset()');
 const fit=JSON.parse(run(`JSON.stringify((()=>{car.updateMatrixWorld(true);let liners=[];solarisBodyRoot.traverse(m=>{if(m.name==='Solaris recessed wheel well liner')liners.push(m)});return regularWheels.map(w=>{let b=new T.Box3().setFromObject(w.p);let liner=liners.find(m=>{let a=m.geometry.attributes.position;return sign(a.getX(0))===w.s&&sign(a.getZ(a.count-2))===sign(w.z)});let a=liner.geometry.attributes.position,top=new V().fromBufferAttribute(a,28);liner.localToWorld(top);let tyreOuter=w.s>0?b.max.x:b.min.x;return {side:w.s,axle:w.z,archGap:top.y-b.max.y,lateralGap:w.s*(top.x-tyreOuter),groundY:b.min.y};});})())`));
 assert.equal(fit.length,4);assert.ok(fit.every(w=>w.archGap>.025&&w.archGap<.09&&w.lateralGap>-.025&&w.lateralGap<.08&&Math.abs(w.groundY)<.025),JSON.stringify(fit));return fit;
});
console.log('QA SUMMARY',JSON.stringify({testGroups:tests,failures:failed,baseline,renderer:'mock; actual Three.js geometry and physics'}));process.exitCode=failed?1:0;
