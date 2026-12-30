// Test actual Three.js mesh support, hull containment and cab sightline.
// DOM and GPU are mocked by the shared harness; literal rays/triangles are not.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const harness=fs.readFileSync(path.join(__dirname,'controls-qa.cjs'),'utf8').split("check('all existing HTML")[0];
const {run,read}=new Function('require','__dirname','process',harness+'\nreturn {run,read};')(require,__dirname,process);
function config(m){run(`model=${m};level=11;urban=race=false;density=1;configure();garage(false);paused=true;draw(false);`);}
let failed=0,groups=0;
function check(name,f){groups++;try{console.log('PASS',name,JSON.stringify(f()));}catch(e){failed++;console.error('FAIL',name,e.stack||e.message||e);}}
check('Two seated cabs and all bus chairs have bonded rail-to-floor supports',()=>{
 const rows=[];
 for(const m of [22,23]){config(m);const v=read(`(()=>{
  const root=model===22?busModel:truckModel,data=root.userData.heavyCabin,list=[],r=new T.Raycaster(),miss=[];let probes=0;
  root.updateWorldMatrix(true,true);root.traverseVisible(q=>{if(q.isMesh&&q.userData.heavyCabinTrim&&q.material===HInt.floor)list.push(q);});
  for(const seat of data.seats){
   const rs=seat.rails||[[seat.x-.104,seat.y,seat.z-.09],[seat.x+.104,seat.y,seat.z-.09],[seat.x-.104,seat.y,seat.z+.09],[seat.x+.104,seat.y,seat.z+.09]];
   for(const [x,y,z] of rs){const from=root.localToWorld(new V(x,y+.018,z)),to=root.localToWorld(new V(x,y-.007,z));r.set(from,to.clone().sub(from).normalize());r.far=from.distanceTo(to);probes++;
    const found=r.intersectObjects(list,false)[0],qy=found&&root.worldToLocal(found.point.clone()).y;
    if(qy===undefined||Math.abs(y-qy)>.006)miss.push({x,y,z,qy});
   }
  }
  return {m:model,seats:data.seats.length,probes,miss,driver:data.driver};
 })()`);assert.ok(v.seats>=(m===22?24:2));assert.deepEqual(v.miss,[]);rows.push(v);}
 return rows.map(({m,seats,probes,driver})=>({m,seats,probes,driver}));
});
check('All heavy trim including headrests stays inside actual shell; nine to fifteen road-view rays are unobstructed',()=>{
 const rows=[];
 for(const m of [22,23]){config(m);const v=read(`(()=>{
  const bus=model===22,root=bus?busModel:truckModel,h=bus?busCfg:truckCfg,trim=[],bad=[];let vertices=0;
  root.updateWorldMatrix(true,true);root.traverseVisible(q=>{if(q.isMesh&&q.userData.heavyCabinTrim)trim.push(q);});
  for(const q of trim){const p=q.geometry.attributes.position,mat=q.matrixWorld;
   for(let i=0;i<p.count;i++){const v=root.worldToLocal(new V().fromBufferAttribute(p,i).applyMatrix4(mat));vertices++;
    const {x,y,z}=v;if(Math.abs(x)>h.w(y)+.003||z<h.nose(y,x)-.007||z>h.tail(y,x)+.007||y>h.eave+h.crown*(1-(abs(x)/h.w(h.eave))**4)+.001){if(bad.length<7)bad.push([q.name,x,y,z]);}
   }}
  const at=root.localToWorld(new V(...root.userData.heavyCabin.driver.eye)),r=new T.Raycaster(),blocked=[];let rays=0;
  for(const x of [-.63,-.43,-.21,0,.32])for(const y of [1.13,1.255,1.38]){
   const target=root.localToWorld(new V(x,y,h.nose(y,x)+.005));r.set(at,target.clone().sub(at).normalize());r.far=at.distanceTo(target);rays++;
   if(r.intersectObjects(trim,false).length)blocked.push([x,y]);
  }
  return {model,vertices,bad,rays,blocked};
 })()`);assert.deepEqual(v.bad,[]);assert.deepEqual(v.blocked,[]);rows.push(v);}
 return rows;
});
check('Bus retains three stepped entries and an open 12m-class passenger aisle',()=>{
 config(22);const v=read(`(()=>{
 const root=busModel,trim=[],floor=[],r=new T.Raycaster(),blocked=[],steps=root.userData.heavyCabin.steps,miss=[];
 root.updateWorldMatrix(true,true);root.traverseVisible(q=>{if(q.isMesh&&q.userData.heavyCabinTrim){trim.push(q);if(q.material===HInt.floor)floor.push(q);}});
 for(const x of [-.215,0,.215])for(const y of [.585,.783,1.053,1.263]){
  const p=root.localToWorld(new V(x,y,1.867)),q=root.localToWorld(new V(x,y,-1.287));r.set(p,q.clone().sub(p).normalize());r.far=p.distanceTo(q);if(r.intersectObjects(trim,false).length)blocked.push([x,y]);
 }
 for(const s of steps)for(const x of [.700,.818,.917])for(const d of [-.070,0,.070]){
  const p=root.localToWorld(new V(x,s.y+.03,s.z+d)),q=root.localToWorld(new V(x,s.y-.015,s.z+d));r.set(p,q.clone().sub(p).normalize());r.far=p.distanceTo(q);if(!r.intersectObjects(floor,false).length)miss.push([x,s.z+d]);
 }
 return {steps:steps.length,aisleWidth:root.userData.heavyCabin.aisleWidth*spec.width,aisleRays:12,stepRays:steps.length*9,blocked,miss};
 })()`);assert.equal(v.steps,3);assert.ok(v.aisleWidth>=.63);assert.deepEqual(v.blocked,[]);assert.deepEqual(v.miss,[]);return v;
});
check('Batched analogue instruments respond independently without canvas reallocation',()=>{
 const results=[];
 for(const m of [22,23]){config(m);const v=read(`(()=>{
 const rig=model===22?busModel:truckModel,data=rig.userData.heavyCabin,needles=[];
 rig.traverse(o=>{if(o.isMesh&&o.name==='Heavy cab live needle')needles.push(o.parent);});
 const before=needles.map(o=>o.rotation.z),ids=needles.map(o=>o.children[0].geometry.id);
 data.update(13,0,4000);const speed=needles.map(o=>o.rotation.z);
 data.update(13,2200,4000);const rev=needles.map(o=>o.rotation.z);
 return {m:model,needles:needles.length,before,speed,rev,buffersUnchanged:ids.every((id,i)=>needles[i].children[0].geometry.id===id)};
 })()`);assert.equal(v.needles,2);assert.notEqual(v.before[0],v.speed[0]);assert.equal(v.before[1],v.speed[1]);assert.equal(v.speed[0],v.rev[0]);assert.notEqual(v.speed[1],v.rev[1]);assert.ok(v.buffersUnchanged);results.push(v);}
 return results;
});
console.log('HEAVY INTERIOR QA',JSON.stringify({groups,failed}));process.exitCode=failed?1:0;
