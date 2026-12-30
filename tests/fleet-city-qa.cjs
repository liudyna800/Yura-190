/* CPU integration: ships real game + Three.js via the established VM harness.
 * Usage: node city-live-qa.cjs <index.html> [model-qa.cjs path] */
'use strict';
const fs=require('fs'),path=require('path'),assert=require('node:assert/strict'),vm=require('vm');
const input=process.argv[2]||path.resolve(__dirname,'../index.html');
const harnessPath=process.argv[3]||path.resolve(path.dirname(input),'tests/model-qa.cjs');
const harness=fs.readFileSync(harnessPath,'utf8').split('let failed=0, tests=0;')[0];
const run=Function('require','process','__dirname',harness+'\nreturn run;')(require,process,path.dirname(harnessPath));
const ids=[3,6,8,9,11,14,15,20],rows=JSON.parse(run(`JSON.stringify((()=>{
const stats=[];for(const id of ${JSON.stringify(ids)}){
 setPerformance('hd',false);level=2;race=urban=false;model=id;configure();garage(false);setDummies(false);draw();
 const f=fleetActive;
 if(!f?.root.visible||f.id!==id||f.root.parent!==body||pieces!==f.pieces)throw Error('inactive coachwork '+id);
 const parts=[],tree=[],origin=f.root.localToWorld(new V(0,0,0));f.root.updateWorldMatrix(true,true);
 let tris=0,verts=0,invalid=0,degenerate=0,meshes=0;
 f.root.traverseVisible(m=>{if(!m.isMesh)return;meshes++;tree.push(m);const g=m.geometry,p=g.attributes.position,n=g.attributes.normal,index=g.index;
  if(!p||!n||p.count!==n.count||!index||index.count%3){invalid++;return;}
  verts+=p.count;tris+=index.count/3;
  if(!p.array.every(Number.isFinite)||!n.array.every(Number.isFinite)||!m.matrixWorld.elements.every(Number.isFinite))invalid++;
  const a=new V(),b=new V(),c=new V();for(let i=0;i<index.count;i+=3){const vi=[index.getX(i),index.getX(i+1),index.getX(i+2)];
   if(vi.some(v=>v>=p.count||v<0||!Number.isInteger(v))){invalid++;continue;}
   a.fromBufferAttribute(p,vi[0]);b.fromBufferAttribute(p,vi[1]);c.fromBufferAttribute(p,vi[2]);if(b.sub(a).cross(c.sub(a)).lengthSq()<1e-21)degenerate++;
  }
 });
 const bodyMeshes=tree.filter(m=>m.userData.fleetRole==='body'||m.userData.fleetRole==='doorL'||m.userData.fleetRole==='doorR'||m.userData.fleetRole==='wells');
 let archProbes=0,archObstructions=0;
 for(const side of [-1,1])for(const axle of [-f.arch.z,f.arch.z])for(const zOff of [-.150,0,.150])for(const yOff of [.035,.130,.220]){
  const start=f.root.localToWorld(new V(side*1.25,f.arch.y+yOff,axle+zOff)),target=f.root.localToWorld(new V(side*.72,f.arch.y+yOff,axle+zOff));
  const g=target.clone().sub(start);const ray=new T.Raycaster(start,g.clone().normalize(),0,g.length()-.001);archProbes++;
  if(ray.intersectObjects(bodyMeshes,false).length)archObstructions++;
 }
 mode=4;draw();C.updateMatrixWorld(true);
 const onlyOpaque=tree.filter(m=>!m.material.transparent),centerRay=new T.Raycaster(C.position.clone(),C.getWorldDirection(new V()),.065,1.6);
 const viewObstructions=centerRay.intersectObjects(onlyOpaque,false).map(h=>h.object.userData.fleetRole);
 const wFits=wheels.every(w=>w.fleetVisual?.parent===w.wheel&&w.p.visible&&Number.isFinite(w.p.position.y));
 stats.push({id,name:spec.name,meshCount:meshes,tris,verts,invalid,degenerate,archProbes,archObstructions,viewObstructions,wFits,doors:f.parts.filter(p=>p.kind==='door').length,glass:f.panes.length});
 }
 return stats;
})())`));
for(const x of rows){
 assert.equal(x.invalid,0,x.name+' invalid mesh');
 assert.equal(x.degenerate,0,x.name+' degenerate triangle');
 assert.equal(x.archObstructions,0,x.name+' arch obstructed');
 assert.equal(x.viewObstructions.length,0,x.name+' blocked cabin camera: '+x.viewObstructions);
 assert.ok(x.wFits&&x.glass>=1&&x.tris>4000&&x.meshCount>=15&&x.doors>=(x.id===9||x.id===15?2:4),x.name+' active parts');
}
const result={vehicles:rows.length,archProbes:rows.reduce((n,k)=>n+k.archProbes,0),rows};
console.log('PASS passenger actual silhouette, wheel-well openings, driver view and mesh integrity',JSON.stringify(result));
