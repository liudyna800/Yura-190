// Uses real indexed Three.js geometry and transforms; browser DOM/GPU are mocked.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const source=fs.readFileSync(path.join(__dirname,'controls-qa.cjs'),'utf8').split("check('all existing HTML")[0];
const {run,read}=Function('require','__dirname','process',source+'\nreturn {run,read};')(require,__dirname,process);
const groups=[];let failed=0;
function check(name,f){try{console.log('PASS',name,JSON.stringify(f()));groups.push(name);}catch(e){failed++;console.error('FAIL',name,e.stack);}}
function config(id,q='hd'){run(`if(replay)stopReplay(false);model=${id};level=9;urban=race=false;setPerformance('${q}',false,false);configure();garage(false);setDummies(false);draw();`);}
check('Solaris glass and weatherstrips clear painted hood and deck in HD and Eco+',()=>{
 let samples=0,worst=0,clips=0,detail=[];
 for(const q of ['hd','weak']){
  config(21,q);
  const out=read(`(()=>{
   const panels=[];solaris.updateWorldMatrix(true,true);
   solarisBodyRoot.traverseVisible(m=>{if(m.isMesh&&m.material===paint)panels.push(m);});
   const up=new V(0,1,0).transformDirection(solaris.matrixWorld),ray=new T.Raycaster(),result=[];
   solarisCabinRoot.traverseVisible(m=>{
    if(!m.isMesh||!/windshield (glass|lower flange|upper flange)$/.test(m.name))return;
    const g=m.geometry,p=g.attributes.position,i=g.index.array;
    let blocked=0,maxDepth=0;const point=new V(),v=new V();
    for(let k=0;k<i.length;k+=3){
     point.fromBufferAttribute(p,i[k]).add(v.fromBufferAttribute(p,i[k+1])).add(v.fromBufferAttribute(p,i[k+2])).multiplyScalar(1/3).applyMatrix4(m.matrixWorld);
     ray.set(point.addScaledVector(up,.25),up.clone().negate());ray.far=.4;
     const first=ray.intersectObjects(panels,false)[0];
     if(first&&first.distance<.25-.0003){blocked++;maxDepth=Math.max(maxDepth,.25-first.distance);}
    }
    result.push({name:m.name,n:i.length/3,blocked,maxDepth});
   });return result;
  })()`);
  assert.equal(out.length,6,'missing glass/seals '+q);
  for(const m of out){samples+=m.n;clips+=m.blocked;worst=Math.max(worst,m.maxDepth);if(m.blocked)detail.push([q,m]);}
 }
 assert.equal(clips,0,JSON.stringify(detail));return {samples,clips,worst};
});
check('Six Solaris glazing panes and roof share identical vertices at every touching edge',()=>{
 config(21);
 const out=read(`(()=>{
  const byMesh=[],total=new Map;
  solarisCabinRoot.traverseVisible(o=>{
   if(!o.isMesh)return;const g=o.geometry,p=g.attributes.position,ii=g.index.array,v=[];
   for(let i=0;i<p.count;i++)v.push(new V().fromBufferAttribute(p,i).toArray().map(k=>Math.round(k*1e7)).join(','));
   const edges=new Map;
   for(let j=0;j<ii.length;j+=3)for(let k=0;k<3;k++){
    const edge=[v[ii[j+k]],v[ii[j+(k+1)%3]]].sort().join('/');
    edges.set(edge,(edges.get(edge)||0)+1);
   }
   const boundary=[...edges].filter(e=>e[1]===1).map(e=>e[0]);
   for(let edge of boundary)total.set(edge,(total.get(edge)||0)+1);
   byMesh.push({name:o.name,pane:!!o.userData.solarisGlass,boundary});
  });
  return byMesh.filter(o=>o.pane||o.name==='Solaris roof skin').map(o=>({
   name:o.name,n:o.boundary.length,open:o.boundary.filter(key=>total.get(key)!==2).length
  }));
 })()`);
 assert.equal(out.length,7);let tested=0;
 for(const x of out){assert.ok(x.n>=16,x.name+' lacks sampled edge');assert.equal(x.open,0,x.name);tested+=x.n;}
 return {surfaces:out.length,matchedEdges:tested};
});
check('All 21 regular cars have no coincident front/rear door trim faces',()=>{
 let checked=0,total=0,duplicates=[];
 for(let id=0;id<21;id++){
  config(id);
  const result=read(`(()=>{
   const root=fleetActive.root;root.updateWorldMatrix(true,true);const inv=root.matrixWorld.clone().invert();
   const seen=new Map,point=new V();let n=0,dup=0;
   root.traverseVisible(o=>{
    const role=o.userData.fleetRole;
    if(!o.isMesh||!/^(rearDoor|door)[LR]$/.test(role)||o.userData.fleetMaterial!=='trim')return;
    const g=o.geometry,p=g.attributes.position,index=g.index.array,M=inv.clone().multiply(o.matrixWorld),vertices=[];
    for(let k=0;k<p.count;k++)vertices.push(point.fromBufferAttribute(p,k).applyMatrix4(M).toArray().map(x=>Math.round(x*1e4)).join(','));
    for(let k=0;k<index.length;k+=3){
     const key=[vertices[index[k]],vertices[index[k+1]],vertices[index[k+2]]].sort().join('/');
     const prior=seen.get(key);if(prior&&prior!==role)dup++;seen.set(key,role);n++;
    }
   });return {n,dup};
  })()`);
  assert.ok(result.n>350,id+' actual door trim missing');checked++;total+=result.n;if(result.dup)duplicates.push([id,result.dup]);
 }
 assert.deepEqual(duplicates,[]);return {checked,triangleFaces:total};
});
check('Solaris: six window meshes still shatter and repair exactly',()=>{
 config(21);const a=read(`(()=>{
  const m=solarisWindowMeshes;const registered=m.every(p=>panes.includes(p)&&p.visible);
  shatter();const shattered=m.filter(p=>!p.visible).length;
  reset();const restored=m.filter(p=>p.visible).length;
  return {n:m.length,registered,shattered,restored};
 })()`);
 assert.deepEqual(a,{n:6,registered:true,shattered:6,restored:6});return a;
});
check('Solaris front/rear lamp lenses, gaskets and exhaust tip are clear of painted metal',()=>{
 config(21);
 const out=read(`(()=>{
  solaris.updateWorldMatrix(true,true);
  const paintMeshes=[],detail=[];
  solarisBodyRoot.traverseVisible(m=>{if(m.isMesh&&m.material===paint)paintMeshes.push(m);});
  for(const root of [solarisFasciaRoot,solarisFascia.frontBumper,solarisFascia.rearBumper])root.traverseVisible(m=>{
   if(!m.isMesh)return;
   if(m.material===paint)paintMeshes.push(m);
   // The sleeve is a deliberately buried mounting tube; the visible rim and
   // recessed interior must both be completely clear of the bumper.
   else if(m.geometry.index&&m.name!=='Oval tailpipe sleeve')detail.push(m);
  });
  const ray=new T.Raycaster(),p0=new V(),v=new V(),direction=new V(),rows=[];
  for(const m of detail){const g=m.geometry,p=g.attributes.position,i=g.index.array;let n=0,blocked=0,depth=0;
   for(let j=0;j<i.length;j+=3){
    p0.fromBufferAttribute(p,i[j]).add(v.fromBufferAttribute(p,i[j+1])).add(v.fromBufferAttribute(p,i[j+2])).multiplyScalar(1/3).applyMatrix4(m.matrixWorld);
    const coord=solaris.worldToLocal(p0.clone());if(Math.abs(coord.z)<1.25)continue;
    n++;direction.set(0,0,Math.sign(coord.z)).transformDirection(solaris.matrixWorld);
    ray.set(p0.addScaledVector(direction,1.1),direction.clone().negate());ray.far=1.4;
    const hit=ray.intersectObjects(paintMeshes,false)[0];
    if(hit&&hit.distance<1.099){blocked++;depth=Math.max(depth,1.1-hit.distance);}
   }rows.push({name:m.name,color:m.material.color.getHexString(),n,blocked,depth});
  }
  return rows;
 })()`);
 const n=out.reduce((s,m)=>s+m.n,0);assert.ok(n>=3000);
 assert.ok(out.some(m=>m.color==='dbe4e9'&&m.n>90),'White reverse lamps must remain present');
 assert.deepEqual(out.filter(m=>m.blocked),[]);
 return {surfaces:out.length,trianglesProbed:n,blocked:0};
});
console.log('REGULAR GEOMETRY HOTFIX QA SUMMARY',JSON.stringify({passed:groups.length,failed,engine:'real Three.js CPU geometry'}));
process.exitCode=failed?1:0;
