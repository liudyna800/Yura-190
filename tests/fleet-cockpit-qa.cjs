// Embeds the actual game and Three.js, with only DOM/WebGL backend mocked.
// Run: node tests/fleet-cockpit-qa.cjs index.html
'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const h=fs.readFileSync(path.join(__dirname,'controls-qa.cjs'),'utf8').split("check('all existing HTML")[0];
const {run,read}=new Function('require','__dirname','process',h+'\nreturn {run,read};')(require,__dirname,process);
const rows=read(`(()=>{const table=[];
 for(let id=0;id<21;id++){
   model=id;level=2;urban=race=false;density=1;configure();garage(false);setDummies(false);
   const active=fleetActive,details=active.cockpitDetails,steering=active.roles.steer,display=details.display;
   const [ds,dr]=[details.needleSpeed,details.needleRev],data=[];
   const colors=display.geometry.attributes.color,matrix=display.geometry.attributes.position;
   mode=4;resetCameraView();paused=true;v=u=steer=0;rpm=0;draw(false);
   C.updateMatrixWorld(true);active.root.updateWorldMatrix(true,true);
   const eye=C.getWorldPosition(new V()),forward=C.getWorldDirection(new V());
   let top=new V(0,details.steerRadius,0).applyMatrix4(steering.matrixWorld),ndc=top.clone().project(C);
   const beam=new T.Raycaster(eye,forward,.066,3),opaque=[];
   active.root.traverseVisible(m=>{if(m.isMesh&&!m.material.transparent)opaque.push(m)});
   const road=beam.intersectObjects(opaque,false).map(i=>[i.distance,i.object.name]);
   const box=display.geometry.boundingBox||(!display.geometry.computeBoundingBox(),display.geometry.boundingBox);
   let center=box.getCenter(new V());center.applyMatrix4(display.matrixWorld);
   let screen=beam.set(eye,center.clone().sub(eye).normalize());
   beam.far=eye.distanceTo(center)-.008;
   let blocking=beam.intersectObjects(opaque.filter(m=>m!==display),false).filter(q=>q.distance<beam.far);
   const before=colors.array.slice(),a=ds?.rotation.z,b=dr?.rotation.z,n=colors.version;
   v=72/3.6;rpm=spec.drivetrain.red*.61;steer=.29;draw(false);
   const changed=colors.array.some((u,j)=>Math.abs(u-before[j])>.09);
   const t=colors.version;draw(false);
   const unchanged=colors.version===t;
   if(ds&&dr)data.push(ds.rotation.z<a,dr.rotation.z<b);
   else data.push(true,true);
   const cabin=active.roles.cabin,meshCount=cabin.children.length,faces=cabin.children.reduce((n,m)=>n+(m.geometry?.index.count||0)/3,0);
   table.push({id,name:spec.name,family:details.family,spokes:details.steeringSpokes,pedals:details.pedals,
      dashboardBelowEye:active.eye.y-details.dashTop,upperRimNdc:ndc.toArray(),readoutCorners:[matrix.count,colors.count],
      road,blockedDisplay:blocking.map(q=>[q.object.name,+q.distance.toFixed(3)]),displayScreen:center.project(C).toArray(),
      liveChanged:changed&&t>n,liveStays:unchanged,needles:data,steering:steering.rotation.z,meshCount,faces,
      clippedByDamage:active.pieces.some(p=>p.m===display||p.m.parent===ds||p.m.parent===dr)});
 }
 return table;})()`);
let fail=[];
for(const t of rows){
 try{
  assert.ok(t.spokes>=2&&t.spokes<=4&&t.pedals>=2&&t.pedals<=3,'real steering / foot controls missing');
  assert.ok(t.dashboardBelowEye>.099,'dash above safe eye clearance');
  assert.ok(t.upperRimNdc.every(Number.isFinite)&&t.upperRimNdc[1]>-.91&&t.upperRimNdc[1]<.055,'upper steering rim outside useful cockpit view');
  assert.deepEqual(t.road,[],'dashboard obscures central road ray');
  assert.ok(t.readoutCorners[0]>=230&&t.readoutCorners[0]===t.readoutCorners[1]&&t.liveChanged&&t.liveStays,'the live display is inactive/reallocating');
  assert.ok(t.needles.every(Boolean)&&t.steering<0,'instruments/steering did not follow actual physics');
  assert.ok(t.meshCount<=4&&t.faces<=18000&&!t.clippedByDamage,'dash no longer material batched or live components in soft-body');
 }catch(e){fail.push([t.id,e.message]);}
}
assert.equal(new Set(rows.map(r=>r.family)).size,7);
assert.equal(fail.length,0,JSON.stringify({fail,rows},null,2));
assert.equal(rows.length,21);
console.log('PASS all 21 regular cabs: live instruments, steering rims, road rays and 7 dashboard families',JSON.stringify(rows.map(t=>({id:t.id,family:t.family,spokes:t.spokes,pedals:t.pedals,upperRim:+t.upperRimNdc[1].toFixed(3),cabinBatches:t.meshCount,cabinTriangles:t.faces}))));
