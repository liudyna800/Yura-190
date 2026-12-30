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
// CPU integration tests for the bus, tractor and articulated trailer. This harness executes embedded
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

function data(source){return JSON.parse(run(`JSON.stringify((()=>{${source}})())`));}
for(const model of [22,23])check('Heavy '+model+' exterior and wheel geometry stays finite and batched',()=>{
 config(model);
 const g=geometryAudit(model===22?'busModel':'truckModel');
 assert.ok(g.meshes<=56&&g.triangles<=54000,JSON.stringify(g));
 assert.equal(g.invalid,0);assert.equal(g.degenerate,0);
 const rims=data(`return wheels.map(w=>{let meshes=0,verts=0;w.wheel.traverse(m=>{if(m.isMesh){meshes++;verts+=m.geometry.attributes.position.count}});return {meshes,verts}});`);
 assert.ok(rims.every(w=>w.meshes>=4&&w.meshes<=6&&w.verts>900));
 if(model===23){const t=geometryAudit('trailerPivot');assert.ok(t.meshes<=24&&t.triangles<=24000,JSON.stringify(t));assert.equal(t.invalid+t.degenerate,0);return {g,wheels:rims.length,trailer:t};}
 return {g,wheels:rims.length};
});
check('Bus tyres and tractor steer wheels open through physically cut wheel arches',()=>{
 const result=[];
 for(const model of [22,23]){
  config(model);
  result.push(data(`
  const root=model===22?busModel:truckModel,list=[];car.updateMatrixWorld(true);
  root.traverseVisible(o=>{if(o.isMesh&&o.userData.heavyFleet&&o.material===paint)list.push(o)});
  const axles=model===22?[-1.19,1.19]:[-1.96],rows=[];let blocked=0;
  for(let s of [-1,1])for(let z of axles)for(let y of [.34,.462,.55]){
   const o=body.localToWorld(new V(s*1.10,y,z)),q=body.localToWorld(new V(s*.90,y,z)),dir=q.clone().sub(o).normalize();
   const r=new T.Raycaster(o,dir,0,q.distanceTo(o));const hits=r.intersectObjects(list,false).length;blocked+=hits;rows.push([s,z,y,hits]);
  }return {blocked,probes:rows.length}`));
 }
 assert.ok(result.every(r=>r.blocked===0));return result;
});
check('Full driver forward rays are open in both heavy cabs; bus door upper glass is not painted shut',()=>{
 const result=[];
 for(const model of [22,23]){
  config(model);
  result.push(data(`
  const root=model===22?busModel:truckModel,objs=[],glass=[];car.updateMatrixWorld(true);
  root.traverseVisible(o=>{if(o.isMesh){if(o.userData.heavyGlass)glass.push(o);else if(!o.material.transparent)objs.push(o);}});
  let visible=0,occluded=0,door=0,why=[];
  const origin=body.localToWorld(new V(-.43,1.27,-1.78));
  for(let dx of [-.22,0,.22])for(let dy of [-.13,0,.12]){
   const end=body.localToWorld(new V(-.43+dx,1.27+dy,-2.43)),d=end.clone().sub(origin).normalize(),r=new T.Raycaster(origin,d,.065,origin.distanceTo(end));
   if(r.intersectObjects(glass,false).length)visible++;
   for(const hit of r.intersectObjects(objs,false).slice(0,1)){occluded++;why.push({dx,dy,part:hit.object.name,color:hit.object.material.color.getHexString(),pos:body.worldToLocal(hit.point.clone()).toArray()});}
  }
  if(model===22)for(let [l,h] of busDoorCuts)for(let f of [.25,.75]){
   const z=mix(l,h,f),o=body.localToWorld(new V(.865,1.170,z)),q=body.localToWorld(new V(1.063,1.170,z)),d=q.clone().sub(o).normalize();
   const r=new T.Raycaster(o,d,0,q.distanceTo(o));
   if(r.intersectObjects(glass,false).length&&!r.intersectObjects(objs,false).length)door++;
  }
  return {visible,occluded,door,why}`));
 }
 assert.equal(result[0].door,6,JSON.stringify(result));
 assert.ok(result.every(r=>r.visible===9&&r.occluded===0),JSON.stringify(result));return result;
});
check('Trailer three axles retain mount positions, proper roll centers, ground contact and adjacent tyre clearance',()=>{
 config(23,'hd',2);
 const result=data(`
  trailerRig.updateMatrixWorld(true);
  const rows=truckWheels.filter(w=>w.trailer).map(w=>{
   const a=w.p.getWorldPosition(new V()),rr=w.rotor.getWorldPosition(new V());
   const b=new T.Box3().setFromObject(w.wheel);return {s:w.s,z:w.z,anchor:a.toArray(),axis:rr.toArray(),bottom:b.min.y,max:b.max.y};
  });const floor=new T.Box3().setFromObject(trailerPivot).min.y;return {rows,floor};`);
 assert.ok(result.floor>.03,'stowed landing legs or cargo penetrates road');
 const wheels=result.rows;
 assert.equal(wheels.length,6);
 assert.ok(wheels.every(r=>Math.abs(r.anchor[1]-.54)<.03&&Math.abs(r.bottom)<.03),JSON.stringify(result));
 for(let side of [-1,1]){
  const q=wheels.filter(w=>w.s===side).sort((a,b)=>a.z-b.z);
  for(let i=1;i<q.length;i++){
   const g=Math.hypot(q[i].axis[0]-q[i-1].axis[0],q[i].axis[2]-q[i-1].axis[2])-(q[i].max-q[i].bottom);
   assert.ok(g>.017,JSON.stringify({q,g}));
  }
 }
 return {axles:wheels.length/2,tireDiameter:wheels[0].max-wheels[0].bottom,axleGap:Math.abs(wheels[0].axis[2]-wheels[1].axis[2]),cargoGroundClearance:result.floor};
});
check('Bus custom windshield fractures, bumper detaches and full repair restores original vertices',()=>{
 config(22);
 const r=data(`
  const hg=panes.filter(o=>o.userData.heavyGlass&&isInside(o,busModel));
  const bumper=bumperPanels.find(q=>q.variant===2&&q.end<0),base=pieces.map(q=>q.att.array.slice());
  dentBody(0,0,-1,.49,0);const deformed=pieces.some((q,i)=>q.att.array.some((x,k)=>x!==base[i][k]));
  shatter();const broken=hg.length>0&&hg.every(o=>!o.visible);
  release(bumper.p,'bumper',0,1,22,0);const released=!bumper.p.visible;
  reset();const restored=pieces.every((q,i)=>q.att.array.every((x,k)=>x===base[i][k]))&&hg.every(o=>o.visible)&&bumper.p.visible;
  return {hg:hg.length,deformed,broken,released,restored};`);
 assert.ok(r.deformed&&r.broken&&r.released&&r.restored,JSON.stringify(r));return r;
});
check('Articulated trailer still dents, decouples, records replay and resets',()=>{
 config(23,'weak',2);
 const r=data(`
  clearReplay();capture(true);
  const old=trailerPieces.map(q=>q.att.array.slice());const p=trailerRig.position.clone();
  dentTrailer(27,0,-1,0);
  const changed=trailerPieces.filter((q,i)=>q.att.array.some((v,k)=>v!==old[i][k])).length;
  const detached=!trailerAttached&&trailerDamage>0;
  simClock=.25;capture(true);const recorded=history.length===2&&history[1].trailerSkin.some((q,i)=>q!==history[0].trailerSkin[i]);
  reset();const restored=trailerAttached&&trailerDamage===0&&trailerPieces.every((q,i)=>q.att.array.every((v,k)=>v===old[i][k]));
  return {changed,detached,recorded,restored};`);
 assert.ok(r.changed>0&&r.detached&&r.recorded&&r.restored,JSON.stringify(r));return r;
});
check('Bus and semi trailer stop lamps use actual live brake state',()=>{
 const rows=[];
 for(const model of [22,23]){
  config(model,'hd',2);
  rows.push(data(`
    const root=model===22?busModel:trailerPivot;
    let gears=0;root.traverseVisible(o=>{if(o.isMesh&&o.userData.heavyFleet&&o.material===light)gears++});
    keys={KeyW:1};for(let i=0;i<24;i++)step(1/60);const coast=light.color.getHex();
    keys={Space:1};step(1/60);const stop=light.color.getHex();return {gears,coast,stop};`));
 }
 assert.ok(rows.every(x=>x.gears>0&&x.coast===0xd10902&&x.stop===0xff6547),JSON.stringify(rows));return rows;
});
console.log('HEAVY FLEET QA',JSON.stringify({tests,failed,method:'actual Three.js meshes and fixed-step game in mocked renderer, not hardware FPS'}));process.exitCode=failed?1:0;
